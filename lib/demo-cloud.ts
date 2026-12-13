import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ADMIN_ACCOUNT_UUID, ADMIN_SESSION, DEMO_ACCOUNT_UUID, DEMO_SESSION } from "./demo-user.ts";
import { resetQuotaCache } from "./quota-db.ts";

const GIB = 1024 ** 3;
const DEMO_CPU = 8;
const DEMO_MEMORY = 16 * GIB;
const DEMO_DISK = 200 * GIB;
const DEMO_CEPH = 100 * GIB;
const CLOUD_CPU = 32;
const CLOUD_MEMORY = 64 * GIB;
const CLOUD_DISK = 1000 * GIB;
const CLOUD_CEPH = 400 * GIB;

export function demoHostAddress(prefix: "10.0" | "10.8", index: number): string {
  const host = Math.max(1, Math.floor(index));
  const third = Math.floor((host - 1) / 254);
  const fourth = ((host - 1) % 254) + 1;
  return `${prefix}.${third}.${fourth}`;
}

const LAB_ACCOUNT_UUID = "6".repeat(32);
const BILLING_ACCOUNT_UUID = "7".repeat(32);

const ACCOUNTS = [
  { uuid: DEMO_ACCOUNT_UUID, name: "demo", cpu: DEMO_CPU, memory: DEMO_MEMORY, disk: DEMO_DISK, ceph: DEMO_CEPH },
  { uuid: LAB_ACCOUNT_UUID, name: "lab", cpu: 4, memory: 8 * GIB, disk: 80 * GIB, ceph: 40 * GIB },
  { uuid: BILLING_ACCOUNT_UUID, name: "billing", cpu: 16, memory: 32 * GIB, disk: 400 * GIB, ceph: 150 * GIB },
];

type DemoVm = {
  uuid: string;
  name: string;
  description: string;
  state: string;
  type: string;
  cpuNum: number;
  memorySize: number;
  rootDiskSize: number;
  dataDiskSize: number;
  imageUuid: string;
  createDate: number;
  vmNics: { uuid?: string; ip: string; mac: string; l3NetworkUuid: string }[];
  allVolumes: { type: string; size: number }[];
  accountUuid?: string;
};

type DemoVolume = {
  uuid: string;
  name: string;
  description: string;
  size: number;
  type: "Data";
  state: string;
  status: string;
  primaryStorageUuid: string;
  createDate: number;
  accountUuid?: string;
};

type DemoNamespace = {
  uuid: string;
  name: string;
  description: string;
  clusterUuid: string;
  clusterName: string;
  cpuNum: number;
  memorySize: number;
  state: string;
  createDate: number;
  accountUuid?: string;
};

type QuotaLimits = { cpu: number; memory: number; disk: number; ceph: number };

type DemoState = {
  vms: Map<string, DemoVm>;
  volumes: Map<string, DemoVolume>;
  namespaces: Map<string, DemoNamespace>;
  quotas: Map<string, QuotaLimits>;
  nextIp: number;
  tenantsReady?: boolean;
};

type StoredDemo = {
  nextIp?: number;
  vms?: DemoVm[];
  volumes?: DemoVolume[];
  namespaces?: DemoNamespace[];
  quotas?: Record<string, QuotaLimits>;
};

const images = [
  {
    uuid: "a".repeat(32),
    name: "Ubuntu 24.04",
    platform: "Linux",
    mediaType: "RootVolumeTemplate",
    format: "qcow2",
    state: "Enabled",
    status: "Ready",
    system: false,
    size: 10737418240,
  },
  {
    uuid: "b".repeat(32),
    name: "Windows Server 2022",
    platform: "Windows",
    mediaType: "RootVolumeTemplate",
    format: "qcow2",
    state: "Enabled",
    status: "Ready",
    system: false,
    size: 21474836480,
  },
];

const offerings = [
  {
    uuid: "d".repeat(32),
    name: "2 vCPU / 4 ГиБ",
    cpuNum: 2,
    memorySize: 4294967296,
    state: "Enabled",
    type: "UserVm",
  },
  {
    uuid: "c".repeat(32),
    name: "4 vCPU / 8 ГиБ",
    cpuNum: 4,
    memorySize: 8589934592,
    state: "Enabled",
    type: "UserVm",
  },
];

const networks = [
  {
    uuid: "e".repeat(32),
    name: "private-net",
    category: "Private",
    state: "Enabled",
    system: false,
  },
  {
    uuid: "9".repeat(32),
    name: "public-net",
    category: "Public",
    state: "Enabled",
    system: false,
  },
];

const clusters = [
  { uuid: "f".repeat(32), name: "postgresql-main", engine: "postgresql" },
  { uuid: "2".repeat(32), name: "clickhouse-main", engine: "clickhouse" },
];

