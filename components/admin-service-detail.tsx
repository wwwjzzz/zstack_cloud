"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ServiceIcon } from "@/components/service-icon";
import { StateMark } from "@/components/state-mark";
import { ApiError, api } from "@/lib/client-api";
import { engineLabel, formatBytes, formatDate, serviceKindLabel, serviceSummary } from "@/lib/format";
import type { VmService } from "@/lib/types";

export function AdminServiceDetail({ uuid }: { uuid: string }) {
  const [service, setService] = useState<VmService | null>(null);
  const [accountName, setAccountName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ service: VmService; accountName: string }>(`/api/admin/services/${uuid}`)
      .then((data) => {
        setService(data.service);
        setAccountName(data.accountName);
      })
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
      });
  }, [uuid]);

  return (
    <AppFrame>
      <Link href="/admin/services" className="text-sm text-muted hover:text-paper">
        Услуги
      </Link>
      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {!service && !error ? <p className="mt-5 text-sm text-muted">Загрузка…</p> : null}
      {service ? (
        <article className="card mt-4 p-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line bg-ink text-paper">
              <ServiceIcon name={service.kind} />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-lg font-medium text-paper">{service.name}</h1>
              <p className="mt-0.5 text-sm text-muted">
                {serviceKindLabel(service.kind)} · {accountName}
              </p>
            </div>
            <StateMark state={service.state} />
          </div>
          <p className="mt-3 text-sm text-muted">{serviceSummary(service)}</p>
          <dl className="mt-4 grid gap-2 border-t border-line pt-4">
            <Row label="Создана" value={formatDate(service.createdAt)} />
            {service.description ? <Row label="Описание" value={service.description} /> : null}
            {service.kind === "vm" ? (
              <>
                <Row label="Образ" value={service.imageName || "—"} />
                <Row label="CPU" value={`${service.cpuNum} vCPU`} />
                <Row label="Память" value={formatBytes(service.memorySize)} />
                <Row label="Корневой диск" value={formatBytes(service.rootDiskSize ?? 0)} />
                {(service.dataDiskSize ?? 0) > 0 ? <Row label="Диск данных" value={formatBytes(service.dataDiskSize ?? 0)} /> : null}
                {(service.nics ?? []).map((nic) => (
                  <Row key={`${nic.l3NetworkUuid}-${nic.ip}`} label="Адаптер" value={`${nic.networkName || "Сеть"} · ${nic.ip || "без адреса"}`} />
                ))}
              </>
            ) : null}
            {service.kind === "database" ? (
              <>
                <Row label="Движок" value={engineLabel(service.engine)} />
                <Row label="Кластер" value={service.clusterName || "—"} />
                <Row label="Ceph" value={formatBytes(service.diskSize)} />
              </>
            ) : null}
            {service.kind === "ceph" ? (
              <>
                <Row label="Пул" value={service.poolName || "—"} />
                <Row label="Размер" value={formatBytes(service.diskSize)} />
              </>
            ) : null}
            {service.kind === "namespace" ? (
              <>
                <Row label="Кластер" value={service.clusterName || "—"} />
                <Row label="CPU" value={`${service.cpuNum} vCPU`} />
                <Row label="Память" value={formatBytes(service.memorySize)} />
              </>
            ) : null}
          </dl>
          <p className="mt-4 text-sm text-muted">Карточка администратора только для просмотра. Запуск и удаление остаются у владельца.</p>
        </article>
      ) : null}
    </AppFrame>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-paper">{value}</dd>
    </div>
  );
}
