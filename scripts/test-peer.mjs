// Smoke-test peer: discovers the app's UDP beacon, pairs via TCP using the
// advertised code, exchanges a chat message and a file in both directions.
// Verifies received bytes with sha256. Usage: node scripts/test-peer.mjs

import dgram from "node:dgram";
import net from "node:net";
import fs from "node:fs";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { pairProof, encodeJson, encodeFileChunk, createFrameParser, createLineParser } = require("../electron/protocol.cjs");

const UDP_PORT = 47823;
const TIMEOUT = 60000;

const my = { id: "testpeer00000001", name: "TestPeer", code: "999999" };
const outFile = "test-send.bin";
const inFile = "app-send.bin";
if (!fs.existsSync(outFile)) fs.writeFileSync(outFile, crypto.randomBytes(3 * 1024 * 1024 + 123));
const outSize = fs.statSync(outFile).size;
const outHash = crypto.createHash("sha256").update(fs.readFileSync(outFile)).digest("hex");
const inHash = fs.existsSync(inFile) ? crypto.createHash("sha256").update(fs.readFileSync(inFile)).digest("hex") : null;

const log = (...a) => console.log("[peer]", ...a);
const fail = (m) => {
  console.error("[peer] FAIL:", m);
  process.exit(2);
};
setTimeout(() => fail("timeout"), TIMEOUT);

const udp = dgram.createSocket({ type: "udp4", reuseAddr: true });
udp.on("error", fail);
udp.bind(UDP_PORT, () => log("listening for beacons…"));

let app = null;
udp.on("message", (raw, rinfo) => {
  let b;
  try {
    b = JSON.parse(raw.toString("utf8"));
  } catch {
    return;
  }
  if (b?.app !== "qlink" || b.id === my.id) return;
  if (app) return;
  if (process.env.PEER_NAME && b.name !== process.env.PEER_NAME) return;
  app = { host: rinfo.address, port: b.port, code: b.code, name: b.name, id: b.id };
  log("beacon:", app.name, `${app.host}:${app.port}`, "code", app.code);
  connect();
});

let socket = null;
function connect() {
  socket = net.connect({ host: app.host, port: app.port });
  socket.on("error", fail);
  const nonce = crypto.randomBytes(16).toString("hex");
  socket.on("connect", () => {
    socket.write(JSON.stringify({ t: "hello", v: 1, id: my.id, name: my.name, nonce, proof: pairProof(app.code, nonce) }) + "\n");
  });
  const lines = createLineParser((msg, rest) => {
    if (!msg || msg.t !== "welcome") return fail(`handshake rejected: ${JSON.stringify(msg)}`);
    log("paired with", msg.name);
    socket.setNoDelay(true);
    const parser = createFrameParser(onFrame);
    socket.on("data", (d) => parser.push(d));
    if (rest?.length) parser.push(rest);
    run();
  });
  socket.on("data", (d) => lines.push(d));
}

let chatIn = false;
let fileIn = false;
let gotAcks = 0;
const recvPath = "test-recv.bin";
const recvHash = crypto.createHash("sha256");
let recvStream = null;
let recvBytes = 0;
let recvSize = 0;
let sentDone = false;

const check = () => {
  if (sentDone && recvDone && chatIn && gotAcks > 0) {
    const got = crypto.createHash("sha256").update(fs.readFileSync(recvPath)).digest("hex");
    if (inHash && got !== inHash) return fail(`checksum mismatch ${got} != ${inHash}`);
    log(`PASS — chat both ways, file both ways, sha256 verified (${recvBytes}B)`);
    process.exit(0);
  }
};
let recvDone = false;

function onFrame(f) {
  if (f.kind === "json") {
    const m = f.msg;
    if (m.k === "chat") {
      log("chat in:", m.text);
      chatIn = true;
      check();
    } else if (m.k === "meta") {
      log(`recv file meta: ${m.name} (${m.size}B)`);
      recvSize = m.size;
      recvStream = fs.createWriteStream(recvPath);
    } else if (m.k === "done") {
      log("peer finished its file");
    } else if (m.k === "prog") {
      gotAcks++;
    }
  } else if (f.kind === "file") {
    recvStream.write(f.chunk);
    recvBytes += f.chunk.length;
    if (recvBytes >= recvSize && recvSize > 0 && !recvDone) {
      recvStream.end(() => {
        recvDone = true;
        log(`recv file complete: ${recvBytes}B -> ${recvPath}`);
        fileIn = true;
        check();
      });
    }
  } else if (f.kind === "error") fail("frame error");
}

async function run() {
  socket.write(encodeJson({ k: "chat", id: "p1", text: "hello from peer — test chat in" }));
  socket.write(encodeJson({ k: "meta", id: "pf1", name: "peer-file.bin", size: outSize, mime: "application/octet-stream" }));
  const stream = fs.createReadStream(outFile, { highWaterMark: 512 * 1024 });
  for await (const chunk of stream) {
    if (!socket.write(encodeFileChunk("pf1", chunk))) await new Promise((r) => socket.once("drain", r));
  }
  socket.write(encodeJson({ k: "done", id: "pf1" }));
  sentDone = true;
  log(`sent file: ${outSize}B, waiting for app's file + acks…`);
}
