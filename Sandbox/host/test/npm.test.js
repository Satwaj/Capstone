import assert from "node:assert/strict";
import { test } from "node:test";
import { missingPackages, splitSpec } from "../src/npm.js";

test("splitSpec understands scopes and versions", () => {
  assert.deepEqual(splitSpec("zustand"), ["zustand", ""]);
  assert.deepEqual(splitSpec("react@^19"), ["react", "^19"]);
  assert.deepEqual(splitSpec("@dnd-kit/core"), ["@dnd-kit/core", ""]);
  assert.deepEqual(splitSpec("@dnd-kit/core@6"), ["@dnd-kit/core", "6"]);
});

test("only packages that are absent or too old are installed", () => {
  const shared = { react: "19.2.8", vite: "8.4.6" };
  const manifest = { dependencies: { react: "^19.0.0", zustand: "^5.0.0" }, devDependencies: { vite: "^9.0.0" } };
  const satisfies = (version, range) => version.split(".")[0] === range.match(/\d+/)[0];
  assert.deepEqual(missingPackages(manifest, (name) => shared[name], satisfies), [["zustand", "^5.0.0"], ["vite", "^9.0.0"]]);
});
