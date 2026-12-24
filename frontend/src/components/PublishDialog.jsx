import { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { api } from "../lib/api.js";
import { timeAgo } from "../lib/format.js";
import { Button, Dialog, Notice } from "./ui.jsx";

export default function PublishDialog({ project, beforePublish, onChange, onClose, onFix }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const { published } = project;

  const run = async (name, task) => {
    setBusy(name);
    setError(null);
    try { await task(); } catch (failure) { setError(failure.message); }
    setBusy(null);
  };
  const publish = () => run("publish", async () => {
    await beforePublish();
    onChange((await api.publish(project._id)).published);
  });

  return (
    <Dialog title={published ? "Your site is live" : "Publish your site"} onClose={onClose}>
      {published ? (
        <>
          <div className="flex items-center gap-2 rounded-md border border-line-strong bg-base px-3 py-2">
            <a href={published.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-mono text-xs text-ink underline underline-offset-4">{published.url}</a>
            <button type="button" aria-label="Copy link" onClick={async () => { await navigator.clipboard.writeText(published.url); setCopied(true); }}>{copied ? <Check className="size-4 text-ok" /> : <Copy className="size-4" />}</button>
            <a href={published.url} target="_blank" rel="noreferrer" aria-label="Open site"><ExternalLink className="size-4" /></a>
          </div>
          <p className="mt-3 text-sm">Published {timeAgo(published.at)}. Later edits stay private until you update it.</p>
        </>
      ) : (
        <p className="text-sm">We build your app and give you a public link. Anyone with the link can open it, so check that it contains nothing private.</p>
      )}
      {error && <div className="mt-4 max-h-60 overflow-y-auto"><Notice>{error}</Notice></div>}
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        {error?.startsWith("Build failed") && <Button onClick={() => { onFix(error); onClose(); }}>Fix with AI</Button>}
        {published && <Button variant="quiet" busy={busy === "unpublish"} disabled={Boolean(busy)} onClick={() => run("unpublish", async () => { await api.unpublish(project._id); onChange(null); })}>Take offline</Button>}
        <Button variant="primary" busy={busy === "publish"} disabled={Boolean(busy)} onClick={publish}>{busy === "publish" ? "Building" : published ? "Update site" : "Publish"}</Button>
      </div>
    </Dialog>
  );
}
