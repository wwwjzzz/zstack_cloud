"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, setUnauthorizedHandler } from "@/lib/client-api";

const USER_LINKS = [
  { href: "/", label: "Обзор" },
  { href: "/catalog", label: "Каталог" },
  { href: "/services", label: "Услуги" },
];

const ADMIN_LINKS = [
  { href: "/admin", label: "Пользователи" },
  { href: "/admin/services", label: "Услуги" },
  { href: "/admin/resources", label: "Ресурсы" },
];

type Me = {
  accountName: string;
  endpoint: string;
  role?: "admin" | "user";
  loginMethod?: "account" | "domain";
  domain?: string | null;
};

export function AppFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  setUnauthorizedHandler(() => router.replace("/login"));

  useEffect(() => {
    api<Me>("/api/auth/me")
      .then(setMe)
      .catch(() => setMe(null));
  }, []);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const who = me?.loginMethod === "domain" && me.domain ? `${me.accountName}@${me.domain}` : me?.accountName;
  const links = me?.role === "admin" ? ADMIN_LINKS : USER_LINKS;
  const home = me?.role === "admin" ? "/admin" : "/";

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[13.5rem_minmax(0,1fr)]">
      <aside className="border-b border-line bg-panel md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:border-r md:border-b-0">
        <div className="flex items-center justify-between gap-3 px-4 py-4">
          <Link href={home} className="text-base font-semibold tracking-tight text-paper">
            ZStack
          </Link>
          <button type="button" onClick={() => void logout()} className="text-sm text-tide md:hidden">
            Выйти
          </button>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible md:px-3 md:pb-0">
          {links.map((link) => {
            const active = isCurrent(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`shrink-0 rounded-xl px-3 py-2 text-sm ${
                  active ? "bg-copper font-semibold text-white" : "text-paper hover:bg-panel-2"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto hidden px-4 py-4 md:block">
          <p className="truncate text-sm text-paper">{who ?? "…"}</p>
          <button type="button" onClick={() => void logout()} className="mt-2 text-sm text-tide">
            Выйти
          </button>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8">{children}</main>
    </div>
  );
}

function isCurrent(pathname: string, href: string): boolean {
  if (href === "/" || href === "/admin") return pathname === href;
  if (href === "/catalog") return pathname.startsWith("/catalog") || pathname.startsWith("/deploy");
  return pathname === href || pathname.startsWith(`${href}/`);
}
