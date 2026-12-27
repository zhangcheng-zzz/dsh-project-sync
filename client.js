// dsh-project-sync — 跨设备项目管理工作台 + 内置云效工作台（原型版 UI，无构建步骤，原生 DOM + 宿主 React 挂载；云效段见文件末尾）
window.__ModuleLoader__.load({
  id: "dsh-project-sync",
  factory(require) {
    const React = (() => { try { return require("react"); } catch { return null; } })();
    const h = React ? React.createElement : null;
    // 宿主 Client 的共享模块表提供 react-dom/client（与 React 同源，不另装依赖）；取不到时 toast 走旧命令式实现。
    const ReactDomClient = (() => { try { return require("react-dom/client"); } catch { return null; } })();
    // 宿主客户端服务引用（immediately 插件须经 ctx.inject 拿，ctx.get 取不到）：会话清单 / 打开会话 / 输入框
    const hostServices = { sessions: null, uiWorkspace: null, conversation: null };

    const STYLE_ID = "dsh-project-sync-style";
    const ROOT_ID = "dsh-project-sync-root";
    const RPC_PATH = "/api/d-project-sync/rpc";
    const JENKINS_RPC_PATH = "/api/d-jenkins/rpc";
    // 工作台全局浮层（通知 / 图片灯箱 / 右键菜单 / 离屏复制区 / 下载锚点）统一挂到工作台根内的这一层，
    // 不向 document.body 写 DOM；随工作台根节点一起创建与销毁。
    let overlayLayerEl = null;
    function overlayHost() {
      if (!overlayLayerEl) throw new Error("dsh-project-sync: workbench is not mounted");
      return overlayLayerEl;
    }

    // ---- 界面文案：经宿主 Client locale 服务（ctx.locale）注册与翻译；未注入服务时回退中文 ----
    const LOCALE_NS = "dsh-project-sync";
    const LOCALE_DICTS = {
      "zh": {
        "app.name": "项目工作台",
        "app.betterDescription": "跨设备项目管理工作台",
        "nav.overview": "概览",
        "nav.docs": "文档",
        "nav.tasks": "任务",
        "nav.reviews": "审核",
        "nav.sessions": "会话",
        "nav.activity": "动态",
        "page.overview": "概览",
        "page.docs": "文档",
        "page.tasks": "任务",
        "page.reviews": "审核",
        "page.sessions": "会话",
        "page.activity": "动态",
        "page.deploy": "本地部署",
        "page.deployDescription": "本机 Jenkins 与 OrbStack 环境",
        "page.projectsCount": "共 {count} 个项目",
        "mode.project": "项目",
        "mode.yunxiao": "云效",
        "mode.label": "工作台模式",
        "deploy.label": "本地部署",
        "deploy.title": "本地部署（Jenkins + OrbStack）",
        "project.switch": "切换项目",
        "project.all": "全部项目",
        "project.new": "新建项目",
        "sidebar.navigation": "项目导航",
        "sidebar.closeShort": "关闭工作台",
        "sidebar.close": "关闭项目工作台",
        "popmenu.pinned": "固定",
        "popmenu.current": "当前",
        "新建": "新建",
        "审核": "审核",
        "设置": "设置",
        "绑定工作区": "绑定工作区",
        "本地部署": "本地部署",
        "云效工作台": "云效工作台",
        "发送": "发送",
        "查看审核": "查看审核",
        "执行": "执行",
        "完成": "完成",
        "展开子任务": "展开子任务",
        "生成": "生成",
        "恢复": "恢复",
        "彻底删除": "彻底删除",
        "撰写": "撰写",
        "返回": "返回",
        "展开": "展开",
        "回滚": "回滚",
        "审核改动": "审核改动",
        "打开会话": "打开会话",
        "发起审核": "发起审核",
        "采纳": "采纳",
        "重审": "重审",
        "通过": "通过",
        "打回": "打回",
        "忽略": "忽略",
        "删除": "删除",
        "取消选择": "取消选择",
        "清除筛选": "清除筛选",
        "刷新": "刷新",
        "停止环境": "停止环境",
        "全部停止": "全部停止",
        "打开 Jenkins": "打开 Jenkins",
        "配置连接": "配置连接",
        "重试": "重试",
        "取消": "取消",
        "关闭": "关闭",
        "保存": "保存",
        "确认": "确认",
        "全选": "全选",
        "清空": "清空",
        "开始": "开始",
        "复制": "复制",
        "复制提示词": "复制提示词",
        "打开": "打开",
        "还没有项目": "还没有项目",
        "还没有任务": "还没有任务",
        "垃圾箱是空的": "垃圾箱是空的",
        "还没有正文": "还没有正文",
        "还没有审核记录": "还没有审核记录",
        "还没有会话记录": "还没有会话记录",
        "status.task.todo": "待开始",
        "status.task.doing": "进行中",
        "status.task.reviewing": "审核中",
        "status.task.review": "待验收",
        "status.task.done": "已完成",
        "status.task.cancelled": "已取消",
        "status.task.blocked": "被阻塞",
        "status.doc.draft": "草稿",
        "status.doc.published": "已发布",
        "status.specCat.coding-style": "编码规范",
        "status.specCat.api-convention": "接口约定",
        "status.specCat.db-convention": "库表约定",
        "status.specCat.commit": "提交规范",
        "status.specCat.test": "测试规范",
        "status.specCat.env": "环境约定",
        "status.specCat.preference": "习惯偏好",
        "status.specCat.lessons": "踩坑记录",
        "status.specCat.other": "其他",
        "status.review.requested": "已发起",
        "status.review.running": "审核中",
        "status.review.passed": "通过",
        "status.review.failed": "不通过",
        "status.review.changes_requested": "已打回",
        "status.review.closed": "已关闭",
        "status.review.stale": "已过期",
        "status.reviewType.working-tree": "未提交代码",
        "status.reviewType.sessions": "按会话记录",
        "status.reviewType.commit-range": "提交范围",
        "status.conformance.yes": "符合",
        "status.conformance.partial": "部分符合",
        "status.conformance.no": "不符合",
        "status.sev.blocker": "阻塞",
        "status.sev.major": "主要",
        "status.sev.minor": "次要",
        "status.sev.info": "提示",
        "status.cat.scope": "范围",
        "status.cat.conformance": "符合度",
        "status.cat.spec-violation": "规范",
        "status.cat.bug": "缺陷",
        "status.cat.security": "安全",
        "status.cat.performance": "性能",
        "status.cat.style": "风格",
        "status.cat.docs": "文档",
        "status.exp.met": "满足",
        "status.exp.partial": "部分满足",
        "status.exp.unmet": "未满足",
        "status.exp.n/a": "不适用",
        "暂无动态": "暂无动态",
        "设备 ": "设备 ",
        "工作区 ": "工作区 ",
        "未绑定": "未绑定",
        "更新 ": "更新 ",
        "还没有概览内容": "还没有概览内容",
        "子任务总览": "子任务总览",
        "平均推进": "平均推进",
        "状态分布": "状态分布",
        "全部子任务已完成": "全部子任务已完成",
        "子任务尚未开始": "子任务尚未开始",
        "最新结果": "最新结果",
        "展开全文": "展开全文",
        "已选择：": "已选择：",
        "修改回答": "修改回答",
        "推进 ": "推进 ",
        "任务说明": "任务说明",
        "我的回答：": "我的回答：",
        "执行会话": "执行会话",
        "审核记录": "审核记录",
        "当前筛选下没有子任务": "当前筛选下没有子任务",
        "含子任务": "含子任务",
        "主任务": "主任务",
        "没有匹配的主任务": "没有匹配的主任务",
        "还没有文档": "还没有文档",
        "没有匹配的文档": "没有匹配的文档",
        "选择一篇文档查看": "选择一篇文档查看",
        "垃圾箱": "垃圾箱",
        "（无正文）": "（无正文）",
        "文档列表": "文档列表",
        "目录": "目录",
        "暂无内容": "暂无内容",
        "还没有历史版本": "还没有历史版本",
        "实现链路附卷": "实现链路附卷",
        "记录": "记录",
        "符合度": "符合度",
        "等待 agent 分析": "等待 agent 分析",
        "变更集快照": "变更集快照",
        "五维审核结果": "五维审核结果",
        "未发现问题": "未发现问题",
        "会话要求逐条核对": "会话要求逐条核对",
        "规范建议": "规范建议",
        "裁决记录": "裁决记录",
        "建议：": "建议：",
        "关键决策与产出": "关键决策与产出",
        "关键决策": "关键决策",
        "产出 / 下一步": "产出 / 下一步",
        "要求清单": "要求清单",
        "关联审核": "关联审核",
        "引用": "引用",
        "等待空闲执行器": "等待空闲执行器",
        "尚未运行过": "尚未运行过",
        "最近构建未执行": "最近构建未执行",
        "暂无构建信息": "暂无构建信息",
        "显示 ": "显示 ",
        "排序": "排序",
        "本机环境": "本机环境",
        "正在检测本机服务…": "正在检测本机服务…",
        "本机服务控制仅支持 macOS": "本机服务控制仅支持 macOS",
        "部署流水线": "部署流水线",
        "更新于 ": "更新于 ",
        "维护云效账号与当前项目；所有数据保存在一个 JSON 文本文件中。": "维护云效账号与当前项目；所有数据保存在一个 JSON 文本文件中。",
        "云效账号": "云效账号",
        "当前项目": "当前项目",
        "当前：": "当前：",
        "当前账号": "当前账号",
        "DSH 工作区绑定": "DSH 工作区绑定",
        "已绑定：": "已绑定：",
        "缺陷通知": "缺陷通知",
        "系统原生通知": "系统原生通知",
        "有新增缺陷时显示系统提醒（Windows Toast / macOS 通知中心）": "有新增缺陷时显示系统提醒（Windows Toast / macOS 通知中心）",
        "不选择负责人": "不选择负责人",
        "缺陷": "缺陷",
        "实时读取云效工作项，按创建时间从新到旧排列；点击顶部统计卡可按状态快速筛选。": "实时读取云效工作项，按创建时间从新到旧排列；点击顶部统计卡可按状态快速筛选。",
        "请选择负责人": "请选择负责人",
        "云效暂时不可用，当前为 ": "云效暂时不可用，当前为 ",
        "请选择状态": "请选择状态",
        "第 ": "第 ",
        "未分配": "未分配",
        "描述": "描述",
        "附件": "附件",
        "评论（": "评论（",
        "将以当前云效账号身份发布 · 最多 10000 字": "将以当前云效账号身份发布 · 最多 10000 字",
        "流水线": "流水线",
        "组织级列表，可查看代码源、运行记录和任务日志，并手动触发运行。": "组织级列表，可查看代码源、运行记录和任务日志，并手动触发运行。",
        "代码源": "代码源",
        "最近运行": "最近运行",
        "运行 #": "运行 #",
        "开始 ": "开始 ",
        "结束 ": "结束 ",
        "正在读取代码源与分支…": "正在读取代码源与分支…",
        "阶段与任务": "阶段与任务",
        "运行参数": "运行参数",
        "正在读取…": "正在读取…",
        "概览": "概览",
        "待处理缺陷": "待处理缺陷",
        "来自缺陷通知的最新检查 · 共 ": "来自缺陷通知的最新检查 · 共 ",
        "流程编排": "流程编排",
        "触发：": "触发：",
        "缺陷自动触发": "缺陷自动触发",
        "代码": "代码",
        "组织内的 Codeup 仓库；分支与合并请求按仓库查看，检测有严重问题的 MR 建议先修复再合入。": "组织内的 Codeup 仓库；分支与合并请求按仓库查看，检测有严重问题的 MR 建议先修复再合入。",
        "活跃 ": "活跃 ",
        "合并请求": "合并请求",
        "分支": "分支",
        "默认": "默认",
        "合并请求读取失败，展示 ": "合并请求读取失败，展示 ",
        "测试": "测试",
        "组织内可见的测试计划与用例通过情况；编排里的测试卡点可按通过率决定是否继续。": "组织内可见的测试计划与用例通过情况；编排里的测试卡点可按通过率决定是否继续。",
        "失败 ": "失败 ",
        "制品": "制品",
        "组织内的制品仓库；制品版本仍以云效页面为准，这里的列表用于快速确认仓库可用性。": "组织内的制品仓库；制品版本仍以云效页面为准，这里的列表用于快速确认仓库可用性。",
        "编排": "编排",
        "输入处理规则后由宿主引擎自动执行：命中规则的缺陷按模式分级处理——样式/缺字段全自动修复提交，后台逻辑先析后确认，其余仅通知；结果与 MR 自动回写缺陷。": "输入处理规则后由宿主引擎自动执行：命中规则的缺陷按模式分级处理——样式/缺字段全自动修复提交，后台逻辑先析后确认，其余仅通知；结果与 MR 自动回写缺陷。",
        "启用": "启用",
        "触发状态": "触发状态",
        "模式": "模式",
        "匹配顺序 = 规则列表顺序，首个命中的规则生效；保存时宿主会校验 MR 仓库 ID 与回写状态名。": "匹配顺序 = 规则列表顺序，首个命中的规则生效；保存时宿主会校验 MR 仓库 ID 与回写状态名。",
        "最近 ": "最近 ",
        "扫描异常：": "扫描异常：",
        "规则：": "规则：",
        "结论：": "结论：",
        "失败原因：": "失败原因：",
        "步骤": "步骤",
        "摘要：": "摘要：",
        "根因：": "根因：",
        "方案：": "方案：",
        "风险：": "风险：",
        "分支：": "分支：",
        "提交：": "提交：",
        "改动文件（": "改动文件（",
        "合并请求：": "合并请求：",
        "结果": "结果",
        "日志（最近 ": "日志（最近 ",
        "涉及：": "涉及：",
        "暂无旧编排": "暂无旧编排",
        "只读展示；这些流程的执行已由规则引擎接管，可在 Phase 2 归档删除。": "只读展示；这些流程的执行已由规则引擎接管，可在 Phase 2 归档删除。",
        "旧版画布（只读）：仅展示历史流程定义，节点与连线不可编辑；执行已由规则引擎接管。": "旧版画布（只读）：仅展示历史流程定义，节点与连线不可编辑；执行已由规则引擎接管。",
        "本页计数": "本页计数",
        "更多操作": "更多操作",
        "继续": "继续",
        "待确认": "待确认",
        "进行中": "进行中",
        " 条": " 条",
        "文档": "文档",
        "状态": "状态",
        "再次打开": "再次打开",
        "图片": "图片",
        "已过期": "已过期",
        "成功": "成功",
        "运行中": "运行中",
        "云效动作": "云效动作",
        "处理中": "处理中",
        "任务": "任务",
        "审核中": "审核中",
        "已完成": "已完成",
        "无法自动打开，请在左侧工作区列表点击该会话": "无法自动打开，请在左侧工作区列表点击该会话",
        "全部": "全部",
        "审核已在进行中": "审核已在进行中",
        "运行流水线": "运行流水线",
        "本页 ": "本页 ",
        "草稿": "草稿",
        "已绑定": "已绑定",
        "重开": "重开",
        "无法自动打开审核会话，请在左侧工作区列表点击该会话": "无法自动打开审核会话，请在左侧工作区列表点击该会话",
        "失败": "失败",
        "新增 ": "新增 ",
        "请先选择项目": "请先选择项目",
        "未命名缺陷": "未命名缺陷",
        "读取失败": "读取失败",
        "待开始": "待开始",
        "已取消": "已取消",
        "已打回": "已打回",
        "阻塞": "阻塞",
        "请求失败（HTTP ": "请求失败（HTTP ",
        "绑定管理": "绑定管理",
        "正在新建审核会话…": "正在新建审核会话…",
        "收起": "收起",
        "查看会话": "查看会话",
        "标记待审核": "标记待审核",
        "处理": "处理",
        "移入垃圾箱": "移入垃圾箱",
        "当前工作区未提交代码（不关联任务）": "当前工作区未提交代码（不关联任务）",
        "排队中": "排队中",
        "状态未知": "状态未知",
        "启动中…": "启动中…",
        "停止中…": "停止中…",
        "部署分支": "部署分支",
        "未命名流水线": "未命名流水线",
        "暂无流水线": "暂无流水线",
        "触发器": "触发器",
        "优先级": "优先级",
        "测试计划": "测试计划",
        "未命名编排": "未命名编排",
        "云效缺陷提醒": "云效缺陷提醒",
        "请先选择账号": "请先选择账号",
        " 分钟": " 分钟",
        "负责人": "负责人",
        "详情": "详情",
        "正在读取": "正在读取",
        "会话服务尚未就绪，请重启页面后重试": "会话服务尚未就绪，请重启页面后重试",
        "暂无运行": "暂无运行",
        " 等": " 等",
        "会话": "会话",
        "动态": "动态",
        "新建项目": "新建项目",
        "固定": "固定",
        "待验收": "待验收",
        "被阻塞": "被阻塞",
        "已发布": "已发布",
        "编码规范": "编码规范",
        "接口约定": "接口约定",
        "库表约定": "库表约定",
        "提交规范": "提交规范",
        "测试规范": "测试规范",
        "环境约定": "环境约定",
        "习惯偏好": "习惯偏好",
        "踩坑记录": "踩坑记录",
        "其他": "其他",
        "已发起": "已发起",
        "不通过": "不通过",
        "已关闭": "已关闭",
        "未提交代码": "未提交代码",
        "按会话记录": "按会话记录",
        "提交范围": "提交范围",
        "符合": "符合",
        "部分符合": "部分符合",
        "不符合": "不符合",
        "主要": "主要",
        "次要": "次要",
        "提示": "提示",
        "范围": "范围",
        "规范": "规范",
        "安全": "安全",
        "性能": "性能",
        "风格": "风格",
        "满足": "满足",
        "部分满足": "部分满足",
        "未满足": "未满足",
        "不适用": "不适用",
        "新增云效账号": "新增云效账号",
        "大屏显示": "大屏显示",
        "绑定本机工作区": "绑定本机工作区",
        "项目设置": "项目设置",
        "已保存": "已保存",
        "删除项目": "删除项目",
        "已复制": "已复制",
        "正在新建会话…": "正在新建会话…",
        "修改": "修改",
        "阻塞：": "阻塞：",
        "已发送": "已发送",
        "更新": "更新",
        "提交": "提交",
        "全部状态": "全部状态",
        "任务类型": "任务类型",
        "编号": "编号",
        "操作": "操作",
        "搜索文档标题": "搜索文档标题",
        "基本信息": "基本信息",
        "复制指令": "复制指令",
        "已修复": "已修复",
        "已忽略": "已忽略",
        "清空会话记录": "清空会话记录",
        "未运行": "未运行",
        "已有启停操作正在进行中，请稍候": "已有启停操作正在进行中，请稍候",
        "运行": "运行",
        "当前 Jenkins 中没有可部署的任务。": "当前 Jenkins 中没有可部署的任务。",
        "搜索流水线": "搜索流水线",
        "清除搜索": "清除搜索",
        "事件": "事件",
        "待确认 / 再次打开": "待确认 / 再次打开",
        "控制": "控制",
        "直接发送": "直接发送",
        "评论回写": "评论回写",
        "开": "开",
        "自动": "自动",
        "0 个严重问题": "0 个严重问题",
        "日常": "日常",
        "通知": "通知",
        "内容模板": "内容模板",
        "验收提醒": "验收提醒",
        "处理摘要": "处理摘要",
        "未确认": "未确认",
        "重新打开": "重新打开",
        "当前 ": "当前 ",
        "令牌已配置": "令牌已配置",
        "共 ": "共 ",
        "DSH 工作区": "DSH 工作区",
        "绑定后可一键处理缺陷": "绑定后可一键处理缺陷",
        "已开启": "已开启",
        "未开启": "未开启",
        "编辑": "编辑",
        "选择要绑定的 DSH 工作区": "选择要绑定的 DSH 工作区",
        "刷新工作区列表": "刷新工作区列表",
        "可开工": "可开工",
        "未关闭审核": "未关闭审核",
        "会话纪要": "会话纪要",
        "子任务推进": "子任务推进",
        "主流程": "主流程",
        "概览文档": "概览文档",
        "任务执行": "任务执行",
        "审核验收": "审核验收",
        "下一步「任务执行」": "下一步「任务执行」",
        "背景": "背景",
        "目标": "目标",
        "功能清单": "功能清单",
        "术语": "术语",
        "里程碑计划": "里程碑计划",
        "最近动态": "最近动态",
        "无法自动打开上次执行会话，请在左侧工作区列表点击该会话": "无法自动打开上次执行会话，请在左侧工作区列表点击该会话",
        "无法自动打开原执行会话，请在左侧工作区列表打开后手动发送": "无法自动打开原执行会话，请在左侧工作区列表打开后手动发送",
        " 的缓存。": " 的缓存。",
        " 个缺陷需修复": " 个缺陷需修复",
        "检查失败：": "检查失败：",
        "其他状态": "其他状态",
        "修改 ": "修改 ",
        "未知状态": "未知状态",
        "缺陷状态已更新": "缺陷状态已更新",
        "创建人": "创建人",
        "最近修改人": "最近修改人",
        "迭代": "迭代",
        "更新时间": "更新时间",
        "发布评论": "发布评论",
        "下载": "下载",
        "该附件缺少下载地址": "该附件缺少下载地址",
        "云效未返回可用的附件下载地址": "云效未返回可用的附件下载地址",
        "全部流水线": "全部流水线",
        "最近失败": "最近失败",
        "关键词": "关键词",
        "查询": "查询",
        "暂无运行记录": "暂无运行记录",
        "运行分支": "运行分支",
        "留空使用流水线默认分支": "留空使用流水线默认分支",
        "未知": "未知",
        "没有旧版画布编排": "没有旧版画布编排",
        "已启用": "已启用",
        "未命名测试计划": "未命名测试计划",
        "未命名制品库": "未命名制品库",
        "需人工": "需人工",
        "跟随当前账号与项目": "跟随当前账号与项目",
        "启用规则": "启用规则",
        "引擎不可用": "引擎不可用",
        "保存失败：": "保存失败：",
        "（不变更）": "（不变更）",
        "规则名称": "规则名称",
        "试运行匹配": "试运行匹配",
        " 秒": " 秒",
        "✓ 批准并修复": "✓ 批准并修复",
        "✍ 转人工": "✍ 转人工",
        "✕ 忽略": "✕ 忽略",
        "当前环境不支持写入图片剪贴板，请改用下载": "当前环境不支持写入图片剪贴板，请改用下载",
        "图片预览": "图片预览",
        "复制图片": "复制图片",
        "项目操作": "项目操作",
        "设备": "设备",
        "工作区": "工作区",
        "解绑": "解绑",
        "已解绑": "已解绑",
        "绑定于 ": "绑定于 ",
        "暂无绑定": "暂无绑定",
        "项目代号": "项目代号",
        "项目名称": "项目名称",
        "绑定本机工作区（可选）": "绑定本机工作区（可选）",
        "暂不绑定": "暂不绑定",
        "项目已创建": "项目已创建",
        "项目已删除": "项目已删除",
        "（无描述）": "（无描述）",
        "提示词": "提示词",
        "手动发起会话": "手动发起会话",
        "会话已创建": "会话已创建",
        "选择文档": "选择文档",
        "请至少勾选一篇文档": "请至少勾选一篇文档",
        "请至少选择一篇文档": "请至少选择一篇文档",
        "会话 ID：": "会话 ID：",
        "未能自动打开：可在左侧工作区列表找到它，粘贴提示词后发送。": "未能自动打开：可在左侧工作区列表找到它，粘贴提示词后发送。",
        "原会话界面尚未就绪": "原会话界面尚未就绪",
        "项目": "项目",
        "云效": "云效",
        "工作台模式": "工作台模式",
        "本地部署（Jenkins + OrbStack）": "本地部署（Jenkins + OrbStack）",
        "切换项目": "切换项目",
        "全部项目": "全部项目",
        "项目导航": "项目导航",
        "关闭工作台": "关闭工作台",
        "关闭项目工作台": "关闭项目工作台",
        "当前": "当前",
        " · 概览": " · 概览",
        "项目文档": "项目文档",
        "切换账号 / 项目": "切换账号 / 项目",
        "云效导航": "云效导航",
        "切换账号": "切换账号",
        "账号与项目设置": "账号与项目设置",
        "① 范围：是否有额外改动": "① 范围：是否有额外改动",
        "② 符合度：是否实现描述的每一点": "② 符合度：是否实现描述的每一点",
        "③ 规范：是否违反启用规范": "③ 规范：是否违反启用规范",
        "④ 质量：缺陷 / 安全 / 性能 / 风格": "④ 质量：缺陷 / 安全 / 性能 / 风格",
        "⑤ 文档：需求与文档是否需同步": "⑤ 文档：需求与文档是否需同步",
        "请先打开或选择项目": "请先打开或选择项目",
        "（当前）": "（当前）",
        "没有可用的工作区，请先在「绑定管理」解绑": "没有可用的工作区，请先在「绑定管理」解绑",
        "上一页": "上一页",
        "下一页": "下一页",
        "无": "无",
        "暂无": "暂无",
        "对话框": "对话框",
        "正在发送…": "正在发送…",
        "已记录": "已记录",
        "请至少选择一项": "请至少选择一项",
        "请先填写内容": "请先填写内容",
        "粘贴查询结果 / 日志，或填写你的补充…": "粘贴查询结果 / 日志，或填写你的补充…",
        "回答：": "回答：",
        "已回答": "已回答",
        "待你处理": "待你处理",
        "你的选择": "你的选择",
        "你的补充": "你的补充",
        "主任务已完成": "主任务已完成",
        "任务已完成": "任务已完成",
        "回答已记录，待发送": "回答已记录，待发送",
        "Agent 需要你回复": "Agent 需要你回复",
        "Agent 遇到阻塞": "Agent 遇到阻塞",
        "待你确认完成": "待你确认完成",
        "认领": "认领",
        "继续会话": "继续会话",
        "被阻塞：": "被阻塞：",
        "选择：": "选择：",
        "补充：": "补充：",
        "（依赖 ": "（依赖 ",
        "子任务": "子任务",
        "推进": "推进",
        "全部类型": "全部类型",
        "普通任务": "普通任务",
        "存在子任务": "存在子任务",
        "任务状态": "任务状态",
        "搜索主任务标题或编号": "搜索主任务标题或编号",
        "搜索主任务": "搜索主任务",
        "正在新建任务沟通会话…": "正在新建任务沟通会话…",
        "已删除的文档：可恢复或彻底删除": "已删除的文档：可恢复或彻底删除",
        "文档视图": "文档视图",
        "双文本：业务规则 + 实现链路": "双文本：业务规则 + 实现链路",
        "切换垃圾箱文档": "切换垃圾箱文档",
        "文档已恢复": "文档已恢复",
        "彻底删除文档": "彻底删除文档",
        "文档已彻底删除": "文档已彻底删除",
        "切换文档": "切换文档",
        "文档正文切换": "文档正文切换",
        "业务规则": "业务规则",
        "实现链路": "实现链路",
        "标题": "标题",
        "历史版本": "历史版本",
        "已移入垃圾箱": "已移入垃圾箱",
        "已回滚": "已回滚",
        "审核当前工作区未提交的代码改动？将新建独立审核会话，不关联任务。": "审核当前工作区未提交的代码改动？将新建独立审核会话，不关联任务。",
        "没有可发起审核的任务": "没有可发起审核的任务",
        "切换审核记录": "切换审核记录",
        "待处理": "待处理",
        "已沉淀": "已沉淀",
        "已复制：": "已复制：",
        "不可用": "不可用",
        "审核通过": "审核通过",
        "审核不通过": "审核不通过",
        "要求": "要求",
        "来源": "来源",
        "证据 / 说明": "证据 / 说明",
        "已采纳": "已采纳",
        "验收通过": "验收通过",
        "忽略意见": "忽略意见",
        "采纳规范建议": "采纳规范建议",
        "打回意见": "打回意见",
        "删除所选会话记录": "删除所选会话记录",
        "会话 ID 已复制": "会话 ID 已复制",
        "全选会话": "全选会话",
        "删除会话记录": "删除会话记录",
        "已删除": "已删除",
        "复制会话 ID：": "复制会话 ID：",
        "不稳定": "不稳定",
        "已中止": "已中止",
        "未构建": "未构建",
        "异常": "异常",
        "状态优先": "状态优先",
        "名称 A–Z": "名称 A–Z",
        "已停止": "已停止",
        "停止本机环境": "停止本机环境",
        "将同时停止 Jenkins 与 OrbStack。OrbStack 停止后本机所有容器都会停止，正在运行的部署流水线也会被中断。确定停止？": "将同时停止 Jenkins 与 OrbStack。OrbStack 停止后本机所有容器都会停止，正在运行的部署流水线也会被中断。确定停止？",
        "停止": "停止",
        "已保存并连接成功": "已保存并连接成功",
        "Jenkins 连接设置": "Jenkins 连接设置",
        "填写 Jenkins 地址与访问凭据；凭据只保存在本机，不会回显。": "填写 Jenkins 地址与访问凭据；凭据只保存在本机，不会回显。",
        "Jenkins 地址": "Jenkins 地址",
        "用户名": "用户名",
        "Jenkins 用户名": "Jenkins 用户名",
        "已保存，留空保持不变": "已保存，留空保持不变",
        "API Token 已保存；需要更换时再填写。": "API Token 已保存；需要更换时再填写。",
        "测试连接并保存": "测试连接并保存",
        "正在读取分支信息…": "正在读取分支信息…",
        "读取流水线信息失败：": "读取流水线信息失败：",
        "请选择或填写分支": "请选择或填写分支",
        "已触发运行": "已触发运行",
        "（队列 #": "（队列 #",
        "例如 master": "例如 master",
        "最近 #": "最近 #",
        "未自动读取到远程分支，请手动填写分支名（默认 ": "未自动读取到远程分支，请手动填写分支名（默认 ",
        "将部署所选分支到该流水线目标。": "将部署所选分支到该流水线目标。",
        "此流水线未配置分支参数，将按任务默认配置运行。": "此流水线未配置分支参数，将按任务默认配置运行。",
        "最近一次运行仍在进行中，完成前不能再次运行。": "最近一次运行仍在进行中，完成前不能再次运行。",
        "开始运行": "开始运行",
        "正在读取流水线": "正在读取流水线",
        "检测中…": "检测中…",
        "运行中 · 2/2": "运行中 · 2/2",
        "部分运行 · 1/2": "部分运行 · 1/2",
        "已停止 · 0/2": "已停止 · 0/2",
        "无法读取状态": "无法读取状态",
        "处理中…": "处理中…",
        "启动剩余服务": "启动剩余服务",
        "启动环境": "启动环境",
        "正在启动本地部署": "正在启动本地部署",
        "正在停止本地部署": "正在停止本地部署",
        "按状态筛选流水线": "按状态筛选流水线",
        "流水线排序": "流水线排序",
        "分支 ": "分支 ",
        "当前构建号": "当前构建号",
        "最近一次构建": "最近一次构建",
        "开始于 ": "开始于 ",
        "构建时间 ": "构建时间 ",
        "已运行 ": "已运行 ",
        "正在运行": "正在运行",
        "耗时 ": "耗时 ",
        "已在队列中": "已在队列中",
        "正在运行中": "正在运行中",
        "选择分支并运行": "选择分支并运行",
        "运行流水线 ": "运行流水线 ",
        "在 Jenkins 中打开": "在 Jenkins 中打开",
        "在 Jenkins 中打开 ": "在 Jenkins 中打开 ",
        "没有匹配的流水线": "没有匹配的流水线",
        "试试更换关键词或清除筛选条件。": "试试更换关键词或清除筛选条件。",
        "没有": "没有",
        "的流水线": "的流水线",
        "当前没有处于该状态的流水线，可以切换到其他状态查看。": "当前没有处于该状态的流水线，可以切换到其他状态查看。",
        "未找到匹配的流水线": "未找到匹配的流水线",
        "没有名称包含“": "没有名称包含“",
        "”的流水线。": "”的流水线。",
        " 条流水线": " 条流水线",
        "部署流水线卡片": "部署流水线卡片",
        "尚未配置 Jenkins 连接": "尚未配置 Jenkins 连接",
        "填写 Jenkins 地址与访问凭据后即可查看部署流水线。": "填写 Jenkins 地址与访问凭据后即可查看部署流水线。",
        "流水线读取失败": "流水线读取失败",
        "状态更新于 ": "状态更新于 ",
        "重新读取服务与流水线状态": "重新读取服务与流水线状态",
        "刷新本地部署状态": "刷新本地部署状态",
        "返回项目": "返回项目",
        "返回项目列表": "返回项目列表",
        "工作项事件": "工作项事件",
        "类型": "类型",
        "需求": "需求",
        "任意状态变更": "任意状态变更",
        "流水线事件": "流水线事件",
        "定时触发": "定时触发",
        "频率": "频率",
        "每小时": "每小时",
        "每天 02:00": "每天 02:00",
        "工作日 10:00": "工作日 10:00",
        "条件分支": "条件分支",
        "条件字段": "条件字段",
        "根因定位": "根因定位",
        "比较": "比较",
        "值": "值",
        "延时等待": "延时等待",
        "时长": "时长",
        "1 分钟": "1 分钟",
        "5 分钟": "5 分钟",
        "15 分钟": "15 分钟",
        "30 分钟": "30 分钟",
        "60 分钟": "60 分钟",
        "等待 ": "等待 ",
        "DSH 智能体": "DSH 智能体",
        "DSH 智能处理": "DSH 智能处理",
        "缺陷修复": "缺陷修复",
        "日志诊断": "日志诊断",
        "任务拆解": "任务拆解",
        "方式": "方式",
        "生成草稿": "生成草稿",
        "更新工作项": "更新工作项",
        "目标状态名": "目标状态名",
        "关": "关",
        "状态 → ": "状态 → ",
        " · 评论回写": " · 评论回写",
        "创建合并请求": "创建合并请求",
        "检查点说明": "检查点说明",
        "人工确认 MR 已创建": "人工确认 MR 已创建",
        "默认流水线": "默认流水线",
        " 分支": " 分支",
        "代码检测卡点": "代码检测卡点",
        "卡点": "卡点",
        "无阻塞": "无阻塞",
        "卡点：": "卡点：",
        "执行测试计划": "执行测试计划",
        "通过率卡点": "通过率卡点",
        "部署检查点": "部署检查点",
        "环境": "环境",
        "预发": "预发",
        "生产": "生产",
        "环境：": "环境：",
        "系统通知": "系统通知",
        "人工处理提醒": "人工处理提醒",
        "任务提醒": "任务提醒",
        "诊断结论": "诊断结论",
        "回写：": "回写：",
        "最高": "最高",
        "严重": "严重",
        "中": "中",
        "一般": "一般",
        "云效工作台尚未挂载": "云效工作台尚未挂载",
        "请确认": "请确认",
        "尚未触发": "尚未触发",
        "Web 通知不支持": "Web 通知不支持",
        "Web 通知未授权": "Web 通知未授权",
        "已提交到 Harness；是否显示横幅由系统设置决定": "已提交到 Harness；是否显示横幅由系统设置决定",
        "已提交给 Web 通知": "已提交给 Web 通知",
        "Web 通知调用失败": "Web 通知调用失败",
        "正在提交": "正在提交",
        "Harness 桌面提醒已提交": "Harness 桌面提醒已提交",
        "Harness 桌面提醒不可用": "Harness 桌面提醒不可用",
        "Harness 桌面提醒失败（": "Harness 桌面提醒失败（",
        "已提交给系统原生通知": "已提交给系统原生通知",
        "原生通知失败；": "原生通知失败；",
        "缺少令牌": "缺少令牌",
        "云": "云",
        "项目 ": "项目 ",
        "未选择项目": "未选择项目",
        "设为当前": "设为当前",
        "从云效刷新": "从云效刷新",
        "项目按账号和组织分别读取。": "项目按账号和组织分别读取。",
        "选择一个项目": "选择一个项目",
        "点击右侧按钮读取项目": "点击右侧按钮读取项目",
        "设为当前项目": "设为当前项目",
        "请选择项目": "请选择项目",
        "已切换到“": "已切换到“",
        "尚未选择项目。选择后，缺陷与流水线页面会自动使用该项目上下文。": "尚未选择项目。选择后，缺陷与流水线页面会自动使用该项目上下文。",
        "工作区绑定按账号和项目分别保存。": "工作区绑定按账号和项目分别保存。",
        "重新选择工作区": "重新选择工作区",
        "尚未读取工作区列表": "尚未读取工作区列表",
        "保存绑定": "保存绑定",
        "请选择要绑定的 DSH 工作区": "请选择要绑定的 DSH 工作区",
        "已绑定 DSH 工作区": "已绑定 DSH 工作区",
        "解除绑定": "解除绑定",
        "已解除工作区绑定": "已解除工作区绑定",
        "工作区列表读取失败：": "工作区列表读取失败：",
        "未绑定。绑定后可在缺陷列表或详情点击“草稿”“处理”，把缺陷转为该工作区新会话的草稿，或直接发送。": "未绑定。绑定后可在缺陷列表或详情点击“草稿”“处理”，把缺陷转为该工作区新会话的草稿，或直接发送。",
        "尚未选择账号": "尚未选择账号",
        " 个账号": " 个账号",
        "新增账号后填写令牌": "新增账号后填写令牌",
        "已选择": "已选择",
        "未选择": "未选择",
        "在下方选择项目": "在下方选择项目",
        "每 ": "每 ",
        " 分钟检查": " 分钟检查",
        "在“工作项”页配置": "在“工作项”页配置",
        " 个 · 点击卡片切换当前账号": " 个 · 点击卡片切换当前账号",
        "0 个": "0 个",
        "还没有云效账号": "还没有云效账号",
        "新增账号后即可读取项目、缺陷和流水线。": "新增账号后即可读取项目、缺陷和流水线。",
        "新增账号": "新增账号",
        "缺陷通知已开启": "缺陷通知已开启",
        "缺陷通知已关闭": "缺陷通知已关闭",
        "缺陷通知设置已更新": "缺陷通知设置已更新",
        "刷新缺陷检查": "刷新缺陷检查",
        "立即刷新一次缺陷检查": "立即刷新一次缺陷检查",
        "通知配置按账号和项目分别保存。": "通知配置按账号和项目分别保存。",
        " 条未处理": " 条未处理",
        "更新时间 ": "更新时间 ",
        "尚未检查，可点击标题旁按钮刷新": "尚未检查，可点击标题旁按钮刷新",
        "开启缺陷通知": "开启缺陷通知",
        "负责人（不选择则不限制）": "负责人（不选择则不限制）",
        "缺陷通知负责人": "缺陷通知负责人",
        "查询间隔": "查询间隔",
        "缺陷通知查询间隔": "缺陷通知查询间隔",
        "编辑云效账号": "编辑云效账号",
        "例如：研发账号": "例如：研发账号",
        "云效组织 ID": "云效组织 ID",
        "留空表示不修改": "留空表示不修改",
        "个人访问令牌": "个人访问令牌",
        "用途或备注": "用途或备注",
        "账号名称 *": "账号名称 *",
        "组织 ID *": "组织 ID *",
        "个人访问令牌（留空不修改）": "个人访问令牌（留空不修改）",
        "个人访问令牌 *": "个人访问令牌 *",
        "备注": "备注",
        "账号已保存": "账号已保存",
        "删除账号“": "删除账号“",
        "”及其本地文本缓存？": "”及其本地文本缓存？",
        "账号已删除": "账号已删除",
        "删除账号": "删除账号",
        "请先配置账号": "请先配置账号",
        "云效连接失败，正在展示 ": "云效连接失败，正在展示 ",
        " 的缓存": " 的缓存",
        "已读取 ": "已读取 ",
        " 个项目": " 个项目",
        "全部缺陷": "全部缺陷",
        "按状态筛选": "按状态筛选",
        "清空状态": "清空状态",
        "按负责人筛选": "按负责人筛选",
        "清空负责人": "清空负责人",
        "暂无缺陷": "暂无缺陷",
        "可调整筛选条件后重新查询。": "可调整筛选条件后重新查询。",
        "当前状态": "当前状态",
        " 状态": " 状态",
        "优先级 ": "优先级 ",
        "创建 ": "创建 ",
        "状态选项读取失败：": "状态选项读取失败：",
        "缺陷详情": "缺陷详情",
        "当前项目尚未绑定 DSH 工作区，请先到设置页绑定": "当前项目尚未绑定 DSH 工作区，请先到设置页绑定",
        "（宿主不支持带入图片，仅带入文字）": "（宿主不支持带入图片，仅带入文字）",
        "草稿已填入绑定工作区的会话，确认后手动发送": "草稿已填入绑定工作区的会话，确认后手动发送",
        "缺陷已发送到绑定工作区的新会话": "缺陷已发送到绑定工作区的新会话",
        "会话输入框尚未就绪，请重试": "会话输入框尚未就绪，请重试",
        "新会话尚未就绪，请重试": "新会话尚未就绪，请重试",
        "未知错误": "未知错误",
        "发送失败：": "发送失败：",
        "Docker 容器环境": "Docker 容器环境",
        "查看全部": "查看全部",
        "启用的编排规则": "启用的编排规则",
        "规则驱动缺陷自动处理": "规则驱动缺陷自动处理",
        "编排页可查看": "编排页可查看",
        "可交给自愈编排": "可交给自愈编排",
        "暂无失败运行": "暂无失败运行",
        "可开工 ": "可开工 ",
        "被阻塞 ": "被阻塞 ",
        "子任务 ": "子任务 ",
        "暂无待确认 / 再次打开": "暂无待确认 / 再次打开",
        "通知未开启或读取失败": "通知未开启或读取失败",
        "最近成功": "最近成功",
        "运行记录": "运行记录",
        "旧版画布": "旧版画布",
        "规则": "规则",
        "今日完成": "今日完成",
        "需处理": "需处理",
        "宿主引擎": "宿主引擎",
        "分析完成待裁决": "分析完成待裁决",
        "成功 / 需人工 / 失败": "成功 / 需人工 / 失败",
        "失败与需人工，可重试": "失败与需人工，可重试",
        "推迟修复": "推迟修复",
        "暂不修复": "暂不修复",
        "重复缺陷": "重复缺陷",
        "无法重现": "无法重现",
        "高": "高",
        "低": "低",
        "按名称搜索流水线": "按名称搜索流水线",
      },
      "en": {
        "app.name": "Project workbench",
        "app.betterDescription": "Cross-device project management workbench",
        "nav.overview": "Overview",
        "nav.docs": "Docs",
        "nav.tasks": "Tasks",
        "nav.reviews": "Reviews",
        "nav.sessions": "Sessions",
        "nav.activity": "Activity",
        "page.overview": "Overview",
        "page.docs": "Docs",
        "page.tasks": "Tasks",
        "page.reviews": "Reviews",
        "page.sessions": "Sessions",
        "page.activity": "Activity",
        "page.deploy": "Local deploy",
        "page.deployDescription": "Local Jenkins and OrbStack environment",
        "page.projectsCount": "{count} projects",
        "mode.project": "Project",
        "mode.yunxiao": "Yunxiao",
        "mode.label": "Workbench mode",
        "deploy.label": "Local deploy",
        "deploy.title": "Local deploy (Jenkins + OrbStack)",
        "project.switch": "Switch project",
        "project.all": "All projects",
        "project.new": "New project",
        "sidebar.navigation": "Project navigation",
        "sidebar.closeShort": "Close workbench",
        "sidebar.close": "Close project workbench",
        "popmenu.pinned": "Pinned",
        "popmenu.current": "Current",
        "新建": "New",
        "审核": "Review",
        "设置": "Settings",
        "绑定工作区": "Bind workspace",
        "本地部署": "Local deploy",
        "云效工作台": "Yunxiao workbench",
        "发送": "Send",
        "查看审核": "View review",
        "执行": "Run",
        "完成": "Complete",
        "展开子任务": "Expand subtasks",
        "生成": "Generate",
        "恢复": "Restore",
        "彻底删除": "Delete permanently",
        "撰写": "Write",
        "返回": "Back",
        "展开": "Expand",
        "回滚": "Roll back",
        "审核改动": "Review changes",
        "打开会话": "Open session",
        "发起审核": "Start review",
        "采纳": "Accept",
        "重审": "Re-review",
        "通过": "Pass",
        "打回": "Send back",
        "忽略": "Ignore",
        "删除": "Delete",
        "取消选择": "Deselect",
        "清除筛选": "Clear filters",
        "刷新": "Refresh",
        "停止环境": "Stop environment",
        "全部停止": "Stop all",
        "打开 Jenkins": "Open Jenkins",
        "配置连接": "Configure connection",
        "重试": "Retry",
        "取消": "Cancel",
        "关闭": "Close",
        "保存": "Save",
        "确认": "Confirm",
        "全选": "Select all",
        "清空": "Clear",
        "开始": "Start",
        "复制": "Copy",
        "复制提示词": "Copy prompt",
        "打开": "Open",
        "还没有项目": "No projects yet",
        "还没有任务": "No tasks yet",
        "垃圾箱是空的": "Trash is empty",
        "还没有正文": "No content yet",
        "还没有审核记录": "No reviews yet",
        "还没有会话记录": "No sessions recorded yet",
        "status.task.todo": "Not started",
        "status.task.doing": "In progress",
        "status.task.reviewing": "In review",
        "status.task.review": "Awaiting acceptance",
        "status.task.done": "Done",
        "status.task.cancelled": "Cancelled",
        "status.task.blocked": "Blocked",
        "status.doc.draft": "Draft",
        "status.doc.published": "Published",
        "status.specCat.coding-style": "Coding style",
        "status.specCat.api-convention": "API conventions",
        "status.specCat.db-convention": "Database conventions",
        "status.specCat.commit": "Commit conventions",
        "status.specCat.test": "Testing conventions",
        "status.specCat.env": "Environment conventions",
        "status.specCat.preference": "Preferences",
        "status.specCat.lessons": "Lessons learned",
        "status.specCat.other": "Other",
        "status.review.requested": "Requested",
        "status.review.running": "Running",
        "status.review.passed": "Passed",
        "status.review.failed": "Failed",
        "status.review.changes_requested": "Changes requested",
        "status.review.closed": "Closed",
        "status.review.stale": "Expired",
        "status.reviewType.working-tree": "Uncommitted changes",
        "status.reviewType.sessions": "Session records",
        "status.reviewType.commit-range": "Commit range",
        "status.conformance.yes": "Yes",
        "status.conformance.partial": "Partial",
        "status.conformance.no": "No",
        "status.sev.blocker": "Blocker",
        "status.sev.major": "Major",
        "status.sev.minor": "Minor",
        "status.sev.info": "Info",
        "status.cat.scope": "Scope",
        "status.cat.conformance": "Conformance",
        "status.cat.spec-violation": "Spec violation",
        "status.cat.bug": "Bug",
        "status.cat.security": "Security",
        "status.cat.performance": "Performance",
        "status.cat.style": "Style",
        "status.cat.docs": "Docs",
        "status.exp.met": "Met",
        "status.exp.partial": "Partially met",
        "status.exp.unmet": "Not met",
        "status.exp.n/a": "N/A",
        "暂无动态": "No activity yet",
        "设备 ": "Device ",
        "工作区 ": "Workspace ",
        "未绑定": "Not bound",
        "更新 ": "Updated ",
        "还没有概览内容": "No overview content yet",
        "子任务总览": "Subtask overview",
        "平均推进": "Average progress",
        "状态分布": "Status distribution",
        "全部子任务已完成": "All subtasks completed",
        "子任务尚未开始": "No subtasks started yet",
        "最新结果": "Latest result",
        "展开全文": "Show full text",
        "已选择：": "Selected: ",
        "修改回答": "Edit answer",
        "推进 ": "Progress ",
        "任务说明": "Task description",
        "我的回答：": "My answer: ",
        "执行会话": "Execution sessions",
        "审核记录": "Review records",
        "当前筛选下没有子任务": "No subtasks match the current filter",
        "含子任务": "Has subtasks",
        "主任务": "Main task",
        "没有匹配的主任务": "No matching main tasks",
        "还没有文档": "No documents yet",
        "没有匹配的文档": "No matching documents",
        "选择一篇文档查看": "Select a document to view",
        "垃圾箱": "Trash",
        "（无正文）": "(No content)",
        "文档列表": "Documents",
        "目录": "Contents",
        "暂无内容": "No content yet",
        "还没有历史版本": "No version history yet",
        "实现链路附卷": "Implementation appendix",
        "记录": "Records",
        "符合度": "Conformance",
        "等待 agent 分析": "Waiting for agent analysis",
        "变更集快照": "Change-set snapshot",
        "五维审核结果": "Five-dimension review result",
        "未发现问题": "No issues found",
        "会话要求逐条核对": "Session requirement checklist",
        "规范建议": "Spec suggestions",
        "裁决记录": "Decision records",
        "建议：": "Suggestion: ",
        "关键决策与产出": "Key decisions and outputs",
        "关键决策": "Key decisions",
        "产出 / 下一步": "Outputs / next steps",
        "要求清单": "Requirements checklist",
        "关联审核": "Related reviews",
        "引用": "References",
        "等待空闲执行器": "Waiting for an idle executor",
        "尚未运行过": "Never run",
        "最近构建未执行": "Latest build not run",
        "暂无构建信息": "No build information",
        "显示 ": "Show ",
        "排序": "Sort",
        "本机环境": "Local environment",
        "正在检测本机服务…": "Detecting local services…",
        "本机服务控制仅支持 macOS": "Local service control is only supported on macOS",
        "部署流水线": "Deployment pipelines",
        "更新于 ": "Updated at ",
        "维护云效账号与当前项目；所有数据保存在一个 JSON 文本文件中。": "Manage Yunxiao accounts and the current project; all data is stored in a single JSON file.",
        "云效账号": "Yunxiao accounts",
        "当前项目": "Current project",
        "当前：": "Current: ",
        "当前账号": "Current account",
        "DSH 工作区绑定": "DSH workspace binding",
        "已绑定：": "Bound: ",
        "缺陷通知": "Defect notifications",
        "系统原生通知": "System notifications",
        "有新增缺陷时显示系统提醒（Windows Toast / macOS 通知中心）": "Show a system notification when new defects arrive (Windows Toast / macOS Notification Center)",
        "不选择负责人": "No assignee",
        "缺陷": "Defects",
        "实时读取云效工作项，按创建时间从新到旧排列；点击顶部统计卡可按状态快速筛选。": "Reads Yunxiao work items in real time, newest first; click a top stat card to filter by status.",
        "请选择负责人": "Select an assignee",
        "云效暂时不可用，当前为 ": "Yunxiao is temporarily unavailable; showing ",
        "请选择状态": "Select a status",
        "第 ": "# ",
        "未分配": "Unassigned",
        "描述": "Description",
        "附件": "Attachments",
        "评论（": "Comments (",
        "将以当前云效账号身份发布 · 最多 10000 字": "Posted as the current Yunxiao account · max 10,000 characters",
        "流水线": "Pipelines",
        "组织级列表，可查看代码源、运行记录和任务日志，并手动触发运行。": "Organization-level list: view sources, runs and logs, and trigger runs manually.",
        "代码源": "Source repository",
        "最近运行": "Latest run",
        "运行 #": "Run #",
        "开始 ": "Started ",
        "结束 ": "Ended ",
        "正在读取代码源与分支…": "Loading source and branches…",
        "阶段与任务": "Stages and tasks",
        "运行参数": "Run parameters",
        "正在读取…": "Loading…",
        "概览": "Overview",
        "待处理缺陷": "Pending defects",
        "来自缺陷通知的最新检查 · 共 ": "Latest defect-notification check · total ",
        "流程编排": "Flow orchestration",
        "触发：": "Trigger: ",
        "缺陷自动触发": "Auto-triggered by defects",
        "代码": "Code",
        "组织内的 Codeup 仓库；分支与合并请求按仓库查看，检测有严重问题的 MR 建议先修复再合入。": "Codeup repositories in the organization; browse branches and merge requests per repo. Fix merge requests with serious issues before merging.",
        "活跃 ": "Active ",
        "合并请求": "Merge requests",
        "分支": "Branches",
        "默认": "Default",
        "合并请求读取失败，展示 ": "Failed to load merge requests; showing ",
        "测试": "Tests",
        "组织内可见的测试计划与用例通过情况；编排里的测试卡点可按通过率决定是否继续。": "Visible test plans and case pass rates; flow test checkpoints can decide based on pass rate.",
        "失败 ": "Failed ",
        "制品": "Artifacts",
        "组织内的制品仓库；制品版本仍以云效页面为准，这里的列表用于快速确认仓库可用性。": "Artifact repositories in the organization; versions still live on Yunxiao. This list confirms repository availability.",
        "编排": "Orchestration",
        "输入处理规则后由宿主引擎自动执行：命中规则的缺陷按模式分级处理——样式/缺字段全自动修复提交，后台逻辑先析后确认，其余仅通知；结果与 MR 自动回写缺陷。": "After rules are entered, the host engine runs automatically: matched defects are handled by mode — style or missing-field defects are fixed and committed automatically; backend logic is analyzed first then confirmed; the rest only notify. Results and MRs are written back to defects.",
        "启用": "Enabled",
        "触发状态": "Trigger status",
        "模式": "Mode",
        "匹配顺序 = 规则列表顺序，首个命中的规则生效；保存时宿主会校验 MR 仓库 ID 与回写状态名。": "Match order = rule list order; the first matching rule wins. On save the host validates the MR repository ID and write-back status name.",
        "最近 ": "Recent ",
        "扫描异常：": "Scan error: ",
        "规则：": "Rule: ",
        "结论：": "Conclusion: ",
        "失败原因：": "Failure reason: ",
        "步骤": "Steps",
        "摘要：": "Summary: ",
        "根因：": "Root cause: ",
        "方案：": "Plan: ",
        "风险：": "Risk: ",
        "分支：": "Branch: ",
        "提交：": "Commit: ",
        "改动文件（": "Changed files (",
        "合并请求：": "Merge request: ",
        "结果": "Result",
        "日志（最近 ": "Log (latest ",
        "涉及：": "Involved: ",
        "暂无旧编排": "No legacy flows",
        "只读展示；这些流程的执行已由规则引擎接管，可在 Phase 2 归档删除。": "Read-only; execution is handled by the rule engine and will be archived in Phase 2.",
        "旧版画布（只读）：仅展示历史流程定义，节点与连线不可编辑；执行已由规则引擎接管。": "Legacy canvas (read-only): shows historical flow definitions only; nodes and edges are not editable; execution is handled by the rule engine.",
        "本页计数": "Page count",
        "更多操作": "More actions",
        "继续": "Continue",
        "待确认": "Pending confirmation",
        "进行中": "In progress",
        " 条": " items",
        "文档": "Documents",
        "状态": "Status",
        "再次打开": "Reopened",
        "图片": "Image",
        "已过期": "Expired",
        "成功": "Success",
        "运行中": "Running",
        "云效动作": "Yunxiao action",
        "处理中": "Processing",
        "任务": "Tasks",
        "审核中": "In review",
        "已完成": "Completed",
        "无法自动打开，请在左侧工作区列表点击该会话": "Cannot open automatically; click the session in the workspace list",
        "全部": "All",
        "审核已在进行中": "A review is already in progress",
        "运行流水线": "Run pipeline",
        "本页 ": "This page ",
        "草稿": "Draft",
        "已绑定": "Bound",
        "重开": "Reopen",
        "无法自动打开审核会话，请在左侧工作区列表点击该会话": "Cannot open the review session automatically; click it in the workspace list",
        "失败": "Failed",
        "新增 ": "New ",
        "请先选择项目": "Select a project first",
        "未命名缺陷": "Untitled defect",
        "读取失败": "Failed to load",
        "待开始": "Not started",
        "已取消": "Cancelled",
        "已打回": "Sent back",
        "阻塞": "Blocked",
        "请求失败（HTTP ": "Request failed (HTTP ",
        "绑定管理": "Bindings",
        "正在新建审核会话…": "Creating a review session…",
        "收起": "Collapse",
        "查看会话": "View session",
        "标记待审核": "Mark for review",
        "处理": "Process",
        "移入垃圾箱": "Move to trash",
        "当前工作区未提交代码（不关联任务）": "Current workspace uncommitted changes (not linked to a task)",
        "排队中": "Queued",
        "状态未知": "Unknown status",
        "启动中…": "Starting…",
        "停止中…": "Stopping…",
        "部署分支": "Deploy branch",
        "未命名流水线": "Untitled pipeline",
        "暂无流水线": "No pipelines yet",
        "触发器": "Trigger",
        "优先级": "Priority",
        "测试计划": "Test plans",
        "未命名编排": "Untitled flow",
        "云效缺陷提醒": "Yunxiao defect alert",
        "请先选择账号": "Select an account first",
        " 分钟": " min",
        "负责人": "Assignee",
        "详情": "Details",
        "正在读取": "Loading",
        "会话服务尚未就绪，请重启页面后重试": "Session service is not ready; reload the page and try again",
        "暂无运行": "No runs yet",
        " 等": " etc.",
        "会话": "Sessions",
        "动态": "Activity",
        "新建项目": "New project",
        "固定": "Pinned",
        "待验收": "Awaiting acceptance",
        "被阻塞": "Blocked",
        "已发布": "Published",
        "编码规范": "Coding style",
        "接口约定": "API conventions",
        "库表约定": "Database conventions",
        "提交规范": "Commit conventions",
        "测试规范": "Testing conventions",
        "环境约定": "Environment conventions",
        "习惯偏好": "Preferences",
        "踩坑记录": "Lessons learned",
        "其他": "Other",
        "已发起": "Requested",
        "不通过": "Failed",
        "已关闭": "Closed",
        "未提交代码": "Uncommitted changes",
        "按会话记录": "Session records",
        "提交范围": "Commit range",
        "符合": "Yes",
        "部分符合": "Partial",
        "不符合": "No",
        "主要": "Major",
        "次要": "Minor",
        "提示": "Info",
        "范围": "Scope",
        "规范": "Spec",
        "安全": "Security",
        "性能": "Performance",
        "风格": "Style",
        "满足": "Met",
        "部分满足": "Partially met",
        "未满足": "Not met",
        "不适用": "N/A",
        "新增云效账号": "Add Yunxiao account",
        "大屏显示": "Fullscreen",
        "绑定本机工作区": "Bind local workspace",
        "项目设置": "Project settings",
        "已保存": "Saved",
        "删除项目": "Delete project",
        "已复制": "Copied",
        "正在新建会话…": "Creating a session…",
        "修改": "Edit",
        "阻塞：": "Blocked: ",
        "已发送": "Sent",
        "更新": "Updated",
        "提交": "Submit",
        "全部状态": "All statuses",
        "任务类型": "Task type",
        "编号": "ID",
        "操作": "Actions",
        "搜索文档标题": "Search document titles",
        "基本信息": "Basic info",
        "复制指令": "Copy command",
        "已修复": "Fixed",
        "已忽略": "Ignored",
        "清空会话记录": "Clear session records",
        "未运行": "Not run",
        "已有启停操作正在进行中，请稍候": "A start/stop operation is in progress; please wait",
        "运行": "Run",
        "当前 Jenkins 中没有可部署的任务。": "No deployable jobs in Jenkins.",
        "搜索流水线": "Search pipelines",
        "清除搜索": "Clear search",
        "事件": "Events",
        "待确认 / 再次打开": "Pending / reopened",
        "控制": "Control",
        "直接发送": "Send directly",
        "评论回写": "Comment write-back",
        "开": "On",
        "自动": "Automatic",
        "0 个严重问题": "0 serious issues",
        "日常": "Daily",
        "通知": "Notifications",
        "内容模板": "Content template",
        "验收提醒": "Acceptance reminder",
        "处理摘要": "Summary",
        "未确认": "Unconfirmed",
        "重新打开": "Reopen",
        "当前 ": "Current ",
        "令牌已配置": "Token configured",
        "共 ": "Total ",
        "DSH 工作区": "DSH workspace",
        "绑定后可一键处理缺陷": "Bind a workspace to process defects in one click",
        "已开启": "On",
        "未开启": "Off",
        "编辑": "Edit",
        "选择要绑定的 DSH 工作区": "Select a DSH workspace to bind",
        "刷新工作区列表": "Refresh workspace list",
        "可开工": "Ready to start",
        "未关闭审核": "Open reviews",
        "会话纪要": "Session records",
        "子任务推进": "Subtask progress",
        "主流程": "Main flow",
        "概览文档": "Overview",
        "任务执行": "Task execution",
        "审核验收": "Review & acceptance",
        "下一步「任务执行」": "Next: Task execution",
        "背景": "Background",
        "目标": "Goal",
        "功能清单": "Feature list",
        "术语": "Glossary",
        "里程碑计划": "Milestones",
        "最近动态": "Recent activity",
        "无法自动打开上次执行会话，请在左侧工作区列表点击该会话": "Cannot reopen the previous execution session; click it in the workspace list",
        "无法自动打开原执行会话，请在左侧工作区列表打开后手动发送": "Cannot open the original execution session; open it in the workspace list and send manually",
        " 的缓存。": " cache.",
        " 个缺陷需修复": " defect(s) to fix",
        "检查失败：": "Check failed: ",
        "其他状态": "Other statuses",
        "修改 ": "Edit ",
        "未知状态": "Unknown status",
        "缺陷状态已更新": "Defect status updated",
        "创建人": "Creator",
        "最近修改人": "Last modified by",
        "迭代": "Iteration",
        "更新时间": "Updated",
        "发布评论": "Post comment",
        "下载": "Download",
        "该附件缺少下载地址": "This attachment has no download URL",
        "云效未返回可用的附件下载地址": "Yunxiao did not return a usable attachment URL",
        "全部流水线": "All pipelines",
        "最近失败": "Recent failures",
        "关键词": "Keyword",
        "查询": "Search",
        "暂无运行记录": "No runs yet",
        "运行分支": "Branch",
        "留空使用流水线默认分支": "Leave empty for the pipeline default branch",
        "未知": "Unknown",
        "没有旧版画布编排": "No legacy canvas flows",
        "已启用": "Enabled",
        "未命名测试计划": "Untitled test plan",
        "未命名制品库": "Untitled artifact repository",
        "需人工": "Needs manual handling",
        "跟随当前账号与项目": "Use current account and project",
        "启用规则": "Enable rule",
        "引擎不可用": "Engine unavailable",
        "保存失败：": "Save failed: ",
        "（不变更）": "(Unchanged)",
        "规则名称": "Rule name",
        "试运行匹配": "Test match",
        " 秒": " s",
        "✓ 批准并修复": "✓ Approve and fix",
        "✍ 转人工": "✍ Hand off",
        "✕ 忽略": "✕ Ignore",
        "当前环境不支持写入图片剪贴板，请改用下载": "This environment cannot write images to the clipboard; use download instead",
        "图片预览": "Image preview",
        "复制图片": "Copy image",
        "项目操作": "Project actions",
        "设备": "Device",
        "工作区": "Workspace",
        "解绑": "Unbind",
        "已解绑": "Unbound",
        "绑定于 ": "Bound at ",
        "暂无绑定": "No bindings",
        "项目代号": "Project code",
        "项目名称": "Project name",
        "绑定本机工作区（可选）": "Bind local workspace (optional)",
        "暂不绑定": "Not now",
        "项目已创建": "Project created",
        "项目已删除": "Project deleted",
        "（无描述）": "(No description)",
        "提示词": "Prompt",
        "手动发起会话": "Start session manually",
        "会话已创建": "Session created",
        "选择文档": "Select documents",
        "请至少勾选一篇文档": "Select at least one document",
        "请至少选择一篇文档": "Select at least one document",
        "会话 ID：": "Session ID: ",
        "未能自动打开：可在左侧工作区列表找到它，粘贴提示词后发送。": "Could not open automatically: find it in the workspace list, paste the prompt and send.",
        "原会话界面尚未就绪": "The original session UI is not ready yet",
        "项目": "Project",
        "云效": "Yunxiao",
        "工作台模式": "Workbench mode",
        "本地部署（Jenkins + OrbStack）": "Local deploy (Jenkins + OrbStack)",
        "切换项目": "Switch project",
        "全部项目": "All projects",
        "项目导航": "Project navigation",
        "关闭工作台": "Close workbench",
        "关闭项目工作台": "Close project workbench",
        "当前": "Current",
        " · 概览": " · Overview",
        "项目文档": "Project documents",
        "切换账号 / 项目": "Switch account / project",
        "云效导航": "Yunxiao navigation",
        "切换账号": "Switch account",
        "账号与项目设置": "Account and project settings",
        "① 范围：是否有额外改动": "① Scope: any extra changes",
        "② 符合度：是否实现描述的每一点": "② Conformance: every point implemented",
        "③ 规范：是否违反启用规范": "③ Specs: enabled rules violated",
        "④ 质量：缺陷 / 安全 / 性能 / 风格": "④ Quality: bugs / security / performance / style",
        "⑤ 文档：需求与文档是否需同步": "⑤ Docs: do requirements and docs need syncing",
        "请先打开或选择项目": "Open or select a project first",
        "（当前）": "(current)",
        "没有可用的工作区，请先在「绑定管理」解绑": "No workspace available; unbind one in Bindings first",
        "上一页": "Previous",
        "下一页": "Next",
        "无": "None",
        "暂无": "None yet",
        "对话框": "Dialog",
        "正在发送…": "Sending…",
        "已记录": "Saved",
        "请至少选择一项": "Select at least one item",
        "请先填写内容": "Please enter some content first",
        "粘贴查询结果 / 日志，或填写你的补充…": "Paste query results / logs, or add your notes…",
        "回答：": "Answer: ",
        "已回答": "Answered",
        "待你处理": "Needs your action",
        "你的选择": "Your choice",
        "你的补充": "Your notes",
        "主任务已完成": "Main task completed",
        "任务已完成": "Task completed",
        "回答已记录，待发送": "Answers saved, pending send",
        "Agent 需要你回复": "Agent needs your reply",
        "Agent 遇到阻塞": "Agent is blocked",
        "待你确认完成": "Ready for your acceptance",
        "认领": "Claim",
        "继续会话": "Continue session",
        "被阻塞：": "Blocked: ",
        "选择：": "Choice: ",
        "补充：": "Notes: ",
        "（依赖 ": "(depends on ",
        "子任务": "Subtasks",
        "推进": "Progress",
        "全部类型": "All types",
        "普通任务": "Plain tasks",
        "存在子任务": "Has subtasks",
        "任务状态": "Task status",
        "搜索主任务标题或编号": "Search main task title or code",
        "搜索主任务": "Search main tasks",
        "正在新建任务沟通会话…": "Creating task discussion session…",
        "已删除的文档：可恢复或彻底删除": "Deleted documents: restore or permanently delete",
        "文档视图": "Document views",
        "双文本：业务规则 + 实现链路": "Dual text: business rules + implementation appendix",
        "切换垃圾箱文档": "Switch trash document",
        "文档已恢复": "Document restored",
        "彻底删除文档": "Permanently delete document",
        "文档已彻底删除": "Document permanently deleted",
        "切换文档": "Switch document",
        "文档正文切换": "Switch document body",
        "业务规则": "Business rules",
        "实现链路": "Implementation appendix",
        "标题": "Title",
        "历史版本": "Version history",
        "已移入垃圾箱": "Moved to trash",
        "已回滚": "Rolled back",
        "审核当前工作区未提交的代码改动？将新建独立审核会话，不关联任务。": "Review the uncommitted code changes in the current workspace? A separate review session will be created, not linked to a task.",
        "没有可发起审核的任务": "No task available to review",
        "切换审核记录": "Switch review record",
        "待处理": "Open",
        "已沉淀": "Applied",
        "已复制：": "Copied: ",
        "不可用": "Unavailable",
        "审核通过": "Review passed",
        "审核不通过": "Review failed",
        "要求": "Requirement",
        "来源": "Source",
        "证据 / 说明": "Evidence / notes",
        "已采纳": "Adopted",
        "验收通过": "Acceptance passed",
        "忽略意见": "Ignore finding",
        "采纳规范建议": "Adopt spec suggestion",
        "打回意见": "Send back finding",
        "删除所选会话记录": "Delete selected session records",
        "会话 ID 已复制": "Session ID copied",
        "全选会话": "Select all sessions",
        "删除会话记录": "Delete session record",
        "已删除": "Deleted",
        "复制会话 ID：": "Copy session ID: ",
        "不稳定": "Unstable",
        "已中止": "Aborted",
        "未构建": "Not built",
        "异常": "Unstable",
        "状态优先": "Status first",
        "名称 A–Z": "Name A–Z",
        "已停止": "Stopped",
        "停止本机环境": "Stop local environment",
        "将同时停止 Jenkins 与 OrbStack。OrbStack 停止后本机所有容器都会停止，正在运行的部署流水线也会被中断。确定停止？": "This stops Jenkins and OrbStack. All local containers stop and running deployment pipelines are interrupted. Stop now?",
        "停止": "Stop",
        "已保存并连接成功": "Saved and connected",
        "Jenkins 连接设置": "Jenkins connection",
        "填写 Jenkins 地址与访问凭据；凭据只保存在本机，不会回显。": "Enter the Jenkins URL and credentials; credentials are stored locally and never shown again.",
        "Jenkins 地址": "Jenkins URL",
        "用户名": "Username",
        "Jenkins 用户名": "Jenkins username",
        "已保存，留空保持不变": "Saved; leave blank to keep unchanged",
        "API Token 已保存；需要更换时再填写。": "API token saved; enter a new one to replace it.",
        "测试连接并保存": "Test connection and save",
        "正在读取分支信息…": "Reading branches…",
        "读取流水线信息失败：": "Failed to load pipeline info: ",
        "请选择或填写分支": "Select or enter a branch",
        "已触发运行": "Run started",
        "（队列 #": "(queue #",
        "例如 master": "e.g. master",
        "最近 #": "Latest #",
        "未自动读取到远程分支，请手动填写分支名（默认 ": "No remote branches found; enter a branch name manually (default ",
        "将部署所选分支到该流水线目标。": "The selected branch will be deployed to this pipeline target.",
        "此流水线未配置分支参数，将按任务默认配置运行。": "This pipeline has no branch parameter; it will run with the job defaults.",
        "最近一次运行仍在进行中，完成前不能再次运行。": "The latest run is still in progress; wait until it finishes.",
        "开始运行": "Start run",
        "正在读取流水线": "Loading pipelines",
        "检测中…": "Checking…",
        "运行中 · 2/2": "Running · 2/2",
        "部分运行 · 1/2": "Partially running · 1/2",
        "已停止 · 0/2": "Stopped · 0/2",
        "无法读取状态": "Cannot read status",
        "处理中…": "Working…",
        "启动剩余服务": "Start remaining services",
        "启动环境": "Start environment",
        "正在启动本地部署": "Starting local deployment",
        "正在停止本地部署": "Stopping local deployment",
        "按状态筛选流水线": "Filter pipelines by status",
        "流水线排序": "Sort pipelines",
        "分支 ": "Branch ",
        "当前构建号": "Current build",
        "最近一次构建": "Latest build",
        "开始于 ": "Started at ",
        "构建时间 ": "Build time ",
        "已运行 ": "Running for ",
        "正在运行": "Running",
        "耗时 ": "Duration ",
        "已在队列中": "Queued",
        "正在运行中": "Running",
        "选择分支并运行": "Choose a branch and run",
        "运行流水线 ": "Run pipeline ",
        "在 Jenkins 中打开": "Open in Jenkins",
        "在 Jenkins 中打开 ": "Open in Jenkins ",
        "没有匹配的流水线": "No matching pipelines",
        "试试更换关键词或清除筛选条件。": "Try another keyword or clear the filters.",
        "没有": "No",
        "的流水线": "pipelines",
        "当前没有处于该状态的流水线，可以切换到其他状态查看。": "No pipeline is in this status; try another status.",
        "未找到匹配的流水线": "No pipelines found",
        "没有名称包含“": "No pipeline name contains “",
        "”的流水线。": "”.",
        " 条流水线": " pipelines",
        "部署流水线卡片": "Deployment pipeline cards",
        "尚未配置 Jenkins 连接": "Jenkins connection not configured",
        "填写 Jenkins 地址与访问凭据后即可查看部署流水线。": "Enter the Jenkins URL and credentials to view deployment pipelines.",
        "流水线读取失败": "Failed to load pipelines",
        "状态更新于 ": "Status updated at ",
        "重新读取服务与流水线状态": "Reload service and pipeline status",
        "刷新本地部署状态": "Refresh local deploy status",
        "返回项目": "Back to project",
        "返回项目列表": "Back to projects",
        "工作项事件": "Work item events",
        "类型": "Type",
        "需求": "Requirement",
        "任意状态变更": "Any status change",
        "流水线事件": "Pipeline events",
        "定时触发": "Scheduled trigger",
        "频率": "Frequency",
        "每小时": "Hourly",
        "每天 02:00": "Daily at 02:00",
        "工作日 10:00": "Weekdays at 10:00",
        "条件分支": "Condition branch",
        "条件字段": "Condition field",
        "根因定位": "Root cause",
        "比较": "Operator",
        "值": "Value",
        "延时等待": "Delay",
        "时长": "Duration",
        "1 分钟": "1 minute",
        "5 分钟": "5 minutes",
        "15 分钟": "15 minutes",
        "30 分钟": "30 minutes",
        "60 分钟": "60 minutes",
        "等待 ": "Wait ",
        "DSH 智能体": "DSH agent",
        "DSH 智能处理": "DSH smart handling",
        "缺陷修复": "Defect fix",
        "日志诊断": "Log diagnosis",
        "任务拆解": "Task breakdown",
        "方式": "Mode",
        "生成草稿": "Generate draft",
        "更新工作项": "Update work item",
        "目标状态名": "Target status",
        "关": "Off",
        "状态 → ": "Status → ",
        " · 评论回写": " · Comment writeback",
        "创建合并请求": "Create merge request",
        "检查点说明": "Checkpoint notes",
        "人工确认 MR 已创建": "Manually confirm MR created",
        "默认流水线": "Default pipeline",
        " 分支": " branch",
        "代码检测卡点": "Code check checkpoint",
        "卡点": "Checkpoint",
        "无阻塞": "No blockers",
        "卡点：": "Checkpoint: ",
        "执行测试计划": "Run test plan",
        "通过率卡点": "Pass-rate checkpoint",
        "部署检查点": "Deploy checkpoint",
        "环境": "Environment",
        "预发": "Staging",
        "生产": "Production",
        "环境：": "Environment: ",
        "系统通知": "System notification",
        "人工处理提醒": "Manual action reminder",
        "任务提醒": "Task reminder",
        "诊断结论": "Diagnosis summary",
        "回写：": "Writeback: ",
        "最高": "Highest",
        "严重": "Critical",
        "中": "Medium",
        "一般": "Normal",
        "云效工作台尚未挂载": "Yunxiao workbench is not mounted",
        "请确认": "Please confirm",
        "尚未触发": "Not triggered yet",
        "Web 通知不支持": "Web notifications unsupported",
        "Web 通知未授权": "Web notification permission denied",
        "已提交到 Harness；是否显示横幅由系统设置决定": "Submitted to Harness; banner visibility depends on system settings",
        "已提交给 Web 通知": "Sent to web notifications",
        "Web 通知调用失败": "Web notification failed",
        "正在提交": "Submitting",
        "Harness 桌面提醒已提交": "Harness desktop reminder submitted",
        "Harness 桌面提醒不可用": "Harness desktop reminder unavailable",
        "Harness 桌面提醒失败（": "Harness desktop reminder failed (",
        "已提交给系统原生通知": "Sent as system notification",
        "原生通知失败；": "Native notification failed; ",
        "缺少令牌": "Missing token",
        "云": "Yunxiao",
        "项目 ": "Project ",
        "未选择项目": "No project selected",
        "设为当前": "Set current",
        "从云效刷新": "Refresh from Yunxiao",
        "项目按账号和组织分别读取。": "Projects are read per account and organization.",
        "选择一个项目": "Select a project",
        "点击右侧按钮读取项目": "Click the button to load projects",
        "设为当前项目": "Set current project",
        "请选择项目": "Select a project",
        "已切换到“": "Switched to “",
        "尚未选择项目。选择后，缺陷与流水线页面会自动使用该项目上下文。": "No project selected. After selecting one, defects and pipelines will use it automatically.",
        "工作区绑定按账号和项目分别保存。": "Workspace bindings are saved per account and project.",
        "重新选择工作区": "Choose another workspace",
        "尚未读取工作区列表": "Workspace list not loaded",
        "保存绑定": "Save binding",
        "请选择要绑定的 DSH 工作区": "Select a DSH workspace to bind",
        "已绑定 DSH 工作区": "DSH workspace bound",
        "解除绑定": "Unbind",
        "已解除工作区绑定": "Workspace unbound",
        "工作区列表读取失败：": "Failed to load workspaces: ",
        "未绑定。绑定后可在缺陷列表或详情点击“草稿”“处理”，把缺陷转为该工作区新会话的草稿，或直接发送。": "Not bound. After binding, click “Draft” or “Handle” on a defect to turn it into a draft or send it directly to the bound workspace.",
        "尚未选择账号": "No account selected",
        " 个账号": " accounts",
        "新增账号后填写令牌": "Add an account to configure its token",
        "已选择": "Selected",
        "未选择": "Not selected",
        "在下方选择项目": "Select a project below",
        "每 ": "Every ",
        " 分钟检查": " minutes",
        "在“工作项”页配置": "Configure on the Defects page",
        " 个 · 点击卡片切换当前账号": " · click a card to switch the current account",
        "0 个": "0",
        "还没有云效账号": "No Yunxiao accounts yet",
        "新增账号后即可读取项目、缺陷和流水线。": "Add an account to read projects, defects and pipelines.",
        "新增账号": "Add account",
        "缺陷通知已开启": "Defect notifications enabled",
        "缺陷通知已关闭": "Defect notifications disabled",
        "缺陷通知设置已更新": "Notification settings updated",
        "刷新缺陷检查": "Refresh defect check",
        "立即刷新一次缺陷检查": "Run a defect check now",
        "通知配置按账号和项目分别保存。": "Notification settings are saved per account and project.",
        " 条未处理": " open",
        "更新时间 ": "Updated at ",
        "尚未检查，可点击标题旁按钮刷新": "Not checked yet; click the button next to the title to refresh",
        "开启缺陷通知": "Enable defect notifications",
        "负责人（不选择则不限制）": "Assignee (optional)",
        "缺陷通知负责人": "Defect notification assignee",
        "查询间隔": "Check interval",
        "缺陷通知查询间隔": "Defect notification interval",
        "编辑云效账号": "Edit Yunxiao account",
        "例如：研发账号": "e.g. R&D account",
        "云效组织 ID": "Yunxiao organization ID",
        "留空表示不修改": "Leave blank to keep unchanged",
        "个人访问令牌": "Personal access token",
        "用途或备注": "Purpose or notes",
        "账号名称 *": "Account name *",
        "组织 ID *": "Organization ID *",
        "个人访问令牌（留空不修改）": "Personal access token (leave blank to keep)",
        "个人访问令牌 *": "Personal access token *",
        "备注": "Notes",
        "账号已保存": "Account saved",
        "删除账号“": "Delete account “",
        "”及其本地文本缓存？": "” and its local text cache?",
        "账号已删除": "Account deleted",
        "删除账号": "Delete account",
        "请先配置账号": "Configure an account first",
        "云效连接失败，正在展示 ": "Yunxiao connection failed; showing cache from ",
        " 的缓存": "",
        "已读取 ": "Loaded ",
        " 个项目": " projects",
        "全部缺陷": "All defects",
        "按状态筛选": "Filter by status",
        "清空状态": "Clear status",
        "按负责人筛选": "Filter by assignee",
        "清空负责人": "Clear assignee",
        "暂无缺陷": "No defects",
        "可调整筛选条件后重新查询。": "Adjust the filters and query again.",
        "当前状态": "Current status",
        " 状态": " status",
        "优先级 ": "Priority ",
        "创建 ": "Created ",
        "状态选项读取失败：": "Failed to load status options: ",
        "缺陷详情": "Defect details",
        "当前项目尚未绑定 DSH 工作区，请先到设置页绑定": "The current project has no DSH workspace bound; bind one in Settings first",
        "（宿主不支持带入图片，仅带入文字）": "(The host cannot bring images; text only)",
        "草稿已填入绑定工作区的会话，确认后手动发送": "Draft filled into the bound workspace session; review and send manually",
        "缺陷已发送到绑定工作区的新会话": "Defect sent to a new session in the bound workspace",
        "会话输入框尚未就绪，请重试": "Session input is not ready; try again",
        "新会话尚未就绪，请重试": "New session is not ready; try again",
        "未知错误": "Unknown error",
        "发送失败：": "Send failed: ",
        "Docker 容器环境": "Docker container environment",
        "查看全部": "View all",
        "启用的编排规则": "Enabled flow rules",
        "规则驱动缺陷自动处理": "Rules drive automatic defect handling",
        "编排页可查看": "See the Orchestration page",
        "可交给自愈编排": "Can be handled by self-healing flows",
        "暂无失败运行": "No failed runs",
        "可开工 ": "Ready to start ",
        "被阻塞 ": "Blocked ",
        "子任务 ": "Subtasks ",
        "暂无待确认 / 再次打开": "No pending or reopened defects",
        "通知未开启或读取失败": "Notifications off or load failed",
        "最近成功": "Recent successes",
        "运行记录": "Run history",
        "旧版画布": "Legacy canvas",
        "规则": "Rules",
        "今日完成": "Completed today",
        "需处理": "Needs attention",
        "宿主引擎": "Host engine",
        "分析完成待裁决": "Analysis complete; awaiting decision",
        "成功 / 需人工 / 失败": "Success / Needs manual / Failed",
        "失败与需人工，可重试": "Failed or needs manual; can retry",
        "推迟修复": "Defer fix",
        "暂不修复": "Won't fix",
        "重复缺陷": "Duplicate defect",
        "无法重现": "Cannot reproduce",
        "高": "High",
        "低": "Low",
        "按名称搜索流水线": "Search pipelines by name",
      }
    };
    let localeT = null;
    let localeId = null;
    function tr(key, params) {
      if (localeT) {
        const text = localeT(key, params);
        if (text !== key) return text;
      }
      const template = LOCALE_DICTS.zh[key] || key;
      if (!params) return template;
      return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
    }
    // 动态拼接文案（模板）的英文翻译规则：仅当 trText 未命中精确词典且当前 locale 非中文时使用。
    const TR_TEXT_RULES = [
      [/^项目文档 (.+)（引用，正文由 agent 按需读取）$/, "Project document $1 (reference; the body is read by the agent on demand)"],
      [/^删除项目「(.+)」？有未完成任务时无法删除。$/, "Delete project \"$1\"? Projects with unfinished tasks cannot be deleted."],
      [/^项目操作（(.+)）$/, "Project actions ($1)"],
      [/^在左侧工作区「(.+)」新建会话，粘贴提示词后发送。$/, "Create a new session in workspace \"$1\" on the left, paste the prompt and send."],
      [/^已选 (\d+) \/ (\d+) 篇$/, "$1 of $2 selected"],
      [/^开始（(\d+) 篇）$/, "Start ($1)"],
      [/^正在新建文档会话（(.+)）…$/, "Creating a document session ($1)…"],
      [/^概览 (\d+) · 其他 (\d+)$/, "Overview $1 · Other $2"],
      [/^子任务 (\d+) · 已完成 (\d+)$/, "Subtasks $1 · Completed $2"],
      [/^被阻塞 (\d+)$/, "Blocked $1"],
      [/^共 (\d+) · 已完成 (\d+)$/, "Total $1 · Completed $2"],
      [/^子任务 (\d+)\/(\d+) · (\d+)%$/, "Subtasks $1/$2 · $3%"],
      [/^查看全部 (\d+) 个$/, "View all $1"],
      [/^全部子任务平均推进 (\d+)%$/, "Average subtask progress $1%"],
      [/^平均推进 (\d+)%$/, "Average progress $1%"],
      [/^待你选择 (\d+)$/, "$1 choice(s) for you"],
      [/^待你提供 (\d+)$/, "$1 input(s) for you"],
      [/^正在新建审核会话（(.+)）…$/, "Creating a review session ($1)…"],
      [/^正在新建执行会话继续 (.+)…$/, "Creating an execution session to continue $1…"],
      [/^已记录，还有 (\d+) 项$/, "Saved; $1 item(s) remaining"],
      [/^需要你选择（(\d+)）$/, "Your choices ($1)"],
      [/^需要你提供（(\d+)）$/, "Your input ($1)"],
      [/^主任务 · (\d+) 个子任务待验收$/, "Main task · $1 subtask(s) awaiting acceptance"],
      [/^主任务 · (\d+) 个子任务$/, "Main task · $1 subtask(s)"],
      [/^需要你处理 · (.+)$/, "Needs your attention · $1"],
      [/^审核中 · (.+)$/, "In review · $1"],
      [/^正在新建执行会话（(.+)）…$/, "Creating an execution session ($1)…"],
      [/^平均推进 (\d+)% · (\d+)\/(\d+) 已完成$/, "Average progress $1% · $2/$3 completed"],
      [/^所属主任务 (.+) · (.+)$/, "Main task $1 · $2"],
      [/^历史交接（(\d+)）$/, "Previous handoffs ($1)"],
      [/^子任务（(\d+)）· 平均推进 (\d+)%$/, "Subtasks ($1) · average progress $2%"],
      [/^删除于 (.+)$/, "Deleted at $1"],
      [/^垃圾箱 · (\d+) 篇$/, "Trash · $1 document(s)"],
      [/^已删除 · (.+)$/, "Deleted · $1"],
      [/^更新 (.+) · v(\d+)$/, "Updated $1 · v$2"],
      [/^彻底删除「(.+)」？正文与历史版本都无法恢复。$/, "Permanently delete \"$1\"? Its content and version history cannot be recovered."],
      [/^切换文档 · (\d+) 篇$/, "Switch document · $1"],
      [/^本文目录（(\d+) 节）$/, "Contents ($1 sections)"],
      [/^本文目录 · (\d+) 节$/, "Contents · $1 sections"],
      [/^将「(.+)」移入垃圾箱？之后可恢复。$/, "Move \"$1\" to trash? You can restore it later."],
      [/^版本历史 · (\d+) 次留档$/, "Version history · $1 snapshots"],
      [/^回滚到 r(\d+)？当前内容会先自动留档。$/, "Roll back to r$1? Current content will be archived first."],
      [/^未找到 (.+)$/, "Not found: $1"],
      [/^切换审核记录 · (\d+) 条$/, "Switch review · $1"],
      [/^删除本项目全部 (\d+) 条会话纪要？不影响 DSH 会话、任务与审核记录。$/, "Delete all $1 session record(s) of this project? DSH sessions, tasks and reviews are unaffected."],
      [/^已删除 (\d+) 条$/, "Deleted $1 item(s)"],
      [/^删除所选的 (\d+) 条会话纪要？不影响 DSH 会话、任务与审核记录。$/, "Delete the $1 selected session record(s)? DSH sessions, tasks and reviews are unaffected."],
      [/^共 (\d+) 条$/, "Total $1"],
      [/^审核 \((\d+)\)$/, "Review ($1)"],
      [/^勾选会话「(.+)」$/, "Select session \"$1\""],
      [/^删除「(.+)」的会话纪要？不影响 DSH 会话、任务与审核记录。$/, "Delete the session record for \"$1\"? DSH sessions, tasks and reviews are unaffected."],
      [/^更多操作（(.+)）$/, "More actions ($1)"],
      [/^打回 (.+)$/, "Send back $1"],
      [/^文档（(\d+)）$/, "Documents ($1)"],
      [/^文档（(\d+)）· 匹配 (\d+)$/, "Documents ($1) · $2 matched"],
      [/^垃圾箱（(\d+)）$/, "Trash ($1)"],
      [/^已选择：(.+)$/, "Selected: $1"],
      [/^更新于 (.+)$/, "Updated at $1"],
      [/^显示 (\d+) \/ (\d+) 条流水线$/, "Showing $1 of $2 pipelines"],
      [/^第 (\d+) \/ (\d+) 页 · 共 (\d+) 条$/, "Page $1 of $2 · $3 total"],
      [/^本页 (\d+) 条$/, "$1 on this page"],
      [/^读取 (\d+) 条$/, "$1 loaded"],
      [/^共 (\d+) 个账号$/, "$1 account(s) in total"],
      [/^(\d+) 个 · 点击卡片切换当前账号$/, "$1 · click a card to switch the current account"],
      [/^当前 (\d+) 条未处理$/, "$1 open"],
      [/^当前：(.+)$/, "Current: $1"],
      [/^当前 (.+)$/, "Current: $1"],
      [/^项目 (.+)$/, "Project $1"],
      [/^已绑定：(.+)$/, "Bound: $1"],
      [/^已切换到“(.+)”$/, "Switched to “$1”"],
      [/^已读取 (\d+) 个项目$/, "Loaded $1 project(s)"],
      [/^共 (\d+) 条规则$/, "$1 rule(s)"],
      [/^每 (\d+) 分钟检查$/, "Check every $1 minute(s)"],
      [/^(\d+) 个节点$/, "$1 node(s)"],
      [/^最近运行 (.+)$/, "Last run $1"],
      [/^触发：(.+)$/, "Trigger: $1"],
      [/^旧版画布 (\d+) 条（只读） · 规则 (\d+) 条已启用$/, "Legacy canvases $1 (read-only) · $2 rules enabled"],
      [/^来自缺陷通知的最新检查 · 共 (\d+) 条$/, "Latest check from defect notifications · $1 total"],
      [/^更新时间 (.+)$/, "Updated at $1"],
      [/^检查失败：(.+)$/, "Check failed: $1"],
      [/^优先级 (.+)$/, "Priority $1"],
      [/^(\d+) 个选择$/, "$1 choice(s)"],
      [/^(\d+) 项资料$/, "$1 input(s)"],
      [/^更新 (.+)$/, "Updated $1"],
      [/^推进 (\d+)%$/, "Progress $1%"],
    ];
    // 以中文原文为 key 的简写翻译：只用于确实来自界面的静态文案（btn / pageHead / emptyState / fieldEl）。
    function trText(text) {
      if (typeof text !== "string" || !text) return text;
      const translated = tr(text);
      if (translated !== text) return translated;
      if (localeId && !String(localeId).startsWith("zh")) {
        for (const [pattern, replacement] of TR_TEXT_RULES) {
          if (pattern.test(text)) return text.replace(pattern, replacement);
        }
      }
      return text;
    }
    const mountedWorkspaces = new Set();

    const CSS = [
      // 主题变量：中性灰阶 + 单一强调色；语义色只用于状态徽标、待处理提示与危险操作
      // 主题变量来自宿主 token（--dsw-alias-*），随 DSH 浅/深色设置自动切换；括号内是脱离宿主时的回退值。
      ".dps-root{--dps-bg:var(--dsw-alias-bg-base,#f6f7f9);--dps-panel:var(--dsw-alias-bg-layer-1,#fff);--dps-panel2:var(--dsw-alias-bg-layer-2,#f6f7f9);--dps-field:var(--dsw-alias-bg-layer-1,#fff);--dps-hover:color-mix(in srgb,var(--dsw-alias-label-primary,#1b2130) 6%,transparent);--dps-tag:color-mix(in srgb,var(--dsw-alias-label-primary,#1b2130) 8%,transparent);--dps-text:var(--dsw-alias-label-primary,#1b2130);--dps-muted:var(--dsw-alias-label-secondary,#6a7383);--dps-faint:color-mix(in srgb,var(--dsw-alias-label-secondary,#6a7383) 68%,transparent);--dps-line:var(--dsw-alias-border-l1,#e6e8ec);--dps-line-strong:var(--dsw-alias-border-l2,#d5d9e0);--dps-brand:var(--dsw-alias-brand-primary,#4f46e5);--dps-brand-solid:var(--dsw-alias-brand-primary,#4f46e5);--dps-brand-weak:color-mix(in srgb,var(--dsw-alias-brand-primary,#4f46e5) 10%,transparent);--dps-ok:var(--dsw-alias-state-success-primary,#17754c);--dps-ok-solid:var(--dsw-alias-state-success-primary,#15803d);--dps-ok-weak:color-mix(in srgb,var(--dsw-alias-state-success-primary,#17754c) 14%,transparent);--dps-warn:var(--dsw-alias-state-warn-primary,#8a4f00);--dps-warn-weak:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#8a4f00) 14%,transparent);--dps-danger:var(--dsw-alias-state-error-primary,#c73e37);--dps-danger-solid:var(--dsw-alias-state-error-primary,#c73e37);--dps-danger-weak:color-mix(in srgb,var(--dsw-alias-state-error-primary,#c73e37) 14%,transparent);--dps-info:var(--dsw-alias-label-secondary,#1f6fb2);--dps-info-weak:color-mix(in srgb,var(--dsw-alias-label-secondary,#6a7383) 14%,transparent);--dps-shadow:0 12px 32px rgba(15,23,42,.14),0 2px 6px rgba(15,23,42,.06)}",
      ".dps-root,.dps-root *{box-sizing:border-box}",
      ".dps-global-layer{position:absolute;inset:0;pointer-events:none}.dps-global-layer>*{pointer-events:auto}",
      ".dps-slot-host{width:100%;height:100%;min-height:0}",
      ".dps-root{position:relative;width:100%;height:100%;min-height:0;container-type:inline-size;font:13px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;color:var(--dps-text);pointer-events:auto}",
      ".dps-hidden{display:none!important}",
      // 带 display 规则的组件（如 .dps-actions-cell）上用 hidden 属性隐藏时，需要盖过组件自己的 display
      ".dps-root [hidden]{display:none!important}",
      // 外壳：左侧导航栏 + 右侧「页头 + 内容」；无项目时不显示侧栏
      ".dps-shell{position:absolute;inset:0;display:grid;grid-template-columns:208px minmax(0,1fr);grid-template-rows:minmax(0,1fr);overflow:hidden;background:var(--dps-bg)}",
      ".dps-shell.no-side{grid-template-columns:minmax(0,1fr)}",
      ".dps-shell.no-side .dps-side-slot{display:none}",
      ".dps-side-slot{display:flex;min-width:0;min-height:0}",
      ".dps-side{flex:1;display:flex;flex-direction:column;gap:10px;min-width:0;padding:12px 10px;border-right:1px solid var(--dps-line);background:var(--dps-panel)}",
      ".dps-brand{display:flex;align-items:center;gap:8px;padding:2px 6px 0;font-size:12.5px;font-weight:650}",
      ".dps-logo{width:22px;height:22px;flex:none;display:grid;place-items:center;border-radius:6px;color:var(--dsw-alias-bg-base,#fff);background:var(--dps-brand-solid);font-size:9.5px;font-weight:700}",
      // 项目切换器：点开后在弹出菜单里切换 / 回全部项目 / 新建
      ".dps-proj{display:flex;align-items:center;gap:6px;width:100%;min-height:38px;padding:6px 8px;border:1px solid var(--dps-line);border-radius:8px;background:var(--dps-panel2);color:inherit;cursor:pointer;font:inherit;text-align:left}",
      ".dps-proj:hover{background:var(--dps-hover)}",
      ".dps-proj-copy{flex:1;min-width:0;display:flex;align-items:center;line-height:1.3}",
      ".dps-proj-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:600}",
      ".dps-proj .dps-i{width:14px;height:14px;color:var(--dps-muted)}",
      ".dps-nav{display:flex;flex-direction:column;gap:1px;min-width:0}",
      ".dps-nav-item{display:flex;align-items:center;gap:8px;width:100%;min-height:32px;padding:5px 8px;border:0;border-radius:7px;background:transparent;color:var(--dps-muted);cursor:pointer;font:inherit;font-size:13px;text-align:left}",
      ".dps-nav-item:hover{background:var(--dps-hover);color:var(--dps-text)}",
      ".dps-nav-item.active{background:var(--dps-brand-weak);color:var(--dps-brand);font-weight:600}",
      ".dps-nav-item .dps-i{width:15px;height:15px}",
      ".dps-nav-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dps-nav-count{min-width:18px;padding:0 5px;border-radius:9px;background:var(--dps-tag);color:var(--dps-muted);font-size:11px;font-weight:600;line-height:18px;text-align:center;font-variant-numeric:tabular-nums}",
      ".dps-nav-count.alert{background:var(--dps-warn-weak);color:var(--dps-warn)}",
      ".dps-side-foot{margin-top:auto;display:grid;gap:8px;padding-top:10px;border-top:1px solid var(--dps-line)}",
      ".dps-side-meta{display:grid;gap:4px;justify-items:start;max-width:100%;padding:0 6px;color:var(--dps-muted);font-size:11.5px;line-height:1.5}.dps-side-meta>div{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dps-side-actions{display:flex;align-items:center;gap:2px}",
      // 右侧：页头固定在滚动区之上，内容区独立滚动
      ".dps-body{display:grid;grid-template-rows:minmax(0,1fr);min-width:0;min-height:0}",
      ".dps-section{display:grid;grid-template-rows:auto minmax(0,1fr);min-width:0;min-height:0}",
      ".dps-page-slot:empty{display:none}",
      ".dps-page{display:flex;align-items:flex-start;gap:8px 16px;flex-wrap:wrap;padding:14px 20px 12px;border-bottom:1px solid var(--dps-line);background:var(--dps-panel)}",
      ".dps-page-copy{flex:1 1 320px;min-width:0}",
      ".dps-page-title{margin:0;font-size:16px;font-weight:650;line-height:1.35}",
      ".dps-page-desc{margin:2px 0 0;color:var(--dps-muted);font-size:12px;line-height:1.5}",
      ".dps-page-actions{display:flex;align-items:center;gap:6px;flex:none;flex-wrap:wrap;margin-left:auto}",
      ".dps-main{min-height:0;overflow:auto;padding:16px 20px 28px;scrollbar-width:thin;scrollbar-color:var(--dps-line-strong) transparent}",
      ".dps-main>div{max-width:1200px;margin:0 auto}",
      // 按钮：默认白底描边；primary 主推进 / ai 与 agent 协作 / accept 人工验收 / warn 谨慎 / danger 危险
      ".dps-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:30px;padding:4px 12px;border:1px solid var(--dps-line-strong);border-radius:7px;color:var(--dps-text);background:var(--dps-panel);cursor:pointer;font:inherit;font-size:12.5px;white-space:nowrap;transition:background .15s,border-color .15s,color .15s}",
      ".dps-btn:hover{background:var(--dps-hover)}",
      ".dps-btn.primary{color:var(--dsw-alias-bg-base,#fff);background:var(--dps-brand-solid);border-color:var(--dps-brand-solid)}.dps-btn.primary:hover{filter:brightness(1.08)}",
      ".dps-btn.ai{color:var(--dps-brand);background:var(--dps-brand-weak);border-color:transparent}.dps-btn.ai:hover{background:color-mix(in srgb,var(--dps-brand) 16%,var(--dps-panel))}",
      ".dps-btn.accept{color:var(--dsw-alias-bg-base,#fff);background:var(--dps-ok-solid);border-color:var(--dps-ok-solid)}.dps-btn.accept:hover{filter:brightness(1.1)}",
      ".dps-btn.warn{color:var(--dps-warn);background:var(--dps-warn-weak);border-color:transparent}",
      ".dps-btn.danger{color:var(--dps-danger);background:var(--dps-danger-weak);border-color:transparent}",
      ".dps-btn.danger-solid{color:var(--dsw-alias-bg-base,#fff);background:var(--dps-danger-solid);border-color:var(--dps-danger-solid)}",
      // ghost：无边框的导航式按钮（卡片头「全部 →」等），与描边按钮区分开，避免一排按钮都很重
      ".dps-btn.ghost{border-color:transparent;background:transparent;color:var(--dps-muted)}.dps-btn.ghost:hover{background:var(--dps-hover);color:var(--dps-text)}",
      ".dps-btn:disabled{opacity:.5;cursor:not-allowed}",
      ".dps-btn .dps-i{width:14px;height:14px}",
      ".dps-btn-sm{min-height:26px;padding:2px 9px;font-size:12px;border-radius:6px}.dps-btn-sm .dps-i{width:13px;height:13px}",
      ".dps-icon-btn{display:inline-grid;place-items:center;width:28px;min-height:28px;padding:0;border:0;border-radius:7px;color:var(--dps-muted);background:transparent;cursor:pointer;font-size:15px;line-height:1;transition:background .15s,color .15s}.dps-icon-btn:hover{color:var(--dps-text);background:var(--dps-hover)}.dps-icon-btn .dps-i{width:16px;height:16px}",
      ".dps-icon-btn.active{color:var(--dps-brand);background:var(--dps-brand-weak)}",
      ".dps-row-more{width:28px;min-height:28px}.dps-row-more.open{color:var(--dps-brand);background:var(--dps-brand-weak)}",
      ".dps-close{width:28px;height:28px;padding:0;border:0;border-radius:7px;color:var(--dps-muted);background:transparent;cursor:pointer;font-size:16px;line-height:1}.dps-close:hover{color:var(--dps-text);background:var(--dps-hover)}",
      // 浮动 ⋯ 菜单（挂在 root 下，避免被表格裁切）
      ".dps-pop-menu{position:absolute;z-index:55;min-width:168px;max-width:260px;max-height:60%;overflow:auto;padding:4px;border:1px solid var(--dps-line-strong);border-radius:9px;background:var(--dps-panel);box-shadow:var(--dps-shadow);display:grid;gap:1px}",
      ".dps-menu-item{display:flex;align-items:center;gap:8px;width:100%;min-height:30px;padding:4px 9px;border:0;border-radius:6px;background:transparent;color:var(--dps-text);cursor:pointer;font:inherit;font-size:12.5px;text-align:left;white-space:nowrap}",
      ".dps-menu-item:hover{background:var(--dps-hover)}",
      ".dps-menu-item.danger{color:var(--dps-danger)}",
      ".dps-menu-item .dps-i{width:14px;height:14px;color:var(--dps-muted)}.dps-menu-item.danger .dps-i{color:var(--dps-danger)}.dps-menu-item:hover .dps-i{color:currentColor}",
      ".dps-menu-sep{height:1px;margin:3px 4px;background:var(--dps-line)}",
      ".dps-menu-heading{padding:5px 9px 3px;color:var(--dps-faint);font-size:11px}",
      ".dps-input,.dps-select,.dps-textarea{width:100%;min-height:32px;padding:5px 10px;border:1px solid var(--dps-line-strong);border-radius:7px;color:var(--dps-text);background:var(--dps-field);outline:0;font:inherit;font-size:13px;transition:border-color .15s,box-shadow .15s}",
      ".dps-textarea{min-height:110px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;line-height:1.6}",
      ".dps-input:focus,.dps-select:focus,.dps-textarea:focus{border-color:var(--dps-brand-solid);box-shadow:0 0 0 3px var(--dps-brand-weak)}",
      ".dps-input::placeholder,.dps-textarea::placeholder{color:var(--dps-faint)}",
      ".dps-field{display:grid;gap:4px}.dps-field label{color:var(--dps-muted);font-size:12px}",
      ".dps-form{display:grid;gap:10px}",
      ".dps-check{display:flex;align-items:center;gap:7px;font-size:13px;cursor:pointer;user-select:none;min-height:30px}.dps-check input{width:15px;height:15px;margin:0;accent-color:var(--dps-brand-solid)}",
      ".dps-check-list{display:grid;gap:2px;max-height:320px;overflow:auto;padding:4px;border:1px solid var(--dps-line);border-radius:8px;background:var(--dps-panel2)}.dps-check-row{display:flex;align-items:center;gap:8px;min-height:30px;padding:4px 8px;border-radius:6px}.dps-check-row:hover{background:var(--dps-hover)}.dps-check-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      // 和 agent 沟通多选文档：勾选列表 + 已选计数 / 全选 / 清空
      ".dps-pick-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
      ".dps-doc-pick-list{max-height:min(46vh,360px)}",
      ".dps-doc-pick-row{gap:9px;min-height:34px;padding:5px 9px}",
      ".dps-doc-pick-main{flex:1;min-width:0;display:flex;align-items:center;gap:7px}",
      ".dps-doc-pick-main .dps-i{width:15px;height:15px;color:var(--dps-muted);flex:none}",
      ".dps-doc-pick-row:has(input:checked){background:var(--dps-brand-weak)}.dps-doc-pick-row:has(input:checked) .dps-doc-pick-main .dps-i,.dps-doc-pick-row:has(input:checked) .dps-check-text{color:var(--dps-brand)}",
      ".dps-doc-pick-row .dps-check-text{font-size:12.5px}",
      // 卡片与通用块
      ".dps-card{padding:14px 16px;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel)}",
      ".dps-card+.dps-card{margin-top:12px}",
      ".dps-card-head{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;margin-bottom:12px}",
      ".dps-card-head h3{margin:0;flex:none;font-size:13.5px;font-weight:650}",
      ".dps-card-head small{flex:1 1 200px;min-width:0;color:var(--dps-muted);font-size:12px}",
      ".dps-card-head>.dps-btn,.dps-card-head>.dps-actions-cell{margin-left:auto}",
      ".dps-badge{display:inline-flex;align-items:center;min-height:20px;padding:1px 7px;border-radius:5px;font-size:11.5px;font-weight:600;background:var(--dps-tag);color:var(--dps-muted);white-space:nowrap}",
      ".dps-badge.st-todo{color:var(--dps-muted)}.dps-badge.st-doing{color:var(--dps-info);background:var(--dps-info-weak)}.dps-badge.st-review{color:var(--dps-warn);background:var(--dps-warn-weak)}.dps-badge.st-reviewing{color:var(--dps-brand);background:var(--dps-brand-weak)}.dps-badge.st-done{color:var(--dps-ok);background:var(--dps-ok-weak)}.dps-badge.st-cancelled{color:var(--dps-danger);background:var(--dps-danger-weak)}",
      ".dps-badge.p0{color:var(--dps-danger);background:var(--dps-danger-weak)}.dps-badge.p1{color:var(--dps-warn);background:var(--dps-warn-weak)}.dps-badge.p2{color:var(--dps-info);background:var(--dps-info-weak)}",
      ".dps-badge.creating{color:var(--dps-brand);background:var(--dps-brand-weak)}.dps-badge.maintaining{color:var(--dps-ok);background:var(--dps-ok-weak)}.dps-badge.archived{color:var(--dps-muted)}",
      ".dps-badge.draft{color:var(--dps-warn);background:var(--dps-warn-weak)}.dps-badge.published{color:var(--dps-ok);background:var(--dps-ok-weak)}.dps-badge.confirmed{color:var(--dps-info);background:var(--dps-info-weak)}.dps-badge.rejected,.dps-badge.dropped{color:var(--dps-danger);background:var(--dps-danger-weak)}.dps-badge.blocked{color:var(--dps-warn);background:var(--dps-warn-weak)}.dps-badge.ready{color:var(--dps-ok);background:var(--dps-ok-weak)}.dps-badge.planned{color:var(--dps-muted)}.dps-badge.in_progress{color:var(--dps-info);background:var(--dps-info-weak)}",
      ".dps-badge.sev-blocker,.dps-badge.sev-major{color:var(--dps-danger);background:var(--dps-danger-weak)}.dps-badge.sev-minor{color:var(--dps-warn);background:var(--dps-warn-weak)}.dps-badge.sev-info{color:var(--dps-info);background:var(--dps-info-weak)}",
      ".dps-code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;color:var(--dps-muted)}",
      ".dps-tag{display:inline-block;padding:0 7px;border-radius:5px;font-size:11.5px;background:var(--dps-tag);color:var(--dps-muted);margin:1px 2px;white-space:nowrap}",
      ".dps-muted{color:var(--dps-muted);font-size:12px}",
      ".dps-spacer{flex:1}",
      ".dps-sub{margin:14px 0 6px;color:var(--dps-muted);font-size:12px;font-weight:600}",
      ".dps-meta-line{margin:0 0 10px;color:var(--dps-muted);font-size:12px;display:flex;gap:6px 10px;flex-wrap:wrap;align-items:center}",
      ".dps-actions-cell{display:flex;gap:4px;justify-content:flex-end;align-items:center;flex-wrap:nowrap}",
      ".dps-empty{padding:36px 14px;text-align:center;color:var(--dps-muted);font-size:12.5px;line-height:1.7}.dps-empty strong{display:block;margin-bottom:2px;color:var(--dps-text);font-size:13.5px;font-weight:600}.dps-empty-cta{display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:12px}",
      ".dps-box,.dps-handoff{display:grid;gap:4px;padding:9px 11px;border:1px solid var(--dps-line);border-radius:8px;background:var(--dps-panel2)}",
      ".dps-box+.dps-box,.dps-handoff+.dps-handoff{margin-top:6px}",
      ".dps-handoff-head{display:flex;gap:6px 10px;align-items:center;color:var(--dps-muted);font-size:11.5px;flex-wrap:wrap}.dps-handoff-head b{color:var(--dps-text);font-weight:600;font-size:12.5px}",
      ".dps-handoff-body{font-size:12.5px;white-space:pre-wrap;word-break:break-word}",
      // 任务详情：置顶的一行状态提示 + 最新结果（结论 / 要点 / 待选择 / 待提供）
      ".dps-task-next{display:flex;align-items:center;gap:10px;padding:11px 12px;border:1px solid color-mix(in srgb,var(--dps-brand) 28%,var(--dps-line));border-radius:10px;background:var(--dps-brand-weak)}",
      ".dps-task-next.ok{border-color:color-mix(in srgb,var(--dps-ok) 28%,var(--dps-line));background:var(--dps-ok-weak)}",
      ".dps-task-next.warn{border-color:color-mix(in srgb,var(--dps-warn) 32%,var(--dps-line));background:var(--dps-warn-weak)}",
      ".dps-task-next.danger{border-color:color-mix(in srgb,var(--dps-danger) 28%,var(--dps-line));background:var(--dps-danger-weak)}",
      ".dps-task-next-ico{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--dps-panel);color:var(--dps-brand);font-size:13px;font-weight:700;flex:none}",
      ".dps-task-next-ico .dps-i{width:14px;height:14px;stroke-width:2.2}",
      ".dps-task-next.ok .dps-task-next-ico{color:var(--dps-ok)}.dps-task-next.warn .dps-task-next-ico{color:var(--dps-warn)}.dps-task-next.danger .dps-task-next-ico{color:var(--dps-danger)}",
      // 状态条只有「图标 + 一行标题」，标题的字号 / 字重直接落在正文上
      ".dps-task-next-copy{flex:1;min-width:0;font-size:13px;font-weight:650;line-height:1.5;color:var(--dps-text);overflow-wrap:anywhere}",
      ".dps-result-card{border:1px solid var(--dps-line-strong);border-radius:10px;background:var(--dps-panel);overflow:hidden}",
      ".dps-result-head{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;padding:7px 12px;background:var(--dps-panel2);border-bottom:1px solid var(--dps-line);color:var(--dps-muted);font-size:11.5px}",
      ".dps-result-head b{color:var(--dps-text);font-size:12.5px;font-weight:650}",
      ".dps-result-state{margin-left:auto;display:flex;gap:5px;align-items:center}",
      ".dps-result-body{display:grid;gap:10px;padding:12px}",
      ".dps-result-summary{font-size:14px;line-height:1.55;font-weight:600;color:var(--dps-text)}",
      ".dps-result-points{margin:0;padding-left:1.15em;display:grid;gap:3px;font-size:12.5px;line-height:1.6;color:var(--dps-text)}",
      ".dps-result-points li::marker{color:var(--dps-faint)}",
      ".dps-result-raw{font-size:12.5px;line-height:1.65;white-space:pre-wrap;word-break:break-word;color:var(--dps-text)}",
      ".dps-result-more{margin-top:4px;padding:0;border:0;background:none;color:var(--dps-brand);font:inherit;font-size:12px;cursor:pointer}",
      ".dps-ask{border:1px solid color-mix(in srgb,var(--dps-warn) 30%,var(--dps-line));border-radius:8px;background:var(--dps-warn-weak);padding:10px 11px;display:grid;gap:8px}",
      ".dps-ask-title{font-size:12px;font-weight:650;color:var(--dps-warn);letter-spacing:.02em}",
      ".dps-ask-item{display:grid;gap:6px}",
      ".dps-ask-item+.dps-ask-item{padding-top:9px;border-top:1px solid color-mix(in srgb,var(--dps-warn) 22%,transparent)}",
      ".dps-ask-q{font-size:12.5px;line-height:1.55;font-weight:600;color:var(--dps-text)}",
      ".dps-ask-options{display:grid;gap:5px}",
      ".dps-ask-opt{display:flex;align-items:center;gap:8px;width:100%;padding:6px 9px;border:1px solid var(--dps-line-strong);border-radius:7px;background:var(--dps-panel);color:var(--dps-text);cursor:pointer;font:inherit;font-size:12.5px;line-height:1.5;text-align:left}",
      ".dps-ask-opt:hover{border-color:var(--dps-brand-solid);background:var(--dps-hover)}",
      ".dps-ask-opt.selected{border-color:var(--dps-brand-solid);background:var(--dps-brand-weak);color:var(--dps-brand);font-weight:600}",
      ".dps-ask-opt:disabled{opacity:.6;cursor:wait}",
      ".dps-ask-answer{font-size:12.5px;line-height:1.6;white-space:pre-wrap;word-break:break-word;padding:7px 9px;border-radius:7px;border:1px solid color-mix(in srgb,var(--dps-ok) 24%,var(--dps-line));background:var(--dps-panel);max-height:180px;overflow:auto;color:var(--dps-text)}",
      ".dps-ask-foot{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap}",
      ".dps-ask-hint{font-size:11.5px;color:var(--dps-text);opacity:.72}",
      ".dps-ask-input{min-height:78px;font-size:12.5px}",
      ".dps-ask-edit{margin-top:6px}",
      ".dps-result-summary,.dps-result-points li,.dps-result-raw,.dps-ask-q,.dps-ask-answer{min-width:0;overflow-wrap:anywhere;word-break:break-word}",
      ".dps-ask-opt>span:first-child{flex:none}.dps-ask-opt>span:last-child{flex:1;min-width:0;overflow-wrap:anywhere;word-break:break-word}",
      ".dps-ask.answered{border-color:var(--dps-line);background:var(--dps-panel2)}",
      ".dps-ask.answered .dps-ask-title{color:var(--dps-ok)}",
      "@media(pointer:coarse){.dps-ask-opt{min-height:42px;padding:8px 11px}.dps-ask .dps-btn{min-height:40px}.dps-result-more{min-height:36px;padding:4px 0}}",
      ".dps-callout{padding:8px 12px;border-radius:8px;background:var(--dps-brand-weak);color:var(--dps-brand);font-size:12.5px;margin-bottom:10px}.dps-callout.warn{background:var(--dps-warn-weak);color:var(--dps-warn)}.dps-callout.ok{background:var(--dps-ok-weak);color:var(--dps-ok)}.dps-callout b{display:block;margin-bottom:2px}",
      // 表格：描边圆角容器 + 浅底表头（目前只有审核页的要求核对表在用；行不可点时加 dps-table-static 去掉悬停）
      ".dps-table{width:100%;border-collapse:collapse;font-size:12.5px}",
      ".dps-table th,.dps-table td{padding:8px 10px;border-bottom:1px solid var(--dps-line);text-align:left;vertical-align:middle}",
      ".dps-table th{color:var(--dps-muted);background:var(--dps-panel2);font-size:11.5px;font-weight:600;white-space:nowrap}",
      ".dps-table tbody tr:last-child td{border-bottom:0}",
      ".dps-table tbody tr:hover{background:var(--dps-hover)}",
      ".dps-table td:first-child,.dps-table .dps-code,.dps-table .dps-muted{white-space:nowrap}",
      ".dps-table-wrap{overflow-x:auto;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel)}",
      ".dps-tree-caret{width:12px;flex:none;color:var(--dps-faint);font-size:10px;text-align:center}",
      ".dps-filterbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}.dps-filterbar .dps-select,.dps-filterbar .dps-input{width:auto;min-height:30px;font-size:12.5px}",
      // 概览：统计条（等分六格，可点击跳转；待处理项数字用警示色）
      ".dps-stats{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel);overflow:hidden}",
      ".dps-stat{display:grid;gap:1px;padding:12px 14px;border:0;border-left:1px solid var(--dps-line);background:transparent;color:inherit;cursor:pointer;font:inherit;text-align:left;transition:background .15s}",
      ".dps-stat:first-child{border-left:0}",
      ".dps-stat:hover{background:var(--dps-hover)}",
      ".dps-stat-num{font-size:20px;font-weight:650;line-height:1.25;font-variant-numeric:tabular-nums}",
      ".dps-stat.alert .dps-stat-num{color:var(--dps-warn)}",
      ".dps-stat-label{font-size:12.5px}",
      ".dps-stat-sub{color:var(--dps-muted);font-size:11.5px}",
      // 主流程：三步横排（已完成 ✓ / 当前步强调 / 未开始空心），下接「下一步」引导
      ".dps-flow-steps{display:flex;align-items:stretch;flex-wrap:wrap;margin:0;padding:0;list-style:none}",
      ".dps-flow-step{display:flex;align-items:center;flex:1 1 180px;min-width:0}",
      ".dps-flow-step:not(:last-child)::after{content:\"\";flex:none;width:16px;height:1px;background:var(--dps-line-strong)}",
      ".dps-flow-btn{display:flex;align-items:center;gap:8px;flex:1;min-width:0;min-height:40px;padding:6px 10px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--dps-muted);cursor:pointer;font:inherit;font-size:12.5px;text-align:left}",
      ".dps-flow-btn:hover{background:var(--dps-hover);color:var(--dps-text)}",
      ".dps-flow-node{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;flex:none;border-radius:50%;border:1px solid var(--dps-line-strong);background:var(--dps-panel);color:var(--dps-muted);font-size:11.5px;font-weight:650}",
      ".dps-flow-node .dps-i{width:13px;height:13px;stroke-width:2.4}",
      ".dps-flow-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dps-flow-count{padding:0 6px;border-radius:9px;background:var(--dps-tag);color:var(--dps-muted);font-size:11px;font-weight:600;line-height:18px;font-variant-numeric:tabular-nums}",
      ".dps-flow-count.alert{background:var(--dps-warn-weak);color:var(--dps-warn)}",
      ".dps-flow-step.done .dps-flow-btn{color:var(--dps-text)}.dps-flow-step.done .dps-flow-node{border-color:transparent;background:var(--dps-ok-weak);color:var(--dps-ok)}",
      ".dps-flow-step.current .dps-flow-btn{border-color:color-mix(in srgb,var(--dps-brand) 35%,transparent);background:var(--dps-brand-weak);color:var(--dps-brand);font-weight:600}.dps-flow-step.current .dps-flow-node{border-color:var(--dps-brand-solid);background:var(--dps-brand-solid);color:var(--dsw-alias-bg-base,#fff)}",
      ".dps-flow-next{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;margin-top:10px;padding:9px 12px;border-radius:8px;background:var(--dps-panel2);font-size:12.5px}",
      ".dps-flow-next-text{flex:1;min-width:0}.dps-flow-next-text b{font-weight:650}",
      ".dps-cols{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:12px;align-items:start;margin-top:12px}",
      ".dps-col{display:grid;gap:12px;min-width:0}",
      ".dps-col>.dps-card,.dps-cols>.dps-card{margin-top:0}",
      // 列表行（主任务 / 子任务）：整行可点
      ".dps-list{display:grid}",
      ".dps-list-row{display:flex;align-items:center;gap:8px 10px;width:calc(100% + 16px);margin:0 -8px;padding:8px;border:0;border-top:1px solid var(--dps-line);border-radius:7px;background:transparent;color:inherit;cursor:pointer;font:inherit;text-align:left}",
      ".dps-list-row:first-child{border-top-color:transparent}",
      ".dps-list-row:hover{background:var(--dps-hover)}",
      ".dps-list-main{flex:1;min-width:0;display:flex;align-items:center;gap:4px 8px;flex-wrap:wrap}",
      ".dps-list-title{font-size:12.5px;font-weight:500}",
      ".dps-list-side{display:flex;align-items:center;gap:6px;flex:none;color:var(--dps-muted)}.dps-list-side .dps-i{width:14px;height:14px}",
      // 动态：左侧细线 + 圆点，最新一条高亮
      ".dps-activity{position:relative;display:grid;padding-left:16px}",
      ".dps-activity::before{content:\"\";position:absolute;left:4px;top:10px;bottom:10px;width:1px;background:var(--dps-line-strong)}",
      ".dps-act{position:relative;display:flex;gap:10px;padding:5px 0;font-size:12.5px;line-height:1.6}",
      ".dps-act::before{content:\"\";position:absolute;left:-15px;top:11px;width:7px;height:7px;border-radius:50%;background:var(--dps-panel);border:1.5px solid var(--dps-line-strong)}",
      ".dps-act:first-child::before{border-color:var(--dps-brand-solid);background:var(--dps-brand-solid)}",
      ".dps-act time{color:var(--dps-muted);font-size:11.5px;flex:none;min-width:96px;font-variant-numeric:tabular-nums}",
      // 文档：左树 + 右阅读器
      ".dps-cols-docs{display:grid;grid-template-columns:232px minmax(0,1fr);gap:12px;align-items:start}",
      ".dps-doc-modebar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 10px}",
      ".dps-doc-tabs{display:inline-flex;align-items:center;gap:2px;max-width:100%;padding:2px;overflow:auto;border:1px solid var(--dps-line);border-radius:8px;background:var(--dps-panel);scrollbar-width:none}",
      ".dps-doc-tab{display:inline-flex;align-items:center;gap:5px;min-height:26px;padding:3px 10px;border:0;border-radius:6px;background:transparent;color:var(--dps-muted);cursor:pointer;font:inherit;font-size:12px;line-height:1.45;white-space:nowrap}",
      ".dps-doc-tab:hover{background:var(--dps-hover);color:var(--dps-text)}",
      ".dps-doc-tab.active{background:var(--dps-brand-weak);color:var(--dps-brand);font-weight:650}",
      ".dps-doc-tab .dps-i{width:14px;height:14px}",
      ".dps-doc-tab-count{display:inline-grid;place-items:center;min-width:17px;height:17px;padding:0 4px;border-radius:8px;background:var(--dps-tag);color:var(--dps-muted);font-size:10px;font-weight:650;line-height:17px}",
      ".dps-doc-tab.active .dps-doc-tab-count{background:color-mix(in srgb,var(--dps-brand) 14%,var(--dps-panel));color:var(--dps-brand)}",
      ".dps-tree-box{display:flex;flex-direction:column;gap:1px;padding:8px;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel);max-height:560px;overflow:auto;scrollbar-width:thin}",
      ".dps-tree-head{padding:4px 8px 6px;color:var(--dps-muted);font-size:11.5px;font-weight:600}",
      ".dps-doc-search{width:100%;min-height:30px;margin:0 0 7px;padding:4px 9px;font-size:12.5px}",
      ".dps-tree-items{display:flex;flex-direction:column;gap:1px}",
      ".dps-tree-empty{padding:8px;font-size:12px;line-height:1.5}",
      ".dps-tree-item{display:flex;align-items:center;gap:7px;width:100%;min-height:32px;padding:4px 8px;border:0;border-radius:7px;background:transparent;color:var(--dps-text);cursor:pointer;font:inherit;font-size:12.5px;text-align:left}",
      ".dps-tree-item:hover{background:var(--dps-hover)}",
      ".dps-tree-item.active{background:var(--dps-brand-weak);color:var(--dps-brand);font-weight:600}",
      ".dps-tree-item .dps-i{width:15px;height:15px;color:var(--dps-muted)}.dps-tree-item.active .dps-i{color:var(--dps-brand)}",
      ".dps-tree-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dps-tree-code{flex:none;color:var(--dps-faint);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:10.5px}",
      ".dps-doc-card{padding:0;overflow:hidden}",
      ".dps-doc-head{display:flex;align-items:flex-start;gap:8px 12px;flex-wrap:wrap;padding:14px 18px 12px;border-bottom:1px solid var(--dps-line)}",
      ".dps-doc-copy{flex:1 1 260px;min-width:0;display:grid;gap:4px}",
      ".dps-doc-title{margin:0;font-size:17px;font-weight:650;line-height:1.4;text-wrap:balance}",
      ".dps-doc-eyebrow{display:flex;align-items:center;gap:6px 8px;flex-wrap:wrap;color:var(--dps-muted);font-size:11.5px}",
      ".dps-code-chip{display:inline-flex;align-items:center;min-height:20px;padding:1px 7px;border-radius:5px;background:var(--dps-brand-weak);color:var(--dps-brand);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;font-weight:700}",
      // 文档 / 审核头操作：窄容器可换行；列表切换按钮只在左侧列表折叠后出现（见容器查询）
      ".dps-doc-acts{flex-wrap:wrap}",
      ".dps-doc-switch,.dps-rv-switch{display:none}",
      ".dps-doc-count{min-width:18px;padding:0 5px;border-radius:9px;background:var(--dps-tag);color:var(--dps-muted);font-size:11px;font-weight:600;line-height:18px;text-align:center;font-variant-numeric:tabular-nums}",
      ".dps-doc-acts .dps-doc-chev,.dps-rv-switch .dps-rv-chev{width:12px;height:12px;margin-left:-1px;transition:transform .15s}",
      ".dps-doc-switch.open .dps-doc-chev,.dps-doc-toc-btn.open .dps-doc-chev,.dps-rv-switch.open .dps-rv-chev{transform:rotate(180deg)}",
      // 目录 / 文档列表弹出菜单：长标题允许换行，多行时序号与图标顶端对齐
      ".dps-pop-menu.dps-toc-menu{min-width:280px;max-width:min(420px,calc(100% - 16px));padding:6px}",
      ".dps-pop-menu.dps-doc-menu{min-width:260px;max-width:min(380px,calc(100% - 16px));max-height:min(90%,600px);padding:6px}",
      ".dps-pop-menu.dps-toc-menu .dps-menu-heading,.dps-pop-menu.dps-doc-menu .dps-menu-heading{padding:5px 9px 7px;border-bottom:1px solid var(--dps-line);margin-bottom:3px;color:var(--dps-muted)}",
      ".dps-pop-menu.dps-toc-menu .dps-menu-item,.dps-pop-menu.dps-doc-menu .dps-menu-item{white-space:normal;align-items:flex-start;line-height:1.5;padding:7px 9px}",
      ".dps-toc-num{flex:none;min-width:22px;color:var(--dps-faint);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:10.5px;font-weight:600;line-height:1.85;letter-spacing:-.2px;font-variant-numeric:tabular-nums}",
      ".dps-toc-label{flex:1;min-width:0;overflow-wrap:anywhere}",
      ".dps-pop-menu.dps-toc-menu .dps-menu-item:hover .dps-toc-num{color:var(--dps-brand)}",
      ".dps-pop-menu.dps-doc-menu .dps-menu-item>.dps-i{margin-top:2px}",
      ".dps-doc-option-copy{flex:1;min-width:0;display:grid;gap:2px}",
      ".dps-doc-option-title{font-size:12.5px;font-weight:500;overflow-wrap:anywhere}",
      ".dps-doc-option.active .dps-doc-option-title{color:var(--dps-brand);font-weight:650}",
      ".dps-doc-option-meta{display:flex;align-items:center;gap:2px 6px;flex-wrap:wrap;color:var(--dps-muted);font-size:11px;line-height:1.4}",
      ".dps-doc-option-meta code{font-family:ui-monospace,Menlo,Consolas,monospace}",
      ".dps-pop-menu.dps-doc-menu .dps-doc-option-meta .dps-badge{min-height:16px;padding:0 5px;border-radius:4px;font-size:10.5px;line-height:16px}",
      ".dps-doc-view h1,.dps-doc-view h2,.dps-doc-view h3{margin:1em 0 .4em;line-height:1.35;font-weight:650}.dps-doc-view h1{font-size:17px}.dps-doc-view h2{font-size:15px}.dps-doc-view h3{font-size:13.5px}",
      ".dps-doc-view p{margin:.5em 0;line-height:1.75}.dps-doc-view ul,.dps-doc-view ol{margin:.45em 0;padding-left:1.4em}.dps-doc-view li{margin:.25em 0;line-height:1.7}",
      ".dps-doc-view code{padding:1px 5px;border-radius:5px;background:var(--dps-tag);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px}",
      ".dps-doc-view pre{margin:.6em 0;padding:10px 12px;border-radius:8px;background:var(--dps-panel2);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;line-height:1.6;overflow:auto;white-space:pre-wrap;word-break:break-word}",
      ".dps-doc-view blockquote{margin:.5em 0;padding:2px 12px;border-left:3px solid var(--dps-line-strong);color:var(--dps-muted)}",
      ".dps-doc-view table{width:100%;margin:.8em 0;border-collapse:collapse;font-size:12.5px}.dps-doc-view th,.dps-doc-view td{padding:6px 10px;border:1px solid var(--dps-line);text-align:left;vertical-align:top;line-height:1.6}.dps-doc-view th{background:var(--dps-panel2);font-weight:600;white-space:nowrap}",
      ".dps-doc-view a{color:var(--dps-brand)}",
      ".dps-doc-paper{padding:14px 18px 18px;max-width:820px}.dps-doc-paper h1{margin-top:.2em}.dps-doc-paper h2{scroll-margin:12px}.dps-doc-paper h2.flash{animation:dps-flash 1.5s ease-out}.dps-doc-paper .dps-doc-hint{color:var(--dps-faint);font-style:italic}",
      ".dps-doc-preview{max-height:320px;overflow:auto;scrollbar-width:thin}",
      ".dps-doc-parts{display:inline-flex;align-items:center;gap:3px;flex-wrap:wrap;margin:0 0 2px;padding:3px;border:1px solid var(--dps-line);border-radius:9px;background:var(--dps-panel2);width:fit-content}",
      ".dps-doc-part{border:0;border-radius:6px;padding:5px 10px;background:transparent;color:var(--dps-muted);cursor:pointer;font:inherit;font-size:12px;line-height:1.4;white-space:nowrap}",
      ".dps-doc-part:hover{color:var(--dps-text)}",
      ".dps-doc-part.active{background:var(--dps-panel);color:var(--dps-brand);font-weight:600;box-shadow:0 1px 2px rgba(15,23,42,.12)}",
      ".dps-doc-part:focus-visible{outline:2px solid var(--dps-brand);outline-offset:1px}",
      ".dps-doc-impl-note{margin:6px 0 0;color:var(--dps-muted);font-size:12px}",
      ".dps-doc-trash-at{color:var(--dps-warn);font-weight:600}",
      ".dps-doc-pad{padding:16px 18px}",
      ".dps-doc-ro-empty{padding:26px 10px;text-align:center}",
      "@keyframes dps-flash{0%{background:var(--dps-brand-weak)}100%{background:transparent}}",
      ".dps-xref{display:inline;padding:0 4px;border-radius:5px;background:var(--dps-brand-weak);color:var(--dps-brand);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;cursor:pointer}.dps-xref:hover{text-decoration:underline}",
      // 审核：左记录列表 + 右详情；窄容器与文档页一致，列表收进详情头的「审核记录」菜单
      ".dps-cols-reviews{display:grid;grid-template-columns:264px minmax(0,1fr);gap:12px;align-items:start}",
      ".dps-rv-list{display:grid;gap:1px;padding:6px;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel);max-height:560px;overflow:auto;scrollbar-width:thin}",
      ".dps-rv-item{display:grid;gap:3px;width:100%;padding:8px 9px;border:0;border-radius:7px;background:transparent;color:inherit;cursor:pointer;font:inherit;text-align:left}",
      ".dps-rv-item:hover{background:var(--dps-hover)}",
      ".dps-rv-item.active{background:var(--dps-brand-weak)}",
      ".dps-rv-top{display:flex;align-items:center;gap:6px}.dps-rv-top b{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;color:var(--dps-brand)}",
      ".dps-rv-title{font-size:12.5px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dps-rv-meta{color:var(--dps-muted);font-size:11.5px}",
      ".dps-finding{display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px;padding:9px 11px;border:1px solid var(--dps-line);border-radius:8px;align-items:start;margin:6px 0}",
      ".dps-finding-count{min-width:22px;height:22px;display:inline-grid;place-items:center;border-radius:6px;background:var(--dps-tag);color:var(--dps-muted);font-size:11.5px;font-weight:650}",
      ".dps-finding.has .dps-finding-count{background:var(--dps-warn-weak);color:var(--dps-warn)}",
      ".dps-f-title{font-weight:600;font-size:12.5px}.dps-f-detail{color:var(--dps-muted);font-size:12px}.dps-f-sug{font-size:12px;color:var(--dps-ok)}",
      ".dps-files{display:flex;flex-wrap:wrap;gap:4px}",
      ".dps-file{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;padding:1px 7px;border-radius:5px;background:var(--dps-panel)}.dps-file b{color:var(--dps-ok);font-weight:600}.dps-file i{color:var(--dps-danger);font-style:normal}",
      // 会话
      ".dps-sess+.dps-sess{margin-top:10px}",
      ".dps-sess-head{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;margin-bottom:6px}.dps-sess-head b{font-size:13px;font-weight:600}",
      ".dps-sess-bar{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;margin-bottom:10px;padding:7px 10px;border:1px solid var(--dps-line);border-radius:9px;background:var(--dps-panel)}",
      ".dps-sess-bar .dps-check{min-height:24px;gap:6px;color:var(--dps-muted);font-size:12px}",
      ".dps-sess-bar .dps-check input{width:15px;height:15px;margin:0;accent-color:var(--dps-brand-solid)}",
      // 会话卡片标题即「打开会话」入口
      ".dps-sess-title{display:inline-flex;align-items:center;gap:5px;max-width:100%;min-width:0;padding:0;border:0;background:none;color:var(--dps-text);cursor:pointer;font:inherit;font-size:13px;font-weight:600;text-align:left}.dps-sess-title:hover{color:var(--dps-brand);text-decoration:underline}.dps-sess-title>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dps-sess-title .dps-i{flex:none;width:13px;height:13px;color:var(--dps-faint)}",
      ".dps-sess-id{display:inline-flex;align-items:center;gap:4px;padding:1px 6px;border-radius:5px;cursor:pointer}.dps-sess-id:hover{background:var(--dps-hover);color:var(--dps-text)}.dps-sess-id .dps-i{width:12px;height:12px}",
      ".dps-table-static tbody tr:hover{background:transparent}",
      ".dps-details{margin-top:6px}.dps-details summary{cursor:pointer;color:var(--dps-muted);font-size:12px;padding:4px 0;list-style:none}.dps-details summary::-webkit-details-marker{display:none}.dps-details summary::before{content:'▸ ';color:var(--dps-faint)}.dps-details[open] summary::before{content:'▾ '}",
      // 项目列表
      ".dps-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}",
      ".dps-pcard{display:grid;gap:6px;padding:14px 16px;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel);cursor:pointer;text-align:left;font:inherit;color:inherit;transition:border-color .15s,background .15s}",
      ".dps-pcard:hover{border-color:var(--dps-brand-solid);background:var(--dps-hover)}",
      ".dps-pcard-top{display:flex;align-items:center;gap:8px}.dps-pcard-top .dps-i{width:14px;height:14px;color:var(--dps-muted)}",
      ".dps-pcard-code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;color:var(--dps-brand);font-weight:700}",
      ".dps-pcard-name{font-size:14px;font-weight:650}",
      ".dps-pcard-desc{color:var(--dps-muted);font-size:12px;min-height:2.4em;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}",
      ".dps-pcard-foot{display:flex;gap:8px;align-items:center;color:var(--dps-muted);font-size:11.5px;flex-wrap:wrap}",
      // 项目卡片：外层容器承载悬停出现的 ⋯（卡片本体仍是单个按钮，不嵌套按钮）
      ".dps-pcard-wrap{position:relative;min-width:0}.dps-pcard-wrap .dps-pcard{width:100%;height:100%}",
      ".dps-pcard-more{position:absolute;top:8px;right:8px;background:var(--dps-panel);opacity:0;transition:opacity .15s}",
      ".dps-pcard-wrap:hover .dps-pcard-more,.dps-pcard-more:focus-visible,.dps-pcard-more.open{opacity:1}",
      "@media(pointer:coarse){.dps-pcard-more{opacity:1}}",
      // 弹窗 / 提示：只有这两类浮层带阴影
      ".dps-drawer{position:absolute;inset:0;z-index:30;display:grid;place-items:center;padding:16px;background:color-mix(in srgb,var(--dps-text) 28%,transparent)}",
      // 弹窗外壳不滚动：内容区单独滚动，右上角关闭按钮固定在弹窗上，不会随内容滚走
      ".dps-dialog{position:relative;width:min(560px,100%);border:1px solid var(--dps-line-strong);border-radius:12px;background:var(--dps-panel);box-shadow:var(--dps-shadow);max-height:calc(100% - 8px);overflow:hidden;display:flex;flex-direction:column}.dps-dialog.wide{width:min(760px,100%)}",
      ".dps-dialog-body{flex:1 1 auto;min-height:0;overflow:auto;padding:18px;display:grid;gap:10px}",
      ".dps-dialog-body>.dps-btn{justify-self:start}",
      ".dps-dialog-close{position:absolute;top:12px;right:12px;z-index:2;background:var(--dps-panel)}",
      ".dps-dialog-body>h3{margin:0;padding-right:28px;font-size:15px;font-weight:650}",
      // React 内容先渲染在 display:contents 的子 root host 里；补上原来 body 直接子选择器的等价样式。
      ".dps-react-in-drawer>h3{margin:0;padding-right:28px;font-size:15px;font-weight:650}",
      ".dps-react-in-drawer>.dps-btn{justify-self:start}",
      ".dps-dialog-actions{display:flex;justify-content:flex-end;align-items:center;gap:8px;flex-wrap:wrap}",
      ".dps-dialog-actions .dps-spacer{flex:1}",
      // 侧边面板：贴右、全高；遮罩极淡且不拦截点击 → 列表保持可见可点，点另一行直接切换详情
      ".dps-drawer.side{place-items:stretch end;padding:0;background:color-mix(in srgb,var(--dps-text) 6%,transparent);pointer-events:none}",
      ".dps-drawer.side .dps-dialog{pointer-events:auto;width:min(560px,100%);height:100%;max-height:none;border-radius:12px 0 0 12px;animation:dps-side-in .18s ease-out}",
      // 面板高度固定：正文各行保持自然高度靠上排（grid 默认会把行均分撑开）
      ".dps-drawer.side .dps-dialog-body{align-content:start}",
      "@keyframes dps-side-in{from{transform:translateX(14px);opacity:0}to{transform:none;opacity:1}}",
      // 底部操作栏：openDrawer 会把它移到滚动区之外，作为面板 / 弹窗的固定底栏（正文再长也不随滚动走）
      ".dps-dialog-foot{flex:none;padding:12px 18px;border-top:1px solid var(--dps-line);background:var(--dps-panel)}",
      // 详情里的紧凑可点行（执行会话 / 审核记录 / 子任务），替代一列撑满的大按钮
      ".dps-krow{display:flex;align-items:center;gap:8px;width:100%;min-height:30px;padding:5px 8px;border:0;border-radius:7px;background:transparent;color:var(--dps-text);cursor:pointer;font:inherit;font-size:12.5px;text-align:left}.dps-krow:hover{background:var(--dps-hover)}.dps-krow .dps-i{width:14px;height:14px;color:var(--dps-muted)}",
      ".dps-toast-wrap{position:absolute;z-index:60;left:16px;bottom:16px;display:grid;gap:8px;pointer-events:none}",
      ".dps-toast{max-width:360px;padding:9px 13px;border:1px solid var(--dps-line-strong);border-radius:9px;background:var(--dps-panel);box-shadow:var(--dps-shadow);font-size:12.5px}",
      ".dps-toast.error{color:var(--dps-danger);border-color:color-mix(in srgb,var(--dps-danger) 40%,var(--dps-line-strong))}",
      // DSH 聊天消息里的项目文档引用 chip（与输入框 @ 插入的 [[DOC-xxx]] 标记对应）
      ".dps-chat-doc-ref{display:inline-flex;align-items:center;gap:4px;padding:0 7px;border-radius:6px;background:var(--dps-brand-weak);color:var(--dps-brand);font-size:.92em;font-weight:600;line-height:1.7;white-space:nowrap;vertical-align:baseline}",
      ".dps-chat-doc-ref-mark{font-size:12px;opacity:.8}",
      ".dps-chat-doc-ref-code{font-family:ui-monospace,Menlo,Consolas,monospace}",
      ".dps-i{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;vertical-align:-3px}",
      ".dps-loading{opacity:.55;pointer-events:none}",
      ".dps-root-large{position:fixed;inset:0;z-index:2147483000;background:var(--dps-bg)}",
        // ---- 子任务模式：顶部总览、行内「含子任务」标识、点击展开进度看板与子任务列表 ----
      ".dps-st-overview{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,1fr);align-items:center;gap:16px 30px;margin-bottom:14px;padding:15px 18px;border:1px solid var(--dps-line);border-radius:12px;background:var(--dps-panel)}",
      ".dps-st-ov-lead{display:flex;align-items:center;gap:14px;min-width:0}",
      ".dps-st-ov-copy{display:grid;gap:3px;min-width:0}",
      ".dps-st-eyebrow{color:var(--dps-brand);font-size:11px;font-weight:650;line-height:1.4;letter-spacing:.05em}",
      ".dps-st-ov-title{color:var(--dps-text);font-size:14px;font-weight:600;line-height:1.45}.dps-st-ov-title b{color:var(--dps-brand);font-weight:700}",
      ".dps-st-ov-mid{display:grid;gap:8px;min-width:0}",
      ".dps-st-ov-line{display:flex;align-items:center;justify-content:space-between;gap:6px 12px;flex-wrap:wrap;color:var(--dps-muted);font-size:12px}",
      ".dps-st-ov-line b{color:var(--dps-text);font-weight:650;font-variant-numeric:tabular-nums}",
      ".dps-st-ring{--ring-color:var(--dps-brand-solid);position:relative;display:grid;place-items:center;flex:none;width:68px;height:68px;border-radius:50%;background:conic-gradient(var(--ring-color) calc(var(--p,0) * 1%),var(--dps-tag) 0)}",
      ".dps-st-ring::before{content:'';position:absolute;inset:6px;border-radius:50%;background:var(--dps-panel)}",
      ".dps-st-ring-in{position:relative;z-index:1;display:flex;align-items:baseline;justify-content:center;gap:1px;line-height:1}",
      ".dps-st-ring-in b{color:var(--dps-text);font-size:18px;font-weight:700;letter-spacing:-.03em;font-variant-numeric:tabular-nums}",
      ".dps-st-ring-in small{color:var(--dps-muted);font-size:10px;font-weight:650}",
      ".dps-st-ring.tone-done{--ring-color:var(--dps-ok-solid)}.dps-st-ring.tone-todo{--ring-color:var(--dps-line-strong)}.dps-st-ring.tone-review{--ring-color:var(--dps-warn)}.dps-st-ring.tone-cancelled{--ring-color:var(--dps-danger-solid)}",
      ".dps-st-ring.tone-todo .dps-st-ring-in b{color:var(--dps-muted)}",
      ".dps-st-stack{display:flex;gap:2px;width:100%;height:8px;overflow:hidden;border-radius:999px;background:var(--dps-tag)}",
      ".dps-st-stack>i{display:block;min-width:3px;border-radius:99px;transition:flex-grow .2s}",
      ".dps-st-seg-done{background:var(--dps-ok-solid)}.dps-st-seg-doing{background:var(--dps-info)}.dps-st-seg-review{background:var(--dps-warn)}.dps-st-seg-todo{background:var(--dps-line-strong)}.dps-st-seg-cancelled{background:var(--dps-danger-solid)}",
      ".dps-st-legend{display:flex;flex-wrap:wrap;gap:5px 14px;color:var(--dps-muted);font-size:11.5px;line-height:1.5}",
      ".dps-st-legend span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}",
      ".dps-st-legend b{color:var(--dps-text);font-weight:650;font-variant-numeric:tabular-nums}",
      ".dps-st-dot{display:inline-block;flex:none;width:7px;height:7px;border-radius:50%}",
      ".dps-st-dot.st-done{background:var(--dps-ok-solid)}.dps-st-dot.st-doing{background:var(--dps-info)}.dps-st-dot.st-review{background:var(--dps-warn)}.dps-st-dot.st-todo{background:var(--dps-line-strong)}.dps-st-dot.st-cancelled{background:var(--dps-danger-solid)}",
      ".dps-st-listbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:2px 2px 9px}",
      ".dps-st-listbar h2{margin:0;font-size:13.5px;font-weight:650;line-height:1.4}",
      ".dps-st-listbar small{color:var(--dps-muted);font-size:12px}",
        ".dps-st-head,.dps-st-mainrow{display:grid;grid-template-columns:58px minmax(180px,1fr) 102px 118px;gap:12px;align-items:center}",
      ".dps-st-head{padding:0 14px 6px;color:var(--dps-faint);font-size:11px;font-weight:600;letter-spacing:.04em}",
      ".dps-st-head span:last-child{text-align:right}",
      ".dps-st-list{display:grid;gap:8px}",
      ".dps-st-item{border:1px solid var(--dps-line);border-radius:11px;background:var(--dps-panel);transition:border-color .16s}",
      ".dps-st-item:hover{border-color:var(--dps-line-strong)}",
        ".dps-st-mainrow{min-height:56px;padding:10px 14px;border-radius:10px;cursor:pointer}",
        // 行悬停只给真正可点的行：整行点开右侧详情
        ".dps-st-item:hover .dps-st-mainrow{background:color-mix(in srgb,var(--dps-hover) 70%,var(--dps-panel))}",
        ".dps-st-item.open .dps-st-mainrow{border-radius:10px 10px 0 0}",
        ".dps-st-code{color:var(--dps-muted);font:600 11.5px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:nowrap}",
      ".dps-st-titlecell{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0}",
      ".dps-st-titlebtn{margin:0;padding:0;border:0;border-radius:4px;background:transparent;color:var(--dps-text);cursor:pointer;font:inherit;line-height:1.45;text-align:left}",
      ".dps-st-titlebtn:hover{color:var(--dps-brand)}",
      ".dps-st-main-title{font-size:13.5px;font-weight:650;letter-spacing:.005em}",
      ".dps-st-sub-title{font-size:12.5px;font-weight:550}",
      ".dps-st-status{display:flex;align-items:center;gap:4px;flex-wrap:wrap}",
      ".dps-st-actions{display:flex;align-items:center;justify-content:flex-end;gap:4px;white-space:nowrap}",
        ".dps-st-kidmark{display:inline-flex;align-items:center;gap:3px;min-height:26px;padding:1px 7px 1px 8px;border:1px solid color-mix(in srgb,var(--dps-brand) 22%,var(--dps-line));border-radius:999px;background:color-mix(in srgb,var(--dps-brand-weak) 55%,var(--dps-panel));color:var(--dps-brand);cursor:pointer;font:inherit;font-size:11px;font-weight:600;line-height:1.4;white-space:nowrap;transition:background .15s,border-color .15s}",
        ".dps-st-kidmark:hover{border-color:color-mix(in srgb,var(--dps-brand) 40%,var(--dps-line));background:var(--dps-brand-weak)}",
        ".dps-st-kidmark[aria-expanded=true]{background:var(--dps-brand-weak);border-color:color-mix(in srgb,var(--dps-brand) 34%,var(--dps-line))}",
        ".dps-st-kidmark .dps-i{width:12px;height:12px}",
        ".dps-st-kidmark-count{font-variant-numeric:tabular-nums;font-weight:700}",
        ".dps-st-kidmark-chev{display:inline-grid;margin-left:1px;transition:transform .18s}",
        ".dps-st-kidmark-chev .dps-i{width:11px;height:11px}",
        ".dps-st-kidmark[aria-expanded=true] .dps-st-kidmark-chev{transform:rotate(180deg)}",
      ".dps-st-panel{display:grid;grid-template-columns:248px minmax(0,1fr);align-items:start;gap:14px;padding:14px;border-top:1px solid color-mix(in srgb,var(--dps-brand) 16%,var(--dps-line));border-radius:0 0 10px 10px;background:var(--dps-panel2);animation:dps-st-in .18s ease-out}",
      "@keyframes dps-st-in{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}",
      ".dps-st-board{display:grid;grid-template-rows:auto auto auto minmax(0,1fr);align-self:stretch;gap:12px;min-width:0;padding:12px 12px 11px;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel)}",
      ".dps-st-board-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
      ".dps-st-board-title{display:inline-flex;align-items:center;gap:5px;color:var(--dps-text);font-size:12px;font-weight:650}",
      ".dps-st-board-title .dps-i{width:14px;height:14px;color:var(--dps-brand)}",
      ".dps-st-board-scope{margin-left:auto;color:var(--dps-faint);font:600 10.5px/1.4 ui-monospace,Menlo,Consolas,monospace;white-space:nowrap}",
      ".dps-st-board-top{display:flex;align-items:center;gap:12px;min-width:0}",
      ".dps-st-board-copy{display:grid;gap:1px;min-width:0}",
      ".dps-st-board-kicker{color:var(--dps-muted);font-size:11px;line-height:1.4}",
      ".dps-st-board-fig{color:var(--dps-text);font-size:22px;font-weight:700;line-height:1.15;letter-spacing:-.02em;font-variant-numeric:tabular-nums}",
      ".dps-st-board-fig small{margin-left:1px;color:var(--dps-muted);font-size:11.5px;font-weight:650}",
      ".dps-st-board-done{color:var(--dps-muted);font-size:11.5px;line-height:1.45;white-space:nowrap}",
      ".dps-st-board-done b{color:var(--dps-ok);font-weight:700}",
      ".dps-st-board-dist{display:grid;gap:7px;padding-top:2px}",
      ".dps-st-board-dist-label{color:var(--dps-muted);font-size:11px;font-weight:600;line-height:1.4}",
      ".dps-st-board .dps-st-stack{height:7px}",
      ".dps-st-board .dps-st-legend{gap:4px 10px;font-size:11px}",
      ".dps-st-board-foot{align-self:end;padding-top:9px;border-top:1px dashed var(--dps-line);color:var(--dps-faint);font-size:10.5px;line-height:1.5}",
      ".dps-st-board-foot.ok{color:var(--dps-ok)}",
      ".dps-st-pane{display:grid;gap:8px;min-width:0}",
      ".dps-st-pane-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:30px}",
      ".dps-st-tabs{display:inline-flex;align-items:center;gap:2px;max-width:100%;padding:2px;overflow:auto;border:1px solid var(--dps-line);border-radius:8px;background:var(--dps-panel);scrollbar-width:none}",
      ".dps-st-tab{display:inline-flex;align-items:center;gap:5px;min-height:26px;padding:2px 8px;border:0;border-radius:6px;background:transparent;color:var(--dps-muted);cursor:pointer;font:inherit;font-size:11.5px;line-height:1.45;white-space:nowrap}",
      ".dps-st-tab:hover{background:var(--dps-hover);color:var(--dps-text)}",
      ".dps-st-tab.active{background:var(--dps-brand-weak);color:var(--dps-brand);font-weight:650}",
      ".dps-st-tab-count{display:inline-grid;place-items:center;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--dps-tag);color:var(--dps-muted);font-size:10px;font-weight:650;line-height:16px}",
      ".dps-st-tab.active .dps-st-tab-count{background:color-mix(in srgb,var(--dps-brand) 14%,var(--dps-panel));color:var(--dps-brand)}",
      ".dps-st-pane-hint{margin-left:auto;color:var(--dps-faint);font-size:11px;line-height:1.4;white-space:nowrap}",
      ".dps-st-listwrap{overflow:hidden;border:1px solid var(--dps-line);border-radius:9px;background:var(--dps-panel)}",
      ".dps-st-sublist-head,.dps-st-subrow{display:grid;grid-template-columns:48px minmax(0,1fr) 100px 78px 110px;gap:8px;align-items:center}",
      ".dps-st-sublist-head{padding:6px 10px;border-bottom:1px solid var(--dps-line);background:var(--dps-panel2);color:var(--dps-faint);font-size:10.5px;font-weight:600;letter-spacing:.03em}",
      ".dps-st-sublist-head span:last-child{text-align:right}",
      ".dps-st-sublist{display:grid;margin:0;padding:0;list-style:none}",
      ".dps-st-subrow{min-height:40px;padding:7px 10px;border-top:1px solid var(--dps-line);transition:background .12s;cursor:pointer}",
      ".dps-st-subrow:first-child{border-top:0}",
      ".dps-st-subrow:hover{background:color-mix(in srgb,var(--dps-panel2) 78%,var(--dps-panel))}",
      ".dps-st-subcode{color:var(--dps-muted);font:600 11px/1.4 ui-monospace,Menlo,Consolas,monospace;white-space:nowrap}",
      ".dps-st-subwrap{display:flex;align-items:center;gap:5px 6px;flex-wrap:wrap;min-width:0}",
      ".dps-st-progcell{display:flex;align-items:center;min-width:0}",
      ".dps-st-miniprog{display:inline-flex;align-items:center;gap:5px;color:var(--dps-muted);font-size:11px;line-height:1.4;font-variant-numeric:tabular-nums}",
      ".dps-st-track{flex:none;width:28px;height:4px;overflow:hidden;border-radius:99px;background:var(--dps-tag)}",
      ".dps-st-track>i{display:block;height:100%;border-radius:99px;background:var(--dps-brand-solid)}",
      ".dps-st-track>i.st-doing{background:var(--dps-info)}.dps-st-track>i.st-done{background:var(--dps-ok-solid)}.dps-st-track>i.st-todo{background:var(--dps-line-strong)}.dps-st-track>i.st-review{background:var(--dps-warn)}.dps-st-track>i.st-cancelled{background:var(--dps-danger-solid)}",
      ".dps-st-miniprog>span:last-child{min-width:26px;text-align:right}",
      ".dps-st-subactions{display:flex;align-items:center;justify-content:flex-end;gap:4px;white-space:nowrap}",
      ".dps-st-subactions .dps-btn-sm{min-height:26px;padding:2px 8px}",
      ".dps-st-subactions .dps-icon-btn{width:28px;height:28px;min-height:28px}",
      ".dps-st-empty{padding:22px 12px;color:var(--dps-muted);font-size:12px;line-height:1.6;text-align:center}",
      ".dps-st-noresult{padding:24px 14px;border:1px dashed var(--dps-line-strong);border-radius:10px;text-align:center;color:var(--dps-muted);font-size:12.5px}",
      ".dps-st-kid-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      "@container(max-width:1100px){.dps-st-panel{grid-template-columns:minmax(0,1fr);gap:10px}.dps-st-board{grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:auto;align-self:auto;align-items:center;gap:8px 18px}.dps-st-board-head{grid-column:1/-1}.dps-st-board-top{grid-column:1}.dps-st-board-dist{grid-column:2;padding-top:0}.dps-st-board-foot{grid-column:1/-1;align-self:auto;padding-top:7px}}",
      "@container(max-width:960px){.dps-st-overview{grid-template-columns:minmax(0,1fr);gap:12px;padding:14px}}",
        "@container(max-width:920px){.dps-st-head{display:none}.dps-st-mainrow{grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:'code status actions' 'title title actions';gap:6px 10px;min-height:0;padding:11px 12px;align-items:start}.dps-st-mainrow>.dps-st-code{grid-area:code}.dps-st-mainrow>.dps-st-titlecell{grid-area:title}.dps-st-mainrow>.dps-st-status{grid-area:status;justify-content:flex-start}.dps-st-mainrow>.dps-st-actions{grid-area:actions;align-self:center}.dps-st-main-title{font-size:14px}.dps-st-sublist-head{display:none}.dps-st-subrow{grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:'code status actions' 'title title actions' 'progress progress actions';gap:5px 8px;padding:9px 10px;align-items:start}.dps-st-subrow>.dps-st-subcode{grid-area:code}.dps-st-subrow>.dps-st-subwrap{grid-area:title}.dps-st-subrow>.dps-st-status{grid-area:status;justify-content:flex-start}.dps-st-subrow>.dps-st-progcell{grid-area:progress}.dps-st-subrow>.dps-st-subactions{grid-area:actions;align-self:center}}",
      "@container(max-width:820px){.dps-st-board{grid-template-columns:minmax(0,1fr);gap:10px}.dps-st-board-head,.dps-st-board-top,.dps-st-board-dist,.dps-st-board-foot{grid-column:auto}.dps-st-board-dist{padding-top:2px}.dps-st-pane-bar>.dps-st-pane-hint{display:none}}",
        "@container(max-width:520px){.dps-st-ov-lead{align-items:flex-start}.dps-st-ov-title{font-size:13.5px}.dps-st-board-top{align-items:flex-start}}",
      // 中等宽度：统计条三列两行；概览的双栏改为单栏
      "@container(max-width:900px){.dps-stats{grid-template-columns:repeat(3,minmax(0,1fr))}.dps-stat:nth-child(4){border-left:0}.dps-stat:nth-child(n+4){border-top:1px solid var(--dps-line)}.dps-cols{grid-template-columns:minmax(0,1fr)}}",
      // 阅读区不够宽时收起左侧文档树 / 审核记录列表，改由头部的「文档列表」/「审核记录」菜单切换，让正文独占宽度
      "@container(max-width:1200px){.dps-cols-docs,.dps-cols-reviews{grid-template-columns:minmax(0,1fr)}.dps-cols-docs>.dps-tree-box,.dps-cols-reviews>.dps-rv-list{display:none}.dps-doc-switch,.dps-rv-switch{display:inline-flex}}",
      // 窄面板：侧栏折叠成顶部条（项目切换 + 操作一行，页签一行）
      "@container(max-width:719px){.dps-shell{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}.dps-side{flex-direction:row;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 12px;border-right:0;border-bottom:1px solid var(--dps-line)}.dps-brand,.dps-side-meta{display:none}.dps-proj{width:auto;flex:0 1 200px}.dps-nav{order:3;flex:1 0 100%;flex-direction:row;gap:2px;overflow-x:auto;scrollbar-width:none}.dps-nav-item{width:auto;flex:none;min-height:30px}.dps-nav-count{display:none}.dps-side-foot{margin:0 0 0 auto;padding-top:0;border-top:0}.dps-page{padding:12px 14px 10px}.dps-main{padding:12px 14px 24px}}",
      "@media(prefers-reduced-motion:reduce){.dps-doc-paper h2.flash{animation:none!important}.dps-drawer.side .dps-dialog{animation:none!important}}",
      // ---- 云效工作台样式：通用组件已直接复用 dps- 类（按钮 / 输入 / 卡片 / 统计卡 / 徽标 / 弹窗 / 提示），这里只有三部分：
      // ① 变量桥：--yx-* 全部指向 --dps-* 主题（含挂在 body 下的通知 / 图片灯箱 / 右键菜单），缺陷三态色保留原语义；
      // ② 对 dps 组件的少量扩展：方格统计卡（兼作筛选器）、分页器、侧栏模式切换、徽标色调；
      // ③ 云效专属组件：缺陷卡、人员徽章、评论、附件缩略图、流水线 / 方格卡片、规则表单、旧版画布、图片灯箱。
      ".dps-root{--yx-bg:var(--dps-bg);--yx-panel:var(--dps-panel);--yx-panel2:var(--dps-panel2);--yx-field:var(--dps-field);--yx-hover:var(--dps-hover);--yx-tag:var(--dps-tag);--yx-text:var(--dps-text);--yx-muted:var(--dps-muted);--yx-line:var(--dps-line);--yx-line-strong:var(--dps-line-strong);--yx-brand:var(--dps-brand);--yx-brand-solid:var(--dps-brand-solid);--yx-brand-weak:var(--dps-brand-weak);--yx-danger:var(--dps-danger);--yx-danger-weak:var(--dps-danger-weak);--yx-ok:var(--dps-ok);--yx-ok-weak:var(--dps-ok-weak);--yx-warn:var(--dps-warn);--yx-warn-weak:var(--dps-warn-weak);--yx-shadow:var(--dps-shadow);--yx-shadow-sm:0 1px 2px rgba(16,24,40,.04),0 6px 16px rgba(16,24,40,.05);--yx-status-pending:var(--dps-warn);--yx-status-pending-bg:var(--dps-warn-weak);--yx-status-processing:var(--dps-info);--yx-status-processing-bg:var(--dps-info-weak);--yx-status-reopened:var(--dps-danger);--yx-status-reopened-bg:var(--dps-danger-weak)}",
      // ② 对 dps 组件的扩展
      ".dps-stats.yx-stats{grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px;margin-bottom:14px;border:0;border-radius:0;background:transparent;overflow:visible}",
      ".dps-stats.yx-stats .dps-stat{padding:11px 14px 12px;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel);cursor:pointer;transition:border-color .15s,background .15s}",
      ".dps-stats.yx-stats button.dps-stat:hover{border-color:var(--dps-line-strong)}",
      ".dps-stats.yx-stats .dps-stat.active,.dps-stats.yx-stats .dps-stat.active:hover{border-color:var(--dps-brand);background:var(--dps-brand-weak)}",
      ".dps-stats.yx-stats .dps-stat-num{font-size:18px}.dps-stats.yx-stats .dps-stat-sub{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dps-stat[class*=tone-] .dps-stat-label::before{content:'';display:inline-block;width:7px;height:7px;margin-right:6px;border-radius:50%;background:var(--dps-faint);vertical-align:1px}",
      ".dps-stat.tone-ok .dps-stat-num{color:var(--dps-ok)}.dps-stat.tone-ok .dps-stat-label::before{background:var(--dps-ok)}",
      ".dps-stat.tone-run .dps-stat-num{color:var(--dps-warn)}.dps-stat.tone-run .dps-stat-label::before{background:var(--dps-warn)}",
      ".dps-stat.tone-fail .dps-stat-num{color:var(--dps-danger)}.dps-stat.tone-fail .dps-stat-label::before{background:var(--dps-danger)}",
      ".dps-stat.tone-pending .dps-stat-num{color:var(--yx-status-pending)}.dps-stat.tone-pending .dps-stat-label::before{background:var(--yx-status-pending)}",
      ".dps-stat.tone-processing .dps-stat-num{color:var(--yx-status-processing)}.dps-stat.tone-processing .dps-stat-label::before{background:var(--yx-status-processing)}",
      ".dps-stat.tone-reopened .dps-stat-num{color:var(--yx-status-reopened)}.dps-stat.tone-reopened .dps-stat-label::before{background:var(--yx-status-reopened)}",
      ".dps-badge.ok{color:var(--dps-ok);background:var(--dps-ok-weak)}.dps-badge.run{color:var(--dps-warn);background:var(--dps-warn-weak)}.dps-badge.fail{color:var(--dps-danger);background:var(--dps-danger-weak)}",
      ".dps-pager{margin-top:12px;display:flex;justify-content:flex-end;align-items:center;gap:8px;color:var(--dps-muted);font-size:12px}.dps-pager span{white-space:nowrap}",
      ".yx-dialog-foot:empty{display:none}.yx-confirm-text{margin:0;color:var(--dps-text)}.yx-dialog-inner{display:block;min-width:0}",
      ".dps-root .yx-textarea{font-family:inherit;font-size:13px}.yx-textarea-compact{min-height:56px}.dps-select[multiple]{min-height:112px;padding:5px}.dps-select[multiple] option{padding:6px 8px;border-radius:6px}",
      // 侧栏「项目 | 云效」模式切换（两种模式的侧栏共用；云效段带未读缺陷数角标）
      ".dps-mode-wrap{display:grid;gap:8px;min-width:0}",
      ".dps-mode-switch{display:flex;gap:2px;padding:2px;border:1px solid var(--dps-line);border-radius:8px;background:var(--dps-panel2)}",
      ".dps-mode-btn{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:26px;padding:2px 8px;border:0;border-radius:6px;background:transparent;color:var(--dps-muted);cursor:pointer;font:inherit;font-size:12px;line-height:1.45;white-space:nowrap;transition:background .15s,color .15s}",
      ".dps-mode-btn:hover{background:var(--dps-hover);color:var(--dps-text)}.dps-mode-btn.active{background:var(--dps-brand-weak);color:var(--dps-brand);font-weight:650}",
      ".dps-mode-count{display:inline-grid;place-items:center;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--dps-warn-weak);color:var(--dps-warn);font-size:10px;font-weight:650;line-height:16px}",
      "@container(max-width:719px){.dps-mode-wrap{display:flex;align-items:center;gap:8px}.dps-mode-switch{flex:none}}",
      // ③ 云效专属组件
      ".yx-section{display:grid;gap:14px;min-width:0}.yx-section>.dps-card+.dps-card{margin-top:0}",
      // 页面里的 .yx-title 会被抬到页头；弹窗内的标题（如流水线详情）保留在原位
      ".yx-title{margin:2px 0 14px;display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.yx-title h2{margin:0;font-size:16px;font-weight:650}.yx-title p{margin:4px 0 0;color:var(--yx-muted);font-size:12px}",
      ".yx-card-title{display:flex;align-items:center;gap:7px;min-width:0;flex:1 1 auto}.yx-card-title h3{margin:0}",
      ".yx-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.yx-account-top .yx-actions,.yx-status-row .yx-actions,.yx-defect-row-meta .yx-actions{flex:none}.yx-defect-row-meta .yx-actions{margin-left:auto}",
      ".yx-account-top{display:flex;gap:10px;align-items:center;cursor:pointer}.yx-avatar{width:36px;height:36px;display:grid;place-items:center;flex:none;border-radius:10px;color:var(--dsw-alias-bg-base,#fff);background:var(--dps-brand-solid);font-size:14px;font-weight:700}",
      ".yx-grow{min-width:0;flex:1}.yx-grow strong,.yx-grow small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.yx-grow strong{font-size:13.5px;font-weight:600}.yx-grow small{color:var(--yx-muted);font-size:12px}",
      ".yx-account{transition:border-color .15s,background .15s}.yx-account .yx-account-top{margin:10px 0 2px;cursor:inherit}",
      ".yx-account.active,.yx-account.active:hover{background:color-mix(in srgb,var(--dps-brand) 7%,var(--dps-panel));border-color:color-mix(in srgb,var(--dps-brand) 32%,var(--dps-line))}",
      ".yx-link{padding:0;border:0;color:var(--dps-brand);background:transparent;cursor:pointer;font:inherit;text-align:left}.yx-link:hover{text-decoration:underline;text-underline-offset:3px}",
      ".yx-project-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center}.yx-current{margin-top:12px;padding:10px 13px;border-radius:9px;color:var(--yx-muted);background:var(--yx-panel2);font-size:12.5px}.yx-current strong{color:var(--yx-text);font-weight:600}",
      ".yx-notify-stats{margin:-2px 0 12px;color:var(--yx-muted);font-size:12px}.yx-notify-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(128px,.62fr);gap:10px}",
      ".yx-notify-toggle{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 14px;border:1px solid var(--dps-line);border-radius:10px;background:var(--yx-panel2);cursor:pointer}.yx-notify-toggle strong{font-size:13px;font-weight:600}.yx-notify-toggle input{width:16px;height:16px;flex:none;margin:0;accent-color:var(--dps-brand-solid);cursor:pointer}",
      ".yx-list-toolbar{margin-bottom:12px;display:flex;align-items:end;justify-content:space-between;gap:12px;flex-wrap:wrap}.yx-list-toolbar>.dps-pager{margin-top:0}",
      ".yx-defect-filters{display:flex;gap:8px;min-width:0}.yx-defect-filters .dps-field{width:164px}.yx-pipeline-filters{display:flex;align-items:end;gap:8px;min-width:0}.yx-pipeline-filters .dps-field{width:190px}",
      ".yx-filter-control{min-width:0;display:grid;grid-template-columns:minmax(0,1fr) 30px;gap:5px}.yx-filter-clear{width:30px;min-height:32px;padding:0;border:0;border-radius:7px;color:var(--dps-muted);background:transparent;cursor:pointer;font:inherit;font-size:16px;line-height:1}.yx-filter-clear:hover{color:var(--dps-danger);background:var(--dps-danger-weak)}.yx-filter-clear[hidden]{visibility:hidden;display:block}",
      ".yx-defects-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}.yx-defects-side{min-width:0}.yx-settings-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}.yx-settings-layout>.dps-card+.dps-card{margin-top:0}",
      "@container(min-width:920px){.yx-defects-layout{grid-template-columns:minmax(0,1fr) 300px}.yx-settings-layout{grid-template-columns:repeat(2,minmax(0,1fr))}}",
      ".yx-record-list{display:grid;grid-template-columns:minmax(0,1fr);gap:9px}.yx-record{padding:12px 15px;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel)}.yx-record.yx-record-status-pending{background:color-mix(in srgb,var(--yx-status-pending) 8%,var(--dps-panel))}.yx-record.yx-record-status-processing{background:color-mix(in srgb,var(--yx-status-processing) 8%,var(--dps-panel))}.yx-record.yx-record-status-reopened{background:color-mix(in srgb,var(--yx-status-reopened) 8%,var(--dps-panel))}",
      ".yx-record-clickable{cursor:pointer;transition:border-color .15s,box-shadow .15s}.yx-record-clickable:hover{border-color:var(--dps-line-strong);box-shadow:var(--yx-shadow-sm)}",
      ".yx-record-head,.yx-record-foot{display:flex;align-items:center;justify-content:space-between;gap:9px}.yx-record-title{margin:8px 0;color:var(--yx-text);font-size:13.5px;font-weight:600;line-height:1.5}.yx-record-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;color:var(--yx-muted);font-size:12px}.yx-record-foot{margin-top:10px;padding-top:10px;border-top:1px solid var(--dps-line)}",
      ".yx-pipeline-grid,.yx-tile-grid{grid-template-columns:repeat(auto-fill,minmax(288px,1fr));gap:11px}.yx-pipeline-card,.yx-tile-card{position:relative;overflow:hidden;padding-left:18px}.yx-pipeline-card::before,.yx-tile-card::before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--yx-line-strong)}",
      ".yx-pipeline-card.tone-ok::before,.yx-tile-card.tone-ok::before{background:var(--dps-ok)}.yx-pipeline-card.tone-run::before,.yx-tile-card.tone-run::before{background:var(--dps-warn)}.yx-pipeline-card.tone-fail::before,.yx-tile-card.tone-fail::before{background:var(--dps-danger)}",
      ".yx-pbar{height:6px;margin:8px 0 2px;border-radius:999px;background:var(--dps-tag);overflow:hidden}.yx-pbar i{display:block;height:100%;border-radius:999px;background:var(--dps-ok)}",
      ".yx-defect-grid{grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:11px}.yx-defect-card .yx-defect-row-subject{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:1.45}",
      ".yx-defect-row{display:flex;flex-direction:column;gap:6px}.yx-defect-row-meta{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}.yx-defect-row-title{display:flex;align-items:center;gap:6px;min-width:0;max-width:100%;color:var(--yx-text);text-align:left}.yx-defect-row-title:hover .yx-defect-row-subject{color:var(--dps-brand)}",
      ".yx-defect-row-serial{flex:none;color:var(--yx-muted);font:600 12.5px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.2px}.yx-defect-row-subject{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.yx-defect-row-assignee{flex:0 1 auto;min-width:0;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--yx-muted);font-size:12px}.yx-defect-row-time{flex:none;color:var(--yx-muted);font-size:12px;white-space:nowrap}.yx-defect-row .yx-inline-status{width:96px;flex:none}",
      ".yx-inline-status{width:150px;min-height:29px;padding:3px 26px 3px 10px;border:1px solid var(--dps-line-strong);border-radius:7px;font-size:12px;transition:border-color .15s,background .15s}.yx-inline-status:focus{border-color:var(--dps-brand-solid);box-shadow:0 0 0 3px var(--dps-brand-weak)}",
      ".yx-status-pending{color:var(--yx-status-pending);background:var(--yx-status-pending-bg)}.yx-status-processing{color:var(--yx-status-processing);background:var(--yx-status-processing-bg)}.yx-status-reopened{color:var(--yx-status-reopened);background:var(--yx-status-reopened-bg)}",
      ".yx-person{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:170px;color:var(--yx-muted);font-size:12px}.yx-person-avatar{width:18px;height:18px;flex:none;display:grid;place-items:center;border-radius:50%;color:#fff;font-size:10px;font-weight:600;box-shadow:0 2px 5px rgba(15,23,42,.18)}.yx-person-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".yx-chip{flex:none;display:inline-flex;align-items:center;padding:1.5px 8px;border-radius:999px;color:var(--yx-muted);background:var(--yx-tag);font-size:11.5px;font-weight:500;line-height:1.6;white-space:nowrap}.yx-chip.hot{color:var(--yx-danger);background:var(--yx-danger-weak)}.yx-chip.warm{color:var(--yx-warn);background:var(--yx-warn-weak)}",
      ".yx-detail-title{display:flex;align-items:flex-start;gap:10px;margin-bottom:12px}.yx-detail-title h2{margin:0;font-size:16px;font-weight:650;line-height:1.45}.yx-meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:9px;margin:12px 0}.yx-meta div{padding:9px 12px;border-radius:9px;background:var(--yx-panel2);font-size:13px}.yx-meta small{display:block;margin-bottom:1px;color:var(--yx-muted);font-size:11.5px}",
      ".yx-status-row{display:flex;align-items:end;gap:8px;flex-wrap:wrap}.yx-status-row .dps-field{width:150px;flex:none}",
      ".yx-stage{margin:6px 0;padding:9px 13px;display:grid;grid-template-columns:10px 1fr auto;align-items:center;gap:10px;border:1px solid var(--dps-line);border-radius:9px;background:var(--yx-panel2)}.yx-dot{width:8px;height:8px;border-radius:50%;background:var(--dps-faint)}.yx-dot.SUCCESS,.yx-dot.tone-ok{background:var(--dps-ok)}.yx-dot.RUNNING,.yx-dot.tone-run{background:var(--dps-warn)}.yx-dot.FAIL,.yx-dot.FAILED,.yx-dot.tone-fail{background:var(--dps-danger)}",
      ".yx-rich{line-height:1.75;overflow-wrap:anywhere;font-size:13.5px}.yx-rich img{max-width:100%;height:auto;border-radius:8px;cursor:zoom-in}.yx-rich pre,.yx-log{overflow:auto;padding:13px;border:0;border-radius:10px;color:#c9d8f0;background:#0d1424;font:12px/1.65 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;scrollbar-width:thin}.yx-rich table{border-collapse:collapse}.yx-rich td,.yx-rich th{border:1px solid var(--yx-line-strong);padding:5px 8px}",
      ".yx-comment-compose{margin-bottom:12px;padding:13px;border:1px solid var(--dps-line);border-radius:10px;background:var(--yx-panel2)}.yx-comment-compose .dps-textarea{min-height:92px}.yx-comment-compose-actions{margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:10px}.yx-comment-compose-actions span{color:var(--yx-muted);font-size:11.5px}",
      ".yx-comments{display:grid;gap:9px}.yx-comment{padding:11px 14px;border:1px solid var(--dps-line);border-radius:10px;background:var(--yx-panel2)}.yx-comment-head{display:flex;justify-content:space-between;margin-bottom:6px;color:var(--yx-muted);font-size:12px}.yx-comment-head strong{color:var(--yx-text);font-weight:600}",
      ".yx-attachments{display:grid;gap:7px}.yx-attachment{display:flex;align-items:center;gap:8px;min-width:0;padding:8px 10px;border:1px solid var(--dps-line);border-radius:9px;background:var(--yx-panel2)}.yx-attachment-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.yx-attachment-size{flex:none;color:var(--yx-muted);font-size:12px}.yx-attachment .dps-btn{flex:none}",
      ".yx-imgstrip{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 4px}.yx-imgstrip img{flex:none;width:132px;height:92px;object-fit:cover;border-radius:8px;background:var(--yx-panel2);cursor:zoom-in}.yx-attachment-strip{display:flex;flex-wrap:wrap;gap:10px}.yx-attachment-thumb{display:flex;flex-direction:column;gap:4px;width:132px;min-width:0}.yx-attachment-thumb img{width:132px;height:92px;object-fit:cover;border-radius:8px;background:var(--yx-panel2);cursor:zoom-in}.yx-attachment-thumb-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--yx-muted);font-size:11.5px}",
      ".yx-flow-shell{border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel);overflow:hidden}.yx-flow-readonly-note{margin:0;padding:10px 14px;border-bottom:1px solid var(--dps-line);border-radius:0}",
      ".yx-flow-subtabs{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0}.yx-flow-subtabs button{display:inline-flex;align-items:center;gap:6px;min-height:30px;padding:4px 12px;border:0;border-radius:8px;background:var(--dps-tag);cursor:pointer;font:inherit;font-size:12.5px;color:var(--dps-muted)}.yx-flow-subtabs button:hover{background:var(--dps-hover)}.yx-flow-subtabs button.active{background:var(--dps-brand-weak);color:var(--dps-brand);font-weight:600}",
      ".yx-policy-form{display:flex;flex-direction:column;gap:14px}.yx-policy-group{margin:0;padding:12px 14px 14px;border:1px solid var(--dps-line);border-radius:10px;background:var(--yx-panel2)}.yx-policy-group-title{margin:0;color:var(--yx-muted);font-size:11.5px;font-weight:600}.yx-policy-group .dps-field{margin-top:10px}.yx-policy-group .yx-textarea-compact{min-height:56px}.yx-policy-group .yx-notify-toggle{margin-top:10px;margin-right:10px;background:var(--dps-panel)}",
      ".yx-policy-modes{flex-wrap:wrap;gap:10px}.yx-policy-modes .yx-notify-toggle{margin-top:10px}.yx-policy-modes .yx-notify-toggle span{font-size:12.5px}",
      ".yx-flow-canvas{position:relative;height:640px;overflow:auto;background:radial-gradient(circle,var(--dps-line) 1px,transparent 1px);background-size:18px 18px;scrollbar-width:thin;touch-action:none}.yx-flow-stage{position:relative;min-width:640px;min-height:600px;height:100%}",
      ".yx-flow-edges{position:absolute;inset:0;pointer-events:none}.yx-flow-edges path{fill:none;stroke:var(--yx-muted);stroke-width:1.6}.yx-flow-edges path.danger{stroke:var(--yx-danger)}.yx-flow-edges path.ok{stroke:var(--yx-ok)}.yx-flow-edges .yx-flow-elabel{font-size:10px;fill:var(--yx-muted)}",
      ".yx-flow-node{position:absolute;display:flex;align-items:center;gap:8px;width:172px;min-height:50px;padding:8px 10px;border:1px solid var(--dps-line-strong);border-radius:10px;background:var(--dps-panel);box-shadow:var(--yx-shadow-sm);cursor:default;user-select:none;touch-action:none}.yx-flow-node.selected{border-color:var(--dps-brand)}",
      ".yx-flow-node.run{border-color:var(--yx-warn);box-shadow:0 0 0 3px var(--yx-warn-weak)}.yx-flow-node.ok{border-color:var(--yx-ok)}.yx-flow-node.fail{border-color:var(--yx-danger);box-shadow:0 0 0 3px var(--yx-danger-weak)}.yx-flow-node.wait{border-color:var(--yx-brand)}.yx-flow-node.skip{opacity:.5}",
      ".yx-flow-node-glyph{width:26px;height:26px;flex:none;display:grid;place-items:center;border-radius:8px;color:var(--dsw-alias-bg-base,#fff);font-size:13px}.yx-flow-node-text{min-width:0;flex:1}.yx-flow-node-text b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}.yx-flow-node-text span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--yx-muted);font-size:10.5px;margin-top:2px}",
      ".yx-flow-node-state{position:absolute;top:-8px;right:-8px;min-width:18px;height:18px;display:none;place-items:center;padding:0 4px;border-radius:999px;color:var(--dsw-alias-bg-base,#fff);background:var(--yx-muted);font-size:10px;font-weight:700}.yx-flow-node.run .yx-flow-node-state{display:grid;background:var(--yx-warn)}.yx-flow-node.ok .yx-flow-node-state{display:grid;background:var(--yx-ok)}.yx-flow-node.fail .yx-flow-node-state{display:grid;background:var(--yx-danger)}.yx-flow-node.skip .yx-flow-node-state,.yx-flow-node.wait .yx-flow-node-state{display:grid}.yx-flow-node.wait .yx-flow-node-state{background:var(--yx-brand)}",
      ".yx-flow-port{position:absolute;top:calc(50% - 7px);width:14px;height:14px;padding:0;border:2px solid var(--yx-muted);border-radius:50%;background:var(--yx-panel)}.yx-flow-port[data-side=out]{right:-8px}.yx-flow-port[data-side=in]{left:-8px}",
      // 工作台根内全局层的浮层：应用内通知（右上角）、图片灯箱、图片右键菜单
      ".yx-global-notice{position:absolute;z-index:2147483000;right:22px;top:22px;width:min(380px,calc(100% - 44px));padding:14px 16px;border:1px solid var(--dps-line-strong);border-radius:12px;color:var(--yx-text);background:var(--yx-panel);box-shadow:var(--yx-shadow);font:13px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;animation:yx-slide-in .18s ease-out}.yx-global-notice strong{display:block;margin-bottom:2px;font-size:13.5px;font-weight:650}.yx-global-notice span{display:block;color:var(--yx-muted);font-size:12.5px}",
      ".yx-global-notice-actions{margin-top:10px;display:flex;justify-content:flex-end;gap:8px}.yx-global-notice-actions button{min-height:28px;padding:3px 11px;border:1px solid var(--dps-line-strong);border-radius:7px;color:var(--yx-text);background:var(--yx-panel);cursor:pointer;font:inherit;font-size:12.5px}.yx-global-notice-actions button:hover{background:var(--yx-hover)}.yx-global-notice-actions button.primary{color:var(--dsw-alias-bg-base,#fff);border-color:var(--dps-brand-solid);background:var(--dps-brand-solid)}",
      "@keyframes yx-slide-in{from{transform:translateY(-6px);opacity:0}to{transform:none;opacity:1}}@keyframes yx-fade-in{from{opacity:0}to{opacity:1}}",
      ".yx-lightbox{position:absolute;inset:0;z-index:2147483600;display:flex;flex-direction:column;background:rgba(9,12,20,.88);animation:yx-fade-in .16s ease-out}.yx-lightbox-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px;flex:none}.yx-lightbox-bar strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#eef2f9;font-size:13px;font-weight:600}.yx-lightbox-actions{display:flex;flex:none;gap:8px}",
      ".yx-lightbox .dps-btn{color:#fff;border-color:transparent;background:rgba(255,255,255,.14)}.yx-lightbox .dps-btn:hover{background:rgba(255,255,255,.24)}.yx-lightbox-stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;overflow:auto;padding:0 16px 16px}.yx-lightbox-stage img{max-width:100%;max-height:100%;border-radius:10px;box-shadow:0 10px 48px rgba(0,0,0,.5);cursor:zoom-out}.yx-lightbox-stage.yx-zoom img{max-width:none;max-height:none;cursor:zoom-in}",
      ".yx-ctxmenu{position:absolute;z-index:2147483700;min-width:124px;padding:4px;border:1px solid var(--dps-line-strong);border-radius:9px;background:var(--yx-panel);box-shadow:var(--yx-shadow)}.yx-ctxmenu button{display:block;width:100%;min-height:28px;padding:5px 10px;border:0;border-radius:6px;background:transparent;color:var(--yx-text);cursor:pointer;text-align:left;font:inherit;font-size:12.5px}.yx-ctxmenu button:hover{background:var(--yx-hover)}",
      "@container(max-width:430px){.yx-notify-grid,.yx-project-row{grid-template-columns:1fr}.yx-defect-filters .dps-field{width:140px}.yx-pipeline-filters .dps-field{width:150px}.yx-defect-row .yx-inline-status{width:88px}.yx-defect-row-assignee{max-width:96px}.yx-status-row{align-items:stretch;flex-direction:column}.yx-status-row .dps-field{min-width:0;width:auto}}",
      // ---- 本地部署（Jenkins + OrbStack）：页头 → 本机环境卡 → 部署流水线区（标题 / 筛选搜索 → 卡片网格） ----
      ".jd-page{container-type:inline-size;display:grid;gap:14px;min-width:0}",
      ".jd-h2{margin:0;font-size:13.5px;font-weight:650;line-height:1.4;letter-spacing:.01em}",
      ".jd-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}",
      // 环境卡
      ".jd-env-card{padding:14px 16px;border:1px solid var(--dps-line);border-radius:12px;background:var(--dps-panel)}",
      ".jd-env-head{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;margin-bottom:12px}",
      ".jd-env-title{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}",
      ".jd-env-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-left:auto}",
      ".dps-btn.jd-stop-btn{color:var(--dps-text)}",
      ".dps-btn.jd-stop-btn:hover{color:var(--dps-danger);background:var(--dps-danger-weak);border-color:color-mix(in srgb,var(--dps-danger) 30%,var(--dps-line-strong))}",
      ".dps-btn.jd-refreshing .dps-i{animation:jd-spin .9s linear infinite}",
      ".jd-inflight .dps-i{animation:jd-spin 1.05s linear infinite}",
      ".jd-pill{display:inline-flex;align-items:center;gap:5px;min-height:22px;padding:0 9px;border-radius:999px;background:var(--dps-tag);color:var(--dps-muted);font-size:11.5px;font-weight:600;line-height:1.4;white-space:nowrap}",
      ".jd-pill-dot{width:6px;height:6px;flex:none;border-radius:50%;background:currentColor}",
      ".jd-pill.ok{color:var(--dps-ok);background:var(--dps-ok-weak)}",
      ".jd-pill.warn{color:var(--dps-warn);background:var(--dps-warn-weak)}",
      ".jd-pill.danger{color:var(--dps-danger);background:var(--dps-danger-weak)}",
      ".jd-svc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}",
      ".jd-svc{display:flex;align-items:center;gap:10px;min-width:0;min-height:58px;padding:10px 12px;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel2)}",
      ".jd-svc-ico{display:grid;place-items:center;width:32px;height:32px;flex:none;border:1px solid var(--dps-line);border-radius:8px;background:var(--dps-panel);color:var(--dps-muted)}",
      ".jd-svc-ico .dps-i{width:16px;height:16px}",
      ".jd-svc-main{flex:1 1 auto;min-width:0}",
      ".jd-svc-title{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;line-height:1.4}",
      ".jd-svc-name{font-size:13px;font-weight:650}",
      ".jd-svc-state{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;color:var(--dps-muted);font-size:11.5px;font-weight:500}",
      ".jd-svc-state.on{color:var(--dps-ok)}.jd-svc-state.busy{color:var(--dps-warn)}",
      ".jd-svc-sub{margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dps-muted);font-size:11.5px;line-height:1.45}",
      ".jd-svc-sub.jd-mono{font-size:11px}",
      ".jd-svc>.dps-btn{flex:none;min-height:28px;padding:3px 9px;border-radius:7px;background:var(--dps-panel);font-size:12px}",
      // 服务启停进度 / 通用提示 / 动画
      ".jd-dot{display:inline-block;flex:none;width:7px;height:7px;border-radius:50%;background:var(--dps-faint)}",
      ".jd-dot.on{background:var(--dps-ok)}.jd-dot.busy{background:var(--dps-warn)}",
      ".jd-progress{position:relative;height:3px;margin:-2px 0 12px;overflow:hidden;border-radius:2px;background:var(--dps-tag)}",
      ".jd-progress::after{content:\"\";position:absolute;top:0;bottom:0;left:-35%;width:35%;border-radius:2px;background:var(--dps-brand-solid);animation:jd-slide 1.2s ease-in-out infinite}",
      "@keyframes jd-slide{0%{left:-35%}100%{left:100%}}",
      "@keyframes jd-spin{to{transform:rotate(360deg)}}",
      "@keyframes jd-shimmer{0%{background-position:100% 0}100%{background-position:0 0}}",
      ".jd-hint{color:var(--dps-muted);font-size:12px;line-height:1.6}",
      ".jd-inline-error{margin-top:8px;color:var(--dps-danger);font-size:12px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}",
      ".jd-inline-block{margin-top:10px}",
      // 流水线区：标题 + 独立工具栏 + 卡片网格（外层不套大卡片，卡片本身是信息单元）
      ".jd-runs-card{min-width:0}",
      ".jd-runs-head{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;padding:0 2px;margin-bottom:10px}",
      ".jd-runs-title{display:flex;align-items:center;gap:8px;min-width:0}",
      ".jd-count{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:20px;padding:0 6px;border-radius:6px;background:var(--dps-tag);color:var(--dps-muted);font-size:11px;font-weight:600;line-height:20px;font-variant-numeric:tabular-nums}",
      ".jd-updated{margin-left:auto;color:var(--dps-faint);font-size:11.5px;white-space:nowrap;font-variant-numeric:tabular-nums}",
      ".jd-toolbar{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;padding:8px 12px;margin-bottom:12px;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel2)}",
      ".jd-tabs{display:flex;align-items:center;gap:2px;flex-wrap:wrap;min-width:0}",
      ".jd-tab{display:inline-flex;align-items:center;gap:5px;min-height:28px;padding:2px 9px;border:0;border-radius:7px;background:transparent;color:var(--dps-muted);cursor:pointer;font:inherit;font-size:12.5px;line-height:1.4;white-space:nowrap;transition:background .15s,color .15s,box-shadow .15s}",
      ".jd-tab:hover{color:var(--dps-text);background:var(--dps-hover)}",
      ".jd-tab[aria-pressed=true]{color:var(--dps-text);font-weight:600;background:var(--dps-panel);box-shadow:0 0 0 1px var(--dps-line),0 1px 2px rgba(15,23,42,.06)}",
      ".jd-tab-count{min-width:16px;padding:0 4px;border-radius:5px;background:var(--dps-tag);color:var(--dps-muted);font-size:11px;font-weight:600;line-height:17px;text-align:center;font-variant-numeric:tabular-nums}",
      ".jd-tab-count.zero{opacity:.55;font-weight:500}",
      ".jd-tab[aria-pressed=true] .jd-tab-count{background:var(--dps-brand-weak);color:var(--dps-brand);opacity:1}",
      ".jd-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;margin-left:auto}",
      ".jd-search{position:relative;display:flex;align-items:center;flex:0 1 180px;min-width:132px}",
      ".jd-search>.dps-i{position:absolute;left:9px;top:50%;width:14px;height:14px;transform:translateY(-50%);color:var(--dps-faint);pointer-events:none}",
      ".jd-search-input{width:180px;min-width:0;min-height:30px;padding:3px 28px 3px 29px;border-radius:7px;background:var(--dps-panel);font-size:12.5px}",
      ".jd-search-input::-webkit-search-cancel-button{display:none}",
      ".jd-search-clear{position:absolute;right:5px;top:50%;display:grid;place-items:center;width:20px;height:20px;padding:0;border:0;border-radius:5px;background:transparent;color:var(--dps-muted);cursor:pointer;transform:translateY(-50%)}",
      ".jd-search-clear:hover{color:var(--dps-text);background:var(--dps-hover)}",
      ".jd-search-clear .dps-i{width:12px;height:12px}",
      ".jd-sort-wrap{display:flex;align-items:center;gap:5px;flex:none}",
      ".jd-tool-label{color:var(--dps-muted);font-size:11.5px;white-space:nowrap}",
      ".jd-sort{width:auto;min-height:30px;padding:3px 8px;border-radius:7px;background:var(--dps-panel);font-size:12px}",
      // 流水线卡片网格：状态 + 名称 → 分支 / 构建号 / 时间 → 耗时 / 操作
      ".jd-results{min-width:0}",
      ".jd-result-summary{padding:0 2px 8px;color:var(--dps-muted);font-size:11.5px;line-height:1.5}",
      ".jd-result-error{margin:0 0 10px}",
      ".jd-runs{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(226px,100%),1fr));gap:12px;align-items:stretch;min-width:0}",
      ".jd-run{display:flex;flex-direction:column;gap:8px;min-width:0;min-height:132px;padding:12px 12px 10px;border:1px solid var(--dps-line);border-radius:12px;background:var(--dps-panel);transition:border-color .15s,box-shadow .15s}",
      ".jd-run:hover{border-color:var(--dps-line-strong);box-shadow:0 4px 14px rgba(15,23,42,.06)}",
      ".jd-run-ico{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;color:var(--dps-muted);background:var(--dps-tag)}",
      ".jd-run-ico .dps-i{width:15px;height:15px}",
      ".jd-run-ico.tone-ok{color:var(--dps-ok);background:var(--dps-ok-weak)}",
      ".jd-run-ico.tone-danger{color:var(--dps-danger);background:var(--dps-danger-weak)}",
      ".jd-run-ico.tone-warn{color:var(--dps-warn);background:var(--dps-warn-weak)}",
      ".jd-run-ico.tone-info{color:var(--dps-info);background:var(--dps-info-weak)}",
      ".jd-run-ico.tone-info .dps-i{animation:jd-spin 1.1s linear infinite}",
      ".jd-run-top{display:flex;align-items:center;gap:8px;min-width:0}",
      ".jd-run-name-wrap{flex:1 1 auto;min-width:0}",
      ".jd-run-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dps-text);font-size:13.5px;font-weight:650;line-height:1.45}",
      ".jd-run-badge{flex:none;min-height:19px;padding:0 7px;border-radius:5px;font-size:11px;line-height:19px}",
      ".jd-run-badge.tone-ok{color:var(--dps-ok);background:var(--dps-ok-weak)}",
      ".jd-run-badge.tone-danger{color:var(--dps-danger);background:var(--dps-danger-weak)}",
      ".jd-run-badge.tone-warn{color:var(--dps-warn);background:var(--dps-warn-weak)}",
      ".jd-run-badge.tone-info{color:var(--dps-info);background:var(--dps-info-weak)}",
      ".jd-run-badge.tone-muted{color:var(--dps-muted);background:var(--dps-tag)}",
      ".jd-run-meta{display:flex;align-items:center;flex-wrap:nowrap;gap:2px 5px;min-width:0;overflow:hidden;color:var(--dps-muted);font-size:11.5px;line-height:1.55}",
      ".jd-run-meta>span{flex:none;white-space:nowrap}",
      ".jd-run-meta>.jd-branch{flex:0 1 auto;min-width:40px}",
      ".jd-run-meta>.jd-run-meta-note{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}",
      ".jd-run-num{color:var(--dps-text);font-weight:600;font-variant-numeric:tabular-nums}",
      ".jd-run-meta-note{color:var(--dps-muted)}",
      ".jd-meta-sep{color:var(--dps-faint)}",
      ".jd-branch{display:inline-flex;align-items:center;gap:3px;max-width:104px;min-height:20px;padding:0 5px;border-radius:5px;background:var(--dps-tag);color:var(--dps-muted);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10.5px;line-height:1.4}",
      ".jd-branch .dps-i{width:10px;height:10px;flex:none}",
      ".jd-branch span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".jd-run-bottom{display:flex;align-items:center;gap:6px;min-height:30px;margin-top:auto;padding-top:8px;border-top:1px solid var(--dps-line)}",
      ".jd-run-activity{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dps-muted);font-size:11.5px;line-height:1.4;font-variant-numeric:tabular-nums}",
      ".jd-run-activity.is-running{color:var(--dps-info);font-weight:600}",
      ".jd-run-actions{display:flex;align-items:center;gap:3px;margin-left:auto;flex:none}",
      ".dps-btn.jd-run-btn{min-width:72px;min-height:29px;padding:3px 10px;gap:4px;border-color:transparent;border-radius:7px;background:var(--dps-brand-weak);color:var(--dps-brand);font-size:12px;font-weight:600}",
      ".dps-btn.jd-run-btn:hover{background:color-mix(in srgb,var(--dps-brand) 16%,var(--dps-panel));border-color:transparent}",
      ".dps-btn.jd-run-btn:disabled{opacity:1;color:var(--dps-faint);background:var(--dps-tag);cursor:not-allowed}",
      ".jd-run-btn .dps-i{width:13px;height:13px}",
      ".jd-run-btn.is-busy .dps-i{animation:jd-spin 1.1s linear infinite}",
      ".jd-open-btn{display:inline-grid;place-items:center;width:28px;height:28px;padding:0;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--dps-muted);cursor:pointer;transition:background .15s,color .15s,border-color .15s}",
      ".jd-open-btn:hover{color:var(--dps-text);background:var(--dps-panel);border-color:var(--dps-line)}",
      ".jd-open-btn .dps-i{width:14px;height:14px}",
      // 读取中骨架屏（与卡片同尺寸）/ 空态
      ".jd-skeleton{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(226px,100%),1fr));gap:12px}",
      ".jd-skeleton-row{display:flex;flex-direction:column;align-items:flex-start;gap:10px;min-height:132px;padding:13px 12px 10px;border:1px solid var(--dps-line);border-radius:12px;background:var(--dps-panel)}",
      ".jd-sk-circle{width:26px;height:26px;flex:none;border-radius:50%}",
      ".jd-sk-bar{height:10px;border-radius:6px}",
      ".jd-sk-bar.w-name{width:58%;max-width:150px}",
      ".jd-sk-bar.w-meta{width:82%;max-width:190px}",
      ".jd-sk-bar.w-action{width:72px;height:29px;border-radius:7px;margin-top:auto;align-self:flex-end}",
      ".jd-sk-circle,.jd-sk-bar{background:linear-gradient(90deg,var(--dps-tag) 25%,var(--dps-hover) 37%,var(--dps-tag) 63%);background-size:400% 100%;animation:jd-shimmer 1.4s ease infinite}",
      ".jd-empty-state{padding:36px 16px;border:1px dashed var(--dps-line-strong);border-radius:12px;background:var(--dps-panel)}",
      ".jd-empty-ico{display:inline-grid;place-items:center;width:38px;height:38px;margin-bottom:8px;border-radius:10px;background:var(--dps-tag);color:var(--dps-muted)}",
      ".jd-empty-ico .dps-i{width:18px;height:18px}",
      // 抽屉：运行流水线 / 连接设置
      ".jd-dialog-sub{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:-4px}",
      ".jd-recent-note{color:var(--dps-muted);font-size:12px}",
      ".jd-name-chip{display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:2px 8px;border-radius:6px;background:var(--dps-tag);color:var(--dps-text);font-size:12.5px;font-weight:600;line-height:1.5;overflow-wrap:anywhere}",
      ".jd-name-chip .dps-i{width:13px;height:13px;flex:none;color:var(--dps-muted)}",
      ".jd-dialog-desc{margin:-4px 0 2px;color:var(--dps-muted);font-size:12px;line-height:1.6}",
      ".jd-dialog-loading{display:flex;align-items:center;gap:8px;padding:16px 0 6px;color:var(--dps-muted);font-size:12.5px}",
      ".jd-dialog-loading .dps-i{width:15px;height:15px;animation:jd-spin 1.1s linear infinite;color:var(--dps-brand)}",
      ".jd-dialog-error{margin-top:2px;color:var(--dps-danger);font-size:12px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}",
      ".jd-dialog-error:empty{display:none}",
      ".jd-dialog-error:not(:empty){display:flex;align-items:flex-start;gap:6px;padding:8px 10px;border-radius:8px;background:var(--dps-danger-weak)}",
      ".jd-dialog-error .dps-i{width:14px;height:14px;flex:none;margin-top:2px}",
      ".jd-callout{display:flex;align-items:flex-start;gap:7px;padding:9px 11px;border-radius:8px;background:var(--dps-panel2);color:var(--dps-muted);font-size:12px;line-height:1.65}",
      ".jd-callout .dps-i{width:14px;height:14px;flex:none;margin-top:2px}",
      ".jd-callout.warn{background:var(--dps-warn-weak);color:var(--dps-warn)}",
      ".jd-callout.ok{background:var(--dps-ok-weak);color:var(--dps-ok)}",
      ".jd-run-form{margin-top:2px}",
      ".jd-run-form .dps-select,.jd-run-form .dps-input{min-height:34px}",
      ".jd-field-note{margin-top:-4px;color:var(--dps-faint);font-size:11.5px;line-height:1.55}",
      // 响应式：按内容区宽度（.jd-page 容器）折叠，而不是按整个窗口
      "@container (max-width:820px){.jd-tools{width:100%;margin-left:0}.jd-search{flex:1 1 180px}.jd-search-input{width:100%}}",
      "@container (max-width:560px){.jd-env-card{padding:12px 14px}.jd-svc-grid{grid-template-columns:minmax(0,1fr)}.jd-updated{display:none}.jd-sort-wrap{margin-left:auto}}",
      "@container (max-width:420px){.jd-toolbar{padding:8px 10px}.jd-tool-label{display:none}.jd-svc>.dps-btn{padding:3px 7px}.jd-runs,.jd-skeleton{grid-template-columns:minmax(0,1fr)}}",
      "@media(prefers-reduced-motion:reduce){.jd-run-ico.tone-info .dps-i,.jd-run-btn.is-busy .dps-i,.jd-dialog-loading .dps-i,.jd-sk-circle,.jd-sk-bar,.jd-progress::after,.dps-btn.jd-refreshing .dps-i,.jd-inflight .dps-i{animation:none!important}}"
      ,".dps-brand-row{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}"
      ,".dps-deploy-entry{display:inline-flex;align-items:center;justify-content:center;gap:3px;flex:none;min-height:24px;padding:2px 6px;border:1px solid var(--dps-line);border-radius:6px;background:var(--dps-panel);color:var(--dps-muted);cursor:pointer;font:inherit;font-size:11px;line-height:1.4;white-space:nowrap;transition:background .15s,color .15s,border-color .15s}"
      ,".dps-deploy-entry:hover{background:var(--dps-hover);color:var(--dps-text)}"
      ,".dps-deploy-entry.active{background:var(--dps-brand-weak);color:var(--dps-brand);border-color:transparent;font-weight:600}"
      ,".dps-deploy-entry .dps-i{width:12px;height:12px}"
    ].join("");

    // ---- 基础帮助函数 ----
    function el(tag, className, text) {
      const e = document.createElement(tag);
      if (className) e.className = className;
      if (text !== undefined && text !== null) e.textContent = trText(String(text));
      return e;
    }
    // 线性图标（路径取自 Lucide，24 视口）：icon() 生成内联 SVG，颜色跟随所在文字；btn() 第 4 个参数给按钮加前置图标
    const ICONS = {
      overview: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
      review: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
      sessions: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
      activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
      check: '<path d="M20 6 9 17l-5-5"/>',
      arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
      send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
      back: '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
      plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
      more: '<circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
      sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.287 1.288L3 12l5.8 1.9a2 2 0 0 1 1.288 1.287L12 21l1.9-5.8a2 2 0 0 1 1.287-1.288L21 12l-5.8-1.9a2 2 0 0 1-1.288-1.287Z"/><path d="M5 3v4"/><path d="M19 17v4"/><path d="M3 5h4"/><path d="M17 19h4"/>',
      tasks: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
      play: '<circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/>',
      lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
      help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
      messages: '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4c0-1.1.9-2 2-2h8a2 2 0 0 1 2 2v5Z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>',
      list: '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
      file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
      plug: '<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>',
      edit: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
      history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
      trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
      chevron: '<path d="m6 9 6 6 6-6"/>',
      search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
      layers: '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
      // 云效工作台侧栏导航使用的图标（缺陷 / 流水线 / 代码 / 编排）：项目工作台自身不引用，勿当作未使用清掉
      target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
      package: '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
      rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
      route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
      external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
      copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
      refresh: '<path d="M3 12a9 9 0 0 1 15.5-6.4L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.4L3 16"/><path d="M3 21v-5h5"/>',
      power: '<path d="M12 2v10"/><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/>',
      // 本地部署重设计新增：状态图标 / 服务与分支标识 / 搜索清除
      circleCheck: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
      circleX: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
      circleAlert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
      circleMinus: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/>',
      clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
      ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
      loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
      branch: '<path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
      server: '<rect width="20" height="8" x="2" y="2" rx="2"/><rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6 6h.01"/><path d="M6 18h.01"/>',
      x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'
    };
    function icon(name, cls) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "dps-i" + (cls ? " " + cls : ""));
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      svg.innerHTML = ICONS[name] || ICONS.file;
      return svg;
    }
    // React 侧的图标元素：与上面的命令式 icon() 输出相同的 svg（类名 / viewBox / aria-hidden）。
    function iconElement(name, cls) {
      return h("svg", {
        className: "dps-i" + (cls ? " " + cls : ""),
        viewBox: "0 0 24 24",
        "aria-hidden": "true",
        dangerouslySetInnerHTML: { __html: ICONS[name] || ICONS.file }
      });
    }

    function btn(text, className, handler, iconName, trailIconName) {
      const b = el("button", "dps-btn" + (className ? " " + className : ""));
      b.type = "button";
      if (iconName) b.append(icon(iconName));
      if (text) b.append(el("span", "", trText(text)));
      if (trailIconName) b.append(icon(trailIconName));
      if (handler) b.addEventListener("click", handler);
      return b;
    }
    function inputEl(type, placeholder, value) {
      const i = el("input", "dps-input");
      i.type = type || "text";
      if (placeholder) i.placeholder = placeholder;
      if (value !== undefined && value !== null) i.value = value;
      return i;
    }
    function textareaEl(placeholder, value) {
      const t = el("textarea", "dps-textarea");
      t.spellcheck = false;
      if (placeholder) t.placeholder = placeholder;
      if (value !== undefined && value !== null) t.value = value;
      return t;
    }
    function selectEl(options, value) {
      const s = el("select", "dps-select");
      options.forEach((opt) => {
        const o = el("option", "", opt.label);
        o.value = opt.value;
        s.append(o);
      });
      if (value !== undefined && value !== null) s.value = String(value);
      return s;
    }
    function fieldEl(label, control) {
      const w = el("div", "dps-field");
      w.append(el("label", "", trText(label)), control);
      return w;
    }
    function badge(text, cls) { return el("span", "dps-badge " + (cls || ""), text); }
    function fmtTime(iso) {
      if (!iso) return "-";
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso);
      const p = (n) => String(n).padStart(2, "0");
      return `${d.getMonth() + 1}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    }
    function esc(s) { return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

    function rpc(method, args) {
      return fetch(RPC_PATH, {
        method: "POST",
        cache: "no-store",
        headers: { "content-type": "application/json", "cache-control": "no-cache" },
        body: JSON.stringify({ method, args: args || {} })
      }).then((response) => response.text().then((text) => {
        let payload = {};
        try { payload = JSON.parse(text); } catch { /* ignore */ }
        if (!response.ok || !payload.ok) throw new Error(payload.message || ("请求失败（HTTP " + response.status + "）"));
        return payload.data;
      }));
    }
    // 本地部署（Jenkins）独立 RPC 路由，与项目 / 云效互不影响
    function jrpc(method, args) {
      return fetch(JENKINS_RPC_PATH, {
        method: "POST",
        cache: "no-store",
        headers: { "content-type": "application/json", "cache-control": "no-cache" },
        body: JSON.stringify({ method, args: args || {} })
      }).then((response) => response.text().then((text) => {
        let payload = {};
        try { payload = JSON.parse(text); } catch { /* ignore */ }
        if (!response.ok || !payload.ok) throw new Error(payload.message || ("请求失败（HTTP " + response.status + "）"));
        return payload.data;
      }));
    }

    // ---- DSH 输入框 @ 文档引用：引用项目工作台的逻辑文档（项目代号 + DOC 编号），不依赖工作区文件 ----
    // 文档以后改存数据库时，客户端只继续调 doc.referenceList 拿元数据；正文解析仍走 pm_get_doc，协议不变。
    const PM_DOC_REF_SOURCE = "pm-docs";
    const PM_DOC_REF_RULE_ID = "pm-doc-ref";
    const PM_DOC_REF_TTL_MS = 5000;
    const pmDocRefCache = new Map();
    // 会话当前目录（与宿主 sessionDirectory 同口径：实时 workingDirectory 投影 → 列表投影 → 会话 cwd）
    function composerSessionDirectory(sessionId) {
      const sessions = hostServices.sessions;
      if (!sessions) return "";
      try {
        const binding = typeof sessions.binding === "function" ? sessions.binding(sessionId) : null;
        const live = binding && binding.session && binding.session.projections && typeof binding.session.projections.faceOf === "function"
          ? binding.session.projections.faceOf("workingDirectory").getSnapshot()
          : undefined;
        if (typeof live === "string" && live) return live;
      } catch { /* fall through to list snapshot */ }
      try {
        const snap = sessions.list && typeof sessions.list.getSnapshot === "function" ? sessions.list.getSnapshot() : null;
        if (!snap) return "";
        const values = snap.projectionsBySession && snap.projectionsBySession[sessionId] && snap.projectionsBySession[sessionId].values;
        const row = snap.byId && snap.byId[sessionId];
        const dir = (values && values.workingDirectory)
          || (row && row.projectionValues && row.projectionValues.workingDirectory)
          || (row && row.cwd);
        return typeof dir === "string" ? dir : "";
      } catch { return ""; }
    }
    async function loadComposerDocs(sessionId, cwd) {
      const key = sessionId + "|" + cwd;
      const now = Date.now();
      const hit = pmDocRefCache.get(key);
      if (hit && now - hit.at < PM_DOC_REF_TTL_MS) return hit.data;
      const data = await rpc("doc.referenceList", { cwd });
      pmDocRefCache.set(key, { at: Date.now(), data });
      if (pmDocRefCache.size > 40) {
        for (const [k, v] of pmDocRefCache) if (Date.now() - v.at > 60000) pmDocRefCache.delete(k);
      }
      return data;
    }
    function parsePmDocRef(ref) {
      try {
        const v = JSON.parse(String(ref || ""));
        if (v && typeof v.code === "string" && /^DOC-\d+$/.test(v.code)) return v;
      } catch { /* ignore */ }
      return null;
    }
    function pmDocMarker(ref) {
      const v = parsePmDocRef(ref);
      if (v) return `[[${v.code}]]`;
      const code = String(ref || "").match(/DOC-\d+/);
      return code ? `[[${code[0]}]]` : String(ref || "");
    }
    // 一个 '@' 源：排在文件 / 会话引用之前，同一 @ 菜单里以「项目文档」分组出现
    function createPmDocRefSource() {
      return {
        trigger: "@",
        name: PM_DOC_REF_SOURCE,
        order: -10,
        showGroupTitle: false,
        async candidates(session, req) {
          if (!session || !session.sessionId) return [];
          if (req && req.quoted === true) return []; // @"..." 只查工作区文件路径
          const cwd = composerSessionDirectory(session.sessionId);
          if (!cwd) return [];
          let data = null;
          try { data = await loadComposerDocs(session.sessionId, cwd); } catch { return []; }
          if (req && req.signal && req.signal.aborted) return [];
          if (!data || !data.located || !data.project || !Array.isArray(data.docs)) return [];
          const q = String((req && req.query) || "").trim().toLowerCase();
          return data.docs
            .filter((d) => d && typeof d.code === "string" && typeof d.title === "string")
            .filter((d) => !q || d.code.toLowerCase().includes(q) || d.title.toLowerCase().includes(q) || (q === "overview" && d.isOverview))
            .slice(0, 30)
            .map((d) => ({
              name: d.code,
              label: d.title,
              description: `${data.project.code}${d.isOverview ? " · 概览" : ""}`,
              icon: "file",
              section: "项目文档",
              value: JSON.stringify({ projectCode: data.project.code, code: d.code, title: d.title, isOverview: !!d.isOverview })
            }));
        },
        onPick({ candidate }) {
          let v = null;
          try { v = JSON.parse(String((candidate && candidate.value) || "")); } catch { v = null; }
          if (!v || typeof v.code !== "string" || !/^DOC-\d+$/.test(v.code)) return undefined;
          const ref = JSON.stringify({ projectCode: v.projectCode || "", code: v.code, title: v.title || "" });
          return {
            insert: {
              source: PM_DOC_REF_SOURCE,
              ref,
              label: `${v.code} ${v.title || ""}`.trim(),
              clipboardText: `[[${v.code}]]`
            }
          };
        },
        codec: {
          clipboardText: pmDocMarker,
          async serialize(ref) { return pmDocMarker(ref); }
        }
      };
    }
    // 已发送 / 排队消息里的 [[DOC-xxx]] 渲染为文档引用 chip（模型看到的序列化文本仍是 [[DOC-xxx]]）
    const pmDocRefRule = {
      id: PM_DOC_REF_RULE_ID,
      order: 25,
      match(text, from) {
        const re = /\[\[(DOC-\d+)\]\]/g;
        re.lastIndex = from;
        const m = re.exec(text);
        if (!m) return undefined;
        return { id: PM_DOC_REF_RULE_ID, start: m.index, end: m.index + m[0].length, data: { code: m[1] } };
      }
    };
    function DocRefChip({ node, raw }) {
      const code = node && node.data && typeof node.data.code === "string" ? node.data.code : String(raw || "文档");
      return h("span", { className: "dps-chat-doc-ref", title: `项目文档 ${code}（引用，正文由 agent 按需读取）` },
        h("span", { className: "dps-chat-doc-ref-mark", "aria-hidden": true }, "@"),
        h("span", { className: "dps-chat-doc-ref-code" }, code));
    }

    // ---- 文案映射 ----
    // 状态 / 分类词表：按当前 locale 惰性取值（getter），所以全站 20+ 处 L.x[key] 的调用点无需逐个改。
    function localizedLabels(raw, prefix) {
      const out = {};
      for (const key of Object.keys(raw)) {
        Object.defineProperty(out, key, {
          enumerable: true,
          get() {
            const k = prefix + "." + key;
            const text = tr(k);
            return text === k ? raw[key] : text;
          }
        });
      }
      return out;
    }
    const L = {
      task: localizedLabels({"todo":"待开始","doing":"进行中","reviewing":"审核中","review":"待验收","done":"已完成","cancelled":"已取消","blocked":"被阻塞"}, "status.task"),
      doc: localizedLabels({"draft":"草稿","published":"已发布"}, "status.doc"),
      specCat: localizedLabels({"coding-style":"编码规范","api-convention":"接口约定","db-convention":"库表约定","commit":"提交规范","test":"测试规范","env":"环境约定","preference":"习惯偏好","lessons":"踩坑记录","other":"其他"}, "status.specCat"),
      review: localizedLabels({"requested":"已发起","running":"审核中","passed":"通过","failed":"不通过","changes_requested":"已打回","closed":"已关闭","stale":"已过期"}, "status.review"),
      reviewType: localizedLabels({"working-tree":"未提交代码","sessions":"按会话记录","commit-range":"提交范围"}, "status.reviewType"),
      conformance: localizedLabels({"yes":"符合","partial":"部分符合","no":"不符合"}, "status.conformance"),
      sev: localizedLabels({"blocker":"阻塞","major":"主要","minor":"次要","info":"提示"}, "status.sev"),
      cat: localizedLabels({"scope":"范围","conformance":"符合度","spec-violation":"规范","bug":"缺陷","security":"安全","performance":"性能","style":"风格","docs":"文档"}, "status.cat"),
      exp: localizedLabels({"met":"满足","partial":"部分满足","unmet":"未满足","n/a":"不适用"}, "status.exp")
    };;
    const DIMS = [["scope", "① 范围：是否有额外改动"], ["conformance", "② 符合度：是否实现描述的每一点"], ["spec-violation", "③ 规范：是否违反启用规范"], ["quality", "④ 质量：缺陷 / 安全 / 性能 / 风格"], ["docs", "⑤ 文档：需求与文档是否需同步"]];
    const dimOf = (cat) => ["bug", "security", "performance", "style"].includes(cat) ? "quality" : cat;

    // ---- 迷你 Markdown 渲染（先转义再解析，含 [[X]] 交叉引用） ----
    function inlineMd(text) {
      let s = esc(text);
      s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
      s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
      s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
      s = s.replace(/\[\[([A-Z]+-[0-9]+)\]\]/g, '<span class="dps-xref" data-code="$1">$1</span>');
      return s;
    }
    // opts.hints：整段被全角括号包住的占位说明（如总览模板里的「（项目背景说明）」）加 dps-doc-hint 弱化显示
    function mdToHtml(src, opts) {
      const lines = String(src ?? "").split(/\r?\n/);
      const out = [];
      let inCode = false, listMode = null;
      const hintCls = (text) => (opts && opts.hints && /^（[^（）]*）$/.test(text.trim())) ? ' class="dps-doc-hint"' : "";
      const closeList = () => { if (listMode) { out.push("</" + listMode + ">"); listMode = null; } };
      for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        const line = raw.replace(/\s+$/, "");
        if (/^```/.test(line)) {
          closeList();
          if (inCode) { out.push("</pre>"); inCode = false; }
          else { out.push("<pre>"); inCode = true; }
          continue;
        }
        if (inCode) { out.push(esc(raw)); continue; }
        if (!line.trim()) { closeList(); continue; }
        if (/^\s*\|.*\|\s*$/.test(line)) {
          closeList();
          const rows = [];
          while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i].replace(/\s+$/, ""))) { rows.push(lines[i]); i++; }
          i--;
          const parsed = rows.map((row) => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
          const hasHeader = parsed.length > 1 && parsed[1].every((c) => /^:?-+:?$/.test(c));
          const rowHtml = (tag, cells) => "<tr>" + cells.map((c) => `<${tag}>` + inlineMd(c) + `</${tag}>`).join("") + "</tr>";
          out.push("<table>");
          if (hasHeader) out.push("<thead>" + rowHtml("th", parsed[0]) + "</thead>");
          out.push("<tbody>" + (hasHeader ? parsed.slice(2) : parsed).map((r) => rowHtml("td", r)).join("") + "</tbody></table>");
          continue;
        }
        const heading = line.match(/^(#{1,4})\s+(.*)$/);
        if (heading) {
          closeList();
          const level = Math.min(heading[1].length, 3);
          out.push(`<h${level}>` + inlineMd(heading[2]) + `</h${level}>`);
          continue;
        }
        if (/^(---|\*\*\*)\s*$/.test(line)) { closeList(); out.push("<hr/>"); continue; }
        const quote = line.match(/^>\s?(.*)$/);
        if (quote) { closeList(); out.push("<blockquote>" + inlineMd(quote[1]) + "</blockquote>"); continue; }
        const ul = line.match(/^\s*[-*]\s+(.*)$/);
        if (ul) {
          if (listMode !== "ul") { closeList(); out.push("<ul>"); listMode = "ul"; }
          out.push("<li" + hintCls(ul[1]) + ">" + inlineMd(ul[1]) + "</li>");
          continue;
        }
        const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
        if (ol) {
          if (listMode !== "ol") { closeList(); out.push("<ol>"); listMode = "ol"; }
          out.push("<li" + hintCls(ol[1]) + ">" + inlineMd(ol[1]) + "</li>");
          continue;
        }
        closeList();
        out.push("<p" + hintCls(line) + ">" + inlineMd(line) + "</p>");
      }
      closeList();
      if (inCode) out.push("</pre>");
      return out.join("");
    }

      // ---- 工作台 ----
      function createWorkspace(onRequestClose) {
        let root = null;
        let shellEl = null;
        let headEl = null;
        let mainEl = null;
        let drawer = null;
        let toastWrap = null;
        let toastHostEl = null;
        let toastRoot = null;
        let yxOverlayHostEl = null;
        let yxOverlayRoot = null;
        let popMenuHostEl = null;
        let popMenuRoot = null;
        let drawerHostEl = null;
        let drawerRoot = null;
        let drawerReturnFocus = null;

      // 记忆上次打开的项目/页签（刷新或重开工作台回到原处）
      const LS_PROJECT = "dps.lastProjectId";
      const LS_TAB = "dps.lastTab";
      const LS_MODE = "dps.mode";           // 侧栏「项目 | 云效」当前模式
      const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
      const lsSet = (k, v) => {
        try {
          if (v === null || v === undefined) localStorage.removeItem(k);
          else localStorage.setItem(k, String(v));
        } catch { /* 隐私模式等场景忽略 */ }
      };

      const state = {
        deviceName: "",
        dshWorkspaces: [],     // 左侧 DSH 工作区列表（{id,title,path}），用于绑定下拉
        bindings: [],          // { id, projectId, deviceName, dshWorkspaceName, localPath }
        projects: [],
        activeProjectId: null,
        bundle: null,          // { project, users, docs, requirements, modules, phases, tasks, specs, sessions, activity, stage }
        tab: "overview",
        deployView: false,      // 项目工作台页内视图：本地部署面板（不占导航页签，返回后恢复原页签）
        deployReturnMode: null, // 从云效模式点开本地部署时记住来源，返回时回到云效
        taskOpen: new Set(),
        subtaskFilters: {},
        taskFilterStatus: "",
        taskFilterType: "",
        taskFilterQ: "",
        docSelectedId: null,
        docMode: "read",
        docPart: "business",    // 双文本文档当前查看的正文：business 业务正文 / impl 实现链路附卷
        docSearchQ: "",         // 文档树按标题模糊搜索（输入时只重绘文档树列表，保留搜索框焦点）
        docView: "docs",        // 文档页视图：docs 文档列表 / trash 垃圾箱
        trashSelectedId: null,  // 垃圾箱当前预览的文档 id
        selectedReviewId: null,
        selectedSessions: [],
        panelTaskId: null,        // 右侧详情面板当前打开的任务；renderAll 时据此按最新数据重绘
        mode: lsGet(LS_MODE) === "yunxiao" ? "yunxiao" : "project",  // 侧栏「项目 | 云效」当前模式（记忆上次选择）
        scrollReset: true         // 下一次 renderAll 是否把内容区滚回顶部（切页签 / 切项目 / 切选中项时置位）
      };

      // Toast 模块：React 组件声明式渲染（首个从命令式 DOM 迁出的模块）。
      // 消息队列由小 store 持有；React 不可用 / slot 无 react-dom 时退回原命令式节点。
      const toastItems = [];
      const toastListeners = new Set();
      let toastSeq = 0;
      function notifyToast() { for (const listener of [...toastListeners]) listener(); }
      function dismissToast(id) {
        const index = toastItems.findIndex((item) => item.id === id);
        if (index < 0) return;
        toastItems.splice(index, 1);
        notifyToast();
      }
      function pushToast(message, isError) {
        const id = ++toastSeq;
        toastItems.push({ id, message: String(message), error: Boolean(isError) });
        while (toastItems.length > 5) toastItems.shift();
        notifyToast();
        setTimeout(() => dismissToast(id), 3600);
      }
      function ToastHost() {
        const [items, setItems] = React.useState(() => toastItems.slice());
        React.useEffect(() => {
          const onChange = () => setItems(toastItems.slice());
          toastListeners.add(onChange);
          onChange();
          return () => { toastListeners.delete(onChange); };
        }, []);
        return h("div", { className: "dps-toast-wrap", role: "status", "aria-live": "polite" },
          items.map((item) => h("div", {
            key: item.id,
            className: "dps-toast" + (item.error ? " error" : ""),
            role: item.error ? "alert" : "status"
          }, item.message)));
      }
      function toast(message, isError) {
        const text = trText(message);
        if (toastRoot) { pushToast(text, isError); return; }
        if (!toastWrap) return;
        const item = el("div", "dps-toast" + (isError ? " error" : ""), text);
        item.setAttribute("role", isError ? "alert" : "status");
        toastWrap.append(item);
        setTimeout(() => item.remove(), 3600);
      }
      function run(promise, busyEl) {
        if (busyEl) busyEl.classList.add("dps-loading");
        return promise.finally(() => { if (busyEl) busyEl.classList.remove("dps-loading"); });
      }

      // 全局浮动 ⋯ 菜单：状态进 store，由 React 组件（PopMenuView）声明式渲染；锚点在 root 内，不被表格裁切。
      let popMenuState = { open: false, anchor: null, items: [], seq: 0 };
      let popMenuAnchor = null;
      const popMenuListeners = new Set();
      let popMenuSeq = 0;
      function setPopMenu(patch) {
        popMenuState = { ...popMenuState, ...patch };
        for (const listener of [...popMenuListeners]) listener();
      }
      function subscribePopMenu(listener) {
        popMenuListeners.add(listener);
        return () => { popMenuListeners.delete(listener); };
      }
      function getPopMenuState() { return popMenuState; }
      function closePopMenu() {
        if (popMenuAnchor) {
          popMenuAnchor.classList.remove("open");
          popMenuAnchor.setAttribute("aria-expanded", "false");
          popMenuAnchor = null;
        }
        if (popMenuState.open) setPopMenu({ open: false, anchor: null, items: [] });
      }
      function openPopMenu(anchorBtn, items) {
        if (!root) return;
        if (popMenuState.open && popMenuState.anchor === anchorBtn) { closePopMenu(); return; }
        closePopMenu();
        const valid = (items || []).filter(Boolean);
        if (!valid.length) return;
        popMenuAnchor = anchorBtn;
        popMenuAnchor.classList.add("open");
        popMenuAnchor.setAttribute("aria-expanded", "true");
        setPopMenu({ open: true, anchor: anchorBtn, items: valid, seq: ++popMenuSeq });
      }
      function PopMenuItem({ item, onPick }) {
        if (item.sep) return h("div", { className: "dps-menu-sep" });
        if (item.heading) return h("div", { className: "dps-menu-heading" }, item.heading);
        const pick = item.doc || item.review;
        const className = "dps-menu-item"
          + (item.danger ? " danger" : "")
          + (item.toc ? " dps-toc-item" : "")
          + (pick ? " dps-doc-option" + (pick.active ? " active" : "") : "");
        const children = [];
        if (item.toc) {
          children.push(h("span", { className: "dps-toc-num" }, String(item.index).padStart(2, "0")));
          children.push(h("span", { className: "dps-toc-label" }, item.label));
        } else if (pick) {
          children.push(iconElement(pick.icon || (item.doc ? (item.doc.isOverview ? "overview" : "file") : "review")));
          const metaChildren = [h("code", null, pick.code)];
          if (item.doc && item.doc.isOverview) metaChildren.push(h("span", null, tr("popmenu.pinned")));
          for (const node of (pick.meta || [])) metaChildren.push(node);
          if (pick.active) metaChildren.push(h("span", null, tr("popmenu.current")));
          children.push(h("span", { className: "dps-doc-option-copy" },
            h("span", { className: "dps-doc-option-title" }, pick.title),
            h("span", { className: "dps-doc-option-meta" }, ...metaChildren)
          ));
          if (pick.active) children.push(iconElement("check"));
        } else {
          if (item.icon) children.push(iconElement(item.icon));
          children.push(h("span", null, item.label));
        }
        return h("button", {
          type: "button",
          role: "menuitem",
          className,
          "aria-current": pick && pick.active ? "true" : undefined,
          onClick: (event) => {
            event.stopPropagation();
            onPick();
          }
        }, ...children);
      }
      function PopMenuView({ menu }) {
        const ref = React.useRef(null);
        const [position, setPosition] = React.useState({ left: 0, top: 0, seq: -1 });
        React.useLayoutEffect(() => {
          const node = ref.current;
          const anchor = menu.anchor;
          if (!node || !anchor || !root) return;
          const rr = root.getBoundingClientRect();
          const br = anchor.getBoundingClientRect();
          const mw = node.offsetWidth || 160;
          const mh = node.offsetHeight || 100;
          let left = br.right - rr.left - mw;
          if (left < 8) left = Math.max(8, br.left - rr.left);
          if (left + mw > rr.width - 8) left = Math.max(8, rr.width - mw - 8);
          let top = br.bottom - rr.top + 4;
          if (top + mh > rr.height - 8) top = Math.max(8, br.top - rr.top - mh - 4);
          setPosition({ left: Math.round(left), top: Math.round(top), seq: menu.seq });
          // 列表较长时，打开后直接露出当前项，避免每次从头滚动查找
          const activeDoc = node.querySelector(".dps-doc-option.active");
          if (activeDoc) {
            const at = activeDoc.offsetTop;
            const ab = at + activeDoc.offsetHeight;
            if (ab > node.clientHeight) node.scrollTop = ab - node.clientHeight + 6;
            if (at < node.scrollTop) node.scrollTop = Math.max(0, at - 6);
          }
        }, [menu]);
        const ready = position.seq === menu.seq;
        const className = "dps-pop-menu"
          + (menu.items.some((it) => it.toc) ? " dps-toc-menu" : "")
          + (menu.items.some((it) => it.doc || it.review) ? " dps-doc-menu" : "");
        return h("div", {
          ref,
          className,
          role: "menu",
          style: { left: position.left + "px", top: position.top + "px", visibility: ready ? "visible" : "hidden" }
        }, menu.items.map((item, index) => h(PopMenuItem, {
          key: index,
          item,
          onPick: () => { closePopMenu(); if (typeof item.onClick === "function") item.onClick(); }
        })));
      }
      function PopMenuHost() {
        const menu = React.useSyncExternalStore(subscribePopMenu, getPopMenuState, getPopMenuState);
        return menu.open ? h(PopMenuView, { key: menu.seq, menu }) : null;
      }
      // 行尾折叠菜单按钮（低频 / 危险操作收纳入口）
      function rowMenuBtn(items, label) {
        const b = el("button", "dps-icon-btn dps-row-more");
        b.type = "button";
        b.title = label || "更多操作";
        b.setAttribute("aria-label", label || "更多操作");
        b.append(icon("more"));
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          openPopMenu(b, items);
        });
        return b;
      }

      // 抽屉 / 对话框外壳：React 渲染（DrawerHost）；内容仍由调用方 buildContent(body) 命令式填充，
      // 便于先把外壳的生命周期/焦点/键盘行为交给 React，再逐步迁移各个对话框内容。
      let drawerModel = { open: false, seq: 0, build: null, wide: false, side: false, restore: null };
      let drawerSeq = 0;
      const drawerListeners = new Set();
      function setDrawerModel(patch) {
        drawerModel = { ...drawerModel, ...patch };
        for (const listener of [...drawerListeners]) listener();
      }
      function subscribeDrawer(listener) {
        drawerListeners.add(listener);
        return () => { drawerListeners.delete(listener); };
      }
      function getDrawerModel() { return drawerModel; }

      // opts.side：右侧详情面板（不遮挡列表，遮罩不拦截点击）；其余弹窗保持居中
      function openDrawer(buildContent, wide, restore, opts) {
        closePopMenu();
        const side = Boolean(opts && opts.side);
        const active = document.activeElement;
        if (active && active !== document.body && !(drawer && drawer.contains(active))) drawerReturnFocus = active;
        setDrawerModel({ open: true, seq: ++drawerSeq, build: buildContent, wide: Boolean(wide), side, restore: restore || null });
      }
      function closeDrawer() {
        if (drawerModel.open) setDrawerModel({ open: false, seq: ++drawerSeq, build: null, restore: null, side: false });
        state.panelTaskId = null;
        const back = drawerReturnFocus;
        drawerReturnFocus = null;
        if (back && back.isConnected && typeof back.focus === "function") back.focus({ preventScroll: true });
      }
      function DrawerView({ model }) {
        const dialogRef = React.useRef(null);
        const bodyRef = React.useRef(null);
        const footHostRef = React.useRef(null);
        React.useLayoutEffect(() => {
          const dialog = dialogRef.current;
          const body = bodyRef.current;
          if (!dialog || !body) return;
          body.textContent = "";
          if (typeof model.build === "function") model.build(body);
          // 底部操作栏移出滚动区，固定在弹窗 / 面板底部（与右上角关闭按钮同理，不随内容滚走）。
          // 嵌套 React root（如 formModal 的表单）提交后标题 / 脚部节点才出现，所以用 MutationObserver 在 childList 变化时同步元数据。
          const syncMeta = () => {
            const foot = body.querySelector(":scope > .dps-dialog-foot");
            if (foot && footHostRef.current && !footHostRef.current.contains(foot)) footHostRef.current.append(foot);
            const heading = body.querySelector("h3");
            if (heading) {
              if (heading.id !== "dps-dialog-title") heading.id = "dps-dialog-title";
              if (dialog.getAttribute("aria-labelledby") !== "dps-dialog-title") {
                dialog.setAttribute("aria-labelledby", "dps-dialog-title");
                dialog.removeAttribute("aria-label");
              }
            } else if (!dialog.getAttribute("aria-labelledby")) {
              dialog.setAttribute("aria-label", "对话框");
            }
          };
          syncMeta();
          let observer = null;
          if (typeof MutationObserver === "function") {
            observer = new MutationObserver(() => syncMeta());
            observer.observe(body, { childList: true, subtree: true });
          }
          if (body.classList.contains("wide")) dialog.classList.add("wide");
          if (model.restore && Number.isFinite(model.restore.scrollTop)) body.scrollTop = model.restore.scrollTop;
          if (model.restore && model.restore.focus) {
            const { kind, key } = model.restore.focus;
            const pressed = kind === "choice" ? '[aria-pressed="true"]' : "";
            const target = dialog.querySelector(`[data-ask-kind="${kind}"][data-ask-key="${key}"]${pressed}`);
            if (target) target.focus({ preventScroll: true });
          }
          if (!dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true });
          return () => {
            if (observer) observer.disconnect();
            const roots = [...body.querySelectorAll("[data-dps-react-root]")].map((node) => node.__dpsReactRoot).filter(Boolean);
            // 避免在另一个 React root 的提交过程中同步 unmount（React 18 会告警）。
            setTimeout(() => { for (const root of roots) { try { root.unmount(); } catch { /* 已卸载 */ } } }, 0);
          };
        }, [model.seq]);
        return h("div", {
          className: "dps-dialog" + (model.wide ? " wide" : ""),
          ref: dialogRef,
          tabIndex: -1,
          role: "dialog",
          "aria-modal": model.side ? undefined : "true"
        },
          h("button", { type: "button", className: "dps-close dps-dialog-close", title: "关闭", "aria-label": "关闭", onClick: closeDrawer }, "×"),
          h("div", { className: "dps-dialog-body", ref: bodyRef }),
          h("div", { ref: footHostRef, style: { display: "contents" } })
        );
      }
      // 页面级的 React 根：renderAll 重建 mainEl 前统一 unmount。
      const pageReactRoots = new Set();
      function mountPageReact(container, element) {
        const root = ReactDomClient.createRoot(container);
        pageReactRoots.add(root);
        root.render(element);
      }
      function DrawerHost() {
        const model = React.useSyncExternalStore(subscribeDrawer, getDrawerModel, getDrawerModel);
        return h("div", {
          className: "dps-drawer" + (model.side ? " side" : "") + (model.open ? "" : " dps-hidden"),
          ref: (node) => { drawer = node; }
        }, model.open ? h(DrawerView, { key: model.seq, model }) : null);
      }
      function ConfirmModalBody({ title, message, onConfirm, danger, okLabel }) {
        const [busy, setBusy] = React.useState(false);
        const confirm = () => {
          if (busy) return;
          setBusy(true);
          Promise.resolve().then(onConfirm)
            .catch((e) => toast(e instanceof Error ? e.message : String(e), true))
            .finally(() => setBusy(false));
        };
        return h(React.Fragment, null,
          h("h3", null, title),
          h("p", null, message),
          h("div", { className: "dps-dialog-actions" },
            h("button", { type: "button", className: "dps-btn", onClick: closeDrawer }, h("span", null, "取消")),
            h("button", { type: "button", className: "dps-btn " + (danger ? "danger-solid" : "primary"), disabled: busy, onClick: confirm },
              h("span", null, okLabel || "确认"))
          )
        );
      }
      function confirmModal(title, message, onConfirm, danger, okLabel) {
        openDrawer((body) => mountDrawerReact(body, h(ConfirmModalBody, { title, message, onConfirm, danger: Boolean(danger), okLabel })));
      }

      // ---- 云效工作台接入：云效段代码在文件末尾（createYunxiaoWorkbench 等），这里只负责外壳——模式切换、侧栏、内容区分发 ----
      let yxWorkbench = null;
      let yxNotifier = null;
      let yxUnsub = null;
      // 惰性创建（首次进入云效模式 / 挂载时启动通知轮询）；把项目工作台的能力桥接给云效段
      function ensureYunxiao() {
        if (yxWorkbench) return yxWorkbench;
        yxHost.root = root;
        yxHost.pageHead = pageHead;
        yxHost.showToast = toast;
        yxHost.openSession = (sessionId) => { openHostSession(sessionId, null); };
        yxHost.syncSide = syncYxSide;
        yxHost.viewportHeight = () => (mainEl ? mainEl.clientHeight : 0) || window.innerHeight || 900;
        // 缺陷通知：只有某个账号 + 项目开启了通知才会真正轮询；点通知 → 切到云效并打开对应缺陷
        yxNotifier = createDefectNotifier({ onOpen: (items) => switchMode("yunxiao").then(() => yxWorkbench.openNotifiedDefects(items)) });
        yxUnsub = yxNotifier.subscribe(() => syncYxSide());
        yxWorkbench = createYunxiaoWorkbench(yxNotifier);
        yxNotifier.start();
        return yxWorkbench;
      }
      // 只重绘侧栏（页签选中、未读角标、账号 / 项目名、引擎状态），不动内容区
      function syncYxSide() {
        if (state.mode !== "yunxiao" || !headEl || !yxWorkbench || !mainEl) return;
        headEl.textContent = "";
        headEl.append(buildYxSide());
      }
      function switchMode(mode) {
        const next = mode === "yunxiao" ? "yunxiao" : "project";
        const wasDeploy = state.deployView;
        if (wasDeploy) { state.deployView = false; state.deployReturnMode = null; jdStop(); }
        if (state.mode !== next) {
          state.mode = next;
          lsSet(LS_MODE, next === "yunxiao" ? "yunxiao" : null);
          closePanel();
          closePopMenu();
          if (next === "project") {
            yxWorkbench?.stop();
            yxCloseAll();
          }
          state.scrollReset = true;
          renderAll();
        } else if (wasDeploy) {
          state.scrollReset = true;
          renderAll();
        }
        if (next === "yunxiao") ensureYunxiao().start();
        return Promise.resolve();
      }
      // 品牌行 +「项目 | 云效」模式切换（两种模式的侧栏共用；云效段带未读缺陷数角标）
      function buildBrand() {
        const wrap = el("div", "dps-mode-wrap");
        const top = el("div", "dps-brand-row");
        const brand = el("div", "dps-brand");
        brand.append(el("div", "dps-logo", "PM"), el("span", "", tr("app.name")));
        const entry = el("button", "dps-deploy-entry" + (state.deployView ? " active" : ""));
        entry.type = "button";
        entry.title = tr("deploy.title");
        entry.setAttribute("aria-label", tr("deploy.title"));
        entry.append(icon("rocket"), el("span", "", tr("deploy.label")));
        entry.addEventListener("click", (e) => { e.stopPropagation(); openDeployView(); });
        top.append(brand, entry);
        wrap.append(top);
        const mode = el("div", "dps-mode-switch");
        mode.setAttribute("role", "tablist");
        mode.setAttribute("aria-label", tr("mode.label"));
        mode.append(modeBtn("project", tr("mode.project")), modeBtn("yunxiao", tr("mode.yunxiao")));
        wrap.append(mode);
        return wrap;
      }
      function modeBtn(key, label) {
        const active = state.mode === key;
        const b = el("button", "dps-mode-btn" + (active ? " active" : ""), label);
        b.type = "button";
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", String(active));
        if (key === "yunxiao" && !active) {
          const unread = yxNotifier ? yxNotifier.snapshot().unreadCount : 0;
          if (unread) b.append(el("span", "dps-mode-count", String(unread)));
        }
        b.addEventListener("click", (e) => { e.stopPropagation(); switchMode(key); });
        return b;
      }
      // 云效模式侧栏：账号 / 项目切换器 + 8 个页签 + 底部引擎状态
      function buildYxSide() {
        const info = ensureYunxiao().navInfo();
        const side = el("aside", "dps-side");
        side.append(buildBrand());
        const proj = el("button", "dps-proj");
        proj.type = "button";
        proj.title = "切换账号 / 项目";
        const copy = el("div", "dps-proj-copy");
        copy.append(el("span", "dps-proj-name", info.subtitle));
        proj.append(copy, icon("chevron"));
        proj.addEventListener("click", (e) => { e.stopPropagation(); openPopMenu(proj, yxAccountMenu()); });
        side.append(proj);
        const nav = el("nav", "dps-nav");
        nav.setAttribute("aria-label", "云效导航");
        YX_TABS.forEach((item) => {
          const b = el("button", "dps-nav-item" + (info.tab === item.key ? " active" : ""));
          b.type = "button";
          b.append(icon(item.icon), el("span", "dps-nav-label", trText(item.label)));
          if (item.key === "defects" && info.unread) b.append(el("span", "dps-nav-count alert", String(info.unread)));
          b.addEventListener("click", () => yxWorkbench.setTab(item.key));
          nav.append(b);
        });
        side.append(nav);
        const foot = el("div", "dps-side-foot");
        const meta = el("div", "dps-side-meta");
        if (info.engine) meta.append(el("div", "", info.engine));
        const actions = el("div", "dps-side-actions");
        actions.append(el("span", "dps-spacer"), expandBtn());
        if (typeof onRequestClose === "function") actions.append(closeBtn());
        foot.append(meta, actions);
        side.append(foot);
        return side;
      }
      // 账号 / 项目切换菜单：账号一键切换；项目与工作区绑定在设置页维护
      function yxAccountMenu() {
        const server = yxWorkbench.accountInfo();
        const items = [];
        if (!server.accounts.length) {
          items.push({ label: "新增云效账号", icon: "plus", onClick: () => yxWorkbench.setTab("overview") });
        } else {
          items.push({ heading: "切换账号" });
          server.accounts.forEach((account) => items.push({
            label: account.name,
            icon: account.id === server.selectedAccountId ? "check" : null,
            onClick: () => {
              if (account.id === server.selectedAccountId) return;
              run(yxWorkbench.selectAccount(account.id), mainEl).catch((e) => toast(e instanceof Error ? e.message : String(e), true));
            }
          }));
        }
        items.push({ sep: true }, { label: "账号与项目设置", icon: "plug", onClick: () => yxWorkbench.setTab("overview") });
        return items;
      }

      // 通用表单弹窗：fields: [{key,label,type,options,value,placeholder,span}]
      // 通用表单弹窗内容：React 组件（作为各调用方共用的表单 dialog）。
      function FormField({ field: f, value, onChange, listId }) {
        let control;
        if (f.type === "textarea") {
          control = h("textarea", {
            className: "dps-textarea", spellCheck: false, placeholder: f.placeholder || undefined,
            value: value ?? "", readOnly: Boolean(f.readonly), onChange: (e) => onChange(e.target.value)
          });
        } else if (f.type === "select") {
          control = h("select", {
            className: "dps-select", value: String(value ?? ""),
            onChange: (e) => onChange(e.target.value)
          }, (f.options || []).map((o, i) => h("option", { key: i + ":" + String(o.value), value: String(o.value) }, o.label)));
        } else if (f.type === "checkbox") {
          control = h("input", {
            type: "checkbox", checked: Boolean(value), readOnly: Boolean(f.readonly),
            onChange: (e) => onChange(e.target.checked)
          });
        } else {
          control = h("input", {
            className: "dps-input", type: f.type === "number" || f.type === "date" ? f.type : "text",
            placeholder: f.placeholder || undefined, value: value ?? "", readOnly: Boolean(f.readonly),
            ...(listId ? { list: listId } : {}),
            onChange: (e) => onChange(e.target.value)
          });
        }
        return h("div", { className: "dps-field" },
          h("label", null, f.label),
          control,
          listId && (f.suggestions || []).length ? h("datalist", { id: listId },
            f.suggestions.map((s, i) => h("option", { key: i, value: s }))) : null
        );
      }
      function FormModalBody({ opt }) {
        const fields = opt.fields || [];
        const [values, setValues] = React.useState(() => {
          const initial = {};
          for (const f of fields) {
            initial[f.key] = f.type === "checkbox" ? Boolean(f.value) : f.type === "select" ? String(f.value ?? "") : (f.value ?? "");
          }
          return initial;
        });
        const [busy, setBusy] = React.useState(false);
        const setValue = (key, value) => setValues((prev) => ({ ...prev, [key]: value }));
        const submit = () => {
          if (busy) return;
          const next = {};
          for (const f of fields) {
            const value = values[f.key];
            next[f.key] = f.type === "checkbox" ? Boolean(value)
              : f.type === "number" ? (value === "" || value == null ? null : Number(value))
              : value;
          }
          setBusy(true);
          Promise.resolve(opt.onSubmit(next))
            .then(() => { closeDrawer(); })
            .catch((e) => toast(e instanceof Error ? e.message : String(e), true))
            .finally(() => setBusy(false));
        };
        return h(React.Fragment, null,
          h("h3", null, opt.title),
          opt.note ? h("div", { className: "dps-muted" }, opt.note) : null,
          h("div", { className: "dps-form" }, fields.map((f) => {
            const listId = f.suggestions && f.suggestions.length ? "dps-list-" + String(opt.title || "").replace(/\s/g, "") + "-" + f.key : null;
            return h(FormField, { key: f.key, field: f, value: values[f.key], onChange: (v) => setValue(f.key, v), listId });
          })),
          h("div", { className: "dps-dialog-actions" },
            h("button", { type: "button", className: "dps-btn", onClick: closeDrawer }, h("span", null, "取消")),
            h("button", { type: "button", className: "dps-btn " + (opt.submitCls || "primary"), disabled: busy, onClick: submit },
              h("span", null, opt.submitLabel || "保存"))
          )
        );
      }
      // 在抽屉 body 内挂一个 React 子 root（DrawerView 卸载时会按 data-dps-react-root 清理）。
      function mountDrawerReact(body, element) {
        const host = el("div", "dps-react-in-drawer");
        host.style.display = "contents";
        host.setAttribute("data-dps-react-root", "");
        body.append(host);
        const root = ReactDomClient.createRoot(host);
        host.__dpsReactRoot = root;
        root.render(element);
      }
      function formModal(opt) {
        openDrawer((body) => mountDrawerReact(body, h(FormModalBody, { opt })));
      }

      // ---- 数据加载 ----
      function loadMeta() {
        return Promise.all([
          rpc("project.list").then((data) => {
            state.deviceName = data.deviceName || "";
            state.projects = data.projects || [];
            state.bindings = data.bindings || [];
            if (state.activeProjectId && !state.projects.some((p) => p.id === state.activeProjectId)) {
              state.activeProjectId = null;
              state.bundle = null;
            }
          }),
          rpc("dsh.workspace.list").then((data) => {
            state.dshWorkspaces = data.workspaces || [];
          }).catch(() => { state.dshWorkspaces = []; })
        ]);
      }
      // 发送标记的本地兜底：个别热更新/旧宿主没有 task.answer.sent 时，当前设备仍能显示“已发送”并阻止重复发送
      const LS_SENT_ANSWERS = "dps.sentAnswers.v1";
      function localSentMap() {
        try {
          const value = JSON.parse(localStorage.getItem(LS_SENT_ANSWERS) || "{}");
          return value && typeof value === "object" ? value : {};
        } catch { return {}; }
      }
      function rememberLocalSent(task, handoffAt, replies) {
        try {
          const map = localSentMap();
          map[`${task.id}:${handoffAt}`] = (replies || []).map((r) => r.at).filter(Boolean);
          localStorage.setItem(LS_SENT_ANSWERS, JSON.stringify(map));
        } catch { /* 隐私模式等场景忽略 */ }
      }
      function applyLocalSent(bundle) {
        if (!bundle || !Array.isArray(bundle.tasks)) return bundle;
        const map = localSentMap();
        for (const task of bundle.tasks) {
          const latest = Array.isArray(task.handoffs) && task.handoffs.length ? task.handoffs[task.handoffs.length - 1] : null;
          const sentAts = latest ? map[`${task.id}:${latest.at}`] : null;
          if (!Array.isArray(sentAts)) continue;
          for (const reply of task.responses || []) {
            if (reply && reply.handoffAt === latest.at && !reply.sentAt && sentAts.includes(reply.at)) reply.sentAt = new Date().toISOString();
          }
        }
        return bundle;
      }
      // opts.restore：恢复上次页签；opts.fresh：新建项目后直接进入总览文档（阅读态，正文由 agent 沟通后写入）
      function openProject(id, opts = {}) {
        closePanel();
        state.deployView = false;
        state.deployReturnMode = null;
        jdStop();
        return rpc("project.open", { id }).then((bundle) => {
          state.bundle = applyLocalSent(bundle);
          state.scrollReset = true;
          state.activeProjectId = bundle.project.id;
          lsSet(LS_PROJECT, bundle.project.id);
          // 页签：恢复上次 → 否则看概览；新建项目（fresh）直接落到主流程当前步去填概览文档
          const stage = bundle.stage || { steps: [] };
          const validTabs = ["overview", "docs", "tasks", "reviews", "sessions", "activity"];
          const savedTab = opts.restore ? lsGet(LS_TAB) : null;
          const freshTab = opts.fresh && stage.current
            ? ((stage.steps || []).find((s) => s.key === stage.current) || {}).tab
            : null;
          state.tab = (savedTab && validTabs.includes(savedTab)) ? savedTab : (freshTab || "overview");
          if (!opts.restore) {
            state.taskOpen = new Set();
            state.subtaskFilters = {};
          }
          if (!state.subtaskFilters) state.subtaskFilters = {};
          state.docSelectedId = bundle.docs.length ? (bundle.docs.find((d) => d.isOverview) || bundle.docs[0]).id : null;
          state.docMode = "read";
          state.docPart = "business";
          state.taskFilterStatus = "";
          state.taskFilterType = "";
          state.taskFilterQ = "";
          state.docSearchQ = "";
          state.docView = "docs";
          state.trashSelectedId = null;
          state.selectedSessions = [];
          lsSet(LS_TAB, state.tab);
        });
      }
      // 回到项目列表（记忆一并清除）
      function goToList() {
        closePanel();
        state.deployView = false;
        state.deployReturnMode = null;
        jdStop();
        state.bundle = null;
        state.activeProjectId = null;
        state.selectedSessions = [];
        lsSet(LS_PROJECT, null);
        rerenderAtTop();
      }
      function reloadBundle() {
        if (!state.bundle) return Promise.resolve();
        return rpc("project.open", { id: state.bundle.project.id }).then((bundle) => {
          state.bundle = applyLocalSent(bundle);
          if (!state.docSelectedId || !bundle.docs.some((d) => d.id === state.docSelectedId)) {
            state.docSelectedId = bundle.docs.length ? (bundle.docs.find((d) => d.isOverview) || bundle.docs[0]).id : null;
            state.docPart = "business";
          }
          if (state.trashSelectedId && !(bundle.trashDocs || []).some((d) => d.id === state.trashSelectedId)) {
            state.trashSelectedId = null;
          }
        });
      }
      function refreshAll() {
        return loadMeta()
          .then(() => (state.bundle ? reloadBundle() : Promise.resolve()))
          .then(renderAll)
          .catch((e) => toast(e instanceof Error ? e.message : String(e), true));
      }

      // ---- 派生数据 ----
      const B = () => state.bundle;
      function docTree() {
        const docs = B().docs;
        const roots = docs.filter((d) => !d.parentId);
        const render = (list, depth) => list.flatMap((d) => [{ d, depth }, ...render(docs.filter((c) => c.parentId === d.id), depth + 1)]);
        return render(roots, 0);
      }

      // ---- 通用块：页头 / 卡片 / 空态 / 动态列表 ----
      function pageHead(title, desc, actions) {
        const head = el("header", "dps-page");
        const copy = el("div", "dps-page-copy");
        copy.append(el("h1", "dps-page-title", trText(title)));
        if (desc) copy.append(el("p", "dps-page-desc", trText(desc)));
        head.append(copy);
        const acts = (actions || []).filter(Boolean);
        if (acts.length) {
          const box = el("div", "dps-page-actions");
          acts.forEach((a) => box.append(a));
          head.append(box);
        }
        return head;
      }
      function cardEl(title, desc, actions) {
        const card = el("div", "dps-card");
        if (!title) return card;
        const head = el("div", "dps-card-head");
        head.append(el("h3", "", title));
        if (desc) head.append(el("small", "", desc));
        const acts = (actions || []).filter(Boolean);
        if (acts.length) {
          const box = el("div", "dps-actions-cell");
          acts.forEach((a) => box.append(a));
          head.append(box);
        }
        card.append(head);
        return card;
      }
      function emptyState(title, text, actions) {
        const box = el("div", "dps-empty");
        box.append(el("strong", "", trText(title)), el("div", "", trText(text)));
        const acts = (actions || []).filter(Boolean);
        if (acts.length) {
          const cta = el("div", "dps-empty-cta");
          acts.forEach((a) => cta.append(a));
          box.append(cta);
        }
        return box;
      }
      function activityList(items) {
        const list = el("div", "dps-activity");
        if (!items.length) { list.append(el("div", "dps-muted", "暂无动态")); return list; }
        items.forEach((a) => {
          const row = el("div", "dps-act");
          row.append(el("time", "", fmtTime(a.at)), el("span", "", a.summary));
          list.append(row);
        });
        return list;
      }
      function expandBtn() {
        const b = el("button", "dps-icon-btn dps-expand-btn", "⤢");
        b.type = "button";
        b.title = "大屏显示";
        b.setAttribute("aria-label", "大屏显示");
        b.addEventListener("click", () => {
          const on = root.classList.toggle("dps-root-large");
          root.querySelectorAll(".dps-expand-btn").forEach((x) => x.classList.toggle("active", on));
        });
        return b;
      }
      function closeBtn() {
        const b = el("button", "dps-close", "×");
        b.type = "button";
        b.title = tr("sidebar.closeShort");
        b.setAttribute("aria-label", tr("sidebar.close"));
        b.addEventListener("click", onRequestClose);
        return b;
      }

      // ---- 侧栏：品牌 / 项目切换 / 六个页签 / 设备、工作区与操作 ----
      const NAV = [
        { key: "overview", label: () => tr("nav.overview"), icon: "overview" },
        { key: "docs", label: () => tr("nav.docs"), icon: "file" },
        { key: "tasks", label: () => tr("nav.tasks"), icon: "tasks" },
        { key: "reviews", label: () => tr("nav.reviews"), icon: "review" },
        { key: "sessions", label: () => tr("nav.sessions"), icon: "sessions" },
        { key: "activity", label: () => tr("nav.activity"), icon: "activity" }
      ];
      function buildSide() {
        const p = B().project;
        const side = el("aside", "dps-side");
        side.append(buildBrand());

        const proj = el("button", "dps-proj");
        proj.type = "button";
        proj.title = tr("project.switch");
        const copy = el("div", "dps-proj-copy");
        copy.append(el("span", "dps-proj-name", p.name));
        proj.append(copy, icon("chevron"));
        proj.addEventListener("click", (e) => {
          e.stopPropagation();
          // 本设备已绑定工作区的项目排前面（● 标记）
          const boundIds = new Set(state.bindings.filter((b) => b.deviceName === state.deviceName).map((b) => b.projectId));
          const ordered = state.projects.slice().sort((a, b) =>
            ((boundIds.has(b.id) ? 1 : 0) - (boundIds.has(a.id) ? 1 : 0)) || a.code.localeCompare(b.code)
          );
          openPopMenu(proj, [
            { label: tr("project.all"), icon: "back", onClick: goToList },
            { sep: true },
            { heading: tr("project.switch") },
            ...ordered.map((x) => ({
              label: (x.id === p.id ? "" : (boundIds.has(x.id) ? "● " : "")) + x.name,
              icon: x.id === p.id ? "check" : null,
              onClick: () => {
                if (x.id === p.id) return;
                run(openProject(x.id), mainEl).then(renderAll).catch((err) => toast(err.message, true));
              }
            })),
            { sep: true },
            { label: tr("project.new"), icon: "plus", onClick: () => projectForm(null) }
          ]);
        });
        side.append(proj);

        const summary = B().summary || {};
        const needsUser = B().tasks.filter((t) => taskNeedsAction(t)).length;
        const counts = {
          docs: { n: B().docs.length },
          tasks: { n: B().tasks.filter((t) => !t.parentTaskId && !["done", "cancelled"].includes(t.status)).length, alert: needsUser > 0 },
          reviews: { n: (summary.openReviews || []).length, alert: (summary.openReviews || []).length > 0 },
          sessions: { n: (B().sessions || []).length }
        };
        const nav = el("nav", "dps-nav");
        nav.setAttribute("aria-label", tr("sidebar.navigation"));
        NAV.forEach((item) => {
          const b = el("button", "dps-nav-item" + (state.tab === item.key ? " active" : ""));
          b.type = "button";
          b.title = item.title;
          b.append(icon(item.icon), el("span", "dps-nav-label", item.label()));
          const c = counts[item.key];
          if (c && c.n) b.append(el("span", "dps-nav-count" + (c.alert ? " alert" : ""), String(c.n)));
          b.addEventListener("click", () => goTab(item.key));
          nav.append(b);
        });
        side.append(nav);

        const binding = state.bindings.find((b) => b.projectId === p.id && b.deviceName === state.deviceName);
        const foot = el("div", "dps-side-foot");
        const meta = el("div", "dps-side-meta");
        meta.append(el("div", "", "设备 " + state.deviceName));
        if (binding) {
          const ws = el("div", "", "工作区 " + binding.dshWorkspaceName);
          ws.title = binding.dshWorkspaceName;
          meta.append(ws);
        } else {
          // 未绑定：给直接入口，而不是一句需要自己去菜单里找的状态文字
          meta.append(btn("绑定工作区", "dps-btn-sm", () => bindingForm(p), "plug"));
        }
        const actions = el("div", "dps-side-actions");
        actions.append(rowMenuBtn(projectMenuItems(p), "项目操作"), el("span", "dps-spacer"), expandBtn());
        if (typeof onRequestClose === "function") actions.append(closeBtn());
        foot.append(meta, actions);
        side.append(foot);
        return side;
      }

      // ---- 弹窗表单 ----
      // 本设备尚未被其它项目占用的 DSH 工作区（同一工作区只能绑定一个项目）
      function freeWorkspaceTitles(exceptProjectId) {
        const used = new Set(
          state.bindings
            .filter((b) => b.deviceName === state.deviceName && b.projectId !== exceptProjectId)
            .map((b) => b.dshWorkspaceName)
        );
        return state.dshWorkspaces.filter((w) => w.title && !used.has(w.title));
      }
      function bindingForm(project) {
        if (!project) { toast("请先打开或选择项目", true); return; }
        const existing = state.bindings.find((b) => b.projectId === project.id && b.deviceName === state.deviceName);
        const free = freeWorkspaceTitles(project.id);
        const current = existing ? state.dshWorkspaces.find((w) => w.title === existing.dshWorkspaceName) : null;
        const options = [];
        if (current && !free.some((w) => w.title === current.title)) options.push({ value: current.title, label: current.title + "（当前）" });
        free.forEach((w) => options.push({ value: w.title, label: w.title + (w.path ? "  ·  " + w.path : "") }));
        if (!options.length) { toast("没有可用的工作区，请先在「绑定管理」解绑", true); return; }
        formModal({
          title: "绑定本机工作区",
          fields: [
            { key: "deviceName", label: "设备", type: "text", value: state.deviceName, readonly: true },
            // 从左侧 DSH 工作区列表下拉选择，不手填；路径随注册表自动带上
            { key: "dshWorkspaceName", label: "工作区", type: "select", options, value: existing ? existing.dshWorkspaceName : options[0].value }
          ],
          onSubmit: (v) => {
            const ws = state.dshWorkspaces.find((w) => w.title === v.dshWorkspaceName);
            return rpc("binding.save", { deviceName: v.deviceName, dshWorkspaceName: v.dshWorkspaceName, localPath: ws ? ws.path : "", projectId: project.id })
              .then((res) => {
                if (res && Array.isArray(res.bindings)) state.bindings = res.bindings;
                toast("已绑定");
                return refreshAll();
              });
          }
        });
      }
      function BindingsModalBody() {
        const [bindings, setBindings] = React.useState(() => state.bindings.slice());
        const [busyId, setBusyId] = React.useState(null);
        const unbind = (b) => {
          if (busyId != null) return;
          setBusyId(b.id);
          rpc("binding.delete", { id: b.id }).then((res) => {
            if (res && Array.isArray(res.bindings)) state.bindings = res.bindings;
            closeDrawer();
            toast("已解绑");
            return refreshAll();
          }).catch((e) => toast(e.message, true)).finally(() => setBusyId(null));
        };
        return h(React.Fragment, null,
          h("h3", null, "绑定管理"),
          bindings.length
            ? bindings.map((b, index) => {
              const p = state.projects.find((x) => x.id === b.projectId);
              return h("div", { className: "dps-handoff", key: b.id ?? index },
                h("div", { className: "dps-handoff-head" },
                  h("b", null, p ? p.name : "#" + b.projectId),
                  h("span", null, `${b.deviceName} → ${b.dshWorkspaceName}`),
                  b.localPath ? h("span", null, b.localPath) : null,
                  h("span", { className: "dps-spacer" }),
                  h("span", null, "绑定于 " + fmtTime(b.createdAt)),
                  h("button", {
                    type: "button",
                    className: "dps-btn dps-btn-sm danger",
                    disabled: busyId === b.id,
                    onClick: () => unbind(b)
                  }, h("span", null, "解绑"))
                )
              );
            })
            : h("div", { className: "dps-muted" }, "暂无绑定"),
          h("div", { className: "dps-dialog-actions" },
            h("button", { type: "button", className: "dps-btn", onClick: closeDrawer }, h("span", null, "关闭"))
          )
        );
      }
      function bindingsModal() {
        openDrawer((body) => mountDrawerReact(body, h(BindingsModalBody)));
      }
      function projectForm(project) {
        const isEdit = Boolean(project);
        const fields = [
          { key: "code", label: "项目代号", type: "text", value: project ? project.code : "", placeholder: "PAY" },
          { key: "name", label: "项目名称", type: "text", value: project ? project.name : "" },
          { key: "description", label: "描述", type: "textarea", value: project ? project.description : "" }
        ];
        if (!isEdit) {
          // 建项目 + 绑定本机工作区一步完成：只列尚未占用的 DSH 工作区；唯一空闲时默认选中
          const free = freeWorkspaceTitles(null);
          fields.push({
            key: "dshWorkspaceName",
            label: "绑定本机工作区（可选）",
            type: "select",
            options: [{ value: "", label: "暂不绑定" }, ...free.map((w) => ({ value: w.title, label: w.title + (w.path ? "  ·  " + w.path : "") }))],
            value: free.length === 1 ? free[0].title : ""
          });
        }
        formModal({
          title: isEdit ? "项目设置" : "新建项目",
          fields,
          onSubmit: (v) => {
            if (isEdit) {
              const patch = { name: v.name, description: v.description };
              return rpc("project.update", { id: project.id, patch })
                .then(() => { toast("已保存"); return refreshAll(); });
            }
            const ws = state.dshWorkspaces.find((w) => w.title === v.dshWorkspaceName);
            const bind = v.dshWorkspaceName
              ? { deviceName: state.deviceName, dshWorkspaceName: v.dshWorkspaceName, localPath: ws ? ws.path : "" }
              : null;
            delete v.dshWorkspaceName;
            return rpc("project.create", { ...v, bind })
              .then(({ project: created }) => {
                toast("项目已创建");
                return loadMeta().then(() => openProject(created.id, { fresh: true })).then(renderAll);
              });
          }
        });
      }

      // ---- 项目列表页（全部项目；一设备多项目，每项目可绑定各自工作区） ----
      // 项目级操作菜单：侧栏底部 ⋯ 与项目卡片 ⋯ 共用同一份，避免两处入口各写一套
      function projectMenuItems(p) {
        return [
          { label: "项目设置", icon: "edit", onClick: () => projectForm(p) },
          { label: "绑定本机工作区", icon: "plug", onClick: () => bindingForm(p) },
          { label: "绑定管理", icon: "plug", onClick: () => bindingsModal() },
          { sep: true },
          {
            label: "删除项目", icon: "trash", danger: true, onClick: () => {
              confirmModal("删除项目", `删除项目「${p.name}」？有未完成任务时无法删除。`, () => {
                rpc("project.delete", { id: p.id }).then(() => {
                  state.bundle = null;
                  state.activeProjectId = null;
                  closeDrawer();
                  refreshAll();
                  toast("项目已删除");
                });
              }, true, "删除");
            }
          }
        ];
      }
      function ProjectListBody() {
        if (!state.projects.length) {
          return h("div", { className: "dps-empty" },
            h("strong", null, trText("还没有项目")),
            h("div", null, ""),
            h("div", { className: "dps-empty-cta" },
              h("button", { type: "button", className: "dps-btn primary", onClick: () => projectForm(null) },
                iconElement("plus"), h("span", null, trText("新建"))))
          );
        }
        return h("div", { className: "dps-cards" }, state.projects.map((p) => {
          const binding = state.bindings.find((b) => b.projectId === p.id && b.deviceName === state.deviceName);
          return h("div", { className: "dps-pcard-wrap", key: p.id },
            h("button", {
              type: "button", className: "dps-pcard",
              onClick: () => { run(openProject(p.id), mainEl).then(renderAll).catch((e) => toast(e.message, true)); }
            },
              h("div", { className: "dps-pcard-top" },
                h("span", { className: "dps-pcard-code" }, p.code),
                h("span", { className: "dps-pcard-name" }, p.name),
                h("span", { className: "dps-spacer" }),
                iconElement("arrow")
              ),
              h("div", { className: "dps-pcard-desc" }, p.description || "（无描述）"),
              h("div", { className: "dps-pcard-foot" },
                binding
                  ? h("span", { className: "dps-badge creating" }, "工作区 " + binding.dshWorkspaceName)
                  : h("span", { className: "dps-badge draft" }, "未绑定"),
                h("span", { className: "dps-spacer" }),
                h("span", null, "更新 " + fmtTime(p.updatedAt))
              )
            ),
            h("button", {
              type: "button", className: "dps-icon-btn dps-row-more dps-pcard-more",
              title: `项目操作（${p.name}）`, "aria-label": `项目操作（${p.name}）`,
              onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, projectMenuItems(p)); }
            }, iconElement("more"))
          );
        }));
      }
      function renderProjectList(container, headSlot) {
        headSlot.append(pageHead(tr("app.name"), tr("page.projectsCount", { count: state.projects.length }), [
          btn("本地部署", "", openDeployView, "rocket"),
          btn("云效工作台", "", () => switchMode("yunxiao"), "plug"),
          rowMenuBtn([{ label: "绑定管理", icon: "plug", onClick: () => bindingsModal() }], "更多操作"),
          btn("新建", "primary", () => projectForm(null), "plus"),
          expandBtn(),
          typeof onRequestClose === "function" ? closeBtn() : null
        ]));
        mountPageReact(container, h(ProjectListBody));
      }

      // ---- 项目详情页：按页签渲染「页头 + 内容」 ----
      // 切换视图（页签 / 选中项）时让内容区回到顶部；同类重绘（操作后刷新）保留滚动位置，避免点完一项列表跳回顶部
      function rerenderAtTop() { state.scrollReset = true; renderAll(); }
      function closePanel() { if (state.panelTaskId) closeDrawer(); }
      function goTab(key) {
        closePanel();
        if (state.deployView) { state.deployView = false; state.deployReturnMode = null; jdStop(); }
        state.tab = key;
        lsSet(LS_TAB, key);
        rerenderAtTop();
      }

      // ---- 发起会话（通用）：新建 DSH 会话 → 跳到会话页 → 输入框预填（流程文件用宿主内置 @ 引用 chip 折叠显示） ----
      // 会话页挂载并绑定后，经 conversation.input 写入草稿并把 @playbook 引用替换为文件 chip（显示 task.md）；
      // 宿主无 chip 通道或拒绝插入时保留短提示词原文（含 @ 相对引用 / 绝对路径），不自动发送
      // 宿主输入框是 Lexical contenteditable：insertReference 后编辑器选区停在 chip 之后（文本中间）。
      // 用 conversation.input 的语义草稿快照重新载入（restoreDraft 会 selectEnd），再等输入框挂载后 focus，
      // 光标便落在整段文本末尾；只有拿不到快照 API 的旧版 textarea 宿主才回退到 DOM 选区。
      function focusComposerAtEnd(input) {
        try {
          const snapshot = input && input.draftSnapshot;
          if (!snapshot || !Array.isArray(snapshot.references)) return false;
          if (typeof input.setDraft !== "function" || typeof input.focus !== "function") return false;
          input.setDraft(snapshot);
          return true;
        } catch { return false; }
      }
      function placeTextareaCaretAtEnd(expectedDraft) {
        let tries = 0;
        const apply = () => {
          let matches = [];
          try {
            matches = Array.from(document.querySelectorAll("[data-composer-card] textarea")).filter((t) => t.value === expectedDraft);
          } catch { matches = []; }
          const el = matches.find((t) => t.getClientRects().length > 0) || matches[0] || null;
          if (!el) { if (++tries < 30) setTimeout(apply, 100); return; }
          try {
            const end = el.value.length;
            el.focus({ preventScroll: true });
            el.setSelectionRange(end, end);
          } catch { /* ignore */ }
        };
        if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => requestAnimationFrame(apply));
        else setTimeout(apply, 0);
      }
      function placeComposerCaretAtEnd(input, expectedDraft) {
        if (!focusComposerAtEnd(input)) { placeTextareaCaretAtEnd(expectedDraft); return; }
        // 输入框可能还没挂载：等该会话编辑器的 rootElement 绑定后再聚焦，focus 恢复的是已收尾的选区
        let tries = 0;
        const focus = () => {
          try {
            const editor = input.editor;
            const root = editor && typeof editor.getRootElement === "function" ? editor.getRootElement() : null;
            if (editor && typeof editor.getRootElement === "function" && !root) { if (++tries < 100) setTimeout(focus, 100); return; }
            input.focus();
          } catch { /* ignore */ }
        };
        focus();
      }
      function seedHostComposer(sessionId, res) {
        const sessions = hostServices.sessions;
        const conversation = hostServices.conversation;
        if (!sessions || typeof sessions.scope !== "function" || !conversation || !conversation.input || typeof conversation.input.for !== "function") return false;
        // 只是打开已有会话（res 为空、没有预填内容）时不要写草稿，否则会把该会话已有的输入清空
        if (!res || typeof res !== "object" || (!res.prompt && !(res.composer && res.composer.ref))) return false;
        const composer = res && res.composer;
        const plainText = (res && res.prompt) || "";
        let attempts = 0;
        let draftSets = 0;
        const retry = () => { if (++attempts < 100) setTimeout(attempt, 100); };
        const attempt = () => {
          try {
            const scope = sessions.scope(sessionId);
            if (!scope) { retry(); return; }
            const input = conversation.input.for(scope);
            if (typeof input.setDraft !== "function") { retry(); return; }
            if (!composer || !composer.ref) {
              if (res.appendDraft) {
                // 打开已有会话「继续沟通」：在用户已有草稿后追加一条短消息，不覆盖未发送内容
                const snapNow = input.state && typeof input.state.getSnapshot === "function" ? input.state.getSnapshot() : null;
                if (!snapNow) { retry(); return; }
                const current = typeof snapNow.draft === "string" ? snapNow.draft : "";
                const nextDraft = current.includes(plainText)
                  ? current
                  : (current.trim() ? current.replace(/\s+$/, "") + "\n\n" + plainText : plainText);
                if (snapNow.draft !== nextDraft) {
                  if (draftSets >= 8) return;
                  draftSets += 1;
                  input.setDraft(nextDraft);
                  retry();
                  return;
                }
                placeComposerCaretAtEnd(input, nextDraft);
                return;
              }
              input.setDraft(plainText);
              placeComposerCaretAtEnd(input, plainText);
              return;
            }
            const fullText = composer.before + composer.ref + composer.after;
            const snap = input.state && typeof input.state.getSnapshot === "function" ? input.state.getSnapshot() : null;
            if (!snap) { retry(); return; }
            if (snap.draft !== fullText) {
              if (draftSets >= 3) return; // 宿主不接受该草稿：保留现状
              draftSets += 1;
              input.setDraft(fullText);
              retry();
              return;
            }
            if (typeof input.insertReference !== "function" || snap.draftRev === undefined) {
              placeComposerCaretAtEnd(input, snap.draft); // 无 chip 通道：保留纯文本短提示词，光标同样收尾
              return;
            }
            const start = composer.before.length;
            const chip = {
              source: "reference",
              ref: composer.ref,
              label: composer.label || "playbook",
              clipboardText: composer.clipboardText || composer.ref,
              ...(composer.appearance ? { appearance: composer.appearance } : {})
            };
            const inserted = input.insertReference(chip, { draftRev: snap.draftRev, start, end: start + composer.ref.length });
            if (!inserted) { retry(); return; }
            const next = input.state && typeof input.state.getSnapshot === "function" ? input.state.getSnapshot() : null;
            placeComposerCaretAtEnd(input, next ? next.draft : "");
          } catch { retry(); }
        };
        setTimeout(attempt, 100);
        return true;
      }
      // 打开宿主会话：uiWorkspace.openSession（与宿主自身打开会话同一入口）；等新会话出现在清单后再打开
      function openHostSession(sessionId, res, onFail) {
        const sessions = hostServices.sessions;
        const uiWorkspace = hostServices.uiWorkspace;
        const open = uiWorkspace && typeof uiWorkspace.openSession === "function"
          ? () => uiWorkspace.openSession(sessionId)
          : (sessions && typeof sessions.open === "function" ? () => sessions.open(sessionId) : null);
        if (!open) return false;
        const listed = () => {
          try {
            const snap = sessions && sessions.list && typeof sessions.list.getSnapshot === "function" ? sessions.list.getSnapshot() : null;
            return !snap || !snap.byId ? true : Boolean(snap.byId[sessionId]);
          } catch { return true; }
        };
        let settled = false;
        let unsub = null;
        let timer = null;
        const finish = () => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          if (unsub) { try { unsub(); } catch { /* ignore */ } unsub = null; }
          let ok = true;
          try { open(); } catch { ok = false; }
          if (!ok) { if (typeof onFail === "function") onFail(); return; }
          seedHostComposer(sessionId, res);
        };
        if (listed()) { finish(); return true; }
        timer = setTimeout(finish, 6000);
        try {
          if (sessions && sessions.list && typeof sessions.list.subscribe === "function") {
            unsub = sessions.list.subscribe(() => { if (listed()) finish(); });
          }
        } catch { /* ignore */ }
        let ticks = 0;
        const poll = () => {
          if (settled) return;
          if (listed()) { finish(); return; }
          if (++ticks < 60) setTimeout(poll, 100);
        };
        setTimeout(poll, 100);
        return true;
      }
      // 直接把续作说明发回已打开的原执行会话：优先走会话作用域的 conversation.send(text)，不覆盖用户已有草稿
      // 结果卡回答优先走插件触发通知；仅旧宿主缺接口时退化为普通会话消息
      function sendHostMessage(sessionId, text, onSent, onFail, meta) {
        let settled = false;
        let tries = 0;
        let timer = null;
        const finish = (fn, arg) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          if (typeof fn === "function") { try { fn(arg); } catch { /* ignore */ } }
        };
        const scopedConversation = () => {
          try {
            const sessions = hostServices.sessions;
            const scope = sessions && typeof sessions.scope === "function" ? sessions.scope(sessionId) : null;
            if (!scope) return null;
            // DSH 的 scoped service 必须经 scope.get('conversation') 取，直接读属性可能拿到根上下文实例而丢掉会话作用域
            const conversation = typeof scope.get === "function" ? scope.get("conversation") : scope.conversation;
            return conversation || null;
          } catch { return null; }
        };
        const sendOrdinary = (conversation) => {
          let result;
          try { result = conversation.send(text); } catch (error) { finish(onFail, error); return; }
          Promise.resolve(result).then(() => finish(onSent)).catch((error) => finish(onFail, error));
        };
        const attempt = () => {
          if (settled) return;
          const conversation = scopedConversation();
          if (conversation) {
            // 首选：工作台作为插件把回答作为「任务通知」投回原执行会话，唤醒 agent 但不显示为用户聊天气泡
            if (meta && meta.taskId && meta.handoffAt) {
              rpc("task.answer.dispatch", {
                id: meta.taskId, handoffAt: meta.handoffAt, sessionId, text
              }).then(() => finish(onSent)).catch((error) => {
                const message = error instanceof Error ? error.message : String(error);
                // 旧宿主尚未热更新到该接口时兼容：退化为普通会话消息，至少不丢回答
                if (/未知操作/.test(message) && typeof conversation.send === "function") sendOrdinary(conversation);
                else finish(onFail, error);
              });
              return;
            }
            if (typeof conversation.send === "function") { sendOrdinary(conversation); return; }
          }
          if (++tries < 180) { timer = setTimeout(attempt, 100); return; }
          finish(onFail, new Error("原会话界面尚未就绪"));
        };
        attempt();
        return true;
      }
      function SessionManualModalBody({ hint, wsName, promptText }) {
        const copy = () => { navigator.clipboard?.writeText(promptText).then(() => toast("已复制")).catch(() => {}); };
        return h(React.Fragment, null,
          h("h3", null, "手动发起会话"),
          hint ? h("div", { className: "dps-callout warn" }, hint) : null,
          h("div", { className: "dps-muted" }, `在左侧工作区「${wsName}」新建会话，粘贴提示词后发送。`),
          h("div", { className: "dps-field" },
            h("label", null, "提示词"),
            h("textarea", { className: "dps-textarea", spellCheck: false, readOnly: true, value: promptText, style: { minHeight: "88px" } })
          ),
          h("div", { className: "dps-dialog-actions" },
            h("button", { type: "button", className: "dps-btn", onClick: closeDrawer }, h("span", null, "关闭")),
            h("button", { type: "button", className: "dps-btn primary", onClick: copy }, iconElement("copy"), h("span", null, "复制"))
          )
        );
      }
      function sessionManualModal(hint, wsName, promptText) {
        openDrawer((body) => mountDrawerReact(body, h(SessionManualModalBody, { hint, wsName, promptText })));
      }
      function SessionCreatedModalBody({ res }) {
        const promptText = res.prompt || "";
        const copy = () => { navigator.clipboard?.writeText(promptText).then(() => toast("已复制")).catch(() => {}); };
        const open = () => {
          if (openHostSession(res.sessionId, res, () => toast("无法自动打开，请在左侧工作区列表点击该会话", true))) closeDrawer();
          else toast("无法自动打开，请在左侧工作区列表点击该会话", true);
        };
        return h(React.Fragment, null,
          h("h3", null, "会话已创建"),
          h("div", { className: "dps-muted" }, "未能自动打开：可在左侧工作区列表找到它，粘贴提示词后发送。"),
          h("div", { className: "dps-muted" }, "会话 ID：" + res.sessionId),
          h("div", { className: "dps-dialog-actions" },
            h("button", { type: "button", className: "dps-btn", onClick: closeDrawer }, h("span", null, "关闭")),
            h("button", { type: "button", className: "dps-btn", onClick: copy }, iconElement("copy"), h("span", null, "复制提示词")),
            h("button", { type: "button", className: "dps-btn primary", onClick: open }, h("span", null, "打开"))
          )
        );
      }
      function sessionCreatedModal(res) {
        openDrawer((body) => mountDrawerReact(body, h(SessionCreatedModalBody, { res })));
      }
      // opts: { kind: execute | review | review-sessions | doc | docs-init | task | custom, taskCode?, reviewCode?, docCode?, docCodes?, sessionIds?, prompt? }
      function startSession(opts) {
        const project = B().project;
        const o = opts || {};
        const binding = state.bindings.find((b) => b.projectId === project.id && b.deviceName === state.deviceName);
        if (!binding) {
          // 未绑定：直接给出绑定表单（绑定可能刚保存而前端未刷新时先拉一次最新绑定再判断）
          if (o._refreshed) { bindingForm(project); return; }
          loadMeta()
            .then(() => { renderAll(); startSession(Object.assign({}, o, { _refreshed: true })); })
            .catch((e) => toast(e instanceof Error ? e.message : String(e), true));
          return;
        }
        toast(o.toast || "正在新建会话…");
        rpc("session.start", {
          projectId: project.id,
          kind: o.kind || "custom",
          taskCode: o.taskCode || "",
          reviewCode: o.reviewCode || "",
          docCode: o.docCode || "",
          docCodes: o.docCodes || [],
          sessionIds: o.sessionIds || [],
          prompt: o.prompt || ""
        }).then((res) => {
          const promptText = res.prompt || "";
          if (!res.available) { sessionManualModal(res.hint || "", binding.dshWorkspaceName, promptText); return; }
          reloadBundle().then(renderAll);
          if (!openHostSession(res.sessionId, res, () => sessionCreatedModal(res))) sessionCreatedModal(res);
        }).catch((e) => toast(e instanceof Error ? e.message : String(e), true));
      }
      // 和 agent 沟通文档：先多选目标文档（当前文档默认勾选），再新建文档会话；正文由 agent 总结后经 pm_update_doc 写入并留版
      function DocPickerModalBody({ docs, presetIds }) {
        const [selected, setSelected] = React.useState(() => new Set(presetIds));
        const toggle = (id) => setSelected((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id); else next.add(id);
          return next;
        });
        const setAll = (on) => setSelected(on ? new Set(docs.map((d) => d.id)) : new Set());
        const chosen = docs.filter((d) => selected.has(d.id));
        const submit = () => {
          if (!chosen.length) { toast("请至少勾选一篇文档", true); return; }
          closeDrawer();
          startDocSession(chosen);
        };
        return h(React.Fragment, null,
          h("h3", null, "选择文档"),
          h("div", { className: "dps-pick-bar" },
            h("span", { className: "dps-muted" }, `已选 ${chosen.length} / ${docs.length} 篇`),
            h("span", { className: "dps-spacer" }),
            h("button", { type: "button", className: "dps-btn dps-btn-sm", onClick: () => setAll(true) }, h("span", null, "全选")),
            h("button", { type: "button", className: "dps-btn dps-btn-sm", onClick: () => setAll(false) }, h("span", null, "清空"))
          ),
          h("div", { className: "dps-check-list dps-doc-pick-list" },
            docs.map((doc) => h("label", { className: "dps-check dps-check-row dps-doc-pick-row", key: doc.id },
              h("input", { type: "checkbox", value: String(doc.id), checked: selected.has(doc.id), onChange: () => toggle(doc.id) }),
              h("span", { className: "dps-doc-pick-main" },
                iconElement(doc.isOverview ? "overview" : "file"),
                h("span", { className: "dps-check-text" }, doc.title)
              ),
              h("span", { className: "dps-tree-code" }, doc.code)
            ))
          ),
          h("div", { className: "dps-dialog-actions" },
            h("button", { type: "button", className: "dps-btn", onClick: closeDrawer }, h("span", null, "取消")),
            h("button", { type: "button", className: "dps-btn ai", disabled: chosen.length === 0, onClick: submit },
              iconElement("sparkles"),
              h("span", null, chosen.length ? `开始（${chosen.length} 篇）` : "开始"))
          )
        );
      }
      function openDocPickerModal(seedDocs) {
        const docs = docTree().map((x) => x.d);
        if (!docs.length) { toast("还没有文档", true); return; }
        const preset = new Set((Array.isArray(seedDocs) ? seedDocs : [seedDocs]).filter(Boolean).map((d) => d.id));
        if (!preset.size && state.docSelectedId) preset.add(state.docSelectedId);
        openDrawer((body) => mountDrawerReact(body, h(DocPickerModalBody, { docs, presetIds: [...preset] })));
      }
      function pickDocsForSession(seedDocs) {
        if (!(B().docs || []).length) { toast("还没有文档", true); return; }
        openDocPickerModal(seedDocs);
      }
      // 文档会话：正文不由用户直接手写，先和 agent 沟通，由 agent 总结后通过 pm_update_doc 写入并留版
      function startDocSession(docs) {
        const picked = [];
        (Array.isArray(docs) ? docs : [docs]).forEach((doc) => {
          if (doc && doc.code && !picked.some((x) => x.code === doc.code)) picked.push(doc);
        });
        if (!picked.length) { toast("请至少选择一篇文档", true); return; }
        const codes = picked.map((d) => d.code);
        startSession({ kind: "doc", docCode: codes[0], docCodes: codes, toast: `正在新建文档会话（${codes.join("、")}）…` });
      }
      // 从工作区生成整套项目文档（概览 + 多个子文档）：新建专用会话，流程见 playbooks/docs-init.md
      function startDocsInitSession() {
        startSession({ kind: "docs-init", toast: "正在新建文档生成会话…" });
      }
      function renderProjectDetail(container, headSlot) {
        const render = { overview: renderOverviewV5, docs: renderDocs, tasks: renderTasksV5, reviews: renderReviews, sessions: renderSessions, activity: renderActivity }[state.tab] || renderOverviewV5;
        render(container, headSlot);
      }

      // ---- Tab：概览（项目概况 / 主流程进度 / 主任务与子任务汇总 / 最近动态） ----
      function TaskAttentionBadges({ task }) {
        if (!(task.result && task.result.formatted)) return null;
        if (task.status === "done" || task.status === "cancelled") return null;
        const pending = taskResultPending(task);
        return h(React.Fragment, null,
          pending.pendingChoices.length ? h("span", { className: "dps-badge st-review" }, trText(`待你选择 ${pending.pendingChoices.length}`)) : null,
          pending.pendingRequests.length ? h("span", { className: "dps-badge st-review" }, trText(`待你提供 ${pending.pendingRequests.length}`)) : null);
      }
      function RButton({ text, cls, onClick, icon, trailIcon }) {
        return h("button", { type: "button", className: "dps-btn" + (cls ? " " + cls : ""), onClick },
          icon ? iconElement(icon) : null,
          text ? h("span", null, trText(text)) : null,
          trailIcon ? iconElement(trailIcon) : null);
      }
      function OverviewCard({ title, actions, children }) {
        return h("div", { className: "dps-card" },
          h("div", { className: "dps-card-head" },
            h("h3", null, trText(title)),
            actions && actions.length ? h("div", { className: "dps-actions-cell" }, actions) : null),
          ...(children || []));
      }
      function DocPreview({ content }) {
        const ref = React.useRef(null);
        React.useEffect(() => {
          if (ref.current) bindXref(ref.current);
        }, [content]);
        return h("div", {
          ref, className: "dps-doc-view dps-doc-paper dps-doc-preview",
          dangerouslySetInnerHTML: { __html: mdToHtml(content, { hints: true }) }
        });
      }
      function OverviewPage() {
        const summary = B().summary || { readyTasks: [], blockedTasks: [], openReviews: [] };
        const stage = B().stage || { steps: [] };
        const docs = B().docs || [];
        const tasks = B().tasks || [];
        const overview = docs.find((d) => d.isOverview) || null;
        const mainTasks = tasks.filter((t) => !t.parentTaskId);
        const activeMainTasks = mainTasks.filter((t) => t.status !== "cancelled");
        const activeSubtasks = taskActiveSubtasksV5();
        const out = [];
        const stats = [
          [docs.length, "文档", `概览 ${overview ? 1 : 0} · 其他 ${docs.length - (overview ? 1 : 0)}`, "docs"],
          [mainTasks.length, "主任务", `子任务 ${activeSubtasks.length} · 已完成 ${activeMainTasks.filter((t) => t.status === "done").length}`, "tasks"],
          [summary.readyTasks.length, "可开工", `被阻塞 ${(summary.blockedTasks || []).length}`, "tasks"],
          [summary.openReviews.length, "未关闭审核", summary.openReviews.length ? "进行中" : "暂无", "reviews", summary.openReviews.length > 0],
          [(B().sessions || []).length, "会话纪要", "", "sessions"],
          [activeSubtasks.filter((t) => ["todo", "doing", "review"].includes(t.status)).length, "子任务推进", `共 ${activeSubtasks.length} · 已完成 ${activeSubtasks.filter((t) => t.status === "done").length}`, "tasks"]
        ];
        out.push(h("div", { key: "stats", className: "dps-stats" }, stats.map(([num, label, sub, tab, alert], index) => h("button", {
          key: index, type: "button", className: "dps-stat" + (alert ? " alert" : ""), onClick: () => goTab(tab)
        },
          h("b", { className: "dps-stat-num" }, String(num)),
          h("span", { className: "dps-stat-label" }, trText(label)),
          sub ? h("span", { className: "dps-stat-sub" }, trText(sub)) : null
        ))));
        const steps = stage.steps || [];
        if (steps.length) {
          out.push(h("div", { key: "flow", className: "dps-card", style: { marginTop: "12px" } },
            h("div", { className: "dps-card-head" }, h("h3", null, trText("主流程"))),
            h("ol", { className: "dps-flow-steps" }, steps.map((s, index) => h("li", {
              key: index, className: "dps-flow-step " + (s.done ? "done" : (stage.current === s.key ? "current" : ""))
            }, h("button", {
              type: "button", className: "dps-flow-btn", title: s.done ? trText("已完成") : undefined,
              onClick: () => goTab(s.tab)
            },
              h("span", { className: "dps-flow-node" }, s.done ? iconElement("check") : String(index + 1)),
              h("span", { className: "dps-flow-label" }, trText(s.label)),
              s.count ? h("span", { className: "dps-flow-count" + (s.alert ? " alert" : "") }, String(s.count)) : null
            )))),
            stage.nextStep ? h("div", { className: "dps-flow-next" },
              h("span", { className: "dps-flow-next-text" }, (() => {
                const picked = stage.current ? /^下一步「(.+?)」/.exec(stage.nextStep) : null;
                return trText(picked ? "下一步「" + picked[1] + "」" : "主流程已全部完成");
              })())
            ) : null
          ));
        }
        const docActions = [
          overview ? h(RButton, { key: "edit", text: overview.content ? "修改" : "撰写", cls: "ai dps-btn-sm", onClick: () => pickDocsForSession(overview), icon: "sparkles" }) : null,
          h("button", {
            key: "more", type: "button", className: "dps-icon-btn dps-row-more", title: trText("更多操作"), "aria-label": trText("更多操作"),
            onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, [{ label: "生成整套文档", icon: "sparkles", onClick: startDocsInitSession }]); }
          }, iconElement("more")),
          h(RButton, { key: "all", text: "全部", cls: "ghost dps-btn-sm", onClick: () => goTab("docs"), trailIcon: "arrow" })
        ].filter(Boolean);
        const docChildren = overview && overview.content
          ? [h(DocPreview, { key: "preview", content: overview.content })]
          : [h("div", { key: "empty", className: "dps-muted" }, trText("还没有概览内容"))];
        const docCard = h(OverviewCard, { key: "doc", title: "概览文档", actions: docActions, children: docChildren });
        const taskChildren = [];
        if (!activeMainTasks.length) {
          taskChildren.push(h("div", { key: "empty", className: "dps-muted" }, trText("还没有任务")));
        } else {
          taskChildren.push(h("div", { key: "list", className: "dps-list" }, activeMainTasks.slice(0, 8).map((t) => {
            const kids = taskKidsV5(t.id);
            const sum = kids.length ? summarizeTasksV5(kids) : null;
            return h("button", {
              key: t.id, type: "button", className: "dps-list-row", onClick: () => openTaskDrawerV5(t.id)
            },
              h("div", { className: "dps-list-main" },
                h("span", { className: "dps-code" }, t.code),
                h("span", { className: "dps-list-title" }, t.title),
                h(TaskStatusBadge, { task: t }),
                h(TaskAttentionBadges, { task: t })
              ),
              h("div", { className: "dps-list-side" },
                sum ? h("span", { className: "dps-muted" }, trText(`子任务 ${sum.done}/${sum.total} · ${sum.progress}%`)) : null,
                iconElement("arrow")
              )
            );
          })));
          if (activeMainTasks.length > 8) {
            taskChildren.push(h(RButton, { key: "all", text: `查看全部 ${activeMainTasks.length} 个`, cls: "ghost dps-btn-sm", onClick: () => goTab("tasks"), trailIcon: "arrow" }));
          }
        }
        const taskCard = h(OverviewCard, {
          key: "tasks", title: "主任务",
          actions: [h(RButton, { key: "all", text: "全部", cls: "ghost dps-btn-sm", onClick: () => goTab("tasks"), trailIcon: "arrow" })],
          children: taskChildren
        });
        const actCard = h(OverviewCard, {
          key: "activity", title: "最近动态",
          actions: [h(RButton, { key: "all", text: "全部", cls: "ghost dps-btn-sm", onClick: () => goTab("activity"), trailIcon: "arrow" })],
          children: [h(ActivityList, { key: "list", items: (B().activity || []).slice(0, 8) })]
        });
        out.push(h("div", { key: "cols", className: "dps-cols" },
          h("div", { className: "dps-col" }, docCard, taskCard),
          h("div", { className: "dps-col" }, actCard)));
        return h(React.Fragment, null, out);
      }
      function renderOverviewV5(container, headSlot) {
        headSlot.append(pageHead(tr("page.overview")));
        mountPageReact(container, h(OverviewPage));
      }

      // ---- Tab：任务（v0.5） ----
      const taskKidsV5 = (id) => B().tasks.filter((t) => t.parentTaskId === id && t.status !== "cancelled");
      const taskMainV5 = () => (B().tasks || []).filter((t) => !t.parentTaskId).sort((a, b) => a.id - b.id);
      const taskActiveSubtasksV5 = () => (B().tasks || []).filter((t) => t.parentTaskId && t.status !== "cancelled");
      const SUBTASK_STATUS_ORDER = ["done", "doing", "review", "todo", "cancelled"];
      function summarizeTasksV5(tasks) {
        const counts = { todo: 0, doing: 0, review: 0, done: 0, cancelled: 0 };
        let sum = 0;
        (tasks || []).forEach((t) => {
          if (t.status !== "cancelled" && counts[t.status] !== undefined) counts[t.status] += 1;
          sum += t.status === "done" ? 100 : Math.max(0, Math.min(100, Math.round(Number(t.progress) || 0)));
        });
        const total = (tasks || []).filter((t) => t.status !== "cancelled").length;
        const progress = total ? Math.round(sum / total) : 0;
        let status = "todo";
        if (total) {
          if (counts.done === total) status = "done";
          else if (counts.review === total) status = "review";
          else if (counts.todo === total) status = "todo";
          else status = "doing";
        }
        return { total, counts, progress, status, done: counts.done };
      }
      function subtaskToneV5(status) {
        return status === "done" ? "done" : status === "todo" ? "todo" : status === "review" ? "review" : status === "cancelled" ? "cancelled" : "brand";
      }
      // 子任务进度可视化：圆环、状态堆叠条、图例、子任务总览卡与展开后的进度看板（原 buildSubtask*V5 DOM 构建器）。
      function SubtaskRing({ percent, tone, label }) {
        const p = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
        return h("div", {
          className: "dps-st-ring tone-" + (tone || "brand"),
          style: { "--p": String(p) },
          role: "img", "aria-label": label || (p + "%")
        },
          h("span", { className: "dps-st-ring-in" },
            h("b", null, String(p)),
            h("small", null, "%")
          )
        );
      }
      function SubtaskStack({ counts, total, label }) {
        const keys = SUBTASK_STATUS_ORDER.filter((k) => counts[k] > 0);
        const aria = `${label}：${keys.map((k) => `${L.task[k]} ${counts[k]} 项`).join("，") || "暂无子任务"}，共 ${total} 项`;
        return h("div", { className: "dps-st-stack", role: "img", "aria-label": aria },
          keys.map((k) => h("i", { key: k, className: "dps-st-seg-" + k, style: { flex: counts[k] + " 1 0" } }))
        );
      }
      function SubtaskLegend({ counts }) {
        return h("div", { className: "dps-st-legend" },
          SUBTASK_STATUS_ORDER.filter((k) => counts[k] > 0).map((k) =>
            h("span", { key: k },
              h("i", { className: "dps-st-dot st-" + k }),
              L.task[k] || k,
              h("b", null, String(counts[k]))
            )
          )
        );
      }
      function SubtaskOverview({ mainTasks, subtasks }) {
        if (!subtasks.length) return null;
        const sum = summarizeTasksV5(subtasks);
        const groupCount = mainTasks.filter((t) => taskKidsV5(t.id).length).length;
        return h("section", { className: "dps-st-overview", "aria-label": "子任务总览" },
          h("div", { className: "dps-st-ov-lead" },
            h(SubtaskRing, {
              percent: sum.progress, tone: subtaskToneV5(sum.status),
              label: `全部子任务平均推进 ${sum.progress}%`
            }),
            h("div", { className: "dps-st-ov-copy" },
              h("span", { className: "dps-st-eyebrow" }, trText("子任务总览")),
              h("div", { className: "dps-st-ov-title" },
                `${sum.total} 个子任务，收在 `,
                h("b", null, String(groupCount)),
                " 个主任务下"
              )
            )
          ),
          h("div", { className: "dps-st-ov-mid" },
            h("div", { className: "dps-st-ov-line" },
              h("span", null, "平均推进 ", h("b", null, sum.progress + "%")),
              h("span", null, "已完成 ", h("b", null, String(sum.done)), ` / ${sum.total}`)
            ),
            h(SubtaskStack, { counts: sum.counts, total: sum.total, label: "全部子任务状态分布" }),
            h(SubtaskLegend, { counts: sum.counts })
          )
        );
      }
      function SubtaskBoard({ task, sum }) {
        let foot = null;
        let footCls = "dps-st-board-foot";
        if (sum.total && sum.done === sum.total) { foot = "全部子任务已完成"; footCls += " ok"; }
        else if (sum.total && sum.progress === 0 && sum.counts.todo === sum.total) foot = "子任务尚未开始";
        return h("aside", {
          className: "dps-st-board",
          "aria-label": `${task.code} 子任务进度看板：平均推进 ${sum.progress}%，已完成 ${sum.done}/${sum.total}`
        },
          h("div", { className: "dps-st-board-head" },
            h("span", { className: "dps-st-board-title" }, iconElement("activity"), trText("进度看板")),
            h("span", { className: "dps-st-board-scope" }, `${task.code} · ${sum.total} 项`)
          ),
          h("div", { className: "dps-st-board-top" },
            h(SubtaskRing, { percent: sum.progress, tone: subtaskToneV5(sum.status), label: `平均推进 ${sum.progress}%` }),
            h("div", { className: "dps-st-board-copy" },
              h("span", { className: "dps-st-board-kicker" }, trText("平均推进")),
              h("span", { className: "dps-st-board-fig" }, String(sum.progress), h("small", null, "%")),
              h("span", { className: "dps-st-board-done" }, h("b", null, String(sum.done)), ` / ${sum.total} 已完成`)
            )
          ),
          h("div", { className: "dps-st-board-dist" },
            h("div", { className: "dps-st-board-dist-label" }, trText("状态分布")),
            h(SubtaskStack, { counts: sum.counts, total: sum.total, label: `${task.code} 子任务状态分布` }),
            h(SubtaskLegend, { counts: sum.counts })
          ),
          foot ? h("div", { className: footCls }, trText(foot)) : null
        );
      }

      // 任务行内操作：第一个动作直接显示按钮，其余收进「更多操作」弹层菜单（锚点用 event.currentTarget）。
      function TaskRowActions({ actions, boxClass }) {
        const boxCls = boxClass || "dps-st-subactions";
        if (!actions.length) return h("span", { className: boxCls });
        const [first, ...rest] = actions;
        return h("span", { className: boxCls },
          h(RButton, {
            text: first.label,
            cls: (first.cls ? first.cls + " " : "") + "dps-btn-sm",
            icon: first.icon,
            onClick: (event) => { event.stopPropagation(); first.fn(); }
          }),
          rest.length ? h("button", {
            type: "button", className: "dps-icon-btn dps-row-more", title: "更多操作", "aria-label": "更多操作",
            onClick: (event) => {
              event.stopPropagation();
              openPopMenu(event.currentTarget, rest.map((a) => ({ label: a.label, icon: a.icon, onClick: a.fn })));
            }
          }, iconElement("more")) : null
        );
      }
      // 子任务行：整行可点开详情；标题仍是按钮（键盘可达），点击冒泡到行。
      function TaskSubtaskRow({ task }) {
        const p = task.status === "done" ? 100 : Math.max(0, Math.min(100, Math.round(Number(task.progress) || 0)));
        const titleChildren = [
          h("button", { key: "title", type: "button", className: "dps-st-titlebtn dps-st-sub-title" }, trText(task.title)),
          (task.priority === "P0" || task.priority === "P1") ? h("span", { key: "priority", className: "dps-tag" }, task.priority) : null,
          ...(task.tags || []).map((tag, i) => h("span", { key: "tag-" + i, className: "dps-tag" }, trText(tag))),
          (task.blockedBy || []).length ? h("span", { key: "blocked", className: "dps-badge blocked" }, trText("阻塞：" + task.blockedBy.join("、"))) : null
        ];
        return h("li", {
          className: "dps-st-subrow", "data-subtask": String(task.id),
          onClick: () => openTaskDrawerV5(task.id)
        },
          h("span", { className: "dps-st-subcode" }, trText(task.code)),
          h("span", { className: "dps-st-subwrap" }, ...titleChildren),
          h("span", { className: "dps-st-status" },
            h(TaskStatusBadge, { task }),
            h(TaskAttentionBadges, { task })
          ),
          h("span", { className: "dps-st-progcell" },
            h("span", { className: "dps-st-miniprog", title: "推进度 " + p + "%" },
              h("span", { className: "dps-st-track" },
                h("i", { className: "st-" + task.status, style: { width: p + "%" } })
              ),
              h("span", null, p + "%")
            )
          ),
          h(TaskRowActions, { actions: taskRowActions(task) })
        );
      }

      // ---- 任务结果卡帮助函数：最新结果 / 人工回答 / 待处理项 ----
      function taskLatestHandoff(task) {
        const list = Array.isArray(task.handoffs) ? task.handoffs : [];
        return list.length ? list[list.length - 1] : null;
      }
      function taskResultReplies(task) {
        const latest = taskLatestHandoff(task);
        if (!latest) return [];
        return (Array.isArray(task.responses) ? task.responses : []).filter((r) => r && r.handoffAt === latest.at);
      }
      function taskReplyFor(task, kind, key) {
        const list = taskResultReplies(task).filter((r) => r.kind === kind && r.key === key);
        return list.length ? list[list.length - 1] : null;
      }
      function taskResultPending(task) {
        const result = task.result || {};
        const choices = result.formatted ? (result.choices || []) : [];
        const requests = result.formatted ? (result.requests || []) : [];
        const pendingChoices = choices.filter((c) => !taskReplyFor(task, "choice", c.key));
        const pendingRequests = requests.filter((r) => !taskReplyFor(task, "input", r.key));
        return {
          choices, requests, pendingChoices, pendingRequests,
          answeredCount: taskResultReplies(task).length,
          allAnswered: (choices.length + requests.length) > 0 && pendingChoices.length === 0 && pendingRequests.length === 0
        };
      }
      // 未提交的补充内容按「任务 + 结果记录 + 问题」暂存，提交其中一项后刷新详情不丢其它输入
      const taskAnswerDrafts = new Map();
      const taskChoiceDrafts = new Map();
      function answerDraftKey(task, handoffAt, key) { return `${task.id}:${handoffAt}:${key}`; }
      function replySelectedAnswers(reply, multiple) {
        if (!reply) return [];
        if (Array.isArray(reply.answers) && reply.answers.length) return reply.answers.map((value) => String(value ?? "")).filter(Boolean);
        const text = String(reply.answer ?? "").trim();
        if (!text) return [];
        return multiple ? text.split(/[、,，|｜]/).map((value) => value.trim()).filter(Boolean) : [text];
      }
      function remainingTaskAsks(task, answerKind, answerKey) {
        const result = task.result || {};
        const latest = taskLatestHandoff(task);
        if (!result.formatted || !latest) return 0;
        const isAnswered = (kind, key) => (task.responses || []).some((r) => r && r.handoffAt === latest.at && r.kind === kind && r.key === key)
          || (kind === answerKind && key === answerKey);
        const leftChoices = (result.choices || []).filter((c) => !isAnswered("choice", c.key)).length;
        const leftRequests = (result.requests || []).filter((r) => !isAnswered("input", r.key)).length;
        return leftChoices + leftRequests;
      }
      function taskResultActive(task) { return task.status !== "done" && task.status !== "cancelled"; }
      function taskNeedsAction(task) {
        if (!(task.result && task.result.formatted)) return false;
        if (!taskResultActive(task)) return false;
        const pending = taskResultPending(task);
        return pending.pendingChoices.length + pending.pendingRequests.length > 0;
      }
      // 结果卡仍在等用户输入（未答 / 已答未发 / 已发等待 agent 回复）时，不提供审核与完成入口
      function taskWaitingForUser(task) {
        const result = task.result || {};
        return taskResultActive(task) && Boolean(result.formatted) && result.state === "needs_input";
      }
      function taskCanSendAnswers(task) {
        if (!taskWaitingForUser(task) || taskNeedsAction(task)) return false;
        const replies = taskResultReplies(task);
        return replies.length > 0 && replies.some((r) => !r.sentAt);
      }
      function taskAnswersSent(task) {
        const replies = taskResultReplies(task);
        return replies.length > 0 && replies.every((r) => Boolean(r.sentAt));
      }
      // 任务列表里的轻量提醒：让待选择 / 待提供不用打开详情也能一眼找到
      function taskAttentionBadges(task) {
        if (!(task.result && task.result.formatted)) return [];
        if (task.status === "done" || task.status === "cancelled") return [];
        const pending = taskResultPending(task);
        const out = [];
        if (pending.pendingChoices.length) out.push(badge(`待你选择 ${pending.pendingChoices.length}`, "st-review"));
        if (pending.pendingRequests.length) out.push(badge(`待你提供 ${pending.pendingRequests.length}`, "st-review"));
        return out;
      }
      // 审核是任务的并行状态维度：requested / running 且未超过 30 分钟视为「审核中」。
      // 不改写 task.status（验收仍由用户决定）；审核出结论 / 过期后派生状态自然消失。
      const REVIEW_OPEN_MS = 30 * 60 * 1000;
      function taskActiveReview(task) {
        if (!task) return null;
        // 新 Host 在任务包上派生 activeReview（服务端时钟）；旧 Host 无该字段时按 reviews 兜底
        if (task.activeReview) {
          return (B().reviews || []).find((r) => r.id === task.activeReview.id) || task.activeReview;
        }
        if (task.activeReview === null) return null;
        const now = Date.now();
        const active = (B().reviews || []).filter((r) => {
          if (!r || r.taskId !== task.id || !["requested", "running"].includes(r.status) || r.stale) return false;
          const started = new Date(r.startedAt || "").getTime();
          return !Number.isFinite(started) || now - started <= REVIEW_OPEN_MS;
        });
        if (!active.length) return null;
        return active.find((r) => r.id === task.lastReviewId) || active[0];
      }
      function taskLatestPassedReview(task) {
        return (B().reviews || []).filter((r) => r && r.taskId === task.id && r.verdict === "passed" && !r.stale && r.status !== "stale")
          .sort((a, b) => String(b.startedAt || "").localeCompare(String(a.startedAt || "")))[0] || null;
      }
      function taskDisplayStatus(task) {
        if (task.status !== "cancelled") {
          const active = taskActiveReview(task);
          if (active) {
            return {
              key: "reviewing", label: "审核中",
              title: `${active.code} · ${L.review[active.status] || active.status}；原状态：${L.task[task.status] || task.status}`
            };
          }
        }
        return { key: task.status, label: L.task[task.status] || task.status };
      }
      function taskStatusBadge(task) {
        const st = taskDisplayStatus(task);
        const elBadge = badge(st.label, st.key);
        if (st.title) elBadge.title = st.title;
        return elBadge;
      }
      // 该审核已新建的审核会话（新数据看 reviewSessionIds；旧数据兼容从项目会话 refs 推导）
      function reviewLinkedSessionIds(review) {
        const sessions = B().sessions || [];
        const ids = Array.isArray(review && review.reviewSessionIds) ? review.reviewSessionIds : [];
        const legacyIds = sessions.filter((s) => s && Array.isArray(s.refs) && s.refs.includes(review.code) && /^审核会话/.test(String(s.title || "")))
          .map((s) => s.sessionId);
        return [...new Set([...ids, ...legacyIds].filter(Boolean))];
      }
      function openReviewDetail(review) {
        if (!review) return;
        closeDrawer();
        state.selectedReviewId = review.id;
        goTab("reviews");
      }
      function continueDraft(task) {
        const replies = taskResultReplies(task);
        if (!replies.length || replies.every((r) => r.sentAt)) return "";
        return `继续 ${task.code}：我已在工作台任务详情提交回答，请先调用 pm_get_context(taskCode: "${task.code}") 读取 responses，按回答继续处理。`;
      }
      function mutateTaskV5(task, patch, msg, after) {
        return rpc("task.update", { id: task.id, patch })
          .then((data) => {
            toast(msg || `${task.code} 已更新`);
            if (data && data.statusHint) toast(data.statusHint);
            return reloadBundle().then(renderAll).then(() => { if (after) after(); });
          })
          .catch((e) => toast(e.message, true));
      }
      // 任务页「审核」：先落库审核记录，再新建独立审核会话（绝不复用任务执行会话）
      const reviewStartLocks = new Set();
      function startTaskReviewV5(task) {
        const active = taskActiveReview(task);
        if (active) {
          toast("审核已在进行中");
          openReviewDetail(active);
          return;
        }
        if (reviewStartLocks.has(task.id)) return;
        reviewStartLocks.add(task.id);
        rpc("review.start", { projectId: B().project.id, taskId: task.id, type: "working-tree", sessionIds: [], createdBy: "user" })
          .then((res) => {
            state.selectedReviewId = res.review.id;
            if (!res.created) {
              toast("审核已在进行中");
              return reloadBundle().then(() => goTab("reviews"));
            }
            toast("正在新建审核会话…");
            reloadBundle().then(renderAll);
            startSession({
              kind: "review",
              reviewCode: res.review.code, taskCode: task.code,
              toast: `正在新建审核会话（${res.review.code}）…`
            });
          })
          .catch((e) => toast(e.message, true))
          .finally(() => reviewStartLocks.delete(task.id));
      }
      // 「继续」：打开任务最近一次执行会话接着干（保留上下文）；还没有执行会话时新建执行会话
      function continueTask(task) {
        const ids = (task.sessionIds || []).filter(Boolean);
        const latest = ids.length ? ids[ids.length - 1] : "";
        const draft = continueDraft(task);
        closeDrawer();
        if (latest) {
          const opened = openHostSession(latest, draft ? { prompt: draft, appendDraft: true } : {}, () => toast("无法自动打开上次执行会话，请在左侧工作区列表点击该会话", true));
          if (!opened) toast("无法自动打开上次执行会话，请在左侧工作区列表点击该会话", true);
          return;
        }
        startSession({ kind: "execute", taskCode: task.code, prompt: draft, toast: `正在新建执行会话继续 ${task.code}…` });
      }
      const taskSendLocks = new Set();
      // 「发送给 Agent」：保存的回答直接发回原执行会话，agent 在原会话里继续；发送成功后标记，改答会清掉标记可重发
      function sendTaskAnswers(task, trigger) {
        if (taskSendLocks.has(task.id)) return;
        if (!taskCanSendAnswers(task)) {
          if (taskAnswersSent(task)) continueTask(task);
          return;
        }
        const latest = taskLatestHandoff(task);
        const draft = continueDraft(task);
        if (!latest || !draft) return;
        const sentReplies = taskResultReplies(task);
        const ids = (task.sessionIds || []).filter(Boolean);
        const target = ids.length ? ids[ids.length - 1] : "";
        if (!target) {
          startSession({ kind: "execute", taskCode: task.code, prompt: draft, toast: `正在新建执行会话继续 ${task.code}…` });
          return;
        }
        taskSendLocks.add(task.id);
        if (trigger) { trigger.disabled = true; trigger.setAttribute("aria-busy", "true"); }
        let settled = false;
        const release = () => {
          taskSendLocks.delete(task.id);
          if (trigger && trigger.isConnected) { trigger.disabled = false; trigger.removeAttribute("aria-busy"); }
        };
        const fail = (message, seed = true) => {
          if (settled) return;
          settled = true;
          release();
          if (seed) { try { seedHostComposer(target, { prompt: draft, appendDraft: true }); } catch { /* ignore */ } }
          toast(message, true);
        };
        toast("正在发送…");
        const opened = openHostSession(target, null, () => fail("无法自动打开原执行会话，请在左侧工作区列表打开后手动发送", false));
        if (!opened) { fail("无法自动打开原执行会话，请在左侧工作区列表打开后手动发送", false); return; }
        sendHostMessage(target, draft, () => {
          if (settled) return;
          settled = true;
          rpc("task.answer.sent", { id: task.id, handoffAt: latest.at })
            .catch(() => { rememberLocalSent(task, latest.at, sentReplies); })
            .then(() => reloadBundle())
            .catch(() => { /* 已发送但标记失败：保留可重发入口，不丢回答 */ })
            .then(() => release());
        }, (error) => fail(
          "自动发送失败：" + (error && error.message ? error.message : String(error)) + "；说明已放入输入框，请手动发送"
        ), { taskId: task.id, handoffAt: latest.at });
      }
      // 提交结果卡回答（选择 / 补充数据）：绑定到最新 handoff，成功后刷新任务详情
      function submitTaskAnswer(task, ask, kind, answer, controls, answers) {
        const list = (Array.isArray(controls) ? controls : [controls]).filter(Boolean);
        list.forEach((c) => { c.disabled = true; });
        const latest = taskLatestHandoff(task);
        const draftKey = latest ? answerDraftKey(task, latest.at, ask.key) : "";
        const drawerBody = drawer ? drawer.querySelector(".dps-dialog-body") : null;
        const scrollTop = drawerBody ? drawerBody.scrollTop : 0;
        return rpc("task.respond", {
          id: task.id, handoffAt: latest ? latest.at : "",
          kind, key: ask.key,
          prompt: kind === "choice" ? (ask.question || "") : (ask.label || ""),
          answer,
          ...(Array.isArray(answers) ? { answers } : {})
        }).then(() => {
          if (draftKey) { taskAnswerDrafts.delete(draftKey); taskChoiceDrafts.delete(draftKey); }
          const left = remainingTaskAsks(task, kind, ask.key);
          toast(left > 0 ? `已记录，还有 ${left} 项` : "已记录");
          return reloadBundle().then(renderAll).then(() => openTaskDrawerV5(task.id, { scrollTop, focus: { kind, key: ask.key } }));
        }).catch((e) => {
          list.forEach((c) => { c.disabled = false; });
          toast(e instanceof Error ? e.message : String(e), true);
        });
      }

      // 最新结果卡：结论一句话 + 要点 +（有需要时）选项按钮 / 补充输入框；旧纯文本 handoff 折叠展示
      function ResultRawText({ raw }) {
        const [open, setOpen] = React.useState(false);
        if (raw.length <= 500) return h("div", { className: "dps-result-raw" }, raw);
        return h(React.Fragment, null,
          h("div", { className: "dps-result-raw" }, open ? raw : raw.slice(0, 500) + "…"),
          h("button", { type: "button", className: "dps-result-more", onClick: () => setOpen((value) => !value) }, open ? "收起" : "展开全文")
        );
      }
      function ResultChoiceItem({ task, latest, choice }) {
        const current = taskReplyFor(task, "choice", choice.key);
        const draftKey = answerDraftKey(task, latest.at, choice.key);
        const multiple = Boolean(choice.multiple);
        const options = choice.options || [];
        const savedDraft = taskChoiceDrafts.get(draftKey);
        const [picked, setPicked] = React.useState(() => {
          if (!multiple) return new Set();
          const initial = new Set(Array.isArray(savedDraft) ? savedDraft : replySelectedAnswers(current, true));
          const valid = new Set(options);
          for (const value of [...initial]) if (!valid.has(value)) initial.delete(value);
          return initial;
        });
        const [busy, setBusy] = React.useState(false);
        const buttonRefs = React.useRef({});
        const submitRef = React.useRef(null);
        if (!multiple) {
          const click = (opt) => {
            if (busy) return;
            if (current && current.answer === opt) return;
            setBusy(true);
            const controls = Object.values(buttonRefs.current).filter(Boolean);
            submitTaskAnswer(task, choice, "choice", opt, controls).finally(() => setBusy(false));
          };
          return h("div", { className: "dps-ask-item" },
            h("div", { className: "dps-ask-q" }, choice.question),
            h("div", { className: "dps-ask-options" }, options.map((opt, index) => {
              const selected = Boolean(current && current.answer === opt);
              return h("button", {
                key: index,
                ref: (node) => { buttonRefs.current[index] = node; },
                type: "button", disabled: busy,
                className: "dps-ask-opt" + (selected ? " selected" : ""),
                "data-ask-kind": "choice", "data-ask-key": choice.key,
                "aria-pressed": selected ? "true" : "false",
                onClick: () => click(opt)
              }, h("span", null, selected ? "●" : "○"), h("span", null, opt));
            })),
            current ? h("div", { className: "dps-ask-hint" }, "已选择：" + current.answer) : null
          );
        }
        const toggle = (opt) => {
          if (busy) return;
          const next = new Set(picked);
          if (next.has(opt)) next.delete(opt); else next.add(opt);
          setPicked(next);
          if (next.size) taskChoiceDrafts.set(draftKey, [...next]); else taskChoiceDrafts.delete(draftKey);
        };
        const chosenNow = options.filter((opt) => picked.has(opt));
        const submit = () => {
          if (busy) return;
          const chosen = options.filter((opt) => picked.has(opt));
          if (!chosen.length) { toast("请至少选择一项", true); return; }
          setBusy(true);
          const controls = [...options.map((_, i) => buttonRefs.current[i]).filter(Boolean), submitRef.current].filter(Boolean);
          submitTaskAnswer(task, choice, "choice", chosen.join("、"), controls, chosen).finally(() => setBusy(false));
        };
        return h("div", { className: "dps-ask-item" },
          h("div", { className: "dps-ask-q" }, choice.question),
          h("div", { className: "dps-ask-options" }, options.map((opt, index) => {
            const on = picked.has(opt);
            return h("button", {
              key: index,
              ref: (node) => { buttonRefs.current[index] = node; },
              type: "button", disabled: busy,
              className: "dps-ask-opt" + (on ? " selected" : ""),
              "data-option": opt, "data-ask-kind": "choice", "data-ask-key": choice.key,
              "aria-pressed": on ? "true" : "false",
              onClick: () => toggle(opt)
            }, h("span", null, on ? "☑" : "☐"), h("span", null, opt));
          })),
          h("div", { className: "dps-ask-foot" },
            h("button", {
              ref: submitRef, type: "button", disabled: busy || chosenNow.length === 0,
              className: "dps-btn primary dps-btn-sm",
              "data-ask-kind": "choice", "data-ask-key": choice.key, "data-ask-action": "submit",
              onClick: submit
            }, h("span", null, current ? "更新" : "提交")),
            current ? h("span", { className: "dps-ask-hint" }, "已选择：" + current.answer) : null
          )
        );
      }
      function ResultRequestItem({ task, latest, req }) {
        const current = taskReplyFor(task, "input", req.key);
        const draftKey = answerDraftKey(task, latest.at, req.key);
        const savedDraft = taskAnswerDrafts.get(draftKey);
        const [value, setValue] = React.useState(savedDraft !== undefined ? savedDraft : (current ? current.answer : ""));
        const [busy, setBusy] = React.useState(false);
        const textareaRef = React.useRef(null);
        const submitRef = React.useRef(null);
        const submit = () => {
          if (busy) return;
          const val = value.trim();
          if (!val) { toast("请先填写内容", true); return; }
          setBusy(true);
          submitTaskAnswer(task, req, "input", val, [textareaRef.current, submitRef.current].filter(Boolean)).finally(() => setBusy(false));
        };
        const textarea = h("textarea", {
          ref: textareaRef, className: "dps-textarea dps-ask-input", maxLength: 12000,
          placeholder: "粘贴查询结果 / 日志，或填写你的补充…", value,
          "data-ask-kind": "input", "data-ask-key": req.key, "aria-label": "回答：" + req.label,
          onChange: (event) => { setValue(event.target.value); taskAnswerDrafts.set(draftKey, event.target.value); }
        });
        const submitButton = h("button", {
          ref: submitRef, type: "button", disabled: busy,
          className: "dps-btn primary dps-btn-sm", onClick: submit
        }, h("span", null, current ? "更新" : "提交"));
        return h("div", { className: "dps-ask-item" },
          h("div", { className: "dps-ask-q" }, req.label),
          current
            ? h(React.Fragment, null,
              h("div", { className: "dps-ask-answer" }, current.answer),
              h("details", { className: "dps-details dps-ask-edit" },
                h("summary", null, "修改回答"),
                textarea,
                h("div", { className: "dps-ask-foot", style: { marginTop: "6px" } }, submitButton)
              )
            )
            : h(React.Fragment, null, textarea, h("div", { className: "dps-ask-foot" }, submitButton))
        );
      }
      function TaskResultCard({ task, latest }) {
        const result = task.result || {};
        const pending = taskResultPending(task);
        const replies = taskResultReplies(task);
        const allSent = replies.length > 0 && replies.every((r) => Boolean(r.sentAt));
        const active = task.status !== "done" && task.status !== "cancelled";
        const stateBadge = result.formatted
          ? (result.state === "done" ? ["完成", "st-done"]
            : result.state === "blocked" ? ["阻塞", "blocked"]
            : result.state === "needs_input" && active
              ? (pending.allAnswered ? [allSent ? "已发送" : "已回答", "st-done"] : ["待你处理", "st-review"])
              : null)
          : null;
        const body = [];
        if (!result.formatted) {
          body.push(h(ResultRawText, { key: "raw", raw: String(latest.content || "").trim() }));
        } else {
          if (result.summary) body.push(h("div", { key: "summary", className: "dps-result-summary" }, result.summary));
          if ((result.points || []).length) {
            body.push(h("ul", { key: "points", className: "dps-result-points" },
              result.points.map((point, index) => h("li", { key: index }, point))));
          }
          if (active && pending.choices.length) {
            body.push(h("div", {
              key: "choices",
              className: "dps-ask" + (pending.pendingChoices.length ? "" : " answered")
            },
              h("div", { className: "dps-ask-title" },
                pending.pendingChoices.length ? `需要你选择（${pending.pendingChoices.length}）` : "你的选择"),
              pending.choices.map((choice, index) => h(ResultChoiceItem, { key: index, task, latest, choice }))
            ));
          }
          if (active && pending.requests.length) {
            body.push(h("div", {
              key: "requests",
              className: "dps-ask" + (pending.pendingRequests.length ? "" : " answered")
            },
              h("div", { className: "dps-ask-title" },
                pending.pendingRequests.length ? `需要你提供（${pending.pendingRequests.length}）` : "你的补充"),
              pending.requests.map((req, index) => h(ResultRequestItem, { key: index, task, latest, req }))
            ));
          }
        }
        if (!body.length) return null;
        return h("div", { className: "dps-result-card" },
          h("div", { className: "dps-result-head" },
            h("b", null, "最新结果"),
            h("span", null, fmtTime(latest.at) + (latest.device ? " · " + latest.device : "")),
            stateBadge ? h("span", { className: "dps-result-state" },
              h("span", { className: "dps-badge " + stateBadge[1] }, stateBadge[0])) : null
          ),
          h("div", { className: "dps-result-body" }, ...body)
        );
      }

      function openTaskDrawerV5(taskId, restore) {
        const task = B().tasks.find((t) => t.id === taskId);
        if (!task) return;
        const kids = taskKidsV5(task.id);
        const isParent = kids.length > 0;
        const sum = isParent ? summarizeTasksV5(kids) : null;
        const parent = task.parentTaskId ? B().tasks.find((t) => t.id === task.parentTaskId) : null;
        const reviews = B().reviews.filter((r) => r.taskId === task.id);
        const activeReview = taskActiveReview(task);
        const passedReview = task.status === "review" ? taskLatestPassedReview(task) : null;
        const sessions = (task.sessionIds || []).map((id) => B().sessions.find((s) => s.sessionId === id)).filter(Boolean);
        const latest = taskLatestHandoff(task);
        const result = task.result || {};
        const pending = taskResultPending(task);
        const pendingTotal = pending.pendingChoices.length + pending.pendingRequests.length;
        const canSend = taskCanSendAnswers(task);
        const allSent = taskAnswersSent(task);
        const resultState = result.formatted ? result.state : null;
        // 会话类按钮一律带 ✦：表示会跳到 DSH 的 agent 会话
        // mainBtn 现在是 React 元素（RButton），由 TaskDrawerBody 直接渲染
        const makeContinue = (label) => h(RButton, { text: label || "继续", cls: "ai", icon: "sparkles", onClick: () => continueTask(task) });
        const makeSend = () => h(RButton, { text: "发送", cls: "primary", icon: "send", onClick: (event) => sendTaskAnswers(task, event.currentTarget) });
        const reopen = () => mutateTaskV5(task, { status: "todo", progress: 0 }, `${task.code} 已重开`);
        const finish = () => mutateTaskV5(task, { status: "done" }, `${task.code} 已完成`);
        const startReview = () => { closeDrawer(); startTaskReviewV5(task); };
        // 顶部状态条：图标 + 一句短标题，只说明「现在处于什么状态」
        let banner = null;
        if (isParent) {
          if (task.status === "done") banner = { tone: "ok", icon: "check", title: "主任务已完成" };
          else if (task.status === "review") banner = { tone: "warn", icon: "review", title: `主任务 · ${kids.length} 个子任务待验收` };
          else banner = { tone: "", icon: "layers", title: `主任务 · ${kids.length} 个子任务` };
        } else if (task.status === "done") {
          banner = { tone: "ok", icon: "check", title: "任务已完成" };
        } else if (task.status === "cancelled") {
          banner = null;
        } else if (pendingTotal > 0) {
          const parts = [];
          if (pending.pendingChoices.length) parts.push(`${pending.pendingChoices.length} 个选择`);
          if (pending.pendingRequests.length) parts.push(`${pending.pendingRequests.length} 项资料`);
          banner = { tone: "warn", icon: "help", title: `需要你处理 · ${parts.join("、")}` };
        } else if (canSend) {
          banner = { tone: "", icon: "send", title: "回答已记录，待发送" };
        } else if (allSent) {
          banner = { tone: "ok", icon: "check", title: "已发送" };
        } else if (resultState === "needs_input") {
          banner = { tone: "warn", icon: "help", title: "Agent 需要你回复" };
        } else if (resultState === "blocked") {
          banner = { tone: "danger", icon: "lock", title: "Agent 遇到阻塞" };
        } else if (activeReview) {
          banner = { tone: "", icon: "review", title: `审核中 · ${activeReview.code}` };
        } else if (resultState === "done" || task.status === "review") {
          banner = { tone: "ok", icon: "check", title: "待你确认完成" };
        } else if (task.status === "doing") {
          banner = { tone: "", icon: "sparkles", title: "进行中" };
        } else if (task.status === "todo") {
          banner = { tone: "", icon: "play", title: "待开始" };
        }
        // 底部操作：一个主按钮 + ⋯（低频 / 危险操作收进去）；等待用户作答期间不提供审核 / 完成
        let mainBtn = null; // React 元素
        const more = [];
        const unblocked = !(task.blockedBy || []).length;
        if (!isParent && task.status === "cancelled") {
          more.push({ label: "重开", onClick: reopen });
        } else if (!isParent && pendingTotal > 0) {
          // 作答控件就在结果卡里，底部不再放按钮
        } else if (!isParent && canSend) {
          mainBtn = makeSend();
          more.push({ label: "查看会话", icon: "messages", onClick: () => continueTask(task) });
        } else if (!isParent && (allSent || resultState === "needs_input" || resultState === "blocked")) {
          mainBtn = makeContinue(allSent ? "查看会话" : "继续");
        } else if (!isParent && activeReview) {
          mainBtn = h(RButton, { text: "查看审核", cls: "primary", icon: "review", onClick: () => openReviewDetail(activeReview) });
        } else if (!isParent && task.status === "todo") {
          if (unblocked) {
            mainBtn = h(RButton, { text: "执行", cls: "ai", icon: "sparkles", onClick: () => { closeDrawer(); startSession({ kind: "execute", taskCode: task.code, toast: `正在新建执行会话（${task.code}）…` }); } });
            more.push({ label: "认领", icon: "check", onClick: () => mutateTaskV5(task, { claim: true }, `${task.code} 已认领`) });
          }
          more.push({ label: "完成", icon: "check", onClick: finish });
        } else if (!isParent && task.status === "doing") {
          mainBtn = makeContinue("继续");
          // 已有交接的进行中任务也可直接发起审核（与「标记待审核后再审核」等价）
          if ((task.handoffs || []).length) more.push({ label: "审核", icon: "review", onClick: startReview });
          more.push({ label: "标记待审核", onClick: () => mutateTaskV5(task, { status: "review" }, `${task.code} → 待审核`) });
          more.push({ label: "完成", icon: "check", onClick: finish });
        } else if (!isParent && task.status === "review") {
          if (passedReview) {
            mainBtn = h(RButton, { text: "完成", cls: "accept", icon: "check", onClick: finish });
            more.push({ label: "继续", icon: "play", onClick: () => continueTask(task) });
            more.push({ label: "重审", icon: "review", onClick: startReview });
          } else {
            mainBtn = h(RButton, { text: "审核", cls: "primary", icon: "review", onClick: startReview });
            more.push({ label: "继续", icon: "play", onClick: () => continueTask(task) });
            more.push({ label: "完成", icon: "check", onClick: finish });
          }
        } else if (!isParent && task.status === "done") {
          mainBtn = makeContinue("继续会话");
          more.push(activeReview
            ? { label: "查看审核", icon: "review", onClick: () => openReviewDetail(activeReview) }
            : { label: "审核", icon: "review", onClick: startReview });
          more.push({ label: "重开", onClick: reopen });
        }
        state.panelTaskId = task.id;
        openDrawer(
          (body) => mountDrawerReact(body, h(TaskDrawerBody, {
            task, kids, isParent, sum, parent, reviews, activeReview, sessions, latest, banner, mainBtn, more
          })),
          false, restore, { side: true }
        );
      }
      function TaskStatusBadge({ task }) {
        const st = taskDisplayStatus(task);
        return h("span", { className: "dps-badge " + (st.key || ""), title: st.title || undefined }, st.label);
      }
      function TaskDrawerBody(props) {
        const { task, kids, isParent, sum, parent, reviews, sessions, latest, banner, mainBtn, more } = props;
        const ownProgress = task.status === "done" ? 100 : Math.max(0, Math.min(100, Math.round(Number(task.progress) || 0)));
        const oldHandoffs = (task.handoffs || []).slice(0, -1).reverse();
        const expandSubtasks = () => {
          closeDrawer();
          state.taskOpen.add(task.id);
          state.subtaskFilters[task.id] = state.subtaskFilters[task.id] || "all";
          renderAll();
          const tab = mainEl.querySelector(`[data-subtask-toggle="${task.id}"]`);
          const item = mainEl.querySelector(`.dps-st-item[data-task="${task.id}"]`);
          if (tab) tab.focus({ preventScroll: true });
          if (item && typeof item.scrollIntoView === "function") item.scrollIntoView({ block: "nearest", behavior: "smooth" });
        };
        const out = [];
        out.push(h("h3", { key: "title" }, `${task.code} · ${task.title}`));
        out.push(h("div", { key: "meta", className: "dps-meta-line" },
          h(TaskStatusBadge, { task }),
          isParent
            ? h("span", { className: "dps-muted" }, `平均推进 ${sum.progress}% · ${sum.done}/${sum.total} 已完成`)
            : h("span", { className: "dps-muted" }, "推进 " + ownProgress + "%"),
          parent ? h("span", { className: "dps-muted" }, `所属主任务 ${parent.code} · ${parent.title}`) : null,
          (task.blockedBy || []).length
            ? h("span", { className: "dps-badge blocked" }, "被阻塞：" + task.blockedBy.join("、"))
            : null
        ));
        if (banner) {
          out.push(h("div", { key: "banner", className: "dps-task-next" + (banner.tone ? " " + banner.tone : "") },
            h("span", { className: "dps-task-next-ico" }, iconElement(banner.icon || "help")),
            h("div", { className: "dps-task-next-copy" }, banner.title)
          ));
        }
        if (latest) out.push(h(TaskResultCard, { key: "result", task, latest }));
        if (task.detail) {
          if (latest) {
            out.push(h("details", { key: "detail", className: "dps-details" },
              h("summary", null, "任务说明"),
              h("div", { className: "dps-handoff", style: { marginTop: "6px" } },
                h("div", { className: "dps-handoff-body" }, task.detail))
            ));
          } else {
            out.push(h("div", { key: "detail", className: "dps-handoff" },
              h("div", { className: "dps-handoff-body" }, task.detail)));
          }
        }
        if (oldHandoffs.length) {
          out.push(h("details", { key: "history", className: "dps-details" },
            h("summary", null, `历史交接（${oldHandoffs.length}）`),
            oldHandoffs.map((hnd, index) => {
              const reps = (task.responses || []).filter((r) => r.handoffAt === hnd.at);
              return h("div", { key: index, className: "dps-handoff", style: { marginTop: "6px" } },
                h("div", { className: "dps-handoff-head" }, fmtTime(hnd.at) + " · " + (hnd.device || "")),
                h("div", { className: "dps-handoff-body" }, hnd.content),
                reps.length ? h("div", { className: "dps-muted" },
                  "我的回答：" + reps.map((r) => (r.kind === "choice" ? "选择：" : "补充：") + String(r.answer || "").slice(0, 200)).join("；")) : null
              );
            })
          ));
        }
        if (sessions.length) {
          out.push(h("div", { key: "sessions-head", className: "dps-sub" }, "执行会话"));
          sessions.forEach((s) => out.push(h("button", {
            key: "session-" + s.sessionId, type: "button", className: "dps-krow",
            onClick: () => {
              closeDrawer();
              openHostSession(s.sessionId, {}, () => toast("无法自动打开，请在左侧工作区列表点击该会话", true));
            }
          },
            iconElement("messages"),
            h("span", null, s.title),
            h("span", { className: "dps-spacer" }),
            h("span", { className: "dps-code" }, s.sessionId.slice(0, 16) + "…")
          )));
        }
        if (reviews.length) {
          out.push(h("div", { key: "reviews-head", className: "dps-sub" }, "审核记录"));
          reviews.forEach((rv) => out.push(h("button", {
            key: "review-" + rv.id, type: "button", className: "dps-krow",
            onClick: () => openReviewDetail(rv)
          },
            h("span", { className: "dps-code" }, rv.code),
            h("span", null, `${L.reviewType[rv.type] || rv.type}`),
            h("span", { className: "dps-spacer" }),
            h("span", { className: "dps-badge " + (rv.stale ? "stale" : rv.status) }, rv.stale ? "已过期" : (L.review[rv.status] || rv.status))
          )));
        }
        if (isParent) {
          out.push(h("div", { key: "kids-head", className: "dps-sub" }, `子任务（${kids.length}）· 平均推进 ${sum.progress}%`));
          kids.forEach((c) => {
            const dep = (c.dependsOn || []).map((id) => (B().tasks.find((x) => x.id === id) || {}).code).filter(Boolean);
            const childProgress = c.status === "done" ? 100 : Math.max(0, Math.min(100, Math.round(Number(c.progress) || 0)));
            out.push(h("button", {
              key: "kid-" + c.id, type: "button", className: "dps-krow",
              onClick: () => openTaskDrawerV5(c.id)
            },
              h("span", { className: "dps-code" }, c.code),
              h("span", { className: "dps-st-kid-title" }, c.title + (dep.length ? "（依赖 " + dep.join("、") + "）" : "")),
              h("span", { className: "dps-spacer" }),
              h(TaskStatusBadge, { task: c }),
              h("span", { className: "dps-muted" }, childProgress + "%")
            ));
          });
        }
        if (isParent) {
          out.push(h("div", { key: "actions", className: "dps-dialog-actions dps-dialog-foot" },
            h("button", { type: "button", className: "dps-btn ai", onClick: expandSubtasks },
              iconElement("layers"), h("span", null, "展开子任务"))
          ));
        } else if (mainBtn || more.length) {
          out.push(h("div", { key: "actions", className: "dps-dialog-actions dps-dialog-foot" },
            mainBtn || null,
            more.length ? h("button", {
              type: "button", className: "dps-icon-btn dps-row-more", title: "更多操作", "aria-label": "更多操作",
              onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, more); }
            }, iconElement("more")) : null
          ));
        }
        return h(React.Fragment, null, out);
      }

      // 任务行操作：只把「下一步」做成按钮，其余收进 ⋯ 菜单
      function taskRowActions(task) {
        const acts = [];
        const add = (label, cls, iconName, fn) => acts.push({ label, cls, icon: iconName, fn });
        const exec = () => startSession({ kind: "execute", taskCode: task.code, toast: `正在新建执行会话（${task.code}）…` });
        const finish = () => mutateTaskV5(task, { status: "done" }, `${task.code} 已完成`);
        const handle = () => openTaskDrawerV5(task.id);
        const needsAction = taskNeedsAction(task);
        const result = task.result || {};
        const waitingForUser = taskWaitingForUser(task);
        const canSend = taskCanSendAnswers(task);
        const allSent = taskAnswersSent(task);
        // 回答已提交（或 agent 只写了待处理 / 阻塞、没有待填项）后，下一步是回到会话继续
        const readyToContinue = Boolean(result.formatted) && ["needs_input", "blocked"].includes(result.state) && !needsAction;
        const activeReview = taskActiveReview(task);
        const passedReview = task.status === "review" ? taskLatestPassedReview(task) : null;
        const viewReview = (rv, cls = "") => add("查看审核", cls, "review", () => openReviewDetail(rv));
        const primaryForActive = (fallback) => {
          if (needsAction) { add("处理", "primary", "help", handle); return; }
          if (canSend) { add("发送", "primary", "send", () => sendTaskAnswers(task, null)); return; }
          if (allSent) { add("查看会话", "ai", "sparkles", () => continueTask(task)); return; }
          if (readyToContinue) { add("继续", "ai", "sparkles", () => continueTask(task)); return; }
          fallback();
        };
        if (task.status === "todo") {
          if (activeReview) {
            primaryForActive(() => viewReview(activeReview, "primary"));
            if (!waitingForUser) {
              add("执行", "ai", "sparkles", exec);
              add("完成", "accept", "check", finish);
            }
          } else {
            primaryForActive(() => add("执行", "ai", "sparkles", exec));
            if (!waitingForUser) add("完成", "accept", "check", finish);
          }
        } else if (task.status === "doing") {
          if (activeReview) {
            primaryForActive(() => viewReview(activeReview, "primary"));
            if (!waitingForUser) {
              add("继续", "ai", "sparkles", () => continueTask(task));
              add("标记待审核", "", null, () => mutateTaskV5(task, { status: "review" }, `${task.code} → 待审核`));
              add("完成", "accept", "check", finish);
            }
          } else {
            primaryForActive(() => add("继续", "ai", "sparkles", () => continueTask(task)));
            if (!waitingForUser) {
              add("标记待审核", "", null, () => mutateTaskV5(task, { status: "review" }, `${task.code} → 待审核`));
              add("完成", "accept", "check", finish);
            }
          }
        } else if (task.status === "review") {
          if (activeReview) {
            // 审核进行中：状态显示「审核中」，主操作改为查看审核，不再重复提供审核入口
            primaryForActive(() => viewReview(activeReview, "primary"));
            if (!waitingForUser) {
              if (!needsAction) add("继续", "", "play", () => continueTask(task));
              add("完成", "accept", "check", finish);
            }
          } else if (passedReview) {
            // 审核已通过：下一步是人工验收（完成），重新审核收进 ⋯ 菜单
            primaryForActive(() => add("完成", "accept", "check", finish));
            if (!waitingForUser) {
              if (!needsAction) add("继续", "", "play", () => continueTask(task));
              add("重审", "", "review", () => startTaskReviewV5(task));
            }
          } else {
            primaryForActive(() => add("审核", "primary", "review", () => startTaskReviewV5(task)));
            if (!waitingForUser) {
              if (!needsAction) add("继续", "", "play", () => continueTask(task));
              add("完成", "accept", "check", finish);
            }
          }
        } else if (task.status === "done") {
          if (activeReview) viewReview(activeReview, "primary");
          else add("审核", "", "review", () => startTaskReviewV5(task));
          add("继续", "", "play", () => continueTask(task));
          add("重开", "", null, () => mutateTaskV5(task, { status: "todo", progress: 0 }, `${task.code} 已重开`));
        } else {
          add("重开", "", null, () => mutateTaskV5(task, { status: "todo", progress: 0 }, `${task.code} 已重开`));
        }
        return acts;
      }
      function TaskSubtaskPane({ task, sum }) {
        const kids = taskKidsV5(task.id);
        const available = ["all"].concat(["doing", "review", "done", "todo", "cancelled"].filter((key) => sum.counts[key] > 0));
        let active = state.subtaskFilters[task.id] || "all";
        if (!available.includes(active)) { active = "all"; state.subtaskFilters[task.id] = "all"; }
        const visible = active === "all" ? kids : kids.filter((k) => k.status === active);
        const [, forceRender] = React.useReducer((n) => n + 1, 0);
        const select = (key) => {
          if (state.subtaskFilters[task.id] === key) return;
          state.subtaskFilters[task.id] = key;
          forceRender();
        };
        const onTabsKeyDown = (event) => {
          const items = [...event.currentTarget.querySelectorAll(".dps-st-tab")];
          const index = items.indexOf(document.activeElement);
          if (index < 0) return;
          let next = -1;
          if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % items.length;
          else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + items.length) % items.length;
          else if (event.key === "Home") next = 0;
          else if (event.key === "End") next = items.length - 1;
          if (next >= 0) { event.preventDefault(); items[next].click(); }
        };
        let domKey = 0;
        return h("div", { className: "dps-st-pane" },
          h("div", { className: "dps-st-pane-bar" },
            h("div", {
              className: "dps-st-tabs", role: "tablist", "aria-label": trText(`${task.code} 子任务筛选`),
              onKeyDown: onTabsKeyDown
            }, available.map((key) => {
              const count = key === "all" ? sum.total : sum.counts[key];
              const selected = key === active;
              return h("button", {
                key, type: "button", className: "dps-st-tab" + (selected ? " active" : ""),
                role: "tab", id: `dps-st-tab-${task.id}-${key}`, "aria-selected": selected ? "true" : "false",
                tabIndex: selected ? 0 : -1, "data-subtask-filter": String(task.id), "data-status": key,
                "aria-controls": `dps-st-sublist-${task.id}`, onClick: () => select(key)
              }, trText(key === "all" ? "全部" : (L.task[key] || key)),
                h("span", { className: "dps-st-tab-count" }, String(count)));
            })),
            h("span", { className: "dps-st-pane-hint" }, trText(active === "all" ? `${sum.total} 项` : `${visible.length} / ${sum.total} 项`))
          ),
          h("div", { className: "dps-st-listwrap" },
            h("div", { className: "dps-st-sublist-head", "aria-hidden": "true" },
              ["编号", "子任务", "状态", "推进", "操作"].map((x, i) => h("span", { key: i }, trText(x)))),
            visible.length
              ? h("ul", {
                id: `dps-st-sublist-${task.id}`, role: "tabpanel",
                "aria-labelledby": `dps-st-tab-${task.id}-${active}`, className: "dps-st-sublist"
              }, visible.map((k) => h(TaskSubtaskRow, { key: k.id, task: k })))
              : h("div", {
                id: `dps-st-sublist-${task.id}`, role: "tabpanel",
                "aria-labelledby": `dps-st-tab-${task.id}-${active}`, className: "dps-st-empty"
              }, trText("当前筛选下没有子任务"))
          )
        );
      }
      function TaskMainItem({ task, rerender }) {
        const kids = taskKidsV5(task.id);
        const sum = summarizeTasksV5(kids);
        const open = kids.length > 0 && state.taskOpen.has(task.id);
        const toggleKids = (event) => {
          event.stopPropagation();
          if (state.taskOpen.has(task.id)) state.taskOpen.delete(task.id);
          else {
            state.taskOpen.add(task.id);
            if (!state.subtaskFilters[task.id]) state.subtaskFilters[task.id] = "all";
          }
          rerender();
        };
        const titleChildren = [
          h("button", { key: "title", type: "button", className: "dps-st-titlebtn dps-st-main-title" }, task.title),
          (task.priority === "P0" || task.priority === "P1") ? h("span", { key: "priority", className: "dps-tag" }, task.priority) : null,
          (task.blockedBy || []).length ? h("span", { key: "blocked", className: "dps-badge blocked" }, "阻塞：" + task.blockedBy.join("、")) : null
        ];
        if (kids.length) {
          const markLabel = `${open ? "收起" : "展开"} ${task.code} 的子任务与进度看板（平均推进 ${sum.progress}%）`;
          titleChildren.push(h("button", {
            key: "kidmark", type: "button", className: "dps-st-kidmark",
            "data-subtask-toggle": String(task.id), "data-state": sum.status,
            "aria-expanded": open ? "true" : "false", "aria-controls": `dps-st-panel-${task.id}`,
            "aria-label": markLabel, title: markLabel, onClick: toggleKids
          },
            iconElement("layers"),
            h("span", null, trText("含子任务")),
            h("span", { className: "dps-st-kidmark-count" }, String(sum.total)),
            h("span", { className: "dps-st-kidmark-chev" }, iconElement("chevron"))
          ));
        }
        const titleCell = h("div", { className: "dps-st-titlecell" }, ...titleChildren);
        return h("article", { className: "dps-st-item" + (open ? " open" : ""), "data-task": String(task.id) },
          h("div", { className: "dps-st-mainrow", onClick: () => openTaskDrawerV5(task.id) },
            h("div", { className: "dps-st-code" }, task.code),
            titleCell,
            h("div", { className: "dps-st-status" }, h(TaskStatusBadge, { task }), h(TaskAttentionBadges, { task })),
            h("div", { className: "dps-st-actions" },
              kids.length ? null : h(TaskRowActions, { actions: taskRowActions(task), boxClass: "dps-st-actions" })
            )
          ),
          open ? h("section", {
            className: "dps-st-panel", id: `dps-st-panel-${task.id}`,
            "aria-label": trText(`${task.code} 子任务与进度看板`)
          },
            h(SubtaskBoard, { task, sum }),
            h(TaskSubtaskPane, { task, sum })
          ) : null
        );
      }
      function TasksPage() {
        const summary = B().summary || { readyTasks: [], blockedTasks: [] };
        const tasks = B().tasks || [];
        const mainTasks = taskMainV5();
        const [statusFilter, setStatusFilter] = React.useState(() => state.taskFilterStatus || "");
        const [typeFilter, setTypeFilter] = React.useState(() => state.taskFilterType || "");
        const [query, setQuery] = React.useState(() => state.taskFilterQ || "");
        const [, forceRender] = React.useReducer((n) => n + 1, 0);
        const hasKids = (t) => taskKidsV5(t.id).length > 0;
        const q = query.trim().toLowerCase();
        const visible = mainTasks.filter((t) => (!statusFilter || taskDisplayStatus(t).key === statusFilter)
          && (!typeFilter || (typeFilter === "with_subtasks" ? hasKids(t) : !hasKids(t)))
          && (!q || String(t.title).toLowerCase().includes(q) || String(t.code).toLowerCase().includes(q)));
        const activeSubtasks = taskActiveSubtasksV5();
        const withSubtasks = mainTasks.filter(hasKids).length;
        const plain = mainTasks.length - withSubtasks;
        const countText = visible.length === mainTasks.length ? `${mainTasks.length} 项` : `${visible.length} / ${mainTasks.length} 项`;
        const statusOptions = [{ value: "", label: "全部状态" }, ...["todo", "doing", "reviewing", "review", "done", "cancelled"].map((value) => ({ value, label: L.task[value] }))];
        const typeOptions = [
          { value: "", label: "全部类型" },
          { value: "plain", label: "普通任务" },
          { value: "with_subtasks", label: "存在子任务" }
        ];
        return h(React.Fragment, null,
          h("div", { className: "dps-filterbar" },
            h("select", {
              className: "dps-select", "aria-label": "任务状态", value: statusFilter,
              onChange: (event) => { setStatusFilter(event.target.value); state.taskFilterStatus = event.target.value; }
            }, statusOptions.map((o, i) => h("option", { key: i, value: o.value }, trText(o.label)))),
            h("select", {
              className: "dps-select", "aria-label": "任务类型", title: "任务类型", value: typeFilter,
              onChange: (event) => { setTypeFilter(event.target.value); state.taskFilterType = event.target.value; }
            }, typeOptions.map((o, i) => h("option", { key: i, value: o.value }, trText(o.label)))),
            h("input", {
              className: "dps-input", type: "search", placeholder: "搜索主任务标题或编号", "aria-label": "搜索主任务",
              value: query,
              onChange: (event) => { setQuery(event.target.value); state.taskFilterQ = event.target.value; }
            }),
            h("span", { className: "dps-spacer" }),
            h("span", { className: "dps-muted" },
              trText(`可开工 ${summary.readyTasks.length} · 被阻塞 ${summary.blockedTasks.length} · 子任务 ${taskActiveSubtasksV5().length}`))
          ),
          activeSubtasks.length ? h("div", { className: "dps-st-ov-slot" }, h(SubtaskOverview, { mainTasks, subtasks: activeSubtasks })) : null,
          h("div", { className: "dps-st-list-slot" },
            h("div", { className: "dps-st-listbar" },
              h("h2", null, trText("主任务")),
              h("small", null, trText(`${countText} · 普通任务 ${plain} · 存在子任务 ${withSubtasks}`))
            ),
            visible.length
              ? h(React.Fragment, null,
                h("div", { className: "dps-st-head", "aria-hidden": "true" },
                  ["编号", "主任务", "状态", "操作"].map((x, i) => h("span", { key: i }, trText(x)))),
                h("div", { className: "dps-st-list" }, visible.map((t) => h(TaskMainItem, { key: t.id, task: t, rerender: forceRender })))
              )
              : h("div", { className: "dps-st-noresult" }, trText("没有匹配的主任务"))
          )
        );
      }
      function renderTasksV5(container, headSlot) {
        const summary = B().summary || { readyTasks: [], blockedTasks: [] };
        const tasks = B().tasks || [];
        const talk = () => startSession({ kind: "task", toast: "正在新建任务沟通会话…" });
        headSlot.append(pageHead(tr("page.tasks"), null, [
          btn("新建", "ai", talk, "sparkles")
        ]));
        if (!tasks.length) {
          container.append(emptyState("还没有任务", "", [btn("新建", "ai", talk, "sparkles")]));
          return;
        }
        mountPageReact(container, h(TasksPage));
      }

      // ---- Tab：文档（固定概览文档 + 自由格式、无分类的其他文档） ----
      function DocRightContent({ doc }) {
        const historyRef = React.useRef(null);
        const history = state.docMode === "history";
        React.useEffect(() => {
          if (history && historyRef.current) renderDocHistory(historyRef.current, doc);
        }, [history, doc.id]);
        if (history) return h("div", { ref: historyRef });
        return h(DocReadView, { doc });
      }
      function DocsPage() {
        const docs = B().docs || [];
        const trashDocs = B().trashDocs || [];
        const docView = state.docView === "trash" ? "trash" : "docs";
        if (state.docView !== docView) state.docView = docView;
        const [query, setQuery] = React.useState(() => state.docSearchQ || "");
        const tabs = [
          { key: "docs", label: "文档", icon: "file", count: docs.length, title: "文档列表" },
          { key: "trash", label: "垃圾箱", icon: "trash", count: trashDocs.length, title: "已删除的文档：可恢复或彻底删除" }
        ];
        const switchView = (key) => {
          if (state.docView === key) return;
          state.docView = key;
          state.docMode = "read";
          state.docPart = "business";
          closePopMenu();
          rerenderAtTop();
        };
        const modeBar = h("div", { className: "dps-doc-modebar" },
          h("div", { className: "dps-doc-tabs", role: "tablist", "aria-label": "文档视图" },
            tabs.map((m) => h("button", {
              key: m.key, type: "button", id: "dps-doc-tab-" + m.key, title: trText(m.title),
              className: "dps-doc-tab" + (docView === m.key ? " active" : ""),
              role: "tab", "aria-selected": docView === m.key ? "true" : "false", "aria-controls": "dps-doc-view-pane",
              onClick: () => switchView(m.key)
            },
              iconElement(m.icon),
              h("span", null, trText(m.label)),
              h("span", { className: "dps-doc-tab-count" }, String(m.count))
            ))
          )
        );
        if (docView === "trash") {
          return h(React.Fragment, null, modeBar, h(DocsTrashView));
        }
        const items = docTree();
        const q = String(query || "").trim().toLowerCase();
        const visible = q ? items.filter(({ d }) => String(d.title || "").toLowerCase().includes(q)) : items;
        const treeChildren = [
          h("div", { key: "head", className: "dps-tree-head" }, trText(q ? `文档（${docs.length}）· 匹配 ${visible.length}` : `文档（${docs.length}）`))
        ];
        if (!items.length) {
          treeChildren.push(h("div", { key: "empty", className: "dps-muted" }, trText("还没有文档")));
        } else {
          treeChildren.push(h("input", {
            key: "search", type: "search", className: "dps-input dps-doc-search",
            placeholder: trText("搜索文档标题"), "aria-label": "搜索文档标题",
            autoComplete: "off", spellCheck: false, value: query,
            onChange: (event) => { setQuery(event.target.value); state.docSearchQ = event.target.value; },
            onKeyDown: (event) => {
              if (event.key !== "Escape" || !query) return;
              event.preventDefault();
              event.stopPropagation();
              setQuery("");
              state.docSearchQ = "";
            }
          }));
          treeChildren.push(h("div", { key: "items", className: "dps-tree-items" },
            visible.length
              ? visible.map(({ d, depth }) => h("button", {
                key: d.id, type: "button", className: "dps-tree-item" + (d.id === state.docSelectedId ? " active" : ""),
                style: { paddingLeft: 8 + depth * 14 + "px" },
                title: d.implContent ? "双文本：业务规则 + 实现链路" : undefined,
                onClick: () => { state.docSelectedId = d.id; state.docMode = "read"; state.docPart = "business"; rerenderAtTop(); }
              },
                depth ? h("span", { className: "dps-tree-caret" }, "└") : null,
                iconElement(d.isOverview ? "overview" : "file"),
                h("span", { className: "dps-tree-name" }, d.title),
                d.isOverview
                  ? h("span", { className: "dps-badge creating" }, trText("固定"))
                  : h("span", { className: "dps-tree-code" }, d.code)
              ))
              : h("div", { className: "dps-muted dps-tree-empty" }, trText("没有匹配的文档"))
          ));
        }
        const tree = h("aside", { className: "dps-tree-box" }, treeChildren);
        const doc = B().docs.find((x) => x.id === state.docSelectedId);
        const right = h("div", { className: "dps-card dps-doc-card" },
          doc ? h(DocRightContent, { doc }) : h("div", { className: "dps-empty" }, trText("选择一篇文档查看"))
        );
        return h(React.Fragment, null, modeBar,
          h("div", {
            className: "dps-cols-docs", id: "dps-doc-view-pane", role: "tabpanel", "aria-labelledby": "dps-doc-tab-docs"
          }, tree, right));
      }
      function renderDocs(container, headSlot) {
        headSlot.append(pageHead(tr("page.docs"), null, [
          btn("生成", "ai", startDocsInitSession, "sparkles")
        ]));
        mountPageReact(container, h(DocsPage));
      }

      // 垃圾箱视图：只读查看已删除文档；可恢复回文档列表，或彻底删除（正文与历史版本一并清除）
      function DocTrashPaper({ doc, text, label }) {
        const ref = React.useRef(null);
        React.useEffect(() => { if (ref.current) bindXref(ref.current); }, [text, label]);
        const html = React.useMemo(() => {
          const template = document.createElement("template");
          template.innerHTML = text ? mdToHtml(text, { hints: true }) : "";
          const content = template.content;
          const firstH1 = content.firstElementChild;
          if (firstH1 && firstH1.tagName === "H1" && firstH1.textContent.trim() === String(doc.title).trim()) firstH1.remove();
          if (label) {
            const note = document.createElement("div");
            note.className = "dps-doc-impl-note";
            note.textContent = label;
            content.prepend(note);
          }
          if (!text) {
            const empty = document.createElement("div");
            empty.className = "dps-muted dps-doc-ro-empty";
            empty.textContent = "（无正文）";
            content.append(empty);
          }
          const holder = document.createElement("div");
          holder.append(content);
          return holder.innerHTML;
        }, [doc.title, text, label]);
        return h("div", { ref, className: "dps-doc-view dps-doc-paper", dangerouslySetInnerHTML: { __html: html } });
      }
      function DocTrashCard({ doc }) {
        return h("div", { className: "dps-card dps-doc-card" },
          h("div", { className: "dps-doc-head" },
            h("div", { className: "dps-doc-copy" },
              h("h2", { className: "dps-doc-title" }, doc.title),
              h("div", { className: "dps-doc-eyebrow" },
                h("span", { className: "dps-code-chip" }, doc.code),
                h("span", { className: "dps-badge " + doc.status }, trText(L.doc[doc.status] || doc.status)),
                h("span", { className: "dps-doc-trash-at" }, trText(`已删除 · ${fmtTime(doc.deletedAt)}`)),
                h("span", null, trText(`更新 ${fmtTime(doc.updatedAt)} · v${doc.version}`))
              )
            ),
            h("div", { className: "dps-actions-cell dps-doc-acts" },
              h(TrashPickerButton, { current: doc }),
              h(RButton, { text: "恢复", cls: "dps-btn-sm", icon: "back", onClick: () => restoreTrashDoc(doc) }),
              h(RButton, { text: "彻底删除", cls: "dps-btn-sm danger", icon: "trash", onClick: () => confirmPurgeTrashDoc(doc) })
            )
          ),
          h(DocTrashPaper, { key: "content", doc, text: doc.content }),
          doc.implContent ? h(DocTrashPaper, { key: "impl", doc, text: doc.implContent, label: "实现链路附卷" }) : null
        );
      }
      function DocsTrashView() {
        const trashDocs = B().trashDocs || [];
        const treeChildren = [h("div", { key: "head", className: "dps-tree-head" }, trText(`垃圾箱（${trashDocs.length}）`))];
        let right;
        if (!trashDocs.length) {
          treeChildren.push(h("div", { key: "empty", className: "dps-muted dps-tree-empty" }, trText("垃圾箱是空的")));
          right = h("div", { className: "dps-card dps-doc-card" },
            h("div", { className: "dps-empty" },
              h("strong", null, trText("垃圾箱是空的")),
              h("div", null, "")));
        } else {
          const doc = trashDocs.find((d) => d.id === state.trashSelectedId) || trashDocs[0];
          state.trashSelectedId = doc.id;
          treeChildren.push(h("div", { key: "list", className: "dps-tree-items" }, trashDocs.map((d) => h("button", {
            key: d.id, type: "button", className: "dps-tree-item" + (d.id === doc.id ? " active" : ""),
            title: `删除于 ${fmtTime(d.deletedAt)}`,
            onClick: () => {
              if (state.trashSelectedId === d.id) return;
              state.trashSelectedId = d.id;
              rerenderAtTop();
            }
          },
            iconElement("trash"),
            h("span", { className: "dps-tree-name" }, d.title),
            h("span", { className: "dps-tree-code" }, d.code)
          ))));
          right = h(DocTrashCard, { doc });
        }
        return h("div", {
          className: "dps-cols-docs", id: "dps-doc-view-pane", role: "tabpanel", "aria-labelledby": "dps-doc-tab-trash"
        },
          h("aside", { className: "dps-tree-box" }, treeChildren),
          right
        );
      }

      function TrashPickerButton({ current }) {
        const trashDocs = B().trashDocs || [];
        const open = (event) => {
          event.stopPropagation();
          const items = [{ heading: `垃圾箱 · ${trashDocs.length} 篇` }];
          trashDocs.forEach((d) => {
            items.push({
              doc: { code: d.code, title: d.title, isOverview: false, active: d.id === current.id, icon: "trash" },
              onClick: () => {
                if (d.id === current.id) return;
                state.trashSelectedId = d.id;
                state.docView = "trash";
                state.docMode = "read";
                rerenderAtTop();
              }
            });
          });
          openPopMenu(event.currentTarget, items);
        };
        return h("button", {
          type: "button", className: "dps-btn dps-btn-sm dps-doc-switch", title: "切换垃圾箱文档",
          "aria-haspopup": "menu", "aria-expanded": "false", onClick: open
        },
          iconElement("trash"),
          h("span", null, trText("垃圾箱")),
          h("span", { className: "dps-doc-count" }, String(trashDocs.length)),
          iconElement("chevron", "dps-doc-chev")
        );
      }
      function restoreTrashDoc(doc) {
        rpc("doc.restore", { id: doc.id }).then(() => {
          state.trashSelectedId = null;
          state.docView = "docs";
          state.docSelectedId = doc.id;
          state.docMode = "read";
          state.docPart = "business";
          return reloadBundle().then(() => {
            if (!B().docs.some((d) => d.id === doc.id)) {
              state.docSelectedId = B().docs.length ? (B().docs.find((d) => d.isOverview) || B().docs[0]).id : null;
            }
            renderAll();
            toast("文档已恢复");
          });
        }).catch((e) => toast(e instanceof Error ? e.message : String(e), true));
      }
      function confirmPurgeTrashDoc(doc) {
        confirmModal("彻底删除文档", `彻底删除「${doc.title}」？正文与历史版本都无法恢复。`, () => {
          return rpc("doc.purge", { id: doc.id }).then(() => {
            if (state.trashSelectedId === doc.id) state.trashSelectedId = null;
            return reloadBundle().then(() => {
              const rest = B().trashDocs || [];
              if (!rest.some((d) => d.id === state.trashSelectedId)) state.trashSelectedId = rest.length ? rest[0].id : null;
              closeDrawer();
              renderAll();
              toast("文档已彻底删除");
            });
          });
        }, true, "彻底删除");
      }
      // 目录项点击：滚到章节并高亮一下（系统开启「减弱动态效果」时直接跳转）
      function jumpToSection(h2) {
        const smooth = !window.matchMedia || !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        h2.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
        h2.classList.remove("flash");
        void h2.offsetWidth; // 强制回流，重复点击同一章也能重新触发高亮
        h2.classList.add("flash");
      }
      // 文档列表按钮：宽屏有左侧文档树时隐藏，阅读区较窄时由它弹出菜单切换文档
      function DocPickerButton({ current }) {
        const open = (event) => {
          event.stopPropagation();
          const docs = B().docs.length;
          const items = [{ heading: `切换文档 · ${docs} 篇` }];
          docTree().forEach(({ d }) => {
            items.push({
              doc: { code: d.code, title: d.title, isOverview: !!d.isOverview, active: d.id === current.id },
              onClick: () => {
                if (d.id === current.id) return;
                state.docSelectedId = d.id;
                state.docMode = "read";
                state.docPart = "business";
                rerenderAtTop();
              }
            });
          });
          openPopMenu(event.currentTarget, items);
        };
        return h("button", {
          type: "button", className: "dps-btn dps-btn-sm dps-doc-switch", title: "切换文档",
          "aria-haspopup": "menu", "aria-expanded": "false", onClick: open
        },
          iconElement("file"),
          h("span", null, trText("文档列表")),
          h("span", { className: "dps-doc-count" }, String(B().docs.length)),
          iconElement("chevron", "dps-doc-chev")
        );
      }
      // 目录按钮：用单行入口 + 弹出章节列表替代铺开的 chip 云，避免长标题把正文挤到屏幕外
      function DocTocButton({ heads }) {
        const open = (event) => {
          event.stopPropagation();
          openPopMenu(event.currentTarget, [
            { heading: `本文目录 · ${heads.length} 节` },
            ...heads.map((h2, i) => ({
              toc: true, index: i + 1, label: h2.textContent,
              onClick: () => jumpToSection(h2)
            }))
          ]);
        };
        return h("button", {
          type: "button", className: "dps-btn dps-btn-sm dps-doc-toc-btn", title: `本文目录（${heads.length} 节）`,
          "aria-haspopup": "menu", "aria-expanded": "false", onClick: open
        },
          iconElement("list"),
          h("span", null, trText("目录")),
          h("span", { className: "dps-doc-count" }, String(heads.length)),
          iconElement("chevron", "dps-doc-chev")
        );
      }
      // 双文本文档正文切换：业务规则（默认）↔ 实现链路附卷。没有 implContent 的文档不显示切换。
      function DocPartTabs() {
        return h("div", { className: "dps-doc-parts", role: "tablist", "aria-label": "文档正文切换" },
          [
            { key: "business", label: "业务规则" },
            { key: "impl", label: "实现链路" }
          ].map((p) => {
            const active = state.docPart === p.key;
            return h("button", {
              key: p.key, type: "button", className: "dps-doc-part" + (active ? " active" : ""),
              role: "tab", "aria-selected": active ? "true" : "false",
              onClick: () => {
                if (state.docPart === p.key) return;
                state.docPart = p.key;
                rerenderAtTop();
              }
            }, trText(p.label));
          })
        );
      }
      // 基本信息（标题 / 状态）用小弹窗改；正文仍只能由 agent 在文档会话中写入
      function docInfoForm(doc) {
        formModal({
          title: "基本信息",
          fields: [
            { key: "title", label: "标题", type: "text", value: doc.title },
            { key: "status", label: "状态", type: "select", options: Object.entries(L.doc).map(([value, label]) => ({ value, label })), value: doc.status }
          ],
          onSubmit: (v) => rpc("doc.update", { id: doc.id, patch: { title: v.title, status: v.status } })
            .then(() => { toast("已保存"); return reloadBundle().then(renderAll); })
        });
      }
      function DocReadView({ doc }) {
        const hasImpl = Boolean(doc.implContent);
        if (!hasImpl) state.docPart = "business";
        const showingImpl = hasImpl && state.docPart === "impl";
        const bodyText = showingImpl ? doc.implContent : doc.content;
        const [heads, setHeads] = React.useState([]);
        const viewRef = React.useRef(null);
        React.useLayoutEffect(() => {
          const view = viewRef.current;
          if (!view) return;
          // 正文首个一级标题与文档标题相同 → 不重复显示（标题已在头部）
          const firstH1 = view.firstElementChild;
          if (firstH1 && firstH1.tagName === "H1" && firstH1.textContent.trim() === String(doc.title).trim()) firstH1.remove();
          setHeads([...view.querySelectorAll("h2")]);
          bindXref(view);
        }, [bodyText, doc.title]);
        const copyCmd = () => {};
        const menu = [
          { label: "基本信息", icon: "edit", onClick: () => docInfoForm(doc) },
          { label: "历史版本", icon: "history", onClick: () => { state.docMode = "history"; rerenderAtTop(); } }
        ];
        if (!doc.isOverview) {
          menu.push({ sep: true }, {
            label: "移入垃圾箱", icon: "trash", danger: true, onClick: () => {
              confirmModal("移入垃圾箱", `将「${doc.title}」移入垃圾箱？之后可恢复。`, () => {
                return rpc("doc.delete", { id: doc.id }).then(() => {
                  state.docSelectedId = null;
                  closeDrawer();
                  return reloadBundle().then(() => {
                    renderAll();
                    toast("已移入垃圾箱");
                  });
                });
              }, true, "移入垃圾箱");
            }
          });
        }
        const actions = [];
        if (B().docs.length) actions.push(h(DocPickerButton, { key: "picker", current: doc }));
        if (heads.length) actions.push(h(DocTocButton, { key: "toc", heads }));
        actions.push(h(RButton, {
          key: "edit", text: doc.content || doc.implContent ? "修改" : "撰写", cls: "ai dps-btn-sm", icon: "sparkles",
          onClick: () => pickDocsForSession(doc)
        }));
        actions.push(h("button", {
          key: "more", type: "button", className: "dps-icon-btn dps-row-more", title: "更多操作", "aria-label": "更多操作",
          onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, menu); }
        }, iconElement("more")));
        const eyebrow = h("div", { className: "dps-doc-eyebrow" },
          h("span", { className: "dps-code-chip" }, doc.code),
          h("span", { className: "dps-badge " + doc.status }, trText(L.doc[doc.status] || doc.status)),
          h("span", null, trText(`更新 ${fmtTime(doc.updatedAt)} · v${doc.version}`))
        );
        const copy = h("div", { className: "dps-doc-copy" },
          h("h2", { className: "dps-doc-title" }, doc.title),
          eyebrow,
          hasImpl ? h(DocPartTabs) : null
        );
        const head = h("div", { className: "dps-doc-head" },
          copy,
          h("div", { className: "dps-actions-cell dps-doc-acts" }, actions)
        );
        let view;
        if (!doc.content && !doc.implContent) {
          view = h("div", { ref: viewRef, className: "dps-doc-view dps-doc-paper" },
            h("div", { className: "dps-empty" },
              h("strong", null, trText("还没有正文")),
              h("div", null, ""),
              h("div", { className: "dps-empty-cta" },
                h("button", { type: "button", className: "dps-btn ai", onClick: () => pickDocsForSession(doc) },
                  iconElement("sparkles"), h("span", null, trText("撰写"))))));
        } else if (!bodyText) {
          view = h("div", { ref: viewRef, className: "dps-doc-view dps-doc-paper" },
            h("div", { className: "dps-muted dps-doc-ro-empty" }, trText("暂无内容")));
        } else {
          view = h("div", {
            ref: viewRef, className: "dps-doc-view dps-doc-paper",
            dangerouslySetInnerHTML: { __html: mdToHtml(bodyText, { hints: true }) }
          });
        }
        return h(React.Fragment, null, head, view);
      }
      function renderDocRead(right, doc) {
        mountPageReact(right, h(DocReadView, { doc }));
      }

      function DocRevisionItem({ doc, rev }) {
        const [open, setOpen] = React.useState(false);
        const revContent = rev.content || "";
        const preview = revContent.slice(0, 120) + (revContent.length > 120 ? "…" : "")
          + (rev.implContent ? `\n＋ 实现链路附卷（${rev.implContent.length} 字）` : "");
        const rollback = () => confirmModal("回滚", `回滚到 r${rev.revision}？当前内容会先自动留档。`, () => {
          rpc("doc.rollback", { id: doc.id, revision: rev.revision })
            .then(() => { closeDrawer(); state.docMode = "read"; state.scrollReset = true; return reloadBundle().then(renderAll); })
            .then(() => toast("已回滚"));
        });
        return h("div", { className: "dps-handoff" },
          h("div", { className: "dps-handoff-head" },
            h("b", null, "r" + rev.revision),
            h("span", null, rev.title),
            h("span", null, fmtTime(rev.at))
          ),
          h("div", { className: "dps-handoff-body" }, preview),
          open ? h(React.Fragment, null,
            h("div", { className: "dps-doc-view", dangerouslySetInnerHTML: { __html: mdToHtml(revContent) } }),
            rev.implContent ? h("div", { className: "dps-doc-impl-note" }, "实现链路附卷") : null,
            rev.implContent ? h("div", { className: "dps-doc-view", dangerouslySetInnerHTML: { __html: mdToHtml(rev.implContent) } }) : null
          ) : null,
          h("div", { className: "dps-dialog-actions" },
            h("button", { type: "button", className: "dps-btn dps-btn-sm", onClick: () => setOpen((value) => !value) },
              h("span", null, open ? "收起" : "展开")),
            h("button", { type: "button", className: "dps-btn dps-btn-sm", onClick: rollback },
              h("span", null, "回滚"))
          )
        );
      }
      function DocHistoryBody({ doc, data }) {
        const revisions = data.revisions || [];
        return h("div", { className: "dps-doc-pad" },
          h("div", { className: "dps-meta-line" },
            h("button", {
              type: "button", className: "dps-btn dps-btn-sm",
              onClick: () => { state.docMode = "read"; rerenderAtTop(); }
            }, iconElement("back"), h("span", null, "返回")),
            h("span", null, trText(`版本历史 · ${revisions.length} 次留档`))
          ),
          revisions.length
            ? revisions.map((rev) => h(DocRevisionItem, { key: rev.revision, doc, rev }))
            : h("div", { className: "dps-empty" }, "还没有历史版本")
        );
      }
      function renderDocHistory(right, doc) {
        rpc("doc.revisions", { id: doc.id }).then((data) => {
          if (!right.isConnected) return;
          mountPageReact(right, h(DocHistoryBody, { doc, data }));
        }).catch((e) => toast(e.message, true));
      }

      function openXrefCode(code) {
        if (code.startsWith("TASK-")) {
          const task = B().tasks.find((t) => t.code === code);
          if (task) { openTaskDrawerV5(task.id); return; }
        }
        if (code.startsWith("DOC-")) {
          const doc = B().docs.find((x) => x.code === code);
          if (doc) { closePanel(); state.tab = "docs"; state.docView = "docs"; state.docSelectedId = doc.id; state.docMode = "read"; state.docPart = "business"; rerenderAtTop(); return; }
        }
        toast(`未找到 ${code}`);
      }
      function bindXref(scope) {
        scope.querySelectorAll(".dps-xref").forEach((node) => {
          node.addEventListener("click", () => openXrefCode(node.getAttribute("data-code") || ""));
        });
      }

      // 任务变更后的状态提示（只提示，不自动改状态）
      function afterTaskMutation(data) {
        if (!data) return;
        if (data.statusHint) toast(data.statusHint);
      }
      // 审核未提交代码（固定入口）：不选任务，固定审核当前工作区未提交的改动；确认后直接落库并新建独立审核会话
      function confirmWorkspaceReview() {
        confirmModal(
          "审核改动",
          "审核当前工作区未提交的代码改动？将新建独立审核会话，不关联任务。",
          () => startWorkspaceReview(),
          false,
          "审核"
        );
      }
      function startWorkspaceReview() {
        const lockKey = "workspace:" + B().project.id;
        if (reviewStartLocks.has(lockKey)) return;
        reviewStartLocks.add(lockKey);
        closeDrawer();
        return rpc("review.start", { projectId: B().project.id, taskId: null, type: "working-tree", sessionIds: [], createdBy: "user" })
          .then((res) => {
            const review = res.review || {};
            state.selectedReviewId = review.id;
            return reloadBundle().then(() => {
              goTab("reviews");
              const current = (B().reviews || []).find((r) => r.id === review.id) || review;
              const existing = reviewLinkedSessionIds(current);
              if (!res.created && existing.length) {
                toast("审核已在进行中");
                if (!openHostSession(existing[0], {}, () => toast("无法自动打开审核会话，请在左侧工作区列表点击该会话", true))) {
                  toast("无法自动打开审核会话，请在左侧工作区列表点击该会话", true);
                }
                return;
              }
              toast("正在新建审核会话…");
              startSession({
                kind: "review",
                reviewCode: review.code, taskCode: "", sessionIds: [],
                toast: `正在新建审核会话（${review.code}）…`
              });
            });
          })
          .catch((e) => toast(e.message, true))
          .finally(() => reviewStartLocks.delete(lockKey));
      }
      // 发起审核：先落库（REV 记录 + 变更集快照），再新建独立审核会话（不复用任务会话）
      function startReview(task, type, sessionIds) {
        const active = taskActiveReview(task);
        if (active) {
          toast("审核已在进行中");
          openReviewDetail(active);
          return;
        }
        if (reviewStartLocks.has(task.id)) return;
        reviewStartLocks.add(task.id);
        rpc("review.start", { projectId: B().project.id, taskId: task.id, type, sessionIds: sessionIds || [], createdBy: "user" })
          .then((res) => {
            state.selectedReviewId = res.review.id;
            if (!res.created) {
              toast("审核已在进行中");
              return reloadBundle().then(() => goTab("reviews"));
            }
            toast("正在新建审核会话…");
            reloadBundle().then(() => goTab("reviews"));
            startSession({
              kind: type === "sessions" ? "review-sessions" : "review",
              reviewCode: res.review.code, taskCode: task.code, sessionIds: sessionIds || [],
              toast: `正在新建审核会话（${res.review.code}）…`
            });
          })
          .catch((e) => toast(e.message, true))
          .finally(() => reviewStartLocks.delete(task.id));
      }
      // 选一个任务作为审核对象（任务结束后也可审核）
      function PickTaskForReviewBody({ title, tasks, onPick }) {
        return h(React.Fragment, null,
          h("h3", null, title),
          tasks.map((t, index) => {
            const st = taskDisplayStatus(t);
            return h("button", {
              key: t.id ?? index, type: "button", className: "dps-btn",
              style: { justifyContent: "flex-start", marginBottom: "4px" },
              onClick: () => { closeDrawer(); onPick(t); }
            },
              h("span", null, `${t.code}  ${t.title}`),
              h("span", { className: "dps-badge " + (st.key || ""), title: st.title || undefined }, st.label),
              h("span", { className: "dps-muted" }, (t.progress || 0) + "%")
            );
          }),
          h("button", { type: "button", className: "dps-btn", onClick: closeDrawer }, h("span", null, "关闭"))
        );
      }
      function pickTaskForReview(title, cb) {
        const list = B().tasks.filter((t) => t.status !== "cancelled" && !t.splitPending && !taskActiveReview(t));
        if (!list.length) { toast("没有可发起审核的任务", true); return; }
        openDrawer((body) => mountDrawerReact(body, h(PickTaskForReviewBody, { title, tasks: list, onPick: cb })));
      }

      // ---- Tab：审核（先落库 → agent 分析 → 自动联动；验收 / 打回 / 忽略意见由人裁决） ----
      function ReviewsPage({ reviews }) {
        if (!reviews.length) {
          return h("div", { className: "dps-empty" },
            h("strong", null, trText("还没有审核记录")),
            h("div", null, ""));
        }
        const selected = reviews.find((r) => r.id === state.selectedReviewId) || reviews[0];
        return h("div", { className: "dps-cols-reviews" },
          h("div", { className: "dps-rv-list" }, reviews.map((rv) => h("button", {
            key: rv.id, type: "button", className: "dps-rv-item" + (rv.id === selected.id ? " active" : ""),
            onClick: () => { state.selectedReviewId = rv.id; rerenderAtTop(); }
          },
            h("div", { className: "dps-rv-top" },
              h("b", null, rv.code),
              h("span", { className: "dps-badge " + (rv.stale ? "stale" : rv.status) },
                trText(rv.stale ? "已过期" : (L.review[rv.status] || rv.status)))),
            h("div", { className: "dps-rv-title" }, rv.taskCode ? `${rv.taskCode} ${rv.taskTitle || ""}` : trText("当前工作区未提交代码（不关联任务）")),
            h("div", { className: "dps-rv-meta" }, trText(`${L.reviewType[rv.type] || rv.type} · ${fmtTime(rv.finishedAt || rv.startedAt)}`))
          ))),
          h(ReviewDetailCard, { key: selected.id, rv: selected, reviews })
        );
      }
      function renderReviews(container, headSlot) {
        headSlot.append(pageHead(tr("page.reviews"), null, [
          btn("审核改动", "primary", () => confirmWorkspaceReview(), "review")
        ]));
        const reviews = (B().reviews || []).slice().sort((a, b) => String(b.startedAt || "").localeCompare(String(a.startedAt || "")));
        mountPageReact(container, h(ReviewsPage, { reviews }));
      }

      // 审核记录列表按钮：宽屏有左侧记录列表时隐藏，窄屏由它弹出菜单切换记录（交互与文档页的「文档列表」一致）
      function ReviewPickerButton({ current, reviews }) {
        const open = (event) => {
          event.stopPropagation();
          const items = [{ heading: `切换审核记录 · ${reviews.length} 条` }];
          reviews.forEach((rv) => {
            items.push({
              review: {
                icon: "review",
                code: rv.code,
                title: rv.taskCode ? `${rv.taskCode} ${rv.taskTitle || ""}` : "当前工作区未提交代码（不关联任务）",
                active: rv.id === current.id,
                meta: [
                  h("span", { className: "dps-badge " + (rv.stale ? "stale" : rv.status) }, trText(rv.stale ? "已过期" : (L.review[rv.status] || rv.status))),
                  h("span", null, trText(`${L.reviewType[rv.type] || rv.type} · ${fmtTime(rv.finishedAt || rv.startedAt)}`))
                ]
              },
              onClick: () => {
                if (rv.id === current.id) return;
                state.selectedReviewId = rv.id;
                rerenderAtTop();
              }
            });
          });
          openPopMenu(event.currentTarget, items);
        };
        return h("button", {
          type: "button", className: "dps-btn dps-btn-sm dps-rv-switch", title: "切换审核记录",
          "aria-haspopup": "menu", "aria-expanded": "false", onClick: open
        },
          iconElement("review"),
          h("span", null, trText("记录")),
          h("span", { className: "dps-doc-count" }, String(reviews.length)),
          iconElement("chevron", "dps-rv-chev")
        );
      }
      function FindingRow({ rv, finding: f }) {
        const stateLabel = ({ open: "待处理", fixed: "已修复", ignored: "已忽略", applied: "已沉淀" })[f.state || "open"] || f.state;
        return h("div", { className: "dps-handoff" },
          h("div", { className: "dps-handoff-head" },
            h("span", { className: "dps-badge sev-" + (f.severity || "minor") }, trText(L.sev[f.severity] || f.severity)),
            h("span", { className: "dps-badge" }, trText(L.cat[f.category] || f.category)),
            f.file ? h("span", { className: "dps-code" }, f.file + (f.line ? ":" + f.line : "")) : null,
            h("span", null, trText(stateLabel)),
            h("span", { className: "dps-spacer" }),
            (!f.state || f.state === "open") ? h(RButton, {
              text: "忽略", cls: "dps-btn-sm",
              onClick: () => decide(rv, "ignore", { findingId: f.id })
            }) : null
          ),
          h("div", null,
            h("div", { className: "dps-f-title" }, f.title),
            f.detail ? h("div", { className: "dps-f-detail" }, f.detail) : null,
            f.suggestion ? h("div", { className: "dps-f-sug" }, trText("建议：") + f.suggestion) : null
          )
        );
      }
      function ReviewDetailCard({ rv, reviews }) {
        const task = B().tasks.find((t) => t.id === rv.taskId);
        const cs = rv.changeSet || {};
        const findings = rv.findings || [];
        const copyCmd = () => {
          const text = `/pm review ${rv.code}`;
          if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast("已复制：" + text)).catch(() => toast(text));
          else toast(text);
        };
        const desc = `对象 ${rv.taskCode ? `${rv.taskCode}「${rv.taskTitle || ""}」` : "当前工作区未提交代码（不关联任务）"} · 发起 ${fmtTime(rv.startedAt)}${rv.finishedAt ? " · 完成 " + fmtTime(rv.finishedAt) : ""} · 发起方 ${rv.createdBy === "agent" ? "agent" : "人"}`;
        const out = [];
        out.push(h("div", { key: "head", className: "dps-card-head" },
          h("h3", null, `${rv.code} · ${L.reviewType[rv.type] || rv.type}`),
          h("small", null, trText(desc)),
          h("div", { className: "dps-actions-cell" }, h(ReviewPickerButton, { current: rv, reviews }))
        ));
        const meta = [];
        meta.push(h("span", { key: "status", className: "dps-badge " + (rv.stale ? "stale" : rv.status) },
          trText(rv.stale ? "已过期" : (L.review[rv.status] || rv.status))));
        if (rv.conformance) {
          meta.push(h("span", { key: "conformance-label" }, trText("符合度")));
          meta.push(h("span", {
            key: "conformance",
            className: "dps-badge " + (rv.conformance === "yes" ? "st-done" : rv.conformance === "no" ? "rejected" : "draft")
          }, trText(L.conformance[rv.conformance] || rv.conformance)));
        }
        if (["requested", "running"].includes(rv.status) && !rv.stale) {
          meta.push(h("span", { key: "waiting", className: "dps-muted" }, trText("等待 agent 分析")));
        }
        out.push(h("div", { key: "meta", className: "dps-meta-line" }, meta));
        const csHead = [h("b", { key: "label" }, trText("变更集快照"))];
        if (cs.available) {
          csHead.push(h("span", { key: "head-hash", className: "dps-code" }, "HEAD " + cs.head));
          csHead.push(h("span", { key: "diff-hash", className: "dps-code" }, "diff " + cs.diffHash));
          csHead.push(h("span", { key: "stat" }, cs.stat || ""));
        } else {
          csHead.push(h("span", { key: "unavailable", className: "dps-muted" }, cs.error || trText("不可用")));
        }
        const csChildren = [h("div", { key: "head", className: "dps-handoff-head" }, csHead)];
        if (cs.available && (cs.files || []).length) {
          csChildren.push(h("div", { key: "files", className: "dps-files" }, cs.files.map((f, i) => h("span", {
            key: i, className: "dps-file"
          }, `${f.status} ${f.path} `, h("b", null, "+" + f.add), h("i", null, " −" + f.del)))));
        }
        out.push(h("div", { key: "changeset", className: "dps-box" }, csChildren));
        if (["requested", "running"].includes(rv.status) && !rv.stale) {
          const existingSessionIds = reviewLinkedSessionIds(rv);
          const acts = [];
          if (existingSessionIds.length) {
            acts.push(h(RButton, {
              key: "open", text: "打开会话", cls: "ai", icon: "sparkles",
              onClick: () => {
                if (!openHostSession(existingSessionIds[0], {}, () => toast("无法自动打开审核会话，请在左侧工作区列表点击该会话", true))) {
                  toast("无法自动打开审核会话，请在左侧工作区列表点击该会话", true);
                }
              }
            }));
          } else {
            acts.push(h(RButton, {
              key: "start", text: "发起审核", cls: "ai", icon: "sparkles",
              onClick: () => startSession({
                kind: rv.type === "sessions" ? "review-sessions" : "review", reviewCode: rv.code,
                taskCode: rv.taskCode || "", sessionIds: rv.sessionIds || [],
                toast: `正在新建审核会话（${rv.code}）…`
              })
            }));
          }
          acts.push(h("button", {
            key: "more", type: "button", className: "dps-icon-btn dps-row-more", title: "更多操作", "aria-label": "更多操作",
            onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, [{ label: "复制指令", icon: "copy", onClick: copyCmd }]); }
          }, iconElement("more")));
          out.push(h("div", { key: "processing-actions", className: "dps-dialog-actions", style: { justifyContent: "flex-start", marginTop: "10px" } }, acts));
          return h("div", { className: "dps-card" }, out);
        }
        if (rv.summary) {
          out.push(h("div", { key: "summary", className: "dps-callout " + (rv.status === "passed" ? "ok" : "warn"), style: { marginTop: "10px" } },
            h("b", null, trText(rv.status === "passed" ? "审核通过" : "审核不通过")),
            h("div", null, rv.summary)
          ));
        }
        out.push(h("div", { key: "dims-title", className: "dps-sub" }, trText("五维审核结果")));
        DIMS.forEach(([dim, label], dimIndex) => {
          const fs = findings.filter((f) => dimOf(f.category) === dim);
          const bodyChildren = [h("div", { key: "title", className: "dps-f-title" }, trText(label))];
          fs.forEach((f, index) => bodyChildren.push(h(FindingRow, { key: index, rv, finding: f })));
          if (!fs.length) bodyChildren.push(h("div", { key: "none", className: "dps-f-detail" }, trText("未发现问题")));
          out.push(h("div", { key: "dim-" + dimIndex, className: "dps-finding" + (fs.length ? " has" : "") },
            h("span", { className: "dps-finding-count" }, fs.length ? String(fs.length) : "✓"),
            h("div", null, bodyChildren)
          ));
        });
        if ((rv.expectations || []).length) {
          out.push(h("div", { key: "exp-title", className: "dps-sub" }, trText("会话要求逐条核对")));
          out.push(h("div", { key: "exp-table", className: "dps-table-wrap" },
            h("table", { className: "dps-table dps-table-static" },
              h("thead", null, h("tr", null,
                h("th", null, trText("要求")), h("th", null, trText("来源")),
                h("th", null, trText("状态")), h("th", null, trText("证据 / 说明")))),
              h("tbody", null, rv.expectations.map((e, i) => {
                const src = e.source || {};
                const s = B().sessions.find((x) => x.sessionId === src.sessionId);
                return h("tr", { key: i },
                  h("td", null, e.text),
                  h("td", null, s ? `${s.title} · ${src.role === "assistant" ? "助手" : "用户"}` : (src.sessionId || "-")),
                  h("td", null, h("span", {
                    className: "dps-badge " + (e.status === "met" ? "st-done" : e.status === "unmet" ? "rejected" : "draft")
                  }, trText(L.exp[e.status] || e.status))),
                  h("td", null, e.evidence || "-")
                );
              }))
            )
          ));
        }
        if ((rv.specSuggestions || []).length) {
          out.push(h("div", { key: "spec-title", className: "dps-sub" }, trText("规范建议")));
          rv.specSuggestions.forEach((sg, i) => {
            out.push(h("div", { key: "sg-" + i, className: "dps-box" },
              h("div", { className: "dps-handoff-head" },
                h("b", null, sg.title),
                h("span", { className: "dps-badge" }, trText(L.specCat[sg.category] || sg.category)),
                h("span", { className: "dps-spacer" }),
                sg.applied
                  ? h("span", { className: "dps-badge st-done" }, trText("已采纳"))
                  : h(RButton, { text: "采纳", cls: "dps-btn-sm accept", icon: "check", onClick: () => decide(rv, "apply_spec", { suggestionIndex: i }) })
              ),
              h("div", { className: "dps-handoff-body" }, sg.content)
            ));
          });
        }
        if ((rv.decisions || []).length) {
          out.push(h("div", { key: "dec-title", className: "dps-sub" }, trText("裁决记录")));
          rv.decisions.forEach((x, i) => out.push(h("div", { key: "dec-" + i, className: "dps-handoff-head" },
            h("b", null, x.by),
            h("span", null, fmtTime(x.at)),
            h("span", null, ({ accept: "验收通过", reject: "打回", ignore: "忽略意见", apply_spec: "采纳规范建议", close: "关闭" }[x.action] || x.action) + (x.note ? "：" + x.note : ""))
          )));
        }
        const actionChildren = [];
        if (!task && ["passed", "failed", "changes_requested"].includes(rv.status)) {
          actionChildren.push(h(RButton, { key: "rereview", text: "重审", cls: "primary", icon: "review", onClick: () => confirmWorkspaceReview() }));
        }
        if (rv.status === "passed" && task && task.status === "review") {
          actionChildren.push(h(RButton, { key: "accept", text: "通过", cls: "accept", icon: "check", onClick: () => decide(rv, "accept") }));
        }
        if (rv.status === "passed" && task) {
          actionChildren.push(h(RButton, {
            key: "reject", text: "打回", cls: "danger",
            onClick: () => formModal({
              title: `打回 ${task.code}`,
              submitLabel: "打回",
              submitCls: "danger-solid",
              fields: [{ key: "note", label: "打回意见", type: "textarea" }],
              onSubmit: (v) => rpc("review.decide", { id: rv.id, action: "reject", note: v.note }).then((res) => {
                toast("已打回");
                state.selectedReviewId = rv.id;
                return reloadBundle().then(renderAll).then(() => afterTaskMutation(res));
              })
            })
          }));
        }
        const more = [{ label: "复制指令", icon: "copy", onClick: copyCmd }];
        if (rv.status !== "closed") more.push({ label: "关闭", icon: "check", onClick: () => decide(rv, "close") });
        actionChildren.push(h("button", {
          key: "more", type: "button", className: "dps-icon-btn dps-row-more", title: "更多操作", "aria-label": "更多操作",
          onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, more); }
        }, iconElement("more")));
        out.push(h("div", { key: "actions", className: "dps-dialog-actions", style: { marginTop: "14px" } }, actionChildren));
        return h("div", { className: "dps-card" }, out);
      }
      function decide(rv, action, extra) {
        rpc("review.decide", Object.assign({ id: rv.id, action }, extra || {}))
          .then((res) => {
            (res.hints || []).forEach((h) => toast(h));
            state.selectedReviewId = rv.id;
            return reloadBundle().then(renderAll).then(() => afterTaskMutation(res));
          })
          .catch((e) => toast(e.message, true));
      }

      // ---- Tab：会话（项目 ↔ DSH 会话记录） ----
      function SessionsPage({ sessions }) {
        const [selected, setSelected] = React.useState(() => state.selectedSessions.slice());
        const selectAllRef = React.useRef(null);
        const applySelected = (next) => { state.selectedSessions = next; setSelected(next.slice()); };
        const toggle = (sessionId) => {
          applySelected(selected.includes(sessionId) ? selected.filter((x) => x !== sessionId) : [...selected, sessionId]);
        };
        React.useEffect(() => {
          if (selectAllRef.current) selectAllRef.current.indeterminate = selected.length > 0 && selected.length < sessions.length;
        }, [selected, sessions.length]);
        const newSession = () => startSession({ kind: "custom", toast: "正在新建会话…" });
        if (!sessions.length) {
          return h("div", { className: "dps-empty" },
            h("strong", null, trText("还没有会话记录")),
            h("div", null, ""),
            h("div", { className: "dps-empty-cta" },
              h("button", { type: "button", className: "dps-btn ai", onClick: newSession },
                iconElement("sparkles"), h("span", null, trText("新建")))));
        }
        const n = selected.length;
        const reviewSelected = () => {
          if (!state.selectedSessions.length) return;
          pickTaskForReview(`选择要审核的任务（对照所选 ${state.selectedSessions.length} 个会话）`, (t) => startReview(t, "sessions", state.selectedSessions.slice()));
        };
        const deleteSelected = () => {
          const chosen = sessions.filter((s) => state.selectedSessions.includes(s.sessionId));
          if (!chosen.length) return;
          confirmModal("删除所选会话记录",
            `删除所选的 ${chosen.length} 条会话纪要？不影响 DSH 会话、任务与审核记录。`,
            () => rpc("session.unlinkMany", { projectId: B().project.id, ids: chosen.map((s) => s.id) }).then((res) => {
              const removed = new Set(chosen.map((s) => s.sessionId));
              state.selectedSessions = state.selectedSessions.filter((id) => !removed.has(id));
              closeDrawer();
              return reloadBundle().then(renderAll).then(() => toast(`已删除 ${res.removed} 条`));
            }), true, "删除");
        };
        const openSession = (s) => {
          if (!openHostSession(s.sessionId, {}, () => toast("无法自动打开，请在左侧工作区列表点击该会话", true))) {
            toast("无法自动打开，请在左侧工作区列表点击该会话", true);
          }
        };
        const copySessionId = (s) => { navigator.clipboard?.writeText(String(s.sessionId)).then(() => toast("会话 ID 已复制")).catch(() => {}); };
        const openReviewByCode = (code) => {
          const rv = (B().reviews || []).find((x) => x.code === code);
          if (rv) { state.selectedReviewId = rv.id; goTab("reviews"); }
        };
        const out = [];
        out.push(h("div", { key: "bar", className: "dps-sess-bar" },
          h("label", { className: "dps-check" },
            h("input", {
              ref: selectAllRef, type: "checkbox", "aria-label": "全选会话",
              checked: sessions.length > 0 && n === sessions.length,
              onChange: (event) => applySelected(event.target.checked ? sessions.map((s) => s.sessionId) : [])
            }),
            h("span", null, trText("全选"))
          ),
          h("span", { className: "dps-muted" }, trText(n ? `已选 ${n} / ${sessions.length}` : `共 ${sessions.length} 条`)),
          h("span", { className: "dps-spacer" }),
          n ? h("div", { className: "dps-actions-cell" },
            h("button", { type: "button", className: "dps-btn dps-btn-sm", onClick: reviewSelected },
              iconElement("review"), h("span", null, trText(`审核 (${n})`))),
            h("button", { type: "button", className: "dps-btn dps-btn-sm danger", onClick: deleteSelected },
              iconElement("trash"), h("span", null, trText("删除"))),
            h("button", { type: "button", className: "dps-btn dps-btn-sm", onClick: () => applySelected([]) },
              h("span", null, trText("取消选择")))
          ) : null
        ));
        sessions.forEach((s) => {
          const menu = [
            { label: "打开会话", icon: "external", onClick: () => openSession(s) },
            {
              label: "删除", icon: "trash", danger: true, onClick: () => {
                confirmModal("删除会话记录", `删除「${s.title}」的会话纪要？不影响 DSH 会话、任务与审核记录。`, () => {
                  rpc("session.unlink", { id: s.id }).then(() => {
                    state.selectedSessions = state.selectedSessions.filter((x) => x !== s.sessionId);
                    closeDrawer();
                    return reloadBundle().then(renderAll);
                  }).then(() => toast("已删除"));
                }, true, "删除");
              }
            }
          ];
          const cardChildren = [];
          cardChildren.push(h("div", { key: "head", className: "dps-sess-head" },
            h("input", {
              type: "checkbox", checked: selected.includes(s.sessionId),
              "aria-label": `勾选会话「${s.title}」`,
              onChange: () => toggle(s.sessionId)
            }),
            h("button", { type: "button", className: "dps-sess-title", title: trText("打开会话"), onClick: () => openSession(s) },
              h("span", null, s.title), iconElement("external")),
            h("span", { className: "dps-muted" }, fmtTime(s.linkedAt)),
            s.deviceName ? h("span", { className: "dps-muted" }, trText("设备 ") + s.deviceName) : null,
            h("span", { className: "dps-code dps-sess-id", title: "复制会话 ID：" + s.sessionId, onClick: () => copySessionId(s) },
              iconElement("copy"),
              h("span", null, String(s.sessionId).slice(0, 18) + (String(s.sessionId).length > 18 ? "…" : ""))),
            h("span", { className: "dps-spacer" }),
            h("button", {
              type: "button", className: "dps-icon-btn dps-row-more",
              title: `更多操作（${s.title}）`, "aria-label": `更多操作（${s.title}）`,
              onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, menu); }
            }, iconElement("more"))
          ));
          if (s.summary) {
            cardChildren.push(h("div", { key: "summary", className: "dps-doc-view", dangerouslySetInnerHTML: { __html: mdToHtml(s.summary) } }));
          }
          if (s.decisions || s.outputs) {
            const detailChildren = [h("summary", { key: "summary-label" }, trText("关键决策与产出"))];
            if (s.decisions) {
              detailChildren.push(h("div", { key: "decisions-label", className: "dps-sub" }, trText("关键决策")));
              detailChildren.push(h("div", { key: "decisions", className: "dps-doc-view", dangerouslySetInnerHTML: { __html: mdToHtml(s.decisions) } }));
            }
            if (s.outputs) {
              detailChildren.push(h("div", { key: "outputs-label", className: "dps-sub" }, trText("产出 / 下一步")));
              detailChildren.push(h("div", { key: "outputs", className: "dps-doc-view", dangerouslySetInnerHTML: { __html: mdToHtml(s.outputs) } }));
            }
            cardChildren.push(h("details", { key: "details", className: "dps-details" }, detailChildren));
          }
          if (Array.isArray(s.expectations) && s.expectations.length) {
            cardChildren.push(h("div", { key: "expectations", className: "dps-meta-line", style: { marginTop: "8px" } },
              h("span", null, trText("要求清单")),
              s.expectations.map((x, index) => h("span", { key: index, className: "dps-tag" }, x))));
          }
          if (Array.isArray(s.reviewRefs) && s.reviewRefs.length) {
            cardChildren.push(h("div", { key: "reviewRefs", className: "dps-meta-line" },
              h("span", null, trText("关联审核")),
              s.reviewRefs.map((code, index) => h("span", {
                key: index, className: "dps-badge confirmed", style: { cursor: "pointer" },
                onClick: () => openReviewByCode(code)
              }, code))));
          }
          if (Array.isArray(s.refs) && s.refs.length) {
            cardChildren.push(h("div", { key: "refs", className: "dps-meta-line" },
              h("span", null, trText("引用")),
              s.refs.map((code, index) => h("span", {
                key: index, className: "dps-xref", "data-code": code,
                onClick: () => openXrefCode(code)
              }, code))));
          }
          out.push(h("div", { key: s.sessionId, className: "dps-card dps-sess" }, cardChildren));
        });
        return h(React.Fragment, null, out);
      }
      function renderSessions(container, headSlot) {
        const sessions = B().sessions || [];
        // 选择只对当前项目现有的会话有效（项目切换 / 关联被移除后自动收敛）
        const validIds = new Set(sessions.map((s) => s.sessionId));
        state.selectedSessions = state.selectedSessions.filter((id) => validIds.has(id));
        const newSession = () => startSession({ kind: "custom", toast: "正在新建会话…" });
        headSlot.append(pageHead(tr("page.sessions"), null, [
          btn("新建", "ai", newSession, "sparkles"),
          sessions.length ? rowMenuBtn([{
            label: "清空会话记录", icon: "trash", danger: true, onClick: () => {
              confirmModal("清空会话记录", `删除本项目全部 ${sessions.length} 条会话纪要？不影响 DSH 会话、任务与审核记录。`, () => {
                return rpc("session.unlinkMany", { projectId: B().project.id, all: true }).then((res) => {
                  state.selectedSessions = [];
                  closeDrawer();
                  return reloadBundle().then(renderAll).then(() => toast(`已删除 ${res.removed} 条`));
                });
              }, true, "删除");
            }
          }], "更多操作") : null
        ]));
        mountPageReact(container, h(SessionsPage, { sessions }));
      }

      // ---- Tab：动态 ----
      function ActivityList({ items }) {
        if (!items.length) {
          return h("div", { className: "dps-activity" }, h("div", { className: "dps-muted" }, "暂无动态"));
        }
        return h("div", { className: "dps-activity" }, items.map((a, index) => h("div", { className: "dps-act", key: index },
          h("time", null, fmtTime(a.at)), h("span", null, a.summary))));
      }
      function renderActivity(container, headSlot) {
        headSlot.append(pageHead(tr("page.activity")));
        mountPageReact(container, h("div", { className: "dps-card" }, h(ActivityList, { items: B().activity || [] })));
      }

      // ---- Tab：本地部署（Jenkins + OrbStack 一键启停、流水线状态、选分支运行） ----
      const JD_DEFAULT_URL = "http://127.0.0.1:8091";
      const JD_STATUS_LABEL = { success: "成功", failure: "失败", unstable: "不稳定", aborted: "已中止", not_built: "未构建", running: "运行中", queued: "排队中", never: "未运行", unknown: "状态未知" };
      const JD_STATUS_TONE = { success: "ok", failure: "danger", unstable: "warn", aborted: "danger", running: "info", queued: "warn", not_built: "muted", never: "muted", unknown: "muted" };
      const JD_STATUS_ICON = { success: "circleCheck", failure: "circleX", unstable: "circleAlert", aborted: "ban", not_built: "circleMinus", running: "loader", queued: "clock", never: "circleMinus", unknown: "help" };
      // 状态筛选分类：异常聚合失败 / 不稳定 / 中止；进行中聚合运行中 / 排队中；未运行聚合从未运行 / 未构建 / 未知
      const JD_FILTERS = [{ id: "all", label: "全部" }, { id: "success", label: "成功" }, { id: "running", label: "进行中" }, { id: "failure", label: "异常" }, { id: "never", label: "未运行" }];
      const JD_SORTS = [{ value: "recent", label: "最近运行" }, { value: "status", label: "状态优先" }, { value: "name", label: "名称 A–Z" }];
      const jd = {
        status: null,
        statusError: "",
        actionError: "",
        busy: false,
        pipelines: [],
        pipelinesLoaded: false,
        pipelinesError: "",
        fetchedAt: 0,
        query: "",
        filter: "all",
        sort: "recent",
        seq: 0,
        timer: null,
        inFlight: false
      };
      function jdErrMsg(error) { return error instanceof Error ? error.message : String(error); }
      function jdActive() {
        return state.deployView === true && Boolean(root && root.isConnected);
      }
      // 本地部署是项目工作台内的页内视图：入口是品牌行 / 项目列表页头的按钮，不占导航页签，返回后恢复原页签或原模式
      function openDeployView() {
        closePopMenu();
        closePanel();
        if (state.mode === "yunxiao") {
          state.deployReturnMode = "yunxiao";
          state.mode = "project";
          lsSet(LS_MODE, null);
          yxWorkbench?.stop();
          yxCloseAll();
        } else if (!state.deployView) {
          state.deployReturnMode = null;
        }
        state.deployView = true;
        state.scrollReset = true;
        renderAll();
      }
      function closeDeployView() {
        if (!state.deployView) return;
        state.deployView = false;
        jdStop();
        state.scrollReset = true;
        const back = state.deployReturnMode;
        state.deployReturnMode = null;
        if (back === "yunxiao") {
          state.mode = "yunxiao";
          lsSet(LS_MODE, "yunxiao");
          renderAll();
          ensureYunxiao().start();
        } else {
          renderAll();
        }
      }
      function jdStop() {
        jd.seq += 1;
        if (jd.timer) { clearTimeout(jd.timer); jd.timer = null; }
      }
      function jdNextDelay() {
        const s = jd.status;
        if (!s) return 15000;
        if (s.phase === "opening" || s.phase === "closing" || jd.busy) return 1000;
        if (s.jenkins && (s.jenkins.state === "starting" || s.jenkins.state === "stopping")) return 1000;
        if (s.orbstack && (s.orbstack.state === "starting" || s.orbstack.state === "stopping")) return 1000;
        if (jd.pipelines.some((p) => p.status === "running" || p.status === "queued")) return 2000;
        if (jd.statusError || jd.pipelinesError) return 5000;
        return 15000;
      }
      function jdSchedule(delay) {
        if (!jdActive() || jd.inFlight || jd.timer) return;
        const seq = jd.seq;
        jd.timer = setTimeout(() => jdRun(seq), delay);
      }
      function jdRestart() {
        jdStop();
        if (!jd.inFlight) jdSchedule(0);
      }
      async function jdLoadPipelines() {
        try {
          const data = await jrpc("pipelines");
          jd.pipelines = Array.isArray(data.items) ? data.items : [];
          jd.pipelinesLoaded = true;
          jd.pipelinesError = "";
          jd.fetchedAt = data.fetchedAt || Date.now();
        } catch (error) {
          jd.pipelinesError = jdErrMsg(error);
        }
      }
      async function jdPull() {
        let s;
        try {
          s = await jrpc("status");
          jd.statusError = "";
        } catch (error) {
          jd.statusError = jdErrMsg(error);
          return;
        }
        const prev = jd.status;
        jd.status = s;
        if (s.ready && s.config && s.config.hasToken) {
          // 刚从非就绪变为就绪时清掉旧列表，避免把上一次运行的状态当成当前
          if (!prev || !prev.ready) { jd.pipelines = []; jd.pipelinesLoaded = false; jd.pipelinesError = ""; }
          await jdLoadPipelines();
        } else {
          jd.pipelines = [];
          jd.pipelinesLoaded = false;
          jd.pipelinesError = "";
          jd.fetchedAt = 0;
        }
      }
      async function jdRun(seq) {
        jd.timer = null;
        if (seq !== jd.seq || !jdActive()) return;
        jd.inFlight = true;
        try { await jdPull(); } catch (error) { jd.statusError = jdErrMsg(error); }
        jd.inFlight = false;
        if (seq !== jd.seq || !jdActive()) {
          if (jdActive()) jdSchedule(0);
          return;
        }
        // 正在搜索框输入时不整页重绘（输入法组合与光标不被打断）；数据已在 jd 内更新，失焦后的下一轮会自动刷新界面
        const typing = document.activeElement && document.activeElement.matches && document.activeElement.matches("[data-jd-search]");
        if (typing) {
          jd.timer = setTimeout(() => jdRun(seq), 1200);
          return;
        }
        // 先预约下一次轮询再重绘：renderDeploy 末尾的 jdSchedule(0) 看到已有定时器就不会重复调度
        jd.timer = setTimeout(() => jdRun(seq), jdNextDelay());
        renderAll();
      }
      function jdSvcLabel(state) {
        return { running: "运行中", starting: "启动中…", stopped: "已停止", stopping: "停止中…" }[state] || state || "-";
      }
      function jdDur(ms) {
        const total = Math.max(0, Math.round(Number(ms || 0) / 1000));
        if (total < 60) return total + "s";
        const m = Math.floor(total / 60);
        const s = total % 60;
        if (m < 60) return m + "m " + String(s).padStart(2, "0") + "s";
        return Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m";
      }
      function jdClock(ms) {
        const d = new Date(ms);
        const p = (n) => String(n).padStart(2, "0");
        return p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
      }
      function jdFullTime(ms) {
        try { return new Date(ms).toLocaleString("zh-CN", { hour12: false }); } catch { return fmtTime(new Date(ms).toISOString()); }
      }
      function jdStatusCategory(status) {
        if (status === "success") return "success";
        if (status === "failure" || status === "unstable" || status === "aborted") return "failure";
        if (status === "running" || status === "queued") return "running";
        return "never";
      }
      function jdFilterCount(id) {
        return id === "all" ? jd.pipelines.length : jd.pipelines.filter((p) => jdStatusCategory(p.status) === id).length;
      }
      // 列表可见项：状态筛选 + 名称关键词（显示名 / 任务名）+ 排序（默认最近运行优先）
      function jdVisiblePipelines() {
        const q = jd.query.trim().toLowerCase();
        const list = jd.pipelines.filter((p) => {
          if (jd.filter !== "all" && jdStatusCategory(p.status) !== jd.filter) return false;
          if (!q) return true;
          return String(p.displayName || "").toLowerCase().includes(q) || String(p.name || "").toLowerCase().includes(q);
        });
        const byRecent = (a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)
          || String(a.displayName || a.name || "").localeCompare(String(b.displayName || b.name || ""), "zh-Hans-CN", { numeric: true, sensitivity: "base" });
        if (jd.sort === "name") {
          list.sort((a, b) => String(a.displayName || a.name || "").localeCompare(String(b.displayName || b.name || ""), "zh-Hans-CN", { numeric: true, sensitivity: "base" }));
        } else if (jd.sort === "status") {
          const rank = { failure: 0, unstable: 1, aborted: 2, running: 3, queued: 4, unknown: 5, never: 6, not_built: 7, success: 8 };
          list.sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || byRecent(a, b));
        } else {
          list.sort(byRecent);
        }
        return list;
      }
      function jdJobUrl(s, p) {
        const base = String((s && s.jenkins && s.jenkins.url) || JD_DEFAULT_URL).replace(/\/+$/, "");
        return base + "/job/" + encodeURIComponent(p.name) + "/";
      }
      function jdShortUrl(value) {
        return String(value || "").replace(/^https?:\/\//i, "").replace(/\/+$/, "") || String(JD_DEFAULT_URL).replace(/^https?:\/\//i, "");
      }
      function jdOpenAll() {
        if (jd.busy) return;
        const s = jd.status;
        const url = (s && s.jenkins && s.jenkins.url) || JD_DEFAULT_URL;
        // 点击即同步弹出 Jenkins 页面（用户手势内，避免被拦截）；Jenkins 可能还在启动，刷新页面即可
        try { window.open(url, "_blank", "noopener"); } catch { /* 弹窗被拦时页面内仍有打开按钮 */ }
        jd.busy = true;
        jd.actionError = "";
        renderAll();
        jrpc("open").then((res) => {
          if (res && res.accepted === false && res.busy) jd.actionError = "已有启停操作正在进行中，请稍候";
        }).catch((error) => {
          jd.actionError = jdErrMsg(error);
        }).finally(() => {
          jd.busy = false;
          jdRestart();
        });
      }
      function jdCloseAll() {
        if (jd.busy) return;
        confirmModal("停止本机环境", "将同时停止 Jenkins 与 OrbStack。OrbStack 停止后本机所有容器都会停止，正在运行的部署流水线也会被中断。确定停止？", () => {
          jd.actionError = "";
          return jrpc("close").then((res) => {
            if (res && res.accepted === false && res.busy) jd.actionError = "已有启停操作正在进行中，请稍候";
          }).catch((error) => {
            jd.actionError = jdErrMsg(error);
            throw error;
          }).finally(() => {
            closeDrawer();
            jdRestart();
          });
        }, true, "停止");
      }
      function JdSettingsBody({ cfg }) {
        const [url, setUrl] = React.useState(() => cfg.url || JD_DEFAULT_URL);
        const [username, setUsername] = React.useState(() => cfg.username || "");
        const [token, setToken] = React.useState("");
        const [busy, setBusy] = React.useState(false);
        const [error, setError] = React.useState("");
        const save = () => {
          if (busy) return;
          setError("");
          const payload = { url: url.trim(), username: username.trim() };
          if (token.trim()) payload.apiToken = token.trim();
          setBusy(true);
          jrpc("config.save", payload).then((saved) => {
            if (jd.status) jd.status.config = saved;
            closeDrawer();
            toast("已保存并连接成功");
            jdRestart();
          }).catch((err) => setError(jdErrMsg(err))).finally(() => setBusy(false));
        };
        return h(React.Fragment, null,
          h("h3", null, "Jenkins 连接设置"),
          h("div", { className: "jd-dialog-desc" }, "填写 Jenkins 地址与访问凭据；凭据只保存在本机，不会回显。"),
          h("div", { className: "dps-form" },
            h("div", { className: "dps-field" },
              h("label", null, "Jenkins 地址"),
              h("input", { className: "dps-input", type: "text", placeholder: "http://127.0.0.1:8091", autoComplete: "off", value: url, onChange: (e) => setUrl(e.target.value) })
            ),
            h("div", { className: "dps-field" },
              h("label", null, "用户名"),
              h("input", { className: "dps-input", type: "text", placeholder: "Jenkins 用户名", autoComplete: "username", value: username, onChange: (e) => setUsername(e.target.value) })
            ),
            h("div", { className: "dps-field" },
              h("label", null, "API Token"),
              h("input", { className: "dps-input", type: "password", placeholder: cfg.hasToken ? "已保存，留空保持不变" : "Jenkins API Token", autoComplete: "new-password", value: token, onChange: (e) => setToken(e.target.value) })
            ),
            cfg.hasToken ? h("div", { className: "jd-field-note" }, "API Token 已保存；需要更换时再填写。") : null
          ),
          h("div", { className: "jd-dialog-error" }, error),
          h("div", { className: "dps-dialog-actions dps-dialog-foot" },
            h("button", { type: "button", className: "dps-btn", onClick: closeDrawer }, h("span", null, "取消")),
            h("button", { type: "button", className: "dps-btn primary" + (busy ? " dps-loading" : ""), disabled: busy, onClick: save },
              iconElement("check"), h("span", null, "测试连接并保存"))
          )
        );
      }
      function openJdSettings() {
        const cfg = (jd.status && jd.status.config) || {};
        openDrawer((body) => mountDrawerReact(body, h(JdSettingsBody, { cfg })));
      }
      function jdNameChipElement(name, iconName) {
        return h("span", { className: "jd-name-chip" }, iconElement(iconName || "layers"), h("span", null, name));
      }
      function jdStatusBadgeElement(status) {
        const tone = JD_STATUS_TONE[status] || "muted";
        return h("span", { className: "dps-badge jd-run-badge tone-" + tone }, trText(JD_STATUS_LABEL[status] || status || "状态未知"));
      }
      function JdRunLoadingBody({ name }) {
        return h(React.Fragment, null,
          h("h3", null, "运行流水线"),
          h("div", { className: "jd-dialog-sub" }, jdNameChipElement(name)),
          h("div", { className: "jd-dialog-loading", role: "status" },
            iconElement("loader"), h("span", null, "正在读取分支信息…"))
        );
      }
      function JdRunErrorBody({ name, error, onRetry }) {
        return h(React.Fragment, null,
          h("h3", null, "运行流水线"),
          h("div", { className: "jd-dialog-sub" }, jdNameChipElement(name)),
          h("div", { className: "jd-dialog-error" },
            iconElement("circleAlert"), h("span", null, "读取流水线信息失败：" + jdErrMsg(error))),
          h("div", { className: "dps-dialog-actions dps-dialog-foot" },
            h("button", { type: "button", className: "dps-btn", onClick: closeDrawer }, h("span", null, "关闭")),
            h("button", { type: "button", className: "dps-btn primary", onClick: onRetry }, iconElement("refresh"), h("span", null, "重试"))
          )
        );
      }
      function JdRunDialogBody({ info }) {
        const name = info.displayName || info.name;
        const hasBranches = Array.isArray(info.branches) && info.branches.length > 0;
        const defBranch = info.branchParam ? (info.branchParam.defaultValue || "master") : "";
        let initialBranch = defBranch;
        if (hasBranches && !info.branches.includes(initialBranch)) initialBranch = info.branches[0];
        const [branch, setBranch] = React.useState(initialBranch);
        const [error, setError] = React.useState("");
        const [busy, setBusy] = React.useState(false);
        const go = () => {
          if (info.building || busy) return;
          setError("");
          const payload = { name: info.name };
          if (info.branchParam) {
            const value = branch.trim();
            if (!value) { setError("请选择或填写分支"); return; }
            payload.branch = value;
          }
          setBusy(true);
          jrpc("run", payload).then((res) => {
            closeDrawer();
            toast("已触发运行" + (res && res.queueId ? "（队列 #" + res.queueId + "）" : ""));
            jdRestart();
          }).catch((err) => { setError(jdErrMsg(err)); setBusy(false); });
        };
        const branchControl = info.branchParam
          ? (hasBranches
            ? h("select", {
              className: "dps-select", value: branch, "aria-label": "部署分支",
              onChange: (e) => setBranch(e.target.value)
            }, info.branches.map((b, i) => h("option", { key: i, value: b }, b)))
            : h("input", {
              className: "dps-input", type: "text", placeholder: "例如 master", "aria-label": "部署分支",
              value: branch, onChange: (e) => setBranch(e.target.value)
            }))
          : null;
        return h(React.Fragment, null,
          h("h3", null, "运行流水线"),
          h("div", { className: "jd-dialog-sub" },
            jdNameChipElement(name),
            info.number && info.status && info.status !== "never"
              ? h(React.Fragment, null,
                h("span", { className: "jd-recent-note" }, "最近 #" + info.number),
                jdStatusBadgeElement(info.status))
              : null
          ),
          info.branchParam
            ? h(React.Fragment, null,
              h("div", { className: "dps-form jd-run-form" },
                h("div", { className: "dps-field" }, h("label", null, "部署分支"), branchControl)),
              hasBranches ? null : h("div", { className: "jd-callout" },
                iconElement("circleAlert"),
                h("span", null, "未自动读取到远程分支，请手动填写分支名（默认 " + defBranch + "）。")),
              h("div", { className: "jd-callout" },
                iconElement("route"),
                h("span", null, "将部署所选分支到该流水线目标。"))
            )
            : h(React.Fragment, null,
              h("div", { className: "dps-form jd-run-form" }),
              h("div", { className: "jd-callout" },
                iconElement("circleAlert"),
                h("span", null, "此流水线未配置分支参数，将按任务默认配置运行。"))
            ),
          info.building
            ? h("div", { className: "jd-callout warn" },
              iconElement("clock"),
              h("span", null, "最近一次运行仍在进行中，完成前不能再次运行。"))
            : null,
          h("div", { className: "jd-dialog-error" }, error),
          h("div", { className: "dps-dialog-actions dps-dialog-foot" },
            h("button", { type: "button", className: "dps-btn", onClick: closeDrawer }, h("span", null, "取消")),
            h("button", {
              type: "button", className: "dps-btn primary" + (busy ? " dps-loading" : ""),
              disabled: Boolean(info.building) || busy, onClick: go
            }, iconElement("play"), h("span", null, "开始运行"))
          )
        );
      }
      function openJdRun(name) {
        openDrawer((body) => mountDrawerReact(body, h(JdRunLoadingBody, { name })));
        jrpc("pipeline", { name }).then((info) => {
          if (drawer.classList.contains("dps-hidden")) return;
          renderJdRunDialog(info);
        }).catch((error) => {
          if (drawer.classList.contains("dps-hidden")) return;
          openDrawer((body) => mountDrawerReact(body, h(JdRunErrorBody, { name, error, onRetry: () => openJdRun(name) })));
        });
      }
      function renderJdRunDialog(info) {
        openDrawer((body) => mountDrawerReact(body, h(JdRunDialogBody, { info })));
      }
      // 本地部署页：jd 仍负责轮询/取数（数据在闭包里），React 负责全部渲染；
      // 筛选/搜索/排序只触发组件内重绘，不再整页 renderAll（输入焦点与 IME 不受影响）。
      function JdButton({ text, cls, onClick, icon, title, ariaLabel, disabled }) {
        return h("button", {
          type: "button",
          className: "dps-btn" + (cls ? " " + cls : ""),
          onClick: onClick || undefined,
          title: title || undefined,
          "aria-label": ariaLabel || undefined,
          disabled: Boolean(disabled)
        },
          icon ? iconElement(icon) : null,
          text ? h("span", null, trText(text)) : null
        );
      }
      function DeployEmptyState({ iconName, title, text, actions }) {
        const list = (actions || []).filter(Boolean);
        return h("div", { className: "dps-empty jd-empty-state" },
          h("span", { className: "jd-empty-ico", "aria-hidden": "true" }, iconElement(iconName)),
          h("strong", null, trText(title)),
          h("div", null, trText(text)),
          list.length ? h("div", { className: "dps-empty-cta" }, list) : null
        );
      }
      function DeploySkeleton() {
        const rows = [];
        for (let i = 0; i < 6; i += 1) {
          rows.push(h("div", { key: i, className: "jd-skeleton-row", "aria-hidden": "true" },
            h("span", { className: "jd-sk-circle" }),
            h("span", { className: "jd-sk-bar w-name" }),
            h("span", { className: "jd-sk-bar w-meta" }),
            h("span", { className: "jd-sk-bar w-action" })
          ));
        }
        return h("div", { className: "jd-skeleton", role: "status", "aria-label": trText("正在读取流水线") }, ...rows);
      }
      function DeploySvcTile({ name, state, sub, iconName, subMono, title, action }) {
        const busy = state === "starting" || state === "stopping";
        const tone = state === "running" ? "on" : busy ? "busy" : "";
        return h("div", { className: "jd-svc" },
          h("span", { className: "jd-svc-ico", "aria-hidden": "true" }, iconElement(iconName)),
          h("div", { className: "jd-svc-main" },
            h("div", { className: "jd-svc-title" },
              h("span", { className: "jd-svc-name" }, name),
              h("span", { className: "jd-svc-state " + tone },
                h("span", { className: "jd-dot " + tone, "aria-hidden": "true" }),
                h("span", null, trText(jdSvcLabel(state))))
            ),
            h("div", { className: "jd-svc-sub" + (subMono ? " jd-mono" : ""), title }, trText(sub))
          ),
          action || null
        );
      }
      function DeployEnvCard({ s }) {
        const trans = Boolean(s && (s.phase === "opening" || s.phase === "closing"));
        const jState = s && s.jenkins ? s.jenkins.state : "stopped";
        const oState = s && s.orbstack ? s.orbstack.state : "stopped";
        const jUp = jState === "running";
        const oUp = oState === "running";
        let pillTone = "";
        let pillText = "检测中…";
        if (s) {
          if (trans) { pillTone = "warn"; pillText = s.phase === "opening" ? "启动中…" : "停止中…"; }
          else if (jUp && oUp) { pillTone = "ok"; pillText = "运行中 · 2/2"; }
          else if (jUp || oUp) { pillTone = "warn"; pillText = "部分运行 · 1/2"; }
          else { pillText = "已停止 · 0/2"; }
        } else if (jd.statusError) { pillTone = "danger"; pillText = "无法读取状态"; }

        let actions = null;
        if (s) {
          let inner;
          if (trans || jd.busy) {
            const busyText = trans ? (s.phase === "opening" ? "启动中…" : "停止中…") : "处理中…";
            inner = h(JdButton, { text: busyText, cls: "primary jd-inflight", icon: "loader", disabled: true });
          } else if (jUp && oUp) {
            inner = h(JdButton, { text: "停止环境", cls: "jd-stop-btn", icon: "power", onClick: jdCloseAll });
          } else {
            inner = h(React.Fragment, null,
              h(JdButton, { text: jUp || oUp ? "启动剩余服务" : "启动环境", cls: "primary", icon: "power", onClick: jdOpenAll }),
              jUp || oUp ? h(JdButton, { text: "全部停止", cls: "jd-stop-btn", icon: "power", onClick: jdCloseAll }) : null
            );
          }
          actions = h("div", { className: "jd-env-actions" }, inner);
        }

        let body;
        if (!s) {
          body = jd.statusError
            ? h("div", { className: "jd-inline-error jd-inline-block" }, jd.statusError)
            : h("div", { className: "jd-hint" }, trText("正在检测本机服务…"));
        } else {
          const parts = [];
          if (trans) {
            parts.push(h("div", {
              key: "progress", className: "jd-progress", role: "progressbar",
              "aria-label": s.phase === "opening" ? "正在启动本地部署" : "正在停止本地部署"
            }));
          }
          parts.push(h("div", { key: "grid", className: "jd-svc-grid" },
            h(DeploySvcTile, {
              name: "Jenkins", state: jState, sub: jdShortUrl(s.jenkins.url || JD_DEFAULT_URL), iconName: "server", subMono: true,
              title: s.jenkins.url || JD_DEFAULT_URL,
              action: jUp ? h(JdButton, {
                text: "打开 Jenkins", icon: "external",
                onClick: () => { try { window.open(s.jenkins.url || JD_DEFAULT_URL, "_blank", "noopener"); } catch { /* 弹窗被拦时忽略 */ } }
              }) : null
            }),
            h(DeploySvcTile, {
              name: "OrbStack", state: oState, sub: "Docker 容器环境", iconName: "package", subMono: false, title: "Docker 容器环境"
            })
          ));
          const errText = jd.actionError || jd.statusError || (!trans && s.lastResult && !s.lastResult.ok ? s.lastResult.message : "");
          if (errText) parts.push(h("div", { key: "err", className: "jd-inline-error jd-inline-block" }, errText));
          if (!s.supported) parts.push(h("div", { key: "unsupported", className: "jd-inline-error jd-inline-block" }, trText("本机服务控制仅支持 macOS")));
          body = parts;
        }

        return h("section", { className: "jd-env-card", "aria-label": "本机环境" },
          h("div", { className: "jd-env-head" },
            h("div", { className: "jd-env-title" },
              h("h2", { className: "jd-h2" }, trText("本机环境")),
              h("span", { className: "jd-pill" + (pillTone ? " " + pillTone : "") },
                h("span", { className: "jd-pill-dot" }), h("span", null, trText(pillText)))
            ),
            actions
          ),
          body
        );
      }
      function DeployToolbar({ refresh }) {
        const searchRef = React.useRef(null);
        return h("div", { className: "jd-toolbar" },
          h("div", { className: "jd-tabs", role: "group", "aria-label": "按状态筛选流水线" },
            JD_FILTERS.map((f) => {
              const count = jdFilterCount(f.id);
              const active = jd.filter === f.id;
              return h("button", {
                key: f.id, type: "button", className: "jd-tab", "aria-pressed": active ? "true" : "false", "data-jd-filter": f.id,
                onClick: () => { jd.filter = f.id; refresh(); }
              },
                h("span", null, trText(f.label)),
                h("span", { className: "jd-tab-count" + (count === 0 ? " zero" : "") }, String(count))
              );
            })
          ),
          h("div", { className: "jd-tools" },
            h("div", { className: "jd-search" },
              iconElement("search"),
              h("input", {
                ref: searchRef, type: "text", className: "dps-input jd-search-input", "data-jd-search": "", placeholder: trText("搜索流水线"),
                "aria-label": trText("搜索流水线"), autoComplete: "off", spellCheck: false, value: jd.query,
                onChange: (event) => { jd.query = event.target.value; refresh(); }
              }),
              h("button", {
                type: "button", className: "jd-search-clear" + (jd.query ? "" : " dps-hidden"), title: trText("清除搜索"), "aria-label": trText("清除搜索"),
                onClick: () => { jd.query = ""; refresh(); if (searchRef.current) searchRef.current.focus(); }
              }, iconElement("x"))
            ),
            h("div", { className: "jd-sort-wrap" },
              h("span", { className: "jd-tool-label" }, trText("排序")),
              h("select", {
                className: "dps-select jd-sort", "aria-label": "流水线排序", value: jd.sort,
                onChange: (event) => { jd.sort = event.target.value; refresh(); }
              }, JD_SORTS.map((o) => h("option", { key: o.value, value: o.value }, trText(o.label))))
            )
          )
        );
      }
      function DeployRunRow({ p, s }) {
        const status = p.status || "unknown";
        const name = p.displayName || p.name || "未命名流水线";
        const metaChildren = [];
        const sep = () => { if (metaChildren.length) metaChildren.push(h("span", { key: "sep" + metaChildren.length, className: "jd-meta-sep" }, "·")); };
        let activity = "";
        let runningActivity = false;
        if (status === "queued") metaChildren.push(h("span", { key: "note", className: "jd-run-meta-note" }, trText("等待空闲执行器")));
        else if (status === "never") metaChildren.push(h("span", { key: "note", className: "jd-run-meta-note" }, trText("尚未运行过")));
        else if (status === "not_built") metaChildren.push(h("span", { key: "note", className: "jd-run-meta-note" }, trText("最近构建未执行")));
        else {
          if (p.branch) {
            metaChildren.push(h("span", { key: "branch", className: "jd-branch", title: trText("分支 " + p.branch) },
              iconElement("branch"), h("span", null, p.branch)));
          }
          if (p.number) {
            sep();
            metaChildren.push(h("span", { key: "num", className: "jd-run-num", title: status === "running" ? "当前构建号" : "最近一次构建" }, "#" + p.number));
          }
          if (p.timestamp) {
            sep();
            metaChildren.push(h("span", {
              key: "stamp", title: (status === "running" ? "开始于 " : "构建时间 ") + jdFullTime(p.timestamp)
            }, fmtTime(new Date(p.timestamp).toISOString())));
          }
          if (status === "running") {
            activity = trText(p.timestamp ? "已运行 " + jdDur(Date.now() - p.timestamp) : "正在运行");
            runningActivity = true;
          } else if (p.duration) {
            activity = trText("耗时 " + jdDur(p.duration));
          }
          if (!metaChildren.length) metaChildren.push(h("span", { key: "note", className: "jd-run-meta-note" }, trText("暂无构建信息")));
        }
        const activeRun = status === "running" || status === "queued" || p.building === true;
        const runLabel = activeRun ? (status === "queued" ? "排队中" : "运行中") : "运行";
        const runIconName = activeRun ? (status === "queued" ? "clock" : "loader") : "play";
        const busySpin = activeRun && status !== "queued";
        const runBtn = h(JdButton, {
          text: runLabel, cls: "primary jd-run-btn" + (busySpin ? " is-busy" : ""), icon: runIconName,
          disabled: activeRun,
          title: activeRun ? (status === "queued" ? "已在队列中" : "正在运行中") : "选择分支并运行",
          ariaLabel: activeRun ? name + " " + runLabel : "运行流水线 " + name,
          onClick: activeRun ? null : () => openJdRun(p.name)
        });
        return h("article", { className: "jd-run", role: "listitem", "data-status": status },
          h("div", { className: "jd-run-top" },
            h("span", { className: "jd-run-ico tone-" + (JD_STATUS_TONE[status] || "muted"), "aria-hidden": "true" }, iconElement(JD_STATUS_ICON[status] || "help")),
            h("div", { className: "jd-run-name-wrap" },
              h("span", { className: "jd-run-name", title: p.name && p.name !== name ? name + "（" + p.name + "）" : name }, name)),
            jdStatusBadgeElement(status)
          ),
          h("div", { className: "jd-run-meta" }, metaChildren),
          h("div", { className: "jd-run-bottom" },
            h("span", { className: "jd-run-activity" + (runningActivity ? " is-running" : "") }, activity),
            h("div", { className: "jd-run-actions" },
              runBtn,
              h("button", {
                type: "button", className: "jd-open-btn", title: "在 Jenkins 中打开", "aria-label": "在 Jenkins 中打开 " + name,
                onClick: () => { try { window.open(jdJobUrl(s, p), "_blank", "noopener"); } catch { /* 弹窗被拦时忽略 */ } }
              }, iconElement("external"))
            )
          )
        );
      }
      function DeployResults({ s, refresh }) {
        const list = jdVisiblePipelines();
        const parts = [];
        if (jd.pipelinesError) parts.push(h("div", { key: "err", className: "jd-inline-error jd-result-error" }, jd.pipelinesError));
        if (!list.length) {
          if (!jd.pipelines.length) {
            parts.push(h(DeployEmptyState, { key: "empty", iconName: "layers", title: "暂无流水线", text: "当前 Jenkins 中没有可部署的任务。", actions: [] }));
          } else {
            const activeFilter = JD_FILTERS.find((f) => f.id === jd.filter);
            const hasQuery = Boolean(jd.query.trim());
            const hasFilter = jd.filter !== "all";
            let title = "没有匹配的流水线";
            let text = "试试更换关键词或清除筛选条件。";
            if (hasFilter && !hasQuery) {
              title = "没有" + (activeFilter ? activeFilter.label : "") + "的流水线";
              text = "当前没有处于该状态的流水线，可以切换到其他状态查看。";
            } else if (hasQuery && !hasFilter) {
              title = "未找到匹配的流水线";
              text = "没有名称包含“" + jd.query.trim() + "”的流水线。";
            }
            parts.push(h(DeployEmptyState, {
              key: "empty", iconName: "search", title, text,
              actions: [h(JdButton, {
                key: "clear", text: "清除筛选", cls: "dps-btn-sm", icon: "x",
                onClick: () => { jd.query = ""; jd.filter = "all"; refresh(); }
              })]
            }));
          }
          return h(React.Fragment, null, parts);
        }
        if (jd.query.trim() || jd.filter !== "all") {
          parts.push(h("div", { key: "summary", className: "jd-result-summary" }, trText("显示 " + list.length + " / " + jd.pipelines.length + " 条流水线")));
        }
        parts.push(h("div", { key: "runs", className: "jd-runs", role: "list", "aria-label": "部署流水线卡片" },
          list.map((p) => h(DeployRunRow, { key: p.name, p, s }))));
        return h(React.Fragment, null, parts);
      }
      function DeployRunsCard({ s }) {
        const [, setTick] = React.useState(0);
        const refresh = () => setTick((n) => n + 1);
        const cfg = s.config;
        let body;
        if (!cfg || !cfg.hasToken) {
          body = h(DeployEmptyState, {
            iconName: "plug", title: "尚未配置 Jenkins 连接", text: "填写 Jenkins 地址与访问凭据后即可查看部署流水线。",
            actions: [h(JdButton, { key: "cfg", text: "配置连接", cls: "primary dps-btn-sm", icon: "plug", onClick: openJdSettings })]
          });
        } else if (jd.pipelinesError && !jd.pipelines.length) {
          body = h(DeployEmptyState, {
            iconName: "circleAlert", title: "流水线读取失败", text: jd.pipelinesError,
            actions: [
              h(JdButton, { key: "retry", text: "重试", cls: "primary dps-btn-sm", icon: "refresh", onClick: () => jdRestart() }),
              h(JdButton, { key: "cfg", text: "设置", cls: "dps-btn-sm", icon: "plug", onClick: openJdSettings })
            ]
          });
        } else if (!jd.pipelinesLoaded) {
          body = h(DeploySkeleton);
        } else if (!jd.pipelines.length) {
          body = h(DeployEmptyState, { iconName: "layers", title: "暂无流水线", text: "当前 Jenkins 中没有可部署的任务。", actions: [] });
        } else {
          body = h(React.Fragment, null,
            h(DeployToolbar, { refresh }),
            h("div", { className: "jd-results", id: "jd-results" }, h(DeployResults, { s, refresh }))
          );
        }
        return h("section", { className: "jd-runs-card", "aria-label": "部署流水线" },
          h("div", { className: "jd-runs-head" },
            h("div", { className: "jd-runs-title" },
              h("h2", { className: "jd-h2" }, trText("部署流水线")),
              cfg && cfg.hasToken ? h("span", { className: "jd-count" }, jd.pipelinesLoaded ? String(jd.pipelines.length) : "…") : null),
            jd.pipelinesLoaded && jd.fetchedAt
              ? h("span", { className: "jd-updated", title: "状态更新于 " + jdFullTime(jd.fetchedAt) }, trText("更新于 " + jdClock(jd.fetchedAt)))
              : null
          ),
          body
        );
      }
      function DeployPage() {
        const s = jd.status;
        return h("div", { className: "jd-page" },
          h(DeployEnvCard, { s }),
          s && s.ready ? h(DeployRunsCard, { s }) : null
        );
      }
      function renderDeploy(container, headSlot) {
        const refreshBtn = btn("刷新", "dps-btn-sm", (event) => {
          const b = event.currentTarget;
          b.classList.add("jd-refreshing");
          b.disabled = true;
          jdRestart();
        }, "refresh");
        refreshBtn.title = "重新读取服务与流水线状态";
        refreshBtn.setAttribute("aria-label", "刷新本地部署状态");
        headSlot.append(pageHead(tr("page.deploy"), tr("page.deployDescription"), [
          btn(state.bundle ? "返回项目" : "返回项目列表", "dps-btn-sm", closeDeployView, "back"),
          refreshBtn,
          btn("设置", "dps-btn-sm", openJdSettings, "plug")
        ]));
        mountPageReact(container, h(DeployPage));
        // 首次进入 / 轮询结束后重新调度；已有定时器时为空操作
        jdSchedule(0);
      }

      // ---- 渲染 ----
      const disposers = [];
      function renderAll() {
        closePopMenu();
        for (const root of pageReactRoots) { try { root.unmount(); } catch { /* 已卸载 */ } }
        pageReactRoots.clear();
        // 离开本地部署视图（返回 / 切模式 / 开项目 / 卸载）时停止其轮询；回到本视图时由 renderDeploy 重新调度
        if (!state.deployView) jdStop();
        if (!headEl || !mainEl) return;
        // 记住内容区与详情面板的滚动位置：同类重绘后还原（切页签 / 选中项时 scrollReset 已置位，回到顶部）
        const prevMain = mainEl.querySelector(".dps-main");
        const prevBody = drawer ? drawer.querySelector(".dps-dialog-body") : null;
        const keep = {
          main: state.scrollReset ? 0 : (prevMain ? prevMain.scrollTop : 0),
          panel: prevBody ? prevBody.scrollTop : 0
        };
        state.scrollReset = false;
        headEl.textContent = "";
        mainEl.textContent = "";
        const showDeploy = state.deployView === true;
        const yx = state.mode === "yunxiao" && !showDeploy;
        shellEl.classList.toggle("no-side", !yx && !state.bundle);
        const section = el("div", "dps-section");
        const headSlot = el("div", "dps-page-slot");
        const main = el("main", "dps-main");
        const body = el("div");
        main.append(body);
        section.append(headSlot, main);
        if (showDeploy) {
          // 本地部署页内视图：有项目时沿用原侧栏与布局（不新增页签），无项目时直接铺满内容区
          if (state.bundle) headEl.append(buildSide());
          renderDeploy(body, headSlot);
        } else if (yx) {
          // 云效模式：侧栏是云效页签 + 账号 / 项目切换器，内容区由云效工作台绘制
          const workbench = ensureYunxiao();
          headEl.append(buildYxSide());
          workbench.render(body, headSlot);
        } else if (state.bundle) {
          headEl.append(buildSide());
          renderProjectDetail(body, headSlot);
        } else {
          renderProjectList(body, headSlot);
        }
        mainEl.append(section);
        main.scrollTop = keep.main;
        // 右侧详情面板开着：按最新数据重绘，行内操作（完成 / 标记待审核…）后面板同步更新
        if (!yx && state.panelTaskId) {
          if (B() && B().tasks.some((t) => t.id === state.panelTaskId)) openTaskDrawerV5(state.panelTaskId, { scrollTop: keep.panel });
          else closeDrawer();
        }
      }

      function build() {
        root = el("div", "dps-root");
        root.id = ROOT_ID;
        overlayLayerEl = el("div", "dps-global-layer");
        shellEl = el("div", "dps-shell");
        headEl = el("div", "dps-side-slot");
        mainEl = el("div", "dps-body");
        drawerHostEl = el("div", "dps-drawer-host");
        drawerHostEl.style.display = "contents";
        if (React && ReactDomClient && typeof ReactDomClient.createRoot === "function") {
          // toast 交给独立的 React root 渲染；容器 display:contents 保持 .dps-shell 的网格布局不变。
          toastHostEl = el("div", "dps-toast-host");
          toastHostEl.style.display = "contents";
          toastWrap = null;
          shellEl.append(headEl, mainEl, drawerHostEl, toastHostEl);
          root.append(shellEl, overlayLayerEl);
          toastRoot = ReactDomClient.createRoot(toastHostEl);
          toastRoot.render(h(ToastHost));
        } else {
          toastWrap = el("div", "dps-toast-wrap");
          toastWrap.setAttribute("role", "status");
          toastWrap.setAttribute("aria-live", "polite");
          shellEl.append(headEl, mainEl, drawerHostEl, toastWrap);
          root.append(shellEl, overlayLayerEl);
        }
        if (React && ReactDomClient && typeof ReactDomClient.createRoot === "function") {
          // 云效全局浮层（灯箱 / 右键菜单 / 应用内通知）：React root 挂在 .dps-global-layer 内。
          yxOverlayHostEl = el("div", "yx-overlay-host");
          yxOverlayHostEl.style.display = "contents";
          overlayLayerEl.append(yxOverlayHostEl);
          yxOverlayRoot = ReactDomClient.createRoot(yxOverlayHostEl);
          yxOverlayRoot.render(h(YxOverlayHost));
        }
        if (React && ReactDomClient && typeof ReactDomClient.createRoot === "function") {
          // 全局弹出菜单：React root 挂在 root 内（与旧命令式 popMenuEl 同层）。
          popMenuHostEl = el("div", "dps-popmenu-host");
          popMenuHostEl.style.display = "contents";
          root.append(popMenuHostEl);
          popMenuRoot = ReactDomClient.createRoot(popMenuHostEl);
          popMenuRoot.render(h(PopMenuHost));
        }
        if (React && ReactDomClient && typeof ReactDomClient.createRoot === "function") {
          // 抽屉外壳交给 React root 渲染（内容仍由各调用方的 buildContent 填充 body）。
          drawerRoot = ReactDomClient.createRoot(drawerHostEl);
          drawerRoot.render(h(DrawerHost));
        }
        const onDocClick = () => closePopMenu();
        const onDocKey = (e) => {
          if (e.key === "Escape") {
            if (popMenuState.open) { closePopMenu(); return; }
            if (drawer && !drawer.classList.contains("dps-hidden")) { e.preventDefault(); closeDrawer(); }
            return;
          }
          if (e.key !== "Tab" || !drawer || drawer.classList.contains("dps-hidden")) return;
          const dialog = drawer.querySelector(".dps-dialog");
          if (!dialog) return;
          const items = [...dialog.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])')]
            .filter((node) => node.getClientRects().length > 0);
          if (!items.length) { e.preventDefault(); dialog.focus(); return; }
          const first = items[0];
          const last = items[items.length - 1];
          const active = document.activeElement;
          if (e.shiftKey && (active === first || active === dialog || !dialog.contains(active))) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && active === last) {
            e.preventDefault();
            first.focus();
          }
        };
        const onMainScroll = () => closePopMenu();
        document.addEventListener("click", onDocClick);
        document.addEventListener("keydown", onDocKey);
        mainEl.addEventListener("scroll", onMainScroll, { capture: true, passive: true });
        disposers.push(() => {
          document.removeEventListener("click", onDocClick);
          document.removeEventListener("keydown", onDocKey);
          mainEl.removeEventListener("scroll", onMainScroll, { capture: true });
        });
      }

      function mount(container) {
        if (!container) throw new Error("dsh-project-sync: mount requires a container");
        build();
        mountedWorkspaces.add(api);
        // 云效通知轮询两种模式下都在跑（没有账号开启通知时不会真正发请求）
        ensureYunxiao();
        container.append(root);
        renderAll();
        refreshAll().then(() => {
          // 上次停在云效模式：直接进入云效工作台，不恢复上次项目
          if (state.mode === "yunxiao") { renderAll(); yxWorkbench.start(); return; }
          const last = Number(lsGet(LS_PROJECT));
          if (last && !state.bundle && state.projects.some((p) => p.id === last)) {
            run(openProject(last, { restore: true }), mainEl).then(renderAll).catch(() => { goToList(); });
          }
        });
      }
      function dispose() {
        mountedWorkspaces.delete(api);
        if (toastRoot) { try { toastRoot.unmount(); } catch { /* 已卸载 */ } toastRoot = null; }
        if (yxOverlayRoot) { try { yxOverlayRoot.unmount(); } catch { /* 已卸载 */ } yxOverlayRoot = null; }
        yxOverlayHostEl = null;
        if (yxOverlayState.preview || yxOverlayState.menu || yxOverlayState.notice) {
          setYxOverlay({ preview: null, menu: null, notice: null });
        }
        toastHostEl = null;
        toastWrap = null;
        toastItems.length = 0;
        toastListeners.clear();
        jdStop();
        closePopMenu();
        disposers.splice(0).forEach((fn) => fn());
        if (yxWorkbench) { yxWorkbench.stop(); yxWorkbench = null; }
        if (yxUnsub) { yxUnsub(); yxUnsub = null; }
        if (yxNotifier) { yxNotifier.dispose(); yxNotifier = null; }
        if (yxHost.stack.length) { try { yxCloseAll(); } catch (error) { /* 已卸载 */ } }
        yxHost.root = null;
        yxHost.stack.length = 0;
        if (root) root.remove();
        root = null;
        overlayLayerEl = null;
        if (popMenuRoot) { try { popMenuRoot.unmount(); } catch { /* 已卸载 */ } popMenuRoot = null; }
        popMenuHostEl = null;
        if (popMenuState.open) setPopMenu({ open: false, anchor: null, items: [] });
        if (drawerRoot) { try { drawerRoot.unmount(); } catch { /* 已卸载 */ } drawerRoot = null; }
        drawerHostEl = null;
        drawer = null;
        if (drawerModel.open) setDrawerModel({ open: false, seq: ++drawerSeq, build: null, restore: null });
        drawerReturnFocus = null;
        // 工作台卸载时也要释放页面级 React root（renderAll 开始时才会清，这里兜底）。
        for (const pageRoot of pageReactRoots) { try { pageRoot.unmount(); } catch { /* 已卸载 */ } }
        pageReactRoots.clear();
      }

      const api = { mount, dispose, rerender: renderAll };
      return api;
    }

    // 云效客户端 → 项目工作台 client.js 云效段：手写部分 1/3（常量、宿主桥、DOM 工具、弹窗 / 提示适配）
    // 由 gen-client.mjs 以模板字符串嵌入；本文件里仍使用原插件的通用名（node / button / toast / rpc），嵌入后统一重命名。

    // ===================================================================================================================
    // 云效客户端 → 项目工作台 client.js 云效段：手写部分 1/3（常量、宿主桥、DOM 工具、弹窗 / 提示适配）
    // 由 gen-client.mjs 以模板字符串嵌入；本文件里仍使用原插件的通用名（node / button / toast / rpc），嵌入后统一重命名。

    // ===================================================================================================================
    // 云效客户端 → 项目工作台 client.js 云效段：手写部分 1/3（常量、宿主桥、DOM 工具、弹窗 / 提示适配）
    // 由 gen-client.mjs 以模板字符串嵌入；本文件里仍使用原插件的通用名（node / button / toast / rpc），嵌入后统一重命名。

    // ===================================================================================================================
    // 云效客户端 → 项目工作台 client.js 云效段：手写部分 1/3（常量、宿主桥、DOM 工具、弹窗 / 提示适配）
    // 由 gen-client.mjs 以模板字符串嵌入；本文件里仍使用原插件的通用名（node / button / toast / rpc），嵌入后统一重命名。

    // ===================================================================================================================
    // 云效客户端 → 项目工作台 client.js 云效段：手写部分 1/3（常量、宿主桥、DOM 工具、弹窗 / 提示适配）
    // 由 gen-client.mjs 以模板字符串嵌入；本文件里仍使用原插件的通用名（node / button / toast / rpc），嵌入后统一重命名。

    // ===================================================================================================================
    // 云效客户端 → 项目工作台 client.js 云效段：手写部分 1/3（常量、宿主桥、DOM 工具、弹窗 / 提示适配）
    // 由 gen-client.mjs 以模板字符串嵌入；本文件里仍使用原插件的通用名（node / button / toast / rpc），嵌入后统一重命名。

    // ===================================================================================================================
    // ---- 云效工作台（合入自独立插件 dsh-yunxiao；Host 侧见 yunxiao/index.js）----
    // 界面沿用项目工作台的 dps- 体系：按钮 / 输入 / 卡片 / 统计卡 / 徽标 / 弹窗 / 提示直接复用已有类（见 YX_CLASS_MAP），
    // 云效专属组件（缺陷卡、附件缩略图、流水线卡、规则表单、旧版画布…）保留 yx- 前缀，颜色全部映射到 --dps-* 主题变量。
    // ===================================================================================================================
    const YX_RPC_PATH = "/api/d-yunxiao/rpc";
    const YX_PAGE_SIZE = 5;                        // 初始每页条数占位：各列表页加载前按内容区可用宽高重算（见 computeGridPageSize）
    const YX_PREVIEW_LIMIT = 8;                    // 概览页每个聚合卡最多展示的条数
    const YX_DEFAULT_INTERVAL = 5;                 // 缺陷通知默认轮询间隔（分钟）
    const YX_NOTIFICATION_MINUTE_MS = Math.max(100, Number(window.__DYX_NOTIFICATION_MINUTE_MS__) || 60 * 1000); // 测试可加速
    const YX_TABS = [
      { key: "dashboard", label: "概览", icon: "overview" },
      { key: "defects", label: "缺陷", icon: "target" },
      { key: "pipelines", label: "流水线", icon: "rocket" },
      { key: "code", label: "代码", icon: "package" },
      { key: "tests", label: "测试", icon: "check" },
      { key: "packages", label: "制品", icon: "layers" },
      { key: "flows", label: "编排", icon: "route" },
      { key: "overview", label: "设置", icon: "plug" }
    ];

    // 宿主桥：项目工作台的 createWorkspace 填充；云效段只通过它与项目工作台交互（不直接引用其闭包变量）
    const yxHost = {
      root: null,                                  // .dps-root：云效弹窗遮罩挂在这里
      stack: [],                                   // 打开中的云效弹窗（支持叠放：流水线详情 → 运行详情 → 任务日志）
      pageHead: null,                              // (title, desc, actions) => header.dps-page
      showToast: null,                             // (message, isError)
      openSession: null,                           // (sessionId)：打开宿主会话
      syncSide: null,                              // ()：让侧栏按最新状态重绘（页签选中、未读角标、账号 / 项目名、引擎状态）
      viewportHeight: () => window.innerHeight || 900
    };

    // 类名映射：通用组件落到 dps-，其余 yx- 改为 yx-（避免与仍装着的旧插件样式互相污染）
    const YX_CLASS_MAP = {
      "yx-btn": "dps-btn", "yx-btn-sm": "dps-btn-sm", "yx-icon-btn": "dps-icon-btn", "yx-close": "dps-close",
      "yx-hidden": "dps-hidden", "yx-loading": "dps-loading",
      "yx-input": "dps-input", "yx-select": "dps-select", "yx-textarea": "dps-textarea yx-textarea", "yx-textarea-compact": "yx-textarea-compact",
      "yx-field": "dps-field", "yx-form": "dps-form",
      "yx-card": "dps-card", "yx-card-head": "dps-card-head",
      "yx-statstrip": "dps-stats yx-stats", "yx-stat": "dps-stat",
      "yx-badge": "dps-badge", "yx-chip": "yx-chip",
      "yx-empty": "dps-empty", "yx-note": "dps-callout", "yx-stale": "dps-callout warn",
      "yx-muted": "dps-muted", "yx-page": "dps-pager", "yx-nav": "dps-st-tabs"
    };
    function yxClass(className) {
      if (!className) return "";
      return String(className).split(/\s+/).filter(Boolean).map((token) => {
        if (YX_CLASS_MAP[token]) return YX_CLASS_MAP[token];
        return token.startsWith("dyx" + "-") ? "yx-" + token.slice(4) : token;
      }).join(" ");
    }
    function yxNode(tag, className, text) {
      const element = document.createElement(tag);
      const mapped = yxClass(className);
      if (mapped) element.className = mapped;
      if (text !== undefined && text !== null) element.textContent = trText(String(text));
      return element;
    }
    // yunxiao 的 yxButton(text, variant, handler)：variant 为 "" / "primary" / "danger" / "yx-btn-sm[ primary]"
    function yxButton(text, className, handler) {
      return btn(text, yxClass(className), handler);
    }
    // 云效页面的 React 通用件：与 yxNode/yxButton/statTile/empty 输出同构的 className 与文本（trText）。
    function YxButton({ text, cls, onClick, disabled, title, ariaLabel }) {
      return h("button", {
        type: "button",
        className: "dps-btn" + (cls ? " " + yxClass(cls) : ""),
        onClick,
        disabled: Boolean(disabled),
        title: title || undefined,
        "aria-label": ariaLabel || undefined
      }, h("span", null, trText(text)));
    }
    function YxStatTile({ label, value, hint, tone, active, onClick }) {
      const clickable = typeof onClick === "function";
      const Tag = clickable ? "button" : "div";
      const props = {
        className: "dps-stat" + (tone ? " tone-" + tone : "") + (clickable && active ? " active" : "")
      };
      if (clickable) { props.type = "button"; props.onClick = onClick; }
      return h(Tag, props,
        h("b", { className: "dps-stat-num" }, trText(String(value === undefined || value === null ? 0 : value))),
        h("span", { className: "dps-stat-label" }, trText(label || "")),
        h("span", { className: "dps-stat-sub" }, trText(hint || ""))
      );
    }
    function YxEmpty({ title, detail }) {
      return h("div", { className: "dps-empty" },
        h("strong", null, trText(title)),
        h("div", null, trText(detail || ""))
      );
    }
    // 与 project 工作台 pageHead() 输出同构（header.dps-page > .dps-page-copy + .dps-page-actions）；
    // 云效页面自己挂到传入的 headSlot 上，不再走 yxLiftPageHead 搬 DOM。
    function YxPageHead({ title, desc, actions }) {
      const list = (actions || []).filter(Boolean);
      return h("header", { className: "dps-page" },
        h("div", { className: "dps-page-copy" },
          h("h1", { className: "dps-page-title" }, trText(title)),
          desc ? h("p", { className: "dps-page-desc" }, trText(desc)) : null
        ),
        list.length ? h("div", { className: "dps-page-actions" }, list) : null
      );
    }
    // 与 pager(pageData, onPage) 输出同构：yx-page → dps-pager。
    function YxPager({ pageData, onPage }) {
      const pages = Math.max(1, Math.ceil((pageData.total || 0) / (pageData.pageSize || YX_PAGE_SIZE)));
      return h("div", { className: "dps-pager" },
        h(YxButton, { text: "上一页", disabled: pageData.page <= 1, onClick: function () { onPage(Math.max(1, pageData.page - 1)); } }),
        h("span", null, trText("第 " + pageData.page + " / " + pages + " 页 · 共 " + (pageData.total || 0) + " 条")),
        h(YxButton, { text: "下一页", disabled: pageData.page >= pages, onClick: function () { onPage(Math.min(pages, pageData.page + 1)); } })
      );
    }
    // 与 yxField(label, control) / fieldEl 输出同构：div.dps-field > label + children。
    function YxField({ label, children }) {
      return h("div", { className: "dps-field" },
        h("label", null, trText(label)),
        children
      );
    }
    function yxField(label, control) { return fieldEl(label, control); }
    function yxInput(type, placeholder, value) {
      if (type === "textarea") {
        // 项目工作台的 textarea 默认等宽字体（用于提示词 / 代码）；云效这里是备注 / 评论，恢复正文字体
        const area = textareaEl(placeholder, value);
        area.classList.add("yx-textarea");
        return area;
      }
      return inputEl(type || "text", placeholder, value);
    }
    function setBusy(element, busy) {
      if (!element) return;
      element.classList.toggle("dps-loading", Boolean(busy));
    }

    // —— 编排节点类型注册表（客户端画布与运行引擎共用） ————————————————
    // act-agent / act-item / ntf-* 调用真实能力（DSH 会话、工作项更新、系统通知、评论）；
    // act-pipe 调真实流水线运行；act-mr / act-scan / act-test / act-deploy 作为人工检查点
    // （云效对应的写接口能力因组织而异，先以“等待人工确认”推进，避免误操作）。
    var FLOW_NODE_TYPES = {
      "trg-item": { glyph: "⚡", color: "#a56207", group: "触发器", name: "工作项事件", checkpoint: false,
        fields: [{ k: "tp", l: "类型", o: ["缺陷", "需求", "任务"] }, { k: "ev", l: "事件", o: ["待确认 / 再次打开", "任意状态变更"] }],
        sub: function (n) { return (n.cfg.tp || "缺陷") + " · " + (n.cfg.ev || ""); } },
      "trg-pipe": { glyph: "⇄", color: "#a56207", group: "触发器", name: "流水线事件", checkpoint: false,
        fields: [{ k: "pipe", l: "流水线", o: [] }, { k: "ev", l: "事件", o: ["失败", "成功"] }],
        sub: function (n) { return (n.cfg.pipe || "") + " · " + (n.cfg.ev || ""); } },
      "trg-cron": { glyph: "⏱", color: "#a56207", group: "触发器", name: "定时触发", checkpoint: false,
        fields: [{ k: "d", l: "频率", o: ["每小时", "每天 02:00", "工作日 10:00"] }],
        sub: function (n) { return n.cfg.d || ""; } },
      "op-cond": { glyph: "⑂", color: "#68758c", group: "控制", name: "条件分支", checkpoint: false,
        fields: [{ k: "f", l: "条件字段", o: ["优先级", "根因定位"] }, { k: "op", l: "比较", o: ["≤", "="] }, { k: "v", l: "值", o: ["P1", "P2", "成功"] }],
        sub: function (n) { return (n.cfg.f || "") + " " + (n.cfg.op || "") + " " + (n.cfg.v || ""); } },
      "op-delay": { glyph: "⏳", color: "#68758c", group: "控制", name: "延时等待", checkpoint: false,
        fields: [{ k: "d", l: "时长", o: ["1 分钟", "5 分钟", "30 分钟"] }],
        sub: function (n) { return "等待 " + (n.cfg.d || ""); } },
      "act-agent": { glyph: "🤖", color: "#7048d8", group: "DSH 智能体", name: "DSH 智能处理", checkpoint: false,
        fields: [{ k: "task", l: "任务", o: ["缺陷修复", "日志诊断", "任务拆解"] }, { k: "mode", l: "方式", o: ["直接发送", "生成草稿"] }],
        sub: function (n) { return (n.cfg.task || "") + " · " + (n.cfg.mode || "直接发送"); } },
      "act-item": { glyph: "✔", color: "#3565e0", group: "云效动作", name: "更新工作项", checkpoint: false,
        fields: [{ k: "st", l: "目标状态名", o: [] }, { k: "cmt", l: "评论回写", o: ["开", "关"] }],
        sub: function (n) { return "状态 → " + (n.cfg.st || "") + (n.cfg.cmt === "开" ? " · 评论回写" : ""); } },
      "act-mr": { glyph: "⎇", color: "#3565e0", group: "云效动作", name: "创建合并请求", checkpoint: true,
        fields: [{ k: "note", l: "检查点说明", o: [] }],
        sub: function (n) { return n.cfg.note || "人工确认 MR 已创建"; } },
      "act-pipe": { glyph: "▶", color: "#3565e0", group: "云效动作", name: "运行流水线", checkpoint: false,
        fields: [{ k: "pipe", l: "流水线", o: [] }, { k: "br", l: "分支", o: ["自动", "develop", "master"] }],
        sub: function (n) { return (n.cfg.pipe || "默认流水线") + " · " + (n.cfg.br || "自动") + " 分支"; } },
      "act-scan": { glyph: "🛡", color: "#3565e0", group: "云效动作", name: "代码检测卡点", checkpoint: true,
        fields: [{ k: "gate", l: "卡点", o: ["0 个严重问题", "无阻塞"] }],
        sub: function (n) { return "卡点：" + (n.cfg.gate || "0 个严重问题"); } },
      "act-test": { glyph: "⚗", color: "#3565e0", group: "云效动作", name: "执行测试计划", checkpoint: true,
        fields: [{ k: "plan", l: "测试计划", o: [] }, { k: "gate", l: "通过率卡点", o: ["90%", "70%", "100%"] }],
        sub: function (n) { return (n.cfg.plan || "测试计划") + " · " + (n.cfg.gate || "90%"); } },
      "act-deploy": { glyph: "🚀", color: "#3565e0", group: "云效动作", name: "部署检查点", checkpoint: true,
        fields: [{ k: "env", l: "环境", o: ["日常", "预发", "生产"] }],
        sub: function (n) { return "环境：" + (n.cfg.env || "日常"); } },
      "ntf-msg": { glyph: "🔔", color: "#17754c", group: "通知", name: "系统通知", checkpoint: false,
        fields: [{ k: "tpl", l: "内容模板", o: ["验收提醒", "人工处理提醒", "任务提醒"] }],
        sub: function (n) { return n.cfg.tpl || "验收提醒"; } },
      "ntf-comment": { glyph: "💬", color: "#17754c", group: "通知", name: "评论回写", checkpoint: false,
        fields: [{ k: "tpl", l: "内容模板", o: ["处理摘要", "诊断结论"] }],
        sub: function (n) { return "回写：" + (n.cfg.tpl || "处理摘要"); } }
    };
    function flowNodeSub(node) {
      var type = FLOW_NODE_TYPES[node.tp];
      return type ? String(type.sub(node) || type.name) : "";
    }

    function clampFlowNode(value) {
      var source = value && typeof value === "object" ? value : {};
      var type = FLOW_NODE_TYPES[source.tp] ? source.tp : "";
      if (!type || !source.id) return null;
      var cfg = {};
      var rawCfg = source.cfg && typeof source.cfg === "object" && !Array.isArray(source.cfg) ? source.cfg : {};
      Object.keys(rawCfg).slice(0, 12).forEach(function (key) {
        if (key) cfg[String(key).slice(0, 60)] = String(rawCfg[key] === undefined || rawCfg[key] === null ? "" : rawCfg[key]).slice(0, 2000);
      });
      return {
        id: String(source.id).slice(0, 64),
        tp: type,
        name: String(source.name || FLOW_NODE_TYPES[type].name).slice(0, 200),
        x: Math.max(0, Math.min(20000, Math.round(Number(source.x) || 0))),
        y: Math.max(0, Math.min(20000, Math.round(Number(source.y) || 0))),
        cfg: cfg
      };
    }

    // 从服务端流程定义重建一份展示副本（含缺省字段），避免直接改到持久化对象。
    function hydrateFlow(serverFlow) {
      var source = serverFlow && typeof serverFlow === "object" ? serverFlow : {};
      var nodes = (Array.isArray(source.nodes) ? source.nodes : []).map(clampFlowNode).filter(Boolean);
      var ids = new Set(nodes.map(function (node) { return node.id; }));
      var edges = (Array.isArray(source.edges) ? source.edges : [])
        .map(function (edge) {
          var value = edge && typeof edge === "object" ? edge : {};
          var from = String(value.f || "").slice(0, 64);
          var to = String(value.t || "").slice(0, 64);
          return from && to && from !== to && ids.has(from) && ids.has(to)
            ? { f: from, t: to, label: String(value.label || "").slice(0, 12) }
            : null;
        })
        .filter(Boolean);
      return {
        id: String(source.id || "").slice(0, 64),
        name: String(source.name || "未命名编排").slice(0, 200),
        on: Boolean(source.on),
        autoRun: Boolean(source.autoRun),
        trg: String(source.trg || "").slice(0, 200),
        nodes: nodes,
        edges: edges,
        runs: (Array.isArray(source.runs) ? source.runs : []).slice(0, 30)
      };
    }

    function formatDate(value) {
      if (value === null || value === undefined || value === "") return "-";
      var date = typeof value === "number" || /^\d{13}$/.test(String(value)) ? new Date(Number(value)) : new Date(value);
      return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
    }

    function shortDateTime(value) {
      if (value === null || value === undefined || value === "") return "-";
      var date = typeof value === "number" || /^\d{13}$/.test(String(value)) ? new Date(Number(value)) : new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      var pad = function (part) { return (part < 10 ? "0" : "") + part; };
      return pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + " " + pad(date.getHours()) + ":" + pad(date.getMinutes());
    }

    function dateValue(value) {
      if (value === null || value === undefined || value === "") return 0;
      var date = typeof value === "number" || /^\d{13}$/.test(String(value)) ? new Date(Number(value)) : new Date(value);
      return Number.isNaN(date.getTime()) ? 0 : date.getTime();
    }

    // 状态归类：统计条、记录底色与内联状态下拉共用同一套口径。
    function defectStatusKind(statusName) {
      var normalized = String(statusName || "").trim();
      if (["待确认", "未确认"].indexOf(normalized) >= 0) return "pending";
      if (normalized === "处理中") return "processing";
      if (["再次打开", "重新打开", "REOPEN", "REOPENED"].indexOf(normalized.toUpperCase()) >= 0) return "reopened";
      return "";
    }

    function applyDefectStatusTone(select, statusName) {
      select.classList.remove("yx-status-pending", "yx-status-processing", "yx-status-reopened");
      var kind = defectStatusKind(statusName);
      if (kind) select.classList.add("yx-status-" + kind);
    }

    function applyDefectRecordTone(card, statusName) {
      card.classList.remove("yx-record-status-pending", "yx-record-status-processing", "yx-record-status-reopened");
      var kind = defectStatusKind(statusName);
      if (kind) card.classList.add("yx-record-status-" + kind);
    }

    // 仅“待确认”“再次打开”（含同义命名）的缺陷提供“草稿/处理”两个直达按钮。
    function defectHandleAllowed(statusName) {
      var normalized = String(statusName || "").trim();
      if (["待确认", "未确认"].indexOf(normalized) >= 0) return true;
      return ["再次打开", "重新打开", "REOPEN", "REOPENED"].indexOf(normalized.toUpperCase()) >= 0;
    }

    function selectedOptionText(select) {
      var option = select.options && select.options[select.selectedIndex];
      return option ? option.textContent : "";
    }

    function statusClass(status) {
      var normalized = String(status || "").toUpperCase();
      if (["SUCCESS", "DONE", "FINISHED", "已完成"].indexOf(normalized) >= 0) return "ok";
      if (["RUNNING", "QUEUED", "WAITING", "处理中"].indexOf(normalized) >= 0) return "run";
      if (["FAIL", "FAILED", "ERROR", "CANCELLED"].indexOf(normalized) >= 0) return "fail";
      return "";
    }


    // 统计卡：项目工作台的 dps-stat 结构（数字 + 标签 + 弱色说明）；带 onClick 时渲染为按钮并作为筛选入口
    function statTile(options) {
      options = options || {};
      const clickable = typeof options.onClick === "function";
      const tile = el(clickable ? "button" : "div",
        "dps-stat" + (options.tone ? " tone-" + options.tone : "") + (clickable && options.active ? " active" : ""));
      if (clickable) {
        tile.type = "button";
        tile.addEventListener("click", options.onClick);
      }
      tile.append(
        el("b", "dps-stat-num", String(options.value === undefined || options.value === null ? 0 : options.value)),
        el("span", "dps-stat-label", options.label || ""),
        el("span", "dps-stat-sub", options.hint || "")
      );
      return tile;
    }

    function defectChip(text, tone) {
      return yxNode("span", "yx-chip" + (tone ? " " + tone : ""), text);
    }

    function defectChipTone(value) {
      var normalized = String(value || "").trim().toUpperCase();
      if (["P0", "P1", "最高", "严重", "BLOCKER", "CRITICAL", "MAJOR"].indexOf(normalized) >= 0) return "hot";
      if (["P2", "中", "一般", "NORMAL", "MINOR"].indexOf(normalized) >= 0) return "warm";
      return "";
    }

    // 负责人徽章：按姓名哈希取色，同一个人在各处颜色一致；未分配显示灰色占位。
    function personBadge(name) {
      var wrap = yxNode("span", "yx-person");
      var text = String(name || "").trim();
      var avatar = yxNode("span", "yx-person-avatar", text ? text.slice(0, 1) : "无");
      if (text) {
        var hue = 0;
        for (var index = 0; index < text.length; index++) hue = (hue * 31 + text.charCodeAt(index)) % 360;
        avatar.style.background = "hsl(" + hue + " 52% 50%)";
      } else {
        avatar.style.background = "#98a4b5";
      }
      wrap.append(avatar, yxNode("span", "yx-person-name", text || "未分配"));
      wrap.title = "负责人 " + (text || "未分配");
      return wrap;
    }
    // React 侧与 defectChip()/personBadge() 同构的输出（缺陷卡片与后续 React 列表复用）。
    function DefectChip({ text, tone }) {
      return h("span", { className: "yx-chip" + (tone ? " " + tone : "") }, trText(text));
    }
    function PersonBadge({ name }) {
      const text = String(name || "").trim();
      let hue = 0;
      for (let index = 0; index < text.length; index += 1) hue = (hue * 31 + text.charCodeAt(index)) % 360;
      return h("span", { className: "yx-person", title: "负责人 " + (text || "未分配") },
        h("span", {
          className: "yx-person-avatar",
          style: { background: text ? "hsl(" + hue + " 52% 50%)" : "#98a4b5" }
        }, trText(text ? text.slice(0, 1) : "无")),
        h("span", { className: "yx-person-name" }, trText(text || "未分配"))
      );
    }


    // 云效自己的 RPC 路由（与项目工作台的 /api/d-project-sync/rpc 分开：这边 body 上限 40MB，剪贴板图片要带 base64）
    function yxRpc(method, args) {
      return fetch(YX_RPC_PATH, {
        method: "POST",
        cache: "no-store",
        headers: { "content-type": "application/json", "cache-control": "no-cache" },
        body: JSON.stringify({ method: method, args: args || {} })
      }).then((response) => response.text().then((text) => {
        let payload = {};
        try { payload = JSON.parse(text); } catch (error) { /* 非 JSON：按失败处理 */ }
        if (!response.ok || !payload.ok) throw new Error(payload.message || ("请求失败（HTTP " + response.status + "）"));
        return payload.data;
      }));
    }

    // 提示：走项目工作台的 toast（左下角，同一外观）
    function yxToast(message, error) {
      if (yxHost.showToast) yxHost.showToast(message, Boolean(error));
    }

    let yxDialogSeq = 0;
    const yxDialogClosers = new WeakMap();
    // 云效弹窗外壳：overlay / .dps-dialog / 标题 / 关闭按钮 / 焦点与 aria 由 React 组件渲染；
    // 调用方拿到的 body / foot 仍是同步创建的真实 DOM 节点（挂载后放进 React 树里的 display:contents 占位），
    // 因此 dialog.body.append(...)、dialog.body.textContent=""、dialog.foot.append(...) 等既有写法保持可用。
    function YxDialogShell({ title, wide, side, headingId, body, foot, onClose, onBox }) {
      const boxRef = React.useRef(null);
      const bodyHostRef = React.useRef(null);
      const footHostRef = React.useRef(null);
      React.useLayoutEffect(function () {
        if (onBox) onBox(boxRef.current);
        const bodyHost = bodyHostRef.current;
        if (bodyHost) { bodyHost.textContent = ""; if (body) bodyHost.append(body); }
        const footHost = footHostRef.current;
        if (footHost) { footHost.textContent = ""; if (foot) footHost.append(foot); }
      }, [body, foot]);
      React.useEffect(function () {
        if (boxRef.current) boxRef.current.focus({ preventScroll: true });
      }, []);
      return h("div", {
        ref: boxRef, className: "dps-dialog" + (wide ? " wide" : ""), tabIndex: -1, role: "dialog",
        "aria-labelledby": headingId, "aria-modal": side ? undefined : "true"
      },
        h("button", {
          type: "button", className: "dps-close dps-dialog-close", title: "关闭", "aria-label": "关闭", onClick: onClose
        }, "×"),
        h("div", { className: "dps-dialog-body" },
          h("h3", { id: headingId }, trText(String(title == null ? "" : title))),
          h("span", { ref: bodyHostRef, style: { display: "contents" } })
        ),
        h("span", { ref: footHostRef, style: { display: "contents" } })
      );
    }
    // 云效弹窗：独立于项目工作台的单抽屉、可叠放（流水线详情 → 运行详情 → 任务日志），外观复用 dps-dialog；
    // opts.side 为右侧详情面板（遮罩不拦截点击，列表仍可操作）
    function yxModal(title, wide, opts) {
      if (!yxHost.root) throw new Error("云效工作台尚未挂载");
      const side = Boolean(opts && opts.side);
      const overlay = el("div", "dps-drawer" + (side ? " side" : "") + " yx-overlay");
      // 标题与正文分开：调用方会用 body.textContent = "" 清空正文重填，标题不能跟着丢（× 按钮靠它的右内边距避让）
      const body = el("div", "yx-dialog-inner");
      // 底部操作栏：调用方往 foot 里 append 按钮；先建好但不挂到 body 下（调用方会清空 body）
      const foot = el("div", "dps-dialog-actions dps-dialog-foot yx-dialog-foot");
      const headingId = "yx-dialog-title-" + (++yxDialogSeq);
      let boxEl = null;
      let dialogRoot = null;
      let closed = false;
      const closeDialog = () => {
        if (closed) return;
        closed = true;
        document.removeEventListener("keydown", onKeyDown, true);
        overlay.remove();
        const index = yxHost.stack.indexOf(overlay);
        if (index >= 0) yxHost.stack.splice(index, 1);
        const rootToUnmount = dialogRoot;
        dialogRoot = null;
        if (rootToUnmount) Promise.resolve().then(() => { try { rootToUnmount.unmount(); } catch (error) { /* 已卸载 */ } });
      };
      const onKeyDown = (event) => {
        if (event.key !== "Escape" || yxHost.stack[yxHost.stack.length - 1] !== overlay) return;
        event.stopPropagation();
        closeDialog();
      };
      overlay.addEventListener("mousedown", (event) => { if (event.target === overlay) closeDialog(); });
      dialogRoot = ReactDomClient.createRoot(overlay);
      dialogRoot.render(h(YxDialogShell, {
        title, wide, side, headingId, body, foot, onClose: closeDialog,
        onBox: (node) => { boxEl = node; }
      }));
      yxHost.root.append(overlay);
      yxHost.stack.push(overlay);
      yxDialogClosers.set(overlay, closeDialog);
      document.addEventListener("keydown", onKeyDown, true);
      return {
        overlay, body, foot, close: closeDialog,
        // box 是 React 提交后才产生的 .dps-dialog 节点：调用方（如策略保存后的 isConnected 检查）在挂载后读取。
        get box() { return boxEl; }
      };
    }
    // 关闭所有右侧详情面板（打开另一条详情前调用，避免面板层层叠放）
    function yxCloseSide() {
      yxHost.stack.filter((item) => item.classList.contains("side")).forEach((item) => {
        const closer = yxDialogClosers.get(item);
        if (closer) { closer(); return; }
        const close = item.querySelector(".dps-close");
        if (close) close.click();
      });
    }
    function yxCloseAll() {
      yxHost.stack.slice().forEach((item) => {
        const closer = yxDialogClosers.get(item);
        if (closer) { closer(); return; }
        const close = item.querySelector(".dps-close");
        if (close) close.click();
      });
    }
    // 确认弹窗（替代浏览器原生确认框）：取消在左、主操作在右；onOk 可返回 Promise，失败以 toast 报错
    function yxConfirm(message, onOk, opts) {
      opts = opts || {};
      const dialog = yxModal(opts.title || "请确认", false);
      dialog.body.append(el("p", "yx-confirm-text", message));
      const ok = btn(opts.okLabel || "确认", opts.danger ? "danger-solid" : "primary", () => {
        ok.disabled = true;
        Promise.resolve().then(onOk)
          .catch((error) => yxToast(error instanceof Error ? error.message : String(error), true))
          .finally(() => { ok.disabled = false; });
      });
      dialog.foot.append(btn("取消", "", dialog.close), ok);
      return dialog;
    }

    // 云效页把标题（h2 + 说明 + 右侧操作）写在内容区顶部的 .yx-title 里：抬到项目工作台的页头，与项目页同一版式
    function yxLiftPageHead(main, slot) {
      if (!slot) return;
      const title = main.querySelector(":scope > .yx-section > .yx-title");
      if (!title) return;
      const heading = title.querySelector("h2");
      const desc = title.querySelector("p");
      const copy = heading ? heading.parentElement : null;
      const actions = [...title.childNodes].filter((child) => child !== copy && !(child.nodeType === 3 && !child.textContent.trim()));
      slot.append(yxHost.pageHead(heading ? heading.textContent : "", desc ? desc.textContent : "", actions));
      title.remove();
    }

    function empty(title, detail) {
      var wrap = yxNode("div", "yx-empty");
      wrap.append(yxNode("strong", "", title), yxNode("div", "", detail || ""));
      return wrap;
    }

    function defaultDefectNotification() {
      return { enabled: false, assignedToId: "", assignedToName: "", intervalMinutes: YX_DEFAULT_INTERVAL };
    }

    function createDefectNotifier(options) {
      options = options || {};
      var timer = null;
      var disposed = false;
      var polling = null;
      var assigneeLoading = null;
      var seenByScope = new Map();
      var listeners = new Set();
      var snapshot = {
        accountId: "",
        projectId: "",
        projectName: "",
        settings: defaultDefectNotification(),
        assignees: [],
        unreadCount: 0,
        lastCheckedAt: "",
        lastError: "",
        lastResultCount: 0,
        lastAddedCount: 0,
        lastQueryCount: 0,
        lastSystemStatus: "尚未触发",
        lastAddedItems: []
      };

      function copySnapshot() {
        return Object.assign({}, snapshot, {
          settings: Object.assign({}, snapshot.settings),
          assignees: snapshot.assignees.slice(),
          lastAddedItems: snapshot.lastAddedItems.slice()
        });
      }

      function emit() {
        var value = copySnapshot();
        listeners.forEach(function (listener) { listener(value); });
      }

      function mergeAssignees(items) {
        var values = new Map(snapshot.assignees.map(function (item) { return [item.id, item]; }));
        (items || []).forEach(function (item) { if (item && item.id && item.name) values.set(item.id, item); });
        snapshot.assignees = Array.from(values.values()).sort(function (left, right) { return left.name.localeCompare(right.name, "zh-CN"); });
      }

      function applyServerState(server) {
        var account = (server.accounts || []).find(function (item) { return item.id === server.selectedAccountId; }) || null;
        var project = account && account.selectedProject || null;
        snapshot.accountId = account && account.id || "";
        snapshot.projectId = project && project.id || "";
        snapshot.projectName = project && project.name || "";
        snapshot.settings = Object.assign(defaultDefectNotification(), account && account.defectNotification || {});
        snapshot.settings.intervalMinutes = Math.min(1440, Math.max(1, Number(snapshot.settings.intervalMinutes) || YX_DEFAULT_INTERVAL));
        if (!snapshot.settings.enabled && snapshot.accountId && snapshot.projectId) {
          seenByScope.delete([snapshot.accountId, snapshot.projectId, snapshot.settings.assignedToId || "*"].join(":"));
        }
        if (snapshot.settings.assignedToId && snapshot.settings.assignedToName) {
          mergeAssignees([{ id: snapshot.settings.assignedToId, name: snapshot.settings.assignedToName }]);
        }
      }

      function schedule() {
        if (timer) clearTimeout(timer);
        timer = null;
        if (disposed || !snapshot.settings.enabled || !snapshot.accountId || !snapshot.projectId) return;
        timer = setTimeout(runPoll, snapshot.settings.intervalMinutes * YX_NOTIFICATION_MINUTE_MS);
      }

      function showWebNotification(count, items, notificationTag) {
        if (!("Notification" in window)) return "Web 通知不支持";
        if (window.Notification.permission !== "granted") return "Web 通知未授权";
        try {
          var notification = new window.Notification("云效缺陷提醒", {
            body: "新增 " + count + " 个缺陷需修复",
            tag: notificationTag || "dsh-yunxiao-defects-" + snapshot.accountId + "-" + snapshot.projectId + "-" + Date.now(),
            renotify: true,
            requireInteraction: true
          });
          notification.onclick = function () {
            try { window.focus(); } catch (error) {}
            if (typeof options.onOpen === "function") options.onOpen(items || []);
            notification.close();
          };
          return window.__dsh_native_notification_bridge__
            ? "已提交到 Harness；是否显示横幅由系统设置决定"
            : "已提交给 Web 通知";
        } catch (error) {
          return "Web 通知调用失败";
        }
      }

      function showSystemNotification(count, items) {
        snapshot.lastSystemStatus = "正在提交";
        emit();
        var tag = "yx-defect-" + Date.now();
        if (window.__dsh_native_notification_bridge__) {
          // 桌面端只提交一条原生通知；再发 Web Notification 会让系统多弹一条重复横幅
          return yxRpc("system.notification.show", {
            title: "云效缺陷提醒",
            body: "新增 " + count + " 个缺陷需修复",
            tag: tag
          }).then(function (result) {
            snapshot.lastSystemStatus = result && result.accepted
              ? "Harness 桌面提醒已提交"
              : "Harness 桌面提醒不可用";
          }).catch(function (error) {
            snapshot.lastSystemStatus = "Harness 桌面提醒失败（" + (error instanceof Error ? error.message : String(error)) + "）";
          }).then(function () {
            emit();
            return copySnapshot();
          });
        }
        return yxRpc("system.notification.show", {
          title: "云效缺陷提醒",
          body: "新增 " + count + " 个缺陷需修复",
          tag: tag
        }).then(function (result) {
          snapshot.lastSystemStatus = result && result.accepted
            ? "已提交给系统原生通知"
            : showWebNotification(count, items);
        }).catch(function (error) {
          var fallback = showWebNotification(count, items);
          snapshot.lastSystemStatus = "原生通知失败；" + fallback + "（" + (error instanceof Error ? error.message : String(error)) + "）";
        }).then(function () {
          emit();
          return copySnapshot();
        });
      }

      function showInAppNotification(count, items) {
        // 通知由 React 浮层宿主声明式渲染（见 YxGlobalNotice）；后一条直接替换前一条。
        setYxOverlay({ notice: { count, items, onOpen: options.onOpen } });
      }

      function runPoll() {
        if (disposed) return Promise.resolve(copySnapshot());
        if (polling) return polling;
        polling = yxRpc("state.get").then(function (server) {
          applyServerState(server);
          if (!snapshot.settings.enabled || !snapshot.accountId || !snapshot.projectId) return null;
          var scope = [snapshot.accountId, snapshot.projectId, snapshot.settings.assignedToId || "*"].join(":");
          return yxRpc("defect.notification.scan", {
            accountId: snapshot.accountId,
            projectId: snapshot.projectId,
            assignedToId: snapshot.settings.assignedToId || ""
          }).then(function (result) {
            mergeAssignees(result.assignees || []);
            var ids = (result.ids || []).filter(Boolean);
            var seen = seenByScope.get(scope);
            snapshot.lastResultCount = ids.length;
            snapshot.lastQueryCount = Number(result.queryCount || 0);
            snapshot.lastAddedCount = 0;
            if (!seen) {
              seen = new Set(ids);
              seenByScope.set(scope, seen);
            } else {
              var addedIds = ids.filter(function (id) { return !seen.has(id); });
              seenByScope.set(scope, new Set(ids));
              var addedSet = new Set(addedIds);
              var addedItems = (result.items || []).filter(function (item) { return item && addedSet.has(item.id); });
              snapshot.lastAddedItems = addedItems.slice(0, 5);
              if (addedItems.length) {
                snapshot.lastAddedCount = addedItems.length;
                snapshot.unreadCount += addedItems.length;
                showInAppNotification(addedItems.length, addedItems);
                showSystemNotification(addedItems.length, addedItems);
              }
            }
            snapshot.lastCheckedAt = result.checkedAt || new Date().toISOString();
            snapshot.lastError = "";
          });
        }).catch(function (error) {
          snapshot.lastError = error instanceof Error ? error.message : String(error);
        }).then(function () {
          emit();
          return copySnapshot();
        }).finally(function () {
          polling = null;
          schedule();
        });
        return polling;
      }

      function refresh() {
        if (timer) clearTimeout(timer);
        timer = null;
        return runPoll();
      }

      function loadAssignees() {
        if (assigneeLoading) return assigneeLoading;
        var prepare = snapshot.accountId && snapshot.projectId
          ? Promise.resolve()
          : yxRpc("state.get").then(applyServerState);
        assigneeLoading = prepare.then(function () {
          if (!snapshot.accountId || !snapshot.projectId) return [];
          return yxRpc("defect.notification.assignees", {
            accountId: snapshot.accountId,
            projectId: snapshot.projectId
          });
        }).then(function (items) {
          mergeAssignees(items || []);
          emit();
          return copySnapshot();
        }).catch(function (error) {
          snapshot.lastError = error instanceof Error ? error.message : String(error);
          emit();
          return copySnapshot();
        }).finally(function () { assigneeLoading = null; });
        return assigneeLoading;
      }

      function markRead() {
        if (!snapshot.unreadCount) return;
        snapshot.unreadCount = 0;
        clearInAppNotification();
        emit();
      }

      function subscribe(listener) {
        listeners.add(listener);
        return function () { listeners.delete(listener); };
      }

      function dispose() {
        disposed = true;
        if (timer) clearTimeout(timer);
        timer = null;
        listeners.clear();
      }

      return {
        start: refresh,
        refresh: refresh,
        loadAssignees: loadAssignees,
        markRead: markRead,
        subscribe: subscribe,
        snapshot: copySnapshot,
        dispose: dispose
      };
    }

    function createYunxiaoWorkbench(notifier) {
      var state = {
        server: { accounts: [], selectedAccountId: "" },
        tab: "dashboard",
        projects: [],
        workspaces: [],
        workspacesError: "",
        workspacesLoaded: false,
        defects: { items: [], total: 0, page: 1, pageSize: YX_PAGE_SIZE },
        defectFilters: { statusName: "", assignedToId: "" },
        defectStatusOptions: [],
        defectAssigneeOptions: [],
        defectStatuses: {},
        defectStatusLoading: {},
        defectStatusSaving: {},
        defectMembers: [],
        defectMembersScope: "@:",
        defectMembersLoading: false,
        pipelines: { items: [], total: 0, page: 1, pageSize: YX_PAGE_SIZE },
        pipelineKeyword: "",
        dashboard: { loaded: false },
        code: { repos: [], total: 0, page: 1, pageSize: YX_PAGE_SIZE, keyword: "", loaded: false, detail: null },
        tests: { plans: [], total: 0, page: 1, pageSize: YX_PAGE_SIZE, loaded: false },
        packages: { repos: [], total: 0, page: 1, pageSize: YX_PAGE_SIZE, loaded: false },
        flows: { items: [], loaded: false, active: 0, sel: "", sub: "rules" },
        policies: { items: [], loaded: false },
        runs: { items: [], loaded: false, status: "" },
        engine: { status: null },
        open: false
      };
      // 容器由项目工作台在云效模式下传入（render(container, slot)）；侧栏也由它绘制
      var main = null;
      var headSlot = null;
      var started = false;
      // 缺陷页筛选控件与缺陷卡片行内状态下拉均由 React 渲染：异步选项合并后通知所有已挂载监听者重绘（原先直接改下拉 DOM）。
      var defectOptionListeners = new Set();
      function notifyDefectOptionsChanged() {
        defectOptionListeners.forEach(function (fn) { try { fn(); } catch (error) { /* 组件已卸载 */ } });
      }
      var defectLoadRevision = 0;
      var defectFilterOptionsScope = "";
      var defectFilterOptionsLoading = false;
      var branchDatalistSeq = 0;
      var notificationAssigneesScope = "";
      var unsubscribeNotifier = null;
      var defectResizeTimer = null;
      var onViewportResize = null;
      // 云效页面级 React root（main 内容区与 headSlot 页头各一个）；render()/stop() 前统一 unmount。
      var pageReactRoots = new Set();
      function mountYxReact(container, element) {
        var reactRoot = ReactDomClient.createRoot(container);
        pageReactRoots.add(reactRoot);
        reactRoot.render(element);
      }
      function unmountYxReact() {
        pageReactRoots.forEach(function (reactRoot) {
          try { reactRoot.unmount(); } catch (error) { /* 已卸载 */ }
        });
        pageReactRoots.clear();
      }

      function selectedAccount() {
        return state.server.accounts.find(function (item) { return item.id === state.server.selectedAccountId; }) || null;
      }

      function selectedProject() {
        return selectedAccount() && selectedAccount().selectedProject || null;
      }

      function rpcArgs(extra) {
        var account = selectedAccount();
        var project = selectedProject();
        return Object.assign({
          accountId: account && account.id || "",
          projectId: project && project.id || ""
        }, extra || {});
      }

      // 顶层工具（图片预览/复制等）拿不到闭包里的 rpcArgs，由这里桥接当前账号与项目。
      function callRpc(method, args) {
        return yxRpc(method, rpcArgs(args));
      }

      function projectScope() {
        var account = selectedAccount();
        var project = selectedProject();
        return (account && account.id || "") + ":" + (project && project.id || "");
      }

      function updateSubtitle() {
        var account = selectedAccount();
        var project = selectedProject();
        yxHost.syncSide();
      }

      function loadState() {
        return yxRpc("state.get").then(function (value) {
          state.server = value;
          updateSubtitle();
          return value;
        });
      }

      function setTab(tab) {
        state.tab = tab;
        if (tab === "defects" && notifier) notifier.markRead();
        render();
        yxHost.syncSide();
        if (tab === "defects" && selectedProject()) {
          loadDefects();
          loadDefectFilterOptions();
        }
        if (tab === "pipelines" && selectedProject()) loadPipelines();
        if (tab === "overview" && !state.workspacesLoaded) {
          state.workspacesLoaded = true;
          loadWorkspaces();
        }
        if (tab === "dashboard") loadDashboard();
        if (tab === "code" && !state.code.loaded) loadCodeRepos();
        if (tab === "tests" && !state.tests.loaded) loadTestPlans();
        if (tab === "packages" && !state.packages.loaded) loadPackageRepos();
        if (tab === "flows") {
          if (!state.flows.loaded) loadFlows();
          if (!state.policies.loaded) loadPolicies();
          loadRuns();
          loadEngineStatus();
          startFlowsPolling();
        } else {
          stopFlowsPolling();
        }
      }

      function loadWorkspaces() {
        return yxRpc("workspaces.list").then(function (result) {
          state.workspaces = (result && result.items) || [];
          state.workspacesError = "";
          if (state.tab === "overview") render();
        }).catch(function (error) {
          state.workspacesError = error instanceof Error ? error.message : String(error);
          if (state.tab === "overview") render();
        });
      }

      function render() {
        if (!main) return;
        unmountYxReact();
        main.textContent = "";
        if (headSlot) headSlot.textContent = "";
        if (state.tab === "dashboard") renderDashboard();
        if (state.tab === "overview") renderOverview();
        if (state.tab === "defects") renderDefects();
        if (state.tab === "pipelines") renderPipelines();
        if (state.tab === "code") renderCode();
        if (state.tab === "tests") renderTests();
        if (state.tab === "packages") renderPackages();
        if (state.tab === "flows") renderFlows();
        // 页标题（h2 + 说明 + 右侧操作）抬到项目工作台的页头，与项目页同一版式
        yxLiftPageHead(main, headSlot);
      }

      // 设置页（概览）：React 组件读取闭包里的 state / selectedAccount；render() 重建页面时重新挂载。
      function YxAccountCard({ account }) {
        const active = account.id === state.server.selectedAccountId;
        return h("article", {
          className: "yx-record yx-record-clickable yx-tile-card yx-account" + (active ? " active" : "") + (account.hasToken ? " tone-ok" : " tone-fail"),
          onClick: function (event) {
            if (event.target.closest("button")) return;
            if (!active) chooseAccount(account.id);
          }
        },
          h("div", { className: "yx-record-head" },
            h("div", { className: "yx-actions" },
              h("span", { className: "dps-badge " + (account.hasToken ? "ok" : "fail") }, trText(account.hasToken ? "令牌已配置" : "缺少令牌")),
              active ? h("span", { className: "dps-badge" }, trText("当前账号")) : null
            )
          ),
          h("div", { className: "yx-account-top" },
            h("div", { className: "yx-avatar" }, (account.name || "云").slice(0, 1)),
            h("div", { className: "yx-grow" },
              h("strong", null, account.name),
              h("small", null, account.organizationId)
            )
          ),
          h("div", { className: "yx-record-foot" },
            h("span", {
              className: "dps-muted",
              title: account.selectedProject ? account.selectedProject.name + " · " + account.selectedProject.id : ""
            }, trText(account.selectedProject ? "项目 " + account.selectedProject.name : "未选择项目")),
            h("div", { className: "yx-actions" },
              !active ? h(YxButton, { text: "设为当前", cls: "yx-btn-sm", onClick: function () { chooseAccount(account.id); } }) : null,
              h(YxButton, { text: "编辑", cls: "yx-btn-sm", onClick: function () { openAccountForm(account); } }),
              h(YxButton, { text: "删除", cls: "yx-btn-sm danger", onClick: function () { removeAccount(account); } })
            )
          )
        );
      }
      function YxAccountGrid({ accounts }) {
        return h("div", { className: "yx-record-list yx-tile-grid" },
          accounts.map(function (account) { return h(YxAccountCard, { key: account.id, account: account }); })
        );
      }
      function YxProjectCard({ account, project }) {
        const selectRef = React.useRef(null);
        return h("div", { className: "dps-card" },
          h("div", { className: "dps-card-head" },
            h("h3", null, trText("当前项目")),
            h(YxButton, { text: "从云效刷新", onClick: loadProjects })
          ),
          !account
            ? h(YxEmpty, { title: "请先选择账号", detail: "项目按账号和组织分别读取。" })
            : h(React.Fragment, null,
                h("div", { className: "yx-project-row" },
                  h("select", { className: "dps-select", ref: selectRef, defaultValue: project ? project.id : "" },
                    h("option", { value: "" }, trText(state.projects.length ? "选择一个项目" : "点击右侧按钮读取项目")),
                    state.projects.map(function (item) {
                      return h("option", { key: item.id, value: item.id }, item.name);
                    })
                  ),
                  h(YxButton, {
                    text: "设为当前项目", cls: "primary",
                    onClick: function () {
                      const chosen = state.projects.find(function (item) { return item.id === selectRef.current.value; });
                      if (!chosen) return yxToast("请选择项目", true);
                      setBusy(main, true);
                      yxRpc("project.select", { accountId: account.id, project: chosen })
                        .then(loadState)
                        .then(function () { return notifier ? notifier.refresh() : null; })
                        .then(function () { notificationAssigneesScope = ""; yxToast("已切换到“" + chosen.name + "”"); render(); })
                        .catch(function (error) { yxToast(error.message, true); })
                        .finally(function () { setBusy(main, false); });
                    }
                  })
                ),
                h("div", { className: "yx-current" },
                  project
                    ? h(React.Fragment, null,
                        h("span", null, trText("当前：")),
                        h("strong", null, project.name),
                        h("span", null, "  ·  " + project.id)
                      )
                    : trText("尚未选择项目。选择后，缺陷与流水线页面会自动使用该项目上下文。")
                )
              )
        );
      }
      function YxWorkspaceBindingCard({ account }) {
        const selectRef = React.useRef(null);
        const project = account && account.selectedProject || null;
        const workspace = account && account.workspace || null;
        const head = h("div", { className: "dps-card-head" },
          h("h3", null, trText("DSH 工作区绑定")),
          h("span", { className: "dps-badge " + (workspace ? "ok" : "") }, trText(workspace ? "已绑定" : "未绑定"))
        );
        if (!account || !project) {
          return h("div", { className: "dps-card" }, head,
            h(YxEmpty, { title: !account ? "请先选择账号" : "请先选择项目", detail: "工作区绑定按账号和项目分别保存。" })
          );
        }
        return h("div", { className: "dps-card" }, head,
          h("div", { className: "yx-project-row" },
            h("select", {
              className: "dps-select", ref: selectRef, "aria-label": "选择要绑定的 DSH 工作区",
              defaultValue: workspace ? workspace.id : ""
            },
              h("option", { value: "" }, trText(state.workspaces.length ? (workspace ? "重新选择工作区" : "选择要绑定的 DSH 工作区") : "尚未读取工作区列表")),
              state.workspaces.map(function (item) {
                return h("option", { key: item.id, value: item.id }, item.title || item.id);
              })
            ),
            h("div", { className: "yx-actions" },
              h("button", {
                type: "button", className: "dps-icon-btn", "aria-label": "刷新工作区列表", title: "刷新工作区列表",
                onClick: function () { loadWorkspaces(); }
              }, "↻"),
              h(YxButton, {
                text: workspace ? "保存绑定" : "绑定工作区", cls: "primary",
                onClick: function () {
                  if (!selectRef.current.value) return yxToast("请选择要绑定的 DSH 工作区", true);
                  saveWorkspaceBinding(selectRef.current.value, "已绑定 DSH 工作区");
                }
              }),
              workspace ? h(YxButton, {
                text: "解除绑定", cls: "danger",
                onClick: function () { saveWorkspaceBinding("", "已解除工作区绑定"); }
              }) : null
            )
          ),
          h("div", { className: "yx-current" },
            workspace
              ? h(React.Fragment, null,
                  h("span", null, trText("已绑定：")),
                  h("strong", null, workspace.title || workspace.id),
                  h("span", null, workspace.path ? "  ·  " + workspace.path : "")
                )
              : state.workspacesError
                ? trText("工作区列表读取失败：") + state.workspacesError
                : trText("未绑定。绑定后可在缺陷列表或详情点击“草稿”“处理”，把缺陷转为该工作区新会话的草稿，或直接发送。")
          )
        );
      }
      function YxOverviewPage() {
        const account = selectedAccount();
        const project = account && account.selectedProject || null;
        const workspace = account && account.workspace || null;
        const notification = account && account.defectNotification || null;
        const accounts = state.server.accounts || [];
        const tokenReady = accounts.filter(function (item) { return item.hasToken; }).length;
        return h("section", { className: "yx-section" },
          h("div", { className: "dps-stats yx-stats" },
            h(YxStatTile, { label: "云效账号", value: accounts.length, hint: account ? "当前 " + account.name : "尚未选择账号" }),
            h(YxStatTile, {
              label: "令牌已配置", tone: !accounts.length ? "" : tokenReady === accounts.length ? "ok" : "fail", value: tokenReady,
              hint: accounts.length ? "共 " + accounts.length + " 个账号" : "新增账号后填写令牌"
            }),
            h(YxStatTile, { label: "当前项目", tone: project ? "ok" : "", value: project ? "已选择" : "未选择", hint: project ? project.name : "在下方选择项目" }),
            h(YxStatTile, {
              label: "DSH 工作区", tone: workspace ? "ok" : "", value: workspace ? "已绑定" : "未绑定",
              hint: workspace ? (workspace.title || workspace.id) : "绑定后可一键处理缺陷"
            }),
            h(YxStatTile, {
              label: "缺陷通知", tone: notification && notification.enabled ? "ok" : "",
              value: notification && notification.enabled ? "已开启" : "未开启",
              hint: notification && notification.enabled ? "每 " + (notification.intervalMinutes || YX_DEFAULT_INTERVAL) + " 分钟检查" : "在“工作项”页配置",
              onClick: function () { setTab("defects"); }
            })
          ),
          h("div", { className: "dps-card" },
            h("div", { className: "dps-card-head" },
              h("h3", null, trText("云效账号")),
              h("small", null, accounts.length ? trText(accounts.length + " 个 · 点击卡片切换当前账号") : "0 个")
            ),
            !accounts.length
              ? h(YxEmpty, { title: "还没有云效账号", detail: "新增账号后即可读取项目、缺陷和流水线。" })
              : h(YxAccountGrid, { accounts: accounts })
          ),
          h("div", { className: "yx-settings-layout" },
            h(YxProjectCard, { account: account, project: project }),
            h(YxWorkspaceBindingCard, { account: account })
          )
        );
      }
      function renderOverview() {
        mountYxReact(main, h(YxOverviewPage));
        if (headSlot) {
          mountYxReact(headSlot, h(YxPageHead, {
            title: "设置",
            desc: "维护云效账号与当前项目；所有数据保存在一个 JSON 文本文件中。",
            actions: [h(YxButton, { key: "add", text: "新增账号", cls: "primary", onClick: function () { openAccountForm(null); } })]
          }));
        }
      }

      function saveWorkspaceBinding(workspaceId, successText) {
        var account = selectedAccount();
        if (!account || !account.selectedProject) return yxToast("请先选择项目", true);
        setBusy(main, true);
        yxRpc("project.workspace.bind", rpcArgs({ workspaceId: workspaceId })).then(loadState).then(function () {
          render();
          yxToast(successText);
        }).catch(function (error) { yxToast(error.message, true); }).finally(function () { setBusy(main, false); });
      }

      // 云效「缺陷通知」配置卡：React 组件（原 renderDefectNotification）。开关/负责人/间隔保存后
      // loadState → notifier.refresh → render() 重挂载；负责人选项来自 notifier 快照并以当前设置补齐。
      function YxDefectNotificationCard({ account }) {
        const project = account && account.selectedProject || null;
        const settings = Object.assign(defaultDefectNotification(), account && account.defectNotification || {});
        const noticeState = notifier ? notifier.snapshot() : { assignees: [], unreadCount: 0, lastCheckedAt: "", lastError: "" };
        const [busy, setBusy] = React.useState(false);
        const [refreshing, setRefreshing] = React.useState(false);
        const [enabled, setEnabled] = React.useState(Boolean(settings.enabled));
        const [assigneeId, setAssigneeId] = React.useState(settings.assignedToId || "");
        const [intervalMinutes, setIntervalMinutes] = React.useState(String(settings.intervalMinutes));
        React.useEffect(function () {
          if (!account || !project || !notifier) return;
          const scope = account.id + ":" + project.id;
          if (notificationAssigneesScope !== scope) {
            notificationAssigneesScope = scope;
            Promise.resolve().then(function () { return notifier.loadAssignees(); });
          }
        }, [account && account.id, project && project.id]);

        function saveNotification(next) {
          setBusy(true);
          yxRpc("defect.notification.settings.update", rpcArgs(Object.assign({}, settings, next))).then(loadState).then(function () {
            return notifier ? notifier.refresh() : null;
          }).then(function () {
            render();
            yxToast(next.enabled === true ? "缺陷通知已开启" : next.enabled === false ? "缺陷通知已关闭" : "缺陷通知设置已更新");
          }).catch(function (error) {
            setEnabled(Boolean(settings.enabled));
            yxToast(error.message, true);
          }).finally(function () { setBusy(false); });
        }

        const refreshCheck = h("button", {
          type: "button", className: "dps-icon-btn", "aria-label": "刷新缺陷检查", title: "立即刷新一次缺陷检查",
          disabled: !settings.enabled || !notifier || refreshing,
          onClick: function () {
            if (!notifier || refreshing) return;
            setRefreshing(true);
            Promise.resolve(notifier.refresh()).catch(function (error) { yxToast(error.message, true); })
              .finally(function () { setRefreshing(false); });
          }
        }, "↻");
        const head = h("div", { className: "dps-card-head" },
          h("div", { className: "yx-card-title" },
            h("h3", null, trText("缺陷通知")),
            refreshCheck
          ),
          h("span", { className: "dps-badge" + (settings.enabled ? " ok" : "") }, trText(settings.enabled ? "已开启" : "未开启"))
        );
        if (!account || !project) {
          return h("div", { className: "dps-card" + (busy ? " dps-loading" : "") }, head,
            h(YxEmpty, { title: !account ? "请先选择账号" : "请先选择项目", detail: "通知配置按账号和项目分别保存。" })
          );
        }

        let statsText = null;
        if (settings.enabled) {
          const scoped = notifier && noticeState.accountId === account.id && noticeState.projectId === project.id;
          const stats = [];
          if (scoped && noticeState.lastCheckedAt) {
            stats.push("当前 " + noticeState.lastResultCount + " 条未处理", "更新时间 " + formatDate(noticeState.lastCheckedAt));
            if (noticeState.lastError) stats.push("检查失败：" + noticeState.lastError);
          } else {
            stats.push(scoped && noticeState.lastError ? "检查失败：" + noticeState.lastError : "尚未检查，可点击标题旁按钮刷新");
          }
          statsText = stats.join(" · ");
        }

        const toggleWrap = h("label", { className: "yx-notify-toggle" },
          h("span", null,
            h("strong", null, trText("系统原生通知")),
            h("div", { className: "dps-muted" }, trText("有新增缺陷时显示系统提醒（Windows Toast / macOS 通知中心）"))
          ),
          h("input", {
            type: "checkbox", checked: enabled, "aria-label": "开启缺陷通知",
            onChange: function (event) {
              const next = event.target.checked;
              setEnabled(next);
              saveNotification({ enabled: next });
            }
          })
        );

        let assignees = noticeState.accountId === account.id && noticeState.projectId === project.id ? noticeState.assignees : [];
        if (settings.assignedToId && !assignees.some(function (item) { return item.id === settings.assignedToId; })) {
          assignees = [{ id: settings.assignedToId, name: settings.assignedToName || settings.assignedToId }].concat(assignees);
        }
        const assigneeOptions = [h("option", { key: "", value: "" }, trText("不选择负责人"))]
          .concat(assignees.map(function (item) { return h("option", { key: item.id, value: item.id }, trText(item.name)); }));
        const intervalOptions = [1, 5, 10, 15, 30, 60].map(function (minutes) {
          return h("option", { key: String(minutes), value: String(minutes) }, trText(minutes + " 分钟"));
        });
        if (![1, 5, 10, 15, 30, 60].some(function (minutes) { return String(minutes) === String(settings.intervalMinutes); })) {
          intervalOptions.push(h("option", { key: "custom", value: String(settings.intervalMinutes) }, trText(settings.intervalMinutes + " 分钟")));
        }
        const grid = h("div", { className: "yx-notify-grid" },
          h(YxField, { label: "负责人（不选择则不限制）" },
            h("select", {
              className: "dps-select", "aria-label": "缺陷通知负责人", value: assigneeId,
              onChange: function (event) {
                const id = event.target.value;
                const option = event.target.options[event.target.selectedIndex];
                setAssigneeId(id);
                saveNotification({ assignedToId: id, assignedToName: id && option ? option.textContent : "" });
              }
            }, assigneeOptions)
          ),
          h(YxField, { label: "查询间隔" },
            h("select", {
              className: "dps-select", "aria-label": "缺陷通知查询间隔", value: intervalMinutes,
              onChange: function (event) {
                setIntervalMinutes(event.target.value);
                saveNotification({ intervalMinutes: Number(event.target.value) });
              }
            }, intervalOptions)
          )
        );
        return h("div", { className: "dps-card" + (busy ? " dps-loading" : "") },
          head,
          statsText !== null ? h("div", { className: "yx-notify-stats" }, trText(statsText)) : null,
          toggleWrap,
          grid
        );
      }

      function openAccountForm(account) {
        var dialog = yxModal(account ? "编辑云效账号" : "新增云效账号");
        var form = yxNode("div", "yx-form");
        var nameInput = yxInput("text", "例如：研发账号", account && account.name || "");
        var orgInput = yxInput("text", "云效组织 ID", account && account.organizationId || "");
        var tokenInput = yxInput("password", account ? "留空表示不修改" : "个人访问令牌");
        var remarkInput = yxInput("textarea", "用途或备注", account && account.remark || "");
        form.append(yxField("账号名称 *", nameInput), yxField("组织 ID *", orgInput), yxField(account ? "个人访问令牌（留空不修改）" : "个人访问令牌 *", tokenInput), yxField("备注", remarkInput));
        dialog.body.append(form);
        dialog.foot.append(yxButton("取消", "", dialog.close), yxButton("保存", "primary", function (event) {
          var submit = event.currentTarget;
          submit.disabled = true;
          yxRpc("account.save", {
            id: account && account.id || "",
            name: nameInput.value,
            organizationId: orgInput.value,
            token: tokenInput.value,
            remark: remarkInput.value
          }).then(function () {
            dialog.close();
            state.projects = [];
            return loadState();
          }).then(function () { return notifier ? notifier.refresh() : null; })
            .then(function () { notificationAssigneesScope = ""; render(); yxToast("账号已保存"); })
            .catch(function (error) { yxToast(error.message, true); })
            .finally(function () { submit.disabled = false; });
        }));
      }

      function chooseAccount(id) {
        if (id === state.server.selectedAccountId) return;
        yxRpc("account.select", { accountId: id }).then(function () {
          state.projects = [];
          return loadState();
        }).then(function () { return notifier ? notifier.refresh() : null; })
          .then(function () { notificationAssigneesScope = ""; render(); }).catch(function (error) { yxToast(error.message, true); });
      }

      function removeAccount(account) {
        yxConfirm("删除账号“" + account.name + "”及其本地文本缓存？", function () {
          return yxRpc("account.delete", { accountId: account.id }).then(function () {
            state.projects = [];
            return loadState();
          }).then(function () { return notifier ? notifier.refresh() : null; })
            .then(function () { notificationAssigneesScope = ""; render(); yxToast("账号已删除"); });
        }, { title: "删除账号", danger: true, okLabel: "删除" });
      }

      function loadProjects() {
        var account = selectedAccount();
        if (!account) return yxToast("请先配置账号", true);
        setBusy(main, true);
        yxRpc("projects.list", { accountId: account.id }).then(function (result) {
          state.projects = result.items || [];
          render();
          if (result.stale) yxToast("云效连接失败，正在展示 " + formatDate(result.cachedAt) + " 的缓存", true);
          else yxToast("已读取 " + state.projects.length + " 个项目");
        }).catch(function (error) { yxToast(error.message, true); }).finally(function () { setBusy(main, false); });
      }

      function renderRequirement(section, kind) {
        var account = selectedAccount();
        var project = selectedProject();
        if (!account || !project) {
          var card = yxNode("div", "yx-card");
          card.append(empty(!account ? "请先配置云效账号" : "请先选择项目", "请到“设置”完成配置。"));
          card.append(yxButton("前往设置", "primary", function () { setTab("overview"); }));
          section.append(card);
          return false;
        }
        return true;
      }

      // 云效「缺陷」页：统计条（可点选状态筛选）+ 受控筛选下拉 + 分页；缺陷卡片（YxDefectTable/YxDefectCard，
      // 含行内状态下拉/草稿/处理）与右侧缺陷通知配置卡均为 React。
      function YxDefectFilterControl({ value, ariaLabel, clearLabel, onChange, children }) {
        return h("div", { className: "yx-filter-control" },
          h("select", {
            className: "dps-select", "aria-label": ariaLabel, value: value,
            onChange: function (event) { onChange(event.target.value); }
          }, children),
          h("button", {
            type: "button", className: "yx-filter-clear", "aria-label": clearLabel, hidden: !value,
            onClick: function () { if (!value) return; onChange(""); }
          }, "×")
        );
      }
      function YxDefectsPage() {
        var [, setTick] = React.useState(0);
        var account = selectedAccount();
        var project = selectedProject();
        var items = state.defects.items || [];
        // mergeDefectOptions 合并异步选项后通知页面重绘（原实现直接改筛选下拉的 DOM）。
        React.useEffect(function () {
          var refresh = function () { setTick(function (n) { return n + 1; }); };
          defectOptionListeners.add(refresh);
          return function () { defectOptionListeners.delete(refresh); };
        }, []);
        if (!account || !project) return h(YxRequirementCard, { account: account, project: project });

        var activeStatus = state.defectFilters.statusName || "";
        // 选项异步到达/失效后校验当前筛选值（原 fillStatusFilterOptions 与 mergeDefectOptions 里的控件校验）。
        var statusNames = [];
        state.defectStatusOptions.forEach(function (item) { if (statusNames.indexOf(item.name) < 0) statusNames.push(item.name); });
        if (activeStatus && statusNames.indexOf(activeStatus) < 0) {
          state.defectFilters.statusName = "";
          activeStatus = "";
        }
        if (state.defectFilters.assignedToId && !state.defectAssigneeOptions.some(function (item) { return item.id === state.defectFilters.assignedToId; })) {
          state.defectFilters.assignedToId = "";
        }
        // 统计卡点击即切换状态筛选：再次点击已选中的卡取消筛选，“全部”用于清空。
        function setDefectStatusFilter(name) {
          state.defectFilters.statusName = name || "";
          state.defects.page = 1;
          setTick(function (n) { return n + 1; });
          loadDefects();
        }
        function kindCount(kind) {
          return items.filter(function (item) { return defectStatusKind(item.statusName) === kind; }).length;
        }
        function autoQuery() {
          state.defects.page = 1;
          loadDefects();
        }
        function changeStatus(value) {
          state.defectFilters.statusName = value;
          setTick(function (n) { return n + 1; });
          autoQuery();
        }
        function changeAssignee(value) {
          state.defectFilters.assignedToId = value;
          setTick(function (n) { return n + 1; });
          autoQuery();
        }
        function onDefectPage(next) {
          state.defects.page = next;
          loadDefects();
        }
        var specialCount = kindCount("pending") + kindCount("processing") + kindCount("reopened");
        var statusOptions = [h("option", { key: "", value: "" }, trText("请选择状态"))];
        statusNames.forEach(function (name) { statusOptions.push(h("option", { key: name, value: name }, trText(name))); });
        var assigneeOptions = [h("option", { key: "", value: "" }, trText("请选择负责人"))];
        state.defectAssigneeOptions.forEach(function (item) {
          assigneeOptions.push(h("option", { key: item.id, value: item.id }, trText(item.name)));
        });
        return h("section", { className: "yx-section" },
          h("div", { className: "yx-defects-layout" },
            h("div", { className: "yx-defects-main" },
              // 统计条：“全部”取服务端总数，状态计数来自当前页。
              h("div", { className: "dps-stats yx-stats" },
                h(YxStatTile, {
                  label: "全部缺陷", value: state.defects.total || items.length, hint: "本页 " + items.length + " 条",
                  active: !activeStatus,
                  onClick: function () { if (activeStatus) setDefectStatusFilter(""); }
                }),
                h(YxStatTile, {
                  label: "待确认", tone: "pending", value: kindCount("pending"), hint: "本页计数",
                  active: activeStatus === "待确认",
                  onClick: function () { setDefectStatusFilter(activeStatus === "待确认" ? "" : "待确认"); }
                }),
                h(YxStatTile, {
                  label: "处理中", tone: "processing", value: kindCount("processing"), hint: "本页计数",
                  active: activeStatus === "处理中",
                  onClick: function () { setDefectStatusFilter(activeStatus === "处理中" ? "" : "处理中"); }
                }),
                h(YxStatTile, {
                  label: "再次打开", tone: "reopened", value: kindCount("reopened"), hint: "本页计数",
                  active: activeStatus === "再次打开",
                  onClick: function () { setDefectStatusFilter(activeStatus === "再次打开" ? "" : "再次打开"); }
                }),
                h(YxStatTile, { label: "其他状态", value: Math.max(0, items.length - specialCount), hint: "本页计数" })
              ),
              h("div", { className: "dps-card" },
                h("div", { className: "yx-list-toolbar" },
                  h("div", { className: "yx-defect-filters" },
                    h(YxField, { label: "状态" },
                      h(YxDefectFilterControl, {
                        value: state.defectFilters.statusName || "", ariaLabel: "按状态筛选", clearLabel: "清空状态", onChange: changeStatus
                      }, statusOptions)
                    ),
                    h(YxField, { label: "负责人" },
                      h(YxDefectFilterControl, {
                        value: state.defectFilters.assignedToId || "", ariaLabel: "按负责人筛选", clearLabel: "清空负责人", onChange: changeAssignee
                      }, assigneeOptions)
                    )
                  ),
                  h(YxPager, { pageData: state.defects, onPage: onDefectPage })
                ),
                state.defects.stale ? h("div", { className: "dps-callout warn" }, trText("云效暂时不可用，当前为 " + formatDate(state.defects.cachedAt) + " 的缓存。")) : null,
                items.length
                  ? h(YxDefectTable, { items: items })
                  : h(YxEmpty, { title: "暂无缺陷", detail: "可调整筛选条件后重新查询。" }),
                h(YxPager, { pageData: state.defects, onPage: onDefectPage })
              )
            ),
            // 双栏布局：列表在左，缺陷通知配置在右（宽容器并排，窄容器回落到下方）。
            h("div", { className: "yx-defects-side" }, h(YxDefectNotificationCard, { account: account }))
          )
        );
      }
      function renderDefects() {
        mountYxReact(main, h(YxDefectsPage));
        if (headSlot) mountYxReact(headSlot, h(YxPageHead, {
          title: "缺陷",
          desc: "实时读取云效工作项，按创建时间从新到旧排列；点击顶部统计卡可按状态快速筛选。",
          actions: [h(YxButton, { key: "refresh", text: "刷新", onClick: loadDefects })]
        }));
      }

      // 不同缺陷工作项类型下同名状态的 ID 不同，筛选下拉按状态名称去重，
      // 查询时通过 statusIds 携带同名状态的各个 ID。
      function statusIdsForFilter() {
        var name = state.defectFilters.statusName;
        if (!name) return [];
        var ids = [];
        state.defectStatusOptions.forEach(function (item) {
          if (item.name === name && ids.indexOf(item.id) < 0) ids.push(item.id);
        });
        return ids;
      }

      // 行尾按钮组：待确认/再次打开才有“草稿/处理”（处理即原“立即处理”），处理紧挨“详情”左侧。
      function mergeDefectOptions(items, statuses, members) {
        var statusMap = new Map(state.defectStatusOptions.map(function (item) { return [item.id, item]; }));
        var assigneeMap = new Map(state.defectAssigneeOptions.map(function (item) { return [item.id, item]; }));
        (items || []).forEach(function (item) {
          if (item.statusId && item.statusName) statusMap.set(item.statusId, { id: item.statusId, name: item.statusName });
          if (item.assignedToId && item.assignedToName) assigneeMap.set(item.assignedToId, { id: item.assignedToId, name: item.assignedToName });
        });
        (Array.isArray(statuses) ? statuses : []).forEach(function (item) { if (item.id && item.name) statusMap.set(item.id, item); });
        (Array.isArray(members) ? members : []).forEach(function (item) { if (item.id && item.name) assigneeMap.set(item.id, item); });
        state.defectStatusOptions = Array.from(statusMap.values());
        state.defectAssigneeOptions = Array.from(assigneeMap.values());
        notifyDefectOptionsChanged();
      }

      // 云效缺陷卡片：原 defectTable 的 React 版（标题、负责人、行内状态下拉、标签、时间、草稿/处理/详情）。
      function loadDefectStatuses(item) {
        if (state.defectStatuses[item.id] || state.defectStatusLoading[item.id]) return;
        state.defectStatusLoading[item.id] = true;
        yxRpc("defect.statuses", rpcArgs({ defectId: item.id })).then(function (statuses) {
          state.defectStatuses[item.id] = statuses || [];
          mergeDefectOptions([], statuses);
        }).catch(function (error) { yxToast(error.message, true); }).finally(function () {
          delete state.defectStatusLoading[item.id];
          notifyDefectOptionsChanged();
        });
      }
      function saveDefectStatus(item, statusId) {
        if (!statusId || statusId === item.statusId || state.defectStatusSaving[item.id]) return;
        state.defectStatusSaving[item.id] = true;
        yxRpc("defect.status.update", rpcArgs({ defectId: item.id, statusId: statusId })).then(function (updated) {
          Object.assign(item, updated);
          mergeDefectOptions([updated], state.defectStatuses[item.id]);
          notifyDefectOptionsChanged();
          yxToast("缺陷状态已更新");
          reloadDefectsSoon();
        }).catch(function (error) {
          yxToast(error.message, true);
        }).finally(function () {
          delete state.defectStatusSaving[item.id];
          notifyDefectOptionsChanged();
        });
      }
      function YxDefectCard({ item }) {
        const statusKind = defectStatusKind(item.statusName);
        const saving = Boolean(state.defectStatusSaving[item.id]);
        let statuses = state.defectStatuses[item.id] || [];
        if (!statuses.length && item.statusId) statuses = [{ id: item.statusId, name: item.statusName || "当前状态" }];
        const options = statuses.length
          ? statuses.map(function (status) { return h("option", { key: status.id, value: status.id }, trText(status.name)); })
          : [h("option", { key: "current", value: item.statusId || "" }, trText(item.statusName || "未知状态"))];
        const titleText = (item.serialNumber ? item.serialNumber + " " : "") + (item.subject || "未命名缺陷");
        const priority = String(item.priority || "").trim();
        const severity = String(item.severity || "").trim();
        const sprint = String(item.sprintName || "").trim();
        const canHandle = defectHandleAllowed(item.statusName);
        return h("article", {
          className: "yx-record yx-defect-row yx-defect-card" + (statusKind ? " yx-record-status-" + statusKind : "")
        },
          h("button", {
            type: "button", className: "yx-link yx-defect-row-title", title: titleText,
            onClick: function () { openDefect(item); }
          },
            h("span", { className: "yx-defect-row-serial" }, trText(item.serialNumber || "缺陷")),
            h("span", { className: "yx-defect-row-subject" }, trText(item.subject || "未命名缺陷"))
          ),
          h("div", { className: "yx-defect-row-meta" },
            h(PersonBadge, { name: item.assignedToName }),
            h("select", {
              className: "dps-select yx-inline-status" + (statusKind ? " yx-status-" + statusKind : ""),
              "aria-label": "修改 " + (item.serialNumber || "缺陷") + " 状态",
              value: item.statusId || "", disabled: saving,
              onPointerDown: function () { loadDefectStatuses(item); },
              onFocus: function () { loadDefectStatuses(item); },
              onChange: function (event) { saveDefectStatus(item, event.target.value); }
            }, options),
            priority ? h(DefectChip, { key: "priority", text: "优先级 " + priority, tone: defectChipTone(priority) }) : null,
            severity ? h(DefectChip, { key: "severity", text: severity, tone: defectChipTone(severity) }) : null,
            sprint ? h(DefectChip, { key: "sprint", text: sprint }) : null,
            h("span", {
              className: "yx-defect-row-time",
              title: "创建 " + formatDate(item.gmtCreate || item.gmtModified)
            }, trText(shortDateTime(item.gmtCreate || item.gmtModified))),
            h("div", { className: "yx-actions" },
              canHandle ? h(YxButton, { key: "draft", text: "草稿", cls: "dps-btn-sm ai", onClick: function () { runHandleDefect(item, "draft"); } }) : null,
              canHandle ? h(YxButton, { key: "handle", text: "处理", cls: "dps-btn-sm ai", onClick: function () { runHandleDefect(item, "immediate"); } }) : null,
              h(YxButton, { key: "detail", text: "详情", cls: "dps-btn-sm", onClick: function () { openDefect(item); } })
            )
          )
        );
      }
      function YxDefectTable({ items }) {
        const [, setTick] = React.useState(0);
        React.useEffect(function () {
          const refresh = function () { setTick(function (n) { return n + 1; }); };
          defectOptionListeners.add(refresh);
          return function () { defectOptionListeners.delete(refresh); };
        }, []);
        return h("div", { className: "yx-record-list yx-defect-grid" },
          (items || []).map(function (item) { return h(YxDefectCard, { key: item.id, item: item }); })
        );
      }

      function pager(pageData, onPage) {
        var wrap = yxNode("div", "yx-page");
        var pages = Math.max(1, Math.ceil((pageData.total || 0) / (pageData.pageSize || YX_PAGE_SIZE)));
        var prev = yxButton("上一页", "", function () { onPage(Math.max(1, pageData.page - 1)); });
        var next = yxButton("下一页", "", function () { onPage(Math.min(pages, pageData.page + 1)); });
        prev.disabled = pageData.page <= 1; next.disabled = pageData.page >= pages;
        wrap.append(prev, yxNode("span", "", "第 " + pageData.page + " / " + pages + " 页 · 共 " + (pageData.total || 0) + " 条"), next);
        return wrap;
      }

      // 云效 workitems:search 是搜索索引，修改后立即查询可能返回旧值；
      // 修改成功返回后等半秒再刷新，避开索引延迟。概览页复用同一套缺陷卡片，也在这里刷新。
      function reloadDefectsSoon() {
        setTimeout(function () {
          if (!selectedProject()) return;
          if (state.tab === "defects") loadDefects();
          else if (state.tab === "dashboard") loadDashboard();
        }, 500);
      }

      // 项目级状态/成员选项：进入缺陷页时拉取一次（按项目缓存），
      // 避免筛选下拉只包含当前页缺陷里出现过的状态。
      function loadDefectFilterOptions() {
        if (!selectedProject()) return;
        var scope = projectScope();
        if (defectFilterOptionsLoading || defectFilterOptionsScope === scope) return;
        defectFilterOptionsLoading = true;
        yxRpc("defect.members", rpcArgs({})).then(function (members) {
          if (projectScope() !== scope) return;
          if (state.defectMembersScope !== projectScope()) {
            state.defectMembers = Array.isArray(members) ? members : [];
            state.defectMembersScope = projectScope();
          }
          mergeDefectOptions([], [], Array.isArray(members) ? members : []);
        }).catch(function () {});
        yxRpc("defect.statusOptions", rpcArgs({})).then(function (result) {
          if (projectScope() !== scope) return;
          mergeDefectOptions([], result.items || []);
        }).catch(function (error) { yxToast("状态选项读取失败：" + error.message, true); })
          .finally(function () {
            defectFilterOptionsLoading = false;
            defectFilterOptionsScope = scope;
          });
      }

      // 自适应分页：按工作台当前可用宽高估算网格卡片的“列数 × 行数”作为每页条数。
      // 列距按网格最小列宽 + 11px 间距估算；行距按单张卡片高度 + 间距估算；
      // 高度预留页头/统计条/筛选栏/分页条；结果钳制在 4 与服务端每页上限之间。
      function computeGridPageSize(listWidth, columnPitch, rowPitch, maxPageSize) {
        var viewportHeight = yxHost.viewportHeight();
        var columns = Math.max(1, Math.floor((listWidth + 11) / columnPitch));
        var availableHeight = Math.max(300, viewportHeight - 330);
        var rows = Math.max(1, Math.floor(availableHeight / rowPitch));
        return Math.min(maxPageSize, Math.max(4, columns * rows));
      }

      // 缺陷页双栏时右侧通知栏占 300 + 14 间距；缺陷方格最小 330px 宽、约 130px 高。
      function computeDefectPageSize() {
        var containerWidth = (main && main.clientWidth) || 1200;
        var listWidth = containerWidth >= 920 ? containerWidth - 314 : containerWidth; // 双栏时右侧通知栏占 300 + 14 间距
        return computeGridPageSize(listWidth, 341, 141, 100);
      }

      // 流水线/代码/测试/制品页网格整栏铺满，方格最小 288px 宽；
      // 流水线卡约 130px 高，代码/测试/制品卡多一行 meta 约 154px 高。
      // 服务端每页上限：流水线接口 30，其余 100。
      function adaptivePageSizeFor(tab) {
        if (tab === "pipelines") return { pageState: state.pipelines, reload: loadPipelines, rowPitch: 141, maxPageSize: 30 };
        if (tab === "code") return { pageState: state.code, reload: loadCodeRepos, rowPitch: 165, maxPageSize: 100 };
        if (tab === "tests") return { pageState: state.tests, reload: loadTestPlans, rowPitch: 165, maxPageSize: 100 };
        if (tab === "packages") return { pageState: state.packages, reload: loadPackageRepos, rowPitch: 165, maxPageSize: 100 };
        return null;
      }

      // 请求前同步每页条数：可用宽高变化导致条数变化时回到第一页重新查询。
      function applyAdaptivePageSize(tab) {
        var adaptive = adaptivePageSizeFor(tab);
        if (!adaptive) return false;
        var desired = computeGridPageSize((main && main.clientWidth) || 1200, 299, adaptive.rowPitch, adaptive.maxPageSize);
        if (desired === adaptive.pageState.pageSize) return false;
        adaptive.pageState.pageSize = desired;
        adaptive.pageState.page = 1;
        return true;
      }

      function loadDefects() {
        if (!selectedProject()) return render();
        // 宽高变化后每页条数随之调整；变化时回到第一页重新查询。
        var desiredPageSize = computeDefectPageSize();
        if (desiredPageSize !== state.defects.pageSize) {
          state.defects.pageSize = desiredPageSize;
          state.defects.page = 1;
        }
        var revision = ++defectLoadRevision;
        setBusy(main, true);
        yxRpc("defects.list", rpcArgs({
          page: state.defects.page,
          pageSize: state.defects.pageSize,
          statusIds: statusIdsForFilter(),
          assignedToId: state.defectFilters.assignedToId
        })).then(function (result) {
          if (revision !== defectLoadRevision) return;
          result.items = (result.items || []).slice().sort(function (left, right) {
            return dateValue(right.gmtCreate || right.gmtModified) - dateValue(left.gmtCreate || left.gmtModified);
          });
          state.defects = result;
          mergeDefectOptions(result.items);
          render();
        }).catch(function (error) { if (revision === defectLoadRevision) yxToast(error.message, true); }).finally(function () { if (revision === defectLoadRevision) setBusy(main, false); });
      }

      function openDefect(item) {
        yxCloseSide();
        var dialog = yxModal("缺陷详情", false, { side: true });
        dialog.body.append(empty("正在读取", item.serialNumber || item.id));
        yxRpc("defect.get", rpcArgs({ defectId: item.id })).then(function (detail) {
          renderDefectDetail(dialog, detail);
        }).catch(function (error) { dialog.body.textContent = ""; dialog.body.append(empty("读取失败", error.message)); });
      }

      // ---- 缺陷 → DSH 会话：复用项目工作台已注入的宿主客户端服务（uiWorkspace / sessions / conversation） ----
      function hostService(name) {
        return (typeof hostServices !== "undefined" && hostServices[name]) || null;
      }
      function handleConversation() {
        const conversation = hostService("conversation");
        return conversation && conversation.input ? conversation : null;
      }
      // 指定会话的输入框：优先 conversation.input.shell(id)，旧宿主退回 input.for(sessions.scope(id))
      function sessionInput(conversation, sessionId) {
        const sessions = hostService("sessions");
        try {
          if (typeof conversation.input.shell === "function") {
            const shell = conversation.input.shell(sessionId);
            if (shell && typeof shell.setDraft === "function") return shell;
          }
          if (typeof conversation.input.for === "function" && sessions && typeof sessions.scope === "function") {
            const scoped = conversation.input.for(sessions.scope(sessionId));
            if (scoped && typeof scoped.setDraft === "function") return scoped;
          }
        } catch (error) { /* 接口不可用：返回 null */ }
        return null;
      }
      // 绑定的工作区 → 该工作区可复用（必要时新建）的空白会话
      function connectWorkspace(workspaceId) {
        const uiWorkspace = hostService("uiWorkspace");
        if (uiWorkspace && typeof uiWorkspace.connectWorkspace === "function") return Promise.resolve(uiWorkspace.connectWorkspace(workspaceId));
        return createSession(workspaceId);
      }
      function createSession(workspaceId) {
        const sessions = hostService("sessions");
        if (!sessions || typeof sessions.create !== "function") return Promise.reject(new Error("会话服务尚未就绪，请重启页面后重试"));
        return Promise.resolve(sessions.create({ workspaceId: workspaceId }));
      }
      function openSession(sessionId) {
        if (yxHost.openSession) { yxHost.openSession(sessionId); return; }
        const sessions = hostService("sessions");
        if (sessions && typeof sessions.open === "function") sessions.open(sessionId);
      }

      function runHandleDefect(item, mode) {
        const account = selectedAccount();
        const binding = account && account.workspace || null;
        if (!binding || !binding.id) return yxToast("当前项目尚未绑定 DSH 工作区，请先到设置页绑定", true);
        if (!handleConversation()) return yxToast("会话服务尚未就绪，请重启页面后重试", true);
        setBusy(main, true);
        let imagesSkipped = false;
        yxRpc("defect.get", rpcArgs({ defectId: item.id }))
          .then((detail) => buildHandlePayload(detail))
          .then((payload) => {
            const send = mode === "draft" ? sendHandleDraft(binding.id, payload) : sendHandleImmediate(binding.id, payload);
            return Promise.resolve(send).then((skipped) => { imagesSkipped = Boolean(skipped); });
          })
          .then(() => {
            const note = imagesSkipped ? "（宿主不支持带入图片，仅带入文字）" : "";
            yxToast(mode === "draft" ? "草稿已填入绑定工作区的会话，确认后手动发送" + note : "缺陷已发送到绑定工作区的新会话" + note);
          })
          .catch((error) => { yxToast(error instanceof Error ? error.message : String(error), true); })
          .finally(() => { setBusy(main, false); });
      }

      // 拉取缺陷详情里的图片（宿主侧转 base64），单张失败只跳过不阻塞整体。
      function buildHandlePayload(detail) {
        const item = detail && detail.defect || {};
        const text = buildHandleText(detail);
        const candidates = imageCandidates(detail && detail.attachments);
        if (!candidates.length) return Promise.resolve({ text: text, images: [] });
        return Promise.all(candidates.map((file) => {
          return yxRpc("defect.attachment.data", rpcArgs({ defectId: item.id, fileId: file.fileId }))
            .then((result) => {
              if (!result || !result.data || !result.mediaType) return null;
              return { name: result.fileName || file.fileName || "图片", mediaType: result.mediaType, data: result.data };
            })
            .catch(() => null);
        })).then((images) => ({ text: text, images: images.filter(Boolean) }));
      }

      // 把图片注册为会话草稿附件。当前宿主：conversation.createDrafts(sessionId, files) → 输入框 addAttachments(ids)；
      // 兼容旧接口 createDraftImages / addImages。宿主没有草稿附件能力时返回 unsupported，调用方提示「仅带入文字」。
      function createDraftAttachments(conversation, sessionId, payload) {
        if (!payload.images.length) return null;
        const files = payload.images.map(base64ToFile);
        let registered = null;
        try {
          if (typeof conversation.createDrafts === "function") registered = conversation.createDrafts(sessionId, files);
          else if (typeof conversation.createDraftImages === "function") registered = conversation.createDraftImages(files);
        } catch (error) { registered = null; }
        if (!registered || !registered.length) return { unsupported: true, ids: [], release: () => {} };
        return {
          ids: registered.map((entry) => entry.id).filter(Boolean),
          release: () => {
            try {
              if (typeof conversation.releaseDraftAttachments === "function") conversation.releaseDraftAttachments(registered);
              else if (typeof conversation.releaseDraftImages === "function") conversation.releaseDraftImages(registered);
            } catch (error) { /* ignore */ }
          }
        };
      }
      function addDraftImages(shell, draft) {
        if (!draft || !draft.ids || !draft.ids.length) return true;
        if (typeof shell.addAttachments === "function") return Boolean(shell.addAttachments(draft.ids));
        if (typeof shell.addImages === "function") return Boolean(shell.addImages(draft.ids));
        return false;
      }

      // 草稿：复用工作区当前空白会话（无空白会话时新建），把图片与文本放进输入框，不发送。返回是否跳过了图片。
      function sendHandleDraft(workspaceId, payload) {
        const conversation = handleConversation();
        const sessions = hostService("sessions");
        return connectWorkspace(workspaceId).then((sessionId) => {
          const shell = sessionInput(conversation, sessionId);
          const summary = sessions && sessions.list && typeof sessions.list.getSnapshot === "function" ? sessions.list.getSnapshot() : null;
          const record = summary && summary.byId ? summary.byId[sessionId] : null;
          const isBlank = !record || Boolean(record.blank);
          const hasDraft = Boolean(shell && shell.snapshot && String(shell.snapshot.draft || "").trim());
          if (!shell || hasDraft || !isBlank) {
            return createSession(workspaceId).then((freshId) => ({ sessionId: freshId, shell: sessionInput(conversation, freshId) }));
          }
          return { sessionId: sessionId, shell: shell };
        }).then((target) => {
          if (!target.shell) throw new Error("会话输入框尚未就绪，请重试");
          const draft = createDraftAttachments(conversation, target.sessionId, payload);
          let attached = true;
          if (draft && draft.ids.length) {
            attached = addDraftImages(target.shell, draft);
            if (!attached) draft.release();
          }
          target.shell.setDraft(payload.text);
          openSession(target.sessionId);
          return Boolean(draft && (draft.unsupported || !attached));
        });
      }

      // 立即处理：新建会话并直接发送（文本 + base64 图片），随后切换到该会话。
      function sendHandleImmediate(workspaceId, payload) {
        return createSession(workspaceId).then((sessionId) => {
          const sessions = hostService("sessions");
          const binding = sessions && typeof sessions.binding === "function" ? sessions.binding(sessionId) : null;
          const session = binding && binding.session;
          if (!session || typeof session.prompt !== "function") throw new Error("新会话尚未就绪，请重试");
          const content = payload.images.map((image) => ({ type: "image", mediaType: image.mediaType, data: image.data, name: image.name }));
          content.push({ type: "text", text: payload.text });
          return Promise.resolve(session.prompt(content, "queue")).then((result) => {
            if (!result || result.ok === false) {
              const detail = result && result.error ? result.error.code + ": " + result.error.message : "未知错误";
              throw new Error("发送失败：" + detail);
            }
            openSession(sessionId);
            return false;
          });
        });
      }

      function openNotifiedDefects(items) {
        var values = (items || []).filter(function (item) { return item && item.id; });
        return loadState().then(function () {
          setTab("defects");
          if (!values.length) return;
          openDefect(values[0]);
          if (values.length > 1) yxToast("本次新增 " + values.length + " 个缺陷，当前打开第一条");
        }).catch(function (error) {
          yxToast(error instanceof Error ? error.message : String(error), true);
        });
      }

      function renderDefectDetail(dialog, detail) {
        dialog.body.textContent = "";
        var item = detail.defect;
        var title = yxNode("div", "yx-detail-title");
        title.append(yxNode("span", "yx-badge", item.serialNumber || "缺陷"), yxNode("h2", "", item.subject || "未命名缺陷"));
        dialog.body.append(title);
        var statusRow = yxNode("div", "yx-status-row");
        var select = yxNode("select", "yx-select");
        (detail.statuses || []).forEach(function (status) {
          var option = yxNode("option", "", status.name); option.value = status.id; option.selected = status.id === item.statusId; select.append(option);
        });
        if (!detail.statuses || !detail.statuses.length) { var current = yxNode("option", "", item.statusName || "未知状态"); current.value = item.statusId || ""; select.append(current); select.disabled = true; }
        applyDefectStatusTone(select, item.statusName);
        select.addEventListener("change", function () {
          var statusId = select.value;
          if (!statusId || statusId === item.statusId) return;
          var previousStatusId = item.statusId;
          applyDefectStatusTone(select, selectedOptionText(select));
          select.disabled = true;
          yxRpc("defect.status.update", rpcArgs({ defectId: item.id, statusId: statusId })).then(function (updated) {
            detail.defect = updated; item = updated;
            applyDefectStatusTone(select, updated.statusName);
            syncDetailActions();
            var listed = state.defects.items.find(function (entry) { return entry.id === updated.id; });
            if (listed) Object.assign(listed, updated);
            yxToast("缺陷状态已更新");
            reloadDefectsSoon();
          }).catch(function (error) {
            select.value = previousStatusId || "";
            applyDefectStatusTone(select, item.statusName);
            yxToast(error.message, true);
          }).finally(function () {
            select.disabled = !detail.statuses || !detail.statuses.length;
          });
        });
        function fillDetailAssignee(assigneeSelect) {
          var entries = state.defectMembers.slice();
          if (item.assignedToId && !entries.some(function (entry) { return entry.id === item.assignedToId; })) {
            entries.unshift({ id: item.assignedToId, name: item.assignedToName || item.assignedToId });
          }
          assigneeSelect.textContent = "";
          if (!entries.length) {
            var none = yxNode("option", "", "未分配");
            none.value = "";
            assigneeSelect.append(none);
          } else {
            entries.forEach(function (entry) { var option = yxNode("option", "", entry.name); option.value = entry.id; assigneeSelect.append(option); });
          }
          if (!item.assignedToId) {
            var unassigned = yxNode("option", "", "未分配");
            unassigned.value = "";
            assigneeSelect.insertBefore(unassigned, assigneeSelect.firstChild);
          }
          assigneeSelect.value = item.assignedToId || "";
        }
        function loadDetailMembers(assigneeSelect) {
          if (state.defectMembersLoading) return;
          if (state.defectMembersScope === projectScope() && state.defectMembers.length) return;
          state.defectMembersLoading = true;
          yxRpc("defect.members", rpcArgs({})).then(function (members) {
            state.defectMembers = members || [];
            state.defectMembersScope = projectScope();
            mergeDefectOptions([], [], state.defectMembers);
            fillDetailAssignee(assigneeSelect);
          }).catch(function (error) { yxToast(error.message, true); }).finally(function () {
            state.defectMembersLoading = false;
          });
        }
        var assigneeSelect = yxNode("select", "yx-select");
        assigneeSelect.setAttribute("aria-label", "修改 " + (item.serialNumber || "缺陷") + " 负责人");
        fillDetailAssignee(assigneeSelect);
        assigneeSelect.addEventListener("pointerdown", function () { loadDetailMembers(assigneeSelect); });
        assigneeSelect.addEventListener("focus", function () { loadDetailMembers(assigneeSelect); });
        assigneeSelect.addEventListener("change", function () {
          var assignedToId = assigneeSelect.value;
          if (!assignedToId || assignedToId === item.assignedToId || state.defectMembersLoading) return;
          assigneeSelect.disabled = true;
          yxRpc("defect.assignee.update", rpcArgs({ defectId: item.id, assignedToId: assignedToId })).then(function (updated) {
            detail.defect = updated; item = updated;
            mergeDefectOptions([updated], []);
            fillDetailAssignee(assigneeSelect);
            syncMetaValues();
            var listed = state.defects.items.find(function (entry) { return entry.id === updated.id; });
            if (listed) Object.assign(listed, updated);
            yxToast("负责人已更新为" + (updated.assignedToName || updated.assignedToId));
            reloadDefectsSoon();
          }).catch(function (error) {
            fillDetailAssignee(assigneeSelect);
            yxToast(error.message, true);
          }).finally(function () { assigneeSelect.disabled = false; });
        });
        // 详情行内直达处理：与列表一致，仅待确认/再次打开显示，随状态下拉修改同步显隐；
        // 点击后关闭详情再执行，与原弹窗流程一致。
        var detailActions = yxNode("div", "yx-actions yx-status-row-actions");
        var detailDraft = yxButton("草稿", "ai", function () { dialog.close(); runHandleDefect(item, "draft"); });
        var detailHandle = yxButton("处理", "ai", function () { dialog.close(); runHandleDefect(item, "immediate"); });
        detailActions.append(detailDraft, detailHandle);
        function syncDetailActions() {
          var allowed = defectHandleAllowed(item.statusName);
          detailDraft.classList.toggle("dps-hidden", !allowed);
          detailHandle.classList.toggle("dps-hidden", !allowed);
        }
        syncDetailActions();
        statusRow.append(yxField("状态", select), yxField("负责人", assigneeSelect), detailActions);
        dialog.body.append(statusRow);
        var meta = yxNode("div", "yx-meta");
        var metaSpans = {};
        [["创建人", item.creatorName], ["最近修改人", item.modifierName], ["迭代", item.sprintName], ["优先级", item.priority || item.severity], ["更新时间", formatDate(item.gmtModified)]].forEach(function (pair) {
          var box = yxNode("div");
          var valueSpan = yxNode("span", "", pair[1] || "-");
          box.append(yxNode("small", "", pair[0]), valueSpan);
          meta.append(box);
          metaSpans[pair[0]] = valueSpan;
        });
        function syncMetaValues() {
          metaSpans["创建人"].textContent = item.creatorName || "-";
          metaSpans["最近修改人"].textContent = item.modifierName || "-";
          metaSpans["迭代"].textContent = item.sprintName || "-";
          metaSpans["优先级"].textContent = item.priority || item.severity || "-";
          metaSpans["更新时间"].textContent = formatDate(item.gmtModified);
        }
        dialog.body.append(meta);
        if (detail.warning) dialog.body.append(yxNode("div", "yx-note", detail.warning));
        dialog.body.append(yxNode("h3", "", "描述"));
        var rich = yxNode("div", "yx-rich"); renderRich(rich, detail.description || "", detail.descriptionFormat || "RICHTEXT", detail.attachments || [], item.id, callRpc); dialog.body.append(rich);
        if (detail.attachments && detail.attachments.length) {
          dialog.body.append(yxNode("h3", "", "附件"));
          // 图片附件以小缩略图横向排列（过多自动换行），其余文件保持行式列表。
          var imageFiles = detail.attachments.filter(function (file) { return fileImageMediaType(file); });
          var otherFiles = detail.attachments.filter(function (file) { return !fileImageMediaType(file); });
          if (imageFiles.length) {
            var thumbStrip = yxNode("div", "yx-attachment-strip");
            imageFiles.forEach(function (file) { thumbStrip.append(attachmentThumb(item, file)); });
            dialog.body.append(thumbStrip);
          }
          if (otherFiles.length) {
            var files = yxNode("div", "yx-attachments");
            otherFiles.forEach(function (file) { files.append(attachmentRow(item, file)); });
            dialog.body.append(files);
          }
        }
        var commentCount = detail.comments && detail.comments.length || 0;
        dialog.body.append(yxNode("h3", "", "评论（" + commentCount + "）"));
        var compose = yxNode("div", "yx-comment-compose");
        var commentInput = yxInput("textarea", "输入评论内容，Ctrl/Command + Enter 快速提交", "");
        commentInput.maxLength = 10000;
        var publish = yxButton("发布评论", "primary");
        function submitComment() {
          var content = commentInput.value.trim();
          if (!content) return yxToast("请输入评论内容", true);
          commentInput.disabled = true;
          publish.disabled = true;
          publish.textContent = "发布中…";
          yxRpc("defect.comment.create", rpcArgs({ defectId: item.id, content: content })).then(function () {
            commentInput.value = "";
            yxToast("评论已发布");
            return yxRpc("defect.get", rpcArgs({ defectId: item.id })).then(function (refreshed) {
              renderDefectDetail(dialog, refreshed);
            }).catch(function () {
              yxToast("评论已发布，但列表刷新失败，请重新打开缺陷详情", true);
            });
          }).catch(function (error) {
            yxToast(error.message, true);
          }).finally(function () {
            commentInput.disabled = false;
            publish.disabled = false;
            publish.textContent = "发布评论";
          });
        }
        publish.addEventListener("click", submitComment);
        commentInput.addEventListener("keydown", function (event) {
          if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
            event.preventDefault();
            submitComment();
          }
        });
        var composeActions = yxNode("div", "yx-comment-compose-actions");
        composeActions.append(yxNode("span", "", "将以当前云效账号身份发布 · 最多 10000 字"), publish);
        compose.append(commentInput, composeActions);
        dialog.body.append(compose);
        if (commentCount) {
          var comments = yxNode("div", "yx-comments");
          detail.comments.forEach(function (comment) {
            var card = yxNode("div", "yx-comment");
            var head = yxNode("div", "yx-comment-head"); head.append(yxNode("strong", "", comment.userName || "匿名"), yxNode("span", "", formatDate(comment.gmtCreate)));
            var content = yxNode("div", "yx-rich"); renderRich(content, comment.content || "", comment.contentFormat || "RICHTEXT", detail.attachments || [], item.id, callRpc);
            card.append(head, content); comments.append(card);
          });
          dialog.body.append(comments);
        } else dialog.body.append(empty("暂无评论", "发布第一条评论。"));
        dialog.foot.textContent = ""; dialog.foot.append(yxButton("关闭", "", dialog.close));
      }

      // 图片附件缩略图：小尺寸横向排列，点击进入全屏预览；
      // 直链过期时加载失败自动换取新地址重试一次。
      function attachmentThumb(defect, file) {
        var tile = yxNode("div", "yx-attachment-thumb");
        var img = yxNode("img");
        var snapshotUrl = safeUrl(file.url, true);
        if (snapshotUrl) img.src = snapshotUrl;
        img.alt = file.fileName || "图片";
        img.loading = "lazy";
        img.addEventListener("click", function () { previewDefectAttachment(defect, file); });
        img.addEventListener("error", function () {
          if (!defect.id || !file.fileId || tile.dataset.refreshed) return;
          tile.dataset.refreshed = "1";
          callRpc("defect.attachment.link", { defectId: defect.id, fileId: file.fileId }).then(function (result) {
            var url = safeUrl(result && result.url, true);
            if (url) img.src = url;
          }).catch(function () {});
        });
        var size = formatBytes(file.size);
        var name = yxNode("span", "yx-attachment-thumb-name", file.fileName || "图片");
        name.title = (file.fileName || "图片") + (size ? "（" + size + "）" : "");
        tile.append(img, name);
        return tile;
      }

      // 云效附件直链具有时效性：点击时实时换取新地址，失败再退回详情里的快照地址。
      function attachmentRow(defect, file) {
        var row = yxNode("div", "yx-attachment");
        var size = formatBytes(file.size);
        var label = yxNode("span", "yx-attachment-name", file.fileName || "附件");
        label.title = (file.fileName || "附件") + (size ? "（" + size + "）" : "");
        row.append(label);
        if (size) row.append(yxNode("span", "yx-attachment-size", size));
        if (fileImageMediaType(file)) row.append(yxButton("预览", "yx-btn-sm", function () { previewDefectAttachment(defect, file); }));
        row.append(yxButton("打开", "yx-btn-sm", function () { openAttachment(defect, file, "open"); }));
        row.append(yxButton("下载", "yx-btn-sm", function () { openAttachment(defect, file, "download"); }));
        return row;
      }

      function openAttachment(defect, file, mode) {
        var fallback = safeUrl(file.url);
        function use(url) {
          if (mode === "download") downloadFile(url, file.fileName);
          else window.open(url, "_blank", "noopener");
        }
        if (!file.fileId) {
          if (fallback) use(fallback);
          else yxToast("该附件缺少下载地址", true);
          return;
        }
        yxRpc("defect.attachment.link", rpcArgs({ defectId: defect.id, fileId: file.fileId })).then(function (result) {
          var url = safeUrl(result && result.url);
          if (!url) throw new Error("云效未返回可用的附件下载地址");
          use(url);
        }).catch(function (error) {
          if (fallback) { use(fallback); return; }
          yxToast(error instanceof Error ? error.message : String(error), true);
        });
      }

      // 图片附件在插件内预览（不依赖外部浏览器）；预览层自带过期重试。
      function previewDefectAttachment(defect, file) {
        var fallback = safeUrl(file.url, true);
        function use(url) {
          openImagePreview({ url: url, name: file.fileName || "图片", defectId: defect.id, fileId: file.fileId, callRpc: callRpc });
        }
        if (!file.fileId) {
          if (fallback) use(fallback);
          else yxToast("该附件缺少下载地址", true);
          return;
        }
        yxRpc("defect.attachment.link", rpcArgs({ defectId: defect.id, fileId: file.fileId })).then(function (result) {
          var url = safeUrl(result && result.url, true);
          if (!url) throw new Error("云效未返回可用的附件下载地址");
          use(url);
        }).catch(function (error) {
          if (fallback) { use(fallback); return; }
          yxToast(error instanceof Error ? error.message : String(error), true);
        });
      }

      // 云效「流水线」页：统计条 + 关键词筛选 + 流水线卡片 + 分页（详情/运行弹窗仍走 openPipeline/openRunPipeline）。
      function YxPipelineCard({ item }) {
        var kind = statusClass(item.status);
        return h("article", {
          className: "yx-record yx-record-clickable yx-pipeline-card" + (kind ? " tone-" + kind : ""),
          onClick: function (event) {
            if (event.target.closest("button")) return;
            openPipeline(item);
          }
        },
          h("div", { className: "yx-record-head" },
            h("span", { className: "dps-badge" }, trText("#" + item.id)),
            h("span", { className: "dps-badge" + (kind ? " " + kind : "") }, trText(item.status || "暂无运行"))
          ),
          h("button", {
            type: "button", className: "yx-link yx-record-title", title: item.name || "未命名流水线",
            onClick: function () { openPipeline(item); }
          }, trText(item.name || "未命名流水线")),
          h("div", { className: "yx-record-foot" },
            h("span", { className: "dps-muted", title: "更新 " + formatDate(item.updateTime) }, trText("更新 " + shortDateTime(item.updateTime))),
            h("div", { className: "yx-actions" },
              h(YxButton, { text: "详情", onClick: function () { openPipeline(item); } }),
              h(YxButton, { text: "运行", cls: "primary", onClick: function () { openRunPipeline(item); } })
            )
          )
        );
      }
      function YxPipelineGrid({ items }) {
        return h("div", { className: "yx-record-list yx-pipeline-grid" },
          items.map(function (item, index) { return h(YxPipelineCard, { key: item.id || index, item: item }); })
        );
      }
      function YxPipelinesPage() {
        var [keyword, setKeyword] = React.useState(state.pipelineKeyword || "");
        var account = selectedAccount();
        var project = selectedProject();
        if (!account || !project) return h(YxRequirementCard, { account: account, project: project });
        var items = state.pipelines.items || [];
        // 统计条：总数取服务端，运行状态计数来自当前页。
        var counts = { ok: 0, run: 0, fail: 0, other: 0 };
        items.forEach(function (item) {
          var kind = statusClass(item.status);
          if (kind === "ok") counts.ok++;
          else if (kind === "run") counts.run++;
          else if (kind === "fail") counts.fail++;
          else counts.other++;
        });
        function searchPipelines() {
          state.pipelineKeyword = keyword.trim();
          state.pipelines.page = 1;
          loadPipelines();
        }
        function clearPipelines() {
          if (!state.pipelineKeyword && !keyword) return;
          state.pipelineKeyword = "";
          setKeyword("");
          state.pipelines.page = 1;
          loadPipelines();
        }
        function onPage(next) { state.pipelines.page = next; loadPipelines(); }
        var filters = h("div", { className: "yx-pipeline-filters" },
          h(YxField, { label: "关键词" },
            h("input", {
              className: "dps-input", type: "text", placeholder: "流水线名称", "aria-label": "按名称搜索流水线",
              value: keyword,
              onChange: function (event) { setKeyword(event.target.value); },
              onKeyDown: function (event) { if (event.key === "Enter") searchPipelines(); }
            })
          ),
          h(YxButton, { text: "查询", cls: "primary", onClick: searchPipelines }),
          h(YxButton, { text: "清空", onClick: clearPipelines })
        );
        return h("section", { className: "yx-section" },
          h("div", { className: "dps-stats yx-stats" },
            h(YxStatTile, { label: "全部流水线", value: state.pipelines.total || items.length, hint: "本页 " + items.length + " 条" }),
            h(YxStatTile, { label: "最近成功", tone: "ok", value: counts.ok, hint: "本页计数" }),
            h(YxStatTile, { label: "运行中", tone: "run", value: counts.run, hint: "本页计数" }),
            h(YxStatTile, { label: "最近失败", tone: "fail", value: counts.fail, hint: "本页计数" }),
            h(YxStatTile, { label: "暂无运行", value: counts.other, hint: "本页计数" })
          ),
          h("div", { className: "dps-card" },
            h("div", { className: "yx-list-toolbar" },
              filters,
              h(YxPager, { pageData: state.pipelines, onPage: onPage })
            ),
            state.pipelines.stale ? h("div", { className: "dps-callout warn" }, trText("云效暂时不可用，当前为 " + formatDate(state.pipelines.cachedAt) + " 的缓存。")) : null,
            !items.length
              ? h(YxEmpty, { title: "暂无流水线", detail: "当前账号在该组织中可能没有流水线权限。" })
              : h(YxPipelineGrid, { items: items }),
            h(YxPager, { pageData: state.pipelines, onPage: onPage })
          )
        );
      }
      function renderPipelines() {
        mountYxReact(main, h(YxPipelinesPage));
        if (headSlot) mountYxReact(headSlot, h(YxPageHead, {
          title: "流水线",
          desc: "组织级列表，可查看代码源、运行记录和任务日志，并手动触发运行。",
          actions: [h(YxButton, { key: "refresh", text: "刷新", onClick: loadPipelines })]
        }));
      }

      function loadPipelines() {
        if (!selectedProject()) return render();
        applyAdaptivePageSize("pipelines");
        setBusy(main, true);
        yxRpc("pipelines.list", rpcArgs({ page: state.pipelines.page, pageSize: state.pipelines.pageSize, keyword: state.pipelineKeyword })).then(function (result) {
          state.pipelines = result; render();
        }).catch(function (error) { yxToast(error.message, true); }).finally(function () { setBusy(main, false); });
      }

      function openPipeline(item) {
        var dialog = yxModal("流水线详情", true); dialog.body.append(empty("正在读取", item.name));
        Promise.all([
          yxRpc("pipeline.get", rpcArgs({ pipelineId: item.id })),
          yxRpc("pipeline.runs", rpcArgs({ pipelineId: item.id, page: 1, pageSize: 10 }))
        ]).then(function (values) { renderPipelineDetail(dialog, values[0], values[1]); })
          .catch(function (error) { dialog.body.textContent = ""; dialog.body.append(empty("读取失败", error.message)); });
      }

      function renderPipelineDetail(dialog, detail, runs) {
        dialog.body.textContent = "";
        var p = detail.pipeline;
        var heading = yxNode("div", "yx-title"); var copy = yxNode("div"); copy.append(yxNode("h2", "", p.name), yxNode("p", "", "ID " + p.id + (detail.envName ? " · " + detail.envName : "")));
        heading.append(copy, yxButton("运行流水线", "primary", function () { openRunPipeline(p); })); dialog.body.append(heading);
        if (detail.sources && detail.sources.length) {
          dialog.body.append(yxNode("h3", "", "代码源"));
          var sources = yxNode("div", "yx-meta"); detail.sources.forEach(function (source) { var box = yxNode("div"); box.append(yxNode("small", "", source.type || "代码源"), yxNode("strong", "", source.name), yxNode("div", "yx-muted", source.defaultBranch || source.repo || "-")); sources.append(box); }); dialog.body.append(sources);
        }
        dialog.body.append(yxNode("h3", "", "最近运行"));
        if (!runs.items || !runs.items.length) dialog.body.append(empty("暂无运行记录", ""));
        else {
          var runList = yxNode("div", "yx-record-list");
          runs.items.forEach(function (run) {
            var card = yxNode("article", "yx-record");
            var head = yxNode("div", "yx-record-head");
            head.append(yxNode("strong", "", "运行 #" + run.pipelineRunId), yxNode("span", "yx-badge " + statusClass(run.status), run.status || "-"));
            var meta = yxNode("div", "yx-record-meta");
            meta.append(yxNode("span", "", "开始 " + formatDate(run.startTime)), yxNode("span", "", "结束 " + formatDate(run.endTime)));
            var foot = yxNode("div", "yx-record-foot");
            foot.append(yxNode("span", "yx-muted", triggerLabel(run.triggerMode)), yxButton("查看运行", "", function () { openPipelineRun(p, run); }));
            card.append(head, meta, foot); runList.append(card);
          });
          dialog.body.append(runList);
        }
        dialog.foot.textContent = ""; dialog.foot.append(yxButton("关闭", "", dialog.close));
      }

      // 运行弹窗立即渲染：先给出备注与“确认运行”，分支读取成功后补充代码源控件，
      // 读取失败也不阻塞——可直接用流水线默认配置运行，或手动填写分支。
      function openRunPipeline(pipeline) {
        var dialog = yxModal("运行流水线：" + pipeline.name, true);
        var form = yxNode("div", "yx-form");
        var statusNote = yxNode("div", "yx-note", "正在读取代码源与分支…");
        var sourceFields = [];
        var manualBranchInput = null;
        var commentInput = yxInput("textarea", "可选，填写本次运行备注");
        var commentField = yxField("运行备注", commentInput);
        form.append(commentField);
        dialog.body.append(statusNote, form);
        function confirmRun(event) {
          var runningBranches = {}; var branchModeBranches = []; var missingRepo = [];
          sourceFields.forEach(function (entry) {
            if (entry.source.isBranchMode) {
              if (entry.control.multiple) {
                Array.from(entry.control.selectedOptions).forEach(function (option) { var value = option.value.trim(); if (value) branchModeBranches.push(value); });
              } else {
                var manual = entry.control.value.trim();
                if (manual) branchModeBranches.push(manual);
              }
              return;
            }
            var value = entry.control.value.trim();
            if (!value) return;
            if (entry.source.repo) runningBranches[entry.source.repo] = value;
            else missingRepo.push(entry.source.name || "代码源");
          });
          if (manualBranchInput) { var manualValue = manualBranchInput.value.trim(); if (manualValue) branchModeBranches.push(manualValue); }
          if (missingRepo.length) yxToast("这些代码源未识别到仓库地址，本次运行将使用流水线默认分支：" + missingRepo.join("、"), true);
          var submit = event.currentTarget; submit.disabled = true;
          yxRpc("pipeline.run.create", rpcArgs({ pipelineId: pipeline.id, branchModeBranches: branchModeBranches, runningBranches: runningBranches, comment: commentInput.value })).then(function (result) {
            dialog.close(); yxToast("流水线已开始运行，实例 #" + result.pipelineRunId); loadPipelines();
          }).catch(function (error) { yxToast(error.message, true); }).finally(function () { submit.disabled = false; });
        }
        dialog.foot.textContent = ""; dialog.foot.append(yxButton("取消", "", dialog.close), yxButton("确认运行", "primary", confirmRun));
        yxRpc("pipeline.branches", rpcArgs({ pipelineId: pipeline.id })).then(function (sources) {
          statusNote.remove();
          (sources || []).forEach(function (source) {
            var branches = Array.from(new Set([source.defaultBranch].concat(source.branches || []).filter(Boolean)));
            var datalist = yxNode("datalist");
            datalist.id = "yx-branch-list-" + (++branchDatalistSeq);
            branches.forEach(function (branch) { var option = yxNode("option", "", branch); option.value = branch; datalist.append(option); });
            form.insertBefore(datalist, commentField);
            var control;
            var sourceField;
            if (source.isBranchMode && branches.length) {
              control = yxNode("select", "yx-select");
              control.multiple = true;
              control.size = Math.min(5, Math.max(3, branches.length));
              branches.forEach(function (branch) { var option = yxNode("option", "", branch); option.value = branch; option.selected = branch === source.defaultBranch; control.append(option); });
              control.setAttribute("aria-label", source.name + "运行分支");
              sourceField = yxField(source.name + " · 运行分支（可多选）", control);
              form.insertBefore(sourceField, commentField);
              var customInput = yxInput("text", "列表里没有？手动输入分支名称", "");
              customInput.setAttribute("list", datalist.id);
              var addButton = yxButton("添加分支", "", function () {
                var name = customInput.value.trim();
                if (!name) return;
                var option = Array.from(control.options).find(function (item) { return item.value === name; });
                if (!option) { option = yxNode("option", "", name); option.value = name; control.append(option); }
                option.selected = true;
                customInput.value = "";
              });
              var customRow = yxNode("div", "yx-status-row");
              customRow.append(yxField("手动添加分支", customInput), addButton);
              form.insertBefore(customRow, commentField);
            } else {
              control = yxInput("text", "留空使用流水线默认分支", source.defaultBranch || "");
              control.setAttribute("list", datalist.id);
              control.setAttribute("aria-label", source.name + "运行分支");
              sourceField = yxField(source.name + (source.isBranchMode ? " · 运行分支（手动输入）" : " · 运行分支"), control);
              form.insertBefore(sourceField, commentField);
            }
            if (source.warning) form.insertBefore(yxNode("div", "yx-note", source.warning), commentField);
            sourceFields.push({ source: source, control: control });
          });
          if (!sourceFields.length) form.insertBefore(empty("没有可配置的代码源", "将使用流水线默认配置运行。"), commentField);
        }).catch(function (error) {
          statusNote.textContent = "代码源与分支读取失败：" + error.message + "。可直接用流水线默认配置运行，或在下方手动填写分支。";
          manualBranchInput = yxInput("text", "留空使用流水线默认分支", "");
          form.insertBefore(yxField("运行分支（手动输入，可选）", manualBranchInput), commentField);
        });
      }

      function openPipelineRun(pipeline, run) {
        var dialog = yxModal("运行 #" + run.pipelineRunId, true); dialog.body.append(empty("正在读取运行详情", pipeline.name));
        yxRpc("pipeline.run.get", rpcArgs({ pipelineId: pipeline.id, pipelineRunId: run.pipelineRunId })).then(function (detail) {
          dialog.body.textContent = "";
          var title = yxNode("div", "yx-detail-title"); title.append(yxNode("span", "yx-badge " + statusClass(detail.status), detail.status || "未知"), yxNode("h2", "", pipeline.name + " · #" + detail.pipelineRunId)); dialog.body.append(title);
          var meta = yxNode("div", "yx-meta"); [["开始", formatDate(detail.startTime)], ["结束", formatDate(detail.endTime)], ["触发方式", triggerLabel(detail.triggerMode)]].forEach(function (pair) { var box = yxNode("div"); box.append(yxNode("small", "", pair[0]), yxNode("span", "", pair[1])); meta.append(box); }); dialog.body.append(meta);
          dialog.body.append(yxNode("h3", "", "阶段与任务"));
          var stages = flattenStages(detail.stages || []);
          if (!stages.length) dialog.body.append(empty("未返回阶段信息", ""));
          stages.forEach(function (stage) {
            var row = yxNode("div", "yx-stage"); row.append(yxNode("span", "yx-dot " + String(stage.status || "").toUpperCase()), yxNode("span", "", (stage.level ? "  ".repeat(stage.level) : "") + (stage.name || "未命名任务")));
            var action = yxNode("div", "yx-actions"); action.append(yxNode("span", "yx-badge " + statusClass(stage.status), stage.status || "-"));
            if (stage.jobId) action.append(yxButton("日志", "", function () { openJobLog(pipeline.id, detail.pipelineRunId, stage.jobId, stage.name); })); row.append(action); dialog.body.append(row);
          });
          if (detail.globalParams && detail.globalParams.length) {
            dialog.body.append(yxNode("h3", "", "运行参数")); var pre = yxNode("pre", "yx-log", JSON.stringify(detail.globalParams, null, 2)); dialog.body.append(pre);
          }
          dialog.foot.textContent = ""; dialog.foot.append(yxButton("关闭", "", dialog.close));
        }).catch(function (error) { dialog.body.textContent = ""; dialog.body.append(empty("读取失败", error.message)); });
      }

      function openJobLog(pipelineId, runId, jobId, title) {
        var dialog = yxModal((title || "任务") + " · 日志", true); var pre = yxNode("pre", "yx-log", "正在读取…"); dialog.body.append(pre);
        yxRpc("pipeline.log", rpcArgs({ pipelineId: pipelineId, pipelineRunId: runId, jobId: jobId })).then(function (value) { pre.textContent = value.content || "日志为空"; }).catch(function (error) { pre.textContent = error.message; });
        dialog.foot.append(yxButton("关闭", "", dialog.close));
      }

      function triggerLabel(mode) {
        return ({ 1: "手动", 2: "定时", 3: "代码提交", 5: "流水线", 6: "Webhook" })[mode] || "-";
      }

      function flattenStages(stages) {
        var result = [];
        function visit(item, level) {
          if (!item || typeof item !== "object") return;
          var isJob = Boolean(item.jobId) || String(item.type || item.nodeType || "").toUpperCase() === "JOB";
          var jobId = item.jobId || (isJob ? item.id : "");
          result.push({ name: item.name || item.stageName || item.jobName || item.displayName, status: item.status, jobId: jobId, level: level });
          ["jobs", "children", "stages", "stageGroup"].forEach(function (key) { if (Array.isArray(item[key])) item[key].forEach(function (child) { visit(child, level + 1); }); });
        }
        stages.forEach(function (item) { visit(item, 0); }); return result;
      }

      // —— 概览：聚合待办与各域状态，作为打开工作台的默认落点 ——————————————————
      function loadDashboard() {
        if (!selectedProject()) { state.dashboard.loaded = true; render(); return; }
        var refresh = Promise.all([
          yxRpc("defect.notification.scan", rpcArgs({})).catch(function () { return null; }),
          yxRpc("pipelines.list", rpcArgs({ page: 1, pageSize: 20 })).catch(function () { return null; }),
          loadFlows().catch(function () { return null; }),
          yxRpc("policies.list", {}).then(function (result) {
            state.policies.items = result.items || [];
            state.policies.loaded = true;
            return state.policies.items;
          }).catch(function () { return null; })
        ]).then(function (values) {
          state.dashboard = { loaded: true, scan: values[0], pipelines: values[1] };
          render();
        });
        return refresh;
      }

      // 概览（dashboard）：统计条 + 待处理缺陷卡（YxDefectTable）+ 流程编排卡。
      function YxFlowCard({ flow }) {
        var lastRun = flow.runs && flow.runs[0];
        var runKind = !lastRun ? "" : lastRun.status === "成功" ? "ok" : lastRun.status === "失败" ? "fail" : "run";
        function openFlow() {
          var index = state.flows.items.indexOf(flow);
          if (index >= 0) { state.flows.active = index; state.flows.sel = ""; state.flows.selEdge = -1; }
          state.flows.sub = "canvas";
          setTab("flows");
        }
        return h("article", {
          className: "yx-record yx-record-clickable yx-tile-card" + (flow.on ? " tone-ok" : ""),
          onClick: function (event) { if (event.target.closest("button")) return; openFlow(); }
        },
          h("div", { className: "yx-record-head" },
            h("span", { className: "dps-badge" + (flow.on ? " ok" : "") }, trText(flow.on ? "已启用" : "未启用")),
            h("span", { className: "dps-badge" + (runKind ? " " + runKind : "") }, trText(lastRun ? lastRun.status : "未运行过"))
          ),
          h("button", {
            type: "button", className: "yx-link yx-record-title", title: flow.name || "未命名编排", onClick: openFlow
          }, trText(flow.name || "未命名编排")),
          h("div", { className: "yx-record-meta" },
            h("span", null, trText((flow.nodes || []).length + " 个节点")),
            flow.trg ? h("span", null, trText("触发：" + flow.trg)) : null,
            flow.autoRun ? h("span", null, trText("缺陷自动触发")) : null
          ),
          h("div", { className: "yx-record-foot" },
            h("span", { className: "dps-muted", title: lastRun ? formatDate(lastRun.startedAt) : undefined },
              trText(lastRun ? "最近运行 " + shortDateTime(lastRun.startedAt) : "尚未运行")),
            h("div", { className: "yx-actions" },
              h(YxButton, { text: "打开", onClick: openFlow })
            )
          )
        );
      }
      function YxFlowGrid({ items }) {
        return h("div", { className: "yx-record-list yx-tile-grid" },
          items.map(function (flow, index) { return h(YxFlowCard, { key: flow.id || index, flow: flow }); })
        );
      }
      function YxDashboardPage() {
        var account = selectedAccount();
        var project = selectedProject();
        var pending = state.dashboard.scan && Array.isArray(state.dashboard.scan.items) ? state.dashboard.scan.items : [];
        var pipelineItems = state.dashboard.pipelines && state.dashboard.pipelines.items || [];
        var pipelineTotal = state.dashboard.pipelines && state.dashboard.pipelines.total || pipelineItems.length;
        var failedPipelines = pipelineItems.filter(function (item) { return statusClass(item.status) === "fail"; }).length;
        var runningPipelines = pipelineItems.filter(function (item) { return statusClass(item.status) === "run"; }).length;
        var policiesEnabled = state.policies.items.filter(function (item) { return item.enabled; }).length;
        var binding = account && account.workspace || null;
        var previewDefects = pending.length
          ? h(YxDefectTable, { items: pending.slice(0, YX_PREVIEW_LIMIT) })
          : null;
        return h("section", { className: "yx-section" },
          // 统计条：与各列表页同款固定宽度方格小卡，点击直达对应页签。
          h("div", { className: "dps-stats yx-stats" },
            h(YxStatTile, {
              label: "待处理缺陷", tone: pending.length ? "pending" : "", value: pending.length,
              hint: pending.length ? "待确认 / 再次打开" : state.dashboard.scan ? "暂无待确认 / 再次打开" : "通知未开启或读取失败",
              onClick: function () { setTab("defects"); }
            }),
            h(YxStatTile, {
              label: "全部流水线", value: pipelineTotal, hint: "读取 " + pipelineItems.length + " 条",
              onClick: function () { setTab("pipelines"); }
            }),
            h(YxStatTile, {
              label: "运行中", tone: "run", value: runningPipelines, hint: "流水线",
              onClick: function () { setTab("pipelines"); }
            }),
            h(YxStatTile, {
              label: "最近失败", tone: failedPipelines ? "fail" : "", value: failedPipelines,
              hint: failedPipelines ? "可交给自愈编排" : "暂无失败运行",
              onClick: function () { setTab("pipelines"); }
            }),
            h(YxStatTile, {
              label: "启用的编排规则", tone: policiesEnabled ? "ok" : "", value: policiesEnabled,
              hint: state.policies.loaded ? "规则驱动缺陷自动处理" : "编排页可查看",
              onClick: function () { setTab("flows"); }
            }),
            h(YxStatTile, {
              label: "DSH 工作区", tone: binding ? "ok" : "", value: binding ? "已绑定" : "未绑定",
              hint: binding ? (binding.title || binding.id) : "绑定后可一键处理缺陷",
              onClick: function () { setTab("overview"); }
            })
          ),
          pending.length ? h("div", { className: "dps-card" },
            h("div", { className: "dps-card-head" },
              h("div", { className: "dps-card-title" },
                h("h3", null, trText("待处理缺陷")),
                h("small", null, trText("来自缺陷通知的最新检查 · 共 " + pending.length + " 条"))
              ),
              h(YxButton, { text: "查看全部", onClick: function () { setTab("defects"); } })
            ),
            previewDefects
          ) : null,
          h("div", { className: "dps-card" },
            h("div", { className: "dps-card-head" },
              h("div", { className: "dps-card-title" },
                h("h3", null, trText("流程编排")),
                h("small", null, trText(state.flows.items.length
                  ? "旧版画布 " + state.flows.items.length + " 条（只读） · 规则 " + policiesEnabled + " 条已启用"
                  : "在编排页配置处理规则"))
              ),
              h(YxButton, { text: "管理规则", cls: "primary", onClick: function () { setTab("flows"); } })
            ),
            !state.flows.items.length
              ? h(YxEmpty, { title: "没有旧版画布编排", detail: "在「编排」页用规则驱动缺陷自动处理。" })
              : h(YxFlowGrid, { items: state.flows.items.slice(0, YX_PREVIEW_LIMIT) })
          )
        );
      }
      function renderDashboard() {
        mountYxReact(main, h(YxDashboardPage));
        if (headSlot) {
          var account = selectedAccount();
          var project = selectedProject();
          mountYxReact(headSlot, h(YxPageHead, {
            title: "概览",
            desc: account && project ? account.name + " · " + project.name : "配置账号与项目后，这里会聚合待办与各域状态。",
            actions: [h(YxButton, { key: "refresh", text: "刷新", onClick: loadDashboard })]
          }));
        }
      }

      // —— 代码 Codeup：仓库列表 + 分支 / 合并请求 ————————————————————————————
      function loadCodeRepos() {
        if (!selectedProject()) { state.code.loaded = true; render(); return; }
        applyAdaptivePageSize("code");
        return yxRpc("code.repos.list", rpcArgs({ page: state.code.page, pageSize: state.code.pageSize, search: state.code.keyword })).then(function (result) {
          state.code.repos = result.items || [];
          state.code.total = result.total || state.code.repos.length;
          state.code.page = result.page || state.code.page;
          state.code.pageSize = result.pageSize || state.code.pageSize;
          state.code.loaded = true;
          state.code.stale = Boolean(result.stale);
          state.code.cachedAt = result.cachedAt;
          render();
          if (result.stale) yxToast("代码库读取失败，展示缓存：" + (result.warning || ""), true);
        }).catch(function (error) {
          state.code.repos = [];
          state.code.loaded = true;
          state.code.error = error.message;
          render();
        });
      }

      // 云效「代码」页：仓库统计 + 关键词筛选 + 仓库卡片 + 分页（详情弹窗仍走 openRepoDetail）。
      function YxRepoCard({ repo }) {
        return h("article", {
          className: "yx-record yx-record-clickable yx-tile-card",
          onClick: function (event) {
            if (event.target.closest("button")) return;
            openRepoDetail(repo);
          }
        },
          h("div", { className: "yx-record-head" },
            h("span", { className: "dps-badge" }, trText(repo.defaultBranch || "默认分支 -"))
          ),
          h("button", {
            type: "button", className: "yx-link yx-record-title", title: repo.name || repo.path,
            onClick: function () { openRepoDetail(repo); }
          }, trText(repo.name || repo.path)),
          h("div", { className: "yx-record-meta" },
            h("span", null, repo.path || repo.id),
            repo.description ? h("span", null, trText(repo.description)) : null
          ),
          h("div", { className: "yx-record-foot" },
            h("span", { className: "dps-muted", title: "活跃 " + formatDate(repo.lastActivityAt) }, trText("活跃 " + shortDateTime(repo.lastActivityAt))),
            h("div", { className: "yx-actions" },
              h(YxButton, { text: "打开", onClick: function () { openRepoDetail(repo); } })
            )
          )
        );
      }
      function YxRepoGrid({ items }) {
        return h("div", { className: "yx-record-list yx-tile-grid" },
          items.map(function (repo, index) { return h(YxRepoCard, { key: repo.id || repo.path || index, repo: repo }); })
        );
      }
      function YxCodePage() {
        var [keyword, setKeyword] = React.useState(state.code.keyword || "");
        var account = selectedAccount();
        var project = selectedProject();
        if (!account || !project) return h(YxRequirementCard, { account: account, project: project });
        var items = state.code.repos || [];
        // 统计条：总数取服务端，活跃度计数来自当前页（按最近一次活动时间分段）。
        var weekMs = 7 * 24 * 3600 * 1000, monthMs = 30 * 24 * 3600 * 1000, now = Date.now();
        var activeWeek = 0, activeMonth = 0, idle = 0;
        items.forEach(function (repo) {
          var ts = dateValue(repo.lastActivityAt);
          if (!ts) idle++;
          else if (now - ts <= weekMs) activeWeek++;
          else if (now - ts <= monthMs) activeMonth++;
          else idle++;
        });
        function searchRepos() {
          state.code.keyword = keyword.trim();
          state.code.page = 1;
          loadCodeRepos();
        }
        function clearRepos() {
          if (!state.code.keyword && !keyword) return;
          state.code.keyword = "";
          setKeyword("");
          state.code.page = 1;
          loadCodeRepos();
        }
        function onRepoPage(next) { state.code.page = next; loadCodeRepos(); }
        var filters = h("div", { className: "yx-pipeline-filters" },
          h(YxField, { label: "关键词" },
            h("input", {
              className: "dps-input", type: "text", placeholder: "仓库名称或路径", "aria-label": "按名称搜索代码库",
              value: keyword,
              onChange: function (event) { setKeyword(event.target.value); },
              onKeyDown: function (event) { if (event.key === "Enter") searchRepos(); }
            })
          ),
          h(YxButton, { text: "查询", cls: "primary", onClick: searchRepos }),
          h(YxButton, { text: "清空", onClick: clearRepos })
        );
        var body;
        if (!state.code.loaded) body = h(YxEmpty, { title: "正在读取代码库", detail: "" });
        else if (state.code.error) body = h(YxEmpty, { title: "代码库读取失败", detail: state.code.error + "。请确认令牌具有“代码管理 → 只读”权限。" });
        else body = h(React.Fragment, null,
          h("div", { className: "yx-list-toolbar" },
            filters,
            h(YxPager, { pageData: state.code, onPage: onRepoPage })
          ),
          state.code.stale ? h("div", { className: "dps-callout warn" }, trText("云效暂时不可用，当前为 " + formatDate(state.code.cachedAt) + " 的缓存。")) : null,
          !items.length
            ? h(YxEmpty, { title: "暂无代码库", detail: "当前令牌可见的组织内 Codeup 仓库会显示在这里。" })
            : h(YxRepoGrid, { items: items }),
          h(YxPager, { pageData: state.code, onPage: onRepoPage })
        );
        return h("section", { className: "yx-section" },
          h("div", { className: "dps-stats yx-stats" },
            h(YxStatTile, { label: "全部代码库", value: state.code.total || items.length, hint: "本页 " + items.length + " 条" }),
            h(YxStatTile, { label: "7 天内活跃", tone: "ok", value: activeWeek, hint: "本页计数" }),
            h(YxStatTile, { label: "30 天内活跃", value: activeMonth, hint: "本页计数" }),
            h(YxStatTile, { label: "长期未活跃", tone: "fail", value: idle, hint: "本页计数" })
          ),
          h("div", { className: "dps-card" }, body)
        );
      }
      function renderCode() {
        mountYxReact(main, h(YxCodePage));
        if (headSlot) mountYxReact(headSlot, h(YxPageHead, {
          title: "代码",
          desc: "组织内的 Codeup 仓库；分支与合并请求按仓库查看，检测有严重问题的 MR 建议先修复再合入。",
          actions: [h(YxButton, { key: "refresh", text: "刷新", onClick: function () { state.code.loaded = false; loadCodeRepos(); } })]
        }));
      }

      function openRepoDetail(repo) {
        var dialog = yxModal("代码库：" + (repo.name || repo.path), true);
        var tabs = yxNode("div", "dps-st-tabs");
        var body = yxNode("div");
        var current = "mr";
        function renderTab(name) {
          current = name;
          Array.from(tabs.children).forEach(function (buttonEl) { buttonEl.classList.toggle("active", buttonEl.dataset.tab === name); });
          body.textContent = "";
          if (name === "branches") renderRepoBranches(dialog, repo, body);
          else renderRepoMrs(dialog, repo, body);
        }
        var mrTab = yxNode("button", "dps-st-tab active", "合并请求"); mrTab.type = "button"; mrTab.dataset.tab = "mr";
        var brTab = yxNode("button", "dps-st-tab", "分支"); brTab.type = "button"; brTab.dataset.tab = "branches";
        mrTab.addEventListener("click", function () { renderTab("mr"); });
        brTab.addEventListener("click", function () { renderTab("branches"); });
        tabs.append(mrTab, brTab);
        dialog.body.append(tabs, body);
        renderTab("mr");
        dialog.foot.textContent = "";
        dialog.foot.append(yxButton("关闭", "", dialog.close));
      }

      function renderRepoBranches(dialog, repo, body) {
        body.textContent = "";
        body.append(empty("正在读取分支", ""));
        yxRpc("code.branches.list", rpcArgs({ repositoryId: repo.path || repo.id })).then(function (result) {
          body.textContent = "";
          if (result.warning) body.append(yxNode("div", "yx-note", result.warning));
          var branches = result.items || [];
          if (!branches.length) { body.append(empty("暂无分支", "")); return; }
          var list = yxNode("div", "yx-record-list");
          branches.slice(0, 100).forEach(function (name) {
            var row = yxNode("article", "yx-record");
            var head = yxNode("div", "yx-record-head");
            head.append(yxNode("strong", "", name));
            if (name === repo.defaultBranch) head.append(yxNode("span", "yx-badge ok", "默认"));
            row.append(head);
            list.append(row);
          });
          body.append(list);
        }).catch(function (error) {
          body.textContent = "";
          body.append(empty("分支读取失败", error.message));
        });
      }

      function renderRepoMrs(dialog, repo, body) {
        body.textContent = "";
        body.append(empty("正在读取合并请求", ""));
        yxRpc("code.mrs.list", rpcArgs({ repositoryId: repo.path || repo.id, state: "opened" })).then(function (result) {
          body.textContent = "";
          if (result.stale) body.append(yxNode("div", "yx-stale", "合并请求读取失败，展示 " + formatDate(result.cachedAt) + " 的缓存。"));
          var items = result.items || [];
          if (!items.length) { body.append(empty("没有进行中的合并请求", "")); return; }
          var list = yxNode("div", "yx-record-list");
          items.forEach(function (mr) {
            var row = yxNode("article", "yx-record");
            var head = yxNode("div", "yx-record-head");
            head.append(yxNode("strong", "", "!" + mr.id + " " + mr.title), yxNode("span", "yx-badge " + (mr.state === "opened" ? "run" : ""), mr.state || "-"));
            var meta = yxNode("div", "yx-record-meta");
            meta.append(yxNode("span", "", (mr.sourceBranch || "?") + " → " + (mr.targetBranch || "?")));
            if (mr.authorName) meta.append(yxNode("span", "", mr.authorName));
            var foot = yxNode("div", "yx-record-foot");
            var actions = yxNode("div", "yx-actions");
            actions.append(yxButton("在云效中打开", "yx-btn-sm", function () { yxToast("请在云效代码库页面处理该合并请求"); }));
            if (mr.state === "opened") {
              actions.append(yxButton("合入 " + (mr.targetBranch || ""), "yx-btn-sm primary", function () {
                yxConfirm("确认将 \"" + mr.title + "\" 合入 " + (mr.targetBranch || "目标分支") + "？", function () {
                  setBusy(dialog.body, true);
                  return yxRpc("code.mr.merge", rpcArgs({ repositoryId: repo.path || repo.id, mergeRequestId: mr.id })).then(function () {
                    yxToast("合并请求 !" + mr.id + " 已合入");
                    dialog.close();
                  }).catch(function (error) {
                    throw new Error(error.message + "。可到云效页面手动合入。");
                  }).finally(function () { setBusy(dialog.body, false); });
                }, { title: "合入合并请求", danger: true, okLabel: "合入" });
              }));
            }
            foot.append(yxNode("span", "yx-muted", formatDate(mr.createdAt || mr.updatedAt)), actions);
            row.append(head, meta, foot);
            list.append(row);
          });
          body.append(list);
        }).catch(function (error) {
          body.textContent = "";
          body.append(empty("合并请求读取失败", error.message + "。当前组织的 Codeup 接口可能未开放该能力。"));
        });
      }

      // —— 测试管理 / 制品仓库 ————————————————————————————————————————————
      function loadTestPlans() {
        if (!selectedProject()) { state.tests.loaded = true; render(); return; }
        applyAdaptivePageSize("tests");
        return yxRpc("tests.plans.list", rpcArgs({ page: state.tests.page, pageSize: state.tests.pageSize })).then(function (result) {
          state.tests.plans = result.items || [];
          state.tests.total = result.total || state.tests.plans.length;
          state.tests.page = result.page || state.tests.page;
          state.tests.pageSize = result.pageSize || state.tests.pageSize;
          state.tests.loaded = true;
          state.tests.stale = Boolean(result.stale);
          state.tests.cachedAt = result.cachedAt;
          render();
        }).catch(function (error) {
          state.tests.plans = [];
          state.tests.loaded = true;
          state.tests.error = error.message;
          render();
        });
      }

      // 云效「测试」页：测试计划统计 + 方格卡片 + 分页。
      function YxRequirementCard({ account, project }) {
        return h("section", { className: "yx-section" },
          h("div", { className: "dps-card" },
            h(YxEmpty, { title: !account ? "请先配置云效账号" : "请先选择项目", detail: "请到“设置”完成配置。" }),
            h(YxButton, { text: "前往设置", cls: "primary", onClick: function () { setTab("overview"); } })
          )
        );
      }
      function YxPlanCard({ plan }) {
        var kind = String(plan.status || "").trim() === "进行中" ? "run" : "ok";
        var total = plan.caseTotal || 0;
        var passed = plan.casePassed || 0;
        var rate = total ? Math.round((passed / total) * 100) : null;
        return h("article", { className: "yx-record yx-tile-card tone-" + kind },
          h("div", { className: "yx-record-head" },
            h("span", { className: "dps-badge" }, trText(plan.id ? "#" + plan.id : "测试计划")),
            h("span", { className: "dps-badge " + kind }, trText(plan.status || "-"))
          ),
          h("div", { className: "yx-record-title", title: plan.name || "未命名测试计划" }, trText(plan.name || "未命名测试计划")),
          h("div", { className: "yx-record-meta" },
            h("span", null, trText(total ? passed + "/" + total + " 用例通过" : "用例数未知")),
            plan.caseFailed ? h("span", null, trText("失败 " + plan.caseFailed)) : null,
            plan.ownerName ? h("span", null, plan.ownerName) : null
          ),
          h("div", { className: "yx-record-foot" },
            h("div", { className: "yx-pbar" },
              h("i", {
                style: {
                  width: (rate === null ? 0 : rate) + "%",
                  background: rate !== null && rate < 90 ? "var(--yx-warn)" : "var(--yx-ok)"
                }
              })
            ),
            h("span", { className: "dps-muted" }, trText(rate === null ? "通过率 -" : "通过率 " + rate + "% · 卡点 90%"))
          )
        );
      }
      function YxPlanGrid({ items }) {
        return h("div", { className: "yx-record-list yx-tile-grid" },
          items.map(function (plan, index) { return h(YxPlanCard, { key: plan.id || index, plan: plan }); })
        );
      }
      function YxTestsPage() {
        var account = selectedAccount();
        var project = selectedProject();
        if (!account || !project) return h(YxRequirementCard, { account: account, project: project });
        var items = state.tests.plans || [];
        var running = 0, done = 0, other = 0;
        items.forEach(function (plan) {
          var normalized = String(plan.status || "").trim();
          if (normalized === "进行中") running++;
          else if (normalized && normalized !== "-") done++;
          else other++;
        });
        function onPlanPage(next) { state.tests.page = next; loadTestPlans(); }
        var body;
        if (!state.tests.loaded) body = h(YxEmpty, { title: "正在读取测试计划", detail: "" });
        else if (state.tests.error) body = h(YxEmpty, { title: "测试计划读取失败", detail: state.tests.error + "。请检查个人访问令牌是否勾选「测试管理」读权限后重试。" });
        else body = h(React.Fragment, null,
          h("div", { className: "yx-list-toolbar" },
            h("div", null),
            h(YxPager, { pageData: state.tests, onPage: onPlanPage })
          ),
          state.tests.stale ? h("div", { className: "dps-callout warn" }, trText("云效暂时不可用，当前为 " + formatDate(state.tests.cachedAt) + " 的缓存。")) : null,
          !items.length ? h(YxEmpty, { title: "暂无测试计划", detail: "" }) : h(YxPlanGrid, { items: items }),
          h(YxPager, { pageData: state.tests, onPage: onPlanPage })
        );
        return h("section", { className: "yx-section" },
          h("div", { className: "dps-stats yx-stats" },
            h(YxStatTile, { label: "全部计划", value: state.tests.total || items.length, hint: "本页 " + items.length + " 条" }),
            h(YxStatTile, { label: "进行中", tone: "run", value: running, hint: "本页计数" }),
            h(YxStatTile, { label: "已完成", tone: "ok", value: done, hint: "本页计数" }),
            h(YxStatTile, { label: "其他状态", value: other, hint: "本页计数" })
          ),
          h("div", { className: "dps-card" }, body)
        );
      }
      function renderTests() {
        mountYxReact(main, h(YxTestsPage));
        if (headSlot) mountYxReact(headSlot, h(YxPageHead, {
          title: "测试",
          desc: "组织内可见的测试计划与用例通过情况；编排里的测试卡点可按通过率决定是否继续。",
          actions: [h(YxButton, { key: "refresh", text: "刷新", onClick: function () { state.tests.loaded = false; loadTestPlans(); } })]
        }));
      }

      function loadPackageRepos() {
        if (!selectedProject()) { state.packages.loaded = true; render(); return; }
        applyAdaptivePageSize("packages");
        return yxRpc("packages.repos.list", rpcArgs({ page: state.packages.page, pageSize: state.packages.pageSize })).then(function (result) {
          state.packages.repos = result.items || [];
          state.packages.total = result.total || state.packages.repos.length;
          state.packages.page = result.page || state.packages.page;
          state.packages.pageSize = result.pageSize || state.packages.pageSize;
          state.packages.loaded = true;
          state.packages.stale = Boolean(result.stale);
          state.packages.cachedAt = result.cachedAt;
          render();
        }).catch(function (error) {
          state.packages.repos = [];
          state.packages.loaded = true;
          state.packages.error = error.message;
          render();
        });
      }

      // 制品库类型粗分：语言包 / 镜像与 Charts / 其他，用于统计条计数。
      function packageRepoKind(type) {
        var normalized = String(type || "").trim().toUpperCase();
        if (["MAVEN", "NPM", "PYPI", "NUGET", "COMPOSER", "GO", "GOLANG", "CARGO", "CONAN", "GEM", "HEX", "COCOAPODS"].indexOf(normalized) >= 0) return "lang";
        if (["DOCKER", "OCI", "HELM", "CHART", "IMAGE"].indexOf(normalized) >= 0) return "image";
        return "other";
      }

      // 云效「制品」页：制品仓库统计 + 方格卡片 + 分页。
      function YxPackageCard({ repo }) {
        var kind = packageRepoKind(repo.type);
        var tone = kind === "lang" ? " tone-ok" : kind === "image" ? " tone-run" : "";
        return h("article", { className: "yx-record yx-tile-card" + tone },
          h("div", { className: "yx-record-head" },
            h("span", { className: "dps-badge" }, trText(repo.type || "制品库"))
          ),
          h("div", { className: "yx-record-title", title: repo.name || "未命名制品库" }, trText(repo.name || "未命名制品库")),
          h("div", { className: "yx-record-meta" },
            repo.description ? h("span", null, trText(repo.description)) : null
          ),
          h("div", { className: "yx-record-foot" },
            h("span", { className: "dps-muted" }, trText(repo.createdAt ? "创建于 " + formatDate(repo.createdAt) : ""))
          )
        );
      }
      function YxPackageGrid({ items }) {
        return h("div", { className: "yx-record-list yx-tile-grid" },
          items.map(function (repo, index) { return h(YxPackageCard, { key: repo.id || repo.name || index, repo: repo }); })
        );
      }
      function YxPackagesPage() {
        var account = selectedAccount();
        var project = selectedProject();
        if (!account || !project) return h(YxRequirementCard, { account: account, project: project });
        var items = state.packages.repos || [];
        var lang = 0, image = 0, other = 0;
        items.forEach(function (repo) {
          var kind = packageRepoKind(repo.type);
          if (kind === "lang") lang++;
          else if (kind === "image") image++;
          else other++;
        });
        function onPackagePage(next) { state.packages.page = next; loadPackageRepos(); }
        var body;
        if (!state.packages.loaded) body = h(YxEmpty, { title: "正在读取制品仓库", detail: "" });
        else if (state.packages.error) body = h(YxEmpty, { title: "制品仓库读取失败", detail: state.packages.error + "。当前组织的制品 OpenAPI 可能未开放。" });
        else body = h(React.Fragment, null,
          h("div", { className: "yx-list-toolbar" },
            h("div", null),
            h(YxPager, { pageData: state.packages, onPage: onPackagePage })
          ),
          state.packages.stale ? h("div", { className: "dps-callout warn" }, trText("云效暂时不可用，当前为 " + formatDate(state.packages.cachedAt) + " 的缓存。")) : null,
          !items.length ? h(YxEmpty, { title: "暂无制品仓库", detail: "" }) : h(YxPackageGrid, { items: items }),
          h(YxPager, { pageData: state.packages, onPage: onPackagePage })
        );
        return h("section", { className: "yx-section" },
          h("div", { className: "dps-stats yx-stats" },
            h(YxStatTile, { label: "全部制品库", value: state.packages.total || items.length, hint: "本页 " + items.length + " 条" }),
            h(YxStatTile, { label: "语言包", tone: "ok", value: lang, hint: "本页计数" }),
            h(YxStatTile, { label: "镜像与 Charts", tone: "run", value: image, hint: "本页计数" }),
            h(YxStatTile, { label: "其他类型", value: other, hint: "本页计数" })
          ),
          h("div", { className: "dps-card" }, body)
        );
      }
      function renderPackages() {
        mountYxReact(main, h(YxPackagesPage));
        if (headSlot) mountYxReact(headSlot, h(YxPageHead, {
          title: "制品",
          desc: "组织内的制品仓库；制品版本仍以云效页面为准，这里的列表用于快速确认仓库可用性。",
          actions: [h(YxButton, { key: "refresh", text: "刷新", onClick: function () { state.packages.loaded = false; loadPackageRepos(); } })]
        }));
      }

      // —— 流程编排：画布 + 客户端运行引擎 ——————————————————————————————————
      // 画布定义持久化在数据文件（flows.*）；运行由客户端驱动，动作直接复用
      // 已有能力：DSH 会话、工作项更新、评论、系统通知、流水线运行。
      // MR / 代码检测 / 测试计划 / 部署暂作为人工检查点（等待确认后继续）。
      function activeFlow() {
        return state.flows.items[state.flows.active] || null;
      }

      function loadFlows() {
        return yxRpc("flows.list", {}).then(function (result) {
          state.flows.items = (result.items || []).map(hydrateFlow);
          state.flows.loaded = true;
          if (state.flows.active >= state.flows.items.length) state.flows.active = 0;
          if (state.tab === "flows" || state.tab === "dashboard") render();
          return state.flows.items;
        });
      }

      // —— 编排：处理规则 / 运行台账 / 引擎状态（宿主引擎驱动，客户端只做展示与裁决）——
      function loadPolicies() {
        return yxRpc("policies.list", {}).then(function (result) {
          state.policies.items = result.items || [];
          state.policies.loaded = true;
          if (state.tab === "flows") render();
          return state.policies.items;
        }).catch(function (error) {
          yxToast("规则读取失败：" + error.message, true);
        });
      }

      function loadRuns() {
        return yxRpc("runs.list", rpcArgs({ status: state.runs.status })).then(function (result) {
          state.runs.items = result.items || [];
          state.runs.loaded = true;
          if (state.tab === "flows") render();
          return state.runs.items;
        }).catch(function (error) {
          yxToast("运行记录读取失败：" + error.message, true);
        });
      }

      function loadEngineStatus() {
        return yxRpc("engine.status", {}).then(function (status) {
          state.engine.status = status;
          if (state.tab === "flows") render();
          return status;
        }).catch(function () {
          state.engine.status = null;
          return null;
        });
      }

      var flowsPollTimer = null;
      function startFlowsPolling() {
        if (flowsPollTimer) return;
        // 编排页可见时轮询引擎状态，让"运行中/待确认"计数与运行状态自动刷新。
        flowsPollTimer = setInterval(function () {
          if (!main || state.tab !== "flows") return;
          Promise.all([loadEngineStatus(), yxRpc("runs.list", rpcArgs({ status: state.runs.status }))]).then(function (values) {
            state.runs.items = values[1].items || [];
            render();
          }).catch(function () {});
        }, 15000);
      }

      function stopFlowsPolling() {
        if (flowsPollTimer) { clearInterval(flowsPollTimer); flowsPollTimer = null; }
      }

      function setFlowsSub(sub) {
        state.flows.sub = sub;
        render();
        if (sub === "runs") loadRuns();
        if (sub === "rules" && !state.policies.loaded) loadPolicies();
      }

      // —— 编排页：规则驱动的缺陷自动处理 ————————————————————————————————————————
      // 执行全部在宿主引擎；客户端只负责规则编辑、运行台账展示与"待确认"裁决。
      var POLICY_MODE_META = {
        "auto-submit": { label: "全自动修复", tone: "ok", hint: "智能体在绑定工作区修复、验证并提交 MR" },
        "analyze-confirm": { label: "先析后确认", tone: "run", hint: "只读诊断出根因与方案，批准后同一会话实施" },
        "notify": { label: "仅通知", tone: "", hint: "只提醒负责人，不做任何自动处理" }
      };
      var RUN_STATUS_META = {
        queued: ["排队中", "run"], fetching: ["读取缺陷", "run"], classifying: ["规则匹配", "run"],
        "agent-running": ["智能体处理中", "run"], "awaiting-confirm": ["待确认", "wait"],
        submitting: ["提交中", "run"], writeback: ["回写中", "run"],
        succeeded: ["成功", "ok"], "needs-human": ["需人工", "fail"], failed: ["失败", "fail"],
        skipped: ["已跳过", "skip"], canceled: ["已取消", "skip"], interrupted: ["已中断", "fail"]
      };
      var OUTCOME_META = { fixed: "已修复", analyzed: "已分析", "needs-human": "需人工", "not-a-bug": "非缺陷", "cannot-reproduce": "无法复现", blocked: "受阻" };
      var POLICY_TEMPLATES = [
        {
          name: "样式 / 缺字段自动修复",
          mode: "auto-submit",
          match: { keywordsAny: ["样式", "错位", "字体", "颜色", "间距", "字段缺失", "缺少字段", "未显示", "不展示", "文案"], keywordsNone: ["支付", "结算", "退款"], priorityCeiling: "P2", typeAny: [] },
          instructions: "只改前端展示与字段映射层，不改接口契约；缺失字段优先从现有接口返回/DTO 中取，取不到则以 needs-human 报告；样式遵循项目现有 UI 规范；修复说明附修改前后对照。",
          submit: { baseBranch: "", branchPattern: "fix/{serial}-{slug}", push: true, createMr: true, mrTarget: "", mrTitle: "fix({serial}): {subject}", verifyCommands: [], maxChangedFiles: 30, forbiddenPaths: [] },
          writeback: { comment: true, statusOnSuccess: "", statusOnConfirm: "", statusOnFailure: "", assigneeOnFailure: "" }
        },
        {
          name: "C 端后台逻辑分析确认",
          mode: "analyze-confirm",
          match: { keywordsAny: ["接口", "数据不对", "报错", "500", "逻辑", "状态流转", "计算", "超时"], keywordsNone: [], priorityCeiling: "", typeAny: ["缺陷"] },
          instructions: "本次只读诊断：定位根因、给出修复方案（含涉及文件清单）与风险影响面，不改任何代码；结论需包含验证思路。",
          submit: { baseBranch: "", branchPattern: "fix/{serial}-{slug}", push: true, createMr: true, mrTarget: "", mrTitle: "fix({serial}): {subject}", verifyCommands: [], maxChangedFiles: 30, forbiddenPaths: [] },
          writeback: { comment: true, statusOnSuccess: "", statusOnConfirm: "", statusOnFailure: "", assigneeOnFailure: "" }
        }
      ];

      function policyModeBadge(mode) {
        var meta = POLICY_MODE_META[mode] || POLICY_MODE_META["analyze-confirm"];
        return yxNode("span", "yx-badge " + meta.tone, meta.label);
      }

      function runBadge(status) {
        var meta = RUN_STATUS_META[status] || [status || "未知", ""];
        return yxNode("span", "yx-badge " + meta[1], meta[0]);
      }

      function policyScopeLabel(policy) {
        var scope = policy.scope || {};
        if (!scope.accountId && !scope.projectId) return "跟随当前账号与项目";
        var account = (state.server.accounts || []).find(function (item) { return item.id === scope.accountId; });
        var project = account && account.selectedProject;
        return (account ? account.name : "指定账号") + " · " + (scope.projectId ? (project && project.id === scope.projectId ? project.name : scope.projectId) : "当前项目");
      }

      // 触发负责人：成员/负责人候选到位时显示名字，否则只标注已指定。
      function policyAssigneeLabel(policy) {
        if (!policy.trigger.assigneeId) return "";
        var member = (state.defectMembers || []).concat(state.defectAssigneeOptions || []).find(function (item) {
          return item.id === policy.trigger.assigneeId;
        });
        return member && member.name ? " · 负责人 " + member.name : " · 指定负责人";
      }

      function policyMatchSummary(policy) {
        var match = policy.match || {};
        var parts = [];
        if ((match.keywordsAny || []).length) parts.push("含：" + match.keywordsAny.slice(0, 4).join("、") + (match.keywordsAny.length > 4 ? " 等" : ""));
        if ((match.keywordsNone || []).length) parts.push("排除：" + match.keywordsNone.slice(0, 3).join("、") + (match.keywordsNone.length > 3 ? " 等" : ""));
        if (match.priorityCeiling) parts.push("优先级 ≤ " + match.priorityCeiling);
        if ((match.typeAny || []).length) parts.push("类型：" + match.typeAny.join("、"));
        return parts.join(" · ");
      }

      // 云效「编排」页外壳：统计条 + 子页签（规则 / 运行记录 / 待确认 / 旧版画布）React 化；
      // 四个子页（规则/待确认/运行记录/旧版画布）均为 React 组件；画布连线在挂载后的 useEffect 中绘制。
      function YxFlowsPage() {
        var sub = state.flows.sub || "rules";
        var account = selectedAccount();
        var project = selectedProject();
        // 画布连线依赖挂载后的尺寸：子节点提交后再由 drawFlowEdges 绘制。
        React.useEffect(function () {
          if (sub === "canvas") drawFlowEdges();
        }, [sub]);
        if (!account || !project) return h(YxRequirementCard, { account: account, project: project });
        var runsAll = state.runs.items || [];
        var inboxCount = runsAll.filter(function (run) { return run.status === "awaiting-confirm"; }).length;
        var engineStatus = state.engine.status;
        var activeCount = engineStatus ? engineStatus.active.length + (engineStatus.queued || 0) : 0;
        var todayKey = new Date().toDateString();
        var todayCount = runsAll.filter(function (run) {
          return ["succeeded", "needs-human", "failed"].indexOf(run.status) >= 0 && run.endedAt && new Date(run.endedAt).toDateString() === todayKey;
        }).length;
        var openCount = runsAll.filter(function (run) { return run.status === "failed" || run.status === "needs-human"; }).length;
        var enabledCount = state.policies.items.filter(function (item) { return item.enabled; }).length;
        var tabs = [
          ["rules", "规则"],
          ["runs", "运行记录"],
          ["inbox", "待确认" + (inboxCount ? "（" + inboxCount + "）" : "")],
          ["canvas", "旧版画布"]
        ];
        return h("section", { className: "yx-section yx-flow-section" },
          h("div", { className: "dps-stats yx-stats" },
            h(YxStatTile, {
              label: "启用规则", tone: enabledCount ? "ok" : "", value: enabledCount, hint: "共 " + state.policies.items.length + " 条规则",
              onClick: function () { setFlowsSub("rules"); }
            }),
            h(YxStatTile, {
              label: "运行中", tone: activeCount ? "run" : "", value: activeCount,
              hint: engineStatus && engineStatus.available ? "宿主引擎" : "引擎不可用",
              onClick: function () { setFlowsSub("runs"); }
            }),
            h(YxStatTile, {
              label: "待确认", tone: inboxCount ? "pending" : "", value: inboxCount, hint: "分析完成待裁决",
              onClick: function () { setFlowsSub("inbox"); }
            }),
            h(YxStatTile, {
              label: "今日完成", value: todayCount, hint: "成功 / 需人工 / 失败",
              onClick: function () { setFlowsSub("runs"); }
            }),
            h(YxStatTile, {
              label: "需处理", tone: openCount ? "fail" : "", value: openCount, hint: "失败与需人工，可重试",
              onClick: function () { setFlowsSub("runs"); }
            })
          ),
          h("div", { className: "yx-flow-subtabs" },
            tabs.map(function (item) {
              return h("button", {
                key: item[0], type: "button",
                className: item[0] === sub ? "active" : undefined,
                onClick: function () { setFlowsSub(item[0]); }
              }, h("span", null, trText(item[1])));
            })
          ),
          sub === "rules" ? h(YxPoliciesPage) : null,
          sub === "inbox" ? h(YxInboxPage) : null,
          sub === "runs" ? h(YxRunsPage) : null,
          sub === "canvas" ? h(YxLegacyCanvasPage) : null
        );
      }
      function renderFlows() {
        mountYxReact(main, h(YxFlowsPage));
        if (headSlot) mountYxReact(headSlot, h(YxPageHead, {
          title: "编排",
          desc: "输入处理规则后由宿主引擎自动执行：命中规则的缺陷按模式分级处理——样式/缺字段全自动修复提交，后台逻辑先析后确认，其余仅通知；结果与 MR 自动回写缺陷。",
          actions: []
        }));
      }

      // 云效「编排 · 规则」子页：React 卡片；规则编辑抽屉、模板、删除确认仍走既有 openPolicyDrawer/testPolicyMatches/yxConfirm。
      function YxPolicyCard({ policy, index }) {
        var cardRef = React.useRef(null);
        var mode = POLICY_MODE_META[policy.mode] || POLICY_MODE_META["analyze-confirm"];
        var meta = state.policies.items || [];
        var matchText = policyMatchSummary(policy);
        var instructions = policy.instructions ? String(policy.instructions) : "";
        var lastRun = (state.runs.items || []).find(function (run) { return run.policyId === policy.id; });
        var lastRunLabel = lastRun ? (RUN_STATUS_META[lastRun.status] || [lastRun.status || "未知", ""])[0] : "";
        return h("article", {
          ref: cardRef,
          className: "yx-record yx-record-clickable yx-tile-card" + (policy.enabled ? " tone-ok" : "")
        },
          h("div", { className: "yx-record-head" },
            h("span", { className: "dps-badge " + (mode.tone || "") }, trText(mode.label)),
            h("span", { className: "dps-badge" }, trText(policy.enabled ? "已启用" : "已停用"))
          ),
          h("button", {
            type: "button", className: "yx-link yx-record-title", title: policy.name,
            onClick: function () { openPolicyDrawer(policy, null); }
          }, trText(policy.name)),
          h("div", { className: "yx-record-meta" },
            h("span", null, trText(policyScopeLabel(policy) + " · 每 " + policy.trigger.pollMinutes + " 分钟" + policyAssigneeLabel(policy))),
            matchText ? h("span", null, trText(matchText)) : null,
            instructions ? h("span", null, trText(instructions.slice(0, 60) + (instructions.length > 60 ? "…" : ""))) : null
          ),
          h("div", { className: "yx-record-foot" },
            h("span", { className: "dps-muted" }, trText(lastRun
              ? "最近 " + lastRunLabel + " · " + shortDateTime(lastRun.startedAt) + " · " + (lastRun.serial || "")
              : "暂无运行")),
            h("div", { className: "yx-actions" },
              h("label", { className: "yx-notify-toggle" },
                h("span", null, trText("启用")),
                h("input", {
                  type: "checkbox", defaultChecked: Boolean(policy.enabled), "aria-label": "启用规则",
                  onChange: function (event) {
                    var next = event.target.checked;
                    var card = cardRef.current;
                    setBusy(card, true);
                    yxRpc("policies.save", { policy: Object.assign({}, policy, { enabled: next }) }).then(function () {
                      yxToast(next ? "规则已启用，引擎将按周期扫描" : "规则已停用");
                      loadPolicies();
                    }).catch(function (error) {
                      yxToast("保存失败：" + error.message, true);
                    }).then(function () { setBusy(card, false); });
                  }
                })
              ),
              h(YxButton, { text: "试运行", onClick: function () { testPolicyMatches(policy); } }),
              h(YxButton, { text: "编辑", onClick: function () { openPolicyDrawer(policy, null); } }),
              index > 0 ? h(YxButton, { text: "↑", onClick: function () { movePolicy(index, index - 1); } }) : null,
              index < meta.length - 1 ? h(YxButton, { text: "↓", onClick: function () { movePolicy(index, index + 1); } }) : null,
              h(YxButton, {
                text: "删除", cls: "danger",
                onClick: function () {
                  yxConfirm("删除规则「" + policy.name + "」？历史运行记录保留。", function () {
                    return yxRpc("policies.delete", { policyId: policy.id }).then(function () {
                      yxToast("规则已删除");
                      loadPolicies();
                    });
                  }, { title: "删除规则", danger: true, okLabel: "删除" });
                }
              })
            )
          )
        );
      }
      function YxPoliciesPage() {
        var items = state.policies.items || [];
        return h(React.Fragment, null,
          h("div", { className: "yx-actions" },
            h(YxButton, { key: "refresh", text: "刷新", onClick: function () { loadPolicies(); } }),
            POLICY_TEMPLATES.map(function (template) {
              return h(YxButton, {
                key: "tpl-" + template.name, text: "模板：" + template.name,
                onClick: function () { openPolicyDrawer(null, template); }
              });
            }),
            h(YxButton, { key: "new", text: "新建空白规则", cls: "primary", onClick: function () { openPolicyDrawer(null, null); } })
          ),
          !items.length
            ? h("div", { className: "dps-card" },
                h(YxEmpty, { title: "还没有处理规则", detail: "从上面的模板开始；规则保存后引擎按周期自动扫描命中缺陷。命中的先后顺序即列表顺序（上移/下移调整）。" })
              )
            : h("div", { className: "yx-record-list yx-tile-grid" },
                items.map(function (policy, index) {
                  return h(YxPolicyCard, { key: policy.id || index, policy: policy, index: index });
                })
              )
        );
      }

      function movePolicy(from, to) {
        var ids = state.policies.items.map(function (item) { return item.id; });
        var moved = ids.splice(from, 1)[0];
        ids.splice(to, 0, moved);
        yxRpc("policies.reorder", { ids: ids }).then(function () { loadPolicies(); }).catch(function (error) {
          yxToast("排序失败：" + error.message, true);
        });
      }

      // 规则编辑抽屉：分"触发 / 匹配 / 处理方式 / 提交与回写"四组；保存前宿主会校验
      // MR 仓库 ID 与回写状态名。scope 跟随当前账号/项目时存空值。
      function openPolicyDrawer(policy, template) {
        var isDraft = !policy;
        var base = policy ? JSON.parse(JSON.stringify(policy)) : JSON.parse(JSON.stringify(Object.assign({
          id: "",
          name: "",
          enabled: true,
          scope: { accountId: "", projectId: "" },
          trigger: { statusKinds: ["pending", "reopened"], assigneeId: "", pollMinutes: 5, backfill: false },
          match: { keywordsAny: [], keywordsNone: [], priorityCeiling: "", typeAny: [] },
          mode: "analyze-confirm",
          instructions: "",
          agent: { preset: "", permissionPreset: "", model: "", maxMinutes: 30 },
          submit: { repoId: "", repoPath: "", baseBranch: "", branchPattern: "fix/{serial}-{slug}", push: true, createMr: true, mrTarget: "", mrTitle: "fix({serial}): {subject}", pipelineId: "", verifyCommands: [], maxChangedFiles: 30, forbiddenPaths: [] },
          writeback: { comment: true, statusOnSuccess: "", statusOnConfirm: "", statusOnFailure: "", assigneeOnFailure: "" },
          concurrency: 2
        }, template || {})));
        var dialog = yxModal(isDraft ? "新建处理规则" : "编辑规则：" + policy.name, true);
        var followScope = !base.scope.accountId && !base.scope.projectId;

        function group(titleText) {
          var box = yxNode("div", "yx-policy-group");
          box.append(yxNode("h4", "yx-policy-group-title", titleText));
          return box;
        }
        function textField(labelText, value, placeholder, onChange) {
          var control = yxInput("text", placeholder || "", value || "");
          control.addEventListener("change", function () { onChange(control.value.trim()); });
          return yxField(labelText, control);
        }
        function numberField(labelText, value, min, max, onChange) {
          var control = yxInput("number", "", String(value == null ? "" : value));
          control.min = String(min);
          control.max = String(max);
          control.addEventListener("change", function () { onChange(clampNumber(control.value, min, max)); });
          return yxField(labelText, control);
        }
        function areaField(labelText, value, placeholder, onChange) {
          var control = yxInput("textarea", placeholder || "", (value || []).join("，"));
          control.rows = 2;
          control.classList.add("yx-textarea-compact");
          control.addEventListener("change", function () {
            onChange(control.value.split(/[\n,，;；]/).map(function (item) { return item.trim(); }).filter(Boolean));
          });
          return yxField(labelText, control);
        }
        function checkField(labelText, checked, onChange) {
          var control = yxInput("checkbox");
          control.checked = Boolean(checked);
          control.addEventListener("change", function () { onChange(control.checked); });
          var wrap = yxNode("label", "yx-notify-toggle");
          wrap.append(yxNode("span", "", labelText), control);
          return wrap;
        }
        function selectField(labelText, options, value, onChange, role) {
          var control = yxNode("select", "yx-select");
          var current = value || "";
          // 以模型值为准记录当前选择：候选项异步到位前 select.value 可能被浏览器置空。
          control.dataset.current = current;
          if (role) {
            control.dataset.role = role;
            control.dataset.emptyLabel = options[0] && options[0].value === "" ? options[0].label : "";
          }
          fillSelectOptions(control, options, current, role);
          control.addEventListener("change", function () {
            control.dataset.current = control.value;
            onChange(control.value);
          });
          return yxField(labelText, control);
        }
        function fillSelectOptions(select, options, current, role) {
          select.textContent = "";
          if (current && !options.some(function (option) { return option.value === current; })) {
            var missing = yxNode("option", "", current + (role === "status" ? "（当前项目无此状态）" : role === "members" ? "（当前 ID）" : ""));
            missing.value = current;
            missing.selected = true;
            select.append(missing);
          }
          options.forEach(function (option) {
            var element = yxNode("option", "", option.label);
            element.value = option.value;
            if (option.value === current) element.selected = true;
            select.append(element);
          });
        }
        function statusNameOptions() {
          return [{ value: "", label: "（不流转）" }].concat((state.defectStatusOptions || []).map(function (item) {
            return { value: item.name, label: item.name };
          }));
        }
        function memberOptions(emptyLabel) {
          return [{ value: "", label: emptyLabel }].concat((state.defectMembers || []).map(function (item) {
            return { value: item.id, label: item.name };
          }));
        }
        // 状态与成员候选是异步拉取的：就绪后就地刷新抽屉里对应的 select 候选项，
        // 保持模型里的已选值；值不在新候选里时补一个标注项，避免视觉上被静默清空。
        function refreshOptionLists() {
          Array.from(dialog.body.querySelectorAll("select[data-role]")).forEach(function (select) {
            var role = select.dataset.role;
            var options = role === "status" ? statusNameOptions() : role === "members" ? memberOptions(select.dataset.emptyLabel || "（不变更）") : null;
            if (!options) return;
            fillSelectOptions(select, options, select.dataset.current || "", role);
          });
        }

        var head1 = group("触发范围");
        var followToggle = checkField("跟随当前账号与项目", followScope, function (checked) {
          followScope = checked;
          scopeRows.forEach(function (row) { row.style.display = checked ? "none" : ""; });
        });
        var accountOptions = [{ value: "", label: "（选择账号）" }].concat((state.server.accounts || []).map(function (account) {
          return { value: account.id, label: account.name };
        }));
        var projectRow = textField("项目 ID（留空取该账号当前项目）", base.scope.projectId, "", function (value) { base.scope.projectId = value; });
        var accountRow = selectField("云效账号", accountOptions, base.scope.accountId, function (value) { base.scope.accountId = value; });
        var scopeRows = [accountRow, projectRow];
        scopeRows.forEach(function (row) { row.style.display = followScope ? "none" : ""; });
        head1.append(followToggle, accountRow, projectRow);
        var kindRow = yxNode("div", "yx-field");
        kindRow.append(yxNode("label", "", "触发状态"));
        var kindWrap = yxNode("div", "yx-actions");
        [["pending", "待确认"], ["reopened", "再次打开"]].forEach(function (item) {
          kindWrap.append(checkField(item[1], (base.trigger.statusKinds || []).indexOf(item[0]) >= 0, function (checked) {
            var kinds = base.trigger.statusKinds || [];
            if (checked && kinds.indexOf(item[0]) < 0) kinds.push(item[0]);
            if (!checked) base.trigger.statusKinds = kinds.filter(function (kind) { return kind !== item[0]; });
          }));
        });
        kindRow.append(kindWrap);
        head1.append(kindRow);
        // 负责人筛选：引擎扫描时按该负责人过滤缺陷；留空处理全部。
        head1.append(selectField("缺陷负责人（只处理该负责人的缺陷，留空不限）", memberOptions("（全部负责人）"), base.trigger.assigneeId, function (value) { base.trigger.assigneeId = value; }, "members"));
        head1.append(numberField("轮询间隔（分钟）", base.trigger.pollMinutes, 1, 1440, function (value) { base.trigger.pollMinutes = value; }));
        head1.append(checkField("处理存量缺陷（启用规则时已存在的也处理）", base.trigger.backfill, function (checked) { base.trigger.backfill = checked; }));

        var head2 = group("匹配条件（全部满足才命中）");
        head2.append(areaField("标题/描述包含关键词（任一）", base.match.keywordsAny, "样式，字段缺失，未显示", function (value) { base.match.keywordsAny = value; }));
        head2.append(areaField("排除关键词（命中则不处理）", base.match.keywordsNone, "支付，结算", function (value) { base.match.keywordsNone = value; }));
        head2.append(selectField("优先级上限", [
          { value: "", label: "（不限）" },
          { value: "P0", label: "P0" }, { value: "P1", label: "P0-P1" },
          { value: "P2", label: "P0-P2" }, { value: "P3", label: "P0-P3" }
        ], base.match.priorityCeiling, function (value) { base.match.priorityCeiling = value; }));
        head2.append(areaField("工作项类型（留空不限）", base.match.typeAny, "缺陷", function (value) { base.match.typeAny = value; }));

        var head3 = group("处理方式");
        var modeRow = yxNode("div", "yx-field");
        modeRow.append(yxNode("label", "", "模式"));
        var modeWrap = yxNode("div", "yx-actions yx-policy-modes");
        var modeHint = yxNode("div", "yx-note", POLICY_MODE_META[base.mode] ? POLICY_MODE_META[base.mode].hint : "");
        Object.keys(POLICY_MODE_META).forEach(function (mode) {
          // 单选语义用真正的 radio 表达，避免勾选框互相反选的手工同步。
          var radio = yxInput("radio");
          radio.name = "yx-policy-mode";
          radio.value = mode;
          radio.checked = base.mode === mode;
          radio.addEventListener("change", function () {
            if (!radio.checked) return;
            base.mode = mode;
            modeHint.textContent = POLICY_MODE_META[mode].hint || "";
          });
          var modeToggle = yxNode("label", "yx-notify-toggle yx-policy-mode-toggle");
          modeToggle.append(yxNode("span", "", POLICY_MODE_META[mode].label), radio);
          modeWrap.append(modeToggle);
        });
        modeRow.append(modeWrap);
        head3.append(modeRow, modeHint);
        var instructions = yxInput("textarea", "写给智能体的自由文本规则，会原样注入并最高优先级遵守", base.instructions);
        instructions.rows = 4;
        instructions.addEventListener("change", function () { base.instructions = instructions.value; });
        head3.append(yxField("处理规则（注入智能体提示词）", instructions));
        head3.append(numberField("智能体超时（分钟）", base.agent.maxMinutes, 1, 720, function (value) { base.agent.maxMinutes = value; }));
        head3.append(textField("权限预设（留空自动选择无审批写入预设）", base.agent.permissionPreset, "auto-fix", function (value) { base.agent.permissionPreset = value; }));

        var head4 = group("提交与回写");
        head4.append(textField("Codeup 仓库数字 ID（创建 MR 必填）", base.submit.repoId, "创建合并请求接口要求数字 ID", function (value) { base.submit.repoId = value; }));
        head4.append(textField("基分支（留空用仓库默认分支）", base.submit.baseBranch, "develop", function (value) { base.submit.baseBranch = value; }));
        head4.append(textField("分支名模板", base.submit.branchPattern, "fix/{serial}-{slug}", function (value) { base.submit.branchPattern = value; }));
        head4.append(textField("MR 目标分支（留空用仓库默认分支）", base.submit.mrTarget, "develop", function (value) { base.submit.mrTarget = value; }));
        head4.append(textField("MR 标题模板", base.submit.mrTitle, "fix({serial}): {subject}", function (value) { base.submit.mrTitle = value; }));
        head4.append(areaField("验证命令（逐条执行，失败不建 MR）", base.submit.verifyCommands, "pnpm lint，pnpm typecheck", function (value) { base.submit.verifyCommands = value; }));
        head4.append(numberField("改动文件数上限", base.submit.maxChangedFiles, 1, 1000, function (value) { base.submit.maxChangedFiles = value; }));
        head4.append(areaField("禁改路径（glob，命中即转人工）", base.submit.forbiddenPaths, "**/payment/**，.github/**", function (value) { base.submit.forbiddenPaths = value; }));
        head4.append(checkField("结果评论回写到缺陷", base.writeback.comment, function (checked) { base.writeback.comment = checked; }));
        head4.append(selectField("成功后状态流转到", statusNameOptions(), base.writeback.statusOnSuccess, function (value) { base.writeback.statusOnSuccess = value; }, "status"));
        head4.append(selectField("分析完成后状态流转到（先析后确认）", statusNameOptions(), base.writeback.statusOnConfirm, function (value) { base.writeback.statusOnConfirm = value; }, "status"));
        head4.append(selectField("失败后状态流转到", statusNameOptions(), base.writeback.statusOnFailure, function (value) { base.writeback.statusOnFailure = value; }, "status"));
        head4.append(selectField("失败后改负责人为", memberOptions("（不变更）"), base.writeback.assigneeOnFailure, function (value) { base.writeback.assigneeOnFailure = value; }, "members"));

        var form = yxNode("div", "yx-policy-form");
        var nameControl = yxInput("text", "规则名称", base.name);
        nameControl.addEventListener("change", function () { base.name = nameControl.value.trim(); });
        form.append(yxField("规则名称", nameControl), head1, head2, head3, head4);
        dialog.body.append(yxNode("div", "yx-note", "匹配顺序 = 规则列表顺序，首个命中的规则生效；保存时宿主会校验 MR 仓库 ID 与回写状态名。"), form);

        dialog.foot.append(yxButton("试运行匹配", "", function () { testPolicyMatches(base); }));
        dialog.foot.append(yxButton("取消", "", dialog.close));
        dialog.foot.append(yxButton("保存规则", "primary", function () {
          if (!base.name) { yxToast("请填写规则名称", true); return; }
          if (followScope) { base.scope = { accountId: "", projectId: "" }; }
          if (!(base.trigger.statusKinds || []).length) { yxToast("至少选择一个触发状态", true); return; }
          setBusy(dialog.foot, true);
          yxRpc("policies.save", { policy: base }).then(function () {
            dialog.close();
            yxToast("规则已保存");
            loadPolicies();
          }).catch(function (error) {
            yxToast("保存失败：" + error.message, true);
          }).then(function () { setBusy(dialog.foot, false); });
        }));

        // 状态名与负责人候选跟随规则绑定的项目；任一就绪后就地刷新下拉，读取失败不阻塞编辑。
        var scopeProjectId = base.scope.projectId || (selectedProject() && selectedProject().id) || "";
        if (scopeProjectId) {
          yxRpc("defect.statusOptions", rpcArgs({ projectId: scopeProjectId })).then(function (result) {
            state.defectStatusOptions = result.items || [];
            if (!dialog.box.isConnected) return;
            refreshOptionLists();
          }).catch(function () {});
          yxRpc("defect.members", rpcArgs({ projectId: scopeProjectId })).then(function (members) {
            state.defectMembers = Array.isArray(members) ? members : (members && members.items) || [];
            if (!dialog.box.isConnected) return;
            refreshOptionLists();
          }).catch(function () {});
        }
      }

      function clampNumber(value, min, max) {
        var parsed = Number.parseInt(String(value), 10);
        if (!Number.isFinite(parsed)) return min;
        return Math.min(max, Math.max(min, parsed));
      }

      function testPolicyMatches(policyLike) {
        var dialog = yxModal("试运行匹配", true);
        dialog.body.append(empty("正在匹配", "读取最近缺陷并按规则匹配（不创建运行）"));
        yxRpc("policies.test", { policy: policyLike }).then(function (result) {
          dialog.body.textContent = "";
          dialog.body.append(yxNode("div", "yx-note", "最近 " + result.total + " 条缺陷，命中 " + result.matched + " 条。命中缺陷将按「" + (POLICY_MODE_META[policyLike.mode] || {}).label + "」处理。"));
          if (!result.items.length) { dialog.body.append(empty("没有可匹配的缺陷", "触发状态下暂无缺陷")); return; }
          var list = yxNode("div", "yx-record-list");
          result.items.forEach(function (item) {
            var row = yxNode("article", "yx-record");
            var head = yxNode("div", "yx-record-head");
            head.append(
              yxNode("span", "yx-badge " + (item.matched ? "ok" : ""), item.matched ? "命中" : "不命中"),
              yxNode("strong", "", (item.serialNumber || item.id) + " " + item.subject)
            );
            var meta = yxNode("div", "yx-record-meta");
            meta.append(yxNode("span", "", item.reason));
            meta.append(yxNode("span", "", [item.statusName, item.priority, item.assignedToName].filter(Boolean).join(" · ")));
            row.append(head, meta);
            list.append(row);
          });
          dialog.body.append(list);
        }).catch(function (error) {
          dialog.body.textContent = "";
          dialog.body.append(empty("试运行失败", error.message));
        });
        dialog.foot.append(yxButton("关闭", "", dialog.close));
      }

      // 云效「编排 · 运行记录」子页：React 卡片；运行详情弹窗与确认裁决仍走既有 openRunDetail/confirmRun。
      function YxRunCard({ run }) {
        var statusMeta = RUN_STATUS_META[run.status] || [run.status || "未知", ""];
        var tone = run.status === "failed" || run.status === "needs-human" ? " tone-fail" : run.status === "succeeded" ? " tone-ok" : run.status === "awaiting-confirm" ? " tone-run" : "";
        var modeText = (POLICY_MODE_META[run.mode] || {}).label || run.mode || "";
        return h("article", {
          className: "yx-record yx-record-clickable yx-tile-card" + tone,
          onClick: function (event) {
            if (event.target.closest("button")) return;
            openRunDetail(run.id);
          }
        },
          h("div", { className: "yx-record-head" },
            h("span", { className: "dps-badge " + statusMeta[1] }, trText(statusMeta[0])),
            h("strong", null, trText((run.serial || run.defectId) + " " + (run.subject || "")))
          ),
          h("div", { className: "yx-record-meta" },
            h("span", null, trText("规则：" + (run.policyName || run.policyId))),
            h("span", null, modeText ? trText(modeText) : ""),
            run.result && run.result.outcome ? h("span", null, trText("结论：" + (OUTCOME_META[run.result.outcome] || run.result.outcome))) : null,
            run.result && run.result.mrUrl ? h("a", {
              className: "yx-link", href: run.result.mrUrl, target: "_blank", rel: "noreferrer"
            }, trText("MR " + (run.result.mrId || ""))) : null
          ),
          h("div", { className: "yx-record-foot" },
            h("span", { className: "dps-muted" }, trText(shortDateTime(run.startedAt) + (run.durationMs ? " · " + Math.round(run.durationMs / 1000) + " 秒" : ""))),
            h("div", { className: "yx-actions" },
              h(YxButton, { text: "详情", onClick: function () { openRunDetail(run.id); } }),
              run.status === "awaiting-confirm" ? h(YxButton, { text: "批准", cls: "primary", onClick: function () { confirmRun(run, "approve"); } }) : null
            )
          )
        );
      }
      function YxRunsPage() {
        var engineStatus = state.engine.status;
        var items = state.runs.items || [];
        var lineRef = React.useRef(null);
        function scanNow() {
          setBusy(lineRef.current, true);
          yxRpc("engine.scanNow", {}).then(function (result) {
            if (result && result.ok) {
              yxToast("扫描完成" + (result.results && result.results.length
                ? "：" + result.results.map(function (item) { return item.name + " 命中 " + (item.matched || 0); }).join("，")
                : "：暂无启用的到期规则"));
            }
            loadRuns();
          }).catch(function (error) { yxToast("扫描失败：" + error.message, true); }).then(function () { setBusy(lineRef.current, false); });
        }
        return h(React.Fragment, null,
          h("div", { className: "dps-card" },
            h("div", { className: "yx-actions", ref: lineRef },
              h("span", {
                className: "dps-badge " + (engineStatus && engineStatus.available ? "ok" : "fail"),
                title: engineStatus && engineStatus.lastScanAt ? "上轮扫描 " + shortDateTime(engineStatus.lastScanAt) : ""
              }, trText(engineStatus ? (engineStatus.available ? "引擎已启用" : "引擎不可用") : "引擎状态未知")),
              engineStatus && engineStatus.lastScanError ? h("span", { className: "dps-muted" }, trText("扫描异常：" + engineStatus.lastScanError)) : null,
              h("select", {
                className: "dps-select", "aria-label": "按状态筛选运行记录", defaultValue: state.runs.status || "",
                onChange: function (event) { state.runs.status = event.target.value; loadRuns(); }
              },
                [["", "全部状态"]].concat(Object.keys(RUN_STATUS_META).map(function (key) { return [key, RUN_STATUS_META[key][0]]; })).map(function (item) {
                  return h("option", { key: item[0], value: item[0] }, trText(item[1]));
                })
              ),
              h(YxButton, { text: "刷新", onClick: function () { loadRuns(); loadEngineStatus(); } }),
              h(YxButton, { text: "立即扫描", cls: "primary", onClick: scanNow })
            )
          ),
          !items.length
            ? h("div", { className: "dps-card" },
                h(YxEmpty, { title: "暂无运行记录", detail: "规则命中缺陷后会在这里生成运行台账" })
              )
            : h("div", { className: "yx-record-list" },
                items.map(function (run, index) { return h(YxRunCard, { key: run.id || index, run: run }); })
              )
        );
      }

      function confirmRun(run, decision) {
        var labels = { approve: "批准并继续实施", handoff: "转人工", reject: "忽略" };
        var submit = function () {
          return yxRpc("runs.confirm", { runId: run.id, decision: decision }).then(function (result) {
            yxToast(decision === "approve" ? "已批准，智能体继续实施" : decision === "handoff" ? "已转人工" : "已忽略");
            loadRuns();
            return result;
          });
        };
        // 批准是正向操作直接提交；转人工 / 忽略先确认
        if (decision === "approve") { submit().catch(function (error) { yxToast("操作失败：" + error.message, true); }); return; }
        yxConfirm("确认对缺陷 " + (run.serial || run.defectId) + " 执行「" + labels[decision] + "」？", submit, { title: labels[decision], danger: true, okLabel: labels[decision] });
      }

      function openRunDetail(runId) {
        var dialog = yxModal("运行详情", true);
        dialog.body.append(empty("正在读取", runId));
        yxRpc("runs.get", { runId: runId }).then(function (run) {
          dialog.body.textContent = "";
          var head = yxNode("div", "yx-record-head");
          head.append(runBadge(run.status), yxNode("strong", "", (run.serial || run.defectId) + " " + (run.subject || "")));
          var meta = yxNode("div", "yx-record-meta");
          meta.append(yxNode("span", "", "规则：" + (run.policyName || run.policyId)));
          meta.append(yxNode("span", "", (POLICY_MODE_META[run.mode] || {}).label || run.mode));
          meta.append(yxNode("span", "", shortDateTime(run.startedAt) + (run.endedAt ? " → " + shortDateTime(run.endedAt) : "") + (run.durationMs ? " · " + Math.round(run.durationMs / 1000) + " 秒" : "")));
          dialog.body.append(head, meta);
          if (run.error) dialog.body.append(yxNode("div", "yx-note", "失败原因：" + run.error));

          var steps = yxNode("div", "yx-record-list");
          (run.steps || []).forEach(function (step) {
            var row = yxNode("article", "yx-record");
            var stepHead = yxNode("div", "yx-record-head");
            stepHead.append(yxNode("span", "yx-badge ok", "✓"), yxNode("strong", "", RUN_STATUS_META[step.name] ? RUN_STATUS_META[step.name][0] : step.name));
            row.append(stepHead);
            if (step.detail) {
              var stepMeta = yxNode("div", "yx-record-meta");
              stepMeta.append(yxNode("span", "", step.detail));
              row.append(stepMeta);
            }
            if (step.at) {
              var stepFoot = yxNode("div", "yx-record-foot");
              stepFoot.append(yxNode("span", "yx-muted", shortDateTime(step.at)));
              row.append(stepFoot);
            }
            steps.append(row);
          });
          if ((run.steps || []).length) dialog.body.append(yxNode("h4", "", "步骤"), steps);

          var result = run.result || {};
          if (result.summary || result.rootCause || result.plan) {
            var card = yxNode("div", "yx-card");
            if (result.outcome) card.append(yxNode("p", "", "结论：" + (OUTCOME_META[result.outcome] || result.outcome)));
            if (result.summary) card.append(yxNode("p", "", "摘要：" + result.summary));
            if (result.rootCause) card.append(yxNode("p", "", "根因：" + result.rootCause));
            if (result.plan) card.append(yxNode("p", "", "方案：" + result.plan));
            if (result.risk) card.append(yxNode("p", "", "风险：" + result.risk));
            if (result.branch) card.append(yxNode("p", "", "分支：" + result.branch));
            if ((result.commits || []).length) card.append(yxNode("p", "", "提交：" + result.commits.join(" ")));
            if ((result.changedFiles || []).length) {
              var files = yxNode("ul", "");
              result.changedFiles.forEach(function (file) { files.append(yxNode("li", "", file)); });
              card.append(yxNode("p", "", "改动文件（" + result.changedFiles.length + "）："), files);
            }
            (result.verify || []).forEach(function (item) {
              card.append(yxNode("p", "", (item.ok ? "✅" : "❌") + " " + item.command));
            });
            if (result.mrUrl) {
              var mrLink = yxNode("a", "yx-link", result.mrUrl);
              mrLink.href = result.mrUrl;
              mrLink.target = "_blank";
              mrLink.rel = "noreferrer";
              card.append(yxNode("p", "", "合并请求："), mrLink);
            }
            dialog.body.append(yxNode("h4", "", "结果"), card);
          }
          if ((run.log || []).length) {
            var logList = yxNode("div", "yx-record-list");
            run.log.slice(-30).forEach(function (entry) {
              var row = yxNode("article", "yx-record");
              var logMeta = yxNode("div", "yx-record-meta");
              logMeta.append(yxNode("span", "", (entry.t ? entry.t + " " : "") + (entry.m || "")));
              row.append(logMeta);
              logList.append(row);
            });
            dialog.body.append(yxNode("h4", "", "日志（最近 " + Math.min(30, run.log.length) + " 条）"), logList);
          }

          dialog.foot.textContent = "";
          if (run.sessionId) {
            dialog.foot.append(yxButton("打开会话", "ai", function () { openRunSession(run); }));
          }
          if (run.status === "awaiting-confirm") {
            dialog.foot.append(yxButton("✓ 批准并修复", "primary", function () { confirmRun(run, "approve"); }));
            dialog.foot.append(yxButton("✍ 转人工", "", function () { confirmRun(run, "handoff"); }));
            dialog.foot.append(yxButton("✕ 忽略", "danger", function () { confirmRun(run, "reject"); }));
          }
          if (["queued", "fetching", "classifying", "agent-running", "submitting", "writeback"].indexOf(run.status) >= 0) {
            dialog.foot.append(yxButton("取消", "danger", function () {
              yxRpc("runs.cancel", { runId: run.id }).then(function () { yxToast("已请求取消"); loadRuns(); }).catch(function (error) { yxToast("取消失败：" + error.message, true); });
            }));
          }
          if (["needs-human", "failed", "canceled", "interrupted"].indexOf(run.status) >= 0) {
            dialog.foot.append(yxButton("重试", "", function () {
              yxRpc("runs.retry", { runId: run.id }).then(function () { yxToast("已重新入队"); dialog.close(); loadRuns(); }).catch(function (error) { yxToast("重试失败：" + error.message, true); });
            }));
          }
          dialog.foot.append(yxButton("关闭", "", dialog.close));
        }).catch(function (error) {
          dialog.body.textContent = "";
          dialog.body.append(empty("读取失败", error.message));
          dialog.foot.textContent = "";
          dialog.foot.append(yxButton("关闭", "", dialog.close));
        });
      }

      // 运行详情 → 打开该次运行的智能体会话（会话留在工作区内，可继续人工接手）。
      function openRunSession(run) {
        if (!yxHost.openSession && !(hostService("sessions") && typeof hostService("sessions").open === "function")) { yxToast("会话服务尚未就绪，请重启页面后重试", true); return; }
        try {
          openSession(run.sessionId);
          yxToast("已打开运行会话");
        } catch (error) {
          yxToast("打开会话失败：" + (error instanceof Error ? error.message : String(error)), true);
        }
      }

      // 云效「编排 · 待确认」子页：React 卡片；裁决仍走 confirmRun（批准/转人工/忽略）。
      function YxInboxPage() {
        var inbox = (state.runs.items || []).filter(function (run) { return run.status === "awaiting-confirm"; });
        var actions = h("div", { className: "yx-actions" },
          h(YxButton, { text: "刷新", onClick: function () { loadRuns(); } })
        );
        if (!inbox.length) {
          return h(React.Fragment, null, actions,
            h("div", { className: "dps-card" },
              h(YxEmpty, { title: "没有待确认的分析", detail: "「先析后确认」规则的分析结论会出现在这里，裁决后智能体才会实施修复" })
            )
          );
        }
        return h(React.Fragment, null, actions,
          h("div", { className: "yx-record-list" },
            inbox.map(function (run) {
              var result = run.result || {};
              var changed = result.changedFiles || [];
              var statusMeta = RUN_STATUS_META[run.status] || [run.status || "未知", ""];
              return h("article", { key: run.id || run.defectId || run.serial, className: "yx-record yx-tile-card tone-run" },
                h("div", { className: "yx-record-head" },
                  h("span", { className: "dps-badge " + statusMeta[1] }, trText(statusMeta[0])),
                  h("strong", null, trText((run.serial || run.defectId) + " " + (run.subject || "")))
                ),
                h("div", { className: "yx-record-meta" },
                  h("span", null, trText("规则：" + (run.policyName || run.policyId))),
                  result.rootCause ? h("span", null, trText("根因：" + result.rootCause)) : null,
                  result.plan ? h("span", null, trText("方案：" + result.plan)) : null,
                  result.risk ? h("span", null, trText("风险：" + result.risk)) : null,
                  changed.length ? h("span", null, trText("涉及：" + changed.slice(0, 6).join("、") + (changed.length > 6 ? " 等" : ""))) : null
                ),
                h("div", { className: "yx-record-foot" },
                  h("span", { className: "dps-muted" }, trText(shortDateTime(run.startedAt))),
                  h("div", { className: "yx-actions" },
                    run.sessionId ? h(YxButton, { text: "打开会话", cls: "ai", onClick: function () { openRunSession(run); } }) : null,
                    h(YxButton, { text: "✓ 批准并修复", cls: "primary", onClick: function () { confirmRun(run, "approve"); } }),
                    h(YxButton, { text: "✍ 转人工", onClick: function () { confirmRun(run, "handoff"); } }),
                    h(YxButton, { text: "✕ 忽略", cls: "danger", onClick: function () { confirmRun(run, "reject"); } })
                  )
                )
              );
            })
          )
        );
      }

      // 旧画布只读：仅展示历史流程定义；执行已全部收编到规则引擎。
      // 云效「编排 · 旧版画布」子页：只读节点与端口由 React 渲染；连线在挂载后的 useEffect 中由 drawFlowEdges 绘制。
      function YxFlowNode({ node }) {
        var type = FLOW_NODE_TYPES[node.tp] || FLOW_NODE_TYPES[Object.keys(FLOW_NODE_TYPES)[0]];
        return h("div", {
          className: "yx-flow-node", "data-nid": node.id,
          style: { left: node.x + "px", top: node.y + "px" }
        },
          h("span", { className: "yx-flow-node-glyph", style: { background: type.color } }, trText(type.glyph)),
          h("div", { className: "yx-flow-node-text" },
            h("b", null, trText(node.name)),
            h("span", null, trText(flowNodeSub(node)))
          ),
          h("span", { className: "yx-flow-node-state" }),
          h("button", {
            type: "button", className: "yx-flow-port", "data-side": "in", "data-nid": node.id,
            "aria-label": node.name + " 入口"
          }),
          h("button", {
            type: "button", className: "yx-flow-port", "data-side": "out", "data-nid": node.id,
            "aria-label": node.name + " 出口"
          })
        );
      }
      function YxFlowCanvas({ flow }) {
        return h("div", { className: "yx-flow-shell" },
          h("div", { className: "dps-callout yx-flow-readonly-note" }, trText("旧版画布（只读）：仅展示历史流程定义，节点与连线不可编辑；执行已由规则引擎接管。")),
          h("div", { className: "yx-flow-canvas", "aria-label": "旧版编排画布（只读）" },
            h("div", { className: "yx-flow-stage" },
              h("svg", { className: "yx-flow-edges" }),
              (flow.nodes || []).map(function (node) { return h(YxFlowNode, { key: node.id, node: node }); })
            )
          )
        );
      }
      function YxLegacyCanvasPage() {
        var flow = activeFlow();
        var items = state.flows.items || [];
        var select = h("select", {
          className: "dps-select", "aria-label": "选择旧编排", defaultValue: String(state.flows.active || 0),
          onChange: function (event) { state.flows.active = Number(event.target.value) || 0; render(); }
        },
          items.length
            ? items.map(function (item, index) { return h("option", { key: item.id || index, value: String(index) }, trText(item.name)); })
            : h("option", { value: "" }, trText("暂无旧编排"))
        );
        var actions = h("div", { className: "yx-actions" },
          select,
          h("span", { className: "dps-muted" }, trText("只读展示；这些流程的执行已由规则引擎接管，可在 Phase 2 归档删除。"))
        );
        if (!flow) {
          return h(React.Fragment, null, actions,
            h("div", { className: "dps-card" },
              h(YxEmpty, { title: "没有旧版画布编排", detail: "" })
            )
          );
        }
        return h(React.Fragment, null, actions, h(YxFlowCanvas, { flow: flow }));
      }

      function flowStage() { return main.querySelector(".yx-flow-stage"); }

      function flowSvg() { return main.querySelector(".yx-flow-edges"); }

      function flowPorts(node, side) {
        return side === "out" ? { x: node.x + 172, y: node.y + 25 } : { x: node.x, y: node.y + 25 };
      }

      function flowEdgePath(a, b) {
        var dx = b.x - a.x;
        var sign = dx < 0 ? -1 : 1;
        var distance = Math.max(34, Math.min(110, Math.abs(dx) * 0.5));
        var cx1, cy1, cx2, cy2;
        if (Math.abs(dx) < 40) {
          var dy = b.y - a.y;
          var vertical = Math.max(28, Math.min(90, Math.abs(dy) * 0.5)) * (dy < 0 ? -1 : 1);
          cx1 = a.x; cy1 = a.y + vertical; cx2 = b.x; cy2 = b.y - vertical;
        } else {
          cx1 = a.x + sign * distance; cy1 = a.y; cx2 = b.x - sign * distance; cy2 = b.y;
        }
        return "M" + a.x + "," + a.y + " C" + cx1 + "," + cy1 + " " + cx2 + "," + cy2 + " " + b.x + "," + b.y;
      }

      function drawFlowEdges() {
        var svg = flowSvg();
        var flow = activeFlow();
        if (!svg || !flow) return;
        var stage = flowStage();
        svg.setAttribute("width", Math.max(640, stage ? stage.offsetWidth : 640));
        svg.setAttribute("height", Math.max(600, stage ? stage.offsetHeight : 600));
        var parts = [];
        flow.edges.forEach(function (edge) {
          var from = flow.nodes.find(function (node) { return node.id === edge.f; });
          var to = flow.nodes.find(function (node) { return node.id === edge.t; });
          if (!from || !to) return;
          parts.push({ path: flowEdgePath(flowPorts(from, "out"), flowPorts(to, "in")), label: edge.label || "", mid: flowPorts(from, "out"), end: flowPorts(to, "in") });
        });
        svg.textContent = "";
        parts.forEach(function (item) {
          var base = document.createElementNS("http://www.w3.org/2000/svg", "path");
          base.setAttribute("d", item.path);
          if (item.cls) base.setAttribute("class", item.cls);
          svg.append(base);
          if (item.label) {
            var label = document.createElementNS("http://www.w3.org/2000/svg", "text");
            label.setAttribute("class", "yx-flow-elabel");
            label.setAttribute("x", Math.round((item.mid.x + item.end.x) / 2));
            label.setAttribute("y", Math.round((item.mid.y + item.end.y) / 2) - 8);
            label.setAttribute("text-anchor", "middle");
            label.textContent = item.label;
            svg.append(label);
          }
        });
      }

      function renderFlowStates() {
        // 旧画布只读：执行状态已迁移到规则引擎的运行台账，这里保留空实现以兼容绘制入口。
      }

      // ---- 生命周期：由项目工作台在云效模式下驱动（渲染进其内容区与页头插槽；侧栏由项目工作台按 navInfo 绘制） ----
      // 视口尺寸变化：当前列表页每页条数按新宽高重算（防抖 350ms），变化时重新加载列表。
      function watchViewport() {
        if (onViewportResize) return;
        onViewportResize = function () {
          window.clearTimeout(defectResizeTimer);
          defectResizeTimer = window.setTimeout(function () {
            if (!selectedProject()) return;
            if (state.tab === "defects") {
              if (computeDefectPageSize() !== state.defects.pageSize) loadDefects();
              return;
            }
            if (applyAdaptivePageSize(state.tab)) adaptivePageSizeFor(state.tab).reload();
          }, 350);
        };
        window.addEventListener("resize", onViewportResize);
      }
      // 当前页签需要的首屏数据（挂载与切换账号 / 项目后调用）
      function loadTabData() {
        if (state.tab === "defects" && selectedProject()) { loadDefects(); loadDefectFilterOptions(); }
        else if (state.tab === "pipelines" && selectedProject()) loadPipelines();
        else if (state.tab === "dashboard") loadDashboard();
        if (state.tab === "overview" && !state.workspacesLoaded) {
          state.workspacesLoaded = true;
          loadWorkspaces();
        }
        if (state.tab === "code" && !state.code.loaded) loadCodeRepos();
        if (state.tab === "tests" && !state.tests.loaded) loadTestPlans();
        if (state.tab === "packages" && !state.packages.loaded) loadPackageRepos();
        if (state.tab === "flows") {
          if (!state.flows.loaded) loadFlows();
          if (!state.policies.loaded) loadPolicies();
          loadRuns();
          loadEngineStatus();
          startFlowsPolling();
        } else {
          stopFlowsPolling();
        }
      }
      function start() {
        if (started) return;
        started = true;
        // 未读数变化：侧栏角标同步；停在缺陷页时重绘（通知面板显示最近检查结果）
        if (notifier && !unsubscribeNotifier) unsubscribeNotifier = notifier.subscribe(function () {
          yxHost.syncSide();
          if (main && state.tab === "defects") render();
        });
        watchViewport();
        loadState().then(function () {
          yxHost.syncSide();
          if (main) render();
          loadTabData();
        }).catch(function (error) { yxToast(error instanceof Error ? error.message : String(error), true); });
      }
      function stop() {
        if (unsubscribeNotifier) unsubscribeNotifier();
        unsubscribeNotifier = null;
        unmountYxReact();
        if (onViewportResize) window.removeEventListener("resize", onViewportResize);
        onViewportResize = null;
        if (defectResizeTimer) { clearTimeout(defectResizeTimer); defectResizeTimer = null; }
        stopFlowsPolling();
        started = false;
      }
      // 侧栏绘制所需的状态快照
      function navInfo() {
        const account = selectedAccount();
        const project = selectedProject();
        const engine = state.engine.status;
        let engineText = "";
        if (engine) engineText = !engine.available ? "规则引擎 不可用" : engine.scanning ? "规则引擎 扫描中" : "规则引擎 运行中";
        return {
          tab: state.tab,
          subtitle: account ? account.name + (project ? " · " + project.name : " · 未选择项目") : "尚未配置账号",
          unread: notifier ? notifier.snapshot().unreadCount : 0,
          engine: engineText
        };
      }

      return {
        // 渲染进项目工作台传入的内容区（section 内的 div）与页头插槽
        render: function (container, slot) { main = container || null; headSlot = slot || null; render(); },
        start: start,
        stop: stop,
        setTab: setTab,
        openNotifiedDefects: openNotifiedDefects,
        navInfo: navInfo,
        // 侧栏账号 / 项目切换菜单用
        accountInfo: function () { return { accounts: state.server.accounts || [], selectedAccountId: state.server.selectedAccountId || "" }; },
        selectAccount: function (id) {
          return id === state.server.selectedAccountId ? Promise.resolve() : yxRpc("account.select", { accountId: id })
            .then(function () { state.projects = []; return loadState(); })
            .then(function () { return notifier ? notifier.refresh() : null; })
            .then(function () { notificationAssigneesScope = ""; render(); loadTabData(); });
        }
      };
    }

    var ALLOWED_TAGS = new Set(["A", "BLOCKQUOTE", "BR", "CODE", "DEL", "DIV", "EM", "FIGCAPTION", "FIGURE", "H1", "H2", "H3", "H4", "H5", "H6", "HR", "IMG", "LI", "OL", "P", "PRE", "S", "SPAN", "STRONG", "TABLE", "TBODY", "TD", "TH", "THEAD", "TR", "U", "UL"]);
    var SHARED_ATTRS = new Set(["title"]);
    var TAG_ATTRS = { A: new Set(["href"]), IMG: new Set(["src", "alt", "width", "height"]), TD: new Set(["colspan", "rowspan"]), TH: new Set(["colspan", "rowspan"]) };

    function safeUrl(value, image) {
      var text = String(value || "").trim();
      if (!text) return "";
      if (image && /^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(text)) return text;
      try { var parsed = new URL(text, window.location.origin); return ["http:", "https:"].indexOf(parsed.protocol) >= 0 ? parsed.href : ""; } catch (error) { return ""; }
    }

    function formatBytes(value) {
      var size = Number(value) || 0;
      if (size <= 0) return "";
      var units = ["B", "KB", "MB", "GB"];
      var index = 0;
      while (size >= 1024 && index < units.length - 1) { size /= 1024; index += 1; }
      return (index ? size.toFixed(1) : String(Math.round(size))) + " " + units[index];
    }

    // 优先 blob 保存（可指定文件名）；云效 OSS 直链不允许跨域请求时退回新窗口由浏览器处理。
    function downloadFile(url, fileName) {
      fetch(url, { cache: "no-store" }).then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.blob();
      }).then(function (blob) {
        var objectUrl = URL.createObjectURL(blob);
        var link = yxNode("a");
        link.href = objectUrl;
        link.download = fileName || "附件";
        overlayHost().append(link);
        link.click();
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(objectUrl); }, 4000);
      }).catch(function () {
        window.open(url, "_blank", "noopener");
      });
    }

    // —— 缺陷图片预览与右键复制 ————————————————————————————————————————————
    // 桌面端宿主没有统一的图片右键菜单/预览能力（Mac 上右键无反应），由插件自己实现：
    // 点击富文本图片 → 全屏预览层；右键 → 预览/复制图片/下载菜单。
    // 复制优先走宿主 RPC 换取 base64（无跨域限制），退回直接 fetch，统一转 PNG 后写剪贴板。

    function base64ToBlob(data, mediaType) {
      var binary = atob(String(data || ""));
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return new Blob([bytes], { type: mediaType || "image/png" });
    }

    function blobToPngBlob(blob) {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(blob);
        var image = new Image();
        image.onload = function () {
          try {
            var canvas = document.createElement("canvas");
            canvas.width = image.naturalWidth || image.width;
            canvas.height = image.naturalHeight || image.height;
            if (!canvas.width || !canvas.height) throw new Error("图片尺寸异常");
            canvas.getContext("2d").drawImage(image, 0, 0);
            canvas.toBlob(function (png) {
              URL.revokeObjectURL(url);
              if (png) resolve(png); else reject(new Error("图片转码 PNG 失败"));
            }, "image/png");
          } catch (error) { URL.revokeObjectURL(url); reject(error instanceof Error ? error : new Error(String(error))); }
        };
        image.onerror = function () { URL.revokeObjectURL(url); reject(new Error("图片解码失败")); };
        image.src = url;
      });
    }

    function blobToBase64(blob) {
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () {
          var text = String(reader.result || "");
          var index = text.indexOf(",");
          resolve(index >= 0 ? text.slice(index + 1) : text);
        };
        reader.onerror = function () { reject(new Error("图片数据读取失败")); };
        reader.readAsDataURL(blob);
      });
    }

    // 最后的兜底：把图片放进离屏可编辑区并选中，走 execCommand("copy") 旧式复制。
    // 该路径不经过异步剪贴板的权限检查，只要文档持有用户手势即可。
    function copyImageViaSelection(dataUrl) {
      return new Promise(function (resolve, reject) {
        var holder = document.createElement("div");
        holder.contentEditable = "true";
        holder.style.cssText = "position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0";
        var image = new Image();
        image.onload = function () {
          holder.append(image);
          overlayHost().append(holder);
          var range = document.createRange();
          range.selectNodeContents(holder);
          var selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          var copied = false;
          try { copied = document.execCommand("copy"); } catch (error) { copied = false; }
          selection.removeAllRanges();
          holder.remove();
          if (copied) resolve();
          else reject(new Error("当前环境不支持写入图片剪贴板，请改用下载"));
        };
        image.onerror = function () { reject(new Error("当前环境不支持写入图片剪贴板，请改用下载")); };
        image.src = dataUrl;
      });
    }

    // PNG blob 写入剪贴板，三级回退：
    // 1) 桌面端宿主用系统工具写剪贴板（macOS osascript / Windows PowerShell），与渲染进程权限无关；
    // 2) navigator.clipboard（web profile、普通浏览器）；
    // 3) execCommand 选中图片复制。
    // callRpc 由调用方传入（闭包内桥接 rpcArgs）；仅浏览器环境（web profile）下可为空。
    function writeImageToClipboard(pngBlob, callRpc) {
      return blobToBase64(pngBlob).then(function (base64) {
        var hostTask = callRpc
          ? callRpc("clipboard.write_image", { data: base64 }).then(function (result) {
              return Boolean(result && result.supported);
            }, function () { return false; })
          : Promise.resolve(false);
        return hostTask.then(function (hostWritten) {
          if (hostWritten) return;
          var dataUrl = "data:image/png;base64," + base64;
          if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
            return navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]).catch(function () {
              return copyImageViaSelection(dataUrl);
            });
          }
          return copyImageViaSelection(dataUrl);
        });
      });
    }

    // info: { url, name, defectId, fileId, callRpc }；fileId 缺失或宿主取图失败时退回直接 fetch。
    function copyImageToClipboard(info) {
      var viaFetch = function () {
        return fetch(info.url, { cache: "no-store" }).then(function (response) {
          if (!response.ok) throw new Error("下载图片失败（HTTP " + response.status + "）");
          return response.blob();
        }).then(blobToPngBlob);
      };
      var task = info.defectId && info.fileId && info.callRpc
        ? info.callRpc("defect.attachment.data", { defectId: info.defectId, fileId: info.fileId }).then(function (result) {
            if (!result || !result.data) throw new Error("宿主未返回图片数据");
            return blobToPngBlob(base64ToBlob(result.data, result.mediaType));
          }).catch(viaFetch)
        : viaFetch();
      return task.then(function (pngBlob) { return writeImageToClipboard(pngBlob, info.callRpc); });
    }

    function copyDefectImage(getInfo) {
      yxToast("正在复制图片…");
      copyImageToClipboard(getInfo()).then(function () {
        yxToast("图片已复制到剪贴板");
      }).catch(function (error) {
        yxToast(error instanceof Error ? error.message : String(error), true);
      });
    }

    // ---- 云效全局浮层（React）：图片灯箱 / 图片右键菜单 / 应用内通知 ----
    // 状态放在模块级小 store 里；由工作台 .dps-global-layer 内的一个 React root 声明式渲染。
    let yxOverlayState = { preview: null, menu: null, notice: null };
    const yxOverlayListeners = new Set();
    let yxOverlaySeq = 0;
    function setYxOverlay(patch) {
      yxOverlayState = { ...yxOverlayState, ...patch };
      for (const listener of [...yxOverlayListeners]) listener();
    }
    function subscribeYxOverlay(listener) {
      yxOverlayListeners.add(listener);
      return () => { yxOverlayListeners.delete(listener); };
    }
    function getYxOverlayState() { return yxOverlayState; }

    function clearInAppNotification() {
      if (yxOverlayState.notice) setYxOverlay({ notice: null });
    }

    function closeImagePreview() {
      if (yxOverlayState.preview) setYxOverlay({ preview: null });
    }

    function openImagePreview(info) {
      closeImageMenu();
      setYxOverlay({
        preview: {
          id: ++yxOverlaySeq,
          url: info.url || "",
          name: info.name || "",
          defectId: info.defectId,
          fileId: info.fileId,
          callRpc: info.callRpc
        }
      });
    }

    function closeImageMenu() {
      if (yxOverlayState.menu) setYxOverlay({ menu: null });
    }

    function openImageContextMenu(event, getInfo) {
      closeImageMenu();
      setYxOverlay({ menu: { id: ++yxOverlaySeq, x: event.clientX, y: event.clientY, getInfo } });
    }

    function YxImagePreview({ preview }) {
      const [src, setSrc] = React.useState(preview.url);
      const [zoom, setZoom] = React.useState(false);
      const refreshedRef = React.useRef(false);
      const srcRef = React.useRef(src);
      srcRef.current = src;
      React.useEffect(() => {
        const onKeydown = (event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          closeImagePreview();
        };
        document.addEventListener("keydown", onKeydown, true);
        return () => document.removeEventListener("keydown", onKeydown, true);
      }, []);
      const infoOf = () => ({ url: srcRef.current, name: preview.name, defectId: preview.defectId, fileId: preview.fileId, callRpc: preview.callRpc });
      // 直链时效性：预览图加载失败且有附件 ID 时，实时换取 base64 重试一次。
      const onError = () => {
        if (!preview.defectId || !preview.fileId || !preview.callRpc || refreshedRef.current) return;
        refreshedRef.current = true;
        preview.callRpc("defect.attachment.data", { defectId: preview.defectId, fileId: preview.fileId }).then((result) => {
          if (result && result.data) setSrc("data:" + (result.mediaType || "image/png") + ";base64," + result.data);
        }).catch(() => {});
      };
      return h("div", {
        className: "yx-lightbox",
        onClick: (event) => { if (event.target === event.currentTarget) closeImagePreview(); }
      },
        h("div", { className: "yx-lightbox-bar" },
          h("strong", null, preview.name || "图片预览"),
          h("div", { className: "yx-lightbox-actions" },
            h("button", { type: "button", className: "dps-btn", onClick: () => copyDefectImage(infoOf) }, "复制图片"),
            h("button", { type: "button", className: "dps-btn", onClick: () => downloadFile(srcRef.current, preview.name) }, "下载"),
            h("button", { type: "button", className: "dps-btn", onClick: closeImagePreview }, "关闭")
          )
        ),
        h("div", {
          className: "yx-lightbox-stage" + (zoom ? " yx-zoom" : ""),
          onClick: (event) => { if (event.target === event.currentTarget) closeImagePreview(); }
        },
          h("img", {
            alt: preview.name || "图片预览",
            src,
            onClick: (event) => { event.stopPropagation(); setZoom((value) => !value); },
            onContextMenu: (event) => {
              event.preventDefault();
              event.stopPropagation();
              openImageContextMenu(event, infoOf);
            },
            onError
          })
        )
      );
    }

    function YxImageMenu({ menu }) {
      const ref = React.useRef(null);
      const [position, setPosition] = React.useState({ left: 0, top: 0 });
      React.useLayoutEffect(() => {
        const node = ref.current;
        const host = overlayHost();
        if (!node) return;
        const rect = node.getBoundingClientRect();
        const hostRect = host.getBoundingClientRect();
        setPosition({
          left: Math.max(8, Math.min(menu.x - hostRect.left, hostRect.width - rect.width - 8)),
          top: Math.max(8, Math.min(menu.y - hostRect.top, hostRect.height - rect.height - 8))
        });
      }, [menu]);
      React.useEffect(() => {
        const close = () => closeImageMenu();
        const timer = setTimeout(() => {
          document.addEventListener("click", close, true);
          document.addEventListener("contextmenu", close, true);
          window.addEventListener("blur", close);
          window.addEventListener("resize", close);
        }, 0);
        return () => {
          clearTimeout(timer);
          document.removeEventListener("click", close, true);
          document.removeEventListener("contextmenu", close, true);
          window.removeEventListener("blur", close);
          window.removeEventListener("resize", close);
        };
      }, []);
      const items = [
        ["预览图片", () => openImagePreview(menu.getInfo())],
        ["复制图片", () => copyDefectImage(menu.getInfo)],
        ["下载图片", () => { const info = menu.getInfo(); downloadFile(info.url, info.name); }]
      ];
      return h("div", { className: "yx-ctxmenu", ref, style: { left: position.left + "px", top: position.top + "px" } },
        items.map((item) => h("button", {
          key: item[0],
          type: "button",
          onClick: () => { closeImageMenu(); item[1](); }
        }, item[0])));
    }

    function YxGlobalNotice({ notice }) {
      return h("div", { className: "yx-global-notice", role: "alert" },
        h("strong", null, "新增 " + notice.count + " 个缺陷需修复"),
        h("span", null, "状态为待确认或再次打开，请及时处理。"),
        h("div", { className: "yx-global-notice-actions" },
          h("button", { type: "button", onClick: clearInAppNotification }, "关闭"),
          h("button", {
            type: "button",
            className: "primary",
            onClick: () => {
              clearInAppNotification();
              if (typeof notice.onOpen === "function") notice.onOpen(notice.items || []);
            }
          }, "查看缺陷")
        )
      );
    }

    function YxOverlayHost() {
      const overlay = React.useSyncExternalStore(subscribeYxOverlay, getYxOverlayState, getYxOverlayState);
      return h(React.Fragment, null,
        overlay.notice ? h(YxGlobalNotice, { notice: overlay.notice }) : null,
        overlay.preview ? h(YxImagePreview, { key: "preview-" + overlay.preview.id, preview: overlay.preview }) : null,
        overlay.menu ? h(YxImageMenu, { key: "menu-" + overlay.menu.id, menu: overlay.menu }) : null
      );
    }

    // 详情/评论里的图片统一接入：左键预览、右键菜单。src 可能在加载失败后被刷新，
    // 因此复制/下载时实时读取当前 src。callRpc 用于宿主侧取图/写剪贴板。
    function wireDefectImage(element, defectId, fileId, name, callRpc) {
      var getInfo = function () { return { url: element.src, name: name, defectId: defectId, fileId: fileId, callRpc: callRpc }; };
      element.addEventListener("click", function (event) { event.preventDefault(); openImagePreview(getInfo()); });
      element.addEventListener("contextmenu", function (event) {
        event.preventDefault(); event.stopPropagation();
        openImageContextMenu(event, getInfo);
      });
    }

    function appendJsonMl(parent, value) {
      if (value === null || value === undefined || value === false) return;
      if (typeof value === "string" || typeof value === "number") { parent.append(document.createTextNode(String(value))); return; }
      if (!Array.isArray(value) || !value.length || typeof value[0] !== "string") return;
      var tag = value[0].toLowerCase(); var hasAttrs = value[1] && typeof value[1] === "object" && !Array.isArray(value[1]); var offset = hasAttrs ? 2 : 1;
      if (tag === "root" || !ALLOWED_TAGS.has(tag.toUpperCase())) { value.slice(offset).forEach(function (child) { appendJsonMl(parent, child); }); return; }
      var element = document.createElement(tag); var attrs = hasAttrs ? value[1] : {};
      Object.keys(attrs).forEach(function (key) { var item = attrs[key]; if (typeof item === "string" || typeof item === "number") element.setAttribute(key, String(item)); });
      value.slice(offset).forEach(function (child) { appendJsonMl(element, child); }); parent.append(element);
    }

    function richSource(content, format) {
      var text = String(content || "");
      if (String(format || "").toUpperCase() === "MARKDOWN") { var pre = yxNode("pre", "", text); return pre.outerHTML; }
      var trimmed = text.trim();
      if (trimmed.charAt(0) !== "{" && trimmed.charAt(0) !== "[") return text;
      try {
        var parsed = JSON.parse(trimmed); var template = document.createElement("template");
        if (Array.isArray(parsed)) appendJsonMl(template.content, parsed);
        else if (parsed && typeof parsed === "object") { if (typeof parsed.htmlValue === "string" && parsed.htmlValue.trim()) return parsed.htmlValue; if (parsed.jsonMLValue) appendJsonMl(template.content, parsed.jsonMLValue); }
        return template.innerHTML || text;
      } catch (error) { return text; }
    }

    function renderRich(container, content, format, attachments, defectId, callRpc) {
      if (!String(content || "").trim()) { container.append(yxNode("div", "yx-muted", "暂无内容")); return; }
      var template = document.createElement("template"); template.innerHTML = richSource(content, format);
      Array.from(template.content.querySelectorAll("*")).forEach(function (element) {
        if (!ALLOWED_TAGS.has(element.tagName)) { element.replaceWith.apply(element, Array.from(element.childNodes)); return; }
        if (element.tagName === "IMG") {
          var allValues = Array.from(element.attributes).map(function (attr) { return attr.value; }).join(" ");
          var attachment = (attachments || []).find(function (item) { return item.fileId && allValues.indexOf(item.fileId) >= 0; });
          if (attachment) {
            element.setAttribute("src", attachment.url);
            // 云效文件直链有时效性，加载失败时实时换取新的下载地址重试一次。
            element.addEventListener("error", function () {
              if (!defectId || !attachment.fileId || !callRpc || element.dataset.refreshed) return;
              element.dataset.refreshed = "1";
              callRpc("defect.attachment.link", { defectId: defectId, fileId: attachment.fileId }).then(function (result) {
                var url = safeUrl(result && result.url);
                if (url) element.setAttribute("src", url);
              }).catch(function () {});
            });
          }
        }
        var allowed = TAG_ATTRS[element.tagName] || new Set();
        Array.from(element.attributes).forEach(function (attr) { if (!SHARED_ATTRS.has(attr.name) && !allowed.has(attr.name)) element.removeAttribute(attr.name); });
        if (element.tagName === "IMG") { var src = safeUrl(element.getAttribute("src"), true); if (!src) { element.remove(); return; } element.src = src; element.loading = "lazy"; wireDefectImage(element, defectId || "", (attachment && attachment.fileId) || "", (attachment && attachment.fileName) || element.getAttribute("alt") || "图片", callRpc); }
        if (element.tagName === "A") { var href = safeUrl(element.getAttribute("href")); if (!href) element.removeAttribute("href"); else { element.href = href; element.target = "_blank"; element.rel = "noopener noreferrer"; } }
      });
      container.append(template.content);
      // 图片统一收进横向缩略图条：避免描述里的大图逐张占满整页；
      // 缩略图横向并排、过多自动换到下一排，点击全屏预览与右键菜单（wireDefectImage）保留。
      // 注意：fragment append 后子节点已移入 container，须从 container 里查找。
      var richImages = Array.from(container.querySelectorAll("img"));
      if (richImages.length) {
        var strip = yxNode("div", "yx-imgstrip");
        richImages.forEach(function (img) { strip.append(img); });
        container.append(strip);
      }
    }

    // —— 缺陷“处理”到 DSH 工作区会话 ————————————————————————————————————————
    // 处理弹窗把缺陷详情转成一段纯文本（标题 + 概要 + 描述）和若干张图片：
    // 草稿模式写入新会话输入框（不发送），立即处理模式直接 prompt 发送。
    var IMAGE_MEDIA_TYPE_BY_SUFFIX = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
    var HANDLE_IMAGE_LIMIT = 8;

    function fileImageMediaType(file) {
      if (!file) return "";
      var suffix = String(file.suffix || "").replace(/^\./, "").toLowerCase();
      var matched = /\.([a-z0-9]+)$/i.exec(String(file.fileName || ""));
      return IMAGE_MEDIA_TYPE_BY_SUFFIX[suffix] || (matched && IMAGE_MEDIA_TYPE_BY_SUFFIX[matched[1].toLowerCase()]) || "";
    }

    function imageCandidates(attachments) {
      var result = [];
      (Array.isArray(attachments) ? attachments : []).forEach(function (file) {
        if (!file || !file.fileId) return;
        var mediaType = fileImageMediaType(file);
        if (!mediaType) return;
        result.push({ fileId: file.fileId, fileName: String(file.fileName || "") || "图片", mediaType: mediaType });
      });
      return result.slice(0, HANDLE_IMAGE_LIMIT);
    }

    function htmlToText(value) {
      var template = document.createElement("template");
      template.innerHTML = String(value || "");
      var text = "";
      var BLOCK = /^(?:P|DIV|H[1-6]|LI|TR|BLOCKQUOTE|PRE|TABLE|FIGURE|FIGCAPTION|HR|UL|OL|SECTION|ARTICLE)$/;
      function walk(current) {
        for (var child = current.firstChild; child; child = child.nextSibling) {
          if (child.nodeType === 3) { text += child.nodeValue; continue; }
          if (child.nodeType !== 1) continue;
          var tag = child.tagName;
          if (tag === "BR") { text += "\n"; continue; }
          // 图片已经作为会话附件单独上传，正文里不再保留占位文字。
          if (tag === "IMG") continue;
          var block = BLOCK.test(tag);
          if (block) text += "\n";
          walk(child);
          if (block) text += "\n";
        }
      }
      walk(template.content);
      return text.replace(/[\u00a0\t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    }

    function plainDescription(detail) {
      var value = String((detail && detail.description) || "");
      if (!value.trim()) return "";
      var format = String((detail && detail.descriptionFormat) || "RICHTEXT").toUpperCase();
      var text = format === "MARKDOWN"
        ? value.replace(/!\[[^\]]*\]\([^)]*\)/g, "")
        : htmlToText(richSource(value, format));
      if (text.length > 6000) text = text.slice(0, 6000) + "\n……（描述过长已截断）";
      return text.trim();
    }

    // 会话内容只保留缺陷标题；描述仅在含文字时附在后面（纯图片描述不显示“缺陷描述”）。
    // 编号、状态、负责人、附件列表和评论都不带入。
    function buildHandleText(detail) {
      var item = detail && detail.defect || {};
      var lines = [String(item.subject || "").trim() || "未命名缺陷"];
      var description = plainDescription(detail);
      if (description) lines.push("", "缺陷描述：", description);
      return lines.join("\n").slice(0, 8000);
    }

    function base64ToFile(image) {
      var binary = atob(image.data);
      var bytes = new Uint8Array(binary.length);
      for (var index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      var extension = String(image.mediaType || "").split("/")[1] || "png";
      return new File([bytes], image.name || "缺陷图片." + extension, { type: image.mediaType || "image/png" });
    }

    // ---- 挂载：主页面组件（main slot） ----
    function TabView() {
      const hostRef = React.useRef(null);
      React.useEffect(() => {
        if (!hostRef.current) return undefined;
        const workspace = createWorkspace(null);
        workspace.mount(hostRef.current);
        return () => workspace.dispose();
      }, []);
      return h("div", {
        ref: hostRef,
        className: "dps-slot-host",
        style: { width: "100%", height: "100%", minHeight: 0 }
      });
    }

    // 侧栏入口图标组件：接收 { size }，返回图标元素
    function tabIcon(size) {
      return h("span", {
        style: {
          display: "inline-grid", placeItems: "center",
          width: size + "px", height: size + "px", borderRadius: "5px",
          background: "linear-gradient(135deg,#0ea5e9,#4f46e5)",
          color: "#fff", fontSize: Math.max(8, Math.round(size * 0.36)) + "px",
          fontWeight: 700, lineHeight: 1
        }
      }, "PM");
    }
    function PanelIcon({ size }) { return tabIcon(size || 20); }

    function apply(ctx) {
      const existingStyle = document.getElementById(STYLE_ID);
      const style = existingStyle || el("style");
      if (!existingStyle) {
        style.id = STYLE_ID;
        style.textContent = CSS;
        document.head.append(style);
      }
      if (!React || typeof React.createElement !== "function") {
        console.warn("[dsh-project-sync] React 不可用，跳过渲染");
        return;
      }

      // 宿主 Client locale：注册本插件字典；切换语言时重绘已挂载的工作台（命令式 DOM 在这里订阅）
      try {
        ctx.inject(["locale"], (scope) => {
          scope.effect(() => scope.locale.register(LOCALE_NS, LOCALE_DICTS), "dsh-project-sync: locale dictionaries");
          scope.effect(() => {
            localeT = scope.locale.bind(LOCALE_NS);
            localeId = scope.locale.getLocale().active;
            return () => { localeT = null; localeId = null; };
          }, "dsh-project-sync: locale binding");
          scope.effect(() => {
            let active = scope.locale.getLocale().active;
            return scope.locale.subscribe(() => {
              const next = scope.locale.getLocale().active;
              // 仅字典注册也会触发通知；只有语言真正切换才重绘，避免无谓刷新打断输入
              if (next === active) return;
              active = next;
              localeId = next;
              for (const workspace of [...mountedWorkspaces]) {
                try { workspace.rerender(); } catch (error) {
                  console.warn("[dsh-project-sync] locale redraw skipped:", error instanceof Error ? error.message : error);
                }
              }
            });
          }, "dsh-project-sync: locale redraw");
        });
      } catch (error) {
        console.warn("[dsh-project-sync] locale skipped:", error instanceof Error ? error.message : error);
      }

      // 宿主客户端服务：本插件 immediately 装载，ctx.get 取不到稍后提供的服务，须走 ctx.inject 注入
      try {
        ctx.inject(["sessions", "uiWorkspace"], (scope) => {
          scope.effect(() => {
            hostServices.sessions = scope.sessions || null;
            hostServices.uiWorkspace = scope.uiWorkspace || null;
            return () => { hostServices.sessions = null; hostServices.uiWorkspace = null; };
          }, "dsh-project-sync: host session services");
        });
      } catch (error) {
        console.warn("[dsh-project-sync] host session services skipped:", error instanceof Error ? error.message : error);
      }
      try {
        ctx.inject(["conversation"], (scope) => {
          scope.effect(() => {
            hostServices.conversation = scope.conversation || null;
            return () => { hostServices.conversation = null; };
          }, "dsh-project-sync: host conversation service");
        });
      } catch (error) {
        console.warn("[dsh-project-sync] host conversation service skipped:", error instanceof Error ? error.message : error);
      }

      // DSH 输入框 @ 菜单：列出会话所在工作区绑定项目的文档（只返回元数据；引用是逻辑编号，不占用 / 不依赖工作区文件）
      try {
        ctx.inject(["inputTriggers"], (scope) => {
          const inputTriggers = scope.inputTriggers || (typeof scope.get === "function" ? scope.get("inputTriggers") : null);
          if (!inputTriggers || typeof inputTriggers.registerSource !== "function") return;
          scope.effect(() => inputTriggers.registerSource(createPmDocRefSource()), "dsh-project-sync: @ doc reference source");
        });
      } catch (error) {
        console.warn("[dsh-project-sync] @ doc reference source skipped:", error instanceof Error ? error.message : error);
      }
      // 会话消息里的 [[DOC-xxx]]：注册文本规则 + 自定义节点渲染（文档引用 chip）
      try {
        ctx.inject(["uiConversation"], (scope) => {
          const uiConversation = scope.uiConversation || (typeof scope.get === "function" ? scope.get("uiConversation") : null);
          if (!uiConversation || !uiConversation.userText || typeof uiConversation.userText.register !== "function") return;
          scope.effect(() => uiConversation.userText.register(pmDocRefRule), "dsh-project-sync: doc reference user-text rule");
        });
      } catch (error) {
        console.warn("[dsh-project-sync] doc reference user-text rule skipped:", error instanceof Error ? error.message : error);
      }
      try {
        ctx.slots.inject("conversation.user.text.node", () => ctx.slots.register({
          name: "conversation.user.text.node",
          key: PM_DOC_REF_RULE_ID,
          priority: 100
        }, DocRefChip));
      } catch (error) {
        console.warn("[dsh-project-sync] doc reference chat renderer skipped:", error instanceof Error ? error.message : error);
      }

      // 主工作区表面：点击侧栏入口后整个主区域渲染本工作台
      ctx.slots.inject("main", () => ctx.slots.register({ name: "main", key: "dsh-project-sync" }, TabView));

      // 左侧栏入口（与 dsh-media-desk 同一机制）
      ctx.effect(() => {
        let stop = null;
        const install = () => {
          stop?.();
          stop = ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
            name: "sidebar.panellist",
            id: "dsh-project-sync",
            order: 6,
            label: () => tr("app.name")
          }, PanelIcon));
        };
        install();
        return () => { stop?.(); };
      }, "dsh-project-sync: sidebar entry");

      // 可选：better-sidebar 插件存在时，额外注册为它的一个标签页（防御式，失败不影响上面两个入口）
      const tryBetterSidebar = (bsCtx) => {
        const bs = bsCtx?.betterSidebar ?? bsCtx?.get?.("betterSidebar");
        if (typeof bs?.registerTab !== "function") return;
        bsCtx.effect(() => bs.registerTab({
          id: "dsh-project-sync:workbench",
          title: () => tr("app.name"),
          description: () => tr("app.betterDescription"),
          icon: (size) => tabIcon(size),
          order: 60,
          single: true,
          component: TabView
        }), "dsh-project-sync: better-sidebar tab");
      };
      try {
        if (typeof ctx.inject === "function") ctx.inject(["betterSidebar"], tryBetterSidebar);
        else tryBetterSidebar(ctx);
      } catch (error) {
        console.warn("[dsh-project-sync] better-sidebar tab skipped:", error);
      }

      ctx.effect(() => () => { if (!existingStyle) style.remove(); }, "dsh-project-sync: style");
    }

    return { inject: ["slots"], apply };
  }
});
