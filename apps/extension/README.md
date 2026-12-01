# anyRiichi browser extension (beta)

Submits the Tenhou games you finish in this browser to your anyRiichi account, plus the last 40 stored there.
Design: `docs/design/extension/browser-extension.md`.

## Build and load (Chrome)
```sh
make install                                   # once, from the repo root
COREPACK_ENABLE_DOWNLOAD_PROMPT=0 corepack pnpm --filter @anyriichi/extension build
# local site instead of production:
ANYRIICHI_BASE=http://localhost:3000 COREPACK_ENABLE_DOWNLOAD_PROMPT=0 corepack pnpm --filter @anyriichi/extension build
```
Then `chrome://extensions` → Developer mode → **Load unpacked** → `apps/extension/dist`.
Click the toolbar icon → **Connect to anyRiichi**.

## What it does and doesn't touch
- Reads (never writes) tenhou.net's `localStorage` `log0`…`log39` on the web client pages (`/3/`, `/4/`).
- Submits only public-lobby ranked games that include your linked Tenhou name.
- Talks only to anyRiichi, with a token that can only submit logs (revocable in the popup or Settings).
- Shows its toast in a closed shadow root; no page globals, DOM reads, or network interception.
