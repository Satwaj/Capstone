import { agentRequest, log } from "@capstone/shared";
import { createAgent } from "langchain";
import { modelsFor } from "../config/models.js";
import { projectContext } from "./context.js";
import { finishEarly, resilientModel } from "./middleware.js";
import { ASK_PROMPT, BUILD_PROMPT, repairPrompt } from "./prompts.js";
import { createTools } from "./tools.js";

const MAX_REPAIRS = 2;
const RECURSION_LIMIT = 24; // about eight model calls

/** Text from a message chunk. Some providers send a string, others a list of parts. */
export const textOf = (content) =>
  typeof content === "string"
    ? content
    : (content || []).map((part) => (part.type === "text" ? part.text : "")).join("");

/**
 * Runs one request to the end. In Build mode it then compiles the project itself and,
 * if the model left errors behind, sends them back for up to two repair rounds.
 */
export async function runAgent({ message, history, mode, modelId, sandboxId, emit, signal }) {
  const models = modelsFor(modelId).map((model) => model.create());
  const usage = { calls: 0, tokens: 0 };
  const changed = new Set();
  const run = { closing: null, failed: false };
  const tools = createTools({ sandboxId, emit, signal, changed, run })[mode];

  const agent = createAgent({
    model: models[0],
    tools,
    systemPrompt: mode === "ask" ? ASK_PROMPT : BUILD_PROMPT,
    middleware: [finishEarly(run), resilientModel({ models, emit, signal, usage })],
  });

  const context = await projectContext(sandboxId, message, signal);
  let messages = [...history, { role: "user", content: `${context}\n\nRequest: ${message}` }];
  let reply = "";

  for (let attempt = 0; ; attempt += 1) {
    reply = "";
    run.closing = null;
    let state;
    const stream = await agent.stream(
      { messages },
      { streamMode: ["messages", "values"], recursionLimit: RECURSION_LIMIT, signal },
    );
    for await (const [kind, data] of stream) {
      if (kind === "values") {
        state = data;
        continue;
      }
      const [chunk] = data;
      if (chunk.getType() !== "ai") continue;
      const text = textOf(chunk.content);
      if (text) {
        reply += text;
        emit({ type: "text", text });
      }
      // Text before a tool call is thinking out loud. Only the last message is the answer.
      if (chunk.tool_call_chunks?.length && reply) {
        reply = "";
        emit({ type: "text-reset" });
      }
    }

    if (run.closing) reply = run.closing;

    if (mode === "ask" || changed.size === 0 || attempt >= MAX_REPAIRS) break;
    const result = await agentRequest(sandboxId, "/diagnostics", { signal, timeout: 60_000 }).catch(() => null);
    if (!result || result.ok) break;

    log.info("Repairing AI output", { sandboxId, attempt: attempt + 1, errors: result.errors.length });
    emit({ type: "repair", attempt: attempt + 1 });
    emit({ type: "text-reset" });
    messages = [...state.messages, { role: "user", content: repairPrompt(result.errors) }];
  }

  log.info("AI request finished", { sandboxId, mode, ...usage, files: changed.size });
  return { reply: reply.trim(), files: [...changed], usage };
}
