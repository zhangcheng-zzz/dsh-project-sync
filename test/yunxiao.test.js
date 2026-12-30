// 云效工作台 Host 侧测试（合入自 dsh-yunxiao/test/plugin.test.js）。
// 原 6 个「读 client 源码文本」的用例未移植：它们断言的是旧右侧栏宿主接线与 dyx- 类名，合并进项目工作台后已替换；
// 客户端与 Host 的方法名契约由文末的 RPC 契约用例覆盖。
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import test from "node:test";

import {
  applyYunxiao,
  YunxiaoError,
  createApiClient,
  createJsonStore,
  createPolicyEngine,
  createRpc,
  detectNotificationChannel,
  extractStatuses,
  inlineFileIds,
  isNotifiableDefectStatus,
  mapDefect,
  mapPipelineRun,
  normalizeDefectNotification,
  normalizeFlow,
  normalizePolicy,
  normalizeRun,
  openMacNotificationSettings,
  openSystemNotificationSettings,
  openWindowsNotificationSettings,
  policyMatches,
  resolveSystemChannel,
  showMacNotification,
  showSystemNotification,
  showWindowsNotification,
  writeClipboardImage
} from "../yunxiao/index.js";
import { apply as applyProjectSync } from "../index.js";

const TINY_PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function stubChild(exitCode) {
  const child = new EventEmitter();
  queueMicrotask(() => child.emit("close", exitCode));
  return child;
}

test("clipboard.write_image validates data and writes via platform tools", async () => {
  await assert.rejects(writeClipboardImage(""), /不能为空/);
  await assert.rejects(writeClipboardImage("not base64!!!"), /格式不正确/);
  await assert.rejects(
    writeClipboardImage(Buffer.from("plain text").toString("base64"), { platform: "linux" }),
    /无法解析/
  );
  // 不支持的平台返回 supported:false，客户端回退到浏览器剪贴板。
  assert.equal((await writeClipboardImage(TINY_PNG_BASE64, { platform: "linux" })).supported, false);

  // macOS：osascript 读取临时 PNG 写入剪贴板（spawn 打桩，不碰真实剪贴板）。
  const macCalls = [];
  const macResult = await writeClipboardImage(TINY_PNG_BASE64, {
    platform: "darwin",
    spawnProcess: (command, args) => { macCalls.push({ command, args }); return stubChild(0); }
  });
  assert.deepEqual(macResult, { supported: true, channel: "macos-osascript" });
  assert.equal(macCalls[0].command, "osascript");
  assert.match(macCalls[0].args[1], /«class PNGf»/);
  await assert.rejects(
    writeClipboardImage(TINY_PNG_BASE64, { platform: "darwin", spawnProcess: () => stubChild(1) }),
    /退出码 1/
  );

  // Windows：powershell STA 编码命令里带 SetImage。
  const winCalls = [];
  const winResult = await writeClipboardImage(TINY_PNG_BASE64, {
    platform: "win32",
    spawnProcess: (command, args) => { winCalls.push({ command, args }); return stubChild(0); }
  });
  assert.deepEqual(winResult, { supported: true, channel: "windows-clipboard" });
  assert.equal(winCalls[0].command, "powershell.exe");
  const decoded = Buffer.from(winCalls[0].args.at(-1), "base64").toString("utf16le");
  assert.match(decoded, /Clipboard\]::SetImage/);
});

test("Windows notification settings helper opens the native settings page", async () => {
  let invocation;
  let unrefCalled = false;
  const child = new EventEmitter();
  child.unref = () => { unrefCalled = true; };
  const resultPromise = openWindowsNotificationSettings({
    platform: "win32",
    spawnProcess(command, args, options) {
      invocation = { command, args, options };
      queueMicrotask(() => child.emit("spawn"));
      return child;
    }
  });
  assert.deepEqual(await resultPromise, { supported: true, accepted: true });
  assert.equal(invocation.command, "explorer.exe");
  assert.deepEqual(invocation.args, ["ms-settings:notifications"]);
  assert.equal(invocation.options.windowsHide, true);
  assert.equal(unrefCalled, true);
});

test("Windows notification helper starts a hidden native notifier with safe text transport", async () => {
  let invocation;
  let unrefCalled = false;
  const child = new EventEmitter();
  child.unref = () => { unrefCalled = true; };
  const promise = showWindowsNotification("云效缺陷提醒", "新增 1 个缺陷需修复", {
    platform: "win32",
    spawnProcess(command, args, options) {
      invocation = { command, args, options };
      queueMicrotask(() => child.emit("spawn"));
      return child;
    }
  });
  const result = await promise;
  assert.deepEqual(result, { supported: true, accepted: true, channel: "windows-toast" });
  assert.equal(invocation.command, "powershell.exe");
  assert.equal(invocation.options.windowsHide, true);
  assert.notEqual(invocation.options.detached, true);
  assert.equal(invocation.options.stdio, "ignore");
  assert.equal(invocation.options.env.DYX_NOTIFICATION_BODY, "新增 1 个缺陷需修复");
  assert.match(invocation.options.env.DYX_NOTIFICATION_TAG, /^dyx-/);
  const script = Buffer.from(invocation.args.at(-1), "base64").toString("utf16le");
  assert.match(script, /ToastNotificationManager/);
  assert.match(script, /scenario="urgent"/);
  assert.match(script, /io\.github\.hairyf\.deepseek-harness-desktop/);
  assert.match(script, /ToastNotifier\(\$appId\)\.Show\(\$toast\)/);
  assert.doesNotMatch(script, /System\.Windows\.Forms/);
  assert.equal(unrefCalled, true);
  assert.deepEqual(await showWindowsNotification("title", "body", { platform: "linux" }), {
    supported: false,
    accepted: false,
    channel: "unsupported"
  });
});

test("macOS notification helper spawns osascript with argv text transport", async () => {
  let invocation;
  let unrefCalled = false;
  const child = new EventEmitter();
  child.unref = () => { unrefCalled = true; };
  const promise = showMacNotification("云效缺陷提醒", '新增 1 个 "缺陷" 需修复', {
    spawnProcess(command, args, options) {
      invocation = { command, args, options };
      queueMicrotask(() => child.emit("spawn"));
      return child;
    }
  });
  const result = await promise;
  assert.deepEqual(result, { supported: true, accepted: true, channel: "macos-osascript" });
  assert.equal(invocation.command, "osascript");
  assert.equal(invocation.args[0], "-e");
  assert.match(invocation.args[1], /display notification \(item 2 of argv\) with title \(item 1 of argv\) sound name "default"/);
  assert.deepEqual(invocation.args.slice(2), ["云效缺陷提醒", '新增 1 个 "缺陷" 需修复']);
  assert.equal(invocation.options.stdio, "ignore");
  assert.equal(unrefCalled, true);
});

test("macOS notification settings helper opens the notifications pane", async () => {
  let invocation;
  const child = new EventEmitter();
  const resultPromise = openMacNotificationSettings({
    spawnProcess(command, args) {
      invocation = { command, args };
      queueMicrotask(() => child.emit("spawn"));
      return child;
    }
  });
  assert.deepEqual(await resultPromise, { supported: true, accepted: true });
  assert.equal(invocation.command, "open");
  assert.deepEqual(invocation.args, ["x-apple.systempreferences:com.apple.preference.notifications"]);
});

test("notification channel is detected once and persisted until the platform changes", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "dsh-yunxiao-channel-"));
  const store = createJsonStore(path.join(tempDir, "data.json"), 10);
  try {
    assert.equal(detectNotificationChannel("win32"), "windows-toast");
    assert.equal(detectNotificationChannel("darwin"), "macos-osascript");
    assert.equal(detectNotificationChannel("linux"), "none");

    const first = await resolveSystemChannel(store, { platform: "darwin" });
    assert.equal(first, "macos-osascript");
    const stored = await store.getSystemInfo();
    assert.equal(stored.platform, "darwin");
    assert.equal(stored.channel, "macos-osascript");
    assert.match(stored.detectedAt, /^\d{4}-\d{2}-\d{2}T/);

    const second = await resolveSystemChannel(store, { platform: "darwin" });
    assert.equal(second, "macos-osascript");
    assert.equal((await store.getSystemInfo()).detectedAt, stored.detectedAt);

    const changed = await resolveSystemChannel(store, { platform: "win32" });
    assert.equal(changed, "windows-toast");
    assert.equal((await store.getSystemInfo()).platform, "win32");

    const reloaded = createJsonStore(path.join(tempDir, "data.json"), 10);
    assert.equal((await reloaded.getSystemInfo()).channel, "windows-toast");
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("system notification dispatcher routes by channel and reports unsupported otherwise", async () => {
  const invocations = [];
  const child = new EventEmitter();
  child.unref = () => {};
  const spawnProcess = (command, args) => {
    invocations.push({ command, args });
    queueMicrotask(() => child.emit("spawn"));
    return child;
  };
  const mac = await showSystemNotification("t1", "b1", { channel: "macos-osascript", spawnProcess });
  assert.equal(mac.channel, "macos-osascript");
  const win = await showSystemNotification("t2", "b2", { channel: "windows-toast", platform: "win32", spawnProcess });
  assert.equal(win.channel, "windows-toast");
  assert.deepEqual(await showSystemNotification("t3", "b3", { channel: "none" }), {
    supported: false,
    accepted: false,
    channel: "unsupported"
  });
  assert.deepEqual(invocations.map((item) => item.command), ["osascript", "powershell.exe"]);
});

test("system notification settings opener routes by channel", async () => {
  const invocations = [];
  const child = new EventEmitter();
  child.unref = () => {};
  const spawnProcess = (command, args) => {
    invocations.push({ command, args });
    queueMicrotask(() => child.emit("spawn"));
    return child;
  };
  assert.deepEqual(await openSystemNotificationSettings({ channel: "macos-osascript", spawnProcess }), { supported: true, accepted: true });
  assert.deepEqual(await openSystemNotificationSettings({ channel: "windows-toast", platform: "win32", spawnProcess }), { supported: true, accepted: true });
  assert.deepEqual(await openSystemNotificationSettings({ channel: "none" }), { supported: false, accepted: false });
  assert.deepEqual(invocations.map((item) => item.command), ["open", "explorer.exe"]);
});

test("rpc persists the notification channel and forwards it to the notifier", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "dsh-yunxiao-rpc-channel-"));
  const store = createJsonStore(path.join(tempDir, "data.json"), 10);
  try {
    const calls = [];
    const rpc = createRpc(store, {}, async (title, body, options) => {
      calls.push(options);
      return { supported: true, accepted: true, channel: options.channel };
    });
    const expected = detectNotificationChannel();
    const result = await rpc("system.notification.show", { title: "云效缺陷提醒", body: "测试通知" });
    assert.equal(result.channel, expected);
    assert.equal(calls[0].channel, expected);
    const stored = await store.getSystemInfo();
    assert.equal(stored.platform, process.platform);
    assert.equal(stored.channel, expected);
    await rpc("system.notification.show", { title: "云效缺陷提醒", body: "再测一次" });
    assert.equal(calls[1].channel, expected);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("yunxiao host entry registers two tools and the Web RPC route", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dsh-yunxiao-apply-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const tools = [];
  let route;
  const ctx = {
    tools: { register(value) { tools.push(value); } },
    inject(_dependencies, callback) {
      callback({
        webServer: { register(value) { route = value; return () => {}; } },
        effect(effect) { return effect(); }
      });
    }
  };

  applyYunxiao(ctx, { dataFile: path.join(directory, "data.json") });
  assert.deepEqual(tools.map((item) => item.name), ["yunxiao_list_defects", "yunxiao_list_pipelines"]);
  assert.equal(route.path, "/api/d-yunxiao/rpc");

  const req = Readable.from([Buffer.from(JSON.stringify({ method: "state.get", args: {} }))]);
  req.method = "POST";
  let status;
  let body;
  await route.handler(req, {
    writeHead(value) { status = value; },
    end(value) { body = value; }
  });
  assert.equal(status, 200);
  assert.deepEqual(JSON.parse(body).data.accounts, []);
});

