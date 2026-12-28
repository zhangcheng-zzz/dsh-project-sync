import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createJenkins } from "../jenkins/index.js";

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

// 模拟一台 Jenkins：/login 免认证（状态探测）；其余接口要求 Basic 凭据，返回各自的任务列表。
async function startJenkins(t, { username, token, jobs }) {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    for await (const _chunk of req) { /* drain */ }
    calls.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers });
    const send = (status, payload) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(payload === undefined ? "" : JSON.stringify(payload));
    };
    if (url.pathname === "/login") { send(200, {}); return; }
    const expected = "Basic " + Buffer.from(username + ":" + token).toString("base64");
    if (req.headers.authorization !== expected) { send(401, { message: "unauthorized" }); return; }
    if (url.pathname === "/api/json") {
      send(200, {
        mode: "NORMAL",
        jobs: jobs.map((name) => ({
          name, displayName: name, color: "blue",
          lastBuild: { number: 1, result: "SUCCESS", timestamp: 1700000000000, duration: 1000, building: false, actions: [] }
        }))
      });
      return;
    }
    if (url.pathname === "/queue/api/json") { send(200, { items: [] }); return; }
    send(404, { message: "not found" });
  });
  const port = await listen(server);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { url: `http://127.0.0.1:${port}`, calls };
}

async function setup(t) {
  const local = await startJenkins(t, { username: "admin", token: "tok", jobs: ["local-job"] });
  const remote = await startJenkins(t, { username: "ops", token: "ops-tok", jobs: ["online-job"] });
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "dsh-jenkins-multi-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const dataFile = path.join(dir, "dsh-jenkins.data.json");
  // 旧版单配置数据文件：只存一套 url / username / apiToken
  await fs.writeFile(dataFile, JSON.stringify({ url: local.url, username: "admin", apiToken: "tok" }), { mode: 0o600 });
  const jk = createJenkins({ dataFile });
  return { jk, local, remote, dataFile };
}

test("legacy single-config data file is migrated to one local config without losing credentials", async (t) => {
  const { jk, local } = await setup(t);
  const st = await jk.rpc("status", {});
  assert.equal(st.activeId, "local");
  assert.equal(st.configs.length, 1);
  assert.deepEqual(
    { id: st.config.id, type: st.config.type, name: st.config.name, url: st.config.url, hasToken: st.config.hasToken, serviceName: st.config.serviceName, managed: st.config.managed },
    { id: "local", type: "local", name: "本地环境", url: local.url, hasToken: true, serviceName: "jenkins-lts17", managed: true }
  );
  assert.equal(st.kind, "local");
  assert.equal(st.ready, true, "a managed local config is ready while Jenkins is reachable");
  assert.ok(st.orbstack === null || typeof st.orbstack === "object", "OrbStack is reported when it is installed");
  assert.equal(JSON.stringify(st).includes("tok"), false, "token is never returned");

  const pipelines = await jk.rpc("pipelines", {});
  assert.deepEqual(pipelines.items.map((i) => i.name), ["local-job"]);
  const listCall = local.calls.find((c) => c.path === "/api/json");
  assert.equal(listCall.headers.authorization, "Basic " + Buffer.from("admin:tok").toString("base64"));
});

