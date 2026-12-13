import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { startMock } from "../scripts/mock-zstack.mjs";
import { capacityWarning, matchesAdminInventory, matchesOwnedService, matchesServiceFilter, serviceResourceUse, stateTone, sumServiceResources } from "../lib/format.ts";
import { demoHostAddress } from "../lib/demo-cloud.ts";
import { ZStackClient, ZStackError, normalizeEndpoint, sha512Password } from "../lib/zstack.ts";
import { DEMO_DOMAIN, DEMO_ENDPOINT } from "../lib/demo-user.ts";
import { openSession, sealSession } from "../lib/session-crypto.ts";

const KNOWN_PASSWORD_HASH =
  "b109f3bbbc244eb82441917ed06d618b9008dd09b3befd1b5e07394c706a8bb980b1d7785e5976ec049b46df5f1326af5a2ea6d103fd07c95385ffab0cacbc86";

test("password hash matches the ZStack SHA-512 example", () => {
  assert.equal(sha512Password("password"), KNOWN_PASSWORD_HASH);
  assert.equal(createHash("sha512").update("password").digest("hex"), KNOWN_PASSWORD_HASH);
});

test("demo user signs in and creates a virtual machine without ZStack", async () => {
  const session = await ZStackClient.login("http://192.168.0.10:8080", "demo", "demo");
  assert.equal(session.endpoint, DEMO_ENDPOINT);
  const client = new ZStackClient(session.endpoint, session.sessionUuid, session.accountUuid);
  const catalog = await client.listCatalog();
  assert.equal(catalog.quota.cpu.limit, 8);
  assert.equal(catalog.quota.cpu.used, 0);
  assert.equal(catalog.quota.memoryGiB.limit, 16);
  assert.equal(catalog.quota.memoryGiB.used, 0);
  assert.equal(catalog.quota.diskGiB.limit, 200);
  assert.equal(catalog.quota.diskGiB.used, 0);
  assert.equal(catalog.quota.cephGiB.limit, 100);
  assert.equal(catalog.quota.cephGiB.used, 0);
  const resources = {
    imageUuid: catalog.images[0].uuid,
    l3NetworkUuid: catalog.networks[0].uuid,
    cpuNum: 2,
    memoryGiB: 4,
    diskGiB: 40,
  };
  await assert.rejects(
    () => client.deploy({ kind: "vm", name: "too-big", ...resources, cpuNum: 9 }),
    /Квота CPU/,
  );
  const created = await client.deploy({
    kind: "vm",
    name: `demo-${Date.now()}`,
    ...resources,
  });
  assert.equal(created.state, "Running");
  await client.reboot(created.uuid);
  assert.equal((await client.getService(created.uuid)).state, "Running");
  assert.equal(created.cpuNum, 2);
  assert.equal(created.memorySize, 4 * 1024 ** 3);
  assert.match(created.ips[0] ?? "", /^10\.0\.0\./);
  const detail = await client.getService(created.uuid);
  assert.equal(detail.imageName, catalog.images[0].name);
  assert.equal(detail.networkName, catalog.networks[0].name);
  assert.equal(detail.nics?.length, 1);
  const publicNet = catalog.networks.find((network) => network.name === "public-net");
  assert.ok(publicNet);
  await assert.rejects(() => client.attachNic(created.uuid, resources.l3NetworkUuid), /уже есть/);
  await assert.rejects(() => client.attachNic(created.uuid, "0".repeat(32)), /Сеть не найдена/);
  const withNic = await client.attachNic(created.uuid, publicNet.uuid);
  assert.equal(withNic.nics?.length, 2);
  assert.equal(withNic.nics?.[1]?.networkName, "public-net");
  assert.match(withNic.ips[1] ?? "", /^10\.8\.0\./);
  assert.equal(withNic.cpuNum, 2);
  await assert.rejects(() => client.detachNic(created.uuid, "0".repeat(32)), /не найден/);
  const detached = await client.detachNic(created.uuid, publicNet.uuid);
  assert.equal(detached.uuid, created.uuid);
  assert.equal(detached.name, created.name);
  assert.equal(detached.nics?.length, 1);
  assert.equal(detached.nics?.[0]?.l3NetworkUuid, resources.l3NetworkUuid);
  const kept = await client.getService(created.uuid);
  assert.equal(kept.uuid, created.uuid);
  assert.equal(kept.cpuNum, 2);
  assert.equal(kept.nics?.length, 1);
  assert.ok((await client.listServices()).some((service) => service.uuid === created.uuid));
  await assert.rejects(() => client.detachNic(created.uuid, resources.l3NetworkUuid), /последний/);
  assert.equal(detail.memorySize, 4 * 1024 ** 3);
  assert.equal(detail.rootDiskSize, 40 * 1024 ** 3);
  assert.equal(detail.dataDiskSize, 0);
  await assert.rejects(
    () => client.resize(created.uuid, { cpuNum: 3 }),
    /Остановите виртуальный сервер/,
  );
  await client.act(created.uuid, "stop");
  const resized = await client.resize(created.uuid, { cpuNum: 3, memoryGiB: 6, diskGiB: 50 });
  assert.equal(resized.state, "Stopped");
  assert.equal(resized.cpuNum, 3);
  assert.equal(resized.memorySize, 6 * 1024 ** 3);
  assert.equal(resized.rootDiskSize, 50 * 1024 ** 3);
  const midQuota = await client.listCatalog();
  assert.equal(midQuota.quota.cpu.used, 3);
  assert.equal(midQuota.quota.memoryGiB.used, 6);
  assert.equal(midQuota.quota.diskGiB.used, 50);
  await assert.rejects(() => client.resize(created.uuid, { cpuNum: 12 }), /Квота CPU/);
  await assert.rejects(() => client.reboot(created.uuid), /работающий/);
  const renamed = await client.renameService(created.uuid, { name: "renamed-web", description: "заметка" });
  assert.equal(renamed.name, "renamed-web");
  assert.equal(renamed.description, "заметка");
  const withExtraDisk = await client.addDataDisk(created.uuid, 10);
  assert.equal(withExtraDisk.uuid, created.uuid);
  assert.equal(withExtraDisk.dataDiskSize, 10 * 1024 ** 3);
  await assert.rejects(() => client.addDataDisk(created.uuid, 5), /уже есть/);
  const withData = await client.deploy({
    kind: "vm-disk",
    name: `demo-data-${Date.now()}`,
    ...resources,
    cpuNum: 1,
    memoryGiB: 2,
    diskGiB: 20,
    dataDiskGiB: 10,
  });
  await client.act(withData.uuid, "stop");
  const dataResized = await client.resize(withData.uuid, { dataDiskGiB: 15 });
  assert.equal(dataResized.dataDiskSize, 15 * 1024 ** 3);
  await client.remove(withData.uuid);
  await client.remove(created.uuid);

  assert.deepEqual(
    catalog.clusters.map((cluster) => cluster.engine).sort(),
    ["clickhouse", "postgresql"],
  );
  assert.equal(catalog.cephPools[0]?.name, "ceph-data");
  await assert.rejects(
    () =>
      client.deployDatabase({
        name: "too-wide",
        clusterUuid: catalog.clusters[0].uuid,
        cephPoolUuid: catalog.cephPools[0].uuid,
        cephGiB: 201,
      }),
    /Квота Ceph/,
  );
  const database = await client.deployDatabase({
    name: "app-db",
    clusterUuid: catalog.clusters.find((cluster) => cluster.engine === "clickhouse")?.uuid ?? "",
    cephPoolUuid: catalog.cephPools[0].uuid,
    cephGiB: 20,
  });
  assert.equal(database.kind, "database");
  assert.equal(database.engine, "clickhouse");
  assert.equal(database.clusterName, "clickhouse-main");
  assert.equal(database.diskSize, 20 * 1024 ** 3);
  const databaseDetail = await client.getService(database.uuid);
  assert.equal(databaseDetail.kind, "database");
  assert.equal(databaseDetail.clusterName, "clickhouse-main");
  assert.equal(databaseDetail.engine, "clickhouse");
  const largerDb = await client.resize(database.uuid, { cephGiB: 30 });
  assert.equal(largerDb.diskSize, 30 * 1024 ** 3);
  const after = await client.listCatalog();
  assert.equal(after.quota.diskGiB.used, 0);
  assert.equal(after.quota.diskGiB.remaining, 200);
  assert.equal(after.quota.cephGiB.used, 30);
  assert.equal(after.quota.cephGiB.remaining, 70);
  await client.remove(database.uuid);
  const freed = await client.listCatalog();
  assert.equal(freed.quota.diskGiB.remaining, 200);
  assert.equal(freed.quota.cephGiB.remaining, 100);

  const volume = await client.deployCeph({
    name: "backup",
    cephPoolUuid: catalog.cephPools[0].uuid,
    cephGiB: 15,
  });
  assert.equal(volume.kind, "ceph");
  assert.equal(volume.poolName, "ceph-data");
  assert.equal(volume.diskSize, 15 * 1024 ** 3);
  const largerVolume = await client.resize(volume.uuid, { cephGiB: 25 });
  assert.equal(largerVolume.diskSize, 25 * 1024 ** 3);
  const withVolume = await client.listCatalog();
  assert.equal(withVolume.quota.diskGiB.remaining, 200);
  assert.equal(withVolume.quota.cephGiB.used, 25);
  assert.equal(withVolume.quota.cephGiB.remaining, 75);
  await client.remove(volume.uuid);
  const released = await client.listCatalog();
  assert.equal(released.quota.cephGiB.remaining, 100);

  assert.deepEqual(
    catalog.kubernetesClusters.map((cluster) => cluster.name).sort(),
    ["k8s-dev", "k8s-prod"],
  );
  const prod = catalog.kubernetesClusters.find((cluster) => cluster.name === "k8s-prod");
  assert.ok(prod);
  await assert.rejects(
    () => client.deployNamespace({ name: "App", clusterUuid: prod.uuid, cpuNum: 1, memoryGiB: 1 }),
    /Имя namespace/,
  );
  await assert.rejects(
    () => client.deployNamespace({ name: "too-big", clusterUuid: prod.uuid, cpuNum: 9, memoryGiB: 1 }),
    /Квота CPU/,
  );
  const namespace = await client.deployNamespace({
    name: "app",
    clusterUuid: prod.uuid,
    cpuNum: 1,
    memoryGiB: 2,
  });
  assert.equal(namespace.kind, "namespace");
  assert.equal(namespace.state, "Active");
  assert.equal(namespace.clusterName, "k8s-prod");
  assert.equal(namespace.cpuNum, 1);
  assert.equal(namespace.memorySize, 2 * 1024 ** 3);
  const largerNs = await client.resize(namespace.uuid, { cpuNum: 2, memoryGiB: 4 });
  assert.equal(largerNs.cpuNum, 2);
  assert.equal(largerNs.memorySize, 4 * 1024 ** 3);
  const withNamespace = await client.listCatalog();
  assert.equal(withNamespace.quota.cpu.used, 2);
  assert.equal(withNamespace.quota.cpu.remaining, 6);
  assert.equal(withNamespace.quota.memoryGiB.used, 4);
  assert.equal(withNamespace.quota.memoryGiB.remaining, 12);
  const listed = await client.listServices();
  assert.equal(
    listed.some((service) => service.uuid === namespace.uuid && service.kind === "namespace"),
    true,
  );
  await client.remove(namespace.uuid);
  const afterNamespace = await client.listCatalog();
  assert.equal(afterNamespace.quota.cpu.used, 0);
  assert.equal(afterNamespace.quota.memoryGiB.used, 0);

  const admin = await ZStackClient.login("http://10.0.0.1", "admin", "admin");
  assert.equal(admin.role, "admin");
  const adminClient = new ZStackClient(admin.endpoint, admin.sessionUuid, admin.accountUuid);
  const directory = await adminClient.adminDirectory();
  assert.equal(directory.capacity.cpu.limit, 32);
  assert.equal(directory.capacity.memoryGiB.limit, 64);
  assert.deepEqual(
    directory.accounts.map((account) => account.accountName),
    ["billing", "demo", "lab"],
  );
  const lab = directory.accounts.find((account) => account.accountName === "lab");
  assert.equal(lab?.quota.cpu.limit, 4);
  assert.equal(lab?.quota.cpu.used, 2);
  assert.equal(lab?.services.some((service) => service.name === "lab-web"), true);
  const billing = directory.accounts.find((account) => account.accountName === "billing");
  assert.equal(
    billing?.services.some((service) => service.kind === "namespace" && service.name === "invoices"),
    true,
  );
  const demoAccount = directory.accounts.find((account) => account.accountName === "demo");
  assert.equal(demoAccount?.quota.cpu.used, 0);
  assert.equal(directory.capacity.cpu.used, 8);

  const labUuid = lab?.accountUuid ?? "";
  await assert.rejects(
    () => adminClient.updateAccountQuota(labUuid, { cpu: 1, memoryGiB: 8, diskGiB: 80, cephGiB: 40 }),
    /Квота CPU/,
  );
  await adminClient.updateAccountQuota(labUuid, { cpu: 6, memoryGiB: 8, diskGiB: 80, cephGiB: 40 });
  const raised = await adminClient.adminDirectory();
  assert.equal(raised.accounts.find((account) => account.accountName === "lab")?.quota.cpu.limit, 6);
  assert.equal(raised.accounts.find((account) => account.accountName === "lab")?.quota.cpu.used, 2);
  await adminClient.updateAccountQuota(labUuid, { cpu: null, memoryGiB: 8, diskGiB: 80, cephGiB: 40 });
  const open = await adminClient.adminDirectory();
  assert.equal(open.accounts.find((account) => account.accountName === "lab")?.quota.cpu.limit, null);
  await adminClient.updateAccountQuota(labUuid, { cpu: 4, memoryGiB: 8, diskGiB: 80, cephGiB: 40 });
  await assert.rejects(
    () => client.updateAccountQuota(labUuid, { cpu: 6, memoryGiB: 8, diskGiB: 80, cephGiB: 40 }),
    /Недостаточно прав/,
  );
});

