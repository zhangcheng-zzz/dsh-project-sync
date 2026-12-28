# 部署中心（Jenkins 本地 / 远程多配置）设计与实现

> 已实现并验证；作为现有 `dsh-project-sync` 插件内的页内视图，不新增插件、不新增顶部 tab、不新增导航页签、不新增 DSH 侧栏入口。
>
> v0.12.0：页面更名「部署中心」，入口按钮 / 页面标题 / 文档同步；支持多套 Jenkins 配置（本地 / 远程），本地配置可选启用本机启停（留空即本地常开），远程配置不限制操作系统，详见第 9 节。第 1–8 节保留原「本地部署」时期的实现与验证记录。

## 1. 入口与页面

```
项目工作台（保持原布局）
├─ 品牌行：PM 项目工作台          [本地部署]   ← 品牌行右侧小按钮（项目 / 云效两种侧栏共用）
├─ 现有 [项目 | 云效] 切换不动
├─ 原有六个导航页签：概览 / 文档 / 任务 / 审核 / 会话 / 动态（不变）
└─ 项目列表页页头：[本地部署] [云效工作台] …    ← 未打开项目时也能进入
     └─ 点击后主内容区展示页内视图「本地部署」（原侧栏保持原样）
          ├─ 页头：本地部署 / 本机 Jenkins 与 OrbStack 环境；[返回项目 / 返回项目列表] [刷新] [设置]
          ├─ 本机环境：状态 pill + [启动环境 / 停止环境]（部分运行：[启动剩余服务] + [全部停止]）
          │   └─ Jenkins / OrbStack 两列服务项：图标、状态点、地址 / Docker 容器环境；Jenkins 运行中有 [打开 Jenkins]
          └─ 部署流水线区
              ├─ 区头：总数徽标 + 更新时间
              ├─ 工具栏：状态页签（全部 / 成功 / 进行中 / 异常 / 未运行 + 计数）、搜索（显示名 / 任务名）、排序（最近运行 / 状态优先 / 名称 A–Z）
              └─ 流水线卡片网格：每张卡 = 状态图标 + 任务名 + 状态徽标 / 分支 + 构建号 + 时间 / 耗时 + [运行] [在 Jenkins 中打开]
```

> v0.10.1 修正：此前版本把「本地部署」放成项目侧栏的第 7 个导航项，且未打开项目（例如重启后 localStorage 因端口变化清空而停在项目列表）时没有任何入口，导致看不到。现在恢复原六个导航项，入口改到品牌行与项目列表页头，不依赖是否已打开项目。

- **同开同关**：环境级主按钮为「启动环境 / 停止环境」（部分运行时为「启动剩余服务」+「全部停止」）。
  - 打开：并行启动 OrbStack（`open -a OrbStack` + `orb start`）与 Jenkins（`brew services start jenkins-lts17`），再并行轮询`GET /login`与`orb status`；启动中显示不定进度条与逐服务状态。已运行的服务跳过，部分运行时点「启动剩余服务」补齐缺失的一方，另有「全部停止」。
  - 关闭：先确认（提示会停掉本机所有容器并中断正在运行的部署），再 `brew services stop` + `osascript quit`（2 秒后仍运行则 `orb stop`），等到两者都停止。执行中同样显示进度条。
  - 宿主侧同一时刻只允许一个启停操作在途；页面关闭不影响操作，重进页面重新探测真实状态。
- **自动显示 Jenkins 页面**：点击「启动环境 / 启动剩余服务」时在同一用户手势里`window.open(http://127.0.0.1:8091, "_blank", "noopener")`；Jenkins 可能仍在启动，等页面可访问后刷新即可。页头有刷新按钮；Jenkins 运行中另有服务项「打开 Jenkins」可再次打开。
- **刷新**：页头「刷新」立即重拉服务状态与流水线；轮询频率：启停中/有构建运行 1s、有排队或构建中 2s、空闲 15s；离开本页、切到云效、关闭项目或卸载时清理定时器。
- **运行抽屉**：标题「运行流水线」+ 任务名与最近构建状态，按任务参数显示
  - 有 `BRANCH` 参数且能读到远程仓库分支：下拉选择（如 `card_study` 可看到 `master`、`vue3`）；
  - 有 `BRANCH` 但读不到分支（私有/无 SCM）：手动输入分支名（默认取参数默认值）；
  - 没有 `BRANCH`：明确提示按任务默认配置运行。
  - 正在运行或排队中的流水线禁用「运行」与「开始运行」，服务端再次校验防重复；分支名按 git ref 规则校验（允许中文，拒绝空白、通配符、`..` 等）。
