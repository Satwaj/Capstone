import { Schema } from "mongoose";
import { db } from "../config/db.js";

const messageSchema = new Schema({
  user: { type: Schema.Types.ObjectId, required: true },
  project: { type: Schema.Types.ObjectId, required: true },
  role: { type: String, enum: ["user", "assistant"], required: true },
  content: { type: String, required: true, maxlength: 20_000 },
  files: [String],
  createdAt: { type: Date, default: Date.now },
});
messageSchema.index({ user: 1, project: 1, createdAt: -1 });
messageSchema.index({ project: 1 });

export default db.connection.model("message", messageSchema);
