import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api.js";

const POLL_MS = 700;
const HEARTBEAT_MS = 60_000;

/** Starts the project's sandbox, waits until it is ready, then keeps it alive while the tab is open. */
export function useSandbox(projectId) {
  const [sandbox, setSandbox] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const id = sandbox?.sandboxId;
  const status = sandbox?.status;

  useEffect(() => {
    let cancelled = false;
    api.start(projectId).then(
      (value) => { if (!cancelled) setSandbox(value); },
      (failure) => { if (!cancelled) setError(failure.message); },
    );
    return () => { cancelled = true; };
  }, [projectId, attempt]);

  useEffect(() => {
    if (!id || !["starting", "running"].includes(status)) return undefined;
    let failures = 0;
    const timer = setInterval(async () => {
      try {
        const next = status === "starting" ? await api.sandbox(id) : await api.heartbeat(id);
        failures = 0;
        if (next.projectId !== projectId) {
          // The same sandbox now belongs to another project, opened in a different tab.
          setSandbox((current) => ({ ...current, status: "stopped" }));
          return;
        }
        // Keep the same object while nothing important changed, so the editor is not rebuilt.
        setSandbox((current) => (current?.status === next.status ? current : next));
        if (next.status === "failed") setError(next.error);
      } catch (failure) {
        failures += 1;
        if (failure.status === 410) setSandbox((current) => ({ ...current, status: "stopped" }));
        else if (failures >= 5) setError(failure.message);
      }
    }, status === "starting" ? POLL_MS : HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [id, projectId, status]);

  useEffect(() => {
    if (!id || status !== "running") return undefined;
    const leave = () => api.leave(id);
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, [id, status]);

  const restart = useCallback(() => {
    setSandbox(null);
    setError(null);
    setAttempt((value) => value + 1);
  }, []);

  return { sandbox, error, restart };
}
