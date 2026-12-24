# dsh-project-sync · 项目工作台

> 让 agent 与人围绕同一份项目数据工作的轻量项目管理工作台：**固定概览文档（短）+ 自由格式、无分类的其他文档 + 任务（含任务记录）+ 审核**。
>
> A lightweight project workbench for DSH: one fixed concise overview doc + free-form, category-less docs + tasks (with records) + reviews; most tasks run directly, large tasks may be split by the agent in a conversation and must be human-approved before dispatch; review sessions are always newly created.

![version](https://img.shields.io/badge/version-0.6.0-4f46e5)
![platform](https://img.shields.io/badge/DSH-plugin-0ea5e9)
![storage](https://img.shields.io/badge/storage-local%20JSON-a56207)
![UI](https://img.shields.io/badge/UI-vanilla%20DOM%20·%20no%20build-17754c)

---

## 核心理念

| # | 原则 | 落地方式 |
|---|---|---|
| 1 | **概览短小，细节下沉** | 每个项目固定一篇概览文档，随需求增改变动，只写项目简介、项目规则、文档索引（指向其他文档）；细节放进自由格式、无分类的其他文档（可给人或 AI 看） |
| 2 | **任务为主单元** | 任务创建只留「和 agent 沟通」入口：agent 沟通后经 `pm_create_task` 落库（只写标题 + 说明，不选流程）；执行 / 审核按需发起；大任务拆分由 agent 在会话中按需提出（仍需人工审批）；完成由人点「完成」确认；不再有需求 / 模块 / 阶段 / 拆分方案确认门 |
| 3 | **大任务先拆后审** | 大任务由 agent 在会话中按需拆分并落库 → 待人工审批 → 批准后子任务按依赖排队执行；打回附意见后修订；父任务作为总任务汇总进度 |
| 4 | **审核独立新会话** | 任务结束后点「审核」；任务详情只有一个「审核（新会话）」入口，审核记录先落库，再新建独立审核会话，绝不复用任务执行会话；结果留在审核页 |
| 5 | **结果各归其位** | 文档在文档页、执行结果与交接在任务页、审核结论在审核页、会话纪要在会话页 |
| 6 | **提示词内置** | 任务创建 / 文档 / 执行 / 审核流程提示词都内置在 `playbooks/`，常用入口一键预填；大任务拆分由 `pm-split` 运行时技能在会话中按需加载；不用手输规则；不生成 `plan.md` |
| 7 | **结果卡短提示、任务内作答** | 执行结果用轻量标签写入交接（状态 / 结论 / 要点 / 待选择 / 待提供），工作台解析成有重点的结果卡：单选直接点选、多选勾选后提交，SQL 结果 / 日志等补充在专用输入框提交；全部答完点「发送给 Agent」，由工作台以插件任务通知（可展开的上下文注入行）把回答写回原执行会话并唤醒 agent 继续，**不显示成蓝色用户聊天气泡**、不覆盖已有草稿；agent 读取 `responses` 继续；等待用户输入期间不显示审核 / 完成入口；旧纯文本交接原样折叠兼容 |

## 页面

| 页签 | 能做什么 |
|---|---|
| **概览** | 统计卡、概览文档预览、待审批拆分、顶层任务、最近动态 |
| **文档** | 项目固定概览文档 + 其他文档清单与正文；文档没有分类；工作台不提供新建文档入口（新文档由 agent 在文档会话中经 `pm_update_doc` 创建，用户自定义文档可直接放在工作区目录）；编辑信息 / 历史版本与回滚 / 删除（概览文档固定存在，不可删除）；正文由文档会话与 agent 沟通后经 `pm_update_doc` 写入并留版；「和 agent 沟通」可先多选文档（勾选弹窗默认选中当前文档），一次会话沟通多篇并按所选文档逐一写入留版；DSH 输入框 `@` 菜单的「项目文档」分组也可直接引用当前项目的文档（逻辑引用 `[[DOC-xxx]]`） |
| **任务** | 任务创建只保留「和 agent 沟通」入口（agent 经 `pm_create_task` 落库，只写标题 + 说明）；任务树与状态；执行会话、审核、继续、完成、重开均按需发起（工作台不提供拆分按钮）；完成由人点「完成」确认（agent 不得自行置 done）；任务详情含交接、执行会话、审核记录、子任务；最新结果解析为结果卡（置顶下一步提示 + 一句话结论 + 要点）：有「待选择」显示选项按钮、有「待提供」显示专用输入框（未提交的内容刷新后保留），列表行标出待你选择 / 待你提供；全部答完才出现主操作「发送给 Agent」，点击后打开原执行会话，由 Host 以 `project-task-answer` 来源的插件通知写回原会话并唤醒 agent（聊天流里是一条可展开的「上下文注入 / 已提交任务结果卡回答」行，不是用户气泡；不覆盖用户已有草稿，无执行会话则新建）；发完后任务标记「已发送」，改答后自动标回「已回答」可重发；结果卡仍等待用户回答时，行内菜单与详情底部都不显示「审核」「标记待审核」「完成」，避免误点直接完成；agent 判定完成时提示「待你确认」并给出「完成」「继续沟通」；旧纯文本交接折叠展示且保留历史；待审批拆分可批准或打回；详情抽屉带对话框语义、焦点圈定、Esc 关闭并保持右上角关闭按钮可见可点 |
| **审核** | 审核记录与详情：变更集快照、五维 findings（可忽略）、会话要求逐条核对、裁决记录、验收通过 / 打回；发起审核会话 |
| **会话** | 项目关联会话纪要；新建通用会话；从本机工作区关联；按所选会话审核 |
| **动态** | 全项目变更时间线 |

## 工作流

```mermaid
flowchart LR
  subgraph docs["文档"]
    A[概览文档<br/>固定一篇·简介 / 规则 / 文档索引] --> B[其他文档<br/>自由格式 · 无分类]
  end
  subgraph tasks["任务"]
    C[和 agent 沟通创建任务<br/>标题 + 说明] --> D{大任务?}
    D -- 否 --> E[按需执行会话<br/>内置 execute.md]
    D -- 是 / 会话中发现 --> F[在当前会话里 agent 提出拆分<br/>pm-split 落库待审批]
    F --> G{人工审批拆分}
    G -- 打回(意见，回到会话修订) --> F
    G -- 批准 --> H[子任务按依赖排队执行<br/>父任务作为总任务汇总]
    C --> M[人点「完成」确认]
    E --> M
    H --> M
  end
  subgraph review["审核"]
    E --> I[任务页点 审核]
    H --> I
    I --> J[落库 REV<br/>新建独立审核会话]
    J --> K[审核报告<br/>findings + 结论]
    K --> L[人在审核页验收 / 打回]
  end
  docs --> tasks
```

## 快速上手

1. **新建项目**：绑定本机 DSH 工作区；自动生成唯一一篇概览文档（固定存在）。
2. **写文档**：文档页 / 概览页「和 agent 沟通撰写 / 修改」打开文档多选弹窗（默认勾选当前文档），可一次勾选一篇或多篇再新建文档会话；agent 按 `playbooks/doc.md` 逐篇读取并更新所选文档，或经 `pm_update_doc(code: "new")` 新建文档（概览保持简短，细节放进其他文档）；需要从工作区资料生成整套文档时点「从工作区生成文档」（`playbooks/docs-init.md`：盘点 README / 目录 / 已有文档并核对源码 → 提议文档清单 → 写概览 + 多个子文档）；工作台没有新建文档按钮，用户自己维护的文档可直接放到工作区目录。
3. **和 agent 沟通建任务**：任务页「和 agent 沟通」新建任务沟通会话，agent 按 `playbooks/task.md` 沟通后用 `pm_create_task` 落库（只写标题 + 说明，不选优先级 / 执行 / 审核 / 拆分）。简单任务改完直接点「完成」；需要 agent 执行时点「执行」新建执行会话（`playbooks/execute.md`：读任务与文档、认领、实现、写交接并置「待审核」），不在执行会话里审核；之后可点「继续」打开最近一次执行会话接着处理（没有执行会话则新建），完成由人点「完成」确认。
4. **看结果卡、在任务里作答并直接发回原会话**：执行会话写交接时使用很短的固定标签，工作台自动渲染成结果卡：`状态`（完成 / 待处理 / 阻塞）+ `结论`（一句话）+ `要点`（≤5 条），需要人工时再加 `待选择`（`- 问题？选项：A. xx | B. xx`，单选按钮直接点选；标签写 `待选择（可多选）`，勾选多项后点「提交选择 / 更新选择」）或 `待提供`（`- 缺什么、用途 / 格式`，如 SQL 结果、日志，渲染为专用输入框）。每项先记录回答，全部答完后出现主按钮「发送给 Agent」：点击打开该任务原来的执行会话，由 Host 以 `project-task-answer` 来源的插件任务通知（`agent.followup` / sessionController，不伪造用户输入）把续作说明写回原会话并唤醒 agent，**不再显示为蓝色用户消息气泡**，而是收成一条可展开的「上下文注入 · project-task-answer · 已提交任务 TASK-xxx 的结果卡回答」行，嵌在同一会话的原流程里；也不需要再切到会话手动按发送，不覆盖用户原有草稿；任务没有执行会话时才新建。agent 在原会话里收到通知后调用 `pm_get_context(taskCode)` 读取 `responses`（含原问题和回答）继续处理。发送成功后回答标记 `sentAt`，标题变「已发送」；再次改答会清掉该项的 `sentAt`，重新显示「发送给 Agent」。只要结果卡还在等待用户输入（未答、已答未发、已发待回复），任务行和详情都不出现「审核」「标记待审核」「完成」，只保留作答与发送操作，避免误把任务直接完成。旧纯文本交接不丢，折叠兼容展示。格式说明只随执行流程加载（约数百 token 量级），不进入常规提示区，不增加普通对话上下文。
5. **大任务拆分**：没有单独的「拆分设计」按钮或会话。任务沟通 / 执行过程中需要拆分时，由 agent 在当前会话里给出子任务与顺序 / 冲突说明，确认后调用 `pm_break_down_tasks` 落库待审批。人工在任务页批准或打回；打回后在会话中按意见修订；批准后子任务按依赖排队执行，父任务作为总任务汇总进度与状态。
6. **审核**：任务结束后点「审核」→ 落库 REV → 自动新建独立审核会话（`playbooks/review.md`）；任务详情只保留一个「审核（新会话）」入口。审核结果留在审核页，人工验收通过或打回。需要按指定会话记录审核时，在审核页 / 会话页选择会话发起，同样新建独立审核会话（`review-sessions.md`）。
7. **会话与换设备**：所有会话与交接都落库；换设备绑定工作区后 agent 调 `pm_get_context` 即可继续。
8. **在 DSH 输入框中引用文档**：在与项目绑定的 DSH 工作区里的任意会话输入 `@`，菜单的「项目文档」分组会列出当前项目的文档（按标题 / 编号过滤，只取元数据）；选中后插入引用 chip，发送时序列化为 `[[DOC-xxx]]`。agent 按提示区约定用 `pm_get_doc` 读取当前正文（不是工作区文件路径）；文档当前存 JSON、以后迁到数据库都不影响这种引用方式。`@"..."` 仍只用于工作区文件路径。

## Agent 接口

### 工具（13 个 `pm_*`）

| 工具 | 说明 |
|---|---|
| `pm_list_projects` | 列出本设备绑定项目，标出当前工作区对应项目 |
| `pm_get_context` | 概览与其他文档清单、任务（可开工 / 被阻塞 / 待审批拆分）、我的任务、交接、未关闭审核、最近动态；可选 `taskCode` 读取该任务最新结果卡的完整回答（`responses`，含原问题）；不传时仅返回最近 20 条 / 每条 600 字预览 |
| `pm_create_task` | 创建任务（标题 + 说明，可一次多条）：默认 todo、P2；不选执行 / 审核 / 拆分流程 |
| `pm_update_task` | 认领 / 改状态 / 进度 / 说明 / 优先级 / 依赖，可同时写结果卡 / 交接；完工置 review（传入 done 会被拒绝，完成由用户点「完成」） |
| `pm_handoff` | 写结果卡 / 交接记录（状态 / 结论 / 要点，可选待选择 / 待提供；旧纯文本仍兼容） |
| `pm_break_down_tasks` | 会话内大任务拆分落库（子任务待人工审批，note 写顺序 / 冲突说明） |
| `pm_set_dependencies` | 设置任务依赖（环检测），调整执行顺序 / 冲突 |
| `pm_review_start` | 发起审核并落库（working-tree 快照 / sessions 指定会话），幂等 |
| `pm_review_report` | 提交审核结论（verdict / conformance / findings / expectations / summary），联动任务状态 |
| `pm_get_doc` / `pm_update_doc` | 读文档清单 / 正文；整篇写入或追加（自动留版）；`code: "new"` 新建文档 |
| `pm_link_session` / `pm_session_read` | 关联会话纪要 / 有界读取会话内容 |

### 运行时技能与 playbooks

| 技能 | Playbook | 场景 |
|---|---|---|
| `pm-task` | `playbooks/task.md` | 和 agent 沟通创建任务：整理成标题 + 说明并用 `pm_create_task` 落库，不执行 / 不拆分 |
| `pm-doc` | `playbooks/doc.md` | 写 / 改概览与文档（含新建；支持一次会话多篇目标文档）；只写列出的文档，不生成方案或任务 |
| `pm-doc` | `playbooks/docs-init.md` | 从工作区生成整套项目文档：概览（三节）+ 多个按主题拆分的子文档 |
| `pm-execute` | `playbooks/execute.md` | 执行普通任务并置 review，不自行审核 |
| `pm-split` | —（运行时技能，会话内按需加载） | 在任务沟通 / 执行会话中按需拆分大任务：先提拆分建议，确认后落库待人工审批 |
| `pm-review-diff` | `playbooks/review.md` | 独立审核会话：未提交代码审核 |
| `pm-review-sessions` | `playbooks/review-sessions.md` | 独立审核会话：按执行会话记录审核 |
| — | `playbooks/custom.md` | 通用会话 |

### 斜杠命令 `/pm`

`/pm context` · `/pm doc [DOC]` · `/pm execute [TASK]` · `/pm review [TASK|REV]`（落库并新建独立审核会话，不续用当前会话）· `/pm review-sessions <id…>` · `/pm handoff <TASK> <文本>`。

## 数据与配置

- 本地 JSON 存储（默认插件目录旁 `project-sync-data.json`，可通过配置 `file` 指定），`schemaVersion: 6`；文档没有分类，项目固定的概览文档用 `isOverview` 标记（v5 → v6 自动迁移）；旧 v4 数据（需求 / 模块 / 阶段 / 规范 / 拆分方案）保留在文件中但不再读写。
- 配置字段：`deviceName`（默认「本机」）、`localWorkspaceName`（可选静态兜底）、`file`（数据文件路径）、`defaultUserId`。
- 项目设置：仅名称与描述；项目生命周期状态、默认工作模式和提验收审核要求均不在界面展示或配置（旧数据字段保留兼容）。

## 开发与验证

```bash
node --check index.js && node --check client.js
node scripts/smoke.mjs
```

冒烟覆盖：建项目 + 概览模板 → 无分类其他文档 → 普通任务执行 / 阻塞 → 会话内大任务拆分待审批 / 打回 / 修订 / 批准 / 子任务排队 → 审核记录 + 新建独立审核会话 + 审核联动验收 → 13 个工具（含 `pm_create_task`、任务沟通会话与 agent 不得置 done）→ `/pm` 命令与 6 个技能 → 结果卡解析（单选 / 多选 / 完成 / 待处理 / 阻塞 / 旧纯文本回退）、选项 / 补充数据作答校验、改答覆盖与 `pm_get_context.responses` 续作 → schemaVersion 6 与 v4 数据兼容。

## 目录结构

```
dsh-project-sync/
├─ index.js            # Host 侧：数据层 + service + RPC + 13 个工具 + 6 个技能 + /pm 命令 + 提示区
├─ client.js           # 工作台 UI（原生 DOM，无构建步骤，宿主 React 挂载）
├─ playbooks/          # 内置流程提示词（task / doc / docs-init / execute / review / review-sessions / custom）；拆分为会话内 pm-split 技能
├─ cordis.patch.yml    # DSH bundle 配置补丁
├─ locale/             # 中文 / 英文插件元数据
├─ icon.svg
├─ docs/
│  ├─ REQUIREMENTS.html  # v0.6 需求基线（当前实现）
│  ├─ DETAIL.md          # v0.6 实现说明
│  └─ PROTOTYPE.html     # 交互原型（历史版本）
└─ scripts/
   └─ smoke.mjs          # 服务层冒烟脚本
```

## 文档

- [需求文档（v0.6 基线）](docs/REQUIREMENTS.html)
- [实现说明 DETAIL.md](docs/DETAIL.md)

## 许可

私有项目，未声明开源许可。