test("remote config: no OrbStack, ready without local services, own address and credentials, no local control", async (t) => {
  const { jk, local, remote, dataFile } = await setup(t);
  const created = await jk.rpc("config.create", {
    name: "线上预发", type: "remote", url: remote.url, username: "ops", apiToken: "ops-tok"
  });
  assert.equal(created.type, "remote");
  assert.equal(created.hasToken, true);
  assert.equal("apiToken" in created, false);
  assert.ok(created.id && created.id !== "local");

  let stored = JSON.parse(await fs.readFile(dataFile, "utf8"));
  assert.equal(stored.version, 2);
  assert.equal(stored.configs.length, 2);
  assert.equal(stored.activeId, created.id);
  assert.equal(stored.configs.find((c) => c.id === "local").apiToken, "tok", "local credentials are kept");

  const localProbesBefore = local.calls.filter((c) => c.path === "/login").length;
  const st = await jk.rpc("status", {});
  assert.equal(st.kind, "remote");
  assert.equal(st.supported, true, "remote environment is not restricted by platform / macOS");
  assert.equal(st.orbstack, null, "remote environment does not probe OrbStack");
  assert.equal(st.ready, true, "remote ready only requires Jenkins to be reachable");
  assert.equal(st.config.id, created.id);
  assert.equal(st.configs.length, 2);
  assert.equal(local.calls.filter((c) => c.path === "/login").length, localProbesBefore, "remote status must not probe local Jenkins");
  assert.equal(JSON.stringify(st).includes("ops-tok"), false, "token is never returned");

  const remoteCallsBefore = remote.calls.length;
  const pipelines = await jk.rpc("pipelines", {});
  assert.deepEqual(pipelines.items.map((i) => i.name), ["online-job"]);
  const remoteList = remote.calls.slice(remoteCallsBefore).find((c) => c.path === "/api/json");
  assert.equal(remoteList.headers.authorization, "Basic " + Buffer.from("ops:ops-tok").toString("base64"));
  assert.equal(local.calls.some((c) => c.path === "/queue/api/json"), false, "local Jenkins is not queried while remote config is active");

  const explicitLocal = await jk.rpc("pipelines", { configId: "local" });
  assert.deepEqual(explicitLocal.items.map((i) => i.name), ["local-job"], "explicit configId selects that Jenkins");

  await assert.rejects(() => jk.rpc("open", { configId: created.id }), /仅本地配置支持启停本机服务/);
  await assert.rejects(() => jk.rpc("close", { configId: created.id }), /仅本地配置支持启停本机服务/);

  const picked = await jk.rpc("config.select", { id: "local" });
  assert.equal(picked.activeId, "local");
  assert.equal((await jk.rpc("status", {})).kind, "local");
  stored = JSON.parse(await fs.readFile(dataFile, "utf8"));
  assert.equal(stored.activeId, "local");
  assert.equal(JSON.stringify(await jk.rpc("config.list", {})).includes("ops-tok"), false);
});

test("config update keeps token, failed probe leaves store untouched, delete switches active and keeps one config", async (t) => {
  const { jk, local, remote, dataFile } = await setup(t);
  const created = await jk.rpc("config.create", {
    name: "线上", type: "remote", url: remote.url + "/", username: "ops", apiToken: "ops-tok"
  });

  const updated = await jk.rpc("config.save", {
    id: created.id, name: "线上预发", url: remote.url + "///", username: "ops"
  });
  assert.equal(updated.name, "线上预发");
  assert.equal(updated.url, remote.url);
  assert.equal(updated.hasToken, true, "omitted token keeps the saved one");
  let stored = JSON.parse(await fs.readFile(dataFile, "utf8"));
  const storedRemote = stored.configs.find((c) => c.id === created.id);
  assert.equal(storedRemote.apiToken, "ops-tok");
  assert.equal(storedRemote.name, "线上预发");

  await assert.rejects(
    () => jk.rpc("config.save", { id: created.id, name: "被失败覆盖", url: "http://127.0.0.1:1/", username: "ops" }),
    /无法连接 Jenkins/
  );
  stored = JSON.parse(await fs.readFile(dataFile, "utf8"));
  assert.equal(stored.configs.find((c) => c.id === created.id).name, "线上预发", "failed connection test must not overwrite stored config");

  await assert.rejects(
    () => jk.rpc("config.create", { name: "x", type: "ftp", url: remote.url, username: "ops", apiToken: "ops-tok" }),
    /配置类型只能选择本地或远程/
  );
  await assert.rejects(
    () => jk.rpc("config.create", { name: "x", type: "remote", url: remote.url, username: "ops" }),
    /请填写 Jenkins API Token/
  );

  // 两套配置并发保存：按顺序串行写入，后保存的不会覆盖另一套的名字 / 凭据
  const [a, b] = await Promise.all([
    jk.rpc("config.save", { id: "local", url: local.url, username: "admin", name: "本机开发" }),
    jk.rpc("config.save", { id: created.id, url: remote.url, username: "ops", name: "线上生产" })
  ]);
  assert.equal(a.name, "本机开发");
  assert.equal(b.name, "线上生产");
  stored = JSON.parse(await fs.readFile(dataFile, "utf8"));
  assert.equal(stored.configs.find((c) => c.id === "local").name, "本机开发");
  assert.equal(stored.configs.find((c) => c.id === "local").apiToken, "tok");
  assert.equal(stored.configs.find((c) => c.id === created.id).name, "线上生产");
  assert.equal(stored.configs.find((c) => c.id === created.id).apiToken, "ops-tok");

  // 删除当前激活的线上配置：自动切到剩余的本机配置；最后一套不可删除
  assert.equal(stored.activeId, created.id);
  const removed = await jk.rpc("config.delete", { id: created.id });
  assert.equal(removed.configs.length, 1);
  assert.equal(removed.activeId, "local");
  stored = JSON.parse(await fs.readFile(dataFile, "utf8"));
  assert.equal(stored.configs.length, 1);
  assert.equal(stored.activeId, "local");
  await assert.rejects(() => jk.rpc("config.delete", { id: "local" }), /至少保留一套部署配置/);
  await assert.rejects(() => jk.rpc("config.select", { id: created.id }), /部署配置不存在/);
  await assert.rejects(() => jk.rpc("status", { configId: created.id }), /部署配置不存在/);

  const list = await jk.rpc("config.list", {});
  assert.equal(list.configs.length, 1);
  assert.equal(JSON.stringify(list).includes("ops-tok"), false);
});

