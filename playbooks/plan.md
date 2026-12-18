# pm 会话流程 · plan（规划会话 · design 模式）

按项目工作台的 pm-plan 技能，为提示词中给出的项目生成或修订拆分方案：

1. 调用 `pm_get_context`：读取项目状态、总览文档、已有需求 / 模块、待确认项与启用规范。
2. 读材料（用户补充说明、需求文档 / 原型）。总览不完整时先用 `pm_update_doc(code: overview)` 补全背景、目标、范围、功能清单、术语、里程碑草案。
3. 调用 `pm_propose_plan` 一次事务落库拆分方案：草稿需求（每条含验收标准、所属模块、模块依赖、优先级）+ 待确认问题。需求保持 `draft`，不要直接拆任务。
4. 向用户展示方案摘要（需求编号 / 标题 / 模块 / 依赖）与待确认问题，请用户在工作台「拆分方案」页逐条确认或打回。
5. 若需求被打回（`rejected` 且有 `rejectNote`）：用 `pm_update_requirement` 按意见修订（填 `changeNote`，可同步文档），需求回到 `draft` 后再次请确认。
6. 用户确认后：`pm_plan_phases` 排阶段；`pm_break_down_tasks(requirementCode)` 为每个功能模块建一个顶层任务（`feature` / `fullstack`），大任务再用 `parentCode` 按步骤（接口设计 → 库表 → 后端 → 前端 → 联调自测）拆子任务。
7. 收尾：调用 `pm_link_session(mode: design, summary, decisions, outputs)` 记录本次会话纪要。

规则：功能模块 = 一个顶层任务（前后端一起交付）；`draft` / `rejected` 需求不能拆任务；不跳过用户确认直接执行。
