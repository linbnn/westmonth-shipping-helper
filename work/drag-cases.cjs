'use strict';
// Local jsdom only. Fake panel geometry, pointer capture and display resize.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {app}=require('./src.cjs');
const {mk,target,wait}=require('./try.cjs');

function layout(w) {
  const proto=w.HTMLElement.prototype;
  const original=proto.getBoundingClientRect;
  w.innerWidth=1100;w.innerHeight=840;w.bodyHeight=490;
  proto.getBoundingClientRect=function(){
    if(this.id!=='wm-ship-helper-2026')return original.call(this);
    const width=Math.min(330,w.innerWidth-16);
    const height=Math.min(w.innerHeight-16,this.shadowRoot?.getElementById('body')?.hidden?48:w.bodyHeight);
    return new w.DOMRect(parseFloat(this.style.left)||0,parseFloat(this.style.top)||0,width,height);
  };
  proto.setPointerCapture=function(id){w.captured=id;};
  proto.hasPointerCapture=function(id){return w.captured===id;};
  proto.releasePointerCapture=function(){w.captured=null;};
  w.ResizeObserver=class {
    constructor(fn){this.fn=fn;}
    observe(){w.resizePanel=this.fn;}
    disconnect(){w.resizePanel=null;}
  };
}
async function run(fn,before='') {
  const t=await mk({unapplied:2},false,target,'('+layout+')(window);'+before+app+';installAssistant(false)');
  const {w,s}=t;
  const host=()=>w.document.getElementById('wm-ship-helper-2026');
  const $=id=>host().shadowRoot.getElementById(id);
  const pos=()=>[parseFloat(host().style.left),parseFloat(host().style.top)];
  const send=(type,x,y,id=7,el='grip',button=0)=>{
    const ev=new w.MouseEvent(type,{bubbles:true,composed:true,clientX:x,clientY:y,button});
    Object.defineProperty(ev,'pointerId',{value:id});
    $(el).dispatchEvent(ev);
  };
  const move=(x,y)=>{
    const [left,top]=pos();
    send('pointerdown',left+25,top+15,7,$('body').hidden?'compactState':'name');
    send('pointermove',x+25,y+15);
    send('pointerup',x+25,y+15);
  };
  const key=(key,shiftKey=false)=>$('grip').dispatchEvent(new w.KeyboardEvent('keydown',{key,shiftKey,bubbles:true,cancelable:true,composed:true}));
  try {
    assert.equal($('body').hidden,true);
    assert.equal($('fold').textContent,'展开');
    $('fold').click();
    assert.equal($('body').hidden,false);
    await fn({t,w,$,pos,send,move,key});
    assert.equal(s.selected.size,0);
    assert.equal(s.calls.length,0,'拖动不可操作订单页面');
    assert.equal(w.localStorage.length,0,'拖动不可写入中断标记');
  } finally {t.close();}
}

