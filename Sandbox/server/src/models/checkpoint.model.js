import { Schema } from "mongoose";
import { db } from "../config/db.js";

// File contents are stored once per project, keyed by their hash (the idea behind Git).
// A checkpoint is then only a list of paths and hashes, so 50 versions cost little more than one.
const blobSchema = new Schema({
  project: { type: Schema.Types.ObjectId, required: true },
  hash: { type: String, required: true },
  data: { type: Buffer, required: true },
});
blobSchema.index({ project: 1, hash: 1 }, { unique: true });

const checkpointSchema = new Schema({
  project: { type: Schema.Types.ObjectId, required: true },
  label: { type: String, required: true, maxlength: 120 },
  kind: { type: String, enum: ["manual", "auto", "ai", "publish"], required: true },
  files: [{ _id: false, path: String, hash: String, size: Number, binary: Boolean }],
  createdAt: { type: Date, default: Date.now },
});
checkpointSchema.index({ project: 1, createdAt: -1 });

export const Blob = db.connection.model("blob", blobSchema);
export const Checkpoint = db.connection.model("checkpoint", checkpointSchema);
