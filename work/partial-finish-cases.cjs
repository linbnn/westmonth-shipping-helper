'use strict';
// Four synthetic orders. The last one enters 待提交采购 later than the first three.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {mk}=require('./try.cjs');
const marker='wm-ship-helper-2026-pending';
const guardKey='wm-ship-helper-2026-missing-receipts';
const A='未申请运单号', B='运单号申请中', C='待提交采购', PAID='已采购';
const SENDING='发货中', SENT='已发货';

async function exercise({failure=false,lateFailure=false,storageFailure=false}={}) {
  const t=await mk({unapplied:4,fail:'silent'});
  const {w,s,$}=t, d=w.document, find=selector=>d.querySelector(selector);
  const ids=[...s.lists[A]], batches=[ids.slice(0,3),ids.slice(3)];
  const missing=ids[3], fresh='990000000000000099';
  const actions=label=>s.calls.filter(r=>r.action===label).map(r=>r.ids);
  const [pending,paid]=d.querySelectorAll('.status-list .status-item');
  const sending=paid.cloneNode(true),sent=paid.cloneNode(true);
  sending.firstElementChild.textContent=SENDING;
  sent.firstElementChild.textContent=SENT;
  paid.after(sending,sent);
  const body=find('tbody'), reads=[];
  let split=false, released=false, failed=false, received=false;
  let rejected=false;
  if (storageFailure) {
    // Simulate a quota error for the new guard only. The older pending marker
    // must still be readable and must not be cleared on the failure path.
    const setItem=w.Storage.prototype.setItem;
    w.Storage.prototype.setItem=function(key,value) {
      if (key===guardKey && s.lists[PAID].length===4) {
        rejected=true;
        throw new w.DOMException('演示存储空间不足','QuotaExceededError');
      }
      return setItem.call(this,key,value);
    };
  }
  const observer=new w.MutationObserver(()=>{
    if (!split && s.lists[C].length===4 && actions('下载平台面单').length) {
      split=true;
      s.lists[B].push(...s.lists[C].splice(3));
      s.refresh();
    }
    if (failure && !failed && s.lists[PAID].length===4) {
      failed=true;
      s.lists['采购失败'].push(s.lists[PAID].pop());
      s.refresh();
    }
    if (!received && s.lists[PAID].includes(fresh)) {
      received=true;
      const alert=d.createElement('div');
      alert.className='el-message el-message--success';
      alert.textContent='采购订单提交成功';
      d.body.append(alert);
      w.setTimeout(()=>alert.remove(),1800);
    }
  });
  observer.observe(body,{childList:true});
  const unsafeChecks=[];
  let returned=false;
  d.addEventListener('click',e=>{
    if (returned) {
      if (e.target.matches('thead input')) unsafeChecks.push('全选');
      if (e.target.matches('tbody input') && e.target.value===missing) unsafeChecks.push('旧单');
    }
    if (split && !released && s.lists[PAID].length===3 &&
        e.target.closest('.sub-status-list .status-item')?.firstElementChild.textContent===B) {
      released=true;
      s.lists[C].push(...s.lists[B].splice(0));
    }
    const tab=e.target.closest('.status-list .status-item');
    if (tab && tab!==pending) reads.push(tab.firstElementChild.textContent);
    if (lateFailure && !failed && s.lists[PAID].length===4 &&
        e.target.closest('button')?.textContent==='搜索') {
      failed=true;
      s.lists['采购失败'].push(s.lists[PAID].pop());
    }
  },true);
  try {
    await t.go('compactStart');
    const log=t.log(), mark=JSON.parse(w.localStorage.getItem(marker));
    assert.ok(split && released,log);
    assert.equal(failed,failure||lateFailure,log);
    assert.equal(rejected,storageFailure,log);
    assert.deepEqual(s.lists[C],[],log);
    for (const action of ['批量申请运单号','确定','下载平台面单'])
      assert.deepEqual(actions(action),[ids],action+' 仅整批执行一次 '+log);
    for (const action of ['批量采购','提交订单','确认订单'])
      assert.deepEqual(actions(action),batches,action+' 必须分 3 + 1 两批，且每单只执行一次 '+log);
    assert.deepEqual(reads,[],log);
    assert.ok($('body').hidden,'不应自动展开详情 '+log);
    if (failure || lateFailure || storageFailure) {
      assert.equal($('status').className,'bad',log);
      assert.match(log,storageFailure?/防重记录未保存/:/失败订单数增加/,log);
      assert.equal(mark?.action,'确认订单',log);
      assert.equal(mark.count,1,log);
      assert.ok($('compactStart').disabled && !$('clear').hidden,log);
      assert.equal(JSON.parse(w.localStorage.getItem(guardKey)).length,3);
      return;
    }
    assert.equal(mark,null,log);
    assert.equal($('status').className,'ok',log);
    assert.match($('compactState').textContent,/已完成 4 单/,log);
    assert.equal($('edgeLabel').textContent,'完成',log);
    assert.ok(!$('compactStart').disabled && !$('compactStart').hidden && $('clear').hidden,log);

    // A subsequent one-click run should purchase only the new order. The old
    // one must not be selected even transiently while both are on the same page.
    const stored=JSON.stringify(w.localStorage);
    for (const id of ids) assert.ok(!stored.includes(id),'本机不能明文保存订单号');
    const digests=ids.map(id=>createHash('sha256').update('wm-receipt:'+id).digest('hex'));
    const guards=JSON.parse(w.localStorage.getItem(guardKey));
    assert.deepEqual(guards.map(([hash])=>hash),digests,'只保存缺回执原单的摘要');
    assert.ok(guards[0][1]>w.Date.now(),'防重记录需要在下一轮仍生效');
    returned=true;
    assert.equal(s.lists[PAID].pop(),missing);
    s.lists[C].push(missing,fresh);
    s.refresh();
    await t.go('compactStart');
    assert.ok(received,t.log());
    assert.equal($('status').className,'ok',t.log());
    assert.equal(w.localStorage.getItem(marker),null,t.log());
    assert.deepEqual(s.lists[C],[missing],t.log());
    for (const action of ['批量采购','提交订单','确认订单'])
      assert.deepEqual(actions(action),[...batches,[fresh]],action+' 只允许操作新单 '+t.log());
    assert.deepEqual(unsafeChecks,[],t.log());
    assert.ok(!$('compactStart').disabled && !$('compactStart').hidden,t.log());

    // Simulate reopening the page with only the old order. The previous
    // successful run must not have cleared the unrelated duplicate guard.
    const reopened=await mk({unapplied:0,ready:[missing],start:C});
    try {
      for (const [key,value] of Object.entries(w.localStorage))
        reopened.w.localStorage.setItem(key,value);
      await reopened.go('compactStart');
      const {s:orders,$:ui}=reopened, detail=reopened.log();
      assert.deepEqual(orders.calls.filter(c=>['全选','批量采购','提交订单','确认订单'].includes(c.action)),[],detail);
      assert.deepEqual(orders.lists[C],[missing],detail);
      assert.match(ui('compactState').textContent,/已跳过 1 单/,detail);
      assert.notEqual(ui('status').className,'bad',detail);
      assert.ok(!ui('compactStart').disabled && !ui('compactStart').hidden && ui('clear').hidden,detail);
      assert.equal(reopened.w.localStorage.getItem(marker),null,detail);
    } finally {reopened.close();}
  } finally {observer.disconnect();t.close();}
}

test('3 + 1 单全移出，不查询结果页，收起栏只发新单，单独回流的旧单跳过',()=>exercise());
test('3 + 1 单全移出但末批采购失败数增加时仍须阻断',()=>exercise({failure:true}));
test('最后一次读取待提交采购时失败数增加，仍保留原中断',()=>exercise({lateFailure:true}));
test('首批移出后下一批防重摘要写入失败，仍保留原中断',()=>exercise({storageFailure:true}));
