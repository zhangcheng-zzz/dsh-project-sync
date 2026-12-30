# pm 会话流程 · review-sessions（独立审核会话 · 按执行记录审核）

这是一个**新建的独立审核会话**，对照指定会话记录（通常是任务执行会话）审核任务提交内容。会话 id、任务号或审核号由会话动作配置（插件直接注入）给出时以它为准。

**审核记录已由插件在会话开始时自动落库 / 关联**（type: sessions，REV-xxx），关联任务随即显示「审核中」；先用 `pm_get_context` 读取审核记录里的 sessionIds 与变更集快照。若看不到进行中的审核记录（插件未能落库），才调用 `pm_review_start(type: "sessions", taskCode, sessionIds)` 兜底；不要重复新建。

1. `pm_get_context`：读取项目、任务与文档清单；需要时读概览规则与其他相关文档。
2. 用 `pm_session_read` 有界读取每个会话，抽取「要求清单」并标注来源（会话 id / 角色 / 序号）。
3. 对照改动逐条判定 `met / partial / unmet / n/a` 并附证据；同时按五维清单检查范围、符合度、项目规则、质量、文档。
4. 调用 `pm_review_report` 提交结论；结论会自动写回会话纪要与任务状态。
5. 收尾：调用 `pm_link_session(summary, decisions, outputs)` 记录本次审核会话纪要。

规则：必须先拿到本次审核记录（插件已落库，或自己兜底调用 `pm_review_start`）再开始分析；不替用户验收。
