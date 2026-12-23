(// 静态加载和工具栏共用同一份脚本。只在扩展的隔离环境注册一次导航监听。
function watchOrders(installAssistant) {
  'use strict';
  if (self!==top || location.origin!=='https://erp.westmonth.com') return;
  const key=Symbol.for('wm-ship-helper-2026.watchOrders');
  if (globalThis[key]) {
    // 工具栏可以重新打开手动关闭的助手，不再注册第二套监听。
    globalThis[key]();
    return;
  }
  let onOrders=false, closed=false, suspended=false, panel=null;
  const extensionId=globalThis.chrome?.runtime?.id;
  function release() {
    panel?.dispatchEvent(new Event('wm-release-panel'));
    panel=null;
  }
  function sync(reopen=false) {
    if (suspended) return;
    // 扩展重新加载后，不让失效的旧脚本再接管页面。
    if (extensionId && globalThis.chrome?.runtime?.id!==extensionId) {
      clearInterval(watch);
      return;
    }
    const next=/^\/erp\/home\/order\/?$/.test(location.pathname);
    if (!next) {
      if (onOrders) release();
      onOrders=false;
      return;
    }
    if (!onOrders || reopen) closed=false;
    onOrders=true;
    if (closed || !document.body || (!reopen && panel?.isConnected)) return;
    // ERP 首屏重绘可能移除刚插入的助手。丢弃已脱离页面的任务，不重放。
    if (panel && !panel.isConnected) release();
    installAssistant(false,()=>{closed=true; panel=null;});
    panel=document.getElementById('wm-ship-helper-2026');
  }
  const changed=()=>sync();
  globalThis[key]=()=>sync(true);
  window.addEventListener('popstate',changed);
  window.addEventListener('pagehide',()=>{suspended=true; onOrders=false; panel=null;});
  window.addEventListener('pageshow',()=>{suspended=false; changed();});
  window.navigation?.addEventListener?.('currententrychange',changed);
  // 个别菜单跳转没有导航事件。只核对地址及收起栏是否仍在，不刷页面、不查订单。
  const watch=setInterval(changed,650);
  changed();
}
)(// 西之月订单助手。仅操作启动任务的订单页，不读取账号令牌或调用后台接口。
function installAssistant(demo,onDismiss) {
  'use strict';
  const url = () => location.origin === 'https://erp.westmonth.com' &&
    /^\/erp\/home\/order\/?$/.test(location.pathname);
  const ROOT = 'wm-ship-helper-2026', KEY = ROOT + '-pending', VERSION='1.6.9';
  if (!demo && (!url() || self !== top)) {
    alert('请先在 Edge 打开西之月 ERP 的订单管理页，再从扩展中点击发货助手。');
    return;
  }
  const previous = document.getElementById(ROOT);
  // Edge 重新加载解压扩展后，旧面板的 DOM 可能还在，事件监听器却已失效。
  // 只接替空闲旧版。保留运行记录，绝不沿用预检或已填写的确认。
  let historyRows=[];
  if (previous) {
    const prior=previous.shadowRoot;
    const title=prior?.getElementById('name')?.textContent.trim()||'';
    const priorVersion=title.match(/^西之月\s*·\s*发货助手\s+(\d+\.\d+\.\d+)$/)?.[1];
    const old=priorVersion?.split('.').map(Number), current=VERSION.split('.').map(Number);
    const delta=old?.map((v,i)=>v-current[i]).find(n=>n!==0)??0;
    const isIdle=()=>prior?.getElementById('dismiss')?.disabled===false &&
      prior?.getElementById('stop')?.disabled===true;
    if (demo || !priorVersion || delta>0 || !isIdle()) {
      previous.dispatchEvent(new Event('wm-show'));
      return;
    }
    if (!delta) {
      const ping=new Event('wm-show',{cancelable:true});
      previous.dispatchEvent(ping);
      if (ping.defaultPrevented || !isIdle()) return;
    }
    historyRows=Array.from(prior.querySelectorAll('#log > li')).slice(-80)
      .map(row=>({text:row.textContent.slice(0,600),incident:row.hasAttribute('data-incident'),bad:row.classList.contains('bad')}));
    previous.dispatchEvent(new Event('wm-release-panel'));
    if (previous.isConnected) {
      if (!isIdle()) return;
      previous.remove();
    }
    if (document.getElementById(ROOT)) return;
  }
  const A = '未申请运单号', B = '运单号申请中', C = '待提交采购', stages = [A,B,C];
  const labels = { [A]:'批量申请运单号', [B]:'下载平台面单', [C]:'批量采购' };
  const host = document.createElement('div');
  host.id = ROOT;
  document.body.append(host);
  const ui = host.attachShadow({mode:'open'});
  ui.innerHTML="<style>\n:host{all:initial;display:block;position:fixed;right:18px;bottom:20px;width:max-content;z-index:2147483600;font:13px/1.55 \"Microsoft YaHei UI\",\"PingFang SC\",sans-serif;color:#182940;letter-spacing:0}\n*{box-sizing:border-box}section{display:flex;flex-direction:column;max-height:calc(var(--wm-view-h,100vh) - 16px);border-radius:16px;background:white;border:1px solid #cbd9e0;box-shadow:0 12px 50px #14284430;overflow:hidden}\nheader{display:flex;align-items:center;background:#122f40;color:white;gap:8px;padding:11px 12px;flex:none;white-space:nowrap;cursor:grab;touch-action:none;user-select:none}\nheader.moving{cursor:grabbing;background:#174559}header:focus-visible{outline:2px solid #6ae0c9;outline-offset:-4px;border-radius:14px}\nb{font-size:15px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}header i{flex:none;width:12px;height:18px;background:radial-gradient(circle,#81e6d6 1.6px,transparent 1.9px) 0 0/6px 6px}header small{color:#bef3e6}\nbutton,select{cursor:pointer;font:inherit;border:0;border-radius:7px}button{background:#e9eff4;color:#1e4059;font-weight:600;padding:8px 11px}button:hover:enabled{filter:brightness(.93)}button:disabled{cursor:default;opacity:.46}\nheader button,#logs{color:inherit;padding:2px;background:none;font-size:12px;font-weight:400}\nheader.compact{height:46px;padding:7px 10px;gap:6px}\nheader.compact button{flex:none;min-height:28px}\nheader.compact button:focus-visible{outline:2px solid #fff;outline-offset:1px}\n#compactState{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}\n#compactState[data-tone=ok]{color:#90eed5}\n#compactState[data-tone=bad]{color:#ffcf99}\n#compactStart,#compactStop{padding:4px 10px;font-weight:700;font-size:13px}\n#compactStart{background:#91ecd3;color:#083b38}\n#compactStop{background:#ffe2db;color:#942a25}\n#elapsed{font-variant-numeric:tabular-nums}\n#elapsed:empty{display:none}\n@media(max-width:310px){header.compact{gap:4px;padding-inline:7px}header.compact #elapsed{display:none}}\n#body{padding:15px;min-height:0;overflow:auto;overscroll-behavior:contain}\n@media(max-width:340px){header{padding:9px 8px;gap:5px}b{font-size:13px}#body{padding:10px}.row{flex-wrap:wrap}}\n[hidden]{display:none!important}article{color:#475f72;overflow-wrap:anywhere}\n.counts{display:flex;gap:6px;margin:11px 0 13px}.counts div{flex:1;padding:8px 2px;background:#eff5f8;text-align:center;border-radius:8px;font-size:12px;color:#516775}.counts strong{display:block;color:#122f40;font:600 23px/1.3 'Segoe UI',sans-serif}\n#status{background:#edf5fa;padding:9px 10px;border-radius:7px;color:#134d73;overflow-wrap:anywhere}\n#progress{margin:7px 0 11px;font-size:12px;color:#516775}\n.row{display:flex;align-items:center;gap:7px;margin:7px 0}#preview,#run{flex:1}#preview{color:#09675f;background:#dbf4ee}#run{background:#00776b;color:#fff;width:100%;font-size:14px;padding:10px 0}#stop{background:#ffede9;color:#ac3837}\nselect{color:#2d4d62;background:#edf2f6;padding:4px}label,.row span{font-size:12px;color:#527084}.row span{flex:1}\ndetails{border-top:1px solid #e3e9ed;margin-top:12px;padding-top:8px}\nsummary{font-size:12px;color:#506779;cursor:pointer}ul{margin:6px 0;max-height:108px;overflow:auto;padding:0;list-style:none;color:#465c6b;font-size:12px;line-height:1.7}li{overflow-wrap:anywhere}#logs{color:#17696a}\n#status.ok{background:#e3f6ed}.ok,#status.ok{color:#066356}#status.bad,#notice:not(:empty){background:#fff0e9;color:#963917}#notice:not(:empty){margin:8px 0;padding:9px;border-radius:6px}.bad{color:#a23624}#clear{width:100%;background:#fff6e6;border:1px solid #d79c50;color:#83420c;padding:9px}footer{font-size:11px;color:#726044;margin-top:7px}\n#resumeNow,#auto,#autoRecovery,#resumeApprove{width:100%;padding:10px 7px;color:white;background:#006e65;margin-bottom:7px;font-size:14px}\n#resume{width:100%;margin-bottom:7px;color:#09675f;background:#dbf4ee}\n#resumeBox{border:1px solid #9ecac5;border-radius:9px;padding:10px;background:#f5fbfa;margin:9px 0}\n#resumeSum{font-size:16px;font-weight:700;color:#065e56}\n#resumeIds{max-height:96px;overflow:auto;word-break:break-all;white-space:pre-line;font-variant-numeric:tabular-nums}\n#resumeCount{width:66px;padding:5px;margin-left:6px;font:inherit;border:1px solid #80a5a4;border-radius:5px}\n#resumeHint{font-size:12px;color:#884020;margin:7px 0}\n#resumeCancel{width:100%}\n#setupHint:not(:empty){margin:0 0 10px;padding:9px;border-radius:7px;background:#fff4df;color:#814301;overflow-wrap:anywhere}\n:host{pointer-events:none}\n#edgeTab,section{pointer-events:auto}\nsection{width:min(330px,calc(var(--wm-view-w,100vw) - 16px))}\n#shell[data-view=tab] section{display:none}\n/* 小条与图标等高，原图标处只放拖动手柄，避免鼠标停留时按钮移到指针下。 */\n#shell[data-view=peek] section{border-radius:13px}\n#shell[data-view=peek] header{height:50px}\n#shell[data-view=peek] header i{margin-inline:10px}\n#shell[data-view=peek]:not([data-left]) header i{order:1}\n#edgeTab{position:relative;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:2px;width:46px;height:52px;flex:none;padding:0;border:1px solid #315765;border-radius:13px;background:#122f40;color:#e6fff9;box-shadow:0 3px 12px #112b3c33;font-size:11px;font-weight:600;line-height:15px;touch-action:manipulation;user-select:none}\n#edgeTab svg{width:21px;height:21px;color:#96ead5;pointer-events:none}\n#edgeTab::after{content:\"\";position:absolute;right:4px;top:4px;width:6px;height:6px;border-radius:50%;background:#94b5c1}\n#edgeTab[data-tone=busy]::after{background:#61ceff}\n#edgeTab[data-tone=ok]::after{background:#68efbb}\n#edgeTab[data-tone=bad]::after{background:#ffaf67}\n#edgeTab[data-tone=bad]{color:#ffcf99;border-color:#db965a}\n#edgeTab:hover,#edgeTab:focus-visible{background:#16505a}\n#edgeTab:focus-visible{outline:2px solid #087768;outline-offset:2px}\n#edgeLabel{max-width:42px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none}\n</style>\n<div id=\"shell\" data-view=\"tab\">\n<section>\n<header id=\"grip\" tabindex=\"0\" title=\"拖动标题栏移动助手，双击回到右下角\" aria-label=\"发货助手，拖动或按方向键移动，双击或按 Home 键回到右下角\">\n  <i aria-hidden=\"true\"></i><b id=\"name\">西之月 · 发货助手</b>\n  <button id=\"compactStop\" hidden disabled title=\"立即停止后续操作\">停止</button>\n  <span id=\"compactState\" role=\"status\" aria-live=\"polite\" hidden></span>\n  <small id=\"elapsed\"></small>\n  <button id=\"compactStart\" hidden disabled aria-describedby=\"risk\">一键发货</button>\n  <button id=\"fold\" aria-expanded=\"false\" aria-controls=\"body\" title=\"展开并回到原位置\">展开</button>\n  <button id=\"dismiss\" title=\"关闭助手\" aria-label=\"关闭助手\">✕</button>\n</header>\n<div id=\"body\" hidden>\n<div id=\"setupHint\" role=\"status\"></div>\n<article id=\"scope\">按当前店铺、日期等筛选处理待采购订单</article>\n<div class=\"counts\"><div><strong id=\"n0\">–</strong>未申请运单</div><div><strong id=\"n1\">–</strong>运单申请中</div><div><strong id=\"n2\">–</strong>待提交采购</div></div>\n<div role=\"status\" aria-live=\"polite\" id=\"status\">请核对当前店铺和日期。一键发货会自动确认采购。</div>\n<div id=\"progress\">启动后可切换标签页。请保留本页，不要刷新或关闭。</div>\n<div class=\"row\"><span>基础等待时间 · 大批自动延长</span><select id=\"timeout\" aria-label=\"基础等待时间\"><option value=\"2\">2 分钟</option><option value=\"5\" selected>5 分钟</option><option value=\"10\">10 分钟</option><option value=\"20\">20 分钟</option><option value=\"30\">30 分钟</option></select></div>\n<div class=\"row\"><button id=\"preview\">预检订单</button><button id=\"stop\" disabled>立即停止</button></div>\n<button id=\"auto\" hidden disabled>一键预检并自动确认</button>\n<button id=\"run\" hidden disabled>启动并自动确认</button>\n<div id=\"notice\"></div>\n<button id=\"resumeNow\" hidden disabled>核对并确认本页全部订单</button>\n<button id=\"resume\" hidden>仅核对本页单号和金额</button>\n<div id=\"resumeBox\" hidden>\n<div id=\"resumeSum\"></div>\n<div>本页平台单号</div><div id=\"resumeIds\"></div>\n<div id=\"resumeHint\" role=\"status\"></div>\n<label>本次要确认几单<input id=\"resumeCount\" type=\"text\" inputmode=\"numeric\" autocomplete=\"off\" placeholder=\"单数\"></label>\n<button id=\"resumeApprove\" disabled>确认本页全部订单</button>\n<button id=\"resumeCancel\">返回助手，不确认</button>\n</div>\n<button id=\"autoRecovery\" hidden disabled>我已核查 ERP，预检并自动确认</button>\n<button id=\"clear\" hidden>我已核查 ERP，仅重新预检</button>\n<footer id=\"risk\">启动后会申请运单、下载面单并确认采购，可能产生费用。不会点击付款。</footer>\n<details open><summary>运行记录</summary><ul id=\"log\"></ul><button id=\"logs\">保存记录</button></details>\n</div></section>\n<button type=\"button\" id=\"edgeTab\" aria-label=\"发货助手，悬停或点击显示快捷栏\" aria-controls=\"grip\" aria-expanded=\"false\">\n  <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\">\n    <path d=\"M3 16H2V5h12v11H8m6-8h4l4 5v3h-2m-6 0h2m-2-3h8\"/><circle cx=\"5.5\" cy=\"17\" r=\"2.3\"/><circle cx=\"18\" cy=\"17\" r=\"2.3\"/>\n  </svg>\n  <span id=\"edgeLabel\">发货</span>\n</button>\n</div>\n";
  const $ = id => ui.getElementById(id);
  $('name').textContent+=' '+VERSION;
  // 有时工具栏已经读到了新文件，但浏览器还按旧版清单分配权限。
  const installed=!demo && globalThis.chrome?.runtime?.getManifest?.();
  if (installed && (installed.version!==VERSION || !installed.content_scripts?.some(
    script=>script.matches?.includes('https://erp.westmonth.com/*') && script.js?.includes('assistant.js')))) {
    $('setupHint').textContent='Edge 加载的扩展版本为 '+installed.version+'，当前文件为 '+VERSION+
      '。请等任务结束后打开 edge://extensions/，在“西之月发货助手”卡片上点“重新加载”，让订单页可以自动显示助手。';
  }
  for (const entry of historyRows) {
    const row=document.createElement('li');
    row.textContent=entry.text;
    if (entry.incident) row.dataset.incident='1';
    if (entry.bad) row.className='bad';
    $('log').append(row);
  }
  if (demo) {
    $('name').textContent='离线演练 · 发货助手';
    $('risk').textContent='这里只会操作虚构订单，不联网、不采购。';
  }
  const all = (selector, parent=document) => Array.from(parent.querySelectorAll(selector));
  const rect = el => el.getBoundingClientRect();
  const txt = el => (el?.textContent || '').replace(/[\s\u200b\ufeff]/g, '');
  const show = el => {
    if (!el || !el.isConnected || !el.getClientRects().length ||
        el.closest('[hidden],[aria-hidden="true"],[inert]')) return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
  };
  const visible = (s,p) => all(s,p).filter(show);
  // 列表和分页可能由独立组件渲染。仅探查订单页公开的显示层，排除助手自身。
  // 每个任务片段缓存一次，切换列表或翻页后重新查找。
  let roots=null;
  function listRoots() {
    if (!roots) {
      roots=[document];
      for (const root of roots) {
        for (const node of root.querySelectorAll('*')) {
          if (node!==host && node.shadowRoot && !node.closest('dialog,[role=dialog],.el-dialog'))
            roots.push(node.shadowRoot);
        }
      }
      queueMicrotask(()=>{roots=null;});
    }
    return roots;
  }
  function nodes(selector,parent=document) {
    return parent===document?listRoots().flatMap(r=>all(selector,r)):all(selector,parent);
  }
  // aria-hidden 也用于避免读屏器重复朗读可见数字。它不能单独决定表格是否可见。
  function painted(el) {
    if (!el?.isConnected || el.closest('[hidden],[inert]') || !el.getClientRects().length) return false;
    const b=rect(el);
    if (!b.width || !b.height) return false;
    const st=getComputedStyle(el);
    return st.display!=='none' && st.visibility!=='hidden' && st.visibility!=='collapse' && st.opacity!=='0';
  }
  const displayed=(s,p)=>nodes(s,p).filter(e=>!e.closest(dialogCSS) && painted(e));
  const fail = msg => { throw Error(msg); };
  function one(items, what) {
    if (items.length>1) fail('同时找到多个“'+what+'”，已停止以免点错。');
    return items[0];
  }
  const disabled = e => !e || !!e.closest(':disabled,.is-disabled,.is-loading,[aria-disabled="true"]');
  const dialogCSS = '.el-message-box,.el-dialog,.el-drawer,[role="dialog"],[role="alertdialog"],.ant-modal-content,.el-popconfirm';
  const spinnerCSS = '.el-loading-mask,.el-loading-spinner,.el-icon.is-loading,.el-progress,.ant-spin-spinning,[role=progressbar],[aria-busy=true],.loading-spinner,.spinner,.loading-icon,svg.is-loading';
  const hasSpinner=d=>d.matches(spinnerCSS) || visible(spinnerCSS,d).some(onScreen);
  const dialogText = e => (e.innerText??e.textContent??'').replace(/[\s\u200b\ufeff]/g,'');
  function onScreen(el) {
    if (!show(el) || !painted(el)) return false;
    const r=rect(el);
    if (r.right<=0 || r.bottom<=0 || r.left>=innerWidth || r.top>=innerHeight) return false;
    for (let p=el.parentElement;p && p!==document.body;p=p.parentElement) {
      if (getComputedStyle(p).opacity==='0') return false;
    }
    return true;
  }
  function dialogs() {
    // Element Plus 的抽屉、对话框外壳和过渡占位可能同时留在 DOM。
    // 只合并包装同一内容的父层。有独立按钮的其他弹窗仍须核对。
    const layers=visible(dialogCSS).filter(d=>onScreen(d) && (dialogText(d) ||
      d.getAttribute('aria-label') || d.matches('[role=alertdialog]') ||
      d.querySelector('button,a,input,select,iframe,canvas,img,video,[role=button]') || hasSpinner(d)));
    return layers.filter(d=>{
      const nested=layers.filter(o=>o!==d && d.contains(o));
      return !nested.length || visible('button,[role=button],a.el-button',d)
        .some(b=>!nested.some(o=>o.contains(b)) && txt(b));
    });
  }
  const busy = () => nodes('.el-loading-mask,.el-loading-spinner,.v-loading,.ant-spin-spinning,[aria-busy="true"],.el-button.is-loading').some(painted);
  function button(label, parent=document) {
    return one(visible('button,[role=button],a.el-button',parent)
      .filter(e=>txt(e)===label && (parent!==document || !e.closest(dialogCSS))),label);
  }
  function requireButton(label, parent) {
    const b = button(label,parent);
    if (disabled(b)) fail('找不到可用的“'+label+'”按钮。请检查筛选和登录状态。');
    return b;
  }
  // 只在筛选区匹配完整状态文字，避免点到表格行内的同名物流状态。
  let statusWords;
  function tab(name) {
    const search = button('搜索');
    if (!search) return;
    const re = new RegExp('^'+name+'(?:[（(]?[0-9,]+[）)]?)?$');
    if (!statusWords) {
      statusWords=[];
      queueMicrotask(()=>{statusWords=null;});
      for (const e of document.querySelectorAll('div,span,li,a,button,label,p,strong,b,em,[role=tab]')) {
        if (e===search) break;
        if (e.childElementCount>=9 || !(e.compareDocumentPosition(search)&4)) continue;
        const value=txt(e);
        if (value.length<=45 && value && !e.closest('table,thead,tbody,.el-dialog,.el-popper')) statusWords.push({e,value});
      }
    }
    const matches=statusWords.filter(({e,value})=>re.test(value) && show(e)).map(o=>o.e);
    return one(matches.filter(e=>!matches.some(o=>o!==e && o.contains(e))),name);
  }
  // 名称及计数的外层只用于读数。点文字本身，让点击向按钮或标签父级冒泡。
  function tapStatus(name) {
    const group=tab(name);
    if (!group) fail('没有找到筛选项“'+name+'”。');
    const textNodes=document.createTreeWalker(group,NodeFilter.SHOW_TEXT);
    const targets=[];
    while (textNodes.nextNode()) {
      const n=textNodes.currentNode, el=n.parentElement;
      const value=n.data.replace(/[\s\u200b\ufeff]/g,'');
      if (!value.startsWith(name) || !/^[0-9,()（）]*$/.test(value.slice(name.length)) || !show(el)) continue;
      if (!el.closest('input,textarea,select,[contenteditable=true]')) targets.push(el);
    }
    const target=one([...new Set(targets)],name+'文字') ||
      one(all('*',group).filter(e=>txt(e)===name && show(e) && !all('*',e).some(c=>txt(c)===name)),name+'标签');
    if (!target || disabled(group)) fail('“'+name+'”文字不可操作，请手动选择后再预检。');
    tap(target);
  }
  function active(t) {
    if (!t) return false;
    return [t,...all('span,div,a,button,label',t)].some(e=>{
      if (!/[一-龥a-z]/i.test(txt(e))) return false;
      if (e.matches('[aria-selected=true],[aria-pressed=true],[aria-current=true],.is-checked')) return true;
      if (/(^|[\s_-])(active|selected|checked|current|on|act)($|[\s_-])/i.test(e.className)) return true;
      const rgb=getComputedStyle(e).backgroundColor.match(/[\d.]+/g)?.map(Number);
      return rgb && rgb[2]-rgb[0]>55 && rgb[2]>145 && (rgb[3]??1)>.45;
    });
  }
  function isStage(s) {
    const chosen=tab(s);
    if (!chosen || stages.some(x=>x!==s && active(tab(x)))) return false;
    // 状态组件有时没有 active 类，可由这个分类独有的操作栏辅助核对。
    return active(chosen) || (!!button(labels[s]) && stages.every(x=>x===s || !button(labels[x])));
  }
  function failureCount(s) {
    const label=s===C?'采购失败':'运单号申请失败';
    const tag=tab(label);
    if (tag) return Number(txt(tag).replace(/\D/g,'') || 0);
    return null;
  }
  function filters() {
    const end = requireButton('搜索');
    const start = tab(C) || tab('待采购');
    const values = [];
    for (const e of all('input:not([type=hidden]),textarea,select,.el-tag,.el-select__selected-item,.el-select__tags,.el-radio-button.is-active,.el-check-tag.is-checked')) {
      if (!(e.compareDocumentPosition(end)&4) || (start && !(start.compareDocumentPosition(e)&4)) ||
          e.closest(dialogCSS+',.el-popper') || !show(e)) continue;
      const value=e.matches('input,textarea,select')?e.value.trim():txt(e);
      if ((!value && !e.checked) || (value==='订单状态' && e.matches('.el-select__selected-item,.el-select__placeholder'))) continue;
      values.push([e.placeholder||'',value,!!e.checked]);
    }
    // 包含平台选择与选中的店铺标签，不读取订单表格、地址等字段。
    const platform=all('span,div,label').filter(e=>e.childElementCount<3 && /^(Tiktok|TikTok|拼多多\(DS\)|1688\(DS\)|抖音\(DS\)|淘宝\(DS\))$/.test(txt(e)) &&
      (e.compareDocumentPosition(end)&4) && (!start || (start.compareDocumentPosition(e)&4)) && show(e) && active(e)).map(txt);
    return JSON.stringify([values,platform]);
  }
  function pagination() {
    let p=one(displayed('.el-pagination,.ant-pagination'),'分页栏') || document;
    const compact=str=>(str||'').normalize('NFKC').replace(/[\s,\u200b-\u200f\u2060\ufeff]/g,'');
    const rendered=el=>compact(el?.innerText||el?.textContent);
    let t=one(displayed('.el-pagination__total,.ant-pagination-total-text',p),'列表总数');
    if (!t) {
      const found=nodes('span,div,p,li,small,strong,label,footer',p)
        .filter(e=>e.childElementCount<10 && /^共[\d,]+条$/.test(txt(e)) && painted(e) && !e.closest(dialogCSS));
      t=one(found.filter(e=>!found.some(o=>o!==e && e.contains(o))),'列表总数');
    }
    if (p===document && t) p=t.closest('nav,footer,[class*=pagination],[class*=pager]')||t.parentElement||document;
    let amount;
    if (t) {
      const digits=rendered(t).match(/[0-9]+/g);
      if (digits?.length===1 && digits[0].length<=9) amount=Number(digits[0]);
    }
    if (amount===undefined && p!==document) {
      const candidates=Array.from(rendered(p).matchAll(/共(?:计)?[:：]?(\d{1,9})(?:条|笔|单|个)/g));
      if(candidates.length===1) amount=Number(candidates[0][1]);
    }
    // 西之月把“共 N 条”单独放在翻页器旁边。仅采信唯一的可见总数，
    // 保留原翻页器来读取每页条数和页码，避免把每页条数当成总数。
    if (amount===undefined && p!==document) {
      const outside=nodes('span,div,p,li,small,strong,label,footer,b,em,section')
        .filter(e=>e.childElementCount<10 && /^共[\d,]+条$/.test(txt(e)) && !e.closest(dialogCSS) && painted(e));
      const sums=outside.filter(e=>!outside.some(o=>o!==e && e.contains(o))).map(e=>Number(compact(txt(e)).slice(1,-1)));
      // 也检查父节点的直接文本，避免忽略互相冲突的总数。
      for (let el=p.parentElement;el;el=el.parentElement) {
        for (const n of el.childNodes) {
          if (n.nodeType!==3) continue;
          const m=compact(n.data).match(/^共(\d{1,9})条$/);
          if (m && painted(el)) sums.push(Number(m[1]));
        }
      }
      amount=one(sums,'列表总数');
    }
    if (amount===undefined) return;
    const size=rendered(p).match(/(\d+)条\/页/);
    const cur=displayed('.el-pager .is-active,.el-pager .active,[aria-current=page],.ant-pagination-item-active',p)[0];
    const next=displayed('.btn-next,[aria-label=下一页],.ant-pagination-next',p)[0];
    const total=amount,page=Number(txt(cur).match(/\d+/)?.[0]||1);
    const limit=Number(size?.[1] || displayed('.el-pagination__sizes input',p)[0]?.value.match(/\d+/)?.[0] || 0);
    if (!limit && total && !disabled(next)) fail('无法读取每页数量，请选择 200 条/页再预检。');
    const count=limit?Math.min(limit,Math.max(0,total-(page-1)*limit)):total;
    return {total,page,next,limit,count,more:!!limit && page*limit<total};
  }
  let running=false, submitting=false, stopped=false, plan=null, snapshot='', phase='', task='', since=0, timer;
  let pending=null, warnings=new Set(), observedError='', lookupUntil=0;
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const seconds=()=>Math.floor((Date.now()-since)/1000);
  const note=(s,type='')=>{
    const l=document.createElement('li');
    l.textContent=new Date().toTimeString().slice(0,8)+'  '+s;
    l.className=type; $('log').append(l);
    // 保留首次中断前的操作和诊断，避免重试记录把根因挤出导出文件。
    while ($('log').children.length>80) $('log').querySelector('li:not([data-incident])').remove();
    $('log').scrollTop=$('log').scrollHeight;
  };
  function status(s,kind='') {
    phase=s; $('status').textContent=s; $('status').className=kind;
  }
  function marker() {
    if (demo) return pending;
    try { return JSON.parse(localStorage.getItem(KEY)); }
    catch {fail('无法读取本地中断记录，请检查浏览器存储设置。');}
  }
  // 前批尚未入账时，下一步也要保留前批待核数量。完整单号只保存在本次运行的内存里。
  function saveMarker(action,count,{held=false,partial=false,prior=pending?.held?pending.count:pending?.prior}={}) {
    if (action) warnings=new Set(alerts());
    pending=action?{action,count,time:new Date().toLocaleString()}:null;
    if (pending && held) pending.held=true;
    else if (pending && prior) pending.prior=prior;
    if (pending && partial) pending.partial=true;
    if (!demo) {
      if (pending) localStorage.setItem(KEY,JSON.stringify(pending));
      else localStorage.removeItem(KEY);
    }
  }
  function keepUnverified(n) {
    if (n) saveMarker('确认订单',n,{held:true});
    else saveMarker(null);
  }
  function ownRecord() {
    if (JSON.stringify(marker())!==JSON.stringify(pending))
      fail('操作记录已变化，不覆盖其他窗口的中断。');
  }
  function check() {
    if (stopped || !host.isConnected) fail('已停止。已发出的请求不会撤销。');
    if (lookupUntil && Date.now()>=lookupUntil) fail('本轮只读核对已到时，已停止查询。请查 ERP 订单日志，勿重复提交。');
    if (!demo && (!url() || self!==top)) fail('已离开订单页，请返回并核实当前进度。');
    if (pending) {
      if (submitting) ownRecord();
      readAlerts();
    }
    if (observedError) fail(observedError);
  }
  function safe(s,allowDialog=false) {
    check();
    if (busy() || (!allowDialog && dialogs().length)) fail('页面正在加载或有其他弹窗，已停止。');
    if (snapshot && filters()!==snapshot) fail('筛选条件已变动，请重新预检。');
    if (s && (!isStage(s) || !button(labels[s]))) fail('当前状态不再是“'+s+'”。');
  }
  function tap(el) {
    check();
    if (!show(el) || disabled(el)) fail('目标控件已被替换或禁用，未继续操作。');
    statusWords=null;
    el.click();
    statusWords=null;
  }
  const limitMs=()=>Number($('timeout').value)*60000;
  const orderWait=n=>limitMs()+Math.max(0,(Number(n)||1)-1)*3500;
  function progressValue() {
    let count=0;
    for (const d of dialogs()) {
      if (!hasSpinner(d)) continue;
      const x=dialogText(d);
      for (const m of x.matchAll(/(?:已完成|已处理|已提交|已确认|成功|进度)[：:]?(\d{1,5})(?!\d)|(\d{1,3})[%％]/g))
        count=Math.max(count,Number(m[1]||m[2]));
      for (const el of all('[role=progressbar][aria-valuenow]',d))
        count=Math.max(count,Number(el.getAttribute('aria-valuenow'))||0);
    }
    return count;
  }
  async function until(what,probe,stable=0,limit=limitMs(),progress=false) {
    status(what);
    let start=Date.now(), best=0;
    let tick=0, last;
    while (true) {
      check();
      // 后台计时器和画布重绘可能变慢。只延长等待，不补点已发出的操作。
      if (document.hidden && limit<30000) limit=Math.max(limit,Math.min(30000,limitMs()));
      const v=probe();
      if (v) {
        const key=v.key??v;
        if (!tick || key!==last) { tick=Date.now(); last=key; }
        if (Date.now()-tick>=stable) return v;
      } else tick=0;
      if (progress) {
        const n=progressValue();
        if (n>best) {best=n;start=Date.now();}
      }
      if (Date.now()-start>limit) fail('等待超时：'+what+'。请核查页面后重试。');
      await delay(180);
    }
  }
  const noData=()=>nodes('.el-empty,.el-table__empty-text,span,div,p,td').some(e=>e.childElementCount<4 &&
    /^(暂无数据|暂无订单|暂无相关数据|没有数据|暂无记录)$/.test(txt(e)) && painted(e) && !e.closest(dialogCSS));
  function canvas() {
    const visibleCanvases=nodes('canvas').filter(e=>!e.closest(dialogCSS) && rect(e).width>280 && rect(e).height>=60 &&
      getComputedStyle(e).visibility!=='hidden' && getComputedStyle(e).opacity!=='0');
    const known=visibleCanvases.filter(e=>e.id.startsWith('visactor_layer') || String(e.className).includes('vtable'));
    return one(known.length?known:visibleCanvases.filter(e=>e.parentElement?.closest('[class*=vtable],[class*=VTable]')),'订单画布');
  }
  const tables=()=>displayed('table').filter(t=>txt(t.querySelector('thead')).includes('系统单号'));
  const idRE=/^[A-Za-z0-9_-]{9,45}$/;
  const idOK=s=>idRE.test(s) && /\d{7}/.test(s);
  function rows() {
    const t=one(tables(),'订单表格');
    if (!t) return [];
    const col=all('thead th',t).findIndex(e=>txt(e).includes('系统单号'));
    const body=t.closest('.el-table')||t;
    return visible('tbody tr',body).map(r=>{
      const c=r.cells[col];
      const id=[txt(c),...all('span,a,div',c||r).map(txt)].find(idOK);
      return {id,r};
    }).filter(x=>x.id);
  }
  function canvasRows(c,strict=false) {
    const box=rect(c);
    // 固定的系统单号在最左数据列，同一行的其他长数字不作为订单标识。
    const words=nodes('a,span,div,b,strong,p,em,label,small,[role=cell]').filter(e=>e.childElementCount<=6);
    const heads=words.filter(e=>txt(e)==='系统单号' && !e.closest(dialogCSS) && painted(e)).map(rect).filter(r=>
      r.left>box.left+20 && r.left<box.left+250 && r.top>=box.top-8 && r.top<box.top+55);
    if (strict && new Set(heads.map(r=>Math.round(r.left))).size!==1)
      fail('未能唯一识别系统单号列，已停止。');
    const x=heads[0]?.left??box.left+65;
    // 只用单号自身的文本。行内还可能有 COD 等徽标，不能拼到单号后。
    const ids=words.map(e=>({e,id:Array.from(e.childNodes).filter(n=>n.nodeType===3)
      .map(n=>n.data.trim()).find(idOK)})).filter(o=>o.id && !o.e.closest(dialogCSS) && painted(o.e)).map(o=>({id:o.id,r:rect(o.e)}))
      .filter(({r})=>r.width>10 && r.left>=x-32 && r.left<=x+80 && r.top>=box.top+30 && r.top<box.bottom && r.bottom>box.top+42)
      .sort((a,b)=>a.r.top-b.r.top);
    return ids;
  }
  function screenIDs(c,strict=false) {
    if (!c) return rows().map(o=>o.id);
    return [...new Set(canvasRows(c,strict).map(v=>v.id))];
  }
  function wheel(c, dy) {
    const r=rect(c);
    c.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:dy,deltaMode:0,
      clientX:r.left+Math.min(300,r.width/2),clientY:r.top+Math.min(155,r.height/2),view:window}));
  }
  async function pageIDs(s,p,lookup=null,visit=null) {
    if (!p.count) return [];
    const c=canvas();
    if (!c) {
      const ids=screenIDs(null);
      if (new Set(ids).size!==p.count || ids.length!==p.count) fail('系统单号数与分页不符，请检查订单表格。');
      return ids;
    }
    async function rewind() {
      let first=screenIDs(c)[0],settled=0;
      for (let i=0;i<Math.min(90,p.count+4);i++) {
        check();
        if (lookup) lookup.guard();
        if (!c.isConnected || busy()) fail('读取订单时列表刷新，请重新预检。');
        wheel(c,-Math.max(1200,p.count*300)); await delay(150);
        const x=screenIDs(c)[0];
        if (x && x===first) settled++; else settled=0;
        if (settled>=2) return;
        first=x;
      }
      fail('无法将列表滚回第一行，请检查订单表格。');
    }
    if (screenIDs(c).length<p.count) await rewind();
    let seen=new Set(), prev='', stale=0;
    for (let i=0;i<p.count+4;i++) {
      check();
      if (!c.isConnected || busy()) fail('读取订单时列表刷新，请重新预检。');
      if (lookup) lookup.guard();
      const shown=visit?await visit(c):screenIDs(c,!!lookup);
      shown.forEach(v=>seen.add(v));
      if (lookup && seen.size<=p.count && lookup.found(seen)) return [...seen];
      if (!submitting) status('正在核对“'+s+'”第 '+p.page+' 页，已读 '+seen.size+' / '+p.count+' 个系统单号');
      if (seen.size>=p.count) break;
      if (prev===shown.join(',')) stale++; else stale=0;
      if (stale>=5 || !shown.length) break;
      prev=shown.join(',');
      wheel(c,Math.max(65,Math.min(290,Math.floor((rect(c).height-55)*.57))));
      await delay(120);
    }
    if (prev && !lookup) await rewind();
    if (seen.size!==p.count) {
      const q=pagination();
      if (q && q.page===p.page && q.limit===p.limit && q.total!==p.total)
        throw new ListChanged('读取单号时订单数持续变化，请核查。');
      fail(s+'仅识别到 '+seen.size+'/'+p.count+' 个系统单号，未执行批量操作。请展开窗口或缩小每页数量。');
    }
    return [...seen];
  }
  // 仅扫描表格左上角的表头小图。坐标为该小图内的 CSS 像素。
