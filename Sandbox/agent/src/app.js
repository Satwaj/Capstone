import { timingSafeEqual } from "node:crypto";
import http from "node:http";
import express from "express";
import { Server } from "socket.io";
import { attachTerminals } from "./terminal.js";
import { Workspace, WorkspaceError } from "./workspace.js";

/**
 * The agent runs next to the user's project and is the only way in from outside:
 * a file API for the editor and AI, and a terminal over Socket.IO.
 */
export function createAgent({ root, previewUrl, token }) {
  const workspace = new Workspace(root);
  const starter = workspace.rememberStarter();
  const app = express();
  app.disable("x-powered-by");

  let expected = Buffer.from(token);
  const tokenIsValid = (value) => {
    const actual = Buffer.from(String(value || ""));
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  };

  // Any origin may call, because access depends on the token and not on cookies.
  app.use((req, res, next) => {
    res.set({
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PATCH",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Max-Age": "600",
    });
    if (req.method === "OPTIONS") return res.status(204).end();
    next();
  });

  app.get("/health", async (_req, res) => { await starter; res.json({ status: "ok" }); });

  app.use((req, _res, next) => {
    const value = req.headers.authorization?.replace(/^Bearer /, "");
    next(tokenIsValid(value) ? undefined : new WorkspaceError("Invalid sandbox token", 401));
  });
  app.use(express.json({ limit: "20mb" }));

  const list = (value, name) => {
    if (!Array.isArray(value) || value.length === 0) throw new WorkspaceError(`"${name}" must be a non-empty array`);
    return value;
  };

  // The workspace host starts sandboxes before anyone needs them, then hands one over with its real token.
  app.post("/token", (req, res) => {
    if (typeof req.body?.token !== "string" || req.body.token.length < 20) throw new WorkspaceError("Invalid token");
    expected = Buffer.from(req.body.token);
    io.disconnectSockets(true); // terminals opened with the old key
    res.json({ ok: true });
  });

  app.get("/status", async (_req, res) => res.json({ revision: await workspace.revision(), installing: Boolean(workspace.installing) }));

  app.get("/list-files", async (_req, res) => {
    res.json({ files: (await workspace.walk()).map((file) => file.path) });
  });

  app.get("/read-files", async (req, res) => {
    const files = String(req.query.files || "").split(",").filter(Boolean);
    list(files, "files");
    res.json({ files: await Promise.all(files.slice(0, 50).map((file) => workspace.read(file))) });
  });

  app.patch("/update-files", async (req, res) => {
    const updated = [];
    for (const { file, content, encoding } of list(req.body?.updates, "updates")) updated.push(await workspace.write(file, content, encoding));
    res.json({ updated });
  });

  app.post("/delete-files", async (req, res) => {
    const deleted = [];
    for (const file of list(req.body?.files, "files")) deleted.push(await workspace.remove(file));
    res.json({ deleted });
  });

  app.post("/rename-file", async (req, res) => {
    res.json({ path: await workspace.rename(req.body?.from, req.body?.to) });
  });

  app.post("/search", async (req, res) => {
    const query = String(req.body?.query || "").trim();
    if (!query) throw new WorkspaceError("Enter something to search for");
    res.json({ matches: await workspace.search(query) });
  });

  app.post("/exec", async (req, res) => {
    const command = String(req.body?.command || "").trim();
    if (!command || command.length > 2000) throw new WorkspaceError("Invalid command");
    const timeout = Math.min(Math.max(Number(req.body.timeout) || 60_000, 1000), 180_000);
    res.json(await workspace.exec(command, { timeout }));
  });

  app.get("/export", async (_req, res) => {
    res.json({ revision: await workspace.revision(), files: await workspace.export() });
  });

  app.post("/restore", async (req, res) => {
    const { files = [], prune = true, reset = false } = req.body ?? {};
    if (!reset) list(files, "files");
    await starter; // must be remembered before the first project overwrites it
    res.json(await workspace.restore(files, { prune, reset }));
  });

  app.get("/diagnostics", async (_req, res) => res.json(await workspace.diagnostics(previewUrl)));

  app.post("/build", async (_req, res) => res.json({ files: await workspace.build() }));

  app.use((_req, _res, next) => next(new WorkspaceError("Not found", 404)));
  app.use((error, _req, res, _next) => {
    const status = error.status || 500;
    if (status >= 500) console.error(error);
    res.status(status).json({ message: status >= 500 ? "Sandbox error" : error.message });
  });

  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: "*" }, maxHttpBufferSize: 1e6 });
  io.use((socket, next) => next(tokenIsValid(socket.handshake.auth?.token) ? undefined : new Error("Invalid sandbox token")));
  attachTerminals(io, workspace.root);
  return server;
}
