import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Search, Square, Trash2 } from "lucide-react";
import { Button, Dialog, IconButton, Notice, Spinner, inputClass } from "../components/ui.jsx";
import { useAvailability } from "../hooks/useAvailability.js";
import { api } from "../lib/api.js";
import { timeAgo } from "../lib/format.js";

/** Every project on the server. The server checks that the visitor is an admin; this page only shows the result. */
export default function AdminPage() {
  const [projects, setProjects] = useState(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(() => new Set());
  const [confirming, setConfirming] = useState(null); // projects about to be deleted
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const load = useCallback(() => Promise.all([api.adminProjects(), api.adminUsers()]).then(
    ([list, people]) => {
      const owners = new Map(people.users.map((user) => [user.id, user]));
      setProjects(list.projects.map((project) => ({ ...project, owner: owners.get(project.owner) })));
      // Keep the selection when the list refreshes by itself, minus anything that is gone.
      const existing = new Set(list.projects.map((project) => project.id));
      setSelected((current) => new Set([...current].filter((id) => existing.has(id))));
    },
    (failure) => {
      setMessage(failure.message);
      setProjects((current) => current || []);
    },
  ), []);
  const { using, waiting } = useAvailability({ watch: true });
  useEffect(() => { load(); }, [load, using, waiting]); // again whenever somebody arrives or leaves

  const ownerName = (project) => (project.owner ? project.owner.email || project.owner.name : "Deleted account");
  const text = query.trim().toLowerCase();
  const visible = projects?.filter((project) => `${project.title} ${ownerName(project)}`.toLowerCase().includes(text)) || [];
  const chosen = visible.filter((project) => selected.has(project.id));
  const allChosen = visible.length > 0 && chosen.length === visible.length;

  const toggle = (id) => setSelected((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const run = async (task) => {
    setBusy(true);
    setMessage(null);
    try { await task(); } catch (failure) { setMessage(failure.message); }
    setConfirming(null);
    setBusy(false);
    await load();
  };

  const remove = () => run(async () => {
    const ids = confirming.map((project) => project.id);
    for (let start = 0; start < ids.length; start += 50) {
      const { failed } = await api.adminDelete(ids.slice(start, start + 50));
      if (failed.length) throw new Error(`${failed.length} could not be deleted completely. Please try again.`);
    }
  });

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-5 pb-16">
        <header className="flex items-center gap-3 py-5">
          <Link to="/" aria-label="Back to my projects" title="Back to my projects" className="grid size-8 place-items-center rounded-md hover:bg-hover"><ArrowLeft className="size-4" /></Link>
          <h1 className="text-xl font-semibold text-ink">Admin</h1>
          {projects && <p className="text-sm text-ink-mute">{projects.length} projects, {projects.filter((project) => project.status && project.status !== "waiting").length} running, {projects.filter((project) => project.published).length} published</p>}
        </header>

        {using + waiting > 0 && (
          <p role="status" className="mb-4 flex items-center gap-3 rounded-md bg-raised px-4 py-3 text-sm">
            <span className="size-2.5 shrink-0 rounded-full bg-warn" aria-hidden="true" />
            {using > 0 ? "Someone is using Capstone right now" : "Nobody is using Capstone right now"}{waiting > 0 && `, and ${waiting === 1 ? "one person is" : `${waiting} people are`} waiting`}.
          </p>
        )}
        {message && <div className="mb-4"><Notice onClose={() => setMessage(null)}>{message}</Notice></div>}
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-52 flex-1 sm:max-w-xs">
            <Search className="absolute top-2.5 left-3 size-4 text-ink-mute" aria-hidden="true" />
            <input aria-label="Search projects or owners" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Project or owner" className={`${inputClass} pl-9`} />
          </div>
          <Button variant="danger" disabled={chosen.length === 0} onClick={() => setConfirming(chosen)}>Delete selected ({chosen.length})</Button>
        </div>

        {!projects && <p className="flex items-center gap-2 py-10 text-sm"><Spinner />Loading projects</p>}
        {projects && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-2xl text-left text-sm">
              <thead className="border-b border-line-strong text-ink-mute">
                <tr>
                  <th className="w-8 py-2"><input type="checkbox" aria-label="Select all shown" className="accent-white" checked={allChosen} onChange={() => setSelected(new Set(allChosen ? [] : visible.map((project) => project.id)))} /></th>
                  {["Project", "Owner", "Opened", "Versions", "State"].map((name) => <th key={name} className="py-2 pr-4 font-normal">{name}</th>)}
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((project) => (
                  <tr key={project.id} className="border-b border-line">
                    <td className="py-2.5"><input type="checkbox" aria-label={`Select ${project.title}`} className="accent-white" checked={selected.has(project.id)} onChange={() => toggle(project.id)} /></td>
                    <td className="max-w-60 truncate py-2.5 pr-4 text-ink">{project.title}</td>
                    <td className="max-w-60 truncate py-2.5 pr-4">{ownerName(project)}</td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">{timeAgo(project.lastOpenedAt)}</td>
                    <td className="py-2.5 pr-4 tabular-nums">{project.versions}</td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">{project.status === "waiting" ? <span className="text-warn">Waiting</span> : project.status ? <span className="text-ok">Running</span> : "Closed"}{project.published && ", published"}</td>
                    <td className="py-1.5">
                      <span className="flex justify-end">
                        {project.status && <IconButton label={`Stop ${project.title}`} disabled={busy} onClick={() => run(() => api.adminStop(project.id))}><Square className="size-4" /></IconButton>}
                        <IconButton label={`Delete ${project.title}`} disabled={busy} onClick={() => setConfirming([project])}><Trash2 className="size-4" /></IconButton>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length === 0 && <p className="py-8 text-sm">{projects.length ? "Nothing matches your search." : "There are no projects yet."}</p>}
          </div>
        )}
      </div>

      {confirming && (
        <Dialog title={confirming.length === 1 ? `Delete “${confirming[0].title}”?` : `Delete ${confirming.length} projects?`} onClose={() => { if (!busy) setConfirming(null); }}>
          <p className="text-sm">This removes the files, saved versions, chats and published site{confirming.length === 1 ? "" : " of each one"}. It cannot be undone.</p>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="quiet" disabled={busy} onClick={() => setConfirming(null)}>Cancel</Button>
            <Button variant="danger" busy={busy} onClick={remove}>Delete everything</Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