- 只保留最近一次运行信息；不加日志、停止构建、历史分页、任务编辑、通知与模型工具。需要细看时点列表行尾「在 Jenkins 中打开」或服务项「打开 Jenkins」。

## 2. 数据与隔离

| 项 | 说明 |
| --- | --- |
| Host 子模块 | `jenkins/index.js`，`index.js` 的 `apply()` 末尾 `applyJenkins(ctx, config.jenkins)` 挂载；异常只跳过自身 |
| RPC | `POST /api/d-jenkins/rpc`；方法：`status` / `open` / `close` / `pipelines` / `pipeline` / `run` / `config.save` |
| 数据文件 | 默认 `./dsh-jenkins.data.json`（相对 Harness 进程工作目录；本机为 `~/.dsh/profiles/desktop/dsh-jenkins.data.json`，权限 600），只存地址、用户名、API Token；不入项目 `project-sync-data.json` 或云效数据 |
| 配置 | `cordis.patch.yml` 的 `jenkins` 段：`dataFile`、`url`（默认 `http://127.0.0.1:8091`）、`serviceName`（`jenkins-lts17`）、`timeoutMs`，可选 `brewPath`、`orbPath`、`openTimeoutMs`、`closeTimeoutMs` |
| Client | 同一个 `client.js` 内的 `renderDeploy` 等本地部署段，复用 dps-* 设计系统；`state.deployView` 控制页内视图（不写 `NAV` / `validTabs`），`openDeployView` / `closeDeployView` 负责进入与返回原页签或原模式 |

安全：子进程只接受固定可执行文件与参数数组（服务动作只有启停，对象为 Jenkins / OrbStack），不接收前端命令；状态探测全部被动（HTTP、`orb status`），打开面板不会唤醒服务；Token 不回显、接口不回传。

## 3. Jenkins 侧变更（本机已执行）

- 端口实测为 **8091**（`brew services info jenkins-lts17` 的实际启动命令与日志；`~/.jenkins` 里的 8090 是过期配置）。
- 通过本机管理员凭据调用 Jenkins API 为 `admin` 生成名为 `dsh-project-sync` 的 API Token，已写入上述插件数据文件。
- 10 个任务（blog-django、bookkeep、card_study、python_task、react-blog、service-baoxian、ui-baoxian、ui-bookkeep、ui-wxgame、wxgame）统一改造：
  - 新增字符串参数 `BRANCH`，默认 `master`，trim；
  - Git 分支规格由 `*/master` 改为 `*/${BRANCH}`。
  - 原配置备份在 `~/.dsh/jenkins-job-config-backups-20261227-125110/`（原始 XML 与 patched XML）。
- 改造不影响不传参数时的行为（仍按 master 运行）；给任务传非 master 分支会真实部署该分支，运行弹窗中明确提示。
- 注意：这些是真部署任务；本次验证没有触发任何原有部署任务，只触发了临时探测任务并已删除。

## 4. 验证记录

