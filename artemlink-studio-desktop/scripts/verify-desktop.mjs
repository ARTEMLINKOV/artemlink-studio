import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const root = process.cwd();
const require = createRequire(import.meta.url);
const { shouldBlockOwnerRequest } = require("../electron/network-guard.cjs");
const { getSafeExternalUrl } = require("../electron/external-links.cjs");

const studioCss = fs.readFileSync(path.join(root, "app", "globals.css"), "utf8");

// Parse actual CSS rule blocks (including rules nested inside @media) so a
// declaration in an unrelated selector can never satisfy a visual invariant.
function findCssBlockEnd(source, openIndex) {
  let depth = 1;
  let quote = "";
  for (let i = openIndex + 1; i < source.length; i += 1) {
    const char = source[i];
    if (quote) {
      if (char === "\\") { i += 1; continue; }
      if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === "/" && source[i + 1] === "*") {
      const commentEnd = source.indexOf("*/", i + 2);
      if (commentEnd < 0) throw new Error("Unterminated CSS comment.");
      i = commentEnd + 1;
      continue;
    }
    if (char === "{") depth += 1;
    if (char === "}" && --depth === 0) return i;
  }
  throw new Error("Unterminated CSS block.");
}

function findNextCssBrace(source, from, end = source.length) {
  let quote = "";
  let parens = 0;
  let brackets = 0;
  for (let i = from; i < end; i += 1) {
    const char = source[i];
    if (quote) {
      if (char === "\\") { i += 1; continue; }
      if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === "/" && source[i + 1] === "*") {
      const commentEnd = source.indexOf("*/", i + 2);
      if (commentEnd < 0) throw new Error("Unterminated CSS comment.");
      i = commentEnd + 1;
      continue;
    }
    if (char === "(") parens += 1;
    else if (char === ")") parens = Math.max(0, parens - 1);
    else if (char === "[") brackets += 1;
    else if (char === "]") brackets = Math.max(0, brackets - 1);
    else if (parens === 0 && brackets === 0 && char === ";") return { semicolon: i };
    else if (char === "{" && parens === 0 && brackets === 0) return { open: i };
  }
  return null;
}
function splitCssSelectors(header) {
  const selectors = [];
  let start = 0;
  let parens = 0;
  let brackets = 0;
  let quote = "";
  for (let i = 0; i < header.length; i += 1) {
    const char = header[i];
    if (quote) {
      if (char === "\\") { i += 1; continue; }
      if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === "(") parens += 1;
    else if (char === ")") parens = Math.max(0, parens - 1);
    else if (char === "[") brackets += 1;
    else if (char === "]") brackets = Math.max(0, brackets - 1);
    else if (char === "," && parens === 0 && brackets === 0) {
      selectors.push(header.slice(start, i).trim());
      start = i + 1;
    }
  }
  selectors.push(header.slice(start).trim());
  return selectors.filter(Boolean);
}

function parseCssRules(source, start = 0, end = source.length, media = []) {
  const rules = [];
  let cursor = start;
  while (cursor < end) {
    while (cursor < end && /\s/.test(source[cursor])) cursor += 1;
    if (source[cursor] === "/" && source[cursor + 1] === "*") {
      const commentEnd = source.indexOf("*/", cursor + 2);
      if (commentEnd < 0 || commentEnd >= end) throw new Error("Unterminated CSS comment.");
      cursor = commentEnd + 2;
      continue;
    }
    if (cursor >= end) break;
    const token = findNextCssBrace(source, cursor, end);
    if (!token) break;
    if (token.semicolon !== undefined) {
      cursor = token.semicolon + 1;
      continue;
    }
    const open = token.open;
    const header = source.slice(cursor, open).trim();
    const close = findCssBlockEnd(source, open);
    if (close > end) throw new Error("CSS block exceeds its parent at-rule.");
    if (/^@media\b/i.test(header)) {
      rules.push(...parseCssRules(source, open + 1, close, [...media, header]));
    } else if (!header.startsWith("@")) {
      for (const selector of splitCssSelectors(header)) {
        rules.push({ selector, body: source.slice(open + 1, close), media });
      }
    }
    cursor = close + 1;
  }
  return rules;
}

function normalizeCssValue(value) {
  return value.trim().replace(/\s+/g, " ")
    .replace(/\s*([:,;])\s*/g, "$1")
    .replace(/\s*!important\b/i, "!important");
}

