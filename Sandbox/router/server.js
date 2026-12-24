import http from "node:http";
import { fillTemplate, isSandboxId, log, sandboxUrls } from "@capstone/shared";
import { createProxyServer } from "httpxy";

/**
 * Sends sandbox subdomains to the right place inside the cluster:
 *   {id}.preview.*  ->  Vite in that sandbox's pod
 *   {id}.agent.*    ->  file API and terminal in that sandbox's pod
 *   {slug}.site.*   ->  published site, served by the sandbox service
 */
const SANDBOX_API = (process.env.SANDBOX_API_URL || "http://sandbox-service").replace(/\/$/, "");
const PREVIEW = process.env.PREVIEW_INTERNAL_TEMPLATE || "http://sandbox-service-{id}";
const AGENT = sandboxUrls().agentInternal;
const proxy = createProxyServer({});
// Answer at once when a sandbox is not up yet, instead of leaving the caller waiting.
proxy.on("error", (_error, _req, res) => {
  if (typeof res?.writeHead !== "function") return res?.destroy();
  reply(res, 502, { message: "The sandbox is still starting or has stopped" });
});

const reply = (res, status, body) => {
  if (res.headersSent) return res.end();
  res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
  res.end(JSON.stringify(body));
};

function route(req) {
  const [name, kind] = (req.headers.host || "").split(":")[0].split(".");
  if (kind === "site" && /^[a-z0-9-]{3,80}$/.test(name)) return { slug: name };
  if (!isSandboxId(name)) return null;
  if (kind === "preview") return { target: fillTemplate(PREVIEW, { id: name }) };
  if (kind === "agent") return { target: fillTemplate(AGENT, { id: name }) };
  return null;
}

async function servePublished(req, res, slug) {
  const upstream = await fetch(`${SANDBOX_API}/api/sandbox/public/${slug}${req.url}`, {
    redirect: "manual",
    headers: { Accept: req.headers.accept || "*/*" },
    signal: AbortSignal.timeout(30_000),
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
  if (req.url.startsWith("/_status/")) return reply(res, 200, { status: "ok" });
  const destination = route(req);
  if (!destination) return reply(res, 404, { message: "Unknown sandbox address" });
  try {
    if (destination.slug) await servePublished(req, res, destination.slug);
    else await proxy.web(req, res, destination);
  } catch (error) {
    log.warn("Sandbox not reachable", { host: req.headers.host, reason: error.message });
    reply(res, 502, { message: "The sandbox is still starting or has stopped" });
  }
});

server.on("upgrade", async (req, socket, head) => {
  socket.on("error", () => socket.destroy());
  const destination = route(req);
  if (!destination?.target) return socket.destroy();
  try {
    await proxy.ws(req, socket, destination, head);
  } catch {
    socket.destroy();
  }
});

const port = Number(process.env.PORT) || 3000;
server.listen(port, () => log.info("Listening", { port, services: ["router"] }));
process.on("SIGTERM", () => { server.close(); setTimeout(() => process.exit(0), 5000).unref(); });
