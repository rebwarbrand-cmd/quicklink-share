import { spawn } from "node:child_process";

// Starts the Vite dev server, waits for its URL, then launches Electron
// pointed at it so the desktop shell gets HMR during development.

const vite = spawn("npm", ["run", "dev"], { shell: true, stdio: ["inherit", "pipe", "inherit"] });

let electron = null;
let url = null;

vite.stdout.on("data", (chunk) => {
  process.stdout.write(chunk);
  if (url) return;
  const m = String(chunk).match(/https?:\/\/(?:localhost|127\.0\.0\.1):\d+/);
  if (!m) return;
  url = m[0];
  electron = spawn("npx", ["electron", "."], {
    shell: true,
    stdio: "inherit",
    env: { ...process.env, QUICKLINK_DEV_URL: url },
  });
  electron.on("exit", () => {
    vite.kill();
    process.exit(0);
  });
});

vite.on("exit", (code) => {
  if (electron) electron.kill();
  process.exit(code ?? 0);
});
