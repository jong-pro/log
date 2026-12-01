import type { Entry } from "./tenhou";
import type { Toast } from "./toast";

/** Messages between the content script, popup, connect page and background worker. */
export type Message =
  | { type: "scan"; entries: Entry[] }
  | { type: "status" }
  | { type: "disconnect" };

export interface ScanReply {
  toasts: Toast[];
}

export interface Status {
  connected: boolean;
  name: string | null;
  submitted: number;
  lastSubmitted: string | null;
  skipped: number;
  base: string;
  lang: "en" | "ja";
}

/** Sent by the anyRiichi connect page (externally_connectable). */
export interface ConnectMessage {
  type: "anyriichi:connect";
  token: string;
  name: string;
  lang: string;
}
