import { Router } from "express";
import { isValidObjectId } from "mongoose";
import { HttpError, aiRequests, aiTokens, badRequest, log, rateLimit, requireAuth, requireTicket, verifySandboxToken } from "@capstone/shared";
import { IMPROVE_PROMPT } from "../agents/prompts.js";
import { availableModels } from "../config/models.js";
import Message from "../models/message.model.js";

const router = Router();

/**
 * The AI libraries take longer to load than everything else together, and most visits to the site
 * never need them. They are loaded on first use, or a little earlier when somebody opens a project.
 */
let loading;
const loadAgent = () => (loading ??= Promise.all([import("../agents/code.agent.js"), import("../config/providers.js")])
  .then(([agent, providers]) => ({ ...agent, ...providers })));

/** Called by the auth service when a guest signs in with Google. */
router.post("/transfer", requireTicket("transfer"), async (req, res) => {
  await Message.updateMany({ user: req.ticket.from }, { user: req.ticket.to });
  res.status(204).end();
});

/** Called by the sandbox service when a project is deleted. */
router.post("/purge", requireTicket("purge"), async (req, res) => {
  await Message.deleteMany({ project: req.ticket.project });
  res.status(204).end();
});

router.use(requireAuth);

const HISTORY = 6;

/** Turns a provider error into something the user can act on, without leaking details. */
export function friendlyError(error) {
  const text = `${error.status || error.statusCode || ""} ${error.message || ""}`;
  if (/recursion/i.test(text)) return "This turned out to be a big task. Your files are saved: ask me to continue.";
  if (/429|rate.?limit|capacity|413|too large/i.test(text)) return "The AI service is at its usage limit. Wait a minute or pick another model.";
  if (/401|403|api.?key|unauthori[sz]ed/i.test(text)) return "The AI key was rejected. Check the key in the server settings.";
  if (error instanceof HttpError) return error.message;
  return "The AI could not finish. Your files are saved, so you can try again.";
}

router.get("/models", (_req, res) => {
  // The editor asks for this when it opens, which is a good moment to get ready.
  setTimeout(() => loadAgent().catch(() => {}), 3000).unref();
  res.json({ models: availableModels().map(({ id, label, hint }) => ({ id, label, hint })) });
});

router.param("projectId", (req, _res, next, id) => next(isValidObjectId(id) ? undefined : badRequest("Invalid project id")));

router.get("/history/:projectId", async (req, res) => {
  const messages = await Message.find({ user: req.user.id, project: req.params.projectId }).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ messages: messages.reverse().map(({ _id, role, content, files, createdAt }) => ({ id: _id, role, content, files, createdAt })) });
});

router.delete("/history/:projectId", async (req, res) => {
  await Message.deleteMany({ user: req.user.id, project: req.params.projectId });
  res.status(204).end();
});

const limits = [
  rateLimit({ name: "ai-minute", limit: 8, windowSec: 60 }),
  rateLimit({ name: "ai-day", limit: Number(process.env.AI_DAILY_LIMIT) || 25, windowSec: 86_400 }),
];

/** Prompt generator: turns a rough idea into a detailed brief with one small model call. */
router.post("/improve-prompt", rateLimit({ name: "improve", limit: 20, windowSec: 3600 }), async (req, res) => {
  const idea = typeof req.body?.idea === "string" ? req.body.idea.trim() : "";
  if (!idea) throw badRequest("Write an idea first");
  if (idea.length > 2000) throw badRequest("That idea is too long. Keep it under 2,000 characters.");
  if (availableModels().length === 0) throw new HttpError(503, "No AI key is configured on the server");
  try {
    const { createHelper, textOf } = await loadAgent();
    const reply = await createHelper().invoke([
      { role: "system", content: IMPROVE_PROMPT },
      { role: "user", content: `<idea>\n${idea}\n</idea>` },
    ], { signal: AbortSignal.timeout(30_000) });
    const prompt = textOf(reply.content).trim();
    if (!prompt) throw new Error("Empty reply");
    res.json({ prompt });
  } catch (error) {
    log.warn("Prompt generator failed", { reason: error.message });
    throw new HttpError(503, friendlyError(error).replace("Your files are saved, so you can try again.", "Please try again."));
  }
});

/** Streams progress as Server-Sent Events. Each `data:` line is one JSON object with a `type`. */
router.post("/invoke", ...limits, async (req, res) => {
  const { message, projectId, sandboxId, sandboxToken, mode = "build", model } = req.body || {};
  if (typeof message !== "string" || !message.trim()) throw badRequest("Write a message first");
  if (message.length > 8000) throw badRequest("That message is too long. Keep it under 8,000 characters.");
  if (!["build", "ask"].includes(mode)) throw badRequest("Unknown mode");
  if (!isValidObjectId(projectId)) throw badRequest("Invalid project id");
  // Only the sandbox's owner is ever given its token, so this proves ownership.
  const sandbox = { sandboxId, projectId };
  if (!verifySandboxToken(sandbox, sandboxToken)) throw new HttpError(403, "You do not have access to this sandbox");
  if (availableModels().length === 0) throw new HttpError(503, "No AI key is configured on the server");

  const scope = { user: req.user.id, project: projectId };
  const history = (await Message.find(scope).sort({ createdAt: -1 }).limit(HISTORY).lean())
    .reverse()
    .map(({ role, content }) => ({ role, content: content.slice(0, 500) }));
  await Message.create({ ...scope, role: "user", content: message.trim() });

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  const emit = (event) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`); };
  const ping = setInterval(() => { if (!res.writableEnded) res.write(": ping\n\n"); }, 15_000);

  // Closing the tab or pressing Stop ends the run, so no tokens are spent on nobody.
  const controller = new AbortController();
  res.on("close", () => { if (!res.writableFinished) controller.abort(); });

  try {
    const { runAgent } = await loadAgent();
    const result = await runAgent({ message: message.trim(), history, mode, modelId: model, sandbox, emit, signal: controller.signal });
    aiRequests.inc({ mode, outcome: "ok" });
    aiTokens.inc(result.usage.tokens);
    const reply = result.reply || "Done.";
    await Message.create({ ...scope, role: "assistant", content: reply.slice(0, 20_000), files: result.files });
    emit({ type: "done", reply, files: result.files, usage: result.usage });
  } catch (error) {
    aiRequests.inc({ mode, outcome: controller.signal.aborted ? "stopped" : "failed" });
    if (!controller.signal.aborted) {
      log.error("AI request failed", { error });
      emit({ type: "error", message: friendlyError(error) });
    }
  } finally {
    clearInterval(ping);
    res.end();
  }
});

export default router;
