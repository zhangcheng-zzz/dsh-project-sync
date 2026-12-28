# 客户端 React / i18n 渐进迁移进度

> 记录 2026-12-27 起的渐进迁移批次。原则：不整页重写，按模块拆出 React 组件；每步在本地 DSH GUI 验证后提交；
> 无 react-dom 时能退回的实现保留退化路径（至少 toast）。当前测试基线：`npm test` 110/110 通过（2026-12-28 收尾批次）。

## 已迁移的模块

### 浮层 / 对话框

| 模块 | React 组件 | 说明 |
|---|---|---|
| Toast | `ToastHost` + `createRoot(toastHostEl)` | 独立 root、小 store；`react-dom/client` 缺少时保留旧命令式 toast |
| 云效图片灯箱 / 右键菜单 / 应用内通知 | `YxOverlayHost` / `YxImagePreview` / `YxImageMenu` / `YxGlobalNotice` | 模块级 store + `useSyncExternalStore`；`.yx-overlay-host` 在 `.dps-global-layer` 内 |
| 全局弹出菜单 | `PopMenuHost` / `PopMenuView` / `PopMenuItem` | 保留锚点定位、滚动到当前项、`doc`/`review` 菜单；`review` 菜单项的 `meta` 为 React 元素（`PopMenuNodes` 已删除） |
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
| 云效缺陷页（外壳 + 统计 + 筛选 + 卡片 + 通知卡） | `YxDefectsPage` / `YxDefectFilterControl` / `YxDefectTable` / `YxDefectCard` / `PersonBadge` / `DefectChip` / `YxDefectNotificationCard` | `renderDefects` → `mountYxReact(main, ...)` + `YxPageHead`；5 个统计块可点选状态筛选、受控状态下拉/负责人下拉（含清空按钮）、分页、缓存提示；缺陷卡片 React（行内状态下拉受控、状态选项异步加载、保存后按 `item.statusId/statusName` 回填，卡片色轨/标签/草稿/处理/详情）；异步选项合并经 `defectOptionListeners` 通知缺陷页与卡片重绘；右侧 `YxDefectNotificationCard` 通知配置卡已 React（开关/负责人/查询间隔/刷新检查、保存后 render 重挂载） |
| 云效流水线/代码页 | `YxPipelinesPage` / `YxPipelineGrid` / `YxPipelineCard`、`YxCodePage` / `YxRepoGrid` / `YxRepoCard` / `YxField` | `renderPipelines`/`renderCode` → `mountYxReact(main, ...)` + `YxPageHead`；统计条、关键词筛选（受控输入/回车查询/清空）、分页、卡片、缓存提示；卡内按钮仍调用既有 `openPipeline`/`openRunPipeline`/`openRepoDetail` |
| 云效测试/制品页 | `YxTestsPage` / `YxPlanGrid` / `YxPlanCard`、`YxPackagesPage` / `YxPackageGrid` / `YxPackageCard` / `YxPager` / `YxRequirementCard` | `renderTests`/`renderPackages` → `mountYxReact(main, ...)` + `YxPageHead`；统计条、加载/错误/缓存提示、空态、卡片、上下分页器 |
| 云效概览（dashboard） | `YxDashboardPage` / `YxFlowGrid` / `YxFlowCard` | `createYunxiaoWorkbench.renderDashboard` → `mountYxReact(main, ...)` + `YxPageHead`；6 个统计块跳页签、待处理缺陷卡用 `YxDefectTable`、流程编排卡 |
| 云效设置页（overview） | `YxOverviewPage` / `YxAccountGrid` / `YxAccountCard` / `YxProjectCard` / `YxWorkspaceBindingCard` / `YxStatTile` / `YxButton` / `YxEmpty` / `YxPageHead` | `createYunxiaoWorkbench.renderOverview` → `mountYxReact(main, ...)` + `mountYxReact(headSlot, YxPageHead)`；`saveWorkspaceBinding`/`loadProjects` 等动作保留 |
| 本地部署 | `DeployPage` / `DeployEnvCard` / `DeploySvcTile` / `DeployRunsCard` / `DeployToolbar` / `DeployResults` / `DeployRunRow` / `DeployEmptyState` / `DeploySkeleton` / `JdButton` | `renderDeploy` 只留 `pageHead` 后 `mountPageReact`；`jd` 仍负责轮询/取数；筛选/搜索/排序只触发组件内 `setTick` 重绘（不再 `renderAll`），读取 `jd.*` 共享状态 |

