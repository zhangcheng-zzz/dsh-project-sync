// 服务层冒烟（v0.4）：临时数据文件跑通
//   建项目+绑定 → 总览功能清单 → 拆分方案（草稿+模块依赖）→ 确认门 / 打回 / 变更同步文档 → 模块依赖与环检测
//   → 从定稿需求拆功能模块任务（继承模块依赖、阻塞不可领取）→ 两种审核（落库→报告→自动联动→裁决→规范沉淀）
//   → 会话模式 / 要求清单 → cwd 定位 → 20 个 agent 工具 + /pm 命令 → v3→v4 迁移。
//   数据文件与工作区注册表（DSH_HOME 固件）均指向临时目录，不触碰本机真实数据。
// 运行：node scripts/smoke.mjs
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createService, registerTools, defaultStore, runPmCommand, loadStore, saveStore, SKILLS, PROMPT_SECTION_TEXT } from "../index.js";

const repoRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const wsParent = path.dirname(repoRoot); // 插件所在工作区目录（工作区 = 插件目录的上级）
const tmp = path.join(os.tmpdir(), `dps-smoke-${process.pid}.json`);
await fs.rm(tmp, { force: true });
// 工作区注册表固件：DSH_HOME 指向临时目录，不依赖本机 ~/.dsh（含嵌套工作区，覆盖最长前缀匹配）
const home = path.join(os.tmpdir(), `dps-smoke-home-${process.pid}`);
await fs.rm(home, { force: true, recursive: true });
await fs.mkdir(path.join(home, "storages"), { recursive: true });
await fs.writeFile(
  path.join(home, "storages", "workspace.json"),
  JSON.stringify({
    tables: {
      workspaces: {
        "ws-plugin": { title: "dsh_plugin", path: wsParent },
        "ws-sync": { title: "dsh-project-sync", path: repoRoot }
      }
    }
  }, null, 2)
);
process.env.DSH_HOME = home;
const service = createService({ file: tmp, deviceName: "本机" });
const ok = (name) => console.log("  ✓", name);
let section = "";
const step = (s) => { section = s; console.log("\n" + s); };
const fails = async (fn, re, label) => {
  try { await fn(); } catch (error) { assert.match(error.message, re, label); return error.message; }
  throw new Error("应当失败：" + label);
};

step("① 建项目 + 绑定本机工作区（路径随动）");
const { project, binding } = await service.projectCreate({
  code: "SMK", name: "冒烟项目", description: "smoke",
  bind: { deviceName: "本机", dshWorkspaceName: "dsh_plugin" }
});
assert.equal(project.code, "SMK");
assert.ok(binding && binding.dshWorkspaceName === "dsh_plugin", "绑定应存在");
assert.ok(binding.localPath && binding.localPath.length > 0, "绑定应随动保存注册表路径：" + binding.localPath);
let bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.docs.length, 1, "自动生成总览文档");
assert.deepEqual(bundle.stage.steps.map((s) => s.key), ["docs", "proposal", "tasks", "reviews"], "主流程 4 步：总览文档 → 拆分方案 → 任务执行 → 审核验收");
assert.equal(bundle.stage.current, "docs");
assert.equal(bundle.modeSuggestion.mode, "design", "创建阶段 + 无进行中任务 → 建议 design");
assert.ok(bundle.modeSuggestion.signals.length >= 1);
assert.deepEqual(bundle.summary.readyTasks, []);
assert.ok(bundle.reviews && bundle.proposals, "bundle 含 reviews / proposals");
ok("步骤条：current=docs；模式建议 design（" + bundle.modeSuggestion.signals.join("；") + "）");

step("② 填总览功能清单 → 解析清单");
const overview = bundle.docs[0];
const content = [
  "# 冒烟项目", "", "## 背景", "已填背景", "", "## 目标", "跑通流程", "",
  "## 功能清单", "- 登录与权限", "- 商品列表分页", "- 订单创建", "", "## 里程碑计划", "M1"
].join("\n");
await service.docUpdate({ id: overview.id, patch: { content } });
const cl = await service.overviewChecklist({ projectId: project.id });
assert.deepEqual(cl.checklist.map((c) => c.text), ["登录与权限", "商品列表分页", "订单创建"]);
ok("解析出 3 条功能清单条目");

step("③ 拆分方案：一次事务落库草稿需求 + 模块依赖，回写总览引用");
const plan = await service.proposePlan({
  projectId: project.id, createdBy: "agent",
  requirements: [
    { title: "登录与权限", moduleName: "用户中心", acceptance: "1) 账号密码登录 2) 角色菜单" },
    { title: "商品列表分页", moduleName: "商品中心", moduleDependsOn: "用户中心", acceptance: "1) 默认 20 条/页 2) 空态引导" }
  ],
  questions: ["订单取消是否需要审批流？"]
});
assert.equal(plan.requirements.length, 2);
assert.equal(plan.proposal.code, "P-1");
assert.deepEqual(plan.modules.map((m) => m.name).sort(), ["商品中心", "用户中心"]);
assert.equal(plan.modules.find((m) => m.name === "商品中心").dependsOn.length, 1, "模块依赖已记录");
assert.equal(plan.docUpdated, true, "回写总览");
bundle = await service.projectOpen({ id: project.id });
const ov = bundle.docs.find((d) => d.category === "overview");
assert.match(ov.content, /- 登录与权限 \[\[REQ-001\]\]/);
assert.match(ov.content, /- 商品列表分页 \[\[REQ-002\]\]/);
assert.ok(bundle.requirements.every((r) => r.status === "draft"), "方案全部为草稿");
assert.equal(bundle.proposals[0].questions.length, 1);
assert.equal(bundle.stage.current, "proposal", "当前步：拆分方案（有草稿待确认）");
assert.equal(bundle.stage.steps[1].alert, true, "有草稿待确认时步骤条标 alert");
ok("REQ-001/REQ-002 草稿 + 模块依赖 + 回写互链；current=proposal");

