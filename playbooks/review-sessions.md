# pm 会话流程 · review-sessions（按会话记录审核 · fix 模式）

按项目工作台的 pm-review-sessions 技能，对照指定会话记录核对当前改动。提示词中给出会话 id 或任务号时以它为准。

1. `pm_get_context`：读取项目状态、任务与启用规范。
2. 需要落库时先 `pm_review_start(type: sessions, sessionIds, taskCode)`，未关联的会话会自动登记。
3. 用 `pm_session_read` 有界读取每个会话，抽取「要求清单」并标注来源（会话 id / 角色 / 序号）。
4. 对照改动逐条判定 `met / partial / unmet / n/a` 并附证据；同时按五维清单检查。
5. 调用 `pm_review_report` 提交结论；结论会自动写回会话纪要与任务状态 / 描述。
6. 收尾：调用 `pm_link_session(mode: fix, summary, decisions, outputs)` 记录本次会话纪要。
