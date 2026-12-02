import type { Metadata } from "next";
import { Inter, Space_Grotesk, Noto_Sans_JP } from "next/font/google";
import { locales } from "@/lib/i18n";
import { getDictionary } from "./dictionaries";
import { SiteHeader } from "@/components/site-header";
import { themeScript } from "@/lib/theme";
import { SiteAnalytics } from "@/components/site-analytics";
import { SiteFooter } from "@/components/site-footer";
import "../globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const grotesk = Space_Grotesk({ variable: "--font-grotesk", subsets: ["latin"] });
const notoJp = Noto_Sans_JP({ variable: "--font-noto-jp", weight: ["400", "500", "700"], preload: false });

export async function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata(): Promise<Metadata> {
  const dict = await getDictionary();
  return { title: dict.meta.title, description: dict.meta.description };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  return (
    <html lang={lang} suppressHydrationWarning className={`${inter.variable} ${grotesk.variable} ${notoJp.variable} h-full antialiased`}>
      <head>
        {/* Sets html[data-theme] before first paint (D-069). */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full bg-ground font-sans text-ink">
        <SiteHeader lang={lang} />
        {children}
        <SiteFooter lang={lang} />
        <SiteAnalytics />
      </body>
    </html>
  );
}
