export type PortalSession = {
  endpoint: string;
  sessionUuid: string;
  accountName: string;
  accountUuid: string;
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
  remaining: number;
  limit: number | null;
};

export type ResourceQuota = {
  cpu: QuotaWindow;
  memoryGiB: QuotaWindow;
  diskGiB: QuotaWindow;
};

export type Catalog = {
  images: ImageOption[];
  offerings: OfferingOption[];
  networks: NetworkOption[];
  disks: DiskOption[];
  quota: ResourceQuota;
};

export type VmService = {
  uuid: string;
  name: string;
  description: string;
  state: string;
  cpuNum: number;
  memorySize: number;
  ips: string[];
  diskSize: number;
  createdAt: string | number | null;
  imageUuid: string | null;
};

export type ServiceKind = "vm" | "vm-disk";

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