step("④ 确认门：草稿不能拆任务 → 确认 / 打回（附意见，同步文档）→ 修订回到草稿");
const req1 = bundle.requirements.find((r) => r.code === "REQ-001");
const req2 = bundle.requirements.find((r) => r.code === "REQ-002");
await fails(() => service.taskCreate({ projectId: project.id, requirementId: req2.id, items: [{ title: "x" }] }), /尚未定稿/, "草稿需求不能拆任务");
await service.requirementConfirm({ id: req1.id });
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.requirements.find((r) => r.code === "REQ-001").status, "confirmed");
await fails(() => service.requirementReject({ id: req2.id, note: "" }), /必须填写意见/, "打回必须有意见");
await service.requirementReject({ id: req2.id, note: "先明确分页默认值与空态样式" });
bundle = await service.projectOpen({ id: project.id });
const rej = bundle.requirements.find((r) => r.code === "REQ-002");
assert.equal(rej.status, "rejected");
assert.equal(rej.rejectNote, "先明确分页默认值与空态样式");
const ovAfterReject = bundle.docs.find((d) => d.category === "overview");
assert.match(ovAfterReject.content, /打回：先明确分页默认值与空态样式/, "打回意见同步到文档变更记录");
assert.equal(ovAfterReject.version, ov.version + 1, "文档留版");
await fails(() => service.requirementConfirm({ id: req2.id }), /已被打回/, "打回的需求不能直接确认");
await service.requirementUpdate({ id: req2.id, patch: { acceptance: "1) 默认 20 条/页 2) 空态引导 3) 按名称搜索", changeNote: "按打回意见补充空态样式与搜索", syncDocs: true } });
bundle = await service.projectOpen({ id: project.id });
const req2b = bundle.requirements.find((r) => r.code === "REQ-002");
assert.equal(req2b.status, "draft", "修订后回到草稿");
assert.ok(req2b.changeLog.every((c) => c.syncedAt), "变更记录已同步");
assert.equal(bundle.summary.docSyncPending.length, 0);
// 未同步的变更 → 文档待同步
await service.requirementUpdate({ id: req2b.id, patch: { acceptance: "1) 默认 20 条/页 2) 空态 3) 搜索 4) 排序", changeNote: "加排序", syncDocs: false } });
bundle = await service.projectOpen({ id: project.id });
assert.deepEqual(bundle.summary.docSyncPending.map((x) => x.code), ["REQ-002"], "未同步变更 → 文档待同步");
await service.requirementSyncDocs({ id: req2b.id });
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.summary.docSyncPending.length, 0, "一键同步");
await service.requirementConfirm({ id: req2b.id });
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.stage.steps[1].done, true, "无草稿且 ≥1 定稿 → 拆分方案步完成");
ok("确认 / 打回 / 修订 / 文档同步 全部通过");

step("⑤ 模块依赖与环检测、就绪推导");
const mUser = bundle.modules.find((m) => m.name === "用户中心");
const mGoods = bundle.modules.find((m) => m.name === "商品中心");
const mOrder = await service.moduleCreate({ projectId: project.id, name: "订单中心", dependsOn: [mGoods.id] });
await fails(() => service.moduleUpdate({ id: mUser.id, patch: { dependsOn: [mOrder.module.id] } }), /环形依赖/, "模块环检测");
await fails(() => service.moduleDelete({ id: mUser.id }), /有其他模块依赖/, "被依赖的模块不能删");
await service.moduleUpdate({ id: mUser.id, patch: { dependsOn: [], depsReviewed: true } });
bundle = await service.projectOpen({ id: project.id });
const readiness = Object.fromEntries(bundle.modules.map((m) => [m.name, m.readiness]));
assert.equal(readiness["用户中心"], "planned");
assert.equal(readiness["商品中心"], "blocked", "依赖未完成 → 被阻塞");
assert.equal(readiness["订单中心"], "blocked");
assert.equal(bundle.stage.current, "tasks", "模块与阶段不阻塞主流程：需求全部定稿后直接进入任务执行步");
ok("依赖与就绪推导正确，环被拒绝");

