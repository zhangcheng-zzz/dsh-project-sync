import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const client = await readFile(new URL("../client.js", import.meta.url), "utf8");

test("client styles follow host theme tokens instead of a self-drawn dark theme", () => {
  assert.doesNotMatch(client, /prefers-color-scheme/, "no self-managed light/dark palette");
  const usedThemeTokens = [
    "--dsw-alias-bg-base",
    "--dsw-alias-bg-layer-1",
    "--dsw-alias-bg-layer-2",
    "--dsw-alias-border-l1",
    "--dsw-alias-border-l2",
    "--dsw-alias-brand-primary",
    "--dsw-alias-label-primary",
    "--dsw-alias-label-secondary",
    "--dsw-alias-state-error-primary",
    "--dsw-alias-state-success-primary",
    "--dsw-alias-state-warn-primary"
  ];
  for (const token of usedThemeTokens) {
    assert.ok(client.includes("var(" + token), "theme alias should resolve through " + token);
  }
});

test("client overlays stay inside the workbench root instead of document.body", () => {
  assert.equal(client.includes("document.body.append"), false);
  assert.equal(client.includes("(container || document.body)"), false);
  assert.ok(client.includes("dps-global-layer"));
  assert.ok(client.includes("function overlayHost()"));
});

test("formModal body is a React component mounted in a tracked child root", () => {
  assert.ok(client.includes("function FormModalBody("));
  assert.ok(client.includes("function FormField("));
  assert.ok(client.includes('host.setAttribute("data-dps-react-root", "")'));
  assert.ok(client.includes("ReactDomClient.createRoot(host)"));
  assert.ok(client.includes("MutationObserver(() => syncMeta())"));
  assert.ok(client.includes("root.unmount()"));
});

test("confirmModal content is a React component sharing the drawer child-root mounter", () => {
  assert.ok(client.includes("function ConfirmModalBody("));
  assert.ok(client.includes("function mountDrawerReact("));
  assert.ok(client.includes("mountDrawerReact(body, h(ConfirmModalBody"));
  assert.ok(client.includes("mountDrawerReact(body, h(FormModalBody"));
  assert.ok(!client.includes('const cancel = btn("取消", "", closeDrawer);'));
});

test("bindingsModal body is a React component", () => {
  assert.ok(client.includes("function BindingsModalBody()"));
  assert.ok(client.includes("mountDrawerReact(body, h(BindingsModalBody))"));
  assert.ok(!client.includes('d.append(el("h3", "", "绑定管理"))'));
});

test("session manual/created modals and the doc picker body are React components", () => {
  assert.ok(client.includes("function SessionManualModalBody("));
  assert.ok(client.includes("function SessionCreatedModalBody("));
  assert.ok(client.includes("function DocPickerModalBody("));
  assert.ok(client.includes("mountDrawerReact(body, h(SessionManualModalBody"));
  assert.ok(client.includes("mountDrawerReact(body, h(SessionCreatedModalBody"));
  assert.ok(client.includes("mountDrawerReact(body, h(DocPickerModalBody"));
  assert.ok(!client.includes("const picked = () => boxes.filter((x) => x.cb.checked).map((x) => x.doc);"));
});

test("pickTaskForReview and deploy config management bodies are React components", () => {
  assert.ok(client.includes("function PickTaskForReviewBody("));
  assert.ok(client.includes("function JdConfigDrawer("));
  assert.ok(client.includes("function JdConfigForm("));
  assert.ok(client.includes("mountDrawerReact(body, h(PickTaskForReviewBody"));
  assert.ok(client.includes("mountDrawerReact(body, h(JdConfigDrawer"));
  assert.ok(!client.includes('const urlIn = inputEl("text", "http://127.0.0.1:8091"'));
});

test("JD run-pipeline loading / error / dialog views are React components", () => {
  assert.ok(client.includes("function JdRunLoadingBody("));
  assert.ok(client.includes("function JdRunErrorBody("));
  assert.ok(client.includes("function JdRunDialogBody("));
  assert.ok(client.includes("mountDrawerReact(body, h(JdRunDialogBody"));
  assert.ok(client.includes("function jdNameChipElement("));
  assert.ok(client.includes("function jdStatusBadgeElement("));
  assert.ok(!client.includes("branchControl.value.trim()"));
});

