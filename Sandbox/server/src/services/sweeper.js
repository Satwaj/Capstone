import { activeSandboxes, agentRequest, log } from "@capstone/shared";
import Project from "../models/project.model.js";
import Sandbox, { target } from "../models/sandbox.model.js";
import runtime from "../runtime/index.js";
import { saveFromSandbox } from "./checkpoints.js";
import { stop } from "./sandboxes.js";

const INTERVAL_MS = 60_000;
const STUCK_MS = 6 * 60_000;
let timer;
let mayHaveOrphans = true; // unknown until the first pass

/**
 * Compares what should be running with what is running, once a minute.
 * Unlike the Redis expiry events used before, nothing is lost if this service restarts:
 * the next pass simply finds the leftover and cleans it up.
 */
async function sweep() {
  const live = await Sandbox.find({ active: true });
  activeSandboxes.set(live.length);
  // On Render, asking would keep the workspace awake for nothing, so only ask when it matters.
  if (live.length === 0 && !mayHaveOrphans) return;

  const running = new Set(await runtime.list());
  for (const sandbox of live) {
    if (sandbox.status === "waiting") continue; // has no processes yet, and looks after itself
    try {
      const stuck = sandbox.status === "starting" && Date.now() - sandbox.createdAt > STUCK_MS;
      const vanished = sandbox.status === "running" && !running.has(sandbox._id);
      if (vanished) {
        log.warn("Sandbox disappeared, probably because its host restarted", { sandboxId: sandbox._id });
        await stop(sandbox, { save: false });
      } else if (sandbox.expiresAt < new Date() || stuck) {
        log.info("Stopping idle sandbox", { sandboxId: sandbox._id });
        await stop(sandbox);
      } else if (sandbox.status === "running") {
        await autosave(sandbox);
      }
    } catch (error) {
      log.warn("Sweep failed for sandbox", { sandboxId: sandbox._id, reason: error.message });
    }
  }
  await cleanOrphans(live, running);
}

async function autosave(sandbox) {
  const [{ revision }, project] = await Promise.all([
    agentRequest(target(sandbox), "/status", { timeout: 10_000 }),
    Project.findById(sandbox.project, "lastRevision").lean(),
  ]);
  if (project && project.lastRevision !== revision) await saveFromSandbox(sandbox, { label: "Autosave", kind: "auto" });
}

/** Removes pods or processes that no longer have a database record. */
async function cleanOrphans(live, running) {
  const wanted = new Set(live.map((sandbox) => sandbox._id));
  mayHaveOrphans = false;
  for (const id of running) {
    // Checked again here, because a sandbox may have been created since `live` was read.
    if (wanted.has(id) || (await Sandbox.exists({ _id: id, active: true }))) continue;
    log.info("Removing orphaned sandbox", { sandboxId: id });
    await runtime.destroy(id);
    mayHaveOrphans = true;
  }
}

export function startSweeper() {
  const loop = async () => {
    await sweep().catch((error) => log.warn("Sweep failed", { reason: error.message }));
    timer = setTimeout(loop, INTERVAL_MS);
    timer.unref();
  };
  timer = setTimeout(loop, 5000);
  timer.unref();
}

export const stopSweeper = () => clearTimeout(timer);
