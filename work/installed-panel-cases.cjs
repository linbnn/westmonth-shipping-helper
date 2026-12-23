'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {mk,target,wait}=require('./try.cjs');
const {read}=require('./src.cjs');
const worker=read('../outputs/扩展版/action.js');
const packed=read('../outputs/扩展版/assistant.js');
const manifest=JSON.parse(read('../outputs/扩展版/manifest.json'));
const host='wm-ship-helper-2026';

test('旧扩展临时读取了新版助手时，提示在 Edge 卡片上重载，保留一键入口',async()=>{
  const t=await mk({ready:2},false,target,'');
  try {
    const {w,s}=t;
    w.chrome={runtime:{id:'local',getManifest:()=>({version:'1.6.4',permissions:['activeTab','scripting']})}};
    w.eval(packed);
    const ui=w.document.getElementById(host).shadowRoot;
    const field=id=>ui.getElementById(id);
    assert.match(field('compactState').textContent,/重载扩展/);
    assert.ok(!field('compactStart').disabled && field('body').hidden);
    field('fold').click();
    assert.match(field('setupHint').textContent,/1\.6\.4/);
    assert.ok(field('setupHint').textContent.includes(manifest.version));
    assert.ok(field('setupHint').textContent.includes('edge://extensions/'));
    assert.deepEqual(s.calls,[]);
  } finally {t.close();}
});

test('在已打开的订单页更新扩展，无需刷新即可恢复收起栏，其他网页和休眠页不受影响',async()=>{
  const t=await mk({ready:1},false,target,'');
  const {w,s}=t;
  let installed;
  const actions=[],queries=[];
  const chrome={
    runtime:{id:'local',getManifest:()=>manifest,onInstalled:{addListener:fn=>{installed=fn;}}},
    action:{onClicked:{addListener(){}}},
    tabs:{query:async arg=>{
      queries.push(JSON.stringify(arg));
      return [{id:3,url:target},{id:4,url:'https://example.com/erp/home/order'},
        {id:5,discarded:true,url:target},{id:6},{id:7,url:'http://erp.westmonth.com/erp/home/order'}];
    }},
    scripting:{executeScript:async arg=>{
      actions.push(JSON.stringify(arg));
      w.eval(packed);
    }}
  };
  try {
    w.chrome=chrome;
    vm.runInNewContext(worker,{chrome,URL});
    await installed({reason:'chrome_update'});
    assert.equal(queries.length,0);
    await installed({reason:'update'});
    assert.deepEqual(queries,[JSON.stringify({url:'https://erp.westmonth.com/*',status:'complete'})]);
    assert.deepEqual(actions,[JSON.stringify({target:{tabId:3},files:['assistant.js']})]);
    const ui=w.document.getElementById(host).shadowRoot;
    assert.ok(ui.getElementById('body').hidden);
    assert.equal(ui.getElementById('setupHint').textContent,'');
    assert.ok(!ui.getElementById('compactStart').disabled);
    assert.deepEqual(s.calls,[]);
    // 旧脚本上下文失效后不能在已删除助手的页面上继续操作。
    chrome.runtime.id=undefined;
    w.document.getElementById(host).remove();
    await wait(850);
    assert.equal(w.document.getElementById(host),null);
    assert.deepEqual(s.calls,[]);
  } finally { t.close(); }
});
