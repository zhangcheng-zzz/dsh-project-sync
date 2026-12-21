# 项目工作台（dsh-project-sync）· v0.4 实现说明

跨设备项目管理工作台，以「功能模块」为流程单元，让人和 agent 共用同一份项目数据。项目元数据（总览与功能文档、需求、模块、阶段、任务、拆分方案、审核记录、会话纪要、规范、候选活动）统一保存，通过「工作区绑定」把不同设备上名称不同的 agent 工作区关联到同一个项目。

- **原型阶段数据保存在本地 JSON 文件**（默认插件目录旁的 `project-sync-data.json`），`schemaVersion: 4`，v3 数据自动迁移补齐字段；后续按同一接口切换 MySQL。
- 需求基线见 `docs/REQUIREMENTS.html`，交互原型见 `docs/PROTOTYPE.html`。

## 一、核心工作流

### 1. 两种工作模式

| 模式 | 适用 | 产出 | 加载技能 |
|---|---|---|---|
| `design` 设计 / 规划 | 项目初期、新功能迭代、根据需求文档 / 原型拆功能 | 总览文档 → 拆分方案（草稿需求 + 模块依赖 + 待确认问题）→ 确认 → 阶段 + 功能模块任务 | `pm-plan` |
| `fix` 修复 / 迭代 | 执行期 / 维护期：报错、缺陷、审核意见、小调整 | 关联到需求 / 任务的修复 → 审核 → 规范沉淀 | `pm-execute` |

- **模式建议**：`pm_get_context` 与 `project.open` 返回 `modeSuggestion: { mode, signals }`，按信号打分得出：
  - 项目 `creating` → design +1；`maintaining` → fix +1；
  - 存在 `doing / review` 任务 → fix +1；
  - 存在 `draft / rejected` 需求 → design +1；
  - 最近一条带 `mode` 的会话 → 对应模式 +1；
  - 项目设置 `defaultMode` → 对应模式 +1。
  - 平手取 `design`。
- **模式记录**：会话纪要保存 `mode`（`pm_link_session` / `sessionMode` / 工作台会话页切换）；`/pm plan` 自动记为 design，`/pm execute` 自动记为 fix；活动流留痕。

### 2. 主流程步骤条（UI 与 `pm_get_context` 同一口径）

`deriveStage()` 按 `project.status` 给出精简后的核心主流程步骤（模块依赖与阶段退为可选辅助入口，不再阻塞主流程推进）：

- **创建阶段（creating，4 步）**：① 总览文档 → ② 拆分方案 → ③ 任务执行 → ④ 审核验收；
- **维护阶段（maintaining，3 步）**：需求 / 缺陷 → 任务执行 → 审核验收；
- **已归档（archived）**：无步骤。

| 步骤 | 完成条件（`done`） | 计数 / 提醒（`alert`） |
|---|---|---|
| ① 总览文档 | `status=published`，或「## 功能清单」下 ≥1 条非占位条目，或背景占位「（项目背景说明）」已被替换 | 功能清单条目数 |
| ② 拆分方案 | 待确认需求（`draft` / `rejected`）为 0 且已定稿需求（`confirmed` / `in_progress` / `done`）> 0 | 待确认数或已定稿数；存在草稿时 `alert=true` |
| ③ 任务执行 | 存在顶层任务且所有未取消顶层任务均为 `done` | 有任务时显示 `已完成/总数`（如 `1/3`），否则 `0` |
| ④ 审核验收 | 无未关闭审核（`openReviews === 0`），且存在已关闭审核或全部顶层任务已完成 | 未关闭数或已关闭数；存在未关闭审核时 `alert=true` |

每步输出 `✓ / ● / ○` 与 `nextStep` 提示；**不锁死**：点哪步去哪步，当前步就绪且紧邻的下一步尚未完成时在页脚给出「下一步」按钮。若项目跳过可选「阶段」（未创建任何阶段），当全部顶层任务完成且无未关闭审核时同样提示可转入维护阶段。

### 3. 拆分方案确认门

