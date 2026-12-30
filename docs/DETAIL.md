# 项目工作台（dsh-project-sync）· v0.8 实现说明

## 一、核心模型

- **概览文档（isOverview）**：每个项目固定一篇，随需求增改变动，保持简短：`## 项目简介`、`## 项目规则`、`## 文档索引`（其他文档名称 + 用途 / 读者）。新建项目时自动生成模板；固定存在、不可删除。
- **其他文档**：格式与内容随项目自由决定，无固定章节、没有分类；可给人或 AI 看。工作台不提供新建文档入口：文档由 agent 在文档会话中经 `pm_update_doc(code: "new")` 创建与维护；用户自定义文档可直接放到工作区目录。文档页展示名称 / 编号 / 状态 / 版本 / 更新时间。删除为软删除：移入垃圾箱并记录 `deletedAt`（连同子文档一并移入），active `docs` 列表 / `@` 引用 / `pm_get_doc` / 文档会话都不含垃圾箱文档；垃圾箱中只读预览，可恢复（保留版本历史）或彻底删除（文档与历史版本一并清除，概览不可删除 / 彻底删除）。
- **文档双文本**：业务规则型主题文档用两个正文——`content` 是业务正文（默认阅读：业务对象、角色、公式与数字算例、边界、业务待确认），可选的 `implContent` 是实现链路附卷（AI / 开发按需读取：入口、调用链、接口 / 类 / 表、事务 / 锁 / 异步 / 定时任务、源码索引、实现风险）。没有 `implContent` 即单文本（规范 / SOP / 部署 / 排查 / 仓库地图等不强制拆附卷）。两段同编号、同版本、一起留版与回滚；不新增分类字段，双文本由 `implContent` 是否为空自然推导。
- **主任务**：顶层任务（`parentTaskId == null`），由 agent 与用户沟通后经 `pm_create_task` 创建（只写标题 + 说明，默认 `todo`、P2；不选优先级 / 执行 / 审核 / 子任务）；完成由用户在工作台点「完成」确认（agent 不得置 done）。无子任务的主任务是普通叶子任务，按需执行 / 审核 / 完成。
- **子任务**：主任务下的直接子任务（`parentTaskId = 主任务 id`，`level = 2`，只支持「主任务 → 子任务」两级）。由 agent 经 `pm_create_subtasks` 一次创建，直接生效，不再有拆分审批 / 待审批 / 打回字段。子任务不单独显示在任务列表；任务列表统一同款行，含子任务的行内带一枚 `含子任务 N` 标识，点击标识展开进度看板 + 子任务列表，并沿用主任务同款状态、结果卡、行内主操作、⋯ 菜单与详情抽屉。子任务进度和状态变化会实时汇总回主任务。
- **任务字段**：`priority`、`dependsOn`、`parentTaskId`、`level`（1/2）、`handoffs`、`responses`、`sessionIds`、`reviewBlocks`、`lastReviewId` 等；不再写入 `splitStatus / splitNote / splitRejectNote / splitPending / splitUpdatedAt / splitReason / autoProgress`。
- **审核**：`REV-xxx` 记录，对象为任务提交内容（未提交代码快照 `working-tree` 或指定会话记录 `sessions`）；结果保留在审核页。
- **会话记录与动作**：会话动作 = 类型（执行任务 / 审核任务 / 审核当前改动 / 按会话审核 / 文档撰写 / 初始化文档 / 任务沟通 / 通用）+ 目标（任务号、审核号、文档编号、审核依据会话 id）+ 启动模式（`auto` 直接执行 / `wait` 等用户输入），由工作台入口自动带好，或由会话输入框动作元素手动选择；项目由当前工作区反查绑定得到，不写进动作。动作类型另有「非指定」：未指定动作的会话就是普通会话，直接创建的会话默认非指定且不登记项目会话记录；输入框动作 pill 对普通会话显示「非指定」，打开选择器默认选中它。待开始动作可改为非指定：清除动作配置、注入流程与自动生成的目标关联（任务关联会话、审核关联会话、自动标题 / 摘要引用），保留普通会话记录；已开始动作（`state: active`）仍锁定不可改。动作配置与流程文件由插件按会话直接注入系统提示，不写进用户消息；输入框只显示动作 pill。**输入框动作面板只提供一种提交方式：配置动作（`wait`），等用户自己输入并点击发送；不提供「直接开始」，`auto` 只在工作台入口使用。** 空白无动作会话写入当前会话；已有消息或动作已锁定的会话新建同工作区空白会话承接。`auto` 在创建后由插件完成首次状态迁移（审核建 REV 置审核中、执行认领任务置进行中），再以用户来源向会话发送一条「类型 + 编号」的首条消息（如「执行任务 TASK-012」「审核 REV-001」）触发 AI，同时让 DSH 据此生成会话标题（避免「未命名」）；发送失败时回退为插件来源通知。`wait` 由 `agent/pre-step` 在首条真实用户消息到达模型前原子完成首次迁移。动作一旦开始（`state: active`）即锁定，后续消息不再重复改状态；修改动作需新建会话。`pm_link_session` 只补充已登记会话的纪要，未登记的会话返回 `skipped` 且不新建记录。
- 不再有需求 / 拆分方案 / 模块 / 阶段 / 规范独立实体；旧 v4 数据保留在 JSON 但不读写、不暴露。

## 二、子任务汇总口径

- **平均推进**：主任务 `progress = round(各有效子任务推进度之和 / 子任务数)`；`done` 子任务按 100 计，其余按 `progress`（0–100）。采用简单平均，不再按 `estHours` 加权。
- **状态汇总**（有效子任务不含 `cancelled`）：
  - 全部 `done` → 主任务 `done`，写入 `doneAt`；
  - 全部 `todo` → 主任务 `todo`；
  - 全部 `review` → 主任务 `review`；
  - 其余混合（含 `doing` / 部分完成等）→ 主任务 `doing`，清空 `doneAt`。
