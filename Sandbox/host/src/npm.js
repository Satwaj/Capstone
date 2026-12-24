/**
 * `npm` inside a sandbox. The standard packages (React, Vite, Tailwind and so on) are shared by
 * every project and sit one folder up, where Node also looks. So installing something only has
 * to fetch what is missing, instead of giving each project its own 250 MB copy.
 * Every command other than install and uninstall goes to the real npm unchanged.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const REAL_NPM = "/usr/local/lib/node_modules/npm/bin/npm-cli.js";
const INSTALL = new Set(["install", "i", "add", "ci"]);
const REMOVE = new Set(["uninstall", "remove", "rm", "un", "r"]);

/** "react@^19" -> ["react", "^19"], "@scope/name" -> ["@scope/name", ""] */
export function splitSpec(spec) {
  const at = spec.indexOf("@", 1);
  return at === -1 ? [spec, ""] : [spec.slice(0, at), spec.slice(at + 1)];
}

/** Dependencies in package.json that the shared packages do not already provide. */
export function missingPackages(manifest, sharedVersion, satisfies) {
  return Object.entries({ ...manifest.dependencies, ...manifest.devDependencies }).filter(([name, range]) => {
    const version = sharedVersion(name);
    return !version || !satisfies(version, range);
  });
}

function main(args) {
  const npm = (list, options = {}) => spawnSync(process.execPath, [REAL_NPM, ...list], { stdio: "inherit", ...options }).status ?? 1;
  // Installs take turns across sandboxes. After two minutes this one goes ahead anyway.
  const install = (list, options) => {
    const lean = [process.execPath, "--max-semi-space-size=2", "--max-old-space-size=128", REAL_NPM, ...list];
    const run = () => spawnSync("flock", ["-E", "75", "-w", "120", process.env.HEAVY_LOCK, ...lean], { stdio: "inherit", ...options }).status ?? 1;
    const status = process.env.HEAVY_LOCK ? run() : 75;
    return status === 75 ? npm(list, options) : status;
  };
  const [command = "", ...rest] = args;
  const flags = rest.filter((arg) => arg.startsWith("-"));
  const names = rest.filter((arg) => !arg.startsWith("-"));
  const shared = path.resolve("../node_modules");
  const isOurs = (INSTALL.has(command) || REMOVE.has(command)) && fs.existsSync("package.json") && fs.existsSync(shared);
  if (!isOurs || flags.some((flag) => ["-g", "--global"].includes(flag) || flag.startsWith("--prefix"))) return npm(args);

  const { satisfies } = createRequire(REAL_NPM)("semver");
  const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
  const sharedVersion = (name) => readJson(path.join(shared, name, "package.json"))?.version;
  const manifest = readJson("package.json");
  if (!manifest) { console.error("package.json is not valid JSON"); return 1; }

  // Extra packages are installed from their own small manifest, then linked into the project.
  const store = path.resolve("../extra");
  const storeFile = path.join(store, "package.json");
  fs.mkdirSync(path.join(store, "node_modules"), { recursive: true });
  const extra = readJson(storeFile) || { name: "extra", private: true, dependencies: {} };
  const group = flags.some((flag) => ["-D", "--save-dev"].includes(flag)) ? "devDependencies" : "dependencies";

  if (REMOVE.has(command)) {
    for (const name of names) {
      delete manifest.dependencies?.[name];
      delete manifest.devDependencies?.[name];
      delete extra.dependencies[name];
    }
  } else if (names.length) {
    for (const spec of names) {
      const [name, wanted] = splitSpec(spec);
      const version = sharedVersion(name);
      if (version && (!wanted || wanted === "latest" || satisfies(version, wanted))) {
        manifest[group] = { ...manifest[group], [name]: manifest[group]?.[name] || `^${version}` };
        console.log(`${name}@${version} is already available`);
      } else {
        extra.dependencies[name] = wanted || "latest";
      }
    }
  } else {
    extra.dependencies = Object.fromEntries(missingPackages(manifest, sharedVersion, satisfies));
  }

  fs.writeFileSync(storeFile, JSON.stringify(extra, null, 2));
  const wanted = Object.keys(extra.dependencies);
  const isInstalled = (name) => {
    const version = readJson(path.join(store, "node_modules", name, "package.json"))?.version;
    return version && !names.length && satisfies(version, extra.dependencies[name]);
  };
  if (REMOVE.has(command) || !wanted.every(isInstalled)) {
    // Peer packages such as React come from the shared set, so npm must not fetch a second copy.
    const status = install(["install", "--prefer-offline", "--legacy-peer-deps", "--no-audit", "--no-fund", "--no-package-lock"], { cwd: store });
    if (status !== 0) return status;
  }

  const target = path.resolve("node_modules");
  if (!fs.lstatSync(target, { throwIfNoEntry: false })) fs.symlinkSync(path.join(store, "node_modules"), target);
  for (const spec of INSTALL.has(command) ? names : []) {
    const [name, range] = splitSpec(spec);
    const installed = readJson(path.join(store, "node_modules", name, "package.json"))?.version;
    if (!installed) continue;
    extra.dependencies[name] = range && range !== "latest" ? range : `^${installed}`;
    manifest[group] = { ...manifest[group], [name]: extra.dependencies[name] };
  }
  fs.writeFileSync(storeFile, JSON.stringify(extra, null, 2));
  if (names.length) fs.writeFileSync("package.json", `${JSON.stringify(manifest, null, 2)}\n`);
  if (!wanted.length) console.log("Everything this project needs is already installed");
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) process.exit(main(process.argv.slice(2)));