- `node --check`：`client.js`、`index.js`、`jenkins/index.js` 通过。
- 无头 Chrome + 真实 `client.js` + 真实 `jenkins/index.js` + 本机 Jenkins / OrbStack 联调：
  - 页面渲染 10+ 条流水线状态；`card_study` 运行弹窗自动列出 `master`、`vue3`；
  - 临时探测任务通过输入分支 `feature/中文分支` 实际触发，界面依次显示排队中 → 成功并记录分支与耗时，运行中按钮禁用；
  - 设置抽屉地址/用户名回显正确，Token 字段为空且提示已保存；
  - 页面「关闭本地部署」→ 确认 → 实际停止 Jenkins 与 OrbStack；再点「打开本地部署」→ 真实鼠标事件自动打开 Jenkins 新标签页（启动中标题 Starting Jenkins，刷新后到 Jenkins 登录页），服务恢复运行并自动加载 11 条流水线（含临时探测任务）。
- 分支探测任务（临时 Git SCM 任务，只输出检出结果，不部署）用 `BRANCH=vue3` 触发成功，检出提交 `fe87b58` = 远程 `vue3`；非法分支 `--upload-pack=...` 被插件拒绝。
- 临时任务 `zzz-deploy-ui-probe`、`zzz-branch-probe` 验证后已删除，Jenkins 恢复为 10 个任务。
- 已在本机启动 Jenkins（8091）与 OrbStack。
- 本仓库内的无头联调覆盖了真实 Host 模块与 UI；当前正在运行的 DSH 桌面实例需要重启（或重新加载插件宿主）一次，才会加载新增的 Host 路由。

## 5. 不在本期

- 构建日志 / 阶段视图 / 停止构建 / 重试 / 历史构建分页。
- Jenkins 任务配置的界面化编辑（本次一次性改造已完成，备份保留）。
- 系统通知、模型工具、Windows / Linux 本机服务控制。

## 6. 2026-12-27 显示优化（v0.10.2）

- 去掉页面长说明：页头不再有副标题；服务卡不再有「一起打开、一起关闭」「点击打开后自动弹出…」等提示，未就绪时不再显示流水线空态说明；设置与运行弹窗只保留必要的字段与部署提示。
- 服务区左右排列：Jenkins 与 OrbStack 两张状态卡并排，右上角是共用的一键打开/关闭与设置按钮；Running 状态下 Jenkins 卡片右侧有「打开页面」。
- 流水线改为方格网格：`repeat(auto-fill, minmax(190px, 1fr))`，每格是一张卡片，顶部任务名 + 状态徽标，中间元信息（构建号、耗时、时间、分支），底部居中「运行」按钮；状态用左侧色条与徽标区分。
- 验证：`node --test` 48 项全部通过；无头 Chrome 以 1000px 宽加载真实 `client.js` + 真实 Host 模块验证：两张服务卡同一行左右排列、流水线 3 列网格换行、运行按钮水平居中（误差 1px）、card_study 分支下拉仍为 master / vue3、页面无长说明文字、无 console 错误。

## 7. 配色与尺寸优化（v0.10.3）

- 流水线卡：118px 紧凑高度、白底细灰边、10 圆角；成功状态不再使用整圈绿色左侧色条（避免整页绿色发重），只保留浅绿状态徽标；仅运行中（蓝）、失败/中止（红）、排队/不稳定（橙）点亮左侧 3px 状态色条；hover 时背景轻微变灰。
- 运行按钮：改为浅品牌底（`--dps-brand-weak`）+ 品牌色文字、96px 宽、30px 高；hover 略加深，运行中/排队禁用时切换为灰底浅字，降低十张卡片同时出现实心紫按钮的视觉重量。
- 状态徽标：19px 高、圆角 6px、11px 字号，与 13.5px 任务名对齐更平衡。
- 服务卡：Jenkins / OrbStack 两格 `min-height:54px`、页面实测 56px 高，圆点 8px，标题 13px，副信息 11.5px；整体更紧凑。
- 验证：无头 Chrome 1000px 宽真实页面渲染，卡片 228×118、按钮 96×30 且居中（误差 1px）、成功卡左边框为中性灰、按钮配色为 `rgb(79,70,229)` on `rgb(238,240,254)`、无 console 错误；`node --test` 48 项通过。

## 8. 重新设计：环境状态条 + 可筛选流水线卡片（v0.11.0）

