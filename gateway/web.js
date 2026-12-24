// Serves only the built frontend. On Kubernetes the ingress sends /api to the other services.
import { fileURLToPath } from "node:url";
import { runService } from "@capstone/shared";

await runService([], { staticDir: fileURLToPath(new URL("../frontend/dist", import.meta.url)) });
