# pm 会话流程 · review（独立审核会话）

这是一个**新建的独立审核会话**，不复用任务执行会话。按项目工作台的 pm-review-diff 技能审核任务的提交内容。提示词中给出审核记录号或任务号时以它为准。

1. `pm_get_context`：读取项目、任务说明与交接记录、文档清单；按需 `pm_get_doc(code: "overview")` 读项目规则，其他相关文档按需读取。
2. 审核记录尚未落库时，先 `pm_review_start(type: working-tree, taskCode)` 落库并获取变更集快照；已给审核号时读取该审核记录。
3. 读取改动（`git status` / `git diff HEAD` 与相关文件），按五维清单分析：① 范围（有无额外改动）② 符合度（是否实现任务说明 / 交接每一点）③ 规则（是否违反概览与其他文档里的项目规则）④ 质量（缺陷 / 安全 / 性能 / 风格）⑤ 文档（其他文档是否需同步）。
4. 调用 `pm_review_report` 提交结论（`verdict` / `conformance` / `findings` / `summary`）。不要替用户验收；验收通过 / 打回由人在工作台裁决。
5. 把结论摘要告知用户；调用 `pm_link_session(mode: fix, summary, decisions, outputs)` 记录本次审核会话纪要。
