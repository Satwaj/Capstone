import { Schema } from "mongoose";
import { db } from "../config/db.js";

const projectSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, required: true, index: true },
    title: { type: String, default: "Untitled Project", trim: true, maxlength: 80 },
    template: { type: String, default: "react" },
    lastRevision: String,
    lastOpenedAt: { type: Date, default: Date.now },
    published: {
      slug: { type: String, index: { unique: true, sparse: true } },
      checkpoint: Schema.Types.ObjectId,
      at: Date,
    },
  },
  { timestamps: true },
);

export default db.connection.model("project", projectSchema);
