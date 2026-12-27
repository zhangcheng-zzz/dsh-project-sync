# 客户端 React / i18n 渐进迁移进度

> 记录 2026-12-27 的渐进迁移批次。原则：不整页重写，按模块拆出 React 组件；每步在本地 DSH GUI 验证后提交；
> 无 react-dom 时能退回的实现保留退化路径（至少 toast）。本轮结束时的测试基线：`npm test` 79/79 通过。

## 已迁移的模块

### 浮层 / 对话框

| 模块 | React 组件 | 说明 |
|---|---|---|
| Toast | `ToastHost` + `createRoot(toastHostEl)` | 独立 root、小 store；`react-dom/client` 缺少时保留旧命令式 toast |
| 云效图片灯箱 / 右键菜单 / 应用内通知 | `YxOverlayHost` / `YxImagePreview` / `YxImageMenu` / `YxGlobalNotice` | 模块级 store + `useSyncExternalStore`；`.yx-overlay-host` 在 `.dps-global-layer` 内 |
| 全局弹出菜单 | `PopMenuHost` / `PopMenuView` / `PopMenuItem` | 保留锚点定位、滚动到当前项、`doc`/`review` 菜单；`meta` 里的旧 DOM 节点由 `PopMenuNodes` 嵌入 |
| 抽屉 / 对话框外壳 | `DrawerHost` / `DrawerView` | 内容仍由 `buildContent(body)` 填充；标题/aria/footer 提取改为 `MutationObserver` 订阅，兼容异步子 root |
| 通用表单 | `FormModalBody` / `FormField` | `formModal` 走 `mountDrawerReact`；受控输入、提交 busy、toast 报错 |
| 确认框 | `ConfirmModalBody` | `confirmModal` |
| 绑定管理 | `BindingsModalBody` | `bindingsModal` |
| 会话手动词 / 会话已创建 | `SessionManualModalBody` / `SessionCreatedModalBody` | |
| 文档多选 | `DocPickerModalBody` | 受控复选框、计数、全选/清空、开始按钮禁用态 |
| 审核任务选择 | `PickTaskForReviewBody` | 状态徽标用 `taskDisplayStatus` 重建为 React span |
| Jenkins 连接设置 | `JdSettingsBody` | 受控输入、错误显示、busy |
| 运行流水线（加载/失败/表单） | `JdRunLoadingBody` / `JdRunErrorBody` / `JdRunDialogBody` | 分支 select/input、building 禁用、空分支校验 |
| 任务详情抽屉 | `TaskDrawerBody` + `TaskStatusBadge` | 主按钮为 React `RButton` 元素（发送仍把 `event.currentTarget` 交给 `sendTaskAnswers` 做发送中禁用）；更多菜单走 `openPopMenu` |
| 交互式任务结果卡 | `TaskResultCard` / `ResultRawText` / `ResultChoiceItem` / `ResultRequestItem` | 单选/多选/补充输入、草稿 Map、`data-ask-*`、修改回答；仍调用原 `submitTaskAnswer` |

`openDrawer((d) => {` 形式的旧回调在本轮结束时为 0 处；新增内容一律走 `mountDrawerReact(body, element)`，子 root 通过
`data-dps-react-root` 标记，`DrawerView` 卸载时（延后一个宏任务）逐个 `unmount`。

### 页面

