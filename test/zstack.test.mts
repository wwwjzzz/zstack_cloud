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
  assert.equal(catalog.quota.memoryGiB.limit, 16);
  assert.equal(catalog.quota.diskGiB.limit, 200);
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