test("service filters keep kind and state apart", () => {
  const server = { kind: "vm", state: "Running" };
  const stopped = { kind: "vm", state: "Stopped" };
  const namespace = { kind: "namespace", state: "Active" };
  assert.equal(matchesServiceFilter(server, "all", "all"), true);
  assert.equal(matchesServiceFilter(server, "vm", "running"), true);
  assert.equal(matchesServiceFilter(stopped, "vm", "running"), false);
  assert.equal(matchesServiceFilter(stopped, "ceph", "stopped"), false);
  assert.equal(matchesServiceFilter(namespace, "namespace", "active"), true);
  assert.equal(matchesServiceFilter(namespace, "namespace", "running"), false);
});

test("admin inventory filters name, owner and kind", () => {
  const web = { name: "lab-web", accountName: "lab", kind: "vm" };
  const invoices = { name: "invoices", accountName: "billing", kind: "namespace" };
  const data = { name: "lab-data", accountName: "lab", kind: "ceph" };
  assert.equal(matchesAdminInventory(web, { name: "web", account: "", kind: "all" }), true);
  assert.equal(matchesAdminInventory(web, { name: "WEB", account: "lab", kind: "vm" }), true);
  assert.equal(matchesAdminInventory(web, { name: "", account: "billing", kind: "all" }), false);
  assert.equal(matchesAdminInventory(invoices, { name: "", account: "", kind: "namespace" }), true);
  assert.equal(matchesAdminInventory(data, { name: "lab", account: "lab", kind: "vm" }), false);
  assert.equal(stateTone("Running"), "on");
  assert.equal(stateTone("Active"), "on");
  assert.equal(stateTone("Ready"), "on");
  assert.equal(stateTone("Stopped"), "off");
  assert.equal(stateTone("Starting"), "busy");
  assert.equal(stateTone("Destroyed"), "bad");
});

