const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("tip", {
  settings: fn=>ipcRenderer.on("settings",fn),
  call: (...args) => ipcRenderer.invoke("call", ...args),
  updateStatus: (fn) => ipcRenderer.on("updateStatus", (_, note) => fn(note)),
  progress: (fn) => ipcRenderer.on("transfer", (_, value) => fn(value)),
  listen: (fn) => ipcRenderer.on("refresh", () => fn()),
});
