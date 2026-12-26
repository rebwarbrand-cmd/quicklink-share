import { createSha256 } from "../sha256";
import { FILE_ID_LEN, padFileId, type FileMetaMsg, type SessionHandlers, type ShareSession } from "./types";

// WebRTC transport for the internet route. Signalling is manual: each side
// copies a base64 code into the other app — no server involved.

const STUN = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
const CHUNK = 256 * 1024;
const HIGH_WATER = 8 * 1024 * 1024;
const LOW_WATER = 2 * 1024 * 1024;
const GATHER_MS = 5000;
const OPEN_MS = 20000;

interface SignalCode {
  t: "o" | "a";
  name: string;
  sdp: string;
}

function encodeSignal(obj: SignalCode): string {
  const json = JSON.stringify(obj);
  const b64 = btoa(unescape(encodeURIComponent(json)));
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeSignal(code: string): SignalCode {
  const clean = code.trim().replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = clean.length % 4 === 0 ? "" : "=".repeat(4 - (clean.length % 4));
  try {
    const obj = JSON.parse(decodeURIComponent(escape(atob(clean + pad))));
    if ((obj.t === "o" || obj.t === "a") && typeof obj.sdp === "string") return obj;
  } catch {
    /* fall through */
  }
  throw new Error("bad-code");
}

function waitIce(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(done, GATHER_MS);
    function done() {
      clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", check);
      resolve();
    }
    function check() {
      if (pc.iceGatheringState === "complete") done();
    }
    pc.addEventListener("icegatheringstatechange", check);
  });
}

function waitOpen(dc: RTCDataChannel): Promise<void> {
  if (dc.readyState === "open") return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("open-timeout")), OPEN_MS);
    dc.addEventListener("open", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

// ---------------------------------------------------------------- offerer

export interface PendingOffer {
  peerName: string;
  accept(answerCode: string, handlers: SessionHandlers): Promise<ShareSession>;
}

export async function createInvite(deviceName: string): Promise<{ code: string; pending: PendingOffer }> {
  const pc = new RTCPeerConnection({ iceServers: STUN });
  const dc = pc.createDataChannel("q", { ordered: true });
  dc.binaryType = "arraybuffer";
  await pc.setLocalDescription(await pc.createOffer());
  await waitIce(pc);
  const code = encodeSignal({ t: "o", name: deviceName, sdp: pc.localDescription?.sdp ?? "" });

  return {
    code,
    pending: {
      peerName: "",
      async accept(answerCode, handlers) {
        const answer = decodeSignal(answerCode);
        if (answer.t !== "a") throw new Error("not-an-answer");
        await pc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
        await waitOpen(dc);
        return makeSession(pc, dc, answer.name, handlers);
      },
    },
  };
}

// ---------------------------------------------------------------- joiner

export async function joinInvite(
  offerCode: string,
  deviceName: string,
  handlers: SessionHandlers,
): Promise<{ answerCode: string; peerName: string; ready: Promise<ShareSession> }> {
  const offer = decodeSignal(offerCode);
  if (offer.t !== "o") throw new Error("not-an-offer");
  const pc = new RTCPeerConnection({ iceServers: STUN });
  const dcPromise = new Promise<RTCDataChannel>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("dc-timeout")), OPEN_MS);
    pc.addEventListener("datachannel", (e) => {
      clearTimeout(timer);
      e.channel.binaryType = "arraybuffer";
      resolve(e.channel);
    });
  });
  await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
  await pc.setLocalDescription(await pc.createAnswer());
  await waitIce(pc);
  const answerCode = encodeSignal({ t: "a", name: deviceName, sdp: pc.localDescription?.sdp ?? "" });

  const ready = (async () => {
    const dc = await dcPromise;
    await waitOpen(dc);
    return makeSession(pc, dc, offer.name, handlers);
  })();
  return { answerCode, peerName: offer.name, ready };
}

// ---------------------------------------------------------------- session

type Recv = {
  meta: FileMetaMsg;
  received: number;
  parts: Uint8Array[];
  toDisk: boolean;
  path?: string | undefined;
};