| 页面 | React 组件 | 入口 |
|---|---|---|
| 项目列表 | `ProjectListBody` | `renderProjectList` → `mountPageReact` |
| 概览 | `OverviewPage` / `OverviewCard` / `RButton` / `DocPreview` / `TaskAttentionBadges` | `renderOverviewV5` → `mountPageReact` |
| 任务 | `TasksPage` / `TaskMainItem` / `TaskSubtaskPane` / `TaskSubtaskRow` / `TaskRowActions` | `renderTasksV5` → `mountPageReact`；筛选栏、主行、子任务行、行操作（动作来自 `taskRowActions` 的描述数组）已 React；看板（`SubtaskBoard`）与子任务总览（`SubtaskOverview` 及 `SubtaskRing`/`SubtaskStack`/`SubtaskLegend`）已 React |
| 动态 | `ActivityList` | `renderActivity` → `mountPageReact` |
| 文档页 | `DocsPage` / `DocRightContent` / `DocReadView` | 模式页签、文档树（搜索 state 过滤）、右侧阅读（`DocReadView`）/历史（`renderDocHistory` 异步挂 ref 容器）；`docPartTabs`/`docPickerButton`/`docTocButton` 已为 React 组件 |
| 文档垃圾箱 | `DocsTrashView` / `DocTrashCard` / `DocTrashPaper` | 垃圾箱树、选中态、卡片（恢复/彻底删除）、正文与实现链路附卷；`trashPickerButton` 已为 React 组件 |
| 文档历史版本 | `DocHistoryBody` / `DocRevisionItem` | `renderDocHistory` 取数后 `mountPageReact(right, ...)` |
| 会话 | `SessionsPage` | `renderSessions` → `mountPageReact`；选择集/全选/半选/批量按钮/更多菜单/引用（`openXrefCode`） |
| 审核 | `ReviewsPage` / `ReviewDetailCard` / `FindingRow` | 左侧审核记录列表；右侧卡头、meta、变更集、摘要、五维结果、要求核对表、规范建议、裁决记录、动作栏（`ReviewPickerButton` 为 React 组件） |
| 云效弹窗外壳 | `YxDialogShell` | `yxModal` 保留同步 API（overlay/body/foot/close/box）；overlay 作为 React root 容器，box 由 React 渲染，body/foot 同步节点经 layoutEffect 嵌入；Escape 仅关栈顶、遮罩点击、yxConfirm 沿用 |
| 云效编排 · 旧版画布子页 | `YxLegacyCanvasPage` / `YxFlowCanvas` / `YxFlowNode` | 流程下拉（defaultValue 当前项、切换 render）、只读说明、节点定位/图标/副标题/端口（`data-nid`、`data-side`、aria-label）、空态「没有旧版画布编排」；连线由 `YxFlowsPage` 的 useEffect 调用 `drawFlowEdges()` 在挂载后绘制 |
| 云效编排 · 运行记录子页 | `YxRunsPage` / `YxRunCard` | `YxFlowsPage` 按 `sub === "runs"` 直接渲染；引擎状态卡（徽标/title、扫描异常、状态下拉、刷新、立即扫描）、空态、运行卡（状态徽标、serial+subject、规则/模式/结论/MR 链接、时间与耗时、详情、批准），详情/裁决仍走 `openRunDetail`/`confirmRun` |
| 云效编排 · 规则/待确认子页 | `YxPoliciesPage` / `YxPolicyCard`、`YxInboxPage` | `YxFlowsPage` 按 `sub` 直接渲染；规则编辑抽屉/模板/试运行/删除确认仍走 `openPolicyDrawer`/`testPolicyMatches`/`yxConfirm`，裁决走 `confirmRun` |
| 云效编排页（外壳） | `YxFlowsPage` | `renderFlows` → `mountYxReact(main, ...)` + `YxPageHead`；5 个统计块（启用规则/运行中/待确认/今日完成/需处理）跳子页签；规则/待确认/运行记录/旧版画布四个子页均已 React（YxPoliciesPage/YxInboxPage/YxRunsPage/YxLegacyCanvasPage），旧版画布连线在 useEffect 中绘制 |
| 云效缺陷页（外壳 + 统计 + 筛选 + 卡片） | `YxDefectsPage` / `YxDefectFilterControl` / `YxDefectTable` / `YxDefectCard` / `PersonBadge` / `DefectChip` | `renderDefects` → `mountYxReact(main, ...)` + `YxPageHead`；5 个统计块可点选状态筛选、受控状态下拉/负责人下拉（含清空按钮）、分页、缓存提示；缺陷卡片 React（行内状态下拉受控、状态选项异步加载、保存后按 `item.statusId/statusName` 回填，卡片色轨/标签/草稿/处理/详情）；异步选项合并经 `defectOptionListeners` 通知缺陷页与卡片重绘；右侧 `renderDefectNotification` 通知卡暂经 DomChunk 嵌入 |
| 云效流水线/代码页 | `YxPipelinesPage` / `YxPipelineGrid` / `YxPipelineCard`、`YxCodePage` / `YxRepoGrid` / `YxRepoCard` / `YxField` | `renderPipelines`/`renderCode` → `mountYxReact(main, ...)` + `YxPageHead`；统计条、关键词筛选（受控输入/回车查询/清空）、分页、卡片、缓存提示；卡内按钮仍调用既有 `openPipeline`/`openRunPipeline`/`openRepoDetail` |
| 云效测试/制品页 | `YxTestsPage` / `YxPlanGrid` / `YxPlanCard`、`YxPackagesPage` / `YxPackageGrid` / `YxPackageCard` / `YxPager` / `YxRequirementCard` | `renderTests`/`renderPackages` → `mountYxReact(main, ...)` + `YxPageHead`；统计条、加载/错误/缓存提示、空态、卡片、上下分页器 |
| 云效概览（dashboard） | `YxDashboardPage` / `YxFlowGrid` / `YxFlowCard` | `createYunxiaoWorkbench.renderDashboard` → `mountYxReact(main, ...)` + `YxPageHead`；6 个统计块跳页签、待处理缺陷卡用 `YxDefectTable`、流程编排卡 |
| 云效设置页（overview） | `YxOverviewPage` / `YxAccountGrid` / `YxAccountCard` / `YxProjectCard` / `YxWorkspaceBindingCard` / `YxStatTile` / `YxButton` / `YxEmpty` / `YxPageHead` | `createYunxiaoWorkbench.renderOverview` → `mountYxReact(main, ...)` + `mountYxReact(headSlot, YxPageHead)`；`saveWorkspaceBinding`/`loadProjects` 等动作保留 |
| 本地部署 | `DeployPage` / `DeployEnvCard` / `DeploySvcTile` / `DeployRunsCard` / `DeployToolbar` / `DeployResults` / `DeployRunRow` / `DeployEmptyState` / `DeploySkeleton` / `JdButton` | `renderDeploy` 只留 `pageHead` 后 `mountPageReact`；`jd` 仍负责轮询/取数；筛选/搜索/排序只触发组件内 `setTick` 重绘（不再 `renderAll`），读取 `jd.*` 共享状态 |