test("task detail drawer body and the interactive result card are React components", () => {
  assert.ok(client.includes("function TaskDrawerBody("));
  assert.ok(client.includes("function TaskStatusBadge("));
  assert.ok(!client.includes("function DomChunk("));
  assert.ok(!client.includes("function PopMenuNodes("));
  assert.ok(client.includes("function TaskResultCard("));
  assert.ok(client.includes("function ResultChoiceItem("));
  assert.ok(client.includes("function ResultRequestItem("));
  assert.ok(client.includes("mountDrawerReact(body, h(TaskDrawerBody"));
  assert.ok(client.includes("h(TaskResultCard, { key: \"result\", task, latest })"));
  assert.ok(!client.includes("function renderTaskResultCard("));
  assert.ok(!client.includes("openDrawer((d) => {"));
  assert.ok(client.includes(".dps-react-in-drawer>h3{margin:0;padding-right:28px;font-size:15px;font-weight:650}"));
  assert.ok(client.includes(".dps-react-in-drawer>.dps-btn{justify-self:start}"));
});

test("project list body is rendered by a React page root managed per renderAll pass", () => {
  assert.ok(client.includes("function ProjectListBody("));
  assert.ok(client.includes("function mountPageReact("));
  assert.ok(client.includes("const pageReactRoots = new Set();"));
  assert.ok(client.includes("mountPageReact(container, h(ProjectListBody))"));
  assert.ok(client.includes("for (const root of pageReactRoots) { try { root.unmount();"));
  assert.ok(client.includes("for (const pageRoot of pageReactRoots) { try { pageRoot.unmount();"));
});

test("activity page uses the ActivityList React component inside a page root", () => {
  assert.ok(client.includes("function ActivityList({ items })"));
  assert.ok(client.includes("mountPageReact(container, h(\"div\", { className: \"dps-card\" }, h(ActivityList"));
});

test("overview page is a React component composed of cards, stats and flow steps", () => {
  assert.ok(client.includes("function OverviewPage("));
  assert.ok(client.includes("function OverviewCard("));
  assert.ok(client.includes("function DocPreview("));
  assert.ok(client.includes("function TaskAttentionBadges("));
  assert.ok(client.includes("function RButton("));
  assert.ok(client.includes("mountPageReact(container, h(OverviewPage))"));
  assert.ok(client.includes("dangerouslySetInnerHTML: { __html: mdToHtml(content, { hints: true }) }"));
});

test("doc history view is composed of React components mounted on the right pane", () => {
  assert.ok(client.includes("function DocHistoryBody("));
  assert.ok(client.includes("function DocRevisionItem("));
  assert.ok(client.includes("mountPageReact(right, h(DocHistoryBody, { doc, data }))"));
  assert.ok(client.includes("dangerouslySetInnerHTML: { __html: mdToHtml(revContent) }"));
  assert.ok(client.includes('if (!right.isConnected) return;'));
});

test("yunxiao sidebar tab labels are plain strings rendered directly", () => {
  assert.ok(client.includes('h("span", { className: "dps-nav-label" }, item.label)'));
  assert.ok(!client.includes("YX_TABS.forEach((item) => {"));
  assert.ok(client.includes("function YxSide("));
  assert.ok(client.includes("function ProjectSide("));
  assert.ok(client.includes("function Brand("));
});

test("sessions page body is a React component with controlled selection", () => {
  assert.ok(client.includes("function SessionsPage({ sessions })"));
  assert.ok(client.includes("mountPageReact(container, h(SessionsPage, { sessions }))"));
  assert.ok(client.includes("function openXrefCode(code)"));
  assert.ok(client.includes('indeterminate = selected.length > 0'));
  assert.ok(!client.includes('const boxes = [];\n        const reviewSelBtn'));
});

test("reviews page, left list and detail card are React components", () => {
  assert.ok(client.includes("function ReviewsPage({ reviews })"));
  assert.ok(client.includes("mountPageReact(container, h(ReviewsPage, { reviews }))"));
  assert.ok(client.includes("function ReviewDetailCard({ rv, reviews })"));
  assert.ok(client.includes("function FindingRow({ rv, finding: f })"));
  assert.ok(client.includes("h(ReviewDetailCard, { key: selected.id, rv: selected, reviews })"));
  assert.ok(!client.includes("function reviewDetail(rv, reviews)"));
  assert.ok(!client.includes("h(DomChunk, { node: reviewDetail(selected, reviews) })"));
});

test("doc read view is a DocReadView React component", () => {
  assert.ok(client.includes("function DocReadView({ doc })"));
  assert.ok(client.includes("mountPageReact(right, h(DocReadView, { doc }))"));
  assert.ok(client.includes('setHeads([...view.querySelectorAll("h2")])'));
  assert.ok(client.includes("bindXref(view)"));
  assert.ok(!client.includes("function renderDocRead(right, doc) {\n        const hasImpl"));
});

