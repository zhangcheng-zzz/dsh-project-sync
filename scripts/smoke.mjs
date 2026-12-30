// 服务层冒烟（v0.8 · 双文本文档）：临时数据文件跑通
//   建项目+绑定 → 固定概览 + 无分类其他文档 → 任务直接执行 / 阻塞
//   → 主任务 → 子任务（直接生效、仅两级、依赖排队、平均推进与状态自动汇总、重开回退、主任务保护）
//   → 文档双文本（业务正文 content + 实现链路附卷 implContent，同版留档、回滚与清空）
//   → 任务结束点审核（新建独立审核会话，不复用任务会话）→ 审核结论 → 验收 → 工具 / 命令 / 迁移 / 定位。
// 数据文件与工作区注册表（DSH_HOME 固件）均指向临时目录，不触碰本机真实数据。
// 运行：node scripts/smoke.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createService, registerTools, defaultStore, runPmCommand, SKILLS, PROMPT_SECTION_TEXT, parseResultContent } from "../index.js";

const repoRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const wsParent = path.dirname(repoRoot);
const tmp = path.join(os.tmpdir(), `dps-smoke-${process.pid}.json`);
await fs.rm(tmp, { force: true });
const home = path.join(os.tmpdir(), `dps-smoke-home-${process.pid}`);
await fs.rm(home, { force: true, recursive: true });
await fs.mkdir(path.join(home, "storages"), { recursive: true });
await fs.writeFile(
  path.join(home, "storages", "workspace.json"),
  JSON.stringify({ tables: { workspaces: {
    "ws-plugin": { title: "dsh_plugin", path: wsParent },
    "ws-sync": { title: "dsh-project-sync", path: repoRoot },
    "ws-cleanup": { title: "cleanup-ws", path: repoRoot },
    "ws-other": { title: "other-ws", path: repoRoot }
  } } }, null, 2)
);
process.env.DSH_HOME = home;
const service = createService({ file: tmp, deviceName: "本机" });
const ok = (name) => console.log("  ✓", name);
const step = (s) => console.log("\n" + s);
const fails = async (fn, re, label) => {
  try { await fn(); } catch (error) { assert.match(error.message, re, label); return error.message; }
  throw new Error("应当失败：" + label);
};

step("① 建项目 + 绑定本机工作区 + 概览模板");
const { project, binding } = await service.projectCreate({
  code: "SMK", name: "冒烟项目", description: "smoke",
  bind: { deviceName: "本机", dshWorkspaceName: "dsh_plugin" }
});
assert.equal(project.code, "SMK");
assert.ok(binding && binding.dshWorkspaceName === "dsh_plugin");
let bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.docs.length, 1, "自动生成概览文档");
assert.deepEqual(bundle.stage.steps.map((s) => s.key), ["docs", "tasks", "reviews"], "主流程 3 步：概览文档 → 任务执行 → 审核验收");
assert.equal(bundle.stage.current, "docs");
assert.equal(bundle.requirements.length, 0, "不再暴露需求 / 模块 / 阶段 / 规范 / 拆分方案");
assert.equal(bundle.modules.length, 0);
assert.equal(bundle.proposals.length, 0);
const overview = bundle.docs[0];
assert.equal(overview.isOverview, true, "项目固定一篇概览文档（isOverview 标记）");
assert.equal("category" in overview, false, "文档没有分类字段");
assert.match(overview.content, /## 项目规则/);
assert.match(overview.content, /## 文档索引/);
ok("概览模板简短（简介 / 规则 / 文档索引），无分类，3 步主流程");

step("② 文档：自由格式、无分类，新建 / 更新留版；概览固定不可删除");
const overviewText = "# 冒烟项目\n\n## 项目简介\n冒烟项目\n\n## 项目规则\n- 其他文档按需读取\n\n## 文档索引\n- 部署说明（给 AI）\n";
await service.docUpdate({ id: overview.id, patch: { content: overviewText, status: "published" } });
const small = await service.docCreate({ projectId: project.id, title: "部署说明", content: "# 部署\n自由格式内容" });
assert.equal(small.doc.code, "DOC-002");
assert.equal(small.doc.isOverview, false);
assert.equal("category" in small.doc, false, "新建文档不带分类");
await fails(() => service.docDelete({ id: overview.id }), /概览文档固定存在/, "概览文档不可删除");
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.docs.length, 2);
assert.equal(bundle.stage.steps[0].done, true);
ok("概览 + 其他文档，文档步完成");
// 输入框 @ 文档引用：按会话目录定位绑定项目，只返回元数据（正文仍由 pm_get_doc 读取）
const docRefs = await service.docReferenceList({ cwd: wsParent });
assert.equal(docRefs.located, true, "按工作区目录定位绑定项目");
assert.equal(docRefs.project.code, "SMK");
assert.equal(docRefs.docs.length, 2);
assert.ok(docRefs.docs.some((d) => d.code === overview.code && d.isOverview === true));
assert.ok(docRefs.docs.some((d) => d.code === small.doc.code && d.title === "部署说明" && d.isOverview === false));
assert.ok(docRefs.docs.every((d) => !("content" in d)), "@ 文档引用清单只返回元数据，不返回正文");
const docRefsByProject = await service.docReferenceList({ projectCode: "SMK" });
assert.equal(docRefsByProject.located, true);
assert.equal(docRefsByProject.docs.length, 2);
const noDocRefs = await service.docReferenceList({});
assert.equal(noDocRefs.located, false, "无目录 / 无项目时不返回文档引用");
assert.deepEqual(noDocRefs.docs, []);
ok("@ 文档引用清单：按工作区绑定项目定位，元数据可列举");

step("②-b 双文本文档：content 业务正文 + implContent 实现链路附卷（同版留档 / 回滚 / 清空）");
const dual = await service.docCreate({
  projectId: project.id, title: "营销规则", content: "业务正文 v1",
  implContent: "实现链路 v1"
});
assert.equal(dual.doc.code, "DOC-003");
assert.equal(dual.doc.implContent, "实现链路 v1", "新建文档可带实现链路附卷");
await service.docUpdate({ id: dual.doc.id, patch: { content: "业务正文 v2", implContent: "实现链路 v2" } });
let revs = await service.docRevisions({ id: dual.doc.id });
assert.equal(revs.revisions.length, 1, "业务正文与附卷一起改动只留一版");
assert.equal(revs.revisions[0].implContent, "实现链路 v2", "文档历史同时保存实现链路附卷");
await service.docUpdate({ id: dual.doc.id, patch: { content: "业务正文 v3", implContent: "实现链路 v3" } });
revs = await service.docRevisions({ id: dual.doc.id });
assert.equal(revs.revisions.length, 2);
const rolled = await service.docRollback({ id: dual.doc.id, revision: revs.revisions[1].revision });
assert.equal(rolled.doc.content, "业务正文 v2");
assert.equal(rolled.doc.implContent, "实现链路 v2", "回滚同时恢复业务正文与实现链路");
await service.docUpdate({ id: dual.doc.id, patch: { content: "业务正文 v3", implContent: "实现链路 v3" } });
const cleared = await service.docUpdate({ id: dual.doc.id, patch: { implContent: "" } });
assert.equal(cleared.doc.implContent, "", "implContent 传空 = 清空附卷，回到单文本");
assert.equal(cleared.doc.content, "业务正文 v3", "只改附卷不影响业务正文");
await service.docUpdate({ id: dual.doc.id, patch: { implContent: "实现链路 v3" } });
ok("双文本新建 / 同版留档 / 回滚一起恢复 / 清空附卷回到单文本");

step("②-c 文档垃圾箱：软删除移入垃圾箱 / 垃圾箱查看 / 恢复 / 彻底删除");
const trashParent = await service.docCreate({ projectId: project.id, title: "待删除文档", content: "# 待删除文档\n正文 v1" });
const trashChild = await service.docCreate({ projectId: project.id, title: "待删除子文档", parentId: trashParent.doc.id, content: "子文档正文" });
await service.docUpdate({ id: trashParent.doc.id, patch: { content: "# 待删除文档\n正文 v2" } });
assert.equal(trashParent.doc.deletedAt, null, "新建文档默认不在垃圾箱");
const moved = await service.docDelete({ id: trashParent.doc.id });
const trashPair = [trashParent.doc.id, trashChild.doc.id].sort((a, b) => a - b);
assert.deepEqual(moved.removed.slice().sort((a, b) => a - b), trashPair, "删除父文档时连同子文档移入垃圾箱");
assert.ok(moved.deletedAt, "移入垃圾箱返回删除时间");
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.docs.length, 3, "活跃文档列表不含垃圾箱文档");
assert.equal(bundle.trashDocs.length, 2, "垃圾箱单独返回已删除文档（含子文档）");
assert.ok(bundle.trashDocs.every((d) => d.deletedAt === moved.deletedAt && typeof d.content === "string"), "垃圾箱文档带删除时间与正文，供只读预览");
assert.equal(bundle.trashDocs.some((d) => d.code === overview.code), false, "概览不在垃圾箱");
const refsAfterTrash = await service.docReferenceList({ projectCode: "SMK" });
assert.equal(refsAfterTrash.docs.length, 3, "@ 文档引用排除垃圾箱文档");
await fails(() => service.docUpdate({ id: trashParent.doc.id, patch: { content: "x" } }), /在垃圾箱中/, "垃圾箱文档不可更新");
await fails(() => service.docRevisions({ id: trashParent.doc.id }), /在垃圾箱中/, "垃圾箱文档不读版本历史");
await fails(() => service.docRollback({ id: trashParent.doc.id, revision: 1 }), /在垃圾箱中/, "垃圾箱文档不可回滚");
await fails(() => service.sessionStart({ projectId: project.id, kind: "doc", docCode: trashParent.doc.code }), /未找到文档/, "垃圾箱文档不可发起文档会话");
await fails(() => service.docDelete({ id: trashParent.doc.id }), /在垃圾箱中/, "重复移入垃圾箱被拒绝");
await fails(() => service.docCreate({ projectId: project.id, title: "挂到垃圾箱下", parentId: trashParent.doc.id }), /父文档在垃圾箱中/, "不能挂到垃圾箱文档下");
await fails(() => service.docPurge({ id: dual.doc.id }), /只能彻底删除垃圾箱中的文档/, "未删除文档不能彻底删除");
await fails(() => service.docRestore({ id: dual.doc.id }), /不在垃圾箱中/, "未删除文档不能从垃圾箱恢复");
await fails(() => service.docPurge({ id: overview.id }), /概览文档固定存在/, "概览不可彻底删除");
// 恢复子文档时连同垃圾箱中的父文档一起恢复，避免恢复出的子文档藏在已删除父文档下
let restored = await service.docRestore({ id: trashChild.doc.id });
assert.deepEqual(restored.restored.slice().sort((a, b) => a - b), trashPair, "恢复子文档连同父文档一起恢复");
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.docs.length, 5);
assert.equal(bundle.trashDocs.length, 0);
let trashRevs = await service.docRevisions({ id: trashParent.doc.id });
assert.equal(trashRevs.revisions.length, 1, "移入垃圾箱保留版本历史");
assert.match(trashRevs.revisions[0].content, /正文 v2/, "恢复后可继续查看删除前的历史版本");
// 再次删除后恢复父文档，连同同批移入垃圾箱的子文档一起恢复
await service.docDelete({ id: trashParent.doc.id });
restored = await service.docRestore({ id: trashParent.doc.id });
assert.deepEqual(restored.restored.slice().sort((a, b) => a - b), trashPair, "恢复父文档连同同批子文档一起恢复");
// 再删除：先单独彻底删除子文档，再彻底删除父文档
await service.docDelete({ id: trashParent.doc.id });
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.trashDocs.length, 2);
const purgedChild = await service.docPurge({ id: trashChild.doc.id });
assert.deepEqual(purgedChild.removed, [trashChild.doc.id], "垃圾箱内可单独彻底删除子文档");
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.docs.length, 3);
assert.equal(bundle.trashDocs.length, 1);
assert.equal(bundle.trashDocs[0].id, trashParent.doc.id);
const purgedParent = await service.docPurge({ id: trashParent.doc.id });
assert.deepEqual(purgedParent.removed, [trashParent.doc.id], "再彻底删除父文档");
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.docs.length, 3, "彻底删除后活跃文档保持 3 篇");
assert.equal(bundle.trashDocs.length, 0, "彻底删除后垃圾箱清空");
const storeAfterPurge = JSON.parse(await fs.readFile(tmp, "utf8"));
assert.equal(storeAfterPurge.docs.some((d) => trashPair.includes(d.id)), false, "彻底删除从存储移除文档");
assert.equal(storeAfterPurge.docRevisions.some((r) => trashPair.includes(r.docId)), false, "彻底删除同步清除文档历史版本");
await fails(() => service.docDelete({ id: trashParent.doc.id }), /未找到文档/, "彻底删除后不可再操作");
ok("移入垃圾箱（含子文档）→ 活跃列表与 @ 引用排除 → 恢复保留历史 → 彻底删除文档与历史版本");

