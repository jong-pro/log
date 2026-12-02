# anyRiichi privacy policy — DRAFT

Status: **Published 2026-12-02** at `/en/privacy` and `/ja/privacy` (source of truth for the text:
`apps/web/src/lib/privacy-content.ts`; keep this copy in sync). The Chrome Web Store listing links to it.

---

## Privacy policy

*Effective December 2, 2026*

anyRiichi (anyriichi.com) shows riichi mahjong statistics for players on online platforms such as Tenhou. This
policy explains what we collect, why, and what you can do about it. It covers the website and the anyRiichi
browser extension.

### The short version
- Player statistics on anyRiichi come from **public game results** published by the platforms. They exist
  whether or not you have an account.
- If you make an account, we store your email address, your @handle and the platform accounts you link.
- The browser extension sends us **only the IDs of your own finished ranked games**. It never reads anything
  outside tenhou.net and never sees your browsing history.
- We don't sell data or show ads. We count page views without cookies and without storing anything about you (section 6).

### 1. Public game data (everyone, account or not)
Tenhou publishes the results of ranked games: player names, rooms, placements and scores. We collect these
public results and, for some games, the public game logs (the move-by-move record Tenhou makes available at
tenhou.net). From them we compute statistics for each player name and show them on public player pages.

This is the same information Tenhou itself publishes. If you'd like your statistics hidden, contact us (see
section 9).

### 2. Your account
When you create an account we store:
- **Email address** and a password (handled by our authentication provider, Supabase; we never see your
  password in readable form). If you sign in with **Google or Discord**, we receive your email address and
  the basic profile details that provider shares (such as your display name); we don't receive your
  password or access to anything else in that account.
- **Your @handle**, your language, and your settings (such as who can open your game logs).
- **Platform accounts you link** (for example a Tenhou player name), and whether each link is verified.
- **Logs you submit**: the IDs of games you paste in or that the extension sends, and when.
- **Players you follow.** Only you can see this list. Followed players aren't told, and there are no follower counts.

### 3. Verifying a Tenhou account
To prove a Tenhou name is yours you may enter your **Tenhou ID**. We use it **once** to log in to Tenhou,
read the account name, and log out. The ID is then **erased**: it is never shown again and never logged.
Alternatively, an account is verified when you submit enough of your own game logs.

### 4. The browser extension
The anyRiichi extension runs **only on tenhou.net's game pages** (`tenhou.net/3/` and `tenhou.net/4/`).
There it reads the list of recent games that Tenhou's own client keeps in your browser (game IDs, player
names, scores). From that list it sends to anyRiichi **only the IDs of finished ranked games that include a
name linked to your account**. Games by other names stay in your browser.

The extension stores in your browser (Chrome's extension storage): a sign-in token for your anyRiichi
account, your linked names, and which games it has already handled. We store the token only as a
one-way hash; you can revoke it from the extension's popup or from Settings, and uninstalling the extension
deletes everything it stored.

The extension doesn't read other websites, your browsing history, your Tenhou ID or your Tenhou password,
and it doesn't run any code from elsewhere.

### 5. Your game logs and who can see them
For games we have a full log for, you choose in Settings who can open the replay of your games: **Public**
(anyone viewing your page, once your account is verified) or **Private** (only you). Your statistics stay
public either way.

### 6. Cookies, browser storage and page views
We use only what the site needs to work:
- a **sign-in cookie** that keeps you logged in;
- short-lived cookies (24 hours) that remember which player you clicked "Claim" or ☆ on while you sign in or sign up;
- a cookie that remembers your light/dark theme choice, if you make one;
- your browser's local storage, for small conveniences such as a banner you closed.

No advertising or tracking cookies.

**Page views.** We count visits in two cookieless ways: Vercel Web Analytics (aggregate page views, referrers,
country and device type; it doesn't use cookies or identify individual visitors), and our own counter of how often each
player page is viewed per day (only the player and the count are stored, nothing about the visitor). We use
these to see which parts of the site are used and to update rank estimates for viewed players sooner.

### 7. Who processes data for us
- **Supabase** (database and authentication; servers in the United States)
- **Vercel** (website hosting and cookieless page-view analytics)
- **Google Cloud** (the server that collects public game results and fetches game logs)
- **Google** and **Discord**, only if you choose to sign in with them

They process data only to run anyRiichi. We don't sell or share your data with anyone else, except where the
law requires it.

### 8. How long we keep it
Account data is kept while you have an account. Public game data and the statistics derived from it are kept
as part of the site's records. Tenhou IDs used for verification are erased immediately after use.

### 9. Your choices
- **Unlink** a platform account at any time in Settings (your public statistics remain, as they come from
  public results).
- **Change** your @handle, log visibility and language in Settings.
- **Revoke** the extension's access from its popup or Settings.
- **Delete your account**, get a copy of your data, or ask us to hide a player page: email
  **privacy@anyriichi.com**. We'll act within 30 days.

### 10. Children
anyRiichi isn't directed at children under 13, and we don't knowingly collect their personal data.

### 11. Changes
If we change this policy we'll update the date above, and for significant changes we'll tell signed-in users
on the site.

### 12. Contact
privacy@anyriichi.com