function findHeaderMark(image, scaleX = 1, scaleY = 1) {
  if (!image || ![scaleX,scaleY].every(v => Number.isFinite(v) && v > 0)) return null;
  const {width:w,height:h,data} = image, n = w*h;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w<1 || h<1 ||
      w/scaleX>128 || h/scaleY>72 || n>400000 || data?.length!==4*n) return null;
  const plane = new Uint8Array(n), lum = new Uint8Array(n), seen = new Uint8Array(n);
  const queue = new Uint32Array(n), hits = [];
  for (let i=0; i<n; i++) {
    // 将抗锯齿边缘及透明区域按白底合成。
    const j=i*4, a=data[j+3]/255;
    const r=255-(255-data[j])*a, g=255-(255-data[j+1])*a, b=255-(255-data[j+2])*a;
    lum[i]=Math.round((r+2*g+b)/4);
    if (b>160 && b-r>65 && b-g>15 && g-r>12) plane[i]=2;
    else if (Math.max(r,g,b)-Math.min(r,g,b)<20) plane[i]=lum[i]>=220 ? 1 : 3;
  }
  for (let i=0; i<n; i++) {
    const kind=plane[i];
    if (seen[i] || kind!==1 && kind!==2) continue;
    let count=1, l=w, r=0, t=h, b=0;
    queue[0]=i; seen[i]=1;
    // 四连通区域。浅色内芯与背景的亮度有时只差 7 级。
    function add(k,p) {
      if (!seen[k] && plane[k]===kind && (kind===2 || Math.abs(lum[k]-lum[p])<=4)) {
        seen[k]=1; queue[count++]=k;
      }
    }
    for (let j=0; j<count; j++) {
      const p=queue[j], x=p%w, y=(p-x)/w;
      l=Math.min(l,x); r=Math.max(r,x); t=Math.min(t,y); b=Math.max(b,y);
      if (x) add(p-1,p);
      if (x<w-1) add(p+1,p);
      if (y) add(p-w,p);
      if (y<h-1) add(p+w,p);
    }
    const dx=r-l+1, dy=b-t+1, width=dx/scaleX, height=dy/scaleY;
    if (!l || !t || r>=w-1 || b>=h-1 || Math.abs(width-height)>2.2 ||
        Math.min(width,height)<(kind===2?10:8) || Math.max(width,height)>(kind===2?21:18)) continue;
    let state;
    if (kind===1) {
      if (count<.91*dx*dy) continue;
      // 四边都应有浅灰细描边，且边外恢复为更亮的背景。拒绝深色字形和色块。
      function rim(start,step,out,len,margin,scale) {
        const reach=Math.ceil(2*scale);
        if (margin<reach+1) return false;
        let valid=0, total=0;
        for (let j=Math.floor(.2*len); j<Math.ceil(.8*len); j++) {
          const p=start+j*step;
          let v=255;
          for (let k=1; k<=reach; k++) {
            const q=p+k*out;
            if (plane[q]===1 || plane[q]===3) v=Math.min(v,lum[q]);
          }
          if (v>=156 && v+7<=lum[p] && v+3<=lum[p+(reach+1)*out]) valid++;
          total++;
        }
        return valid>=.8*total;
      }
      if (!rim(t*w+l,w,-1,dy,l,scaleX) || !rim(t*w+r,w,1,dy,w-1-r,scaleX) ||
          !rim(t*w+l,1,-w,dx,t,scaleY) || !rim(b*w+l,1,w,dx,h-1-b,scaleY)) continue;
      state='empty';
    } else {
      if (count<.57*dx*dy || count>.99*dx*dy) continue;
      // 蓝色实心框需有明显的白色勾或横线。圆点、纯蓝按钮及白色加号均不算选中。
      const strokes=[];
      const mx=Math.max(1,Math.round(dx*.1)), my=Math.max(1,Math.round(dy*.1));
      for (let x=l+mx; x<=r-mx; x++) {
        let sum=0, k=0;
        for (let y=t+my; y<=b-my; y++) {
          const p=y*w+x;
          if (lum[p]>195 && plane[p]!==2) { sum+=y; k++; }
        }
        if (k) strokes.push({x:(x-l+.5)/dx,y:(sum/k-t+.5)/dy,h:k/dy});
      }
      if (strokes.length<dx*.32 || strokes.some(s=>s.h>.4 || s.x<.055 || s.x>.945)) continue;
      const left=strokes[0], right=strokes.at(-1), bottom=strokes.reduce((a,c)=>a.y>c.y?a:c);
      if (left.x>.39 || right.x<.61 || right.x-left.x<.29) continue;
      if (strokes.every(s=>Math.abs(s.y-.5)<.125 && s.h<.26)) state='partial';
      else if (bottom.x>=.23 && bottom.x<=.63 && bottom.y>.56 && bottom.y<.87 &&
               bottom.y-left.y>.065 && bottom.y-right.y>.17 && right.y<.48 &&
               left.y-right.y>.05) state='checked';
      else continue;
    }
    hits.push({x:(l+r+1)/(2*scaleX), y:(t+b+1)/(2*scaleY), state});
    if (hits.length>1) return null;
  }
  return hits[0] || null;
}

  function canvasBox(c,x,y,state) {
    return {state,x,y,click(){
      check();
      let top=document.elementFromPoint(x,y);
      for(let depth=0;top?.shadowRoot?.elementFromPoint && depth<8;depth++) {
        const inner=top.shadowRoot.elementFromPoint(x,y);
        if (!inner || inner===top) break;
        top=inner;
      }
      if (top!==c) fail('订单勾选框被遮挡，请移开悬浮窗口后重试。');
      const opts={bubbles:true,cancelable:true,composed:true,clientX:x,clientY:y,view:window,
        pointerId:1,pointerType:'mouse',isPrimary:true,button:0};
      for (const name of ['pointermove','mousemove','pointerdown','mousedown','pointerup','mouseup','click']) {
        const E=name.startsWith('pointer') && window.PointerEvent?PointerEvent:MouseEvent;
        c.dispatchEvent(new E(name,{...opts,buttons:name.endsWith('down')?1:0,detail:name.endsWith('move')?0:1}));
      }
    }};
  }
  function header() {
    const c=canvas();
    if (c) {
      const b=rect(c), sx=c.width/b.width, sy=c.height/b.height;
      let mark;
      try {
        const image=c.getContext('2d').getImageData(0,0,Math.round(63*sx),Math.round(48*sy));
        mark=findHeaderMark(image,sx,sy);
      } catch {fail('浏览器禁止读取订单表头，已停止。');}
      if (!mark || mark.x>46 || mark.y>38) return;
      return canvasBox(c,b.left+mark.x,b.top+mark.y,mark.state);
    }
    const t=one(tables(),'订单表格');
    if (!t) return;
    const el=one(all('thead input[type=checkbox],thead [role=checkbox]',t).filter(x=>show(x)||show(x.closest('label'))),'表头全选框');
    if (!el || disabled(el)) return;
    return {state:el.indeterminate || el.getAttribute('aria-checked')==='mixed'?'partial':
      el.checked || el.getAttribute('aria-checked')==='true'?'checked':'empty',click(){el.click();}};
  }
  function validate(s,batch,mustSelect=false) {
    safe(s);
    const pg=pagination(), full=batch.pageIds||batch.ids;
    if (pg && pg.page===batch.page && pg.limit===batch.limit && pg.total!==batch.total)
      throw new ListChanged('勾选前后订单数变化，请重新预检。');
    if (!pg || pg.page!==batch.page || pg.count!==full.length || pg.total!==batch.total || pg.limit!==batch.limit)
      fail('勾选前后订单数变化，请重新预检。');
    const c=canvas(), now=screenIDs(c);
    if (!now.length || now.some(x=>!full.includes(x)) || (!c && (now.length!==full.length || new Set(now).size!==full.length)))
      fail('当前列表与刚才核对的订单不符。');
    if (mustSelect) {
      if (header()?.state!==(batch.pageIds?'partial':'checked')) fail('无法确认表头勾选状态，未提交。');
      if (!c && rows().some(o=>!!o.r.querySelector('input[type=checkbox]:checked,[role=checkbox][aria-checked=true]')!==batch.ids.includes(o.id)))
        fail('逐行勾选结果与本批不符，未提交。');
      const selected=txt(document.body).match(/已(?:选择|勾选|选中)(\d+)(?:条|单|笔|个)/);
      if (selected && +selected[1]!==batch.ids.length) fail('页面已选数量不符，未提交。');
    }
  }
  // 混页时只点与系统单号一一对应的行。禁止“全选再取消新单”，也不修改 ERP 搜索条件。
  function rowBox(c,id) {
    if (!c) {
      const row=one(rows().filter(o=>o.id===id),'对应系统单号')?.r;
      if (!row) return;
      const input=one(all('input[type=checkbox]',row),'行勾选框')||one(visible('[role=checkbox]',row),'行勾选框');
      if (disabled(input) || !(show(input)||show(input.closest('label')))) return;
      return {state:input.checked || input.getAttribute('aria-checked')==='true'?'checked':'empty',click:()=>input.click()};
    }
    const b=rect(c), h=header(), list=canvasRows(c,true);
    const row=one(list.filter(o=>o.id===id),'对应系统单号');
    if (!row || !h || !c.isConnected) return;
    const mid=r=>(r.top+r.bottom)/2, cy=mid(row.r);
    // 只读表头同列、该单号同行的窄条。必须在图中找到唯一勾选框，不能按估算的行高点。
    const sx=c.width/b.width, sy=c.height/b.height;
    const left=Math.max(0,Math.floor((h.x-b.left-17)*sx)), top=Math.ceil(Math.max(37,cy-b.top-31)*sy);
    const width=Math.round(34*sx), height=Math.min(c.height-top,Math.round((cy-b.top+31)*sy)-top);
    if (height<18*sy) return;
    let mark;
    try { mark=findHeaderMark(c.getContext('2d').getImageData(left,top,width,height),sx,sy); }
    catch {fail('无法读取订单行勾选框，未提交。');}
    if (!mark) return;
    const x=b.left+left/sx+mark.x, y=b.top+top/sy+mark.y;
    if (Math.abs(x-h.x)>3 || Math.abs(y-cy)>19 ||
        list.some(o=>o!==row && Math.abs(mid(o.r)-y)<=Math.abs(cy-y)+10)) return;
    return canvasBox(c,x,y,mark.state);
  }
  async function selectOriginals(s,batch) {
    const c=canvas(), wanted=new Set(batch.ids), picked=new Set();
    const guard=()=>{
      ownRecord();
      validate(s,batch);
      if (canvas()!==c) fail('订单表格已更换，未提交。');
    };
    async function pass(select) {
      const seen=new Set();
      async function visit() {
        guard();
        const visibleIds=c?canvasRows(c,true).filter(o=>{
          const y=(o.r.top+o.r.bottom)/2;
          return y>=rect(c).top+51 && y<=rect(c).bottom-11;
        }).map(o=>o.id):screenIDs(null);
        for (const id of visibleIds) {
          if (seen.has(id)) continue;
          guard();
          const box=rowBox(c,id);
          if (!box || box.state!==(picked.has(id)?'checked':'empty'))
            fail('无法核实混页中的行勾选框，未全选或提交。请保持系统单号列可见。');
          if (select && wanted.has(id)) {
            box.click();
            await until('正在逐行勾选原单 '+(picked.size+1)+' / '+wanted.size,()=>{
              guard();
              return rowBox(c,id)?.state==='checked';
            },0,4500);
            picked.add(id);
          }
          seen.add(id);
        }
        return visibleIds;
      }
      if (c) await pageIDs(s,batch,null,visit);
      else await visit();
      if (seen.size!==batch.pageIds.length || batch.pageIds.some(id=>!seen.has(id)) || picked.size!==wanted.size)
        fail('同页单号未能全部核对，未提交。');
    }
    await pass(true);
    await until('核对混页勾选状态',()=>!busy() && header()?.state==='partial',300,4500);
    await pass(false);
    validate(s,batch,true);
    note(s+'已逐行核对并选中本批 '+wanted.size+' 单，其他行未选。');
  }
  async function selectPage(s,batch) {
    validate(s,batch);
    const h=header();
    if (h?.state!=='empty') fail('表头全选框未清空或无法辨认，请先取消勾选。');
    if (batch.pageIds) return selectOriginals(s,batch);
    h.click();
    await until('正在核对 '+batch.ids.length+' 单的勾选结果',()=>!busy() && header()?.state==='checked',300,8500);
    const verify=await pageIDs(s,batch);
    if (verify.length!==batch.ids.length || verify.some(id=>!batch.ids.includes(id)))
      fail('勾选后完整单号清单已变，未执行批量操作。');
    validate(s,batch,true);
    note(s+'已核对并选中 '+batch.ids.length+' 单');
  }
    const errorWord=x=>x.replace(/(?:失败|错误|异常)(?:数量|订单|条数|数)?[：:]?0(?!\d)|(?<!\d)0(?:条|笔|个|单)失败/g,'')
    .match(/库存不足|余额不足|采购失败|提交失败|失败|出错|错误|异常|超时|无权限|不足|请重试|失效|未成功|未完成|无法|不能|有误|已取消|请先选择|请选择有效|重新登录|需要登录|请登录|网络不稳定/)?.[0];
  const isBad=x=>!!errorWord(x);
  let receipt=false;
  // “操作成功”也可能来自搜索、下载等请求。只有明确的采购结果才能省去最后的核对。
  const purchaseReceipt=/^(?:发起采购成功|采购成功|(?:采购)?订单(?:已)?提交成功|下单成功|成功(?:采购|下单))[！!。]?$/;
  const positive=(s,x)=>!isBad(x) && (s===C?purchaseReceipt:s===B?/下载成功|提交成功|任务已提交|下载中心|面单已|成功下载|生成成功|完成下载|已完成/:/成功|已提交/).test(x);
  const alerts = () => visible('.el-message,.el-notification,[role=alert],.ant-message-notice');
  function readAlerts() {
      for (const e of alerts()) {
        if (warnings.has(e)) continue;
        const x=txt(e);
        if (pending && positive(pending.action==='确认订单'?C:pending.action===labels[B]?B:A,x)) receipt=true;
        if (isBad(x) || e.matches('.el-message--error,.el-notification--error,.el-message--warning')) {
          observedError='ERP 报错或发出警告，请查看页面提示和订单日志。';
        }
      }
  }
  function listen() {
    warnings = new Set(alerts());
    const observer=new MutationObserver(()=>{
      readAlerts();
      // 不能漏掉两次轮询之间短暂出现的真正报错和支付指令。
      if (submitting && ['提交订单','确认订单'].includes(pending?.action) && !observedError) {
        for (const d of dialogs()) {
          const state=purchaseLayer(d);
          if (state.block) {observedError=state.block;break;}
        }
      }
    });
    observer.observe(document.body,{childList:true,subtree:true,characterData:true});
    return observer;
  }
  function emptyOrRows(pg) {
    if (!pg.total) return noData();
    return !!(pg.count && screenIDs(canvas()).length);
  }
  function ensureNoDialog() {
    if (dialogs().length) fail('检测到未处理的弹窗，请先在 ERP 核查。');
  }
  async function chooseTab(name,arrived) {
    status('正在切换到“'+name+'”');
    note('切换筛选 · '+name);
    tapStatus(name);
    let idle=0;
    await until('等待“'+name+'”分类显示',()=>{
      ensureNoDialog();
      if (busy()) { idle=0;status('ERP 正在加载“'+name+'”');return; }
      if (arrived()) return true;
      idle ||= Date.now();
      if (Date.now()-idle>=15000) fail('未能切换到“'+name+'”。请检查当前分类。');
      status('等待“'+name+'”切换生效');
    },250);
  }
  async function readyPage(s,page) {
    let unreadable=0,stalled=0,lastIssue='';
    const waiting=why=>{
      if (lastIssue!==why) {lastIssue=why;stalled=Date.now();}
      status(s+' · '+why);
      if (Date.now()-stalled>limitMs()) fail(s+' · '+why+'，已暂停。请核对分类、分页和筛选后重试。');
    };
    const result=await until('等待“'+s+'”第 '+page+' 页加载',()=>{
      ensureNoDialog();
      if (busy()) {unreadable=0;lastIssue='';status('ERP 正在加载“'+s+'”第 '+page+' 页');return;}
      if (!isStage(s) || !button(labels[s])) return waiting('未识别到该分类的操作栏');
      const pg=pagination();
      if (!pg || pg.page!==page) return waiting('等待第 '+page+' 页分页信息');
      if (!emptyOrRows(pg)) {
        if (pg.total && canvas()) {
          unreadable ||= Date.now();
          if (Date.now()-unreadable>limitMs()) fail('订单画布没有可读取的系统单号，请检查左侧固定列。');
        }
        return waiting(pg.total?'正在等待系统单号显示':'等待空列表提示');
      }
      const badge=txt(tab(s)).replace(/\D/g,'');
      if (badge && Number(badge)!==pg.total) return waiting('标签 '+badge+' 单，列表 '+pg.total+' 单，等待同步');
      if (!pg.total && screenIDs(canvas()).length) return waiting('等待上一页数据清除');
      status('核对“'+s+'”第 '+page+' 页，共 '+pg.total+' 条');
      return {key:[pg.page,pg.total,pg.limit,badge,...screenIDs(canvas())].join('/'),pg};
    },650);
    safe(s);
    return result.pg;
  }
  async function openStage(s) {
    safe();
    const t=tab(s);
    if (!t) fail('未在“待采购”中找到“'+s+'”。');
    if (isStage(s)) tap(requireButton('搜索'));
    else await chooseTab(s,()=>isStage(s) && !!button(labels[s]));
    await delay(120);
    return readyPage(s,1);
  }
  // 只包裹只读遍历。翻页中有订单进入或移出时，丢弃那次不完整的扫描。
  // 勾选、下载和采购始终在此循环之外，筛选改变或重复单号等异常不重试。
  class ListChanged extends Error {}
  async function stableList(name,read) {
    for (let retry=0;;retry++) {
      try { return await read(retry); }
      catch (e) {
        if (!(e instanceof ListChanged) || retry>=2) throw e;
        note('“'+name+'”读取时条数变化，按原清单从第一页重新核对（'+(retry+1)+' / 2）。');
        await delay(600*(retry+1));
        safe();
        ownRecord();
      }
    }
  }
  async function nextPage(s,p) {
    safe(s);
    if (!p.more || disabled(p.next)) fail('找不到下一页，未继续执行。');
    tap(p.next);
    await delay(120);
    const q=await readyPage(s,p.page+1);
    if (q.limit!==p.limit) fail('翻页时每页条数变化，请重新预检。');
    if (q.total!==p.total) throw new ListChanged('翻页时订单数持续变化，请重新预检。');
    return q;
  }
  async function batchOn(s,p) {
    if (!p.total) return {...p,ids:[]};
    status('正在读取“'+s+'”第 '+p.page+' 页系统单号');
    const ids=await pageIDs(s,p);
    const batch={...p,ids};
    validate(s,batch);
    const h=header();
    if (!h) fail('无法辨认“'+s+'”的表头全选框，请保持表头可见。');
    if (h.state!=='empty') fail('“'+s+'”已有勾选。请取消全选后重新预检。');
    return batch;
  }
  function showCount(i,count) { $('n'+i).textContent=count; }
  function reportView(reason) {
    try {
      const pg=pagination(), c=canvas(), n=screenIDs(c).length;
      const grid=c?'画布':tables().length?'表格':'未见表格';
      note(reason+' · '+(pg?'第 '+pg.page+' 页，共 '+pg.total+' 条':'未读到分页')+
        ' · '+grid+' · 可见系统单号 '+n+' 个');
      if (!pg || !c && !n || reason==='停止检查') {
        const pagers=displayed('.el-pagination,.ant-pagination');
        const totals=displayed('.el-pagination__total,.ant-pagination-total-text');
        const layout=e=>String(e?.innerText||e?.textContent||'').replace(/[^0-9共条页/总计笔个单至前往第,]/g,'').replace(/\d{10,}/g,'…').slice(0,48);
        if (!pg) note('分页显示 · '+(layout(pagers[0])||'未显示')+' · 总数栏 '+(layout(totals[0])||'未显示'));
        const tags=stages.map(s=>tab(s)).map(t=>t?txt(t).replace(/\D/g,'')||'0':'–');
        note('分类计数 '+tags.join(' / ')+' · 可见分页 '+displayed('.el-pagination,.ant-pagination').length+
          ' · 画布 '+displayed('canvas').length+' · 列表组件 '+(listRoots().length-1)+
          ' · '+(busy()?'加载中':'无遮罩')+' · '+(noData()?'有空列表提示':'无空列表提示'));
      }
    } catch(err) {note('未能完整读取页面 · '+err.message);}
  }
  // 只有一个非空分类、父级与本页总数相符时，直接滚动当前页核对单号。
  // 正式执行仍逐个重新查询三个分类。
  function currentPagePlan() {
    if (busy() || dialogs().length || !active(tab('待采购'))) return;
    const pg=pagination();
    if (!pg || pg.page!==1 || pg.more || !pg.total || pg.count!==pg.total) return;
    const tags=stages.map(tab);
    if (tags.some(t=>!t)) return;
    const counts=tags.map(t=>Number(txt(t).replace(/\D/g,'')||0));
    const i=counts.findIndex(n=>n===pg.total);
    if (i<0 || counts.filter(Boolean).length!==1 || Number(txt(tab('待采购')).replace(/\D/g,''))!==pg.total) return;
    const s=stages[i];
    if (!button(labels[s]) || stages.some(x=>x!==s && active(tab(x)))) return;
    const c=canvas(), ids=screenIDs(c);
    if (!ids.length || ids.length>pg.total || (!c && ids.length!==pg.total) ||
        new Set(ids).size!==ids.length || header()?.state!=='empty') return;
    return {s,pg,counts,ids,c,key:JSON.stringify([s,pg.total,pg.limit])};
  }
  // 只读核对。订单可以正常前进到下一个状态，但删单、换单和状态倒退均需重做预检。
  async function collect(expected=null,extras=null) {
    const items=new Map(), scanned=new Set();
    for (const [i,s] of stages.entries()) {
      let p=await openStage(s);
      const seen=new Set();
      while (true) {
        const batch=await batchOn(s,p);
        for (const id of batch.ids) {
          if (scanned.has(id)) fail('同一单号重复出现，可能正在切换状态，请重新预检。');
          scanned.add(id); seen.add(id);
          if (expected && !expected.has(id)) { extras.add(id); continue; }
          if (expected && stages.indexOf(expected.get(id))>i)
            fail('单号或订单状态已变化，未执行本批，请重新预检。');
          items.set(id,s);
        }
        if (!p.more) break;
        p=await nextPage(s,p);
      }
      if (seen.size!==p.total) fail('订单总数和读取数不符。');
      if (!expected) note(s+' · '+seen.size+' 单'+(!seen.size?'，跳过':''));
      showCount(i,expected?[...seen].filter(id=>expected.has(id)).length:seen.size);
    }
    if (expected && items.size!==expected.size)
      fail('预检后已有 '+(expected.size-items.size)+' 单移出本批，可能已手动处理。未提交，请重新预检。');
    return items;
  }
  async function preview(recovering=false) {
    plan=null; snapshot='';
    stages.forEach((s,i)=>showCount(i,'–'));
    await until('正在识别订单管理页',()=>!busy() && button('搜索') && tab('待采购'),350);
    safe();
    reportView('当前列表');
    const initialMark=header()?.state;
    if (initialMark==='partial' || initialMark==='checked') fail('页面已有订单勾选，请先取消勾选。');
    const initialFilters=filters();
    if (!tab(A)) {
      await chooseTab('待采购',()=>!!(tab(A) && tab(B) && tab(C)));
      reportView('待采购列表');
    }
    snapshot=filters();
    if (snapshot!==initialFilters) fail('切换到待采购后筛选条件有变化，请核对筛选再预检。');
    $('scope').textContent=scopeText();
    // 中断后当前页可能还保留上次提交前的内容，必须重新查三个分类。
    let quick=recovering?null:currentPagePlan();
    if (quick) {
      await delay(300); check();
      const confirm=currentPagePlan();
      if (!confirm || confirm.key!==quick.key || confirm.c!==quick.c || confirm.ids.join()!==quick.ids.join() || filters()!==snapshot)
        fail('预检期间列表变化，请等数据更新后再预检。');
      let ids=quick.ids;
      if (ids.length<quick.pg.total) {
        note('首屏显示 '+ids.length+' / '+quick.pg.total+' 单，正在向下核对。');
        ids=await pageIDs(quick.s,quick.pg);
        safe();
        const end=currentPagePlan();
        if (!end || end.key!==quick.key || end.c!==quick.c || [...quick.ids,...end.ids].some(id=>!ids.includes(id)))
          fail('滚动期间列表变化，请重新预检。');
      }
      quick.items=new Map(ids.map(id=>[id,quick.s]));
      if (quick.items.size!==quick.pg.total) fail('核对单号数与订单总数不符，请重新预检。');
      quick.counts.forEach((n,i)=>showCount(i,n));
      note('分类计数 '+quick.counts.join(' / ')+'，与待采购总数一致。');
      note('当前页已核齐 '+quick.items.size+' 单，无需逐个切换分类。','ok');
    } else note('逐个核对三个分类中的订单。');
    const items=quick?quick.items:await collect();
    if (!items.size) {
      compactText='暂无订单';
      status('三个状态都没有订单，无需操作。','ok'); return;
    }
    plan={items,at:Date.now(),snapshot};
    status('已核对 '+items.size+' 单。请确认当前店铺、日期和数量。','ok');
    $('progress').textContent='预检完成，未勾选或提交订单';
    note('核对通过 · '+items.size+' 个不同的系统单号 · 用时 '+((Date.now()-since)/1000).toFixed(1)+' 秒','ok');
    $('run').textContent=demo?'模拟执行 '+items.size+' 单':'启动并自动确认 '+items.size+' 单';
    note('范围已锁定。新出现的单号不会加入本次执行。','ok');
  }
  function scopeText(){
    const f=JSON.parse(snapshot)[0];
    const dates=f.filter(([k,v])=>/开始|结束/.test(k) && v).map(x=>x[1].slice(0,10));
    const store=f.find(([k,v])=>/店铺/.test(k) && v);
    return (store?store[1]:'按 ERP 当前店铺筛选')+(dates.length===2?' · '+dates.join(' 至 '):' · 当前日期范围');
  }
  const actionWord=x=>x.match(/立即支付|确认支付|确认付款|立即付款|去付款|去支付|支付密码|支付订单|提交支付|授权扣款|请立即付款|请先付款|请先支付|请付款|请支付|删除订单|作废订单|重新申请运单号|打回待审核/)?.[0];
  const riskDialog=x=>!!(actionWord(x) || errorWord(x));
  // 仅对采购过程中正在转圈、没有交互控件的进度窗口使用。
  // 统计栏标题“失败”可能先于数值出现。单独的标题既不代表失败，也不代表成功。
  function spinnerError(x) {
    const text=x.normalize('NFKC');
    const other=errorWord(text.replaceAll('失败',''));
    if (other) return other;
    if (!text.includes('失败')) return;
    // “成功 2 单 失败 -- 单”中 2 属于成功列。先分开相邻计数，再看失败前后的数值。
    const fields=text.replace(/(?:成功|已处理|已完成|剩余)[:为]?\d+(?:条|个|笔|单)?(?:订单)?/g,'|');
    const positiveCount=/失败(?:的)?(?:订单|任务|条目)?(?:数量|笔数|条数|个数|单数|数|共计|共)?[:为共计有了(\[【]*(?:0*[1-9]\d*|[一二三四五六七八九十百两]+(?:条|个|笔|单))|[1-9]\d*(?:条|个|笔|单)(?:订单|任务)?(?:已)?失败/;
    if (positiveCount.test(fields)) return '有失败记录';
    const rest=fields.replace(/失败(?:订单|任务)?(?:数量|笔数|条数|个数|单数|数)?[:为(\[]*(?:0+(?!\d)|--+|—+)|(?<!\d)0+(?:条|个|笔|单)(?:订单|任务)?失败/g,'');
    const explicit=rest.match(/(?:提交|采购|支付|付款|扣款|操作|下单|校验|验证|处理|创建|生成|获取|请求|加载|提交订单|确认订单|保存|申请|执行|匹配|网络连接|订单已|已)失败|失败原因|失败详情|失败[，,。!！:]*请(?:重试|检查|联系|重新)/);
    if (explicit) return explicit[0];
    // 未填、破折号或单独的统计标题只能进入等待分支，绝不据此确认。
  }
  const progressLayers=new WeakMap();
  // 只排除商品格中可定位的图片占位文字。其他加载错误、采购错误以及警告照常拦截。
  function purchaseText(d) {
    const x=dialogText(d);
    if (!x.includes('加载失败') || !d.matches('.el-drawer,.el-dialog,[role=dialog]')) return x;
    let imageErrors=0;
    for (const e of all('div,span,p,i',d)) {
      if (e.childElementCount || !/^(?:图片)?加载失败$/.test(txt(e)) || !show(e)) continue;
      const cell=e.closest('td,[role=cell],.el-table__cell');
      if (!cell || !/品名[：:]|货盘SKU[：:]|采购商品/.test(txt(cell)) ||
          e.closest('[role=alert],.el-alert,.el-message,.is-error')) continue;
      if (e.closest('.el-image,.el-image__error,[class*="image-error"],[class*="image-placeholder"]') ||
          /^(?:图片)?加载失败品名[：:]/.test(dialogText(cell))) imageErrors++;
    }
    if (!imageErrors || x.split('加载失败').length-1!==imageErrors) return x;
    return x.replace(/(?:图片)?加载失败/g,'');
  }
  function purchaseLayer(d) {
    const x=purchaseText(d);
    const action=actionWord(x);
    if (action) return {block:'采购窗口出现“'+action+'”，已停止。请核查 ERP。'};
    const passive=!d.matches('.el-drawer,[role=alertdialog],.el-message-box') &&
      !visible('button,[role=button],a[href],a.el-button,input:not([type=hidden]),select,textarea,iframe,[contenteditable=true]',d).some(onScreen);
    if (d.matches('[role=alertdialog],.el-message--error,.is-error') ||
        visible('.el-alert--error,.el-alert--warning,.el-message--error,.is-error,[role=alert]',d).length)
      return {block:'采购窗口有明确的警告或错误提示，已停止。请核查 ERP。'};
    const spinning=hasSpinner(d);
    const progress=passive && (spinning ||
      /正在|处理中|进行中|加载中|提交中|核对中|请稍[候等]|请耐心等待|请勿关闭|请不要关闭|任务进度|请勿刷新|请勿离开/.test(x));
    // 只移除过程说明中完整的条件短语。若同时存在真实的失败数、权限或库存问题，仍会拦截。
    let checkText=x;
    if (progress) checkText=x
      .replace(/(?:否则|以免|避免|(?:关闭|刷新|离开)(?:(?:此|本|当前|该)?(?:页面|窗口|弹窗|浏览器))?(?=可能|会|将))(?:可能)?(?:会|将)?(?:导致|造成|引起)?(?:本次)?(?:订单|数据|订单数据)?(?:提交订单|确认订单|提交|操作|采购|处理|任务|下单|发货|状态)?(?:失败|异常|错误)(?![：:\d])/g,'')
      .replace(/(?:不能|无法)(?:关闭|刷新|离开)(?:此|本|当前|该)?(?:页面|窗口|弹窗|浏览器)/g,'')
      .replace(/(?:当前操作|当前任务|操作|处理|任务|进度)(?:尚|还)?未完成(?=[，,。；;！!、]*请稍[等候])/g,'');
    const prior=progressLayers.get(d);
    // 退出动画可能先移除转圈图标，稍后再销毁弹窗。文字改变时立即按新内容判断。
    const leaving=passive && !spinning && prior && prior.text===x && Date.now()-prior.at<1200;
    const word=passive && spinning ? spinnerError(checkText) : leaving ? null : errorWord(checkText);
    if (word) return {block:'采购窗口提示含“'+word+'”，已停止。请核查 ERP。'};
    if (passive && spinning) progressLayers.set(d,{text:x,at:Date.now()});
    if (leaving) return {wait:'等待进度窗口完全关闭'};
    if (spinning) return {wait:'ERP 正在加载，等待转圈结束',unresolved:passive && checkText.includes('失败')};
    if (passive) return {wait:progress?'ERP 正在处理，等待进度窗口关闭':'等待无按钮提示关闭'};
    return {};
  }
  function orderCounts(x) {
    // 页脚同时有“订单数”和“商品采购总数”。只把订单数量同勾选的单号数比较。
    return Array.from(x.matchAll(/订单(?:总)?数(?:量)?[：:]?(\d+(?:,\d{3})*)/g),m=>Number(m[1].replace(/,/g,'')));
  }
  function describeDialogs() {
    const ds=dialogs();
    if (!ds.length) return;
    const summary=ds.slice(0,5).map(d=>{
      const x=purchaseText(d);
      const type=d.matches('.el-drawer')?'抽屉':d.matches('.el-message-box,[role=alertdialog]')?'提示框':'弹窗';
      const buttons=visible('button,[role=button],a.el-button',d).filter(onScreen);
      const known=buttons.map(txt).filter(x=>['确定','提交订单','确认订单','返回上一步','关闭','取消'].includes(x));
      const n=orderCounts(x)[0];
      const confirm=buttons.filter(b=>txt(b)==='确认订单');
      let state='';
      if (confirm.length===1) {
        const b=confirm[0],r=rect(b);
        const hit=document.elementFromPoint?.(r.left+r.width/2,r.top+r.height/2);
        state=disabled(b)?' · 确认按钮未启用':hit===host?' · 助手遮挡':b.contains(hit||null)?' · 确认可见':' · 确认按钮被遮挡';
      }
      const hitWord=actionWord(x)||errorWord(x);
      return type+'('+buttons.length+' 个按钮'+(hasSpinner(d)?' · 加载中':'')+(known.length?' · '+known.join('/'):'')+
        (n!==undefined?' · 订单数 '+n:'')+state+(hitWord?' · 匹配“'+hitWord+'”':'')+')';
    });
    note('页面可见 '+ds.length+' 层 · '+summary.join('、'));
  }
  function previousSheet(d,previous,ids) {
    const x=purchaseText(d);
    if (riskDialog(x) || !/发起采购|批量采购|订单信息/.test(x)) return false;
    const submit=button('提交订单',d);
    if (!submit || (!disabled(submit) && d!==previous)) return false;
    const counts=orderCounts(x);
    if (counts.some(n=>n!==ids.length) || (!counts.length && d!==previous)) return false;
    return !visible('button,[role=button],a.el-button',d).some(el=>onScreen(el) &&
      !disabled(el) && el!==submit && !['关闭','取消',''].includes(txt(el)));
  }
  function dialogFor(action,ids,previous=null,waitForLayout=fail) {
    const ds=dialogs();
    if (!ds.length || busy()) return;
    if (action==='确认订单') {
      const states=ds.map(purchaseLayer);
      const blocked=states.find(v=>v.block);
      if (blocked) fail(blocked.block);
      if (states.some(v=>v.wait)) return;
    }
    const found=ds.filter(d=>onScreen(button(action,d)));
    if (!found.length) return;
    const d=one(found,action+'弹窗');
    const x=purchaseText(d), b=button(action,d);
    if (action!=='确认订单' && ds.some(layer=>riskDialog(purchaseText(layer))))
      fail('弹窗包含错误、支付或其他非预期操作，已停止。');
    const others=ds.filter(o=>o!==d);
    if (action==='确认订单' && others.length===1 && others[0]===previous && !previousSheet(previous,previous,ids))
      return waitForLayout('上一步采购窗口还未退出');
    if (others.length && !(action==='确认订单' && previous && others.length===1 && previousSheet(others[0],previous,ids)))
      fail('还有其他可见弹窗，未点击“'+action+'”。请核对 ERP 页面和订单日志。');
    const expected={'确定':/运单号|面单申请|申请物流/,'提交订单':/采购|订单信息|订单确认|商品信息|订单金额|合计|系统单号/,
      '确认订单':/采购|确认提交|确定提交|确认下单|合计|商品信息|订单金额|系统单号|订单总额|提交订单|确认订单[？?]/,'关闭':/平台面单|下载|面单获取/};
    if (!expected[action].test(x)) fail('“'+action+'”弹窗内容无法核实，未继续。');
    if (disabled(b)) return;
    if (action==='关闭' && /正在|处理中|加载中|请稍候|请稍等|进行中/.test(x) && !/成功|已完成|已提交/.test(x)) return;
    const counts=orderCounts(x);
    const count=x.match(/(?:已选(?:择|中)?|选中的?|共计|共|本次(?:选择|申请|采购)?)[：:]?(\d+)(?:条|个|笔|单)(?!商品|产品|包裹|SKU)(?:订单)?/);
    if (action==='确认订单' && counts.length===1 && counts[0]===0)
      return waitForLayout('采购确认页订单数暂为 0');
    if (counts.some(n=>n!==ids.length) || (!counts.length && count && +count[1]!==ids.length))
      fail('弹窗订单数量与本次选中的 '+ids.length+' 单不符。');
    const numbers=Array.from(x.matchAll(/系统单号[：:]?([A-Za-z0-9_-]{9,45})/g),m=>m[1]).filter(idOK);
    if (numbers.some(n=>!ids.includes(n)) || (numbers.length && new Set(numbers).size!==ids.length))
      fail('弹窗系统单号与本批不符。');
    if (action==='确认订单') {
      if (!counts.length && !count && !numbers.length) return waitForLayout('确认页尚未显示订单数或系统单号');
      if (d.matches('.el-drawer') || x.includes('发起采购') || others.length) {
        if (!previous || (!counts.length && !numbers.length) || !/返回上一步|确定提交|确认提交/.test(x))
          return waitForLayout('尚未核实发起采购的确认步骤');
        const r=rect(b), hit=document.elementFromPoint?.(r.left+r.width/2,r.top+r.height/2);
        if (!hit || !b.contains(hit)) return waitForLayout(hit===host?'请拖开遮住确认订单按钮的助手':'确认订单按钮被遮挡或尚未就位');
      }
    }
    if (action==='关闭' && positive(B,x)) receipt=true;
    return {b,d,key:action+'-'+counts.join(',')+'-'+x.slice(-160)};
  }
  async function confirmStep(action,ids,s,previous=null,partial=false) {
    let entered=0, layoutSince=0, lastReason='',waiting=0, lastButton, lastLayer, generation=0, waitingLayer='';
    const waitForLayout=reason=>{
      if (action!=='确认订单') fail(reason);
      layoutSince ||= Date.now();
      if (reason!==lastReason) {
        lastReason=reason;
        note(reason+'，暂不点击。');
        describeDialogs();
        status(reason+'，正在等页面就绪。');
      }
      if (Date.now()-layoutSince>(/遮挡|拖开/.test(reason)?12000:orderWait(ids.length))) fail(reason+'，未点击确认订单。请核查采购记录。');
    };
    const ready=await until('等待“'+action+'”弹窗',()=>{
      // 等候抽屉滑入、上一步退出和底部汇总渲染完毕，再决定是否可以继续。
      if (action==='确认订单') {
        const ds=dialogs();
        const states=ds.map(purchaseLayer);
        const block=states.find(r=>r.block);
        if (block) fail(block.block);
        const pause=states.find(r=>r.wait);
        if (pause) {
          entered=0; waiting=0; layoutSince=0;
          if (waitingLayer!==pause.wait) {
            waitingLayer=pause.wait;
            status(pause.wait+'，不会重复提交。');
            note(pause.wait+'，暂停所有点击。'+(pause.unresolved?'进度窗口含“失败”字样，暂未发现明确失败结果。':''));
            describeDialogs();
          }
          return;
        }
        if (busy()) {entered=0;waiting=0;return;}
        if (waitingLayer) {
          waitingLayer=''; lastReason='';
          status('提示已消失，重新核对订单数和确认按钮。');
          note('提示已消失，重新核对确认页。');
        }
        if (!ds.some(d=>visible('button,[role=button],a.el-button',d).some(b=>txt(b)===action && onScreen(b) && !disabled(b)))) {
          entered=0;
          waiting ||= Date.now();
          if (Date.now()-waiting>5000 && !lastReason) {
            lastReason='等待 ERP 显示可用的确认订单按钮，不会重复提交。';
            note(lastReason); status(lastReason); describeDialogs();
          }
          return;
        }
        entered ||= Date.now();
        if (Date.now()-entered<800) return;
      }
      const match=dialogFor(action,ids,previous,waitForLayout);
      if (!match) return;
      if (match.b!==lastButton || match.d!==lastLayer) {
        generation++;
        lastButton=match.b;
        lastLayer=match.d;
      }
      return {...match,content:match.key,key:generation+'-'+match.key};
    },520,orderWait(ids.length),true);
    safe(s,true);
    const match=dialogFor(action,ids,previous);
    if (!match || match.key!==ready.content || match.b!==ready.b || match.d!==ready.d)
      fail('弹窗已变化，未点击“'+action+'”。');
    if (action==='确认订单') note('确认页已核对本次 '+ids.length+' 笔订单。');
    if (action!=='关闭') {
      ownRecord();
      receipt=false;
      saveMarker(action,ids.length,{partial});
      if (action==='提交订单') submittedPage={raw:JSON.stringify(pending),ids:[...ids],scope:snapshot};
    }
    tap(match.b);
    note('已点击“'+action+'”一次');
    return match.d;
  }
  // 提交之后，只读查询整个分类。新单可能填满首页，原单也可能被挤到下一页。
  // 整个核对过程不勾选任何行，只有页数、总数和单号能互相印证才采用结果。
  function remainingInStage(s,batch,scope) {
    return stableList(s,()=>scanRemaining(s,batch,scope));
  }
  async function scanRemaining(s,batch,scope) {
    const sent=new Set(batch.ids), seen=new Set();
    let p=await openStage(s), left=0;
    while (p.total) {
      status('正在核对“'+s+'”第 '+p.page+' 页，检查本次 '+sent.size+' 单的去向');
      const ids=await pageIDs(s,p);
      validate(s,{...p,ids});
      for (const id of ids) {
        if (seen.has(id)) fail('核对提交结果时发现跨页重复单号，请在 ERP 核查。不会重复提交。');
        seen.add(id);
        if (sent.has(id)) left++;
        else if (scope.wasConfirmed?.(id)) fail('已点过确认的原单又出现在“'+s+'”，未重复提交。请核查 ERP。');
      }
      if (!p.more) break;
      p=await nextPage(s,p);
    }
    if (seen.size!==p.total) fail('核对提交结果时读取的单号数和总数不符，请在 ERP 核查。');
    scope.defer(s,seen);
    return left;
  }
    // 只查看订单管理中的主分类。不要进入侧栏“已采订单”，也不改写搜索条件。
  function mainSelected(name) {
    let e=tab(name);
    const ownLabel=new RegExp('^'+name+'(?:[（(]?[0-9,]+[）)]?)?$');
    for (let i=0;e && i<5 && ownLabel.test(txt(e));i++,e=e.parentElement) {
      if (active(e)) return true;
    }
    return false;
  }
  // 物流分类本身不代表采购成功，必须在本行的“采购状态”列看到“已采购”。
  function purchasedRows() {
    const table=one(tables(),'订单表格');
    if (!table) return [];
    const columns=all('thead th',table).map(txt);
    const col=columns.indexOf('采购状态');
    if (col<0 || columns.lastIndexOf('采购状态')!==col) return [];
    return rows().filter(({r})=>{
      const cell=r.cells[col];
      return show(cell) && /^已采购(?:$|OP\d+|采购单状态)/.test(txt(cell)) &&
        !/失败|取消|作废|未采购|待采购|未支付|待支付/.test(txt(cell));
    }).map(row=>row.id);
  }
  function purchasedCanvasRows(c) {
    const box=rect(c), positions=canvasRows(c,true), cells=[];
    for (const e of nodes('a,span,div,b,strong,p,em,label,small,[role=cell]')) {
      if (e.childElementCount>4 || e.closest(dialogCSS)) continue;
      const text=txt(e);
      if (!/^(采购状态|已采购|未采购|待采购|采购失败|已取消|已作废|待支付|未支付|已退款)$/.test(text) ||
          Array.from(e.children).some(child=>txt(child)===text) || !onScreen(e)) continue;
      const r=rect(e);
      if (r.left<box.left+80 || r.left>=box.right || r.top<box.top-8 || r.bottom>box.bottom+2) continue;
      cells.push({text,x:r.left,y:r.top+r.height/2,top:r.top});
    }
    const heads=cells.filter(v=>v.text==='采购状态' && v.top<=box.top+55);
    const verified=new Map();
    if (heads.length!==1) return verified;
    const column=cells.filter(v=>v.text!=='采购状态' && Math.abs(v.x-heads[0].x)<=40 && v.top>=box.top+28);
    const centers=positions.map(({r})=>r.top+r.height/2);
    for (let i=0;i<positions.length;i++) {
      // 画布的列分别渲染。按相邻系统单号行距限制纵向范围，避开滚动中重叠的行。
      const y=centers[i], gap=Math.min(y-(centers[i-1]??-Infinity),(centers[i+1]??Infinity)-y);
      const {id,r}=positions[i];
      if (gap<Math.max(36,r.height*1.5) || positions.some((p,j)=>j!==i && p.id===id)) continue;
      const line=column.filter(v=>Math.abs(v.y-y)<=Math.min(44,gap*.45));
      if (line.length===1 && line[0].text==='已采购')
        verified.set(id,[r.left,r.top,line[0].x,line[0].y].join('/'));
    }
    return verified;
  }
  async function verifyPurchased(batch,scope,checkFailures) {
    const wanted=new Set(batch.ids), raw=JSON.stringify(pending), paid='已采购';
    const recorded=pending?.count+(scope.waiting?(pending?.prior||0):0);
    if (!wanted.size || wanted.size!==batch.ids.length || !batch.ids.every(idOK) ||
        pending?.action!=='确认订单' || recorded!==wanted.size)
      fail('缺少本次确认时的完整系统单号，不能自动判定。');
    const unchanged=()=>{
      check();
      if (JSON.stringify(marker())!==raw) fail('原确认记录已变化，请核实 ERP。');
    };
    const categories=[paid,...['发货中','已发货','待发货'].filter(name=>tab(name))];
    let current=paid;
    const inLedger=()=>mainSelected(current) && !mainSelected('待采购') && !active(tab(C)) &&
      !button(labels[C]) && !categories.some(n=>n!==current && mainSelected(n));
    const guard=()=>{
      unchanged();
      safe();
      if (!inLedger()) fail('当前没有选中“'+current+'”，未判定成功。');
    };
    async function ready(page) {
      const got=await until('正在读取“'+current+'”第 '+page+' 页',()=>{
        unchanged();
        ensureNoDialog();
        if (busy() || !inLedger()) return;
        const p=pagination();
        if (!p || p.page!==page || !emptyOrRows(p)) return;
        const ids=screenIDs(canvas());
        if (ids.length>p.count || (!p.total && ids.length)) return;
        return {key:[p.page,p.limit,p.total,...ids].join('/'),p};
      },700,orderWait(wanted.size));
      guard();
      return got.p;
    }
    async function scan(already) {
      const matched=new Set(), seen=new Set();
      const count=()=>already.size+matched.size;
      let p=await ready(1);
      while (p.total) {
        const here=p;
        function guardPage() {
          guard();
          const q=pagination();
          if (q && q.page===here.page && q.limit===here.limit && q.total!==here.total)
            throw new ListChanged(current+'列表总数持续变化，未确认结果。');
          if (!q || q.page!==here.page || q.limit!==here.limit)
            fail(current+'列表在读取时发生变化，未确认结果。');
        }
        status('正在核对“'+current+'”第 '+p.page+' 页，已找到 '+count()+' / '+wanted.size+' 单');
        const proof=new Set();
        const visit=async c=>{
          const visible=screenIDs(c,true);
          if (current!==paid && visible.some(id=>wanted.has(id) && !already.has(id) && !proof.has(id))) {
            // 画布滚动时两列可能分帧更新，单号和同一行的状态必须在两次读数中位置一致。
            const first=purchasedCanvasRows(c);
            await delay(200);
            guardPage();
            const second=purchasedCanvasRows(c);
            if (visible.join('/')!==screenIDs(c,true).join('/')) return [];
            for (const id of visible) {
              if (first.has(id) && first.get(id)===second.get(id)) proof.add(id);
            }
          }
          return visible;
        };
        const found=local=>batch.ids.every(id=>already.has(id) || matched.has(id) ||
          (local.has(id) && (current===paid || proof.has(id))));
        const ids=await pageIDs(current,p,{guard:guardPage,found},visit);
        guardPage();
        if (current!==paid && !canvas()) for (const id of purchasedRows()) proof.add(id);
        const visibleNow=screenIDs(canvas(),true);
        if (!visibleNow.length || visibleNow.some(id=>!ids.includes(id)) || ids.length>p.count)
          fail(current+'单号在读取时发生变化，未确认结果。');
        for (const id of ids) {
          if (seen.has(id)) fail(current+'分页中出现重复系统单号，未继续。');
          seen.add(id);
          if (wanted.has(id) && !already.has(id) && (current===paid || proof.has(id))) matched.add(id);
        }
        note(current+' · 第 '+p.page+' 页，累计核实原单 '+count()+' / '+wanted.size+' 单。');
        if (count()===wanted.size || !p.more) break;
        if (disabled(p.next)) fail(current+'列表还有下一页，但无法翻页。');
        tap(p.next);
        p=await ready(here.page+1);
        if (p.limit!==here.limit) fail(current+'翻页时每页条数变化。');
        if (p.total!==here.total) throw new ListChanged(current+'翻页时订单总数持续变化。');
      }
      if (!p.total) note(current+' · 列表暂时为空，累计核实 '+count()+' / '+wanted.size+' 单。');
      return matched;
    }
    safe(C);
    checkFailures();
    unchanged();
    note((pending.prior?'前批仍有待核订单':'未收到可单独核实的回执')+'，自动打开已采购，按 '+wanted.size+' 个完整系统单号核对。不重复提交。');
    // 各个主分类只进入一次，找到全部原单就结束，不循环刷新空列表。
    const matched=new Set();
    for (const name of categories) {
      if (matched.size===wanted.size) break;
      unchanged();
      safe();
      current=name;
      compactText='只读核对 · '+current;
      renderCompact();
      await chooseTab(current,inLedger);
      const result=await scan(matched);
      for (const id of result) matched.add(id);
    }
    guard();
    await chooseTab('待采购',()=>!mainSelected(current) && !!(tab(A)&&tab(B)&&tab(C)));
    unchanged();
    safe();
    checkFailures();
    if (await remainingInStage(C,batch,scope)) fail('已核对的原单仍在待提交采购中，未继续。');
    unchanged();
    safe(C);
    checkFailures();
    if (batch.failed!==null && failureCount(C)===null) fail('无法核实采购失败数量，请核查。');
    if (matched.size===wanted.size) note('已逐单核实全部 '+wanted.size+' 单的采购结果，已返回待采购。','ok');
    else {
      const msg='采购结果只核实 '+matched.size+' / '+wanted.size+' 单';
      if (!scope.waiting) fail(msg+'，已暂停，未重复提交。');
      note(msg+'，已返回待采购，未核实的订单不会再提交。');
    }
    return matched;
  }

  async function after(s,batch,scope) {
    let waitingResult=false;
    await until('等待'+labels[s]+'返回结果',()=>{
      const ds=dialogs();
      if (s===C) {
        const states=ds.map(purchaseLayer);
        const blocked=states.find(v=>v.block);
        if (blocked) fail(blocked.block);
        if (states.some(v=>v.wait) && !waitingResult) {
          waitingResult=true;
          status('已点击确认订单，等待 ERP 处理完成和采购回执。');
          note('确认后出现进度窗口，等待回执，不会重复点击。');
          describeDialogs();
        }
      } else if (ds.some(d=>isBad(txt(d)))) fail('ERP 的结果弹窗显示异常，请核查。');
      if (ds.length || busy()) return;
      return true;
    },550,orderWait(batch.ids.length),true);
    // 查询可以重读。提交或确认绝不自动重试。
    const checkFailures=()=>{
      scope.checkFailures?.();
      const now=failureCount(s);
      if (batch.failed!==null && now!==null && now>batch.failed)
        fail('ERP 的失败订单数增加，请先核查失败列表。');
    };
    checkFailures();
    if (s===B && receipt) return;
    let deadline=Date.now()+orderWait(batch.ids.length);
    let backoff=1500, previous=-1, attempt=0, fewest=batch.ids.length;
    while (true) {
      if (Date.now()>=deadline) fail('提交结果未能核实，请在 ERP 核查。不会重复提交。');
      const left=await remainingInStage(s,batch,scope);
      checkFailures();
      if (!left) {
        if (s===C) {
          safe(s);
          checkFailures();
          if (batch.failed!==null && failureCount(C)===null) fail('不能核对采购失败数量，已停止。');
          // 先做完预检清单；前一批没收到回执时，后到的通用提示不能替前一批作证。
          if (!receipt || pending.prior) {
            if (scope.waiting && !scope.allAttempted()) {
              note('原单已移出，缺少独立回执，保留单号到最后一次核对。');
              return new Set();
            }
            if (!pending.prior) {
              const untilReceipt=Math.min(deadline,Date.now()+1200);
              while (!receipt && Date.now()<untilReceipt) { await delay(180); check(); }
              safe(s);
              checkFailures();
              if (receipt) return;
            }
            const lookup=scope.waiting?{...batch,ids:scope.waiting()}:batch;
            task='本轮确认结束，核对采购结果';
            note('本轮原单均已点确认并移出待提交采购。停止发货操作，只核对一次结果。');
            // 分类切换、加载、滚动、翻页和返回待采购共用同一个期限。绝不延长到下一轮。
            lookupUntil=Date.now()+45000;
            try { return await verifyPurchased(lookup,scope,checkFailures); }
            catch(e) { fail('采购回执无法单独核实。'+e.message); }
            finally { lookupUntil=0; }
          }
        }
        return;
      }
      if (left<fewest) {fewest=left;deadline=Date.now()+orderWait(left);}
      if (left!==previous) {backoff=1500;previous=left;}
      const wait=Math.min(backoff,deadline-Date.now());
      if (wait<=0) fail('仍有 '+left+' 单未移出“'+s+'”，请在 ERP 核查。不会重复提交。');
      const msg='“'+s+'”中仍有本次 '+left+' / '+batch.ids.length+' 单，'+Math.ceil(wait/1000)+' 秒后只查状态';
      status(msg);
      note('第 '+(++attempt)+' 次核对 · '+msg);
      await delay(wait);
      backoff=Math.min(30000,backoff*2);
    }
  }
  async function perform(s,batch,scope) {
    const ids=batch.ids;
    task=labels[s]+' '+ids.length+' 单';
    ownRecord();
    scope.checkFailures();
    await selectPage(s,batch);
    ownRecord();
    scope.checkFailures();
    const trigger=requireButton(labels[s]);
    batch.failed=failureCount(s);
    receipt=false;
    saveMarker(labels[s],ids.length);
    tap(trigger); note('已点击“'+labels[s]+'”一次');
    if (s===A) await confirmStep('确定',ids,s);
    if (s===B) await confirmStep('关闭',ids,s);
    if (s===C) {
      const first=await confirmStep('提交订单',ids,s,null,!!batch.pageIds);
      await confirmStep('确认订单',ids,s,first);
      submittedPage=null;
      scope.confirmed(ids);
    }
    const matched=await after(s,batch,scope);
    check();
    ownRecord();
    if (s===C) scope.verified(matched||ids);
    keepUnverified(scope.waiting().length);
    note(s===B?'面单弹窗已关闭，继续核对采购状态。':ids.length+' 单已移出“'+s+'”。','ok');
    task='';
  }
  let runSummary='';
  async function execute(fresh=false) {
    if (!plan) fail('请先预检。');
    const {items:expected,at}=plan; snapshot=plan.snapshot; plan=null;
    if (Date.now()-at>15*60000) fail('预检时间已超过 15 分钟，请重新预检。');
    safe();
    if (!fresh) {
      $('progress').textContent='正在复核全部单号，尚未提交';
      note('启动前复核 '+expected.size+' 单，检查是否已手动处理。');
    }
    const deferred=new Set();
    const items=fresh?expected:await stableList('待采购',()=>collect(expected,deferred));
    if (deferred.size) note('启动复核时发现 '+deferred.size+' 个新单号，已排除，仍按预检的 '+items.size+' 单执行。');
    if (marker()) fail('其他窗口已有待核查操作，已停止。');
    $('progress').textContent='已复核 '+items.size+' 单，正在自动处理';
    const done=new Set(), used=stages.map(()=>new Set()), attempted=used[2];
    const baseline=failureCount(C);
    let step='处理中';
    const progress=()=>{
      runSummary='本批 '+items.size+' 单 · 已核实 '+done.size+' · 已点确认待核实 '+(attempted.size-done.size)+' · 未点确认 '+(items.size-attempted.size);
      $('progress').textContent=runSummary;
      compactText=(attempted.size>done.size?'已点确认':step)+' '+attempted.size+'/'+items.size;
      renderCompact();
    };
    const scope={
      wasConfirmed:id=>attempted.has(id),
      confirmed(ids) { for (const id of ids) attempted.add(id); progress(); },
      verified(ids) { for (const id of ids) done.add(id); progress(); },
      waiting:()=>[...attempted].filter(id=>!done.has(id)),
      allAttempted:()=>attempted.size===items.size,
      checkFailures() {
        const now=failureCount(C);
        if (baseline!==null && now!==null && now>baseline) fail('ERP 的采购失败订单数增加，请先核查失败列表。');
      },
      defer(s,ids) {
        const before=deferred.size;
        for (const id of ids) if (!items.has(id)) deferred.add(id);
        if (deferred.size>before) note('“'+s+'”发现 '+(deferred.size-before)+' 个预检外单号，留到下次预检。本批仍为 '+items.size+' 单。');
      }
    };
    progress();
    note('开始处理已预检的 '+items.size+' 单。');
    let lastProgress=Date.now(),interval=1200;
    async function nextBatch(s,index) {
      let p=await openStage(s);
      scope.checkFailures();
      while (p.total) {
        const batch=await batchOn(s,p);
        const pageIds=batch.ids;
        scope.defer(s,pageIds);
        const original=pageIds.filter(id=>items.has(id));
        if (original.some(x=>attempted.has(x) || stages.indexOf(items.get(x))>index))
          fail('出现已经处理过或状态倒退的订单，请核查。');
        const ids=original.filter(id=>!used[index].has(id));
        if (s!==B && ids.length!==original.length) fail('检测到重复单号，已阻止再次提交。');
        if (!ids.length) {
          if (p.more) { p=await nextPage(s,p); continue; }
          return;
        }
        if (ids.length!==pageIds.length) {
          batch.pageIds=pageIds;
          batch.ids=ids;
          note('“'+s+'”同页只勾本批 '+ids.length+' 单，跳过 '+(pageIds.length-ids.length)+' 单。');
        }
        return batch;
      }
    }
    async function processStage(s,index) {
      step=['申请运单','下载面单','采购中'][index];
      progress();
      while (true) {
        const batch=await stableList(s,()=>nextBatch(s,index));
        if (!batch) return;
        await perform(s,batch,scope);
        if (s!==C) batch.ids.forEach(x=>used[index].add(x));
        if (s===C && scope.waiting().length) {
          note(runSummary+'。'+(scope.allAttempted()?'':'继续处理其余原单，待核单不会再提交。'));
        }
        lastProgress=Date.now(); interval=1200;
        progress();
        if (s===B || !batch.more || scope.allAttempted()) return;
      }
    }
    await processStage(A,0);
    while (!scope.allAttempted()) {
      await processStage(B,1);
      await processStage(C,2);
      if (scope.allAttempted()) break;
      const left=items.size-attempted.size;
      if (Date.now()-lastProgress>=orderWait(left)) {
        fail('仍有 '+left+' 单未进入或未完成采购，请检查运单和失败列表。不会重复提交。');
      }
      status('还有 '+left+' 单在等待状态变化，仅刷新查询');
      await delay(interval);
      interval=Math.min(15000,interval*1.7);
    }
    if (done.size!==items.size)
      fail('本轮发货操作已结束，仍有 '+(items.size-done.size)+' 单待核查。已停止查询，请看 ERP 订单日志，勿重复提交。');
    compactText='已完成 '+done.size+' 单';
    status(done.size+' 单已执行到确认订单，并移出待提交采购。','ok');
    if (deferred.size) $('progress').textContent='已核对本批 '+done.size+' 单。另有 '+deferred.size+' 个预检外单号，未处理。';
    note(runSummary+'。已完成本批，请在 ERP 核对已采购和失败列表。','ok');
  }
  let displayedMarker=null, waitingForUser=false;
    // 从打开的第二步接续。仅核对当前已经选好的整页，不调用预检、全选或提交订单。
  // 旧标记只有动作和数量，必须由用户核对本页平台单号、总额并明确填写整批数量。
  let resumeReview=null, submittedPage=null;
  function resumeAvailable(m) {
    return m?.action==='提交订单' && !m.partial && Number.isSafeInteger(m.count) && m.count>0;
  }
  function resumeUnchanged(raw) {
    if (!raw || JSON.stringify(marker())!==raw) fail('中断记录已变化，请重新核对本页。');
  }
  function resumeInfo(raw,full=null) {
    resumeUnchanged(raw);
    const old=JSON.parse(raw);
    if (!resumeAvailable(old)) fail('上次操作不是等待确认的提交步骤，不能重复确认。');
    safe(C,true);
    const ds=dialogs();
    if (ds.length!==1) fail('请保持原来的“发起采购”确认页打开，等转圈结束后再核对。');
    const d=ds[0], x=purchaseText(d).normalize('NFKC');
    const layer=purchaseLayer(d);
    if (layer.block) fail(layer.block);
    if (layer.wait) fail('采购页仍在加载，请稍后核对本页。');
    const b=button('确认订单',d);
    if (!d.matches('.el-drawer,[role=dialog]') || !/发起采购/.test(x+(d.getAttribute('aria-label')||'')) ||
        !onScreen(b) || disabled(b) || !onScreen(button('返回上一步',d)) || button('提交订单',d))
      fail('当前没有可用的第二步“确认订单”。不会从头提交。');
    const rectB=rect(b), hit=document.elementFromPoint?.(rectB.left+rectB.width/2,rectB.top+rectB.height/2);
    if (!hit || !b.contains(hit)) fail('确认按钮被挡住了。请移开助手或其他窗口，再核对本页。');
    const counts=orderCounts(x);
    if (counts.length!==1 || counts[0]!==old.count) fail('本页订单数与中断记录不符，不能续接。');
    const amounts=Array.from(x.matchAll(/订单金额总计:?([¥￥]?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?![\d.,])/g));
    if (amounts.length!==1) fail('无法准确读取订单金额总计，不确认。');
    const price=amounts[0][2].replace(/,/g,'')+'.'+(amounts[0][3]||'').padEnd(2,'0');
    if (!Number.isSafeInteger(Number(price.replace('.',''))) || Number(price)<=0) fail('订单金额需要人工核查。');
    const platform=Array.from(x.matchAll(/平台单号:?(\d{9,40})(?!\d)/g),m=>m[1]);
    if (platform.length!==old.count || new Set(platform).size!==old.count)
      fail('本页平台单号不完整或有重复，不能确认整批。');
    // 平台单号用于用户核对，最终回查必须使用背后原列表中的系统单号。
    const pg=pagination(), visibleIds=screenIDs(canvas()), ids=full||visibleIds, scope=filters();
    if (!pg || pg.count!==old.count || !visibleIds.length || ids.length>old.count ||
        (full && (ids.length!==old.count || visibleIds.some(id=>!ids.includes(id)))) ||
        new Set(ids).size!==ids.length || header()?.state!=='checked')
      fail('无法核实原列表的整页勾选和系统单号，未确认。请先查看 ERP 订单日志。');
    if (submittedPage && (submittedPage.raw!==raw || submittedPage.scope!==scope ||
        submittedPage.ids.length!==ids.length || ids.some(id=>!submittedPage.ids.includes(id))))
      fail('本页与上次提交时的清单不一致，未确认。');
    const key=JSON.stringify([pg.page,pg.total,pg.limit,platform,price,scope,x]);
    return {d,b,pg,raw,platform,ids,price,scope,key,count:old.count};
  }
  // 加载层可以覆盖确认页。读到金额和单号后锁住它们，直到可以安全地点击。
  function drawerQuote(d) {
    const x=purchaseText(d).normalize('NFKC');
    const total=x.match(/订单金额总计:?[¥￥]?(\d[\d,]*(?:\.\d{1,2})?)/)?.[1];
    return total?{d,total,key:JSON.stringify([total,orderCounts(x),Array.from(x.matchAll(/平台单号:?(\d{9,40})/g),m=>m[1])])}:null;
  }
  let shownQuote=null;
  async function readDrawer(raw,quote) {
    const old=JSON.parse(raw);
    let noticed=false;
    const initial=await until('等待采购页完成加载',()=>{
      resumeUnchanged(raw);
      const ds=dialogs(), states=ds.map(purchaseLayer);
      const unsafe=states.find(v=>v.block);
      if (unsafe) fail(unsafe.block);
      const sheet=ds.find(d=>button('确认订单',d)&&button('返回上一步',d));
      const now=sheet&&drawerQuote(sheet);
      if (quote && now && (quote.d!==sheet || quote.key!==now.key))
        fail('本页单号或金额发生变化，请核查，未确认。');
      if (!quote && now && Number(now.total.replace(/,/g,''))>0) quote=now;
      if (busy() || states.some(v=>v.wait) || sheet && (disabled(button('确认订单',sheet)) || !now || !Number(now.total.replace(/,/g,''))) ||
          !sheet && ds.some(d=>button('提交订单',d))) {
        if (!noticed) {note('等待采购窗口加载完成，不会再次提交。');noticed=true;}
        status('等待 ERP 加载确认页，暂不点击。');
        return;
      }
      if (!sheet) fail('没有找到第二步确认页，未执行任何提交。');
      return resumeInfo(raw);
    },550,orderWait(old.count),true);
    let ids=initial.ids;
    if (ids.length<initial.count) {
      note('原列表首屏可见 '+ids.length+' / '+initial.count+' 单，自动滚动核对其余系统单号。');
      ids=await pageIDs(C,initial.pg);
    }
    const verified=resumeInfo(raw,ids);
    if (initial.key!==verified.key || initial.d!==verified.d || initial.b!==verified.b ||
        initial.ids.some(id=>!ids.includes(id))) fail('核对时确认页或原列表已变化，未确认。');
    return verified;
  }
  function resumeButtons() {
    const r=resumeReview, count=$('resumeCount').value.trim();
    $('resumeApprove').disabled=running || !r || count!==String(r.count);
    if (!r) return;
    $('resumeHint').textContent=count && count!==String(r.count)?
      '本页有 '+r.count+' 单，不能只确认 '+count.replace(/\D/g,'').slice(0,4)+' 单。请勿确认整批。':
      '请核对以上单号并确认尚未采购。下方按钮将一次确认本页全部订单，可能产生费用。';
  }
  function resumeControls(interrupted) {
    if (resumeReview && displayedMarker!==resumeReview.raw) resumeReview=null;
    const review=!!resumeReview && !running;
    $('resumeBox').hidden=!review;
    $('resume').hidden=running || review || !resumeAvailable(interrupted);
    $('resume').disabled=$('resume').hidden;
    $('resumeNow').hidden=$('resume').hidden;
    $('resumeNow').disabled=$('resumeNow').hidden;
    if (!$('resumeNow').hidden) {
      const sheet=dialogs().find(d=>button('确认订单',d)&&button('返回上一步',d));
      shownQuote=sheet?drawerQuote(sheet):null;
      if (shownQuote && !Number(shownQuote.total.replace(/,/g,''))) shownQuote=null;
      $('resumeNow').textContent='核对并确认本页全部 '+interrupted.count+' 单'+(shownQuote?' · ¥'+shownQuote.total:'');
    }
    $('clear').hidden=!interrupted || running || review;
    if (review) {
      const r=resumeReview;
      $('resumeSum').textContent='本页共 '+r.count+' 单，合计 ¥'+r.price;
      $('resumeIds').textContent=r.platform.join('\n');
      $('resumeApprove').textContent='确认本页全部 '+r.count+' 单 · ¥'+r.price;
    } else {
      $('resumeSum').textContent=''; $('resumeIds').textContent=''; $('resumeCount').value='';
    }
    resumeButtons();
  }
  async function continueDrawer(mode,raw,approved) {
    const approving=mode==='approve' || mode==='direct';
    const initial=mode==='approve'?approved:await readDrawer(raw,mode==='direct'?shownQuote:null);
    if (!initial || initial.raw!==raw) fail('请先核对当前确认页。');
    if (mode==='direct' && !submittedPage && initial.platform.some(id=>!initial.ids.includes(id)))
      fail('平台单号与原系统单号不能逐一对应。请用“仅核对本页单号和金额”人工核对，不用重新提交。');
    const compare=()=>{
      const now=resumeInfo(raw,initial.ids);
      if (now.key!==initial.key || now.b!==initial.b || now.d!==initial.d)
        fail('订单、金额、筛选或窗口已变化，未确认。请重新核对。');
      return now;
    };
    await until('核对当前确认页的订单和总额',compare,550,8000);
    check();
    const current=compare();
    if (!approving) {
      resumeReview=current;
      status('已读取确认页，请核对单号、数量和金额。');
      $('progress').textContent='只读核对完成。没有重新提交，也未点击确认。';
      note('已读取本页 '+current.count+' 单，等待本人核对。');
      return;
    }
    const batch={ids:current.ids,failed:failureCount(C)};
    snapshot=current.scope;
    receipt=false;
    task='续接确认 '+current.count+' 单';
    resumeUnchanged(raw);
    const prior=JSON.parse(raw).prior||0;
    saveMarker('确认订单',current.count,{prior});
    const sent=JSON.stringify(pending);
    tap(current.b);
    note('已点击“确认订单”一次。没有重放提交订单。');
    $('progress').textContent='正在核查 ERP 回执和原单去向。';
    await after(C,batch,{defer(){}});
    check();
    resumeUnchanged(sent);
    keepUnverified(prior);
    submittedPage=null;
    status('已核实本页 '+current.count+' 单的采购结果，原单已移出待提交采购。','ok');
    $('progress').textContent=prior?'前批还有 '+prior+' 单待核实，已保留中断记录。':'仅续接了本页，没有处理其他订单。';
    note('已完成本页续接，共 '+current.count+' 单。','ok');
  }
  $('resume').onclick=()=>{ if (!running && displayedMarker) start(false,null,'inspect'); };
  $('resumeNow').onclick=()=>{ if (!running && displayedMarker && !$('resumeNow').disabled) start(true,null,'direct'); };
  $('resumeCount').oninput=resumeButtons;
  $('resumeApprove').onclick=()=>{
    if (running || !resumeReview || $('resumeCount').value.trim()!==String(resumeReview.count)) return;
    start(true,null,'approve');
  };
  $('resumeCancel').onclick=()=>{
    if (running) return;
    resumeReview=null;
    status('已退出本页核对。没有确认，原中断保护仍有效。');
    controls();
  };

  // 恢复只等用户处理遗留窗口和勾选。此处不操作弹窗、不选择订单，不重放提交。
  async function waitForCleanList(unchanged) {
    let last='', stable=0;
    const deadline=Date.now()+limitMs();
    waitingForUser=true;
    try {
      while (true) {
        check();
        unchanged();
        const ds=dialogs();
        let hint='';
        if (ds.length) {
          const d=ds[0];
          const purchase=ds.length===1 && d.matches('.el-drawer,[role=dialog]') &&
            /发起采购/.test(dialogText(d)+d.getAttribute('aria-label')) && button('取消',d);
          if (!purchase) fail('ERP 还有未处理的弹窗，请先核查并关闭。未点击任何订单按钮。');
          if (button('确认订单',d)) hint='已到采购确认页。请先核对订单日志，处理并关闭“发起采购”窗口。不要重复提交。';
          else if (button('提交订单',d)) hint='请先核对订单日志，再用“发起采购”窗口右上角的 × 关闭窗口。无需再次提交。';
          else fail('采购窗口的步骤不明确，请先核查并关闭窗口。');
        } else if (busy()) {
          hint='等待 ERP 加载完成。';
        } else {
          const mark=header()?.state;
          if (mark==='checked' || mark==='partial')
            hint='列表仍有勾选。请取消已选订单，让表头方框变空。';
        }
        if (!hint) {
          if (!last) return;
          stable ||= Date.now();
          if (Date.now()-stable>=650) {
            note('已回到未勾选的订单列表，自动继续预检。');
            return;
          }
        } else {
          stable=0;
          if (hint!==last) {
            last=hint;
            status(hint);
            renderCompact();
            $('progress').textContent='已在等待，处理好后自动预检。无需再点按钮，不会自动采购。';
            note(hint);
            if (ds.length) describeDialogs();
          }
        }
        if (Date.now()>=deadline) fail('等待页面就绪超时，中断保护仍有效。'+last);
        await delay(260);
      }
    } finally { waitingForUser=false; renderCompact(); }
  }
  // 收起栏与完整面板共用任务、预检清单和中断保护。它不提供解除中断的快捷入口。
  let compactText='';
  const quickBar=()=>$('body').hidden;
  function renderCompact() {
    const folded=quickBar(), state=$('compactState'), launch=$('compactStart'), halt=$('compactStop');
    const review=!!displayedMarker || !!resumeReview;
    const bad=$('status').classList.contains('bad');
    const blocked=review || (bad && !stopped);
    $('grip').classList.toggle('compact',folded);
    $('name').hidden=folded;
    state.hidden=!folded;
    launch.hidden=launch.disabled=!folded || running || blocked;
    halt.hidden=!folded || !running;
    halt.disabled=halt.hidden || stopped;
    if (!folded) return;
    launch.textContent=demo?'一键模拟':'一键发货';
    launch.title=demo?'仅处理演练订单':(plan?'按预检清单处理 '+plan.items.size+' 单':'预检当前筛选的订单')+'并自动确认采购，可能产生费用';
    let text=compactText||$('name').textContent;
    let tone='';
    if (running) {
      if (stopped) text='停止中';
      else if (waitingForUser) text='请展开处理';
    } else if (blocked) {
      text=review?'待核查 · 请展开':'已暂停 · 请展开';
      tone='bad';
    } else if (stopped) {
      text='已停止';
    } else if (plan) {
      text='已预检 '+plan.items.size+' 单';
    } else if (compactText) {
      tone='ok';
    } else if ($('setupHint').textContent) {
      text='需重载扩展 · 展开';
      tone='bad';
    }
    const edge=$('edgeTab');
    if (state.textContent!==text) state.textContent=text;
    state.dataset.tone=tone;
    state.title=(!running && review && $('notice').textContent) || runSummary || $('status').textContent;
    const progress=text.match(/\d+\/\d+/)?.[0];
    let label=demo?'模拟':'发货';
    if (running) label=stopped?'停止中':waitingForUser?'待处理':progress?.length<=5?progress:'运行中';
    else if (blocked) label=review?'待核查':'暂停';
    else if (stopped) label='已停止';
    else if (plan) label='已预检';
    else if (tone==='bad') label='需重载';
    else if (tone==='ok') label=text==='暂无订单'?'无订单':'完成';
    edge.dataset.tone=running?(waitingForUser?'bad':'busy'):tone;
    $('edgeLabel').textContent=label;
    edge.setAttribute('aria-label','发货助手，'+text+'，悬停或点击显示快捷栏');
  }
  function controls() {
    const interrupted=marker();
    displayedMarker=interrupted?JSON.stringify(interrupted):null;
    $('preview').disabled=running||!!interrupted;
    $('run').disabled=running||!plan||!!interrupted;
    $('run').hidden=!plan || !!interrupted;
    $('auto').hidden=running||!!plan||!!interrupted;
    $('auto').disabled=$('auto').hidden;
    if (demo) $('auto').textContent='一键模拟预检和确认';
    $('stop').disabled=!running;
    $('timeout').disabled=running;
    $('clear').hidden=!interrupted||running;
    $('dismiss').disabled=running;
    if (!plan&&!running) $('run').textContent=demo?'模拟执行':'启动并自动确认';
    resumeControls(interrupted);
    $('autoRecovery').hidden=!interrupted||running||!!resumeReview||!!dialogs().length;
    $('autoRecovery').disabled=$('autoRecovery').hidden;
    $('notice').textContent=interrupted&&!running && !resumeReview?(interrupted.held?'本轮还有 '+interrupted.count+' 单已点确认，结果未核实。':'上次在 '+interrupted.time+' 操作“'+interrupted.action+'” '+interrupted.count+' 单，结果未核实。')+
      (interrupted.prior?'另有前批 '+interrupted.prior+' 单已点确认待核实。':'')+
      (interrupted.partial?'上次只选了本页部分订单，无法按整页续接。请核对原确认页和 ERP 记录，不要重复提交。':
       resumeAvailable(interrupted)?'若仍在确认页，请核对本页后继续，无需再次提交。':'请先查 ERP 订单日志。已尝试的确认不会自动重试。'):'';
    renderCompact();
  }
  function stop() {
    if (!running) return;
    stopped=true;
    status('停止中，不会再执行新的操作。','bad');
    $('stop').disabled=true;
    renderCompact();
  }
  function trackUser(e) {
    if (!running || !e.isTrusted || e.composedPath().includes(host)) return;
    if (waitingForUser && !submitting) return;
    if (e.type==='keydown' && !e.isComposing) {
      const switchKey=(e.ctrlKey || e.metaKey) && !e.altKey &&
        (['Tab','PageUp','PageDown'].includes(e.key) || /^[1-9tTnN]$/.test(e.key));
      if (switchKey || (e.altKey && e.key==='Tab')) return;
    }
    if (!submitting && (e.type==='wheel' || (e.type==='keydown' && ['Control','Shift','Alt','Meta','Tab','PageUp','PageDown','ArrowUp','ArrowDown','Home','End'].includes(e.key)))) return;
    if (e.type!=='keydown' || !['Shift','Alt','Control','Meta'].includes(e.key)) stop();
  }
  // 只向本扩展发送本次运行的标识，不发送订单号、店铺或页面内容。
  async function enableBackgroundFrames() {
    if (demo || !globalThis.chrome?.runtime?.sendMessage) return;
    const run=crypto.randomUUID();
    const finish=()=>document.dispatchEvent(new Event('wm-stop-frames-'+run));
    try {
      const ready=await chrome.runtime.sendMessage({type:'wm-start-frames',run});
      if (!ready) note('后台画布辅助未启用。若页面重绘缓慢，请切回订单页。');
    } catch {
      note('扩展未响应后台画布请求，建议保持订单页可见。');
    }
    return finish;
  }
  async function start(live,recovery=null,resumeMode='',auto=false) {
    if (running) return;
    if (live && !demo && document.hidden) {
      status('请在订单页启动本次任务。启动后可切到其他标签页。','bad');
      renderCompact();
      return;
    }
    const approved=resumeReview, priorMarker=displayedMarker;
    runSummary='';
    compactText=resumeMode?'核对确认页':recovery?'核查中':live&&!auto?'复核中':'预检中';
    $('elapsed').textContent='0 秒';
    resumeReview=null;
    running=true; submitting=live; stopped=false; observedError=''; task=''; phase=recovery?'正在核对上次中断':live?'正在启动':'准备预检'; since=Date.now();
    if (resumeMode) {
      plan=null; snapshot='';
      phase=live?'正在复核本页确认信息':'正在读取原采购确认页';
      $('progress').textContent=live?'仅续接当前页的确认动作':'本步只读，不提交或确认采购';
      note(phase);
    } else if (!live || auto) {
      plan=null;
      if (!recovery) $('log').replaceChildren();
      $('progress').textContent=auto?'正在预检，核对通过后会自动确认采购。可随时停止。':'预检不会勾选、申请或提交';
      note('西之月发货助手 '+VERSION+' · '+(demo?'离线演练':'ERP 订单管理'));
      if (recovery) note('已选择核查后重新预检，重新读取三个分类，不重放上次的操作。');
    }
    controls();
    const obs=listen();
    let finishFrames;
    timer=setInterval(()=>{$('elapsed').textContent=seconds()+' 秒';},500);
    const locked=async lock=>{
      if (!lock) fail('已有另一个窗口在执行，请勿同时运行。');
      check();
      finishFrames=await enableBackgroundFrames();
      check();
      if (resumeMode) return continueDrawer(resumeMode,priorMarker,approved);
      if (auto) {
        const unchanged=()=>{
          check();
          if ((marker()?JSON.stringify(marker()):null)!==recovery)
            fail('中断记录已变化，已停止一键发货。');
        };
        unchanged();
        ensureNoDialog();
        note('一键发货已启动，预检通过后自动执行当前筛选的订单。');
        await preview(true);
        safe();
        unchanged();
        if (recovery) { saveMarker(null); submittedPage=null; }
        if (!plan) {
          $('progress').textContent='没有需要处理的订单，未提交。';
          return;
        }
        return execute(true);
      }
      if (recovery && !live) {
        const unchanged=()=>{
          if (JSON.stringify(marker())!==recovery) fail('中断记录已变化，请查看最新提示后再核查。');
        };
        unchanged();
        await waitForCleanList(unchanged);
        check();
        unchanged();
        $('progress').textContent='正在重查三个分类，预检不会勾选、申请或提交';
        await preview(true);
        safe();
        unchanged();
        saveMarker(null);
        submittedPage=null;
        note('重新预检已完成，中断提示已解除。没有自动启动。','ok');
        return;
      }
      if (marker()) fail('上一次操作结果待核查。');
      if (live) await execute(); else await preview();
    };
    try {
      if (demo) await locked(true);
      else {
        if (!navigator.locks?.request) fail('当前环境不支持跨标签防重，请使用 Edge 或 Chrome。');
        await navigator.locks.request(ROOT,{ifAvailable:true},locked);
      }
    } catch(e) {
      plan=null; resumeReview=null;
      const where=task||phase;
      status(e.message||'执行出错，请核查 ERP。','bad');
      if (recovery && !auto) $('progress').textContent='预检未完成，中断保护仍有效。没有重放上次操作。';
      if (auto) $('progress').textContent='一键发货已停止。请查看上方原因和运行记录。';
      if (runSummary) { $('progress').textContent=runSummary; note(runSummary); }
      if (resumeMode) $('progress').textContent='续接已停止。请核查 ERP 记录，勿重复提交。';
      note('已停在 '+where+' · '+(e.message||'未知错误'),'bad');
      describeDialogs();
      reportView('停止检查');
      if (live || !$('log').querySelector('[data-incident]')) {
        for (const row of $('log').querySelectorAll('[data-incident]')) row.removeAttribute('data-incident');
        for (const row of Array.from($('log').children).slice(-18)) row.dataset.incident='1';
      }
    } finally {
      finishFrames?.();
      obs.disconnect(); running=false; submitting=false; clearInterval(timer); $('elapsed').textContent=seconds()+' 秒';
      if (resumeMode && !marker()) compactText=live?'续接完成':'';
      controls();
    }
  }
  $('preview').onclick=()=>start(false);
  $('auto').onclick=()=>{if (!running && !displayedMarker && !plan) start(true,null,'',true);};
  $('autoRecovery').onclick=()=>{if (!running && displayedMarker && !$('autoRecovery').hidden) start(true,displayedMarker,'',true);};
  $('run').onclick=()=>start(true);
  $('stop').onclick=stop;
  $('compactStart').onclick=e=>{
    if (running || displayedMarker || !quickBar() || $('compactStart').disabled || e.detail>1) return;
    // 已有预检结果时只启动原清单，不把之后进来的新单加入本轮。
    $(plan?'run':'auto').click();
  };
  $('compactStop').onclick=()=>{
    if (quickBar() && running && !stopped) stop();
  };
  $('clear').onclick=()=>{ if (!running && displayedMarker) start(false,displayedMarker); };
  $('logs').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob(['\ufeff'+Array.from($('log').children,e=>e.textContent).join('\r\n')],{type:'text/plain;charset=utf-8'}));
    a.download='西之月运行记录-'+Date.now()+'.txt'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  };
  for (const event of ['pointerdown','keydown','wheel']) document.addEventListener(event,trackUser,true);
  const visibility=()=>{
    if (running && !stopped) note(document.hidden?'已切到后台，继续处理原清单。':'已回到订单页，任务继续。');
  };
  // 切标签只改变可见性。真正离开页面时作废任务，缓存恢复也不重放。
  const leave=()=>{
    plan=null; resumeReview=null; stop();
    if (!demo) disposePanel();
  };
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('pagehide',leave);
  function releasePanel() {
    // 在同一文档切到其他菜单也算离开。运行中不能从订单页强制关闭助手。
    if (!demo && (!url() || !host.isConnected)) leave();
    else if (!running) disposePanel();
  }
  function disposePanel() {
    host.removeEventListener('wm-release-panel',releasePanel);
    for (const event of ['pointerdown','keydown','wheel']) document.removeEventListener(event,trackUser,true);
    document.removeEventListener('visibilitychange',visibility);
    window.removeEventListener('pagehide',leave);
    disposeDrag();
    host.remove();
  }
  $('dismiss').onclick=()=>{
    if (running) return;
    onDismiss?.();
    releasePanel();
  };
  host.addEventListener('wm-release-panel',releasePanel);
    const disposeDrag = (() => {
    const grip=$('grip'), key=ROOT+'-position', view=window.visualViewport;
    const events=new AbortController();
    const on=(el,name,fn)=>el?.addEventListener(name,fn,{signal:events.signal});
    const fold=$('fold'), body=$('body');
    const shell=$('shell'), edge=$('edgeTab');
    // 小标签和快捷栏共用停靠角。只有点击“展开”才显示详情并恢复原位置。
    let preferred=null, drag=null, dock={right:true,bottom:true};
    let hoverTimer, inside=false;
    const peeking=()=>shell.dataset.view==='peek';
    // 只记录当前标签页的位置。不支持会话存储时仍可移动。
    try {
      const saved=JSON.parse(sessionStorage.getItem(key));
      if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) preferred=saved;
    } catch {}
    function save() {
      try {
        if (preferred) sessionStorage.setItem(key,JSON.stringify(preferred));
        else sessionStorage.removeItem(key);
      } catch {}
    }
    const bounds=()=>({
      w:view?.width || document.documentElement.clientWidth || innerWidth,
      h:view?.height || document.documentElement.clientHeight || innerHeight,
      left:view?.offsetLeft || 0,top:view?.offsetTop || 0
    });
    function nearestCorner() {
      const r=rect(host),{w,h,left,top}=bounds();
      return {right:r.left+r.width/2>=left+w/2,bottom:r.top+r.height/2>=top+h/2};
    }
    // 展开位置与收起后的停靠角独立，调整视口时保持各自的定位方式。
    function place(point=drag?.point) {
      shell.toggleAttribute('data-left',!!dock && !dock.right);
      const {w,h,left,top}=bounds();
      const {width,height}=rect(host);
      point ??= dock ? {x:dock.right?left+w-width-8:left+8,y:dock.bottom?top+h-height-8:top+8} : preferred;
      const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
      const x=clamp(point?.x ?? left+w-width-18,left+8,left+w-width-8);
      const y=clamp(point?.y ?? top+h-height-20,top+8,top+h-height-8);
      Object.assign(host.style,{left:x+'px',top:y+'px',right:'auto',bottom:'auto'});
      return {x,y};
    }
    function fit() {
      const {w,h}=bounds();
      host.style.setProperty('--wm-view-w',w+'px');
      host.style.setProperty('--wm-view-h',h+'px');
      place();
    }
    function finish(e) {
      if (!drag || (e?.pointerId!=null && e.pointerId!==drag.id)) return;
      const {id,point}=drag;
      drag=null;
      grip.classList.remove('moving');
      if (grip.hasPointerCapture?.(id)) grip.releasePointerCapture(id);
      if (!point) return;
      if (dock) {
        dock=nearestCorner();
        place();
        if (peeking() && !inside) scheduleClose();
      } else {
        preferred=point;
        save();
      }
    }
    function display(mode) {
      clearTimeout(hoverTimer);
      const hidden=mode!=='pinned';
      shell.dataset.view=mode;
      edge.hidden=mode!=='tab';
      edge.setAttribute('aria-expanded',String(mode!=='tab'));
      body.hidden=hidden;
      renderCompact();
      fold.textContent=hidden?'展开':'收起';
      fold.title=hidden?'展开并回到原位置':'收起到最近的角落';
      fold.setAttribute('aria-expanded',String(!hidden));
      place();
    }
    function collapse(hidden) {
      finish();
      if (!hidden) dock=null;
      else if (!dock) dock=nearestCorner();
      display(hidden?'tab':'pinned');
    }
    function scheduleClose() {
      clearTimeout(hoverTimer);
      if (inside || !peeking() || drag) return;
      hoverTimer=setTimeout(()=>{
        if (inside || !peeking() || drag || ui.activeElement?.matches(':focus-visible')) return;
        display('tab');
      },350);
    }
    on(host,'pointerenter',e=>{
      if (e.pointerType==='touch') return;
      inside=true;
      clearTimeout(hoverTimer);
      if (edge.hidden || drag || e.buttons) return;
      hoverTimer=setTimeout(()=>{
        if (inside && !edge.hidden && !drag && host.isConnected) display('peek');
      },140);
    });
    on(host,'pointerleave',()=>{inside=false; scheduleClose();});
    on(host,'pointercancel',()=>{inside=false; scheduleClose();});
    on(ui,'focusout',()=>{if (!inside && peeking()) scheduleClose();});
    on(edge,'click',()=>{
      if (edge.hidden) return;
      display('peek');
      grip.focus({preventScroll:true});
    });
    on(ui,'keydown',e=>{
      if (e.key!=='Escape' || !edge.hidden || drag || e.target.closest('input,select,textarea,[contenteditable]')) return;
      e.preventDefault();
      e.stopPropagation();
      collapse(true);
      edge.focus({preventScroll:true});
    });
    fold.onclick=()=>collapse(!body.hidden);
    on(host,'wm-show',e=>{
      e.preventDefault();
      clearTimeout(hoverTimer);
      if (edge.hidden) collapse(true);
    });
    function reset() {
      if (drag) return;
      if (dock) {dock={right:true,bottom:true};place();return;}
      preferred=null;
      place();
      save();
    }
    on(grip,'pointerdown',e=>{
      if (drag || e.button!==0 || e.isPrimary===false || e.target.closest('button')) return;
      const r=rect(host);
      grip.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,dx:e.clientX-r.left,dy:e.clientY-r.top};
      grip.classList.add('moving');
      e.stopPropagation();
    });
    on(grip,'pointermove',e=>{
      if (!drag || drag.id!==e.pointerId) return;
      drag.point=place({x:e.clientX-drag.dx,y:e.clientY-drag.dy});
      e.stopPropagation();
    });
    for (const name of ['pointerup','pointercancel','lostpointercapture']) on(grip,name,finish);
    on(window,'blur',()=>{finish();inside=false;scheduleClose();});
    on(grip,'dblclick',e=>{
      if (!e.target.closest('button')) {e.stopPropagation();reset();}
    });
    on(grip,'keydown',e=>{
      if (e.target!==grip || drag || e.altKey || e.metaKey || e.ctrlKey) return;
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if (!delta && e.key!=='Home') return;
      e.preventDefault();
      e.stopPropagation();
      if (!delta) return reset();
      if (dock) {
        if (delta[0]) dock.right=delta[0]>0;
        if (delta[1]) dock.bottom=delta[1]>0;
        place();
        return;
      }
      const r=rect(host), step=e.shiftKey?1:16;
      preferred=place({x:r.left+step*delta[0],y:r.top+step*delta[1]});
      save();
    });
    on(window,'resize',fit);
    on(view,'resize',fit);
    on(view,'scroll',()=>place());
    const resize=window.ResizeObserver && new ResizeObserver(()=>place());
    resize?.observe(host);
    fit();
    return ()=>{finish();clearTimeout(hoverTimer);fold.onclick=null;events.abort();resize?.disconnect();};
  })();

  try {
    controls();
    if (resumeAvailable(marker())) {
      status('上次停在提交之后，请先核实 ERP 采购记录。');
      $('progress').textContent='若“确认订单”页还开着，点“从确认页继续”先核对，暂不执行。';
    } else if (marker()?.action==='确认订单') {
      status('上次已尝试确认，结果未核实，请勿重复提交。','bad');
      $('progress').textContent='先到 ERP 的已采购、采购失败和订单日志核实原单，再重新预检。';
    }
  } catch(e) {status(e.message,'bad'); $('preview').disabled=true; renderCompact();}


}
);