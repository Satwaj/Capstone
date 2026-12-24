import { createHmac, timingSafeEqual } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Sandbox ids end up in internal URLs, so anything that is not a UUID is rejected (SSRF guard). */
export const isSandboxId = (id) => typeof id === "string" && UUID.test(id);

/**
 * The key to a sandbox while it holds one particular project. It is derived from the server secret,
 * so services can recompute it without a lookup, and the sandbox itself never sees the secret.
 *
 * A sandbox can be handed from one project to another. The project is part of the key, so whoever is
 * still working on the previous one (an old tab, an AI request, an autosave) is locked out at that
 * moment, and can never read or write the wrong project.
 */
export function sandboxToken({ sandboxId, projectId }) {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is not set");
  if (!sandboxId || !projectId) throw new Error("A sandbox token needs a sandbox and a project");
  return createHmac("sha256", process.env.JWT_SECRET).update(`sandbox:${sandboxId}:${projectId}`).digest("base64url");
}

export function verifySandboxToken({ sandboxId, projectId }, token) {
  if (!isSandboxId(sandboxId) || !projectId || typeof token !== "string") return false;
  const expected = Buffer.from(sandboxToken({ sandboxId, projectId }));
  const actual = Buffer.from(token);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