- `pm_propose_plan`：一次事务写入——每条需求为 `draft`（含验收标准、所属模块、模块依赖、优先级），统一 `proposalId`（`P-n`），附待确认问题；按模块名自动建模块（含 `dependsOn`，`depsReviewed=true`）；默认把 `[[REQ-xxx]]` 回写到总览「## 功能清单」并留版。
- **确认**：`pm_update_requirement(status: confirmed)` / `requirement.confirm` / `/pm confirm REQ-001` / 工作台按钮。`rejected` 需求必须先按意见修改（写 `changeNote`）才能确认。
- **打回**：`status=rejected` 且**必填** `rejectNote`；写入 `changeLog` 并同步到关联文档；agent 按意见重新修订后回到 `draft`。
- **拆任务门**：只有已定稿需求（`confirmed / in_progress / done`）才能拆任务；`draft / rejected` 会被拒绝（409）。
- 待确认问题可标记已答复（`proposal.answer`），记录活动流。

### 4. 垂直切片与任务拆分

- 顶层任务 = 功能模块，默认 `kind=feature, layer=fullstack`；子任务按**步骤**拆（接口设计 → 库表 → 后端 → 前端 → 联调自测）。
- 顶层任务若按层拆分（`layer` ≠ `fullstack`），必须填写 `splitReason`，否则拒绝。
- 任务最多 3 级：任务 → 子任务 → 步骤；拆出子任务即视为父任务已开工（`todo → doing`），父任务 `progress / status` 由子任务按工时加权自动汇总（`autoProgress`，可手动接管）。
- 删除父任务时子任务自动上提；其他任务对它的依赖一并移除。
- 拆出顶层任务时若所属需求为 `confirmed`，需求自动进入 `in_progress`。
- **拆任务由 agent 执行**（需求文档 5.2 D6）：工作台任务页顶部「自动拆分」卡一键发起拆分会话（`session.start` `kind=breakdown` + `playbooks/breakdown.md`）——给出需求编号时为每个功能模块建一个顶层任务，给出任务编号时按步骤拆子任务；拆分方案页需求行「让 agent 拆分」、任务行 / 抽屉「拆分」是同一入口的不同位置。`breakdown` 会话同样过拆任务门（草稿 / 已打回需求 409）。
- **手动添加只作兜底**：只填标题和说明（类型 / 交付层默认 `feature` / `fullstack`，子任务继承父任务的需求 / 模块 / 阶段 / 负责人），其余属性在任务抽屉「编辑任务属性」里改，包括挂到已定稿需求。

### 5. 依赖与可开工推导

- 模块 `dependsOn`、任务 `dependsOn` 均可声明；保存时做**环形依赖检测**（递归可达判定），环被拒绝。
- **模块就绪度**（`moduleReadiness`）：
  - 依赖中存在未完成的模块 → `blocked`；
  - 无顶层任务 → `planned`；
  - 顶层任务全部完成 → `done`；
  - 有 `doing / review` → `in_progress`；
  - 否则 → `ready`。
- **任务阻塞**（`taskBlockedBy`）：`dependsOn` 中状态不是 `done / cancelled` 的任务即阻塞项；`blockedBy` 随任务返回。
- **继承**：建顶层任务时自动继承所属模块依赖（依赖模块下未完成的顶层任务成为本任务阻塞项）。
- **领取校验**：被阻塞任务 `claim` 被拒绝并返回阻塞项。
- `pm_get_context` 返回 `summary.readyTasks`（可开工，未阻塞）与 `summary.blockedTasks`。

### 6. 审核（REV 记录 + 自动联动）

**先落库，再分析；结论自动联动任务状态 / 描述 / 会话纪要 / 活动流；验收与裁决保留为人的动作。**

- **发起**：`pm_review_start` / 工作台按钮 / `/pm review` / `/pm review-sessions`。
  - `type=working-tree`：Host 侧只读 git 快照（`git rev-parse --short HEAD`、`git status --porcelain -z`、`git diff HEAD --numstat`、`git diff HEAD`），记录文件列表（含 +/-）、`diffHash`、`HEAD`、`capturedAt`；无 git 或未知路径时降级记录 `error`。
  - `type=sessions`：必须提供 `sessionIds`；未关联的会话自动创建项目会话记录（`reviewRefs` 后续回写），保证可追溯。
  - 幂等：同任务、同类型已有 `requested / running` 审核时直接返回它。
  - 任务已 `done / cancelled` 时拒绝发起。