const cephPools = [
  { uuid: "3".repeat(32), name: "ceph-data", type: "Ceph", state: "Enabled" },
];

const kubernetesClusters = [
  { uuid: "4".repeat(32), name: "k8s-prod" },
  { uuid: "5".repeat(32), name: "k8s-dev" },
];

const disks = [
  {
    uuid: "1".repeat(32),
    name: "Данные 50 ГиБ",
    diskSize: 53687091200,
    state: "Enabled",
  },
];

function emptyState(): DemoState {
  return { vms: new Map(), volumes: new Map(), namespaces: new Map(), quotas: new Map(), nextIp: 10 };
}

export function resetDemoStore() {
  const globalStore = globalThis as typeof globalThis & { __zstackDemo?: DemoState };
  delete globalStore.__zstackDemo;
  resetQuotaCache();
}

export function importQuotaLimits(rows: { accountUuid: string; cpu: number; memory: number; disk: number; ceph: number }[]) {
  const cloud = state();
  const known = new Set(ACCOUNTS.map((account) => account.uuid));
  for (const row of rows) {
    if (!known.has(row.accountUuid) || !isQuotaLimits(row)) continue;
    cloud.quotas.set(row.accountUuid, { cpu: row.cpu, memory: row.memory, disk: row.disk, ceph: row.ceph });
  }
}

function storeFile(): string | null {
  const configured = process.env.ZSTACK_DEMO_FILE;
  if (configured === "memory") return null;
  if (configured) return configured;
  if (process.env.NODE_TEST_CONTEXT) return null;
  return path.join(process.cwd(), "data", "demo-cloud.json");
}

function loadStore(cloud: DemoState) {
  const file = storeFile();
  if (!file) return;
  let stored: StoredDemo;
  try {
    stored = JSON.parse(readFileSync(file, "utf8")) as StoredDemo;
  } catch {
    return;
  }
  if (typeof stored.nextIp === "number" && stored.nextIp >= 10) cloud.nextIp = stored.nextIp;
  for (const vm of stored.vms ?? []) {
    if (vm?.uuid && ownerOf(vm) === DEMO_ACCOUNT_UUID) cloud.vms.set(vm.uuid, vm);
  }
  for (const volume of stored.volumes ?? []) {
    if (volume?.uuid && ownerOf(volume) === DEMO_ACCOUNT_UUID) cloud.volumes.set(volume.uuid, volume);
  }
  for (const namespace of stored.namespaces ?? []) {
    if (namespace?.uuid && ownerOf(namespace) === DEMO_ACCOUNT_UUID) cloud.namespaces.set(namespace.uuid, namespace);
  }
  const known = new Set(ACCOUNTS.map((account) => account.uuid));
  for (const [uuid, limits] of Object.entries(stored.quotas ?? {})) {
    if (!known.has(uuid) || !isQuotaLimits(limits)) continue;
    cloud.quotas.set(uuid, limits);
  }
}

function persistDemo(cloud: DemoState) {
  const file = storeFile();
  if (!file) return;
  const snapshot: StoredDemo = {
    nextIp: cloud.nextIp,
    vms: [...cloud.vms.values()].filter((item) => ownerOf(item) === DEMO_ACCOUNT_UUID),
    volumes: [...cloud.volumes.values()].filter((item) => ownerOf(item) === DEMO_ACCOUNT_UUID),
    namespaces: [...cloud.namespaces.values()].filter((item) => ownerOf(item) === DEMO_ACCOUNT_UUID),
    quotas: Object.fromEntries(cloud.quotas),
  };
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(snapshot));
  } catch {
    return;
  }
}

function isQuotaLimits(value: unknown): value is QuotaLimits {
  if (!value || typeof value !== "object") return false;
  const record = value as QuotaLimits;
  return [record.cpu, record.memory, record.disk, record.ceph].every(
    (item) => typeof item === "number" && Number.isInteger(item) && (item === -1 || item >= 0),
  );
}

function limitsFor(accountUuid: string): QuotaLimits {
  const base = ACCOUNTS.find((item) => item.uuid === accountUuid) ?? ACCOUNTS[0];
  return state().quotas.get(accountUuid) ?? { cpu: base.cpu, memory: base.memory, disk: base.disk, ceph: base.ceph };
}

function overLimit(used: number, add: number, limit: number): boolean {
  if (limit < 0) return false;
  return used + add > limit;
}

