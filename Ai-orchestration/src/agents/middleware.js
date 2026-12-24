import { AIMessage, ToolMessage } from "@langchain/core/messages";
import { createMiddleware } from "langchain";

const MAX_WAIT_MS = 45_000;
const saved = (content) => `[${String(content).length} characters, saved successfully]`;

const isLimit = (error) => /429|413|rate.?limit|too large/i.test(`${error?.status} ${error?.message}`);
const isTemporary = (error) => isLimit(error) || (error?.status >= 500) || /tool_use_failed|failed to call a function|failed to parse tool call|fetch failed/i.test(error?.message || "");

/** Reads "Please try again in 7.66s" or "in 1m2.5s" from a rate limit error. */
export function retryDelay(error) {
  const match = String(error?.message).match(/try again in (?:(\d+)m(?!s))?(?:([\d.]+)s)?/i);
  if (!match || (!match[1] && !match[2])) return null;
  return (Number(match[1] || 0) * 60 + Number(match[2] || 0)) * 1000;
}

/** While streaming, the library adds the reported total to itself, so the two parts are summed here instead. */
export function tokensUsed({ usage_metadata: usage, response_metadata: metadata }) {
  if (usage?.total_tokens) return usage.total_tokens;
  const streamed = metadata?.usage;
  return (streamed?.prompt_tokens || 0) + (streamed?.completion_tokens || 0);
}

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
  });

/**
 * Models are stateless, so every call resends the whole conversation. Code the agent has
 * already written in full, and files it read earlier, are replaced with a short note.
 */
export function compact(messages) {
  const lastTool = messages.findLastIndex((message) => message instanceof AIMessage && message.tool_calls?.length);
  return messages.map((message, index) => {
    if (message instanceof AIMessage && message.tool_calls?.length) {
      const calls = message.tool_calls.map((call) => {
        if (call.name === "write_files") {
          return { ...call, args: { files: (call.args.files || []).map(({ path, content }) => ({ path, content: saved(content) })) } };
        }
        // Edits stay in full. Without them the model forgets what it changed and does it again.
        return call;
      });
      return new AIMessage({ content: message.content, tool_calls: calls, id: message.id });
    }
    if (message instanceof ToolMessage && index < lastTool && String(message.content).length > 600) {
      return new ToolMessage({
        content: `${String(message.content).slice(0, 200)}\n[shortened: read again if needed]`,
        tool_call_id: message.tool_call_id,
        name: message.name,
        id: message.id,
      });
    }
    return message;
  });
}

export const isPlaceholder = (content) => /^\[\d+ characters, saved successfully\]$/.test(content.trim());

/**
 * Ends the run as soon as the model has sent its closing message along with a successful edit.
 * Otherwise every request would need one more call just to say "done".
 */
export function finishEarly(run) {
  return createMiddleware({
    name: "FinishEarly",
    beforeModel: {
      canJumpTo: ["end"],
      hook: () => {
        const finished = run.closing && !run.failed;
        run.failed = false;
        if (finished) return { jumpTo: "end" };
        run.closing = null;
        return undefined;
      },
    },
  });
}

/** Tries each model in turn. If all are at their limit, waits for the first to free up. */
export function resilientModel({ models, emit, signal, usage }) {
  return createMiddleware({
    name: "ResilientModel",
    wrapModelCall: async (request, handler) => {
      const messages = compact(request.messages);
      let lastError;
      for (let round = 0; round < 3; round += 1) {
        const waits = [];
        for (const model of models) {
          try {
            const response = await handler({ ...request, model, messages });
            usage.calls += 1;
            usage.tokens += tokensUsed(response);
            return response;
          } catch (error) {
            if (signal.aborted || !isTemporary(error)) throw error;
            lastError = error;
            emit({ type: "text-reset" });
            const wait = isLimit(error) ? retryDelay(error) : 1000;
            if (wait !== null) waits.push(wait);
          }
        }
        const wait = Math.min(...waits);
        if (!Number.isFinite(wait) || wait > MAX_WAIT_MS) break;
        emit({ type: "waiting", seconds: Math.ceil(wait / 1000) });
        await sleep(wait + 500, signal);
      }
      throw lastError;
    },
  });
}
