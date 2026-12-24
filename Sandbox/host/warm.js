// Runs once while the image is built: starts real sandboxes so Node can store compiled code for
// each Linux user. Starting from that cache takes less than half the CPU time.
import { execFileSync } from "node:child_process";
import { SandboxManager } from "./src/manager.js";

const manager = new SandboxManager({ maxSandboxes: 4, idleMs: 1e9 });
await manager.init();
for (let slot = 0; slot < 4; slot += 1) {
  const sandbox = await manager.launch(crypto.randomUUID(), "x".repeat(32));
  manager.sandboxes.set(sandbox.id, sandbox);
  await sandbox.started;
  await manager.openPreview(sandbox);
  sandbox.stopped = true; // do not restart
  execFileSync("pkill", ["-TERM", "-U", String(sandbox.uid)]); // a clean exit writes the cache
  await Promise.all([...sandbox.children].map((child) => new Promise((resolve) => child.once("exit", resolve))));
}
await import("httpxy");
process.exit(0);
