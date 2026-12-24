import { agentRequest } from "@capstone/shared";

const STARTER = "Your app is running"; // the heading of the untouched blank project
const BUDGET = 9000; // characters, roughly 2,500 tokens
const HIDDEN = /^(package-lock\.json|\.gitignore|eslint\.config\.js|public\/|src\/effects\/index)/;

export const NEW_SITE = `This is a new, empty project. In a single write_files call create:
1. src/theme.css: start with "@theme static {" and set all nine tokens: --color-page, --color-surface, --color-ink, --color-muted, --color-line, --color-accent, --color-on-accent (6-digit hex), --font-display, --font-body (each a quoted Google Fonts family, then a fallback). Choose them for this subject.
2. index.html: a complete page with a real <title>, <div id="root"></div>, <script type="module" src="/src/main.jsx"></script>, and in the head <link id="theme-fonts" rel="stylesheet" href="https://fonts.googleapis.com/css2?family=First+Font:wght@400;600&family=Second+Font:wght@400;600&display=swap" /> for the two fonts you chose.
3. src/App.jsx: the whole site, with every section the user asked for, a full-width layout inside max-w-6xl containers, generous spacing, and clear hierarchy.
Mark invented facts such as an address as placeholders in your reply.`;

/** Files worth sending up front: those the user names, then the usual entry points. */
export function rankFiles(files, message) {
  const text = message.toLowerCase();
  const score = (path) => {
    const name = path.split("/").pop().toLowerCase();
    const stem = name.replace(/\.\w+$/, "");
    if (text.includes(name)) return 3;
    if (stem.length > 3 && path.startsWith("src/components/") && text.includes(stem)) return 2;
    if (path === "src/App.jsx") return 2;
    if (path === "src/index.css") return 1;
    return 0;
  };
  return files.filter((path) => score(path) > 0).sort((a, b) => score(b) - score(a)).slice(0, 5);
}

/**
 * Sends the file list and likely files with the question. This saves the two model calls
 * (list, then read) that nearly every request used to begin with.
 */
export async function projectContext(sandboxId, message, signal) {
  const files = (await agentRequest(sandboxId, "/list-files", { signal })).files.filter((path) => !HIDDEN.test(path));
  const wanted = rankFiles(files, message);
  let contents = [];
  if (wanted.length) {
    ({ files: contents } = await agentRequest(sandboxId, `/read-files?files=${encodeURIComponent(wanted.join(","))}`, { signal }));
  }

  // Editing the placeholder page leaves pieces of it behind, so for a new site it is not even shown.
  if (contents.some((file) => file.path === "src/App.jsx" && file.content?.includes(STARTER))) {
    return `Files: ${files.slice(0, 120).join(", ")}\n\n${NEW_SITE}`;
  }

  let left = BUDGET;
  const included = [];
  for (const file of contents) {
    if (!file.content || file.content.length > left) continue;
    left -= file.content.length;
    included.push(`<file path="${file.path}">\n${file.content}\n</file>`);
  }
  return `Files: ${files.slice(0, 120).join(", ")}\n\n${included.join("\n")}`;
}