test("local always-on config: empty start-service is compatible without OrbStack, no extra type or mode flag needed", async (t) => {
  const { jk, local, dataFile } = await setup(t);
  const created = await jk.rpc("config.create", {
    name: "本地常开", type: "local", url: local.url, username: "admin", apiToken: "tok", serviceName: ""
  });
  assert.equal(created.type, "local");
  assert.equal(created.serviceName, "");
  assert.equal(created.managed, false, "empty start service means the config is used as local always-on");

  let stored = JSON.parse(await fs.readFile(dataFile, "utf8"));
  const storedLocal = stored.configs.find((c) => c.id === created.id);
  assert.equal(storedLocal.type, "local", "it is still a local config, not a separate type");
  assert.equal(storedLocal.serviceName, "", "explicit empty serviceName is persisted for always-on mode");

  const st = await jk.rpc("status", {});
  assert.equal(st.kind, "local");
  assert.equal(st.config.serviceName, "");
  assert.equal(st.config.managed, false);
  assert.equal(st.orbstack, null, "always-on local config does not probe or require OrbStack");
  assert.equal(st.ready, true, "Jenkins reachable is enough for an always-on local config");
  assert.equal(st.supported, true, "no macOS-only local control is needed for an always-on config");
  assert.equal(st.jenkins.state, "running");
  assert.deepEqual((await jk.rpc("pipelines", {})).items.map((i) => i.name), ["local-job"]);
  await assert.rejects(() => jk.rpc("open", {}), /未设置启动服务，按常开使用/);
  await assert.rejects(() => jk.rpc("close", {}), /未设置启动服务，按常开使用/);

  // 不传 serviceName 的更新保持常开；显式填写服务名后才恢复本机启停能力
  const renamed = await jk.rpc("config.save", { id: created.id, name: "本地常开改" });
  assert.equal(renamed.serviceName, "");
  assert.equal(renamed.managed, false);
  const managed = await jk.rpc("config.save", { id: created.id, serviceName: "jenkins-lts17" });
  assert.equal(managed.type, "local");
  assert.equal(managed.serviceName, "jenkins-lts17");
  assert.equal(managed.managed, true);
  const st2 = await jk.rpc("status", {});
  assert.equal(st2.config.managed, true);
  assert.equal(st2.ready, true, "a managed local config is ready once Jenkins is reachable, regardless of OrbStack");
  if (st2.orbstack) {
    assert.equal(typeof st2.orbstack.running, "boolean");
    assert.equal(st2.ready, true, "OrbStack stopped does not hide pipelines");
  }
  stored = JSON.parse(await fs.readFile(dataFile, "utf8"));
  assert.equal(stored.configs.find((c) => c.id === created.id).serviceName, "jenkins-lts17");
});
