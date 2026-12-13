import assert from "node:assert/strict";
import { test } from "node:test";

const DATABASE_URL = "postgres://zstack:zstack@127.0.0.1:5433/zstack_portal";
const LAB = "6".repeat(32);
const GIB = 1024 ** 3;

test("account quota limits survive in PostgreSQL", async (t) => {
  process.env.DATABASE_URL = DATABASE_URL;
  const pg = await import("pg");
  const probe = new pg.default.Pool({ connectionString: DATABASE_URL, connectionTimeoutMillis: 1000 });
  try {
    await probe.query("SELECT 1");
  } catch {
    await probe.end();
    t.skip("PostgreSQL is not reachable at 127.0.0.1:5433");
    return;
  }
  await probe.end();
  const { readAccountQuotas, resetQuotaCache, writeAccountQuota } = await import("../lib/quota-db.ts");
  const { resetDemoStore } = await import("../lib/demo-cloud.ts");
  const { ZStackClient } = await import("../lib/zstack.ts");
  const pool = new pg.default.Pool({ connectionString: DATABASE_URL });
  try {
    await writeAccountQuota({
      accountUuid: LAB,
      cpu: 7,
      memory: 8 * GIB,
      disk: 80 * GIB,
      ceph: 40 * GIB,
    });
    resetQuotaCache();
    resetDemoStore();
    const session = await ZStackClient.login("http://10.9.9.9", "admin", "admin");
    const admin = new ZStackClient(session.endpoint, session.sessionUuid, session.accountUuid);
    const raised = await admin.adminDirectory();
    assert.equal(raised.accounts.find((account) => account.accountName === "lab")?.quota.cpu.limit, 7);

    await admin.updateAccountQuota(LAB, { cpu: 4, memoryGiB: 8, diskGiB: 80, cephGiB: 40 });
    resetQuotaCache();
    resetDemoStore();
    const restored = await admin.adminDirectory();
    assert.equal(restored.accounts.find((account) => account.accountName === "lab")?.quota.cpu.limit, 4);
    const rows = await readAccountQuotas();
    assert.equal(rows.find((row) => row.accountUuid === LAB)?.cpu, 4);
  } finally {
    await pool.query("DELETE FROM account_quota WHERE account_uuid = $1", [LAB]);
    await pool.end();
    resetQuotaCache();
    resetDemoStore();
  }
});