任务页无任务时由 React `TasksEmptyState` 渲染空态（`mountPageReact(container, h(TasksEmptyState, { onCreate: talk }))`），不再使用命令式 `emptyState` / `btn`。
页面级 root 登记在 `pageReactRoots`：`renderAll()` 清空 `mainEl` 前统一 unmount；`dispose()` 兜底也清理。

### 壳层（页头 / 行操作菜单 / 侧栏）

| 模块 | React 组件 | 说明 |
|---|---|---|
| 项目页面页头 | `PageHead` | 项目工作台 8 个页面（项目列表 / 概览 / 任务 / 文档 / 审核 / 会话 / 动态 / 本地部署）统一走 `mountPageReact(headSlot, h(PageHead, { title, desc, actions }))`，输出与 `YxPageHead` 同构；actions 使用 `RButton` / `RowMenuButton` / `ExpandButton` / `CloseButton`（`RButton` 支持 `title`、`ariaLabel`、`disabled`） |
| 行尾折叠菜单 | `RowMenuButton` | 替代旧 `rowMenuBtn`；用于项目列表页头、会话页头、项目侧栏「项目操作」。点击时用 `event.currentTarget` 作浮层锚点 |
| 项目侧栏 | `ProjectSide` / `Brand` / `ModeButton` | 品牌行 +「项目 / 云效」模式切换、项目切换菜单、6 个页签（含计数 / 告警点）、设备与工作区、底部「项目操作」/ 大屏 / 关闭；旧 `buildSide` / `buildBrand` / `modeBtn` 已删除 |
| 云效侧栏 | `YxSide` | 复用 `Brand` / `ModeButton`；账号 / 项目切换菜单 + 8 个页签（`trText(item.label)`，不再把字符串 label 当函数调用）+ 引擎状态；旧 `buildYxSide` 已删除 |

侧栏由 `mountSideReact(h(ProjectSide))` / `mountSideReact(h(YxSide))` 挂到 `headEl`，root 同样登记在 `pageReactRoots`；
`syncYxSide()`（未读角标 / 页签 / 账号名变化）单独重挂云效侧栏时先 `pageReactRoots.delete` 再 unmount 旧 root。`renderAll` 开头会把 `sideRoot` 置空。
旧的 DOM 构建器 `rowMenuBtn` / `expandBtn` / `closeBtn` 已删除；云效遗留的页头抬升桥 `yxLiftPageHead` 与 `yxHost.pageHead` 已删除（云效页面全部用 `YxPageHead` 直接挂 `headSlot`）。

### 云效弹窗（yxModal）正文

- `yxModal` 保留既有同步 `dialog.body` / `dialog.foot` 命令式 API，同时新增 `dialog.renderBody(element)` / `dialog.renderFoot(element)`：
  在 `body` / `foot` 节点上各挂一个 React root，随弹窗 `close()`（含 × / Esc / 遮罩 / `yxCloseAll`）延后一个宏任务统一卸载。
