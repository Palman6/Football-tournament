"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/matches", label: "Matches" },
  { href: "/standings", label: "Standings" },
  { href: "/stats", label: "Stats" },
  { href: "/teams", label: "Teams" },
  { href: "/news", label: "News" },
];

export function PublicNav() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="scroll-strip">
      <ul className="flex gap-1 sm:gap-2">
        {LINKS.map((l) => {
          const active = l.href === "/" ? path === "/" : path.startsWith(l.href) || (l.href === "/teams" && path.startsWith("/players"));
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={`block whitespace-nowrap border-b-[3px] px-2.5 pb-2.5 pt-2 text-[15px] font-medium sm:px-3 ${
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
  );
}