step("③ 任务：按需执行；依赖阻塞与认领");
const t1 = await service.taskCreate({ projectId: project.id, title: "初始化仓库", detail: "建立目录与 README", priority: "P1" });
const t2 = await service.taskCreate({ projectId: project.id, title: "编写排查手册", detail: "按模板写手册", priority: "P2", dependsOn: ["TASK-001"] });
const id1 = t1.task.id;
const id2 = t2.task.id;
bundle = await service.projectOpen({ id: project.id });
assert.deepEqual(bundle.tasks.find((t) => t.id === id2).blockedBy, ["TASK-001"]);
assert.equal(bundle.summary.readyTasks.includes("TASK-001"), true);
assert.equal(bundle.summary.readyTasks.includes("TASK-002"), false);
await fails(() => service.taskUpdate({ id: id2, patch: { claim: true } }), /被阻塞/, "被阻塞任务不能认领");
const claimed = await service.taskUpdate({ id: id1, patch: { claim: true } });
assert.equal(claimed.task.status, "doing");
await service.taskUpdate({ id: id1, patch: { handoff: "已完成 / 自测通过", status: "review" } });
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.tasks.find((t) => t.id === id1).status, "review");
ok("普通任务认领 → 交接 → review；依赖阻塞生效");

step("④ 主任务 → 子任务（子任务模式）：直接生效、依赖排队、汇总与保护");
const big = await service.taskCreate({ projectId: project.id, title: "大任务：搭建监控体系", detail: "范围较大需要子任务" });
const bigId = big.task.id;
const createdSubs = await service.taskCreateSubtasks({
  parentTaskId: bigId, note: "先采集，再告警，最后看板",
  items: [
    { title: "指标采集", detail: "采集基础指标", priority: "P1", estHours: 10 },
    { title: "告警规则", detail: "配置告警", priority: "P1", estHours: 1 },
    { title: "监控看板", detail: "汇总看板", priority: "P2", estHours: 1 }
  ]
});
assert.equal(createdSubs.children.length, 3, "一次创建 3 个子任务");
assert.equal(createdSubs.children.every((c) => !("splitPending" in c) && !("splitStatus" in c)), true, "子任务不再带拆分审批字段，直接生效");
bundle = await service.projectOpen({ id: project.id });
const bigKids = bundle.tasks.filter((t) => t.parentTaskId === bigId);
assert.equal(bigKids.length, 3);
const [k1, k2, k3] = bigKids.sort((a, b) => a.id - b.id);
let bigNow = bundle.tasks.find((t) => t.id === bigId);
assert.equal(bigNow.splitStatus, undefined, "拆分字段已移除");
assert.equal(bigNow.status, "todo", "子任务全待开始时主任务为待开始");
assert.equal(bigNow.progress, 0);
assert.deepEqual(bigNow.subtaskSummary.counts, { todo: 3, doing: 0, review: 0, done: 0, cancelled: 0 });
assert.equal("pendingSplits" in bundle.summary, false, "总览不再有待审批拆分");
assert.equal(bundle.summary.readyTasks.includes(k1.code), true, "子任务创建后直接可开工");
await fails(() => service.taskCreateSubtasks({ parentTaskId: bigId, items: [{ title: "重复创建" }] }), /已有 3 个子任务/, "同一主任务不可重复批量创建子任务");
await fails(() => service.taskCreate({ projectId: project.id, title: "孙子任务", parentTaskId: k1.id }), /子任务下不能再建子任务/, "仅支持主任务 → 子任务两级");
await fails(() => service.taskCreateSubtasks({ parentTaskId: k1.id, items: [{ title: "孙子任务" }] }), /本身是子任务/, "子任务下不可再创建子任务");
await service.taskUpdate({ id: k2.id, patch: { dependsOn: [k1.id] } });
await service.taskUpdate({ id: k3.id, patch: { dependsOn: [k2.id] } });
await fails(() => service.taskUpdate({ id: k1.id, patch: { dependsOn: [k3.id] } }), /环形依赖/, "环检测");
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.summary.readyTasks.includes(k1.code), true, "无依赖的第一个子任务可开工");
assert.equal(bundle.summary.readyTasks.includes(k2.code), false, "后续子任务按依赖排队");
assert.deepEqual(bundle.tasks.find((t) => t.id === k2.id).blockedBy, [k1.code]);
await fails(() => service.taskUpdate({ id: bigId, patch: { claim: true } }), /包含 3 个子任务，不能直接认领/, "含子任务的主任务不能直接认领");
await fails(() => service.taskUpdate({ id: bigId, patch: { progress: 50 } }), /进度由子任务自动汇总/, "主任务进度不可手改");
await fails(() => service.taskUpdate({ id: bigId, patch: { status: "done" } }), /状态由子任务自动汇总/, "主任务状态不可手改");
const c1 = await service.taskUpdate({ id: k1.id, patch: { claim: true } });
assert.equal(c1.task.status, "doing");
await service.taskUpdate({ id: k1.id, patch: { status: "done" } });
bundle = await service.projectOpen({ id: project.id });
bigNow = bundle.tasks.find((t) => t.id === bigId);
assert.equal(bigNow.status, "doing");
assert.equal(bigNow.progress, 33, "平均推进按子任务 progress 简单平均（1/3 完成，不受 estHours 影响）");
assert.equal(bigNow.subtaskSummary.done, 1);
assert.equal(bigNow.subtaskSummary.total, 3);
assert.equal(bundle.summary.readyTasks.includes(k2.code), true, "前序子任务完成后下一个子任务解锁");
await service.taskUpdate({ id: k2.id, patch: { claim: true } });
await service.taskUpdate({ id: k2.id, patch: { status: "done" } });
bundle = await service.projectOpen({ id: project.id });
bigNow = bundle.tasks.find((t) => t.id === bigId);
assert.equal(bigNow.progress, 67);
assert.equal(bigNow.status, "doing");
await service.taskUpdate({ id: k3.id, patch: { status: "done" } });
bundle = await service.projectOpen({ id: project.id });
bigNow = bundle.tasks.find((t) => t.id === bigId);
assert.equal(bigNow.status, "done", "全部子任务完成后主任务自动汇总为已完成");
assert.equal(bigNow.progress, 100);
assert.ok(bigNow.doneAt, "主任务完成时间随汇总写入");
// 重开子任务：主任务从已完成回退到进行中，进度随之下降；重新完成后再恢复 done
await service.taskUpdate({ id: k2.id, patch: { status: "todo", progress: 0 } });
bundle = await service.projectOpen({ id: project.id });
bigNow = bundle.tasks.find((t) => t.id === bigId);
assert.equal(bigNow.status, "doing", "重开子任务后主任务回退为进行中");
assert.equal(bigNow.progress, 67);
assert.equal(bigNow.doneAt, null);
await service.taskUpdate({ id: k2.id, patch: { status: "done" } });
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.tasks.find((t) => t.id === bigId).status, "done");
ok("子任务直接生效 / 仅两级 / 依赖排队 / 平均推进与状态自动汇总 / 重开回退 / 主任务保护");

