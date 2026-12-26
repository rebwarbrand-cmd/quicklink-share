"use strict";

const { app, BrowserWindow, ipcMain, nativeImage, Notification, shell } = require("electron");
const { once } = require("node:events");
const net = require("node:net");
const dgram = require("node:dgram");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const http = require("node:http");

const { pairProof, encodeJson, encodeFileChunk, createFrameParser, createLineParser } = require("./protocol.cjs");

// ---------------------------------------------------------------- constants

const UDP_PORT = 47823;
const BEACON_MS = 1500;
const PEER_TTL_MS = 6000;
const HANDSHAKE_MS = 8000;
const CHUNK = 512 * 1024;
const PROGRESS_MS = 120;
const MAX_PREVIEW_BYTES = 24 * 1024 * 1024;

// ---------------------------------------------------------------- state

let win = null;
let identity = null; // { id, name, code }
let tcpPort = 0;
let downloadsDir = "";
let autoUpdater = null;

const peers = new Map(); // id -> { id, name, code, host, port, seen }
let session = null; // { socket, peer:{id,name}, recv:Map, awaitDone:Map }
const webSaves = new Map(); // id -> { path, stream, received, size, mime, hash, prefixHash }
const recvDone = new Map(); // transfer id -> saved path (completed receives, for remote delete)
const partialPaths = new Map(); // interrupted receive name -> partial file path (resume)
const pendingOff = new Map(); // transfer id -> resolve(offset) — sender waits before streaming
const trusted = new Map(); // peer id -> { name, code, host, port } — remembered devices
const autoAttempts = new Map(); // peer id -> last auto-dial ts
let dialing = false;
let userClosedAt = 0;

function emit(payload) {
  if (win && !win.isDestroyed()) win.webContents.send("qlink:event", payload);
}

function emitSession(state, extra = {}) {
  emit({ type: "session", state, ...extra });
}

// OS notification when a chat/file arrives while the window isn't focused.
function notifyPeer(title, body) {
  if (!win || win.isDestroyed() || win.isFocused()) return;
  try {
    new Notification({ title, body: String(body ?? "").slice(0, 200) }).show();
    win.flashFrame(true);
  } catch {
    /* notifications unavailable */
  }
}

// ---------------------------------------------------------------- identity

function loadIdentity() {
  const file = path.join(app.getPath("userData"), "identity.json");
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    if (saved && saved.id && saved.code) return saved;
  } catch {
    /* first run */
  }
  const fresh = {
    id: crypto.randomBytes(8).toString("hex"),
    name: os.hostname(),
    code: String(crypto.randomInt(0, 1_000_000)).padStart(6, "0"),
  };
  try {
    fs.writeFileSync(file, JSON.stringify(fresh));
  } catch {
    /* identity stays ephemeral this run */
  }
  return fresh;
}

// ---------------------------------------------------------------- trusted devices

const trustedFile = () => path.join(app.getPath("userData"), "trusted-peers.json");

function loadTrusted() {
  try {
    const raw = JSON.parse(fs.readFileSync(trustedFile(), "utf8"));
    for (const [id, t] of Object.entries(raw)) {
      if (t && typeof t.code === "string" && typeof t.host === "string" && typeof t.port === "number") {
        trusted.set(id, { name: String(t.name ?? id), code: t.code, host: t.host, port: t.port });
      }
    }
  } catch {
    /* no remembered devices yet */
  }
}

let trustedTimer = null;
function saveTrusted() {
  clearTimeout(trustedTimer);
  trustedTimer = setTimeout(() => {
    try {
      fs.writeFileSync(trustedFile(), JSON.stringify(Object.fromEntries(trusted)));
    } catch {
      /* persistence best-effort */
    }
  }, 400);
}

// ---------------------------------------------------------------- discovery

