import { useState } from "react";
import { ChevronRight, FilePlus, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { buildTree } from "../lib/tree.js";
import { IconButton, inputClass } from "./ui.jsx";

export default function FileTree({ files }) {
  const [closed, setClosed] = useState(() => new Set());
  const [naming, setNaming] = useState(null); // { from, value }
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState(null);

  const submitName = (event) => {
    event.preventDefault();
    const value = naming.value.trim().replace(/^\/+/, "");
    if (value && value !== naming.from) {
      if (naming.from) files.rename(naming.from, value);
      else files.create(value);
    }
    setNaming(null);
  };

  const search = async (event) => {
    event.preventDefault();
    if (!query.trim()) return setMatches(null);
    try {
      setMatches(await files.agent.search(query));
    } catch (error) {
      files.setError(error.message);
    }
  };

  const toggle = (path) => setClosed((current) => {
    const next = new Set(current);
    if (!next.delete(path)) next.add(path);
    return next;
  });

  const renderNodes = (nodes, depth) => nodes.map((node) => {
    const isOpen = node.children && !closed.has(node.path);
    return (
      <li key={node.path}>
        <div className={`group flex items-center pr-1 ${files.active === node.path ? "bg-active text-ink" : "hover:bg-hover"}`}>
          <button
            type="button"
            aria-expanded={node.children ? isOpen : undefined}
            onClick={() => (node.children ? toggle(node.path) : files.open(node.path))}
            style={{ paddingLeft: 10 + depth * 12 }}
            className="flex min-h-7 min-w-0 flex-1 items-center gap-1 text-left font-mono text-xs"
          >
            {node.children ? <ChevronRight className={`size-3.5 shrink-0 ${isOpen ? "rotate-90" : ""}`} aria-hidden="true" /> : <span className="w-3.5 shrink-0" />}
            <span className="truncate">{node.name}</span>
            {files.isDirty(node.path) && <span className="ml-1 text-warn" title="Not saved">●</span>}
          </button>
          <span className="hidden group-focus-within:flex group-hover:flex">
            <IconButton label={`Rename ${node.path}`} className="size-6!" onClick={() => setNaming({ from: node.path, value: node.path })}><Pencil className="size-3" /></IconButton>
            <IconButton label={`Delete ${node.path}`} className="size-6!" onClick={() => { if (window.confirm(`Delete ${node.path}?`)) files.remove(node.path); }}><Trash2 className="size-3" /></IconButton>
          </span>
        </div>
        {isOpen && <ul>{renderNodes(node.children, depth + 1)}</ul>}
      </li>
    );
  });

  return (
    <nav aria-label="Project files" className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-line p-1.5">
        <form onSubmit={search} className="min-w-0 flex-1">
          <input aria-label="Search in files" value={query} onChange={(event) => { setQuery(event.target.value); if (!event.target.value) setMatches(null); }} placeholder="Search in files" className={`${inputClass} py-1! text-xs`} />
        </form>
        <IconButton label="New file" onClick={() => setNaming({ from: null, value: "src/" })}><FilePlus className="size-4" /></IconButton>
        <IconButton label="Refresh files" onClick={files.refresh}><RefreshCw className="size-3.5" /></IconButton>
      </div>
      {naming && (
        <form onSubmit={submitName} className="border-b border-line p-1.5">
          <input autoFocus aria-label={naming.from ? "New path" : "File path"} value={naming.value} onChange={(event) => setNaming({ ...naming, value: event.target.value })} onKeyDown={(event) => { if (event.key === "Escape") setNaming(null); }} className={`${inputClass} py-1! font-mono text-xs`} />
          <p className="mt-1 text-xs text-ink-mute">Enter to confirm, Escape to cancel</p>
        </form>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {matches ? (
          <ul>
            {matches.length === 0 && <li className="p-3 text-xs">Nothing found</li>}
            {matches.map((match) => (
              <li key={`${match.path}:${match.line}`}>
                <button type="button" onClick={() => files.open(match.path)} className="w-full px-3 py-1.5 text-left font-mono text-xs hover:bg-hover">
                  <span className="block truncate text-ink">{match.path}:{match.line}</span>
                  <span className="block truncate text-ink-mute">{match.text}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <ul>{renderNodes(buildTree(files.paths), 0)}</ul>}
      </div>
    </nav>
  );
}
