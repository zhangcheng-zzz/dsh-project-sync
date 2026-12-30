import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const client = await readFile(new URL("../client.js", import.meta.url), "utf8");
const index = await readFile(new URL("../index.js", import.meta.url), "utf8");

// client.js 是浏览器端模块（依赖 window.__ModuleLoader__），这里只抽取 esc / inlineMd / mdToHtml 三个纯函数在 vm 中验证输出
const start = client.indexOf("function esc(s)");
const end = client.indexOf("// ---- 工作台 ----", start);
assert.ok(start > 0 && end > start, "client.js 应包含 mdToHtml 及其辅助函数");
const sandbox = {};
vm.runInNewContext(client.slice(start, end) + "\nglobalThis.mdToHtml = mdToHtml;", sandbox);
const mdToHtml = sandbox.mdToHtml;

test("任务说明模板渲染为有重点的 HTML（引用块目标 / 小节标签 / 加粗重点词 / 验收清单）", () => {
  const html = mdToHtml([
    "> **目标**：让用户一眼看到任务重点。",
    "",
    "**重点**",
    "- **不能**改变接口返回结构",
    "",
    "**范围**",
    "- 只改任务详情抽屉",
    "",
    "**验收**",
    "- [ ] 旧任务仍能打开",
    "- [x] 验收清单可勾选展示",
  ].join("\n"));
  assert.ok(html.includes("<blockquote><p><strong>目标</strong>：让用户一眼看到任务重点。</p></blockquote>"));
  assert.ok(html.includes('<div class="dps-md-label">重点</div>'));
  assert.ok(html.includes("<strong>不能</strong>"));
  assert.ok(html.includes('<ul class="dps-md-checks">'));
  assert.ok(html.includes('<li class="dps-md-check"><span class="dps-md-box" aria-hidden="true"></span>旧任务仍能打开</li>'));
  assert.ok(html.includes('<li class="dps-md-check done"><span class="dps-md-box" aria-hidden="true"></span>验收清单可勾选展示</li>'));
});

test("Markdown 增强保持转义安全与旧格式兼容（高亮 / 提示卡 / 普通列表 / 有序列表 / 标题）", () => {
  const html = mdToHtml("==高亮== <script>alert(1)</script>\n\n> [!WARNING]\n> 不要破坏旧数据\n\n- 普通条目\n1. 编号条目\n\n## 标题");
  assert.ok(html.includes("<mark>高亮</mark>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(!html.includes("<script>"), "原始 HTML 标签必须被转义");
  assert.ok(html.includes('<div class="dps-md-alert warning">'));
  assert.ok(html.includes('<div class="dps-md-alert-title">注意</div>'));
  assert.ok(html.includes("<p>不要破坏旧数据</p>"));
  assert.ok(html.includes("<ul><li>普通条目</li></ul>"));
  assert.ok(html.includes("<ol><li>编号条目</li></ol>"));
  assert.ok(html.includes("<h2>标题</h2>"));
});

test("任务详情抽屉通过 TaskDescBody 渲染任务说明与历史交接", () => {
  assert.ok(client.includes("function TaskDescBody("));
  assert.ok(client.includes("dangerouslySetInnerHTML: { __html: mdToHtml(text) }"));
  assert.ok(client.includes("h(TaskDescBody, { text: task.detail })"));
  assert.ok(client.includes("h(TaskDescBody, { text: hnd.content })"));
  assert.ok(client.includes('className: "dps-task-desc-head" }, "任务说明"'));
  assert.ok(!client.includes('className: "dps-handoff-body" }, task.detail)'), "任务说明不应再以纯文本输出");
  assert.ok(client.includes(".dps-doc-view .dps-md-label{"), "小节标签样式应存在");
  assert.ok(client.includes(".dps-doc-view ul.dps-md-checks{"), "验收清单样式应存在");
});

test("任务说明格式模板同时存在于常驻提示、pm-task / pm-subtask 技能与工具描述", () => {
  assert.ok(index.includes("## 任务说明格式（短，轻量 Markdown，不写 HTML）"));
  assert.ok(index.includes("说明用轻量 Markdown 短模板：引用块写「**目标**：一句话」"));
  assert.ok(index.includes("说明用与任务相同的轻量 Markdown 短模板（可省背景），不写 HTML"));
  assert.ok(index.includes("任务说明（可选，轻量 Markdown，不写 HTML）"));
  assert.ok(index.includes("不写 HTML"), "提示词需明确不输出 HTML");
});
