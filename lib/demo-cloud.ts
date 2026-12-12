import { randomBytes } from "node:crypto";
import { ADMIN_ACCOUNT_UUID, ADMIN_SESSION, DEMO_ACCOUNT_UUID, DEMO_SESSION } from "./demo-user.ts";

const GIB = 1024 ** 3;
const DEMO_CPU = 8;
const DEMO_MEMORY = 16 * GIB;
const DEMO_DISK = 200 * GIB;
const DEMO_CEPH = 100 * GIB;
const CLOUD_CPU = 32;
const CLOUD_MEMORY = 64 * GIB;
const CLOUD_DISK = 1000 * GIB;
const CLOUD_CEPH = 400 * GIB;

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
  vmNics: { ip: string; mac: string; l3NetworkUuid: string }[];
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

type DemoState = {
  vms: Map<string, DemoVm>;
  volumes: Map<string, DemoVolume>;
  namespaces: Map<string, DemoNamespace>;
  nextIp: number;
  tenantsReady?: boolean;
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

function state(): DemoState {
  const globalStore = globalThis as typeof globalThis & { __zstackDemo?: DemoState };
  if (!globalStore.__zstackDemo) {
    globalStore.__zstackDemo = { vms: new Map(), volumes: new Map(), namespaces: new Map(), nextIp: 10 };
  }
  if (!globalStore.__zstackDemo.volumes) {
    globalStore.__zstackDemo.volumes = new Map();
  }
  if (!globalStore.__zstackDemo.namespaces) {
    globalStore.__zstackDemo.namespaces = new Map();
  }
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
      vmNics: [{ ip: "10.1.0.10", mac: "fa:16:3e:00:01:10", l3NetworkUuid: "e".repeat(32) }],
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
      vmNics: [{ ip: "10.2.0.10", mac: "fa:16:3e:00:02:10", l3NetworkUuid: "e".repeat(32) }],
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
        accounts: ACCOUNTS,
        vms: [...cloud.vms.values()],
        volumes: [...cloud.volumes.values()],
        namespaces: [...cloud.namespaces.values()],
      },
    };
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
    const limits = ACCOUNTS.find((item) => item.uuid === accountUuid) ?? ACCOUNTS[0];
    const used = usedResources(accountUuid);
    if (used.cpu + cpuNum > limits.cpu) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота CPU" } } };
    }
    if (used.memory + memorySize > limits.memory) {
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
    state().namespaces.set(namespace.uuid, namespace);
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
    const limits = ACCOUNTS.find((item) => item.uuid === accountUuid) ?? ACCOUNTS[0];
    const used = usedResources(accountUuid);
    if (used.ceph + size > limits.ceph) {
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
    state().volumes.set(volume.uuid, volume);
    return { status: 200, payload: { inventory: volume } };
  }
  const quotaMatch = pathname.match(/^\/accounts\/quota\/([0-9a-f]{32})\/usages$/);
  if (method === "GET" && quotaMatch) {
    if (quotaMatch[1] !== accountUuid) {
      return { status: 403, payload: { error: { code: "SYS.1002", description: "Недостаточно прав" } } };
    }
    const limits = ACCOUNTS.find((item) => item.uuid === accountUuid) ?? ACCOUNTS[0];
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
    const limits = ACCOUNTS.find((item) => item.uuid === accountUuid) ?? ACCOUNTS[0];
    const used = usedResources(accountUuid);
    if (used.cpu + cpuNum > limits.cpu) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота CPU" } } };
    }
    if (used.memory + memorySize > limits.memory) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота памяти" } } };
    }
    if (used.disk + rootDiskSize + dataDiskSize > limits.disk) {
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
          ip: `10.0.0.${cloud.nextIp++}`,
          mac: "fa:16:3e:00:00:10",
          l3NetworkUuid: params.l3NetworkUuids?.[0] ?? networks[0].uuid,
        },
      ],
      accountUuid,
    };
    cloud.vms.set(vm.uuid, vm);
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
    return { status: 200, payload: { inventory: vm } };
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
    state().vms.delete(vmMatch[1]);
    return { status: 200, payload: {} };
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
    state().volumes.delete(volumeMatch[1]);
    return { status: 200, payload: {} };
  }

  const namespaceMatch = pathname.match(/^\/kubernetes-namespaces\/([0-9a-f]{32})$/);
  if (namespaceMatch && method === "GET") {
    const namespace = state().namespaces.get(namespaceMatch[1]);
    if (!namespace || ownerOf(namespace) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    return { status: 200, payload: { inventory: namespace } };
  }
  if (namespaceMatch && method === "DELETE") {
    const namespace = state().namespaces.get(namespaceMatch[1]);
    if (!namespace || ownerOf(namespace) !== accountUuid) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    state().namespaces.delete(namespaceMatch[1]);
    return { status: 200, payload: {} };
  }

  return {
    status: 404,
    payload: { error: { code: "SYS.1001", description: `unknown ${method} ${pathname}` } },
  };
}
