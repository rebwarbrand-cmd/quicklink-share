"use strict";

// Renders the brand mark (yellow bolt tile) to build/icon.ico + electron/icon.png.
// Run: electron scripts/make-icon.cjs   (with ELECTRON_RUN_AS_NODE unset)

const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const SIZE = 256;

const html = `<!doctype html><html><head><style>html,body{margin:0;padding:0;overflow:hidden;background:transparent}</style></head><body>
<svg width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ecfa6e"/>
      <stop offset="1" stop-color="#c9e538"/>
    </linearGradient>
  </defs>
  <rect width="${SIZE}" height="${SIZE}" rx="56" fill="url(#g)"/>
  <g transform="translate(57.5 56) scale(6)">
    <path d="M13.5 2 5 13.5h5.5L9 22l9.5-12.5H13z" fill="#23283d"/>
  </g>
</svg></body></html>`;

function pngToIco(png) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const dir = Buffer.alloc(16);
  dir.writeUInt8(0, 0); // width: 0 = 256
  dir.writeUInt8(0, 1);
  dir.writeUInt8(0, 2);
  dir.writeUInt8(0, 3);
  dir.writeUInt16LE(1, 4);
  dir.writeUInt16LE(32, 6);
  dir.writeUInt32LE(png.length, 8);
  dir.writeUInt32LE(6 + 16, 12);
  return Buffer.concat([header, dir, png]);
}

app.whenReady().then(() => {
  const win = new BrowserWindow({
    show: false,
    width: SIZE,
    height: SIZE,
    transparent: true,
    backgroundColor: "#00000000",
    webPreferences: { offscreen: true },
  });
  win.webContents.on("paint", (_e, _dirty, image) => {
    const png = image.toPNG();
    const buildDir = path.join(__dirname, "..", "build");
    fs.mkdirSync(buildDir, { recursive: true });
    fs.writeFileSync(path.join(buildDir, "icon.png"), png);
    fs.writeFileSync(path.join(buildDir, "icon.ico"), pngToIco(png));
    fs.writeFileSync(path.join(__dirname, "..", "electron", "icon.png"), png);
    console.log("icon written");
    app.exit(0);
  });
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
});