function state(): DemoState {
  const globalStore = globalThis as typeof globalThis & { __zstackDemo?: DemoState };
  if (!globalStore.__zstackDemo) {
    globalStore.__zstackDemo = emptyState();
    loadStore(globalStore.__zstackDemo);
  }
  if (!globalStore.__zstackDemo.volumes) globalStore.__zstackDemo.volumes = new Map();
  if (!globalStore.__zstackDemo.namespaces) globalStore.__zstackDemo.namespaces = new Map();
  if (!globalStore.__zstackDemo.quotas) globalStore.__zstackDemo.quotas = new Map();
  ensureTenants(globalStore.__zstackDemo);
  return globalStore.__zstackDemo;
}

function ownerOf(item: { accountUuid?: string }): string {
  return item.accountUuid || DEMO_ACCOUNT_UUID;
}

function usedResources(accountUuid?: string) {
  const cloud = state();
  const match = (item: { accountUuid?: string }) => !accountUuid || ownerOf(item) === accountUuid;
  const vms = [...cloud.vms.values()].filter(match);
  const namespaces = [...cloud.namespaces.values()].filter(match);
  const volumes = [...cloud.volumes.values()].filter(match);
  return {
    cpu: vms.reduce((sum, vm) => sum + vm.cpuNum, 0) + namespaces.reduce((sum, item) => sum + item.cpuNum, 0),
    memory:
      vms.reduce((sum, vm) => sum + vm.memorySize, 0) + namespaces.reduce((sum, item) => sum + item.memorySize, 0),
    disk: vms.reduce((sum, vm) => sum + (vm.rootDiskSize ?? 0) + (vm.dataDiskSize ?? 0), 0),
    ceph: volumes.reduce((sum, volume) => sum + volume.size, 0),
  };
}

function ensureTenants(cloud: DemoState) {
  if (cloud.tenantsReady) return;
  if (!cloud.vms.has("8".repeat(32))) {
    cloud.vms.set("8".repeat(32), {
      uuid: "8".repeat(32),
      name: "lab-web",
      description: "",
      state: "Running",
      type: "UserVm",
      cpuNum: 2,
      memorySize: 4 * GIB,
      rootDiskSize: 20 * GIB,
      dataDiskSize: 0,
      imageUuid: "a".repeat(32),
      createDate: Date.now() - 86_400_000,
      accountUuid: LAB_ACCOUNT_UUID,
      allVolumes: [{ type: "Root", size: 20 * GIB }],
      vmNics: [{ uuid: "81".repeat(16), ip: "10.1.0.10", mac: "fa:16:3e:00:01:10", l3NetworkUuid: "e".repeat(32) }],
    });
  }
  if (!cloud.volumes.has("81000000000000000000000000000000")) {
    cloud.volumes.set("81000000000000000000000000000000", {
      uuid: "81000000000000000000000000000000",
      name: "lab-data",
      description: "portal-ceph\u001fceph-data\u001f",
      size: 10 * GIB,
      type: "Data",
      state: "Enabled",
      status: "Ready",
      primaryStorageUuid: "3".repeat(32),
      createDate: Date.now() - 80_000_000,
      accountUuid: LAB_ACCOUNT_UUID,
    });
  }
  if (!cloud.vms.has("71000000000000000000000000000000")) {
    cloud.vms.set("71000000000000000000000000000000", {
      uuid: "71000000000000000000000000000000",
      name: "ledger",
      description: "",
      state: "Stopped",
      type: "UserVm",
      cpuNum: 4,
      memorySize: 8 * GIB,
      rootDiskSize: 60 * GIB,
      dataDiskSize: 0,
      imageUuid: "a".repeat(32),
      createDate: Date.now() - 70_000_000,
      accountUuid: BILLING_ACCOUNT_UUID,
      allVolumes: [{ type: "Root", size: 60 * GIB }],
      vmNics: [{ uuid: "71".repeat(16), ip: "10.2.0.10", mac: "fa:16:3e:00:02:10", l3NetworkUuid: "e".repeat(32) }],
    });
  }
  if (!cloud.namespaces.has("72000000000000000000000000000000")) {
    cloud.namespaces.set("72000000000000000000000000000000", {
      uuid: "72000000000000000000000000000000",
      name: "invoices",
      description: "",
      clusterUuid: "4".repeat(32),
      clusterName: "k8s-prod",
      cpuNum: 2,
      memorySize: 4 * GIB,
      state: "Active",
      createDate: Date.now() - 60_000_000,
      accountUuid: BILLING_ACCOUNT_UUID,
    });
  }
  cloud.tenantsReady = true;
}