step("⑤ 审核：任务结束后发起，审核记录 + 新建独立审核会话（不复用任务会话）");
const createdSessions = [];
service.attachHostGateway(async (namespace, method, args) => {
  if (namespace === "session" && method === "create") {
    const id = "sess-new-" + (createdSessions.length + 1);
    createdSessions.push({ id, args });
    return { sessionId: id };
  }
  throw new Error("unexpected gateway call");
});
const wakes = [];
service.attachActionWaker(async (job) => { wakes.push(job); return { accepted: true }; });
const taskSession = await service.sessionStart({ projectId: project.id, kind: "execute", taskCode: "TASK-001" });
assert.equal(taskSession.available, true);
assert.equal(taskSession.started, true, "执行默认直接执行");
assert.equal(taskSession.action.kind, "execute");
assert.equal(taskSession.action.startMode, "auto");
assert.equal("prompt" in taskSession, false, "不再返回预填提示词");
const taskSessionId = taskSession.sessionId;
assert.match(service.actionPromptText(taskSessionId), /execute\.md/, "流程文件由系统提示按会话注入");
assert.match(service.actionPromptText(taskSessionId), /TASK-001/);
assert.equal(wakes.length, 1, "直接执行以插件来源通知唤醒");
const doneReview = await service.reviewStart({ projectId: project.id, taskId: id1, type: "working-tree", createdBy: "user", cwd: wsParent });
assert.equal(doneReview.review.status, "requested");
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.tasks.find((t) => t.id === id1).status, "review", "发起审核不改写任务验收状态");
assert.equal(bundle.tasks.find((t) => t.id === id1).activeReview.code, doneReview.review.code, "任务带进行中审核");
assert.equal(bundle.summary.openReviews.some((r) => r.code === doneReview.review.code), true, "未关闭审核包含刚发起的审核");
const doneReviewAgain = await service.reviewStart({ projectId: project.id, taskId: id1, type: "working-tree", createdBy: "user", cwd: wsParent });
assert.equal(doneReviewAgain.created, false, "同任务同类型审核幂等");
assert.equal(doneReviewAgain.review.code, doneReview.review.code);
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.reviews.filter((r) => r.taskId === id1 && r.type === "working-tree").length, 1, "重复发起不新增审核记录");
const reviewSession = await service.sessionStart({ projectId: project.id, kind: "review", reviewCode: doneReview.review.code, taskCode: "TASK-001" });
assert.equal(reviewSession.available, true);
assert.notEqual(reviewSession.sessionId, taskSessionId, "审核会话必须是新会话，不能复用任务执行会话");
assert.equal(reviewSession.started, true, "审核默认直接执行");
assert.match(service.actionPromptText(reviewSession.sessionId), /review\.md/, "审核流程文件由系统提示注入");
assert.equal(createdSessions.length, 2);
bundle = await service.projectOpen({ id: project.id });
const runningReview = bundle.reviews.find((r) => r.code === doneReview.review.code);
assert.equal(runningReview.status, "running", "审核会话创建后审核记录进入审核中");
assert.deepEqual(runningReview.reviewSessionIds, [reviewSession.sessionId], "审核记录关联已新建的审核会话");
assert.equal(bundle.tasks.find((t) => t.id === id1).activeReview.status, "running");
// 审核报告 → 通过 → 任务待验收；不通过 → 任务回到进行中
const report = await service.reviewReport({ code: doneReview.review.code, projectId: project.id, verdict: "pass", conformance: "yes", findings: [], summary: "符合任务说明" });
assert.equal(report.review.status, "passed");
assert.equal(report.task.status, "review");
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.tasks.find((t) => t.id === id1).activeReview, null, "审核出结论后不再显示审核中");
const decide = await service.reviewDecide({ id: doneReview.review.id, action: "accept" });
assert.equal(decide.review.status, "closed");
assert.equal(decide.task.status, "done");
const doneTaskReview = await service.reviewStart({ projectId: project.id, taskId: id1, type: "working-tree", createdBy: "user", cwd: wsParent });
const failReport = await service.reviewReport({ code: doneTaskReview.review.code, projectId: project.id, verdict: "fail", findings: [{ severity: "major", category: "bug", title: "缺少异常处理" }], summary: "需修复" });
assert.equal(failReport.task.status, "doing", "不通过自动回到进行中");
// 超过 30 分钟的审核不再作为审核中占用入口：读取时推导为过期，重新发起时落库 stale 并允许新审核
const staleCandidate = await service.reviewStart({ projectId: project.id, taskId: id1, type: "working-tree", createdBy: "user", cwd: wsParent });
const rawStore = JSON.parse(await fs.readFile(tmp, "utf8"));
rawStore.reviews.find((r) => r.code === staleCandidate.review.code).startedAt = new Date(Date.now() - 31 * 60 * 1000).toISOString();
await fs.writeFile(tmp, JSON.stringify(rawStore, null, 2));
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.tasks.find((t) => t.id === id1).activeReview, null, "过期审核不再派生审核中");
assert.equal(bundle.reviews.find((r) => r.code === staleCandidate.review.code).stale, true);
assert.equal(bundle.summary.openReviews.some((r) => r.code === staleCandidate.review.code), false, "过期审核不计入未关闭");
const restartedReview = await service.reviewStart({ projectId: project.id, taskId: id1, type: "working-tree", createdBy: "user", cwd: wsParent });
assert.equal(restartedReview.created, true, "过期审核不阻塞重新发起");
assert.notEqual(restartedReview.review.code, staleCandidate.review.code);
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.reviews.find((r) => r.code === staleCandidate.review.code).status, "stale", "重新发起时把过期记录落库为 stale");
assert.equal(bundle.tasks.find((t) => t.id === id1).activeReview.code, restartedReview.review.code);
await service.reviewReport({ code: restartedReview.review.code, projectId: project.id, verdict: "fail", findings: [], summary: "超时重开测试后关闭" });
// 审核页「审核未提交代码」固定入口：不选任务、不关联任务，固定审核当前工作区改动，不改任务状态
const beforeTasklessSessions = createdSessions.length;
const taskSnapshot = (b) => b.tasks.map((t) => `${t.code}:${t.status}:${t.activeReview ? t.activeReview.code : ""}`).join("|");
bundle = await service.projectOpen({ id: project.id });
const tasksBeforeTaskless = taskSnapshot(bundle);
// 变更集快照用隔离的临时 git 仓库验证，不依赖工作区当前有没有未提交改动
const snapCwd = path.join(os.tmpdir(), `dps-smoke-snap-${process.pid}`);
await fs.rm(snapCwd, { force: true, recursive: true });
await fs.mkdir(snapCwd, { recursive: true });
const snapGit = (args) => execFileSync("git", args, { cwd: snapCwd, stdio: "ignore", windowsHide: true });
snapGit(["init", "-q"]);
await fs.writeFile(path.join(snapCwd, "tracked.txt"), "v1\n");
snapGit(["add", "tracked.txt"]);
snapGit(["-c", "user.name=smoke", "-c", "user.email=smoke@example.invalid", "-c", "commit.gpgsign=false", "commit", "-qm", "init"]);
await fs.writeFile(path.join(snapCwd, "tracked.txt"), "v2\n");
await fs.writeFile(path.join(snapCwd, "untracked-smoke.txt"), "new\n");
const wsReview = await service.reviewStart({ projectId: project.id, type: "working-tree", createdBy: "user", cwd: snapCwd });
assert.equal(wsReview.created, true);
assert.equal(wsReview.task, null, "未提交代码固定入口不选择、不关联任务");
assert.equal(wsReview.review.taskId, null);
assert.equal(wsReview.review.type, "working-tree");
assert.equal(wsReview.review.changeSet.available, true, "固定入口审核当前工作区未提交代码并生成 git 变更集快照");
assert.ok(wsReview.review.changeSet.files.some((f) => f.path === "tracked.txt"), "已跟踪文件改动在快照内");
assert.ok(wsReview.review.changeSet.files.some((f) => f.path === "untracked-smoke.txt"), "未跟踪文件也在快照内");
const wsReviewAgain = await service.reviewStart({ projectId: project.id, type: "working-tree", createdBy: "user", cwd: repoRoot });
assert.equal(wsReviewAgain.created, false, "当前工作区进行中的未提交代码审核幂等");
assert.equal(wsReviewAgain.review.code, wsReview.review.code);
bundle = await service.projectOpen({ id: project.id });
const wsReviewInBundle = bundle.reviews.find((r) => r.code === wsReview.review.code);
assert.equal(wsReviewInBundle.taskId, null);
assert.equal(wsReviewInBundle.taskCode, null);
assert.equal(wsReviewInBundle.stale, false);
assert.equal(bundle.summary.openReviews.some((r) => r.code === wsReview.review.code && r.taskCode === null), true, "未关闭审核包含当前工作区固定审核");
assert.equal(taskSnapshot(bundle), tasksBeforeTaskless, "不关联任务的审核不改变任何任务的状态或审核中标记");
// 任务审核与当前工作区审核是两条独立范围：同类型互不占用
const sameTypeTaskReview = await service.reviewStart({ projectId: project.id, taskId: id1, type: "working-tree", createdBy: "user", cwd: repoRoot });
assert.equal(sameTypeTaskReview.created, true, "任务审核与当前工作区审核互不占用");
assert.notEqual(sameTypeTaskReview.review.code, wsReview.review.code);
await service.reviewReport({ code: sameTypeTaskReview.review.code, projectId: project.id, verdict: "fail", findings: [], summary: "任务维度测试后关闭" });
// 会话：不传 taskCode → 固定 review-workspace.md 提示词；创建后记录关联并进入 running
const wsReviewSession = await service.sessionStart({ projectId: project.id, kind: "review", reviewCode: wsReview.review.code });
assert.equal(wsReviewSession.available, true);
assert.equal(createdSessions.length, beforeTasklessSessions + 1);
assert.match(service.actionPromptText(wsReviewSession.sessionId), /review-workspace\.md/, "无任务审核注入 review-workspace 流程");
assert.doesNotMatch(service.actionPromptText(wsReviewSession.sessionId), /TASK-\d+/, "固定审核动作不包含任务号");
assert.equal(wsReviewSession.title, `审核会话 · ${wsReview.review.code}`);
bundle = await service.projectOpen({ id: project.id });
let wsReviewNow = bundle.reviews.find((r) => r.code === wsReview.review.code);
assert.equal(wsReviewNow.status, "running");
assert.deepEqual(wsReviewNow.reviewSessionIds, [wsReviewSession.sessionId]);
// 报告：未关联任务时不改任务状态，也不允许按任务验收 / 打回
const wsReport = await service.reviewReport({
  code: wsReview.review.code, projectId: project.id, verdict: "fail",
  findings: [
    { severity: "major", category: "bug", file: "client.js", line: 1, title: "示例问题", detail: "验证未提交代码审核不联动任务" },
    { severity: "minor", category: "scope", title: "示例额外改动" }
  ],
  summary: "存在额外问题，整体流程待验证"
});
assert.equal(wsReport.task, null);
assert.equal(wsReport.review.status, "failed");
assert.equal(wsReport.hints.some((h) => /未关联任务/.test(h)), true);
assert.equal(wsReport.review.findings.length, 2);
bundle = await service.projectOpen({ id: project.id });
assert.equal(taskSnapshot(bundle), tasksBeforeTaskless, "未关联任务审核出结论后任务状态不变");
await fails(() => service.reviewDecide({ id: wsReview.review.id, action: "reject", note: "打回" }), /未关联任务的审核不支持/, "未关联任务审核不能打回任务");
await fails(() => service.reviewDecide({ id: wsReview.review.id, action: "accept" }), /未关联任务的审核不支持/, "未关联任务审核不能验收任务");
await service.reviewDecide({ id: wsReview.review.id, action: "close" });
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.reviews.find((r) => r.code === wsReview.review.code).status, "closed");
const wsReviewCode = wsReview.review.code;
ok("审核记录 + 新建独立审核会话 + 审核联动与验收；未提交代码固定审核（不选任务 / 不改任务状态 / 固定提示词）");

