# dsh-project-sync · 项目工作台

> 让 agent 与人围绕同一份项目数据工作的轻量项目管理工作台：**固定概览文档（短）+ 自由格式、无分类的其他文档 + 任务（含任务记录）+ 审核**。
>
> A lightweight project workbench for DSH: one fixed concise overview doc + free-form, category-less docs + tasks (with records) + reviews; most tasks run directly, large tasks are split-designed and human-approved before dispatch; review sessions are always newly created.

![version](https://img.shields.io/badge/version-0.5.0-4f46e5)
![platform](https://img.shields.io/badge/DSH-plugin-0ea5e9)
![storage](https://img.shields.io/badge/storage-local%20JSON-a56207)
![UI](https://img.shields.io/badge/UI-vanilla%20DOM%20·%20no%20build-17754c)

---

## 核心理念

| # | 原则 | 落地方式 |
|---|---|---|
| 1 | **概览短小，细节下沉** | 每个项目固定一篇概览文档，随需求增改变动，只写项目简介、项目规则、文档索引（指向其他文档）；细节放进自由格式、无分类的其他文档（可给人或 AI 看） |
| 2 | **任务为主单元** | 任务创建只留「和 agent 沟通」入口：agent 沟通后经 `pm_create_task` 落库（只写标题 + 说明，不选流程）；执行 / 拆分设计 / 审核按需发起；完成由人点「完成」确认；不再有需求 / 模块 / 阶段 / 拆分方案确认门 |
| 3 | **大任务先拆后审** | 少数大任务先「拆分设计」→ 落库待人工审批 → 批准后子任务按依赖排队执行；打回附意见后修订；父任务作为总任务汇总进度 |
| 4 | **审核独立新会话** | 任务结束后点「审核」；审核记录先落库，再新建独立审核会话，绝不复用任务执行会话；结果留在审核页 |
| 5 | **结果各归其位** | 文档在文档页、执行结果与交接在任务页、审核结论在审核页、会话纪要在会话页 |
| 6 | **提示词内置** | 任务创建 / 文档 / 执行 / 拆分设计 / 审核流程提示词都内置在 `playbooks/`，用户只需点按钮，不用手输规则；不生成 `plan.md` |

## 页面

| 页签 | 能做什么 |
|---|---|
| **概览** | 统计卡、概览文档预览、待审批拆分、顶层任务、最近动态 |
| **文档** | 项目固定概览文档 + 其他文档清单与正文；文档没有分类；工作台不提供新建文档入口（新文档由 agent 在文档会话中经 `pm_update_doc` 创建，用户自定义文档可直接放在工作区目录）；编辑信息 / 历史版本与回滚 / 删除（概览文档固定存在，不可删除）；正文由文档会话与 agent 沟通后经 `pm_update_doc` 写入并留版 |
| **任务** | 任务创建只保留「和 agent 沟通」入口（agent 经 `pm_create_task` 落库，只写标题 + 说明）；任务树与状态；执行会话、拆分设计、审核、完成、重开均按需发起；完成由人点「完成」确认（agent 不得自行置 done）；任务详情含交接、执行会话、审核记录、子任务 |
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
    D -- 是 --> F[拆分设计会话<br/>内置 breakdown.md]
    F --> G{人工审批拆分}
    G -- 打回(意见) --> F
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
2. **写文档**：文档页「和 agent 沟通撰写 / 修改」新建文档会话，agent 按 `playbooks/doc.md` 更新目标文档或经 `pm_update_doc(code: "new")` 新建文档（概览保持简短，细节放进其他文档）；工作台没有新建文档按钮，用户自己维护的文档可直接放到工作区目录。
3. **和 agent 沟通建任务**：任务页「和 agent 沟通」新建任务沟通会话，agent 按 `playbooks/task.md` 沟通后用 `pm_create_task` 落库（只写标题 + 说明，不选优先级 / 执行 / 审核 / 拆分）。简单任务改完直接点「完成」；需要 agent 执行时点「执行」新建执行会话（`playbooks/execute.md`：读任务与文档、认领、实现、写交接并置「待审核」），不在执行会话里审核；完成由人点「完成」确认。
4. **大任务拆分**：任务行「拆分设计」新建拆分会话；agent 输出拆分子任务与顺序/冲突说明并调用 `pm_break_down_tasks` 落库待审批。人工在任务页批准或打回；批准后子任务按依赖排队执行，父任务作为总任务汇总进度与状态。
5. **审核**：任务结束后点「审核」→ 落库 REV → 自动新建独立审核会话（`playbooks/review.md`）；审核结果留在审核页，人工验收通过或打回。有执行会话记录时可按记录审核（`review-sessions.md`）。
6. **会话与换设备**：所有会话与交接都落库；换设备绑定工作区后 agent 调 `pm_get_context` 即可继续。

## Agent 接口

### 工具（13 个 `pm_*`）

| 工具 | 说明 |
|---|---|
| `pm_list_projects` | 列出本设备绑定项目，标出当前工作区对应项目 |
| `pm_get_context` | 项目状态、概览与其他文档清单、任务（可开工 / 被阻塞 / 待审批拆分）、我的任务、交接、未关闭审核、最近动态 |
| `pm_create_task` | 创建任务（标题 + 说明，可一次多条）：默认 todo、P2；不选执行 / 审核 / 拆分流程 |
| `pm_update_task` | 认领 / 改状态 / 进度 / 说明 / 优先级 / 依赖，可同时写交接；完工置 review（传入 done 会被拒绝，完成由用户点「完成」） |
| `pm_handoff` | 写结构化交接记录 |
| `pm_break_down_tasks` | 大任务拆分设计落库（子任务待人工审批，note 写顺序 / 冲突说明） |
| `pm_set_dependencies` | 设置任务依赖（环检测），调整执行顺序 / 冲突 |
| `pm_review_start` | 发起审核并落库（working-tree 快照 / sessions 指定会话），幂等 |
| `pm_review_report` | 提交审核结论（verdict / conformance / findings / expectations / summary），联动任务状态 |
| `pm_get_doc` / `pm_update_doc` | 读文档清单 / 正文；整篇写入或追加（自动留版）；`code: "new"` 新建文档 |
| `pm_link_session` / `pm_session_read` | 关联会话纪要 / 有界读取会话内容 |

### 运行时技能与 playbooks

| 技能 | Playbook | 场景 |
|---|---|---|
| `pm-task` | `playbooks/task.md` | 和 agent 沟通创建任务：整理成标题 + 说明并用 `pm_create_task` 落库，不执行 / 不拆分 |
| `pm-doc` | `playbooks/doc.md` | 写 / 改概览与文档（含新建）；只写文档，不生成方案或任务 |
| `pm-execute` | `playbooks/execute.md` | 执行普通任务并置 review，不自行审核 |
| `pm-split` | `playbooks/breakdown.md` | 大任务拆分设计，待人工审批 |
| `pm-review-diff` | `playbooks/review.md` | 独立审核会话：未提交代码审核 |
| `pm-review-sessions` | `playbooks/review-sessions.md` | 独立审核会话：按执行会话记录审核 |
| — | `playbooks/custom.md` | 通用会话 |

### 斜杠命令 `/pm`

`/pm context` · `/pm doc [DOC]` · `/pm execute [TASK]` · `/pm review [TASK|REV]`（落库并新建独立审核会话，不续用当前会话）· `/pm review-sessions <id…>` · `/pm handoff <TASK> <文本>`。

## 数据与配置

- 本地 JSON 存储（默认插件目录旁 `project-sync-data.json`，可通过配置 `file` 指定），`schemaVersion: 6`；文档没有分类，项目固定的概览文档用 `isOverview` 标记（v5 → v6 自动迁移）；旧 v4 数据（需求 / 模块 / 阶段 / 规范 / 拆分方案）保留在文件中但不再读写。
- 配置字段：`deviceName`（默认「本机」）、`localWorkspaceName`（可选静态兜底）、`file`（数据文件路径）、`defaultUserId`。
- 项目设置：代号 / 名称、生命周期状态（创建 / 维护 / 归档）、审核策略（提示 / 要求通过 / 不检查；不通过是否自动回到进行中）。

## 开发与验证

```bash
node --check index.js && node --check client.js
node scripts/smoke.mjs
```

冒烟覆盖：建项目 + 概览模板 → 无分类其他文档 → 普通任务执行 / 阻塞 → 大任务拆分待审批 / 打回 / 修订 / 批准 / 子任务排队 → 审核记录 + 新建独立审核会话 + 审核联动验收 → 13 个工具（含 `pm_create_task`、任务沟通会话与 agent 不得置 done）→ `/pm` 命令与 6 个技能 → schemaVersion 6 与 v4 数据兼容。

## 目录结构

```
dsh-project-sync/
├─ index.js            # Host 侧：数据层 + service + RPC + 13 个工具 + 6 个技能 + /pm 命令 + 提示区
├─ client.js           # 工作台 UI（原生 DOM，无构建步骤，宿主 React 挂载）
├─ playbooks/          # 内置流程提示词（task / doc / execute / breakdown / review / review-sessions / custom）
├─ cordis.patch.yml    # DSH bundle 配置补丁
├─ locale/             # 中文 / 英文插件元数据
├─ icon.svg
├─ docs/
│  ├─ REQUIREMENTS.html  # v0.5 需求基线（最终预期）
│  ├─ DETAIL.md          # v0.5 实现说明
│  └─ PROTOTYPE.html     # 交互原型（历史版本）
└─ scripts/
   └─ smoke.mjs          # 服务层冒烟脚本
```

## 文档

- [需求文档（v0.5 基线）](docs/REQUIREMENTS.html)
- [实现说明 DETAIL.md](docs/DETAIL.md)

## 许可

私有项目，未声明开源许可。