test("docs page shell, tree and read integration are React components", () => {
  assert.ok(client.includes("function DocsPage()"));
  assert.ok(client.includes("function DocRightContent({ doc })"));
  assert.ok(client.includes("mountPageReact(container, h(DocsPage))"));
  assert.ok(client.includes("dps-input dps-doc-search"));
  assert.ok(client.includes("function DocsTrashView()"));
  assert.ok(client.includes("h(DocsTrashView)"));
  assert.ok(!client.includes("function renderDocsTrash(container)"));
});

test("docs trash view is React (DocsTrashView / DocTrashCard / DocTrashPaper)", () => {
  assert.ok(client.includes("function DocTrashPaper("));
  assert.ok(client.includes("function DocTrashCard({ doc })"));
  assert.ok(!client.includes("function renderDocTrash(right, doc)"));
  assert.ok(client.includes('className: "dps-doc-trash-at"'));
});

test("tasks page is a React TasksPage with main items and subtask pane", () => {
  assert.ok(client.includes("function TasksPage()"));
  assert.ok(client.includes("function TaskMainItem({ task, rerender })"));
  assert.ok(client.includes("function TaskSubtaskPane({ task, sum })"));
  assert.ok(client.includes("mountPageReact(container, h(TasksPage))"));
  assert.ok(!client.includes("function buildMainItem(task)"));
});

test("local deploy page is a DeployPage React component", () => {
  assert.ok(client.includes("function DeployPage()"));
  assert.ok(client.includes("function DeployConfigBar({ s })"));
  assert.ok(client.includes("function DeployEnvCard({ s })"));
  assert.ok(client.includes("function DeployRunsCard({ s })"));
  assert.ok(client.includes("function DeployToolbar({ refresh })"));
  assert.ok(client.includes("function DeployRunRow({ p, s })"));
  assert.ok(client.includes("mountPageReact(container, h(DeployPage))"));
  assert.ok(!client.includes("function jdRunRow(p, s)"));
  assert.ok(!client.includes("function jdBuildToolbar()"));
  assert.ok(!client.includes("function jdEmptyState("));
});

test("yunxiao settings page is a React YxOverviewPage", () => {
  assert.ok(client.includes("function YxOverviewPage()"));
  assert.ok(client.includes("function YxAccountGrid({ accounts })"));
  assert.ok(client.includes("function YxAccountCard({ account })"));
  assert.ok(client.includes("function YxProjectCard({ account, project })"));
  assert.ok(client.includes("function YxWorkspaceBindingCard({ account })"));
  assert.ok(client.includes("mountYxReact(main, h(YxOverviewPage))"));
  assert.ok(client.includes("function YxButton({ text, cls, onClick, disabled, title, ariaLabel })"));
  assert.ok(client.includes("function YxPageHead({ title, desc, actions })"));
  assert.ok(!client.includes("function accountGrid(accounts)"));
  assert.ok(!client.includes("function renderWorkspaceBinding(container, account)"));
  assert.ok(client.includes("unmountYxReact();"));
});

test("yunxiao dashboard page is a React YxDashboardPage", () => {
  assert.ok(client.includes("function YxDashboardPage()"));
  assert.ok(client.includes("function YxFlowGrid({ items })"));
  assert.ok(client.includes("function YxFlowCard({ flow })"));
  assert.ok(client.includes("mountYxReact(main, h(YxDashboardPage))"));
  assert.ok(client.includes("h(YxDefectTable, { items: pending.slice(0, YX_PREVIEW_LIMIT) })"));
  assert.ok(!client.includes("function flowGrid(items)"));
});

test("yunxiao tests and packages pages are React", () => {
  assert.ok(client.includes("function YxTestsPage()"));
  assert.ok(client.includes("function YxPlanGrid({ items })"));
  assert.ok(client.includes("function YxPlanCard({ plan })"));
  assert.ok(client.includes("function YxPackagesPage()"));
  assert.ok(client.includes("function YxPackageGrid({ items })"));
  assert.ok(client.includes("function YxPackageCard({ repo })"));
  assert.ok(client.includes("mountYxReact(main, h(YxTestsPage))"));
  assert.ok(client.includes("mountYxReact(main, h(YxPackagesPage))"));
  assert.ok(client.includes("function YxPager({ pageData, onPage })"));
  assert.ok(client.includes("function YxRequirementCard({ account, project })"));
  assert.ok(!client.includes("function planGrid(items)"));
  assert.ok(!client.includes("function packageGrid(items)"));
});

test("yunxiao pipelines and code pages are React", () => {
  assert.ok(client.includes("function YxPipelinesPage()"));
  assert.ok(client.includes("function YxPipelineGrid({ items })"));
  assert.ok(client.includes("function YxPipelineCard({ item })"));
  assert.ok(client.includes("function YxCodePage()"));
  assert.ok(client.includes("function YxRepoGrid({ items })"));
  assert.ok(client.includes("function YxRepoCard({ repo })"));
  assert.ok(client.includes("function YxField({ label, children })"));
  assert.ok(client.includes("mountYxReact(main, h(YxPipelinesPage))"));
  assert.ok(client.includes("mountYxReact(main, h(YxCodePage))"));
  assert.ok(!client.includes("function pipelineTable(items)"));
  assert.ok(!client.includes("function repoGrid(items)"));
});

