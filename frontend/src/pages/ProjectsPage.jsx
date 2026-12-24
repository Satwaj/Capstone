import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Download, ExternalLink, LogOut, Pencil, Plus, Search, Square, Trash2 } from "lucide-react";
import Logo from "../components/Logo.jsx";
import PromptBox from "../components/PromptBox.jsx";
import SaveWithGoogle from "../components/SaveWithGoogle.jsx";
import { Button, Dialog, IconButton, Notice, Spinner, inputClass } from "../components/ui.jsx";
import { useAvailability } from "../hooks/useAvailability.js";
import { api } from "../lib/api.js";
import { signInError, timeAgo, titleFrom } from "../lib/format.js";

export default function ProjectsPage({ session }) {
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState(signInError);
  const { busy, using, waiting } = useAvailability({ watch: session.user.isAdmin });
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState(null); // { type, project }

  const load = useCallback(
    () => api.projects().then((data) => setProjects(data.projects), (failure) => { setError(failure.message); setProjects((current) => current || []); }),
    [],
  );
  useEffect(() => { load(); }, [load]);

  const visible = projects?.filter((project) => project.title.toLowerCase().includes(query.trim().toLowerCase()));

  const stop = async (project) => {
    try {
      await api.stop(project.sandbox.sandboxId);
    } catch (failure) {
      setError(failure.message);
    }
    load();
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-5 pb-16">
        <header className="flex items-center justify-between gap-4 py-5">
          <Logo />
          <div className="flex items-center gap-2 text-sm">
            {session.user.isAdmin && (
              <Link to="/admin" className="mr-2 inline-flex items-center gap-2 underline underline-offset-4 hover:text-ink">
                {using + waiting > 0 && <span className="size-2.5 rounded-full bg-warn" title={`${using} using Capstone, ${waiting} waiting`}><span className="sr-only">Someone is using Capstone. </span></span>}
                Admin
              </Link>
            )}
            <span className="max-w-40 truncate">{session.user.name}</span>
            <IconButton label="Sign out" onClick={() => (session.user.isGuest && projects?.length ? setDialog({ type: "sign-out" }) : session.signOut())}><LogOut className="size-4" /></IconButton>
          </div>
        </header>

        <main>
          <QuickStart onError={setError} />
          {busy && (
            <p role="status" className="mt-4 flex items-start gap-3 rounded-md bg-raised px-4 py-3 text-sm">
              <span className="mt-1.5 size-2.5 shrink-0 rounded-full bg-warn" aria-hidden="true" />
              Not yet: someone else is using Capstone right now. Please wait a few minutes. This message goes away by itself when it is free.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-12 pb-4">
            <h2 className="text-lg font-semibold text-ink">Projects</h2>
            <Button onClick={() => setDialog({ type: "create" })}><Plus className="size-4" aria-hidden="true" />New project</Button>
          </div>
          {session.user.isGuest && projects?.length > 0 && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md bg-raised px-4 py-3 text-sm">
              <p className="min-w-0 flex-1 basis-60">You are a guest, so these projects exist only in this browser. Sign in to keep them.</p>
              <SaveWithGoogle />
            </div>
          )}
          {error && <div className="mb-4"><Notice onClose={() => setError(null)}>{error}</Notice></div>}

          {!projects && <p className="flex items-center gap-2 py-10 text-sm"><Spinner />Loading projects</p>}

          {projects?.length === 0 && <p className="border-t border-line py-10 text-sm">No projects yet. Describe one above, or choose New project to begin with a starter.</p>}

          {projects?.length > 0 && (
            <>
              {projects.length > 5 && (
                <div className="relative mb-4 max-w-xs">
                  <Search className="absolute top-2.5 left-3 size-4 text-ink-mute" aria-hidden="true" />
                  <input aria-label="Search projects" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search projects" className={`${inputClass} pl-9`} />
                </div>
              )}
              <ul className="border-t border-line">
                {visible.map((project) => (
                  <li key={project._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line py-3">
                    <Link to={`/project/${project._id}`} className="min-w-0 flex-1 basis-52 rounded py-1">
                      <span className="block truncate font-medium text-ink">{project.title}</span>
                      <span className="flex items-center gap-2 text-sm text-ink-mute">
                        {project.sandbox && <span className="flex items-center gap-1.5 text-ok"><span className="size-1.5 rounded-full bg-ok" />Running</span>}
                        Opened {timeAgo(project.lastOpenedAt)}
                      </span>
                    </Link>
                    <div className="flex items-center gap-1">
                      {project.published && (
                        <a href={project.published.url} target="_blank" rel="noreferrer" className="mr-1 inline-flex items-center gap-1.5 text-sm underline underline-offset-4 hover:text-ink">
                          View site<ExternalLink className="size-3.5" aria-hidden="true" />
                        </a>
                      )}
                      {project.sandbox && <IconButton label={`Stop ${project.title}`} onClick={() => stop(project)}><Square className="size-4" /></IconButton>}
                      <IconButton label={`Rename ${project.title}`} onClick={() => setDialog({ type: "rename", project })}><Pencil className="size-4" /></IconButton>
                      <a href={api.downloadUrl(project._id)} aria-label={`Download ${project.title}`} title="Download as zip" className="grid size-8 place-items-center rounded-md text-ink-mute hover:bg-hover hover:text-ink"><Download className="size-4" /></a>
                      <IconButton label={`Delete ${project.title}`} onClick={() => setDialog({ type: "delete", project })}><Trash2 className="size-4" /></IconButton>
                    </div>
                  </li>
                ))}
              </ul>
              {visible.length === 0 && <p className="py-8 text-sm">No project matches “{query}”.</p>}
            </>
          )}
        </main>
      </div>

      {dialog?.type === "sign-out" && (
        <Dialog title="Leave your projects behind?" onClose={() => setDialog(null)}>
          <p className="text-sm">You are a guest. If you sign out now, there is no way back to your {projects.length === 1 ? "project" : `${projects.length} projects`}. Save them to a Google account first, or download them.</p>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button variant="quiet" onClick={() => setDialog(null)}>Cancel</Button>
            <SaveWithGoogle />
            <Button variant="danger" onClick={session.signOut}>Sign out anyway</Button>
          </div>
        </Dialog>
      )}
      {dialog?.type === "create" && <CreateDialog onClose={() => setDialog(null)} />}
      {dialog?.type === "rename" && <RenameDialog project={dialog.project} onClose={() => setDialog(null)} onDone={() => { setDialog(null); load(); }} />}
      {dialog?.type === "delete" && <DeleteDialog project={dialog.project} onClose={() => setDialog(null)} onDone={() => { setDialog(null); load(); }} />}
    </div>
  );
}

/** Goes straight from an idea to a project being built. */
function QuickStart({ onError }) {
  const navigate = useNavigate();
  const [idea, setIdea] = useState("");
  const [busy, setBusy] = useState(false);

  const build = async () => {
    setBusy(true);
    try {
      const { project } = await api.createProject(titleFrom(idea), "react");
      navigate(`/project/${project._id}`, { state: { prompt: idea.trim() } });
    } catch (failure) {
      onError(failure.message);
      setBusy(false);
    }
  };

  return (
    <section className="pt-12">
      <h1 className="mb-5 text-3xl font-semibold tracking-tight text-ink">What do you want to build?</h1>
      <PromptBox value={idea} onChange={setIdea} onSubmit={build} disabled={busy} label="Describe what you want to build" placeholder="Describe it in any language">
        <Button variant="primary" className="ml-auto" busy={busy} disabled={!idea.trim()} onClick={build}>Build it</Button>
      </PromptBox>
    </section>
  );
}

function useAction(action) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async (event) => {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function CreateDialog({ onClose }) {
  const navigate = useNavigate();
  const [templates, setTemplates] = useState([]);
  const [template, setTemplate] = useState("react");
  const [title, setTitle] = useState("");
  const { busy, error, run } = useAction(async () => {
    const { project } = await api.createProject(title, template);
    navigate(`/project/${project._id}`);
  });
  useEffect(() => { api.templates().then((data) => setTemplates(data.templates), () => {}); }, []);

  return (
    <Dialog title="New project" onClose={onClose}>
      <form onSubmit={run} className="space-y-5">
        <label className="block text-sm">
          <span className="mb-1.5 block text-ink">Name</span>
          <input data-focus required maxLength={80} value={title} onChange={(event) => setTitle(event.target.value)} className={inputClass} />
        </label>
        <fieldset>
          <legend className="mb-1.5 text-sm text-ink">Start from</legend>
          <div className="divide-y divide-line rounded-md border border-line-strong">
            {templates.map((item) => (
              <label key={item.id} className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-hover">
                <input type="radio" name="template" value={item.id} checked={template === item.id} onChange={() => setTemplate(item.id)} className="mt-1 accent-white" />
                <span className="text-sm"><span className="block font-medium text-ink">{item.name}</span>{item.description}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {error && <Notice>{error}</Notice>}
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy} disabled={!title.trim()}>Create project</Button>
        </div>
      </form>
    </Dialog>
  );
}

function RenameDialog({ project, onClose, onDone }) {
  const [title, setTitle] = useState(project.title);
  const { busy, error, run } = useAction(async () => { await api.renameProject(project._id, title); onDone(); });
  return (
    <Dialog title="Rename project" onClose={onClose}>
      <form onSubmit={run} className="space-y-4">
        <input data-focus required aria-label="Name" maxLength={80} value={title} onChange={(event) => setTitle(event.target.value)} className={inputClass} />
        {error && <Notice>{error}</Notice>}
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy} disabled={!title.trim()}>Rename</Button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteDialog({ project, onClose, onDone }) {
  const { busy, error, run } = useAction(async () => { await api.deleteProject(project._id); onDone(); });
  return (
    <Dialog title={`Delete “${project.title}”?`} onClose={onClose}>
      <p className="text-sm">This removes its files, all saved versions{project.published ? ", and the published site" : ""}. It cannot be undone.</p>
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="quiet" onClick={onClose}>Cancel</Button>
        <Button variant="danger" busy={busy} onClick={run}>Delete project</Button>
      </div>
    </Dialog>
  );
}
