'use strict';
// Run against the installed extension file, using a local fake order page only.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {mk,target}=require('./try.cjs');
const js=fs.readFileSync('outputs/扩展版/assistant.js','utf8');
const A='未申请运单号',B='运单号申请中',C='待提交采购';
const extra=['995500000000000001','995500000000000002'];
async function scenario(mode) {
  const t=await mk({unapplied:mode==='more'?3:2,pageSize:2},false,target,js);
  const {s,w,$}=t;
  const ids=[...s.lists[A]], calls=label=>s.calls.filter(x=>x.action===label);
  const d=w.document;
  let changed=false,queries=0,later=0;
  const observer=new w.MutationObserver(()=>{
    if (changed || s.busy || !calls('确定').length || s.lists[B].length!==2) return;
    changed=true;
    observer.disconnect();
    if (mode==='mixed') s.lists[B].unshift(extra[0]);
    else if (mode==='failure') {
      s.lists['运单号申请失败'].push(s.lists[B].pop());
      s.lists[A].push(extra[0]);
    } else {
      s.lists[A].unshift(...extra);
      if (mode==='late' || mode==='stuck') s.lists[A].push(s.lists[B].pop());
      if (mode==='duplicate') s.lists[A].push(extra[0]);
    }
    s.refresh();
  });
  try {
    await t.go('preview');
    observer.observe(d.querySelector('tbody'),{childList:true});
    d.addEventListener('click',e=>{
      if (!changed || s.current!==A) return;
      if (e.target.closest('.btn-next')) later++;
      if (e.target.closest('button')?.textContent==='搜索') {
        queries++;
        if (mode==='late' && queries===2) s.lists[B].push(s.lists[A].pop());
        if (queries>5) $('stop').click();
      }
    },true);
    if (mode==='stuck') {
      const now=w.Date.now;
      const expire=new w.MutationObserver(()=>{
        if ($('status').textContent.includes('秒后只查状态')) {
          expire.disconnect();
          w.Date.now=()=>now()+3600000;
        }
      });
      expire.observe($('status'),{childList:true});
    }
    await t.go('run');
    assert.ok(changed,t.log());
    assert.ok(!s.calls.some(x=>x.ids.some(id=>extra.includes(id))),'不得勾选新单');
    assert.ok(queries<=5,t.log());
    if (mode==='late' || mode==='more' || mode==='mixed') {
      assert.equal($('status').className,'ok',t.log());
      assert.deepEqual([...s.lists['已采购']].sort(),ids.sort());
      if (mode==='mixed') {
        assert.deepEqual(s.lists[B],[extra[0]]);
        assert.match(t.log(),/同页/);
        assert.deepEqual(calls('下载平台面单').flatMap(c=>c.ids).sort(),ids.sort());
      } else {
        assert.deepEqual(s.lists[A],extra);
        assert.ok(later>=1);
      }
      assert.equal(w.localStorage.length,0);
      if (mode==='late') assert.equal(queries,2,t.log());
    } else {
      assert.equal($('status').className,'bad',t.log());
      assert.equal(calls('下载平台面单').length+calls('批量采购').length,0,t.log());
      assert.ok(w.localStorage.length,t.log());
      if (mode==='duplicate') assert.match(t.log(),/重复单号/);
      if (mode==='failure') assert.match(t.log(),/失败订单数增加/);
      if (mode==='stuck') {
        assert.equal(later,1);
        assert.equal(queries,1);
        assert.match(t.log(),/仍有本次 1 \/ 2 单/);
      }
    }
    assert.equal(calls('确定').length,mode==='more'?2:1);
  } finally {observer.disconnect();t.close();}
}
for(const [mode,label] of Object.entries({
  late:'新单挤满首页，原单在第 2 页等待，移出后才继续',
  stuck:'原单仍在第 2 页，超时保留中断记录',
  more:'跳过一整页新增订单，继续核对分页中的原订单',
  duplicate:'提交后发现跨页重复，保留中断保护',
  mixed:'后续阶段原单和新单混页，只勾原单并完成后续分页',
  failure:'原单移入失败列表，不能按成功继续'
})) test(label,()=>scenario(mode));
