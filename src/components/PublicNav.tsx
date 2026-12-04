"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** `short` is the label under the icon in the phone's bottom bar; `icon` is drawn on a 24 x 24 grid. */
const LINKS = [
  { href: "/", label: "Home", short: "Home", icon: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /><path d="M10 20v-6h4v6" /></> },
  { href: "/matches", label: "Matches", short: "Matches", icon: <><path d="M8 4h8v5a4 4 0 0 1-8 0Z" /><path d="M8 5H5v1a3 3 0 0 0 3 3M16 5h3v1a3 3 0 0 1-3 3" /><path d="M12 13v4M8.5 20h7M10 17h4" /></> },
  { href: "/standings", label: "Standings", short: "Table", icon: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 9.5h16M4 14.5h16M9.5 9.5V20" /></> },
  { href: "/stats", label: "Stats", short: "Stats", icon: <><path d="M4 20h16" /><path d="M7 20v-7M12 20V5M17 20v-10" /></> },
  { href: "/teams", label: "Teams", short: "Teams", icon: <><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 12 0" /><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 14.3A6 6 0 0 1 21 20" /></> },
  { href: "/news", label: "News", short: "News", icon: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 8.5h8M8 12h8M8 15.5h5" /></> },
];

const isActive = (href: string, path: string) =>
  href === "/" ? path === "/" : path.startsWith(href) || (href === "/teams" && path.startsWith("/players"));

/** The main menu: a strip of tabs in the header on wider screens, a bar of icons along the bottom on a phone. */
export function PublicNav() {
  const path = usePathname();
  return (
    <>
      <nav aria-label="Main" className="scroll-strip hidden sm:block">
        <ul className="flex gap-2">
          {LINKS.map((l) => {
            const active = isActive(l.href, path);
            return (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  className={`block whitespace-nowrap border-b-[3px] px-3 pb-2.5 pt-2 text-[15px] font-medium ${
                    active ? "border-saffron text-pitch-ink" : "border-transparent text-pitch-ink/70 hover:text-pitch-ink"
                  }`}
                >
                  {l.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgb(0_0_0/0.08)] sm:hidden">
        <ul className="grid grid-cols-6">
          {LINKS.map((l) => {
            const active = isActive(l.href, path);
            return (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center gap-0.5 pb-1.5 pt-2 text-[11px] font-medium ${active ? "text-pitch dark:text-saffron" : "text-muted"}`}
                >
                  <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{l.icon}</svg>
                  {l.short}
                  <span aria-hidden className={`h-[3px] w-7 rounded-full ${active ? "bg-pitch dark:bg-saffron" : "bg-transparent"}`} />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