- **重开回退**：已 `done` 的子任务重开为 `todo` 时 `progress = 0`，主任务从 `done` 回退为 `doing`，平均推进同步下降；全部重新完成后再自动回到 `done`。
- **主任务保护**：含有效子任务的主任务不能直接认领、不能手改 `progress` 或 `status`（`task.update` 返回 409，提示操作子任务）；`pm_update_task` 同样受限。主任务的 `subtaskSummary` 随 bundle 返回（`total / counts / progress / status / done` 等），`childCount` 为有效子任务数。
- **子任务同样操作**：子任务可认领、更新进度 / 说明 / 优先级、设置依赖、写结果卡 / 交接、响应作答、审核、完成、重开、删除；`readyTasks` 只包含无有效子任务的叶子任务（主任务无子任务时为普通任务，子任务为叶子）。
- **创建约束**：`pm_create_subtasks(parentCode, items, note?)` 只能挂在主任务下；同一主任务已有有效子任务时拒绝重复创建（409，提示直接操作已有子任务）；子任务下不能继续创建子任务；items 间依赖按标题解析并做环检测。子任务创建后无需审批直接生效；主任务在创建后汇总为 todo / doing。
- **删除**：删除子任务后重算主任务汇总；删除主任务时连同其子任务级联删除，并清理其他任务对它们的依赖。

## 三、工作流

### 1. 概览与文档
- 工作台文档页不提供新建文档按钮与正文手写框：新文档与正文变更都由文档会话（`playbooks/doc.md` + 目标文档编号）由 agent 经 `pm_update_doc` 完成，agent 只更新目标文档，不生成方案或任务。
- 文档多选沟通：文档页（阅读态 / 编辑态 / 空文档）与概览页概览文档卡的「修改 / 撰写」先打开多选弹窗（`openDocPickerModal`）：默认勾选当前文档，支持全选 / 清空、实时已选计数（至少 1 篇才能发起）；确认后 `session.start` 同时传 `docCode`（兼容）与 `docCodes`（所选顺序去重），Host 校验项目内每篇文档存在（最多 50 篇）并在会话标题、提示词里列出全部目标文档。`playbooks/doc.md` 与 pm-doc 要求逐篇读取、逐篇写入留版并逐篇汇报，不改范围之外的文档。
- DSH 输入框 `@` 文档引用（逻辑引用）：client 注入 `inputTriggers` 注册额外的 `@` 源（`name: pm-docs`, `order: -10`, `showGroupTitle: false`, 行 `section: "项目文档"`），按会话实时 workingDirectory 调 `doc.referenceList` 定位当前绑定项目并列出文档元数据；支持按编号 / 标题 / overview 过滤、最多 30 条，结果缓存 5 秒；`onPick` 插入引用 chip（label 为 `DOC-xxx 标题`，`clipboardText` 为 `[[DOC-xxx]]`），`codec.serialize` 输出 `[[DOC-xxx]]` 作为模型看到的文本。`doc.referenceList` 只返回元数据，不读正文；`PROMPT_SECTION_TEXT` 说明 `[[DOC-xxx]]` 是项目文档引用、用 `pm_get_doc(code)` 读取当前正文（不是工作区路径）；client 另经 `uiConversation.userText.register` + `conversation.user.text.node`（key `pm-doc-ref`）把消息里的 `[[DOC-xxx]]` 渲染为文档 chip。`@"..."` 仍只查工作区文件。
- 「生成」入口（文档页页头与概览页概览文档卡）新建文档生成会话（`playbooks/docs-init.md`）：agent 盘点工作区 README / 目录 / 已有文档并核对源码，提议文档清单经用户确认后，写三节概览并按主题新建 / 重写多个子文档。
- `pm_update_doc` 整篇替换 / 追加自动留版；`code: "new"` 新建文档（文档没有分类）；每篇最多留 50 版，可查看历史与回滚；概览文档固定存在，删除会被拒绝。删除文档先经 `doc.delete` 移入垃圾箱（`deletedAt`，不删正文 / 历史）；`doc.restore` 恢复（子文档连同父链 / 同批子文档一起恢复），`doc.purge` 彻底删除垃圾箱文档并清除其历史版本；垃圾箱文档不可读写 / 回滚 / 发起文档会话，项目 bundle 以 `trashDocs` 单独返回。
- **双文本读写与展示**：`pm_get_doc(code)` 默认只返回业务正文 `content` 与 `hasImpl`，传 `withImpl: true` 才返回实现链路附卷 `implContent`（`withContent: false` 可只取附卷）；文档清单 / `@` 文档引用元数据带 `hasImpl`。`pm_update_doc` 的 `content` / `append` 改业务正文，`implContent` / `implAppend` 改实现链路附卷（不传不改；`implContent: ""` 清空附卷，回到单文本），可同时改 title / status；两个正文一起留版，回滚同时恢复两者。文档页顶部有「业务规则 | 实现链路」页签（仅在 `implContent` 非空时出现，默认业务规则，切换文档时回到业务规则）；编辑态预览两段、历史版本同时展示与恢复两段；文档树对有附卷的文档加 title 提示。
- **文档标题搜索**：文档树「文档（N）」标题下固定一个搜索框（`input[type=search][aria-label="搜索文档标题"]`，占位「搜索文档标题」），按文档标题做忽略大小写的包含匹配（首尾空白忽略，不搜编号 / 正文）；输入时只重绘文档树列表并保留搜索框焦点，标题同步显示「· 匹配 K」，无结果显示「没有匹配的文档」，Esc 清空恢复全部；搜索只影响左侧文档树，不改变右侧当前阅读的文档；切换项目时清空关键词。

