'use strict';
// All frames, extension messages and browser tabs here are local test doubles.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync(path.join(__dirname,'action.js'),'utf8');
const target='https://erp.westmonth.com/erp/home/order';
const run='4cd12e97-1012-44b0-a0bd-cb81806e8deb';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function worker() {
  const calls=[];
  let receive;
  const chrome={
    runtime:{id:'local-test',onMessage:{addListener:f=>{receive=f;}}},
    action:{onClicked:{addListener(){}}},
    scripting:{executeScript:async args=>{
      calls.push(args);
      return [{frameId:0,result:true}];
    }}
  };
  const context={URL,chrome};
  vm.runInNewContext(source,context);
  return {calls,receive,assist:context.assistFrames};
}

function page(t,url=target,active=true) {
  const dom=new JSDOM('<!doctype html><div id="wm-ship-helper-2026"></div>',{
    url,pretendToBeVisual:true,runScripts:'outside-only'
  });
  const w=dom.window, d=w.document;
  t.after(()=>w.close());
  const root=d.getElementById('wm-ship-helper-2026').attachShadow({mode:'open'});
  root.innerHTML='<button id="dismiss"></button>';
  root.getElementById('dismiss').disabled=active;
  const queue=new Map();
  let next=0, hidden=false;
  const request=cb=>{const id=++next;queue.set(id,cb);return id;};
  const cancel=id=>queue.delete(id);
  w.requestAnimationFrame=request;
  w.cancelAnimationFrame=cancel;
  Object.defineProperties(d,{
    hidden:{get:()=>hidden},
    visibilityState:{get:()=>hidden?'hidden':'visible'}
  });
  const hide=value=>{
    hidden=value;
    d.dispatchEvent(new w.Event('visibilitychange'));
  };
  const paint=()=>{
    if (hidden) return;
    for (const [id,callback] of [...queue])
      if (queue.delete(id)) callback(w.performance.now());
  };
  // Execute only the serialized function. Chrome does not inject its worker closure.
  const {assist}=worker();
  assert.equal(typeof assist,'function');
  const install=()=>w.eval('('+assist.toString()+')')(run);
  function restored() {
    assert.equal(w.requestAnimationFrame,request);
    assert.equal(w.cancelAnimationFrame,cancel);
  }
  return {w,d,hide,paint,install,restored};
}

test('后台原生帧暂停时，刷新回调只调度一次，取消的回调不执行',async t=>{
  const {w,install,hide,paint}=page(t);
  assert.equal(install(),true);
  hide(true);
  const frames=[];
  w.requestAnimationFrame(time=>frames.push(time));
  const cancelled=w.requestAnimationFrame(()=>frames.push('cancelled'));
  w.cancelAnimationFrame(cancelled);
  await wait(490);
  assert.equal(frames.length,1);
  assert.ok(Number.isFinite(frames[0]));
  hide(false);
  paint();
  paint();
  assert.equal(frames.length,1);
});

test('申请刷新后才切走，隐藏时仍能刷新，切回来不重复触发',async t=>{
  const {w,install,hide,paint}=page(t);
  assert.equal(install(),true);
  let calls=0;
  w.requestAnimationFrame(()=>calls++);
  hide(true);
  await wait(490);
  assert.equal(calls,1);
  hide(false);
  paint();
  assert.equal(calls,1);
});

test('前台照常渲染，快速切换时原生帧和后台计时器不会重复执行',async t=>{
  const {w,install,hide,paint}=page(t);
  assert.equal(install(),true);
  const frames=[];
  w.requestAnimationFrame(()=>frames.push(1));
  assert.deepEqual(frames,[]);
  paint();
  assert.deepEqual(frames,[1]);
  hide(true);
  w.requestAnimationFrame(()=>frames.push(2));
  hide(false);
  paint();
  assert.deepEqual(frames,[1,2]);
  hide(true);
  await wait(490);
  assert.deepEqual(frames,[1,2]);
});

for (const event of ['finish','pagehide']) {
  test((event==='finish'?'运行结束':'离开订单页')+'后恢复原生刷新函数，停止后台调度',async t=>{
    const {w,d,install,hide,restored}=page(t);
    assert.equal(install(),true);
    hide(true);
    let calls=0;
    w.requestAnimationFrame(()=>calls++);
    if (event==='finish') d.dispatchEvent(new w.Event('wm-stop-frames-'+run));
    else w.dispatchEvent(new w.Event('pagehide'));
    restored();
    await wait(490);
    assert.equal(calls,0);
  });
}