页面级 root 登记在 `pageReactRoots`：`renderAll()` 清空 `mainEl` 前统一 unmount；`dispose()` 兜底也清理。
已经用 React 页面的 `pageHead` 仍是命令式 DOM 节点（`pageHead` 返回节点，不做转换）。

### i18n

- `LOCALE_DICTS`：中英对照 528 个 key（业务状态词、常用按钮、状态词表、辅助函数文案、云效/本地部署常见词……）。
- `trText(text)`：先查 `ctx.locale` 精确词典；落不到且 locale 非中文时按 `TR_TEXT_RULES`（58 条正则模板）翻译动态字符串。
- 接入点：`btn` / `pageHead` / `emptyState` / `fieldEl` 的文本参数、`el()` / `yxNode()` 的 `textContent`、`toast()`。
- `L.task/doc/specCat/review/reviewType/conformance/sev/cat/exp` 改为按 locale 惰性取值的 getter（全站调用点不动）。
- 切换语言只重绘已挂载的工作台（`mountedWorkspaces`）；`localeId` 跟踪 active locale，模板规则只在非 `zh*` locale 下生效。

## 尚未迁移 / 已知缺口

- **文档 / 审核小件**：`docPartTabs`、`docPickerButton`、`docTocButton`、`trashPickerButton`、`reviewPickerButton` 已迁为 React 组件（`DocPartTabs`/`DocPickerButton`/`DocTocButton`/`TrashPickerButton`/`ReviewPickerButton`），弹层菜单用 `event.currentTarget` 作锚点。
- **任务页**：主行、子任务行、行操作、任务抽屉主按钮、子任务总览与看板均已是 React；原 `buildSubtask*V5` DOM 构建器已删除。
- **本地部署页**：页面已 React；`jd` 轮询/取数与 `jdShortUrl`/`jdJobUrl` 等纯函数保留，旧 `jdEmptyState`/`jdSkeleton`/`jdRunRow`/`jdRenderResults`/`jdBuildToolbar`/`jdRefreshResults`/`jdResetFilters` 已删除。
- **云效工作台**：设置页（overview）与概览仪表盘（dashboard）已迁为 React；概览的待处理缺陷卡用 `YxDefectTable`，流程编排卡片为 `YxFlowGrid`/`YxFlowCard`；页头经 `YxPageHead` 单独挂到 `headSlot`。测试页、制品页、流水线页与代码页已迁为 React（`YxTestsPage`/`YxPlanGrid`/`YxPlanCard`、`YxPackagesPage`/`YxPackageGrid`/`YxPackageCard`、`YxPipelinesPage`/`YxPipelineGrid`/`YxPipelineCard`、`YxCodePage`/`YxRepoGrid`/`YxRepoCard`，共用 `YxPager`/`YxField`/`YxRequirementCard`）；流水线详情/运行与仓库详情弹窗仍走旧命令式 `yxModal` 函数；缺陷页外壳/统计条/受控筛选/分页已迁为 React（`YxDefectsPage` / `YxDefectFilterControl`），缺陷卡片 `defectTable` 与右侧通知配置卡 `renderDefectNotification` 暂经 `DomChunk` 嵌入；`mergeDefectOptions` 改为调用 `defectReactRefresh` 触发 React 重绘（不再直接改筛选下拉 DOM）；编排页外壳（统计条 + 子页签）已迁为 React（`YxFlowsPage`）；规则子页（`YxPoliciesPage`/`YxPolicyCard`：模板/新建、规则卡、启用开关、试运行、编辑、上下移、删除确认）与待确认子页（`YxInboxPage`：分析卡、批准/转人工/忽略、打开会话）已 React；运行记录子页（`YxRunsPage`/`YxRunCard`：引擎状态卡、状态筛选、刷新/立即扫描、运行卡片/批准/详情）已 React；旧版画布子页（`YxLegacyCanvasPage`/`YxFlowCanvas`/`YxFlowNode`：流程选择器、只读提示、节点/端口/`svg.yx-flow-edges`）已 React，连线仍由挂载后 `useEffect` 的 `drawFlowEdges()` 绘制；四个子页全部 React；画布连线在 `useEffect` 中由 `drawFlowEdges()` 绘制（挂载后尺寸可用）；顺带修复运行记录/待确认空态把 DOM 节点当文本传的 `[object HTMLDivElement]` 缺陷。云效弹窗 `yxModal` 的外壳（overlay / .dps-dialog / 标题 / 关闭按钮 / 焦点与 aria）已由 React `YxDialogShell` 渲染（每个弹窗一个 createRoot，overlay 即 root 容器）；调用方拿到的 body / foot 仍是同步创建的真实 DOM 节点（经 display:contents 占位嵌入 React 树），`dialog.box` 为 React 提交后可读取的 getter；`yxCloseSide` / `yxCloseAll` 通过 WeakMap 里的 closeDialog 关闭；弹窗正文仍由调用方命令式填充。
- 云效页面级 root 由工作台闭包里的 `pageReactRoots`（`mountYxReact` / `unmountYxReact`）管理，`render()` 与 `stop()` 前统一 unmount；React 页不再走 `yxLiftPageHead`（标题不放进 `main` 内的 `.yx-title`）。
- 目前仅剩的 `DomChunk` 用法：云效缺陷页右侧的 `renderDefectNotification` 通知配置卡；`rowMenuBtn` 等仍返回 DOM 节点用于弹层菜单、项目列表等（`taskRowActions` 只返回动作描述数组，由 `TaskRowActions` 渲染）。
- i18n 仍非“全量”：不少 JSX 内 hard-code 中文、模板字符串/拼接文案未提取成词条。词典/规则未命中的文案保持中文。

