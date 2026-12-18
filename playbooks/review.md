# pm 会话流程 · review（审核会话 · fix 模式）

按项目工作台的 pm-review-diff 技能审核未提交代码。提示词中给出审核记录号或任务号时以它为准。

1. `pm_get_context`：读取任务描述、需求验收标准与启用规范。
2. 审核记录尚未落库时，先 `pm_review_start(type: working-tree, taskCode)` 落库并获取变更集快照。
3. 读取改动（`git diff` 与相关文件），按五维清单分析：① 范围（有无额外改动）② 符合度（是否实现描述每一点）③ 规范（是否违反启用规范）④ 质量（缺陷 / 安全 / 性能 / 风格）⑤ 文档（需求与文档是否需同步）。
4. 调用 `pm_review_report` 提交结论（`verdict` / `conformance` / `findings` / `specSuggestions` / `summary`）；可沉淀为规范的发现写入 `specSuggestions`。
5. 把结论摘要告知用户；验收通过 / 打回由人在工作台裁决。
6. 收尾：调用 `pm_link_session(mode: fix, summary, decisions, outputs)` 记录本次会话纪要。