在保留卡片作为主要浏览单元的前提下，参考主流部署 / 流水线管理台（Vercel Deployments、GitHub Actions、Linear）的信息层级，把原来的「服务卡 + 大卡片包小卡片网格」改成「页头 → 本机环境卡 → 部署流水线区（区头 / 独立工具栏 / 卡片网格）」：

- **页头**（返回 / 刷新 / 设置）承载页面级操作；**本机环境卡**承载总体状态 pill、环境启停与 Jenkins / OrbStack 两个服务项；**部署流水线区**承载总数与更新时间、状态筛选、搜索、排序与卡片网格。动作按「页面 → 环境 → 流水线」分层，职责不再混在同一排。
- **卡片即信息单元**：卡片统一 `min-height:132px`、白底细边框 + 12px 圆角，hover 只轻微加深边框 / 阴影；外层不再套一层大卡片，页面浅灰底上直接铺开卡片网格。每张卡片分三层：
  - 顶部：状态图标（成功勾 / 失败叉 / 进行中旋转 / 排队时钟 / 未运行减号等，形状 + 语义色）+ 任务名 + 状态徽标；
  - 中部：分支 chip、构建号、时间（如 `master · #4 · 11-12 10:25`）；长分支名在 chip 内省略并保留完整 `title`，不挤走日期；
  - 底部：左侧是耗时 / 已运行时长 /「等待空闲执行器」/「尚未运行过」等活动信息，右侧是轻量的「运行」按钮与「在 Jenkins 中打开」（`/job/<name>/`）。运行中 / 排队中禁用再次运行，按钮分别显示「运行中 / 排队中」。
- **自适应列数**：`repeat(auto-fill, minmax(min(226px, 100%), 1fr))` —— 1440px 窗口 5 列 × 2 行、1000px 窗口 3 列 × 4 行、700px 窗口 2 列、手机宽度单列；卡片在行内等高，底部操作对齐。工具栏独立成条，≤820px 自动拆成两行。空态与骨架屏也使用与卡片一致的尺寸、圆角与网格。
- **工具栏与纯前端能力**（不改 Host、RPC、数据文件）：
  - 状态页签「全部 / 成功 / 进行中 / 异常 / 未运行」并带数量；分组：进行中 = 运行中 + 排队中，异常 = 失败 + 不稳定 + 已中止，未运行 = 未运行 + 未构建 + 状态未知；
  - 按显示名或任务名实时搜索，可一键清除；无匹配 / 空筛选各有虚线边框空态卡与「清除筛选」；筛选或搜索生效时结果区上方显示「显示 x / y 条流水线」；
  - 排序：最近运行（默认）/ 状态优先 / 名称 A–Z；
  - 筛选、搜索、排序状态保存在客户端 `jd` 对象中，轮询整页重绘不丢失；搜索、筛选、排序只重绘结果区，不重建工具栏，保留输入焦点。
- **读取状态**：读取中显示 6 张骨架卡片；未配置凭据、读取失败、暂无流水线各有独立空态；读取失败但仍有旧数据时在网格上方保留错误条。
- **输入体验**：搜索框聚焦输入期间跳过后台轮询触发的整页重绘（数据仍写入 `jd`，失焦后的下一轮恢复刷新），避免中文输入法组合与光标被打断。所有新增动效遵守 `prefers-reduced-motion`；颜色全部使用现有主题变量，亮 / 暗色一致。
- **运行抽屉与连接设置**：运行抽屉显示任务名、最近构建状态、分支选择 / 手动输入 / 无分支参数说明、必填校验与构建中警告；设置抽屉保留地址 / 用户名 / API Token（保存前测试连接、Token 不回显、不回传），并固定底部操作栏。启停逻辑与确认框保留，按钮文案统一为「启动环境 / 停止环境 / 启动剩余服务 / 全部停止」。
- **验证（无头 Chrome + 真实 `client.js` + mock Jenkins RPC，不触发真实构建）**：1440×960（5 列 × 2 行）、1000×1000（3 列 × 4 行）、700×900（2 列）、520×900、390×844（单列）均无横向溢出；混合状态所有卡片高度一致（132px，长分支名不再撑高卡片）；健康 / 混合状态 / 已停止 / 部分运行 / 未配置 / 错误 / 空列表场景均无 console 错误；搜索、清除、状态筛选、空态、排序、运行抽屉提交分支、运行后禁用与计数更新、设置抽屉（Token 不回显）、外链 URL、刷新请求、轮询期间保持搜索焦点共 22 项检查通过；暗色 1440×960 渲染正常；`node --test` 48 项通过、`node scripts/smoke.mjs` 通过。本次没有在真实 Jenkins 上触发部署任务。

