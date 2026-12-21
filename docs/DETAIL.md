# 项目工作台（dsh-project-sync）· v0.5 实现说明

## 一、核心模型

- **概览文档（isOverview）**：每个项目固定一篇，随需求增改变动，保持简短：`## 项目简介`、`## 项目规则`、`## 文档索引`（其他文档名称 + 用途 / 读者）。新建项目时自动生成模板；固定存在、不可删除。
- **其他文档**：格式与内容随项目自由决定，无固定章节、没有分类；可给人或 AI 看。工作台不提供新建文档入口：文档由 agent 在文档会话中经 `pm_update_doc(code: "new")` 创建与维护；用户自定义文档可直接放到工作区目录。文档页展示名称 / 编号 / 状态 / 版本 / 更新时间。
- **任务**：主流程单元，由 agent 与用户沟通后经 `pm_create_task` 创建（只写标题 + 说明，默认 `todo`、P2；不选优先级 / 执行 / 审核 / 拆分）；执行 / 拆分设计 / 审核都是按需动作；完成由用户在工作台点「完成」确认（agent 不得置 done）。字段含 `priority`、`dependsOn`、`parentTaskId`、`splitStatus`、`splitNote`、`splitRejectNote`、`splitPending`、`handoffs`、`sessionIds`。
- **审核**：`REV-xxx` 记录，对象为任务提交内容（未提交代码快照 `working-tree` 或指定会话记录 `sessions`）；结果保留在审核页。
- 不再有需求 / 拆分方案 / 模块 / 阶段 / 规范独立实体；旧 v4 数据保留在 JSON 但不读写、不暴露。

## 二、工作流

### 1. 概览与文档
- 工作台文档页不提供新建文档按钮与正文手写框：新文档与正文变更都由文档会话（`playbooks/doc.md` + 目标文档编号）由 agent 经 `pm_update_doc` 完成，agent 只更新目标文档，不生成方案或任务。
- `pm_update_doc` 整篇替换 / 追加自动留版；`code: "new"` 新建文档（文档没有分类）；每篇最多留 50 版，可查看历史与回滚；概览文档固定存在，删除会被拒绝。

### 2. 任务创建与按需执行
- 任务页只保留「和 agent 沟通」入口：新建任务沟通会话（`playbooks/task.md` + pm-task 技能），agent 与用户沟通后用 `pm_create_task` 落库（只写标题 + 说明，可一次多条；默认 todo、P2；不选优先级 / 执行 / 审核 / 拆分）。
- 执行 / 拆分设计 / 审核都是创建后的按需动作；简单任务（如改问题）改完即可，不需要执行会话或审核，完成后由用户点「完成」确认。
- 需要 agent 执行时点「执行」新建执行会话并预填 `playbooks/execute.md`（`execute · 项目 X · 任务 TASK-00x`），agent 按 pm-execute：读任务、交接、概览与其他相关文档 → 认领 → 实现 → 写交接 → 置 `review` 并停止，不自行审核 / 验收。
- 状态：`todo → doing → review → done`（可 cancelled / 重开）；认领受依赖阻塞与拆分审批约束；agent 不得自行置 done（`pm_update_task` 拒绝 done），完成由用户在工作台任务页或审核页点「完成」确认（可从未完成状态直接完成）。

### 3. 大任务拆分设计（少数）
- 任务页 / 任务详情「拆分设计」新建拆分设计会话，预填 `playbooks/breakdown.md`，agent 按 pm-split 调用 `pm_break_down_tasks(parentCode, items, note)`。
- 落库后父任务 `splitStatus=pending`，子任务 `splitPending=true`（审批前不可认领 / 不进入 readyTasks）；父任务作为总任务等待审批。
- 人工在任务页审批：批准 → 子任务解禁、按依赖排队执行，父任务自动汇总进度与状态；打回（必填意见）→ `rejected` + `splitRejectNote`，agent 修订后再次提交会覆盖上一版待审批子任务。
- 任务依赖可用 `pm_set_dependencies` / 任务更新调整，保存时环检测。