test('其他站点、相似路径或空闲面板均不安装刷新辅助',t=>{
  for (const [url,active] of [['https://example.org/erp/home/order',true],[target+'List',true],[target,false]]) {
    const {install,restored}=page(t,url,active);
    assert.notEqual(install(),true);
    restored();
  }
});

test('只响应本扩展订单页顶层文档，注入目标绑定原标签页和原文档',async()=>{
  const {calls,receive}=worker();
  assert.equal(typeof receive,'function');
  const sender={id:'local-test',frameId:0,documentId:'document-A',url:target,tab:{id:7,url:target}};
  const message={type:'wm-start-frames',run};
  for (const change of [{id:'external'},{frameId:3},{url:'https://example.org/erp/home/order'},{url:target+'List'},{tab:undefined}])
    await receive(message,{...sender,...change},()=>{});
  await receive({...message,type:'unrelated'},sender,()=>{});
  assert.deepEqual(calls,[]);
  await receive(message,sender,()=>{});
  assert.equal(calls.length,1);
  assert.equal(calls[0].target.tabId,7);
  assert.deepEqual(Array.from(calls[0].target.documentIds),['document-A']);
  assert.equal(calls[0].world,'MAIN');
  assert.equal(calls[0].func.name,'assistFrames');
  assert.deepEqual(Array.from(calls[0].args),[run]);
});

test('安装包端到端模拟，切走后原生帧完全暂停，订单画布仍可选中、确认并清理',async()=>{
  const {mk,target}=require('./try.cjs');
  const load=f=>fs.readFileSync(path.join(__dirname,'../outputs/扩展版',f),'utf8');
  const t=await mk({unapplied:6},true,target,load('assistant.js'));
  const {w,s,$}=t,d=w.document, actual=[...s.lists['未申请运单号']];
  let hidden=false,issued=0,listener,updates=0;
  const frames=new Map();
  const native=w.requestAnimationFrame=cb=>{frames.set(++issued,cb);return issued;};
  const cancel=w.cancelAnimationFrame=id=>frames.delete(id);
  Object.defineProperty(d,'hidden',{get:()=>hidden});
  const senders=[];
  const chrome={
    action:{onClicked:{addListener(){}}},
    runtime:{id:'test',onMessage:{addListener(fn){listener=fn;}}},
    scripting:{async executeScript(options){
      senders.push(options.target.tabId);
      const result=w.eval('('+options.func.toString()+')')(...options.args);
      return [{frameId:0,result}];
    }}
  };
  vm.runInNewContext(load('action.js'),{URL,chrome});
  w.chrome={runtime:{sendMessage:msg=>new Promise(resolve=>{
    assert.deepEqual(Object.keys(msg).sort(),['run','type']);
    const sender={id:'test',documentId:'erp-document',frameId:0,url:target,tab:{id:37}};
    if (listener(msg,sender,resolve)!==true) resolve(false);
  })}};
  // 表头点击只有等到下一次真实绘制才在画布上显示。新标签页中没有任何辅助脚本。
  const ctx=d.querySelector('canvas').getContext('2d'), image=ctx.getImageData.bind(ctx);
  let old=null;
  ctx.getImageData=(...args)=>old||image(...args);
  d.addEventListener('click',e=>{
    if (!hidden && e.target.closest('.status-item')) {
      hidden=true;
      d.dispatchEvent(new w.Event('visibilitychange'));
    }
    if (hidden && e.target===ctx.canvas) {
      old=image(0,0,63,48);
      w.requestAnimationFrame(()=>{old=null;updates++;});
    }
  },true);
  try {
    assert.ok($('body').hidden && !$('compactStart').hidden);
    await t.go('compactStart');
    assert.ok($('body').hidden);
    assert.equal($('status').className,'ok',t.log());
    assert.deepEqual(senders,[37]);
    assert.ok(hidden);
    assert.equal(updates,3);
    assert.equal(frames.size,0);
    assert.deepEqual(s.lists['已采购'],actual);
    assert.equal(s.calls.filter(c=>c.action==='确认订单').length,1);
    assert.equal(w.requestAnimationFrame,native);
    assert.equal(w.cancelAnimationFrame,cancel);
  } finally {t.close();}
});
