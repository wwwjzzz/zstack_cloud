import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";

const passwordHash = createHash("sha512").update("password").digest("hex");
const sessionUuid = "s".repeat(32);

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
    name: "Windows ISO",
    platform: "Windows",
    mediaType: "ISO",
    format: "iso",
    state: "Enabled",
    status: "Ready",
    system: false,
    size: 5368709120,
  },
  {
    uuid: "c".repeat(32),
    name: "system-image",
    platform: "Linux",
    mediaType: "RootVolumeTemplate",
    format: "qcow2",
    state: "Enabled",
    status: "Ready",
    system: true,
    size: 1,
  },
];

const offerings = [
  {
    uuid: "d".repeat(32),
    name: "2C4G",
    cpuNum: 2,
    memorySize: 4294967296,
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
  {
    uuid: "f".repeat(32),
    name: "system-net",
    category: "System",
    state: "Enabled",
    system: true,
  },
];

const disks = [
  {
    uuid: "1".repeat(32),
    name: "data-50",
    diskSize: 53687091200,
    state: "Enabled",
  },
];

export function startMock() {
  const jobs = new Map();
  const vms = new Map();
  let host = 10;

  function acceptJob(result) {
    const id = randomBytes(16).toString("hex");
    jobs.set(id, result);
    return id;
  }

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      let body = {};
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch {
          body = {};
        }
      }

      const send = (status, payload) => {
        const json = payload === undefined ? "" : JSON.stringify(payload);
        res.writeHead(status, { "Content-Type": "application/json;charset=UTF-8" });
        res.end(json);
      };

      const path = url.pathname;
      if (req.method === "PUT" && path === "/zstack/v1/accounts/login") {
        const login = body.logInByAccount ?? {};
        if (login.accountName === "admin" && login.password === passwordHash) {
          send(200, { inventory: { uuid: sessionUuid, accountUuid: "u".repeat(32) } });
        } else {
          send(401, {
            error: { code: "ID.1000", description: "Login failed", details: "wrong account or password" },
          });
        }
        return;
      }

      if (req.method === "PUT" && path === "/zstack/v1/ldap/login") {
        const login = body.logInByLdap ?? {};
        const known = login.password === "password" && (login.uid === "operator" || login.uid === "operator@corp.local" || login.uid === "cloud-admin");
        if (known) {
          send(200, {
            inventory: { uuid: sessionUuid, accountUuid: "d".repeat(32) },
            accountInventory: { name: login.uid, type: login.uid === "cloud-admin" ? "SystemAdmin" : "Normal" },
          });
        } else if (login.uid === "unbound") {
          send(401, {
            error: { code: "LDAP.1001", description: "The ldapUid does not have a binding account." },
          });
        } else {
          send(401, {
            error: { code: "ID.1000", description: "Login validation failed in LDAP" },
          });
        }
        return;
      }

      if ((req.headers.authorization ?? "") !== `OAuth ${sessionUuid}`) {
        send(401, { error: { code: "ID.1001", description: "Session expired" } });
        return;
      }

      if (req.method === "DELETE" && path.startsWith("/zstack/v1/accounts/sessions/")) {
        send(200, {});
        return;
      }

      const jobMatch = path.match(/^\/zstack\/v1\/api-jobs\/([0-9a-f]{32})$/);
      if (jobMatch && req.method === "GET") {
        const result = jobs.get(jobMatch[1]);
        if (!result) {
          send(404, { error: { code: "SYS.1001", description: "job not found" } });
          return;
        }
        send(200, result);
        return;
      }

      if (req.method === "GET" && path === "/zstack/v1/images") {
        send(200, { inventories: images });
        return;
      }
      if (req.method === "GET" && path === "/zstack/v1/instance-offerings") {
        send(200, { inventories: offerings });
        return;
      }
      if (req.method === "GET" && path === "/zstack/v1/l3-networks") {
        send(200, { inventories: networks });
        return;
      }
      if (req.method === "GET" && path === "/zstack/v1/disk-offerings") {
        send(200, { inventories: disks });
        return;
      }
      if (req.method === "GET" && /^\/zstack\/v1\/accounts\/quota\/[^/]+\/usages$/.test(path)) {
        const list = [...vms.values()];
        send(200, {
          usages: [
            { name: "vm.cpuNum", total: 16, used: list.reduce((sum, vm) => sum + vm.cpuNum, 0) },
            {
              name: "vm.memorySize",
              total: 32 * 1024 ** 3,
              used: list.reduce((sum, vm) => sum + vm.memorySize, 0),
            },
            {
              name: "volume.capacity",
              total: 500 * 1024 ** 3,
              used: list.reduce((sum, vm) => sum + (vm.rootDiskSize ?? 0) + (vm.dataDiskSize ?? 0), 0),
            },
            { name: "ceph.capacity", total: 100 * 1024 ** 3, used: 0 },
          ],
        });
        return;
      }
      if (req.method === "GET" && path === "/zstack/v1/vm-instances") {
        send(200, { inventories: [...vms.values()] });
        return;
      }

      if (req.method === "POST" && path === "/zstack/v1/vm-instances") {
        const params = body.params ?? {};
        const uuid = randomBytes(16).toString("hex");
        const rootDiskSize = params.rootDiskSize ?? 20 * 1024 ** 3;
        const dataDiskSize = params.dataDiskSizes?.[0] ?? 0;
        const vm = {
          uuid,
          name: params.name,
          description: params.description ?? "",
          state: "Running",
          type: "UserVm",
          cpuNum: params.cpuNum ?? 2,
          memorySize: params.memorySize ?? 4294967296,
          rootDiskSize,
          dataDiskSize,
          imageUuid: params.imageUuid,
          createDate: Date.now(),
          allVolumes: [
            { type: "Root", size: rootDiskSize },
            ...(dataDiskSize > 0 ? [{ type: "Data", size: dataDiskSize }] : []),
          ],
          vmNics: [
            {
              ip: `192.168.10.${host++}`,
              mac: "fa:16:3e:00:00:01",
              l3NetworkUuid: params.l3NetworkUuids?.[0],
            },
          ],
        };
        vms.set(uuid, vm);
        const id = acceptJob({ inventory: vm });
        send(202, { location: `http://localhost:8080/v1/api-jobs/${id}`, apiTimeout: 1800000 });
        return;
      }

      const actionMatch = path.match(/^\/zstack\/v1\/vm-instances\/([0-9a-f]{32})\/actions$/);
      if (actionMatch && req.method === "PUT") {
        const vm = vms.get(actionMatch[1]);
        if (!vm) {
          send(404, { error: { code: "SYS.1001", description: "not found" } });
          return;
        }
        if (body.startVmInstance) vm.state = "Running";
        if (body.stopVmInstance) vm.state = "Stopped";
        const id = acceptJob({ inventory: vm });
        send(202, { location: `http://127.0.0.1:8080/zstack/v1/api-jobs/${id}` });
        return;
      }

      const vmMatch = path.match(/^\/zstack\/v1\/vm-instances\/([0-9a-f]{32})$/);
      if (vmMatch && req.method === "GET") {
        const vm = vms.get(vmMatch[1]);
        if (!vm) send(404, { error: { code: "SYS.1001", description: "not found" } });
        else send(200, { inventory: vm });
        return;
      }
      if (vmMatch && req.method === "DELETE") {
        vms.delete(vmMatch[1]);
        send(200, {});
        return;
      }

      send(404, { error: { code: "SYS.1001", description: `unknown ${req.method} ${path}` } });
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        endpoint: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise((done, reject) => {
            server.close((error) => (error ? reject(error) : done()));
          }),
      });
    });
  });
}
