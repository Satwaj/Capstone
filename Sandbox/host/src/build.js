// Publish build, started by the agent. Same result as `vite build`, with much less memory.
import { root, standardPackages, vite } from "./project.js";

try {
  await vite.build({
    root,
    base: "./",
    logLevel: "warn",
    plugins: [standardPackages("production").plugin],
    build: { outDir: "dist", emptyOutDir: true, sourcemap: false, reportCompressedSize: false },
  });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
