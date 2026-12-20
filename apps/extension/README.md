# jong.pro browser extension (beta; formerly anyRiichi)

Chrome Web Store: https://chromewebstore.google.com/detail/jongpro/aflgfkfcgladecbkgpnpcomgkagfkmlo (unlisted while in review).

Submits the Tenhou games you finish in this browser to your jong.pro account, plus the last 40 stored there.
Design: `docs/design/extension/browser-extension.md`.

## Build and load (Chrome)
```sh
make install                                   # once, from the repo root
COREPACK_ENABLE_DOWNLOAD_PROMPT=0 corepack pnpm --filter @anyriichi/extension build
# local site instead of production:
ANYRIICHI_BASE=http://localhost:3000 COREPACK_ENABLE_DOWNLOAD_PROMPT=0 corepack pnpm --filter @anyriichi/extension build
```
Then `chrome://extensions` → Developer mode → **Load unpacked** → `apps/extension/dist`. After rebuilding, click the
reload icon there; open Tenhou tabs get the new version automatically (no need to reload Tenhou).
Click the toolbar icon → **Connect to jong.pro**.

## Sharing with a beta tester (until the Chrome Web Store listing)
Build, then zip `dist/` (`cd dist && zip -qr ../jongpro-extension-<version>.zip .`) and send the zip. Tester:
1. Unzip into a folder that will stay put (Chrome loads it from there).
2. `chrome://extensions` → turn on **Developer mode** (top right) → **Load unpacked** → choose the folder.
3. Pin the 譜 icon, click it → **Connect to jong.pro** (sign in and choose a Tenhou name first).
Updates: replace the folder's contents with the new zip and click the reload icon on the extension card.
Chrome may show a "developer mode extensions" notice at startup; it's safe to dismiss.

## What it does and doesn't touch
- Reads (never writes) tenhou.net's `localStorage` `log0`…`log39` on the web client pages (`/3/`, `/4/`).
- Submits only public-lobby ranked games that include your linked Tenhou name.
- Talks only to log.jong.pro, with a token that can only submit logs (revocable in the popup or Settings).
- Shows its toast in a closed shadow root; no DOM reads of the game or network interception. One global flag
  (`__anyriichiAlive`, in the extension's own isolated world) keeps a single scanner per tab.
- `scripting` permission: only to re-inject the scanner into open Tenhou tabs after an install/update.
