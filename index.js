/**
 * dsh-project-sync — 项目管理工作台（v0.8）
 *
 * - 项目 = 一篇固定的概览文档（项目简介 / 项目规则 / 文档索引）+ 自由格式的其他文档（无分类）；
 * - 文档双文本：content 是业务正文（默认阅读），可选的 implContent 是实现链路附卷（AI / 开发按需读取）；
 *   没有附卷即单文本；双文本由有没有附卷自然推导，不加分类字段；
 * - 任务：主任务可包含子任务（仅两级）。子任务不单独出现在任务列表，任务列表与其他任务同款行布局，含子任务的行内带「含子任务」标识：
 *   点击标识展开进度看板与子任务列表（顶部可按全部 / 普通任务 / 存在子任务筛选），子任务沿用主任务同款状态、结果卡与操作；主任务状态/进度由子任务实时汇总；
 * - 审核：从未提交代码或执行会话记录发起，审核会话必须新建、不能续用任务会话；
 * - 执行 / 审核结果各自留在任务页与审核页；不再保留需求、拆分方案、模块、阶段、规范实体；
 * - 触发层：pm_* 工具 + 运行时技能 + /pm 斜杠命令 + 短提示区；
 * - 云效工作台：Host 侧在 yunxiao/index.js（账号 / 令牌、缺陷、流水线、代码、规则引擎），由 apply() 末尾挂载，配置经 config.yunxiao 传入。
 *
 * 设计约定：
 * - 全部存储访问收敛在数据层（withStore），后续切 MySQL/HTTP API 只替换该层；
 * - 旧 v4 数据（requirements / proposals / modules / phases / specs）保留在 JSON 中不再读写；
 * - 任务支持「主任务 → 子任务」两级：主任务状态/进度由子任务自动汇总，子任务由 agent 经 pm_create_subtasks 创建并直接生效。
 */
import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { applyYunxiao } from "./yunxiao/index.js";
import { applyJenkins } from "./jenkins/index.js";
import { createLocalGit, GitError } from "./git/index.js";
import { withFileLock } from "./store-lock.js";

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
const SPLIT_STATUSES = ["none", "pending", "approved", "rejected"];
const REQ_STATUSES = ["draft", "rejected", "confirmed", "in_progress", "done", "dropped"];
const REQ_ACTIVE = ["confirmed", "in_progress", "done"]; // 允许拆任务的需求状态
const PHASE_STATUSES = ["planned", "in_progress", "done"];
const PROJECT_STATUSES = ["creating", "maintaining", "archived"];
const DOC_STATUSES = ["draft", "published"];
const PRIORITIES = ["P0", "P1", "P2", "P3"];
const SPEC_CATEGORIES = ["coding-style", "api-convention", "db-convention", "commit", "test", "env", "preference", "lessons", "other"];
const SPEC_SOURCES = ["manual", "review", "retro"];
const TASK_KINDS = ["feature", "fix", "chore"];
const TASK_LAYERS = ["fullstack", "frontend", "backend", "infra", "docs"];
const MODES = ["design", "fix"];
const REVIEW_TYPES = ["working-tree", "sessions", "commit-range"];
const MANUAL_REVIEW_TYPE = "manual"; // 人工审核：不建会话、不读取变更集，由人在工作台查看结果后给出结论
const REVIEW_STATUSES = ["requested", "running", "passed", "failed", "changes_requested", "closed", "stale"];
const SEVERITIES = ["blocker", "major", "minor", "info"];
const FINDING_CATEGORIES = ["scope", "conformance", "spec-violation", "bug", "security", "performance", "style", "docs"];
const REVIEW_TIMEOUT_MS = 30 * 60 * 1000;
const ACTIVITY_LIMIT = 2000;
// 会话流程说明文件（插件内，不在工作区）：输入框只预填引用该文件 + 模式 id 的短提示词
const PLAYBOOKS_DIR = fileURLToPath(new URL("./playbooks/", import.meta.url));
// 会话动作：由工作台 / 输入框动作元素写入会话记录；startMode=auto 直接注入并启动，wait 等用户首条消息
const ACTION_KINDS = ["execute", "review", "review-sessions", "doc", "docs-init", "task", "custom"];
const ACTION_LABELS = {
  execute: "执行任务", review: "审核", "review-sessions": "按会话记录审核",
  doc: "文档撰写", "docs-init": "初始化文档", task: "任务沟通", custom: "通用会话"
};
const ACTION_DEFAULT_START = {
  execute: "auto", review: "auto", "review-sessions": "auto", "docs-init": "auto",
  task: "wait", doc: "wait", custom: "wait"
};
// 会话记录存在但没有动作（普通会话）时用该状态标记；直接创建的会话没有动作记录，同样视为“非指定”。
const NO_ACTION_STATE = "none";
const hasSessionAction = (record) => Boolean(record) && record.state !== NO_ACTION_STATE && record.kind !== "none";
function normalizeStartMode(value, kind) {
  return value === "auto" || value === "wait" ? value : (ACTION_DEFAULT_START[kind] || "wait");
}
function actionLabel(kind, taskCode) {
  if (kind === "review" && !taskCode) return "审核改动";
  return ACTION_LABELS[kind] || "会话";
}

function nowIso() { return new Date().toISOString(); }
// 结果卡上的回答按 handoff.at 绑定；同一任务连续写两条结果也保证时间戳严格递增
function nextHandoffAt(task) {
  const list = Array.isArray(task.handoffs) ? task.handoffs : [];
  const last = list.length ? Date.parse(list[list.length - 1].at) : NaN;
  const now = Date.now();
  return new Date(Number.isFinite(last) && last >= now ? last + 1 : now).toISOString();
}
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

