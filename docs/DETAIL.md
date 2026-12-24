# 项目工作台（dsh-project-sync）· v0.6 实现说明

## 一、核心模型

- **概览文档（isOverview）**：每个项目固定一篇，随需求增改变动，保持简短：`## 项目简介`、`## 项目规则`、`## 文档索引`（其他文档名称 + 用途 / 读者）。新建项目时自动生成模板；固定存在、不可删除。
- **其他文档**：格式与内容随项目自由决定，无固定章节、没有分类；可给人或 AI 看。工作台不提供新建文档入口：文档由 agent 在文档会话中经 `pm_update_doc(code: "new")` 创建与维护；用户自定义文档可直接放到工作区目录。文档页展示名称 / 编号 / 状态 / 版本 / 更新时间。
- **任务**：主流程单元，由 agent 与用户沟通后经 `pm_create_task` 创建（只写标题 + 说明，默认 `todo`、P2；不选优先级 / 执行 / 审核 / 拆分）；执行 / 审核都是按需动作；大任务由 agent 在会话中按需提出拆分并经 `pm_break_down_tasks` 落库（仍需人工审批）；完成由用户在工作台点「完成」确认（agent 不得置 done）。字段含 `priority`、`dependsOn`、`parentTaskId`、`splitStatus`、`splitNote`、`splitRejectNote`、`splitPending`、`handoffs`、`responses`、`sessionIds`。
- **审核**：`REV-xxx` 记录，对象为任务提交内容（未提交代码快照 `working-tree` 或指定会话记录 `sessions`）；结果保留在审核页。
- 不再有需求 / 拆分方案 / 模块 / 阶段 / 规范独立实体；旧 v4 数据保留在 JSON 但不读写、不暴露。

## 二、工作流

### 1. 概览与文档
- 工作台文档页不提供新建文档按钮与正文手写框：新文档与正文变更都由文档会话（`playbooks/doc.md` + 目标文档编号）由 agent 经 `pm_update_doc` 完成，agent 只更新目标文档，不生成方案或任务。
- 文档多选沟通：文档页（阅读态 / 编辑态 / 空文档）与概览页概览文档卡的「和 agent 沟通修改 / 撰写」先打开多选弹窗（`openDocPickerModal`）：默认勾选当前文档，支持全选 / 清空、实时已选计数（至少 1 篇才能发起）；确认后 `session.start` 同时传 `docCode`（兼容）与 `docCodes`（所选顺序去重），Host 校验项目内每篇文档存在（最多 50 篇）并在会话标题、提示词里列出全部目标文档。`playbooks/doc.md` 与 pm-doc 要求逐篇读取、逐篇写入留版并逐篇汇报，不改范围之外的文档。
- DSH 输入框 `@` 文档引用（逻辑引用）：client 注入 `inputTriggers` 注册额外的 `@` 源（`name: pm-docs`, `order: -10`, `showGroupTitle: false`, 行 `section: "项目文档"`），按会话实时 workingDirectory 调 `doc.referenceList` 定位当前绑定项目并列出文档元数据；支持按编号 / 标题 / overview 过滤、最多 30 条，结果缓存 5 秒；`onPick` 插入引用 chip（label 为 `DOC-xxx 标题`，`clipboardText` 为 `[[DOC-xxx]]`），`codec.serialize` 输出 `[[DOC-xxx]]` 作为模型看到的文本。`doc.referenceList` 只返回元数据（id / code / title / isOverview / status / version / updatedAt），不读正文；`PROMPT_SECTION_TEXT` 说明 `[[DOC-xxx]]` 是项目文档引用、用 `pm_get_doc(code)` 读取当前正文（不是工作区路径）；client 另经 `uiConversation.userText.register` + `conversation.user.text.node`（key `pm-doc-ref`）把消息里的 `[[DOC-xxx]]` 渲染为文档 chip。`@"..."` 不返回项目文档，仍只查工作区文件。该协议只依赖项目代号 + 文档编号：当前文档存本地 JSON，后续迁到数据库只需把 `docReferenceList / pm_get_doc / pm_update_doc` 等存储实现换成 SQL / DB 查询，客户端与模型引用方式不变。
- 「从工作区生成文档」入口（文档页页头与概览页概览文档卡）新建文档生成会话（`playbooks/docs-init.md`）：agent 盘点工作区 README / 目录 / 已有文档并核对源码，提议文档清单经用户确认后，写三节概览并按主题新建 / 重写多个子文档。
- `pm_update_doc` 整篇替换 / 追加自动留版；`code: "new"` 新建文档（文档没有分类）；每篇最多留 50 版，可查看历史与回滚；概览文档固定存在，删除会被拒绝。

