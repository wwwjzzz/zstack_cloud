import pg from "pg";

export type StoredQuota = {
  accountUuid: string;
  cpu: number;
  memory: number;
  disk: number;
  ceph: number;
};

const { Pool } = pg;

let pool: pg.Pool | null = null;
let schemaReady = false;
let primed = false;

export function resetQuotaCache() {
  primed = false;
  schemaReady = false;
}

export function quotaDatabaseUrl(): string | null {
  const url = process.env.DATABASE_URL?.trim();
  return url ? url : null;
}

function database(): pg.Pool {
  const url = quotaDatabaseUrl();
  if (!url) {
    throw new Error("Задайте DATABASE_URL: квоты хранятся в PostgreSQL");
  }
  if (!pool) pool = new Pool({ connectionString: url });
  return pool;
}

async function ensureSchema() {
  if (schemaReady) return;
  await database().query(`
    CREATE TABLE IF NOT EXISTS account_quota (
      account_uuid text PRIMARY KEY,
      cpu integer NOT NULL,
      memory_bytes bigint NOT NULL,
      disk_bytes bigint NOT NULL,
      ceph_bytes bigint NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  schemaReady = true;
}

function asLimit(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value)) return Number(value);
  return null;
}

function rowToQuota(row: Record<string, unknown>): StoredQuota | null {
  const accountUuid = typeof row.account_uuid === "string" ? row.account_uuid : "";
  const cpu = asLimit(row.cpu);
  const memory = asLimit(row.memory_bytes);
  const disk = asLimit(row.disk_bytes);
  const ceph = asLimit(row.ceph_bytes);
  if (!accountUuid || cpu === null || memory === null || disk === null || ceph === null) return null;
  if (![cpu, memory, disk, ceph].every((item) => item === -1 || item >= 0)) return null;
  return { accountUuid, cpu, memory, disk, ceph };
}

export async function readAccountQuotas(): Promise<StoredQuota[]> {
  if (!quotaDatabaseUrl()) return [];
  try {
    await ensureSchema();
    const result = await database().query("SELECT account_uuid, cpu, memory_bytes, disk_bytes, ceph_bytes FROM account_quota");
    return result.rows.map((row) => rowToQuota(row as Record<string, unknown>)).filter((row): row is StoredQuota => row !== null);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Задайте DATABASE_URL")) throw error;
    throw new Error("Нет связи с PostgreSQL, где хранятся квоты");
  }
}

export async function writeAccountQuota(quota: StoredQuota): Promise<void> {
  if (!quotaDatabaseUrl()) return;
  if (![quota.cpu, quota.memory, quota.disk, quota.ceph].every((item) => Number.isInteger(item) && (item === -1 || item >= 0))) {
    throw new Error("Квота хранится целым числом или без лимита");
  }
  try {
    await ensureSchema();
    await database().query(
      `INSERT INTO account_quota (account_uuid, cpu, memory_bytes, disk_bytes, ceph_bytes, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (account_uuid) DO UPDATE
       SET cpu = EXCLUDED.cpu,
           memory_bytes = EXCLUDED.memory_bytes,
           disk_bytes = EXCLUDED.disk_bytes,
           ceph_bytes = EXCLUDED.ceph_bytes,
           updated_at = now()`,
      [quota.accountUuid, quota.cpu, quota.memory, quota.disk, quota.ceph],
    );
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Квота хранится")) throw error;
    if (error instanceof Error && error.message.startsWith("Задайте DATABASE_URL")) throw error;
    throw new Error("Нет связи с PostgreSQL, где хранятся квоты");
  }
}

export async function primeDemoQuotaLimits(apply: (rows: StoredQuota[]) => void): Promise<void> {
  if (primed || !quotaDatabaseUrl()) return;
  const rows = await readAccountQuotas();
  apply(rows);
  primed = true;
}

export function applyStoredTotals(
  usages: { name?: string; total?: number; used?: number }[],
  stored: StoredQuota | undefined,
): { name?: string; total?: number; used?: number }[] {
  if (!stored) return usages;
  const totals: Record<string, number> = {
    "vm.cpuNum": stored.cpu,
    "vm.memorySize": stored.memory,
    "volume.capacity": stored.disk,
    "ceph.capacity": stored.ceph,
  };
  const seen = new Set(usages.map((item) => item.name));
  const next = usages.map((item) => (item.name && item.name in totals ? { ...item, total: totals[item.name] } : item));
  for (const [name, total] of Object.entries(totals)) {
    if (!seen.has(name)) next.push({ name, total, used: 0 });
  }
  return next;
}