test('标题栏可拖动，松开停留，同标签重新打开继续使用，双击复位',()=>run(({w,$,pos,send,move})=>{
  assert.deepEqual(pos(),[752,330]);
  move(100,80);
  assert.deepEqual(pos(),[100,80]);
  assert.equal(w.captured,null);
  send('pointermove',900,700);
  assert.deepEqual(pos(),[100,80]);
  const old=$('grip').getRootNode().host;
  $('dismiss').click();
  assert.equal(w.resizePanel,null);
  w.innerWidth=900;w.dispatchEvent(new w.Event('resize'));
  assert.equal(old.style.left,'100px');
  w.eval(app+';installAssistant(false)');
  assert.equal($('body').hidden,true);
  $('fold').click();
  assert.equal($('body').hidden,false);
  assert.deepEqual(pos(),[100,80]);
  send('dblclick',124,90,7,'name');
  assert.deepEqual(pos(),[552,330]);
  assert.equal(w.sessionStorage.length,0);
}));
test('收起时先读取展开中心，吸附最近四角，展开回原位',()=>run(({$,pos,move})=>{
  for (const [x,y,corner] of [[110,75,[8,8]],[625,75,[762,8]],[110,205,[8,784]],[625,205,[762,784]]]) {
    move(x,y);
    $('fold').click();
    assert.equal($('body').hidden,true);
    assert.equal($('fold').getAttribute('aria-expanded'),'false');
    assert.deepEqual(pos(),corner);
    $('fold').click();
    assert.equal($('fold').getAttribute('aria-expanded'),'true');
    assert.deepEqual(pos(),[x,y]);
  }
}));
test('收起后松手吸附新角落，随窗缩放，重开不覆盖展开位置',()=>run(({w,$,pos,move,send,key})=>{
  move(244,121);
  const saved=w.sessionStorage.getItem('wm-ship-helper-2026-position');
  $('fold').click();
  send('pointerdown',33,23,7,'compactState');
  send('pointermove',630,525);
  assert.deepEqual(pos(),[605,510]);
  send('pointerup',630,525);
  assert.deepEqual(pos(),[762,784]);
  w.innerWidth=900;w.innerHeight=700;w.dispatchEvent(new w.Event('resize'));
  assert.deepEqual(pos(),[562,644]);
  key('ArrowLeft');assert.deepEqual(pos(),[8,644]);
  key('ArrowUp');assert.deepEqual(pos(),[8,8]);
  key('Home');assert.deepEqual(pos(),[562,644]);
  assert.equal(w.sessionStorage.getItem('wm-ship-helper-2026-position'),saved);
  w.eval(app+';installAssistant(false)');
  assert.equal($('body').hidden,true);
  assert.equal(w.sessionStorage.getItem('wm-ship-helper-2026-position'),saved);
  $('fold').click();
  assert.equal($('body').hidden,false);
  assert.deepEqual(pos(),[244,121]);
  $('fold').click();move(410,38);assert.deepEqual(pos(),[562,8]);
  $('fold').click();assert.deepEqual(pos(),[244,121]);
}));
test('展开后拖到边缘、日志增高、窄小窗口均保持在视口',()=>run(({w,pos,move})=>{
  move(1400,1400);
  assert.deepEqual(pos(),[762,342]);
  w.bodyHeight=615;w.resizePanel();
  assert.deepEqual(pos(),[762,217]);
  w.innerWidth=295;w.innerHeight=370;w.dispatchEvent(new w.Event('resize'));
  assert.deepEqual(pos(),[8,8]);
  w.innerWidth=1100;w.innerHeight=840;w.dispatchEvent(new w.Event('resize'));
  assert.deepEqual(pos(),[762,217]);
  move(-10,-500);assert.deepEqual(pos(),[8,8]);
}));
test('仅主指针有效，收起/关闭按钮不拖动，取消指针后不再跟随',()=>run(({w,$,pos,send})=>{
  send('pointerdown',800,350,7,'fold');
  send('pointerdown',800,350,8,'dismiss');
  send('pointerdown',800,350,9,'name',2);
  send('pointermove',130,90);
  assert.equal(w.captured,undefined);
  assert.deepEqual(pos(),[752,330]);
  send('pointerdown',777,345);assert.equal(w.captured,7);
  send('pointermove',125,95,4);send('pointerup',125,95,4);
  assert.deepEqual(pos(),[752,330]);
  send('pointermove',125,95);send('pointercancel',125,95);
  assert.equal(w.captured,null);
  send('pointermove',810,430);
  assert.deepEqual(pos(),[100,80]);
  assert.ok(!$('grip').classList.contains('moving'));
}));
test('运行中移动不触发停止，方向键微调，Home 复位',()=>run(async({t,$,pos,key,move})=>{
  $('preview').click();
  assert.ok(!$('stop').disabled);
  move(45,79);key('ArrowLeft');key('ArrowDown',true);
  assert.deepEqual(pos(),[29,80]);
  await t.finish();
  assert.equal($('status').className,'ok',t.log());
  key('Home');assert.deepEqual(pos(),[752,330]);
}));
test('禁用 sessionStorage 仍可移动与复位',()=>run(({pos,move,key})=>{
  move(90,110);assert.deepEqual(pos(),[90,110]);
  key('Home');assert.deepEqual(pos(),[752,330]);
},'Object.defineProperty(window,"sessionStorage",{get(){throw Error("blocked")}});'));

test('悬停小条拖动换角只改变停靠位置，不打开详情或覆盖已记住的位置',()=>run(async({w,$,move,pos})=>{
  move(620,210);
  const saved=w.sessionStorage.getItem('wm-ship-helper-2026-position');
  $('fold').click();
  const host=$('shell').getRootNode().host;
  const hover=async()=>{
    host.dispatchEvent(new w.MouseEvent('pointerenter'));
    await wait(80);
    assert.equal($('shell').dataset.view,'peek');
    assert.ok($('body').hidden);
    assert.equal($('fold').textContent,'展开');
  };
  await hover();
  move(20,30);
  assert.deepEqual(pos(),[8,8]);
  assert.equal($('shell').dataset.view,'peek');
  assert.ok($('shell').hasAttribute('data-left'));
  assert.ok($('body').hidden);
  host.dispatchEvent(new w.MouseEvent('pointerleave'));
  await wait(105);
  assert.equal($('shell').dataset.view,'tab');
  assert.equal(w.sessionStorage.getItem('wm-ship-helper-2026-position'),saved);
  await hover();
  $('fold').click();
  assert.deepEqual(pos(),[620,210]);
  assert.equal($('body').hidden,false);
}));