function makeSession(pc: RTCPeerConnection, dc: RTCDataChannel, peerName: string, handlers: SessionHandlers): ShareSession {
  const qlink = window.qlink;
  const recv = new Map<string, Recv>();
  const pendingOff = new Map<string, (off: number) => void>();
  let closed = false;

  const sendJson = (obj: unknown) => {
    if (dc.readyState === "open") dc.send(JSON.stringify(obj));
  };

  dc.addEventListener("message", (e) => {
    if (typeof e.data === "string") {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      onControl(msg);
    } else {
      const buf = new Uint8Array(e.data as ArrayBuffer);
      if (buf.byteLength <= FILE_ID_LEN) return;
      const id = new TextDecoder().decode(buf.subarray(0, FILE_ID_LEN)).trim();
      onChunk(id, buf.subarray(FILE_ID_LEN));
    }
  });

  const fireClose = (reason: string) => {
    if (closed) return;
    closed = true;
    // Interrupted receives keep their partials so a re-send can resume.
    for (const [id] of recv) void window.qlink?.saveInterrupt(id);
    recv.clear();
    handlers.onClose(reason);
  };
  dc.addEventListener("close", () => fireClose("closed"));
  pc.addEventListener("connectionstatechange", () => {
    if (pc.connectionState === "failed" || pc.connectionState === "closed") fireClose(pc.connectionState);
  });

  function onControl(msg: Record<string, unknown>) {
    const id = String(msg["id"] ?? "");
    switch (msg["k"]) {
      case "chat":
        handlers.onChat(id, String(msg["text"] ?? ""));
        break;
      case "meta": {
        const meta: FileMetaMsg = {
          id,
          name: String(msg["name"] ?? "file"),
          size: Number(msg["size"]) || 0,
          mime: String(msg["mime"] ?? "application/octet-stream"),
        };
        if (msg["voice"]) meta.voice = true;
        if (typeof msg["dur"] === "number") meta.dur = msg["dur"];
        const entry: Recv = { meta, received: 0, parts: [], toDisk: !!qlink };
        recv.set(meta.id, entry);
        if (qlink) {
          void qlink.saveStart(meta).then((r) => {
            entry.path = r.path;
            entry.received = r.offset ?? 0;
            if (entry.received > 0) handlers.onProgress(id, "recv", entry.received, meta.size);
            sendJson({ k: "off", id, off: entry.received });
          });
        } else {
          sendJson({ k: "off", id, off: 0 });
        }
        handlers.onFileMeta(meta, false);
        break;
      }
      case "off": {
        const settle = pendingOff.get(id);
        if (settle) {
          pendingOff.delete(id);
          settle(Math.max(0, Number(msg["off"]) || 0));
        }
        break;
      }
      case "done": {
        const r = recv.get(id);
        if (!r) return;
        recv.delete(id);
        const sha = typeof msg["sha"] === "string" ? msg["sha"] : undefined;
        if (r.toDisk && qlink) {
          // saveEnd emits file-done (with the corrupt flag) through the bridge.
          void qlink.saveEnd(id, sha);
        } else {
          const blob = new Blob(r.parts as BlobPart[], { type: r.meta.mime });
          handlers.onFileDone(id, "recv", { blobUrl: URL.createObjectURL(blob), mime: r.meta.mime });
        }
        break;
      }
      case "prog":
        handlers.onProgress(id, "send", Number(msg["bytes"]) || 0, 0);
        break;
      case "cancel":
        recv.delete(id);
        if (qlink) void qlink.saveAbort(id);
        handlers.onFileError(id, "recv", "cancelled");
        break;
      case "del": {
        const r = recv.get(id);
        if (r) {
          recv.delete(id);
          if (qlink) void qlink.saveAbort(id);
        }
        if (qlink) void qlink.recvDelete(id);
        handlers.onDeleted(id);
        break;
      }
      case "act":
        handlers.onActivity(String(msg["a"] ?? ""));
        break;
      case "bye":
        fireClose("peer-left");
        break;
    }
  }

  function onChunk(id: string, chunk: Uint8Array) {
    const r = recv.get(id);
    if (!r) return;
    r.received += chunk.byteLength;
    if (r.toDisk && qlink) void qlink.saveChunk(id, chunk);
    else r.parts.push(chunk);
    handlers.onProgress(id, "recv", r.received, r.meta.size);
    if (r.received % (CHUNK * 16) < chunk.byteLength) sendJson({ k: "prog", id, bytes: r.received });
  }

  async function sendFile(id: string, file: File, opts?: { voice?: boolean; dur?: number; name?: string }) {
    const meta: FileMetaMsg = {
      id,
      name: opts?.name || file.name,
      size: file.size,
      mime: file.type || "application/octet-stream",
    };
    if (opts?.voice) meta.voice = true;
    if (opts?.dur) meta.dur = opts.dur;
    sendJson({ k: "meta", ...meta });
    handlers.onFileMeta(meta, true);

    // Peer replies {k:"off"} with its resume offset (older peers: fallback).
    const off = await new Promise<number>((resolve) => {
      const t = setTimeout(() => {
        if (pendingOff.delete(id)) resolve(0);
      }, 1500);
      pendingOff.set(id, (o) => {
        clearTimeout(t);
        pendingOff.delete(id);
        resolve(o);
      });
    });

    const encoder = new TextEncoder();
    const header = encoder.encode(padFileId(id));
    const hash = createSha256();
    let sent = 0;
    try {
      while (sent < off) {
        // Fold the already-acked prefix into the hash so it covers the file.
        const buf = await file.slice(sent, Math.min(off, sent + CHUNK)).arrayBuffer();
        hash.update(new Uint8Array(buf));
        sent += buf.byteLength;
      }
      sent = off;
      if (off > 0) handlers.onProgress(id, "send", off, file.size);
      while (sent < file.size) {
        if (closed || dc.readyState !== "open") throw new Error("closed");
        if (dc.bufferedAmount > HIGH_WATER) {
          await new Promise<void>((resolve) => {
            dc.bufferedAmountLowThreshold = LOW_WATER;
            dc.addEventListener("bufferedamountlow", () => resolve(), { once: true });
          });
          continue;
        }
        const buf = await file.slice(sent, sent + CHUNK).arrayBuffer();
        const bytes = new Uint8Array(buf);
        hash.update(bytes);
        const payload = new Uint8Array(FILE_ID_LEN + buf.byteLength);
        payload.set(header, 0);
        payload.set(bytes, FILE_ID_LEN);
        dc.send(payload);
        sent += buf.byteLength;
        handlers.onProgress(id, "send", sent, file.size);
      }
      sendJson({ k: "done", id, sha: hash.hex() });
      handlers.onFileDone(id, "send", {});
    } catch (err) {
      sendJson({ k: "cancel", id });
      handlers.onFileError(id, "send", err instanceof Error ? err.message : "send-failed");
    }
  }

  return {
    kind: "web",
    peerName,
    sendText: (id, text) => sendJson({ k: "chat", id, text }),
    sendFile: (id, file, opts) => void sendFile(id, file, opts),
    cancel: (id) => sendJson({ k: "cancel", id }),
    del: (id) => sendJson({ k: "del", id }),
    act: (a) => sendJson({ k: "act", a }),
    close() {
      sendJson({ k: "bye" });
      try {
        dc.close();
        pc.close();
      } catch {
        /* already closed */
      }
      fireClose("user");
    },
  };
}