step("⑤-b 审核新流程 + 人工审核：点审核只建待发送会话，AI 落库才显示审核中；人工查看结果给结论");
const freshTask = await service.taskCreate({ projectId: project.id, title: "调研报告", detail: "调研性任务，结果给人看" });
const freshId = freshTask.task.id;
await service.taskUpdate({ id: freshId, patch: { status: "review", progress: 100 } });
const reviewsBeforeFresh = (await service.projectOpen({ id: project.id })).reviews.length;
const sessionsBeforeFresh = createdSessions.length;
const pendingReviewSession = await service.sessionStart({ projectId: project.id, kind: "review", taskCode: freshTask.task.code, startMode: "wait" });
assert.equal(pendingReviewSession.available, true);
assert.equal(pendingReviewSession.reused, false);
assert.equal(pendingReviewSession.started, false, "等输入模式不自动开始");
assert.equal(pendingReviewSession.action.startMode, "wait");
assert.equal(createdSessions.length, sessionsBeforeFresh + 1);
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.reviews.length, reviewsBeforeFresh, "等输入模式发送前不落库审核记录");
assert.equal(bundle.tasks.find((t) => t.id === freshId).activeReview, null, "发送前任务不显示审核中");
assert.equal(bundle.tasks.find((t) => t.id === freshId).status, "review", "任务保持待验收");
assert.equal(bundle.sessions.find((s) => s.sessionId === pendingReviewSession.sessionId).state, "pending");
const pendingAgain = await service.sessionStart({ projectId: project.id, kind: "review", taskCode: freshTask.task.code, startMode: "wait" });
assert.equal(pendingAgain.reused, true, "存在待发送审核会话时复用原会话");
assert.equal(pendingAgain.sessionId, pendingReviewSession.sessionId);
assert.equal(createdSessions.length, sessionsBeforeFresh + 1, "复用待发送会话不重复新建");
const startedByPlugin = await service.activateAction(pendingReviewSession.sessionId, "user-send");
assert.equal(startedByPlugin.activated, true);
assert.ok(startedByPlugin.reviewCode, "首条用户消息触发插件落库审核记录");
const startedByAi = { review: { code: startedByPlugin.reviewCode } };
bundle = await service.projectOpen({ id: project.id });
const startedReview = bundle.reviews.find((r) => r.code === startedByPlugin.reviewCode);
assert.equal(startedReview.status, "running", "插件落库后审核进入审核中");
assert.deepEqual(startedReview.reviewSessionIds, [pendingReviewSession.sessionId], "审核记录关联当前审核会话");
assert.equal(bundle.tasks.find((t) => t.id === freshId).activeReview.code, startedReview.code, "发送后任务显示审核中");
assert.ok(bundle.tasks.find((t) => t.id === freshId).activeReview);
await service.reviewReport({ code: startedByAi.review.code, projectId: project.id, verdict: "pass", findings: [], summary: "审核通过" });
const secondReviewSession = await service.sessionStart({ projectId: project.id, kind: "review", taskCode: freshTask.task.code, startMode: "wait" });
assert.notEqual(secondReviewSession.sessionId, pendingReviewSession.sessionId, "审核完成后再次审核新建独立会话");
const secondActivated = await service.activateAction(secondReviewSession.sessionId, "user-send");
assert.equal(secondActivated.activated, true);
const secondReview = { review: { id: (await service.projectOpen({ id: project.id })).reviews.find((r) => r.code === secondActivated.reviewCode).id } };
await fails(() => service.reviewManualStart({ projectId: project.id, taskId: freshId }), /已有进行中的审核/, "审核进行中不能再开人工审核");
await fails(() => service.reviewStart({ projectId: project.id, taskId: freshId, type: "sessions", sessionIds: ["s1"], createdBy: "agent", cwd: wsParent }), /已有进行中的审核/, "同任务不能并行两条不同类型审核");
await service.reviewDecide({ id: secondReview.review.id, action: "close" });
const sessionsBeforeManual = createdSessions.length;
const manualStart = await service.reviewManualStart({ projectId: project.id, taskId: freshId });
assert.equal(manualStart.created, true);
assert.equal(manualStart.review.type, "manual");
assert.equal(manualStart.review.status, "running");
assert.equal(manualStart.review.changeSet.available, false, "人工审核不读取代码变更集");
assert.equal(createdSessions.length, sessionsBeforeManual, "人工审核不新建会话");
assert.equal(manualStart.review.reviewSessionIds.length, 0);
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.tasks.find((t) => t.id === freshId).activeReview.code, manualStart.review.code, "人工审核开始后任务显示审核中");
const rawManual = JSON.parse(await fs.readFile(tmp, "utf8"));
rawManual.reviews.find((r) => r.id === manualStart.review.id).startedAt = new Date(Date.now() - 31 * 60 * 1000).toISOString();
await fs.writeFile(tmp, JSON.stringify(rawManual, null, 2));
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.reviews.find((r) => r.id === manualStart.review.id).stale, false, "人工审核不参与 30 分钟超时");
assert.equal(bundle.tasks.find((t) => t.id === freshId).activeReview.code, manualStart.review.code, "人工审核超时仍显示审核中");
await fails(() => service.reviewReport({ code: manualStart.review.code, projectId: project.id, verdict: "pass" }), /人工审核记录/, "AI 不能提交人工审核结论");
const manualPass = await service.reviewManualReport({ id: manualStart.review.id, verdict: "pass" });
assert.equal(manualPass.review.status, "passed");
assert.equal(manualPass.review.verdict, "passed");
assert.equal(manualPass.review.summary, "", "人工审核不保存评论 / 审核意见");
assert.equal(manualPass.task.status, "done", "人工审核通过直接验收通过并完成任务");
assert.ok(manualPass.task.doneAt, "人工审核通过写入完成时间");
assert.equal(manualPass.task.progress, 100);
assert.equal(manualPass.task.reviewBlocks.some((b) => b.rev === manualStart.review.code && b.verdict === "passed"), true);
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.tasks.find((t) => t.id === freshId).activeReview, null, "人工审核通过后不再显示审核中");
const manualTask = await service.taskCreate({ projectId: project.id, title: "人工审核联动" });
await service.taskUpdate({ id: manualTask.task.id, patch: { claim: true } });
const manualDoingReview = await service.reviewManualStart({ projectId: project.id, taskId: manualTask.task.id });
const manualDoingPass = await service.reviewManualReport({ id: manualDoingReview.review.id, verdict: "pass" });
assert.equal(manualDoingPass.task.status, "done", "人工审核通过：进行中直接→已完成");
assert.equal(manualDoingPass.task.progress, 100);
await service.taskUpdate({ id: manualTask.task.id, patch: { status: "review" } });
const manualSecond = await service.reviewManualStart({ projectId: project.id, taskId: manualTask.task.id });
const manualFail = await service.reviewManualReport({ id: manualSecond.review.id, verdict: "fail" });
assert.equal(manualFail.task.status, "doing", "人工审核不通过：待验收 → 进行中");
assert.equal(manualFail.review.summary, "", "人工审核不通过同样不需要评论");
ok("点审核只建待发送会话 / 发送后 AI 落库才显示审核中 / 复用待发送会话 / 人工审核通过即完成、无意见输入与免超时");