### 2. 任务创建与按需执行
- 任务页只保留「和 agent 沟通」入口：新建任务沟通会话（`playbooks/task.md` + pm-task 技能），agent 与用户沟通后用 `pm_create_task` 落库（只写标题 + 说明，可一次多条；默认 todo、P2；不选优先级 / 执行 / 审核 / 拆分）。
- 执行 / 审核都是创建后的按需动作；简单任务（如改问题）改完即可，不需要执行会话或审核，完成后由用户点「完成」确认。拆分不是工作台按钮动作：任务沟通会话里若要做的事明显是大任务，可在会话中先提拆分建议并按 pm-split 落库待审批。
- 需要 agent 执行时点「执行」新建执行会话并预填 `playbooks/execute.md`（`execute · 项目 X · 任务 TASK-00x`），agent 按 pm-execute：读任务、交接、概览与其他相关文档 → 认领 → 实现 → 写交接 → 置 `review` 并停止，不自行审核 / 验收。执行中发现任务过大需要拆分时，在同一会话里向用户说明拆分建议，确认后调用 `pm_break_down_tasks` 落库待审批并停止执行，不另起拆分会话。
- 结果卡：`pm-execute` / `playbooks/execute.md` 只加一段短约定——无内容段省略，`状态`（完成 | 待处理 | 阻塞）、`结论` 一句话、`要点` ≤5 条；需要人工时写 `待选择`（`- 问题？选项：A. xx | B. xx`，默认单选）、`待选择（可多选）`（或问题内含「可多选」标记，解析为 `multiple:true`）或 `待提供`（`- 缺少的数据，说明用途 / 格式`，如 SQL 结果、日志）。Host 的 `parseResultContent` 解析最新 handoff 并随 `projectOpen` 返回 `task.result`（`formatted / state / summary / points / choices / requests`）；兼容中英文别名、Markdown 粗体 / 标题、全角半角冒号，解析失败或旧纯文本交接时 `formatted=false`，界面按原文折叠展示。`待选择 / 待提供` 解析出稳定键 `c1… / r1…`，只要还有未回答项就以 `needs_input` 为准。
- 任务内作答：结果卡在任务详情里渲染——置顶一条「下一步」提示，下方是结果卡（结论加粗、要点列表、待选择选项按钮、待提供文本框）；任务列表行和概览顶层任务同步显示「待你选择 / 待你提供」提醒。单选点按钮即保存；多选渲染为可切换的 ☐ / ☑ 复选项，可先勾选多项再点「提交选择 / 更新选择」。作答走 `task.respond`：绑定最新 handoff 的 `at` 与问题键，由 Host 重新解析最新结果卡校验问题存在、类型一致、选项合法（不信任客户端回传的题目文本），prompt 取原问题；多选题必须提交 `answers` 数组，去重校验后保存 `answer`（顿号连接）与 `answers` 数组；同一问题再次提交覆盖旧回答并清空该记录的 `sentAt`。结果记录超过 12000 字符拒绝（输入框同步限制 `maxlength` 并带问题标签）；写入前校验必须仍是最新 handoff（过期界面提交返回 409）。提交任一回答后只更新对应项：未提交的文本框草稿与多选勾选按「任务 + handoff.at + 问题键」暂存，刷新详情后回填，并恢复滚动位置与焦点。未答完时行内主按钮为「去处理」、顶部提示不显示发送；全部答完后顶部与行内才出现「发送给 Agent」。
- 直接发送回原会话：点「发送给 Agent」调用 `sendTaskAnswers` → `openHostSession(sessionId, null)` 打开该任务最近一次真实执行会话（不预填草稿），等会话作用域就绪后调用 Host RPC `task.answer.dispatch`。Host 校验最新 handoff、未发送回答和目标属于 `task.sessionIds`，再以来源 `{ kind: "project-task-answer", form: "notice", summary: "已提交任务 TASK-xxx 的结果卡回答" }` 调用原会话 Agent 的 `followup`（冷会话由 `sessionController.commands.prompt` 恢复），把续作说明作为**插件通知**写入同一会话并唤醒 agent，而不是伪造一条 `source.kind="user"` 的输入。因此聊天流里不会出现蓝色用户气泡/新的人工提问轮，只出现一条可折叠的「上下文注入 · project-task-answer · 已提交任务的结果卡回答」过程行，与原会话之前的思考 / 工具调用排在一起；也不覆盖用户已有草稿。当前安装的 DSH 若旧宿主尚未热更新出 `task.answer.dispatch`，客户端才退化为经 `scope.get('conversation').send` 发普通消息，保证回答不丢。续作说明让 agent 先 `pm_get_context(taskCode: "TASK-xxx")` 读该任务完整 `responses`（最新 handoff 对应的回答，含 `task / kind / prompt / answer`）再继续；不传 `taskCode` 的全局上下文只返回各任务最近 20 条、每条最多 600 字预览（附 `chars / truncated / responsesTotal / responsesTruncated`）。投递成功后 Host 在同一次 `task.answer.dispatch` 内把最新 handoff 的回答标记 `sentAt`（另有幂等的 `task.answer.sent`）；界面变「已发送给 Agent」并提供「查看原会话」。若 `taskAnswerSent` / `task.answer.sent` 在旧宿主不可用，客户端仍以 `localStorage` 按「任务 + handoff.at + 回答 at」记录发送兜底，立即改为已发送并阻止重复发送；**改答会生成新的回答 at 并清掉该项 `sentAt`，重新显示「发送给 Agent」**。发送请求失败才回退为打开原会话并预填续作说明，提示用户手动发送；没有执行会话时走新建执行会话流程。等待用户输入（`state=needs_input` 且任务未完成/取消）期间，行内菜单与详情底部均隐藏「审核」「标记待审核」「完成」及新建执行会话入口，只保留作答、发送或查看原会话，避免误点直接完成。agent 在结果卡写 `状态：完成` 或任务置 `review` 时，详情置顶提示「Agent 认为任务已完成，待你确认」，提供「完成」与「继续沟通」；任务已 `done` 仍可继续沟通，且已完成 / 已取消只回看结果，不再把旧待答项提示为待处理。新结果写入后旧回答不再出现在 `responses`，历史交接与原回答仍留存在任务记录里。
- 所有一键发起的会话都预填流程引用 chip + 上下文短提示词（不自动发送）；预填后输入框聚焦、光标位于整段文本末尾，可直接在末尾继续输入。
- 状态：`todo → doing → review → done`（可 cancelled / 重开）；认领受依赖阻塞与拆分审批约束；agent 不得自行置 done（`pm_update_task` 拒绝 done），完成由用户在工作台任务页或审核页点「完成」确认（可从未完成状态直接完成）。