### 2. 任务创建与按需执行
- 任务页只保留「新建」入口：新建任务沟通会话（`playbooks/task.md` + pm-task 技能），agent 与用户沟通后用 `pm_create_task` 落库（只写标题 + 说明，可一次多条；默认 todo、P2；不选优先级 / 执行 / 审核 / 子任务流程）。
- 执行 / 审核都是创建后的按需动作；简单任务（如改问题）改完即可，不需要执行会话或审核，完成后由用户点「完成」确认。任务沟通会话里若发现是大任务，可在会话中先提子任务建议并按 pm-subtask 经用户确认后调用 `pm_create_subtasks`。
- 需要 agent 执行时点「执行」新建执行会话并预填流程文件引用 `playbooks/execute.md` 与 `（execute · X · TASK-00x）：`，agent 按 pm-execute：读任务、交接、概览与其他相关文档 → 认领 → 实现 → 写交接 → 置 `review` 并停止，不自行审核 / 验收。执行中发现任务过大需要拆成子任务时，在同一会话里向用户说明子任务清单与依赖建议，确认后调用 `pm_create_subtasks` 落库并停止执行，不另起会话。
- 结果卡：`pm-execute` / `playbooks/execute.md` 只加一段短约定——无内容段省略，`状态`（完成 | 待处理 | 阻塞）、`结论` 一句话、`要点` ≤5 条；需要人工时写 `待选择`（`- 问题？选项：A. xx | B. xx`，默认单选）、`待选择（可多选）` 或 `待提供`（`- 缺少的数据，说明用途 / 格式`，如 SQL 结果、日志）。Host 的 `parseResultContent` 解析最新 handoff 并随 `projectOpen` 返回 `task.result`（`formatted / state / summary / points / choices / requests`）；兼容中英文别名、Markdown 粗体 / 标题、全角半角冒号，解析失败或旧纯文本交接时 `formatted=false`，界面按原文折叠展示。`待选择 / 待提供` 解析出稳定键 `c1… / r1…`，只要还有未回答项就以 `needs_input` 为准。
- 任务内作答：结果卡在任务详情里渲染——置顶一条「下一步」提示，下方是结果卡（结论加粗、要点列表、待选择选项按钮、待提供文本框）；任务列表行和概览主任务列表同步显示「待你选择 / 待你提供」提醒。单选点按钮即保存；多选渲染为可切换的 ☐ / ☑ 复选项，可先勾选多项再点「提交 / 更新」。作答走 `task.respond`：绑定最新 handoff 的 `at` 与问题键，由 Host 重新解析最新结果卡校验问题存在、类型一致、选项合法（不信任客户端回传的题目文本），prompt 取原问题；多选题必须提交 `answers` 数组，去重校验后保存 `answer`（顿号连接）与 `answers` 数组；同一问题再次提交覆盖旧回答并清空该记录的 `sentAt`。结果记录超过 12000 字符拒绝（输入框同步限制 `maxlength` 并带问题标签）；写入前校验必须仍是最新 handoff（过期界面提交返回 409）。提交任一回答后只更新对应项：未提交的文本框草稿与多选勾选按「任务 + handoff.at + 问题键」暂存，刷新详情后回填，并恢复滚动位置与焦点。未答完时行内主按钮为「处理」、顶部提示不显示发送；全部答完后顶部与行内才出现「发送」。
- 直接发送回原会话：点「发送」调用 `sendTaskAnswers` → `openHostSession(sessionId, null)` 打开该任务最近一次真实执行会话（不预填草稿），等会话作用域就绪后调用 Host RPC `task.answer.dispatch`。Host 校验最新 handoff、未发送回答和目标属于 `task.sessionIds`，再以来源 `{ kind: "project-task-answer", form: "notice", summary: "已提交任务 TASK-xxx 的结果卡回答" }` 调用原会话 Agent 的 `followup`（冷会话由 `sessionController.commands.prompt` 恢复），把续作说明作为**插件通知**写入同一会话并唤醒 agent，而不是伪造一条 `source.kind="user"` 的输入。因此聊天流里不会出现蓝色用户气泡 / 新的人工提问轮，只出现一条可折叠的「上下文注入 · project-task-answer · 已提交任务的结果卡回答」过程行，与原会话之前的思考 / 工具调用排在一起；也不覆盖用户已有草稿。当前安装的 DSH 若旧宿主尚未热更新出 `task.answer.dispatch`，客户端才退化为经 `scope.get('conversation').send` 发普通消息，保证回答不丢。续作说明让 agent 先 `pm_get_context(taskCode: "TASK-xxx")` 读该任务完整 `responses`（最新 handoff 对应的回答，含 `task / kind / prompt / answer`）再继续；不传 `taskCode` 的全局上下文只返回各任务最近 20 条、每条最多 600 字预览（附 `chars / truncated / responsesTotal / responsesTruncated`）。投递成功后 Host 在同一次 `task.answer.dispatch` 内把最新 handoff 的回答标记 `sentAt`（另有幂等的 `task.answer.sent`）；界面变「已发送」并提供「查看」。若 `taskAnswerSent` / `task.answer.sent` 在旧宿主不可用，客户端仍以 `localStorage` 按「任务 + handoff.at + 回答 at」记录发送兜底，立即改为已发送并阻止重复发送；**改答会生成新的回答 at 并清掉该项 `sentAt`，重新显示「发送」**。发送请求失败才回退为打开原会话并预填续作说明，提示用户手动发送；没有执行会话时走新建执行会话流程。等待用户输入（`state=needs_input` 且任务未完成/取消）期间，行内菜单与详情底部均隐藏「审核」「标记待审核」「完成」及新建执行会话入口，只保留作答、发送或查看原会话，避免误点直接完成。agent 在结果卡写 `状态：完成` 或任务置 `review` 时，详情置顶提示「Agent 认为任务已完成，待你确认」，提供「完成」与「继续」；任务已 `done` 仍可继续沟通，且已完成 / 已取消只回看结果，不再把旧待答项提示为待处理。新结果写入后旧回答不再出现在 `responses`，历史交接与原回答仍留存在任务记录里。普通进行中 / 待开始子任务也在详情顶部显示下一步提示（继续 / 执行）。
- 工作台入口的动作入口统一为分裂按钮：左边主按钮执行默认启动模式，右边下拉切换另一种（`auto` 直接执行 / `wait` 等用户输入）。默认：执行任务、审核、审核当前改动、按会话审核、初始化文档为 `auto`；任务沟通（新建任务）、文档撰写 / 修改、通用会话、继续为 `wait`。**会话输入框动作面板不提供启动模式选择**：只有动作配置 + 一个确认按钮（「确定」写入当前空白会话；已有消息或动作已锁定时「新建会话后输入」），固定 `wait`，等用户输入并点击发送后启动。输入框不再预填「流程文件引用 +（流程 id · 项目代号 · 裸编号）：」那段文字；动作配置由系统提示按会话注入，聊天正文只保留用户自己的话。`auto` 启动的首条消息以用户气泡显示，正文只有动作类型和目标编号（如「执行任务 TASK-012」「审核 REV-001」），DSH 以它生成会话标题；发送失败或继续执行时回退的插件来源通知仍显示为折叠的上下文注入行，不是用户气泡。`wait` 模式下可选的续作提示（如任务回答续作）仍可填入草稿，但不携带动作配置。
- 状态：`todo → doing → review → done`（可 cancelled / 重开）；认领受依赖阻塞约束（含子任务的主任务不能认领；子任务无审批门）；agent 不得自行置 done（`pm_update_task` 拒绝 done），完成由用户在工作台任务页或审核页点「完成」确认（可从未完成状态直接完成）。

