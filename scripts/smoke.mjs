// End-to-end check of every API against a running stack.
//   node scripts/smoke.mjs [baseUrl] [--ai]
import assert from "node:assert/strict";
import dns from "node:dns";
import { createRequire } from "node:module";

const args = process.argv.slice(2);
const BASE = (args.find((arg) => arg.startsWith("http")) || "http://localhost:8080").replace(/\/$/, "");
const withAi = args.includes("--ai");
const { io } = createRequire(new URL("../frontend/package.json", import.meta.url))("socket.io-client");

// Browsers send every *.localhost address to this computer. Node on Windows needs to be told.
const { lookup } = dns;
dns.lookup = (host, options, callback) => lookup(host.endsWith(".localhost") ? "127.0.0.1" : host, options, callback);

let passed = 0;
async function check(name, run) {
  const start = Date.now();
  try {
    const result = await run();
    passed += 1;
    console.log(`  ok    ${name} (${Date.now() - start} ms)`);
    return result;
  } catch (error) {
    console.error(`  FAIL  ${name}\n        ${error.message}`);
    process.exitCode = 1;
    throw error;
  }
}

function client(token) {
  return async (path, { method = "GET", body, status, base = BASE, headers = {} } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const isJson = response.headers.get("content-type")?.includes("json");
    const data = response.status === 204 ? null : isJson ? await response.json() : await response.arrayBuffer();
    if (status ? response.status !== status : !response.ok) {
      throw new Error(`${method} ${path} returned ${response.status}: ${isJson ? JSON.stringify(data) : ""}`);
    }
    return data;
  };
}

