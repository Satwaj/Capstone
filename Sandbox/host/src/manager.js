import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TEMPLATE = process.env.TEMPLATE_DIR || "/opt/template";
const AGENT = process.env.AGENT_DIR || "/opt/agent";
const ROOT = process.env.SANDBOX_ROOT || "/var/sandboxes";
const PREVIEW = fileURLToPath(new URL("./preview.js", import.meta.url));
const BUILD = fileURLToPath(new URL("./build.js", import.meta.url));
const BIN = fileURLToPath(new URL("../bin", import.meta.url));
const HEAVY_LOCK = "/run/lock/heavy"; // held while installing packages or building, so sandboxes take turns
// Node assumes a large machine by default. These settings trade a little speed for much less memory.
const LEAN = ["--max-semi-space-size=2"];
const FIRST_UID = 20000;
const RESERVE_MS = 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const fail = (status, message) => Object.assign(new Error(message), { status });
/** A port nobody is using. Never a fixed one: an old process that lingers must not answer for a new sandbox. */
const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = net.createServer().once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

/** Every process that belongs to a Linux user. */
async function processesOf(uid) {
  const pids = (await fs.readdir("/proc")).filter((name) => /^\d+$/.test(name));
  const statuses = await Promise.all(pids.map((pid) => fs.readFile(`/proc/${pid}/status`, "utf8").catch(() => "")));
  // A process that has ended but is still listed is a zombie (Z): it holds nothing any more.
  return pids.filter((_, index) => new RegExp(`^Uid:\\s+${uid}\\b`, "m").test(statuses[index]) && !/^State:\s+Z/m.test(statuses[index])).map(Number);
}

/**
 * Stops one process, or with -1 everything a user runs. The signal is sent by that user, because
 * some platforms, Render among them, do not let even root stop another user's processes.
 */
const stopAs = (uid, pid) =>
  new Promise((resolve) => {
    const helper = spawn("/bin/sh", ["-c", `kill -KILL ${pid}`], { uid, gid: uid, cwd: "/", env: {}, stdio: "ignore" });
    helper.once("error", resolve); // for example when memory is short: the caller tries again
    helper.once("exit", resolve);
  });

/**
 * Stops everything a user runs, and checks that it is gone. One pass is not enough: a process can
 * start another one just as it is being stopped.
 */
