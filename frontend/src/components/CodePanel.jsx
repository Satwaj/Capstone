import { Save, X } from "lucide-react";
import { basename } from "../lib/format.js";
import CodeEditor from "./CodeEditor.jsx";
import FileTree from "./FileTree.jsx";
import { Button, Notice } from "./ui.jsx";

export default function CodePanel({ files }) {
  const { active } = files;
  const file = files.files[active];

  return (
    <div className="flex h-full min-w-0">
      <div className="w-44 shrink-0 border-r border-line sm:w-52"><FileTree files={files} /></div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-h-9 items-stretch border-b border-line">
          <div role="tablist" aria-label="Open files" className="flex min-w-0 flex-1 overflow-x-auto">
            {files.tabs.map((path) => (
              <div key={path} className={`flex shrink-0 items-center border-r border-line ${path === active ? "bg-raised text-ink" : "text-ink-mute"}`}>
                <button type="button" role="tab" aria-selected={path === active} title={path} onClick={() => files.setActive(path)} className="h-full pl-3 font-mono text-xs">
                  {basename(path)}{files.isDirty(path) && <span className="ml-1 text-warn">●</span>}
                </button>
                <button type="button" aria-label={`Close ${path}`} className="mx-1 rounded p-1 hover:bg-hover hover:text-ink"
                  onClick={() => { if (!files.isDirty(path) || window.confirm(`Close ${path} without saving?`)) files.close(path); }}>
                  <X className="size-3" />
                </button>
              </div>
            ))}
          </div>
          {files.isDirty(active) && <Button variant="quiet" onClick={() => files.save(active)}><Save className="size-4" aria-hidden="true" />Save</Button>}
        </div>
        {files.error && <div className="p-2"><Notice onClose={() => files.setError(null)}>{files.error}</Notice></div>}
        <div className="min-h-0 flex-1">
          {file && !file.binary && (
            <CodeEditor key={`${active}:${file.version}`} path={active} initialValue={file.draft} onChange={(draft) => files.edit(active, draft)} onSave={() => files.save(active)} />
          )}
          {file?.binary && <p className="p-6 text-sm">This file is not text, so it cannot be edited here.</p>}
          {!active && <p className="p-6 text-sm">Choose a file to start editing. Ctrl+S saves it.</p>}
        </div>
      </div>
    </div>
  );
}
