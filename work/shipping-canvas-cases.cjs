'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fixture,C}=require('./no-ledger.cjs');
const B='运单号申请中';
for(const mode of ['正常','中途来新单','加载中报错','手动停止']) test(
  '画布 3 单仅 1 单需下载，确认转圈 23 秒，'+mode,async()=>{
  const t=await fixture({unapplied:3},true);
  const {d,s,w,$,visits,calls,tail,marker}=t;
  const ids=[...s.lists['未申请运单号']], newcomer='990000000000000077';
  let split=false,loaded=false,started=false;
  const during=[];
  const obs=new w.MutationObserver(()=>{
    if(!split && s.lists[B].length===3 && calls('确定').length) {
      split=true;
      s.lists[C].push(...s.lists[B].splice(1));
      s.refresh();
    }
  });
  obs.observe(d.querySelector('tbody'),{childList:true});
  d.addEventListener('click',e=>{
    if (started && !loaded && e.target.closest('button,.status-item')) during.push(e.target.textContent);
    if (e.target.closest('button')?.textContent!=='确认订单') return;
    started=true;
    const mask=d.createElement('div');
    mask.className='el-loading-mask';
    mask.textContent='加载中';
    d.body.append(mask);
    w.setTimeout(()=>{
      if (mode==='中途来新单') {s.lists[C].push(newcomer);s.refresh();}
      if (mode==='手动停止') $('compactStop').click();
      if (mode==='加载中报错') {
        const err=d.createElement('div');
        err.className='el-message el-message--error';
        err.textContent='采购失败';
        d.body.append(err);
        w.setTimeout(()=>err.remove(),300);
      }
    },5500);
    w.setTimeout(()=>{loaded=true;mask.remove();},23000);
  },true);
  try {
    await t.go('compactStart');
    const log=t.log();
    assert.ok(split && started,log);
    assert.deepEqual(calls('下载平台面单'),[[ids[0]]],log);
    assert.deepEqual(calls('确认订单').flat().sort(),ids.sort(),log);
    assert.equal(calls('确认订单').length,1,log);
    assert.deepEqual(visits,[],log);
    assert.deepEqual(during,[],log);
    if (mode==='加载中报错'||mode==='手动停止') {
      assert.equal($('status').className,'bad',log);
      assert.equal(marker()?.action,'确认订单',log);
      assert.deepEqual(tail(),[],log);
    } else {
      assert.ok(loaded,log);
      assert.equal($('edgeLabel').textContent,'完成',log);
      assert.equal(marker(),null,log);
      assert.deepEqual(tail(),['搜索'],log);
      assert.deepEqual(s.lists[C],mode==='中途来新单'?[newcomer]:[],log);
    }
  } finally {obs.disconnect();t.close();}
});
