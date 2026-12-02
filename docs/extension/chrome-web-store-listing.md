# Chrome Web Store listing — anyRiichi extension 0.1.0

Package: `apps/extension/anyriichi-extension-0.1.0.zip` (build: `corepack pnpm --filter @anyriichi/extension build`,
then `cd apps/extension/dist && zip -qr -X ../anyriichi-extension-<version>.zip .`).

## Store listing
- **Name:** anyRiichi
- **Summary (≤132 chars):** Sends the Tenhou games you finish to your anyRiichi account, so your stats include full game logs.
- **Category:** Productivity (or Fun / Games if offered)
- **Language:** English (add Japanese below as a second listing language)
- **Visibility (recommended for the first release):** Unlisted — only people with the link can install it.

**Description (EN)**
```
anyRiichi shows riichi mahjong statistics across platforms (https://anyriichi.com).

This extension saves you from copying game links by hand: when you finish a ranked game on Tenhou's web client
(tenhou.net/3 or /4), it sends that game's ID to your anyRiichi account. anyRiichi then fetches the public log from
Tenhou and adds hand-by-hand statistics to your profile.

• Only games that include your linked Tenhou name are sent; everything else stays in your browser.
• Works only on tenhou.net's game pages. It doesn't read other sites or your browsing history.
• Never sees your Tenhou ID or password.
• Disconnect any time from the toolbar popup or anyRiichi Settings.

You need a free anyRiichi account with your Tenhou name linked.
```

**Description (JA)**
```
anyRiichi（https://anyriichi.com）は、複数の麻雀プラットフォームの成績をまとめて表示するサイトです。

この拡張機能を入れると、天鳳のウェブ版（tenhou.net/3・/4）で段位戦を終えるたびに、その対局IDが anyRiichi アカウントへ
自動で送られます。牌譜URLを手でコピーする必要はありません。anyRiichi が天鳳から公開牌譜を取得し、局ごとの成績を追加します。

・送信されるのは、連携した天鳳のプレイヤー名を含む対局だけです。それ以外はブラウザ内にとどまります。
・動作するのは tenhou.net の対局ページだけです。他のサイトや閲覧履歴は読みません。
・天鳳IDやパスワードを見ることはありません。
・ツールバーのポップアップ、または anyRiichi の設定画面からいつでも連携を解除できます。

ご利用には、天鳳のプレイヤー名を連携した anyRiichi アカウント（無料）が必要です。
```

**Graphics:** icon 128×128 is in the package. Screenshots: at least one 1280×800 (popup connected + the "sent to
anyRiichi" toast on Tenhou). Small promo tile 440×280 optional.

## Privacy practices tab
- **Single purpose:** Submit the IDs of the user's own finished Tenhou ranked games to their anyRiichi account.
- **Permission justifications**
  - `storage`: keeps the anyRiichi sign-in token, the user's linked Tenhou names and which games were already sent.
  - `scripting`: re-injects the content script into Tenhou tabs that were already open when the extension was
    installed or updated, so the user doesn't have to reload Tenhou.
  - Host `https://tenhou.net/*`: the content script reads Tenhou's own list of recent games on the game pages
    (`/3/`, `/4/`).
  - Host `https://anyriichi.com/*`: sends game IDs to the user's anyRiichi account and reads which Tenhou names are
    linked.
- **Remote code:** No, the extension doesn't use remote code.
- **Data usage** (tick):
  - *Authentication information*: yes (the anyRiichi token it stores).
  - *Website content*: yes (game IDs, player names and scores from Tenhou's recent-games list; only the user's own
    game IDs are sent).
  - Everything else (personally identifiable info, health, financial, communications, location, web history, user
    activity): no.
  - Certify: not sold to third parties; not used for unrelated purposes; not used for creditworthiness or lending.
- **Privacy policy URL:** https://anyriichi.com/en/privacy

## After the first upload
1. Copy the extension ID from the developer dashboard.
2. Set `EXTENSION_IDS=<store id>` (comma-separate developers' unpacked IDs if still needed) in Vercel production and
   redeploy: the connect page then gives tokens only to these IDs.
