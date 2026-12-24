import { db } from "./config/db.js";
import runtime from "./runtime/index.js";
import router from "./routes/sandbox.routes.js";
import { startSweeper, stopSweeper } from "./services/sweeper.js";

export default {
  name: "sandbox",
  path: "/api/sandbox",
  router,
  async start() {
    runtime.wake?.(); // both free Render services sleep, so wake the second one along with this one
    await db.connect();
    startSweeper();
  },
  async stop() {
    stopSweeper();
    await db.close();
  },
  ready: db.isReady,
};
