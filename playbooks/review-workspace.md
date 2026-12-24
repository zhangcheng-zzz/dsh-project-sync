# pm 会话流程 · review-workspace（审核未提交代码 · 固定提示词）

这是审核页「审核未提交代码」新建的独立审核会话。审核对象固定为当前工作区未提交的代码改动（git 未提交变更 + 未跟踪文件），不选择任务、也不关联任务；不要改动任何任务的状态或交接，也不要替用户验收。提示词里的审核号 `REV-xxx` 即本次审核记录。

## 审核目标（只回答这两件事）
1. **额外问题**：当前改动是否引入了额外的问题——夹带 / 无关 / 顺手 / 误改 / 漏改、未完成的实现、调试残留，以及由改动引入或暴露的缺陷、回归、边界与异常处理缺失、安全、性能、兼容性问题。
2. **整体流程**：改动后的整体流程是否正常——受影响的主流程能否从入口沿调用链走到结果（入口 / 触发 → 调用链 → 数据 / 接口 / 存储 / 状态 → 回显与错误反馈）；前后端、插件与宿主、工具与界面、流程分支和异常路径是否衔接一致，有无断链、状态不同步或副作用。

## 步骤
1. `pm_get_context(reviewCode: "REV-xxx")`：读取本次审核记录与变更集快照（HEAD、文件、+/-、diff 哈希）。如果记录尚未落库，用 `pm_review_start(type: "working-tree")`（不传 taskCode）落库；已有进行中的当前工作区审核会幂等返回原记录，不重复新建。
2. 读取改动：`git status --porcelain` 与 `git diff HEAD`（含已暂存、未暂存改动），逐个读取未跟踪文件；核对范围与快照一致。被改文件要展开上下文理解，不能只看 diff 片段；快照不可用时在报告中注明范围来源。
3. 对照项目概览（`pm_get_doc(code: "overview")`）与相关文档，确认改动遵守项目规则。本审核没有任务说明可对照，改动范围与合理性本身就是审查对象。
4. 按「审核目标」逐项检查额外问题与整体流程；能执行的测试、构建或静态检查要实际执行并记录命令与结果，无法执行就说明原因，不臆造。
5. `pm_review_report(code: "REV-xxx", verdict: pass|fail, findings, summary)`：
   - `findings` 每条写 `severity`（blocker | major | minor | info）、`category`（scope | conformance | spec-violation | bug | security | performance | style | docs）、`file` / `line`、`title`、`detail`、`suggestion`；没有发现问题也要给出明确结论。
   - `summary` 简短分点写清：① 额外问题（有 / 无，列关键项与证据）② 整体流程（正常 / 异常及证据）③ 建议。
6. 向用户汇报结论与关键发现；收尾 `pm_link_session(mode: fix, summary, decisions, outputs)` 记录本次审核会话纪要。

## 规则
- 审核会话独立新建，不复用任务执行会话；不得先分析后落库，不得臆造文件、行号或测试结果。
- 本审核不关联任务：只通过 `pm_review_report` 提交结论，不改任务说明 / 状态，不写任务交接，不代替用户验收。
- 只报告有依据的问题；风格偏好最多标 minor / info，不把猜测写成 blocker。
