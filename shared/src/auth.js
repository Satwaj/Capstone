import jwt from "jsonwebtoken";
import { HttpError } from "./errors.js";

export const SESSION_COOKIE = "token";
const SESSION_DAYS = 7;

function secret() {
  const value = process.env.JWT_SECRET;
  if (!value) throw new Error("JWT_SECRET is not set");
  return value;
}

export function signSession(user, { admin = false } = {}) {
  const token = jwt.sign({ id: String(user._id), ...(admin ? { admin: true } : {}) }, secret(), { expiresIn: `${SESSION_DAYS}d` });
  return { token, maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 };
}

export function verifySession(token) {
  try {
    const session = jwt.verify(token, secret(), { algorithms: ["HS256"] });
    // Service tickets are signed with the same key but are not sessions.
    return session.id ? session : null;
  } catch {
    return null;
  }
}

/**
 * Permission for one service to ask another for one specific thing, such as moving a user's data.
 * Valid for a minute.
 */
export const signTicket = (purpose, data) => jwt.sign({ purpose, ...data }, secret(), { expiresIn: "1m" });

/** Guards the endpoints that services offer to each other. The ticket's content is in `req.ticket`. */
export const requireTicket = (purpose) => (req, _res, next) => {
  try {
    const ticket = jwt.verify(req.headers.authorization?.replace(/^Bearer /, "") || "", secret(), { algorithms: ["HS256"] });
    if (ticket.purpose !== purpose) throw new Error("Wrong purpose");
    req.ticket = ticket;
  } catch {
    throw new HttpError(403, "Invalid ticket");
  }
  next();
};

/** Accepts the browser's httpOnly cookie, or `Authorization: Bearer` for Postman and scripts. */
export function requireAuth(req, _res, next) {
  const bearer = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  const session = verifySession(bearer || req.cookies?.[SESSION_COOKIE] || "");
  if (!session) throw new HttpError(401, "Please sign in to continue");
  req.user = session;
  next();
}

/** Use after requireAuth. Admins are the Google accounts listed in ADMIN_EMAILS. */
export function requireAdmin(req, _res, next) {
  if (!req.user?.admin) throw new HttpError(404, "Not found"); // does not reveal that the page exists
  next();
}
