/**
 * Messages between the tenhou.net page script and the app (WebViewCompat.addWebMessageListener, object
 * `JongProScan`, allowed only on https://tenhou.net). The token and all submission state stay native; the page
 * only reports what it read and renders the notices the app sends back.
 */
import type { Entry } from "../../extension/src/tenhou";

/** A slot plus the page-side verdict: public-lobby ranked game, and over (finished or must have ended). */
export interface ScanEntry extends Entry {
  eligible: boolean;
}

export interface ScanMessage {
  type: "scan";
  entries: ScanEntry[];
}

/** What the app asks the page to show; the page turns it into an extension-style toast. */
export type Notice =
  | { kind: "offline" } // not connected: tap to connect
  | { kind: "other"; name: string } // a game without the linked name was skipped
  | { kind: "link" } // the account has no Tenhou name yet
  | { kind: "one"; log: string; name: string } // one game submitted, played as `name`
  | { kind: "many"; n: number; name: string }; // backlog submitted

export interface ScanReply {
  notices: Notice[];
}

/** Opened by the "not connected" toast; the app intercepts it and shows the connect screen. */
export const CONNECT_URL = "jongpro-app://connect";
