"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ServiceIcon } from "@/components/service-icon";
import { ApiError, api } from "@/lib/client-api";
import { formatDate, matchesServiceFilter, serviceSummary, stateLabel, type ServiceKindFilter, type ServiceStateFilter } from "@/lib/format";
import type { VmService } from "@/lib/types";

export function ServiceList() {
  const [services, setServices] = useState<VmService[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [confirmUuid, setConfirmUuid] = useState("");
  const [kind, setKind] = useState<ServiceKindFilter>("all");
  const [stateFilter, setStateFilter] = useState<ServiceStateFilter>("all");

  const load = useCallback(() => {
    setError("");
    api<{ services: VmService[] }>("/api/services")
      .then((data) => setServices(data.services))
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
      });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function run(uuid: string, action: "start" | "stop" | "delete") {
    setError("");
    setNotice("");
    setBusy(uuid);
    try {
      if (action === "delete") {
        await api(`/api/services/${uuid}`, { method: "DELETE" });
        setConfirmUuid("");
      } else {
        await api(`/api/services/${uuid}/actions`, {
          method: "POST",
          body: JSON.stringify({ action }),
        });
      }
      load();
    } catch (caught) {
      if (caught instanceof ApiError && caught.pending) setNotice(caught.message);
      else if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
    } finally {
      setBusy("");
    }
  }

  return (
    <AppFrame>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Услуги</h1>
        <div className="flex gap-2">
          <button type="button" onClick={() => load()} className="btn-ghost">
            Обновить
          </button>
          <Link href="/catalog" className="btn-primary">
            Создать
          </Link>
        </div>
      </header>
      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-4 text-sm text-tide">
          {notice}
        </p>
      ) : null}
      <FilterBar
        kind={kind}
        state={stateFilter}
        onKind={setKind}
        onState={setStateFilter}
      />
      {!services ? <p className="mt-5 text-sm text-muted">Загрузка…</p> : null}
      {services && services.length === 0 ? (
        <p className="mt-5 text-sm text-muted">
          Услуг нет.{" "}
          <Link href="/catalog" className="text-tide hover:text-paper">
            Открыть каталог
          </Link>
        </p>
      ) : null}
      {services && services.length > 0 && services.filter((service) => matchesServiceFilter(service, kind, stateFilter)).length === 0 ? (
        <p className="mt-5 text-sm text-muted">Нет услуг с таким фильтром.</p>
      ) : null}
      {services && services.length > 0 ? (
        <ul className="mt-5 grid gap-3">
          {services.filter((service) => matchesServiceFilter(service, kind, stateFilter)).map((service) => {
            const locked = busy === service.uuid;
            const confirming = confirmUuid === service.uuid;
            return (
              <li key={service.uuid} className="card px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line bg-ink text-paper">
                    <ServiceIcon name={service.kind} />
                  </span>
                  <Link href={`/services/${service.uuid}`} className="min-w-0 flex-1 truncate text-sm text-paper hover:underline">
                    {service.name}
                  </Link>
                  <span
                    className={`shrink-0 text-sm ${service.state === "Running" || service.state === "Active" ? "text-sage" : "text-muted"}`}
                  >
                    {stateLabel(service.state)}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-muted">
                  {serviceSummary(service)}
                  {service.description ? ` · ${service.description}` : ""} · {formatDate(service.createdAt)}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {service.kind === "vm" && service.state === "Stopped" ? (
                    <button type="button" className="btn-ghost" disabled={locked} onClick={() => void run(service.uuid, "start")}>
                      Запустить
                    </button>
                  ) : null}
                  {service.kind === "vm" && service.state === "Running" ? (
                    <button type="button" className="btn-ghost" disabled={locked} onClick={() => void run(service.uuid, "stop")}>
                      Остановить
                    </button>
                  ) : null}
                  {confirming ? (
                    <>
                      <button type="button" className="btn-danger" disabled={locked} onClick={() => void run(service.uuid, "delete")}>
                        Удалить
                      </button>
                      <button type="button" className="btn-ghost" disabled={locked} onClick={() => setConfirmUuid("")}>
                        Отмена
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn-ghost" disabled={locked} onClick={() => setConfirmUuid(service.uuid)}>
                      Удалить
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </AppFrame>
  );
}

const KIND_FILTERS: { id: ServiceKindFilter; label: string }[] = [
  { id: "all", label: "Все" },
  { id: "vm", label: "Сервер" },
  { id: "database", label: "База" },
  { id: "ceph", label: "Ceph" },
  { id: "namespace", label: "Namespace" },
];

const STATE_FILTERS: { id: ServiceStateFilter; label: string }[] = [
  { id: "all", label: "Любое" },
  { id: "running", label: "Работает" },
  { id: "stopped", label: "Остановлена" },
  { id: "active", label: "Активен" },
];

function FilterBar({
  kind,
  state,
  onKind,
  onState,
}: {
  kind: ServiceKindFilter;
  state: ServiceStateFilter;
  onKind: (value: ServiceKindFilter) => void;
  onState: (value: ServiceStateFilter) => void;
}) {
  return (
    <div className="mt-4 grid gap-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Тип услуги">
        {KIND_FILTERS.map((item) => (
          <FilterButton key={item.id} pressed={kind === item.id} onClick={() => onKind(item.id)}>
            {item.label}
          </FilterButton>
        ))}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Состояние">
        {STATE_FILTERS.map((item) => (
          <FilterButton key={item.id} pressed={state === item.id} onClick={() => onState(item.id)}>
            {item.label}
          </FilterButton>
        ))}
      </div>
    </div>
  );
}

function FilterButton({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 text-sm ${pressed ? "bg-paper text-white" : "border border-line bg-panel text-muted"}`}
    >
      {children}
    </button>
  );
}
