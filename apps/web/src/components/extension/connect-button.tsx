"use client";

import { useState } from "react";
import { createExtensionToken, discardExtensionToken } from "@/lib/actions/extension";
import { Notice, primaryButton } from "@/components/auth/ui";

interface ChromeRuntime {
  sendMessage: (id: string, msg: unknown, cb: (reply: unknown) => void) => void;
  lastError?: { message?: string };
}

/** Creates a token and hands it to the extension (externally_connectable) that opened this page. */
export function ConnectButton({ extId, name, lang, t }: {
  extId: string;
  name: string;
  lang: string;
  t: { connect: string; connecting: string; connected: string; failed: string };
}) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const connect = async () => {
    setState("busy");
    const runtime = (globalThis as { chrome?: { runtime?: ChromeRuntime } }).chrome?.runtime;
    const { token } = await createExtensionToken("Chrome");
    if (!token || !runtime?.sendMessage) {
      if (token) await discardExtensionToken(token);
      return setState("failed");
    }
    runtime.sendMessage(extId, { type: "anyriichi:connect", token, name, lang }, (reply) => {
      const ok = !runtime.lastError && (reply as { ok?: boolean } | undefined)?.ok;
      if (ok) setState("done");
      else void discardExtensionToken(token).then(() => setState("failed"));
    });
  };
  if (state === "done") return <Notice tone="ok">{t.connected}</Notice>;
  return (
    <div className="flex flex-col gap-3">
      <button type="button" className={`${primaryButton} self-start`} disabled={state === "busy"} onClick={connect}>
        {state === "busy" ? t.connecting : t.connect}
      </button>
      {state === "failed" && <Notice tone="error">{t.failed}</Notice>}
    </div>
  );
}
