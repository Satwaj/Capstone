// Runs once while the image is built. Turns the standard packages into browser-ready modules, so
// that no sandbox ever spends memory on them: doing it with Vite needs up to 700 MB, and it would
// be repeated each time somebody installs a package.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

process.env.NODE_ENV = "development";
const TEMPLATE = process.env.TEMPLATE_DIR || "/opt/template";
const OUT = process.env.PREPARED_DIR || "/opt/prepared";
const SPECIFIERS = [
  "react", "react/jsx-runtime", "react/jsx-dev-runtime", "react-dom", "react-dom/client",
  "react-router-dom", "lucide-react", "recharts", "lenis",
  "gsap", "gsap/ScrollTrigger", "gsap/SplitText", "gsap/Flip", "gsap/Observer", "gsap/ScrollToPlugin", "gsap/TextPlugin", "gsap/MotionPathPlugin",
];

const require = createRequire(path.join(TEMPLATE, "package.json"));
const { rolldown } = await import(pathToFileURL(createRequire(require.resolve("vite/package.json")).resolve("rolldown")));
const fileName = (specifier) => specifier.replace(/[^\w-]/g, "_");

async function bundle(entries, mode, dir) {
  const build = await rolldown({
    cwd: TEMPLATE,
    input: Object.fromEntries(Object.keys(entries).map((specifier) => [fileName(specifier), `entry:${specifier}`])),
    platform: "browser",
    transform: { define: { "process.env.NODE_ENV": JSON.stringify(mode) } },
    logLevel: "silent",
    plugins: [{
      name: "entries",
      resolveId: (id) => (id.startsWith("entry:") ? `\0${id}` : null),
      load: (id) => (id.startsWith("\0entry:") ? entries[id.slice(7)] : null),
    }],
  });
  // Production files stay readable, because the publish build still removes unused parts from them.
  const options = { dir, format: "esm", minify: mode === "development", entryFileNames: "[name].js", chunkFileNames: "chunk-[hash].js" };
  const { output } = await (dir ? build.write(options) : build.generate(options));
  await build.close();
  return output;
}

const reexportAll = (specifier) => `export * from "${specifier}";`;
const reexportDefault = (specifier) => `export { default } from "${specifier}";`;

/** What a bundler sees when it looks at a package's exports. Empty if the code does not build. */
async function exportsOf(specifier, code) {
  const output = await bundle({ [specifier]: code }, "development").catch(() => []);
  return output.find((chunk) => chunk.isEntry)?.exports ?? [];
}

const entries = {};
for (const specifier of SPECIFIERS) {
  if ((await exportsOf(specifier, reexportAll(specifier))).length > 0) {
    const hasDefault = (await exportsOf(specifier, reexportDefault(specifier))).includes("default");
    entries[specifier] = reexportAll(specifier) + (hasDefault ? reexportDefault(specifier) : "");
    continue;
  }
  // Older CommonJS packages, React among them, do not list their exports. Loading them does.
  const names = Object.keys(require(specifier)).filter((name) => /^[A-Za-z_$][\w$]*$/.test(name) && !["default", "__esModule"].includes(name));
  entries[specifier] = `import * as all from "${specifier}"; const m = all.default ?? all; export default m;
${names.map((name) => `const _${name} = m.${name}; export { _${name} as ${name} };`).join("\n")}`;
}

fs.rmSync(OUT, { recursive: true, force: true });
const manifest = JSON.stringify(Object.fromEntries(SPECIFIERS.map((name) => [name, `${fileName(name)}.js`])), null, 1);
for (const mode of ["development", "production"]) {
  const dir = path.join(OUT, mode);
  const output = await bundle(entries, mode, dir);
  fs.writeFileSync(path.join(dir, "manifest.json"), manifest);
  if (mode === "production") continue; // only read by the publish build, never sent to a browser
  for (const { fileName: file } of output) fs.writeFileSync(path.join(dir, `${file}.gz`), gzipSync(fs.readFileSync(path.join(dir, file)), { level: 9 }));
  for (const chunk of output.filter((item) => item.isEntry)) console.log(`${chunk.name}: ${chunk.exports.length} exports`);
}
