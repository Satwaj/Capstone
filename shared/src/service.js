import { existsSync } from "node:fs";
import path from "node:path";
import cookieParser from "cookie-parser";
import express from "express";
import { HttpError } from "./errors.js";
import { log } from "./log.js";
import { httpDuration, metricsHandler } from "./metrics.js";
import { publicUrl } from "./urls.js";

const APP_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https:",
  "connect-src 'self' http: https: ws: wss:",
  "frame-src http: https:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

const allowedOrigins = () =>
  [publicUrl(), ...(process.env.ALLOWED_ORIGINS || "").split(",")]
    .filter(Boolean)
    .map((origin) => origin.trim().replace(/\/$/, ""));

/** CSRF guard: a browser always sends Origin on cross-site writes, so an unknown one is refused. */
function checkOrigin(req, _res, next) {
  const { origin } = req.headers;
  if (!origin || ["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const sameHost = URL.canParse(origin) && new URL(origin).host === req.headers.host;
  if (sameHost || allowedOrigins().includes(origin)) return next();
  throw new HttpError(403, "Origin not allowed");
}

function logRequests(req, res, next) {
  const start = process.hrtime.bigint();
  res.on("finish", () => {
    if (req.path.startsWith("/_status")) return;
    const seconds = Number(process.hrtime.bigint() - start) / 1e9;
    // The route pattern, not the address: one label per project id would overwhelm Prometheus.
    const route = req.route ? `${req.baseUrl}${req.route.path}` : "other";
    httpDuration.observe({ method: req.method, route, status: res.statusCode }, seconds);
    // Path only: query strings can carry OAuth codes.
    log.info("request", {
      method: req.method,
      path: req.originalUrl.split("?")[0],
      status: res.statusCode,
      ms: Math.round(seconds * 1000),
    });
  });
  next();
}

/**
 * Runs one or more services in a single process.
 * On Kubernetes each deployment runs one; on Render the gateway runs all of them.
 * A service is `{ name, path, router, start?, stop?, ready? }`.
 */
export async function runService(services, { port = Number(process.env.PORT) || 3000, staticDir } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 1));

  app.use((_req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Content-Security-Policy": APP_CSP,
      ...(process.env.NODE_ENV === "production" ? { "Strict-Transport-Security": "max-age=31536000" } : {}),
    });
    next();
  });
  app.use(logRequests);

  app.get("/_status/healthz", (_req, res) => res.json({ status: "ok" }));
  app.get("/_status/readyz", (_req, res) => {
    const checks = Object.fromEntries(services.map((s) => [s.name, s.ready ? s.ready() : true]));
    const ready = Object.values(checks).every(Boolean);
    res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "not ready", checks });
  });

  app.get("/metrics", metricsHandler);

  app.use(checkOrigin, cookieParser(), express.json({ limit: "1mb" }));
  for (const service of services) if (service.router) app.use(service.path, service.router);
  app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found")));

  if (staticDir) {
    // File names in /assets contain a hash of their content, so browsers can keep them for good.
    // The image build also writes a .gz next to each file, which saves compressing on every request.
    app.get("/assets/:file", (req, res, next) => {
      const file = path.join(staticDir, "assets", path.basename(req.params.file));
      if (!existsSync(file)) return next(new HttpError(404, "Not found"));
      res.set({ "Cache-Control": "public, max-age=31536000, immutable", Vary: "Accept-Encoding" });
      if (!req.acceptsEncodings("gzip") || !existsSync(`${file}.gz`)) return res.sendFile(file);
      res.type(path.extname(file)).set("Content-Encoding", "gzip").sendFile(`${file}.gz`);
    });
    app.use(express.static(staticDir, { index: false, maxAge: "1h" }));
    app.get("/{*path}", (_req, res) => {
      res.set("Cache-Control", "no-cache");
      res.sendFile(path.join(staticDir, "index.html"));
    });
  }

  app.use((error, req, res, _next) => {
    const status = error.status || error.statusCode || 500;
    if (status >= 500) log.error("Request failed", { path: req.path, error });
    if (res.headersSent) return res.end();
    const isPublic = error instanceof HttpError || status < 500;
    res.status(status).json({ message: isPublic ? error.message : "Something went wrong. Please try again." });
  });

  // Answer straight away and connect to databases meanwhile, so the page appears sooner after a cold
  // start. Early database requests wait for the connection, and /readyz stays red until it is there.
  const server = app.listen(port, () => log.info("Listening", { port, services: services.map((s) => s.name) }));
  Promise.all(services.map((service) => service.start?.())).catch((error) => {
    log.error("A service could not start", { error });
    process.exit(1);
  });

  let stopping = false;
  const shutdown = async (signal) => {
    if (stopping) return;
    stopping = true;
    log.info("Shutting down", { signal });
    setTimeout(() => process.exit(1), 25_000).unref();
    server.close();
    for (const service of services) await service.stop?.().catch((error) => log.error("Stop failed", { error }));
    process.exit(0);
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
  return server;
}
