import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, TerminalSquare } from "lucide-react";
import ChatPanel from "../components/ChatPanel.jsx";
import Preview from "../components/Preview.jsx";
import SaveWithGoogle from "../components/SaveWithGoogle.jsx";
import { Button, FullPageMessage, IconButton, Notice, Resizer, Spinner } from "../components/ui.jsx";
import { useChat } from "../hooks/useChat.js";
import { useFiles } from "../hooks/useFiles.js";
import { useMediaQuery } from "../hooks/useMediaQuery.js";
import { useSandbox } from "../hooks/useSandbox.js";
import { api } from "../lib/api.js";

// Loaded when first opened, so the chat and preview appear without waiting for them.
const CodePanel = lazy(() => import("../components/CodePanel.jsx"));
const DesignPanel = lazy(() => import("../components/DesignPanel.jsx"));
const HistoryPanel = lazy(() => import("../components/HistoryPanel.jsx"));
const PublishDialog = lazy(() => import("../components/PublishDialog.jsx"));
const Terminal = lazy(() => import("../components/Terminal.jsx"));

const Panel = ({ children }) => <Suspense fallback={<div className="p-6"><Spinner /></div>}>{children}</Suspense>;

export default function EditorPage({ session }) {
  const { projectId } = useParams();
  const [project, setProject] = useState(null);
  const [error, setError] = useState(null);
  const { sandbox, error: sandboxError, restart } = useSandbox(projectId);

  useEffect(() => { api.project(projectId).then((data) => setProject(data.project), (failure) => setError(failure.message)); }, [projectId]);

  const problem = error || sandboxError || (sandbox?.status === "stopped" && "This project was closed, either after a while without activity or because you opened another one. Your work is saved.");
  if (problem) {
    return (
      <FullPageMessage>
        <div className="max-w-md"><Notice>{problem}</Notice></div>
        <div className="flex gap-2">
          <Link to="/" className="inline-flex min-h-9 items-center rounded-md px-3 text-sm text-ink hover:bg-hover">Back to projects</Link>
          <Button variant="primary" onClick={restart}>Open again</Button>
        </div>
      </FullPageMessage>
    );
  }
  if (project && sandbox?.status === "waiting") {
    return (
      <FullPageMessage>
        <p className="flex items-center gap-2 text-ink"><Spinner />Someone else is using the server right now</p>
        <p className="max-w-sm text-ink-mute">Please wait, usually 2 to 3 minutes. {project.title} opens by itself as soon as it is your turn, so keep this page open.</p>
        <Link to="/" className="underline underline-offset-4">Back to projects</Link>
      </FullPageMessage>
    );
  }
  if (!project || sandbox?.status !== "running") {
    return (
      <FullPageMessage>
        <p className="flex items-center gap-2 text-ink"><Spinner />Starting {project?.title || "your project"}</p>
        <p className="max-w-sm text-ink-mute">Usually a few seconds. The first visit after a quiet period can take about a minute.</p>
        <Link to="/" className="underline underline-offset-4">Back to projects</Link>
      </FullPageMessage>
    );
  }
  return <Workspace key={`${sandbox.sandboxId}:${projectId}`} isGuest={session.user.isGuest} project={project} setProject={setProject} sandbox={sandbox} />;
}

const views = { chat: "Chat", preview: "Preview", split: "Split", design: "Design", code: "Code", history: "History" };

