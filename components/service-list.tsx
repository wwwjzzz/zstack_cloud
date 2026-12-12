"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ApiError, api } from "@/lib/client-api";
import { formatDate, serviceSummary, stateLabel } from "@/lib/format";
import type { VmService } from "@/lib/types";

export function ServiceList() {
  const [services, setServices] = useState<VmService[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [confirmUuid, setConfirmUuid] = useState("");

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
      {!services ? <p className="mt-5 text-sm text-muted">Загрузка…</p> : null}
      {services && services.length === 0 ? (
        <p className="mt-5 text-sm text-muted">
          Услуг нет.{" "}
          <Link href="/catalog" className="text-tide hover:text-paper">
            Открыть каталог
          </Link>
        </p>
      ) : null}
      {services && services.length > 0 ? (
        <ul className="mt-5 grid gap-3">
          {services.map((service) => {
            const locked = busy === service.uuid;
            const confirming = confirmUuid === service.uuid;
            return (
              <li key={service.uuid} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-medium text-paper">{service.name}</h2>
                    <p className="mt-1 text-sm text-muted">{serviceSummary(service)}</p>
                    {service.description ? <p className="mt-1 truncate text-sm text-muted">{service.description}</p> : null}
                    <p className="mt-1 text-xs text-muted">{formatDate(service.createdAt)}</p>
                  </div>
                  <span
                    className={`shrink-0 text-sm ${service.state === "Running" || service.state === "Active" ? "text-sage" : "text-muted"}`}
                  >
                    {stateLabel(service.state)}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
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