function cssDeclarations(body) {
  return body.split(";").map(part => {
    const colon = part.indexOf(":");
    if (colon < 0) return null;
    return [
      part.slice(0, colon).trim().toLowerCase(),
      normalizeCssValue(part.slice(colon + 1))
    ];
  }).filter(Boolean);
}

function hasCssRule(rules, selector, property, expectedValue, mediaPattern = null) {
  const expected = normalizeCssValue(expectedValue);
  return rules.some(rule =>
    rule.selector === selector &&
    (!mediaPattern || rule.media.some(condition => mediaPattern.test(condition))) &&
    cssDeclarations(rule.body).some(([name, value]) =>
      name === property.toLowerCase() && value === expected
    )
  );
}

const parsedCssRules = parseCssRules(studioCss);
const visualInvariants = [
  [".studio-sidebar", "position", "sticky !important", /min-width:\s*761px/i],
  [".studio-sidebar", "overflow-y", "auto !important", /min-width:\s*761px/i],
  [".studio-sidebar.is-open", "display", "flex", /max-width:\s*680px/i],
  [".studio-stage>.topbar", "width", "auto !important", /min-width:\s*681px/i],
  [".hero-buttons .hero-stream-link", "animation", "al-live-shimmer 3.2s ease-in-out infinite, al-pulse 2.4s ease-out infinite"],
  [".hero-art .disc", "animation", "al-spin 1.8s linear infinite!important"],
  [".studio-stage>.hero .hero-disc-position", "width", "min(58vw, 650px) !important", /min-width:\s*761px/i],
  [".studio-stage>.topbar", "margin-left", "calc(-1 * clamp(18px, 2.4vw, 36px)) !important", /min-width:\s*681px/i],
  [".studio-stage>.hero .hero-disc-position", "width", "min(78vw, 460px) !important", /max-width:\s*760px/i]
];
for (const [selector, property, value, mediaPattern] of visualInvariants) {
  if (!hasCssRule(parsedCssRules, selector, property, value, mediaPattern)) {
    throw new Error("Visual CSS invariant is missing from its own selector block: " +
      selector + " { " + property + ": " + value + " }" +
      (mediaPattern ? " in the expected media query." : ""));
  }
}

// Guard against reintroducing a global pill rule that changes unrelated controls.
if (parsedCssRules.some(rule =>
  rule.selector === ".studio-app button" &&
  cssDeclarations(rule.body).some(([name, value]) => name === "border-radius" && value === "999px!important")
)) {
  throw new Error("A blanket pill style is overriding every button in the application.");
}

// Prove the parser does not borrow declarations from unrelated selectors or
// from a different media query (the exact false-positive this test replaces).
const parserFixture = parseCssRules(".target{color:red}@media (max-width: 600px){.other{display:flex}.target{display:block}}");
if (hasCssRule(parserFixture, ".target", "display", "flex") ||
    hasCssRule(parserFixture, ".target", "display", "block", /min-width:\s*700px/i) ||
    !hasCssRule(parserFixture, ".target", "display", "block", /max-width:\s*600px/i)) {
  throw new Error("CSS invariant parser self-test failed to isolate selectors and media queries.");
}

for (const url of [
  "https://twitch.tv/artemlink0v",
  "https://www.twitch.tv/artemlink0v",
  "https://www.youtube.com/@artemlink"
]) {
  if (!getSafeExternalUrl(url)) throw new Error(`Trusted external link was rejected: ${url}`);
}
for (const url of [
  "http://twitch.tv/artemlink0v",
  "https://twitch.tv.evil.example/artemlink0v",
  "https://user:password@twitch.tv/artemlink0v",
  "javascript:alert(1)"
]) {
  if (getSafeExternalUrl(url)) throw new Error(`Unsafe external link was allowed: ${url}`);
}

