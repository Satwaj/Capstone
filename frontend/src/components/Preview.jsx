import { useEffect, useState } from "react";
import { ExternalLink, Monitor, RefreshCw, Smartphone, Tablet, X } from "lucide-react";
import { Button, IconButton } from "./ui.jsx";

const sizes = [
  { id: "full", label: "Full width", width: "100%", icon: Monitor },
  { id: "tablet", label: "Tablet width", width: 768, icon: Tablet },
  { id: "phone", label: "Phone width", width: 375, icon: Smartphone },
];

export default function Preview({ url, frame, onFix, canFix }) {
  const [size, setSize] = useState(sizes[0]);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState(null);

  useEffect(() => {
    const receive = (event) => {
      if (event.source !== frame.current?.contentWindow || event.data?.source !== "capstone-preview") return;
      if (event.data.type === "error") setError(String(event.data.message));
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [frame]);

  const refresh = () => { setError(null); setReload((value) => value + 1); };

  return (
    <section aria-label="Preview" className="flex h-full flex-col">
      <div className="flex min-h-9 items-center gap-1 border-b border-line px-1.5">
        {sizes.map((item) => (
          <IconButton key={item.id} label={item.label} aria-pressed={size.id === item.id} className={size.id === item.id ? "bg-active text-ink" : ""} onClick={() => setSize(item)}>
            <item.icon className="size-4" />
          </IconButton>
        ))}
        <span className="flex-1" />
        <IconButton label="Reload preview" onClick={refresh}><RefreshCw className="size-4" /></IconButton>
        <a href={url} target="_blank" rel="noreferrer" aria-label="Open preview in a new tab" title="Open preview in a new tab" className="grid size-8 place-items-center rounded-md text-ink-mute hover:bg-hover hover:text-ink"><ExternalLink className="size-4" /></a>
      </div>
      <div className="flex min-h-0 flex-1 justify-center bg-raised">
        <iframe
          key={reload}
          ref={frame}
          src={url}
          title="Your app"
          style={{ width: size.width }}
          className="h-full max-w-full border-0 bg-white"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads"
        />
      </div>
      {error && (
        <div role="alert" className="flex items-start gap-3 border-t border-bad/50 bg-panel p-3 text-sm">
          <div className="min-w-0 flex-1">
            <p className="font-medium text-ink">Your app has an error</p>
            <p className="mt-0.5 line-clamp-2 font-mono text-xs break-words">{error.split("\n")[0]}</p>
          </div>
          {canFix && <Button onClick={() => { onFix(error); setError(null); }}>Fix with AI</Button>}
          <IconButton label="Dismiss error" onClick={() => setError(null)}><X className="size-4" /></IconButton>
        </div>
      )}
    </section>
  );
}
