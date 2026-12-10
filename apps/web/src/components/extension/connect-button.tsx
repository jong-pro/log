"use client";

import { useState } from "react";
import { createExtensionToken, discardExtensionToken } from "@/lib/actions/extension";
import { Notice, primaryButton } from "@/components/auth/ui";

interface ChromeRuntime {
  sendMessage: (id: string, msg: unknown, cb: (reply: unknown) => void) => void;
  lastError?: { message?: string };
}

/** The Android app's WebMessageListener object (apps/android ConnectActivity), injected for this origin only. */
interface AndroidBridge {
  postMessage: (msg: string) => void;
  onmessage: ((event: { data: string }) => void) | null;
}

export type ConnectTarget = { kind: "extension"; id: string } | { kind: "android" };

/** Hands the token to the extension (externally_connectable) or Android app, calling back with its ok. */
function handOver(target: ConnectTarget, msg: object, done: (ok: boolean) => void): boolean {
  if (target.kind === "android") {
    const bridge = (globalThis as { JongProAndroid?: AndroidBridge }).JongProAndroid;
    if (!bridge?.postMessage) return false;
    bridge.onmessage = (event) => {
      let ok = false;
      try {
        ok = !!(JSON.parse(event.data) as { ok?: boolean }).ok;
      } catch {}
      done(ok);
    };
    bridge.postMessage(JSON.stringify(msg));
    return true;
  }
  const runtime = (globalThis as { chrome?: { runtime?: ChromeRuntime } }).chrome?.runtime;
  if (!runtime?.sendMessage) return false;
  runtime.sendMessage(target.id, msg, (reply) => done(!runtime.lastError && !!(reply as { ok?: boolean } | undefined)?.ok));
  return true;
}

/** Creates a token and hands it to the extension or Android app that opened this page. */
export function ConnectButton({ target, name, lang, t }: {
  target: ConnectTarget;
  name: string;
  lang: string;
  t: { connect: string; connecting: string; connected: string; connectedApp: string; failed: string };
}) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const connect = async () => {
    setState("busy");
    const { token } = await createExtensionToken(target.kind === "android" ? "Android" : "Chrome");
    if (!token) return setState("failed");
    const sent = handOver(target, { type: "anyriichi:connect", token, name, lang }, (ok) => {
      if (ok) setState("done");
      else void discardExtensionToken(token).then(() => setState("failed"));
    });
    if (!sent) {
      await discardExtensionToken(token);
      setState("failed");
    }
  };
  if (state === "done") return <Notice tone="ok">{target.kind === "android" ? t.connectedApp : t.connected}</Notice>;
  return (
    <div className="flex flex-col gap-3">
      <button type="button" className={`${primaryButton} self-start`} disabled={state === "busy"} onClick={connect}>
        {state === "busy" ? t.connecting : t.connect}
      </button>
      {state === "failed" && <Notice tone="error">{t.failed}</Notice>}
    </div>
  );
}