- 已改为 React 正文 / 页脚：`yxConfirm`（`YxConfirmActions`；正文 `<p class="yx-confirm-text">`，操作栏 busy 时禁用确认按钮）、`openPipeline`（`YxPipelineDetailBody`：pipeline.get + pipeline.runs，三态、代码源、最近运行卡片、「运行流水线」/「查看运行」按钮）、`openPipelineRun`（`YxPipelineRunBody`：pipeline.run.get，三态、状态徽标 + 元信息 + 阶段与任务（日志按钮）+ 运行参数）、`openJobLog`（`YxJobLogBody`：pipeline.log，三态）。
- 第二批：`openAccountForm`（`YxAccountFormBody` 受控表单 + 共享 `model.values`；`YxAccountFormActions` 负责保存 busy 禁用、失败 toast 后恢复）、`openRepoDetail`（`YxRepoDetailBody` + `YxRepoBranches` / `YxRepoMrs`：合并请求/分支页签各自挂载时拉取，合入确认沿用 `yxConfirm`，合并 busy 用 `setBusy(dialog.body)`）、`testPolicyMatches`（`YxPolicyTestBody`：读取中 / 失败 / 结果与空态）。
- 第三批：`openRunPipeline`（`YxRunPipelineBody`：加载代码源/分支，多选分支 + 手动添加分支（datalist）、文本分支输入、warning、无代码源空态、读取失败回退手填；`YxRunPipelineActions` 负责确认运行 busy 禁用与失败 toast 后恢复，表单值镜像到共享 `model`）、`openRunDetail`（`YxRunDetailBody` 状态徽标/元信息/失败原因/步骤/结果卡（摘要、根因、方案、验证、MR）/最近 30 条日志；`YxRunDetailActions` 按 run 状态渲染打开会话、✓ 批准并修复/✍ 转人工/✕ 忽略、取消、重试、关闭）。
- 第四批：`openDefect`（`YxDefectDetailBody`：状态/负责人受控下拉（就地 `defect.status.update` / `defect.assignee.update`，失败回滚 tone 与值）、负责人下拉 `onFocus/onPointerDown` 懒加载 `defect.members` 并刷新选项、草稿/处理入口按 `defectHandleAllowed` 显隐并在点击时关闭详情后 `runHandleDefect`、元信息、警告、描述 `YxRich`（沿用 `renderRich` 白名单清洗/image 预览）、图片缩略图 `YxAttachmentThumb`（直链失败换新地址重试一次）与非图片行 `YxAttachmentRow`（预览/打开/下载）、评论列表 `YxRich`、评论发布框（Ctrl/Cmd+Enter、maxLength 10000、发布中禁用与文案、发布后 `defect.get` 整体刷新）；`openDefect` 加载/失败三态由 body 重挂切换）。
- 第五批（最后一处）：`openPolicyDrawer`（`YxPolicyDrawerBody` + 字段组件 `YxPolicyGroup` / `YxPolicyText` / `YxPolicyNumber` / `YxPolicyArea` / `YxPolicyTextarea` / `YxPolicyCheck` / `YxPolicySelect`：文本/数字/多值文本/多行指令按原语义失焦提交（trim / clamp / 按换行逗号分号切分），勾选、radio、下拉即时提交并重渲染；`model.followScope` 控制账号/项目两行的显隐；`defect.statusOptions` 与 `defect.members` 异步就绪后重绘下拉，当前值不在候选中时补「（当前项目无此状态）」/「（当前 ID）」标注项；保存前校验规则名称与触发状态、`policies.save`、成功关闭 + toast + `loadPolicies`、失败 toast，busy 沿用 `setBusy(dialog.foot)`）。至此所有 `yxModal` 调用方均使用 `renderBody` / `renderFoot`；旧的 `dialog.body/foot` 命令式 API 仅保留兼容。

### i18n

- `LOCALE_DICTS`：中英对照 1162 个 key（业务状态词、常用按钮、状态词表、辅助函数文案、云效/本地部署常见词……；第 47~48 轮批量补入 634 个中文原文→英文 key）。
- `trText(text)`：先查 `ctx.locale` 精确词典；落不到且 locale 非中文时按 `TR_TEXT_RULES`（95 条正则模板）翻译动态字符串（含分页、账号/项目计数、缺陷统计、运行摘要、更新于等）。
- 接入点：`btn` / `pageHead` / `emptyState` / `fieldEl` 的文本参数、`el()` / `yxNode()` 的 `textContent`、`toast()`。
- `L.task/doc/specCat/review/reviewType/conformance/sev/cat/exp` 改为按 locale 惰性取值的 getter（全站调用点不动）。
- 切换语言只重绘已挂载的工作台（`mountedWorkspaces`）；`localeId` 跟踪 active locale，模板规则只在非 `zh*` locale 下生效。

## 迁移状态 / 已知缺口

