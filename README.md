# dsh-project-sync · 项目工作台

> 让 agent 与人围绕同一份项目数据工作的全栈项目管理工作台，以「功能模块」为流程单元。
>
> A full-stack project workbench for DSH that turns *requirements → split plan → confirmation → dependency scheduling → execution → review → spec capture* into one shared workflow for humans and agents.

![version](https://img.shields.io/badge/version-0.4.0-4f46e5)
![platform](https://img.shields.io/badge/DSH-plugin-0ea5e9)
![storage](https://img.shields.io/badge/storage-local%20JSON-a56207)
![UI](https://img.shields.io/badge/UI-vanilla%20DOM%20·%20no%20build-17754c)

---

## 它解决什么问题

用 coding agent 做完整项目时，常见的断点是：

- **需求还在讨论，agent 已经开始写代码** —— 没有「先确认再执行」的门；
- **按前端 / 后端拆任务** —— 每个切片都无法端到端交付，联调变成另一场事故；
- **不知道现在能做什么、被谁阻塞** —— 依赖关系只存在于对话或人脑里；
- **审核停留在聊天里** —— 审核结论不会改任务状态、不会进任务描述、不会沉淀成规范；
- **需求改了文档没改** —— 规范和约定散落在本地文件，换设备 / 换会话就丢。

`dsh-project-sync` 把这些收进同一份项目数据：agent 负责起草、拆分、实现、审核与记录，人只在关键确认点做决定。

## 核心理念

| # | 原则 | 落地方式 |
|---|---|---|
| 1 | **功能模块即流程单元** | 顶层任务 = 功能模块（默认 `fullstack`，前后端一起交付）；子任务按步骤拆（接口 → 库表 → 后端 → 前端 → 联调）；确需按层拆分必须填写原因 |
| 2 | **先确认后执行** | agent 产出的拆分方案一律是草稿需求；用户逐条确认或打回（打回必填意见）后才能拆任务 |
| 3 | **依赖显式、状态自动推导** | 模块与任务均可声明 `dependsOn`；环形依赖拒绝保存；`可开工 / 被阻塞` 由系统推导，不手工维护 |
| 4 | **审核是流程节点，不是聊天** | 先落库 `REV` 记录并快照变更集，再分析；结论自动写回审核记录、任务状态 / 描述、会话纪要与活动流 |
| 5 | **人只在关键确认点** | 确认拆分、验收通过、打回、忽略某条意见、采纳规范建议由人完成；agent 不能自验收 |
| 6 | **规范先行、变更留痕** | 执行前必须读启用规范；规范修改必填原因并留版；需求变更同步关联文档并留版；审核发现可一键沉淀为规范 |
| 7 | **渐进披露** | 系统提示区只放「知道有这套流程」的几行字，详细步骤放在按需加载的运行时技能里 |

## 工作流

```mermaid
flowchart LR
  subgraph design["设计模式 design"]
    A[材料 / 总览文档] --> B["pm_propose_plan\n草稿需求 + 模块依赖 + 待确认问题"]
    B --> C{用户确认?}
    C -- 打回（附意见） --> D["修订需求（写变更记录、同步文档）"]
    D --> B
    C -- 确认定稿 --> E["排阶段 · 拆功能模块任务\n（继承模块依赖）"]
  end
  subgraph fix["执行 / 修复模式 fix"]
    E --> F["领取可开工任务\n读验收标准 + 规范"]
    F --> G["实现 · 写交接"]
    G --> H["pm_review_start\n落库 REV + 快照变更集"]
    H --> I["pm_review_report\n五维 findings + 符合度"]
    I -- 通过 --> J[任务进入待验收]
    J --> K{用户验收 / 裁决}
    I -- 不通过 --> L["任务自动回到进行中\n意见写入任务描述"]
    L --> F
    I -. 根因是约定缺失 .-> M["pm_update_spec\n规范留版（必填原因）"]
  end
```

## 功能总览

### 工作台（侧栏「项目工作台」）

| 页签 | 能做什么 |
|---|---|
| **概览** | 项目状态、**design / fix 模式建议**（附可解释信号）、可点击统计卡片（可开工 / 被阻塞 / 待确认 / 未关闭审核 / 会话纪要）、当前阶段进度与最近动态 |
| **主流程（4 步）** | 常驻步骤条：**① 总览文档 → ② 拆分方案 → ③ 任务执行 → ④ 审核验收**；维护阶段收敛为 3 步（需求 / 缺陷 → 任务执行 → 审核验收）；每步 ✓ / ● / ○（待确认与未关闭审核带琥珀色提醒角标），不锁死，本步就绪后给出「下一步」按钮 |
| **拆分方案** | agent 草稿需求逐条**确认定稿 / 编辑并修订**、**批量确认草稿**；低频与危险操作（编辑 / 变更 / 打回 / 删除）收进行尾 `⋯` 菜单；已定稿需求支持**拆成任务**或一键查看关联任务；文档待同步徽标与一键同步 |
| **任务执行** | 顶部**自动拆分**卡（没有需求 → 发起规划会话；草稿待确认 → 去确认方案；已定稿未拆 → 勾选后「拆成任务」）；任务树（最多 3 级），每行收敛为 1 个主按钮 = 下一步：**认领 → 提验收（可先审核）→ 验收通过**，执行会话 / 拆子任务 / 写交接 / 取消收进 `⋯`；被阻塞任务点击阻塞标签直达前置任务；「手动添加」只填标题和说明 |
| **审核验收** | 审核记录整行点击切换详情；两个发起入口：**审核未提交代码** / **按会话记录审核**（多选会话）；待分析状态一键**发起审核会话**；详情含变更集快照、五维 findings（可逐条忽略）、会话要求逐条对照、**规范沉淀建议 → 一键采纳**、绿色**验收通过** / 打回裁决 |
| **模块与依赖（可选）** | 辅助入口，不阻塞主流程（拆方案/拆任务自动维护）：依赖关系图（按拓扑分层，颜色 = 可开工 / 进行中 / 被阻塞）；编辑依赖时做**环形依赖检测**；仅未确认依赖的模块高亮「确认依赖」 |
| **阶段（可选）** | 辅助入口，不阻塞主流程：里程碑卡片与目标、计划完成日期；顶层任务全部完成 → 绿色「标记阶段完成」；跳过阶段时全部顶层任务完成且无未关闭审核同样可转入维护阶段 |
| **会话** | 项目关联的 DSH 会话纪要（摘要 / 决策 / 产出 / 引用徽标 / 模式徽标 / 要求清单）；多选会话实时联动「按所选会话审核 (N)」；可从本机工作区会话关联 |
| **规范** | 按分类条目化管理；修改必填原因并留版；版本历史查看与回滚、启停与删除收进行尾 `⋯`；来源标记（人工 / 审核沉淀 / 阶段复盘） |
| **动态** | 全项目变更时间线 |

### 两种审核（核心闭环）

| 类型 | 描述来源 | 流程 |
|---|---|---|
| **未提交代码**（`working-tree`） | 当前任务的描述 / 需求验收标准 / 关联文档 / 启用规范 | `pm_review_start` 落库并快照 `git status` + `git diff HEAD` 的变更集（HEAD、文件、+/-、diff 哈希）→ agent 按**五维清单**（范围 / 符合度 / 规范 / 质量 / 文档）分析 → `pm_review_report` |
| **按会话记录**（`sessions`） | 用户指定的若干 DSH 会话 | `pm_review_start(type: sessions, sessionIds)` 落库并自动关联未关联会话 → `pm_session_read` 有界读取会话内容 → 抽取「要求清单」逐条判定 `met / partial / unmet / n/a` 并附证据 → `pm_review_report` |

**自动联动规则**（审核记录与任务回退自动，验收保留给用户）：

| 事件 | 审核状态 | 任务状态 | 其它 |
|---|---|---|---|
| 审核通过 | `passed` | `doing → review`（待验收） | 任务描述追加审核摘要；会话审核写回会话纪要 `outputs`；活动流记录 |
| 审核不通过 | `failed` | 自动回到 `doing`（可配置为仅提示） | 主要意见写入任务描述；会话审核写回纪要 |
| 用户验收通过 | `closed` | `review → done` | 记录裁决人 / 时间；提示阶段或项目可推进 |
| 用户打回 | `closed` | 回到 `doing` | 打回意见写入交接记录 |
| 忽略某条 finding | — | 不变 | 记录裁决人；该条标记 `ignored` |
| 采纳规范建议 | — | 不变 | 一键沉淀为规范条目（留版，来源：审核） |
| 超时未报告（30 分钟） | `stale` | 不变 | 列表按时间自动推导 |

### 文档同步与规范沉淀

- **需求变更**：修改标题 / 说明 / 验收标准时写入 `changeLog`（时间、修改人、原因），自动追加到关联文档（`docRefs`，未关联则写总览）的「## 变更记录」节并留版；相关任务标记「需求已变更」。
- **文档留版**：每次保存自动留版本（上限 50），可查看历史与回滚；正文支持 `[[DOC-001]]` / `[[REQ-001]]` / `[[TASK-001]]` 交叉引用。
- **规范留版**：修改规范内容必须填写 `reason`；保留 `revisions[]`（内容 / 原因 / 来源 / 作者），可回滚；审核报告的 `specSuggestions` 可被用户一键采纳为规范。

### 模式识别与记录

- `pm_get_context` 返回 `suggestedMode`（`design` / `fix`）与 `signals`：项目状态（creating / maintaining）、进行中任务、待确认需求、最近会话模式、项目默认模式打分。
- 会话记录可保存 `mode`、`expectations`（要求清单）、`reviewRefs`；`/pm plan` 自动记为设计模式，`/pm execute` 记为修复模式；工作台「会话」页可手动切换模式徽标。

## 截图

| 拆分方案（确认门） | 模块与依赖（自动推导） |
|---|---|
| ![拆分方案](docs/img/proposal.png) | ![模块与依赖](docs/img/modules.png) |

| 任务执行（阻塞 / 下一步） | 审核（落库 → 报告 → 裁决） |
|---|---|
| ![任务执行](docs/img/tasks.png) | ![审核](docs/img/reviews.png) |

> 截图来自真实 `client.js` 的无头渲染校验。其它可视化材料：
>
> - [交互原型 docs/PROTOTYPE.html](docs/PROTOTYPE.html) —— 单文件、可点击、可修改数据（localStorage），含右侧「Agent 会话模拟」面板
> - [需求文档 docs/REQUIREMENTS.html](docs/REQUIREMENTS.html) —— v0.4 需求基线（目标、工作流、功能需求、状态机、数据模型、Agent 接口、差距审核、路线图）
> - [实现说明 docs/DETAIL.md](docs/DETAIL.md) —— v0.4 实际实现的功能、字段、RPC、工具与规则

## 安装

### 作为 DSH 本地链接插件

在 DSH profile（例如 `~/.dsh/profiles/desktop/package.json`）中添加本地链接并加入 bundles：

```json
{
  "dependencies": {
    "dsh-project-sync": "link:E:/develop/code/plugin/dsh_plugin/dsh-project-sync"
  },
  "dsh": {
    "profile": {
      "bundles": ["dsh-project-sync"]
    }
  }
}
```

然后在该 profile 目录安装依赖（`pnpm install`）并重启 DSH。打开侧边栏「项目工作台」即可使用。

> 插件依赖 DSH 宿主提供的 `tools`、`webServer`、`sessionQuery`、`skills`、`commands`、`agents`、`systemPrompt` 服务；缺失的可选服务会静默降级（不影响其余功能）。

## 快速上手

1. **新建项目**：打开「项目工作台」→ 新建项目（代号 / 名称），同一步可绑定本机 DSH 工作区；创建后直接进入总览文档。
2. **让 agent 出拆分方案**：在工作台总览文档 / 会话页点「发起规划会话」，会自动在绑定工作区新建会话、跳到该会话并在输入框预填短提示词：流程文件用宿主内置 `@` 文件引用 chip（只显示 `plan.md`），后面跟模式 id 与项目代号，即 `按 [plan.md] 的流程执行（plan · 项目 P1）`；回车发送即可。流程细节在插件 `playbooks/plan.md` 里，不占输入框。也可在已绑定工作区的会话里手动输入 `/pm plan`（或直接说「按需求文档拆一下功能」）。agent 会自动加载 `pm-plan` 技能，起草总览并调用 `pm_propose_plan` 落库草稿需求 + 模块依赖 + 待确认问题。
   - 同类能力已泛化：会话页「新建会话」（`playbooks/custom.md`）、任务抽屉「执行会话」（`playbooks/execute.md` + 任务号）、审核详情「发起审核会话」（`playbooks/review.md` + 审核号）、任务页 / 需求行 / 任务行「让 agent 拆分」（`playbooks/breakdown.md` + 需求或任务编号）都会在绑定工作区新建会话、跳转并预填短提示词。
3. **确认或打回**：在工作台「拆分方案」页逐条确认 / 打回（`/pm confirm REQ-001`、`/pm reject REQ-001 意见` 也可以）。
4. **拆任务**：任务页顶部「自动拆分」卡会列出已定稿但还没拆的需求，点「让 agent 拆分」（或需求行 / 任务行「拆分」）发起拆分会话，agent 调用 `pm_plan_phases` 与 `pm_break_down_tasks`：每个功能模块建一个顶层任务（前后端一起），大任务再按步骤拆子任务；任务自动继承模块依赖。要手工补充时用「手动添加」，只填标题和说明，其余属性在任务详情里改。
5. **执行与审核**：`/pm execute TASK-001` → agent 读验收标准与规范、认领、实现、写交接；提验收前用 `/pm review` 或任务行「审核」先发起审核，审核结论自动写回任务状态与描述。
6. **验收 / 裁决**：人在审核页或任务行完成验收通过、打回、忽略意见、采纳规范建议。
7. **按会话审核**：在「会话」页多选会话 →「按会话记录审核」，或用 `/pm review-sessions <会话id…>`。
8. **换设备续作**：新设备绑定工作区后，agent 调 `pm_get_context` 即可拿到项目状态、模式建议、可开工任务、最近交接、未关闭审核与启用规范。

## Agent 接口

### 运行时技能（按描述自动加载，无需每次指定）

| 技能 | 场景 |
|---|---|
| `pm-plan` | 设计 / 规划：起草总览 → 拆分方案（草稿需求 + 模块依赖 + 待确认问题）→ 等确认 / 按打回意见修订 → 排期并建功能模块任务 |
| `pm-execute` | 执行 / 修复：领取可开工任务 → 先读验收标准 / 文档 / 规范 → 实现 → 写交接 → 提验收前自审 |
| `pm-review-diff` | 未提交代码审核：先落库并快照变更集 → 五维清单分析 → `pm_review_report` |
| `pm-review-sessions` | 按会话记录审核：先落库 → 有界读取会话 → 抽取要求清单逐条核对 → 报告 |

### 斜杠命令 `/pm`

| 命令 | 说明 |
|---|---|
| `/pm context` | 项目上下文摘要（模式建议、可开工 / 被阻塞、待确认、未关闭审核、文档待同步） |
| `/pm plan [材料]` | 切换到设计模式并启动 agent 生成 / 修订拆分方案 |
| `/pm confirm <REQ…>` / `/pm reject <REQ> <意见>` | 直接落库确认 / 打回草稿需求 |
| `/pm execute [TASK]` | 启动 agent 执行任务（先读规范再动手） |
| `/pm review [TASK\|REV]` | 未提交代码审核：先落库 `REV` 再交给 agent 分析 |
| `/pm review-sessions <会话id…>` | 按会话记录审核当前改动 |
| `/pm handoff <TASK> <文本>` | 直接落库写交接 |
| `/pm spec [内容]` | 交给 agent 新增 / 修订规范（必填原因） |

### 工具（19 个 `pm_*`）

| 工具 | 说明 |
|---|---|
| `pm_list_projects` | 列出本设备绑定的项目，标出当前会话所在工作区对应的项目 |
| `pm_get_context` | 换设备 / 开始工作入口：项目状态、模式建议、步骤条、阶段进度、可开工 / 被阻塞任务、待确认需求、未关闭审核、最近交接、启用规范 |
| `pm_propose_plan` | 设计模式核心：一次事务写入拆分方案（草稿需求 + 验收标准 + 模块依赖 + 待确认问题） |
| `pm_update_requirement` | 更新需求（确认 / 打回 / 变更记录 / 同步文档）；已打回需先修订再确认 |
| `pm_create_requirements` | 批量建需求；`fromOverview=true` 从总览「功能清单」生成并回写 `[[REQ-00x]]` |
| `pm_plan_modules` / `pm_set_dependencies` | 批量规划模块 / 设置模块或任务依赖（环检测，首次设置视为已确认） |
| `pm_plan_phases` | 批量规划阶段 / 里程碑 |
| `pm_break_down_tasks` | 建功能模块顶层任务（须挂已定稿需求）或按 `parentCode` 按步骤拆子任务 |
| `pm_update_task` | 认领（被阻塞拒绝）、改状态 / 进度 / 依赖，可同时写交接；返回父任务汇总与阶段 / 项目推进提示 |
| `pm_handoff` | 写结构化交接记录 |
| `pm_review_start` | 发起审核并落库（`working-tree` 快照 git 变更集；`sessions` 按会话 id），幂等 |
| `pm_review_report` | 提交审核结论（findings / expectations / specSuggestions），自动联动任务、描述、会话纪要与活动流 |
| `pm_session_read` | 有界读取 DSH 会话内容（用户 / 助手文本，工具调用只返回名称） |
| `pm_link_session` | 把当前会话作为沟通记录关联到项目（纪要、决策、产出、模式、要求清单） |
| `pm_get_doc` / `pm_update_doc` | 读文档树 / 正文；更新自动留版 |
| `pm_get_specs` / `pm_update_spec` | 读启用规范；按标题新增或更新（修改必填 `reason`） |

> 项目定位顺序：显式 `projectCode` → 当前会话 cwd → DSH 工作区注册表（最长前缀匹配）→ 本机绑定 → 静态配置 / 唯一绑定 / 唯一项目；当前工作区未绑定时明确报错，不猜测。

## 数据与配置

- **存储**：本地 JSON 文件（默认插件目录旁 `project-sync-data.json`，可通过配置 `file` 指定），`schemaVersion: 4`，旧 v3 数据自动迁移并补齐字段；实体带 `version` 字段（乐观锁预留）。
- **配置**（`cordis.patch.yml` / 插件配置）：

| 字段 | 说明 |
|---|---|
| `deviceName` | 设备名称（默认「本机」），绑定与交接记录会带上 |
| `localWorkspaceName` | 可选静态兜底；agent 工具优先按当前会话所在 DSH 工作区自动定位，通常无需配置 |
| `file` | 可选，数据文件路径；默认插件目录旁 `project-sync-data.json` |

- **项目设置**：项目代号 / 名称、生命周期状态（创建 / 维护 / 归档）、默认工作模式、审核策略（提验收时`提示审核 / 要求通过的审核 / 不检查`；审核不通过是否自动回到进行中）。
- **当前范围**：单用户（内置 `admin`）、无登录与权限体系；提交范围审核类型（`commit-range`）仅预留；任务看板 / 甘特图、整卷导出、MySQL 切换为后续版本。

## 开发与验证

```bash
# 语法检查
node --check index.js && node --check client.js

# 服务层冒烟（临时数据文件，不触碰真实数据）
node scripts/smoke.mjs
```

冒烟脚本覆盖：建项目 + 绑定 → 总览功能清单 → 拆分方案（草稿 + 模块依赖）→ 确认门 / 打回 / 变更同步文档 → 模块依赖与环检测 → 从定稿需求拆功能模块任务（继承依赖、阻塞校验）→ 两种审核（落库 → 报告 → 自动联动 → 裁决 → 规范沉淀）→ 会话模式与要求清单 → 发起会话（含拆分会话 breakdown）→ cwd → 工作区 → 绑定 → 项目定位 → 19 个 agent 工具 → `/pm` 命令 → 存储格式与 v3→v4 迁移。

## 目录结构

```
dsh-project-sync/
├─ index.js            # Host 侧：数据层 + service + RPC + 19 个工具 + 4 个技能 + /pm 命令 + 提示区
├─ client.js           # 工作台 UI（原生 DOM，无构建步骤，宿主 React 挂载）
├─ playbooks/          # 会话流程说明（plan / breakdown / execute / review / review-sessions / custom）
├─ cordis.patch.yml    # DSH bundle 配置补丁（默认配置）
├─ locale/             # 中文 / 英文 插件标题与描述
├─ icon.svg            # 插件图标
├─ docs/
│  ├─ REQUIREMENTS.html  # v0.4 需求基线（可浏览器直接打开）
│  ├─ PROTOTYPE.html     # 交互原型（localStorage，含 Agent 会话模拟面板）
│  ├─ DETAIL.md          # v0.4 实现说明（实体、规则、RPC、工具）
│  └─ img/               # 工作台截图
└─ scripts/
   └─ smoke.mjs          # 服务层全链路冒烟脚本
```

## 文档

- [需求文档（v0.4 基线）](docs/REQUIREMENTS.html)
- [交互原型](docs/PROTOTYPE.html)
- [实现说明 DETAIL.md](docs/DETAIL.md)

## 许可

私有项目，未声明开源许可。
