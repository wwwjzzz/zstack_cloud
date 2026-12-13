"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ApiError, api } from "@/lib/client-api";
import { quotaHint } from "@/lib/quota";
import type { Catalog, VmService } from "@/lib/types";

const NAMESPACE_NAME = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;

export function NamespaceForm() {
  const router = useRouter();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [clusterUuid, setClusterUuid] = useState("");
  const [cpu, setCpu] = useState(1);
  const [memoryGiB, setMemoryGiB] = useState(2);

  useEffect(() => {
    api<Catalog>("/api/catalog")
      .then((data) => {
        setCatalog(data);
        setClusterUuid((current) => current || data.kubernetesClusters[0]?.uuid || "");
        setCpu((current) => clamp(current, data.quota.cpu.remaining));
        setMemoryGiB((current) => clamp(current, data.quota.memoryGiB.remaining));
      })
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
      });
  }, []);

  const quota = catalog?.quota;
  const cluster = catalog?.kubernetesClusters.find((item) => item.uuid === clusterUuid);
  const trimmed = name.trim();
  const ready = Boolean(
    catalog &&
      quota &&
      cluster &&
      NAMESPACE_NAME.test(trimmed) &&
      trimmed.length <= 63 &&
      cpu >= 1 &&
      cpu <= quota.cpu.remaining &&
      memoryGiB >= 1 &&
      memoryGiB <= quota.memoryGiB.remaining,
  );

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      await api<{ service: VmService }>("/api/services", {
        method: "POST",
        body: JSON.stringify({ kind: "namespace", name: trimmed, clusterUuid, cpuNum: cpu, memoryGiB }),
      });
      router.push("/services");
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
    } finally {
      setPending(false);
    }
  }

  const missing = catalog && catalog.kubernetesClusters.length === 0;

  return (
    <AppFrame>
      <Link href="/catalog" className="text-sm text-muted hover:text-paper">
        Каталог
      </Link>
      <h1 className="page-title mt-2">Namespace</h1>
      <p className="mt-2 text-sm text-muted">
        У настоящего узла ZStack нет API Kubernetes namespace. Заказ работает в локальном облаке, где кластеры уже созданы.
      </p>
      <p className="mt-2 text-sm text-muted">Имя — латиница в нижнем регистре.</p>

      {!catalog && !error ? <p className="mt-5 text-sm text-muted">Загрузка…</p> : null}
      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {missing ? <p className="mt-5 text-sm text-muted">В облаке нет кластера Kubernetes.</p> : null}

      {catalog && quota && !missing ? (
        <form onSubmit={(event) => void onSubmit(event)} className="mt-5 grid gap-3">
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted">Имя namespace</span>
            <input
              className="field"
              required
              maxLength={63}
              pattern="[a-z0-9]([-a-z0-9]*[a-z0-9])?"
              placeholder="app"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted">Кластер</span>
            <select className="field" required value={clusterUuid} onChange={(event) => setClusterUuid(event.target.value)}>
              {catalog.kubernetesClusters.map((item) => (
                <option key={item.uuid} value={item.uuid}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm">
              <span className="text-muted">CPU</span>
              <input
                className="field"
                type="number"
                min={quota.cpu.remaining > 0 ? 1 : 0}
                max={Math.max(0, quota.cpu.remaining)}
                step={1}
                required
                disabled={quota.cpu.remaining < 1}
                value={cpu}
                onChange={(event) => setCpu(Number(event.target.value))}
              />
              <span className="text-xs text-muted">{quotaHint(quota.cpu, "vCPU")}</span>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="text-muted">Память, ГиБ</span>
              <input
                className="field"
                type="number"
                min={quota.memoryGiB.remaining > 0 ? 1 : 0}
                max={Math.max(0, quota.memoryGiB.remaining)}
                step={1}
                required
                disabled={quota.memoryGiB.remaining < 1}
                value={memoryGiB}
                onChange={(event) => setMemoryGiB(Number(event.target.value))}
              />
              <span className="text-xs text-muted">{quotaHint(quota.memoryGiB, "ГиБ")}</span>
            </label>
          </div>
          {quota.cpu.remaining < 1 || quota.memoryGiB.remaining < 1 ? (
            <p className="text-sm text-danger">Квота CPU или памяти исчерпана.</p>
          ) : null}
          <div className="mt-2 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">
              <span className="text-paper">{trimmed || "без имени"}</span>
              {" · "}
              {cluster?.name ?? "кластер не выбран"}
              {" · "}
              <span className="font-mono text-tide">
                {cpu} vCPU · {memoryGiB} ГиБ
              </span>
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

function clamp(value: number, max: number): number {
  if (max < 1) return 0;
  return Math.min(Math.max(1, value), max);
}
