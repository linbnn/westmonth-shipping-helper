'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fixture,C}=require('./no-ledger.cjs');
const {wait}=require('./try.cjs');
for (const [name,opts,canvas=false] of [
  ['无回执且结果页空白',{ready:3,start:C}],
  ['ERP 有明确成功提示',{ready:3,fail:''}],
  ['原有失败单数不变',{ready:2,rejected:1}],
  ['三个来源合并',{unapplied:2,applying:2,ready:1},true],
  ['分两页确认',{ready:17,pageSize:11},true]
]) test(name+'，移出后立即完成，后续分类不访问',async()=>{
  const t=await fixture(opts,canvas),{s,$,calls,visits,marker,tail}=t;
  const ids=['未申请运单号','运单号申请中',C].flatMap(k=>s.lists[k]);
  try {
    await t.go('compactStart');
    const log=t.log();
    assert.equal($('status').className,'ok',log);
    assert.equal($('edgeLabel').textContent,'完成',log);
    assert.ok(!$('compactStart').disabled && $('body').hidden,log);
    assert.equal(marker(),null,log);
    assert.equal(s.current,C,log);
    assert.deepEqual(s.lists[C],[],log);
    for(const a of ['批量采购','提交订单','确认订单']) {
      assert.deepEqual(calls(a).flat().sort(),[...ids].sort(),log);
      assert.equal(calls(a).length,Math.ceil(ids.length/(opts.pageSize||200)),log);
    }
    const n=s.calls.length;
    await wait(180);
    assert.equal(s.calls.length,n,log);
    assert.deepEqual(tail(),['搜索'],log);
    assert.deepEqual(visits,[],log);
  } finally {t.close();}
});
