'use strict';

// Local ERP fixtures only. Exercise visibility independently from navigation,
// and leave the same document hidden until the run actually finishes.
const test=require('node:test');
const assert=require('node:assert/strict');
const {app}=require('./src.cjs');
const {mk,target,wait}=require('./try.cjs');
const marker='wm-ship-helper-2026-pending';
const A='未申请运单号', C='待提交采购';

// jsdom cannot dispatch trusted key/pointer events. Exercise the installed
// capture listeners with the same event fields seen by the extension.
function install() {
  const guards=[], add=document.addEventListener;
  document.addEventListener=function(type,fn,opts) {
    if (['keydown','pointerdown','wheel'].includes(type) && (opts===true || opts?.capture))
      guards.push({type,fn});
    return add.call(this,type,fn,opts);
  };
  try { installAssistant(false); }
  finally { document.addEventListener=add; }
  window.userInput=(type,fields={})=>{
    const el=document.querySelector('#app');
    const event={isTrusted:true,type,target:el,composedPath:()=>[el,document.body,document,window],...fields};
    for (const guard of guards) if (guard.type===type) guard.fn.call(document,event);
  };
}
const js=app+';('+install+')();';

async function run({awayAt='批量采购',shortcut='',repeat=false,interrupt=''}) {
  const full=awayAt===A;
  const t=await mk(full?{unapplied:6}:{unapplied:0,ready:2},full,target,js);
  const {s,w,$}=t, d=w.document;
  const ids=[...s.lists[full?A:C]];
  const calls=label=>s.calls.filter(c=>c.action===label);
  const hiddenClicks=[];
  let switched=false, interrupted=false, hidden=false;
  Object.defineProperties(d,{
    hidden:{configurable:true,get:()=>hidden},
    visibilityState:{configurable:true,get:()=>hidden?'hidden':'visible'},
    hasFocus:{configurable:true,value:()=>!hidden}
  });
  // Mimic the coarser timer cadence a background tab can experience. The
  // fixture's simulated clock still scales the wait down for the test runner.
  if (awayAt==='提交订单') {
    const timer=w.setTimeout.bind(w);
    w.setTimeout=(fn,ms,...args)=>timer(fn,hidden?Math.max(1000,ms||0):ms,...args);
  }
  function visibility(value) {
    hidden=value;
    w.dispatchEvent(new w.Event(value?'blur':'focus'));
    d.dispatchEvent(new w.Event('visibilitychange',{bubbles:true}));
  }
  d.addEventListener('click',e=>{
    const label=e.target.closest('button')?.textContent || e.target.closest('.status-item')?.firstElementChild.textContent;
    if (hidden && label) hiddenClicks.push(label);
    if (!switched && label===awayAt) {
      switched=true;
      if (shortcut) w.userInput('keydown',{key:shortcut,code:shortcut==='Tab'?'Tab':'KeyT',ctrlKey:true});
      visibility(true);
    } else if (repeat && ['提交订单','确认订单'].includes(label)) {
      visibility(false);
      visibility(true);
    }
    if (!interrupt || interrupted || label!=='提交订单') return;
    interrupted=true;
    if (interrupt==='stop') $('compactStop').click();
    else if (interrupt==='route') w.history.pushState({},'','/erp/home/other');
    else if (interrupt==='pagehide') {
      w.dispatchEvent(new w.PageTransitionEvent('pagehide',{persisted:true}));
      w.dispatchEvent(new w.PageTransitionEvent('pageshow',{persisted:true}));
    } else {
      visibility(false);
      w.userInput(interrupt,{key:'Enter',code:'Enter'});
    }
  });
  try {
    $('compactStart').click();
    // "stop" disables immediately. Allow the handler to finish unwinding.
    const deadline=Date.now()+15000;
    while ($('dismiss').disabled && Date.now()<deadline) await wait(20);
    assert.equal($('dismiss').disabled,false,t.log());
    assert.ok(switched,'未切换标签。'+t.log());
    const pending=JSON.parse(w.localStorage.getItem(marker));
    if (interrupt) {
      assert.ok(interrupted,t.log());
      visibility(false);
      await wait(150);
      assert.equal($('status').className,'bad',t.log());
      assert.equal(pending?.action,'提交订单',t.log());
      assert.equal(pending?.count,ids.length);
      assert.equal(calls('提交订单').length,1);
      assert.equal(calls('确认订单').length,0,t.log());
      assert.deepEqual(s.lists['已采购'],[]);
      return;
    }
    assert.equal(d.hidden,true,'不应等用户切回才继续。'+t.log());
    assert.equal($('status').className,'ok',t.log());
    assert.equal(pending,null,t.log());
    assert.deepEqual(s.lists['已采购'],ids);
    if (awayAt!=='确认订单') assert.ok(hiddenClicks.includes('确认订单'),t.log());
    assert.ok(hiddenClicks.includes('搜索'),'应在后台完成回查。'+t.log());
    const steps=['批量采购','提交订单','确认订单'];
    if (full) steps.unshift('批量申请运单号','确定','下载平台面单');
    for (const action of steps) assert.deepEqual(calls(action).map(c=>c.ids),[ids],action+' 应只执行一次。'+t.log());
  } finally {t.close();}
}

test('预检时 Ctrl+Tab 切走，隐藏下滚动画布核对并完成 6 单',()=>run({awayAt:A,shortcut:'Tab'}));
test('点击批量采购后 Ctrl+T 新开网页，留在后台完成',()=>run({shortcut:'t'}));
test('提交订单后切走，计时器降到每秒一次仍继续确认并核对回执',()=>run({awayAt:'提交订单'}));
test('确认订单后切走，在后台核对结果并清除中断',()=>run({awayAt:'确认订单'}));
test('反复切换标签不会多次提交或确认',()=>run({repeat:true}));
for (const [interrupt,label] of Object.entries({
  stop:'点击停止',route:'离开订单路由',pagehide:'页面离开后从缓存返回',
  pointerdown:'切回后在 ERP 内手动点按',keydown:'切回后在 ERP 内按回车',wheel:'切回后手动滚动 ERP'
})) test('后台已提交，'+label+'，停止且保留保护',()=>run({interrupt}));
