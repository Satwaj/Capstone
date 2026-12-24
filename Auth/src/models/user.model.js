import { Schema } from "mongoose";
import { db } from "../config/db.js";

const userSchema = new Schema(
  {
    // Guests get a generated `guest:<uuid>` value, which keeps the unique index valid.
    googleId: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    avatar: String,
    isGuest: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export default db.connection.model("user", userSchema);