- **页面与弹窗**：项目工作台（项目列表/概览/任务/审核/会话/文档/动态/本地部署）与云效工作台（概览/设置/缺陷/流水线/代码/测试/制品/编排四子页/旧版画布）均为 React 渲染；云效 `yxModal` 外壳为 React `YxDialogShell`，正文均由调用方以 `renderBody` / `renderFoot` 做 React 渲染（见「云效弹窗（yxModal）正文」）。
- **`DomChunk`**：`DomChunk` 与 `PopMenuNodes` 辅助组件已删除，客户端不再用占位容器嵌旧 DOM；项目工作台页面 root 由 `pageReactRoots` 管理，云效页面 root 由工作台闭包里的 `pageReactRoots`（`mountYxReact`/`unmountYxReact`）管理，`render()`/`stop()` 前统一 unmount；React 页不走 `yxLiftPageHead`。
- **仍返回 DOM 节点的构建器**：已清理 26 个无调用方的旧命令式构建器/辅助（`emptyState`、`renderRequirement`、`pager`、`cardEl`、`activityList`、`personBadge`、`defectChip`、`yxButton`、`yxField`、`yxInput`、`fieldEl`、`inputEl`、`textareaEl`、`selectEl`、`runBadge`、`policyModeBadge`、`statTile`、`taskAttentionBadges`、`taskStatusBadge`、`applyDefectStatusTone`、`applyDefectRecordTone`、`selectedOptionText`、`icon`、`btn`、`badge`、`empty`）。客户端仅剩 `el()`（toast 无 React 时的退化路径、`mountDrawerReact` 的 host 容器）与 `yxNode()`（`renderRich` / `richSource` / 附件链等富文本底层 DOM 构造）仍在使用；项目页头/侧栏、云效侧栏、`yxModal` 正文、任务页空态均已 React 化，弹层菜单项不再嵌旧 DOM。
- **i18n（2026-12-28 收尾批次）**：为 React 显示文本与属性补 `trText`（`ConfirmModalBody`、`FormField`、`FormModalBody`、`PopMenuItem`、任务/子任务/抽屉、文档/审核/会话、Jenkins 弹窗、附件富文本标签等）；词典 1179 键（+17：助手/用户/项/共/暂无子任务/对象/发起/发起方/人/；/已认领/已重开/已更新/待审核/已过期/全选会话/同意/提交审核），动态规则 134 条（新增任务/子任务/运行分支/负责人/设备/工作区/审核对象等模板；`审核当前工作区未提交代码的改动？…` 等静态句已入双语词典）。英文 GUI 抽测：项目列表/项目侧栏/六个页签/任务空态/云效概览/确认框/规则编辑抽屉/账号表单均显示英文（业务数据如项目名、文档内容保持原文）。**仍非全量**：长尾拼接/日志类字符串与云效动态数据值（状态名、优先级值等不在词典时）仍可能显示中文。

## 约定与注意

- `mountPageReact(container, element)` 会 `createRoot(container)` 并把 root 加入 `pageReactRoots`；禁止绕过它直接往页面容器再开 root。
- 嵌套 React root 的内容（原 `display:contents` host 内）不再匹配 `.dps-dialog-body>h3` / `.dps-dialog-body>.dps-btn` 这类直接子选择器；
  已为该 host 补 `.dps-react-in-drawer>h3` / `.dps-react-in-drawer>.dps-btn` 等价样式，新增直接子选择器时要同时考虑这条。
- 本地 GUI 验证方式：临时在 `index.js` 的 `webServer` 注入里 emit `webserver/entry-url` 取本机登录 URL 写到临时文件（不打印令牌），
  用 ego-browser 打开并驱动页面；验证完成后删除临时探针、重新 `plugin_manager set_plugin` 并删除临时文件。
- 回归提醒：批量 `replaceAll` 改 `item.label` 曾误伤云效 `YX_TABS`（字符串 label 被当函数调用），已在 `YxSide` 用 `trText(item.label)` 修复（`YX_TABS` 现在以 `map` 渲染）；
  类似全局替换要检查同名调用点。

## 后续优先级建议

1. 核心迁移与清理已完成（页头/侧栏、全部 `yxModal` 正文、任务页空态、无调用旧 DOM 构建器清理、i18n 一轮补齐）；后续建议用真实数据做一次全量 GUI 冒烟验收；
2. i18n 长尾：少量拼接/日志类中文串、错误提示与云效数据值（状态名、优先级值等）未全量覆盖，可继续用静态扫描 + 英文界面巡检补齐；
3. `yxModal` 的旧 `dialog.body/foot` 命令式 API 目前仅保留兼容、无调用方，可在确认无外部依赖后移除。
