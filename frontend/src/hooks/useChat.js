import { useCallback, useEffect, useRef, useState } from "react";
import { api, streamChat } from "../lib/api.js";

const EMPTY = { text: "", steps: [], note: null };

const madeChanges = (steps) => steps.some((step) => /write|edit|delete|run/.test(step.tool) && step.status === "done");

/** Folds one server event into the reply being written. */
function applyEvent(live, event) {
  switch (event.type) {
    case "text": return { ...live, text: live.text + event.text, note: null };
    case "text-reset": return { ...live, text: "" };
    case "step": {
      const known = live.steps.some((step) => step.id === event.id);
      return {
        ...live,
        note: null,
        steps: known ? live.steps.map((step) => (step.id === event.id ? { ...step, status: event.status } : step)) : [...live.steps, event],
      };
    }
    case "repair": return { ...live, note: "Found an error in the result. Fixing it." };
    case "waiting": return { ...live, note: `Free AI limit reached. Continuing in ${event.seconds} seconds.` };
    default: return live;
  }
}

export function useChat({ projectId, sandbox, beforeSend, onFinished }) {
  const [messages, setMessages] = useState([]);
  const [live, setLive] = useState(null);
  const controller = useRef(null);

  useEffect(() => {
    api.history(projectId).then(({ messages: past }) => setMessages((current) => (current.length ? current : past)), () => {});
    return () => controller.current?.abort();
  }, [projectId]);

  const send = useCallback(async (message, { mode, model }) => {
    if (controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    const add = (entry) => setMessages((current) => [...current, { id: crypto.randomUUID(), ...entry }]);

    add({ role: "user", content: message });
    let progress = EMPTY;
    setLive(progress);
    let result;
    let undoId;
    try {
      if (mode === "build") undoId = await beforeSend();
      await streamChat(
        { message, mode, model, projectId, sandboxId: sandbox.sandboxId, sandboxToken: sandbox.agentToken },
        (event) => {
          if (event.type === "done") result = event;
          else if (event.type === "error") throw new Error(event.message);
          else {
            progress = applyEvent(progress, event);
            setLive(progress);
          }
        },
        abort.signal,
      );
      if (!result) throw new Error("The connection closed early. Your files are saved, so you can try again.");
      add({ role: "assistant", content: result.reply, files: result.files, steps: progress.steps, tokens: result.usage?.tokens, undoId: result.files.length ? undoId : null });
    } catch (error) {
      const stopped = abort.signal.aborted;
      add({ role: "assistant", content: stopped ? "Stopped." : error.message, isError: !stopped, steps: progress.steps, undoId: madeChanges(progress.steps) ? undoId : null });
    } finally {
      controller.current = null;
      setLive(null);
      if (mode === "build") onFinished({ message, changed: madeChanges(progress.steps) });
    }
  }, [beforeSend, onFinished, projectId, sandbox]);

  const stop = useCallback(() => controller.current?.abort(), []);
  const clear = useCallback(async () => {
    await api.clearHistory(projectId);
    setMessages([]);
  }, [projectId]);

  const markUndone = useCallback((id) => {
    setMessages((current) => current.map((message) => (message.id === id ? { ...message, undoId: null, undone: true } : message)));
  }, []);

  return { messages, live, send, stop, clear, markUndone };
}
