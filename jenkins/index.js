// 部署中心 Host 侧（Jenkins）：多套部署配置（本机 / 线上）、本机服务一键启停（仅本机配置 + macOS）、
// Jenkins 流水线状态 / 分支 / 运行、连接设置。由上级 index.js 的 apply() 以 applyJenkins(ctx, config.jenkins) 调用；
// 独立数据文件、独立 RPC 路由，不碰项目与云效数据。
import fs from "node:fs/promises";
import fsSync from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { withFileLock } from "../store-lock.js";

export const JENKINS_RPC_PATH = "/api/d-jenkins/rpc";

const DEFAULTS = {
  dataFile: "./dsh-jenkins.data.json",
  url: "http://127.0.0.1:8091",
  timeoutMs: 15000,
  serviceName: "jenkins-lts17",
  openTimeoutMs: 90000,
  closeTimeoutMs: 45000
};
const BRANCH_PARAM = "BRANCH";
const JOB_TREE = "jobs[name,displayName,color,url,lastBuild[number,result,timestamp,duration,estimatedDuration,building,actions[parameters[name,value]]]]";
const JOB_DETAIL_TREE = "name,displayName,color,lastBuild[number,result,timestamp,duration,estimatedDuration,building,actions[parameters[name,value]]],property[parameterDefinitions[name,type,defaultParameterValue[value],choices]]";
const CONFIG_TYPES = new Set(["local", "remote"]);
const LEGACY_LOCAL_ID = "local";

export class JenkinsError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "JenkinsError";
    this.status = status;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const cleanText = (value, max = 300) => String(value ?? "").trim().slice(0, max);
const errText = (error) => (error instanceof Error ? error.message : String(error));
const normalizeUrl = (value) => cleanText(value, 2000).replace(/\/+$/, "");

