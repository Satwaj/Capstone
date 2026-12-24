import assert from "node:assert/strict";
import { test } from "node:test";

process.env.JWT_SECRET = "test-secret-for-unit-tests";
const { podManifest } = await import("../src/runtime/kubernetes.js");
const { templateFiles, templates } = await import("../src/services/templates.js");

const sandboxId = "3f0c1c9e-7a40-4d1b-9a53-0f5f1c1f2a77";

test("sandbox pods are locked down", () => {
  const { spec } = podManifest({ sandboxId, projectId: "p1" });
  assert.equal(spec.automountServiceAccountToken, false);
  assert.equal(spec.securityContext.runAsNonRoot, true);
  for (const container of [...spec.initContainers, ...spec.containers]) {
    assert.equal(container.securityContext.allowPrivilegeEscalation, false, container.name);
    assert.ok(container.resources.limits.memory, container.name);
  }
});

test("AWS keys reach only the sync container, and only when S3 is on", () => {
  assert.doesNotMatch(JSON.stringify(podManifest({ sandboxId, projectId: "p1" })), /AWS_/);
  process.env.S3_BUCKET = "bucket";
  const holders = podManifest({ sandboxId, projectId: "p1" }).spec.containers.filter((c) => JSON.stringify(c).includes("AWS_"));
  delete process.env.S3_BUCKET;
  assert.deepEqual(holders.map((c) => c.name), ["sync-agent"]);
});

test("every starter except the blank one brings its own App.jsx", async () => {
  for (const { id } of templates) {
    const paths = (await templateFiles(id)).map((file) => file.path);
    assert.equal(paths.includes("src/App.jsx"), id !== "react", id);
  }
  assert.deepEqual(await templateFiles("../../src"), []);
});
