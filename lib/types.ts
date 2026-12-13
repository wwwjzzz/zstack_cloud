export type AccountRole = "admin" | "user";

export type LoginMethod = "account" | "domain";

export type PortalSession = {
  endpoint: string;
  sessionUuid: string;
  accountName: string;
  accountUuid: string;
  role: AccountRole;
  loginMethod: LoginMethod;
  domain?: string;
};

export type ImageOption = {
  uuid: string;
  name: string;
  platform: string;
  mediaType: string;
  format: string;
  size: number;
};

export type OfferingOption = {
  uuid: string;
  name: string;
  cpuNum: number;
  memorySize: number;
};

export type NetworkOption = {
  uuid: string;
  name: string;
  category: string;
};

export type DiskOption = {
  uuid: string;
  name: string;
  diskSize: number;
};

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

export type DbEngine = "postgresql" | "clickhouse";

export type DbCluster = {
  uuid: string;
  name: string;
  engine: DbEngine;
};

export type CephPool = {
  uuid: string;
  name: string;
};

export type KubernetesCluster = {
  uuid: string;
  name: string;
};

export type Catalog = {
  images: ImageOption[];
  offerings: OfferingOption[];
  networks: NetworkOption[];
  disks: DiskOption[];
  clusters: DbCluster[];
  cephPools: CephPool[];
  kubernetesClusters: KubernetesCluster[];
  quota: ResourceQuota;
};

export type VmNicInfo = {
  uuid?: string;
  ip: string;
  l3NetworkUuid: string;
  networkName?: string | null;
};

export type VmService = {
  uuid: string;
  name: string;
  description: string;
  state: string;
  kind: "vm" | "database" | "ceph" | "namespace";
  cpuNum: number;
  memorySize: number;
  ips: string[];
  diskSize: number;
  createdAt: string | number | null;
  imageUuid: string | null;
  imageName?: string | null;
  networkName?: string | null;
  l3NetworkUuid?: string | null;
  nics?: VmNicInfo[];
  rootDiskSize?: number;
  dataDiskSize?: number;
  rootVolumeUuid?: string | null;
  dataVolumeUuid?: string | null;
  engine?: DbEngine;
  clusterName?: string;
  poolName?: string;
};

export type ServiceResize = {
  cpuNum?: number;
  memoryGiB?: number;
  diskGiB?: number;
  dataDiskGiB?: number;
  cephGiB?: number;
};

export type AccountQuotaInput = {
  cpu: number | null;
  memoryGiB: number | null;
  diskGiB: number | null;
  cephGiB: number | null;
};

export type ServiceKind = "vm" | "vm-disk";

export type AdminAccount = {
  accountName: string;
  accountUuid: string;
  quota: ResourceQuota;
  services: VmService[];
};

export type AdminDirectory = {
  capacity: ResourceQuota;
  accounts: AdminAccount[];
};

export type DeployInput = {
  kind: ServiceKind;
  name: string;
  description?: string;
  imageUuid: string;
  l3NetworkUuid: string;
  cpuNum: number;
  memoryGiB: number;
  diskGiB: number;
  dataDiskGiB?: number;
};
