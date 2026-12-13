import { createHash } from "node:crypto";
import { assertDomainAllowed, DomainLoginError, parseDomainLogin } from "./domain.ts";
import { handleDemo, importQuotaLimits } from "./demo-cloud.ts";
import { applyStoredTotals, primeDemoQuotaLimits, readAccountQuotas, writeAccountQuota, type StoredQuota } from "./quota-db.ts";
import {
  ADMIN_ACCOUNT,
  ADMIN_ACCOUNT_UUID,
  ADMIN_PASSWORD,
  ADMIN_SESSION,
  DEMO_ACCOUNT,
  DEMO_ACCOUNT_UUID,
  DEMO_DOMAIN,
  DEMO_ENDPOINT,
  DEMO_PASSWORD,
  DEMO_SESSION,
} from "./demo-user.ts";
import { GIB, quotaFromUsages } from "./quota.ts";
import type {
  AccountQuotaInput,
  AdminDirectory,
  Catalog,
  DbEngine,
  DeployInput,
  DiskOption,
  ImageOption,
  NetworkOption,
  OfferingOption,
  PortalSession,
  ResourceQuota,
  ServiceResize,
  VmService,
} from "./types";

const API_PREFIX = "/zstack/v1";
const UUID_RE = /^[0-9a-f]{32}$/i;

export class ZStackError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ZStackError";
    this.status = status;
    this.code = code;
  }
}

export class ZStackPending extends Error {
  readonly jobUuid: string;

  constructor(jobUuid: string) {
    super(
      "Операция принята облаком и ещё выполняется. Обновите список услуг через минуту.",
    );
    this.name = "ZStackPending";
    this.jobUuid = jobUuid;
  }
}

type ErrorBody = {
  error?: {
    code?: string;
    description?: string;
    details?: string;
  };
};

type VmNic = { uuid?: string; ip?: string; l3NetworkUuid?: string };
type VmVolume = { uuid?: string; size?: number; type?: string };

type VmInventory = {
  uuid?: string;
  name?: string;
  description?: string;
  state?: string;
  type?: string;
  cpuNum?: number;
  memorySize?: number;
  imageUuid?: string;
  createDate?: string | number;
  vmNics?: VmNic[];
  allVolumes?: VmVolume[];
};

export function sha512Password(password: string): string {
  return createHash("sha512").update(password, "utf8").digest("hex");
}

export function normalizeEndpoint(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new ZStackError("Укажите адрес узла управления", 400);
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    throw new ZStackError("Адрес должен начинаться с http:// или https://", 400);
  }
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withProtocol);
  } catch {
    throw new ZStackError("Адрес узла управления указан неверно", 400);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ZStackError("Адрес должен начинаться с http:// или https://", 400);
  }
  if (url.username || url.password) {
    throw new ZStackError("Не вставляйте логин и пароль в адрес узла", 400);
  }
  if (!url.hostname) {
    throw new ZStackError("Адрес узла управления указан неверно", 400);
  }
  return url.origin;
}

function assertUuid(value: string, label: string) {
  if (!UUID_RE.test(value)) {
    throw new ZStackError(`${label} указан неверно`, 400);
  }
}

function isErrorBody(payload: unknown): payload is ErrorBody {
  return Boolean(
    payload &&
      typeof payload === "object" &&
      "error" in payload &&
      (payload as ErrorBody).error &&
      typeof (payload as ErrorBody).error === "object",
  );
}

function humanLoginMessage(code: string | undefined, message: string): string {
  if (/binding account|ldapUid does not have/i.test(message)) {
    return "Пользователь домена не привязан к учётной записи ZStack";
  }
  if (code === "ID.1000" || /login validation failed in ldap/i.test(message)) {
    return "Неверная учётная запись или пароль";
  }
  return message;
}

function messageFrom(status: number, payload: unknown): { message: string; code?: string } {
  if (isErrorBody(payload) && payload.error) {
    const text = payload.error.description || payload.error.details;
    return {
      message: text || `Узел управления ответил с кодом ${status}`,
      code: payload.error.code,
    };
  }
  return { message: `Узел управления ответил с кодом ${status}` };
}

function inventoriesOf<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === "object" && "inventories" in payload) {
    const list = (payload as { inventories?: unknown }).inventories;
    if (Array.isArray(list)) return list as T[];
  }
  return [];
}

function inventoryOf<T>(payload: unknown): T | null {
  if (payload && typeof payload === "object" && "inventory" in payload) {
    const inventory = (payload as { inventory?: unknown }).inventory;
    if (inventory && typeof inventory === "object") return inventory as T;
  }
  return null;
}

function jobUuidFrom(location: string): string | null {
  const match = location.match(/api-jobs\/([0-9a-f]{32})/i);
  return match?.[1] ?? null;
}

const DB_MARK = "portal-db";
const CEPH_MARK = "portal-ceph";

function encodeDatabase(engine: DbEngine, clusterName: string, description: string): string {
  return [DB_MARK, engine, clusterName, description].join("\u001f");
}

function encodeCeph(poolName: string, description: string): string {
  return [CEPH_MARK, poolName, description].join("\u001f");
}

function mapPortalVolume(volume: VolumeInventory): VmService | null {
  if (!volume.uuid || !volume.name || !volume.description) return null;
  const [mark, second, third, description] = volume.description.split("\u001f");
  const base = {
    uuid: volume.uuid,
    name: volume.name,
    description: description ?? "",
    state: "Ready" as const,
    cpuNum: 0,
    memorySize: 0,
    ips: [] as string[],
    diskSize: volume.size ?? 0,
    createdAt: volume.createDate ?? null,
    imageUuid: null,
  };
  if (mark === DB_MARK && isEngine(second)) {
    return { ...base, kind: "database", engine: second, clusterName: third || "кластер" };
  }
  if (mark === CEPH_MARK && second) {
    return { ...base, description: third ?? "", kind: "ceph", poolName: second };
  }
  return null;
}

function isEngine(value: string | undefined): value is DbEngine {
  return value === "postgresql" || value === "clickhouse";
}

const NAMESPACE_NAME = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;

function namespaceName(value: string): string {
  const name = value.trim();
  if (!NAMESPACE_NAME.test(name) || name.length > 63) {
    throw new ZStackError("Имя namespace: латиница в нижнем регистре, цифры и дефис, до 63 символов", 400);
  }
  return name;
}

function mapNamespace(namespace: NamespaceInventory): VmService | null {
  if (!namespace.uuid || !namespace.name) return null;
  return {
    uuid: namespace.uuid,
    name: namespace.name,
    description: namespace.description ?? "",
    state: namespace.state || "Active",
    kind: "namespace",
    cpuNum: namespace.cpuNum ?? 0,
    memorySize: namespace.memorySize ?? 0,
    ips: [],
    diskSize: 0,
    createdAt: namespace.createDate ?? null,
    imageUuid: null,
    clusterName: namespace.clusterName || "кластер",
  };
}

