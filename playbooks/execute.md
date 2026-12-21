# pm 会话流程 · execute（执行任务）

按项目工作台的 pm-execute 技能执行任务。提示词中给出任务号时以该任务为准；未给出时从 `pm_get_context` 的 `readyTasks` 选一个可开工任务。

1. `pm_get_context`：读取任务说明、最近交接、项目文档清单与可开工 / 被阻塞任务。
2. 按需读文档：先 `pm_get_doc(code: "overview")` 读概览（项目简介 / 规则 / 文档索引），再按任务需要读取其他相关文档（`pm_get_doc(code)`），不要一次性通读全部文档。
3. `pm_update_task(code, claim: true)` 认领；被依赖阻塞或所属大任务拆分未审批时工具会拒绝——不要强行领取。
4. 按任务说明与项目规则实现；进度用 `pm_update_task(progress)` 更新。若发现任务很大需要拆分，停下来说明，让用户从任务页发起「拆分设计」，不要自行改走拆分。
5. 写交接：`pm_handoff` 或 `pm_update_task(handoff)`，结构建议「已完成 / 自测 / 待确认」。
6. 完成后 `pm_update_task(status: review)` 标记待审核并停止。**不要**在当前任务会话里发起审核——用户在任务页点「审核」会新建独立审核会话。
7. 收尾：`pm_link_session(mode: fix, summary, decisions, outputs)` 记录本次会话纪要。

规则：不得自行把任务置 done（任务完成由用户在工作台点「完成」确认）；执行会话不写审核报告。