test("yunxiao defects page is React with YxDefectTable and notification side", () => {
  assert.ok(client.includes("function YxDefectsPage()"));
  assert.ok(client.includes("function YxDefectFilterControl("));
  assert.ok(client.includes("h(YxDefectTable, { items: items })"));
  assert.ok(client.includes("h(YxDefectNotificationCard, { account: account })"));
  assert.ok(client.includes("function YxDefectNotificationCard({ account })"));
  assert.ok(!client.includes("function renderDefectNotification("));
  assert.ok(!client.includes("h(DomChunk, { node: noticeNode })"));
  assert.ok(client.includes("mountYxReact(main, h(YxDefectsPage))"));
  assert.ok(client.includes("defectOptionListeners"));
  assert.ok(client.includes("function mergeDefectOptions(items, statuses, members)"));
  assert.ok(client.includes("function YxDefectTable({ items })"));
  assert.ok(client.includes("function YxDefectCard({ item })"));
  assert.ok(client.includes("function PersonBadge({ name })"));
  assert.ok(client.includes("function DefectChip({ text, tone })"));
  assert.ok(!client.includes("function defectTable(items)"));
  assert.ok(!client.includes("function fillStatusFilterOptions(select)"));
  assert.ok(!client.includes("defectStatusFilterControl"));
});

test("yunxiao flows shell and all four subpages are React", () => {
  assert.ok(client.includes("function YxFlowsPage()"));
  assert.ok(client.includes("mountYxReact(main, h(YxFlowsPage))"));
  assert.ok(client.includes("function YxPoliciesPage()"));
  assert.ok(client.includes("function YxPolicyCard({ policy, index })"));
  assert.ok(client.includes("function YxInboxPage()"));
  assert.ok(client.includes("sub === \"rules\" ? h(YxPoliciesPage) : null"));
  assert.ok(client.includes("sub === \"inbox\" ? h(YxInboxPage) : null"));
  assert.ok(client.includes("function YxRunsPage()"));
  assert.ok(client.includes("function YxRunCard({ run })"));
  assert.ok(client.includes("sub === \"runs\" ? h(YxRunsPage) : null"));
  assert.ok(!client.includes("function renderRunsPage(section)"));
  assert.ok(client.includes("function YxLegacyCanvasPage()"));
  assert.ok(client.includes("function YxFlowNode({ node })"));
  assert.ok(client.includes("function YxFlowCanvas({ flow })"));
  assert.ok(client.includes('sub === "canvas" ? h(YxLegacyCanvasPage) : null'));
  assert.ok(!client.includes("function renderLegacyCanvasPage(section)"));
  assert.ok(!client.includes("function renderFlowShell(flow)"));
  assert.ok(!client.includes("function flowNodeEl(node, selected)"));
  assert.ok(!client.includes("DomChunk, { node: subNode }"));
  assert.ok(!client.includes("function renderPoliciesPage(section)"));
  assert.ok(!client.includes("function renderInboxPage(section)"));
  assert.ok(!client.includes("function policyCard(policy, index)"));
  assert.ok(client.includes("drawFlowEdges();"));
  assert.ok(!client.includes('yxNode("div", "yx-card", empty("暂无运行记录"'));
  assert.ok(!client.includes('yxNode("div", "yx-card", empty("没有待确认的分析"'));
});

test("yunxiao policy and inbox subpages are React", () => {
  assert.ok(client.includes("function YxPolicyCard({ policy, index })"));
  assert.ok(client.includes("function YxPoliciesPage()"));
  assert.ok(client.includes("function YxInboxPage()"));
  assert.ok(client.includes("sub === \"rules\" ? h(YxPoliciesPage) : null"));
  assert.ok(client.includes("sub === \"inbox\" ? h(YxInboxPage) : null"));
  assert.ok(client.includes('defaultChecked: Boolean(policy.enabled)'));
  assert.ok(client.includes('yxConfirm("删除规则「" + policy.name + "」？历史运行记录保留。"'));
  assert.ok(client.includes('text: "✓ 批准并修复"'));
  assert.ok(!client.includes("function policyCard(policy, index)"));
});

