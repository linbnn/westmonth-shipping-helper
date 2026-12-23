'use strict';
// Local canvas fixture. The five synthetic purchases skip the 已采购 list.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mk,wait}=require('./try.cjs');
const key='wm-ship-helper-2026-pending';

async function shippingCanvas(mode) {
  const waves=mode==='waves', applying='运单号申请中', ready='待提交采购';
  const t=await mk({unapplied:0,applying:waves?5:0,ready:waves?0:5,fail:'silent'},true);
  const {w,s,$}=t, d=w.document, find=q=>d.querySelector(q);
  const ids=[...s.lists[waves?applying:ready]], missing=ids[2];
  const batches=waves?[ids.slice(0,2),...ids.slice(2).map(id=>[id])]:[ids];
  const incoming=['990000000000000098','990000000000000099'];
  const lookups=[], extraClicks=[];
  const actions=name=>s.calls.filter(c=>c.action===name).map(c=>c.ids);
  const [pending,paid]=d.querySelectorAll('.status-list .status-item');
  const shipping=paid.cloneNode(true);
  shipping.firstElementChild.textContent='发货中';
  paid.after(shipping);
  const canvas=find('canvas'), overlay=canvas.nextElementSibling, rows=overlay.firstElementChild;
  const column=d.createElement('div');
  overlay.append(column);
  const history='990000000000000077';
  let view=pending, visits=0;
  const forbidden=[], drawn=new Set();
  function cell(parent,x,y,width,height,text='') {
    const el=d.createElement('div');
    el.textContent=text;
    el.getBoundingClientRect=()=>new w.DOMRect(x,y,width,height);
    el.getClientRects=()=>el.isConnected?[el.getBoundingClientRect()]:[];
    parent.append(el);
    return el;
  }
  function drawColumn() {
    column.replaceChildren();
    if (view!==shipping) return;
    cell(column,975,410,80,20,'采购状态');
    // The real canvas renders columns separately. Redraw the status layer
    // only for currently visible rows, including after a virtual scroll.
    for (const el of rows.querySelectorAll('span')) {
      const id=el.textContent;
      if (id!==history && !ids.includes(id)) continue;
      drawn.add(id);
      const y=el.getBoundingClientRect().top-24;
      const box=cell(column,975,y,140,84);
      const invalid=id===missing && (mode==='missing' || mode==='wrong');
      if (!(invalid && mode==='missing'))
        cell(box,975,y,72,16,invalid?'未采购':'已采购');
      cell(box,975,y+17,138,16,'OP990000000000'+(ids.indexOf(id)+1));
      cell(box,975,y+34,140,20,'采购单状态：发货中');
      // An unrelated column in the same row must not stand in for 采购状态.
      if (invalid) cell(column,755,y,65,16,'已采购');
    }
  }
  const observer=new w.MutationObserver(drawColumn);
  observer.observe(rows,{childList:true});
  // In the split run the label covers all five, but the ERP moves the
  // orders out of 运单号申请中 in waves. The first and last purchases
  // immediately make room for two unrelated orders in 待提交采购.
  let split=false, changed=0;
  const arrivals=new w.MutationObserver(()=>{
    if (!split && actions('下载平台面单').length && s.lists[ready].length===ids.length) {
      split=true;
      s.lists[applying].push(...s.lists[ready].splice(2));
      s.refresh();
    }
    const n=actions('确认订单').length;
    if (n<=changed || s.lists['已采购'].length!==batches.slice(0,n).flat().length) return;
    changed=n;
    if (n===1) s.lists[ready].unshift(incoming[0]);
    if (n===batches.length) s.lists[ready].push(incoming[1]);
    s.refresh();
  });
  if (waves) arrivals.observe(find('tbody'),{childList:true});
  function show(next) {
    view=next;
    for (const tab of [pending,paid,shipping]) tab.classList.toggle('active',tab===next);
    find('.sub-status-list').hidden=find('.toolbar').hidden=next!==pending;
    column.replaceChildren();
    if (next===pending) return;
    lookups.push([next.firstElementChild.textContent,actions('确认订单').length,s.lists['已采购'].length]);
    if (next===shipping) visits++;
    // Insert an old order before the last target. The final order can only
    // be verified after scrolling, not by looking at the first five rows.
    const ledger=next===paid?[]:[...s.lists['已采购']];
    if (ledger.length) ledger.splice(4,0,history);
    paid.querySelector('.count').textContent='';
    shipping.querySelector('.count').textContent=s.lists['已采购'].length+1;
    find('.el-pagination__total').textContent='共 '+ledger.length+' 条';
    find('thead input').disabled=!ledger.length;
    const body=find('tbody');
    body.replaceChildren();
    for (const id of ledger) {
      const row=body.insertRow();
      for (const value of ['',id,'模拟店铺','平台编号','物流信息','']) row.insertCell().textContent=value;
    }
    if (!ledger.length) body.insertRow().insertCell().textContent='暂无数据';
  }
  d.addEventListener('click',e=>{
    if (waves && view===pending) {
      const tab=e.target.closest('.status-item')?.firstElementChild.textContent;
      if (changed && tab===ready && s.lists[applying].length && !s.lists[ready].some(id=>ids.includes(id)))
        s.lists[ready].push(s.lists[applying].shift());
      if (e.target.matches('tbody input') && incoming.includes(e.target.value)) extraClicks.push(e.target.value);
      if (e.target.matches('thead input') && [...d.querySelectorAll('tbody input')].some(el=>incoming.includes(el.value)))
        extraClicks.push('全选新单');
    }
    if (paid.contains(e.target)) return show(paid);
    if (shipping.contains(e.target)) return show(shipping);
    if (view===pending) return;
    if (pending.contains(e.target)) return show(pending);
    e.preventDefault();
    e.stopImmediatePropagation();
    if (find('.filters button').contains(e.target)) show(view);
    else forbidden.push(e.target.tagName);
  },true);
  try {
    const option=d.createElement('option');
    option.value='0.4';
    $('timeout').append(option);
    $('timeout').value=option.value;
    await t.go('auto');
    const log=t.log();
    assert.ok(visits>0,'应只读核对发货中列表 '+log);
    assert.deepEqual(forbidden,[],'核对期间不得点选订单或发货操作');
    for (const action of ['批量采购','提交订单','确认订单'])
      assert.deepEqual(actions(action),batches,log);
    const marker=JSON.parse(w.localStorage.getItem(key));
    if (mode==='ok' || waves) {
      assert.ok(drawn.has(ids.at(-1)),'需要滚动画布查看末行 '+log);
      assert.equal($('status').className,'ok',log);
      assert.equal(view,pending,log);
      assert.equal(marker,null,log);
      if (waves) {
        assert.ok(split && changed===4 && drawn.has(history),log);
        assert.deepEqual(actions('下载平台面单'),[ids],log);
        assert.deepEqual(extraClicks,[],'新单不能被临时勾选 '+log);
        assert.ok(!s.calls.some(c=>c.ids.some(id=>incoming.includes(id))),log);
        assert.deepEqual(s.lists[ready],incoming,log);
        assert.deepEqual(s.lists['已采购'],ids,log);
        assert.ok($('stop').disabled && !$('dismiss').disabled,log);
        const count=s.calls.length;
        await wait(330);
        assert.equal(s.calls.length,count,'收尾后不能继续刷新 '+log);
        assert.deepEqual(lookups,[['已采购',4,5],['发货中',4,5]],
          '只允许所有确认移出后在两个分类各查一次 '+log);
      }
    } else {
      assert.equal($('status').className,'bad',log);
      assert.equal(marker?.action,'确认订单',log);
      assert.ok(marker.count>=1 && $('compactStart').disabled,log);
    }
  } finally {arrivals.disconnect();observer.disconnect();t.close();}
}
test('画布已采购为空，发货中夹有历史单，滚动核实五个系统单号和对应的已采购状态',()=>shippingCanvas('ok'));
test('画布目标行缺少采购状态，其他列和相邻行有已采购也保留中断',()=>shippingCanvas('missing'));
test('画布同一行显示未采购，不能凭发货中、采购单号或其他列文字判定成功',()=>shippingCanvas('wrong'));
test('画布 2+1+1+1 四批都无回执，忽略两笔新单，最后一次滚动核实发货中的五个原单',()=>shippingCanvas('waves'));
