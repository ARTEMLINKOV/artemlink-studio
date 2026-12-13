import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const standalone = path.join(root, ".next", "standalone");
const staticSource = path.join(root, ".next", "static");
const staticTarget = path.join(standalone, ".next", "static");
const publicSource = path.join(root, "public");
const publicTarget = path.join(standalone, "public");
const nodeModulesSource = path.join(root, "node_modules");
const nodeModulesTarget = path.join(standalone, "node_modules");
const lockPath = path.join(root, "package-lock.json");

if (!fs.existsSync(path.join(standalone, "server.js"))) {
  throw new Error("Не найден .next/standalone/server.js. Сначала выполните next build.");
}
if (!fs.existsSync(lockPath)) {
  throw new Error("Не найден package-lock.json. Сначала выполните npm ci.");
}
if (!fs.existsSync(nodeModulesSource)) {
  throw new Error("Не найден node_modules. Сначала выполните npm ci.");
}

// Next.js standalone tracing can omit packages loaded through dynamic require()
// (including styled-jsx). Build the packaged runtime from the exact locked
// production dependency graph instead of trusting the trace to be complete.
const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
if (lock.lockfileVersion !== 3 || !lock.packages || typeof lock.packages !== "object") {
  throw new Error("Неподдерживаемый или повреждённый package-lock.json: ожидается lockfileVersion 3.");
}

const productionPackages = Object.entries(lock.packages)
  .filter(([relative, metadata]) =>
    relative.startsWith("node_modules/") &&
    metadata &&
    metadata.dev !== true &&
    metadata.link !== true
  )
  .map(([relative, metadata]) => ({ relative, optional: metadata.optional === true }))
  .sort((a, b) => a.relative.split("/").length - b.relative.split("/").length || a.relative.localeCompare(b.relative));

if (productionPackages.length === 0) {
  throw new Error("В package-lock.json не найдены production-зависимости.");
}

fs.rmSync(nodeModulesTarget, { recursive: true, force: true });
fs.mkdirSync(nodeModulesTarget, { recursive: true });

let copied = 0;
for (const entry of productionPackages) {
  const { relative, optional } = entry;
  const source = path.join(root, ...relative.split("/"));
  const destination = path.join(standalone, ...relative.split("/"));
  if (!fs.existsSync(path.join(source, "package.json"))) {
    // npm legitimately omits optional packages that do not apply to the
    // current OS/CPU. They must not make a Windows build fail.
    if (optional) {
      console.log(`Пропущена отсутствующая необязательная зависимость: ${relative}`);
      continue;
    }
    throw new Error(`Не найдена обязательная production-зависимость из package-lock.json: ${relative}`);
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.cpSync(source, destination, {
    recursive: true,
    dereference: true,
    verbatimSymlinks: false,
    force: true
  });
  const stat = fs.lstatSync(destination);
  if (stat.isSymbolicLink() || !fs.existsSync(path.join(destination, "package.json"))) {
    throw new Error(`Production-зависимость не скопирована как обычная папка: ${relative}`);
  }
  copied++;
}

const nextPackage = path.join(nodeModulesTarget, "next", "package.json");
const styledJsxPackage = path.join(nodeModulesTarget, "styled-jsx", "package.json");
const sqlPackage = path.join(nodeModulesTarget, "sql.js", "package.json");
for (const file of [nextPackage, styledJsxPackage, sqlPackage]) {
  if (!fs.existsSync(file)) throw new Error(`Не найдена обязательная runtime-зависимость: ${file}`);
}

fs.mkdirSync(path.dirname(staticTarget), { recursive: true });
if (fs.existsSync(staticSource)) {
  fs.cpSync(staticSource, staticTarget, { recursive: true, force: true });
}
if (fs.existsSync(publicSource)) {
  fs.cpSync(publicSource, publicTarget, { recursive: true, force: true });
}
const sqlWasm = path.join(nodeModulesSource, "sql.js", "dist", "sql-wasm.wasm");
if (!fs.existsSync(sqlWasm)) throw new Error("Не найден sql-wasm.wasm. Выполните npm ci.");
fs.copyFileSync(sqlWasm, path.join(standalone, "sql-wasm.wasm"));

console.log(`Standalone runtime подготовлен: ${copied} production-пакетов из package-lock.json, включая Next.js, styled-jsx и SQLite.`);