test("yunxiao runs subpage is React", () => {
  assert.ok(client.includes("function YxRunsPage()"));
  assert.ok(client.includes("function YxRunCard({ run })"));
  assert.ok(client.includes("sub === \"runs\" ? h(YxRunsPage) : null"));
  assert.ok(client.includes('text: "立即扫描"'));
  assert.ok(client.includes('text: "批准"'));
  assert.ok(!client.includes("function renderRunsPage(section)"));
});

test("yunxiao legacy canvas subpage is React", () => {
  assert.ok(client.includes("function YxLegacyCanvasPage()"));
  assert.ok(client.includes("function YxFlowCanvas({ flow })"));
  assert.ok(client.includes("function YxFlowNode({ node })"));
  assert.ok(client.includes('h("svg", { className: "yx-flow-edges" })'));
  assert.ok(client.includes('sub === "canvas" ? h(YxLegacyCanvasPage) : null'));
  assert.ok(!client.includes("function renderLegacyCanvasPage(section)"));
  assert.ok(!client.includes("DomChunk, { node: subNode }"));
});

test("yunxiao modal shell is a React YxDialogShell with sync body/foot API", () => {
  assert.ok(client.includes("function YxDialogShell("));
  assert.ok(client.includes("function yxModal(title, wide, opts)"));
  assert.ok(client.includes("dialogRoot = ReactDomClient.createRoot(overlay)"));
  assert.ok(client.includes("dialogRoot.render(h(YxDialogShell"));
  assert.ok(client.includes("const yxDialogClosers = new WeakMap();"));
  assert.ok(client.includes("get box() { return boxEl; }"));
  assert.ok(client.includes('"aria-modal": side ? undefined : "true"'));
  assert.ok(client.includes("function yxCloseSide()"));
  assert.ok(client.includes("function yxCloseAll()"));
});

test("doc and review pickers are React components (no DomChunk left)", () => {
  assert.ok(client.includes("function DocPartTabs()"));
  assert.ok(client.includes("function DocPickerButton({ current })"));
  assert.ok(client.includes("function DocTocButton({ heads })"));
  assert.ok(client.includes("function TrashPickerButton({ current })"));
  assert.ok(client.includes("function ReviewPickerButton({ current, reviews })"));
  assert.ok(client.includes("h(DocPartTabs)"));
  assert.ok(client.includes("h(DocPickerButton, { key: \"picker\", current: doc })"));
  assert.ok(client.includes("h(DocTocButton, { key: \"toc\", heads })"));
  assert.ok(client.includes("h(TrashPickerButton, { current: doc })"));
  assert.ok(client.includes("h(ReviewPickerButton, { current: rv, reviews })"));
  assert.ok(!client.includes("h(DomChunk, { node: docPartTabs(doc) })"));
  assert.ok(!client.includes("node: reviewPickerButton(rv, reviews)"));
});

test("task subtask rows and row actions are React components", () => {
  assert.ok(client.includes("function TaskRowActions({ actions, boxClass })"));
  assert.ok(client.includes("function TaskSubtaskRow({ task })"));
  assert.ok(client.includes("h(TaskRowActions, { actions: taskRowActions(task), boxClass: \"dps-st-actions\" })"));
  assert.ok(client.includes("h(TaskSubtaskRow, { key: k.id, task: k })"));
  assert.ok(!client.includes("function buildSubtaskRowV5(task)"));
  assert.ok(!client.includes("function buildSubtaskRowActionsV5(actions, boxClass)"));
});

test("task drawer main button and subtask board/overview are React", () => {
  assert.ok(client.includes("function SubtaskBoard({ task, sum })"));
  assert.ok(client.includes("function SubtaskOverview({ mainTasks, subtasks })"));
  assert.ok(client.includes("function SubtaskRing({ percent, tone, label })"));
  assert.ok(client.includes("function SubtaskStack({ counts, total, label })"));
  assert.ok(client.includes("function SubtaskLegend({ counts })"));
  assert.ok(client.includes("h(SubtaskBoard, { task, sum })"));
  assert.ok(client.includes("h(SubtaskOverview, { mainTasks, subtasks: activeSubtasks })"));
  assert.ok(client.includes('const makeSend = () => h(RButton, { text: "发送"'));
  assert.ok(!client.includes("h(DomChunk, { key: \"main\", node: mainBtn })"));
  assert.ok(!client.includes("function buildSubtaskBoardV5("));
  assert.ok(!client.includes("function buildSubtaskOverviewV5("));
});

test("yunxiao defect notification card is React", () => {
  assert.ok(client.includes("function YxDefectNotificationCard({ account })"));
  assert.ok(client.includes("h(YxDefectNotificationCard, { account: account })"));
  assert.ok(client.includes("defect.notification.settings.update"));
  assert.ok(client.includes("notifier.loadAssignees()"));
  assert.ok(!client.includes("function renderDefectNotification("));
  assert.ok(!client.includes("h(DomChunk"));
});