test("demo addresses stay inside a valid octet", () => {
  assert.equal(demoHostAddress("10.0", 10), "10.0.0.10");
  assert.equal(demoHostAddress("10.0", 254), "10.0.0.254");
  assert.equal(demoHostAddress("10.8", 255), "10.8.1.1");
});

test("owned service search keeps kind and name apart", () => {
  const server = { kind: "vm", state: "Running", name: "lab-web" };
  assert.equal(matchesOwnedService(server, "vm", "running", "web"), true);
  assert.equal(matchesOwnedService(server, "vm", "running", "ledger"), false);
  assert.equal(matchesOwnedService(server, "ceph", "all", "web"), false);
});

test("quota sum warns when it exceeds cloud capacity", () => {
  const account = { cpu: { limit: 20 }, memoryGiB: { limit: 8 }, diskGiB: { limit: 10 }, cephGiB: { limit: null } };
  const capacity = { cpu: { limit: 32 }, memoryGiB: { limit: 64 }, diskGiB: { limit: 1000 }, cephGiB: { limit: 400 } };
  const notes = capacityWarning([account, account], capacity);
  assert.match(notes.join(" "), /CPU: сумма квот 40/);
  assert.match(notes.join(" "), /Ceph: у одной из учёток нет лимита/);
});

test("service resource tables sum cpu, memory, disk and ceph", () => {
  const server = serviceResourceUse({ kind: "vm", cpuNum: 2, memorySize: 4 * 1024 ** 3, diskSize: 20 * 1024 ** 3 });
  const namespace = serviceResourceUse({ kind: "namespace", cpuNum: 1, memorySize: 2 * 1024 ** 3, diskSize: 0 });
  const volume = serviceResourceUse({ kind: "ceph", cpuNum: 0, memorySize: 0, diskSize: 10 * 1024 ** 3 });
  const database = serviceResourceUse({ kind: "database", cpuNum: 0, memorySize: 0, diskSize: 15 * 1024 ** 3 });
  assert.deepEqual(server, { cpu: 2, memoryGiB: 4, diskGiB: 20, cephGiB: 0 });
  assert.deepEqual(namespace, { cpu: 1, memoryGiB: 2, diskGiB: 0, cephGiB: 0 });
  assert.deepEqual(volume, { cpu: 0, memoryGiB: 0, diskGiB: 0, cephGiB: 10 });
  const total = sumServiceResources([server, namespace, volume, database]);
  assert.deepEqual(total, { cpu: 3, memoryGiB: 6, diskGiB: 20, cephGiB: 25 });
});

