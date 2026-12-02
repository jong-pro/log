import Link from "next/link";
import { privacy } from "@/lib/privacy-content";

export function SiteFooter({ lang }: { lang: string }) {
  return (
    <footer className="mx-auto flex max-w-[1200px] gap-4 px-6 pt-4 pb-10 text-xs text-muted">
      <span>© anyRiichi</span>
      <Link href={`/${lang}/privacy`} className="text-muted no-underline hover:text-ink hover:underline">
        {privacy[lang === "ja" ? "ja" : "en"].title}
      </Link>
    </footer>
  );
}
