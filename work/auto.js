// 静态加载和工具栏共用同一份脚本。只在扩展的隔离环境注册一次导航监听。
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