step("⑥ 阶段 + 从定稿需求拆功能模块任务（继承模块依赖，按层拆分需原因）");
const { phase } = await service.phaseCreate({ projectId: project.id, name: "M1 核心链路", goal: "登录 → 商品", plannedEndDate: "2026-12-31" });
await fails(() => service.taskCreate({ projectId: project.id, requirementId: req1.id, moduleId: mUser.id, layer: "backend", items: [{ title: "登录接口" }] }), /splitReason/, "按层拆分顶层任务需原因");
const t1 = await service.taskCreate({ projectId: project.id, requirementId: req1.id, moduleId: mUser.id, phaseId: phase.id, items: [{ title: "登录与权限", estHours: 8 }] });
assert.equal(t1.tasks[0].layer, "fullstack"); assert.equal(t1.tasks[0].kind, "feature");
const t2 = await service.taskCreate({ projectId: project.id, requirementId: req2b.id, moduleId: mGoods.id, phaseId: phase.id, items: [{ title: "商品列表分页", estHours: 6 }] });
assert.deepEqual(t2.inheritedDeps, [t1.tasks[0].id], "任务继承所属模块依赖");
bundle = await service.projectOpen({ id: project.id });
assert.deepEqual(bundle.tasks.find((t) => t.id === t2.tasks[0].id).blockedBy, ["TASK-001"]);
assert.equal(bundle.summary.readyTasks.includes("TASK-001"), true, "TASK-001 可开工");
assert.equal(bundle.summary.readyTasks.includes("TASK-002"), false, "TASK-002 被阻塞");
await fails(() => service.taskUpdate({ id: t2.tasks[0].id, patch: { claim: true } }), /被阻塞/, "被阻塞不能认领");
await service.taskUpdate({ id: t1.tasks[0].id, patch: { claim: true } });
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.requirements.find((r) => r.code === "REQ-001").status, "in_progress", "领取后需求进行中");
assert.equal(bundle.stage.steps[0].done, true);
assert.equal(bundle.stage.steps[1].done, true);
assert.equal(bundle.stage.steps[2].done, false, "任务执行尚未全部完成");
assert.equal(bundle.stage.steps[2].count, "0/2", "任务步显示完成/总数");
assert.match(bundle.modeSuggestion.mode, /fix|design/);
ok("拆任务 / 继承依赖 / 阻塞校验通过；任务步进行中 0/2");

step("⑦ 审核 A：未提交代码 —— 落库 → 报告不通过自动回 doing → 规范沉淀 → 再审通过 → 验收");
const started = await service.reviewStart({ projectId: project.id, taskId: t1.tasks[0].id, type: "working-tree", mode: "fix", createdBy: "agent", cwd: path.dirname(tmp) });
assert.equal(started.review.code, "REV-001");
assert.equal(started.review.status, "requested");
assert.equal(started.created, true);
assert.equal(started.review.changeSet.available, false, "临时目录无 git → 快照降级并记录原因");
assert.ok(started.review.changeSet.error);
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.stage.steps[3].done, false, "存在未关闭审核 → 审核验收步未完成");
assert.equal(bundle.stage.steps[3].alert, true, "存在未关闭审核 → 步骤条标 alert");
assert.equal(bundle.stage.steps[3].count, 1);
const again = await service.reviewStart({ projectId: project.id, taskId: t1.tasks[0].id, type: "working-tree", cwd: "" });
assert.equal(again.created, false, "幂等：返回进行中的审核");
const failReport = await service.reviewReport({
  id: started.review.id, verdict: "fail", conformance: "partial",
  findings: [
    { severity: "major", category: "scope", file: "src/http/client.ts", line: 42, title: "范围外改动", detail: "改了公共拦截器", suggestion: "回退" },
    { severity: "minor", category: "spec-violation", file: "src/api/auth.ts", title: "返回未包装" }
  ],
  summary: "发现 1 个主要问题：范围外改动。",
  specSuggestions: [{ category: "lessons", title: "范围外改动需先确认需求", content: "改动公共模块前先在需求 / 任务中说明并确认。" }]
});
bundle = await service.projectOpen({ id: project.id });
let task1 = bundle.tasks.find((t) => t.id === t1.tasks[0].id);
assert.equal(task1.status, "doing", "不通过 → 自动回到进行中");
assert.equal(task1.reviewBlocks.length, 1);
assert.equal(task1.reviewBlocks[0].findings.length, 1, "主要意见写入任务描述");
assert.equal(task1.lastReviewId, started.review.id);
assert.equal(bundle.reviews[0].status, "failed");
assert.equal(bundle.summary.openReviews.length, 1, "未关闭审核");
await fails(() => service.reviewDecide({ id: started.review.id, action: "accept" }), /只有通过的审核/, "不通过的审核不能验收");
const adopted = await service.reviewDecide({ id: started.review.id, action: "apply_spec", suggestionIndex: 0 });
bundle = await service.projectOpen({ id: project.id });
const spec = bundle.specs.find((s) => s.title === "范围外改动需先确认需求");
assert.ok(spec, "规范沉淀");
assert.equal(spec.revisions[0].source, "review");
assert.equal(bundle.reviews[0].specSuggestions[0].applied, true);
// 再审通过
const second = await service.reviewStart({ projectId: project.id, taskId: task1.id, type: "working-tree", cwd: "" });
assert.equal(second.review.code, "REV-002");
await service.reviewReport({ id: second.review.id, verdict: "pass", conformance: "yes", findings: [{ severity: "info", category: "docs", title: "建议补充接口文档" }], summary: "符合描述，无范围外改动。" });
bundle = await service.projectOpen({ id: project.id });
task1 = bundle.tasks.find((t) => t.id === t1.tasks[0].id);
assert.equal(task1.status, "review", "通过 → 进入待验收");
await service.reviewDecide({ id: second.review.id, action: "accept" });
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.tasks.find((t) => t.id === t1.tasks[0].id).status, "done", "验收通过 → 已完成");
assert.equal(bundle.reviews.find((r) => r.code === "REV-002").status, "closed");
assert.equal(bundle.reviews.find((r) => r.code === "REV-002").decisions[0].action, "accept");
assert.equal(bundle.stage.steps[2].count, "1/2", "TASK-001 验收后任务进度 1/2");
assert.equal(bundle.stage.steps[3].alert, true, "REV-001 仍未关闭 → 保持 alert");
assert.equal(bundle.stage.steps[3].count, 1);
assert.equal(bundle.stage.steps[3].done, false, "存在未关闭审核时审核验收步未完成");
// 无阶段项目：全部顶层任务完成且无未关闭审核 → 允许转入维护阶段
{
  const np = await service.projectCreate({ code: "NOPH", name: "无阶段项目" });
  const req = await service.requirementCreate({ projectId: np.project.id, title: "核心功能", status: "confirmed" });
  const tk = await service.taskCreate({ projectId: np.project.id, requirementId: req.requirement.id, items: [{ title: "交付模块" }] });
  let npBundle = await service.projectOpen({ id: np.project.id });
  assert.equal(npBundle.phases.length, 0);
  assert.equal(npBundle.stage.readyForMaintenance, false, "任务未完成不能转维护");
  await service.taskUpdate({ id: tk.tasks[0].id, patch: { status: "done" } });
  npBundle = await service.projectOpen({ id: np.project.id });
  assert.equal(npBundle.stage.readyForMaintenance, true, "跳过阶段时全部顶层任务完成且无未关闭审核 → 可转维护阶段");
  await service.projectDelete({ id: np.project.id });
}
// 打回路径
const third = await service.reviewStart({ projectId: project.id, taskId: t2.tasks[0].id, type: "working-tree", cwd: "" });
await service.reviewReport({ id: third.review.id, verdict: "pass", summary: "ok" });
await fails(() => service.reviewDecide({ id: third.review.id, action: "reject", note: "" }), /必须填写|需填写/, "打回需意见");
await service.reviewDecide({ id: third.review.id, action: "reject", note: "分页样式未按设计稿" });
bundle = await service.projectOpen({ id: project.id });
const task2 = bundle.tasks.find((t) => t.id === t2.tasks[0].id);
assert.equal(task2.status, "doing");
assert.ok(task2.handoffs.some((h) => /打回/.test(h.content)), "打回意见写入交接");
ok("两种结论、自动联动、裁决、规范沉淀通过");

