"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ApiError, api } from "@/lib/client-api";
import { quotaHint } from "@/lib/quota";
import type { Catalog, VmService } from "@/lib/types";

export function CephForm() {
  const router = useRouter();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [cephPoolUuid, setCephPoolUuid] = useState("");
  const [cephGiB, setCephGiB] = useState(20);

  useEffect(() => {
    api<Catalog>("/api/catalog")
      .then((data) => {
        setCatalog(data);
        setCephPoolUuid((current) => current || data.cephPools[0]?.uuid || "");
        const remaining = data.quota.cephGiB.remaining;
        setCephGiB((current) => (remaining < 1 ? 0 : Math.min(Math.max(1, current), remaining)));
      })
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
      });
  }, []);

  const quota = catalog?.quota;
  const pool = catalog?.cephPools.find((item) => item.uuid === cephPoolUuid);
  const ready = Boolean(catalog && quota && name.trim() && pool && cephGiB >= 1 && cephGiB <= quota.cephGiB.remaining);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      await api<{ service: VmService }>("/api/services", {
        method: "POST",
        body: JSON.stringify({ kind: "ceph", name, cephPoolUuid, cephGiB }),
      });
      router.push("/services");
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
    } finally {
      setPending(false);
    }
  }

  const missing = catalog && catalog.cephPools.length === 0;

  return (
    <AppFrame>
      <Link href="/catalog" className="text-sm text-muted hover:text-paper">
        Каталог
      </Link>
      <h1 className="page-title mt-2">Место в Ceph</h1>
      <p className="mt-2 text-sm text-muted">Том создаётся в хранилище. Размер не больше остатка квоты Ceph.</p>

      {!catalog && !error ? <p className="mt-5 text-sm text-muted">Загрузка…</p> : null}
      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {missing ? <p className="mt-5 text-sm text-muted">В облаке нет локального хранилища Ceph.</p> : null}

      {catalog && quota && !missing ? (
        <form onSubmit={(event) => void onSubmit(event)} className="mt-5 grid gap-3">
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted">Имя тома</span>
            <input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="field"
              maxLength={255}
              placeholder="backup"
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted"> Хранилище ceph</span>
            <select className="field" required value={cephPoolUuid} onChange={(event) => setCephPoolUuid(event.target.value)}>
              {catalog.cephPools.map((item) => (
                <option key={item.uuid} value={item.uuid}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm sm:max-w-xs">
            <span className="text-muted">Размер, ГиБ</span>
            <input
              className="field"
              type="number"
              min={quota.cephGiB.remaining > 0 ? 1 : 0}
              max={Math.max(0, quota.cephGiB.remaining)}
              step={1}
              required
              disabled={quota.cephGiB.remaining < 1}
              value={cephGiB}
              onChange={(event) => setCephGiB(Number(event.target.value))}
            />
            <span className="text-xs text-muted">{quotaHint(quota.cephGiB, "ГиБ")}</span>
          </label>
          {quota.cephGiB.remaining < 1 ? <p className="text-sm text-danger">Квота Ceph исчерпана.</p> : null}
          <div className="mt-2 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">
              <span className="text-paper">{name.trim() || "Без имени"}</span>
              {" · "}
              {pool?.name ?? "хранилище не выбрано"}
              {" · "}
              <span className="font-mono text-tide">{cephGiB} ГиБ</span>
            </p>
            <button type="submit" className="btn-primary shrink-0" disabled={!ready || pending}>
              {pending ? "Выделяем…" : "Выделить"}
            </button>
          </div>
        </form>
      ) : null}
    </AppFrame>
  );
}
