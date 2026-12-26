import { spawnSync } from "node:child_process";

// 1) Build the app with the Node nitro preset so Electron can run it locally
// 2) Package everything into a Windows exe via electron-builder

const env = { ...process.env, QUICKLINK_DESKTOP: "1" };

function run(cmd, args) {
  const res = spawnSync(cmd, args, { stdio: "inherit", shell: true, env });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

run("npx", ["vite", "build"]);
run("npx", ["electron-builder", "--win", "--publish", "never"]);
