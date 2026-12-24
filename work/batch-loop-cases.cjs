'use strict';
// Only synthetic orders. The ERP moves orders before its 已采购 index catches up.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mk}=require('./try.cjs');
const A='未申请运单号',B='运单号申请中',C='待提交采购',PAID='已采购';
const key='wm-ship-helper-2026-pending';

async function exercise({total=6,first=2,receipt=false,reappear=false,incoming=false,failed=false}={}) {
  const t=await mk({unapplied:total,fail:'silent'},true);
  const {s,w,$}=t,d=w.document;
  const ids=[...s.lists[A]], batches=[ids.slice(0,first),ids.slice(first)], extra='990000000000999999';
  const wrong=[];
  const events=action=>s.calls.filter(c=>c.action===action).map(c=>c.ids);
  const find=selector=>d.querySelector(selector);
  const [pending,paid]=d.querySelectorAll('.status-list .status-item');
  const body=find('tbody'), forbidden=[], atConfirm=[];
  let split=false, advanced=false, issued=false, reported=false;
  // Deliver the label result in waves. A successful label download does not
  // imply all its orders are eligible for purchase in the very next query.
  const observer=new w.MutationObserver(()=>{
    if (!split && s.lists[C].length===total && events('下载平台面单').length) {
      split=true;
      s.lists[B].push(...s.lists[C].splice(first));
      s.refresh();
    }
    if (failed && !reported && s.lists[PAID].length===first) {
      reported=true;
      s.lists['采购失败'].push(ids[0]);
      s.refresh();
    }
    if (receipt && !issued && s.lists[PAID].length===total) {
      issued=true;
      const alert=d.createElement('div');
      alert.className='el-message el-message--success';
      alert.textContent='采购订单提交成功';
      d.body.append(alert);
      w.setTimeout(()=>alert.remove(),1500);
    }
  });
  observer.observe(body,{childList:true});
  d.addEventListener('click',e=>{
    if (incoming && e.target.matches('tbody input') && e.target.value===extra) wrong.push(extra);
    if (incoming && e.target.matches('thead input') && find('tbody input[value="'+extra+'"]')) wrong.push('全选');
    if (e.target.closest('button')?.textContent==='确认订单')
      atConfirm.push(JSON.parse(w.localStorage.getItem(key)));
    // Release the second wave on the next waybill query after batch one leaves C.
    // It must not depend on a visit to 已采购 or a click back to 待采购.
    if (!advanced && split && s.lists[PAID].length===first &&
        e.target.closest('.sub-status-list .status-item')?.firstElementChild.textContent===B) {
      advanced=true;
      s.lists[C].push(...s.lists[B].splice(0));
      if (incoming) s.lists[C].splice(3,0,extra);
      if (reappear) s.lists[C].push(ids[0]);
    }
    if (paid.contains(e.target)) forbidden.push('已采购');
  },true);
  try {
    const limit=d.createElement('option');
    limit.value='0.4';
    $('timeout').append(limit);
    $('timeout').value=limit.value;
    await t.go('auto');
    const log=t.log();
    assert.ok(split,log);
    assert.deepEqual(forbidden,[],'不能打开已采购 '+log);
    if (incoming) {
      assert.deepEqual(wrong,[],'混页不能勾选新单或先全选');
      assert.deepEqual(s.lists[C],[extra],log);
      assert.equal(s.calls.some(c=>c.ids.includes(extra)),false,log);
      assert.match(log,/本批 14 单 · 已移出待提交采购 14 单 · 已点确认 14 单 · 未点确认 0/);
    }
    for (const action of ['批量申请运单号','确定','下载平台面单'])
      assert.deepEqual(events(action),[ids],action+' 应整批仅执行一次 '+log);
    for (const action of ['批量采购','提交订单','确认订单']) {
      const actual=events(action);
      assert.deepEqual(actual,reappear||failed?[batches[0]]:batches,action+' 不得漏单或重复操作 '+log);
    }
    assert.equal(advanced,!failed,'明确失败应在第二批前停止 '+log);
    assert.equal(reported,failed,log);
    assert.ok(pending.classList.contains('active'),log);
    assert.equal(atConfirm[0].count,first,log);
    assert.ok(atConfirm.every(m=>m.action==='确认订单' && !m.prior),log);
    const marker=JSON.parse(w.localStorage.getItem(key));
    if (failed || reappear) {
      assert.equal($('status').className,'bad',log);
      if (failed) {
        assert.match(log,/失败订单数增加/);
        assert.equal(marker?.count,first,log);
      } else assert.match(log,/已经处理过|回流|已点过确认/,log);
      assert.ok($('compactStart').disabled,log);
    } else {
      assert.equal($('status').className,'ok',log);
      assert.equal(marker,null,log);
      assert.equal(atConfirm[1].count,total-first,log);
      assert.equal(s.current,C,log);
      assert.doesNotMatch(log,/切换筛选 · (已采购|发货中|已发货|待发货)/);
    }
    if (receipt) assert.ok(issued,log);
  } finally {observer.disconnect();t.close();}
}

test('6 单先到 2 单，继续余下 4 单，无回执仍结束',()=>exercise());
test('14 单先到 4 单，继续 10 单，确认完毕不访问结果分类',()=>exercise({total:14,first:4}));
test('首批 4 单无回执，其余 10 单混进新单，仍只确认原 14 单',()=>exercise({total:14,first:4,incoming:true}));
test('只有后一批收到成功提示，均已移出时结束',()=>exercise({receipt:true}));
test('前批原单混回待提交采购，不重复提交或确认',()=>exercise({reappear:true}));
test('首批确认后失败数增加，停止后续批次',()=>exercise({failed:true}));
