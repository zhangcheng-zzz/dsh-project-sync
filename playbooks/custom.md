# pm 会话流程 · custom（通用项目会话）

提示词中未限定具体场景时的通用入口：

1. 先调用 `pm_get_context`：查看项目状态、模式建议（design / fix）及信号、可开工 / 被阻塞任务、待确认需求、未关闭审核与启用规范。
2. 按建议模式选择对应技能执行：
   - design → pm-plan（规划 / 拆分方案）；
   - fix → pm-execute（执行 / 修复）；
   - 审核未提交代码 → pm-review-diff；按会话记录审核 → pm-review-sessions。
3. 提示词中的「补充」内容优先执行；信息不足时先问用户一次，不要猜测。
4. 收尾：调用 `pm_link_session` 记录会话模式（design / fix）与纪要。
