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
// Next standalone tracing can omit the Next.js runtime package even though server.js requires it.
// Bundle the exact locked package into the standalone runtime before Electron packaging.
if (!fs.existsSync(path.join(nextTarget, "package.json"))) {
  if (!fs.existsSync(path.join(nextSource, "package.json"))) {
    throw new Error("Не найден установленный пакет next в node_modules. Выполните npm ci.");
  }
  fs.mkdirSync(path.dirname(nextTarget), { recursive: true });
  fs.cpSync(nextSource, nextTarget, { recursive: true, dereference: true });
}
if (!fs.existsSync(path.join(nextTarget, "package.json"))) {
  throw new Error("Пакет next не попал во встроенную standalone-сборку.");
}
if (fs.existsSync(staticSource)) fs.cpSync(staticSource, staticTarget, { recursive: true });
if (fs.existsSync(publicSource)) fs.cpSync(publicSource, publicTarget, { recursive: true });
const sqlWasm = path.join(root, "node_modules", "sql.js", "dist", "sql-wasm.wasm");
if (!fs.existsSync(sqlWasm)) throw new Error("Не найден sql-wasm.wasm. Выполните npm install.");
fs.copyFileSync(sqlWasm, path.join(standalone, "sql-wasm.wasm"));
console.log("Standalone-сборка, Next.js runtime и SQLite WASM подготовлены для Electron.");
