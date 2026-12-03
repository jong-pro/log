// Debug-only build: a separate extension that records Mahjong Soul WebSocket messages (redacted) so we can learn
// the records-list and game start/end frames (docs/research/majsoul-extension-capture.md). Never publish it.
// Output: dist-mscapture/ (load unpacked) and anyriichi-mscapture-debug.zip.
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const root = new URL("../", import.meta.url).pathname;
const dist = `${root}dist-mscapture/`;
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
await build({
  entryPoints: { main: "src/mscapture/main.ts", relay: "src/mscapture/relay.ts", capture: "src/mscapture/capture.ts" },
  absWorkingDir: root,
  outdir: dist,
  bundle: true,
  format: "iife",
  target: "chrome120",
  minify: false,
  logLevel: "info",
});
cpSync(`${root}mscapture/capture.html`, `${dist}capture.html`);
cpSync(`${root}public/icons`, `${dist}icons`, { recursive: true });
const matches = ["https://game.maj-soul.com/*", "https://mahjongsoul.game.yo-star.com/*", "https://game.mahjongsoul.com/*"];
const manifest = {
  manifest_version: 3,
  name: "anyRiichi — Mahjong Soul capture (debug)",
  version: "0.0.1",
  description: "Debug build: records Mahjong Soul game messages (redacted) to help anyRiichi add Mahjong Soul support. Not for distribution.",
  icons: { 16: "icons/16.png", 32: "icons/32.png", 48: "icons/48.png", 128: "icons/128.png" },
  action: { default_popup: "capture.html", default_icon: { 16: "icons/16.png", 32: "icons/32.png" } },
  permissions: ["storage"],
  content_scripts: [
    { matches, js: ["main.js"], world: "MAIN", run_at: "document_start", all_frames: true },
    { matches, js: ["relay.js"], run_at: "document_start", all_frames: true },
  ],
};
writeFileSync(`${dist}manifest.json`, JSON.stringify(manifest, null, 2));
rmSync(`${root}anyriichi-mscapture-debug.zip`, { force: true });
execFileSync("zip", ["-qr", "-X", `${root}anyriichi-mscapture-debug.zip`, "."], { cwd: dist });
console.log(`Mahjong Soul capture (debug) → ${dist} and anyriichi-mscapture-debug.zip`);