test("popup menu review meta is React elements; DomChunk helpers removed", () => {
  assert.ok(!client.includes("function DomChunk("));
  assert.ok(!client.includes("function PopMenuNodes("));
  assert.ok(client.includes("for (const node of (pick.meta || [])) metaChildren.push(node);"));
  assert.ok(client.includes('h("span", { className: "dps-badge " + (rv.stale ? "stale" : rv.status) }'));
});

test("yunxiao confirm / pipeline / run / log dialogs render React bodies via renderBody/renderFoot", () => {
  assert.ok(client.includes("renderBody(element) {"));
  assert.ok(client.includes("renderFoot(element) {"));
  assert.ok(client.includes("function YxConfirmActions({ okLabel, danger, onOk, onCancel })"));
  assert.ok(client.includes("function YxPipelineDetailBody({ pipelineId, pipelineName })"));
  assert.ok(client.includes("function YxPipelineRunBody({ pipelineId, pipelineName, runId })"));
  assert.ok(client.includes("function YxJobLogBody({ pipelineId, runId, jobId })"));
  assert.ok(client.includes('dialog.renderBody(h("p", { className: "yx-confirm-text" }, String(message == null ? "" : message)));'));
  assert.ok(client.includes('dialog.renderFoot(h(YxConfirmActions, { okLabel: opts.okLabel || "确认", danger: Boolean(opts.danger), onOk, onCancel: dialog.close }));'));
  assert.ok(client.includes("dialog.renderBody(h(YxPipelineDetailBody, { pipelineId: item.id, pipelineName: item.name }));"));
  assert.ok(client.includes("dialog.renderBody(h(YxPipelineRunBody, { pipelineId: pipeline.id, pipelineName: pipeline.name, runId: run.pipelineRunId }));"));
  assert.ok(client.includes("dialog.renderBody(h(YxJobLogBody, { pipelineId: pipelineId, runId: runId, jobId: jobId }));"));
  assert.ok(!client.includes("function renderPipelineDetail("));
  assert.ok(!client.includes('dialog.body.append(empty("正在读取", item.name))'));
});

test("yunxiao account form, repo detail and policy test dialogs render React bodies", () => {
  assert.ok(client.includes("function YxAccountFormBody({ model, editing })"));
  assert.ok(client.includes("function YxAccountFormActions({ onSave, onCancel })"));
  assert.ok(client.includes("function YxRepoDetailBody({ repo, dialog })"));
  assert.ok(client.includes("function YxRepoBranches({ repo })"));
  assert.ok(client.includes("function YxRepoMrs({ repo, dialog })"));
  assert.ok(client.includes("function YxPolicyTestBody({ policyLike })"));
  assert.ok(client.includes('dialog.renderBody(h(YxAccountFormBody, { model: model, editing: editing }));'));
  assert.ok(client.includes('dialog.renderBody(h(YxRepoDetailBody, { repo: repo, dialog: dialog }));'));
  assert.ok(client.includes('dialog.renderBody(h(YxPolicyTestBody, { policyLike: policyLike }));'));
  assert.ok(!client.includes("function renderRepoBranches("));
  assert.ok(!client.includes("function renderRepoMrs("));
});

test("yunxiao run-pipeline form and orchestration run-detail dialogs render React bodies", () => {
  assert.ok(client.includes("function YxRunPipelineBody({ pipeline, model })"));
  assert.ok(client.includes("function YxRunPipelineActions({ onRun, onCancel })"));
  assert.ok(client.includes("function YxRunDetailBody({ run })"));
  assert.ok(client.includes("function YxRunDetailActions({ run, dialog })"));
  assert.ok(client.includes("dialog.renderBody(h(YxRunPipelineBody, { pipeline: pipeline, model: model }));"));
  assert.ok(client.includes("dialog.renderFoot(h(YxRunPipelineActions, { onRun: onRun, onCancel: dialog.close }));"));
  assert.ok(client.includes("dialog.renderBody(h(YxRunDetailBody, { run: run }));"));
  assert.ok(client.includes("dialog.renderFoot(h(YxRunDetailActions, { run: run, dialog: dialog }));"));
  assert.ok(!client.includes('var form = yxNode("div", "yx-form");'));
  assert.ok(!client.includes("var sourceFields = [];"));
});

