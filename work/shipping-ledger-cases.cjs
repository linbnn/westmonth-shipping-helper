'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fixture,C}=require('./no-ledger.cjs');
const PAID='已采购';
const extra=Array.from({length:3},(_,i)=>'99110000000000000'+i);
for (const [mode,block] of [
  ['新单占两页',null], ['第二页原单延迟移出',null],
  ['第二页原单未移出',/结果未能核实|仍有.*未移出/],
  ['跨页重复',/重复/], ['再次查询时采购失败数增加',/失败订单数增加/],
  ['加载后店铺变化',/筛选|店铺/]
]) test('确认后只看待提交采购，'+mode,async()=>{
  const t=await fixture({ready:2,pageSize:2});
  const {d,w,s,$,marker,visits,calls}=t,ids=[...s.lists[C]];
  let changed=false,queries=0,later=0;
  const obs=new w.MutationObserver(()=>{
    if (changed || s.busy || !calls('确认订单').length || s.lists[PAID].length!==2) return;
    changed=true;
    s.lists[C].push(...extra);
    if (mode.startsWith('第二页')) s.lists[C].push(s.lists[PAID].pop());
    if (mode==='跨页重复') s.lists[C].push(extra[0]);
    if (mode==='加载后店铺变化') d.querySelector('.filters input').value='其他店铺';
    s.refresh();
  });
  obs.observe(d.querySelector('tbody'),{childList:true});
  const expiry=new w.MutationObserver(()=>{
    if (mode==='第二页原单未移出' && $('status').textContent.includes('秒后只查状态')) {
      expiry.disconnect();
      const now=w.Date.now;
      w.Date.now=()=>now()+3600000;
    }
  });
  expiry.observe($('status'),{childList:true});
  d.addEventListener('click',e=>{
    if(!changed) return;
    if(e.target.closest('.btn-next')) later++;
    if(e.target.closest('button')?.textContent==='搜索') {
      queries++;
      if(mode==='第二页原单延迟移出' && queries===2) s.lists[PAID].push(s.lists[C].pop());
      if(mode==='再次查询时采购失败数增加') s.lists['采购失败'].push(s.lists[PAID].pop());
      if(queries>3) $('stop').click();
    }
  },true);
  try {
    await t.go('compactStart');
    const log=t.log();
    assert.ok(changed,log);
    assert.deepEqual(visits,[],log);
    assert.deepEqual(calls('确认订单'),[ids],log);
    assert.ok(!s.calls.some(c=>c.ids.some(id=>extra.includes(id))),log);
    if (block) {
      assert.equal($('status').className,'bad',log);
      assert.match(log,block);
      assert.equal(marker()?.action,'确认订单',log);
      assert.ok($('compactStart').disabled,log);
    } else {
      assert.equal($('edgeLabel').textContent,'完成',log);
      assert.equal(marker(),null,log);
      assert.deepEqual(s.lists[C],extra,log);
      assert.equal(queries,mode.startsWith('第二页')?2:1,log);
      assert.equal(later,queries,log);
    }
  } finally {obs.disconnect();expiry.disconnect();t.close();}
});