![本地部署重设计 · 卡片模式](img/local-deploy-redesign.png)

![本地部署重设计 · 混合状态卡片网格](img/local-deploy-redesign-mixed.png)


## 9. 多配置与更名：部署中心（v0.12.0）

需求：名称去掉「本地」；支持多套配置；配置有类型（本地 / 远程）；本地配置带可选的启动服务配置，但启动不是必须，兼容本地常开；不单独为「常开」提供类型或选择项。

### 9.1 更名与类型

- 「本地部署」→「部署中心」：品牌行小按钮、项目列表页页头按钮、页面标题、入口注释；`package.json`、`locale/zh.json`、README、cordis 配置注释同步。
- 配置类型统一称「本地 / 远程」（内部值 `local` / `remote`）：配置切换条、类型标签、配置管理列表、表单选项、环境卡标题与描述一致；页面描述随类型 / 模式变化（`本地 Jenkins 环境（可启停服务）` / `本地 Jenkins 环境（常开）` / `本地 Jenkins 环境` / `远程 Jenkins 环境`）。
- RPC 路径 `/api/d-jenkins/rpc`、子模块目录 `jenkins/`、数据文件名 `dsh-jenkins.data.json` 保持不变（兼容旧数据与旧调用）。

### 9.2 数据模型（version 2）

```json
{
  "version": 2,
  "activeId": "local",
  "configs": [
    { "id": "local", "name": "本地环境", "type": "local", "url": "http://127.0.0.1:8091", "username": "admin", "apiToken": "…", "serviceName": "jenkins-lts17" },
    { "id": "local-always-on", "name": "本地常开", "type": "local", "url": "http://127.0.0.1:8095", "username": "admin", "apiToken": "…", "serviceName": "" },
    { "id": "cfg-1a2b3c4d", "name": "远程预发", "type": "remote", "url": "https://jenkins.example.com", "username": "ops", "apiToken": "…" }
  ]
}
```

- `type` 只有两种：`local`（本地）或 `remote`（远程）；**没有单独的「本地常开」类型**。
- 每套配置独立保存 `url`、`username`、`apiToken`。本地配置另有 `serviceName`（启动服务，Homebrew 服务名）：
  - 非空：可在 macOS 下启停本机 Jenkins；安装了 OrbStack 时同开同关（未安装时只管理 Jenkins）。
  - 空串 `""`：**本地常开** —— 不启停、不探测 OrbStack，只要 Jenkins 可达即可用。
  - 旧数据兼容：v2 中缺失 `serviceName` 字段的本地配置沿用 `config.jenkins.serviceName`（默认 `jenkins-lts17`，保持老行为）；显式存入空串才表示常开。旧版单配置 `{ url, username, apiToken }` 自动迁移为一条 `serviceName: config.jenkins.serviceName` 的本地配置；数据文件不存在时同样。
- 写盘：临时文件 + rename、权限 600；同一进程内所有配置写操作串行排队，跨进程由 `store-lock.js` 的 `withFileLock` 互斥；「测试连接」在锁内执行，失败直接抛错、不写盘。
- 表单里清空可选的「启动服务」输入框并保存即常开；重新填写非空服务名即恢复启停能力。不额外增加「常开 / 可启停」选择项。

### 9.3 RPC 变更