const anonymous = client();
let lastToken;
const guest = async () => {
  const { token } = await anonymous("/api/auth/guest", { method: "POST" });
  lastToken ??= token; // the first guest owns the test project
  return client(token);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForSandbox(api, id) {
  for (let i = 0; i < 120; i += 1) {
    const sandbox = await api(`/api/sandbox/instances/${id}`);
    if (sandbox.status === "running") return sandbox;
    if (sandbox.status === "failed") throw new Error(sandbox.error);
    await sleep(1000);
  }
  throw new Error("Sandbox did not start in two minutes");
}

let project;
let api;
try {
  console.log(`Testing ${BASE}`);
  await check("health and readiness", async () => { await anonymous("/_status/healthz"); await anonymous("/_status/readyz"); });
  await check("protected routes refuse anonymous users", async () => {
    for (const path of ["/api/auth/me", "/api/sandbox/project", "/api/ai/models"]) await anonymous(path, { status: 401 });
    await anonymous("/metrics", { status: 404 });
  });
  await check("writes from an unknown website are refused", () =>
    anonymous("/api/auth/guest", { method: "POST", status: 403, headers: { Origin: "https://evil.example" } }));
  api = await check("guest sign-in", guest);
  await check("current user", async () => assert.equal((await api("/api/auth/me")).user.isGuest, true));
  await check("templates and models", async () => {
    assert.equal((await api("/api/sandbox/templates")).templates.length, 4);
    await api("/api/ai/models");
  });
  await check("invalid project input is refused", async () => {
    await api("/api/sandbox/project", { method: "POST", body: { title: " " }, status: 400 });
    await api("/api/sandbox/project", { method: "POST", body: { title: "x", template: "../etc" }, status: 400 });
    await api("/api/sandbox/project/not-an-id", { status: 404 });
  });
  ({ project } = await check("create project", () => api("/api/sandbox/project", { method: "POST", body: { title: "Smoke Test", template: "kanban" } })));
  const projectPath = `/api/sandbox/project/${project._id}`;
  await check("rename project", async () => {
    assert.equal((await api(projectPath, { method: "PATCH", body: { title: "Smoke Test 2" } })).project.title, "Smoke Test 2");
  });

  const [first, second] = await check("two simultaneous starts share one sandbox", () =>
    Promise.all([0, 1].map(() => api("/api/sandbox/start", { method: "POST", body: { projectId: project._id } }))));
  assert.equal(first.sandboxId, second.sandboxId);
  const sandbox = await check("sandbox becomes ready", () => waitForSandbox(api, first.sandboxId));
  const agent = (path, options) => client(sandbox.agentToken)(path, { ...options, base: sandbox.agentUrl });

  await check("another user cannot see the project or sandbox", async () => {
    const stranger = await guest();
    await stranger(projectPath, { status: 404 });
    await stranger(`/api/sandbox/instances/${sandbox.sandboxId}`, { status: 404 });
    await stranger("/api/sandbox/start", { method: "POST", body: { projectId: project._id }, status: 404 });
    await stranger("/api/ai/invoke", {
      method: "POST", status: 403,
      body: { message: "hi", projectId: project._id, sandboxId: sandbox.sandboxId, sandboxToken: "wrong" },
    });
  });
  await check("agent refuses a missing or wrong token", async () => {
    await anonymous("/list-files", { base: sandbox.agentUrl, status: 401 });
    await client("wrong")("/list-files", { base: sandbox.agentUrl, status: 401 });
  });
  await check("template was applied", async () => {
    const { files } = await agent("/read-files?files=src/App.jsx");
    assert.match(files[0].content, /In progress/);
  });
  await check("files cannot escape the project", () =>
    agent("/update-files", { method: "PATCH", body: { updates: [{ file: "../../x", content: "x" }] }, status: 400 }));
  await check("write, search, rename and delete files", async () => {
    await agent("/update-files", { method: "PATCH", body: { updates: [{ file: "src/note.js", content: "export const smokeMarker = 1;" }] } });
    assert.equal((await agent("/search", { method: "POST", body: { query: "smokemarker" } })).matches.length, 1);
    await agent("/rename-file", { method: "POST", body: { from: "src/note.js", to: "src/renamed.js" } });
    await agent("/delete-files", { method: "POST", body: { files: ["src/renamed.js"] } });
    assert.ok(!(await agent("/list-files")).files.includes("src/renamed.js"));
  });
  await check("a sandbox cannot change the packages other projects use", async () => {
    const { output } = await agent("/exec", { method: "POST", body: { command: 'd=$(node -p "path.dirname(require.resolve(\'react/package.json\'))"); if [ -L ../node_modules ]; then touch "$d/x" 2>&1 && echo WRITABLE; (echo x >> "$d/package.json") 2>&1 && echo WRITABLE; fi; echo checked' } });
    assert.match(output, /checked/);
    assert.doesNotMatch(output, /WRITABLE/);
  });
  await check("installing a package works and is saved to package.json", async () => {
    const { exitCode, output } = await agent("/exec", { method: "POST", body: { command: "npm install clsx", timeout: 120_000 } });
    assert.equal(exitCode, 0, output);
    assert.match((await agent("/read-files?files=package.json")).files[0].content, /"clsx": "\^/);
    await agent("/update-files", { method: "PATCH", body: { updates: [{ file: "src/uses-clsx.js", content: 'import clsx from "clsx";\nexport default clsx("a");' }] } });
    assert.equal((await agent("/diagnostics")).ok, true, "the new package cannot be imported");
  });
  await check("live preview serves the app", async () => {
    const html = Buffer.from(await anonymous("", { base: sandbox.previewUrl })).toString();
    assert.match(html, /id="root"/);
  });
  await check("terminal runs commands without exposing secrets", () =>
    new Promise((resolve, reject) => {
      const url = new URL(sandbox.agentUrl);
      const socket = io(url.origin, { path: `${url.pathname.replace(/\/$/, "")}/socket.io`, auth: { token: sandbox.agentToken }, transports: ["websocket"] });
      const timer = setTimeout(() => { socket.close(); reject(new Error("no terminal output")); }, 20_000);
      let output = "";
      socket.on("connect_error", (error) => { clearTimeout(timer); socket.close(); reject(error); });
      socket.on("connect", () => setTimeout(() => socket.emit("terminal-input", 'echo "leaks=$(env | grep -ciE "TOKEN|MONGO|SECRET|_KEY") sum=$((20+22)) uid=$(id -u)"\r'), 500));
      socket.on("terminal-output", (data) => {
        output += data;
        const match = output.match(/leaks=(\d+) sum=42 uid=(\d+)/);
        if (!match) return;
        clearTimeout(timer);
        socket.close();
        try {
          assert.notEqual(match[2], "0", "terminal must not run as root");
          assert.equal(match[1], "0", "terminal environment contains a secret");
          resolve();
        } catch (error) { reject(error); }
      });
    }));

  const save = (label) => api(`${projectPath}/checkpoints`, { method: "POST", body: { label } });
  await check("diagnostics find a broken file", async () => {
    await save("Good version");
    await agent("/update-files", { method: "PATCH", body: { updates: [{ file: "src/App.jsx", content: "export default function App( {" }] } });
    const result = await agent("/diagnostics");
    assert.equal(result.ok, false);
    assert.equal(result.errors[0].path, "src/App.jsx");
  });
  await check("publishing a broken app explains the error", () => api(`${projectPath}/publish`, { method: "POST", status: 422 }));
  await check("checkpoint, compare and restore", async () => {
    await save("Broken version");
    const { checkpoints } = await api(`${projectPath}/checkpoints`);
    const good = checkpoints.find((item) => item.label === "Good version" || item.label === "Project created");
    const broken = checkpoints.find((item) => item.label === "Broken version");
    const { changes } = await api(`${projectPath}/checkpoints/${broken._id}/changes`);
    assert.deepEqual(changes.map((change) => [change.path, change.status]), [["src/App.jsx", "modified"]]);
    await api(`${projectPath}/checkpoints/${good._id}/restore`, { method: "POST" });
    assert.equal((await agent("/diagnostics")).ok, true);
  });
  await check("publish, open and unpublish", async () => {
    // Pressed twice, as happens when a build takes a moment: both must give the same link.
    const [{ published }, again] = await Promise.all([0, 1].map(() => api(`${projectPath}/publish`, { method: "POST" })));
    assert.equal(again.published.url, published.url, "publishing twice changed the link");
    const html = Buffer.from(await anonymous("", { base: published.url })).toString();
    const script = html.match(/src="\.\/(assets\/[^"]+\.js)"/)[1];
    await anonymous(script, { base: published.url });
    await api(`${projectPath}/publish`, { method: "DELETE" });
    await anonymous("", { base: published.url, status: 404 });
  });
  await check("download as zip", async () => {
    const zip = Buffer.from(await api(`${projectPath}/download`));
    assert.equal(zip.subarray(0, 2).toString(), "PK");
  });

  if (withAi) {
    await check("AI edits the app", async () => {
      const response = await fetch(`${BASE}/api/ai/invoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${lastToken}` },
        body: JSON.stringify({
          message: 'Change the page heading from "Tasks" to "Launch plan".',
          projectId: project._id, sandboxId: sandbox.sandboxId, sandboxToken: sandbox.agentToken,
        }),
      });
      assert.equal(response.status, 200);
      const events = (await response.text()).split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
      const done = events.find((event) => event.type === "done");
      assert.ok(done, JSON.stringify(events.at(-1)));
      console.log(`        ${done.usage.calls} model calls, ${done.usage.tokens} tokens: ${done.reply}`);
      assert.match((await agent("/read-files?files=src/App.jsx")).files[0].content, /Launch plan/);
      assert.equal((await api(`/api/ai/history/${project._id}`)).messages.length, 2);
    });
  }

  await check("stop saves work, and starting again brings it back", async () => {
    await agent("/update-files", { method: "PATCH", body: { updates: [{ file: "src/kept.js", content: "export default 1;" }] } });
    await api(`/api/sandbox/instances/${sandbox.sandboxId}`, { method: "DELETE" });
    const next = await api("/api/sandbox/start", { method: "POST", body: { projectId: project._id } });
    assert.notEqual(next.sandboxId, sandbox.sandboxId);
    const again = await waitForSandbox(api, next.sandboxId);
    const { files } = await client(again.agentToken)("/list-files", { base: again.agentUrl });
    assert.ok(files.includes("src/kept.js"));
  });
} catch (error) {
  // Failures inside check() are already reported. Anything else must not pass silently.
  if (!process.exitCode) console.error(`  FAIL  ${error.message}`);
  process.exitCode = 1;
} finally {
  if (project) await check("delete project", () => api(`/api/sandbox/project/${project._id}`, { method: "DELETE" })).catch(() => {});
  console.log(`${passed} checks passed${process.exitCode ? ", with failures" : ""}`);
}
