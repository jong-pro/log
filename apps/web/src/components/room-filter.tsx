import Link from "next/link";
import type { Dictionary } from "@/app/[lang]/dictionaries";

const chip = (on: boolean) =>
  `inline-flex h-8 items-center rounded-full border px-3 text-[13px] no-underline ${
    on ? "border-accent bg-accent-soft font-semibold text-accent-strong" : "border-line-strong bg-card text-ink"
  }`;

/** Room filter chips (lobby, length) as links, so a filtered view can be shared. */
export function RoomFilterBar({ base, lobby, length, lobbies, lengths, dict }: {
  base: string;
  lobby?: string;
  length?: "east" | "south";
  lobbies: string[];
  lengths: ("east" | "south")[];
  dict: Dictionary;
}) {
  if (lobbies.length < 2 && lengths.length < 2) return null;
  const href = (next: { room?: string; length?: string }) => {
    const q = new URLSearchParams();
    if (next.room) q.set("room", next.room);
    if (next.length) q.set("length", next.length);
    const qs = q.toString();
    return qs ? `${base}?${qs}` : base;
  };
  const lobbyName = (l: string) => dict.lobby[l as keyof Dictionary["lobby"]] ?? l;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {lobbies.length > 1 && (
          <div role="group" aria-label={dict.filter.room} className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted">{dict.filter.room}</span>
            <Link href={href({ length })} className={chip(!lobby)} aria-current={!lobby || undefined}>{dict.filter.all}</Link>
            {lobbies.map((l) => (
              <Link key={l} href={href({ room: l, length })} className={chip(lobby === l)} aria-current={lobby === l || undefined}>
                {lobbyName(l)}
              </Link>
            ))}
          </div>
        )}
        {lengths.length > 1 && (
          <div role="group" aria-label={dict.filter.length} className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted">{dict.filter.length}</span>
            <Link href={href({ room: lobby })} className={chip(!length)} aria-current={!length || undefined}>{dict.filter.all}</Link>
            {lengths.map((l) => (
              <Link key={l} href={href({ room: lobby, length: l })} className={chip(length === l)} aria-current={length === l || undefined}>
                {l === "east" ? dict.player.east : dict.player.south}
              </Link>
            ))}
          </div>
        )}
      </div>
      {(lobby || length) && <p className="m-0 text-xs text-muted">{dict.filter.note}</p>}
    </div>
  );
}