function startDiscovery() {
  const udp = dgram.createSocket({ type: "udp4", reuseAddr: true });
  udp.on("error", () => {});
  udp.on("message", (raw, rinfo) => {
    let b = null;
    try {
      b = JSON.parse(raw.toString("utf8"));
    } catch {
      return;
    }
    if (!b || b.app !== "qlink" || b.id === identity.id || typeof b.port !== "number") return;
    const prev = peers.get(b.id);
    peers.set(b.id, { id: b.id, name: b.name, code: b.code, host: rinfo.address, port: b.port, seen: Date.now() });
    if (!prev || prev.host !== rinfo.address || prev.port !== b.port || prev.name !== b.name) emitPeers();
    // Fresh discovery details for a connected peer → keep its trusted entry current.
    if (session && session.peer.id === b.id) {
      const t = trusted.get(b.id);
      if (!t || t.host !== rinfo.address || t.port !== b.port || t.code !== b.code) {
        trusted.set(b.id, { name: b.name, code: b.code, host: rinfo.address, port: b.port });
        saveTrusted();
      }
    }
    // Auto-reconnect to remembered devices (throttled, not after a manual bye).
    const t = trusted.get(b.id);
    if (t && !t.code) trusted.delete(b.id);
    const lastTry = autoAttempts.get(b.id) ?? 0;
    if (t && t.code && t.port && !session && !dialing && Date.now() - lastTry > 15000 && Date.now() - userClosedAt > 30000) {
      autoAttempts.set(b.id, Date.now());
      dialing = true;
      emit({ type: "auto-pair", name: t.name });
      void connectTo(rinfo.address, b.port, t.code).finally(() => {
        dialing = false;
      });
    }
  });
  udp.bind(UDP_PORT, () => {
    udp.setBroadcast(true);
    const beacon = () => {
      const msg = Buffer.from(
        JSON.stringify({ app: "qlink", v: 1, id: identity.id, name: identity.name, code: identity.code, port: tcpPort }),
      );
      udp.send(msg, UDP_PORT, "255.255.255.255", () => {});
    };
    beacon();
    setInterval(beacon, BEACON_MS);
    setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [id, p] of peers) {
        if (now - p.seen > PEER_TTL_MS) {
          peers.delete(id);
          changed = true;
        }
      }
      if (changed) emitPeers();
    }, 2000);
  });
}

function emitPeers() {
  emit({
    type: "peers",
    peers: [...peers.values()].map(({ id, name, code, host, port }) => ({ id, name, code, host, port })),
  });
}

// ---------------------------------------------------------------- session

function attachSession(socket, peer) {
  if (session) endSession("replaced");
  const s = { socket, peer, recv: new Map(), awaitDone: new Map(), dead: false };
  session = s;

  socket.setNoDelay(true);
  emitSession("connected", { peer });

  const parser = createFrameParser((frame) => {
    if (frame.kind === "json") onControl(s, frame.msg);
    else if (frame.kind === "file") onFileChunk(s, frame.id, frame.chunk);
    else if (frame.kind === "error") endSession("protocol-error");
  });
  socket.on("data", (d) => {
    if (session === s) parser.push(d);
  });
  const drop = (reason) => {
    if (session === s) endSession(reason);
  };
  socket.on("close", () => drop("closed"));
  socket.on("error", () => drop("error"));
}

function endSession(reason) {
  const s = session;
  if (!s) return;
  session = null;
  s.dead = true;
  try {
    s.socket.destroy();
  } catch {
    /* already gone */
  }
  for (const [id, r] of s.recv) {
    try {
      r.stream.destroy();
    } catch {
      /* noop */
    }
    // Keep the partial file — a re-send of the same name resumes at its size.
    partialPaths.set(r.name, r.path);
    emit({ type: "file-error", id, dir: "recv", error: "disconnected" });
  }
  for (const [id, r] of s.awaitDone) {
    partialPaths.set(r.name, r.path);
    emit({ type: "file-error", id, dir: "recv", error: "disconnected" });
  }
  s.recv.clear();
  s.awaitDone.clear();
  recvDone.clear();
  emitSession("idle", { reason });
}

function sendControl(obj) {
  if (session && !session.dead) session.socket.write(encodeJson(obj));
}

