import { Router } from "express";
import { isValidObjectId } from "mongoose";
import { badRequest, log, notFound, requireAdmin } from "@capstone/shared";
import { Checkpoint } from "../models/checkpoint.model.js";
import Project from "../models/project.model.js";
import Sandbox from "../models/sandbox.model.js";
import { deleteProject } from "../services/projects.js";
import { stop } from "../services/sandboxes.js";

const router = Router();
router.use(requireAdmin);

/** Every project of every user, newest first. Owners' names come from the auth service. */
router.get("/projects", async (_req, res) => {
  const [projects, live, versions] = await Promise.all([
    Project.find().sort({ lastOpenedAt: -1 }).limit(2000).lean(),
    Sandbox.find({ active: true }).lean(),
    Checkpoint.aggregate([
      { $match: { kind: { $ne: "publish" } } },
      { $group: { _id: "$project", count: { $sum: 1 } } },
    ]),
  ]);
  const running = new Map(live.map((sandbox) => [String(sandbox.project), sandbox.status]));
  const counts = new Map(versions.map((item) => [String(item._id), item.count]));
  res.json({
    projects: projects.map((project) => ({
      id: project._id,
      title: project.title,
      owner: project.user,
      createdAt: project.createdAt,
      lastOpenedAt: project.lastOpenedAt,
      status: running.get(String(project._id)) || null,
      published: Boolean(project.published?.slug),
      versions: counts.get(String(project._id)) || 0,
    })),
  });
});

router.post("/projects/delete", async (req, res) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100 || !ids.every((id) => isValidObjectId(id))) {
    throw badRequest("Choose between 1 and 100 projects");
  }
  const failed = [];
  for (const id of ids) {
    await deleteProject(id).catch((error) => {
      log.error("Admin could not delete a project", { projectId: id, error });
      failed.push(id);
    });
  }
  log.info("Admin deleted projects", { admin: req.user.id, deleted: ids.length - failed.length, failed: failed.length });
  res.json({ deleted: ids.length - failed.length, failed });
});

router.post("/projects/:id/stop", async (req, res) => {
  const live = isValidObjectId(req.params.id) && (await Sandbox.findOne({ project: req.params.id, active: true }));
  if (!live) throw notFound("This project is not running");
  await stop(live);
  res.status(204).end();
});

export default router;