### 3. 主任务与子任务（子任务模式）
- **统一任务行，只多一枚标识**：`team` 任务页 `renderTasksV5` 只渲染 `!parentTaskId` 的主任务；子任务不再缩进成树。普通任务与含子任务的任务使用完全相同的四列（编号 / 主任务 / 状态 / 操作）与同款白底描边行样式，不再有高亮紫底、专用第五列或展开默认态。任务页顶部有「子任务总览」条（全部子任务的平均推进环形图、已完成数、状态分布条与图例、已完成 / 进行中 / 待开始计数）。无子任务的主任务保留完整的行内主操作 + ⋯ 菜单。
- **行内「含子任务」标识**：含有效子任务的主任务行，在标题与优先级标签后显示紧凑的 `含子任务 N ⌄` 胶囊按钮 `.dps-st-kidmark`（`aria-expanded` / `aria-controls`，hover / focus 有反馈，展开后箭头旋转）。进入项目或重新打开时默认全部折叠；点击标识展开 / 收起，支持同时展开多个，筛选后保留展开状态；键盘 Enter / Space 可操作，重绘后焦点回到原任务的标识。标识的 `title` / `aria-label` 附带平均推进提示。含子任务的主任务行不再放行内按钮（展开胶囊就是它的操作）；整行可点开右侧详情面板（按汇总口径只读），子任务操作全部在展开面板与子任务详情面板里。
- **类型筛选**：任务列表筛选栏最左侧为状态下拉，其后是类型下拉（`select[aria-label="任务类型"]`），默认 `全部`，选项为 `普通任务` / `存在子任务`；与搜索、状态、主任务搜索组合过滤，只重绘任务区并保留筛选控件焦点；列表栏同步显示 `可见 / 总数 项 · 普通任务 N · 存在子任务 M`。子任务总览仍统计全部主任务的子任务，不随列表筛选变化。
- **进度看板**：展开面板左侧 `buildSubtaskBoardV5` 渲染平均推进环形图、`done / total` 已完成数、按状态分布条与图例（已完成 / 进行中 / 待验收 / 待开始）；全部完成显示「全部子任务已完成」，全未开始显示「子任务尚未开始」。窄容器下看板自动变为横向 / 单列。
- **子任务列表**：展开面板右侧 `buildTasksPane` 渲染筛选 tabs（`全部 N` + 有数据的状态：进行中 / 待验收 / 已完成 / 待开始，带计数与键盘 ←/→/Home/End 切换）与列表头（编号 / 子任务 / 状态 / 推进 / 操作）。每行子任务显示编号、标题、P0/P1 优先级与可选标签、阻塞提示、状态徽标与结果卡待你处理提醒、推进进度条、行内主操作与 ⋯ 菜单。筛选只作用于当前主任务；若当前筛选因状态变化没有数据自动退回「全部」。
- **子任务操作与主任务一致**：`taskRowActions(task)` 按状态只把「下一步」做成主操作：待开始 → 执行 / 完成；进行中 → 继续 / 标记待审核 / 完成（详情 ⋯ 里已有交接时可审核 / 人工审核）；待验收 → 审核（另可在 ⋯ 选人工审核；通过后完成、重审）/ 继续 / 完成；已完成 → 审核 / 人工审核 / 继续 / 重开；等待用户作答时主操作「处理」+ 作答 / 发送 / 查看逻辑与主任务完全相同。⋯ 菜单用 React `RowMenuButton` 收纳其余操作；回答已发送后主操作为「查看会话」。主任务行与子任务行整行可点，在右侧详情面板打开；行内的展开胶囊与行尾按钮各自 `stopPropagation`，不会误触发整行点击。
- **主任务详情面板**：标题、平均推进 / 已完成数 / 子任务数、一行状态提示、任务说明、子任务列表（紧凑可点行：编号、标题、状态、推进度，点击切换子任务详情），底部固定操作栏只有「展开子任务」；「展开子任务」关闭面板、展开该主任务标识并滚动定位到行内「含子任务」标识。主任务不显示结果卡与审核 / 完成按钮（不能手改汇总）。
- **子任务详情面板**：与主任务同款的右侧面板（列表保持可见可点，点另一行直接切换），顶部显示所属主任务；自上而下为一行状态提示（需你处理 / 回答已记录待发送 / 已发送 / Agent 遇到阻塞 / 待你确认完成 / 审核中 / 进行中 / 待开始 / 已完成）、最新结果卡（选项 / 补充输入沿用原逻辑，不再显示操作引导句）、任务说明、历史交接、执行会话与审核记录（紧凑可点行）；底部固定操作栏只放一个主按钮 + ⋯：待开始 `[✦ 执行] ⋯{认领, 完成}`、进行中 `[✦ 继续] ⋯{审核（已有交接时）, 人工审核（已有交接时）, 标记待审核, 完成}`、待验收 `[审核] ⋯{人工审核, 继续, 完成}`（审核通过后 `[完成] ⋯{继续, 重审, 人工审核}`，审核中 `[查看审核]`）、待作答无按钮、答完 `[发送] ⋯{查看会话}`、已发送 `[查看会话]`、阻塞 `[✦ 继续]`、已完成 `[✦ 继续会话] ⋯{审核或查看审核, 人工审核, 重开}`、已取消 `⋯{重开}`；等待用户作答期间不提供审核 / 完成。在面板或列表里操作后面板按最新数据重绘（保留滚动位置）；Esc、右上角 × 关闭并归还焦点，切页签 / 切项目自动关闭。
- **创建与汇总**：`pm_create_subtasks` / `task.subtasks.create` 落库时子任务直接生效（insertTasks 不写拆分审批字段）；同一主任务只保留一批子任务（已有有效子任务拒绝重复创建）；`pm_subtask` 运行时技能在会话内引导 agent 先提子任务清单 / 依赖并经用户确认后落库；执行 / 任务创建技能与 playbook 同步说明。`recomputeParent / recomputeAncestors` 按上述平均推进与状态规则写回主任务并记录动态；主任务含子任务时 `task.update` 拒绝 `claim / progress / status`（title / detail / priority 等仍允许）。
- **迁移**：v6 → v7 在 `migrateV7` 中清掉拆分审批与 `autoProgress` 字段、把历史多层任务压平为主任务 + 直接子任务（保留原父子归属的根）、按子任务重算主任务状态 / 进度 / 完成时间；历史待审批子任务直接转为普通子任务。v4 遗留实体仍保留原 JSON 不暴露。
- **原型与最终交互的差异**：`docs/subtasks-prototype.html` + `docs/subtasks-mock.json` 是最初的独立交互原型与模拟数据；真实实现保留进度看板与子任务列表，并按反馈改为「与普通任务同一套行布局 + 行内『含子任务』标识点击展开 + 顶部类型筛选（全部 / 普通任务 / 存在子任务）」，列表默认全部折叠。

