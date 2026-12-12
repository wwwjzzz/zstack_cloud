"use client";

import { useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ApiError, api } from "@/lib/client-api";
import { formatDate, serviceKindLabel, serviceSummary, stateLabel } from "@/lib/format";
import type { AdminDirectory } from "@/lib/types";

export function AdminUsers() {
  const [directory, setDirectory] = useState<AdminDirectory | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<AdminDirectory>("/api/admin/directory")
      .then(setDirectory)
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
      });
  }, []);

  return (
    <AppFrame>
      <h1 className="page-title">Пользователи</h1>
      <p className="mt-2 text-sm text-muted">Все учётные записи и услуги, которые они развернули.</p>
      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {!directory && !error ? <p className="mt-5 text-sm text-muted">Загрузка…</p> : null}
      {directory ? (
        <div className="mt-5 grid gap-4">
          {directory.accounts.map((account) => (
            <section key={account.accountUuid} className="card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-medium text-paper">{account.accountName}</h2>
                <p className="text-xs text-muted">
                  услуг: {account.services.length}
                  {" · "}
                  CPU {account.quota.cpu.used}/{account.quota.cpu.limit ?? "∞"}
                  {" · "}
                  память {account.quota.memoryGiB.used}/{account.quota.memoryGiB.limit ?? "∞"} ГиБ
                  {" · "}
                  диск {account.quota.diskGiB.used}/{account.quota.diskGiB.limit ?? "∞"} ГиБ
                  {" · "}
                  Ceph {account.quota.cephGiB.used}/{account.quota.cephGiB.limit ?? "∞"} ГиБ
                </p>
              </div>
              {account.services.length === 0 ? (
                <p className="mt-3 text-sm text-muted">Услуг нет.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[36rem] text-left text-sm">
                    <thead className="text-xs text-muted">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Услуга</th>
                        <th className="py-2 pr-3 font-medium">Тип</th>
                        <th className="py-2 pr-3 font-medium">Состав</th>
                        <th className="py-2 pr-3 font-medium">Состояние</th>
                        <th className="py-2 font-medium">Создана</th>
                      </tr>
                    </thead>
                    <tbody>
                      {account.services.map((service) => (
                        <tr key={service.uuid} className="border-t border-line">
                          <td className="py-2 pr-3 text-paper">{service.name}</td>
                          <td className="py-2 pr-3 text-muted">{serviceKindLabel(service.kind)}</td>
                          <td className="py-2 pr-3 text-muted">{serviceSummary(service)}</td>
                          <td className="py-2 pr-3 text-muted">{stateLabel(service.state)}</td>
                          <td className="py-2 text-muted">{formatDate(service.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      ) : null}
    </AppFrame>
  );
}
