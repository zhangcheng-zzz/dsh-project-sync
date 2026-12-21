# pm 会话流程 · review-sessions（独立审核会话 · 按执行记录审核）

这是一个**新建的独立审核会话**，对照指定会话记录（通常是任务执行会话）审核任务提交内容。提示词中给出会话 id 或任务号时以它为准。

1. `pm_get_context`：读取项目、任务与文档清单；需要时读概览规则与其他相关文档。
2. 需要落库时先 `pm_review_start(type: sessions, sessionIds, taskCode)`，未关联的会话会自动登记。
3. 用 `pm_session_read` 有界读取每个会话，抽取「要求清单」并标注来源（会话 id / 角色 / 序号）。
4. 对照改动逐条判定 `met / partial / unmet / n/a` 并附证据；同时按五维清单检查范围、符合度、项目规则、质量、文档。
5. 调用 `pm_review_report` 提交结论；结论会自动写回会话纪要与任务状态。
6. 收尾：调用 `pm_link_session(mode: fix, summary, decisions, outputs)` 记录本次审核会话纪要。
