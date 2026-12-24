import { timingSafeEqual } from "node:crypto";
import { createReadStream, readdirSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { pipeline } from "node:stream";
import { createProxyServer } from "httpxy";
import { SandboxManager } from "./src/manager.js";

/**
 * Workspace host: runs sandboxes as Linux processes instead of Kubernetes pods.
 * Render and similar platforms cannot create containers on demand, so this is how
 * sandboxes work there. It runs untrusted code, so it holds no database or AI keys.
 *
 *   /host/sandboxes            management API, host key required
 *   /s/:id/agent/*             file API and terminal, checked by that sandbox's own token
 *   /s/:id/preview/*           live preview
 *   /p/:slug/*                 published sites, fetched from the API
 */
const HOST_KEY = process.env.WORKSPACE_HOST_KEY;
if (!HOST_KEY || HOST_KEY.length < 16) {
  console.error("WORKSPACE_HOST_KEY must be set to at least 16 characters");
  process.exit(1);
}
delete process.env.WORKSPACE_HOST_KEY;

const PREPARED = "/opt/prepared/development"; // made by prepare.js
const prepared = new Set(readdirSync(PREPARED));
const API_URL = process.env.API_URL?.replace(/\/$/, "");
const manager = new SandboxManager({
  maxSandboxes: Number(process.env.MAX_SANDBOXES) || 2,
  idleMs: (Number(process.env.IDLE_MINUTES) || 20) * 60_000,
});
await manager.init();

const proxy = createProxyServer({ xfwd: true });
// Answer at once when a sandbox is not up yet, instead of leaving the caller waiting.
proxy.on("error", (_error, req, res) => {
  if (typeof res?.writeHead !== "function") return res?.destroy();
  stillStarting(req, res);
});

const json = (res, status, body) => {
  if (res.headersSent) return res.end();
  res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
  res.end(JSON.stringify(body));
};

const WAITING_PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="refresh" content="1"><title>Starting</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;font:16px system-ui,sans-serif;color:#57534e;background:#fafaf9"><p role="status">Starting your preview</p></body></html>`;

/** The preview frame gets a page that keeps trying. Everything else gets a normal error. */
function stillStarting(req, res) {
  if (res.headersSent) return res.end();
  if (!req.headers.accept?.includes("text/html")) return json(res, 502, { message: "The sandbox is still starting" });
  res.writeHead(503, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "1" });
  return res.end(WAITING_PAGE);
}

function keyIsValid(req) {
  const actual = Buffer.from(String(req.headers["x-host-key"] || ""));
  const expected = Buffer.from(HOST_KEY);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function readJson(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 10_000) throw new Error("Body too large");
  }
  return JSON.parse(body || "{}");
}

/**
 * The standard packages (React, icons, charts) are the same for every project. They are sent
 * straight from disk, compressed and cacheable, so they cost Vite nothing.
 */
function servePrepared(req, res) {
  const file = req.url.match(/^\/s\/[0-9a-f-]{36}\/preview\/@fs\/opt\/prepared\/development\/([\w-]+\.js)(\?.*)?$/)?.[1];
  if (!file || !prepared.has(file)) return false;
  const gzip = /\bgzip\b/.test(req.headers["accept-encoding"] || "");
  res.writeHead(200, {
    "Content-Type": "text/javascript",
    "Cache-Control": "public, max-age=86400",
    "Access-Control-Allow-Origin": "*",
    Vary: "Accept-Encoding",
    ...(gzip ? { "Content-Encoding": "gzip" } : {}),
  });
  pipeline(createReadStream(path.join(PREPARED, gzip ? `${file}.gz` : file)), res, () => {});
  return true;
}

/** Finds which sandbox process a URL belongs to. */
function route(req) {
  const match = req.url.match(/^\/s\/([0-9a-f-]{36})\/(agent|preview)(\/.*)?$/);
  if (!match) return null;
  const [, id, kind, rest] = match;
  const sandbox = manager.get(id);
  if (!sandbox) return { missing: true };
  sandbox.lastActive = Date.now();
  if (kind === "agent") {
    req.url = rest || "/";
    return { target: `http://127.0.0.1:${sandbox.agentPort}`, building: req.method === "POST" && req.url === "/build" && sandbox };
  }
  // Vite was started with this path as its base, so it needs the full URL.
  return { target: `http://127.0.0.1:${sandbox.previewPort}` };
}

async function handleManagement(req, res, pathname) {
  if (!keyIsValid(req)) return json(res, 401, { message: "Invalid host key" });
  const id = pathname.split("/")[3];
  if (req.method === "GET" && !id) return json(res, 200, { sandboxes: manager.list() });
  if (req.method === "POST" && id === "reserve") return json(res, 200, { id: manager.reserve() });
  if (req.method === "POST" && pathname.endsWith("/token")) {
    manager.remember(id, (await readJson(req)).token);
    return json(res, 200, { id });
  }
  if (req.method === "POST" && !id) {
    const body = await readJson(req);
    await manager.create(body.id, body.token);
    return json(res, 201, { id: body.id });
  }
  if (req.method === "DELETE" && id) {
    await manager.destroy(id);
    return json(res, 200, { id });
  }
  return json(res, 404, { message: "Not found" });
}

async function handlePublished(req, res) {
  if (!API_URL) return json(res, 404, { message: "Not found" });
  // Relative asset links only resolve when the address ends in a slash.
  if (/^\/p\/[a-z0-9-]+$/.test(req.url)) {
    res.writeHead(308, { Location: `${req.url}/` });
    return res.end();
  }
  const upstream = await fetch(`${API_URL}/api/sandbox/public${req.url.slice(2)}`, {
    redirect: "manual",
    headers: { Accept: req.headers.accept || "*/*" },
    signal: AbortSignal.timeout(60_000),
  });
  const headers = { "X-Content-Type-Options": "nosniff" };
  for (const name of ["content-type", "cache-control"]) {
    const value = upstream.headers.get(name);
    if (value) headers[name] = value;
  }
  res.writeHead(upstream.status, headers);
  res.end(Buffer.from(await upstream.arrayBuffer()));
}

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, "http://host");
    if (pathname === "/healthz") return json(res, 200, { status: "ok", sandboxes: manager.size });
    if (pathname.startsWith("/host/")) return await handleManagement(req, res, pathname);
    if (pathname.startsWith("/p/")) return await handlePublished(req, res);

    if (servePrepared(req, res)) return undefined;
    const destination = route(req);
    if (!destination || destination.missing) return json(res, 404, { message: "This sandbox is not running" });
    if (destination.building) await manager.makeRoomForBuild(destination.building, res);
    await proxy.web(req, res, { target: destination.target });
  } catch (error) {
    if (!error.status) console.error(`${req.method} ${req.url.split("?")[0]}: ${error.message}`);
    if (error.status) return json(res, error.status, { message: error.message });
    stillStarting(req, res);
  }
});

server.on("upgrade", async (req, socket, head) => {
  socket.on("error", () => socket.destroy());
  const destination = route(req);
  if (!destination?.target) return socket.destroy();
  try {
    await proxy.ws(req, socket, { target: destination.target }, head);
  } catch {
    socket.destroy();
  }
});

const port = Number(process.env.PORT) || 8090;
server.listen(port, () => {
  console.log(`Workspace host listening on ${port}`);
  manager.prepareStandby();
});

process.on("SIGTERM", async () => {
  server.close();
  await manager.destroyAll();
  process.exit(0);
});
