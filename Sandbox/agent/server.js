import { createAgent } from "./src/app.js";

const token = process.env.AGENT_TOKEN;
if (!token) {
  console.error("AGENT_TOKEN is required: without it anyone could open a shell in this sandbox");
  process.exit(1);
}
// The user's terminal inherits this process's environment, so drop the token from it.
delete process.env.AGENT_TOKEN;

const port = Number(process.env.PORT) || 3000;
const server = createAgent({
  root: process.env.WORKSPACE_DIR || "/workspace",
  previewUrl: process.env.PREVIEW_INTERNAL_URL || "http://127.0.0.1:5173/",
  token,
});

server.listen(port, process.env.HOST || "0.0.0.0", () => console.log(`Sandbox agent listening on ${port}`));
process.on("SIGTERM", () => process.exit(0));
