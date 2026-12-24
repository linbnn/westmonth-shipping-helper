'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {app}=require('./src.cjs');
const {mk,target}=require('./try.cjs');
const key='wm-ship-helper-2026-pending',protectedKey='wm-ship-helper-2026-missing-receipts';
const prior={action:'确认订单',count:1,prior:3,time:'2024/01/31 12:00:00'};
const start=mark=>'localStorage.setItem('+JSON.stringify(key)+','+JSON.stringify(JSON.stringify(mark))+');'+app+';installAssistant(false);';
const mutating=['全选','批量申请运单号','确定','下载平台面单','批量采购','提交订单','确认订单'];

for(const mode of ['empty','new','single','changed','partial','first']) {
  test('旧版中断快捷栏仅预检 · '+mode,async()=>{
    const mark=mode==='single'?{action:'确认订单',count:3,time:prior.time}:mode==='partial'?{...prior,partial:true}:mode==='first'?{...prior,action:'提交订单'}:prior;
    const t=await mk({unapplied:mode==='new'?1:0},false,target,start(mark));
    const {$,w,s}=t;
    try {
      const original=w.localStorage.getItem(key);
      assert.equal($('body').hidden,true);
      assert.ok($('compactStart').disabled);
      const b=$('compactReview');
      if (mode==='partial'||mode==='first') {
        assert.ok(b.hidden && b.disabled);
        b.click();
        assert.equal(w.localStorage.getItem(key),original);
        assert.deepEqual(s.calls,[]);
        return;
      }
      assert.ok(!b.disabled && !b.hidden);
      assert.doesNotMatch($('compactState').textContent,/请展开/);
      const changed=JSON.stringify({...prior,count:2});
      if (mode==='changed') w.localStorage.setItem(key,changed);
      b.click();
      b.click();
      await t.finish();
      assert.equal($('body').hidden,true);
      assert.equal(w.localStorage.getItem(key),mode==='changed'?changed:null,t.log());
      assert.deepEqual(s.calls.filter(c=>mutating.includes(c.action)),[],t.log());
      if (mode==='changed') assert.ok($('compactStart').disabled);
      else {
        assert.ok(!$('compactStart').disabled && b.hidden,t.log());
        assert.match(t.log(),/没有自动启动/);
        assert.match($('compactState').textContent,mode==='new'?/已预检 1 单/:/暂无订单/);
      }
    } finally {t.close();}
  });
}
test('防重摘要损坏时不能继续，过期的记录下次预检会清理',async()=>{
  const t=await mk({unapplied:0,ready:1});
  const {w,s,$}=t;
  try {
    w.localStorage.setItem(protectedKey,'invalid');
    await t.go('compactStart');
    assert.equal($('status').className,'bad');
    assert.match(t.log(),/防重记录/);
    w.localStorage.setItem(protectedKey,JSON.stringify([['f'.repeat(64),w.Date.now()-1]]));
    await t.go('preview');
    assert.equal(w.localStorage.getItem(protectedKey),'[]');
    assert.deepEqual(s.calls.filter(c=>mutating.includes(c.action)),[]);
    assert.equal($('status').className,'ok');
  } finally { t.close(); }
});
