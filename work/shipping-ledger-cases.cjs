'use strict';
// Local table fixture. A successful purchase may leave 已采购 before the first query.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mk}=require('./try.cjs');
const READY='待提交采购',PAID='已采购',SENDING='发货中',SENT='已发货',WAITING='待发货';
const marker='wm-ship-helper-2026-pending';

function ledger(t,groups) {
  const {w}=t,d=w.document,find=q=>d.querySelector(q);
  const [pending,paid]=d.querySelectorAll('.status-list .status-item');
  const tabs=new Map([[PAID,paid]]);
  for (const name of [WAITING,SENDING,SENT]) {
    const tab=paid.cloneNode(true);
    tab.firstElementChild.textContent=name;
    tab.querySelector('.count').textContent=groups[name]?.length||'';
    paid.parentElement.append(tab);
    tabs.set(name,tab);
  }
  const trace={reads:[],forbidden:[],lostMarker:false};
  let current='';
  function select(name) {
    current=name;
    find('.sub-status-list').hidden=find('.toolbar').hidden=!!name;
    pending.classList.toggle('active',!name);
    for (const [label,tab] of tabs) {
      tab.classList.toggle('active',name===label);
      tab.querySelector('.count').textContent=groups[label]?.length||'';
    }
  }
  function render(name) {
    const items=groups[name]||[], body=find('tbody');
    trace.reads.push(name);
    find('.el-pagination__total').textContent='共 '+items.length+' 条';
    find('thead input').disabled=!items.length;
    body.replaceChildren();
    for (const [i,item] of items.entries()) {
      const {id,platform='980000000000001111',status=PAID,logistics=name}=item;
      const row=body.insertRow();
      row.insertCell().innerHTML='<input type="checkbox">';
      row.insertCell().textContent=id;
      row.insertCell().textContent='演示店铺';
      row.insertCell().textContent=platform;
      row.insertCell().textContent=logistics;
      const cell=row.insertCell();
      for (const text of [status,'OP990000000000'+i,'采购单状态：'+name]) {
        const part=d.createElement('span');
        part.textContent=text;
        cell.append(part);
      }
    }
    if (!items.length) body.insertRow().insertCell().textContent='暂无数据';
  }
  d.addEventListener('click',e=>{
    const label=[...tabs].find(([,tab])=>tab.contains(e.target))?.[0];
    if (!current && !label) return;
    if (JSON.parse(w.localStorage.getItem(marker))?.action!=='确认订单') trace.lostMarker=true;
    if (pending.contains(e.target)) {
      select('');
      return; // The regular fixture restores the original 待采购 list.
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (label) select(label);
    else if (!find('.filters button').contains(e.target)) {
      trace.forbidden.push(e.target.textContent||e.target.tagName);
      return;
    }
    const loading=d.createElement('div');
    loading.className='el-loading-mask';
    find('.el-table').append(loading);
    const request=current;
    w.setTimeout(()=>{
      loading.remove();
      if (current===request) render(request);
    },250);
  },true);
  return trace;
}

async function exercise({count=1,groups,ok=false,expect=[]}) {
  const t=await mk({unapplied:0,ready:count,start:READY,fail:'silent'});
  const {s,w,$}=t, ids=[...s.lists[READY]];
  try {
    const trace=ledger(t,groups(ids));
    assert.equal(w.document.querySelector('thead th:last-child').textContent,'采购状态');
    await t.go('auto');
    const log=t.log();
    for (const action of ['全选','批量采购','提交订单','确认订单']) {
      assert.deepEqual(s.calls.filter(c=>c.action===action).map(c=>c.ids),[ids],action+' 只能执行一次 '+log);
    }
    assert.deepEqual(trace.forbidden,[],'结果查询不能操作订单');
    assert.equal(trace.lostMarker,false,'完成核对前需保留中断记录');
    assert.ok(trace.reads.includes(PAID),log);
    for (const name of expect) assert.ok(trace.reads.includes(name),'没有核对“'+name+'” '+log);
    for (const name of new Set(trace.reads)) {
      assert.equal(trace.reads.filter(label=>label===name).length,1,'相同分类反复查询 '+trace.reads.join('/'));
    }
    const record=JSON.parse(w.localStorage.getItem(marker));
    if (ok) {
      assert.equal($('status').className,'ok',log);
      assert.equal(record,null,log);
      assert.ok(w.document.querySelector('.status-list .status-item').classList.contains('active'),log);
    } else {
      assert.equal($('status').className,'bad',log);
      assert.equal(record?.action,'确认订单',log);
      assert.equal(record.count,count,log);
      assert.ok($('compactStart').disabled && !$('clear').hidden,log);
    }
  } finally { t.close(); }
}

const old={id:'990000000000000099'};
test('已采购为空，发货中五单夹杂旧单，按系统单号和同行采购状态核齐后结束',()=>exercise({
  count:5,ok:true,expect:[SENDING],
  groups:ids=>({[SENDING]:[...ids.slice(0,4).map(id=>({id})),old,{id:ids[4]}]})
}));
test('同批订单分散在已采购、发货中与已发货，合并核对全部原单',()=>exercise({
  count:3,ok:true,expect:[SENDING,SENT],
  groups:([a,b,c])=>({[PAID]:[{id:a}],[SENDING]:[{id:b}],[SENT]:[{id:c}]})
}));
test('订单已转待发货且同行显示已采购，能够结束回查',()=>exercise({
  ok:true,expect:[WAITING],groups:([id])=>({[WAITING]:[{id}]})
}));
test('发货中仅物流列显示已采购，采购状态列仍为待采购，保留中断',()=>exercise({
  expect:[SENDING],groups:([id])=>({[SENDING]:[{id,status:'待采购',logistics:PAID}]})
}));
test('原单采购状态缺失，另一行已采购不能作为原单凭据',()=>exercise({
  expect:[SENDING],groups:([id])=>({[SENDING]:[{id,status:''},old]})
}));
test('发货中系统单号仅末位不同，平台单号相同也不能确认',()=>exercise({
  expect:[SENDING],groups:([id])=>({[SENDING]:[{id:id.slice(0,-1)+'8',platform:id}]})
}));
test('所有结果分类为空，默认设置下也必须在有限次数内停下并保留中断',()=>exercise({
  groups:()=>({})
}));
test('只读核对卡在发货中加载时共用 45 秒上限，保留记录且不重新确认',async()=>{
  const t=await mk({unapplied:0,ready:1,start:READY,fail:'silent'});
  const {w,s,$}=t;
  try {
    const trace=ledger(t,{});
    const clock=w.Date.now;
    const visits=[];
    let offset=0;
    w.Date.now=()=>clock()+offset;
    w.addEventListener('click',e=>{
      const tab=e.target.closest?.('.status-item');
      if (!tab) return;
      const name=tab.firstElementChild.textContent;
      if (name===PAID || name===SENDING) {
        visits.push(name);
        offset+=23000;
      }
    },true);
    await t.go('auto');
    assert.deepEqual(visits,[PAID,SENDING],t.log());
    assert.match($('status').textContent,/只读核对已到时/,t.log());
    assert.equal($('status').className,'bad');
    assert.equal(JSON.parse(w.localStorage.getItem(marker)).action,'确认订单');
    assert.equal(s.calls.filter(c=>c.action==='确认订单').length,1);
    assert.deepEqual(trace.forbidden,[]);
  } finally { t.close(); }
});
test('仅有“操作成功”且所有结果分类均无原单，只核对一轮，保留中断且不重新提交',async()=>{
  const t=await mk({unapplied:0,ready:2,start:READY,fail:'silent'});
  const {w,s,$}=t,d=w.document,ids=[...s.lists[READY]];
  try {
    const trace=ledger(t,{});
    let shown=false;
    const observer=new w.MutationObserver(()=>{
      if (!s.lists[PAID].length) return;
      observer.disconnect();
      s.lists[PAID].splice(0);
      s.refresh();
      const toast=d.createElement('div');
      toast.className='el-message el-message--success';
      toast.textContent='操作成功';
      d.body.append(toast);
      shown=true;
      w.setTimeout(()=>toast.remove(),1800);
    });
    observer.observe(d.querySelector('tbody'),{childList:true});
    await t.go('auto');
    const log=t.log();
    assert.ok(shown,'未触发通用成功提示 '+log);
    assert.deepEqual(trace.reads.slice().sort(),[PAID,SENDING,SENT,WAITING].sort(),log);
    assert.deepEqual(trace.forbidden,[],log);
    assert.equal(trace.lostMarker,false,log);
    for (const action of ['全选','批量采购','提交订单','确认订单']) {
      assert.deepEqual(s.calls.filter(c=>c.action===action).map(c=>c.ids),[ids],action+' 只能执行一次 '+log);
    }
    const record=JSON.parse(w.localStorage.getItem(marker));
    assert.equal($('status').className,'bad',log);
    assert.equal(record?.action,'确认订单',log);
    assert.equal(record.count,ids.length,log);
    assert.ok($('compactStart').disabled && !$('clear').hidden,log);
  } finally { t.close(); }
});
