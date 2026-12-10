# UI mockups (Claude design canvas mirror)

These files mirror the **"anyRiichi UI mockups"** design canvas, a claude.ai Artifact of type *Design*:
https://claude.ai/artifact/7Xck63BrfEFUchViwVWgRv (private to the owner's Claude account).

The repo copy is the **source of truth for migration**: if the project moves to another Claude account,
the artifact link won't follow, so re-create the canvas from these files.

## Contents

> **Mahjong Soul in these mockups is out of date (D-077).** Logs doesn't connect to Mahjong Soul; the
> built pages have no Mahjong Soul rows. Several artboards (Main, PlayerMobile, Accounts, Upload, Handle,
> Onboarding) still show it from before that decision.

| Path | What |
|---|---|
| `project/canvas.json` | Canvas index: artboard positions/sizes/titles, notes |
| `project/Main.dc.html` | Player page — desktop (interactive: platform filter, stat tabs) |
| `project/PlayerMobile.dc.html` | Player page — phone |
| `project/Accounts.dc.html` | Settings — linked accounts, Tenhou verification, log privacy, sign-in |
| `project/Upload.dc.html` | Submit game logs, missing-log list, extension |
| `project/SignIn.dc.html` | Sign in / create account — proposed |
| `project/Onboarding1.dc.html` | First login 1/3: link Tenhou (ID verification first, name search secondary) — proposed |
| `project/Onboarding2.dc.html` | First login 2/3: log privacy (Public default) — proposed |
| `project/Onboarding3.dc.html` | First login 3/3: submit your first log (reuses the submission design) — proposed |
| `project/BigHands.dc.html` | Recent games: 2×2 player grid with Baiman / Sanbaiman / Yakuman badges — proposed |
| `project/Claim.dc.html` | “Is this you?” banner on unclaimed player pages; claim intent carried through sign-up — proposed |
| `project/Following.dc.html` | Follow players (★ on the player page), “Following” nav link, news feed of followed players' games — approved (D-068) |
| `project/Nav.dc.html` | Header: @handle button with user menu (icons; settings, language, theme, sign out), dark mode — approved (D-069) |
| `project/Home.dc.html` | Home: search suggestions (prefix autocomplete) and an animated feed of the 20 latest games — approved (D-072) |
| `assets/` | Uploaded image assets (platform icons) referenced by the artboards |

### Asset map
Artboards reference uploaded assets by artifact-local blob URL. After re-uploading to a new canvas,
replace these URLs in the `.dc.html` files with the new ones the upload returns:

| Blob URL in current canvas | Repo file |
|---|---|
| `/_blob/9b1188e6dd8efb5c77be8b86131b3356` | `assets/mahjongsoul-icon.png` (official Mahjong Soul app icon) |
| `/_blob/457615ed98121fa99d4278456336ae89` | `assets/tenhou-icon.png` (Tenhou favicon) |

## Re-creating the canvas in another account (ask Claude to do this)
1. `Artifact` quickstart with intent `design` → publish with the Design `type_url`, title "anyRiichi UI mockups".
2. Upload `assets/*.png` to the new artifact (`asset: true`), note the returned `/_blob/...` URLs, update the `.dc.html` files.
3. Publish `project/canvas.json` + all `project/*.dc.html` to the new artifact URL (`root` = this folder).
4. Update the link at the top of this README and in `docs/design/web/user-interface.md`.

## Keeping in sync
Whenever the canvas is edited (by Claude or by hand in the browser), pull the latest files back here
(`Artifact read` with `path: project/<file>`) and commit them. Comment threads on the canvas are **not**
mirrored — decisions from them are recorded in `docs/design/decisions.md`.
