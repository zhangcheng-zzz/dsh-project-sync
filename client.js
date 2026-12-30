// dsh-project-sync — 跨设备项目管理工作台 + 内置云效工作台（原型版 UI，无构建步骤，原生 DOM + 宿主 React 挂载；云效段见文件末尾）
window.__ModuleLoader__.load({
  id: "dsh-project-sync",
  factory(require) {
    const React = (() => { try { return require("react"); } catch { return null; } })();
    const h = React ? React.createElement : null;
    // 宿主 Client 的共享模块表提供 react-dom/client（与 React 同源，不另装依赖）；取不到时 toast 走旧命令式实现。
    const ReactDomClient = (() => { try { return require("react-dom/client"); } catch { return null; } })();
    const ReactDom = (() => { try { return require("react-dom"); } catch { return null; } })();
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
      ".dps-doc-view blockquote{margin:.6em 0;padding:8px 12px;border-left:3px solid var(--dps-brand-solid);border-radius:0 8px 8px 0;background:var(--dps-brand-weak);color:var(--dps-text)}",
      ".dps-doc-view blockquote p{margin:.25em 0}",
      ".dps-doc-view table{width:100%;margin:.8em 0;border-collapse:collapse;font-size:12.5px}.dps-doc-view th,.dps-doc-view td{padding:6px 10px;border:1px solid var(--dps-line);text-align:left;vertical-align:top;line-height:1.6}.dps-doc-view th{background:var(--dps-panel2);font-weight:600;white-space:nowrap}",
      ".dps-doc-view a{color:var(--dps-brand)}",
      // Markdown 增强：加粗 = 重点词，==高亮== = 荧光笔，独占一行的 **标签** = 小节标题，- [ ] 验收清单，> [!IMPORTANT] 提示卡
      ".dps-doc-view strong{color:var(--dps-brand);font-weight:650}",
      ".dps-doc-view mark{padding:0 3px;border-radius:3px;background:var(--dps-warn-weak);color:var(--dps-text)}",
      ".dps-doc-view .dps-md-label{display:flex;align-items:center;gap:6px;margin:14px 0 5px;font-size:13px;line-height:1.4;font-weight:650;color:var(--dps-brand)}",
      ".dps-doc-view .dps-md-label::before{content:\"\";flex:none;width:3px;height:12px;border-radius:2px;background:var(--dps-brand-solid)}",
      ".dps-doc-view ul.dps-md-checks{list-style:none;margin:.4em 0;padding-left:0;display:grid;gap:3px}",
      ".dps-doc-view ul.dps-md-checks>li{display:flex;align-items:flex-start;gap:7px;margin:0;line-height:1.65}",
      ".dps-doc-view ul.dps-md-checks .dps-md-box{position:relative;flex:none;width:14px;height:14px;margin-top:3px;border:1.5px solid var(--dps-line-strong);border-radius:4px;background:var(--dps-panel)}",
      ".dps-doc-view ul.dps-md-checks>li.done .dps-md-box{border-color:var(--dps-ok);background:var(--dps-ok)}",
      ".dps-doc-view ul.dps-md-checks>li.done .dps-md-box::after{content:\"\";position:absolute;left:3px;top:0;width:4px;height:7px;border:solid var(--dps-panel);border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}",
      ".dps-doc-view .dps-md-alert{margin:.6em 0;padding:9px 12px;border:1px solid color-mix(in srgb,var(--dps-brand) 30%,var(--dps-line));border-radius:8px;background:var(--dps-brand-weak)}",
      ".dps-doc-view .dps-md-alert p{margin:.25em 0}",
      ".dps-doc-view .dps-md-alert-title{display:flex;align-items:center;gap:6px;margin-bottom:3px;font-size:12px;font-weight:650;color:var(--dps-brand)}",
      ".dps-doc-view .dps-md-alert.tip{border-color:color-mix(in srgb,var(--dps-ok) 28%,var(--dps-line));background:var(--dps-ok-weak)}",
      ".dps-doc-view .dps-md-alert.tip .dps-md-alert-title{color:var(--dps-ok)}",
      ".dps-doc-view .dps-md-alert.warning,.dps-doc-view .dps-md-alert.caution{border-color:color-mix(in srgb,var(--dps-warn) 32%,var(--dps-line));background:var(--dps-warn-weak)}",
      ".dps-doc-view .dps-md-alert.warning .dps-md-alert-title,.dps-doc-view .dps-md-alert.caution .dps-md-alert-title{color:var(--dps-warn)}",
      // 任务说明 / 交接正文：轻量 Markdown 阅读态
      ".dps-md-body{min-width:0;font-size:13px;line-height:1.7;white-space:normal;overflow-wrap:anywhere}",
      ".dps-md-body>:first-child{margin-top:0}.dps-md-body>:last-child{margin-bottom:0}",
      ".dps-md-body p{margin:.45em 0;line-height:1.75}",
      // 旧任务说明（## / ### 标题写法）同样按分区标题渲染，旧数据无需迁移即可受益
      ".dps-md-body h2{margin:16px 0 5px;padding-left:8px;border-left:3px solid var(--dps-brand-solid);font-size:13.5px;line-height:1.4;font-weight:650;color:var(--dps-brand)}",
      ".dps-md-body h3{margin:12px 0 4px;font-size:13px;line-height:1.45;font-weight:650;color:var(--dps-text)}",
      ".dps-desc-box{padding:10px 12px 11px}",
      ".dps-task-desc-head{display:flex;align-items:center;gap:6px;margin:0 0 6px;padding:0 0 6px;border-bottom:1px solid var(--dps-line);color:var(--dps-muted);font-size:11.5px;font-weight:650;letter-spacing:.02em}",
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
      // .yx-title 只用于弹窗内标题（如流水线详情）；页面标题由 YxPageHead 直接挂到 headSlot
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
      // 流水线页：左侧云效原生分组筛选，右侧统计条 + 卡片列表（重复的卡片网格宽度与间距沿用上面的 .yx-pipeline-grid）
      ".yx-section.yx-pipeline-layout{grid-template-columns:208px minmax(0,1fr);gap:14px;align-items:start}",
      ".yx-pipeline-main{display:grid;gap:14px;min-width:0}",
      ".yx-pipeline-groups{position:sticky;top:0;display:flex;flex-direction:column;gap:2px;min-width:0;max-height:calc(100vh - 180px);overflow:auto;padding:8px;scrollbar-width:thin}",
      ".yx-pipeline-group-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 8px 8px;color:var(--yx-muted);font-size:12px;font-weight:600}",
      ".yx-pipeline-group-head strong{color:var(--yx-text);font-size:12.5px;font-weight:650}",
      ".yx-pipeline-group-list{display:flex;flex-direction:column;gap:1px;min-width:0}",
      ".yx-pipeline-group-item{display:flex;align-items:center;gap:8px;width:100%;min-height:32px;padding:5px 9px;border:0;border-radius:7px;background:transparent;color:var(--yx-text);cursor:pointer;font:inherit;font-size:12.5px;line-height:1.45;text-align:left}",
      ".yx-pipeline-group-item:hover{background:var(--yx-hover)}",
      ".yx-pipeline-group-item.active{background:var(--yx-brand-weak);color:var(--yx-brand);font-weight:650}",
      ".yx-pipeline-group-item>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".yx-pipeline-group-sep{height:1px;margin:5px 4px;background:var(--yx-line)}",
      ".yx-pipeline-group-label{padding:5px 8px 3px;color:var(--yx-faint);font-size:11px;font-weight:600}",
      ".yx-pipeline-group-loading{padding:6px 8px;color:var(--yx-muted);font-size:11.5px}",
      ".yx-pipeline-group-error{display:grid;gap:4px;margin:5px 2px 2px;padding:8px;border:1px solid color-mix(in srgb,var(--dps-warn) 28%,var(--yx-line));border-radius:8px;background:var(--yx-warn-weak);color:var(--yx-warn);font-size:11.5px;line-height:1.45}",
      ".yx-pipeline-group-error .dps-btn{justify-self:start}",
      ".yx-pipeline-group-error small{display:block;min-width:0;overflow-wrap:anywhere;color:inherit;opacity:.85}",
      "@container(max-width:920px){.yx-section.yx-pipeline-layout{grid-template-columns:minmax(0,1fr)}.yx-pipeline-groups{position:static;max-height:none;overflow:visible;padding:7px}.yx-pipeline-group-head{display:none}.yx-pipeline-group-list{flex-direction:row;align-items:center;gap:4px;overflow-x:auto;padding-bottom:2px;scrollbar-width:thin}.yx-pipeline-group-item{flex:none;width:auto;min-height:30px;padding:4px 10px;white-space:nowrap}.yx-pipeline-group-sep,.yx-pipeline-group-label{display:none}.yx-pipeline-group-error{display:flex;flex:none;align-items:center;gap:6px;margin:0;padding:3px 8px;border:0;background:transparent}.yx-pipeline-group-error small{display:none}.yx-pipeline-group-loading{flex:none;padding:4px 8px}}",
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
      // ---- 部署中心（Jenkins：多套本地 / 远程配置）：配置切换条 → 页头 → 环境卡 → 部署流水线区（标题 / 筛选搜索 → 卡片网格） ----
      ".jd-page{container-type:inline-size;display:grid;gap:14px;min-width:0}",
      ".jd-h2{margin:0;font-size:13.5px;font-weight:650;line-height:1.4;letter-spacing:.01em}",
      ".jd-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}",
      // 部署配置切换条 / 类型标签
      ".jd-configbar{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;min-width:0;padding:8px 12px;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel)}",
      ".jd-configbar-label{color:var(--dps-muted);font-size:12px;font-weight:600;white-space:nowrap}",
      ".jd-config-select{width:auto;max-width:min(300px,100%);min-height:30px;padding:3px 8px;border-radius:7px;font-size:12.5px;font-weight:600}",
      ".jd-configbar-url{min-width:0;flex:0 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dps-muted);font-size:11px}",
      ".dps-btn.jd-config-add{margin-left:auto;flex:none;min-height:28px;padding:3px 9px;border-radius:7px;font-size:12px}",
      ".jd-typetag{display:inline-flex;align-items:center;flex:none;min-height:19px;padding:0 6px;border-radius:5px;background:var(--dps-tag);color:var(--dps-muted);font-size:11px;font-weight:600;line-height:19px;white-space:nowrap}",
      ".jd-typetag.local{color:var(--dps-brand);background:var(--dps-brand-weak)}",
      ".jd-typetag.remote{color:var(--dps-info);background:var(--dps-info-weak)}",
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
      ".jd-svc-grid.single{grid-template-columns:minmax(0,1fr)}",
      ".jd-svc{display:flex;align-items:center;gap:10px;min-width:0;min-height:58px;padding:10px 12px;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel2)}",
      ".jd-svc-ico{display:grid;place-items:center;width:32px;height:32px;flex:none;border:1px solid var(--dps-line);border-radius:8px;background:var(--dps-panel);color:var(--dps-muted)}",
      ".jd-svc-ico .dps-i{width:16px;height:16px}",
      ".jd-svc-main{flex:1 1 auto;min-width:0}",
      ".jd-svc-title{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;line-height:1.4}",
      ".jd-svc-name{font-size:13px;font-weight:650}",
      ".jd-svc-state{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;color:var(--dps-muted);font-size:11.5px;font-weight:500}",
      ".jd-svc-state.on{color:var(--dps-ok)}.jd-svc-state.busy{color:var(--dps-warn)}",
      ".jd-svc-state.err{color:var(--dps-danger)}",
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
      // 配置管理抽屉：配置卡片列表 / 行内删除确认 / 表单
      ".jd-cfg-list{display:grid;gap:8px;margin:10px 0 2px}",
      ".jd-cfg-item{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;min-width:0;padding:10px 12px;border:1px solid var(--dps-line);border-radius:10px;background:var(--dps-panel2)}",
      ".jd-cfg-item.active{border-color:color-mix(in srgb,var(--dps-brand) 38%,var(--dps-line))}",
      ".jd-cfg-main{flex:1 1 180px;min-width:0;display:grid;gap:3px}",
      ".jd-cfg-title{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}",
      ".jd-cfg-name{min-width:0;font-size:13px;font-weight:650;overflow-wrap:anywhere}",
      ".jd-cfg-current{display:inline-flex;align-items:center;flex:none;min-height:19px;padding:0 6px;border-radius:5px;background:var(--dps-ok-weak);color:var(--dps-ok);font-size:11px;font-weight:600;line-height:19px}",
      ".jd-cfg-meta{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dps-muted);font-size:11.5px;line-height:1.5}",
      ".jd-cfg-meta.jd-mono{font-size:11px}",
      ".jd-cfg-actions{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-left:auto;flex:none}",
      ".jd-cfg-actions .dps-btn{min-height:27px;padding:2px 8px;border-radius:7px;font-size:12px}",
      ".jd-cfg-confirm{flex:1 1 100%;display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding-top:8px;border-top:1px dashed var(--dps-line);color:var(--dps-text);font-size:12px}",
      ".jd-cfg-confirm>span{flex:1 1 160px;min-width:0}",
      // 响应式：按内容区宽度（.jd-page 容器）折叠，而不是按整个窗口
      "@container (max-width:820px){.jd-tools{width:100%;margin-left:0}.jd-search{flex:1 1 180px}.jd-search-input{width:100%}}",
      "@container (max-width:560px){.jd-env-card{padding:12px 14px}.jd-svc-grid{grid-template-columns:minmax(0,1fr)}.jd-updated{display:none}.jd-sort-wrap{margin-left:auto}.jd-configbar-url{display:none}}",
      "@container (max-width:420px){.jd-toolbar{padding:8px 10px}.jd-tool-label{display:none}.jd-svc>.dps-btn{padding:3px 7px}.jd-runs,.jd-skeleton{grid-template-columns:minmax(0,1fr)}}",
      "@media(prefers-reduced-motion:reduce){.jd-run-ico.tone-info .dps-i,.jd-run-btn.is-busy .dps-i,.jd-dialog-loading .dps-i,.jd-sk-circle,.jd-sk-bar,.jd-progress::after,.dps-btn.jd-refreshing .dps-i,.jd-inflight .dps-i{animation:none!important}}"
      ,".dps-brand-row{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}"
      ,".dps-deploy-entry{display:inline-flex;align-items:center;justify-content:center;gap:3px;flex:none;min-height:24px;padding:2px 6px;border:1px solid var(--dps-line);border-radius:6px;background:var(--dps-panel);color:var(--dps-muted);cursor:pointer;font:inherit;font-size:11px;line-height:1.4;white-space:nowrap;transition:background .15s,color .15s,border-color .15s}"
      ,".dps-deploy-entry:hover{background:var(--dps-hover);color:var(--dps-text)}"
      ,".dps-deploy-entry.active{background:var(--dps-brand-weak);color:var(--dps-brand);border-color:transparent;font-weight:600}"
      ,".dps-deploy-entry .dps-i{width:12px;height:12px}"
      // ---- 本地仓库（Git 仓库页签）：仓库切换条 / 改动列表 / 提交流程 / 提交记录 / 差异查看 ----
      ,".lg-toolbar{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap;margin-bottom:10px}"
      ,".lg-repos{display:flex;align-items:center;gap:6px;flex-wrap:wrap;flex:1;min-width:0}"
      ,".lg-repo{display:inline-flex;align-items:center;gap:6px;min-height:30px;padding:4px 9px;border:1px solid var(--dps-line);border-radius:8px;background:var(--dps-panel);color:var(--dps-text);cursor:pointer;font:inherit;font-size:12.5px;text-align:left}"
      ,".lg-repo:hover{background:var(--dps-hover)}"
      ,".lg-repo.active{border-color:color-mix(in srgb,var(--dps-brand) 45%,var(--dps-line));background:var(--dps-brand-weak);color:var(--dps-brand);font-weight:600}"
      ,".lg-repo .dps-i{width:13px;height:13px;flex:none}"
      ,".lg-repo-name{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
      ,".lg-repo-meta{color:var(--dps-faint);font-size:11px;font-weight:400;white-space:nowrap}"
      ,".lg-repo-count{min-width:16px;padding:0 5px;border-radius:8px;background:var(--dps-tag);color:var(--dps-muted);font-size:11px;font-weight:600;line-height:16px;text-align:center}"
      ,".lg-repo-count.alert{background:var(--dps-warn-weak);color:var(--dps-warn)}"
      ,".lg-head .dps-card-head{margin-bottom:0}"
      ,".lg-head-row{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap}"
      ,".lg-head-main{display:flex;align-items:center;gap:6px 8px;flex-wrap:wrap;min-width:0;flex:1 1 260px}"
      ,".lg-head-name{font-size:14px;font-weight:650;overflow-wrap:anywhere}"
      ,".lg-head-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-left:auto}"
      ,".lg-meta{color:var(--dps-muted);font-size:12px}"
      ,".lg-cols{display:grid;grid-template-columns:minmax(260px,36%) minmax(0,1fr);gap:12px;align-items:start;margin-top:10px}"
      ,".lg-col{display:grid;gap:12px;min-width:0}"
      ,".lg-col > .dps-card + .dps-card{margin-top:0}"
      ,".lg-section-head{display:flex;align-items:center;gap:6px 8px;flex-wrap:wrap}"
      ,".lg-section-title{font-size:13px;font-weight:650}"
      ,".lg-select-all{margin-left:auto;display:inline-flex;align-items:center;gap:4px;font-size:11.5px;color:var(--dps-muted);cursor:pointer;user-select:none}"
      ,".lg-files{display:grid;gap:2px;margin-top:6px;max-height:420px;overflow:auto}"
      ,".lg-file{display:flex;align-items:center;gap:6px;min-width:0;padding:4px 6px;border:1px solid transparent;border-radius:7px}"
      ,".lg-file:hover{background:var(--dps-hover)}"
      ,".lg-file.active{border-color:color-mix(in srgb,var(--dps-brand) 35%,var(--dps-line));background:var(--dps-brand-weak)}"
      ,".lg-file-check{flex:none;width:14px;height:14px;margin:0;accent-color:var(--dps-brand);cursor:pointer}"
      ,".lg-file-check:disabled{opacity:.45;cursor:not-allowed}"
      ,".lg-file-main{flex:1;min-width:0;display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:0;border:0;background:transparent;color:inherit;cursor:pointer;font:inherit;text-align:left}"
      ,".lg-file-path{flex:1 1 120px;min-width:0;overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.5}"
      ,".lg-badge{display:inline-flex;align-items:center;min-height:18px;padding:0 5px;border-radius:5px;background:var(--dps-tag);color:var(--dps-muted);font-size:10.5px;font-weight:600;line-height:18px;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}"
      ,".lg-badge.stage{background:var(--dps-ok-weak);color:var(--dps-ok)}"
      ,".lg-badge.warn{background:var(--dps-warn-weak);color:var(--dps-warn)}"
      ,".lg-badge.conflict{background:var(--dps-danger-weak);color:var(--dps-danger)}"
      ,".lg-branch-bar{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px solid var(--dps-line)}"
      ,".lg-branch-group{display:flex;align-items:center;gap:5px;min-width:0;flex-wrap:wrap}"
      ,".lg-branch-field{display:flex;align-items:center;gap:5px;min-width:0}"
      ,".lg-branch-select{max-width:min(240px,46vw);min-height:28px;padding:2px 6px;border:1px solid var(--dps-line-strong);border-radius:7px;background:var(--dps-field);color:var(--dps-text);font:inherit;font-size:12px}"
      ,".lg-branch-select:disabled{opacity:.55}"
      ,".lg-branch-warning{flex-basis:100%;color:var(--dps-warn)}"
      ,".lg-commit-form{display:grid;gap:6px;margin-top:10px}"
      ,".lg-commit-input{width:100%;min-height:62px;resize:vertical;padding:7px 9px;border:1px solid var(--dps-line-strong);border-radius:8px;background:var(--dps-field);color:var(--dps-text);font:inherit;font-size:12.5px;line-height:1.5}"
      ,".lg-commit-input:focus{outline:2px solid color-mix(in srgb,var(--dps-brand) 35%,transparent);outline-offset:1px;border-color:var(--dps-brand)}"
      ,".lg-commit-foot{display:flex;align-items:center;gap:8px;flex-wrap:wrap}"
      ,".lg-commits{display:grid;gap:2px;margin-top:6px;max-height:360px;overflow:auto}"
      ,".lg-commit{display:flex;align-items:flex-start;gap:8px;min-width:0;padding:5px 6px;border:1px solid transparent;border-radius:7px;background:transparent;color:inherit;cursor:pointer;font:inherit;text-align:left}"
      ,".lg-commit:hover{background:var(--dps-hover)}"
      ,".lg-commit.active{border-color:color-mix(in srgb,var(--dps-brand) 35%,var(--dps-line));background:var(--dps-brand-weak)}"
      ,".lg-commit-hash{flex:none;color:var(--dps-brand);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.6}"
      ,".lg-commit-main{flex:1;min-width:0;display:grid;gap:1px}"
      ,".lg-commit-subject{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px}"
      ,".lg-commit-meta{color:var(--dps-faint);font-size:11px}"
      ,".lg-commit-detail-head{display:grid;gap:3px;margin-bottom:8px}"
      ,".lg-commit-detail-subject{font-size:13px;font-weight:600;overflow-wrap:anywhere}"
      ,".lg-commit-files{display:grid;gap:2px;max-height:min(58vh,620px);overflow:auto}"
      ,".lg-commit-file{display:flex;align-items:center;gap:6px;min-width:0;padding:5px 6px;border:1px solid transparent;border-radius:7px;background:transparent;color:inherit;cursor:pointer;font:inherit;text-align:left}"
      ,".lg-commit-file:hover{background:var(--dps-hover)}"
      ,".lg-commit-file .lg-hint{margin-left:auto;flex:none}"
      ,".lg-commit-file-head{display:flex;align-items:center;gap:6px;margin-bottom:6px}"
      ,".lg-viewer{min-width:0}"
      ,".lg-viewer-head{display:flex;align-items:center;gap:6px 8px;flex-wrap:wrap;margin-bottom:8px}"
      ,".lg-viewer-path{min-width:0;flex:1;overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;font-weight:600}"
      ,".lg-viewer-empty{padding:26px 12px;text-align:center;border:1px dashed var(--dps-line);border-radius:8px;color:var(--dps-muted);font-size:12.5px}"
      ,".lg-diff{max-height:min(64vh,720px);overflow:auto;border:1px solid var(--dps-line);border-radius:8px;background:var(--dps-panel2);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.55}"
      ,".lg-dline{display:flex;min-width:max-content;padding:0 8px 0 0;white-space:pre}"
      ,".lg-lnum{flex:none;width:42px;padding-right:10px;text-align:right;color:var(--dps-faint);user-select:none;font-size:11px}"
      ,".lg-ltext{white-space:pre}"
      ,".lg-dline.add{background:var(--dps-ok-weak);color:var(--dps-ok)}"
      ,".lg-dline.del{background:var(--dps-danger-weak);color:var(--dps-danger)}"
      ,".lg-dline.hunk{background:var(--dps-info-weak);color:var(--dps-info)}"
      ,".lg-dline.meta{color:var(--dps-faint)}"
      ,".lg-callout{display:flex;gap:7px;align-items:flex-start;padding:8px 10px;border-radius:8px;background:var(--dps-warn-weak);color:var(--dps-warn);font-size:12px;line-height:1.55;margin:8px 0}"
      ,".lg-callout.error{background:var(--dps-danger-weak);color:var(--dps-danger)}"
      ,".lg-callout.info{background:var(--dps-info-weak);color:var(--dps-info)}"
      ,".lg-callout>strong{flex:none}"
      ,".lg-callout>span{min-width:0;overflow-wrap:anywhere;white-space:pre-wrap}"
      ,".lg-hint{color:var(--dps-faint);font-size:11.5px;line-height:1.5}"
      ,".lg-rule{color:var(--dps-muted);font-size:12px;line-height:1.5}"
      ,"@container (max-width:900px){.lg-cols{grid-template-columns:minmax(0,1fr)}}"
      ,".dps-split{display:inline-flex;align-items:stretch;vertical-align:middle}"
      ,".dps-split>.dps-btn:first-child{border-top-right-radius:0;border-bottom-right-radius:0;border-right-width:0}"
      ,".dps-split>.dps-btn:last-child{border-top-left-radius:0;border-bottom-left-radius:0;padding-left:5px;padding-right:5px;min-width:22px}"
      ,".dps-split>.dps-btn:last-child .dps-i{width:11px;height:11px}"
      ,".dpa-pill{display:inline-flex;align-items:center;min-width:0;max-width:min(280px,40vw);min-height:24px;padding:1px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1,#e6e8ec);background:var(--dsw-alias-bg-layer-2,#f6f7f9);color:var(--dsw-alias-label-primary,#1b2130);cursor:pointer;font:inherit;font-size:12px;line-height:1.35}"
      ,".dpa-pill:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary,#1b2130) 7%,transparent)}"
      ,".dpa-pill-text{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
      ,".dpa-err{color:var(--dsw-alias-state-error-primary,#c73e37);font-size:11px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
      ,".dpa-pop{position:fixed;z-index:2147483000;box-sizing:border-box;width:min(300px,calc(100vw - 16px));max-height:min(440px,calc(100vh - 20px));overflow:auto;padding:9px 10px 10px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,#e6e8ec);background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1b2130);font:12.5px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;box-shadow:0 10px 28px rgba(15,23,42,.16),0 2px 5px rgba(15,23,42,.07)}"
      ,".dpa-head{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}"
      ,".dpa-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:650}"
      ,".dpa-x{width:20px;height:20px;display:grid;place-items:center;flex:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary,#6a7383);cursor:pointer;font-family:inherit;font-size:14px;line-height:1;border-radius:5px}"
      ,".dpa-x:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary,#1b2130) 8%,transparent);color:var(--dsw-alias-label-primary,#1b2130)}"
      ,".dpa-note{color:var(--dsw-alias-label-secondary,#6a7383);font-size:11px;line-height:1.35;margin:0 0 4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
      ,".dpa-row{display:flex;align-items:center;gap:8px;min-width:0;margin:5px 0}"
      ,".dpa-row-label{flex:none;width:52px;color:var(--dsw-alias-label-secondary,#6a7383);font-size:11.5px;line-height:1.3;white-space:nowrap}"
      ,".dpa-row>.dpa-sel-btn{flex:1 1 0;width:auto;min-width:0}"
      ,".dpa-field{display:grid;gap:3px;min-width:0;margin:6px 0}"
      ,".dpa-field>span{color:var(--dsw-alias-label-secondary,#6a7383);font-size:11.5px;line-height:1.3}"
      ,".dpa-sel-btn{display:flex;align-items:center;gap:5px;box-sizing:border-box;width:100%;min-width:0;height:26px;padding:2px 6px 2px 8px;border:1px solid var(--dsw-alias-border-l1,#e6e8ec);border-radius:6px;background:var(--dsw-alias-bg-base,#f6f7f9);color:inherit;font:inherit;line-height:1.3;text-align:left;cursor:pointer}"
      ,".dpa-sel-btn:hover:not(:disabled){border-color:var(--dsw-alias-border-l2,#d5d9e0)}"
      ,".dpa-sel-btn:focus-visible,.dpa-sel-btn[aria-expanded=\"true\"]{outline:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#4f46e5) 30%,transparent);outline-offset:1px;border-color:var(--dsw-alias-brand-primary,#4f46e5)}"
      ,".dpa-sel-btn:disabled{opacity:.5;cursor:default}"
      ,".dpa-sel-val{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
      ,".dpa-sel-val.placeholder{color:var(--dsw-alias-label-secondary,#6a7383)}"
      ,".dpa-sel-chev{flex:none;width:13px;height:13px;color:var(--dsw-alias-label-secondary,#6a7383);transition:transform .12s ease}"
      ,".dpa-sel-btn[aria-expanded=\"true\"] .dpa-sel-chev{transform:rotate(180deg)}"
      ,".dpa-sel-menu{position:fixed;z-index:2147483001;box-sizing:border-box;overflow:auto;padding:3px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,#e6e8ec);background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1b2130);font:12px/1.35 -apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;box-shadow:0 8px 24px rgba(15,23,42,.16),0 2px 5px rgba(15,23,42,.08)}"
      ,".dpa-sel-opt{display:flex;align-items:center;gap:5px;width:100%;min-width:0;box-sizing:border-box;padding:4px 6px;border:0;border-radius:5px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}"
      ,".dpa-sel-opt.active{background:color-mix(in srgb,var(--dsw-alias-label-primary,#1b2130) 7%,transparent)}"
      ,".dpa-sel-opt-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
      ,".dpa-sel-opt[aria-selected=\"true\"] .dpa-sel-opt-label{font-weight:600}"
      ,".dpa-sel-check{flex:none;width:12px;height:12px;color:var(--dsw-alias-brand-primary,#4f46e5);visibility:hidden}"
      ,".dpa-sel-opt[aria-selected=\"true\"] .dpa-sel-check{visibility:visible}"
      ,".dpa-checks{max-height:132px;overflow:auto;display:grid;gap:0;border:1px solid var(--dsw-alias-border-l1,#e6e8ec);border-radius:6px;padding:3px;background:var(--dsw-alias-bg-base,#f6f7f9)}"
      ,".dpa-check{display:flex;gap:6px;align-items:center;min-width:0;padding:2px 3px;border-radius:4px;font-size:12px;line-height:1.35;cursor:pointer}"
      ,".dpa-check:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary,#1b2130) 5%,transparent)}"
      ,".dpa-check input{flex:none;width:13px;height:13px;margin:0;accent-color:var(--dsw-alias-brand-primary,#4f46e5)}"
      ,".dpa-check-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
      ,".dpa-modes{display:flex;gap:6px;justify-content:flex-end;margin-top:7px;flex-wrap:wrap}"
      ,".dpa-mode{min-height:26px;padding:3px 9px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1,#e6e8ec);background:var(--dsw-alias-bg-layer-1,#fff);color:inherit;cursor:pointer;font:inherit;font-size:12px;line-height:1.35;white-space:nowrap}"
      ,".dpa-mode:hover:not(:disabled){border-color:var(--dsw-alias-border-l2,#d5d9e0)}"
      ,".dpa-mode:focus-visible,.dpa-sel-opt:focus-visible,.dpa-x:focus-visible{outline:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#4f46e5) 30%,transparent);outline-offset:1px}"
      ,".dpa-mode.primary{background:var(--dsw-alias-brand-primary,#4f46e5);border-color:var(--dsw-alias-brand-primary,#4f46e5);color:#fff}"
      ,".dpa-mode:disabled{opacity:.45;cursor:default}"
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
      // 部署中心（原本地部署重设计）新增：状态图标 / 服务与分支标识 / 搜索清除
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
    // React 侧的图标元素：与上面的命令式 icon() 输出相同的 svg（类名 / viewBox / aria-hidden）。
    function iconElement(name, cls) {
      return h("svg", {
        className: "dps-i" + (cls ? " " + cls : ""),
        viewBox: "0 0 24 24",
        "aria-hidden": "true",
        dangerouslySetInnerHTML: { __html: ICONS[name] || ICONS.file }
      });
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
    // 部署中心（Jenkins）独立 RPC 路由，与项目 / 云效互不影响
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

    // ---- 文案映射：状态 / 分类中文标签 ----
    const L = {
      task: {"todo":"待开始","doing":"进行中","reviewing":"审核中","review":"待验收","done":"已完成","cancelled":"已取消","blocked":"被阻塞"},
      doc: {"draft":"草稿","published":"已发布"},
      specCat: {"coding-style":"编码规范","api-convention":"接口约定","db-convention":"库表约定","commit":"提交规范","test":"测试规范","env":"环境约定","preference":"习惯偏好","lessons":"踩坑记录","other":"其他"},
      review: {"requested":"已发起","running":"审核中","passed":"通过","failed":"不通过","changes_requested":"已打回","closed":"已关闭","stale":"已过期"},
      reviewType: {"working-tree":"未提交代码","sessions":"按会话记录","commit-range":"提交范围","manual":"人工审核"},
      conformance: {"yes":"符合","partial":"部分符合","no":"不符合"},
      sev: {"blocker":"阻塞","major":"主要","minor":"次要","info":"提示"},
      cat: {"scope":"范围","conformance":"符合度","spec-violation":"规范","bug":"缺陷","security":"安全","performance":"性能","style":"风格","docs":"文档"},
      exp: {"met":"满足","partial":"部分满足","unmet":"未满足","n/a":"不适用"}
    };

    const DIMS = [["scope", "① 范围：是否有额外改动"], ["conformance", "② 符合度：是否实现描述的每一点"], ["spec-violation", "③ 规范：是否违反启用规范"], ["quality", "④ 质量：缺陷 / 安全 / 性能 / 风格"], ["docs", "⑤ 文档：需求与文档是否需同步"]];
    const dimOf = (cat) => ["bug", "security", "performance", "style"].includes(cat) ? "quality" : cat;

    // ---- 迷你 Markdown 渲染（先转义再解析，含 [[X]] 交叉引用） ----
    function inlineMd(text) {
      let s = esc(text);
      s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
      s = s.replace(/==([^=]+)==/g, "<mark>$1</mark>");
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
      const closeList = () => {
        if (!listMode) return;
        out.push(listMode === "ul-check" ? "</ul>" : "</" + listMode + ">");
        listMode = null;
      };
      const openList = (mode) => {
        if (listMode === mode) return;
        closeList();
        out.push(mode === "ul-check" ? '<ul class="dps-md-checks">' : mode === "ul" ? "<ul>" : "<ol>");
        listMode = mode;
      };
      // 独占一行的 **标签**（任务说明模板里的「**重点**」等）渲染为带色条的小标题
      const labelHtml = (line) => {
        const m = line.match(/^\*\*([^*]{1,20})\*\*$/);
        return m ? '<div class="dps-md-label">' + inlineMd(m[1]) + "</div>" : null;
      };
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
        // 引用块（连续 `>` 行合并）：首行 [!IMPORTANT] / [!WARNING] 等按提示卡渲染，普通引用高亮显示
        if (/^>\s?/.test(line)) {
          closeList();
          const quote = [];
          while (i < lines.length && /^>\s?/.test(lines[i].replace(/\s+$/, ""))) {
            quote.push(lines[i].replace(/\s+$/, "").replace(/^>\s?/, ""));
            i++;
          }
          i--;
          const alert = quote.length ? quote[0].trim().match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]$/i) : null;
          const kind = alert ? alert[1].toLowerCase() : "";
          const inner = (alert ? quote.slice(1) : quote)
            .filter((ln) => ln.trim())
            .map((ln) => labelHtml(ln) || "<p>" + inlineMd(ln) + "</p>")
            .join("");
          if (kind) {
            const title = ({ note: "说明", tip: "提示", important: "重点", warning: "注意", caution: "警示" })[kind];
            out.push('<div class="dps-md-alert ' + kind + '"><div class="dps-md-alert-title">' + title + "</div>" + inner + "</div>");
          } else {
            out.push("<blockquote>" + inner + "</blockquote>");
          }
          continue;
        }
        const label = labelHtml(line);
        if (label) { closeList(); out.push(label); continue; }
        const ul = line.match(/^\s*[-*]\s+(.*)$/);
        if (ul) {
          const check = ul[1].match(/^\[([ xX])\]\s*(.*)$/);
          if (check) {
            openList("ul-check");
            out.push('<li class="dps-md-check' + (check[1] !== " " ? " done" : "") + '"><span class="dps-md-box" aria-hidden="true"></span>' + inlineMd(check[2]) + "</li>");
          } else {
            openList("ul");
            out.push("<li" + hintCls(ul[1]) + ">" + inlineMd(ul[1]) + "</li>");
          }
          continue;
        }
        const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
        if (ol) {
          openList("ol");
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
        deployView: false,      // 项目工作台页内视图：部署中心面板（不占导航页签，返回后恢复原页签）
        deployReturnMode: null, // 从云效模式点开部署中心时记住来源，返回时回到云效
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
        gitRepoId: null,          // 本地仓库页签当前选中的仓库（工作区根 "." 或一级子目录名）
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
        const text = message;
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
          if (item.doc && item.doc.isOverview) metaChildren.push(h("span", null, "固定"));
          for (const node of (pick.meta || [])) metaChildren.push(node);
          if (pick.active) metaChildren.push(h("span", null, "当前"));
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
      // 行尾折叠菜单按钮（低频 / 危险操作收纳入口）：React 组件，直接用 currentTarget 作浮层锚点。
      function RowMenuButton({ items, label }) {
        const text = label || "更多操作";
        return h("button", {
          type: "button", className: "dps-icon-btn dps-row-more", title: text, "aria-label": text,
          onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, items); }
        }, iconElement("more"));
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
      // 侧栏（项目 / 云效）是挂在 headEl 上的 React root；syncYxSide 单独重挂它时先摘掉旧 root。
      let sideRoot = null;
      function mountSideReact(element) {
        if (!headEl) return;
        if (sideRoot) {
          pageReactRoots.delete(sideRoot);
          try { sideRoot.unmount(); } catch { /* 已卸载 */ }
          sideRoot = null;
        }
        sideRoot = ReactDomClient.createRoot(headEl);
        pageReactRoots.add(sideRoot);
        sideRoot.render(element);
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
        mountSideReact(h(YxSide));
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
      // 品牌行 +「项目 | 云效」模式切换（两种模式的侧栏共用；云效页签带未读缺陷角标）。
      function Brand() {
        const deployTitle = "部署中心（Jenkins 本地 / 远程环境）";
        return h("div", { className: "dps-mode-wrap" },
          h("div", { className: "dps-brand-row" },
            h("div", { className: "dps-brand" },
              h("div", { className: "dps-logo" }, "PM"),
              h("span", null, "项目工作台")
            ),
            h("button", {
              type: "button", className: "dps-deploy-entry" + (state.deployView ? " active" : ""),
              title: deployTitle, "aria-label": deployTitle,
              onClick: (event) => { event.stopPropagation(); openDeployView(); }
            }, iconElement("rocket"), h("span", null, "部署中心"))
          ),
          h("div", { className: "dps-mode-switch", role: "tablist", "aria-label": "工作台模式" },
            h(ModeButton, { modeKey: "project", label: "项目" }),
            h(ModeButton, { modeKey: "yunxiao", label: "云效" })
          )
        );
      }
      function ModeButton({ modeKey, label }) {
        const active = state.mode === modeKey;
        const unread = modeKey === "yunxiao" && !active && yxNotifier ? yxNotifier.snapshot().unreadCount : 0;
        return h("button", {
          type: "button", role: "tab", "aria-selected": active ? "true" : "false",
          className: "dps-mode-btn" + (active ? " active" : ""),
          onClick: (event) => { event.stopPropagation(); switchMode(modeKey); }
        }, label, unread ? h("span", { className: "dps-mode-count" }, String(unread)) : null);
      }
      // 云效模式侧栏：账号 / 项目切换器 + 8 个页签 + 底部引擎状态（React）。
      function YxSide() {
        const info = ensureYunxiao().navInfo();
        return h("aside", { className: "dps-side" },
          h(Brand),
          h("button", {
            type: "button", className: "dps-proj", title: "切换账号 / 项目",
            onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, yxAccountMenu()); }
          },
            h("div", { className: "dps-proj-copy" }, h("span", { className: "dps-proj-name" }, info.subtitle)),
            iconElement("chevron")
          ),
          h("nav", { className: "dps-nav", "aria-label": "云效导航" },
            YX_TABS.map((item) => h("button", {
              key: item.key, type: "button",
              className: "dps-nav-item" + (info.tab === item.key ? " active" : ""),
              onClick: () => yxWorkbench.setTab(item.key)
            },
              iconElement(item.icon),
              h("span", { className: "dps-nav-label" }, item.label),
              item.key === "defects" && info.unread ? h("span", { className: "dps-nav-count alert" }, String(info.unread)) : null
            ))
          ),
          h("div", { className: "dps-side-foot" },
            h("div", { className: "dps-side-meta" }, info.engine ? h("div", null, info.engine) : null),
            h("div", { className: "dps-side-actions" },
              h("span", { className: "dps-spacer" }),
              h(ExpandButton),
              typeof onRequestClose === "function" ? h(CloseButton) : null
            )
          )
        );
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
            className: "dps-textarea", spellCheck: false, placeholder: f.placeholder ? f.placeholder : undefined,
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
            placeholder: f.placeholder ? f.placeholder : undefined, value: value ?? "", readOnly: Boolean(f.readonly),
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
          const validTabs = ["overview", "docs", "tasks", "reviews", "repos", "sessions", "activity"];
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

      // ---- 通用块：页头（React）/ 卡片 / 空态 / 动态列表 ----
      // 与 YxPageHead 输出同构：header.dps-page > .dps-page-copy(h1 + 可选 p) + 可选 .dps-page-actions。
      // 调用方通过 mountPageReact(headSlot, ...) 挂载，root 由 pageReactRoots 统一回收。
      function PageHead({ title, desc, actions }) {
        const list = (actions || []).filter(Boolean);
        return h("header", { className: "dps-page" },
          h("div", { className: "dps-page-copy" },
            h("h1", { className: "dps-page-title" }, title),
            desc ? h("p", { className: "dps-page-desc" }, desc) : null
          ),
          list.length ? h("div", { className: "dps-page-actions" }, list) : null
        );
      }
      // 大屏 / 关闭按钮（React；项目页头与侧栏共用，交互与历史 DOM 实现一致）。
      function ExpandButton() {
        return h("button", {
          type: "button", className: "dps-icon-btn dps-expand-btn", title: "大屏显示", "aria-label": "大屏显示",
          onClick: () => {
            const on = root.classList.toggle("dps-root-large");
            root.querySelectorAll(".dps-expand-btn").forEach((x) => x.classList.toggle("active", on));
          }
        }, "⤢");
      }
      function CloseButton() {
        return h("button", {
          type: "button", className: "dps-close", title: "关闭工作台", "aria-label": "关闭项目工作台",
          onClick: onRequestClose
        }, "×");
      }

      // ---- 侧栏：品牌 / 项目切换 / 七个页签 / 设备、工作区与操作 ----
      const NAV = [
        { key: "overview", label: () => "概览", icon: "overview" },
        { key: "docs", label: () => "文档", icon: "file" },
        { key: "tasks", label: () => "任务", icon: "tasks" },
        { key: "reviews", label: () => "审核", icon: "review" },
        { key: "repos", label: () => "仓库", icon: "branch" },
        { key: "sessions", label: () => "会话", icon: "sessions" },
        { key: "activity", label: () => "动态", icon: "activity" }
      ];
      // 项目模式侧栏（React）：品牌 / 项目切换 / 七个页签 / 设备、工作区与操作。
      function ProjectSide() {
        const p = B().project;
        const openProjectMenu = (event) => {
          event.stopPropagation();
          // 本设备已绑定工作区的项目排前面（● 标记）
          const boundIds = new Set(state.bindings.filter((b) => b.deviceName === state.deviceName).map((b) => b.projectId));
          const ordered = state.projects.slice().sort((a, b) =>
            ((boundIds.has(b.id) ? 1 : 0) - (boundIds.has(a.id) ? 1 : 0)) || a.code.localeCompare(b.code)
          );
          openPopMenu(event.currentTarget, [
            { label: "全部项目", icon: "back", onClick: goToList },
            { sep: true },
            { heading: "切换项目" },
            ...ordered.map((x) => ({
              label: (x.id === p.id ? "" : (boundIds.has(x.id) ? "● " : "")) + x.name,
              icon: x.id === p.id ? "check" : null,
              onClick: () => {
                if (x.id === p.id) return;
                run(openProject(x.id), mainEl).then(renderAll).catch((err) => toast(err.message, true));
              }
            })),
            { sep: true },
            { label: "新建项目", icon: "plus", onClick: () => projectForm(null) }
          ]);
        };
        const summary = B().summary || {};
        const needsUser = B().tasks.filter((t) => taskNeedsAction(t)).length;
        const counts = {
          docs: { n: B().docs.length },
          tasks: { n: B().tasks.filter((t) => !t.parentTaskId && !["done", "cancelled"].includes(t.status)).length, alert: needsUser > 0 },
          reviews: { n: (summary.openReviews || []).length, alert: (summary.openReviews || []).length > 0 },
          sessions: { n: (B().sessions || []).length }
        };
        const binding = state.bindings.find((b) => b.projectId === p.id && b.deviceName === state.deviceName);
        return h("aside", { className: "dps-side" },
          h(Brand),
          h("button", { type: "button", className: "dps-proj", title: "切换项目", onClick: openProjectMenu },
            h("div", { className: "dps-proj-copy" }, h("span", { className: "dps-proj-name" }, p.name)),
            iconElement("chevron")
          ),
          h("nav", { className: "dps-nav", "aria-label": "项目导航" },
            NAV.map((item) => {
              const c = counts[item.key];
              return h("button", {
                key: item.key, type: "button", title: item.title,
                className: "dps-nav-item" + (state.tab === item.key ? " active" : ""),
                onClick: () => goTab(item.key)
              },
                iconElement(item.icon),
                h("span", { className: "dps-nav-label" }, item.label()),
                c && c.n ? h("span", { className: "dps-nav-count" + (c.alert ? " alert" : "") }, String(c.n)) : null
              );
            })
          ),
          h("div", { className: "dps-side-foot" },
            h("div", { className: "dps-side-meta" },
              h("div", null, "设备 " + state.deviceName),
              binding
                ? h("div", { title: binding.dshWorkspaceName }, "工作区 " + binding.dshWorkspaceName)
                // 未绑定：给直接入口，而不是一句需要自己去菜单里找的状态文字
                : h(RButton, { text: "绑定工作区", cls: "dps-btn-sm", onClick: () => bindingForm(p), icon: "plug" })
            ),
            h("div", { className: "dps-side-actions" },
              h(RowMenuButton, { items: projectMenuItems(p), label: "项目操作" }),
              h("span", { className: "dps-spacer" }),
              h(ExpandButton),
              typeof onRequestClose === "function" ? h(CloseButton) : null
            )
          )
        );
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
            h("strong", null, "还没有项目"),
            h("div", null, ""),
            h("div", { className: "dps-empty-cta" },
              h("button", { type: "button", className: "dps-btn primary", onClick: () => projectForm(null) },
                iconElement("plus"), h("span", null, "新建")))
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
        mountPageReact(headSlot, h(PageHead, {
          title: "项目工作台",
          desc: `共 ${state.projects.length} 个项目`,
          actions: [
            h(RButton, { text: "部署中心", onClick: openDeployView, icon: "rocket" }),
            h(RButton, { text: "云效工作台", onClick: () => switchMode("yunxiao"), icon: "plug" }),
            h(RowMenuButton, { items: [{ label: "绑定管理", icon: "plug", onClick: () => bindingsModal() }], label: "更多操作" }),
            h(RButton, { text: "新建", cls: "primary", onClick: () => projectForm(null), icon: "plus" }),
            h(ExpandButton),
            typeof onRequestClose === "function" ? h(CloseButton) : null
          ]
        }));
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
      function SessionManualModalBody({ hint, wsName }) {
        return h(React.Fragment, null,
          h("h3", null, "未能自动发起会话"),
          hint ? h("div", { className: "dps-callout warn" }, hint) : null,
          h("div", { className: "dps-muted" }, `可在左侧工作区「${wsName}」新建会话后，用输入框的动作按钮选择类型与目标。`),
          h("div", { className: "dps-dialog-actions" },
            h("button", { type: "button", className: "dps-btn primary", onClick: closeDrawer }, h("span", null, "关闭"))
          )
        );
      }
      function sessionManualModal(hint, wsName) {
        openDrawer((body) => mountDrawerReact(body, h(SessionManualModalBody, { hint, wsName })));
      }
      function SessionCreatedModalBody({ res }) {
        const open = () => {
          if (openHostSession(res.sessionId, null, () => toast("无法自动打开，请在左侧工作区列表点击该会话", true))) closeDrawer();
          else toast("无法自动打开，请在左侧工作区列表点击该会话", true);
        };
        return h(React.Fragment, null,
          h("h3", null, "会话已创建"),
          h("div", { className: "dps-muted" }, "未能自动打开：可在左侧工作区列表找到它。"),
          h("div", { className: "dps-muted" }, "会话 ID：" + res.sessionId),
          h("div", { className: "dps-dialog-actions" },
            h("button", { type: "button", className: "dps-btn", onClick: closeDrawer }, h("span", null, "关闭")),
            h("button", { type: "button", className: "dps-btn primary", onClick: open }, h("span", null, "打开"))
          )
        );
      }
      function sessionCreatedModal(res) {
        openDrawer((body) => mountDrawerReact(body, h(SessionCreatedModalBody, { res })));
      }
      // opts: { kind, taskCode?, reviewCode?, docCodes?, sessionIds?, prompt?（wait 续作提示草稿）, startMode?（auto 直接执行 / wait 等用户输入） }
      function startSession(opts) {
        const project = B().project;
        const o = opts || {};
        const binding = state.bindings.find((b) => b.projectId === project.id && b.deviceName === state.deviceName);
        if (!binding) {
          // 未绑定：直接给出绑定表单（绑定可能刚保存而前端未刷新时先拉一次最新绑定再判断）
          if (o._refreshed) { bindingForm(project); return Promise.resolve(); }
          return loadMeta()
            .then(() => { renderAll(); return startSession(Object.assign({}, o, { _refreshed: true })); })
            .catch((e) => toast(e instanceof Error ? e.message : String(e), true));
        }
        toast(o.toast || "正在新建会话…");
        return rpc("session.start", {
          projectId: project.id,
          kind: o.kind || "custom",
          taskCode: o.taskCode || "",
          reviewCode: o.reviewCode || "",
          docCode: o.docCode || "",
          docCodes: o.docCodes || [],
          sessionIds: o.sessionIds || [],
          prompt: o.prompt || "",
          startMode: o.startMode || ""
        }).then((res) => {
          if (!res.available) { sessionManualModal(res.hint || "", binding.dshWorkspaceName); return; }
          reloadBundle().then(renderAll);
          if (res.reused) toast(res.started ? "已复用待发送的审核会话并直接开始" : "已存在待发送的审核会话，正在打开原会话");
          if (res.startError) toast("已创建会话，但自动启动失败：" + res.startError, true);
          // wait 模式只有显式续作提示才写入草稿；动作配置本身不进入消息
          const seed = res.draftPrompt ? { prompt: res.draftPrompt } : null;
          if (!openHostSession(res.sessionId, seed, () => sessionCreatedModal(res))) sessionCreatedModal(res);
        }).catch((e) => toast(e instanceof Error ? e.message : String(e), true));
      }
      // 和 agent 沟通文档：先多选目标文档（当前文档默认勾选），再新建文档会话；正文由 agent 总结后经 pm_update_doc 写入并留版
      function DocPickerModalBody({ docs, presetIds, startMode }) {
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
          startDocSession(chosen, startMode);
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
      function openDocPickerModal(seedDocs, startMode) {
        const docs = docTree().map((x) => x.d);
        if (!docs.length) { toast("还没有文档", true); return; }
        const preset = new Set((Array.isArray(seedDocs) ? seedDocs : [seedDocs]).filter(Boolean).map((d) => d.id));
        if (!preset.size && state.docSelectedId) preset.add(state.docSelectedId);
        openDrawer((body) => mountDrawerReact(body, h(DocPickerModalBody, { docs, presetIds: [...preset], startMode: startMode || "wait" })));
      }
      function pickDocsForSession(seedDocs, startMode) {
        if (!(B().docs || []).length) { toast("还没有文档", true); return; }
        openDocPickerModal(seedDocs, startMode);
      }
      // 文档会话：正文不由用户直接手写，先和 agent 沟通，由 agent 总结后通过 pm_update_doc 写入并留版
      function startDocSession(docs, startMode) {
        const picked = [];
        (Array.isArray(docs) ? docs : [docs]).forEach((doc) => {
          if (doc && doc.code && !picked.some((x) => x.code === doc.code)) picked.push(doc);
        });
        if (!picked.length) { toast("请至少选择一篇文档", true); return; }
        const codes = picked.map((d) => d.code);
        startSession({ kind: "doc", docCode: codes[0], docCodes: codes, startMode: startMode || "wait", toast: `正在新建文档会话（${codes.join("、")}）…` });
      }
      // 从工作区生成整套项目文档（概览 + 多个子文档）：新建专用会话，流程见 playbooks/docs-init.md
      function startDocsInitSession(startMode) {
        startSession({ kind: "docs-init", startMode: startMode || "auto", toast: "正在新建文档生成会话…" });
      }
      function renderProjectDetail(container, headSlot) {
        const render = { overview: renderOverviewV5, docs: renderDocs, tasks: renderTasksV5, reviews: renderReviews, repos: renderLocalRepos, sessions: renderSessions, activity: renderActivity }[state.tab] || renderOverviewV5;
        render(container, headSlot);
      }

      // ---- Tab：概览（项目概况 / 主流程进度 / 主任务与子任务汇总 / 最近动态） ----
      function TaskAttentionBadges({ task }) {
        if (!(task.result && task.result.formatted)) return null;
        if (task.status === "done" || task.status === "cancelled") return null;
        const pending = taskResultPending(task);
        return h(React.Fragment, null,
          pending.pendingChoices.length ? h("span", { className: "dps-badge st-review" }, `待你选择 ${pending.pendingChoices.length}`) : null,
          pending.pendingRequests.length ? h("span", { className: "dps-badge st-review" }, `待你提供 ${pending.pendingRequests.length}`) : null);
      }
      function RButton({ text, cls, onClick, icon, trailIcon, title, ariaLabel, disabled }) {
        return h("button", { type: "button", className: "dps-btn" + (cls ? " " + cls : ""), onClick, title, "aria-label": ariaLabel, disabled },
          icon ? iconElement(icon) : null,
          text ? h("span", null, text) : null,
          trailIcon ? iconElement(trailIcon) : null);
      }
      // 分裂按钮：主按钮执行默认启动模式，右侧下拉切换另一种（直接执行 / 等用户输入）
      function SplitButton({ text, cls, icon, onClick, altLabel, altOnClick, title, ariaLabel, disabled }) {
        const btnCls = "dps-btn" + (cls ? " " + cls : "");
        return h("span", { className: "dps-split" },
          h("button", { type: "button", className: btnCls, onClick, title, "aria-label": ariaLabel || text, disabled },
            icon ? iconElement(icon) : null,
            h("span", null, text)),
          h("button", {
            type: "button", className: btnCls, title: altLabel, "aria-label": altLabel, disabled,
            onClick: (event) => {
              event.stopPropagation();
              openPopMenu(event.currentTarget, [{ label: altLabel, icon, onClick: altOnClick }]);
            }
          }, iconElement("chevron")));
      }
      // 菜单项带另一种启动模式时，展开为两条（默认 + 备选）
      function expandAltMenu(items) {
        const out = [];
        for (const item of items || []) {
          out.push(item);
          if (item && item.alt) out.push({ label: item.alt.label, icon: item.alt.icon || item.icon, onClick: item.alt.onClick });
        }
        return out.map((x) => ({ label: x.label, icon: x.icon, danger: x.danger, onClick: x.onClick }));
      }
      function OverviewCard({ title, actions, children }) {
        return h("div", { className: "dps-card" },
          h("div", { className: "dps-card-head" },
            h("h3", null, title),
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
          h("span", { className: "dps-stat-label" }, label),
          sub ? h("span", { className: "dps-stat-sub" }, sub) : null
        ))));
        const steps = stage.steps || [];
        if (steps.length) {
          out.push(h("div", { key: "flow", className: "dps-card", style: { marginTop: "12px" } },
            h("div", { className: "dps-card-head" }, h("h3", null, "主流程")),
            h("ol", { className: "dps-flow-steps" }, steps.map((s, index) => h("li", {
              key: index, className: "dps-flow-step " + (s.done ? "done" : (stage.current === s.key ? "current" : ""))
            }, h("button", {
              type: "button", className: "dps-flow-btn", title: s.done ? "已完成" : undefined,
              onClick: () => goTab(s.tab)
            },
              h("span", { className: "dps-flow-node" }, s.done ? iconElement("check") : String(index + 1)),
              h("span", { className: "dps-flow-label" }, s.label),
              s.count ? h("span", { className: "dps-flow-count" + (s.alert ? " alert" : "") }, String(s.count)) : null
            )))),
            stage.nextStep ? h("div", { className: "dps-flow-next" },
              h("span", { className: "dps-flow-next-text" }, (() => {
                const picked = stage.current ? /^下一步「(.+?)」/.exec(stage.nextStep) : null;
                return picked ? "下一步「" + picked[1] + "」" : "主流程已全部完成";
              })())
            ) : null
          ));
        }
        const docActions = [
          overview ? h(SplitButton, { key: "edit", text: overview.content ? "修改" : "撰写", cls: "ai dps-btn-sm", onClick: () => pickDocsForSession(overview, "wait"), altLabel: "直接执行", altOnClick: () => pickDocsForSession(overview, "auto"), icon: "sparkles" }) : null,
          h("button", {
            key: "more", type: "button", className: "dps-icon-btn dps-row-more", title: "更多操作", "aria-label": "更多操作",
            onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, [
              { label: "直接初始化文档", icon: "sparkles", onClick: () => startDocsInitSession("auto") },
              { label: "初始化文档（先输入要求）", icon: "sparkles", onClick: () => startDocsInitSession("wait") }
            ]); }
          }, iconElement("more")),
          h(RButton, { key: "all", text: "全部", cls: "ghost dps-btn-sm", onClick: () => goTab("docs"), trailIcon: "arrow" })
        ].filter(Boolean);
        const docChildren = overview && overview.content
          ? [h(DocPreview, { key: "preview", content: overview.content })]
          : [h("div", { key: "empty", className: "dps-muted" }, "还没有概览内容")];
        const docCard = h(OverviewCard, { key: "doc", title: "概览文档", actions: docActions, children: docChildren });
        const taskChildren = [];
        if (!activeMainTasks.length) {
          taskChildren.push(h("div", { key: "empty", className: "dps-muted" }, "还没有任务"));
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
                sum ? h("span", { className: "dps-muted" }, `子任务 ${sum.done}/${sum.total} · ${sum.progress}%`) : null,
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
        mountPageReact(headSlot, h(PageHead, { title: "概览" }));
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
          role: "img", "aria-label": String(label || (p + "%"))
        },
          h("span", { className: "dps-st-ring-in" },
            h("b", null, String(p)),
            h("small", null, "%")
          )
        );
      }
      function SubtaskStack({ counts, total, label }) {
        const keys = SUBTASK_STATUS_ORDER.filter((k) => counts[k] > 0);
        const items = keys.map((k) => `${L.task[k]} ${counts[k]} 项`);
        const sep = "，";
        const aria = `${label || ""}：${items.join(sep) || "暂无子任务"}${sep}共 ${total} 项`;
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
              h("span", { className: "dps-st-eyebrow" }, "子任务总览"),
              h("div", { className: "dps-st-ov-title" },
                `${sum.total} 个子任务，收在 ${groupCount} 个主任务下`
              )
            )
          ),
          h("div", { className: "dps-st-ov-mid" },
            h("div", { className: "dps-st-ov-line" },
              h("span", null, "平均推进" + " ", h("b", null, sum.progress + "%")),
              h("span", null, "已完成" + " ", h("b", null, String(sum.done)), ` / ${sum.total}`)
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
            h("span", { className: "dps-st-board-title" }, iconElement("activity"), "进度看板"),
            h("span", { className: "dps-st-board-scope" }, `${task.code} · ${sum.total} 项`)
          ),
          h("div", { className: "dps-st-board-top" },
            h(SubtaskRing, { percent: sum.progress, tone: subtaskToneV5(sum.status), label: `平均推进 ${sum.progress}%` }),
            h("div", { className: "dps-st-board-copy" },
              h("span", { className: "dps-st-board-kicker" }, "平均推进"),
              h("span", { className: "dps-st-board-fig" }, String(sum.progress), h("small", null, "%")),
              h("span", { className: "dps-st-board-done" }, h("b", null, String(sum.done)), ` / ${sum.total} `, "已完成")
            )
          ),
          h("div", { className: "dps-st-board-dist" },
            h("div", { className: "dps-st-board-dist-label" }, "状态分布"),
            h(SubtaskStack, { counts: sum.counts, total: sum.total, label: `${task.code} 子任务状态分布` }),
            h(SubtaskLegend, { counts: sum.counts })
          ),
          foot ? h("div", { className: footCls }, foot) : null
        );
      }

      // 任务行内操作：第一个动作直接显示按钮，其余收进「更多操作」弹层菜单（锚点用 event.currentTarget）。
      function TaskRowActions({ actions, boxClass }) {
        const boxCls = boxClass || "dps-st-subactions";
        if (!actions.length) return h("span", { className: boxCls });
        const [first, ...rest] = actions;
        const primaryBtn = first.alt ? h(SplitButton, {
          text: first.label,
          cls: (first.cls ? first.cls + " " : "") + "dps-btn-sm",
          icon: first.icon,
          onClick: (event) => { event.stopPropagation(); first.fn(); },
          altLabel: first.alt.label,
          altOnClick: () => first.alt.fn()
        }) : h(RButton, {
          text: first.label,
          cls: (first.cls ? first.cls + " " : "") + "dps-btn-sm",
          icon: first.icon,
          onClick: (event) => { event.stopPropagation(); first.fn(); }
        });
        return h("span", { className: boxCls },
          primaryBtn,
          rest.length ? h("button", {
            type: "button", className: "dps-icon-btn dps-row-more", title: "更多操作", "aria-label": "更多操作",
            onClick: (event) => {
              event.stopPropagation();
              openPopMenu(event.currentTarget, expandAltMenu(rest.map((a) => ({ label: a.label, icon: a.icon, onClick: a.fn, alt: a.alt ? { label: a.alt.label, icon: a.icon, onClick: a.alt.fn } : undefined }))));
            }
          }, iconElement("more")) : null
        );
      }
      // 子任务行：整行可点开详情；标题仍是按钮（键盘可达），点击冒泡到行。
      function TaskSubtaskRow({ task }) {
        const p = task.status === "done" ? 100 : Math.max(0, Math.min(100, Math.round(Number(task.progress) || 0)));
        const titleChildren = [
          h("button", { key: "title", type: "button", className: "dps-st-titlebtn dps-st-sub-title" }, task.title),
          (task.priority === "P0" || task.priority === "P1") ? h("span", { key: "priority", className: "dps-tag" }, task.priority) : null,
          ...(task.tags || []).map((tag, i) => h("span", { key: "tag-" + i, className: "dps-tag" }, tag)),
          (task.blockedBy || []).length ? h("span", { key: "blocked", className: "dps-badge blocked" }, "阻塞：" + task.blockedBy.join("、")) : null
        ];
        return h("li", {
          className: "dps-st-subrow", "data-subtask": String(task.id),
          onClick: () => openTaskDrawerV5(task.id)
        },
          h("span", { className: "dps-st-subcode" }, task.code),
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
      // 任务页「审核」：只新建独立审核会话；首次启动 / 发送时由插件落库审核记录并置审核中，AI 不再负责
      const reviewStartLocks = new Set();
      function startTaskReviewV5(task, startMode) {
        const active = taskActiveReview(task);
        if (active) {
          toast(active.type === "manual" ? "人工审核已在进行中" : "审核已在进行中");
          openReviewDetail(active);
          return;
        }
        if (reviewStartLocks.has(task.id)) return;
        reviewStartLocks.add(task.id);
        Promise.resolve(startSession({
          kind: "review", taskCode: task.code, startMode: startMode || "auto",
          toast: `正在新建审核会话（${task.code}）…`
        })).finally(() => reviewStartLocks.delete(task.id));
      }
      // 人工审核：不新建会话；由人在审核页查看任务结果与交接后给出通过 / 不通过
      function startManualReview(task) {
        const active = taskActiveReview(task);
        if (active) {
          toast(active.type === "manual" ? "人工审核已在进行中" : "审核已在进行中");
          openReviewDetail(active);
          return;
        }
        const lockKey = "manual:" + task.id;
        if (reviewStartLocks.has(lockKey)) return;
        reviewStartLocks.add(lockKey);
        rpc("review.manualStart", { projectId: B().project.id, taskId: task.id })
          .then((res) => {
            state.selectedReviewId = res.review.id;
            if (!res.created) toast(res.hint || "审核已在进行中");
            return reloadBundle().then(renderAll).then(() => goTab("reviews"));
          })
          .catch((e) => toast(e.message, true))
          .finally(() => reviewStartLocks.delete(lockKey));
      }
      // 「继续」：打开任务最近一次执行会话接着干（保留上下文）；还没有执行会话时新建执行会话
      // startMode=auto 直接继续（插件来源通知唤醒原会话）；wait（默认）打开后等用户输入 / 发送
      function continueTask(task, startMode) {
        const mode = startMode === "auto" ? "auto" : "wait";
        const ids = (task.sessionIds || []).filter(Boolean);
        const latest = ids.length ? ids[ids.length - 1] : "";
        const draft = continueDraft(task);
        closeDrawer();
        if (latest) {
          if (mode === "auto") {
            const opened = openHostSession(latest, null, () => toast("无法自动打开上次执行会话，请在左侧工作区列表点击该会话", true));
            if (!opened) { toast("无法自动打开上次执行会话，请在左侧工作区列表点击该会话", true); return; }
            rpc("session.action.continue", { sessionId: latest, taskCode: task.code })
              .catch((e) => toast("自动继续失败：" + (e && e.message ? e.message : String(e)), true));
            return;
          }
          const opened = openHostSession(latest, draft ? { prompt: draft, appendDraft: true } : {}, () => toast("无法自动打开上次执行会话，请在左侧工作区列表点击该会话", true));
          if (!opened) toast("无法自动打开上次执行会话，请在左侧工作区列表点击该会话", true);
          return;
        }
        startSession({ kind: "execute", taskCode: task.code, prompt: draft, startMode: mode, toast: `正在新建执行会话继续 ${task.code}…` });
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
          startSession({ kind: "execute", taskCode: task.code, prompt: draft, startMode: "wait", toast: `正在新建执行会话继续 ${task.code}…` });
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
        const makeContinue = (label) => h(SplitButton, {
          text: label || "继续", cls: "ai", icon: "sparkles",
          onClick: () => continueTask(task, "wait"),
          altLabel: "直接继续", altOnClick: () => continueTask(task, "auto")
        });
        const makeSend = () => h(RButton, { text: "发送", cls: "primary", icon: "send", onClick: (event) => sendTaskAnswers(task, event.currentTarget) });
        const reopen = () => mutateTaskV5(task, { status: "todo", progress: 0 }, `${task.code} 已重开`);
        const finish = () => mutateTaskV5(task, { status: "done" }, `${task.code} 已完成`);
        const startReview = () => { closeDrawer(); startTaskReviewV5(task, "auto"); };
        const startReviewWait = () => { closeDrawer(); startTaskReviewV5(task, "wait"); };
        const reviewItem = () => ({ label: "直接审核", icon: "review", onClick: startReview, alt: { label: "先输入补充要求再审核", icon: "review", onClick: startReviewWait } });
        const reviewAgain = () => ({ label: "直接重审", icon: "review", onClick: startReview, alt: { label: "先输入补充要求再重审", icon: "review", onClick: startReviewWait } });
        const startManual = () => { closeDrawer(); startManualReview(task); };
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
          banner = { tone: "warn", icon: "help", title: `需要你处理 · ${parts.join(" · ")}` };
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
            mainBtn = h(SplitButton, {
              text: "直接执行", cls: "ai", icon: "sparkles",
              onClick: () => { closeDrawer(); startSession({ kind: "execute", taskCode: task.code, startMode: "auto", toast: `正在新建执行会话（${task.code}）…` }); },
              altLabel: "先输入要求再执行", altOnClick: () => { closeDrawer(); startSession({ kind: "execute", taskCode: task.code, startMode: "wait", toast: `正在新建执行会话（${task.code}）…` }); }
            });
            more.push({ label: "认领", icon: "check", onClick: () => mutateTaskV5(task, { claim: true }, `${task.code} 已认领`) });
          }
          more.push({ label: "完成", icon: "check", onClick: finish });
        } else if (!isParent && task.status === "doing") {
          mainBtn = makeContinue("继续");
          // 已有交接的进行中任务也可直接发起审核（与「标记待审核后再审核」等价）
          if ((task.handoffs || []).length) {
            more.push(reviewItem());
            more.push({ label: "人工审核", icon: "review", onClick: startManual });
          }
          more.push({ label: "标记待审核", onClick: () => mutateTaskV5(task, { status: "review" }, `${task.code} → 待审核`) });
          more.push({ label: "完成", icon: "check", onClick: finish });
        } else if (!isParent && task.status === "review") {
          if (passedReview) {
            mainBtn = h(RButton, { text: "完成", cls: "accept", icon: "check", onClick: finish });
            more.push({ label: "继续", icon: "play", onClick: () => continueTask(task, "wait"), alt: { label: "直接继续", icon: "play", onClick: () => continueTask(task, "auto") } });
            more.push(reviewAgain());
            more.push({ label: "人工审核", icon: "review", onClick: startManual });
          } else {
            mainBtn = h(SplitButton, { text: "直接审核", cls: "primary", icon: "review", onClick: startReview, altLabel: "先输入补充要求再审核", altOnClick: startReviewWait });
            more.push({ label: "人工审核", icon: "review", onClick: startManual });
            more.push({ label: "继续", icon: "play", onClick: () => continueTask(task, "wait"), alt: { label: "直接继续", icon: "play", onClick: () => continueTask(task, "auto") } });
            more.push({ label: "完成", icon: "check", onClick: finish });
          }
        } else if (!isParent && task.status === "done") {
          mainBtn = makeContinue("继续会话");
          if (activeReview) more.push({ label: "查看审核", icon: "review", onClick: () => openReviewDetail(activeReview) });
          else {
            more.push(reviewItem());
            more.push({ label: "人工审核", icon: "review", onClick: startManual });
          }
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
      // 任务说明 / 交接正文：轻量 Markdown 渲染为阅读态（引用块=重点卡、**加粗**=重点词、- [ ] =验收清单）
      function TaskDescBody({ text }) {
        const ref = React.useRef(null);
        React.useEffect(() => {
          if (ref.current) bindXref(ref.current);
        }, [text]);
        return h("div", {
          ref, className: "dps-doc-view dps-md-body",
          dangerouslySetInnerHTML: { __html: mdToHtml(text) }
        });
      }
      function TaskStatusBadge({ task }) {
        const st = taskDisplayStatus(task);
        return h("span", { className: "dps-badge " + (st.key || ""), title: st.title ? st.title : undefined }, st.label || "");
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
            h("div", { className: "dps-task-next-copy" }, banner.title || "")
          ));
        }
        if (latest) out.push(h(TaskResultCard, { key: "result", task, latest }));
        if (task.detail) {
          if (latest) {
            out.push(h("details", { key: "detail", className: "dps-details" },
              h("summary", null, "任务说明"),
              h("div", { className: "dps-handoff dps-desc-box", style: { marginTop: "6px" } },
                h(TaskDescBody, { text: task.detail }))
            ));
          } else {
            out.push(h("div", { key: "detail", className: "dps-handoff dps-desc-box" },
              h("div", { className: "dps-task-desc-head" }, "任务说明"),
              h(TaskDescBody, { text: task.detail })));
          }
        }
        if (oldHandoffs.length) {
          out.push(h("details", { key: "history", className: "dps-details" },
            h("summary", null, `历史交接（${oldHandoffs.length}）`),
            oldHandoffs.map((hnd, index) => {
              const reps = (task.responses || []).filter((r) => r.handoffAt === hnd.at);
              return h("div", { key: index, className: "dps-handoff", style: { marginTop: "6px" } },
                h("div", { className: "dps-handoff-head" }, fmtTime(hnd.at) + " · " + (hnd.device || "")),
                h(TaskDescBody, { text: hnd.content }),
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
              onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, expandAltMenu(more)); }
            }, iconElement("more")) : null
          ));
        }
        return h(React.Fragment, null, out);
      }

      // 任务行操作：只把「下一步」做成按钮，其余收进 ⋯ 菜单
      function taskRowActions(task) {
        const acts = [];
        const add = (label, cls, iconName, fn, alt) => acts.push({ label, cls, icon: iconName, fn, alt });
        const exec = (mode) => startSession({ kind: "execute", taskCode: task.code, startMode: mode || "auto", toast: `正在新建执行会话（${task.code}）…` });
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
        const manualReview = () => startManualReview(task);
        const cont = (label, cls, iconName) => add(label, cls, iconName, () => continueTask(task, "wait"), { label: "直接继续", icon: "play", fn: () => continueTask(task, "auto") });
        const review = (label, cls, iconName) => add(label, cls, iconName, () => startTaskReviewV5(task, "auto"), { label: "先输入补充要求再审核", icon: "review", fn: () => startTaskReviewV5(task, "wait") });
        const reviewAgain = () => add("直接重审", "", "review", () => startTaskReviewV5(task, "auto"), { label: "先输入补充要求再重审", icon: "review", fn: () => startTaskReviewV5(task, "wait") });
        const primaryForActive = (fallback) => {
          if (needsAction) { add("处理", "primary", "help", handle); return; }
          if (canSend) { add("发送", "primary", "send", () => sendTaskAnswers(task, null)); return; }
          if (allSent) { cont("查看会话", "ai", "sparkles"); return; }
          if (readyToContinue) { cont("继续", "ai", "sparkles"); return; }
          fallback();
        };
        if (task.status === "todo") {
          if (activeReview) {
            primaryForActive(() => viewReview(activeReview, "primary"));
            if (!waitingForUser) {
              add("直接执行", "ai", "sparkles", () => exec("auto"), { label: "先输入要求再执行", icon: "sparkles", fn: () => exec("wait") });
              add("完成", "accept", "check", finish);
            }
          } else {
            primaryForActive(() => add("直接执行", "ai", "sparkles", () => exec("auto"), { label: "先输入要求再执行", icon: "sparkles", fn: () => exec("wait") }));
            if (!waitingForUser) add("完成", "accept", "check", finish);
          }
        } else if (task.status === "doing") {
          if (activeReview) {
            primaryForActive(() => viewReview(activeReview, "primary"));
            if (!waitingForUser) {
              cont("继续", "ai", "sparkles");
              add("标记待审核", "", null, () => mutateTaskV5(task, { status: "review" }, `${task.code} → 待审核`));
              add("完成", "accept", "check", finish);
            }
          } else {
            primaryForActive(() => cont("继续", "ai", "sparkles"));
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
              if (!needsAction) cont("继续", "", "play");
              add("完成", "accept", "check", finish);
            }
          } else if (passedReview) {
            // 审核已通过：下一步是人工验收（完成），重新审核收进 ⋯ 菜单
            primaryForActive(() => add("完成", "accept", "check", finish));
            if (!waitingForUser) {
              if (!needsAction) cont("继续", "", "play");
              reviewAgain();
              add("人工审核", "", "review", manualReview);
            }
          } else {
            primaryForActive(() => review("直接审核", "primary", "review"));
            if (!waitingForUser) {
              add("人工审核", "", "review", manualReview);
              if (!needsAction) cont("继续", "", "play");
              add("完成", "accept", "check", finish);
            }
          }
        } else if (task.status === "done") {
          if (activeReview) viewReview(activeReview, "primary");
          else {
            review("直接审核", "", "review");
            add("人工审核", "", "review", manualReview);
          }
          cont("继续", "", "play");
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
              className: "dps-st-tabs", role: "tablist", "aria-label": `${task.code} 子任务筛选`,
              onKeyDown: onTabsKeyDown
            }, available.map((key) => {
              const count = key === "all" ? sum.total : sum.counts[key];
              const selected = key === active;
              return h("button", {
                key, type: "button", className: "dps-st-tab" + (selected ? " active" : ""),
                role: "tab", id: `dps-st-tab-${task.id}-${key}`, "aria-selected": selected ? "true" : "false",
                tabIndex: selected ? 0 : -1, "data-subtask-filter": String(task.id), "data-status": key,
                "aria-controls": `dps-st-sublist-${task.id}`, onClick: () => select(key)
              }, key === "all" ? "全部" : (L.task[key] || key),
                h("span", { className: "dps-st-tab-count" }, String(count)));
            })),
            h("span", { className: "dps-st-pane-hint" }, active === "all" ? `${sum.total} 项` : `${visible.length} / ${sum.total} 项`)
          ),
          h("div", { className: "dps-st-listwrap" },
            h("div", { className: "dps-st-sublist-head", "aria-hidden": "true" },
              ["编号", "子任务", "状态", "推进", "操作"].map((x, i) => h("span", { key: i }, x))),
            visible.length
              ? h("ul", {
                id: `dps-st-sublist-${task.id}`, role: "tabpanel",
                "aria-labelledby": `dps-st-tab-${task.id}-${active}`, className: "dps-st-sublist"
              }, visible.map((k) => h(TaskSubtaskRow, { key: k.id, task: k })))
              : h("div", {
                id: `dps-st-sublist-${task.id}`, role: "tabpanel",
                "aria-labelledby": `dps-st-tab-${task.id}-${active}`, className: "dps-st-empty"
              }, "当前筛选下没有子任务")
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
            h("span", null, "含子任务"),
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
            "aria-label": `${task.code} 子任务与进度看板`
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
            }, statusOptions.map((o, i) => h("option", { key: i, value: o.value }, o.label))),
            h("select", {
              className: "dps-select", "aria-label": "任务类型", title: "任务类型", value: typeFilter,
              onChange: (event) => { setTypeFilter(event.target.value); state.taskFilterType = event.target.value; }
            }, typeOptions.map((o, i) => h("option", { key: i, value: o.value }, o.label))),
            h("input", {
              className: "dps-input", type: "search", placeholder: "搜索主任务标题或编号", "aria-label": "搜索主任务",
              value: query,
              onChange: (event) => { setQuery(event.target.value); state.taskFilterQ = event.target.value; }
            }),
            h("span", { className: "dps-spacer" }),
            h("span", { className: "dps-muted" },
              `可开工 ${summary.readyTasks.length} · 被阻塞 ${summary.blockedTasks.length} · 子任务 ${taskActiveSubtasksV5().length}`)
          ),
          activeSubtasks.length ? h("div", { className: "dps-st-ov-slot" }, h(SubtaskOverview, { mainTasks, subtasks: activeSubtasks })) : null,
          h("div", { className: "dps-st-list-slot" },
            h("div", { className: "dps-st-listbar" },
              h("h2", null, "主任务"),
              h("small", null, `${countText} · 普通任务 ${plain} · 存在子任务 ${withSubtasks}`)
            ),
            visible.length
              ? h(React.Fragment, null,
                h("div", { className: "dps-st-head", "aria-hidden": "true" },
                  ["编号", "主任务", "状态", "操作"].map((x, i) => h("span", { key: i }, x))),
                h("div", { className: "dps-st-list" }, visible.map((t) => h(TaskMainItem, { key: t.id, task: t, rerender: forceRender })))
              )
              : h("div", { className: "dps-st-noresult" }, "没有匹配的主任务")
          )
        );
      }
      // 无任务时的空态（React）：与原 emptyState(title, "", [btn(...)]) 输出同构（strong + 空说明 + cta 按钮）。
      function TasksEmptyState({ onCreate, onCreateDirect }) {
        return h("div", { className: "dps-empty" },
          h("strong", null, "还没有任务"),
          h("div", null, ""),
          h("div", { className: "dps-empty-cta" }, h(SplitButton, {
            text: "新建任务", cls: "ai", onClick: onCreate, icon: "sparkles",
            altLabel: "直接开始沟通", altOnClick: onCreateDirect
          }))
        );
      }
      function renderTasksV5(container, headSlot) {
        const tasks = B().tasks || [];
        const talk = (mode) => startSession({ kind: "task", startMode: mode || "wait", toast: "正在新建任务沟通会话…" });
        mountPageReact(headSlot, h(PageHead, {
          title: "任务",
          actions: [h(SplitButton, {
            text: "新建任务", cls: "ai", onClick: () => talk("wait"), icon: "sparkles",
            altLabel: "直接开始沟通", altOnClick: () => talk("auto")
          })]
        }));
        if (!tasks.length) {
          mountPageReact(container, h(TasksEmptyState, { onCreate: () => talk("wait"), onCreateDirect: () => talk("auto") }));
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
              key: m.key, type: "button", id: "dps-doc-tab-" + m.key, title: m.title,
              className: "dps-doc-tab" + (docView === m.key ? " active" : ""),
              role: "tab", "aria-selected": docView === m.key ? "true" : "false", "aria-controls": "dps-doc-view-pane",
              onClick: () => switchView(m.key)
            },
              iconElement(m.icon),
              h("span", null, m.label),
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
          h("div", { key: "head", className: "dps-tree-head" }, q ? `文档（${docs.length}）· 匹配 ${visible.length}` : `文档（${docs.length}）`)
        ];
        if (!items.length) {
          treeChildren.push(h("div", { key: "empty", className: "dps-muted" }, "还没有文档"));
        } else {
          treeChildren.push(h("input", {
            key: "search", type: "search", className: "dps-input dps-doc-search",
            placeholder: "搜索文档标题", "aria-label": "搜索文档标题",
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
                  ? h("span", { className: "dps-badge creating" }, "固定")
                  : h("span", { className: "dps-tree-code" }, d.code)
              ))
              : h("div", { className: "dps-muted dps-tree-empty" }, "没有匹配的文档")
          ));
        }
        const tree = h("aside", { className: "dps-tree-box" }, treeChildren);
        const doc = B().docs.find((x) => x.id === state.docSelectedId);
        const right = h("div", { className: "dps-card dps-doc-card" },
          doc ? h(DocRightContent, { doc }) : h("div", { className: "dps-empty" }, "选择一篇文档查看")
        );
        return h(React.Fragment, null, modeBar,
          h("div", {
            className: "dps-cols-docs", id: "dps-doc-view-pane", role: "tabpanel", "aria-labelledby": "dps-doc-tab-docs"
          }, tree, right));
      }
      function renderDocs(container, headSlot) {
        mountPageReact(headSlot, h(PageHead, {
          title: "文档",
          actions: [h(SplitButton, {
            text: "直接初始化", cls: "ai", onClick: () => startDocsInitSession("auto"), icon: "sparkles",
            altLabel: "先输入要求再初始化", altOnClick: () => startDocsInitSession("wait")
          })]
        }));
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
                h("span", { className: "dps-badge " + doc.status }, L.doc[doc.status] || doc.status),
                h("span", { className: "dps-doc-trash-at" }, `已删除 · ${fmtTime(doc.deletedAt)}`),
                h("span", null, `更新 ${fmtTime(doc.updatedAt)} · v${doc.version}`)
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
        const treeChildren = [h("div", { key: "head", className: "dps-tree-head" }, `垃圾箱（${trashDocs.length}）`)];
        let right;
        if (!trashDocs.length) {
          treeChildren.push(h("div", { key: "empty", className: "dps-muted dps-tree-empty" }, "垃圾箱是空的"));
          right = h("div", { className: "dps-card dps-doc-card" },
            h("div", { className: "dps-empty" },
              h("strong", null, "垃圾箱是空的"),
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
          h("span", null, "垃圾箱"),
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
          h("span", null, "文档列表"),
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
          h("span", null, "目录"),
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
            }, p.label);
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
        actions.push(h(SplitButton, {
          key: "edit", text: doc.content || doc.implContent ? "修改" : "撰写", cls: "ai dps-btn-sm", icon: "sparkles",
          onClick: () => pickDocsForSession(doc, "wait"),
          altLabel: "直接执行", altOnClick: () => pickDocsForSession(doc, "auto")
        }));
        actions.push(h("button", {
          key: "more", type: "button", className: "dps-icon-btn dps-row-more", title: "更多操作", "aria-label": "更多操作",
          onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, menu); }
        }, iconElement("more")));
        const eyebrow = h("div", { className: "dps-doc-eyebrow" },
          h("span", { className: "dps-code-chip" }, doc.code),
          h("span", { className: "dps-badge " + doc.status }, L.doc[doc.status] || doc.status),
          h("span", null, `更新 ${fmtTime(doc.updatedAt)} · v${doc.version}`)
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
              h("strong", null, "还没有正文"),
              h("div", null, ""),
              h("div", { className: "dps-empty-cta" },
                h(SplitButton, {
                  text: "撰写", cls: "ai", icon: "sparkles",
                  onClick: () => pickDocsForSession(doc, "wait"),
                  altLabel: "直接执行", altOnClick: () => pickDocsForSession(doc, "auto")
                }))));
        } else if (!bodyText) {
          view = h("div", { ref: viewRef, className: "dps-doc-view dps-doc-paper" },
            h("div", { className: "dps-muted dps-doc-ro-empty" }, "暂无内容"));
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
            h("span", null, `版本历史 · ${revisions.length} 次留档`)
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
      // 审核未提交代码（固定入口）：不选任务，固定审核当前工作区未提交的改动
      function confirmWorkspaceReview(startMode) {
        const mode = startMode === "wait" ? "wait" : "auto";
        confirmModal(
          "审核改动",
          mode === "auto"
            ? "审核当前工作区未提交的代码改动？将新建独立审核会话并由插件落库审核记录后直接开始审核，不关联任务。"
            : "审核当前工作区未提交的代码改动？将新建独立审核会话，等你在会话里输入补充要求并发送后才开始审核，不关联任务。",
          () => startWorkspaceReview(mode),
          false,
          "审核"
        );
      }
      function startWorkspaceReview(startMode) {
        const lockKey = "workspace:" + B().project.id;
        if (reviewStartLocks.has(lockKey)) return;
        reviewStartLocks.add(lockKey);
        closeDrawer();
        Promise.resolve(startSession({
          kind: "review", taskCode: "", sessionIds: [], startMode: startMode || "auto",
          toast: "正在新建审核会话…"
        })).finally(() => reviewStartLocks.delete(lockKey));
      }
      // 发起审核：只新建独立审核会话；首次启动 / 发送时插件落库审核记录并置审核中
      function startReview(task, type, sessionIds, startMode) {
        const active = taskActiveReview(task);
        if (active) {
          toast(active.type === "manual" ? "人工审核已在进行中" : "审核已在进行中");
          openReviewDetail(active);
          return;
        }
        const lockKey = "review:" + (type || "") + ":" + task.id;
        if (reviewStartLocks.has(lockKey)) return;
        reviewStartLocks.add(lockKey);
        Promise.resolve(startSession({
          kind: type === "sessions" ? "review-sessions" : "review",
          taskCode: task.code, sessionIds: sessionIds || [], startMode: startMode || "auto",
          toast: `正在新建审核会话（${task.code}）…`
        })).finally(() => reviewStartLocks.delete(lockKey));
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
              h("span", { className: "dps-badge " + (st.key || ""), title: st.title ? st.title : undefined }, st.label || ""),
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

      // ---- Tab：仓库（本地 Git 仓库：改动 / diff / 选文件提交 / 推送 / 分支切换与合并 / 提交记录；冲突一律只读） ----
      const LG_COMMIT_LIMIT = 30;
      const LG_DIFF_RENDER_LINES = 1500;
      function gitRepoHasChanges(repo) {
        const c = (repo && repo.counts) || {};
        return Boolean(repo && (repo.conflict || Number(c.total) > 0));
      }
      function gitRepoCountsText(counts) {
        const c = counts || {};
        const parts = [];
        if (c.conflicted) parts.push(`冲突 ${c.conflicted}`);
        if (c.untracked) parts.push(`未跟踪 ${c.untracked}`);
        return parts;
      }
      function GitDiffLines({ text }) {
        const all = String(text || "").split(/\r?\n/);
        const shown = all.slice(0, LG_DIFF_RENDER_LINES);
        let inHunk = false;
        let oldLine = null;
        let newLine = null;
        const nodes = shown.map((line, index) => {
          let cls = "meta";
          let num = "";
          if (line.startsWith("diff --git ")) {
            inHunk = false;
            oldLine = null;
            newLine = null;
          } else if (line.startsWith("@@")) {
            inHunk = true;
            cls = "hunk";
            const match = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
            oldLine = match ? Number(match[1]) : null;
            newLine = match ? Number(match[2]) : null;
          } else if (inHunk) {
            if (line.startsWith("\\")) {
              cls = "meta";
            } else if (line.startsWith("+")) {
              cls = "add";
              if (newLine !== null) { num = String(newLine); newLine += 1; }
            } else if (line.startsWith("-")) {
              cls = "del";
              if (oldLine !== null) { num = String(oldLine); oldLine += 1; }
            } else {
              cls = "ctx";
              if (newLine !== null) num = String(newLine);
              else if (oldLine !== null) num = String(oldLine);
              if (oldLine !== null) oldLine += 1;
              if (newLine !== null) newLine += 1;
            }
          }
          return h("div", { key: index, className: "lg-dline " + cls },
            h("span", { className: "lg-lnum" }, num),
            h("span", { className: "lg-ltext" }, line || " "));
        });
        if (all.length > LG_DIFF_RENDER_LINES) {
          nodes.push(h("div", { key: "rest", className: "lg-dline meta" },
            h("span", { className: "lg-ltext" }, `…… 只显示前 ${LG_DIFF_RENDER_LINES} 行，完整差异请到编辑器查看`)));
        }
        return h(React.Fragment, null, nodes);
      }
      function LocalReposPage({ projectId }) {
        const [repos, setRepos] = React.useState([]);
        const [reposLoaded, setReposLoaded] = React.useState(false);
        const [repoId, setRepoIdState] = React.useState(() => state.gitRepoId || null);
        const [detail, setDetail] = React.useState(null);
        const [commits, setCommits] = React.useState([]);
        const [logNote, setLogNote] = React.useState("");
        const [loadingRepos, setLoadingRepos] = React.useState(false);
        const [loadingDetail, setLoadingDetail] = React.useState(false);
        const [busy, setBusy] = React.useState("");
        const [listError, setListError] = React.useState("");
        const [detailError, setDetailError] = React.useState("");
        const [actionError, setActionError] = React.useState("");
        const [commitMsg, setCommitMsg] = React.useState("");
        const [selectedPaths, setSelectedPaths] = React.useState([]);
        const [branches, setBranches] = React.useState(null);
        const [branchError, setBranchError] = React.useState("");
        const [switchTarget, setSwitchTarget] = React.useState("");
        const [mergeTarget, setMergeTarget] = React.useState("");
        const [viewer, setViewer] = React.useState(null);
        const alive = React.useRef(true);
        const busyRef = React.useRef(false);
        const repoIdRef = React.useRef(repoId);
        const listSeq = React.useRef(0);
        const detailSeq = React.useRef(0);
        const viewerSeq = React.useRef(0);
        const viewerRef = React.useRef(null);
        const applyViewer = (next) => { viewerRef.current = next; setViewer(next); };

        const loadRepoList = (preferId) => {
          const seq = ++listSeq.current;
          setLoadingRepos(true);
          return rpc("git.repos", { projectId }).then((res) => {
            if (!alive.current || seq !== listSeq.current) return;
            const list = res && Array.isArray(res.repos) ? res.repos : [];
            setRepos(list);
            setReposLoaded(true);
            setListError("");
            const ids = list.map((item) => item.repo && item.repo.id).filter(Boolean);
            let next = preferId && ids.includes(preferId) ? preferId : (ids.includes(repoIdRef.current) ? repoIdRef.current : null);
            if (!next) {
              // 默认优先选“可操作的改动仓库”，避免首次进入落在只能只读的冲突仓库上
              const pick = list.find((item) => !item.error && !item.blockReason && gitRepoHasChanges(item))
                || list.find((item) => gitRepoHasChanges(item))
                || list.find((item) => !item.error)
                || list[0];
              next = pick && pick.repo ? pick.repo.id : null;
            }
            if (next !== repoIdRef.current) {
              repoIdRef.current = next;
              state.gitRepoId = next;
              setRepoIdState(next);
            }
          }).catch((e) => {
            if (!alive.current || seq !== listSeq.current) return;
            setReposLoaded(true);
            setListError(e instanceof Error ? e.message : String(e));
          }).finally(() => {
            if (alive.current && seq === listSeq.current) setLoadingRepos(false);
          });
        };
        const loadDetail = (id) => {
          if (!id) return Promise.resolve();
          const seq = ++detailSeq.current;
          setLoadingDetail(true);
          setDetailError("");
          const statusReq = rpc("git.status", { projectId, repo: id });
          const logReq = rpc("git.log", { projectId, repo: id, limit: LG_COMMIT_LIMIT })
            .catch((e) => ({ error: e instanceof Error ? e.message : String(e), commits: [] }));
          const branchReq = rpc("git.branches", { projectId, repo: id })
            .catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
          return Promise.all([statusReq, logReq, branchReq]).then(([status, log, branchRes]) => {
            if (!alive.current || seq !== detailSeq.current) return;
            setDetail(status);
            setCommits(log && Array.isArray(log.commits) ? log.commits : []);
            setLogNote(log && log.error ? `提交记录读取失败：${log.error}` : "");
            if (branchRes && branchRes.error) {
              setBranches(null);
              setBranchError(branchRes.error);
              setSwitchTarget("");
              setMergeTarget("");
            } else {
              const local = branchRes && Array.isArray(branchRes.local) ? branchRes.local : [];
              const remote = branchRes && Array.isArray(branchRes.remote) ? branchRes.remote : [];
              setBranches({ local, remote });
              setBranchError("");
              setSwitchTarget((prev) => {
                if (prev && local.some((b) => b.name === prev && !b.current)) return prev;
                const target = local.find((b) => !b.current) || local[0];
                return target ? target.name : "";
              });
              setMergeTarget((prev) => {
                const candidates = [
                  ...local.filter((b) => !b.current).map((b) => b.ref),
                  ...remote.map((b) => b.ref)
                ];
                if (prev && candidates.includes(prev)) return prev;
                return candidates[0] || "";
              });
            }
          }).catch((e) => {
            if (!alive.current || seq !== detailSeq.current) return;
            setDetail(null);
            setCommits([]);
            setLogNote("");
            setBranches(null);
            setBranchError("");
            setSwitchTarget("");
            setMergeTarget("");
            setDetailError(e instanceof Error ? e.message : String(e));
          }).finally(() => {
            if (alive.current && seq === detailSeq.current) setLoadingDetail(false);
          });
        };

        React.useEffect(() => {
          alive.current = true;
          loadRepoList();
          return () => {
            alive.current = false;
            listSeq.current += 1;
            detailSeq.current += 1;
            viewerSeq.current += 1;
          };
        }, [projectId]);

        React.useEffect(() => {
          if (!repoId) {
            setDetail(null);
            setCommits([]);
            setLogNote("");
            applyViewer(null);
            return;
          }
          setDetail(null);
          setCommits([]);
          setLogNote("");
          setDetailError("");
          setActionError("");
          setCommitMsg("");
          setSelectedPaths([]);
          setBranches(null);
          setBranchError("");
          setSwitchTarget("");
          setMergeTarget("");
          applyViewer(null);
          viewerSeq.current += 1;
          loadDetail(repoId);
        }, [repoId, projectId]);

        // 改动刷新后，只保留仍在列表里的勾选文件；冲突文件不可勾选。
        React.useEffect(() => {
          if (!detail) {
            setSelectedPaths((prev) => (prev.length ? [] : prev));
            return;
          }
          const selectable = new Set((detail.files || []).filter((file) => !file.conflict).map((file) => file.path));
          setSelectedPaths((prev) => {
            const next = prev.filter((filePath) => selectable.has(filePath));
            return next.length === prev.length ? prev : next;
          });
        }, [detail]);

        const refreshPage = () => {
          if (busyRef.current) return;
          loadRepoList(repoIdRef.current).then(() => loadDetail(repoIdRef.current));
        };
        const selectRepo = (id) => {
          if (!id || busyRef.current || id === repoIdRef.current) return;
          repoIdRef.current = id;
          state.gitRepoId = id;
          setRepoIdState(id);
        };
        const runAction = async (key, fn) => {
          if (busyRef.current) return false;
          busyRef.current = true;
          setBusy(key);
          setActionError("");
          let ok = false;
          try {
            const res = await fn();
            if (!alive.current) return false;
            ok = true;
            if (res && res.message) toast(res.message);
            applyViewer(null);
            viewerSeq.current += 1;
            await loadRepoList(repoIdRef.current);
            await loadDetail(repoIdRef.current);
          } catch (e) {
            if (!alive.current) return false;
            const msg = e instanceof Error ? e.message : String(e);
            setActionError(msg);
            toast(msg, true);
            await loadDetail(repoIdRef.current);
          } finally {
            busyRef.current = false;
            if (alive.current) setBusy("");
          }
          return ok;
        };
        const selectedCommitPaths = () => {
          const files = detail && Array.isArray(detail.files) ? detail.files : [];
          const selected = new Set(selectedPaths);
          return files.filter((file) => !file.conflict && selected.has(file.path)).map((file) => file.path);
        };
        const toggleSelected = (filePath, checked) => {
          setSelectedPaths((prev) => (checked
            ? (prev.includes(filePath) ? prev : [...prev, filePath])
            : prev.filter((item) => item !== filePath)));
        };
        const toggleAllSelected = (checked) => {
          const files = detail && Array.isArray(detail.files) ? detail.files : [];
          setSelectedPaths(checked ? files.filter((file) => !file.conflict).map((file) => file.path) : []);
        };
        const submitCommit = async () => {
          const message = commitMsg.trim();
          if (!message) { toast("请填写提交说明", true); return; }
          const paths = selectedCommitPaths();
          if (!paths.length) { toast("请先勾选要提交的文件", true); return; }
          const ok = await runAction("commit", () => rpc("git.commit", { projectId, repo: repoIdRef.current, message, paths }));
          if (ok && alive.current) {
            setCommitMsg("");
            setSelectedPaths([]);
          }
        };
        const branchOpBlockedMessage = () => {
          if (!detail) return "正在读取仓库状态";
          if (detail.blockReason) return detail.blockReason;
          if (Number((detail.counts || {}).total) > 0) return "工作区有未提交改动（含未跟踪文件），请先提交或在外部处理后，再切换或合并分支";
          return "";
        };
        const doSwitchBranch = () => {
          if (!detail || !switchTarget || busyRef.current) return;
          const blocked = branchOpBlockedMessage();
          if (blocked) { toast(blocked, true); return; }
          if (switchTarget === detail.branch) { toast("当前已经在这个分支", true); return; }
          runAction("switch", () => rpc("git.switch", { projectId, repo: repoIdRef.current, branch: switchTarget }));
        };
        const confirmMerge = () => {
          if (!detail || !mergeTarget || busyRef.current) return;
          const blocked = branchOpBlockedMessage();
          if (blocked) { toast(blocked, true); return; }
          const allBranches = branches ? [...branches.local, ...branches.remote] : [];
          const source = allBranches.find((entry) => entry.ref === mergeTarget);
          if (!source) { toast("请选择要合并的分支", true); return; }
          const sourceNote = source.kind === "remote" ? "（远端跟踪分支，先「获取远端」可更新到最新）" : "";
          confirmModal("合并分支", `将把「${source.name}」${sourceNote}合并到当前分支「${detail.branch}」。合并前会预检冲突，有冲突会直接拒绝并提示；不会自动解决冲突，也不会自动推送。`, async () => {
            closeDrawer();
            await runAction("merge", () => rpc("git.merge", { projectId, repo: repoIdRef.current, ref: mergeTarget }));
          }, false, "合并");
        };
        const confirmPush = () => {
          const d = detail;
          if (!d || !d.canPush || busyRef.current) return;
          const rep = repoIdRef.current;
          const repInfo = d.repo || {};
          const repLabel = repInfo.isRoot ? `${repInfo.name || rep}（工作区根）` : (repInfo.name || rep);
          const pushTarget = d.pushTarget;
          const upstreamText = pushTarget
            ? (pushTarget.setUpstream ? `并设置上游到 ${pushTarget.remote}/${pushTarget.branch}` : `到 ${pushTarget.remote}/${pushTarget.branch}`)
            : "";
          confirmModal("推送到远端", `将推送仓库「${repLabel}」的 ${d.branch} 分支${upstreamText}。不会强制推送；若远端有新提交或仓库存在冲突 / 合并中，会直接拒绝并提示。`, async () => {
            closeDrawer();
            await runAction("push", () => rpc("git.push", { projectId, repo: rep }));
          }, false, "推送");
        };
        const showFileDiff = (filePath) => {
          if (!filePath || !repoIdRef.current) return;
          const seq = ++viewerSeq.current;
          const repo = repoIdRef.current;
          applyViewer({ kind: "file", path: filePath, loading: true });
          rpc("git.diff", { projectId, repo, path: filePath }).then((res) => {
            if (!alive.current || seq !== viewerSeq.current) return;
            applyViewer({ kind: "file", path: filePath, loading: false, data: res });
          }).catch((e) => {
            if (!alive.current || seq !== viewerSeq.current) return;
            applyViewer({ kind: "file", path: filePath, loading: false, error: e instanceof Error ? e.message : String(e) });
          });
        };
        const toggleFile = (filePath) => {
          if (viewerRef.current && viewerRef.current.kind === "file" && viewerRef.current.path === filePath && !viewerRef.current.loading) {
            viewerSeq.current += 1;
            applyViewer(null);
            return;
          }
          showFileDiff(filePath);
        };
        const showCommitDetail = (hash) => {
          if (!hash || !repoIdRef.current) return;
          const seq = ++viewerSeq.current;
          const repo = repoIdRef.current;
          applyViewer({ kind: "commit", hash, loading: true });
          rpc("git.show", { projectId, repo, hash }).then((res) => {
            if (!alive.current || seq !== viewerSeq.current) return;
            applyViewer({ kind: "commit", hash, loading: false, data: res });
          }).catch((e) => {
            if (!alive.current || seq !== viewerSeq.current) return;
            applyViewer({ kind: "commit", hash, loading: false, error: e instanceof Error ? e.message : String(e) });
          });
        };
        const toggleCommit = (commit) => {
          if (viewerRef.current && viewerRef.current.kind === "commit" && viewerRef.current.hash === commit.hash && !viewerRef.current.loading) {
            viewerSeq.current += 1;
            applyViewer(null);
            return;
          }
          showCommitDetail(commit.hash);
        };
        const openCommitFile = (hash, filePath) => {
          if (!hash || !filePath || !repoIdRef.current) return;
          const seq = ++viewerSeq.current;
          const repo = repoIdRef.current;
          applyViewer({ kind: "commitFile", hash, path: filePath, loading: true });
          rpc("git.commitDiff", { projectId, repo, hash, path: filePath }).then((res) => {
            if (!alive.current || seq !== viewerSeq.current) return;
            applyViewer({ kind: "commitFile", hash, path: filePath, loading: false, data: res });
          }).catch((e) => {
            if (!alive.current || seq !== viewerSeq.current) return;
            applyViewer({ kind: "commitFile", hash, path: filePath, loading: false, error: e instanceof Error ? e.message : String(e) });
          });
        };
        const backToCommit = () => {
          const current = viewerRef.current;
          if (current && current.kind === "commitFile" && current.hash) showCommitDetail(current.hash);
        };

        const repoButtons = repos.map((item) => {
          const info = item.repo || {};
          const c = item.counts || {};
          const changes = gitRepoHasChanges(item);
          const name = info.isRoot ? `${info.name}（根）` : info.name;
          return h("button", {
            key: info.id, type: "button",
            className: "lg-repo" + (info.id === repoId ? " active" : ""),
            "aria-pressed": info.id === repoId ? "true" : "false",
            title: item.error ? `${info.relPath || "."}：${item.error}` : `${info.relPath || "."} · ${item.branch || (item.detached ? "分离 HEAD" : "空仓库")}`,
            onClick: () => selectRepo(info.id)
          },
            iconElement("branch"),
            h("span", { className: "lg-repo-name" }, name || info.id),
            info.branch ? h("span", { className: "lg-repo-meta" }, info.branch) : null,
            item.error ? h("span", { className: "lg-repo-count alert" }, "读取失败")
              : (item.conflict || c.conflicted) ? h("span", { className: "lg-repo-count alert" }, `冲突 ${c.conflicted || 0}`)
              : changes ? h("span", { className: "lg-repo-count" }, String(c.total || 0)) : null
          );
        });
        const toolbar = h("div", { key: "toolbar", className: "lg-toolbar" },
          h("div", { className: "lg-repos", role: "group", "aria-label": "本地仓库" },
            !reposLoaded && loadingRepos ? h("span", { className: "lg-meta" }, "正在识别仓库…") : null,
            ...repoButtons
          ),
          h(RButton, {
            key: "refresh", text: loadingRepos ? "读取中…" : "刷新", cls: "dps-btn-sm", icon: "refresh",
            disabled: loadingRepos || Boolean(busy), title: "重新识别仓库并刷新当前仓库状态",
            onClick: refreshPage
          })
        );

        const content = [];
        if (listError) {
          content.push(h("div", { key: "list-error", className: "lg-callout error" },
            h("strong", null, "读取仓库失败"), h("span", null, listError)));
        }
        if (!reposLoaded && loadingRepos) {
          content.push(h("div", { key: "loading", className: "lg-viewer-empty" }, "正在识别仓库…"));
        }
        if (reposLoaded && !listError && !repos.length) {
          content.push(h("div", { key: "empty", className: "dps-card" },
            h("div", { className: "lg-viewer-empty" }, "未发现 Git 仓库"),
            h("div", { className: "lg-hint", style: { marginTop: "8px" } }, "当前工作区根没有 .git；只识别一级子目录中的仓库（.git 目录或文件均可），最多一层、不递归更深层。")
          ));
        }
        if (repoId && detailError) {
          content.push(h("div", { key: "detail-error", className: "lg-callout error" },
            h("strong", null, "读取仓库状态失败"), h("span", null, detailError)));
        }
        if (repoId && !detail && !detailError) {
          content.push(h("div", { key: "detail-loading", className: "lg-viewer-empty" }, loadingDetail ? "正在读取仓库状态…" : "正在等待仓库状态…"));
        }

        let detailNode = null;
        if (detail) {
          const info = detail.repo || {};
          const counts = detail.counts || {};
          const files = Array.isArray(detail.files) ? detail.files : [];
          const blocked = detail.blockReason || "";
          const remotes = Array.isArray(detail.remotes) ? detail.remotes : [];
          const countSummary = gitRepoCountsText(counts);
          const repoLabel = info.isRoot ? `${info.name}（工作区根）` : (info.name || repoId);
          const selectedSet = new Set(selectedPaths);
          const selectableFiles = files.filter((file) => !file.conflict);
          const selectedCount = selectableFiles.filter((file) => selectedSet.has(file.path)).length;
          const allSelected = selectableFiles.length > 0 && selectedCount === selectableFiles.length;
          const localBranches = branches && Array.isArray(branches.local) ? branches.local : [];
          const remoteBranches = branches && Array.isArray(branches.remote) ? branches.remote : [];
          const mergeCandidates = [
            ...localBranches.filter((branch) => !branch.current),
            ...remoteBranches
          ];
          const branchBlocked = branchOpBlockedMessage();
          const mergeBlocked = branchBlocked || (detail.detached ? "当前处于分离 HEAD 状态，请先切换到本地分支后再合并" : "");
          const branchSelectDisabled = Boolean(busy) || !branches;
          const switchDisabled = Boolean(busy) || Boolean(branchBlocked) || !branches || !switchTarget || switchTarget === detail.branch;
          const mergeDisabled = Boolean(busy) || Boolean(mergeBlocked) || !branches || !mergeTarget || !mergeCandidates.length;
          const switchOptions = localBranches.length
            ? localBranches.map((branch) => h("option", { key: branch.ref, value: branch.name, disabled: branch.current }, branch.current ? `${branch.name}（当前）` : branch.name))
            : h("option", { value: "" }, "暂无本地分支");
          const mergeOptions = [];
          if (localBranches.some((branch) => !branch.current)) {
            mergeOptions.push(h("optgroup", { key: "local", label: "本地分支" },
              localBranches.filter((branch) => !branch.current).map((branch) => h("option", { key: branch.ref, value: branch.ref }, branch.name))));
          }
          if (remoteBranches.length) {
            mergeOptions.push(h("optgroup", { key: "remote", label: "远端分支（已获取）" },
              remoteBranches.map((branch) => h("option", { key: branch.ref, value: branch.ref }, branch.name))));
          }
          const branchBar = h("div", { className: "lg-branch-bar" },
            h("div", { className: "lg-branch-group" },
              h("label", { className: "lg-branch-field" },
                h("span", { className: "lg-hint" }, "切换分支"),
                h("select", {
                  className: "lg-branch-select", "aria-label": "切换本地分支", value: switchTarget,
                  disabled: branchSelectDisabled || !localBranches.length,
                  onChange: (event) => setSwitchTarget(event.target.value)
                }, ...(Array.isArray(switchOptions) ? switchOptions : [switchOptions]))
              ),
              h(RButton, {
                text: busy === "switch" ? "切换中…" : "切换", cls: "dps-btn-sm",
                disabled: switchDisabled,
                title: switchDisabled
                  ? (branchBlocked || (!branches ? (branchError || "分支列表不可用") : (switchTarget === detail.branch ? "当前已在这个分支" : "请选择要切换的本地分支")))
                  : "切换本地分支（要求工作区干净）",
                onClick: doSwitchBranch
              })
            ),
            h("div", { className: "lg-branch-group" },
              h("label", { className: "lg-branch-field" },
                h("span", { className: "lg-hint" }, "合并分支"),
                h("select", {
                  className: "lg-branch-select", "aria-label": "选择要合并到当前分支的来源", value: mergeTarget,
                  disabled: branchSelectDisabled || !mergeCandidates.length,
                  onChange: (event) => setMergeTarget(event.target.value)
                }, ...(mergeOptions.length ? mergeOptions : [h("option", { key: "none", value: "" }, "暂无可合并分支")]))
              ),
              h(RButton, {
                text: busy === "merge" ? "合并中…" : "合并到当前", cls: "dps-btn-sm",
                disabled: mergeDisabled,
                title: mergeDisabled
                  ? (mergeBlocked || (!branches ? (branchError || "分支列表不可用") : (!mergeCandidates.length ? "没有可合并的其他分支" : "请选择要合并的分支")))
                  : "合并到当前分支（先预检冲突，有冲突会拒绝）",
                onClick: confirmMerge
              })
            ),
            mergeBlocked && !blocked ? h("div", { className: "lg-branch-warning lg-hint" }, mergeBlocked) : null
          );

          const header = h("div", { key: "detail-head", className: "dps-card" },
            h("div", { className: "lg-head-row" },
              h("div", { className: "lg-head-main" },
                h("span", { className: "lg-head-name" }, repoLabel),
                h("span", { className: "lg-badge" }, detail.detached ? "分离 HEAD" : (detail.branch || "空仓库")),
                detail.hasHead ? h("span", { className: "lg-badge" }, "HEAD " + detail.head) : h("span", { className: "lg-badge" }, "尚无提交"),
                detail.upstream
                  ? h("span", { className: "lg-meta" }, `上游 ${detail.upstream} · 领先 ${detail.ahead || 0} / 落后 ${detail.behind || 0}`)
                  : h("span", { className: "lg-meta" }, "未设置上游分支")
              ),
              h("div", { className: "lg-head-actions" },
                h(RButton, {
                  text: busy === "fetch" ? "获取中…" : "获取远端", cls: "dps-btn-sm", icon: "refresh",
                  disabled: Boolean(busy) || !remotes.length,
                  title: remotes.length ? "fetch：只更新远端跟踪状态，不改动本地工作区" : "仓库未配置远端",
                  onClick: () => runAction("fetch", () => rpc("git.fetch", { projectId, repo: repoIdRef.current }))
                }),
                h(RButton, {
                  text: busy === "push" ? "推送中…" : "推送", cls: "dps-btn-sm", icon: "send",
                  disabled: Boolean(busy) || !detail.canPush,
                  title: blocked || detail.pushUnavailableReason || (!detail.canPush ? "当前状态不能推送" : "推送当前分支（不会强制推送）"),
                  onClick: confirmPush
                })
              )
            ),
            branchBar
          );

          const notes = [];
          if (blocked) {
            notes.push(h("div", { key: "blocked", className: "lg-callout" },
              h("strong", null, "只读提醒"), h("span", null, blocked)));
          }
          if (!blocked && Number(detail.behind) > 0) {
            notes.push(h("div", { key: "behind", className: "lg-callout" },
              h("strong", null, "需要同步"),
              h("span", null, `远端有新提交（落后 ${detail.behind}）。请先在 VSCode 或终端同步后再推送；页面不会自动合并或变基。`)));
          }
          if (actionError) {
            notes.push(h("div", { key: "action-error", className: "lg-callout error" },
              h("strong", null, "操作失败"), h("span", null, actionError)));
          }
          if (branchError) {
            notes.push(h("div", { key: "branch-error", className: "lg-callout error" },
              h("strong", null, "读取分支失败"), h("span", null, branchError)));
          }

          const changesCard = h("div", { key: "changes", className: "dps-card" },
            h("div", { className: "lg-section-head" },
              h("span", { className: "lg-section-title" }, "未提交改动"),
              h("span", { className: "dps-muted" }, `${Number(counts.total) || 0} 个改动`),
              h("span", { className: "lg-hint" }, countSummary.length ? countSummary.join(" · ") : (Number(counts.total) ? "请勾选要提交的文件" : "工作区干净")),
              selectableFiles.length ? h("label", { className: "lg-select-all" },
                h("input", {
                  type: "checkbox", checked: allSelected, disabled: Boolean(busy) || Boolean(blocked),
                  onChange: (event) => toggleAllSelected(event.target.checked)
                }),
                h("span", null, allSelected ? "取消全选" : "全选")
              ) : null
            ),
            h("div", { className: "lg-rule", style: { marginTop: "4px" } }, "点击文件查看差异；勾选要提交的文件，提交只包含选中的改动。"),
            !files.length
              ? h("div", { className: "lg-viewer-empty", style: { marginTop: "8px" } }, "没有未提交的改动")
              : h("div", { className: "lg-files" }, files.map((file) => {
                const active = viewer && viewer.kind === "file" && viewer.path === file.path;
                return h("div", { key: file.path, className: "lg-file" + (active ? " active" : "") },
                  h("input", {
                    type: "checkbox", className: "lg-file-check",
                    "aria-label": `选择提交 ${file.path}`,
                    checked: !file.conflict && selectedSet.has(file.path),
                    disabled: Boolean(busy) || Boolean(blocked) || file.conflict,
                    title: file.conflict ? "冲突文件请到 VSCode 或终端处理" : "勾选后包含在本次提交",
                    onChange: (event) => toggleSelected(file.path, event.target.checked)
                  }),
                  h("button", { type: "button", className: "lg-file-main", title: "查看该文件的差异", "aria-expanded": active ? "true" : "false", onClick: () => toggleFile(file.path) },
                    h("span", { className: "lg-badge" + (file.conflict ? " conflict" : "") }, file.statusLabel),
                    h("span", { className: "lg-file-path" }, file.origPath ? `${file.origPath} → ${file.path}` : file.path),
                    file.untracked ? h("span", { className: "lg-badge" }, "未跟踪") : null,
                    file.conflict ? h("span", { className: "lg-badge conflict" }, "冲突") : null
                  )
                );
              })),
            detail.filesTruncated ? h("div", { className: "lg-hint", style: { marginTop: "4px" } },
              `改动文件较多，只显示前 ${files.length} / ${counts.total} 个；完整列表请到编辑器查看。`) : null,
            h("div", { className: "lg-commit-form" },
              h("label", { className: "lg-hint", htmlFor: "lg-commit-message" },
                selectedCount ? `提交说明（将提交 ${selectedCount} 个选中的文件）` : "提交说明（请先勾选要提交的文件）"),
              h("textarea", {
                id: "lg-commit-message", className: "lg-commit-input", rows: 2, spellCheck: false,
                placeholder: "填写提交说明，例如：修复分类页搜索…",
                value: commitMsg, disabled: Boolean(busy) || Boolean(blocked),
                onChange: (event) => setCommitMsg(event.target.value)
              }),
              h("div", { className: "lg-commit-foot" },
                h(RButton, {
                  text: busy === "commit" ? "提交中…" : `提交${selectedCount ? " " + selectedCount + " 个文件" : ""}`,
                  cls: "primary dps-btn-sm", icon: "check",
                  disabled: Boolean(busy) || Boolean(blocked) || !selectedCount || !commitMsg.trim(),
                  title: blocked || (!selectedCount ? "请先勾选要提交的文件" : (!commitMsg.trim() ? "请填写提交说明" : "提交选中的文件")),
                  onClick: submitCommit
                }),
                h("span", { className: "lg-rule" }, "只提交勾选的文件；未选中的改动保持不动。被 Git 钩子拒绝时会显示提示。")
              )
            )
          );

          const historyCard = h("div", { key: "history", className: "dps-card" },
            h("div", { className: "lg-section-head" },
              h("span", { className: "lg-section-title" }, "提交记录"),
              h("span", { className: "dps-muted" }, commits.length ? `最近 ${commits.length} 条` : "")
            ),
            logNote ? h("div", { className: "lg-callout error" }, h("span", null, logNote)) : null,
            !commits.length
              ? h("div", { className: "lg-viewer-empty", style: { marginTop: "8px" } }, logNote ? "提交记录不可用" : "还没有提交记录")
              : h("div", { className: "lg-commits" }, commits.map((commit) => {
                const active = viewer && viewer.kind === "commit" && viewer.hash === commit.hash;
                const meta = [commit.author, (commit.date || "").replace("T", " ").slice(0, 16)].filter(Boolean).join(" · ");
                return h("button", {
                  key: commit.hash, type: "button", className: "lg-commit" + (active ? " active" : ""),
                  "aria-pressed": active ? "true" : "false",
                  title: "查看该提交的内容", onClick: () => toggleCommit(commit)
                },
                  h("span", { className: "lg-commit-hash" }, commit.shortHash || String(commit.hash || "").slice(0, 7)),
                  h("span", { className: "lg-commit-main" },
                    h("span", { className: "lg-commit-subject" }, commit.subject || "（无提交说明）"),
                    meta ? h("span", { className: "lg-commit-meta" }, meta) : null
                  )
                );
              })),
            commits.length >= LG_COMMIT_LIMIT ? h("div", { className: "lg-hint", style: { marginTop: "6px" } },
              `仅显示最近 ${LG_COMMIT_LIMIT} 条提交，更早记录请到终端或编辑器查看。`) : null,
            h("div", { className: "lg-hint", style: { marginTop: "6px" } }, "查看历史不会改动本地文件。")
          );

          let viewerBody;
          let viewerLabel = "差异对比";
          if (!viewer) {
            viewerBody = h("div", { className: "lg-viewer-empty" }, "点击左侧文件或提交，在这里查看差异");
          } else {
            const isCommitList = viewer.kind === "commit";
            viewerLabel = viewer.kind === "file" || viewer.kind === "commitFile"
              ? viewer.path
              : `提交 ${String(viewer.hash || "").slice(0, 8)}`;
            if (viewer.loading) viewerBody = h("div", { className: "lg-viewer-empty" }, isCommitList ? "正在读取提交内容…" : "正在读取差异…");
            else if (viewer.error) viewerBody = h("div", { className: "lg-callout error" }, h("span", null, viewer.error));
            else {
              const data = viewer.data || {};
              const parts = [];
              if (isCommitList) {
                const meta = [data.author, (data.date || "").replace("T", " ").slice(0, 16)].filter(Boolean).join(" · ");
                parts.push(h("div", { key: "commit-meta", className: "lg-commit-detail-head" },
                  h("div", { className: "lg-commit-detail-subject" }, data.subject || "（无提交说明）"),
                  meta ? h("div", { className: "lg-hint" }, meta) : null,
                  Array.isArray(data.parents) && data.parents.length > 1
                    ? h("div", { className: "lg-hint" }, "合并提交 · 按第一父提交展示改动")
                    : null
                ));
                const commitFiles = Array.isArray(data.files) ? data.files : [];
                if (commitFiles.length) {
                  parts.push(h("div", { key: "commit-files", className: "lg-commit-files" }, commitFiles.map((file) => h("button", {
                    key: file.path, type: "button", className: "lg-commit-file",
                    title: "查看该文件在本次提交中的差异",
                    onClick: () => openCommitFile(viewer.hash, file.path)
                  },
                    h("span", { className: "lg-badge" + (file.status === "D" ? " conflict" : (file.status === "A" ? " stage" : "")) }, file.statusLabel || file.status || "M"),
                    h("span", { className: "lg-file-path" }, file.origPath ? `${file.origPath} → ${file.path}` : file.path),
                    h("span", { className: "lg-hint" }, "查看 diff")
                  ))));
                  if (data.filesTruncated) {
                    parts.push(h("div", { key: "commit-files-truncated", className: "lg-hint" }, `改动文件较多，只显示前 ${commitFiles.length} 个。`));
                  }
                } else {
                  parts.push(h("div", { key: "commit-empty", className: "lg-viewer-empty" }, "该提交没有文件改动"));
                }
              } else {
                if (viewer.kind === "commitFile") {
                  parts.push(h("div", { key: "commit-file-head", className: "lg-commit-file-head" },
                    h("button", { type: "button", className: "dps-btn dps-btn-sm", onClick: backToCommit }, "← 返回提交文件列表"),
                    h("span", { className: "lg-badge" }, data.statusLabel || "M")
                  ));
                }
                if (data.notice) parts.push(h("div", { key: "notice", className: "lg-callout info" }, h("span", null, data.notice)));
                let hasDiff = false;
                if (data.binary) {
                  parts.push(h("div", { key: "binary", className: "lg-callout info" }, h("span", null, "二进制文件，无法在页面预览差异")));
                  hasDiff = true;
                } else if (data.text) {
                  parts.push(h("div", { key: "diff", className: "lg-diff", role: "region", "aria-label": "差异内容" }, h(GitDiffLines, { text: data.text })));
                  hasDiff = true;
                }
                if (!hasDiff && !data.notice) {
                  parts.push(h("div", { key: "none", className: "lg-viewer-empty" }, "没有可显示的差异"));
                }
              }
              viewerBody = h(React.Fragment, null, parts);
            }
          }
          const viewerCard = h("div", { key: "viewer", className: "dps-card lg-viewer" },
            h("div", { className: "lg-viewer-head" },
              h("span", { className: "lg-viewer-path" }, viewerLabel),
              viewer && !viewer.loading
                ? h("span", { className: "lg-badge" }, viewer.kind === "file" ? "未提交差异" : (viewer.kind === "commitFile" ? "提交内文件" : "提交文件列表"))
                : null,
              viewer && viewer.data && viewer.data.truncated ? h("span", { className: "lg-badge warn" }, "已截断") : null
            ),
            viewerBody
          );

          detailNode = h(React.Fragment, null,
            header,
            ...notes,
            h("div", { key: "cols", className: "lg-cols" },
              h("div", { className: "lg-col" }, changesCard, historyCard),
              viewerCard
            )
          );
        }

        return h(React.Fragment, null, toolbar, ...content, detailNode);
      }
      function renderLocalRepos(container, headSlot) {
        mountPageReact(headSlot, h(PageHead, {
          title: "本地仓库",
          desc: "工作区根有 .git 时只看根仓库；否则只看一级子目录里的仓库（最多一层、不递归）。勾选文件后提交，不展示暂存流程；可切换本地分支、合并本地或已获取的远端分支，有冲突会直接拒绝，不提供冲突解决。"
        }));
        mountPageReact(container, h(LocalReposPage, { projectId: B().project.id }));
      }

      // ---- Tab：审核（先落库 → agent 分析 → 自动联动；验收 / 打回 / 忽略意见由人裁决） ----
      function ReviewsPage({ reviews }) {
        if (!reviews.length) {
          return h("div", { className: "dps-empty" },
            h("strong", null, "还没有审核记录"),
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
                rv.stale ? "已过期" : (L.review[rv.status] || rv.status))),
            h("div", { className: "dps-rv-title" }, rv.taskCode ? `${rv.taskCode} ${rv.taskTitle || ""}` : "当前工作区未提交代码（不关联任务）"),
            h("div", { className: "dps-rv-meta" }, `${L.reviewType[rv.type] || rv.type} · ${fmtTime(rv.finishedAt || rv.startedAt)}`)
          ))),
          h(ReviewDetailCard, { key: selected.id, rv: selected, reviews })
        );
      }
      function renderReviews(container, headSlot) {
        mountPageReact(headSlot, h(PageHead, {
          title: "审核",
          actions: [h(SplitButton, {
            text: "直接审核改动", cls: "primary", icon: "review",
            onClick: () => confirmWorkspaceReview("auto"),
            altLabel: "先输入补充要求再审核", altOnClick: () => confirmWorkspaceReview("wait")
          })]
        }));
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
                  h("span", { className: "dps-badge " + (rv.stale ? "stale" : rv.status) }, rv.stale ? "已过期" : (L.review[rv.status] || rv.status)),
                  h("span", null, `${L.reviewType[rv.type] || rv.type} · ${fmtTime(rv.finishedAt || rv.startedAt)}`)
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
          h("span", null, "记录"),
          h("span", { className: "dps-doc-count" }, String(reviews.length)),
          iconElement("chevron", "dps-rv-chev")
        );
      }
      function FindingRow({ rv, finding: f }) {
        const stateLabel = ({ open: "待处理", fixed: "已修复", ignored: "已忽略", applied: "已沉淀" })[f.state || "open"] || f.state;
        return h("div", { className: "dps-handoff" },
          h("div", { className: "dps-handoff-head" },
            h("span", { className: "dps-badge sev-" + (f.severity || "minor") }, L.sev[f.severity] || f.severity),
            h("span", { className: "dps-badge" }, L.cat[f.category] || f.category),
            f.file ? h("span", { className: "dps-code" }, f.file + (f.line ? ":" + f.line : "")) : null,
            h("span", null, stateLabel),
            h("span", { className: "dps-spacer" }),
            (!f.state || f.state === "open") ? h(RButton, {
              text: "忽略", cls: "dps-btn-sm",
              onClick: () => decide(rv, "ignore", { findingId: f.id })
            }) : null
          ),
          h("div", null,
            h("div", { className: "dps-f-title" }, f.title),
            f.detail ? h("div", { className: "dps-f-detail" }, f.detail) : null,
            f.suggestion ? h("div", { className: "dps-f-sug" }, "建议：" + f.suggestion) : null
          )
        );
      }
      function ReviewDetailCard({ rv, reviews }) {
        const task = B().tasks.find((t) => t.id === rv.taskId);
        const cs = rv.changeSet || {};
        const findings = rv.findings || [];
        const isManual = rv.type === "manual";
        const [manualBusy, setManualBusy] = React.useState(false);
        const copyCmd = () => {
          const text = `/pm review ${rv.code}`;
          if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast("已复制：" + text)).catch(() => toast(text));
          else toast(text);
        };
        const desc = `对象 ${rv.taskCode ? `${rv.taskCode}「${rv.taskTitle || ""}」` : "当前工作区未提交代码（不关联任务）"} · 发起 ${fmtTime(rv.startedAt)}${rv.finishedAt ? " · 完成 " + fmtTime(rv.finishedAt) : ""} · 发起方 ${rv.createdBy === "agent" ? "agent" : "人"}`;
        const out = [];
        out.push(h("div", { key: "head", className: "dps-card-head" },
          h("h3", null, `${rv.code} · ${L.reviewType[rv.type] || rv.type}`),
          h("small", null, desc),
          h("div", { className: "dps-actions-cell" }, h(ReviewPickerButton, { current: rv, reviews }))
        ));
        const meta = [];
        meta.push(h("span", { key: "status", className: "dps-badge " + (rv.stale ? "stale" : rv.status) },
          rv.stale ? "已过期" : (L.review[rv.status] || rv.status)));
        if (rv.conformance) {
          meta.push(h("span", { key: "conformance-label" }, "符合度"));
          meta.push(h("span", {
            key: "conformance",
            className: "dps-badge " + (rv.conformance === "yes" ? "st-done" : rv.conformance === "no" ? "rejected" : "draft")
          }, L.conformance[rv.conformance] || rv.conformance));
        }
        if (["requested", "running"].includes(rv.status) && !rv.stale) {
          meta.push(h("span", { key: "waiting", className: "dps-muted" }, isManual ? "等待人工审核" : "等待 agent 分析"));
        }
        out.push(h("div", { key: "meta", className: "dps-meta-line" }, meta));
        if (isManual) {
          // 人工审核：没有代码变更集，直接展示被审核任务的结果（交接 / 结果卡原文），由人判定
          if (task) {
            const latest = taskLatestHandoff(task);
            out.push(h("div", { key: "manual-target", className: "dps-box" },
              h("div", { className: "dps-handoff-head" },
                h("b", null, "任务结果"),
                h("span", { className: "dps-code" }, task.code),
                h("span", null, task.title),
                h("span", { className: "dps-spacer" }),
                h(RButton, {
                  text: "打开任务", cls: "dps-btn-sm", icon: "tasks",
                  onClick: () => { goTab("tasks"); setTimeout(() => openTaskDrawerV5(task.id), 0); }
                })
              ),
              h(TaskDescBody, { text: latest ? latest.content : (task.detail || "任务暂无交接结果") })
            ));
          } else {
            out.push(h("div", { key: "manual-target", className: "dps-box" }, h("div", { className: "dps-muted" }, "关联任务已不存在")));
          }
        } else {
          const csHead = [h("b", { key: "label" }, "变更集快照")];
          if (cs.available) {
            csHead.push(h("span", { key: "head-hash", className: "dps-code" }, "HEAD " + cs.head));
            csHead.push(h("span", { key: "diff-hash", className: "dps-code" }, "diff " + cs.diffHash));
            csHead.push(h("span", { key: "stat" }, cs.stat || ""));
          } else {
            csHead.push(h("span", { key: "unavailable", className: "dps-muted" }, cs.error || "不可用"));
          }
          const csChildren = [h("div", { key: "head", className: "dps-handoff-head" }, csHead)];
          if (cs.available && (cs.files || []).length) {
            csChildren.push(h("div", { key: "files", className: "dps-files" }, cs.files.map((f, i) => h("span", {
              key: i, className: "dps-file"
            }, `${f.status} ${f.path} `, h("b", null, "+" + f.add), h("i", null, " −" + f.del)))));
          }
          out.push(h("div", { key: "changeset", className: "dps-box" }, csChildren));
        }
        if (["requested", "running"].includes(rv.status) && !rv.stale) {
          if (isManual) {
            const submitManual = (verdict) => {
              if (manualBusy) return;
              setManualBusy(true);
              rpc("review.manualReport", { id: rv.id, verdict })
                .then((res) => {
                  (res.hints || []).forEach((x) => toast(x));
                  state.selectedReviewId = rv.id;
                  return reloadBundle().then(renderAll).then(() => afterTaskMutation(res));
                })
                .catch((e) => { setManualBusy(false); toast(e.message, true); });
            };
            const moreActions = [{ label: "关闭审核记录", icon: "check", onClick: () => decide(rv, "close") }];
            out.push(h("div", { key: "manual-form", className: "dps-box", style: { marginTop: "10px" } },
              h("div", { className: "dps-sub", style: { marginTop: 0 } }, "人工审核结论"),
              h("div", { className: "dps-dialog-actions", style: { justifyContent: "flex-start", marginTop: "10px" } },
                h(RButton, { text: "通过", cls: "accept", icon: "check", disabled: manualBusy, onClick: () => submitManual("pass") }),
                h(RButton, { text: "不通过", cls: "danger", disabled: manualBusy, onClick: () => submitManual("fail") }),
                h("button", {
                  type: "button", className: "dps-icon-btn dps-row-more", title: "更多操作", "aria-label": "更多操作",
                  onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, moreActions); }
                }, iconElement("more"))
              )
            ));
            return h("div", { className: "dps-card" }, out);
          }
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
            const startReviewRecord = (mode) => startSession({
              kind: rv.type === "sessions" ? "review-sessions" : "review", reviewCode: rv.code,
              taskCode: rv.taskCode || "", sessionIds: rv.sessionIds || [], startMode: mode,
              toast: `正在新建审核会话（${rv.code}）…`
            });
            acts.push(h(SplitButton, {
              key: "start", text: "直接审核", cls: "ai", icon: "sparkles",
              onClick: () => startReviewRecord("auto"),
              altLabel: "先输入补充要求再审核", altOnClick: () => startReviewRecord("wait")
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
            h("b", null, rv.status === "passed" ? "审核通过" : "审核不通过"),
            h("div", null, rv.summary)
          ));
        }
        if (!isManual) {
          out.push(h("div", { key: "dims-title", className: "dps-sub" }, "五维审核结果"));
          DIMS.forEach(([dim, label], dimIndex) => {
            const fs = findings.filter((f) => dimOf(f.category) === dim);
            const bodyChildren = [h("div", { key: "title", className: "dps-f-title" }, label)];
            fs.forEach((f, index) => bodyChildren.push(h(FindingRow, { key: index, rv, finding: f })));
            if (!fs.length) bodyChildren.push(h("div", { key: "none", className: "dps-f-detail" }, "未发现问题"));
            out.push(h("div", { key: "dim-" + dimIndex, className: "dps-finding" + (fs.length ? " has" : "") },
              h("span", { className: "dps-finding-count" }, fs.length ? String(fs.length) : "✓"),
              h("div", null, bodyChildren)
            ));
          });
          if ((rv.expectations || []).length) {
            out.push(h("div", { key: "exp-title", className: "dps-sub" }, "会话要求逐条核对"));
            out.push(h("div", { key: "exp-table", className: "dps-table-wrap" },
              h("table", { className: "dps-table dps-table-static" },
                h("thead", null, h("tr", null,
                  h("th", null, "要求"), h("th", null, "来源"),
                  h("th", null, "状态"), h("th", null, "证据 / 说明"))),
                h("tbody", null, rv.expectations.map((e, i) => {
                  const src = e.source || {};
                  const s = B().sessions.find((x) => x.sessionId === src.sessionId);
                  return h("tr", { key: i },
                    h("td", null, e.text),
                    h("td", null, s ? `${s.title} · ${src.role === "assistant" ? "助手" : "用户"}` : (src.sessionId || "-")),
                    h("td", null, h("span", {
                      className: "dps-badge " + (e.status === "met" ? "st-done" : e.status === "unmet" ? "rejected" : "draft")
                    }, L.exp[e.status] || e.status)),
                    h("td", null, e.evidence || "-")
                  );
                }))
              )
            ));
          }
          if ((rv.specSuggestions || []).length) {
            out.push(h("div", { key: "spec-title", className: "dps-sub" }, "规范建议"));
            rv.specSuggestions.forEach((sg, i) => {
              out.push(h("div", { key: "sg-" + i, className: "dps-box" },
                h("div", { className: "dps-handoff-head" },
                  h("b", null, sg.title),
                  h("span", { className: "dps-badge" }, L.specCat[sg.category] || sg.category),
                  h("span", { className: "dps-spacer" }),
                  sg.applied
                    ? h("span", { className: "dps-badge st-done" }, "已采纳")
                    : h(RButton, { text: "采纳", cls: "dps-btn-sm accept", icon: "check", onClick: () => decide(rv, "apply_spec", { suggestionIndex: i }) })
                ),
                h("div", { className: "dps-handoff-body" }, sg.content)
              ));
            });
          }
        }
        if ((rv.decisions || []).length) {
          out.push(h("div", { key: "dec-title", className: "dps-sub" }, "裁决记录"));
          rv.decisions.forEach((x, i) => out.push(h("div", { key: "dec-" + i, className: "dps-handoff-head" },
            h("b", null, x.by),
            h("span", null, fmtTime(x.at)),
            h("span", null, ({ accept: "验收通过", reject: "打回", ignore: "忽略意见", apply_spec: "采纳规范建议", close: "关闭" }[x.action] || x.action) + (x.note ? "：" + x.note : ""))
          )));
        }
        const actionChildren = [];
        if (!task && ["passed", "failed", "changes_requested"].includes(rv.status)) {
          actionChildren.push(h(SplitButton, {
            key: "rereview", text: "直接重审", cls: "primary", icon: "review",
            onClick: () => confirmWorkspaceReview("auto"),
            altLabel: "先输入补充要求再重审", altOnClick: () => confirmWorkspaceReview("wait")
          }));
        }
        if (rv.status === "passed" && task && task.status === "review") {
          actionChildren.push(h(RButton, { key: "accept", text: "验收通过", cls: "accept", icon: "check", onClick: () => decide(rv, "accept") }));
        }
        if (rv.status === "passed" && task && !isManual) {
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
        const more = [];
        if (!isManual) more.push({ label: "复制指令", icon: "copy", onClick: copyCmd });
        if (rv.status !== "closed") more.push({ label: "关闭", icon: "check", onClick: () => decide(rv, "close") });
        if (more.length) {
          actionChildren.push(h("button", {
            key: "more", type: "button", className: "dps-icon-btn dps-row-more", title: "更多操作", "aria-label": "更多操作",
            onClick: (event) => { event.stopPropagation(); openPopMenu(event.currentTarget, more); }
          }, iconElement("more")));
        }
        if (actionChildren.length) {
          out.push(h("div", { key: "actions", className: "dps-dialog-actions", style: { marginTop: "14px" } }, actionChildren));
        }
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
        const newSession = (mode) => startSession({ kind: "custom", startMode: mode || "wait", toast: "正在新建会话…" });
        if (!sessions.length) {
          return h("div", { className: "dps-empty" },
            h("strong", null, "还没有会话记录"),
            h("div", null, ""),
            h("div", { className: "dps-empty-cta" },
              h(SplitButton, {
                text: "新建会话", cls: "ai", icon: "sparkles", onClick: () => newSession("wait"),
                altLabel: "直接开始", altOnClick: () => newSession("auto")
              })));
        }
        const n = selected.length;
        const reviewSelected = (mode) => {
          if (!state.selectedSessions.length) return;
          pickTaskForReview(`选择要审核的任务（对照所选 ${state.selectedSessions.length} 个会话）`, (t) => startReview(t, "sessions", state.selectedSessions.slice(), mode || "auto"));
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
            h("span", null, "全选")
          ),
          h("span", { className: "dps-muted" }, n ? `已选 ${n} / ${sessions.length}` : `共 ${sessions.length} 条`),
          h("span", { className: "dps-spacer" }),
          n ? h("div", { className: "dps-actions-cell" },
            h(SplitButton, {
              text: `直接审核 (${n})`, cls: "dps-btn-sm", icon: "review",
              onClick: () => reviewSelected("auto"),
              altLabel: "先输入补充要求再审核", altOnClick: () => reviewSelected("wait")
            }),
            h("button", { type: "button", className: "dps-btn dps-btn-sm danger", onClick: deleteSelected },
              iconElement("trash"), h("span", null, "删除")),
            h("button", { type: "button", className: "dps-btn dps-btn-sm", onClick: () => applySelected([]) },
              h("span", null, "取消选择"))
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
            h("button", { type: "button", className: "dps-sess-title", title: "打开会话", onClick: () => openSession(s) },
              h("span", null, s.title), iconElement("external")),
            h("span", { className: "dps-muted" }, fmtTime(s.linkedAt)),
            s.deviceName ? h("span", { className: "dps-muted" }, "设备 " + s.deviceName) : null,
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
            const detailChildren = [h("summary", { key: "summary-label" }, "关键决策与产出")];
            if (s.decisions) {
              detailChildren.push(h("div", { key: "decisions-label", className: "dps-sub" }, "关键决策"));
              detailChildren.push(h("div", { key: "decisions", className: "dps-doc-view", dangerouslySetInnerHTML: { __html: mdToHtml(s.decisions) } }));
            }
            if (s.outputs) {
              detailChildren.push(h("div", { key: "outputs-label", className: "dps-sub" }, "产出 / 下一步"));
              detailChildren.push(h("div", { key: "outputs", className: "dps-doc-view", dangerouslySetInnerHTML: { __html: mdToHtml(s.outputs) } }));
            }
            cardChildren.push(h("details", { key: "details", className: "dps-details" }, detailChildren));
          }
          if (Array.isArray(s.expectations) && s.expectations.length) {
            cardChildren.push(h("div", { key: "expectations", className: "dps-meta-line", style: { marginTop: "8px" } },
              h("span", null, "要求清单"),
              s.expectations.map((x, index) => h("span", { key: index, className: "dps-tag" }, x))));
          }
          if (Array.isArray(s.reviewRefs) && s.reviewRefs.length) {
            cardChildren.push(h("div", { key: "reviewRefs", className: "dps-meta-line" },
              h("span", null, "关联审核"),
              s.reviewRefs.map((code, index) => h("span", {
                key: index, className: "dps-badge confirmed", style: { cursor: "pointer" },
                onClick: () => openReviewByCode(code)
              }, code))));
          }
          if (Array.isArray(s.refs) && s.refs.length) {
            cardChildren.push(h("div", { key: "refs", className: "dps-meta-line" },
              h("span", null, "引用"),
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
        const newSession = (mode) => startSession({ kind: "custom", startMode: mode || "wait", toast: "正在新建会话…" });
        mountPageReact(headSlot, h(PageHead, {
          title: "会话",
          actions: [
            h(SplitButton, {
              text: "新建会话", cls: "ai", icon: "sparkles", onClick: () => newSession("wait"),
              altLabel: "直接开始", altOnClick: () => newSession("auto")
            }),
            sessions.length ? h(RowMenuButton, {
              label: "更多操作",
              items: [{
                label: "清空会话记录", icon: "trash", danger: true, onClick: () => {
                  confirmModal("清空会话记录", `删除本项目全部 ${sessions.length} 条会话纪要？不影响 DSH 会话、任务与审核记录。`, () => {
                    return rpc("session.unlinkMany", { projectId: B().project.id, all: true }).then((res) => {
                      state.selectedSessions = [];
                      closeDrawer();
                      return reloadBundle().then(renderAll).then(() => toast(`已删除 ${res.removed} 条`));
                    });
                  }, true, "删除");
                }
              }]
            }) : null
          ]
        }));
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
        mountPageReact(headSlot, h(PageHead, { title: "动态" }));
        mountPageReact(container, h("div", { className: "dps-card" }, h(ActivityList, { items: B().activity || [] })));
      }

      // ---- 部署中心（Jenkins 多配置：本地 / 远程；本地配置可选一键启停，流水线状态、选分支运行） ----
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
        inFlight: false,
        configId: null         // 当前查看的部署配置；null 表示跟随宿主当前激活配置
      };
      function jdErrMsg(error) { return error instanceof Error ? error.message : String(error); }
      function jdActive() {
        return state.deployView === true && Boolean(root && root.isConnected);
      }
      // 部署中心是项目工作台内的页内视图：入口是品牌行 / 项目列表页头的按钮，不占导航页签，返回后恢复原页签或原模式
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
      function jdResetData() {
        jd.status = null;
        jd.statusError = "";
        jd.actionError = "";
        jd.pipelines = [];
        jd.pipelinesLoaded = false;
        jd.pipelinesError = "";
        jd.fetchedAt = 0;
        jd.query = "";
        jd.filter = "all";
      }
      // 切到另一套部署配置：丢弃旧配置的界面数据并立即重拉；在途旧请求按 seq 作废，不会污染新配置
      function jdSwitchTo(id) {
        jd.configId = id || null;
        jdResetData();
        jdRestart();
        if (jdActive()) renderAll();
      }
      function jdSelectConfig(id) {
        if (!id || id === jd.configId) return;
        jdSwitchTo(id);
        jrpc("config.select", { id }).catch((error) => {
          jd.actionError = jdErrMsg(error);
          jd.configId = null;
          jdResetData();
          jdRestart();
          if (jdActive()) renderAll();
        });
      }
      async function jdLoadPipelines(seq) {
        const configId = jd.configId || "";
        try {
          const data = await jrpc("pipelines", configId ? { configId } : {});
          if (seq !== jd.seq) return;
          jd.pipelines = Array.isArray(data.items) ? data.items : [];
          jd.pipelinesLoaded = true;
          jd.pipelinesError = "";
          jd.fetchedAt = data.fetchedAt || Date.now();
        } catch (error) {
          if (seq !== jd.seq) return;
          jd.pipelinesError = jdErrMsg(error);
        }
      }
      async function jdPull() {
        const seq = jd.seq;
        const configId = jd.configId || "";
        let s;
        try {
          s = await jrpc("status", configId ? { configId } : {});
          if (seq !== jd.seq) return;
          jd.statusError = "";
        } catch (error) {
          if (seq !== jd.seq) return;
          jd.statusError = jdErrMsg(error);
          return;
        }
        if (!jd.configId && s.activeId) jd.configId = s.activeId;
        const prev = jd.status;
        jd.status = s;
        if (s.ready && s.config && s.config.hasToken) {
          // 刚从非就绪变为就绪（或换了配置）时清掉旧列表，避免把上一次运行的状态当成当前
          if (!prev || !prev.ready || !prev.config || prev.config.id !== s.config.id) { jd.pipelines = []; jd.pipelinesLoaded = false; jd.pipelinesError = ""; }
          await jdLoadPipelines(seq);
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
        return { running: "运行中", starting: "启动中…", stopped: "已停止", stopping: "停止中…", unreachable: "无法连接" }[state] || state || "-";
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
        jrpc("open", jd.configId ? { configId: jd.configId } : {}).then((res) => {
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
          return jrpc("close", jd.configId ? { configId: jd.configId } : {}).then((res) => {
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
      function JdTypeTag({ type }) {
        return h("span", { className: "jd-typetag " + (type === "local" ? "local" : "remote") }, type === "local" ? "本地" : "远程");
      }
      function JdConfigForm({ cfg, isNew, defaults, onCancel, onSaved }) {
        const initType = cfg && cfg.type === "local" ? "local" : "remote";
        const defaultsUrl = (defaults && defaults.url) || JD_DEFAULT_URL;
        const defaultService = (defaults && defaults.serviceName) || "";
        const [name, setName] = React.useState(() => (cfg && cfg.name) || "");
        const [type, setType] = React.useState(initType);
        const [url, setUrl] = React.useState(() => (cfg && cfg.url) || (initType === "local" ? defaultsUrl : ""));
        const [username, setUsername] = React.useState(() => (cfg && cfg.username) || "");
        const [serviceName, setServiceName] = React.useState(() => (cfg && cfg.serviceName) || "");
        const [token, setToken] = React.useState("");
        const [busy, setBusy] = React.useState(false);
        const [error, setError] = React.useState("");
        const changeType = (next) => {
          setType(next);
          if (next === "local") {
            if (!url.trim()) setUrl(defaultsUrl);
            if (!serviceName.trim() && defaultService) setServiceName(defaultService);
          }
          if (next === "remote" && url.trim() === defaultsUrl) setUrl("");
        };
        const save = () => {
          if (busy) return;
          setError("");
          const cleanName = name.trim();
          const cleanUrl = url.trim();
          const cleanUser = username.trim();
          if (!cleanName) { setError("请填写配置名称"); return; }
          if (!/^https?:\/\/\S+$/i.test(cleanUrl)) { setError("Jenkins 地址必须以 http:// 或 https:// 开头"); return; }
          if (!cleanUser) { setError("请填写 Jenkins 用户名"); return; }
          if (!token.trim() && !(cfg && cfg.hasToken)) { setError("请填写 Jenkins API Token"); return; }
          const payload = { name: cleanName, type, url: cleanUrl, username: cleanUser };
          if (type === "local") payload.serviceName = serviceName.trim();
          if (token.trim()) payload.apiToken = token.trim();
          setBusy(true);
          const request = isNew ? jrpc("config.create", payload) : jrpc("config.save", Object.assign({ id: cfg.id }, payload));
          request.then((saved) => onSaved(saved)).catch((err) => { setError(jdErrMsg(err)); setBusy(false); });
        };
        return h(React.Fragment, null,
          h("h3", null, isNew ? "新增部署配置" : "编辑部署配置"),
          h("div", { className: "jd-dialog-desc" }, "一套配置对应一个 Jenkins 环境；保存前会先测试连接，凭据只保存在本机且不回显。"),
          h("div", { className: "dps-form" },
            h("div", { className: "dps-field" },
              h("label", null, "配置名称"),
              h("input", { className: "dps-input", type: "text", placeholder: type === "local" ? "例如：本地环境" : "例如：远程预发", autoComplete: "off", value: name, onChange: (e) => setName(e.target.value) })
            ),
            h("div", { className: "dps-field" },
              h("label", null, "环境类型"),
              h("select", { className: "dps-select", value: type, "aria-label": "环境类型", onChange: (e) => changeType(e.target.value) },
                h("option", { value: "local" }, "本地（本机 Jenkins，可选一键启停）"),
                h("option", { value: "remote" }, "远程（远程 Jenkins，不限制系统）")
              )
            ),
            type === "local"
              ? h("div", { className: "jd-callout" }, iconElement("server"), h("span", null, "本地环境可填写启动服务：macOS 下可一键启停本机 Jenkins 与 OrbStack；留空则按本地常开处理，Jenkins 可访问即可使用。"))
              : h("div", { className: "jd-callout" }, iconElement("server"), h("span", null, "远程环境只通过 Jenkins 地址与凭据访问，不依赖本机服务，macOS / Windows / Linux 均可使用。")),
            h("div", { className: "dps-field" },
              h("label", null, "Jenkins 地址"),
              h("input", { className: "dps-input", type: "text", placeholder: type === "local" ? defaultsUrl : "https://jenkins.example.com", autoComplete: "off", value: url, onChange: (e) => setUrl(e.target.value) })
            ),
            h("div", { className: "dps-field" },
              h("label", null, "用户名"),
              h("input", { className: "dps-input", type: "text", placeholder: "Jenkins 用户名", autoComplete: "username", value: username, onChange: (e) => setUsername(e.target.value) })
            ),
            h("div", { className: "dps-field" },
              h("label", null, "API Token"),
              h("input", { className: "dps-input", type: "password", placeholder: (cfg && cfg.hasToken ? "已保存，留空保持不变" : "Jenkins API Token"), autoComplete: "new-password", value: token, onChange: (e) => setToken(e.target.value) })
            ),
            type === "local" ? h(React.Fragment, null,
              h("div", { className: "dps-field" },
                h("label", null, "启动服务（可选）"),
                h("input", { className: "dps-input", type: "text", placeholder: "留空按本地常开处理，不启停服务", autoComplete: "off", value: serviceName, onChange: (e) => setServiceName(e.target.value) })
              ),
              h("div", { className: "jd-field-note" }, "启动服务填写 Homebrew 服务名（如 " + (defaultService || "jenkins-lts17") + "）：留空时按本地常开处理，只要 Jenkins 可访问即可使用，不显示启停按钮。")
            ) : null,
            (cfg && cfg.hasToken) ? h("div", { className: "jd-field-note" }, "API Token 已保存；需要更换时再填写。") : null
          ),
          h("div", { className: "jd-dialog-error" }, error),
          h("div", { className: "dps-dialog-actions dps-dialog-foot" },
            h("button", { type: "button", className: "dps-btn", onClick: onCancel }, h("span", null, "取消")),
            h("button", { type: "button", className: "dps-btn primary" + (busy ? " dps-loading" : ""), disabled: busy, onClick: save },
              iconElement("check"), h("span", null, "测试连接并保存"))
          )
        );
      }
      // 配置管理抽屉：列表（切换 / 编辑 / 删除 / 新增）↔ 表单（新建或编辑一套配置）
      function JdConfigDrawer({ initial }) {
        const snapshot = jd.status;
        const initialConfigs = snapshot && Array.isArray(snapshot.configs) ? snapshot.configs : [];
        const [list, setList] = React.useState(() => ({ configs: initialConfigs, activeId: (snapshot && snapshot.activeId) || null }));
        const [mode, setMode] = React.useState(() => (initial && initial.mode === "create" ? "create" : (initial && initial.mode === "edit" && initial.id ? "edit" : "list")));
        const [editingId, setEditingId] = React.useState(() => (initial && initial.mode === "edit" ? initial.id : null));
        const [confirmId, setConfirmId] = React.useState("");
        const [busyId, setBusyId] = React.useState("");
        const [error, setError] = React.useState("");
        const defaults = (snapshot && snapshot.defaults) || { url: JD_DEFAULT_URL, serviceName: "" };
        const refreshList = () => jrpc("config.list").then((data) => {
          setList({ configs: Array.isArray(data.configs) ? data.configs : [], activeId: data.activeId || null });
        }).catch((err) => setError(jdErrMsg(err)));
        // 打开抽屉时以宿主最新列表为准（首次状态还没返回时打开也不会显示为空）
        React.useEffect(() => { refreshList(); }, []);
        const useConfig = (cfg) => {
          if (busyId || cfg.id === list.activeId) return;
          setError(""); setConfirmId(""); setBusyId(cfg.id);
          jrpc("config.select", { id: cfg.id }).then((res) => {
            setBusyId("");
            const activeId = (res && res.activeId) || cfg.id;
            setList((prev) => ({ configs: prev.configs, activeId }));
            jdSwitchTo(activeId);
            toast("已切换到「" + cfg.name + "」");
          }).catch((err) => { setBusyId(""); setError(jdErrMsg(err)); });
        };
        const removeConfig = (cfg) => {
          if (busyId) return;
          setError(""); setBusyId(cfg.id);
          jrpc("config.delete", { id: cfg.id }).then((res) => {
            setBusyId(""); setConfirmId("");
            setList({ configs: Array.isArray(res.configs) ? res.configs : [], activeId: res.activeId || null });
            toast("已删除部署配置");
            if (!jd.configId || jd.configId === cfg.id) jdSwitchTo(res.activeId || null);
          }).catch((err) => { setBusyId(""); setError(jdErrMsg(err)); });
        };
        const saved = (entry) => {
          setError(""); setConfirmId(""); setEditingId(null); setMode("list");
          refreshList();
          jdSwitchTo(entry.id);
          toast("已保存并连接成功");
        };
        const editingCfg = mode === "edit" ? (list.configs.find((c) => c.id === editingId) || null) : null;
        if (mode === "create" || editingCfg) {
          return h(JdConfigForm, {
            key: mode === "create" ? "new" : "edit-" + editingCfg.id,
            cfg: mode === "create" ? null : editingCfg,
            isNew: mode === "create",
            defaults,
            onCancel: () => { setError(""); setEditingId(null); setMode("list"); },
            onSaved: saved
          });
        }
        return h(React.Fragment, null,
          h("h3", null, "部署配置"),
          h("div", { className: "jd-dialog-desc" }, "可保存多套 Jenkins 环境：本地环境可选填写启动服务，macOS 下一键启停本机 Jenkins 与 OrbStack；留空则按本地常开使用。远程环境只通过地址与凭据访问，不限制操作系统。"),
          error ? h("div", { className: "jd-dialog-error" }, iconElement("circleAlert"), h("span", null, error)) : null,
          list.configs.length
            ? h("div", { className: "jd-cfg-list" },
                list.configs.map((c) => {
                  const isActive = c.id === list.activeId;
                  const confirming = confirmId === c.id;
                  const busy = busyId === c.id;
                  return h("div", { key: c.id, className: "jd-cfg-item" + (isActive ? " active" : "") },
                    h("div", { className: "jd-cfg-main" },
                      h("div", { className: "jd-cfg-title" },
                        h("span", { className: "jd-cfg-name" }, c.name),
                        h(JdTypeTag, { type: c.type }),
                        isActive ? h("span", { className: "jd-cfg-current" }, "当前") : null
                      ),
                      h("div", { className: "jd-cfg-meta jd-mono", title: c.url }, c.url),
                      h("div", { className: "jd-cfg-meta" },
                        c.username ? "用户 " + c.username : "尚未填写用户名",
                        c.hasToken ? "" : " · 未保存 API Token"),
                      c.type === "local"
                        ? h("div", { className: "jd-cfg-meta" }, c.serviceName ? "启动服务：" + c.serviceName : "本地常开（不启停服务）")
                        : null
                    ),
                    confirming
                      ? h("div", { className: "jd-cfg-confirm" },
                          h("span", null, "确定删除「" + c.name + "」？" + (isActive ? "删除后自动切换到其他配置。" : "")),
                          h("button", { type: "button", className: "dps-btn dps-btn-sm", disabled: busy, onClick: () => setConfirmId("") }, h("span", null, "取消")),
                          h("button", { type: "button", className: "dps-btn danger-solid dps-btn-sm" + (busy ? " dps-loading" : ""), disabled: busy, onClick: () => removeConfig(c) }, h("span", null, "确认删除"))
                        )
                      : h("div", { className: "jd-cfg-actions" },
                          isActive ? null : h("button", { type: "button", className: "dps-btn dps-btn-sm", disabled: Boolean(busyId), onClick: () => useConfig(c) }, h("span", null, busy ? "切换中…" : "设为当前")),
                          h("button", { type: "button", className: "dps-btn dps-btn-sm", disabled: Boolean(busyId), onClick: () => { setError(""); setConfirmId(""); setEditingId(c.id); setMode("edit"); } }, iconElement("edit"), h("span", null, "编辑")),
                          h("button", {
                            type: "button", className: "dps-btn dps-btn-sm", disabled: Boolean(busyId) || list.configs.length <= 1,
                            title: list.configs.length <= 1 ? "至少保留一套部署配置，可先新增再删除" : "删除配置",
                            onClick: () => { setError(""); setConfirmId(c.id); }
                          }, iconElement("trash"), h("span", null, "删除"))
                        )
                  );
                })
              )
            : h(DeployEmptyState, { iconName: "plug", title: "暂无部署配置", text: "新增一套本地或远程 Jenkins 配置后即可查看部署流水线。", actions: [] }),
          h("div", { className: "dps-dialog-actions dps-dialog-foot" },
            h("button", { type: "button", className: "dps-btn", onClick: closeDrawer }, h("span", null, "关闭")),
            h("button", { type: "button", className: "dps-btn primary", disabled: Boolean(busyId), onClick: () => { setError(""); setConfirmId(""); setEditingId(null); setMode("create"); } },
              iconElement("plus"), h("span", null, "新增配置"))
          )
        );
      }
      function openJdSettings(opts) {
        openDrawer((body) => mountDrawerReact(body, h(JdConfigDrawer, { initial: opts || null })));
      }
      function openJdCreate() {
        openJdSettings({ mode: "create" });
      }
      function jdNameChipElement(name, iconName) {
        return h("span", { className: "jd-name-chip" }, iconElement(iconName || "layers"), h("span", null, name));
      }
      function jdStatusBadgeElement(status) {
        const tone = JD_STATUS_TONE[status] || "muted";
        return h("span", { className: "dps-badge jd-run-badge tone-" + tone }, JD_STATUS_LABEL[status] || status || "状态未知");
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
      function JdRunDialogBody({ info, configId }) {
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
          if (configId) payload.configId = configId;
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
        const configId = jd.configId || "";
        openDrawer((body) => mountDrawerReact(body, h(JdRunLoadingBody, { name })));
        jrpc("pipeline", configId ? { name, configId } : { name }).then((info) => {
          if (drawer.classList.contains("dps-hidden")) return;
          renderJdRunDialog(info, configId);
        }).catch((error) => {
          if (drawer.classList.contains("dps-hidden")) return;
          openDrawer((body) => mountDrawerReact(body, h(JdRunErrorBody, { name, error, onRetry: () => openJdRun(name) })));
        });
      }
      function renderJdRunDialog(info, configId) {
        openDrawer((body) => mountDrawerReact(body, h(JdRunDialogBody, { info, configId })));
      }
      // 部署中心页：jd 仍负责轮询/取数（数据在闭包里），React 负责全部渲染；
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
          text ? h("span", null, text) : null
        );
      }
      function DeployEmptyState({ iconName, title, text, actions }) {
        const list = (actions || []).filter(Boolean);
        return h("div", { className: "dps-empty jd-empty-state" },
          h("span", { className: "jd-empty-ico", "aria-hidden": "true" }, iconElement(iconName)),
          h("strong", null, title),
          h("div", null, text),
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
        return h("div", { className: "jd-skeleton", role: "status", "aria-label": "正在读取流水线" }, ...rows);
      }
      function DeploySvcTile({ name, state, sub, iconName, subMono, title, action }) {
        const busy = state === "starting" || state === "stopping";
        const tone = state === "running" ? "on" : busy ? "busy" : state === "unreachable" ? "err" : "";
        return h("div", { className: "jd-svc" },
          h("span", { className: "jd-svc-ico", "aria-hidden": "true" }, iconElement(iconName)),
          h("div", { className: "jd-svc-main" },
            h("div", { className: "jd-svc-title" },
              h("span", { className: "jd-svc-name" }, name),
              h("span", { className: "jd-svc-state " + tone },
                h("span", { className: "jd-dot " + tone, "aria-hidden": "true" }),
                h("span", null, jdSvcLabel(state)))
            ),
            h("div", { className: "jd-svc-sub" + (subMono ? " jd-mono" : ""), title }, sub)
          ),
          action || null
        );
      }
      function DeployConfigBar({ s }) {
        const configs = s && Array.isArray(s.configs) ? s.configs : [];
        const activeId = (s && s.activeId) || "";
        const cfg = s && s.config;
        return h("div", { className: "jd-configbar", role: "group", "aria-label": "部署配置" },
          h("span", { className: "jd-configbar-label" }, "部署配置"),
          configs.length
            ? h("select", {
                className: "dps-select jd-config-select", "aria-label": "切换部署配置", value: activeId,
                onChange: (event) => jdSelectConfig(event.target.value)
              }, configs.map((c) => h("option", { key: c.id, value: c.id }, c.name + "（" + (c.type === "local" ? "本地" : "远程") + "）")))
            : h("span", { className: "jd-hint" }, s ? "暂无配置" : (jd.statusError ? "无法读取配置" : "读取中…")),
          cfg ? h(JdTypeTag, { type: cfg.type }) : null,
          cfg ? h("span", { className: "jd-configbar-url jd-mono", title: cfg.url }, cfg.url) : null,
          h("button", {
            type: "button", className: "dps-btn dps-btn-sm jd-config-add", onClick: openJdCreate,
            title: "新增部署配置", "aria-label": "新增部署配置"
          }, iconElement("plus"), h("span", null, "新增配置"))
        );
      }
      function DeployEnvCard({ s }) {
        const cfg = s && s.config;
        const isLocal = Boolean(cfg && cfg.type === "local");
        // managed = 本地配置且填写了启动服务；未填写（serviceName 为空）即本地常开：不启停、不要求 OrbStack
        const managed = Boolean(isLocal && cfg.serviceName);
        const canControl = Boolean(managed && s && s.supported);
        const hasOrb = Boolean(s && s.orbstack);
        const trans = Boolean(canControl && (s.phase === "opening" || s.phase === "closing"));
        const jState = s && s.jenkins ? s.jenkins.state : "stopped";
        const oState = hasOrb ? s.orbstack.state : "stopped";
        const jUp = jState === "running";
        const oUp = oState === "running";
        let pillTone = "";
        let pillText = "检测中…";
        if (s) {
          if (!cfg) { pillText = "未配置"; }
          else if (!canControl) { pillTone = jUp ? "ok" : "danger"; pillText = jUp ? "在线" : "无法连接"; }
          else if (trans) { pillTone = "warn"; pillText = s.phase === "opening" ? "启动中…" : "停止中…"; }
          else if (hasOrb) {
            if (jUp && oUp) { pillTone = "ok"; pillText = "运行中 · 2/2"; }
            else if (jUp || oUp) { pillTone = "warn"; pillText = "部分运行 · 1/2"; }
            else { pillText = "已停止 · 0/2"; }
          } else {
            pillTone = jUp ? "ok" : "";
            pillText = jUp ? "运行中" : "已停止";
          }
        } else if (jd.statusError) { pillTone = "danger"; pillText = "无法读取状态"; }

        const allUp = jUp && (!hasOrb || oUp);
        const anyUp = jUp || (hasOrb && oUp);
        let actions = null;
        if (canControl) {
          let inner;
          if (trans || jd.busy) {
            const busyText = trans ? (s.phase === "opening" ? "启动中…" : "停止中…") : "处理中…";
            inner = h(JdButton, { text: busyText, cls: "primary jd-inflight", icon: "loader", disabled: true });
          } else if (allUp) {
            inner = h(JdButton, { text: "停止环境", cls: "jd-stop-btn", icon: "power", onClick: jdCloseAll });
          } else {
            inner = h(React.Fragment, null,
              h(JdButton, { text: anyUp ? "启动剩余服务" : "启动环境", cls: "primary", icon: "power", onClick: jdOpenAll }),
              anyUp ? h(JdButton, { text: "全部停止", cls: "jd-stop-btn", icon: "power", onClick: jdCloseAll }) : null
            );
          }
          actions = h("div", { className: "jd-env-actions" }, inner);
        }

        let body;
        if (!s) {
          body = jd.statusError
            ? h("div", { className: "jd-inline-error jd-inline-block" }, jd.statusError)
            : h("div", { className: "jd-hint" }, "正在检测环境状态…");
        } else if (!cfg) {
          body = h("div", { className: "jd-hint" }, "暂无部署配置，请点击上方「新增配置」。");
        } else {
          const parts = [];
          if (trans) {
            parts.push(h("div", {
              key: "progress", className: "jd-progress", role: "progressbar",
              "aria-label": s.phase === "opening" ? "正在启动本机环境" : "正在停止本机环境"
            }));
          }
          const twoTiles = Boolean(canControl && hasOrb);
          parts.push(h("div", { key: "grid", className: "jd-svc-grid" + (twoTiles ? "" : " single") },
            h(DeploySvcTile, {
              name: "Jenkins", state: jState, sub: jdShortUrl(s.jenkins.url || JD_DEFAULT_URL), iconName: "server", subMono: true,
              title: s.jenkins.url || JD_DEFAULT_URL,
              action: jUp ? h(JdButton, {
                text: "打开 Jenkins", icon: "external",
                onClick: () => { try { window.open(s.jenkins.url || JD_DEFAULT_URL, "_blank", "noopener"); } catch { /* 弹窗被拦时忽略 */ } }
              }) : null
            }),
            twoTiles ? h(DeploySvcTile, {
              name: "OrbStack", state: oState, sub: "Docker 容器环境", iconName: "package", subMono: false, title: "Docker 容器环境"
            }) : null
          ));
          const errText = jd.actionError || jd.statusError || (canControl && !trans && s.lastResult && !s.lastResult.ok ? s.lastResult.message : "");
          if (errText) parts.push(h("div", { key: "err", className: "jd-inline-error jd-inline-block" }, errText));
          if (isLocal && !managed) parts.push(h("div", { key: "always-on", className: "jd-hint jd-inline-block" }, "未填写启动服务，按本地常开使用：Jenkins 可访问即可。"));
          if (isLocal && managed && !s.supported) parts.push(h("div", { key: "unsupported", className: "jd-hint jd-inline-block" }, "本机服务启停仅支持 macOS；Jenkins 可达时仍可直接使用。"));
          body = parts;
        }

        const title = !cfg ? "部署环境" : (isLocal ? "本地环境" : "远程环境");
        return h("section", { className: "jd-env-card", "aria-label": title },
          h("div", { className: "jd-env-head" },
            h("div", { className: "jd-env-title" },
              h("h2", { className: "jd-h2" }, title),
              h("span", { className: "jd-pill" + (pillTone ? " " + pillTone : "") },
                h("span", { className: "jd-pill-dot" }), h("span", null, pillText))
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
                h("span", null, f.label),
                h("span", { className: "jd-tab-count" + (count === 0 ? " zero" : "") }, String(count))
              );
            })
          ),
          h("div", { className: "jd-tools" },
            h("div", { className: "jd-search" },
              iconElement("search"),
              h("input", {
                ref: searchRef, type: "text", className: "dps-input jd-search-input", "data-jd-search": "", placeholder: "搜索流水线",
                "aria-label": "搜索流水线", autoComplete: "off", spellCheck: false, value: jd.query,
                onChange: (event) => { jd.query = event.target.value; refresh(); }
              }),
              h("button", {
                type: "button", className: "jd-search-clear" + (jd.query ? "" : " dps-hidden"), title: "清除搜索", "aria-label": "清除搜索",
                onClick: () => { jd.query = ""; refresh(); if (searchRef.current) searchRef.current.focus(); }
              }, iconElement("x"))
            ),
            h("div", { className: "jd-sort-wrap" },
              h("span", { className: "jd-tool-label" }, "排序"),
              h("select", {
                className: "dps-select jd-sort", "aria-label": "流水线排序", value: jd.sort,
                onChange: (event) => { jd.sort = event.target.value; refresh(); }
              }, JD_SORTS.map((o) => h("option", { key: o.value, value: o.value }, o.label)))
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
        if (status === "queued") metaChildren.push(h("span", { key: "note", className: "jd-run-meta-note" }, "等待空闲执行器"));
        else if (status === "never") metaChildren.push(h("span", { key: "note", className: "jd-run-meta-note" }, "尚未运行过"));
        else if (status === "not_built") metaChildren.push(h("span", { key: "note", className: "jd-run-meta-note" }, "最近构建未执行"));
        else {
          if (p.branch) {
            metaChildren.push(h("span", { key: "branch", className: "jd-branch", title: "分支 " + p.branch },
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
            activity = p.timestamp ? "已运行 " + jdDur(Date.now() - p.timestamp) : "正在运行";
            runningActivity = true;
          } else if (p.duration) {
            activity = "耗时 " + jdDur(p.duration);
          }
          if (!metaChildren.length) metaChildren.push(h("span", { key: "note", className: "jd-run-meta-note" }, "暂无构建信息"));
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
          parts.push(h("div", { key: "summary", className: "jd-result-summary" }, "显示 " + list.length + " / " + jd.pipelines.length + " 条流水线"));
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
            actions: [h(JdButton, {
              key: "cfg", text: "配置连接", cls: "primary dps-btn-sm", icon: "plug",
              onClick: () => openJdSettings(cfg && cfg.id ? { mode: "edit", id: cfg.id } : { mode: "create" })
            })]
          });
        } else if (jd.pipelinesError && !jd.pipelines.length) {
          body = h(DeployEmptyState, {
            iconName: "circleAlert", title: "流水线读取失败", text: jd.pipelinesError,
            actions: [
              h(JdButton, { key: "retry", text: "重试", cls: "primary dps-btn-sm", icon: "refresh", onClick: () => jdRestart() }),
              h(JdButton, { key: "cfg", text: "配置管理", cls: "dps-btn-sm", icon: "plug", onClick: () => openJdSettings() })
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
              h("h2", { className: "jd-h2" }, "部署流水线"),
              cfg && cfg.hasToken ? h("span", { className: "jd-count" }, jd.pipelinesLoaded ? String(jd.pipelines.length) : "…") : null),
            jd.pipelinesLoaded && jd.fetchedAt
              ? h("span", { className: "jd-updated", title: "状态更新于 " + jdFullTime(jd.fetchedAt) }, "更新于 " + jdClock(jd.fetchedAt))
              : null
          ),
          body
        );
      }
      function DeployPage() {
        const s = jd.status;
        return h("div", { className: "jd-page" },
          h(DeployConfigBar, { s }),
          h(DeployEnvCard, { s }),
          s && s.ready && s.config ? h(DeployRunsCard, { s }) : null
        );
      }
      function renderDeploy(container, headSlot) {
        const s = jd.status;
        const cfg = s && s.config;
        const localControl = Boolean(cfg && cfg.type === "local" && cfg.serviceName && s && s.supported);
        const desc = !cfg
          ? "管理多套本地与远程 Jenkins 环境"
          : (cfg.type === "local"
            ? (cfg.serviceName ? (localControl ? "本地 Jenkins 环境（可启停服务）" : "本地 Jenkins 环境") : "本地 Jenkins 环境（常开）")
            : "远程 Jenkins 环境");
        mountPageReact(headSlot, h(PageHead, {
          title: "部署中心",
          desc,
          actions: [
            h(RButton, { text: state.bundle ? "返回项目" : "返回项目列表", cls: "dps-btn-sm", onClick: closeDeployView, icon: "back" }),
            h(RButton, {
              text: "刷新", cls: "dps-btn-sm", icon: "refresh",
              title: "重新读取环境与流水线状态", ariaLabel: "刷新部署中心状态",
              onClick: (event) => {
                const b = event.currentTarget;
                b.classList.add("jd-refreshing");
                b.disabled = true;
                jdRestart();
              }
            }),
            h(RButton, { text: "配置管理", cls: "dps-btn-sm", onClick: () => openJdSettings(), icon: "plug", title: "管理多套部署配置", ariaLabel: "部署配置管理" })
          ]
        }));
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
        sideRoot = null;
        // 离开部署中心视图（返回 / 切模式 / 开项目 / 卸载）时停止其轮询；回到本视图时由 renderDeploy 重新调度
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
          // 部署中心页内视图：有项目时沿用原侧栏与布局（不新增页签），无项目时直接铺满内容区
          if (state.bundle) mountSideReact(h(ProjectSide));
          renderDeploy(body, headSlot);
        } else if (yx) {
          // 云效模式：侧栏是云效页签 + 账号 / 项目切换器，内容区由云效工作台绘制
          const workbench = ensureYunxiao();
          mountSideReact(h(YxSide));
          workbench.render(body, headSlot);
        } else if (state.bundle) {
          mountSideReact(h(ProjectSide));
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
      if (text !== undefined && text !== null) element.textContent = String(text);
      return element;
    }
    // yunxiao 的 yxButton(text, variant, handler)：variant 为 "" / "primary" / "danger" / "yx-btn-sm[ primary]"
    // 云效页面的 React 通用件：与 yxNode/yxButton/statTile/empty 输出同构的 className 与文本。
    function YxButton({ text, cls, onClick, disabled, title, ariaLabel }) {
      return h("button", {
        type: "button",
        className: "dps-btn" + (cls ? " " + yxClass(cls) : ""),
        onClick,
        disabled: Boolean(disabled),
        title: title || undefined,
        "aria-label": ariaLabel || undefined
      }, h("span", null, text));
    }
    function YxStatTile({ label, value, hint, tone, active, onClick }) {
      const clickable = typeof onClick === "function";
      const Tag = clickable ? "button" : "div";
      const props = {
        className: "dps-stat" + (tone ? " tone-" + tone : "") + (clickable && active ? " active" : "")
      };
      if (clickable) { props.type = "button"; props.onClick = onClick; }
      return h(Tag, props,
        h("b", { className: "dps-stat-num" }, String(value === undefined || value === null ? 0 : value)),
        h("span", { className: "dps-stat-label" }, label || ""),
        h("span", { className: "dps-stat-sub" }, hint || "")
      );
    }
    function YxEmpty({ title, detail }) {
      return h("div", { className: "dps-empty" },
        h("strong", null, title),
        h("div", null, detail || "")
      );
    }
    // 与 project 工作台 PageHead 输出同构（header.dps-page > .dps-page-copy + .dps-page-actions）；
    // 云效页面自己挂到传入的 headSlot 上（统一用 mountYxReact + YxPageHead），不再从页面 DOM 里抬标题。
    function YxPageHead({ title, desc, actions }) {
      const list = (actions || []).filter(Boolean);
      return h("header", { className: "dps-page" },
        h("div", { className: "dps-page-copy" },
          h("h1", { className: "dps-page-title" }, title),
          desc ? h("p", { className: "dps-page-desc" }, desc) : null
        ),
        list.length ? h("div", { className: "dps-page-actions" }, list) : null
      );
    }
    // 与 pager(pageData, onPage) 输出同构：yx-page → dps-pager。
    function YxPager({ pageData, onPage }) {
      const pages = Math.max(1, Math.ceil((pageData.total || 0) / (pageData.pageSize || YX_PAGE_SIZE)));
      return h("div", { className: "dps-pager" },
        h(YxButton, { text: "上一页", disabled: pageData.page <= 1, onClick: function () { onPage(Math.max(1, pageData.page - 1)); } }),
        h("span", null, "第 " + pageData.page + " / " + pages + " 页 · 共 " + (pageData.total || 0) + " 条"),
        h(YxButton, { text: "下一页", disabled: pageData.page >= pages, onClick: function () { onPage(Math.min(pages, pageData.page + 1)); } })
      );
    }
    // 与 yxField(label, control) / fieldEl 输出同构：div.dps-field > label + children。
    function YxField({ label, children }) {
      return h("div", { className: "dps-field" },
        h("label", null, label),
        children
      );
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

    // 仅“待确认”“再次打开”（含同义命名）的缺陷提供“草稿/处理”两个直达按钮。
    function defectHandleAllowed(statusName) {
      var normalized = String(statusName || "").trim();
      if (["待确认", "未确认"].indexOf(normalized) >= 0) return true;
      return ["再次打开", "重新打开", "REOPEN", "REOPENED"].indexOf(normalized.toUpperCase()) >= 0;
    }

    function statusClass(status) {
      var normalized = String(status || "").toUpperCase();
      if (["SUCCESS", "DONE", "FINISHED", "已完成"].indexOf(normalized) >= 0) return "ok";
      if (["RUNNING", "QUEUED", "WAITING", "处理中"].indexOf(normalized) >= 0) return "run";
      if (["FAIL", "FAILED", "ERROR", "CANCELLED"].indexOf(normalized) >= 0) return "fail";
      return "";
    }


    // 统计卡：项目工作台的 dps-stat 结构（数字 + 标签 + 弱色说明）；带 onClick 时渲染为按钮并作为筛选入口
    function defectChipTone(value) {
      var normalized = String(value || "").trim().toUpperCase();
      if (["P0", "P1", "最高", "严重", "BLOCKER", "CRITICAL", "MAJOR"].indexOf(normalized) >= 0) return "hot";
      if (["P2", "中", "一般", "NORMAL", "MINOR"].indexOf(normalized) >= 0) return "warm";
      return "";
    }

    // 负责人徽章：按姓名哈希取色，同一个人在各处颜色一致；未分配显示灰色占位。
    // React 侧与 defectChip()/personBadge() 同构的输出（缺陷卡片与后续 React 列表复用）。
    function DefectChip({ text, tone }) {
      return h("span", { className: "yx-chip" + (tone ? " " + tone : "") }, text);
    }
    function PersonBadge({ name }) {
      const text = String(name || "").trim();
      let hue = 0;
      for (let index = 0; index < text.length; index += 1) hue = (hue * 31 + text.charCodeAt(index)) % 360;
      return h("span", { className: "yx-person", title: "负责人 " + (text || "未分配") },
        h("span", {
          className: "yx-person-avatar",
          style: { background: text ? "hsl(" + hue + " 52% 50%)" : "#98a4b5" }
        }, text ? text.slice(0, 1) : "无"),
        h("span", { className: "yx-person-name" }, text || "未分配")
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
    // 正文 / 页脚容器是内部 DOM 节点（挂载后放进 React 树里的 display:contents 占位），只供 renderBody / renderFoot 挂 React root。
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
          h("h3", { id: headingId }, String(title == null ? "" : title)),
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
      // 标题与正文分开：body 仅作为 renderBody 的挂载容器，标题不跟着正文重绘（× 按钮靠它的右内边距避让）
      const body = el("div", "yx-dialog-inner");
      // 底部操作栏：foot 仅作为 renderFoot 的挂载容器，先建好但不挂到 body 下
      const foot = el("div", "dps-dialog-actions dps-dialog-foot yx-dialog-foot");
      const headingId = "yx-dialog-title-" + (++yxDialogSeq);
      let boxEl = null;
      let dialogRoot = null;
      let bodyRoot = null;
      let footRoot = null;
      let closed = false;
      const closeDialog = () => {
        if (closed) return;
        closed = true;
        document.removeEventListener("keydown", onKeyDown, true);
        overlay.remove();
        const index = yxHost.stack.indexOf(overlay);
        if (index >= 0) yxHost.stack.splice(index, 1);
        const rootsToUnmount = [bodyRoot, footRoot, dialogRoot].filter(Boolean);
        bodyRoot = null; footRoot = null; dialogRoot = null;
        Promise.resolve().then(() => {
          for (const root of rootsToUnmount) { try { root.unmount(); } catch (error) { /* 已卸载 */ } }
        });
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
        overlay, close: closeDialog,
        // box 是 React 提交后才产生的 .dps-dialog 节点：调用方（如策略保存后的 isConnected 检查）在挂载后读取。
        get box() { return boxEl; },
        // React 正文 / 页脚：在内部 body / foot 节点上各挂一个 root，随弹窗关闭统一卸载（延后一个宏任务，与原 dialogRoot 一致）。
        renderBody(element) {
          if (closed) return;
          if (bodyRoot) { try { bodyRoot.unmount(); } catch (error) { /* 已卸载 */ } }
          bodyRoot = ReactDomClient.createRoot(body);
          bodyRoot.render(element);
        },
        renderFoot(element) {
          if (closed) return;
          if (footRoot) { try { footRoot.unmount(); } catch (error) { /* 已卸载 */ } }
          footRoot = ReactDomClient.createRoot(foot);
          footRoot.render(element);
        }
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
    // 确认弹窗的操作栏（React）：取消在左、主操作在右；onOk 可返回 Promise，失败以 toast 报错，期间确认按钮 disabled。
    function YxConfirmActions({ okLabel, danger, onOk, onCancel }) {
      const [busy, setBusy] = React.useState(false);
      const confirm = () => {
        if (busy) return;
        setBusy(true);
        Promise.resolve().then(onOk)
          .catch(function (error) { yxToast(error instanceof Error ? error.message : String(error), true); })
          .finally(function () { setBusy(false); });
      };
      return h(React.Fragment, null,
        h("button", { type: "button", className: "dps-btn", onClick: onCancel }, h("span", null, "取消")),
        h("button", {
          type: "button", className: "dps-btn " + (danger ? "danger-solid" : "primary"), disabled: busy, onClick: confirm
        }, h("span", null, okLabel || "确认"))
      );
    }
    // 确认弹窗（替代浏览器原生确认框）：正文与操作栏由 React 渲染
    function yxConfirm(message, onOk, opts) {
      opts = opts || {};
      const dialog = yxModal(opts.title || "请确认", false);
      dialog.renderBody(h("p", { className: "yx-confirm-text" }, String(message == null ? "" : message)));
      dialog.renderFoot(h(YxConfirmActions, { okLabel: opts.okLabel || "确认", danger: Boolean(opts.danger), onOk, onCancel: dialog.close }));
      return dialog;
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
        pipelineKeywordDraft: "",
        pipelineGroup: "all",
        pipelineGroups: { items: [], loaded: false, loading: false, error: "", stale: false, cachedAt: "" },
        pipelineGroupsScope: "",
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
      // 流水线分组 / 列表请求序号：快速切换分组或刷新时只接受最后一次请求的结果，避免旧响应覆盖新选择。
      var pipelineGroupLoadRevision = 0;
      var pipelineLoadRevision = 0;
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

      function pipelineScopeKey(account) {
        var current = account || selectedAccount();
        return current ? current.id + ":" + (current.organizationId || "") : "";
      }

      // 切换账号 / 组织时清空流水线页状态，避免把上一个账号的分组、关键词或分页结果带过去。
      function resetPipelineBrowser() {
        var pageSize = state.pipelines && state.pipelines.pageSize || YX_PAGE_SIZE;
        state.pipelines = { items: [], total: 0, page: 1, pageSize: pageSize };
        state.pipelineKeyword = "";
        state.pipelineKeywordDraft = "";
        state.pipelineGroup = "all";
        state.pipelineGroups = { items: [], loaded: false, loading: false, error: "", stale: false, cachedAt: "" };
        state.pipelineGroupsScope = pipelineScopeKey();
        pipelineGroupLoadRevision += 1;
        pipelineLoadRevision += 1;
        if (main) setBusy(main, false);
      }

      function reloadPipelinesIfVisible() {
        if (state.tab !== "pipelines" || !selectedProject()) return;
        loadPipelineGroups();
        loadPipelines();
      }

      function updateSubtitle() {
        var account = selectedAccount();
        var project = selectedProject();
        yxHost.syncSide();
      }

      function loadState() {
        return yxRpc("state.get").then(function (value) {
          var previousAccount = selectedAccount();
          state.server = value;
          var nextAccount = selectedAccount();
          if (!previousAccount || !nextAccount || previousAccount.id !== nextAccount.id
            || previousAccount.organizationId !== nextAccount.organizationId) {
            resetPipelineBrowser();
          }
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
        if (tab === "pipelines" && selectedProject()) {
          loadPipelineGroups();
          loadPipelines();
        }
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
              h("span", { className: "dps-badge " + (account.hasToken ? "ok" : "fail") }, account.hasToken ? "令牌已配置" : "缺少令牌"),
              active ? h("span", { className: "dps-badge" }, "当前账号") : null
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
            }, account.selectedProject ? "项目 " + account.selectedProject.name : "未选择项目"),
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
            h("h3", null, "当前项目"),
            h(YxButton, { text: "从云效刷新", onClick: loadProjects })
          ),
          !account
            ? h(YxEmpty, { title: "请先选择账号", detail: "项目按账号和组织分别读取。" })
            : h(React.Fragment, null,
                h("div", { className: "yx-project-row" },
                  h("select", { className: "dps-select", ref: selectRef, defaultValue: project ? project.id : "" },
                    h("option", { value: "" }, state.projects.length ? "选择一个项目" : "点击右侧按钮读取项目"),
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
                        h("span", null, "当前："),
                        h("strong", null, project.name),
                        h("span", null, "  ·  " + project.id)
                      )
                    : "尚未选择项目。选择后，缺陷与流水线页面会自动使用该项目上下文。"
                )
              )
        );
      }
      function YxWorkspaceBindingCard({ account }) {
        const selectRef = React.useRef(null);
        const project = account && account.selectedProject || null;
        const workspace = account && account.workspace || null;
        const head = h("div", { className: "dps-card-head" },
          h("h3", null, "DSH 工作区绑定"),
          h("span", { className: "dps-badge " + (workspace ? "ok" : "") }, workspace ? "已绑定" : "未绑定")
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
              h("option", { value: "" }, state.workspaces.length ? (workspace ? "重新选择工作区" : "选择要绑定的 DSH 工作区") : "尚未读取工作区列表"),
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
                  h("span", null, "已绑定："),
                  h("strong", null, workspace.title || workspace.id),
                  h("span", null, workspace.path ? "  ·  " + workspace.path : "")
                )
              : state.workspacesError
                ? "工作区列表读取失败：" + state.workspacesError
                : "未绑定。绑定后可在缺陷列表或详情点击“草稿”“处理”，把缺陷转为该工作区新会话的草稿，或直接发送。"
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
              h("h3", null, "云效账号"),
              h("small", null, accounts.length ? accounts.length + " 个 · 点击卡片切换当前账号" : "0 个")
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
            h("h3", null, "缺陷通知"),
            refreshCheck
          ),
          h("span", { className: "dps-badge" + (settings.enabled ? " ok" : "") }, settings.enabled ? "已开启" : "未开启")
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
            h("strong", null, "系统原生通知"),
            h("div", { className: "dps-muted" }, "有新增缺陷时显示系统提醒（Windows Toast / macOS 通知中心）")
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
        const assigneeOptions = [h("option", { key: "", value: "" }, "不选择负责人")]
          .concat(assignees.map(function (item) { return h("option", { key: item.id, value: item.id }, item.name); }));
        const intervalOptions = [1, 5, 10, 15, 30, 60].map(function (minutes) {
          return h("option", { key: String(minutes), value: String(minutes) }, minutes + " 分钟");
        });
        if (![1, 5, 10, 15, 30, 60].some(function (minutes) { return String(minutes) === String(settings.intervalMinutes); })) {
          intervalOptions.push(h("option", { key: "custom", value: String(settings.intervalMinutes) }, settings.intervalMinutes + " 分钟"));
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
          statsText !== null ? h("div", { className: "yx-notify-stats" }, statsText) : null,
          toggleWrap,
          grid
        );
      }

      // 云效账号表单正文（React，受控输入）：值同步写进 model.values，供页脚「保存」读取。
      function YxAccountFormBody({ model, editing }) {
        const [values, setValues] = React.useState(model.values);
        const bind = function (key) {
          return function (event) {
            const value = event.target.value;
            model.values[key] = value;
            setValues(function (prev) { return Object.assign({}, prev, { [key]: value }); });
          };
        };
        return h("div", { className: "dps-form" },
          h(YxField, { label: "账号名称 *" },
            h("input", { className: "dps-input", type: "text", placeholder: "例如：研发账号", value: values.name, onChange: bind("name") })),
          h(YxField, { label: "组织 ID *" },
            h("input", { className: "dps-input", type: "text", placeholder: "云效组织 ID", value: values.organizationId, onChange: bind("organizationId") })),
          h(YxField, { label: editing ? "个人访问令牌（留空不修改）" : "个人访问令牌 *" },
            h("input", { className: "dps-input", type: "password", placeholder: (editing ? "留空表示不修改" : "个人访问令牌"), value: values.token, onChange: bind("token") })),
          h(YxField, { label: "备注" },
            h("textarea", { className: "dps-textarea yx-textarea", placeholder: "用途或备注", value: values.remark, onChange: bind("remark") }))
        );
      }
      // 账号表单页脚（React）：保存期间禁用按钮；失败由调用方回调 reject，此处 toast 并恢复可点。
      function YxAccountFormActions({ onSave, onCancel }) {
        const [busy, setBusy] = React.useState(false);
        const save = function () {
          if (busy) return;
          setBusy(true);
          Promise.resolve().then(onSave)
            .catch(function (error) { yxToast((error && error.message) || String(error), true); })
            .finally(function () { setBusy(false); });
        };
        return h(React.Fragment, null,
          h(YxButton, { text: "取消", onClick: onCancel }),
          h(YxButton, { text: "保存", cls: "primary", disabled: busy, onClick: save })
        );
      }
      function openAccountForm(account) {
        const editing = Boolean(account);
        const dialog = yxModal(account ? "编辑云效账号" : "新增云效账号");
        const model = { values: { name: (account && account.name) || "", organizationId: (account && account.organizationId) || "", token: "", remark: (account && account.remark) || "" } };
        const save = function () {
          return yxRpc("account.save", {
            id: (account && account.id) || "",
            name: model.values.name,
            organizationId: model.values.organizationId,
            token: model.values.token,
            remark: model.values.remark
          }).then(function () {
            dialog.close();
            state.projects = [];
            return loadState();
          }).then(function () { return notifier ? notifier.refresh() : null; })
            .then(function () { notificationAssigneesScope = ""; render(); reloadPipelinesIfVisible(); yxToast("账号已保存"); });
        };
        dialog.renderBody(h(YxAccountFormBody, { model: model, editing: editing }));
        dialog.renderFoot(h(YxAccountFormActions, { onSave: save, onCancel: dialog.close }));
        return dialog;
      }

      function chooseAccount(id) {
        if (id === state.server.selectedAccountId) return;
        yxRpc("account.select", { accountId: id }).then(function () {
          state.projects = [];
          return loadState();
        }).then(function () { return notifier ? notifier.refresh() : null; })
          .then(function () { notificationAssigneesScope = ""; render(); reloadPipelinesIfVisible(); }).catch(function (error) { yxToast(error.message, true); });
      }

      function removeAccount(account) {
        yxConfirm("删除账号“" + account.name + "”及其本地文本缓存？", function () {
          return yxRpc("account.delete", { accountId: account.id }).then(function () {
            state.projects = [];
            return loadState();
          }).then(function () { return notifier ? notifier.refresh() : null; })
            .then(function () { notificationAssigneesScope = ""; render(); reloadPipelinesIfVisible(); yxToast("账号已删除"); });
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
        var statusOptions = [h("option", { key: "", value: "" }, "请选择状态")];
        statusNames.forEach(function (name) { statusOptions.push(h("option", { key: name, value: name }, name)); });
        var assigneeOptions = [h("option", { key: "", value: "" }, "请选择负责人")];
        state.defectAssigneeOptions.forEach(function (item) {
          assigneeOptions.push(h("option", { key: item.id, value: item.id }, item.name));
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
                state.defects.stale ? h("div", { className: "dps-callout warn" }, "云效暂时不可用，当前为 " + formatDate(state.defects.cachedAt) + " 的缓存。") : null,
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
          ? statuses.map(function (status) { return h("option", { key: status.id, value: status.id }, status.name); })
          : [h("option", { key: "current", value: item.statusId || "" }, item.statusName || "未知状态")];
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
            h("span", { className: "yx-defect-row-serial" }, item.serialNumber || "缺陷"),
            h("span", { className: "yx-defect-row-subject" }, item.subject || "未命名缺陷")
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
            }, shortDateTime(item.gmtCreate || item.gmtModified)),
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
        var listWidth = (main && main.clientWidth) || 1200;
        // 流水线页宽容器下有 208px 分组栏 + 14px 间距，卡片列数要按扣除后的宽度估算。
        if (tab === "pipelines" && listWidth >= 920) listWidth -= 222;
        var desired = computeGridPageSize(listWidth, 299, adaptive.rowPitch, adaptive.maxPageSize);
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
        const dialog = yxModal("缺陷详情", false, { side: true });
        dialog.renderFoot(h(YxButton, { text: "关闭", onClick: dialog.close }));
        dialog.renderBody(h(YxEmpty, { title: "正在读取", detail: item.serialNumber || item.id }));
        yxRpc("defect.get", rpcArgs({ defectId: item.id })).then(function (detail) {
          dialog.renderBody(h(YxDefectDetailBody, { detail: detail, dialog: dialog }));
        }).catch(function (error) {
          dialog.renderBody(h(YxEmpty, { title: "读取失败", detail: (error && error.message) || String(error) }));
        });
        return dialog;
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
      // 绑定的工作区 → 新建会话
      function createSession(workspaceId) {
        const sessions = hostService("sessions");
        if (!sessions || typeof sessions.create !== "function") return Promise.reject(new Error("会话服务尚未就绪，请重启页面后重试"));
        return Promise.resolve(sessions.create({ workspaceId: workspaceId }));
      }
      // 新会话刚创建时不在任何界面引用里（未 retain）：此时 sessions.binding / conversation.input.shell 都取不到。
      // 写入草稿或发送前由这里临时 retain；随后 showSessionNow 同步切到主视图接管该会话，再释放临时引用。
      function retainSession(sessionId) {
        const sessions = hostService("sessions");
        if (!sessions || typeof sessions.retain !== "function") throw new Error("会话服务尚未就绪，请重启页面后重试");
        return sessions.retain(sessionId, { source: "dshProjectSync" });
      }
      function releaseSession(reference) {
        try { if (reference && typeof reference.release === "function") reference.release(); } catch (error) { /* 已释放 */ }
      }
      // 同步把主视图切到该会话（主视图会持有自己的引用）；必须在释放临时引用之前调用，否则新会话的输入框会被释放
      function showSessionNow(sessionId) {
        const uiWorkspace = hostService("uiWorkspace");
        if (uiWorkspace && typeof uiWorkspace.openSession === "function") { uiWorkspace.openSession(sessionId); return true; }
        const sessions = hostService("sessions");
        if (sessions && typeof sessions.open === "function") { sessions.open(sessionId); return true; }
        return false;
      }
      // 打开已有会话（运行详情等入口沿用）：沿用 yxHost.openSession（会等会话进入清单再打开），缺省时退回 uiWorkspace / sessions.open
      function openSession(sessionId) {
        if (yxHost.openSession) { yxHost.openSession(sessionId); return; }
        showSessionNow(sessionId);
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

      // 把图片注册为会话草稿附件。当前宿主：conversation.createDrafts(sessionId, files, false) → 输入框 addAttachments(ids)；
      // 兼容旧接口 createDraftImages / addImages。宿主没有草稿附件能力时返回 unsupported，调用方提示「仅带入文字」。
      function createDraftAttachments(conversation, sessionId, payload) {
        if (!payload.images.length) return null;
        const files = payload.images.map(base64ToFile);
        let registered = null;
        try {
          // uploadImages=false：草稿图片不后台上传，发送时随消息以内联图片提交（草稿阶段即可显示预览）
          if (typeof conversation.createDrafts === "function") registered = conversation.createDrafts(sessionId, files, false);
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

      // 草稿：在绑定工作区新建会话，把图片与文本放进输入框，不发送；随后切到该会话。返回是否跳过了图片。
      function sendHandleDraft(workspaceId, payload) {
        const conversation = handleConversation();
        return createSession(workspaceId).then((sessionId) => {
          let reference = null;
          try {
            reference = retainSession(sessionId);
            const shell = sessionInput(conversation, sessionId);
            if (!shell) throw new Error("会话输入框尚未就绪，请重试");
            const draft = createDraftAttachments(conversation, sessionId, payload);
            let attached = true;
            if (draft && draft.ids.length) {
              attached = addDraftImages(shell, draft);
              if (!attached) draft.release();
            }
            shell.setDraft(payload.text);
            if (!showSessionNow(sessionId)) throw new Error("无法打开新建会话，请在左侧工作区列表点击该会话");
            return Boolean(draft && (draft.unsupported || !attached));
          } finally {
            releaseSession(reference);
          }
        });
      }

      // 立即处理：在绑定工作区新建会话并直接发送（文本 + base64 图片），随后切换到该会话。
      function sendHandleImmediate(workspaceId, payload) {
        const sessions = hostService("sessions");
        return createSession(workspaceId).then((sessionId) => {
          let reference = null;
          let released = false;
          const done = () => {
            if (released) return;
            released = true;
            releaseSession(reference);
            reference = null;
          };
          try {
            reference = retainSession(sessionId);
            const binding = sessions && typeof sessions.binding === "function" ? sessions.binding(sessionId) : reference.binding;
            const session = binding && binding.session;
            if (!session || typeof session.prompt !== "function") throw new Error("新会话尚未就绪，请重试");
            const content = payload.images.map((image) => ({ type: "image", mediaType: image.mediaType, data: image.data, name: image.name }));
            content.push({ type: "text", text: payload.text });
            return Promise.resolve(session.prompt(content, "queue")).then((result) => {
              if (!result || result.ok === false) {
                const detail = result && result.error ? result.error.code + ": " + result.error.message : "未知错误";
                throw new Error("发送失败：" + detail);
              }
              if (!showSessionNow(sessionId)) throw new Error("缺陷已发送，但无法打开新会话，请在左侧工作区列表点击该会话");
              return false;
            }).finally(done);
          } catch (error) {
            done();
            return Promise.reject(error);
          }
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

      // 缺陷富文本（React）：沿用既有 renderRich（白名单清洗、图片预览/右键、附件直链刷新）；容器由 React 创建，内容仅由 renderRich 命令式写入。
      function YxRich({ content, format, attachments, defectId }) {
        const ref = React.useRef(null);
        React.useEffect(function () {
          if (!ref.current) return;
          ref.current.textContent = "";
          renderRich(ref.current, content || "", format || "RICHTEXT", attachments || [], defectId, callRpc);
        }, [content, format, attachments, defectId]);
        return h("div", { className: "yx-rich", ref: ref });
      }

      // 缺陷详情正文（React）：标题/状态/负责人/草稿·处理入口、元信息、富文本描述、附件缩略图与行、评论列表与发布框。
      // 状态、负责人就地更新后 setDetailState 重绘；评论发布成功后重新 defect.get 整体刷新详情。
      function YxDefectDetailBody({ detail, dialog }) {
        const [detailState, setDetailState] = React.useState(detail);
        const [statusTone, setStatusTone] = React.useState(detail.defect.statusName || "");
        const [statusBusy, setStatusBusy] = React.useState(false);
        const [assigneeBusy, setAssigneeBusy] = React.useState(false);
        const [, setMembersVersion] = React.useState(0);
        const [commentText, setCommentText] = React.useState("");
        const [publishBusy, setPublishBusy] = React.useState(false);
        const item = detailState.defect;
        const statuses = detailState.statuses || [];
        const statusOptions = statuses.length
          ? statuses.map(function (status) { return { value: status.id, label: status.name }; })
          : [{ value: item.statusId || "", label: item.statusName || "未知状态" }];
        const hasStatusMatch = statusOptions.some(function (option) { return option.value === item.statusId; });
        const statusValue = hasStatusMatch ? item.statusId : (statusOptions[0] ? statusOptions[0].value : "");
        const statusKind = defectStatusKind(statusTone);
        const loadDetailMembers = function () {
          if (state.defectMembersLoading) return;
          if (state.defectMembersScope === projectScope() && state.defectMembers.length) return;
          state.defectMembersLoading = true;
          yxRpc("defect.members", rpcArgs({})).then(function (members) {
            state.defectMembers = members || [];
            state.defectMembersScope = projectScope();
            mergeDefectOptions([], [], state.defectMembers);
            setMembersVersion(function (value) { return value + 1; });
          }).catch(function (error) { yxToast(error.message, true); }).finally(function () {
            state.defectMembersLoading = false;
          });
        };
        const changeStatus = function (event) {
          const statusId = event.target.value;
          if (!statusId || statusId === item.statusId) return;
          const chosen = statusOptions.find(function (option) { return option.value === statusId; });
          setStatusTone(chosen ? chosen.label : "");
          setStatusBusy(true);
          yxRpc("defect.status.update", rpcArgs({ defectId: item.id, statusId: statusId })).then(function (updated) {
            setDetailState(function (prev) { return Object.assign({}, prev, { defect: updated }); });
            setStatusTone(updated.statusName || "");
            const listed = state.defects.items.find(function (entry) { return entry.id === updated.id; });
            if (listed) Object.assign(listed, updated);
            yxToast("缺陷状态已更新");
            reloadDefectsSoon();
          }).catch(function (error) {
            setStatusTone(item.statusName || "");
            yxToast(error.message, true);
          }).finally(function () {
            setStatusBusy(false);
          });
        };
        const changeAssignee = function (event) {
          const assignedToId = event.target.value;
          if (!assignedToId || assignedToId === item.assignedToId || state.defectMembersLoading) return;
          setAssigneeBusy(true);
          yxRpc("defect.assignee.update", rpcArgs({ defectId: item.id, assignedToId: assignedToId })).then(function (updated) {
            setDetailState(function (prev) { return Object.assign({}, prev, { defect: updated }); });
            mergeDefectOptions([updated], []);
            const listed = state.defects.items.find(function (entry) { return entry.id === updated.id; });
            if (listed) Object.assign(listed, updated);
            yxToast("负责人已更新为" + (updated.assignedToName || updated.assignedToId));
            reloadDefectsSoon();
          }).catch(function (error) {
            yxToast(error.message, true);
          }).finally(function () {
            setAssigneeBusy(false);
          });
        };
        const submitComment = function () {
          const content = commentText.trim();
          if (!content) { yxToast("请输入评论内容", true); return; }
          setPublishBusy(true);
          yxRpc("defect.comment.create", rpcArgs({ defectId: item.id, content: content })).then(function () {
            setCommentText("");
            yxToast("评论已发布");
            return yxRpc("defect.get", rpcArgs({ defectId: item.id })).then(function (refreshed) {
              setDetailState(refreshed);
            }).catch(function () {
              yxToast("评论已发布，但列表刷新失败，请重新打开缺陷详情", true);
            });
          }).catch(function (error) {
            yxToast(error.message, true);
          }).finally(function () {
            setPublishBusy(false);
          });
        };
        const memberEntries = state.defectMembers.slice();
        if (item.assignedToId && !memberEntries.some(function (entry) { return entry.id === item.assignedToId; })) {
          memberEntries.unshift({ id: item.assignedToId, name: item.assignedToName || item.assignedToId });
        }
        const assigneeOptions = [];
        if (!memberEntries.length) assigneeOptions.push({ value: "", label: "未分配" });
        else memberEntries.forEach(function (entry) { assigneeOptions.push({ value: entry.id, label: entry.name }); });
        if (!item.assignedToId) assigneeOptions.unshift({ value: "", label: "未分配" });
        const allowed = defectHandleAllowed(item.statusName);
        const metaPairs = [
          ["创建人", item.creatorName], ["最近修改人", item.modifierName], ["迭代", item.sprintName],
          ["优先级", item.priority || item.severity], ["更新时间", formatDate(item.gmtModified)]
        ];
        const attachments = detailState.attachments || [];
        const imageFiles = attachments.filter(function (file) { return fileImageMediaType(file); });
        const otherFiles = attachments.filter(function (file) { return !fileImageMediaType(file); });
        const commentCount = detailState.comments && detailState.comments.length || 0;
        return h(React.Fragment, null,
          h("div", { className: "yx-detail-title" },
            h("span", { className: "dps-badge" }, item.serialNumber || "缺陷"),
            h("h2", null, item.subject || "未命名缺陷")
          ),
          h("div", { className: "yx-status-row" },
            h(YxField, { label: "状态" },
              h("select", {
                className: "dps-select" + (statusKind ? " yx-status-" + statusKind : ""),
                value: statusValue, disabled: statusBusy || !statuses.length, onChange: changeStatus
              }, statusOptions.map(function (option, index) { return h("option", { key: index, value: option.value }, option.label); }))
            ),
            h(YxField, { label: "负责人" },
              h("select", {
                className: "dps-select", "aria-label": "修改 " + (item.serialNumber || "缺陷") + " 负责人",
                value: item.assignedToId || "", disabled: assigneeBusy,
                onPointerDown: loadDetailMembers, onFocus: loadDetailMembers, onChange: changeAssignee
              }, assigneeOptions.map(function (option, index) { return h("option", { key: index, value: option.value }, option.label); }))
            ),
            h("div", { className: "yx-actions yx-status-row-actions" },
              h(YxButton, { text: "草稿", cls: "ai" + (allowed ? "" : " dps-hidden"), onClick: function () { dialog.close(); runHandleDefect(item, "draft"); } }),
              h(YxButton, { text: "处理", cls: "ai" + (allowed ? "" : " dps-hidden"), onClick: function () { dialog.close(); runHandleDefect(item, "immediate"); } })
            )
          ),
          h("div", { className: "yx-meta" }, metaPairs.map(function (pair, index) {
            return h("div", { key: index }, h("small", null, pair[0]), h("span", null, pair[1] || "-"));
          })),
          detailState.warning ? h("div", { className: "dps-callout" }, detailState.warning) : null,
          h("h3", null, "描述"),
          h(YxRich, { content: detailState.description || "", format: detailState.descriptionFormat || "RICHTEXT", attachments: attachments, defectId: item.id }),
          attachments.length ? h(React.Fragment, null,
            h("h3", null, "附件"),
            imageFiles.length ? h("div", { className: "yx-attachment-strip" }, imageFiles.map(function (file, index) {
              return h(YxAttachmentThumb, { key: (file.fileId || file.fileName || "img") + ":" + index, defect: item, file: file });
            })) : null,
            otherFiles.length ? h("div", { className: "yx-attachments" }, otherFiles.map(function (file, index) {
              return h(YxAttachmentRow, { key: (file.fileId || file.fileName || "file") + ":" + index, defect: item, file: file });
            })) : null
          ) : null,
          h("h3", null, "评论（" + commentCount + "）"),
          h("div", { className: "yx-comment-compose" },
            h("textarea", {
              className: "dps-textarea yx-textarea", placeholder: "输入评论内容，Ctrl/Command + Enter 快速提交", maxLength: 10000,
              disabled: publishBusy, value: commentText,
              onChange: function (event) { setCommentText(event.target.value); },
              onKeyDown: function (event) {
                if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); submitComment(); }
              }
            }),
            h("div", { className: "yx-comment-compose-actions" },
              h("span", null, "将以当前云效账号身份发布 · 最多 10000 字"),
              h(YxButton, { text: publishBusy ? "发布中…" : "发布评论", cls: "primary", disabled: publishBusy, onClick: submitComment })
            )
          ),
          commentCount ? h("div", { className: "yx-comments" }, detailState.comments.map(function (comment, index) {
            return h("div", { key: index, className: "yx-comment" },
              h("div", { className: "yx-comment-head" },
                h("strong", null, comment.userName || "匿名"),
                h("span", null, formatDate(comment.gmtCreate))
              ),
              h(YxRich, { content: comment.content || "", format: comment.contentFormat || "RICHTEXT", attachments: attachments, defectId: item.id })
            );
          })) : h(YxEmpty, { title: "暂无评论", detail: "发布第一条评论。" })
        );
      }

      // 图片附件缩略图：小尺寸横向排列，点击进入全屏预览；
      // 直链过期时加载失败自动换取新地址重试一次。
      // 图片附件缩略图（React）：小尺寸横向排列，点击全屏预览；直链过期时加载失败自动换取新地址重试一次。
      function YxAttachmentThumb({ defect, file }) {
        const [src, setSrc] = React.useState(function () { return safeUrl(file.url, true) || ""; });
        const refreshed = React.useRef(false);
        const name = file.fileName || "图片";
        const size = formatBytes(file.size);
        return h("div", { className: "yx-attachment-thumb" },
          h("img", {
            src: src || undefined, alt: name, loading: "lazy",
            onClick: function () { previewDefectAttachment(defect, file); },
            onError: function () {
              if (!defect.id || !file.fileId || refreshed.current) return;
              refreshed.current = true;
              callRpc("defect.attachment.link", { defectId: defect.id, fileId: file.fileId }).then(function (result) {
                const url = safeUrl(result && result.url, true);
                if (url) setSrc(url);
              }).catch(function () {});
            }
          }),
          h("span", { className: "yx-attachment-thumb-name", title: name + (size ? "（" + size + "）" : "") }, name)
        );
      }

      // 云效附件直链具有时效性：打开/下载时实时换取新地址（openAttachment），失败退回快照地址；
      // 图片附件另有插件内预览入口（previewDefectAttachment）。
      function YxAttachmentRow({ defect, file }) {
        const size = formatBytes(file.size);
        const name = file.fileName || "附件";
        return h("div", { className: "yx-attachment" },
          h("span", { className: "yx-attachment-name", title: name + (size ? "（" + size + "）" : "") }, name),
          size ? h("span", { className: "yx-attachment-size" }, size) : null,
          fileImageMediaType(file) ? h(YxButton, { text: "预览", cls: "yx-btn-sm", onClick: function () { previewDefectAttachment(defect, file); } }) : null,
          h(YxButton, { text: "打开", cls: "yx-btn-sm", onClick: function () { openAttachment(defect, file, "open"); } }),
          h(YxButton, { text: "下载", cls: "yx-btn-sm", onClick: function () { openAttachment(defect, file, "download"); } })
        );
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
            h("span", { className: "dps-badge" }, "#" + item.id),
            h("span", { className: "dps-badge" + (kind ? " " + kind : "") }, item.status || "暂无运行")
          ),
          h("button", {
            type: "button", className: "yx-link yx-record-title", title: item.name || "未命名流水线",
            onClick: function () { openPipeline(item); }
          }, item.name || "未命名流水线"),
          h("div", { className: "yx-record-foot" },
            h("span", { className: "dps-muted", title: "更新 " + formatDate(item.updateTime) }, "更新 " + shortDateTime(item.updateTime)),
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
      function pipelineGroupName(groupId) {
        if (!groupId || groupId === "all") return "";
        if (String(groupId) === "0") return "未分组";
        var groups = (state.pipelineGroups && state.pipelineGroups.items) || [];
        var hit = groups.find(function (item) { return String(item.id) === String(groupId); });
        return hit && hit.name || "当前分组";
      }

      function YxPipelineGroups({ active, groups, loaded, loading, error, stale, onSelect, onRetry }) {
        var items = groups || [];
        var failed = Boolean(error);
        return h("aside", { className: "dps-card yx-pipeline-groups", "aria-label": "流水线分组" },
          h("div", { className: "yx-pipeline-group-head" },
            h("strong", null, "流水线分组"),
            h("span", { className: "dps-muted" }, loading ? "读取中…" : loaded && !failed ? items.length + " 个" : "")
          ),
          h("div", { className: "yx-pipeline-group-list", role: "group", "aria-label": "按流水线分组筛选" },
            h("button", {
              type: "button", className: "yx-pipeline-group-item" + (active === "all" ? " active" : ""),
              "aria-pressed": active === "all", onClick: function () { onSelect("all"); }
            }, h("span", null, "全部流水线")),
            failed
              ? h("div", { className: "yx-pipeline-group-error" },
                  h("span", null, "分组读取失败"),
                  h("small", { title: String(error) }, /权限|403|permission/i.test(String(error))
                    ? "请为云效令牌补上「流水线分组」只读权限"
                    : String(error)),
                  h(YxButton, { text: "重试", cls: "yx-btn-sm", onClick: onRetry })
                )
              : h(React.Fragment, null,
                  h("div", { className: "yx-pipeline-group-sep" }),
                  h("div", { className: "yx-pipeline-group-label" }, stale ? "云效分组（缓存）" : "云效分组"),
                  items.map(function (group) {
                    var id = String(group.id);
                    return h("button", {
                      key: id, type: "button", title: group.name || "未命名分组",
                      className: "yx-pipeline-group-item" + (active === id ? " active" : ""),
                      "aria-pressed": active === id, "data-pipeline-group": id,
                      onClick: function () { onSelect(id); }
                    }, h("span", null, group.name || "未命名分组"));
                  }),
                  loaded
                    ? h("button", {
                        type: "button", className: "yx-pipeline-group-item" + (active === "0" ? " active" : ""),
                        "aria-pressed": active === "0", "data-pipeline-group": "0",
                        onClick: function () { onSelect("0"); }
                      }, h("span", null, "未分组"))
                    : h("div", { className: "yx-pipeline-group-loading" }, "正在读取分组…")
                )
          )
        );
      }

      function YxPipelinesPage() {
        var [keyword, setKeyword] = React.useState(state.pipelineKeywordDraft || "");
        var account = selectedAccount();
        var project = selectedProject();
        if (!account || !project) return h(YxRequirementCard, { account: account, project: project });
        var items = state.pipelines.items || [];
        // 统计条：总数取服务端（当前分组 + 关键词范围），运行状态计数来自当前页。
        var counts = { ok: 0, run: 0, fail: 0, other: 0 };
        items.forEach(function (item) {
          var kind = statusClass(item.status);
          if (kind === "ok") counts.ok++;
          else if (kind === "run") counts.run++;
          else if (kind === "fail") counts.fail++;
          else counts.other++;
        });
        var groupsState = state.pipelineGroups || { items: [], loaded: false, loading: false, error: "", stale: false };
        var activeGroup = state.pipelineGroup || "all";
        var groupTitle = activeGroup === "all" ? "全部流水线" : activeGroup === "0" ? "未分组" : pipelineGroupName(activeGroup);
        function updateKeyword(value) {
          setKeyword(value);
          state.pipelineKeywordDraft = value;
        }
        function searchPipelines() {
          state.pipelineKeyword = keyword.trim();
          state.pipelineKeywordDraft = keyword;
          state.pipelines.page = 1;
          loadPipelines();
        }
        function clearPipelines() {
          if (!state.pipelineKeyword && !keyword) return;
          state.pipelineKeyword = "";
          state.pipelineKeywordDraft = "";
          setKeyword("");
          state.pipelines.page = 1;
          loadPipelines();
        }
        function selectGroup(groupId) {
          groupId = String(groupId);
          if (state.pipelineGroup === groupId) return;
          state.pipelineGroup = groupId;
          state.pipelines.page = 1;
          render();
          loadPipelines();
        }
        function onPage(next) { state.pipelines.page = next; loadPipelines(); }
        var filters = h("div", { className: "yx-pipeline-filters" },
          h(YxField, { label: "关键词" },
            h("input", {
              className: "dps-input", type: "text", placeholder: "流水线名称", "aria-label": "按名称搜索流水线",
              value: keyword,
              onChange: function (event) { updateKeyword(event.target.value); },
              onKeyDown: function (event) { if (event.key === "Enter") searchPipelines(); }
            })
          ),
          h(YxButton, { text: "查询", cls: "primary", onClick: searchPipelines }),
          h(YxButton, { text: "清空", onClick: clearPipelines })
        );
        var emptyDetail = state.pipelineKeyword
          ? "当前分组下没有名称匹配的流水线。"
          : activeGroup === "all"
            ? "当前账号在该组织中可能没有流水线权限。"
            : "当前分组下暂无流水线。";
        return h("section", { className: "yx-section yx-pipeline-layout" },
          h(YxPipelineGroups, {
            active: activeGroup, groups: groupsState.items, loaded: Boolean(groupsState.loaded),
            loading: Boolean(groupsState.loading), error: groupsState.error || "", stale: Boolean(groupsState.stale),
            onSelect: selectGroup, onRetry: loadPipelineGroups
          }),
          h("div", { className: "yx-pipeline-main" },
            h("div", { className: "dps-stats yx-stats" },
              h(YxStatTile, { label: groupTitle, value: state.pipelines.total || items.length, hint: "本页 " + items.length + " 条" }),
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
              state.pipelines.stale ? h("div", { className: "dps-callout warn" }, "云效暂时不可用，当前为 " + formatDate(state.pipelines.cachedAt) + " 的缓存。") : null,
              !items.length
                ? h(YxEmpty, { title: "暂无流水线", detail: emptyDetail })
                : h(YxPipelineGrid, { items: items }),
              h(YxPager, { pageData: state.pipelines, onPage: onPage })
            )
          )
        );
      }
      function renderPipelines() {
        mountYxReact(main, h(YxPipelinesPage));
        if (headSlot) mountYxReact(headSlot, h(YxPageHead, {
          title: "流水线",
          desc: "按云效分组筛选流水线，可查看代码源、运行记录和任务日志，并手动触发运行。",
          actions: [h(YxButton, { key: "refresh", text: "刷新", onClick: refreshPipelines })]
        }));
      }
      function refreshPipelines() {
        loadPipelineGroups();
        return loadPipelines();
      }

      function loadPipelineGroups() {
        var account = selectedAccount();
        if (!account) return Promise.resolve();
        var scope = pipelineScopeKey(account);
        if (state.pipelineGroupsScope !== scope) {
          resetPipelineBrowser();
          scope = pipelineScopeKey(account);
        }
        var revision = ++pipelineGroupLoadRevision;
        state.pipelineGroups.loading = true;
        if (state.tab === "pipelines") render();
        return yxRpc("pipelines.groups", rpcArgs({})).then(function (result) {
          if (revision !== pipelineGroupLoadRevision || pipelineScopeKey() !== scope) return;
          var groups = result && Array.isArray(result.items) ? result.items : [];
          state.pipelineGroups = {
            items: groups,
            loaded: true,
            loading: false,
            error: "",
            stale: Boolean(result && result.stale),
            cachedAt: result && result.cachedAt || ""
          };
          var selected = state.pipelineGroup || "all";
          var fallback = selected !== "all" && selected !== "0"
            && !groups.some(function (group) { return String(group.id) === String(selected); });
          if (fallback) {
            state.pipelineGroup = "all";
            state.pipelines.page = 1;
          }
          if (state.tab === "pipelines") {
            render();
            if (fallback) {
              yxToast("该分组已不存在，已切换回全部流水线");
              loadPipelines();
            }
          }
        }).catch(function (error) {
          if (revision !== pipelineGroupLoadRevision || pipelineScopeKey() !== scope) return;
          var message = error && error.message ? error.message : String(error);
          state.pipelineGroups = { items: [], loaded: true, loading: false, error: message, stale: false, cachedAt: "" };
          var fallback = Boolean(state.pipelineGroup && state.pipelineGroup !== "all");
          if (fallback) {
            state.pipelineGroup = "all";
            state.pipelines.page = 1;
          }
          if (state.tab === "pipelines") {
            render();
            if (fallback) loadPipelines();
          }
        });
      }

      function loadPipelines() {
        if (!selectedProject()) return Promise.resolve();
        applyAdaptivePageSize("pipelines");
        var revision = ++pipelineLoadRevision;
        var requestedGroup = state.pipelineGroup || "all";
        var scope = pipelineScopeKey();
        setBusy(main, true);
        return yxRpc("pipelines.list", rpcArgs({
          page: state.pipelines.page,
          pageSize: state.pipelines.pageSize,
          keyword: state.pipelineKeyword,
          groupId: requestedGroup
        })).then(function (result) {
          if (revision !== pipelineLoadRevision || pipelineScopeKey() !== scope) return;
          state.pipelines = result;
          render();
        }).catch(function (error) {
          if (revision !== pipelineLoadRevision || pipelineScopeKey() !== scope) return;
          yxToast(error && error.message ? error.message : String(error), true);
          if (requestedGroup !== "all") {
            state.pipelineGroup = "all";
            state.pipelines.page = 1;
            render();
            loadPipelines();
          }
        }).finally(function () {
          if (revision === pipelineLoadRevision) setBusy(main, false);
        });
      }

      // 流水线详情正文（React）：自己拉取 pipeline.get + pipeline.runs，三态（读取中 / 失败 / 数据）由 state 表达。
      function YxPipelineDetailBody({ pipelineId, pipelineName }) {
        const [detail, setDetail] = React.useState(null);
        const [runs, setRuns] = React.useState(null);
        const [error, setError] = React.useState("");
        React.useEffect(function () {
          let alive = true;
          Promise.all([
            yxRpc("pipeline.get", rpcArgs({ pipelineId: pipelineId })),
            yxRpc("pipeline.runs", rpcArgs({ pipelineId: pipelineId, page: 1, pageSize: 10 }))
          ]).then(function (values) {
            if (!alive) return;
            setDetail(values[0]);
            setRuns(values[1] || {});
          }).catch(function (err) {
            if (alive) setError(err && err.message ? err.message : String(err));
          });
          return function () { alive = false; };
        }, [pipelineId]);
        if (error) return h(YxEmpty, { title: "读取失败", detail: error });
        if (!detail) return h(YxEmpty, { title: "正在读取", detail: pipelineName });
        const p = detail.pipeline || {};
        const items = (runs && runs.items) || [];
        return h(React.Fragment, null,
          h("div", { className: "yx-title" },
            h("div", null,
              h("h2", null, p.name),
              h("p", null, "ID " + p.id + (detail.envName ? " · " + detail.envName : ""))
            ),
            h(YxButton, { text: "运行流水线", cls: "primary", onClick: function () { openRunPipeline(p); } })
          ),
          detail.sources && detail.sources.length ? h(React.Fragment, null,
            h("h3", null, "代码源"),
            h("div", { className: "yx-meta" }, detail.sources.map(function (source, index) {
              return h("div", { key: index },
                h("small", null, source.type || "代码源"),
                h("strong", null, source.name),
                h("div", { className: "dps-muted" }, source.defaultBranch || source.repo || "-")
              );
            }))
          ) : null,
          h("h3", null, "最近运行"),
          items.length ? h("div", { className: "yx-record-list" }, items.map(function (run, index) {
            return h("article", { key: index, className: "yx-record" },
              h("div", { className: "yx-record-head" },
                h("strong", null, "运行 #" + run.pipelineRunId),
                h("span", { className: "dps-badge " + statusClass(run.status) }, run.status || "-")
              ),
              h("div", { className: "yx-record-meta" },
                h("span", null, "开始 " + formatDate(run.startTime)),
                h("span", null, "结束 " + formatDate(run.endTime))
              ),
              h("div", { className: "yx-record-foot" },
                h("span", { className: "dps-muted" }, triggerLabel(run.triggerMode)),
                h(YxButton, { text: "查看运行", onClick: function () { openPipelineRun(p, run); } })
              )
            );
          })) : h(YxEmpty, { title: "暂无运行记录", detail: "" })
        );
      }
      function openPipeline(item) {
        const dialog = yxModal("流水线详情", true);
        dialog.renderBody(h(YxPipelineDetailBody, { pipelineId: item.id, pipelineName: item.name }));
        dialog.renderFoot(h(YxButton, { text: "关闭", onClick: dialog.close }));
        return dialog;
      }

      // 运行流水线弹窗正文（React）：先渲染加载提示与备注，branches 返回后渲染各代码源控件（多选/文本 + 手动添加分支），
      // 读取失败则显示错误说明并给出一个手填分支输入框。表单值镜像到 model（entries / manualBranch / comment），供页脚「确认运行」读取。
      function YxRunPipelineBody({ pipeline, model }) {
        const [entries, setEntries] = React.useState(null);
        const [error, setError] = React.useState("");
        const [comment, setComment] = React.useState("");
        const [manualBranch, setManualBranch] = React.useState("");
        React.useEffect(function () {
          let alive = true;
          yxRpc("pipeline.branches", rpcArgs({ pipelineId: pipeline.id })).then(function (sources) {
            if (!alive) return;
            const list = (sources || []).map(function (source) {
              const branches = Array.from(new Set([source.defaultBranch].concat(source.branches || []).filter(Boolean)));
              const listId = "yx-branch-list-" + (++branchDatalistSeq);
              if (source.isBranchMode && branches.length) {
                return { source: source, kind: "multi", listId: listId, options: branches.slice(), selected: branches.filter(function (b) { return b === source.defaultBranch; }), text: "", custom: "" };
              }
              return { source: source, kind: "text", listId: listId, options: branches.slice(), selected: [], text: source.defaultBranch || "", custom: "" };
            });
            model.entries = list;
            setEntries(list);
          }).catch(function (err) {
            if (!alive) return;
            model.manual = true;
            setError((err && err.message) || String(err));
          });
          return function () { alive = false; };
        }, [pipeline]);
        const patchEntry = function (index, patch) {
          setEntries(function (prev) {
            const next = (prev || []).map(function (entry, i) { return i === index ? Object.assign({}, entry, patch) : entry; });
            model.entries = next;
            return next;
          });
        };
        const addBranch = function (index) {
          const entry = (entries || [])[index];
          const name = String(entry.custom || "").trim();
          if (!name) return;
          const options = entry.options.indexOf(name) >= 0 ? entry.options : entry.options.concat([name]);
          const selected = entry.selected.indexOf(name) >= 0 ? entry.selected : entry.selected.concat([name]);
          patchEntry(index, { options: options, selected: selected, custom: "" });
        };
        const fields = [];
        (entries || []).forEach(function (entry, index) {
          const source = entry.source;
          fields.push(h("datalist", { key: "dl-" + index, id: entry.listId }, entry.options.map(function (branch) {
            return h("option", { key: branch, value: branch }, branch);
          })));
          if (entry.kind === "multi") {
            fields.push(h(YxField, { key: "src-" + index, label: source.name + " · 运行分支（可多选）" },
              h("select", {
                className: "dps-select", multiple: true, size: Math.min(5, Math.max(3, entry.options.length)),
                "aria-label": source.name + "运行分支", value: entry.selected,
                onChange: function (event) { patchEntry(index, { selected: Array.from(event.target.selectedOptions).map(function (o) { return o.value; }) }); }
              }, entry.options.map(function (branch) { return h("option", { key: branch, value: branch }, branch); }))
            ));
            fields.push(h("div", { key: "custom-" + index, className: "yx-status-row" },
              h(YxField, { label: "手动添加分支" },
                h("input", {
                  className: "dps-input", type: "text", placeholder: "列表里没有？手动输入分支名称", list: entry.listId,
                  value: entry.custom, onChange: function (event) { patchEntry(index, { custom: event.target.value }); }
                })
              ),
              h(YxButton, { text: "添加分支", onClick: function () { addBranch(index); } })
            ));
          } else {
            fields.push(h(YxField, { key: "src-" + index, label: source.name + (source.isBranchMode ? " · 运行分支（手动输入）" : " · 运行分支") },
              h("input", {
                className: "dps-input", type: "text", placeholder: "留空使用流水线默认分支", list: entry.listId,
                "aria-label": source.name + "运行分支",
                value: entry.text, onChange: function (event) { patchEntry(index, { text: event.target.value }); }
              })
            ));
          }
          if (source.warning) fields.push(h("div", { key: "warn-" + index, className: "dps-callout" }, source.warning));
        });
        return h(React.Fragment, null,
          error
            ? h("div", { className: "dps-callout" }, "代码源与分支读取失败：" + error + "。可直接用流水线默认配置运行，或在下方手动填写分支。")
            : (entries === null ? h("div", { className: "dps-callout" }, "正在读取代码源与分支…") : null),
          h("div", { className: "dps-form" },
            fields,
            entries && entries.length === 0 ? h(YxEmpty, { title: "没有可配置的代码源", detail: "将使用流水线默认配置运行。" }) : null,
            error ? h(YxField, { label: "运行分支（手动输入，可选）" },
              h("input", {
                className: "dps-input", type: "text", placeholder: "留空使用流水线默认分支",
                value: manualBranch, onChange: function (event) { const value = event.target.value; setManualBranch(value); model.manualBranch = value; }
              })) : null,
            h(YxField, { label: "运行备注" },
              h("textarea", {
                className: "dps-textarea yx-textarea", placeholder: "可选，填写本次运行备注",
                value: comment, onChange: function (event) { const value = event.target.value; setComment(value); model.comment = value; }
              }))
          )
        );
      }
      // 运行流水线弹窗页脚（React）：确认运行期间禁用按钮；onRun 失败时 toast 并恢复可点。
      function YxRunPipelineActions({ onRun, onCancel }) {
        const [busy, setBusy] = React.useState(false);
        const run = function () {
          if (busy) return;
          setBusy(true);
          Promise.resolve().then(onRun)
            .catch(function (error) { yxToast((error && error.message) || String(error), true); })
            .finally(function () { setBusy(false); });
        };
        return h(React.Fragment, null,
          h(YxButton, { text: "取消", onClick: onCancel }),
          h(YxButton, { text: "确认运行", cls: "primary", disabled: busy, onClick: run })
        );
      }
      // 运行弹窗立即渲染：先给出备注与“确认运行”，分支读取成功后补充代码源控件，
      // 读取失败也不阻塞——可直接用流水线默认配置运行，或手动填写分支。
      function openRunPipeline(pipeline) {
        const dialog = yxModal("运行流水线：" + pipeline.name, true);
        const model = { entries: null, manual: false, manualBranch: "", comment: "" };
        const onRun = function () {
          const runningBranches = {}; const branchModeBranches = []; const missingRepo = [];
          (model.entries || []).forEach(function (entry) {
            const source = entry.source;
            if (source.isBranchMode) {
              if (entry.kind === "multi") {
                (entry.selected || []).forEach(function (value) { const branch = String(value).trim(); if (branch) branchModeBranches.push(branch); });
              } else {
                const value = String(entry.text || "").trim();
                if (value) branchModeBranches.push(value);
              }
              return;
            }
            const value = String(entry.text || "").trim();
            if (!value) return;
            if (source.repo) runningBranches[source.repo] = value;
            else missingRepo.push(source.name || "代码源");
          });
          if (model.manual) { const value = String(model.manualBranch || "").trim(); if (value) branchModeBranches.push(value); }
          if (missingRepo.length) yxToast("这些代码源未识别到仓库地址，本次运行将使用流水线默认分支：" + missingRepo.join("、"), true);
          return yxRpc("pipeline.run.create", rpcArgs({ pipelineId: pipeline.id, branchModeBranches: branchModeBranches, runningBranches: runningBranches, comment: model.comment })).then(function (result) {
            dialog.close();
            yxToast("流水线已开始运行，实例 #" + result.pipelineRunId);
            loadPipelines();
          });
        };
        dialog.renderBody(h(YxRunPipelineBody, { pipeline: pipeline, model: model }));
        dialog.renderFoot(h(YxRunPipelineActions, { onRun: onRun, onCancel: dialog.close }));
        return dialog;
      }

      // 运行详情正文（React）：pipeline.run.get 的三态由 state 表达；阶段里「日志」按钮打开 openJobLog。
      function YxPipelineRunBody({ pipelineId, pipelineName, runId }) {
        const [detail, setDetail] = React.useState(null);
        const [error, setError] = React.useState("");
        React.useEffect(function () {
          let alive = true;
          yxRpc("pipeline.run.get", rpcArgs({ pipelineId: pipelineId, pipelineRunId: runId })).then(function (value) {
            if (alive) setDetail(value);
          }).catch(function (err) {
            if (alive) setError(err && err.message ? err.message : String(err));
          });
          return function () { alive = false; };
        }, [pipelineId, runId]);
        if (error) return h(YxEmpty, { title: "读取失败", detail: error });
        if (!detail) return h(YxEmpty, { title: "正在读取运行详情", detail: pipelineName });
        const stages = flattenStages(detail.stages || []);
        return h(React.Fragment, null,
          h("div", { className: "yx-detail-title" },
            h("span", { className: "dps-badge " + statusClass(detail.status) }, detail.status || "未知"),
            h("h2", null, pipelineName + " · #" + detail.pipelineRunId)
          ),
          h("div", { className: "yx-meta" },
            [["开始", formatDate(detail.startTime)], ["结束", formatDate(detail.endTime)], ["触发方式", triggerLabel(detail.triggerMode)]].map(function (pair, index) {
              return h("div", { key: index },
                h("small", null, pair[0]),
                h("span", null, pair[1])
              );
            })
          ),
          h("h3", null, "阶段与任务"),
          stages.length ? stages.map(function (stage, index) {
            return h("div", { key: index, className: "yx-stage" },
              h("span", { className: "yx-dot " + String(stage.status || "").toUpperCase() },
                (stage.level ? "  ".repeat(stage.level) : "") + (stage.name || "未命名任务")),
              h("div", { className: "yx-actions" },
                h("span", { className: "dps-badge " + statusClass(stage.status) }, stage.status || "-"),
                stage.jobId ? h(YxButton, { text: "日志", onClick: function () { openJobLog(pipelineId, detail.pipelineRunId, stage.jobId, stage.name); } }) : null
              )
            );
          }) : h(YxEmpty, { title: "未返回阶段信息", detail: "" }),
          detail.globalParams && detail.globalParams.length ? h(React.Fragment, null,
            h("h3", null, "运行参数"),
            h("pre", { className: "yx-log" }, JSON.stringify(detail.globalParams, null, 2))
          ) : null
        );
      }
      function openPipelineRun(pipeline, run) {
        const dialog = yxModal("运行 #" + run.pipelineRunId, true);
        dialog.renderBody(h(YxPipelineRunBody, { pipelineId: pipeline.id, pipelineName: pipeline.name, runId: run.pipelineRunId }));
        dialog.renderFoot(h(YxButton, { text: "关闭", onClick: dialog.close }));
        return dialog;
      }

      // 任务日志正文（React）：初始「正在读取…」，成功后显示日志内容，失败显示错误消息。
      function YxJobLogBody({ pipelineId, runId, jobId }) {
        const [state, setState] = React.useState(null);
        React.useEffect(function () {
          let alive = true;
          yxRpc("pipeline.log", rpcArgs({ pipelineId: pipelineId, pipelineRunId: runId, jobId: jobId })).then(function (value) {
            if (alive) setState({ text: (value && value.content) || "日志为空" });
          }).catch(function (error) {
            if (alive) setState({ text: error && error.message ? error.message : String(error) });
          });
          return function () { alive = false; };
        }, [pipelineId, runId, jobId]);
        return h("pre", { className: "yx-log" }, state ? state.text : "正在读取…");
      }
      function openJobLog(pipelineId, runId, jobId, title) {
        const dialog = yxModal((title || "任务") + " · 日志", true);
        dialog.renderBody(h(YxJobLogBody, { pipelineId: pipelineId, runId: runId, jobId: jobId }));
        dialog.renderFoot(h(YxButton, { text: "关闭", onClick: dialog.close }));
        return dialog;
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
            h("span", { className: "dps-badge" + (flow.on ? " ok" : "") }, flow.on ? "已启用" : "未启用"),
            h("span", { className: "dps-badge" + (runKind ? " " + runKind : "") }, lastRun ? lastRun.status : "未运行过")
          ),
          h("button", {
            type: "button", className: "yx-link yx-record-title", title: flow.name || "未命名编排", onClick: openFlow
          }, flow.name || "未命名编排"),
          h("div", { className: "yx-record-meta" },
            h("span", null, (flow.nodes || []).length + " 个节点"),
            flow.trg ? h("span", null, "触发：" + flow.trg) : null,
            flow.autoRun ? h("span", null, "缺陷自动触发") : null
          ),
          h("div", { className: "yx-record-foot" },
            h("span", { className: "dps-muted", title: lastRun ? formatDate(lastRun.startedAt) : undefined },
              lastRun ? "最近运行 " + shortDateTime(lastRun.startedAt) : "尚未运行"),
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
                h("h3", null, "待处理缺陷"),
                h("small", null, "来自缺陷通知的最新检查 · 共 " + pending.length + " 条")
              ),
              h(YxButton, { text: "查看全部", onClick: function () { setTab("defects"); } })
            ),
            previewDefects
          ) : null,
          h("div", { className: "dps-card" },
            h("div", { className: "dps-card-head" },
              h("div", { className: "dps-card-title" },
                h("h3", null, "流程编排"),
                h("small", null, state.flows.items.length
                  ? "旧版画布 " + state.flows.items.length + " 条（只读） · 规则 " + policiesEnabled + " 条已启用"
                  : "在编排页配置处理规则")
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
            h("span", { className: "dps-badge" }, repo.defaultBranch || "默认分支 -")
          ),
          h("button", {
            type: "button", className: "yx-link yx-record-title", title: repo.name || repo.path,
            onClick: function () { openRepoDetail(repo); }
          }, repo.name || repo.path),
          h("div", { className: "yx-record-meta" },
            h("span", null, repo.path || repo.id),
            repo.description ? h("span", null, repo.description) : null
          ),
          h("div", { className: "yx-record-foot" },
            h("span", { className: "dps-muted", title: "活跃 " + formatDate(repo.lastActivityAt) }, "活跃 " + shortDateTime(repo.lastActivityAt)),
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
          state.code.stale ? h("div", { className: "dps-callout warn" }, "云效暂时不可用，当前为 " + formatDate(state.code.cachedAt) + " 的缓存。") : null,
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

      // 代码库详情：页签 state 切换，合并请求 / 分支各自组件挂载时拉取（切换即重挂重新读取）。
      function YxRepoDetailBody({ repo, dialog }) {
        const [tab, setTab] = React.useState("mr");
        const tabs = [["mr", "合并请求"], ["branches", "分支"]];
        return h(React.Fragment, null,
          h("div", { className: "dps-st-tabs" }, tabs.map(function (item) {
            return h("button", {
              key: item[0], type: "button", "data-tab": item[0],
              className: "dps-st-tab" + (tab === item[0] ? " active" : ""),
              onClick: function () { setTab(item[0]); }
            }, item[1]);
          })),
          h("div", null, tab === "branches"
            ? h(YxRepoBranches, { key: "branches", repo: repo })
            : h(YxRepoMrs, { key: "mr", repo: repo, dialog: dialog }))
        );
      }
      function YxRepoBranches({ repo }) {
        const [result, setResult] = React.useState(null);
        const [error, setError] = React.useState("");
        React.useEffect(function () {
          let alive = true;
          yxRpc("code.branches.list", rpcArgs({ repositoryId: repo.path || repo.id })).then(function (value) {
            if (alive) setResult(value || {});
          }).catch(function (err) {
            if (alive) setError((err && err.message) || String(err));
          });
          return function () { alive = false; };
        }, [repo]);
        if (error) return h(YxEmpty, { title: "分支读取失败", detail: error });
        if (!result) return h(YxEmpty, { title: "正在读取分支", detail: "" });
        const branches = (result.items || []).slice(0, 100);
        return h(React.Fragment, null,
          result.warning ? h("div", { className: "dps-callout" }, result.warning) : null,
          branches.length ? h("div", { className: "yx-record-list" }, branches.map(function (name, index) {
            return h("article", { key: index, className: "yx-record" },
              h("div", { className: "yx-record-head" },
                h("strong", null, name),
                name === repo.defaultBranch ? h("span", { className: "dps-badge ok" }, "默认") : null
              )
            );
          })) : h(YxEmpty, { title: "暂无分支", detail: "" })
        );
      }
      function YxRepoMrs({ repo, dialog }) {
        const [result, setResult] = React.useState(null);
        const [error, setError] = React.useState("");
        const [merging, setMerging] = React.useState(false);
        const aliveRef = React.useRef(true);
        React.useEffect(function () {
          aliveRef.current = true;
          return function () { aliveRef.current = false; };
        }, []);
        React.useEffect(function () {
          let alive = true;
          yxRpc("code.mrs.list", rpcArgs({ repositoryId: repo.path || repo.id, state: "opened" })).then(function (value) {
            if (alive) setResult(value || {});
          }).catch(function (err) {
            if (alive) setError(((err && err.message) || String(err)) + "。当前组织的 Codeup 接口可能未开放该能力。");
          });
          return function () { alive = false; };
        }, [repo]);
        if (error) return h(YxEmpty, { title: "合并请求读取失败", detail: error });
        if (!result) return h(YxEmpty, { title: "正在读取合并请求", detail: "" });
        const items = result.items || [];
        return h(React.Fragment, null,
          result.stale ? h("div", { className: "dps-callout warn" }, "合并请求读取失败，展示 " + formatDate(result.cachedAt) + " 的缓存。") : null,
          items.length ? h("div", { className: "yx-record-list" }, items.map(function (mr, index) {
            return h("article", { key: index, className: "yx-record" },
              h("div", { className: "yx-record-head" },
                h("strong", null, "!" + mr.id + " " + mr.title),
                h("span", { className: "dps-badge" + (mr.state === "opened" ? " run" : "") }, mr.state || "-")
              ),
              h("div", { className: "yx-record-meta" },
                h("span", null, (mr.sourceBranch || "?") + " → " + (mr.targetBranch || "?")),
                mr.authorName ? h("span", null, mr.authorName) : null
              ),
              h("div", { className: "yx-record-foot" },
                h("span", { className: "dps-muted" }, formatDate(mr.createdAt || mr.updatedAt)),
                h("div", { className: "yx-actions" },
                  h(YxButton, { text: "在云效中打开", cls: "yx-btn-sm", disabled: merging, onClick: function () { yxToast("请在云效代码库页面处理该合并请求"); } }),
                  mr.state === "opened" ? h(YxButton, {
                    text: "合入 " + (mr.targetBranch || ""), cls: "yx-btn-sm primary" + (merging ? " dps-loading" : ""), disabled: merging,
                    onClick: function () {
                      yxConfirm("确认将 \"" + mr.title + "\" 合入 " + (mr.targetBranch || "目标分支") + "？", function () {
                        setMerging(true);
                        return yxRpc("code.mr.merge", rpcArgs({ repositoryId: repo.path || repo.id, mergeRequestId: mr.id })).then(function () {
                          yxToast("合并请求 !" + mr.id + " 已合入");
                          dialog.close();
                        }).catch(function (mergeError) {
                          throw new Error(mergeError.message + "。可到云效页面手动合入。");
                        }).finally(function () { if (aliveRef.current) setMerging(false); });
                      }, { title: "合入合并请求", danger: true, okLabel: "合入" });
                    }
                  }) : null
                )
              )
            );
          })) : h(YxEmpty, { title: "没有进行中的合并请求", detail: "" })
        );
      }
      function openRepoDetail(repo) {
        const dialog = yxModal("代码库：" + (repo.name || repo.path), true);
        dialog.renderBody(h(YxRepoDetailBody, { repo: repo, dialog: dialog }));
        dialog.renderFoot(h(YxButton, { text: "关闭", onClick: dialog.close }));
        return dialog;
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
            h("span", { className: "dps-badge" }, plan.id ? "#" + plan.id : "测试计划"),
            h("span", { className: "dps-badge " + kind }, plan.status || "-")
          ),
          h("div", { className: "yx-record-title", title: plan.name || "未命名测试计划" }, plan.name || "未命名测试计划"),
          h("div", { className: "yx-record-meta" },
            h("span", null, total ? passed + "/" + total + " 用例通过" : "用例数未知"),
            plan.caseFailed ? h("span", null, "失败 " + plan.caseFailed) : null,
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
            h("span", { className: "dps-muted" }, rate === null ? "通过率 -" : "通过率 " + rate + "% · 卡点 90%")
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
          state.tests.stale ? h("div", { className: "dps-callout warn" }, "云效暂时不可用，当前为 " + formatDate(state.tests.cachedAt) + " 的缓存。") : null,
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
            h("span", { className: "dps-badge" }, repo.type || "制品库")
          ),
          h("div", { className: "yx-record-title", title: repo.name || "未命名制品库" }, repo.name || "未命名制品库"),
          h("div", { className: "yx-record-meta" },
            repo.description ? h("span", null, repo.description) : null
          ),
          h("div", { className: "yx-record-foot" },
            h("span", { className: "dps-muted" }, repo.createdAt ? "创建于 " + formatDate(repo.createdAt) : "")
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
          state.packages.stale ? h("div", { className: "dps-callout warn" }, "云效暂时不可用，当前为 " + formatDate(state.packages.cachedAt) + " 的缓存。") : null,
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
              }, h("span", null, item[1]));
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
            h("span", { className: "dps-badge " + (mode.tone || "") }, mode.label),
            h("span", { className: "dps-badge" }, policy.enabled ? "已启用" : "已停用")
          ),
          h("button", {
            type: "button", className: "yx-link yx-record-title", title: policy.name,
            onClick: function () { openPolicyDrawer(policy, null); }
          }, policy.name),
          h("div", { className: "yx-record-meta" },
            h("span", null, policyScopeLabel(policy) + " · 每 " + policy.trigger.pollMinutes + " 分钟" + policyAssigneeLabel(policy)),
            matchText ? h("span", null, matchText) : null,
            instructions ? h("span", null, instructions.slice(0, 60) + (instructions.length > 60 ? "…" : "")) : null
          ),
          h("div", { className: "yx-record-foot" },
            h("span", { className: "dps-muted" }, lastRun
              ? "最近 " + lastRunLabel + " · " + shortDateTime(lastRun.startedAt) + " · " + (lastRun.serial || "")
              : "暂无运行"),
            h("div", { className: "yx-actions" },
              h("label", { className: "yx-notify-toggle" },
                h("span", null, "启用"),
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
      // 规则编辑抽屉的字段组件（React）：文本/数字/多值文本在失焦时提交并按原规则 trim/夹取/切分；选择框、勾选、radio 受控即时提交。
      function YxPolicyGroup({ title, children }) {
        return h("div", { className: "yx-policy-group" },
          h("h4", { className: "yx-policy-group-title" }, title),
          children
        );
      }
      function YxPolicyText({ label, value, placeholder, onCommit }) {
        const [text, setText] = React.useState(value || "");
        return h(YxField, { label: label },
          h("input", {
            className: "dps-input", type: "text", placeholder: placeholder || "", value: text,
            onChange: function (event) { setText(event.target.value); },
            onBlur: function () { const trimmed = text.trim(); setText(trimmed); onCommit(trimmed); }
          })
        );
      }
      function YxPolicyNumber({ label, value, min, max, onCommit }) {
        const [text, setText] = React.useState(String(value == null ? "" : value));
        return h(YxField, { label: label },
          h("input", {
            className: "dps-input", type: "number", min: String(min), max: String(max), value: text,
            onChange: function (event) { setText(event.target.value); },
            onBlur: function () { const next = clampNumber(text, min, max); setText(String(next)); onCommit(next); }
          })
        );
      }
      function YxPolicyArea({ label, value, placeholder, onCommit }) {
        const [text, setText] = React.useState((value || []).join("，"));
        return h(YxField, { label: label },
          h("textarea", {
            className: "dps-textarea yx-textarea yx-textarea-compact", rows: 2, placeholder: placeholder || "", value: text,
            onChange: function (event) { setText(event.target.value); },
            onBlur: function () {
              onCommit(text.split(/[\n,，;；]/).map(function (item) { return item.trim(); }).filter(Boolean));
            }
          })
        );
      }
      function YxPolicyCheck({ label, checked, onChange }) {
        return h("label", { className: "yx-notify-toggle" },
          h("span", null, label),
          h("input", {
            className: "dps-input", type: "checkbox", checked: Boolean(checked),
            onChange: function (event) { onChange(event.target.checked); }
          })
        );
      }
      // 多行自由文本（用于处理规则提示词）：本地状态显示，失焦时把原样文本提交到 base（与旧 change 事件语义一致）。
      function YxPolicyTextarea({ label, value, placeholder, rows, onCommit }) {
        const [text, setText] = React.useState(value || "");
        return h(YxField, { label: label },
          h("textarea", {
            className: "dps-textarea yx-textarea", rows: rows || 2, placeholder: placeholder || "", value: text,
            onChange: function (event) { setText(event.target.value); },
            onBlur: function () { onCommit(text); }
          })
        );
      }
      // 与旧 fillSelectOptions 输出同构：当前值不在候选中时补一个带标注的缺省项（状态/负责人），避免视觉上被静默清空。
      function YxPolicySelect({ label, options, value, onChange, role }) {
        const current = value || "";
        const list = options.slice();
        if (current && !list.some(function (option) { return option.value === current; })) {
          list.unshift({ value: current, label: current + (role === "status" ? "（当前项目无此状态）" : role === "members" ? "（当前 ID）" : "") });
        }
        return h(YxField, { label: label },
          h("select", {
            className: "dps-select", value: current,
            onChange: function (event) { onChange(event.target.value); }
          }, list.map(function (option, index) {
            return h("option", { key: index, value: option.value }, option.label);
          }))
        );
      }

      // 规则编辑抽屉正文（React）：表单值直接写入 base（保存时读取），用 tick 重渲染让勾选/radio/依赖项与异步候选项即时刷新。
      // 原始 onChange 语义保留：文本/数字/多值文本在失焦（blur）时提交，勾选/radio/下拉即时提交。
      function YxPolicyDrawerBody({ base, model }) {
        const [, setTick] = React.useState(0);
        const [, setOptionsTick] = React.useState(0);
        const refresh = function () { setTick(function (value) { return value + 1; }); };
        React.useEffect(function () {
          const scopeProjectId = base.scope.projectId || (selectedProject() && selectedProject().id) || "";
          if (!scopeProjectId) return;
          yxRpc("defect.statusOptions", rpcArgs({ projectId: scopeProjectId })).then(function (result) {
            state.defectStatusOptions = result.items || [];
            setOptionsTick(function (value) { return value + 1; });
          }).catch(function () {});
          yxRpc("defect.members", rpcArgs({ projectId: scopeProjectId })).then(function (members) {
            state.defectMembers = Array.isArray(members) ? members : (members && members.items) || [];
            setOptionsTick(function (value) { return value + 1; });
          }).catch(function () {});
        }, []);
        const followScope = Boolean(model.followScope);
        const statusNameOptions = function () {
          return [{ value: "", label: "（不流转）" }].concat((state.defectStatusOptions || []).map(function (item) {
            return { value: item.name, label: item.name };
          }));
        };
        const memberOptions = function (emptyLabel) {
          return [{ value: "", label: emptyLabel }].concat((state.defectMembers || []).map(function (item) {
            return { value: item.id, label: item.name };
          }));
        };
        const accountOptions = [{ value: "", label: "（选择账号）" }].concat((state.server.accounts || []).map(function (account) {
          return { value: account.id, label: account.name };
        }));
        const toggleScope = function (checked) { model.followScope = checked; refresh(); };
        const toggleKind = function (kind, checked) {
          const kinds = base.trigger.statusKinds || [];
          if (checked && kinds.indexOf(kind) < 0) kinds.push(kind);
          if (!checked) base.trigger.statusKinds = kinds.filter(function (item) { return item !== kind; });
          refresh();
        };
        return h(React.Fragment, null,
          h("div", { className: "dps-callout" }, "匹配顺序 = 规则列表顺序，首个命中的规则生效；保存时宿主会校验 MR 仓库 ID 与回写状态名。"),
          h("div", { className: "yx-policy-form" },
            h(YxPolicyText, { label: "规则名称", value: base.name, placeholder: "规则名称", onCommit: function (value) { base.name = value; } }),
            h(YxPolicyGroup, { title: "触发范围" },
              h(YxPolicyCheck, { label: "跟随当前账号与项目", checked: followScope, onChange: toggleScope }),
              h("div", { style: followScope ? { display: "none" } : undefined },
                h(YxPolicySelect, { label: "云效账号", options: accountOptions, value: base.scope.accountId, onChange: function (value) { base.scope.accountId = value; refresh(); } }),
                h(YxPolicyText, { label: "项目 ID（留空取该账号当前项目）", value: base.scope.projectId, onCommit: function (value) { base.scope.projectId = value; } })
              ),
              h("div", { className: "dps-field" },
                h("label", null, "触发状态"),
                h("div", { className: "yx-actions" },
                  h(YxPolicyCheck, { label: "待确认", checked: (base.trigger.statusKinds || []).indexOf("pending") >= 0, onChange: function (checked) { toggleKind("pending", checked); } }),
                  h(YxPolicyCheck, { label: "再次打开", checked: (base.trigger.statusKinds || []).indexOf("reopened") >= 0, onChange: function (checked) { toggleKind("reopened", checked); } })
                )
              ),
              h(YxPolicySelect, { label: "缺陷负责人（只处理该负责人的缺陷，留空不限）", options: memberOptions("（全部负责人）"), value: base.trigger.assigneeId, onChange: function (value) { base.trigger.assigneeId = value; refresh(); }, role: "members" }),
              h(YxPolicyNumber, { label: "轮询间隔（分钟）", value: base.trigger.pollMinutes, min: 1, max: 1440, onCommit: function (value) { base.trigger.pollMinutes = value; } }),
              h(YxPolicyCheck, { label: "处理存量缺陷（启用规则时已存在的也处理）", checked: base.trigger.backfill, onChange: function (checked) { base.trigger.backfill = checked; refresh(); } })
            ),
            h(YxPolicyGroup, { title: "匹配条件（全部满足才命中）" },
              h(YxPolicyArea, { label: "标题/描述包含关键词（任一）", value: base.match.keywordsAny, placeholder: "样式，字段缺失，未显示", onCommit: function (value) { base.match.keywordsAny = value; } }),
              h(YxPolicyArea, { label: "排除关键词（命中则不处理）", value: base.match.keywordsNone, placeholder: "支付，结算", onCommit: function (value) { base.match.keywordsNone = value; } }),
              h(YxPolicySelect, {
                label: "优先级上限",
                options: [{ value: "", label: "（不限）" }, { value: "P0", label: "P0" }, { value: "P1", label: "P0-P1" }, { value: "P2", label: "P0-P2" }, { value: "P3", label: "P0-P3" }],
                value: base.match.priorityCeiling, onChange: function (value) { base.match.priorityCeiling = value; refresh(); }
              }),
              h(YxPolicyArea, { label: "工作项类型（留空不限）", value: base.match.typeAny, placeholder: "缺陷", onCommit: function (value) { base.match.typeAny = value; } })
            ),
            h(YxPolicyGroup, { title: "处理方式" },
              h("div", { className: "dps-field" },
                h("label", null, "模式"),
                h("div", { className: "yx-actions yx-policy-modes" },
                  Object.keys(POLICY_MODE_META).map(function (mode) {
                    return h("label", { key: mode, className: "yx-notify-toggle yx-policy-mode-toggle" },
                      h("span", null, POLICY_MODE_META[mode].label),
                      h("input", {
                        className: "dps-input", type: "radio", name: "yx-policy-mode", value: mode,
                        checked: base.mode === mode,
                        onChange: function (event) { if (!event.target.checked) return; base.mode = mode; refresh(); }
                      })
                    );
                  })
                )
              ),
              h("div", { className: "dps-callout" }, POLICY_MODE_META[base.mode] ? POLICY_MODE_META[base.mode].hint : ""),
              h(YxPolicyTextarea, { label: "处理规则（注入智能体提示词）", value: base.instructions, rows: 4, placeholder: "写给智能体的自由文本规则，会原样注入并最高优先级遵守", onCommit: function (value) { base.instructions = value; } }),
              h(YxPolicyNumber, { label: "智能体超时（分钟）", value: base.agent.maxMinutes, min: 1, max: 720, onCommit: function (value) { base.agent.maxMinutes = value; } }),
              h(YxPolicyText, { label: "权限预设（留空自动选择无审批写入预设）", value: base.agent.permissionPreset, placeholder: "auto-fix", onCommit: function (value) { base.agent.permissionPreset = value; } })
            ),
            h(YxPolicyGroup, { title: "提交与回写" },
              h(YxPolicyText, { label: "Codeup 仓库数字 ID（创建 MR 必填）", value: base.submit.repoId, placeholder: "创建合并请求接口要求数字 ID", onCommit: function (value) { base.submit.repoId = value; } }),
              h(YxPolicyText, { label: "基分支（留空用仓库默认分支）", value: base.submit.baseBranch, placeholder: "develop", onCommit: function (value) { base.submit.baseBranch = value; } }),
              h(YxPolicyText, { label: "分支名模板", value: base.submit.branchPattern, placeholder: "fix/{serial}-{slug}", onCommit: function (value) { base.submit.branchPattern = value; } }),
              h(YxPolicyText, { label: "MR 目标分支（留空用仓库默认分支）", value: base.submit.mrTarget, placeholder: "develop", onCommit: function (value) { base.submit.mrTarget = value; } }),
              h(YxPolicyText, { label: "MR 标题模板", value: base.submit.mrTitle, placeholder: "fix({serial}): {subject}", onCommit: function (value) { base.submit.mrTitle = value; } }),
              h(YxPolicyArea, { label: "验证命令（逐条执行，失败不建 MR）", value: base.submit.verifyCommands, placeholder: "pnpm lint，pnpm typecheck", onCommit: function (value) { base.submit.verifyCommands = value; } }),
              h(YxPolicyNumber, { label: "改动文件数上限", value: base.submit.maxChangedFiles, min: 1, max: 1000, onCommit: function (value) { base.submit.maxChangedFiles = value; } }),
              h(YxPolicyArea, { label: "禁改路径（glob，命中即转人工）", value: base.submit.forbiddenPaths, placeholder: "**/payment/**，.github/**", onCommit: function (value) { base.submit.forbiddenPaths = value; } }),
              h(YxPolicyCheck, { label: "结果评论回写到缺陷", checked: base.writeback.comment, onChange: function (checked) { base.writeback.comment = checked; refresh(); } }),
              h(YxPolicySelect, { label: "成功后状态流转到", options: statusNameOptions(), value: base.writeback.statusOnSuccess, onChange: function (value) { base.writeback.statusOnSuccess = value; refresh(); }, role: "status" }),
              h(YxPolicySelect, { label: "分析完成后状态流转到（先析后确认）", options: statusNameOptions(), value: base.writeback.statusOnConfirm, onChange: function (value) { base.writeback.statusOnConfirm = value; refresh(); }, role: "status" }),
              h(YxPolicySelect, { label: "失败后状态流转到", options: statusNameOptions(), value: base.writeback.statusOnFailure, onChange: function (value) { base.writeback.statusOnFailure = value; refresh(); }, role: "status" }),
              h(YxPolicySelect, { label: "失败后改负责人为", options: memberOptions("（不变更）"), value: base.writeback.assigneeOnFailure, onChange: function (value) { base.writeback.assigneeOnFailure = value; refresh(); }, role: "members" })
            )
          )
        );
      }

      // 规则抽屉页脚（React）：保存期间禁用操作按钮，完成后恢复可点。
      function YxPolicyDrawerActions({ onTest, onCancel, onSave }) {
        const [busy, setBusy] = React.useState(false);
        const aliveRef = React.useRef(true);
        React.useEffect(function () {
          aliveRef.current = true;
          return function () { aliveRef.current = false; };
        }, []);
        const save = function () {
          if (busy) return;
          const pending = onSave();
          if (!pending) return;
          setBusy(true);
          const done = function () { if (aliveRef.current) setBusy(false); };
          pending.then(done, done);
        };
        return h(React.Fragment, null,
          h(YxButton, { text: "试运行匹配", disabled: busy, onClick: onTest }),
          h(YxButton, { text: "取消", disabled: busy, onClick: onCancel }),
          h(YxButton, { text: "保存规则", cls: "primary" + (busy ? " dps-loading" : ""), disabled: busy, onClick: save })
        );
      }

      function openPolicyDrawer(policy, template) {
        const isDraft = !policy;
        const base = policy ? JSON.parse(JSON.stringify(policy)) : JSON.parse(JSON.stringify(Object.assign({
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
        const dialog = yxModal(isDraft ? "新建处理规则" : "编辑规则：" + policy.name, true);
        const model = { followScope: !base.scope.accountId && !base.scope.projectId };
        const save = function () {
          if (!base.name) { yxToast("请填写规则名称", true); return null; }
          if (model.followScope) { base.scope = { accountId: "", projectId: "" }; }
          if (!(base.trigger.statusKinds || []).length) { yxToast("至少选择一个触发状态", true); return null; }
          return yxRpc("policies.save", { policy: base }).then(function () {
            dialog.close();
            yxToast("规则已保存");
            loadPolicies();
          }).catch(function (error) {
            yxToast("保存失败：" + error.message, true);
          });
        };
        dialog.renderBody(h(YxPolicyDrawerBody, { base: base, model: model }));
        dialog.renderFoot(h(YxPolicyDrawerActions, {
          onTest: function () { testPolicyMatches(base); },
          onCancel: dialog.close,
          onSave: save
        }));
        return dialog;
      }

      function clampNumber(value, min, max) {
        var parsed = Number.parseInt(String(value), 10);
        if (!Number.isFinite(parsed)) return min;
        return Math.min(max, Math.max(min, parsed));
      }

      // 试运行匹配正文（React）：policies.test 的读取中 / 失败 / 结果三态。
      function YxPolicyTestBody({ policyLike }) {
        const [result, setResult] = React.useState(null);
        const [error, setError] = React.useState("");
        React.useEffect(function () {
          let alive = true;
          yxRpc("policies.test", { policy: policyLike }).then(function (value) {
            if (alive) setResult(value || {});
          }).catch(function (err) {
            if (alive) setError((err && err.message) || String(err));
          });
          return function () { alive = false; };
        }, [policyLike]);
        if (error) return h(YxEmpty, { title: "试运行失败", detail: error });
        if (!result) return h(YxEmpty, { title: "正在匹配", detail: "读取最近缺陷并按规则匹配（不创建运行）" });
        const items = result.items || [];
        return h(React.Fragment, null,
          h("div", { className: "dps-callout" }, "最近 " + result.total + " 条缺陷，命中 " + result.matched + " 条。命中缺陷将按「" + (POLICY_MODE_META[policyLike.mode] || {}).label + "」处理。"),
          items.length ? h("div", { className: "yx-record-list" }, items.map(function (item, index) {
            return h("article", { key: index, className: "yx-record" },
              h("div", { className: "yx-record-head" },
                h("span", { className: "dps-badge" + (item.matched ? " ok" : "") }, item.matched ? "命中" : "不命中"),
                h("strong", null, (item.serialNumber || item.id) + " " + item.subject)
              ),
              h("div", { className: "yx-record-meta" },
                h("span", null, item.reason),
                h("span", null, [item.statusName, item.priority, item.assignedToName].filter(Boolean).join(" · "))
              )
            );
          })) : h(YxEmpty, { title: "没有可匹配的缺陷", detail: "触发状态下暂无缺陷" })
        );
      }
      function testPolicyMatches(policyLike) {
        const dialog = yxModal("试运行匹配", true);
        dialog.renderBody(h(YxPolicyTestBody, { policyLike: policyLike }));
        dialog.renderFoot(h(YxButton, { text: "关闭", onClick: dialog.close }));
        return dialog;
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
            h("span", { className: "dps-badge " + statusMeta[1] }, statusMeta[0]),
            h("strong", null, (run.serial || run.defectId) + " " + (run.subject || ""))
          ),
          h("div", { className: "yx-record-meta" },
            h("span", null, "规则：" + (run.policyName || run.policyId)),
            h("span", null, modeText ? modeText : ""),
            run.result && run.result.outcome ? h("span", null, "结论：" + (OUTCOME_META[run.result.outcome] || run.result.outcome)) : null,
            run.result && run.result.mrUrl ? h("a", {
              className: "yx-link", href: run.result.mrUrl, target: "_blank", rel: "noreferrer"
            }, "MR " + (run.result.mrId || "")) : null
          ),
          h("div", { className: "yx-record-foot" },
            h("span", { className: "dps-muted" }, shortDateTime(run.startedAt) + (run.durationMs ? " · " + Math.round(run.durationMs / 1000) + " 秒" : "")),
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
              }, engineStatus ? (engineStatus.available ? "引擎已启用" : "引擎不可用") : "引擎状态未知"),
              engineStatus && engineStatus.lastScanError ? h("span", { className: "dps-muted" }, "扫描异常：" + engineStatus.lastScanError) : null,
              h("select", {
                className: "dps-select", "aria-label": "按状态筛选运行记录", defaultValue: state.runs.status || "",
                onChange: function (event) { state.runs.status = event.target.value; loadRuns(); }
              },
                [["", "全部状态"]].concat(Object.keys(RUN_STATUS_META).map(function (key) { return [key, RUN_STATUS_META[key][0]]; })).map(function (item) {
                  return h("option", { key: item[0], value: item[0] }, item[1]);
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

      // 运行详情正文（React，纯展示）：head（状态徽标 + 标题）、元信息、失败原因、步骤、结果卡（摘要/根因/方案/提交/改动文件/校验/MR）与最近 30 条日志。
      function YxRunDetailBody({ run }) {
        const statusMeta = RUN_STATUS_META[run.status] || [run.status || "未知", ""];
        const steps = run.steps || [];
        const result = run.result || {};
        const logs = run.log || [];
        return h(React.Fragment, null,
          h("div", { className: "yx-record-head" },
            h("span", { className: "dps-badge" + (statusMeta[1] ? " " + statusMeta[1] : "") }, statusMeta[0]),
            h("strong", null, (run.serial || run.defectId) + " " + (run.subject || ""))
          ),
          h("div", { className: "yx-record-meta" },
            h("span", null, "规则：" + (run.policyName || run.policyId)),
            h("span", null, (POLICY_MODE_META[run.mode] || {}).label || run.mode),
            h("span", null, shortDateTime(run.startedAt) + (run.endedAt ? " → " + shortDateTime(run.endedAt) : "") + (run.durationMs ? " · " + Math.round(run.durationMs / 1000) + " 秒" : ""))
          ),
          run.error ? h("div", { className: "dps-callout" }, "失败原因：" + run.error) : null,
          steps.length ? h(React.Fragment, null,
            h("h4", null, "步骤"),
            h("div", { className: "yx-record-list" }, steps.map(function (step, index) {
              return h("article", { key: index, className: "yx-record" },
                h("div", { className: "yx-record-head" },
                  h("span", { className: "dps-badge ok" }, "✓"),
                  h("strong", null, RUN_STATUS_META[step.name] ? RUN_STATUS_META[step.name][0] : step.name)
                ),
                step.detail ? h("div", { className: "yx-record-meta" }, h("span", null, step.detail)) : null,
                step.at ? h("div", { className: "yx-record-foot" }, h("span", { className: "dps-muted" }, shortDateTime(step.at))) : null
              );
            }))
          ) : null,
          (result.summary || result.rootCause || result.plan) ? h(React.Fragment, null,
            h("h4", null, "结果"),
            h("div", { className: "dps-card" },
              result.outcome ? h("p", null, "结论：" + (OUTCOME_META[result.outcome] || result.outcome)) : null,
              result.summary ? h("p", null, "摘要：" + result.summary) : null,
              result.rootCause ? h("p", null, "根因：" + result.rootCause) : null,
              result.plan ? h("p", null, "方案：" + result.plan) : null,
              result.risk ? h("p", null, "风险：" + result.risk) : null,
              result.branch ? h("p", null, "分支：" + result.branch) : null,
              (result.commits || []).length ? h("p", null, "提交：" + result.commits.join(" ")) : null,
              (result.changedFiles || []).length ? h(React.Fragment, null,
                h("p", null, "改动文件（" + result.changedFiles.length + "）："),
                h("ul", null, result.changedFiles.map(function (file, index) { return h("li", { key: index }, file); }))
              ) : null,
              (result.verify || []).map(function (item, index) {
                return h("p", { key: "verify-" + index }, (item.ok ? "✅" : "❌") + " " + item.command);
              }),
              result.mrUrl ? h("p", null, "合并请求：",
                h("a", { className: "yx-link", href: result.mrUrl, target: "_blank", rel: "noreferrer" }, result.mrUrl)) : null
            )
          ) : null,
          logs.length ? h(React.Fragment, null,
            h("h4", null, "日志（最近 " + Math.min(30, logs.length) + " 条）"),
            h("div", { className: "yx-record-list" }, logs.slice(-30).map(function (entry, index) {
              return h("article", { key: index, className: "yx-record" },
                h("div", { className: "yx-record-meta" },
                  h("span", null, (entry.t ? entry.t + " " : "") + (entry.m || ""))
                )
              );
            }))
          ) : null
        );
      }
      // 运行详情页脚（React）：打开会话 / 待确认（批准并修复、转人工、忽略）/ 进行中取消 / 失败类重试 / 关闭，随 run 状态渲染。
      function YxRunDetailActions({ run, dialog }) {
        const buttons = [];
        if (run.sessionId) {
          buttons.push(h(YxButton, { key: "session", text: "打开会话", cls: "ai", onClick: function () { openRunSession(run); } }));
        }
        if (run.status === "awaiting-confirm") {
          buttons.push(h(YxButton, { key: "approve", text: "✓ 批准并修复", cls: "primary", onClick: function () { confirmRun(run, "approve"); } }));
          buttons.push(h(YxButton, { key: "handoff", text: "✍ 转人工", onClick: function () { confirmRun(run, "handoff"); } }));
          buttons.push(h(YxButton, { key: "reject", text: "✕ 忽略", cls: "danger", onClick: function () { confirmRun(run, "reject"); } }));
        }
        if (["queued", "fetching", "classifying", "agent-running", "submitting", "writeback"].indexOf(run.status) >= 0) {
          buttons.push(h(YxButton, {
            key: "cancel", text: "取消", cls: "danger", onClick: function () {
              yxRpc("runs.cancel", { runId: run.id }).then(function () { yxToast("已请求取消"); loadRuns(); }).catch(function (error) { yxToast("取消失败：" + error.message, true); });
            }
          }));
        }
        if (["needs-human", "failed", "canceled", "interrupted"].indexOf(run.status) >= 0) {
          buttons.push(h(YxButton, {
            key: "retry", text: "重试", onClick: function () {
              yxRpc("runs.retry", { runId: run.id }).then(function () { yxToast("已重新入队"); dialog.close(); loadRuns(); }).catch(function (error) { yxToast("重试失败：" + error.message, true); });
            }
          }));
        }
        buttons.push(h(YxButton, { key: "close", text: "关闭", onClick: dialog.close }));
        return h(React.Fragment, null, buttons);
      }
      function openRunDetail(runId) {
        const dialog = yxModal("运行详情", true);
        const showRun = function (run) {
          dialog.renderBody(h(YxRunDetailBody, { run: run }));
          dialog.renderFoot(h(YxRunDetailActions, { run: run, dialog: dialog }));
        };
        const showError = function (message) {
          dialog.renderBody(h(YxEmpty, { title: "读取失败", detail: message }));
          dialog.renderFoot(h(YxButton, { text: "关闭", onClick: dialog.close }));
        };
        dialog.renderBody(h(YxEmpty, { title: "正在读取", detail: runId }));
        yxRpc("runs.get", { runId: runId }).then(function (run) {
          showRun(run || {});
        }).catch(function (error) {
          showError((error && error.message) || String(error));
        });
        return dialog;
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
                  h("span", { className: "dps-badge " + statusMeta[1] }, statusMeta[0]),
                  h("strong", null, (run.serial || run.defectId) + " " + (run.subject || ""))
                ),
                h("div", { className: "yx-record-meta" },
                  h("span", null, "规则：" + (run.policyName || run.policyId)),
                  result.rootCause ? h("span", null, "根因：" + result.rootCause) : null,
                  result.plan ? h("span", null, "方案：" + result.plan) : null,
                  result.risk ? h("span", null, "风险：" + result.risk) : null,
                  changed.length ? h("span", null, "涉及：" + changed.slice(0, 6).join("、") + (changed.length > 6 ? " 等" : "")) : null
                ),
                h("div", { className: "yx-record-foot" },
                  h("span", { className: "dps-muted" }, shortDateTime(run.startedAt)),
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
          h("span", { className: "yx-flow-node-glyph", style: { background: type.color } }, type.glyph),
          h("div", { className: "yx-flow-node-text" },
            h("b", null, node.name),
            h("span", null, flowNodeSub(node))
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
          h("div", { className: "dps-callout yx-flow-readonly-note" }, "旧版画布（只读）：仅展示历史流程定义，节点与连线不可编辑；执行已由规则引擎接管。"),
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
            ? items.map(function (item, index) { return h("option", { key: item.id || index, value: String(index) }, item.name); })
            : h("option", { value: "" }, "暂无旧编排")
        );
        var actions = h("div", { className: "yx-actions" },
          select,
          h("span", { className: "dps-muted" }, "只读展示；这些流程的执行已由规则引擎接管，可在 Phase 2 归档删除。")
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
        else if (state.tab === "pipelines" && selectedProject()) {
          loadPipelineGroups();
          loadPipelines();
        }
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

    let composerActionSelectSeq = 0;
    // 输入框动作面板的紧凑下拉：触发器单行省略；选项浮层独立定位，长文本省略并以 title 显示全文
    function ComposerActionSelect({ value, options, placeholder, label, onChange, disabled }) {
      const [open, setOpen] = React.useState(false);
      const [activeIndex, setActiveIndex] = React.useState(0);
      const [menuPos, setMenuPos] = React.useState(null);
      const triggerRef = React.useRef(null);
      const menuRef = React.useRef(null);
      const idRef = React.useRef("");
      if (!idRef.current) idRef.current = "dpa-sel-" + (++composerActionSelectSeq);
      const list = Array.isArray(options) ? options : [];
      const selectedIndex = list.findIndex((item) => item.value === value);
      const selected = selectedIndex >= 0 ? list[selectedIndex] : null;
      const menuId = idRef.current + "-menu";
      const optionId = (index) => idRef.current + "-opt-" + index;
      const close = React.useCallback((restoreFocus) => {
        setOpen(false);
        if (restoreFocus && triggerRef.current) {
          try { triggerRef.current.focus(); } catch { /* ignore */ }
        }
      }, []);
      const openMenu = (startIndex) => {
        if (disabled || !triggerRef.current || !list.length) return;
        let rect;
        try { rect = triggerRef.current.getBoundingClientRect(); } catch { return; }
        const vw = window.innerWidth || 0;
        const vh = window.innerHeight || 0;
        const width = Math.min(Math.max(rect.width, 280), Math.max(160, vw - 16));
        const wanted = Math.min(list.length * 26 + 8, 240);
        const below = vh - rect.bottom - 8;
        const above = rect.top - 8;
        const up = below < wanted && above > below;
        const maxHeight = Math.min(240, Math.max(60, up ? above : below));
        setMenuPos({
          left: Math.max(8, Math.min(rect.left, vw - width - 8)) + "px",
          width: width + "px",
          maxHeight: maxHeight + "px",
          ...(up ? { bottom: Math.max(8, vh - rect.top + 4) + "px" } : { top: Math.max(8, rect.bottom + 4) + "px" })
        });
        setActiveIndex(startIndex >= 0 && startIndex < list.length ? startIndex : 0);
        setOpen(true);
      };
      React.useEffect(() => {
        if (!open) return undefined;
        const onDown = (event) => {
          const t = event.target;
          if (triggerRef.current && triggerRef.current.contains(t)) return;
          if (menuRef.current && menuRef.current.contains(t)) return;
          setOpen(false);
        };
        const onKey = (event) => {
          if (event.key === "Escape") {
            event.preventDefault(); event.stopPropagation(); close(true); return;
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault(); event.stopPropagation();
            setActiveIndex((index) => {
              const count = list.length;
              if (!count) return 0;
              const current = index >= 0 && index < count ? index : 0;
              return (current + (event.key === "ArrowDown" ? 1 : -1) + count) % count;
            });
            return;
          }
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault(); event.stopPropagation();
            const item = list[activeIndex];
            if (item) { onChange(item.value); close(true); }
            return;
          }
          if (event.key === "Tab") setOpen(false);
        };
        const onViewport = (event) => {
          if (event && event.type === "scroll" && menuRef.current && menuRef.current.contains(event.target)) return;
          setOpen(false);
        };
        document.addEventListener("mousedown", onDown, true);
        document.addEventListener("keydown", onKey, true);
        window.addEventListener("resize", onViewport);
        window.addEventListener("scroll", onViewport, true);
        return () => {
          document.removeEventListener("mousedown", onDown, true);
          document.removeEventListener("keydown", onKey, true);
          window.removeEventListener("resize", onViewport);
          window.removeEventListener("scroll", onViewport, true);
        };
      }, [open, activeIndex, list, onChange, close]);
      React.useEffect(() => {
        if (!open || !menuRef.current) return;
        const node = menuRef.current.children[activeIndex];
        if (node && typeof node.scrollIntoView === "function") {
          try { node.scrollIntoView({ block: "nearest" }); } catch { /* ignore */ }
        }
      }, [open, activeIndex]);
      const onTriggerKeyDown = (event) => {
        if (disabled) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          if (!open) openMenu(selectedIndex >= 0 ? selectedIndex : (event.key === "ArrowUp" ? list.length - 1 : 0));
        }
      };
      const displayText = selected ? selected.label : (placeholder || "");
      const trigger = h("button", {
        ref: triggerRef, type: "button", className: "dpa-sel-btn", role: "combobox",
        "aria-haspopup": "listbox", "aria-expanded": open,
        "aria-label": (label ? label + "：" : "") + displayText,
        "aria-controls": open ? menuId : undefined,
        "aria-activedescendant": open && activeIndex >= 0 ? optionId(activeIndex) : undefined,
        title: displayText, disabled: !!disabled,
        onClick: () => { if (open) setOpen(false); else openMenu(selectedIndex >= 0 ? selectedIndex : 0); },
        onKeyDown: onTriggerKeyDown
      },
        h("span", { className: "dpa-sel-val" + (selected ? "" : " placeholder") }, displayText),
        h("svg", {
          className: "dpa-sel-chev", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
          strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true"
        }, h("path", { d: "m6 9 6 6 6-6" })));
      const menu = open && menuPos && typeof document !== "undefined"
        && ReactDom && typeof ReactDom.createPortal === "function"
        ? ReactDom.createPortal(
            h("div", {
              ref: menuRef, id: menuId, className: "dpa-sel-menu", role: "listbox", "aria-label": label,
              "data-dpa-layer": "1", style: menuPos
            }, list.map((item, index) => h("button", {
              key: item.value || ("dpa-opt-" + index), id: optionId(index), type: "button", role: "option",
              "aria-selected": item.value === value,
              className: "dpa-sel-opt" + (index === activeIndex ? " active" : ""),
              title: item.title || item.label,
              onMouseEnter: () => setActiveIndex(index),
              onMouseDown: (event) => event.preventDefault(),
              onClick: () => { onChange(item.value); close(true); }
            },
              h("span", { className: "dpa-sel-opt-label" }, item.label),
              h("svg", {
                className: "dpa-sel-check", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
                strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true"
              }, h("path", { d: "M20 6 9 17l-5-5" }))))),
            document.body)
        : null;
      return h(React.Fragment, null, trigger, menu);
    }

    // ---- DSH 输入框动作元素：显示当前会话动作（自动带好），点击可手动改选 / 为已有消息的会话新开动作 ----
    function ComposerActionControl({ sessionId, useWorkspaces }) {
      const [info, setInfo] = React.useState(null);
      const [loadError, setLoadError] = React.useState("");
      const [open, setOpen] = React.useState(false);
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState("");
      const [kind, setKind] = React.useState("execute");
      const [taskCode, setTaskCode] = React.useState("");
      const [docCodes, setDocCodes] = React.useState([]);
      const [inputIds, setInputIds] = React.useState([]);
      const pillRef = React.useRef(null);
      const popRef = React.useRef(null);
      const [menuPos, setMenuPos] = React.useState(null);
      const closeActionPanel = React.useCallback((restoreFocus) => {
        setOpen(false);
        if (restoreFocus && pillRef.current) {
          try { pillRef.current.focus(); } catch { /* ignore */ }
        }
      }, []);
      // 会话所属工作区（宿主工作区列表可能没有 path，仅标题可用）：按 sessionIds 找到工作区名传给反查接口
      let workspaceName = "";
      try {
        const wsSnap = typeof useWorkspaces === "function" ? useWorkspaces((s) => s) : null;
        const items = wsSnap && Array.isArray(wsSnap.items) ? wsSnap.items : [];
        const mine = items.find((w) => w && Array.isArray(w.sessionIds) && w.sessionIds.includes(sessionId));
        workspaceName = (mine && (mine.title || mine.name || "")) || "";
      } catch { workspaceName = ""; }
      const refresh = React.useCallback(() => {
        if (!sessionId) return;
        const cwd = composerSessionDirectory(sessionId);
        rpc("session.action.context", { sessionId, cwd, workspaceName }).then((data) => { setInfo(data); setLoadError(""); })
          .catch((e) => setLoadError(e instanceof Error ? e.message : String(e)));
      }, [sessionId, workspaceName]);
      React.useEffect(() => {
        refresh();
        const timer = setInterval(refresh, 3000);
        return () => clearInterval(timer);
      }, [refresh]);
      React.useEffect(() => {
        if (!open) return undefined;
        const panel = popRef.current;
        if (panel) {
          const target = panel.querySelector(".dpa-sel-btn") || panel.querySelector("button:not(:disabled)");
          if (target && typeof target.focus === "function") {
            try { target.focus({ preventScroll: true }); } catch { try { target.focus(); } catch { /* ignore */ } }
          }
        }
        const onDown = (event) => {
          const t = event.target;
          if (t && typeof t.closest === "function" && t.closest("[data-dpa-layer]")) return;
          if (popRef.current && popRef.current.contains(t)) return;
          if (pillRef.current && pillRef.current.contains(t)) return;
          closeActionPanel(false);
        };
        const onKey = (event) => { if (event.key === "Escape") closeActionPanel(true); };
        const onResize = () => closeActionPanel(false);
        const onFocusIn = (event) => {
          const t = event.target;
          if (popRef.current && popRef.current.contains(t)) return;
          if (pillRef.current && pillRef.current.contains(t)) return;
          if (t && typeof t.closest === "function" && t.closest("[data-dpa-layer]")) return;
          closeActionPanel(false);
        };
        document.addEventListener("mousedown", onDown, true);
        document.addEventListener("keydown", onKey);
        document.addEventListener("focusin", onFocusIn);
        window.addEventListener("resize", onResize);
        return () => {
          document.removeEventListener("mousedown", onDown, true);
          document.removeEventListener("keydown", onKey);
          document.removeEventListener("focusin", onFocusIn);
          window.removeEventListener("resize", onResize);
        };
      }, [open, closeActionPanel]);
      if (!sessionId) return null;
      if (!info && loadError) {
        return h("button", {
          type: "button", className: "dpa-pill", title: loadError, onClick: refresh,
          "aria-label": "动作加载失败，点击重试"
        }, h("span", { className: "dpa-pill-text" }, "动作加载失败（点击重试）"));
      }
      if (!info || !info.located) return null;
      const action = info.action || null;
      const active = Boolean(action && action.state === "active");
      const needsNew = active || (!action && info.hasUserMessage === true);
      const targets = () => {
        if (!action) return "";
        if (action.taskCode) return action.taskCode;
        if (action.reviewCode) return action.reviewCode;
        if (action.kind === "doc" && action.docCodes && action.docCodes.length) {
          return action.docCodes.length <= 3 ? action.docCodes.join("、") : action.docCodes[0] + " 等 " + action.docCodes.length + " 篇";
        }
        if (action.kind === "review-sessions" && action.sessionIds && action.sessionIds.length) return action.sessionIds.length + " 条会话";
        return "";
      };
      const pillText = action
        ? action.label + (targets() ? " · " + targets() : "") + (active ? "" : " · 等输入")
        : "非指定";
      const pillTitle = active
        ? pillText + "（配置已锁定；点击可为新会话选择动作）"
        : action ? pillText + "（点击修改动作）" : "当前为普通会话（未指定动作）；点击选择动作";
      const openEditor = (event) => {
        setError("");
        if (action) {
          setKind(action.kind === "review" && !action.taskCode ? "review-workspace" : action.kind);
          setTaskCode(action.taskCode || "");
          setDocCodes(Array.isArray(action.docCodes) ? action.docCodes.slice() : []);
          setInputIds(Array.isArray(action.sessionIds) ? action.sessionIds.slice() : []);
        } else {
          setKind("none"); setTaskCode(""); setDocCodes([]); setInputIds([]);
        }
        try {
          const rect = event.currentTarget.getBoundingClientRect();
          const vw = window.innerWidth || 0;
          const vh = window.innerHeight || 0;
          const width = Math.min(300, Math.max(0, vw - 16));
          const above = rect.top - 16;
          const below = vh - rect.bottom - 16;
          const openUp = above >= below;
          setMenuPos({
            left: Math.max(8, Math.min(rect.left, Math.max(8, vw - width - 8))),
            ...(openUp
              ? { bottom: Math.max(8, vh - rect.top + 8) }
              : { top: Math.max(8, rect.bottom + 8) }),
            maxHeight: Math.min(440, Math.max(60, openUp ? above : below))
          });
        } catch { setMenuPos(null); }
        setOpen(true);
      };
      const options = info.options || { tasks: [], docs: [], sessions: [] };
      const serverKind = kind === "review-workspace" ? "review" : kind;
      const needTask = ["execute", "review", "review-sessions"].includes(kind);
      const needDocs = kind === "doc";
      const needSessions = kind === "review-sessions";
      const chosenTask = taskCode || (needTask && options.tasks[0] ? options.tasks[0].code : "");
      const taskOptions = options.tasks.map((t) => {
        const text = `${t.code} · ${t.title}`;
        return { value: t.code, label: text, title: text };
      });
      if (needTask && taskCode && !taskOptions.some((item) => item.value === taskCode)) {
        taskOptions.unshift({ value: taskCode, label: taskCode, title: taskCode });
      }
      const canApply = (!needTask || Boolean(chosenTask))
        && (!needDocs || docCodes.length > 0)
        && (!needSessions || inputIds.length > 0);
      const toggle = (list, setList, value) => setList(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
      // 输入框场景只做动作配置：一律等用户输入并点击发送后由 pre-step 激活
      const confirmLabel = needsNew ? "新建会话后输入" : "确定";
      const confirmTitle = needsNew
        ? "为当前工作区新建一个空白会话承接该动作，输入并发送后开始"
        : "把该动作写入当前空白会话，输入并发送后开始";
      const clearAction = () => {
        if (busy) return;
        if (!action) { closeActionPanel(true); return; }
        if (active) { setError("当前会话动作已锁定，不能改为非指定；请直接新建会话"); return; }
        setBusy(true); setError("");
        rpc("session.action.set", {
          projectId: info.project.id, sessionId, cwd: composerSessionDirectory(sessionId), kind: "none"
        }).then(() => {
          refresh();
          closeActionPanel(true);
        }).catch((e) => setError(e instanceof Error ? e.message : String(e)))
          .finally(() => { setBusy(false); refresh(); });
      };
      const apply = () => {
        if (!canApply || busy) return;
        if (serverKind === "none") { clearAction(); return; }
        const payload = {
          projectId: info.project.id, kind: serverKind,
          taskCode: needTask ? chosenTask : "",
          docCodes: needDocs ? docCodes : [],
          sessionIds: needSessions ? inputIds : [],
          startMode: "wait"
        };
        setBusy(true); setError("");
        const call = needsNew
          ? rpc("session.start", payload).then((res) => {
            if (!res || !res.available) throw new Error((res && res.hint) || "无法创建会话");
              closeActionPanel(false);
              try {
                if (hostServices.uiWorkspace && typeof hostServices.uiWorkspace.openSession === "function") hostServices.uiWorkspace.openSession(res.sessionId);
              } catch { /* ignore */ }
              if (res.startError) setError("自动启动失败：" + res.startError);
            })
          : rpc("session.action.set", Object.assign({ sessionId, cwd: composerSessionDirectory(sessionId) }, payload)).then((res) => {
              refresh();
              closeActionPanel(true);
              if (res && res.startError) setError("自动启动失败：" + res.startError);
            });
        Promise.resolve(call).catch((e) => setError(e instanceof Error ? e.message : String(e))).finally(() => { setBusy(false); refresh(); });
      };
      const typeOptions = [
        ["none", "非指定"], ["execute", "执行任务"], ["review", "审核任务"], ["review-workspace", "审核当前改动"],
        ["review-sessions", "按会话记录审核"], ["doc", "文档撰写"], ["docs-init", "初始化文档"],
        ["task", "任务沟通"], ["custom", "通用会话"]
      ];
      const noneKind = serverKind === "none";
      const noteText = noneKind
        ? (active ? "动作已锁定，不能改为非指定" : (action ? "改为非指定，保留会话记录" : "普通会话（未指定动作）"))
        : (needsNew ? "新建会话承接该动作，输入并发送后开始" : "写入当前空白会话，输入并发送后开始");
      const noteTitle = noneKind
        ? (active ? "当前会话动作已锁定，不能改为非指定；请直接新建会话" : (action ? "改为非指定后保留该会话记录，不再注入动作流程" : "当前为普通会话，未指定动作"))
        : (needsNew ? "将为当前工作区新建一个空白会话承接该动作，输入并发送后启动" : "配置写入当前空白会话，由你输入并点击发送后启动并锁定");
      const panelStyle = menuPos
        ? Object.assign(
            { left: menuPos.left + "px", maxHeight: menuPos.maxHeight + "px" },
            menuPos.top != null ? { top: menuPos.top + "px" } : { bottom: menuPos.bottom + "px" })
        : undefined;
      const panel = h("div", {
        ref: popRef, className: "dpa-pop", role: "dialog", "aria-label": "项目动作",
        style: panelStyle
      },
        h("div", { className: "dpa-head" },
          h("strong", { className: "dpa-title", title: `${info.project.code} · ${info.project.name}` }, `${info.project.code} · ${info.project.name}`),
          h("button", { type: "button", className: "dpa-x", title: "关闭", "aria-label": "关闭", onClick: () => closeActionPanel(true) }, "×")),
        h("div", {
          className: "dpa-note",
          title: noteTitle
        }, noteText),
        h("div", { className: "dpa-row" },
          h("span", { className: "dpa-row-label" }, "动作类型"),
          h(ComposerActionSelect, {
            value: kind, label: "动作类型", options: typeOptions.map(([value, label]) => ({ value, label })),
            onChange: (next) => { setKind(next); setError(""); }, disabled: busy
          })),
        needTask ? h("div", { className: "dpa-row" },
          h("span", { className: "dpa-row-label" }, "任务"),
          h(ComposerActionSelect, {
            value: chosenTask, label: "任务", placeholder: "请选择任务",
            options: taskOptions,
            onChange: (next) => setTaskCode(next), disabled: busy
          })) : null,
        needDocs ? h("div", { className: "dpa-field" }, h("span", null, `文档（已选 ${docCodes.length}）`),
          h("div", { className: "dpa-checks" }, options.docs.map((d) => h("label", { key: d.code, className: "dpa-check", title: `${d.code} · ${d.title}` },
            h("input", { type: "checkbox", checked: docCodes.includes(d.code), onChange: () => toggle(docCodes, setDocCodes, d.code) }),
            h("span", { className: "dpa-check-text" }, `${d.code} · ${d.title}`))))) : null,
        needSessions ? h("div", { className: "dpa-field" }, h("span", null, `审核依据会话（已选 ${inputIds.length}）`),
          h("div", { className: "dpa-checks" }, options.sessions.length
            ? options.sessions.map((s) => {
                const text = `${s.title} · ${String(s.sessionId).slice(0, 12)}…`;
                return h("label", { key: s.sessionId, className: "dpa-check", title: text },
                h("input", { type: "checkbox", checked: inputIds.includes(s.sessionId), onChange: () => toggle(inputIds, setInputIds, s.sessionId) }),
                h("span", { className: "dpa-check-text" }, text));
              })
            : h("span", { className: "dpa-note", style: { margin: 0, padding: "2px 3px" } }, "暂无其他会话记录"))) : null,
        error ? h("div", { className: "dpa-err", style: { marginTop: "6px", maxWidth: "none", whiteSpace: "normal", overflowWrap: "anywhere" } }, error) : null,
        noneKind
          ? h("div", { className: "dpa-modes" },
              h("button", {
                type: "button", className: "dpa-mode primary",
                disabled: busy || (active && action),
                onClick: () => { if (action && !active) clearAction(); else closeActionPanel(true); }
              }, active && action ? "动作已锁定" : (action ? "改为非指定" : "确定")))
          : h("div", { className: "dpa-modes" },
              h("button", {
                type: "button", className: "dpa-mode primary",
                disabled: !canApply || busy, title: confirmTitle,
                onClick: apply
              }, confirmLabel)));
      return h(React.Fragment, null,
        h("button", {
          ref: pillRef, type: "button", className: "dpa-pill",
          onClick: (event) => { if (open) { closeActionPanel(true); return; } openEditor(event); },
          title: pillTitle,
          "aria-label": pillText, "aria-expanded": open
        }, h("span", { className: "dpa-pill-text" }, pillText)),
        error ? h("span", { className: "dpa-err", title: error }, error) : null,
        open && ReactDom && typeof ReactDom.createPortal === "function" && typeof document !== "undefined"
          ? ReactDom.createPortal(panel, document.body) : null);
    }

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

      // 输入框工具行：项目工作台动作 pill（自动带好的当前动作 + 点击打开手动选择器）
      try {
        ctx.slots.inject("conversation.input.left", () => ctx.slots.register({
          name: "conversation.input.left",
          id: "dsh-project-sync:action",
          order: -20,
          label: () => "项目工作台动作"
        }, ComposerActionControl));
      } catch (error) {
        console.warn("[dsh-project-sync] composer action control skipped:", error instanceof Error ? error.message : error);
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
