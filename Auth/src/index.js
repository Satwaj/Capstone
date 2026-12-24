import { db } from "./config/db.js";
import { connectQueue, closeQueue } from "./config/mq.js";
import router from "./routes/auth.routes.js";

export default {
  name: "auth",
  path: "/api/auth",
  router,
  async start() {
    await db.connect();
    connectQueue();
  },
  async stop() {
    await closeQueue();
    await db.close();
  },
  ready: db.isReady,
};
