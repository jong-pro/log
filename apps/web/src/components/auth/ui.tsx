import type { ReactNode } from "react";

export const inputClass =
  "h-11 rounded-lg border border-line-strong bg-card px-3 font-normal outline-none focus:border-accent focus:ring-2 focus:ring-accent/30";
export const primaryButton =
  "h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60";
export const secondaryButton =
  "h-11 rounded-lg border border-line-strong bg-card px-4 text-sm font-semibold text-ink hover:bg-ground disabled:opacity-60";

export function Card({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3.5 rounded-xl border border-line bg-card p-5 sm:p-6">{children}</div>;
}

export function Notice({ tone, children }: { tone: "info" | "warn" | "error" | "ok"; children: ReactNode }) {
  const cls = {
    info: "bg-accent-soft text-accent-strong",
    ok: "bg-accent-soft text-accent-strong",
    warn: "bg-orange-soft text-orange-ink",
    error: "bg-danger-soft text-danger-ink",
  }[tone];
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`m-0 rounded-lg px-3 py-2.5 text-sm ${cls}`}>
      {children}
    </p>
  );
}

/** Centred single-column page used by sign-in and the first-login flow. */
export function NarrowPage({ width = "max-w-[440px]", children }: { width?: string; children: ReactNode }) {
  return (
    <main className="flex justify-center px-4 py-10 sm:py-12">
      <div className={`flex w-full ${width} flex-col gap-4`}>{children}</div>
    </main>
  );
}