function onControl(s, msg) {
  switch (msg.k) {
    case "chat":
      emit({ type: "chat", id: msg.id, text: msg.text, ts: Date.now() });
      notifyPeer(`رسالة من ${s.peer.name}`, msg.text);
      break;
    case "meta": {
      const name = String(msg.name ?? "file");
      const size = Number(msg.size) || 0;
      // Resume: if an interrupted receive of this name still sits on disk and
      // is shorter than the offer, append where it left off.
      let target = null;
      let off = 0;
      const prevPath = partialPaths.get(name);
      if (prevPath) {
        try {
          const st = fs.statSync(prevPath);
          if (st.size > 0 && st.size < size) {
            off = st.size;
            target = prevPath;
          }
        } catch {
          /* vanished */
        }
        if (!target) partialPaths.delete(name);
      }
      if (!target) target = receiveTarget(name);
      try {
        fs.mkdirSync(path.dirname(target), { recursive: true });
      } catch {
        /* subdir may already exist */
      }
      const stream = off > 0 ? fs.createWriteStream(target, { flags: "r+", start: off }) : fs.createWriteStream(target);
      const r = {
        stream,
        path: target,
        name,
        size,
        mime: msg.mime,
        received: off,
        last: 0,
        hash: crypto.createHash("sha256"),
        // Chained hashing keeps byte order: resumed prefix first, then chunks.
        hchain: null,
        doneTimer: null,
      };
      if (off > 0) {
        r.hchain = (async () => {
          const pre = fs.createReadStream(target, { start: 0, end: off - 1, highWaterMark: CHUNK });
          for await (const c of pre) r.hash.update(c);
        })().catch(() => {});
      }
      stream.on("error", () => {
        s.recv.delete(msg.id);
        emit({ type: "file-error", id: msg.id, dir: "recv", error: "write-failed" });
      });
      s.recv.set(msg.id, r);
      sendControl({ k: "off", id: msg.id, off });
      emit({ type: "file-meta", id: msg.id, name: msg.name, size: msg.size, mime: msg.mime, voice: !!msg.voice, dur: msg.dur });
      if (off > 0) emit({ type: "file-progress", id: msg.id, dir: "recv", bytes: off, size });
      break;
    }
    case "off": {
      const settle = pendingOff.get(msg.id);
      if (settle) {
        pendingOff.delete(msg.id);
        settle(Math.max(0, Number(msg.off) || 0));
      }
      break;
    }
    case "prog":
      emit({ type: "file-progress", id: msg.id, dir: "send", bytes: msg.bytes });
      break;
    case "done":
      if (s.awaitDone.has(msg.id)) void finalizeRecv(s, msg.id, typeof msg.sha === "string" ? msg.sha : null);
      else emit({ type: "file-progress", id: msg.id, dir: "send", done: true });
      break;
    case "cancel": {
      const r = s.recv.get(msg.id) ?? s.awaitDone.get(msg.id);
      if (r) {
        s.recv.delete(msg.id);
        s.awaitDone.delete(msg.id);
        partialPaths.delete(r.name);
        r.stream.destroy();
        fs.unlink(r.path, () => {});
        emit({ type: "file-error", id: msg.id, dir: "recv", error: "cancelled" });
      }
      break;
    }
    case "del": {
      const r = s.recv.get(msg.id) ?? s.awaitDone.get(msg.id);
      if (r) {
        s.recv.delete(msg.id);
        s.awaitDone.delete(msg.id);
        partialPaths.delete(r.name);
        r.stream.destroy();
        fs.unlink(r.path, () => {});
      }
      const donePath = recvDone.get(msg.id);
      if (donePath) {
        recvDone.delete(msg.id);
        fs.unlink(donePath, () => {});
      }
      emit({ type: "deleted", id: msg.id });
      break;
    }
    case "act":
      emit({ type: "peer-act", a: String(msg.a ?? "") });
      break;
    case "bye":
      endSession("peer-left");
      break;
    case "ping":
      break;
  }
}

