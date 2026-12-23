'use strict';
// Only synthetic orders. The ERP moves orders before its 已采购 index catches up.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mk}=require('./try.cjs');
const A='未申请运单号',B='运单号申请中',C='待提交采购',PAID='已采购';
const key='wm-ship-helper-2026-pending';

async function exercise({total=6,first=2,partial=false,missing=false,receipt=false,reappear=false,incoming=false,delayed=false,failed=false}={}) {
  const t=await mk({unapplied:total,fail:'silent'},true);
  const {s,w,$}=t,d=w.document;
  const ids=[...s.lists[A]], batches=[ids.slice(0,first),ids.slice(first)], extra='990000000000999999';
  const wrong=[];
  const events=action=>s.calls.filter(c=>c.action===action).map(c=>c.ids);
  const find=selector=>d.querySelector(selector);
  const [pending,paid]=d.querySelectorAll('.status-list .status-item');
  const body=find('tbody'), ledger=[], forbidden=[], atConfirm=[];
  let split=false, advanced=false, issued=false, viewing=false, reported=false, loaded=false;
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
  function setPaid(value) {
    viewing=value;
    find('.sub-status-list').hidden=find('.toolbar').hidden=value;
    pending.classList.toggle('active',!value);
    paid.classList.toggle('active',value);
  }
  function render(visible) {
    paid.querySelector('.count').textContent=visible.length || '';
    find('.el-pagination__total').textContent='共 '+visible.length+' 条';
    find('thead input').disabled=!visible.length;
    body.replaceChildren();
    for (const id of visible) {
      const row=body.insertRow();
      for (const value of ['',id,'演示店铺','平台编号','物流信息',PAID])
        row.insertCell().textContent=value;
    }
    if (!visible.length) body.insertRow().insertCell().textContent='暂无数据';
  }
  function showLedger() {
    const visible=s.lists[PAID].filter(id=>!missing || !batches[0].includes(id) ||
      (partial && id===ids[0]));
    ledger.push({sent:events('确认订单').length,visible,remaining:[...s.lists[C]],
      record:JSON.parse(w.localStorage.getItem(key))});
    if (delayed || (partial && !missing)) {
      // The page may transiently display one early row while the query is still loading.
      const mask=d.createElement('div');
      mask.className='el-loading-mask';
      find('.el-table').append(mask);
      render(partial?[ids[0]]:[]);
      w.setTimeout(()=>{
        loaded=true;
        if (viewing) render(visible);
        mask.remove();
      },2700);
    } else render(visible);
  }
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
    if (paid.contains(e.target)) {
      setPaid(true);
      showLedger();
    } else if (viewing && pending.contains(e.target)) {
      setPaid(false);
      // The fixture handles the real transition back to 待采购 and re-renders.
    } else if (viewing) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (find('.filters button').contains(e.target)) showLedger();
      else forbidden.push(e.target.textContent || e.target.tagName);
    }
  },true);
  try {
    const limit=d.createElement('option');
    limit.value='0.4';
    $('timeout').append(limit);
    $('timeout').value=limit.value;
    await t.go('auto');
    const log=t.log();
    assert.ok(split,log);
    assert.deepEqual(forbidden,[],'已采购只允许查询');
    assert.equal(ledger.length,reappear||failed?0:1,'未确认完不能查，确认完只查一次 '+log);
    if (ledger.length) {
      const [{sent,remaining,record}]=ledger;
      assert.equal(sent,2,'必须先完成两批确认 '+log);
      assert.deepEqual(remaining,incoming?[extra]:[],'查询前原单必须已移出待提交采购 '+log);
      assert.equal(record?.action,'确认订单',log);
      assert.equal(record.count+(record.prior||0),total,'回查完成前必须保留全批中断记录 '+log);
    }
    if (incoming) {
      assert.deepEqual(wrong,[],'混页不能勾选新单或先全选');
      assert.deepEqual(s.lists[C],[extra],log);
      assert.equal(s.calls.some(c=>c.ids.includes(extra)),false,log);
      assert.match(log,/本批 14 单 · 已核实 14 · 已点确认待核实 0 · 未点确认 0/);
    }
    for (const action of ['批量申请运单号','确定','下载平台面单'])
      assert.deepEqual(events(action),[ids],action+' 应整批仅执行一次 '+log);
    for (const action of ['批量采购','提交订单','确认订单']) {
      const actual=events(action);
      assert.deepEqual(actual,reappear||failed?[batches[0]]:batches,action+' 不得漏单或重复操作 '+log);
    }
    assert.equal(advanced,!failed,'明确失败应在第二批前停止 '+log);
    assert.equal(reported,failed,log);
    assert.ok(!viewing && pending.classList.contains('active'),'查完应回到待采购 '+log);
    if (delayed || (partial && !missing)) assert.ok(loaded,'应等加载结束后再判定 '+log);
    const unresolved=first-(partial?1:0);
    if (!reappear && !failed)
      assert.equal(atConfirm[1]?.prior,first,'下一批确认时必须保留第一批尚未核实的全部单数 '+log);
    const marker=JSON.parse(w.localStorage.getItem(key));
    if (missing || reappear || failed) {
      assert.equal($('status').className,'bad',log);
      if (failed) assert.match(log,/失败订单数增加|采购失败订单数增加/);
      assert.equal(marker?.action,'确认订单',log);
      assert.equal(marker.count,unresolved,log);
      assert.ok($('run').disabled && $('auto').hidden,log);
    } else {
      assert.deepEqual(ledger[0].visible,ids,'一次核对两批完整系统单号 '+log);
      assert.equal($('status').className,'ok',log);
      assert.equal(marker,null,log);
    }
    if (receipt) assert.ok(issued,log);
  } finally {observer.disconnect();t.close();}
}

test('6 单先到 2 单，继续确认后续 4 单，最后一次核齐',()=>exercise());
test('14 单先到 4 单，继续 10 单，最后查询加载中仅出现 1 单，加载完再核齐',()=>
  exercise({total:14,first:4,partial:true}));
test('首批 4 单无回执，其余 10 单混进新单，仍只确认原 14 单并统一回查',()=>
  exercise({total:14,first:4,incoming:true}));
test('两批确认后已采购加载较慢，等待加载结束，不点第二次搜索',()=>
  exercise({delayed:true}));
test('首批始终查不到，后续 4 单照常确认并核实，只留下前 2 单中断',()=>
  exercise({missing:true}));
test('首批 2 单只查到 1 单，后续 4 单核实后只留下 1 单中断',()=>
  exercise({missing:true,partial:true}));
test('后续 4 单的成功回执不能消除前 2 单的中断保护',()=>
  exercise({missing:true,receipt:true}));
test('尚未核实的原单混回待提交采购，不重复提交或确认',()=>
  exercise({missing:true,reappear:true}));
test('首批确认后失败数增加，停止后续批次，不用结果回查覆盖失败',()=>
  exercise({failed:true}));
