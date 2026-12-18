# pm 会话流程 · execute（执行会话 · fix 模式）

按项目工作台的 pm-execute 技能执行任务。提示词中给出任务号时以该任务为准；未给出时从 `pm_get_context` 的 `readyTasks` 选一个可开工任务。

1. `pm_get_context`：读取任务说明、需求验收标准、关联文档、启用规范、最近交接（含审核意见）。
2. `pm_update_task(code, claim: true)` 认领；被阻塞时工具会拒绝并返回阻塞项——先完成依赖任务，不要强行领取。
3. 按规范实现；进度用 `pm_update_task(progress)` 更新。
4. 写交接：`pm_handoff` 或 `pm_update_task(handoff)`，结构建议「已完成 / 自测 / 待确认」。
5. 提验收前自审：先 `pm_review_start(type: working-tree, taskCode)` 落库并拿变更集快照，再按 pm-review-diff 清单分析并 `pm_review_report` 提交结论；不通过则按意见修复后重审。
6. 若根因是约定缺失：`pm_update_spec(reason, source: review)` 沉淀规范。
7. 收尾：调用 `pm_link_session(mode: fix, summary, decisions, outputs)` 记录本次会话纪要。

规则：不得把未通过审核的任务置 `done`；`done` 由用户在工作台验收。
