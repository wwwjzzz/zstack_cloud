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

  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-10 bg-[#f3f4f5]/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
          <Link href={me?.role === "admin" ? "/admin" : "/"} className="text-sm font-semibold tracking-tight text-paper">
            ZStack
          </Link>
          <nav className="flex flex-wrap gap-1">
            {links.map((link) => {
              const active = link.href === "/admin" ? pathname === "/admin" : pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-md px-3 py-1.5 text-sm ${
                    active ? "bg-paper text-white" : "text-muted hover:text-paper"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-3">
            <p className="truncate text-sm text-muted">{who ?? "…"}</p>
            <button type="button" onClick={() => void logout()} className="shrink-0 text-sm text-tide hover:text-paper">
              Выйти
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 py-6">{children}</main>
    </div>
  );
}
