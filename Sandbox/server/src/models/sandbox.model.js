import { Schema } from "mongoose";
import { db } from "../config/db.js";

const sandboxSchema = new Schema(
  {
    _id: String,
    project: { type: Schema.Types.ObjectId, required: true },
    user: { type: Schema.Types.ObjectId, required: true },
    status: { type: String, enum: ["waiting", "starting", "running", "failed", "stopped"], default: "starting" },
    active: { type: Boolean, default: true },
    admitted: { type: Boolean, default: false }, // has a place on the server, instead of waiting for one
    error: String,
    lastSeenAt: { type: Date, default: Date.now }, // the last sign of an open editor
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

// The database guarantees one live sandbox per project, even if two tabs press Start together.
sandboxSchema.index({ project: 1 }, { unique: true, partialFilterExpression: { active: true } });
sandboxSchema.index({ user: 1, active: 1 });
sandboxSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60, partialFilterExpression: { active: false } });

/** Which sandbox to talk to, and for which project. Both are needed to get in. */
export const target = (sandbox) => ({ sandboxId: sandbox._id, projectId: String(sandbox.project) });

const Sandbox = db.connection.model("sandbox", sandboxSchema);

/** False once the sandbox has been handed to another project, or has stopped. */
export const stillHolds = (sandbox) => Sandbox.exists({ _id: sandbox._id, project: sandbox.project, active: true });

export default Sandbox;
