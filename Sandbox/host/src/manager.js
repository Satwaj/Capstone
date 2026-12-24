import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const TEMPLATE = process.env.TEMPLATE_DIR || "/opt/template";
const AGENT = process.env.AGENT_DIR || "/opt/agent";
const ROOT = process.env.SANDBOX_ROOT || "/var/sandboxes";
const FIRST_UID = 20000;
const FIRST_PORT = 21000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const fail = (status, message) => Object.assign(new Error(message), { status });

/**
 * Every sandbox gets its own Linux user, private directory, agent and Vite process.
 * The kernel then stops one sandbox reading another's files or this process's memory.
 */
export class SandboxManager {
  sandboxes = new Map();

  constructor({ maxSandboxes, idleMs }) {
    this.maxSandboxes = maxSandboxes;
    this.idleMs = idleMs;
  }

  get size() {
    return this.sandboxes.size;
  }

  get(id) {
    return this.sandboxes.get(id);
  }

  list() {
    return [...this.sandboxes.values()].map(({ id, lastActive }) => ({ id, lastActive }));
  }

  async init() {
    if (process.getuid() !== 0) throw new Error("The workspace host must start as root to isolate sandboxes");
    await fs.rm(ROOT, { recursive: true, force: true });
    await fs.mkdir(ROOT, { recursive: true, mode: 0o711 });
    // Same filesystem as the sandboxes, so node_modules can be hard-linked instead of copied.
    await run("cp", ["-a", TEMPLATE, path.join(ROOT, ".template")]);
    setInterval(() => this.stopIdle(), 60_000).unref();
  }

  stopIdle() {
    for (const { id, lastActive } of this.sandboxes.values()) {
      if (Date.now() - lastActive > this.idleMs) this.destroy(id).catch(console.error);
    }
  }

  freeSlot() {
    const used = new Set([...this.sandboxes.values()].map((sandbox) => sandbox.slot));
    let slot = 0;
    while (used.has(slot)) slot += 1;
    return slot;
  }

  async create(id, token) {
    if (!UUID.test(id) || typeof token !== "string" || token.length < 20) throw fail(400, "Invalid sandbox request");
    if (this.sandboxes.has(id)) return;
    if (this.size >= this.maxSandboxes) throw fail(503, "All sandboxes are in use. Please try again in a few minutes.");

    const slot = this.freeSlot();
    const sandbox = {
      id,
      slot,
      uid: FIRST_UID + slot,
      agentPort: FIRST_PORT + slot * 2,
      previewPort: FIRST_PORT + slot * 2 + 1,
      home: path.join(ROOT, id),
      lastActive: Date.now(),
      children: new Set(),
      stopped: false,
    };
    sandbox.dir = path.join(sandbox.home, "workspace");
    this.sandboxes.set(id, sandbox);

    try {
      await this.prepareFiles(sandbox);
      this.startProcesses(sandbox, token);
    } catch (error) {
      await this.destroy(id);
      throw error;
    }
  }

  async prepareFiles({ home, dir, uid }) {
    const template = path.join(ROOT, ".template");
    await fs.mkdir(dir, { recursive: true });
    // Project files are real copies. Packages are hard links to root-owned files:
    // instant, almost free on disk, and a sandbox cannot modify the shared originals.
    await run("bash", ["-c", `
      set -e
      cd "$1"
      find . -mindepth 1 -maxdepth 1 ! -name node_modules -exec cp -a {} "$2"/ \\;
      chown -R "$3:$3" "$2"
      cp -al node_modules "$2"/node_modules
      find "$2/node_modules" -type d -exec chown "$3:$3" {} +
      chown "$3:$3" "$4"
      chmod 700 "$4"
    `, "prepare", template, dir, String(uid), home]);
  }

  startProcesses(sandbox, token) {
    const { id, uid, dir, home, agentPort, previewPort } = sandbox;
    const base = `/s/${id}/preview/`;
    // Built from scratch, so nothing from this process's environment leaks in.
    const env = {
      PATH: process.env.PATH,
      HOME: home,
      LANG: "C.UTF-8",
      USER: "sandbox",
      npm_config_cache: path.join(home, ".npm"),
      npm_config_update_notifier: "false",
    };

    this.supervise(sandbox, () =>
      spawn(process.execPath, ["--max-old-space-size=96", path.join(AGENT, "server.js")], {
        cwd: dir,
        uid,
        gid: uid,
        detached: true,
        stdio: ["ignore", "ignore", "inherit"],
        env: {
          ...env,
          AGENT_TOKEN: token,
          HOST: "127.0.0.1",
          PORT: String(agentPort),
          WORKSPACE_DIR: dir,
          PREVIEW_INTERNAL_URL: `http://127.0.0.1:${previewPort}${base}`,
        },
      }),
    );

    this.supervise(sandbox, () =>
      spawn(
        "node_modules/.bin/vite",
        ["--host", "127.0.0.1", "--port", String(previewPort), "--strictPort", "--base", base],
        {
          cwd: dir,
          uid,
          gid: uid,
          detached: true,
          stdio: ["ignore", "ignore", "ignore"],
          env: { ...env, NODE_OPTIONS: "--max-old-space-size=192" },
        },
      ),
    );
  }

  /** Restarts a process that dies, for example when the user breaks vite.config.js. */
  supervise(sandbox, start) {
    const launch = () => {
      if (sandbox.stopped) return;
      const child = start();
      sandbox.children.add(child);
      let ended = false;
      const restart = () => {
        if (ended) return;
        ended = true;
        sandbox.children.delete(child);
        if (!sandbox.stopped) setTimeout(launch, 2000).unref();
      };
      child.on("error", (error) => { console.error(`Sandbox process failed: ${error.message}`); restart(); });
      child.on("exit", restart);
    };
    launch();
  }

  async destroy(id) {
    const sandbox = this.sandboxes.get(id);
    if (!sandbox) return;
    sandbox.stopped = true;
    // By user id, so anything started from the sandbox's terminal is stopped as well.
    await run("pkill", ["-KILL", "-U", String(sandbox.uid)]).catch(() => {});
    await fs.rm(sandbox.home, { recursive: true, force: true, maxRetries: 3 });
    this.sandboxes.delete(id);
  }

  destroyAll() {
    return Promise.all([...this.sandboxes.keys()].map((id) => this.destroy(id)));
  }
}
