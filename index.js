/**
 * dsh-project-sync — 全栈项目管理工作台（原型版，数据存本地 JSON）
 *
 * v0.4（对应 docs/REQUIREMENTS.html）：
 * - 以「功能模块」为流程单元：顶层任务默认 fullstack，子任务按步骤拆；
 * - 拆分方案确认门：agent 生成的是草稿需求，确认后才能拆任务；打回必须附意见；
 * - 模块 / 任务依赖显式声明，可开工 / 被阻塞自动推导；
 * - 两种审核（未提交代码 / 指定会话记录）：先落库 REV 记录并快照变更集，再由 agent 分析，
 *   结论自动联动任务状态 / 任务描述 / 会话纪要 / 活动流；验收通过与裁决保留为人的动作；
 * - 需求变更写变更记录并同步到关联文档（留版）；规范修改必填原因并留版，审核发现可沉淀为规范；
 * - design / fix 模式：按项目状态 / 进行中任务 / 待确认需求 / 最近会话给出建议，由 agent 在会话中确认记录；
 * - 触发层：pm_* 工具 + 4 个运行时技能（ctx.skills）+ /pm 斜杠命令（先落库再 followup）+ 短提示区。
 *
 * 设计约定：
 * - 全部存储访问收敛在本文件的数据层（withStore），后续切 MySQL/HTTP API 只替换该层；
 * - 实体带 version 字段（乐观锁预留），本期本地单机不产生冲突；
 * - 任务支持父子多级拆分，父任务进度/状态由子任务自动汇总（autoProgress 可手动接管）；
 * - 关键变更写 activity，供"动态"页与 agent 的 pm_get_context 使用。
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);

const name = "dsh-project-sync";
const inject = ["tools"];
class PsError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = "PsError";
    this.status = status;
  }
}
const fail = (message, status = 400) => { throw new PsError(message, status); };

const TASK_STATUSES = ["todo", "doing", "review", "done", "cancelled"];
const REQ_STATUSES = ["draft", "rejected", "confirmed", "in_progress", "done", "dropped"];
const REQ_ACTIVE = ["confirmed", "in_progress", "done"]; // 允许拆任务的需求状态
const PHASE_STATUSES = ["planned", "in_progress", "done"];
const PROJECT_STATUSES = ["creating", "maintaining", "archived"];
const DOC_CATEGORIES = ["overview", "feature", "design", "api", "db", "deploy", "other"];
const DOC_STATUSES = ["draft", "published"];
const PRIORITIES = ["P0", "P1", "P2", "P3"];
const SPEC_CATEGORIES = ["coding-style", "api-convention", "db-convention", "commit", "test", "env", "preference", "lessons", "other"];
const SPEC_SOURCES = ["manual", "review", "retro"];
const TASK_KINDS = ["feature", "fix", "chore"];
const TASK_LAYERS = ["fullstack", "frontend", "backend", "infra", "docs"];
const MODES = ["design", "fix"];
const REVIEW_TYPES = ["working-tree", "sessions", "commit-range"];
const REVIEW_STATUSES = ["requested", "running", "passed", "failed", "changes_requested", "closed", "stale"];
const SEVERITIES = ["blocker", "major", "minor", "info"];
const FINDING_CATEGORIES = ["scope", "conformance", "spec-violation", "bug", "security", "performance", "style", "docs"];
const REVIEW_TIMEOUT_MS = 30 * 60 * 1000;
const TASK_MAX_LEVEL = 3;
const ACTIVITY_LIMIT = 2000;
// 会话流程说明文件（插件内，不在工作区）：输入框只预填引用该文件 + 模式 id 的短提示词
const PLAYBOOKS_DIR = fileURLToPath(new URL("./playbooks/", import.meta.url));

function nowIso() { return new Date().toISOString(); }
function cleanText(value, max = 200) { return String(value ?? "").trim().slice(0, max); }
function clampInt(value, fallback, min, max) {
  const parsed = Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}
function pick(value, allowed, fallback) {
  const text = cleanText(value, 40);
  return allowed.includes(text) ? text : fallback;
}
const labelOf = (map, key) => map[key] || String(key || "");

// ---- 本地 JSON 存储层（后续换 MySQL 时仅替换本节） ----

function defaultStore() {
  return {
    version: 1,
    schemaVersion: 4,
    seq: 1,
    users: [{ id: 1, username: "admin", displayName: "管理员", role: "admin" }],
    workspaces: [],
    bindings: [],
    projects: [],
    docs: [],
    docRevisions: [],
    requirements: [],
    modules: [],
    phases: [],
    tasks: [],
    specs: [],
    projectSessions: [],
    proposals: [],
    reviews: [],
    activity: [],
    counters: {}
  };
}

async function loadStore(file) {
  let text;
  try {
    text = await fs.readFile(file, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") return defaultStore();
    throw error;
  }
  if (!text.trim()) return defaultStore();
  const raw = JSON.parse(text);
  return migrateStore({ ...defaultStore(), ...raw });
}

/**
 * 「项目总览」模板（建项目自动生成；旧数据迁移回填）：背景 / 目标 / 范围 / 功能清单 / 术语 / 里程碑计划。
 * 功能清单下的占位条目用全角括号包住，parseOverviewChecklist 不会把它当成功能项。
 */
function overviewTemplate(project) {
  return [
    "# " + project.name,
    "",
    "## 背景",
    "（项目背景说明）",
    "",
    "## 目标",
    "（本期目标）",
    "",
    "## 范围",
    "- 做：（本期要交付的功能模块）",
    "- 不做：（明确排除的内容）",
    "",
    "## 功能清单",
    "- （逐条列出功能模块，可在这里用 [[REQ-001]] 关联需求）",
    "",
    "## 术语",
    "- （领域术语：便于 agent 与人用同一套词）",
    "",
    "## 里程碑计划",
    "（M1 / M2 …）"
  ].join("\n");
}
function makeOverviewDoc(store, project) {
  return {
    id: nextId(store), projectId: project.id, parentId: null,
    code: nextCode(store, project.id, "DOC"),
    title: "项目总览", category: "overview",
    content: overviewTemplate(project),
    relatedModuleId: null, relatedRequirementId: null,
    status: "draft", sort: 0,
    createdAt: nowIso(), updatedAt: nowIso(), version: 1
  };
}

/**
 * v1 → v2：早期把「远端工作区」作为顶层单元、绑定挂 workspaceId；
 * v2 起项目即顶层单元，绑定直接挂 projectId（本机工作区名 = 左侧 DSH 工作区名）。
 * 迁移把每个旧 workspace 变成项目（复用其 id，绑定自然接上）。
 * v2 → v3：早期迁移产生的项目没有「总览」文档，回填模板（创建阶段 ① 文档先行）。
 * v3 → v4：拆分方案 / 依赖 / 审核 / 规范留版 / 模式 所需字段回填（见 migrateV4）。
 */
function migrateStore(store) {
  const legacyWorkspaces = Array.isArray(store.workspaces) && store.workspaces.length > 0;
  const legacyBindings = (store.bindings || []).some((b) =>
    (!b.projectId && b.workspaceId) || (!b.dshWorkspaceName && b.localWorkspaceName)
  );
  const missingOverview = (store.projects || []).some((p) =>
    !(store.docs || []).some((d) => d.projectId === p.id && d.category === "overview")
  );
  const needsV3 = (store.schemaVersion || 1) < 3 || legacyWorkspaces || legacyBindings || missingOverview;
  if (needsV3) {
    const taken = new Set(store.projects.map((p) => p.code));
    for (const ws of store.workspaces || []) {
      if (store.projects.some((p) => p.id === ws.id)) continue;
      let base = String(ws.name || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 12) || ("P" + ws.id);
      let code = base;
      let n = 0;
      while (taken.has(code)) code = `${base}_${++n}`;
      taken.add(code);
      store.projects.push({
        id: ws.id,
        workspaceId: 0,
        code,
        name: ws.name || `项目${ws.id}`,
        description: ws.description || "",
        status: "creating",
        leadUserId: ws.ownerUserId ?? 1,
        createdAt: ws.createdAt || nowIso(),
        updatedAt: nowIso(),
        version: 1
      });
    }
    for (const b of store.bindings || []) {
      if (!b.projectId && b.workspaceId) b.projectId = b.workspaceId;
      if (!b.dshWorkspaceName && b.localWorkspaceName) b.dshWorkspaceName = b.localWorkspaceName;
    }
    for (const p of store.projects || []) {
      if (!(store.docs || []).some((d) => d.projectId === p.id && d.category === "overview")) {
        store.docs.push(makeOverviewDoc(store, p));
      }
    }
    store.schemaVersion = 3;
  }
  if ((store.schemaVersion || 1) < 4) {
    migrateV4(store);
    store.schemaVersion = 4;
  }
  return store;
}

/** v3 → v4：为既有实体补齐 v0.4 字段（幂等） */
function migrateV4(store) {
  store.reviews = Array.isArray(store.reviews) ? store.reviews : [];
  store.proposals = Array.isArray(store.proposals) ? store.proposals : [];
  store.projects = store.projects || [];
  for (const p of store.projects) {
    if (p.defaultMode === undefined) p.defaultMode = null;
    if (!p.reviewPolicy) p.reviewPolicy = { onSubmit: "suggest", autoReopen: true };
  }
  for (const r of store.requirements || []) {
    r.kind = r.kind || "feature";
    r.acceptance = r.acceptance || "";
    r.docRefs = Array.isArray(r.docRefs) ? r.docRefs : [];
    r.changeLog = Array.isArray(r.changeLog) ? r.changeLog : [];
    r.dependsOn = Array.isArray(r.dependsOn) ? r.dependsOn : [];
    if (r.proposalId === undefined) r.proposalId = null;
    if (r.rejectNote === undefined) r.rejectNote = null;
  }
  for (const m of store.modules || []) {
    m.dependsOn = Array.isArray(m.dependsOn) ? m.dependsOn : [];
    if (m.depsReviewed === undefined) m.depsReviewed = false;
    if (m.proposalId === undefined) m.proposalId = null;
  }
  for (const t of store.tasks || []) {
    t.kind = t.kind || "feature";
    t.layer = t.layer || "fullstack";
    if (t.splitReason === undefined) t.splitReason = null;
    t.dependsOn = Array.isArray(t.dependsOn) ? t.dependsOn : [];
    if (!Array.isArray(t.reviewBlocks)) t.reviewBlocks = [];
    if (t.lastReviewId === undefined) t.lastReviewId = null;
    if (t.requirementChangedAt === undefined) t.requirementChangedAt = null;
  }
  for (const s of store.specs || []) {
    if (s.scope === undefined) s.scope = "global";
    if (!Array.isArray(s.revisions) || !s.revisions.length) {
      s.revisions = [{ at: s.updatedAt || s.createdAt || nowIso(), content: s.content || "", reason: "迁移：历史版本", source: "manual", by: "admin" }];
    }
  }
  for (const s of store.projectSessions || []) {
    if (s.mode === undefined) s.mode = null;
    if (!Array.isArray(s.expectations)) s.expectations = [];
    if (!Array.isArray(s.reviewRefs)) s.reviewRefs = [];
  }
  return store;
}

async function saveStore(file, store) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const serialized = JSON.stringify(store, null, 2) + "\n";
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, serialized, "utf8");
  await fs.rename(tmp, file);
}

async function withStore(file, mutator) {
  const store = await loadStore(file);
  const result = await mutator(store);
  await saveStore(file, store);
  return result;
}

// 只读访问：不回写文件（工作台与 agent 工具的高频读取走这里）
async function readStore(file, selector) {
  const store = await loadStore(file);
  return selector(store);
}

// 文档留版：标题/正文每次变更写一条 revision，每篇最多保留 50 版
function pushDocRevision(store, doc) {
  const docRevs = store.docRevisions.filter((r) => r.docId === doc.id);
  const revision = docRevs.reduce((max, r) => Math.max(max, r.revision), 0) + 1;
  store.docRevisions.push({
    id: nextId(store), docId: doc.id, revision,
    title: doc.title, content: doc.content, at: nowIso()
  });
  const kept = docRevs.map((r) => r.id);
  while (kept.length > 50) {
    const drop = kept.shift();
    store.docRevisions = store.docRevisions.filter((r) => r.id !== drop);
  }
  return revision;
}

function nextId(store) { return store.seq++; }
function nextCode(store, projectId, prefix) {
  const counters = store.counters[projectId] || (store.counters[projectId] = { REQ: 0, TASK: 0, DOC: 0, REV: 0 });
  counters[prefix] = (counters[prefix] || 0) + 1;
  return `${prefix}-${String(counters[prefix]).padStart(3, "0")}`;
}

function logActivity(store, entry) {
  store.activity.push({
    id: nextId(store),
    at: nowIso(),
    ...entry
  });
  if (store.activity.length > ACTIVITY_LIMIT) store.activity.splice(0, store.activity.length - ACTIVITY_LIMIT);
}

function findOr404(list, id, label) {
  const item = list.find((row) => row.id === Number(id));
  if (!item) fail(`未找到${label}：${id}`, 404);
  return item;
}

function userLabel(store, userId) {
  const user = store.users.find((row) => row.id === Number(userId));
  return user ? (user.displayName || user.username) : `用户${userId}`;
}

// ---- 任务汇总（纯逻辑，父任务进度/状态由子任务 rollup） ----

function childTasks(store, taskId) {
  return store.tasks.filter((t) => t.parentTaskId === taskId && t.status !== "cancelled");
}

function recomputeAncestors(store, taskId, userId) {
  const byId = new Map(store.tasks.map((t) => [t.id, t]));
  const chain = [];
  let cursor = byId.get(Number(taskId));
  cursor = cursor && cursor.parentTaskId ? byId.get(cursor.parentTaskId) : null;
  while (cursor) {
    const children = childTasks(store, cursor.id);
    if (children.length) {
      const weights = children.map((c) => (Number(c.estHours) > 0 ? Number(c.estHours) : 1));
      const total = weights.reduce((a, b) => a + b, 0);
      const progress = Math.min(100, Math.max(0, Math.round(
        children.reduce((acc, c, i) => acc + (Number(c.progress) || 0) * weights[i], 0) / total
      )));
      cursor.progress = progress;
      cursor.updatedAt = nowIso();
      if (cursor.autoProgress !== false) {
        const startedAt = children
          .map((c) => c.startedAt).filter(Boolean).sort()[0];
        if (startedAt) cursor.startedAt = startedAt;
        const allDone = children.every((c) => c.status === "done");
        const anyActive = children.some((c) => c.status === "doing" || c.status === "review");
        const allTodo = children.every((c) => c.status === "todo");
        let status = cursor.status;
        if (allDone && cursor.status !== "done") status = "review";
        else if (anyActive && cursor.status !== "done") status = "doing";
        else if (allTodo && (cursor.status === "doing" || cursor.status === "review")) status = "todo";
        if (status !== cursor.status) {
          logActivity(store, {
            projectId: cursor.projectId, userId: userId ?? 1,
            entity: "task", entityId: cursor.id, action: "status_change",
            summary: `任务 ${cursor.code}「${cursor.title}」随子任务汇总：状态 → ${status}`
          });
          cursor.status = status;
          if (status === "done") cursor.doneAt = nowIso();
          if (status === "doing" && !cursor.doneAt) cursor.doneAt = null;
        }
      }
      chain.push({ id: cursor.id, code: cursor.code, title: cursor.title, status: cursor.status, progress: cursor.progress });
    }
    cursor = cursor.parentTaskId ? byId.get(cursor.parentTaskId) : null;
  }
  return chain;
}

// ---- 依赖与就绪推导（模块 / 任务） ----

function moduleById(store, id) { return store.modules.find((m) => m.id === Number(id)) || null; }
function taskById(store, id) { return store.tasks.find((t) => t.id === Number(id)) || null; }
function taskBlockedBy(store, task) {
  return (task.dependsOn || []).map((id) => taskById(store, id)).filter((d) => d && !["done", "cancelled"].includes(d.status));
}
/** 模块就绪：依赖未完成 → blocked；无任务 → planned；全部完成 → done；有进行中 → in_progress；否则 ready */
function moduleReadiness(store, m, seen = new Set()) {
  if (seen.has(m.id)) return "blocked";
  seen.add(m.id);
  const deps = (m.dependsOn || []).map((id) => moduleById(store, id)).filter(Boolean);
  if (deps.some((d) => moduleReadiness(store, d, seen) !== "done")) return "blocked";
  const tops = store.tasks.filter((t) => t.moduleId === m.id && t.level === 1 && t.status !== "cancelled");
  if (!tops.length) return "planned";
  if (tops.every((t) => t.status === "done")) return "done";
  if (tops.some((t) => ["doing", "review"].includes(t.status))) return "in_progress";
  return "ready";
}
function moduleReaches(store, fromId, targetId, seen = new Set()) {
  if (Number(fromId) === Number(targetId)) return true;
  if (seen.has(fromId)) return false;
  seen.add(fromId);
  const m = moduleById(store, fromId);
  return (m ? m.dependsOn || [] : []).some((d) => moduleReaches(store, d, targetId, seen));
}
function taskReaches(store, fromId, targetId, seen = new Set()) {
  if (Number(fromId) === Number(targetId)) return true;
  if (seen.has(fromId)) return false;
  seen.add(fromId);
  const t = taskById(store, fromId);
  return (t ? t.dependsOn || [] : []).some((d) => taskReaches(store, d, targetId, seen));
}
function requirementDocSyncPending(req) { return (req.changeLog || []).some((c) => !c.syncedAt); }

