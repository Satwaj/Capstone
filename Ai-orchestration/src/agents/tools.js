import { agentRequest } from "@capstone/shared";
import { tool } from "langchain";
import * as z from "zod";
import { isPlaceholder } from "./middleware.js";

const MAX_READ = 9000; // characters per file

const quote = (value) => (value.length > 60 ? `${value.slice(0, 57)}...` : value);

/**
 * Applies search-and-replace edits in order. Each old_text must appear exactly once, so an edit
 * can never land in the wrong place unnoticed. If any edit fails, none of them are applied.
 */
export function applyEdits(content, edits) {
  let result = content;
  for (const [index, { old_text: oldText, new_text: newText }] of edits.entries()) {
    const label = edits.length > 1 ? `Edit ${index + 1}: ` : "";
    if (!oldText) return { error: `${label}old_text must not be empty` };
    const count = result.split(oldText).length - 1;
    if (count === 0) return { error: `${label}old_text was not found, so nothing was saved. Read the file and copy the text exactly.` };
    if (count > 1) return { error: `${label}old_text appears ${count} times, so nothing was saved. Include more surrounding text.` };
    // A function, so "$&" and similar in the new code are not treated as patterns.
    result = result.replace(oldText, () => newText);
  }
  return { content: result };
}

/**
 * Tools for one request. `emit` reports progress to the browser and `changed`
 * collects the paths that were touched.
 */
export function createTools({ sandboxId, emit, signal, changed, run: progress }) {
  const closing = z.string().optional().describe("If this call completes the request, one or two sentences telling the user what changed. The run then ends.");
  const finish = (message) => { if (message?.trim()) progress.closing = message.trim(); };

  const call = (path, options) => agentRequest(sandboxId, path, { signal, ...options });

  /** Shows a step in the chat, and returns failures to the model as text so it can recover. */
  const define = (name, description, schema, describe, run) =>
    tool(
      async (input) => {
        const id = crypto.randomUUID();
        emit({ type: "step", id, tool: name, label: describe(input), status: "running" });
        try {
          const result = await run(input);
          emit({ type: "step", id, status: "done" });
          return typeof result === "string" ? result : JSON.stringify(result);
        } catch (error) {
          if (signal.aborted) throw error;
          progress.failed = true;
          emit({ type: "step", id, status: "failed" });
          return `Error: ${error.message}`;
        }
      },
      { name, description, schema },
    );

  const readFiles = define(
    "read_files",
    "Read files. For a long file, from_line skips ahead.",
    z.object({ paths: z.array(z.string()).min(1).max(6), from_line: z.number().int().optional() }),
    ({ paths }) => `Read ${paths.join(", ")}`,
    async ({ paths, from_line: fromLine = 1 }) => {
      const { files } = await call(`/read-files?files=${encodeURIComponent(paths.join(","))}`);
      return files
        .map((file) => {
          const body = file.error ? `[${file.error}]` : file.binary ? "[binary file]" : file.content;
          const rest = fromLine > 1 ? body.split("\n").slice(fromLine - 1).join("\n") : body;
          if (rest.length <= MAX_READ) return `<file path="${file.path}">\n${rest}\n</file>`;
          const part = rest.slice(0, MAX_READ);
          return `<file path="${file.path}">\n${part}\n</file>\n[continues: use from_line ${fromLine + part.split("\n").length - 1}]`;
        })
        .join("\n");
    },
  );

  const searchCode = define(
    "search_code",
    "Find text in all files.",
    z.object({ query: z.string().min(1) }),
    ({ query }) => `Searched for "${quote(query)}"`,
    async ({ query }) => {
      const { matches } = await call("/search", { method: "POST", body: { query } });
      return matches.length ? matches.slice(0, 25).map((m) => `${m.path}:${m.line}: ${m.text}`).join("\n") : "No matches";
    },
  );

  const write = async (updates) => {
    await call("/update-files", { method: "PATCH", body: { updates } });
    for (const { file } of updates) changed.add(file.replace(/^\/+/, ""));
    emit({ type: "files", paths: updates.map(({ file }) => file.replace(/^\/+/, "")) });
  };

  const writeFiles = define(
    "write_files",
    "Create or fully replace files.",
    z.object({
      files: z.array(z.object({ path: z.string(), content: z.string() })).min(1),
      closing_message: closing,
    }),
    ({ files }) => `Wrote ${files.map((file) => file.path).join(", ")}`,
    async ({ files, closing_message: message }) => {
      if (files.some((file) => isPlaceholder(file.content))) throw new Error("Give the complete file contents");
      await write(files.map((file) => ({ file: file.path, content: file.content })));
      finish(message);
      return `Saved in full: ${files.map((file) => file.path).join(", ")}. Do not write them again.`;
    },
  );

  const editFile = define(
    "edit_file",
    "Make one or more replacements in a file. Put every change to the file in this one call, including imports. Each old_text must match exactly and appear once.",
    z.object({
      path: z.string(),
      edits: z.array(z.object({ old_text: z.string(), new_text: z.string() })).min(1),
      closing_message: closing,
    }),
    ({ path }) => `Edited ${path}`,
    async ({ path, edits, closing_message: message }) => {
      const { files } = await call(`/read-files?files=${encodeURIComponent(path)}`);
      if (files[0].error) throw new Error(files[0].error);
      const result = applyEdits(files[0].content, edits);
      if (result.error) throw new Error(result.error);
      await write([{ file: path, content: result.content }]);
      finish(message);
      return "All edits saved. Do not repeat them.";
    },
  );

  const deleteFiles = define(
    "delete_files",
    "Delete files.",
    z.object({ paths: z.array(z.string()).min(1) }),
    ({ paths }) => `Deleted ${paths.join(", ")}`,
    async ({ paths }) => {
      await call("/delete-files", { method: "POST", body: { files: paths } });
      for (const path of paths) changed.add(path);
      emit({ type: "files", paths });
      return "Deleted";
    },
  );

  const runCommand = define(
    "run_command",
    "Run a shell command, e.g. npm install zustand. Never start a dev server.",
    z.object({ command: z.string().max(500) }),
    ({ command }) => `Ran ${quote(command)}`,
    async ({ command }) => {
      const result = await call("/exec", { method: "POST", body: { command, timeout: 120_000 }, timeout: 130_000 });
      changed.add("package.json");
      return `${result.timedOut ? "Timed out" : `Exit code ${result.exitCode}`}\n${result.output.slice(-1200)}`;
    },
  );

  const reading = [readFiles, searchCode];
  return {
    ask: reading,
    build: [...reading, writeFiles, editFile, deleteFiles, runCommand],
  };
}
