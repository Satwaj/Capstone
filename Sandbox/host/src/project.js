// What the live preview and the publish build share: the project's own Vite, and the standard packages.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const root = process.cwd();
export const packages = fs.realpathSync(path.join(root, "../node_modules")); // shared by all projects, read-only
const PREPARED = process.env.PREPARED_DIR || "/opt/prepared"; // made by prepare.js

const require = createRequire(path.join(root, "package.json"));
export const vite = await import(pathToFileURL(path.join(path.dirname(require.resolve("vite/package.json")), "dist/node/index.js")));

const packageOf = (specifier) => specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/");

/**
 * The standard packages are already bundled, so Vite reads one file per package instead of
 * thousands. A project that installed its own version of one of them gets that version.
 */
export function standardPackages(mode) {
  const folder = path.join(PREPARED, mode);
  const isOwn = (specifier) => fs.existsSync(path.join(root, "node_modules", packageOf(specifier)));
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, "manifest.json"), "utf8"));
  const files = new Map(Object.entries(manifest).filter(([specifier]) => !isOwn(specifier)));
  return {
    folder,
    names: [...new Set([...files.keys()].map(packageOf))],
    plugin: {
      name: "standard-packages",
      enforce: "pre",
      resolveId: (id) => (files.has(id) ? path.join(folder, files.get(id)) : null),
    },
  };
}
