import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import "./globals.css";
import { siteName } from "@/lib/data";

// The fonts are downloaded when the site is built and served from the site itself,
// so a page does not wait on a second server before it can show text.
const barlow = Barlow({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-barlow", display: "swap" });
const barlowCondensed = Barlow_Condensed({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-barlow-condensed", display: "swap" });

export const metadata: Metadata = {
  title: { default: siteName(), template: `%s | ${siteName()}` },
  description: "Fixtures, live scores, standings, stats and news.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#35206a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${barlow.variable} ${barlowCondensed.variable}`}>
      {/* Browser extensions (Grammarly and the like) add their own attributes to <body> before the page starts.
          That is harmless, so React is told not to report it as an error. It covers this one tag only. */}
      <body className="min-h-screen" suppressHydrationWarning>{children}</body>
    </html>
  );
}
