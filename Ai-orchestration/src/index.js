import { db } from "./config/db.js";
import router from "./routes/agent.routes.js";

export default {
  name: "ai",
  path: "/api/ai",
  router,
  start: db.connect,
  stop: db.close,
  ready: db.isReady,
};