- **报告**：`pm_review_report`
  - `verdict`: `pass` / `fail` → 落库为 `passed` / `failed`；
  - `conformance`: `yes` / `partial` / `no`；
  - `findings[]`: `{ id, severity(blocker|major|minor|info), category(scope|conformance|spec-violation|bug|security|performance|style|docs), file, line, title, detail, suggestion, state(open|ignored) }`；
  - `expectations[]`: `{ text, source{sessionId, role, index}, status(met|partial|unmet|n/a), evidence }`（按会话审核）；
  - `specSuggestions[]`: `{ category, title, content, applied }`；
  - `summary`。
- **自动联动**：
  - `passed`：任务若在 `doing` → `review`（进度 100）；提示可验收；写活动流；
  - `failed`：项目策略 `reviewPolicy.autoReopen=true`（默认）且任务非 `todo` → 自动回到 `doing`，审核意见写入任务 `reviewBlocks`；`autoReopen=false` 时仅提示；
  - 两种结论都在任务 `reviewBlocks` 追加 `{ rev, at, verdict, summary, findings(仅 blocker/major) }`；
  - 按会话审核：结论追加到相关会话纪要的 `outputs` 与 `reviewRefs`；
  - 报告提示 `hints` 指导后续动作（不要替人验收）。
- **人工裁决**：`review.decide`（不暴露给 agent 工具）
  - `accept`：仅 `passed` 审核可验收通过 → 任务 `done`（进度 100、写 `doneAt`、汇总父任务），审核 `closed`；提示阶段 / 项目可推进；
  - `reject`：**必填意见** → 任务回到 `doing`，意见写入交接记录，审核 `closed`；`verdict` 缺省补 `failed`；
  - `ignore`：某条 finding 标 `ignored`，记录裁决人；
  - `apply_spec`：把某条 `specSuggestion` 沉淀为规范（按标题匹配：已存在则追加版本，否则新建；`source=review`，原因「审核 REV-xxx 发现」），标记 `applied`；
  - `close`：关闭审核。
  - 每次裁决追加 `decisions[]`（`at / by / action / note`）并写活动流。
- **超时**：`requested / running` 超过 30 分钟在列表中推导 `stale`；`review.expire` 可显式落库。
- **审核策略**（项目设置 `reviewPolicy`）：
  - `onSubmit`: `suggest`（默认，提验收仅提示无通过审核）/ `require`（必须有通过的审核才能进入 `review` 或 `done`）/ `off`；
  - `autoReopen`: `true`（默认，不通过自动回 `doing`）/ `false`（仅提示）。

### 7. 文档同步与规范沉淀

- **需求变更记录**：`requirement.changeLog[]` 条目 `{ at, note, by, syncedAt }`；修改标题 / 说明 / 验收标准时必记；打回也写一条。
- **同步文档**：`syncRequirementToDocs` 把变更条目追加到需求 `docRefs` 指定文档（未指定则写总览文档）的「## 变更记录」节，每次追加自动留版（`docRevisions`，上限 50 版，可回滚），条目回填 `syncedAt` 与 `syncedTo`；修改需求时默认同步，可关闭；`requirement.sync-docs` 可补同步；未同步条目在 UI 显示「待同步」徽标并计入 `summary.docSyncPending`。
- **任务标记**：需求变更时，所有关联任务写入 `requirementChangedAt`，提验收前提示重新审核。
- **规范**：分类 `coding-style / api-convention / db-convention / commit / test / env / preference / lessons / other`；来源 `manual / review / retro`；修改内容**必填 `reason`**，每次修改追加 `revisions[]`（`at / content / reason / source / by`），支持查看历史与回滚（回滚也追加版本）；审核规范建议可一键沉淀。

### 8. 会话关联与有界读取

