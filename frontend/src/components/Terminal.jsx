import { useEffect, useRef } from "react";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal as XTerm } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { io } from "socket.io-client";

export default function Terminal({ agentUrl, agentToken }) {
  const container = useRef(null);

  useEffect(() => {
    const term = new XTerm({
      theme: { background: "#0a0a0a", foreground: "#e5e5e5", green: "#4ade80", red: "#f87171", yellow: "#fbbf24" },
      fontFamily: '"JetBrains Mono", "Cascadia Code", monospace',
      fontSize: 13,
      cursorBlink: true,
      scrollback: 5000,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    term.open(container.current);

    // The agent can live under a path (Render) or on its own subdomain (Kubernetes).
    const url = new URL(agentUrl);
    const socket = io(url.origin, {
      path: `${url.pathname.replace(/\/$/, "")}/socket.io`,
      auth: { token: agentToken },
      transports: ["websocket"],
    });
    const resize = () => {
      if (!container.current?.clientHeight) return;
      fit.fit();
      socket.emit("terminal-resize", { cols: term.cols, rows: term.rows });
    };
    socket.on("connect", resize);
    socket.on("terminal-output", (data) => term.write(data));
    socket.on("disconnect", () => term.write("\r\n[disconnected, trying again]\r\n"));
    term.onData((data) => socket.emit("terminal-input", data));

    const observer = new ResizeObserver(resize);
    observer.observe(container.current);
    return () => { observer.disconnect(); socket.close(); term.dispose(); };
  }, [agentUrl, agentToken]);

  return <div ref={container} className="h-full overflow-hidden bg-base" />;
}
