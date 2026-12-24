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
    return jwt.verify(token, secret(), { algorithms: ["HS256"] });
  } catch {
    return null;
  }
}

/** Accepts the browser's httpOnly cookie, or `Authorization: Bearer` for Postman and scripts. */
export function requireAuth(req, _res, next) {
  const bearer = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  const session = verifySession(bearer || req.cookies?.[SESSION_COOKIE] || "");
  if (!session) throw new HttpError(401, "Please sign in to continue");
  req.user = session;
  next();
}