function onFileChunk(s, id, chunk) {
  const r = s.recv.get(id);
  if (!r) return;
  r.received += chunk.length;
  r.hchain = (r.hchain ?? Promise.resolve()).then(() => r.hash.update(chunk));
  r.stream.write(chunk);
  const now = Date.now();
  if (now - r.last > PROGRESS_MS) {
    r.last = now;
    emit({ type: "file-progress", id, dir: "recv", bytes: r.received, size: r.size });
    sendControl({ k: "prog", id, bytes: r.received });
  }
  if (r.received >= r.size) {
    s.recv.delete(id);
    s.awaitDone.set(id, r);
    r.stream.end(() => {
      emit({ type: "file-progress", id, dir: "recv", bytes: r.size, size: r.size });
      sendControl({ k: "prog", id, bytes: r.size });
    });
    // Done control carries the sender's sha — finalize on it; fall back if lost.
    r.doneTimer = setTimeout(() => void finalizeRecv(s, id, null), 4000);
  }
}

async function finalizeRecv(s, id, sha) {
  const r = s.awaitDone.get(id);
  if (!r) return;
  s.awaitDone.delete(id);
  clearTimeout(r.doneTimer);
  let corrupt = false;
  if (sha) {
    try {
      if (r.hchain) await r.hchain;
      corrupt = r.hash.digest("hex") !== sha;
    } catch {
      corrupt = true;
    }
  }
  recvDone.set(id, r.path);
  partialPaths.delete(r.name);
  emit({ type: "file-done", id, dir: "recv", path: r.path, mime: r.mime, corrupt });
  notifyPeer("اكتمل الاستلام", r.name);
}

