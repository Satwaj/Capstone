// Starts the project's own Vite with settings that suit the workspace host. Run as the sandbox's user.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PREPARED = [
  "react", "react-dom/client", "react/jsx-dev-runtime", "react-router-dom", "lucide-react", "recharts",
  "gsap", "gsap/ScrollTrigger", "gsap/SplitText", "lenis",
];
const root = process.cwd();
const packages = fs.realpathSync(path.join(root, "../node_modules")); // shared by all projects, read-only
const cacheDir = path.join(root, "../.vite"); // outside the project, or Tailwind would scan it for class names
const require = createRequire(path.join(root, "package.json"));
const vite = await import(pathToFileURL(path.join(path.dirname(require.resolve("vite/package.json")), "dist/node/index.js")));

/*
 * The image contains these packages already prepared for the browser (see warm.js), because doing it
 * here takes a minute on a small instance. Vite reuses them only if the settings are the same as when
 * they were made, and it counts the project's folder as a setting. Every sandbox has its own folder,
 * so the folder is left out of that comparison. If Vite ever changes how it compares, it just
 * prepares the packages again: slower, but still correct.
 */
const { stringify } = JSON;
JSON.stringify = (value, ...rest) =>
  stringify(value && value.optimizeDepsPluginNames && value.root ? { ...value, root: "project" } : value, ...rest);

const server = await vite.createServer({
  root,
  base: process.env.PREVIEW_BASE,
  cacheDir,
  logLevel: "error",
  // Prepared while the sandbox is on standby, so using icons or charts for the first time is instant.
  optimizeDeps: { include: PREPARED.filter((name) => fs.existsSync(path.join(packages, name.split("/")[0]))) },
  server: {
    host: "127.0.0.1",
    port: Number(process.env.PORT),
    strictPort: true,
    fs: { allow: [root, packages, cacheDir] },
  },
});
await server.listen();
process.on("SIGTERM", () => process.exit(0));