function createdAtValue(value: string | number | null): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function mapVm(vm: VmInventory): VmService | null {
  if (!vm.uuid || !vm.name) return null;
  const nics = (vm.vmNics ?? [])
    .filter((nic) => nic.l3NetworkUuid)
    .map((nic) => ({
      uuid: nic.uuid,
      ip: nic.ip ?? "",
      l3NetworkUuid: nic.l3NetworkUuid as string,
    }));
  const ips = nics.map((nic) => nic.ip).filter((ip) => ip.length > 0);
  const volumes = vm.allVolumes ?? [];
  const typed = (type: string) => volumes.filter((volume) => volume.type === type).reduce((sum, volume) => sum + (volume.size ?? 0), 0);
  return {
    uuid: vm.uuid,
    name: vm.name,
    description: vm.description ?? "",
    state: vm.state ?? "Unknown",
    kind: "vm",
    cpuNum: vm.cpuNum ?? 0,
    memorySize: vm.memorySize ?? 0,
    ips,
    diskSize: volumes.reduce((sum, volume) => sum + (volume.size ?? 0), 0),
    rootDiskSize: typed("Root"),
    dataDiskSize: typed("Data"),
    rootVolumeUuid: volumes.find((volume) => volume.type === "Root")?.uuid ?? null,
    dataVolumeUuid: volumes.find((volume) => volume.type === "Data")?.uuid ?? null,
    createdAt: vm.createDate ?? null,
    imageUuid: vm.imageUuid ?? null,
    l3NetworkUuid: nics[0]?.l3NetworkUuid ?? null,
    nics,
  };
}

