"use client";

import { useState, useTransition } from "react";
import { setFollow } from "@/lib/actions/follow";

export interface FollowStarText {
  follow: string;
  following: string;
  followTip: string;
  unfollowTip: string;
  limit: string;
  failed: string;
}

/**
 * ★ in the top-right corner of a player page (D-068). One click toggles, optimistically. Signed out, it's a
 * link to the follow route (remembers the player through sign-in). `compact` is the side-list variant.
 */
export function FollowStar({ playerId, name, initial, signInHref, compact, t }: {
  playerId: number;
  name: string;
  initial: boolean;
  signInHref?: string; // set when signed out
  compact?: boolean;
  t: FollowStarText;
}) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const tip = (on ? t.unfollowTip : t.followTip).replace("{name}", name);
  const box = compact
    ? `inline-flex h-7 w-7 items-center justify-center rounded-md text-base ${on ? "text-[#D99A06]" : "text-[#A3A7AF]"} hover:bg-ground`
    : `inline-flex h-10 w-10 items-center justify-center rounded-[10px] border text-xl ${on ? "border-[#F1C98C] bg-[#FDF6E7] text-[#D99A06]" : "border-line-strong bg-card text-[#A3A7AF] hover:text-ink"}`;
  const label = !compact && (
    <span className={`text-[13px] ${on ? "font-semibold text-[#8A4B0B]" : "text-muted"}`}>{on ? t.following : t.follow}</span>
  );
  if (signInHref) {
    return (
      <span className="flex items-center gap-2">
        {label}
        <a href={signInHref} title={tip} aria-label={tip} className={`${box} no-underline`}>☆</a>
      </span>
    );
  }
  const toggle = () => {
    const next = !on;
    setOn(next);
    setError(null);
    start(async () => {
      const r = await setFollow(playerId, next);
      if (r.error) {
        setOn(!next);
        setError(r.error === "limit" ? t.limit : t.failed);
      }
    });
  };
  return (
    <span className="flex flex-col items-end gap-1">
      <span className="flex items-center gap-2">
        {label}
        <button type="button" onClick={toggle} disabled={pending} aria-pressed={on} title={tip} aria-label={tip} className={box}>
          {on ? "★" : "☆"}
        </button>
      </span>
      {error && <span role="alert" className="text-xs text-[#9A3412]">{error}</span>}
    </span>
  );
}
