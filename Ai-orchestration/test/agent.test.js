import assert from "node:assert/strict";
import { test } from "node:test";
import { AIMessage, HumanMessage, ToolMessage } from "@langchain/core/messages";
import { rankFiles } from "../src/agents/context.js";
import { compact, finishEarly, isPlaceholder, retryDelay, tokensUsed } from "../src/agents/middleware.js";
import { textOf } from "../src/agents/code.agent.js";
import { applyEdits } from "../src/agents/tools.js";
import { friendlyError } from "../src/routes/agent.routes.js";

const edit = (old_text, new_text) => ({ old_text, new_text });

test("applyEdits makes several changes and keeps $ patterns literal", () => {
  assert.equal(applyEdits("a price b", [edit("price", "$& $1"), edit("b", "c")]).content, "a $& $1 c");
});

test("applyEdits refuses missing, repeated and empty matches, and applies nothing", () => {
  assert.match(applyEdits("abc", [edit("a", "z"), edit("x", "y")]).error, /Edit 2: .*not found/);
  assert.match(applyEdits("x x", [edit("x", "y")]).error, /2 times/);
  assert.match(applyEdits("abc", [edit("", "y")]).error, /empty/);
});

test("textOf reads both message formats", () => {
  assert.equal(textOf("hi"), "hi");
  assert.equal(textOf([{ type: "text", text: "a" }, { type: "tool_use" }, { type: "text", text: "b" }]), "ab");
});

test("provider errors become advice without leaking details", () => {
  assert.match(friendlyError(new Error("429 rate limit reached for org_123")), /usage limit/);
  assert.doesNotMatch(friendlyError(new Error("connect ECONNREFUSED 10.0.0.4")), /10\.0/);
});

test("compact drops code that is already on disk but keeps the latest result", () => {
  const code = "x".repeat(5000);
  const messages = [
    new HumanMessage("make a page"),
    new AIMessage({ content: "", tool_calls: [{ id: "1", name: "read_files", args: { paths: ["a"] } }] }),
    new ToolMessage({ content: code, tool_call_id: "1" }),
    new AIMessage({ content: "", tool_calls: [{ id: "2", name: "write_files", args: { files: [{ path: "a", content: code }] } }] }),
    new ToolMessage({ content: "Saved 1 file(s)", tool_call_id: "2" }),
  ];
  const result = compact(messages);
  assert.ok(JSON.stringify(result).length < 3000);
  assert.equal(result[4].content, "Saved 1 file(s)");
  assert.equal(result[3].tool_calls[0].args.files[0].path, "a");
  const edits = [new AIMessage({ content: "", tool_calls: [{ id: "3", name: "edit_file", args: { path: "a", edits: [{ old_text: "x", new_text: "y" }] } }] }), ...messages.slice(3)];
  assert.equal(compact(edits)[0].tool_calls[0].args.edits[0].new_text, "y", "edits must stay visible to the model");
  assert.equal(messages[3].tool_calls[0].args.files[0].content, code, "the original must not change");
});

test("retryDelay understands Groq's messages", () => {
  assert.equal(retryDelay(new Error("Please try again in 7.5s.")), 7500);
  assert.equal(retryDelay(new Error("Please try again in 1m2.5s.")), 62_500);
  assert.equal(retryDelay(new Error("something else")), null);
});

test("rankFiles prefers what the user names", () => {
  const files = ["src/App.jsx", "src/index.css", "src/components/Navbar.jsx", "src/components/Footer.jsx"];
  assert.deepEqual(rankFiles(files, "make Footer.jsx darker").slice(0, 2), ["src/components/Footer.jsx", "src/App.jsx"]);
});

test("a run ends after an edit that carries the closing message, but not when a tool failed", () => {
  const run = { closing: "Done", failed: true };
  const { beforeModel } = finishEarly(run);
  assert.equal(beforeModel.hook(), undefined, "a failure must give the model another turn");
  run.closing = "Done";
  assert.deepEqual(beforeModel.hook(), { jumpTo: "end" });
});

test("the model cannot save the placeholder it is shown for earlier files", () => {
  const [message] = compact([new AIMessage({ content: "", tool_calls: [{ id: "1", name: "write_files", args: { files: [{ path: "a", content: "real code" }] } }] })]);
  assert.equal(isPlaceholder(message.tool_calls[0].args.files[0].content), true);
  assert.equal(isPlaceholder("export default 1;"), false);
});

test("tokensUsed ignores the doubled total that streaming reports", () => {
  assert.equal(tokensUsed({ response_metadata: { usage: { prompt_tokens: 73, completion_tokens: 23, total_tokens: 192 } } }), 96);
  assert.equal(tokensUsed({ usage_metadata: { total_tokens: 97 } }), 97);
  assert.equal(tokensUsed({}), 0);
});