step("⑥ Agent 工具（假 ctx 注册）：新工具集，旧需求 / 拆分方案 / 模块 / 阶段 / 规范工具已移除");
const defs = new Map();
registerTools({ tools: { register(t) { defs.set(t.name, t); return () => {}; } } }, service);
const names = [...defs.keys()].filter((n) => n.startsWith("pm_")).sort();
assert.deepEqual(names, [
  "pm_create_subtasks", "pm_create_task", "pm_get_context", "pm_get_doc", "pm_handoff", "pm_link_session",
  "pm_list_projects", "pm_review_report", "pm_review_start", "pm_session_read",
  "pm_set_dependencies", "pm_update_doc", "pm_update_task"
]);
// 工具执行会话用一个从工作台发起的执行会话（sessionStart 已登记）；直接在 agent 中发起的会话不关联
const exec = { agent: { id: taskSessionId } };
const run = (name, args) => defs.get(name).execute(args, exec);
let out = await run("pm_get_context", {});
assert.equal(out.matchedBy, "device");
assert.equal(out.stage.steps.length, 3);
assert.ok(Array.isArray(out.tasks) && out.overview && out.overview.content);
assert.ok(out.docs.every((d) => d.code && d.title && !("category" in d)), "文档清单不含分类");
// 按审核号读取审核记录（含变更集快照）；工具也可直接发起不关联任务的未提交代码审核
out = await run("pm_get_context", { reviewCode: wsReviewCode });
assert.equal(out.review.code, wsReviewCode);
assert.equal(out.review.taskId, null);
assert.equal(out.review.changeSet.available, true, "pm_get_context(reviewCode) 返回变更集快照");
out = await run("pm_review_start", {});
assert.equal(out.created, true);
assert.equal(out.task, null);
assert.equal(out.type, "working-tree");
assert.match(out.hint, /不关联任务/);
const toolReviewCode = out.review;
out = await run("pm_review_start", { type: "sessions", sessionIds: ["s1"] });
assert.match(out.error, /按会话记录审核需要 taskCode/);
out = await run("pm_review_report", { code: toolReviewCode, verdict: "pass", findings: [], summary: "未发现额外问题，整体流程正常" });
assert.equal(out.task, null);
assert.match(out.hint, /未关联任务/);
bundle = await service.projectOpen({ id: project.id });
await service.reviewDecide({ id: bundle.reviews.find((r) => r.code === toolReviewCode).id, action: "close" });
// 审核会话里的 AI 第一步调 pm_review_start：自动代入当前会话，任务随之显示审核中
const toolReviewSession = await service.sessionStart({ projectId: project.id, kind: "review", taskCode: freshTask.task.code });
out = await defs.get("pm_review_start").execute({ taskCode: freshTask.task.code, type: "working-tree" }, { agent: { id: toolReviewSession.sessionId } });
assert.equal(out.linkedSession, true, "pm_review_start 记入当前审核会话");
assert.equal(out.status, "running", "AI 第一步落库后审核进入审核中");
bundle = await service.projectOpen({ id: project.id });
assert.equal(bundle.tasks.find((t) => t.id === freshId).activeReview.code, out.review, "pm_review_start 后任务显示审核中");
assert.deepEqual(bundle.reviews.find((r) => r.code === out.review).reviewSessionIds, [toolReviewSession.sessionId]);
await service.reviewDecide({ id: bundle.reviews.find((r) => r.code === out.review).id, action: "close" });
let docOut = await run("pm_get_doc", { code: "overview" });
assert.equal(docOut.code, overview.code);
assert.equal("category" in docOut, false, "pm_get_doc 不返回分类");
// 双文本：默认只读业务正文，显式 withImpl 才返回实现链路附卷
docOut = await run("pm_get_doc", { code: dual.doc.code });
assert.equal(docOut.hasImpl, true, "文档元数据标明有实现链路附卷");
assert.equal("implContent" in docOut, false, "pm_get_doc 默认不返回实现链路附卷");
assert.equal(docOut.content, "业务正文 v3");
docOut = await run("pm_get_doc", { code: dual.doc.code, withImpl: true });
assert.equal(docOut.implContent, "实现链路 v3", "withImpl: true 返回实现链路附卷");
docOut = await run("pm_get_doc", { code: dual.doc.code, withContent: false, withImpl: true });
assert.equal("content" in docOut, false, "withContent: false 可只看实现链路附卷");
docOut = await run("pm_update_doc", { code: dual.doc.code, implContent: "实现链路 v4" });
assert.equal(docOut.hasImpl, true);
docOut = await run("pm_update_doc", { code: dual.doc.code, implAppend: "附卷尾巴" });
assert.equal(docOut.hasImpl, true);
docOut = await run("pm_get_doc", { code: dual.doc.code, withImpl: true });
assert.equal(docOut.implContent, "实现链路 v4\n附卷尾巴", "implAppend 追加到实现链路附卷末尾");
docOut = await run("pm_update_doc", { code: dual.doc.code, implContent: "" });
assert.equal(docOut.hasImpl, false, "implContent: \"\" 清空附卷");
docOut = await run("pm_update_doc", { code: "new", title: "双文本新文档", content: "业务", implContent: "链路" });
assert.equal(docOut.hasImpl, true, "新建文档时可同时写两个正文");
assert.equal(docOut.created, true);
docOut = await run("pm_get_context", {});
assert.ok(docOut.docs.some((d) => d.hasImpl === true), "pm_get_context 文档清单带 hasImpl 元数据");
const t3 = await service.taskCreate({ projectId: project.id, title: "对账任务" });
out = await run("pm_create_subtasks", { parentCode: t3.task.code, note: "两步", items: "第一步 | 导出 |\n第二步 | 复核 | 第一步" });
assert.equal(out.created.length, 2);
assert.equal(out.pendingApproval, undefined, "子任务不再有审批标记");
assert.equal(out.created[1].dependsOn.includes(out.created[0].code), true, "行内依赖解析");
const childCode = out.created[0].code;
out = await run("pm_update_task", { code: childCode, claim: true });
assert.equal(out.error, undefined, "子任务创建后可直接认领");
assert.equal(out.updated.status, "doing");
out = await run("pm_create_subtasks", { parentCode: t3.task.code, items: "重复 | 不应创建" });
assert.match(out.error, /已有 2 个子任务/, "已有子任务时拒绝重复创建");
out = await run("pm_set_dependencies", { code: childCode, dependsOn: [] });
assert.equal(out.code, childCode);
out = await run("pm_update_doc", { code: "new", title: "临时文档", content: "hello" });
assert.equal(out.created, true);
assert.equal("category" in out, false, "pm_update_doc 新建文档不涉及分类");
const tempDocCode = out.code;
out = await run("pm_update_doc", { code: tempDocCode, append: " more" });
assert.equal(out.code, tempDocCode);
// 会话纪要只登记从工作台发起的会话：直接在 agent 中发起的会话不关联（也不从工作区清单里猜一个）
const directSessionId = "sess-agent-direct";
const sessionsBeforeDirect = (await service.projectOpen({ id: project.id })).sessions.length;
const directLink = await defs.get("pm_link_session").execute(
  { summary: "直接在 agent 里发起的会话" },
  { agent: { id: directSessionId } }
);
assert.equal(directLink.linked, false);
assert.equal(directLink.skipped, true, "直接 agent 会话的 pm_link_session 返回 skipped");
assert.match(directLink.reason, /不是从工作台发起/);
assert.equal((await service.projectOpen({ id: project.id })).sessions.length, sessionsBeforeDirect, "直接 agent 会话不会新增会话记录");
await fails(
  () => service.sessionLink({ projectId: project.id, sessionId: directSessionId, summary: "绕过工具直接写纪要" }),
  /只有从工作台发起的会话/,
  "sessionLink 只更新已登记的工作台会话，不新建记录"
);
assert.equal(typeof service.sessionMode, "undefined", "sessionMode 已移除：不再有设计 / 修复模式徽标与切换接口");
assert.equal(typeof service.workspaceSessions, "undefined", "不再对外提供工作区会话清单（workspace.sessions 已移除）");
assert.equal((await service.currentSession({ agent: {} })).sessionId, null, "当前会话只认 exec，不再回退到工作区最近会话");
assert.equal("mode" in defs.get("pm_link_session").parameters.properties, false, "pm_link_session 不再接受 mode");
out = await run("pm_link_session", { summary: "讨论 [[TASK-001]] 的执行结果" });
assert.equal(out.linked, true);
assert.equal(out.skipped, false);
assert.equal("mode" in out, false, "pm_link_session 返回不再带 mode");
assert.deepEqual(out.refs, ["TASK-001"]);
const linkedRecord = (await service.projectOpen({ id: project.id })).sessions.find((s) => s.sessionId === taskSessionId);
assert.equal(linkedRecord.summary, "讨论 [[TASK-001]] 的执行结果", "pm_link_session 只补充已登记的会话纪要");
assert.equal("mode" in linkedRecord, false, "会话记录不再写 mode 字段");
// 旧数据里残留的 mode 在读取项目包时被剥离，不再暴露设计 / 修复标记
const rawLegacyMode = JSON.parse(await fs.readFile(tmp, "utf8"));
rawLegacyMode.projectSessions.find((s) => s.sessionId === taskSessionId).mode = "design";
await fs.writeFile(tmp, JSON.stringify(rawLegacyMode, null, 2));
const legacyModeBundle = await service.projectOpen({ id: project.id });
assert.equal("mode" in legacyModeBundle.sessions.find((s) => s.sessionId === taskSessionId), false, "旧会话记录的 mode 字段读取时剥离");
// 按会话审核指定未登记会话时不补建会话记录
const auxTask = await service.taskCreate({ projectId: project.id, title: "按会话审核不补建记录" });
const sessionsBeforeReview = (await service.projectOpen({ id: project.id })).sessions.length;
const auxReview = await service.reviewStart({
  projectId: project.id, taskId: auxTask.task.id, type: "sessions",
  sessionIds: [directSessionId], createdBy: "user", cwd: wsParent
});
assert.equal(auxReview.created, true);
assert.equal((await service.projectOpen({ id: project.id })).sessions.length, sessionsBeforeReview, "按会话审核不自动补建会话记录");
await service.reviewDecide({ id: auxReview.review.id, action: "close" });
out = await run("pm_update_task", { code: "TASK-999" });
assert.match(out.error, /未找到任务/);
// 任务创建：只写标题 + 说明（可批量 + 依赖任务编号）；agent 不得自行置 done，完成由用户在工作台点「完成」
out = await run("pm_create_task", {
  items: [
    { title: "修复登录提示文案", detail: "改完即可，不需要执行会话" },
    { title: "补一条回归测试", detail: "覆盖登录提示", dependsOn: ["TASK-001"] }
  ]
});
assert.equal(out.created.length, 2);
assert.equal(out.created[0].status, "todo");
assert.ok(out.created.every((t) => t.code && t.title && !("priority" in t)));
out = await run("pm_update_task", { code: out.created[0].code, status: "done" });
assert.match(out.error, /由用户在工作台任务页点「完成」确认/, "agent 不得自行置 done");
bundle = await service.projectOpen({ id: project.id });
const newTask = bundle.tasks.find((t) => t.title === "修复登录提示文案");
assert.equal(newTask.status, "todo");
assert.equal(newTask.priority, "P2", "创建默认优先级 P2");
const completed = await service.taskUpdate({ id: newTask.id, patch: { status: "done" } });
assert.equal(completed.task.status, "done", "用户在工作台点「完成」可从未开始状态直接完成");
const talkSession = await service.sessionStart({ projectId: project.id, kind: "task" });
assert.equal(talkSession.available, true, "任务沟通会话可新建");
assert.equal(talkSession.started, false, "任务沟通默认等用户输入");
assert.match(service.actionPromptText(talkSession.sessionId), /playbooks[\\/]task\.md/, "任务沟通会话由系统提示注入 task.md");
const docsInitSession = await service.sessionStart({ projectId: project.id, kind: "docs-init" });
assert.equal(docsInitSession.available, true, "文档生成会话可新建");
assert.equal(docsInitSession.started, true, "初始化文档默认直接执行");
assert.match(service.actionPromptText(docsInitSession.sessionId), /playbooks[\\/]docs-init\.md/, "文档生成会话由系统提示注入 docs-init.md");
// 文档会话：单篇兼容 + 多篇文档一起沟通（按所选顺序去重，提示词列出全部目标文档）
const singleDocSession = await service.sessionStart({ projectId: project.id, kind: "doc", docCode: overview.code });
assert.equal(singleDocSession.available, true, "单篇文档会话可新建");
assert.equal(singleDocSession.started, false, "文档撰写默认等用户输入");
assert.match(service.actionPromptText(singleDocSession.sessionId), /doc\.md/, "文档会话由系统提示注入 doc.md");
assert.equal(singleDocSession.title, "文档会话 · DOC-001");
const multiDocSession = await service.sessionStart({ projectId: project.id, kind: "doc", docCode: overview.code, docCodes: [overview.code, small.doc.code, "DOC-001"] });
assert.equal(multiDocSession.available, true, "多篇文档会话可新建");
const multiDocPrompt = service.actionPromptText(multiDocSession.sessionId);
assert.match(multiDocPrompt, /playbooks[\\/]doc\.md/, "多篇文档会话由系统提示注入 doc.md");
assert.match(multiDocPrompt, /DOC-001「项目总览」/, "动作配置列出目标文档");
assert.match(multiDocPrompt, /DOC-002「部署说明」/);
assert.equal(multiDocSession.title, "文档会话 · DOC-001、DOC-002");
assert.notEqual(multiDocSession.sessionId, singleDocSession.sessionId, "多篇文档会话同样新建独立会话");
await fails(() => service.sessionStart({ projectId: project.id, kind: "doc", docCodes: [overview.code, "DOC-999"] }), /未找到文档 DOC-999/, "多篇含不存在文档应拒绝");
await fails(() => service.sessionStart({ projectId: project.id, kind: "doc", docCodes: [] }), /缺少要沟通的文档编号/, "文档会话至少需要一篇文档");
await fails(() => service.sessionStart({ projectId: project.id, kind: "doc", docCodes: Array.from({ length: 51 }, (_, i) => `DOC-${String(i + 1).padStart(3, "0")}`) }), /一次最多沟通 50 篇文档/, "超过 50 篇应拒绝");
assert.match(SKILLS.find((s) => s.name === "pm-doc").content, /多篇/, "pm-doc 技能说明多篇文档处理");
assert.match(SKILLS.find((s) => s.name === "pm-doc").content, /implContent/, "pm-doc 技能说明双文本文档（实现链路附卷）");
assert.match(SKILLS.find((s) => s.name === "pm-execute").content, /withImpl/, "pm-execute 说明先读业务正文、动代码时再取实现链路");
assert.match(PROMPT_SECTION_TEXT, /implContent/, "提示区说明双文本文档");
ok(names.length + " 个工具主路径与错误路径通过");

