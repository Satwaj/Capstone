import Redis from "ioredis";
import { HttpError } from "./errors.js";
import { log } from "./log.js";

let redis;
if (process.env.REDIS_URL) {
  redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1, enableOfflineQueue: false });
  let warned = false;
  redis.on("ready", () => { warned = false; });
  redis.on("error", (error) => {
    if (!warned) log.warn("Redis unavailable, limiting requests in memory", { reason: error.message });
    warned = true;
  });
}

const memory = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of memory) if (entry.resetAt <= now) memory.delete(key);
}, 60_000).unref();

function hitMemory(key, windowSec) {
  const now = Date.now();
  let entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowSec * 1000 };
    memory.set(key, entry);
  }
  entry.count += 1;
  return { count: entry.count, ttl: Math.ceil((entry.resetAt - now) / 1000) };
}

async function hit(key, windowSec) {
  if (redis?.status === "ready") {
    try {
      const count = await redis.incr(key);
      if (count === 1) await redis.expire(key, windowSec);
      const ttl = await redis.ttl(key);
      if (ttl < 0) await redis.expire(key, windowSec);
      return { count, ttl: ttl < 0 ? windowSec : ttl };
    } catch {
      // Fall through: a Redis outage must not take the API down.
    }
  }
  return hitMemory(key, windowSec);
}

/** Fixed-window limiter. Counts in Redis when available, so replicas share one limit. */
export function rateLimit({ name, limit, windowSec, key = (req) => req.user?.id || req.ip }) {
  return async (req, res, next) => {
    const { count, ttl } = await hit(`rate:${name}:${key(req)}`, windowSec);
    res.set("RateLimit-Limit", String(limit));
    res.set("RateLimit-Remaining", String(Math.max(0, limit - count)));
    if (count > limit) {
      res.set("Retry-After", String(ttl));
      throw new HttpError(429, `Too many requests. Try again in ${ttl} seconds.`);
    }
    next();
  };
}
