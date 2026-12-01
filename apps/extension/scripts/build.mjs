// Builds the extension into dist/ (load unpacked from there). ANYRIICHI_BASE overrides the site origin,
// e.g. ANYRIICHI_BASE=http://localhost:3000 for local development.
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";

const base = new URL(process.env.ANYRIICHI_BASE ?? "https://anyriichi.vercel.app").origin;
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const dist = new URL("../dist/", import.meta.url).pathname;

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
await build({
  entryPoints: { background: "src/background.ts", content: "src/content.ts", popup: "src/popup.ts" },
  outdir: dist,
  bundle: true,
  format: "iife",
  target: "chrome120",
  minify: false, // readable for store review
  define: { __BASE__: JSON.stringify(base) },
  logLevel: "info",
});
cpSync("public", dist, { recursive: true });

const manifest = {
  manifest_version: 3,
  name: "anyRiichi",
  version: pkg.version,
  description: "Submits the Tenhou games you finish in this browser to your anyRiichi account.",
  icons: { 16: "icons/16.png", 32: "icons/32.png", 48: "icons/48.png", 128: "icons/128.png" },
  action: { default_popup: "popup.html", default_icon: { 16: "icons/16.png", 32: "icons/32.png" } },
  background: { service_worker: "background.js" },
  permissions: ["storage", "scripting"], // scripting: re-inject into open Tenhou tabs after an update
  host_permissions: ["https://tenhou.net/*", `${base}/*`],
  content_scripts: [{ matches: ["https://tenhou.net/3/*", "https://tenhou.net/4/*"], js: ["content.js"], run_at: "document_idle" }],
  externally_connectable: { matches: [`${base}/*`] },
};
writeFileSync(`${dist}/manifest.json`, JSON.stringify(manifest, null, 2));
console.log(`anyRiichi extension → ${dist} (site: ${base})`);
