import { db } from "./config/db.js";
import router from "./routes/sandbox.routes.js";
import { startSweeper, stopSweeper } from "./services/sweeper.js";

export default {
  name: "sandbox",
  path: "/api/sandbox",
  router,
  async start() {
    await db.connect();
    startSweeper();
  },
  async stop() {
    stopSweeper();
    await db.close();
  },
  ready: db.isReady,
};
