const { app, BrowserWindow, dialog, shell, Tray, Menu, nativeImage, ipcMain, session } = require("electron");
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) app.quit();

let serverProcess = null;
let gatewayServer = null;
let mainWindow = null;
let tray = null;
let stopping = false;
let isQuitting = false;
const DEFAULT_SERVER_SETTINGS = { memoryMb: 1536, cpuMode: "balanced", lanAccess: false };
let serverSettings = { ...DEFAULT_SERVER_SETTINGS };

function settingsFile() {
  return path.join(app.getPath("userData"), "server-settings.json");
}
function loadServerSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsFile(), "utf8"));
    const memoryMb = [768, 1024, 1536, 2048, 3072, 4096].includes(Number(saved.memoryMb)) ? Number(saved.memoryMb) : DEFAULT_SERVER_SETTINGS.memoryMb;
    const cpuMode = ["eco", "balanced", "performance"].includes(saved.cpuMode) ? saved.cpuMode : DEFAULT_SERVER_SETTINGS.cpuMode;
    serverSettings = { memoryMb, cpuMode, lanAccess: saved.lanAccess === true };
  } catch { serverSettings = { ...DEFAULT_SERVER_SETTINGS }; }
}
function persistServerSettings(next) {
  fs.mkdirSync(app.getPath("userData"), { recursive: true });
  const tmp = settingsFile() + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, settingsFile());
  serverSettings = next;
}
function serverStatus() {
  return { running: Boolean(serverProcess && serverProcess.exitCode === null && serverProcess.signalCode === null && gatewayServer?.listening), pid: serverProcess?.pid || null, ...serverSettings, lanAddresses: serverSettings.lanAccess ? getLanAddresses() : [] };
}

function serverLogFile() {
  return path.join(app.getPath("userData"), "logs", "server.log");
}
function writeServerLog(message) {
  try {
    const file = serverLogFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file) && fs.statSync(file).size > 2 * 1024 * 1024) {
      fs.writeFileSync(file, "[log truncated after 2 MB]\n", { encoding: "utf8", mode: 0o600 });
    }
    fs.appendFileSync(file, `[${new Date().toISOString()}] ${String(message)}\n`, { encoding: "utf8", mode: 0o600 });
  } catch (error) {
    console.error("[web] Не удалось записать журнал:", error);
  }
}
function readServerLogTail(maxChars = 7000) {
  try {
    const file = serverLogFile();
    if (!fs.existsSync(file)) return "Журнал сервера не создан.";
    const content = fs.readFileSync(file, "utf8");
    return content.length > maxChars ? content.slice(-maxChars) : content;
  } catch (error) {
    return `Не удалось прочитать журнал: ${error.message}`;
  }
}

ipcMain.handle("artemlink:choose-upload-folder", async (event) => {
  if (!isTrustedIpcSender(event)) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Выбери папку для исходников и готовых версий",
    properties: ["openDirectory", "createDirectory"]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return result.filePaths[0];
});
ipcMain.handle("artemlink:get-server-settings", (event) => isTrustedIpcSender(event) ? ({ ...serverSettings }) : null);
ipcMain.handle("artemlink:get-server-status", (event) => isTrustedIpcSender(event) ? serverStatus() : null);
ipcMain.handle("artemlink:save-server-settings", async (event, input) => {
  if (!isTrustedIpcSender(event)) return { ok: false, message: "Недоверенный источник IPC-запроса." };
  const memoryMb = Number(input?.memoryMb);
  const cpuMode = input?.cpuMode;
  const lanAccess = input?.lanAccess === true;
  if (![768, 1024, 1536, 2048, 3072, 4096].includes(memoryMb) || !["eco", "balanced", "performance"].includes(cpuMode) || (input?.lanAccess !== true && input?.lanAccess !== false)) {
    return { ok: false, message: "Недопустимые параметры сервера." };
  }
  persistServerSettings({ memoryMb, cpuMode, lanAccess });
  if (serverProcess && serverProcess.exitCode === null && serverProcess.signalCode === null) {
    await stopWebServer();
    stopping = false;
    startWebServer();
    try { await waitForServer(`http://${HOST}:${PORT}`); }
    catch (error) { return { ok: false, message: `Настройки сохранены, но сервер не запустился: ${error.message}` }; }
  }
  return { ok: true, message: "Настройки сохранены. Сервер перезапущен." };
});
const PORT = 3217;
const INTERNAL_PORT = 3218;
const HOST = "127.0.0.1";
function serverHost() { return serverSettings.lanAccess ? "0.0.0.0" : HOST; }
function getLanAddresses() { const addresses=[]; for (const entries of Object.values(os.networkInterfaces())) for (const entry of entries || []) if (entry.family === "IPv4" && !entry.internal && !entry.address.startsWith("169.254.")) addresses.push(entry.address); return [...new Set(addresses)].sort(); }
const TRUSTED_APP_ORIGIN = `http://${HOST}:${PORT}`;