test("terraform module describes volume and namespace services", () => {
  const volume = readFileSync(new URL("../backend/terraform/volume.tf", import.meta.url), "utf8");
  const namespace = readFileSync(new URL("../backend/terraform/namespace.tf", import.meta.url), "utf8");
  const instance = readFileSync(new URL("../backend/terraform/main.tf", import.meta.url), "utf8");
  assert.match(volume, /resource "zstack_volume" "ceph"/);
  assert.match(volume, /resource "zstack_volume" "database"/);
  assert.match(volume, /disk_size\s+=\s+var\.ceph_gib \* 1024 \* 1024 \* 1024/);
  assert.match(volume, /portal-db/);
  assert.match(namespace, /resource "terraform_data" "namespace"/);
  assert.match(instance, /contains\(\["vm", "vm-disk"\], var\.service_kind\)/);
});

test("endpoint accepts a management node origin and rejects other schemes", () => {
  assert.equal(normalizeEndpoint("http://10.0.0.8:8080/zstack/v1"), "http://10.0.0.8:8080");
  assert.equal(normalizeEndpoint("10.0.0.8:8080"), "http://10.0.0.8:8080");
  assert.throws(() => normalizeEndpoint("ftp://10.0.0.8"), ZStackError);
  assert.throws(() => normalizeEndpoint("http://user:pass@10.0.0.8"), ZStackError);
});