### 3. 大任务拆分（会话内按需发起，少数）
- 工作台不提供独立的「拆分设计」按钮，也不新建专门的拆分会话或拆分设计提示词。任务沟通、执行或通用会话中，agent 判断需要拆分时先在当前会话里向用户说明拆分建议（子任务、说明、依赖顺序、冲突调整），用户确认后按 pm-split 调用 `pm_break_down_tasks(parentCode, items, note)` 落库。
- 落库后父任务 `splitStatus=pending`，子任务 `splitPending=true`（审批前不可认领 / 不进入 readyTasks）；父任务作为总任务等待审批。
- 人工在任务页审批：批准 → 子任务解禁、按依赖排队执行，父任务自动汇总进度与状态；打回（必填意见）→ `rejected` + `splitRejectNote`，任务详情展示打回意见与「在会话中让 agent 按意见修订后重新提交」的提示，agent 修订后再次提交会覆盖上一版待审批子任务。
- 任务依赖可用 `pm_set_dependencies` / 任务更新调整，保存时环检测。

### 4. 审核（独立新建会话）
- 任务行 / 任务详情在待审核、已完成或进行中且有交接时只提供一个「审核（新会话）」按钮：先 `review.start` 落库，再 `session.start(kind: review)` 新建独立审核会话（`playbooks/review.md` + REV + 任务号），绝不复用任务执行会话。任务详情不再单列「按执行记录审核」按钮。
- 审核是任务的并行状态维度：`requested / running` 且未超过 30 分钟时，任务包附带 `activeReview`，界面显示「审核中」且主操作改为「查看审核」，不再显示任何「审核」/「审核（新会话）」入口；审核出结论（通过 / 不通过）或过期后派生状态消失。审核通过后待验收任务的下一步是「完成」，重新审核收进 ⋯ 菜单。`task.status` 仍只由提验收 / 验收 / 打回等动作驱动，审核开始不直接改写验收状态。
- 审核会话创建后审核记录从 `requested` 进入 `running`，并把会话 id 写入 `reviewSessionIds`（旧数据从项目会话 refs 兼容推导）；审核页已有会话时只显示「打开审核会话」。`reviewStart` 对过期审核落库 `stale` 后允许重新发起；同任务同类型进行中审核幂等，`/pm review` 发现已有审核会话时不再新建。
- 审核页右上角「审核未提交代码」是固定入口：不选择任务，点击先弹出确认提示（说明检查当前工作区未提交代码的额外问题与整体流程、不关联任务 / 不改任务状态），点「确认并发起」后直接 `review.start`（`taskId: null`）→ `session.start(kind: review, taskCode: "")`，使用固定提示词 `playbooks/review-workspace.md`（`review · 项目 X · 审核 REV-xxx`）。未关联任务的审核在 `taskId` 记 `null`，不写入任何任务的 `lastReviewId` / `activeReview`、不改变任务状态，也不允许 `review.decide` 的验收通过 / 打回（只可忽略意见、关闭或重新审核当前改动）；`review.start` 不传任务时仅接受 `working-tree`（`sessions` 仍必须带任务）。同一项目同一时间只有一条进行中的无任务 `working-tree` 审核，过期落库 `stale`；重复确认返回原记录，已有审核会话时直接打开已有会话、不重复新建，缺失会话时补建。审核会话用 `pm_get_context(reviewCode)` 读取完整审核记录与变更集快照，`pm_review_start` 在 `working-tree` 下可省略 `taskCode` 发起 / 取回该固定审核。
- 支持未提交代码（Host 侧只读 git 快照：HEAD、文件、+/-、diff 哈希）与按执行会话记录（`task.sessionIds` / 指定会话）审核。任务页的「审核未提交代码 / 审核」仍按任务口径使用 `playbooks/review.md` 并关联任务；审核页顶部固定入口不关联任务。
- agent 按五维清单（范围 / 符合度 / 项目规则 / 质量 / 文档）分析并 `pm_review_report`；通过 → 任务进入 / 保持待验收；不通过 → 按策略自动回到 doing；验收通过 / 打回 / 忽略意见由人在审核页裁决。
- `/pm review` 与 `/pm review-sessions`、审核页「按会话记录审核」、会话页「按所选会话审核」都会通过 `session.start` 新建独立审核会话（`review-sessions` 仍用于按指定会话记录核对），不向当前任务会话 followup。