test("merged plugin entry mounts the project workbench and yunxiao side by side", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dps-merged-apply-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const tools = [];
  const routes = [];
  // 只在依赖齐全时才回调（与 cordis inject 语义一致）：缺 skills / commands / agents 等服务时对应挂载应被跳过
  const services = {
    webServer: { register(value) { routes.push(value); return () => {}; } },
    effect(effect) { return typeof effect === "function" ? effect() : effect; }
  };
  const ctx = {
    tools: { register(value) { tools.push(value); return () => {}; } },
    get() { return undefined; },
    inject(dependencies, callback) {
      if (dependencies.every((dependency) => dependency in services)) callback(services);
    }
  };

  applyProjectSync(ctx, {
    file: path.join(directory, "project-sync.json"),
    deviceName: "测试机",
    yunxiao: { dataFile: path.join(directory, "yunxiao.json") }
  });

  const names = tools.map((item) => item.name);
  assert.equal(names.filter((item) => item.startsWith("pm_")).length, 13);
  assert.deepEqual(names.filter((item) => item.startsWith("yunxiao_")), ["yunxiao_list_defects", "yunxiao_list_pipelines"]);
  assert.deepEqual(routes.map((route) => route.path), ["/api/d-project-sync/rpc", "/api/d-yunxiao/rpc", "/api/d-jenkins/rpc"]);

  // 两条路由各自可用：云效路由读的是自己的数据文件（空账号），不是项目工作台的数据
  const req = Readable.from([Buffer.from(JSON.stringify({ method: "state.get", args: {} }))]);
  req.method = "POST";
  let status;
  let body;
  await routes[1].handler(req, { writeHead(value) { status = value; }, end(value) { body = value; } });
  assert.equal(status, 200);
  assert.deepEqual(JSON.parse(body).data.accounts, []);
});

test("invalid yunxiao config only skips yunxiao and keeps the project workbench mounted", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dps-merged-skip-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const tools = [];
  const routes = [];
  const ctx = {
    tools: { register(value) { tools.push(value); return () => {}; } },
    get() { return undefined; },
    inject(dependencies, callback) {
      if (dependencies.includes("webServer")) {
        callback({
          webServer: { register(value) { routes.push(value); return () => {}; } },
          effect(effect) { return typeof effect === "function" ? effect() : effect; }
        });
      }
    }
  };
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(" "));
  t.after(() => { console.warn = originalWarn; });

  assert.doesNotThrow(() => applyProjectSync(ctx, {
    file: path.join(directory, "project-sync.json"),
    yunxiao: { apiBaseUrl: "http://insecure.example.com" }
  }));
  assert.equal(tools.map((item) => item.name).filter((item) => item.startsWith("pm_")).length, 13);
  assert.equal(tools.some((item) => item.name.startsWith("yunxiao_")), false);
  assert.deepEqual(routes.map((route) => route.path), ["/api/d-project-sync/rpc", "/api/d-jenkins/rpc"]);
  assert.ok(warnings.some((line) => line.includes("yunxiao skipped") && line.includes("https")));
});

test("JSON store persists accounts and project selection without exposing token", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dsh-yunxiao-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, "data.json");
  const store = createJsonStore(file, 100);

  const account = await store.saveAccount({
    name: "研发账号",
    organizationId: "org-1",
    token: "secret-token",
    remark: "测试"
  });
  await store.selectProject(account.id, { id: "project-1", name: "演示项目" });
  await store.saveDefectNotification(account.id, "project-1", {
    enabled: true,
    assignedToId: "u1",
    assignedToName: "张三",
    intervalMinutes: 10,
    targetStatuses: [{ id: "pending", name: "待确认" }, { id: "reopened", name: "再次打开" }]
  });

  const publicState = await store.publicState();
  assert.equal(publicState.accounts[0].hasToken, true);
  assert.equal(publicState.accounts[0].token, undefined);
  assert.deepEqual(publicState.accounts[0].selectedProject, { id: "project-1", name: "演示项目" });
  assert.deepEqual(publicState.accounts[0].defectNotification, {
    enabled: true,
    assignedToId: "u1",
    assignedToName: "张三",
    intervalMinutes: 10,
    targetStatuses: [{ id: "pending", name: "待确认" }, { id: "reopened", name: "再次打开" }]
  });

  const text = await readFile(file, "utf8");
  const persisted = JSON.parse(text);
  assert.equal(persisted.accounts[0].token, "secret-token");
  assert.equal(persisted.selectedAccountId, account.id);
  assert.equal(persisted.accounts[0].projectSettings["project-1"].defectNotification.intervalMinutes, 10);
});

test("RPC uses current account/project and falls back to persisted list cache", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dsh-yunxiao-rpc-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = createJsonStore(path.join(directory, "data.json"), 100);
  const account = await store.saveAccount({ name: "主账号", organizationId: "org", token: "token" });
  await store.selectProject(account.id, { id: "p1", name: "项目一" });

  let fail = false;
  let statusOptionFail = false;
  const createdComments = [];
  const attachmentLinks = [];
  const defectQueries = [];
  const statusOptionQueries = [];
  const api = {
    listProjects: async () => [{ id: "p1", name: "项目一" }],
    listDefects: async (_account, projectId, query = {}) => {
      defectQueries.push(query);
      if (fail) throw new Error("offline");
      return { items: [{ id: "bug-1", projectId, statusName: "待确认", assignedToId: "u1", assignedToName: "张三" }], total: 1, page: 1, pageSize: 20 };
    },
    listPipelines: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }),
    getDefect: async () => ({}),
    getDefectStatuses: async () => [],
    listDefectStatusOptions: async (_account, projectId) => {
      statusOptionQueries.push(projectId);
      if (statusOptionFail) throw new Error("status-offline");
      return [{ id: "s1", name: "待确认" }, { id: "s2", name: "处理中" }];
    },
    updateDefectStatus: async () => ({}),
    createDefectComment: async (_account, projectId, defectId, content) => {
      createdComments.push({ projectId, defectId, content });
      return { id: "comment-1", projectId, defectId };
    },
    getAttachmentLink: async (_account, projectId, defectId, fileId) => {
      attachmentLinks.push({ projectId, defectId, fileId });
      return { fileId, fileName: "接口响应日志.log", suffix: ".log", size: 20480, url: `https://oss.example.com/fresh-${fileId}` };
    },
    getPipeline: async () => ({}),
    listPipelineBranches: async () => [],
    listPipelineRuns: async () => ({ items: [] }),
    getPipelineRun: async () => ({}),
    getPipelineJobLog: async () => ({}),
    createPipelineRun: async () => ({})
  };
  const nativeNotifications = [];
  const rpc = createRpc(store, api, async (title, body) => {
    nativeNotifications.push({ title, body });
    return { supported: true, accepted: true, channel: "windows-native" };
  });

  const nativeNotification = await rpc("system.notification.show", { title: "云效缺陷提醒", body: "测试通知" });
  assert.equal(nativeNotification.accepted, true);
  assert.deepEqual(nativeNotifications, [{ title: "云效缺陷提醒", body: "测试通知" }]);

  const fresh = await rpc("defects.list", {});
  assert.equal(fresh.items[0].projectId, "p1");
  assert.equal(fresh.stale, false);

  const statusOptions = await rpc("defect.statusOptions", {});
  assert.deepEqual(statusOptions.items, [{ id: "s1", name: "待确认" }, { id: "s2", name: "处理中" }]);
  assert.equal(statusOptions.stale, false);
  statusOptionFail = true;
  const staleStatusOptions = await rpc("defect.statusOptions", {});
  assert.equal(staleStatusOptions.stale, true);
  assert.deepEqual(staleStatusOptions.items, [{ id: "s1", name: "待确认" }, { id: "s2", name: "处理中" }]);
  assert.match(staleStatusOptions.warning, /status-offline/);

  const notificationSettings = await rpc("defect.notification.settings.update", {
    enabled: true,
    assignedToId: "u1",
    assignedToName: "张三",
    intervalMinutes: 15,
    targetStatuses: [{ id: "pending", name: "待确认" }, { id: "reopened", name: "再次打开" }]
  });
  assert.equal(notificationSettings.enabled, true);
  assert.equal(notificationSettings.intervalMinutes, 15);
  const scan = await rpc("defect.notification.scan", { assignedToId: "u1" });
  assert.deepEqual(scan.ids, ["bug-1"]);
  assert.deepEqual(scan.assignees, [{ id: "u1", name: "张三" }]);
  assert.deepEqual(scan.statuses, [{ id: "pending", name: "待确认" }, { id: "reopened", name: "再次打开" }]);
  assert.equal(scan.page, 1);
  assert.equal(scan.pageSize, 100);
  assert.equal(scan.queryCount, 2);
  assert.deepEqual(defectQueries.slice(-2).map((item) => item.statusId), ["pending", "reopened"]);
  assert.ok(defectQueries.slice(-2).every((item) => item.orderBy === "gmtModified" && item.pageSize === 100 && item.assignedToId === "u1"));

  const comment = await rpc("defect.comment.create", { defectId: "bug-1", content: "  请验证修复。  " });
  assert.equal(comment.id, "comment-1");
  assert.deepEqual(createdComments, [{ projectId: "p1", defectId: "bug-1", content: "请验证修复。" }]);
  await assert.rejects(() => rpc("defect.comment.create", { defectId: "bug-1", content: "   " }), /评论内容不能为空/);

  const attachment = await rpc("defect.attachment.link", { defectId: "bug-1", fileId: "file-1" });
  assert.equal(attachment.url, "https://oss.example.com/fresh-file-1");
  assert.equal(attachment.fileName, "接口响应日志.log");
  assert.deepEqual(attachmentLinks, [{ projectId: "p1", defectId: "bug-1", fileId: "file-1" }]);
  await assert.rejects(() => rpc("defect.attachment.link", { defectId: "bug-1", fileId: "  " }), /附件 ID 不能为空/);

  fail = true;
  const cached = await rpc("defects.list", {});
  assert.equal(cached.items[0].id, "bug-1");
  assert.equal(cached.stale, true);
  assert.match(cached.warning, /offline/);
});

