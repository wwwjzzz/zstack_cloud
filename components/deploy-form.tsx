"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ApiError, api } from "@/lib/client-api";
import { quotaHint } from "@/lib/quota";
import type { Catalog, ServiceKind, VmService } from "@/lib/types";

export function DeployForm({ kind }: { kind: ServiceKind }) {
  const router = useRouter();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [imageUuid, setImageUuid] = useState("");
  const [networkUuid, setNetworkUuid] = useState("");
  const [cpu, setCpu] = useState(2);
  const [memoryGiB, setMemoryGiB] = useState(4);
  const [diskGiB, setDiskGiB] = useState(40);
  const [dataDiskGiB, setDataDiskGiB] = useState(20);

  useEffect(() => {
    api<Catalog>("/api/catalog")
      .then((data) => {
        setCatalog(data);
        setImageUuid((current) => current || data.images[0]?.uuid || "");
        setNetworkUuid((current) => current || data.networks[0]?.uuid || "");
        setCpu((current) => clamp(current, data.quota.cpu.remaining));
        setMemoryGiB((current) => clamp(current, data.quota.memoryGiB.remaining));
        setDiskGiB((current) => clamp(current, data.quota.diskGiB.remaining));
        setDataDiskGiB((current) => clamp(current, data.quota.diskGiB.remaining));
      })
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
      });
  }, []);

  const quota = catalog?.quota;
  const diskTotal = diskGiB + (kind === "vm-disk" ? dataDiskGiB : 0);
  const image = catalog?.images.find((item) => item.uuid === imageUuid);
  const ready = Boolean(
    catalog &&
      quota &&
      name.trim() &&
      imageUuid &&
      networkUuid &&
      cpu >= 1 &&
      cpu <= quota.cpu.remaining &&
      memoryGiB >= 1 &&
      memoryGiB <= quota.memoryGiB.remaining &&
      diskGiB >= 1 &&
      diskTotal <= quota.diskGiB.remaining &&
      (kind === "vm" || dataDiskGiB >= 1),
  );

  const summary = useMemo(() => {
    const disk = kind === "vm-disk" ? `${diskGiB} + ${dataDiskGiB} ГиБ диск` : `${diskGiB} ГиБ диск`;
    return `${cpu} vCPU · ${memoryGiB} ГиБ · ${disk}`;
  }, [cpu, dataDiskGiB, diskGiB, kind, memoryGiB]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setPending(true);
    try {
      await api<{ service: VmService }>("/api/services", {
        method: "POST",
        body: JSON.stringify({
          kind,
          name,
          description,
          imageUuid,
          l3NetworkUuid: networkUuid,
          cpuNum: cpu,
          memoryGiB,
          diskGiB,
          dataDiskGiB: kind === "vm-disk" ? dataDiskGiB : undefined,
        }),
      });
      router.push("/services");
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiError && caught.pending) {
        setNotice(caught.message);
      } else if (caught instanceof ApiError && caught.status !== 401) {
        setError(caught.message);
      }
    } finally {
      setPending(false);
    }
  }

  const title = kind === "vm-disk" ? "Сервер с диском данных" : "Виртуальный сервер";

  return (
    <AppFrame>
      <p className="kicker">Развёртывание</p>
      <h1 className="page-title">{title}</h1>
      <p className="mt-3 text-sm text-muted">
        <Link href="/catalog" className="text-copper hover:text-paper">
          Назад в каталог
        </Link>
      </p>

      {!catalog && !error ? <p className="mt-8 text-sm text-muted">Загрузка квот и ресурсов облака…</p> : null}
      {error ? (
        <p role="alert" className="mt-6 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-6 text-sm text-copper">
          {notice}{" "}
          <Link href="/services" className="underline">
            Открыть список
          </Link>
        </p>
      ) : null}

      {catalog && catalog.images.length === 0 ? (
        <p className="mt-6 max-w-xl text-sm leading-6 text-muted">
          В облаке нет готовых образов со статусом Ready. Администратор ZStack должен включить образ и сеть L3.
        </p>
      ) : null}

      {catalog && quota && catalog.images.length > 0 ? (
        <form onSubmit={(event) => void onSubmit(event)} className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="grid gap-4">
            <label className="grid gap-2 text-sm">
              <span className="text-muted">Имя сервера</span>
              <input required value={name} onChange={(event) => setName(event.target.value)} className="field" maxLength={255} />
            </label>
            <label className="grid gap-2 text-sm">
              <span className="text-muted">Описание</span>
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} className="field min-h-24" maxLength={2048} />
            </label>
            <Select
              label="Образ"
              value={imageUuid}
              onChange={setImageUuid}
              options={catalog.images.map((item) => ({
                value: item.uuid,
                label: `${item.name} · ${item.platform}`,
              }))}
            />
            <Select
              label="Сеть L3"
              value={networkUuid}
              onChange={setNetworkUuid}
              options={catalog.networks.map((item) => ({
                value: item.uuid,
                label: item.category ? `${item.name} · ${item.category}` : item.name,
              }))}
            />
            <Quantity label="CPU" hint={quotaHint(quota.cpu, "vCPU")} value={cpu} max={quota.cpu.remaining} onChange={setCpu} />
            <Quantity
              label="Память, ГиБ"
              hint={quotaHint(quota.memoryGiB, "ГиБ")}
              value={memoryGiB}
              max={quota.memoryGiB.remaining}
              onChange={setMemoryGiB}
            />
            <Quantity
              label={kind === "vm-disk" ? "Корневой диск, ГиБ" : "Диск, ГиБ"}
              hint={quotaHint(quota.diskGiB, "ГиБ")}
              value={diskGiB}
              max={quota.diskGiB.remaining}
              onChange={setDiskGiB}
            />
            {kind === "vm-disk" ? (
              <Quantity
                label="Диск данных, ГиБ"
                hint={`вместе с корневым диском не больше ${quota.diskGiB.remaining} ГиБ`}
                value={dataDiskGiB}
                max={Math.max(0, quota.diskGiB.remaining - diskGiB)}
                onChange={setDataDiskGiB}
              />
            ) : null}
            {catalog.networks.length === 0 ? <p className="text-sm text-danger">В облаке нет доступной сети L3.</p> : null}
            {quota.cpu.remaining < 1 || quota.memoryGiB.remaining < 1 || quota.diskGiB.remaining < 1 ? (
              <p className="text-sm text-danger">Квота учётной записи исчерпана. Освободите ресурсы или увеличьте квоту в ZStack.</p>
            ) : null}
            <button type="submit" className="btn-primary mt-2" disabled={!ready || pending}>
              {pending ? "Развёртывание…" : "Развернуть"}
            </button>
          </div>
          <aside className="h-fit border border-line bg-panel p-5">
            <p className="text-xs tracking-wide text-muted uppercase">Состав</p>
            <p className="mt-3 text-lg text-paper">{name.trim() || "Без имени"}</p>
            <p className="mt-2 font-mono text-sm text-copper">{summary}</p>
            <p className="mt-4 text-sm leading-6 text-muted">
              {image ? image.name : "Образ не выбран"}. Размер ограничен остатком квоты этой учётной записи.
            </p>
          </aside>
        </form>
      ) : null}
    </AppFrame>
  );
}

function clamp(value: number, max: number): number {
  if (max < 1) return 0;
  return Math.min(Math.max(1, value), max);
}

function Quantity({
  label,
  hint,
  value,
  max,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid gap-2 text-sm">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-muted">{label}</span>
        <span className="text-xs text-copper">{hint}</span>
      </span>
      <input
        className="field"
        type="number"
        min={max > 0 ? 1 : 0}
        max={Math.max(0, max)}
        step={1}
        required
        disabled={max < 1}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="grid gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="field" required>
        {options.length === 0 ? <option value="">Нет вариантов</option> : null}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
