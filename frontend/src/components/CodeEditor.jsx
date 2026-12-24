import { useEffect, useRef } from "react";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { indentWithTab } from "@codemirror/commands";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { keymap } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { EditorView, basicSetup } from "codemirror";

const theme = EditorView.theme(
  {
    "&": { backgroundColor: "#0a0a0a", color: "#e5e5e5" },
    ".cm-gutters": { backgroundColor: "#0a0a0a", color: "#7a7a7a", border: "none" },
    ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "#ffffff0a" },
    ".cm-cursor": { borderLeftColor: "#f5f5f5" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { backgroundColor: "#3f3f46 !important" },
    ".cm-panels": { backgroundColor: "#111111", color: "#e5e5e5" },
    ".cm-tooltip": { backgroundColor: "#1a1a1a", border: "1px solid #4a4a4a" },
  },
  { dark: true },
);
const colours = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier], color: "#fbbf24" },
  { tag: [tags.string, tags.special(tags.string)], color: "#86efac" },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: "#fdba74" },
  { tag: [tags.comment, tags.meta], color: "#8a8a8a", fontStyle: "italic" },
  { tag: [tags.tagName, tags.typeName, tags.className], color: "#7dd3fc" },
  { tag: [tags.attributeName, tags.propertyName], color: "#d4d4d8" },
  { tag: [tags.function(tags.variableName), tags.heading], color: "#fef3c7" },
]);

function languageFor(path) {
  if (/\.(jsx?|tsx?|mjs)$/.test(path)) return javascript({ jsx: true, typescript: /\.tsx?$/.test(path) });
  if (path.endsWith(".css")) return css();
  if (/\.(html|svg)$/.test(path)) return html();
  if (path.endsWith(".json")) return json();
  if (path.endsWith(".md")) return markdown();
  return [];
}

/** Mounted once per file version: give it a new `key` when the file changes on disk. */
export default function CodeEditor({ path, initialValue, onChange, onSave }) {
  const container = useRef(null);
  const handlers = useRef({ onChange, onSave });
  useEffect(() => { handlers.current = { onChange, onSave }; });

  useEffect(() => {
    const view = new EditorView({
      doc: initialValue,
      parent: container.current,
      extensions: [
        keymap.of([{ key: "Mod-s", preventDefault: true, run: () => { handlers.current.onSave(); return true; } }, indentWithTab]),
        basicSetup,
        theme,
        syntaxHighlighting(colours),
        languageFor(path),
        EditorView.contentAttributes.of({ "aria-label": `Code editor, ${path}` }),
        EditorView.updateListener.of((update) => { if (update.docChanged) handlers.current.onChange(update.state.doc.toString()); }),
      ],
    });
    return () => view.destroy();
    // The editor owns its text after mounting. Later drafts come from the editor itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  return <div ref={container} className="h-full overflow-hidden" />;
}
