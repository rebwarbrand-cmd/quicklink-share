// Drives the running app's real bridge (window.qlink) over CDP to send a
// chat + file to the paired test peer. Needs the app launched with
// --remote-debugging-port=9222.
// Usage: node scripts/drive-app.mjs

import puppeteer from "puppeteer-core";
import fs from "node:fs";

const PORT = 9222;
const file = "app-send.bin";
if (!fs.existsSync(file)) fs.writeFileSync(file, Buffer.alloc(2 * 1024 * 1024 + 77, 0x5a));
const size = fs.statSync(file).size;
const abs = fs.realpathSync(file);

const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}` });
const pages = await browser.pages();
const page = pages[0];
if (!page) {
  console.error("no page");
  process.exit(2);
}

const result = await page.evaluate(
  async ({ abs, size }) => {
    if (!window.qlink) return { ok: false, error: "no-qlink" };
    const info = await window.qlink.getInfo();
    await window.qlink.sendChat({ id: "app1", text: "hello from app — test chat" });
    await window.qlink.sendFiles([
      { id: "e2e1", path: abs, name: "app-send.bin", size, mime: "application/octet-stream" },
    ]);
    return { ok: true, info };
  },
  { abs, size },
);
console.log("[driver]", JSON.stringify(result));
await browser.disconnect();
process.exit(result.ok ? 0 : 2);
