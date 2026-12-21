// dsh-project-sync — 跨设备项目管理工作台（原型版 UI，无构建步骤，原生 DOM + 宿主 React 挂载）
window.__ModuleLoader__.load({
  id: "dsh-project-sync",
  factory(require) {
    const React = (() => { try { return require("react"); } catch { return null; } })();
    const h = React ? React.createElement : null;
    // 宿主客户端服务引用（immediately 插件须经 ctx.inject 拿，ctx.get 取不到）：会话清单 / 打开会话 / 输入框
    const hostServices = { sessions: null, uiWorkspace: null, conversation: null };

    const STYLE_ID = "dsh-project-sync-style";
    const ROOT_ID = "dsh-project-sync-root";
    const RPC_PATH = "/api/d-project-sync/rpc";

    const CSS = [
      ":root{color-scheme:light;--dps-bg:#f2f4f8;--dps-panel:#fff;--dps-panel2:#f4f6f9;--dps-field:#f2f4f8;--dps-hover:#e9edf3;--dps-tag:#eef1f6;--dps-text:#202836;--dps-muted:#68758c;--dps-line:#edf0f5;--dps-line-strong:#dde2ea;--dps-brand:#4f46e5;--dps-brand-solid:#4f46e5;--dps-brand-weak:rgba(79,70,229,.1);--dps-danger:#d6453f;--dps-danger-solid:#c73e37;--dps-danger-weak:rgba(217,73,63,.09);--dps-ok:#17754c;--dps-ok-weak:rgba(46,166,109,.12);--dps-warn:#a56207;--dps-warn-weak:rgba(235,164,74,.16);--dps-info:#1f6fb2;--dps-info-weak:rgba(31,111,178,.1);--dps-shadow:0 24px 60px rgba(15,23,42,.16),0 4px 14px rgba(15,23,42,.06);--dps-shadow-sm:0 1px 2px rgba(16,24,40,.04),0 6px 16px rgba(16,24,40,.05);--dps-brand-grad:linear-gradient(135deg,#0ea5e9,#4f46e5);--dps-brand-btn:linear-gradient(135deg,#5b5cf0,#4338ca);--dps-glow-a:rgba(14,165,233,.2);--dps-glow-b:rgba(99,102,241,.16);--dps-dot:rgba(71,85,105,.17);--dps-card-line:rgba(222,226,234,.95);--dps-card-hi:rgba(255,255,255,.9);--dps-deco:rgba(79,70,229,.2)}",
      "@media(prefers-color-scheme:dark){:root{color-scheme:dark;--dps-bg:#12161d;--dps-panel:#1a1f28;--dps-panel2:#20262f;--dps-field:#1d232c;--dps-hover:#272e39;--dps-tag:#242b35;--dps-text:#e8ecf3;--dps-muted:#8b98ad;--dps-line:#262d37;--dps-line-strong:#333c49;--dps-brand:#a5b4fc;--dps-brand-solid:#4f46e5;--dps-brand-weak:rgba(165,180,252,.13);--dps-danger:#ef8377;--dps-danger-solid:#d6453f;--dps-danger-weak:rgba(242,121,107,.11);--dps-ok:#53c896;--dps-ok-weak:rgba(83,200,150,.13);--dps-warn:#e5ab52;--dps-warn-weak:rgba(232,163,61,.14);--dps-info:#7cc0ee;--dps-info-weak:rgba(124,192,238,.12);--dps-shadow:0 24px 64px rgba(0,0,0,.5),0 4px 16px rgba(0,0,0,.3);--dps-shadow-sm:0 1px 2px rgba(0,0,0,.2),0 6px 16px rgba(0,0,0,.2);--dps-brand-grad:linear-gradient(135deg,#0ea5e9,#818cf8);--dps-brand-btn:linear-gradient(135deg,#5b5cf0,#4338ca);--dps-glow-a:rgba(14,165,233,.09);--dps-glow-b:rgba(99,102,241,.14);--dps-dot:rgba(148,163,184,.13);--dps-card-line:rgba(51,60,73,.95);--dps-card-hi:rgba(255,255,255,.04);--dps-deco:rgba(165,180,252,.16)}}",
      ".dps-root,.dps-root *{box-sizing:border-box}",
      ".dps-slot-host{width:100%;height:100%;min-height:0}",
      ".dps-root{position:relative;width:100%;height:100%;min-height:0;container-type:inline-size;font:13.5px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;color:var(--dps-text);pointer-events:auto}",
      ".dps-hidden{display:none!important}",
      // 列轨道用 minmax(0,1fr)：面板较窄时顶栏不再把整页撑出容器（右上角按钮始终可见），过宽的表格在主区域内横向滚动
      ".dps-shell{position:absolute;inset:0;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);overflow:hidden;background:radial-gradient(900px 380px at 4% -6%,var(--dps-glow-a),transparent 64%),radial-gradient(820px 420px at 98% -10%,var(--dps-glow-b),transparent 62%),var(--dps-bg)}",
      // 页面底纹：品牌色光晕（上面的 radial-gradient）+ 细点阵；点阵画在壳的伪元素上（绝对定位，不参与网格排版），内容滚动时底纹不动
      ".dps-shell::before{content:\"\";position:absolute;inset:0;pointer-events:none;background-image:radial-gradient(var(--dps-dot) 1px,transparent 1.4px);background-size:22px 22px;-webkit-mask-image:linear-gradient(180deg,#000 0,#000 360px,rgba(0,0,0,.35));mask-image:linear-gradient(180deg,#000 0,#000 360px,rgba(0,0,0,.35))}",
      // 顶栏 / 主区抬到点阵层之上；顶栏层级更高，它的「⋯」下拉菜单才能盖在主区上
      ".dps-head,.dps-main{position:relative;z-index:1}.dps-head{z-index:5}",
      // 顶栏：面板较窄放不下时，动作区整体换到第二行（仍靠右）；标题/副标题单行省略，不逐字竖排
      ".dps-head{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;min-height:52px;padding:8px 12px 8px 16px;background:color-mix(in srgb,var(--dps-bg) 78%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--dps-line)}",
      ".dps-logo{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:10px;color:#fff;background:linear-gradient(135deg,#0ea5e9,#4f46e5);font-size:11px;font-weight:700;box-shadow:0 4px 12px rgba(79,70,229,.28)}",
      ".dps-head-copy{min-width:0;flex:1 1 160px}.dps-head-copy strong{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14px;font-weight:650;line-height:1.3}.dps-head-copy span{display:block;color:var(--dps-muted);font-size:11.5px;line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dps-head-actions{display:flex;align-items:center;gap:6px;flex:none;min-width:0;margin-left:auto}",
      // 按钮：五层引导语义 —— primary（主推进靛蓝渐变）/ ai（AI 协作淡紫描边+✨）/ accept（正向验收绿色渐变）/ 默认白底 / danger（危险）
      ".dps-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:30px;padding:4px 12px;border:0;border-radius:9px;color:var(--dps-text);background:var(--dps-panel);box-shadow:inset 0 0 0 1px var(--dps-line-strong);cursor:pointer;font:inherit;font-size:12.5px;white-space:nowrap;transition:background .15s,color .15s,box-shadow .15s,transform .12s}.dps-btn:hover{background:var(--dps-hover)}",
      ".dps-btn.primary{color:#fff;background:var(--dps-brand-btn);box-shadow:0 4px 12px rgba(79,70,229,.24)}.dps-btn.primary:hover{transform:translateY(-.5px);box-shadow:0 6px 16px rgba(79,70,229,.36)}",
      ".dps-btn.ai{color:var(--dps-brand);background:var(--dps-brand-weak);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dps-brand) 32%,transparent)}.dps-btn.ai:hover{background:color-mix(in srgb,var(--dps-brand) 16%,var(--dps-panel));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dps-brand) 52%,transparent)}",
      ".dps-btn.accept{color:#fff;background:linear-gradient(135deg,#16a34a,#15803d);box-shadow:0 4px 12px rgba(22,163,74,.24)}.dps-btn.accept:hover{transform:translateY(-.5px);box-shadow:0 6px 16px rgba(22,163,74,.34)}",
      ".dps-btn.warn{color:var(--dps-warn);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dps-warn) 34%,transparent)}.dps-btn.warn:hover{background:var(--dps-warn-weak)}",
      ".dps-btn.danger{color:var(--dps-danger);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dps-danger) 28%,transparent)}.dps-btn.danger:hover{background:var(--dps-danger-weak)}",
      ".dps-btn.danger-solid{color:#fff;background:var(--dps-danger-solid)}",
      ".dps-btn:disabled{opacity:.48;cursor:not-allowed;transform:none}",
      ".dps-btn .dps-i{width:14px;height:14px}",
      ".dps-btn-sm{min-height:25px;padding:1px 9px;font-size:12px;border-radius:7px}.dps-btn-sm .dps-i{width:13px;height:13px}",
      ".dps-icon-btn{display:inline-grid;place-items:center;width:28px;min-height:28px;padding:0;border:0;border-radius:8px;color:var(--dps-muted);background:transparent;cursor:pointer;font-size:15px;line-height:1;transition:background .15s,color .15s}.dps-icon-btn:hover{color:var(--dps-brand);background:var(--dps-brand-weak)}.dps-icon-btn .dps-i{width:16px;height:16px}",
      ".dps-row-more{width:26px;min-height:25px;border-radius:7px;color:var(--dps-muted)}.dps-row-more.open{color:var(--dps-brand);background:var(--dps-brand-weak)}",
      ".dps-pop-menu{position:absolute;z-index:55;min-width:156px;max-width:240px;padding:5px;border:1px solid var(--dps-card-line);border-radius:12px;background:var(--dps-panel);box-shadow:var(--dps-shadow);display:grid;gap:2px}.dps-pop-menu .dps-menu-item{gap:8px;justify-content:flex-start}.dps-pop-menu .dps-menu-item .dps-i{width:14px;height:14px;color:var(--dps-muted)}.dps-pop-menu .dps-menu-item.danger .dps-i{color:var(--dps-danger)}.dps-pop-menu .dps-menu-item:hover .dps-i{color:currentColor}",
      ".dps-empty-cta{display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:12px}",
      ".dps-link-chip{display:inline-flex;align-items:center;gap:4px;padding:1px 8px;border:1px solid var(--dps-line-strong);border-radius:999px;background:var(--dps-panel2);color:var(--dps-muted);font:inherit;font-size:11.5px;font-weight:600;white-space:nowrap;cursor:pointer;transition:background .15s,color .15s,border-color .15s}.dps-link-chip:hover{background:var(--dps-brand-weak);color:var(--dps-brand);border-color:color-mix(in srgb,var(--dps-brand) 35%,transparent)}.dps-link-chip.warn{color:var(--dps-warn);background:var(--dps-warn-weak);border-color:color-mix(in srgb,var(--dps-warn) 32%,transparent)}.dps-link-chip .dps-i{width:12px;height:12px}",
      ".dps-close{width:30px;height:30px;padding:0;border:0;border-radius:9px;color:var(--dps-muted);background:transparent;cursor:pointer;font-size:16px;line-height:1}.dps-close:hover{color:var(--dps-text);background:var(--dps-hover)}",
      ".dps-input,.dps-select,.dps-textarea{width:100%;min-height:32px;padding:5px 10px;border:1.5px solid var(--dps-line);border-radius:9px;color:var(--dps-text);background:var(--dps-field);outline:0;font:inherit;font-size:13px;transition:border-color .15s,background .15s,box-shadow .15s}",
      ".dps-textarea{min-height:110px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;line-height:1.6}",
      ".dps-input:focus,.dps-select:focus,.dps-textarea:focus{border-color:color-mix(in srgb,var(--dps-brand) 45%,transparent);background:var(--dps-panel);box-shadow:0 0 0 3px var(--dps-brand-weak)}",
      ".dps-input::placeholder,.dps-textarea::placeholder{color:color-mix(in srgb,var(--dps-muted) 72%,transparent)}",
      ".dps-field{display:grid;gap:4px}.dps-field label{color:var(--dps-muted);font-size:12px}",
      ".dps-form{display:grid;gap:10px}.dps-form-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}",
      ".dps-check{display:flex;align-items:center;gap:7px;font-size:13px;cursor:pointer;user-select:none;min-height:30px}.dps-check input{width:15px;height:15px;margin:0;accent-color:var(--dps-brand-solid)}",
      ".dps-main{min-height:0;overflow:auto;padding:12px 16px 24px;scrollbar-width:thin;scrollbar-color:var(--dps-line-strong) transparent}",
      ".dps-section{max-width:1100px;margin:0 auto}",
      // 卡片：白底 + 细描边 + 顶部高光线；标题前带渐变短杠（弹窗标题同款）
      ".dps-card{position:relative;padding:13px 15px;border:1px solid var(--dps-card-line);border-radius:16px;background:var(--dps-panel);box-shadow:inset 0 1px 0 var(--dps-card-hi),var(--dps-shadow-sm)}.dps-card+.dps-card{margin-top:10px}",
      // 卡片标题行：标题 + 说明靠左（说明占满剩余宽度，不再悬在行中间），动作靠右；窄容器时动作整体换行仍靠右
      ".dps-card-head{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;margin-bottom:10px}.dps-card-head h3{display:flex;align-items:center;gap:7px;margin:0;flex:none;font-size:13.5px;font-weight:650}.dps-card-head h3::before,.dps-dialog>h3::before{content:\"\";width:3px;height:13px;border-radius:2px;background:var(--dps-brand-grad);flex:none}.dps-card-head small{flex:1 1 180px;min-width:0;color:var(--dps-muted);font-size:12px}.dps-card-head>.dps-btn,.dps-card-head>.dps-actions-cell{margin-left:auto}",
      ".dps-badge{display:inline-flex;align-items:center;min-height:20px;padding:1px 8px;border-radius:999px;font-size:11.5px;font-weight:600;background:var(--dps-tag);color:var(--dps-muted);white-space:nowrap}",
      // 带状态的徽标前面加一枚同色圆点（优先级 / 各状态机 / 模式 / 严重度）；纯标签类徽标不加
      ".dps-badge.st-todo::before,.dps-badge.st-doing::before,.dps-badge.st-review::before,.dps-badge.st-done::before,.dps-badge.st-cancelled::before,.dps-badge.p0::before,.dps-badge.p1::before,.dps-badge.p2::before,.dps-badge.draft::before,.dps-badge.published::before,.dps-badge.confirmed::before,.dps-badge.rejected::before,.dps-badge.blocked::before,.dps-badge.ready::before,.dps-badge.planned::before,.dps-badge.in_progress::before,.dps-badge.creating::before,.dps-badge.maintaining::before,.dps-badge.archived::before,.dps-badge[class*=mode-]::before,.dps-badge[class*=sev-]::before{content:\"\";width:6px;height:6px;border-radius:50%;background:currentColor;margin-right:6px;flex:none}",
      ".dps-badge.st-todo{color:var(--dps-muted)}.dps-badge.st-doing{color:var(--dps-info);background:var(--dps-info-weak)}.dps-badge.st-review{color:var(--dps-warn);background:var(--dps-warn-weak)}.dps-badge.st-done{color:var(--dps-ok);background:var(--dps-ok-weak)}.dps-badge.st-cancelled{color:var(--dps-danger);background:var(--dps-danger-weak)}",
      ".dps-badge.p0{color:var(--dps-danger);background:var(--dps-danger-weak)}.dps-badge.p1{color:var(--dps-warn);background:var(--dps-warn-weak)}.dps-badge.p2{color:var(--dps-info);background:var(--dps-info-weak)}",
      ".dps-badge.creating{color:var(--dps-brand);background:var(--dps-brand-weak)}.dps-badge.maintaining{color:var(--dps-ok);background:var(--dps-ok-weak)}.dps-badge.archived{color:var(--dps-muted)}",
      ".dps-badge.planned{color:var(--dps-muted)}.dps-badge.in_progress{color:var(--dps-info);background:var(--dps-info-weak)}",
      ".dps-badge.draft{color:var(--dps-warn);background:var(--dps-warn-weak)}.dps-badge.published{color:var(--dps-ok);background:var(--dps-ok-weak)}.dps-badge.confirmed{color:var(--dps-info);background:var(--dps-info-weak)}.dps-badge.dropped{color:var(--dps-danger);background:var(--dps-danger-weak)}",
      ".dps-prog{display:flex;align-items:center;gap:7px;min-width:0;flex:1;max-width:190px}.dps-prog-track{flex:1;height:6px;border-radius:99px;background:var(--dps-tag);box-shadow:inset 0 0 0 1px var(--dps-line);overflow:hidden}.dps-prog-fill{height:100%;border-radius:99px;background:linear-gradient(90deg,#38bdf8,#4f46e5)}.dps-prog-num{font-size:11.5px;color:var(--dps-muted);min-width:34px;text-align:right}",
      // 表格：整体圆角描边（border-collapse:separate 才能裁出圆角），表头浅底，行悬停淡品牌色
      ".dps-table{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px;border:1px solid var(--dps-line-strong);border-radius:12px;overflow:hidden}.dps-table th,.dps-table td{padding:7px 10px;border-bottom:1px solid var(--dps-line);text-align:left;vertical-align:middle}.dps-table th{color:var(--dps-muted);background:var(--dps-panel2);font-size:11.5px;font-weight:600;white-space:nowrap}.dps-table tr:last-child td{border-bottom:0}.dps-table tbody tr:hover{background:color-mix(in srgb,var(--dps-brand) 6%,transparent)}.dps-table tbody tr.row-click{cursor:pointer}.dps-table tbody tr.row-active{background:var(--dps-brand-weak)}.dps-table tbody tr.row-active td:first-child{box-shadow:inset 3px 0 0 var(--dps-brand-solid)}.dps-table .row-click{cursor:pointer}",
      ".dps-title-cell{display:flex;align-items:center;gap:8px;min-width:0}.dps-title-cell .dps-code{color:var(--dps-muted);font-size:11.5px;font-family:ui-monospace,Menlo,Consolas,monospace;flex:none}.dps-title-cell .dps-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dps-table-wrap{overflow-x:auto;border:1px solid var(--dps-line-strong);border-radius:12px}.dps-table-wrap>.dps-table{border:0;border-radius:0}",
      ".dps-actions-cell{display:flex;gap:4px;justify-content:flex-end;align-items:center;flex-wrap:nowrap}.dps-card-head>.dps-actions-cell{flex-wrap:wrap}",
      // 文档树条目：图标用中性色（选中时跟随品牌色）；选中项左侧渐变竖条
      ".dps-tree-item{position:relative;display:flex;align-items:center;gap:7px;width:100%;min-height:32px;padding:4px 8px;border:0;border-radius:9px;background:transparent;color:var(--dps-text);cursor:pointer;font:inherit;font-size:12.5px;text-align:left}.dps-tree-item:hover{background:var(--dps-hover)}.dps-tree-item.active{background:var(--dps-brand-weak);color:var(--dps-brand);font-weight:600}.dps-tree-item.active::before{content:\"\";position:absolute;left:-10px;top:6px;bottom:6px;width:3px;border-radius:0 3px 3px 0;background:var(--dps-brand-grad)}.dps-tree-item .dps-i{color:var(--dps-muted)}.dps-tree-item.active .dps-i{color:var(--dps-brand)}",
      ".dps-tree-caret{width:16px;flex:none;color:var(--dps-muted);font-size:10px;text-align:center}",
      ".dps-tree-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dps-tabs{display:flex;gap:2px;flex-wrap:wrap;padding:3px;border-radius:10px;background:var(--dps-tag);margin-bottom:12px}.dps-tabs button{min-height:28px;padding:3px 12px;border:0;border-radius:8px;color:var(--dps-muted);background:transparent;cursor:pointer;font:inherit;font-size:12.5px;white-space:nowrap}.dps-tabs button:hover{color:var(--dps-text)}.dps-tabs button.active{color:var(--dps-brand);background:var(--dps-panel);font-weight:600;box-shadow:0 1px 3px rgba(15,23,42,.08)}",
      // 概览统计卡：每种指标一种主题色（--sc）—— 顶部渐变色条 + 图标块；悬停微抬并浮现引导箭头
      ".dps-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}.dps-stat{position:relative;padding:10px 12px 9px;border:1px solid var(--dps-card-line);border-radius:14px;background:linear-gradient(180deg,color-mix(in srgb,var(--sc) 7%,var(--dps-panel)),var(--dps-panel) 70%);font:inherit;color:inherit;text-align:left;cursor:pointer;overflow:hidden;transition:transform .12s,box-shadow .12s}.dps-stat:hover{transform:translateY(-1px);box-shadow:0 6px 16px rgba(15,23,42,.1)}.dps-stat::before{content:\"\";position:absolute;inset:0 0 auto 0;height:3px;background:linear-gradient(90deg,var(--sc),transparent 80%)}.dps-stat-top{display:flex;align-items:center;gap:8px}.dps-stat-go{margin-left:auto;color:var(--dps-muted);opacity:0;transition:opacity .15s,transform .15s}.dps-stat:hover .dps-stat-go{opacity:.85;transform:translateX(2px)}.dps-stat-ico{display:grid;place-items:center;width:26px;height:26px;flex:none;border-radius:8px;background:color-mix(in srgb,var(--sc) 14%,transparent);color:var(--sc)}.dps-stat-ico .dps-i{width:15px;height:15px}.dps-stat b{display:block;font-size:19px;font-weight:700;line-height:1.3;font-variant-numeric:tabular-nums}.dps-stat-label{display:block;margin-top:1px;color:var(--dps-muted);font-size:11.5px}.dps-stat.k-req{--sc:#5b5cf0}.dps-stat.k-tasks{--sc:#0284c7}.dps-stat.k-ready{--sc:#16a34a}.dps-stat.k-blocked,.dps-stat.k-confirm{--sc:#d97706}.dps-stat.k-review{--sc:#e11d48}.dps-stat.k-sync{--sc:#0d9488}.dps-stat.k-session{--sc:#7c3aed}",
      "@media(prefers-color-scheme:dark){.dps-stat.k-req{--sc:#818cf8}.dps-stat.k-tasks{--sc:#38bdf8}.dps-stat.k-ready{--sc:#4ade80}.dps-stat.k-blocked,.dps-stat.k-confirm{--sc:#fbbf24}.dps-stat.k-review{--sc:#fb7185}.dps-stat.k-sync{--sc:#2dd4bf}.dps-stat.k-session{--sc:#a78bfa}}",
      // 空态：上方一枚虚线圆角方块（内铺点阵）+ 居中的收件盒图标（mask 画，跟随文字色）
      ".dps-empty{position:relative;padding:84px 14px 30px;text-align:center;color:var(--dps-muted);font-size:12.5px}.dps-empty strong{display:block;margin-bottom:4px;color:var(--dps-text);font-size:13.5px;font-weight:600}.dps-empty::before{content:\"\";position:absolute;top:20px;left:50%;width:54px;height:54px;margin-left:-27px;border-radius:17px;border:1.5px dashed var(--dps-line-strong);background:radial-gradient(var(--dps-dot) 1px,transparent 1.3px) 0 0/9px 9px,linear-gradient(180deg,var(--dps-panel2),var(--dps-panel))}.dps-empty::after{content:\"\";position:absolute;top:20px;left:50%;width:54px;height:54px;margin-left:-27px;background:var(--dps-muted);opacity:.8;-webkit-mask:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M22 12h-6l-2 3h-4l-2-3H2'/%3E%3Cpath d='M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z'/%3E%3C/svg%3E\") center/22px 22px no-repeat;mask:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M22 12h-6l-2 3h-4l-2-3H2'/%3E%3Cpath d='M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z'/%3E%3C/svg%3E\") center/22px 22px no-repeat}",
      ".dps-grid2{display:grid;grid-template-columns:minmax(170px,.8fr) minmax(0,2fr);gap:10px;align-items:start}",
      ".dps-cols-docs{display:grid;grid-template-columns:minmax(180px,.9fr) minmax(0,2.2fr);gap:10px;align-items:start}",
      ".dps-tree-box{display:flex;flex-direction:column;gap:2px;padding:10px;border-radius:16px;background:var(--dps-panel);border:1px solid var(--dps-card-line);box-shadow:inset 0 1px 0 var(--dps-card-hi),var(--dps-shadow-sm);max-height:520px;overflow:auto;scrollbar-width:thin}",
      ".dps-doc-view h1,.dps-doc-view h2,.dps-doc-view h3{margin:.9em 0 .4em;line-height:1.35}.dps-doc-view h1{font-size:18px}.dps-doc-view h2{font-size:15.5px}.dps-doc-view h3{font-size:14px}.dps-doc-view p{margin:.45em 0}.dps-doc-view ul,.dps-doc-view ol{margin:.45em 0;padding-left:1.4em}.dps-doc-view code{padding:1px 5px;border-radius:6px;background:var(--dps-tag);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px}.dps-doc-view pre{margin:.6em 0;padding:10px 12px;border-radius:10px;background:var(--dps-panel2);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;line-height:1.6;overflow:auto;white-space:pre-wrap;word-break:break-word}.dps-doc-view blockquote{margin:.5em 0;padding:2px 12px;border-left:3px solid var(--dps-line-strong);color:var(--dps-muted)}.dps-doc-view a{color:var(--dps-brand)}",
      ".dps-xref{display:inline;padding:0 4px;border-radius:6px;background:var(--dps-brand-weak);color:var(--dps-brand);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;cursor:pointer}.dps-xref:hover{text-decoration:underline}",
      ".dps-meta-line{margin:0 0 10px;color:var(--dps-muted);font-size:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}",
      ".dps-drawer{position:absolute;inset:0;z-index:30;display:grid;place-items:center;padding:16px;background:color-mix(in srgb,var(--dps-bg) 55%,transparent);backdrop-filter:blur(2px)}",
      ".dps-dialog{width:min(560px,100%);padding:16px;border:1px solid var(--dps-card-line);border-radius:16px;background:var(--dps-panel);box-shadow:var(--dps-shadow);max-height:calc(100% - 8px);overflow:auto;display:grid;gap:10px}.dps-dialog.wide{width:min(760px,100%)}",
      ".dps-dialog>h3{display:flex;align-items:center;gap:8px;margin:0;font-size:15px;font-weight:650}",
      ".dps-dialog-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}",
      ".dps-dialog-actions .dps-spacer{flex:1}",
      ".dps-toast-wrap{position:absolute;z-index:60;left:14px;bottom:14px;display:grid;gap:8px;pointer-events:none}.dps-toast{max-width:340px;padding:9px 13px;border:0;border-radius:12px;background:var(--dps-panel);box-shadow:var(--dps-shadow);font-size:12.5px}.dps-toast.error{color:var(--dps-danger)}",
      ".dps-sub{margin:8px 0 6px;color:var(--dps-muted);font-size:12px;font-weight:600}",
      ".dps-handoff{display:grid;gap:4px;padding:8px 10px;border-radius:10px;background:var(--dps-panel2)}.dps-handoff-head{display:flex;gap:8px;color:var(--dps-muted);font-size:11.5px;flex-wrap:wrap}.dps-handoff-body{font-size:12.5px;white-space:pre-wrap;word-break:break-word}",
      // 动态：时间线（左侧竖线 + 圆点，最新一条高亮）
      ".dps-activity{position:relative;display:grid;gap:2px;padding-left:18px}.dps-activity::before{content:\"\";position:absolute;left:5px;top:14px;bottom:14px;width:2px;border-radius:2px;background:linear-gradient(180deg,var(--dps-line-strong),transparent)}.dps-act{position:relative;display:flex;gap:8px;padding:6px 0;font-size:12.5px}.dps-act::before{content:\"\";position:absolute;left:-17px;top:13px;width:8px;height:8px;border-radius:50%;background:var(--dps-panel);border:2px solid var(--dps-brand)}.dps-act:first-child::before{background:var(--dps-brand);box-shadow:0 0 0 3px var(--dps-brand-weak)}.dps-act time{color:var(--dps-muted);font-size:11.5px;flex:none;min-width:118px}",
      ".dps-menu-wrap{position:relative;flex:none}.dps-menu{position:absolute;right:0;top:calc(100% + 6px);z-index:40;min-width:160px;padding:5px;border-radius:12px;background:var(--dps-panel);box-shadow:var(--dps-shadow);display:grid;gap:2px}.dps-menu-item{display:flex;align-items:center;width:100%;min-height:30px;padding:5px 10px;border:0;border-radius:8px;background:transparent;color:var(--dps-text);cursor:pointer;font:inherit;font-size:12.5px;text-align:left}.dps-menu-item:hover{background:var(--dps-hover)}.dps-menu-item.danger{color:var(--dps-danger)}.dps-menu-sep{height:1px;margin:3px 6px;background:var(--dps-line)}",
      ".dps-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}.dps-pcard{position:relative;overflow:hidden;padding:15px 14px 13px;border:1px solid var(--dps-card-line);border-radius:16px;background:var(--dps-panel);box-shadow:inset 0 1px 0 var(--dps-card-hi),var(--dps-shadow-sm);cursor:pointer;text-align:left;font:inherit;color:inherit;display:grid;gap:7px;transition:transform .12s,box-shadow .12s}.dps-pcard::before{content:\"\";position:absolute;inset:0 0 auto 0;height:3px;background:var(--dps-brand-grad)}.dps-pcard:hover{transform:translateY(-1px);box-shadow:0 6px 18px rgba(15,23,42,.12)}.dps-pcard-top{display:flex;align-items:center;gap:8px}.dps-pcard-code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;color:var(--dps-brand);font-weight:700}.dps-pcard-name{font-size:13.5px;font-weight:650}.dps-pcard-desc{color:var(--dps-muted);font-size:12px;min-height:2.4em;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}.dps-pcard-foot{display:flex;gap:10px;color:var(--dps-muted);font-size:11.5px;flex-wrap:wrap}",
      // 阶段卡：左侧状态色条（进行中 = 品牌渐变，已完成 = 绿）
      ".dps-phase{position:relative;padding:11px 13px 11px 16px;border-radius:12px;background:var(--dps-panel2);display:grid;gap:6px}.dps-phase::before{content:\"\";position:absolute;left:0;top:10px;bottom:10px;width:3px;border-radius:0 3px 3px 0;background:var(--dps-line-strong)}.dps-phase.is-in_progress::before{background:var(--dps-brand-grad)}.dps-phase.is-done::before{background:var(--dps-ok)}.dps-phase-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.dps-phase-head b{font-size:13px}.dps-phase-head .dps-spacer{flex:1}.dps-phase-goal{color:var(--dps-muted);font-size:12px}.dps-phases{display:grid;gap:8px}",
      ".dps-filterbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}.dps-filterbar .dps-select,.dps-filterbar .dps-input{width:auto;min-height:29px;font-size:12.5px}.dps-filterbar .dps-spacer{flex:1}",
      ".dps-root-large{position:fixed;inset:0;z-index:2147483000;background:var(--dps-bg)}",
      ".dps-preview-host{position:fixed;inset:12px 12px 12px auto;width:min(900px,calc(100vw - 24px));z-index:2147482500;overflow:hidden;border-radius:12px;box-shadow:var(--dps-shadow)}",
      "@media(max-width:760px){.dps-preview-host{inset:0;width:100%;border-radius:0}}",
      "@container(max-width:470px){.dps-grid2,.dps-cols-docs{grid-template-columns:1fr}.dps-form-row{grid-template-columns:1fr}}",
      ".dps-spacer{flex:1}",
      ".dps-muted{color:var(--dps-muted);font-size:11.5px}",
      // 步骤条：两行白卡 —— ① 概览｜阶段标签（名称 + 完成数）+ 步骤节点（✓ 已完成 / 渐变实心 = 当前步 / 空心 = 未开始，节点间有连接线）
      //   ② 「下一步」引导条（当前步 + 一键前往；全部完成时为绿色提示）在左，审核·会话·规范·动态在右
      ".dps-stepper{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px 10px;padding:7px 10px;border:1px solid var(--dps-card-line);border-radius:16px;background:var(--dps-panel);box-shadow:inset 0 1px 0 var(--dps-card-hi),var(--dps-shadow-sm);margin-bottom:12px}",
      ".dps-step{display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:4px 10px;border:0;border-radius:9px;background:transparent;color:var(--dps-muted);cursor:pointer;font:inherit;font-size:12.5px;white-space:nowrap;transition:background .15s,color .15s}.dps-step:hover{background:var(--dps-hover);color:var(--dps-text)}.dps-step.active{background:var(--dps-brand-weak);color:var(--dps-brand);font-weight:650}.dps-step .dps-i{width:15px;height:15px}",
      ".dps-step-count{display:inline-flex;align-items:center;justify-content:center;min-width:17px;height:18px;padding:0 4px;border-radius:9px;background:var(--dps-tag);color:var(--dps-muted);font-size:11px;font-weight:600;font-variant-numeric:tabular-nums}.dps-step.active .dps-step-count{background:var(--dps-panel);color:var(--dps-brand)}.dps-step-count.alert{background:var(--dps-warn-weak);color:var(--dps-warn)}",
      ".dps-stepper-sep{width:1px;height:20px;background:var(--dps-line-strong);margin:0 8px}",
      ".dps-stepper-main{grid-area:1/1/2/-1;display:flex;align-items:center;gap:4px;flex-wrap:wrap;min-width:0}",
      ".dps-step-util{grid-area:2/2/3/3;display:flex;align-items:center;gap:2px;justify-content:flex-end;flex-wrap:wrap}",
      ".dps-util-sep{width:1px;height:16px;background:var(--dps-line-strong);margin:0 5px;flex:none}",
      ".dps-util-group{color:var(--dps-muted);font-size:11px;padding:0 4px 0 2px;opacity:.75;white-space:nowrap}",
      ".dps-stage-tag{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px 0 9px;border-radius:999px;background:var(--dps-brand-btn);color:#fff;font-size:12px;font-weight:600;box-shadow:0 3px 10px rgba(79,70,229,.26)}.dps-stage-tag .dps-i{width:14px;height:14px}.dps-stage-tag b{padding-left:6px;margin-left:1px;border-left:1px solid rgba(255,255,255,.38);font-weight:700;font-variant-numeric:tabular-nums;opacity:.92}",
      ".dps-steps{display:flex;align-items:center;flex-wrap:wrap;margin:0;padding:0;list-style:none}",
      ".dps-step-item{display:flex;align-items:center}.dps-step-item:not(:last-child)::after{content:\"\";width:14px;height:2px;margin:0 2px;border-radius:2px;background:var(--dps-line-strong)}.dps-step-item.done:not(:last-child)::after{background:linear-gradient(90deg,var(--dps-ok),color-mix(in srgb,var(--dps-ok) 30%,var(--dps-line-strong)))}",
      ".dps-steps .dps-step{gap:7px;padding:4px 6px 4px 4px}.dps-step-node{position:relative;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;flex:none;border-radius:50%;border:1.5px solid var(--dps-line-strong);background:var(--dps-panel);color:var(--dps-muted);font-size:12px;font-weight:700;font-variant-numeric:tabular-nums}.dps-step-node .dps-i{width:14px;height:14px;stroke-width:2.6}.dps-step-item.done .dps-step{color:var(--dps-text)}.dps-step-item.done .dps-step-node{border-color:color-mix(in srgb,var(--dps-ok) 42%,transparent);background:var(--dps-ok-weak);color:var(--dps-ok)}.dps-step-item.current .dps-step{color:var(--dps-brand);font-weight:650}.dps-step-item.current .dps-step-node{border-color:transparent;background:var(--dps-brand-btn);color:#fff;box-shadow:0 0 0 4px var(--dps-brand-weak)}.dps-step-item.current .dps-step-node::before{content:\"\";position:absolute;inset:-2px;border-radius:50%;border:2px solid var(--dps-brand);animation:dps-pulse 2.4s ease-out infinite}",
      ".dps-next{grid-area:2/1/3/2;display:flex;align-items:center;gap:10px;min-width:0;min-height:40px;padding:5px 6px 5px 12px;border-radius:11px;background:linear-gradient(90deg,var(--dps-brand-weak),transparent 75%)}.dps-next::before{content:\"\";align-self:stretch;width:3px;border-radius:2px;background:var(--dps-brand-grad)}.dps-next-ico{display:grid;place-items:center;width:26px;height:26px;flex:none;border-radius:50%;background:var(--dps-brand-btn);color:#fff;box-shadow:0 3px 10px rgba(79,70,229,.28)}.dps-next-ico .dps-i{width:15px;height:15px;stroke-width:2.2}.dps-next-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px}.dps-next-text b{font-weight:650;color:var(--dps-brand)}.dps-next.ok{background:linear-gradient(90deg,var(--dps-ok-weak),transparent 75%)}.dps-next.ok::before{background:var(--dps-ok)}.dps-next.ok .dps-next-ico{background:var(--dps-ok);box-shadow:none}.dps-next.ok .dps-next-text b{color:var(--dps-ok)}",
      // 容器（.dps-root）窄于 680px 时「下一步」与页签各占一行
      "@container(max-width:679px){.dps-next{grid-area:2/1/3/-1}.dps-step-util{grid-area:3/1/4/-1;justify-content:flex-start}}",
      "@keyframes dps-pulse{0%{transform:scale(1);opacity:.75}70%,100%{transform:scale(1.6);opacity:0}}",
      ".dps-step-foot{display:flex;align-items:center;gap:10px;margin-top:12px;padding:10px 14px;border-radius:12px;background:var(--dps-ok-weak);color:var(--dps-ok);font-size:12.5px;border-left:3px solid currentColor}",
      // 线性图标：24 视口、描边跟随 currentColor（icon() 生成内联 SVG）
      ".dps-i{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;vertical-align:-3px}",
      // 文档卡：内边距交给各分区（头部 / 正文 / 底部动作条）；右上角同心弧装饰画在伪元素上
      ".dps-doc-card{padding:0;overflow:hidden}.dps-doc-card::before{content:\"\";position:absolute;top:-132px;right:-132px;width:264px;height:264px;border-radius:50%;pointer-events:none;background:repeating-radial-gradient(circle at center,transparent 0 19px,var(--dps-deco) 19px 20.5px);-webkit-mask-image:radial-gradient(circle at center,#000 0 64px,transparent 130px);mask-image:radial-gradient(circle at center,#000 0 64px,transparent 130px)}",
      ".dps-doc-pad{padding:14px 18px}",
      ".dps-doc-hero{position:relative;display:flex;align-items:flex-start;gap:12px;padding:16px 18px 13px;background:radial-gradient(380px 150px at 0% 0%,var(--dps-brand-weak),transparent 74%)}",
      ".dps-doc-icon{display:grid;place-items:center;width:42px;height:42px;flex:none;border-radius:12px;border:1px solid color-mix(in srgb,var(--dps-brand) 22%,transparent);background:color-mix(in srgb,var(--dps-brand) 13%,transparent);color:var(--dps-brand)}.dps-doc-icon .dps-i{width:22px;height:22px;stroke-width:1.6}.dps-doc-icon.dps-ov{color:#fff;border-color:transparent;background:var(--dps-brand-grad);box-shadow:0 6px 14px rgba(79,70,229,.3)}",
      ".dps-doc-copy{flex:1;min-width:0;display:grid;gap:4px}.dps-doc-eyebrow{display:flex;align-items:center;gap:6px;flex-wrap:wrap;color:var(--dps-muted);font-size:11.5px}.dps-code-chip{display:inline-flex;align-items:center;min-height:20px;padding:1px 8px;border-radius:6px;background:var(--dps-brand-weak);color:var(--dps-brand);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;font-weight:700}.dps-doc-title{margin:0;font-size:18px;font-weight:700;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      // 大纲：正文的二级标题列成 chips，点击滚到对应章节并高亮一下
      ".dps-doc-outline{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-top:3px}.dps-doc-outline-label{display:inline-flex;align-items:center;gap:4px;margin-right:2px;color:var(--dps-muted);font-size:12px}.dps-doc-outline-label .dps-i{width:13px;height:13px}.dps-doc-ol{display:inline-flex;align-items:center;padding:2px 9px;border:1px solid transparent;border-radius:999px;background:var(--dps-panel2);color:var(--dps-text);cursor:pointer;font:inherit;font-size:12px;white-space:nowrap;transition:background .15s,color .15s,border-color .15s}.dps-doc-ol i{margin-right:5px;font-style:normal;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:10.5px;font-weight:700;color:var(--dps-brand)}.dps-doc-ol:hover{border-color:color-mix(in srgb,var(--dps-brand) 35%,transparent);background:var(--dps-brand-weak);color:var(--dps-brand)}",
      // 正文（纸张排版）：一级标题下渐变短线；二级标题前带章节序号块；列表项用菱形 / 序号圆点；整段全角括号的占位说明弱化显示
      ".dps-doc-paper{counter-reset:dps-sec;padding:6px 18px 14px}.dps-doc-paper h1{display:flex;align-items:center;gap:10px;margin:.5em 0 .6em;font-size:17px;font-weight:700}.dps-doc-paper h1::after{content:\"\";width:34px;height:3px;border-radius:2px;background:var(--dps-brand-grad)}.dps-doc-paper h2{position:relative;margin:1.3em 0 .45em;padding-left:30px;border-radius:6px;font-size:15px;font-weight:700;counter-increment:dps-sec;scroll-margin:12px}.dps-doc-paper h2::before{content:counter(dps-sec,decimal-leading-zero);position:absolute;left:0;top:50%;transform:translateY(-50%);padding:1px 5px;border-radius:6px;background:var(--dps-brand-weak);color:var(--dps-brand);font-family:ui-monospace,Menlo,Consolas,monospace;font-size:10.5px;font-weight:700;line-height:1.35}.dps-doc-paper p{margin:.5em 0;line-height:1.75}.dps-doc-paper ul,.dps-doc-paper ol{margin:.35em 0 .6em;padding:0;list-style:none}.dps-doc-paper li{position:relative;margin:.3em 0;padding-left:18px;line-height:1.7}.dps-doc-paper li::before{content:\"\";position:absolute;left:4px;top:.74em;width:6px;height:6px;border-radius:1.5px;background:var(--dps-brand-grad);transform:rotate(45deg)}.dps-doc-paper ol{counter-reset:dps-li}.dps-doc-paper ol li{padding-left:24px}.dps-doc-paper ol li::before{content:counter(dps-li);counter-increment:dps-li;top:.56em;padding:0 5px;border-radius:999px;background:var(--dps-brand-weak);color:var(--dps-brand);font-size:10.5px;font-weight:700;line-height:1.5;transform:none}.dps-doc-paper .dps-doc-hint{color:var(--dps-muted);font-style:italic}.dps-doc-paper li.dps-doc-hint::before{background:transparent;border:1.5px dashed var(--dps-line-strong)}.dps-doc-paper hr{margin:1.2em 0;border:0;border-top:1px dashed var(--dps-line-strong)}.dps-doc-paper blockquote{border-left-color:var(--dps-brand);background:var(--dps-brand-weak);border-radius:0 8px 8px 0}.dps-doc-paper h2.flash{animation:dps-flash 1.5s ease-out}.dps-doc-paper .dps-empty{padding-top:66px;padding-bottom:22px}.dps-doc-paper .dps-empty::before,.dps-doc-paper .dps-empty::after{top:2px}",
      "@keyframes dps-flash{0%{background:var(--dps-brand-weak)}100%{background:transparent}}",
      ".dps-doc-foot{margin:0;padding:10px 18px;border-top:1px solid var(--dps-line);background:linear-gradient(180deg,var(--dps-panel2),var(--dps-panel))}",
      // 文档信息编辑态：正文只读预览 + agent 文档会话入口（不提供手写 textarea）
      ".dps-doc-ai-note{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:10px;background:var(--dps-brand-weak);color:var(--dps-brand);font-size:12px;margin-bottom:8px}.dps-doc-ai-note .dps-spacer{flex:1}",
      ".dps-doc-ro{max-height:360px;overflow:auto;padding:6px 14px 12px;border:1px solid var(--dps-line-strong);border-radius:12px;background:var(--dps-panel2);scrollbar-width:thin}",
      ".dps-doc-ro-empty{padding:26px 10px;text-align:center}",
      // 系统开启「减弱动态效果」时关闭脉冲与高亮动画
      "@media(prefers-reduced-motion:reduce){.dps-step-item.current .dps-step-node::before,.dps-doc-paper h2.flash{animation:none!important}}",
      ".dps-banner{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 14px;border-radius:12px;background:var(--dps-brand-weak);color:var(--dps-brand);margin-bottom:12px;font-size:13px;border-left:3px solid currentColor}.dps-banner.ok{background:var(--dps-ok-weak);color:var(--dps-ok)}",
      ".dps-check-list{display:grid;gap:4px;max-height:320px;overflow:auto;padding:6px;border-radius:10px;background:var(--dps-panel2)}.dps-check-row{display:flex;align-items:center;gap:8px;min-height:30px;padding:4px 8px;border-radius:8px}.dps-check-row:hover{background:var(--dps-hover)}.dps-check-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dps-chips{display:flex;gap:4px;flex-wrap:wrap}.dps-chip{cursor:pointer}",
      ".dps-phase.ready{background:var(--dps-ok-weak)}",
      ".dps-details{margin-top:4px}.dps-details summary{cursor:pointer;color:var(--dps-muted);font-size:12.5px;padding:6px 0;list-style:none}.dps-details summary::-webkit-details-marker{display:none}.dps-details summary::before{content:'▸ ';color:var(--dps-muted)}.dps-details[open] summary::before{content:'▾ '}.dps-details[open] summary{margin-bottom:6px;color:var(--dps-text)}",
      ".dps-badge.rejected{color:var(--dps-danger);background:var(--dps-danger-weak)}.dps-badge.blocked{color:var(--dps-warn);background:var(--dps-warn-weak)}.dps-badge.ready{color:var(--dps-ok);background:var(--dps-ok-weak)}",
      ".dps-badge.mode-design{color:var(--dps-brand);background:var(--dps-brand-weak)}.dps-badge.mode-fix{color:var(--dps-warn);background:var(--dps-warn-weak)}",
      ".dps-badge.sev-blocker,.dps-badge.sev-major{color:var(--dps-danger);background:var(--dps-danger-weak)}.dps-badge.sev-minor{color:var(--dps-warn);background:var(--dps-warn-weak)}.dps-badge.sev-info{color:var(--dps-info);background:var(--dps-info-weak)}",
      ".dps-tag{display:inline-block;padding:0 7px;border-radius:7px;font-size:11.5px;background:var(--dps-tag);color:var(--dps-muted);margin:1px 2px;white-space:nowrap}.dps-tag.layer{color:var(--dps-brand);background:var(--dps-brand-weak)}.dps-tag.kind{color:var(--dps-info);background:var(--dps-info-weak)}.dps-tag.blocked{color:var(--dps-warn);background:var(--dps-warn-weak)}",
      ".dps-finding{display:grid;grid-template-columns:auto 1fr auto;gap:8px;padding:8px 10px;border-radius:10px;background:var(--dps-panel2);align-items:start;margin:4px 0}.dps-finding .dps-f-title{font-weight:600;font-size:12.5px}.dps-finding .dps-f-detail{color:var(--dps-muted);font-size:12px}.dps-finding .dps-f-sug{font-size:12px;color:var(--dps-ok)}",
      ".dps-files{display:flex;flex-wrap:wrap;gap:4px}.dps-file{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;padding:1px 7px;border-radius:7px;background:var(--dps-panel2)}.dps-file b{color:var(--dps-ok);font-weight:600}.dps-file i{color:var(--dps-danger);font-style:normal}",
      ".dps-graph{width:100%;height:auto;display:block}",
      ".dps-table td:first-child,.dps-table .dps-code{white-space:nowrap}",
      // 表格里的短文本（状态、人名、时间等）不逐字折行：中文可在任意字间断行，窄列会把「已同步」折成两行
      ".dps-nowrap,.dps-table .dps-muted{white-space:nowrap}",
      ".dps-stat.warn b{color:var(--dps-warn)}.dps-stat.bad b{color:var(--dps-danger)}",
      // 自动拆分引导卡里的一行：左侧说明 +（可选）需求 chips 上下排列，右侧动作按钮；窄容器时按钮换行仍靠右
      ".dps-flow{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;padding:9px 12px;border-radius:10px;background:var(--dps-panel2)}.dps-flow+.dps-flow{margin-top:6px}.dps-flow-main{flex:1 1 260px;min-width:0;display:grid;gap:6px}.dps-flow-text{font-size:12.5px}.dps-flow>.dps-btn{margin-left:auto}",
      ".dps-callout{padding:8px 12px;border-radius:10px;background:var(--dps-brand-weak);color:var(--dps-brand);font-size:12.5px;margin-bottom:10px;border-left:3px solid currentColor}.dps-callout.warn{background:var(--dps-warn-weak);color:var(--dps-warn)}.dps-callout.ok{background:var(--dps-ok-weak);color:var(--dps-ok)}",
      ".dps-loading{opacity:.55;pointer-events:none}"
    ].join("");

    // ---- 基础帮助函数 ----
    function el(tag, className, text) {
      const e = document.createElement(tag);
      if (className) e.className = className;
      if (text !== undefined && text !== null) e.textContent = String(text);
      return e;
    }
    // 线性图标（路径取自 Lucide，24 视口）：icon() 生成内联 SVG，颜色跟随所在文字；btn() 第 4 个参数给按钮加前置图标
    const ICONS = {
      overview: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
      route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
      review: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
      sessions: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
      specs: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
      activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
      check: '<path d="M20 6 9 17l-5-5"/>',
      arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
      back: '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
      plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
      more: '<circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
      sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.287 1.288L3 12l5.8 1.9a2 2 0 0 1 1.288 1.287L12 21l1.9-5.8a2 2 0 0 1 1.287-1.288L21 12l-5.8-1.9a2 2 0 0 1-1.288-1.287Z"/><path d="M5 3v4"/><path d="M19 17v4"/><path d="M3 5h4"/><path d="M17 19h4"/>',
      tasks: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
      target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
      play: '<circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/>',
      lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
      help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
      sync: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
      messages: '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4c0-1.1.9-2 2-2h8a2 2 0 0 1 2 2v5Z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>',
      list: '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
      file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
      package: '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
      pen: '<path d="m12 19 7-7 3 3-7 7-3-3z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="m2 2 7.586 7.586"/><circle cx="11" cy="11" r="2"/>',
      plug: '<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>',
      db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>',
      rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
      edit: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
      history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
      "file-plus": '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M9 15h6"/><path d="M12 18v-6"/>',
      trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>'
    };
    function icon(name, cls) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "dps-i" + (cls ? " " + cls : ""));
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      svg.innerHTML = ICONS[name] || ICONS.file;
      return svg;
    }
    function btn(text, className, handler, iconName, trailIconName) {
      const b = el("button", "dps-btn" + (className ? " " + className : ""));
      b.type = "button";
      if (iconName) b.append(icon(iconName));
      if (text) b.append(el("span", "", text));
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
      w.append(el("label", "", label), control);
      return w;
    }
    function badge(text, cls) { return el("span", "dps-badge " + (cls || ""), text); }
    function progressBar(percent) {
      const w = el("div", "dps-prog");
      const track = el("div", "dps-prog-track");
      const fill = el("div", "dps-prog-fill");
      fill.style.width = Math.max(0, Math.min(100, percent || 0)) + "%";
      track.append(fill);
      w.append(track, el("span", "dps-prog-num", (percent || 0) + "%"));
      return w;
    }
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

    // ---- 文案映射 ----
    const L = {
      task: { todo: "待办", doing: "进行中", review: "待验收", done: "已完成", cancelled: "已取消", blocked: "被阻塞" },
      req: { draft: "草稿", rejected: "已打回", confirmed: "已定稿", in_progress: "进行中", done: "已完成", dropped: "已放弃" },
      phase: { planned: "未开始", in_progress: "进行中", done: "已完成" },
      project: { creating: "创建阶段", maintaining: "维护阶段", archived: "已归档" },
      doc: { draft: "草稿", published: "已发布" },
      specCat: { "coding-style": "编码规范", "api-convention": "接口约定", "db-convention": "库表约定", commit: "提交规范", test: "测试规范", env: "环境约定", preference: "习惯偏好", lessons: "踩坑记录", other: "其他" },
      specSrc: { manual: "人工", review: "审核沉淀", retro: "阶段复盘" },
      prio: { P0: "P0", P1: "P1", P2: "P2", P3: "P3" },
      review: { requested: "已发起", running: "审核中", passed: "通过", failed: "不通过", changes_requested: "已打回", closed: "已关闭", stale: "已过期" },
      reviewType: { "working-tree": "未提交代码", sessions: "按会话记录", "commit-range": "提交范围" },
      conformance: { yes: "符合", partial: "部分符合", no: "不符合" },
      mode: { design: "设计", fix: "修复" },
      kind: { feature: "功能", fix: "修复", chore: "杂项" },
      layer: { fullstack: "前后端", frontend: "前端", backend: "后端", infra: "基础设施", docs: "文档" },
      sev: { blocker: "阻塞", major: "主要", minor: "次要", info: "提示" },
      cat: { scope: "范围", conformance: "符合度", "spec-violation": "规范", bug: "缺陷", security: "安全", performance: "性能", style: "风格", docs: "文档" },
      exp: { met: "满足", partial: "部分满足", unmet: "未满足", "n/a": "不适用" },
      readiness: { planned: "规划中", ready: "可开工", blocked: "被阻塞", in_progress: "进行中", done: "已完成" },
      policy: { suggest: "提示审核", require: "要求通过的审核", off: "不检查" }
    };
    const DIMS = [["scope", "① 范围：是否有额外改动"], ["conformance", "② 符合度：是否实现描述的每一点"], ["spec-violation", "③ 规范：是否违反启用规范"], ["quality", "④ 质量：缺陷 / 安全 / 性能 / 风格"], ["docs", "⑤ 文档：需求与文档是否需同步"]];
    const REQ_ACTIVE = ["confirmed", "in_progress", "done"]; // 允许拆任务的需求状态（与服务端一致）
    const dimOf = (cat) => ["bug", "security", "performance", "style"].includes(cat) ? "quality" : cat;
    const badgeCls = {
      todo: "st-todo", doing: "st-doing", review: "st-review", done: "st-done", cancelled: "st-cancelled", blocked: "blocked",
      draft: "draft", rejected: "rejected", confirmed: "confirmed", in_progress: "st-doing", dropped: "st-cancelled",
      planned: "planned", ready: "ready", creating: "creating", maintaining: "maintaining", archived: "archived", published: "published",
      requested: "st-doing", running: "st-doing", passed: "st-done", failed: "rejected", changes_requested: "rejected", closed: "", stale: "st-cancelled"
    };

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
      for (const raw of lines) {
        const line = raw.replace(/\s+$/, "");
        if (/^```/.test(line)) {
          closeList();
          if (inCode) { out.push("</pre>"); inCode = false; }
          else { out.push("<pre>"); inCode = true; }
          continue;
        }
        if (inCode) { out.push(esc(raw)); continue; }
        if (!line.trim()) { closeList(); continue; }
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
        let headEl = null;
        let mainEl = null;
        let drawer = null;
        let toastWrap = null;
        let popMenuEl = null;
        let popMenuAnchor = null;

      // 记忆上次打开的项目/页签（刷新或重开工作台回到原处）
      const LS_PROJECT = "dps.lastProjectId";
      const LS_TAB = "dps.lastTab";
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
        taskOpen: new Set(),
        taskFilterStatus: "",
        taskFilterQ: "",
        docSelectedId: null,
        docMode: "read",
        selectedReviewId: null,
        selectedSessions: [],
        breakdownOff: new Set()   // 自动拆分卡里被取消勾选的需求 id（默认全选）
      };

      function toast(message, isError) {
        if (!toastWrap) return;
        const item = el("div", "dps-toast" + (isError ? " error" : ""), message);
        toastWrap.append(item);
        setTimeout(() => item.remove(), 3600);
      }
      function run(promise, busyEl) {
        if (busyEl) busyEl.classList.add("dps-loading");
        return promise.finally(() => { if (busyEl) busyEl.classList.remove("dps-loading"); });
      }

      // 全局浮动 ⋯ 菜单（挂载在 root 下，避免被 .dps-table overflow:hidden 裁切）
      function closePopMenu() {
        if (popMenuEl) {
          popMenuEl.classList.add("dps-hidden");
          popMenuEl.textContent = "";
        }
        if (popMenuAnchor) {
          popMenuAnchor.classList.remove("open");
          popMenuAnchor = null;
        }
      }
      function openPopMenu(anchorBtn, items) {
        if (!popMenuEl || !root) return;
        if (popMenuAnchor === anchorBtn && !popMenuEl.classList.contains("dps-hidden")) {
          closePopMenu();
          return;
        }
        closePopMenu();
        const valid = (items || []).filter(Boolean);
        if (!valid.length) return;
        valid.forEach((it) => {
          if (it.sep) { popMenuEl.append(el("div", "dps-menu-sep")); return; }
          const item = el("button", "dps-menu-item" + (it.danger ? " danger" : ""));
          item.type = "button";
          if (it.icon) item.append(icon(it.icon));
          item.append(el("span", "", it.label));
          item.addEventListener("click", (e) => {
            e.stopPropagation();
            closePopMenu();
            if (typeof it.onClick === "function") it.onClick();
          });
          popMenuEl.append(item);
        });
        popMenuEl.classList.remove("dps-hidden");
        const rr = root.getBoundingClientRect();
        const br = anchorBtn.getBoundingClientRect();
        const mw = popMenuEl.offsetWidth || 160;
        const mh = popMenuEl.offsetHeight || 100;
        let left = br.right - rr.left - mw;
        if (left < 8) left = Math.max(8, br.left - rr.left);
        if (left + mw > rr.width - 8) left = Math.max(8, rr.width - mw - 8);
        let top = br.bottom - rr.top + 4;
        if (top + mh > rr.height - 8) top = Math.max(8, br.top - rr.top - mh - 4);
        popMenuEl.style.left = Math.round(left) + "px";
        popMenuEl.style.top = Math.round(top) + "px";
        popMenuAnchor = anchorBtn;
        popMenuAnchor.classList.add("open");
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

      function openDrawer(buildContent, wide) {
        closePopMenu();
        drawer.textContent = "";
        const dialog = el("div", "dps-dialog" + (wide ? " wide" : ""));
        buildContent(dialog);
        drawer.append(dialog);
        drawer.classList.remove("dps-hidden");
        return dialog;
      }
      function closeDrawer() {
        drawer.textContent = "";
        drawer.classList.add("dps-hidden");
      }
      function confirmModal(title, message, onConfirm, danger, okLabel) {
        openDrawer((d) => {
          d.append(el("h3", "", title), el("p", "", message));
          const actions = el("div", "dps-dialog-actions");
          const cancel = btn("取消", "", closeDrawer);
          const ok = btn(okLabel || "确认", danger ? "danger-solid" : "primary", () => {
            ok.disabled = true;
            Promise.resolve().then(onConfirm)
              .catch((e) => toast(e instanceof Error ? e.message : String(e), true))
              .finally(() => { ok.disabled = false; });
          });
          actions.append(cancel, ok);
          d.append(actions);
        });
      }

      // 通用表单弹窗：fields: [{key,label,type,options,value,placeholder,span}]
      function formModal(opt) {
        openDrawer((d) => {
          d.append(el("h3", "", opt.title));
          if (opt.note) d.append(el("div", "dps-muted", opt.note));
          const form = el("div", "dps-form");
          const controls = {};
          opt.fields.forEach((f) => {
            let control;
            if (f.type === "textarea") control = textareaEl(f.placeholder, f.value ?? "");
            else if (f.type === "select") control = selectEl(f.options || [], f.value);
            else if (f.type === "checkbox") {
              control = el("input");
              control.type = "checkbox";
              control.checked = Boolean(f.value);
            } else if (f.type === "number") control = inputEl("number", f.placeholder, f.value ?? "");
            else if (f.type === "date") control = inputEl("date", "", f.value ?? "");
            else control = inputEl("text", f.placeholder, f.value ?? "");
            if (f.readonly) control.readOnly = true;
            controls[f.key] = control;
            const field = fieldEl(f.label, control);
            if (f.suggestions && f.suggestions.length && "list" in control) {
              const listId = "dps-list-" + opt.title.replace(/\s/g, "") + "-" + f.key;
              const datalist = el("datalist");
              datalist.id = listId;
              f.suggestions.forEach((s) => {
                const opt2 = el("option");
                opt2.value = s;
                datalist.append(opt2);
              });
              field.append(datalist);
              control.setAttribute("list", listId);
            }
            if (f.span === "full" || f.type === "textarea") form.append(field);
            else form.append(field);
          });
          d.append(form);
          const actions = el("div", "dps-dialog-actions");
          actions.append(btn("取消", "", closeDrawer));
          const submit = btn(opt.submitLabel || "保存", opt.submitCls || "primary", () => {
            const values = {};
            opt.fields.forEach((f) => {
              const c = controls[f.key];
              values[f.key] = f.type === "checkbox" ? c.checked
                : f.type === "number" ? (c.value === "" ? null : Number(c.value))
                : c.value;
            });
            submit.disabled = true;
            Promise.resolve(opt.onSubmit(values))
              .then(() => { closeDrawer(); })
              .catch((e) => toast(e instanceof Error ? e.message : String(e), true))
              .finally(() => { submit.disabled = false; });
          });
          actions.append(submit);
          d.append(actions);
        });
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
      // opts.restore：恢复上次页签；opts.fresh：新建项目后直接进入总览文档（阅读态，正文由 agent 沟通后写入）
      function openProject(id, opts = {}) {
        return rpc("project.open", { id }).then((bundle) => {
          state.bundle = bundle;
          state.activeProjectId = bundle.project.id;
          lsSet(LS_PROJECT, bundle.project.id);
          // 页签：恢复上次 → 否则落到步骤条「当前步」（新建项目即「总览文档」）；全部完成则看概览
          const stage = bundle.stage || { steps: [] };
          const stepTabs = (stage.steps || []).map((s) => s.tab);
          const savedTab = opts.restore ? lsGet(LS_TAB) : null;
          state.tab = (savedTab && (stepTabs.includes(savedTab) || ["overview", "docs", "tasks", "reviews", "sessions", "activity"].includes(savedTab)))
            ? savedTab
            : (stage.current ? ((stage.steps || []).find((s) => s.key === stage.current) || {}).tab || "overview" : "overview");
          if (!opts.restore) state.taskOpen = new Set();
          state.docSelectedId = bundle.docs.length ? (bundle.docs.find((d) => d.isOverview) || bundle.docs[0]).id : null;
          state.docMode = "read";
          state.taskFilterStatus = "";
          state.taskFilterQ = "";
          state.breakdownOff = new Set();
          lsSet(LS_TAB, state.tab);
        });
      }
      // 回到项目列表（记忆一并清除）
      function goToList() {
        state.bundle = null;
        state.activeProjectId = null;
        lsSet(LS_PROJECT, null);
        renderAll();
      }
      function reloadBundle() {
        if (!state.bundle) return Promise.resolve();
        return rpc("project.open", { id: state.bundle.project.id }).then((bundle) => {
          state.bundle = bundle;
          if (state.docSelectedId && !bundle.docs.some((d) => d.id === state.docSelectedId)) {
            state.docSelectedId = bundle.docs.length ? (bundle.docs.find((d) => d.isOverview) || bundle.docs[0]).id : null;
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
      function taskChildren(id) { return B().tasks.filter((t) => t.parentTaskId === id && t.status !== "cancelled"); }
      function userOptions() {
        return (B() ? B().users : []).map((u) => ({ value: u.id, label: u.displayName || u.username }));
      }
      function moduleTree() {
        const mods = B().modules;
        const roots = mods.filter((m) => !m.parentId);
        const render = (list, depth) => list.flatMap((m) => [{ m, depth }, ...render(mods.filter((c) => c.parentId === m.id), depth + 1)]);
        return render(roots, 0);
      }
      function phaseProgress(phaseId) {
        const ph = B().phases.find((x) => x.id === phaseId);
        if (ph && typeof ph.topTasks === "number") return { total: ph.topTasks, done: ph.topDone };
        const top = B().tasks.filter((t) => t.phaseId === phaseId && t.level === 1 && t.status !== "cancelled");
        const done = top.filter((t) => t.status === "done").length;
        return { total: top.length, done };
      }
      function reqTaskCount(reqId) { return B().tasks.filter((t) => t.requirementId === reqId && t.status !== "cancelled").length; }
      function docTree() {
        const docs = B().docs;
        const roots = docs.filter((d) => !d.parentId);
        const render = (list, depth) => list.flatMap((d) => [{ d, depth }, ...render(docs.filter((c) => c.parentId === d.id), depth + 1)]);
        return render(roots, 0);
      }

      // ---- 头部 ----
      function buildHead() {
        const head = el("header", "dps-head");
        const headProject = state.bundle ? B().project : null;
        if (headProject) {
          const back = el("button", "dps-icon-btn");
          back.type = "button";
          back.title = "返回全部项目";
          back.setAttribute("aria-label", "返回全部项目");
          back.append(icon("back"));
          back.addEventListener("click", goToList);
          head.append(back);
        }
        head.append(el("div", "dps-logo", "PM"));
        const copy = el("div", "dps-head-copy");
        const activeBinding = headProject
          ? state.bindings.find((b) => b.projectId === headProject.id && b.deviceName === state.deviceName)
          : null;
        copy.append(el("strong", "", headProject ? `${headProject.code} · ${headProject.name}` : "项目工作台"));
        copy.append(el("span", "", headProject
          ? `${L.project[headProject.status] || headProject.status} · 设备 ${state.deviceName}${activeBinding ? "（工作区 " + activeBinding.dshWorkspaceName + "）" : "（未绑定工作区，⋯ 菜单可绑定）"}`
          : `共 ${state.projects.length} 个项目 · 设备 ${state.deviceName}`));
        head.append(copy);

        const actions = el("div", "dps-head-actions");
        if (headProject && state.projects.length > 1) {
          // 项目内多项目快速切换器：本设备已绑定工作区的项目排前面（● 标记）
          const boundIds = new Set(
            state.bindings.filter((b) => b.deviceName === state.deviceName).map((b) => b.projectId)
          );
          const ordered = state.projects.slice().sort((a, b) =>
            ((boundIds.has(b.id) ? 1 : 0) - (boundIds.has(a.id) ? 1 : 0)) || a.code.localeCompare(b.code)
          );
          const options = ordered.map((p) => ({
            value: p.id,
            label: (boundIds.has(p.id) ? "● " : "") + p.code + " " + p.name
          }));
          const pSelect = selectEl(options, headProject.id);
          pSelect.style.width = "auto";
          pSelect.style.minWidth = "130px";
          pSelect.title = "切换项目（● = 本设备已绑定工作区）";
          pSelect.addEventListener("change", () => {
            const id = Number(pSelect.value);
            if (!id || id === headProject.id) return;
            run(openProject(id), mainEl).then(renderAll).catch((e) => toast(e.message, true));
          });
          actions.append(pSelect);
        }
        // 列表页「新建项目」为主按钮；项目内降级为次按钮，把主色焦点留给当前项目的核心下一步
        actions.append(btn("新建项目", headProject ? "" : "primary", () => projectForm(null), "plus"));
        const headMenuItems = [
          { label: "绑定管理", icon: "plug", onClick: () => bindingsModal() }
        ];
        if (state.bundle) {
          headMenuItems.push(
            { sep: true },
            { label: "绑定本机工作区", icon: "plug", onClick: () => bindingForm(B().project) },
            { label: "项目设置", icon: "edit", onClick: () => projectForm(B().project) },
            { sep: true },
            {
              label: "删除项目", icon: "trash", danger: true, onClick: () => {
                confirmModal("删除项目", `确认删除项目 ${B().project.code}「${B().project.name}」？有未完成任务时会被拒绝。`, () => {
                  rpc("project.delete", { id: B().project.id }).then(() => {
                    state.bundle = null;
                    state.activeProjectId = null;
                    closeDrawer();
                    refreshAll();
                    toast("项目已删除");
                  });
                }, true, "删除项目");
              }
            }
          );
        }
        actions.append(rowMenuBtn(headMenuItems, "更多操作"));

        const expand = el("button", "dps-icon-btn", "⤢");
        expand.type = "button";
        expand.title = "大屏显示";
        expand.addEventListener("click", () => root.classList.toggle("dps-root-large"));
        actions.append(expand);
        if (typeof onRequestClose === "function") {
          const close = el("button", "dps-close", "×");
          close.type = "button";
          close.title = "关闭工作台";
          close.setAttribute("aria-label", "关闭项目工作台");
          close.addEventListener("click", onRequestClose);
          actions.append(close);
        }
        head.append(actions);
        return head;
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
        if (!options.length) { toast("左侧 DSH 工作区都已绑定到其他项目，请先在「绑定管理」解绑", true); return; }
        formModal({
          title: `绑定「${project.name}」到本机工作区`,
          fields: [
            { key: "deviceName", label: "设备名称（当前设备）", type: "text", value: state.deviceName, readonly: true },
            // 从左侧 DSH 工作区列表下拉选择，不手填；路径随注册表自动带上
            { key: "dshWorkspaceName", label: "本机工作区（来自左侧 DSH 工作区列表）", type: "select", options, value: existing ? existing.dshWorkspaceName : options[0].value }
          ],
          onSubmit: (v) => {
            const ws = state.dshWorkspaces.find((w) => w.title === v.dshWorkspaceName);
            return rpc("binding.save", { deviceName: v.deviceName, dshWorkspaceName: v.dshWorkspaceName, localPath: ws ? ws.path : "", projectId: project.id })
              .then((res) => {
                if (res && Array.isArray(res.bindings)) state.bindings = res.bindings;
                toast("绑定已保存：agent 在这个工作区里会自动定位到本项目");
                return refreshAll();
              });
          }
        });
      }
      function bindingsModal() {
        openDrawer((d) => {
          d.append(el("h3", "", "绑定管理"));
          const list = state.bindings;
          if (!list.length) d.append(el("p", "", "暂无绑定。创建项目时可同时选择本机工作区；已有项目可在 ⋯ 菜单「绑定本机工作区」。"));
          list.forEach((b) => {
            const p = state.projects.find((x) => x.id === b.projectId);
            const row = el("div", "dps-handoff");
            const head = el("div", "dps-handoff-head");
            head.append(el("b", "", p ? p.code + " " + p.name : "#" + b.projectId), el("span", "", `${b.deviceName} → ${b.dshWorkspaceName}`));
            if (b.localPath) head.append(el("span", "", b.localPath));
            row.append(head);
            const foot = el("div", "dps-handoff-head");
            foot.append(el("span", "", "绑定于 " + fmtTime(b.createdAt)));
            foot.append(btn("解绑", "dps-btn-sm danger", () => {
              rpc("binding.delete", { id: b.id }).then((res) => {
                if (res && Array.isArray(res.bindings)) state.bindings = res.bindings;
                closeDrawer();
                toast("已解绑");
                return refreshAll();
              }).catch((e) => toast(e.message, true));
            }));
            row.append(foot);
            d.append(row);
          });
          d.append(btn("关闭", "", closeDrawer));
        });
      }
      function projectForm(project) {
        const isEdit = Boolean(project);
        const fields = [
          { key: "code", label: "项目代号（大写字母数字，如 PAY）", type: "text", value: project ? project.code : "", placeholder: "PAY" },
          { key: "name", label: "项目名称", type: "text", value: project ? project.name : "" },
          { key: "description", label: "描述", type: "textarea", value: project ? project.description : "" }
        ];
        if (!isEdit) {
          // 建项目 + 绑定本机工作区一步完成：只列尚未占用的 DSH 工作区；唯一空闲时默认选中
          const free = freeWorkspaceTitles(null);
          fields.push({
            key: "dshWorkspaceName",
            label: "绑定本机工作区（可选；之后可在 ⋯ 菜单改绑）",
            type: "select",
            options: [{ value: "", label: "暂不绑定" }, ...free.map((w) => ({ value: w.title, label: w.title + (w.path ? "  ·  " + w.path : "") }))],
            value: free.length === 1 ? free[0].title : ""
          });
        } else {
          // 生命周期状态只在编辑时可改；新建项目一律从「创建阶段」开始
          fields.push({ key: "status", label: "项目状态", type: "select", options: [
            { value: "creating", label: L.project.creating },
            { value: "maintaining", label: L.project.maintaining },
            { value: "archived", label: L.project.archived }
          ], value: project.status });
          // v0.4：默认工作模式 + 审核策略
          const policy = project.reviewPolicy || { onSubmit: "suggest", autoReopen: true };
          fields.push({ key: "defaultMode", label: "默认工作模式（模式建议的信号之一）", type: "select", options: [
            { value: "", label: "（按项目状态推导）" }, { value: "design", label: "设计 design" }, { value: "fix", label: "修复 fix" }
          ], value: project.defaultMode || "" });
          fields.push({ key: "onSubmit", label: "提验收时的审核要求", type: "select", options: Object.entries(L.policy).map(([value, label]) => ({ value, label })), value: policy.onSubmit || "suggest" });
          fields.push({ key: "autoReopen", label: "审核不通过时自动把任务打回进行中（关闭则仅提示）", type: "checkbox", value: policy.autoReopen !== false });
        }
        formModal({
          title: isEdit ? "项目设置" : "新建项目（可同时绑定本机工作区）",
          fields,
          onSubmit: (v) => {
            if (isEdit) {
              const patch = { name: v.name, description: v.description, status: v.status, defaultMode: v.defaultMode || null, reviewPolicy: { onSubmit: v.onSubmit, autoReopen: v.autoReopen } };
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
                toast("项目已创建（自动生成「项目总览」文档）" + (bind ? "，已绑定本机工作区「" + bind.dshWorkspaceName + "」" : "") + "；先填总览文档");
                return loadMeta().then(() => openProject(created.id, { fresh: true })).then(renderAll);
              });
          }
        });
      }

      // ---- 项目列表页（全部项目；一设备多项目，每项目可绑定各自工作区） ----
      function renderProjectList(section) {
        const card = el("div", "dps-card");
        const head = el("div", "dps-card-head");
        head.append(el("h3", "", "全部项目"), el("small", "", `设备：${state.deviceName} · 可创建多个项目，各自绑定不同工作区`));
        card.append(head);

        if (!state.projects.length) {
          const empty = el("div", "dps-empty");
          empty.append(
            el("strong", "", "还没有项目"),
            el("div", "", "创建一个项目并绑定本机 DSH 工作区，即可与 agent 共享文档、需求、任务与审核进度。")
          );
          const cta = el("div", "dps-empty-cta");
          cta.append(btn("新建第一个项目", "primary", () => projectForm(null), "plus"));
          empty.append(cta);
          card.append(empty);
        } else {
          const grid = el("div", "dps-cards");
          state.projects.forEach((p) => {
            const binding = state.bindings.find((b) => b.projectId === p.id && b.deviceName === state.deviceName);
            const item = el("button", "dps-pcard");
            item.type = "button";
            const top = el("div", "dps-pcard-top");
            top.append(el("span", "dps-pcard-code", p.code), badge(L.project[p.status] || p.status, p.status));
            top.append(el("span", "dps-spacer"));
            item.append(top);
            item.append(el("div", "dps-pcard-name", p.name));
            item.append(el("div", "dps-pcard-desc", p.description || "（无描述）"));
            const foot = el("div", "dps-pcard-foot");
            foot.append(binding
              ? el("span", "dps-badge creating", "工作区 " + binding.dshWorkspaceName)
              : el("span", "dps-badge draft", "未绑定（可选）"));
            foot.append(el("span", "", "更新 " + fmtTime(p.updatedAt)));
            foot.append(el("span", "dps-spacer"), el("span", "", "进入 →"));
            item.append(foot);
            item.addEventListener("click", () => {
              run(openProject(p.id), mainEl).then(renderAll).catch((e) => toast(e.message, true));
            });
            grid.append(item);
          });
          card.append(grid);
          const tip = el("div", "dps-meta-line");
          tip.style.marginTop = "10px";
          tip.append(el("span", "", "改绑/解绑：打开项目后点右上角 ⋯ 菜单「绑定本机工作区」，或在「绑定管理」里统一处理。"));
          card.append(tip);
        }
        section.append(card);
      }

      // ---- 项目详情页 ----
      function goTab(key) { state.tab = key; lsSet(LS_TAB, key); renderAll(); }
      function goNextStep() {
        const next = B().stage && B().stage.current;
        if (next) goTab(((B().stage.steps || []).find((s) => s.key === next) || {}).tab || "overview");
      }

      // ---- 发起会话（通用）：新建 DSH 会话 → 跳到会话页 → 输入框预填（流程文件用宿主内置 @ 引用 chip 折叠显示） ----
      // 会话页挂载并绑定后，经 conversation.input 写入草稿并把 @playbook 引用替换为文件 chip（显示 plan.md）；
      // 宿主无 chip 通道或拒绝插入时保留短提示词原文（含 @ 相对引用 / 绝对路径），不自动发送
      // 宿主在草稿变更后不会主动把光标收尾：等输入框 DOM 文本与草稿一致后，聚焦并把光标放到末尾
      function placeComposerCaretAtEnd(expectedDraft) {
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
      function seedHostComposer(sessionId, res) {
        const sessions = hostServices.sessions;
        const conversation = hostServices.conversation;
        if (!sessions || typeof sessions.scope !== "function" || !conversation || !conversation.input || typeof conversation.input.for !== "function") return false;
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
            if (!composer || !composer.ref) { input.setDraft(plainText); placeComposerCaretAtEnd(plainText); return; }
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
              placeComposerCaretAtEnd(snap.draft); // 无 chip 通道：保留纯文本短提示词，光标同样收尾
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
            placeComposerCaretAtEnd(next ? next.draft : "");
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
      function sessionManualModal(hint, wsName, promptText) {
        openDrawer((d) => {
          d.append(el("h3", "", "手动发起会话"));
          if (hint) d.append(el("div", "dps-callout warn", hint));
          d.append(el("div", "dps-muted", `步骤：1) 左侧切到工作区「${wsName}」并新建会话；2) 把下方提示词粘贴到输入框并发送。`));
          const ta = textareaEl("", promptText);
          ta.readOnly = true;
          ta.style.minHeight = "88px";
          d.append(fieldEl("提示词", ta));
          const actions = el("div", "dps-dialog-actions");
          actions.append(
            btn("复制提示词", "", () => { navigator.clipboard?.writeText(promptText).then(() => toast("已复制提示词")).catch(() => {}); }),
            btn("关闭", "primary", closeDrawer)
          );
          d.append(actions);
        });
      }
      function sessionCreatedModal(res) {
        const promptText = res.prompt || "";
        openDrawer((d) => {
          d.append(el("h3", "", "会话已创建"));
          d.append(el("div", "dps-callout", "已在本机工作区新建会话；请在左侧「工作区」列表打开它，并把提示词粘贴到输入框后发送。"));
          d.append(el("div", "dps-muted", "会话 ID：" + res.sessionId));
          const actions = el("div", "dps-dialog-actions");
          actions.append(
            btn("复制提示词", "", () => { navigator.clipboard?.writeText(promptText).then(() => toast("已复制提示词")).catch(() => {}); }),
            btn("重新打开会话", "", () => { if (openHostSession(res.sessionId, res, () => toast("无法自动打开：请在左侧工作区列表点击该会话", true))) closeDrawer(); else toast("无法自动打开：请在左侧工作区列表点击该会话", true); }),
            btn("关闭", "primary", closeDrawer)
          );
          d.append(actions);
        });
      }
      // opts: { kind: execute | review | review-sessions | breakdown | doc | task | custom, taskCode?, reviewCode?, docCode?, sessionIds?, prompt? }
      function startSession(opts) {
        const project = B().project;
        const o = opts || {};
        const binding = state.bindings.find((b) => b.projectId === project.id && b.deviceName === state.deviceName);
        if (!binding) {
          if (o._refreshed) { toast("项目尚未绑定本机工作区：请先在右上角 ⋯ 菜单「绑定本机工作区」", true); return; }
          // 绑定可能刚在服务端保存而前端状态尚未刷新：先拉一次最新绑定再判断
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
          sessionIds: o.sessionIds || [],
          prompt: o.prompt || "",
          mode: o.mode || ""
        }).then((res) => {
          const promptText = res.prompt || "";
          if (!res.available) { sessionManualModal(res.hint || "", binding.dshWorkspaceName, promptText); return; }
          reloadBundle().then(renderAll);
          if (!openHostSession(res.sessionId, res, () => sessionCreatedModal(res))) sessionCreatedModal(res);
        }).catch((e) => toast(e instanceof Error ? e.message : String(e), true));
      }
      // 大任务拆分设计：新建独立会话，落到任务页审批
      function startBreakdownSession(target) {
        const code = target && (target.taskCode || (Array.isArray(target.taskCodes) ? target.taskCodes[0] : ""));
        if (!code) { toast("缺少要拆分设计的大任务编号", true); return; }
        startSession({ kind: "breakdown", taskCode: code, toast: `正在新建拆分设计会话（${code}）…` });
      }
      // 文档会话：正文不由用户直接手写，先和 agent 沟通，由 agent 总结后通过 pm_update_doc 写入并留版
      function startDocSession(doc) {
        startSession({ kind: "doc", docCode: doc.code, toast: `正在新建文档会话（${doc.code}）…` });
      }
      function renderProjectDetail(section) {
        const p = B().project;
        const stage = B().stage || { steps: [], current: null };
        if (stage.readyForMaintenance) {
          const banner = el("div", "dps-banner ok");
          banner.append(el("span", "", "顶层任务与审核均已完成，可转入维护阶段。"));
          banner.append(el("span", "dps-spacer"));
          banner.append(btn("转入维护阶段", "accept dps-btn-sm", () => {
            rpc("project.update", { id: p.id, patch: { status: "maintaining" } })
              .then(() => { toast("项目已转入维护阶段"); reloadBundle().then(renderAll); })
              .catch((e) => toast(e.message, true));
          }, "check"));
          section.append(banner);
        }
        const bar = el("div", "dps-stepper");
        const tabBtn = (key, label, opt = {}) => {
          const b = el("button", "dps-step" + (state.tab === key ? " active" : ""), label);
          b.type = "button";
          if (opt.title) b.title = opt.title;
          if (opt.icon) b.prepend(icon(opt.icon));
          if (opt.count) b.append(el("span", "dps-step-count" + (opt.alert ? " alert" : ""), String(opt.count)));
          b.addEventListener("click", () => goTab(key));
          return b;
        };
        const main = el("div", "dps-stepper-main");
        main.append(tabBtn("overview", "概览", { icon: "overview", title: "项目概况与最近动态" }));
        const steps = stage.steps || [];
        if (steps.length) {
          main.append(el("span", "dps-stepper-sep"));
          const doneCount = steps.filter((s) => s.done).length;
          const tag = el("span", "dps-stage-tag");
          tag.title = "主流程：" + `已完成 ${doneCount}/${steps.length} 步`;
          tag.append(icon("route"), el("span", "", "主流程"), el("b", "", `${doneCount}/${steps.length}`));
          const list = el("ol", "dps-steps");
          steps.forEach((s, i) => {
            const stateCls = s.done ? "done" : (stage.current === s.key ? "current" : "todo");
            const li = el("li", "dps-step-item " + stateCls);
            const node = el("span", "dps-step-node");
            if (s.done) node.append(icon("check")); else node.textContent = String(i + 1);
            const b = el("button", "dps-step" + (state.tab === s.tab ? " active" : ""));
            b.type = "button";
            b.title = s.hint + (s.done ? "（已完成）" : "");
            b.append(node, el("span", "", s.label), el("span", "dps-step-count" + (s.alert ? " alert" : ""), String(s.count)));
            b.addEventListener("click", () => goTab(s.tab));
            li.append(b);
            list.append(li);
          });
          main.append(tag, list);
        }
        const util = el("div", "dps-step-util");
        util.append(
          tabBtn("sessions", "会话", { icon: "sessions", title: "项目关联的会话纪要" }),
          tabBtn("activity", "动态", { icon: "activity", title: "全项目变更时间线" })
        );
        bar.append(main, util);
        if (stage.nextStep) {
          const hasNext = Boolean(stage.current);
          const next = el("div", "dps-next" + (hasNext ? "" : " ok"));
          next.title = stage.nextStep;
          const ico = el("span", "dps-next-ico");
          ico.append(icon(hasNext ? "arrow" : "check"));
          const text = el("span", "dps-next-text");
          const picked = hasNext ? /^下一步「(.+?)」：([\s\S]*)$/.exec(stage.nextStep) : null;
          if (picked) text.append(el("b", "", "下一步「" + picked[1] + "」"), "：" + picked[2]);
          else text.textContent = stage.nextStep;
          next.append(ico, text);
          if (hasNext) next.append(btn("去处理", "dps-btn-sm primary", goNextStep, null, "arrow"));
          bar.append(next);
        }
        section.append(bar);
        const body = el("div");
        ({ overview: renderOverviewV5, docs: renderDocs, tasks: renderTasksV5, reviews: renderReviews, sessions: renderSessions, activity: renderActivity }[state.tab] || renderOverviewV5)(body);
        section.append(body);
      }

      // ---- v0.5 概览 / 任务 / 审核（项目 = 固定概览文档 + 其他文档 + 任务 + 审核） ----
      function renderOverviewV5(container) {
        const summary = B().summary || { readyTasks: [], blockedTasks: [], pendingSplits: [], openReviews: [] };
        const stats = el("div", "dps-stats");
        const overview = B().docs.find((d) => d.isOverview) || null;
        const doneTasks = B().tasks.filter((t) => t.status === "done").length;
        const statsData = [
          [B().docs.length, `文档（概览 ${overview ? 1 : 0}）`, "docs", "", "file", "docs"],
          [B().tasks.length, `任务（完成 ${doneTasks}）`, "tasks", "", "tasks", "tasks"],
          [summary.readyTasks.length, "可开工任务", "tasks", "", "play", "ready"],
          [summary.pendingSplits.length, "待审批拆分", "tasks", summary.pendingSplits.length ? "warn" : "", "help", "split"],
          [summary.openReviews.length, "未关闭审核", "reviews", summary.openReviews.length ? "warn" : "", "review", "review"],
          [B().sessions.length, "会话纪要", "sessions", "", "messages", "session"]
        ];
        statsData.forEach(([num, label, tab, tone, ico, key]) => {
          const s = el("button", "dps-stat k-" + key + (tone ? " " + tone : ""));
          s.type = "button";
          const top = el("div", "dps-stat-top");
          const box = el("span", "dps-stat-ico"); box.append(icon(ico)); top.append(box);
          const go = el("span", "dps-stat-go"); go.append(icon("arrow")); top.append(go);
          s.append(top, el("b", "", String(num)), el("span", "dps-stat-label", label));
          s.addEventListener("click", () => goTab(tab));
          stats.append(s);
        });
        container.append(stats);
        const card = el("div", "dps-card");
        const head = el("div", "dps-card-head");
        head.append(el("h3", "", "概览文档"), el("small", "", "概览保持简短：项目简介 / 项目规则 / 文档索引；细节看其他文档"));
        const acts = el("div", "dps-actions-cell");
        if (overview) acts.append(btn(overview.content ? "和 agent 沟通修改" : "和 agent 沟通撰写", "ai dps-btn-sm", () => startDocSession(overview), "sparkles"));
        acts.append(btn("去文档页", "dps-btn-sm", () => goTab("docs"), null, "arrow"));
        head.append(acts);
        card.append(head);
        if (overview && overview.content) {
          const view = el("div", "dps-doc-view");
          view.innerHTML = mdToHtml(overview.content);
          card.append(view);
        } else {
          card.append(el("div", "dps-muted", "还没有概览文档内容，点右上角用文档会话让 agent 起草。"));
        }
        container.append(card);
        if (summary.pendingSplits.length) {
          const sp = el("div", "dps-card");
          const spHead = el("div", "dps-card-head");
          spHead.append(el("h3", "", "待审批拆分"), el("small", "", "大任务拆分结果需人工审批通过后，子任务才可执行"));
          sp.append(spHead);
          summary.pendingSplits.forEach((s) => {
            const row = el("div", "dps-handoff");
            const h = el("div", "dps-handoff-head");
            h.append(el("b", "", `${s.code} ${s.title}`), badge(`${s.children} 个子任务`, "draft"));
            h.append(el("span", "dps-spacer"), btn("去审批", "dps-btn-sm primary", () => { state.tab = "tasks"; renderAll(); openSplitReview(s.id); }, null, "arrow"));
            row.append(h);
            sp.append(row);
          });
          container.append(sp);
        }
        const top = B().tasks.filter((t) => !t.parentTaskId && t.status !== "cancelled");
        const card2 = el("div", "dps-card");
        const h2 = el("div", "dps-card-head");
        h2.append(el("h3", "", "顶层任务"), el("small", "", "大部分任务直接执行；只有大任务需要先拆分设计并人工审批"));
        h2.append(btn("去任务页", "dps-btn-sm", () => goTab("tasks"), null, "arrow"));
        card2.append(h2);
        if (!top.length) card2.append(el("div", "dps-muted", "还没有任务：到任务页新建，或执行 / 拆分一个任务。"));
        top.slice(0, 8).forEach((t) => {
          const row = el("div", "dps-handoff");
          const h = el("div", "dps-handoff-head");
          h.append(el("b", "", `${t.code} ${t.title}`), badge(L.task[t.status] || t.status, t.status));
          if (t.splitStatus === "pending") h.append(badge("拆分待审批", "draft"));
          if (t.splitStatus === "rejected") h.append(badge("拆分已打回", "rejected"));
          h.append(el("span", "dps-spacer"), btn("查看", "dps-btn-sm", () => openTaskDrawerV5(t.id)));
          row.append(h);
          card2.append(row);
        });
        container.append(card2);
      }

      // ---- Tab：任务（v0.5） ----
      const taskKidsV5 = (id) => B().tasks.filter((t) => t.parentTaskId === id && t.status !== "cancelled");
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
      function startTaskReviewV5(task, type, sessionIds) {
        const sid = sessionIds || [];
        if (type === "sessions" && !sid.length) { toast("该任务还没有执行会话记录，无法按会话审核", true); return; }
        rpc("review.start", { projectId: B().project.id, taskId: task.id, type: type || "working-tree", sessionIds: sid, createdBy: "user" })
          .then((res) => {
            state.selectedReviewId = res.review.id;
            const cs = res.changeSet || {};
            toast(res.created ? `审核 ${res.review.code} 已落库，正在新建独立审核会话…` : `审核 ${res.review.code} 已存在，正在新建独立审核会话…`);
            reloadBundle().then(renderAll);
            startSession({
              kind: type === "sessions" ? "review-sessions" : "review",
              reviewCode: res.review.code, taskCode: task.code, sessionIds: sid,
              toast: `正在新建审核会话（${res.review.code}）…`
            });
          })
          .catch((e) => toast(e.message, true));
      }
      function openSplitReview(taskId) {
        const task = B().tasks.find((t) => t.id === taskId);
        if (!task) return;
        openDrawer((d) => {
          const kids = taskKidsV5(task.id);
          d.append(el("h3", "", `审批拆分 · ${task.code} ${task.title}`));
          d.append(el("div", "dps-muted", "大任务拆分结果需人工审批；批准后子任务按依赖顺序排队执行，父任务仅作总任务汇总。"));
          if (task.splitRejectNote) d.append(el("div", "dps-callout warn", "上次打回意见：" + task.splitRejectNote));
          if (task.splitNote) {
            const noteBox = el("div", "dps-handoff");
            noteBox.append(el("div", "dps-handoff-head", "拆分说明"), el("div", "dps-handoff-body", task.splitNote));
            d.append(noteBox);
          }
          if (!kids.length) d.append(el("div", "dps-empty", "没有待审批的子任务"));
          kids.forEach((c, i) => {
            const row = el("div", "dps-handoff");
            const h = el("div", "dps-handoff-head");
            h.append(el("b", "", `${i + 1}. ${c.code} ${c.title}`), badge(c.priority || "P2", c.priority === "P0" ? "p0" : c.priority === "P1" ? "p1" : "p2"));
            if (c.splitPending) h.append(badge("待审批", "draft"));
            const deps = (c.dependsOn || []).map((id) => (B().tasks.find((x) => x.id === id) || {}).code).filter(Boolean);
            if (deps.length) h.append(el("span", "dps-muted", "依赖 " + deps.join("、")));
            row.append(h);
            if (c.detail) row.append(el("div", "dps-handoff-body", c.detail));
            d.append(row);
          });
          const actions = el("div", "dps-dialog-actions");
          actions.append(btn("关闭", "", closeDrawer));
          if (task.splitStatus === "pending") {
            actions.append(btn("打回拆分", "warn", () => {
              formModal({
                title: `打回 ${task.code} 的拆分`,
                fields: [{ key: "note", label: "打回意见", type: "textarea", placeholder: "说明拆分哪里不合理、应该怎么调整" }],
                submitLabel: "确认打回", submitCls: "danger-solid",
                onSubmit: (v) => rpc("task.split.reject", { id: task.id, note: v.note })
                  .then(() => { closeDrawer(); reloadBundle().then(renderAll); toast("已打回拆分，可让 agent 按意见修订"); })
              });
            }));
            actions.append(btn("批准拆分", "accept", () => {
              rpc("task.split.approve", { id: task.id })
                .then(() => { closeDrawer(); reloadBundle().then(renderAll); toast(`已批准拆分：${kids.length} 个子任务按依赖排队执行`); })
                .catch((e) => toast(e.message, true));
            }, "check"));
          } else if (task.splitStatus === "rejected") {
            actions.append(btn("重新发起拆分设计", "ai", () => { closeDrawer(); startBreakdownSession({ taskCode: task.code }); }, "sparkles"));
          }
          d.append(actions);
        });
      }
      function openTaskDrawerV5(taskId) {
        const task = B().tasks.find((t) => t.id === taskId);
        if (!task) return;
        const kids = taskKidsV5(task.id);
        const parent = task.parentTaskId ? B().tasks.find((t) => t.id === task.parentTaskId) : null;
        const reviews = B().reviews.filter((r) => r.taskId === task.id);
        const sessions = (task.sessionIds || []).map((id) => B().sessions.find((s) => s.sessionId === id)).filter(Boolean);
        openDrawer((d) => {
          const h = el("h3", "", `${task.code} · ${task.title}`);
          d.append(h);
          const meta = el("div", "dps-meta-line");
          meta.append(badge(L.task[task.status] || task.status, task.status));
          if (parent) meta.append(el("span", "dps-muted", "父任务 " + parent.code));
          if (task.splitStatus === "pending") meta.append(badge("拆分待审批", "draft"));
          if (task.splitStatus === "rejected") meta.append(badge("拆分已打回", "rejected"));
          if (task.splitPending) meta.append(badge("拆分未审批不可执行", "draft"));
          if ((task.blockedBy || []).length) meta.append(badge("被阻塞：" + task.blockedBy.join("、"), "blocked"));
          d.append(meta);
          if (task.detail) {
            const detailBox = el("div", "dps-handoff");
            detailBox.append(el("div", "dps-handoff-body", task.detail));
            d.append(detailBox);
          }
          if (parent && parent.splitRejectNote && task.splitPending) d.append(el("div", "dps-callout warn", `父任务 ${parent.code} 的拆分被打回：${parent.splitRejectNote}`));
          if (task.splitNote) {
            const note = el("div", "dps-handoff");
            note.append(el("div", "dps-handoff-head", "拆分说明"), el("div", "dps-handoff-body", task.splitNote));
            d.append(note);
          }
          if ((task.handoffs || []).length) {
            d.append(el("div", "dps-sub", "交接记录"));
            task.handoffs.slice().reverse().forEach((hnd) => {
              const box = el("div", "dps-handoff");
              box.append(el("div", "dps-handoff-head", fmtTime(hnd.at) + " · " + (hnd.device || "")), el("div", "dps-handoff-body", hnd.content));
              d.append(box);
            });
          }
          if (sessions.length) {
            d.append(el("div", "dps-sub", "执行会话"));
            sessions.forEach((s) => d.append(btn(`${s.title} · ${s.sessionId.slice(0, 16)}…`, "dps-btn-sm", () => { closeDrawer(); openHostSession(s.sessionId, {}, () => toast("无法自动打开，请在左侧工作区列表点击该会话", true)); }, "messages")));
          }
          if (reviews.length) {
            d.append(el("div", "dps-sub", "审核记录"));
            reviews.forEach((rv) => {
              const row = btn(`${rv.code} · ${L.reviewType[rv.type] || rv.type} · ${rv.stale ? "已过期" : (L.review[rv.status] || rv.status)}`, "dps-btn-sm", () => { closeDrawer(); state.selectedReviewId = rv.id; goTab("reviews"); });
              row.style.marginBottom = "4px";
              d.append(row);
            });
          }
          if (kids.length) {
            d.append(el("div", "dps-sub", `子任务（${kids.length}）`));
            kids.forEach((c) => {
              const dep = (c.dependsOn || []).map((id) => (B().tasks.find((x) => x.id === id) || {}).code).filter(Boolean);
              const row = btn(`${c.code} ${c.title}${dep.length ? "（依赖 " + dep.join("、") + "）" : ""}`, "dps-btn-sm", () => { closeDrawer(); openTaskDrawerV5(c.id); });
              row.style.justifyContent = "flex-start"; row.style.marginBottom = "4px";
              row.append(badge(L.task[c.status] || c.status, c.status));
              if (c.splitPending) row.append(badge("待审批", "draft"));
              d.append(row);
            });
          }
          const actions = el("div", "dps-dialog-actions");
          if (parent && parent.splitStatus === "pending") actions.append(btn("审批父任务拆分", "primary", () => { closeDrawer(); openSplitReview(parent.id); }));
          if (task.splitStatus === "pending") actions.append(btn("审批拆分", "primary", () => { closeDrawer(); openSplitReview(task.id); }, "check"));
          if (!kids.length && !task.splitPending) {
            if (task.status === "todo" && !(task.blockedBy || []).length) {
              actions.append(btn("认领", "", () => { closeDrawer(); mutateTaskV5(task, { claim: true }, `${task.code} 已认领 → 进行中`); }, "check"));
              actions.append(btn("执行会话", "ai", () => { closeDrawer(); startSession({ kind: "execute", taskCode: task.code, toast: `正在新建执行会话（${task.code}）…` }); }, "sparkles"));
            }
            if (task.status === "doing") {
              actions.append(btn("执行会话", "ai", () => { closeDrawer(); startSession({ kind: "execute", taskCode: task.code, toast: `正在新建执行会话（${task.code}）…` }); }, "sparkles"));
              actions.append(btn("标记待审核", "", () => { closeDrawer(); mutateTaskV5(task, { status: "review" }, `${task.code} → 待审核`); }));
            }
            if (task.status === "review" || task.status === "done" || (task.status === "doing" && (task.handoffs || []).length)) {
              actions.append(btn("审核（新会话）", "primary", () => { closeDrawer(); startTaskReviewV5(task, "working-tree"); }, "review"));
              if ((task.sessionIds || []).length) actions.append(btn("按执行记录审核（新会话）", "ai", () => { closeDrawer(); startTaskReviewV5(task, "sessions", task.sessionIds); }, "sessions"));
            }
            if (["todo", "doing", "review"].includes(task.status)) actions.append(btn("完成", "accept", () => { closeDrawer(); mutateTaskV5(task, { status: "done" }, `${task.code} 已完成`); }, "check"));
            if (task.status === "done" || task.status === "cancelled") actions.append(btn("重开", "", () => { closeDrawer(); mutateTaskV5(task, { status: "todo" }, `${task.code} 已重开`); }));
            if (task.status !== "done" && task.status !== "cancelled") actions.append(btn("拆分设计（大任务）", "ai", () => { closeDrawer(); startBreakdownSession({ taskCode: task.code }); }, "sparkles"));
          }
          if (task.splitStatus === "rejected") {
            actions.append(btn("重新发起拆分设计", "ai", () => { closeDrawer(); startBreakdownSession({ taskCode: task.code }); }, "sparkles"));
          }
          actions.append(btn("关闭", "", closeDrawer));
          d.append(actions);
        }, true);
      }
      function renderTasksV5(container) {
        const summary = B().summary || { readyTasks: [], blockedTasks: [], pendingSplits: [] };
        const card = el("div", "dps-card");
        const head = el("div", "dps-card-head");
        head.append(el("h3", "", "任务"), el("small", "", "和 agent 沟通创建任务（只写标题 + 说明）；执行 / 拆分设计 / 审核按需发起；完成后点「完成」确认"));
        const acts = el("div", "dps-actions-cell");
        const talkBtn = btn("和 agent 沟通", "ai dps-btn-sm", () => startSession({ kind: "task", toast: "正在新建任务沟通会话…" }), "sparkles");
        talkBtn.title = "和 agent 沟通要做的事，由 agent 用 pm_create_task 创建任务（只写标题 + 说明）";
        acts.append(talkBtn);
        head.append(acts);
        card.append(head);
        const banner = el("div", "dps-meta-line");
        banner.append(badge(`可开工 ${summary.readyTasks.length}`, "st-done"), badge(`被阻塞 ${summary.blockedTasks.length}`, summary.blockedTasks.length ? "warn" : ""), badge(`待审批拆分 ${summary.pendingSplits.length}`, summary.pendingSplits.length ? "draft" : ""));
        card.append(banner);
        if (summary.pendingSplits.length) {
          summary.pendingSplits.forEach((s) => {
            const row = flowRow(`${s.code}「${s.title}」的拆分成待审批（${s.children} 个子任务）`, btn("审批拆分", "primary dps-btn-sm", () => openSplitReview(s.id), "check"));
            card.append(row);
          });
        }
        const tasks = B().tasks || [];
        if (!tasks.length) {
          const empty = el("div", "dps-empty");
          empty.append(el("strong", "", "还没有任务"), el("div", "", "点右上角「和 agent 沟通」，聊清楚要做的事后由 agent 创建任务。"));
          card.append(empty);
          container.append(card);
          return;
        }
        const table = el("table", "dps-table");
        const thead = el("thead");
        const hr = el("tr");
        ["编号", "标题", "状态", "依赖 / 拆分", "操作"].forEach((x) => hr.append(el("th", "", x)));
        thead.append(hr);
        table.append(thead);
        const tbody = el("tbody");
        const ids = new Set(tasks.map((t) => t.id));
        const roots = tasks.filter((t) => !t.parentTaskId || !ids.has(t.parentTaskId)).sort((a, b) => a.id - b.id);
        const renderRow = (task, depth) => {
          const kids = taskKidsV5(task.id);
          const parent = task.parentTaskId ? tasks.find((t) => t.id === task.parentTaskId) : null;
          const splitPendingBlocked = task.splitPending && parent && parent.splitStatus !== "approved";
          const tr = el("tr");
          tr.append(el("td", "dps-nowrap", task.code));
          const titleTd = el("td");
          const tc = el("div", "dps-title-cell");
          if (depth) tc.append(el("span", "dps-tree-caret", "└"));
          const tb = el("button", "dps-btn dps-btn-sm", () => openTaskDrawerV5(task.id));
          tb.style.padding = "1px 6px"; tb.style.minHeight = "22px"; tb.textContent = task.title;
          tc.append(tb);
          titleTd.append(tc);
          tr.append(titleTd);
          const stTd = el("td"); stTd.append(badge(L.task[task.status] || task.status, task.status)); tr.append(stTd);
          const dTd = el("td");
          if ((task.blockedBy || []).length) dTd.append(badge("阻塞：" + task.blockedBy.join("、"), "blocked"), " ");
          if (task.splitStatus === "pending") dTd.append(badge("拆分待审批", "draft"), " ");
          if (task.splitStatus === "rejected") dTd.append(badge("拆分已打回", "rejected"), " ");
          if (splitPendingBlocked) dTd.append(badge("等待审批", "draft"), " ");
          if (kids.length && depth === 0) dTd.append(el("span", "dps-muted", `${kids.length} 个子任务`));
          if (!dTd.childNodes.length) dTd.append(el("span", "dps-muted", "-"));
          tr.append(dTd);
          const aTd = el("td");
          const ac = el("div", "dps-actions-cell");
          if (kids.length) {
            if (task.splitStatus === "pending") ac.append(btn("审批拆分", "primary dps-btn-sm", () => openSplitReview(task.id), "check"));
            else if (task.splitStatus === "rejected") ac.append(btn("重新拆分", "ai dps-btn-sm", () => startBreakdownSession({ taskCode: task.code }), "sparkles"));
            else ac.append(btn("查看子任务", "dps-btn-sm", () => openTaskDrawerV5(task.id)));
          } else if (splitPendingBlocked) {
            ac.append(btn("审批父任务拆分", "dps-btn-sm", () => openSplitReview(parent.id)));
          } else if (task.status === "todo") {
            ac.append(btn("执行", "ai dps-btn-sm", () => startSession({ kind: "execute", taskCode: task.code, toast: `正在新建执行会话（${task.code}）…` }), "sparkles"));
            ac.append(btn("拆分设计", "dps-btn-sm", () => startBreakdownSession({ taskCode: task.code }), "sparkles"));
            ac.append(btn("完成", "accept dps-btn-sm", () => mutateTaskV5(task, { status: "done" }, `${task.code} 已完成`), "check"));
          } else if (task.status === "doing") {
            ac.append(btn("执行会话", "ai dps-btn-sm", () => startSession({ kind: "execute", taskCode: task.code, toast: `正在新建执行会话（${task.code}）…` }), "sparkles"));
            ac.append(btn("拆分设计", "dps-btn-sm", () => startBreakdownSession({ taskCode: task.code }), "sparkles"));
            ac.append(btn("完成", "accept dps-btn-sm", () => mutateTaskV5(task, { status: "done" }, `${task.code} 已完成`), "check"));
          } else if (task.status === "review") {
            ac.append(btn("审核", "primary dps-btn-sm", () => startTaskReviewV5(task, "working-tree"), "review"));
            if ((task.sessionIds || []).length) ac.append(btn("按记录审核", "ai dps-btn-sm", () => startTaskReviewV5(task, "sessions", task.sessionIds), "sessions"));
            ac.append(btn("完成", "accept dps-btn-sm", () => mutateTaskV5(task, { status: "done" }, `${task.code} 已完成`), "check"));
          } else if (task.status === "done") {
            ac.append(btn("审核", "dps-btn-sm", () => startTaskReviewV5(task, "working-tree"), "review"));
            ac.append(btn("重开", "dps-btn-sm", () => mutateTaskV5(task, { status: "todo" }, `${task.code} 已重开`)));
          } else {
            ac.append(btn("重开", "dps-btn-sm", () => mutateTaskV5(task, { status: "todo" }, `${task.code} 已重开`)));
          }
          aTd.append(ac);
          tr.append(aTd);
          tbody.append(tr);
          kids.forEach((c) => renderRow(c, depth + 1));
        };
        roots.forEach((t) => renderRow(t, 0));
        table.append(tbody);
        card.append(tableWrap(table));
        container.append(card);
      }

      // ---- Tab：概览 ----
      function renderOverview(container) {
        const p = B().project;
        const stats = el("div", "dps-stats");
        const tasksDone = B().tasks.filter((t) => t.status === "done").length;
        const reqsConfirmed = B().requirements.filter((r) => ["confirmed", "in_progress", "done"].includes(r.status)).length;
        const summary = B().summary || { readyTasks: [], blockedTasks: [], pendingConfirmations: [], openReviews: [], docSyncPending: [] };
        const statsData = [
          [B().requirements.length, `需求（定稿 ${reqsConfirmed}）`, "proposal", "", "target", "req"],
          [B().tasks.length, `任务（完成 ${tasksDone}）`, "tasks", "", "tasks", "tasks"],
          [summary.readyTasks.length, "可开工任务", "tasks", "", "play", "ready"],
          [summary.blockedTasks.length, "被阻塞任务", "tasks", summary.blockedTasks.length ? "warn" : "", "lock", "blocked"],
          [summary.pendingConfirmations.length, "待确认需求", "proposal", summary.pendingConfirmations.length ? "warn" : "", "help", "confirm"],
          [summary.openReviews.length, "未关闭审核", "reviews", summary.openReviews.length ? "warn" : "", "review", "review"],
          [summary.docSyncPending.length, "文档待同步", "proposal", summary.docSyncPending.length ? "warn" : "", "sync", "sync"],
          [B().sessions ? B().sessions.length : 0, "会话纪要", "sessions", "", "messages", "session"]
        ];
        // 每项：数值 + 标签 + 跳转页签 + warn 类 + 图标 + 主题色类（k-*）
        statsData.forEach(([num, label, tab, cls, ico, kind]) => {
          const s = el("button", "dps-stat k-" + kind + (cls ? " " + cls : ""));
          s.type = "button";
          s.title = "点击前往";
          const top = el("span", "dps-stat-top");
          const tile = el("span", "dps-stat-ico");
          tile.append(icon(ico));
          const go = icon("arrow", "dps-stat-go");
          top.append(tile, el("b", "", String(num)), go);
          s.append(top, el("span", "dps-stat-label", label));
          s.addEventListener("click", () => goTab(tab));
          stats.append(s);
        });
        const statCard = el("div", "dps-card");
        const statHead = el("div", "dps-card-head");
        statHead.append(el("h3", "", "项目概况"), el("small", "", "点击上方任意指标卡可直达对应页面"));
        statCard.append(statHead, stats);
        const statusLine = el("div", "dps-meta-line");
        statusLine.style.marginTop = "10px";
        const cur = B().stage && B().stage.currentPhase;
        statusLine.append(el("span", "", "当前里程碑："),
          cur ? badge(cur.name, cur.status === "in_progress" ? "in_progress" : "planned") : el("span", "dps-muted", "无进行中的里程碑"));
        statusLine.append(el("span", "", "项目状态："), badge(L.project[p.status] || p.status, p.status));
        statCard.append(statusLine);
        // 模式建议（design / fix）：信号可解释；默认模式与审核策略在项目设置里改
        const ms = B().modeSuggestion;
        if (ms) {
          const modeLine = el("div", "dps-meta-line");
          modeLine.style.marginBottom = "0";
          modeLine.append(el("span", "", "模式建议："), badge(L.mode[ms.mode], "mode-" + ms.mode), el("span", "dps-muted", "（" + ms.signals.join("；") + "）"));
          modeLine.append(el("span", "", "· 审核策略："), el("span", "dps-muted", L.policy[p.reviewPolicy ? p.reviewPolicy.onSubmit : "suggest"] + (p.reviewPolicy && p.reviewPolicy.autoReopen ? " · 不通过自动回进行中" : " · 不通过仅提示")));
          modeLine.append(el("span", "dps-spacer"));
          modeLine.append(btn("项目设置", "dps-btn-sm", () => projectForm(p), "edit"));
          statCard.append(modeLine);
        }
        container.append(statCard);

        const phaseCard = el("div", "dps-card");
        const phaseHead = el("div", "dps-card-head");
        phaseHead.append(el("h3", "", "阶段进度"), el("small", "", "可选：按里程碑分组追踪顶层任务完成度"));
        phaseHead.append(btn("管理阶段", "dps-btn-sm", () => goTab("phases"), null, "arrow"));
        phaseCard.append(phaseHead);
        const phaseList = el("div", "dps-phases");
        if (!B().phases.length) {
          const empty = el("div", "dps-empty");
          empty.style.paddingTop = "48px";
          empty.append(el("strong", "", "尚未划分阶段"), el("div", "", "按需在「阶段」页创建 M1 / M2 里程碑，不建阶段也可直接推进任务与审核。"));
          phaseList.append(empty);
        }
        B().phases.slice().sort((a, b) => a.sort - b.sort).forEach((phase) => {
          const prog = phaseProgress(phase.id);
          const row = el("div", "dps-phase is-" + phase.status + (phase.readyToComplete ? " ready" : ""));
          row.style.cursor = "pointer";
          row.title = "点击前往「阶段」页";
          row.addEventListener("click", () => goTab("phases"));
          const head = el("div", "dps-phase-head");
          head.append(el("b", "", phase.name), badge(L.phase[phase.status] || phase.status, phase.status));
          if (phase.readyToComplete) head.append(badge("可标记完成", "ready"));
          head.append(el("span", "dps-spacer"));
          head.append(el("span", "dps-handoff-head", `${prog.done}/${prog.total} 任务`));
          row.append(head);
          if (phase.goal) row.append(el("div", "dps-phase-goal", phase.goal));
          row.append(progressBar(prog.total ? Math.round((prog.done / prog.total) * 100) : 0));
          phaseList.append(row);
        });
        phaseCard.append(phaseList);
        container.append(phaseCard);

        const actCard = el("div", "dps-card");
        const actHead = el("div", "dps-card-head");
        actHead.append(el("h3", "", "最近动态"));
        actHead.append(btn("全部动态", "dps-btn-sm", () => goTab("activity"), null, "arrow"));
        actCard.append(actHead);
        const actWrap = el("div", "dps-activity");
        B().activity.slice(0, 10).forEach((a) => {
          const row = el("div", "dps-act");
          row.append(el("time", "", fmtTime(a.at)), el("span", "", a.summary));
          actWrap.append(row);
        });
        if (!B().activity.length) actWrap.append(el("div", "dps-empty", "暂无动态"));
        actCard.append(actWrap);
        container.append(actCard);
      }

      // ---- Tab：文档 ----
      function renderDocs(container) {
        const cols = el("div", "dps-cols-docs");
        const left = el("div", "dps-tree-box");
        const leftHead = el("div", "dps-card-head");
        leftHead.style.margin = "0 0 4px";
        leftHead.append(el("h3", "", "文档树"));
        left.append(leftHead);
        const tree = docTree();
        if (!tree.length) left.append(el("div", "dps-tree-hint dps-empty", "暂无文档：和 agent 沟通，由它创建并维护文档"));
        tree.forEach(({ d, depth }) => {
          const item = el("button", "dps-tree-item" + (d.id === state.docSelectedId ? " active" : ""));
          item.type = "button";
          item.style.paddingLeft = 8 + depth * 14 + "px";
          if (depth) item.append(el("span", "dps-tree-caret", "└"));
          item.append(icon(d.isOverview ? "overview" : "file"));
          item.append(el("span", "dps-tree-name", `${d.title} (${d.code})`));
          item.addEventListener("click", () => { state.docSelectedId = d.id; state.docMode = "read"; renderAll(); });
          left.append(item);
        });
        cols.append(left);

        const right = el("div", "dps-card dps-doc-card");
        const doc = B().docs.find((x) => x.id === state.docSelectedId);
        if (!doc) {
          right.append(el("div", "dps-empty", "在左侧文档树选择一篇查看"));
          cols.append(right);
          container.append(cols);
          return;
        }
        if (state.docMode === "edit") { renderDocEdit(right, doc); }
        else if (state.docMode === "history") { renderDocHistory(right, doc); }
        else { renderDocRead(right, doc); }
        cols.append(right);
        container.append(cols);
        bindXref(container);
      }

      // 大纲 chip 点击：滚到章节并高亮一下（系统开启「减弱动态效果」时直接跳转）
      function jumpToSection(h2) {
        const smooth = !window.matchMedia || !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        h2.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
        h2.classList.remove("flash");
        void h2.offsetWidth; // 强制回流，重复点击同一章也能重新触发高亮
        h2.classList.add("flash");
      }
      function renderDocRead(right, doc) {
        // 头部：图标 + 编号 / 状态 / 版本 + 标题 + 大纲
        const hero = el("div", "dps-doc-hero");
        const tile = el("div", "dps-doc-icon" + (doc.isOverview ? " dps-ov" : ""));
        tile.append(icon(doc.isOverview ? "overview" : "file"));
        const copy = el("div", "dps-doc-copy");
        const eyebrow = el("div", "dps-doc-eyebrow");
        eyebrow.append(el("span", "dps-code-chip", doc.code), badge(L.doc[doc.status], doc.status));
        eyebrow.append(el("span", "", "更新 " + fmtTime(doc.updatedAt) + " · v" + doc.version));
        copy.append(eyebrow, el("h2", "dps-doc-title", doc.title));
        hero.append(tile, copy);
        right.append(hero);
        const view = el("div", "dps-doc-view dps-doc-paper");
        view.innerHTML = doc.content ? mdToHtml(doc.content, { hints: true }) : "";
        // 正文首个一级标题与文档标题相同 → 不重复显示（标题已在头部）
        const firstH1 = view.firstElementChild;
        if (firstH1 && firstH1.tagName === "H1" && firstH1.textContent.trim() === String(doc.title).trim()) firstH1.remove();
        // 大纲：二级标题列成 chips（最多 8 个）
        const heads = [...view.querySelectorAll("h2")];
        if (heads.length) {
          const outline = el("nav", "dps-doc-outline");
          outline.setAttribute("aria-label", "本文大纲");
          const label = el("span", "dps-doc-outline-label");
          label.append(icon("list"), "大纲");
          outline.append(label);
          heads.slice(0, 8).forEach((h2, i) => {
            const chip = el("button", "dps-doc-ol");
            chip.type = "button";
            chip.title = "跳到「" + h2.textContent + "」";
            chip.append(el("i", "", String(i + 1).padStart(2, "0")), h2.textContent);
            chip.addEventListener("click", () => jumpToSection(h2));
            outline.append(chip);
          });
          if (heads.length > 8) outline.append(el("span", "dps-muted", "+" + (heads.length - 8)));
          copy.append(outline);
        }
        right.append(view);
        if (!doc.content) {
          const empty = el("div", "dps-empty");
          empty.append(el("strong", "", "还是一篇空文档"), el("div", "", "正文由 agent 在沟通后总结写入：和 agent 聊聊文档内容，由它起草并保存。"));
          const cta = el("div", "dps-empty-cta");
          cta.append(btn("和 agent 沟通撰写", "ai", () => startDocSession(doc), "sparkles"));
          cta.append(btn("编辑信息", "", () => { state.docMode = "edit"; renderAll(); }, "edit"));
          empty.append(cta);
          view.append(empty);
        }
        const actions = el("div", "dps-dialog-actions dps-doc-foot");
        actions.append(el("span", "dps-spacer"));
        if (doc.content) {
          const aiBtn = btn("和 agent 沟通修改", "ai", () => startDocSession(doc), "sparkles");
          aiBtn.title = `在绑定工作区新建文档会话：和 agent 沟通后由它总结修改 ${doc.code} 正文（自动留版）`;
          actions.append(aiBtn);
        }
        actions.append(
          btn("编辑信息", "", () => { state.docMode = "edit"; renderAll(); }, "edit"),
          btn("历史版本", "", () => { state.docMode = "history"; renderAll(); }, "history")
        );
        if (!doc.isOverview) {
          actions.append(btn("删除", "danger", () => {
            confirmModal("删除文档", `确认删除文档 ${doc.code}「${doc.title}」及其子文档？`, () => {
              rpc("doc.delete", { id: doc.id }).then(() => { state.docSelectedId = null; closeDrawer(); reloadBundle().then(renderAll); toast("文档已删除"); });
            }, true, "删除");
          }, "trash"));
        }
        right.append(actions);
      }

      // 编辑态只改文档基本信息；正文由 agent 在会话中总结写入（不提供手写 textarea）
      function renderDocEdit(right, doc) {
        const meta = el("div", "dps-meta-line");
        meta.append(el("span", "dps-pcard-code", doc.code), el("span", "", "编辑信息 · 正文由 agent 沟通后总结写入"));
        const box = el("div", "dps-doc-pad");
        box.append(meta);
        const form = el("div", "dps-form");
        const title = inputEl("text", "", doc.title);
        const status = selectEl(Object.entries(L.doc).map(([value, label]) => ({ value, label })), doc.status);
        const row = el("div", "dps-form-row");
        row.append(fieldEl("标题", title), fieldEl("状态", status));
        form.append(row);
        // 正文：只读预览 + 文档会话入口（与 agent 沟通后由它总结并 pm_update_doc 写入）
        const bodyField = el("div", "dps-field");
        bodyField.append(el("label", "", "正文（Markdown · 由 agent 总结写入）"));
        const note = el("div", "dps-doc-ai-note");
        note.append(icon("sparkles"), el("span", "", "正文不支持直接手写：和 agent 沟通后由它总结写入并自动留版"));
        note.append(el("span", "dps-spacer"));
        note.append(btn(doc.content ? "和 agent 沟通修改" : "和 agent 沟通撰写", "ai dps-btn-sm", () => startDocSession(doc), "sparkles"));
        const preview = el("div", "dps-doc-view dps-doc-paper dps-doc-ro");
        if (doc.content) {
          preview.innerHTML = mdToHtml(doc.content, { hints: true });
          const firstH1 = preview.firstElementChild;
          if (firstH1 && firstH1.tagName === "H1" && firstH1.textContent.trim() === String(doc.title).trim()) firstH1.remove();
        } else {
          preview.append(el("div", "dps-muted dps-doc-ro-empty", "暂无正文：和 agent 沟通后由它总结写入。"));
        }
        bodyField.append(note, preview);
        form.append(bodyField);
        box.append(form);
        const actions = el("div", "dps-dialog-actions");
        actions.append(
          btn("取消", "", () => { state.docMode = "read"; renderAll(); }),
          btn("保存信息", "primary", () => {
            rpc("doc.update", { id: doc.id, patch: { title: title.value, status: status.value } })
              .then(() => { toast("已保存"); state.docMode = "read"; reloadBundle().then(renderAll); })
              .catch((e) => toast(e.message, true));
          })
        );
        box.append(actions);
        right.append(box);
      }

      function renderDocHistory(right, doc) {
        rpc("doc.revisions", { id: doc.id }).then((data) => {
          right.textContent = "";
          const box = el("div", "dps-doc-pad");
          const meta = el("div", "dps-meta-line");
          meta.append(el("span", "dps-pcard-code", doc.code), el("span", "", `「${doc.title}」版本历史（共 ${data.revisions.length} 次留档）`));
          box.append(meta);
          if (!data.revisions.length) box.append(el("div", "dps-empty", "还没有历史版本（每次保存标题/正文自动留档）"));
          data.revisions.forEach((rev) => {
            const row = el("div", "dps-handoff");
            const head = el("div", "dps-handoff-head");
            head.append(el("b", "", "r" + rev.revision), el("span", "", rev.title), el("span", "", fmtTime(rev.at)));
            row.append(head);
            const preview = el("div", "dps-handoff-body");
            preview.textContent = rev.content.slice(0, 120) + (rev.content.length > 120 ? "…" : "");
            row.append(preview);
            const foot = el("div", "dps-dialog-actions");
            foot.append(
              btn("查看", "dps-btn-sm", () => {
                const view = el("div", "dps-doc-view");
                view.innerHTML = mdToHtml(rev.content);
                row.append(view);
              }),
              btn("回滚到此版", "dps-btn-sm", () => {
                confirmModal("回滚", `确认把文档回滚到 r${rev.revision}？当前内容会先自动留档。`, () => {
                  rpc("doc.rollback", { id: doc.id, revision: rev.revision })
                    .then(() => { closeDrawer(); state.docMode = "read"; reloadBundle().then(renderAll); toast("已回滚"); });
                });
              })
            );
            row.append(foot);
            box.append(row);
          });
          box.append(btn("返回阅读", "", () => { state.docMode = "read"; renderAll(); }, "arrow"));
          right.append(box);
        }).catch((e) => toast(e.message, true));
      }

      function bindXref(scope) {
        scope.querySelectorAll(".dps-xref").forEach((node) => {
          node.addEventListener("click", () => {
            const code = node.getAttribute("data-code") || "";
            if (code.startsWith("TASK-")) {
              const task = B().tasks.find((t) => t.code === code);
              if (task) { openTaskDrawerV5(task.id); return; }
            }
            if (code.startsWith("REQ-")) {
              toast("需求 / 拆分方案已移除：请改为在文档中维护规则与说明，在任务页管理任务");
              return;
            }
            if (code.startsWith("DOC-")) {
              const doc = B().docs.find((x) => x.code === code);
              if (doc) { state.tab = "docs"; state.docSelectedId = doc.id; state.docMode = "read"; renderAll(); return; }
            }
            toast(`未找到 ${code}`);
          });
        });
      }

      // ---- Tab：需求 ----
      function checklistUnlinkedCount() {
        return B().stage && B().stage.checklist ? B().stage.checklist.filter((c) => !c.refs.length).length : 0;
      }
      // ①→② 从总览「功能清单」批量生成需求，并把 [[REQ-00x]] 回写到对应条目（自动互链）
      function checklistToRequirements() {
        rpc("overview.checklist", { projectId: B().project.id }).then((data) => {
          openDrawer((d) => {
            d.classList.add("wide");
            d.append(el("h3", "", "从总览「功能清单」生成需求"));
            if (!data.doc) { d.append(el("p", "", "项目还没有总览文档。"), btn("关闭", "", closeDrawer)); return; }
            if (!data.checklist.length) {
              d.append(el("p", "", "总览文档的「## 功能清单」下还没有条目。和 agent 沟通后由它把功能清单总结进总览文档，再来一键生成需求。"));
              d.append(btn("和 agent 沟通补充功能清单", "ai", () => {
                closeDrawer();
                state.docSelectedId = data.doc.id;
                state.docMode = "read";
                goTab("docs");
                startDocSession(data.doc);
              }, "sparkles"));
              return;
            }
            d.append(el("div", "dps-meta-line", "勾选要转成需求的条目（已关联的只展示不可选）；生成后把 [[REQ-00x]] 回写到总览对应条目。"));
            const list = el("div", "dps-check-list");
            const boxes = [];
            data.checklist.forEach((c) => {
              const row = el("label", "dps-check dps-check-row");
              const cb = el("input");
              cb.type = "checkbox";
              if (c.requirement) { cb.disabled = true; row.classList.add("dps-muted"); }
              else cb.checked = true;
              row.append(cb, el("span", "dps-check-text", c.text));
              if (c.requirement) row.append(badge(c.requirement.code, c.requirement.status));
              else if (c.refs.length) row.append(badge(c.refs.join(" "), ""));
              boxes.push({ cb, c });
              list.append(row);
            });
            d.append(list);
            const row2 = el("div", "dps-form-row");
            const prio = selectEl(Object.entries(L.prio).map(([value, label]) => ({ value, label })), "P2");
            const source = inputEl("text", "可选", "总览文档·功能清单");
            row2.append(fieldEl("优先级", prio), fieldEl("来源", source));
            d.append(row2);
            const actions = el("div", "dps-dialog-actions");
            actions.append(btn("取消", "", closeDrawer));
            const submit = btn("生成需求并回写", "primary", () => {
              const titles = boxes.filter((x) => !x.cb.disabled && x.cb.checked).map((x) => x.c.text);
              if (!titles.length) { toast("请至少勾选一个条目", true); return; }
              submit.disabled = true;
              rpc("requirement.create", { projectId: B().project.id, titles, priority: prio.value, source: source.value, fromOverview: true })
                .then((res) => {
                  closeDrawer();
                  toast(`已生成 ${res.requirements.length} 个需求` + (res.docUpdated ? "，并把编号回写到总览功能清单" : ""));
                  reloadBundle().then(renderAll);
                })
                .catch((e) => toast(e.message, true))
                .finally(() => { submit.disabled = false; });
            });
            actions.append(submit);
            d.append(actions);
          });
        }).catch((e) => toast(e.message, true));
      }
      // 引导行（左说明 + 可选需求 chips，右唯一引导按钮；方案页与任务自动拆分卡共用）
      function flowRow(text, action, chips) {
        const row = el("div", "dps-flow");
        const main = el("div", "dps-flow-main");
        main.append(el("span", "dps-flow-text", text));
        if (chips) main.append(chips);
        row.append(main, action);
        return row;
      }
      // ---- Tab：② 拆分方案（草稿确认门 → 定稿需求 → 拆功能模块任务） ----
      const docSyncPending = (r) => Array.isArray(r.changeLog) && r.changeLog.some((c) => !c.syncedAt);
      function renderProposal(container) {
        const all = B().requirements;
        const drafts = all.filter((r) => ["draft", "rejected"].includes(r.status));
        const confirmed = all.filter((r) => ["confirmed", "in_progress", "done"].includes(r.status));
        const unsplitted = confirmed.filter((r) => !reqTaskCount(r.id));
        const unlinked = checklistUnlinkedCount();
        // ① 待确认的拆分方案
        const c1 = el("div", "dps-card");
        const h1 = el("div", "dps-card-head");
        h1.append(el("h3", "", "拆分方案 · 待确认"), el("small", "", "确认定稿后即可拆成任务；打回需写意见，agent 会按意见修订"));
        const a1 = el("div", "dps-actions-cell");
        if (unlinked) a1.append(btn(`从功能清单导入 (${unlinked})`, "dps-btn-sm", checklistToRequirements));
        if (drafts.some((r) => r.status === "draft")) {
          const n = drafts.filter((r) => r.status === "draft").length;
          a1.append(btn(`批量确认草稿 (${n})`, "dps-btn-sm accept", () => confirmModal("批量确认", `确认全部 ${n} 条草稿需求？确认后即可拆成任务。`, () => Promise.all(drafts.filter((r) => r.status === "draft").map((r) => rpc("requirement.confirm", { id: r.id })))
            .then(() => { toast("已批量确认"); reloadBundle().then(renderAll); })
            .catch((e) => toast(e.message, true)), false, "全部确认"), "check"));
        }
        a1.append(btn("新建需求", "dps-btn-sm", () => requirementForm(null), "plus"));
        h1.append(a1);
        c1.append(h1);
        const questions = (B().proposals || []).filter((p) => (p.questions || []).length);
        if (questions.length) {
          const q = el("div", "dps-banner");
          q.append(el("span", "", "待确认问题（点击标记已答复）："));
          questions.forEach((p) => p.questions.forEach((text, i) => {
            const item = el("span", "dps-badge", `${p.code} · ${text}`);
            item.title = "点击标记已答复";
            item.style.cursor = "pointer";
            item.addEventListener("click", () => rpc("proposal.answer", { id: p.id, index: i }).then(() => reloadBundle().then(renderAll)).catch((e) => toast(e.message, true)));
            q.append(item);
          }));
          c1.append(q);
        }
        if (!drafts.length) {
          const e = el("div", "dps-empty");
          e.append(el("strong", "", "没有待确认的方案"), el("div", "", "可发起规划会话让 agent 生成草稿方案，或在下方维护已定稿需求。"));
          const cta = el("div", "dps-empty-cta");
          const planBtn = btn("发起规划会话", "ai dps-btn-sm", startPlanSession, "sparkles");
          planBtn.title = "在绑定工作区新建规划会话，生成或修订拆分方案";
          cta.append(planBtn);
          e.append(cta);
          c1.append(e);
        } else {
          c1.append(tableWrap(requirementTable(drafts, true)));
        }
        container.append(c1);
        // ② 已定稿需求
        const c2 = el("div", "dps-card");
        const h2 = el("div", "dps-card-head");
        h2.append(el("h3", "", "已定稿需求"), el("small", "", "变更会自动记录并同步文档（留版）；只有已定稿需求可以拆任务"));
        c2.append(h2);
        if (unsplitted.length) {
          const goBreak = btn(unsplitted.length > 1 ? `批量拆成任务 (${unsplitted.length})` : "拆成任务", "ai dps-btn-sm", () => startBreakdownSession({ requirementCodes: unsplitted.map((r) => r.code) }), "sparkles");
          goBreak.title = "发起拆分会话，让 agent 为未拆的已定稿需求建立功能模块任务";
          c2.append(flowRow(`还有 ${unsplitted.length} 条已定稿需求未拆成任务，一键交给 agent 拆解为功能模块任务`, goBreak));
          c2.lastChild.style.marginBottom = "10px";
        }
        if (!confirmed.length) c2.append(el("div", "dps-empty", "还没有已定稿需求，先在上方确认草稿方案"));
        else c2.append(tableWrap(requirementTable(confirmed, false)));
        container.append(c2);
      }
      function tableWrap(tbl) {
        const w = el("div", "dps-table-wrap");
        w.append(tbl);
        return w;
      }
      function requirementTable(list, isDraft) {
        const table = el("table", "dps-table");
        const thead = el("thead");
        const hr = el("tr");
        ["编号", "标题", "模块", "优先级", "验收标准", "状态", "文档", "更新", "操作"].forEach((x) => hr.append(el("th", "", x)));
        thead.append(hr);
        table.append(thead);
        const tbody = el("tbody");
        list.forEach((r) => {
          const tr = el("tr");
          tr.append(el("td", "", r.code));
          const titleTd = el("td");
          titleTd.style.maxWidth = "240px";
          const wrap = el("div", "dps-title-cell");
          wrap.append(el("span", "dps-name", r.title));
          titleTd.append(wrap);
          if (r.rejectNote) {
            const rn = el("div", "dps-muted", "打回意见：" + r.rejectNote);
            rn.style.marginTop = "2px";
            rn.style.whiteSpace = "normal";
            titleTd.append(rn);
          }
          titleTd.className = "row-click";
          titleTd.addEventListener("click", () => requirementForm(r, true));
          tr.append(titleTd);
          const mod = B().modules.find((m) => m.id === r.moduleId);
          tr.append(el("td", "dps-nowrap", mod ? mod.name : "-"));
          const pTd = el("td"); pTd.append(badge(r.priority, r.priority === "P0" ? "p0" : r.priority === "P1" ? "p1" : "p2")); tr.append(pTd);
          const accTd = el("td", "", r.acceptance || "-");
          accTd.title = r.acceptance || "";
          accTd.style.maxWidth = "180px";
          tr.append(accTd);
          const stTd = el("td"); stTd.append(badge(L.req[r.status] || r.status, r.status)); tr.append(stTd);
          const dc = el("td", "dps-nowrap");
          if (docSyncPending(r)) {
            dc.append(badge("待同步", "draft"));
            dc.append(btn("同步", "dps-btn-sm", () => rpc("requirement.sync-docs", { id: r.id }).then((d) => { toast(`已同步 ${d.synced} 条变更到文档（留版）`); reloadBundle().then(renderAll); }).catch((e) => toast(e.message, true))));
          } else dc.append(el("span", "dps-muted", (r.docRefs || []).length || (r.changeLog || []).length ? "已同步" : "-"));
          tr.append(dc);
          tr.append(el("td", "dps-nowrap", fmtTime(r.updatedAt)));
          const actTd = el("td");
          const acts = el("div", "dps-actions-cell");
          const delAction = {
            label: "删除", icon: "trash", danger: true, onClick: () => {
              confirmModal("删除需求", `确认删除需求 ${r.code}「${r.title}」？需求下有任务时会被拒绝。`, () => {
                rpc("requirement.delete", { id: r.id }).then(() => { closeDrawer(); reloadBundle().then(renderAll); toast("已删除"); }).catch((e) => toast(e.message, true));
              }, true, "删除");
            }
          };
          if (isDraft) {
            if (r.status === "draft") {
              acts.append(btn("确认定稿", "dps-btn-sm primary", () => rpc("requirement.confirm", { id: r.id }).then((d) => { toast(d.changed ? `${r.code} 已定稿，可以拆任务` : `${r.code} 已是定稿状态`); reloadBundle().then(renderAll); }).catch((e) => toast(e.message, true)), "check"));
              acts.append(rowMenuBtn([
                { label: "编辑", icon: "edit", onClick: () => requirementForm(r) },
                { label: "打回…", icon: "undo", danger: true, onClick: () => rejectForm(r) },
                { sep: true },
                delAction
              ], `更多操作（${r.code}）`));
            } else {
              // 已打回：明确引导先按意见修订，修订后自动回到草稿
              acts.append(btn("编辑并修订", "dps-btn-sm primary", () => requirementForm(r), "edit"));
              acts.append(rowMenuBtn([delAction], `更多操作（${r.code}）`));
            }
          } else {
            const count = reqTaskCount(r.id);
            if (!count) {
              const split = btn("拆成任务", "dps-btn-sm ai", () => startBreakdownSession({ requirementCodes: [r.code] }), "sparkles");
              split.title = `发起拆分会话，让 agent 为 ${r.code} 拆出功能模块任务（前后端一起）`;
              acts.append(split);
            } else {
              const goTasks = el("button", "dps-link-chip", `${count} 个任务`);
              goTasks.type = "button";
              goTasks.title = "前往「任务执行」查看关联任务";
              goTasks.append(icon("arrow"));
              goTasks.addEventListener("click", () => goTab("tasks"));
              acts.append(goTasks);
            }
            const menuItems = [
              ...(count ? [{ label: "补充拆任务", icon: "sparkles", onClick: () => startBreakdownSession({ requirementCodes: [r.code] }) }] : []),
              { label: "变更 / 编辑", icon: "edit", onClick: () => requirementForm(r) },
              { label: "打回…", icon: "undo", danger: true, onClick: () => rejectForm(r) },
              { sep: true },
              delAction
            ];
            acts.append(rowMenuBtn(menuItems, `更多操作（${r.code}）`));
          }
          actTd.append(acts);
          tr.append(actTd);
          tbody.append(tr);
        });
        table.append(tbody);
        return table;
      }
      function rejectForm(req) {
        formModal({
          title: `打回 ${req.code}「${req.title}」`,
          submitLabel: "确认打回",
          submitCls: "danger-solid",
          fields: [{ key: "note", label: "打回意见（必填；agent 将按意见重新生成方案，意见会同步到文档）", type: "textarea", value: req.rejectNote || "" }],
          onSubmit: (v) => rpc("requirement.reject", { id: req.id, note: v.note }).then(() => { toast("已打回"); reloadBundle().then(renderAll); })
        });
      }
      function requirementForm(req, readonly) {
        formModal({
          title: readonly ? `需求 ${req.code}` : (req ? `变更需求 ${req.code}` : "新建需求"),
          submitLabel: readonly ? "关闭" : "保存",
          fields: [
            { key: "title", label: "标题", type: "text", value: req ? req.title : "" },
            { key: "kind", label: "类型", type: "select", options: Object.entries(L.kind).map(([value, label]) => ({ value, label })), value: req ? req.kind || "feature" : "feature" },
            { key: "moduleId", label: "所属模块", type: "select", options: [{ value: "", label: "（未指定）" }, ...moduleTree().map(({ m, depth }) => ({ value: m.id, label: (depth ? "└ " : "") + m.name }))], value: req && req.moduleId ? req.moduleId : "" },
            { key: "priority", label: "优先级", type: "select", options: Object.entries(L.prio).map(([value, label]) => ({ value, label })), value: req ? req.priority : "P2" },
            { key: "acceptance", label: "验收标准（审核「符合度」的依据）", type: "textarea", value: req ? req.acceptance || "" : "", placeholder: "1) … 2) … 3) …" },
            { key: "detail", label: "需求说明（Markdown）", type: "textarea", value: req ? req.detail || "" : "" },
            { key: "docRefs", label: "关联文档编号（逗号分隔，如 DOC-002；变更记录会同步到这些文档）", type: "text", value: req ? (req.docRefs || []).join(", ") : "" },
            ...(readonly ? [] : [
              { key: "changeNote", label: "变更记录（修改已有需求时填写：改了什么、为什么）", type: "textarea", value: "" },
              { key: "sync", label: "同步到关联文档（追加到「变更记录」节并留版）", type: "checkbox", value: true }
            ])
          ],
          onSubmit: (v) => {
            if (readonly) return;
            if (req) {
              return rpc("requirement.update", { id: req.id, patch: { title: v.title, kind: v.kind, moduleId: v.moduleId || null, priority: v.priority, acceptance: v.acceptance, detail: v.detail, docRefs: v.docRefs, changeNote: v.changeNote, syncDocs: v.sync } })
                .then((d) => { toast(docSyncPending(d.requirement) ? "已变更（文档待同步）" : "已保存，变更已同步到文档"); reloadBundle().then(renderAll); });
            }
            return rpc("requirement.create", { projectId: B().project.id, title: v.title, kind: v.kind, moduleId: v.moduleId || undefined, priority: v.priority, acceptance: v.acceptance, detail: v.detail, docRefs: v.docRefs })
              .then(() => { toast("已新建（草稿），确认定稿后才能拆任务"); reloadBundle().then(renderAll); });
          }
        });
      }

      // ---- Tab：模块与依赖（可选辅助页；可开工 / 被阻塞由依赖自动推导） ----
      function renderModules(container) {
        const card = el("div", "dps-card");
        const head = el("div", "dps-card-head");
        head.append(el("h3", "", "模块与依赖"), el("small", "", "按需微调：拆方案/拆任务时会自动生成模块，依赖决定可开工与阻塞状态"));
        head.append(btn("新建模块", "primary dps-btn-sm", () => moduleForm(null), "plus"));
        card.append(head);
        if (!B().modules.length) { card.append(el("div", "dps-empty", "还没有模块。发起规划或拆任务时 agent 会自动建立功能模块，也可点右上角「新建模块」手动维护。")); container.append(card); return; }
        card.append(el("div", "dps-callout", "顶层任务 = 功能模块（前后端一起）。任务自动继承所属模块依赖；前置模块未完成时，其任务不可认领。"));
        const g = el("div");
        g.innerHTML = depGraph();
        card.append(g);
        const table = el("table", "dps-table");
        const thead = el("thead");
        const hr = el("tr");
        ["模块", "状态", "依赖（必须先完成）", "任务", "负责人", "关联文档", "操作"].forEach((x) => hr.append(el("th", "", x)));
        thead.append(hr);
        table.append(thead);
        const tbody = el("tbody");
        moduleTree().forEach(({ m, depth }) => {
          const tr = el("tr");
          const nameTd = el("td");
          const wrap = el("div", "dps-title-cell");
          wrap.style.paddingLeft = depth * 18 + "px";
          wrap.append(el("span", "dps-tree-caret", depth ? "└" : "·"), el("span", "dps-name", m.name));
          nameTd.append(wrap);
          tr.append(nameTd);
          const readiness = m.readiness || "planned";
          const stTd = el("td");
          stTd.append(badge(L.readiness[readiness] || readiness, readiness));
          tr.append(stTd);
          const depTd = el("td");
          const deps = (m.dependsOn || []).map((id) => B().modules.find((x) => x.id === id)).filter(Boolean);
          if (!deps.length) depTd.append(el("span", "dps-muted", m.depsReviewed ? "无（已确认）" : "未确认"));
          deps.forEach((d) => {
            const chip = el("span", "dps-tag" + ((d.readiness || "planned") === "done" ? "" : " blocked"), d.name);
            chip.title = `${L.readiness[d.readiness || "planned"]}（点击移除依赖）`;
            chip.style.cursor = "pointer";
            chip.addEventListener("click", () => rpc("module.update", { id: m.id, patch: { dependsOn: (m.dependsOn || []).filter((x) => x !== d.id) } }).then(() => reloadBundle().then(renderAll)).catch((e) => toast(e.message, true)));
            depTd.append(chip);
          });
          tr.append(depTd);
          const count = B().tasks.filter((t) => t.moduleId === m.id && !t.parentTaskId && t.status !== "cancelled").length;
          tr.append(el("td", "", String(count)));
          tr.append(el("td", "dps-nowrap", m.ownerUserId ? ((B().users.find((u) => u.id === m.ownerUserId) || {}).displayName || "-") : "-"));
          // 模块回链功能文档：docs.relatedModuleId === m.id 的文档以 chip 展示，点击跳文档
          const docsTd = el("td");
          const linkedDocs = B().docs.filter((d) => d.relatedModuleId === m.id);
          const chips = el("div", "dps-chips");
          linkedDocs.forEach((d) => {
            const chip = el("span", "dps-badge dps-chip", d.code);
            chip.title = d.title + "（点击打开）";
            chip.addEventListener("click", () => { state.docSelectedId = d.id; state.docMode = "read"; goTab("docs"); });
            chips.append(chip);
          });
          if (!linkedDocs.length) chips.append(el("span", "dps-muted", "-"));
          docsTd.append(chips);
          tr.append(docsTd);
          const actTd = el("td");
          const acts = el("div", "dps-actions-cell");
          // 仅未确认依赖的行用主按钮高亮提醒，已确认行降为普通按钮，避免整列紫色堆叠
          acts.append(btn(m.depsReviewed ? "依赖" : "确认依赖", "dps-btn-sm" + (m.depsReviewed ? "" : " primary"), () => depsForm(m)));
          const menuItems = [
            ...(depth < 2 ? [{ label: "新建子模块", icon: "plus", onClick: () => moduleForm(m) }] : []),
            { label: "编辑模块", icon: "edit", onClick: () => moduleForm(m) },
            { sep: true },
            {
              label: "删除", icon: "trash", danger: true, onClick: () => {
                confirmModal("删除模块", `确认删除模块「${m.name}」？有子模块、被其他模块依赖或有任务时会被拒绝。`, () => {
                  rpc("module.delete", { id: m.id }).then(() => { closeDrawer(); reloadBundle().then(renderAll); toast("已删除"); }).catch((e) => toast(e.message, true));
                }, true, "删除");
              }
            }
          ];
          acts.append(rowMenuBtn(menuItems, `更多操作（${m.name}）`));
          actTd.append(acts);
          tr.append(actTd);
          tbody.append(tr);
        });
        table.append(tbody);
        card.append(table);
        container.append(card);
      }
      // 依赖关系图：按拓扑深度分列（依赖在左，被依赖在右），节点颜色 = 就绪状态
      function depGraph() {
        const mods = B().modules;
        const byId = (id) => mods.find((m) => m.id === id);
        const depth = (m, seen) => {
          if (seen && seen.has(m.id)) return 0;
          const next = new Set(seen ? [...seen, m.id] : [m.id]);
          const deps = (m.dependsOn || []).map(byId).filter(Boolean);
          return deps.length ? Math.max(...deps.map((d) => depth(d, next))) + 1 : 0;
        };
        mods.forEach((m) => { m._d = depth(m); });
        const cols = {};
        mods.forEach((m) => { (cols[m._d] = cols[m._d] || []).push(m); });
        const W = 200, H = 66, bw = 160, bh = 40;
        const ncol = Math.max(1, ...Object.keys(cols).map(Number)) + 1;
        const nrow = Math.max(1, ...Object.values(cols).map((a) => a.length));
        const width = ncol * W + 20, height = nrow * H + 16;
        const pos = {};
        Object.entries(cols).forEach(([d, arr]) => arr.forEach((m, i) => { pos[m.id] = { x: 16 + Number(d) * W, y: 12 + i * H }; }));
        const fill = { done: "var(--dps-ok-weak)", in_progress: "var(--dps-info-weak)", ready: "var(--dps-brand-weak)", blocked: "var(--dps-warn-weak)", planned: "var(--dps-panel2)" };
        const stroke = { done: "var(--dps-ok)", in_progress: "var(--dps-info)", ready: "var(--dps-brand)", blocked: "var(--dps-warn)", planned: "var(--dps-line-strong)" };
        let s = `<svg class="dps-graph" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg"><defs><marker id="dps-ar" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#98a2b3"/></marker></defs>`;
        mods.forEach((m) => (m.dependsOn || []).forEach((did) => {
          const d = pos[did], t = pos[m.id];
          if (!d || !t) return;
          const x1 = d.x + bw, y1 = d.y + bh / 2, x2 = t.x - 6, y2 = t.y + bh / 2, mx = (x1 + x2) / 2;
          s += `<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="#98a2b3" stroke-width="1.5" marker-end="url(#dps-ar)"/>`;
        }));
        mods.forEach((m) => {
          const p = pos[m.id], st = m.readiness || "planned";
          s += `<g><rect x="${p.x}" y="${p.y}" width="${bw}" height="${bh}" rx="10" fill="${fill[st] || fill.planned}" stroke="${stroke[st] || stroke.planned}"/><text x="${p.x + 12}" y="${p.y + 17}" font-size="12.5" font-weight="600" fill="var(--dps-text)">${esc(m.name)}</text><text x="${p.x + 12}" y="${p.y + 32}" font-size="11" fill="var(--dps-muted)">${L.readiness[st]} · ${(m.dependsOn || []).length} 项依赖</text></g>`;
        });
        return s + "</svg>";
      }
      function moduleForm(parent) {
        formModal({
          title: parent ? `新建子模块（${parent.name} 下）` : "新建一级模块",
          fields: [
            { key: "name", label: "模块名称", type: "text" },
            { key: "ownerUserId", label: "负责人", type: "select", options: [{ value: "", label: "（未指定）" }, ...userOptions()], value: "" },
            { key: "description", label: "说明", type: "text", placeholder: "可选" }
          ],
          onSubmit: (v) => rpc("module.create", { ...v, projectId: B().project.id, parentId: parent ? parent.id : null })
            .then(() => { toast("模块已创建；下一步确认它的依赖"); reloadBundle().then(renderAll); })
        });
      }
      // 依赖编辑：勾选必须先完成的模块（排除自身与子孙），服务端做环检测；无依赖也可显式确认
      function depsForm(m) {
        const excluded = new Set([m.id]);
        let changed = true;
        while (changed) {
          changed = false;
          B().modules.forEach((x) => { if (excluded.has(x.parentId) && !excluded.has(x.id)) { excluded.add(x.id); changed = true; } });
        }
        const others = B().modules.filter((x) => !excluded.has(x.id));
        const deps = (m.dependsOn || []).map(String);
        openDrawer((d) => {
          d.append(el("h3", "", `「${m.name}」的依赖`));
          d.append(el("div", "dps-meta-line", "勾选必须先完成的模块；依赖未完成时本模块为「被阻塞」，其任务不可领取。"));
          const list = el("div", "dps-check-list");
          const boxes = [];
          if (!others.length) list.append(el("div", "dps-muted", "没有其他模块可作为依赖"));
          others.forEach((x) => {
            const row = el("label", "dps-check dps-check-row");
            const cb = el("input"); cb.type = "checkbox"; cb.checked = deps.includes(String(x.id));
            row.append(cb, el("span", "dps-check-text", x.name), badge(L.readiness[x.readiness || "planned"], x.readiness || "planned"));
            boxes.push({ cb, x });
            list.append(row);
          });
          d.append(list);
          const none = el("label", "dps-check");
          const noneCb = el("input"); noneCb.type = "checkbox"; noneCb.checked = !deps.length;
          none.append(noneCb, el("span", "", "确认为无依赖（可随时再修改）"));
          d.append(none);
          const actions = el("div", "dps-dialog-actions");
          actions.append(btn("取消", "", closeDrawer));
          actions.append(btn("保存", "primary", () => {
            const ids = boxes.filter((b) => b.cb.checked).map((b) => b.x.id);
            rpc("module.update", { id: m.id, patch: { dependsOn: ids, depsReviewed: ids.length > 0 || noneCb.checked } })
              .then((res) => { closeDrawer(); toast(`依赖已保存，模块状态：${L.readiness[res.readiness] || res.readiness}`); reloadBundle().then(renderAll); })
              .catch((e) => toast(e.message, true));
          }));
          d.append(actions);
        });
      }

      // ---- Tab：阶段（可选辅助页） ----
      function renderPhases(container) {
        const card = el("div", "dps-card");
        const head = el("div", "dps-card-head");
        head.append(el("h3", "", "阶段 / 里程碑"), el("small", "", "可选：按里程碑分组追踪任务进度，顶层任务全部完成时提醒收尾"));
        head.append(btn("新建阶段", "primary dps-btn-sm", () => phaseForm(null), "plus"));
        card.append(head);
        if (!B().phases.length) { card.append(el("div", "dps-empty", "还没有阶段。可按需创建 M1 / M2 里程碑，不建阶段也可直接执行与验收任务。")); container.append(card); return; }
        const list = el("div", "dps-phases");
        B().phases.slice().sort((a, b) => a.sort - b.sort).forEach((phase) => {
          const prog = phaseProgress(phase.id);
          const row = el("div", "dps-phase is-" + phase.status + (phase.readyToComplete ? " ready" : ""));
          const headRow = el("div", "dps-phase-head");
          headRow.append(el("b", "", phase.name), badge(L.phase[phase.status] || phase.status, phase.status));
          headRow.append(el("span", "dps-spacer"));
          if (phase.plannedEndDate) headRow.append(el("span", "dps-handoff-head", "计划完成 " + phase.plannedEndDate));
          headRow.append(el("span", "dps-handoff-head", `${prog.done}/${prog.total} 任务`));
          row.append(headRow);
          if (phase.goal) row.append(el("div", "dps-phase-goal", phase.goal));
          row.append(progressBar(prog.total ? Math.round((prog.done / prog.total) * 100) : 0));
          const acts = el("div", "dps-dialog-actions");
          acts.style.justifyContent = "flex-start";
          if (phase.readyToComplete) {
            // 顶层任务全部完成 → 绿色正向完成按钮
            acts.append(btn("标记阶段完成", "dps-btn-sm accept", () => phaseStatus(phase, "done"), "check"));
          } else if (phase.status === "planned") {
            acts.append(btn("开始阶段", "dps-btn-sm", () => phaseStatus(phase, "in_progress"), null, "arrow"));
          } else if (phase.status === "in_progress") {
            acts.append(btn("标记完成", "dps-btn-sm", () => phaseStatus(phase, "done"), "check"));
          } else {
            acts.append(btn("重新打开", "dps-btn-sm", () => phaseStatus(phase, "in_progress"), "undo"));
          }
          acts.append(rowMenuBtn([
            { label: "编辑阶段", icon: "edit", onClick: () => phaseForm(phase) },
            { sep: true },
            {
              label: "删除", icon: "trash", danger: true, onClick: () => {
                confirmModal("删除阶段", `确认删除阶段「${phase.name}」？阶段下有任务时会被拒绝。`, () => {
                  rpc("phase.delete", { id: phase.id }).then(() => { closeDrawer(); reloadBundle().then(renderAll); toast("已删除"); });
                }, true, "删除");
              }
            }
          ], `更多操作（${phase.name}）`));
          row.append(acts);
          list.append(row);
        });
        card.append(list);
        container.append(card);
      }
      function phaseStatus(phase, status) {
        rpc("phase.update", { id: phase.id, patch: { status } })
          .then(() => { reloadBundle().then(renderAll); toast("阶段状态已更新"); })
          .catch((e) => toast(e.message, true));
      }
      function phaseForm(phase) {
        formModal({
          title: phase ? `编辑阶段「${phase.name}」` : "新建阶段",
          fields: [
            { key: "name", label: "阶段名称", type: "text", value: phase ? phase.name : "", placeholder: "M1 核心链路" },
            { key: "plannedEndDate", label: "计划完成日期", type: "date", value: phase ? phase.plannedEndDate : "" },
            { key: "goal", label: "阶段目标", type: "textarea", value: phase ? phase.goal : "" }
          ],
          onSubmit: (v) => (phase
            ? rpc("phase.update", { id: phase.id, patch: v })
            : rpc("phase.create", { ...v, projectId: B().project.id })
          ).then(() => { toast("已保存"); reloadBundle().then(renderAll); })
        });
      }

      // ---- Tab：任务 ----
      function visibleTopTasks() {
        const q = state.taskFilterQ.trim().toLowerCase();
        return B().tasks.filter((t) => t.level === 1)
          .filter((t) => !state.taskFilterStatus || (state.taskFilterStatus === "blocked" ? (t.blockedBy || []).length > 0 : t.status === state.taskFilterStatus))
          .filter((t) => !q || t.title.toLowerCase().includes(q) || t.code.toLowerCase().includes(q));
      }
      // 任务树筛选栏：状态 + 搜索
      function taskFilterBar() {
        const bar = el("div", "dps-filterbar");
        const statusSel = selectEl([
          { value: "", label: "全部状态" },
          ...Object.entries(L.task).map(([value, label]) => ({ value, label }))
        ], state.taskFilterStatus);
        statusSel.addEventListener("change", () => { state.taskFilterStatus = statusSel.value; renderAll(); });
        const search = inputEl("text", "搜索编号/标题", state.taskFilterQ);
        search.classList.add("dps-task-search");
        search.style.minWidth = "150px";
        search.addEventListener("input", () => {
          state.taskFilterQ = search.value;
          renderMain();
          // 重绘后恢复搜索框焦点与光标位置
          const next = mainEl.querySelector(".dps-task-search");
          if (next) {
            next.focus();
            const v = next.value;
            next.setSelectionRange(v.length, v.length);
          }
        });
        bar.append(statusSel, search);
        return bar;
      }
      // 自动拆分引导卡（任务页顶部）：只列当前需要人处理的事，每行一个按钮；没有待处理项且已有任务时不显示
      //   没有需求 → 发起规划会话（agent 生成拆分方案）；草稿待确认 → 去确认；已定稿未拆 → 勾选后让 agent 拆分
      function renderBreakdownGuide(hasTop) {
        const pending = B().requirements.filter((r) => REQ_ACTIVE.includes(r.status) && !reqTaskCount(r.id));
        const drafts = B().requirements.filter((r) => ["draft", "rejected"].includes(r.status)).length;
        if (!pending.length && !drafts && hasTop) return null;
        const card = el("div", "dps-card");
        const head = el("div", "dps-card-head");
        head.append(el("h3", "", "自动拆分"), el("small", "", "agent 读取需求、文档与规范后自动建任务（同时维护模块依赖与阶段），结果直接进入下方任务树"));
        card.append(head);
        if (!pending.length && !drafts) {
          card.append(flowRow("还没有需求：让 agent 读材料生成拆分方案，确认后再拆成任务", btn("发起规划会话", "ai dps-btn-sm", startPlanSession, "sparkles")));
        }
        if (drafts) {
          card.append(flowRow(`${drafts} 条草稿需求待确认，定稿后即可拆成任务`, btn("去确认方案", "primary dps-btn-sm", () => goTab("proposal"), null, "arrow")));
        }
        if (pending.length) {
          const chips = el("div", "dps-chips");
          pending.forEach((r) => {
            const on = !state.breakdownOff.has(r.id);
            const chip = badge((on ? "✓ " : "") + r.code + " " + r.title, on ? "confirmed" : "");
            chip.classList.add("dps-chip");
            chip.title = on ? "点击取消选择" : "点击选择";
            chip.addEventListener("click", () => {
              if (on) state.breakdownOff.add(r.id); else state.breakdownOff.delete(r.id);
              renderMain();
            });
            chips.append(chip);
          });
          const chosen = pending.filter((r) => !state.breakdownOff.has(r.id));
          const go = btn("拆成任务", "ai dps-btn-sm", () => startBreakdownSession({ requirementCodes: chosen.map((r) => r.code) }), "sparkles");
          go.disabled = !chosen.length;
          go.title = "发起拆分会话：为每个功能模块建一个顶层任务（前后端一起），大任务再按步骤拆子任务";
          card.append(flowRow(pending.length + " 条已定稿需求待拆成功能模块任务（点需求可取消选择）", go, chips));
        }
        return card;
      }
      function renderTasks(container) {
        const hasTop = B().tasks.some((t) => t.level === 1);
        const guide = renderBreakdownGuide(hasTop);
        if (guide) container.append(guide);
        const card = el("div", "dps-card");
        const head = el("div", "dps-card-head");
        head.append(el("h3", "", "任务树"), el("small", "", "点击任务标题打开详情抽屉（含执行会话、验收标准、交接与属性编辑）"));
        // 手动添加是兜底入口（只填标题）；常规路径是上方的 agent 自动拆分
        head.append(btn("手动添加", "dps-btn-sm", () => taskForm(null), "plus"));
        card.append(head);
        // 还没有任何任务时不显示筛选栏（筛一个空列表没有意义）
        if (hasTop) card.append(taskFilterBar());

        const tops = visibleTopTasks();
        if (!tops.length) {
          const empty = el("div", "dps-empty");
          if (hasTop) {
            // 有任务但被筛选条件筛空：不是「没有任务」，只给清除筛选
            empty.append(el("strong", "", "没有符合条件的任务"), el("div", "", "换一个状态或搜索词试试。"));
            const row = el("div", "dps-dialog-actions");
            row.style.justifyContent = "center";
            row.style.marginTop = "10px";
            row.append(btn("清除筛选", "", () => { state.taskFilterStatus = ""; state.taskFilterQ = ""; renderAll(); }));
            empty.append(row);
          } else {
            empty.append(el("strong", "", "还没有任务"), el("div", "", "按上方自动拆分，或点右上角「手动添加」。"));
          }
          card.append(empty);
          container.append(card);
          return;
        }
        const table = el("table", "dps-table");
        const thead = el("thead");
        const hr = el("tr");
        ["任务", "状态", "进度", "依赖 / 阻塞", "负责人", "最近审核", "操作"].forEach((x) => hr.append(el("th", "", x)));
        thead.append(hr);
        table.append(thead);
        const tbody = el("tbody");
        const appendTaskRow = (task, depth) => {
          const tr = el("tr");
          const titleTd = el("td");
          const wrap = el("div", "dps-title-cell");
          wrap.style.paddingLeft = depth * 18 + "px";
          const children = taskChildren(task.id);
          const caret = el("span", "dps-tree-caret", children.length ? "▸" : "·");
          if (children.length) {
            caret.style.cursor = "pointer";
            caret.addEventListener("click", () => {
              if (state.taskOpen.has(task.id)) state.taskOpen.delete(task.id);
              else state.taskOpen.add(task.id);
              renderAll();
            });
            caret.title = state.taskOpen.has(task.id) ? "收起子任务" : "展开子任务";
            if (state.taskOpen.has(task.id)) caret.textContent = "▾";
          }
          wrap.append(caret, el("span", "dps-code", task.code));
          const nameSpan = el("span", "dps-name", task.title);
          nameSpan.style.cursor = "pointer";
          nameSpan.addEventListener("click", () => openTaskDrawer(task.id));
          wrap.append(nameSpan);
          // 顶层任务 = 功能模块：显示类型 / 交付层标签；按层拆分显示原因；需求变更提醒
          if (!task.parentTaskId) {
            wrap.append(el("span", "dps-tag kind", L.kind[task.kind] || task.kind || "功能"));
            wrap.append(el("span", "dps-tag layer" + (task.layer && task.layer !== "fullstack" ? " blocked" : ""), task.layer && task.layer !== "fullstack" ? `${L.layer[task.layer]}拆分` : "前后端"));
          }
          if (task.requirementChangedAt && !["done", "cancelled"].includes(task.status)) wrap.append(badge("需求已变更", "draft"));
          titleTd.append(wrap);
          tr.append(titleTd);
          const blocked = (task.blockedBy || []);
          const stTd = el("td");
          stTd.append(badge(blocked.length && task.status === "todo" ? "被阻塞" : (L.task[task.status] || task.status), blocked.length && task.status === "todo" ? "blocked" : task.status));
          tr.append(stTd);
          const progTd = el("td");
          progTd.append(progressBar(task.progress));
          tr.append(progTd);
          // 依赖 / 阻塞：依赖任务 chip（未完成 = 阻塞中），点击打开
          const depTd = el("td");
          const deps = (task.dependsOn || []).map((id) => B().tasks.find((x) => x.id === id)).filter(Boolean);
          if (!deps.length) depTd.append(el("span", "dps-muted", "-"));
          deps.forEach((d) => {
            const done = ["done", "cancelled"].includes(d.status);
            const chip = el("span", "dps-tag" + (done ? "" : " blocked"), d.code);
            chip.title = (done ? "已完成：" : "阻塞中：") + d.title + "（" + (L.task[d.status] || d.status) + "）";
            chip.style.cursor = "pointer";
            chip.addEventListener("click", () => openTaskDrawer(d.id));
            depTd.append(chip);
          });
          tr.append(depTd);
          const user = B().users.find((u) => u.id === task.assigneeUserId);
          tr.append(el("td", "dps-nowrap", user ? (user.displayName || user.username) : "-"));
          // 最近审核：按状态着色，点击跳审核详情
          const rvTd = el("td");
          const lastReview = task.lastReviewId ? B().reviews.find((r) => r.id === task.lastReviewId) : null;
          if (lastReview) {
            const rvBadge = badge(`${lastReview.code} ${L.review[lastReview.status] || lastReview.status}`, lastReview.status);
            rvBadge.title = lastReview.summary || "";
            rvBadge.style.cursor = "pointer";
            rvBadge.addEventListener("click", () => { state.selectedReviewId = lastReview.id; goTab("reviews"); });
            rvTd.append(rvBadge);
          } else rvTd.append(el("span", "dps-muted", "-"));
          tr.append(rvTd);
          const actTd = el("td");
          const acts = el("div", "dps-actions-cell");
          // 每行最多 1 个主引导按钮 +（进行中时）审核按钮 + ⋯ 折叠菜单
          const next = taskNextActions(task);
          if (children.length) acts.append(el("span", "dps-muted", `子任务 ${children.filter((c) => c.status === "done").length}/${children.length}`));
          if (!children.length && blocked.length && task.status === "todo") {
            const blk = el("button", "dps-link-chip warn", `被 ${blocked[0]} 阻塞`);
            blk.type = "button";
            blk.title = `需先完成 ${blocked.join("、")}（点击打开阻塞任务）`;
            blk.addEventListener("click", () => {
              const t = B().tasks.find((x) => x.code === blocked[0]);
              if (t) openTaskDrawer(t.id);
            });
            acts.append(blk);
          }
          next.forEach((a) => acts.append(btn(a.label, "dps-btn-sm" + (a.cls ? " " + a.cls : ""), a.run, a.icon, a.trailIcon)));
          const activeTask = !["done", "cancelled"].includes(task.status);
          if (activeTask && !children.length && task.status === "doing") {
            const rv = btn("审核", "dps-btn-sm", () => startReview(task, "working-tree"), "review");
            rv.title = "发起未提交代码审核并进入审核页";
            acts.append(rv);
          }
          const menuItems = [
            { label: "查看任务详情", icon: "list", onClick: () => openTaskDrawer(task.id) }
          ];
          if (activeTask) {
            if (!children.length) {
              menuItems.push({ label: "执行会话", icon: "sparkles", onClick: () => startSession({ kind: "execute", taskCode: task.code, toast: `正在新建执行会话（${task.code}）…` }) });
            }
            if (task.level < 3) {
              menuItems.push({ label: "拆子任务", icon: "sparkles", onClick: () => startBreakdownSession({ taskCodes: [task.code] }) });
            }
            if (task.status !== "doing" && !children.length) {
              menuItems.push({ label: "审核未提交代码", icon: "review", onClick: () => startReview(task, "working-tree") });
            }
            if (!next.some((a) => a.id === "handoff")) {
              menuItems.push({ label: "写交接", icon: "edit", onClick: () => handoffForm(task) });
            }
            menuItems.push(
              { sep: true },
              { label: "取消任务", icon: "trash", danger: true, onClick: () => updateTaskStatus(task, "cancelled") }
            );
          }
          acts.append(rowMenuBtn(menuItems, `更多操作（${task.code}）`));
          actTd.append(acts);
          tr.append(actTd);
          tbody.append(tr);
          if (children.length && state.taskOpen.has(task.id)) {
            children.forEach((child) => appendTaskRow(child, depth + 1));
          }
        };
        tops.forEach((t) => appendTaskRow(t, 0));
        table.append(tbody);
        card.append(tableWrap(table));
        const hint = el("div", "dps-meta-line");
        hint.style.marginTop = "10px";
        hint.style.marginBottom = "0";
        hint.append(el("span", "", "每行主按钮即下一步：认领 → 提验收（可先审核）→ 验收通过；更多操作（执行会话、拆子任务、写交接、取消）收在 ⋯ 菜单中。"));
        card.append(hint);
        container.append(card);
      }

      // 任务「下一步」按钮（任务行、子任务表与抽屉共用）：流程 认领 → 提验收 → 验收通过
      function taskNextActions(task, ctx = {}) {
        const after = ctx.after;
        const acts = [];
        if (taskChildren(task.id).length) {
          // 父任务由子任务汇总，不直接推进；全部子任务完成进入待验收后给「验收通过」
          if (task.status === "review") acts.push({ id: "done", label: "验收通过", cls: "accept", icon: "check", run: () => updateTaskStatus(task, "done", after) });
          return acts;
        }
        if (task.status === "todo") {
          // 被阻塞的任务不可认领（行内显示可点击的阻塞跳转标签）
          if ((task.blockedBy || []).length) return acts;
          acts.push({ id: "claim", label: "认领", cls: "primary", trailIcon: "arrow", run: () => claimTask(task, after) });
        } else if (task.status === "doing") {
          acts.push({ id: "review", label: "提验收", cls: "primary", trailIcon: "arrow", run: () => reviewWithHandoff(task, after) });
          if (ctx.withHandoff) acts.push({ id: "handoff", label: "写交接", cls: "", icon: "edit", run: ctx.focusHandoff || (() => handoffForm(task)) });
        } else if (task.status === "review") {
          acts.push({ id: "done", label: "验收通过", cls: "accept", icon: "check", run: () => updateTaskStatus(task, "done", after) });
        } else {
          acts.push({ id: "reopen", label: "重开", cls: "", icon: "undo", run: () => updateTaskStatus(task, "todo", after) });
        }
        return acts;
      }
      // 任务变更后的阶段/项目推进提示（只提示、一键确认；不自动改状态）
      function afterTaskMutation(data) {
        if (!data) return;
        if (data.phaseReady) toast(`阶段「${data.phaseName}」的顶层任务已全部完成 → 到「阶段」页标记完成`);
        if (data.projectReady) toast("所有阶段已完成 → 可把项目转入维护阶段");
        if (data.statusHint) toast(data.statusHint);
      }
      // 发起审核：先落库（REV 记录 + 变更集快照），再新建独立审核会话（不复用任务会话）
      function startReview(task, type, sessionIds) {
        rpc("review.start", { projectId: B().project.id, taskId: task.id, type, sessionIds: sessionIds || [], createdBy: "user" })
          .then((res) => {
            state.selectedReviewId = res.review.id;
            const cs = res.changeSet || {};
            const scope = cs.available ? `${cs.stat}，HEAD ${cs.head}` : `变更集快照不可用（${cs.error || "未知原因"}）`;
            toast(res.created ? `审核 ${res.review.code} 已落库（${scope}），正在新建独立审核会话…` : `已有进行中的审核 ${res.review.code}，正在新建独立审核会话…`);
            reloadBundle().then(() => goTab("reviews"));
            startSession({
              kind: type === "sessions" ? "review-sessions" : "review",
              reviewCode: res.review.code, taskCode: task.code, sessionIds: sessionIds || [],
              toast: `正在新建审核会话（${res.review.code}）…`
            });
          })
          .catch((e) => toast(e.message, true));
      }
      // 选一个任务作为审核对象（任务结束后也可审核）
      function pickTaskForReview(title, cb) {
        const list = B().tasks.filter((t) => t.status !== "cancelled" && !t.splitPending);
        if (!list.length) { toast("没有可审核的任务", true); return; }
        openDrawer((d) => {
          d.append(el("h3", "", title));
          list.forEach((t) => {
            const row = btn(`${t.code}  ${t.title}`, "dps-btn", () => { closeDrawer(); cb(t); });
            row.style.justifyContent = "flex-start";
            row.style.marginBottom = "4px";
            row.append(badge(L.task[t.status] || t.status, t.status), el("span", "dps-muted", (t.progress || 0) + "%"));
            d.append(row);
          });
          d.append(btn("关闭", "", closeDrawer));
        });
      }
      function updateTaskStatus(task, status, after) {
        rpc("task.update", { id: task.id, patch: { status } })
          .then((data) => {
            const parent = data.parents && data.parents.length ? `（父任务 ${data.parents.map((p) => p.code + " " + p.progress + "%").join("、")}）` : "";
            toast(`${task.code} → ${L.task[status]}${parent}`);
            afterTaskMutation(data);
            return reloadBundle().then(renderAll).then(() => { if (after) after(); });
          })
          .catch((e) => toast(e.message, true));
      }
      // 认领 = 负责人设为我 + 进入进行中，一步完成
      function claimTask(task, after) {
        rpc("task.update", { id: task.id, patch: { claim: true } })
          .then((data) => {
            toast(`${task.code} 已认领 → 进行中`);
            afterTaskMutation(data);
            return reloadBundle().then(renderAll).then(() => { if (after) after(); });
          })
          .catch((e) => toast(e.message, true));
      }
      // 提验收：先写交接/验收说明（可选）再进入待验收，一次保存
      function reviewWithHandoff(task, after) {
        openDrawer((d) => {
          d.append(el("h3", "", `提验收 · ${task.code}「${task.title}」`));
          d.append(el("div", "dps-meta-line", "写一句交接/验收说明（已完成什么、待确认什么），随提验收一并保存，其他设备 pm_get_context 能直接读到。"));
          const area = textareaEl("已完成：…；待确认：…", "");
          area.style.minHeight = "110px";
          d.append(fieldEl("交接 / 验收说明", area));
          const actions = el("div", "dps-dialog-actions");
          actions.append(btn("取消", "", closeDrawer));
          const submit = (handoff) => rpc("task.update", { id: task.id, patch: { status: "review", handoff } })
            .then((data) => {
              closeDrawer();
              toast(`${task.code} → 待验收`);
              afterTaskMutation(data);
              return reloadBundle().then(renderAll).then(() => { if (after) after(); });
            })
            .catch((e) => toast(e.message, true));
          actions.append(btn("直接提验收", "", () => submit("")));
          actions.append(btn("写交接并提验收", "primary", () => submit(area.value), null, "arrow"));
          d.append(actions);
        });
      }

      // 手动添加任务（兜底）：只填标题和说明。类型 / 交付层默认 feature / fullstack；子任务自动继承父任务的需求 / 模块 / 阶段 / 负责人；
      // 其余属性在任务抽屉「编辑任务属性」里改。常规路径是 agent 自动拆分（任务页顶部引导卡、任务行 / 需求行「让 agent 拆分」）
      function taskForm(parent) {
        formModal({
          title: parent ? `手动添加子任务（${parent.code} 下）` : "手动添加任务",
          submitLabel: "添加",
          note: parent
            ? "需求 / 模块 / 阶段 / 负责人继承父任务，可在任务详情的「编辑任务属性」里改。"
            : "默认 类型 = 功能、交付层 = 前后端一起；需求 / 模块 / 阶段 / 负责人可在任务详情的「编辑任务属性」里补充。",
          fields: [
            { key: "title", label: "标题", type: "text" },
            { key: "detail", label: "说明（可选：做什么、验收要点）", type: "textarea" }
          ],
          onSubmit: (v) => rpc("task.create", { title: v.title, detail: v.detail, projectId: B().project.id, parentTaskId: parent ? parent.id : null })
            .then(() => {
              if (parent) state.taskOpen.add(parent.id);
              toast(parent ? `已添加到 ${parent.code}` : "任务已添加");
              reloadBundle().then(renderAll);
            })
        });
      }

      function handoffForm(task) {
        formModal({
          title: `交接记录 · ${task.code}「${task.title}」`,
          submitLabel: "提交交接",
          fields: [
            { key: "content", label: "已完成什么 / 下一步 / 注意事项（跨设备继续工作的关键记录）", type: "textarea" }
          ],
          onSubmit: (v) => rpc("task.handoff", { id: task.id, content: v.content })
            .then(() => { toast("交接已记录"); reloadBundle().then(renderAll); })
        });
      }

      function openTaskDrawer(taskId) {
        const task = B().tasks.find((t) => t.id === taskId);
        if (!task) return;
        openDrawer((d) => {
          d.classList.add("wide");
          const headRow = el("div", "dps-title-cell");
          headRow.append(el("span", "dps-code", task.code), el("span", "dps-pcard-name", task.title), badge(L.task[task.status] || task.status, task.status));
          d.append(headRow);
          const meta = el("div", "dps-meta-line");
          const phase = B().phases.find((p) => p.id === task.phaseId);
          const mod = B().modules.find((m) => m.id === task.moduleId);
          const req = B().requirements.find((r) => r.id === task.requirementId);
          meta.append(
            phase ? el("span", "dps-badge planned", "阶段：" + phase.name) : el("span"),
            mod ? el("span", "dps-badge", "模块：" + mod.name) : el("span"),
            req ? el("span", "dps-badge confirmed", req.code + " " + req.title) : el("span"),
            el("span", "", `层级 L${task.level} · 更新 ${fmtTime(task.updatedAt)} · v${task.version}`)
          );
          d.append(meta);

          // 0) 执行前必读：需求验收标准 + 阻塞项 + 审核入口
          const reqInfo = B().requirements.find((r) => r.id === task.requirementId);
          if (reqInfo && (reqInfo.acceptance || reqInfo.detail)) {
            const acc = el("div", "dps-callout");
            acc.append(el("b", "", `验收标准（${reqInfo.code}）`), el("div", "", reqInfo.acceptance || "（未填写验收标准）"));
            if (reqInfo.detail) acc.append(el("div", "dps-muted", "需求说明：" + reqInfo.detail));
            if (task.requirementChangedAt && !["done", "cancelled"].includes(task.status)) acc.append(badge("需求在 " + fmtTime(task.requirementChangedAt) + " 有变更，提验收前请重新审核", "draft"));
            d.append(acc);
          }
          if ((task.blockedBy || []).length) {
            const bl = el("div", "dps-callout warn");
            bl.append(el("span", "", "被阻塞，需先完成：" + (task.blockedBy || []).map((c) => { const t = B().tasks.find((x) => x.code === c); return t ? `${c}「${t.title}」` : c; }).join("、") + "；完成前不可认领。"));
            d.append(bl);
          }
          const children = taskChildren(task.id);
          const activeTask = !["done", "cancelled"].includes(task.status);
          const reopen = () => openTaskDrawer(task.id);   // 抽屉内操作后留在本页
          const hoArea = textareaEl("已完成什么 / 下一步 / 注意事项", "");
          hoArea.style.minHeight = "80px";

          // 1) 顶部统一动作条：主推进按钮 + AI 执行会话 + 审核入口 + 危险操作收进 ⋯
          const statusActs = el("div", "dps-dialog-actions");
          statusActs.style.justifyContent = "flex-start";
          const next = taskNextActions(task, { after: reopen, withHandoff: true, focusHandoff: () => hoArea.focus() });
          next.forEach((a) => statusActs.append(btn(a.label, "dps-btn-sm" + (a.cls ? " " + a.cls : ""), a.run, a.icon, a.trailIcon)));
          if (children.length && !next.length) {
            statusActs.append(el("span", "dps-muted", `父任务由子任务自动汇总（${children.filter((c) => c.status === "done").length}/${children.length} 完成）：全部完成后进入「待验收」`));
          }
          if (activeTask) {
            if (!children.length) {
              const execBtn = btn("执行会话", "dps-btn-sm ai", () => { closeDrawer(); startSession({ kind: "execute", taskCode: task.code, toast: `正在新建执行会话（${task.code}）…` }); }, "sparkles");
              execBtn.title = "在绑定工作区新建执行会话并预填 execute.md 提示词";
              statusActs.append(execBtn);
              statusActs.append(btn("审核未提交代码", "dps-btn-sm", () => { closeDrawer(); startReview(task, "working-tree"); }, "review"));
              statusActs.append(btn("按会话审核", "dps-btn-sm", () => { closeDrawer(); pickSessionsForReview(task); }, "sessions"));
            }
            const dangerItems = [
              { label: "取消任务", icon: "undo", danger: true, onClick: () => { closeDrawer(); updateTaskStatus(task, "cancelled"); } },
              {
                label: "删除任务", icon: "trash", danger: true, onClick: () => {
                  closeDrawer();
                  confirmModal("删除任务", `确认删除 ${task.code}「${task.title}」？子任务会自动上提一级。`, () => {
                    rpc("task.delete", { id: task.id }).then(() => { closeDrawer(); reloadBundle().then(renderAll); toast("已删除"); });
                  }, true, "删除");
                }
              }
            ];
            statusActs.append(el("span", "dps-spacer"));
            statusActs.append(rowMenuBtn(dangerItems, `危险操作（${task.code}）`));
          }
          if (statusActs.childNodes.length) d.append(statusActs);

          // 2) 交接记录时间线（跨设备续作的关键信息，置顶）+ 内联写交接
          d.append(el("div", "dps-sub", "交接记录"));
          const handoffs = Array.isArray(task.handoffs) ? task.handoffs.slice().reverse() : [];
          if (!handoffs.length) d.append(el("div", "dps-muted", "暂无交接记录"));
          handoffs.forEach((ho) => {
            const row = el("div", "dps-handoff");
            const hh = el("div", "dps-handoff-head");
            const user = B().users.find((u) => u.id === ho.userId);
            hh.append(el("b", "", user ? user.displayName || user.username : "用户"), el("span", "", fmtTime(ho.at)), ho.device ? el("span", "", "设备 " + ho.device) : el("span"));
            row.append(hh, el("div", "dps-handoff-body", ho.content));
            d.append(row);
          });
          d.append(fieldEl("写交接（保存后留在本页）", hoArea));
          const hoBtns = el("div", "dps-dialog-actions");
          hoBtns.append(btn("提交交接", "dps-btn-sm", () => {
            if (!hoArea.value.trim()) { toast("交接内容不能为空", true); return; }
            rpc("task.handoff", { id: task.id, content: hoArea.value })
              .then(() => { toast("交接已记录"); return reloadBundle().then(renderAll).then(reopen); })
              .catch((e) => toast(e.message, true));
          }));
          d.append(hoBtns);

          // 2.5) 审核意见（审核不通过时自动写入）+ 审核历史
          if (Array.isArray(task.reviewBlocks) && task.reviewBlocks.length) {
            d.append(el("div", "dps-sub", "审核意见（自动写入任务描述）"));
            task.reviewBlocks.slice().reverse().forEach((b) => {
              const row = el("div", "dps-handoff");
              const hh = el("div", "dps-handoff-head");
              hh.append(el("b", "", b.rev), badge(b.verdict === "passed" ? "通过" : "不通过", b.verdict === "passed" ? "st-done" : "rejected"), el("span", "", fmtTime(b.at)));
              row.append(hh, el("div", "dps-handoff-body", b.summary || ""));
              (b.findings || []).forEach((f) => row.append(el("div", "dps-handoff-body", `• [${L.sev[f.severity] || f.severity} / ${L.cat[f.category] || f.category}] ${f.title}`)));
              const rv = B().reviews.find((x) => x.code === b.rev);
              if (rv) {
                const viewRv = btn("查看审核", "dps-btn-sm", () => { closeDrawer(); state.selectedReviewId = rv.id; goTab("reviews"); }, null, "arrow");
                viewRv.style.justifySelf = "start";
                viewRv.style.marginTop = "4px";
                row.append(viewRv);
              }
              d.append(row);
            });
          }
          const history = B().reviews.filter((x) => x.taskId === task.id);
          if (history.length) {
            d.append(el("div", "dps-sub", "审核历史"));
            history.forEach((rv) => {
              const r = el("div", "dps-handoff-head");
              r.append(el("span", "dps-code", rv.code), badge(L.review[rv.status] || rv.status, rv.status), el("span", "", fmtTime(rv.finishedAt || rv.startedAt)), el("span", "dps-muted", L.reviewType[rv.type] || rv.type));
              r.append(btn("查看", "dps-btn-sm", () => { closeDrawer(); state.selectedReviewId = rv.id; goTab("reviews"); }));
              d.append(r);
            });
          }

          // 3) 子任务（行内即可推进）
          if (children.length) {
            d.append(el("div", "dps-sub", `子任务（${children.length}）· 父任务${task.autoProgress ? "自动汇总" : "手动管理"}`));
            const table = el("table", "dps-table");
            children.forEach((c) => {
              const tr = el("tr");
              const td = el("td");
              td.className = "row-click";
              const wrap = el("div", "dps-title-cell");
              wrap.append(el("span", "dps-code", c.code), el("span", "dps-name", c.title));
              td.append(wrap);
              td.addEventListener("click", () => openTaskDrawer(c.id));
              const st = el("td");
              st.append(badge(L.task[c.status] || c.status, c.status));
              const pr = el("td");
              pr.append(progressBar(c.progress));
              const act = el("td");
              const acts = el("div", "dps-actions-cell");
              taskNextActions(c, { after: reopen }).forEach((a) => acts.append(btn(a.label, "dps-btn-sm" + (a.cls ? " " + a.cls : ""), a.run, a.icon, a.trailIcon)));
              act.append(acts);
              tr.append(td, st, pr, act);
              table.append(tr);
            });
            d.append(table);
          }
          if (task.level < 3) {
            const subActs = el("div", "dps-dialog-actions");
            subActs.style.justifyContent = "flex-start";
            subActs.style.marginTop = "8px";
            if (activeTask) {
              const splitBtn = btn("拆子任务", "dps-btn-sm ai", () => { closeDrawer(); startBreakdownSession({ taskCodes: [task.code] }); }, "sparkles");
              splitBtn.title = "发起拆分会话，让 agent 按步骤拆出子任务";
              subActs.append(splitBtn);
            }
            subActs.append(btn("手动添加子任务", "dps-btn-sm", () => { closeDrawer(); taskForm(task); }, "plus"));
            subActs.append(el("span", "dps-muted", "agent 按实现步骤拆分（接口 → 库表 → 后端 → 前端 → 联调），已有子任务时只补缺"));
            d.append(subActs);
          }

          // 4) 编辑任务属性（默认折叠，不再压在交接时间线上面）
          const details = el("details", "dps-details");
          details.append(el("summary", "", "编辑任务属性：标题 / 需求 / 负责人 / 进度 / 工时 / 阶段 / 模块 / 依赖 / 类型与交付层"));
          const form = el("div", "dps-form");
          const title = inputEl("text", "", task.title);
          const detail = textareaEl("任务说明", task.detail);
          const progress = inputEl("number", "0-100", task.progress);
          const est = inputEl("number", "", task.estHours || "");
          const assignee = selectEl([{ value: "", label: "（未指定）" }, ...userOptions()], task.assigneeUserId || "");
          // 需求：只列已定稿的（拆任务门）；任务当前关联的需求即使已不在定稿态也留在选项里，避免保存时被误解除关联
          const linkableReqs = B().requirements.filter((r) => REQ_ACTIVE.includes(r.status) || r.id === task.requirementId);
          const reqSel = selectEl([{ value: "", label: "（未关联）" }, ...linkableReqs.map((r) => ({ value: r.id, label: r.code + " " + r.title + (REQ_ACTIVE.includes(r.status) ? "" : "（" + (L.req[r.status] || r.status) + "）") }))], task.requirementId || "");
          const phaseSel = selectEl([{ value: "", label: "（未指定）" }, ...B().phases.map((p) => ({ value: p.id, label: p.name }))], task.phaseId || "");
          const moduleSel = selectEl([{ value: "", label: "（未指定）" }, ...moduleTree().map(({ m, depth }) => ({ value: m.id, label: (depth ? "└ " : "") + m.name }))], task.moduleId || "");
          const kindSel = selectEl(Object.entries(L.kind).map(([value, label]) => ({ value, label })), task.kind || "feature");
          const layerSel = selectEl(Object.entries(L.layer).map(([value, label]) => ({ value, label })), task.layer || "fullstack");
          const splitReason = inputEl("text", "", task.splitReason || "");
          // 依赖：勾选必须先完成的任务（排除自身、子孙与祖先；服务端做环检测）
          const excluded = new Set([task.id]);
          let grew = true;
          while (grew) { grew = false; B().tasks.forEach((x) => { if (excluded.has(x.parentTaskId) && !excluded.has(x.id)) { excluded.add(x.id); grew = true; } }); }
          let cursor = task.parentTaskId;
          while (cursor) { excluded.add(cursor); cursor = (B().tasks.find((x) => x.id === cursor) || {}).parentTaskId; }
          const depBoxes = [];
          const depList = el("div");
          depList.style.display = "grid";
          depList.style.gap = "2px";
          B().tasks.filter((x) => !excluded.has(x.id)).forEach((x) => {
            const lab = el("label", "dps-check");
            const cb = el("input"); cb.type = "checkbox"; cb.checked = (task.dependsOn || []).includes(x.id);
            lab.append(cb, el("span", "", `${x.code} ${x.title}（${L.task[x.status] || x.status}）`));
            depList.append(lab);
            depBoxes.push({ cb, x });
          });
          const auto = el("input"); auto.type = "checkbox"; auto.checked = Boolean(task.autoProgress);
          const autoLabel = el("label", "dps-check");
          autoLabel.append(auto, el("span", "", "随子任务自动汇总进度/状态"));
          const r1 = el("div", "dps-form-row");
          r1.append(fieldEl("标题", title), fieldEl("负责人", assignee));
          const r2 = el("div", "dps-form-row");
          r2.append(fieldEl("进度（叶子任务）", progress), fieldEl("预估工时（h）", est));
          const r3 = el("div", "dps-form-row");
          r3.append(fieldEl("阶段", phaseSel), fieldEl("模块", moduleSel));
          const r4 = el("div", "dps-form-row");
          r4.append(fieldEl("类型", kindSel), fieldEl("交付层", layerSel));
          form.append(r1, fieldEl("需求（手动添加的任务可在这里挂到已定稿需求）", reqSel), r2, r3, r4, fieldEl("按层拆分原因（可选）", splitReason), fieldEl("依赖（必须先完成的任务；保存时检测环）", depList), fieldEl("任务说明", detail), autoLabel);
          details.append(form);
          const saveActs = el("div", "dps-dialog-actions");
          saveActs.append(btn("保存修改", "primary", () => {
            rpc("task.update", {
              id: task.id,
              patch: {
                title: title.value, detail: detail.value,
                progress: progress.value === "" ? undefined : Number(progress.value),
                estHours: est.value === "" ? null : Number(est.value),
                assigneeUserId: assignee.value || null,
                requirementId: reqSel.value || null,
                phaseId: phaseSel.value || null,
                moduleId: moduleSel.value || null,
                kind: kindSel.value, layer: layerSel.value, splitReason: splitReason.value || null,
                dependsOn: depBoxes.filter((b) => b.cb.checked).map((b) => b.x.id),
                autoProgress: auto.checked
              }
            }).then(() => { toast("已保存"); return reloadBundle().then(renderAll).then(reopen); })
              .catch((e) => toast(e.message, true));
          }));
          saveActs.append(btn("删除任务", "danger", () => {
            confirmModal("删除任务", `确认删除 ${task.code}「${task.title}」？子任务会自动上提一级。`, () => {
              rpc("task.delete", { id: task.id }).then(() => { closeDrawer(); reloadBundle().then(renderAll); toast("已删除"); });
            }, true);
          }));
          details.append(saveActs);
          d.append(details);
        }, true);
      }

      // ---- Tab：④ 审核验收（先落库 → agent 分析 → 自动联动；验收 / 打回 / 忽略 / 采纳规范为人的动作） ----
      function renderReviews(container) {
        const reviews = B().reviews || [];
        const selected = reviews.find((r) => r.id === state.selectedReviewId) || reviews[0] || null;
        const card = el("div", "dps-card");
        const head = el("div", "dps-card-head");
        head.append(el("h3", "", "审核记录"), el("small", "", "先落库再由 agent 分析，结论自动写回任务状态与描述；最终验收通过由人确认"));
        const acts = el("div", "dps-actions-cell");
        acts.append(btn("按会话记录审核", "dps-btn-sm", () => pickSessionsForReview(null), "sessions"));
        acts.append(btn("审核未提交代码", "primary dps-btn-sm", () => pickTaskForReview("选择要审核的任务（当前未提交代码）", (t) => startReview(t, "working-tree")), "review"));
        head.append(acts);
        card.append(head);
        if (!reviews.length) {
          const empty = el("div", "dps-empty");
          empty.append(
            el("strong", "", "还没有审核记录"),
            el("div", "", "可在任务行「审核」或点右上角发起审核，落库后一键启动审核会话让 agent 分析。")
          );
          const cta = el("div", "dps-empty-cta");
          cta.append(btn("前往任务执行", "dps-btn-sm", () => goTab("tasks"), null, "arrow"));
          empty.append(cta);
          card.append(empty);
        } else {
          const table = el("table", "dps-table");
          const thead = el("thead");
          const hr = el("tr");
          ["编号", "类型", "对象", "模式", "状态", "问题", "符合度", "时间", "操作"].forEach((x) => hr.append(el("th", "", x)));
          thead.append(hr);
          table.append(thead);
          const tbody = el("tbody");
          reviews.forEach((rv) => {
            const isSel = selected && selected.id === rv.id;
            const tr = el("tr", "row-click" + (isSel ? " row-active" : ""));
            tr.addEventListener("click", () => { state.selectedReviewId = rv.id; renderAll(); });
            tr.append(el("td", "", rv.code), el("td", "", L.reviewType[rv.type] || rv.type), el("td", "", rv.taskCode ? `${rv.taskCode} ${rv.taskTitle || ""}` : "-"));
            const mTd = el("td"); mTd.append(badge(L.mode[rv.mode] || rv.mode || "-", "mode-" + (rv.mode || "fix"))); tr.append(mTd);
            const stTd = el("td"); stTd.append(badge(rv.stale ? "已过期" : (L.review[rv.status] || rv.status), rv.stale ? "stale" : rv.status)); tr.append(stTd);
            const major = (rv.findings || []).filter((f) => ["blocker", "major"].includes(f.severity)).length;
            tr.append(el("td", "", ["requested", "running"].includes(rv.status) && !rv.stale ? "-" : (major ? `${major} 主要` : "0 主要")));
            tr.append(el("td", "", rv.conformance ? (L.conformance[rv.conformance] || rv.conformance) : "-"));
            tr.append(el("td", "dps-nowrap", fmtTime(rv.finishedAt || rv.startedAt)));
            const actTd = el("td");
            const rvTask = B().tasks.find((t) => t.id === rv.taskId);
            const rvActs = el("div", "dps-actions-cell");
            if (["requested", "running"].includes(rv.status) && !rv.stale) {
              const goAi = btn("发起审核会话", "dps-btn-sm ai", (e) => {
                if (e && e.stopPropagation) e.stopPropagation();
                startSession({ kind: "review", reviewCode: rv.code, taskCode: rv.taskCode || "", toast: `正在新建审核会话（${rv.code}）…` });
              }, "sparkles");
              goAi.title = "新建审核会话并预填提示词，交给 agent 分析改动";
              rvActs.append(goAi);
            } else if (rv.status === "passed" && rvTask && rvTask.status === "review") {
              rvActs.append(btn("去验收", "dps-btn-sm accept", () => { state.selectedReviewId = rv.id; renderAll(); }, "check"));
            } else {
              rvActs.append(btn(isSel ? "查看中" : "查看", "dps-btn-sm", () => { state.selectedReviewId = rv.id; renderAll(); }));
            }
            actTd.append(rvActs);
            tr.append(actTd);
            tbody.append(tr);
          });
          table.append(tbody);
          card.append(table);
        }
        container.append(card);
        if (selected) container.append(reviewDetail(selected));
      }
      function reviewDetail(rv) {
        const card = el("div", "dps-card");
        const head = el("div", "dps-card-head");
        head.append(el("h3", "", `${rv.code} · ${L.reviewType[rv.type] || rv.type}`), el("small", "", `对象 ${rv.taskCode ? `${rv.taskCode}「${rv.taskTitle || ""}」` : "-"} · 模式 ${L.mode[rv.mode] || "-"} · 发起 ${fmtTime(rv.startedAt)}${rv.finishedAt ? " · 完成 " + fmtTime(rv.finishedAt) : ""} · 发起方 ${rv.createdBy === "agent" ? "agent" : "人"}`));
        card.append(head);
        const st = el("div", "dps-meta-line");
        st.append(badge(rv.stale ? "已过期" : (L.review[rv.status] || rv.status), rv.stale ? "stale" : rv.status));
        if (rv.conformance) st.append(el("span", "", "符合度："), badge(L.conformance[rv.conformance] || rv.conformance, rv.conformance === "yes" ? "st-done" : rv.conformance === "no" ? "rejected" : "draft"));
        if (["requested", "running"].includes(rv.status) && !rv.stale) st.append(el("span", "dps-muted", "等待 agent 分析（/pm review " + rv.code + "）"));
        card.append(st);
        // 变更集快照（Host 侧只读 git：HEAD / 文件 / +/- / diff 哈希）
        const cs = rv.changeSet || {};
        const box = el("div", "dps-handoff");
        const hd = el("div", "dps-handoff-head");
        hd.append(el("b", "", "变更集快照"));
        if (cs.available) hd.append(el("span", "dps-code", "HEAD " + cs.head), el("span", "dps-code", "diff " + cs.diffHash), el("span", "", cs.stat || ""));
        else hd.append(el("span", "dps-muted", cs.error || "不可用"));
        box.append(hd);
        if (cs.available && (cs.files || []).length) {
          const fl = el("div", "dps-files");
          cs.files.forEach((f) => {
            const s = el("span", "dps-file", `${f.status} ${f.path} `);
            const add = el("b", "", "+" + f.add); const del = el("i", "", " −" + f.del);
            s.append(add, del);
            fl.append(s);
          });
          box.append(fl);
        }
        card.append(box);
        const copyCmdBtn = () => btn("复制 /pm 指令", "dps-btn-sm", () => {
          const text = `/pm review ${rv.code}`;
          if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast("已复制：" + text)).catch(() => toast(text));
          else toast(text);
        });
        if (["requested", "running"].includes(rv.status) && !rv.stale) {
          const rvActs = el("div", "dps-dialog-actions");
          rvActs.style.justifyContent = "flex-start";
          rvActs.style.marginTop = "10px";
          const goAi = btn("发起审核会话", "ai", () => startSession({ kind: "review", reviewCode: rv.code, taskCode: rv.taskCode || "", toast: `正在新建审核会话（${rv.code}）…` }), "sparkles");
          goAi.title = "在绑定工作区新建审核会话并预填 review.md 提示词";
          rvActs.append(goAi, copyCmdBtn(), el("span", "dps-muted", "发送后 agent 会按五维清单分析并自动写回结论"));
          card.append(rvActs);
          return card;
        }
        if (rv.summary) {
          const s = el("div", "dps-callout " + (rv.status === "passed" ? "ok" : "warn"));
          s.append(el("b", "", rv.status === "passed" ? "审核通过：任务进入 / 保持待验收，等待你验收" : "审核不通过：任务已自动打回进行中，审核意见已写入任务描述"));
          s.append(el("div", "", rv.summary));
          card.append(s);
        }
        // 五维审核结果
        const findings = rv.findings || [];
        card.append(el("div", "dps-sub", "五维审核结果" + (findings.length ? "" : "（报告未包含 findings）")));
        DIMS.forEach(([dim, label]) => {
          const fs = findings.filter((f) => dimOf(f.category) === dim);
          const row = el("div", "dps-finding");
          row.append(el("div", "", fs.length ? String(fs.length) : "✓"), el("div", "dps-f-title", label));
          const rt = el("div");
          fs.forEach((f) => rt.append(findingRow(rv, f)));
          if (!fs.length) rt.append(el("div", "dps-f-detail", "未发现问题"));
          row.append(rt);
          card.append(row);
        });
        // 会话要求逐条核对（按会话审核）
        if ((rv.expectations || []).length) {
          card.append(el("div", "dps-sub", "会话要求逐条核对"));
          const table = el("table", "dps-table");
          const hr = el("tr");
          ["要求", "来源", "状态", "证据 / 说明"].forEach((x) => hr.append(el("th", "", x)));
          table.append(hr);
          rv.expectations.forEach((e) => {
            const tr = el("tr");
            tr.append(el("td", "", e.text));
            const src = e.source || {};
            const s = B().sessions.find((x) => x.sessionId === src.sessionId);
            tr.append(el("td", "", s ? `${s.title} · ${src.role === "assistant" ? "助手" : "用户"}` : (src.sessionId || "-")));
            const stTd = el("td"); stTd.append(badge(L.exp[e.status] || e.status, e.status === "met" ? "st-done" : e.status === "unmet" ? "rejected" : "draft")); tr.append(stTd);
            tr.append(el("td", "", e.evidence || "-"));
            table.append(tr);
          });
          card.append(table);
        }
        // 规范沉淀建议
        if ((rv.specSuggestions || []).length) {
          card.append(el("div", "dps-sub", "规范沉淀建议（避免重复问题）"));
          rv.specSuggestions.forEach((sg, i) => {
            const row = el("div", "dps-handoff");
            const h = el("div", "dps-handoff-head");
            h.append(el("b", "", sg.title), badge(L.specCat[sg.category] || sg.category));
            h.append(sg.applied ? badge("已采纳", "st-done") : btn("采纳为规范", "dps-btn-sm accept", () => decide(rv, "apply_spec", { suggestionIndex: i }), "check"));
            row.append(h, el("div", "dps-handoff-body", sg.content));
            card.append(row);
          });
        }
        // 裁决记录
        if ((rv.decisions || []).length) {
          card.append(el("div", "dps-sub", "裁决记录"));
          rv.decisions.forEach((x) => {
            const r = el("div", "dps-handoff-head");
            r.append(el("b", "", x.by), el("span", "", fmtTime(x.at)), el("span", "", ({ accept: "验收通过", reject: "打回", ignore: "忽略意见", apply_spec: "采纳规范建议", close: "关闭" }[x.action] || x.action) + (x.note ? "：" + x.note : "")));
            card.append(r);
          });
        }
        // 人的动作：绿色验收通过 / 谨慎打回 / 关闭 / 复制指令
        const task = B().tasks.find((t) => t.id === rv.taskId);
        const actions = el("div", "dps-dialog-actions");
        actions.style.marginTop = "10px";
        if (rv.status === "passed" && task && task.status === "review") {
          actions.append(btn("验收通过（任务 → 已完成）", "accept", () => decide(rv, "accept"), "check"));
        }
        if (rv.status === "passed") {
          actions.append(btn("打回（任务 → 进行中）", "warn", () => formModal({
            title: `打回 ${task ? task.code : ""}`,
            submitLabel: "确认打回",
            submitCls: "danger-solid",
            fields: [{ key: "note", label: "打回意见（写入任务交接）", type: "textarea" }],
            onSubmit: (v) => rpc("review.decide", { id: rv.id, action: "reject", note: v.note }).then((res) => { toast("已打回，任务回到进行中"); state.selectedReviewId = rv.id; return reloadBundle().then(renderAll).then(() => afterTaskMutation(res)); })
          }), "undo"));
        }
        if (rv.status !== "closed") actions.append(btn("关闭审核记录", "", () => decide(rv, "close")));
        actions.append(btn("复制 /pm 指令", "", () => {
          const text = `/pm review ${rv.code}`;
          if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast("已复制：" + text)).catch(() => toast(text));
          else toast(text);
        }));
        card.append(actions);
        return card;
      }
      function findingRow(rv, f) {
        const row = el("div", "dps-handoff");
        const hd = el("div", "dps-handoff-head");
        hd.append(badge(L.sev[f.severity] || f.severity, "sev-" + (f.severity || "minor")), badge(L.cat[f.category] || f.category));
        if (f.file) hd.append(el("span", "dps-code", f.file + (f.line ? ":" + f.line : "")));
        hd.append(el("span", "", ({ open: "待处理", fixed: "已修复", ignored: "已忽略", applied: "已沉淀" })[f.state || "open"] || f.state));
        hd.append(el("span", "dps-spacer"));
        if (!f.state || f.state === "open") hd.append(btn("忽略", "dps-btn-sm", () => decide(rv, "ignore", { findingId: f.id })));
        row.append(hd);
        const body = el("div");
        body.append(el("div", "dps-f-title", f.title));
        if (f.detail) body.append(el("div", "dps-f-detail", f.detail));
        if (f.suggestion) body.append(el("div", "dps-f-sug", "建议：" + f.suggestion));
        row.append(body);
        return row;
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
      // 按会话记录审核：多选已关联会话 → 选任务 → 落库（agent 用 pm_session_read 读取内容逐条核对）
      function pickSessionsForReview(task) {
        const sessions = B().sessions || [];
        if (!sessions.length) { toast("还没有关联会话：先在「会话」页关联", true); return; }
        openDrawer((d) => {
          d.classList.add("wide");
          d.append(el("h3", "", "按会话记录审核：选择会话" + (task ? ` → ${task.code}` : "")));
          d.append(el("div", "dps-muted", "agent 会读取所选会话内容，抽取「要求清单」逐条核对改动是否符合；未关联的会话可在「会话」页先关联。"));
          const boxes = [];
          sessions.forEach((s) => {
            const row = el("label", "dps-check dps-check-row");
            const cb = el("input"); cb.type = "checkbox"; cb.checked = state.selectedSessions.includes(s.sessionId);
            row.append(cb, badge(L.mode[s.mode] || "未记录", s.mode ? "mode-" + s.mode : ""), el("span", "dps-check-text", s.title), el("span", "dps-muted", `${(s.expectations || []).length} 条要求`));
            boxes.push({ cb, s });
            d.append(row);
          });
          const actions = el("div", "dps-dialog-actions");
          actions.append(btn("取消", "", closeDrawer));
          actions.append(btn(task ? "发起审核" : "下一步：选择任务", "primary", () => {
            const sel = boxes.filter((b) => b.cb.checked).map((b) => b.s.sessionId);
            if (!sel.length) { toast("请至少选择一个会话", true); return; }
            state.selectedSessions = sel;
            closeDrawer();
            if (task) startReview(task, "sessions", sel);
            else pickTaskForReview(`选择要审核的任务（对照所选 ${sel.length} 个会话）`, (t) => startReview(t, "sessions", sel));
          }));
          d.append(actions);
        });
      }

      // ---- Tab：会话（项目 ↔ DSH 会话记录） ----
      function renderSessions(container) {
        const card = el("div", "dps-card");
        const head = el("div", "dps-card-head");
        head.append(el("h3", "", "关联会话记录"), el("small", "", "勾选会话可发起「按会话审核」；模式（设计 / 修复）可点击徽标切换"));
        const headActs = el("div", "dps-actions-cell");
        const reviewSelBtn = btn("按所选会话审核", "dps-btn-sm", () => {
          if (!state.selectedSessions.length) return;
          pickTaskForReview(`选择要审核的任务（对照所选 ${state.selectedSessions.length} 个会话）`, (t) => startReview(t, "sessions", state.selectedSessions.slice()));
        }, "review");
        const syncReviewSelBtn = () => {
          const n = state.selectedSessions.length;
          reviewSelBtn.disabled = n === 0;
          reviewSelBtn.className = "dps-btn dps-btn-sm" + (n ? " primary" : "");
          reviewSelBtn.title = n ? `按已勾选的 ${n} 个会话核对改动` : "先勾选下方会话记录";
          const span = reviewSelBtn.querySelector("span");
          if (span) span.textContent = n ? `按所选会话审核 (${n})` : "按所选会话审核";
        };
        syncReviewSelBtn();
        headActs.append(reviewSelBtn);
        const generic = btn("新建会话", "ai dps-btn-sm", () => startSession({ kind: "custom", toast: "正在新建会话…" }), "sparkles");
        generic.title = "按项目上下文新建会话：agent 先 pm_get_context，再按你的诉求工作";
        headActs.append(generic);
        head.append(headActs);
        card.append(head);
        const sessions = B().sessions || [];
        if (!sessions.length) {
          const empty = el("div", "dps-empty");
          empty.append(el("strong", "", "还没有关联会话"),
            el("div", "", "可在文档 / 任务 / 审核页一键发起会话，或在对话中由 agent 自动登记，也可从下方本机工作区最近会话中关联。"));
          const cta = el("div", "dps-empty-cta");
          cta.append(btn("新建会话", "dps-btn-sm", () => startSession({ kind: "custom", toast: "正在新建会话…" }), "sparkles"));
          empty.append(cta);
          card.append(empty);
        }
        sessions.forEach((s) => {
          const row = el("div", "dps-handoff");
          row.style.marginBottom = "8px";
          const headRow = el("div", "dps-handoff-head");
          // 多选（按会话审核）+ 模式徽标（点击切换）
          const sel = el("input"); sel.type = "checkbox"; sel.checked = state.selectedSessions.includes(s.sessionId);
          sel.title = "勾选后可「按所选会话审核」";
          sel.addEventListener("change", () => {
            if (sel.checked) { if (!state.selectedSessions.includes(s.sessionId)) state.selectedSessions.push(s.sessionId); }
            else state.selectedSessions = state.selectedSessions.filter((x) => x !== s.sessionId);
            syncReviewSelBtn();
          });
          headRow.append(sel);
          headRow.append(el("b", "", s.title));
          const modeBadge = badge(L.mode[s.mode] || "模式未记录", s.mode ? "mode-" + s.mode : "");
          modeBadge.title = "点击切换设计 / 修复模式";
          modeBadge.style.cursor = "pointer";
          modeBadge.addEventListener("click", () => rpc("session.mode", { sessionId: s.sessionId, projectId: B().project.id, mode: s.mode === "design" ? "fix" : "design", title: s.title }).then((d) => { toast(`会话「${s.title}」模式 → ${L.mode[d.session.mode]}`); reloadBundle().then(renderAll); }).catch((e) => toast(e.message, true)));
          headRow.append(modeBadge);
          headRow.append(el("span", "", fmtTime(s.linkedAt)));
          if (s.deviceName) headRow.append(el("span", "", "设备 " + s.deviceName));
          const sid = el("span", "dps-code", String(s.sessionId).slice(0, 18) + (String(s.sessionId).length > 18 ? "…" : ""));
          sid.title = s.sessionId + "（点击复制完整 id）";
          sid.style.cursor = "pointer";
          sid.addEventListener("click", () => {
            navigator.clipboard?.writeText(String(s.sessionId)).then(() => toast("会话 id 已复制")).catch(() => {});
          });
          headRow.append(sid);
          headRow.append(el("span", "dps-spacer"));
          headRow.append(rowMenuBtn([
            {
              label: "移除关联", icon: "trash", danger: true, onClick: () => {
                confirmModal("移除会话记录", `确认移除「${s.title}」？只移除关联，不影响会话本身。`, () => {
                  rpc("session.unlink", { id: s.id }).then(() => { closeDrawer(); reloadBundle().then(renderAll); toast("已移除"); });
                }, true, "移除");
              }
            }
          ], `更多操作（${s.title}）`));
          row.append(headRow);
          const body = el("div", "dps-doc-view");
          body.innerHTML = s.summary ? mdToHtml(s.summary) : "";
          row.append(body);
          if (s.decisions) {
            row.append(el("div", "dps-sub", "关键决策"));
            const d = el("div", "dps-doc-view");
            d.innerHTML = mdToHtml(s.decisions);
            row.append(d);
          }
          if (s.outputs) {
            row.append(el("div", "dps-sub", "产出 / 下一步"));
            const o = el("div", "dps-doc-view");
            o.innerHTML = mdToHtml(s.outputs);
            row.append(o);
          }
          // 要求清单（按会话审核的依据）+ 关联审核
          if (Array.isArray(s.expectations) && s.expectations.length) {
            const ex = el("div", "dps-meta-line");
            ex.append(el("span", "", "要求清单："));
            s.expectations.forEach((x) => ex.append(el("span", "dps-tag", x)));
            row.append(ex);
          }
          if (Array.isArray(s.reviewRefs) && s.reviewRefs.length) {
            const rr = el("div", "dps-meta-line");
            rr.append(el("span", "", "关联审核："));
            s.reviewRefs.forEach((code) => {
              const b = badge(code, "confirmed");
              b.style.cursor = "pointer";
              b.addEventListener("click", () => { const rv = (B().reviews || []).find((x) => x.code === code); if (rv) { state.selectedReviewId = rv.id; goTab("reviews"); } });
              rr.append(b);
            });
            row.append(rr);
          }
          if (Array.isArray(s.refs) && s.refs.length) {
            const refs = el("div", "dps-meta-line");
            refs.append(el("span", "", "引用："));
            s.refs.forEach((code) => {
              const b = el("span", "dps-xref", code);
              b.setAttribute("data-code", code);
              refs.append(b);
            });
            row.append(refs);
          }
          card.append(row);
        });
        container.append(card);

        // 本机工作区最近会话（未关联的弱关联列表，异步填充）
        const binding = state.bindings.find((b) => b.projectId === B().project.id && b.deviceName === state.deviceName);
        const wsCard = el("div", "dps-card");
        const wsHead = el("div", "dps-card-head");
        wsHead.append(el("h3", "", "本机工作区最近会话"), el("small", "", "未关联的会话点「关联纪要」登记为项目的会话记录"));
        wsCard.append(wsHead);
        const wsBody = el("div", "");
        wsBody.textContent = "加载中…";
        wsCard.append(wsBody);
        container.append(wsCard);
        if (!binding) {
          wsBody.textContent = "该项目尚未绑定本机工作区（⋯ 菜单可绑定），无法列出工作区会话。";
          return;
        }
        rpc("workspace.sessions", { dshWorkspaceName: binding.dshWorkspaceName }).then((data) => {
          wsBody.textContent = "";
          if (!data.available) { wsBody.append(el("div", "dps-empty", data.hint || "会话查询服务不可用")); return; }
          if (!data.sessions.length) { wsBody.append(el("div", "dps-empty", "该工作区下暂无最近会话")); return; }
          const linked = new Set(sessions.map((s) => s.sessionId));
          data.sessions.forEach((ws) => {
            const row = el("div", "dps-handoff");
            row.style.marginBottom = "6px";
            const headRow = el("div", "dps-handoff-head");
            headRow.append(el("b", "", ws.title));
            headRow.append(el("span", "", fmtTime(ws.createdAt)));
            headRow.append(el("span", "dps-spacer"));
            if (linked.has(ws.id)) headRow.append(el("span", "dps-badge st-done", "已关联"));
            else headRow.append(btn("关联纪要", "dps-btn-sm", () => linkOneSession(ws)));
            row.append(headRow);
            wsBody.append(row);
          });
        }).catch((e) => { wsBody.textContent = ""; wsBody.append(el("div", "dps-empty", e.message)); });
        bindXref(container);
      }

      function linkOneSession(ws) {
        formModal({
          title: `关联会话「${ws.title.slice(0, 30)}」`,
          submitLabel: "保存纪要",
          fields: [
            { key: "title", label: "纪要标题", type: "text", value: ws.title.slice(0, 60) },
            { key: "mode", label: "会话模式（设计 / 规划 = design；修复 / 迭代 = fix）", type: "select", options: [{ value: "", label: "（未记录）" }, { value: "design", label: "设计 design" }, { value: "fix", label: "修复 fix" }], value: "" },
            { key: "summary", label: "会话纪要（讨论了什么/结论；支持 [[REQ-001]] 引用）", type: "textarea" },
            { key: "decisions", label: "关键决策（可选）", type: "textarea" },
            { key: "outputs", label: "产出 / 下一步（可选）", type: "textarea" },
            { key: "expectations", label: "要求清单（每行一条；按会话审核时作为核对依据）", type: "textarea", placeholder: "列表默认 20 条/页\n取消订单需填写原因" }
          ],
          onSubmit: (v) => rpc("session.link", {
            projectId: B().project.id, sessionId: ws.id, deviceName: state.deviceName,
            title: v.title, summary: v.summary, decisions: v.decisions, outputs: v.outputs,
            mode: v.mode || undefined,
            expectations: String(v.expectations || "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean)
          })
            .then(() => { toast("会话已关联"); reloadBundle().then(renderAll); })
        });
      }

      // ---- Tab：规范 ----
      function renderSpecs(container) {
        const card = el("div", "dps-card");
        const head = el("div", "dps-card-head");
        head.append(el("h3", "", "项目规范"), el("small", "", "执行与审核前必读；修改必填原因并留版，审核发现可一键沉淀为规范"));
        head.append(btn("新建规范", "primary dps-btn-sm", () => specForm(null), "plus"));
        card.append(head);
        if (!B().specs.length) {
          card.append(el("div", "dps-empty", "还没有规范条目。把编码规范 / 接口约定 / 提交规范 / 踩坑记录拆成条目录入，跨设备保持一致。"));
          container.append(card);
          return;
        }
        const groups = {};
        B().specs.forEach((s) => { (groups[s.category] = groups[s.category] || []).push(s); });
        Object.keys(L.specCat).forEach((category) => {
          const list = groups[category];
          if (!list) return;
          card.append(el("div", "dps-sub", (L.specCat[category] || category) + `（${list.length}）`));
          const table = el("table", "dps-table");
          list.forEach((s) => {
            const tr = el("tr");
            const td = el("td");
            const wrap = el("div", "dps-title-cell");
            wrap.append(el("span", "dps-name", s.title));
            const lastRev = Array.isArray(s.revisions) && s.revisions.length ? s.revisions[s.revisions.length - 1] : null;
            if (lastRev) wrap.append(badge(L.specSrc[lastRev.source] || "人工", lastRev && lastRev.source === "review" ? "rejected" : ""), el("span", "dps-muted", `v${(s.revisions || []).length} · ${fmtTime(lastRev.at)}`));
            wrap.append(el("span", "dps-muted", (s.content || "").slice(0, 80) + ((s.content || "").length > 80 ? "…" : "")));
            if (!s.enabled) wrap.append(badge("停用", "st-cancelled"));
            td.append(wrap);
            td.className = "row-click";
            td.addEventListener("click", () => specForm(s));
            tr.append(td);
            const actTd = el("td");
            const acts = el("div", "dps-actions-cell");
            acts.append(btn("编辑", "dps-btn-sm", () => specForm(s), "edit"));
            acts.append(rowMenuBtn([
              { label: "版本历史", icon: "history", onClick: () => specHistory(s) },
              {
                label: s.enabled ? "停用" : "启用", icon: "check", onClick: () => {
                  rpc("spec.update", { id: s.id, patch: { enabled: !s.enabled } })
                    .then(() => { toast(s.enabled ? "已停用" : "已启用"); reloadBundle().then(renderAll); })
                    .catch((e) => toast(e.message, true));
                }
              },
              { sep: true },
              {
                label: "删除", icon: "trash", danger: true, onClick: () => {
                  confirmModal("删除规范条目", `确认删除「${s.title}」？`, () => {
                    rpc("spec.delete", { id: s.id }).then(() => { closeDrawer(); reloadBundle().then(renderAll); toast("已删除"); });
                  }, true, "删除");
                }
              }
            ], `更多操作（${s.title}）`));
            actTd.append(acts);
            tr.append(actTd);
            table.append(tr);
          });
          card.append(table);
        });
        container.append(card);
      }

      function specForm(spec) {
        formModal({
          title: spec ? `规范条目「${spec.title}」` : "新建规范条目",
          fields: [
            { key: "title", label: "标题", type: "text", value: spec ? spec.title : "" },
            { key: "category", label: "分类", type: "select", options: Object.entries(L.specCat).map(([value, label]) => ({ value, label })), value: spec ? spec.category : "coding-style" },
            { key: "enabled", label: "启用（执行 / 审核时读取）", type: "checkbox", value: spec ? spec.enabled : true },
            { key: "content", label: "内容（Markdown）", type: "textarea", value: spec ? spec.content : "" },
            ...(spec ? [{ key: "reason", label: "修改原因（必填，留版用；内容有变化时不填将无法保存）", type: "text", value: "" }] : [])
          ],
          onSubmit: (v) => (spec
            ? rpc("spec.update", { id: spec.id, patch: { title: v.title, category: v.category, enabled: v.enabled, content: v.content, reason: v.reason, source: "manual" } })
            : rpc("spec.create", { projectId: B().project.id, title: v.title, category: v.category, enabled: v.enabled, content: v.content, source: "manual" })
          ).then(() => { toast(spec ? "已保存并留版" : "已新建"); reloadBundle().then(renderAll); })
        });
      }
      // 规范版本历史：每版含原因与来源，可回滚（回滚本身也留版）
      function specHistory(spec) {
        rpc("spec.revisions", { id: spec.id }).then((data) => {
          openDrawer((d) => {
            d.append(el("h3", "", `「${spec.title}」版本历史`), el("div", "dps-muted", "每次修改留一版，记录原因与来源；回滚会先留版再恢复。"));
            data.revisions.forEach((r, idx) => {
              const originalIndex = data.revisions.length - 1 - idx;
              const row = el("div", "dps-handoff");
              const hd = el("div", "dps-handoff-head");
              hd.append(el("b", "", "r" + (originalIndex + 1)), el("span", "", fmtTime(r.at)), badge(L.specSrc[r.source] || r.source, r.source === "review" ? "rejected" : ""), el("span", "", "原因：" + (r.reason || "-")));
              row.append(hd, el("div", "dps-handoff-body", (r.content || "").slice(0, 160) + ((r.content || "").length > 160 ? "…" : "")));
              if (idx > 0) {
                row.append(btn("回滚到此版", "dps-btn-sm", () => {
                  confirmModal("回滚规范", `确认把「${spec.title}」回滚到 r${originalIndex + 1}？当前内容会先留版。`, () => {
                    closeDrawer();
                    rpc("spec.rollback", { id: spec.id, index: originalIndex }).then(() => { toast("已回滚"); reloadBundle().then(renderAll); }).catch((e) => toast(e.message, true));
                  });
                }));
              }
              d.append(row);
            });
            d.append(btn("关闭", "", closeDrawer));
          });
        }).catch((e) => toast(e.message, true));
      }

      // ---- Tab：动态 ----
      function renderActivity(container) {
        const card = el("div", "dps-card");
        const actHead = el("div", "dps-card-head");
        actHead.append(el("h3", "", "全部动态"));
        card.append(actHead);
        const list = el("div", "dps-activity");
        if (!B().activity.length) list.append(el("div", "dps-empty", "暂无动态"));
        B().activity.forEach((a) => {
          const row = el("div", "dps-act");
          row.append(el("time", "", fmtTime(a.at)), el("span", "", a.summary));
          list.append(row);
        });
        card.append(list);
        container.append(card);
      }

      // ---- 渲染 ----
      const disposers = [];
      function renderAll() {
        closePopMenu();
        if (!headEl || !mainEl) return;
        headEl.textContent = "";
        headEl.append(buildHead());
        mainEl.textContent = "";
        const section = el("div", "dps-section");
        if (state.bundle) renderProjectDetail(section);
        else renderProjectList(section);
        mainEl.append(section);
      }
      function renderMain() {
        closePopMenu();
        if (!mainEl) return;
        mainEl.textContent = "";
        const section = el("div", "dps-section");
        if (state.bundle) renderProjectDetail(section);
        else renderProjectList(section);
        mainEl.append(section);
      }

      function build() {
        root = el("div", "dps-root");
        root.id = ROOT_ID;
        const shell = el("div", "dps-shell");
        headEl = el("div");
        mainEl = el("main", "dps-main");
        drawer = el("div", "dps-drawer dps-hidden");
        toastWrap = el("div", "dps-toast-wrap");
        popMenuEl = el("div", "dps-pop-menu dps-hidden");
        popMenuAnchor = null;
        shell.append(headEl, mainEl, drawer, toastWrap);
        root.append(shell, popMenuEl);
        const onDocClick = () => closePopMenu();
        const onDocKey = (e) => { if (e.key === "Escape") closePopMenu(); };
        const onMainScroll = () => closePopMenu();
        document.addEventListener("click", onDocClick);
        document.addEventListener("keydown", onDocKey);
        mainEl.addEventListener("scroll", onMainScroll, { passive: true });
        disposers.push(() => {
          document.removeEventListener("click", onDocClick);
          document.removeEventListener("keydown", onDocKey);
          mainEl.removeEventListener("scroll", onMainScroll);
        });
      }

      function mount(container) {
        build();
        (container || document.body).append(root);
        renderAll();
        refreshAll().then(() => {
          const last = Number(lsGet(LS_PROJECT));
          if (last && !state.bundle && state.projects.some((p) => p.id === last)) {
            run(openProject(last, { restore: true }), mainEl).then(renderAll).catch(() => { goToList(); });
          }
        });
      }
      function dispose() {
        closePopMenu();
        disposers.splice(0).forEach((fn) => fn());
        if (root) root.remove();
        root = null;
        popMenuEl = null;
        popMenuAnchor = null;
      }

      return { mount, dispose };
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
      const canRender = Boolean(React && typeof React.createElement === "function");
      if (!canRender) {
        const previewHost = el("div", "dps-preview-host");
        document.body.append(previewHost);
        const previewWorkspace = createWorkspace(() => previewHost.remove());
        previewWorkspace.mount(previewHost);
        ctx.effect(() => () => {
          previewWorkspace.dispose();
          previewHost.remove();
          if (!existingStyle) style.remove();
        }, "dsh-project-sync: standalone preview");
        return;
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
            label: () => "项目工作台"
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
          title: () => "项目工作台",
          description: () => "跨设备项目管理工作台",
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
