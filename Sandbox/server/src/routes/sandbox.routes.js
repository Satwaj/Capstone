import { randomBytes } from "node:crypto";
import { Router } from "express";
import { zipSync } from "fflate";
import mime from "mime";
import { isValidObjectId } from "mongoose";
import { HttpError, agentRequest, badRequest, fillTemplate, notFound, rateLimit, requireAuth, requireTicket, sandboxUrls } from "@capstone/shared";
import adminRouter from "./admin.routes.js";
import { Checkpoint } from "../models/checkpoint.model.js";
import Project from "../models/project.model.js";
import Sandbox, { stillHolds, target } from "../models/sandbox.model.js";
import {
  compare, findCheckpoint, latestCheckpoint, loadFiles, readBlob, saveFiles, saveFromSandbox,
} from "../services/checkpoints.js";
import runtime from "../runtime/index.js";
import { deleteProject } from "../services/projects.js";
import { othersActive, present, start, stop, touch } from "../services/sandboxes.js";
import { isTemplate, templates } from "../services/templates.js";

const router = Router();
const MAX_PROJECTS = 30;

const publishUrl = (slug) => fillTemplate(sandboxUrls().site, { slug });

function presentProject(project, live) {
  const { _id, title, template, createdAt, updatedAt, lastOpenedAt, published } = project;
  return {
    _id, title, template, createdAt, updatedAt, lastOpenedAt,
    sandbox: live ? { sandboxId: live._id, status: live.status } : null,
    published: published?.slug ? { url: publishUrl(published.slug), at: published.at } : null,
  };
}

