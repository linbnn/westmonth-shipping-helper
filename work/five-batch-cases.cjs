'use strict';
// Simulate five original orders becoming eligible in four waves. Every
// purchase has an explicit ERP confirmation message. No browser or network.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mk,wait}=require('./try.cjs');
const A='未申请运单号', B='运单号申请中', C='待提交采购';
const key='wm-ship-helper-2026-pending';

async function run(mode) {
  const t=await mk({fail:mode==='silent'?'silent':'',unapplied:5},true);
  const {w,s,$}=t,d=w.document;
  const ids=[...s.lists[A]], groups=[ids.slice(0,2),...ids.slice(2).map(id=>[id])];
  const incoming=['990000000000000091','990000000000000092','990000000000000093'];
  const actions=name=>s.calls.filter(c=>c.action===name).map(c=>c.ids);
  const forbidden=[], extraClicks=[], delays=new Map();
  const ledger=d.querySelectorAll('.status-list .status-item')[1];
  for (const name of ['待发货','发货中','已发货']) {
    const node=ledger.cloneNode(true);
    node.firstElementChild.textContent=name;
    ledger.after(node);
  }
  let split=false, changed=0;
  const observer=new w.MutationObserver(()=>{
    if (!split && actions('下载平台面单').length && s.lists[C].length===5) {
      split=true;
      // The label comes back for all five, but initially only two can be bought.
      s.lists[B].push(...s.lists[C].splice(2));
      s.refresh();
    }
    const n=actions('确认订单').length;
    if (n<=changed || s.lists['已采购'].length!==groups.slice(0,n).flat().length) return;
    changed=n;
    if (n===1) {
      s.lists[A].push(incoming[0]);
      s.lists[C].unshift(incoming[1]);
    }
    if (n===2 && mode==='failure') s.lists['采购失败'].push(s.lists['已采购'].pop());
    if (n===2 && mode==='return') s.lists[C].push(ids[0]);
    // A new ready order arrives exactly as the last original one disappears.
    if (n===4) s.lists[C].push(incoming[2]);
    s.refresh();
  });
  observer.observe(d.querySelector('tbody'),{childList:true});
  d.addEventListener('click',e=>{
    const el=e.target, tab=el.closest('.status-item')?.firstElementChild.textContent;
    if (['已采购','待发货','发货中','已发货'].includes(tab)) {
      forbidden.push(tab);
      $('stop').click();
    }
    if (el.matches('tbody input') && incoming.includes(el.value)) extraClicks.push(el.value);
    if (el.matches('thead input') && [...d.querySelectorAll('tbody input')].some(x=>incoming.includes(x.value)))
      extraClicks.push('全选新单');
    if (changed>0 && tab===C && s.lists[B].length && !s.lists[C].some(id=>ids.includes(id))) {
      const count=(delays.get(changed)||0)+1;
      delays.set(changed,count);
      // The next scan after wave one still shows only a new order.
      if (changed!==1 || count>=2) s.lists[C].push(s.lists[B].shift());
    }
  },true);
  try {
    await t.go('compactStart');
    const log=t.log();
    assert.ok(split && delays.get(1)>=2,'必须等待第一波之后迟到的原单 '+log);
    assert.deepEqual(forbidden,[],'不得切换至其他主分类 '+log);
    assert.deepEqual(extraClicks,[],'不能点选新单或包含新单的全选框 '+log);
    assert.ok(!s.calls.some(c=>c.ids.some(id=>incoming.includes(id))),log);
    for (const action of ['批量申请运单号','确定','下载平台面单'])
      assert.deepEqual(actions(action),[ids],action+' 只能执行一次 '+log);
    const ok=mode==='ok'||mode==='silent';
    const expected=ok?groups:groups.slice(0,2);
    for (const action of ['批量采购','提交订单','确认订单'])
      assert.deepEqual(actions(action),expected,action+' 每批只执行一次 '+log);
    assert.equal(changed,expected.length,log);
    assert.ok($('stop').disabled && !$('dismiss').disabled,log);
    const marker=JSON.parse(w.localStorage.getItem(key));
    if (ok) {
      assert.equal($('status').className,'ok',log);
      assert.equal(marker,null,log);
      assert.deepEqual(s.lists[A],[incoming[0]]);
      assert.deepEqual(s.lists[B],[]);
      assert.deepEqual(s.lists[C],incoming.slice(1));
      assert.deepEqual(s.lists['已采购'],ids);
      const last=s.calls.findLastIndex(c=>c.action==='确认订单');
      const tail=s.calls.slice(last+1);
      assert.ok(tail.length<=1 && tail.every(c=>c.action==='搜索'),
        '最后只允许一次读取原单是否移出，不能重复刷新 '+log);
    } else {
      assert.equal($('status').className,'bad',log);
      assert.equal(marker?.action,'确认订单',log);
      assert.ok($('compactStart').disabled,log);
      assert.match(log,mode==='failure'?/失败订单数增加/:/已点过确认|已经处理过|回流/);
    }
    const count=s.calls.length;
    await wait(330);
    assert.equal(s.calls.length,count,'结束后不应再次刷新或处理新单');
    assert.deepEqual(forbidden,[]);
  } finally { observer.disconnect();t.close(); }
}

test('画布五单按 2+1+1+1 迟到，逐批回执齐全，忽略途中及收尾新单并停止',()=>run('ok'));
test('画布五单分批时前批原单回流，停止且不重复提交',()=>run('return'));
test('画布五单分批时采购失败计数增加，停止且不处理剩余原单',()=>run('failure'));

test('画布 2+1+1+1 全无回执，等待迟到的原单，全部移出即结束',()=>run('silent'));
