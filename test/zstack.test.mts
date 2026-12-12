import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, test } from "node:test";
import { startMock } from "../scripts/mock-zstack.mjs";
import { ZStackClient, ZStackError, normalizeEndpoint, sha512Password } from "../lib/zstack.ts";
import { DEMO_ENDPOINT } from "../lib/demo-user.ts";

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
  assert.equal(created.cpuNum, 2);
  assert.equal(created.memorySize, 4 * 1024 ** 3);
  assert.match(created.ips[0] ?? "", /^10\.0\.0\./);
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
  const after = await client.listCatalog();
  assert.equal(after.quota.diskGiB.used, 0);
  assert.equal(after.quota.diskGiB.remaining, 200);
  assert.equal(after.quota.cephGiB.used, 20);
  assert.equal(after.quota.cephGiB.remaining, 80);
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
  const withVolume = await client.listCatalog();
  assert.equal(withVolume.quota.diskGiB.remaining, 200);
  assert.equal(withVolume.quota.cephGiB.used, 15);
  assert.equal(withVolume.quota.cephGiB.remaining, 85);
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
  const withNamespace = await client.listCatalog();
  assert.equal(withNamespace.quota.cpu.used, 1);
  assert.equal(withNamespace.quota.cpu.remaining, 7);
  assert.equal(withNamespace.quota.memoryGiB.used, 2);
  assert.equal(withNamespace.quota.memoryGiB.remaining, 14);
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
