import { useEffect, useRef, useState } from "react";
import { ArrowUp, Check, Square, Trash2, Undo2, X } from "lucide-react";
import { api } from "../lib/api.js";
import PromptBox from "./PromptBox.jsx";
import RichText from "./RichText.jsx";
import { IconButton, Spinner } from "./ui.jsx";

function Steps({ steps = [] }) {
  if (steps.length === 0) return null;
  return (
    <ul className="mb-2 space-y-1 text-xs text-ink-mute">
      {steps.map((step) => (
        <li key={step.id} className="flex items-start gap-2">
          <span className="mt-0.5 [&>svg]:size-3">
            {step.status === "running" ? <Spinner /> : step.status === "failed" ? <X className="text-bad" aria-label="Failed" /> : <Check className="text-ok" aria-label="Done" />}
          </span>
          <span className="min-w-0 break-words">{step.label}</span>
        </li>
      ))}
    </ul>
  );
}

export default function ChatPanel({ chat, onUndo }) {
  const [undoing, setUndoing] = useState(null);
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState("build");
  const [models, setModels] = useState(null);
  const [model, setModel] = useState(() => localStorage.getItem("model") || "");
  const end = useRef(null);
  const { messages, live } = chat;

  useEffect(() => { api.models().then((data) => setModels(data.models), () => setModels([])); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages, live]);

  const submit = () => {
    if (!draft.trim() || live) return;
    chat.send(draft.trim(), { mode, model: model || undefined });
    setDraft("");
  };

  return (
    <section aria-label="AI chat" className="flex h-full flex-col bg-panel">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 text-sm leading-relaxed">
        {messages.length === 0 && !live && (
          <div className="py-6">
            <h2 className="font-medium text-ink">What should we build?</h2>
            <p className="mt-1">Write it in your own words. Improve prompt turns a rough idea into a detailed brief.</p>
          </div>
        )}

        <ol className="space-y-5">
          {messages.map((message) => (
            <li key={message.id}>
              {message.role === "user" ? (
                <div className="ml-8 rounded-lg bg-active px-3 py-2 break-words whitespace-pre-wrap text-ink">{message.content}</div>
              ) : (
                <div className={message.isError ? "text-bad" : ""}>
                  <Steps steps={message.steps} />
                  <RichText>{message.content}</RichText>
                  <p className="mt-1.5 flex items-center gap-3 text-xs text-ink-mute">
                    {message.undoId && (
                      <button type="button" disabled={Boolean(live || undoing)} className="inline-flex items-center gap-1 underline underline-offset-4 hover:text-ink disabled:opacity-50"
                        onClick={async () => { setUndoing(message.id); if (await onUndo(message.undoId)) chat.markUndone(message.id); setUndoing(null); }}>
                        <Undo2 className="size-3" aria-hidden="true" />{undoing === message.id ? "Undoing" : "Undo this change"}
                      </button>
                    )}
                    {message.undone && <span>Undone</span>}
                    {message.tokens > 0 && <span>{message.tokens.toLocaleString()} tokens</span>}
                  </p>
                </div>
              )}
            </li>
          ))}
          {live && (
            <li aria-live="polite">
              <Steps steps={live.steps} />
              {live.text && <RichText>{live.text}</RichText>}
              <p className="mt-2 flex items-center gap-2 text-xs text-ink-mute"><Spinner />{live.note || "Working"}</p>
            </li>
          )}
        </ol>
        <div ref={end} />
      </div>

      <div className="border-t border-line p-3">
        {models?.length === 0 && <p className="mb-2 text-xs text-warn">AI is not set up. Add GROQ_API_KEY to the server settings.</p>}
        <PromptBox value={draft} onChange={setDraft} onSubmit={submit} disabled={Boolean(live)} label="Message to the AI" placeholder={mode === "build" ? "Describe a change" : "Ask about your code"}>
          <span className="ml-auto flex items-center">
            {messages.length > 0 && !live && <IconButton label="Clear chat" onClick={() => { if (window.confirm("Clear this chat? Your files stay as they are.")) chat.clear(); }}><Trash2 className="size-4" /></IconButton>}
            {live
              ? <IconButton label="Stop" className="bg-active text-ink!" onClick={chat.stop}><Square className="size-3.5 fill-current" /></IconButton>
              : <IconButton label="Send" disabled={!draft.trim()} className="bg-ink text-base! hover:bg-white!" onClick={submit}><ArrowUp className="size-4" /></IconButton>}
          </span>
        </PromptBox>
        <div className="mt-2 flex items-center gap-2">
          <div role="radiogroup" aria-label="Mode" className="flex rounded-md bg-raised p-0.5 text-xs">
            {["build", "ask"].map((value) => (
              <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)} title={value === "build" ? "The AI changes your files" : "The AI answers without changing anything"}
                className={`rounded px-2.5 py-1 capitalize ${mode === value ? "bg-active text-ink" : "text-ink-mute"}`}>{value}</button>
            ))}
          </div>
          {models?.length > 1 && (
            <select aria-label="AI model" value={model || models[0].id} onChange={(event) => { setModel(event.target.value); localStorage.setItem("model", event.target.value); }} className="min-w-0 flex-1 truncate rounded bg-panel text-xs text-ink-mute">
              {models.map((item) => <option key={item.id} value={item.id}>{item.label}: {item.hint.toLowerCase()}</option>)}
            </select>
          )}
        </div>
      </div>
    </section>
  );
}