/** 把一条变更记录追加到文档「## 变更记录」节（自动留版） */
function appendDocChange(store, doc, note, reqCode) {
  if (!/##\s*变更记录/.test(doc.content || "")) doc.content = (doc.content || "") + "\n\n## 变更记录\n";
  doc.content += `- ${nowIso().slice(0, 10)}${reqCode ? " " + reqCode : ""}：${note}\n`;
  pushDocRevision(store, doc);
  doc.updatedAt = nowIso();
  doc.version += 1;
  logActivity(store, {
    projectId: doc.projectId, userId: 1,
    entity: "doc", entityId: doc.id, action: "update",
    summary: `文档 ${doc.code} 同步变更记录：${note}`
  });
}
/** 把需求的某条变更记录同步到其关联文档（无关联则写总览） */
function syncRequirementToDocs(store, req, entry) {
  const docs = (req.docRefs || [])
    .map((code) => store.docs.find((d) => d.projectId === req.projectId && d.code === code))
    .filter(Boolean);
  if (!docs.length) {
    const overview = store.docs.find((d) => d.projectId === req.projectId && d.category === "overview");
    if (overview) docs.push(overview);
  }
  docs.forEach((d) => appendDocChange(store, d, entry.note, req.code));
  entry.syncedAt = docs.length ? nowIso() : null;
  entry.syncedTo = docs.map((d) => d.code);
  return docs;
}

// ---- 创建阶段步骤判定：解析总览文档「## 功能清单」下的条目（UI 步骤条与 agent 共用同一口径） ----
const OVERVIEW_HEADING = /^##\s*功能清单/;
function parseOverviewChecklist(content) {
  const items = [];
  let inList = false;
  String(content ?? "").split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trimEnd();
    if (/^##\s+/.test(line)) { inList = OVERVIEW_HEADING.test(line); return; }
    if (!inList) return;
    const m = line.match(/^\s*[-*]\s+(.+)$/);
    if (!m) return;
    const refs = [...m[1].matchAll(/\[\[([A-Z]+-\d+)\]\]/g)].map((x) => x[1]);
    const text = m[1].replace(/\[\[[A-Z]+-\d+\]\]/g, "").replace(/\s+/g, " ").trim();
    // 模板占位条目（整条被全角括号包住，如「（逐条列出功能…）」）不算功能项
    if (text && !/^（.*）$/.test(text)) items.push({ line: index, text, refs });
  });
  return items;
}
// 条目文本归一化（去引用/空白/强调符号），用于「功能清单条目 ⇄ 需求标题」匹配
function normItemText(s) {
  return String(s ?? "")
    .replace(/\[\[[A-Z]+-\d+\]\]/g, "")
    .replace(/[\s*`_—–\-|]/g, "")
    .toLowerCase();
}
/** 把新建需求的 [[REQ-xxx]] 回写到总览「功能清单」对应条目（文本匹配且尚无引用的行） */
function writeBackChecklistRefs(store, projectId, created) {
  const overview = store.docs.find((d) => d.projectId === projectId && d.category === "overview");
  if (!overview) return false;
  const byKey = new Map(created.map((r) => [normItemText(r.title), r]));
  let inList = false;
  let docUpdated = false;
  const lines = String(overview.content ?? "").split(/\r?\n/).map((raw) => {
    const line = raw.trimEnd();
    if (/^##\s+/.test(line)) { inList = OVERVIEW_HEADING.test(line); return raw; }
    if (!inList) return raw;
    const m = line.match(/^\s*[-*]\s+(.+)$/);
    if (!m || /\[\[[A-Z]+-\d+\]\]/.test(m[1])) return raw;
    const req = byKey.get(normItemText(m[1]));
    if (!req) return raw;
    docUpdated = true;
    return `${line} [[${req.code}]]`;
  });
  if (docUpdated) {
    overview.content = lines.join("\n");
    pushDocRevision(store, overview);
    overview.updatedAt = nowIso();
    overview.version += 1;
    logActivity(store, {
      projectId, userId: 1,
      entity: "doc", entityId: overview.id, action: "update",
      summary: `总览文档功能清单回写 ${created.length} 个需求引用`
    });
  }
  return docUpdated;
}

// 4 步主流程步骤条：① 总览文档 → ② 拆分方案 → ③ 任务执行 → ④ 审核验收
// 模块依赖与阶段改为按需辅助入口（拆方案/拆任务时由 agent 自动维护，不阻塞主流程）
function deriveStage(project, docs, requirements, modules, phases, tasks, reviews = []) {
  const overview = docs.find((d) => d.category === "overview") || null;
  const checklist = overview ? parseOverviewChecklist(overview.content) : [];
  const overviewReady = Boolean(overview)
    && (overview.status === "published" || checklist.length > 0 || !/（项目背景说明）/.test(overview.content || ""));
  const confirmed = requirements.filter((r) => REQ_ACTIVE.includes(r.status)).length;
  const drafts = requirements.filter((r) => ["draft", "rejected"].includes(r.status)).length;
  const activeTop = tasks.filter((t) => t.level === 1 && t.status !== "cancelled");
  const topDone = activeTop.filter((t) => t.status === "done").length;
  const allTopDone = activeTop.length > 0 && topDone === activeTop.length;
  const openReviews = (reviews || []).filter((r) => !["closed", "stale"].includes(r.status)).length;
  const closedReviews = (reviews || []).filter((r) => r.status === "closed").length;
  const defs = {
    docs: { key: "docs", label: "总览文档", tab: "docs", done: overviewReady, count: checklist.length, hint: "填背景/目标/范围/功能清单，或发起规划会话让 agent 起草" },
    proposal: { key: "proposal", label: "拆分方案", tab: "proposal", done: drafts === 0 && confirmed > 0, count: drafts || confirmed, alert: drafts > 0, hint: "逐条确认或打回草稿需求，定稿后即可拆成任务" },
    tasks: { key: "tasks", label: "任务执行", tab: "tasks", done: allTopDone, count: activeTop.length ? `${topDone}/${activeTop.length}` : 0, hint: "从已定稿需求拆出功能模块任务（前后端一起），逐个认领推进" },
    reviews: { key: "reviews", label: "审核验收", tab: "reviews", done: openReviews === 0 && (closedReviews > 0 || allTopDone), count: openReviews || closedReviews, alert: openReviews > 0, hint: openReviews ? `有 ${openReviews} 个未关闭审核待分析或验收` : "对未提交代码或会话记录发起审核，通过后人工验收" }
  };
  const status = project ? project.status : "creating";
  const steps = status === "maintaining"
    ? [{ ...defs.proposal, label: "需求 / 缺陷" }, { ...defs.tasks }, { ...defs.reviews }]
    : (status === "creating" ? [defs.docs, defs.proposal, defs.tasks, defs.reviews] : []);
  const current = (steps.find((s) => !s.done) || {}).key || null;
  const next = current ? steps.find((s) => s.key === current) : null;
  return {
    mode: status,
    steps,
    current,
    nextStep: next
      ? `下一步「${next.label}」：${next.hint}`
      : (steps.length ? (status === "creating" ? "主流程 4 步已就绪，可继续迭代或推进收尾" : "当前迭代各步已就绪") : null),
    overviewReady,
    checklist
  };
}

// ---- 模式建议（design / fix）：按项目状态、进行中任务、待确认需求、最近会话模式、项目默认模式打分 ----
function suggestMode(store, project) {
  const signals = [];
  let d = 0;
  let f = 0;
  if (project.status === "creating") { d++; signals.push("项目处于创建阶段"); } else { f++; signals.push("项目处于维护阶段"); }
  const pid = project.id;
  const active = store.tasks.filter((t) => t.projectId === pid && ["doing", "review"].includes(t.status));
  if (active.length) { f++; signals.push(`${active.length} 个任务进行中`); }
  const drafts = store.requirements.filter((r) => r.projectId === pid && ["draft", "rejected"].includes(r.status));
  if (drafts.length) { d++; signals.push(`${drafts.length} 条需求待确认`); }
  const last = (store.projectSessions || [])
    .filter((s) => s.projectId === pid && s.mode)
    .sort((a, b) => (b.linkedAt || "").localeCompare(a.linkedAt || ""))[0];
  if (last) { (last.mode === "design" ? d++ : f++); signals.push(`最近会话「${last.title}」为${last.mode === "design" ? "设计" : "修复"}模式`); }
  if (project.defaultMode) { (project.defaultMode === "design" ? d++ : f++); signals.push(`项目默认模式 ${project.defaultMode}`); }
  return { mode: d >= f ? "design" : "fix", signals };
}

// ---- 任务变更后的阶段 / 项目推进提示（只提示，由用户确认） ----
function progressHints(store, task) {
  let phaseReady = false, projectReady = false, phaseName = null;
  const projectPhases = store.phases.filter((p) => p.projectId === task.projectId);
  const project = store.projects.find((p) => p.id === task.projectId);
  if (task.phaseId) {
    const top = store.tasks.filter((t) => t.phaseId === task.phaseId && t.level === 1 && t.status !== "cancelled");
    const phase = store.phases.find((p) => p.id === task.phaseId);
    phaseName = phase ? phase.name : null;
    phaseReady = Boolean(phase) && phase.status !== "done" && top.length > 0 && top.every((t) => t.status === "done");
  }
  if (project && project.status === "creating") {
    if (projectPhases.length > 0) {
      projectReady = projectPhases.every((p) => p.status === "done");
    } else {
      const activeTop = store.tasks.filter((t) => t.projectId === task.projectId && t.level === 1 && t.status !== "cancelled");
      const openReviews = (store.reviews || []).filter((r) => r.projectId === task.projectId && !["closed", "stale"].includes(r.status));
      projectReady = activeTop.length > 0 && activeTop.every((t) => t.status === "done") && openReviews.length === 0;
    }
  }
  return { phaseReady, phaseName, projectReady };
}

// ---- 批量建任务（需求拆任务 / 拆分向导 / agent pm_break_down_tasks 共用） ----
// parent 为空 → 顶层任务；否则为 parent 的子任务（继承父任务的需求/模块/阶段/负责人/类型/交付层）
function insertTasks(store, parent, items, preset, userId) {
  const created = [];
  const projectId = parent ? parent.projectId : Number(preset.projectId);
  const pickVal = (...vals) => {
    for (const v of vals) { if (v !== undefined && v !== null && v !== "") return v; }
    return null;
  };
  const num = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
  for (const item of items) {
    const title = cleanText(item && item.title, 255);
    if (!title) continue;
    const task = {
      id: nextId(store), projectId,
      code: nextCode(store, projectId, "TASK"),
      title,
      kind: pickVal(item && item.kind, parent && parent.kind, preset.kind, "feature"),
      layer: pickVal(item && item.layer, parent && parent.layer, preset.layer, "fullstack"),
      splitReason: pickVal(item && item.splitReason, preset.splitReason, null),
      detail: String((item && item.detail) ?? ""),
      parentTaskId: parent ? parent.id : null,
      level: parent ? parent.level + 1 : 1,
      requirementId: pickVal(item && item.requirementId, parent && parent.requirementId, preset.requirementId),
      moduleId: pickVal(item && item.moduleId, parent && parent.moduleId, preset.moduleId),
      phaseId: pickVal(item && item.phaseId, parent && parent.phaseId, preset.phaseId),
      assigneeUserId: pickVal(item && item.assigneeUserId, parent && parent.assigneeUserId, preset.assigneeUserId),
      dependsOn: Array.isArray(item && item.dependsOn) ? item.dependsOn.map(Number) : [],
      status: "todo", progress: 0, autoProgress: Boolean(parent),
      estHours: item && item.estHours ? Number(item.estHours) : null,
      startedAt: null, doneAt: null,
      handoffs: [], reviewBlocks: [], lastReviewId: null, requirementChangedAt: null,
      createdAt: nowIso(), updatedAt: nowIso(), version: 1
    };
    store.tasks.push(task);
    created.push(task);
    logActivity(store, {
      projectId: task.projectId, userId,
      entity: "task", entityId: task.id, action: "create",
      summary: `新建任务 ${task.code}「${task.title}」${parent ? `（${parent.code} 的子任务）` : ""}${task.layer !== "fullstack" && !parent ? `（按层拆分：${task.layer}${task.splitReason ? "，原因：" + task.splitReason : ""}）` : ""}`
    });
  }
  return created;
}

// ---- 审核：变更集快照（只读 git：rev-parse / status / diff），失败时降级记录原因 ----
async function gitSnapshot(cwd) {
  if (!cwd) return { available: false, error: "未知工作区路径，无法读取 git 变更集" };
  const run = (args) => execFileAsync("git", args, { cwd, timeout: 15000, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
  try {
    const head = (await run(["rev-parse", "--short", "HEAD"])).stdout.trim();
    const status = (await run(["status", "--porcelain", "-z"])).stdout;
    const entries = status.split("\0").filter(Boolean);
    const files = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const code = entry.slice(0, 2);
      const filePath = entry.slice(3);
      if (code[0] === "R" || code[0] === "C") i++; // 重命名/复制：-z 模式下原路径占下一项
      files.push({ path: filePath, status: code.trim() || "?", add: 0, del: 0 });
    }
    try {
      const numstat = (await run(["diff", "HEAD", "--numstat"])).stdout;
      const stat = new Map();
      for (const line of numstat.split(/\r?\n/)) {
        const m = line.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
        if (m) stat.set(m[3], { add: m[1] === "-" ? 0 : Number(m[1]), del: m[2] === "-" ? 0 : Number(m[2]) });
      }
      files.forEach((f) => { const s = stat.get(f.path); if (s) { f.add = s.add; f.del = s.del; } });
    } catch { /* 无差异或 git 旧版本：忽略 */ }
    let diff = "";
    try { diff = (await run(["diff", "HEAD"])).stdout; } catch { diff = ""; }
    const diffHash = createHash("sha1")
      .update(diff)
      .update("\0" + files.map((f) => `${f.status} ${f.path}`).join("\n"))
      .digest("hex").slice(0, 12);
    const add = files.reduce((a, f) => a + f.add, 0);
    const del = files.reduce((a, f) => a + f.del, 0);
    return { available: true, head, files, diffHash, stat: `${files.length} files changed, +${add} −${del}`, capturedAt: nowIso() };
  } catch (error) {
    const message = error instanceof Error ? (error.stderr || error.message) : String(error);
    return { available: false, error: `git 不可用：${String(message).split(/\r?\n/)[0].slice(0, 200)}` };
  }
}

// 规范化审核报告里的 findings / expectations / specSuggestions（接受数组或 JSON 字符串）
function parseMaybeJson(value) {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return [];
    try { const parsed = JSON.parse(text); return Array.isArray(parsed) ? parsed : parsed ? [parsed] : []; } catch { return []; }
  }
  return typeof value === "object" ? [value] : [];
}
function normalizeFindings(value) {
  return parseMaybeJson(value).slice(0, 100).map((f, index) => ({
    id: cleanText(f && f.id, 40) || `f${index + 1}`,
    severity: pick(f && (f.severity || f.sev), SEVERITIES, "minor"),
    category: pick(f && f.category, FINDING_CATEGORIES, "conformance"),
    file: cleanText(f && f.file, 300) || null,
    line: f && f.line !== undefined && f.line !== null && f.line !== "" ? Number(f.line) || null : null,
    title: cleanText(f && f.title, 255) || `意见 ${index + 1}`,
    detail: String((f && f.detail) ?? "").slice(0, 2000),
    suggestion: String((f && f.suggestion) ?? "").slice(0, 1000),
    state: "open"
  }));
}
function normalizeExpectations(value) {
  return parseMaybeJson(value).slice(0, 100).map((e, index) => {
    const src = (e && e.source) || {};
    return {
      text: cleanText(e && e.text, 500) || `要求 ${index + 1}`,
      source: {
        sessionId: cleanText(src.sessionId, 120) || null,
        role: src.role === "assistant" ? "assistant" : "user",
        index: Number.isFinite(Number(src.index)) ? Number(src.index) : index
      },
      status: pick(e && e.status, ["met", "partial", "unmet", "n/a"], "unmet"),
      evidence: cleanText(e && e.evidence, 500)
    };
  });
}
function normalizeSpecSuggestions(value) {
  return parseMaybeJson(value).slice(0, 20).map((s) => ({
    category: pick(s && s.category, SPEC_CATEGORIES, "lessons"),
    title: cleanText(s && s.title, 128) || "未命名规范建议",
    content: String((s && s.content) ?? "").slice(0, 4000),
    applied: false
  }));
}

// ---- 服务 ----

function createService(options) {
  const file = options.file;
  let sessionQuery = null; // 可选注入的会话查询服务（dsh-session-query）
  let hostInvoke = null; // 可选注入的宿主网关调用（typertGateway：新建会话 / 派发命令 / 发消息）
  const settings = {
    deviceName: cleanText(options.deviceName, 60) || "本机",
    localWorkspaceName: cleanText(options.localWorkspaceName, 120),
    defaultUserId: clampInt(options.defaultUserId, 1, 1, Number.MAX_SAFE_INTEGER)
  };

  const attachSessionQuery = (sq) => { sessionQuery = sq || null; };
  const attachHostGateway = (fn) => { hostInvoke = typeof fn === "function" ? fn : null; };

  // 当前会话：Host 契约 Agent = { id: SessionId }
  const resolveSessionIdFromExec = (exec) => {
    const id = exec && exec.agent && exec.agent.id;
    return typeof id === "string" && id.trim() ? id.trim() : null;
  };

  // 当前会话的工作目录：经 sessionQuery 读会话 header.cwd（服务缺失或读不到时返回 null，按"未知工作区"处理）
  const resolveCwdFromExec = async (exec) => {
    const sessionId = resolveSessionIdFromExec(exec);
    if (!sessionId || !sessionQuery) return null;
    const release = async (lease) => {
      if (!lease) return;
      try {
        if (typeof lease[Symbol.asyncDispose] === "function") await lease[Symbol.asyncDispose]();
        else if (typeof lease[Symbol.dispose] === "function") lease[Symbol.dispose]();
        else if (typeof lease.dispose === "function") lease.dispose();
      } catch { /* 释放失败不影响结果 */ }
    };
    try {
      if (typeof sessionQuery.observeSession === "function") {
        const obs = await sessionQuery.observeSession(sessionId, { projectionMode: "none" });
        try {
          const cwd = obs && obs.header && obs.header.cwd;
          if (cwd) return String(cwd);
        } finally {
          await release(obs);
        }
      }
      if (typeof sessionQuery.readSession === "function") {
        const snap = await sessionQuery.readSession(sessionId);
        const cwd = snap && snap.session && snap.session.cwd;
        if (cwd) return String(cwd);
      }
    } catch { /* 读不到 cwd：交给上层按未绑定处理 */ }
    return null;
  };

  const parseRefs = (...texts) => {
    const found = new Set();
    for (const text of texts) {
      const s = String(text ?? "");
      for (const m of s.matchAll(/\[\[([A-Z]+-\d+)\]\]/g)) found.add(m[1]);
    }
    return [...found];
  };

  // 读取 DSH 侧栏工作区列表（左侧「工作区」面板的数据源，只读）
  const dshWorkspaceList = async () => {
    const home = process.env.DSH_HOME && String(process.env.DSH_HOME).trim()
      ? path.resolve(String(process.env.DSH_HOME).trim())
      : path.join(os.homedir(), ".dsh");
    const regFile = path.join(home, "storages", "workspace.json");
    try {
      const raw = JSON.parse(await fs.readFile(regFile, "utf8"));
      const table = raw && raw.tables && raw.tables.workspaces ? raw.tables.workspaces : {};
      const workspaces = Object.entries(table)
        .map(([id, w]) => ({ id, title: String((w && w.title) || id), path: String((w && w.path) || "") }))
        .sort((a, b) => a.title.localeCompare(b.title));
      return { file: regFile, workspaces };
    } catch (error) {
      if (error && error.code === "ENOENT") return { file: regFile, workspaces: [] };
      throw new PsError(`读取 DSH 工作区列表失败：${error instanceof Error ? error.message : String(error)}`, 500);
    }
  };

  const normPath = (p) => String(p || "").replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
  // 按路径匹配 DSH 工作区（最长前缀优先：嵌套工作区取更深的那个）
  const matchWorkspaceByPath = async (cwd) => {
    const target = normPath(cwd);
    if (!target) return null;
    const reg = await dshWorkspaceList();
    let best = null;
    for (const w of reg.workspaces) {
      const base = normPath(w.path);
      if (!base) continue;
      if (target === base || target.startsWith(base + "\\")) {
        if (!best || base.length > normPath(best.path).length) best = w;
      }
    }
    return best;
  };
  // 工作区名 → 注册表里的本机路径（绑定时随动保存）
  const registryPathOf = async (title) => {
    const reg = await dshWorkspaceList();
    const w = reg.workspaces.find((x) => x.title === title);
    return w ? w.path : "";
  };

  const projectBundle = (store, projectId) => {
    const pid = Number(projectId);
    const project = store.projects.find((p) => p.id === pid) || null;
    const docs = store.docs.filter((d) => d.projectId === pid);
    const requirements = store.requirements.filter((r) => r.projectId === pid);
    const modulesRaw = store.modules.filter((m) => m.projectId === pid);
    const tasksRaw = store.tasks.filter((t) => t.projectId === pid);
    const specs = store.specs.filter((s) => s.projectId === pid);
    const tasks = tasksRaw.map((t) => ({ ...t, blockedBy: taskBlockedBy(store, t).map((d) => d.code) }));
    const modules = modulesRaw.map((m) => ({ ...m, readiness: moduleReadiness(store, m) }));
    const proposals = (store.proposals || [])
      .filter((p) => p.projectId === pid)
      .sort((a, b) => (b.at || "").localeCompare(a.at || ""));
    const reviews = (store.reviews || [])
      .filter((r) => r.projectId === pid)
      .sort((a, b) => (b.startedAt || "").localeCompare(a.startedAt || ""))
      .map((r) => {
        const stale = ["requested", "running"].includes(r.status) && (Date.now() - new Date(r.startedAt).getTime()) > REVIEW_TIMEOUT_MS;
        const task = taskById(store, r.taskId);
        return { ...r, stale, taskCode: task ? task.code : null, taskTitle: task ? task.title : null };
      });
    // 阶段：顶层任务完成度 + 「全部完成即可标记阶段完成」就绪态（只提示，不自动改状态）
    const phases = store.phases
      .filter((p) => p.projectId === pid)
      .sort((a, b) => a.sort - b.sort)
      .map((p) => {
        const top = tasks.filter((t) => t.phaseId === p.id && t.level === 1 && t.status !== "cancelled");
        const topDone = top.filter((t) => t.status === "done").length;
        return {
          ...p, topTasks: top.length, topDone,
          readyToComplete: p.status !== "done" && top.length > 0 && topDone === top.length
        };
      });
    const stage = deriveStage(project, docs, requirements, modules, phases, tasks, reviews);
    const currentPhase = phases.find((p) => p.status !== "done") || null;
    const activeTop = tasks.filter((t) => t.level === 1 && t.status !== "cancelled");
    const allTopDone = activeTop.length > 0 && activeTop.every((t) => t.status === "done");
    const openReviews = reviews.filter((r) => !["closed", "stale"].includes(r.status));
    const allPhasesDone = phases.length > 0
      ? phases.every((p) => p.status === "done")
      : (allTopDone && openReviews.length === 0);
    const leafTasks = tasks.filter((t) => !tasks.some((c) => c.parentTaskId === t.id));
    const summary = {
      readyTasks: leafTasks.filter((t) => t.status === "todo" && !t.blockedBy.length).map((t) => t.code),
      blockedTasks: tasks.filter((t) => t.blockedBy.length && t.status !== "done" && t.status !== "cancelled").map((t) => ({ code: t.code, blockedBy: t.blockedBy })),
      pendingConfirmations: requirements.filter((r) => ["draft", "rejected"].includes(r.status)).map((r) => ({ code: r.code, title: r.title, status: r.status })),
      openReviews: openReviews.map((r) => ({ code: r.code, type: r.type, status: r.status, taskCode: r.taskCode })),
      docSyncPending: requirements.filter(requirementDocSyncPending).map((r) => ({ code: r.code, title: r.title }))
    };
    return {
      project, users: store.users, docs, requirements, modules, phases, tasks, specs, proposals, reviews,
      sessions: (store.projectSessions || [])
        .filter((s) => s.projectId === pid)
        .sort((a, b) => (b.linkedAt || "").localeCompare(a.linkedAt || "")),
      activity: store.activity.filter((a) => a.projectId === pid).slice(-100).reverse(),
      modeSuggestion: project ? suggestMode(store, project) : null,
      summary,
      stage: {
        ...stage,
        currentPhase: currentPhase
          ? { id: currentPhase.id, name: currentPhase.name, status: currentPhase.status, plannedEndDate: currentPhase.plannedEndDate }
          : null,
        allPhasesDone,
        readyForMaintenance: Boolean(project) && project.status === "creating" && allPhasesDone
      }
    };
  };

  /** 需求变更：写 changeLog，可同步到关联文档（留版），并给相关任务打「需求已变更」 */
  const applyRequirementChange = (store, req, note, syncDocs) => {
    const entry = { at: nowIso(), note: note || "变更", by: userLabel(store, settings.defaultUserId), syncedAt: null };
    req.changeLog.push(entry);
    if (syncDocs) syncRequirementToDocs(store, req, entry);
    const now = nowIso();
    store.tasks.filter((t) => t.requirementId === req.id).forEach((t) => { t.requirementChangedAt = now; });
    return entry;
  };

  const service = {
    settings,
    // 供 apply() 挂载可选的会话查询服务 / 宿主网关
    attachSessionQuery,
    attachHostGateway,

    // ---- 工作区与绑定 ----
    async workspaceList() {
      return withStore(file, (store) => ({
        deviceName: settings.deviceName,
        localWorkspaceName: settings.localWorkspaceName,
        workspaces: store.workspaces,
        bindings: store.bindings
      }));
    },
    async workspaceCreate(args) {
      const wsName = cleanText(args.name, 64);
      if (!wsName) fail("工作区名称不能为空", 422);
      return withStore(file, (store) => {
        if (store.workspaces.some((w) => w.name === wsName)) fail("工作区名称已存在", 409);
        const workspace = {
          id: nextId(store), name: wsName,
          description: cleanText(args.description, 255),
          ownerUserId: settings.defaultUserId,
          createdAt: nowIso(), updatedAt: nowIso()
        };
        store.workspaces.push(workspace);
        logActivity(store, {
          projectId: 0, userId: settings.defaultUserId,
          entity: "workspace", entityId: workspace.id, action: "create",
          summary: `创建工作区「${workspace.name}」`
        });
        return { workspace };
      });
    },
    async bindingSave(args) {
      const projectId = Number(args.projectId);
      const wsName = cleanText(args.dshWorkspaceName ?? args.localWorkspaceName, 120);
      if (!projectId || !wsName) fail("项目与本机工作区名均不能为空", 422);
      // 本机路径随动：前端不传时按工作区名从注册表补齐
      const localPath = cleanText(args.localPath, 512) || cleanText(await registryPathOf(wsName), 512);
      return withStore(file, (store) => {
        findOr404(store.projects, projectId, "项目");
        const deviceName = cleanText(args.deviceName, 60) || settings.deviceName;
        const clash = store.bindings.find((b) =>
          b.deviceName === deviceName && b.dshWorkspaceName === wsName && b.projectId !== projectId
        );
        if (clash) fail(`本机工作区「${wsName}」已绑定到其他项目，请先解绑或换一个工作区`, 409);
        let binding = store.bindings.find((b) =>
          b.projectId === projectId && b.deviceName === deviceName && b.dshWorkspaceName === wsName
        );
        if (!binding) {
          binding = {
            id: nextId(store), projectId, deviceName,
            dshWorkspaceName: wsName,
            localPath,
            createdAt: nowIso(), lastSyncAt: nowIso()
          };
          store.bindings.push(binding);
        } else {
          binding.localPath = localPath;
          binding.lastSyncAt = nowIso();
        }
        return { binding, bindings: store.bindings };
      });
    },
    async bindingDelete(args) {
      return withStore(file, (store) => {
        const id = Number(args.id);
        const before = store.bindings.length;
        store.bindings = store.bindings.filter((b) => b.id !== id);
        if (store.bindings.length === before) fail("未找到该绑定", 404);
        return { bindings: store.bindings };
      });
    },

    // ---- 项目（顶层单元；创建时可同时绑定本机工作区） ----
    async projectList() {
      return withStore(file, (store) => ({
        deviceName: settings.deviceName,
        localWorkspaceName: settings.localWorkspaceName,
        projects: store.projects,
        bindings: store.bindings
      }));
    },
    async projectCreate(args) {
      const code = cleanText(args.code, 32).toUpperCase();
      const pjName = cleanText(args.name, 128);
      if (!code || !pjName) fail("项目代号与名称不能为空", 422);
      if (!/^[A-Z][A-Z0-9_]{1,31}$/.test(code)) fail("项目代号需为 2-32 位大写字母/数字（如 PAY）", 422);
      const bind = args.bind || {};
      const bindWsName = cleanText(bind.dshWorkspaceName, 120);
      const bindLocalPath = bindWsName
        ? (cleanText(bind.localPath, 512) || cleanText(await registryPathOf(bindWsName), 512))
        : "";
      return withStore(file, (store) => {
        if (args.workspaceId) findOr404(store.workspaces, args.workspaceId, "工作区"); // 兼容旧调用
        if (store.projects.some((p) => p.code === code)) fail("项目代号已存在", 409);
        const project = {
          id: nextId(store),
          workspaceId: 0,
          code, name: pjName,
          description: cleanText(args.description, 2000),
          status: pick(args.status, PROJECT_STATUSES, "creating"),
          leadUserId: settings.defaultUserId,
          defaultMode: pick(args.defaultMode, MODES, null),
          reviewPolicy: { onSubmit: "suggest", autoReopen: true },
          createdAt: nowIso(), updatedAt: nowIso(), version: 1
        };
        store.projects.push(project);
        // 建项目自动生成「总览」文档，引导文档先行
        store.docs.push(makeOverviewDoc(store, project));
        // 可选：创建时同时绑定本机工作区（一台设备上每个 DSH 工作区只能对应一个项目）
        let binding = null;
        const wsName = bindWsName;
        if (wsName) {
          const deviceName = cleanText(bind.deviceName, 60) || settings.deviceName;
          const clash = store.bindings.find((b) => b.deviceName === deviceName && b.dshWorkspaceName === wsName);
          if (clash) fail(`本机工作区「${wsName}」已绑定到其他项目，请先解绑或换一个工作区`, 409);
          binding = {
            id: nextId(store), projectId: project.id, deviceName,
            dshWorkspaceName: wsName,
            localPath: bindLocalPath,
            createdAt: nowIso(), lastSyncAt: nowIso()
          };
          store.bindings.push(binding);
        }
        logActivity(store, {
          projectId: project.id, userId: settings.defaultUserId,
          entity: "project", entityId: project.id, action: "create",
          summary: `创建项目 ${project.code}「${project.name}」${binding ? `（绑定本机工作区 ${binding.dshWorkspaceName}）` : ""}`
        });
        return { project, binding };
      });
    },
    async projectUpdate(args) {
      return withStore(file, (store) => {
        const project = findOr404(store.projects, args.id, "项目");
        const patch = args.patch || {};
        if (patch.name !== undefined) project.name = cleanText(patch.name, 128) || project.name;
        if (patch.description !== undefined) project.description = cleanText(patch.description, 2000);
        if (patch.defaultMode !== undefined) project.defaultMode = pick(patch.defaultMode, MODES, null);
        if (patch.reviewPolicy && typeof patch.reviewPolicy === "object") {
          project.reviewPolicy = {
            onSubmit: pick(patch.reviewPolicy.onSubmit, ["suggest", "require", "off"], project.reviewPolicy?.onSubmit || "suggest"),
            autoReopen: patch.reviewPolicy.autoReopen === undefined ? (project.reviewPolicy?.autoReopen ?? true) : Boolean(patch.reviewPolicy.autoReopen)
          };
          logActivity(store, {
            projectId: project.id, userId: settings.defaultUserId,
            entity: "project", entityId: project.id, action: "update",
            summary: `审核策略：提验收时${{ suggest: "提示审核", require: "要求通过的审核", off: "不检查" }[project.reviewPolicy.onSubmit]}，不通过${project.reviewPolicy.autoReopen ? "自动回到进行中" : "仅提示"}`
          });
        }
        if (patch.status !== undefined) {
          const status = pick(patch.status, PROJECT_STATUSES, project.status);
          if (status !== project.status) {
            logActivity(store, {
              projectId: project.id, userId: settings.defaultUserId,
              entity: "project", entityId: project.id, action: "status_change",
              summary: `项目 ${project.code} 状态：${project.status} → ${status}`
            });
            project.status = status;
          }
        }
        project.updatedAt = nowIso();
        project.version += 1;
        return { project };
      });
    },
    async projectOpen(args) {
      return readStore(file, (store) => projectBundle(store, args.id));
    },
    async projectDelete(args) {
      return withStore(file, (store) => {
        const project = findOr404(store.projects, args.id, "项目");
        const pid = project.id;
        if (store.tasks.some((t) => t.projectId === pid && t.status !== "done" && t.status !== "cancelled")) {
          fail("项目仍有未完成任务，无法删除", 409);
        }
        store.projects = store.projects.filter((p) => p.id !== pid);
        store.docs = store.docs.filter((d) => d.projectId !== pid);
        store.docRevisions = store.docRevisions.filter((r) => !store.docs.some((d) => d.id === r.docId));
        store.requirements = store.requirements.filter((r) => r.projectId !== pid);
        store.modules = store.modules.filter((m) => m.projectId !== pid);
        store.phases = store.phases.filter((p) => p.projectId !== pid);
        store.tasks = store.tasks.filter((t) => t.projectId !== pid);
        store.specs = store.specs.filter((s) => s.projectId !== pid);
        store.reviews = (store.reviews || []).filter((r) => r.projectId !== pid);
        store.proposals = (store.proposals || []).filter((p) => p.projectId !== pid);
        store.projectSessions = (store.projectSessions || []).filter((s) => s.projectId !== pid);
        delete store.counters[pid];
        return { deleted: pid };
      });
    },

    // ---- 功能文档（树形 + 版本历史） ----
    async docCreate(args) {
      const title = cleanText(args.title, 255);
      if (!title) fail("文档标题不能为空", 422);
      return withStore(file, (store) => {
        findOr404(store.projects, args.projectId, "项目");
        let level = 1, cursor = null;
        if (args.parentId) {
          cursor = findOr404(store.docs, args.parentId, "父文档");
          level = 2;
        }
        const doc = {
          id: nextId(store), projectId: Number(args.projectId),
          parentId: cursor ? cursor.id : null,
          code: nextCode(store, Number(args.projectId), "DOC"),
          title,
          category: pick(args.category, DOC_CATEGORIES, "feature"),
          content: String(args.content ?? ""),
          relatedModuleId: args.relatedModuleId ? Number(args.relatedModuleId) : null,
          relatedRequirementId: args.relatedRequirementId ? Number(args.relatedRequirementId) : null,
          status: pick(args.status, DOC_STATUSES, "draft"),
          sort: 0, createdAt: nowIso(), updatedAt: nowIso(), version: 1
        };
        store.docs.push(doc);
        logActivity(store, {
          projectId: doc.projectId, userId: settings.defaultUserId,
          entity: "doc", entityId: doc.id, action: "create",
          summary: `新建文档 ${doc.code}「${doc.title}」`
        });
        return { doc };
      });
    },
    async docUpdate(args) {
      return withStore(file, (store) => {
        const doc = findOr404(store.docs, args.id, "文档");
        const patch = args.patch || {};
        const contentChanged = patch.content !== undefined && patch.content !== doc.content;
        const titleChanged = patch.title !== undefined && cleanText(patch.title, 255) !== doc.title;
        if (titleChanged) doc.title = cleanText(patch.title, 255) || doc.title;
        if (patch.category !== undefined) doc.category = pick(patch.category, DOC_CATEGORIES, doc.category);
        if (contentChanged) doc.content = String(patch.content ?? "");
        if (patch.status !== undefined) doc.status = pick(patch.status, DOC_STATUSES, doc.status);
        if (patch.relatedModuleId !== undefined) doc.relatedModuleId = patch.relatedModuleId ? Number(patch.relatedModuleId) : null;
        if (patch.relatedRequirementId !== undefined) doc.relatedRequirementId = patch.relatedRequirementId ? Number(patch.relatedRequirementId) : null;
        if (contentChanged || titleChanged) {
          pushDocRevision(store, doc);
        }
        doc.updatedAt = nowIso();
        doc.version += 1;
        return { doc };
      });
    },
    async docDelete(args) {
      return withStore(file, (store) => {
        const doc = findOr404(store.docs, args.id, "文档");
        const collectIds = (id, acc) => {
          acc.push(id);
          store.docs.filter((d) => d.parentId === id).forEach((child) => collectIds(child.id, acc));
          return acc;
        };
        const removed = collectIds(doc.id, []);
        store.docs = store.docs.filter((d) => !removed.includes(d.id));
        store.docRevisions = store.docRevisions.filter((r) => !removed.includes(r.docId));
        return { removed };
      });
    },
    async docRevisions(args) {
      return withStore(file, (store) => {
        const doc = findOr404(store.docs, args.id, "文档");
        return {
          doc,
          revisions: store.docRevisions
            .filter((r) => r.docId === doc.id)
            .sort((a, b) => b.revision - a.revision)
        };
      });
    },
    async docRollback(args) {
      return withStore(file, (store) => {
        const doc = findOr404(store.docs, args.id, "文档");
        const revision = store.docRevisions.find(
          (r) => r.docId === doc.id && r.revision === Number(args.revision)
        );
        if (!revision) fail("未找到该版本", 404);
        doc.title = revision.title;
        doc.content = revision.content;
        pushDocRevision(store, doc);
        doc.updatedAt = nowIso();
        doc.version += 1;
        logActivity(store, {
          projectId: doc.projectId, userId: settings.defaultUserId,
          entity: "doc", entityId: doc.id, action: "rollback",
          summary: `文档 ${doc.code} 回滚到版本 r${revision.revision}`
        });
        return { doc };
      });
    },

    // ---- 需求（拆分方案的载体：draft / rejected → confirmed 才能拆任务） ----
    async requirementCreate(args) {
      // 单个（title）或批量（titles[]）；fromOverview=true 时把 [[REQ-00x]] 回写到总览「功能清单」对应条目（留一版文档历史）
      const titles = Array.isArray(args.titles)
        ? args.titles.map((t) => cleanText(t, 255)).filter(Boolean)
        : [cleanText(args.title, 255)].filter(Boolean);
      if (!titles.length) fail("需求标题不能为空", 422);
      const fromOverview = Boolean(args.fromOverview);
      const source = cleanText(args.source, 255) || (fromOverview ? "总览文档·功能清单" : "");
      return withStore(file, (store) => {
        const projectId = Number(args.projectId);
        findOr404(store.projects, projectId, "项目");
        const created = [];
        for (const title of titles) {
          const req = {
            id: nextId(store), projectId: Number(args.projectId),
            code: nextCode(store, Number(args.projectId), "REQ"),
            title,
            kind: pick(args.kind, TASK_KINDS, "feature"),
            detail: String(args.detail ?? ""),
            acceptance: String(args.acceptance ?? ""),
            priority: pick(args.priority, PRIORITIES, "P2"),
            status: pick(args.status, ["draft", "confirmed"], "draft"),
            source,
            moduleId: args.moduleId ? Number(args.moduleId) : null,
            dependsOn: [],
            docRefs: [],
            changeLog: [{ at: nowIso(), note: "新建", by: "admin", syncedAt: nowIso() }],
            proposalId: args.proposalId ? Number(args.proposalId) : null,
            rejectNote: null,
            createdAt: nowIso(), updatedAt: nowIso(), version: 1
          };
          store.requirements.push(req);
          created.push(req);
          logActivity(store, {
            projectId, userId: settings.defaultUserId,
            entity: "requirement", entityId: req.id, action: "create",
            summary: `新增需求 ${req.code}「${req.title}」（${req.status}）${fromOverview ? "（来自总览功能清单）" : ""}`
          });
        }
        const docUpdated = fromOverview ? writeBackChecklistRefs(store, projectId, created) : false;
        return created.length === 1
          ? { requirement: created[0], requirements: created, docUpdated }
          : { requirements: created, docUpdated };
      });
    },
    async requirementUpdate(args) {
      return withStore(file, (store) => {
        const req = findOr404(store.requirements, args.id, "需求");
        const patch = args.patch || {};
        const before = { title: req.title, detail: req.detail, acceptance: req.acceptance };
        if (patch.title !== undefined) req.title = cleanText(patch.title, 255) || req.title;
        if (patch.detail !== undefined) req.detail = String(patch.detail ?? "");
        if (patch.acceptance !== undefined) req.acceptance = String(patch.acceptance ?? "");
        if (patch.priority !== undefined) req.priority = pick(patch.priority, PRIORITIES, req.priority);
        if (patch.kind !== undefined) req.kind = pick(patch.kind, TASK_KINDS, req.kind);
        if (patch.moduleId !== undefined) req.moduleId = patch.moduleId ? Number(patch.moduleId) : null;
        if (patch.docRefs !== undefined) {
          req.docRefs = (Array.isArray(patch.docRefs) ? patch.docRefs : String(patch.docRefs || "").split(/[,，\s]+/))
            .map((c) => cleanText(c, 20).toUpperCase()).filter((c) => /^DOC-\d+$/.test(c));
        }
        if (patch.proposalId !== undefined) req.proposalId = patch.proposalId ? Number(patch.proposalId) : null;
        const contentChanged = before.title !== req.title || before.detail !== req.detail || before.acceptance !== req.acceptance;
        if (contentChanged) {
          const note = cleanText(patch.changeNote, 1000) || `变更：${before.title !== req.title ? `标题「${before.title}」→「${req.title}」` : "说明 / 验收标准更新"}`;
          applyRequirementChange(store, req, note, patch.syncDocs !== false);
          if (req.status === "rejected") {
            req.status = "draft";
            req.rejectNote = null;
            logActivity(store, {
              projectId: req.projectId, userId: settings.defaultUserId,
              entity: "requirement", entityId: req.id, action: "status_change",
              summary: `需求 ${req.code} 按打回意见修订：rejected → draft`
            });
          }
        }
        if (patch.status !== undefined) {
          const status = pick(patch.status, REQ_STATUSES, req.status);
          if (status === "rejected" && !cleanText(patch.rejectNote, 1000) && !req.rejectNote) fail("打回需求必须填写意见（rejectNote）", 422);
          if (status === "confirmed" && req.status === "rejected" && !contentChanged) fail("已打回的需求请先按意见修改（填写 changeNote），再确认定稿", 409);
          if (status !== req.status) {
            if (status === "rejected") {
              req.rejectNote = cleanText(patch.rejectNote, 1000) || req.rejectNote;
              const entry = { at: nowIso(), note: `打回：${req.rejectNote}`, by: userLabel(store, settings.defaultUserId), syncedAt: null };
              req.changeLog.push(entry);
              syncRequirementToDocs(store, req, entry);
            }
            logActivity(store, {
              projectId: req.projectId, userId: settings.defaultUserId,
              entity: "requirement", entityId: req.id, action: "status_change",
              summary: `需求 ${req.code} 状态：${req.status} → ${status}`
            });
            req.status = status;
            if (status === "confirmed") req.rejectNote = null;
          }
        }
        req.updatedAt = nowIso();
        req.version += 1;
        return { requirement: req };
      });
    },
    async requirementDelete(args) {
      return withStore(file, (store) => {
        const req = findOr404(store.requirements, args.id, "需求");
        if (store.tasks.some((t) => t.requirementId === req.id)) fail("该需求下仍有任务，先处理任务再删除", 409);
        store.requirements = store.requirements.filter((r) => r.id !== req.id);
        return { removed: req.id };
      });
    },
    // 确认定稿（仅 draft 可直接确认；rejected 需先按意见修改）
    async requirementConfirm(args) {
      return withStore(file, (store) => {
        const req = findOr404(store.requirements, args.id, "需求");
        if (req.status === "rejected") fail(`需求 ${req.code} 已被打回，请先按意见修改后再确认`, 409);
        if (REQ_ACTIVE.includes(req.status)) return { requirement: req, changed: false };
        const before = req.status;
        req.status = "confirmed";
        req.rejectNote = null;
        req.updatedAt = nowIso();
        req.version += 1;
        logActivity(store, {
          projectId: req.projectId, userId: settings.defaultUserId,
          entity: "requirement", entityId: req.id, action: "status_change",
          summary: `需求 ${req.code} 状态：${before} → confirmed`
        });
        return { requirement: req, changed: true };
      });
    },
    // 打回（必须附意见）：写变更记录并同步到文档，agent 按意见重新生成方案
    async requirementReject(args) {
      const note = cleanText(args.note, 1000);
      if (!note) fail("打回必须填写意见", 422);
      return withStore(file, (store) => {
        const req = findOr404(store.requirements, args.id, "需求");
        req.status = "rejected";
        req.rejectNote = note;
        const entry = { at: nowIso(), note: `打回：${note}`, by: userLabel(store, settings.defaultUserId), syncedAt: null };
        req.changeLog.push(entry);
        syncRequirementToDocs(store, req, entry);
        req.updatedAt = nowIso();
        req.version += 1;
        logActivity(store, {
          projectId: req.projectId, userId: settings.defaultUserId,
          entity: "requirement", entityId: req.id, action: "reject",
          summary: `需求 ${req.code} 打回：${note}`
        });
        return { requirement: req };
      });
    },
    // 把需求的未同步变更记录同步到关联文档（留版）
    async requirementSyncDocs(args) {
      return withStore(file, (store) => {
        const req = findOr404(store.requirements, args.id, "需求");
        const pending = (req.changeLog || []).filter((c) => !c.syncedAt);
        pending.forEach((entry) => syncRequirementToDocs(store, req, entry));
        if (pending.length) {
          logActivity(store, {
            projectId: req.projectId, userId: settings.defaultUserId,
            entity: "doc", entityId: 0, action: "update",
            summary: `需求 ${req.code} 的 ${pending.length} 条变更已同步到文档`
          });
        }
        return { requirement: req, synced: pending.length };
      });
    },
    // 拆分方案一次落库：草稿需求 + 模块（含依赖）+ 待确认问题，统一 proposalId；可回写总览功能清单引用
    async proposePlan(args) {
      const projectId = Number(args.projectId);
      const items = Array.isArray(args.requirements) ? args.requirements : [];
      if (!items.length) fail("拆分方案至少包含一条需求", 422);
      const questions = (Array.isArray(args.questions) ? args.questions : String(args.questions || "").split(/\r?\n/))
        .map((q) => cleanText(q, 300)).filter(Boolean).slice(0, 20);
      return withStore(file, (store) => {
        findOr404(store.projects, projectId, "项目");
        const proposal = {
          id: nextId(store), projectId,
          code: `P-${(store.proposals || []).filter((p) => p.projectId === projectId).length + 1}`,
          at: nowIso(), questions, reqIds: [],
          createdBy: args.createdBy === "agent" ? "agent" : "user"
        };
        const created = [];
        const createdModules = [];
        items.forEach((it) => {
          const title = cleanText(it && it.title, 255);
          if (!title) return;
          let moduleId = null;
          const moduleName = cleanText(it.moduleName || it.module, 128);
          if (moduleName) {
            let mod = store.modules.find((m) => m.projectId === projectId && m.name === moduleName);
            if (!mod) {
              const depNames = Array.isArray(it.moduleDependsOn) ? it.moduleDependsOn : String(it.moduleDependsOn || "").split(/[,，、]/);
              const depIds = depNames.map((n) => {
                const d = store.modules.find((m) => m.projectId === projectId && m.name === cleanText(n, 128));
                return d ? d.id : null;
              }).filter((x) => x !== null);
              mod = {
                id: nextId(store), projectId, parentId: null, name: moduleName,
                description: cleanText(it.moduleDescription, 512), ownerUserId: null,
                dependsOn: depIds, depsReviewed: true, proposalId: proposal.id, sort: 0,
                createdAt: nowIso(), updatedAt: nowIso()
              };
              store.modules.push(mod);
              createdModules.push(mod);
              logActivity(store, {
                projectId, userId: settings.defaultUserId,
                entity: "module", entityId: mod.id, action: "create",
                summary: `新增模块「${mod.name}」（来自拆分方案 ${proposal.code}${depIds.length ? `，依赖 ${depIds.map((d) => moduleById(store, d).name).join("、")}` : ""}）`
              });
            }
            moduleId = mod.id;
          }
          const reqDeps = (Array.isArray(it.dependsOn) ? it.dependsOn : String(it.dependsOn || "").split(/[,，\s]+/))
            .map((c) => {
              const r = store.requirements.find((x) => x.projectId === projectId && x.code === String(c).trim().toUpperCase());
              return r ? r.id : null;
            }).filter((x) => x !== null);
          const req = {
            id: nextId(store), projectId,
            code: nextCode(store, projectId, "REQ"),
            title,
            kind: pick(it.kind, TASK_KINDS, "feature"),
            detail: String(it.detail || ""),
            acceptance: String(it.acceptance || ""),
            priority: pick(it.priority, PRIORITIES, "P1"),
            status: "draft",
            source: `拆分方案 ${proposal.code}`,
            moduleId,
            dependsOn: reqDeps,
            docRefs: [],
            changeLog: [{ at: nowIso(), note: "方案生成", by: args.createdBy === "agent" ? "agent" : "admin", syncedAt: nowIso() }],
            proposalId: proposal.id,
            rejectNote: null,
            createdAt: nowIso(), updatedAt: nowIso(), version: 1
          };
          store.requirements.push(req);
          proposal.reqIds.push(req.id);
          created.push(req);
          logActivity(store, {
            projectId, userId: settings.defaultUserId,
            entity: "requirement", entityId: req.id, action: "create",
            summary: `新增需求 ${req.code}「${req.title}」（草稿，来自拆分方案 ${proposal.code}）`
          });
        });
        if (!created.length) fail("没有有效的需求条目（每条至少需要标题）", 422);
        const docUpdated = args.writeBack === false ? false : writeBackChecklistRefs(store, projectId, created);
        store.proposals.push(proposal);
        return { proposal, requirements: created, modules: createdModules, docUpdated };
      });
    },
    // 答复 / 移除拆分方案里的待确认问题
    async proposalAnswer(args) {
      return withStore(file, (store) => {
        const proposal = (store.proposals || []).find((p) => p.id === Number(args.id));
        if (!proposal) fail("未找到拆分方案", 404);
        const index = Number(args.index);
        const q = (proposal.questions || [])[index];
        if (!q) fail("未找到该问题", 404);
        proposal.questions = proposal.questions.filter((_, i) => i !== index);
        logActivity(store, {
          projectId: proposal.projectId, userId: settings.defaultUserId,
          entity: "requirement", entityId: proposal.id, action: "update",
          summary: `拆分方案 ${proposal.code} 问题已答复：${q}`
        });
        return { proposal };
      });
    },

    // 总览「功能清单」条目及其已关联需求（「从功能清单生成需求」对话框与 agent 共用）
    async overviewChecklist(args) {
      return readStore(file, (store) => {
        const projectId = Number(args.projectId);
        const overview = store.docs.find((d) => d.projectId === projectId && d.category === "overview") || null;
        if (!overview) return { doc: null, checklist: [] };
        const byCode = new Map(store.requirements.filter((r) => r.projectId === projectId).map((r) => [r.code, r]));
        const checklist = parseOverviewChecklist(overview.content).map((it) => {
          const req = it.refs.map((c) => byCode.get(c)).find(Boolean) || null;
          return {
            line: it.line, text: it.text, refs: it.refs,
            requirement: req ? { code: req.code, title: req.title, status: req.status } : null
          };
        });
        return { doc: { id: overview.id, code: overview.code, title: overview.title }, checklist };
      });
    },

    // ---- 模块（含依赖；可开工 / 被阻塞自动推导） ----
    async moduleCreate(args) {
      const moduleName = cleanText(args.name, 128);
      if (!moduleName) fail("模块名称不能为空", 422);
      return withStore(file, (store) => {
        findOr404(store.projects, args.projectId, "项目");
        let level = 1;
        if (args.parentId) {
          const parent = findOr404(store.modules, args.parentId, "父模块");
          level = parent.parentId ? 3 : 2;
        }
        const dependsOn = (Array.isArray(args.dependsOn) ? args.dependsOn : []).map(Number).filter((id) => moduleById(store, id));
        const mod = {
          id: nextId(store), projectId: Number(args.projectId),
          parentId: args.parentId ? Number(args.parentId) : null,
          name: moduleName,
          description: cleanText(args.description, 512),
          ownerUserId: args.ownerUserId ? Number(args.ownerUserId) : null,
          dependsOn,
          depsReviewed: dependsOn.length > 0 || Boolean(args.depsReviewed),
          proposalId: args.proposalId ? Number(args.proposalId) : null,
          sort: 0, createdAt: nowIso(), updatedAt: nowIso()
        };
        store.modules.push(mod);
        logActivity(store, {
          projectId: mod.projectId, userId: settings.defaultUserId,
          entity: "module", entityId: mod.id, action: "create",
          summary: `新增模块「${mod.name}」${dependsOn.length ? `（依赖 ${dependsOn.map((d) => moduleById(store, d).name).join("、")}）` : ""}`
        });
        return { module: mod };
      });
    },
    async moduleUpdate(args) {
      return withStore(file, (store) => {
        const mod = findOr404(store.modules, args.id, "模块");
        const patch = args.patch || {};
        if (patch.name !== undefined) mod.name = cleanText(patch.name, 128) || mod.name;
        if (patch.description !== undefined) mod.description = cleanText(patch.description, 512);
        if (patch.ownerUserId !== undefined) mod.ownerUserId = patch.ownerUserId ? Number(patch.ownerUserId) : null;
        if (patch.dependsOn !== undefined) {
          const ids = [...new Set((Array.isArray(patch.dependsOn) ? patch.dependsOn : []).map(Number).filter((id) => id !== mod.id && moduleById(store, id)))];
          const cyclic = ids.find((id) => moduleReaches(store, id, mod.id));
          if (cyclic !== undefined) fail(`环形依赖：模块「${moduleById(store, cyclic).name}」已（间接）依赖「${mod.name}」`, 422);
          mod.dependsOn = ids;
          mod.depsReviewed = true;
          logActivity(store, {
            projectId: mod.projectId, userId: settings.defaultUserId,
            entity: "module", entityId: mod.id, action: "update",
            summary: `模块「${mod.name}」依赖：${ids.length ? ids.map((d) => moduleById(store, d).name).join("、") : "无"}`
          });
        }
        if (patch.depsReviewed !== undefined) mod.depsReviewed = Boolean(patch.depsReviewed);
        mod.updatedAt = nowIso();
        return { module: mod, readiness: moduleReadiness(store, mod) };
      });
    },
    async moduleDelete(args) {
      return withStore(file, (store) => {
        const mod = findOr404(store.modules, args.id, "模块");
        if (store.modules.some((m) => m.parentId === mod.id)) fail("该模块有子模块，先删除子模块", 409);
        if (store.modules.some((m) => (m.dependsOn || []).includes(mod.id))) fail("有其他模块依赖它，先解除依赖", 409);
        if (store.tasks.some((t) => t.moduleId === mod.id)) fail("该模块下仍有任务，先处理任务", 409);
        store.modules = store.modules.filter((m) => m.id !== mod.id);
        return { removed: mod.id };
      });
    },

    // ---- 阶段 ----
    async phaseCreate(args) {
      const phaseName = cleanText(args.name, 128);
      if (!phaseName) fail("阶段名称不能为空", 422);
      return withStore(file, (store) => {
        findOr404(store.projects, args.projectId, "项目");
        const phase = {
          id: nextId(store), projectId: Number(args.projectId),
          name: phaseName,
          goal: cleanText(args.goal, 512),
          sort: store.phases.filter((p) => p.projectId === Number(args.projectId)).length,
          status: "planned",
          plannedEndDate: cleanText(args.plannedEndDate, 10) || null,
          completedAt: null, createdAt: nowIso(), updatedAt: nowIso(), version: 1
        };
        store.phases.push(phase);
        logActivity(store, {
          projectId: phase.projectId, userId: settings.defaultUserId,
          entity: "phase", entityId: phase.id, action: "create",
          summary: `新增阶段「${phase.name}」`
        });
        return { phase };
      });
    },
    async phaseUpdate(args) {
      return withStore(file, (store) => {
        const phase = findOr404(store.phases, args.id, "阶段");
        const patch = args.patch || {};
        if (patch.name !== undefined) phase.name = cleanText(patch.name, 128) || phase.name;
        if (patch.goal !== undefined) phase.goal = cleanText(patch.goal, 512);
        if (patch.plannedEndDate !== undefined) phase.plannedEndDate = cleanText(patch.plannedEndDate, 10) || null;
        if (patch.sort !== undefined) phase.sort = clampInt(patch.sort, phase.sort, 0, 999);
        if (patch.status !== undefined) {
          const status = pick(patch.status, PHASE_STATUSES, phase.status);
          if (status !== phase.status) {
            phase.completedAt = status === "done" ? nowIso() : null;
            logActivity(store, {
              projectId: phase.projectId, userId: settings.defaultUserId,
              entity: "phase", entityId: phase.id, action: "status_change",
              summary: `阶段「${phase.name}」状态：${phase.status} → ${status}`
            });
            phase.status = status;
          }
        }
        phase.updatedAt = nowIso();
        phase.version += 1;
        return { phase };
      });
    },
    async phaseDelete(args) {
      return withStore(file, (store) => {
        const phase = findOr404(store.phases, args.id, "阶段");
        if (store.tasks.some((t) => t.phaseId === phase.id)) fail("该阶段下仍有任务，先移除关联", 409);
        store.phases = store.phases.filter((p) => p.id !== phase.id);
        return { removed: phase.id };
      });
    },

    // ---- 任务（含父子拆分、依赖、类型 / 交付层） ----
    // 批量建任务与拆分共用 insertTasks；单个（title）或批量（items[]），requirementId/moduleId/phaseId 作为公共预设
    async taskCreate(args) {
      const items = Array.isArray(args.items) && args.items.length
        ? args.items
        : (cleanText(args.title, 255)
          ? [{ title: args.title, detail: args.detail, estHours: args.estHours, assigneeUserId: args.assigneeUserId }]
          : []);
      if (!items.length) fail("任务标题不能为空", 422);
      return withStore(file, (store) => {
        findOr404(store.projects, args.projectId, "项目");
        let parent = null;
        if (args.parentTaskId) {
          parent = findOr404(store.tasks, args.parentTaskId, "父任务");
          if (parent.level >= TASK_MAX_LEVEL) fail(`任务最多 ${TASK_MAX_LEVEL} 级，不能再往下拆`, 422);
        }
        // 需求门：只允许为已定稿需求拆任务
        if (!parent && args.requirementId) {
          const req = store.requirements.find((r) => r.id === Number(args.requirementId));
          if (req && !REQ_ACTIVE.includes(req.status)) {
            fail(`需求 ${req.code} 尚未定稿（${labelOf({ draft: "草稿", rejected: "已打回" }, req.status)}），确认后才能拆任务`, 409);
          }
        }
        const preset = {
          projectId: args.projectId, requirementId: args.requirementId, moduleId: args.moduleId,
          phaseId: args.phaseId, assigneeUserId: args.assigneeUserId,
          kind: pick(args.kind, TASK_KINDS, "feature"),
          layer: pick(args.layer, TASK_LAYERS, "fullstack"),
          splitReason: cleanText(args.splitReason, 300) || null
        };
        // 顶层任务默认前后端一起；按层拆分必须说明原因
        if (!parent && preset.layer !== "fullstack" && !preset.splitReason) {
          fail("按前端 / 后端拆分顶层任务需填写原因（splitReason）：功能模块应作为一个顶层任务交付", 422);
        }
        for (const item of items) {
          const layer = pick(item && item.layer, TASK_LAYERS, preset.layer);
          if (!parent && layer !== "fullstack" && !cleanText(item && item.splitReason, 300) && !preset.splitReason) {
            fail("按前端 / 后端拆分顶层任务需填写原因（splitReason）", 422);
          }
        }
        // 任务继承所属模块依赖：依赖模块的未完成顶层任务即为本任务的阻塞项
        const inherited = new Set();
        if (!parent && preset.moduleId) {
          const mod = moduleById(store, preset.moduleId);
          for (const did of (mod ? mod.dependsOn : [])) {
            store.tasks
              .filter((t) => t.moduleId === did && t.level === 1 && !["done", "cancelled"].includes(t.status))
              .forEach((t) => inherited.add(t.id));
          }
        }
        const normalized = items.map((item) => {
          const depCodes = Array.isArray(item && item.dependsOn) ? item.dependsOn : String((item && item.dependsOn) || "").split(/[,，\s]+/);
          const depIds = depCodes.map((c) => {
            const code = String(c || "").trim().toUpperCase();
            if (/^\d+$/.test(code)) return Number(code);
            const t = store.tasks.find((x) => x.projectId === Number(args.projectId) && x.code === code);
            return t ? t.id : null;
          }).filter((x) => x !== null);
          return { ...item, dependsOn: parent ? [] : [...new Set([...inherited, ...depIds])] };
        });
        const created = insertTasks(store, parent, normalized, preset, settings.defaultUserId);
        if (!created.length) fail("没有有效的任务条目（每条需要标题）", 422);
        // 依赖环检测（新任务 → 依赖 → … → 新任务）
        for (const task of created) {
          for (const dep of task.dependsOn) {
            if (taskReaches(store, dep, task.id)) fail(`环形依赖：任务 ${taskById(store, dep).code} 已（间接）依赖 ${task.code}`, 422);
          }
        }
        const parents = recomputeAncestors(store, created[0].id, settings.defaultUserId);
        if (parent) {
          // 拆出子任务即视为已开工：先汇总再置 doing，避免被「全部子任务 todo → 父 todo」滚回
          if (parent.status === "todo") {
            parent.status = "doing";
            if (!parent.startedAt) parent.startedAt = nowIso();
            logActivity(store, {
              projectId: parent.projectId, userId: settings.defaultUserId,
              entity: "task", entityId: parent.id, action: "status_change",
              summary: `任务 ${parent.code} 状态：todo → doing（拆出子任务）`
            });
          }
          parent.autoProgress = true;
        }
        const req = preset.requirementId ? store.requirements.find((r) => r.id === Number(preset.requirementId)) : null;
        if (req && req.status === "confirmed") { req.status = "in_progress"; req.updatedAt = nowIso(); }
        return { task: created[0], tasks: created, parents, inheritedDeps: [...inherited] };
      });
    },
    async taskUpdate(args) {
      return withStore(file, (store) => {
        const task = findOr404(store.tasks, args.id, "任务");
        const project = store.projects.find((p) => p.id === task.projectId);
        const policy = (project && project.reviewPolicy) || { onSubmit: "suggest", autoReopen: true };
        const patch = { ...(args.patch || {}) };
        const passedReview = () => (store.reviews || []).some((r) => r.taskId === task.id && r.verdict === "passed" && r.status !== "stale");
        // 认领：负责人设为当前用户并进入进行中（流程「认领 → 进行中」一步完成）；被阻塞时拒绝
        if (patch.claim) {
          const blocked = taskBlockedBy(store, task);
          if (blocked.length) fail(`任务 ${task.code} 被阻塞，需先完成 ${blocked.map((b) => b.code).join("、")}`, 409);
          patch.assigneeUserId = settings.defaultUserId;
          if (["todo", "cancelled"].includes(task.status)) patch.status = "doing";
          delete patch.claim;
        }
        if (patch.assignee === "me") { patch.assigneeUserId = settings.defaultUserId; delete patch.assignee; }
        if (patch.dependsOn !== undefined) {
          const ids = [...new Set((Array.isArray(patch.dependsOn) ? patch.dependsOn : []).map(Number).filter((id) => id !== task.id && taskById(store, id)))];
          const cyclic = ids.find((id) => taskReaches(store, id, task.id));
          if (cyclic !== undefined) fail(`环形依赖：任务 ${taskById(store, cyclic).code} 已（间接）依赖 ${task.code}`, 422);
          patch.dependsOn = ids;
        }
        // 提验收前审核策略：require → 没有通过的审核记录不能进入 review / done
        if (["review", "done"].includes(patch.status) && policy.onSubmit === "require" && !passedReview()) {
          fail(`项目策略要求提验收前存在通过的审核记录：先发起审核（/pm review 或任务行「审核」）`, 409);
        }
        // 交接随状态一次写入（提验收/完成时附带，不必再调一次）
        if (patch.handoff !== undefined) {
          const content = String(patch.handoff ?? "").trim();
          delete patch.handoff;
          if (content) {
            if (!Array.isArray(task.handoffs)) task.handoffs = [];
            task.handoffs.push({
              at: nowIso(), userId: settings.defaultUserId,
              device: settings.deviceName, content: content.slice(0, 4000)
            });
            logActivity(store, {
              projectId: task.projectId, userId: settings.defaultUserId,
              entity: "task", entityId: task.id, action: "handoff",
              summary: `任务 ${task.code} 新增交接记录`
            });
          }
        }
        if (patch.title !== undefined) task.title = cleanText(patch.title, 255) || task.title;
        if (patch.detail !== undefined) task.detail = String(patch.detail ?? "");
        if (patch.requirementId !== undefined) task.requirementId = patch.requirementId ? Number(patch.requirementId) : null;
        if (patch.moduleId !== undefined) task.moduleId = patch.moduleId ? Number(patch.moduleId) : null;
        if (patch.phaseId !== undefined) task.phaseId = patch.phaseId ? Number(patch.phaseId) : null;
        if (patch.assigneeUserId !== undefined) task.assigneeUserId = patch.assigneeUserId ? Number(patch.assigneeUserId) : null;
        if (patch.estHours !== undefined) task.estHours = patch.estHours ? Number(patch.estHours) : null;
        if (patch.kind !== undefined) task.kind = pick(patch.kind, TASK_KINDS, task.kind);
        if (patch.layer !== undefined) task.layer = pick(patch.layer, TASK_LAYERS, task.layer);
        if (patch.splitReason !== undefined) task.splitReason = cleanText(patch.splitReason, 300) || null;
        if (patch.dependsOn !== undefined) task.dependsOn = patch.dependsOn;
        if (patch.autoProgress !== undefined) task.autoProgress = Boolean(patch.autoProgress);
        if (patch.progress !== undefined) task.progress = clampInt(patch.progress, task.progress, 0, 100);
        let statusHint = null;
        if (patch.status !== undefined) {
          const status = pick(patch.status, TASK_STATUSES, task.status);
          if (status !== task.status) {
            if (status === "doing" && !task.startedAt) task.startedAt = nowIso();
            if (status === "done") {
              const unfinished = childTasks(store, task.id).filter((c) => c.status !== "done");
              if (unfinished.length) task.autoProgress = false; // 手动完成覆盖自动汇总
              task.doneAt = nowIso();
              task.progress = 100;
            } else {
              task.doneAt = null;
            }
            logActivity(store, {
              projectId: task.projectId, userId: settings.defaultUserId,
              entity: "task", entityId: task.id, action: "status_change",
              summary: `任务 ${task.code} 状态：${task.status} → ${status}`
            });
            task.status = status;
            if (status === "review" && policy.onSubmit === "suggest" && !passedReview()) {
              statusHint = "提示：尚无通过的审核记录，可先发起审核（任务行「审核」或 /pm review）";
            }
          }
        }
        task.updatedAt = nowIso();
        task.version += 1;
        const parents = recomputeAncestors(store, task.id, settings.defaultUserId);
        const hints = progressHints(store, task);
        const req = task.requirementId ? store.requirements.find((r) => r.id === task.requirementId) : null;
        if (req && req.status === "confirmed" && ["doing", "review"].includes(task.status)) { req.status = "in_progress"; req.updatedAt = nowIso(); }
        return { task, parents, ...hints, statusHint };
      });
    },
    async taskSplit(args) {
      const items = Array.isArray(args.items) ? args.items : [];
      if (!items.length) fail("拆分内容不能为空", 422);
      return withStore(file, (store) => {
        const parent = findOr404(store.tasks, args.parentTaskId, "父任务");
        if (parent.level >= TASK_MAX_LEVEL) fail(`任务最多 ${TASK_MAX_LEVEL} 级，不能再往下拆`, 422);
        const created = insertTasks(store, parent, items, {}, settings.defaultUserId);
        if (!created.length) fail("没有有效的拆分条目（每行需包含标题）", 422);
        recomputeAncestors(store, created[0].id, settings.defaultUserId);
        if (parent.status === "todo") parent.status = "doing";
        if (!parent.startedAt) parent.startedAt = nowIso();
        parent.autoProgress = true;
        return { parent, children: created };
      });
    },
    async taskDelete(args) {
      return withStore(file, (store) => {
        const task = findOr404(store.tasks, args.id, "任务");
        const children = store.tasks.filter((t) => t.parentTaskId === task.id);
        children.forEach((child) => {
          child.parentTaskId = task.parentTaskId;
          child.level = Math.max(1, task.level);
          child.autoProgress = Boolean(task.parentTaskId);
        });
        store.tasks = store.tasks.filter((t) => t.id !== task.id);
        // 其它任务对它的依赖一并移除
        store.tasks.forEach((t) => { t.dependsOn = (t.dependsOn || []).filter((d) => d !== task.id); });
        logActivity(store, {
          projectId: task.projectId, userId: settings.defaultUserId,
          entity: "task", entityId: task.id, action: "delete",
          summary: `删除任务 ${task.code}「${task.title}」（子任务已上提）`
        });
        const parents = task.parentTaskId ? recomputeAncestors(store, children[0]?.id ?? task.id, settings.defaultUserId) : [];
        return { removed: task.id, parents };
      });
    },
    async taskHandoff(args) {
      const content = String(args.content ?? "").trim();
      if (!content) fail("交接内容不能为空", 422);
      return withStore(file, (store) => {
        const task = findOr404(store.tasks, args.id, "任务");
        if (!Array.isArray(task.handoffs)) task.handoffs = [];
        task.handoffs.push({
          at: nowIso(), userId: settings.defaultUserId,
          device: settings.deviceName, content: content.slice(0, 4000)
        });
        task.updatedAt = nowIso();
        logActivity(store, {
          projectId: task.projectId, userId: settings.defaultUserId,
          entity: "task", entityId: task.id, action: "handoff",
          summary: `任务 ${task.code} 新增交接记录`
        });
        return { task };
      });
    },

    // ---- 规范（修改必填原因并留版；来源：人工 / 审核沉淀 / 阶段复盘） ----
    async specCreate(args) {
      const title = cleanText(args.title, 128);
      if (!title) fail("规范条目标题不能为空", 422);
      return withStore(file, (store) => {
        findOr404(store.projects, args.projectId, "项目");
        const content = String(args.content ?? "");
        const spec = {
          id: nextId(store), projectId: Number(args.projectId),
          category: pick(args.category, SPEC_CATEGORIES, "coding-style"),
          title,
          content,
          enabled: args.enabled === undefined ? true : Boolean(args.enabled),
          scope: pick(args.scope, ["global", "module"], "global"),
          revisions: [{ at: nowIso(), content, reason: cleanText(args.reason, 500) || "新建", source: pick(args.source, SPEC_SOURCES, "manual"), by: args.source === "review" ? "agent" : userLabel(store, settings.defaultUserId) }],
          sort: 0, createdAt: nowIso(), updatedAt: nowIso(), version: 1
        };
        store.specs.push(spec);
        logActivity(store, {
          projectId: spec.projectId, userId: settings.defaultUserId,
          entity: "spec", entityId: spec.id, action: "create",
          summary: `新增规范条目「${spec.title}」（${{ manual: "人工", review: "审核沉淀", retro: "阶段复盘" }[spec.revisions[0].source]}）`
        });
        return { spec };
      });
    },
    async specUpdate(args) {
      return withStore(file, (store) => {
        const spec = findOr404(store.specs, args.id, "规范条目");
        const patch = args.patch || {};
        if (patch.title !== undefined) spec.title = cleanText(patch.title, 128) || spec.title;
        if (patch.category !== undefined) spec.category = pick(patch.category, SPEC_CATEGORIES, spec.category);
        if (patch.scope !== undefined) spec.scope = pick(patch.scope, ["global", "module"], spec.scope);
        const contentChanged = patch.content !== undefined && patch.content !== spec.content;
        if (contentChanged) {
          const reason = cleanText(patch.reason, 500);
          if (!reason) fail("修改规范必须填写原因（reason），以便留版追溯", 422);
          spec.content = String(patch.content ?? "");
          spec.revisions.push({ at: nowIso(), content: spec.content, reason, source: pick(patch.source, SPEC_SOURCES, "manual"), by: patch.source === "review" ? "agent" : userLabel(store, settings.defaultUserId) });
          logActivity(store, {
            projectId: spec.projectId, userId: settings.defaultUserId,
            entity: "spec", entityId: spec.id, action: "revise",
            summary: `规范「${spec.title}」修订（v${spec.revisions.length}）：${reason}`
          });
        }
        if (patch.enabled !== undefined) spec.enabled = Boolean(patch.enabled);
        spec.updatedAt = nowIso();
        spec.version += 1;
        return { spec };
      });
    },
    async specDelete(args) {
      return withStore(file, (store) => {
        const spec = findOr404(store.specs, args.id, "规范条目");
        store.specs = store.specs.filter((s) => s.id !== spec.id);
        return { removed: spec.id };
      });
    },
    async specRevisions(args) {
      return withStore(file, (store) => {
        const spec = findOr404(store.specs, args.id, "规范条目");
        return { spec, revisions: spec.revisions.slice().reverse() };
      });
    },
    async specRollback(args) {
      return withStore(file, (store) => {
        const spec = findOr404(store.specs, args.id, "规范条目");
        const rev = (spec.revisions || [])[clampInt(args.index, -1, 0, 10_000)];
        if (!rev) fail("未找到该版本", 404);
        spec.content = rev.content;
        spec.revisions.push({ at: nowIso(), content: rev.content, reason: `回滚到 r${Number(args.index) + 1}`, source: "manual", by: userLabel(store, settings.defaultUserId) });
        spec.updatedAt = nowIso();
        spec.version += 1;
        logActivity(store, {
          projectId: spec.projectId, userId: settings.defaultUserId,
          entity: "spec", entityId: spec.id, action: "rollback",
          summary: `规范「${spec.title}」回滚到 r${Number(args.index) + 1}`
        });
        return { spec };
      });
    },

    // ---- 会话记录（项目 ↔ DSH 会话关联；模式与要求清单随纪要保存） ----
    // 列出某个 DSH 工作区下的最近会话（按 cwd 匹配；sessionQuery 为可选服务）
    async workspaceSessions(args) {
      const wsName = cleanText(args.dshWorkspaceName, 120);
      if (!sessionQuery || typeof sessionQuery.listSessions !== "function") {
        return { available: false, sessions: [], hint: "会话查询服务不可用（sessionQuery 未加载）" };
      }
      const reg = await dshWorkspaceList();
      const ws = reg.workspaces.find((w) => w.title === wsName);
      if (!ws) return { available: true, workspace: null, sessions: [], hint: `DSH 工作区「${wsName}」不存在` };
      let entries = [];
      try {
        entries = await sessionQuery.listSessions();
      } catch (error) {
        return { available: true, workspace: { title: ws.title, path: ws.path }, sessions: [], hint: `读取会话失败：${error instanceof Error ? error.message : String(error)}` };
      }
      const norm = (p) => String(p || "").replace(/\//g, "\\").toLowerCase();
      const base = norm(ws.path);
      const sessions = entries
        .filter((e) => e && typeof e.cwd === "string")
        .filter((e) => { const c = norm(e.cwd); return c === base || c.startsWith(base + "\\"); })
        .map((e) => ({
          id: String(e.id),
          title: String(e.title || e.label || e.id),
          createdAt: e.createdAt || null,
          cwd: e.cwd
        }))
        .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
        .slice(0, 30);
      return { available: true, workspace: { title: ws.title, path: ws.path }, sessions };
    },
    // 发起会话（通用）：在项目绑定的本机工作区新建 DSH 会话并登记；按 kind 生成对应提示词，由客户端跳到会话后预填进输入框
    async sessionStart(args) {
      const projectId = Number(args.projectId);
      if (!projectId) fail("缺少项目", 422);
      const kindRaw = cleanText(args.kind, 32) || "custom";
      const kind = ["plan", "execute", "review", "review-sessions", "breakdown", "custom"].includes(kindRaw) ? kindRaw : "custom";
      const taskCode = cleanText(args.taskCode, 32).toUpperCase();
      const reviewCode = cleanText(args.reviewCode, 32).toUpperCase();
      // 自动拆分（breakdown）的目标：需求编号（→ 每个功能模块一个顶层任务）或任务编号（→ 按步骤拆子任务）
      const codeList = (list) => [...new Set((Array.isArray(list) ? list : []).map((c) => cleanText(c, 32).toUpperCase()).filter(Boolean))].slice(0, 20);
      const requirementCodes = codeList(args.requirementCodes);
      const taskCodes = codeList(args.taskCodes);
      if (kind === "breakdown" && !requirementCodes.length && !taskCodes.length) fail("缺少要拆分的需求或任务编号", 422);
      const sessionIds = Array.isArray(args.sessionIds) ? args.sessionIds.map((s) => cleanText(s, 120)).filter(Boolean).slice(0, 20) : [];
      const extra = String(args.prompt ?? "").trim().slice(0, 2000);
      const snap = await readStore(file, (store) => {
        const project = findOr404(store.projects, projectId, "项目");
        const binding = store.bindings.find((b) => b.projectId === projectId && b.deviceName === settings.deviceName) || null;
        if (taskCode && !store.tasks.some((t) => t.projectId === projectId && t.code === taskCode)) fail(`未找到任务 ${taskCode}`, 404);
        if (reviewCode && !(store.reviews || []).some((r) => r.projectId === projectId && r.code === reviewCode)) fail(`未找到审核 ${reviewCode}`, 404);
        for (const code of taskCodes) {
          if (!store.tasks.some((t) => t.projectId === projectId && t.code === code)) fail(`未找到任务 ${code}`, 404);
        }
        // 拆任务门：草稿 / 已打回的需求先确认，agent 不能拆
        for (const code of requirementCodes) {
          const req = store.requirements.find((r) => r.projectId === projectId && r.code === code);
          if (!req) fail(`未找到需求 ${code}`, 404);
          if (!REQ_ACTIVE.includes(req.status)) fail(`需求 ${code} 尚未定稿（${labelOf({ draft: "草稿", rejected: "已打回" }, req.status)}），确认后才能拆分`, 409);
        }
        return { project: { code: project.code, name: project.name }, binding: binding ? { ...binding } : null };
      });
      const { project, binding } = snap;
      if (!binding || !binding.dshWorkspaceName) {
        fail(`项目尚未绑定本机工作区（设备 ${settings.deviceName}）：请先在项目右上角 ⋯ 菜单「绑定本机工作区」`, 409);
      }
      const wsName = binding.dshWorkspaceName;
      let ws = null;
      try { ws = (await dshWorkspaceList()).workspaces.find((w) => w.title === wsName) || null; } catch { ws = null; }
      const cwd = cleanText((ws && ws.path) || binding.localPath, 512);
      if (!cwd || !path.isAbsolute(cwd)) {
        fail(`无法解析本机工作区「${wsName}」的目录路径：请在项目 ⋯ 菜单重新绑定工作区`, 409);
      }
      const labelMap = { plan: "规划会话", execute: "执行会话", review: "审核会话", "review-sessions": "审核会话", breakdown: "拆分会话", custom: "新会话" };
      const label = labelMap[kind];
      const modeMap = { plan: "design", execute: "fix", review: "fix", "review-sessions": "fix", breakdown: "design" };
      let mode = pick(args.mode, MODES, kind === "custom" ? null : modeMap[kind]);
      let title;
      if (kind === "plan") title = `规划会话 · ${project.code}`;
      else if (kind === "execute") title = `执行会话 · ${taskCode || project.code}`;
      else if (kind === "review") title = `审核会话 · ${reviewCode || taskCode || project.code}`;
      else if (kind === "review-sessions") title = `审核会话 · ${project.code}`;
      else if (kind === "breakdown") title = `拆分会话 · ${project.code}`;
      else title = `新会话 · ${project.code}`;
      // 详细流程在插件 playbooks/<kind>.md 中；输入框只预填「文件引用 chip + 模式 id + 项目/任务/审核号」
      const playbookFile = path.join(PLAYBOOKS_DIR, `${kind}.md`);
      const parts = [kind, `项目 ${project.code}`];
      if (taskCode) parts.push(`任务 ${taskCode}`);
      if (reviewCode) parts.push(`审核 ${reviewCode}`);
      if (kind === "review-sessions" && sessionIds.length) parts.push(`会话 ${sessionIds.join("、")}`);
      if (kind === "breakdown" && requirementCodes.length) parts.push(`需求 ${requirementCodes.join("、")}`);
      if (taskCodes.length) parts.push(`任务 ${taskCodes.join("、")}`);
      const playbookRelRaw = path.relative(cwd, playbookFile);
      const playbookInWorkspace = Boolean(playbookRelRaw) && !playbookRelRaw.startsWith("..") && !path.isAbsolute(playbookRelRaw);
      const mention = playbookInWorkspace ? `@${playbookRelRaw.replace(/\\/g, "/")}` : null;
      const refText = mention || playbookFile;
      const before = "按 ";
      const after = ` 的流程执行（${parts.join(" · ")}）` + (extra ? `\n补充：${extra}` : "");
      const promptText = before + refText + after;
      const composer = {
        before, after,
        ref: refText,
        label: `${kind}.md`,
        clipboardText: mention || playbookFile,
        ...(mention ? { appearance: "file" } : {})
      };
      const playbook = { path: playbookFile, name: `${kind}.md`, ref: refText, mention, inWorkspace: Boolean(mention) };
      const manualHint = `请在左侧切到工作区「${wsName}」新建会话，并把下方提示词发送给 agent`;
      if (!hostInvoke) {
        return { available: false, workspace: wsName, prompt: promptText, composer, playbook, hint: `宿主未提供会话创建接口（typertGateway 不可用）；${manualHint}` };
      }
      // 优先 workspaceId：宿主会把会话 attach 到工作区，桌面侧栏/会话清单立即可见；不支持时回退 cwd
      const requests = ws ? [{ workspaceId: ws.id }, { cwd }] : [{ cwd }];
      let created = null;
      let createError = null;
      for (const request of requests) {
        try { created = await hostInvoke("session", "create", { request }); createError = null; break; }
        catch (error) { createError = error; }
      }
      if (!created) {
        return {
          available: false, workspace: wsName, prompt: promptText,
          hint: `宿主创建会话失败：${createError instanceof Error ? createError.message : String(createError)}；${manualHint}`
        };
      }
      const sessionId = typeof created.sessionId === "string" ? created.sessionId : "";
      if (!sessionId) {
        return { available: false, workspace: wsName, prompt: promptText, hint: `宿主新建会话未返回会话 ID；${manualHint}` };
      }
      return withStore(file, (store) => {
        const prj = findOr404(store.projects, projectId, "项目");
        if (!Array.isArray(store.projectSessions)) store.projectSessions = [];
        const summary = `（一键发起的${label}，输入框已预填提示词，发送后由 agent 继续；完成后可用 pm_link_session 补充纪要）`;
        let record = store.projectSessions.find((s) => s.projectId === prj.id && s.sessionId === sessionId);
        const createdRecord = !record;
        if (!record) {
          record = {
            id: nextId(store), projectId: prj.id, sessionId, title, deviceName: settings.deviceName,
            summary, decisions: "", outputs: "", refs: [], mode, expectations: [], reviewRefs: [],
            linkedBy: settings.defaultUserId, linkedAt: nowIso(), updatedAt: nowIso()
          };
          store.projectSessions.push(record);
        } else {
          if (!record.title || record.title === sessionId.slice(0, 24)) record.title = title;
          if (!record.summary || record.summary.startsWith("（会话开始时记录模式")) record.summary = summary;
          record.mode = record.mode || mode;
          record.updatedAt = nowIso();
        }
        logActivity(store, {
          projectId: prj.id, userId: settings.defaultUserId,
          entity: "session", entityId: record.id, action: createdRecord ? "link" : "start",
          summary: `一键发起${label}（工作区 ${wsName}，已预填提示词）`
        });
        return {
          available: true, sessionId, cwd, workspace: wsName, kind,
          title: record.title, mode: record.mode, prompt: promptText, composer, playbook,
          hint: "会话已创建，将在会话输入框预填文件引用 chip + 短提示词"
        };
      });
    },
    // 关联会话到项目：手动（工作台）或 agent 工具共用；同一会话重复关联即更新纪要
    async sessionLink(args) {
      const projectId = Number(args.projectId);
      if (!projectId) fail("缺少项目", 422);
      const summary = String(args.summary ?? "").trim();
      if (!summary) fail("会话纪要不能为空", 422);
      return withStore(file, (store) => {
        const project = findOr404(store.projects, projectId, "项目");
        let sessionId = cleanText(args.sessionId, 120);
        if (!sessionId) fail("缺少会话 id（无法定位当前会话时请从工作台手动关联）", 422);
        if (!Array.isArray(store.projectSessions)) store.projectSessions = [];
        const refs = parseRefs(summary, args.decisions, args.outputs);
        const expectations = (Array.isArray(args.expectations) ? args.expectations : String(args.expectations || "").split(/\r?\n/))
          .map((x) => cleanText(x, 500)).filter(Boolean).slice(0, 50);
        const record = {
          projectId: project.id,
          sessionId,
          title: cleanText(args.title, 120) || summary.split(/\r?\n/)[0].slice(0, 60),
          deviceName: cleanText(args.deviceName, 60) || settings.deviceName,
          summary: summary.slice(0, 4000),
          decisions: String(args.decisions ?? "").slice(0, 2000),
          outputs: String(args.outputs ?? "").slice(0, 2000),
          refs,
          mode: pick(args.mode, MODES, null),
          expectations,
          reviewRefs: [],
          linkedBy: settings.defaultUserId,
          linkedAt: nowIso(),
          updatedAt: nowIso()
        };
        const existing = store.projectSessions.find((s) => s.projectId === project.id && s.sessionId === sessionId);
        if (existing) {
          const keep = { linkedAt: existing.linkedAt, reviewRefs: existing.reviewRefs || [] };
          Object.assign(existing, record, keep);
          if (!record.mode) existing.mode = existing.mode || null;
          logActivity(store, {
            projectId: project.id, userId: settings.defaultUserId,
            entity: "session", entityId: existing.id || 0, action: "update",
            summary: `更新会话纪要「${record.title}」${record.mode ? `（模式：${record.mode === "design" ? "设计" : "修复"}）` : ""}`
          });
          return { session: existing, created: false };
        }
        record.id = nextId(store);
        store.projectSessions.push(record);
        logActivity(store, {
          projectId: project.id, userId: settings.defaultUserId,
          entity: "session", entityId: record.id, action: "link",
          summary: `关联会话「${record.title}」到项目 ${project.code}${record.mode ? `（模式：${record.mode === "design" ? "设计" : "修复"}）` : ""}`
        });
        return { session: record, created: true };
      });
    },
    // 记录 / 切换会话模式（design / fix）；未关联的会话自动建一条记录
    async sessionMode(args) {
      const sessionId = cleanText(args.sessionId, 120);
      const projectId = Number(args.projectId);
      const mode = pick(args.mode, MODES, null);
      if (!sessionId || !projectId || !mode) fail("缺少会话、项目或模式", 422);
      return withStore(file, (store) => {
        findOr404(store.projects, projectId, "项目");
        if (!Array.isArray(store.projectSessions)) store.projectSessions = [];
        let record = store.projectSessions.find((s) => s.projectId === projectId && s.sessionId === sessionId);
        const createdNow = !record;
        if (!record) {
          record = {
            id: nextId(store), projectId, sessionId,
            title: cleanText(args.title, 120) || sessionId.slice(0, 24),
            deviceName: settings.deviceName,
            summary: "（会话开始时记录模式，收尾时请用 pm_link_session 补充纪要）",
            decisions: "", outputs: "", refs: [], mode, expectations: [], reviewRefs: [],
            linkedBy: settings.defaultUserId, linkedAt: nowIso(), updatedAt: nowIso()
          };
          store.projectSessions.push(record);
        }
        const before = record.mode;
        const changed = createdNow || record.mode !== mode;
        record.mode = mode;
        record.updatedAt = nowIso();
        if (changed) {
          logActivity(store, {
            projectId, userId: settings.defaultUserId,
            entity: "session", entityId: record.id, action: createdNow ? "link" : "mode",
            summary: createdNow
              ? `记录会话「${record.title}」模式：${mode === "design" ? "设计" : "修复"}`
              : `会话「${record.title}」模式：${before ? (before === "design" ? "设计" : "修复") : "未记录"} → ${mode === "design" ? "设计" : "修复"}`
          });
        }
        return { session: record, changed, created: createdNow };
      });
    },
    async sessionUnlink(args) {
      return withStore(file, (store) => {
        const id = Number(args.id);
        const before = (store.projectSessions || []).length;
        store.projectSessions = (store.projectSessions || []).filter((s) => s.id !== id);
        if (store.projectSessions.length === before) fail("未找到该会话记录", 404);
        return { removed: id };
      });
    },
    // 有界读取会话消息（审核"按会话记录"的描述来源）：用户消息 = 要求，助手消息 = 承诺 / 决策，工具调用只返回名称
    async sessionRead(args) {
      const sessionId = cleanText(args.sessionId, 120);
      if (!sessionId) fail("缺少会话 id", 422);
      if (!sessionQuery) return { available: false, messages: [], hint: "会话查询服务不可用（sessionQuery 未加载）" };
      const maxMessages = clampInt(args.maxMessages, 60, 1, 200);
      const maxChars = clampInt(args.maxChars, 40000, 1000, 200000);
      const blocksToText = (content) => {
        if (!Array.isArray(content)) return typeof content === "string" ? content : "";
        return content.filter((b) => b && b.type === "text").map((b) => b.text).join("\n");
      };
      let events = [];
      try {
        if (typeof sessionQuery.readSurface === "function") {
          const snap = await sessionQuery.readSurface(sessionId);
          events = snap && Array.isArray(snap.events) ? snap.events : [];
        }
      } catch { events = []; }
      if (!events.length && typeof sessionQuery.readSession === "function") {
        try {
          const snap = await sessionQuery.readSession(sessionId);
          events = snap && Array.isArray(snap.events) ? snap.events : [];
        } catch (error) {
          return { available: false, messages: [], hint: `读取会话失败：${error instanceof Error ? error.message : String(error)}` };
        }
      }
      const messages = [];
      let chars = 0;
      for (const ev of events) {
        const data = (ev && ev.data) || {};
        let role = null;
        let text = "";
        if (ev.type === "user/message") { role = "user"; text = blocksToText(data.content); }
        else if (ev.type === "assistant/message") { role = "assistant"; text = blocksToText(data.message && data.message.content); }
        else if (ev.type === "tool/call") { role = "tool"; text = `${data.name || ""}(${String(data.arguments || "").slice(0, 120)})`; }
        else continue;
        if (role !== "tool" && !text.trim()) continue;
        text = text.slice(0, 4000);
        chars += text.length;
        messages.push({ seq: ev.seq, time: ev.time, role, text });
        if (messages.length >= maxMessages || chars >= maxChars) break;
      }
      const linked = await readStore(file, (store) => (store.projectSessions || []).find((s) => s.sessionId === sessionId) || null);
      return {
        available: true, sessionId, count: messages.length,
        truncated: messages.length >= maxMessages || chars >= maxChars,
        messages,
        linked: linked ? { title: linked.title, summary: linked.summary, decisions: linked.decisions, outputs: linked.outputs, expectations: linked.expectations || [], mode: linked.mode } : null,
        hint: "用户消息是要求的来源，助手消息是其承诺 / 决策的补充；无法读取的会话请在报告中显式列出"
      };
    },

    // ---- 审核（先落库 → agent 分析 → 报告 → 自动联动；裁决为人的动作） ----
    async reviewStart(args) {
      const projectId = Number(args.projectId);
      const type = pick(args.type, REVIEW_TYPES, "working-tree");
      const sessionIds = Array.isArray(args.sessionIds) ? args.sessionIds.map((s) => cleanText(s, 120)).filter(Boolean).slice(0, 20) : [];
      if (type === "sessions" && !sessionIds.length) fail("按会话记录审核至少需要一个会话 id（sessionIds）", 422);
      let cwd = cleanText(args.cwd, 512);
      return withStore(file, async (store) => {
        const project = findOr404(store.projects, projectId, "项目");
        const task = args.taskId
          ? findOr404(store.tasks, args.taskId, "任务")
          : store.tasks.find((t) => t.projectId === projectId && t.code === String(args.taskCode || "").trim().toUpperCase());
        if (!task) fail("未找到要审核的任务（taskCode / taskId）", 404);
        if (["done", "cancelled"].includes(task.status)) fail(`任务 ${task.code} 已${task.status === "done" ? "完成" : "取消"}，无需审核`, 409);
        if (!Array.isArray(store.reviews)) store.reviews = [];
        // 幂等：同任务同类型已有进行中的审核 → 直接返回
        const existing = store.reviews.find((r) => r.projectId === projectId && r.taskId === task.id && r.type === type && ["requested", "running"].includes(r.status));
        if (existing) return { review: existing, task, created: false, hint: `已有进行中的审核 ${existing.code}，继续分析后用 pm_review_report 提交` };
        if (!cwd) {
          const binding = store.bindings.find((b) => b.projectId === projectId);
          cwd = binding ? binding.localPath : "";
        }
        const changeSet = await gitSnapshot(cwd);
        const review = {
          id: nextId(store), projectId,
          code: nextCode(store, projectId, "REV"),
          type, taskId: task.id, requirementId: task.requirementId,
          mode: pick(args.mode, MODES, "fix"),
          status: "requested", verdict: null, conformance: null,
          sessionIds, changeSet,
          findings: [], expectations: [], summary: "", specSuggestions: [], decisions: [],
          startedAt: nowIso(), finishedAt: null,
          createdBy: args.createdBy === "agent" ? "agent" : "user"
        };
        store.reviews.push(review);
        task.lastReviewId = review.id;
        // 按会话审核：未关联的会话自动关联，保证可追溯
        if (type === "sessions") {
          for (const sid of sessionIds) {
            if (store.projectSessions.some((s) => s.projectId === projectId && s.sessionId === sid)) continue;
            store.projectSessions.push({
              id: nextId(store), projectId, sessionId: sid,
              title: sid.slice(0, 24), deviceName: settings.deviceName,
              summary: "（审核时自动关联，纪要待补充）", decisions: "", outputs: "", refs: [],
              mode: review.mode, expectations: [], reviewRefs: [],
              linkedBy: settings.defaultUserId, linkedAt: nowIso(), updatedAt: nowIso()
            });
          }
        }
        logActivity(store, {
          projectId, userId: settings.defaultUserId,
          entity: "review", entityId: review.id, action: "start",
          summary: `发起审核 ${review.code}（${{ "working-tree": "未提交代码", sessions: "按会话记录", "commit-range": "提交范围" }[type]}）→ 任务 ${task.code}${changeSet.available ? `，变更集 ${changeSet.stat}` : ""}`
        });
        return {
          review, task, created: true,
          hint: changeSet.available
            ? `审核 ${review.code} 已落库：HEAD ${changeSet.head} · ${changeSet.stat}。读取描述与改动后用 pm_review_report 提交结论。`
            : `审核 ${review.code} 已落库，但变更集快照不可用（${changeSet.error}）：请在报告中注明范围来源（如按文件修改时间）。`
        };
      });
    },
    async reviewReport(args) {
      return withStore(file, (store) => {
        const review = args.id !== undefined
          ? findOr404(store.reviews, args.id, "审核记录")
          : store.reviews.find((r) => r.code === String(args.code || "").trim().toUpperCase() && r.projectId === Number(args.projectId));
        if (!review) fail("未找到审核记录", 404);
        if (!["requested", "running"].includes(review.status)) fail(`审核 ${review.code} 当前状态为 ${review.status}，不能再提交报告`, 409);
        const verdict = ["fail", "failed"].includes(String(args.verdict)) ? "failed" : "passed";
        const conformance = pick(args.conformance, ["yes", "partial", "no"], verdict === "passed" ? "yes" : "partial");
        const findings = normalizeFindings(args.findings);
        const expectations = normalizeExpectations(args.expectations);
        const specSuggestions = normalizeSpecSuggestions(args.specSuggestions);
        Object.assign(review, { verdict, status: verdict, conformance, findings, expectations, specSuggestions, summary: cleanText(args.summary, 2000), finishedAt: nowIso() });
        const task = taskById(store, review.taskId);
        const project = store.projects.find((p) => p.id === review.projectId);
        const policy = (project && project.reviewPolicy) || { onSubmit: "suggest", autoReopen: true };
        const hints = [];
        if (task) {
          if (!Array.isArray(task.reviewBlocks)) task.reviewBlocks = [];
          task.reviewBlocks.push({
            rev: review.code, at: nowIso(), verdict, summary: review.summary,
            findings: findings.filter((f) => ["blocker", "major"].includes(f.severity)).map((f) => ({ severity: f.severity, category: f.category, title: f.title }))
          });
          if (verdict === "passed") {
            if (task.status === "doing") { task.status = "review"; task.progress = 100; hints.push(`审核通过：任务 ${task.code} 已进入待验收，等待验收通过`); }
            else hints.push(`审核通过：任务 ${task.code} 可验收`);
            logActivity(store, {
              projectId: task.projectId, userId: settings.defaultUserId,
              entity: "review", entityId: review.id, action: "passed",
              summary: `审核 ${review.code} 通过：任务 ${task.code} 可验收`
            });
          } else if (policy.autoReopen && task.status !== "todo") {
            task.status = "doing";
            hints.push(`审核不通过：任务 ${task.code} 已自动回到进行中，审核意见已写入任务描述`);
            logActivity(store, {
              projectId: task.projectId, userId: settings.defaultUserId,
              entity: "review", entityId: review.id, action: "failed",
              summary: `审核 ${review.code} 不通过：任务 ${task.code} 回到进行中（自动）`
            });
          } else {
            hints.push(`审核不通过：请在工作台打回任务 ${task.code}（项目策略为仅提示）`);
          }
          task.updatedAt = nowIso();
          task.version += 1;
          recomputeAncestors(store, task.id, settings.defaultUserId);
        }
        if (review.type === "sessions") {
          for (const sid of review.sessionIds) {
            const s = (store.projectSessions || []).find((x) => x.projectId === review.projectId && x.sessionId === sid);
            if (!s) continue;
            if (!Array.isArray(s.reviewRefs)) s.reviewRefs = [];
            if (!s.reviewRefs.includes(review.code)) s.reviewRefs.push(review.code);
            s.outputs = `${s.outputs ? s.outputs + "\n" : ""}- 审核 ${review.code}：${review.summary}`.slice(0, 2000);
            s.updatedAt = nowIso();
          }
        }
        logActivity(store, {
          projectId: review.projectId, userId: settings.defaultUserId,
          entity: "review", entityId: review.id, action: "report",
          summary: `审核 ${review.code} 报告：${verdict === "passed" ? "通过" : "不通过"}，${findings.length} 条意见${expectations.length ? `，核对 ${expectations.length} 条会话要求` : ""}`
        });
        return { review, task, hints };
      });
    },
    async reviewDecide(args) {
      return withStore(file, (store) => {
        const review = findOr404(store.reviews, args.id, "审核记录");
        const action = pick(args.action, ["accept", "reject", "ignore", "apply_spec", "close"], "");
        if (!action) fail("未知裁决类型", 422);
        const note = cleanText(args.note, 1000);
        const task = taskById(store, review.taskId);
        const by = userLabel(store, settings.defaultUserId);
        const decision = { at: nowIso(), by, action, note };
        const hints = [];
        if (action === "ignore") {
          const finding = (review.findings || []).find((f) => f.id === args.findingId);
          if (!finding) fail("未找到该意见", 404);
          finding.state = "ignored";
          decision.note = finding.title;
        }
        if (action === "apply_spec") {
          const suggestion = (review.specSuggestions || [])[Number(args.suggestionIndex)];
          if (!suggestion) fail("未找到该规范建议", 404);
          const now = nowIso();
          const content = String(suggestion.content || "");
          const category = SPEC_CATEGORIES.includes(suggestion.category) ? suggestion.category : "lessons";
          const existing = store.specs.find((s) => s.projectId === review.projectId && s.title === suggestion.title);
          if (existing) {
            existing.content = content;
            existing.category = category;
            existing.revisions.push({ at: now, content, reason: `审核 ${review.code} 发现`, source: "review", by: "agent" });
            existing.updatedAt = now;
            existing.version += 1;
          } else {
            store.specs.push({
              id: nextId(store), projectId: review.projectId, category,
              title: cleanText(suggestion.title, 128), content, enabled: true, scope: "global",
              revisions: [{ at: now, content, reason: `审核 ${review.code} 发现`, source: "review", by: "agent" }],
              sort: 0, createdAt: now, updatedAt: now, version: 1
            });
          }
          suggestion.applied = true;
          decision.note = suggestion.title;
          hints.push(`已沉淀为规范「${suggestion.title}」（留版，来源：审核 ${review.code}）`);
          logActivity(store, {
            projectId: review.projectId, userId: settings.defaultUserId,
            entity: "spec", entityId: existing ? existing.id : 0, action: "revise",
            summary: `规范「${suggestion.title}」${existing ? "修订" : "新增"}（来源：审核 ${review.code}）`
          });
        }
        if (action === "accept") {
          if (review.verdict !== "passed") fail("只有通过的审核才能验收通过；不通过请先修复或打回", 409);
          if (task && task.status !== "done") {
            task.status = "done";
            task.progress = 100;
            task.doneAt = nowIso();
            task.updatedAt = nowIso();
            task.version += 1;
            recomputeAncestors(store, task.id, settings.defaultUserId);
            const h = progressHints(store, task);
            if (h.phaseReady) hints.push(`阶段「${h.phaseName}」的顶层任务已全部完成，可标记阶段完成`);
            if (h.projectReady) hints.push("所有阶段已完成，可把项目转入维护阶段");
            logActivity(store, {
              projectId: task.projectId, userId: settings.defaultUserId,
              entity: "task", entityId: task.id, action: "status_change",
              summary: `任务 ${task.code} 验收通过（审核 ${review.code}）→ 已完成`
            });
          }
          review.status = "closed";
        }
        if (action === "reject") {
          if (!note) fail("打回需填写意见", 422);
          if (task) {
            task.status = "doing";
            task.doneAt = null;
            task.updatedAt = nowIso();
            if (!Array.isArray(task.handoffs)) task.handoffs = [];
            task.handoffs.push({ at: nowIso(), userId: settings.defaultUserId, device: settings.deviceName, content: `打回：${note}` });
            recomputeAncestors(store, task.id, settings.defaultUserId);
            logActivity(store, {
              projectId: task.projectId, userId: settings.defaultUserId,
              entity: "task", entityId: task.id, action: "status_change",
              summary: `任务 ${task.code} 打回 → 进行中：${note}`
            });
          }
          review.status = "closed";
          review.verdict = review.verdict || "failed";
        }
        if (action === "close") review.status = "closed";
        review.decisions.push(decision);
        logActivity(store, {
          projectId: review.projectId, userId: settings.defaultUserId,
          entity: "review", entityId: review.id, action: "decide",
          summary: `审核 ${review.code} 裁决：${{ accept: "验收通过", reject: "打回", ignore: "忽略意见", apply_spec: "采纳规范建议", close: "关闭" }[action]}${note ? `（${note.slice(0, 80)}）` : ""}`
        });
        return { review, task, hints };
      });
    },
    // 把 running 超时的审核标记为 stale（只读列表里已按时间推导 stale，这里用于显式落库）
    async reviewExpire(args) {
      return withStore(file, (store) => {
        const changed = [];
        for (const r of store.reviews || []) {
          if (r.projectId !== Number(args.projectId) && args.projectId) continue;
          if (["requested", "running"].includes(r.status) && Date.now() - new Date(r.startedAt).getTime() > REVIEW_TIMEOUT_MS) {
            r.status = "stale";
            changed.push(r.code);
          }
        }
        return { changed };
      });
    },

    // ---- 项目定位（agent 工具入口） ----
    // 顺序：当前会话 cwd → 工作区注册表 → 本机绑定（精确；该工作区未绑定则明确报错，不猜）
    //      → 静态配置 localWorkspaceName → 本设备唯一绑定 → 全库唯一绑定 → 唯一项目
    async locate(args = {}) {
      let cwdWorkspace = null;
      if (args.cwd) cwdWorkspace = await matchWorkspaceByPath(args.cwd);
      return readStore(file, (store) => {
        const deviceBindings = store.bindings.filter((b) => b.deviceName === settings.deviceName);
        const toProject = (b) => store.projects.find((p) => p.id === b.projectId) || null;
        const deviceProjects = deviceBindings.map(toProject).filter(Boolean);
        const wsInfo = cwdWorkspace ? { title: cwdWorkspace.title, path: cwdWorkspace.path } : null;
        let binding = null;
        let matchedBy = null;
        if (cwdWorkspace) {
          binding = deviceBindings.find((b) => b.dshWorkspaceName === cwdWorkspace.title)
            || store.bindings.find((b) => b.dshWorkspaceName === cwdWorkspace.title) || null;
          if (binding) matchedBy = "workspace";
          else {
            const bound = deviceBindings
              .map((b) => `${b.dshWorkspaceName}→${(toProject(b) || {}).code || "?"}`)
              .join("，");
            return {
              located: false, reason: "unbound-workspace", matchedBy: null, workspace: wsInfo,
              bindings: deviceBindings, projects: deviceProjects,
              hint: `当前 DSH 工作区「${cwdWorkspace.title}」未绑定项目。${bound ? `本设备已绑定：${bound}。` : ""}请用 projectCode 指定项目，或在工作台把该工作区绑定到项目。`
            };
          }
        }
        if (!binding && settings.localWorkspaceName) {
          binding = deviceBindings.find((b) => b.dshWorkspaceName === settings.localWorkspaceName) || null;
          if (binding) matchedBy = "config";
        }
        if (!binding && deviceBindings.length === 1) { binding = deviceBindings[0]; matchedBy = "device"; }
        if (!binding && store.bindings.length === 1) { binding = store.bindings[0]; matchedBy = "fallback"; }
        const project = binding ? toProject(binding) : null;
        if (!binding || !project) {
          if (store.projects.length === 1) {
            return {
              located: true, matchedBy: "single-project", binding: null, bindings: deviceBindings,
              projects: store.projects, project: store.projects[0], workspace: wsInfo,
              hint: "本机尚无绑定，按唯一项目匹配；建议在工作台把本机 DSH 工作区绑定到该项目，agent 即可自动定位。"
            };
          }
          if (deviceProjects.length > 1) {
            return {
              located: false, reason: "ambiguous", matchedBy: null, bindings: deviceBindings, projects: deviceProjects,
              hint: `本设备绑定了多个项目（${deviceProjects.map((p) => p.code).join(" / ")}）且无法从当前工作区判断；请用 projectCode 指定。`
            };
          }
          return {
            located: false, reason: "none", matchedBy: null, bindings: deviceBindings, projects: [],
            hint: `设备 ${settings.deviceName} 尚无绑定。请在工作台创建项目时选择本机工作区（或对已有项目执行「绑定本机工作区」）；本机仅一个绑定时会自动使用。`
          };
        }
        return {
          located: true, matchedBy, binding, bindings: deviceBindings,
          projects: deviceProjects.length ? deviceProjects : [project], project, workspace: wsInfo
        };
      });
    },

    // 当前会话工作目录（供 agent 工具定位项目）
    async resolveCwd(exec) { return resolveCwdFromExec(exec); },

    // 诊断：会话查询服务是否已挂载（定位依赖它读 cwd）
    async locatorDebug(exec) {
      return {
        hasExec: Boolean(exec),
        hasAgent: Boolean(exec && exec.agent),
        agentKeys: exec && exec.agent ? Object.keys(exec.agent) : null,
        sessionId: resolveSessionIdFromExec(exec),
        hasSessionQuery: Boolean(sessionQuery),
        cwd: await resolveCwdFromExec(exec)
      };
    },

    async projectByCode(code) {
      const wanted = String(code || "").trim().toUpperCase();
      if (!wanted) return null;
      return readStore(file, (store) => store.projects.find((p) => p.code === wanted) || null);
    },

    // 当前会话定位：exec.agent.id → 否则该项目（或当前工作区）绑定工作区下的最近会话
    async currentSession(exec, projectId) {
      const sessionId = resolveSessionIdFromExec(exec);
      if (sessionId) return { sessionId, resolvedBy: "exec" };
      const cwd = await resolveCwdFromExec(exec);
      const cwdWs = cwd ? await matchWorkspaceByPath(cwd) : null;
      const located = await service.locate({ cwd: cwd || undefined });
      const binding = (located.bindings || []).find((b) =>
        (cwdWs && b.dshWorkspaceName === cwdWs.title) || (projectId && b.projectId === Number(projectId))
      ) || null;
      if (binding) {
        const recent = await service.workspaceSessions({ dshWorkspaceName: binding.dshWorkspaceName });
        if (recent.available && recent.sessions.length) {
          return { sessionId: recent.sessions[0].id, resolvedBy: "latest-in-workspace" };
        }
      }
      return { sessionId: null, resolvedBy: null };
    },

    async dshWorkspaces() {
      return dshWorkspaceList();
    }
  };
  return service;
}

// ---- RPC 路由 ----

function createRpc(service) {
  return async function rpc(method, args = {}) {
    switch (cleanText(method, 60)) {
      case "workspace.list": return service.workspaceList();
      case "workspace.create": return service.workspaceCreate(args);
      case "binding.save": return service.bindingSave(args);
      case "binding.delete": return service.bindingDelete(args);
      case "project.list": return service.projectList(args);
      case "project.create": return service.projectCreate(args);
      case "project.update": return service.projectUpdate(args);
      case "project.open": return service.projectOpen(args);
      case "project.delete": return service.projectDelete(args);
      case "doc.create": return service.docCreate(args);
      case "doc.update": return service.docUpdate(args);
      case "doc.delete": return service.docDelete(args);
      case "doc.revisions": return service.docRevisions(args);
      case "doc.rollback": return service.docRollback(args);
      case "requirement.create": return service.requirementCreate(args);
      case "requirement.update": return service.requirementUpdate(args);
      case "requirement.delete": return service.requirementDelete(args);
      case "requirement.confirm": return service.requirementConfirm(args);
      case "requirement.reject": return service.requirementReject(args);
      case "requirement.sync-docs": return service.requirementSyncDocs(args);
      case "propose.plan": return service.proposePlan(args);
      case "proposal.answer": return service.proposalAnswer(args);
      case "module.create": return service.moduleCreate(args);
      case "module.update": return service.moduleUpdate(args);
      case "module.delete": return service.moduleDelete(args);
      case "phase.create": return service.phaseCreate(args);
      case "phase.update": return service.phaseUpdate(args);
      case "phase.delete": return service.phaseDelete(args);
      case "task.create": return service.taskCreate(args);
      case "task.update": return service.taskUpdate(args);
      case "task.split": return service.taskSplit(args);
      case "task.delete": return service.taskDelete(args);
      case "task.handoff": return service.taskHandoff(args);
      case "spec.create": return service.specCreate(args);
      case "spec.update": return service.specUpdate(args);
      case "spec.delete": return service.specDelete(args);
      case "spec.revisions": return service.specRevisions(args);
      case "spec.rollback": return service.specRollback(args);
      case "locate": return service.locate(args);
      case "dsh.workspace.list": return service.dshWorkspaces();
      case "overview.checklist": return service.overviewChecklist(args);
      case "workspace.sessions": return service.workspaceSessions(args);
      case "session.link": return service.sessionLink(args);
      case "session.unlink": return service.sessionUnlink(args);
      case "session.mode": return service.sessionMode(args);
      case "session.start": return service.sessionStart(args);
      case "session.read": return service.sessionRead(args);
      case "review.start": return service.reviewStart(args);
      case "review.report": return service.reviewReport(args);
      case "review.decide": return service.reviewDecide(args);
      case "review.expire": return service.reviewExpire(args);
      default:
        throw new PsError(`未知操作：${cleanText(method, 60)}`, 404);
    }
  };
}

// ---- Agent 技能（由插件注册为运行时技能；模型按 description / whenToUse 自动加载，无需每次指定） ----
const PROMPT_SECTION_TEXT = [
  "项目工作台（dsh-project-sync）：当前工作区若已绑定项目，开始工作前先调用 pm_get_context（含模式建议、可开工任务、待确认需求、未关闭审核、启用规范）。",
  "可用技能（按需自动加载）：pm-plan（设计 / 拆分）· pm-execute（执行 / 修复）· pm-review-diff（审核未提交代码）· pm-review-sessions（按会话记录审核）。",
  "模式判定：新增 / 设计 / 拆分 / 原型 / 需求 → design；报错 / 修复 / 审核意见 → fix；无法判断时问一次，并用 pm_link_session(mode) 记录。",
  "规则：一个功能模块 = 一个顶层任务（前后端一起）；draft / rejected 需求不得拆任务；审核先 pm_review_start 落库再分析；不得自行验收通过；规范修改必须写 reason。"
].join("\n");

const SKILLS = [
  {
    name: "pm-plan",
    description: "项目工作台·设计模式：根据需求文档 / 原型起草总览，生成拆分方案（草稿需求 + 模块依赖 + 待确认问题），等用户确认或按打回意见修订，再排期并为每个功能模块建一个顶层任务。",
    whenToUse: "用户要「根据需求文档 / 原型拆功能」「规划模块 / 阶段」「开始一个新项目或新功能」，或 pm_get_context 的 suggestedMode 为 design。",
    source: "runtime",
    content: [
      "# pm-plan · 设计 / 规划流程",
      "",
      "目标：把材料变成**可确认的拆分方案**，确认后才进入执行。全程用 pm_* 工具落库，不要只在对话里给方案。",
      "",
      "## 步骤",
      "1. `pm_get_context`：读取项目状态、总览、已有需求 / 模块、待确认项、启用规范。",
      "2. 读材料（需求文档 / 原型 / 用户口述），必要时 `pm_update_doc(code: overview)` 起草或修订总览：背景、目标、范围（做 / 不做）、功能清单（每条一个功能模块）、术语、里程碑草案。",
      "3. 生成拆分方案：`pm_propose_plan`，一次事务写入——每条需求含**验收标准**（审核「符合度」的依据）、所属模块、模块依赖（必须先完成的模块）、优先级；附「待确认问题」。需求状态为 draft，**不要**直接拆任务。",
      "4. 向用户呈现方案摘要：需求列表（编号 / 标题 / 模块 / 依赖）、待确认问题；请用户在工作台「拆分方案」页逐条确认或打回。",
      "5. 若被打回（需求状态 rejected 且有 rejectNote）：按意见修改需求（`pm_update_requirement` 填 changeNote，可同步文档），需求回到 draft，再次请确认。",
      "6. 确认后（需求 confirmed）：`pm_plan_phases` 排阶段；`pm_break_down_tasks(requirementCode)` 为**每个功能模块建一个顶层任务**（kind=feature, layer=fullstack），大任务再用 parentCode 按**步骤**拆子任务（接口设计 → 库表 → 后端 → 前端 → 联调自测）。",
      "7. 收尾：`pm_link_session(mode: design, summary, decisions, outputs)` 记录本次会话。",
      "",
      "## 规则",
      "- 功能模块 = 一个顶层任务，前后端一起交付；禁止把同一模块拆成「前端」「后端」两个顶层任务（确需按层拆分必须填 splitReason）。",
      "- draft / rejected 需求不能拆任务（工具会拒绝）。",
      "- 任务继承所属模块依赖；模块依赖未完成时其任务不可领取。",
      "- 不跳过确认直接执行。",
      "",
      "## 产出",
      "总览文档留版 → 拆分方案（proposalId）→ 用户确认 → 阶段 + 功能模块任务。"
    ].join("\n")
  },
  {
    name: "pm-execute",
    description: "项目工作台·执行 / 修复模式：领取可开工任务，先读需求验收标准 / 关联文档 / 启用规范再实现，写结构化交接，提验收前先发起审核。",
    whenToUse: "用户要「开始做 TASK-xxx」「继续上次」「修一下这个报错」「处理审核意见」，或 suggestedMode 为 fix。",
    source: "runtime",
    content: [
      "# pm-execute · 执行 / 修复流程",
      "",
      "## 步骤",
      "1. `pm_get_context`：看 readyTasks（依赖已满足、未认领）与 blockedTasks；确定要做的任务（用户指定优先）。",
      "2. 再读一次上下文：任务说明、需求 detail 与**验收标准**、关联文档、**启用规范**、最近交接（含「审核意见」块）。未读规范不要改代码。",
      "3. `pm_update_task(code, claim: true)` 认领；被阻塞时工具会拒绝并返回阻塞项——先完成依赖任务，不要强行领取。",
      "4. 按规范实现；进度用 `pm_update_task(progress)` 更新。",
      "5. 写交接：`pm_handoff` 或 `pm_update_task(handoff)`，结构建议「已完成 / 自测 / 待确认」。",
      "6. 提验收前自审：先 `pm_review_start(type: working-tree, taskCode)` 落库并拿到变更集快照，再按 pm-review-diff 技能分析并 `pm_review_report`。",
      "   - 通过 → `pm_update_task(status: review)` 提验收，等待用户验收；",
      "   - 不通过 → 任务会自动回到 doing（按项目策略），按审核意见修复后再次发起审核。",
      "7. 若根因是约定缺失：`pm_update_spec(reason, source: review)` 沉淀规范，避免重复问题。",
      "8. 收尾：`pm_link_session(mode: fix, summary, decisions, outputs)`。",
      "",
      "## 规则",
      "- 不得把未通过审核的任务置 done；done 由用户验收（或通过审核后由用户在审核页验收）。",
      "- 项目策略 require 时，没有通过的审核不能进入 review。",
      "- 修复类问题挂到现有任务，或新建 kind=fix 的需求 / 任务并关联来源审核。"
    ].join("\n")
  },
  {
    name: "pm-review-diff",
    description: "项目工作台·未提交代码审核：先落库审核记录并快照变更集，再读取任务描述 / 验收标准 / 规范与 git 改动，按五维清单输出 findings 与符合度判定，结论自动联动任务状态与描述。",
    whenToUse: "用户要「审核当前改动 / 未提交代码」「看看有没有多余改动」「提验收前自审」，或审核记录类型为 working-tree。",
    source: "runtime",
    content: [
      "# pm-review-diff · 未提交代码审核",
      "",
      "## 步骤",
      "1. `pm_review_start(type: working-tree, taskCode)`：先落库 REV 记录并返回变更集快照（HEAD、文件、+/-、diff 哈希）。已有进行中的审核会直接返回它。",
      "2. 读取描述：任务 detail + 交接记录、需求 detail + 验收标准、关联文档、启用规范、关联会话纪要的要求清单（`pm_get_context` / `pm_get_doc` / `pm_get_specs`）。",
      "3. 读取改动：用 shell 执行 `git status --porcelain` 与 `git diff HEAD`（含未跟踪文件），核对范围与快照一致；快照不可用时在报告里注明范围来源。",
      "4. 五维清单（缺一不可）：",
      "   ① 范围：是否有任务未要求的额外改动（公共模块、无关文件）；",
      "   ② 符合度：是否实现描述 / 验收标准的每一点；",
      "   ③ 规范：是否违反启用规范（逐条对照）；",
      "   ④ 质量：明显缺陷、安全、性能、风格；",
      "   ⑤ 文档：需求 / 接口文档是否需要同步。",
      "   design 模式侧重 ①②，fix 模式侧重根因、影响面与回归。",
      "5. `pm_review_report(code, verdict: pass|fail, conformance, findings, summary, specSuggestions)`：findings 每条含 severity(blocker|major|minor|info)、category、file / line、title、detail、suggestion。",
      "6. 按返回 hints 处理联动：通过 → 任务进入 / 保持待验收；不通过 → 任务自动回到 doing，findings 已写入任务描述。不要替人验收。",
      "",
      "## 规则",
      "- 不得先分析后落库；不得省略任一维度；不得臆造文件或行号；无 git 环境要明示。"
    ].join("\n")
  },
  {
    name: "pm-review-sessions",
    description: "项目工作台·按会话记录审核：用户指定若干会话，先落库审核记录，再有界读取会话内容抽取「要求清单」，逐条核对改动是否满足并给出证据，结论写回任务、会话纪要。",
    whenToUse: "用户指定若干会话（纪要或会话 id）要「按这些对话检查改动是否符合」，或审核记录类型为 sessions。",
    source: "runtime",
    content: [
      "# pm-review-sessions · 按会话记录审核",
      "",
      "## 步骤",
      "1. `pm_review_start(type: sessions, taskCode, sessionIds)`：先落库（未关联的会话会自动关联到项目）。",
      "2. 对每个会话 `pm_session_read(sessionId)`：有界读取用户 / 助手消息（工具调用只返回名称）与已关联纪要；读取失败的会话必须在报告中显式列出。",
      "3. 抽取「要求清单（expectations）」：用户消息优先，助手承诺 / 决策作为补充；每条标注来源（sessionId、角色、序号）。",
      "4. 读取改动（git status / diff）与任务描述、验收标准、规范，逐条判定 met | partial | unmet | n/a，给出证据（文件 / 行 / 说明）；再按 pm-review-diff 的五维清单补充 findings。",
      "5. `pm_review_report(code, verdict, conformance, expectations, findings, summary, specSuggestions)`：报告会写回相关会话纪要的 outputs 与任务描述。",
      "6. 不得替人验收；冲突的要求在报告中显式指出，交用户裁决。"
    ].join("\n")
  }
];

// ---- /pm 斜杠命令：先做确定性落库，再把启动提示交给 agent（followup） ----
const PM_HELP = [
  "/pm context — 项目上下文摘要（模式建议、可开工任务、待确认、未关闭审核）",
  "/pm plan — 设计模式：生成 / 修订拆分方案（agent）",
  "/pm confirm <REQ…> | /pm reject <REQ> <意见> — 确认 / 打回草稿需求（直接落库）",
  "/pm execute [TASK] — 领取并执行任务（agent，先读规范再动手）",
  "/pm review [TASK|REV] — 未提交代码审核：先落库 REV，再交给 agent 分析",
  "/pm review-sessions <会话id…> — 按会话记录审核当前改动",
  "/pm handoff <TASK> <文本> — 写交接（直接落库）",
  "/pm spec — 新增 / 修订规范（agent，必须写原因）"
].join("\n");

async function runPmCommand(invocation, service, agents) {
  const raw = String((invocation && invocation.rawInput) || "").trim();
  const [sub, ...rest] = raw.split(/\s+/);
  const argText = rest.join(" ").trim();
  const agent = agents && typeof agents.get === "function" ? agents.get(invocation.agent.id) : null;
  const cwd = await service.resolveCwd({ agent: invocation.agent });
  const located = await service.locate({ cwd: cwd || undefined });
  const project = located.project || null;
  const follow = (text) => {
    if (agent && typeof agent.followup === "function") {
      agent.followup({ content: [{ type: "text", text }], source: { kind: "user" } });
      return true;
    }
    return false;
  };
  const ok = (text) => ({ kind: "success", text });
  const err = (text) => ({ kind: "error", text });
  if (!sub || sub === "help") return ok(`项目工作台命令：\n${PM_HELP}`);
  if (!project) return err(located.hint || "当前工作区未绑定项目：请用 projectCode 或在工作台绑定。");

  switch (sub) {
    case "context": {
      const b = await service.projectOpen({ id: project.id });
      const lines = [
        `项目 ${project.code}「${project.name}」· ${b.stage.mode === "creating" ? "创建阶段" : b.stage.mode === "maintaining" ? "维护阶段" : "已归档"}`,
        `建议模式：${b.modeSuggestion.mode}（${b.modeSuggestion.signals.join("；")}）`,
        `可开工任务：${b.summary.readyTasks.join(", ") || "无"}`,
        `被阻塞：${b.summary.blockedTasks.map((x) => `${x.code}←${x.blockedBy.join("/")}`).join(", ") || "无"}`,
        `待确认需求：${b.summary.pendingConfirmations.map((x) => `${x.code}(${x.status})`).join(", ") || "无"}`,
        `未关闭审核：${b.summary.openReviews.map((x) => `${x.code}:${x.status}`).join(", ") || "无"}`,
        `文档待同步：${b.summary.docSyncPending.map((x) => x.code).join(", ") || "无"}`
      ];
      return ok(lines.join("\n"));
    }
    case "plan": {
      await service.sessionMode({ sessionId: invocation.agent.id, projectId: project.id, mode: "design", title: "规划会话" });
      const started = follow(`按 pm-plan 技能为项目 ${project.code}${argText ? `（材料：${argText}）` : ""}生成或修订拆分方案：先 pm_get_context，再 pm_propose_plan 落库草稿需求与模块依赖，最后给出待确认清单，等我在工作台确认。`);
      return ok(started ? "已切换为设计模式并启动 agent（pm-plan）。拆分方案生成后请在工作台「拆分方案」页确认或打回。" : "已记录模式；agent 不可用，请在会话中直接描述需求。");
    }
    case "confirm": {
      const codes = rest.filter((x) => /^REQ-\d+$/i.test(x));
      if (!codes.length) return err("用法：/pm confirm REQ-001 REQ-002");
      const done = [];
      for (const code of codes) {
        const bundle = await service.projectOpen({ id: project.id });
        const req = bundle.requirements.find((r) => r.code === code.toUpperCase());
        if (!req) { done.push(`${code} 未找到`); continue; }
        try { const r = await service.requirementConfirm({ id: req.id }); done.push(`${code} ${r.changed ? "已定稿" : "已是定稿状态"}`); }
        catch (e) { done.push(`${code} ${e.message}`); }
      }
      return ok(done.join("；"));
    }
    case "reject": {
      const code = rest[0] || "";
      const note = rest.slice(1).join(" ");
      if (!/^REQ-\d+$/i.test(code) || !note) return err("用法：/pm reject REQ-001 打回意见");
      const bundle = await service.projectOpen({ id: project.id });
      const req = bundle.requirements.find((r) => r.code === code.toUpperCase());
      if (!req) return err(`未找到需求 ${code}`);
      await service.requirementReject({ id: req.id, note });
      return ok(`${code} 已打回：${note}（agent 可按意见重新生成方案）`);
    }
    case "execute": {
      await service.sessionMode({ sessionId: invocation.agent.id, projectId: project.id, mode: "fix", title: "执行会话" });
      const started = follow(`按 pm-execute 技能执行${argText ? ` 任务 ${argText}` : "下一个可开工任务"}：先 pm_get_context 读取需求验收标准与启用规范，再认领、实现、写交接，提验收前先 pm_review_start 发起审核。`);
      return ok(started ? "已启动 agent（pm-execute）。" : "agent 不可用。");
    }
    case "review": {
      const bundle = await service.projectOpen({ id: project.id });
      let review = null;
      let taskCode = null;
      if (/^REV-\d+$/i.test(argText)) {
        review = bundle.reviews.find((r) => r.code === argText.toUpperCase());
        if (!review) return err(`未找到审核 ${argText}`);
        taskCode = review.taskCode;
      } else {
        const task = argText
          ? bundle.tasks.find((t) => t.code === argText.toUpperCase())
          : (bundle.tasks.find((t) => t.level === 1 && t.status === "doing")
            || bundle.tasks.find((t) => t.status === "doing")
            || (bundle.summary.readyTasks.length ? bundle.tasks.find((t) => t.code === bundle.summary.readyTasks[0]) : null));
        if (!task) return err("没有可审核的任务：请指定任务编号，如 /pm review TASK-005");
        const started = await service.reviewStart({ projectId: project.id, taskId: task.id, type: "working-tree", mode: "fix", createdBy: "user", cwd: cwd || "" });
        review = started.review;
        taskCode = task.code;
      }
      const launched = follow(`请按 pm-review-diff 技能审核 ${review.code}（任务 ${taskCode}）：审核记录已落库${review.changeSet && review.changeSet.available ? `，变更集 ${review.changeSet.stat}，HEAD ${review.changeSet.head}` : "（变更集快照不可用，请在报告中注明范围）"}。先 pm_get_context 读取任务描述、验收标准与启用规范，用 shell 执行 git status / git diff HEAD，按五维清单分析后用 pm_review_report 提交结论。`);
      return ok(launched ? `审核 ${review.code} 已落库并交给 agent 分析；结果会自动写回任务状态与描述。` : `审核 ${review.code} 已落库；agent 不可用，请在会话中让 agent 按 pm-review-diff 技能继续。`);
    }
    case "review-sessions": {
      const ids = rest.filter(Boolean);
      if (!ids.length) return err("用法：/pm review-sessions <会话id…>（可在工作台「会话」页多选后发起）");
      const bundle = await service.projectOpen({ id: project.id });
      const task = bundle.tasks.find((t) => !t.parentTaskId && t.status === "doing") || bundle.tasks.find((t) => t.status === "doing") || bundle.tasks.find((t) => !["done", "cancelled"].includes(t.status) && (t.progress || 0) > 0);
      if (!task) return err("没有可审核的任务：请先认领并开始一个任务");
      const started = await service.reviewStart({ projectId: project.id, taskId: task.id, type: "sessions", sessionIds: ids, mode: "fix", createdBy: "user", cwd: cwd || "" });
      const launched = follow(`请按 pm-review-sessions 技能审核 ${started.review.code}（任务 ${task.code}，对照会话 ${ids.join(", ")}）：审核记录已落库。逐个 pm_session_read 读取会话内容并抽取要求清单，读取改动逐条核对，再按五维清单补充，最后用 pm_review_report 提交（expectations 逐条带证据）。`);
      return ok(launched ? `审核 ${started.review.code} 已落库并交给 agent 分析。` : `审核 ${started.review.code} 已落库；agent 不可用。`);
    }
    case "handoff": {
      const code = rest[0] || "";
      const text = rest.slice(1).join(" ");
      if (!/^TASK-\d+$/i.test(code) || !text) return err("用法：/pm handoff TASK-001 交接内容");
      const bundle = await service.projectOpen({ id: project.id });
      const task = bundle.tasks.find((t) => t.code === code.toUpperCase());
      if (!task) return err(`未找到任务 ${code}`);
      await service.taskHandoff({ id: task.id, content: text });
      return ok(`${code} 交接已记录。`);
    }
    case "spec": {
      const launched = follow(`请处理规范：${argText || "新增或修订一条规范"}。用 pm_get_specs 查重，pm_update_spec 写入时必须填写 reason（修改原因），并说明来源。`);
      return ok(launched ? "已交给 agent 处理规范。" : "agent 不可用。");
    }
    default:
      return err(`未知子命令 ${sub}。用法：\n${PM_HELP}`);
  }
}

// ---- Agent 工具（与 UI 共用同一 service） ----
// 定位统一走 resolveProject：显式 projectCode → 当前会话 cwd → 工作区注册表 → 本机绑定 → 唯一绑定/唯一项目

function registerTools(ctx, service) {
  const json = (value) => [{ type: "text", text: JSON.stringify(value, null, 2) }];
  const anyObject = { type: "object", additionalProperties: true };
  const codeParam = { type: "string", description: "项目代号（如 PAY）；当前工作区已绑定项目时可省略" };
  const multiLine = (desc) => ({ description: desc, oneOf: [{ type: "string", description: desc }, { type: "array", items: { type: "object" } }] });
  // 多行文本「a | b | c」或对象数组 → 条目数组（文本行按 | 切成数组）
  const toItems = (input) => {
    if (Array.isArray(input)) return input.filter(Boolean);
    const text = typeof input === "string" ? input : "";
    if (!text.trim()) return [];
    return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => line.split("|").map((s) => s.trim()));
  };
  const row = (raw, keys) => {
    if (Array.isArray(raw)) {
      const o = {};
      keys.forEach((k, i) => { if (raw[i]) o[k] = raw[i]; });
      return o;
    }
    return raw && typeof raw === "object" ? raw : {};
  };
  // 统一注册：业务校验失败（PsError）以结构化 { error, status } 返回给模型，而不是抛成工具异常
  const define = (tool) => ctx.tools.register({
    isConcurrencySafe: () => true,
    output: { schema: anyObject, render: (_args, value) => json(value) },
    ...tool,
    execute: async (args, exec) => {
      try {
        return await tool.execute(args || {}, exec);
      } catch (error) {
        if (error instanceof PsError) return { error: error.message, status: error.status };
        throw error;
      }
    }
  });

  const resolveProject = async (args = {}, exec) => {
    const cwd = await service.resolveCwd(exec);
    const located = await service.locate({ cwd: cwd || undefined });
    const code = String(args.projectCode || "").trim().toUpperCase();
    if (code) {
      const project = await service.projectByCode(code);
      if (!project) return { error: `未找到项目 ${code}`, located };
      return { project, located, cwd };
    }
    if (!located.located || !located.project) return { error: located.hint || "无法定位项目", located };
    return { project: located.project, located, cwd };
  };
  const codeList = (located) => ((located && located.projects) || []).map((p) => p.code);
  const userIdByName = (bundle, name) => {
    const n = String(name || "").trim();
    if (!n) return null;
    const u = bundle.users.find((x) => x.displayName === n || x.username === n);
    return u ? u.id : null;
  };
  const taskByCode = (bundle, code) => bundle.tasks.find((t) => t.code === String(code || "").trim().toUpperCase()) || null;
  const docByCode = (bundle, code) => {
    const c = String(code || "").trim();
    if (c.toLowerCase() === "overview") return bundle.docs.find((d) => d.category === "overview") || null;
    return bundle.docs.find((d) => d.code === c.toUpperCase()) || null;
  };
  const docSummary = (bundle) => bundle.docs.map((d) => ({ code: d.code, title: d.title, category: d.category, status: d.status, version: d.version }));
  const projectOf = (r) => r.project;

  define({
    name: "pm_list_projects",
    description: "列出本设备绑定的项目（每个项目对应本机一个 DSH 工作区），并标出当前会话所在工作区对应的项目；无绑定或当前工作区未绑定时返回指引。",
    parameters: { type: "object", additionalProperties: false, properties: {} },
    execute: async (_args = {}, exec) => {
      const cwd = await service.resolveCwd(exec);
      const located = await service.locate({ cwd: cwd || undefined });
      const bindings = located.bindings || [];
      return {
        deviceName: service.settings.deviceName,
        workspace: located.workspace || null,
        located: located.located
          ? { matchedBy: located.matchedBy, project: located.project ? located.project.code : null }
          : null,
        hint: located.hint || null,
        projects: (located.projects || []).map((p) => ({
          code: p.code, name: p.name, status: p.status,
          workspace: (bindings.find((b) => b.projectId === p.id) || {}).dshWorkspaceName || null
        }))
      };
    }
  });

  define({
    name: "pm_get_context",
    description: "拉取项目当前工作上下文（开始工作或换设备续作的入口）：项目状态、模式建议（design/fix）与信号、创建阶段步骤条、阶段进度、我的任务（含阻塞项）、可开工 / 被阻塞任务、待确认需求、未关闭审核、文档待同步、最近交接、文档/需求清单、启用规范、最近动态。",
    parameters: { type: "object", additionalProperties: false, properties: { projectCode: codeParam } },
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const project = projectOf(r);
      const bundle = await service.projectOpen({ id: project.id });
      const me = service.settings.defaultUserId;
      const openStatuses = ["todo", "doing", "review"];
      const taskCount = (reqId) => bundle.tasks.filter((t) => t.requirementId === reqId && t.status !== "cancelled").length;
      const reqOf = (t) => bundle.requirements.find((q) => q.id === t.requirementId) || null;
      return {
        located: true,
        matchedBy: r.located.matchedBy,
        project: { code: project.code, name: project.name, status: project.status, description: project.description, reviewPolicy: project.reviewPolicy },
        modeSuggestion: bundle.modeSuggestion,
        stage: {
          mode: bundle.stage.mode,
          steps: bundle.stage.steps,
          current: bundle.stage.current,
          nextStep: bundle.stage.nextStep,
          checklistUnlinked: bundle.stage.checklist.filter((c) => !c.refs.length).map((c) => c.text)
        },
        currentPhase: bundle.stage.currentPhase,
        readyForMaintenance: bundle.stage.readyForMaintenance,
        phaseProgress: bundle.phases.map((p) => ({ phase: p.name, status: p.status, tasks: p.topTasks, done: p.topDone, readyToComplete: p.readyToComplete })),
        summary: bundle.summary,
        myTasks: bundle.tasks
          .filter((t) => t.assigneeUserId === me && openStatuses.includes(t.status))
          .map((t) => ({
            code: t.code, title: t.title, status: t.status, progress: t.progress, kind: t.kind, layer: t.layer,
            level: t.level, parentTaskId: t.parentTaskId, blockedBy: t.blockedBy,
            requirement: (reqOf(t) || {}).code || null,
            acceptance: (reqOf(t) || {}).acceptance || null,
            phase: (bundle.phases.find((p) => p.id === t.phaseId) || {}).name || null,
            estHours: t.estHours,
            lastReview: t.lastReviewId ? (bundle.reviews.find((rv) => rv.id === t.lastReviewId) || {}).status || null : null
          })),
        handoffs: bundle.tasks
          .filter((t) => Array.isArray(t.handoffs) && t.handoffs.length)
          .flatMap((t) => t.handoffs.map((h) => ({ task: t.code, at: h.at, device: h.device, content: h.content })))
          .sort((a, b) => (a.at < b.at ? 1 : -1))
          .slice(0, 10),
        docs: docSummary(bundle),
        requirements: bundle.requirements.map((q) => ({ code: q.code, title: q.title, status: q.status, priority: q.priority, kind: q.kind, tasks: taskCount(q.id), acceptance: q.acceptance, docSyncPending: (q.changeLog || []).some((c) => !c.syncedAt) })),
        proposals: bundle.proposals.map((p) => ({ code: p.code, at: p.at, questions: p.questions, requirements: p.reqIds.map((id) => (bundle.requirements.find((q) => q.id === id) || {}).code).filter(Boolean) })),
        openReviews: bundle.reviews.filter((rv) => !["closed", "stale"].includes(rv.status)).map((rv) => ({ code: rv.code, type: rv.type, status: rv.status, task: rv.taskCode })),
        specs: bundle.specs.filter((s) => s.enabled).map((s) => ({ category: s.category, title: s.title, content: s.content, revisedAt: (s.revisions || []).slice(-1)[0]?.at || null })),
        recentActivity: bundle.activity.slice(0, 10)
      };
    }
  });

  define({
    name: "pm_update_task",
    description: "推进任务：认领（claim：被阻塞时拒绝）、改状态/进度/说明/依赖（dependsOn 任务编号数组）/类型与交付层，可在同一次调用里写交接（handoff）。项目策略 require 时，没有通过的审核不能进入 review。返回父任务链汇总结果，以及所属阶段/项目是否已具备推进条件（只提示，由用户确认）。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        code: { type: "string", description: "任务编号（如 TASK-004）" },
        projectCode: codeParam,
        claim: { type: "boolean", description: "true = 认领：负责人设为当前用户，待办/已取消的任务进入进行中（被阻塞时拒绝）" },
        status: { type: "string", description: "目标状态：todo/doing/review/done/cancelled", enum: TASK_STATUSES },
        progress: { type: "number", description: "进度 0-100（叶子任务）" },
        detail: { type: "string", description: "补充任务说明/完成说明" },
        dependsOn: { type: "array", items: { type: "string" }, description: "必须先完成的任务编号（如 [\"TASK-005\"]）；保存时检测环" },
        layer: { type: "string", description: "交付层：fullstack/frontend/backend/infra/docs", enum: TASK_LAYERS },
        splitReason: { type: "string", description: "按层拆分（layer ≠ fullstack）的原因" },
        handoff: { type: "string", description: "交接记录（已完成/自测/待确认），随本次更新一并写入" }
      },
      required: ["code"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      const task = taskByCode(bundle, args.code);
      if (!task) return { error: `未找到任务 ${String(args.code || "").toUpperCase()}（项目 ${r.project.code}）` };
      const patch = {};
      if (args.claim) patch.claim = true;
      if (args.status !== undefined) patch.status = args.status;
      if (args.progress !== undefined) patch.progress = args.progress;
      if (args.detail !== undefined) patch.detail = args.detail;
      if (args.handoff !== undefined) patch.handoff = args.handoff;
      if (args.layer !== undefined) patch.layer = args.layer;
      if (args.splitReason !== undefined) patch.splitReason = args.splitReason;
      if (args.dependsOn !== undefined) {
        const ids = args.dependsOn.map((c) => { const t = taskByCode(bundle, c); return t ? t.id : null; }).filter((x) => x !== null);
        patch.dependsOn = ids;
      }
      const result = await service.taskUpdate({ id: task.id, patch });
      const hints = [];
      if (result.task.status === "done") hints.push("任务已完成。");
      else if (result.task.status === "review") hints.push("已提验收，等待验收通过。");
      else if (result.task.status === "doing") hints.push("进行中：完成后用 handoff 写交接，提验收前先 pm_review_start 发起审核，再把状态推进到 review。");
      if (result.statusHint) hints.push(result.statusHint);
      if (result.phaseReady) hints.push(`阶段「${result.phaseName}」的顶层任务已全部完成，可在工作台标记阶段完成。`);
      if (result.projectReady) hints.push("所有阶段已完成，可在工作台把项目转入维护阶段。");
      return {
        updated: {
          code: result.task.code, status: result.task.status,
          progress: result.task.progress, assigneeUserId: result.task.assigneeUserId,
          blockedBy: taskBlockedByCodes(bundle, result.task)
        },
        parents: result.parents,
        phaseReady: result.phaseReady,
        projectReady: result.projectReady,
        hint: hints.join(" ")
      };
    }
  });

  function taskBlockedByCodes(bundle, task) {
    return (task.dependsOn || []).map((id) => bundle.tasks.find((t) => t.id === id)).filter((d) => d && !["done", "cancelled"].includes(d.status)).map((d) => d.code);
  }

  define({
    name: "pm_handoff",
    description: "给任务写交接记录（已完成什么、自测结果、下一步、注意事项）。跨设备继续工作的关键数据，任务完成或暂停时都应写一条。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        code: { type: "string", description: "任务编号（如 TASK-004）" },
        projectCode: codeParam,
        content: { type: "string", description: "交接内容（建议：已完成/自测/待确认）" }
      },
      required: ["code", "content"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      const task = taskByCode(bundle, args.code);
      if (!task) return { error: `未找到任务 ${String(args.code || "").toUpperCase()}（项目 ${r.project.code}）` };
      const result = await service.taskHandoff({ id: task.id, content: args.content });
      return { task: result.task.code, handoffs: result.task.handoffs.length, hint: "交接已记录，pm_get_context 可在其他设备读到。" };
    }
  });

  define({
    name: "pm_link_session",
    description: "把当前会话作为沟通记录关联到项目并保存结构化纪要（summary 必填：讨论了什么/结论；decisions/outputs 选填；mode 记录 design/fix；expectations 是会话中确认的要求清单，按会话审核时作为依据）。正文可用 [[REQ-001]] / [[TASK-004]] / [[DOC-001]] 引用项目实体。同一会话重复调用即更新纪要。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        title: { type: "string", description: "纪要标题（可省略，默认取 summary 首行）" },
        summary: { type: "string", description: "会话纪要：讨论内容与结论（必填）" },
        decisions: { type: "string", description: "关键决策，可选" },
        outputs: { type: "string", description: "产出物/下一步，可选" },
        mode: { type: "string", description: "会话模式：design（设计/规划）/ fix（修复/迭代）", enum: MODES },
        expectations: { type: "array", items: { type: "string" }, description: "会话中确认的要求清单（每条一句）" },
        sessionId: { type: "string", description: "会话 id；默认自动取当前会话" }
      },
      required: ["summary"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const project = projectOf(r);
      let sessionId = cleanText(args.sessionId, 120);
      let resolvedBy = sessionId ? "explicit" : null;
      if (!sessionId) {
        const current = await service.currentSession(exec, project.id);
        sessionId = current.sessionId;
        resolvedBy = current.resolvedBy;
      }
      if (!sessionId) {
        return { error: "无法定位当前会话。请在对话中重试，或从工作台项目详情的「会话」页手动关联。" };
      }
      const result = await service.sessionLink({
        projectId: project.id, sessionId,
        title: args.title, summary: args.summary, decisions: args.decisions, outputs: args.outputs,
        mode: args.mode, expectations: args.expectations
      });
      return {
        linked: true, created: result.created, project: project.code, sessionId, resolvedBy,
        mode: result.session.mode, refs: result.session.refs, hint: "已保存到项目会话记录，工作台「会话」页可见。"
      };
    }
  });

  define({
    name: "pm_session_read",
    description: "有界读取一个 DSH 会话的消息内容（用户 / 助手文本，工具调用只返回名称）及其已关联纪要——「按会话记录审核」时用它抽取要求清单。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        sessionId: { type: "string", description: "会话 id" },
        maxMessages: { type: "number", description: "最多返回多少条消息（默认 60，上限 200）" },
        maxChars: { type: "number", description: "正文总字符上限（默认 40000）" }
      },
      required: ["sessionId"]
    },
    execute: async (args = {}, _exec) => service.sessionRead(args)
  });

  // ---- 创建阶段规划工具：让 agent 能走完 ① 总览文档 → ② 拆分方案（确认）→ ③ 模块与依赖 → ④ 阶段 → ⑤ 任务 ----
  define({
    name: "pm_create_requirements",
    description: "批量创建需求（每行一个标题，或数组；默认草稿）。fromOverview=true 时改从总览文档「## 功能清单」取尚未关联需求的条目生成，并把 [[REQ-00x]] 回写到对应条目（自动留一版文档历史）。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        titles: multiLine("需求标题，每行一个；fromOverview 模式下可用来只取其中匹配的条目"),
        priority: { type: "string", description: "优先级，默认 P2", enum: PRIORITIES },
        source: { type: "string", description: "来源备注" },
        fromOverview: { type: "boolean", description: "true = 从总览「功能清单」生成并回写引用" }
      }
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const titles = toItems(args.titles)
        .map((it) => cleanText(typeof it === "string" ? it : Array.isArray(it) ? it[0] : it && it.title, 255))
        .filter(Boolean);
      if (!titles.length && !args.fromOverview) return { error: "titles 不能为空（或用 fromOverview=true 从总览功能清单生成）" };
      if (args.fromOverview && !titles.length) {
        const cl = await service.overviewChecklist({ projectId: r.project.id });
        if (!cl.doc) return { error: "项目还没有总览文档" };
        titles.push(...cl.checklist.filter((c) => !c.refs.length).map((c) => c.text));
        if (!titles.length) return { error: "总览「功能清单」没有尚未关联需求的条目", checklist: cl.checklist };
      }
      const result = await service.requirementCreate({
        projectId: r.project.id, titles,
        priority: args.priority, source: args.source, fromOverview: Boolean(args.fromOverview)
      });
      return {
        created: result.requirements.map((q) => ({ code: q.code, title: q.title, status: q.status })),
        docUpdated: result.docUpdated,
        hint: (result.docUpdated ? "已把需求编号回写到总览文档功能清单。" : "需求已创建（草稿）。") + " 请让用户在工作台「拆分方案」页确认定稿，确认后才能拆任务。"
      };
    }
  });

  define({
    name: "pm_update_requirement",
    description: "更新需求（标题/说明/验收标准/优先级/模块/依赖/状态）。修改已有内容时填 changeNote 写变更记录（可同步到关联文档并留版）；打回填 status=rejected + rejectNote；确认定稿填 status=confirmed。已打回需求需先修改再确认。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        code: { type: "string", description: "需求编号（如 REQ-002）" },
        title: { type: "string", description: "新标题" },
        detail: { type: "string", description: "需求说明" },
        acceptance: { type: "string", description: "验收标准（审核「符合度」依据，建议 1) … 2) … 3) …）" },
        priority: { type: "string", description: "优先级", enum: PRIORITIES },
        kind: { type: "string", description: "类型：feature/fix/chore", enum: TASK_KINDS },
        moduleName: { type: "string", description: "所属模块名" },
        dependsOn: { type: "array", items: { type: "string" }, description: "依赖的需求编号" },
        status: { type: "string", description: "目标状态：draft/confirmed/rejected/in_progress/done/dropped", enum: REQ_STATUSES },
        rejectNote: { type: "string", description: "打回意见（status=rejected 必填）" },
        changeNote: { type: "string", description: "变更记录：改了什么、为什么（修改已有需求时建议填写）" },
        syncDocs: { type: "boolean", description: "true（默认）= 把变更记录追加到关联文档「变更记录」并留版" }
      },
      required: ["code"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      const req = bundle.requirements.find((q) => q.code === String(args.code || "").trim().toUpperCase());
      if (!req) return { error: `未找到需求 ${String(args.code || "").toUpperCase()}`, requirements: bundle.requirements.map((q) => q.code) };
      const patch = {};
      if (args.title !== undefined) patch.title = args.title;
      if (args.detail !== undefined) patch.detail = args.detail;
      if (args.acceptance !== undefined) patch.acceptance = args.acceptance;
      if (args.priority !== undefined) patch.priority = args.priority;
      if (args.kind !== undefined) patch.kind = args.kind;
      if (args.status !== undefined) patch.status = args.status;
      if (args.rejectNote !== undefined) patch.rejectNote = args.rejectNote;
      if (args.changeNote !== undefined) patch.changeNote = args.changeNote;
      if (args.syncDocs !== undefined) patch.syncDocs = args.syncDocs;
      if (args.moduleName !== undefined) {
        const m = bundle.modules.find((x) => x.name === args.moduleName);
        if (!m) return { error: `未找到模块「${args.moduleName}」`, modules: bundle.modules.map((x) => x.name) };
        patch.moduleId = m.id;
      }
      if (args.dependsOn !== undefined) {
        patch.dependsOn = args.dependsOn.map((c) => {
          const q = bundle.requirements.find((x) => x.code === String(c).trim().toUpperCase());
          return q ? q.id : null;
        }).filter((x) => x !== null);
      }
      const result = await service.requirementUpdate({ id: req.id, patch });
      return {
        requirement: { code: result.requirement.code, title: result.requirement.title, status: result.requirement.status, updatedAt: result.requirement.updatedAt },
        docSyncPending: (result.requirement.changeLog || []).some((c) => !c.syncedAt),
        hint: result.requirement.status === "confirmed" ? "需求已定稿，可以拆任务（pm_break_down_tasks）。" : result.requirement.status === "rejected" ? "需求已打回，agent 可按意见修订后重新提交。" : "已保存；修改已写入变更记录。"
      };
    }
  });

  define({
    name: "pm_propose_plan",
    description: "设计模式核心：一次事务写入拆分方案——每条需求（含验收标准、所属模块、模块依赖、优先级）均为草稿，统一 proposalId，附待确认问题；可选把 [[REQ-xxx]] 回写到总览功能清单。确认由用户在工作台完成。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        requirements: multiLine("每行「标题 | 模块名 | 验收标准」，或对象数组 {title, acceptance, priority, moduleName, moduleDependsOn, dependsOn}"),
        questions: { type: "array", items: { type: "string" }, description: "待用户确认的问题" },
        writeBack: { type: "boolean", description: "true（默认）= 把需求编号回写到总览功能清单匹配条目" }
      },
      required: ["requirements"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const items = toItems(args.requirements).map((raw) => {
        const it = row(raw, ["title", "moduleName", "acceptance", "priority"]);
        return {
          title: cleanText(it.title, 255), moduleName: cleanText(it.moduleName, 128), acceptance: it.acceptance,
          priority: it.priority, moduleDependsOn: it.moduleDependsOn, dependsOn: it.dependsOn, detail: it.detail
        };
      }).filter((it) => it.title);
      if (!items.length) return { error: "requirements 不能为空（每条至少需要标题）" };
      const result = await service.proposePlan({
        projectId: r.project.id, requirements: items, questions: args.questions, createdBy: "agent", writeBack: args.writeBack
      });
      return {
        proposal: result.proposal.code,
        created: result.requirements.map((q) => ({ code: q.code, title: q.title, status: q.status, module: (result.modules.find((m) => m.id === q.moduleId) || {}).name || null })),
        modules: result.modules.map((m) => ({ name: m.name, dependsOn: m.dependsOn.length })),
        docUpdated: result.docUpdated,
        hint: "拆分方案已落库（全部为草稿）。请向用户呈现清单与待确认问题，等其在工作台「拆分方案」页逐条确认或打回。"
      };
    }
  });

  define({
    name: "pm_set_dependencies",
    description: "设置模块或任务的依赖（必须先完成的对象），保存时检测环形依赖；模块首次设置依赖即视为已确认。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        target: { type: "string", description: "module 或 task", enum: ["module", "task"] },
        code: { type: "string", description: "任务编号（TASK-004）；模块可填名称" },
        name: { type: "string", description: "模块名（target=module 时可用）" },
        dependsOn: { type: "array", items: { type: "string" }, description: "依赖对象编号 / 名称数组；空数组表示无依赖" }
      },
      required: ["target"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      const wanted = (args.dependsOn || []).map((x) => String(x || "").trim()).filter(Boolean);
      if (args.target === "task") {
        const task = taskByCode(bundle, args.code);
        if (!task) return { error: `未找到任务 ${args.code}` };
        const ids = wanted.map((c) => { const t = taskByCode(bundle, c); return t ? t.id : null; }).filter((x) => x !== null);
        const result = await service.taskUpdate({ id: task.id, patch: { dependsOn: ids } });
        const fresh = await service.projectOpen({ id: r.project.id });
        const updated = fresh.tasks.find((t) => t.id === task.id);
        return { code: task.code, dependsOn: ids.map((id) => (fresh.tasks.find((t) => t.id === id) || {}).code), blockedBy: updated.blockedBy, hint: updated.blockedBy.length ? `当前被 ${updated.blockedBy.join("、")} 阻塞，完成前不可领取。` : "依赖已保存。" };
      }
      const mod = bundle.modules.find((m) => m.name === (args.name || args.code)) || bundle.modules.find((m) => m.id === Number(args.code));
      if (!mod) return { error: `未找到模块「${args.name || args.code}」`, modules: bundle.modules.map((m) => m.name) };
      const ids = wanted.map((n) => { const m = bundle.modules.find((x) => x.name === n || String(x.id) === n); return m ? m.id : null; }).filter((x) => x !== null);
      const result = await service.moduleUpdate({ id: mod.id, patch: { dependsOn: ids } });
      const fresh = await service.projectOpen({ id: r.project.id });
      const updated = fresh.modules.find((m) => m.id === mod.id);
      return { module: mod.name, dependsOn: ids.map((id) => (fresh.modules.find((m) => m.id === id) || {}).name), readiness: updated.readiness, hint: `模块状态：${updated.readiness}。` };
    }
  });

  define({
    name: "pm_plan_modules",
    description: "批量规划模块（树形，可带依赖）。每行「模块名 | 负责人显示名 | 上级模块名 | 依赖模块名(逗号分隔)」，或对象数组 {name, owner, parent, description, dependsOn}；上级按名称匹配，须先于子模块出现。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: { projectCode: codeParam, modules: multiLine("每行「模块名 | 负责人 | 上级模块名 | 依赖模块名」") },
      required: ["modules"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      const known = bundle.modules.slice();
      const created = [];
      for (const raw of toItems(args.modules)) {
        const it = row(raw, ["name", "owner", "parent", "dependsOn", "description"]);
        const modName = cleanText(it.name, 128);
        if (!modName) continue;
        const parentName = cleanText(it.parent, 128);
        const parent = parentName ? known.find((m) => m.name === parentName) : null;
        if (parentName && !parent) return { error: `未找到上级模块「${parentName}」（须先于子模块出现）`, modules: known.map((m) => m.name) };
        const depNames = Array.isArray(it.dependsOn) ? it.dependsOn : String(it.dependsOn || "").split(/[,，、]/).map((s) => s.trim()).filter(Boolean);
        const depIds = depNames.map((n) => { const d = known.find((m) => m.name === n); return d ? d.id : null; }).filter((x) => x !== null);
        const res = await service.moduleCreate({
          projectId: r.project.id, name: modName, description: it.description,
          ownerUserId: userIdByName(bundle, it.owner) || undefined,
          parentId: parent ? parent.id : undefined,
          dependsOn: depIds
        });
        known.push(res.module);
        created.push(res.module);
      }
      if (!created.length) return { error: "没有有效的模块条目（每行至少需要模块名）" };
      return { created: created.map((m) => ({ id: m.id, name: m.name, parent: (known.find((x) => x.id === m.parentId) || {}).name || null, dependsOn: (m.dependsOn || []).map((id) => (known.find((x) => x.id === id) || {}).name) })) };
    }
  });

  define({
    name: "pm_plan_phases",
    description: "批量规划阶段/里程碑，按给出顺序排列。每行「阶段名 | 计划完成日期(YYYY-MM-DD) | 目标」，或对象数组 {name, plannedEndDate, goal}。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: { projectCode: codeParam, phases: multiLine("每行「阶段名 | 计划完成日期 | 目标」") },
      required: ["phases"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const created = [];
      for (const raw of toItems(args.phases)) {
        const it = row(raw, ["name", "plannedEndDate", "goal"]);
        const name = cleanText(it.name, 128);
        if (!name) continue;
        const res = await service.phaseCreate({
          projectId: r.project.id, name,
          plannedEndDate: cleanText(it.plannedEndDate, 10), goal: it.goal
        });
        created.push(res.phase);
      }
      if (!created.length) return { error: "没有有效的阶段条目（每行至少需要阶段名）" };
      return { created: created.map((p) => ({ id: p.id, name: p.name, plannedEndDate: p.plannedEndDate, status: p.status })) };
    }
  });

  define({
    name: "pm_break_down_tasks",
    description: "建任务/批量拆分。parentCode 给父任务时拆子任务（按步骤拆）；否则建顶层任务（= 功能模块，默认 feature/fullstack），须挂到已定稿需求（requirementCode），phase/module（按名称）指定阶段与模块，dependsOn 指定必须先完成的任务。items 每行「标题 | 负责人显示名 | 工时(h) | 说明 | 依赖任务编号」，或对象数组 {title, owner, estHours, detail, dependsOn}。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        parentCode: { type: "string", description: "父任务编号（如 TASK-004）；给值时拆子任务" },
        requirementCode: { type: "string", description: "需求编号（如 REQ-001，须已定稿），顶层任务挂到该需求" },
        phase: { type: "string", description: "阶段名" },
        module: { type: "string", description: "模块名（顶层任务会继承模块依赖）" },
        kind: { type: "string", description: "任务类型，默认 feature", enum: TASK_KINDS },
        layer: { type: "string", description: "交付层，默认 fullstack；按层拆分需填 splitReason", enum: TASK_LAYERS },
        splitReason: { type: "string", description: "按前端 / 后端拆分的原因" },
        dependsOn: { type: "array", items: { type: "string" }, description: "全部顶层任务的共同依赖（任务编号）" },
        items: multiLine("每行「标题 | 负责人 | 工时(h) | 说明 | 依赖任务编号」")
      },
      required: ["items"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      let parentTaskId;
      let requirementId;
      let phaseId;
      let moduleId;
      if (args.parentCode) {
        const parent = taskByCode(bundle, args.parentCode);
        if (!parent) return { error: `未找到父任务 ${String(args.parentCode).toUpperCase()}` };
        parentTaskId = parent.id;
      }
      if (args.requirementCode) {
        const req = bundle.requirements.find((q) => q.code === String(args.requirementCode).trim().toUpperCase());
        if (!req) return { error: `未找到需求 ${String(args.requirementCode).toUpperCase()}`, requirements: bundle.requirements.map((q) => q.code) };
        if (!REQ_ACTIVE.includes(req.status)) return { error: `需求 ${req.code} 尚未定稿（${req.status}），请先让用户在工作台确认，或用 pm_update_requirement(status: confirmed)（仅 draft 可直接确认）` };
        requirementId = req.id;
      }
      if (args.phase) {
        const ph = bundle.phases.find((p) => p.name === args.phase);
        if (!ph) return { error: `未找到阶段「${args.phase}」`, phases: bundle.phases.map((p) => p.name) };
        phaseId = ph.id;
      }
      if (args.module) {
        const mo = bundle.modules.find((m) => m.name === args.module);
        if (!mo) return { error: `未找到模块「${args.module}」`, modules: bundle.modules.map((m) => m.name) };
        moduleId = mo.id;
      }
      const commonDeps = Array.isArray(args.dependsOn) ? args.dependsOn : [];
      const items = toItems(args.items)
        .map((raw) => row(raw, ["title", "owner", "estHours", "detail", "dependsOn"]))
        .map((it) => ({
          title: cleanText(it.title, 255), detail: it.detail,
          estHours: it.estHours ? Number(it.estHours) : undefined,
          assigneeUserId: userIdByName(bundle, it.owner) || undefined,
          dependsOn: [ ...commonDeps, ...(Array.isArray(it.dependsOn) ? it.dependsOn : String(it.dependsOn || "").split(/[,，\s]+/) ) ].filter(Boolean)
        }))
        .filter((it) => it.title);
      if (!items.length) return { error: "items 不能为空（每行至少需要标题）" };
      const result = await service.taskCreate({
        projectId: r.project.id, parentTaskId, requirementId, phaseId, moduleId, items,
        kind: args.kind, layer: args.layer, splitReason: args.splitReason
      });
      const fresh = await service.projectOpen({ id: r.project.id });
      return {
        created: result.tasks.map((t) => {
          const ft = fresh.tasks.find((x) => x.id === t.id);
          return { code: t.code, title: t.title, level: t.level, status: t.status, layer: t.layer, assigneeUserId: t.assigneeUserId, blockedBy: ft ? ft.blockedBy : [] };
        }),
        parent: result.parents[0] || null,
        hint: result.inheritedDeps && result.inheritedDeps.length
          ? `已继承所属模块的依赖（${result.inheritedDeps.map((id) => (fresh.tasks.find((t) => t.id === id) || {}).code).join("、")}），完成前不可领取。`
          : "下一步：pm_update_task(claim) 认领；完成后写交接，提验收前先 pm_review_start 审核。"
      };
    }
  });

  define({
    name: "pm_review_start",
    description: "发起审核并落库（REV-xxx）：type=working-tree 审核当前未提交代码（Host 侧只读 git 快照：HEAD、文件、+/-、diff 哈希）；type=sessions 按指定会话记录审核（sessionIds）。幂等：同任务同类型已有进行中的审核会直接返回。落库后再分析，最后用 pm_review_report 提交。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        taskCode: { type: "string", description: "任务编号（如 TASK-005）" },
        type: { type: "string", description: "working-tree（未提交代码）/ sessions（会话记录）", enum: REVIEW_TYPES },
        sessionIds: { type: "array", items: { type: "string" }, description: "type=sessions 时的会话 id 列表" },
        mode: { type: "string", description: "审核模式：design 侧重范围与切片完整；fix 侧重根因与回归", enum: MODES }
      },
      required: ["taskCode"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      const task = taskByCode(bundle, args.taskCode);
      if (!task) return { error: `未找到任务 ${String(args.taskCode || "").toUpperCase()}（项目 ${r.project.code}）` };
      const result = await service.reviewStart({
        projectId: r.project.id, taskId: task.id, type: args.type, sessionIds: args.sessionIds, mode: args.mode, createdBy: "agent", cwd: r.cwd || ""
      });
      return {
        review: result.review.code, status: result.review.status, type: result.review.type, task: task.code, created: result.created,
        changeSet: result.review.changeSet,
        hint: result.hint
      };
    }
  });

  define({
    name: "pm_review_report",
    description: "提交审核结论（审核记录须处于 requested/running）：verdict=pass|fail、conformance=yes|partial|no、findings（severity/category/file/line/title/detail/suggestion）、expectations（按会话审核时逐条 met/partial/unmet + 证据）、summary、specSuggestions（可被用户一键沉淀为规范）。结论自动联动：通过→任务进入待验收；不通过→任务回到进行中并把主要意见写入任务描述；按会话审核还会写回会话纪要。验收通过由用户完成。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        code: { type: "string", description: "审核编号（如 REV-002）" },
        verdict: { type: "string", description: "pass / fail", enum: ["pass", "fail"] },
        conformance: { type: "string", description: "改动是否符合描述：yes / partial / no", enum: ["yes", "partial", "no"] },
        findings: { type: "array", items: { type: "object" }, description: "五维清单的意见：severity(blocker|major|minor|info)、category(scope|conformance|spec-violation|bug|security|performance|style|docs)、file、line、title、detail、suggestion" },
        expectations: { type: "array", items: { type: "object" }, description: "会话要求逐条核对：text、source{sessionId, role, index}、status(met|partial|unmet|n/a)、evidence" },
        summary: { type: "string", description: "结论摘要（会写入任务描述与会话纪要）" },
        specSuggestions: { type: "array", items: { type: "object" }, description: "规范沉淀建议：category、title、content" }
      },
      required: ["code", "verdict"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const result = await service.reviewReport({
        code: args.code, projectId: r.project.id, verdict: args.verdict, conformance: args.conformance,
        findings: args.findings, expectations: args.expectations, summary: args.summary, specSuggestions: args.specSuggestions
      });
      return {
        review: result.review.code, status: result.review.status, verdict: result.review.verdict, conformance: result.review.conformance,
        findings: result.review.findings.length, task: result.task ? { code: result.task.code, status: result.task.status } : null,
        hints: result.hints,
        hint: result.review.status === "passed" ? "审核通过：等待用户验收（done 由用户确认）。" : "审核不通过：按意见修复后可再次 pm_review_start；若有规范沉淀建议，用户可在审核页采纳。"
      };
    }
  });

  define({
    name: "pm_get_doc",
    description: "读取项目功能文档。不给 code 时返回文档树；code 为 overview 或文档编号（DOC-001）时返回正文（Markdown）与版本号。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        code: { type: "string", description: "overview 或文档编号（DOC-001）；省略则列文档树" },
        withContent: { type: "boolean", description: "false 时只返回元数据，默认 true" }
      }
    },
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      if (!String(args.code || "").trim()) return { docs: docSummary(bundle), checklist: bundle.stage.checklist };
      const doc = docByCode(bundle, args.code);
      if (!doc) return { error: `未找到文档 ${args.code}`, docs: docSummary(bundle) };
      return {
        code: doc.code, title: doc.title, category: doc.category, status: doc.status,
        version: doc.version, updatedAt: doc.updatedAt,
        relatedModuleId: doc.relatedModuleId, relatedRequirementId: doc.relatedRequirementId,
        content: args.withContent === false ? undefined : doc.content
      };
    }
  });

  define({
    name: "pm_update_doc",
    description: "更新功能文档（自动留版本）。code 为 overview 或文档编号；content 整篇替换、append 追加到末尾（都不给则只改元数据）；可同时改 title/category/status/关联模块。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        code: { type: "string", description: "overview 或文档编号（DOC-001）" },
        content: { type: "string", description: "整篇替换的 Markdown 正文" },
        append: { type: "string", description: "追加到正文末尾的 Markdown" },
        title: { type: "string", description: "新标题" },
        category: { type: "string", description: "分类", enum: DOC_CATEGORIES },
        status: { type: "string", description: "draft / published", enum: DOC_STATUSES },
        relatedModuleName: { type: "string", description: "关联模块名" }
      }
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      const doc = docByCode(bundle, args.code);
      if (!doc) return { error: `未找到文档 ${args.code}`, docs: docSummary(bundle) };
      const patch = {};
      if (args.content !== undefined) patch.content = String(args.content);
      if (args.append !== undefined) {
        const base = patch.content !== undefined ? patch.content : String(doc.content ?? "");
        patch.content = base + (base.endsWith("\n") || !base ? "" : "\n") + String(args.append);
      }
      if (args.title !== undefined) patch.title = args.title;
      if (args.category !== undefined) patch.category = args.category;
      if (args.status !== undefined) patch.status = args.status;
      if (args.relatedModuleName !== undefined) {
        const m = bundle.modules.find((x) => x.name === args.relatedModuleName);
        if (!m) return { error: `未找到模块「${args.relatedModuleName}」`, modules: bundle.modules.map((x) => x.name) };
        patch.relatedModuleId = m.id;
      }
      const result = await service.docUpdate({ id: doc.id, patch });
      return { code: result.doc.code, title: result.doc.title, version: result.doc.version, updatedAt: result.doc.updatedAt, hint: "已保存并留版" };
    }
  });

  define({
    name: "pm_get_specs",
    description: "读取项目规范（替代本地 agent 文件，跨设备一致）。可按分类过滤；默认只返回启用的条目。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        category: { type: "string", description: "分类", enum: SPEC_CATEGORIES },
        includeDisabled: { type: "boolean", description: "true 时包含停用条目" }
      }
    },
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      const specs = bundle.specs
        .filter((s) => (args.includeDisabled || s.enabled) && (!args.category || s.category === args.category))
        .map((s) => ({ id: s.id, category: s.category, title: s.title, enabled: s.enabled, content: s.content, revisedAt: (s.revisions || []).slice(-1)[0]?.at || null }));
      return { specs, hint: specs.length ? undefined : "该项目还没有规范条目，可用 pm_update_spec 新增。" };
    }
  });

  define({
    name: "pm_update_spec",
    description: "新增或更新规范条目（按 title 匹配：已存在则更新，否则新建）。修改已有内容时必须填 reason（留版用）；source 可标 review（审核沉淀）/ retro（阶段复盘）。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        title: { type: "string", description: "条目标题（必填）" },
        category: { type: "string", description: "分类，默认 coding-style", enum: SPEC_CATEGORIES },
        content: { type: "string", description: "条目内容（Markdown）" },
        reason: { type: "string", description: "修改原因（修改已有条目必填）" },
        source: { type: "string", description: "来源：manual / review / retro", enum: SPEC_SOURCES },
        scope: { type: "string", description: "适用范围：global / module", enum: ["global", "module"] },
        enabled: { type: "boolean", description: "是否启用" }
      },
      required: ["title"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      const title = cleanText(args.title, 128);
      if (!title) return { error: "title 不能为空" };
      const existing = bundle.specs.find((s) => s.title === title);
      const result = existing
        ? await service.specUpdate({ id: existing.id, patch: { category: args.category, content: args.content, reason: args.reason, source: args.source, scope: args.scope, enabled: args.enabled } })
        : await service.specCreate({ projectId: r.project.id, title, category: args.category, content: args.content, reason: args.reason, source: args.source, scope: args.scope, enabled: args.enabled });
      return { spec: { id: result.spec.id, title: result.spec.title, category: result.spec.category, enabled: result.spec.enabled, revisions: result.spec.revisions.length }, created: !existing, hint: "已留版；执行 / 审核前会用 pm_get_specs 读取启用规范。" };
    }
  });
}

// ---- HTTP RPC（供工作台 UI 调用） ----

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) { reject(new PsError("请求内容过大", 413)); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) { resolve({}); return; }
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        resolve(value && typeof value === "object" ? value : {});
      } catch {
        reject(new PsError("请求 JSON 格式错误", 400));
      }
    });
    req.on("error", reject);
  });
}

function writeJson(res, status, payload) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  res.end(JSON.stringify(payload));
}

/** 调宿主 typertGateway（DSH 0.2.0+）：新建会话 / 派发命令 / 发消息；服务缺失或参数不合法时抛错 */
async function hostGatewayInvoke(ctx, namespace, method, args) {
  let gateway = null;
  try { gateway = typeof ctx.get === "function" ? ctx.get("typertGateway") : null; } catch { gateway = null; }
  if (!gateway || typeof gateway.invoke !== "function") {
    const error = new Error("宿主未提供 typertGateway");
    error.code = "gateway/unavailable";
    throw error;
  }
  const request = { namespace, method, args };
  try {
    const connection = typeof ctx.get === "function" ? ctx.get("connection") : null;
    const peer = connection && connection.browserPeer;
    if (peer && typeof peer === "object") request.peer = peer;
  } catch { /* 旧宿主没有 connection 服务：不带 peer */ }
  try {
    return await gateway.invoke(request);
  } catch (error) {
    // 宿主 strict codec 对多余参数回 gateway/arguments-invalid：按错误文案摘掉多余键重试一次
    if (error && error.code === "gateway/arguments-invalid" && typeof error.message === "string" && error.message.includes("unexpected")) {
      const clause = error.message.slice(error.message.indexOf("unexpected"));
      const keys = [...clause.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
      const retryArgs = { ...args };
      let removed = 0;
      for (const key of keys) {
        if (!Object.hasOwn(retryArgs, key)) continue;
        delete retryArgs[key];
        removed += 1;
      }
      if (removed) return gateway.invoke({ ...request, args: retryArgs });
    }
    throw error;
  }
}

/** 可选服务挂载：服务缺失时静默跳过（profile 未启用该能力时不影响插件其余部分） */
function mountOptional(ctx, deps, label, mount) {
  if (typeof ctx.inject !== "function") return;
  try {
    ctx.inject(deps, (scoped) => {
      try {
        scoped.effect(() => {
          const missing = deps.filter((d) => !scoped[d]);
          if (missing.length) {
            console.warn(`[dsh-project-sync] ${label} skipped: missing ${missing.join(", ")}`);
            return () => {};
          }
          return mount(scoped) || (() => {});
        }, `dsh-project-sync: ${label}`);
      } catch (error) {
        console.warn(`[dsh-project-sync] ${label} skipped:`, error instanceof Error ? error.message : error);
      }
    });
  } catch (error) {
    console.warn(`[dsh-project-sync] ${label} skipped:`, error instanceof Error ? error.message : error);
  }
}

function apply(ctx, suppliedConfig = {}) {
  const defaultFile = fileURLToPath(new URL("../project-sync-data.json", import.meta.url));
  const service = createService({
    file: suppliedConfig.file ? path.resolve(String(suppliedConfig.file)) : defaultFile,
    deviceName: suppliedConfig.deviceName,
    localWorkspaceName: suppliedConfig.localWorkspaceName,
    defaultUserId: suppliedConfig.defaultUserId
  });
  registerTools(ctx, service);
  // 可选注入会话查询服务（基础 profile 自带 session-query；缺失时仅会话枚举、cwd 定位与按会话审核降级）
  const attached = typeof ctx.get === "function" ? ctx.get("sessionQuery") : undefined;
  if (attached) service.attachSessionQuery(attached);
  ctx.inject(["sessionQuery"], (sqCtx) => {
    sqCtx.effect(() => {
      service.attachSessionQuery(sqCtx.sessionQuery);
      return () => { service.attachSessionQuery(null); };
    }, "dsh-project-sync: sessionQuery attach");
  });
  // 宿主网关（typertGateway）：工作台一键发起规划会话用；用 get 而非 inject（该服务由后装载的行提供，注入会让整行 pending）
  service.attachHostGateway((namespace, method, args) => hostGatewayInvoke(ctx, namespace, method, args));
  // 技能：4 个运行时技能，模型按描述自动加载（无需每次指定）
  mountOptional(ctx, ["skills"], "skills", (c) => {
    if (typeof c.skills.register !== "function") return () => {};
    const disposers = SKILLS.map((skill) => c.skills.register(skill));
    return () => disposers.forEach((dispose) => { try { dispose(); } catch { /* ignore */ } });
  });
  // 系统提示区：≤10 行的「知道有这套流程」，详细步骤放在技能里
  mountOptional(ctx, ["systemPrompt"], "prompt section", (c) => {
    if (typeof c.systemPrompt.section !== "function") return () => {};
    return c.systemPrompt.section({ name: "dsh-project-sync:workflow", order: 9000, text: PROMPT_SECTION_TEXT, interpolate: false });
  });
  // /pm 斜杠命令：先确定性落库（审核记录 / 确认 / 打回 / 交接），再 followup 把启动提示交给 agent
  mountOptional(ctx, ["commands", "agents"], "/pm command", (c) => {
    if (typeof c.commands.register !== "function") return () => {};
    return c.commands.register({
      name: "pm",
      description: "项目工作台：/pm context | plan | confirm | reject | execute | review | review-sessions | handoff | spec",
      input: { hint: "context | plan | confirm <REQ…> | reject <REQ> <意见> | execute [TASK] | review [TASK|REV] | review-sessions <id…> | handoff <TASK> <文本> | spec" },
      handler: (invocation) => runPmCommand(invocation, service, c.agents)
    });
  });

  const rpc = createRpc(service);
  ctx.inject(["webServer"], (httpCtx) => {
    httpCtx.effect(() => httpCtx.webServer.register({
      kind: "exact",
      path: "/api/d-project-sync/rpc",
      handler: async (req, res) => {
        if (req.method !== "POST") {
          writeJson(res, 405, { ok: false, message: "仅支持 POST" });
          return;
        }
        try {
          const body = await readJsonBody(req);
          const data = await rpc(cleanText(body.method, 60), body.args || {});
          writeJson(res, 200, { ok: true, data });
        } catch (error) {
          const status = error instanceof PsError ? error.status : 500;
          const message = error instanceof Error ? error.message : String(error);
          writeJson(res, status >= 400 && status < 600 ? status : 500, { ok: false, message });
        }
      }
    }), "dsh-project-sync: rpc route");
  });
}

export {
  PsError,
  SKILLS,
  PROMPT_SECTION_TEXT,
  apply,
  createRpc,
  createService,
  defaultStore,
  deriveStage,
  gitSnapshot,
  insertTasks,
  inject,
  loadStore,
  migrateStore,
  name,
  parseOverviewChecklist,
  recomputeAncestors,
  registerTools,
  runPmCommand,
  saveStore
};
