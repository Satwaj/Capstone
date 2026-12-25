// npm run dev: starts the whole project for local work.
//   Docker runs the database, the API and the sandboxes, and rebuilds them when their code changes.
//   Vite serves the website and updates the page as soon as you save.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const frontend = path.join(root, "frontend");
const vite = path.join(frontend, "node_modules/vite/bin/vite.js");

const stop = (message) => {
  console.error(`\n${message}\n`);
  process.exit(1);
};
const run = (command, args, options) => spawnSync(command, args, { cwd: root, stdio: "inherit", ...options }).status === 0;

if (!run("docker", ["info"], { stdio: "ignore" })) {
  stop("Docker is not running. Open Docker Desktop, wait until it says it is running, then try again.");
}

const env = path.join(root, ".env");
if (!existsSync(env)) {
  copyFileSync(path.join(root, ".env.example"), env);
  console.log("Created .env for your settings.");
}
if (!/^GROQ_API_KEY=\S/m.test(readFileSync(env, "utf8"))) {
  console.log("Note: GROQ_API_KEY in .env is empty. Everything works except the AI. Free key: https://console.groq.com/keys");
}

if (!existsSync(vite)) {
  console.log("\nInstalling the website's packages (first time only)...");
  if (!run("npm ci --no-audit --no-fund", [], { cwd: frontend, shell: true })) stop("The packages could not be installed. The reason is above.");
}

console.log("\nStarting the database, API and sandboxes. The first time takes a few minutes...");
if (!run("docker", ["compose", "up", "-d", "--build", "--wait"])) {
  stop("The services did not start. The reason is above. For more detail: npm run logs");
}

console.log("\nReady. Open the address below. Ctrl+C stops the website, and npm run stop stops the rest.");
const children = [
  spawn(process.execPath, [vite, "--strictPort"], { cwd: frontend, stdio: "inherit" }),
  spawn("docker", ["compose", "watch", "--no-up", "--prune=false"], { cwd: root, stdio: ["ignore", "ignore", "inherit"] }),
];
const [website] = children;
const end = (code) => {
  for (const child of children) {
    // On Windows, docker starts a second program that would otherwise stay behind.
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else child.kill();
  }
  process.exit(code ?? 0);
};
website.on("exit", end);
process.on("SIGINT", () => end(0));
process.on("SIGTERM", () => end(0));