step("⑦ /pm 斜杠命令 + 技能与提示区");
const followups = [];
const agents = { get(id) { return id === "sess-smoke-1" ? { followup(msg) { followups.push(msg.content[0].text); } } : null; } };
const inv = (rawInput) => ({ rawInput, agent: { id: "sess-smoke-1" } });
let cmd = await runPmCommand(inv("context"), service, agents);
assert.equal(cmd.kind, "success"); assert.match(cmd.text, /可开工任务/); assert.match(cmd.text, /子任务/);
cmd = await runPmCommand(inv(""), service, agents);
assert.match(cmd.text, /\/pm context/);
const beforeSessions = createdSessions.length;
const reviewsBeforeCmd = (await service.projectOpen({ id: project.id })).reviews.length;
cmd = await runPmCommand(inv("review TASK-001"), service, agents);
assert.equal(cmd.kind, "success");
assert.match(cmd.text, /新建独立审核会话/);
assert.equal(createdSessions.length, beforeSessions + 1, "/pm review 新建审核会话，不复用当前会话");
assert.equal((await service.projectOpen({ id: project.id })).reviews.length, reviewsBeforeCmd, "/pm review 只建待发送会话，不提前落库审核记录");
assert.equal(followups.length, 0, "/pm review 不向当前任务会话 followup");
const beforeRepeatSessions = createdSessions.length;
cmd = await runPmCommand(inv("review TASK-001"), service, agents);
assert.equal(cmd.kind, "success");
assert.match(cmd.text, /待发送的审核会话/, "已有待发送审核会话时只提示打开");
assert.equal(createdSessions.length, beforeRepeatSessions, "已有审核会话时 /pm review 不重复新建");
cmd = await runPmCommand(inv("handoff TASK-001 已完成"), service, agents);
assert.match(cmd.text, /交接已记录/);
cmd = await runPmCommand(inv("execute TASK-001"), service, agents);
assert.equal(followups.length, 1); assert.match(followups[0], /pm-execute/);
cmd = await runPmCommand(inv("doc " + overview.code), service, agents);
assert.equal(cmd.kind, "success"); assert.match(followups[1], /pm_update_doc/);
cmd = await runPmCommand(inv("plan"), service, agents);
assert.equal(cmd.kind, "error", "/pm plan 已移除");
cmd = await runPmCommand(inv("confirm REQ-001"), service, agents);
assert.equal(cmd.kind, "error", "需求确认命令已移除");
assert.equal(SKILLS.length, 6);
assert.deepEqual(SKILLS.map((s) => s.name).sort(), ["pm-doc", "pm-execute", "pm-review-diff", "pm-review-sessions", "pm-subtask", "pm-task"]);
assert.ok(SKILLS.every((s) => s.content.length > 200 && s.whenToUse));
assert.match(SKILLS.find((s) => s.name === "pm-task").content, /pm_create_task/);
assert.match(SKILLS.find((s) => s.name === "pm-subtask").content, /当前会话/, "子任务在当前会话中提出并落库");
assert.match(SKILLS.find((s) => s.name === "pm-execute").content, /pm_create_subtasks/, "执行会话发现任务过大时创建子任务");
assert.match(SKILLS.find((s) => s.name === "pm-review-diff").content, /额外问题/);
assert.match(SKILLS.find((s) => s.name === "pm-review-diff").content, /整体流程/);
assert.ok(!SKILLS.some((s) => /pm_link_session\(mode:/.test(s.content)), "技能不再传会话模式（设计 / 修复标记已移除）");
const fixedWorkspacePrompt = await fs.readFile(new URL("../playbooks/review-workspace.md", import.meta.url), "utf8");
assert.match(fixedWorkspacePrompt, /额外的问题/);
assert.match(fixedWorkspacePrompt, /整体流程/);
assert.ok(!SKILLS.some((s) => s.content.includes("breakdown.md")), "不再有独立拆分设计会话提示词");
assert.ok(PROMPT_SECTION_TEXT.split("\n").length <= 10);
assert.match(PROMPT_SECTION_TEXT, /\[\[DOC-xxx\]\].*pm_get_doc/, "提示区说明 [[DOC-xxx]] 是项目文档引用，用 pm_get_doc 读取正文");
ok("命令与技能符合 v0.8（子任务模式 + 双文本文档）");

step("⑧ 任务结果卡：轻量格式解析、选项 / 补充数据作答与旧文本回退");
const doneCard = parseResultContent("状态：完成\n结论：已修复登录提示\n要点：\n- 交付：登录页文案\n- 自测：通过\n");
assert.equal(doneCard.formatted, true);
assert.equal(doneCard.state, "done");
assert.equal(doneCard.summary, "已修复登录提示");
assert.deepEqual(doneCard.points, ["交付：登录页文案", "自测：通过"]);
const askCard = parseResultContent("**状态**：待处理\n**结论**：需要你确认口径\n**待选择**：\n- 账单时区用哪一种？选项：A. 北京 | B. UTC\n**待提供**：\n- 请贴出 30:00 前后的 Nginx 日志（最后 50 行）");
assert.equal(askCard.state, "needs_input", "有待选择 / 待提供时以待你处理为准");
assert.equal(askCard.summary, "需要你确认口径");
assert.deepEqual(askCard.choices, [{ key: "c1", question: "账单时区用哪一种", options: ["A. 北京", "B. UTC"] }]);
assert.deepEqual(askCard.requests, [{ key: "r1", label: "请贴出 30:00 前后的 Nginx 日志（最后 50 行）" }]);
const multiCard = parseResultContent("状态：待处理\n结论：需要确认排查范围\n待选择（可多选）：\n- 先覆盖哪些平台？选项：A. 微信 | B. 银商 | C. 拉卡拉");
assert.deepEqual(multiCard.choices, [{ key: "c1", question: "先覆盖哪些平台", multiple: true, options: ["A. 微信", "B. 银商", "C. 拉卡拉"] }], "标签括注（可多选）解析为多选");
assert.equal(parseResultContent("状态：待处理\n待选择：\n- 选择要排查的实例（可多选）？选项：A. 实例一 | B. 实例二").choices[0].multiple, true, "问题里标注可多选同样识别并清理文案");
assert.equal("multiple" in askCard.choices[0], false, "未标注多选时仍为单选");
assert.equal(parseResultContent("状态：阻塞\n结论：等生产权限").state, "blocked");
assert.equal(parseResultContent("状态：完成（待审核）\n结论：已交付").state, "done", "完成后的待审核不会误判为待你处理");
assert.equal(parseResultContent("状态：待你确认\n结论：请确认是否发布").state, "needs_input");
assert.equal(parseResultContent("已完成 / 自测通过").formatted, false, "旧纯文本交接保持可读回退，不强行解析");
const resultTask = await service.taskCreate({ projectId: project.id, title: "结果卡作答测试", detail: "验证任务内选项与补充数据" });
const resultTaskId = resultTask.task.id;
const firstResult = await service.taskUpdate({
  id: resultTaskId,
  patch: {
    status: "review",
    handoff: "状态：待处理\n结论：需要确认时区口径\n要点：\n- 已定位到两处账单日切\n待选择：\n- 账单时区用哪一种？选项：A. 北京 | B. UTC\n待提供：\n- 请贴出 30:00 前后的 Nginx 日志（最后 50 行）"
  }
});
const firstAt = firstResult.task.handoffs.at(-1).at;
bundle = await service.projectOpen({ id: project.id });
let resultTaskNow = bundle.tasks.find((t) => t.id === resultTaskId);
assert.equal(resultTaskNow.result.formatted, true);
assert.equal(resultTaskNow.result.state, "needs_input");
assert.equal(resultTaskNow.responses.length, 0);
await fails(() => service.taskRespond({ id: resultTaskId, handoffAt: "2000-01-01T00:00:00.000Z", kind: "choice", key: "c1", answer: "A. 北京" }), /已不存在或已更新/, "过期结果卡不可提交");
await fails(() => service.taskRespond({ id: resultTaskId, handoffAt: firstAt, kind: "choice", key: "c1", answer: "C. 其他" }), /不在该问题的选项内/, "选择必须是结果卡给出的选项");
await fails(() => service.taskRespond({ id: resultTaskId, handoffAt: firstAt, kind: "input", key: "c1", answer: "x" }), /补充项已不存在/, "回答类型与问题类型必须对应");
await service.taskRespond({ id: resultTaskId, handoffAt: firstAt, kind: "choice", key: "c1", answer: "A. 北京" });
const longLog = "ERROR settle timeout at 00:00\nretry=2\n" + "x".repeat(700) + "\nTAIL_MARKER_42";
await service.taskRespond({ id: resultTaskId, handoffAt: firstAt, kind: "input", key: "r1", answer: longLog });
bundle = await service.projectOpen({ id: project.id });
resultTaskNow = bundle.tasks.find((t) => t.id === resultTaskId);
assert.equal(resultTaskNow.responses.length, 2);
assert.equal(resultTaskNow.responses.find((r) => r.kind === "choice").prompt, "账单时区用哪一种");
assert.equal(resultTaskNow.responses.find((r) => r.kind === "input").prompt, "请贴出 30:00 前后的 Nginx 日志（最后 50 行）");
assert.match(resultTaskNow.responses.find((r) => r.kind === "input").answer, /ERROR settle timeout/);
// 同一问题改答覆盖旧值，不累积重复回答
await service.taskRespond({ id: resultTaskId, handoffAt: firstAt, kind: "choice", key: "c1", answer: "B. UTC" });
bundle = await service.projectOpen({ id: project.id });
resultTaskNow = bundle.tasks.find((t) => t.id === resultTaskId);
assert.equal(resultTaskNow.responses.filter((r) => r.kind === "choice").length, 1);
assert.equal(resultTaskNow.responses.find((r) => r.kind === "choice").answer, "B. UTC");
// 直接发回原会话后的 sentAt 标记：全部标记；改答清除该项的 sentAt，可再次发送
assert.equal(resultTaskNow.responses.every((r) => r.sentAt === null), true, "新回答默认未发送");
await fails(() => service.taskAnswersSent({ id: resultTaskId, handoffAt: "2000-01-01T00:00:00.000Z" }), /已更新/, "过期结果卡不能标记已发送");
const sentAll = await service.taskAnswersSent({ id: resultTaskId, handoffAt: firstAt });
assert.equal(sentAll.sent, 2);
assert.equal(sentAll.marked, 2);
bundle = await service.projectOpen({ id: project.id });
resultTaskNow = bundle.tasks.find((t) => t.id === resultTaskId);
assert.equal(resultTaskNow.responses.every((r) => Boolean(r.sentAt)), true, "发送成功后回答带 sentAt");
assert.equal((await service.taskAnswersSent({ id: resultTaskId, handoffAt: firstAt })).marked, 0, "重复标记幂等");
await service.taskRespond({ id: resultTaskId, handoffAt: firstAt, kind: "input", key: "r1", answer: longLog + "\nUPDATED" });
bundle = await service.projectOpen({ id: project.id });
resultTaskNow = bundle.tasks.find((t) => t.id === resultTaskId);
assert.equal(resultTaskNow.responses.find((r) => r.kind === "choice").sentAt === null, false, "其它已发回答仍保留 sentAt");
assert.equal(resultTaskNow.responses.find((r) => r.kind === "input").sentAt, null, "改答后该项需重新发送");
// 直接投递接口：校验目标会话与回答，由宿主以插件触发消息唤醒原执行会话；成功后只标记未发送项
const dispatchSession = await service.sessionStart({ projectId: project.id, kind: "execute", taskCode: resultTask.task.code });
const dispatchedJobs = [];
service.attachAnswerDispatcher(async (job) => { dispatchedJobs.push(job); return { accepted: true }; });
await fails(() => service.taskAnswerDispatch({ id: resultTaskId, handoffAt: firstAt, sessionId: "session-other", text: "继续" }), /不是该任务的执行会话/, "拒绝向非任务执行会话投递");
await fails(() => service.taskAnswerDispatch({ id: resultTaskId, handoffAt: firstAt, sessionId: dispatchSession.sessionId, text: "  " }), /缺少要发送的回答内容/, "空回答不能投递");
await fails(() => service.taskAnswerDispatch({ id: resultTaskId, handoffAt: "2000-01-01T00:00:00.000Z", sessionId: dispatchSession.sessionId, text: "继续" }), /已更新/, "过期结果卡不能投递");
const dispatched = await service.taskAnswerDispatch({ id: resultTaskId, handoffAt: firstAt, sessionId: dispatchSession.sessionId, text: "继续 TASK：继续处理" });
assert.equal(dispatched.delivered, true);
assert.equal(dispatched.marked, 1, "投递成功只标记改答项");
assert.equal(dispatchedJobs.length, 1);
assert.equal(dispatchedJobs[0].sessionId, dispatchSession.sessionId);
assert.equal(dispatchedJobs[0].taskCode, resultTask.task.code);
assert.equal(dispatchedJobs[0].text, "继续 TASK：继续处理");
assert.equal((await service.taskAnswersSent({ id: resultTaskId, handoffAt: firstAt })).marked, 0, "投递已标记后重复标记幂等");
bundle = await service.projectOpen({ id: project.id });
resultTaskNow = bundle.tasks.find((t) => t.id === resultTaskId);
// 不带 taskCode 的全局上下文只带短预览，避免大段日志占用 token
const ctxPreview = await run("pm_get_context", {});
const previewMine = ctxPreview.responses.filter((r) => r.task === resultTaskNow.code);
assert.equal(previewMine.length, 2);
assert.equal(previewMine.find((r) => r.kind === "input").truncated, true, "全局上下文中的长日志截断为预览");
assert.equal(previewMine.find((r) => r.kind === "input").answer.includes("TAIL_MARKER_42"), false);
assert.equal(previewMine.find((r) => r.kind === "input").chars, (longLog + "\nUPDATED").length);
assert.ok(ctxPreview.responsesTotal >= 2);
// 续作时按 taskCode 只读该任务最新 handoff 对应的完整回答
const ctxAfterAnswer = await run("pm_get_context", { taskCode: resultTaskNow.code });
const myResponses = ctxAfterAnswer.responses.filter((r) => r.task === resultTaskNow.code);
assert.equal(myResponses.length, 2);
assert.ok(myResponses.every((r) => r.prompt && r.answer), "回答带上原问题，便于续作");
assert.equal(myResponses.find((r) => r.kind === "input").answer.includes("TAIL_MARKER_42"), true, "按任务读取不截断回答");
assert.equal(myResponses.find((r) => r.kind === "input").truncated, undefined);
assert.equal(ctxAfterAnswer.responsesTask, resultTaskNow.code);
// 新的结果卡即使同一毫秒内写入也使用新时间戳；旧问题不能再提交
const secondResult = await service.taskUpdate({ id: resultTaskId, patch: { handoff: "状态：完成\n结论：已按 UTC 口径确认并处理" } });
const secondAt = secondResult.task.handoffs.at(-1).at;
assert.ok(secondAt > firstAt, "结果记录时间戳严格递增");
await fails(() => service.taskRespond({ id: resultTaskId, handoffAt: firstAt, kind: "choice", key: "c1", answer: "A. 北京" }), /已不存在或已更新/, "旧结果卡的选项已被新结果替换");
bundle = await service.projectOpen({ id: project.id });
resultTaskNow = bundle.tasks.find((t) => t.id === resultTaskId);
assert.equal(resultTaskNow.result.state, "done");
assert.equal(resultTaskNow.result.summary, "已按 UTC 口径确认并处理");
assert.equal(ctxAfterAnswer.responses.some((r) => r.task === resultTaskNow.code), true, "新结果写入前回答可被 agent 读取");
const ctxAfterDone = await run("pm_get_context", { taskCode: resultTaskNow.code });
const myOldResponses = ctxAfterDone.responses.filter((r) => r.task === resultTaskNow.code);
assert.equal(myOldResponses.length, 0, "新结果替换后不再把旧回答当作当前待处理项");
// 旧纯文本交接回退为原文展示
await service.taskUpdate({ id: resultTaskId, patch: { handoff: "已完成 / 自测通过" } });
bundle = await service.projectOpen({ id: project.id });
resultTaskNow = bundle.tasks.find((t) => t.id === resultTaskId);
assert.equal(resultTaskNow.result.formatted, false);
assert.equal(resultTaskNow.result.summary, "");
assert.match(SKILLS.find((s) => s.name === "pm-execute").content, /待选择/);
assert.match(SKILLS.find((s) => s.name === "pm-execute").content, /待提供/);
assert.match(defs.get("pm_handoff").description, /待选择/);
// 多选：必须提交选项数组，去重校验并覆盖旧答案
const multiTask = await service.taskCreate({ projectId: project.id, title: "多选作答测试", detail: "验证多选结果卡" });
const multiTaskId = multiTask.task.id;
const multiUpdate = await service.taskUpdate({
  id: multiTaskId,
  patch: { status: "review", handoff: "状态：待处理\n结论：需要确认排查范围\n待选择（可多选）：\n- 先覆盖哪些平台？选项：A. 微信 | B. 银商 | C. 拉卡拉" }
});
const multiAt = multiUpdate.task.handoffs.at(-1).at;
await fails(() => service.taskRespond({ id: multiTaskId, handoffAt: multiAt, kind: "choice", key: "c1", answer: "A. 微信" }), /至少选择一个选项/, "多选必须提交 answers 数组");
await fails(() => service.taskRespond({ id: multiTaskId, handoffAt: multiAt, kind: "choice", key: "c1", answers: [] }), /至少选择一个选项/, "多选至少一项");
await fails(() => service.taskRespond({ id: multiTaskId, handoffAt: multiAt, kind: "choice", key: "c1", answer: "A. 微信、X. 未知", answers: ["A. 微信", "X. 未知"] }), /不在该问题的选项内/, "多选不得包含选项外内容");
const multiSaved = await service.taskRespond({ id: multiTaskId, handoffAt: multiAt, kind: "choice", key: "c1", answer: "A. 微信、B. 银商", answers: ["A. 微信", "B. 银商"] });
assert.deepEqual(multiSaved.response.answers, ["A. 微信", "B. 银商"]);
assert.equal(multiSaved.response.answer, "A. 微信、B. 银商");
await service.taskRespond({ id: multiTaskId, handoffAt: multiAt, kind: "choice", key: "c1", answer: "C. 拉卡拉", answers: ["C. 拉卡拉", "C. 拉卡拉"] });
bundle = await service.projectOpen({ id: project.id });
const multiNow = bundle.tasks.find((t) => t.id === multiTaskId);
assert.equal(multiNow.result.choices[0].multiple, true);
assert.equal(multiNow.responses.filter((r) => r.kind === "choice").length, 1, "多选改答覆盖旧值");
assert.deepEqual(multiNow.responses[0].answers, ["C. 拉卡拉"], "多选答案去重存储");
assert.equal(multiNow.responses[0].answer, "C. 拉卡拉");
const multiCtx = await run("pm_get_context", { taskCode: multiNow.code });
assert.equal(multiCtx.responses.find((r) => r.task === multiNow.code).answer, "C. 拉卡拉");
ok("解析（单选 / 多选 / 完成 / 待处理 / 阻塞 / 旧纯文本回退）、选项与输入作答、覆盖与续作读取");

step("⑨ 会话关联清理：批量删除所选 + 一键清除（按项目隔离，只删工作台纪要记录）");
const bulkProject = await service.projectCreate({ code: "CLEANUP", name: "会话关联清理", bind: { deviceName: "本机", dshWorkspaceName: "cleanup-ws" } });
const otherProject = await service.projectCreate({ code: "OTHER", name: "其他项目", bind: { deviceName: "本机", dshWorkspaceName: "other-ws" } });
const bulkProjectId = bulkProject.project.id;
const otherProjectId = otherProject.project.id;
// 会话记录必须由工作台发起（sessionStart）创建，再用 sessionLink 补充纪要
const startCleanupSession = async (projectId, title, summary) => {
  const started = await service.sessionStart({ projectId, kind: "custom" });
  assert.equal(started.available, true, "工作台可发起通用会话");
  assert.equal("mode" in started, false, "sessionStart 不再返回 mode");
  return service.sessionLink({ projectId, sessionId: started.sessionId, title, summary });
};
const linked1 = await startCleanupSession(bulkProjectId, "会话一", "纪要一");
const linked2 = await startCleanupSession(bulkProjectId, "会话二", "纪要二");
const linked3 = await startCleanupSession(bulkProjectId, "会话三", "纪要三");
const linkedOther = await startCleanupSession(otherProjectId, "其他项目会话", "其他项目纪要");
assert.equal("mode" in linked1.session, false, "补充纪要后会话记录仍无 mode 字段");
await fails(() => service.sessionUnlinkMany({ projectId: bulkProjectId }), /缺少要移除关联的会话记录/, "既未指定所选 ids 也未 all");
await fails(() => service.sessionUnlinkMany({ projectId: 999999, all: true }), /未找到项目/, "项目必须存在");
// 批量删除：只删当前项目中选中的记录；其他项目、重复 / 非法 id 不受影响
let unlinkResult = await service.sessionUnlinkMany({
  projectId: bulkProjectId,
  ids: [linked1.session.id, linked2.session.id, linked1.session.id, linkedOther.session.id, -1, "bad"]
});
assert.equal(unlinkResult.removed, 2, "只移除所选的当前项目会话关联");
assert.equal(unlinkResult.remaining, 1);
bundle = await service.projectOpen({ id: bulkProjectId });
assert.deepEqual(bundle.sessions.map((s) => s.sessionId), [linked3.session.sessionId]);
assert.ok(bundle.activity.some((a) => a.summary.includes("批量移除会话关联：2 条")), "批量移除写入动态（不删除 DSH 会话）");
assert.equal((await service.projectOpen({ id: otherProjectId })).sessions.length, 1, "其他项目的会话关联不受影响");
// 一键清除：清空当前项目全部关联，其他项目保留
await startCleanupSession(bulkProjectId, "会话四", "纪要四");
await startCleanupSession(bulkProjectId, "会话五", "纪要五");
unlinkResult = await service.sessionUnlinkMany({ projectId: bulkProjectId, all: true });
assert.equal(unlinkResult.removed, 3);
assert.equal(unlinkResult.remaining, 0);
bundle = await service.projectOpen({ id: bulkProjectId });
assert.equal(bundle.sessions.length, 0, "一键清除后当前项目无会话关联");
assert.ok(bundle.activity.some((a) => a.summary.includes("清除全部会话关联：3 条")), "一键清除写入动态");
assert.equal((await service.projectOpen({ id: otherProjectId })).sessions.length, 1, "一键清除只影响当前项目");
assert.equal((await service.sessionUnlinkMany({ projectId: bulkProjectId, all: true })).removed, 0, "空项目重复清除幂等");
// 单条移除保持原语义，并删除关联后清掉空白夹具
assert.equal((await service.sessionUnlink({ id: linkedOther.session.id })).removed, linkedOther.session.id);
assert.equal((await service.projectOpen({ id: otherProjectId })).sessions.length, 0);
ok("批量删除所选 / 一键清除按项目隔离、幂等；单条移除不受影响");

step("⑩ 存储与迁移");
const store = JSON.parse(await fs.readFile(tmp, "utf8"));
assert.equal(store.schemaVersion, 8);
assert.equal(defaultStore().schemaVersion, 8);
assert.ok(Array.isArray(store.tasks) && store.tasks.length >= 7);
// v4 旧数据（需求 / 模块 / 拆分方案 / 规范）迁移到 v7 后保留但不暴露；文档去分类、概览改 isOverview
const legacy = defaultStore();
legacy.schemaVersion = 4;
legacy.projects = [{ id: 1, code: "OLD", name: "旧项目", status: "creating", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 }];
legacy.docs = [
  { id: 2, projectId: 1, code: "DOC-001", title: "项目总览", category: "overview", content: "# 旧项目\n## 文档索引\n- 登录", status: "draft", version: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 8, projectId: 1, code: "DOC-002", title: "部署说明", category: "deploy", content: "# 部署", status: "draft", version: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
];
legacy.requirements = [{ id: 3, projectId: 1, code: "REQ-001", title: "登录", status: "draft", changeLog: [], dependsOn: [] }];
legacy.modules = [{ id: 4, projectId: 1, name: "用户中心", dependsOn: [] }];
legacy.specs = [{ id: 5, projectId: 1, title: "规范", content: "x", enabled: true, revisions: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 }];
legacy.proposals = [{ id: 6, projectId: 1, code: "P-1", questions: [], reqIds: [] }];
legacy.tasks = [{ id: 7, projectId: 1, code: "TASK-001", title: "旧任务", status: "todo", progress: 0, dependsOn: [], handoffs: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 }];
const legacyFile = path.join(os.tmpdir(), `dps-smoke-legacy-${process.pid}.json`);
await fs.writeFile(legacyFile, JSON.stringify(legacy));
const legacyService = createService({ file: legacyFile, deviceName: "本机" });
const legacyBundle = await legacyService.projectOpen({ id: 1 });
assert.equal(legacyBundle.requirements.length, 0, "旧需求不再暴露");
assert.equal(legacyBundle.modules.length, 0, "旧模块不再暴露");
assert.equal(legacyBundle.proposals.length, 0, "旧拆分方案不再暴露");
assert.equal("splitStatus" in legacyBundle.tasks[0], false, "v7 清掉旧拆分审批字段");
assert.equal(legacyBundle.docs[0].isOverview, true, "旧概览文档迁移为 isOverview");
assert.equal(legacyBundle.docs[1].isOverview, false, "其他文档不是概览");
assert.ok(legacyBundle.docs.every((d) => !("category" in d)), "迁移后文档去掉分类");
assert.ok(legacyBundle.docs.every((d) => d.implContent === ""), "v8 迁移后旧文档 implContent 为空串（保持单文本）");
await fs.rm(legacyFile, { force: true });
await fs.rm(legacyFile + "." + process.pid + ".tmp", { force: true });
// v6 → v7：历史待审批拆分子任务直接转为普通子任务；历史多层任务压平为主任务 → 直接子任务，并按子任务重算主任务汇总
const v6 = defaultStore();
v6.schemaVersion = 6;
v6.projects = [{ id: 1, code: "V6", name: "v6 迁移", status: "maintaining", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 }];
v6.docs = [{ id: 2, projectId: 1, code: "DOC-001", title: "项目总览", isOverview: true, content: "# V6\n\n## 项目简介\n迁移\n", status: "published", version: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }];
const now = new Date().toISOString();
const baseTask = { projectId: 1, level: 1, progress: 0, priority: "P2", dependsOn: [], handoffs: [], responses: [], sessionIds: [], createdAt: now, updatedAt: now, version: 1 };
v6.tasks = [
  { ...baseTask, id: 1, code: "TASK-001", title: "旧主任务", status: "todo", splitStatus: "pending", splitNote: "待审批", splitRejectNote: null, splitPending: false, autoProgress: true },
  { ...baseTask, id: 2, code: "TASK-002", title: "旧待审批子任务", parentTaskId: 1, level: 2, status: "todo", splitStatus: "none", splitPending: true },
  { ...baseTask, id: 3, code: "TASK-003", title: "旧多层孙任务", parentTaskId: 2, level: 3, status: "done", progress: 100, splitStatus: "none", splitPending: false }
];
const v6File = path.join(os.tmpdir(), `dps-smoke-v6-${process.pid}.json`);
await fs.writeFile(v6File, JSON.stringify(v6));
const v6Service = createService({ file: v6File, deviceName: "本机" });
const v6Bundle = await v6Service.projectOpen({ id: 1 });
assert.equal(v6Bundle.tasks.every((t) => !("splitStatus" in t) && !("splitPending" in t) && !("autoProgress" in t)), true, "v7 清掉拆分审批与手动接管字段");
const v6Root = v6Bundle.tasks.find((t) => t.code === "TASK-001");
const v6Middle = v6Bundle.tasks.find((t) => t.code === "TASK-002");
const v6Leaf = v6Bundle.tasks.find((t) => t.code === "TASK-003");
assert.equal(v6Middle.parentTaskId, 1, "历史待审批子任务转为普通子任务");
assert.equal(v6Middle.level, 2);
assert.equal(v6Leaf.parentTaskId, 1, "历史多层孙任务压平到主任务下的直接子任务");
assert.equal(v6Leaf.level, 2);
assert.equal(v6Root.childCount, 2);
assert.deepEqual(v6Root.subtaskSummary.counts, { todo: 1, doing: 0, review: 0, done: 1, cancelled: 0 });
assert.equal(v6Root.subtaskSummary.progress, 50, "迁移后主任务平均推进按子任务重算");
assert.equal(v6Root.status, "doing", "迁移后主任务状态按子任务重算");
assert.equal(v6Bundle.summary.readyTasks.includes("TASK-002"), true, "历史待审批子任务迁移后可直接开工");
await fs.rm(v6File, { force: true });
await fs.rm(v6File + "." + process.pid + ".tmp", { force: true });
ok("schemaVersion=8，v4 旧数据保留但不暴露，v6 拆分审批迁移为子任务并重算汇总，v7 旧文档补 implContent 空串");

console.log("\n全部通过 ✓");
await fs.rm(tmp, { force: true });
await fs.rm(home, { force: true, recursive: true });
await fs.rm(snapCwd, { force: true, recursive: true });
