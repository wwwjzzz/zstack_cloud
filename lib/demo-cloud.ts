import { randomBytes } from "node:crypto";
import { DEMO_ACCOUNT_UUID, DEMO_SESSION } from "./demo-user.ts";

const DEMO_CPU = 8;
const DEMO_MEMORY = 16 * 1024 ** 3;
const DEMO_DISK = 200 * 1024 ** 3;
const DEMO_CEPH = 100 * 1024 ** 3;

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
};

type DemoState = {
  vms: Map<string, DemoVm>;
  volumes: Map<string, DemoVolume>;
  namespaces: Map<string, DemoNamespace>;
  nextIp: number;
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
  return globalStore.__zstackDemo;
}

function usedResources() {
  const cloud = state();
  const vms = [...cloud.vms.values()];
  const namespaces = [...cloud.namespaces.values()];
  return {
    cpu: vms.reduce((sum, vm) => sum + vm.cpuNum, 0) + namespaces.reduce((sum, item) => sum + item.cpuNum, 0),
    memory:
      vms.reduce((sum, vm) => sum + vm.memorySize, 0) + namespaces.reduce((sum, item) => sum + item.memorySize, 0),
    disk: vms.reduce((sum, vm) => sum + (vm.rootDiskSize ?? 0) + (vm.dataDiskSize ?? 0), 0),
    ceph: [...cloud.volumes.values()].reduce((sum, volume) => sum + volume.size, 0),
  };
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

  if (sessionUuid !== DEMO_SESSION) {
    return { status: 401, payload: { error: { code: "ID.1001", description: "Session expired" } } };
  }

  if (method === "DELETE" && pathname.startsWith("/accounts/sessions/")) {
    return { status: 200, payload: {} };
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
    return { status: 200, payload: { inventories: [...state().namespaces.values()] } };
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
    const used = usedResources();
    if (used.cpu + cpuNum > DEMO_CPU) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота CPU" } } };
    }
    if (used.memory + memorySize > DEMO_MEMORY) {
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
    };
    state().namespaces.set(namespace.uuid, namespace);
    return { status: 200, payload: { inventory: namespace } };
  }
  if (method === "GET" && pathname === "/volumes") {
    return { status: 200, payload: { inventories: [...state().volumes.values()] } };
  }
  if (method === "POST" && pathname === "/volumes/data") {
    const params = (record.params ?? {}) as {
      name?: string;
      description?: string;
      diskSize?: number;
      primaryStorageUuid?: string;
    };
    const size = params.diskSize ?? 0;
    const used = usedResources();
    if (used.ceph + size > DEMO_CEPH) {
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
    };
    state().volumes.set(volume.uuid, volume);
    return { status: 200, payload: { inventory: volume } };
  }
  if (method === "GET" && /^\/accounts\/quota\/[0-9a-f]{32}\/usages$/.test(pathname)) {
    const used = usedResources();
    return {
      status: 200,
      payload: {
        usages: [
          { name: "vm.cpuNum", total: DEMO_CPU, used: used.cpu },
          { name: "vm.memorySize", total: DEMO_MEMORY, used: used.memory },
          { name: "volume.capacity", total: DEMO_DISK, used: used.disk },
          { name: "ceph.capacity", total: DEMO_CEPH, used: used.ceph },
        ],
      },
    };
  }
  if (method === "GET" && pathname === "/vm-instances") {
    return { status: 200, payload: { inventories: [...state().vms.values()] } };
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
    const used = usedResources();
    if (used.cpu + cpuNum > DEMO_CPU) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота CPU" } } };
    }
    if (used.memory + memorySize > DEMO_MEMORY) {
      return { status: 400, payload: { error: { code: "QUOTA", description: "Превышена квота памяти" } } };
    }
    if (used.disk + rootDiskSize + dataDiskSize > DEMO_DISK) {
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
    };
    cloud.vms.set(vm.uuid, vm);
    return { status: 200, payload: { inventory: vm } };
  }

  const actionMatch = pathname.match(/^\/vm-instances\/([0-9a-f]{32})\/actions$/);
  if (actionMatch && method === "PUT") {
    const vm = state().vms.get(actionMatch[1]);
    if (!vm) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    if ("startVmInstance" in record) vm.state = "Running";
    if ("stopVmInstance" in record) vm.state = "Stopped";
    return { status: 200, payload: { inventory: vm } };
  }

  const vmMatch = pathname.match(/^\/vm-instances\/([0-9a-f]{32})$/);
  if (vmMatch && method === "GET") {
    const vm = state().vms.get(vmMatch[1]);
    if (!vm) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    return { status: 200, payload: { inventory: vm } };
  }
  if (vmMatch && method === "DELETE") {
    state().vms.delete(vmMatch[1]);
    return { status: 200, payload: {} };
  }

  const volumeMatch = pathname.match(/^\/volumes\/([0-9a-f]{32})$/);
  if (volumeMatch && method === "GET") {
    const volume = state().volumes.get(volumeMatch[1]);
    if (!volume) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    return { status: 200, payload: { inventory: volume } };
  }
  if (volumeMatch && method === "DELETE") {
    state().volumes.delete(volumeMatch[1]);
    return { status: 200, payload: {} };
  }

  const namespaceMatch = pathname.match(/^\/kubernetes-namespaces\/([0-9a-f]{32})$/);
  if (namespaceMatch && method === "GET") {
    const namespace = state().namespaces.get(namespaceMatch[1]);
    if (!namespace) {
      return { status: 404, payload: { error: { code: "SYS.1001", description: "not found" } } };
    }
    return { status: 200, payload: { inventory: namespace } };
  }
  if (namespaceMatch && method === "DELETE") {
    state().namespaces.delete(namespaceMatch[1]);
    return { status: 200, payload: {} };
  }

  return {
    status: 404,
    payload: { error: { code: "SYS.1001", description: `unknown ${method} ${pathname}` } },
  };
}
