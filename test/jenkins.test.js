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

async function setup(t, routes) {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks).toString("utf8");
    calls.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body });
    const send = (status, payload, headers = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...headers });
      res.end(payload === undefined ? "" : JSON.stringify(payload));
    };
    const auth = req.headers.authorization || "";
    const okAuth = auth === "Basic " + Buffer.from("admin:tok").toString("base64") || auth === "Basic " + Buffer.from("admin:new-tok").toString("base64");
    if (url.pathname === "/login") { send(200, {}); return; }
    if (!okAuth) { send(401, { message: "unauthorized" }); return; }
    if (routes(req, url, send, body)) return;
    send(404, { message: "not found" });
  });
  const port = await listen(server);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "dsh-jenkins-test-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const dataFile = path.join(dir, "dsh-jenkins.data.json");
  await fs.writeFile(dataFile, JSON.stringify({ url: `http://127.0.0.1:${port}`, username: "admin", apiToken: "tok" }), { mode: 0o600 });
  const jk = createJenkins({ dataFile });
  return { jk, calls, dataFile, port };
}

test("pipeline list maps success / running / queued / branch and keeps auth out of the payload", async (t) => {
  const { jk, calls } = await setup(t, (req, url, send) => {
    if (url.pathname === "/api/json") {
      send(200, { jobs: [
        { name: "build-ok", displayName: "build-ok", color: "blue", lastBuild: { number: 12, result: "SUCCESS", timestamp: 1700000000000, duration: 5000, building: false, actions: [{ parameters: [{ name: "OTHER", value: "x" }, { name: "BRANCH", value: "vue3" }] }] } },
        { name: "still-running", displayName: "still-running", color: "blue_anime", lastBuild: { number: 3, result: null, timestamp: 1700000001000, duration: 2000, building: true, actions: [] } },
        { name: "queued-job", displayName: "queued-job", color: "blue", lastBuild: { number: 1, result: "SUCCESS", timestamp: 1700000002000, duration: 1000, building: false, actions: [] } },
        { name: "never-built", displayName: "never-built", color: "notbuilt" }
      ] });
      return true;
    }
    if (url.pathname === "/queue/api/json") { send(200, { items: [{ id: 5, task: { name: "queued-job" } }] }); return true; }
    return false;
  });
  const out = await jk.rpc("pipelines", {});
  const by = Object.fromEntries(out.items.map((it) => [it.name, it]));
  assert.equal(out.total, 4);
  assert.equal(by["build-ok"].status, "success");
  assert.equal(by["build-ok"].number, 12);
  assert.equal(by["build-ok"].branch, "vue3");
  assert.equal(by["still-running"].status, "running");
  assert.equal(by["still-running"].building, true);
  assert.equal(by["queued-job"].status, "queued");
  assert.equal(by["never-built"].status, "never");
  assert.equal(JSON.stringify(out).includes("tok"), false);
  assert.ok(calls.some((c) => c.path === "/api/json" && /jobs\[name/.test(c.query.tree)));
  assert.equal(calls[0].headers.authorization.startsWith("Basic "), true);
});

test("choice branch parameter: detail lists branches; run posts BRANCH with crumb and rejects invalid branch locally", async (t) => {
  const { jk, calls } = await setup(t, (req, url, send, body) => {
    if (url.pathname === "/job/card_study/api/json") {
      send(200, {
        name: "card_study", displayName: "card_study", color: "blue",
        property: [{ parameterDefinitions: [{ name: "BRANCH", type: "ChoiceParameterDefinition", defaultParameterValue: { value: "master" }, choices: ["master", "vue3"] }] }],
        lastBuild: { number: 1, result: "SUCCESS", building: false, timestamp: 1700000000000, duration: 1000, actions: [] }
      });
      return true;
    }
    if (url.pathname === "/queue/api/json") { send(200, { items: [] }); return true; }
    if (url.pathname === "/crumbIssuer/api/json") { send(200, { crumbRequestField: "Jenkins-Crumb", crumb: "crumb-1" }); return true; }
    if (url.pathname === "/job/card_study/buildWithParameters" && req.method === "POST") {
      assert.equal(req.headers["jenkins-crumb"], "crumb-1");
      assert.equal(new URLSearchParams(body).get("BRANCH"), "vue3");
      send(201, undefined, { location: "http://127.0.0.1/queue/item/77/" });
      return true;
    }
    return false;
  });
  const info = await jk.rpc("pipeline", { name: "card_study" });
  assert.equal(info.branchParam.name, "BRANCH");
  assert.equal(info.branchParam.defaultValue, "master");
  assert.equal(info.branchSource, "choices");
  assert.deepEqual(info.branches, ["master", "vue3"]);

  await assert.rejects(() => jk.rpc("run", { name: "card_study", branch: "--upload-pack=evil" }), /分支名不合法/);
  assert.equal(calls.some((c) => c.method === "POST" && c.path.endsWith("/buildWithParameters")), false, "invalid branch must not reach Jenkins");

  const res = await jk.rpc("run", { name: "card_study", branch: "vue3" });
  assert.deepEqual(res, { ok: true, name: "card_study", branch: "vue3", queueId: 77 });
  const post = calls.find((c) => c.method === "POST" && c.path.endsWith("/buildWithParameters"));
  assert.equal(post.headers["jenkins-crumb"], "crumb-1");
  assert.equal(post.body, "BRANCH=vue3");
});

test("missing branch parameter runs default build endpoint without branch form; running jobs are refused", async (t) => {
  let building = false;
  const { jk, calls } = await setup(t, (req, url, send) => {
    if (url.pathname === "/job/free-style/api/json") {
      send(200, { name: "free-style", color: building ? "blue_anime" : "blue", property: [], lastBuild: building ? { number: 2, result: null, building: true, timestamp: 1700000000000, duration: 1 } : { number: 1, result: "SUCCESS", building: false, timestamp: 1700000000000, duration: 1 } });
      return true;
    }
    if (url.pathname === "/queue/api/json") { send(200, { items: [] }); return true; }
    if (url.pathname === "/crumbIssuer/api/json") { send(200, { crumbRequestField: "Jenkins-Crumb", crumb: "c" }); return true; }
    if (url.pathname === "/job/free-style/build" && req.method === "POST") { building = true; send(201, undefined, { location: "/queue/item/78/" }); return true; }
    return false;
  });
  const info = await jk.rpc("pipeline", { name: "free-style" });
  assert.equal(info.branchParam, null);
  const res = await jk.rpc("run", { name: "free-style" });
  assert.equal(res.queueId, 78);
  assert.equal(res.branch, "");
  assert.ok(calls.some((c) => c.method === "POST" && c.path === "/job/free-style/build"));
  await assert.rejects(() => jk.rpc("run", { name: "free-style" }), /正在运行中/);
});

test("saveConfig tests connection, stores token in its own file and never returns the token", async (t) => {
  const { jk, dataFile } = await setup(t, (req, url, send) => {
    if (url.pathname === "/api/json") { send(200, { mode: "NORMAL" }); return true; }
    return false;
  });
  await assert.rejects(() => jk.saveConfig({ url: "http://127.0.0.1:1/", username: "admin", apiToken: "new-tok" }), /无法连接 Jenkins/);
  // 地址不可达：连接测试失败时不应覆盖原有配置
  const still = JSON.parse(await fs.readFile(dataFile, "utf8"));
  assert.equal(still.apiToken, "tok", "failed save leaves the legacy file untouched");

  // 使用真实可达的地址（从数据文件读取本次测试服务器端口）
  const current = JSON.parse(await fs.readFile(dataFile, "utf8"));
  const { port } = { port: new URL(current.url).port };
  const ok = await jk.saveConfig({ url: `http://127.0.0.1:${port}`, username: "admin", apiToken: "new-tok" });
  assert.equal("apiToken" in ok, false);
  assert.equal(ok.hasToken, true);
  assert.equal(ok.username, "admin");
  const updated = JSON.parse(await fs.readFile(dataFile, "utf8"));
  assert.equal(updated.version, 2);
  assert.equal(updated.activeId, "local");
  assert.equal(updated.configs[0].apiToken, "new-tok");
  const mode = (await fs.stat(dataFile)).mode & 0o777;
  assert.equal(mode, 0o600);

  const missing = createJenkins({ dataFile: path.join(path.dirname(dataFile), "missing.json") });
  await assert.rejects(() => missing.rpc("pipelines", {}), /尚未配置 Jenkins 访问凭据/);
});
