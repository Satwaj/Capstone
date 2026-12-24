import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Connects the preview to the Capstone editor: reports runtime errors, and lets the
// Design Studio try colours and fonts without saving. Not part of the published site.
const editorBridge = {
  name: "editor-bridge",
  apply: "serve",
  transformIndexHtml: () => [
    {
      tag: "script",
      injectTo: "head-prepend",
      children: `
        (() => {
          if (window.parent === window) return;
          const send = (message) => window.parent.postMessage({ source: "capstone-preview", type: "error", message: String(message).slice(0, 2000) }, "*");
          window.addEventListener("error", (e) => e.message && send(e.message + (e.error?.stack ? "\\n" + e.error.stack : "")));
          window.addEventListener("unhandledrejection", (e) => send(e.reason?.stack || e.reason));
          window.addEventListener("message", (e) => {
            if (e.source !== window.parent || e.data?.source !== "capstone-studio") return;
            const root = document.documentElement;
            for (const [name, value] of Object.entries(e.data.vars || {})) {
              if (!/^--(color|font)-[a-z-]+$/.test(name)) continue;
              if (value === null) root.style.removeProperty(name); else root.style.setProperty(name, value);
            }
            const fonts = document.getElementById("theme-fonts");
            if (fonts && String(e.data.fontsUrl || "").startsWith("https://fonts.googleapis.com/")) fonts.href = e.data.fontsUrl;
            for (const { family, data } of e.data.fontFiles || []) {
              if (data instanceof ArrayBuffer) new FontFace(JSON.stringify(String(family)), data).load().then((face) => document.fonts.add(face), () => {});
            }
          });
        })();`,
    },
  ],
};

export default defineConfig({
  plugins: [react(), tailwindcss(), editorBridge],
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
  },
});