### 4. 审核（AI 独立新建会话 / 人工审核）
- 任务行 / 任务详情 / 子任务行在待审核、已完成或进行中且有交接时提供「审核」（AI）：分裂按钮主操作为「直接审核」（默认 `auto`），右侧下拉可选「先输入补充要求再审核」（`wait`）；均新建独立审核会话（`playbooks/review.md`，绝不复用任务执行会话）。`auto` 创建后由插件落库审核记录（`running`、关联当前审核会话）并把任务置为「审核中」，再以用户来源发送「审核 审核编号」首条消息（如「审核 REV-001」）触发 AI 分析（DSH 据此生成会话标题）；`wait` 在用户发送首条消息时由 `agent/pre-step` 完成同样迁移。AI 不再负责首次落库 / 改状态（`pm_review_start` 仅作幂等兜底）。`review` 启动前仍会先检查已有进行中的审核。审核页「审核改动」、「按会话审核」与审核记录「重审 / 发起审核」同样提供默认 + 下拉两种启动模式。
- 审核是任务的并行状态维度：AI 审核 `requested / running` 且未超过 30 分钟、人工审核 `running`（不参与 30 分钟超时）时，任务包附带 `activeReview`，界面显示「审核中」且主操作改为「查看审核」，不再显示「审核」入口；审核出结论或过期（仅 AI 审核）后派生状态消失。审核通过后待验收任务的下一步是「完成」，「重审」收进 ⋯ 菜单。`task.status` 仍只由提验收 / 验收 / 打回等动作驱动，审核开始不直接改写验收状态。
- 旧记录带有 `reviewCode` 时，`sessionStart` 仍把新会话补记到 `reviewSessionIds` 并把 `requested` 推进为 `running`；`/pm review` 斜杠命令沿用等用户输入的待发送会话，已有 activeReview 时提示查看。`reviewStart` 对过期审核落库 `stale` 后允许重新发起；同一任务 / 范围同时只允许一条进行中的审核（同类型幂等沿用并补记当前审核会话，不同类型含人工审核返回 409）。
- 审核页右上角「审核改动」是固定入口：不选择任务，点击先弹出确认提示（说明检查当前工作区未提交代码的额外问题与整体流程、不关联任务 / 不改任务状态）；确认后只 `session.start(kind: review, taskCode: "")` 新建待发送会话（`playbooks/review-workspace.md`，同样复用待发送会话）。发送后 AI 第一步 `pm_review_start(type: "working-tree")`（不传 taskCode）落库，再审核当前工作区未提交代码。未关联任务的审核在 `taskId` 记 `null`，不写入任何任务的 `lastReviewId` / `activeReview`、不改变任务状态，也不允许 `review.decide` 的验收通过 / 打回（只可忽略意见、关闭或重新审核当前改动）；`review.start` 不传任务时仅接受 `working-tree`（`sessions` 仍必须带任务）。同一项目同一时间只有一条进行中的无任务 `working-tree` 审核，过期落库 `stale`。审核页旧记录（已有 REV 但尚无会话）仍可点「发起审核」补建会话。
- **人工审核**（`manual` 类型）：任务 ⋯ 菜单「人工审核」调用 `review.manualStart` 直接落库 `manual` 审核（`running`、无会话、无变更集、不参与 30 分钟超时），任务显示「审核中」。人在审核页详情查看被审核任务的结果 / 交接原文（可「打开任务」跳任务详情），直接点「通过 / 不通过」→ `review.manualReport`（无评论 / 意见输入）：通过即验收通过，任务直接变为已完成（进度 100、写入 doneAt、不再出现二次「验收通过」）；不通过按项目策略回到进行中；结论写入任务 `reviewBlocks`。`pm_review_report` 拒绝人工审核记录；审核页也可「关闭审核记录」结束人工审核。
- 支持未提交代码（Host 侧只读 git 快照：HEAD、文件、+/-、diff 哈希）与按执行会话记录（`task.sessionIds` / 指定会话）审核。任务页的「审核」仍按任务口径使用 `playbooks/review.md` 并关联任务；审核页顶部固定入口不关联任务；人工审核不读取任何快照。
- agent 按五维清单（范围 / 符合度 / 项目规则 / 质量 / 文档）分析并 `pm_review_report`；通过 → 任务进入 / 保持待验收；不通过 → 按策略自动回到 doing；验收通过 / 打回 / 忽略意见由人在审核页裁决。
- `/pm review` 与 `/pm review-sessions`、任务详情的审核、会话页勾选后点「审核」都会通过 `session.start` 新建独立审核会话（`review-sessions` 仍用于按指定会话记录核对），不向当前任务会话 followup，也不再提前落库审核记录；给 `REV` 的 `/pm review` 沿用已有记录补建会话。

