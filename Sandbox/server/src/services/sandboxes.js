import { randomUUID } from "node:crypto";
import { HttpError, agentRequest, fillTemplate, log, sandboxStart, sandboxToken, sandboxUrls } from "@capstone/shared";
import Project from "../models/project.model.js";
import Sandbox, { target } from "../models/sandbox.model.js";
import runtime from "../runtime/index.js";
import { latestCheckpoint, loadFiles, saveFromSandbox } from "./checkpoints.js";
import { templateFiles } from "./templates.js";

const LIFETIME_MS = (Number(process.env.SANDBOX_IDLE_MINUTES) || 20) * 60_000;
const MAX_PER_USER = Number(process.env.MAX_SANDBOXES_PER_USER) || 1;
// A small server without Kubernetes does well with one person at a time, and badly with two.
const MAX_ACTIVE = Number(process.env.MAX_ACTIVE_SANDBOXES) || (process.env.SANDBOX_RUNTIME === "workspace" ? 1 : Infinity);
const START_TIMEOUT_MS = 150_000;
const WAIT_STEP_MS = 4000;
const ABANDONED_MS = 150_000; // an open editor reports every minute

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
  agentToken: sandboxToken(target(sandbox)),
  ...urls(sandbox._id),
});

/**
 * Opens a project. If this person already has a sandbox running for another project, that sandbox is
 * reused: only the files are exchanged, which takes seconds. Starting a new one means new processes,
 * and on a small free server that takes most of a minute.
 */
export async function start(project, userId) {
  const existing = await Sandbox.findOne({ project: project._id, active: true });
  if (existing) {
    if (["starting", "waiting"].includes(existing.status) || (await isAlive(existing))) return touch(existing);
    await stop(existing, { save: false });
  }
  await Project.updateOne({ _id: project._id }, { lastOpenedAt: new Date() });

  // Someone who gives up waiting for one project and opens another should not stand in line twice.
  await Sandbox.updateMany({ user: userId, active: true, status: "waiting" }, { status: "stopped", active: false });
  const mine = await Sandbox.find({ user: userId, active: true }).sort({ lastSeenAt: 1 });
  const same = mine.find((sandbox) => String(sandbox.project) === String(project._id));
  if (same) return same; // the same project was opened twice at once
  if (mine.length >= MAX_PER_USER) {
    // Still starting for another project? Letting it finish and reusing it beats beginning again.
    const candidate = await whenStarted(mine[0]);
    const reused = candidate && (await reuse(candidate, project));
    if (reused) return reused;
    await stop(candidate || mine[0]);
  }

  const ready = await runtime.reserve?.().catch(() => null);
  let sandbox;
  try {
    sandbox = await Sandbox.create({ _id: ready || randomUUID(), project: project._id, user: userId, expiresAt: expiry() });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Sandbox.findOne({ project: project._id, active: true }); // another tab got there first
  }
  inBackground(sandbox, () => createAndFill(sandbox, project));
  return sandbox;
}

async function whenStarted(sandbox) {
  let current = sandbox;
  for (let waited = 0; current?.status === "starting" && waited < 20_000; waited += 400) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    current = await Sandbox.findOne({ _id: sandbox._id, active: true });
  }
  return current;
}

/** Gives a running sandbox to another project of the same person. Returns null if that is not possible. */
async function reuse(sandbox, project) {
  // With S3 the pod is tied to one project's folder in the bucket.
  if (sandbox.status !== "running" || process.env.S3_BUCKET || !(await isAlive(sandbox))) return null;
  await saveBeforeLeaving(sandbox);
  const moved = await Sandbox.findOneAndUpdate(
    { _id: sandbox._id, active: true, status: "running", project: sandbox.project },
    { project: project._id, status: "starting", lastSeenAt: new Date(), expiresAt: expiry(), $unset: { error: 1 } },
    { returnDocument: "after" },
  );
  if (!moved) return null;
  try {
    // From here on the previous project's key no longer opens this sandbox.
    await changeKey(sandbox, moved);
  } catch (error) {
    log.warn("Could not hand over the sandbox, starting a new one", { sandboxId: sandbox._id, reason: error.message });
    await Sandbox.updateOne({ _id: sandbox._id }, { status: "stopped", active: false });
    return null;
  }
  inBackground(moved, () => fill(moved, project, { reused: true }));
  return moved;
}

async function changeKey(before, after) {
  const token = sandboxToken(target(after));
  await agentRequest(target(before), "/token", { method: "POST", body: { token }, timeout: 20_000 });
  await runtime.remember?.({ sandboxId: after._id, token });
}

/** Runs the slow part without holding the request open. The browser follows along by asking for the status. */
function inBackground(sandbox, work) {
  const startedAt = Date.now();
  const record = (outcome) => sandboxStart.observe({ outcome }, (Date.now() - startedAt) / 1000);
  work().then(() => record("ok"), async (error) => {
    record("failed");
    log.error("Sandbox failed to start", { sandboxId: sandbox._id, error });
    await runtime.destroy(sandbox._id).catch(() => {});
    const message = error instanceof HttpError && error.status !== 502 ? error.message : "The project could not start. Please try again.";
    await Sandbox.updateOne({ _id: sandbox._id }, { status: "failed", active: false, error: message });
  });
}

async function createAndFill(sandbox, project) {
  const isNew = !(await latestCheckpoint(project._id));
  const create = () => runtime.create({ sandboxId: sandbox._id, projectId: project._id, restoreFromS3: isNew });
  for (;;) {
    if (await admit(sandbox)) {
      try {
        await create();
        break;
      } catch (error) {
        if (error.status !== 503) throw error;
      }
    }
    // The server is full. Somebody who has left makes room at once; otherwise this person waits in
    // line, and their project opens by itself.
    if (await stopAbandoned(sandbox._id)) continue;
    if (!(await keepWaiting(sandbox._id))) return;
    await new Promise((resolve) => setTimeout(resolve, WAIT_STEP_MS));
  }
  await waitUntilAlive(sandbox);
  await fill(sandbox, project);
}

