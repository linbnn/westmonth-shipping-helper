'use strict';
// Synthetic pointer events on the assistant host in the local ERP fixture only.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mk,target,wait}=require('./try.cjs');
const {app}=require('./src.cjs');
const key='wm-ship-helper-2026-pending';
const available=el=>!el.disabled && !el.closest('[hidden]');

async function panel(scenario,marker=null) {
  const init=marker?'localStorage.setItem('+JSON.stringify(key)+','+JSON.stringify(marker)+');':'';
  const t=await mk({unapplied:0,ready:2},false,target,init+app+';installAssistant(false);');
  const {w,$,s}=t, host=t.ui.host;
  const pointer=type=>{
    const e=new w.MouseEvent(type,{composed:true});
    Object.defineProperty(e,'pointerType',{value:'mouse'});
    host.dispatchEvent(e);
  };
  const enter=()=>pointer('pointerenter'), leave=()=>pointer('pointerleave');
  const idle=()=>{
    assert.deepEqual(s.calls,[],'悬停和收起不能操作订单');
    assert.equal(s.selected.size,0);
    assert.equal(w.localStorage.getItem(key),marker);
  };
  const view=expected=>{
    const details=expected==='pinned';
    assert.equal($('shell').dataset.view,expected,t.log());
    assert.equal($('edgeTab').hidden,expected!=='tab');
    assert.equal($('body').hidden,!details,'仅点击展开才能显示详情');
    assert.equal($('fold').getAttribute('aria-expanded'),String(details));
    assert.equal($('fold').textContent,details?'收起':'展开');
    if (expected==='peek') {
      assert.ok(available($('fold')));
      assert.ok(!$('compactState').closest('[hidden]'));
      assert.ok($('preview').closest('[hidden]'));
    }
  };
  // The fixture accelerates all window timeouts tenfold.
  const hover=async()=>{enter();await wait(80);view('peek');};
  const away=async()=>{leave();await wait(105);view('tab');};
  try {
    view('tab');
    assert.equal($('edgeTab').tagName,'BUTTON');
    assert.ok(available($('edgeTab')));
    idle();
    await scenario({t,$,enter,leave,hover,away,view,idle});
  } finally {t.close();}
}

test('反复悬停只显示一键发货小条，不打开详情、不预检、不发货',()=>panel(async({t,$,hover,away,idle})=>{
  let opened=false;
  const observer=new t.w.MutationObserver(changes=>{
    if (changes.some(change=>change.oldValue===null) || !$('body').hidden) opened=true;
  });
  observer.observe($('body'),{attributes:true,attributeFilter:['hidden'],attributeOldValue:true});
  for (let i=0;i<2;i++) {
    await hover();
    assert.ok(available($('compactStart')));
    assert.ok(!available($('compactStop')));
    assert.equal($('compactStart').textContent.trim(),'一键发货');
    await away();
  }
  observer.disconnect();
  assert.equal(opened,false,'详情不能短暂闪现');
  idle();
}));

test('快速划过不打开小条，离开后立即返回不会被旧计时器收起',()=>panel(async({enter,leave,hover,away,view,idle})=>{
  enter();leave();
  await wait(85);
  view('tab');
  await hover();
  leave();enter();
  await wait(120);
  view('peek');
  await away();
  idle();
}));

test('点小图标也只显示小条，点展开才固定详情，手动收起后恢复悬停',()=>panel(async({$,enter,leave,hover,away,view,idle})=>{
  enter();
  $('edgeTab').click();
  view('peek');
  assert.ok(available($('compactStart')));
  $('fold').click();
  view('pinned');
  assert.ok(available($('preview')));
  assert.ok(!available($('compactStart')));
  leave();
  await wait(120);
  view('pinned');
  $('fold').click();
  view('tab');
  await hover();
  await away();
  idle();
}));

test('已有中断时只在小条提示，点击展开才显示中断详情，不能一键重试',()=>panel(async({$,hover,away,view,idle})=>{
  await hover();
  assert.ok(!available($('compactStart')));
  assert.match($('compactState').textContent,/待核查/);
  assert.ok($('notice').closest('[hidden]'));
  $('compactStart').click();
  await away();
  await hover();
  $('fold').click();
  view('pinned');
  assert.ok(!$('notice').closest('[hidden]'));
  assert.match($('notice').textContent,/确认订单/);
  $('fold').click();
  view('tab');
  idle();
},JSON.stringify({action:'确认订单',count:2,time:'12:30'})));

test('从小条启动后移开仍继续，运行中再次悬停只显示进度和停止，不重复采购',()=>panel(async({t,$,hover,away,view,idle})=>{
  await hover();
  idle();
  const ids=[...t.s.lists['待提交采购']];
  $('compactStart').click();
  assert.equal($('dismiss').disabled,true,t.log());
  view('peek');
  await away();
  await hover();
  assert.ok(available($('compactStop')));
  assert.ok(!available($('compactStart')));
  assert.ok($('compactState').textContent.trim());
  $('compactStart').click();
  await away();
  await t.finish();
  view('tab');
  assert.deepEqual(t.s.lists['已采购'],ids,t.log());
  for (const action of ['提交订单','确认订单']) {
    assert.equal(t.s.calls.filter(c=>c.action===action).length,1,t.log());
  }
  assert.equal(t.w.localStorage.getItem(key),null);
}));
