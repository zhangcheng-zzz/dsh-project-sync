import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createService } from "../index.js";

const repoRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

async function setup(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "dps-action-"));
  const home = path.join(dir, "home");
  await fs.mkdir(path.join(home, "storages"), { recursive: true });
  await fs.writeFile(path.join(home, "storages", "workspace.json"), JSON.stringify({
    tables: { workspaces: { "ws-test": { title: "test-ws", path: repoRoot } } }
  }));
  const prevHome = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  t.after(async () => {
    if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const service = createService({ file: path.join(dir, "data.json"), deviceName: "本机" });
  const created = [];
  service.attachHostGateway(async (namespace, method, args) => {
    if (namespace === "session" && method === "create") {
      const id = "sess-" + (created.length + 1);
      created.push({ id, args });
      return { sessionId: id };
    }
    throw new Error("unexpected gateway call");
  });
  const wakes = [];
  service.attachActionWaker(async (job) => {
    wakes.push(job);
    return { accepted: true };
  });
  const { project } = await service.projectCreate({
    code: "ACT", name: "动作测试", bind: { deviceName: "本机", dshWorkspaceName: "test-ws" }
  });
  const bund = await service.projectOpen({ id: project.id });
  return { service, project, created, wakes, overview: bund.docs[0], dir };
}

test("execute auto-start activates, claims task, injects prompt and wakes without user message", async (t) => {
  const { service, project, wakes } = await setup(t);
  const { task } = await service.taskCreate({ projectId: project.id, title: "自动执行测试" });
  const res = await service.sessionStart({ projectId: project.id, kind: "execute", taskCode: task.code });
  assert.equal(res.available, true);
  assert.equal(res.started, true);
  assert.equal(res.action.startMode, "auto");
  assert.equal(res.action.kind, "execute");
  assert.ok(!("prompt" in res), "会话不再返回预填提示词");
  assert.ok(!("composer" in res), "会话不再返回输入框 composer 预填");
  assert.equal(wakes.length, 1, "auto 模式由插件来源通知唤醒");
  assert.match(wakes[0].summary, /执行任务/);
  const bundle = await service.projectOpen({ id: project.id });
  const nowTask = bundle.tasks.find((x) => x.id === task.id);
  assert.equal(nowTask.status, "doing", "首次直接执行由插件认领并置进行中");
  const session = bundle.sessions.find((s) => s.sessionId === res.sessionId);
  assert.equal(session.state, "active");
  assert.ok(session.startedAt);
  const prompt = service.actionPromptText(res.sessionId);
  assert.match(prompt, /流程文件：/);
  assert.match(prompt, /execute\.md/);
  assert.match(prompt, new RegExp(task.code));
  assert.match(prompt, /ACT/);
});

test("wait mode stays pending until first user message, then locks once", async (t) => {
  const { service, project, wakes } = await setup(t);
  const { task } = await service.taskCreate({ projectId: project.id, title: "等输入测试" });
  const res = await service.sessionStart({ projectId: project.id, kind: "execute", taskCode: task.code, startMode: "wait" });
  assert.equal(res.started, false);
  assert.equal(wakes.length, 0);
  let bundle = await service.projectOpen({ id: project.id });
  assert.equal(bundle.sessions.find((s) => s.sessionId === res.sessionId).state, "pending");
  assert.equal(bundle.tasks.find((x) => x.id === task.id).status, "todo", "wait 模式发送前不认领");
  // 发送前允许修改动作；发送后锁定
  const pendingEdit = await service.sessionActionSet({
    sessionId: res.sessionId, projectId: project.id, kind: "execute", taskCode: task.code, startMode: "wait"
  });
  assert.equal(pendingEdit.action.state, "pending");
  // 模拟 pre-step 首条用户消息触发
  const first = await service.activateAction(res.sessionId, "user-send");
  assert.equal(first.activated, true);
  assert.equal(first.claimed, true);
  bundle = await service.projectOpen({ id: project.id });
  assert.equal(bundle.tasks.find((x) => x.id === task.id).status, "doing");
  assert.equal(bundle.sessions.find((s) => s.sessionId === res.sessionId).state, "active");
  await assert.rejects(() => service.sessionActionSet({
    sessionId: res.sessionId, projectId: project.id, kind: "custom"
  }), /已锁定/, "动作一旦开始就拒绝修改");
  const second = await service.activateAction(res.sessionId, "user-send");
  assert.equal(second.activated, false);
  assert.equal(second.already, true, "后续消息不再重复状态迁移");
});

test("review wait creates review record only on first activation and is idempotent afterwards", async (t) => {
  const { service, project, wakes } = await setup(t);
  const { task } = await service.taskCreate({ projectId: project.id, title: "等输入审核" });
  await service.taskUpdate({ id: task.id, patch: { status: "review", progress: 100 } });
  const res = await service.sessionStart({ projectId: project.id, kind: "review", taskCode: task.code, startMode: "wait" });
  assert.equal(res.started, false);
  assert.equal(wakes.length, 0);
  let bundle = await service.projectOpen({ id: project.id });
  assert.equal(bundle.reviews.length, 0, "发送前不落审核记录");
  assert.equal(bundle.tasks.find((x) => x.id === task.id).activeReview, null);
  const act = await service.activateAction(res.sessionId, "user-send");
  assert.equal(act.activated, true);
  assert.ok(act.reviewCode, "首条消息发送时插件创建审核记录");
  bundle = await service.projectOpen({ id: project.id });
  const review = bundle.reviews.find((r) => r.code === act.reviewCode);
  assert.equal(review.status, "running");
  assert.deepEqual(review.reviewSessionIds, [res.sessionId]);
  assert.equal(bundle.tasks.find((x) => x.id === task.id).activeReview.code, review.code, "任务显示审核中");
  const again = await service.activateAction(res.sessionId, "queued-step");
  assert.equal(again.activated, false);
  bundle = await service.projectOpen({ id: project.id });
  assert.equal(bundle.reviews.length, 1, "后续步骤不再创建审核记录");
});

test("review auto-start creates running review before wake", async (t) => {
  const { service, project, wakes } = await setup(t);
  const { task } = await service.taskCreate({ projectId: project.id, title: "自动审核" });
  await service.taskUpdate({ id: task.id, patch: { status: "review", progress: 100 } });
  const res = await service.sessionStart({ projectId: project.id, kind: "review", taskCode: task.code });
  assert.equal(res.started, true);
  assert.equal(wakes.length, 1);
  const bundle = await service.projectOpen({ id: project.id });
  const review = bundle.reviews[0];
  assert.equal(review.status, "running");
  assert.equal(bundle.tasks.find((x) => x.id === task.id).activeReview.code, review.code);
  const prompt = service.actionPromptText(res.sessionId);
  assert.match(prompt, /review\.md/);
  assert.match(prompt, /pm_review_start/);
});

test("workspace reverse lookup resolves project, manual set on blank session and locked active session", async (t) => {
  const { service, project, wakes } = await setup(t);
  const ctxBlank = await service.sessionActionContext({ sessionId: "sess-blank", cwd: repoRoot });
  assert.equal(ctxBlank.located, true);
  assert.equal(ctxBlank.project.code, "ACT");
  assert.equal(ctxBlank.action, null);
  assert.ok(ctxBlank.options.tasks.length === 0 || Array.isArray(ctxBlank.options.tasks));
  const { task } = await service.taskCreate({ projectId: project.id, title: "手动选择" });
  const ctx2 = await service.sessionActionContext({ sessionId: "sess-blank", cwd: repoRoot });
  assert.ok(ctx2.options.tasks.some((x) => x.code === task.code));
  const set = await service.sessionActionSet({
    sessionId: "sess-blank", cwd: repoRoot, projectId: project.id,
    kind: "execute", taskCode: task.code, startMode: "wait"
  });
  assert.equal(set.startMode, "wait");
  assert.equal(set.started, false);
  assert.equal(wakes.length, 0);
  const ctx3 = await service.sessionActionContext({ sessionId: "sess-blank", cwd: repoRoot });
  assert.equal(ctx3.action.kind, "execute");
  assert.equal(ctx3.action.taskCode, task.code);
  assert.equal(ctx3.action.state, "pending");
  // 空白会话切到 auto：插件激活并唤醒
  const setAuto = await service.sessionActionSet({
    sessionId: "sess-blank", cwd: repoRoot, projectId: project.id,
    kind: "execute", taskCode: task.code, startMode: "auto"
  });
  assert.equal(setAuto.started, true);
  assert.equal(wakes.length, 1);
  await assert.rejects(() => service.sessionActionSet({
    sessionId: "sess-blank", cwd: repoRoot, projectId: project.id, kind: "custom", startMode: "wait"
  }), /已锁定/);
  const unbound = await service.sessionActionContext({ sessionId: "x", workspaceName: "no-such-ws" });
  assert.equal(unbound.located, false);
});

test("continue wake uses plugin notice and does not take a new action", async (t) => {
  const { service, project, wakes } = await setup(t);
  const { task } = await service.taskCreate({ projectId: project.id, title: "继续测试" });
  const res = await service.sessionStart({ projectId: project.id, kind: "execute", taskCode: task.code });
  wakes.length = 0;
  const cont = await service.sessionActionContinue({ sessionId: res.sessionId, taskCode: task.code });
  assert.equal(cont.started, true);
  assert.equal(wakes.length, 1);
  assert.match(wakes[0].summary, /继续/);
  assert.match(wakes[0].summary, new RegExp(task.code));
});

test("non-designated keeps a normal session record and clears only pending actions", async (t) => {
  const { service, project } = await setup(t);
  const { task } = await service.taskCreate({ projectId: project.id, title: "非指定测试" });
  const set = await service.sessionActionSet({
    sessionId: "sess-normal", cwd: repoRoot, projectId: project.id,
    kind: "execute", taskCode: task.code, startMode: "wait"
  });
  assert.equal(set.action.state, "pending");
  let bundle = await service.projectOpen({ id: project.id });
  assert.equal(bundle.tasks.find((x) => x.id === task.id).sessionIds.includes("sess-normal"), true);
  const before = bundle.sessions.find((s) => s.sessionId === "sess-normal");
  assert.match(before.summary, /由输入框动作元素配置/);

  const cleared = await service.sessionActionSet({ sessionId: "sess-normal", cwd: repoRoot, projectId: project.id, kind: "none" });
  assert.equal(cleared.cleared, true);
  bundle = await service.projectOpen({ id: project.id });
  const rec = bundle.sessions.find((s) => s.sessionId === "sess-normal");
  assert.equal(rec.state, "none");
  assert.equal(rec.kind, "");
  assert.equal(rec.summary, "", "动作生成的摘要随动作一起清除");
  assert.equal(rec.title, "新会话 · ACT", "自动标题恢复为普通会话");
  assert.equal(rec.refs.includes(task.code), false, "动作引用一并解除");
  assert.equal(bundle.tasks.find((x) => x.id === task.id).sessionIds.includes("sess-normal"), false, "任务关联会话解除");
  assert.equal(service.peekAction("sess-normal"), null);
  assert.equal(service.actionPromptText("sess-normal"), "", "非指定会话不再注入动作流程");
  assert.equal((await service.sessionActionContext({ sessionId: "sess-normal", cwd: repoRoot })).action, null);
  const noop = await service.activateAction("sess-normal", "user-send");
  assert.equal(noop.activated, false);

  const direct = await service.sessionActionSet({ sessionId: "sess-direct", cwd: repoRoot, projectId: project.id, kind: "none" });
  assert.equal(direct.cleared, false);
  bundle = await service.projectOpen({ id: project.id });
  assert.equal(bundle.sessions.some((s) => s.sessionId === "sess-direct"), false, "直接创建的普通会话不因非指定而登记记录");

  const reset = await service.sessionActionSet({ sessionId: "sess-normal", cwd: repoRoot, projectId: project.id, kind: "task", startMode: "wait" });
  assert.equal(reset.action.kind, "task");
  bundle = await service.projectOpen({ id: project.id });
  assert.equal(bundle.sessions.find((s) => s.sessionId === "sess-normal").title, "任务沟通会话 · ACT", "普通会话重新指定动作后标题同步");

  const auto = await service.sessionActionSet({
    sessionId: "sess-normal", cwd: repoRoot, projectId: project.id,
    kind: "execute", taskCode: task.code, startMode: "auto"
  });
  assert.equal(auto.started, true);
  await assert.rejects(() => service.sessionActionSet({
    sessionId: "sess-normal", cwd: repoRoot, projectId: project.id, kind: "none"
  }), /已锁定/, "已开始的动作不能改为非指定");
});
