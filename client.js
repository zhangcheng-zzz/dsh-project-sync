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
      // 主题变量：中性灰阶 + 单一强调色；语义色只用于状态徽标、待处理提示与危险操作
      ":root{color-scheme:light;--dps-bg:#f6f7f9;--dps-panel:#fff;--dps-panel2:#f6f7f9;--dps-field:#fff;--dps-hover:#f1f3f6;--dps-tag:#eef0f3;--dps-text:#1b2130;--dps-muted:#6a7383;--dps-faint:#98a1b0;--dps-line:#e6e8ec;--dps-line-strong:#d5d9e0;--dps-brand:#4f46e5;--dps-brand-solid:#4f46e5;--dps-brand-weak:#eef0fe;--dps-ok:#17754c;--dps-ok-solid:#15803d;--dps-ok-weak:#e9f6ef;--dps-warn:#8a4f00;--dps-warn-weak:#fdf3e2;--dps-danger:#c73e37;--dps-danger-solid:#c73e37;--dps-danger-weak:#fdeceb;--dps-info:#1f6fb2;--dps-info-weak:#e9f2fa;--dps-shadow:0 12px 32px rgba(15,23,42,.14),0 2px 6px rgba(15,23,42,.06)}",
      "@media(prefers-color-scheme:dark){:root{color-scheme:dark;--dps-bg:#13161b;--dps-panel:#1a1e25;--dps-panel2:#1f242c;--dps-field:#1f242c;--dps-hover:#262c35;--dps-tag:#262c35;--dps-text:#e7ebf1;--dps-muted:#8e99aa;--dps-faint:#6c7686;--dps-line:#2a303a;--dps-line-strong:#3a424e;--dps-brand:#a5b4fc;--dps-brand-solid:#4f46e5;--dps-brand-weak:rgba(165,180,252,.14);--dps-ok:#53c896;--dps-ok-solid:#15803d;--dps-ok-weak:rgba(83,200,150,.14);--dps-warn:#e5ab52;--dps-warn-weak:rgba(232,163,61,.15);--dps-danger:#ef8377;--dps-danger-solid:#c73e37;--dps-danger-weak:rgba(242,121,107,.14);--dps-info:#7cc0ee;--dps-info-weak:rgba(124,192,238,.14);--dps-shadow:0 16px 40px rgba(0,0,0,.5),0 2px 8px rgba(0,0,0,.3)}}",
      ".dps-root,.dps-root *{box-sizing:border-box}",
      ".dps-slot-host{width:100%;height:100%;min-height:0}",
      ".dps-root{position:relative;width:100%;height:100%;min-height:0;container-type:inline-size;font:13px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;color:var(--dps-text);pointer-events:auto}",
      ".dps-hidden{display:none!important}",
      // 外壳：左侧导航栏 + 右侧「页头 + 内容」；无项目时不显示侧栏
      ".dps-shell{position:absolute;inset:0;display:grid;grid-template-columns:208px minmax(0,1fr);grid-template-rows:minmax(0,1fr);overflow:hidden;background:var(--dps-bg)}",
      ".dps-shell.no-side{grid-template-columns:minmax(0,1fr)}",
      ".dps-shell.no-side .dps-side-slot{display:none}",
      ".dps-side-slot{display:flex;min-width:0;min-height:0}",
      ".dps-side{flex:1;display:flex;flex-direction:column;gap:10px;min-width:0;padding:12px 10px;border-right:1px solid var(--dps-line);background:var(--dps-panel)}",
      ".dps-brand{display:flex;align-items:center;gap:8px;padding:2px 6px 0;font-size:12.5px;font-weight:650}",
      ".dps-logo{width:22px;height:22px;flex:none;display:grid;place-items:center;border-radius:6px;color:#fff;background:var(--dps-brand-solid);font-size:9.5px;font-weight:700}",
      // 项目切换器：点开后在弹出菜单里切换 / 回全部项目 / 新建
      ".dps-proj{display:flex;align-items:center;gap:6px;width:100%;min-height:38px;padding:6px 8px;border:1px solid var(--dps-line);border-radius:8px;background:var(--dps-panel2);color:inherit;cursor:pointer;font:inherit;text-align:left}",
      ".dps-proj:hover{background:var(--dps-hover)}",
      ".dps-proj-copy{flex:1;min-width:0;display:grid;gap:1px;line-height:1.3}",
      ".dps-proj-code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11px;font-weight:700;color:var(--dps-brand)}",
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
      ".dps-side-meta{display:grid;gap:4px;justify-items:start;padding:0 6px;color:var(--dps-muted);font-size:11.5px;line-height:1.5}",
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
      ".dps-btn.primary{color:#fff;background:var(--dps-brand-solid);border-color:var(--dps-brand-solid)}.dps-btn.primary:hover{background:#4338ca;border-color:#4338ca}",
      ".dps-btn.ai{color:var(--dps-brand);background:var(--dps-brand-weak);border-color:transparent}.dps-btn.ai:hover{background:color-mix(in srgb,var(--dps-brand) 16%,var(--dps-panel))}",
      ".dps-btn.accept{color:#fff;background:var(--dps-ok-solid);border-color:var(--dps-ok-solid)}.dps-btn.accept:hover{filter:brightness(1.1)}",
      ".dps-btn.warn{color:var(--dps-warn);background:var(--dps-warn-weak);border-color:transparent}",
      ".dps-btn.danger{color:var(--dps-danger);background:var(--dps-danger-weak);border-color:transparent}",
      ".dps-btn.danger-solid{color:#fff;background:var(--dps-danger-solid);border-color:var(--dps-danger-solid)}",
      ".dps-btn:disabled{opacity:.5;cursor:not-allowed}",
      ".dps-btn .dps-i{width:14px;height:14px}",
      ".dps-btn-sm{min-height:26px;padding:2px 9px;font-size:12px;border-radius:6px}.dps-btn-sm .dps-i{width:13px;height:13px}",
      ".dps-icon-btn{display:inline-grid;place-items:center;width:28px;min-height:28px;padding:0;border:0;border-radius:7px;color:var(--dps-muted);background:transparent;cursor:pointer;font-size:15px;line-height:1;transition:background .15s,color .15s}.dps-icon-btn:hover{color:var(--dps-text);background:var(--dps-hover)}.dps-icon-btn .dps-i{width:16px;height:16px}",
      ".dps-row-more{width:26px;min-height:26px}.dps-row-more.open{color:var(--dps-brand);background:var(--dps-brand-weak)}",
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
      ".dps-form{display:grid;gap:10px}.dps-form-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}",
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
      ".dps-nowrap{white-space:nowrap}",
      ".dps-spacer{flex:1}",
      ".dps-sub{margin:14px 0 6px;color:var(--dps-muted);font-size:12px;font-weight:600}",
      ".dps-meta-line{margin:0 0 10px;color:var(--dps-muted);font-size:12px;display:flex;gap:6px 10px;flex-wrap:wrap;align-items:center}",
      ".dps-actions-cell{display:flex;gap:4px;justify-content:flex-end;align-items:center;flex-wrap:nowrap}",
      ".dps-empty{padding:36px 14px;text-align:center;color:var(--dps-muted);font-size:12.5px;line-height:1.7}.dps-empty strong{display:block;margin-bottom:2px;color:var(--dps-text);font-size:13.5px;font-weight:600}.dps-empty-cta{display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:12px}",
      ".dps-box,.dps-handoff{display:grid;gap:4px;padding:9px 11px;border:1px solid var(--dps-line);border-radius:8px;background:var(--dps-panel2)}",
      ".dps-box+.dps-box,.dps-handoff+.dps-handoff{margin-top:6px}",
      ".dps-handoff-head{display:flex;gap:6px 10px;align-items:center;color:var(--dps-muted);font-size:11.5px;flex-wrap:wrap}.dps-handoff-head b{color:var(--dps-text);font-weight:600;font-size:12.5px}",
      ".dps-handoff-body{font-size:12.5px;white-space:pre-wrap;word-break:break-word}",
      // 任务结果卡：置顶的下一步提示 + 最新结果（结论 / 要点 / 待选择 / 待提供）
      ".dps-task-next{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px 10px;align-items:start;padding:11px 12px;border:1px solid color-mix(in srgb,var(--dps-brand) 28%,var(--dps-line));border-radius:10px;background:var(--dps-brand-weak)}",
      ".dps-task-next.ok{border-color:color-mix(in srgb,var(--dps-ok) 28%,var(--dps-line));background:var(--dps-ok-weak)}",
      ".dps-task-next.warn{border-color:color-mix(in srgb,var(--dps-warn) 32%,var(--dps-line));background:var(--dps-warn-weak)}",
      ".dps-task-next.danger{border-color:color-mix(in srgb,var(--dps-danger) 28%,var(--dps-line));background:var(--dps-danger-weak)}",
      ".dps-task-next-ico{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--dps-panel);color:var(--dps-brand);font-size:13px;font-weight:700;flex:none}",
      ".dps-task-next-ico .dps-i{width:14px;height:14px;stroke-width:2.2}",
      ".dps-task-next.ok .dps-task-next-ico{color:var(--dps-ok)}.dps-task-next.warn .dps-task-next-ico{color:var(--dps-warn)}.dps-task-next.danger .dps-task-next-ico{color:var(--dps-danger)}",
      ".dps-task-next-copy{min-width:0;display:grid;gap:1px}",
      ".dps-task-next-title{font-size:13px;font-weight:650;color:var(--dps-text)}",
      ".dps-task-next-text{font-size:12px;color:var(--dps-muted);line-height:1.55}",
      ".dps-task-next-actions{grid-column:2;display:flex;gap:6px;flex-wrap:wrap;align-items:center}",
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
      ".dps-task-next.warn .dps-task-next-text{color:var(--dps-text);opacity:.78}",
      "@media(pointer:coarse){.dps-ask-opt{min-height:42px;padding:8px 11px}.dps-ask .dps-btn{min-height:40px}.dps-result-more{min-height:36px;padding:4px 0}}",
      "@container(max-width:520px){.dps-task-next-actions{grid-column:1/-1}}",
      ".dps-callout{padding:8px 12px;border-radius:8px;background:var(--dps-brand-weak);color:var(--dps-brand);font-size:12.5px;margin-bottom:10px}.dps-callout.warn{background:var(--dps-warn-weak);color:var(--dps-warn)}.dps-callout.ok{background:var(--dps-ok-weak);color:var(--dps-ok)}.dps-callout b{display:block;margin-bottom:2px}",
      ".dps-banner{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 14px;border-radius:8px;background:var(--dps-ok-weak);color:var(--dps-ok);margin-bottom:12px;font-size:12.5px}",
      ".dps-flow{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;padding:8px 10px;border-radius:8px;background:var(--dps-panel)}.dps-flow+.dps-flow{margin-top:6px}.dps-flow-text{flex:1 1 240px;min-width:0;font-size:12.5px}.dps-flow>.dps-btn{margin-left:auto}",
      ".dps-band{display:grid;gap:6px;padding:12px;margin-bottom:12px;border:1px solid color-mix(in srgb,var(--dps-warn) 30%,var(--dps-line));border-radius:10px;background:var(--dps-warn-weak)}",
      ".dps-band-title{color:var(--dps-warn);font-size:12px;font-weight:650}",
      // 表格：描边圆角容器 + 浅底表头；可点击行悬停变色
      ".dps-table{width:100%;border-collapse:collapse;font-size:12.5px}",
      ".dps-table th,.dps-table td{padding:8px 10px;border-bottom:1px solid var(--dps-line);text-align:left;vertical-align:middle}",
      ".dps-table th{color:var(--dps-muted);background:var(--dps-panel2);font-size:11.5px;font-weight:600;white-space:nowrap}",
      ".dps-table tbody tr:last-child td{border-bottom:0}",
      ".dps-table tbody tr:hover{background:var(--dps-hover)}",
      ".dps-table tbody tr.row-click{cursor:pointer}",
      ".dps-table tbody tr.row-active{background:var(--dps-brand-weak)}",
      ".dps-table td:first-child,.dps-table .dps-code,.dps-table .dps-muted{white-space:nowrap}",
      ".dps-table-wrap{overflow-x:auto;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel)}",
      ".dps-title-cell{display:flex;align-items:center;gap:8px;min-width:0}.dps-title-cell .dps-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}",
      ".dps-tree-caret{width:12px;flex:none;color:var(--dps-faint);font-size:10px;text-align:center}",
      ".dps-filterbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}.dps-filterbar .dps-select,.dps-filterbar .dps-input{width:auto;min-height:30px;font-size:12.5px}",
      // 窄面板下的任务表：去掉表头，每行改成两行流式排布（标题 + 状态 / 编号 + 依赖 + 操作）
      "@container(max-width:719px){.dps-task-table thead{display:none}.dps-task-table,.dps-task-table tbody{display:block}.dps-task-table tr{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding:10px 12px;border-bottom:1px solid var(--dps-line)}.dps-task-table tr:last-child{border-bottom:0}.dps-task-table td{padding:0;border:0}.dps-task-table td:nth-child(2){order:1;flex:1 1 60%;min-width:0}.dps-task-table td:nth-child(3){order:2}.dps-task-table td:nth-child(1){order:3}.dps-task-table td:nth-child(4){order:4;flex:1 1 auto}.dps-task-table td:nth-child(5){order:5;margin-left:auto}.dps-task-table td:empty{display:none}}",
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
      ".dps-flow-step.current .dps-flow-btn{border-color:color-mix(in srgb,var(--dps-brand) 35%,transparent);background:var(--dps-brand-weak);color:var(--dps-brand);font-weight:600}.dps-flow-step.current .dps-flow-node{border-color:var(--dps-brand-solid);background:var(--dps-brand-solid);color:#fff}",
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
      ".dps-doc-trash-banner{margin:10px 14px 0;padding:7px 10px;border-radius:7px;background:var(--dps-warn-weak);color:var(--dps-warn);font-size:12px;line-height:1.5}",
      ".dps-doc-trash-at{color:var(--dps-warn);font-weight:600}",
      ".dps-doc-pad{padding:16px 18px}",
      ".dps-doc-ai-note{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:8px;background:var(--dps-brand-weak);color:var(--dps-brand);font-size:12px;margin-bottom:8px}",
      ".dps-doc-ro{max-height:360px;overflow:auto;padding:6px 14px 12px;border:1px solid var(--dps-line);border-radius:8px;background:var(--dps-panel2);scrollbar-width:thin}",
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
      // 弹窗 / 提示：只有这两类浮层带阴影
      ".dps-drawer{position:absolute;inset:0;z-index:30;display:grid;place-items:center;padding:16px;background:color-mix(in srgb,var(--dps-text) 28%,transparent)}",
      // 弹窗外壳不滚动：内容区单独滚动，右上角关闭按钮固定在弹窗上，不会随内容滚走
      ".dps-dialog{position:relative;width:min(560px,100%);border:1px solid var(--dps-line-strong);border-radius:12px;background:var(--dps-panel);box-shadow:var(--dps-shadow);max-height:calc(100% - 8px);overflow:hidden;display:flex;flex-direction:column}.dps-dialog.wide{width:min(760px,100%)}",
      ".dps-dialog-body{flex:1 1 auto;min-height:0;overflow:auto;padding:18px;display:grid;gap:10px}",
      ".dps-dialog-body>.dps-btn{justify-self:start}",
      ".dps-dialog-close{position:absolute;top:12px;right:12px;z-index:2;background:var(--dps-panel)}",
      ".dps-dialog-body>h3{margin:0;padding-right:28px;font-size:15px;font-weight:650}",
      ".dps-dialog-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}",
      ".dps-dialog-actions .dps-spacer{flex:1}",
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
      ".dps-preview-host{position:fixed;inset:12px 12px 12px auto;width:min(900px,calc(100vw - 24px));z-index:2147482500;overflow:hidden;border-radius:12px;box-shadow:var(--dps-shadow)}",
      "@media(max-width:760px){.dps-preview-host{inset:0;width:100%;border-radius:0}}",
        // ---- 子任务模式：顶部总览、行内「含子任务」标识、点击展开进度看板与子任务列表 ----
      ".dps-st-overview{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,1fr);align-items:center;gap:16px 30px;margin-bottom:14px;padding:15px 18px;border:1px solid var(--dps-line);border-radius:12px;background:var(--dps-panel)}",
      ".dps-st-ov-lead{display:flex;align-items:center;gap:14px;min-width:0}",
      ".dps-st-ov-copy{display:grid;gap:3px;min-width:0}",
      ".dps-st-eyebrow{color:var(--dps-brand);font-size:11px;font-weight:650;line-height:1.4;letter-spacing:.05em}",
      ".dps-st-ov-title{color:var(--dps-text);font-size:14px;font-weight:600;line-height:1.45}.dps-st-ov-title b{color:var(--dps-brand);font-weight:700}",
      ".dps-st-ov-sub{color:var(--dps-muted);font-size:11.5px;line-height:1.55}",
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
        ".dps-st-mainrow{min-height:56px;padding:10px 14px;border-radius:10px}",
        ".dps-st-item.open .dps-st-mainrow{border-radius:10px 10px 0 0}",
        ".dps-st-code{color:var(--dps-muted);font:600 11.5px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:nowrap}",
      ".dps-st-titlecell{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0}",
      ".dps-st-titlebtn{margin:0;padding:0;border:0;border-radius:4px;background:transparent;color:var(--dps-text);cursor:pointer;font:inherit;line-height:1.45;text-align:left}",
      ".dps-st-titlebtn:hover{color:var(--dps-brand)}",
      ".dps-st-main-title{font-size:13.5px;font-weight:650;letter-spacing:.005em}",
      ".dps-st-sub-title{font-size:12.5px;font-weight:550}",
      ".dps-st-status{display:flex;align-items:center;gap:4px;flex-wrap:wrap}",
      ".dps-st-actions{display:flex;align-items:center;justify-content:flex-end;gap:4px;white-space:nowrap}",
        ".dps-st-kidmark{display:inline-flex;align-items:center;gap:3px;min-height:22px;padding:1px 6px 1px 7px;border:1px solid color-mix(in srgb,var(--dps-brand) 22%,var(--dps-line));border-radius:999px;background:color-mix(in srgb,var(--dps-brand-weak) 55%,var(--dps-panel));color:var(--dps-brand);cursor:pointer;font:inherit;font-size:11px;font-weight:600;line-height:1.4;white-space:nowrap;transition:background .15s,border-color .15s}",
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
      ".dps-st-tab{display:inline-flex;align-items:center;gap:5px;min-height:24px;padding:2px 8px;border:0;border-radius:6px;background:transparent;color:var(--dps-muted);cursor:pointer;font:inherit;font-size:11.5px;line-height:1.45;white-space:nowrap}",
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
      ".dps-st-subrow{min-height:40px;padding:7px 10px;border-top:1px solid var(--dps-line);transition:background .12s}",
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
      ".dps-st-subactions .dps-icon-btn{width:26px;height:26px;min-height:26px}",
      ".dps-st-empty{padding:22px 12px;color:var(--dps-muted);font-size:12px;line-height:1.6;text-align:center}",
      ".dps-st-noresult{padding:24px 14px;border:1px dashed var(--dps-line-strong);border-radius:10px;text-align:center;color:var(--dps-muted);font-size:12.5px}",
      ".dps-st-tagwarn{color:var(--dps-warn);background:var(--dps-warn-weak)}",
      ".dps-st-kid-btn{display:flex;width:100%;align-items:center;justify-content:flex-start;gap:6px;text-align:left;white-space:normal}",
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
      "@container(max-width:719px){.dps-shell{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}.dps-side{flex-direction:row;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 12px;border-right:0;border-bottom:1px solid var(--dps-line)}.dps-brand,.dps-side-meta{display:none}.dps-proj{width:auto;flex:0 1 200px}.dps-nav{order:3;flex:1 0 100%;flex-direction:row;gap:2px;overflow-x:auto;scrollbar-width:none}.dps-nav-item{width:auto;flex:none;min-height:30px}.dps-nav-count{display:none}.dps-side-foot{margin:0 0 0 auto;padding-top:0;border-top:0}.dps-page{padding:12px 14px 10px}.dps-main{padding:12px 14px 24px}.dps-form-row{grid-template-columns:1fr}}",
      "@media(prefers-reduced-motion:reduce){.dps-doc-paper h2.flash{animation:none!important}}"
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
      send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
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
      trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
      chevron: '<path d="m6 9 6 6 6-6"/>',
      search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
      layers: '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>'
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
    const L = {
      task: { todo: "待开始", doing: "进行中", reviewing: "审核中", review: "待验收", done: "已完成", cancelled: "已取消", blocked: "被阻塞" },
      req: { draft: "草稿", rejected: "已打回", confirmed: "已定稿", in_progress: "进行中", done: "已完成", dropped: "已放弃" },
      phase: { planned: "未开始", in_progress: "进行中", done: "已完成" },
      doc: { draft: "草稿", published: "已发布" },
      specCat: { "coding-style": "编码规范", "api-convention": "接口约定", "db-convention": "库表约定", commit: "提交规范", test: "测试规范", env: "环境约定", preference: "习惯偏好", lessons: "踩坑记录", other: "其他" },
      specSrc: { manual: "人工", review: "审核沉淀", retro: "阶段复盘" },
      prio: { P0: "P0", P1: "P1", P2: "P2", P3: "P3" },
      review: { requested: "已发起", running: "审核中", passed: "通过", failed: "不通过", changes_requested: "已打回", closed: "已关闭", stale: "已过期" },
      reviewType: { "working-tree": "未提交代码", sessions: "按会话记录", "commit-range": "提交范围" },
      conformance: { yes: "符合", partial: "部分符合", no: "不符合" },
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
        let popMenuEl = null;
        let popMenuAnchor = null;
        let drawerReturnFocus = null;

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
        breakdownOff: new Set()   // 自动拆分卡里被取消勾选的需求 id（默认全选）
      };

      function toast(message, isError) {
        if (!toastWrap) return;
        const item = el("div", "dps-toast" + (isError ? " error" : ""), message);
        item.setAttribute("role", isError ? "alert" : "status");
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
          popMenuAnchor.setAttribute("aria-expanded", "false");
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
        popMenuEl.scrollTop = 0;
        popMenuEl.classList.toggle("dps-toc-menu", valid.some((it) => it.toc));
        popMenuEl.classList.toggle("dps-doc-menu", valid.some((it) => it.doc || it.review));
        valid.forEach((it) => {
          if (it.sep) { popMenuEl.append(el("div", "dps-menu-sep")); return; }
          if (it.heading) { popMenuEl.append(el("div", "dps-menu-heading", it.heading)); return; }
          const pick = it.doc || it.review;
          const item = el("button", "dps-menu-item"
            + (it.danger ? " danger" : "")
            + (it.toc ? " dps-toc-item" : "")
            + (pick ? " dps-doc-option" + (pick.active ? " active" : "") : ""));
          item.type = "button";
          item.setAttribute("role", "menuitem");
          if (it.toc) {
            item.append(el("span", "dps-toc-num", String(it.index).padStart(2, "0")), el("span", "dps-toc-label", it.label));
          } else if (pick) {
            if (pick.active) item.setAttribute("aria-current", "true");
            item.append(icon(pick.icon || (it.doc ? (it.doc.isOverview ? "overview" : "file") : "review")));
            const copy = el("span", "dps-doc-option-copy");
            copy.append(el("span", "dps-doc-option-title", pick.title));
            const meta = el("span", "dps-doc-option-meta");
            meta.append(el("code", "", pick.code));
            if (it.doc && it.doc.isOverview) meta.append(el("span", "", "固定"));
            (pick.meta || []).forEach((part) => meta.append(part));
            if (pick.active) meta.append(el("span", "", "当前"));
            copy.append(meta);
            item.append(copy);
            if (pick.active) item.append(icon("check"));
          } else {
            if (it.icon) item.append(icon(it.icon));
            item.append(el("span", "", it.label));
          }
          item.addEventListener("click", (e) => {
            e.stopPropagation();
            closePopMenu();
            if (typeof it.onClick === "function") it.onClick();
          });
          popMenuEl.append(item);
        });
        popMenuEl.classList.remove("dps-hidden");
        popMenuEl.setAttribute("role", "menu");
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
        // 列表较长时，打开后直接露出当前项，避免每次从头滚动查找
        const activeDoc = popMenuEl.querySelector(".dps-doc-option.active");
        if (activeDoc) {
          const at = activeDoc.offsetTop;
          const ab = at + activeDoc.offsetHeight;
          if (ab > popMenuEl.clientHeight) popMenuEl.scrollTop = ab - popMenuEl.clientHeight + 6;
          if (at < popMenuEl.scrollTop) popMenuEl.scrollTop = Math.max(0, at - 6);
        }
        popMenuAnchor = anchorBtn;
        popMenuAnchor.classList.add("open");
        popMenuAnchor.setAttribute("aria-expanded", "true");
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

      function openDrawer(buildContent, wide, restore) {
        closePopMenu();
        const active = document.activeElement;
        if (active && active !== document.body && !drawer.contains(active)) drawerReturnFocus = active;
        drawer.textContent = "";
        const dialog = el("div", "dps-dialog" + (wide ? " wide" : ""));
        dialog.tabIndex = -1;
        dialog.setAttribute("role", "dialog");
        dialog.setAttribute("aria-modal", "true");
        const body = el("div", "dps-dialog-body");
        buildContent(body);
        const heading = body.querySelector("h3");
        if (heading) {
          heading.id = "dps-dialog-title";
          dialog.setAttribute("aria-labelledby", "dps-dialog-title");
        } else {
          dialog.setAttribute("aria-label", "对话框");
        }
        if (body.classList.contains("wide")) dialog.classList.add("wide");
        const close = el("button", "dps-close dps-dialog-close", "×");
        close.type = "button";
        close.title = "关闭";
        close.setAttribute("aria-label", "关闭");
        close.addEventListener("click", closeDrawer);
        dialog.append(close, body);
        drawer.append(dialog);
        drawer.classList.remove("dps-hidden");
        if (restore && Number.isFinite(restore.scrollTop)) body.scrollTop = restore.scrollTop;
        if (restore && restore.focus) {
          const { kind, key } = restore.focus;
          const pressed = kind === "choice" ? '[aria-pressed="true"]' : "";
          const target = dialog.querySelector(`[data-ask-kind="${kind}"][data-ask-key="${key}"]${pressed}`);
          if (target) target.focus({ preventScroll: true });
        }
        if (!dialog.contains(document.activeElement)) (heading || dialog).focus({ preventScroll: true });
        return dialog;
      }
      function closeDrawer() {
        drawer.textContent = "";
        drawer.classList.add("dps-hidden");
        const back = drawerReturnFocus;
        drawerReturnFocus = null;
        if (back && back.isConnected && typeof back.focus === "function") back.focus({ preventScroll: true });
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
        return rpc("project.open", { id }).then((bundle) => {
          state.bundle = applyLocalSent(bundle);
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
          state.breakdownOff = new Set();
          state.selectedSessions = [];
          lsSet(LS_TAB, state.tab);
        });
      }
      // 回到项目列表（记忆一并清除）
      function goToList() {
        state.bundle = null;
        state.activeProjectId = null;
        state.selectedSessions = [];
        lsSet(LS_PROJECT, null);
        renderAll();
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

      // ---- 通用块：页头 / 卡片 / 空态 / 动态列表 ----
      function pageHead(title, desc, actions) {
        const head = el("header", "dps-page");
        const copy = el("div", "dps-page-copy");
        copy.append(el("h1", "dps-page-title", title));
        if (desc) copy.append(el("p", "dps-page-desc", desc));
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
        box.append(el("strong", "", title), el("div", "", text));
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
        const b = el("button", "dps-icon-btn", "⤢");
        b.type = "button";
        b.title = "大屏显示";
        b.addEventListener("click", () => root.classList.toggle("dps-root-large"));
        return b;
      }
      function closeBtn() {
        const b = el("button", "dps-close", "×");
        b.type = "button";
        b.title = "关闭工作台";
        b.setAttribute("aria-label", "关闭项目工作台");
        b.addEventListener("click", onRequestClose);
        return b;
      }

      // ---- 侧栏：品牌 / 项目切换 / 六个页签 / 设备、工作区与操作 ----
      const NAV = [
        { key: "overview", label: "概览", icon: "overview", title: "项目概况、主流程进度与最近动态" },
        { key: "docs", label: "文档", icon: "file", title: "固定概览文档 + 其他文档" },
        { key: "tasks", label: "任务", icon: "tasks", title: "主任务列表、子任务页签与执行" },
        { key: "reviews", label: "审核", icon: "review", title: "审核记录与结论" },
        { key: "sessions", label: "会话", icon: "sessions", title: "项目关联的会话纪要" },
        { key: "activity", label: "动态", icon: "activity", title: "全项目变更时间线" }
      ];
      function buildSide() {
        const p = B().project;
        const side = el("aside", "dps-side");
        const brand = el("div", "dps-brand");
        brand.append(el("div", "dps-logo", "PM"), el("span", "", "项目工作台"));
        side.append(brand);

        const proj = el("button", "dps-proj");
        proj.type = "button";
        proj.title = "切换项目";
        const copy = el("div", "dps-proj-copy");
        copy.append(el("span", "dps-proj-code", p.code), el("span", "dps-proj-name", p.name));
        proj.append(copy, icon("chevron"));
        proj.addEventListener("click", (e) => {
          e.stopPropagation();
          // 本设备已绑定工作区的项目排前面（● 标记）
          const boundIds = new Set(state.bindings.filter((b) => b.deviceName === state.deviceName).map((b) => b.projectId));
          const ordered = state.projects.slice().sort((a, b) =>
            ((boundIds.has(b.id) ? 1 : 0) - (boundIds.has(a.id) ? 1 : 0)) || a.code.localeCompare(b.code)
          );
          openPopMenu(proj, [
            { heading: "切换项目" },
            ...ordered.map((x) => ({
              label: (x.id === p.id ? "" : (boundIds.has(x.id) ? "● " : "")) + x.code + " " + x.name,
              icon: x.id === p.id ? "check" : null,
              onClick: () => {
                if (x.id === p.id) return;
                run(openProject(x.id), mainEl).then(renderAll).catch((err) => toast(err.message, true));
              }
            })),
            { sep: true },
            { label: "全部项目", icon: "back", onClick: goToList },
            { label: "新建", icon: "plus", onClick: () => projectForm(null) }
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
        nav.setAttribute("aria-label", "项目导航");
        NAV.forEach((item) => {
          const b = el("button", "dps-nav-item" + (state.tab === item.key ? " active" : ""));
          b.type = "button";
          b.title = item.title;
          b.append(icon(item.icon), el("span", "dps-nav-label", item.label));
          const c = counts[item.key];
          if (c && c.n) b.append(el("span", "dps-nav-count" + (c.alert ? " alert" : ""), String(c.n)));
          b.addEventListener("click", () => goTab(item.key));
          nav.append(b);
        });
        side.append(nav);

        const binding = state.bindings.find((b) => b.projectId === p.id && b.deviceName === state.deviceName);
        const foot = el("div", "dps-side-foot");
        const meta = el("div", "dps-side-meta");
        meta.append(
          el("div", "", "设备 " + state.deviceName),
          el("div", "", binding ? "工作区 " + binding.dshWorkspaceName : "未绑定工作区")
        );
        const actions = el("div", "dps-side-actions");
        actions.append(rowMenuBtn([
          { label: "绑定本机工作区", icon: "plug", onClick: () => bindingForm(p) },
          { label: "绑定管理", icon: "plug", onClick: () => bindingsModal() },
          { label: "设置", icon: "edit", onClick: () => projectForm(p) },
          { sep: true },
          {
            label: "删除", icon: "trash", danger: true, onClick: () => {
              confirmModal("删除项目", `确认删除项目 ${p.code}「${p.name}」？有未完成任务时会被拒绝。`, () => {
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
        ], "更多操作"));
        actions.append(el("span", "dps-spacer"), expandBtn());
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
        }
        formModal({
          title: isEdit ? "项目设置" : "新建项目（可同时绑定本机工作区）",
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
                toast("项目已创建（自动生成「项目总览」文档）" + (bind ? "，已绑定本机工作区「" + bind.dshWorkspaceName + "」" : "") + "；先填总览文档");
                return loadMeta().then(() => openProject(created.id, { fresh: true })).then(renderAll);
              });
          }
        });
      }

      // ---- 项目列表页（全部项目；一设备多项目，每项目可绑定各自工作区） ----
      function renderProjectList(container, headSlot) {
        headSlot.append(pageHead("项目工作台", `共 ${state.projects.length} 个项目 · 设备 ${state.deviceName} · 每个项目可绑定各自的 DSH 工作区`, [
          btn("绑定", "", () => bindingsModal(), "plug"),
          btn("新建", "primary", () => projectForm(null), "plus"),
          expandBtn(),
          typeof onRequestClose === "function" ? closeBtn() : null
        ]));
        if (!state.projects.length) {
          container.append(emptyState("还没有项目", "创建一个项目并绑定本机 DSH 工作区，即可与 agent 共享文档、任务与审核进度。", [
            btn("新建", "primary", () => projectForm(null), "plus")
          ]));
          return;
        }
        const grid = el("div", "dps-cards");
        state.projects.forEach((p) => {
          const binding = state.bindings.find((b) => b.projectId === p.id && b.deviceName === state.deviceName);
          const item = el("button", "dps-pcard");
          item.type = "button";
          const top = el("div", "dps-pcard-top");
          top.append(el("span", "dps-pcard-code", p.code), el("span", "dps-pcard-name", p.name), el("span", "dps-spacer"), icon("arrow"));
          item.append(top, el("div", "dps-pcard-desc", p.description || "（无描述）"));
          const foot = el("div", "dps-pcard-foot");
          foot.append(
            binding ? el("span", "dps-badge creating", "工作区 " + binding.dshWorkspaceName) : el("span", "dps-badge draft", "未绑定（可选）"),
            el("span", "dps-spacer"),
            el("span", "", "更新 " + fmtTime(p.updatedAt))
          );
          item.append(foot);
          item.addEventListener("click", () => {
            run(openProject(p.id), mainEl).then(renderAll).catch((e) => toast(e.message, true));
          });
          grid.append(item);
        });
        container.append(grid);
        const tip = el("div", "dps-meta-line");
        tip.style.marginTop = "12px";
        tip.append(el("span", "", "改绑 / 解绑：进入项目后点左下角 ⋯ 菜单「绑定本机工作区」，或在「绑定管理」里统一处理。"));
        container.append(tip);
      }

      // ---- 项目详情页：按页签渲染「页头 + 内容」 ----
      function goTab(key) { state.tab = key; lsSet(LS_TAB, key); renderAll(); }
      function goNextStep() {
        const next = B().stage && B().stage.current;
        if (next) goTab(((B().stage.steps || []).find((s) => s.key === next) || {}).tab || "overview");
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
            btn("复制", "", () => { navigator.clipboard?.writeText(promptText).then(() => toast("已复制提示词")).catch(() => {}); }),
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
            btn("复制", "", () => { navigator.clipboard?.writeText(promptText).then(() => toast("已复制提示词")).catch(() => {}); }),
            btn("打开", "", () => { if (openHostSession(res.sessionId, res, () => toast("无法自动打开：请在左侧工作区列表点击该会话", true))) closeDrawer(); else toast("无法自动打开：请在左侧工作区列表点击该会话", true); }),
            btn("关闭", "primary", closeDrawer)
          );
          d.append(actions);
        });
      }
      // opts: { kind: execute | review | review-sessions | doc | docs-init | task | custom, taskCode?, reviewCode?, docCode?, docCodes?, sessionIds?, prompt? }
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
      // 兼容旧调用：子任务在现有会话中由 agent 经 pm_create_subtasks 创建并直接生效
      function splitInSessionHint() {
        toast("子任务请在会话中向 agent 提出，由 agent 经 pm_create_subtasks 创建并直接生效", true);
      }
      // 和 agent 沟通文档：先多选目标文档（当前文档默认勾选），再新建文档会话；正文由 agent 总结后经 pm_update_doc 写入并留版
      function openDocPickerModal(seedDocs) {
        const docs = docTree().map((x) => x.d);
        if (!docs.length) { toast("还没有文档：先让 agent 撰写", true); return; }
        const preset = new Set((Array.isArray(seedDocs) ? seedDocs : [seedDocs]).filter(Boolean).map((d) => d.id));
        if (!preset.size && state.docSelectedId) preset.add(state.docSelectedId);
        openDrawer((d) => {
          d.append(el("h3", "", "选择文档"));
          d.append(el("div", "dps-muted", "勾选要一起沟通的文档（可多选）；在新会话里说清想法后，由 agent 总结并写入所选文档（自动留版）。"));
          const bar = el("div", "dps-pick-bar");
          const count = el("span", "dps-muted", "");
          const list = el("div", "dps-check-list dps-doc-pick-list");
          const boxes = [];
          docs.forEach((doc) => {
            const row = el("label", "dps-check dps-check-row dps-doc-pick-row");
            const cb = el("input");
            cb.type = "checkbox";
            cb.value = String(doc.id);
            cb.checked = preset.has(doc.id);
            const main = el("span", "dps-doc-pick-main");
            main.append(icon(doc.isOverview ? "overview" : "file"), el("span", "dps-check-text", doc.title));
            row.append(cb, main, el("span", "dps-tree-code", doc.code));
            boxes.push({ cb, doc });
            list.append(row);
          });
          const picked = () => boxes.filter((x) => x.cb.checked).map((x) => x.doc);
          const submit = btn("开始", "ai", null, "sparkles");
          const refresh = () => {
            const n = picked().length;
            count.textContent = `已选 ${n} / ${docs.length} 篇`;
            submit.disabled = n === 0;
            const label = submit.querySelector("span");
            if (label) label.textContent = n ? `开始（${n} 篇）` : "开始";
          };
          const setAll = (on) => { boxes.forEach((x) => { x.cb.checked = on; }); refresh(); };
          boxes.forEach((x) => x.cb.addEventListener("change", refresh));
          submit.addEventListener("click", () => {
            const chosen = picked();
            if (!chosen.length) { toast("请至少勾选一篇文档", true); return; }
            closeDrawer();
            startDocSession(chosen);
          });
          bar.append(count, el("span", "dps-spacer"), btn("全选", "dps-btn-sm", () => setAll(true)), btn("清空", "dps-btn-sm", () => setAll(false)));
          const actions = el("div", "dps-dialog-actions");
          actions.append(btn("取消", "", closeDrawer), submit);
          d.append(bar, list, actions);
          refresh();
        });
      }
      function pickDocsForSession(seedDocs) {
        if (!(B().docs || []).length) { toast("还没有文档：先让 agent 撰写", true); return; }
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
      function renderOverviewV5(container, headSlot) {
        headSlot.append(pageHead("概览", "项目概况、主流程进度、主任务 / 子任务与最近动态"));
        const summary = B().summary || { readyTasks: [], blockedTasks: [], openReviews: [] };
        const stage = B().stage || { steps: [] };
        const docs = B().docs || [];
        const tasks = B().tasks || [];
        const overview = docs.find((d) => d.isOverview) || null;
        const mainTasks = tasks.filter((t) => !t.parentTaskId);
        const activeMainTasks = mainTasks.filter((t) => t.status !== "cancelled");
        const activeSubtasks = taskActiveSubtasksV5();

        const stats = el("div", "dps-stats");
        const stat = (num, label, sub, tab, alert) => {
          const s = el("button", "dps-stat" + (alert ? " alert" : ""));
          s.type = "button";
          s.append(el("b", "dps-stat-num", String(num)), el("span", "dps-stat-label", label));
          if (sub) s.append(el("span", "dps-stat-sub", sub));
          s.addEventListener("click", () => goTab(tab));
          return s;
        };
        stats.append(
          stat(docs.length, "文档", `概览 ${overview ? 1 : 0} · 其他 ${docs.length - (overview ? 1 : 0)}`, "docs"),
          stat(mainTasks.length, "主任务", `子任务 ${activeSubtasks.length} · 已完成 ${activeMainTasks.filter((t) => t.status === "done").length}`, "tasks"),
          stat(summary.readyTasks.length, "可开工", `被阻塞 ${(summary.blockedTasks || []).length}`, "tasks"),
          stat(summary.openReviews.length, "未关闭审核", summary.openReviews.length ? "待分析或裁决" : "暂无", "reviews", summary.openReviews.length > 0),
          stat((B().sessions || []).length, "会话纪要", "", "sessions"),
          stat(activeSubtasks.filter((t) => ["todo", "doing", "review"].includes(t.status)).length, "子任务推进", activeSubtasks.length ? "点击任务上的「含子任务」标识展开" : "暂无子任务", "tasks")
        );
        container.append(stats);

        const steps = stage.steps || [];
        if (steps.length) {
          const flowCard = cardEl("主流程", "概览文档 → 任务执行 → 审核验收；按需推进，不强制顺序");
          flowCard.style.marginTop = "12px";
          const list = el("ol", "dps-flow-steps");
          steps.forEach((s, i) => {
            const li = el("li", "dps-flow-step " + (s.done ? "done" : (stage.current === s.key ? "current" : "")));
            const b = el("button", "dps-flow-btn");
            b.type = "button";
            b.title = s.hint + (s.done ? "（已完成）" : "");
            const node = el("span", "dps-flow-node");
            if (s.done) node.append(icon("check")); else node.textContent = String(i + 1);
            b.append(node, el("span", "dps-flow-label", s.label));
            if (s.count) b.append(el("span", "dps-flow-count" + (s.alert ? " alert" : ""), String(s.count)));
            b.addEventListener("click", () => goTab(s.tab));
            li.append(b);
            list.append(li);
          });
          flowCard.append(list);
          if (stage.nextStep) {
            const next = el("div", "dps-flow-next");
            const text = el("span", "dps-flow-next-text");
            const picked = stage.current ? /^下一步「(.+?)」：([\s\S]*)$/.exec(stage.nextStep) : null;
            if (picked) text.append(el("b", "", "下一步「" + picked[1] + "」"), "：" + picked[2]);
            else text.textContent = stage.nextStep;
            next.append(text);
            if (stage.current) next.append(btn("处理", "primary dps-btn-sm", goNextStep, null, "arrow"));
            flowCard.append(next);
          }
          container.append(flowCard);
        }

        const cols = el("div", "dps-cols");
        const left = el("div", "dps-col");
        const right = el("div", "dps-col");

        const docCard = cardEl("概览文档", "保持简短：项目简介 / 项目规则 / 文档索引", [
          overview ? btn(overview.content ? "修改" : "撰写", "ai dps-btn-sm", () => pickDocsForSession(overview), "sparkles") : null,
          btn("生成", "dps-btn-sm", startDocsInitSession, "sparkles"),
          btn("文档", "dps-btn-sm", () => goTab("docs"), null, "arrow")
        ]);
        if (overview && overview.content) {
          const view = el("div", "dps-doc-view dps-doc-paper dps-doc-preview");
          view.innerHTML = mdToHtml(overview.content, { hints: true });
          bindXref(view);
          docCard.append(view);
        } else {
          docCard.append(el("div", "dps-muted", "还没有概览内容：点「撰写」，由 agent 起草并写入。"));
        }
        left.append(docCard);

        const taskCard = cardEl("主任务", "普通任务与含子任务的任务同列展示；点击「含子任务」标识展开进度看板与子任务列表", [
          btn("任务", "dps-btn-sm", () => goTab("tasks"), null, "arrow")
        ]);
        if (!activeMainTasks.length) {
          taskCard.append(el("div", "dps-muted", "还没有任务：到任务页点「新建」创建。"));
        } else {
          const list = el("div", "dps-list");
          activeMainTasks.slice(0, 8).forEach((t) => {
            const row = el("button", "dps-list-row");
            row.type = "button";
            const main = el("div", "dps-list-main");
            main.append(el("span", "dps-code", t.code), el("span", "dps-list-title", t.title), taskStatusBadge(t));
            taskAttentionBadges(t).forEach((b) => main.append(b));
            const side = el("div", "dps-list-side");
            const kids = taskKidsV5(t.id);
            if (kids.length) {
              const sum = summarizeTasksV5(kids);
              side.append(el("span", "dps-muted", `子任务 ${sum.done}/${sum.total} · ${sum.progress}%`));
            }
            side.append(icon("arrow"));
            row.append(main, side);
            row.addEventListener("click", () => openTaskDrawerV5(t.id));
            list.append(row);
          });
          taskCard.append(list);
          if (activeMainTasks.length > 8) taskCard.append(el("div", "dps-muted", `仅显示前 8 个，共 ${activeMainTasks.length} 个主任务`));
        }
        left.append(taskCard);

        const actCard = cardEl("最近动态", "", [btn("全部", "dps-btn-sm", () => goTab("activity"), null, "arrow")]);
        actCard.append(activityList((B().activity || []).slice(0, 8)));
        right.append(actCard);

        cols.append(left, right);
        container.append(cols);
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
      function buildSubtaskRingV5(percent, tone, label) {
        const p = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
        const ring = el("div", "dps-st-ring tone-" + (tone || "brand"));
        ring.style.setProperty("--p", String(p));
        ring.setAttribute("role", "img");
        ring.setAttribute("aria-label", label || (p + "%"));
        const inner = el("span", "dps-st-ring-in");
        inner.append(el("b", "", String(p)), el("small", "", "%"));
        ring.append(inner);
        return ring;
      }
      function buildSubtaskStackV5(counts, total, label) {
        const bar = el("div", "dps-st-stack");
        bar.setAttribute("role", "img");
        const keys = SUBTASK_STATUS_ORDER.filter((k) => counts[k] > 0);
        bar.setAttribute("aria-label", `${label}：${keys.map((k) => `${L.task[k]} ${counts[k]} 项`).join("，") || "暂无子任务"}，共 ${total} 项`);
        keys.forEach((k) => {
          const seg = el("i", "dps-st-seg-" + k);
          seg.style.flex = counts[k] + " 1 0";
          bar.append(seg);
        });
        return bar;
      }
      function buildSubtaskLegendV5(counts) {
        const legend = el("div", "dps-st-legend");
        SUBTASK_STATUS_ORDER.filter((k) => counts[k] > 0).forEach((k) => {
          const item = el("span");
          item.append(el("i", "dps-st-dot st-" + k), document.createTextNode(L.task[k] || k), el("b", "", String(counts[k])));
          legend.append(item);
        });
        return legend;
      }
      function buildSubtaskOverviewV5(mainTasks, subtasks) {
        if (!subtasks.length) return null;
        const sum = summarizeTasksV5(subtasks);
        const groupCount = mainTasks.filter((t) => taskKidsV5(t.id).length).length;
        const card = el("section", "dps-st-overview");
        card.setAttribute("aria-label", "子任务总览");
        const lead = el("div", "dps-st-ov-lead");
        lead.append(buildSubtaskRingV5(sum.progress, subtaskToneV5(sum.status), `全部子任务平均推进 ${sum.progress}%`));
        const copy = el("div", "dps-st-ov-copy");
        const title = el("div", "dps-st-ov-title");
        title.append(document.createTextNode(`${sum.total} 个子任务，收在 `), el("b", "", String(groupCount)), document.createTextNode(" 个主任务下"));
        copy.append(
          el("span", "dps-st-eyebrow", "子任务总览"),
          title,
        el("div", "dps-st-ov-sub", "子任务不单独出现在任务列表，点击任务上的「含子任务」标识展开查看。")
        );
        lead.append(copy);
        const mid = el("div", "dps-st-ov-mid");
        const line = el("div", "dps-st-ov-line");
        const left = el("span");
        left.append(document.createTextNode("平均推进 "), el("b", "", sum.progress + "%"));
        const right = el("span");
        right.append(document.createTextNode("已完成 "), el("b", "", String(sum.done)), document.createTextNode(` / ${sum.total}`));
        line.append(left, right);
        mid.append(line, buildSubtaskStackV5(sum.counts, sum.total, "全部子任务状态分布"), buildSubtaskLegendV5(sum.counts));
        card.append(lead, mid);
        return card;
      }
      function buildSubtaskBoardV5(task, sum) {
        const board = el("aside", "dps-st-board");
        board.setAttribute("aria-label", `${task.code} 子任务进度看板：平均推进 ${sum.progress}%，已完成 ${sum.done}/${sum.total}`);
        const head = el("div", "dps-st-board-head");
        const title = el("span", "dps-st-board-title");
        title.append(icon("activity"), document.createTextNode("进度看板"));
        head.append(title, el("span", "dps-st-board-scope", `${task.code} · ${sum.total} 项`));
        const top = el("div", "dps-st-board-top");
        const copy = el("div", "dps-st-board-copy");
        const fig = el("span", "dps-st-board-fig");
        fig.append(document.createTextNode(String(sum.progress)), el("small", "", "%"));
        const done = el("span", "dps-st-board-done");
        done.append(el("b", "", String(sum.done)), document.createTextNode(` / ${sum.total} 已完成`));
        copy.append(el("span", "dps-st-board-kicker", "平均推进"), fig, done);
        top.append(buildSubtaskRingV5(sum.progress, subtaskToneV5(sum.status), `平均推进 ${sum.progress}%`), copy);
        const dist = el("div", "dps-st-board-dist");
        dist.append(el("div", "dps-st-board-dist-label", "状态分布"), buildSubtaskStackV5(sum.counts, sum.total, `${task.code} 子任务状态分布`), buildSubtaskLegendV5(sum.counts));
        let foot;
        if (sum.total && sum.done === sum.total) foot = el("div", "dps-st-board-foot ok", "全部子任务已完成");
        else if (sum.total && sum.progress === 0 && sum.counts.todo === sum.total) foot = el("div", "dps-st-board-foot", "子任务尚未开始");
        else foot = el("div", "dps-st-board-foot", "推进度 = 子任务 progress 的平均值");
        board.append(head, top, dist, foot);
        return board;
      }
      function buildSubtaskRowActionsV5(actions, boxClass) {
        const box = el("span", boxClass || "dps-st-subactions");
        if (!actions.length) return box;
        const [first, ...rest] = actions;
        box.append(btn(first.label, (first.cls ? first.cls + " " : "") + "dps-btn-sm", (e) => {
          e.stopPropagation();
          first.fn();
        }, first.icon));
        if (rest.length) box.append(rowMenuBtn(rest.map((a) => ({ label: a.label, icon: a.icon, onClick: a.fn })), "更多操作"));
        return box;
      }
      function buildSubtaskRowV5(task) {
        const row = el("li", "dps-st-subrow");
        row.dataset.subtask = String(task.id);
        const code = el("span", "dps-st-subcode", task.code);
        const titleWrap = el("span", "dps-st-subwrap");
        const titleBtn = el("button", "dps-st-titlebtn dps-st-sub-title", task.title);
        titleBtn.type = "button";
        titleBtn.title = "查看子任务详情";
        titleBtn.addEventListener("click", () => openTaskDrawerV5(task.id));
        titleWrap.append(titleBtn);
        if (task.priority === "P0" || task.priority === "P1") titleWrap.append(el("span", "dps-tag", task.priority));
        (task.tags || []).forEach((tag) => titleWrap.append(el("span", "dps-tag", tag)));
        if ((task.blockedBy || []).length) titleWrap.append(badge("阻塞：" + task.blockedBy.join("、"), "blocked"));
        const status = el("span", "dps-st-status");
        status.append(taskStatusBadge(task));
        taskAttentionBadges(task).forEach((b) => status.append(b));
        const p = task.status === "done" ? 100 : Math.max(0, Math.min(100, Math.round(Number(task.progress) || 0)));
        const progCell = el("span", "dps-st-progcell");
        const mini = el("span", "dps-st-miniprog");
        mini.title = "推进度 " + p + "%";
        const track = el("span", "dps-st-track");
        const fill = el("i", "st-" + task.status);
        fill.style.width = p + "%";
        track.append(fill);
        mini.append(track, el("span", "", p + "%"));
        progCell.append(mini);
        row.append(code, titleWrap, status, progCell, buildSubtaskRowActionsV5(taskRowActions(task)));
        return row;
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
          toast(`审核 ${active.code} 已在进行中，已为你打开审核详情`);
          openReviewDetail(active);
          return;
        }
        if (reviewStartLocks.has(task.id)) return;
        reviewStartLocks.add(task.id);
        rpc("review.start", { projectId: B().project.id, taskId: task.id, type: "working-tree", sessionIds: [], createdBy: "user" })
          .then((res) => {
            state.selectedReviewId = res.review.id;
            if (!res.created) {
              toast(`审核 ${res.review.code} 已在进行中，已为你打开审核详情`);
              return reloadBundle().then(() => goTab("reviews"));
            }
            const cs = (res.review && res.review.changeSet) || res.changeSet || {};
            const scope = cs.available ? ` · ${cs.stat}` : "";
            toast(`审核 ${res.review.code} 已落库${scope}，正在新建独立审核会话…`);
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
        toast("正在把回答发送回原执行会话…");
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
          "已打开原执行会话，但自动发送失败：" + (error && error.message ? error.message : String(error)) + "；说明已放入输入框，请按 Enter 发送"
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
          toast(left > 0
            ? `已记录，还有 ${left} 项待处理`
            : "回答已记录；点「发送」直接发回原执行会话");
          return reloadBundle().then(renderAll).then(() => openTaskDrawerV5(task.id, { scrollTop, focus: { kind, key: ask.key } }));
        }).catch((e) => {
          list.forEach((c) => { c.disabled = false; });
          toast(e instanceof Error ? e.message : String(e), true);
        });
      }

      // 最新结果卡：结论一句话 + 要点 +（有需要时）选项按钮 / 补充输入框；旧纯文本 handoff 折叠展示
      function renderTaskResultCard(task, latest) {
        const result = task.result || {};
        const pending = taskResultPending(task);
        const replies = taskResultReplies(task);
        const allSent = replies.length > 0 && replies.every((r) => Boolean(r.sentAt));
        const active = task.status !== "done" && task.status !== "cancelled"; // 已完成 / 已取消只回看结果，不再提示处理历史待答项
        const card = el("div", "dps-result-card");
        const head = el("div", "dps-result-head");
        head.append(el("b", "", "最新结果"), el("span", "", fmtTime(latest.at) + (latest.device ? " · " + latest.device : "")));
        if (result.formatted) {
          const stateEl = el("span", "dps-result-state");
          if (result.state === "done") stateEl.append(badge("完成", "st-done"));
          else if (result.state === "blocked") stateEl.append(badge("阻塞", "blocked"));
          else if (result.state === "needs_input" && active) stateEl.append(pending.allAnswered ? badge(allSent ? "已发送" : "已回答", "st-done") : badge("待你处理", "st-review"));
          if (stateEl.childNodes.length) head.append(stateEl);
        }
        card.append(head);
        const body = el("div", "dps-result-body");
        let hasBody = false;
        if (!result.formatted) {
          const raw = String(latest.content || "").trim();
          const rawEl = el("div", "dps-result-raw", raw.length > 500 ? raw.slice(0, 500) + "…" : raw);
          body.append(rawEl);
          if (raw.length > 500) {
            const more = el("button", "dps-result-more", "展开全文");
            more.type = "button";
            let open = false;
            more.addEventListener("click", () => {
              open = !open;
              rawEl.textContent = open ? raw : raw.slice(0, 500) + "…";
              more.textContent = open ? "收起" : "展开全文";
            });
            body.append(more);
          }
          hasBody = true;
        } else {
          if (result.summary) { body.append(el("div", "dps-result-summary", result.summary)); hasBody = true; }
          if ((result.points || []).length) {
            const list = el("ul", "dps-result-points");
            result.points.forEach((p) => list.append(el("li", "", p)));
            body.append(list); hasBody = true;
          }
          if (active && pending.choices.length) {
            const box = el("div", "dps-ask" + (pending.pendingChoices.length ? "" : " answered"));
            box.append(el("div", "dps-ask-title", pending.pendingChoices.length ? `需要你选择（${pending.pendingChoices.length}）` : "你的选择"));
            pending.choices.forEach((choice) => {
              const item = el("div", "dps-ask-item");
              item.append(el("div", "dps-ask-q", choice.question));
              const current = taskReplyFor(task, "choice", choice.key);
              const draftKey = answerDraftKey(task, latest.at, choice.key);
              const opts = el("div", "dps-ask-options");
              if (choice.multiple) {
                // 多选：先勾选多项，再点「提交 / 更新」；未提交的勾选随草稿保留
                const savedDraft = taskChoiceDrafts.get(draftKey);
                const picked = new Set(Array.isArray(savedDraft) ? savedDraft : replySelectedAnswers(current, true));
                const valid = new Set(choice.options || []);
                [...picked].forEach((value) => { if (!valid.has(value)) picked.delete(value); });
                const buttons = [];
                const hint = el("span", "dps-ask-hint");
                const submitBtn = btn(current ? "更新" : "提交", "primary dps-btn-sm", () => {
                  const chosen = (choice.options || []).filter((opt) => picked.has(opt));
                  if (!chosen.length) { toast("请至少选择一项", true); return; }
                  submitTaskAnswer(task, choice, "choice", chosen.join("、"), [...buttons, submitBtn], chosen);
                });
                submitBtn.dataset.askKind = "choice";
                submitBtn.dataset.askKey = choice.key;
                submitBtn.dataset.askAction = "submit";
                submitBtn.disabled = picked.size === 0;
                const refresh = () => {
                  buttons.forEach((b) => {
                    const on = picked.has(b.dataset.option);
                    b.classList.toggle("selected", on);
                    b.setAttribute("aria-pressed", on ? "true" : "false");
                    const mark = b.querySelector("span");
                    if (mark) mark.textContent = on ? "☑" : "☐";
                  });
                  const chosen = (choice.options || []).filter((opt) => picked.has(opt));
                  submitBtn.disabled = chosen.length === 0;
                  if (picked.size) taskChoiceDrafts.set(draftKey, [...picked]);
                  else taskChoiceDrafts.delete(draftKey);
                  if (current) hint.textContent = chosen.length ? "已选择：" + chosen.join("、") : "未选择新项；不提交则保留上次回答";
                  else hint.textContent = chosen.length ? `已选 ${chosen.length} 项，可继续选择或提交` : "可多选，选好后点「提交」";
                };
                (choice.options || []).forEach((opt) => {
                  const on = picked.has(opt);
                  const b = el("button", "dps-ask-opt" + (on ? " selected" : ""));
                  b.type = "button";
                  b.dataset.option = opt;
                  b.dataset.askKind = "choice";
                  b.dataset.askKey = choice.key;
                  b.setAttribute("aria-pressed", on ? "true" : "false");
                  b.append(el("span", "", on ? "☑" : "☐"), el("span", "", opt));
                  b.addEventListener("click", () => {
                    if (b.disabled) return;
                    if (picked.has(opt)) picked.delete(opt);
                    else picked.add(opt);
                    refresh();
                  });
                  buttons.push(b);
                  opts.append(b);
                });
                item.append(opts);
                const foot = el("div", "dps-ask-foot");
                foot.append(submitBtn, hint);
                item.append(foot);
                refresh();
              } else {
                const buttons = [];
                (choice.options || []).forEach((opt) => {
                  const selected = Boolean(current && current.answer === opt);
                  const b = el("button", "dps-ask-opt" + (selected ? " selected" : ""));
                  b.type = "button";
                  b.dataset.askKind = "choice";
                  b.dataset.askKey = choice.key;
                  b.setAttribute("aria-pressed", selected ? "true" : "false");
                  b.append(el("span", "", selected ? "●" : "○"), el("span", "", opt));
                  b.addEventListener("click", () => {
                    if (b.disabled || selected) return;
                    submitTaskAnswer(task, choice, "choice", opt, buttons);
                  });
                  buttons.push(b);
                  opts.append(b);
                });
                item.append(opts);
                if (current) item.append(el("div", "dps-ask-hint", "已选择：" + current.answer));
              }
              box.append(item);
            });
            body.append(box); hasBody = true;
          }
          if (active && pending.requests.length) {
            const box = el("div", "dps-ask" + (pending.pendingRequests.length ? "" : " answered"));
            box.append(el("div", "dps-ask-title", pending.pendingRequests.length ? `需要你提供（${pending.pendingRequests.length}）` : "你的补充"));
            pending.requests.forEach((req) => {
              const item = el("div", "dps-ask-item");
              item.append(el("div", "dps-ask-q", req.label));
              const current = taskReplyFor(task, "input", req.key);
              const draftKey = answerDraftKey(task, latest.at, req.key);
              const savedDraft = taskAnswerDrafts.get(draftKey);
              const ta = textareaEl("粘贴查询结果 / 日志，或填写你的补充…", savedDraft !== undefined ? savedDraft : (current ? current.answer : ""));
              ta.className = "dps-textarea dps-ask-input";
              ta.maxLength = 12000;
              ta.dataset.askKind = "input";
              ta.dataset.askKey = req.key;
              ta.setAttribute("aria-label", "回答：" + req.label);
              ta.addEventListener("input", () => { taskAnswerDrafts.set(draftKey, ta.value); });
              const submitBtn = btn(current ? "更新" : "提交", "primary dps-btn-sm", () => {
                const val = ta.value.trim();
                if (!val) { toast("请先填写内容", true); return; }
                submitTaskAnswer(task, req, "input", val, [ta, submitBtn]);
              });
              if (current) {
                item.append(el("div", "dps-ask-answer", current.answer));
                const edit = el("details", "dps-details dps-ask-edit");
                edit.append(el("summary", "", "修改回答"), ta);
                const foot = el("div", "dps-ask-foot");
                foot.style.marginTop = "6px";
                foot.append(submitBtn, el("span", "dps-ask-hint", "提交后会覆盖上次回答，需重新发送"));
                edit.append(foot);
                item.append(edit);
              } else {
                const foot = el("div", "dps-ask-foot");
                foot.append(submitBtn, el("span", "dps-ask-hint", "提交后点「发送」直接发回原会话"));
                item.append(ta, foot);
              }
              box.append(item);
            });
            body.append(box); hasBody = true;
          }
        }
        if (!hasBody) return null;
        card.append(body);
        return card;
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
        const replies = taskResultReplies(task);
        const needsAction = taskNeedsAction(task);
        const waitingForUser = taskWaitingForUser(task);
        const canSend = taskCanSendAnswers(task);
        const allSent = taskAnswersSent(task);
        const resultState = result.formatted ? result.state : null;
        const makeContinue = (label) => {
          const b = btn(label || "继续", "ai dps-btn-sm", () => continueTask(task), "sparkles");
          b.title = (task.sessionIds || []).length
            ? (allSent ? "打开原执行会话查看（回答已发送）" : "打开最近一次执行会话继续；有回答时预填续作说明")
            : "新建执行会话继续";
          return b;
        };
        const makeSend = () => btn("发送", "primary dps-btn-sm", (e) => sendTaskAnswers(task, e.currentTarget), "send");
        let banner = null;
        if (isParent) {
          if (task.status === "done") {
            banner = { tone: "ok", icon: "check", title: "主任务已完成", text: `${kids.length} 个子任务全部完成，平均推进 100%。`, actions: [], showContinue: false };
          } else if (task.status === "cancelled") {
            banner = { tone: "", icon: "layers", title: `主任务 · ${kids.length} 个子任务`, text: `当前平均推进 ${sum.progress}%，${sum.done}/${sum.total} 已完成。`, actions: [], showContinue: false };
          } else if (task.status === "review") {
            banner = { tone: "warn", icon: "review", title: `主任务 · ${kids.length} 个子任务待验收`, text: `当前平均推进 ${sum.progress}%，${sum.done}/${sum.total} 已完成；子任务验收完成后主任务自动汇总。`, actions: [], showContinue: false };
          } else {
        banner = { tone: "", icon: "layers", title: `主任务 · ${kids.length} 个子任务`, text: `当前平均推进 ${sum.progress}%，${sum.done}/${sum.total} 已完成。返回任务列表点击该任务上的「含子任务」标识，可展开进度看板并直接推进子任务。`, actions: [], showContinue: false };
          }
        } else if (task.status === "done") {
          banner = { tone: "ok", icon: "check", title: "任务已完成", text: "如后续发现问题，可点「继续」回到执行会话继续处理。", actions: [makeContinue()], showContinue: true };
        } else if (task.status === "cancelled") {
          banner = null;
        } else if (pendingTotal > 0) {
          const parts = [];
          if (pending.pendingChoices.length) parts.push(`${pending.pendingChoices.length} 个选择`);
          if (pending.pendingRequests.length) parts.push(`${pending.pendingRequests.length} 项资料`);
          banner = { tone: "warn", icon: "help", title: "需要你处理", text: `请在下方完成${parts.join("、")}；全部提交后再点「发送」直接发回原执行会话。`, actions: [] };
        } else if (resultState === "needs_input") {
          if (canSend) {
            banner = { tone: "", icon: "send", title: "回答已记录，发送后继续", text: "点「发送」把回答直接发回原执行会话，agent 会在原会话读取并继续。", actions: [makeSend()], showContinue: true };
          } else if (allSent) {
            banner = { tone: "ok", icon: "check", title: "已发送", text: "回答已发回原执行会话，agent 会在原会话继续处理；可点「查看」打开原会话。", actions: [makeContinue("查看")], showContinue: true };
          } else {
            banner = { tone: "warn", icon: "help", title: "Agent 需要你进一步处理", text: "点「继续」查看 agent 的说明并回复。", actions: [makeContinue()], showContinue: true };
          }
        } else if (resultState === "blocked") {
          banner = { tone: "danger", icon: "lock", title: "Agent 遇到阻塞", text: "需要你补充说明或调整后才能继续。", actions: [makeContinue()], showContinue: true };
        } else if (activeReview) {
          banner = {
            tone: "", icon: "review", title: `审核中 · ${activeReview.code}`,
            text: "审核结论提交后任务状态会自动更新；当前先查看审核进度，不要重复发起。",
            actions: [],
            showContinue: false
          };
        } else if (resultState === "done" || task.status === "review") {
          const doneBtn = btn("完成", "accept dps-btn-sm", () => { closeDrawer(); mutateTaskV5(task, { status: "done" }, `${task.code} 已完成`); }, "check");
          banner = { tone: "ok", icon: "check", title: "Agent 认为任务已完成，待你确认", text: "确认无误点「完成」；如发现问题，可点「继续」回到执行会话继续处理。", actions: [doneBtn, makeContinue()], showContinue: true, showDone: true };
        } else if (task.status === "doing") {
          banner = {
            tone: "", icon: "sparkles", title: "进行中 · 下一步「继续」",
            text: (task.sessionIds || []).length ? "查看下方最新结果；点「继续」回到原执行会话处理剩余事项。" : "查看下方最新结果；点「继续」新建执行会话推进任务。",
            actions: [], showContinue: false
          };
        } else if (task.status === "todo") {
          banner = { tone: "", icon: "play", title: "待开始 · 下一步「执行」", text: "点「执行」新建执行会话，由 agent 认领并实现。", actions: [], showContinue: false };
        }
        openDrawer((d) => {
          d.append(el("h3", "", `${task.code} · ${task.title}`));
          const meta = el("div", "dps-meta-line");
          meta.append(taskStatusBadge(task));
          if (isParent) meta.append(el("span", "dps-muted", `平均推进 ${sum.progress}% · ${sum.done}/${sum.total} 已完成`));
          else {
            const ownProgress = task.status === "done" ? 100 : Math.max(0, Math.min(100, Math.round(Number(task.progress) || 0)));
            meta.append(el("span", "dps-muted", "推进 " + ownProgress + "%"));
          }
          if (parent) meta.append(el("span", "dps-muted", `所属主任务 ${parent.code} · ${parent.title}`));
          if ((task.blockedBy || []).length) meta.append(badge("被阻塞：" + task.blockedBy.join("、"), "blocked"));
          d.append(meta);
          if (banner) {
            const box = el("div", "dps-task-next" + (banner.tone ? " " + banner.tone : ""));
            const ico = el("span", "dps-task-next-ico");
            ico.append(icon(banner.icon || "help"));
            const copy = el("div", "dps-task-next-copy");
            copy.append(el("div", "dps-task-next-title", banner.title), el("div", "dps-task-next-text", banner.text));
            box.append(ico, copy);
            if (banner.actions.length) {
              const acts = el("div", "dps-task-next-actions");
              banner.actions.forEach((a) => acts.append(a));
              box.append(acts);
            }
            d.append(box);
          }
          if (latest) {
            const card = renderTaskResultCard(task, latest);
            if (card) d.append(card);
          }
          if (task.detail) {
            if (latest) {
              const details = el("details", "dps-details");
              details.append(el("summary", "", "任务说明"));
              const detailBox = el("div", "dps-handoff");
              detailBox.style.marginTop = "6px";
              detailBox.append(el("div", "dps-handoff-body", task.detail));
              details.append(detailBox);
              d.append(details);
            } else {
              const detailBox = el("div", "dps-handoff");
              detailBox.append(el("div", "dps-handoff-body", task.detail));
              d.append(detailBox);
            }
          }
          const oldHandoffs = (task.handoffs || []).slice(0, -1).reverse();
          if (oldHandoffs.length) {
            const details = el("details", "dps-details");
            details.append(el("summary", "", `历史交接（${oldHandoffs.length}）`));
            oldHandoffs.forEach((hnd) => {
              const box = el("div", "dps-handoff");
              box.style.marginTop = "6px";
              box.append(el("div", "dps-handoff-head", fmtTime(hnd.at) + " · " + (hnd.device || "")), el("div", "dps-handoff-body", hnd.content));
              const reps = (task.responses || []).filter((r) => r.handoffAt === hnd.at);
              if (reps.length) box.append(el("div", "dps-muted", "我的回答：" + reps.map((r) => (r.kind === "choice" ? "选择：" : "补充：") + String(r.answer || "").slice(0, 200)).join("；")));
              details.append(box);
            });
            d.append(details);
          }
          if (sessions.length) {
            d.append(el("div", "dps-sub", "执行会话"));
            sessions.forEach((s) => d.append(btn(`${s.title} · ${s.sessionId.slice(0, 16)}…`, "dps-btn-sm", () => { closeDrawer(); openHostSession(s.sessionId, {}, () => toast("无法自动打开，请在左侧工作区列表点击该会话", true)); }, "messages")));
          }
          if (reviews.length) {
            d.append(el("div", "dps-sub", "审核记录"));
            reviews.forEach((rv) => {
              const row = btn(`${rv.code} · ${L.reviewType[rv.type] || rv.type} · ${rv.stale ? "已过期" : (L.review[rv.status] || rv.status)}`, "dps-btn-sm", () => openReviewDetail(rv));
              row.style.marginBottom = "4px";
              d.append(row);
            });
          }
          if (isParent) {
            d.append(el("div", "dps-sub", `子任务（${kids.length}）· 平均推进 ${sum.progress}%`));
            kids.forEach((c) => {
              const dep = (c.dependsOn || []).map((id) => (B().tasks.find((x) => x.id === id) || {}).code).filter(Boolean);
              const row = btn("", "dps-btn-sm dps-st-kid-btn", () => { closeDrawer(); openTaskDrawerV5(c.id); });
              const childProgress = c.status === "done" ? 100 : Math.max(0, Math.min(100, Math.round(Number(c.progress) || 0)));
              row.append(
                el("span", "dps-code", c.code),
                el("span", "dps-st-kid-title", c.title + (dep.length ? "（依赖 " + dep.join("、") + "）" : "")),
                taskStatusBadge(c),
                el("span", "dps-muted", childProgress + "%")
              );
              d.append(row);
            });
          }
          const actions = el("div", "dps-dialog-actions");
          if (isParent) {
            actions.append(btn("关闭", "", () => closeDrawer()));
            actions.append(btn("展开子任务", "ai", () => {
              closeDrawer();
              state.taskOpen.add(task.id);
              state.subtaskFilters[task.id] = state.subtaskFilters[task.id] || "all";
              renderAll();
              const tab = mainEl.querySelector(`[data-subtask-toggle="${task.id}"]`);
              const item = mainEl.querySelector(`.dps-st-item[data-task="${task.id}"]`);
              if (tab) tab.focus({ preventScroll: true });
              if (item && typeof item.scrollIntoView === "function") item.scrollIntoView({ block: "nearest", behavior: "smooth" });
            }, "layers"));
          } else {
            if (!waitingForUser && task.status === "todo" && !(task.blockedBy || []).length) {
              actions.append(btn("认领", "", () => { closeDrawer(); mutateTaskV5(task, { claim: true }, `${task.code} 已认领 → 进行中`); }, "check"));
              actions.append(btn("执行", "ai", () => { closeDrawer(); startSession({ kind: "execute", taskCode: task.code, toast: `正在新建执行会话（${task.code}）…` }); }, "sparkles"));
            }
            if (!waitingForUser && task.status === "doing") {
              actions.append(btn("继续", "ai", () => { closeDrawer(); continueTask(task); }, "sparkles"));
              actions.append(btn("标记待审核", "", () => { closeDrawer(); mutateTaskV5(task, { status: "review" }, `${task.code} → 待审核`); }));
            }
            if (!waitingForUser && !needsAction && !(banner && banner.showContinue) && (task.status === "review" || (task.status === "done" && (task.sessionIds || []).length))) {
              const cont = btn("继续", "ai", () => { continueTask(task); }, "sparkles");
              cont.title = (task.sessionIds || []).length ? "打开最近一次执行会话继续（保留已有上下文与草稿）" : "还没有执行会话：新建执行会话继续";
              actions.append(cont);
            }
            if (activeReview) {
              // 进行中的审核不重复提供「发起」入口：只保留查看进度
              actions.append(btn("查看审核", waitingForUser ? "" : "primary", () => { closeDrawer(); openReviewDetail(activeReview); }, "review"));
            } else if (!waitingForUser && passedReview) {
              actions.append(btn("重审", "", () => { closeDrawer(); startTaskReviewV5(task); }, "review"));
            } else if (!waitingForUser && (task.status === "review" || task.status === "done" || (task.status === "doing" && (task.handoffs || []).length))) {
              actions.append(btn("审核", "primary", () => { closeDrawer(); startTaskReviewV5(task); }, "review"));
            }
            if (!waitingForUser && ["todo", "doing", "review"].includes(task.status) && !(banner && banner.showDone)) actions.append(btn("完成", "accept", () => { closeDrawer(); mutateTaskV5(task, { status: "done" }, `${task.code} 已完成`); }, "check"));
            if (task.status === "done" || task.status === "cancelled") actions.append(btn("重开", "", () => { closeDrawer(); mutateTaskV5(task, { status: "todo", progress: 0 }, `${task.code} 已重开`); }));
          }
          d.append(actions);
        }, true, restore);
      }
      // 任务行操作：只把「下一步」做成按钮，其余收进 ⋯ 菜单
      function taskRowActions(task) {
        const acts = [];
        const add = (label, cls, iconName, fn) => acts.push({ label, cls, icon: iconName, fn });
        if (taskKidsV5(task.id).length) {
          add("查看", "", "list", () => openTaskDrawerV5(task.id));
          return acts;
        }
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
          if (allSent) { add("查看", "ai", "sparkles", () => continueTask(task)); return; }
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
      function renderTasksV5(container, headSlot) {
        const summary = B().summary || { readyTasks: [], blockedTasks: [] };
        const tasks = B().tasks || [];
        const talk = () => startSession({ kind: "task", toast: "正在新建任务沟通会话…" });
        headSlot.append(pageHead("任务", "任务列表统一展示普通任务与含子任务的任务；含子任务的行带标识，点击即可展开进度看板与子任务列表。", [
          btn("新建", "ai", talk, "sparkles")
        ]));
        if (!tasks.length) {
          container.append(emptyState("还没有任务", "点右上角「新建」，聊清楚要做的事后由 agent 创建任务。", [btn("新建", "ai", talk, "sparkles")]));
          return;
        }
        const mainTasks = taskMainV5();
        const bar = el("div", "dps-filterbar");
        const statusSel = selectEl([{ value: "", label: "全部状态" }, ...["todo", "doing", "reviewing", "review", "done", "cancelled"].map((value) => ({ value, label: L.task[value] }))], state.taskFilterStatus);
        statusSel.setAttribute("aria-label", "任务状态");
        const typeSel = selectEl([
          { value: "", label: "全部" },
          { value: "plain", label: "普通任务" },
          { value: "with_subtasks", label: "存在子任务" }
        ], state.taskFilterType);
        typeSel.setAttribute("aria-label", "任务类型");
        typeSel.title = "任务类型";
        const search = inputEl("search", "搜索主任务标题或编号", state.taskFilterQ);
        search.setAttribute("aria-label", "搜索主任务");
        const statsHint = el("span", "dps-muted", `可开工 ${summary.readyTasks.length} · 被阻塞 ${summary.blockedTasks.length} · 子任务 ${taskActiveSubtasksV5().length}`);
        bar.append(statusSel, typeSel, search, el("span", "dps-spacer"), statsHint);
        container.append(bar);
        const overviewSlot = el("div", "dps-st-ov-slot");
        const listSlot = el("div", "dps-st-list-slot");
        container.append(overviewSlot, listSlot);

        function buildTasksPane(task, sum) {
          const pane = el("div", "dps-st-pane");
          const kids = taskKidsV5(task.id);
          const available = ["all"].concat(["doing", "review", "done", "todo", "cancelled"].filter((key) => sum.counts[key] > 0));
          let active = state.subtaskFilters[task.id] || "all";
          if (!available.includes(active)) { active = "all"; state.subtaskFilters[task.id] = "all"; }
          const visible = active === "all" ? kids : kids.filter((k) => k.status === active);
          const paneBar = el("div", "dps-st-pane-bar");
          const tabs = el("div", "dps-st-tabs");
          tabs.setAttribute("role", "tablist");
          tabs.setAttribute("aria-label", `${task.code} 子任务筛选`);
          available.forEach((key) => {
            const count = key === "all" ? sum.total : sum.counts[key];
            const selected = key === active;
            const tab = el("button", "dps-st-tab" + (selected ? " active" : ""));
            tab.type = "button";
            tab.setAttribute("role", "tab");
            tab.setAttribute("aria-selected", selected ? "true" : "false");
            tab.tabIndex = selected ? 0 : -1;
            tab.dataset.subtaskFilter = String(task.id);
            tab.dataset.status = key;
            tab.id = `dps-st-tab-${task.id}-${key}`;
            tab.setAttribute("aria-controls", `dps-st-sublist-${task.id}`);
            tab.append(document.createTextNode(key === "all" ? "全部" : (L.task[key] || key)), el("span", "dps-st-tab-count", String(count)));
            tab.addEventListener("click", () => {
              state.subtaskFilters[task.id] = key;
              drawTasksList();
              const again = listSlot.querySelector(`[data-subtask-filter="${task.id}"][data-status="${key}"]`);
              if (again) again.focus({ preventScroll: true });
            });
            tabs.append(tab);
          });
          tabs.addEventListener("keydown", (e) => {
            const items = Array.from(tabs.querySelectorAll(".dps-st-tab"));
            const idx = items.indexOf(document.activeElement);
            if (idx < 0) return;
            let next = -1;
            if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (idx + 1) % items.length;
            else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (idx - 1 + items.length) % items.length;
            else if (e.key === "Home") next = 0;
            else if (e.key === "End") next = items.length - 1;
            if (next >= 0) { e.preventDefault(); items[next].click(); }
          });
          const hintText = active === "all" ? `${sum.total} 项` : `${visible.length} / ${sum.total} 项`;
          paneBar.append(tabs, el("span", "dps-st-pane-hint", hintText));
          const wrap = el("div", "dps-st-listwrap");
          const head = el("div", "dps-st-sublist-head");
          head.setAttribute("aria-hidden", "true");
          ["编号", "子任务", "状态", "推进", "操作"].forEach((x) => head.append(el("span", "", x)));
          wrap.append(head);
          if (visible.length) {
            const ul = el("ul", "dps-st-sublist");
            ul.id = `dps-st-sublist-${task.id}`;
            ul.setAttribute("role", "tabpanel");
            ul.setAttribute("aria-labelledby", `dps-st-tab-${task.id}-${active}`);
            visible.forEach((k) => ul.append(buildSubtaskRowV5(k)));
            wrap.append(ul);
          } else {
            const empty = el("div", "dps-st-empty", "当前筛选下没有子任务");
            empty.id = `dps-st-sublist-${task.id}`;
            empty.setAttribute("role", "tabpanel");
            empty.setAttribute("aria-labelledby", `dps-st-tab-${task.id}-${active}`);
            wrap.append(empty);
          }
          pane.append(paneBar, wrap);
          return pane;
        }

        function buildMainItem(task) {
          const kids = taskKidsV5(task.id);
          const sum = summarizeTasksV5(kids);
          const open = kids.length > 0 && state.taskOpen.has(task.id);
          const item = el("article", "dps-st-item" + (open ? " open" : ""));
          item.dataset.task = String(task.id);
          const row = el("div", "dps-st-mainrow");
          const code = el("div", "dps-st-code", task.code);
          const titleCell = el("div", "dps-st-titlecell");
          const titleBtn = el("button", "dps-st-titlebtn dps-st-main-title", task.title);
          titleBtn.type = "button";
          titleBtn.title = "查看主任务详情";
          titleBtn.addEventListener("click", () => openTaskDrawerV5(task.id));
          titleCell.append(titleBtn);
          if (task.priority === "P0" || task.priority === "P1") titleCell.append(el("span", "dps-tag", task.priority));
          if ((task.blockedBy || []).length) titleCell.append(badge("阻塞：" + task.blockedBy.join("、"), "blocked"));
          const status = el("div", "dps-st-status");
          status.append(taskStatusBadge(task));
          taskAttentionBadges(task).forEach((b) => status.append(b));
          if (kids.length) {
            const markLabel = `${open ? "收起" : "展开"} ${task.code} 的子任务与进度看板（平均推进 ${sum.progress}%）`;
            const mark = el("button", "dps-st-kidmark");
            mark.type = "button";
            mark.dataset.subtaskToggle = String(task.id);
            mark.dataset.state = sum.status;
            mark.setAttribute("aria-expanded", open ? "true" : "false");
            mark.setAttribute("aria-controls", `dps-st-panel-${task.id}`);
            mark.setAttribute("aria-label", markLabel);
            mark.title = markLabel;
            const chev = el("span", "dps-st-kidmark-chev");
            chev.append(icon("chevron"));
            mark.append(icon("layers"), el("span", "", "含子任务"), el("span", "dps-st-kidmark-count", String(sum.total)), chev);
            mark.addEventListener("click", (e) => {
              e.stopPropagation();
              if (state.taskOpen.has(task.id)) state.taskOpen.delete(task.id);
              else {
                state.taskOpen.add(task.id);
                if (!state.subtaskFilters[task.id]) state.subtaskFilters[task.id] = "all";
              }
              drawTasksList();
              const again = listSlot.querySelector(`[data-subtask-toggle="${task.id}"]`);
              if (again) again.focus({ preventScroll: true });
            });
            titleCell.append(mark);
          }
          const actions = el("div", "dps-st-actions");
          if (kids.length) {
            const viewBtn = btn("查看", "dps-btn-sm", (e) => { e.stopPropagation(); openTaskDrawerV5(task.id); }, "list");
            viewBtn.title = "查看主任务详情";
            actions.append(viewBtn);
          } else {
            actions.append(buildSubtaskRowActionsV5(taskRowActions(task), "dps-st-actions"));
          }
          row.append(code, titleCell, status, actions);
          item.append(row);
          if (open) {
            const panel = el("section", "dps-st-panel");
            panel.id = `dps-st-panel-${task.id}`;
            panel.setAttribute("aria-label", `${task.code} 子任务与进度看板`);
            panel.append(buildSubtaskBoardV5(task, sum), buildTasksPane(task, sum));
            item.append(panel);
          }
          return item;
        }

        function drawTasksList() {
          const q = state.taskFilterQ.trim().toLowerCase();
          const st = state.taskFilterStatus;
          const type = state.taskFilterType || "";
          const hasKids = (t) => taskKidsV5(t.id).length > 0;
          const matches = (t) => (!st || taskDisplayStatus(t).key === st)
            && (!type || (type === "with_subtasks" ? hasKids(t) : !hasKids(t)))
            && (!q || String(t.title).toLowerCase().includes(q) || String(t.code).toLowerCase().includes(q));
          const visible = mainTasks.filter(matches);
          overviewSlot.textContent = "";
          const overview = buildSubtaskOverviewV5(mainTasks, taskActiveSubtasksV5());
          if (overview) overviewSlot.append(overview);
          listSlot.textContent = "";
          const listBar = el("div", "dps-st-listbar");
          const withSubtasks = mainTasks.filter(hasKids).length;
          const plain = mainTasks.length - withSubtasks;
          const countText = visible.length === mainTasks.length ? `${mainTasks.length} 项` : `${visible.length} / ${mainTasks.length} 项`;
          listBar.append(el("h2", "", "主任务"), el("small", "", `${countText} · 普通任务 ${plain} · 存在子任务 ${withSubtasks}`));
          listSlot.append(listBar);
          if (!visible.length) {
            listSlot.append(el("div", "dps-st-noresult", "没有匹配的主任务"));
            return;
          }
          const head = el("div", "dps-st-head");
          head.setAttribute("aria-hidden", "true");
          ["编号", "主任务", "状态", "操作"].forEach((x) => head.append(el("span", "", x)));
          const list = el("div", "dps-st-list");
          visible.forEach((t) => list.append(buildMainItem(t)));
          listSlot.append(head, list);
        }
        // 筛选只重绘任务区，保留筛选控件焦点与滚动位置
        statusSel.addEventListener("change", () => { state.taskFilterStatus = statusSel.value; drawTasksList(); });
        typeSel.addEventListener("change", () => { state.taskFilterType = typeSel.value; drawTasksList(); });
        search.addEventListener("input", () => { state.taskFilterQ = search.value; drawTasksList(); });
        drawTasksList();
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
        statCard.append(statusLine);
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

      // ---- Tab：文档（固定概览文档 + 自由格式、无分类的其他文档） ----
      function renderDocs(container, headSlot) {
        headSlot.append(pageHead("文档", "固定一篇概览文档 + 自由格式、无分类的其他文档；规则型主题可用「业务规则 + 实现链路」双文本；正文由 agent 在文档会话中沟通后写入并留版", [
          btn("生成", "ai", startDocsInitSession, "sparkles")
        ]));
        const docs = B().docs || [];
        const trashDocs = B().trashDocs || [];
        if (state.docView !== "trash") state.docView = "docs";
        const modeBar = el("div", "dps-doc-modebar");
        const tabs = el("div", "dps-doc-tabs");
        tabs.setAttribute("role", "tablist");
        tabs.setAttribute("aria-label", "文档视图");
        [
          { key: "docs", label: "文档", icon: "file", count: docs.length, title: "文档列表" },
          { key: "trash", label: "垃圾箱", icon: "trash", count: trashDocs.length, title: "已删除的文档：可恢复或彻底删除" }
        ].forEach((m) => {
          const active = state.docView === m.key;
          const tab = el("button", "dps-doc-tab" + (active ? " active" : ""));
          tab.type = "button";
          tab.id = "dps-doc-tab-" + m.key;
          tab.title = m.title;
          tab.setAttribute("role", "tab");
          tab.setAttribute("aria-selected", active ? "true" : "false");
          tab.setAttribute("aria-controls", "dps-doc-view-pane");
          tab.append(icon(m.icon), el("span", "", m.label), el("span", "dps-doc-tab-count", String(m.count)));
          tab.addEventListener("click", () => {
            if (state.docView === m.key) return;
            state.docView = m.key;
            state.docMode = "read";
            state.docPart = "business";
            closePopMenu();
            renderAll();
          });
          tabs.append(tab);
        });
        modeBar.append(tabs);
        container.append(modeBar);
        if (state.docView === "trash") {
          renderDocsTrash(container);
          return;
        }
        const cols = el("div", "dps-cols-docs");
        cols.id = "dps-doc-view-pane";
        cols.setAttribute("role", "tabpanel");
        cols.setAttribute("aria-labelledby", "dps-doc-tab-docs");
        const tree = el("aside", "dps-tree-box");
        const treeHead = el("div", "dps-tree-head", `文档（${B().docs.length}）`);
        tree.append(treeHead);
        const items = docTree();
        if (!items.length) {
          tree.append(el("div", "dps-muted", "暂无文档：和 agent 沟通，由它创建并维护文档"));
        } else {
          const search = inputEl("search", "搜索文档标题", state.docSearchQ);
          search.classList.add("dps-doc-search");
          search.setAttribute("aria-label", "搜索文档标题");
          search.autocomplete = "off";
          search.spellcheck = false;
          const itemSlot = el("div", "dps-tree-items");
          // 标题模糊搜索：忽略大小写与首尾空白，标题包含关键字即匹配；只重绘列表，搜索框焦点不丢
          const drawTree = () => {
            const q = String(state.docSearchQ || "").trim().toLowerCase();
            const visible = q ? items.filter(({ d }) => String(d.title || "").toLowerCase().includes(q)) : items;
            treeHead.textContent = q ? `文档（${B().docs.length}）· 匹配 ${visible.length}` : `文档（${B().docs.length}）`;
            itemSlot.textContent = "";
            if (!visible.length) {
              itemSlot.append(el("div", "dps-muted dps-tree-empty", "没有匹配的文档"));
              return;
            }
            visible.forEach(({ d, depth }) => {
              const item = el("button", "dps-tree-item" + (d.id === state.docSelectedId ? " active" : ""));
              item.type = "button";
              item.style.paddingLeft = 8 + depth * 14 + "px";
              if (depth) item.append(el("span", "dps-tree-caret", "└"));
              item.append(icon(d.isOverview ? "overview" : "file"));
              item.append(el("span", "dps-tree-name", d.title));
              if (d.implContent) item.title = "双文本：业务规则 + 实现链路";
              if (d.isOverview) item.append(badge("固定", "creating"));
              else item.append(el("span", "dps-tree-code", d.code));
              item.addEventListener("click", () => { state.docSelectedId = d.id; state.docMode = "read"; state.docPart = "business"; renderAll(); });
              itemSlot.append(item);
            });
          };
          search.addEventListener("input", () => { state.docSearchQ = search.value; drawTree(); });
          search.addEventListener("search", () => { state.docSearchQ = search.value; drawTree(); });
          search.addEventListener("keydown", (e) => {
            if (e.key !== "Escape" || !search.value) return;
            e.preventDefault();
            e.stopPropagation();
            search.value = "";
            state.docSearchQ = "";
            drawTree();
          });
          tree.append(search, itemSlot);
          drawTree();
        }
        cols.append(tree);

        const right = el("div", "dps-card dps-doc-card");
        const doc = B().docs.find((x) => x.id === state.docSelectedId);
        if (!doc) right.append(el("div", "dps-empty", "在文档列表中选择一篇文档查看"));
        else if (state.docMode === "edit") renderDocEdit(right, doc);
        else if (state.docMode === "history") renderDocHistory(right, doc);
        else renderDocRead(right, doc);
        cols.append(right);
        container.append(cols);
        bindXref(container);
      }
      // 垃圾箱视图：只读查看已删除文档；可恢复回文档列表，或彻底删除（正文与历史版本一并清除）
      function renderDocsTrash(container) {
        const trashDocs = B().trashDocs || [];
        const cols = el("div", "dps-cols-docs");
        cols.id = "dps-doc-view-pane";
        cols.setAttribute("role", "tabpanel");
        cols.setAttribute("aria-labelledby", "dps-doc-tab-trash");
        const tree = el("aside", "dps-tree-box");
        tree.append(el("div", "dps-tree-head", `垃圾箱（${trashDocs.length}）`));
        cols.append(tree);
        const right = el("div", "dps-card dps-doc-card");
        if (!trashDocs.length) {
          tree.append(el("div", "dps-muted dps-tree-empty", "垃圾箱是空的"));
          right.append(emptyState("垃圾箱是空的", "在文档列表删除的文档会先移到垃圾箱，可在这里恢复；只有彻底删除后才会永久移除正文与历史版本。"));
        } else {
          const doc = trashDocs.find((d) => d.id === state.trashSelectedId) || trashDocs[0];
          state.trashSelectedId = doc.id;
          const list = el("div", "dps-tree-items");
          trashDocs.forEach((d) => {
            const item = el("button", "dps-tree-item" + (d.id === doc.id ? " active" : ""));
            item.type = "button";
            item.title = `删除于 ${fmtTime(d.deletedAt)}`;
            item.append(icon("trash"), el("span", "dps-tree-name", d.title), el("span", "dps-tree-code", d.code));
            item.addEventListener("click", () => {
              if (state.trashSelectedId === d.id) return;
              state.trashSelectedId = d.id;
              renderAll();
            });
            list.append(item);
          });
          tree.append(list);
          renderDocTrash(right, doc);
        }
        cols.append(right);
        container.append(cols);
        bindXref(container);
      }
      function trashPickerButton(current) {
        const trashDocs = B().trashDocs || [];
        const picker = btn("", "dps-btn dps-btn-sm dps-doc-switch", null, "trash");
        picker.append(el("span", "", "垃圾箱"), el("span", "dps-doc-count", String(trashDocs.length)), icon("chevron", "dps-doc-chev"));
        picker.title = "切换垃圾箱文档";
        picker.setAttribute("aria-haspopup", "menu");
        picker.setAttribute("aria-expanded", "false");
        picker.addEventListener("click", (e) => {
          e.stopPropagation();
          const items = [{ heading: `垃圾箱 · ${trashDocs.length} 篇` }];
          trashDocs.forEach((d) => {
            items.push({
              doc: { code: d.code, title: d.title, isOverview: false, active: d.id === current.id, icon: "trash" },
              onClick: () => {
                if (d.id === current.id) return;
                state.trashSelectedId = d.id;
                state.docView = "trash";
                state.docMode = "read";
                renderAll();
              }
            });
          });
          openPopMenu(picker, items);
        });
        return picker;
      }
      function renderDocTrash(right, doc) {
        const head = el("div", "dps-doc-head");
        const copy = el("div", "dps-doc-copy");
        const eyebrow = el("div", "dps-doc-eyebrow");
        eyebrow.append(
          el("span", "dps-code-chip", doc.code),
          badge(L.doc[doc.status] || doc.status, doc.status),
          el("span", "dps-doc-trash-at", `已删除 · ${fmtTime(doc.deletedAt)}`),
          el("span", "", `更新 ${fmtTime(doc.updatedAt)} · v${doc.version}`)
        );
        copy.append(el("h2", "dps-doc-title", doc.title), eyebrow);
        const acts = el("div", "dps-actions-cell dps-doc-acts");
        acts.append(trashPickerButton(doc));
        const restore = btn("恢复", "dps-btn-sm", () => restoreTrashDoc(doc), "back");
        restore.title = "恢复文档到文档列表";
        const purge = btn("彻底删除", "dps-btn-sm danger", () => confirmPurgeTrashDoc(doc), "trash");
        purge.title = "彻底删除文档及其历史版本（不可恢复）";
        acts.append(restore, purge);
        head.append(copy, acts);
        right.append(head, el("div", "dps-doc-trash-banner", "此文档在垃圾箱中，仅可查看：恢复后回到文档列表；彻底删除后正文与历史版本都无法恢复。"));
        const appendBody = (text, label) => {
          const view = el("div", "dps-doc-view dps-doc-paper");
          view.innerHTML = text ? mdToHtml(text, { hints: true }) : "";
          const firstH1 = view.firstElementChild;
          if (firstH1 && firstH1.tagName === "H1" && firstH1.textContent.trim() === String(doc.title).trim()) firstH1.remove();
          if (label) view.prepend(el("div", "dps-doc-impl-note", label));
          if (!text) view.append(el("div", "dps-muted dps-doc-ro-empty", "（无正文）"));
          right.append(view);
        };
        appendBody(doc.content);
        if (doc.implContent) appendBody(doc.implContent, "实现链路附卷 · 供 AI / 开发 / 排查按需读取");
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
        confirmModal("彻底删除文档", `确认彻底删除文档 ${doc.code}「${doc.title}」？彻底删除后正文与历史版本都无法恢复。`, () => {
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
      function docPickerButton(current) {
        const picker = btn("", "dps-btn dps-btn-sm dps-doc-switch", null, "file");
        picker.append(el("span", "", "文档列表"), el("span", "dps-doc-count", String(B().docs.length)), icon("chevron", "dps-doc-chev"));
        picker.title = "切换文档";
        picker.setAttribute("aria-haspopup", "menu");
        picker.setAttribute("aria-expanded", "false");
        picker.addEventListener("click", (e) => {
          e.stopPropagation();
          const items = [{ heading: `切换文档 · ${B().docs.length} 篇` }];
          docTree().forEach(({ d }) => {
            items.push({
              doc: { code: d.code, title: d.title, isOverview: !!d.isOverview, active: d.id === current.id },
              onClick: () => {
                if (d.id === current.id) return;
                state.docSelectedId = d.id;
                state.docMode = "read";
                state.docPart = "business";
                renderAll();
              }
            });
          });
          openPopMenu(picker, items);
        });
        return picker;
      }
      // 目录按钮：用单行入口 + 弹出章节列表替代铺开的 chip 云，避免长标题把正文挤到屏幕外
      function docTocButton(heads) {
        const toc = btn("", "dps-btn dps-btn-sm dps-doc-toc-btn", null, "list");
        toc.append(el("span", "", "目录"), el("span", "dps-doc-count", String(heads.length)), icon("chevron", "dps-doc-chev"));
        toc.title = `本文目录（${heads.length} 节）`;
        toc.setAttribute("aria-haspopup", "menu");
        toc.setAttribute("aria-expanded", "false");
        toc.addEventListener("click", (e) => {
          e.stopPropagation();
          openPopMenu(toc, [
            { heading: `本文目录 · ${heads.length} 节` },
            ...heads.map((h2, i) => ({
              toc: true, index: i + 1, label: h2.textContent,
              onClick: () => jumpToSection(h2)
            }))
          ]);
        });
        return toc;
      }
      // 双文本文档正文切换：业务规则（默认）↔ 实现链路附卷。没有 implContent 的文档不显示切换。
      function docPartTabs(doc) {
        const tabs = el("div", "dps-doc-parts");
        tabs.setAttribute("role", "tablist");
        tabs.setAttribute("aria-label", "文档正文切换");
        [
          { key: "business", label: "业务规则", title: "业务正文：给产品 / 运营 / 测试 / 业务开发的规则、计算、边界与待确认" },
          { key: "impl", label: "实现链路", title: "实现链路附卷：给 AI / 开发 / 排查的入口、调用链、表与源码索引" }
        ].forEach((p) => {
          const active = state.docPart === p.key;
          const tab = el("button", "dps-doc-part" + (active ? " active" : ""), p.label);
          tab.type = "button";
          tab.title = p.title;
          tab.setAttribute("role", "tab");
          tab.setAttribute("aria-selected", active ? "true" : "false");
          tab.addEventListener("click", () => {
            if (state.docPart === p.key) return;
            state.docPart = p.key;
            renderAll();
          });
          tabs.append(tab);
        });
        return tabs;
      }
      function renderDocRead(right, doc) {
        const hasImpl = Boolean(doc.implContent);
        if (!hasImpl) state.docPart = "business";
        const showingImpl = hasImpl && state.docPart === "impl";
        const bodyText = showingImpl ? doc.implContent : doc.content;
        const view = el("div", "dps-doc-view dps-doc-paper");
        view.innerHTML = bodyText ? mdToHtml(bodyText, { hints: true }) : "";
        // 正文首个一级标题与文档标题相同 → 不重复显示（标题已在头部）
        const firstH1 = view.firstElementChild;
        if (firstH1 && firstH1.tagName === "H1" && firstH1.textContent.trim() === String(doc.title).trim()) firstH1.remove();
        const heads = [...view.querySelectorAll("h2")];

        const head = el("div", "dps-doc-head");
        const copy = el("div", "dps-doc-copy");
        const eyebrow = el("div", "dps-doc-eyebrow");
        eyebrow.append(el("span", "dps-code-chip", doc.code), badge(L.doc[doc.status], doc.status), el("span", "", `更新 ${fmtTime(doc.updatedAt)} · v${doc.version}`));
        copy.append(el("h2", "dps-doc-title", doc.title), eyebrow);
        if (hasImpl) copy.append(docPartTabs(doc));
        const acts = el("div", "dps-actions-cell dps-doc-acts");
        if (B().docs.length) acts.append(docPickerButton(doc));
        if (heads.length) acts.append(docTocButton(heads));
        const aiBtn = btn(doc.content || doc.implContent ? "修改" : "撰写", "ai dps-btn-sm", () => pickDocsForSession(doc), "sparkles");
        aiBtn.title = `选择一篇或多篇文档，在绑定工作区新建文档会话：和 agent 沟通后由它总结写入所选文档正文（自动留版）`;
        acts.append(aiBtn);
        const menu = [
          { label: "编辑", icon: "edit", onClick: () => { state.docMode = "edit"; renderAll(); } },
          { label: "历史", icon: "history", onClick: () => { state.docMode = "history"; renderAll(); } }
        ];
        if (!doc.isOverview) {
          menu.push({ sep: true }, {
            label: "删除", icon: "trash", danger: true, onClick: () => {
              confirmModal("删除文档", `确认将文档 ${doc.code}「${doc.title}」移入垃圾箱？可在垃圾箱中恢复或彻底删除。`, () => {
                return rpc("doc.delete", { id: doc.id }).then(() => {
                  state.docSelectedId = null;
                  closeDrawer();
                  return reloadBundle().then(() => {
                    renderAll();
                    toast("文档已移入垃圾箱");
                  });
                });
              }, true, "移入垃圾箱");
            }
          });
        }
        acts.append(rowMenuBtn(menu, "更多操作"));
        head.append(copy, acts);
        right.append(head);
        if (showingImpl) right.append(el("div", "dps-doc-impl-note", "实现链路附卷 · 供 AI / 开发 / 排查按需读取；业务规则看「业务规则」页"));
        right.append(view);
        if (!doc.content && !doc.implContent) {
          view.append(emptyState("还是一篇空文档", "正文由 agent 在沟通后总结写入：和 agent 聊聊文档内容，由它起草并保存。", [
            btn("撰写", "ai", () => pickDocsForSession(doc), "sparkles")
          ]));
        } else if (!bodyText) {
          view.append(el("div", "dps-muted dps-doc-ro-empty", showingImpl ? "这篇文档还没有实现链路附卷。" : "这篇文档还没有业务正文。"));
        }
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
        bodyField.append(el("label", "", "业务正文 content（Markdown · 由 agent 总结写入）"));
        const note = el("div", "dps-doc-ai-note");
        note.append(icon("sparkles"), el("span", "", "正文不支持直接手写：和 agent 沟通后由它总结写入并自动留版"));
        note.append(el("span", "dps-spacer"));
        note.append(btn(doc.content ? "修改" : "撰写", "ai dps-btn-sm", () => pickDocsForSession(doc), "sparkles"));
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
        if (doc.implContent) {
          const implField = el("div", "dps-field");
          implField.append(el("label", "", "实现链路附卷 implContent（Markdown · 由 agent 总结写入，AI / 开发按需读取）"));
          const implPreview = el("div", "dps-doc-view dps-doc-paper dps-doc-ro");
          implPreview.innerHTML = mdToHtml(doc.implContent, { hints: true });
          const implFirstH1 = implPreview.firstElementChild;
          if (implFirstH1 && implFirstH1.tagName === "H1" && implFirstH1.textContent.trim() === String(doc.title).trim()) implFirstH1.remove();
          implField.append(implPreview);
          form.append(implField);
        }
        box.append(form);
        const actions = el("div", "dps-dialog-actions");
        actions.append(
          btn("取消", "", () => { state.docMode = "read"; renderAll(); }),
          btn("保存", "primary", () => {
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
            const revContent = rev.content || "";
            preview.textContent = revContent.slice(0, 120) + (revContent.length > 120 ? "…" : "");
            if (rev.implContent) preview.textContent += `\n＋ 实现链路附卷（${rev.implContent.length} 字）`;
            row.append(preview);
            const foot = el("div", "dps-dialog-actions");
            foot.append(
              btn("查看", "dps-btn-sm", () => {
                const view = el("div", "dps-doc-view");
                view.innerHTML = mdToHtml(rev.content || "");
                row.append(view);
                if (rev.implContent) {
                  row.append(el("div", "dps-doc-impl-note", "以下为实现链路附卷"));
                  const implView = el("div", "dps-doc-view");
                  implView.innerHTML = mdToHtml(rev.implContent);
                  row.append(implView);
                }
              }),
              btn("回滚", "dps-btn-sm", () => {
                confirmModal("回滚", `确认把文档回滚到 r${rev.revision}？当前内容会先自动留档。`, () => {
                  rpc("doc.rollback", { id: doc.id, revision: rev.revision })
                    .then(() => { closeDrawer(); state.docMode = "read"; reloadBundle().then(renderAll); toast("已回滚"); });
                });
              })
            );
            row.append(foot);
            box.append(row);
          });
          box.append(btn("返回", "", () => { state.docMode = "read"; renderAll(); }, "arrow"));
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
              if (doc) { state.tab = "docs"; state.docView = "docs"; state.docSelectedId = doc.id; state.docMode = "read"; state.docPart = "business"; renderAll(); return; }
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
                state.docPart = "business";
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
          const goBreak = btn(unsplitted.length > 1 ? `批量拆成任务 (${unsplitted.length})` : "拆成任务", "ai dps-btn-sm", () => splitInSessionHint(), "sparkles");
          goBreak.title = "请在会话中让 agent 拆分任务（结果仍需人工审批）";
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
              const split = btn("拆成任务", "dps-btn-sm ai", () => splitInSessionHint(), "sparkles");
              split.title = `请在会话中让 agent 为 ${r.code} 拆分任务（结果仍需人工审批）`;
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
              ...(count ? [{ label: "补充拆任务", icon: "sparkles", onClick: () => splitInSessionHint() }] : []),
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
            chip.addEventListener("click", () => { state.docSelectedId = d.id; state.docMode = "read"; state.docPart = "business"; goTab("docs"); });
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
          renderAll();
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
              renderAll();
            });
            chips.append(chip);
          });
          const chosen = pending.filter((r) => !state.breakdownOff.has(r.id));
          const go = btn("拆成任务", "ai dps-btn-sm", () => splitInSessionHint(), "sparkles");
          go.disabled = !chosen.length;
          go.title = "请在会话中让 agent 拆分任务（结果仍需人工审批）";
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
              menuItems.push({ label: "拆子任务", icon: "sparkles", onClick: () => splitInSessionHint() });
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
      // 任务变更后的状态提示（只提示，不自动改状态）
      function afterTaskMutation(data) {
        if (!data) return;
        if (data.statusHint) toast(data.statusHint);
      }
      // 审核未提交代码（固定入口）：不选任务，固定审核当前工作区未提交的改动；确认后直接落库并新建独立审核会话
      function confirmWorkspaceReview() {
        confirmModal(
          "审核改动",
          "将审核当前工作区未提交的代码改动：重点检查是否存在额外的问题、整体流程是否正常。确认后将落库审核记录并新建独立审核会话；不关联任务，不改变任务状态。",
          () => startWorkspaceReview(),
          false,
          "确认"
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
            const cs = review.changeSet || res.changeSet || {};
            const scope = cs.available ? `${cs.stat}，HEAD ${cs.head}` : `变更集快照不可用（${cs.error || "未知原因"}）`;
            return reloadBundle().then(() => {
              goTab("reviews");
              const current = (B().reviews || []).find((r) => r.id === review.id) || review;
              const existing = reviewLinkedSessionIds(current);
              if (!res.created && existing.length) {
                toast(`审核 ${review.code} 已在进行中，已为你打开审核会话`);
                if (!openHostSession(existing[0], {}, () => toast("无法自动打开审核会话，请在左侧工作区列表点击该会话", true))) {
                  toast("无法自动打开审核会话，请在左侧工作区列表点击该会话", true);
                }
                return;
              }
              toast(res.created
                ? `审核 ${review.code} 已落库（${scope}），正在新建独立审核会话…`
                : `审核 ${review.code} 已在进行中，正在新建独立审核会话…`);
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
          toast(`审核 ${active.code} 已在进行中，已为你打开审核详情`);
          openReviewDetail(active);
          return;
        }
        if (reviewStartLocks.has(task.id)) return;
        reviewStartLocks.add(task.id);
        rpc("review.start", { projectId: B().project.id, taskId: task.id, type, sessionIds: sessionIds || [], createdBy: "user" })
          .then((res) => {
            state.selectedReviewId = res.review.id;
            if (!res.created) {
              toast(`审核 ${res.review.code} 已在进行中，已为你打开审核详情`);
              return reloadBundle().then(() => goTab("reviews"));
            }
            const cs = (res.review && res.review.changeSet) || res.changeSet || {};
            const scope = cs.available ? `${cs.stat}，HEAD ${cs.head}` : `变更集快照不可用（${cs.error || "未知原因"}）`;
            toast(`审核 ${res.review.code} 已落库（${scope}），正在新建独立审核会话…`);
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
      function pickTaskForReview(title, cb) {
        const list = B().tasks.filter((t) => t.status !== "cancelled" && !t.splitPending && !taskActiveReview(t));
        if (!list.length) { toast("没有可发起审核的任务（进行中的审核可直接到审核页查看）", true); return; }
        openDrawer((d) => {
          d.append(el("h3", "", title));
          list.forEach((t) => {
            const row = btn(`${t.code}  ${t.title}`, "dps-btn", () => { closeDrawer(); cb(t); });
            row.style.justifyContent = "flex-start";
            row.style.marginBottom = "4px";
            row.append(taskStatusBadge(t), el("span", "dps-muted", (t.progress || 0) + "%"));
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
          submitLabel: "提交",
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
              const execBtn = btn("执行", "dps-btn-sm ai", () => { closeDrawer(); startSession({ kind: "execute", taskCode: task.code, toast: `正在新建执行会话（${task.code}）…` }); }, "sparkles");
              execBtn.title = "在绑定工作区新建执行会话并预填 execute.md 提示词";
              statusActs.append(execBtn);
              statusActs.append(btn("审核改动", "dps-btn-sm", () => { closeDrawer(); startReview(task, "working-tree"); }, "review"));
              statusActs.append(btn("按会话审核", "dps-btn-sm", () => { closeDrawer(); pickSessionsForReview(task); }, "sessions"));
            }
            const dangerItems = [
              { label: "取消", icon: "undo", danger: true, onClick: () => { closeDrawer(); updateTaskStatus(task, "cancelled"); } },
              {
                label: "删除", icon: "trash", danger: true, onClick: () => {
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
          hoBtns.append(btn("提交", "dps-btn-sm", () => {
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
              const splitBtn = btn("拆分", "dps-btn-sm ai", () => { closeDrawer(); splitInSessionHint(); }, "sparkles");
              splitBtn.title = "请在会话中让 agent 拆分任务（结果仍需人工审批）";
              subActs.append(splitBtn);
            }
            subActs.append(btn("添加", "dps-btn-sm", () => { closeDrawer(); taskForm(task); }, "plus"));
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

      // ---- Tab：审核（先落库 → agent 分析 → 自动联动；验收 / 打回 / 忽略意见由人裁决） ----
      function renderReviews(container, headSlot) {
        headSlot.append(pageHead("审核", "「审核改动」审核当前工作区未提交的代码，确认后直接新建独立审核会话（不关联任务）。结论留在本页，由人验收或打回", [
          btn("审核改动", "primary", () => confirmWorkspaceReview(), "review")
        ]));
        const reviews = (B().reviews || []).slice().sort((a, b) => String(b.startedAt || "").localeCompare(String(a.startedAt || "")));
        if (!reviews.length) {
          container.append(emptyState("还没有审核记录", "点右上角「审核改动」确认后直接发起（不关联任务、不选任务），或在任务行点「审核」；落库后一键启动独立审核会话让 agent 分析。", [
            btn("任务", "", () => goTab("tasks"), null, "arrow")
          ]));
          return;
        }
        const selected = reviews.find((r) => r.id === state.selectedReviewId) || reviews[0];
        const cols = el("div", "dps-cols-reviews");
        const list = el("div", "dps-rv-list");
        reviews.forEach((rv) => {
          const item = el("button", "dps-rv-item" + (rv.id === selected.id ? " active" : ""));
          item.type = "button";
          const top = el("div", "dps-rv-top");
          top.append(el("b", "", rv.code), badge(rv.stale ? "已过期" : (L.review[rv.status] || rv.status), rv.stale ? "stale" : rv.status));
          item.append(
            top,
            el("div", "dps-rv-title", rv.taskCode ? `${rv.taskCode} ${rv.taskTitle || ""}` : "当前工作区未提交代码（不关联任务）"),
            el("div", "dps-rv-meta", `${L.reviewType[rv.type] || rv.type} · ${fmtTime(rv.finishedAt || rv.startedAt)}`)
          );
          item.addEventListener("click", () => { state.selectedReviewId = rv.id; renderAll(); });
          list.append(item);
        });
        cols.append(list, reviewDetail(selected, reviews));
        container.append(cols);
      }
      // 审核记录列表按钮：宽屏有左侧记录列表时隐藏，窄屏由它弹出菜单切换记录（交互与文档页的「文档列表」一致）
      function reviewPickerButton(current, reviews) {
        const picker = btn("", "dps-btn dps-btn-sm dps-rv-switch", null, "review");
        picker.append(el("span", "", "记录"), el("span", "dps-doc-count", String(reviews.length)), icon("chevron", "dps-rv-chev"));
        picker.title = "切换审核记录";
        picker.setAttribute("aria-haspopup", "menu");
        picker.setAttribute("aria-expanded", "false");
        picker.addEventListener("click", (e) => {
          e.stopPropagation();
          const items = [{ heading: `切换审核记录 · ${reviews.length} 条` }];
          reviews.forEach((rv) => {
            items.push({
              review: {
                icon: "review",
                code: rv.code,
                title: rv.taskCode ? `${rv.taskCode} ${rv.taskTitle || ""}` : "当前工作区未提交代码（不关联任务）",
                active: rv.id === current.id,
                meta: [
                  badge(rv.stale ? "已过期" : (L.review[rv.status] || rv.status), rv.stale ? "stale" : rv.status),
                  el("span", "", `${L.reviewType[rv.type] || rv.type} · ${fmtTime(rv.finishedAt || rv.startedAt)}`)
                ]
              },
              onClick: () => {
                if (rv.id === current.id) return;
                state.selectedReviewId = rv.id;
                renderAll();
              }
            });
          });
          openPopMenu(picker, items);
        });
        return picker;
      }
      function reviewDetail(rv, reviews) {
        const task = B().tasks.find((t) => t.id === rv.taskId);
        const card = cardEl(
          `${rv.code} · ${L.reviewType[rv.type] || rv.type}`,
          `对象 ${rv.taskCode ? `${rv.taskCode}「${rv.taskTitle || ""}」` : "当前工作区未提交代码（不关联任务）"} · 发起 ${fmtTime(rv.startedAt)}${rv.finishedAt ? " · 完成 " + fmtTime(rv.finishedAt) : ""} · 发起方 ${rv.createdBy === "agent" ? "agent" : "人"}`,
          [reviewPickerButton(rv, reviews)]
        );
        const st = el("div", "dps-meta-line");
        st.append(badge(rv.stale ? "已过期" : (L.review[rv.status] || rv.status), rv.stale ? "stale" : rv.status));
        if (rv.conformance) st.append(el("span", "", "符合度"), badge(L.conformance[rv.conformance] || rv.conformance, rv.conformance === "yes" ? "st-done" : rv.conformance === "no" ? "rejected" : "draft"));
        if (["requested", "running"].includes(rv.status) && !rv.stale) st.append(el("span", "dps-muted", "等待 agent 分析（/pm review " + rv.code + "）"));
        card.append(st);

        // 变更集快照（Host 侧只读 git：HEAD / 文件 / +/- / diff 哈希）
        const cs = rv.changeSet || {};
        const box = el("div", "dps-box");
        const hd = el("div", "dps-handoff-head");
        hd.append(el("b", "", "变更集快照"));
        if (cs.available) hd.append(el("span", "dps-code", "HEAD " + cs.head), el("span", "dps-code", "diff " + cs.diffHash), el("span", "", cs.stat || ""));
        else hd.append(el("span", "dps-muted", cs.error || "不可用"));
        box.append(hd);
        if (cs.available && (cs.files || []).length) {
          const fl = el("div", "dps-files");
          cs.files.forEach((f) => {
            const s = el("span", "dps-file", `${f.status} ${f.path} `);
            s.append(el("b", "", "+" + f.add), el("i", "", " −" + f.del));
            fl.append(s);
          });
          box.append(fl);
        }
        card.append(box);

        const copyCmd = () => {
          const text = `/pm review ${rv.code}`;
          if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast("已复制：" + text)).catch(() => toast(text));
          else toast(text);
        };
        if (["requested", "running"].includes(rv.status) && !rv.stale) {
          const rvActs = el("div", "dps-dialog-actions");
          rvActs.style.justifyContent = "flex-start";
          rvActs.style.marginTop = "10px";
          const existingSessionIds = reviewLinkedSessionIds(rv);
          if (existingSessionIds.length) {
            // 已发起过审核会话：不再显示「发起审核会话」主按钮，改为打开已有会话，避免重复新建
            const openAi = btn("打开", "ai", () => {
              if (!openHostSession(existingSessionIds[0], {}, () => toast("无法自动打开审核会话，请在左侧工作区列表点击该会话", true))) {
                toast("无法自动打开审核会话，请在左侧工作区列表点击该会话", true);
              }
            }, "sparkles");
            openAi.title = "打开已为该审核新建的审核会话，不再重复发起";
            rvActs.append(openAi, el("span", "dps-muted", rv.taskCode ? "审核会话已发起；agent 提交结论后任务状态会自动更新" : "审核会话已发起；agent 提交结论后结果会显示在这里"));
          } else {
            const goAi = btn("发起审核", "ai", () => startSession({ kind: rv.type === "sessions" ? "review-sessions" : "review", reviewCode: rv.code, taskCode: rv.taskCode || "", sessionIds: rv.sessionIds || [], toast: `正在新建审核会话（${rv.code}）…` }), "sparkles");
            goAi.title = "在绑定工作区新建审核会话并预填审核提示词";
            rvActs.append(goAi, btn("复制指令", "", copyCmd), el("span", "dps-muted", "发送后 agent 会按五维清单分析并自动写回结论"));
          }
          card.append(rvActs);
          return card;
        }

        if (rv.summary) {
          const s = el("div", "dps-callout " + (rv.status === "passed" ? "ok" : "warn"));
          s.style.marginTop = "10px";
          const verdictTitle = rv.status === "passed"
            ? (task ? "审核通过：任务进入 / 保持待验收，等待你验收" : "审核通过：当前改动未发现阻断问题")
            : (task ? "审核不通过：任务已自动打回进行中，审核意见已写入任务描述" : "审核不通过：当前改动存在问题，请按意见修复后重新审核");
          s.append(el("b", "", verdictTitle));
          s.append(el("div", "", rv.summary));
          card.append(s);
        }
        // 五维审核结果
        const findings = rv.findings || [];
        card.append(el("div", "dps-sub", "五维审核结果" + (findings.length ? "" : "（报告未包含 findings）")));
        DIMS.forEach(([dim, label]) => {
          const fs = findings.filter((f) => dimOf(f.category) === dim);
          const row = el("div", "dps-finding" + (fs.length ? " has" : ""));
          const body = el("div");
          body.append(el("div", "dps-f-title", label));
          fs.forEach((f) => body.append(findingRow(rv, f)));
          if (!fs.length) body.append(el("div", "dps-f-detail", "未发现问题"));
          row.append(el("span", "dps-finding-count", fs.length ? String(fs.length) : "✓"), body);
          card.append(row);
        });
        // 会话要求逐条核对（按会话审核）
        if ((rv.expectations || []).length) {
          card.append(el("div", "dps-sub", "会话要求逐条核对"));
          const wrap = el("div", "dps-table-wrap");
          const table = el("table", "dps-table");
          const thead = el("thead");
          const hr = el("tr");
          ["要求", "来源", "状态", "证据 / 说明"].forEach((x) => hr.append(el("th", "", x)));
          thead.append(hr);
          table.append(thead);
          const tbody = el("tbody");
          rv.expectations.forEach((e) => {
            const tr = el("tr");
            tr.append(el("td", "", e.text));
            const src = e.source || {};
            const s = B().sessions.find((x) => x.sessionId === src.sessionId);
            tr.append(el("td", "", s ? `${s.title} · ${src.role === "assistant" ? "助手" : "用户"}` : (src.sessionId || "-")));
            const stTd = el("td");
            stTd.append(badge(L.exp[e.status] || e.status, e.status === "met" ? "st-done" : e.status === "unmet" ? "rejected" : "draft"));
            tr.append(stTd, el("td", "", e.evidence || "-"));
            tbody.append(tr);
          });
          table.append(tbody);
          wrap.append(table);
          card.append(wrap);
        }
        // 规范沉淀建议
        if ((rv.specSuggestions || []).length) {
          card.append(el("div", "dps-sub", "规范沉淀建议（避免重复问题）"));
          rv.specSuggestions.forEach((sg, i) => {
            const row = el("div", "dps-box");
            const h = el("div", "dps-handoff-head");
            h.append(el("b", "", sg.title), badge(L.specCat[sg.category] || sg.category));
            h.append(el("span", "dps-spacer"));
            h.append(sg.applied ? badge("已采纳", "st-done") : btn("采纳", "dps-btn-sm accept", () => decide(rv, "apply_spec", { suggestionIndex: i }), "check"));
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
        // 人的动作：验收通过 / 打回（仅关联任务）；未关联任务可重新审核当前改动；关闭与复制指令收进 ⋯ 菜单
        const actions = el("div", "dps-dialog-actions");
        actions.style.marginTop = "14px";
        if (!task && ["passed", "failed", "changes_requested"].includes(rv.status)) {
          actions.append(btn("重审", "primary", () => confirmWorkspaceReview(), "review"));
        }
        if (rv.status === "passed" && task && task.status === "review") {
          actions.append(btn("通过", "accept", () => decide(rv, "accept"), "check"));
        }
        if (rv.status === "passed" && task) {
          actions.append(btn("打回", "warn", () => formModal({
            title: `打回 ${task ? task.code : ""}`,
            submitLabel: "打回",
            submitCls: "danger-solid",
            fields: [{ key: "note", label: "打回意见（写入任务交接）", type: "textarea" }],
            onSubmit: (v) => rpc("review.decide", { id: rv.id, action: "reject", note: v.note }).then((res) => { toast("已打回，任务回到进行中"); state.selectedReviewId = rv.id; return reloadBundle().then(renderAll).then(() => afterTaskMutation(res)); })
          })));
        }
        actions.append(el("span", "dps-spacer"));
        const more = [{ label: "复制指令", icon: "file", onClick: copyCmd }];
        if (rv.status !== "closed") more.push({ label: "关闭", icon: "check", onClick: () => decide(rv, "close") });
        actions.append(rowMenuBtn(more, "更多操作"));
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
      // 任务详情的按会话审核入口：多选已关联会话 → 落库（agent 用 pm_session_read 读取内容逐条核对）；会话列表的审核走 startReview
      function pickSessionsForReview(task) {
        if (!task) return;
        const sessions = B().sessions || [];
        if (!sessions.length) { toast("还没有会话记录：先从文档 / 任务 / 审核页发起会话", true); return; }
        openDrawer((d) => {
          d.classList.add("wide");
          d.append(el("h3", "", `按会话审核：选择会话 → ${task.code}`));
          d.append(el("div", "dps-muted", "agent 会读取所选会话内容，抽取「要求清单」逐条核对改动是否符合；这里只列出从工作台发起的会话记录。"));
          const boxes = [];
          sessions.forEach((s) => {
            const row = el("label", "dps-check dps-check-row");
            const cb = el("input"); cb.type = "checkbox"; cb.checked = state.selectedSessions.includes(s.sessionId);
            row.append(cb, el("span", "dps-check-text", s.title), el("span", "dps-muted", `${(s.expectations || []).length} 条要求`));
            boxes.push({ cb, s });
            d.append(row);
          });
          const actions = el("div", "dps-dialog-actions");
          actions.append(btn("取消", "", closeDrawer));
          actions.append(btn("审核", "primary", () => {
            const sel = boxes.filter((b) => b.cb.checked).map((b) => b.s.sessionId);
            if (!sel.length) { toast("请至少选择一个会话", true); return; }
            state.selectedSessions = sel;
            closeDrawer();
            startReview(task, "sessions", sel);
          }));
          d.append(actions);
        });
      }

      // ---- Tab：会话（项目 ↔ DSH 会话记录） ----
      function renderSessions(container, headSlot) {
        const sessions = B().sessions || [];
        // 选择只对当前项目现有的会话有效（项目切换 / 关联被移除后自动收敛）
        const validIds = new Set(sessions.map((s) => s.sessionId));
        state.selectedSessions = state.selectedSessions.filter((id) => validIds.has(id));
        const clearAllBtn = btn("一键删除", "danger", () => {
          if (!sessions.length) return;
          confirmModal("一键删除",
            `将删除本项目全部 ${sessions.length} 条会话纪要关联。只删除工作台里的纪要记录，不会删除 DSH 会话，也不影响任务、审核记录。`,
            () => rpc("session.unlinkMany", { projectId: B().project.id, all: true }).then((res) => {
              state.selectedSessions = [];
              closeDrawer();
              return reloadBundle().then(renderAll).then(() => toast(`已删除 ${res.removed} 条会话关联`));
            }), true, "删除");
        }, "trash");
        clearAllBtn.disabled = !sessions.length;
        clearAllBtn.title = sessions.length
          ? `删除本项目全部 ${sessions.length} 条会话纪要关联（不删除 DSH 会话）`
          : "当前项目没有会话关联";
        headSlot.append(pageHead("会话", "工作台发起的会话纪要；直接在 agent 中发起的会话不关联；勾选后可批量删除或审核", [
          clearAllBtn,
          btn("新建", "ai", () => startSession({ kind: "custom", toast: "正在新建会话…" }), "sparkles")
        ]));

        if (!sessions.length) {
          container.append(emptyState("还没有会话记录", "可从文档 / 任务 / 审核页发起会话，或在会话页新建；只有从工作台发起的会话会登记，直接在 agent 中发起的会话不关联。", [
            btn("新建", "ai", () => startSession({ kind: "custom", toast: "正在新建会话…" }), "sparkles")
          ]));
        }
        // 批量操作条：勾选会话后可审核或批量删除
        const boxes = [];
        const reviewSelBtn = btn("审核", "", () => {
          if (!state.selectedSessions.length) return;
          pickTaskForReview(`选择要审核的任务（对照所选 ${state.selectedSessions.length} 个会话）`, (t) => startReview(t, "sessions", state.selectedSessions.slice()));
        }, "review");
        const deleteSelBtn = btn("删除", "", () => {
          const chosen = sessions.filter((s) => state.selectedSessions.includes(s.sessionId));
          if (!chosen.length) return;
          confirmModal("删除所选会话关联",
            `将删除所选的 ${chosen.length} 条会话纪要关联。只删除工作台里的纪要记录，不会删除 DSH 会话，也不影响任务、审核记录。`,
            () => rpc("session.unlinkMany", { projectId: B().project.id, ids: chosen.map((s) => s.id) }).then((res) => {
              const removed = new Set(chosen.map((s) => s.sessionId));
              state.selectedSessions = state.selectedSessions.filter((id) => !removed.has(id));
              closeDrawer();
              return reloadBundle().then(renderAll).then(() => toast(`已删除 ${res.removed} 条会话关联`));
            }), true, "删除");
        }, "trash");
        const bar = el("div", "dps-sess-bar");
        const selectAllLabel = el("label", "dps-check");
        const selectAll = el("input");
        selectAll.type = "checkbox";
        selectAll.setAttribute("aria-label", "全选会话");
        selectAllLabel.append(selectAll, el("span", "", "全选"));
        const selCount = el("span", "dps-muted", "");
        bar.append(selectAllLabel, selCount, el("span", "dps-spacer"), reviewSelBtn, deleteSelBtn);
        const syncSelection = () => {
          const n = state.selectedSessions.length;
          boxes.forEach(({ cb, s }) => { cb.checked = state.selectedSessions.includes(s.sessionId); });
          selectAll.checked = sessions.length > 0 && n === sessions.length;
          selectAll.indeterminate = n > 0 && n < sessions.length;
          selCount.textContent = n ? `已选 ${n} / ${sessions.length}` : `共 ${sessions.length} 条`;
          reviewSelBtn.disabled = n === 0;
          reviewSelBtn.className = "dps-btn" + (n ? " primary" : "");
          reviewSelBtn.title = n ? `按已勾选的 ${n} 个会话核对改动` : "先勾选下方会话记录";
          const reviewLabel = reviewSelBtn.querySelector("span");
          if (reviewLabel) reviewLabel.textContent = n ? `审核 (${n})` : "审核";
          deleteSelBtn.disabled = n === 0;
          deleteSelBtn.className = "dps-btn" + (n ? " danger" : "");
          deleteSelBtn.title = n ? `删除勾选的 ${n} 条会话纪要关联（不删除 DSH 会话）` : "先勾选下方会话记录";
          const deleteLabel = deleteSelBtn.querySelector("span");
          if (deleteLabel) deleteLabel.textContent = n ? `删除 (${n})` : "删除";
        };
        selectAll.addEventListener("change", () => {
          state.selectedSessions = selectAll.checked ? sessions.map((s) => s.sessionId) : [];
          syncSelection();
        });
        if (sessions.length) container.append(bar);
        sessions.forEach((s) => {
          const card = el("div", "dps-card dps-sess");
          const headRow = el("div", "dps-sess-head");
          // 多选（按会话审核 / 批量移除关联）
          const sel = el("input");
          sel.type = "checkbox";
          sel.checked = state.selectedSessions.includes(s.sessionId);
          sel.title = "勾选后可批量删除或审核";
          sel.setAttribute("aria-label", `勾选会话「${s.title}」`);
          boxes.push({ cb: sel, s });
          sel.addEventListener("change", () => {
            if (sel.checked) { if (!state.selectedSessions.includes(s.sessionId)) state.selectedSessions.push(s.sessionId); }
            else state.selectedSessions = state.selectedSessions.filter((x) => x !== s.sessionId);
            syncSelection();
          });
          headRow.append(sel, el("b", "", s.title));
          headRow.append(el("span", "dps-muted", fmtTime(s.linkedAt)));
          if (s.deviceName) headRow.append(el("span", "dps-muted", "设备 " + s.deviceName));
          const sid = el("span", "dps-code", String(s.sessionId).slice(0, 18) + (String(s.sessionId).length > 18 ? "…" : ""));
          sid.title = s.sessionId + "（点击复制完整 id）";
          sid.style.cursor = "pointer";
          sid.addEventListener("click", () => {
            navigator.clipboard?.writeText(String(s.sessionId)).then(() => toast("会话 id 已复制")).catch(() => {});
          });
          headRow.append(sid, el("span", "dps-spacer"), rowMenuBtn([
            {
              label: "删除", icon: "trash", danger: true, onClick: () => {
                confirmModal("删除会话记录", `确认删除「${s.title}」？只删除工作台里的会话纪要记录，不会删除 DSH 会话，也不影响任务、审核记录。`, () => {
                  rpc("session.unlink", { id: s.id }).then(() => {
                    state.selectedSessions = state.selectedSessions.filter((x) => x !== s.sessionId);
                    closeDrawer();
                    return reloadBundle().then(renderAll);
                  }).then(() => toast("已删除"));
                }, true, "删除");
              }
            }
          ], `更多操作（${s.title}）`));
          card.append(headRow);
          if (s.summary) {
            const body = el("div", "dps-doc-view");
            body.innerHTML = mdToHtml(s.summary);
            card.append(body);
          }
          if (s.decisions || s.outputs) {
            const details = el("details", "dps-details");
            details.append(el("summary", "", "关键决策与产出"));
            if (s.decisions) {
              details.append(el("div", "dps-sub", "关键决策"));
              const d = el("div", "dps-doc-view");
              d.innerHTML = mdToHtml(s.decisions);
              details.append(d);
            }
            if (s.outputs) {
              details.append(el("div", "dps-sub", "产出 / 下一步"));
              const o = el("div", "dps-doc-view");
              o.innerHTML = mdToHtml(s.outputs);
              details.append(o);
            }
            card.append(details);
          }
          // 要求清单（按会话审核的依据）+ 关联审核 + 引用
          if (Array.isArray(s.expectations) && s.expectations.length) {
            const ex = el("div", "dps-meta-line");
            ex.style.marginTop = "8px";
            ex.append(el("span", "", "要求清单"));
            s.expectations.forEach((x) => ex.append(el("span", "dps-tag", x)));
            card.append(ex);
          }
          if (Array.isArray(s.reviewRefs) && s.reviewRefs.length) {
            const rr = el("div", "dps-meta-line");
            rr.append(el("span", "", "关联审核"));
            s.reviewRefs.forEach((code) => {
              const b = badge(code, "confirmed");
              b.style.cursor = "pointer";
              b.addEventListener("click", () => { const rv = (B().reviews || []).find((x) => x.code === code); if (rv) { state.selectedReviewId = rv.id; goTab("reviews"); } });
              rr.append(b);
            });
            card.append(rr);
          }
          if (Array.isArray(s.refs) && s.refs.length) {
            const refs = el("div", "dps-meta-line");
            refs.append(el("span", "", "引用"));
            s.refs.forEach((code) => {
              const b = el("span", "dps-xref", code);
              b.setAttribute("data-code", code);
              refs.append(b);
            });
            card.append(refs);
          }
          container.append(card);
        });
        if (sessions.length) syncSelection();

        bindXref(container);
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
      function renderActivity(container, headSlot) {
        headSlot.append(pageHead("动态", "文档、任务 / 子任务、审核、会话等操作留痕"));
        const card = el("div", "dps-card");
        card.append(activityList(B().activity || []));
        container.append(card);
      }

      // ---- 渲染 ----
      const disposers = [];
      function renderAll() {
        closePopMenu();
        if (!headEl || !mainEl) return;
        headEl.textContent = "";
        mainEl.textContent = "";
        shellEl.classList.toggle("no-side", !state.bundle);
        const section = el("div", "dps-section");
        const headSlot = el("div", "dps-page-slot");
        const main = el("main", "dps-main");
        const body = el("div");
        main.append(body);
        section.append(headSlot, main);
        if (state.bundle) {
          headEl.append(buildSide());
          renderProjectDetail(body, headSlot);
        } else {
          renderProjectList(body, headSlot);
        }
        mainEl.append(section);
      }

      function build() {
        root = el("div", "dps-root");
        root.id = ROOT_ID;
        shellEl = el("div", "dps-shell");
        headEl = el("div", "dps-side-slot");
        mainEl = el("div", "dps-body");
        drawer = el("div", "dps-drawer dps-hidden");
        toastWrap = el("div", "dps-toast-wrap");
        toastWrap.setAttribute("role", "status");
        toastWrap.setAttribute("aria-live", "polite");
        popMenuEl = el("div", "dps-pop-menu dps-hidden");
        popMenuAnchor = null;
        shellEl.append(headEl, mainEl, drawer, toastWrap);
        root.append(shellEl, popMenuEl);
        const onDocClick = () => closePopMenu();
        const onDocKey = (e) => {
          if (e.key === "Escape") {
            if (popMenuEl && !popMenuEl.classList.contains("dps-hidden")) { closePopMenu(); return; }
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
