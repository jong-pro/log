# jong.pro Android app (Tenhou)

Plays Tenhou's web client (`https://tenhou.net/3/`) full-screen and submits each finished ranked game to jong.pro, the
way the browser extension does. On first launch it asks you to sign in to jong.pro. Design:
`docs/design/extension/android-app.md`.

## Build
Needs an Android SDK (`local.properties` → `sdk.dir`, e.g. `/opt/homebrew/share/android-commandlinetools`), a JDK and
Node/corepack (run `make install` once from the repo root).
```sh
./gradlew assembleDebug        # → app/build/outputs/apk/debug/app-debug.apk
./gradlew assembleDebug -PjongproBase=http://10.0.2.2:3000   # emulator against a local web app
```
Gradle runs `pnpm build` first, which bundles `web/scanner.ts`, built from the extension's `tenhou.ts`, `toast.ts`
and `i18n.ts`, into `app/src/main/assets/scanner.js`. Tests: `corepack pnpm --filter @anyriichi/android test`.

## Install
`adb install -r app/build/outputs/apk/debug/app-debug.apk`, or copy the APK to the phone and open it (allow "install
unknown apps"). It installs alongside the official Tenhou app (different package, `pro.jong.tenhou`). Type your Tenhou
ID once; it isn't shared with the official app.

## Use
- **Back** opens the jong.pro menu: status, My page, Connect/Disconnect, Screen orientation
  (Landscape by default, Portrait, Auto-rotate), Reload Tenhou, Exit.
- A toast at the top shows each submitted game, like the extension.
- The jong.pro connection appears in jong.pro Settings → Browser extension as "Android" and can be revoked there.

## Icon
An adaptive launcher icon: a 1-sou tile with the 譜 Logs mark on navy. The source is `design/ic_launcher_foreground.svg`
(108-unit canvas, content inside the 66-unit safe circle), rendered to `res/mipmap-*/ic_launcher_foreground.png`.