let cloud: { endpoint: string; close: () => Promise<void> };

before(async () => {
  cloud = await startMock();
});

after(async () => {
  await cloud.close();
});

test("login, catalog, deploy, stop, start and delete a service", async () => {
  await assert.rejects(
    () => ZStackClient.login(cloud.endpoint, "admin", "nope"),
    (error: unknown) => error instanceof ZStackError && error.message === "Неверная учётная запись или пароль",
  );

  const session = await ZStackClient.login(cloud.endpoint, "admin", "password");
  const client = new ZStackClient(session.endpoint, session.sessionUuid, session.accountUuid);
  const catalog = await client.listCatalog();
  assert.deepEqual(
    catalog.images.map((image) => image.name),
    ["Ubuntu 24.04", "Windows ISO"],
  );
  assert.deepEqual(
    catalog.networks.map((network) => network.name),
    ["private-net"],
  );

  const resources = {
    imageUuid: catalog.images[0].uuid,
    l3NetworkUuid: catalog.networks[0].uuid,
    cpuNum: 2,
    memoryGiB: 4,
    diskGiB: 20,
  };
  await assert.rejects(
    () => client.deploy({ kind: "vm", name: "too-many-cpu", ...resources, cpuNum: 17 }),
    /Квота CPU/,
  );
  const created = await client.deploy({
    kind: "vm",
    name: "web-1",
    description: "портал",
    ...resources,
  });
  assert.equal(created.name, "web-1");
  assert.equal(created.state, "Running");
  assert.match(created.ips[0] ?? "", /^192\.168\.10\./);

  const listed = await client.listServices();
  assert.equal(listed.length, 1);

  await client.act(created.uuid, "stop");
  const stopped = await client.listServices();
  assert.equal(stopped[0]?.state, "Stopped");

  await client.act(created.uuid, "start");
  const started = await client.listServices();
  assert.equal(started[0]?.state, "Running");

  await client.remove(created.uuid);
  const empty = await client.listServices();
  assert.equal(empty.length, 0);
  await client.logout();
});

