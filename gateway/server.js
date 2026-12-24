// Runs every backend service in one process and serves the frontend.
// Used on Render and docker compose, where one small instance has to do it all.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runService } from "@capstone/shared";
import ai from "@capstone/ai";
import auth from "@capstone/auth";
import notification from "@capstone/notification";
import sandbox from "@capstone/sandbox";

const dist = fileURLToPath(new URL("../frontend/dist", import.meta.url));

await runService([auth, sandbox, ai, notification], { staticDir: existsSync(dist) ? dist : undefined });