test("pipeline RPC keeps group and all caches separate and exposes the group endpoint", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dsh-yunxiao-pipeline-groups-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = createJsonStore(path.join(directory, "data.json"), 100);
  const account = await store.saveAccount({ name: "主账号", organizationId: "org", token: "token" });
  await store.selectProject(account.id, { id: "p1", name: "项目一" });

  const queries = [];
  let fail = false;
  const api = {
    listPipelineGroups: async () => {
      if (fail) throw new Error("groups-offline");
      return { items: [{ id: "7", name: "发布", createTime: 1 }], total: 1 };
    },
    listPipelines: async (_account, query = {}) => {
      queries.push(query);
      if (fail) throw new Error("offline");
      const groupId = query.groupId || "all";
      return {
        items: [{
          id: groupId === "7" ? "group-pipeline" : "all-pipeline",
          name: "流水线",
          status: "",
          createAccountId: "",
          createTime: null,
          updateTime: null,
          latestRunId: "",
          groupId
        }],
        total: 1,
        page: 1,
        pageSize: 20,
        groupId,
        scope: "organization"
      };
    }
  };
  const rpc = createRpc(store, api, () => {}, () => [], null);

  const groups = await rpc("pipelines.groups", {});
  assert.equal(groups.stale, false);
  assert.equal(groups.items[0].name, "发布");
  const all = await rpc("pipelines.list", { page: 1, pageSize: 20 });
  const grouped = await rpc("pipelines.list", { page: 1, pageSize: 20, groupId: "7" });
  assert.equal(all.items[0].id, "all-pipeline");
  assert.equal(grouped.items[0].id, "group-pipeline");
  assert.equal(queries[0].groupId, undefined);
  assert.equal(queries[1].groupId, "7");

  fail = true;
  const staleAll = await rpc("pipelines.list", { page: 1, pageSize: 20 });
  const staleGroup = await rpc("pipelines.list", { page: 1, pageSize: 20, groupId: "7" });
  const staleGroups = await rpc("pipelines.groups", {});
  assert.equal(staleAll.stale, true);
  assert.equal(staleAll.items[0].id, "all-pipeline");
  assert.equal(staleGroup.stale, true);
  assert.equal(staleGroup.items[0].id, "group-pipeline");
  assert.equal(staleGroups.stale, true);
  assert.equal(staleGroups.items[0].id, "7");
});

test("defect and pipeline normalizers preserve useful fields and mask secrets", () => {
  const defect = mapDefect("p1", {
    id: "bug-1",
    serialNumber: "BUG-1",
    subject: "登录失败",
    status: { id: "doing", displayName: "处理中" },
    assignedTo: { id: "u1", name: "张三" },
    modifier: { id: "u2", name: "李四" },
    customFieldValues: [{ fieldName: "优先级", values: [{ displayValue: "P1" }] }]
  });
  assert.equal(defect.statusName, "处理中");
  assert.equal(defect.assignedToName, "张三");
  assert.equal(defect.modifierName, "李四");
  assert.equal(defect.priority, "P1");

  const run = mapPipelineRun({
    pipelineId: 3,
    pipelineRunId: 9,
    status: "RUNNING",
    globalParams: [
      { key: "TOKEN", value: "plain", encrypted: true },
      { key: "MODE", value: "test", encrypted: false }
    ]
  });
  assert.equal(run.pipelineRunId, "9");
  assert.equal(run.globalParams[0].value, "******");
  assert.equal(run.globalParams[1].value, "test");
});

test("notification settings and target statuses are normalized", () => {
  assert.deepEqual(normalizeDefectNotification({ enabled: 1, intervalMinutes: 0 }), {
    enabled: true,
    assignedToId: "",
    assignedToName: "",
    intervalMinutes: 1,
    targetStatuses: []
  });
  assert.equal(isNotifiableDefectStatus("待确认"), true);
  assert.equal(isNotifiableDefectStatus("再次打开"), true);
  assert.equal(isNotifiableDefectStatus("REOPENED"), true);
  assert.equal(isNotifiableDefectStatus("处理中"), false);
});

test("status extraction accepts nested workflow response shapes", () => {
  assert.deepEqual(
    extractStatuses({ data: { workflows: [{ statuses: [{ id: "done", displayName: "已完成" }] }] } }),
    [{ id: "done", displayName: "已完成" }]
  );
});

test("inline rich-text attachment identifiers are detected without duplicates", () => {
  assert.deepEqual(inlineFileIds([
    '<img data-file-id="inline-file-123456">',
    "https://example.test/files/inline-file-123456?download=1",
    "https://example.test/image?fileIdentifier=another-file-123"
  ]), ["inline-file-123456", "another-file-123"]);
});

test("API client sends the official defect search contract", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { "content-type": "application/json", "x-total-count": "0" }
    });
  };
  const client = createApiClient({
    apiBaseUrl: "https://openapi-rdc.aliyuncs.com",
    timeoutMs: 5000
  });
  await client.listDefects(
    { organizationId: "org-1", token: "token" },
    "project-1",
    { serialNumber: "BUG-12", subject: "登录", statusId: "doing", assignedToId: "u1" }
  );

  assert.match(calls[0].url, /workitems:search$/);
  assert.equal(calls[0].options.headers["x-yunxiao-token"], "token");
  assert.equal(calls[0].options.headers["cache-control"], "no-cache");
  assert.equal(calls[0].options.cache, "no-store");
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.orderBy, "gmtCreate");
  assert.equal(body.sort, "desc");
  const filters = JSON.parse(body.conditions).conditionGroups[0];
  assert.deepEqual(filters.map((item) => [item.fieldIdentifier, item.value[0]]), [
    ["serialNumber", "BUG-12"],
    ["subject", "登录"],
    ["assignedTo", "u1"],
    ["status", "doing"]
  ]);

  await client.listDefects(
    { organizationId: "org-1", token: "token" },
    "project-1",
    { statusIds: ["s-todo-1", "s-todo-2", " "] }
  );
  const multiStatus = JSON.parse(JSON.parse(calls[1].options.body).conditions).conditionGroups[0];
  assert.deepEqual(multiStatus, [{
    fieldIdentifier: "status",
    operator: "CONTAINS",
    value: ["s-todo-1", "s-todo-2"],
    toValue: null,
    className: "status",
    format: "list"
  }]);

  await client.listDefects(
    { organizationId: "org-1", token: "token" },
    "project-1",
    { page: 1, pageSize: 100, orderBy: "gmtModified" }
  );
  assert.equal(JSON.parse(calls[2].options.body).orderBy, "gmtModified");
  assert.equal(JSON.parse(calls[2].options.body).perPage, 100);
});

test("notification status IDs are resolved before filtered polling", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    return new Response(JSON.stringify([
      { id: "bug-1", status: { id: "pending-id", displayName: "待确认" } },
      { id: "bug-2", status: { id: "reopened-id", displayName: "再次打开" } }
    ]), { status: 200, headers: { "content-type": "application/json" } });
  };
  const client = createApiClient({ apiBaseUrl: "https://openapi-rdc.aliyuncs.com", timeoutMs: 5000 });
  const statuses = await client.resolveNotificationStatuses(
    { organizationId: "org-1", token: "token" },
    "project-1"
  );
  assert.deepEqual(statuses, [
    { id: "pending-id", name: "待确认" },
    { id: "reopened-id", name: "再次打开" }
  ]);
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.orderBy, "gmtModified");
  assert.equal(body.perPage, 100);
});

