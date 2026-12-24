// Live preview: the project's own Vite, with settings that suit the workspace host. Runs as the sandbox's user.
import path from "node:path";
import { packages, root, standardPackages, vite } from "./project.js";

const standard = standardPackages("development");
const cacheDir = path.join(root, "../.vite"); // outside the project, or Tailwind would scan it for class names

const server = await vite.createServer({
  root,
  base: process.env.PREVIEW_BASE,
  cacheDir,
  logLevel: "error",
  // When a project installs something, only that package is processed and not the standard ones.
  optimizeDeps: { exclude: standard.names },
  plugins: [standard.plugin],
  server: {
    host: "127.0.0.1",
    port: Number(process.env.PORT),
    strictPort: true,
    fs: { allow: [root, packages, cacheDir, standard.folder, path.join(root, "../extra")] },
  },
});
await server.listen();
process.on("SIGTERM", () => process.exit(0));
