const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("artemlinkDesktop", Object.freeze({
  isDesktop: true,
  appName: "ARTEMLINK STUDIO",
  chooseUploadFolder: () => ipcRenderer.invoke("artemlink:choose-upload-folder")
}));