## 三、数据实体（schemaVersion 6）

| 实体 | 字段 |
|---|---|
| project | code、name、description、status（creating/maintaining/archived）、reviewPolicy（onSubmit: suggest/require/off、autoReopen） |
| doc / docRevisions | code（DOC-xxx）、title、isOverview（项目固定概览文档为 true，其余 false）、content、status（draft/published）、version；无分类字段 |
| task | code（TASK-xxx）、title、detail、kind、priority、status、progress、parentTaskId、level（≤3）、dependsOn[]、assigneeUserId、estHours、splitStatus/splitNote/splitRejectNote/splitPending、handoffs[]、responses[]（`{ at, handoffAt, kind: choice/input, key, prompt, answer, answers?, sentAt, userId, device }`）、sessionIds[]、reviewBlocks[]、lastReviewId |
| review | code（REV-xxx）、type、taskId、status、verdict、conformance、sessionIds[]、changeSet、findings[]、expectations[]、summary、decisions[] |
| projectSession | sessionId、title、summary、decisions、outputs、refs[]、mode、expectations[]、reviewRefs[] |
| activity | at、projectId、entity、entityId、action、summary |
| 遗留 | requirements / modules / phases / specs / proposals 保留不再读写；v5 → v6 迁移去掉文档分类并把项目概览标为 isOverview |