## 四、数据实体（schemaVersion 8）

| 实体 | 字段 |
|---|---|
| project | code、name、description、status（creating/maintaining/archived）、reviewPolicy（onSubmit: suggest/require/off、autoReopen） |
| doc / docRevisions | code（DOC-xxx）、title、isOverview（项目固定概览文档为 true，其余 false）、content（业务正文）、implContent（实现链路附卷，可空串）、deletedAt（移入垃圾箱时间；空 / 缺省为未删除）、status（draft/published）、version；无分类字段 |
| task | code（TASK-xxx）、title、detail、kind、priority、status、progress、parentTaskId（主任务为 null；子任务指向主任务）、level（主任务 1 / 子任务 2）、dependsOn[]、assigneeUserId、estHours、handoffs[]、responses[]（`{ at, handoffAt, kind: choice/input, key, prompt, answer, answers?, sentAt, userId, device }`）、sessionIds[]、reviewBlocks[]、lastReviewId；v7 不再存拆分审批字段与 autoProgress |
| review | code（REV-xxx）、type（working-tree / sessions / commit-range / manual）、taskId、status、verdict、conformance、sessionIds[]、reviewSessionIds[]、changeSet、findings[]、expectations[]、summary、decisions[] |
| projectSession | sessionId、title、summary、decisions、outputs、refs[]、expectations[]、reviewRefs[]、kind、reviewInputSessionIds[]（仅 review-sessions；不再写 `mode`） |
| activity | at、projectId、entity、entityId、action、summary |
| 遗留 | requirements / modules / phases / specs / proposals 保留不再读写；v5 → v6 去掉文档分类并把项目概览标为 isOverview；v6 → v7 清理拆分审批字段并把多层任务压平为两级子任务、重算主任务汇总 |

## 五、Agent 接口

- 13 个工具：`pm_list_projects`、`pm_get_context`（可选 `taskCode` / `reviewCode`）、`pm_create_task`、`pm_update_task`、`pm_handoff`、`pm_link_session`、`pm_session_read`、`pm_set_dependencies`、`pm_create_subtasks`、`pm_review_start`（审核会话第一步：落库并把任务置为审核中，关联当前审核会话；`working-tree` 可省略 `taskCode` 审核当前工作区）、`pm_review_report`（未关联任务只留档；人工审核记录不可用）、`pm_get_doc`（默认业务正文，`withImpl` 取附卷）、`pm_update_doc`（`content` / `append` 业务正文，`implContent` / `implAppend` 实现链路附卷）。
- 6 个运行时技能：`pm-task`、`pm-doc`、`pm-execute`、`pm-subtask`、`pm-review-diff`、`pm-review-sessions`。
- `/pm` 命令：`context` / `doc [DOC]` / `execute [TASK]` / `review [TASK|REV]` / `review-sessions <id…>` / `handoff <TASK> <文本>`。
- Playbooks：`playbooks/task.md`、`doc.md`、`docs-init.md`、`execute.md`、`review.md`、`review-workspace.md`（审核页固定入口的固定提示词：额外问题 + 整体流程）、`review-sessions.md`、`custom.md`；无 `plan.md`、无独立子任务提示词（`pm-subtask` 为会话内按需加载的运行时技能）。