async function killAll(uid) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if ((await processesOf(uid)).length === 0) return;
    await stopAs(uid, -1);
    await sleep(50);
  }
  throw new Error(`Processes of user ${uid} could not be stopped`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Every sandbox gets its own Linux user, private directory, agent and Vite process.
 * The kernel then stops one sandbox reading another's files or this process's memory.
 *
 * On a small free instance, starting those processes takes most of a minute. So while nobody is
 * using the host, one blank sandbox (the "standby") is started in advance and handed out next.
 */
export class SandboxManager {
  sandboxes = new Map();
  standby = null;
  stuckSlots = new Set(); // Linux users with processes that would not stop: never given to anyone else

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
    await fs.writeFile(HEAVY_LOCK, "");
    await fs.chmod(HEAVY_LOCK, 0o666);
    setInterval(() => this.stopIdle(), 60_000).unref();
  }

  stopIdle() {
    for (const { id, lastActive } of this.sandboxes.values()) {
      if (Date.now() - lastActive > this.idleMs) this.destroy(id).catch(console.error);
    }
  }

  freeSlot() {
    const used = new Set([...this.sandboxes.values(), this.standby].filter(Boolean).map((sandbox) => sandbox.slot));
    let slot = 0;
    while (used.has(slot) || this.stuckSlots.has(slot)) slot += 1;
    return slot;
  }

  /** Files and processes for one sandbox. The caller decides whether it is in use or on standby. */
  async launch(id, token) {
    const slot = this.freeSlot();
    const home = path.join(ROOT, id);
    const sandbox = {
      id,
      slot,
      uid: FIRST_UID + slot,
      token,
      home,
      dir: path.join(home, "workspace"),
      lastActive: Date.now(),
      children: new Set(),
      stopped: false,
    };
    sandbox.started = (async () => {
      await killAll(sandbox.uid); // nothing from an earlier sandbox may survive into this one
      [sandbox.agentPort, sandbox.previewPort] = await Promise.all([freePort(), freePort()]);
      await this.prepareFiles(sandbox);
      if (!sandbox.stopped) this.startProcesses(sandbox);
    })();
    return sandbox;
  }

  async create(id, token) {
    if (!UUID.test(id) || typeof token !== "string" || token.length < 20) throw fail(400, "Invalid sandbox request");
    if (this.sandboxes.has(id)) return;
    if (this.size >= this.maxSandboxes) throw fail(503, "All sandboxes are in use. Please try again in a few minutes.");

    if (this.standby?.id === id) {
      const sandbox = this.standby;
      this.standby = null;
      sandbox.lastActive = Date.now();
      this.sandboxes.set(id, sandbox);
      try {
        await sandbox.started;
        await this.waitForAgent(sandbox);
        await this.callAgent(sandbox, "/token", { method: "POST", body: JSON.stringify({ token }) });
        sandbox.token = token; // also used if the agent has to be restarted
      } catch (error) {
        await this.destroy(id);
        throw error;
      }
      return;
    }

    // Two starting at once would each take twice as long, so the unused one goes.
    if (this.standby) await this.dropStandby();
    const sandbox = await this.launch(id, token);
    this.sandboxes.set(id, sandbox);
    try {
      await sandbox.started;
    } catch (error) {
      await this.destroy(id);
      throw error;
    }
  }

  /** The key changes when a sandbox is handed to another project. */
  remember(id, token) {
    const sandbox = this.sandboxes.get(id);
    if (!sandbox) throw fail(404, "This sandbox is not running");
    if (typeof token !== "string" || token.length < 20) throw fail(400, "Invalid token");
    sandbox.token = token;
  }

  callAgent({ agentPort, token }, route, options) {
    return fetch(`http://127.0.0.1:${agentPort}${route}`, {
      ...options,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(20_000),
    }).then((response) => { if (!response.ok) throw new Error(`Agent returned ${response.status}`); return response; });
  }

  /** Starts a standby when the host is empty. During use, memory and CPU belong to the people using it. */
  async prepareStandby() {
    if (this.standby || this.size > 0) return;
    const sandbox = await this.launch(randomUUID(), randomBytes(32).toString("base64url"));
    sandbox.reservedUntil = 0;
    this.standby = sandbox;
    try {
      await sandbox.started;
      // Opening the page once makes Vite prepare React, so the first real visit does not wait for it.
      await this.openPreview(sandbox);
    } catch (error) {
      console.error(`Standby failed: ${error.message}`);
      if (this.standby === sandbox) await this.dropStandby();
    }
  }

  async waitForAgent(sandbox) {
    const deadline = Date.now() + 90_000;
    while (!sandbox.stopped && Date.now() < deadline) {
      if (await this.callAgent(sandbox, "/health").then(() => true, () => false)) return;
      await sleep(200);
    }
    throw fail(503, "The sandbox did not start. Please try again.");
  }

  async openPreview(sandbox) {
    const { id, previewPort } = sandbox;
    const base = `http://127.0.0.1:${previewPort}/s/${id}/preview/`;
    for (let attempt = 0; attempt < 120 && !sandbox.stopped; attempt += 1) {
      const response = await fetch(`${base}src/main.jsx`).catch(() => null);
      if (response?.ok) {
        const imports = [...(await response.text()).matchAll(/from "([^"]+)"|import "([^"]+)"/g)].map((match) => match[1] || match[2]);
        await Promise.all(imports.map((file) => fetch(new URL(file, base)).then((r) => r.arrayBuffer(), () => {})));
        return;
      }
      await sleep(500);
    }
  }

  /**
   * The id of the standby, or null. It is held for a minute for whoever asked. It may still be
   * starting: finishing that is always quicker than beginning again.
   */
  reserve() {
    if (!this.standby || this.standby.reservedUntil > Date.now()) return null;
    this.standby.reservedUntil = Date.now() + RESERVE_MS;
    return this.standby.id;
  }

  async dropStandby() {
    const sandbox = this.standby;
    this.standby = null;
    if (sandbox) await this.remove(sandbox);
  }

  /** Copies the starter project. Its packages are shared: one read-only set, found one folder up. */
  async prepareFiles({ home, dir, uid }) {
    await fs.mkdir(home, { mode: 0o700 });
    await fs.cp(TEMPLATE, dir, {
      recursive: true,
      filter: (source) => source !== path.join(TEMPLATE, "node_modules"),
    });
    const files = await fs.readdir(home, { recursive: true });
    await Promise.all([home, ...files.map((file) => path.join(home, file))].map((file) => fs.lchown(file, uid, uid)));
    // Linked last: a recursive listing follows links, and the shared packages must stay owned by root.
    await fs.symlink(path.join(TEMPLATE, "node_modules"), path.join(home, "node_modules"));
  }

  startProcesses(sandbox) {
    const { id, uid, dir, home, agentPort, previewPort } = sandbox;
    const base = `/s/${id}/preview/`;
    // Built from scratch, so nothing from this process's environment leaks in.
    const env = {
      PATH: `${BIN}:${dir}/node_modules/.bin:${home}/node_modules/.bin:${process.env.PATH}`,
      HOME: home,
      LANG: "C.UTF-8",
      USER: "sandbox",
      npm_config_cache: path.join(home, ".npm"),
      npm_config_update_notifier: "false",
      // Vite's compiler starts a thread per core of the machine, far more than a small instance may use.
      RAYON_NUM_THREADS: "1",
      TOKIO_WORKER_THREADS: "1",
      MALLOC_ARENA_MAX: "2",
      HEAVY_LOCK,
      ...(process.env.NODE_COMPILE_CACHE ? { NODE_COMPILE_CACHE: process.env.NODE_COMPILE_CACHE } : {}),
    };
    const start = (args, extra) => spawn(process.execPath, args, {
      cwd: dir, uid, gid: uid, detached: true, stdio: ["ignore", "ignore", "inherit"], env: { ...env, ...extra },
    });

    this.supervise(sandbox, () => start([...LEAN, "--max-old-space-size=64", path.join(AGENT, "server.js")], {
      AGENT_TOKEN: sandbox.token,
      HOST: "127.0.0.1",
      PORT: String(agentPort),
      WORKSPACE_DIR: dir,
      BUILD_SCRIPT: BUILD,
      PREVIEW_INTERNAL_URL: `http://127.0.0.1:${previewPort}${base}`,
    }));
    sandbox.preview = this.supervise(sandbox, () => start([...LEAN, "--max-old-space-size=128", PREVIEW], { PORT: String(previewPort), PREVIEW_BASE: base }));
  }

  /**
   * Restarts a process that dies, for example when the user breaks vite.config.js.
   * Returns controls to pause it and start it again.
   */
  supervise(sandbox, start) {
    let delay = 1000;
    let paused = false;
    let current;
    const launch = () => {
      if (sandbox.stopped || paused || current) return;
      const startedAt = Date.now();
      const child = start();
      current = child;
      sandbox.children.add(child);
      let ended = false;
      const restart = () => {
        if (ended) return;
        ended = true;
        sandbox.children.delete(child);
        current = undefined;
        if (sandbox.stopped || paused) return;
        // Something that keeps failing is retried less and less often, to leave the CPU for others.
        delay = Date.now() - startedAt > 60_000 ? 1000 : Math.min(delay * 2, 20_000);
        setTimeout(launch, delay).unref();
      };
      child.on("error", (error) => { console.error(`Sandbox process failed: ${error.message}`); restart(); });
      child.on("exit", restart);
    };
    launch();

    return {
      async pause() {
        paused = true;
        const child = current;
        if (!child) return;
        const exited = new Promise((resolve) => child.once("exit", resolve));
        await stopAs(sandbox.uid, child.pid);
        await exited;
      },
      resume() {
        paused = false;
        launch();
      },
    };
  }

  /**
   * A publish build needs about as much memory as a preview. With several people working, the
   * project's own preview makes room for its build and comes back as soon as it is finished.
   */
  async makeRoomForBuild(sandbox, res) {
    if (this.size < 2 || !sandbox.preview) return;
    await sandbox.preview.pause();
    res.once("close", () => sandbox.preview.resume());
  }

  async destroy(id) {
    const sandbox = this.sandboxes.get(id);
    if (!sandbox) return;
    await this.remove(sandbox);
    this.sandboxes.delete(id);
    if (this.size === 0) setTimeout(() => this.prepareStandby(), 3000).unref();
  }

  async remove(sandbox) {
    sandbox.stopped = true;
    await sandbox.started?.catch(() => {});
    // By user, so anything started from the sandbox's terminal is stopped as well.
    await killAll(sandbox.uid).catch((error) => {
      console.error(error.message);
      this.stuckSlots.add(sandbox.slot);
    });
    await fs.rm(sandbox.home, { recursive: true, force: true, maxRetries: 3 });
  }

  async destroyAll() {
    await Promise.all([this.dropStandby(), ...[...this.sandboxes.keys()].map((id) => this.destroy(id))]);
  }
}