function isLoopbackAddress(address) {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function isOwnerOnlyRequest(rawUrl, method) {
  let pathname = "/";
  try { pathname = new URL(rawUrl || "/", "http://localhost").pathname; } catch {}
  const verb = String(method || "GET").toUpperCase();
  return pathname.startsWith("/api/admin/") ||
    pathname === "/api/auth/setup" || pathname === "/api/auth/login" ||
    pathname === "/api/auth/logout" || pathname === "/api/auth/password" ||
    pathname === "/api/auth/me" ||
    (pathname === "/api/orders" && verb === "GET") ||
    (/^\/api\/orders\/[^/]+$/.test(pathname) && verb === "PATCH") ||
    (/^\/api\/orders\/[^/]+\/payment$/.test(pathname) && verb === "PATCH") ||
    (/^\/api\/orders\/[^/]+\/contract$/.test(pathname) && verb === "PUT") ||
    (/^\/api\/orders\/[^/]+\/versions$/.test(pathname) && verb === "POST") ||
    pathname === "/api/settings/upload-destination" ||
    (pathname === "/api/socials" && verb === "PUT") ||
    (pathname === "/api/support" && verb === "GET");
}

function startGateway() {
  return new Promise((resolve, reject) => {
    const gateway = http.createServer((request, response) => {
      const remoteIsLocal = isLoopbackAddress(request.socket.remoteAddress || "");
      if (serverSettings.lanAccess && !remoteIsLocal && isOwnerOnlyRequest(request.url, request.method)) {
        response.writeHead(403, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        response.end(JSON.stringify({ error: "Управление доступно только с компьютера, на котором запущен сервер." }));
        return;
      }

      const upstream = http.request({
        hostname: HOST,
        port: INTERNAL_PORT,
        path: request.url,
        method: request.method,
        headers: request.headers
      }, upstreamResponse => {
        response.writeHead(upstreamResponse.statusCode || 502, upstreamResponse.headers);
        upstreamResponse.pipe(response);
      });
      upstream.on("error", error => {
        if (!response.headersSent) response.writeHead(502, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        response.end(JSON.stringify({ error: "Внутренний сервер временно недоступен.", detail: error.message }));
      });
      request.on("aborted", () => upstream.destroy());
      request.pipe(upstream);
    });

    gateway.once("error", reject);
    gateway.listen(PORT, serverHost(), () => {
      gatewayServer = gateway;
      resolve();
    });
  });
}

function stopGateway() {
  if (!gatewayServer) return Promise.resolve();
  const gateway = gatewayServer;
  gatewayServer = null;
  return new Promise(resolve => {
    gateway.close(() => resolve());
    gateway.closeAllConnections?.();
  });
}
const SAFE_EXTERNAL_HOSTS = new Set([
  "instagram.com", "www.instagram.com", "tiktok.com", "www.tiktok.com",
  "youtube.com", "www.youtube.com", "youtu.be", "t.me", "telegram.me",
  "soundcloud.com", "www.soundcloud.com", "vk.com", "www.vk.com",
  "bandcamp.com", "www.bandcamp.com", "spotify.com", "open.spotify.com",
  "music.apple.com"
]);

function isTrustedIpcSender(event) {
  try {
    return event.senderFrame === event.sender.mainFrame && new URL(event.senderFrame.url).origin === TRUSTED_APP_ORIGIN;
  } catch { return false; }
}
function isLocalAppUrl(value) {
  try { return new URL(value).origin === TRUSTED_APP_ORIGIN; }
  catch { return false; }
}

function runtimePaths() {
  if (app.isPackaged) {
    return {
      node: path.join(process.resourcesPath, "node.exe"),
      server: path.join(process.resourcesPath, "web", "server.js"),
      cwd: path.join(process.resourcesPath, "web")
    };
  }
  return {
    node: process.execPath,
    server: path.join(__dirname, "..", ".next", "standalone", "server.js"),
    cwd: path.join(__dirname, "..", ".next", "standalone")
  };
}

function updateTrayMenu() {
  if (!tray) return;
  const serverIsRunning = Boolean(serverProcess && serverProcess.exitCode === null && serverProcess.signalCode === null);
  const menu = Menu.buildFromTemplate([
    {
      label: "Открыть ARTEMLINK STUDIO",
      click: () => showMainWindow()
    },
    { type: "separator" },
    {
      label: serverIsRunning ? "Сервер работает" : "Сервер остановлен",
      enabled: false
    },
    { type: "separator" },
    {
      label: "Полностью остановить сервер и выйти",
      click: () => quitApplication()
    }
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip(serverIsRunning ? "ARTEMLINK STUDIO — сервер работает" : "ARTEMLINK STUDIO — сервер остановлен");
}

function createTray() {
  if (tray) return;
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, "tray.ico")
    : path.join(__dirname, "..", "assets", "tray.ico");
  const icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) {
    console.error("Не удалось загрузить значок системного трея:", iconPath);
    return;
  }
  tray = new Tray(icon);
  tray.on("click", () => showMainWindow());
  tray.on("double-click", () => showMainWindow());
  updateTrayMenu();
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function quitApplication() {
  if (isQuitting) return;
  isQuitting = true;
  stopping = true;
  void stopGateway();
  if (serverProcess && serverProcess.exitCode === null && serverProcess.signalCode === null) {
    serverProcess.kill();
    serverProcess = null;
  }
  if (tray) {
    tray.destroy();
    tray = null;
  }
  app.quit();
}

function stopWebServer() {
  stopping = true;
  const gatewayStopped = stopGateway();
  if (!serverProcess || serverProcess.exitCode !== null || serverProcess.signalCode !== null) { serverProcess = null; return gatewayStopped; }
  const child = serverProcess;
  return gatewayStopped.then(() => new Promise(resolve => {
    child.once("exit", () => { if (serverProcess === child) serverProcess = null; updateTrayMenu(); resolve(); });
    child.kill();
    setTimeout(() => { if (serverProcess === child) { try { child.kill("SIGKILL"); } catch {} } }, 5000).unref?.();
  }));
}

function startWebServer() {
  const p = runtimePaths();
  if (!fs.existsSync(p.node) || !fs.existsSync(p.server)) {
    throw new Error("Не найдены файлы встроенного сервера. Пересоберите приложение.");
  }

  const env = {
    ...process.env,
    PORT: String(INTERNAL_PORT),
    HOSTNAME: HOST,
    ARTEMLINK_LAN_MODE: serverSettings.lanAccess ? "1" : "0",
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    NODE_OPTIONS: `--max-old-space-size=${serverSettings.memoryMb}`,
    UV_THREADPOOL_SIZE: serverSettings.cpuMode === "eco" ? "2" : serverSettings.cpuMode === "performance" ? "8" : "4",
    ARTEMLINK_DATA_DIR: path.join(app.getPath("userData"), "data"),
    ARTEMLINK_SQL_WASM: path.join(p.cwd, "sql-wasm.wasm")
  };
  if (!app.isPackaged) env.ELECTRON_RUN_AS_NODE = "1";
  fs.mkdirSync(env.ARTEMLINK_DATA_DIR, { recursive: true });

  serverProcess = spawn(p.node, [p.server], {
    cwd: p.cwd,
    env,
    windowsHide: true,
    stdio: "pipe"
  });
  try {
    const priority = serverSettings.cpuMode === "eco" ? os.constants.priority.PRIORITY_LOW : serverSettings.cpuMode === "performance" ? os.constants.priority.PRIORITY_NORMAL : os.constants.priority.PRIORITY_BELOW_NORMAL;
    if (serverProcess.pid) os.setPriority(serverProcess.pid, priority);
  } catch (error) { console.warn("Не удалось изменить приоритет сервера:", error.message); }

  try {
    const logFile = serverLogFile();
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    fs.writeFileSync(logFile, "", { encoding: "utf8", mode: 0o600 });
  } catch {}
  writeServerLog(`Запуск встроенного сервера. packaged=${app.isPackaged}; node=${p.node}; server=${p.server}; cwd=${p.cwd}; port=${PORT}; host=${serverHost()}; lanAccess=${serverSettings.lanAccess}; memoryMb=${serverSettings.memoryMb}; cpuMode=${serverSettings.cpuMode}`);

  serverProcess.stdout.on("data", data => {
    const output = data.toString();
    console.log("[web]", output);
    writeServerLog(`STDOUT: ${output.trimEnd()}`);
  });
  serverProcess.stderr.on("data", data => {
    const output = data.toString();
    console.error("[web]", output);
    writeServerLog(`STDERR: ${output.trimEnd()}`);
  });
  serverProcess.on("error", error => {
    writeServerLog(`PROCESS ERROR: ${error.stack || error.message || error}`);
    console.error("[web] Ошибка запуска:", error);
    serverProcess = null;
    updateTrayMenu();
  });
  serverProcess.on("exit", (code, signal) => {
    void stopGateway();
    writeServerLog(`Процесс сервера завершился: code=${code}; signal=${signal || "none"}`);
    serverProcess = null;
    updateTrayMenu();
    if (!stopping && !isQuitting) {
      const details = readServerLogTail();
      dialog.showErrorBox(
        "Сервер остановлен",
        `Веб-сервер завершил работу (код ${code}).\n\nПоследние сообщения журнала:\n${details}\n\nПолный журнал: ${serverLogFile()}`
      );
    }
  });
  void startGateway().catch(error => {
    writeServerLog(`GATEWAY ERROR: ${error.stack || error.message || error}`);
    if (serverProcess && serverProcess.exitCode === null && serverProcess.signalCode === null) serverProcess.kill();
  });
  updateTrayMenu();
}

function waitForServer(url, attempts = 60) {
  return new Promise((resolve, reject) => {
    let count = 0;
    const check = async () => {
      if (!serverProcess || serverProcess.exitCode !== null || serverProcess.signalCode !== null) {
        reject(new Error(`Встроенный сервер завершился до готовности сайта.\n${readServerLogTail()}`));
        return;
      }
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
        if (response.ok) {
          resolve();
          return;
        }
      } catch {}
      count += 1;
      if (count >= attempts) {
        reject(new Error(`Сайт не запустился за отведённое время.\n${readServerLogTail()}`));
      } else {
        setTimeout(check, 500);
      }
    };
    void check();
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1050,
    minHeight: 700,
    backgroundColor: "#101010",
    title: "ARTEMLINK STUDIO",
    autoHideMenuBar: true,
    icon: app.isPackaged ? path.join(process.resourcesPath, "tray.ico") : path.join(__dirname, "..", "assets", "tray.ico"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.on("close", event => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  // Persist renderer diagnostics so blank/non-interactive UI failures can be
  // diagnosed from the user's server log without opening DevTools.
  mainWindow.webContents.on("console-message", (_event, details) => {
    const level = details?.level ?? "unknown";
    const message = String(details?.message ?? "").slice(0, 2000);
    if (level === "error" || level === "warning") {
      writeServerLog(`RENDERER ${level}: ${message} (line=${details?.lineNumber ?? "?"}; source=${String(details?.sourceId ?? "").slice(0, 500)})`);
    }
  });
  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    writeServerLog(`RENDERER LOAD FAILED: code=${errorCode}; description=${errorDescription}; mainFrame=${Boolean(isMainFrame)}; url=${String(validatedURL).slice(0, 1000)}`);
  });
  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    writeServerLog(`RENDERER PROCESS GONE: reason=${details?.reason ?? "unknown"}; exitCode=${details?.exitCode ?? "unknown"}`);
  });
  mainWindow.webContents.on("did-finish-load", () => {
    writeServerLog(`RENDERER PAGE LOADED: ${mainWindow?.webContents.getURL() || "unknown"}`);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:" && !parsed.username && !parsed.password && SAFE_EXTERNAL_HOSTS.has(parsed.hostname.toLowerCase())) {
        void shell.openExternal(parsed.toString());
      }
    } catch {}
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, navigationUrl) => {
    if (!isLocalAppUrl(navigationUrl)) event.preventDefault();
  });
  mainWindow.webContents.on("will-redirect", (event, navigationUrl) => {
    if (!isLocalAppUrl(navigationUrl)) event.preventDefault();
  });

  await waitForServer(`http://${HOST}:${PORT}`);
  await mainWindow.loadURL(`http://${HOST}:${PORT}`);
}

app.on("second-instance", () => showMainWindow());

app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  try {
    loadServerSettings();
    createTray();
    startWebServer();
    await createWindow();
  } catch (error) {
    dialog.showErrorBox("ARTEMLINK STUDIO", error.message || String(error));
    quitApplication();
  }
});

app.on("before-quit", () => {
  if (!isQuitting) {
    isQuitting = true;
    stopping = true;
    void stopGateway();
    if (serverProcess && serverProcess.exitCode === null && serverProcess.signalCode === null) serverProcess.kill();
    serverProcess = null;
  }
});

app.on("window-all-closed", () => {
  // На Windows приложение остаётся в системном трее.
});

app.on("activate", () => showMainWindow());
