// Bundles web/scanner.ts (the tenhou.net page script) into the app's assets. ANYRIICHI_BASE overrides the site
// origin (keep it in step with the Gradle property jongproBase), e.g. for a local web app.
import { build } from "esbuild";

const base = new URL(process.env.ANYRIICHI_BASE ?? "https://log.jong.pro").origin;
await build({
  entryPoints: ["web/scanner.ts"],
  outfile: "app/src/main/assets/scanner.js",
  bundle: true,
  format: "iife",
  target: "chrome100",
  minify: false,
  define: { __BASE__: JSON.stringify(base) },
  logLevel: "info",
});
