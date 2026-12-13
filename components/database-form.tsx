"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ApiError, api } from "@/lib/client-api";
import { engineLabel } from "@/lib/format";
import { quotaHint } from "@/lib/quota";
import type { Catalog, VmService } from "@/lib/types";

export function DatabaseForm() {
  const router = useRouter();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [clusterUuid, setClusterUuid] = useState("");
  const [cephPoolUuid, setCephPoolUuid] = useState("");
  const [cephGiB, setCephGiB] = useState(20);

  useEffect(() => {
    api<Catalog>("/api/catalog")
      .then((data) => {
        setCatalog(data);
        setClusterUuid((current) => current || data.clusters[0]?.uuid || "");
        setCephPoolUuid((current) => current || data.cephPools[0]?.uuid || "");
        const remaining = data.quota.cephGiB.remaining;
        setCephGiB((current) => (remaining < 1 ? 0 : Math.min(Math.max(1, current), remaining)));
      })
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
      });
  }, []);

  const quota = catalog?.quota;
  const cluster = catalog?.clusters.find((item) => item.uuid === clusterUuid);
  const pool = catalog?.cephPools.find((item) => item.uuid === cephPoolUuid);
  const ready = Boolean(
    catalog &&
      quota &&
      name.trim() &&
      cluster &&
      pool &&
      cephGiB >= 1 &&
      cephGiB <= quota.cephGiB.remaining,
  );

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      await api<{ service: VmService }>("/api/services", {
        method: "POST",
        body: JSON.stringify({
          kind: "database",
          name,
          clusterUuid,
          cephPoolUuid,
          cephGiB,
        }),
      });
      router.push("/services");
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
    } finally {
      setPending(false);
    }
  }

  const missing = catalog && (catalog.clusters.length === 0 || catalog.cephPools.length === 0);

  return (
    <AppFrame>
      <Link href="/catalog" className="text-sm text-muted hover:text-paper">
        Каталог
      </Link>
      <h1 className="page-title mt-2">База данных</h1>
      <p className="mt-2 text-sm text-muted">
        У настоящего узла ZStack нет API базы. Заказ работает в локальном облаке, где кластеры уже созданы.
      </p>

      {!catalog && !error ? <p className="mt-5 text-sm text-muted">Загрузка…</p> : null}
      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {missing ? (
        <p className="mt-5 text-sm text-muted">В облаке нет готового кластера PostgreSQL, ClickHouse или хранилища Ceph.</p>
      ) : null}

      {catalog && quota && !missing ? (
        <form onSubmit={(event) => void onSubmit(event)} className="mt-5 grid gap-3">
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted">Имя базы</span>
            <input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="field"
              maxLength={255}
              placeholder="app-db"
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted">Кластер</span>
            <select className="field" required value={clusterUuid} onChange={(event) => setClusterUuid(event.target.value)}>
              {catalog.clusters.map((item) => (
                <option key={item.uuid} value={item.uuid}>
                  {engineLabel(item.engine)} · {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted">Хранилище Ceph</span>
            <select className="field" required value={cephPoolUuid} onChange={(event) => setCephPoolUuid(event.target.value)}>
              {catalog.cephPools.map((item) => (
                <option key={item.uuid} value={item.uuid}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm sm:max-w-xs">
            <span className="text-muted">Место в Ceph, ГиБ</span>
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
              {cluster ? `${engineLabel(cluster.engine)} · ${cluster.name}` : "кластер не выбран"}
              {" · "}
              <span className="font-mono text-tide">Ceph {cephGiB} ГиБ</span>
              {pool ? ` · ${pool.name}` : ""}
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