export function handleDemo(
  method: string,
  path: string,
  body: unknown,
  sessionUuid: string | null,
): { status: number; payload: unknown } {
  const url = new URL(path, "http://demo.local");
  const pathname = url.pathname;
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};

  if (method === "PUT" && pathname === "/accounts/login") {
    return {
      status: 200,
      payload: { inventory: { uuid: DEMO_SESSION, accountUuid: DEMO_ACCOUNT_UUID } },
    };
  }

  const accountUuid =
    sessionUuid === DEMO_SESSION ? DEMO_ACCOUNT_UUID : sessionUuid === ADMIN_SESSION ? ADMIN_ACCOUNT_UUID : null;
  if (!accountUuid) {
    return { status: 401, payload: { error: { code: "ID.1001", description: "Session expired" } } };
  }

  if (method === "DELETE" && pathname.startsWith("/accounts/sessions/")) {
    return { status: 200, payload: {} };
  }

  if (method === "GET" && pathname === "/admin/directory") {
    if (sessionUuid !== ADMIN_SESSION) {
      return { status: 403, payload: { error: { code: "SYS.1002", description: "Недостаточно прав" } } };
    }
    const cloud = state();
    return {
      status: 200,
      payload: {
        capacity: { cpu: CLOUD_CPU, memory: CLOUD_MEMORY, disk: CLOUD_DISK, ceph: CLOUD_CEPH },
        accounts: ACCOUNTS.map((account) => {
          const limits = limitsFor(account.uuid);
          return { ...account, cpu: limits.cpu, memory: limits.memory, disk: limits.disk, ceph: limits.ceph };
        }),
        vms: [...cloud.vms.values()],
        volumes: [...cloud.volumes.values()],
        namespaces: [...cloud.namespaces.values()],
      },
    };
  }

  const quotaUpdate = pathname.match(/^\/accounts\/quota\/([0-9a-f]{32})\/actions$/);
  if (method === "PUT" && quotaUpdate) {
    if (sessionUuid !== ADMIN_SESSION) {
      return { status: 403, payload: { error: { code: "SYS.1002", description: "Недостаточно прав" } } };
    }
    const accountUuidToUpdate = quotaUpdate[1];
    if (!ACCOUNTS.some((account) => account.uuid === accountUuidToUpdate)) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "Учётка не найдена" } } };
    }
    const update = record.updateQuota as { name?: string; value?: number } | undefined;
    const name = update?.name;
    const value = update?.value;
    const fields: Record<string, keyof QuotaLimits> = {
      "vm.cpuNum": "cpu",
      "vm.memorySize": "memory",
      "volume.capacity": "disk",
      "ceph.capacity": "ceph",
    };
    const field = name ? fields[name] : undefined;
    if (!field || typeof value !== "number" || !Number.isInteger(value) || (value !== -1 && value < 1)) {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "Укажите лимит целым числом или снимите его" } } };
    }
    const used = usedResources(accountUuidToUpdate);
    const occupied = { cpu: used.cpu, memory: used.memory, disk: used.disk, ceph: used.ceph }[field];
    if (value !== -1 && value < occupied) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Новый лимит меньше уже занятого" } } };
    }
    const cloud = state();
    cloud.quotas.set(accountUuidToUpdate, { ...limitsFor(accountUuidToUpdate), [field]: value });
    persistDemo(cloud);
    return { status: 200, payload: { inventory: { name, value } } };
  }

  if (sessionUuid === ADMIN_SESSION) {
    return { status: 403, payload: { error: { code: "SYS.1002", description: "Недостаточно прав" } } };
  }
  if (method === "GET" && pathname === "/images") {
    return { status: 200, payload: { inventories: images } };
  }
  if (method === "GET" && pathname === "/instance-offerings") {
    return { status: 200, payload: { inventories: offerings } };
  }
  if (method === "GET" && pathname === "/l3-networks") {
    return { status: 200, payload: { inventories: networks } };
  }
  if (method === "GET" && pathname === "/disk-offerings") {
    return { status: 200, payload: { inventories: disks } };
  }
  if (method === "GET" && pathname === "/database-clusters") {
    return { status: 200, payload: { inventories: clusters } };
  }
  if (method === "GET" && pathname === "/primary-storage") {
    return { status: 200, payload: { inventories: cephPools } };
  }
  if (method === "GET" && pathname === "/kubernetes-clusters") {
    return { status: 200, payload: { inventories: kubernetesClusters } };
  }
  if (method === "GET" && pathname === "/kubernetes-namespaces") {
    return {
      status: 200,
      payload: { inventories: [...state().namespaces.values()].filter((item) => ownerOf(item) === accountUuid) },
    };
  }
  if (method === "POST" && pathname === "/kubernetes-namespaces") {
    const params = (record.params ?? {}) as {
      name?: string;
      description?: string;
      clusterUuid?: string;
      cpuNum?: number;
      memorySize?: number;
    };
    const cluster = kubernetesClusters.find((item) => item.uuid === params.clusterUuid);
    if (!cluster) {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "Кластер Kubernetes не найден" } } };
    }
    const name = params.name ?? "";
    const duplicate = [...state().namespaces.values()].some(
      (item) => item.clusterUuid === cluster.uuid && item.name === name,
    );
    if (duplicate) {
      return {
        status: 400,
        payload: { error: { code: "QUOTA", description: "Namespace с таким именем уже есть в кластере" } },
      };
    }
    const cpuNum = params.cpuNum ?? 1;
    const memorySize = params.memorySize ?? 1024 ** 3;
    const limits = limitsFor(accountUuid);
    const used = usedResources(accountUuid);
    if (overLimit(used.cpu, cpuNum, limits.cpu)) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота CPU" } } };
    }
    if (overLimit(used.memory, memorySize, limits.memory)) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота памяти" } } };
    }
    const namespace: DemoNamespace = {
      uuid: randomBytes(16).toString("hex"),
      name,
      description: params.description ?? "",
      clusterUuid: cluster.uuid,
      clusterName: cluster.name,
      cpuNum,
      memorySize,
      state: "Active",
      createDate: Date.now(),
      accountUuid,
    };
    const cloud = state();
    cloud.namespaces.set(namespace.uuid, namespace);
    persistDemo(cloud);
    return { status: 200, payload: { inventory: namespace } };
  }
  if (method === "GET" && pathname === "/volumes") {
    return {
      status: 200,
      payload: { inventories: [...state().volumes.values()].filter((item) => ownerOf(item) === accountUuid) },
    };
  }
  if (method === "POST" && pathname === "/volumes/data") {
    const params = (record.params ?? {}) as {
      name?: string;
      description?: string;
      diskSize?: number;
      primaryStorageUuid?: string;
    };
    const size = params.diskSize ?? 0;
    const limits = limitsFor(accountUuid);
    const used = usedResources(accountUuid);
    if (overLimit(used.ceph, size, limits.ceph)) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота Ceph" } } };
    }
    const volume: DemoVolume = {
      uuid: randomBytes(16).toString("hex"),
      name: params.name ?? "database",
      description: params.description ?? "",
      size,
      type: "Data",
      state: "Enabled",
      status: "Ready",
      primaryStorageUuid: params.primaryStorageUuid ?? cephPools[0].uuid,
      createDate: Date.now(),
      accountUuid,
    };
    const cloud = state();
    cloud.volumes.set(volume.uuid, volume);
    persistDemo(cloud);
    return { status: 200, payload: { inventory: volume } };
  }
  const quotaMatch = pathname.match(/^\/accounts\/quota\/([0-9a-f]{32})\/usages$/);
  if (method === "GET" && quotaMatch) {
    if (quotaMatch[1] !== accountUuid) {
      return { status: 403, payload: { error: { code: "SYS.1002", description: "Недостаточно прав" } } };
    }
    const limits = limitsFor(accountUuid);
    const used = usedResources(accountUuid);
    return {
      status: 200,
      payload: {
        usages: [
          { name: "vm.cpuNum", total: limits.cpu, used: used.cpu },
          { name: "vm.memorySize", total: limits.memory, used: used.memory },
          { name: "volume.capacity", total: limits.disk, used: used.disk },
          { name: "ceph.capacity", total: limits.ceph, used: used.ceph },
        ],
      },
    };
  }
  if (method === "GET" && pathname === "/vm-instances") {
    return {
      status: 200,
      payload: { inventories: [...state().vms.values()].filter((item) => ownerOf(item) === accountUuid) },
    };
  }

  if (method === "POST" && pathname === "/vm-instances") {
    const params = (record.params ?? {}) as {
      name?: string;
      description?: string;
      imageUuid?: string;
      l3NetworkUuids?: string[];
      cpuNum?: number;
      memorySize?: number;
      rootDiskSize?: number;
      dataDiskSizes?: number[];
    };
    const cpuNum = params.cpuNum ?? 1;
    const memorySize = params.memorySize ?? 1024 ** 3;
    const rootDiskSize = params.rootDiskSize ?? 10 * 1024 ** 3;
    const dataDiskSize = params.dataDiskSizes?.[0] ?? 0;
    const limits = limitsFor(accountUuid);
    const used = usedResources(accountUuid);
    if (overLimit(used.cpu, cpuNum, limits.cpu)) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота CPU" } } };
    }
    if (overLimit(used.memory, memorySize, limits.memory)) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота памяти" } } };
    }
    if (overLimit(used.disk, rootDiskSize + dataDiskSize, limits.disk)) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота диска" } } };
    }
    const cloud = state();
    const vm: DemoVm = {
      uuid: randomBytes(16).toString("hex"),
      name: params.name ?? "vm",
      description: params.description ?? "",
      state: "Running",
      type: "UserVm",
      cpuNum,
      memorySize,
      rootDiskSize,
      dataDiskSize,
      imageUuid: params.imageUuid ?? "",
      createDate: Date.now(),
      allVolumes: [
        { type: "Root", size: rootDiskSize },
        ...(dataDiskSize > 0 ? [{ type: "Data", size: dataDiskSize }] : []),
      ],
      vmNics: [
        {
          uuid: randomBytes(16).toString("hex"),
          ip: demoHostAddress("10.0", cloud.nextIp++),
          mac: "fa:16:3e:00:00:10",
          l3NetworkUuid: params.l3NetworkUuids?.[0] ?? networks[0].uuid,
        },
      ],
      accountUuid,
    };
    cloud.vms.set(vm.uuid, vm);
    persistDemo(cloud);
    return { status: 200, payload: { inventory: vm } };
  }

  const actionMatch = pathname.match(/^\/vm-instances\/([0-9a-f]{32})\/actions$/);
  if (actionMatch && method === "PUT") {
    const vm = state().vms.get(actionMatch[1]);
    if (!vm || ownerOf(vm) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    if ("startVmInstance" in record) vm.state = "Running";
    if ("stopVmInstance" in record) vm.state = "Stopped";
    if ("rebootVmInstance" in record) {
      if (vm.state !== "Running") {
        return { status: 400, payload: { error: { code: "SYS.1001", description: "Перезагрузить можно только работающий сервер" } } };
      }
      vm.state = "Running";
    }
    const update = record.updateVmInstance as { name?: string; description?: string } | undefined;
    if (update) {
      if (typeof update.name === "string" && update.name.trim()) vm.name = update.name.trim();
      if (typeof update.description === "string") vm.description = update.description;
    }
    persistDemo(state());
    return { status: 200, payload: { inventory: vm } };
  }

  const dataDiskMatch = pathname.match(/^\/vm-instances\/([0-9a-f]{32})\/data-volumes$/);
  if (dataDiskMatch && method === "POST") {
    const vm = state().vms.get(dataDiskMatch[1]);
    if (!vm || ownerOf(vm) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    if (vm.state !== "Running" && vm.state !== "Stopped") {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "Диск можно добавить у работающего или остановленного сервера" } } };
    }
    if (vm.dataDiskSize > 0) {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "Диск данных уже есть" } } };
    }
    const params = (record.params ?? {}) as { diskSize?: number };
    const size = params.diskSize ?? 0;
    if (!Number.isInteger(size) || size < 1) {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "Укажите размер диска" } } };
    }
    const limits = limitsFor(accountUuid);
    const used = usedResources(accountUuid);
    if (overLimit(used.disk, size, limits.disk)) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота диска" } } };
    }
    vm.dataDiskSize = size;
    vm.allVolumes = [...vm.allVolumes.filter((volume) => volume.type !== "Data"), { type: "Data", size }];
    persistDemo(state());
    return { status: 200, payload: { inventory: vm } };
  }

  const resizeVmMatch = pathname.match(/^\/vm-instances\/([0-9a-f]{32})\/resize$/);
  if (resizeVmMatch && method === "PUT") {
    const vm = state().vms.get(resizeVmMatch[1]);
    if (!vm || ownerOf(vm) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    if (vm.state !== "Stopped") {
      return {
        status: 400,
        payload: { error: { code: "SYS.1001", description: "Остановите виртуальный сервер перед изменением ресурсов" } },
      };
    }
    const params = (record.params ?? {}) as {
      cpuNum?: number;
      memorySize?: number;
      rootDiskSize?: number;
      dataDiskSize?: number;
    };
    const nextCpu = params.cpuNum ?? vm.cpuNum;
    const nextMemory = params.memorySize ?? vm.memorySize;
    const nextRoot = params.rootDiskSize ?? vm.rootDiskSize;
    const nextData = params.dataDiskSize ?? vm.dataDiskSize;
    if (nextCpu < vm.cpuNum || nextMemory < vm.memorySize || nextRoot < vm.rootDiskSize || nextData < vm.dataDiskSize) {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "Новые значения не могут быть меньше текущих" } } };
    }
    const deltaCpu = nextCpu - vm.cpuNum;
    const deltaMemory = nextMemory - vm.memorySize;
    const deltaDisk = nextRoot - vm.rootDiskSize + (nextData - vm.dataDiskSize);
    if (deltaCpu === 0 && deltaMemory === 0 && deltaDisk === 0) {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "Укажите хотя бы одно значение больше текущего" } } };
    }
    const limits = limitsFor(accountUuid);
    const used = usedResources(accountUuid);
    const freedCpu = vm.cpuNum;
    const freedMemory = vm.memorySize;
    const freedDisk = vm.rootDiskSize + vm.dataDiskSize;
    if (overLimit(used.cpu - freedCpu, nextCpu, limits.cpu)) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота CPU" } } };
    }
    if (overLimit(used.memory - freedMemory, nextMemory, limits.memory)) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота памяти" } } };
    }
    if (overLimit(used.disk - freedDisk, nextRoot + nextData, limits.disk)) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота диска" } } };
    }
    vm.cpuNum = nextCpu;
    vm.memorySize = nextMemory;
    vm.rootDiskSize = nextRoot;
    vm.dataDiskSize = nextData;
    vm.allVolumes = [
      { type: "Root", size: nextRoot },
      ...(nextData > 0 ? [{ type: "Data", size: nextData }] : []),
    ];
    persistDemo(state());
    return { status: 200, payload: { inventory: vm } };
  }

  const nicMatch = pathname.match(/^\/vm-instances\/([0-9a-f]{32})\/l3-networks\/([0-9a-f]{32})$/);
  if (nicMatch && method === "POST") {
    const vm = state().vms.get(nicMatch[1]);
    if (!vm || ownerOf(vm) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    if (vm.state !== "Running" && vm.state !== "Stopped") {
      return {
        status: 400,
        payload: { error: { code: "SYS.1001", description: "Добавить адаптер можно у работающего или остановленного сервера" } },
      };
    }
    const network = networks.find((item) => item.uuid === nicMatch[2]);
    if (!network) {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "Сеть не найдена среди доступных" } } };
    }
    vm.vmNics = vm.vmNics ?? [];
    if (vm.vmNics.some((nic) => nic.l3NetworkUuid === network.uuid)) {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "На этой сети адаптер уже есть" } } };
    }
    const cloud = state();
    const octet = cloud.nextIp++;
    const prefix = network.uuid === networks[1]?.uuid ? "10.8" : "10.0";
    const hex = octet.toString(16).padStart(4, "0");
    vm.vmNics.push({
      uuid: randomBytes(16).toString("hex"),
      ip: demoHostAddress(prefix, octet),
      mac: `fa:16:3e:00:${hex.slice(0, 2)}:${hex.slice(2)}`,
      l3NetworkUuid: network.uuid,
    });
    persistDemo(cloud);
    return { status: 200, payload: { inventory: vm.vmNics[vm.vmNics.length - 1] } };
  }
  if (nicMatch && method === "DELETE") {
    const vm = state().vms.get(nicMatch[1]);
    if (!vm || ownerOf(vm) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    vm.vmNics = vm.vmNics ?? [];
    if (vm.vmNics.length <= 1) {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "Нельзя удалить последний сетевой адаптер" } } };
    }
    const index = vm.vmNics.findIndex((nic) => nic.l3NetworkUuid === nicMatch[2]);
    if (index < 0) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "Сетевой адаптер не найден" } } };
    }
    vm.vmNics.splice(index, 1);
    persistDemo(state());
    return { status: 200, payload: { inventory: vm } };
  }

  const nicUuidMatch = pathname.match(/^\/vm-instances\/nics\/([0-9a-f]{32})$/);
  if (nicUuidMatch && method === "DELETE") {
    const cloud = state();
    for (const vm of cloud.vms.values()) {
      if (ownerOf(vm) !== accountUuid) continue;
      const index = (vm.vmNics ?? []).findIndex((nic) => nic.uuid === nicUuidMatch[1]);
      if (index < 0) continue;
      if (vm.vmNics.length <= 1) {
        return { status: 400, payload: { error: { code: "SYS.1001", description: "Нельзя удалить последний сетевой адаптер" } } };
      }
      vm.vmNics.splice(index, 1);
      persistDemo(cloud);
      return { status: 200, payload: { inventory: vm } };
    }
    return { status: 404, payload: { error: { code: "SYS.1001", description: "Сетевой адаптер не найден" } } };
  }

  const vmMatch = pathname.match(/^\/vm-instances\/([0-9a-f]{32})$/);
  if (vmMatch && method === "GET") {
    const vm = state().vms.get(vmMatch[1]);
    if (!vm || ownerOf(vm) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    return { status: 200, payload: { inventory: vm } };
  }
  if (vmMatch && method === "DELETE") {
    const vm = state().vms.get(vmMatch[1]);
    if (!vm || ownerOf(vm) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    const cloud = state();
    cloud.vms.delete(vmMatch[1]);
    persistDemo(cloud);
    return { status: 200, payload: {} };
  }

  const volumeAction = pathname.match(/^\/volumes\/([0-9a-f]{32})\/actions$/);
  if (volumeAction && method === "PUT") {
    const volume = state().volumes.get(volumeAction[1]);
    if (!volume || ownerOf(volume) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    const update = record.updateVolume as { name?: string; description?: string } | undefined;
    if (typeof update?.name === "string" && update.name.trim()) volume.name = update.name.trim();
    if (typeof update?.description === "string") volume.description = update.description;
    persistDemo(state());
    return { status: 200, payload: { inventory: volume } };
  }

  const volumeMatch = pathname.match(/^\/volumes\/([0-9a-f]{32})$/);
  if (volumeMatch && method === "GET") {
    const volume = state().volumes.get(volumeMatch[1]);
    if (!volume || ownerOf(volume) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    return { status: 200, payload: { inventory: volume } };
  }
  if (volumeMatch && method === "DELETE") {
    const volume = state().volumes.get(volumeMatch[1]);
    if (!volume || ownerOf(volume) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    const cloud = state();
    cloud.volumes.delete(volumeMatch[1]);
    persistDemo(cloud);
    return { status: 200, payload: {} };
  }

  const resizeVolumeMatch = pathname.match(/^\/volumes\/([0-9a-f]{32})\/resize$/);
  if (resizeVolumeMatch && method === "PUT") {
    const volume = state().volumes.get(resizeVolumeMatch[1]);
    if (!volume || ownerOf(volume) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    const params = (record.params ?? {}) as { diskSize?: number };
    const nextSize = params.diskSize ?? volume.size;
    if (nextSize < volume.size) {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "Новый размер не может быть меньше текущего" } } };
    }
    if (nextSize === volume.size) {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "Укажите размер больше текущего" } } };
    }
    const limits = limitsFor(accountUuid);
    const used = usedResources(accountUuid);
    if (overLimit(used.ceph - volume.size, nextSize, limits.ceph)) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота Ceph" } } };
    }
    volume.size = nextSize;
    persistDemo(state());
    return { status: 200, payload: { inventory: volume } };
  }

  const namespaceMatch = pathname.match(/^\/kubernetes-namespaces\/([0-9a-f]{32})$/);
  if (namespaceMatch && method === "GET") {
    const namespace = state().namespaces.get(namespaceMatch[1]);
    if (!namespace || ownerOf(namespace) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    return { status: 200, payload: { inventory: namespace } };
  }
  if (namespaceMatch && method === "PUT") {
    const namespace = state().namespaces.get(namespaceMatch[1]);
    if (!namespace || ownerOf(namespace) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    const params = (record.params ?? {}) as { name?: string; description?: string };
    const nextName = params.name?.trim();
    if (nextName && nextName !== namespace.name) {
      const duplicate = [...state().namespaces.values()].some(
        (item) => item.uuid !== namespace.uuid && item.clusterUuid === namespace.clusterUuid && item.name === nextName,
      );
      if (duplicate) {
        return { status: 400, payload: { error: { code: "QUOTA", description: "Namespace с таким именем уже есть в кластере" } } };
      }
      namespace.name = nextName;
    }
    if (typeof params.description === "string") namespace.description = params.description;
    persistDemo(state());
    return { status: 200, payload: { inventory: namespace } };
  }
  if (namespaceMatch && method === "DELETE") {
    const namespace = state().namespaces.get(namespaceMatch[1]);
    if (!namespace || ownerOf(namespace) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    const cloud = state();
    cloud.namespaces.delete(namespaceMatch[1]);
    persistDemo(cloud);
    return { status: 200, payload: {} };
  }

  const resizeNamespaceMatch = pathname.match(/^\/kubernetes-namespaces\/([0-9a-f]{32})\/resize$/);
  if (resizeNamespaceMatch && method === "PUT") {
    const namespace = state().namespaces.get(resizeNamespaceMatch[1]);
    if (!namespace || ownerOf(namespace) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    const params = (record.params ?? {}) as { cpuNum?: number; memorySize?: number };
    const nextCpu = params.cpuNum ?? namespace.cpuNum;
    const nextMemory = params.memorySize ?? namespace.memorySize;
    if (nextCpu < namespace.cpuNum || nextMemory < namespace.memorySize) {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "Новые значения не могут быть меньше текущих" } } };
    }
    if (nextCpu === namespace.cpuNum && nextMemory === namespace.memorySize) {
      return { status: 400, payload: { error: { code: "SYS.1001", description: "Укажите хотя бы одно значение больше текущего" } } };
    }
    const limits = limitsFor(accountUuid);
    const used = usedResources(accountUuid);
    if (overLimit(used.cpu - namespace.cpuNum, nextCpu, limits.cpu)) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота CPU" } } };
    }
    if (overLimit(used.memory - namespace.memorySize, nextMemory, limits.memory)) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота памяти" } } };
    }
    namespace.cpuNum = nextCpu;
    namespace.memorySize = nextMemory;
    persistDemo(state());
    return { status: 200, payload: { inventory: namespace } };
  }

  return {
    status: 404,
    payload: { error: { code: "SYS.1001", description: `unknown ${method} ${pathname}` } },
  };
}