function receiveTarget(name) {
  // Folder sends carry "dir/sub/file" — sanitize each segment and preserve it.
  const segs = String(name)
    .split(/[/\\]+/)
    .map((s) => s.replace(/[<>:"|?*\x00-\x1f]/g, "_").trim())
    .filter((s) => s && s !== "." && s !== "..");
  const clean = segs.pop() || "file";
  const dir = path.join(downloadsDir, ...segs);
  const ext = path.extname(clean);
  const stem = clean.slice(0, clean.length - ext.length);
  for (let i = 0; ; i++) {
    const candidate = path.join(dir, i === 0 ? clean : `${stem} (${i + 1})${ext}`);
    if (
      !fs.existsSync(candidate) &&
      ![...(session?.recv.values() ?? []), ...(session?.awaitDone.values() ?? []), ...webSaves.values()].some(
        (r) => r.path === candidate,
      )
    ) {
      return candidate;
    }
  }
}

// ---------------------------------------------------------------- sending

async function sendFile(spec) {
  const s = session;
  if (!s || s.dead) throw new Error("no-session");
  const { id, path: filePath, name, size, mime, voice, dur } = spec;
  sendControl({ k: "meta", id, name, size, mime, voice: !!voice, dur });
  emit({ type: "file-meta", id, name, size, mime, voice: !!voice, dur, echo: true });

  // The receiver replies with {k:"off"} — the byte offset to resume from.
  // Older peers never send it, so a short wait falls back to a fresh send.
  const off = await new Promise((resolve) => {
    const t = setTimeout(() => {
      if (pendingOff.delete(id)) resolve(0);
    }, 1500);
    pendingOff.set(id, (o) => {
      clearTimeout(t);
      pendingOff.delete(id);
      resolve(o);
    });
  });

  const hash = crypto.createHash("sha256");
  try {
    if (off > 0) {
      // Hash must cover the whole file — fold in the already-acked prefix.
      const pre = fs.createReadStream(filePath, { start: 0, end: off - 1, highWaterMark: CHUNK });
      for await (const c of pre) hash.update(c);
      emit({ type: "file-progress", id, dir: "send", bytes: off, size });
    }

    let sent = off;
    let last = 0;
    const stream = fs.createReadStream(filePath, { start: off, highWaterMark: CHUNK });
    for await (const chunk of stream) {
      if (session !== s || s.dead) throw new Error("disconnected");
      if (!s.socket.write(encodeFileChunk(id, chunk))) await once(s.socket, "drain");
      hash.update(chunk);
      sent += chunk.length;
      const now = Date.now();
      if (now - last > PROGRESS_MS) {
        last = now;
        emit({ type: "file-progress", id, dir: "send", bytes: sent, size });
      }
    }
    sendControl({ k: "done", id, sha: hash.digest("hex") });
    emit({ type: "file-progress", id, dir: "send", bytes: size, size });
    emit({ type: "file-done", id, dir: "send" });
  } catch (err) {
    sendControl({ k: "cancel", id });
    emit({ type: "file-error", id, dir: "send", error: String(err && err.message ? err.message : err) });
  }
}

// ---------------------------------------------------------------- connect

function connectTo(host, port, code) {
  return new Promise((resolve) => {
    if (session) return resolve({ ok: false, error: "busy" });
    emitSession("connecting");
    const socket = net.connect({ host, port });
    const nonce = crypto.randomBytes(16).toString("hex");
    const timer = setTimeout(() => {
      socket.destroy();
      emitSession("idle", { reason: "timeout" });
      resolve({ ok: false, error: "timeout" });
    }, HANDSHAKE_MS);

    const lines = createLineParser((hello, rest) => {
      clearTimeout(timer);
      if (!hello || hello.t !== "welcome") {
        socket.destroy();
        const reason = hello && hello.t === "reject" ? hello.reason || "rejected" : "bad-handshake";
        emitSession("idle", { reason });
        resolve({ ok: false, error: reason });
        return;
      }
      socket.setNoDelay(true);
      attachSession(socket, { id: hello.id, name: hello.name });
      trusted.set(hello.id, { name: hello.name, code, host, port });
      saveTrusted();
      if (rest && rest.length) {
        // feed leftover bytes to the frame parser via a synthetic data event
        socket.emit("data", rest);
      }
      resolve({ ok: true });
    });

    socket.on("data", (d) => lines.push(d));
    socket.on("error", () => {
      clearTimeout(timer);
      emitSession("idle", { reason: "unreachable" });
      resolve({ ok: false, error: "unreachable" });
    });
    socket.on("connect", () => {
      socket.write(
        JSON.stringify({ t: "hello", v: 1, id: identity.id, name: identity.name, nonce, proof: pairProof(code, nonce) }) + "\n",
      );
    });
  });
}

function startTcpServer() {
  const server = net.createServer((socket) => {
    if (session) {
      socket.write(JSON.stringify({ t: "reject", reason: "busy" }) + "\n");
      socket.end();
      return;
    }
    emitSession("connecting", { incoming: true });
    const timer = setTimeout(() => socket.destroy(), HANDSHAKE_MS);
    const lines = createLineParser((hello, rest) => {
      clearTimeout(timer);
      const ok =
        hello && hello.t === "hello" && typeof hello.nonce === "string" && hello.proof === pairProof(identity.code, hello.nonce);
      if (!ok || !hello.name) {
        socket.write(JSON.stringify({ t: "reject", reason: ok ? "bad-hello" : "wrong-code" }) + "\n");
        socket.end();
        emitSession("idle", { reason: "rejected" });
        return;
      }
      socket.write(JSON.stringify({ t: "welcome", v: 1, id: identity.id, name: hello.name }) + "\n");
      socket.setNoDelay(true);
      attachSession(socket, { id: hello.id, name: hello.name });
      const disc = peers.get(hello.id);
      trusted.set(hello.id, {
        name: hello.name,
        code: disc?.code ?? trusted.get(hello.id)?.code ?? "",
        host: disc?.host ?? socket.remoteAddress ?? "",
        port: disc?.port ?? 0,
      });
      saveTrusted();
      if (rest && rest.length) socket.emit("data", rest);
    });
    socket.on("data", (d) => {
      if (!session) lines.push(d);
    });
    socket.on("error", () => {});
  });
  server.listen(0, "0.0.0.0", () => {
    tcpPort = server.address().port;
  });
}

// ---------------------------------------------------------------- web saves
// Chunks arriving from the renderer's WebRTC transport are persisted here so
// both transports land files in the same folder with the same event stream.

async function saveStart({ id, name, size, mime, voice, dur }) {
  let target = null;
  let off = 0;
  const prevPath = partialPaths.get(String(name));
  if (prevPath) {
    try {
      const st = fs.statSync(prevPath);
      if (st.size > 0 && st.size < size) {
        off = st.size;
        target = prevPath;
      }
    } catch {
      /* vanished */
    }
    if (!target) partialPaths.delete(String(name));
  }
  if (!target) target = receiveTarget(name);
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
  } catch {
    /* exists */
  }
  const stream = off > 0 ? fs.createWriteStream(target, { flags: "r+", start: off }) : fs.createWriteStream(target);
  const r = {
    path: target,
    stream,
    received: off,
    size,
    mime,
    name: String(name),
    last: 0,
    hash: crypto.createHash("sha256"),
    hchain: null,
  };
  if (off > 0) {
    r.hchain = (async () => {
      const pre = fs.createReadStream(target, { start: 0, end: off - 1, highWaterMark: CHUNK });
      for await (const c of pre) r.hash.update(c);
    })().catch(() => {});
  }
  webSaves.set(id, r);
  emit({ type: "file-meta", id, name, size, mime, voice: !!voice, dur });
  if (off > 0) emit({ type: "file-progress", id, dir: "recv", bytes: off, size });
  return { ok: true, path: target, offset: off };
}

async function saveChunk({ id, data }) {
  const r = webSaves.get(id);
  if (!r) return { ok: false };
  const buf = Buffer.from(data);
  r.received += buf.length;
  r.hchain = (r.hchain ?? Promise.resolve()).then(() => r.hash.update(buf));
  if (!r.stream.write(buf)) await once(r.stream, "drain");
  const now = Date.now();
  if (now - r.last > PROGRESS_MS || r.received >= r.size) {
    r.last = now;
    emit({ type: "file-progress", id, dir: "recv", bytes: r.received, size: r.size });
  }
  return { ok: true };
}

async function saveEnd({ id, sha }) {
  const r = webSaves.get(id);
  if (!r) return { ok: false };
  webSaves.delete(id);
  await new Promise((res) => r.stream.end(res));
  let corrupt = false;
  if (sha) {
    try {
      if (r.hchain) await r.hchain;
      corrupt = r.hash.digest("hex") !== sha;
    } catch {
      corrupt = true;
    }
  }
  recvDone.set(id, r.path);
  partialPaths.delete(r.name);
  emit({ type: "file-done", id, dir: "recv", path: r.path, mime: r.mime, corrupt });
  notifyPeer("اكتمل الاستلام", r.name);
  return { ok: true };
}

function saveAbort({ id }) {
  const r = webSaves.get(id);
  if (!r) return { ok: false };
  webSaves.delete(id);
  partialPaths.delete(r.name);
  r.stream.destroy();
  fs.unlink(r.path, () => {});
  emit({ type: "file-error", id, dir: "recv", error: "cancelled" });
  return { ok: true };
}

// Connection dropped mid-receive: keep the partial so the next meta resumes.
function saveInterrupt({ id }) {
  const r = webSaves.get(id);
  if (!r) return { ok: false };
  webSaves.delete(id);
  r.stream.destroy();
  partialPaths.set(r.name, r.path);
  return { ok: true };
}

// ---------------------------------------------------------------- ipc

function registerIpc() {
  ipcMain.handle("qlink:get-info", () => ({
    deviceName: identity.name,
    code: identity.code,
    tcpPort,
    downloadsDir,
    version: app.getVersion(),
  }));
  ipcMain.handle("qlink:list-peers", () => {
    emitPeers();
    return [...peers.values()].map(({ id, name, code, host, port }) => ({ id, name, code, host, port }));
  });
  ipcMain.handle("qlink:pair", async (_e, opts) => {
    const code = String(opts?.code ?? "").replace(/\D/g, "");
    let host = opts?.host;
    let port;
    if (host) {
      const [h, p] = String(host).split(":");
      host = h;
      port = Number(p) || undefined;
    } else {
      const peer = [...peers.values()].find((p) => p.code === code);
      if (!peer) return { ok: false, error: "not-found" };
      host = peer.host;
      port = peer.port;
    }
    if (!port) return { ok: false, error: "no-port" };
    return connectTo(host, port, code);
  });
  ipcMain.handle("qlink:disconnect", () => {
    sendControl({ k: "bye" });
    userClosedAt = Date.now();
    endSession("user");
    return { ok: true };
  });
  ipcMain.handle("qlink:send-chat", (_e, { id, text }) => {
    sendControl({ k: "chat", id, text: String(text).slice(0, 64 * 1024) });
    return { ok: !!session };
  });
  ipcMain.handle("qlink:send-files", (_e, files) => {
    for (const f of files ?? []) {
      sendFile(f).catch(() => {});
    }
    return { ok: true };
  });
  ipcMain.handle("qlink:cancel", (_e, { id }) => {
    sendControl({ k: "cancel", id });
    return { ok: true };
  });
  ipcMain.handle("qlink:send-del", (_e, { id }) => {
    sendControl({ k: "del", id });
    return { ok: true };
  });
  ipcMain.handle("qlink:send-act", (_e, { a }) => {
    sendControl({ k: "act", a: String(a ?? "").slice(0, 16) });
    return { ok: true };
  });
  ipcMain.handle("qlink:recv-delete", (_e, { id }) => {
    const p = recvDone.get(id);
    if (p) {
      recvDone.delete(id);
      fs.unlink(p, () => {});
    }
    return { ok: true };
  });
  ipcMain.handle("qlink:file-data-url", async (_e, { path: p, mime }) => {
    try {
      const st = await fsp.stat(p);
      if (st.size > MAX_PREVIEW_BYTES) return null;
      const buf = await fsp.readFile(p);
      return `data:${mime || "application/octet-stream"};base64,${buf.toString("base64")}`;
    } catch {
      return null;
    }
  });
  ipcMain.handle("qlink:show-in-folder", (_e, { path: p }) => shell.showItemInFolder(p));
  ipcMain.handle("qlink:open-path", (_e, { path: p }) => shell.openPath(p));
  // Native drag-out: renderer prevents default on dragstart and we lift the
  // real file so it can be dropped on Explorer, desktop, other apps.
  ipcMain.on("qlink:start-drag", async (e, { path: p }) => {
    try {
      const st = await fsp.stat(p);
      if (!st.isFile()) return;
    } catch {
      return;
    }
    let icon = nativeImage.createEmpty();
    try {
      icon = await app.getFileIcon(p);
    } catch {
      /* keep empty icon */
    }
    e.sender.startDrag({ file: p, icon });
  });
  ipcMain.handle("qlink:write-file", async (_e, { name, data }) => {
    try {
      const target = receiveTarget(String(name ?? "file.bin"));
      await fsp.writeFile(target, Buffer.from(data));
      return { ok: true, path: target };
    } catch {
      return { ok: false };
    }
  });
  ipcMain.handle("qlink:open-storage", () => shell.openPath(downloadsDir));
  ipcMain.handle("qlink:list-storage", async () => {
    try {
      const names = await fsp.readdir(downloadsDir);
      const out = [];
      for (const name of names) {
        const p = path.join(downloadsDir, name);
        try {
          const st = await fsp.stat(p);
          if (st.isFile()) out.push({ name, path: p, size: st.size, mtime: st.mtimeMs });
        } catch {
          /* vanished between readdir and stat */
        }
      }
      out.sort((a, b) => b.mtime - a.mtime);
      return out;
    } catch {
      return [];
    }
  });
  ipcMain.handle("qlink:delete-storage", async (_e, { name }) => {
    const p = path.join(downloadsDir, path.basename(String(name ?? "")));
    if (!p.startsWith(downloadsDir)) return { ok: false };
    try {
      await fsp.unlink(p);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });
  ipcMain.handle("qlink:check-updates", () => {
    if (autoUpdater) autoUpdater.checkForUpdates().catch(() => {});
    return { ok: true };
  });
  ipcMain.handle("qlink:install-update", () => {
    if (autoUpdater) autoUpdater.quitAndInstall();
    return { ok: true };
  });
  ipcMain.handle("qlink:save-start", (_e, m) => saveStart(m));
  ipcMain.handle("qlink:save-chunk", (_e, m) => saveChunk(m));
  ipcMain.handle("qlink:save-end", (_e, m) => saveEnd(m));
  ipcMain.handle("qlink:save-abort", (_e, m) => saveAbort(m));
  ipcMain.handle("qlink:save-interrupt", (_e, m) => saveInterrupt(m));

  // Chat history persists across restarts in userData.
  const historyFile = path.join(app.getPath("userData"), "chat-history.json");
  ipcMain.handle("qlink:history-load", async () => {
    try {
      return await fsp.readFile(historyFile, "utf8");
    } catch {
      return null;
    }
  });
  ipcMain.handle("qlink:history-save", async (_e, { json }) => {
    try {
      const tmp = `${historyFile}.tmp`;
      await fsp.writeFile(tmp, String(json).slice(0, 8 * 1024 * 1024));
      await fsp.rename(tmp, historyFile);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });
}

// ---------------------------------------------------------------- updates

function setupUpdates() {
  if (!app.isPackaged) return;
  try {
    autoUpdater = require("electron-updater").autoUpdater;
  } catch {
    return;
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("update-available", (i) => emit({ type: "update", state: "available", version: i.version }));
  autoUpdater.on("update-not-available", () => emit({ type: "update", state: "none" }));
  autoUpdater.on("download-progress", (p) =>
    emit({ type: "update", state: "downloading", version: p.version, percent: Math.round(p.percent) }),
  );
  autoUpdater.on("update-downloaded", (i) => emit({ type: "update", state: "ready", version: i.version }));
  autoUpdater.on("error", (err) => emit({ type: "update", state: "error", message: String(err && err.message ? err.message : err) }));
  autoUpdater.checkForUpdates().catch(() => {});
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 30 * 60 * 1000);
}

// ---------------------------------------------------------------- ui server

function freePort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
}

function waitHttp(port, tries = 120) {
  return new Promise((resolve, reject) => {
    const attempt = (left) => {
      const req = http.get({ host: "127.0.0.1", port, path: "/", timeout: 1500 }, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (left <= 0) reject(new Error("ui-server-timeout"));
        else setTimeout(() => attempt(left - 1), 150);
      });
    };
    attempt(tries);
  });
}

async function startUiServer() {
  const serverEntry = app.isPackaged
    ? path.join(process.resourcesPath, "app.asar.unpacked", ".output", "server", "index.mjs")
    : path.join(__dirname, "..", ".output", "server", "index.mjs");
  const port = await freePort();
  process.env.NITRO_HOST = "127.0.0.1";
  process.env.NITRO_PORT = String(port);
  process.env.HOST = "127.0.0.1";
  process.env.PORT = String(port);
  const { pathToFileURL } = require("node:url");
  await import(pathToFileURL(serverEntry).href);
  await waitHttp(port);
  return `http://127.0.0.1:${port}`;
}

// ---------------------------------------------------------------- window

async function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 620,
    title: "QuickLink Share",
    icon: nativeImage.createFromPath(path.join(__dirname, "icon.png")),
    backgroundColor: "#0b0e14",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const devUrl = process.env.QUICKLINK_DEV_URL;
  const url = devUrl || (await startUiServer());
  await win.loadURL(url);
}

// ---------------------------------------------------------------- boot

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.setAppUserModelId("com.quicklink.share");
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    identity = loadIdentity();
    loadTrusted();
    downloadsDir = path.join(app.getPath("downloads"), "QuickLink");
    fs.mkdirSync(downloadsDir, { recursive: true });
    registerIpc();
    startTcpServer();
    startDiscovery();
    setupUpdates();
    await createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
  app.on("before-quit", () => {
    sendControl({ k: "bye" });
    if (session) session.socket.destroy();
  });
}