## 四、Agent 接口

- 13 个工具：`pm_list_projects`、`pm_get_context`（可选 `taskCode` / `reviewCode`）、`pm_create_task`、`pm_update_task`、`pm_handoff`、`pm_link_session`、`pm_session_read`、`pm_set_dependencies`、`pm_break_down_tasks`、`pm_review_start`（`working-tree` 可省略 `taskCode` 审核当前工作区）、`pm_review_report`（未关联任务只留档）、`pm_get_doc`、`pm_update_doc`。
- 6 个运行时技能：`pm-task`、`pm-doc`、`pm-execute`、`pm-split`、`pm-review-diff`、`pm-review-sessions`。
- `/pm` 命令：`context` / `doc [DOC]` / `execute [TASK]` / `review [TASK|REV]` / `review-sessions <id…>` / `handoff <TASK> <文本>`。
- Playbooks：`playbooks/task.md`、`doc.md`、`docs-init.md`、`execute.md`、`review.md`、`review-workspace.md`（审核页固定入口的固定提示词：额外问题 + 整体流程）、`review-sessions.md`、`custom.md`；无 `plan.md`、无独立拆分设计提示词（`pm-split` 为会话内按需加载的运行时技能）。

## 五、RPC（POST /api/d-project-sync/rpc）

`workspace.list/create`、`binding.save/delete`、`project.list/create/update/open/delete`、`doc.create/update/delete/revisions/rollback/referenceList`、`task.create/update/split/split.approve/split.reject/delete/handoff/respond/answer.dispatch/answer.sent`、`workspace.sessions`、`session.link/unlink/mode/start/read`、`review.start/report/decide/expire`、`locate`、`dsh.workspace.list`。

## 六、工作台 UI

