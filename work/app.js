// 西之月订单助手。仅操作启动任务的订单页，不读取账号令牌或调用后台接口。
function installAssistant(demo,onDismiss) {
  'use strict';
  const url = () => location.origin === 'https://erp.westmonth.com' &&
    /^\/erp\/home\/order\/?$/.test(location.pathname);
  const ROOT = 'wm-ship-helper-2026', KEY = ROOT + '-pending', VERSION='1.6.11';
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
  /* PANEL */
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
  let pending=null, warnings=new Set(), observedError='';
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
  // 已点确认且移出时，若未收到明确成功提示，只保留本批单号的本地防重摘要。
  const guardKey=ROOT+'-missing-receipts';
  function receiptGuards() {
    if (demo) return new Map();
    try {
      const raw=localStorage.getItem(guardKey);
      if (!raw) return new Map();
      const rows=JSON.parse(raw);
      if (!Array.isArray(rows) || rows.some(r=>!Array.isArray(r) || r.length!==2 ||
          typeof r[0]!=='string' || !/^[a-f0-9]{64}$/.test(r[0]) || !Number.isSafeInteger(r[1]))) throw Error();
      const live=rows.filter(r=>r[1]>Date.now());
      if (live.length!==rows.length) localStorage.setItem(guardKey,JSON.stringify(live));
      return new Map(live);
    } catch { fail('无法读取防重记录，未继续操作。请核对 ERP。'); }
  }
  async function receiptHash(id) {
    if (!idOK(id) || !globalThis.crypto?.subtle) fail('无法核对本地防重记录，已停止。');
    const bytes=Uint8Array.from('wm-receipt:'+id,c=>c.charCodeAt(0));
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  }
  async function rememberMissing(ids) {
    const hashes=await Promise.all(ids.map(receiptHash));
    check();
    ownRecord();
    const holds=receiptGuards(),until=Date.now()+30*86400000;
    for (const hash of hashes) holds.set(hash,until);
    try {
      const data=JSON.stringify([...holds]);
      localStorage.setItem(guardKey,data);
      if (localStorage.getItem(guardKey)!==data) throw Error();
    } catch { fail('本地防重记录未保存，已保留中断保护。'); }
  }
  async function protectedOrders(items) {
    const holds=receiptGuards();
    if (!holds.size || !items.size) return [];
    const ids=[...items.keys()], hashes=await Promise.all(ids.map(receiptHash));
    check();
    return ids.filter((id,i)=>holds.has(hashes[i]));
  }
  function ownRecord() {
    if (JSON.stringify(marker())!==JSON.stringify(pending))
      fail('操作记录已变化，不覆盖其他窗口的中断。');
  }
  function check() {
    if (stopped || !host.isConnected) fail('已停止。已发出的请求不会撤销。');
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
  async function pageIDs(s,p,visit=null) {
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
      const shown=visit?await visit(c):screenIDs(c);
      shown.forEach(v=>seen.add(v));
      if (!submitting) status('正在核对“'+s+'”第 '+p.page+' 页，已读 '+seen.size+' / '+p.count+' 个系统单号');
      if (seen.size>=p.count) break;
      if (prev===shown.join(',')) stale++; else stale=0;
      if (stale>=5 || !shown.length) break;
      prev=shown.join(',');
      wheel(c,Math.max(65,Math.min(290,Math.floor((rect(c).height-55)*.57))));
      await delay(120);
    }
    if (prev) await rewind();
    if (seen.size!==p.count) {
      const q=pagination();
      if (q && q.page===p.page && q.limit===p.limit && q.total!==p.total)
        throw new ListChanged('读取单号时订单数持续变化，请核查。');
      fail(s+'仅识别到 '+seen.size+'/'+p.count+' 个系统单号，未执行批量操作。请展开窗口或缩小每页数量。');
    }
    return [...seen];
  }
  /* BOXES */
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
      if (c) await pageIDs(s,batch,visit);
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
  /* FLOW */
}
