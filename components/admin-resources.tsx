"use client";

import { useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ApiError, api } from "@/lib/client-api";
import { capacityWarning, serviceKindLabel, serviceResourceUse, sumServiceResources, type ServiceResourceUse } from "@/lib/format";
import { StateMark } from "@/components/state-mark";
import Link from "next/link";
import type { AdminDirectory, QuotaWindow, VmService } from "@/lib/types";

const RESOURCES = [
  { key: "cpu", label: "CPU", unit: "vCPU" },
  { key: "memoryGiB", label: "Память", unit: "ГиБ" },
  { key: "diskGiB", label: "Диск", unit: "ГиБ" },
  { key: "cephGiB", label: "Ceph", unit: "ГиБ" },
] as const;

const SERVICE_KINDS = ["vm", "database", "ceph", "namespace"] as const;

type ServiceRow = ServiceResourceUse & {
  uuid: string;
  name: string;
  accountName: string;
  state: string;
};

export function AdminResources() {
  const [directory, setDirectory] = useState<AdminDirectory | null>(null);
  const [error, setError] = useState("");

  function load() {
    setError("");
    api<AdminDirectory>("/api/admin/directory")
      .then(setDirectory)
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
      });
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <AppFrame>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Ресурсы</h1>
        <button type="button" className="btn-ghost" onClick={() => load()}>
          Обновить
        </button>
      </header>
      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {!directory && !error ? <p className="mt-5 text-sm text-muted">Загрузка…</p> : null}
      {directory ? (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {RESOURCES.map((resource) => (
              <Diagram key={resource.key} label={resource.label} unit={resource.unit} window={directory.capacity[resource.key]} />
            ))}
          </div>
          <section className="card mt-5 overflow-x-auto p-4">
            <h2 className="text-sm font-medium text-paper">Облако</h2>
            <table className="mt-3 w-full min-w-[32rem] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="py-2 pr-3 font-medium">Ресурс</th>
                  <th className="py-2 pr-3 font-medium">Всего</th>
                  <th className="py-2 pr-3 font-medium">Выделено</th>
                  <th className="py-2 pr-3 font-medium">Свободно</th>
                  <th className="py-2 font-medium">Доля</th>
                </tr>
              </thead>
              <tbody>
                {RESOURCES.map((resource) => {
                  const window = directory.capacity[resource.key];
                  const total = window.limit ?? 0;
                  const free = Math.max(0, total - window.used);
                  return (
                    <tr key={resource.key} className="border-t border-line">
                      <td className="py-2 pr-3 text-paper">{resource.label}</td>
                      <td className="py-2 pr-3 font-mono text-muted">
                        {total} {resource.unit}
                      </td>
                      <td className="py-2 pr-3 font-mono text-paper">
                        {window.used} {resource.unit}
                      </td>
                      <td className="py-2 pr-3 font-mono text-muted">
                        {free} {resource.unit}
                      </td>
                      <td className="py-2 font-mono text-muted">{share(window)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
          {capacityWarning(
            directory.accounts.map((account) => account.quota),
            directory.capacity,
          ).length > 0 ? (
            <p role="status" className="mt-4 text-sm text-danger">
              {capacityWarning(
                directory.accounts.map((account) => account.quota),
                directory.capacity,
              ).join(" ")}
            </p>
          ) : null}
          <section className="card mt-4 overflow-x-auto p-4">
            <h2 className="text-sm font-medium text-paper">По пользователям</h2>
            <table className="mt-3 w-full min-w-[40rem] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="py-2 pr-3 font-medium">Пользователь</th>
                  <th className="py-2 pr-3 font-medium">Услуг</th>
                  <th className="py-2 pr-3 font-medium">CPU</th>
                  <th className="py-2 pr-3 font-medium">Память</th>
                  <th className="py-2 pr-3 font-medium">Диск</th>
                  <th className="py-2 font-medium">Ceph</th>
                </tr>
              </thead>
              <tbody>
                {directory.accounts.map((account) => (
                  <tr key={account.accountUuid} className="border-t border-line">
                    <td className="py-2 pr-3 text-paper">{account.accountName}</td>
                    <td className="py-2 pr-3 font-mono text-muted">{account.services.length}</td>
                    <td className="py-2 pr-3 font-mono text-muted">{pair(account.quota.cpu)}</td>
                    <td className="py-2 pr-3 font-mono text-muted">{pair(account.quota.memoryGiB)}</td>
                    <td className="py-2 pr-3 font-mono text-muted">{pair(account.quota.diskGiB)}</td>
                    <td className="py-2 font-mono text-muted">{pair(account.quota.cephGiB)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {SERVICE_KINDS.map((kind) => (
            <ServiceUsageTable key={kind} kind={kind} rows={servicesOf(directory, kind)} />
          ))}
        </>
      ) : null}
    </AppFrame>
  );
}

function Diagram({ label, unit, window }: { label: string; unit: string; window: QuotaWindow }) {
  const ratio = share(window);
  return (
    <article className="card flex flex-col items-center px-3 py-3">
      <h2 className="text-sm text-paper">{label}</h2>
      <div
        className="relative mt-2 size-20"
        role="img"
        aria-label={`${label}: выделено ${window.used} из ${window.limit ?? "без лимита"} ${unit}`}
      >
        <div
          className="size-full rounded-full"
          style={{
            background: `conic-gradient(#1c1f23 0deg ${ratio * 3.6}deg, #e1e3e6 ${ratio * 3.6}deg 360deg)`,
          }}
        />
        <div className="absolute inset-[0.7rem] flex items-center justify-center rounded-full bg-panel">
          <span className="font-mono text-sm text-paper">{ratio}%</span>
        </div>
      </div>
      <p className="mt-3 text-center font-mono text-sm text-paper">
        {window.used}
        <span className="text-muted"> / {window.limit ?? "∞"}</span>
      </p>
      <p className="text-xs text-muted">{unit}</p>
    </article>
  );
}

function share(window: QuotaWindow): number {
  if (!window.limit || window.limit <= 0) return 0;
  return Math.min(100, Math.round((window.used / window.limit) * 100));
}

function pair(window: QuotaWindow): string {
  return `${window.used}/${window.limit ?? "∞"}`;
}

function servicesOf(directory: AdminDirectory, kind: (typeof SERVICE_KINDS)[number]): ServiceRow[] {
  return directory.accounts
    .flatMap((account) =>
      account.services
        .filter((service) => service.kind === kind)
        .map((service) => serviceRow(account.accountName, service)),
    )
    .sort((a, b) => a.accountName.localeCompare(b.accountName, "ru") || a.name.localeCompare(b.name, "ru"));
}

function serviceRow(accountName: string, service: VmService): ServiceRow {
  return {
    uuid: service.uuid,
    name: service.name,
    accountName,
    state: service.state,
    ...serviceResourceUse(service),
  };
}

function ServiceUsageTable({ kind, rows }: { kind: (typeof SERVICE_KINDS)[number]; rows: ServiceRow[] }) {
  const total = sumServiceResources(rows);
  return (
    <section className="card mt-4 overflow-x-auto p-4">
      <h2 className="text-sm font-medium text-paper">{serviceKindLabel(kind)}</h2>
      {rows.length === 0 ? <p className="mt-3 text-sm text-muted">Услуг нет.</p> : null}
      <table className="mt-3 w-full min-w-[40rem] text-left text-sm">
        <thead className="text-xs text-muted">
          <tr>
            <th className="py-2 pr-3 font-medium">Услуга</th>
            <th className="py-2 pr-3 font-medium">Пользователь</th>
            <th className="py-2 pr-3 font-medium">Состояние</th>
            <th className="py-2 pr-3 font-medium">CPU</th>
            <th className="py-2 pr-3 font-medium">Память</th>
            <th className="py-2 pr-3 font-medium">Диск</th>
            <th className="py-2 font-medium">Ceph</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.uuid} className="border-t border-line">
              <td className="py-2 pr-3 text-paper">
                <Link href={`/admin/services/${row.uuid}`} className="hover:underline">
                  {row.name}
                </Link>
              </td>
              <td className="py-2 pr-3 text-muted">{row.accountName}</td>
              <td className="py-2 pr-3">
                <StateMark state={row.state} />
              </td>
              <UsageCells row={row} />
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-line">
            <td className="py-2 pr-3 font-medium text-paper">Итого</td>
            <td className="py-2 pr-3 text-muted">{rows.length}</td>
            <td className="py-2 pr-3" />
            <UsageCells row={total} strong />
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

function UsageCells({ row, strong }: { row: ServiceResourceUse; strong?: boolean }) {
  const tone = strong ? "font-mono font-medium text-paper" : "font-mono text-muted";
  return (
    <>
      <td className={`py-2 pr-3 ${tone}`}>{row.cpu}</td>
      <td className={`py-2 pr-3 ${tone}`}>{row.memoryGiB}</td>
      <td className={`py-2 pr-3 ${tone}`}>{row.diskGiB}</td>
      <td className={`py-2 ${tone}`}>{row.cephGiB}</td>
    </>
  );
}
