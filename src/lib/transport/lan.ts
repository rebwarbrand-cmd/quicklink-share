import type { SessionHandlers, ShareSession } from "./types";

// LAN transport: the Electron main process owns the TCP socket, discovery and
// file streaming. The hook routes main's IPC events to the shared handlers, so
// this object only carries the send side and close().
export function createLanSession(peerName: string, handlers: SessionHandlers): ShareSession {
  const qlink = window.qlink;
  if (!qlink) throw new Error("qlink bridge unavailable");

  return {
    kind: "lan",
    peerName,
    sendText(id, text) {
      void qlink.sendChat({ id, text });
    },
    sendFile(id, file, opts) {
      const path = opts?.path || qlink.filePathFor(file);
      if (!path) {
        handlers.onFileError(id, "send", "no-path");
        return;
      }
      void qlink.sendFiles([
        { id, name: opts?.name || file.name, size: file.size, mime: file.type || "application/octet-stream", ...opts, path },
      ]);
    },
    cancel(id) {
      void qlink.cancelFile(id);
    },
    del(id) {
      void qlink.sendDel(id);
    },
    act(a) {
      void qlink.sendAct(a);
    },
    close() {
      void qlink.disconnect();
    },
  };
}
