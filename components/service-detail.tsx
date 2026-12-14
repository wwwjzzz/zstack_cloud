"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ServiceIcon } from "@/components/service-icon";
import { StateMark } from "@/components/state-mark";
import { ApiError, api } from "@/lib/client-api";
import { engineLabel, formatBytes, formatDate, serviceKindLabel } from "@/lib/format";
import { quotaHint } from "@/lib/quota";
import type { Catalog, ResourceQuota, VmService } from "@/lib/types";

const GIB = 1024 ** 3;

export function ServiceDetail({ uuid }: { uuid: string }) {
  const router = useRouter();
  const [service, setService] = useState<VmService | null>(null);
  const [quota, setQuota] = useState<ResourceQuota | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [resizeCpu, setResizeCpu] = useState(0);
  const [resizeMemoryGiB, setResizeMemoryGiB] = useState(0);
  const [resizeDiskGiB, setResizeDiskGiB] = useState(0);
  const [resizeDataDiskGiB, setResizeDataDiskGiB] = useState(0);
  const [resizeCephGiB, setResizeCephGiB] = useState(0);
  const [networks, setNetworks] = useState<Catalog["networks"]>([]);
  const [nicNetwork, setNicNetwork] = useState("");
  const [detachNetwork, setDetachNetwork] = useState("");
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [newDiskGiB, setNewDiskGiB] = useState(10);

  useEffect(() => {
    api<{ service: VmService }>(`/api/services/${uuid}`)
      .then((data) => {
        setService(data.service);
        setEditName(data.service.name);
        setEditDescription(data.service.description);
        syncResizeFields(data.service);
      })
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
      });
    api<{ quota: ResourceQuota }>("/api/quota")
      .then((data) => setQuota(data.quota))
      .catch(() => setQuota(null));
    api<Catalog>("/api/catalog")
      .then((data) => setNetworks(data.networks))
      .catch(() => setNetworks([]));
  }, [uuid]);

  function syncResizeFields(current: VmService) {
    setResizeCpu(current.cpuNum);
    setResizeMemoryGiB(Math.max(1, Math.round(current.memorySize / GIB)));
    setResizeDiskGiB(Math.max(1, Math.round((current.rootDiskSize ?? 0) / GIB)));
    setResizeDataDiskGiB(Math.max(1, Math.round((current.dataDiskSize ?? 0) / GIB)));
    setResizeCephGiB(Math.max(1, Math.round(current.diskSize / GIB)));
  }

  async function run(action: "start" | "stop" | "delete" | "reboot") {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (action === "delete") {
        await api(`/api/services/${uuid}`, { method: "DELETE" });
        router.replace("/services");
        router.refresh();
        return;
      }
      await api(`/api/services/${uuid}/actions`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      const data = await api<{ service: VmService }>(`/api/services/${uuid}`);
      setService(data.service);
    } catch (caught) {
      if (caught instanceof ApiError && caught.pending) setNotice(caught.message);
      else if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitResize() {
    if (!service) return;
    setError("");
    setNotice("");
    setBusy(true);
    const body: Record<string, unknown> = { action: "resize" };
    if (service.kind === "vm") {
      if (resizeCpu > service.cpuNum) body.cpuNum = resizeCpu;
      const memoryGiB = Math.round(service.memorySize / GIB);
      if (resizeMemoryGiB > memoryGiB) body.memoryGiB = resizeMemoryGiB;
      const rootGiB = Math.round((service.rootDiskSize ?? 0) / GIB);
      if (resizeDiskGiB > rootGiB) body.diskGiB = resizeDiskGiB;
      const dataGiB = Math.round((service.dataDiskSize ?? 0) / GIB);
      if (dataGiB > 0 && resizeDataDiskGiB > dataGiB) body.dataDiskGiB = resizeDataDiskGiB;
    } else if (service.kind === "namespace") {
      if (resizeCpu > service.cpuNum) body.cpuNum = resizeCpu;
      const memoryGiB = Math.round(service.memorySize / GIB);
      if (resizeMemoryGiB > memoryGiB) body.memoryGiB = resizeMemoryGiB;
    } else {
      const cephGiB = Math.round(service.diskSize / GIB);
      if (resizeCephGiB > cephGiB) body.cephGiB = resizeCephGiB;
    }
    try {
      const data = await api<{ service: VmService }>(`/api/services/${uuid}/actions`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (data.service) {
        setService(data.service);
        syncResizeFields(data.service);
      } else {
        const refreshed = await api<{ service: VmService }>(`/api/services/${uuid}`);
        setService(refreshed.service);
        syncResizeFields(refreshed.service);
      }
      const refreshedQuota = await api<{ quota: ResourceQuota }>("/api/quota");
      setQuota(refreshedQuota.quota);
      setNotice("Ресурсы увеличены");
    } catch (caught) {
      if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitNic(l3NetworkUuid: string) {
    if (!l3NetworkUuid) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const data = await api<{ service: VmService }>(`/api/services/${uuid}/actions`, {
        method: "POST",
        body: JSON.stringify({ action: "attach-nic", l3NetworkUuid }),
      });
      if (data.service) setService(data.service);
      else {
        const refreshed = await api<{ service: VmService }>(`/api/services/${uuid}`);
        setService(refreshed.service);
      }
      setNicNetwork("");
      setNotice("Сетевой адаптер добавлен");
    } catch (caught) {
      if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitDetach(l3NetworkUuid: string) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const data = await api<{ service: VmService }>(`/api/services/${uuid}/actions`, {
        method: "POST",
        body: JSON.stringify({ action: "detach-nic", l3NetworkUuid }),
      });
      if (data.service) setService(data.service);
      else {
        const refreshed = await api<{ service: VmService }>(`/api/services/${uuid}`);
        setService(refreshed.service);
      }
      setDetachNetwork("");
      setNotice("Сетевой адаптер удалён");
    } catch (caught) {
      if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitRename() {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const data = await api<{ service: VmService }>(`/api/services/${uuid}/actions`, {
        method: "POST",
        body: JSON.stringify({ action: "rename", name: editName, description: editDescription }),
      });
      if (data.service) {
        setService(data.service);
        setEditName(data.service.name);
        setEditDescription(data.service.description);
      }
      setNotice("Название сохранено");
    } catch (caught) {
      if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitDisk() {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const data = await api<{ service: VmService }>(`/api/services/${uuid}/actions`, {
        method: "POST",
        body: JSON.stringify({ action: "add-disk", diskGiB: newDiskGiB }),
      });
      if (data.service) {
        setService(data.service);
        syncResizeFields(data.service);
      }
      const refreshedQuota = await api<{ quota: ResourceQuota }>("/api/quota");
      setQuota(refreshedQuota.quota);
      setNotice("Диск данных добавлен");
    } catch (caught) {
      if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  const rows = service ? detailRows(service) : [];
  const attached = new Set((service?.nics ?? []).map((nic) => nic.l3NetworkUuid));
  const freeNetworks = networks.filter((network) => !attached.has(network.uuid));
  const selectedNetwork = freeNetworks.some((network) => network.uuid === nicNetwork)
    ? nicNetwork
    : (freeNetworks[0]?.uuid ?? "");
  const nicReady = service?.kind === "vm" && (service.state === "Running" || service.state === "Stopped");
  const resizeReady = service && quota ? canSubmitResize(service, quota, resizeCpu, resizeMemoryGiB, resizeDiskGiB, resizeDataDiskGiB, resizeCephGiB) : false;

  return (
    <AppFrame>
      <Link href="/services" className="text-sm text-muted hover:text-paper">
        Услуги
      </Link>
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
      {!service && !error ? <p className="mt-5 text-sm text-muted">Загрузка…</p> : null}
      {service ? (
        <article className="card mt-4 p-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-ink text-paper">
              <ServiceIcon name={service.kind} />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-lg font-medium text-paper">{service.name}</h1>
              <p className="mt-0.5 text-sm text-muted">{serviceKindLabel(service.kind)}</p>
            </div>
            <StateMark state={service.state} />
          </div>
          <dl className="mt-4 grid gap-2 border-t border-line pt-4">
            {rows.map((row) => (
              <div key={row.label} className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3 text-sm">
                <dt className="text-muted">{row.label}</dt>
                <dd className="min-w-0 break-words text-paper">{row.value}</dd>
              </div>
            ))}
          </dl>
          {service.kind === "vm" && (service.state === "Stopped" || service.state === "Running") ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {service.state === "Stopped" ? (
                <button type="button" className="btn-ghost" disabled={busy} onClick={() => void run("start")}>
                  Запустить
                </button>
              ) : (
                <>
                  <button type="button" className="btn-ghost" disabled={busy} onClick={() => void run("stop")}>
                    Остановить
                  </button>
                  <button type="button" className="btn-ghost" disabled={busy} onClick={() => void run("reboot")}>
                    Перезагрузить
                  </button>
                </>
              )}
            </div>
          ) : null}
          <form
            className="mt-4 grid gap-2 border-t border-line pt-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submitRename();
            }}
          >
            <h2 className="text-sm font-medium text-paper">Название</h2>
            <label className="grid gap-1 text-sm">
              <span className="text-muted">Имя</span>
              <input className="field" value={editName} onChange={(event) => setEditName(event.target.value)} maxLength={255} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-muted">Описание</span>
              <input
                className="field"
                value={editDescription}
                onChange={(event) => setEditDescription(event.target.value)}
                maxLength={2048}
              />
            </label>
            <button type="submit" className="btn-ghost w-fit" disabled={busy || !editName.trim()}>
              Сохранить
            </button>
          </form>
          {service.kind === "vm" ? (
            <section className="mt-4 border-t border-line pt-4">
              <h2 className="text-sm font-medium text-paper">Сетевые адаптеры</h2>
              <ul className="mt-2 grid gap-2">
                {(service.nics ?? []).map((nic) => {
                  const canDetach = nicReady && (service.nics?.length ?? 0) > 1;
                  const confirmingNic = detachNetwork === nic.l3NetworkUuid;
                  return (
                    <li key={`${nic.l3NetworkUuid}-${nic.ip}`} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="min-w-0 text-paper">
                        {nic.networkName || "Сеть"}
                        <span className="text-muted"> · {nic.ip || "без адреса"}</span>
                      </span>
                      {canDetach && confirmingNic ? (
                        <>
                          <button
                            type="button"
                            className="btn-danger"
                            disabled={busy}
                            onClick={() => void submitDetach(nic.l3NetworkUuid)}
                          >
                            Удалить адаптер
                          </button>
                          <button type="button" className="btn-ghost" disabled={busy} onClick={() => setDetachNetwork("")}>
                            Отмена
                          </button>
                        </>
                      ) : null}
                      {canDetach && !confirmingNic ? (
                        <button
                          type="button"
                          className="btn-ghost"
                          disabled={busy}
                          onClick={() => setDetachNetwork(nic.l3NetworkUuid)}
                        >
                          Удалить адаптер
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {(service.nics ?? []).length === 0 ? <p className="mt-2 text-sm text-muted">Адаптеров нет.</p> : null}
              {nicReady && freeNetworks.length > 0 ? (
                <form
                  className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submitNic(selectedNetwork);
                  }}
                >
                  <label className="grid gap-1 text-sm">
                    <span className="text-muted">Новая сеть</span>
                    <select
                      className="field"
                      value={selectedNetwork}
                      aria-label="Сеть для нового адаптера"
                      onChange={(event) => setNicNetwork(event.target.value)}
                    >
                      {freeNetworks.map((network) => (
                        <option key={network.uuid} value={network.uuid}>
                          {network.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="submit" className="btn-primary" disabled={busy || !selectedNetwork}>
                    {busy ? "Сохраняем…" : "Добавить адаптер"}
                  </button>
                </form>
              ) : null}
              {nicReady && freeNetworks.length === 0 ? (
                <p className="mt-2 text-sm text-muted">Других доступных сетей нет.</p>
              ) : null}
              {!nicReady ? (
                <p className="mt-2 text-sm text-muted">Добавить адаптер можно у работающего или остановленного сервера.</p>
              ) : null}
            </section>
          ) : null}
          {service && quota ? (
            <section className="mt-4 border-t border-line pt-4">
              <h2 className="text-sm font-medium text-paper">Увеличить ресурсы</h2>
              {service.kind === "vm" && service.state !== "Stopped" ? (
                <p className="mt-2 text-sm text-muted">Остановите сервер, чтобы изменить CPU, память или диск.</p>
              ) : null}
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {service.kind === "vm" ? (
                  <>
                    <ResizeField
                      label="CPU"
                      hint={quotaHint(quota.cpu, "vCPU")}
                      value={resizeCpu}
                      min={service.cpuNum}
                      max={service.cpuNum + quota.cpu.remaining}
                      disabled={service.state !== "Stopped"}
                      onChange={setResizeCpu}
                    />
                    <ResizeField
                      label="Память, ГиБ"
                      hint={quotaHint(quota.memoryGiB, "ГиБ")}
                      value={resizeMemoryGiB}
                      min={Math.round(service.memorySize / GIB)}
                      max={Math.round(service.memorySize / GIB) + quota.memoryGiB.remaining}
                      disabled={service.state !== "Stopped"}
                      onChange={setResizeMemoryGiB}
                    />
                    <ResizeField
                      label="Корневой диск, ГиБ"
                      hint={quotaHint(quota.diskGiB, "ГиБ")}
                      value={resizeDiskGiB}
                      min={Math.max(1, Math.round((service.rootDiskSize ?? 0) / GIB))}
                      max={Math.max(1, Math.round((service.rootDiskSize ?? 0) / GIB)) + quota.diskGiB.remaining}
                      disabled={service.state !== "Stopped"}
                      onChange={setResizeDiskGiB}
                    />
                    {(service.dataDiskSize ?? 0) > 0 ? (
                      <ResizeField
                        label="Диск данных, ГиБ"
                        hint={quotaHint(quota.diskGiB, "ГиБ")}
                        value={resizeDataDiskGiB}
                        min={Math.max(1, Math.round((service.dataDiskSize ?? 0) / GIB))}
                        max={
                          Math.max(1, Math.round((service.dataDiskSize ?? 0) / GIB)) + quota.diskGiB.remaining
                        }
                        disabled={service.state !== "Stopped"}
                        onChange={setResizeDataDiskGiB}
                      />
                    ) : (
                      <label className="grid gap-1.5 text-sm">
                        <span className="text-muted">Новый диск данных, ГиБ</span>
                        <input
                          className="field"
                          type="number"
                          min={1}
                          max={Math.max(1, quota.diskGiB.remaining)}
                          step={1}
                          value={newDiskGiB}
                          onChange={(event) => setNewDiskGiB(Number(event.target.value))}
                        />
                        <span className="text-xs text-muted">{quotaHint(quota.diskGiB, "ГиБ")}</span>
                        <button
                          type="button"
                          className="btn-ghost w-fit"
                          disabled={busy || newDiskGiB < 1 || newDiskGiB > quota.diskGiB.remaining}
                          onClick={() => void submitDisk()}
                        >
                          Добавить диск
                        </button>
                      </label>
                    )}
                  </>
                ) : null}
                {service.kind === "namespace" ? (
                  <>
                    <ResizeField
                      label="CPU"
                      hint={quotaHint(quota.cpu, "vCPU")}
                      value={resizeCpu}
                      min={service.cpuNum}
                      max={service.cpuNum + quota.cpu.remaining}
                      onChange={setResizeCpu}
                    />
                    <ResizeField
                      label="Память, ГиБ"
                      hint={quotaHint(quota.memoryGiB, "ГиБ")}
                      value={resizeMemoryGiB}
                      min={Math.round(service.memorySize / GIB)}
                      max={Math.round(service.memorySize / GIB) + quota.memoryGiB.remaining}
                      onChange={setResizeMemoryGiB}
                    />
                  </>
                ) : null}
                {service.kind === "database" || service.kind === "ceph" ? (
                  <ResizeField
                    label="Ceph, ГиБ"
                    hint={quotaHint(quota.cephGiB, "ГиБ")}
                    value={resizeCephGiB}
                    min={Math.max(1, Math.round(service.diskSize / GIB))}
                    max={Math.max(1, Math.round(service.diskSize / GIB)) + quota.cephGiB.remaining}
                    onChange={setResizeCephGiB}
                  />
                ) : null}
              </div>
              <button
                type="button"
                className="btn-primary mt-3"
                disabled={busy || !resizeReady}
                onClick={() => void submitResize()}
              >
                {busy ? "Сохраняем…" : "Увеличить"}
              </button>
            </section>
          ) : null}
          <section className="mt-4 border-t border-line pt-4">
            <h2 className="text-sm font-medium text-paper">{service.kind === "vm" ? "Удаление сервера" : "Удаление"}</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {confirming ? (
                <>
                  <button type="button" className="btn-danger" disabled={busy} onClick={() => void run("delete")}>
                    {service.kind === "vm" ? "Удалить сервер" : "Удалить"}
                  </button>
                  <button type="button" className="btn-ghost" disabled={busy} onClick={() => setConfirming(false)}>
                    Отмена
                  </button>
                </>
              ) : (
                <button type="button" className="btn-ghost" disabled={busy} onClick={() => setConfirming(true)}>
                  {service.kind === "vm" ? "Удалить сервер" : "Удалить"}
                </button>
              )}
            </div>
          </section>
        </article>
      ) : null}
    </AppFrame>
  );
}

function ResizeField({
  label,
  hint,
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const cappedMax = Math.max(min, max);
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="text-muted">{label}</span>
      <input
        className="field"
        type="number"
        min={min}
        max={cappedMax}
        step={1}
        disabled={disabled || cappedMax < min}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="text-xs text-muted">{hint}</span>
    </label>
  );
}

function canSubmitResize(
  service: VmService,
  quota: ResourceQuota,
  cpu: number,
  memoryGiB: number,
  diskGiB: number,
  dataDiskGiB: number,
  cephGiB: number,
): boolean {
  if (service.kind === "vm") {
    if (service.state !== "Stopped") return false;
    const memoryCurrent = Math.round(service.memorySize / GIB);
    const rootCurrent = Math.round((service.rootDiskSize ?? 0) / GIB);
    const dataCurrent = Math.round((service.dataDiskSize ?? 0) / GIB);
    const deltaCpu = cpu - service.cpuNum;
    const deltaMemory = memoryGiB - memoryCurrent;
    const deltaDisk = diskGiB - rootCurrent + (dataCurrent > 0 ? dataDiskGiB - dataCurrent : 0);
    if (deltaCpu <= 0 && deltaMemory <= 0 && deltaDisk <= 0) return false;
    if (deltaCpu > quota.cpu.remaining || deltaMemory > quota.memoryGiB.remaining || deltaDisk > quota.diskGiB.remaining) {
      return false;
    }
    return true;
  }
  if (service.kind === "namespace") {
    const memoryCurrent = Math.round(service.memorySize / GIB);
    const deltaCpu = cpu - service.cpuNum;
    const deltaMemory = memoryGiB - memoryCurrent;
    if (deltaCpu <= 0 && deltaMemory <= 0) return false;
    if (deltaCpu > quota.cpu.remaining || deltaMemory > quota.memoryGiB.remaining) return false;
    return true;
  }
  if (service.kind === "database" || service.kind === "ceph") {
    const current = Math.round(service.diskSize / GIB);
    const delta = cephGiB - current;
    if (delta <= 0) return false;
    if (delta > quota.cephGiB.remaining) return false;
    return true;
  }
  return false;
}

function detailRows(service: VmService): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [
    { label: "Создана", value: formatDate(service.createdAt) },
  ];
  if (service.description) rows.push({ label: "Описание", value: service.description });
  if (service.kind === "vm") {
    rows.push(
      { label: "Образ", value: service.imageName || "—" },
      { label: "CPU", value: `${service.cpuNum} vCPU` },
      { label: "Память", value: formatBytes(service.memorySize) },
      { label: "Корневой диск", value: formatBytes(service.rootDiskSize ?? 0) },
    );
    if ((service.dataDiskSize ?? 0) > 0) rows.push({ label: "Диск данных", value: formatBytes(service.dataDiskSize ?? 0) });
  }
  if (service.kind === "database") {
    rows.push(
      { label: "Движок", value: engineLabel(service.engine) },
      { label: "Кластер", value: service.clusterName || "—" },
      { label: "Ceph", value: formatBytes(service.diskSize) },
    );
  }
  if (service.kind === "ceph") {
    rows.push(
      { label: "Пул", value: service.poolName || "—" },
      { label: "Размер", value: formatBytes(service.diskSize) },
    );
  }
  if (service.kind === "namespace") {
    rows.push(
      { label: "Кластер", value: service.clusterName || "—" },
      { label: "CPU", value: `${service.cpuNum} vCPU` },
      { label: "Память", value: formatBytes(service.memorySize) },
    );
  }
  return rows;
}
