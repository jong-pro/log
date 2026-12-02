"use client";

import { useEffect, useRef } from "react";
import { applyFollowIntent } from "@/lib/actions/follow";

export function ApplyFollow({ lang }: { lang: string }) {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void applyFollowIntent(lang);
  }, [lang]);
  return <p className="text-muted">…</p>;
}
