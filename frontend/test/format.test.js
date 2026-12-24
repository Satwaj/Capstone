import assert from "node:assert/strict";
import { test } from "node:test";
import { titleFrom } from "../src/lib/format.js";

test("titleFrom makes a short name in any language", () => {
  assert.equal(titleFrom("Build me a habit tracker with streaks, saved in the browser"), "Habit tracker with streaks, saved in");
  assert.equal(titleFrom("**Goal:** a shop\n- item"), "Goal: a shop");
  assert.equal(titleFrom("मेरी दुकान की वेबसाइट"), "मेरी दुकान की वेबसाइट");
  assert.equal(titleFrom("make a"), "New project");
});