step("⑧ 审核 B：按会话记录 —— 自动关联会话 → 逐条核对写回纪要");
await service.sessionLink({ projectId: project.id, sessionId: "sess-1", title: "登录需求讨论", summary: "讨论登录与角色菜单", decisions: "角色：管理员/运营", outputs: "形成验收标准", mode: "design", expectations: ["账号密码登录", "菜单按角色显示"] });
const sessReview = await service.reviewStart({ projectId: project.id, taskId: t2.tasks[0].id, type: "sessions", sessionIds: ["sess-1", "sess-9"], cwd: "" });
assert.equal(sessReview.created, true);
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.sessions.length, 2, "未关联的 sess-9 自动关联");
assert.equal(bundle.sessions.find((s) => s.sessionId === "sess-1").mode, "design");
await fails(() => service.reviewStart({ projectId: project.id, taskId: t1.tasks[0].id, type: "sessions", sessionIds: [] }), /至少需要一个会话/, "会话审核需要会话 id");
await service.reviewReport({
  id: sessReview.review.id, verdict: "pass", conformance: "yes",
  expectations: [
    { text: "账号密码登录", source: { sessionId: "sess-1", role: "user", index: 1 }, status: "met", evidence: "src/api/auth.ts:12" },
    { text: "菜单按角色显示", source: { sessionId: "sess-1", role: "user", index: 2 }, status: "met", evidence: "src/pages/Menu.tsx:8" }
  ],
  summary: "对照 1 个会话的 2 条要求，全部满足。"
});
bundle = await service.projectOpen({ id: project.id });
const s1 = bundle.sessions.find((s) => s.sessionId === "sess-1");
assert.deepEqual(s1.reviewRefs, [sessReview.review.code], "结论写回会话纪要引用");
assert.match(s1.outputs, /审核 REV-004/);
const read = await service.sessionRead({ sessionId: "sess-1" });
assert.equal(read.available, false, "无 sessionQuery 时降级并给出提示");
const mode = await service.sessionMode({ sessionId: "sess-2", projectId: project.id, mode: "fix", title: "修复会话" });
assert.equal(mode.session.mode, "fix");
assert.equal(mode.changed, true);
ok("会话审核闭环 + 模式记录通过");