| 方法 | 说明 |
| --- | --- |
| `status / open / close / pipelines / pipeline / run` | 均支持可选 `configId`；缺省取当前激活配置，指定不存在的 `configId` 返回 404 |
| `config.list` | 返回 `{ activeId, configs, defaults }`；`configs` 只含 `hasToken`，不回传 Token；本地配置带 `serviceName` 与 `managed: Boolean(serviceName)` |
| `config.create` | 新增一套配置（必填名称、类型、地址、用户名、Token；本地可传启动服务，未传用默认服务名、传 `""` 为常开），先测试连接，成功后新增并设为激活 |
| `config.save` | 有 `id` 更新该套配置；无 `id` 兼容旧的「更新当前激活配置」；Token 留空保持原值；`serviceName` 在 `type=local` 时：传字符串（含空串）即按该值保存，不传则本地已有配置保持原值（远程转本地 / 新建用默认服务名），切到远程则清空；先测试连接，失败不覆盖；保存后设为激活 |
| `config.delete` | 删除指定配置；至少保留一套；删除当前配置后自动激活剩余第一套，返回 `{ deletedId, activeId, configs }` |
| `config.select` | 切换并持久化激活配置 |

### 9.4 本地（可启停 / 常开）vs 远程

- `status.ready` 统一为 Jenkins 是否可达（`probeJenkins`），**不再要求 OrbStack 运行或先点启动** —— 启动服务不是使用流水线的前提。
- 本地 + `serviceName` 非空：
  - `supported = (platform === "darwin")`；只有 macOS 且 OrbStack 已安装（可执行文件或 app 存在）时才探测 `orbstack`，否则 `orbstack: null`，环境卡只有 Jenkins 一项。
  - macOS 上 `open / close` 用 `brew services` 启停 Jenkins；安装了 OrbStack 时一并启停（启动未装 OrbStack 的环境时跳过它并成功）；非 macOS 拒绝启停，但流水线与运行仍可用。
  - `open / close` 拒绝信息区分：远程配置→仅本地配置支持启停；本地常开→未设置启动服务、无需启停；非 macOS→仅支持 macOS。
- 本地 + `serviceName` 为空（常开）：`status` 返回 `kind: "local"`、`supported: true`、`orbstack: null`、`ready = Jenkins 可达`、`config.managed = false`；`open / close` 明确拒绝；UI 不显示启停按钮与 macOS 提示。
- 远程：只探测 Jenkins `/login`，`kind: "remote"`、`supported: true`、`orbstack: null`、`ready = Jenkins 可达`、`open / close` 拒绝；任意操作系统可用。读取远程分支的 `git ls-remote` 已做平台兼容（Windows PATH 分隔符；Windows 不使用 `/usr/bin/false`）。
- 在途启停操作与 `lastResult` 带 `configId`，只归属发起的配置；全局仍同时只允许一个启停操作。

### 9.5 页面

- **配置切换条**：下拉选项为 `名称（本地 / 远程）` + 当前类型标签 + 地址 + 右侧「新增配置」；切换调用 `config.select`，随后以该 `configId` 重拉状态与流水线。
- **配置管理抽屉**：列表展示名称、类型标签、当前标记、地址、用户名、Token 是否保存；本地配置另显示「启动服务：xxx」或「本地常开（不启停服务）」。提供「设为当前」「编辑」「删除」与「新增配置」；删除行内二次确认，最后一套禁用删除。
- **表单**：配置名称、环境类型（只有「本地（本机 Jenkins，可选一键启停）」「远程（远程 Jenkins，不限制系统）」）、Jenkins 地址、用户名、API Token、本地的「启动服务（可选）」。切到本地时自动带入默认地址与默认服务名；输入框下方说明留空按本地常开处理、不显示启停按钮；类型切换时提示本地 macOS 限制（仅可启停）或远程不限制系统。保留前端必填 / URL 校验与后端测试连接。
- **环境卡**：
  - 本地 + 启动服务 + macOS：Jenkins 与 OrbStack 两格（OrbStack 未安装时只有 Jenkins）、状态 pill 与启停按钮；`ready` 独立于 OrbStack，OrbStack 停止也照常展示流水线。
  - 本地 + 启动服务 + 非 macOS：只展示 Jenkins 一格、无启停按钮；提示「本机服务启停仅支持 macOS；Jenkins 可达时仍可直接使用」，流水线照常。
  - 本地常开：只展示 Jenkins 一格与「在线 / 无法连接」pill，无启停按钮、无 macOS 提示；提示「未填写启动服务，按本地常开使用：Jenkins 可访问即可。」
  - 远程：只展示 Jenkins 一格与「在线 / 无法连接」pill，无启停按钮、无 macOS 提示。