- **会话纪要（projectSessions）**：`sessionId / title / deviceName / summary / decisions / outputs / refs / mode / expectations / reviewRefs / linkedBy / linkedAt / updatedAt`。
  - `pm_link_session`：按当前会话 id 关联（回退：绑定工作区下最近会话）；必填 `summary`，可选 `decisions / outputs / mode / expectations`；自动解析 `[[REQ-001]] / [[TASK-004]] / [[DOC-001]]` 引用；同一会话重复调用即更新（保留 `linkedAt / reviewRefs`）。
  - 工作台「会话」页：列出工作区最近会话（`workspaceSessions`，按绑定工作区路径匹配 cwd，最多 30 条），手动关联并填纪要；多选会话发起「按会话记录审核」。
- **有界读取**：`pm_session_read`（`session.read`）通过 `sessionQuery.readSurface / readSession` 读取事件，返回 `user/message` 与 `assistant/message` 的文本（单条截断 4000 字符），`tool/call` 仅返回 `名称(参数前 120 字符)`；默认最多 60 条 / 40000 字符（可调 `maxMessages / maxChars`）；附已关联纪要；读取失败 / 服务不可用时返回 `available:false` 与提示。

### 9. 项目定位链

所有 agent 工具与 `/pm` 共用 `locate()`：

1. 显式 `projectCode`；
2. 当前会话 cwd（`sessionQuery` 读会话 `header.cwd`）→ 匹配 DSH 工作区注册表（`~/.dsh/storages/workspace.json`，最长前缀优先，嵌套取最深）→ 本机绑定（`deviceName + dshWorkspaceName`）→ 项目；
3. 静态配置 `localWorkspaceName` → 本设备唯一绑定 → 全库唯一绑定 → 唯一项目；
4. 当前工作区未绑定时明确提示，不猜测。

## 二、数据实体（schemaVersion 4）

| 实体 | 关键字段 |
|---|---|
| `project` | `code`（2–32 位大写字母数字）、`name`、`description`、`status`（`creating / maintaining / archived`）、`defaultMode`（`design / fix / null`）、`reviewPolicy{ onSubmit, autoReopen }`、`leadUserId`、`version` |
| `binding` | `projectId`、`deviceName`、`dshWorkspaceName`、`localPath`、`lastSyncAt`（同一设备上每个工作区只能绑定一个项目） |
| `doc` + `docRevisions` | `code`（`DOC-xxx`，总览固定 `overview`）、`title`、`category`（`overview / feature / design / api / db / deploy / other`）、`status`（`draft / published`）、`content`（Markdown）、`relatedModuleId`、`version`；每次保存留版（上限 50） |
| `requirement` | `code`（`REQ-xxx`）、`title`、`kind`（`feature / fix / chore`）、`detail`、`acceptance`（验收标准）、`priority`（`P0–P3`）、`status`（`draft / rejected / confirmed / in_progress / done / dropped`）、`source`、`moduleId`、`dependsOn[]`、`docRefs[]`、`changeLog[]`、`proposalId`、`rejectNote` |
| `module` | `name`、`parentId`（最多 3 层）、`description`、`ownerUserId`、`dependsOn[]`、`depsReviewed`、`proposalId`；派生 `readiness` |
| `phase` | `name`、`plannedEndDate`、`goal`、`status`（`planned / in_progress / done`）、`sort`；派生 `topTasks / topDone / readyToComplete` |
| `task` | `code`（`TASK-xxx`）、`title`、`kind`、`layer`（`fullstack / frontend / backend / infra / docs`）、`splitReason`、`detail`、`parentTaskId`、`level`（≤3）、`requirementId`、`moduleId`、`phaseId`、`assigneeUserId`、`dependsOn[]`、`status`（`todo / doing / review / done / cancelled`）、`progress`、`autoProgress`、`estHours`、`handoffs[]`、`reviewBlocks[]`、`lastReviewId`、`requirementChangedAt`；派生 `blockedBy[]` |
| `proposal` | `code`（`P-n`）、`at`、`questions[]`、`reqIds[]`、`createdBy`（`agent / user`） |
| `review` | `code`（`REV-xxx`）、`type`（`working-tree / sessions / commit-range`）、`taskId`、`requirementId`、`mode`、`status`（`requested / running / passed / failed / changes_requested / closed / stale`）、`verdict`（`passed / failed`）、`conformance`（`yes / partial / no`）、`sessionIds[]`、`changeSet`、`findings[]`、`expectations[]`、`summary`、`specSuggestions[]`、`decisions[]`、`startedAt`、`finishedAt`、`createdBy` |
| `projectSession` | `projectId`、`sessionId`、`title`、`deviceName`、`summary`、`decisions`、`outputs`、`refs[]`、`mode`、`expectations[]`、`reviewRefs[]` |
| `spec` | `category`、`title`、`content`、`enabled`、`scope`（`global / module`）、`revisions[]`（`at / content / reason / source / by`）、`version` |
| `activity` | 项目时间线（上限 2000 条）：`entity / entityId / action / summary / at / userId / projectId` |

