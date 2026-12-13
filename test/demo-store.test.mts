import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

test("demo account services and quota overrides survive a fresh store", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "zstack-demo-"));
  const file = path.join(dir, "demo-cloud.json");
  const previous = process.env.ZSTACK_DEMO_FILE;
  process.env.ZSTACK_DEMO_FILE = file;
  try {
    const { resetDemoStore } = await import("../lib/demo-cloud.ts");
    const { ZStackClient } = await import("../lib/zstack.ts");
    resetDemoStore();
    const session = await ZStackClient.login("http://10.9.9.9", "demo", "demo");
    const client = new ZStackClient(session.endpoint, session.sessionUuid, session.accountUuid);
    const catalog = await client.listCatalog();
    const created = await client.deploy({
      kind: "vm",
      name: "kept",
      imageUuid: catalog.images[0].uuid,
      l3NetworkUuid: catalog.networks[0].uuid,
      cpuNum: 1,
      memoryGiB: 1,
      diskGiB: 10,
    });
    const adminSession = await ZStackClient.login("http://10.9.9.9", "admin", "admin");
    const admin = new ZStackClient(adminSession.endpoint, adminSession.sessionUuid, adminSession.accountUuid);
    const lab = (await admin.adminDirectory()).accounts.find((account) => account.accountName === "lab");
    await admin.updateAccountQuota(lab?.accountUuid ?? "", { cpu: 5, memoryGiB: 8, diskGiB: 80, cephGiB: 40 });

    resetDemoStore();
    const restored = new ZStackClient(session.endpoint, session.sessionUuid, session.accountUuid);
    const listed = await restored.listServices();
    assert.equal(listed.some((service) => service.uuid === created.uuid && service.name === "kept"), true);
    const directory = await admin.adminDirectory();
    assert.equal(directory.accounts.find((account) => account.accountName === "lab")?.quota.cpu.limit, 5);
    assert.equal(
      directory.accounts.find((account) => account.accountName === "lab")?.services.some((service) => service.name === "lab-web"),
      true,
    );
    await restored.remove(created.uuid);
  } finally {
    if (previous === undefined) delete process.env.ZSTACK_DEMO_FILE;
    else process.env.ZSTACK_DEMO_FILE = previous;
    const { resetDemoStore } = await import("../lib/demo-cloud.ts");
    resetDemoStore();
    await rm(dir, { recursive: true, force: true });
  }
});