- **流水线区**：沿用原工具栏、卡片网格、运行抽屉；查询 / 运行 / 打开 Jenkins 地址均使用当前配置。保存或删除当前配置后主页面自动切到新的激活配置。
- 轮询：`jd.configId` 跟随激活配置；切换 / 保存 / 删除时清空旧配置数据并立即重拉；在途旧 `status / pipelines` 响应按 `seq` 丢弃。

### 9.6 验证

- `node --check index.js && node --check jenkins/index.js && node --check client.js` 通过。
- `npm test` 106 项全部通过：新增 `test/jenkins-multi-config.test.js` 4 项 —— ① 旧单配置自动迁移（含默认启动服务）；② 远程配置不探测本机 / 不依赖 OrbStack、使用自己的地址与凭据、显式 `configId`、`open/close` 被拒；③ 更新保留 Token、测试连接失败不覆盖、并发保存两套互不覆盖、删除当前配置自动切换且最后一套不可删；④ **本地常开**：`serviceName: ""` 显式持久化、`kind: "local"`、`managed: false`、`orbstack: null`、`ready/supported` 均为 true、流水线可用、`open/close` 被拒；不传 `serviceName` 更新保持常开；重新填写服务名后恢复 `managed: true`，且 `ready` 不依赖 OrbStack。原 `jenkins.test.js` / `jenkins-save-concurrency.test.js` 同步到 v2 存储结构。
- `node scripts/smoke.mjs` 通过。
- **无头 Chrome 联调**（真实 `client.js` + 真实 React 18 + mock Host RPC，平台先 `darwin` 再切 `linux`）：
  - darwin 本地（有默认启动服务）：双服务项 + 「停止环境」/「打开 Jenkins」、pill「运行中 · 2/2」、无 macOS 提示；
  - 切 linux + 远程：单 Jenkins、pill「在线」、无启停按钮、无 macOS 提示；运行抽屉按分支 `release` 携带 `configId: "prod"` 触发运行；
  - 配置管理抽屉显示两套（本地 / 远程）；表单类型只有本地 / 远程（选项文本不含「常开」），切到本地自动带入默认地址 `http://127.0.0.1:8091` 与默认启动服务 `jenkins-lts17`，切回远程隐藏启动服务字段；空表单校验「请填写配置名称」；
  - 新增远程配置后自动切到远程环境；编辑本地配置（Token 不回显、placeholder「已保存，留空保持不变」，保存不发送 `apiToken` 字段）后，主页面在 linux 下展示单 Jenkins、pill「在线」、提示「本机服务启停仅支持 macOS；Jenkins 可达时仍可直接使用」且流水线照常显示；
  - 删除非当前配置主页面不变；删除当前配置自动切到剩余配置，最后一套删除按钮禁用并提示至少保留一套；
  - 通过配置栏「新增配置」创建本地配置：切到本地自动带入默认启动服务，清空启动服务保存 → 列表显示「本地常开（不启停服务）」，主页面描述「本地 Jenkins 环境（常开）」、pill「在线」、仅 Jenkins 一格、无启停按钮 / 无 macOS 提示 / 无 OrbStack 字样，提示按本地常开使用，流水线照常显示；`config.create` 载荷里仅 `serviceName: ""`，没有额外 `managed` / 模式字段；Token 不出现在 DOM；
  - 全流程无 console 错误 / 未捕获异常；1440 / 1000 / 520 宽度均无横向溢出。
