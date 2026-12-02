import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";
import { privacy } from "@/lib/privacy-content";

/** Minimal inline markup: **bold** and `code`. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
    part.startsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong>
      : part.startsWith("`") ? <code key={i} className="rounded bg-sunken px-1 text-[0.9em]">{part.slice(1, -1)}</code>
      : <Fragment key={i}>{part}</Fragment>,
  );
}

const pick = (lang: string) => privacy[lang === "ja" ? "ja" : "en"];

export async function generateMetadata({ params }: PageProps<"/[lang]/privacy">): Promise<Metadata> {
  const { lang } = await params;
  return { title: `${pick(lang).title} · anyRiichi` };
}

/** Privacy policy (site + browser extension; the Chrome Web Store listing links here). */
export default async function PrivacyPage({ params }: PageProps<"/[lang]/privacy">) {
  const { lang } = await params;
  const p = pick(lang);
  return (
    <main className="mx-auto flex max-w-[760px] flex-col gap-4 px-6 py-10 leading-relaxed">
      <h1 className="m-0 font-display text-3xl font-bold">{p.title}</h1>
      <p className="m-0 text-sm text-muted">{p.effective}</p>
      {p.blocks.map((b, i) =>
        "h" in b ? <h2 key={i} className="mt-4 mb-0 font-display text-lg font-semibold">{b.h}</h2>
          : "p" in b ? <p key={i} className="m-0">{inline(b.p)}</p>
          : <ul key={i} className="m-0 flex list-disc flex-col gap-1.5 pl-5">{b.ul.map((li, j) => <li key={j}>{inline(li)}</li>)}</ul>,
      )}
    </main>
  );
}
