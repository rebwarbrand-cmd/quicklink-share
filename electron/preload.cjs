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
  sendDel: (id) => ipcRenderer.invoke("qlink:send-del", { id }),
  sendAct: (a) => ipcRenderer.invoke("qlink:send-act", { a }),
  recvDelete: (id) => ipcRenderer.invoke("qlink:recv-delete", { id }),

  // Absolute path for a File obtained from <input> or drag-drop.
  filePathFor: (file) => webUtils.getPathForFile(file),
  fileDataUrl: (opts) => ipcRenderer.invoke("qlink:file-data-url", opts),
  showInFolder: (p) => ipcRenderer.invoke("qlink:show-in-folder", { path: p }),
  openPath: (p) => ipcRenderer.invoke("qlink:open-path", { path: p }),
  // Native drag-out of a file that exists on disk (drop onto Explorer etc).
  startDrag: (p) => ipcRenderer.send("qlink:start-drag", { path: p }),
  writeFile: (opts) => ipcRenderer.invoke("qlink:write-file", opts),

  // Storage (المخزون): local listing of the QuickLink downloads folder.
  listStorage: () => ipcRenderer.invoke("qlink:list-storage"),
  deleteStorage: (name) => ipcRenderer.invoke("qlink:delete-storage", { name }),
  openStorage: () => ipcRenderer.invoke("qlink:open-storage"),

  // In-app auto update (electron-updater → GitHub releases).
  checkUpdates: () => ipcRenderer.invoke("qlink:check-updates"),
  installUpdate: () => ipcRenderer.invoke("qlink:install-update"),

  // WebRTC receive path: renderer streams incoming chunks here for disk write.
  saveStart: (meta) => ipcRenderer.invoke("qlink:save-start", meta),
  saveChunk: (id, data) => ipcRenderer.invoke("qlink:save-chunk", { id, data }),
  saveEnd: (id, sha) => ipcRenderer.invoke("qlink:save-end", { id, sha }),
  saveAbort: (id) => ipcRenderer.invoke("qlink:save-abort", { id }),
  saveInterrupt: (id) => ipcRenderer.invoke("qlink:save-interrupt", { id }),

  // Chat history persistence (userData/chat-history.json).
  loadHistory: () => ipcRenderer.invoke("qlink:history-load"),
  saveHistory: (json) => ipcRenderer.invoke("qlink:history-save", { json }),

  onEvent: (cb) => {
    const listener = (_e, payload) => cb(payload);
    ipcRenderer.on("qlink:event", listener);
    return () => ipcRenderer.off("qlink:event", listener);
  },
});