// 按 git check-ref-format 的通用约束校验分支名：允许中文等非 ASCII 的合法分支，拒绝空白、通配符、`..` 等。
function isValidBranch(value) {
  const branch = String(value || "");
  if (!branch || branch.length > 200) return false;
  if (/[\s~^:?*\[\\\x00-\x1f\x7f]/.test(branch)) return false;
  if (branch.startsWith("/") || branch.startsWith("-") || branch.startsWith(".") || branch.endsWith("/") || branch.endsWith(".") || branch.endsWith(".lock")) return false;
  if (branch.includes("..") || branch.includes("@{") || branch.includes("//") || branch === "@") return false;
  return true;
}

function expandHome(value) {
  const raw = cleanText(value, 2000);
  if (!raw) return "";
  if (raw === "~") return os.homedir();
  if (raw.startsWith("~/")) return path.join(os.homedir(), raw.slice(2));
  return raw;
}

function parsePositive(value, fallback, min = 1000, max = 600000) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function createJenkins(suppliedConfig = {}) {
  const cfgIn = suppliedConfig && typeof suppliedConfig === "object" ? suppliedConfig : {};
  const config = {
    dataFile: expandHome(cfgIn.dataFile) || DEFAULTS.dataFile,
    url: normalizeUrl(cfgIn.url || DEFAULTS.url),
    timeoutMs: parsePositive(cfgIn.timeoutMs, DEFAULTS.timeoutMs, 1000, 120000),
    serviceName: cleanText(cfgIn.serviceName || DEFAULTS.serviceName, 100),
    brewPath: cleanText(cfgIn.brewPath || "", 1000),
    orbPath: cleanText(cfgIn.orbPath || "", 1000),
    openTimeoutMs: parsePositive(cfgIn.openTimeoutMs, DEFAULTS.openTimeoutMs, 5000, 600000),
    closeTimeoutMs: parsePositive(cfgIn.closeTimeoutMs, DEFAULTS.closeTimeoutMs, 5000, 600000)
  };
  config.dataFile = path.resolve(process.cwd(), config.dataFile);

  let active = null; // { action: "open" | "close", startedAt, configId, url, serviceName }
  let lastResult = null; // { configId, action, ok, message, finishedAt }
  const branchCache = new Map();

  // ---- 数据文件：多套配置；兼容旧版单配置 { url, username, apiToken } ----
  function newConfigId(used) {
    for (let i = 0; i < 8; i += 1) {
      const id = "cfg-" + randomUUID().slice(0, 8);
      if (!used.has(id)) return id;
    }
    return "cfg-" + randomUUID();
  }
  function normalizeStore(raw) {
    if (raw && typeof raw === "object" && Array.isArray(raw.configs)) {
      const seen = new Set();
      const configs = [];
      for (const item of raw.configs) {
        if (!item || typeof item !== "object") continue;
        let id = cleanText(item.id, 100);
        if (!id || seen.has(id)) id = newConfigId(seen);
        seen.add(id);
        const type = CONFIG_TYPES.has(item.type) ? item.type : "remote";
        configs.push({
          id,
          name: cleanText(item.name, 60) || (type === "local" ? "本地环境" : "远程环境"),
          type,
          url: normalizeUrl(item.url) || config.url,
          username: cleanText(item.username, 200),
          apiToken: typeof item.apiToken === "string" ? item.apiToken.trim() : "",
          // 本地配置的启动服务：字段缺失 → 沿用配置的默认服务名（旧版行为）；显式空串 → 本地常开（不启停）
          serviceName: type === "local"
            ? (typeof item.serviceName === "string" ? cleanText(item.serviceName, 100) : config.serviceName)
            : ""
        });
      }
      const activeId = configs.some((c) => c.id === raw.activeId) ? raw.activeId : (configs[0] ? configs[0].id : null);
      return { version: 2, activeId, configs };
    }
    // 旧版单配置格式（或数据文件不存在 / 空对象）：迁移为一条本地配置（默认带启动服务）；保存时才写回新格式。
    const url = normalizeUrl(raw && raw.url) || config.url;
    const username = cleanText(raw && raw.username, 200);
    const apiToken = raw && typeof raw.apiToken === "string" ? raw.apiToken.trim() : "";
    return {
      version: 2,
      activeId: LEGACY_LOCAL_ID,
      configs: [{
        id: LEGACY_LOCAL_ID,
        name: "本地环境",
        type: "local",
        url,
        username,
        apiToken,
        serviceName: config.serviceName
      }]
    };
  }
  async function readStored() {
    try {
      const text = await fs.readFile(config.dataFile, "utf8");
      const parsed = JSON.parse(text);
      return normalizeStore(parsed && typeof parsed === "object" ? parsed : {});
    } catch (error) {
      if (error && error.code === "ENOENT") return normalizeStore({});
      if (error instanceof SyntaxError) {
        console.warn("[dsh-jenkins] data file is not valid JSON, using defaults:", config.dataFile);
        return normalizeStore({});
      }
      throw new JenkinsError("读取 Jenkins 设置失败：" + errText(error), 500);
    }
  }
  async function writeStored(store) {
    const payload = {
      version: 2,
      activeId: store.activeId || null,
      configs: (store.configs || []).map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        url: c.url,
        username: c.username,
        apiToken: c.apiToken,
        // 本地配置始终写出 serviceName：空串表示显式选择「本地常开」（不启停服务）
        ...(c.type === "local" ? { serviceName: c.serviceName || "" } : {})
      }))
    };
    await fs.mkdir(path.dirname(config.dataFile), { recursive: true });
    const tmp = config.dataFile + ".tmp-" + process.pid + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
    await fs.writeFile(tmp, JSON.stringify(payload, null, 2), { encoding: "utf8", mode: 0o600 });
    await fs.chmod(tmp, 0o600).catch(() => {});
    await fs.rename(tmp, config.dataFile);
    await fs.chmod(config.dataFile, 0o600).catch(() => {});
  }
  function publicConfig(entry) {
    if (!entry) return null;
    const out = {
      id: entry.id,
      name: entry.name,
      type: entry.type,
      url: entry.url,
      username: entry.username,
      hasToken: Boolean(entry.apiToken)
    };
    if (entry.type === "local") {
      out.serviceName = entry.serviceName || "";
      out.managed = Boolean(entry.serviceName);
    }
    return out;
  }
  // 指定 configId 时找不到直接 404；未指定时取当前激活配置，没有则返回 null。
  function pickEntry(store, configId) {
    const id = cleanText(configId, 100);
    if (id) {
      const found = store.configs.find((c) => c.id === id);
      if (!found) throw new JenkinsError("部署配置不存在或已被删除", 404);
      return found;
    }
    return store.configs.find((c) => c.id === store.activeId) || store.configs[0] || null;
  }
  async function readEntry(configId) {
    return pickEntry(await readStored(), configId);
  }
  function requireEntry(entry) {
    if (!entry) throw new JenkinsError("尚未配置部署环境，请先新增配置", 400);
    return entry;
  }

  // ---- 子进程：固定可执行文件 + 参数数组，不经 shell ----
  function baseEnv(extra) {
    const win = process.platform === "win32";
    const prefix = win ? [] : ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"];
    return {
      ...process.env,
      HOME: process.env.HOME || os.homedir(),
      PATH: [...prefix, process.env.PATH || ""].filter(Boolean).join(win ? ";" : ":"),
      ...(extra || {})
    };
  }
  function runCmd(file, args, timeoutMs = 15000, extraEnv) {
    return new Promise((resolve) => {
      execFile(file, args, {
        timeout: timeoutMs,
        killSignal: "SIGKILL",
        maxBuffer: 4 * 1024 * 1024,
        env: baseEnv(extraEnv),
        windowsHide: true
      }, (error, stdout, stderr) => {
        const out = String(stdout || "");
        const err = String(stderr || "");
        if (error) {
          const code = typeof error.code === "number" ? error.code : -1;
          resolve({ code, stdout: out, stderr: err || error.message || String(error) });
        } else {
          resolve({ code: 0, stdout: out, stderr: err });
        }
      });
    });
  }
  function cmdError(r) {
    const text = cleanText(r.stderr || r.stdout || "", 500);
    return (r.code === -1 ? "" : "退出码 " + r.code + (text ? "：" : "")) + text;
  }
  function brewBin() {
    if (config.brewPath) return expandHome(config.brewPath);
    for (const candidate of ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"]) {
      if (fsSync.existsSync(candidate)) return candidate;
    }
    return "brew";
  }
  function orbBinary() {
    if (config.orbPath) {
      const custom = expandHome(config.orbPath);
      return fsSync.existsSync(custom) ? custom : "";
    }
    const candidates = [path.join(os.homedir(), ".orbstack/bin/orb"), "/usr/local/bin/orb", "/opt/homebrew/bin/orb"];
    return candidates.find((candidate) => fsSync.existsSync(candidate)) || "";
  }
  function orbBin() {
    return orbBinary() || "orb";
  }
  // OrbStack 是否安装：没装时本机服务只管理 Jenkins，不探测也不要求 OrbStack（兼容本地常开 / 纯 Jenkins 环境）
  function orbInstalled() {
    if (process.platform !== "darwin") return false;
    if (orbBinary()) return true;
    return fsSync.existsSync("/Applications/OrbStack.app") || fsSync.existsSync(path.join(os.homedir(), "Applications/OrbStack.app"));
  }

  // ---- 状态探测：全部被动，绝不触发启动 ----
  async function probeJenkins(url) {
    try {
      const res = await fetch(normalizeUrl(url) + "/login", {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(2500),
        headers: { "cache-control": "no-cache", "accept": "text/html" }
      });
      // 丢弃响应体，避免占用连接
      try { await res.arrayBuffer(); } catch { /* ignore */ }
      return res.status >= 200 && res.status < 400;
    } catch {
      return false;
    }
  }
  async function orbRunning() {
    if (process.platform !== "darwin") return false;
    const r = await runCmd(orbBin(), ["status"], 5000);
    return r.stdout.toLowerCase().includes("running");
  }

  // ---- 一键启停：仅配置了启动服务的本地配置可用；Jenkins 与 OrbStack 同开同关，每个动作全进程只有一个在途 ----
  function localControlEntry(store, configId) {
    const entry = requireEntry(pickEntry(store, configId));
    if (entry.type !== "local") throw new JenkinsError("仅本地配置支持启停本机服务；远程环境不受平台限制", 400);
    if (!entry.serviceName) throw new JenkinsError("该本地配置未设置启动服务，按常开使用，无需启停", 400);
    if (process.platform !== "darwin") throw new JenkinsError("本机服务控制仅支持 macOS；远程环境不受平台限制", 400);
    return entry;
  }
  async function openAll(configId) {
    const store = await readStored();
    const entry = localControlEntry(store, configId);
    if (active) return { accepted: false, busy: true, action: active.action };
    const token = {
      action: "open",
      startedAt: Date.now(),
      configId: entry.id,
      url: entry.url,
      serviceName: entry.serviceName,
      orbManaged: orbInstalled()
    };
    active = token;
    void runOpen(token).finally(() => { if (active === token) active = null; });
    return { accepted: true, action: "open", startedAt: token.startedAt, configId: entry.id };
  }
  async function closeAll(configId) {
    const store = await readStored();
    const entry = localControlEntry(store, configId);
    if (active) return { accepted: false, busy: true, action: active.action };
    const token = {
      action: "close",
      startedAt: Date.now(),
      configId: entry.id,
      url: entry.url,
      serviceName: entry.serviceName,
      orbManaged: orbInstalled()
    };
    active = token;
    void runClose(token).finally(() => { if (active === token) active = null; });
    return { accepted: true, action: "close", startedAt: token.startedAt, configId: entry.id };
  }
  async function runOpen(token) {
    const errors = [];
    try {
      const url = token.url;
      const startedAt = Date.now();
      const wantOrb = token.orbManaged === true;
      await Promise.all([
        (async () => {
          if (await probeJenkins(url)) return;
          const r = await runCmd(brewBin(), ["services", "start", token.serviceName], 40000);
          if (r.code !== 0) errors.push("Jenkins 启动命令失败：" + cmdError(r));
        })(),
        wantOrb
          ? (async () => {
            if (await orbRunning()) return;
            const o = await runCmd("/usr/bin/open", ["-a", "OrbStack"], 15000);
            if (o.code !== 0) errors.push("打开 OrbStack 失败：" + cmdError(o));
            const r = await runCmd(orbBin(), ["start"], 150000);
            if (r.code !== 0) errors.push("OrbStack 启动失败：" + cmdError(r));
          })()
          : Promise.resolve()
      ]);
      let j = false;
      let o = !wantOrb;
      const deadline = startedAt + config.openTimeoutMs;
      for (;;) {
        [j, o] = await Promise.all([probeJenkins(url), wantOrb ? orbRunning() : Promise.resolve(true)]);
        if ((j && o) || Date.now() >= deadline) break;
        await sleep(1000);
      }
      const ok = j && o;
      if (!ok) {
        const missing = [];
        if (!j) missing.push("Jenkins");
        if (!o) missing.push("OrbStack");
        errors.push("等待 " + missing.join("、") + " 就绪超时，可稍后刷新重试");
      }
      lastResult = { configId: token.configId, action: "open", ok, message: ok ? "" : Array.from(new Set(errors)).join("；"), finishedAt: Date.now() };
    } catch (error) {
      lastResult = { configId: token.configId, action: "open", ok: false, message: errText(error), finishedAt: Date.now() };
    }
  }
  async function runClose(token) {
    const errors = [];
    try {
      const url = token.url;
      const wantOrb = token.orbManaged === true;
      await Promise.all([
        (async () => {
          const r = await runCmd(brewBin(), ["services", "stop", token.serviceName], 40000);
          if (r.code !== 0) errors.push("Jenkins 停止命令失败：" + cmdError(r));
        })(),
        wantOrb
          ? (async () => {
            if (!(await orbRunning())) return;
            const q = await runCmd("/usr/bin/osascript", ["-e", 'quit app "OrbStack"'], 15000);
            if (q.code !== 0) errors.push("退出 OrbStack 失败：" + cmdError(q));
            await sleep(2000);
            if (await orbRunning()) {
              const r = await runCmd(orbBin(), ["stop"], 90000);
              if (r.code !== 0) errors.push("OrbStack 停止失败：" + cmdError(r));
            }
          })()
          : Promise.resolve()
      ]);
      let j = true;
      let o = wantOrb;
      const deadline = Date.now() + config.closeTimeoutMs;
      for (;;) {
        [j, o] = await Promise.all([probeJenkins(url), wantOrb ? orbRunning() : Promise.resolve(false)]);
        if ((!j && !o) || Date.now() >= deadline) break;
        await sleep(1000);
      }
      const ok = !j && !o;
      if (!ok) {
        const still = [];
        if (j) still.push("Jenkins");
        if (o) still.push("OrbStack");
        errors.push("等待 " + still.join("、") + " 停止超时，可稍后刷新重试");
      }
      lastResult = { configId: token.configId, action: "close", ok, message: ok ? "" : Array.from(new Set(errors)).join("；"), finishedAt: Date.now() };
    } catch (error) {
      lastResult = { configId: token.configId, action: "close", ok: false, message: errText(error), finishedAt: Date.now() };
    }
  }

  async function status(configId) {
    const store = await readStored();
    const entry = pickEntry(store, configId);
    const platform = process.platform;
    const base = {
      platform,
      configs: store.configs.map(publicConfig),
      activeId: store.activeId,
      defaults: { url: config.url, serviceName: config.serviceName }
    };
    if (!entry) {
      return {
        ...base,
        kind: null,
        supported: true,
        phase: "idle",
        startedAt: null,
        lastResult: null,
        jenkins: null,
        orbstack: null,
        ready: false,
        config: null
      };
    }
    const isLocal = entry.type === "local";
    const managed = isLocal && Boolean(entry.serviceName);
    // 只有「本地配置 + 配置了启动服务 + macOS + 安装了 OrbStack」才探测 OrbStack 并纳入启停。
    const orbTracked = managed && process.platform === "darwin" && orbInstalled();
    const [jReach, oRun] = await Promise.all([
      probeJenkins(entry.url),
      orbTracked ? orbRunning() : Promise.resolve(false)
    ]);
    const mine = managed && active && active.configId === entry.id ? active : null;
    const phase = mine ? (mine.action === "open" ? "opening" : "closing") : "idle";
    const svcState = (running) => {
      if (mine && mine.action === "open") return running ? "running" : "starting";
      if (mine && mine.action === "close") return running ? "stopping" : "stopped";
      return running ? "running" : "stopped";
    };
    const last = managed && lastResult && lastResult.configId === entry.id
      ? { action: lastResult.action, ok: lastResult.ok, message: lastResult.message, finishedAt: lastResult.finishedAt }
      : null;

    if (!isLocal) {
      // 远程配置只通过 HTTP 访问 Jenkins，不探测 / 不控制本机 OrbStack，也不依赖操作系统（任意平台可用）。
      return {
        ...base,
        kind: "remote",
        supported: true,
        phase: "idle",
        startedAt: null,
        lastResult: null,
        jenkins: { state: jReach ? "running" : "unreachable", url: entry.url, reachable: jReach },
        orbstack: null,
        ready: jReach,
        config: publicConfig(entry)
      };
    }
    if (!managed) {
      // 本地常开：未填写启动服务 → 不启停、不探测 OrbStack；Jenkins 可达即可用（启停不是必须）。
      return {
        ...base,
        kind: "local",
        supported: true,
        phase: "idle",
        startedAt: null,
        lastResult: null,
        jenkins: { state: jReach ? "running" : "unreachable", url: entry.url, reachable: jReach },
        orbstack: null,
        ready: jReach,
        config: publicConfig(entry)
      };
    }
    // 非 macOS 无法启停：Jenkins 不可达时显示「无法连接」，而不是可被启动的「已停止」
    const jenkinsState = platform === "darwin" ? svcState(jReach) : (jReach ? "running" : "unreachable");
    return {
      ...base,
      kind: "local",
      supported: platform === "darwin",
      phase,
      startedAt: mine ? mine.startedAt : null,
      lastResult: last,
      jenkins: { state: jenkinsState, url: entry.url, reachable: jReach },
      orbstack: orbTracked ? { state: svcState(oRun), running: oRun } : null,
      // 就绪只看 Jenkins 是否可达：启动服务（Jenkins / OrbStack）不是使用流水线的前提
      ready: jReach,
      config: publicConfig(entry)
    };
  }

  // ---- Jenkins REST ----
  function requireCredentials(cfg) {
    if (!cfg.username || !cfg.apiToken) {
      throw new JenkinsError("尚未配置 Jenkins 访问凭据，请点击「配置连接」填写用户名和 API Token", 400);
    }
  }
  function authHeaders(cfg) {
    return { authorization: "Basic " + Buffer.from(cfg.username + ":" + cfg.apiToken, "utf8").toString("base64") };
  }
  async function jfetch(cfg, pathname, query, init = {}) {
    requireCredentials(cfg);
    const url = new URL(cfg.url + pathname);
    if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    let res;
    try {
      res = await fetch(url, {
        method: init.method || "GET",
        headers: { ...authHeaders(cfg), ...(init.headers || {}) },
        body: init.body,
        redirect: init.redirect || "follow",
        signal: AbortSignal.timeout(init.timeoutMs || config.timeoutMs)
      });
    } catch (error) {
      const code = error && error.cause && (error.cause.code || error.cause.message);
      const timeout = error && (error.name === "TimeoutError" || error.name === "AbortError");
      throw new JenkinsError("无法连接 Jenkins：" + (timeout ? "请求超时" : (code || errText(error))), 502);
    }
    if (res.status === 401 || res.status === 403) {
      try { await res.arrayBuffer(); } catch { /* ignore */ }
      throw new JenkinsError("Jenkins 凭据无效或没有权限（HTTP " + res.status + "）", 401);
    }
    return res;
  }
  async function jgetJson(cfg, pathname, query, init) {
    const res = await jfetch(cfg, pathname, query, init);
    const text = await res.text().catch(() => "");
    if (!res.ok) throw new JenkinsError("Jenkins 请求失败（HTTP " + res.status + "）" + (text ? "：" + cleanText(text, 200) : ""), 502);
    try {
      return JSON.parse(text);
    } catch {
      throw new JenkinsError("Jenkins 返回内容无法解析", 502);
    }
  }

  function validateJobName(name) {
    const clean = cleanText(name, 200);
    if (!clean) throw new JenkinsError("缺少流水线名称", 400);
    if (clean.includes("/") || clean === "." || clean === "..") throw new JenkinsError("不支持的流水线名称", 400);
    return clean;
  }
  function resultToStatus(lb) {
    if (!lb) return "never";
    if (lb.building) return "running";
    const r = String(lb.result || "").toUpperCase();
    if (r === "SUCCESS") return "success";
    if (r === "FAILURE") return "failure";
    if (r === "UNSTABLE") return "unstable";
    if (r === "ABORTED") return "aborted";
    if (r === "NOT_BUILT") return "not_built";
    return "unknown";
  }
  function branchFromBuild(lb) {
    if (!lb || !Array.isArray(lb.actions)) return "";
    for (const action of lb.actions) {
      if (!action || !Array.isArray(action.parameters)) continue;
      const p = action.parameters.find((item) => item && item.name === BRANCH_PARAM);
      if (p && p.value !== undefined && p.value !== null) return cleanText(p.value, 200);
    }
    return "";
  }
  function mapRun(job) {
    const lb = job && job.lastBuild ? job.lastBuild : null;
    return {
      name: cleanText(job && job.name, 200),
      displayName: cleanText((job && job.displayName) || (job && job.name), 200),
      status: "unknown",
      color: cleanText(job && job.color, 40),
      number: lb && Number.isFinite(Number(lb.number)) ? Number(lb.number) : null,
      result: cleanText(lb && lb.result, 40),
      branch: branchFromBuild(lb),
      building: Boolean(lb && lb.building),
      timestamp: lb && Number.isFinite(Number(lb.timestamp)) ? Number(lb.timestamp) : null,
      duration: lb && Number.isFinite(Number(lb.duration)) ? Number(lb.duration) : 0,
      estimatedDuration: lb && Number.isFinite(Number(lb.estimatedDuration)) ? Number(lb.estimatedDuration) : 0
    };
  }

  async function listPipelines(configId) {
    const cfg = requireEntry(await readEntry(configId));
    const data = await jgetJson(cfg, "/api/json", { tree: JOB_TREE });
    const jobs = Array.isArray(data.jobs) ? data.jobs.filter((j) => j && typeof j === "object" && j.name) : [];
    let queued = new Set();
    try {
      const q = await jgetJson(cfg, "/queue/api/json", { tree: "items[id,task[name]]" });
      queued = new Set((Array.isArray(q.items) ? q.items : []).map((it) => it && it.task && cleanText(it.task.name, 200)).filter(Boolean));
    } catch { /* 队列读取失败不影响列表，只是排队态可能显示不准 */ }
    const items = jobs.map((job) => {
      const item = mapRun(job);
      item.status = queued.has(item.name) ? "queued" : resultToStatus(job.lastBuild || null);
      return item;
    });
    return { items, total: items.length, fetchedAt: Date.now() };
  }

  function decodeXml(text) {
    return String(text).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  }
  async function remoteUrlOf(cfg, name) {
    try {
      const res = await jfetch(cfg, "/job/" + encodeURIComponent(name) + "/config.xml", null, { headers: { accept: "application/xml" } });
      if (!res.ok) return "";
      const xml = await res.text();
      const m = /<hudson\.plugins\.git\.UserRemoteConfig>[\s\S]*?<url>([\s\S]*?)<\/url>/.exec(xml);
      return m ? decodeXml(m[1]).trim() : "";
    } catch {
      return "";
    }
  }
  async function gitBranches(repoUrl, defaultBranch) {
    const cached = branchCache.get(repoUrl);
    if (cached && Date.now() - cached.at < 30000) return cached.value;
    // 线上配置在任意平台（含 Windows / Linux）都能读取远程分支；Windows 没有 /usr/bin/false，只用 GIT_TERMINAL_PROMPT 禁止交互
    const gitEnv = { GIT_TERMINAL_PROMPT: "0" };
    if (process.platform !== "win32") gitEnv.GIT_ASKPASS = "/usr/bin/false";
    const r = await runCmd("git", ["ls-remote", "--heads", repoUrl], 8000, gitEnv);
    let value;
    if (r.code !== 0) {
      value = { branches: [], error: r.code === -1 ? "读取远程分支超时" : cleanText(r.stderr || r.stdout, 200) || "读取远程分支失败" };
    } else {
      const branches = Array.from(new Set(r.stdout.split(/\r?\n/).map((line) => (line.split("\t")[1] || "").trim()).filter((ref) => ref.startsWith("refs/heads/")).map((ref) => ref.slice("refs/heads/".length)).filter(Boolean)));
      branches.sort((a, b) => {
        if (a === defaultBranch) return -1;
        if (b === defaultBranch) return 1;
        return a.localeCompare(b);
      });
      value = { branches, error: "" };
    }
    branchCache.set(repoUrl, { at: Date.now(), value });
    return value;
  }
  async function getJobInfo(name, opts = {}) {
    const cfg = requireEntry(await readEntry(opts.configId));
    const jobName = validateJobName(name);
    const job = await jgetJson(cfg, "/job/" + encodeURIComponent(jobName) + "/api/json", { tree: JOB_DETAIL_TREE });
    if (!job || typeof job !== "object") throw new JenkinsError("未找到流水线：" + jobName, 404);
    const defs = [];
    for (const prop of Array.isArray(job.property) ? job.property : []) {
      if (prop && Array.isArray(prop.parameterDefinitions)) defs.push(...prop.parameterDefinitions);
    }
    const param = defs.find((p) => p && p.name === BRANCH_PARAM) || null;
    const defaultValue = param && param.defaultParameterValue && param.defaultParameterValue.value !== undefined ? cleanText(param.defaultParameterValue.value, 200) : "master";
    const run = mapRun({ ...job, name: job.name || jobName });
    const info = {
      name: jobName,
      displayName: cleanText(job.displayName || jobName, 200),
      status: resultToStatus(job.lastBuild || null),
      number: run.number,
      result: run.result,
      building: run.building,
      branchParam: param ? { name: BRANCH_PARAM, type: cleanText(param.type || "", 80), defaultValue } : null,
      branches: [],
      branchSource: "none",
      branchNote: ""
    };
    if (param && opts.withBranches !== false) {
      const type = String(param.type || "");
      if (/ChoiceParameterDefinition/i.test(type) && Array.isArray(param.choices)) {
        info.branches = param.choices.map((v) => cleanText(v, 200)).filter(Boolean);
        info.branchSource = "choices";
      } else {
        const repoUrl = await remoteUrlOf(cfg, jobName);
        if (!repoUrl) {
          info.branchSource = "manual";
          info.branchNote = "未能从任务配置中读到 Git 仓库地址，请手动填写分支名。";
        } else {
          const got = await gitBranches(repoUrl, defaultValue);
          if (got.branches.length) {
            info.branches = got.branches;
            info.branchSource = "remote";
          } else {
            info.branchSource = "manual";
            info.branchNote = "无法自动读取远程分支列表（仓库可能需要凭据），请手动填写分支名。";
          }
        }
      }
    }
    return info;
  }

  async function runJob(name, branchInput, configId) {
    const cfg = requireEntry(await readEntry(configId));
    const info = await getJobInfo(name, { withBranches: false, configId });
    const jobName = info.name;
    if (info.building) throw new JenkinsError("流水线正在运行中，请等待本次运行结束", 409);
    // 队列中有同一任务也拒绝重复触发
    try {
      const q = await jgetJson(cfg, "/queue/api/json", { tree: "items[id,task[name]]" });
      if ((Array.isArray(q.items) ? q.items : []).some((it) => it && it.task && cleanText(it.task.name, 200) === jobName)) {
        throw new JenkinsError("流水线已在队列中等待运行", 409);
      }
    } catch (error) {
      if (error instanceof JenkinsError && error.status === 409) throw error;
    }
    let branch = "";
    if (info.branchParam) {
      branch = cleanText(branchInput, 200) || info.branchParam.defaultValue || "master";
      if (!isValidBranch(branch)) throw new JenkinsError("分支名不合法：不能包含空白或通配符，也不能是相对路径", 400);
    }
    const crumb = await jgetJson(cfg, "/crumbIssuer/api/json", null, { timeoutMs: 8000 });
    if (!crumb || !crumb.crumbRequestField || !crumb.crumb) throw new JenkinsError("未能取得 Jenkins CSRF 校验信息", 502);
    const headers = { [String(crumb.crumbRequestField)]: String(crumb.crumb) };
    let body;
    let pathname;
    if (info.branchParam) {
      pathname = "/job/" + encodeURIComponent(jobName) + "/buildWithParameters";
      headers["content-type"] = "application/x-www-form-urlencoded;charset=UTF-8";
      body = new URLSearchParams({ [info.branchParam.name]: branch }).toString();
    } else {
      pathname = "/job/" + encodeURIComponent(jobName) + "/build";
    }
    const res = await jfetch(cfg, pathname, null, { method: "POST", headers, body, redirect: "manual", timeoutMs: 20000 });
    const text = res.status >= 400 ? await res.text().catch(() => "") : "";
    try { if (!text) await res.arrayBuffer(); } catch { /* ignore */ }
    if (res.status === 404) throw new JenkinsError("未找到流水线：" + jobName, 404);
    if (res.status < 200 || res.status >= 400) {
      throw new JenkinsError("触发运行失败（HTTP " + res.status + "）" + (text ? "：" + cleanText(text, 200) : ""), res.status === 409 ? 409 : 502);
    }
    const location = res.headers.get("location") || "";
    const m = /\/queue\/item\/(\d+)/.exec(location);
    return { ok: true, name: jobName, branch, queueId: m ? Number(m[1]) : null };
  }

  // ---- 配置管理：保存 / 新增前先测试连接；读改写整段串行，跨进程再由 withFileLock 互斥 ----
  let writeQueue = Promise.resolve();
  function enqueueWrite(fn) {
    const operation = writeQueue.then(fn);
    writeQueue = operation.catch(() => undefined);
    return operation;
  }
  async function saveConfigOnce(args = {}, options = {}) {
    const create = options.create === true;
    return withFileLock(config.dataFile, async () => {
      const store = await readStored();
      let existing = null;
      if (!create) {
        existing = pickEntry(store, args.id);
      }
      const typeInput = args.type !== undefined && args.type !== null && args.type !== "" ? String(args.type) : (existing ? existing.type : "local");
      if (!CONFIG_TYPES.has(typeInput)) throw new JenkinsError("配置类型只能选择本地或远程", 400);
      const type = typeInput;
      const name = cleanText(args.name !== undefined && args.name !== null && args.name !== "" ? args.name : (existing ? existing.name : ""), 60) || (type === "local" ? "本地环境" : "远程环境");
      const url = normalizeUrl(args.url !== undefined && args.url !== null && args.url !== "" ? args.url : (existing ? existing.url : config.url));
      const username = cleanText(args.username !== undefined && args.username !== null ? args.username : (existing ? existing.username : ""), 200);
      const tokenInput = typeof args.apiToken === "string" ? args.apiToken.trim() : "";
      const apiToken = tokenInput || (existing && existing.apiToken ? existing.apiToken : "");
      // 本地配置的启动服务可选：显式传空串 = 本地常开（不启停服务）；不传时本地已有配置沿用原值，其它情况用默认服务名
      const existingLocal = existing && existing.type === "local";
      const serviceName = type === "local"
        ? (typeof args.serviceName === "string"
          ? cleanText(args.serviceName, 100)
          : (existingLocal && typeof existing.serviceName === "string" ? existing.serviceName : config.serviceName))
        : "";
      if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new JenkinsError("Jenkins 地址必须以 http:// 或 https:// 开头", 400);
      if (!username) throw new JenkinsError("请填写 Jenkins 用户名", 400);
      if (!apiToken) throw new JenkinsError("请填写 Jenkins API Token", 400);
      const probeCfg = { url, username, apiToken };
      const data = await jgetJson(probeCfg, "/api/json", { tree: "mode" }, { timeoutMs: 8000 });
      if (!data || typeof data !== "object") throw new JenkinsError("连接测试失败：返回内容异常", 502);
      const next = {
        id: existing ? existing.id : newConfigId(new Set(store.configs.map((c) => c.id))),
        name,
        type,
        url,
        username,
        apiToken,
        serviceName
      };
      const configs = existing ? store.configs.map((c) => (c.id === existing.id ? next : c)) : [...store.configs, next];
      await writeStored({ version: 2, activeId: next.id, configs });
      return publicConfig(next);
    }, { timeoutMs: 30000, staleMs: 120000 });
  }
  function saveConfig(args = {}) {
    return enqueueWrite(() => saveConfigOnce(args, { create: false }));
  }
  function createConfig(args = {}) {
    return enqueueWrite(() => saveConfigOnce(args, { create: true }));
  }
  function deleteConfig(id) {
    const configId = cleanText(id, 100);
    return enqueueWrite(() => withFileLock(config.dataFile, async () => {
      if (!configId) throw new JenkinsError("缺少配置 ID", 400);
      const store = await readStored();
      const target = store.configs.find((c) => c.id === configId);
      if (!target) throw new JenkinsError("部署配置不存在或已被删除", 404);
      if (store.configs.length <= 1) throw new JenkinsError("至少保留一套部署配置，可先新增再删除", 400);
      const configs = store.configs.filter((c) => c.id !== configId);
      const activeId = store.activeId === configId ? configs[0].id : store.activeId;
      await writeStored({ version: 2, activeId, configs });
      return { deletedId: configId, activeId, configs: configs.map(publicConfig) };
    }, { timeoutMs: 15000 }));
  }
  function selectConfig(id) {
    const configId = cleanText(id, 100);
    return enqueueWrite(() => withFileLock(config.dataFile, async () => {
      if (!configId) throw new JenkinsError("缺少配置 ID", 400);
      const store = await readStored();
      const target = store.configs.find((c) => c.id === configId);
      if (!target) throw new JenkinsError("部署配置不存在或已被删除", 404);
      if (store.activeId !== configId) await writeStored({ version: 2, activeId: configId, configs: store.configs });
      return { activeId: configId, config: publicConfig(target) };
    }, { timeoutMs: 15000 }));
  }
  async function listConfigs() {
    const store = await readStored();
    return { activeId: store.activeId, configs: store.configs.map(publicConfig), defaults: { url: config.url, serviceName: config.serviceName } };
  }

  async function rpc(method, args = {}) {
    switch (cleanText(method, 80)) {
      case "status": return status(args && args.configId);
      case "open": return openAll(args && args.configId);
      case "close": return closeAll(args && args.configId);
      case "pipelines": return listPipelines(args && args.configId);
      case "pipeline": return getJobInfo(args && args.name, { withBranches: true, configId: args && args.configId });
      case "run": return runJob(args && args.name, args && args.branch, args && args.configId);
      case "config.list": return listConfigs();
      case "config.save": return saveConfig(args || {});
      case "config.create": return createConfig(args || {});
      case "config.delete": return deleteConfig(args && args.id);
      case "config.select": return selectConfig(args && args.id);
      default: throw new JenkinsError("未知操作：" + cleanText(method, 80), 404);
    }
  }

  return { rpc, status, openAll, closeAll, listPipelines, getJobInfo, runJob, saveConfig, createConfig, deleteConfig, selectConfig, listConfigs, config };
}

