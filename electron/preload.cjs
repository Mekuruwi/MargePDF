const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("margeDesktop", {
  isDesktop: true,
  getVersion: () => ipcRenderer.invoke("app:get-version"),
  checkForUpdates: () => ipcRenderer.invoke("app:check-update"),
  openExternal: (url) => ipcRenderer.invoke("app:open-external", url),
  readPresets: () => ipcRenderer.invoke("app:read-presets"),
  writePresets: (presets) => ipcRenderer.invoke("app:write-presets", presets),
  readTheme: () => ipcRenderer.invoke("app:read-theme"),
  writeTheme: (theme) => ipcRenderer.invoke("app:write-theme", theme),
});