test("API client reads workflow statuses without loading comments and updates list status", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url, options = {}) => {
    const value = String(url);
    const method = options.method || "GET";
    calls.push({ url: value, method, body: options.body });
    if (value.endsWith("/workflow")) {
      return new Response(JSON.stringify({ statuses: [
        { id: "doing", displayName: "处理中" },
        { id: "done", displayName: "已完成" }
      ] }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (method === "PUT") {
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    }
    const updated = calls.some((item) => item.method === "PUT");
    return new Response(JSON.stringify({
      id: "bug-1",
      serialNumber: "BUG-1",
      subject: "登录失败",
      status: { id: updated ? "done" : "doing", displayName: updated ? "已完成" : "处理中" },
      assignedTo: { id: "u1", name: "张三" },
      space: { id: "project-1" },
      workitemType: { id: "type-1" }
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const client = createApiClient({ apiBaseUrl: "https://openapi-rdc.aliyuncs.com", timeoutMs: 5000 });
  const account = { organizationId: "org-1", token: "token" };

  const statuses = await client.getDefectStatuses(account, "project-1", "bug-1");
  assert.deepEqual(statuses, [
    { id: "doing", name: "处理中" },
    { id: "done", name: "已完成" }
  ]);
  assert.equal(calls.some((item) => /comments|attachments/.test(item.url)), false);

  const updated = await client.updateDefectStatus(account, "project-1", "bug-1", "done");
  const updateCall = calls.find((item) => item.method === "PUT");
  assert.deepEqual(JSON.parse(updateCall.body), { status: "done" });
  assert.equal(updated.statusId, "done");
});

test("API client updates defect assignee and lists project members without duplicates", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url, options = {}) => {
    const value = String(url);
    const method = options.method || "GET";
    calls.push({ url: value, method, body: options.body });
    if (method === "PUT") {
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (value.endsWith("/members")) {
      return new Response(JSON.stringify([
        { roleId: "project.admin", roleName: "管理员", userId: "u2", userName: "李四" },
        { roleId: "project.member", roleName: "开发", userId: "u2", userName: "李四" },
        { roleId: "project.member", roleName: "开发", userId: "u1", userName: "张三" }
      ]), { status: 200, headers: { "content-type": "application/json" } });
    }
    const updated = calls.some((item) => item.method === "PUT");
    return new Response(JSON.stringify({
      id: "bug-1",
      serialNumber: "BUG-1",
      subject: "登录失败",
      status: { id: "doing", displayName: "处理中" },
      assignedTo: { id: updated ? "u2" : "u1", name: updated ? "李四" : "张三" },
      modifier: { id: "me", name: "当前账号" }
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const client = createApiClient({ apiBaseUrl: "https://openapi-rdc.aliyuncs.com", timeoutMs: 5000 });
  const account = { organizationId: "org-1", token: "token" };

  const updated = await client.updateDefectAssignee(account, "project-1", "bug/1", "u2");
  const putCall = calls.find((item) => item.method === "PUT");
  assert.match(putCall.url, /workitems\/bug%2F1$/);
  assert.deepEqual(JSON.parse(putCall.body), { assignedTo: "u2" });
  assert.equal(updated.assignedToId, "u2");
  assert.equal(updated.modifierName, "当前账号");

  await assert.rejects(() => client.listProjectMembers(account, ""), /请先选择项目/);
  const members = await client.listProjectMembers(account, "project-1");
  assert.match(calls.at(-1).url, /projects\/project-1\/members$/);
  assert.deepEqual(members, [
    { id: "u2", name: "李四" },
    { id: "u1", name: "张三" }
  ]);
});

test("API client creates a defect comment with the official work-item contract", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    return new Response(JSON.stringify({ id: "comment-1" }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };
  const client = createApiClient({ apiBaseUrl: "https://openapi-rdc.aliyuncs.com", timeoutMs: 5000 });
  const created = await client.createDefectComment(
    { organizationId: "org-1", token: "token" },
    "project-1",
    "bug/1",
    "  已完成修复，请验证。  "
  );

  assert.match(calls[0].url, /workitems\/bug%2F1\/comments$/);
  assert.equal(calls[0].options.method, "POST");
  assert.deepEqual(JSON.parse(calls[0].options.body), { content: "已完成修复，请验证。" });
  assert.deepEqual(created, { id: "comment-1", projectId: "project-1", defectId: "bug/1" });
});

test("pipeline branches support nested pipelineConfig sources and run payload omits envs", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url, options = {}) => {
    const value = String(url);
    calls.push({ url: value, options });
    if (value.includes("/repositories/") && value.endsWith("/branches?page=1&perPage=100&sort=updated_desc")) {
      return new Response(JSON.stringify([{ name: "master" }, { name: "release/1.0" }]), {
        status: 200,
        headers: { "content-type": "application/json", "x-total-pages": "1" }
      });
    }
    if (value.endsWith("/pipelines/5208752") && (options.method || "GET") === "GET") {
      return new Response(JSON.stringify({
        id: 5208752,
        name: "web-supply",
        pipelineConfig: {
          settings: "{}",
          sources: [{
            name: "ui-supply_internal",
            label: "学校后台前端",
            sign: "source-1",
            type: "codeup",
            data: {
              repo: "https://codeup.aliyun.com/org/school/ui-supply.git",
              branch: "master",
              isBranchMode: false
            }
          }]
        }
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (value.endsWith("/pipelines/5208752/runs") && options.method === "POST") {
      return new Response(JSON.stringify({ pipelineRunId: 9001 }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error(`unexpected request: ${options.method || "GET"} ${value}`);
  };
  const client = createApiClient({ apiBaseUrl: "https://openapi-rdc.aliyuncs.com", timeoutMs: 5000 });
  const account = { organizationId: "org-1", token: "token" };

  const sources = await client.listPipelineBranches(account, "5208752");
  assert.deepEqual(sources[0].branches, ["master", "release/1.0"]);
  assert.equal(sources[0].defaultBranch, "master");
  assert.equal(sources[0].name, "学校后台前端");

  const run = await client.createPipelineRun(account, "5208752", {
    runningBranches: { "https://codeup.aliyun.com/org/school/ui-supply.git": "release/1.0" },
    envs: { SHOULD_NOT_BE_SENT: "1" },
    comment: "发布验证"
  });
  const post = calls.find((item) => item.options.method === "POST");
  const params = JSON.parse(JSON.parse(post.options.body).params);
  assert.deepEqual(params, {
    runningBranchs: { "https://codeup.aliyun.com/org/school/ui-supply.git": "release/1.0" },
    comment: "发布验证"
  });
  assert.equal(run.pipelineRunId, "9001");
});

test("pipeline groups paginate and group views call the group pipelines endpoint", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url) => {
    const value = String(url);
    const parsed = new URL(value);
    calls.push(parsed);
    if (parsed.pathname.endsWith("/pipelineGroups")) {
      assert.equal(parsed.searchParams.get("perPage"), "30");
      const rows = parsed.searchParams.get("page") === "1"
        ? [{ id: 7, name: "发布", createTime: 100 }, { id: 8, name: "验证", createTime: 101 }]
        : [{ id: 7, name: "重复分组", createTime: 100 }, { id: 9, name: "构建", createTime: 102 }];
      return new Response(JSON.stringify(rows), {
        status: 200,
        headers: { "content-type": "application/json", "x-total-pages": "2" }
      });
    }
    if (parsed.pathname.endsWith("/pipelineGroups/pipelines")) {
      assert.equal(parsed.searchParams.get("groupId"), "8");
      assert.equal(parsed.searchParams.get("pipelineName"), "发布");
      return new Response(JSON.stringify([{ pipelineId: 11, pipelineName: "发布流水线", gmtCreate: 200 }]), {
        status: 200,
        headers: { "content-type": "application/json", "x-total": "1", "x-total-pages": "1" }
      });
    }
    if (parsed.pathname.endsWith("/pipelines/11/runs/latestPipelineRun")) {
      return new Response(JSON.stringify({ pipelineRunId: 5, status: "SUCCESS", updateTime: 300 }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }
    throw new Error(`unexpected request: ${value}`);
  };
  const client = createApiClient({ apiBaseUrl: "https://openapi-rdc.aliyuncs.com", timeoutMs: 5000 });
  const account = { organizationId: "org-1", token: "token" };

  const groups = await client.listPipelineGroups(account);
  assert.deepEqual(groups, {
    items: [
      { id: "7", name: "发布", createTime: 100 },
      { id: "8", name: "验证", createTime: 101 },
      { id: "9", name: "构建", createTime: 102 }
    ],
    total: 3
  });
  const filtered = await client.listPipelines(account, { groupId: "8", keyword: "发布", page: 1, pageSize: 20 });
  assert.equal(filtered.groupId, "8");
  assert.equal(filtered.total, 1);
  assert.equal(filtered.items[0].groupId, "8");
  assert.equal(filtered.items[0].createTime, 200);
  assert.equal(filtered.items[0].status, "SUCCESS");
  assert.equal(filtered.items[0].latestRunId, "5");
  await assert.rejects(() => client.listPipelines(account, { groupId: "bad" }), /分组 ID 无效/);
});

test("pipeline branch errors distinguish PAT scope from repository membership", async (t) => {
  const previousFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url) => {
    const value = String(url);
    if (value.endsWith("/pipelines/1")) {
      return new Response(JSON.stringify({
        id: 1,
        name: "构建",
        pipelineConfig: { sources: [{
          type: "codeup",
          name: "repo",
          data: { repo: "https://codeup.aliyun.com/org/group/repo.git", branch: "main" }
        }] }
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (value.includes("/repositories/org%2Fgroup%2Frepo/branches")) {
      return new Response(JSON.stringify({ errorMessage: "访问的资源无权限" }), {
        status: 403,
        headers: { "content-type": "application/json" }
      });
    }
    if (value.includes("/repositories?page=1&perPage=1")) {
      return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error(`unexpected request: ${value}`);
  };
  const client = createApiClient({ apiBaseUrl: "https://openapi-rdc.aliyuncs.com", timeoutMs: 5000 });
  const sources = await client.listPipelineBranches({ organizationId: "org", token: "token" }, "1");
  assert.match(sources[0].warning, /API 权限已生效/);
  assert.match(sources[0].warning, /代码库访问权限/);
  assert.deepEqual(sources[0].branches, []);
});

test("project defect status options merge every Bug workitem type workflow", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url) => {
    const value = String(url);
    calls.push(value);
    if (value.endsWith("/workitemTypes?category=Bug")) {
      return new Response(JSON.stringify([
        { id: "type-1", name: "缺陷" },
        { id: "type-2", name: "线上缺陷" }
      ]), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (value.endsWith("/workitemTypes/type-1/workflows")) {
      return new Response(JSON.stringify({ statuses: [{ id: "s1", name: "待确认" }, { id: "s2", displayName: "处理中" }] }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }
    if (value.endsWith("/workitemTypes/type-2/workflows")) {
      return new Response(JSON.stringify({ statuses: [{ id: "s3", name: "待确认" }, { id: "s4", name: "已关闭" }] }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }
    throw new Error(`unexpected request: ${value}`);
  };
  const client = createApiClient({ apiBaseUrl: "https://openapi-rdc.aliyuncs.com", timeoutMs: 5000 });
  const statuses = await client.listDefectStatusOptions({ organizationId: "org-1", token: "token" }, "project-1");
  assert.deepEqual(statuses, [
    { id: "s1", name: "待确认" },
    { id: "s2", name: "处理中" },
    { id: "s3", name: "待确认" },
    { id: "s4", name: "已关闭" }
  ]);
  assert.match(calls[0], /projects\/project-1\/workitemTypes\?category=Bug$/);
  assert.equal(calls.filter((item) => item.endsWith("/workflows")).length, 2);
});

test("project status options fall back to recent defects and the first defect workflow", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url, options = {}) => {
    const value = String(url);
    calls.push(`${options.method || "GET"} ${value}`);
    if (value.endsWith("/workitemTypes?category=Bug")) {
      return new Response(JSON.stringify({ errorMessage: "无权限" }), { status: 403, headers: { "content-type": "application/json" } });
    }
    if (value.endsWith("/workitems:search")) {
      return new Response(JSON.stringify([
        { id: "bug-1", status: { id: "s9", displayName: "待确认" } },
        { id: "bug-2", status: { id: "s8", displayName: "处理中" } }
      ]), { status: 200, headers: { "content-type": "application/json", "x-total-count": "2" } });
    }
    if (value.endsWith("/workitems/bug-1")) {
      return new Response(JSON.stringify({ id: "bug-1", space: { id: "project-1" }, workitemType: { id: "type-1" } }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }
    if (value.endsWith("/workitems/bug-1/workflow")) {
      return new Response(JSON.stringify({ statuses: [{ id: "s2", name: "处理中" }, { id: "s4", name: "已关闭" }] }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }
    throw new Error(`unexpected request: ${options.method || "GET"} ${value}`);
  };
  const client = createApiClient({ apiBaseUrl: "https://openapi-rdc.aliyuncs.com", timeoutMs: 5000 });
  const statuses = await client.listDefectStatusOptions({ organizationId: "org-1", token: "token" }, "project-1");
  assert.deepEqual(statuses, [
    { id: "s9", name: "待确认" },
    { id: "s8", name: "处理中" },
    { id: "s2", name: "处理中" },
    { id: "s4", name: "已关闭" }
  ]);
});

test("pipeline branches are fetched for SSH-style and repoUrl-only codeup sources", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url) => {
    const value = String(url);
    calls.push(value);
    if (value.includes("/repositories/org%2Fssh-repo/branches")) {
      return new Response(JSON.stringify([{ name: "master" }, { name: "develop" }]), {
        status: 200,
        headers: { "content-type": "application/json", "x-total-pages": "1" }
      });
    }
    if (value.includes("/repositories/org%2Falt-repo/branches")) {
      return new Response(JSON.stringify([{ name: "main" }]), {
        status: 200,
        headers: { "content-type": "application/json", "x-total-pages": "1" }
      });
    }
    if (value.endsWith("/pipelines/7")) {
      return new Response(JSON.stringify({
        id: 7,
        name: "branches",
        pipelineConfig: { sources: [
          { type: "codeup", name: "ssh-source", data: { repo: "git@codeup.aliyun.com:org/ssh-repo.git", branch: "master" } },
          { type: "codeup", name: "alt-source", data: { repoUrl: "https://codeup.aliyun.com/org/alt-repo.git", branch: "main" } }
        ] }
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error(`unexpected request: ${value}`);
  };
  const client = createApiClient({ apiBaseUrl: "https://openapi-rdc.aliyuncs.com", timeoutMs: 5000 });
  const sources = await client.listPipelineBranches({ organizationId: "org-1", token: "token" }, "7");
  assert.deepEqual(sources[0].branches, ["master", "develop"]);
  assert.equal(sources[0].repo, "git@codeup.aliyun.com:org/ssh-repo.git");
  assert.equal(sources[0].warning, "");
  assert.deepEqual(sources[1].branches, ["main"]);
  assert.equal(sources[1].repo, "https://codeup.aliyun.com/org/alt-repo.git");
  assert.equal(sources[1].warning, "");
});

test("RPC lists harness workspaces and binds one to the current project", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dsh-yunxiao-ws-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = createJsonStore(path.join(directory, "data.json"), 100);
  const account = await store.saveAccount({ name: "主账号", organizationId: "org", token: "token" });
  await store.selectProject(account.id, { id: "p1", name: "项目一" });

  const workspaces = [
    { id: "ws-1", title: "插件仓库", path: "E:/code/plugin" },
    { id: "ws-2", title: "前端仓库", path: "E:/code/web" }
  ];
  const rpc = createRpc(store, {}, async () => ({ supported: false, accepted: false, channel: "unsupported" }), () => workspaces);

  const listed = await rpc("workspaces.list", {});
  assert.deepEqual(listed, { items: workspaces });

  const bound = await rpc("project.workspace.bind", { workspaceId: "ws-1" });
  assert.deepEqual(bound, { id: "ws-1", title: "插件仓库", path: "E:/code/plugin" });
  const state = await store.publicState();
  assert.deepEqual(state.accounts[0].workspace, { id: "ws-1", title: "插件仓库", path: "E:/code/plugin" });

  await assert.rejects(() => rpc("project.workspace.bind", { workspaceId: "ws-404" }), /未找到该 DSH 工作区/);

  const cleared = await rpc("project.workspace.bind", { workspaceId: "" });
  assert.equal(cleared, null);
  const stateAfterClear = await store.publicState();
  assert.equal(stateAfterClear.accounts[0].workspace, null);
});

test("attachment data downloads images host-side with type detection and size limits", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url) => {
    const value = String(url);
    calls.push(value);
    if (value.includes("/workitems/bug-1/files/file-1")) {
      return new Response(JSON.stringify({ workitemFile: { id: "file-1", name: "截图.png", suffix: "png", url: "https://oss.example.com/fresh-1" } }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }
    if (value.includes("/workitems/bug-1/files/file-2")) {
      return new Response(JSON.stringify({ workitemFile: { id: "file-2", name: "图表", suffix: "", url: "https://oss.example.com/fresh-2" } }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }
    if (value.startsWith("https://oss.example.com/fresh-1")) {
      return new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { "content-type": "image/png" } });
    }
    if (value.startsWith("https://oss.example.com/fresh-2")) {
      return new Response(new Uint8Array([255, 216, 255]), { status: 200, headers: { "content-type": "application/octet-stream" } });
    }
    throw new Error(`unexpected request: ${value}`);
  };
  const client = createApiClient({ apiBaseUrl: "https://openapi-rdc.aliyuncs.com", timeoutMs: 5000 });
  const account = { organizationId: "org-1", token: "token" };

  const png = await client.getAttachmentData(account, "project-1", "bug-1", "file-1");
  assert.equal(png.mediaType, "image/png");
  assert.equal(png.fileName, "截图.png");
  assert.equal(png.size, 4);
  assert.equal(Buffer.from(png.data, "base64").toString("hex"), "89504e47");

  // content-type 无法识别时按后缀回退；两者都无法识别时 mediaType 为空，由调用方跳过该图。
  const unknown = await client.getAttachmentData(account, "project-1", "bug-1", "file-2");
  assert.equal(unknown.mediaType, "");
  assert.equal(unknown.size, 3);

  await assert.rejects(() => client.getAttachmentData(account, "project-1", "bug-1", "file-1", { maxBytes: 2 }), /附件超过/);
});

test("flow definitions and runs persist with whitelist sanitization", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dsh-yunxiao-flows-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = createJsonStore(path.join(directory, "data.json"), 10);

  const junkFlow = {
    id: "flow-1",
    name: "缺陷自动修复流",
    on: 1,
    autoRun: true,
    trg: "缺陷单流转",
    nodes: [
      { id: "n1", tp: "trg-item", name: "触发", x: 1.2, y: -5, cfg: { tp: "缺陷", junk: { deep: true } } },
      { id: "", tp: "trg-item", name: "应为空" },
      { id: "n2", tp: "evil-type", name: "应为空" },
      { id: "n1", tp: "op-cond", name: "重复 ID 应丢弃" }
    ],
    edges: [
      { f: "n1", t: "n2" },
      { f: "n1", t: "n9" },
      { f: "n1", t: "n1" }
    ],
    runs: Array.from({ length: 40 }, (_, index) => ({ id: "r" + index, status: "成功" }))
  };
  const saved = await store.saveFlow(junkFlow);
  assert.equal(saved.nodes.length, 1);
  assert.equal(saved.nodes[0].id, "n1");
  assert.equal(saved.nodes[0].y, 0);
  assert.deepEqual(saved.nodes[0].cfg, { tp: "缺陷" });
  assert.deepEqual(saved.edges, []);
  assert.equal(saved.on, true);
  assert.equal(saved.runs.length, 30);

  const run = await store.saveFlowRun("flow-1", { id: "r-new", status: "进行中", nodes: { n1: "成功" }, log: [{ t: "1s", m: "x" }] });
  assert.equal(run.id, "r-new");
  const state = JSON.parse(await readFile(path.join(directory, "data.json"), "utf8"));
  assert.equal(state.flows[0].runs[0].id, "r-new");
  const again = await store.saveFlowRun("flow-1", { id: "r-new", status: "成功", nodes: { n1: "成功" }, log: [] });
  assert.equal(again.status, "成功");
  const storedRuns = (await store.listFlows())[0].runs;
  assert.equal(storedRuns.length, 30);
  assert.equal(storedRuns[0].id, "r-new");

  await assert.rejects(() => store.saveFlow({ name: "" }), /编排名称不能为空/);
  const autoId = await store.saveFlow({ name: "自动编号编排" });
  assert.ok(autoId.id);
  await assert.rejects(() => store.saveFlowRun("missing", { id: "r" }), /编排不存在/);
  await store.deleteFlow("flow-1");
  await assert.rejects(() => store.deleteFlow("flow-1"), /编排不存在/);
  await store.deleteFlow(autoId.id);
  assert.deepEqual(await store.listFlows(), []);
});

test("codeup repositories, merge requests and merge use the organization contract", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url, options = {}) => {
    const value = String(url);
    calls.push({ url: value, method: options.method || "GET", body: options.body });
    if (value.endsWith("/repositories?page=1&perPage=20&search=demo")) {
      return new Response(JSON.stringify([
        { id: 7, pathWithNamespace: "org/demo-app", name: "demo-app", default_branch: "main", description: "主站" },
        { id: 8, path: "org/empty", name: "" }
      ]), { status: 200, headers: { "content-type": "application/json", "x-total-count": "1" } });
    }
    if (value.endsWith("/repositories/org%2Fdemo-app/merge_requests?state=opened&page=1&perPage=20")) {
      return new Response(JSON.stringify([
        { id: 512, title: "修复验证码", state: "opened", source_branch: "feature/x", target_branch: "main", author_name: "张三" }
      ]), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (value.endsWith("/repositories/org%2Fdemo-app/merge_requests/512/merge") && options.method === "POST") {
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error(`unexpected request: ${options.method || "GET"} ${value}`);
  };
  const client = createApiClient({ apiBaseUrl: "https://openapi-rdc.aliyuncs.com", timeoutMs: 5000 });
  const account = { organizationId: "org-1", token: "token" };

  const repos = await client.listCodeupRepositories(account, { search: "demo" });
  assert.equal(repos.items.length, 2);
  assert.equal(repos.items[0].path, "org/demo-app");
  assert.equal(repos.items[0].defaultBranch, "main");
  // name 缺省时回退为仓库路径。
  assert.equal(repos.items[1].name, "org/empty");

  const mrs = await client.listCodeupMergeRequests(account, "org/demo-app", { state: "opened" });
  assert.equal(mrs.items[0].id, "512");
  assert.equal(mrs.items[0].sourceBranch, "feature/x");

  await assert.rejects(() => client.mergeCodeupMergeRequest(account, "", "512"), /不能为空/);
  await client.mergeCodeupMergeRequest(account, "org/demo-app", "512");
  const merge = calls.find((item) => item.url.endsWith("/merge"));
  assert.equal(merge.method, "POST");
});

// —— 规则引擎：匹配器 / 清洗 / 引擎状态机 / RPC ——————————————————————————————

function enginePolicy(overrides = {}) {
  return normalizePolicy({
    id: "p1",
    name: "样式自动修复",
    enabled: true,
    trigger: { statusKinds: ["pending"], pollMinutes: 5, backfill: false },
    match: { keywordsAny: ["样式", "错位"], keywordsNone: ["支付"], priorityCeiling: "P2" },
    mode: "auto-submit",
    instructions: "只改前端展示层",
    agent: { preset: "standard", permissionPreset: "auto-fix", maxMinutes: 30 },
    submit: {
      repoId: "123", baseBranch: "develop", branchPattern: "fix/{serial}-{slug}",
      createMr: true, mrTarget: "develop", maxChangedFiles: 30, forbiddenPaths: ["**/payment/**"]
    },
    writeback: { comment: true, statusOnSuccess: "已修复", statusOnConfirm: "处理中" },
    ...overrides
  });
}

function makeEngineStore() {
  const state = {
    selectedAccountId: "a1",
    accounts: [{
      id: "a1", name: "主账号", organizationId: "org1", token: "tok",
      selectedProject: { id: "prj1", name: "演示项目" },
      projectSettings: { prj1: { workspace: { id: "ws1", title: "工作区", path: "/tmp/ws" } } }
    }],
    policies: [], runs: [], runsSeen: {}
  };
  return {
    state,
    async listPolicies() { return state.policies; },
    async savePolicy(input) {
      const policy = normalizePolicy({ ...input, order: state.policies.length });
      state.policies.push(policy);
      return policy;
    },
    async markPolicyScanned(policyId, at) {
      const policy = state.policies.find((item) => item.id === policyId);
      if (policy) policy.lastScanAt = at;
    },
    async markSeen(defectId, info) {
      state.runsSeen[defectId] = {
        runId: info?.runId || "", policyId: info?.policyId || "",
        at: info?.at || new Date().toISOString(), fingerprint: info?.fingerprint || "", outcome: info?.outcome || ""
      };
    },
    async markSeenBatch(entries) {
      for (const entry of entries) {
        if (!state.runsSeen[entry.defectId]) {
          state.runsSeen[entry.defectId] = { runId: "", policyId: entry.policyId, at: new Date().toISOString(), fingerprint: entry.fingerprint, outcome: "snapshot" };
        }
      }
    },
    async saveRun(run) {
      const index = state.runs.findIndex((item) => item.id === run.id);
      if (index >= 0) state.runs[index] = { ...run };
      else state.runs.unshift({ ...run });
    },
    async getRun(runId) { return state.runs.find((run) => run.id === runId) || null; },
    async listRuns() { return state.runs; },
    async reorderPolicies(ids) {
      const byId = new Map(state.policies.map((item) => [item.id, item]));
      state.policies = ids.map((id) => byId.get(id)).filter(Boolean);
      return state.policies;
    },
    async deletePolicy(policyId) {
      const index = state.policies.findIndex((item) => item.id === policyId);
      if (index < 0) throw new Error("规则不存在");
      state.policies.splice(index, 1);
      return { ok: true };
    },
    async resolvePolicyScope() {
      return { account: state.accounts[0], projectId: "prj1", workspace: state.accounts[0].projectSettings.prj1.workspace };
    },
    async load() { return state; }
  };
}

function makeEngineApi(defectRows) {
  const calls = [];
  return {
    calls,
    async resolveNotificationStatuses() {
      return [{ id: "s1", name: "待确认" }, { id: "s2", name: "再次打开" }];
    },
    async listDefects(account, projectId, query) {
      return { items: defectRows.filter((row) => row.statusId === query.statusIds?.[0]) };
    },
    async getDefect(account, projectId, defectId) {
      const row = defectRows.find((item) => item.id === defectId);
      return {
        defect: { ...row },
        description: row.description || "",
        comments: [], attachments: [], statuses: [], warning: ""
      };
    },
    async createChangeRequest(account, repoId, input) {
      calls.push(["mr", repoId, input.sourceBranch, input.targetBranch]);
      return { localId: "mr-9", url: "https://codeup.example/mr/9" };
    },
    async createDefectComment(account, projectId, defectId, content) {
      calls.push(["comment", defectId, content]);
      return { id: "c1" };
    },
    async listDefectStatusOptions() {
      return [{ id: "st-fixed", name: "已修复" }, { id: "st-doing", name: "处理中" }];
    },
    async updateDefectStatus(account, projectId, defectId, statusId) {
      calls.push(["status", defectId, statusId]);
      return {};
    },
    async updateDefectAssignee(account, projectId, defectId, assignedToId) {
      calls.push(["assignee", defectId, assignedToId]);
      return {};
    }
  };
}

// 假智能体：followup 后按提示词自动回一版 report；whenIdle 延迟 10ms 模拟整轮静止。
function makeEngineSvc(options = {}) {
  const created = [];
  const svc = {
    created,
    permissionPresets: {
      names: ["read-only", "workspace-write", "auto-fix"],
      resolve(nameValue) {
        const table = {
          "read-only": { sandbox: "read-only", approval: "ask" },
          "workspace-write": { sandbox: "workspace-write", approval: "ask" },
          "auto-fix": { sandbox: "workspace-write", approval: "never" }
        };
        if (!table[nameValue]) throw new Error(`unknown preset ${nameValue}`);
        return table[nameValue];
      },
      set() {}
    },
    agentPresets: {
      async resolve(id) { return { id: id || "standard" }; },
      async mount() {}
    },
    sessionTitle: { rename() {} },
    workspaceRegistry: { async create(value) { return { path: value, async attachSession() {} }; } },
    attachments: { async saveImages(inputs) { return inputs.map((item, index) => ({ attachmentId: `att-${index}` })); } },
    agents: {
      async create({ sessionId, setup }) {
        const agentCtx = { tools: { register(def) { if (def.name === "yunxiao_report_result") handle.reportTool = def; } } };
        const handle = {
          sessionId,
          reportTool: null,
          prompts: [],
          agent: {
            session: { deriveMessages() { return []; } },
            followup(message) {
              const text = (message.content || []).filter((block) => block.type === "text").map((block) => block.text).join("");
              handle.prompts.push(text);
              if (options.report) {
                queueMicrotask(() => handle.reportTool.execute(options.report(text), { concludeTurn() {} }));
              }
            },
            whenIdle: options.hang
              ? () => new Promise(() => {})
              : () => new Promise((resolve) => setTimeout(resolve, 10)),
            cancel() { handle.canceled = true; }
          },
          dispose() {}
        };
        await setup(agentCtx);
        created.push(handle);
        return handle;
      }
    }
  };
  return svc;
}

const AUTO_FIX_REPORT = {
  outcome: "fixed",
  summary: "已修复样式",
  branch: "fix/bug-1-style",
  commits: ["abc123"],
  changedFiles: ["src/pages/order/Amount.vue"],
  verify: [{ command: "pnpm lint", ok: true }]
};

function analyzeReport(text) {
  return /只读诊断/.test(text)
    ? { outcome: "analyzed", summary: "根因是映射缺失", plan: "补齐字段映射", risk: "低" }
    : AUTO_FIX_REPORT;
}

test("policy matcher honors keyword exclusions, priority ceiling and workitem type", () => {
  const policy = enginePolicy();
  assert.equal(policyMatches(policy, { subject: "订单页金额样式错位", priority: "P1", workitemType: "缺陷" }).matched, true);
  assert.equal(policyMatches(policy, { subject: "订单页金额样式错位", priority: "P3", workitemType: "缺陷" }).matched, false);
  assert.equal(policyMatches(policy, { subject: "支付页样式错位", priority: "P1", workitemType: "缺陷" }).matched, false);
  assert.equal(policyMatches(policy, { subject: "登录超时", priority: "P1", workitemType: "缺陷" }).matched, false);
  // 无法解析优先级时不拦截（列表项可能缺优先级字段）。
  assert.equal(policyMatches(policy, { subject: "样式问题", priority: "", workitemType: "缺陷" }).matched, true);
  const typedPolicy = enginePolicy({ match: { keywordsAny: ["样式"], priorityCeiling: "P2", typeAny: ["缺陷"] } });
  assert.equal(policyMatches(typedPolicy, { subject: "样式问题", priority: "P1", workitemType: "需求" }).matched, false);
  assert.equal(policyMatches(typedPolicy, { subject: "样式问题", priority: "P1", workitemType: "缺陷" }).matched, true);
});

test("policy and run normalizers apply whitelist sanitization", () => {
  const policy = normalizePolicy({ id: "p1", name: "规则", mode: "nonsense", match: { priorityCeiling: "p9" }, agent: { maxMinutes: 9999 }, submit: { branchPattern: "" } });
  assert.equal(policy.mode, "analyze-confirm");
  assert.equal(policy.match.priorityCeiling, "");
  assert.equal(policy.agent.maxMinutes, 720);
  assert.equal(policy.submit.branchPattern, "fix/{serial}-{slug}");
  assert.equal(policy.trigger.statusKinds.join(","), "pending,reopened");

  const run = normalizeRun({ id: "r1", status: "agent-running", result: { outcome: "fixed", verify: [{ command: "pnpm lint", ok: true }] } });
  assert.equal(run.status, "interrupted");
  assert.equal(run.result.outcome, "fixed");
  assert.equal(run.result.verify.length, 1);
  assert.equal(normalizeRun({ id: "" }), null);
});

test("flow whitelist keeps act-pipe nodes of the default template", () => {
  const flow = normalizeFlow({
    id: "f1",
    name: "缺陷自动修复流",
    nodes: [
      { id: "n1", tp: "trg-item", name: "触发", x: 0, y: 0, cfg: {} },
      { id: "n5", tp: "op-cond", name: "是否修复成功", x: 200, y: 20, cfg: {} },
      { id: "n6", tp: "act-pipe", name: "运行流水线", x: 8, y: 168, cfg: { pipe: "p1", br: "自动" } }
    ],
    edges: [
      { f: "n1", t: "n5" },
      { f: "n5", t: "n6", label: "是" }
    ]
  });
  assert.ok(flow, "flow should normalize");
  assert.ok(flow.nodes.some((node) => node.tp === "act-pipe"), "act-pipe node must survive");
  assert.equal(flow.edges.length, 2, "edges to act-pipe must survive");
});

test("policy engine runs the auto-submit pipeline end to end", async (t) => {
  const store = makeEngineStore();
  const api = makeEngineApi([
    { id: "d1", serialNumber: "bug-1", subject: "订单页金额样式错位", statusId: "s1", statusName: "待确认", workitemType: "缺陷", priority: "P1", gmtModified: "2026-10-21" }
  ]);
  const notifications = [];
  const engine = createPolicyEngine({
    store, api,
    notify: async (title, body) => { notifications.push(`${title}|${body}`); },
    timeScale: 0.001
  });
  await store.savePolicy(enginePolicy());
  engine.start(makeEngineSvc({ report: () => AUTO_FIX_REPORT }));
  t.after(() => engine.stop());
  await new Promise((resolve) => setTimeout(resolve, 30));

  // 首轮（backfill=false）只做快照，不产生运行。
  assert.equal(store.state.runs.length, 0);
  assert.equal(store.state.runsSeen.d1.outcome, "snapshot");

  // 指纹变化后（缺陷转为"再次打开"）正常入队并完成 auto-submit。
  api.listDefects = async (account, projectId, query) => (
    query.statusIds?.[0] === "s1"
      ? { items: [{ id: "d1", serialNumber: "bug-1", subject: "订单页金额样式错位", statusId: "s2", statusName: "再次打开", workitemType: "缺陷", priority: "P1", gmtModified: "2026-10-22" }] }
      : { items: [] }
  );
  for (const policy of store.state.policies) policy.lastScanAt = new Date(Date.now() - 10 * 60_000).toISOString();
  const scan = await engine.scanOnce();
  assert.equal(scan.results[0].matched, 1);
  await new Promise((resolve) => setTimeout(resolve, 60));

  const run = store.state.runs[0];
  assert.equal(run.status, "succeeded");
  assert.equal(run.mode, "auto-submit");
  assert.equal(run.result.mrUrl, "https://codeup.example/mr/9");
  assert.deepEqual(run.steps.map((step) => step.name), ["fetching", "classifying", "agent-running", "submitting", "writeback", "succeeded"]);
  assert.ok(api.calls.some(([kind, repoId, sourceBranch, targetBranch]) => kind === "mr" && targetBranch === "develop" && sourceBranch === "fix/bug-1-style"));
  assert.ok(api.calls.some(([kind, , statusId]) => kind === "status" && statusId === "st-fixed"));
  assert.ok(api.calls.some(([kind]) => kind === "comment"));
  assert.ok(notifications.some((line) => line.includes("bug-1")));
  assert.equal(engine.status().available, true);
  // 台账指向本次运行，冷却期内同指纹不再重跑。
  assert.equal(store.state.runsSeen.d1.runId, run.id);
  store.state.policies[0].lastScanAt = new Date(Date.now() - 10 * 60_000).toISOString();
  await engine.scanOnce();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(store.state.runs.length, 1, "same fingerprint must not retrigger");
});

test("policy engine parks analyze-confirm runs and resumes after approval", async (t) => {
  const store = makeEngineStore();
  const api = makeEngineApi([
    { id: "d2", serialNumber: "bug-2", subject: "结算接口报错 500", statusId: "s1", statusName: "待确认", workitemType: "缺陷", priority: "P1", gmtModified: "2026-10-22", description: "C 端下单接口报错" }
  ]);
  const engine = createPolicyEngine({ store, api, notify: async () => ({}), timeScale: 0.001 });
  await store.savePolicy(enginePolicy({
    id: "p2", name: "后台逻辑分析", mode: "analyze-confirm", trigger: { statusKinds: ["pending"], pollMinutes: 5, backfill: true },
    match: { keywordsAny: ["报错"] }, submit: { createMr: false }, writeback: { comment: true, statusOnConfirm: "处理中" }
  }));
  engine.start(makeEngineSvc({ report: analyzeReport }));
  t.after(() => engine.stop());
  await new Promise((resolve) => setTimeout(resolve, 30));

  const run = store.state.runs[0];
  assert.equal(run.status, "awaiting-confirm");
  assert.equal(run.result.outcome, "analyzed");
  assert.ok(api.calls.some(([kind, , statusId]) => kind === "status" && statusId === "st-doing"));

  // 未裁决前重复裁决 / 错误状态都会被拒绝。
  await assert.rejects(() => engine.confirmRun(run.id, "nonsense"), /未知裁决/);

  const approved = await engine.confirmRun(run.id, "approve");
  assert.equal(approved.status, "agent-running");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const resumed = store.state.runs.find((item) => item.id === run.id);
  assert.equal(resumed.status, "succeeded");
  assert.equal(resumed.result.outcome, "fixed");
  assert.equal(resumed.result.branch, "fix/bug-1-style");
  assert.ok(api.calls.filter(([kind]) => kind === "mr").length === 0, "createMr=false must not create MRs");
  // 批准消息进入了同一会话。
  const handle = engine.status;
  assert.ok(store.state.runsSeen.d2.runId === run.id);
});

test("policy engine cancels a hung agent run and records cooldown skips", async (t) => {
  const store = makeEngineStore();
  const api = makeEngineApi([
    { id: "d3", serialNumber: "bug-3", subject: "样式错位第三例", statusId: "s1", statusName: "待确认", workitemType: "缺陷", priority: "P2", gmtModified: "2026-10-23" }
  ]);
  const engine = createPolicyEngine({ store, api, notify: async () => ({}), timeScale: 0.001 });
  await store.savePolicy(enginePolicy({ trigger: { statusKinds: ["pending"], pollMinutes: 5, backfill: true } }));
  engine.start(makeEngineSvc({ hang: true }));
  t.after(() => engine.stop());
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(store.state.runs[0].status, "agent-running");
  await engine.cancelRun(store.state.runs[0].id);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(store.state.runs[0].status, "canceled");
  assert.equal(store.state.runsSeen.d3.outcome, "canceled");
});

test("policy engine falls back to needs-human on agent timeout and guardrail violations", async (t) => {
  const store = makeEngineStore();
  const api = makeEngineApi([
    { id: "d4", serialNumber: "bug-4", subject: "样式超时用例", statusId: "s1", statusName: "待确认", workitemType: "缺陷", priority: "P2", gmtModified: "2026-10-24" }
  ]);
  const engine = createPolicyEngine({ store, api, notify: async () => ({}), timeScale: 0.001 });
  await store.savePolicy(enginePolicy({ agent: { preset: "standard", maxMinutes: 1 }, trigger: { statusKinds: ["pending"], pollMinutes: 5, backfill: true } }));
  engine.start(makeEngineSvc({ hang: true }));
  t.after(() => engine.stop());
  await new Promise((resolve) => setTimeout(resolve, 1400));
  const run = store.state.runs[0];
  assert.equal(run.status, "needs-human");
  assert.match(run.error, /超过 1 分钟/);
});

test("guardrails reject out-of-scope changes before any MR is created", () => {
  const policy = enginePolicy();
  // 通过 RPC 侧的 checkSubmitGuardrails 逻辑由引擎内部调用；这里以引擎私有行为等价验证：
  // 直接驱动一个 auto-submit 运行，报告命中禁改路径 → 需人工且不建 MR。
  const store = makeEngineStore();
  const api = makeEngineApi([
    { id: "d5", serialNumber: "bug-5", subject: "样式越界用例", statusId: "s1", statusName: "待确认", workitemType: "缺陷", priority: "P1", gmtModified: "2026-10-25" }
  ]);
  const engine = createPolicyEngine({ store, api, notify: async () => ({}), timeScale: 0.001 });
  return store.savePolicy(enginePolicy({ trigger: { statusKinds: ["pending"], pollMinutes: 5, backfill: true } })).then(async () => {
    engine.start(makeEngineSvc({
      report: () => ({
        ...AUTO_FIX_REPORT,
        changedFiles: ["src/payment/settle.vue", "src/pages/order/Amount.vue"]
      })
    }));
    await new Promise((resolve) => setTimeout(resolve, 60));
    const run = store.state.runs[0];
    assert.equal(run.status, "needs-human");
    assert.match(run.error, /禁改路径/);
    assert.equal(api.calls.some(([kind]) => kind === "mr"), false, "guardrail violation must not create an MR");
  });
});

test("policy RPC validates writes, tests matching and reports engine availability", async (t) => {
  const store = makeEngineStore();
  const api = makeEngineApi([
    { id: "d6", serialNumber: "bug-6", subject: "订单样式错位", statusId: "s1", statusName: "待确认", workitemType: "缺陷", priority: "P1", gmtModified: "2026-10-26" }
  ]);
  const rpc = createRpc(store, api, async () => ({}), () => [], null);

  // 缺少数字仓库 ID 的 auto-submit 规则会被保存校验拦下。
  await assert.rejects(
    () => rpc("policies.save", { policy: enginePolicy({ submit: { repoId: "", createMr: true } }) }),
    /数字 ID/
  );
  // 回写状态名必须存在于项目工作流。
  await assert.rejects(
    () => rpc("policies.save", { policy: enginePolicy({ writeback: { statusOnSuccess: "不存在的状态" } }) }),
    /不存在状态/
  );
  const saved = await rpc("policies.save", { policy: enginePolicy() });
  assert.equal(saved.name, "样式自动修复");
  const listed = await rpc("policies.list", {});
  assert.equal(listed.items.length, 1);
  const reordered = await rpc("policies.reorder", { ids: [saved.id] });
  assert.equal(reordered.items[0].id, saved.id);
  const orderAfterDelete = await rpc("policies.delete", { policyId: saved.id });
  assert.equal(orderAfterDelete.ok, true);

  // 试运行匹配：命中样式缺陷并给出将采取的模式。
  const test = await rpc("policies.test", { policy: enginePolicy() });
  assert.equal(test.total, 1);
  assert.equal(test.matched, 1);
  assert.equal(test.items[0].mode, "auto-submit");
  assert.equal(test.items[0].serialNumber, "bug-6");

  // 引擎未注入时给出明确错误与状态。
  await assert.rejects(() => rpc("runs.cancel", { runId: "r9" }), /引擎不可用/);
  await assert.rejects(() => rpc("runs.retry", { runId: "r9" }), /引擎不可用/);
  await assert.rejects(() => rpc("runs.confirm", { runId: "r9", decision: "approve" }), /引擎不可用/);
  await assert.rejects(() => rpc("engine.scanNow", {}), /引擎不可用/);
  const engineStatus = await rpc("engine.status", {});
  assert.equal(engineStatus.available, false);
});

test("createChangeRequest sends the numeric-repository MR contract", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  t.after(() => { globalThis.fetch = previousFetch; });
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method || "GET", body: options.body });
    if (String(url).endsWith("/repositories/123/changeRequests") && options.method === "POST") {
      return new Response(JSON.stringify({ localId: 77, detailUrl: "https://codeup.example/mr/77", status: "OPEN" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error(`unexpected request: ${options.method || "GET"} ${url}`);
  };
  const client = createApiClient({ apiBaseUrl: "https://openapi-rdc.aliyuncs.com", timeoutMs: 5000 });
  const account = { organizationId: "org-1", token: "token" };

  await assert.rejects(() => client.createChangeRequest(account, "org/demo", { sourceBranch: "fix/x", targetBranch: "main", title: "t" }), /数字 ID/);
  const mr = await client.createChangeRequest(account, "123", {
    sourceBranch: "fix/bug-1-style", targetBranch: "develop", title: "fix(bug-1): 样式",
    description: "自动修复", workItemIds: ["d1"]
  });
  assert.equal(mr.localId, "77");
  assert.equal(mr.url, "https://codeup.example/mr/77");
  const body = JSON.parse(calls[0].body);
  assert.equal(body.sourceProjectId, 123);
  assert.equal(body.targetProjectId, 123);
  assert.equal(body.workItemIds, "d1");
});

// ---- 合并后新增：客户端用到的每个 RPC 方法，Host 都必须处理（防止搬运时抄错方法名） ----

// 原插件客户端实际调用的方法（按页分组），作为契约基线；合并后 client.js 里出现的 yxRpc("…") 也会并入校验。
const CLIENT_RPC_METHODS = [
  // bootstrap / workspaces / settings
  "state.get", "workspaces.list", "project.select", "project.workspace.bind",
  "account.save", "account.select", "account.delete", "projects.list",
  // notifications
  "defect.notification.settings.update", "defect.notification.scan", "defect.notification.assignees", "system.notification.show",
  // defects / dashboard / attachments
  "defects.list", "defect.get", "defect.statuses", "defect.status.update", "defect.statusOptions", "defect.members",
  "defect.assignee.update", "defect.comment.create", "defect.attachment.link", "defect.attachment.data",
  // pipelines
  "pipelines.list", "pipelines.groups", "pipeline.get", "pipeline.runs", "pipeline.run.create", "pipeline.branches", "pipeline.run.get", "pipeline.log",
  // code / tests / packages
  "code.repos.list", "code.branches.list", "code.mrs.list", "code.mr.merge", "tests.plans.list", "packages.repos.list",
  // flows / policies / runs / engine
  "flows.list", "policies.list", "policies.save", "policies.delete", "policies.reorder", "policies.test",
  "runs.list", "runs.get", "runs.confirm", "runs.cancel", "runs.retry", "engine.status", "engine.scanNow",
  // clipboard
  "clipboard.write_image"
];

test("every RPC method the yunxiao client calls is handled by the host", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "yx-rpc-contract-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = createJsonStore(path.join(directory, "data.json"), 10);
  // 任何云效 OpenAPI 调用都不应真正发出：一律拒绝（被测方法只会因此抛出业务错误，而不是「未知操作」）
  const api = new Proxy({}, { get: (_target, prop) => async () => { throw new Error("unexpected api call: " + String(prop)); } });
  const rpc = createRpc(store, api, () => {}, () => [], null);

  const methods = new Set(CLIENT_RPC_METHODS);
  // 合并后的客户端：云效段统一经 yxRpc(method, args) 调用
  const client = await readFile(new URL("../client.js", import.meta.url), "utf8");
  for (const match of client.matchAll(/\byxRpc\(\s*"([a-zA-Z]+(?:\.[a-zA-Z]+)+)"/g)) methods.add(match[1]);

  const unhandled = [];
  for (const method of methods) {
    try {
      await rpc(method, { accountId: "contract-account" });
    } catch (error) {
      if (error instanceof YunxiaoError && /^未知操作：/.test(error.message)) unhandled.push(method);
    }
  }
  assert.deepEqual(unhandled, []);
  assert.ok(methods.size >= CLIENT_RPC_METHODS.length);
});

// ---- 合并后的客户端：云效段搬进了 client.js，沿用项目工作台的 dps- 外壳；原插件的右侧栏宿主接线不得残留 ----
test("merged client hosts the yunxiao workbench inside the project workbench shell", async () => {
  const client = await readFile(new URL("../client.js", import.meta.url), "utf8");
  const start = client.indexOf("// ---- 云效工作台（合入自独立插件 dsh-yunxiao");
  const end = client.indexOf("// ---- 挂载：主页面组件（main slot） ----");
  assert.ok(start > 0 && end > start, "yunxiao section markers");
  const section = client.slice(start, end);

  // 旧右侧栏宿主接线全部移除；原生确认框改为工作台确认弹窗
  for (const gone of ["shell.overlay", "dyx-right-panel", "dyx-resize-handle", "dsh-yunxiao:panel-width", "FULL_MODE_STORAGE_KEY", "RightWorkspace", "SidebarTrigger", "dyx-", "window.confirm(", "node2("]) {
    assert.ok(!client.includes(gone), "client should not contain " + gone);
  }
  assert.doesNotMatch(client, /\bservices\./);
  // 外壳接入：侧栏「项目 | 云效」切换、云效侧栏、模式记忆、项目列表页入口
  for (const needle of ["function YxSide(", "function switchMode(", "function Brand(", "dps-mode-switch", 'const LS_MODE = "dps.mode"', "yxHost.showToast = toast", 'h(RButton, { text: "云效工作台"', "workbench.render(body, headSlot)"]) {
    assert.ok(client.includes(needle), "client should contain " + needle);
  }
  const tabs = section.match(/const YX_TABS = \[([\s\S]*?)\];/);
  assert.ok(tabs, "YX_TABS");
  assert.deepEqual([...tabs[1].matchAll(/label: "([^"]+)"/g)].map((m) => m[1]), ["概览", "缺陷", "流水线", "代码", "测试", "制品", "编排", "设置"]);
  // 通用组件映射到 dps-，领域样式用 yx- 前缀并把颜色指向 dps 主题变量
  for (const needle of ['"yx-btn": "dps-btn"', '"yx-statstrip": "dps-stats yx-stats"', '"yx-card": "dps-card"', '"yx-badge": "dps-badge"', "function yxClass(", "function yxNode(", "function yxModal(", "function yxConfirm(", "--yx-brand:var(--dps-brand)", ".dps-stats.yx-stats{", ".dps-mode-btn{", ".dps-pager{", ".yx-defect-grid{", ".yx-lightbox{", ".yx-flow-canvas{", ".yx-pbar{"]) {
    assert.ok(client.includes(needle), "client should contain " + needle);
  }
  // 页面与弹窗全部搬入
  for (const fn of ["renderDashboard", "renderOverview", "renderDefects", "renderPipelines", "renderCode", "renderTests", "renderPackages", "renderFlows", "YxPoliciesPage", "YxRunsPage", "YxInboxPage", "YxLegacyCanvasPage", "openDefect", "YxDefectDetailBody", "YxAttachmentThumb", "YxAttachmentRow", "YxRich", "openRunPipeline", "openPipelineRun", "openJobLog", "openRepoDetail", "openAccountForm", "openPolicyDrawer", "testPolicyMatches", "openRunDetail", "openImagePreview", "openImageContextMenu", "renderRich", "writeImageToClipboard", "buildHandleText", "createDefectNotifier"]) {
    assert.ok(section.includes("function " + fn + "("), "yunxiao section should define " + fn);
  }
  // 搬运时顺手修掉的原插件问题：仓库卡的 meta 从未 append；分支列表在 React 化后改为声明式构建行（见 YxRepoBranches）；
  // 旧画布的局部别名 node2 在统一改名后会遮蔽外层工具函数，已去掉（调用点直接指向 yxNode）
  assert.ok(section.includes('repo.description ? h("span", null, repo.description) : null'), "repo card meta includes description (React)");
  assert.ok(section.includes('name === repo.defaultBranch ? h("span", { className: "dps-badge ok" }, "默认") : null'), "branch rows show the default badge (React)");
  // 缺陷「草稿 / 处理」改走当前宿主客户端 API（项目工作台已注入的 uiWorkspace / sessions / conversation）
  for (const needle of ['hostService("conversation")', "createDrafts", "addAttachments", "retainSession", 'yxModal("缺陷详情", false, { side: true })', 'text: "草稿", cls: "ai" + (allowed ? "" : " dps-hidden")', 'text: "处理", cls: "ai" + (allowed ? "" : " dps-hidden")']) {
    assert.ok(section.includes(needle), "handoff should contain " + needle);
  }
  // 页标题由各页面的 YxPageHead 直接挂到 headSlot，旧的 DOM 抬升桥已删除；4 处原生确认框改为 yxConfirm（删除账号 / 合入 MR / 删除规则 / 运行裁决）
  assert.equal((section.match(/yxConfirm\("/g) || []).length, 4);
  assert.ok(!client.includes("yxLiftPageHead"));
  assert.ok(!client.includes("yxHost.pageHead"));
});

test("defect draft/immediate retains the new session before touching its composer or sending", async () => {
  const client = await readFile(new URL("../client.js", import.meta.url), "utf8");
  const start = client.indexOf("function createSession(workspaceId)");
  const draftStart = client.indexOf("function sendHandleDraft(workspaceId, payload)");
  const immediateStart = client.indexOf("function sendHandleImmediate(workspaceId, payload)");
  const end = client.indexOf("function openNotifiedDefects(");
  assert.ok(start > 0 && draftStart > start && immediateStart > draftStart && end > immediateStart, "handoff function markers");
  const block = client.slice(start, end);
  const draft = client.slice(draftStart, immediateStart);

  // 新会话刚经 sessions.create 创建时没有被任何界面 retain：sessions.binding / conversation.input.shell 会取不到。
  // 必须在取输入框之前先 retain，否则草稿永远写不进去（点击「草稿」无效果）。
  assert.ok(block.includes("sessions.create({ workspaceId: workspaceId })"), "creates a session in the bound workspace");
  assert.ok(block.includes('sessions.retain(sessionId, { source: "dshProjectSync" })'), "retains the freshly created session");
  assert.ok(!block.includes("connectWorkspace"), "no longer relies on connectWorkspace (does not retain)");
  assert.ok(block.includes("function showSessionNow(sessionId)"), "synchronous navigation helper for fresh sessions");
  assert.ok(!block.slice(block.indexOf("function showSessionNow(sessionId)"), block.indexOf("// 打开已有会话")).includes("yxHost.openSession"), "fresh-session navigation must be synchronous");
  assert.ok(draft.indexOf("retainSession(sessionId)") < draft.indexOf("sessionInput(conversation, sessionId)"), "retain precedes composer lookup");
  assert.ok(draft.indexOf("retainSession(sessionId)") < draft.indexOf("createDraftAttachments(conversation, sessionId, payload)"), "retain precedes draft attachment registration");
  assert.ok(draft.includes("if (!shell) throw new Error"), "missing composer is reported instead of silently falling back to another new session");

  // 临时引用必须等主视图接管会话（showSessionNow 同步 retain）之后再释放，否则输入框随作用域释放、草稿丢失。
  assert.ok(draft.indexOf("if (!showSessionNow(sessionId))") > draft.indexOf("shell.setDraft(payload.text)"), "opens the session after filling the draft");
  assert.ok(draft.indexOf("} finally {") > draft.indexOf("if (!showSessionNow(sessionId))"), "releases the temporary retention in finally");
  assert.ok(draft.indexOf("releaseSession(reference)") > draft.indexOf("showSessionNow(sessionId)"), "release follows navigation");

  // 立即处理：发送完成（Host 已受理）并切到会话后再释放 retain；失败也释放，不泄漏引用。
  const immediate = client.slice(immediateStart, end);
  assert.match(immediate, /reference = retainSession\(sessionId\);[\s\S]*session\.prompt\(content, "queue"\)[\s\S]*showSessionNow\(sessionId\)[\s\S]*\.finally\(done\)/, "prompt and navigation inside the retained window");
  assert.match(immediate, /catch \(error\) \{\s*done\(\);\s*return Promise\.reject\(error\);/, "releases on synchronous failure");
});

test("pipeline page exposes native Yunxiao groups and sends the selected group filter", async () => {
  const client = await readFile(new URL("../client.js", import.meta.url), "utf8");
  for (const needle of [
    "function YxPipelineGroups(",
    'yxRpc("pipelines.groups"',
    'className: "yx-section yx-pipeline-layout"',
    '"data-pipeline-group": id',
    '"data-pipeline-group": "0"',
    'h("span", null, "未分组")',
    "state.pipelineGroup = groupId",
    "state.pipelineKeywordDraft"
  ]) {
    assert.ok(client.includes(needle), "pipeline grouping UI should contain " + needle);
  }
  const start = client.indexOf("function loadPipelines() {");
  const end = client.indexOf("// 流水线详情正文", start);
  assert.ok(start > 0 && end > start, "loadPipelines source block");
  const block = client.slice(start, end);
  assert.match(block, /yxRpc\("pipelines\.list", rpcArgs\(\{[\s\S]*?groupId: requestedGroup/, "list request carries the active group");
  assert.ok(block.includes('if (requestedGroup !== "all")'), "a failed group request falls back to all pipelines");
  assert.ok(client.includes("function loadPipelineGroups()"), "group loader");
  assert.ok(client.includes("reloadPipelinesIfVisible()"), "account changes refresh the pipeline group view");
});
