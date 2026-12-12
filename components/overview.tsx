"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ApiError, api } from "@/lib/client-api";
import { serviceSummary, stateLabel } from "@/lib/format";
import type { ResourceQuota, VmService } from "@/lib/types";

type AccountQuota = { accountName: string; quota: ResourceQuota };

export function Overview() {
  const [services, setServices] = useState<VmService[] | null>(null);
  const [account, setAccount] = useState<AccountQuota | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ services: VmService[] }>("/api/services")
      .then((data) => setServices(data.services))
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
      });
    api<AccountQuota>("/api/quota")
      .then(setAccount)
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
      });
  }, []);

  const running = services?.filter((service) => service.state === "Running").length ?? 0;
  const stopped = services?.filter((service) => service.state === "Stopped").length ?? 0;
  const recent = services?.slice(0, 5) ?? [];

  return (
    <AppFrame>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Обзор</h1>
        <Link href="/catalog" className="btn-primary">
          Выбрать услугу
        </Link>
      </header>

      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <section className="mt-5 grid grid-cols-3 gap-2">
        <Stat label="Всего" value={services ? String(services.length) : "…"} />
        <Stat label="Работают" value={services ? String(running) : "…"} />
        <Stat label="Остановлены" value={services ? String(stopped) : "…"} />
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-medium text-paper">
          Ресурсы
          {account ? <span className="font-normal text-muted"> · {account.accountName}</span> : null}
        </h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Meter label="CPU" unit="vCPU" window={account?.quota.cpu} />
          <Meter label="Память" unit="ГиБ" window={account?.quota.memoryGiB} />
          <Meter label="Диск" unit="ГиБ" window={account?.quota.diskGiB} />
          <Meter label="Ceph" unit="ГиБ" window={account?.quota.cephGiB} />
        </div>
      </section>

      <section className="mt-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-medium text-paper">Последние услуги</h2>
          {services && services.length > 0 ? (
            <Link href="/services" className="text-sm text-tide hover:text-paper">
              Все
            </Link>
          ) : null}
        </div>
        {!services ? <p className="mt-3 text-sm text-muted">Загрузка…</p> : null}
        {services && services.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Услуг пока нет.</p>
        ) : null}
        {recent.length > 0 ? (
          <ul className="card mt-3 divide-y divide-line">
            {recent.map((service) => (
              <li key={service.uuid} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm text-paper">{service.name}</p>
                  <p className="mt-0.5 truncate font-mono text-xs text-muted">{serviceSummary(service)}</p>
                </div>
                <span
                  className={`shrink-0 text-sm ${service.state === "Running" || service.state === "Active" ? "text-sage" : "text-muted"}`}
                >
                  {stateLabel(service.state)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </AppFrame>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <article className="card px-3 py-3 sm:px-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 font-mono text-2xl text-paper">{value}</p>
    </article>
  );
}

function Meter({
  label,
  unit,
  window,
}: {
  label: string;
  unit: string;
  window?: { used: number; limit: number | null };
}) {
  const used = window?.used;
  const limit = window?.limit ?? null;
  const ratio = limit && limit > 0 && used !== undefined ? Math.min(1, used / limit) : 0;
  const summary =
    used === undefined
      ? "Загрузка…"
      : limit === null
        ? `использовано ${used} ${unit}, квота не ограничена`
        : `использовано ${used} из ${limit} ${unit}`;

  return (
    <article className="card px-3 py-3 sm:px-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 font-mono text-2xl text-paper">{used === undefined ? "…" : used}</p>
      <p className="mt-0.5 text-xs text-muted">
        {used === undefined ? "Загрузка…" : limit === null ? `${unit}, без лимита` : `использовано из ${limit} ${unit}`}
      </p>
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuenow={used ?? 0}
        {...(limit === null ? {} : { "aria-valuemax": limit })}
        aria-valuetext={summary}
      >
        <div className="h-full rounded-full bg-tide" style={{ width: `${ratio * 100}%` }} />
      </div>
    </article>
  );
}
