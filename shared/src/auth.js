import jwt from "jsonwebtoken";
import { HttpError } from "./errors.js";

export const SESSION_COOKIE = "token";
const SESSION_DAYS = 7;

function secret() {
  const value = process.env.JWT_SECRET;
  if (!value) throw new Error("JWT_SECRET is not set");
  return value;
}

export function signSession(user) {
  const token = jwt.sign({ id: String(user._id) }, secret(), { expiresIn: `${SESSION_DAYS}d` });
  return { token, maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 };
}

export function verifySession(token) {
  try {
    const session = jwt.verify(token, secret(), { algorithms: ["HS256"] });
    // Transfer tickets are signed with the same key but are not sessions.
    return session.id ? session : null;
  } catch {
    return null;
  }
}

/** Permission to move one user's data to another. Issued by the auth service, valid for a minute. */
export const signTransfer = (from, to) =>
  jwt.sign({ purpose: "transfer", from: String(from), to: String(to) }, secret(), { expiresIn: "1m" });

/** Guards the internal endpoints that each service offers for moving its own data. */
export function requireTransfer(req, _res, next) {
  try {
    const ticket = jwt.verify(req.headers.authorization?.replace(/^Bearer /, "") || "", secret(), { algorithms: ["HS256"] });
    if (ticket.purpose !== "transfer" || !ticket.from || !ticket.to) throw new Error("Not a transfer ticket");
    req.transfer = ticket;
  } catch {
    throw new HttpError(403, "Invalid transfer ticket");
  }
  next();
}

/** Accepts the browser's httpOnly cookie, or `Authorization: Bearer` for Postman and scripts. */
export function requireAuth(req, _res, next) {
  const bearer = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  const session = verifySession(bearer || req.cookies?.[SESSION_COOKIE] || "");
  if (!session) throw new HttpError(401, "Please sign in to continue");
  req.user = session;
  next();
}