const ownerRouteCases = [
  ["/api/auth/setup", "POST"],
  ["/api/auth/me", "GET"],
  ["/api/auth/login", "POST"],
  ["/api/auth/password", "POST"],
  ["/api/admin/audit", "GET"],
  ["/api/admin/online", "GET"],
  ["/api/admin/customers", "GET"],
  ["/api/admin/password-resets", "GET"],
  ["/api/admin/password-resets", "POST"],
  ["/api/orders", "GET"],
  ["/api/orders/order-1", "PATCH"],
  ["/api/orders/order-1/payment", "PATCH"],
  ["/api/orders/order-1/contract", "PUT"],
  ["/api/orders/order-1/versions", "POST"],
  ["/api/settings/upload-destination", "GET"],
  ["/api/socials", "PUT"],
  ["/api/support", "GET"]
];
for (const [route, method] of ownerRouteCases) {
  if (!shouldBlockOwnerRequest("192.168.1.50", route, method, true)) {
    throw new Error(`LAN guard did not block remote owner route: ${method} ${route}`);
  }
  if (shouldBlockOwnerRequest("127.0.0.1", route, method, true)) {
    throw new Error(`LAN guard blocked local owner route: ${method} ${route}`);
  }
}
for (const [route, method] of [["/api/portfolio", "GET"], ["/api/customer/login", "POST"], ["/api/customer/orders", "GET"]]) {
  if (shouldBlockOwnerRequest("192.168.1.50", route, method, true)) {
    throw new Error(`LAN guard blocked a public/customer route: ${method} ${route}`);
  }
}
if (shouldBlockOwnerRequest("192.168.1.50", "/api/auth/me", "GET", false)) {
  throw new Error("LAN guard blocked a remote request while LAN mode is disabled.");
}
const resources = path.join(root, "dist", "win-unpacked", "resources");
const sourceWeb = path.join(resources, "web");
const node = path.join(resources, "node.exe");

if (!fs.existsSync(node) || !fs.existsSync(path.join(sourceWeb, "server.js"))) {
  throw new Error("Packaged Node.js runtime or standalone server is missing.");
}

// Run the smoke test from an isolated directory outside the repository.
// This prevents Node's upward module resolution from accidentally finding
// dependencies in the CI checkout and masking missing installer files.
const isolatedRoot = fs.mkdtempSync(path.join(os.tmpdir(), "artemlink-packaged-runtime-"));
const web = path.join(isolatedRoot, "web");
fs.cpSync(sourceWeb, web, { recursive: true, dereference: true });
const server = path.join(web, "server.js");
const wasm = path.join(web, "sql-wasm.wasm");
const requiredPackages = [
  "next/package.json",
  "styled-jsx/package.json",
  "client-only/package.json",
  "sql.js/package.json"
];
for (const packagePath of requiredPackages) {
  const fullPath = path.join(web, "node_modules", ...packagePath.split("/"));
  if (!fs.existsSync(fullPath)) {
    fs.rmSync(isolatedRoot, { recursive: true, force: true });
    throw new Error(`Packaged runtime dependency is missing: ${packagePath}`);
  }
}
const requiredModules = ["next", "styled-jsx", "client-only", "sql.js"];
if (!fs.existsSync(wasm)) {
  fs.rmSync(isolatedRoot, { recursive: true, force: true });
  throw new Error("Packaged sql-wasm.wasm is missing.");
}

const requireFromServer = (await import("node:module")).createRequire(server);
for (const moduleName of requiredModules) {
  requireFromServer.resolve(moduleName);
}

const port = await new Promise((resolve, reject) => {
  const listener = net.createServer();
  listener.once("error", reject);
  listener.listen(0, "127.0.0.1", () => {
    const address = listener.address();
    listener.close(() => resolve(address.port));
  });
});

const dataDir = path.join(isolatedRoot, "data");
fs.mkdirSync(dataDir, { recursive: true });
const child = spawn(node, [server], {
  cwd: web,
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe"],
  env: {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
    ARTEMLINK_LAN_MODE: "1",
    NEXT_TELEMETRY_DISABLED: "1",
    ARTEMLINK_DATA_DIR: dataDir,
    ARTEMLINK_SQL_WASM: wasm,
    YOOMONEY_NOTIFICATION_SECRET: "local-yoomoney-smoke-test-secret"
  }
});

let output = "";
let spawnError = null;
const append = chunk => { output = (output + chunk.toString()).slice(-12000); };
child.stdout.on("data", append);
child.stderr.on("data", append);
child.on("error", error => {
  spawnError = error;
  append(error.stack || error.message || String(error));
});

