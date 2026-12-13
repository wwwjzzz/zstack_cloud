"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ServiceIcon } from "@/components/service-icon";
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
      <header className="flex items-center justify-between gap-3">
        <h1 className="page-title">Обзор</h1>
        <Link href="/catalog" className="btn-primary">
          Выбрать услугу
        </Link>
      </header>
      <p className="mt-2 text-sm text-muted">
        {services ? `${services.length} · ${running} работают · ${stopped} остановлены` : "Загрузка…"}
      </p>

      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <section className="card mt-5 divide-y divide-line">
        <Meter label="CPU" unit="vCPU" window={account?.quota.cpu} />
        <Meter label="Память" unit="ГиБ" window={account?.quota.memoryGiB} />
        <Meter label="Диск" unit="ГиБ" window={account?.quota.diskGiB} />
        <Meter label="Ceph" unit="ГиБ" window={account?.quota.cephGiB} />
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
          <ul className="mt-3 grid gap-3">
            {recent.map((service) => (
              <li key={service.uuid} className="card flex items-center gap-3 px-4 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line bg-ink text-paper">
                  <ServiceIcon name={service.kind} />
                </span>
                <Link href={`/services/${service.uuid}`} className="min-w-0 flex-1 hover:underline">
                  <p className="truncate text-sm text-paper">{service.name}</p>
                  <p className="mt-0.5 truncate font-mono text-xs text-muted">{serviceSummary(service)}</p>
                </Link>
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
        ? `${used} ${unit}, без лимита`
        : `${used} из ${limit} ${unit}`;

  return (
    <div className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-paper">{label}</p>
        <p className="font-mono text-xs text-muted">{summary}</p>
      </div>
      <div
        className="mt-2 h-1 overflow-hidden rounded-full bg-line"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuenow={used ?? 0}
        {...(limit === null ? {} : { "aria-valuemax": limit })}
        aria-valuetext={summary}
      >
        <div className="h-full rounded-full bg-tide" style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  );
}