function Workspace({ isGuest, project, setProject, sandbox }) {
  const files = useFiles(sandbox);
  const isWide = useMediaQuery("(min-width: 1280px)");
  const isPhone = useMediaQuery("(max-width: 767px)");
  const [chosenView, setView] = useState("split");
  const [chatWidth, setChatWidth] = useState(360);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalHeight, setTerminalHeight] = useState(240);
  const [publishing, setPublishing] = useState(false);
  const [historyKey, setHistoryKey] = useState(0);
  const [notice, setNotice] = useState(null);
  const [installing, setInstalling] = useState(false);
  const projectId = project._id;
  const { saveAll, reload } = files;
  const frame = useRef(null);

  const sendToPreview = useCallback((message) => {
    // Colours and font names only, so any page in the frame may receive it.
    frame.current?.contentWindow?.postMessage({ source: "capstone-studio", ...message }, "*");
  }, []);

  // Extra packages are installed after the project has opened.
  const { agent } = files;
  useEffect(() => {
    let timer;
    let cancelled = false;
    const check = async () => {
      const { installing: busy } = await agent.status().catch(() => ({ installing: false }));
      if (cancelled) return;
      setInstalling(busy);
      if (busy) timer = setTimeout(check, 2500);
    };
    check();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [agent]);

  const options = isPhone ? ["chat", "preview", "design", "code", "history"] : isWide ? ["split", "preview", "design", "code", "history"] : ["preview", "design", "code", "history"];
  const view = options.includes(chosenView) ? chosenView : options[0];

  const saveVersion = useCallback(async (label, kind) => {
    try {
      const { checkpoint } = await api.saveCheckpoint(projectId, label, kind);
      setHistoryKey((value) => value + 1);
      return checkpoint._id;
    } catch (failure) {
      setNotice(`Could not save a version: ${failure.message}`);
      return null;
    }
  }, [projectId]);

  const beforeSend = useCallback(async () => {
    await saveAll();
    return saveVersion("Before AI change", "ai");
  }, [saveAll, saveVersion]);

  const onFinished = useCallback(async ({ message, changed }) => {
    if (!changed) return;
    await reload();
    await saveVersion(`AI: ${message.slice(0, 90)}`, "ai");
  }, [reload, saveVersion]);

  const chat = useChat({ projectId, sandbox, beforeSend, onFinished });

  const undo = async (checkpointId) => {
    try {
      await api.restore(projectId, checkpointId);
      await reload();
      setHistoryKey((value) => value + 1);
      return true;
    } catch (failure) {
      setNotice(failure.message);
      return false;
    }
  };

  const askAi = (message) => {
    if (hideChat) setView(isPhone ? "chat" : "preview");
    chat.send(message, { mode: "build", model: localStorage.getItem("model") || undefined });
  };
  const fix = (message) => askAi(`Fix this error in the app:\n${message.slice(0, 1500)}`);

  const onDesignApplied = async () => {
    await reload();
    await saveVersion("Design changed", "manual");
  };

  // A prompt typed on the projects page. Cleared from the history first, so a refresh does not send it again.
  const navigate = useNavigate();
  const { state } = useLocation();
  const firstPrompt = state?.prompt;
  const sentFirst = useRef(false);
  useEffect(() => {
    if (!firstPrompt || sentFirst.current) return;
    sentFirst.current = true;
    navigate(".", { replace: true, state: null });
    chat.send(firstPrompt, { mode: "build", model: localStorage.getItem("model") || undefined });
  }, [chat, firstPrompt, navigate]);

  // Warn before a refresh or closed tab loses edits.
  const hasUnsaved = files.tabs.some(files.isDirty);
  useEffect(() => {
    if (!hasUnsaved) return undefined;
    const warn = (event) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsaved]);

  // Panels stay mounted once opened, so unsaved code and design choices survive switching views.
  const [opened, setOpened] = useState(() => new Set());
  const panel = view === "split" ? "code" : view;
  if (!opened.has(panel)) setOpened(new Set([...opened, panel]));

  const showPreview = view === "preview" || view === "split" || (view === "design" && !isPhone);
  // Below 1280px the design controls and the preview need the room more than the chat does.
  const hideChat = isPhone ? view !== "chat" : view === "design" && !isWide;
  const showCode = view === "code" || view === "split";

  return (
    <div className="flex h-full flex-col">
      <header className="flex min-h-12 flex-wrap items-center gap-x-2 border-b border-line px-2 py-1.5">
        <Link to="/" aria-label="Back to projects" title="Back to projects" className="grid size-8 place-items-center rounded-md hover:bg-hover"><ArrowLeft className="size-4" /></Link>
        <h1 className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{project.title}</h1>
        <div role="tablist" aria-label="View" className="order-last flex w-full rounded-md bg-raised p-0.5 text-sm md:order-none md:w-auto">
          {options.map((id) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)} className={`flex-1 rounded px-3 py-1 ${view === id ? "bg-active text-ink" : "text-ink-mute hover:text-ink"}`}>{views[id]}</button>
          ))}
        </div>
        <div className="flex items-center gap-1 md:flex-1 md:justify-end">
          <IconButton label={terminalOpen ? "Hide terminal" : "Show terminal"} aria-pressed={terminalOpen} className={terminalOpen ? "bg-active text-ink" : ""} onClick={() => setTerminalOpen(!terminalOpen)}><TerminalSquare className="size-4" /></IconButton>
          <a href={api.downloadUrl(projectId)} aria-label="Download as zip" title="Download as zip" className="grid size-8 place-items-center rounded-md text-ink-mute hover:bg-hover hover:text-ink"><Download className="size-4" /></a>
          {isGuest && <SaveWithGoogle next={`/project/${projectId}`} className="hidden sm:inline-flex" />}
          <Button variant="primary" onClick={() => setPublishing(true)}>{project.published ? "Published" : "Publish"}</Button>
        </div>
      </header>
      {installing && <p role="status" className="flex items-center gap-2 border-b border-line px-4 py-2 text-sm"><Spinner />Installing this project’s extra packages. The preview may show an error until this is done.</p>}
      {notice && <div className="p-2"><Notice onClose={() => setNotice(null)}>{notice}</Notice></div>}

      <div className="flex min-h-0 flex-1">
        <div className={hideChat ? "hidden" : "min-w-0 shrink-0"} style={{ width: isPhone ? "100%" : chatWidth }}><ChatPanel chat={chat} onUndo={undo} /></div>
        {!isPhone && !hideChat && <Resizer axis="x" label="Resize chat" onMove={(delta) => setChatWidth((width) => Math.min(620, Math.max(280, width + delta)))} />}

        <div className={isPhone && view === "chat" ? "hidden" : "flex min-w-0 flex-1 flex-col"}>
          <div className="flex min-h-0 flex-1">
            {/* Hidden rather than removed, so the app and unsaved code keep their state. */}
            <div className={showCode ? "min-w-0 flex-1 border-r border-line" : "hidden"}>{opened.has("code") && <Panel><CodePanel files={files} /></Panel>}</div>
            <div className={view === "design" ? "min-w-0 flex-1 border-r border-line" : "hidden"}>
              {opened.has("design") && <Panel><DesignPanel agent={files.agent} visible={view === "design"} sendToPreview={sendToPreview} onApplied={onDesignApplied} onAskAi={askAi} busy={Boolean(chat.live)} /></Panel>}
            </div>
            <div className={showPreview ? "min-w-0 flex-1" : "hidden"}><Preview frame={frame} url={sandbox.previewUrl} onFix={fix} canFix={!chat.live} /></div>
            {view === "history" && <div className="min-w-0 flex-1"><Panel><HistoryPanel projectId={projectId} refreshKey={historyKey} beforeSave={saveAll} onRestored={reload} /></Panel></div>}
          </div>
          {terminalOpen && (
            <>
              <Resizer axis="y" label="Resize terminal" onMove={(delta) => setTerminalHeight((height) => Math.min(600, Math.max(120, height - delta)))} />
              <div className="shrink-0" style={{ height: terminalHeight }}><Panel><Terminal agentUrl={sandbox.agentUrl} agentToken={sandbox.agentToken} /></Panel></div>
            </>
          )}
        </div>
      </div>

      {publishing && (
        <Suspense fallback={null}><PublishDialog
          project={project}
          beforePublish={saveAll}
          onFix={fix}
          onClose={() => setPublishing(false)}
          onChange={(published) => setProject((current) => ({ ...current, published }))}
        /></Suspense>
      )}
    </div>
  );
}
