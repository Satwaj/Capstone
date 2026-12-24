import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const IGNORED_DIRS = new Set(["node_modules", ".git", "dist", ".vite", ".npm", ".cache"]);
const MAX_FILES = 2000;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 12 * 1024 * 1024;

export class WorkspaceError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const isInside = (root, target) => target === root || target.startsWith(root + path.sep);

/** File, search and command operations, all confined to one project directory. */
export class Workspace {
  constructor(root) {
    this.root = path.resolve(root);
  }

  /** Resolves a project path. Rejects `..` escapes and symlinks that point outside the project. */
  async resolve(file) {
    if (typeof file !== "string" || !file.trim() || file.includes("\0")) throw new WorkspaceError("Invalid file path");
    const clean = file.replace(/\\/g, "/").replace(/^\/+/, "").replace(/^workspace\//, "");
    const target = path.resolve(this.root, clean);
    if (!isInside(this.root, target) || target === this.root) {
      throw new WorkspaceError(`Path is outside the project: ${file}`);
    }

    const realRoot = await fs.realpath(this.root);
    let existing = target;
    for (;;) {
      try {
        if (!isInside(realRoot, await fs.realpath(existing))) {
          throw new WorkspaceError(`Path is outside the project: ${file}`);
        }
        return target;
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        existing = path.dirname(existing);
      }
    }
  }

  relative(target) {
    return path.relative(this.root, target).split(path.sep).join("/");
  }

  async walk() {
    const files = [];
    const visit = async (dir) => {
      const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (files.length >= MAX_FILES) return;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!IGNORED_DIRS.has(entry.name)) await visit(full);
        } else if (entry.isFile()) {
          const stat = await fs.stat(full).catch(() => null);
          if (stat) files.push({ path: this.relative(full), size: stat.size, mtime: stat.mtimeMs });
        }
      }
    };
    await visit(this.root);
    return files.sort((a, b) => a.path.localeCompare(b.path));
  }

  /** Changes whenever any project file changes. Lets the server skip pointless autosaves. */
  async revision() {
    const hash = createHash("sha1");
    for (const file of await this.walk()) hash.update(`${file.path}:${file.size}:${file.mtime}\n`);
    return hash.digest("hex");
  }

  async read(file) {
    try {
      const target = await this.resolve(file);
      const stat = await fs.stat(target);
      if (stat.size > MAX_FILE_BYTES) throw new WorkspaceError("File is too large to open", 413);
      const buffer = await fs.readFile(target);
      if (buffer.includes(0)) return { path: this.relative(target), binary: true, size: stat.size };
      return { path: this.relative(target), content: buffer.toString("utf8") };
    } catch (error) {
      return { path: file, error: error.code === "ENOENT" ? "File not found" : error.message };
    }
  }

  async write(file, content, encoding = "utf8") {
    if (typeof content !== "string") throw new WorkspaceError("File content must be text");
    const buffer = Buffer.from(content, encoding === "base64" ? "base64" : "utf8");
    if (buffer.length > MAX_FILE_BYTES) throw new WorkspaceError("File is larger than 2 MB", 413);
    const target = await this.resolve(file);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, buffer);
    return this.relative(target);
  }

  async remove(file) {
    const target = await this.resolve(file);
    await fs.rm(target, { recursive: true, force: true });
    return this.relative(target);
  }

  async rename(from, to) {
    const source = await this.resolve(from);
    const target = await this.resolve(to);
    if (await fs.stat(target).catch(() => null)) throw new WorkspaceError("A file with that name already exists", 409);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.rename(source, target).catch((error) => {
      throw error.code === "ENOENT" ? new WorkspaceError("File not found", 404) : error;
    });
    return this.relative(target);
  }

  async search(query, limit = 60) {
    const needle = query.toLowerCase();
    const matches = [];
    for (const { path: file, size } of await this.walk()) {
      if (size > 300_000 || file === "package-lock.json") continue;
      const { content } = await this.read(file);
      if (!content) continue;
      for (const [index, line] of content.split("\n").entries()) {
        if (!line.toLowerCase().includes(needle)) continue;
        matches.push({ path: file, line: index + 1, text: line.trim().slice(0, 200) });
        if (matches.length >= limit) return matches;
      }
    }
    return matches;
  }

  async collect(base, files) {
    let total = 0;
    const result = [];
    for (const file of files) {
      if (file.size > MAX_FILE_BYTES) continue;
      total += file.size;
      if (total > MAX_TOTAL_BYTES) throw new WorkspaceError("Project is larger than 12 MB", 413);
      const buffer = await fs.readFile(path.join(base, file.path));
      const binary = buffer.includes(0);
      result.push({
        path: file.path,
        encoding: binary ? "base64" : "utf8",
        content: buffer.toString(binary ? "base64" : "utf8"),
      });
    }
    return result;
  }

  async export() {
    return this.collect(this.root, await this.walk());
  }

  /** Remembers the untouched starter project, so this sandbox can later be reused for another project. */
  async rememberStarter() {
    this.starter = await this.export();
  }

  /**
   * Makes the project match `files` exactly. With `reset` it goes back to the starter project first.
   * If package.json changed, packages are installed in the background: on a small server that takes
   * a while, and the project can already be opened, read and edited meanwhile.
   */
  async restore(files, { prune = true, reset = false } = {}) {
    await this.installing; // never two at once
    const before = (await this.read("package.json")).content;
    const wanted = new Map((reset ? [...(this.starter ?? []), ...files] : files).map((file) => [file.path, file]));
    if (prune || reset) {
      for (const { path: file } of await this.walk()) if (!wanted.has(file)) await this.remove(file);
    }
    for (const file of wanted.values()) {
      const current = await this.read(file.path);
      if (file.encoding !== "base64" && current.content === file.content) continue;
      await this.write(file.path, file.content, file.encoding);
    }
    const after = (await this.read("package.json")).content;
    if (after && after !== before) this.install();
    return { installing: Boolean(this.installing) };
  }

  install() {
    this.installing = this.exec("npm install --no-audit --no-fund --prefer-offline", { timeout: 180_000 })
      .then(async (result) => {
        if (result.exitCode !== 0) console.error(`Package install failed: ${result.output.slice(-500)}`);
        // Makes the open preview load again, now that its packages exist.
        const now = new Date();
        await fs.utimes(path.join(this.root, "index.html"), now, now).catch(() => {});
      })
      .finally(() => { this.installing = undefined; });
  }

  exec(command, { timeout = 60_000, maxOutput = 20_000 } = {}) {
    return new Promise((resolve) => {
      const child = spawn("bash", ["-c", command], {
        cwd: this.root,
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, CI: "1", NO_COLOR: "1", FORCE_COLOR: "0" },
      });
      let output = "";
      let timedOut = false;
      const append = (chunk) => {
        output = (output + chunk).slice(-maxOutput);
      };
      child.stdout.on("data", append);
      child.stderr.on("data", append);
      const timer = setTimeout(() => {
        timedOut = true;
        // Negative pid: end the whole process group, not only bash.
        try { process.kill(-child.pid, "SIGKILL"); } catch { /* already gone */ }
      }, timeout);
      const finish = (exitCode) => {
        clearTimeout(timer);
        resolve({ exitCode, timedOut, output: output.trim() });
      };
      child.on("error", (error) => { append(error.message); finish(1); });
      child.on("close", (code) => finish(code ?? 1));
    });
  }

  /** Production build with relative URLs, so the result works under any path. */
  async build() {
    await this.installing;
    const outDir = path.join(this.root, "dist");
    // The workspace host has its own build script that needs less memory. In a pod the project's Vite is used.
    const script = process.env.BUILD_SCRIPT;
    const command = script ? `flock -w 120 "$HEAVY_LOCK" node --max-semi-space-size=2 --max-old-space-size=128 "${script}"` : "node_modules/.bin/vite build --base ./ --outDir dist --emptyOutDir";
    const result = await this.exec(command, { timeout: 180_000 });
    if (result.exitCode !== 0) {
      throw new WorkspaceError(result.timedOut ? "The build timed out" : `Build failed:\n${result.output.slice(-3000)}`, 422);
    }
    const files = await new Workspace(outDir).walk();
    return this.collect(outDir, files);
  }

  /**
   * Asks the running Vite server to compile every source file and reports what fails.
   * Finds syntax errors and bad imports in milliseconds, without a full build.
   */
  async diagnostics(previewUrl) {
    await this.installing;
    // The preview may be restarting, for example after a build. Wait for it instead of reporting an error.
    const deadline = Date.now() + 25_000;
    while (!(await fetch(previewUrl, { signal: AbortSignal.timeout(10_000) }).then(() => true, () => false))) {
      if (Date.now() > deadline) break;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    const sources = (await this.walk()).filter((f) => /^(src\/.*\.(jsx?|tsx?|css)|index\.html)$/.test(f.path)).slice(0, 150);
    const errors = [];
    for (const { path: file } of sources) {
      try {
        const response = await fetch(new URL(file === "index.html" ? "" : file, previewUrl), {
          headers: { Accept: file === "index.html" ? "text/html" : "*/*" },
          signal: AbortSignal.timeout(15_000),
        });
        if (response.status < 500) continue;
        const body = await response.text();
        const overlay = body.match(/const error = (\{.*\})\s*$/m)?.[1];
        let message = body;
        try { message = JSON.parse(overlay).message; } catch { /* plain text error */ }
        errors.push({ path: file, message: message.replace(/\u001b\[[0-9;]*m/g, "").slice(0, 1500) });
      } catch {
        return { ok: false, errors: [{ path: "", message: "The preview server is not responding. It may be restarting." }] };
      }
    }
    return { ok: errors.length === 0, checked: sources.length, errors };
  }
}
