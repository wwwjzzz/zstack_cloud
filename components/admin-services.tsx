"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ServiceIcon } from "@/components/service-icon";
import { StateMark } from "@/components/state-mark";
import { ApiError, api } from "@/lib/client-api";
import {
  formatDate,
  matchesAdminInventory,
  serviceKindLabel,
  serviceSummary,
  type ServiceKindFilter,
} from "@/lib/format";
import type { AdminDirectory, VmService } from "@/lib/types";

const KINDS: { id: ServiceKindFilter; label: string }[] = [
  { id: "all", label: "Все категории" },
  { id: "vm", label: "Сервер" },
  { id: "database", label: "База данных" },
  { id: "ceph", label: "Ceph" },
  { id: "namespace", label: "Namespace" },
];

type Row = VmService & { accountName: string };

export function AdminServices() {
  const [directory, setDirectory] = useState<AdminDirectory | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [account, setAccount] = useState("");
  const [kind, setKind] = useState<ServiceKindFilter>("all");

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

  const rows = useMemo(() => {
    if (!directory) return [];
    return directory.accounts.flatMap((item) =>
      item.services.map((service) => ({ ...service, accountName: item.accountName })),
    );
  }, [directory]);

  const visible = rows.filter((row) => matchesAdminInventory(row, { name, account, kind }));

  return (
    <AppFrame>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Услуги</h1>
        <button type="button" className="btn-ghost" onClick={() => load()}>
          Обновить
        </button>
      </header>
      <p className="mt-2 text-sm text-muted">Все развёрнутые ресурсы облака.</p>
      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {!directory && !error ? <p className="mt-5 text-sm text-muted">Загрузка…</p> : null}
      {directory ? (
        <>
          <form className="mt-4 grid gap-3 sm:grid-cols-3" onSubmit={(event) => event.preventDefault()}>
            <label className="grid gap-1 text-sm">
              <span className="text-muted">Название</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="field"
                placeholder="Часть имени"
                aria-label="Поиск по названию услуги"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-muted">Пользователь</span>
              <select
                value={account}
                onChange={(event) => setAccount(event.target.value)}
                className="field"
                aria-label="Фильтр по пользователю"
              >
                <option value="">Все пользователи</option>
                {directory.accounts.map((item) => (
                  <option key={item.accountUuid} value={item.accountName}>
                    {item.accountName}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-muted">Категория</span>
              <select
                value={kind}
                onChange={(event) => setKind(event.target.value as ServiceKindFilter)}
                className="field"
                aria-label="Фильтр по категории услуги"
              >
                {KINDS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </form>
          <p className="mt-3 text-xs text-muted">
            Показано {visible.length} из {rows.length}
          </p>
          {rows.length === 0 ? <p className="mt-4 text-sm text-muted">Развёрнутых услуг нет.</p> : null}
          {rows.length > 0 && visible.length === 0 ? (
            <p className="mt-4 text-sm text-muted">Нет услуг с таким фильтром.</p>
          ) : null}
          {visible.length > 0 ? (
            <section className="card mt-3 overflow-x-auto p-4">
              <table className="w-full min-w-[44rem] text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Услуга</th>
                    <th className="py-2 pr-3 font-medium">Пользователь</th>
                    <th className="py-2 pr-3 font-medium">Категория</th>
                    <th className="py-2 pr-3 font-medium">Состав</th>
                    <th className="py-2 pr-3 font-medium">Состояние</th>
                    <th className="py-2 font-medium">Создана</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((service) => (
                    <ServiceRow key={service.uuid} service={service} />
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}
        </>
      ) : null}
    </AppFrame>
  );
}

function ServiceRow({ service }: { service: Row }) {
  return (
    <tr className="border-t border-line">
      <td className="py-2 pr-3">
        <span className="flex items-center gap-2 text-paper">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-line bg-ink text-paper">
            <ServiceIcon name={service.kind} />
          </span>
          <Link href={`/admin/services/${service.uuid}`} className="min-w-0 hover:underline">
            {service.name}
          </Link>
        </span>
      </td>
      <td className="py-2 pr-3 text-muted">{service.accountName}</td>
      <td className="py-2 pr-3 text-muted">{serviceKindLabel(service.kind)}</td>
      <td className="py-2 pr-3 text-muted">{serviceSummary(service)}</td>
      <td className="py-2 pr-3">
        <StateMark state={service.state} />
      </td>
      <td className="py-2 text-muted">{formatDate(service.createdAt)}</td>
    </tr>
  );
}
