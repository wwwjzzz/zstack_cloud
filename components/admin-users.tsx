"use client";

import { useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ApiError, api } from "@/lib/client-api";
import { formatDate, serviceKindLabel, serviceSummary, stateLabel } from "@/lib/format";
import type { AccountQuotaInput, AdminAccount, AdminDirectory } from "@/lib/types";

export function AdminUsers() {
  const [directory, setDirectory] = useState<AdminDirectory | null>(null);
  const [error, setError] = useState("");

  function load() {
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
        <h1 className="page-title">Пользователи</h1>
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
        <div className="mt-5 grid gap-4">
          {directory.accounts.map((account) => (
            <section key={account.accountUuid} className="card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-medium text-paper">{account.accountName}</h2>
                <QuotaEditor account={account} onSaved={load} />
                <p className="w-full text-xs text-muted">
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

function QuotaEditor({ account, onSaved }: { account: AdminAccount; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [cpu, setCpu] = useState("");
  const [memory, setMemory] = useState("");
  const [disk, setDisk] = useState("");
  const [ceph, setCeph] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  function openEditor() {
    setCpu(limitField(account.quota.cpu.limit));
    setMemory(limitField(account.quota.memoryGiB.limit));
    setDisk(limitField(account.quota.diskGiB.limit));
    setCeph(limitField(account.quota.cephGiB.limit));
    setError("");
    setOpen(true);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    let input: AccountQuotaInput;
    try {
      input = {
        cpu: parseLimit(cpu),
        memoryGiB: parseLimit(memory),
        diskGiB: parseLimit(disk),
        cephGiB: parseLimit(ceph),
      };
    } catch {
      setError("Укажите целое число или оставьте поле пустым");
      return;
    }
    setPending(true);
    try {
      await api(`/api/admin/accounts/${account.accountUuid}/quota`, {
        method: "PUT",
        body: JSON.stringify(input),
      });
      setOpen(false);
      onSaved();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось сохранить квоту");
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="btn-ghost" onClick={openEditor}>
        Квота
      </button>
    );
  }

  return (
    <form onSubmit={(event) => void save(event)} className="grid w-full gap-2 sm:grid-cols-2">
      <QuotaField label="CPU" value={cpu} onChange={setCpu} />
      <QuotaField label="Память, ГиБ" value={memory} onChange={setMemory} />
      <QuotaField label="Диск, ГиБ" value={disk} onChange={setDisk} />
      <QuotaField label="Ceph, ГиБ" value={ceph} onChange={setCeph} />
      <p className="text-xs text-muted sm:col-span-2">Пустое поле снимает лимит. Число не меньше уже занятого.</p>
      {error ? (
        <p role="alert" className="text-sm text-danger sm:col-span-2">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Сохраняем…" : "Сохранить квоту"}
        </button>
        <button type="button" className="btn-ghost" disabled={pending} onClick={() => setOpen(false)}>
          Отмена
        </button>
      </div>
    </form>
  );
}

function QuotaField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="text-muted">{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} className="field" inputMode="numeric" />
    </label>
  );
}

function limitField(limit: number | null): string {
  return limit === null ? "" : String(limit);
}

function parseLimit(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^[1-9]\d*$/.test(trimmed)) throw new Error("limit");
  return Number(trimmed);
}
