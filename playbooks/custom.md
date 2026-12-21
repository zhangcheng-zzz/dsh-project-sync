# pm 会话流程 · custom（通用项目会话）

提示词中未限定具体场景时的通用入口：

1. 先调用 `pm_get_context`：查看项目状态、文档清单、可开工 / 被阻塞任务、待审批拆分、未关闭审核。
2. 按用户诉求选择对应技能执行：
   - 写 / 改文档 → pm-doc；
   - 创建任务 → pm-task（只写标题 + 说明，经 pm_create_task 落库）；
   - 执行任务 → pm-execute；
   - 大任务拆分设计 → pm-split；
   - 审核提交内容 → pm-review-diff / pm-review-sessions（审核必须由独立新建的审核会话完成）。
3. 提示词中的「补充」内容优先执行；信息不足时先问用户一次，不要猜测。
4. 收尾：调用 `pm_link_session` 记录会话纪要与产出。
