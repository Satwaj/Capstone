import assert from "node:assert/strict";
import { test } from "node:test";

process.env.JWT_SECRET = "test-secret-for-unit-tests";
const { isSandboxId, rateLimit, requireAuth, requireTransfer, sandboxToken, signSession, signTransfer, verifySandboxToken } = await import("../src/index.js");

const id = "3f0c1c9e-7a40-4d1b-9a53-0f5f1c1f2a77";
const other = "3f0c1c9e-7a40-4d1b-9a53-0f5f1c1f2a78";

test("a sandbox token only opens its own sandbox", () => {
  assert.equal(verifySandboxToken(id, sandboxToken(id)), true);
  assert.equal(verifySandboxToken(other, sandboxToken(id)), false);
  assert.equal(verifySandboxToken(id, ""), false);
  assert.equal(verifySandboxToken(id, undefined), false);
});

test("ids that could redirect an internal request are rejected", () => {
  assert.equal(isSandboxId(id), true);
  for (const bad of ["evil.com/#", "../x", `${id}.evil.com`, "", null, { $ne: 1 }]) assert.equal(isSandboxId(bad), false);
});

test("requireAuth accepts a cookie or bearer token and rejects anything else", () => {
  const { token } = signSession({ _id: "abc" });
  for (const req of [{ headers: {}, cookies: { token } }, { headers: { authorization: `Bearer ${token}` }, cookies: {} }]) {
    let called = false;
    requireAuth(req, {}, () => { called = true; });
    assert.ok(called);
    assert.equal(req.user.id, "abc");
  }
  assert.throws(() => requireAuth({ headers: {}, cookies: { token: `${token}x` } }, {}, () => {}), { status: 401 });
});

test("the rate limiter blocks after the limit, per user", async () => {
  const limit = rateLimit({ name: "test", limit: 2, windowSec: 60 });
  const res = { set() {} };
  const call = (user) => limit({ user: { id: user } }, res, () => {});
  await call("a");
  await call("a");
  await assert.rejects(call("a"), { status: 429 });
  await call("b");
});

test("a transfer ticket is not a session, and a session is not a transfer ticket", () => {
  const bearer = (token) => ({ headers: { authorization: `Bearer ${token}` }, cookies: {} });
  const ticket = signTransfer("guest", "google");
  const { token } = signSession({ _id: "guest" });
  assert.throws(() => requireAuth(bearer(ticket), {}, () => {}), { status: 401 });
  assert.throws(() => requireTransfer(bearer(token), {}, () => {}), { status: 403 });
  assert.throws(() => requireTransfer({ headers: {} }, {}, () => {}), { status: 403 });
  const req = bearer(ticket);
  requireTransfer(req, {}, () => {});
  assert.deepEqual([req.transfer.from, req.transfer.to], ["guest", "google"]);
});
