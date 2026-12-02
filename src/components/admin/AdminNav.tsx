"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ADMIN_NAV } from "@/lib/admin/resources";
import { createClient } from "@/lib/supabase/client";

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="scroll-strip">
      <ul className="flex gap-1">
        {ADMIN_NAV.map((l) => {
          const active = l.href === "/admin" ? path === "/admin" : path.startsWith(l.href) || (l.href === "/admin/schedule" && path.startsWith("/admin/live"));
          return (
            <li key={l.href}>
              <Link href={l.href} aria-current={active ? "page" : undefined}
                className={`block whitespace-nowrap border-b-[3px] px-2.5 pb-2 pt-1.5 text-sm font-medium ${active ? "border-saffron text-pitch-ink" : "border-transparent text-pitch-ink/70 hover:text-pitch-ink"}`}>
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SignOutButton({ className = "" }: { className?: string }) {
  const router = useRouter();
  return (
    <button className={className} onClick={async () => { await createClient().auth.signOut(); router.replace("/admin/login"); router.refresh(); }}>
      Sign out
    </button>
  );
}
