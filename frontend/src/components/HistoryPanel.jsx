import { useCallback, useEffect, useRef, useState } from "react";
import { unifiedMergeView } from "@codemirror/merge";
import { EditorState } from "@codemirror/state";
import { EditorView } from "codemirror";
import { api } from "../lib/api.js";
import { timeAgo } from "../lib/format.js";
import { Button, Notice, Spinner } from "./ui.jsx";

function Diff({ before, after }) {
  const container = useRef(null);
  useEffect(() => {
    const view = new EditorView({
      doc: after ?? "",
      parent: container.current,
      extensions: [
        EditorState.readOnly.of(true),
        EditorView.lineWrapping,
        EditorView.theme({ "&": { color: "#e5e5e5" } }, { dark: true }),
        unifiedMergeView({ original: before ?? "", mergeControls: false, collapseUnchanged: { margin: 2, minSize: 4 } }),
      ],
    });
    return () => view.destroy();
  }, [before, after]);
  return <div ref={container} className="max-h-96 overflow-auto text-xs" />;
}

export default function HistoryPanel({ projectId, refreshKey, beforeSave, onRestored }) {
  const [checkpoints, setCheckpoints] = useState(null);
  const [selected, setSelected] = useState(null); // { id, changes }
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => api.checkpoints(projectId).then((data) => setCheckpoints(data.checkpoints), (failure) => setError(failure.message)), [projectId]);
  useEffect(() => { load(); }, [load, refreshKey]);

  const run = async (name, task) => {
    setBusy(name);
    setError(null);
    try { await task(); } catch (failure) { setError(failure.message); }
    setBusy(null);
  };

  const toggle = (id) => {
    if (selected?.id === id) return setSelected(null);
    setSelected({ id, changes: null });
    return run(`view-${id}`, async () => {
      const { changes } = await api.changes(projectId, id);
      setSelected((current) => (current?.id === id ? { id, changes } : current));
    });
  };

  return (
    <section aria-label="Version history" className="h-full overflow-y-auto p-5 text-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-medium text-ink">Version history</h2>
          <p className="text-ink-mute">A version is saved before and after every AI change.</p>
        </div>
        <Button busy={busy === "save"} onClick={() => run("save", async () => { await beforeSave(); await api.saveCheckpoint(projectId, "Saved by you"); await load(); })}>Save a version</Button>
      </div>
      {error && <div className="mb-4"><Notice onClose={() => setError(null)}>{error}</Notice></div>}
      {!checkpoints && !error && <Spinner />}
      <ol className="border-t border-line">
        {checkpoints?.map((item, index) => (
          <li key={item._id} className="border-b border-line py-3">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" aria-expanded={selected?.id === item._id} onClick={() => toggle(item._id)} className="min-w-0 flex-1 basis-48 text-left">
                <span className="block truncate text-ink">{item.label}</span>
                <span className="text-xs text-ink-mute">{timeAgo(item.createdAt)}, {item.fileCount} files</span>
              </button>
              {index > 0 && (
                <Button busy={busy === item._id} disabled={Boolean(busy)} onClick={() => run(item._id, async () => { await beforeSave(); await api.restore(projectId, item._id); await load(); onRestored(); })}>Restore</Button>
              )}
            </div>
            {selected?.id === item._id && (
              <div className="mt-3 space-y-3">
                {!selected.changes && busy && <Spinner />}
                {selected.changes?.length === 0 && <p>No differences from the version before.</p>}
                {selected.changes?.map((change) => (
                  <details key={change.path} open={selected.changes.length === 1} className="rounded-md border border-line">
                    <summary className="cursor-pointer px-3 py-2 font-mono text-xs"><span className="text-ink">{change.path}</span> {change.status}</summary>
                    {change.before === null && change.after === null ? <p className="px-3 pb-3 text-xs">No text preview for this file.</p> : <Diff before={change.before} after={change.after} />}
                  </details>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
