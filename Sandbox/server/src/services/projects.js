import { serviceUrl, signTicket } from "@capstone/shared";
import Project from "../models/project.model.js";
import Sandbox from "../models/sandbox.model.js";
import { deleteAll } from "./checkpoints.js";
import { stop } from "./sandboxes.js";

/**
 * Deletes a project and everything that belongs to it: its running sandbox, chats, saved versions,
 * files and published site. The project itself goes last, so a failure can simply be tried again.
 */
export async function deleteProject(projectId) {
  const live = await Sandbox.findOne({ project: projectId, active: true });
  if (live) await stop(live, { save: false });

  const response = await fetch(`${serviceUrl("ai")}/api/ai/purge`, {
    method: "POST",
    headers: { Authorization: `Bearer ${signTicket("purge", { project: String(projectId) })}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Deleting chats failed with ${response.status}`);

  await Sandbox.deleteMany({ project: projectId });
  await deleteAll(projectId);
  await Project.deleteOne({ _id: projectId });
}
