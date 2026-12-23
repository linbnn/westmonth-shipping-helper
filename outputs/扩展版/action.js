// 新安装或重载解压扩展后，为已打开的 ERP 标签补上导航监听，不刷新用户页面。
chrome.runtime?.onInstalled?.addListener(async ({reason})=>{
  if (!['install','update'].includes(reason)) return;
  const tabs=await chrome.tabs.query({url:'https://erp.westmonth.com/*',status:'complete'});
  await Promise.allSettled(tabs.map(async tab=>{
    if (!tab.id || tab.discarded || !tab.url || new URL(tab.url).origin!=='https://erp.westmonth.com') return;
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:['assistant.js']});
  }));
});

// 收起栏由订单页自动显示。点过关闭后，工具栏可在当前订单页重新打开助手。
chrome.action.onClicked.addListener(async tab => {
  if (!tab.id) return;
  async function badge(message, text) {
    await chrome.action.setTitle({tabId:tab.id,title:message});
    await chrome.action.setBadgeText({tabId:tab.id,text});
  }
  try {
    const u=new URL(tab.url || 'about:blank');
    if (u.origin!=='https://erp.westmonth.com' || !/^\/erp\/home\/order\/?$/.test(u.pathname)) {
      await badge('请先打开西之月 ERP 订单管理页','ERP');
      return;
    }
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:['assistant.js']});
    await badge('打开西之月发货助手','');
  } catch {await badge('无法启动，请检查浏览器和页面状态','!');}
});

// 订单画布和抽屉过渡依赖下一帧。后台标签可能收不到原生帧，在本轮运行期间
// 给该文档新请求的帧加一个计时器兜底。它不读取订单，也不负责点击或发送请求。
function assistFrames(run) {
  const host=document.getElementById('wm-ship-helper-2026');
  const live=()=>window===window.top && location.origin==='https://erp.westmonth.com' &&
    /^\/erp\/home\/order\/?$/.test(location.pathname) && host?.isConnected &&
    host.shadowRoot?.getElementById('dismiss')?.disabled===true;
  if (!live()) return false;
  const request=window.requestAnimationFrame, cancel=window.cancelAnimationFrame;
  if (typeof request!=='function'||typeof cancel!=='function') return false;
  const frames=new Map(), end='wm-stop-frames-'+run;
  let timer,finished=false;
  function schedule() {
    if (!finished && document.hidden && frames.size && !timer)
      timer=setTimeout(flush,100);
  }
  function flush() {
    timer=undefined;
    if (finished || !live()) return finish();
    if (!document.hidden) return;
    const now=performance.now();
    // 使用快照。回调新申请的帧留到下一轮，取消过的帧立即失效。
    for (const [id,fn] of [...frames]) {
      if (finished || !document.hidden || !live()) break;
      if (!frames.delete(id)) continue;
      cancel.call(window,id);
      try { fn.call(window,now); } catch (err) { window.reportError?.(err); }
    }
    schedule();
  }
  function wrappedRequest(fn) {
    if (finished || typeof fn!=='function') return request.call(window,fn);
    const id=request.call(window,time=>{
      if (frames.delete(id)) fn.call(window,time);
    });
    frames.set(id,fn);
    schedule();
    return id;
  }
  function wrappedCancel(id) {
    frames.delete(Number(id));
    return cancel.call(window,id);
  }
  function finish() {
    if (finished) return;
    finished=true;
    clearTimeout(timer);
    clearInterval(watch);
    document.removeEventListener(end,finish);
    document.removeEventListener('visibilitychange',schedule);
    window.removeEventListener('pagehide',finish);
    // 未触发的原生帧仍归页面所有，既不丢弃，也不重复调度。
    if (window.requestAnimationFrame===wrappedRequest) window.requestAnimationFrame=request;
    if (window.cancelAnimationFrame===wrappedCancel) window.cancelAnimationFrame=cancel;
  }
  const watch=setInterval(()=>{ if (!live()) finish(); },5000);
  document.addEventListener(end,finish);
  document.addEventListener('visibilitychange',schedule);
  window.addEventListener('pagehide',finish);
  try {
    window.requestAnimationFrame=wrappedRequest;
    window.cancelAnimationFrame=wrappedCancel;
  } catch { finish(); return false; }
  if (window.requestAnimationFrame!==wrappedRequest || window.cancelAnimationFrame!==wrappedCancel) {
    finish();
    return false;
  }
  return true;
}

chrome.runtime?.onMessage?.addListener((message,sender,respond)=>{
  if (message?.type!=='wm-start-frames' || typeof message.run!=='string' ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(message.run) ||
      sender.id!==chrome.runtime.id || sender.frameId!==0 || !sender.tab?.id || !sender.documentId) return;
  let u;
  try { u=new URL(sender.url); } catch { return; }
  if (u.origin!=='https://erp.westmonth.com' || !/^\/erp\/home\/order\/?$/.test(u.pathname)) return;
  // 只在发出请求的订单文档内执行固定函数，不能指定其他网页或传入任意代码。
  chrome.scripting.executeScript({
    target:{tabId:sender.tab.id,documentIds:[sender.documentId]},
    world:'MAIN',func:assistFrames,args:[message.run]
  }).then(results=>respond(results.length===1 && results[0].result===true),()=>respond(false));
  return true;
});