async function readPayload(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export class ZStackClient {
  private readonly endpoint: string;
  private readonly sessionUuid: string | null;
  private readonly accountUuid: string;

  constructor(endpoint: string, sessionUuid: string | null, accountUuid = "") {
    this.endpoint = endpoint;
    this.sessionUuid = sessionUuid;
    this.accountUuid = accountUuid;
  }

  static async login(
    endpointInput: string,
    accountName: string,
    password: string,
    options?: { method?: "account" | "domain"; domain?: string },
  ): Promise<PortalSession> {
    if (options?.method === "domain") {
      return ZStackClient.loginByDomain(endpointInput, options.domain ?? "", accountName, password);
    }
    const account = accountName.trim();
    if (!account || !password) {
      throw new ZStackError("Укажите учётную запись и пароль", 400);
    }
    if (account === ADMIN_ACCOUNT && password === ADMIN_PASSWORD) {
      return {
        endpoint: DEMO_ENDPOINT,
        sessionUuid: ADMIN_SESSION,
        accountUuid: ADMIN_ACCOUNT_UUID,
        accountName: account,
        role: "admin" as const,
        loginMethod: "account" as const,
      };
    }
    if (account === DEMO_ACCOUNT) {
      if (password !== DEMO_PASSWORD) {
        throw new ZStackError("Неверная учётная запись или пароль", 401, "ID.1000");
      }
      return {
        endpoint: DEMO_ENDPOINT,
        sessionUuid: DEMO_SESSION,
        accountUuid: DEMO_ACCOUNT_UUID,
        accountName: account,
        role: "user" as const,
        loginMethod: "account" as const,
      };
    }
    const endpoint = normalizeEndpoint(endpointInput);
    const client = new ZStackClient(endpoint, null);
    const payload = await client.call("PUT", "/accounts/login", {
      logInByAccount: {
        accountName: account,
        password: sha512Password(password),
      },
    });
    const inventory = inventoryOf<{ uuid?: string; accountUuid?: string }>(payload);
    if (!inventory?.uuid) {
      throw new ZStackError("ZStack не вернул сессию", 502);
    }
    return {
      endpoint,
      sessionUuid: inventory.uuid,
      accountUuid: inventory.accountUuid ?? "",
      accountName: account,
      role: "user" as const,
      loginMethod: "account" as const,
    };
  }

  private static async loginByDomain(
    endpointInput: string,
    domainInput: string,
    username: string,
    password: string,
  ): Promise<PortalSession> {
    if (!password) {
      throw new ZStackError("Укажите пользователя домена и пароль", 400);
    }
    let identity;
    try {
      identity = parseDomainLogin(domainInput, username);
    } catch (error) {
      if (error instanceof DomainLoginError) throw new ZStackError(error.message, error.status);
      throw error;
    }
    if (identity.domain === DEMO_DOMAIN && identity.accountName === DEMO_ACCOUNT) {
      if (password !== DEMO_PASSWORD) {
        throw new ZStackError("Неверная учётная запись или пароль", 401, "ID.1000");
      }
      return {
        endpoint: DEMO_ENDPOINT,
        sessionUuid: DEMO_SESSION,
        accountUuid: DEMO_ACCOUNT_UUID,
        accountName: identity.accountName,
        role: "user" as const,
        loginMethod: "domain" as const,
        domain: identity.domain,
      };
    }
    try {
      assertDomainAllowed(identity.domain);
    } catch (error) {
      if (error instanceof DomainLoginError) throw new ZStackError(error.message, error.status);
      throw error;
    }
    const endpoint = normalizeEndpoint(endpointInput);
    const client = new ZStackClient(endpoint, null);
    const payload = await client.call("PUT", "/ldap/login", {
      logInByLdap: {
        uid: identity.uid,
        password,
      },
    });
    const inventory = inventoryOf<{ uuid?: string; accountUuid?: string }>(payload);
    if (!inventory?.uuid) {
      throw new ZStackError("ZStack не вернул сессию", 502);
    }
    const accountType =
      payload && typeof payload === "object" && "accountInventory" in payload
        ? (payload as { accountInventory?: { type?: string } }).accountInventory?.type
        : undefined;
    return {
      endpoint,
      sessionUuid: inventory.uuid,
      accountUuid: inventory.accountUuid ?? "",
      accountName: identity.accountName,
      role: accountType === "SystemAdmin" ? ("admin" as const) : ("user" as const),
      loginMethod: "domain" as const,
      domain: identity.domain,
    };
  }

  async adminDirectory(): Promise<AdminDirectory> {
    const payload = await this.call("GET", "/admin/directory");
    if (!payload || typeof payload !== "object") {
      throw new ZStackError("Облако не вернуло сводку", 502);
    }
    const body = payload as {
      capacity?: { cpu?: number; memory?: number; disk?: number; ceph?: number };
      accounts?: { uuid?: string; name?: string; cpu?: number; memory?: number; disk?: number; ceph?: number }[];
      vms?: (VmInventory & { accountUuid?: string })[];
      volumes?: (VolumeInventory & { accountUuid?: string })[];
      namespaces?: (NamespaceInventory & { accountUuid?: string })[];
    };
    const capacity = body.capacity ?? {};
    const totals = { cpu: 0, memory: 0, disk: 0, ceph: 0 };
    const storedQuotas = new Map((await readAccountQuotas()).map((row) => [row.accountUuid, row]));
    const accounts = (body.accounts ?? [])
      .filter((account) => account.uuid && account.name)
      .map((account) => {
        const accountUuid = account.uuid as string;
        const stored = storedQuotas.get(accountUuid);
        const cpuLimit = stored?.cpu ?? account.cpu;
        const memoryLimit = stored?.memory ?? account.memory;
        const diskLimit = stored?.disk ?? account.disk;
        const cephLimit = stored?.ceph ?? account.ceph;
        const owned = (item: { accountUuid?: string }) => (item.accountUuid || DEMO_ACCOUNT_UUID) === accountUuid;
        const services = [
          ...(body.vms ?? []).filter(owned).map(mapVm),
          ...(body.volumes ?? []).filter(owned).map(mapPortalVolume),
          ...(body.namespaces ?? []).filter(owned).map(mapNamespace),
        ].filter((service): service is VmService => service !== null);
        const used = services.reduce(
          (sum, service) => ({
            cpu: sum.cpu + service.cpuNum,
            memory: sum.memory + service.memorySize,
            disk: sum.disk + (service.kind === "vm" ? service.diskSize : 0),
            ceph: sum.ceph + (service.kind === "vm" ? 0 : service.diskSize),
          }),
          { cpu: 0, memory: 0, disk: 0, ceph: 0 },
        );
        totals.cpu += used.cpu;
        totals.memory += used.memory;
        totals.disk += used.disk;
        totals.ceph += used.ceph;
        return {
          accountName: account.name as string,
          accountUuid,
          quota: quotaFromUsages([
            { name: "vm.cpuNum", total: cpuLimit, used: used.cpu },
            { name: "vm.memorySize", total: memoryLimit, used: used.memory },
            { name: "volume.capacity", total: diskLimit, used: used.disk },
            { name: "ceph.capacity", total: cephLimit, used: used.ceph },
          ]),
          services: services.sort((a, b) => createdAtValue(b.createdAt) - createdAtValue(a.createdAt)),
        };
      })
      .sort((a, b) => a.accountName.localeCompare(b.accountName, "ru"));
    return {
      capacity: quotaFromUsages([
        { name: "vm.cpuNum", total: capacity.cpu, used: totals.cpu },
        { name: "vm.memorySize", total: capacity.memory, used: totals.memory },
        { name: "volume.capacity", total: capacity.disk, used: totals.disk },
        { name: "ceph.capacity", total: capacity.ceph, used: totals.ceph },
      ]),
      accounts,
    };
  }

  async logout(): Promise<void> {
    if (!this.sessionUuid) return;
    try {
      await this.raw("DELETE", `/accounts/sessions/${this.sessionUuid}`, undefined, 8000);
    } catch {
      // Local sign-out still proceeds when the management node is unreachable.
    }
  }

  async listCatalog(): Promise<Catalog> {
    const [images, offerings, networks, disks] = await Promise.all([
      this.query<ImageRecord>("/images", ["state=Enabled", "status=Ready"]),
      this.query<OfferingRecord>("/instance-offerings", ["state=Enabled"]),
      this.query<NetworkRecord>("/l3-networks", ["state=Enabled"]),
      this.query<DiskRecord>("/disk-offerings", ["state=Enabled"]),
    ]);

    return {
      images: images
        .filter((image) => image.system !== true && image.mediaType !== "DataVolumeTemplate")
        .map((image) => ({
          uuid: image.uuid,
          name: image.name,
          platform: image.platform || "Other",
          mediaType: image.mediaType || "",
          format: image.format || "",
          size: image.size ?? 0,
        }))
        .sort(byName),
      quota: await this.resourceQuota(),
      offerings: offerings
        .filter((offering) => !offering.type || offering.type === "UserVm")
        .map((offering) => ({
          uuid: offering.uuid,
          name: offering.name,
          cpuNum: offering.cpuNum ?? 0,
          memorySize: offering.memorySize ?? 0,
        }))
        .sort(byName),
      networks: networks
        .filter((network) => network.system !== true && network.category !== "System")
        .map((network) => ({
          uuid: network.uuid,
          name: network.name,
          category: network.category || "",
        }))
        .sort(byName),
      disks: disks
        .map((disk) => ({
          uuid: disk.uuid,
          name: disk.name,
          diskSize: disk.diskSize ?? 0,
        }))
        .sort(byName),
      clusters: (await this.optionalInventories<DbClusterRecord>("/database-clusters"))
        .filter((cluster): cluster is DbClusterRecord & { engine: DbEngine } => isEngine(cluster.engine))
        .map((cluster) => ({
          uuid: cluster.uuid,
          name: cluster.name,
          engine: cluster.engine,
        }))
        .sort(byName),
      cephPools: (await this.optionalInventories<PrimaryStorageRecord>("/primary-storage", ["type=Ceph"]))
        .filter((pool) => pool.type === "Ceph" && pool.uuid && pool.name)
        .map((pool) => ({ uuid: pool.uuid, name: pool.name }))
        .sort(byName),
      kubernetesClusters: (await this.optionalInventories<KubernetesClusterRecord>("/kubernetes-clusters"))
        .filter((cluster) => cluster.uuid && cluster.name)
        .map((cluster) => ({ uuid: cluster.uuid, name: cluster.name }))
        .sort(byName),
    };
  }

  async getService(uuid: string): Promise<VmService> {
    assertUuid(uuid, "Услуга");
    const vm = await this.getVm(uuid);
    if (vm) return this.decorateVm(vm);
    const volume = await this.getVolume(uuid);
    const mapped = volume ? mapPortalVolume(volume) : null;
    if (mapped) return mapped;
    const namespace = await this.getNamespace(uuid);
    if (namespace) return namespace;
    throw new ZStackError("Услуга не найдена", 404);
  }

  async updateAccountQuota(accountUuid: string, input: AccountQuotaInput): Promise<void> {
    assertUuid(accountUuid, "Учётка");
    const directory = await this.adminDirectory();
    const account = directory.accounts.find((item) => item.accountUuid === accountUuid);
    if (!account) throw new ZStackError("Учётка не найдена", 404);
    const specs: { name: string; value: number; next: number | null; used: number; label: string; unit: string }[] = [
      { name: "vm.cpuNum", value: input.cpu ?? -1, next: input.cpu, used: account.quota.cpu.used, label: "CPU", unit: "vCPU" },
      {
        name: "vm.memorySize",
        value: input.memoryGiB === null ? -1 : input.memoryGiB * GIB,
        next: input.memoryGiB,
        used: account.quota.memoryGiB.used,
        label: "памяти",
        unit: "ГиБ",
      },
      {
        name: "volume.capacity",
        value: input.diskGiB === null ? -1 : input.diskGiB * GIB,
        next: input.diskGiB,
        used: account.quota.diskGiB.used,
        label: "диска",
        unit: "ГиБ",
      },
      {
        name: "ceph.capacity",
        value: input.cephGiB === null ? -1 : input.cephGiB * GIB,
        next: input.cephGiB,
        used: account.quota.cephGiB.used,
        label: "Ceph",
        unit: "ГиБ",
      },
    ];
    for (const spec of specs) assertNewLimit(spec.next, spec.used, spec.label, spec.unit);
    for (const spec of specs) {
      await this.call("PUT", `/accounts/quota/${accountUuid}/actions`, {
        updateQuota: { name: spec.name, value: spec.value },
      });
    }
    const record: StoredQuota = {
      accountUuid,
      cpu: input.cpu ?? -1,
      memory: input.memoryGiB === null ? -1 : input.memoryGiB * GIB,
      disk: input.diskGiB === null ? -1 : input.diskGiB * GIB,
      ceph: input.cephGiB === null ? -1 : input.cephGiB * GIB,
    };
    try {
      await writeAccountQuota(record);
    } catch (error) {
      throw new ZStackError(error instanceof Error ? error.message : "Не удалось записать квоту", 502);
    }
    importQuotaLimits([record]);
  }

  async listServices(): Promise<VmService[]> {
    const vms = await this.query<VmInventory>("/vm-instances", ["type=UserVm", "state!=Destroyed"], {
      limit: "100",
      sort: "-createDate",
    });
    const databases = (await this.optionalInventories<VolumeInventory>("/volumes", ["type=Data"]))
      .map(mapPortalVolume)
      .filter((service): service is VmService => service !== null);
    const namespaces = (await this.optionalInventories<NamespaceInventory>("/kubernetes-namespaces"))
      .map(mapNamespace)
      .filter((service): service is VmService => service !== null);
    return [...vms.map(mapVm).filter((vm): vm is VmService => vm !== null), ...databases, ...namespaces]
      .filter((service) => service.state !== "Destroyed" && service.state !== "Expunging")
      .sort((a, b) => createdAtValue(b.createdAt) - createdAtValue(a.createdAt));
  }

  async deploy(input: DeployInput): Promise<VmService> {
    const name = input.name.trim();
    if (!name || name.length > 255) {
      throw new ZStackError("Укажите имя сервера короче 255 символов", 400);
    }
    const description = (input.description ?? "").trim();
    if (description.length > 2048) {
      throw new ZStackError("Описание слишком длинное", 400);
    }
    assertUuid(input.imageUuid, "Образ");
    assertUuid(input.l3NetworkUuid, "Сеть");
    const cpuNum = wholeNumber(input.cpuNum, "Количество CPU");
    const memoryGiB = wholeNumber(input.memoryGiB, "Память");
    const diskGiB = wholeNumber(input.diskGiB, "Размер диска");
    const dataDiskGiB = input.kind === "vm-disk" ? wholeNumber(input.dataDiskGiB ?? Number.NaN, "Диск данных") : 0;

    const catalog = await this.listCatalog();
    const image = catalog.images.find((item) => item.uuid === input.imageUuid);
    const network = catalog.networks.find((item) => item.uuid === input.l3NetworkUuid);
    if (!image) throw new ZStackError("Образ не найден среди доступных", 400);
    if (!network) throw new ZStackError("Сеть не найдена среди доступных", 400);
    assertWithinQuota(cpuNum, catalog.quota.cpu.remaining, "CPU", "vCPU");
    assertWithinQuota(memoryGiB, catalog.quota.memoryGiB.remaining, "памяти", "ГиБ");
    assertWithinQuota(diskGiB + dataDiskGiB, catalog.quota.diskGiB.remaining, "диска", "ГиБ");

    const params: Record<string, unknown> = {
      name,
      imageUuid: input.imageUuid,
      l3NetworkUuids: [input.l3NetworkUuid],
      defaultL3NetworkUuid: input.l3NetworkUuid,
      type: "UserVm",
      strategy: "InstantStart",
      cpuNum,
      memorySize: memoryGiB * GIB,
      rootDiskSize: diskGiB * GIB,
    };
    if (catalog.offerings[0]) params.instanceOfferingUuid = catalog.offerings[0].uuid;
    if (description) params.description = description;
    if (dataDiskGiB > 0) params.dataDiskSizes = [dataDiskGiB * GIB];

    const payload = await this.call("POST", "/vm-instances", { params });
    const vm = mapVm(inventoryOf<VmInventory>(payload) ?? {});
    if (!vm) {
      throw new ZStackError("ZStack не вернул созданный сервер", 502);
    }
    return vm;
  }

  async deployDatabase(input: {
    name: string;
    description?: string;
    clusterUuid: string;
    cephPoolUuid: string;
    cephGiB: number;
  }): Promise<VmService> {
    const name = input.name.trim();
    if (!name || name.length > 255) {
      throw new ZStackError("Укажите имя базы короче 255 символов", 400);
    }
    const description = (input.description ?? "").trim();
    if (description.length > 2048) {
      throw new ZStackError("Описание слишком длинное", 400);
    }
    assertUuid(input.clusterUuid, "Кластер");
    assertUuid(input.cephPoolUuid, "Хранилище Ceph");
    const cephGiB = wholeNumber(input.cephGiB, "Место в Ceph");

    const catalog = await this.listCatalog();
    const cluster = catalog.clusters.find((item) => item.uuid === input.clusterUuid);
    const pool = catalog.cephPools.find((item) => item.uuid === input.cephPoolUuid);
    if (!cluster) throw new ZStackError("Кластер не найден среди уже созданных", 400);
    if (!pool) throw new ZStackError("Хранилище Ceph не найдено", 400);
    assertWithinQuota(cephGiB, catalog.quota.cephGiB.remaining, "Ceph", "ГиБ");

    const payload = await this.call("POST", "/volumes/data", {
      params: {
        name,
        description: encodeDatabase(cluster.engine, cluster.name, description),
        diskSize: cephGiB * GIB,
        primaryStorageUuid: pool.uuid,
      },
    });
    const service = mapPortalVolume(inventoryOf<VolumeInventory>(payload) ?? {});
    if (!service) {
      throw new ZStackError("Облако не вернуло выделенное место", 502);
    }
    return service;
  }

  async deployCeph(input: { name: string; description?: string; cephPoolUuid: string; cephGiB: number }): Promise<VmService> {
    const name = input.name.trim();
    if (!name || name.length > 255) {
      throw new ZStackError("Укажите имя тома короче 255 символов", 400);
    }
    const description = (input.description ?? "").trim();
    if (description.length > 2048) {
      throw new ZStackError("Описание слишком длинное", 400);
    }
    assertUuid(input.cephPoolUuid, "Хранилище Ceph");
    const cephGiB = wholeNumber(input.cephGiB, "Место в Ceph");
    const catalog = await this.listCatalog();
    const pool = catalog.cephPools.find((item) => item.uuid === input.cephPoolUuid);
    if (!pool) throw new ZStackError("Локальное хранилище Ceph не найдено", 400);
    assertWithinQuota(cephGiB, catalog.quota.cephGiB.remaining, "Ceph", "ГиБ");

    const payload = await this.call("POST", "/volumes/data", {
      params: {
        name,
        description: encodeCeph(pool.name, description),
        diskSize: cephGiB * GIB,
        primaryStorageUuid: pool.uuid,
      },
    });
    const service = mapPortalVolume(inventoryOf<VolumeInventory>(payload) ?? {});
    if (!service) {
      throw new ZStackError("Облако не вернуло выделенное место", 502);
    }
    return service;
  }

  async deployNamespace(input: {
    name: string;
    description?: string;
    clusterUuid: string;
    cpuNum: number;
    memoryGiB: number;
  }): Promise<VmService> {
    const name = namespaceName(input.name);
    const description = (input.description ?? "").trim();
    if (description.length > 2048) {
      throw new ZStackError("Описание слишком длинное", 400);
    }
    assertUuid(input.clusterUuid, "Кластер Kubernetes");
    const cpuNum = wholeNumber(input.cpuNum, "CPU");
    const memoryGiB = wholeNumber(input.memoryGiB, "Память");
    const catalog = await this.listCatalog();
    const cluster = catalog.kubernetesClusters.find((item) => item.uuid === input.clusterUuid);
    if (!cluster) throw new ZStackError("Кластер Kubernetes не найден среди уже созданных", 400);
    assertWithinQuota(cpuNum, catalog.quota.cpu.remaining, "CPU", "vCPU");
    assertWithinQuota(memoryGiB, catalog.quota.memoryGiB.remaining, "памяти", "ГиБ");

    const payload = await this.call("POST", "/kubernetes-namespaces", {
      params: {
        name,
        description,
        clusterUuid: cluster.uuid,
        cpuNum,
        memorySize: memoryGiB * GIB,
      },
    });
    const service = mapNamespace(inventoryOf<NamespaceInventory>(payload) ?? {});
    if (!service) {
      throw new ZStackError("Облако не вернуло namespace", 502);
    }
    return service;
  }

  async act(uuid: string, action: "start" | "stop"): Promise<void> {
    assertUuid(uuid, "Сервер");
    const body =
      action === "start"
        ? { startVmInstance: {} }
        : { stopVmInstance: { type: "grace" } };
    await this.call("PUT", `/vm-instances/${uuid}/actions`, body);
  }

  async reboot(uuid: string): Promise<void> {
    assertUuid(uuid, "Сервер");
    const vm = await this.getVm(uuid);
    if (!vm) throw new ZStackError("Услуга не найдена", 404);
    if (vm.state !== "Running") {
      throw new ZStackError("Перезагрузить можно только работающий сервер", 400);
    }
    await this.call("PUT", `/vm-instances/${uuid}/actions`, { rebootVmInstance: {} });
  }

  async renameService(uuid: string, input: { name: string; description?: string }): Promise<VmService> {
    assertUuid(uuid, "Услуга");
    const service = await this.getService(uuid);
    const description = (input.description ?? "").trim();
    if (description.length > 2048) throw new ZStackError("Описание слишком длинное", 400);
    const name = service.kind === "namespace" ? namespaceName(input.name) : input.name.trim();
    if (service.kind !== "namespace" && (!name || name.length > 255)) {
      throw new ZStackError("Укажите имя короче 255 символов", 400);
    }
    if (service.kind === "vm") {
      await this.call("PUT", `/vm-instances/${uuid}/actions`, { updateVmInstance: { name, description } });
    } else if (service.kind === "database") {
      await this.call("PUT", `/volumes/${uuid}/actions`, {
        updateVolume: { name, description: encodeDatabase(service.engine ?? "postgresql", service.clusterName || "кластер", description) },
      });
    } else if (service.kind === "ceph") {
      await this.call("PUT", `/volumes/${uuid}/actions`, {
        updateVolume: { name, description: encodeCeph(service.poolName || "хранилище", description) },
      });
    } else {
      await this.call("PUT", `/kubernetes-namespaces/${uuid}`, { params: { name, description } });
    }
    return this.getService(uuid);
  }

  async addDataDisk(uuid: string, diskGiB: number): Promise<VmService> {
    assertUuid(uuid, "Сервер");
    const size = wholeNumber(diskGiB, "Диск данных");
    const service = await this.getService(uuid);
    if (service.kind !== "vm") throw new ZStackError("Диск данных добавляется только виртуальному серверу", 400);
    if ((service.dataDiskSize ?? 0) > 0) throw new ZStackError("Диск данных уже есть. Его можно увеличить", 400);
    if (service.state !== "Running" && service.state !== "Stopped") {
      throw new ZStackError("Диск можно добавить у работающего или остановленного сервера", 400);
    }
    const catalog = await this.listCatalog();
    assertWithinQuota(size, catalog.quota.diskGiB.remaining, "диска", "ГиБ");
    if (this.endpoint === DEMO_ENDPOINT) {
      const payload = await this.call("POST", `/vm-instances/${uuid}/data-volumes`, { params: { diskSize: size * GIB } });
      const vm = mapVm(inventoryOf<VmInventory>(payload) ?? {});
      if (!vm) throw new ZStackError("Облако не вернуло обновлённый сервер", 502);
      return this.decorateVm(vm);
    }
    const created = await this.call("POST", "/volumes/data", {
      params: { name: `${service.name}-data`, diskSize: size * GIB },
    });
    const volume = inventoryOf<{ uuid?: string }>(created);
    if (!volume?.uuid) throw new ZStackError("Облако не вернуло диск данных", 502);
    await this.call("POST", `/volumes/${volume.uuid}/vm-instances/${uuid}`);
    return this.getService(uuid);
  }

  async attachNic(uuid: string, l3NetworkUuid: string): Promise<VmService> {
    assertUuid(uuid, "Сервер");
    assertUuid(l3NetworkUuid, "Сеть");
    const service = await this.getService(uuid);
    if (service.kind !== "vm") {
      throw new ZStackError("Сетевой адаптер добавляется только виртуальному серверу", 400);
    }
    if (service.state !== "Running" && service.state !== "Stopped") {
      throw new ZStackError("Добавить адаптер можно у работающего или остановленного сервера", 400);
    }
    const catalog = await this.listCatalog();
    const network = catalog.networks.find((item) => item.uuid === l3NetworkUuid);
    if (!network) throw new ZStackError("Сеть не найдена среди доступных", 400);
    if ((service.nics ?? []).some((nic) => nic.l3NetworkUuid === l3NetworkUuid)) {
      throw new ZStackError("На этой сети адаптер уже есть", 400);
    }
    await this.call("POST", `/vm-instances/${uuid}/l3-networks/${l3NetworkUuid}`, { params: {} });
    return this.getService(uuid);
  }

  async detachNic(uuid: string, l3NetworkUuid: string): Promise<VmService> {
    assertUuid(uuid, "Сервер");
    assertUuid(l3NetworkUuid, "Сеть");
    const service = await this.getService(uuid);
    if (service.kind !== "vm") {
      throw new ZStackError("Сетевой адаптер есть только у виртуального сервера", 400);
    }
    if (service.state !== "Running" && service.state !== "Stopped") {
      throw new ZStackError("Удалить адаптер можно у работающего или остановленного сервера", 400);
    }
    const nics = service.nics ?? [];
    const nic = nics.find((item) => item.l3NetworkUuid === l3NetworkUuid);
    if (!nic) throw new ZStackError("Сетевой адаптер не найден", 404);
    if (nics.length <= 1) {
      throw new ZStackError("Нельзя удалить последний сетевой адаптер", 400);
    }
    if (nic.uuid) {
      await this.call("DELETE", `/vm-instances/nics/${nic.uuid}`);
    } else {
      await this.call("DELETE", `/vm-instances/${uuid}/l3-networks/${l3NetworkUuid}`);
    }
    const updated = await this.getService(uuid);
    if (updated.uuid !== uuid || updated.kind !== "vm") {
      throw new ZStackError("Облако не вернуло тот же сервер", 502);
    }
    return updated;
  }

  async resize(uuid: string, input: ServiceResize): Promise<VmService> {
    assertUuid(uuid, "Услуга");
    const service = await this.getService(uuid);
    return this.applyResize(uuid, service, input);
  }

  async resizeService(uuid: string, input: ServiceResize): Promise<VmService> {
    return this.resize(uuid, input);
  }

  private async applyResize(uuid: string, service: VmService, input: ServiceResize): Promise<VmService> {
    if (service.kind === "vm") {
      return this.resizeVm(uuid, service, input);
    }
    if (service.kind === "namespace") {
      return this.resizeNamespace(uuid, service, input);
    }
    if (service.kind === "database" || service.kind === "ceph") {
      return this.resizeVolume(uuid, service, input);
    }
    throw new ZStackError("Эту услугу нельзя увеличить", 400);
  }

  private async resizeVm(uuid: string, service: VmService, input: ServiceResize): Promise<VmService> {
    const currentCpu = service.cpuNum;
    const currentMemoryGiB = Math.round(service.memorySize / GIB);
    const currentRootGiB = Math.round((service.rootDiskSize ?? 0) / GIB);
    const currentDataGiB = Math.round((service.dataDiskSize ?? 0) / GIB);

    const nextCpu = input.cpuNum;
    const nextMemoryGiB = input.memoryGiB;
    const nextRootGiB = input.diskGiB;
    const nextDataGiB = input.dataDiskGiB;

    if (
      nextCpu === undefined &&
      nextMemoryGiB === undefined &&
      nextRootGiB === undefined &&
      nextDataGiB === undefined
    ) {
      throw new ZStackError("Укажите CPU, память или диск больше текущих значений", 400);
    }
    if (input.cephGiB !== undefined) {
      throw new ZStackError("Для виртуального сервера указывают CPU, память и диск", 400);
    }
    if (nextDataGiB !== undefined && currentDataGiB < 1) {
      throw new ZStackError("У этой машины нет диска данных", 400);
    }

    assertNotBelow(nextCpu, currentCpu, "CPU", "vCPU");
    assertNotBelow(nextMemoryGiB, currentMemoryGiB, "Память", "ГиБ");
    assertNotBelow(nextRootGiB, currentRootGiB, "Корневой диск", "ГиБ");
    assertNotBelow(nextDataGiB, currentDataGiB, "Диск данных", "ГиБ");

    const deltaCpu = (nextCpu ?? currentCpu) - currentCpu;
    const deltaMemoryGiB = (nextMemoryGiB ?? currentMemoryGiB) - currentMemoryGiB;
    const deltaRootGiB = (nextRootGiB ?? currentRootGiB) - currentRootGiB;
    const deltaDataGiB = (nextDataGiB ?? currentDataGiB) - currentDataGiB;
    const deltaDiskGiB = deltaRootGiB + deltaDataGiB;

    if (deltaCpu === 0 && deltaMemoryGiB === 0 && deltaDiskGiB === 0) {
      throw new ZStackError("Укажите хотя бы одно значение больше текущего", 400);
    }

    if (
      (deltaCpu > 0 || deltaMemoryGiB > 0 || deltaDiskGiB > 0) &&
      service.state !== "Stopped"
    ) {
      throw new ZStackError("Остановите виртуальный сервер перед изменением ресурсов", 400);
    }

    const catalog = await this.listCatalog();
    if (deltaCpu > 0) assertWithinQuota(deltaCpu, catalog.quota.cpu.remaining, "CPU", "vCPU");
    if (deltaMemoryGiB > 0) {
      assertWithinQuota(deltaMemoryGiB, catalog.quota.memoryGiB.remaining, "памяти", "ГиБ");
    }
    if (deltaDiskGiB > 0) assertWithinQuota(deltaDiskGiB, catalog.quota.diskGiB.remaining, "диска", "ГиБ");

    if (this.endpoint === DEMO_ENDPOINT) {
      const params: Record<string, number> = {};
      if (nextCpu !== undefined) params.cpuNum = nextCpu;
      if (nextMemoryGiB !== undefined) params.memorySize = nextMemoryGiB * GIB;
      if (nextRootGiB !== undefined) params.rootDiskSize = nextRootGiB * GIB;
      if (nextDataGiB !== undefined) params.dataDiskSize = nextDataGiB * GIB;
      const payload = await this.call("PUT", `/vm-instances/${uuid}/resize`, { params });
      const vm = mapVm(inventoryOf<VmInventory>(payload) ?? {});
      if (!vm) throw new ZStackError("Облако не вернуло обновлённый сервер", 502);
      return this.decorateVm(vm);
    }

    const instanceUpdate: Record<string, number> = {};
    if (deltaCpu > 0 && nextCpu !== undefined) instanceUpdate.cpuNum = nextCpu;
    if (deltaMemoryGiB > 0 && nextMemoryGiB !== undefined) instanceUpdate.memorySize = nextMemoryGiB * GIB;
    if (Object.keys(instanceUpdate).length > 0) {
      await this.call("PUT", `/vm-instances/${uuid}/actions`, { updateVmInstance: instanceUpdate });
    }
    if (deltaRootGiB > 0 && nextRootGiB !== undefined) {
      if (!service.rootVolumeUuid) throw new ZStackError("У сервера не найден корневой диск", 400);
      await this.call("PUT", `/volumes/resize/${service.rootVolumeUuid}/actions`, {
        resizeRootVolume: { size: nextRootGiB * GIB },
      });
    }
    if (deltaDataGiB > 0 && nextDataGiB !== undefined) {
      if (!service.dataVolumeUuid) throw new ZStackError("У сервера не найден диск данных", 400);
      await this.call("PUT", `/volumes/data/resize/${service.dataVolumeUuid}/actions`, {
        resizeDataVolume: { size: nextDataGiB * GIB },
      });
    }
    return this.getService(uuid);
  }

  private async resizeNamespace(uuid: string, service: VmService, input: ServiceResize): Promise<VmService> {
    const currentCpu = service.cpuNum;
    const currentMemoryGiB = Math.round(service.memorySize / GIB);
    const nextCpu = input.cpuNum;
    const nextMemoryGiB = input.memoryGiB;

    if (nextCpu === undefined && nextMemoryGiB === undefined) {
      throw new ZStackError("Укажите CPU или память больше текущих значений", 400);
    }
    if (input.diskGiB !== undefined || input.dataDiskGiB !== undefined || input.cephGiB !== undefined) {
      throw new ZStackError("Для namespace указывают только CPU и память", 400);
    }

    assertNotBelow(nextCpu, currentCpu, "CPU", "vCPU");
    assertNotBelow(nextMemoryGiB, currentMemoryGiB, "Память", "ГиБ");

    const deltaCpu = (nextCpu ?? currentCpu) - currentCpu;
    const deltaMemoryGiB = (nextMemoryGiB ?? currentMemoryGiB) - currentMemoryGiB;
    if (deltaCpu === 0 && deltaMemoryGiB === 0) {
      throw new ZStackError("Укажите хотя бы одно значение больше текущего", 400);
    }

    const catalog = await this.listCatalog();
    if (deltaCpu > 0) assertWithinQuota(deltaCpu, catalog.quota.cpu.remaining, "CPU", "vCPU");
    if (deltaMemoryGiB > 0) {
      assertWithinQuota(deltaMemoryGiB, catalog.quota.memoryGiB.remaining, "памяти", "ГиБ");
    }

    if (this.endpoint !== DEMO_ENDPOINT) {
      throw new ZStackError("У настоящего узла ZStack нет API namespace. Увеличение доступно в локальном облаке", 501);
    }

    const params: Record<string, number> = {};
    if (nextCpu !== undefined) params.cpuNum = nextCpu;
    if (nextMemoryGiB !== undefined) params.memorySize = nextMemoryGiB * GIB;

    const payload = await this.call("PUT", `/kubernetes-namespaces/${uuid}/resize`, { params });
    const updated = mapNamespace(inventoryOf<NamespaceInventory>(payload) ?? {});
    if (!updated) {
      throw new ZStackError("Облако не вернуло обновлённый namespace", 502);
    }
    return updated;
  }

  private async resizeVolume(uuid: string, service: VmService, input: ServiceResize): Promise<VmService> {
    const currentGiB = Math.round(service.diskSize / GIB);
    const nextGiB = input.cephGiB;

    if (nextGiB === undefined) {
      throw new ZStackError("Укажите размер в Ceph больше текущего", 400);
    }
    if (input.cpuNum !== undefined || input.memoryGiB !== undefined || input.diskGiB !== undefined || input.dataDiskGiB !== undefined) {
      throw new ZStackError("Для тома указывают только размер в Ceph", 400);
    }

    assertNotBelow(nextGiB, currentGiB, "Ceph", "ГиБ");
    const deltaGiB = nextGiB - currentGiB;
    if (deltaGiB === 0) {
      throw new ZStackError("Укажите размер больше текущего", 400);
    }

    const catalog = await this.listCatalog();
    assertWithinQuota(deltaGiB, catalog.quota.cephGiB.remaining, "Ceph", "ГиБ");

    if (this.endpoint !== DEMO_ENDPOINT) {
      await this.call("PUT", `/volumes/data/resize/${uuid}/actions`, {
        resizeDataVolume: { size: nextGiB * GIB },
      });
      return this.getService(uuid);
    }
    const payload = await this.call("PUT", `/volumes/${uuid}/resize`, { params: { diskSize: nextGiB * GIB } });
    const updated = mapPortalVolume(inventoryOf<VolumeInventory>(payload) ?? {});
    if (!updated) {
      throw new ZStackError("Облако не вернуло обновлённый том", 502);
    }
    return updated;
  }

  async remove(uuid: string): Promise<void> {
    assertUuid(uuid, "Услуга");
    const current = await this.getVm(uuid);
    if (current) {
      if (current.state === "Running" || current.state === "Paused") {
        await this.call("PUT", `/vm-instances/${uuid}/actions`, {
          stopVmInstance: { type: "cold" },
        });
      }
      await this.call("DELETE", `/vm-instances/${uuid}?deleteMode=Permissive`);
      return;
    }
    const volume = await this.getVolume(uuid);
    if (volume && mapPortalVolume(volume)) {
      await this.call("DELETE", `/volumes/${uuid}?deleteMode=Permissive`);
      return;
    }
    const namespace = await this.getNamespace(uuid);
    if (namespace) {
      await this.call("DELETE", `/kubernetes-namespaces/${uuid}?deleteMode=Permissive`);
      return;
    }
    throw new ZStackError("Услуга не найдена", 404);
  }

  private async decorateVm(service: VmService): Promise<VmService> {
    const catalog = await this.listCatalog();
    const image = service.imageUuid ? catalog.images.find((item) => item.uuid === service.imageUuid) : undefined;
    const nics = (service.nics ?? []).map((nic) => ({
      ...nic,
      networkName: catalog.networks.find((item) => item.uuid === nic.l3NetworkUuid)?.name ?? nic.networkName ?? null,
    }));
    return {
      ...service,
      nics,
      imageName: image?.name ?? null,
      networkName: nics[0]?.networkName ?? null,
      l3NetworkUuid: nics[0]?.l3NetworkUuid ?? service.l3NetworkUuid ?? null,
    };
  }

  private async getNamespace(uuid: string): Promise<VmService | null> {
    const { response, payload } = await this.raw("GET", `/kubernetes-namespaces/${uuid}`);
    if (response.status === 404) return null;
    if (!response.ok || isErrorBody(payload)) {
      throw this.asError(response.status, payload);
    }
    return mapNamespace(inventoryOf<NamespaceInventory>(payload) ?? {});
  }

  private async getVolume(uuid: string): Promise<VolumeInventory | null> {
    const { response, payload } = await this.raw("GET", `/volumes/${uuid}`);
    if (response.status === 404) return null;
    if (!response.ok || isErrorBody(payload)) {
      throw this.asError(response.status, payload);
    }
    return inventoryOf<VolumeInventory>(payload);
  }

  private async getVm(uuid: string): Promise<VmService | null> {
    const { response, payload } = await this.raw("GET", `/vm-instances/${uuid}`);
    if (response.status === 404) return null;
    if (!response.ok || isErrorBody(payload)) {
      throw this.asError(response.status, payload);
    }
    return mapVm(inventoryOf<VmInventory>(payload) ?? {});
  }

  async resourceQuota(): Promise<ResourceQuota> {
    const stored = (await readAccountQuotas()).find((row) => row.accountUuid === this.accountUuid);
    const usages = applyStoredTotals(await this.quotaUsages(), stored);
    const quota = quotaFromUsages(usages);
    if (!usages.some((item) => item.name === "ceph.capacity")) {
      const used = await this.cephUsedGiB();
      const limit = quota.cephGiB.limit;
      quota.cephGiB = {
        used,
        limit,
        remaining: limit === null ? quota.cephGiB.remaining : Math.max(0, limit - used),
      };
    }
    return quota;
  }

  private async cephUsedGiB(): Promise<number> {
    const pools = await this.optionalInventories<PrimaryStorageRecord>("/primary-storage", ["type=Ceph"]);
    const poolIds = new Set(pools.map((pool) => pool.uuid));
    if (poolIds.size === 0) return 0;
    const volumes = await this.optionalInventories<VolumeInventory>("/volumes", ["type=Data"]);
    const bytes = volumes
      .filter((volume) => volume.primaryStorageUuid && poolIds.has(volume.primaryStorageUuid))
      .reduce((sum, volume) => sum + (volume.size ?? 0), 0);
    return Math.max(0, Math.ceil(bytes / GIB));
  }

  private async quotaUsages(): Promise<{ name?: string; total?: number; used?: number }[]> {
    if (!this.accountUuid) return [];
    const payload = await this.call("GET", `/accounts/quota/${this.accountUuid}/usages`);
    if (payload && typeof payload === "object" && "usages" in payload) {
      const usages = (payload as { usages?: unknown }).usages;
      if (Array.isArray(usages)) return usages as { name?: string; total?: number; used?: number }[];
    }
    return [];
  }

  private async optionalInventories<T>(path: string, conditions: string[] = []): Promise<T[]> {
    const params = new URLSearchParams();
    for (const condition of conditions) params.append("q", condition);
    const qs = params.toString();
    const { response, payload } = await this.raw("GET", qs ? `${path}?${qs}` : path);
    if (response.status === 404) return [];
    if (!response.ok || isErrorBody(payload)) {
      throw this.asError(response.status, payload);
    }
    return inventoriesOf<T>(payload);
  }

  private async query<T>(path: string, conditions: string[], extra?: Record<string, string>): Promise<T[]> {
    const params = new URLSearchParams();
    for (const condition of conditions) params.append("q", condition);
    if (extra) {
      for (const [key, value] of Object.entries(extra)) params.set(key, value);
    }
    const qs = params.toString();
    const payload = await this.call("GET", qs ? `${path}?${qs}` : path);
    return inventoriesOf<T>(payload);
  }

  private async call(method: string, path: string, body?: unknown, timeoutMs = 20_000): Promise<unknown> {
    const { response, payload } = await this.raw(method, path, body, timeoutMs);
    if (response.status === 202) {
      const locationHeader = response.headers.get("Location") ?? "";
      const locationBody =
        payload && typeof payload === "object" && "location" in payload
          ? String((payload as { location?: unknown }).location ?? "")
          : "";
      return this.waitJob(locationHeader || locationBody, Date.now() + 120_000);
    }
    if (!response.ok || isErrorBody(payload)) {
      throw this.asError(response.status, payload);
    }
    return payload;
  }

  private async waitJob(location: string, deadline: number): Promise<unknown> {
    const jobUuid = jobUuidFrom(location);
    if (!jobUuid) {
      throw new ZStackError("ZStack не вернул идентификатор задачи", 502);
    }
    while (Date.now() < deadline) {
      const { response, payload } = await this.raw("GET", `/api-jobs/${jobUuid}`);
      if (response.status === 202) {
        await delay(500);
        continue;
      }
      if (!response.ok || isErrorBody(payload)) {
        throw this.asError(response.status, payload);
      }
      return payload;
    }
    throw new ZStackPending(jobUuid);
  }

  private async raw(method: string, path: string, body?: unknown, timeoutMs = 20_000) {
    if (this.endpoint === DEMO_ENDPOINT) {
      try {
        await primeDemoQuotaLimits((rows) => importQuotaLimits(rows));
      } catch (error) {
        throw new ZStackError(error instanceof Error ? error.message : "Нет связи с PostgreSQL, где хранятся квоты", 502);
      }
      const result = handleDemo(method, path, body, this.sessionUuid);
      return {
        response: new Response(result.payload == null ? null : JSON.stringify(result.payload), {
          status: result.status,
        }),
        payload: result.payload,
      };
    }
    const headers = new Headers();
    if (body !== undefined) headers.set("Content-Type", "application/json;charset=UTF-8");
    if (this.sessionUuid) headers.set("Authorization", `OAuth ${this.sessionUuid}`);
    try {
      const response = await fetch(`${this.endpoint}${API_PREFIX}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
      const payload = await readPayload(response);
      return { response, payload };
    } catch (error) {
      if (error instanceof ZStackError) throw error;
      const code =
        error && typeof error === "object" && "cause" in error
          ? (error.cause as { code?: string } | undefined)?.code
          : undefined;
      const aborted = error instanceof Error && error.name === "TimeoutError";
      throw new ZStackError(
        aborted
          ? "Узел управления не ответил вовремя"
          : "Нет связи с узлом управления ZStack. Проверьте адрес и порт.",
        502,
        code ?? (aborted ? "TIMEOUT" : "NETWORK"),
      );
    }
  }

  private asError(status: number, payload: unknown): ZStackError {
    const { message, code } = messageFrom(status, payload);
    const normalized = code === "ID.1001" ? 401 : status;
    const text = humanLoginMessage(code, message);
    return new ZStackError(text, normalized, code);
  }
}

function assertNewLimit(next: number | null, used: number, label: string, unit: string) {
  if (next === null) return;
  if (!Number.isInteger(next) || next < 1) {
    throw new ZStackError(`Квота ${label}: укажите целое число от 1 или оставьте без лимита`, 400);
  }
  if (next < used) {
    throw new ZStackError(`Квота ${label}: уже занято ${used} ${unit}, новый лимит не может быть меньше`, 400);
  }
}

function wholeNumber(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new ZStackError(`${label}: укажите целое число от 1`, 400);
  }
  return value;
}

function assertWithinQuota(requested: number, remaining: number, label: string, unit: string) {
  if (requested > remaining) {
    throw new ZStackError(`Квота ${label}: доступно ${remaining} ${unit}, запрошено ${requested}`, 400);
  }
}

function assertNotBelow(next: number | undefined, current: number, label: string, unit: string) {
  if (next === undefined) return;
  if (!Number.isInteger(next) || next < current) {
    throw new ZStackError(`${label}: текущее значение ${current} ${unit}, новое не может быть меньше`, 400);
  }
}

function byName<T extends { name: string }>(a: T, b: T): number {
  return a.name.localeCompare(b.name, "ru");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type ImageRecord = ImageOption & { system?: boolean; status?: string; state?: string };
type OfferingRecord = OfferingOption & { type?: string; state?: string };
type NetworkRecord = NetworkOption & { system?: boolean; state?: string };
type DiskRecord = DiskOption & { state?: string };
type DbClusterRecord = { uuid: string; name: string; engine?: string };
type KubernetesClusterRecord = { uuid: string; name: string };
type NamespaceInventory = {
  uuid?: string;
  name?: string;
  description?: string;
  clusterName?: string;
  cpuNum?: number;
  memorySize?: number;
  state?: string;
  createDate?: string | number | null;
};
type PrimaryStorageRecord = { uuid: string; name: string; type?: string };
type VolumeInventory = {
  uuid?: string;
  name?: string;
  description?: string;
  size?: number;
  primaryStorageUuid?: string;
  createDate?: string | number | null;
};