// ---- HTTP 辅助：与现有插件路由保持同样的 JSON 包络 ----
function readJsonBody(req, maxBytes = 128 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new JenkinsError("请求体过大", 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) { resolve({}); return; }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch { reject(new JenkinsError("请求体不是合法 JSON", 400)); }
    });
    req.on("error", (error) => reject(error));
  });
}
function writeJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body)
  });
  res.end(body);
}

export function applyJenkins(ctx, suppliedConfig = {}) {
  const service = createJenkins(suppliedConfig);
  ctx.inject(["webServer"], (httpCtx) => {
    httpCtx.effect(() => httpCtx.webServer.register({
      kind: "exact",
      path: JENKINS_RPC_PATH,
      handler: async (req, res) => {
        if (req.method !== "POST") {
          writeJson(res, 405, { ok: false, message: "仅支持 POST" });
          return;
        }
        try {
          const body = await readJsonBody(req);
          const data = await service.rpc(cleanText(body.method, 100), body.args && typeof body.args === "object" ? body.args : {});
          writeJson(res, 200, { ok: true, data });
        } catch (error) {
          const raw = error instanceof JenkinsError ? error.status : 500;
          const status = raw >= 400 && raw < 600 ? raw : 500;
          writeJson(res, status, { ok: false, message: error instanceof Error ? error.message : String(error) });
        }
      }
    }), "dsh-project-sync: jenkins rpc");
  });
  return service;
}
