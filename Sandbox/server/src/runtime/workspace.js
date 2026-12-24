import { HttpError, sandboxToken } from "@capstone/shared";

const WAKE_MS = 120_000;

/** Keeps trying while the host is starting. A free Render instance needs about a minute to wake up. */
async function reach(url, options) {
  const deadline = Date.now() + WAKE_MS;
  for (;;) {
    try {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(WAKE_MS) });
      const starting = [502, 503, 504].includes(response.status) && !response.headers.get("content-type")?.includes("json");
      if (!starting || Date.now() > deadline) return response;
    } catch {
      if (Date.now() > deadline) throw new HttpError(503, "The sandbox server is not responding. Please try again in a minute.");
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

async function call(path, options = {}) {
  const url = process.env.WORKSPACE_HOST_URL?.replace(/\/$/, "");
  if (!url || !process.env.WORKSPACE_HOST_KEY) {
    throw new Error("WORKSPACE_HOST_URL and WORKSPACE_HOST_KEY are required for the workspace runtime");
  }
  const response = await reach(url + path, {
    ...options,
    headers: { "Content-Type": "application/json", "x-host-key": process.env.WORKSPACE_HOST_KEY },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new HttpError(response.status, body.message || `Workspace host returned ${response.status}`);
  return body;
}

export async function create({ sandboxId, projectId }) {
  await call("/host/sandboxes", {
    method: "POST",
    body: JSON.stringify({ id: sandboxId, token: sandboxToken({ sandboxId, projectId: String(projectId) }) }),
  });
}

/** Asks for a sandbox that is already running. If the host is asleep, a normal start follows. */
export async function reserve() {
  const url = process.env.WORKSPACE_HOST_URL?.replace(/\/$/, "");
  const response = await fetch(`${url}/host/sandboxes/reserve`, {
    method: "POST",
    headers: { "x-host-key": process.env.WORKSPACE_HOST_KEY },
    signal: AbortSignal.timeout(10_000),
  });
  return response.ok ? (await response.json()).id : null;
}

/** Tells the host about a new key, which it needs if it ever has to restart that sandbox's agent. */
export async function remember({ sandboxId, token }) {
  await call(`/host/sandboxes/${sandboxId}/token`, { method: "POST", body: JSON.stringify({ token }) });
}

/** Wakes a sleeping host early, so it is ready by the time a project is opened. */
export const wake = () =>
  fetch(`${process.env.WORKSPACE_HOST_URL?.replace(/\/$/, "")}/healthz`, { signal: AbortSignal.timeout(90_000) }).then(() => {}, () => {});

export async function destroy(sandboxId) {
  await call(`/host/sandboxes/${sandboxId}`, { method: "DELETE" });
}

export async function list() {
  return (await call("/host/sandboxes")).sandboxes.map((sandbox) => sandbox.id);
}