// ---- 任务结果卡（agent 在最新 handoff 里写的轻量文本格式；解析失败时回退为纯文本） ----
// 约定格式（无内容的段省略）：
//   状态：完成 | 待处理 | 阻塞
//   结论：一句话
//   要点：
//   - ...
//   待选择：
//   - 问题？选项：A. xx | B. xx
//   待选择（可多选）：
//   - 问题？选项：A. xx | B. xx | C. xx
//   待提供：
//   - 需要的资料（用途 / 格式）
const RESULT_LABEL_ALIASES = {
  summary: ["结论", "结果", "摘要", "总结", "完成情况", "conclusion", "summary", "result"],
  points: ["要点", "关键点", "关键要点", "重点", "主要结果", "交付", "交付物", "points", "highlights", "keypoints"],
  choices: ["待选择", "需要你选择", "需要选择", "需你选择", "请你选择", "选项", "choices", "questions"],
  requests: ["待提供", "需要你提供", "需要提供", "需你提供", "请你提供", "待补充", "需要补充", "需要你补充", "需要补充的数据", "requests", "needs"]
};
function resultLabelKey(label) {
  // 允许标签带属性括注，如「待选择（可多选）」「待选择（单选）」
  const key = String(label ?? "").replace(/[（(][^）)]*[）)]/g, "").replace(/[*_`#\s:：]/g, "").toLowerCase();
  if (!key) return null;
  for (const [name, aliases] of Object.entries(RESULT_LABEL_ALIASES)) {
    if (aliases.includes(key)) return name;
  }
  return null;
}
function resultChoiceMultiple(text) { return /可多选|多选|多项选择|multiple[\s-]?(?:select|choice)?/i.test(String(text ?? "")); }
function resultCleanChoiceQuestion(value) {
  return resultPlain(value)
    .replace(/[（(\[]\s*(?:可多选|多选|多项选择|单选|single(?:\s*choice)?|multiple(?:\s*(?:select|choice))?)\s*[）)\]]/gi, "")
    .replace(/[?？:：]+$/, "")
    .trim();
}
function resultPlain(value) { return String(value ?? "").replace(/\*\*|__|`/g, "").trim(); }
function resultStripBullet(line) { return String(line ?? "").replace(/^\s*(?:[-*•·]|\d+[.)、])\s+/, "").trim(); }
function resultStatusOf(value) {
  const text = resultPlain(value);
  if (!text) return null;
  if (/阻塞|受阻|blocked|stuck/i.test(text)) return "blocked";
  if (/(?:未|没)(?:完成|做完)|incomplete|not\s*done/i.test(text)) return "needs_input";
  // 「完成（待审核 / 待验收）」仍是完成；明确等用户选择 / 补充 / 确认才算待处理
  if (/待处理|待选择|待提供|待补充|待你|待回复|待确认|需要你|需你|需要选择|需要提供|pending|needs?[_\s-]?input/i.test(text)) return "needs_input";
  if (/完成|done|complete/i.test(text)) return "done";
  if (/待|需|选择|提供|补充|确认/i.test(text)) return "needs_input";
  return null;
}
function parseResultContent(content) {
  const result = {
    formatted: false,
    state: null,
    summary: "",
    points: [],
    choices: [],
    requests: []
  };
  const summaryParts = [];
  const loose = [];
  let section = null;
  let choiceMultiple = false;
  const skipItem = (text) => /^(?:无|暂无|没有|none|n\/a|-)$/i.test(text);
  const addPoint = (line) => {
    const text = resultPlain(resultStripBullet(line));
    if (!text || skipItem(text) || result.points.length >= 10) return;
    result.points.push(text.slice(0, 500));
  };
  const addRequest = (line) => {
    const text = resultPlain(resultStripBullet(line));
    if (!text || skipItem(text) || result.requests.length >= 8) return;
    result.requests.push({ key: `r${result.requests.length + 1}`, label: text.slice(0, 500) });
  };
  const addChoice = (line, inheritedMultiple = false) => {
    const text = resultPlain(resultStripBullet(line));
    if (!text || skipItem(text) || result.choices.length >= 8) return;
    let question = text;
    let optionsText = "";
    const optionMark = /\s*[（(]?\s*(?:选项|可选|options?)\s*[:：]\s*/i.exec(text);
    if (optionMark) {
      question = text.slice(0, optionMark.index).trim();
      optionsText = text.slice(optionMark.index + optionMark[0].length).trim();
    } else if (/[|｜]/.test(text)) {
      const parts = text.split(/[|｜]/);
      question = String(parts.shift() || "").trim();
      optionsText = parts.join(" | ");
    } else {
      addRequest(text); // 没有选项的问题按自由补充处理
      return;
    }
    const options = optionsText
      .replace(/^[（(]\s*/, "").replace(/[）)]\s*$/, "")
      .split(/[|｜]/)
      .map((item) => resultPlain(item).replace(/^[（(]\s*/, "").replace(/[）)]\s*$/, "").trim())
      .filter((item) => item && !skipItem(item));
    if (!options.length) { addRequest(text); return; }
    const multiple = Boolean(inheritedMultiple || resultChoiceMultiple(question) || resultChoiceMultiple(text));
    result.choices.push({
      key: `c${result.choices.length + 1}`,
      question: resultCleanChoiceQuestion(question) || "请选择",
      ...(multiple ? { multiple: true } : {}),
      options: options.slice(0, 8).map((item) => item.slice(0, 300))
    });
  };
  const lines = String(content ?? "").replace(/\r\n?/g, "\n").split("\n");
  for (const sourceLine of lines) {
    const line = sourceLine.trim();
    if (!line || /^```/.test(line)) continue;
    const bulleted = /^(?:[-*•·]|\d+[.)、])\s+/.test(line);
    // 状态行可以出现在任何位置
    let match = /^(?:\*\*|__)?\s*(?:状态|status)\s*(?:\*\*|__)?\s*[:：]\s*(.*)$/i.exec(line);
    if (match) {
      result.formatted = true;
      const state = resultStatusOf(match[1]);
      if (state) result.state = state;
      continue;
    }
    // Markdown 标题
    match = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (match) {
      const key = resultLabelKey(match[1]);
      if (key) {
        result.formatted = true;
        section = key;
        choiceMultiple = key === "choices" && resultChoiceMultiple(match[1]);
      } else {
        section = null;
        choiceMultiple = false;
      }
      continue;
    }
    // 整行是标签（**待选择** / 待选择 / 待选择：）
    match = bulleted ? null : /^(?:\*\*|__)?\s*([^:：*`]{1,24}?)\s*(?:\*\*|__)?\s*[:：]?\s*$/.exec(line);
    if (match) {
      const key = resultLabelKey(match[1]);
      if (key) {
        result.formatted = true;
        section = key;
        choiceMultiple = key === "choices" && resultChoiceMultiple(match[1]);
        continue;
      }
    }
    // 标签 + 行内内容（结论：xxx / 要点：xxx / 待选择：- xxx）
    match = bulleted ? null : /^(?:\*\*|__)?\s*([^:：*`]{1,24}?)\s*(?:\*\*|__)?\s*[:：]\s*(.*)$/.exec(line);
    if (match) {
      const key = resultLabelKey(match[1]);
      if (key) {
        result.formatted = true;
        const rest = match[2] || "";
        section = key;
        choiceMultiple = key === "choices" && resultChoiceMultiple(match[1]);
        if (key === "summary") { if (rest.trim()) summaryParts.push(resultPlain(rest)); }
        else if (key === "points") { if (rest.trim()) addPoint(rest); }
        else if (key === "choices") { if (rest.trim()) addChoice(rest, choiceMultiple); }
        else if (key === "requests") { if (rest.trim()) addRequest(rest); }
        continue;
      }
    }
    if (section === "summary") {
      const text = resultPlain(resultStripBullet(line));
      if (text) summaryParts.push(text);
    } else if (section === "points") {
      addPoint(line);
    } else if (section === "choices") {
      addChoice(line, choiceMultiple);
    } else if (section === "requests") {
      addRequest(line);
    } else {
      loose.push(resultPlain(line));
    }
  }
  if (result.choices.length || result.requests.length) result.state = "needs_input";
  if (result.formatted && !summaryParts.length && !result.points.length && !result.choices.length && !result.requests.length && loose.length) {
    summaryParts.push(loose.join(" "));
  }
  result.summary = summaryParts.join(" ").replace(/\s{2,}/g, " ").trim().slice(0, 1200);
  return result;
}

// ---- 本地 JSON 存储层（后续换 MySQL 时仅替换本节） ----

function defaultStore() {
  return {
    version: 1,
    schemaVersion: 8,
    seq: 1,
    users: [{ id: 1, username: "admin", displayName: "管理员", role: "admin" }],
    workspaces: [],
    bindings: [],
    projects: [],
    docs: [],
    docRevisions: [],
    tasks: [],
    projectSessions: [],
    reviews: [],
    activity: [],
    counters: {},
    // v4 遗留集合：保留旧数据不再读写
    requirements: [],
    modules: [],
    phases: [],
    specs: [],
    proposals: []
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
 * 「项目总览」模板（建项目自动生成；旧数据迁移回填）：保持简短，只写项目简介、整体规则与
 * 文档索引；具体内容放到其他文档（格式随项目自由决定），不在总览里堆细节。
 */
function overviewTemplate(project) {
  return [
    "# " + project.name,
    "",
    "## 项目简介",
    "（一两句话说明项目是什么、当前目标）",
    "",
    "## 项目规则",
    "- （所有任务共同遵守的规则；细节写进对应文档）",
    "",
    "## 文档索引",
    "- （文档名称 + 用途 / 读者（人 / AI）+ 形态（双文本：业务正文 + 实现链路 / 单文本）；具体内容看各自文档，本总览保持简短）"
  ].join("\n");
}
function makeOverviewDoc(store, project) {
  return {
    id: nextId(store), projectId: project.id, parentId: null,
    code: nextCode(store, project.id, "DOC"),
    title: "项目总览", isOverview: true,
    content: overviewTemplate(project), implContent: "",
    relatedModuleId: null, relatedRequirementId: null,
    deletedAt: null,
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
 * v5 → v6：文档去掉分类，项目固定的概览文档改用 isOverview 标记。
 * v6 → v7：拆分审批改为子任务模式：清掉拆分字段，把历史多层任务压平为「主任务 → 子任务」两级，并按子任务重算主任务汇总。
 * v7 → v8：文档支持双文本：主正文 content（业务正文）+ 可选附卷 implContent（实现链路）；缺省为空串即单文本。
 */
const isOverviewDoc = (d) => d.isOverview === true || d.category === "overview";
const isDeletedDoc = (d) => Boolean(d && d.deletedAt);
function migrateStore(store) {
  const legacyWorkspaces = Array.isArray(store.workspaces) && store.workspaces.length > 0;
  const legacyBindings = (store.bindings || []).some((b) =>
    (!b.projectId && b.workspaceId) || (!b.dshWorkspaceName && b.localWorkspaceName)
  );
  const missingOverview = (store.projects || []).some((p) =>
    !(store.docs || []).some((d) => d.projectId === p.id && isOverviewDoc(d))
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
      if (!(store.docs || []).some((d) => d.projectId === p.id && isOverviewDoc(d))) {
        store.docs.push(makeOverviewDoc(store, p));
      }
    }
    store.schemaVersion = 3;
  }
  if ((store.schemaVersion || 1) < 4) {
    migrateV4(store);
    store.schemaVersion = 4;
  }
  if ((store.schemaVersion || 1) < 5) {
    migrateV5(store);
    store.schemaVersion = 5;
  }
  if ((store.schemaVersion || 1) < 6) {
    migrateV6(store);
    store.schemaVersion = 6;
  }
  if ((store.schemaVersion || 1) < 7) {
    migrateV7(store);
    store.schemaVersion = 7;
  }
  if ((store.schemaVersion || 1) < 8) {
    migrateV8(store);
    store.schemaVersion = 8;
  }
  return store;
}

/** v7 → v8：文档与历史版本补齐 implContent（实现链路附卷）字段；旧文档保持单文本（空串） */
function migrateV8(store) {
  store.docs = Array.isArray(store.docs) ? store.docs : [];
  store.docRevisions = Array.isArray(store.docRevisions) ? store.docRevisions : [];
  for (const d of store.docs) {
    if (typeof d.implContent !== "string") d.implContent = "";
  }
  for (const r of store.docRevisions) {
    if (typeof r.implContent !== "string") r.implContent = "";
  }
  return store;
}

/** v4 → v5：任务补齐拆分审批与执行会话字段；模块 / 需求 / 阶段 / 规范 / 拆分方案不再读写（数据保留） */
function migrateV5(store) {
  for (const t of store.tasks || []) {
    if (!SPLIT_STATUSES.includes(t.splitStatus)) t.splitStatus = "none";
    if (t.splitNote === undefined) t.splitNote = "";
    if (t.splitRejectNote === undefined) t.splitRejectNote = null;
    if (t.splitUpdatedAt === undefined) t.splitUpdatedAt = null;
    if (t.splitPending === undefined) t.splitPending = false;
    if (!PRIORITIES.includes(t.priority)) t.priority = "P2";
    if (!Array.isArray(t.sessionIds)) t.sessionIds = [];
  }
  return store;
}

/** v5 → v6：文档去掉分类；项目固定的概览文档改用 isOverview 标记（每项目确保一篇，其余为 false） */
function migrateV6(store) {
  store.docs = Array.isArray(store.docs) ? store.docs : [];
  const seen = new Set();
  for (const d of store.docs) {
    d.isOverview = isOverviewDoc(d) && !seen.has(d.projectId);
    if (d.isOverview) seen.add(d.projectId);
    delete d.category;
  }
  for (const p of store.projects || []) {
    if (!store.docs.some((d) => d.projectId === p.id && d.isOverview)) {
      store.docs.push(makeOverviewDoc(store, p));
    }
  }
  return store;
}

/** v6 → v7：拆分审批改为子任务模式（清掉拆分字段，历史多层任务压平为主任务 + 直接子任务，并重算主任务汇总） */
function migrateV7(store) {
  store.tasks = Array.isArray(store.tasks) ? store.tasks : [];
  for (const t of store.tasks) {
    delete t.splitStatus;
    delete t.splitNote;
    delete t.splitRejectNote;
    delete t.splitUpdatedAt;
    delete t.splitPending;
    delete t.splitReason;
    delete t.autoProgress;
  }
  const byId = new Map(store.tasks.map((t) => [t.id, t]));
  const originalParent = new Map(store.tasks.map((t) => [t.id, t.parentTaskId]));
  const rootIdOf = (task) => {
    let cursor = task.id;
    const seen = new Set([cursor]);
    while (true) {
      const parentId = originalParent.get(cursor);
      if (!parentId || !byId.has(parentId)) return cursor;
      if (seen.has(parentId)) return task.id; // 脏环数据：自己作为主任务兜底
      seen.add(parentId);
      cursor = parentId;
    }
  };
  for (const t of store.tasks) {
    const parentId = originalParent.get(t.id);
    if (!parentId || !byId.has(parentId)) {
      t.parentTaskId = null;
      t.level = 1;
      continue;
    }
    const rootId = rootIdOf(t);
    if (rootId && rootId !== t.id) {
      t.parentTaskId = rootId;
      t.level = 2;
    } else {
      t.parentTaskId = null;
      t.level = 1;
    }
  }
  for (const root of store.tasks.filter((t) => !t.parentTaskId)) {
    const kids = childTasks(store, root.id);
    if (kids.length) applySubtaskRollup(store, root, kids, { silent: true, userId: 1 });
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
    if (!Array.isArray(s.expectations)) s.expectations = [];
    if (!Array.isArray(s.reviewRefs)) s.reviewRefs = [];
  }
  return store;
}

async function saveStore(file, store) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const serialized = JSON.stringify(store, null, 2) + "\n";
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  await fs.writeFile(tmp, serialized, "utf8");
  await fs.rename(tmp, file);
}

// 同一数据文件的读改写必须串行：否则并发的写请求各自基于旧快照写回，会互相覆盖（丢更新）。
// 队列按文件路径分桶；mutator 抛错只让本次请求失败，不阻塞后面的请求。
const storeWriteQueues = new Map();

function withStore(file, mutator) {
  const key = path.resolve(file);
  const previous = storeWriteQueues.get(key) || Promise.resolve();
  const operation = previous.catch(() => {}).then(() => withFileLock(key, async () => {
    const store = await loadStore(file);
    const result = await mutator(store);
    await saveStore(file, store);
    return result;
  }, { timeoutMs: 15000, staleMs: 30000 }));
  const tail = operation.catch(() => {});
  storeWriteQueues.set(key, tail);
  tail.then(() => { if (storeWriteQueues.get(key) === tail) storeWriteQueues.delete(key); });
  return operation;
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
    title: doc.title, content: doc.content, implContent: doc.implContent ?? "", at: nowIso()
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
function findActiveDoc(store, id) {
  const doc = findOr404(store.docs, id, "文档");
  if (isDeletedDoc(doc)) fail(`文档 ${doc.code}「${doc.title}」在垃圾箱中，请先恢复`, 409);
  return doc;
}
/** 收集文档及其全部后代 id（含已移入垃圾箱的后代；带环保护） */
function collectDocIds(store, rootId) {
  const ids = [];
  const seen = new Set();
  const walk = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    ids.push(id);
    for (const child of store.docs) {
      if (child.parentId === id) walk(child.id);
    }
  };
  walk(Number(rootId));
  return ids;
}

function userLabel(store, userId) {
  const user = store.users.find((row) => row.id === Number(userId));
  return user ? (user.displayName || user.username) : `用户${userId}`;
}

// ---- 子任务汇总（纯逻辑，主任务进度/状态由子任务实时 rollup） ----

function childTasks(store, taskId) {
  return store.tasks.filter((t) => t.parentTaskId === taskId && t.status !== "cancelled");
}

/** 子任务汇总口径：平均推进 = 各子任务 progress 的简单平均（已完成按 100 计）；状态派生规则与前端一致。 */
function summarizeSubtasks(children) {
  const active = (children || []).filter((c) => c && c.status !== "cancelled");
  const counts = { todo: 0, doing: 0, review: 0, done: 0, cancelled: 0 };
  let progressSum = 0;
  for (const c of active) {
    if (counts[c.status] !== undefined) counts[c.status] += 1;
    progressSum += c.status === "done" ? 100 : Math.min(100, Math.max(0, Math.round(Number(c.progress) || 0)));
  }
  const total = active.length;
  const progress = total ? Math.round(progressSum / total) : 0;
  let status = "todo";
  if (total) {
    if (counts.done === total) status = "done";
    else if (counts.review === total) status = "review";
    else if (counts.todo === total) status = "todo";
    else status = "doing";
  }
  return {
    total, progress, status, counts,
    done: counts.done, doing: counts.doing, review: counts.review, todo: counts.todo
  };
}

/** 把子任务汇总写回主任务；返回本次汇总结果。completed 仍由人工在子任务上确认，主任务随全部子任务完成自动完成。 */
function applySubtaskRollup(store, parent, children, options = {}) {
  const sum = summarizeSubtasks(children);
  if (!sum.total) return sum;
  const beforeStatus = parent.status;
  const beforeProgress = parent.progress;
  parent.progress = sum.progress;
  const startedAt = children.map((c) => c.startedAt).filter(Boolean).sort()[0];
  if (startedAt) parent.startedAt = startedAt;
  if (sum.status === "done") {
    if (parent.status !== "done" || !parent.doneAt) {
      parent.doneAt = children.map((c) => c.doneAt).filter(Boolean).sort().pop() || nowIso();
    }
  } else {
    parent.doneAt = null;
  }
  parent.status = sum.status;
  const changed = beforeStatus !== parent.status || beforeProgress !== parent.progress;
  if (changed && !options.silent) {
    parent.updatedAt = nowIso();
    parent.version = (parent.version || 1) + 1;
    if (beforeStatus !== parent.status) {
      logActivity(store, {
        projectId: parent.projectId, userId: options.userId ?? 1,
        entity: "task", entityId: parent.id, action: "status_change",
        summary: `主任务 ${parent.code}「${parent.title}」随子任务汇总：状态 → ${parent.status}`
      });
    }
  }
  return sum;
}

function recomputeParent(store, parentId, userId) {
  const parent = taskById(store, parentId);
  if (!parent) return null;
  const children = childTasks(store, parent.id);
  if (!children.length) return null;
  applySubtaskRollup(store, parent, children, { userId });
  return {
    id: parent.id, code: parent.code, title: parent.title,
    status: parent.status, progress: parent.progress,
    subtaskSummary: summarizeSubtasks(children)
  };
}

function recomputeAncestors(store, taskId, userId) {
  const byId = new Map(store.tasks.map((t) => [t.id, t]));
  const chain = [];
  let cursor = byId.get(Number(taskId));
  while (cursor && cursor.parentTaskId) {
    const parent = byId.get(cursor.parentTaskId);
    if (!parent) break;
    const rolled = recomputeParent(store, parent.id, userId);
    if (rolled) chain.push(rolled);
    cursor = parent;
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
    .map((code) => store.docs.find((d) => d.projectId === req.projectId && d.code === code && !isDeletedDoc(d)))
    .filter(Boolean);
  if (!docs.length) {
    const overview = store.docs.find((d) => d.projectId === req.projectId && d.isOverview && !isDeletedDoc(d));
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
  const overview = store.docs.find((d) => d.projectId === projectId && d.isOverview && !isDeletedDoc(d));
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

// 主流程 3 步：① 概览与文档 → ② 任务执行 → ③ 审核验收
function deriveStage(docs, tasks, reviews = []) {
  const overview = docs.find((d) => d.isOverview) || null;
  const overviewReady = Boolean(overview)
    && (overview.status === "published" || !/（一两句话说明项目是什么/.test(overview.content || ""));
  const smallDocs = docs.filter((d) => !d.isOverview).length;
  const activeTop = tasks.filter((t) => !t.parentTaskId && t.status !== "cancelled");
  const topDone = activeTop.filter((t) => t.status === "done").length;
  const allTopDone = activeTop.length > 0 && topDone === activeTop.length;
  const openReviews = (reviews || []).filter((r) => !["closed", "stale"].includes(r.status) && !r.stale && !isReviewExpired(r)).length;
  const closedReviews = (reviews || []).filter((r) => r.status === "closed").length;
  const defs = {
    docs: { key: "docs", label: "概览文档", tab: "docs", done: overviewReady, count: docs.length, hint: "用文档会话与 agent 沟通，写入简短的概览（规则 + 文档索引）与其他文档" },
    tasks: { key: "tasks", label: "任务执行", tab: "tasks", done: allTopDone, count: activeTop.length ? `${topDone}/${activeTop.length}` : 0, hint: "新建任务并执行；大任务可由 agent 在会话中创建子任务，点击任务行内「含子任务」标识展开进度看板与子任务列表并直接推进" },
    reviews: { key: "reviews", label: "审核验收", tab: "reviews", done: openReviews === 0 && (closedReviews > 0 || allTopDone), count: openReviews || closedReviews, alert: openReviews > 0, hint: openReviews ? `有 ${openReviews} 个未关闭审核待分析或裁决` : "任务结束后在任务页点「审核」，审核会话独立新建" }
  };
  const steps = [defs.docs, defs.tasks, defs.reviews];
  const current = (steps.find((s) => !s.done) || {}).key || null;
  const next = current ? steps.find((s) => s.key === current) : null;
  return {
    steps,
    current,
    nextStep: next
      ? `下一步「${next.label}」：${next.hint}`
      : (steps.length ? "主流程 3 步已就绪，可继续迭代或推进收尾" : null),
    overviewReady,
    smallDocs
  };
}

// ---- 批量建任务（主任务 / 子任务共用的底层写入；子任务直接生效，不设审批门） ----
// parent 为空 → 主任务；否则为 parent 的子任务（仅两级：子任务下不能再建子任务）。
function insertTasks(store, parent, items, preset, userId) {
  const created = [];
  const projectId = parent ? parent.projectId : Number(preset.projectId);
  const pickVal = (...vals) => {
    for (const v of vals) { if (v !== undefined && v !== null && v !== "") return v; }
    return null;
  };
  for (const item of items) {
    const title = cleanText(item && item.title, 255);
    if (!title) continue;
    const task = {
      id: nextId(store), projectId,
      code: nextCode(store, projectId, "TASK"),
      title,
      detail: String((item && item.detail) ?? ""),
      kind: pickVal(item && item.kind, parent && parent.kind, preset.kind, "feature"),
      priority: pickVal(item && item.priority, preset.priority, "P2"),
      parentTaskId: parent ? parent.id : null,
      level: parent ? 2 : 1,
      assigneeUserId: pickVal(item && item.assigneeUserId, parent && parent.assigneeUserId, preset.assigneeUserId),
      dependsOn: Array.isArray(item && item.dependsOn) ? item.dependsOn.map(Number) : [],
      status: "todo", progress: 0,
      estHours: item && item.estHours ? Number(item.estHours) : null,
      sessionIds: [],
      startedAt: null, doneAt: null,
      handoffs: [], responses: [], reviewBlocks: [], lastReviewId: null,
      createdAt: nowIso(), updatedAt: nowIso(), version: 1
    };
    store.tasks.push(task);
    created.push(task);
    logActivity(store, {
      projectId: task.projectId, userId,
      entity: "task", entityId: task.id, action: "create",
      summary: `${parent ? "新建子任务" : "新建任务"} ${task.code}「${task.title}」${parent ? `（主任务 ${parent.code}）` : ""}`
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

// 进行中的审核：requested / running 且在 30 分钟有效期内。
// 过期状态由读取时按 startedAt 推导（r.stale），不改写历史记录；重新发起时再落库为 stale。
function isReviewExpired(review, now = Date.now()) {
  if (!review || !["requested", "running"].includes(review.status)) return false;
  if (review.type === MANUAL_REVIEW_TYPE) return false; // 人工审核由人决定时长，不参与 30 分钟超时
  const started = new Date(review.startedAt || "").getTime();
  return Number.isFinite(started) && now - started > REVIEW_TIMEOUT_MS;
}

function isReviewActive(review, now = Date.now()) {
  return Boolean(review) && ["requested", "running"].includes(review.status) && !isReviewExpired(review, now);
}

// 已为该审核新建的审核会话（新数据记在 reviewSessionIds；旧数据兼容从项目会话的 refs 推导）
function linkedReviewSessionIds(review, projectSessions = []) {
  const ids = Array.isArray(review && review.reviewSessionIds) ? review.reviewSessionIds.filter(Boolean) : [];
  if (ids.length) return [...new Set(ids)];
  return (projectSessions || [])
    .filter((s) => s && /^审核会话/.test(String(s.title || "")) && Array.isArray(s.refs) && s.refs.includes(review && review.code))
    .map((s) => s.sessionId)
    .filter(Boolean);
}

// ---- 服务 ----

function createService(options) {
  const file = options.file;
  let sessionQuery = null; // 可选注入的会话查询服务（dsh-session-query）
  let hostInvoke = null; // 可选注入的宿主网关调用（typertGateway：新建会话 / 派发命令 / 发消息）
  let answerDispatcher = null; // 可选注入：把结果卡回答作为插件触发消息发回原执行会话（不显示成用户气泡）
  const settings = {
    deviceName: cleanText(options.deviceName, 60) || "本机",
    localWorkspaceName: cleanText(options.localWorkspaceName, 120),
    defaultUserId: clampInt(options.defaultUserId, 1, 1, Number.MAX_SAFE_INTEGER)
  };
  const localGit = createLocalGit();
  // 本地仓库只认项目在本机绑定的工作区路径，不接受客户端传入任意目录
  const resolveGitWorkspace = async (projectId) => {
    const id = Number(projectId);
    if (!Number.isInteger(id) || id <= 0) fail("缺少项目 ID", 422);
    return readStore(file, (store) => {
      findOr404(store.projects, id, "项目");
      const binding = store.bindings.find((b) => b.projectId === id && b.deviceName === settings.deviceName && b.localPath)
        || store.bindings.find((b) => b.projectId === id && b.localPath);
      if (!binding) fail("当前项目尚未在本机绑定工作区，无法查看本地仓库", 409);
      return binding.localPath;
    });
  };
  const withLocalGit = async (task) => {
    try { return await task(); } catch (error) {
      if (error instanceof GitError) throw new PsError(error.message, error.status || 400);
      throw error;
    }
  };

  const attachSessionQuery = (sq) => { sessionQuery = sq || null; };
  const attachHostGateway = (fn) => { hostInvoke = typeof fn === "function" ? fn : null; };
  const attachAnswerDispatcher = (fn) => { answerDispatcher = typeof fn === "function" ? fn : null; };
  let actionWaker = null; // 可选注入：直接执行 / 直接继续时以插件来源通知唤醒会话
  const attachActionWaker = (fn) => { actionWaker = typeof fn === "function" ? fn : null; };

  // ---- 会话动作：动作索引（系统提示按 session 同步查询）+ 提示文本 ----
  // 数据文件读取是异步的，而系统提示组装需要同步文本；用短 TTL 的同步索引，动作写入后立即失效重建。
  const actionIndex = { at: 0, entries: new Map() };
  const ACTIVE_STATE = "active";
  const actionIndexInvalidate = () => { actionIndex.at = 0; };
  const actionIndexLoad = () => {
    if (Date.now() - actionIndex.at < 500) return actionIndex.entries;
    const entries = new Map();
    try {
      const raw = readFileSync(file, "utf8");
      const store = JSON.parse(raw);
      for (const s of store.projectSessions || []) {
        if (!s || !s.sessionId) continue;
        if (!hasSessionAction(s)) continue;
        const project = (store.projects || []).find((p) => p.id === s.projectId) || null;
        const docs = (s.docCodes || [])
          .map((code) => (store.docs || []).find((d) => d.projectId === s.projectId && !isDeletedDoc(d) && (d.code === code || (code === "OVERVIEW" && d.isOverview))) || null)
          .filter(Boolean)
          .map((d) => ({ code: d.code, title: d.title }));
        entries.set(s.sessionId, { record: s, project, docs });
      }
    } catch { /* 数据文件暂不可读：当作没有动作 */ }
    actionIndex.at = Date.now();
    actionIndex.entries = entries;
    return entries;
  };
  const actionForSession = (sessionId) => {
    const id = cleanText(sessionId, 120);
    if (!id) return null;
    return actionIndexLoad().get(id) || null;
  };
  const actionTargetsText = (record, docs) => {
    const parts = [];
    if (record.taskCode) parts.push(`${record.taskCode}`);
    if (record.reviewCode) parts.push(`${record.reviewCode}`);
    if (record.kind === "doc" && Array.isArray(docs) && docs.length) {
      parts.push(docs.map((d) => `${d.code}「${d.title}」`).join("、"));
    }
    if (record.kind === "review-sessions" && Array.isArray(record.inputSessionIds) && record.inputSessionIds.length) {
      parts.push(`会话 ${record.inputSessionIds.join("、")}`);
    }
    return parts.join(" · ");
  };
  // 系统提示注入：按 session 返回该会话动作的流程文件与目标；未配置动作的会话返回空串。
  const actionPromptText = (sessionId) => {
    const entry = actionForSession(sessionId);
    if (!entry || !entry.record || !entry.project) return "";
    const rec = entry.record;
    const kind = ACTION_KINDS.includes(rec.kind) ? rec.kind : "custom";
    const label = actionLabel(kind, rec.taskCode || "");
    const targets = actionTargetsText(rec, entry.docs);
    const playbookName = kind === "review" && !rec.taskCode ? "review-workspace" : kind;
    const playbookFile = path.join(PLAYBOOKS_DIR, `${playbookName}.md`);
    const lines = [
      "【项目工作台会话动作（插件直接注入，配置已锁定）】",
      `类型：${label}；项目：${entry.project.code}「${entry.project.name}」${targets ? `；目标：${targets}` : ""}`,
      `流程文件：${playbookFile}`,
      "开始工作前先读取该流程文件并严格按其步骤执行；用户消息是补充要求或开始信号，不改变动作类型与目标（除非用户明确要求改做别的，改做别的应在工作台新建动作）。"
    ];
    if (rec.state !== ACTIVE_STATE) lines.push("本会话处于“等用户输入”模式：用户在本会话的第一条消息即开始信号。");
    if (kind === "review" || kind === "review-sessions") {
      lines.push("审核记录由插件在会话开始时自动落库 / 关联并置为审核中；先用 pm_get_context 读取当前审核记录（无需再用 pm_review_start 新建；若插件未能落库，可调用 pm_review_start 兜底）。");
    }
    if (kind === "execute") {
      lines.push("任务认领 / 置进行中由插件在开始时自动尝试；若 pm_get_context 显示任务仍为待开始、被阻塞或包含子任务，再按流程中的兜底规则处理。");
    }
    return lines.join("\n");
  };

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

  // ---- 会话动作：反查项目 / 校验动作 / 激活 / 唤醒 ----
  const locateProjectForComposer = async (args = {}) => {
    const cwdText = cleanText(args.cwd, 512);
    let wsTitle = cleanText(args.workspaceName, 120);
    if (!wsTitle && cwdText) {
      const ws = await matchWorkspaceByPath(cwdText).catch(() => null);
      wsTitle = ws ? ws.title : "";
    }
    if (!wsTitle && !cwdText) return { located: false, reason: "no-workspace" };
    return readStore(file, (store) => {
      const deviceBindings = (store.bindings || []).filter((b) => b.deviceName === settings.deviceName);
      let binding = wsTitle ? deviceBindings.find((b) => b.dshWorkspaceName === wsTitle) || null : null;
      // 工作区注册表可能不含 path（只有标题）：只认工作台绑定里保存的 localPath，按最长前缀匹配当前目录
      if (!binding && cwdText) {
        const target = normPath(cwdText);
        let best = null;
        for (const b of deviceBindings) {
          const base = normPath(b.localPath || "");
          if (!base) continue;
          if (target === base || target.startsWith(base + "\\")) {
            if (!best || base.length > normPath(best.localPath || "").length) best = b;
          }
        }
        binding = best;
      }
      const project = binding ? (store.projects || []).find((p) => p.id === binding.projectId) || null : null;
      if (!binding || !project) return { located: false, reason: binding ? "no-project" : "unbound", workspace: wsTitle || null };
      return { located: true, project, binding, workspace: binding.dshWorkspaceName || wsTitle || null };
    });
  };
  const sessionHasHumanMessage = async (sessionId) => {
    if (!sessionQuery) return null;
    try {
      let events = [];
      if (typeof sessionQuery.readSurface === "function") {
        const snap = await sessionQuery.readSurface(sessionId);
        events = snap && Array.isArray(snap.events) ? snap.events : [];
      }
      if (!events.length && typeof sessionQuery.readSession === "function") {
        const snap = await sessionQuery.readSession(sessionId);
        events = snap && Array.isArray(snap.events) ? snap.events : [];
      }
      return events.some((ev) => ev && ev.type === "user/message" && ev.data && ev.data.source && ev.data.source.kind === "user");
    } catch { return null; }
  };
  const actionTitleOf = (kind, projectCode, cfg) => {
    if (kind === "execute") return `执行会话 · ${cfg.taskCode || projectCode}`;
    if (kind === "review" || kind === "review-sessions") return `审核会话 · ${cfg.reviewCode || cfg.taskCode || projectCode}`;
    if (kind === "doc") {
      const codes = cfg.docCodes || [];
      const label = codes.length <= 3 ? codes.join("、") : `${codes[0]} 等 ${codes.length} 篇`;
      return `文档会话 · ${label || projectCode}`;
    }
    if (kind === "docs-init") return `文档生成会话 · ${projectCode}`;
    if (kind === "task") return `任务沟通会话 · ${projectCode}`;
    return `新会话 · ${projectCode}`;
  };
  // 自动启动的首条文本：动作类型 + 编号，以用户来源发送；DSH 只从用户消息生成会话标题（否则新会话显示「未命名」）
  const actionMessageOf = (kind, projectCode, cfg = {}) => {
    const label = actionLabel(kind, cfg.taskCode || "");
    const docCodes = Array.isArray(cfg.docCodes) ? cfg.docCodes : [];
    const target = kind === "review" || kind === "review-sessions"
      ? (cfg.reviewCode || cfg.taskCode || projectCode || "")
      : kind === "execute" || kind === "task"
        ? (cfg.taskCode || "")
        : kind === "doc"
          ? (docCodes.length <= 3 ? docCodes.join("、") : `${docCodes[0]} 等 ${docCodes.length} 篇`)
          : (projectCode || "");
    return target ? `${label} ${target}` : label;
  };
  // 校验并结构化动作；项目内数据必须在库中存在，目标字段随类型收敛。
  const resolveActionConfig = async (projectId, args = {}) => {
    const pid = Number(projectId);
    if (!pid) fail("缺少项目", 422);
    const kind = cleanText(args.kind, 32) || "custom";
    if (!ACTION_KINDS.includes(kind)) fail("未知的动作类型", 422);
    const startMode = normalizeStartMode(args.startMode, kind);
    const taskCode = cleanText(args.taskCode, 32).toUpperCase();
    const reviewCode = cleanText(args.reviewCode, 32).toUpperCase();
    const rawDocCodes = [...(Array.isArray(args.docCodes) ? args.docCodes : []), args.docCode];
    const docCodes = [];
    for (const raw of rawDocCodes) {
      const code = cleanText(raw, 32).toUpperCase();
      if (code && !docCodes.includes(code)) docCodes.push(code);
    }
    const inputSessionIds = Array.isArray(args.sessionIds)
      ? [...new Set(args.sessionIds.map((x) => cleanText(x, 120)).filter(Boolean))].slice(0, 20)
      : [];
    if (kind === "doc" && !docCodes.length) fail("缺少要沟通的文档编号", 422);
    if (kind === "doc" && docCodes.length > 50) fail("一次最多沟通 50 篇文档", 422);
    if (kind === "review-sessions" && !inputSessionIds.length) fail("按会话记录审核至少需要一个会话 id（sessionIds）", 422);
    if ((kind === "execute" || kind === "review-sessions") && !taskCode) fail("该动作需要指定任务", 422);
    const snap = await readStore(file, (store) => {
      const project = findOr404(store.projects, pid, "项目");
      const task = taskCode ? (store.tasks || []).find((t) => t.projectId === pid && t.code === taskCode) || null : null;
      if (taskCode && !task) fail(`未找到任务 ${taskCode}`, 404);
      if (task && task.status === "cancelled" && ["execute", "review", "review-sessions"].includes(kind)) {
        fail(`任务 ${taskCode} 已取消，不能作为${actionLabel(kind, taskCode)}的目标`, 409);
      }
      const review = reviewCode ? (store.reviews || []).find((r) => r.projectId === pid && r.code === reviewCode) || null : null;
      if (reviewCode && !review) fail(`未找到审核 ${reviewCode}`, 404);
      const docs = [];
      if (kind === "doc") {
        const missing = [];
        const seen = new Set();
        for (const code of docCodes) {
          const found = (store.docs || []).find((d) => d.projectId === pid && !isDeletedDoc(d)
            && (d.code === code || (code === "OVERVIEW" && d.isOverview))) || null;
          if (!found) { missing.push(code); continue; }
          if (!seen.has(found.id)) { seen.add(found.id); docs.push({ code: found.code, title: found.title }); }
        }
        if (missing.length) fail(`未找到文档 ${missing.join("、")}`, 404);
      }
      return { project, task, review, docs };
    });
    return {
      kind, startMode,
      taskCode: ["execute", "review", "review-sessions"].includes(kind) ? taskCode : "",
      reviewCode: ["review", "review-sessions"].includes(kind) ? reviewCode : "",
      docCodes: kind === "doc" ? docCodes : [],
      inputSessionIds: kind === "review-sessions" ? inputSessionIds : [],
      docs: snap.docs, projectCode: snap.project.code, projectName: snap.project.name,
      task: snap.task, review: snap.review
    };
  };
  const writeActionFields = (record, cfg) => {
    record.kind = cfg.kind;
    record.taskCode = cfg.taskCode || "";
    record.reviewCode = cfg.reviewCode || "";
    record.docCodes = cfg.docCodes || [];
    record.inputSessionIds = cfg.inputSessionIds || [];
    record.startMode = cfg.startMode;
    record.refs = [];
    if (record.taskCode) record.refs.push(record.taskCode);
    if (record.reviewCode) record.refs.push(record.reviewCode);
    record.updatedAt = nowIso();
  };
  const activateSessionAction = async (sessionId, trigger = "user") => {
    const sid = cleanText(sessionId, 120);
    if (!sid) return { activated: false, reason: "missing-session" };
    const snap = await readStore(file, (store) => {
      const record = (store.projectSessions || []).find((s) => s.sessionId === sid) || null;
      if (!record) return null;
      const binding = (store.bindings || []).find((b) => b.projectId === record.projectId && b.deviceName === settings.deviceName)
        || (store.bindings || []).find((b) => b.projectId === record.projectId) || null;
      return { record: { ...record }, cwd: record.cwd || (binding && binding.localPath) || "" };
    });
    if (!snap || !snap.record) return { activated: false, reason: "no-action" };
    if (!hasSessionAction(snap.record)) return { activated: false, reason: "no-action" };
    if (snap.record.state === ACTIVE_STATE) return { activated: false, already: true };
    const rec = snap.record;
    let reviewInfo = null;
    let warning = null;
    const isReview = rec.kind === "review" || rec.kind === "review-sessions";
    if (isReview) {
      try {
        if (rec.reviewCode) {
          reviewInfo = await withStore(file, (store) => {
            const rv = (store.reviews || []).find((r) => r.projectId === rec.projectId && r.code === rec.reviewCode) || null;
            if (!rv || !["requested", "running"].includes(rv.status)) return null;
            if (!Array.isArray(rv.reviewSessionIds)) rv.reviewSessionIds = [];
            if (!rv.reviewSessionIds.includes(sid)) rv.reviewSessionIds.push(sid);
            if (rv.status === "requested") rv.status = "running";
            return { ...rv };
          });
        }
        if (!reviewInfo) {
          const started = await service.reviewStart({
            projectId: rec.projectId,
            type: rec.kind === "review-sessions" ? "sessions" : "working-tree",
            taskCode: rec.taskCode || "",
            sessionIds: rec.inputSessionIds || [],
            cwd: snap.cwd,
            sessionId: sid,
            createdBy: "plugin"
          });
          reviewInfo = started && started.review ? started.review : null;
          if (started && started.created === false) warning = started.hint || "沿用了已有的进行中审核";
        }
      } catch (error) {
        warning = error instanceof Error ? error.message : String(error);
      }
    }
    const result = await withStore(file, (store) => {
      const record = (store.projectSessions || []).find((s) => s.sessionId === sid) || null;
      if (!record) return { activated: false, reason: "no-action" };
      if (record.state === ACTIVE_STATE) return { activated: false, already: true };
      record.state = ACTIVE_STATE;
      record.startedAt = record.startedAt || nowIso();
      record.updatedAt = nowIso();
      let claimed = false;
      let claimReason = "";
      if (record.kind === "execute" && record.taskCode) {
        const task = (store.tasks || []).find((t) => t.projectId === record.projectId && t.code === record.taskCode) || null;
        if (task && task.status !== "cancelled") {
          const kids = childTasks(store, task.id);
          const blocked = taskBlockedBy(store, task);
          if (kids.length) claimReason = "主任务包含子任务，未自动认领";
          else if (blocked.length) claimReason = `任务被阻塞：${blocked.map((b) => b.code).join("、")}`;
          else {
            task.assigneeUserId = settings.defaultUserId;
            if (["todo", "cancelled"].includes(task.status)) {
              task.status = "doing";
              task.startedAt = task.startedAt || nowIso();
            }
            task.updatedAt = nowIso();
            task.version = (task.version || 1) + 1;
            recomputeAncestors(store, task.id, settings.defaultUserId);
            claimed = true;
          }
        }
      }
      if (reviewInfo && reviewInfo.code) {
        const refs = new Set(record.refs || []);
        refs.add(reviewInfo.code);
        record.refs = [...refs];
      }
      record.activation = {
        at: nowIso(), trigger,
        reviewCode: reviewInfo && reviewInfo.code ? reviewInfo.code : null,
        claimed, claimReason, warning
      };
      logActivity(store, {
        projectId: record.projectId, userId: settings.defaultUserId,
        entity: "session", entityId: record.id, action: "start",
        summary: `开始${actionLabel(record.kind, record.taskCode || "")}（${record.startMode === "auto" ? "直接执行" : "等用户输入"}）`
          + (reviewInfo && reviewInfo.code ? ` · ${reviewInfo.code}` : "")
          + (claimed ? " · 已认领任务" : "")
      });
      return { activated: true, record: { ...record }, reviewCode: reviewInfo && reviewInfo.code || null, claimed, claimReason, warning };
    });
    actionIndexInvalidate();
    return result;
  };
  const actionTargetsBrief = (record) => {
    const parts = [];
    if (record.taskCode) parts.push(record.taskCode);
    if (record.reviewCode) parts.push(record.reviewCode);
    if (record.kind === "doc" && Array.isArray(record.docCodes) && record.docCodes.length) {
      parts.push(record.docCodes.length <= 3 ? record.docCodes.join("、") : `${record.docCodes[0]} 等 ${record.docCodes.length} 篇`);
    }
    if (record.kind === "review-sessions" && Array.isArray(record.inputSessionIds) && record.inputSessionIds.length) {
      parts.push(`${record.inputSessionIds.length} 条会话`);
    }
    return parts.join(" · ");
  };
  const wakeSessionAction = async (sessionId, record, options = {}) => {
    if (!actionWaker) return { ok: false, error: "宿主未提供会话唤醒接口" };
    const label = actionLabel(record.kind, record.taskCode || "");
    const brief = actionTargetsBrief(record);
    const summary = options.summary || `项目工作台动作开始 · ${label}${brief ? " · " + brief : ""}`;
    const content = options.content || "请按本会话的项目工作台动作开始执行。";
    const userText = cleanText(options.userText, 200);
    try {
      // userText 仅用于本次自动启动（首条用户消息）；继续 / 兜底等消息不传，仍走插件通知
      const res = await actionWaker({ sessionId, content, summary, userText });
      return { ok: true, result: res };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  };

  const projectBundle = (store, projectId) => {
    const pid = Number(projectId);
    const project = store.projects.find((p) => p.id === pid) || null;
    const projectDocs = store.docs.filter((d) => d.projectId === pid);
    const docs = projectDocs.filter((d) => !isDeletedDoc(d));
    const trashDocs = projectDocs
      .filter((d) => isDeletedDoc(d))
      .sort((a, b) => String(b.deletedAt || "").localeCompare(String(a.deletedAt || "")) || b.id - a.id);
    const now = Date.now();
    const reviews = (store.reviews || [])
      .filter((r) => r.projectId === pid)
      .sort((a, b) => (b.startedAt || "").localeCompare(a.startedAt || ""))
      .map((r) => {
        const stale = isReviewExpired(r, now);
        const task = taskById(store, r.taskId);
        return { ...r, stale, taskCode: task ? task.code : null, taskTitle: task ? task.title : null };
      });
    // 每任务最近一条进行中的审核（只带摘要，避免把快照 / findings 重复塞进每个任务）
    const activeReviewByTask = new Map();
    reviews.forEach((r) => {
      if (!r.taskId || !isReviewActive(r, now) || activeReviewByTask.has(r.taskId)) return;
      activeReviewByTask.set(r.taskId, { id: r.id, code: r.code, type: r.type, status: r.status, startedAt: r.startedAt });
    });
    const tasks = store.tasks
      .filter((t) => t.projectId === pid)
      .map((t) => {
        const handoffs = Array.isArray(t.handoffs) ? t.handoffs : [];
        const latestHandoff = handoffs.length ? handoffs[handoffs.length - 1] : null;
        const activeKids = store.tasks.filter((c) => c.parentTaskId === t.id && c.status !== "cancelled");
        return {
          ...t,
          handoffs,
          responses: Array.isArray(t.responses) ? t.responses : [],
          blockedBy: taskBlockedBy(store, t).map((d) => d.code),
          childCount: activeKids.length,
          subtaskSummary: activeKids.length ? summarizeSubtasks(activeKids) : null,
          // 审核是任务的并行状态维度：不改写 task.status（待验收 / 已完成等仍由用户验收驱动），
          // 界面与 agent 上下文以此派生「审核中」，审核出结论后自然消失。
          activeReview: activeReviewByTask.get(t.id) || null,
          // 最新结果卡（由最新 handoff 文本解析；旧纯文本 formatted=false）
          result: latestHandoff ? { at: latestHandoff.at, ...parseResultContent(latestHandoff.content) } : null
        };
      });
    const stage = deriveStage(docs, tasks, reviews);
    const openReviews = reviews.filter((r) => !["closed", "stale"].includes(r.status) && !r.stale);
    const leafTasks = tasks.filter((t) => t.childCount === 0);
    const summary = {
      readyTasks: leafTasks.filter((t) => t.status === "todo" && !t.blockedBy.length).map((t) => t.code),
      blockedTasks: tasks.filter((t) => t.blockedBy.length && t.status !== "done" && t.status !== "cancelled").map((t) => ({ code: t.code, blockedBy: t.blockedBy })),
      openReviews: openReviews.map((r) => ({ code: r.code, type: r.type, status: r.status, taskCode: r.taskCode })),
      pendingConfirmations: [],
      docSyncPending: []
    };
    return {
      project, users: store.users, docs, trashDocs, tasks, reviews,
      requirements: [], modules: [], phases: [], specs: [], proposals: [],
      sessions: (store.projectSessions || [])
        .filter((s) => s.projectId === pid)
        // 旧数据可能还带会话模式字段；返回前去掉，不再暴露 design / fix 标记
        .map((s) => { const clean = { ...s }; delete clean.mode; return clean; })
        .sort((a, b) => (b.linkedAt || "").localeCompare(a.linkedAt || "")),
      activity: store.activity.filter((a) => a.projectId === pid).slice(-100).reverse(),
      summary,
      stage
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
    attachAnswerDispatcher,
    attachActionWaker,
    actionPromptText,
    // 供 host pre-step 快速判断：会话是否有待激活的 wait 动作
    peekAction(sessionId) {
      const entry = actionForSession(sessionId);
      if (!entry || !entry.record || !hasSessionAction(entry.record)) return null;
      return { kind: entry.record.kind, state: entry.record.state || "active", startMode: entry.record.startMode || "" };
    },
    async activateAction(sessionId, trigger) {
      return activateSessionAction(sessionId, trigger || "user");
    },
    // 输入框动作元素：当前会话 / 工作区反查项目 / 可选项 / 已选动作
    async sessionActionContext(args = {}) {
      const sessionId = cleanText(args.sessionId, 120);
      if (!sessionId) fail("缺少会话 id", 422);
      const cwd = cleanText(args.cwd, 512);
      const located = await locateProjectForComposer({ cwd, workspaceName: args.workspaceName });
      const record = await readStore(file, (store) => (store.projectSessions || []).find((s) => s.sessionId === sessionId) || null);
      const actionRecord = record && hasSessionAction(record) ? record : null;
      const hasUserMessage = await sessionHasHumanMessage(sessionId);
      const out = {
        sessionId, located: Boolean(located.located), reason: located.reason || null,
        workspace: located.workspace || null, project: located.located ? { id: located.project.id, code: located.project.code, name: located.project.name } : null,
        action: actionRecord ? {
          kind: actionRecord.kind || "custom", taskCode: actionRecord.taskCode || "", reviewCode: actionRecord.reviewCode || "",
          docCodes: Array.isArray(actionRecord.docCodes) ? actionRecord.docCodes : [],
          sessionIds: Array.isArray(actionRecord.inputSessionIds) ? actionRecord.inputSessionIds : [],
          startMode: actionRecord.startMode || normalizeStartMode("", actionRecord.kind || "custom"),
          state: actionRecord.state || "active", startedAt: actionRecord.startedAt || null,
          label: actionLabel(actionRecord.kind, actionRecord.taskCode || "")
        } : null,
        hasUserMessage
      };
      if (!located.located) return out;
      const options = await readStore(file, (store) => {
        const pid = located.project.id;
        return {
          tasks: (store.tasks || []).filter((t) => t.projectId === pid && t.status !== "cancelled").slice(0, 100)
            .map((t) => ({ code: t.code, title: t.title, status: t.status })),
          docs: (store.docs || []).filter((d) => d.projectId === pid && !isDeletedDoc(d))
            .map((d) => ({ code: d.code, title: d.title, isOverview: d.isOverview === true })),
          sessions: (store.projectSessions || []).filter((s) => s.projectId === pid && s.sessionId !== sessionId).slice(-50)
            .map((s) => ({ sessionId: s.sessionId, title: s.title || actionLabel(s.kind, s.taskCode || ""), kind: s.kind || "custom" }))
        };
      });
      out.options = options;
      return out;
    },
    // 输入框动作元素：给当前空白会话配置 / 修改动作（仅 pending 或无记录且未发过人类消息的会话可改）
    async sessionActionSet(args = {}) {
      const sessionId = cleanText(args.sessionId, 120);
      if (!sessionId) fail("缺少会话 id", 422);
      const projectId = Number(args.projectId);
      let resolved = null;
      if (projectId) {
        resolved = await readStore(file, (store) => {
          const project = findOr404(store.projects, projectId, "项目");
          const binding = (store.bindings || []).find((b) => b.projectId === project.id && b.deviceName === settings.deviceName) || null;
          if (!binding) fail(`项目尚未绑定本机工作区`, 409);
          return { project, binding };
        });
      } else {
        const located = await locateProjectForComposer({ cwd: args.cwd, workspaceName: args.workspaceName });
        if (!located.located) fail("当前会话未定位到绑定的项目工作台", 409);
        resolved = { project: located.project, binding: located.binding };
      }
      const requestedKind = cleanText(args.kind, 32);
      if (requestedKind === "none") {
        // 非指定：不新建会话记录；已有待开始动作时清除动作并保留普通会话记录，已开始动作保持锁定
        const cleared = await withStore(file, (store) => {
          const project = findOr404(store.projects, resolved.project.id, "项目");
          const rec = (store.projectSessions || []).find((s) => s.projectId === project.id && s.sessionId === sessionId) || null;
          if (!rec || !hasSessionAction(rec)) return { sessionId, cleared: false };
          if (rec.state === ACTIVE_STATE) fail("会话配置已锁定，不能修改；请新建会话", 409);
          const oldKind = rec.kind || "";
          const oldTaskCode = rec.taskCode || "";
          const oldReviewCode = rec.reviewCode || "";
          const oldTitle = actionTitleOf(oldKind, project.code, {
            taskCode: oldTaskCode, reviewCode: oldReviewCode, docCodes: rec.docCodes || []
          });
          if (oldKind === "execute" && oldTaskCode) {
            const oldTask = (store.tasks || []).find((t) => t.projectId === project.id && t.code === oldTaskCode) || null;
            if (oldTask && Array.isArray(oldTask.sessionIds)) oldTask.sessionIds = oldTask.sessionIds.filter((x) => x !== sessionId);
          }
          if ((oldKind === "review" || oldKind === "review-sessions") && oldReviewCode) {
            const review = (store.reviews || []).find((r) => r.projectId === project.id && r.code === oldReviewCode) || null;
            if (review && Array.isArray(review.reviewSessionIds)) {
              review.reviewSessionIds = review.reviewSessionIds.filter((x) => x !== sessionId);
              if (review.status === "running" && !review.reviewSessionIds.length) review.status = "requested";
            }
          }
          const generatedSummary = /^（由(?:工作台发起|输入框动作元素配置)/.test(String(rec.summary || ""));
          rec.kind = "";
          rec.taskCode = "";
          rec.reviewCode = "";
          rec.docCodes = [];
          rec.inputSessionIds = [];
          rec.startMode = "";
          rec.state = NO_ACTION_STATE;
          rec.startedAt = null;
          rec.refs = (Array.isArray(rec.refs) ? rec.refs : []).filter((x) => x !== oldTaskCode && x !== oldReviewCode);
          if (!rec.title || rec.title === oldTitle) rec.title = actionTitleOf("", project.code, {});
          if (generatedSummary) rec.summary = "";
          rec.updatedAt = nowIso();
          return { sessionId, cleared: true };
        });
        actionIndexInvalidate();
        return cleared;
      }
      const cfg = await resolveActionConfig(resolved.project.id, args);
      const existing = await readStore(file, (store) => (store.projectSessions || []).find((s) => s.sessionId === sessionId) || null);
      if (existing && existing.state === ACTIVE_STATE) fail("会话配置已锁定，不能修改；请新建会话", 409);
      if (!existing || !hasSessionAction(existing)) {
        const hasHuman = await sessionHasHumanMessage(sessionId);
        if (hasHuman === true) fail("会话已有消息，不能切换动作；请新建会话", 409);
      }
      const cwdText = cleanText(args.cwd, 512) || cleanText((resolved.binding && resolved.binding.localPath) || "", 512);
      const record = await withStore(file, (store) => {
        const project = findOr404(store.projects, resolved.project.id, "项目");
        const binding = (store.bindings || []).find((b) => b.projectId === project.id && b.deviceName === settings.deviceName) || null;
        if (!binding) fail("项目尚未绑定本机工作区", 409);
        let rec = (store.projectSessions || []).find((s) => s.sessionId === sessionId) || null;
        if (rec && rec.state === ACTIVE_STATE) fail("会话配置已锁定，不能修改；请新建会话", 409);
        const hadAction = Boolean(rec && hasSessionAction(rec));
        const oldKind = rec ? rec.kind : "";
        const oldTaskCode = rec ? rec.taskCode || "" : "";
        const oldReviewCode = rec ? rec.reviewCode || "" : "";
        const oldDocCodes = rec && Array.isArray(rec.docCodes) ? rec.docCodes.slice() : [];
        const oldAutoTitle = actionTitleOf(hadAction ? oldKind : "", project.code, {
          taskCode: oldTaskCode, reviewCode: oldReviewCode, docCodes: oldDocCodes
        });
        if (!rec) {
          if (!Array.isArray(store.projectSessions)) store.projectSessions = [];
          rec = {
            id: nextId(store), projectId: project.id, sessionId, title: "", deviceName: settings.deviceName,
            summary: "", decisions: "", outputs: "", refs: [], expectations: [], reviewRefs: [],
            linkedBy: settings.defaultUserId, linkedAt: nowIso(), updatedAt: nowIso(),
            state: "pending", startedAt: null
          };
          store.projectSessions.push(rec);
        }
        if (!hadAction) {
          rec.kind = "";
          rec.taskCode = "";
          rec.reviewCode = "";
          rec.docCodes = [];
          rec.inputSessionIds = [];
          rec.startMode = "";
          rec.startedAt = null;
        }
        // 旧任务关联解绑（仅限还没开始的 pending 动作）
        if (oldKind === "execute" && oldTaskCode && (cfg.kind !== "execute" || cfg.taskCode !== oldTaskCode)) {
          const oldTask = (store.tasks || []).find((t) => t.projectId === project.id && t.code === oldTaskCode) || null;
          if (oldTask && Array.isArray(oldTask.sessionIds)) oldTask.sessionIds = oldTask.sessionIds.filter((x) => x !== sessionId);
        }
        writeActionFields(rec, cfg);
        rec.projectId = project.id;
        rec.deviceName = settings.deviceName;
        rec.cwd = cwdText;
        if (!rec.title || rec.title === oldAutoTitle) rec.title = actionTitleOf(cfg.kind, cfg.projectCode, cfg);
        rec.state = "pending";
        rec.startedAt = null;
        rec.summary = rec.summary || "（由输入框动作元素配置，等待用户输入或启动）";
        if (cfg.kind === "execute" && cfg.taskCode) {
          const task = (store.tasks || []).find((t) => t.projectId === project.id && t.code === cfg.taskCode) || null;
          if (task) {
            if (!Array.isArray(task.sessionIds)) task.sessionIds = [];
            if (!task.sessionIds.includes(sessionId)) task.sessionIds.push(sessionId);
          }
        }
        return { ...rec };
      });
      actionIndexInvalidate();
      let started = false;
      let startError = null;
      if (cfg.startMode === "auto") {
        const act = await activateSessionAction(sessionId, "composer");
        const wake = await wakeSessionAction(sessionId, record, {
          userText: actionMessageOf(cfg.kind, cfg.projectCode, { ...cfg, reviewCode: cfg.reviewCode || (act && act.reviewCode) || "" })
        });
        started = Boolean(wake.ok);
        startError = wake.ok ? null : wake.error;
      }
      return { sessionId, action: record, startMode: cfg.startMode, started, startError };
    },
    // 直接继续：给已有执行会话投一条插件来源通知唤醒；不改配置、不重复状态迁移
    async sessionActionContinue(args = {}) {
      const sessionId = cleanText(args.sessionId, 120);
      if (!sessionId) fail("缺少会话 id", 422);
      if (!actionWaker) fail("宿主未提供会话唤醒接口", 503);
      const taskCode = cleanText(args.taskCode, 32).toUpperCase();
      const content = "继续执行当前会话动作。请先用 pm_get_context 读取最新任务状态、交接与工作台回答，再接着处理（若引用到会话 id，读对应任务 responses）。";
      const summary = `项目工作台动作继续 · 执行任务${taskCode ? " · " + taskCode : ""}`;
      const res = await wakeSessionAction(sessionId, { kind: "execute", taskCode, startMode: "auto" }, { content, summary });
      if (!res.ok) fail(res.error || "唤醒会话失败", 500);
      return { sessionId, started: true };
    },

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
    // DSH 输入框 @ 文档引用：只返回元数据，正文仍由 agent 用 pm_get_doc 按项目 + 文档编号读取。
    // 逻辑引用不依赖正文存储方式：当前读本地 JSON，之后文档迁到数据库只需替换存储实现，标识（项目代号 + DOC 编号）不变。
    async docReferenceList(args = {}) {
      const cwd = cleanText(args.cwd, 512);
      const projectCode = cleanText(args.projectCode, 32).toUpperCase();
      let project = null;
      if (projectCode) {
        project = await readStore(file, (store) => store.projects.find((p) => p.code === projectCode) || null);
      } else if (cwd) {
        const located = await service.locate({ cwd });
        if (located && located.located && located.project) project = located.project;
      }
      if (!project) return { located: false, project: null, docs: [] };
      return readStore(file, (store) => {
        const fresh = store.projects.find((p) => p.id === project.id) || project;
        const docs = store.docs
          .filter((d) => d.projectId === fresh.id && !isDeletedDoc(d))
          .map((d) => ({
            id: d.id, code: d.code, title: d.title,
            isOverview: d.isOverview === true,
            hasImpl: Boolean(d.implContent),
            status: d.status, version: d.version, updatedAt: d.updatedAt
          }));
        return {
          located: true,
          project: { id: fresh.id, code: fresh.code, name: fresh.name },
          docs
        };
      });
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
          cursor = store.docs.find((d) => d.id === Number(args.parentId)) || null;
          if (!cursor) fail(`未找到父文档：${args.parentId}`, 404);
          if (isDeletedDoc(cursor)) fail("父文档在垃圾箱中，请先恢复", 409);
          level = 2;
        }
        const doc = {
          id: nextId(store), projectId: Number(args.projectId),
          parentId: cursor ? cursor.id : null,
          code: nextCode(store, Number(args.projectId), "DOC"),
          title,
          isOverview: false,
          content: String(args.content ?? ""),
          implContent: String(args.implContent ?? ""),
          relatedModuleId: args.relatedModuleId ? Number(args.relatedModuleId) : null,
          relatedRequirementId: args.relatedRequirementId ? Number(args.relatedRequirementId) : null,
          deletedAt: null,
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
        const doc = findActiveDoc(store, args.id);
        const patch = args.patch || {};
        const contentChanged = patch.content !== undefined && patch.content !== doc.content;
        const implChanged = patch.implContent !== undefined && String(patch.implContent ?? "") !== String(doc.implContent ?? "");
        const titleChanged = patch.title !== undefined && cleanText(patch.title, 255) !== doc.title;
        if (titleChanged) doc.title = cleanText(patch.title, 255) || doc.title;
        if (contentChanged) doc.content = String(patch.content ?? "");
        if (implChanged) doc.implContent = String(patch.implContent ?? "");
        if (patch.status !== undefined) doc.status = pick(patch.status, DOC_STATUSES, doc.status);
        if (patch.relatedModuleId !== undefined) doc.relatedModuleId = patch.relatedModuleId ? Number(patch.relatedModuleId) : null;
        if (patch.relatedRequirementId !== undefined) doc.relatedRequirementId = patch.relatedRequirementId ? Number(patch.relatedRequirementId) : null;
        if (contentChanged || implChanged || titleChanged) {
          pushDocRevision(store, doc);
        }
        doc.updatedAt = nowIso();
        doc.version += 1;
        return { doc };
      });
    },
    async docDelete(args) {
      return withStore(file, (store) => {
        const doc = findActiveDoc(store, args.id);
        if (doc.isOverview) fail("项目概览文档固定存在，不能删除", 409);
        const ids = collectDocIds(store, doc.id);
        const deletedAt = nowIso();
        const removed = [];
        for (const item of store.docs) {
          if (!ids.includes(item.id) || isDeletedDoc(item)) continue;
          item.deletedAt = deletedAt;
          removed.push(item.id);
        }
        logActivity(store, {
          projectId: doc.projectId, userId: settings.defaultUserId,
          entity: "doc", entityId: doc.id, action: "delete",
          summary: `文档 ${doc.code}「${doc.title}」移入垃圾箱${removed.length > 1 ? `（连同 ${removed.length - 1} 篇子文档）` : ""}`
        });
        return { removed, deletedAt };
      });
    },
    async docRestore(args) {
      return withStore(file, (store) => {
        const doc = findOr404(store.docs, args.id, "文档");
        if (!isDeletedDoc(doc)) fail("文档不在垃圾箱中", 409);
        const deletedAt = doc.deletedAt;
        const restored = [];
        const restoreOne = (d) => {
          if (!isDeletedDoc(d)) return;
          d.deletedAt = null;
          restored.push(d.id);
        };
        // 恢复父链：祖先仍在垃圾箱时一并恢复，避免恢复出的文档藏在已删除父文档下面
        let cur = doc;
        const guard = new Set();
        while (cur && !guard.has(cur.id)) {
          guard.add(cur.id);
          restoreOne(cur);
          cur = cur.parentId ? (store.docs.find((d) => d.id === cur.parentId) || null) : null;
        }
        // 连同同批移入垃圾箱的子文档一起恢复；更早单独删除的子文档仍留在垃圾箱
        const stack = store.docs.filter((d) => d.parentId === doc.id && d.deletedAt === deletedAt);
        while (stack.length) {
          const child = stack.shift();
          restoreOne(child);
          for (const grand of store.docs) {
            if (grand.parentId === child.id && grand.deletedAt === deletedAt) stack.push(grand);
          }
        }
        logActivity(store, {
          projectId: doc.projectId, userId: settings.defaultUserId,
          entity: "doc", entityId: doc.id, action: "restore",
          summary: `文档 ${doc.code}「${doc.title}」从垃圾箱恢复`
        });
        return { doc, restored };
      });
    },
    async docPurge(args) {
      return withStore(file, (store) => {
        const doc = findOr404(store.docs, args.id, "文档");
        if (doc.isOverview) fail("项目概览文档固定存在，不能删除", 409);
        if (!isDeletedDoc(doc)) fail("只能彻底删除垃圾箱中的文档，请先移入垃圾箱", 409);
        const ids = collectDocIds(store, doc.id);
        if (store.docs.some((d) => ids.includes(d.id) && !isDeletedDoc(d))) {
          fail("该文档下还有未删除的子文档，请先处理", 409);
        }
        store.docs = store.docs.filter((d) => !ids.includes(d.id));
        store.docRevisions = store.docRevisions.filter((r) => !ids.includes(r.docId));
        logActivity(store, {
          projectId: doc.projectId, userId: settings.defaultUserId,
          entity: "doc", entityId: doc.id, action: "purge",
          summary: `彻底删除文档 ${doc.code}「${doc.title}」${ids.length > 1 ? `（连同 ${ids.length - 1} 篇子文档）` : ""}`
        });
        return { removed: ids };
      });
    },
    async docRevisions(args) {
      return withStore(file, (store) => {
        const doc = findActiveDoc(store, args.id);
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
        const doc = findActiveDoc(store, args.id);
        const revision = store.docRevisions.find(
          (r) => r.docId === doc.id && r.revision === Number(args.revision)
        );
        if (!revision) fail("未找到该版本", 404);
        doc.title = revision.title;
        doc.content = revision.content;
        doc.implContent = revision.implContent ?? "";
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
        const overview = store.docs.find((d) => d.projectId === projectId && d.isOverview) || null;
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

    // ---- 任务（主任务 / 子任务、依赖与汇总） ----
    async taskCreate(args) {
      const items = Array.isArray(args.items) && args.items.length
        ? args.items
        : (cleanText(args.title, 255)
          ? [{ title: args.title, detail: args.detail, priority: args.priority, estHours: args.estHours, assigneeUserId: args.assigneeUserId }]
          : []);
      if (!items.length) fail("任务标题不能为空", 422);
      return withStore(file, (store) => {
        findOr404(store.projects, args.projectId, "项目");
        let parent = null;
        if (args.parentTaskId) {
          parent = findOr404(store.tasks, args.parentTaskId, "主任务");
          if (parent.parentTaskId) fail("子任务下不能再建子任务：子任务只挂在主任务下（最多两级）", 422);
        }
        const preset = {
          projectId: args.projectId, assigneeUserId: args.assigneeUserId,
          kind: pick(args.kind, TASK_KINDS, "feature"),
          priority: pick(args.priority, PRIORITIES, "P2")
        };
        const depCodes = Array.isArray(args.dependsOn) ? args.dependsOn : String(args.dependsOn || "").split(/[,，\s]+/);
        const depIds = depCodes.map((c) => {
          const code = String(c || "").trim().toUpperCase();
          const t = store.tasks.find((x) => x.projectId === Number(args.projectId) && x.code === code);
          return t ? t.id : null;
        }).filter((x) => x !== null);
        const normalized = items.map((item) => {
          const codes = Array.isArray(item && item.dependsOn) ? item.dependsOn : String((item && item.dependsOn) || "").split(/[,，\s]+/);
          const ids = codes.map((c) => {
            const code = String(c || "").trim().toUpperCase();
            if (!code) return null;
            if (/^\d+$/.test(code)) return Number(code);
            const t = store.tasks.find((x) => x.projectId === Number(args.projectId) && x.code === code);
            return t ? t.id : null;
          }).filter((x) => x !== null);
          return { ...item, dependsOn: parent ? [...ids] : [...new Set([...depIds, ...ids])] };
        });
        const created = insertTasks(store, parent, normalized, preset, settings.defaultUserId);
        if (!created.length) fail("没有有效的任务条目（每条需要标题）", 422);
        for (const task of created) {
          for (const dep of task.dependsOn) {
            if (taskReaches(store, dep, task.id)) fail(`环形依赖：任务 ${taskById(store, dep).code} 已（间接）依赖 ${task.code}`, 422);
          }
        }
        const parents = recomputeAncestors(store, created[0].id, settings.defaultUserId);
        return { task: created[0], tasks: created, parents };
      });
    },
    async taskUpdate(args) {
      return withStore(file, (store) => {
        const task = findOr404(store.tasks, args.id, "任务");
        const project = store.projects.find((p) => p.id === task.projectId);
        const policy = (project && project.reviewPolicy) || { onSubmit: "suggest", autoReopen: true };
        const patch = { ...(args.patch || {}) };
        const activeKids = childTasks(store, task.id);
        if (activeKids.length) {
          if (patch.claim) fail(`主任务 ${task.code} 包含 ${activeKids.length} 个子任务，不能直接认领；请认领并推进子任务`, 409);
          if (patch.progress !== undefined) fail(`主任务 ${task.code} 的进度由子任务自动汇总，不能手动修改`, 409);
          if (patch.status !== undefined && patch.status !== task.status) {
            fail(`主任务 ${task.code} 的状态由子任务自动汇总（当前 ${task.status}），不能手动改为 ${patch.status}`, 409);
          }
          delete patch.claim;
          delete patch.progress;
          delete patch.status;
        }
        const passedReview = () => (store.reviews || []).some((r) => r.taskId === task.id && r.verdict === "passed" && r.status !== "stale");
        // 认领：负责人设为当前用户并进入进行中；被依赖阻塞时拒绝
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
            if (!Array.isArray(task.responses)) task.responses = [];
            task.handoffs.push({
              at: nextHandoffAt(task), userId: settings.defaultUserId,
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
        if (patch.assigneeUserId !== undefined) task.assigneeUserId = patch.assigneeUserId ? Number(patch.assigneeUserId) : null;
        if (patch.estHours !== undefined) task.estHours = patch.estHours ? Number(patch.estHours) : null;
        if (patch.kind !== undefined) task.kind = pick(patch.kind, TASK_KINDS, task.kind);
        if (patch.priority !== undefined) task.priority = pick(patch.priority, PRIORITIES, task.priority);
        if (patch.dependsOn !== undefined) task.dependsOn = patch.dependsOn;
        if (patch.progress !== undefined) task.progress = clampInt(patch.progress, task.progress, 0, 100);
        let statusHint = null;
        if (patch.status !== undefined) {
          const status = pick(patch.status, TASK_STATUSES, task.status);
          if (status !== task.status) {
            if (status === "doing" && !task.startedAt) task.startedAt = nowIso();
            if (status === "done") {
              task.doneAt = nowIso();
              task.progress = 100;
            } else {
              task.doneAt = null;
              // 重开后进度归零，避免子任务看板显示「待开始 100%」
              if (status === "todo" && patch.progress === undefined && ["done", "review"].includes(task.status)) task.progress = 0;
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
        return { task, parents, statusHint };
      });
    },
    // 为主任务创建子任务：直接生效（不再有待审批门），子任务沿用主任务的状态 / 结果卡 / 审核操作。
    // 主任务只能有一批子任务，避免 agent 重复调用造成重复条目；需要调整请直接操作已有子任务。
    async taskCreateSubtasks(args) {
      const items = Array.isArray(args.items) ? args.items : [];
      if (!items.length) fail("子任务内容不能为空", 422);
      return withStore(file, (store) => {
        const parent = findOr404(store.tasks, args.parentTaskId, "主任务");
        if (parent.parentTaskId) fail(`任务 ${parent.code} 本身是子任务，不能在其下继续创建子任务`, 422);
        const existing = childTasks(store, parent.id);
        if (existing.length) fail(`主任务 ${parent.code} 已有 ${existing.length} 个子任务；请直接操作已有子任务`, 409);
        const preset = { priority: pick(args.priority, PRIORITIES, "P2") };
        const created = insertTasks(store, parent, items, preset, settings.defaultUserId);
        if (!created.length) fail("没有有效的子任务条目（每条需要标题）", 422);
        logActivity(store, {
          projectId: parent.projectId, userId: settings.defaultUserId,
          entity: "task", entityId: parent.id, action: "subtasks_create",
          summary: `为主任务 ${parent.code} 创建 ${created.length} 个子任务`
        });
        const startVersion = parent.version || 1;
        parent.updatedAt = nowIso();
        const summary = recomputeParent(store, parent.id, settings.defaultUserId);
        if ((parent.version || 1) === startVersion) parent.version = startVersion + 1;
        return { parent, children: created, subtaskSummary: summary ? summary.subtaskSummary : null };
      });
    },
    async taskDelete(args) {
      return withStore(file, (store) => {
        const task = findOr404(store.tasks, args.id, "任务");
        const parentId = task.parentTaskId || null;
        const children = store.tasks.filter((t) => t.parentTaskId === task.id);
        const removeIds = new Set([task.id, ...children.map((c) => c.id)]);
        store.tasks = store.tasks.filter((t) => !removeIds.has(t.id));
        // 其它任务对被删任务 / 子任务的依赖一并移除
        store.tasks.forEach((t) => { t.dependsOn = (t.dependsOn || []).filter((d) => !removeIds.has(d)); });
        logActivity(store, {
          projectId: task.projectId, userId: settings.defaultUserId,
          entity: "task", entityId: task.id, action: "delete",
          summary: `删除${task.parentTaskId ? "子任务" : "主任务"} ${task.code}「${task.title}」${children.length ? `（连同 ${children.length} 个子任务）` : ""}`
        });
        let parents = [];
        if (parentId) {
          const parent = taskById(store, parentId);
          const rest = childTasks(store, parentId);
          if (parent && rest.length) {
            const rolled = recomputeParent(store, parentId, settings.defaultUserId);
            if (rolled) parents = [rolled];
          } else if (parent) {
            parent.status = "todo";
            parent.progress = 0;
            parent.doneAt = null;
            parent.updatedAt = nowIso();
            parent.version = (parent.version || 1) + 1;
            parents = [{ id: parent.id, code: parent.code, title: parent.title, status: parent.status, progress: parent.progress }];
          }
        }
        return { removed: task.id, parents };
      });
    },
    async taskHandoff(args) {
      const content = String(args.content ?? "").trim();
      if (!content) fail("交接内容不能为空", 422);
      return withStore(file, (store) => {
        const task = findOr404(store.tasks, args.id, "任务");
        if (!Array.isArray(task.handoffs)) task.handoffs = [];
        if (!Array.isArray(task.responses)) task.responses = [];
        task.handoffs.push({
          at: nextHandoffAt(task), userId: settings.defaultUserId,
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
    // 人工在任务结果卡里作答：选择某个选项，或提交补充数据（SQL 结果 / 日志等）。
    // 绑定到对应 handoff（at）+ ask.key；同一 handoff 的同一问题再次提交会覆盖旧回答。
    async taskRespond(args) {
      const kind = cleanText(args.kind, 20);
      if (!["choice", "input"].includes(kind)) fail("回答类型无效", 422);
      const handoffAt = cleanText(args.handoffAt, 40);
      const key = cleanText(args.key, 40);
      if (!handoffAt || !key) fail("缺少结果卡定位信息，请刷新后重试", 422);
      return withStore(file, (store) => {
        const task = findOr404(store.tasks, args.id, "任务");
        const list = Array.isArray(task.handoffs) ? task.handoffs : [];
        const latest = list.length ? list[list.length - 1] : null;
        if (!latest || latest.at !== handoffAt) {
          fail("对应的结果记录已不存在或已更新，请刷新后重试", 409);
        }
        // 问题的 prompt / 选项边界以最新 handoff 的解析结果为准，不信任客户端回传
        const card = parseResultContent(latest.content);
        let prompt = "";
        let answer = "";
        let answers = null;
        if (kind === "choice") {
          const ask = card.choices.find((c) => c.key === key);
          if (!ask) fail("对应的问题已不存在，请刷新后重试", 409);
          if (ask.multiple) {
            const picked = Array.isArray(args.answers) ? args.answers : [];
            const unique = [...new Set(picked.map((value) => String(value ?? "").trim()).filter(Boolean))];
            if (!unique.length) fail("请至少选择一个选项", 422);
            if (unique.some((value) => !ask.options.includes(value))) fail("所选选项不在该问题的选项内，请刷新后重试", 422);
            answers = unique;
            answer = unique.join("、");
          } else {
            answer = String(args.answer ?? "").trim();
            if (!answer) fail("回答内容不能为空", 422);
            if (!ask.options.includes(answer)) fail("所选选项不在该问题的选项内，请刷新后重试", 422);
            answers = [answer];
          }
          prompt = ask.question;
        } else {
          const ask = card.requests.find((r) => r.key === key);
          if (!ask) fail("对应的补充项已不存在，请刷新后重试", 409);
          answer = String(args.answer ?? "").trim();
          if (!answer) fail("回答内容不能为空", 422);
          prompt = ask.label;
        }
        if (answer.length > 12000) fail("回答过长（最多 12000 字符），请精简后再提交", 413);
        if (!Array.isArray(task.responses)) task.responses = [];
        const record = {
          at: nowIso(), userId: settings.defaultUserId, device: settings.deviceName,
          handoffAt, kind, key,
          prompt: prompt.slice(0, 500),
          answer: answer.slice(0, 12000),
          sentAt: null,
          ...(answers ? { answers } : {})
        };
        const existing = task.responses.find((r) => r.handoffAt === handoffAt && r.kind === kind && r.key === key);
        if (existing) Object.assign(existing, record);
        else task.responses.push(record);
        task.updatedAt = nowIso();
        task.version += 1;
        logActivity(store, {
          projectId: task.projectId, userId: settings.defaultUserId,
          entity: "task", entityId: task.id, action: "respond",
          summary: `任务 ${task.code} 已提交人工${kind === "choice" ? "选择" : "补充数据"}`
        });
        return { task, response: existing || record };
      });
    },
    // 工作台已把回答直接发送回原执行会话后标记；再次改答会清掉 sentAt，允许重新发送
    async taskAnswersSent(args) {
      const handoffAt = cleanText(args.handoffAt, 40);
      if (!handoffAt) fail("缺少结果卡定位信息，请刷新后重试", 422);
      return withStore(file, (store) => {
        const task = findOr404(store.tasks, args.id, "任务");
        const list = Array.isArray(task.handoffs) ? task.handoffs : [];
        const latest = list.length ? list[list.length - 1] : null;
        if (!latest || latest.at !== handoffAt) fail("对应的结果记录已更新，请刷新后重试", 409);
        const replies = (Array.isArray(task.responses) ? task.responses : []).filter((r) => r && r.handoffAt === handoffAt);
        if (!replies.length) fail("还没有可发送给 Agent 的回答", 409);
        const at = nowIso();
        let marked = 0;
        replies.forEach((r) => { if (!r.sentAt) { r.sentAt = at; marked += 1; } });
        if (marked) { task.updatedAt = at; task.version += 1; }
        return { task, sent: replies.length, marked, sentAt: at };
      });
    },
    // 把回答作为「插件触发」的通知消息发回原执行会话，唤醒 agent 继续，但聊天流不显示成蓝色用户气泡
    async taskAnswerDispatch(args) {
      const handoffAt = cleanText(args.handoffAt, 40);
      const sessionId = cleanText(args.sessionId, 200);
      const text = String(args.text == null ? "" : args.text).trim();
      if (!handoffAt) fail("缺少结果卡定位信息，请刷新后重试", 422);
      if (!sessionId) fail("缺少目标执行会话", 422);
      if (!text) fail("缺少要发送的回答内容", 422);
      if (text.length > 16000) fail("发送内容过长，请精简后再发送", 413);
      if (!answerDispatcher) fail("当前宿主暂不支持把回答直接发回原会话，请重启 DeepSeek Harness 后再试", 503);
      return withStore(file, async (store) => {
        const task = findOr404(store.tasks, args.id, "任务");
        const list = Array.isArray(task.handoffs) ? task.handoffs : [];
        const latest = list.length ? list[list.length - 1] : null;
        if (!latest || latest.at !== handoffAt) fail("对应的结果记录已更新，请刷新后重试", 409);
        const replies = (Array.isArray(task.responses) ? task.responses : []).filter((r) => r && r.handoffAt === handoffAt);
        if (!replies.length) fail("还没有可发送给 Agent 的回答", 409);
        if (!(Array.isArray(task.sessionIds) && task.sessionIds.includes(sessionId))) {
          fail("目标会话不是该任务的执行会话", 409);
        }
        await answerDispatcher({
          sessionId, text,
          taskId: task.id, taskCode: task.code, handoffAt,
          projectId: task.projectId
        });
        const at = nowIso();
        let marked = 0;
        replies.forEach((r) => { if (!r.sentAt) { r.sentAt = at; marked += 1; } });
        task.updatedAt = at;
        task.version += 1;
        return { task, delivered: true, sessionId, sent: replies.length, marked, sentAt: at };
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

    // ---- 会话记录（项目 ↔ 工作区动作关联；动作配置 + 启动模式 + 首次发送状态） ----
    // 工作台入口 / 输入框动作元素调用：动作目标自动带好（类型 + 目标 + startMode），不再把配置写进消息。
    // 直接执行（auto）：插件落库状态迁移后以插件来源通知唤醒；等用户输入（wait）：首次真实用户消息在 pre-step 激活。
    async sessionStart(args) {
      const projectId = Number(args.projectId);
      if (!projectId) fail("缺少项目", 422);
      const cfg = await resolveActionConfig(projectId, args);
      const { kind, startMode } = cfg;
      const extra = String(args.prompt ?? "").trim().slice(0, 2000);
      const snap = await readStore(file, (store) => {
        const project = findOr404(store.projects, projectId, "项目");
        const binding = store.bindings.find((b) => b.projectId === projectId && b.deviceName === settings.deviceName) || null;
        // 等输入模式的待发送审核会话可复用；直接执行也复用同一条并改为 auto
        let pending = null;
        if ((kind === "review" || kind === "review-sessions") && !cfg.reviewCode) {
          const candidates = (store.projectSessions || []).filter((s) => {
            if (!s || s.projectId !== projectId) return false;
            if ((s.state || "active") !== "pending") return false;
            if (s.kind !== kind) return false;
            if ((s.taskCode || "") !== (cfg.taskCode || "")) return false;
            if (kind === "review-sessions") {
              const a = [...(s.inputSessionIds || [])].sort();
              const b = [...cfg.inputSessionIds].sort();
              if (a.length !== b.length || a.some((v, i) => v !== b[i])) return false;
            }
            return true;
          });
          candidates.sort((a, b) => String(b.linkedAt || "").localeCompare(String(a.linkedAt || "")));
          pending = candidates[0] || null;
        }
        return {
          project: { code: project.code, name: project.name },
          binding: binding ? { ...binding } : null,
          pending: pending ? { sessionId: pending.sessionId, title: pending.title || actionTitleOf(kind, project.code, cfg) } : null
        };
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
      const title = actionTitleOf(kind, project.code, cfg);
      const action = {
        kind, taskCode: cfg.taskCode, reviewCode: cfg.reviewCode,
        docCodes: cfg.docCodes, sessionIds: cfg.inputSessionIds,
        startMode, label: actionLabel(kind, cfg.taskCode)
      };
      if (snap.pending) {
        await withStore(file, (store) => {
          const rec = (store.projectSessions || []).find((s) => s.sessionId === snap.pending.sessionId) || null;
          if (rec && rec.state === "pending") { rec.startMode = startMode; rec.updatedAt = nowIso(); }
        });
        actionIndexInvalidate();
        let started = false;
        let startError = null;
        if (startMode === "auto") {
          const act = await activateSessionAction(snap.pending.sessionId, "reuse");
          const wake = await wakeSessionAction(snap.pending.sessionId, { ...action, docCodes: cfg.docCodes }, {
            userText: actionMessageOf(kind, project.code, { ...cfg, reviewCode: cfg.reviewCode || (act && act.reviewCode) || "" })
          });
          started = Boolean(wake.ok);
          startError = wake.ok ? null : wake.error;
        }
        return {
          available: true, sessionId: snap.pending.sessionId, cwd, workspace: wsName, kind,
          title: snap.pending.title, action, startMode, reused: true, started, startError,
          draftPrompt: startMode === "wait" ? extra : ""
        };
      }
      if (!hostInvoke) {
        return { available: false, workspace: wsName, hint: "宿主未提供会话创建接口（typertGateway 不可用）；请在 DSH 会话输入框用动作元素选择" };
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
          available: false, workspace: wsName,
          hint: `宿主创建会话失败：${createError instanceof Error ? createError.message : String(createError)}`
        };
      }
      const sessionId = typeof created.sessionId === "string" ? created.sessionId : "";
      if (!sessionId) return { available: false, workspace: wsName, hint: "宿主新建会话未返回会话 ID" };
      const record = await withStore(file, (store) => {
        const prj = findOr404(store.projects, projectId, "项目");
        if (!Array.isArray(store.projectSessions)) store.projectSessions = [];
        const summary = `（由工作台发起的${actionLabel(kind, cfg.taskCode)}；${startMode === "auto" ? "直接执行" : "等待用户输入"}；配置已锁定）`;
        let rec = store.projectSessions.find((s) => s.projectId === prj.id && s.sessionId === sessionId) || null;
        const createdRecord = !rec;
        if (!rec) {
          rec = {
            id: nextId(store), projectId: prj.id, sessionId, title, deviceName: settings.deviceName,
            kind, summary, decisions: "", outputs: "", refs: [], expectations: [], reviewRefs: [],
            linkedBy: settings.defaultUserId, linkedAt: nowIso(), updatedAt: nowIso(),
            state: "pending", startedAt: null
          };
          store.projectSessions.push(rec);
        }
        rec.cwd = cwd;
        rec.title = title;
        rec.summary = summary;
        rec.state = "pending";
        rec.startedAt = null;
        writeActionFields(rec, cfg);
        if (kind === "execute" && cfg.taskCode) {
          const task = store.tasks.find((t) => t.projectId === prj.id && t.code === cfg.taskCode);
          if (task) {
            if (!Array.isArray(task.sessionIds)) task.sessionIds = [];
            if (!task.sessionIds.includes(sessionId)) task.sessionIds.push(sessionId);
            task.updatedAt = nowIso();
          }
        }
        if (cfg.reviewCode && (kind === "review" || kind === "review-sessions")) {
          const review = (store.reviews || []).find((r) => r.projectId === prj.id && r.code === cfg.reviewCode);
          if (review) {
            if (!Array.isArray(review.reviewSessionIds)) review.reviewSessionIds = [];
            if (!review.reviewSessionIds.includes(sessionId)) review.reviewSessionIds.push(sessionId);
            if (review.status === "requested" && isReviewActive(review)) review.status = "running";
          }
        }
        logActivity(store, {
          projectId: prj.id, userId: settings.defaultUserId,
          entity: "session", entityId: rec.id, action: createdRecord ? "link" : "start",
          summary: `发起${actionLabel(kind, cfg.taskCode)}（工作区 ${wsName}，${startMode === "auto" ? "直接执行" : "等用户输入"}）`
        });
        return { ...rec };
      });
      actionIndexInvalidate();
      let started = false;
      let startError = null;
      if (startMode === "auto") {
        const act = await activateSessionAction(sessionId, "direct");
        const wake = await wakeSessionAction(sessionId, record, {
          userText: actionMessageOf(kind, project.code, { ...cfg, reviewCode: cfg.reviewCode || (act && act.reviewCode) || "" })
        });
        started = Boolean(wake.ok);
        startError = wake.ok ? null : wake.error;
      }
      return {
        available: true, sessionId, cwd, workspace: wsName, kind, title, action, startMode,
        reused: false, started, startError, draftPrompt: startMode === "wait" ? extra : ""
      };
    },
    // 补充会话纪要：只更新从工作台发起且已登记的会话（sessionStart 创建）；不在 agent 中直接发起的会话、不新建记录
    async sessionLink(args) {
      const projectId = Number(args.projectId);
      if (!projectId) fail("缺少项目", 422);
      const summary = String(args.summary ?? "").trim();
      if (!summary) fail("会话纪要不能为空", 422);
      return withStore(file, (store) => {
        const project = findOr404(store.projects, projectId, "项目");
        let sessionId = cleanText(args.sessionId, 120);
        if (!sessionId) fail("缺少会话 id（无法定位当前会话）", 422);
        if (!Array.isArray(store.projectSessions)) store.projectSessions = [];
        const existing = store.projectSessions.find((s) => s.projectId === project.id && s.sessionId === sessionId);
        if (!existing) {
          fail("该会话不是从工作台发起的，不关联到项目（只有从工作台发起的会话才登记纪要）", 409);
        }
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
          expectations,
          reviewRefs: [],
          linkedBy: settings.defaultUserId,
          linkedAt: nowIso(),
          updatedAt: nowIso()
        };
        // 保留登记时的工作台链接信息（linkedAt / reviewRefs）
        const keep = { linkedAt: existing.linkedAt, reviewRefs: existing.reviewRefs || [] };
        Object.assign(existing, record, keep);
        delete existing.mode;
        logActivity(store, {
          projectId: project.id, userId: settings.defaultUserId,
          entity: "session", entityId: existing.id || 0, action: "update",
          summary: `更新会话纪要「${record.title}」`
        });
        return { session: existing, created: false };
      });
    },
    async sessionUnlink(args) {
      const result = await withStore(file, (store) => {
        const id = Number(args.id);
        const target = (store.projectSessions || []).find((s) => s.id === id);
        store.projectSessions = (store.projectSessions || []).filter((s) => s.id !== id);
        if (!target) fail("未找到该会话记录", 404);
        logActivity(store, {
          projectId: target.projectId, userId: settings.defaultUserId,
          entity: "session", entityId: target.id, action: "unlink",
          summary: `移除会话关联「${target.title}」（不删除 DSH 会话）`
        });
        return { removed: id };
      });
      actionIndexInvalidate();
      return result;
    },
    // 批量移除会话纪要关联：ids = 勾选的会话记录 id；all = true = 一键清除当前项目的全部关联。
    // 只删除项目工作台的会话纪要记录，不删除 DSH 会话，不改任务 / 审核中的引用。
    async sessionUnlinkMany(args = {}) {
      const projectId = Number(args.projectId);
      if (!projectId) fail("缺少项目", 422);
      const all = args.all === true;
      const ids = Array.isArray(args.ids)
        ? [...new Set(args.ids.map((x) => Number(x)).filter((x) => Number.isInteger(x) && x > 0))]
        : [];
      if (!all && !ids.length) fail("缺少要移除关联的会话记录", 422);
      const result = await withStore(file, (store) => {
        findOr404(store.projects, projectId, "项目");
        if (!Array.isArray(store.projectSessions)) store.projectSessions = [];
        const targets = store.projectSessions.filter((s) => s.projectId === projectId && (all || ids.includes(s.id)));
        if (targets.length) {
          const removing = new Set(targets.map((s) => s.id));
          store.projectSessions = store.projectSessions.filter((s) => !removing.has(s.id));
          logActivity(store, {
            projectId, userId: settings.defaultUserId,
            entity: "session", entityId: targets[0].id, action: "unlink",
            summary: `${all ? "清除全部" : "批量移除"}会话关联：${targets.length} 条（不删除 DSH 会话）`
          });
        }
        return {
          removed: targets.length,
          remaining: store.projectSessions.filter((s) => s.projectId === projectId).length,
          all
        };
      });
      actionIndexInvalidate();
      return result;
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
        linked: linked ? { title: linked.title, summary: linked.summary, decisions: linked.decisions, outputs: linked.outputs, expectations: linked.expectations || [] } : null,
        hint: "用户消息是要求的来源，助手消息是其承诺 / 决策的补充；无法读取的会话请在报告中显式列出"
      };
    },

    // ---- 审核（先落库 → agent 分析 → 报告 → 自动联动；裁决为人的动作） ----
    async reviewStart(args) {
      const projectId = Number(args.projectId);
      const type = pick(args.type, REVIEW_TYPES, "working-tree");
      const sessionIds = Array.isArray(args.sessionIds) ? args.sessionIds.map((s) => cleanText(s, 120)).filter(Boolean).slice(0, 20) : [];
      const agentSessionId = cleanText(args.sessionId, 120);
      if (type === "sessions" && !sessionIds.length) fail("按会话记录审核至少需要一个会话 id（sessionIds）", 422);
      let cwd = cleanText(args.cwd, 512);
      return withStore(file, async (store) => {
        const project = findOr404(store.projects, projectId, "项目");
        const taskCodeArg = cleanText(args.taskCode, 32).toUpperCase();
        const task = args.taskId
          ? findOr404(store.tasks, args.taskId, "任务")
          : (taskCodeArg ? store.tasks.find((t) => t.projectId === projectId && t.code === taskCodeArg) : null);
        if (!task && taskCodeArg) fail(`未找到要审核的任务 ${taskCodeArg}`, 404);
        if (task && task.projectId !== projectId) fail("任务不属于该项目", 422);
        // 未提交代码有两种口径：带 taskCode/taskId 审核该任务的提交内容；两样都不带 = 审核当前工作区未提交代码（固定范围，不关联任务）。
        if (!task && type !== "working-tree") fail("按会话记录审核需要指定任务（taskCode / taskId）", 422);
        if (task && task.status === "cancelled") fail(`任务 ${task.code} 已取消，无需审核`, 409);
        if (!Array.isArray(store.reviews)) store.reviews = [];
        const sameScope = (r) => r.projectId === projectId && (task ? r.taskId === task.id : !r.taskId);
        // 超时未出结论的审核不再占用「进行中」状态，允许重新发起（落库为 stale，保留历史）
        store.reviews.forEach((r) => {
          if (sameScope(r) && isReviewExpired(r)) r.status = "stale";
        });
        // 当前会话若是工作台发起的审核会话，可把它记入审核记录的 reviewSessionIds（新流程：点击审核只建会话，AI 落库时再关联）
        const sessionRecord = agentSessionId
          ? (store.projectSessions || []).find((s) => s.projectId === projectId && s.sessionId === agentSessionId)
          : null;
        const reviewSession = sessionRecord && (
          ["review", "review-sessions"].includes(sessionRecord.kind)
          || /^审核会话/.test(String(sessionRecord.title || ""))
        ) ? sessionRecord : null;
        // 同一审核对象（任务，或无任务的当前工作区）同一时间只允许一条进行中的审核：
        // 同类型 → 幂等返回并补记当前审核会话；不同类型（含人工审核）→ 拒绝，避免审核中状态互相覆盖
        const existing = store.reviews.find((r) => sameScope(r) && isReviewActive(r));
        if (existing) {
          if (existing.type !== type) {
            const typeLabel = { "working-tree": "未提交代码", sessions: "按会话记录", "commit-range": "提交范围", manual: "人工审核" }[existing.type] || existing.type;
            fail(`该${task ? `任务 ${task.code}` : "审核范围"}已有进行中的审核 ${existing.code}（${typeLabel}），请先完成或关闭后再发起`, 409);
          }
          if (reviewSession) {
            const ids = Array.isArray(existing.reviewSessionIds) ? existing.reviewSessionIds : [];
            if (!ids.includes(agentSessionId)) ids.push(agentSessionId);
            existing.reviewSessionIds = ids;
            if (existing.status === "requested") existing.status = "running";
            if (!Array.isArray(reviewSession.refs)) reviewSession.refs = [];
            if (!reviewSession.refs.includes(existing.code)) reviewSession.refs.push(existing.code);
            reviewSession.updatedAt = nowIso();
          }
          return {
            review: existing, task, created: false,
            hint: `已有进行中的审核 ${existing.code}${reviewSession ? "（已关联当前审核会话）" : ""}，继续分析后用 pm_review_report 提交`
          };
        }
        if (!cwd) {
          const binding = store.bindings.find((b) => b.projectId === projectId);
          cwd = binding ? binding.localPath : "";
        }
        if (!task && !cwd) fail("项目尚未绑定本机工作区，无法审核未提交代码", 409);
        const changeSet = await gitSnapshot(cwd);
        const review = {
          id: nextId(store), projectId,
          code: nextCode(store, projectId, "REV"),
          type, taskId: task ? task.id : null,
          mode: pick(args.mode, MODES, "fix"),
          status: reviewSession || args.createdBy === "agent" ? "running" : "requested",
          verdict: null, conformance: null,
          sessionIds, changeSet,
          reviewSessionIds: reviewSession ? [agentSessionId] : [],
          findings: [], expectations: [], summary: "", specSuggestions: [], decisions: [],
          startedAt: nowIso(), finishedAt: null,
          createdBy: args.createdBy === "agent" ? "agent" : "user"
        };
        store.reviews.push(review);
        if (reviewSession) {
          if (!Array.isArray(reviewSession.refs)) reviewSession.refs = [];
          if (!reviewSession.refs.includes(review.code)) reviewSession.refs.push(review.code);
          reviewSession.updatedAt = nowIso();
        }
        if (task) task.lastReviewId = review.id;
        // 按会话审核不补建会话记录：会话纪要只登记从工作台发起的会话，未登记的 id 仅作为审核依据保留在审核记录里
        logActivity(store, {
          projectId, userId: settings.defaultUserId,
          entity: "review", entityId: review.id, action: "start",
          summary: `发起审核 ${review.code}（${{ "working-tree": "未提交代码", sessions: "按会话记录", "commit-range": "提交范围" }[type]}）→ ${task ? `任务 ${task.code}` : "当前工作区未提交代码（不关联任务）"}${changeSet.available ? `，变更集 ${changeSet.stat}` : ""}`
        });
        const scopeNote = task ? "" : "（固定审核当前未提交代码，不关联任务；不改任务状态）";
        return {
          review, task, created: true,
          hint: changeSet.available
            ? `审核 ${review.code} 已落库${scopeNote}：HEAD ${changeSet.head} · ${changeSet.stat}。${task ? "读取任务说明、交接与改动" : "读取当前工作区改动，重点检查额外问题与整体流程"}后用 pm_review_report 提交结论。`
            : `审核 ${review.code} 已落库${scopeNote}，但变更集快照不可用（${changeSet.error}）：请在报告中注明范围来源（如按文件修改时间）。`
        };
      });
    },
    // 人工审核：不新建会话、不读取 git 变更集；由人在审核页查看任务结果与交接后给出通过 / 不通过
    async reviewManualStart(args) {
      const projectId = Number(args.projectId);
      const taskId = Number(args.taskId);
      if (!projectId || !taskId) fail("缺少项目或任务", 422);
      return withStore(file, (store) => {
        const project = findOr404(store.projects, projectId, "项目");
        const task = taskById(store, taskId);
        if (!task || task.projectId !== projectId) fail("未找到任务", 404);
        if (task.status === "cancelled") fail(`任务 ${task.code} 已取消，无需审核`, 409);
        if (!Array.isArray(store.reviews)) store.reviews = [];
        store.reviews.forEach((r) => {
          if (r.taskId === task.id && isReviewExpired(r)) r.status = "stale";
        });
        const active = store.reviews.find((r) => r.taskId === task.id && isReviewActive(r));
        if (active) {
          if (active.type === MANUAL_REVIEW_TYPE) {
            return { review: active, task, created: false, hint: `人工审核 ${active.code} 已在进行中` };
          }
          fail(`任务 ${task.code} 已有进行中的审核 ${active.code}，请先完成或关闭后再发起人工审核`, 409);
        }
        const review = {
          id: nextId(store), projectId,
          code: nextCode(store, projectId, "REV"),
          type: MANUAL_REVIEW_TYPE, taskId: task.id,
          mode: "fix",
          status: "running", verdict: null, conformance: null,
          sessionIds: [],
          changeSet: { available: false, files: [], head: "", diffHash: "", stat: "", error: "人工审核不读取代码变更集" },
          reviewSessionIds: [],
          findings: [], expectations: [], summary: "", specSuggestions: [], decisions: [],
          startedAt: nowIso(), finishedAt: null,
          createdBy: "user"
        };
        store.reviews.push(review);
        task.lastReviewId = review.id;
        logActivity(store, {
          projectId, userId: settings.defaultUserId,
          entity: "review", entityId: review.id, action: "start",
          summary: `发起人工审核 ${review.code} → 任务 ${task.code}`
        });
        return {
          review, task, created: true,
          hint: `人工审核 ${review.code} 已开始：请查看任务结果与交接，在审核页给出通过 / 不通过结论`
        };
      });
    },
    // 人工审核结论（仅 manual 类型可用）：通过 = 验收通过，任务直接已完成；不通过 → 按项目策略回到进行中
    async reviewManualReport(args) {
      const verdict = args.verdict === "fail" ? "failed" : args.verdict === "pass" ? "passed" : null;
      if (!verdict) fail("人工审核结论必须为 pass 或 fail", 422);
      return withStore(file, (store) => {
        const review = args.id !== undefined
          ? findOr404(store.reviews, args.id, "审核记录")
          : (store.reviews || []).find((r) => r.code === String(args.code || "").trim().toUpperCase() && r.projectId === Number(args.projectId));
        if (!review) fail("未找到审核记录", 404);
        if (review.type !== MANUAL_REVIEW_TYPE) fail(`审核 ${review.code} 不是人工审核记录，不能提交人工审核结论`, 409);
        if (!["requested", "running"].includes(review.status) || review.stale) {
          fail(`审核 ${review.code} 当前状态为 ${review.status}，不能再提交人工审核结论`, 409);
        }
        Object.assign(review, { verdict, status: verdict, summary: "", finishedAt: nowIso() });
        const task = taskById(store, review.taskId);
        const project = store.projects.find((p) => p.id === review.projectId);
        const policy = (project && project.reviewPolicy) || { onSubmit: "suggest", autoReopen: true };
        const hints = [];
        if (task) {
          if (!Array.isArray(task.reviewBlocks)) task.reviewBlocks = [];
          task.reviewBlocks.push({ rev: review.code, at: nowIso(), verdict, summary: "", findings: [] });
          if (verdict === "passed") {
            // 人工审核就是验收：通过后直接完成，不再要求二次「验收通过」
            if (task.status !== "done") task.doneAt = nowIso();
            task.status = "done";
            task.progress = 100;
            hints.push(`人工审核通过：任务 ${task.code} 已验收通过（已完成）`);
          } else if (policy.autoReopen && task.status !== "todo") {
            task.status = "doing";
            hints.push(`人工审核不通过：任务 ${task.code} 已回到进行中`);
          } else {
            hints.push(`人工审核不通过：任务 ${task.code}`);
          }
          task.updatedAt = nowIso();
          task.version += 1;
          recomputeAncestors(store, task.id, settings.defaultUserId);
        }
        logActivity(store, {
          projectId: review.projectId, userId: settings.defaultUserId,
          entity: "review", entityId: review.id, action: verdict === "passed" ? "passed" : "failed",
          summary: `人工审核 ${review.code} ${verdict === "passed" ? "通过" : "不通过"}：${task ? `任务 ${task.code}${verdict === "passed" ? " 验收通过（已完成）" : ""}` : "任务已删除"}`
        });
        return { review, task, hints };
      });
    },
    async reviewReport(args) {
      return withStore(file, (store) => {
        const review = args.id !== undefined
          ? findOr404(store.reviews, args.id, "审核记录")
          : store.reviews.find((r) => r.code === String(args.code || "").trim().toUpperCase() && r.projectId === Number(args.projectId));
        if (!review) fail("未找到审核记录", 404);
        if (review.type === MANUAL_REVIEW_TYPE) fail(`审核 ${review.code} 是人工审核记录，请由人在工作台审核页提交结论`, 409);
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
        } else if (verdict === "passed") {
          hints.push(`审核 ${review.code} 通过：当前未提交改动未发现需修复的问题（未关联任务，不改任务状态）`);
        } else {
          hints.push(`审核 ${review.code} 不通过：请按 findings 修复后重新审核（未关联任务，不改任务状态）`);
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
        const action = pick(args.action, ["accept", "reject", "ignore", "close"], "");
        if (!action) fail("未知裁决类型", 422);
        const note = cleanText(args.note, 1000);
        const task = taskById(store, review.taskId);
        if (!task && (action === "accept" || action === "reject")) fail("未关联任务的审核不支持验收 / 打回任务；请按意见修复后重新审核，或关闭审核记录", 409);
        const by = userLabel(store, settings.defaultUserId);
        const decision = { at: nowIso(), by, action, note };
        const hints = [];
        if (action === "ignore") {
          const finding = (review.findings || []).find((f) => f.id === args.findingId);
          if (!finding) fail("未找到该意见", 404);
          finding.state = "ignored";
          decision.note = finding.title;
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
          summary: `审核 ${review.code} 裁决：${{ accept: "验收通过", reject: "打回", ignore: "忽略意见", close: "关闭" }[action]}${note ? `（${note.slice(0, 80)}）` : ""}`
        });
        return { review, task, hints };
      });
    },
    // ---- 本地仓库：读取改动 / 差异 / 提交记录，选文件提交，分支切换与无冲突合并，推送 / fetch ----
    // 冲突、合并 / 变基 / 遴选进行中时，写操作在 git/index.js 一律拒绝并提示去外部处理
    async gitRepos(args = {}) {
      return withLocalGit(async () => localGit.listRepos(await resolveGitWorkspace(args.projectId)));
    },
    async gitStatus(args = {}) {
      return withLocalGit(async () => localGit.status(await resolveGitWorkspace(args.projectId), String(args.repo ?? "")));
    },
    async gitDiff(args = {}) {
      return withLocalGit(async () => localGit.diff(await resolveGitWorkspace(args.projectId), String(args.repo ?? ""), { path: args.path }));
    },
    async gitLog(args = {}) {
      return withLocalGit(async () => localGit.log(await resolveGitWorkspace(args.projectId), String(args.repo ?? ""), { limit: args.limit }));
    },
    async gitShow(args = {}) {
      return withLocalGit(async () => localGit.showCommit(await resolveGitWorkspace(args.projectId), String(args.repo ?? ""), { hash: args.hash }));
    },
    async gitCommitDiff(args = {}) {
      return withLocalGit(async () => localGit.commitDiff(await resolveGitWorkspace(args.projectId), String(args.repo ?? ""), { hash: args.hash, path: args.path }));
    },
    async gitBranches(args = {}) {
      return withLocalGit(async () => localGit.branches(await resolveGitWorkspace(args.projectId), String(args.repo ?? "")));
    },
    async gitSwitch(args = {}) {
      return withLocalGit(async () => localGit.switchBranch(await resolveGitWorkspace(args.projectId), String(args.repo ?? ""), { branch: args.branch }));
    },
    async gitMerge(args = {}) {
      return withLocalGit(async () => localGit.mergeBranch(await resolveGitWorkspace(args.projectId), String(args.repo ?? ""), { ref: args.ref }));
    },
    async gitCommit(args = {}) {
      return withLocalGit(async () => localGit.commit(await resolveGitWorkspace(args.projectId), String(args.repo ?? ""), { message: args.message, paths: args.paths }));
    },
    async gitPush(args = {}) {
      return withLocalGit(async () => localGit.push(await resolveGitWorkspace(args.projectId), String(args.repo ?? "")));
    },
    async gitFetch(args = {}) {
      return withLocalGit(async () => localGit.fetch(await resolveGitWorkspace(args.projectId), String(args.repo ?? "")));
    },

    // 把 running 超时的审核标记为 stale（只读列表里已按时间推导 stale，这里用于显式落库）
    async reviewExpire(args) {
      return withStore(file, (store) => {
        const changed = [];
        for (const r of store.reviews || []) {
          if (r.projectId !== Number(args.projectId) && args.projectId) continue;
          if (r.type === MANUAL_REVIEW_TYPE) continue;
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

    // 当前会话定位：只用 exec.agent.id（当前执行会话），不再从工作区最近会话里猜
    async currentSession(exec) {
      const sessionId = resolveSessionIdFromExec(exec);
      return { sessionId, resolvedBy: sessionId ? "exec" : null };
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
      case "doc.restore": return service.docRestore(args);
      case "doc.purge": return service.docPurge(args);
      case "doc.revisions": return service.docRevisions(args);
      case "doc.rollback": return service.docRollback(args);
      case "doc.referenceList": return service.docReferenceList(args);
      case "task.create": return service.taskCreate(args);
      case "task.update": return service.taskUpdate(args);
      case "task.subtasks.create": return service.taskCreateSubtasks(args);
      case "task.delete": return service.taskDelete(args);
      case "task.handoff": return service.taskHandoff(args);
      case "task.respond": return service.taskRespond(args);
      // 回答已由工作台直接发回原执行会话
      case "task.answer.sent": return service.taskAnswersSent(args);
      case "task.answer.dispatch": return service.taskAnswerDispatch(args);
      case "locate": return service.locate(args);
      case "dsh.workspace.list": return service.dshWorkspaces();
      case "session.unlink": return service.sessionUnlink(args);
      case "session.unlinkMany": return service.sessionUnlinkMany(args);
      case "session.start": return service.sessionStart(args);
      case "session.action.context": return service.sessionActionContext(args);
      case "session.action.set": return service.sessionActionSet(args);
      case "session.action.continue": return service.sessionActionContinue(args);
      case "session.read": return service.sessionRead(args);
      case "review.start": return service.reviewStart(args);
      case "review.manualStart": return service.reviewManualStart(args);
      case "review.manualReport": return service.reviewManualReport(args);
      case "review.report": return service.reviewReport(args);
      case "review.decide": return service.reviewDecide(args);
      case "review.expire": return service.reviewExpire(args);
      case "git.repos": return service.gitRepos(args);
      case "git.status": return service.gitStatus(args);
      case "git.diff": return service.gitDiff(args);
      case "git.log": return service.gitLog(args);
      case "git.show": return service.gitShow(args);
      case "git.commitDiff": return service.gitCommitDiff(args);
      case "git.branches": return service.gitBranches(args);
      case "git.switch": return service.gitSwitch(args);
      case "git.merge": return service.gitMerge(args);
      case "git.commit": return service.gitCommit(args);
      case "git.push": return service.gitPush(args);
      case "git.fetch": return service.gitFetch(args);
      default:
        throw new PsError(`未知操作：${cleanText(method, 60)}`, 404);
    }
  };
}

// ---- Agent 技能（由插件注册为运行时技能；模型按 description / whenToUse 自动加载，无需每次指定） ----
const PROMPT_SECTION_TEXT = [
  "项目工作台（dsh-project-sync）：当前工作区若已绑定项目，开始工作前先调用 pm_get_context（含文档清单、主任务 / 子任务与进度汇总、可开工 / 被阻塞任务、未关闭审核）。",
  "可用技能（按需自动加载）：pm-task（创建任务）· pm-subtask（按需创建子任务）· pm-doc（文档撰写）· pm-execute（执行任务）· pm-review-diff（审核未提交代码）· pm-review-sessions（按会话记录审核）。",
  "规则：每个项目固定有一篇概览文档（保持简短：简介 / 规则 / 文档索引），其他文档没有分类、格式自由，分两种形态：业务规则型主题文档可用双文本——content 是业务正文（默认阅读），可选的 implContent 是实现链路附卷（AI / 开发按需读，pm_get_doc(code, withImpl: true)）；规范 / 维护 / 纯 AI 索引类文档保持单文本。业务正文不写类名、方法名、表名、接口路径与源码索引，只讲角色、规则、计算（含算例）、边界与待确认；链路附卷写入口 / 调用链 / 表 / 源码索引与实现风险，不抄业务规则。没有需求 / 模块 / 阶段；任务创建以沟通为主，由 agent 经 pm_create_task 落库（只写标题 + 说明，不选流程；说明用轻量 Markdown 短模板：引用块写「**目标**：一句话」，**重点** 1–3 条、`**范围**`、`**验收**` 用 `- [ ]` 清单，不写 HTML），执行 / 审核按需发起；大任务由 agent 在任务沟通或执行会话中按需提出子任务拆分并用 pm_create_subtasks 落库，子任务直接生效并可执行（不单独显示在任务列表；列表与其他任务同款行布局，含子任务的行内带「含子任务」标识，点击展开进度看板与子任务列表，主任务状态与平均推进由子任务汇总；顶部可按全部 / 普通任务 / 存在子任务筛选）；任务完成须由用户在工作台点「完成」确认（agent 不得置 done）；文档正文由 agent 沟通后总结并通过 pm_update_doc 写入（新文档也由 agent 经 pm_update_doc 新建）；审核会话必须新建、不得续用任务会话；点「审核」只新建独立审核会话，首次直接执行或用户首条消息发送时由插件自动落库审核记录并把关联任务置为审核中（不再由 AI 负责），AI 直接读取当前审核记录开始分析；人工审核不建会话，由人在工作台审核页查看任务结果后直接点通过 / 不通过（通过即验收完成、任务直接完成，不通过按策略回到进行中）；用户消息里的 [[DOC-xxx]] 是项目工作台文档引用（不是工作区文件路径），用 pm_get_doc(code) 按需读取当前正文。会话纪要登记从工作台发起或在输入框动作元素里指定过动作的会话；动作配置（类型、目标、流程文件）由插件按会话直接注入，不在用户消息里，无需用户重复说明；直接在 agent 中发起且未指定动作的会话不关联、不要补登记（pm_link_session 会自动跳过），不需要查询工作区的会话记录。执行任务的认领 / 进行中同样由插件在首次直接执行或用户首条消息时自动完成，若 pm_get_context 显示任务仍为待开始或被阻塞，再按流程兜底。"
].join("\n");

const SKILLS = [
  {
    name: "pm-task",
    description: "项目工作台·任务创建：与用户沟通把要做的事整理成任务（只写标题 + 说明），用 pm_create_task 落库；不选优先级 / 执行 / 审核 / 子任务流程，完成由用户在工作台点「完成」确认。",
    whenToUse: "用户想新建 / 记录任务（如「建个任务」「记一下要做的」「整理成任务」），或从任务页点「新建」发起任务沟通会话。",
    source: "runtime",
    content: [
      "# pm-task · 任务创建（和 agent 沟通）",
      "",
      "目标：把用户要做的事聊清楚，总结成任务并落库；创建任务不在本会话里开始执行。若要做的事明显是大任务，可在同一会话里先提出子任务拆分建议，用户确认后按 pm-subtask 创建子任务（直接生效）。",
      "",
      "## 步骤",
      "1. `pm_get_context`：读项目现有任务与文档清单，避免重复建任务。",
      "2. 明确目标、范围、验收要点 / 完成标准（一次 2–4 个关键点）：先从用户消息、项目文档和工作区材料中提取；材料不足或信息有歧义时再问，不要编造。",
      "3. 整理任务清单：每条只有标题 + 说明（按下文「任务说明格式」写，轻量 Markdown）；有明确先后依赖时才写 dependsOn（填已有任务编号，如 TASK-003）。",
      "4. 信息明确时直接整理标题 + 说明并调用 `pm_create_task` 落库（可一次多条），不必再问「要不要创建」；仅在关键信息缺失、范围有歧义或拟一次创建多条时，先向用户确认清单。落库后汇报任务编号。",
      "5. 如任务需要拆成子任务：在当前会话里向用户说明子任务、依赖顺序与冲突点，用户确认后按 pm-subtask 调用 `pm_create_subtasks(parentCode, items, note?)` 落库；子任务直接生效、可按依赖执行，不单独显示在任务列表，收在主任务行内「含子任务」标识的展开面板（进度看板 + 子任务列表）。不要另起会话，也不要重复创建同一主任务的子任务。",
      "6. 不在这个会话里开始执行任务；需要执行时由用户在任务页点「执行」新建执行会话。",
      "7. 收尾：`pm_link_session(summary, decisions, outputs)`（仅更新从工作台发起的会话纪要；直接在 agent 中发起的会话自动跳过）。",
      "",
      "## 任务说明格式（短，轻量 Markdown，不写 HTML）",
      "> **目标**：一句话说清做什么、达到什么结果。",
      "",
      "**重点**",
      "- 最关键的口径 / 限制 / 取舍（1–3 条，关键词加粗）",
      "",
      "**范围**",
      "- 要做什么 / 不做什么",
      "",
      "**验收**",
      "- [ ] 可检查的完成标准（2–4 条）",
      "",
      "可省略不适用的小节；需要背景时在「目标」后加一段「背景」（只写理解所需的一两句）。细节、代码路径、数据现状放项目文档并用 [[DOC-xxx]] 引用，不要堆在说明里。",
      "",
      "## 规则",
      "- 创建任务只填标题与说明：不问优先级、负责人、工时，也不在创建时选执行 / 审核 / 子任务流程。",
      "- 子任务必须由 agent 在用户确认后调用 `pm_create_subtasks` 创建，不能只写在聊天里；小任务不要拆；子任务直接生效，主任务进度/状态由子任务自动汇总。",
      "- 不得替用户把任务置为已完成（done）：简单任务改完即可，也由用户在工作台点「完成」确认。"
    ].join("\n")
  },
  {
    name: "pm-subtask",
    description: "项目工作台·子任务创建：在任务沟通 / 执行会话中发现大任务需要拆分时，先提出子任务清单、说明与依赖顺序并经用户确认，再用 pm_create_subtasks 落库；子任务直接生效并按依赖排队执行，不单独显示在任务列表，收在主任务行「含子任务」标识点击展开的面板（进度看板 + 子任务列表），操作与主任务一致。",
    whenToUse: "用户在会话中要求把某个主任务拆成子任务 / 拆分任务 / 拆子任务，或 agent 在任务沟通 / 执行过程中发现任务范围过大、应拆成多个可独立验证的子任务。",
    source: "runtime",
    content: [
      "# pm-subtask · 会话内按需创建子任务",
      "",
      "目标：只对少数大任务拆分子任务；工作台没有单独的「拆分设计」按钮或拆分会话，直接在**当前会话**里与用户确认并落库。子任务创建后直接生效、可按依赖领取执行，不单独显示在任务列表；任务列表与其他任务同款行布局，含子任务的行内带「含子任务」标识，点击展开进度看板 + 子任务列表（操作方式与主任务一致）。小任务不要拆。",
      "",
      "## 步骤",
      "1. `pm_get_context` 与 `pm_get_doc`：读目标任务的说明、交接记录、概览文档规则与其他文档，理解任务范围。",
      "2. 判断是否需要拆：普通小任务直接执行，不需要拆；只有范围大、可拆成多个可独立验证步骤的主任务才拆（一般 2–8 个子任务）。子任务只挂在主任务下（最多两级）。",
      "3. 在当前会话里向用户说明子任务拆分建议：按可独立交付验证的步骤拆成子任务，逐个写清标题、说明（按 pm-task 的「任务说明格式」，可省背景）、依赖顺序；写清并发 / 顺序 / 冲突调整。得到用户确认后再落库。",
      "4. 调用 `pm_create_subtasks(parentCode, items, note?)` 一次落库：items 每行「标题 | 说明 | 依赖子任务标题」或对象数组 {title, detail, dependsOn, priority, estHours}。子任务直接生效、可按依赖领取；同一主任务只保留一批子任务，成功创建后不要重复调用。",
      "5. 汇报创建的子任务编号与依赖顺序；不替用户把子任务置 done（完成由用户在子任务行点「完成」确认）。需要执行某个可开工子任务时，由用户点「执行」或另起执行会话。",
      "6. 如主任务已有子任务，需要调整时直接操作现有子任务（认领 / 更新 / 删除），不要重复创建整批。",
      "7. 收尾：`pm_link_session(summary, decisions, outputs)`（仅更新从工作台发起的会话纪要；直接在 agent 中发起的会话自动跳过）。",
      "",
      "## 规则",
      "- 子任务在当前会话中提出并落库，不新建专门会话；子任务创建后直接生效，主任务的状态 / 进度（平均推进）由子任务实时汇总。",
      "- 不按前端 / 后端机械拆层；按可交付、可验证的步骤拆。",
      "- 子任务说明同样用轻量 Markdown 短模板（> **目标**、**重点**、**范围**、**验收** 清单），不写 HTML。",
      "- 大部分普通任务不拆子任务，直接走 pm-execute 执行流程。"
    ].join("\n")
  },
  {
    name: "pm-doc",
    description: "项目工作台·文档撰写：与用户沟通澄清要点后，由 agent 总结成 Markdown 并用 pm_update_doc 写入（自动留版）；一次可沟通一篇或多篇目标文档。项目固定一篇概览文档保持简短（简介 / 规则 / 文档索引），细节放到其他文档；文档没有分类，业务规则型主题文档可用双文本（业务正文 content + 实现链路附卷 implContent），规范 / 维护 / AI 索引类保持单文本。",
    whenToUse: "用户要写 / 改项目工作台里的一篇或多篇文档正文（概览文档或任意 DOC-xxx），或说「初始化项目介绍」「一起更新 DOC-xxx 和 DOC-yyy」。",
    source: "runtime",
    content: [
      "# pm-doc · 文档撰写流程",
      "",
      "目标：正文由 agent 在与用户沟通后总结写入；用户只补充信息与确认方向，不直接手写正文。",
      "范围：提示词中列出的每篇目标文档（可能一篇或多篇）；多篇时逐篇读取、逐篇写入并汇报。",
      "",
      "## 步骤",
      "1. `pm_get_context` 与 `pm_get_doc(code)`：读文档清单；对提示词列出的每篇目标文档逐篇读取当前正文（含版本与 `hasImpl`），确认目标文档编号（概览文档可用 `overview`）。",
      "2. 明确范围：只更新提示词列出的目标文档（一篇或多篇），**不要**额外创建任务、子任务或模块，也不要擅自改动未列出的文档；多篇之间需要联动时先向用户确认。",
      "3. 先判断每篇的文档形态，不强制双文本：",
      "   - **双文本**（业务规则型主题文档，如营销规则、订单与支付规则）：`content` 写业务正文，`implContent` 写实现链路附卷。",
      "   - **单文本**（后端开发规范、部署、排查 / 维护 SOP、仓库地图 / 架构地图这类 AI 索引或开发参考）：只写 `content`，不要为凑格式拆附卷。",
      "   - **概览文档**（`overview`，项目固定一篇）始终单文本并保持简短：项目简介、项目整体规则、文档索引（其他文档名称 + 用途 / 读者 + 形态：双文本 / 单文本）；细节放进对应子文档，不要堆进概览。",
      "   - 判断标准：不看代码的人（产品 / 运营 / 测试）要拿它拍板、验收吗？要 → 业务正文必须独立成立；改代码 / 排查还需要“从哪下手”吗？需要 → 才加实现链路附卷。",
      "4. 双文本的收录边界（必须遵守）：",
      "   - **业务正文 content**：读者是产品 / 运营 / 测试 / 业务开发。写清业务对象、角色与权限、配置规则、**计算公式（含数字算例）**、门槛 / 上限 / 叠加顺序、状态与时间 / 生命周期、回退与例外、业务待确认。**不写**类名、方法名、表名、接口路径、源码字段名与源码索引；用业务术语（“折扣券 9 折”，不是 `discountRate`）。",
      "   - **实现链路 implContent**：读者是 AI / 开发 / 排查。写代码入口、调用链、接口、类、表 / 字段、事务 / 锁 / 异步 / 定时任务、源码索引、实现风险（并发、幂等、权限、精度）。不重复抄业务规则全文，需要时写“口径见业务正文 §x”。",
      "   - 业务口径与代码实现不一致时：业务正文写已确认口径，不确定的标「待确认」；实现链路写当前实现与差异；不要把“现在代码怎么做”写成业务规则。",
      "5. 写入：对每篇需要修改的目标文档逐一调用 `pm_update_doc(code, ...)`：`content` / `append` 改业务正文，`implContent` / `implAppend` 改实现链路附卷（不传不改；`implContent: \"\"` 清空附卷，文档回到单文本）。自动留版，两个正文同版保存；可同时更新 `title / status`。某篇确认无需改动时明确说明，不要为凑数重写。",
      "6. 读取与新建：默认 `pm_get_doc(code)` 只返回业务正文，需要实现链路时再传 `withImpl: true`；清单里的 `hasImpl` 表示是否有附卷。需要新文档时用 `pm_update_doc(code: \"new\", title, content, implContent?)` 新建（工作台不提供新建文档按钮）。",
      "7. 向用户逐篇汇报改了哪些内容（写清改的是业务正文还是实现链路）与版本号；仍不确定的信息标「待确认」并继续提问。",
      "8. 收尾：`pm_link_session(summary, decisions, outputs)`（仅更新从工作台发起的会话纪要；直接在 agent 中发起的会话自动跳过）。",
      "",
      "## 规则",
      "- 多篇文档会话：以提示词列出的文档为全部范围，逐篇读取、写入并留版，不漏写，也不把内容写到范围之外的文档。",
      "- 不编造事实；信息不足先提问，写入前可先给提纲让用户确认。",
      "- 正文写入必须走 `pm_update_doc`（留版），不要只把正文贴在聊天里。",
      "- 双文本不是所有文档的格式：规范 / 维护 / AI 索引类保持单文本，不要擅自给单文本文档添加附卷。",
      "- 实现变了但业务规则不变：只改 `implContent`；业务规则变了：同步核对 `implContent` 是否需要跟着改。",
      "- 用户要从工作区生成整套项目文档（概览 + 多个子文档）时，按 `playbooks/docs-init.md` 的流程执行。",
      "- 不要在文档会话里调用创建任务 / 子任务工具。"
    ].join("\n")
  },
  {
    name: "pm-execute",
    description: "项目工作台·执行任务：领取可开工任务，先读任务说明、概览规则与其他文档再实现，写简短的「结果卡」（状态 / 结论 / 要点 / 待选择 / 待提供）并把任务推进到待审核；审核由工作台任务页另行新建审核会话完成。",
    whenToUse: "用户或工作台要求「执行任务 TASK-xxx」「继续上次任务」「修一下这个报错」。",
    source: "runtime",
    content: [
      "# pm-execute · 执行任务流程",
      "",
      "## 步骤",
      "1. `pm_get_context`（续作指定任务时传 `taskCode`，读取该任务完整 `responses`）：看 readyTasks（依赖已满足、可开工的主任务或子任务）、blockedTasks 与用户已提交的选择 / 补充数据；确定要做的任务（用户指定优先）。",
      "2. 读上下文：任务说明、最近结果（handoff）与 `responses`、概览规则（`pm_get_doc(code: \"overview\")`）及其他相关文档（按需读取）。文档默认只返回业务正文；需要定位代码 / 改实现时再 `pm_get_doc(code, withImpl: true)` 读实现链路附卷。",
      "3. 任务认领 / 置进行中通常已由插件在首次直接执行或首条用户消息时自动完成；先 `pm_get_context` 查看任务状态，若仍为待开始（todo）再调用 `pm_update_task(code, claim: true)` 兜底；被依赖阻塞的主任务/子任务、或包含子任务的主任务会被工具拒绝——不要强行领取，改为认领可开工的子任务。",
      "4. 按任务要求实现；进度用 `pm_update_task(progress)` 更新。如发现任务其实很大需要拆成子任务：停下当前执行，在会话里说明原因并给出子任务拆分建议（子任务 / 依赖顺序 / 冲突）；用户确认后按 pm-subtask 调用 `pm_create_subtasks` 落库。子任务直接生效、可按依赖执行，不单独显示在任务列表（收在主任务行「含子任务」标识的展开面板）；不要继续按原任务执行，也不要自行开始子任务。",
      "5. 写结果：`pm_handoff` 或 `pm_update_task(handoff)`，用简短的「结果卡」——无内容的段省略，结论一句话，要点 ≤5 条（不贴大段日志）：",
      "   ```",
      "   状态：完成 | 待处理 | 阻塞",
      "   结论：一句话说清结果",
      "   要点：",
      "   - 交付 / 证据 / 影响",
      "   待选择：",
      "   - 问题？选项：A. xx | B. xx",
      "   待选择（可多选）：",
      "   - 问题？选项：A. xx | B. xx | C. xx",
      "   待提供：",
      "   - 缺少的数据（说明用途 / 格式，如 SQL 结果、日志）",
      "   ```",
      "   单选写「待选择」，多选写「待选择（可多选）」；有「待选择 / 待提供」时状态写「待处理」并停下，等用户在工作台任务详情作答；`pm_get_context(taskCode)` 的 `responses` 会带回答案，再按答案继续。",
      "6. 完成后 `pm_update_task(status: review)` 标记待审核并停止。状态「完成」只表示你认为做完，任务完成仍由用户点「完成」确认；**不要**在同一会话里发起审核——用户会在任务页点「审核」新建独立审核会话（或点「人工审核」由人查看结果）。",
      "7. 收尾：`pm_link_session(summary, decisions, outputs)`（仅更新从工作台发起的会话纪要；直接在 agent 中发起的会话自动跳过）。",
      "",
      "## 规则",
      "- 不得自行把任务置 done（done 由用户在审核 / 验收确认）。",
      "- 执行会话不写审核报告；审核必须由新的审核会话完成。",
      "- 子任务只在当前会话中提出、经用户确认后通过 `pm_create_subtasks` 创建并直接生效；不另起会话，同一主任务不要重复创建子任务。主任务状态与进度由子任务自动汇总，不能直接认领或手改。",
      "- 其他文档按需读取，不要一次性通读全部文档；先读业务正文，动代码时再读实现链路附卷。"
    ].join("\n")
  },
  {
    name: "pm-review-diff",
    description: "项目工作台·审核未提交代码：在独立新建的审核会话中，先确认审核记录与变更集快照，再读取 git 改动与项目规则，重点检查当前改动是否引入额外问题、整体流程是否正常，按五维清单输出 findings 与结论；关联任务时同时核对任务说明与交接。",
    whenToUse: "用户从审核页点「审核改动」、从任务页点「审核」新建了审核会话，或要「审核当前改动 / 审查未提交代码 / 看看这次改动有没有问题」。",
    source: "runtime",
    content: [
      "# pm-review-diff · 未提交代码审核",
      "",
      "## 审核对象",
      "- 审核记录未关联任务（审核页「审核改动」固定入口）：审核对象固定为当前工作区未提交的代码改动（已暂存 / 未暂存 / 未跟踪），不做任务验收、不改任务状态。核心只回答两件事：① 这些改动是否引入了额外的问题；② 改动后的整体流程是否正常。",
      "- 审核记录关联任务（任务页「审核」）：审核该任务的提交内容，重点仍是额外问题与整体流程，另外逐点核对任务说明与交接。",
      "",
      "## 步骤",
      "1. **审核记录已由插件在会话开始时自动落库 / 关联**：先用 `pm_get_context`（关联任务时传 taskCode；审核改动按当前工作区的进行中审核）读取当前审核记录、变更集快照与状态，再开始分析。若看不到进行中的审核记录（插件未能落库），才调用 `pm_review_start(type: \"working-tree\", taskCode)`（任务审核）或 `pm_review_start(type: \"working-tree\")`（审核页「审核改动」，不关联任务）兜底；同一任务 / 范围已有进行中的审核会直接沿用，不得重复新建。",
      "2. 读取依据：项目概览与规则（`pm_get_doc(code: \"overview\")`）、相关文档；关联任务时再读任务说明、交接记录和关联执行会话纪要。",
      "3. 读取全部改动：用 shell 执行 `git status --porcelain`、`git diff HEAD`（含已暂存与未暂存的改动），逐个读取未跟踪文件；核对范围与快照一致，按需展开被改文件的上下文，不能只看 diff 片段。快照不可用时在报告中注明范围来源。",
      "4. 必查一 · 额外问题：这些改动是否夹带无关 / 顺手 / 误改 / 调试残留 / 未完成实现；是否漏改成对出现的代码（类型、调用方、导入导出、配置、校验、清理、文档）；是否引入或暴露缺陷、回归、边界与异常处理缺失、安全、性能、兼容性问题。",
      "5. 必查二 · 整体流程：从受影响入口沿完整链路核到结果——入口 / 触发 → 调用链 → 数据、接口 / RPC、存储、状态 → 回显与错误反馈；检查前后端、插件与宿主、工具与界面、流程分支和异常路径是否衔接正常，有无断链、状态不同步或副作用。能在当前环境执行的测试、构建或静态检查要实际执行并记录结果；无法执行就明说，不臆造。",
      "6. 五维清单归类（findings 的 category 用）：① 范围 scope；② 符合度 conformance（关联任务时核对任务说明 / 交接每一点）；③ 规则 spec-violation（项目规则）；④ 质量 bug / security / performance / style；⑤ 文档 docs。",
      "7. `pm_review_report(code: \"REV-xxx\", verdict: pass|fail, conformance, findings, summary)`：findings 每条含 severity(blocker|major|minor|info)、category、file / line、title、detail、suggestion；summary 先给结论，再分别写清「额外问题」「整体流程」（有关键证据 / 已执行的验证）与修复建议。",
      "8. 按返回 hints 处理：关联任务的审核，通过 → 任务进入 / 保持待验收，不通过 → 任务回到进行中；未关联任务的审核只留档，不改任务状态。两类审核都不要替人验收。",
      "",
      "## 规则",
      "- 审核会话独立新建：不得要求用户回到任务执行会话继续，也不依赖任务会话上下文。",
      "- 不得先分析后落库；不得臆造文件、行号、测试结果；无 git 环境或快照不可用要明示。",
      "- 未关联任务的审核：不改任务说明 / 状态、不写任务交接，结论只通过 pm_review_report 留档；风格偏好最多标 minor / info，不把猜测写成 blocker。"
    ].join("\n")
  },
  {
    name: "pm-review-sessions",
    description: "项目工作台·按任务执行记录审核：在独立新建的审核会话中，读取任务执行会话内容抽取要求清单，逐条核对改动是否满足并给出证据。",
    whenToUse: "审核记录类型为 sessions（按会话记录审核任务执行结果）。",
    source: "runtime",
    content: [
      "# pm-review-sessions · 按会话记录审核",
      "",
      "## 步骤",
      "1. **审核记录已由插件在会话开始时自动落库 / 关联**（type: sessions）：先用 `pm_get_context` 读取当前审核记录里的 sessionIds 与变更集快照，再开始分析；若看不到进行中的审核记录（插件未能落库），才调用 `pm_review_start(type: sessions, taskCode, sessionIds)` 兜底，不重复新建。",
      "2. 对每个会话 `pm_session_read(sessionId)`：有界读取用户 / 助手消息与已关联纪要；读取失败的会话必须在报告中显式列出。",
      "3. 抽取「要求清单（expectations）」：用户消息优先，助手承诺 / 决策作为补充；每条标注来源（sessionId、角色、序号）。",
      "4. 读取改动（git status / diff）与任务说明、文档规则，逐条判定 met | partial | unmet | n/a，给出证据（文件 / 行 / 说明）；再按 pm-review-diff 的五维清单补充 findings。",
      "5. `pm_review_report(code, verdict, conformance, expectations, findings, summary)`：报告会写回相关会话纪要的 outputs 与任务描述。",
      "6. 不得替人验收；冲突的要求在报告中显式指出，交用户裁决。"
    ].join("\n")
  }
];

// ---- /pm 斜杠命令：先做确定性落库，再把启动提示交给 agent（followup 或新建独立会话） ----
const PM_HELP = [
  "/pm context — 项目上下文摘要（文档、主任务 / 子任务、可开工 / 被阻塞任务、未关闭审核）",
  "/pm doc [DOC] — 与 agent 沟通并由 agent 总结写入文档正文（默认概览文档）",
  "/pm execute [TASK] — 领取并执行任务（agent）",
  "/pm review [TASK|REV] — 新建独立审核会话（AI 在会话内先落库并置为审核中再开始审核；REV 沿用已有审核记录）",
  "/pm review-sessions <会话id…> — 新建独立审核会话，按会话记录审核任务",
  "/pm handoff <TASK> <文本> — 写交接（直接落库）"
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
        `项目 ${project.code}「${project.name}」`,
        `文档：${b.docs.map((d) => `${d.code} ${d.title}`).join("、") || "无"}`,
        `主任务：${b.tasks.filter((t) => !t.parentTaskId && t.status !== "cancelled").length} 个 · 子任务：${b.tasks.filter((t) => t.parentTaskId && t.status !== "cancelled").length} 个（状态与进度由子任务自动汇总）`,
        `可开工任务：${b.summary.readyTasks.join(", ") || "无"}`,
        `被阻塞：${b.summary.blockedTasks.map((x) => `${x.code}←${x.blockedBy.join("/")}`).join(", ") || "无"}`,
        `未关闭审核：${b.summary.openReviews.map((x) => `${x.code}:${x.status}`).join(", ") || "无"}`
      ];
      return ok(lines.join("\n"));
    }
    case "doc": {
      const bundle = await service.projectOpen({ id: project.id });
      const wanted = argText || "overview";
      const doc = /^overview$/i.test(wanted)
        ? bundle.docs.find((d) => d.isOverview)
        : bundle.docs.find((d) => d.code === wanted.toUpperCase());
      if (!doc) return err(`未找到文档 ${wanted}（用法：/pm doc DOC-001，默认概览文档）`);
      const started = follow(`请按 pm-doc 技能撰写文档 ${doc.code}「${doc.title}」：先 pm_get_doc(code: "${doc.code}") 读当前正文，围绕要写的内容向我提问确认，再总结成 Markdown 用 pm_update_doc(code: "${doc.code}", content) 整篇写入并汇报版本。只更新文档，不要创建任务或子任务。`);
      return ok(started ? `已交给 agent 处理文档 ${doc.code}：沟通后由 agent 总结写入正文（自动留版）。` : "agent 不可用。");
    }
    case "execute": {
      const started = follow(`按 pm-execute 技能执行${argText ? ` 任务 ${argText}` : "下一个可开工任务"}：先 pm_get_context 读取任务说明、交接与项目文档，再认领、实现、写交接，完成后把状态置为 review 并停止（审核由任务页另行新建审核会话）。`);
      return ok(started ? "已启动 agent（pm-execute）。" : "agent 不可用。");
    }
    case "review": {
      const bundle = await service.projectOpen({ id: project.id });
      if (/^REV-\d+$/i.test(argText)) {
        const current = bundle.reviews.find((r) => r.code === argText.toUpperCase());
        if (!current) return err(`未找到审核 ${argText}`);
        if (current.type === MANUAL_REVIEW_TYPE) return err(`审核 ${current.code} 是人工审核，请在工作台审核页查看任务结果并提交结论，不需要发起会话`);
        const existingSessions = linkedReviewSessionIds(current, bundle.sessions);
        if (isReviewActive(current) && existingSessions.length) {
          return ok(`审核 ${current.code} 已在进行中，审核会话 ${existingSessions[existingSessions.length - 1]} 已存在；请在左侧工作区打开该会话继续，不会重复新建。`);
        }
        // 旧记录（已有 REV）沿用：补建 / 打开已有审核记录的会话
        const started = await service.sessionStart({
          projectId: project.id, kind: current.type === "sessions" ? "review-sessions" : "review",
          reviewCode: current.code, taskCode: current.taskCode || "", sessionIds: current.sessionIds || [], startMode: "wait"
        });
        return ok(started && started.available
          ? (started.started === false && started.startError
            ? `审核 ${current.code} 的独立审核会话（${started.sessionId}）已就绪，但自动启动失败：${started.startError}；请打开该会话发送消息继续。`
            : `审核 ${current.code} 的独立审核会话（${started.sessionId}）已开始。`)
          : `审核 ${current.code} 已落库；请在工作台审核页点「发起审核会话」新建独立审核会话。`);
      }
      const task = argText
        ? bundle.tasks.find((t) => t.code === argText.toUpperCase())
        : (bundle.tasks.find((t) => t.status === "review")
          || bundle.tasks.find((t) => t.status === "doing")
          || (bundle.summary.readyTasks.length ? bundle.tasks.find((t) => t.code === bundle.summary.readyTasks[0]) : null));
      if (!task) return err("没有可审核的任务：请指定任务编号，如 /pm review TASK-005");
      if (task.activeReview) return ok(`任务 ${task.code} 已有进行中的审核 ${task.activeReview.code}；请在审核页查看，不会重复新建。`);
      // 新流程：只新建独立审核会话；首次直接执行 / 用户首条消息时由插件落库审核记录并置审核中
      const started = await service.sessionStart({ projectId: project.id, kind: "review", taskCode: task.code, startMode: "wait" });
      return ok(started && started.available
        ? (started.started === false && started.startError
          ? `独立审核会话（${started.sessionId}）已就绪，但自动启动失败：${started.startError}；请打开并发送消息继续。`
          : (started.reused
            ? `已复用待发送的审核会话（${started.sessionId}）并开始审核。`
            : `已新建独立审核会话（${started.sessionId}）并开始审核，任务 ${task.code} 已置为审核中。`))
        : "请在工作台任务页点「审核」新建独立审核会话。");
    }
    case "review-sessions": {
      const ids = rest.filter(Boolean);
      if (!ids.length) return err("用法：/pm review-sessions <会话id…>（可在工作台「会话」页多选后发起）");
      const bundle = await service.projectOpen({ id: project.id });
      const task = bundle.tasks.find((t) => t.status === "review") || bundle.tasks.find((t) => t.status === "doing") || bundle.tasks.find((t) => !["done", "cancelled"].includes(t.status) && (t.progress || 0) > 0);
      if (!task) return err("没有可审核的任务：请先认领并开始一个任务");
      if (task.activeReview) return ok(`任务 ${task.code} 已有进行中的审核 ${task.activeReview.code}；请在审核页查看，不会重复新建。`);
      const started = await service.sessionStart({ projectId: project.id, kind: "review-sessions", taskCode: task.code, sessionIds: ids, startMode: "wait" });
      return ok(started && started.available
        ? (started.started === false && started.startError
          ? `独立审核会话（${started.sessionId}）已就绪，但自动启动失败：${started.startError}；请打开并发送消息继续。`
          : (started.reused
            ? `已复用待发送的审核会话（${started.sessionId}）并开始审核。`
            : `已新建独立审核会话（${started.sessionId}）并开始审核，任务 ${task.code} 已置为审核中。`))
        : "请在工作台会话页勾选会话后点「审核」新建独立审核会话。");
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
    if (c.toLowerCase() === "overview") return bundle.docs.find((d) => d.isOverview) || null;
    return bundle.docs.find((d) => d.code === c.toUpperCase()) || null;
  };
  const docSummary = (bundle) => bundle.docs.map((d) => ({
    code: d.code, title: d.title, status: d.status, version: d.version,
    hasImpl: Boolean(d.implContent)
  }));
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
          code: p.code, name: p.name,
          workspace: (bindings.find((b) => b.projectId === p.id) || {}).dshWorkspaceName || null
        }))
      };
    }
  });

  define({
    name: "pm_get_context",
    description: "拉取项目当前工作上下文（开始工作或换设备续作的入口）：概览与其他文档清单、主任务与子任务（含进度汇总、可开工 / 被阻塞）、我的任务、最近交接与人工回答（responses，可传 taskCode 只取一个任务并读取完整回答）、未关闭审核与最近动态；可传 reviewCode 读取某条审核的完整记录（含变更集快照、findings、裁决）。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        taskCode: { type: "string", description: "只读取该任务最新结果卡对应的人工回答（完整）；不传时只返回各任务最近 20 条、每条最多 600 字预览，避免无关上下文占用 token" },
        reviewCode: { type: "string", description: "审核编号（如 REV-xxx）：同时返回该审核的完整记录（变更集快照、findings、裁决），用于审核会话读取本次审核对象" }
      }
    },
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const project = projectOf(r);
      const bundle = await service.projectOpen({ id: project.id });
      const me = service.settings.defaultUserId;
      const openStatuses = ["todo", "doing", "review"];
      const overview = bundle.docs.find((d) => d.isOverview) || null;
      const wantedReview = cleanText(args.reviewCode, 32).toUpperCase();
      const reviewRecord = wantedReview ? (bundle.reviews.find((rv) => rv.code === wantedReview) || null) : null;
      const responseTaskCode = cleanText(args.taskCode, 32).toUpperCase();
      const allResponses = bundle.tasks
        .flatMap((t) => {
          const latest = (t.handoffs || [])[(t.handoffs || []).length - 1];
          if (!latest) return [];
          return (t.responses || [])
            .filter((r) => r.handoffAt === latest.at)
            .map((r) => ({ task: t.code, at: r.at, kind: r.kind, prompt: r.prompt, answer: r.answer }));
        })
        .sort((a, b) => (a.at < b.at ? 1 : -1));
      // 指定 taskCode（「继续沟通」续作）：返回该任务完整回答；不指定：只带最近 20 条 + 每条 600 字预览，避免大段日志把上下文撑爆
      const scopedResponses = responseTaskCode ? allResponses.filter((r) => r.task === responseTaskCode) : allResponses;
      const keptResponses = responseTaskCode ? scopedResponses : scopedResponses.slice(0, 20);
      const responses = keptResponses.map((r) => {
        const full = String(r.answer ?? "");
        if (responseTaskCode) return { ...r, answer: full, chars: full.length };
        const preview = full.length > 600 ? full.slice(0, 600) + "…" : full;
        return { ...r, answer: preview, chars: full.length, ...(preview !== full ? { truncated: true } : {}) };
      });
      const responsesMeta = {
        responsesTotal: scopedResponses.length,
        responsesTruncated: !responseTaskCode && scopedResponses.length > keptResponses.length,
        ...(responseTaskCode ? { responsesTask: responseTaskCode } : {})
      };
      return {
        located: true,
        matchedBy: r.located.matchedBy,
        project: { code: project.code, name: project.name, description: project.description, reviewPolicy: project.reviewPolicy },
        stage: { steps: bundle.stage.steps, current: bundle.stage.current, nextStep: bundle.stage.nextStep },
        summary: bundle.summary,
        overview: overview ? { code: overview.code, title: overview.title, content: overview.content } : null,
        docs: docSummary(bundle),
        tasks: bundle.tasks.map((t) => ({
          code: t.code, title: t.title, status: t.status, progress: t.progress, priority: t.priority, kind: t.kind,
          parent: t.parentTaskId ? (bundle.tasks.find((x) => x.id === t.parentTaskId) || {}).code || null : null,
          level: t.level, blockedBy: t.blockedBy, childCount: t.childCount,
          subtaskSummary: t.subtaskSummary || null,
          reviewing: Boolean(t.activeReview), activeReview: t.activeReview || null
        })),
        myTasks: bundle.tasks
          .filter((t) => t.assigneeUserId === me && openStatuses.includes(t.status))
          .map((t) => ({
            code: t.code, title: t.title, status: t.status, progress: t.progress, priority: t.priority, kind: t.kind,
            parent: t.parentTaskId ? (bundle.tasks.find((x) => x.id === t.parentTaskId) || {}).code || null : null,
            level: t.level, blockedBy: t.blockedBy,
            estHours: t.estHours,
            lastReview: t.lastReviewId ? (bundle.reviews.find((rv) => rv.id === t.lastReviewId) || {}).status || null : null,
            reviewing: Boolean(t.activeReview), activeReview: t.activeReview || null
          })),
        handoffs: bundle.tasks
          .filter((t) => Array.isArray(t.handoffs) && t.handoffs.length)
          .flatMap((t) => t.handoffs.map((h) => ({ task: t.code, at: h.at, device: h.device, content: h.content })))
          .sort((a, b) => (a.at < b.at ? 1 : -1))
          .slice(0, 10),
        responses,
        ...responsesMeta,
        ...(wantedReview ? { review: reviewRecord } : {}),
        openReviews: bundle.reviews.filter((rv) => !["closed", "stale"].includes(rv.status) && !rv.stale).map((rv) => ({ code: rv.code, type: rv.type, status: rv.status, task: rv.taskCode })),
        recentActivity: bundle.activity.slice(0, 10)
      };
    }
  });

  define({
    name: "pm_create_task",
    description: "创建项目主任务（与用户沟通后落库）：每条任务只写标题 + 说明；一次可建多条。默认状态 todo、优先级 P2；创建时不指定执行 / 审核 / 子任务流程（这些在任务页按需发起）；任务完成由用户在工作台点「完成」确认。大任务的子任务用 pm_create_subtasks 创建。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        title: { type: "string", description: "任务标题（单条创建时必填）" },
        detail: { type: "string", description: "任务说明（可选，轻量 Markdown，不写 HTML）：> **目标**：一句话；**重点**（1–3 条口径 / 限制，关键词加粗）；**范围**（做什么 / 不做什么）；**验收**（- [ ] 可检查的完成标准）" },
        dependsOn: { type: "array", items: { type: "string" }, description: "必须先完成的任务编号（可选，如 [\"TASK-003\"]）" },
        items: {
          type: "array",
          description: "一批任务（与 title/detail 二选一）：[{ title, detail?, dependsOn? }]；dependsOn 填必须先完成的任务编号",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              title: { type: "string", description: "任务标题" },
              detail: { type: "string", description: "任务说明（可选，格式同 detail）" },
              dependsOn: { type: "array", items: { type: "string" }, description: "必须先完成的任务编号（可选）" }
            },
            required: ["title"]
          }
        }
      }
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const items = Array.isArray(args.items) && args.items.length
        ? args.items.map((it) => ({ title: String((it && it.title) ?? ""), detail: String((it && it.detail) ?? ""), dependsOn: it && it.dependsOn }))
        : [{ title: String(args.title ?? ""), detail: String(args.detail ?? ""), dependsOn: args.dependsOn }];
      if (!items.some((it) => cleanText(it.title, 255))) {
        return { error: "创建任务需要填写 title（或 items 中每条任务的 title）" };
      }
      const result = await service.taskCreate({ projectId: r.project.id, items });
      const created = result.tasks.map((t) => ({ code: t.code, title: t.title, status: t.status }));
      return {
        created,
        hint: `已创建 ${created.length} 个任务；需要执行时由用户点「执行」新建执行会话，完成后由用户点「完成」确认。`
      };
    }
  });

  define({
    name: "pm_update_task",
    description: "推进任务（主任务与子任务共用）：认领（claim：被依赖阻塞、或任务本身是含子任务的主任务时拒绝）、改状态/进度/说明/依赖（dependsOn 任务编号数组）、写结果卡/交接（handoff）。主任务的状态/进度由子任务自动汇总，不能直接认领或手改；子任务可像普通任务一样认领、更新、审核、交接。agent 完工后置 review 并停止；不得自行置 done（任务完成由用户在工作台点「完成」确认）。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        code: { type: "string", description: "任务编号（如 TASK-004）" },
        projectCode: codeParam,
        claim: { type: "boolean", description: "true = 认领：负责人设为当前用户，待办/已取消的任务进入进行中（被依赖阻塞或含子任务的主任务会被拒绝）" },
        status: { type: "string", description: "目标状态：todo/doing/review/cancelled；完工请置 review 并停止（done 由用户在工作台点「完成」确认，传入会被拒绝）", enum: TASK_STATUSES },
        progress: { type: "number", description: "进度 0-100（叶子任务）" },
        detail: { type: "string", description: "补充任务说明 / 完成说明（任务说明用轻量 Markdown 短模板，格式见 pm_create_task）" },
        priority: { type: "string", description: "优先级", enum: PRIORITIES },
        dependsOn: { type: "array", items: { type: "string" }, description: "必须先完成的任务编号（如 [\"TASK-005\"]）；保存时检测环" },
        handoff: { type: "string", description: "结果卡（状态/结论/要点；需人工时加待选择/待提供，格式见 pm-execute），随本次更新一并写入" }
      },
      required: ["code"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      if (args.status === "done") {
        return { error: "任务完成须由用户在工作台任务页点「完成」确认，agent 不得自行置 done；请写交接并将状态置为 review 或保持 doing 后停止。" };
      }
      const bundle = await service.projectOpen({ id: r.project.id });
      const task = taskByCode(bundle, args.code);
      if (!task) return { error: `未找到任务 ${String(args.code || "").toUpperCase()}（项目 ${r.project.code}）` };
      const patch = {};
      if (args.claim) patch.claim = true;
      if (args.status !== undefined) patch.status = args.status;
      if (args.progress !== undefined) patch.progress = args.progress;
      if (args.detail !== undefined) patch.detail = args.detail;
      if (args.priority !== undefined) patch.priority = args.priority;
      if (args.handoff !== undefined) patch.handoff = args.handoff;
      if (args.dependsOn !== undefined) {
        const ids = args.dependsOn.map((c) => { const t = taskByCode(bundle, c); return t ? t.id : null; }).filter((x) => x !== null);
        patch.dependsOn = ids;
      }
      const result = await service.taskUpdate({ id: task.id, patch });
      const hints = [];
      if (result.task.status === "review") hints.push("已完成待确认：请停止；用户会在任务页点「审核」或直接点「完成」确认。");
      else if (result.task.status === "doing") hints.push("进行中：完成后写 handoff，并将状态置为 review（不要在同一会话里发起审核；完成由用户点「完成」确认）。");
      if (result.statusHint) hints.push(result.statusHint);
      return {
        updated: {
          code: result.task.code, status: result.task.status,
          progress: result.task.progress, assigneeUserId: result.task.assigneeUserId,
          blockedBy: taskBlockedByCodes(bundle, result.task)
        },
        parents: result.parents,
        hint: hints.join(" ")
      };
    }
  });

  function taskBlockedByCodes(bundle, task) {
    return (task.dependsOn || []).map((id) => bundle.tasks.find((t) => t.id === id)).filter((d) => d && !["done", "cancelled"].includes(d.status)).map((d) => d.code);
  }

  define({
    name: "pm_handoff",
    description: "给任务写结果卡/交接记录：状态（完成/待处理/阻塞）+ 一句话结论 + 要点；需要人工决策或补充数据时写「待选择」「待提供」，用户在任务详情里作答，答案在 pm_get_context.responses 读取。任务完成或暂停时都应写一条。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        code: { type: "string", description: "任务编号（如 TASK-004）" },
        projectCode: codeParam,
        content: { type: "string", description: "结果卡（状态/结论/要点，可选待选择/待提供，简短；格式见 pm-execute）" }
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
      return { task: result.task.code, handoffs: result.task.handoffs.length, hint: "结果已记录；用户的选择 / 补充数据可在 pm_get_context.responses 读取。" };
    }
  });

  define({
    name: "pm_link_session",
    description: "补充从工作台发起的会话纪要（summary 必填：讨论了什么/结论；decisions/outputs 选填；expectations 是会话中确认的要求清单，按会话审核时作为依据）。只更新工作台登记过的会话记录（经 session.start 发起、发起时已指定会话文档）；直接在 agent 中发起的会话不关联，返回 linked:false、skipped:true，不新建记录。正文可用 [[REQ-001]] / [[TASK-004]] / [[DOC-001]] 引用项目实体。同一会话重复调用即更新纪要。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        title: { type: "string", description: "纪要标题（可省略，默认取 summary 首行）" },
        summary: { type: "string", description: "会话纪要：讨论内容与结论（必填）" },
        decisions: { type: "string", description: "关键决策，可选" },
        outputs: { type: "string", description: "产出物/下一步，可选" },
        expectations: { type: "array", items: { type: "string" }, description: "会话中确认的要求清单（每条一句）" },
        sessionId: { type: "string", description: "会话 id；默认取当前执行会话（仅工作台发起的会话有记录）" }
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
        const current = await service.currentSession(exec);
        sessionId = current.sessionId;
        resolvedBy = current.resolvedBy;
      }
      if (!sessionId) {
        return { error: "无法定位当前会话（缺少执行会话 id），未保存会话纪要。" };
      }
      const bundle = await service.projectOpen({ id: project.id });
      const existing = (bundle.sessions || []).find((s) => s.sessionId === sessionId);
      if (!existing) {
        return {
          linked: false, skipped: true, project: project.code, sessionId, resolvedBy,
          reason: "该会话不是从工作台发起的，不关联会话纪要（只有从工作台发起的会话才会登记）；未新建记录。",
          hint: "无需补登记，可直接向用户汇报本次结果。"
        };
      }
      const result = await service.sessionLink({
        projectId: project.id, sessionId,
        title: args.title, summary: args.summary, decisions: args.decisions, outputs: args.outputs,
        expectations: args.expectations
      });
      return {
        linked: true, skipped: false, created: result.created, project: project.code, sessionId, resolvedBy,
        refs: result.session.refs, hint: "已保存到项目会话记录，工作台「会话」页可见。"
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

  define({
    name: "pm_set_dependencies",
    description: "设置任务依赖（必须先完成的任务），保存时检测环形依赖；用于子任务之间的执行顺序调整与冲突消解。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        code: { type: "string", description: "任务编号（TASK-004）" },
        dependsOn: { type: "array", items: { type: "string" }, description: "依赖的任务编号数组；空数组表示无依赖" }
      },
      required: ["code"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      const wanted = (args.dependsOn || []).map((x) => String(x || "").trim()).filter(Boolean);
      const task = taskByCode(bundle, args.code);
      if (!task) return { error: `未找到任务 ${args.code}`, tasks: bundle.tasks.map((t) => t.code) };
      const ids = wanted.map((c) => { const t = taskByCode(bundle, c); return t ? t.id : null; }).filter((x) => x !== null);
      await service.taskUpdate({ id: task.id, patch: { dependsOn: ids } });
      const fresh = await service.projectOpen({ id: r.project.id });
      const updated = fresh.tasks.find((t) => t.id === task.id);
      return {
        code: task.code,
        dependsOn: ids.map((id) => (fresh.tasks.find((t) => t.id === id) || {}).code),
        blockedBy: updated.blockedBy,
        hint: updated.blockedBy.length ? `当前被 ${updated.blockedBy.join("、")} 阻塞，完成前不可领取。` : "依赖已保存。"
      };
    }
  });

  define({
    name: "pm_create_subtasks",
    description: "为大任务创建子任务：在任务沟通 / 执行 / 通用会话中发现任务过大时，先向用户说明子任务拆分建议与依赖顺序，用户确认后为 parentCode（主任务）一次创建子任务并落库；子任务直接生效、按依赖排队可领取，不单独显示在任务列表，而是收在主任务行「含子任务」标识点击展开的面板（进度看板 + 子任务列表；操作方式与主任务一致）；任务列表顶部可按全部 / 普通任务 / 存在子任务筛选。不另起会话，同一主任务只保留一批子任务，已有子任务时会拒绝重复创建。items 每行「标题 | 说明 | 依赖（子任务标题，逗号分隔）」，或对象数组 {title, detail, dependsOn, priority, estHours}；说明用与任务相同的轻量 Markdown 短模板（可省背景），不写 HTML。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        parentCode: { type: "string", description: "要创建子任务的主任务编号（如 TASK-004）" },
        note: { type: "string", description: "子任务拆分说明：顺序 / 冲突调整 / 风险点（可选）" },
        items: multiLine("每行「标题 | 说明 | 依赖子任务标题」")
      },
      required: ["parentCode", "items"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      const parent = taskByCode(bundle, args.parentCode);
      if (!parent) return { error: `未找到主任务 ${String(args.parentCode || "").toUpperCase()}` };
      const rawItems = toItems(args.items)
        .map((raw) => row(raw, ["title", "detail", "dependsOn", "priority", "estHours"]))
        .map((it) => ({
          title: cleanText(it.title, 255),
          detail: String(it.detail ?? ""),
          priority: pick(it.priority, PRIORITIES, "P2"),
          estHours: it.estHours ? Number(it.estHours) : undefined,
          dependsOn: (Array.isArray(it.dependsOn) ? it.dependsOn : String(it.dependsOn || "").split(/[,，、\s]+/)).map((s) => cleanText(s, 255)).filter(Boolean)
        }))
        .filter((it) => it.title);
      if (!rawItems.length) return { error: "items 不能为空（每行至少需要标题）" };
      const result = await service.taskCreateSubtasks({ parentTaskId: parent.id, items: rawItems, note: args.note });
      // 子任务间的依赖按标题解析后写入（支持后续冲突 / 顺序调整）
      const byTitle = new Map(result.children.map((c) => [normItemText(c.title), c]));
      const depUpdates = [];
      for (let i = 0; i < rawItems.length; i++) {
        const child = result.children[i];
        const refs = rawItems[i].dependsOn || [];
        if (!child || !refs.length) continue;
        const ids = refs.map((ref) => {
          const target = byTitle.get(normItemText(ref)) || result.children.find((c) => c.code === String(ref).toUpperCase());
          return target && target.id !== child.id ? target.id : null;
        }).filter((x) => x !== null);
        if (ids.length) depUpdates.push(service.taskUpdate({ id: child.id, patch: { dependsOn: ids } }));
      }
      await Promise.all(depUpdates);
      const fresh = await service.projectOpen({ id: r.project.id });
      const createdIds = new Set(result.children.map((c) => c.id));
      const created = fresh.tasks
        .filter((t) => createdIds.has(t.id))
        .map((t) => ({
          code: t.code, title: t.title, status: t.status, priority: t.priority,
          dependsOn: t.dependsOn.map((id) => (fresh.tasks.find((x) => x.id === id) || {}).code).filter(Boolean)
        }));
      const parentNow = fresh.tasks.find((t) => t.id === parent.id);
      return {
        parent: {
          code: parentNow ? parentNow.code : parent.code,
          title: parentNow ? parentNow.title : parent.title,
          status: parentNow ? parentNow.status : parent.status,
          progress: parentNow ? parentNow.progress : parent.progress,
          subtaskSummary: parentNow ? parentNow.subtaskSummary : result.subtaskSummary
        },
        created,
        note: cleanText(args.note, 1000),
        hint: `已为主任务创建 ${created.length} 个子任务并直接生效（不单独显示在任务列表；任务列表中 ${parent.code} 行带「含子任务」标识，点击标识可展开进度看板与子任务列表）。无依赖的子任务已可开工，后续按依赖排队；主任务状态与进度由子任务自动汇总，同一主任务已有子任务时不会重复创建。`
      };
    }
  });

  define({
    name: "pm_review_start",
    description: "审核会话的第一步：先调用本工具落库并发起审核（返回 REV 编号与变更集快照），关联任务随即显示「审核中」，之后才开始分析，最后用 pm_review_report 提交结论。type=working-tree 审核当前未提交代码（Host 侧只读 git 快照：HEAD、文件、+/-、diff 哈希）；不传 taskCode 时审核当前工作区未提交代码（固定范围、不关联任务、不改任务状态），传 taskCode 时审核该任务的提交内容。type=sessions 按指定会话记录审核（sessionIds，需 taskCode）。幂等：同一任务 / 范围已有同类型进行中的审核会直接沿用并关联当前审核会话；已有其它类型进行中审核时拒绝。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        taskCode: { type: "string", description: "任务编号（如 TASK-005）；type=working-tree 时可省略（审核当前工作区未提交代码、不关联任务），type=sessions 时必填" },
        type: { type: "string", description: "working-tree（未提交代码）/ sessions（会话记录）", enum: REVIEW_TYPES },
        sessionIds: { type: "array", items: { type: "string" }, description: "type=sessions 时的会话 id 列表" }
      }
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      const taskCode = cleanText(args.taskCode, 32).toUpperCase();
      const type = pick(args.type, REVIEW_TYPES, "working-tree");
      const task = taskCode ? taskByCode(bundle, taskCode) : null;
      if (taskCode && !task) return { error: `未找到任务 ${taskCode}（项目 ${r.project.code}）` };
      if (!task && type !== "working-tree") return { error: "按会话记录审核需要 taskCode（先用 pm_get_context 查看项目任务）" };
      const current = await service.currentSession(exec);
      const result = await service.reviewStart({
        projectId: r.project.id, taskId: task ? task.id : null, type, sessionIds: args.sessionIds,
        sessionId: current.sessionId || "", createdBy: "agent", cwd: r.cwd || ""
      });
      return {
        review: result.review.code, status: result.review.status, type: result.review.type, task: task ? task.code : null, created: result.created,
        linkedSession: Boolean(current.sessionId && (result.review.reviewSessionIds || []).includes(current.sessionId)),
        changeSet: result.review.changeSet,
        hint: result.hint
      };
    }
  });

  define({
    name: "pm_review_report",
    description: "提交审核结论（审核记录须处于 requested/running）：verdict=pass|fail、conformance=yes|partial|no、findings（severity/category/file/line/title/detail/suggestion）、expectations（按会话审核时逐条 met/partial/unmet + 证据）、summary。关联任务的审核自动联动：通过→任务进入待验收；不通过→任务回到进行中；按会话审核还会写回会话纪要；未关联任务的审核只留档、不改任务状态。验收通过由用户完成。",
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
        summary: { type: "string", description: "结论摘要（会写入任务描述与会话纪要）" }
      },
      required: ["code", "verdict"]
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const result = await service.reviewReport({
        code: args.code, projectId: r.project.id, verdict: args.verdict, conformance: args.conformance,
        findings: args.findings, expectations: args.expectations, summary: args.summary
      });
      const passed = result.review.status === "passed";
      return {
        review: result.review.code, status: result.review.status, verdict: result.review.verdict, conformance: result.review.conformance,
        findings: result.review.findings.length, task: result.task ? { code: result.task.code, status: result.task.status } : null,
        hints: result.hints,
        hint: result.task
          ? (passed ? "审核通过：等待用户验收（done 由用户确认）。" : "审核不通过：按意见修复后可再次新建审核；不要替用户验收。")
          : (passed ? "审核通过：当前未提交改动未发现需修复的问题（未关联任务，不改任务状态）。" : "审核不通过：按 findings 修复后可重新审核（未关联任务，不改任务状态）。")
      };
    }
  });

  define({
    name: "pm_get_doc",
    description: "读取项目文档。不给 code 时返回文档清单（含 hasImpl = 是否有实现链路附卷）；code 为 overview 或文档编号（DOC-001）时返回业务正文 content（Markdown）、hasImpl 与版本号。默认只读业务正文，不把实现链路灌进上下文；需要实现链路附卷时传 withImpl: true（只取链路可同时传 withContent: false）。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        code: { type: "string", description: "overview 或文档编号（DOC-001）；省略则列文档清单" },
        withContent: { type: "boolean", description: "false 时不返回业务正文 content（默认 true）" },
        withImpl: { type: "boolean", description: "true 时返回实现链路附卷 implContent（默认 false，按需读取）" }
      }
    },
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      if (!String(args.code || "").trim()) return { docs: docSummary(bundle) };
      const doc = docByCode(bundle, args.code);
      if (!doc) return { error: `未找到文档 ${args.code}`, docs: docSummary(bundle) };
      const out = {
        code: doc.code, title: doc.title, status: doc.status,
        version: doc.version, updatedAt: doc.updatedAt, hasImpl: Boolean(doc.implContent)
      };
      if (args.withContent !== false) out.content = doc.content;
      if (args.withImpl === true) out.implContent = doc.implContent || "";
      return out;
    }
  });

  define({
    name: "pm_update_doc",
    description: "更新项目文档（自动留版本）。code 为 overview 或文档编号（DOC-001）。文档有两个正文：content 是业务正文（默认阅读），implContent 是可选实现链路附卷（AI / 开发按需读取）。content 整篇替换、append 追加到末尾（改业务正文）；implContent 整篇替换、implAppend 追加到末尾（改实现链路；不传不改，传空字符串清空附卷）；可同时改 title/status。code 传 \"new\"（或省略）且标题非空时新建文档。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectCode: codeParam,
        code: { type: "string", description: "overview、文档编号（DOC-001），或 new 新建文档" },
        content: { type: "string", description: "整篇替换的 Markdown 业务正文（content）" },
        append: { type: "string", description: "追加到业务正文末尾的 Markdown" },
        implContent: { type: "string", description: "整篇替换的实现链路附卷 implContent（不传不改；传空字符串清空附卷）" },
        implAppend: { type: "string", description: "追加到实现链路附卷末尾的 Markdown" },
        title: { type: "string", description: "标题（新建文档时必填）" },
        status: { type: "string", description: "draft / published", enum: DOC_STATUSES }
      }
    },
    isConcurrencySafe: () => false,
    execute: async (args = {}, exec) => {
      const r = await resolveProject(args, exec);
      if (r.error) return { error: r.error, projects: codeList(r.located) };
      const bundle = await service.projectOpen({ id: r.project.id });
      const wanted = cleanText(args.code, 32);
      if (!wanted || wanted.toLowerCase() === "new") {
        if (!cleanText(args.title, 255)) return { error: "新建文档需要填写 title", docs: docSummary(bundle) };
        let createdImpl = args.implContent !== undefined ? String(args.implContent) : "";
        if (args.implAppend !== undefined) {
          createdImpl = createdImpl + (createdImpl.endsWith("\n") || !createdImpl ? "" : "\n") + String(args.implAppend);
        }
        const created = await service.docCreate({
          projectId: r.project.id, title: args.title,
          content: args.content !== undefined ? String(args.content) : String(args.append ?? ""),
          implContent: createdImpl, status: args.status
        });
        return { code: created.doc.code, title: created.doc.title, version: created.doc.version, created: true, hasImpl: Boolean(created.doc.implContent), hint: "文档已新建并留版" };
      }
      const doc = docByCode(bundle, args.code);
      if (!doc) return { error: `未找到文档 ${args.code}`, docs: docSummary(bundle) };
      const patch = {};
      if (args.content !== undefined) patch.content = String(args.content);
      if (args.append !== undefined) {
        const base = patch.content !== undefined ? patch.content : String(doc.content ?? "");
        patch.content = base + (base.endsWith("\n") || !base ? "" : "\n") + String(args.append);
      }
      if (args.implContent !== undefined) patch.implContent = String(args.implContent);
      if (args.implAppend !== undefined) {
        const base = patch.implContent !== undefined ? patch.implContent : String(doc.implContent ?? "");
        patch.implContent = base + (base.endsWith("\n") || !base ? "" : "\n") + String(args.implAppend);
      }
      if (args.title !== undefined) patch.title = args.title;
      if (args.status !== undefined) patch.status = args.status;
      const result = await service.docUpdate({ id: doc.id, patch });
      return { code: result.doc.code, title: result.doc.title, version: result.doc.version, updatedAt: result.doc.updatedAt, hasImpl: Boolean(result.doc.implContent), hint: "已保存并留版" };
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

/**
 * 唤醒工作台会话：自动启动（job.userText 非空）时先以用户来源发送「类型 + 编号」首条文本，
 * 让 DSH 据此生成会话标题；失败或继续执行（无 userText）时回退为插件来源通知。
 */
async function dispatchActionWake(ctx, job) {
  const source = { kind: "project-sync-action", form: "notice", summary: job.summary };
  const content = [{ type: "text", text: job.content }];
  const requestId = `dps-action-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const controller = typeof ctx.get === "function" ? ctx.get("sessionController") : null;
  if (job.userText) {
    try {
      if (!controller || !controller.commands || typeof controller.commands.prompt !== "function") {
        throw new Error("宿主未提供会话发送接口");
      }
      await controller.commands.prompt({
        requestId, sessionId: job.sessionId, mode: "queue",
        content: [{ type: "text", text: String(job.userText) }]
      }, { kind: "user", rpcId: requestId });
      return { accepted: true, asUser: true };
    } catch (error) {
      console.warn("[dsh-project-sync] action user prompt failed, falling back to notice:", error instanceof Error ? error.message : error);
    }
  }
  let agent = null;
  try {
    const agents = typeof ctx.get === "function" ? ctx.get("agents") : null;
    if (agents && typeof agents.get === "function") agent = agents.get(job.sessionId);
  } catch { agent = null; }
  if (agent && typeof agent.followup === "function") {
    agent.followup({ content, source });
    return { accepted: true };
  }
  if (controller && controller.commands && typeof controller.commands.prompt === "function") {
    return controller.commands.prompt({ requestId, sessionId: job.sessionId, mode: "queue", content }, source);
  }
  throw new Error("目标会话尚未就绪，请稍后在会话里输入消息触发");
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
  // 结果卡回答直接续作：以工作台插件通知（非用户输入）写回原会话，触发 agent 新一轮但不渲染成用户气泡
  service.attachAnswerDispatcher(async (job) => {
    const source = {
      kind: "project-task-answer",
      form: "notice",
      summary: `已提交任务 ${job.taskCode} 的结果卡回答`,
      taskId: job.taskId,
      taskCode: job.taskCode,
      handoffAt: job.handoffAt
    };
    const content = [{ type: "text", text: job.text }];
    let agent = null;
    try {
      const agents = typeof ctx.get === "function" ? ctx.get("agents") : null;
      if (agents && typeof agents.get === "function") agent = agents.get(job.sessionId);
    } catch { agent = null; }
    if (agent && typeof agent.followup === "function") {
      agent.followup({ content, source });
      return { accepted: true };
    }
    // 冷会话兜底：由 sessionController 恢复目标 Agent 后按同一来源投递
    const controller = typeof ctx.get === "function" ? ctx.get("sessionController") : null;
    if (controller && controller.commands && typeof controller.commands.prompt === "function") {
      return controller.commands.prompt({
        requestId: `dps-answer-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        sessionId: job.sessionId,
        mode: "queue",
        content
      }, source);
    }
    throw new Error("原执行会话尚未就绪，请稍后重试");
  });
  // 直接执行 / 直接继续：配置本身由系统提示按会话注入；自动启动的首条消息以用户来源发出「类型 + 编号」，
  // 让 DSH 据此生成会话标题（只认 user 来源消息，插件通知会让新会话一直显示「未命名」）；失败或续作时回退插件通知
  service.attachActionWaker((job) => dispatchActionWake(ctx, job));
  // 技能：6 个运行时技能，模型按描述自动加载（无需每次指定）
  mountOptional(ctx, ["skills"], "skills", (c) => {
    if (typeof c.skills.register !== "function") return () => {};
    const disposers = SKILLS.map((skill) => c.skills.register(skill));
    return () => disposers.forEach((dispose) => { try { dispose(); } catch { /* ignore */ } });
  });
  // 系统提示区：≤10 行的「知道有这套流程」，详细步骤放在技能里
  mountOptional(ctx, ["systemPrompt"], "prompt section", (c) => {
    if (typeof c.systemPrompt.section !== "function") return () => {};
    return c.systemPrompt.section({
      name: "dsh-project-sync:workflow", order: 9000, interpolate: false,
      text: (context) => {
        const sid = context && context.session && context.session.id;
        const extra = sid ? service.actionPromptText(sid) : "";
        return extra ? `${PROMPT_SECTION_TEXT}\n\n${extra}` : PROMPT_SECTION_TEXT;
      }
    });
  });
  // 等用户输入模式 / 直接执行兜底：首条真实用户消息到达模型前，由插件原子完成 pending → active 与首次状态迁移
  try {
    ctx.on("agent/pre-step", async (payload, next) => {
      try {
        const sid = payload && payload.agent && payload.agent.id;
        const messages = payload && Array.isArray(payload.messages) ? payload.messages : [];
        const human = messages.some((m) => m && m.source && m.source.kind === "user");
        if (sid && human) {
          const action = service.peekAction(sid);
          if (action && action.state === "pending") await service.activateAction(sid, "user-send");
        }
      } catch (error) {
        console.warn("[dsh-project-sync] pre-step action activation skipped:", error instanceof Error ? error.message : error);
      }
      return next();
    });
  } catch (error) {
    console.warn("[dsh-project-sync] pre-step hook skipped:", error instanceof Error ? error.message : error);
  }
  // /pm 斜杠命令：先确定性落库（审核记录 / 交接），再 followup 或新建独立会话
  mountOptional(ctx, ["commands", "agents"], "/pm command", (c) => {
    if (typeof c.commands.register !== "function") return () => {};
    return c.commands.register({
      name: "pm",
      description: "项目工作台：/pm context | doc | execute | review | review-sessions | handoff",
      input: { hint: "context | doc [DOC] | execute [TASK] | review [TASK|REV] | review-sessions <id…> | handoff <TASK> <文本>" },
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

  // 云效工作台（独立子模块）：数据文件 / RPC 路由 / 工具名沿用原插件；配置非法只跳过云效，不影响项目工作台
  try {
    applyYunxiao(ctx, suppliedConfig.yunxiao && typeof suppliedConfig.yunxiao === "object" ? suppliedConfig.yunxiao : {});
  } catch (error) {
    console.warn("[dsh-project-sync] yunxiao skipped:", error instanceof Error ? error.message : error);
  }
  // 部署中心（Jenkins 多配置：本地 / 远程）：独立子模块 / 数据文件 / RPC 路由，异常只跳过自己
  try {
    applyJenkins(ctx, suppliedConfig.jenkins && typeof suppliedConfig.jenkins === "object" ? suppliedConfig.jenkins : {});
  } catch (error) {
    console.warn("[dsh-project-sync] jenkins skipped:", error instanceof Error ? error.message : error);
  }
}

export {
  PsError,
  SKILLS,
  PROMPT_SECTION_TEXT,
  apply,
  applyJenkins,
  applyYunxiao,
  createLocalGit,
  createRpc,
  createService,
  defaultStore,
  deriveStage,
  dispatchActionWake,
  gitSnapshot,
  insertTasks,
  inject,
  loadStore,
  migrateStore,
  name,
  parseOverviewChecklist,
  parseResultContent,
  recomputeAncestors,
  registerTools,
  runPmCommand,
  saveStore,
  withStore
};
