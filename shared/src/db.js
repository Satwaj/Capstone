import mongoose from "mongoose";
import { log } from "./log.js";

/**
 * One connection per service. When all services share a process (Render) they still
 * keep separate connections, so each can point at its own database.
 */
export function createDb(name, ...uriVars) {
  const connection = mongoose.createConnection();
  connection.on("disconnected", () => log.warn("MongoDB disconnected", { service: name }));
  connection.on("error", (error) => log.error("MongoDB error", { service: name, error }));

  return {
    connection,
    isReady: () => connection.readyState === 1,
    async connect() {
      const uri = uriVars.map((key) => process.env[key]).find(Boolean);
      if (!uri) throw new Error(`${name}: set one of ${uriVars.join(", ")}`);
      await connection.openUri(uri, { serverSelectionTimeoutMS: 10_000, maxPoolSize: 10 });
      log.info("MongoDB connected", { service: name });
    },
    close: () => connection.close(),
  };
}
