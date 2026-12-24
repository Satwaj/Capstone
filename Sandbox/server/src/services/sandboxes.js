import { randomUUID } from "node:crypto";
import { HttpError, agentRequest, fillTemplate, log, sandboxStart, sandboxToken, sandboxUrls } from "@capstone/shared";
import Project from "../models/project.model.js";
import Sandbox from "../models/sandbox.model.js";
import runtime from "../runtime/index.js";
import { latestCheckpoint, loadFiles, saveFromSandbox } from "./checkpoints.js";
import { templateFiles } from "./templates.js";

const LIFETIME_MS = (Number(process.env.SANDBOX_IDLE_MINUTES) || 20) * 60_000;
const MAX_PER_USER = Number(process.env.MAX_SANDBOXES_PER_USER) || 2;
const START_TIMEOUT_MS = 150_000;

const expiry = () => new Date(Date.now() + LIFETIME_MS);

const urls = (id) => ({
  previewUrl: fillTemplate(sandboxUrls().preview, { id }),
  agentUrl: fillTemplate(sandboxUrls().agent, { id }),
});

/** What the browser needs to use a sandbox. Only ever sent to its owner. */
export const present = (sandbox) => ({
  sandboxId: sandbox._id,
  projectId: sandbox.project,
  status: sandbox.status,
  error: sandbox.error,
  expiresAt: sandbox.expiresAt,
  agentToken: sandboxToken(sandbox._id),
  ...urls(sandbox._id),
});

export async function start(project, userId) {
  const existing = await Sandbox.findOne({ project: project._id, active: true });
  if (existing) {
    if (existing.status === "starting" || (await isAlive(existing._id))) return touch(existing);
    await stop(existing, { save: false });
  }

  const running = await Sandbox.countDocuments({ user: userId, active: true });
  if (running >= MAX_PER_USER) {
    throw new HttpError(409, `You can run ${MAX_PER_USER} sandboxes at once. Stop one from your projects page first.`);
  }

  const ready = await runtime.reserve?.().catch(() => null);
  let sandbox;
  try {
    sandbox = await Sandbox.create({ _id: ready || randomUUID(), project: project._id, user: userId, expiresAt: expiry() });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Sandbox.findOne({ project: project._id, active: true }); // another tab got there first
  }
  await Project.updateOne({ _id: project._id }, { lastOpenedAt: new Date() });

  // Runs in the background. The browser polls the status instead of holding a request open.
  const startedAt = Date.now();
  const record = (outcome) => sandboxStart.observe({ outcome }, (Date.now() - startedAt) / 1000);
  provision(sandbox, project).then(() => record("ok"), async (error) => {
    record("failed");
    log.error("Sandbox failed to start", { sandboxId: sandbox._id, error });
    await runtime.destroy(sandbox._id).catch(() => {});
    const message = error instanceof HttpError ? error.message : "The sandbox could not start. Please try again.";
    await Sandbox.updateOne({ _id: sandbox._id }, { status: "failed", active: false, error: message });
  });
  return sandbox;
}

async function provision(sandbox, project) {
  const checkpoint = await latestCheckpoint(project._id);
  const [files] = await Promise.all([
    checkpoint ? loadFiles(checkpoint) : templateFiles(project.template),
    runtime.create({ sandboxId: sandbox._id, projectId: project._id, restoreFromS3: !checkpoint }).then(() => waitUntilAlive(sandbox._id)),
  ]);
  if (files.length) {
    // A checkpoint is the whole project, so extra files are removed. A starter only adds to the base.
    await agentRequest(sandbox._id, "/restore", {
      method: "POST",
      body: { files, prune: Boolean(checkpoint) },
      timeout: 200_000,
    });
  }
  const updated = await Sandbox.updateOne({ _id: sandbox._id, active: true }, { status: "running", expiresAt: expiry() });
  if (updated.matchedCount === 0) return runtime.destroy(sandbox._id); // stopped while it was starting

  // Saved after the project opens, because nobody needs to wait for it.
  if (!checkpoint && !process.env.S3_BUCKET) {
    await saveFromSandbox(sandbox, { label: "Project created", kind: "manual" }).catch((error) =>
      log.warn("Could not save the first version", { sandboxId: sandbox._id, reason: error.message }),
    );
  }
}

const isAlive = (id) => agentRequest(id, "/status", { timeout: 8000 }).then(() => true, () => false);

async function waitUntilAlive(id) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await isAlive(id)) return;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new HttpError(504, "The sandbox took too long to start. Please try again.");
}

export async function touch(sandbox) {
  return Sandbox.findOneAndUpdate(
    { _id: sandbox._id, active: true },
    { expiresAt: expiry() },
    { returnDocument: "after" },
  ).then((updated) => updated || sandbox);
}

export async function stop(sandbox, { save = true } = {}) {
  if (save && sandbox.status === "running") {
    await saveFromSandbox(sandbox, { label: "Autosave", kind: "auto" }).catch((error) =>
      log.warn("Could not save before stopping", { sandboxId: sandbox._id, reason: error.message }),
    );
  }
  await Sandbox.updateOne({ _id: sandbox._id }, { status: "stopped", active: false });
  await runtime.destroy(sandbox._id).catch((error) =>
    log.warn("Runtime cleanup failed, the sweeper will retry", { sandboxId: sandbox._id, reason: error.message }),
  );
}
