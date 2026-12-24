import { useState } from "react";
import { WandSparkles } from "lucide-react";
import { api } from "../lib/api.js";
import { Spinner } from "./ui.jsx";

/** Text box with a prompt generator. The buttons that send the text are passed as children. */
export default function PromptBox({ value, onChange, onSubmit, label, placeholder, rows = 3, disabled, children }) {
  const [original, setOriginal] = useState(null); // the user's own words, while a generated version is shown
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const improve = async () => {
    setBusy(true);
    setError(null);
    try {
      const { prompt } = await api.improvePrompt(value.trim());
      setOriginal(value);
      onChange(prompt);
    } catch (failure) {
      setError(failure.message);
    }
    setBusy(false);
  };

  return (
    <div>
      <div className="rounded-lg border border-line-strong bg-base focus-within:border-ink-mute">
        <textarea
          aria-label={label}
          rows={original === null ? rows : Math.max(rows, 8)}
          maxLength={8000}
          value={value}
          readOnly={busy}
          onChange={(event) => { onChange(event.target.value); if (!event.target.value) setOriginal(null); }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (value.trim() && !disabled && !busy) { setOriginal(null); onSubmit(); }
          }}
          placeholder={placeholder}
          className="block w-full resize-none bg-transparent px-3 pt-2.5 text-sm text-ink outline-none placeholder:text-ink-mute"
        />
        <div className="flex flex-wrap items-center gap-2 p-2">
          <button type="button" onClick={improve} disabled={busy || disabled || value.trim().length < 3 || value.length > 2000}
            title="Turn a rough idea into a detailed prompt"
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-xs text-ink-soft hover:bg-hover hover:text-ink disabled:opacity-50">
            {busy ? <Spinner /> : <WandSparkles className="size-3.5" aria-hidden="true" />}{busy ? "Writing" : "Improve prompt"}
          </button>
          {original !== null && !busy && (
            <button type="button" onClick={() => { onChange(original); setOriginal(null); }} className="text-xs underline underline-offset-4 hover:text-ink">Use my words</button>
          )}
          {children}
        </div>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-bad">{error}</p>}
    </div>
  );
}
