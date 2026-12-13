import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const standalone = path.join(root, ".next", "standalone");
const staticSource = path.join(root, ".next", "static");
const staticTarget = path.join(standalone, ".next", "static");
const publicSource = path.join(root, "public");
const publicTarget = path.join(standalone, "public");
const nextSource = path.join(root, "node_modules", "next");
const nextTarget = path.join(standalone, "node_modules", "next");

if (!fs.existsSync(path.join(standalone, "server.js"))) {
  throw new Error("Не найден .next/standalone/server.js. Сначала выполните next build.");
}
fs.mkdirSync(path.dirname(staticTarget), { recursive: true });
// Windows standalone output may expose node_modules entries through junctions.
// Junctions can point back into the build workspace and are not portable in an installer.
// Replace any traced entry with a real, dereferenced copy from the locked installation.
if (!fs.existsSync(path.join(nextSource, "package.json"))) {
  throw new Error("Не найден установленный пакет next в node_modules. Выполните npm ci.");
}
fs.rmSync(nextTarget, { recursive: true, force: true });
fs.mkdirSync(path.dirname(nextTarget), { recursive: true });
fs.cpSync(nextSource, nextTarget, { recursive: true, dereference: true, verbatimSymlinks: false });
const nextStat = fs.lstatSync(nextTarget);
const nextRealPath = fs.realpathSync(nextTarget);
const relativeNextPath = path.relative(standalone, nextRealPath);
if (nextStat.isSymbolicLink() || !fs.existsSync(path.join(nextTarget, "package.json")) ||
    relativeNextPath.startsWith("..") || path.isAbsolute(relativeNextPath)) {
  throw new Error("Next.js runtime не скопирован как самостоятельная папка внутрь standalone-сборки.");
}
if (fs.existsSync(staticSource)) fs.cpSync(staticSource, staticTarget, { recursive: true });
if (fs.existsSync(publicSource)) fs.cpSync(publicSource, publicTarget, { recursive: true });
const sqlWasm = path.join(root, "node_modules", "sql.js", "dist", "sql-wasm.wasm");
if (!fs.existsSync(sqlWasm)) throw new Error("Не найден sql-wasm.wasm. Выполните npm install.");
fs.copyFileSync(sqlWasm, path.join(standalone, "sql-wasm.wasm"));
console.log("Standalone-сборка, Next.js runtime и SQLite WASM подготовлены для Electron.");