test("yunxiao defect detail dialog renders React body with rich/attachment helpers", () => {
  assert.ok(client.includes("function YxDefectDetailBody({ detail, dialog })"));
  assert.ok(client.includes("function YxRich({ content, format, attachments, defectId })"));
  assert.ok(client.includes("function YxAttachmentThumb({ defect, file })"));
  assert.ok(client.includes("function YxAttachmentRow({ defect, file })"));
  assert.ok(client.includes("dialog.renderBody(h(YxDefectDetailBody, { detail: detail, dialog: dialog }));"));
  assert.ok(client.includes('dialog.renderBody(h(YxEmpty, { title: "正在读取", detail: item.serialNumber || item.id }));'));
  assert.ok(!client.includes("function renderDefectDetail("));
  assert.ok(!client.includes("function attachmentThumb("));
  assert.ok(!client.includes("function attachmentRow("));
});

test("yunxiao policy drawer body and field controls are React components", () => {
  assert.ok(client.includes("function YxPolicyDrawerBody({ base, model })"));
  assert.ok(client.includes("function YxPolicyGroup({ title, children })"));
  assert.ok(client.includes("function YxPolicyText({ label, value, placeholder, onCommit })"));
  assert.ok(client.includes("function YxPolicyNumber({ label, value, min, max, onCommit })"));
  assert.ok(client.includes("function YxPolicyArea({ label, value, placeholder, onCommit })"));
  assert.ok(client.includes("function YxPolicyTextarea({ label, value, placeholder, rows, onCommit })"));
  assert.ok(client.includes("function YxPolicyCheck({ label, checked, onChange })"));
  assert.ok(client.includes("function YxPolicySelect({ label, options, value, onChange, role })"));
  assert.ok(client.includes("function YxPolicyDrawerActions({ onTest, onCancel, onSave })"));
  assert.ok(client.includes("dialog.renderBody(h(YxPolicyDrawerBody, { base: base, model: model }));"));
  assert.ok(client.includes('h(YxButton, { text: "试运行匹配", disabled: busy, onClick: onTest }),'));
  assert.ok(client.includes("onTest: function () { testPolicyMatches(base); },"));
  assert.ok(client.includes("onSave: save"));
  assert.ok(!client.includes("function fillSelectOptions("));
  assert.ok(!client.includes('dialog.foot.append(yxButton("保存规则"'));
  assert.ok(!client.includes("dialog.body"));
  assert.ok(!client.includes("dialog.foot"));
});

test("tasks empty state is React and obsolete command DOM builders are removed", () => {
  assert.ok(client.includes("function TasksEmptyState({ onCreate, onCreateDirect })"));
  assert.ok(client.includes("mountPageReact(container, h(TasksEmptyState, { onCreate: () => talk(\"wait\"), onCreateDirect: () => talk(\"auto\") }))"));
  for (const name of ["emptyState", "renderRequirement", "pager", "cardEl", "activityList", "personBadge", "defectChip", "yxButton", "yxField", "yxInput", "fieldEl", "inputEl", "textareaEl", "selectEl", "runBadge", "policyModeBadge", "statTile", "applyDefectStatusTone", "applyDefectRecordTone", "selectedOptionText", "taskAttentionBadges", "taskStatusBadge"]) {
    assert.ok(!client.includes("function " + name + "("), "should be removed: " + name);
  }
});