## 三、Agent 工具（19 个）

| 工具 | 说明 |
|---|---|
| `pm_list_projects` | 列出本设备绑定的项目与工作区，标出当前会话所在工作区对应的项目；无绑定返回指引 |
| `pm_get_context` | 项目上下文入口：状态、模式建议与信号、步骤条、阶段进度、我的任务、可开工 / 被阻塞任务、待确认需求、未关闭审核、文档待同步、最近交接、文档 / 需求清单、启用规范、最近动态 |
| `pm_propose_plan` | 一次事务写入拆分方案：草稿需求（含验收标准、模块、模块依赖、优先级）+ 待确认问题 + 统一 `proposalId`；默认回写总览功能清单 |
| `pm_update_requirement` | 更新需求（标题 / 说明 / 验收标准 / 优先级 / 模块 / 依赖 / 状态）；修改写 `changeNote` 并可同步文档；打回填 `rejectNote`；确认 `status=confirmed` |
| `pm_create_requirements` | 批量建需求（默认草稿）；`fromOverview=true` 从总览「功能清单」生成未关联条目并回写 `[[REQ-00x]]` |
| `pm_plan_modules` | 批量规划模块（树形，可带依赖），按名称挂上级 / 依赖 |
| `pm_set_dependencies` | 设置模块或任务依赖，环检测；模块首次设置依赖即 `depsReviewed=true` |
| `pm_plan_phases` | 批量规划阶段 / 里程碑，按顺序排列 |
| `pm_break_down_tasks` | 建顶层任务（= 功能模块，须挂已定稿需求，默认 feature/fullstack，继承模块依赖）或按 `parentCode` 拆子任务 |
| `pm_update_task` | 认领（被阻塞拒绝）、改状态 / 进度 / 依赖 / 类型与交付层，可同时写交接；`require` 策略下无通过审核不能进入 `review / done`；返回父任务汇总与推进提示 |
| `pm_handoff` | 写交接记录（已完成 / 自测 / 下一步 / 注意事项） |
| `pm_review_start` | 发起审核并落库（`working-tree` 快照 git 变更集；`sessions` 按会话 id），幂等 |
| `pm_review_report` | 提交审核结论（verdict / conformance / findings / expectations / summary / specSuggestions），自动联动 |
| `pm_session_read` | 有界读取 DSH 会话消息与已关联纪要（按会话审核的要求来源） |
| `pm_link_session` | 关联当前会话到项目并保存结构化纪要（summary 必填；decisions / outputs / mode / expectations；`[[REF]]` 解析） |
| `pm_get_doc` / `pm_update_doc` | 读文档树 / 正文；更新（整篇或 `append`）自动留版 |
| `pm_get_specs` / `pm_update_spec` | 读规范（可按分类，默认仅启用）；按标题新增或更新，修改必填 `reason`，`source` 可标 `review / retro` |

**裁决类操作（验收通过 / 打回 / 忽略意见 / 采纳规范建议）只通过工作台 RPC 提供，不暴露给 agent。**

## 四、触发层

### 1. 运行时技能（`ctx.skills.register`，模型按描述自动加载）