const NOT_PUBLISHED = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Site not found</title>
<body style="margin:0;min-height:100vh;display:grid;place-content:center;padding:24px;font:16px/1.5 system-ui,sans-serif;color:#292524;background:#fafaf9">
<h1 style="font-size:24px;margin:0 0 8px">This site is not online</h1><p style="margin:0;max-width:38ch;color:#57534e">Its owner may have taken it offline or deleted the project. If it is yours, open the project and press Publish to get the current link.</p></body></html>`;

/* ── Published sites: public, no sign-in ─────────────────────────────────── */

router.get("/public/:slug{/*path}", async (req, res) => {
  const project = await Project.findOne({ "published.slug": String(req.params.slug) }).lean();
  const checkpoint = project && (await Checkpoint.findById(project.published.checkpoint).lean());
  if (!checkpoint) {
    if (req.accepts(["json", "html"]) !== "html") throw notFound("This site is not published");
    return res.status(404).set("Cache-Control", "no-store").send(NOT_PUBLISHED);
  }

  const wanted = (req.params.path || []).join("/") || "index.html";
  const find = (name) => checkpoint.files.find((file) => file.path === name);
  // Page addresses fall back to index.html so client-side routes work. Missing assets stay 404.
  const file = find(wanted) || (/\.\w+$/.test(wanted) ? null : find("index.html"));
  const body = file && (await readBlob(project._id, file.hash));
  if (!body) throw notFound("File not found");

  res.set({
    "Content-Type": mime.getType(file.path) || "application/octet-stream",
    "Cache-Control": file.path.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache",
    "Access-Control-Allow-Origin": "*",
    // This is somebody else's code. If opened on the API's own address, the browser treats it
    // as a separate origin, so it can never read a signed-in user's session.
    "Content-Security-Policy": "sandbox allow-scripts allow-forms allow-popups allow-modals",
  });
  res.send(body);
});

/** Called by the auth service when a guest signs in with Google. */
router.post("/transfer", requireTicket("transfer"), async (req, res) => {
  const { from, to } = req.ticket;
  await Project.updateMany({ user: from }, { user: to });
  await Sandbox.updateMany({ user: from }, { user: to });
  res.status(204).end();
});

/* ── Everything below needs a signed-in user ─────────────────────────────── */

router.use(requireAuth);
router.use("/admin", adminRouter);

router.param("projectId", async (req, _res, next, id) => {
  const project = isValidObjectId(id) && (await Project.findOne({ _id: id, user: req.user.id }));
  if (!project) return next(notFound("Project not found"));
  req.project = project;
  next();
});

router.param("sandboxId", async (req, _res, next, id) => {
  const sandbox = await Sandbox.findOne({ _id: String(id), user: req.user.id });
  if (!sandbox) return next(notFound("Sandbox not found"));
  req.sandbox = sandbox;
  next();
});

const liveSandbox = async (project) => {
  const sandbox = await Sandbox.findOne({ project: project._id, active: true, status: "running" });
  if (!sandbox) throw new HttpError(409, "Open the project first, then try again");
  return sandbox;
};

const cleanTitle = (value) => {
  const title = typeof value === "string" ? value.trim() : "";
  if (!title || title.length > 80) throw badRequest("Enter a title of up to 80 characters");
  return title;
};

/** Is somebody else using the server? Admins also see how many people. */
router.get("/availability", async (req, res) => {
  const { busy, using, waiting } = await othersActive(req.user.id);
  res.json(req.user.admin ? { busy, using, waiting } : { busy });
});

/* Projects */

router.get("/templates", (_req, res) => res.json({ templates }));

let lastWake = 0;

router.get("/project", async (req, res) => {
  // Someone is looking at their projects, so they may open one soon.
  if (Date.now() - lastWake > 60_000) { lastWake = Date.now(); runtime.wake?.(); }
  const [projects, live] = await Promise.all([
    Project.find({ user: req.user.id }).sort({ lastOpenedAt: -1 }).lean(),
    Sandbox.find({ user: req.user.id, active: true }).lean(),
  ]);
  const byProject = new Map(live.map((sandbox) => [String(sandbox.project), sandbox]));
  res.json({ projects: projects.map((project) => presentProject(project, byProject.get(String(project._id)))) });
});

router.post("/project", rateLimit({ name: "project", limit: 30, windowSec: 3600 }), async (req, res) => {
  const title = cleanTitle(req.body?.title);
  const template = req.body.template || "react";
  if (!isTemplate(template)) throw badRequest("Unknown template");
  if ((await Project.countDocuments({ user: req.user.id })) >= MAX_PROJECTS) {
    throw new HttpError(409, `You can have ${MAX_PROJECTS} projects. Delete one you no longer need.`);
  }
  if ((await othersActive(req.user.id)).busy) {
    throw new HttpError(409, "Not yet: someone else is using Capstone right now. Please wait a few minutes and try again.");
  }
  const project = await Project.create({ user: req.user.id, title, template });
  res.status(201).json({ message: "Project created successfully", project: presentProject(project) });
});

router.get("/project/:projectId", async (req, res) => {
  const live = await Sandbox.findOne({ project: req.project._id, active: true }).lean();
  res.json({ project: presentProject(req.project, live) });
});

router.patch("/project/:projectId", async (req, res) => {
  req.project.title = cleanTitle(req.body?.title);
  await req.project.save();
  res.json({ project: presentProject(req.project) });
});

router.delete("/project/:projectId", async (req, res) => {
  await deleteProject(req.project._id);
  res.status(204).end();
});

router.get("/project/:projectId/download", async (req, res) => {
  const live = await Sandbox.findOne({ project: req.project._id, active: true, status: "running" });
  const checkpoint = await latestCheckpoint(req.project._id);
  const fromSandbox = live && (await agentRequest(target(live), "/export").catch(() => null));
  const files = fromSandbox?.files || (checkpoint && (await loadFiles(checkpoint)));
  if (!files) throw new HttpError(409, "Open the project once before downloading it");

  const entries = Object.fromEntries(
    files.map((file) => [file.path, new Uint8Array(Buffer.from(file.content, file.encoding === "base64" ? "base64" : "utf8"))]),
  );
  const name = req.project.title.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "") || "project";
  res.attachment(`${name}.zip`).type("zip").send(Buffer.from(zipSync(entries, { level: 6 })));
});

/* Checkpoints */

const presentCheckpoint = ({ _id, label, kind, createdAt, files }) => ({ _id, label, kind, createdAt, fileCount: files.length });

router.get("/project/:projectId/checkpoints", async (req, res) => {
  const checkpoints = await Checkpoint.find({ project: req.project._id, kind: { $ne: "publish" } }).sort({ createdAt: -1 }).lean();
  res.json({ checkpoints: checkpoints.map(presentCheckpoint) });
});

router.post("/project/:projectId/checkpoints", rateLimit({ name: "checkpoint", limit: 60, windowSec: 600 }), async (req, res) => {
  const label = String(req.body?.label || "Saved version").trim().slice(0, 120);
  const kind = req.body?.kind === "ai" ? "ai" : "manual";
  const checkpoint = await saveFromSandbox(await liveSandbox(req.project), { label, kind });
  res.status(201).json({ checkpoint: presentCheckpoint(checkpoint) });
});

router.get("/project/:projectId/checkpoints/:checkpointId/changes", async (req, res) => {
  if (!isValidObjectId(req.params.checkpointId)) throw notFound("Checkpoint not found");
  const checkpoint = await findCheckpoint(req.project._id, req.params.checkpointId);
  const previous = await Checkpoint.findOne({
    project: req.project._id, kind: { $ne: "publish" }, createdAt: { $lt: checkpoint.createdAt },
  }).sort({ createdAt: -1 }).lean();
  res.json({ changes: await compare(previous, checkpoint) });
});

router.post("/project/:projectId/checkpoints/:checkpointId/restore", async (req, res) => {
  if (!isValidObjectId(req.params.checkpointId)) throw notFound("Checkpoint not found");
  const checkpoint = await findCheckpoint(req.project._id, req.params.checkpointId);
  const sandbox = await liveSandbox(req.project);
  // Read the target first: saving the current state can prune old versions.
  const files = await loadFiles(checkpoint);
  await saveFromSandbox(sandbox, { label: "Before restore", kind: "manual" });
  await agentRequest(target(sandbox), "/restore", { method: "POST", body: { files }, timeout: 200_000 });
  await saveFromSandbox(sandbox, { label: `Restored: ${checkpoint.label}`.slice(0, 120), kind: "manual" });
  res.json({ message: "Version restored" });
});

/* Publishing */

const slugFor = (title) => {
  const words = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `${words || "site"}-${randomBytes(3).toString("hex")}`;
};

/**
 * Builds the project and puts the result online. The link is chosen once and then stays the same.
 */
async function publish(projectId, sandbox) {
  const { files } = await agentRequest(target(sandbox), "/build", { method: "POST", timeout: 200_000 });
  if (!(await stillHolds(sandbox))) throw new HttpError(409, "The project was closed while it was being published. Open it and publish again.");
  const checkpoint = await saveFiles(projectId, files, { label: "Published site", kind: "publish" });

  // Read again here: the copy from the start of the request may be older than the last publish.
  const project = await Project.findById(projectId);
  if (!project) throw notFound("Project not found");
  project.published = { slug: project.published?.slug || slugFor(project.title), checkpoint: checkpoint._id, at: new Date() };
  await project.save();
  return presentProject(project).published;
}

// One at a time, from the build to the new link. Two together would need too much memory, and could
// each choose a link of their own, leaving the first one dead.
let lastPublish = Promise.resolve();
function publishInTurn(projectId, sandbox) {
  const result = lastPublish.then(() => publish(projectId, sandbox));
  lastPublish = result.catch(() => {});
  return result;
}

router.post("/project/:projectId/publish", rateLimit({ name: "publish", limit: 10, windowSec: 600 }), async (req, res) => {
  res.json({ published: await publishInTurn(req.project._id, await liveSandbox(req.project)) });
});

router.delete("/project/:projectId/publish", async (req, res) => {
  await Project.updateOne({ _id: req.project._id }, { $unset: { published: 1 } });
  await Checkpoint.deleteMany({ project: req.project._id, kind: "publish" });
  res.status(204).end();
});

/* Sandboxes */

router.post("/start", rateLimit({ name: "start", limit: 20, windowSec: 600 }), async (req, res) => {
  const { projectId } = req.body || {};
  const project = isValidObjectId(projectId) && (await Project.findOne({ _id: projectId, user: req.user.id }));
  if (!project) throw notFound("Project not found");
  res.status(201).json(present(await start(project, req.user.id)));
});

router.get("/instances/:sandboxId", async (req, res) => {
  if (req.sandbox.status === "waiting") await Sandbox.updateOne({ _id: req.sandbox._id }, { lastSeenAt: new Date() });
  res.json(present(req.sandbox));
});

/** The open editor calls this every minute. When the calls stop, the sandbox expires. */
router.post("/instances/:sandboxId/heartbeat", async (req, res) => {
  if (!req.sandbox.active) throw new HttpError(410, "This sandbox has stopped");
  res.json(present(await touch(req.sandbox)));
});

/** The browser sends this when the editor's tab is closed, so the next person does not wait for nobody. */
router.post("/instances/:sandboxId/leave", async (req, res) => {
  await Sandbox.updateOne({ _id: req.sandbox._id, active: true }, { lastSeenAt: new Date(0), expiresAt: new Date(Date.now() + 3 * 60_000) });
  res.status(204).end();
});

router.delete("/instances/:sandboxId", async (req, res) => {
  if (req.sandbox.active) await stop(req.sandbox);
  res.status(204).end();
});

export default router;
