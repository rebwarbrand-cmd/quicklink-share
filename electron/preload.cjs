"use strict";

const { contextBridge, ipcRenderer, webUtils } = require("electron");

// Surface exposed to the page as window.qlink. LAN transfer state and file IO
// live in the main process; the renderer only sees events and RPC results.
contextBridge.exposeInMainWorld("qlink", {
  getInfo: () => ipcRenderer.invoke("qlink:get-info"),
  listPeers: () => ipcRenderer.invoke("qlink:list-peers"),

  pair: (opts) => ipcRenderer.invoke("qlink:pair", opts),
  disconnect: () => ipcRenderer.invoke("qlink:disconnect"),
  sendChat: (msg) => ipcRenderer.invoke("qlink:send-chat", msg),
  sendFiles: (files) => ipcRenderer.invoke("qlink:send-files", files),
  cancelFile: (id) => ipcRenderer.invoke("qlink:cancel", { id }),

  // Absolute path for a File obtained from <input> or drag-drop.
  filePathFor: (file) => webUtils.getPathForFile(file),
  fileDataUrl: (opts) => ipcRenderer.invoke("qlink:file-data-url", opts),
  showInFolder: (p) => ipcRenderer.invoke("qlink:show-in-folder", { path: p }),

  // WebRTC receive path: renderer streams incoming chunks here for disk write.
  saveStart: (meta) => ipcRenderer.invoke("qlink:save-start", meta),
  saveChunk: (id, data) => ipcRenderer.invoke("qlink:save-chunk", { id, data }),
  saveEnd: (id) => ipcRenderer.invoke("qlink:save-end", { id }),
  saveAbort: (id) => ipcRenderer.invoke("qlink:save-abort", { id }),

  onEvent: (cb) => {
    const listener = (_e, payload) => cb(payload);
    ipcRenderer.on("qlink:event", listener);
    return () => ipcRenderer.off("qlink:event", listener);
  },
});
