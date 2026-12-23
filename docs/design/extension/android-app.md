# Android app (Tenhou + jong.pro)

Status: **Accepted** (D-078, owner 2026-12-10). Code: `apps/android`.

## Goal
Play Tenhou on Android and have finished games submitted to jong.pro the way the browser extension does
(browser-extension.md), after signing in to jong.pro first.

## Why a new app, not a modified Tenhou APK
The official app (`net.tenhou.WebBrowser20161220`, C-EGG) was **inspected only, never decompiled or repackaged**
(owner's rule). What it is [V]: a Cordova wrapper whose local `file:///android_asset/www/index.html` loads
`https://tenhou.net/3/latestcordova.js`, which redirects to the **same file** `/3/` loads (`cordova1912.js` ≡
`1912.js`, identical bytes, 2026-12-10). The shared client takes native paths only when Cordova plugins are present:
Google Play subscriptions (`CdvPurchase`), status bar and orientation lock, pause/resume. The app also restores a saved
Tenhou ID into `localStorage.uname` and handles a custom URL scheme.

Consequences:
- A WebView on `https://tenhou.net/3/` runs the same game code as the official app, using its browser paths (web
  subscriptions, no Play billing).
- The official app's storage belongs to its `file://` origin, so its `log0…39` aren't reachable from outside. In our app
  the page **is** tenhou.net, so the extension's logic applies unchanged.
- Users type their Tenhou ID once in our app; it doesn't carry over from the official app.

## Design
- **One Activity, full-screen WebView** on `https://tenhou.net/3/`: JS, DOM storage, autoplay audio, `textZoom` 100,
  keep-screen-on, immersive. The page script sets `navigator.standalone = true` at document start: Tenhou's client
  (`1912.js`) otherwise adds a "上にゆっくりスクロールしてください" strip under the game on touch browsers so the address bar can
  be scrolled away; Cordova (the official app) or standalone mode turns it off, and the flag gates nothing else. `configChanges` cover rotation and resizing, so the activity isn't recreated (which would
  reload Tenhou and drop the game). Timers aren't paused in the background. tenhou.net links stay in the WebView;
  others open in the browser.
- **Sign in first:** on first launch (no token, not skipped) a connect screen opens
  `{BASE}/{lang}/extension/connect?app=android` in a WebView (Discord sign-in works there; Google OAuth refuses
  WebViews and would need a Custom Tab later). Its Connect button creates a token labelled "Android" and posts it to
  `JongProAndroid`, a `WebViewCompat.addWebMessageListener` object exposed **only to the jong.pro origin**. Skip is
  allowed. Tenhou loads after the screen closes.
- **Sniffing:** `web/scanner.ts`, bundled to `assets/scanner.js`, is injected with `addDocumentStartJavaScript`
  into https://tenhou.net only. It is the extension's content script, built from `apps/extension/src/tenhou.ts`,
  `toast.ts` and `i18n.ts` (same polling, filters and toasts), and it posts `{entries, eligible}` to `JongProScan`
  (tenhou.net origin only).
- **Native side** (`JongPro.kt`): the extension's background worker ported to Kotlin: handled set, backlog,
  linked-name match with a once-a-minute alt refresh, 401/409, and `/api/ext/*` calls on one background thread. It
  replies with *notices*, which the page renders as extension toasts. **The token never enters the tenhou.net page.**
  State lives in private SharedPreferences, excluded from backups.
- **Menu (Back):** status, My page, Connect/Disconnect, Screen orientation, Reload Tenhou, Exit.
- **Orientation:** landscape by default (either way up); Portrait or Auto-rotate from the menu, remembered. Changing it
  doesn't reload Tenhou.
- **Web:** the connect page accepts `?app=android` (no extension id needed). `ConnectButton` hands over through the
  bridge and shows "Returning to Tenhou…".

## Signing and versions
All builds, CI and local, are signed with one dedicated key (alias `jongpro`, PKCS12, RSA 4096), so updates install
over the previous build and keep its data; before this every CI runner signed with its own throwaway debug key, which
forced an uninstall. The key lives in GitHub secrets and the owner's 1Password, never in the repo; it doubles as the
Play upload key later. `versionCode` = minutes since 2026-01-01 UTC, rising across machines. See `apps/android/README.md`.

## Not done
- Google sign-in (Custom Tab plus an app-link return), Play Store listing.
- Paid Tenhou subscriptions bought through Google Play may not be recognised (no billing bridge).