step("⑧-2 发起会话（通用，宿主网关桩）：plan / execute / review / custom / playbook 短提示词 / workspaceId 回退 / 降级报错");
// 流程说明文件在插件 playbooks/ 下（不在工作区），输入框只预填引用该文件 + 模式 id 的短提示词
const playbooks = [["plan", /pm_propose_plan/], ["breakdown", /pm_break_down_tasks\(requirementCode/], ["execute", /pm-execute/], ["review", /pm-review-diff/], ["review-sessions", /pm-review-sessions/], ["custom", /pm_get_context/]];
for (const [file, re] of playbooks) {
  const text = await fs.readFile(new URL(`../playbooks/${file}.md`, import.meta.url), "utf8");
  assert.match(text, re, `playbooks/${file}.md 应包含流程说明`);
}
const noGateway = await service.sessionStart({ projectId: project.id, kind: "plan" });
assert.equal(noGateway.available, false, "无宿主网关时降级");
assert.match(noGateway.prompt, /playbooks[\\/]plan\.md/);
const hubCalls = [];
let autoSeq = 0;
service.attachHostGateway(async (namespace, method, args) => {
  hubCalls.push({ namespace, method, args });
  if (namespace === "session" && method === "create") return { sessionId: "sess-auto-" + (++autoSeq), cwd: args.request.cwd || "" };
  return {};
});
// 规划会话：design 模式，短提示词引用 playbooks/plan.md；优先 workspaceId（attach 到工作区，桌面侧栏/会话清单可见）
const planSess = await service.sessionStart({ projectId: project.id, kind: "plan" });
assert.equal(planSess.available, true);
assert.equal(planSess.sessionId, "sess-auto-1");
assert.equal(planSess.mode, "design");
assert.equal(planSess.workspace, "dsh_plugin");
assert.match(planSess.prompt, /playbooks[\\/]plan\.md/);
assert.match(planSess.prompt, /plan · 项目 SMK/);
assert.ok(planSess.prompt.length < 220, "输入框提示词应简短：" + planSess.prompt);
assert.equal(planSess.playbook.inWorkspace, true, "插件在工作区内时可生成 @ 相对引用");
assert.equal(planSess.composer.ref, "@dsh-project-sync/playbooks/plan.md", "模型收到 @ 相对引用");
assert.equal(planSess.composer.label, "plan.md", "输入框 chip 只显示文件名");
assert.equal(planSess.composer.appearance, "file");
assert.equal(planSess.prompt, planSess.composer.before + planSess.composer.ref + planSess.composer.after);
assert.equal(hubCalls.length, 1, "只创建会话，不代发消息（由用户在输入框确认发送）");
assert.equal(hubCalls[0].namespace, "session"); assert.equal(hubCalls[0].method, "create");
assert.ok(hubCalls[0].args.request.workspaceId, "优先传 workspaceId（宿主 attach 到工作区）");
// 执行会话：fix 模式 + 任务号
const execSess = await service.sessionStart({ projectId: project.id, kind: "execute", taskCode: t1.tasks[0].code, prompt: "优先完成接口" });
assert.equal(execSess.mode, "fix");
assert.equal(execSess.title, "执行会话 · " + t1.tasks[0].code);
assert.match(execSess.prompt, /playbooks[\\/]execute\.md/);
assert.match(execSess.prompt, new RegExp(t1.tasks[0].code));
assert.match(execSess.prompt, /优先完成接口/);
// 审核会话：fix 模式 + 审核记录编号
const revSess = await service.sessionStart({ projectId: project.id, kind: "review", reviewCode: sessReview.review.code });
assert.equal(revSess.mode, "fix");
assert.equal(revSess.title, "审核会话 · " + sessReview.review.code);
assert.match(revSess.prompt, /playbooks[\\/]review\.md/);
assert.match(revSess.prompt, new RegExp(sessReview.review.code));
// 通用会话：短提示词引用 playbooks/custom.md；补充内容附在后面
const genericSess = await service.sessionStart({ projectId: project.id, kind: "custom" });
assert.match(genericSess.prompt, /playbooks[\\/]custom\.md/);
const customSess = await service.sessionStart({ projectId: project.id, kind: "custom", prompt: "只修登录页样式", mode: "fix" });
assert.match(customSess.prompt, /playbooks[\\/]custom\.md/);
assert.match(customSess.prompt, /只修登录页样式/);
assert.equal(customSess.mode, "fix");
bundle = await service.projectOpen({ id: project.id });
const autoSess = bundle.sessions.find((s) => s.sessionId === "sess-auto-1");
assert.ok(autoSess, "发起的会话自动关联到项目");
assert.equal(autoSess.mode, "design");
assert.match(autoSess.summary, /预填/);
await fails(() => service.sessionStart({ projectId: project.id, kind: "execute", taskCode: "TASK-999" }), /未找到任务/, "任务号必须存在");
// workspaceId 不被支持时回退 cwd
const retryCalls = [];
service.attachHostGateway(async (namespace, method, args) => {
  retryCalls.push(args);
  if (args.request && args.request.workspaceId) { const error = new Error("unexpected workspaceId"); error.code = "gateway/arguments-invalid"; throw error; }
  return { sessionId: "sess-fallback" };
});
const fallbackSess = await service.sessionStart({ projectId: project.id, kind: "plan" });
assert.equal(fallbackSess.available, true);
assert.equal(retryCalls.length, 2, "workspaceId 失败后回退 cwd");
assert.ok(retryCalls[1].request.cwd && path.isAbsolute(retryCalls[1].request.cwd));
// 宿主创建会话失败 → 降级提示
service.attachHostGateway(async () => { throw new Error("create boom"); });
const failedCreate = await service.sessionStart({ projectId: project.id, kind: "plan" });
assert.equal(failedCreate.available, false);
assert.match(failedCreate.hint, /宿主创建会话失败/);
// 未绑定本机工作区的项目 → 明确报错
const unbound = await service.projectCreate({ code: "NOBIND", name: "未绑定项目" });
await fails(() => service.sessionStart({ projectId: unbound.project.id, kind: "custom" }), /尚未绑定本机工作区/, "未绑定不能发起");
await service.projectDelete({ id: unbound.project.id });
// 自动拆分会话（breakdown）：需求编号 → 顶层任务；任务编号 → 子任务；编号归一去重；未知编号 / 缺少目标被拒绝
service.attachHostGateway(async () => ({ sessionId: "sess-bd" }));
const bdReq = await service.sessionStart({ projectId: project.id, kind: "breakdown", requirementCodes: ["req-001", "REQ-001"] });
assert.equal(bdReq.available, true);
assert.equal(bdReq.mode, "design");
assert.equal(bdReq.title, "拆分会话 · " + project.code);
assert.match(bdReq.prompt, /playbooks[\\/]breakdown\.md/);
assert.match(bdReq.prompt, new RegExp("（breakdown · 项目 " + project.code + " · 需求 REQ-001）$"));
const bdTask = await service.sessionStart({ projectId: project.id, kind: "breakdown", taskCodes: ["TASK-001", "task-001"] });
assert.match(bdTask.prompt, new RegExp("（breakdown · 项目 " + project.code + " · 任务 TASK-001）$"));
await fails(() => service.sessionStart({ projectId: project.id, kind: "breakdown", requirementCodes: ["REQ-999"] }), /未找到需求 REQ-999/, "未知需求编号");
await fails(() => service.sessionStart({ projectId: project.id, kind: "breakdown" }), /缺少要拆分的需求或任务编号/, "缺少拆分目标");
service.attachHostGateway(null);
ok("发起会话：plan/execute/review/custom/breakdown 提示词与模式、workspaceId 优先/回退 cwd、关联与降级通过");

step("⑨ cwd → 工作区注册表 → 绑定 → 项目");
let loc = await service.locate({ cwd: path.join(repoRoot, "src") });
assert.equal(loc.located, false); assert.equal(loc.reason, "unbound-workspace");
loc = await service.locate({ cwd: wsParent + path.sep });
assert.equal(loc.located, true); assert.equal(loc.matchedBy, "workspace"); assert.equal(loc.project.code, "SMK");
assert.equal((await service.projectByCode("smk")).id, project.id);
ok("定位顺序正确");

step("⑩ agent 工具（假 ctx 注册，直接调用）");
const defs = new Map();
registerTools({ tools: { register(t) { defs.set(t.name, t); return () => {}; } } }, service);
const names = [...defs.keys()].filter((n) => n.startsWith("pm_")).sort();
assert.deepEqual(names, [
  "pm_break_down_tasks", "pm_create_requirements", "pm_get_context", "pm_get_doc", "pm_get_specs",
  "pm_handoff", "pm_link_session", "pm_list_projects", "pm_plan_modules", "pm_plan_phases",
  "pm_propose_plan", "pm_review_report", "pm_review_start", "pm_session_read", "pm_set_dependencies",
  "pm_update_doc", "pm_update_requirement", "pm_update_spec", "pm_update_task"
]);
assert.equal(names.length, 19);
ok(names.length + " 个工具已注册");
const exec = { agent: { id: "sess-smoke-1" } }; // Host 契约：Agent 只有 id
const run = (name, args) => defs.get(name).execute(args, exec);

let out = await run("pm_list_projects", {});
assert.equal(out.projects.length, 1); assert.equal(out.projects[0].workspace, "dsh_plugin");
out = await run("pm_get_context", {});
assert.equal(out.matchedBy, "device"); assert.equal(out.stage.steps.length, 4);
assert.ok(out.modeSuggestion.mode && out.modeSuggestion.signals.length);
assert.ok(Array.isArray(out.summary.readyTasks) && Array.isArray(out.summary.openReviews));
assert.ok(out.requirements.every((r) => "docSyncPending" in r));
out = await run("pm_break_down_tasks", { requirementCode: "REQ-003", items: "x" });
assert.match(out.error, /未找到需求/);
out = await run("pm_propose_plan", { requirements: "对账单导出 | 对账中心 | 1) 导出 Excel 2) 含手续费\n对账复核 | 对账中心 | 1) 复核通过 / 驳回", questions: ["手续费口径？"] });
assert.equal(out.created.length, 2); assert.equal(out.created[0].code, "REQ-003");
assert.equal(out.modules.length, 1); assert.equal(out.proposal, "P-2");
out = await run("pm_break_down_tasks", { requirementCode: "REQ-003", items: "对账导出任务" });
assert.match(out.error, /尚未定稿/, "工具层同样拒绝草稿拆任务");
out = await run("pm_update_requirement", { code: "REQ-003", status: "rejected", rejectNote: "先确认手续费口径" });
assert.equal(out.requirement.status, "rejected");
out = await run("pm_update_requirement", { code: "REQ-003", status: "confirmed" });
assert.match(out.error, /已打回/, "打回的需求不能直接确认（工具返回结构化错误）");
out = await run("pm_update_requirement", { code: "REQ-003", acceptance: "1) 导出 Excel 2) 含手续费 3) 可按月筛选", changeNote: "补充按月筛选", moduleName: "对账中心" });
assert.equal(out.requirement.status, "draft");
out = await run("pm_update_requirement", { code: "REQ-003", status: "confirmed" });
assert.equal(out.requirement.status, "confirmed");
out = await run("pm_break_down_tasks", { requirementCode: "REQ-003", module: "对账中心", phase: "M1 核心链路", items: "对账单导出 | 管理员 | 4\n对账复核 | | 6" });
assert.equal(out.created.length, 2); assert.equal(out.created[0].code, "TASK-003");
out = await run("pm_set_dependencies", { target: "task", code: "TASK-003", dependsOn: ["TASK-002"] });
assert.deepEqual(out.blockedBy, ["TASK-002"]);
out = await run("pm_set_dependencies", { target: "task", code: "TASK-002", dependsOn: ["TASK-003"] });
assert.match(out.error, /环形依赖/);
out = await run("pm_update_task", { code: "TASK-003", claim: true });
assert.match(out.error, /被阻塞/);
out = await run("pm_update_task", { code: "TASK-002", claim: true });
assert.equal(out.updated.status, "review", "TASK-002 已通过会话审核处于待验收；认领不改变状态");
out = await run("pm_review_start", { taskCode: "TASK-002", type: "working-tree" });
assert.match(out.review, /^REV-/); assert.equal(out.status, "requested");
out = await run("pm_review_start", { taskCode: "TASK-002", type: "working-tree" });
assert.equal(out.created, false, "幂等");
out = await run("pm_review_report", { code: out.review, verdict: "pass", conformance: "yes", findings: [], summary: "符合。" });
assert.equal(out.status, "passed"); assert.equal(out.task.status, "review");
out = await run("pm_review_report", { code: out.review, verdict: "fail" });
assert.match(out.error, /不能再提交/);
out = await run("pm_session_read", { sessionId: "sess-1" });
assert.equal(out.available, false);
out = await run("pm_get_specs", {});
assert.equal(out.specs.length, 1);
out = await run("pm_update_spec", { title: "提交规范", category: "commit", content: "feat: ..." });
assert.equal(out.created, true);
out = await run("pm_update_spec", { title: "提交规范", content: "feat(scope): ..." });
assert.match(out.error, /必须填写原因/);
out = await run("pm_update_spec", { title: "提交规范", content: "feat(scope): ...", reason: "补充 scope" });
assert.equal(out.created, false); assert.equal(out.spec.revisions, 2);
out = await run("pm_plan_modules", { modules: "通知中心\n站内信 | | 通知中心" });
assert.equal(out.created[1].parent, "通知中心");
out = await run("pm_link_session", { summary: "讨论了 [[REQ-001]] 的拆分", decisions: "按工时加权", mode: "design", expectations: ["先做登录"] });
assert.equal(out.linked, true); assert.equal(out.mode, "design"); assert.equal(out.sessionId, "sess-smoke-1"); assert.equal(out.resolvedBy, "exec");
assert.deepEqual(out.refs, ["REQ-001"]);
out = await run("pm_update_task", { code: "TASK-999" });
assert.match(out.error, /未找到任务/);
out = await run("pm_break_down_tasks", { projectCode: "NOPE", items: "x" });
assert.match(out.error, /未找到项目 NOPE/);
ok("19 个工具主路径与错误路径通过");

step("⑪ /pm 斜杠命令（假 agents：记录 followup）");
const followups = [];
const agents = { get(id) { return id === "sess-smoke-1" ? { followup(msg) { followups.push(msg.content[0].text); } } : null; } };
const inv = (rawInput) => ({ rawInput, agent: { id: "sess-smoke-1" } });
let cmd = await runPmCommand(inv("context"), service, agents);
assert.equal(cmd.kind, "success"); assert.match(cmd.text, /建议模式/); assert.match(cmd.text, /可开工任务/);
cmd = await runPmCommand(inv(""), service, agents);
assert.match(cmd.text, /\/pm context/);
cmd = await runPmCommand(inv("plan"), service, agents);
assert.equal(cmd.kind, "success"); assert.equal(followups.length, 1); assert.match(followups[0], /pm-plan/);
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.sessions.find((s) => s.sessionId === "sess-smoke-1").mode, "design", "/pm plan 记录设计模式");
cmd = await runPmCommand(inv("confirm REQ-004"), service, agents);
assert.match(cmd.text, /已定稿|已是定稿/);
cmd = await runPmCommand(inv("reject REQ-004 缺少异常处理"), service, agents);
assert.match(cmd.text, /已打回/);
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.requirements.find((r) => r.code === "REQ-004").status, "rejected");
cmd = await runPmCommand(inv("review TASK-002"), service, agents);
assert.equal(cmd.kind, "success"); assert.equal(followups.length, 2); assert.match(followups[1], /pm-review-diff/);
bundle = await service.projectOpen({ id: project.id });
const openRev = bundle.reviews.find((r) => r.status === "requested");
assert.ok(openRev, "/pm review 先落库 requested");
cmd = await runPmCommand(inv("review " + openRev.code), service, agents);
assert.equal(followups.length, 3, "按 REV 续审");
cmd = await runPmCommand(inv("review-sessions sess-1"), service, agents);
assert.equal(cmd.kind, "success"); assert.equal(followups.length, 4); assert.match(followups[3], /pm-review-sessions/);
cmd = await runPmCommand(inv("handoff TASK-002 已完成分页接口"), service, agents);
assert.match(cmd.text, /交接已记录/);
cmd = await runPmCommand(inv("execute TASK-002"), service, agents);
assert.equal(followups.length, 5); assert.match(followups[4], /pm-execute/);
cmd = await runPmCommand(inv("bogus"), service, agents);
assert.equal(cmd.kind, "error");
assert.equal(SKILLS.length, 4); assert.deepEqual(SKILLS.map((s) => s.name), ["pm-plan", "pm-execute", "pm-review-diff", "pm-review-sessions"]);
assert.ok(SKILLS.every((s) => s.content.length > 200 && s.whenToUse));
assert.ok(PROMPT_SECTION_TEXT.split("\n").length <= 10);
ok("命令：context / plan / confirm / reject / review / review-sessions / handoff / execute 通过");

