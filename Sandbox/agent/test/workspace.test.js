import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { Workspace } from "../src/workspace.js";

let root;
let workspace;

before(async () => {
  const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "agent-")));
  root = path.join(base, "project");
  await fs.mkdir(root);
  await fs.writeFile(path.join(base, "secret.txt"), "secret");
  workspace = new Workspace(root);
});
after(() => fs.rm(path.dirname(root), { recursive: true, force: true }));

test("writes, reads and lists files", async () => {
  await workspace.write("src/App.jsx", "hello");
  assert.equal((await workspace.read("/src/App.jsx")).content, "hello");
  assert.deepEqual((await workspace.walk()).map((f) => f.path), ["src/App.jsx"]);
});

test("cannot leave the project with ..", async () => {
  for (const bad of ["../secret.txt", "src/../../secret.txt", "..", "", "a\0b"]) {
    await assert.rejects(workspace.write(bad, "x"), undefined, bad);
  }
  assert.match((await workspace.read("../secret.txt")).error, /outside/);
});

test("cannot leave the project through a symlink", async (t) => {
  try {
    await fs.symlink(path.dirname(root), path.join(root, "link"), "junction");
  } catch {
    return t.skip("symlinks are not allowed here");
  }
  assert.match((await workspace.read("link/secret.txt")).error, /outside/);
  await assert.rejects(workspace.write("link/new.txt", "x"), /outside/);
  await fs.rm(path.join(root, "link"), { recursive: false, force: true }).catch(() => fs.unlink(path.join(root, "link")));
});

test("restore makes the project match exactly", async () => {
  await workspace.write("old.js", "old");
  await workspace.restore([{ path: "src/App.jsx", content: "new" }, { path: "a.bin", encoding: "base64", content: "AAEC" }]);
  assert.deepEqual((await workspace.walk()).map((f) => f.path), ["a.bin", "src/App.jsx"]);
  const exported = await workspace.export();
  assert.equal(exported.find((f) => f.path === "a.bin").content, "AAEC");
});

test("revision changes only when files change", async () => {
  const first = await workspace.revision();
  assert.equal(await workspace.revision(), first);
  await workspace.write("b.js", "b");
  assert.notEqual(await workspace.revision(), first);
});

test("search finds text and rename refuses to overwrite", async () => {
  await workspace.write("c.js", "const Needle = 1");
  assert.deepEqual((await workspace.search("needle")).map((m) => [m.path, m.line]), [["c.js", 1]]);
  await assert.rejects(workspace.rename("c.js", "b.js"), /already exists/);
});

test("a reused sandbox goes back to the starter, without the last project's files", async () => {
  await workspace.restore([{ path: "index.html", content: "starter" }]);
  await workspace.rememberStarter();
  await workspace.write("secret-of-last-project.js", "x");
  await workspace.write("index.html", "changed");
  await workspace.restore([{ path: "src/App.jsx", content: "next project" }], { reset: true, prune: false });
  assert.deepEqual((await workspace.walk()).map((f) => f.path), ["index.html", "src/App.jsx"]);
  assert.equal((await workspace.read("index.html")).content, "starter");
});
