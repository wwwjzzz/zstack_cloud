"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ApiError, api } from "@/lib/client-api";
import { formatBytes, formatDate, stateLabel } from "@/lib/format";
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
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="kicker">Экземпляры</p>
          <h1 className="page-title">Мои услуги</h1>
        </div>
        <div className="flex gap-3">
          <button type="button" onClick={() => load()} className="btn-ghost">
            Обновить
          </button>
          <Link href="/catalog" className="btn-primary">
            Каталог
          </Link>
        </div>
      </header>
      {error ? (
        <p role="alert" className="mt-6 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-6 text-sm text-copper">
          {notice}
        </p>
      ) : null}
      {!services ? <p className="mt-8 text-sm text-muted">Загрузка…</p> : null}
      {services && services.length === 0 ? (
        <p className="mt-8 max-w-xl text-sm leading-6 text-muted">
          Развёрнутых серверов нет.{" "}
          <Link href="/catalog" className="text-copper">
            Открыть каталог
          </Link>
        </p>
      ) : null}
      {services && services.length > 0 ? (
        <div className="mt-8 overflow-x-auto border border-line">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-panel text-xs tracking-wide text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Сервер</th>
                <th className="px-4 py-3 font-medium">Состояние</th>
                <th className="px-4 py-3 font-medium">Ресурсы</th>
                <th className="px-4 py-3 font-medium">Адрес</th>
                <th className="px-4 py-3 font-medium">Создан</th>
                <th className="px-4 py-3 font-medium">Действия</th>
              </tr>
            </thead>
            <tbody>
              {services.map((service) => {
                const locked = busy === service.uuid;
                return (
                  <tr key={service.uuid} className="border-t border-line align-top">
                    <td className="px-4 py-3">
                      <p className="text-paper">{service.name}</p>
                      {service.description ? (
                        <p className="mt-1 max-w-xs text-xs text-muted">{service.description}</p>
                      ) : null}
                    </td>
                    <td className={`px-4 py-3 ${service.state === "Running" ? "text-sage" : "text-muted"}`}>
                      {stateLabel(service.state)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-paper">
                      {service.cpuNum} vCPU
                      <br />
                      {formatBytes(service.memorySize)}
                      {service.diskSize > 0 ? (
                        <>
                          <br />
                          диск {formatBytes(service.diskSize)}
                        </>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-paper">
                      {service.ips.length > 0 ? service.ips.join(", ") : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">{formatDate(service.createdAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        {service.state === "Stopped" ? (
                          <button type="button" className="btn-ghost" disabled={locked} onClick={() => void run(service.uuid, "start")}>
                            Запустить
                          </button>
                        ) : null}
                        {service.state === "Running" ? (
                          <button type="button" className="btn-ghost" disabled={locked} onClick={() => void run(service.uuid, "stop")}>
                            Остановить
                          </button>
                        ) : null}
                        {confirmUuid === service.uuid ? (
                          <button type="button" className="btn-danger" disabled={locked} onClick={() => void run(service.uuid, "delete")}>
                            Подтвердить
                          </button>
                        ) : (
                          <button type="button" className="btn-ghost" disabled={locked} onClick={() => setConfirmUuid(service.uuid)}>
                            Удалить
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </AppFrame>
  );
}