test("domain login stays local for the demo domain and reaches LDAP for a real domain", async () => {
  const local = await ZStackClient.login("http://192.168.0.10:8080", "demo", "demo", {
    method: "domain",
    domain: "Demo.Local",
  });
  assert.equal(local.endpoint, DEMO_ENDPOINT);
  assert.equal(local.loginMethod, "domain");
  assert.equal(local.domain, DEMO_DOMAIN);
  assert.equal(local.role, "user");
  assert.equal(local.accountName, "demo");

  await assert.rejects(
    () => ZStackClient.login(cloud.endpoint, "demo", "nope", { method: "domain", domain: DEMO_DOMAIN }),
    (error: unknown) => error instanceof ZStackError && error.message === "Неверная учётная запись или пароль",
  );
  await assert.rejects(
    () => ZStackClient.login(cloud.endpoint, "demo", "demo", { method: "domain", domain: "not a domain" }),
    (error: unknown) => error instanceof ZStackError && /Укажите домен/.test(error.message),
  );
  await assert.rejects(
    () => ZStackClient.login(cloud.endpoint, "a@evil.com", "password", { method: "domain", domain: "corp.local" }),
    (error: unknown) => error instanceof ZStackError && /не совпадает/.test(error.message),
  );
  await assert.rejects(
    () => ZStackClient.login(cloud.endpoint, "admin", "admin", { method: "domain", domain: "corp.local" }),
    (error: unknown) => error instanceof ZStackError && error.message === "Неверная учётная запись или пароль",
  );

  const downLevel = await ZStackClient.login(cloud.endpoint, "CORP\\operator", "password", {
    method: "domain",
    domain: "corp.local",
  });
  assert.equal(downLevel.loginMethod, "domain");
  assert.equal(downLevel.domain, "corp.local");
  assert.equal(downLevel.accountName, "operator");
  assert.equal(downLevel.role, "user");
  assert.equal(downLevel.endpoint, cloud.endpoint);

  const upn = await ZStackClient.login(cloud.endpoint, "operator@corp.local", "password", {
    method: "domain",
    domain: "corp.local",
  });
  assert.equal(upn.accountName, "operator");
  assert.equal(upn.role, "user");

  const domainAdmin = await ZStackClient.login(cloud.endpoint, "cloud-admin", "password", {
    method: "domain",
    domain: "corp.local",
  });
  assert.equal(domainAdmin.role, "admin");

  await assert.rejects(
    () => ZStackClient.login(cloud.endpoint, "unbound", "password", { method: "domain", domain: "corp.local" }),
    (error: unknown) => error instanceof ZStackError && /не привязан/.test(error.message),
  );

  const previous = process.env.AUTH_DOMAINS;
  process.env.AUTH_DOMAINS = "corp.local";
  try {
    await assert.rejects(
      () => ZStackClient.login("http://127.0.0.1:9", "operator", "password", { method: "domain", domain: "evil.local" }),
      (error: unknown) => error instanceof ZStackError && error.status === 403,
    );
    const allowed = await ZStackClient.login(cloud.endpoint, "operator", "password", {
      method: "domain",
      domain: "corp.local",
    });
    assert.equal(allowed.domain, "corp.local");
  } finally {
    if (previous === undefined) delete process.env.AUTH_DOMAINS;
    else process.env.AUTH_DOMAINS = previous;
  }
});

test("session cookie keeps a domain login and reads an older account session as a local account", () => {
  const previous = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-session-secret-value";
  try {
    const domain = sealSession({
      endpoint: "http://10.0.0.8:8080",
      sessionUuid: "a".repeat(32),
      accountName: "operator",
      accountUuid: "b".repeat(32),
      role: "user",
      loginMethod: "domain",
      domain: "corp.local",
    });
    const opened = openSession(domain);
    assert.equal(opened?.loginMethod, "domain");
    assert.equal(opened?.domain, "corp.local");
    assert.equal(opened?.accountName, "operator");

    const account = sealSession({
      endpoint: "http://10.0.0.8:8080",
      sessionUuid: "c".repeat(32),
      accountName: "demo",
      accountUuid: "d".repeat(32),
      role: "user",
      loginMethod: "account",
    });
    const local = openSession(account);
    assert.equal(local?.loginMethod, "account");
    assert.equal(local?.domain, undefined);

    const legacy = sealSession({
      endpoint: "http://10.0.0.8:8080",
      sessionUuid: "e".repeat(32),
      accountName: "demo",
      accountUuid: "f".repeat(32),
      role: "user",
    } as Parameters<typeof sealSession>[0]);
    const upgraded = openSession(legacy);
    assert.equal(upgraded?.loginMethod, "account");
    assert.equal(upgraded?.role, "user");
  } finally {
    if (previous === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previous;
  }
});
