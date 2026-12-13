const STATES: Record<string, string> = {
  Running: "Работает",
  Stopped: "Остановлена",
  Starting: "Запускается",
  Stopping: "Останавливается",
  Rebooting: "Перезагружается",
  Destroyed: "Удалена",
  Expunging: "Очищается",
  Created: "Создана",
  Migrating: "Миграция",
  Paused: "На паузе",
  Unknown: "Неизвестно",
  Ready: "Выделено",
  Active: "Активен",
  VolumeMigrating: "Перенос диска",
};

export type ServiceKindFilter = "all" | "vm" | "database" | "ceph" | "namespace";
export type ServiceStateFilter = "all" | "running" | "stopped" | "active";

export function matchesServiceFilter(
  service: { kind: string; state: string },
  kind: ServiceKindFilter,
  state: ServiceStateFilter,
): boolean {
  if (kind !== "all" && service.kind !== kind) return false;
  if (state === "running") return service.state === "Running";
  if (state === "stopped") return service.state === "Stopped";
  if (state === "active") return service.state === "Active";
  return true;
}

export function matchesAdminInventory(
  row: { name: string; accountName: string; kind: string },
  query: { name: string; account: string; kind: ServiceKindFilter },
): boolean {
  const needle = query.name.trim().toLocaleLowerCase("ru");
  if (needle && !row.name.toLocaleLowerCase("ru").includes(needle)) return false;
  if (query.account && row.accountName !== query.account) return false;
  if (query.kind !== "all" && row.kind !== query.kind) return false;
  return true;
}

export type StateTone = "on" | "off" | "busy" | "bad";

export function stateTone(state: string): StateTone {
  if (state === "Running" || state === "Active" || state === "Ready") return "on";
  if (state === "Starting" || state === "Stopping" || state === "Rebooting" || state === "Migrating" || state === "VolumeMigrating") {
    return "busy";
  }
  if (state === "Destroyed" || state === "Expunging" || state === "Unknown") return "bad";
  return "off";
}

export function stateLabel(state: string): string {
  return STATES[state] ?? state;
}

export function serviceKindLabel(kind: string): string {
  if (kind === "vm") return "Сервер";
  if (kind === "database") return "База данных";
  if (kind === "ceph") return "Ceph";
  if (kind === "namespace") return "Namespace";
  return kind;
}

export function engineLabel(engine: string | undefined): string {
  if (engine === "postgresql") return "PostgreSQL";
  if (engine === "clickhouse") return "ClickHouse";
  return engine || "База данных";
}

export function serviceSummary(service: {
  kind: "vm" | "database" | "ceph" | "namespace";
  cpuNum: number;
  memorySize: number;
  diskSize: number;
  ips: string[];
  engine?: string;
  clusterName?: string;
  poolName?: string;
}): string {
  if (service.kind === "namespace") {
    return `Kubernetes · ${service.clusterName ?? "кластер"} · ${service.cpuNum} vCPU · ${formatBytes(service.memorySize)}`;
  }
  if (service.kind === "ceph") {
    return `Локальный Ceph · ${service.poolName ?? "хранилище"} · ${formatBytes(service.diskSize)}`;
  }
  if (service.kind === "database") {
    return `${engineLabel(service.engine)} · ${service.clusterName ?? "кластер"} · Ceph ${formatBytes(service.diskSize)}`;
  }
  const disk = service.diskSize > 0 ? ` · ${formatBytes(service.diskSize)}` : "";
  const addresses = service.ips.length > 0 ? service.ips.join(", ") : "без адреса";
  return `${service.cpuNum} vCPU · ${formatBytes(service.memorySize)}${disk} · ${addresses}`;
}

export function matchesOwnedService(
  service: { kind: string; state: string; name: string },
  kind: ServiceKindFilter,
  state: ServiceStateFilter,
  name: string,
): boolean {
  if (!matchesServiceFilter(service, kind, state)) return false;
  const needle = name.trim().toLocaleLowerCase("ru");
  return !needle || service.name.toLocaleLowerCase("ru").includes(needle);
}

export function capacityWarning(
  accounts: { cpu: { limit: number | null }; memoryGiB: { limit: number | null }; diskGiB: { limit: number | null }; cephGiB: { limit: number | null } }[],
  capacity: { cpu: { limit: number | null }; memoryGiB: { limit: number | null }; diskGiB: { limit: number | null }; cephGiB: { limit: number | null } },
): string[] {
  const fields = [
    { key: "cpu", label: "CPU", unit: "vCPU" },
    { key: "memoryGiB", label: "Память", unit: "ГиБ" },
    { key: "diskGiB", label: "Диск", unit: "ГиБ" },
    { key: "cephGiB", label: "Ceph", unit: "ГиБ" },
  ] as const;
  const notes: string[] = [];
  for (const field of fields) {
    const unlimited = accounts.some((account) => account[field.key].limit === null);
    if (unlimited) {
      notes.push(`${field.label}: у одной из учёток нет лимита, сумма квот не ограничена ёмкостью облака.`);
      continue;
    }
    const sum = accounts.reduce((total, account) => total + (account[field.key].limit ?? 0), 0);
    const cloud = capacity[field.key].limit;
    if (cloud !== null && sum > cloud) {
      notes.push(`${field.label}: сумма квот ${sum} ${field.unit} больше ёмкости облака ${cloud} ${field.unit}.`);
    }
  }
  return notes;
}

export type ServiceResourceUse = {
  cpu: number;
  memoryGiB: number;
  diskGiB: number;
  cephGiB: number;
};

const RESOURCE_GIB = 1024 ** 3;

export function serviceResourceUse(service: {
  kind: string;
  cpuNum: number;
  memorySize: number;
  diskSize: number;
}): ServiceResourceUse {
  const memoryGiB = Math.round(service.memorySize / RESOURCE_GIB);
  const sizeGiB = Math.round(service.diskSize / RESOURCE_GIB);
  if (service.kind === "vm") return { cpu: service.cpuNum, memoryGiB, diskGiB: sizeGiB, cephGiB: 0 };
  if (service.kind === "namespace") return { cpu: service.cpuNum, memoryGiB, diskGiB: 0, cephGiB: 0 };
  return { cpu: 0, memoryGiB: 0, diskGiB: 0, cephGiB: sizeGiB };
}

export function sumServiceResources(rows: ServiceResourceUse[]): ServiceResourceUse {
  return rows.reduce(
    (sum, row) => ({
      cpu: sum.cpu + row.cpu,
      memoryGiB: sum.memoryGiB + row.memoryGiB,
      diskGiB: sum.diskGiB + row.diskGiB,
      cephGiB: sum.cephGiB + row.cephGiB,
    }),
    { cpu: 0, memoryGiB: 0, diskGiB: 0, cephGiB: 0 },
  );
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  const gib = bytes / 1024 ** 3;
  if (gib >= 1) {
    const rounded = gib >= 10 ? Math.round(gib) : Math.round(gib * 10) / 10;
    return `${rounded} ГиБ`;
  }
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} МиБ`;
}

export function formatDate(value: string | number | null): string {
  if (value === null || value === "") return "—";
  if (typeof value === "number") {
    return new Date(value).toLocaleString("ru-RU");
  }
  if (/^\d{12,}$/.test(value)) {
    return new Date(Number(value)).toLocaleString("ru-RU");
  }
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value;
  return new Date(parsed).toLocaleString("ru-RU");
}
