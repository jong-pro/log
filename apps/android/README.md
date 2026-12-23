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

## Signing (upgrades)
Every build is signed with the app's own key, so a new APK installs over the old one and keeps the app's data
(jong.pro sign-in, Tenhou ID and settings). Certificate SHA-256 `B2:AD:5E:E3:10:FE:80:A4:B6:A1:74:CA:60:3F:37:9D:71:9A:2F:17:B7:1F:65:E3:62:D2:A2:DF:D9:7E:72:C6`.
- **CI:** secrets `ANDROID_KEYSTORE_B64` and `ANDROID_KEYSTORE_PASSWORD` on jong-pro/log.
- **Locally:** `jongproKeystore=<path to .jks>` and `jongproKeystorePassword=…` in `~/.gradle/gradle.properties`.
  Without them, Gradle signs with your machine's debug key, and that APK won't install over a jong.pro-signed one.
- The keystore and its password are backed up in the owner's 1Password. **Losing the key means every user has to
  uninstall and reinstall**; it is also the key to use for a Play Store listing.
- `versionCode` is minutes since 2026-01-01 UTC at build time, so a newer build always installs over an older one.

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