| 技能 | 触发 | 要点 |
|---|---|---|
| `pm-plan` | 「根据需求文档 / 原型拆功能」「规划模块 / 阶段」「开始新项目或新功能」；`suggestedMode=design` | 读材料 → 起草总览 → `pm_propose_plan` → 呈现待确认清单 → 按打回意见修订 → 确认后排阶段、每个功能模块建一个顶层任务 → `pm_link_session(mode: design)` |
| `pm-execute` | 「开始做 TASK-xxx」「继续上次」「修一下报错」「处理审核意见」；`suggestedMode=fix` | `pm_get_context` → 读验收标准 / 文档 / 启用规范 → 认领 → 实现 → 写交接 → 提验收前 `pm_review_start(working-tree)` 自审 → `pm_link_session(mode: fix)` |
| `pm-review-diff` | 「审核当前改动 / 未提交代码」「看看有没有多余改动」「提验收前自审」 | 先 `pm_review_start` 落库 → 读描述与规范 → `git status / git diff HEAD` 核对快照 → 五维清单 → `pm_review_report` → 按 hints 处理联动，不替人验收 |
| `pm-review-sessions` | 指定若干会话「按这些对话检查改动是否符合」 | 先 `pm_review_start(sessions)` → `pm_session_read` 逐个读取 → 抽取要求清单（标注来源）→ 逐条判定并附证据 + 五维清单 → `pm_review_report` |

### 2. `/pm` 斜杠命令（`ctx.commands.register`）

先确定性落库，再把启动提示 `followup` 交给 agent：

`/pm context` · `/pm plan [材料]` · `/pm confirm <REQ…>` · `/pm reject <REQ> <意见>` · `/pm execute [TASK]` · `/pm review [TASK|REV]` · `/pm review-sessions <会话id…>` · `/pm handoff <TASK> <文本>` · `/pm spec [内容]` · `/pm help`

### 3. 系统提示区（`ctx.systemPrompt.section`，≤10 行）

只告知「有这套流程」：开始工作前先 `pm_get_context`；可用 4 个技能；模式判定规则（新增 / 设计 / 拆分 / 原型 → design，报错 / 修复 / 审核意见 → fix，无法判断问一次并用 `pm_link_session(mode)` 记录）；硬性规则（功能模块 = 一个顶层任务；draft / rejected 不得拆任务；审核先落库再分析；不得自行验收；规范修改必须写 reason）。

## 五、RPC 接口（`POST /api/d-project-sync/rpc`，供工作台 UI 调用）

| 分组 | 方法 |
|---|---|
| 工作区 / 绑定 | `workspace.list` · `workspace.create` · `binding.save` · `binding.delete` · `dsh.workspace.list` |
| 项目 | `project.list` · `project.create` · `project.update` · `project.open` · `project.delete` · `locate` |
| 文档 | `doc.create` · `doc.update` · `doc.delete` · `doc.revisions` · `doc.rollback` · `overview.checklist` |
| 需求 / 方案 | `requirement.create` · `requirement.update` · `requirement.delete` · `requirement.confirm` · `requirement.reject` · `requirement.sync-docs` · `propose.plan` · `proposal.answer` |
| 模块 / 阶段 / 任务 | `module.create` · `module.update` · `module.delete` · `phase.create` · `phase.update` · `phase.delete` · `task.create` · `task.update` · `task.split` · `task.delete` · `task.handoff` |
| 规范 | `spec.create` · `spec.update` · `spec.delete` · `spec.revisions` · `spec.rollback` |
| 会话 | `workspace.sessions` · `session.start` · `session.link` · `session.unlink` · `session.mode` · `session.read` |
| 审核 | `review.start` · `review.report` · `review.decide` · `review.expire` |

其中 `review.decide`（`accept / reject / ignore / apply_spec / close`）仅 UI 可通过 RPC 使用，agent 工具不暴露。

## 六、工作台 UI（client.js）

原生 DOM、无构建步骤、宿主 React 挂载；`GET` 侧边栏「项目工作台」。顶栏在项目列表页突出「+ 新建项目」主按钮且隐藏冗余项目切换下拉；进入项目后显示紧凑返回按钮、多项目切换下拉，并将「新建项目」降级为次按钮，避免抢占页面主色焦点。项目内步骤条固定两行：第一行为 **概览 ｜ 主流程 4 步（总览文档 → 拆分方案 → 任务执行 → 审核验收）**，第二行左为「下一步」引导条 + `去处理 →`，右为按需辅助导航（**模块依赖 · 阶段 ｜ 会话 · 规范 · 动态**）。

**按钮引导与视觉语义（五层）**：

