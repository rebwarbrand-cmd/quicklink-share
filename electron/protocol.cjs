"use strict";

// Wire protocol shared by both transports (LAN TCP in main, WebRTC in renderer).
//
// After a JSON-line handshake, the socket carries framed messages:
//   [u32le length][u8 type][payload]   (length covers type + payload)
//
// type 0x01 → JSON control message (utf-8):
//   { k: "chat", id, text }
//   { k: "meta", id, name, size, mime }       file offer; binary chunks follow
//   { k: "prog", id, bytes }                  receiver → sender progress echo
//   { k: "done", id }                         sender finished writing the file
//   { k: "bye" } / { k: "ping" } / { k: "cancel", id }
//
// type 0x02 → file chunk: [8B ascii transfer id, space-padded][raw bytes]

const crypto = require("node:crypto");

const TYPE_JSON = 0x01;
const TYPE_FILE = 0x02;
const FILE_ID_LEN = 8;

function pairProof(code, nonce) {
  return crypto.createHash("sha256").update(`${code}:${nonce}`).digest("hex");
}

function encodeJson(obj) {
  const payload = Buffer.from(JSON.stringify(obj), "utf8");
  const head = Buffer.allocUnsafe(5);
  head.writeUInt32LE(1 + payload.length, 0);
  head.writeUInt8(TYPE_JSON, 4);
  return Buffer.concat([head, payload]);
}

function encodeFileChunk(id, chunk) {
  const head = Buffer.allocUnsafe(5 + FILE_ID_LEN);
  head.writeUInt32LE(1 + FILE_ID_LEN + chunk.length, 0);
  head.writeUInt8(TYPE_FILE, 4);
  head.write(id.padEnd(FILE_ID_LEN, " ").slice(0, FILE_ID_LEN), 5, "ascii");
  return Buffer.concat([head, chunk]);
}

// Incremental frame parser. Feed sockets chunks via push(); it emits
// { kind: "json", msg } and { kind: "file", id, chunk } events.
function createFrameParser(onFrame) {
  let buf = Buffer.alloc(0);
  return {
    push(data) {
      buf = buf.length === 0 ? data : Buffer.concat([buf, data]);
      for (;;) {
        if (buf.length < 5) return;
        const len = buf.readUInt32LE(0);
        if (len < 1 || len > 64 * 1024 * 1024) {
          onFrame({ kind: "error", error: new Error("bad frame length") });
          return;
        }
        if (buf.length < 4 + len) return;
        const type = buf.readUInt8(4);
        const payload = buf.subarray(5, 4 + len);
        buf = buf.subarray(4 + len);
        if (type === TYPE_JSON) {
          let msg = null;
          try {
            msg = JSON.parse(payload.toString("utf8"));
          } catch {
            /* ignore malformed control frames */
          }
          if (msg) onFrame({ kind: "json", msg });
        } else if (type === TYPE_FILE) {
          const id = payload.toString("ascii", 0, FILE_ID_LEN).trim();
          onFrame({ kind: "file", id, chunk: payload.subarray(FILE_ID_LEN) });
        }
      }
    },
  };
}

// Reads the first newline-terminated JSON line on a fresh socket (handshake).
function createLineParser(onLine) {
  let buf = Buffer.alloc(0);
  let done = false;
  return {
    push(data) {
      if (done) return null;
      buf = buf.length === 0 ? data : Buffer.concat([buf, data]);
      const idx = buf.indexOf(0x0a);
      if (idx === -1) {
        if (buf.length > 64 * 1024) done = true; // give up on absurd greetings
        return null;
      }
      done = true;
      const line = buf.subarray(0, idx);
      const rest = buf.subarray(idx + 1);
      buf = Buffer.alloc(0);
      try {
        onLine(JSON.parse(line.toString("utf8")), rest);
      } catch {
        onLine(null, rest);
      }
      return rest;
    },
  };
}

module.exports = { TYPE_JSON, TYPE_FILE, FILE_ID_LEN, pairProof, encodeJson, encodeFileChunk, createFrameParser, createLineParser };
