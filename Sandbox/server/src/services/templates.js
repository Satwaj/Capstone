import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../templates", import.meta.url));

/** Starters are only the files that differ from the base React + Vite + Tailwind project. */
export const templates = [
  { id: "react", name: "Blank React app", description: "React, Vite and Tailwind CSS with one page." },
  { id: "landing", name: "Landing page", description: "Product page with pricing and questions." },
  { id: "dashboard", name: "Dashboard", description: "Figures, a chart and a sortable table." },
  { id: "kanban", name: "Task board", description: "Three columns, saved in the browser." },
];

export const isTemplate = (id) => templates.some((template) => template.id === id);

export async function templateFiles(id) {
  if (!isTemplate(id)) return [];
  const dir = path.join(root, id);
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  return Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const full = path.join(entry.parentPath, entry.name);
        return {
          path: path.relative(dir, full).split(path.sep).join("/"),
          encoding: "utf8",
          content: await fs.readFile(full, "utf8"),
        };
      }),
  );
}
