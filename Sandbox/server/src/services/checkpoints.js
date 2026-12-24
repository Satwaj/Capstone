import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { HttpError, agentRequest, notFound } from "@capstone/shared";
import { Blob, Checkpoint } from "../models/checkpoint.model.js";
import Project from "../models/project.model.js";
import { stillHolds, target } from "../models/sandbox.model.js";

const KEEP = 50;

const toBuffer = (file) => Buffer.from(file.content, file.encoding === "base64" ? "base64" : "utf8");

const queues = new Map();

/** Runs saves for one project in turn, so cleanup never removes a file another save is about to use. */
function inTurn(projectId, task) {
  const key = String(projectId);
  const result = (queues.get(key) || Promise.resolve()).then(task);
  const settled = result.catch(() => {}).finally(() => {
    if (queues.get(key) === settled) queues.delete(key);
  });
  queues.set(key, settled);
  return result;
}

/** Stores a set of files as a new checkpoint. Unchanged files are not stored again. */
export const saveFiles = (projectId, files, details) => inTurn(projectId, () => store(projectId, files, details));

async function store(projectId, files, { label, kind }) {
  const entries = files.map((file) => {
    const buffer = toBuffer(file);
    return {
      path: file.path,
      hash: createHash("sha256").update(buffer).digest("hex"),
      size: buffer.length,
      binary: file.encoding === "base64",
      buffer,
    };
  });

  const known = new Set(
    (await Blob.find({ project: projectId, hash: { $in: entries.map((e) => e.hash) } }, "hash").lean()).map((b) => b.hash),
  );
  const missing = new Map(entries.filter((entry) => !known.has(entry.hash)).map((entry) => [entry.hash, entry]));
  if (missing.size) {
    await Blob.bulkWrite(
      [...missing.values()].map(({ hash, buffer }) => ({
        updateOne: {
          filter: { project: projectId, hash },
          update: { $setOnInsert: { data: gzipSync(buffer) } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  }

  const checkpoint = await Checkpoint.create({
    project: projectId,
    label,
    kind,
    files: entries.map(({ path, hash, size, binary }) => ({ path, hash, size, binary })),
  });
  await prune(projectId, checkpoint);
  return checkpoint;
}

/** Saves the live state of a sandbox. Returns the newest checkpoint when nothing has changed. */
export async function saveFromSandbox(sandbox, { label, kind }) {
  const { files, revision } = await agentRequest(target(sandbox), "/export", { timeout: 60_000 });
  // The files were read while the sandbox may just have been handed to another project.
  if (!(await stillHolds(sandbox))) throw new HttpError(409, "This project was closed while it was being saved");
  const latest = await latestCheckpoint(sandbox.project);
  let checkpoint = latest;
  if (!latest || !sameFiles(latest, files) || (kind === "manual" && latest.kind === "auto")) {
    checkpoint = await saveFiles(sandbox.project, files, { label, kind });
  }
  await Project.updateOne({ _id: sandbox.project }, { lastRevision: revision });
  return checkpoint;
}

function sameFiles(checkpoint, files) {
  if (checkpoint.files.length !== files.length) return false;
  const hashes = new Map(checkpoint.files.map((file) => [file.path, file.hash]));
  return files.every((file) => hashes.get(file.path) === createHash("sha256").update(toBuffer(file)).digest("hex"));
}

export const latestCheckpoint = (project) =>
  Checkpoint.findOne({ project, kind: { $ne: "publish" } }).sort({ createdAt: -1 }).lean();

export async function findCheckpoint(project, id) {
  const checkpoint = await Checkpoint.findOne({ _id: id, project }).lean();
  if (!checkpoint) throw notFound("Checkpoint not found");
  return checkpoint;
}

export async function readBlob(project, hash) {
  const blob = await Blob.findOne({ project, hash }).lean();
  return blob ? gunzipSync(blob.data.buffer) : null;
}

export async function loadFiles(checkpoint) {
  const blobs = await Blob.find({ project: checkpoint.project, hash: { $in: checkpoint.files.map((f) => f.hash) } }).lean();
  const byHash = new Map(blobs.map((blob) => [blob.hash, gunzipSync(blob.data.buffer)]));
  return checkpoint.files
    .filter((file) => byHash.has(file.hash))
    .map((file) => ({
      path: file.path,
      encoding: file.binary ? "base64" : "utf8",
      content: byHash.get(file.hash).toString(file.binary ? "base64" : "utf8"),
    }));
}

/** What changed between two checkpoints, with both versions of each text file. */
export async function compare(before, after) {
  const old = new Map((before?.files || []).map((file) => [file.path, file]));
  const changes = [];
  for (const file of after.files) {
    const previous = old.get(file.path);
    old.delete(file.path);
    if (previous?.hash !== file.hash) changes.push({ path: file.path, status: previous ? "modified" : "added", previous, file });
  }
  for (const previous of old.values()) changes.push({ path: previous.path, status: "deleted", previous });

  const text = async (entry) => {
    if (!entry || entry.binary || entry.size > 200_000) return null;
    return (await readBlob(after.project, entry.hash))?.toString("utf8") ?? null;
  };
  return Promise.all(
    changes.slice(0, 100).map(async ({ path, status, previous, file }) => ({
      path,
      status,
      before: await text(previous),
      after: await text(file),
    })),
  );
}

async function prune(project, saved) {
  const stale = [];
  // Autosaves exist to survive a crash, so only the newest is kept. History is for real milestones.
  if (saved.kind === "auto") stale.push({ kind: "auto", _id: { $ne: saved._id } });

  // Keep the site that is live now as well as the one being published.
  if (saved.kind === "publish") {
    const live = (await Project.findById(project, "published").lean())?.published?.checkpoint;
    stale.push({ kind: "publish", _id: { $nin: [saved._id, live].filter(Boolean) } });
  }

  const old = await Checkpoint.find({ project, kind: { $ne: "publish" } }, "_id").sort({ createdAt: -1 }).skip(KEEP).lean();
  if (old.length) stale.push({ _id: { $in: old.map((checkpoint) => checkpoint._id) } });
  if (!stale.length) return;

  const { deletedCount } = await Checkpoint.deleteMany({ project, $or: stale });
  if (!deletedCount) return;
  const used = await Checkpoint.distinct("files.hash", { project });
  await Blob.deleteMany({ project, hash: { $nin: used } });
}

export const deleteAll = (project) => Promise.all([Checkpoint.deleteMany({ project }), Blob.deleteMany({ project })]);