try {
  const deadline = Date.now() + 45000;
  let apiResponse = null;
  while (Date.now() < deadline) {
    if (spawnError) throw new Error(`Could not start packaged Node.js runtime.\\n${output}`);
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`Packaged server exited early (code ${child.exitCode}, signal ${child.signalCode}).\\n${output}`);
    }
    try {
      apiResponse = await fetch(`http://127.0.0.1:${port}/api/auth/me`, { signal: AbortSignal.timeout(2000) });
      if (apiResponse.ok) break;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  if (!apiResponse?.ok) throw new Error(`Packaged API did not become healthy within 45 seconds.\\n${output}`);

  const body = await apiResponse.json();
  if (typeof body.setupRequired !== "boolean" || typeof body.authenticated !== "boolean") {
    throw new Error(`Packaged API returned an unexpected response: ${JSON.stringify(body)}`);
  }

  const pageResponse = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(10000) });
  if (!pageResponse.ok || !(pageResponse.headers.get("content-type") || "").includes("text/html")) {
    throw new Error(`Packaged home page returned HTTP ${pageResponse.status}.`);
  }
  const csp = pageResponse.headers.get("content-security-policy") || "";
  if (!/script-src[^;]*nonce-/.test(csp)) {
    throw new Error("Packaged home page is missing the nonce-based Content-Security-Policy header.");
  }
  const html = await pageResponse.text();
  if (!html.includes("ARTEMLINK STUDIO")) {
    throw new Error("Packaged home page HTML does not contain the expected application title.");
  }

  const cssPath = html.match(/href="([^"]+\.css[^"]*)"/)?.[1];
  if (!cssPath) throw new Error("Packaged home page did not reference a CSS asset.");
  const cssResponse = await fetch(new URL(cssPath.replace(/&amp;/g, "&"), `http://127.0.0.1:${port}`), { signal: AbortSignal.timeout(10000) });
  if (!cssResponse.ok || !(cssResponse.headers.get("content-type") || "").includes("text/css")) {
    throw new Error("Packaged CSS asset could not be loaded.");
  }
  await cssResponse.arrayBuffer();
  const nonce = csp.match(/script-src[^;]*'nonce-([^']+)'/)?.[1];
  if (!nonce) throw new Error("Could not extract the script nonce from the Content-Security-Policy header.");
  const scriptTags = [...html.matchAll(/<script\b([^>]*)>/gi)].map(match => match[1]);
  const externalScripts = scriptTags
    .map(attributes => ({
      src: attributes.match(/\bsrc="([^"]+)"/i)?.[1],
      nonce: attributes.match(/\bnonce="([^"]+)"/i)?.[1]
    }))
    .filter(script => script.src);
  if (externalScripts.length === 0) throw new Error("Packaged home page did not reference external JavaScript assets.");
  for (const script of externalScripts) {
    if (script.nonce !== nonce) {
      throw new Error(`JavaScript asset is missing the active CSP nonce: ${script.src}`);
    }
    const assetUrl = new URL(script.src.replace(/&amp;/g, "&"), `http://127.0.0.1:${port}`);
    const jsResponse = await fetch(assetUrl, { signal: AbortSignal.timeout(10000) });
    if (!jsResponse.ok || !(jsResponse.headers.get("content-type") || "").includes("javascript")) {
      throw new Error(`Packaged JavaScript asset failed to load (HTTP ${jsResponse.status}): ${assetUrl.pathname}`);
    }
    const js = await jsResponse.text();
    if (!js || js.length < 100) throw new Error(`Packaged JavaScript asset is unexpectedly empty: ${assetUrl.pathname}`);
  }

  process.env.ARTEMLINK_TEST_BASE_URL = `http://127.0.0.1:${port}`;
  await import("./verify-api.mjs");

  const backupDir = path.join(dataDir, "backups");
  const backups = fs.existsSync(backupDir)
    ? fs.readdirSync(backupDir).filter(name => /^studio-.*\.sqlite$/.test(name))
    : [];
  if (backups.length === 0 || backups.length > 10) {
    throw new Error(`Rolling SQLite backup retention failed: expected 1–10 files, found ${backups.length}.`);
  }
  const backupHeader = Buffer.alloc(16);
  const backupFd = fs.openSync(path.join(backupDir, backups[0]), "r");
  try { fs.readSync(backupFd, backupHeader, 0, backupHeader.length, 0); } finally { fs.closeSync(backupFd); }
  if (backupHeader.toString("binary") !== "SQLite format 3\0") {
    throw new Error("Rolling SQLite backup is not a valid SQLite database snapshot.");
  }

  console.log("Packaged Windows runtime smoke test passed from an isolated copy: required runtime packages resolved, server started, SQL.js initialized, local API and public page responded, LAN access rules passed owner-route isolation checks, and every external JavaScript chunk loaded with the active CSP nonce.");
} finally {
  if (child.exitCode === null && child.signalCode === null && !spawnError) {
    child.kill();
    await Promise.race([
      new Promise(resolve => child.once("exit", resolve)),
      new Promise(resolve => setTimeout(resolve, 5000))
    ]);
  }
  fs.rmSync(isolatedRoot, { recursive: true, force: true });
}
