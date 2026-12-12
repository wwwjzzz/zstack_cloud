"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, setUnauthorizedHandler } from "@/lib/client-api";
import { DEMO_ENDPOINT } from "@/lib/demo-user";

const LINKS = [
  { href: "/", label: "Обзор" },
  { href: "/catalog", label: "Каталог" },
  { href: "/services", label: "Мои услуги" },
];

type Me = { accountName: string; endpoint: string };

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

  return (
    <div className="min-h-full md:grid md:grid-cols-[250px_1fr]">
      <aside className="flex flex-col border-b border-line bg-ink/80 px-5 py-6 md:min-h-full md:border-r md:border-b-0">
        <Link href="/" className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center bg-copper text-ink">
            <span className="block h-4 w-4 border-2 border-ink border-t-0 border-l-0" />
          </span>
          <span>
            <span className="block font-mono text-[11px] tracking-[0.22em] text-copper uppercase">
              ZStack
            </span>
            <span className="block text-sm text-paper">Портал услуг</span>
          </span>
        </Link>
        <nav className="mt-8 flex gap-2 md:flex-col">
          {LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-sm px-3 py-2 text-sm ${
                  active ? "bg-panel-2 text-paper" : "text-muted hover:text-paper"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-6 md:mt-auto">
          <p className="truncate font-mono text-xs text-paper">{me?.accountName ?? "…"}</p>
          <p className="truncate text-xs text-muted">
            {me?.endpoint === DEMO_ENDPOINT ? "Локальное облако" : me?.endpoint}
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-3 text-sm text-copper hover:text-paper"
          >
            Выйти
          </button>
        </div>
      </aside>
      <main className="px-5 py-8 md:px-10 md:py-10">{children}</main>
    </div>
  );
}