## 六、RPC（POST /api/d-project-sync/rpc）

`workspace.list/create`、`binding.save/delete`、`project.list/create/update/open/delete`、`doc.create/update/delete/restore/purge/revisions/rollback/referenceList`、`task.create/update/subtasks.create/delete/handoff/respond/answer.dispatch/answer.sent`、`session.unlink/unlinkMany/start/read`、`review.start/report/decide/expire/manualStart/manualReport`、`locate`、`dsh.workspace.list`。

## 七、工作台 UI

左侧导航栏（项目切换、六个页签及计数 / 待处理提醒、设备与工作区、操作）+ 右侧「页头 + 内容」；窄面板自动折叠成顶部页签。
- 按钮与文案约定：同一区域只有一个实心主按钮；带 ✦ 的浅色按钮表示会跳到 DSH 的 agent 会话（新建 / 执行 / 继续 / 撰写 / 修改 / 生成 / 打开会话），绿色实心表示人工确认（完成 / 通过 / 采纳），ghost（无边框）只用于卡片头的「全部 →」导航；危险操作只出现在 ⋯ 菜单或确认弹窗；图标按钮不小于 28px。界面只保留标题、数据与按钮文字，页头描述、卡片说明、操作引导句与长 toast 一律不写；弹窗按钮统一「取消 / 关闭在左，主操作在右」。列表行 / 卡片整行可点 = 查看，行内按钮 = 操作。操作后的重绘保留内容区滚动位置（切页签 / 切项目 / 切选中项时才回到顶部）。项目未绑定本机工作区时，侧栏底部直接给出「绑定工作区」按钮，发起会话的入口会直接弹出绑定表单；项目列表的卡片悬停出现 ⋯（项目设置 / 绑定本机工作区 / 绑定管理 / 删除项目），与侧栏底部 ⋯ 共用同一份菜单。
- 概览：统计条（文档 / 主任务（含子任务数、已完成数）/ 可开工 / 未关闭审核 / 会话纪要 / 子任务推进）、主流程进度与下一步、概览文档预览、主任务列表（显示子任务完成数与平均推进）、最近动态。
- 任务：筛选栏（状态下拉、类型下拉：全部（默认）/ 普通任务 / 存在子任务、搜索主任务标题或编号、可开工 / 被阻塞 / 子任务数量提示）；顶部「子任务总览」条；列表只列主任务，所有行同一套四列布局与样式，含子任务的行仅多一枚 `含子任务 N` 标识，点击标识在行下方展开左侧进度看板 + 右侧子任务列表（筛选 tabs、行内操作）。任务创建只保留「新建」入口（无新建任务表单）；普通任务行内只放一个「下一步」按钮，其余操作收进 ⋯ 菜单（执行 / 继续 / 审核 / 完成 / 重开）；结果卡待答时主按钮为「处理」并打开详情；全部答完未发送时为「发送」；发送后为「查看会话」；等待用户输入期间菜单不提供「审核 / 标记待审核 / 完成」。任务详情为右侧面板（不遮挡列表，点另一行直接切换；主任务显示汇总与子任务列表，子任务显示说明 / 结果卡 / 历史交接 / 执行会话 / 审核记录）：顶部一行状态提示（需你处理 / 回答已记录待发送 / 已发送 / Agent 遇到阻塞 / 待你确认完成 / 审核中 / 进行中 / 待开始 / 已完成），底部固定操作栏为一个主按钮 + ⋯（见第三节），中间是最新结果卡（结论一句话加粗 + 要点列表 + 选项按钮 / 专用输入框；已回答项显示答案并可改答，全部答完未发送时徽标「已回答」、发送后「已发送」；已完成 / 已取消时只回看结果并隐藏作答控件；旧纯文本超过 500 字折叠为「展开全文」）。主任务详情底部只有「展开子任务」。居中弹窗带 `role="dialog"` / `aria-modal`（右侧面板不设 `aria-modal`）、打开时聚焦对话框、Tab 焦点圈定、Esc 关闭并归还焦点；提示消息为 `aria-live`；窄面板下结果卡长文本可任意断行，粗指针设备放大选项与主要操作。
- 响应式：容器 ≤1100px 时展开面板由左右两栏改为上下堆叠（看板横向）；≤960px 总览改单列；≤920px 任务行与子任务列表切换为流式卡片行；≤820px 看板改单列；≤719px 侧栏折为顶部条；390px 实测无横向溢出。
- 弹层：`.dps-dialog` 不滚动，内容放在独立的 `.dps-dialog-body` 中滚动；右上角关闭按钮定位在弹窗外壳上，滚动详情时始终可见可点。
- 审核：记录列表 + 详情（AI 审核为变更集、五维 findings、会话要求核对；人工审核为任务结果 / 交接原文 + 通过 / 不通过按钮，无评论输入，通过即任务直接完成；裁决记录、验收 / 打回）；窄容器（≤1200px）左侧记录列表收起，详情头显示「审核记录」数量按钮，下拉菜单切换记录并标出当前项；页头只保留「审核改动」固定入口；未关联任务的记录对象显示「当前工作区未提交代码（不关联任务）」，结论只留档，不显示验收 / 打回，可「重审」或关闭记录。
- 文档：不提供新建文档按钮，文档树与头部不显示分类；页顶有「文档 N | 垃圾箱 M」页签（`role=tablist`，窄容器下头部改由 `dps-doc-switch` 下拉选择垃圾箱文档）。文档树「文档（N）」标题下带按标题模糊搜索的搜索框（包含匹配、匹配数提示、无结果提示，Esc 清空，输入只重绘列表不丢焦点，不影响右侧当前文档）；⋯「基本信息」用小弹窗改标题 / 状态，正文由 agent 会话写入；概览文档固定存在，不显示删除；「修改 / 撰写」弹出文档多选清单（默认选中当前文档，可多选 / 全选 / 清空），一次会话可沟通多篇文档。文档 ⋯ 菜单「移入垃圾箱」确认后移入，当前选中文档被删时回退到概览；「垃圾箱」tab 只读预览已删除文档（标题 / 编号 / 删除时间 / 正文，含实现链路附卷），提供「恢复」（回到文档 tab 并选中该文档）与「彻底删除」（二次确认，清掉文档与历史版本），空垃圾箱显示空态。双文本文档（`implContent` 非空）在标题下显示「业务规则 | 实现链路」页签，默认业务规则；历史版本顶部有「返回」，每一版可反复「展开 / 收起」全文（首次展开才渲染，不重复追加），并同时显示 / 回滚两段；单文本文档不显示页签。
- DSH 会话输入框：在绑定项目的工作区会话里输入 `@`，菜单先显示「项目文档」分组（编号 + 标题 + 项目代号，可按标题 / 编号过滤），选中后插入 `DOC-xxx 标题` 引用 chip，发送为 `[[DOC-xxx]]`；消息中显示为文档引用 chip。未绑定项目或无会话目录时不显示该分组，不影响宿主原有文件 / 会话引用。
- 会话：列出从工作台发起、或在输入框动作元素里为此会话指定过动作的会话纪要（关键决策与产出折叠；「新建」也走 `session.start`）；直接在 agent 中发起且未指定动作的会话不关联，也不因选择「非指定」而补建记录。输入框工具行的动作 pill 显示当前动作（自动带好）；普通会话显示「非指定」，打开选择器默认选中「非指定」，可改选类型 / 目标：空白会话在保存后开始锁定，已有消息的会话再选动作会新建同工作区会话。待开始的指定动作可改为「非指定」（清除动作但保留该条会话纪要）；已锁定动作只能新建会话。已移除「本机工作区最近会话」面板与手动关联弹窗（不再调用 `workspace.sessions` / `session.link`）；卡片上不再显示 / 切换「设计 / 修复」模式徽标（`session.mode` RPC 已移除，`pm_link_session` 与 `session.start` 不再接收或写入 `mode`，会话卡片只显示标题、关联时间、设备与会话 id）。勾选后才出现批量「审核 / 删除 / 取消选择」（未勾选时只有「全选」与计数）；卡片标题与 ⋯「打开会话」可直接跳到对应的 DSH 会话；页头 ⋯ 菜单「清空会话记录」删除当前项目全部会话纪要关联；两项删除都先弹确认，只删工作台 `projectSessions` 记录（不删除 DSH 会话，也不改任务的 `sessionIds` / 审核的 `reviewSessionIds`）；对应 RPC `session.unlinkMany` 单次原子写入，返回 `{ removed, remaining, all }` 并写入动态留痕；空项目重复清除幂等。
- 动态：全项目变更时间线。

