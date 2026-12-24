export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** One fetch wrapper for the main API and the sandbox agent. */
async function request(url, { method = "GET", body, headers, ...rest } = {}) {
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
      ...rest,
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError(0, "Could not reach the server. Check your connection and try again.");
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, data.message || "Something went wrong. Please try again.");
  return data;
}

const post = (url, body) => request(url, { method: "POST", body: body || {} });
const project = (id) => `/api/sandbox/project/${id}`;

export const api = {
  providers: () => request("/api/auth/providers"),
  me: () => request("/api/auth/me"),
  guest: () => post("/api/auth/guest"),
  logout: () => post("/api/auth/logout"),

  availability: () => request("/api/sandbox/availability"),
  templates: () => request("/api/sandbox/templates"),
  projects: () => request("/api/sandbox/project"),
  project: (id) => request(project(id)),
  createProject: (title, template) => post("/api/sandbox/project", { title, template }),
  renameProject: (id, title) => request(project(id), { method: "PATCH", body: { title } }),
  deleteProject: (id) => request(project(id), { method: "DELETE" }),
  downloadUrl: (id) => `${project(id)}/download`,

  start: (projectId) => post("/api/sandbox/start", { projectId }),
  sandbox: (id) => request(`/api/sandbox/instances/${id}`),
  heartbeat: (id) => post(`/api/sandbox/instances/${id}/heartbeat`),
  // Sent while the tab is closing, when normal requests are cut off.
  leave: (id) => navigator.sendBeacon(`/api/sandbox/instances/${id}/leave`),
  stop: (id) => request(`/api/sandbox/instances/${id}`, { method: "DELETE" }),

  checkpoints: (id) => request(`${project(id)}/checkpoints`),
  saveCheckpoint: (id, label, kind) => post(`${project(id)}/checkpoints`, { label, kind }),
  changes: (id, checkpointId) => request(`${project(id)}/checkpoints/${checkpointId}/changes`),
  restore: (id, checkpointId) => post(`${project(id)}/checkpoints/${checkpointId}/restore`),
  publish: (id) => post(`${project(id)}/publish`),
  unpublish: (id) => request(`${project(id)}/publish`, { method: "DELETE" }),

  adminProjects: () => request("/api/sandbox/admin/projects"),
  adminUsers: () => request("/api/auth/admin/users"),
  adminDelete: (ids) => post("/api/sandbox/admin/projects/delete", { ids }),
  adminStop: (id) => post(`/api/sandbox/admin/projects/${id}/stop`),

  models: () => request("/api/ai/models"),
  improvePrompt: (idea) => post("/api/ai/improve-prompt", { idea }),
  history: (id) => request(`/api/ai/history/${id}`),
  clearHistory: (id) => request(`/api/ai/history/${id}`, { method: "DELETE" }),
};

/** File operations, sent straight to the agent inside the sandbox. */
export function agentApi({ agentUrl, agentToken }) {
  const call = (path, options) =>
    request(agentUrl + path, { ...options, headers: { Authorization: `Bearer ${agentToken}` } }).catch((error) => {
      if (error.status === 401) throw new ApiError(401, "You opened another project, so this one was closed. Your saved work is safe. Reload the page to open it again.");
      throw error;
    });
  return {
    status: () => call("/status"),
    list: async () => (await call("/list-files")).files,
    read: async (path) => {
      const { files } = await call(`/read-files?files=${encodeURIComponent(path)}`);
      if (files[0].error) throw new ApiError(404, files[0].error);
      return files[0];
    },
    write: (path, content, encoding) => call("/update-files", { method: "PATCH", body: { updates: [{ file: path, content, encoding }] } }),
    remove: (path) => call("/delete-files", { method: "POST", body: { files: [path] } }),
    rename: (from, to) => call("/rename-file", { method: "POST", body: { from, to } }),
    search: async (query) => (await call("/search", { method: "POST", body: { query } })).matches,
  };
}

/** Sends a chat message and calls onEvent for every progress event until the stream ends. */
export async function streamChat(body, onEvent, signal) {
  const response = await fetch("/api/ai/invoke", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(response.status, data.message || "The AI could not be reached. Please try again.");
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += value;
    // Network chunks can split an event in half, so only complete ones are handled.
    const events = buffer.split("\n\n");
    buffer = events.pop();
    for (const event of events) if (event.startsWith("data: ")) onEvent(JSON.parse(event.slice(6)));
  }
}