左侧导航栏（项目切换、六个页签及计数 / 待处理提醒、设备与工作区、操作）+ 右侧「页头 + 内容」；窄面板自动折叠成顶部页签。
- 概览：统计条、主流程进度与下一步、概览文档预览、待审批拆分、顶层任务、最近动态。
- 任务：任务树（父子缩进）、状态 / 依赖与拆分局、状态筛选与搜索；任务创建只保留「和 agent 沟通」入口（无新建任务表单）；行内只放一个「下一步」按钮，其余操作收进 ⋯ 菜单（执行 / 审核 / 继续 / 完成 / 重开；无拆分设计入口）；结果卡待答时主按钮为「去处理」并打开详情；全部答完未发送时为「发送给 Agent」（点击即打开原执行会话并投递插件通知，聊天流显示为可折叠上下文注入行而非用户气泡）；发送后为「查看原会话」；等待用户输入期间菜单不提供「审核 / 标记待审核 / 完成」。状态列追加「待你选择 / 待你提供」徽标，侧栏任务页签与概览顶层任务也给出提醒。拆分审批抽屉、任务详情抽屉（说明 / 结果卡 / 历史交接 / 执行会话 / 审核记录 / 子任务）中：置顶「下一步」提示条（需作答 / 回答已记录待发送 / 已发送给 Agent / 阻塞 / Agent 认为已完成待确认 / 任务已完成 / 可审核），其下是最新结果卡（结论一句话加粗 + 要点列表 + 选项按钮 / 专用输入框；已回答项显示答案并可改答，分区转为中性样式，全部答完未发送时徽标「已回答」、发送后「已发送」；已完成 / 已取消时只回看结果并隐藏作答控件；旧纯文本超过 500 字折叠为「展开全文」）。等待用户输入时详情底部隐藏「审核（新会话）」「标记待审核」「完成」与新建执行会话入口。非等待状态操作区保留「审核（新会话）」，无「按执行记录审核」与「拆分设计」；待审核 / 已完成且有执行会话时提供「继续」；完成按钮对 todo / doing / review 均可用，agent 不得自行置 done。所有抽屉带 `role="dialog"` / `aria-modal`、打开时聚焦标题、Tab 焦点圈定、Esc 关闭并归还焦点；提示消息为 `aria-live`；窄面板下结果卡长文本可任意断行，粗指针设备放大选项与主要操作。
- 弹层：`.dps-dialog` 不滚动，内容放在独立的 `.dps-dialog-body` 中滚动；右上角关闭按钮定位在弹窗外壳上，滚动详情时始终可见可点。
- 审核：记录列表 + 详情（变更集、五维 findings、会话要求核对、裁决记录、验收 / 打回）；页头「审核未提交代码」固定审核当前工作区未提交代码：先确认提示，确认后直接落库并新建独立审核会话，不选任务、不关联任务；未关联任务的记录对象显示「当前工作区未提交代码（不关联任务）」，结论只留档，不显示验收 / 打回，可「重新审核当前改动」或关闭记录。
- 文档：不提供新建文档按钮，文档树与头部不显示分类；仅修改文档信息（标题 / 状态），正文由 agent 会话写入；概览文档固定存在，不显示删除；「和 agent 沟通修改 / 撰写」弹出文档多选清单（默认选中当前文档，可多选 / 全选 / 清空），一次会话可沟通多篇文档。
- DSH 会话输入框：在绑定项目的工作区会话里输入 `@`，菜单先显示「项目文档」分组（编号 + 标题 + 项目代号，可按标题 / 编号过滤），选中后插入 `DOC-xxx 标题` 引用 chip，发送为 `[[DOC-xxx]]`；消息中显示为文档引用 chip。未绑定项目或无会话目录时不显示该分组，不影响宿主原有文件 / 会话引用。
- 会话：会话纪要列表（关键决策与产出折叠），勾选后可按所选会话审核；本机工作区最近会话可关联。
- 动态：全项目变更时间线。

## 七、验证

```bash
node --check index.js && node --check client.js
node scripts/smoke.mjs
```

冒烟覆盖：建项目 + 概览模板 → 无分类其他文档（概览不可删）与 `docReferenceList` 元数据定位 → 普通任务执行 / 阻塞 → 大任务拆分待审批 / 打回 / 修订 / 批准 / 子任务排队 → 审核记录 + 新建独立审核会话 + 审核联动验收 → 未提交代码固定审核（不选任务 / 不关联任务 / 不改任务状态 / 固定 `review-workspace.md` 提示词 / 报告只留档 / 不能验收打回 / 幂等）→ 13 个工具（含 pm_create_task 与 agent 不得置 done、单篇 / 多篇文档会话、任务沟通会话、`pm_review_start` 无任务发起、`pm_get_context(reviewCode)`）→ `/pm` 命令与 6 个技能（含提示区 `[[DOC-xxx]]` 引用约定）→ 结果卡解析（完成 / 待处理 / 阻塞 / 旧纯文本回退、完成后待审核不误判）、单选 / 多选取值校验与覆盖、新 handoff 时间戳递增、过期提交拒绝、`sentAt` 发送标记与改答后可重发、`task.answer.dispatch` 校验目标会话 / 非空回答 / 过期结果卡并以插件通知投递（成功后原子标记发送、幂等）、`pm_get_context.responses` 按 `taskCode` 返回完整回答 / 全局上下文仅返回截断预览且只取最新结果对应回答 → schemaVersion 6 与 v4 数据保留但不暴露。