test("client is Chinese-only: locale dictionaries, translation helpers and locale subscription are removed", () => {
  assert.ok(!client.includes("LOCALE_DICTS"));
  assert.ok(!client.includes("TR_TEXT_RULES"));
  assert.ok(!client.includes("LOCALE_NS"));
  assert.ok(!client.includes("ctx.locale"));
  assert.ok(!client.includes("localeT"));
  assert.ok(!client.includes("localeId"));
  assert.ok(!client.includes("mountedWorkspaces"));
  assert.ok(!client.includes("ZH_TEXT"));
  assert.ok(!client.includes("trText"));
  assert.ok(!client.includes("localizedLabels"));
  assert.ok(!/\btr\(/.test(client));
  assert.ok(client.includes('title: "项目工作台",'));
  assert.ok(client.includes('task: {"todo":"待开始"'));
});

test("toast module renders through the host-provided react-dom root with a legacy fallback", () => {
  assert.ok(client.includes('require("react-dom/client")'));
  assert.ok(client.includes("ReactDomClient.createRoot(toastHostEl)"));
  assert.ok(client.includes("function ToastHost()"));
  assert.ok(client.includes("toastRoot.unmount()"));
  assert.ok(client.includes('toastWrap.append(item)'), "keeps the old imperative toast when react-dom is absent");
});

test("yunxiao global overlays render through the React overlay host", () => {
  assert.ok(client.includes("function YxOverlayHost()"));
  assert.ok(client.includes("function YxImagePreview("));
  assert.ok(client.includes("function YxImageMenu("));
  assert.ok(client.includes("function YxGlobalNotice("));
  assert.ok(client.includes("ReactDomClient.createRoot(yxOverlayHostEl)"));
  assert.ok(client.includes("setYxOverlay({ notice: { count, items, onOpen: options.onOpen } })"));
  assert.ok(!client.includes("var lightboxState = null;"));
  assert.ok(!client.includes("imageMenuEl.remove()"));
});

test("pop menu renders through its React host with an imperative store", () => {
  assert.ok(client.includes("function PopMenuHost()"));
  assert.ok(client.includes("function PopMenuView("));
  assert.ok(client.includes("function PopMenuItem("));
  assert.ok(client.includes("function iconElement("));
  assert.ok(client.includes("ReactDomClient.createRoot(popMenuHostEl)"));
  assert.ok(!client.includes("popMenuEl.classList"));
  assert.ok(!client.includes("popMenuEl.append"));
});

test("drawer shell renders through its React host while callers keep building body DOM", () => {
  assert.ok(client.includes("function DrawerHost()"));
  assert.ok(client.includes("function DrawerView("));
  assert.ok(client.includes("ReactDomClient.createRoot(drawerHostEl)"));
  assert.ok(client.includes("model.build(body)"));
  assert.ok(!client.includes("drawer.textContent = \"\""));
  assert.ok(!client.includes("drawer.append(dialog)"));
  assert.ok(!client.includes("drawer.classList.toggle(\"side\""));
});

test("local repos page is a React tab wired through the project detail renderer", () => {
  assert.ok(client.includes("function LocalReposPage({ projectId })"));
  assert.ok(client.includes("function GitDiffLines({ text })"));
  assert.ok(client.includes("function renderLocalRepos(container, headSlot)"));
  assert.ok(client.includes('{ key: "repos", label: () => "仓库", icon: "branch" }'));
  assert.ok(client.includes("repos: renderLocalRepos"));
  assert.ok(client.includes('rpc("git.repos", { projectId })'));
  assert.ok(client.includes('rpc("git.commit"'));
  assert.ok(client.includes('rpc("git.push"'));
  assert.ok(client.includes('rpc("git.branches"'));
  assert.ok(client.includes('rpc("git.switch"'));
  assert.ok(client.includes('rpc("git.merge"'));
  assert.ok(client.includes('rpc("git.commitDiff"'));
  assert.ok(!client.includes('rpc("git.stage"'));
  assert.ok(!client.includes('rpc("git.unstage"'));
  assert.ok(client.includes("lg-branch-bar"));
  assert.ok(client.includes("lg-file-check"));
  assert.ok(client.includes("lg-commit-file"));
  assert.ok(client.includes("lg-callout"));
});

test("composer action panel uses compact custom listboxes with ellipsis text", () => {
  assert.ok(client.includes("function ComposerActionSelect("));
  const start = client.indexOf("function ComposerActionControl(");
  const end = client.indexOf("function apply(ctx)", start);
  assert.ok(start > 0 && end > start);
  const control = client.slice(start, end);
  assert.ok(control.includes("h(ComposerActionSelect"));
  assert.ok(!control.includes('h("select"'), "should use the custom compact listbox instead of a native select");
  assert.ok(control.includes("dpa-row-label"));
  assert.ok(control.includes("dpa-pill-text"));
  assert.ok(client.includes("aria-activedescendant"));
  assert.ok(control.includes("closeActionPanel"));
  assert.ok(control.includes('["none", "非指定"]'));
  assert.ok(control.includes('setKind("none")'));
  assert.ok(control.includes('kind: "none"'));
  assert.ok(client.includes(".dpa-sel-val{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"));
  assert.ok(client.includes(".dpa-check-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"));
  assert.ok(client.includes("width:min(300px,calc(100vw - 16px))"));
  assert.ok(!client.includes(".dpa-dialog"));
});

test("composer action panel only configures the action and waits for the user to send", () => {
  const start = client.indexOf("function ComposerActionControl(");
  const end = client.indexOf("function apply(ctx)", start);
  assert.ok(start > 0 && end > start);
  const control = client.slice(start, end);
  assert.ok(!control.includes('apply("auto")'), "no direct-start button in the composer panel");
  assert.ok(!control.includes('startMode: mode'), "composer always submits wait mode");
  assert.ok(control.includes('startMode: "wait"'));
  assert.ok(!control.includes("直接开始"));
  assert.ok(!control.includes("直接执行"));
  assert.ok(!control.includes("直接审核"));
  assert.ok(!control.includes("直接初始化"));
  const modeButtons = control.slice(control.indexOf("dpa-modes"));
  assert.ok(modeButtons.includes('className: "dpa-mode primary"'), "single primary confirm button");
  assert.equal((modeButtons.match(/className: "dpa-mode primary"/g) || []).length, 2, "one confirm button per branch (noneKind / action)");
});
