'use strict';
// Offline orders only. Watch individual clicks as well as the final batch so that
// selecting an extra order and then undoing that selection also fails the test.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mk}=require('./try.cjs');
const A='未申请运单号', B='运单号申请中', C='待提交采购';
const actions=['批量申请运单号','确定','下载平台面单','批量采购','提交订单','确认订单'];
const incoming='990000000000000101';

async function mixed({stage=A,total=3,canvas=true,manual=false,index=1,options={},blocked=false}) {
  const t=await mk({unapplied:total,...options},canvas);
  const {w,s,$}=t, d=w.document, originals=[...s.lists[A]];
  const events=action=>s.calls.filter(c=>c.action===action);
  const rowClicks=[], mixedHeader=[], switched=[];
  let injected=false;
  function addOrder() {
    injected=true;
    s.lists[stage].splice(index,0,incoming);
  }
  d.addEventListener('click',e=>{
    const el=e.target;
    if (el.matches('tbody input[type=checkbox]')) rowClicks.push(el.value);
    if (el.matches('thead input[type=checkbox]') &&
        [...d.querySelectorAll('tbody input')].some(n=>n.value===incoming))
      mixedHeader.push(s.current);
    const label=el.closest('.status-item')?.firstElementChild.textContent;
    if (label) switched.push(label);
    // Insert during the query after preflight, before the first write.
    if (!manual && !injected && stage===A && label===A && switched.includes(C)) addOrder();
  },true);
  const mo=new w.MutationObserver(()=>{
    if (!injected && stage!==A && s.lists[stage].length) {
      // A different order enters the next stage during a previous action.
      addOrder();
      s.refresh();
    }
  });
  mo.observe(d.querySelector('tbody'),{childList:true});
  try {
    if (blocked) {
      const limit=d.createElement('option');
      limit.value='0.2';
      $('timeout').append(limit);
      $('timeout').value=limit.value;
    }
    if (manual) {
      await t.go('preview');
      addOrder();
      s.refresh();
      await t.go('run');
    } else await t.go('auto');
    const log=t.log();
    assert.ok(injected,'测试未插入新单 '+log);
    assert.deepEqual(mixedHeader,[],'混页不能使用全选 '+log);
    assert.ok(!rowClicks.includes(incoming),'不能点击新单复选框 '+log);
    assert.ok(!s.calls.some(c=>c.ids.includes(incoming)),'不能选中或操作新单 '+log);
    if (blocked) {
      assert.equal($('status').className,'bad',log);
      assert.ok(!s.calls.some(c=>actions.includes(c.action)),log);
      assert.deepEqual(s.lists['已采购'],[],log);
      return;
    }
    assert.equal($('status').className,'ok',log);
    assert.ok(rowClicks.length>0,'混页需要逐行勾选原单 '+log);
    for (const action of actions) {
      const all=events(action).flatMap(e=>e.ids);
      assert.deepEqual(all.sort(),[...originals].sort(),action+' 必须恰好处理每个原单一次 '+log);
    }
    for (const name of [A,B,C])
      assert.deepEqual(s.lists[name],name===stage?[incoming]:[],log);
    assert.deepEqual([...s.lists['已采购']].sort(),[...originals].sort(),log);
    assert.equal(w.localStorage.length,0,log);
  } finally {mo.disconnect(); t.close();}
}

test('手动预检后新增 1 单，普通表格仅执行原清单',()=>
  mixed({canvas:false,manual:true,index:0}));
test('一键预检后申请运单时出现新单，画布跨首屏逐行选择原 8 单',()=>
  mixed({total:8,index:5,options:{canvasScale:1.25,rowOffset:6}}));
test('运单申请完毕后新单混入面单页，75% 缩放忽略新单',()=>
  mixed({stage:B,index:0,options:{canvasScale:.75,rowOffset:6}}));
test('面单完成后新单混入待提交采购，滚动到末尾也不勾选新单',()=>
  mixed({stage:C,total:7,index:7,options:{canvasScale:1.25,markEvent:'pointerup'}}));
test('每页 3 单，原单与插入的新单跨多页，只确认原单',()=>
  mixed({total:7,index:1,options:{pageSize:3}}));
test('同页混入新单但画布行勾选框不可见，不能用全选替代',()=>
  mixed({blocked:true,options:{hideRowMarks:true}}));
test('同页原单的画布勾选无反应，不能提交或改为全选',()=>
  mixed({blocked:true,options:{ignoreRowMark:true}}));

test('新单占满首页，翻到下一页时又来一单，只重查列表且不漏掉原单',async()=>{
  const t=await mk({unapplied:3,pageSize:2},true);
  const {w,s,$}=t, d=w.document, original=[...s.lists[A]];
  const added=[incoming,'990000000000000102','990000000000000103'];
  let inserted=0, clicks=[];
  try {
    await t.go('preview');
    d.addEventListener('click',e=>{
      if (e.target.matches('tbody input')) clicks.push(e.target.value);
      if (!inserted && e.target.closest('.status-item')?.firstElementChild.textContent===A) {
        inserted=2;
        s.lists[A].unshift(...added.slice(0,2));
      } else if (inserted===2 && e.target.closest('.btn-next') && s.current===A) {
        s.lists[A].unshift(added[2]);
        inserted++;
      }
    },true);
    await t.go('run');
    assert.equal(inserted,3);
    assert.equal($('status').className,'ok',t.log());
    assert.match(t.log(),/条数变化/);
    assert.deepEqual([...s.lists['已采购']].sort(),original.sort());
    assert.deepEqual([...s.lists[A]].sort(),added.sort());
    assert.equal(clicks.some(id=>added.includes(id)),false);
    for (const a of actions) assert.deepEqual(s.calls.filter(x=>x.action===a).flatMap(x=>x.ids).sort(),original);
  } finally {t.close();}
});