/**
 * Takes a place if one is free. Checked one person at a time, so two who arrive together cannot
 * both get the last place. Whoever has waited longest goes first.
 */
let admission = Promise.resolve();
function admit(sandbox) {
  const result = admission.then(async () => {
    const taken = await Sandbox.countDocuments({ _id: { $ne: sandbox._id }, active: true, admitted: true });
    if (taken >= MAX_ACTIVE) return false;
    const earlier = await Sandbox.exists({
      _id: { $ne: sandbox._id }, active: true, status: "waiting",
      createdAt: { $lt: sandbox.createdAt }, lastSeenAt: { $gt: new Date(Date.now() - 30_000) },
    });
    if (earlier) return false;
    const { matchedCount } = await Sandbox.updateOne({ _id: sandbox._id, active: true }, { admitted: true, status: "starting" });
    return matchedCount > 0;
  });
  admission = result.catch(() => {});
  return result;
}

/** Who else is using the server or waiting for it, not counting people who have left. */
export async function othersActive(userId) {
  const others = await Sandbox.find({
    user: { $ne: userId }, active: true, lastSeenAt: { $gt: new Date(Date.now() - ABANDONED_MS) },
  }, "status admitted").lean();
  const using = others.filter((sandbox) => sandbox.admitted).length;
  return { using, waiting: others.filter((sandbox) => sandbox.status === "waiting").length, busy: using >= MAX_ACTIVE };
}

/** Stays in line for as long as the page is open. It says so each time it asks for the status. */
async function keepWaiting(id) {
  const waiting = await Sandbox.findOneAndUpdate(
    { _id: id, active: true, lastSeenAt: { $gt: new Date(Date.now() - 60_000) } },
    { status: "waiting", admitted: false, expiresAt: expiry() },
  );
  if (!waiting) await Sandbox.updateOne({ _id: id }, { status: "stopped", active: false });
  return Boolean(waiting);
}

async function stopAbandoned(exceptId) {
  const abandoned = await Sandbox.findOne({
    _id: { $ne: exceptId }, active: true, status: "running", lastSeenAt: { $lt: new Date(Date.now() - ABANDONED_MS) },
  }).sort({ lastSeenAt: 1 });
  if (!abandoned) return false;
  await stop(abandoned);
  return true;
}

/** Puts the project's files into a running sandbox. */
async function fill(sandbox, project, { reused = false } = {}) {
  const checkpoint = await latestCheckpoint(project._id);
  const files = checkpoint ? await loadFiles(checkpoint) : await templateFiles(project.template);
  if (files.length || reused) {
    // A checkpoint is the whole project, so extra files are removed. A starter only adds to the base,
    // which a reused sandbox has to put back first.
    const body = { files, prune: Boolean(checkpoint), reset: reused && !checkpoint };
    await persistently(sandbox, () => agentRequest(target(sandbox), "/restore", { method: "POST", body, timeout: 60_000 }));
  }

  const updated = await Sandbox.updateOne({ _id: sandbox._id, active: true }, { status: "running", lastSeenAt: new Date(), expiresAt: expiry() });
  if (updated.matchedCount === 0) return runtime.destroy(sandbox._id); // stopped while it was starting

  // Saved after the project opens, because nobody needs to wait for it.
  if (!checkpoint && !process.env.S3_BUCKET) {
    const current = await Sandbox.findById(sandbox._id);
    if (String(current?.project) !== String(project._id)) return undefined;
    await saveFromSandbox(current, { label: "Project created", kind: "manual" }).catch((error) =>
      log.warn("Could not save the first version", { sandboxId: sandbox._id, reason: error.message }),
    );
  }
  return undefined;
}

/** Repeats a request that failed because the sandbox was briefly unreachable. Restoring files twice is harmless. */
async function persistently(sandbox, request) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await request();
    } catch (error) {
      if (attempt >= 4 || ![502, 503].includes(error.status)) throw error;
      log.warn("Sandbox unreachable, trying again", { sandboxId: sandbox._id, attempt });
      await waitUntilAlive(sandbox);
    }
  }
}

const isAlive = (sandbox) => agentRequest(target(sandbox), "/status", { timeout: 8000 }).then(() => true, () => false);

async function waitUntilAlive(sandbox) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await isAlive(sandbox)) return;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new HttpError(504, "The sandbox took too long to start. Please try again.");
}

export async function touch(sandbox) {
  return Sandbox.findOneAndUpdate(
    { _id: sandbox._id, active: true },
    { expiresAt: expiry(), lastSeenAt: new Date() },
    { returnDocument: "after" },
  ).then((updated) => updated || sandbox);
}

const saveBeforeLeaving = (sandbox) =>
  saveFromSandbox(sandbox, { label: "Autosave", kind: "auto" }).catch((error) =>
    log.warn("Could not save before stopping", { sandboxId: sandbox._id, reason: error.message }),
  );

export async function stop(sandbox, { save = true } = {}) {
  if (save && sandbox.status === "running") await saveBeforeLeaving(sandbox);
  await Sandbox.updateOne({ _id: sandbox._id }, { status: "stopped", active: false });
  await runtime.destroy(sandbox._id).catch((error) =>
    log.warn("Runtime cleanup failed, the sweeper will retry", { sandboxId: sandbox._id, reason: error.message }),
  );
}
