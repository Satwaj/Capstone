import { createHmac, timingSafeEqual } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Sandbox ids end up in internal URLs, so anything that is not a UUID is rejected (SSRF guard). */
export const isSandboxId = (id) => typeof id === "string" && UUID.test(id);

/**
 * Each sandbox has its own token, derived from the server secret. Services can recompute it
 * without a lookup, and the sandbox itself only ever holds its own token, never the secret.
 */
export function sandboxToken(sandboxId) {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is not set");
  return createHmac("sha256", process.env.JWT_SECRET).update(`sandbox:${sandboxId}`).digest("base64url");
}

export function verifySandboxToken(sandboxId, token) {
  if (!isSandboxId(sandboxId) || typeof token !== "string") return false;
  const expected = Buffer.from(sandboxToken(sandboxId));
  const actual = Buffer.from(token);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