- **主推进按钮**（`.dps-btn.primary`，靛蓝渐变 + 可选尾随 `→` 箭头）：推进当前状态（`认领` / `提验收` / `确认定稿` / `编辑并修订` / `去处理`），每张卡片与每行最多 1 个；
- **AI 协作按钮**（`.dps-btn.ai`，淡品牌底 + 品牌色描边 + `sparkles` 图标）：一切会新建 DSH 会话并预填提示词的动作（`发起规划会话` / `拆成任务` / `拆子任务` / `执行会话` / `发起审核会话` / `新建会话`）；
- **正向终态按钮**（`.dps-btn.accept`，翡翠绿渐变 + `check` 图标）：确认与验收动作（`验收通过` / `批量确认草稿` / `标记阶段完成` / `采纳为规范`）；
- **次要辅助按钮**（`.dps-btn`，白底 + 细内描边）：`编辑` / `依赖` / `审核` / `历史版本` / `手动添加` 等；
- **低频与危险操作收纳**（`.dps-pop-menu` + `.dps-row-more`）：行内低频与危险操作（变更 / 打回 / 交接 / 取消 / 删除 / 启停 / 移除）统一收进挂在 `.dps-root` 下的全局浮动 `⋯` 菜单（按按钮位置动态定位，避免被 `.dps-table { overflow: hidden }` 裁切）。

**空态与联动引导**：项目列表空态居中提供「+ 新建第一个项目」直达主按钮；拆分方案空态提供「发起规划会话」AI 按钮；审核列表整行可点击选中并按状态直接给「发起审核会话」或「去验收」；会话页多选复选框实时联动「按所选会话审核 (N)」按钮的启用态与计数。

布局约定：卡片标题行为「标题 + 说明靠左，动作靠右」（说明占满剩余宽度，不悬在行中间，窄容器时动作整体换行仍靠右）；面板较窄时顶栏动作区换到第二行（不把整页撑出容器）；表格里的状态 / 人名 / 时间等短文本加 `dps-nowrap`，不逐字折行。

视觉约定：页面底纹为品牌色光晕 + 细点阵（画在 `.dps-shell` 上，不随内容滚动）；卡片白底细描边、标题前带渐变短杠；状态徽标带同色圆点；空态为虚线方块 + 图标；动态为时间线。文档卡：分类图标 + 标题头部（右上角同心弧装饰）、二级标题列成大纲 chips（点击跳转并高亮）、底部动作条左右分区（左为流程/AI 动作，右为文档编辑管理）；正文里整段全角括号的占位说明弱化显示（仅文档阅读视图）。图标统一用 `icon()`（`ICONS` 内的线性 SVG，颜色跟随文字），按钮用 `btn(text, className, handler, iconName, trailIconName)` 加前置或尾随图标。系统开启「减弱动态效果」时关闭当前步脉冲与章节高亮动画。