## 约定与注意

- `mountPageReact(container, element)` 会 `createRoot(container)` 并把 root 加入 `pageReactRoots`；禁止绕过它直接往页面容器再开 root。
- 嵌套 React root 的内容（原 `display:contents` host 内）不再匹配 `.dps-dialog-body>h3` / `.dps-dialog-body>.dps-btn` 这类直接子选择器；
  已为该 host 补 `.dps-react-in-drawer>h3` / `.dps-react-in-drawer>.dps-btn` 等价样式，新增直接子选择器时要同时考虑这条。
- 本地 GUI 验证方式：临时在 `index.js` 的 `webServer` 注入里 emit `webserver/entry-url` 取本机登录 URL 写到临时文件（不打印令牌），
  用 ego-browser 打开并驱动页面；验证完成后删除临时探针、重新 `plugin_manager set_plugin` 并删除临时文件。
- 回归提醒：批量 `replaceAll` 改 `item.label` 曾误伤云效 `YX_TABS`（字符串 label 被当函数调用），已在 `buildYxSide` 用 `trText(item.label)` 修复；
  类似全局替换要检查同名调用点。

## 后续优先级建议

1. 把云效 `renderDefectNotification` 通知配置卡迁为 React，彻底去掉 `DomChunk`；
2. 把 `rowMenuBtn` 等仍返回 DOM 节点的小构建器替换为 React 元素（项目列表/文档/审核菜单等）；
3. 逐页把 JSX 内中文与模板字符串补进 `LOCALE_DICTS` / `TR_TEXT_RULES`，或继续用中文原文 key 的方式批量补。
