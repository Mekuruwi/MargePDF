const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("margeDesktop", {
  isDesktop: true,
  getVersion: () => ipcRenderer.invoke("app:get-version"),
  checkForUpdates: () => ipcRenderer.invoke("app:check-update"),
  openExternal: (url) => ipcRenderer.invoke("app:open-external", url),
});
