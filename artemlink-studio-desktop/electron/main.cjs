const { app, BrowserWindow, dialog, shell, Tray, Menu, nativeImage, ipcMain } = require("electron");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) app.quit();

let serverProcess = null;
let mainWindow = null;
let tray = null;
let stopping = false;
let isQuitting = false;

ipcMain.handle("artemlink:choose-upload-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Выбери папку для исходников и готовых версий",
    properties: ["openDirectory", "createDirectory"]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return result.filePaths[0];
});
const PORT = 3217;
const HOST = "127.0.0.1";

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
  const serverIsRunning = Boolean(serverProcess && !serverProcess.killed);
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
  if (serverProcess && !serverProcess.killed) {
    serverProcess.kill();
    serverProcess = null;
  }
  if (tray) {
    tray.destroy();
    tray = null;
  }
  app.quit();
}

function startWebServer() {
  const p = runtimePaths();
  if (!fs.existsSync(p.node) || !fs.existsSync(p.server)) {
    throw new Error("Не найдены файлы встроенного сервера. Пересоберите приложение.");
  }

  const env = {
    ...process.env,
    PORT: String(PORT),
    HOSTNAME: HOST,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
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

  serverProcess.stdout.on("data", data => console.log("[web]", data.toString()));
  serverProcess.stderr.on("data", data => console.error("[web]", data.toString()));
  serverProcess.on("error", error => {
    console.error("[web] Ошибка запуска:", error);
    serverProcess = null;
    updateTrayMenu();
  });
  serverProcess.on("exit", code => {
    serverProcess = null;
    updateTrayMenu();
    if (!stopping && !isQuitting) {
      dialog.showErrorBox("Сервер остановлен", `Веб-сервер завершил работу (код ${code}). Перезапустите приложение.`);
    }
  });
  updateTrayMenu();
}

function waitForServer(url, attempts = 60) {
  return new Promise((resolve, reject) => {
    let count = 0;
    const check = () => {
      fetch(url).then(() => resolve()).catch(() => {
        count += 1;
        if (count >= attempts) reject(new Error("Сайт не запустился за отведённое время."));
        else setTimeout(check, 500);
      });
    };
    check();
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

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });

  await waitForServer(`http://${HOST}:${PORT}`);
  await mainWindow.loadURL(`http://${HOST}:${PORT}`);
}

app.on("second-instance", () => showMainWindow());

app.whenReady().then(async () => {
  try {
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
    if (serverProcess && !serverProcess.killed) serverProcess.kill();
    serverProcess = null;
  }
});

app.on("window-all-closed", () => {
  // На Windows приложение остаётся в системном трее.
});

app.on("activate", () => showMainWindow());
