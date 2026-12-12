"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, setUnauthorizedHandler } from "@/lib/client-api";
import { DEMO_ENDPOINT } from "@/lib/demo-user";

const USER_LINKS = [
  { href: "/", label: "Обзор" },
  { href: "/catalog", label: "Каталог" },
  { href: "/services", label: "Услуги" },
];

const ADMIN_LINKS = [
  { href: "/admin", label: "Пользователи" },
  { href: "/admin/resources", label: "Ресурсы" },
];

type Me = { accountName: string; endpoint: string; role?: "admin" | "user" };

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

  const cloud = me?.endpoint === DEMO_ENDPOINT ? "Локальное облако" : me?.endpoint;
  const links = me?.role === "admin" ? ADMIN_LINKS : USER_LINKS;

  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-10 border-b border-line bg-ink/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
          <div className="flex items-center justify-between gap-3">
            <Link href="/" className="text-sm font-semibold tracking-tight text-paper">
              ZStack
            </Link>
            <button type="button" onClick={() => void logout()} className="text-sm text-muted hover:text-paper sm:hidden">
              Выйти
            </button>
          </div>
          <nav className="flex gap-1">
            {links.map((link) => {
              const active = link.href === "/admin" ? pathname === "/admin" : pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-md px-3 py-1.5 text-sm ${
                    active ? "bg-panel-2 text-paper" : "text-muted hover:text-paper"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
          {me ? (
            <p className="truncate text-xs text-muted sm:hidden">
              {me.accountName}
              {cloud ? ` · ${cloud}` : ""}
            </p>
          ) : null}
          <div className="hidden min-w-0 items-center gap-3 sm:ml-auto sm:flex">
            <p className="truncate text-sm text-muted">
              <span className="text-paper">{me?.accountName ?? "…"}</span>
              {cloud ? <span> · {cloud}</span> : null}
            </p>
            <button type="button" onClick={() => void logout()} className="shrink-0 text-sm text-tide hover:text-paper">
              Выйти
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-6">{children}</main>
    </div>
  );
}
