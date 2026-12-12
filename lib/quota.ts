export const GIB = 1024 ** 3;

const OPEN_CPU = 64;
const OPEN_MEMORY_GIB = 256;
const OPEN_DISK_GIB = 2000;
const OPEN_CEPH_GIB = 2000;

export type QuotaWindow = {
  used: number;
  remaining: number;
  limit: number | null;
};

export type ResourceQuota = {
  cpu: QuotaWindow;
  memoryGiB: QuotaWindow;
  diskGiB: QuotaWindow;
  cephGiB: QuotaWindow;
};

type Usage = {
  name?: string;
  total?: number;
  used?: number;
};

export function quotaFromUsages(usages: Usage[]): ResourceQuota {
  const byName = new Map(usages.filter((item) => item.name).map((item) => [item.name as string, item]));
  return {
    cpu: windowFrom(byName.get("vm.cpuNum"), 1, OPEN_CPU),
    memoryGiB: windowFrom(byName.get("vm.memorySize"), GIB, OPEN_MEMORY_GIB),
    diskGiB: windowFrom(byName.get("volume.capacity"), GIB, OPEN_DISK_GIB),
    cephGiB: windowFrom(byName.get("ceph.capacity"), GIB, OPEN_CEPH_GIB),
  };
}

function windowFrom(entry: Usage | undefined, divisor: number, openCap: number): QuotaWindow {
  const used = Math.max(0, Math.ceil((entry?.used ?? 0) / divisor));
  if (!entry || typeof entry.total !== "number" || entry.total < 0 || entry.total > 1e15) {
    return { used, remaining: openCap, limit: null };
  }
  const limit = Math.floor(entry.total / divisor);
  return { used, remaining: Math.max(0, limit - used), limit };
}

export function quotaHint(window: QuotaWindow, unit: string): string {
  if (window.limit === null) {
    return `квота не ограничена, можно указать до ${window.remaining} ${unit}`;
  }
  return `доступно ${window.remaining} из ${window.limit} ${unit}`;
}
