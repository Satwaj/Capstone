import assert from "node:assert/strict";
import { test } from "node:test";

process.env.JWT_SECRET = "test-secret-for-unit-tests";
const { isSandboxId, rateLimit, requireAdmin, requireAuth, requireTicket, sandboxToken, signSession, signTicket, verifySandboxToken } = await import("../src/index.js");

const id = "3f0c1c9e-7a40-4d1b-9a53-0f5f1c1f2a77";
const other = "3f0c1c9e-7a40-4d1b-9a53-0f5f1c1f2a78";

test("a sandbox token opens one sandbox, and only for the project in it", () => {
  const mine = { sandboxId: id, projectId: "p1" };
  const token = sandboxToken(mine);
  assert.equal(verifySandboxToken(mine, token), true);
  assert.equal(verifySandboxToken({ ...mine, sandboxId: other }, token), false);
  assert.equal(verifySandboxToken({ ...mine, projectId: "p2" }, token), false, "the previous project's key must stop working");
  assert.equal(verifySandboxToken({ sandboxId: id }, token), false);
  assert.equal(verifySandboxToken(mine, ""), false);
  assert.equal(verifySandboxToken(mine, undefined), false);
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

const bearer = (token) => ({ headers: { authorization: `Bearer ${token}` }, cookies: {} });

test("tickets are not sessions, and work only for their own purpose", () => {
  const ticket = signTicket("transfer", { from: "guest", to: "google" });
  const { token } = signSession({ _id: "guest" });
  assert.throws(() => requireAuth(bearer(ticket), {}, () => {}), { status: 401 });
  assert.throws(() => requireTicket("transfer")(bearer(token), {}, () => {}), { status: 403 });
  assert.throws(() => requireTicket("purge")(bearer(ticket), {}, () => {}), { status: 403 });
  assert.throws(() => requireTicket("transfer")({ headers: {} }, {}, () => {}), { status: 403 });
  const req = bearer(ticket);
  requireTicket("transfer")(req, {}, () => {});
  assert.deepEqual([req.ticket.from, req.ticket.to], ["guest", "google"]);
});

test("only sessions signed for an admin pass requireAdmin", () => {
  const enter = (options) => {
    const req = bearer(signSession({ _id: "u", admin: true }, options).token);
    requireAuth(req, {}, () => {});
    let passed = false;
    requireAdmin(req, {}, () => { passed = true; });
    return passed;
  };
  assert.equal(enter({ admin: true }), true);
  assert.throws(() => enter(), { status: 404 }, "a field on the user record must not make an admin");
});
