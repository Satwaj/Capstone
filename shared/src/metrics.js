import { timingSafeEqual } from "node:crypto";
import client from "prom-client";
import { notFound } from "./errors.js";

client.collectDefaultMetrics();

export const httpDuration = new client.Histogram({
  name: "http_request_duration_seconds",
  help: "How long requests take",
  labelNames: ["method", "route", "status"],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60],
});

export const aiRequests = new client.Counter({ name: "ai_requests_total", help: "AI requests by outcome", labelNames: ["mode", "outcome"] });
export const aiTokens = new client.Counter({ name: "ai_tokens_total", help: "Tokens used by AI requests" });
export const sandboxStart = new client.Histogram({
  name: "sandbox_start_seconds",
  help: "Time from pressing start to a usable sandbox",
  labelNames: ["outcome"],
  buckets: [1, 2, 5, 10, 20, 40, 80, 160],
});
export const activeSandboxes = new client.Gauge({ name: "sandboxes_active", help: "Sandboxes running now" });

/** Metrics describe how the system is used, so they need a token. Without one configured the page does not exist. */
export async function metricsHandler(req, res) {
  const expected = Buffer.from(`Bearer ${process.env.METRICS_TOKEN || ""}`);
  const actual = Buffer.from(req.headers.authorization || "");
  if (!process.env.METRICS_TOKEN || expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw notFound("Not found");
  }
  res.type(client.register.contentType).send(await client.register.metrics());
}
