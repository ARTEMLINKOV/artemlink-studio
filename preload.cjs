const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("artemlinkDesktop", Object.freeze({
  isDesktop: true,
  appName: "ARTEMLINK STUDIO",
  chooseUploadFolder: () => ipcRenderer.invoke("artemlink:choose-upload-folder"),
  getServerSettings: () => ipcRenderer.invoke("artemlink:get-server-settings"),
  saveServerSettings: (settings) => ipcRenderer.invoke("artemlink:save-server-settings", settings),
  getServerStatus: () => ipcRenderer.invoke("artemlink:get-server-status")
}));
