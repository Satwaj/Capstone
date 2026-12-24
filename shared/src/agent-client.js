import { HttpError } from "./errors.js";
import { isSandboxId, sandboxToken } from "./sandbox-token.js";
import { fillTemplate, sandboxUrls } from "./urls.js";

const agentBase = (id) => fillTemplate(sandboxUrls().agentInternal, { id });

/** Calls the agent inside a sandbox, on behalf of the project that is in it. */
export async function agentRequest({ sandboxId, projectId }, path, { method = "GET", body, timeout = 30_000, signal } = {}) {
  if (!isSandboxId(sandboxId)) throw new HttpError(400, "Invalid sandbox id");

  const deadline = AbortSignal.timeout(timeout);
  let response;
  try {
    response = await fetch(agentBase(sandboxId) + path, {
      method,
      headers: {
        Authorization: `Bearer ${sandboxToken({ sandboxId, projectId })}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new HttpError(503, "The sandbox is not reachable. It may have stopped.");
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new HttpError(response.status >= 500 ? 502 : response.status, data.message || "Sandbox request failed");
  }
  return data;
}
