import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const standalone = path.join(root, ".next", "standalone");
const staticSource = path.join(root, ".next", "static");
const staticTarget = path.join(standalone, ".next", "static");
const publicSource = path.join(root, "public");
const publicTarget = path.join(standalone, "public");

if (!fs.existsSync(path.join(standalone, "server.js"))) {
  throw new Error("Не найден .next/standalone/server.js. Сначала выполните next build.");
}
fs.mkdirSync(path.dirname(staticTarget), { recursive: true });
if (fs.existsSync(staticSource)) fs.cpSync(staticSource, staticTarget, { recursive: true });
if (fs.existsSync(publicSource)) fs.cpSync(publicSource, publicTarget, { recursive: true });
const sqlWasm = path.join(root, "node_modules", "sql.js", "dist", "sql-wasm.wasm");
if (!fs.existsSync(sqlWasm)) throw new Error("Не найден sql-wasm.wasm. Выполните npm install.");
fs.copyFileSync(sqlWasm, path.join(standalone, "sql-wasm.wasm"));
console.log("Standalone-сборка и SQLite WASM подготовлены для Electron.");