- 概览：统计卡片、模式建议（含信号）、当前阶段、最近动态；
- 拆分方案：待确认方案（待确认问题、确认定稿 / 批量确认 / 打回 / 编辑 / 删除）+ 已定稿需求（让 agent 拆分 / 变更 / 打回 / 删除，文档待同步徽标）；
- 模块与依赖：依赖图（拓扑分层着色）、模块表（就绪状态、依赖 chips、可开工 / 被阻塞）、编辑依赖（环检测）、新建子模块；
- 阶段：里程碑卡片、完成度统计、标记完成、下一步提示；
- 任务执行：顶部「自动拆分」卡（只在有事可做时出现：没有需求 → 发起规划会话；草稿待确认 → 去确认；已定稿未拆 → 勾选需求后「让 agent 拆分」）、任务树、状态筛选 / 搜索（没有任务时不显示筛选栏；空态区分「还没有任务」与「没有符合条件的任务 → 清除筛选」）、行内主按钮（下一步）、审核入口、拆分（= 让 agent 按步骤拆子任务）、交接；「手动添加」只填标题和说明；任务抽屉含验收标准 / 阻塞项 / 审核意见 / 交接时间线 / 审核历史 / 子任务 / 依赖与属性编辑（含需求）；
- 审核：审核记录表、发起（未提交代码 / 按会话记录审核）、详情（变更集快照、五维 findings 可忽略、会话要求对照、规范建议一键采纳、验收通过 / 打回、裁决历史）；
- 会话：关联会话列表（模式徽标切换、纪要、要求清单、多选 → 按所选会话审核）；下方「本机工作区最近会话」卡片逐条「关联纪要」（工作区会话关联的唯一入口）；**发起会话（通用）**（`session.start`：`kind=plan/execute/review/review-sessions/breakdown/custom` 决定模式（design/fix）与插件内流程文件 `playbooks/<kind>.md`；提示词为 `按 <文件引用> 的流程执行（kind · 项目 CODE · 任务/审核号）`+ 可选补充。插件目录在工作区内时用工作区相对 `@` 引用（如 `@dsh-project-sync/playbooks/plan.md`），否则用绝对路径。后端在绑定工作区经宿主网关 `session.create` 新建会话（优先 `workspaceId` attach 到工作区、失败回退 `cwd`）→ 自动登记会话纪要 → 客户端经 `ctx.inject(["sessions","uiWorkspace"])` 等新会话出现在清单后 `uiWorkspace.openSession` 跳到会话页，并用 `ctx.inject(["conversation"])` 的 `conversation.input.for(scope)`：`setDraft` 写入短提示词后 `insertReference` 把文件引用替换为内置 `@` 文件 chip（显示 `plan.md`，模型收到 `@` 相对路径；无 chip 通道时保留纯文本短提示词），由用户确认发送；宿主无网关时降级为手动步骤 + 复制提示词）；
- 规范：按分类分组、新增 / 编辑（必填原因）/ 启停 / 删除 / 版本历史与回滚；
- 项目设置：默认模式、提验收审核要求、审核不通过是否自动回到进行中（入口：⋯ 菜单或概览页的「项目设置」按钮，同一张表单）。

## 七、配置与存储

| 字段 | 说明 |
|---|---|
| `deviceName` | 设备名称（默认「本机」），绑定与交接记录会带上它 |
| `localWorkspaceName` | 可选。静态兜底；agent 工具优先按当前会话所在 DSH 工作区自动定位，通常无需配置 |
| `file` | 可选，数据文件路径；默认插件目录旁 `project-sync-data.json` |

- 可选服务挂载：`sessionQuery`（会话枚举、cwd 定位、按会话审核）、`skills`、`commands + agents`、`systemPrompt`、`webServer`；缺失时各自静默降级，不影响其余功能。
- 单用户免登录（内置 `admin`）；`users` 结构为多账号预留；实体带 `version` 字段（乐观锁预留）。

## 八、验证

```bash
node --check index.js && node --check client.js
node scripts/smoke.mjs
```

`scripts/smoke.mjs` 使用临时数据文件覆盖：

1. 建项目 + 绑定工作区；2. 总览「功能清单」→ 需求生成与回写；3. 拆分方案（草稿需求 + 模块依赖 + 待确认问题）；4. 确认 / 打回 / 修订 / 文档同步留版；5. 模块依赖与环检测、就绪推导；6. 阶段 + 从定稿需求拆功能模块任务（继承模块依赖、阻塞不可领取、按层拆分需原因）；7. 审核 A（未提交代码）：落库 → 报告 → 不通过自动回 `doing` → 规范沉淀 → 再审通过 → 验收；8. 审核 B（按会话记录）：自动关联会话 → 要求逐条核对写回纪要；9. 模式记录；10. cwd → 工作区注册表 → 绑定 → 项目定位；11. 19 个 agent 工具主路径与错误路径；12. `/pm` 斜杠命令；13. 动态、存储格式、超时审核；14. v3 → v4 迁移幂等。

## 九、当前范围与后续

- 单用户免登录；数据在本地 JSON（多设备共享需各设备拷贝同一文件或等 MySQL 版）；
- `commit-range` 审核类型仅预留；
- 任务看板 / 甘特图、整卷导出、MySQL / HTTP API 存储切换、多账号权限、阶段复盘流程为后续版本；
- 交互原型 `docs/PROTOTYPE.html` 可用于在浏览器中体验完整工作台与 Agent 会话模拟（数据存 localStorage，不影响插件真实数据）。