### 4. 审核（独立新建会话）
- 任务行 / 任务详情在待审核、已完成或进行中且有交接时提供「审核」按钮：先 `review.start` 落库，再 `session.start(kind: review)` 新建独立审核会话（`playbooks/review.md` + REV + 任务号），绝不复用任务执行会话。
- 支持未提交代码（Host 侧只读 git 快照：HEAD、文件、+/-、diff 哈希）与按执行会话记录（`task.sessionIds` / 指定会话）审核。
- agent 按五维清单（范围 / 符合度 / 项目规则 / 质量 / 文档）分析并 `pm_review_report`；通过 → 任务进入 / 保持待验收；不通过 → 按策略自动回到 doing；验收通过 / 打回 / 忽略意见由人在审核页裁决。
- `/pm review` 与 `/pm review-sessions` 也会通过 `session.start` 新建独立审核会话，不向当前任务会话 followup。

## 三、数据实体（schemaVersion 6）

| 实体 | 字段 |
|---|---|
| project | code、name、description、status（creating/maintaining/archived）、reviewPolicy（onSubmit: suggest/require/off、autoReopen） |
| doc / docRevisions | code（DOC-xxx）、title、isOverview（项目固定概览文档为 true，其余 false）、content、status（draft/published）、version；无分类字段 |
| task | code（TASK-xxx）、title、detail、kind、priority、status、progress、parentTaskId、level（≤3）、dependsOn[]、assigneeUserId、estHours、splitStatus/splitNote/splitRejectNote/splitPending、handoffs[]、sessionIds[]、reviewBlocks[]、lastReviewId |
| review | code（REV-xxx）、type、taskId、status、verdict、conformance、sessionIds[]、changeSet、findings[]、expectations[]、summary、decisions[] |
| projectSession | sessionId、title、summary、decisions、outputs、refs[]、mode、expectations[]、reviewRefs[] |
| activity | at、projectId、entity、entityId、action、summary |
| 遗留 | requirements / modules / phases / specs / proposals 保留不再读写；v5 → v6 迁移去掉文档分类并把项目概览标为 isOverview |

## 四、Agent 接口

- 13 个工具：`pm_list_projects`、`pm_get_context`、`pm_create_task`、`pm_update_task`、`pm_handoff`、`pm_link_session`、`pm_session_read`、`pm_set_dependencies`、`pm_break_down_tasks`、`pm_review_start`、`pm_review_report`、`pm_get_doc`、`pm_update_doc`。
- 6 个运行时技能：`pm-task`、`pm-doc`、`pm-execute`、`pm-split`、`pm-review-diff`、`pm-review-sessions`。
- `/pm` 命令：`context` / `doc [DOC]` / `execute [TASK]` / `review [TASK|REV]` / `review-sessions <id…>` / `handoff <TASK> <文本>`。
- Playbooks：`playbooks/task.md`、`doc.md`、`execute.md`、`breakdown.md`、`review.md`、`review-sessions.md`、`custom.md`；无 `plan.md`。

## 五、RPC（POST /api/d-project-sync/rpc）

`workspace.list/create`、`binding.save/delete`、`project.list/create/update/open/delete`、`doc.create/update/delete/revisions/rollback`、`task.create/update/split/split.approve/split.reject/delete/handoff`、`workspace.sessions`、`session.link/unlink/mode/start/read`、`review.start/report/decide/expire`、`locate`、`dsh.workspace.list`。

## 六、工作台 UI

页签：概览 / 文档 / 任务 / 审核 / 会话 / 动态。
- 概览：统计、概览文档预览、待审批拆分、顶层任务。
- 任务：任务树（父子缩进）、状态 / 依赖与拆分局；任务创建只保留「和 agent 沟通」入口（无新建任务表单）；行内操作（执行 / 拆分设计 / 审核 / 完成 / 重开）、拆分审批抽屉、任务详情抽屉（说明 / 交接 / 执行会话 / 审核记录 / 子任务）；完成按钮对 todo / doing / review 均可用，agent 不得自行置 done。
- 审核：记录表 + 详情（变更集、五维 findings、会话要求核对、裁决记录、验收 / 打回）。
- 文档：不提供新建文档按钮，文档树与头部不显示分类；仅修改文档信息（标题 / 状态），正文由 agent 会话写入；概览文档固定存在，不显示删除。

## 七、验证

```bash
node --check index.js && node --check client.js
node scripts/smoke.mjs
```

冒烟覆盖：建项目 + 概览模板 → 无分类其他文档（概览不可删） → 普通任务执行 / 阻塞 → 大任务拆分待审批 / 打回 / 修订 / 批准 / 子任务排队 → 审核记录 + 新建独立审核会话 + 审核联动验收 → 13 个工具（含 pm_create_task 与 agent 不得置 done、任务沟通会话）→ `/pm` 命令与 6 个技能 → schemaVersion 6 与 v4 数据保留但不暴露。