step("⑫ 其它：动态、存储格式、超时审核");
bundle = await service.projectOpen({ id: project.id });
assert.ok(bundle.activity.length > 30 && bundle.activity.every((a) => a.projectId === project.id));
assert.ok(bundle.activity.some((a) => a.entity === "review"));
const store = JSON.parse(await fs.readFile(tmp, "utf8"));
assert.equal(store.schemaVersion, defaultStore().schemaVersion);
assert.equal(store.users.length, 1);
assert.ok(store.reviews.length >= 5 && store.proposals.length >= 2);
// 超时 → stale
const staleOne = store.reviews.find((r) => r.status === "requested");
staleOne.startedAt = new Date(Date.now() - 31 * 60 * 1000).toISOString();
await saveStore(tmp, store);
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.reviews.find((r) => r.code === staleOne.code).stale, true, "超过 30 分钟推导为 stale");

step("⑬ v3 → v4 迁移：旧数据补齐字段（幂等）");
{
  const legacy = defaultStore();
  legacy.schemaVersion = 3;
  legacy.reviews = undefined; legacy.proposals = undefined;
  legacy.seq = 20;
  legacy.projects = [{ id: 7, workspaceId: 0, code: "OLD", name: "旧项目", description: "", status: "creating", leadUserId: 1, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", version: 1 }];
  legacy.requirements = [{ id: 11, projectId: 7, code: "REQ-001", title: "旧需求", detail: "", priority: "P2", status: "draft", source: "", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", version: 1 }];
  legacy.modules = [{ id: 12, projectId: 7, parentId: null, name: "旧模块", description: "", ownerUserId: null, sort: 0, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }];
  legacy.tasks = [{ id: 13, projectId: 7, code: "TASK-001", title: "旧任务", detail: "", parentTaskId: null, level: 1, requirementId: 11, moduleId: 12, phaseId: null, assigneeUserId: null, status: "todo", progress: 0, autoProgress: false, estHours: 1, startedAt: null, doneAt: null, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", version: 1 }];
  legacy.specs = [{ id: 14, projectId: 7, category: "coding-style", title: "旧规范", content: "x", enabled: true, sort: 0, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", version: 1 }];
  legacy.projectSessions = [{ id: 15, projectId: 7, sessionId: "s", title: "t", deviceName: "本机", summary: "s", decisions: "", outputs: "", refs: [], linkedBy: 1, linkedAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }];
  legacy.bindings = [{ id: 8, projectId: 7, deviceName: "本机", dshWorkspaceName: "dsh_plugin", localPath: "", createdAt: "2026-01-01T00:00:00.000Z", lastSyncAt: "2026-01-01T00:00:00.000Z" }];
  legacy.counters = { 7: { REQ: 1, TASK: 1, DOC: 0 } };
  await fs.writeFile(tmp, JSON.stringify(legacy));
  const migrated = await service.projectOpen({ id: 7 });
  assert.equal(migrated.docs.length, 1, "回填总览文档");
  const mreq = migrated.requirements[0];
  assert.equal(mreq.kind, "feature"); assert.deepEqual(mreq.changeLog, []); assert.equal(mreq.status, "draft");
  assert.equal(migrated.modules[0].depsReviewed, false); assert.deepEqual(migrated.modules[0].dependsOn, []);
  const mtask = migrated.tasks[0];
  assert.equal(mtask.layer, "fullstack"); assert.deepEqual(mtask.blockedBy, []);
  assert.equal(migrated.specs[0].revisions.length, 1, "规范补历史版本");
  assert.equal(migrated.sessions[0].mode, null);
  assert.deepEqual(migrated.reviews, []); assert.deepEqual(migrated.proposals, []);
  assert.equal(migrated.stage.steps[1].key, "proposal");
  const again2 = await service.projectOpen({ id: 7 });
  assert.equal(again2.specs[0].revisions.length, 1, "幂等：不重复补版本");
  const raw = await loadStore(tmp);
  assert.equal(raw.schemaVersion, 4);
  ok("v3 数据自动补齐 v4 字段，schemaVersion=4");
  // 旧数据里的草稿需求不能发起拆分会话（拆任务门；校验先于工作区 / 宿主网关）
  await fails(() => service.sessionStart({ projectId: 7, kind: "breakdown", requirementCodes: ["REQ-001"] }), /尚未定稿（草稿），确认后才能拆分/, "草稿需求不能发起拆分");
}

await fs.rm(tmp, { force: true });
await fs.rm(home, { force: true, recursive: true });
console.log("\n全部通过 ✅  (临时数据已清理)");