## 八、验证

```bash
node --check index.js && node --check client.js
node scripts/smoke.mjs
```

冒烟覆盖：建项目 + 概览模板 → 无分类其他文档（概览不可删）与 `docReferenceList` 元数据定位 → 文档垃圾箱（软删除含子文档入垃圾箱、活跃列表 / `@` 引用 / 会话排除、只读预览、恢复保留历史、彻底删除清理文档与历史版本）→ 双文本（content / implContent 同版留档、回滚一起恢复、清空附卷回到单文本、`pm_get_doc` 默认只读业务正文、`withImpl` 取附卷、`implContent` / `implAppend` 写入、清单 hasImpl）→ 普通任务执行 / 阻塞 → 主任务 → 子任务创建直接生效、仅两级、重复创建拒绝、依赖环检测与排队、平均推进（不受 estHours 影响）、状态自动汇总、重开回退、主任务保护（不可认领 / 手改进度或状态）→ 审核记录 + 新建独立审核会话 + 审核联动验收 → 未提交代码固定审核（不选任务 / 不关联任务 / 不改任务状态 / 固定 `review-workspace.md` 提示词 / 报告只留档 / 不能验收打回 / 幂等）→ 13 个工具（含 `pm_create_subtasks`、`pm_create_task` 与 agent 不得置 done）→ `/pm` 命令与 6 个技能（`pm-subtask`）→ 结果卡解析、选项 / 补充数据作答校验、改答覆盖与 `pm_get_context.responses` 续作 → 会话只登记工作台发起的会话：直接 agent 会话不关联、`pm_link_session` 未登记返回 skipped、`session.mode` 已移除、按会话审核不补建、不会查询工作区会话；清理按项目隔离且幂等 → `schemaVersion: 8` 与 v4 / v6 / v7 数据迁移（旧文档 implContent 为空串）。客户端通过独立测试脚本在无头 Chrome 中加载真实 `client.js` + 后端 RPC 验证了普通任务与含子任务任务同款四列行、默认全部折叠、行内 `含子任务` 标识点击展开 / 收起及同时展开多个、顶部类型筛选 `全部 / 普通任务 / 存在子任务`、看板与状态 tabs、子任务抽屉、完成 / 重开联动汇总、⋯ 菜单、主任务抽屉、普通任务操作与 390px 窄面板布局；并验证文档标题搜索与文档 / 垃圾箱页签、移入垃圾箱、只读预览、恢复、彻底删除（含确认弹窗与窄容器下拉切换）。
