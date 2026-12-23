'use strict';
// Public assistant controls against the synthetic ERP only, no real requests.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mk,wait,target}=require('./try.cjs');
const {app}=require('./src.cjs');
const key='wm-ship-helper-2026-pending';
const old=JSON.stringify({action:'确认订单',count:3,time:'2024/01/31 09:00:00'});
const newer=JSON.stringify({action:'确认订单',count:3,time:'2024/01/31 09:01:00'});
const stages=['未申请运单号','运单号申请中','待提交采购'];
const queries=new Set([...stages,'搜索','待采购']);
const available=b=>!!b && !b.disabled && !b.closest('[hidden]');

async function exercise(mode) {
  const recovering=mode.startsWith('recover');
  const interrupted=recovering || mode==='prior';
  const js=(interrupted?'localStorage.setItem('+JSON.stringify(key)+','+JSON.stringify(old)+');':'')+
    app+';installAssistant(false);';
  const options={unapplied:1,applying:1,ready:2,delay:120};
  if(mode==='empty') Object.assign(options,{unapplied:0,applying:0,ready:0});
  if(mode==='duplicate') options.applying=['990000000000000001'];
  const t=await mk(options,mode==='double' || mode==='recover',target,js);
  const {w,s,$}=t,d=w.document;
  const marker=()=>w.localStorage.getItem(key);
  const ids=stages.map(label=>[...s.lists[label]]);
  const calls=action=>s.calls.filter(x=>x.action===action);
  const next=()=>w.localStorage.setItem(key,newer);
  const forbidden=()=>s.calls.filter(c=>!queries.has(c.action));
  const ui=label=>{
    const b=$(label);
    assert.ok(available(b),label+' 入口应显示且可点击 '+t.log());
    return b;
  };
  const settled=async()=>{
    // Stop disables immediately. Dismiss stays disabled until finally releases the lock.
    const end=Date.now()+18000;
    await wait(25);
    while ($('dismiss').disabled || !$('stop').disabled) {
      assert.ok(Date.now()<end,'未退出执行 '+t.log());
      await wait(20);
    }
    await wait(70);
  };
  let prompts=0;
  w.confirm=()=>{prompts++;return false;};
  try {
    await wait(90);
    assert.deepEqual(s.calls,[],'打开助手不能自动操作 ERP');
    assert.equal(marker(),interrupted?old:null);
    assert.equal($('body').hidden,true);
    $('fold').click();
    assert.ok(!available($('run')),'没有完成预检的旧启动按钮不可用');
    if (interrupted) {
      assert.ok(!available($('auto')),'既有中断下不得显示普通一键入口');
      assert.ok(!available($('preview')));
      ui('autoRecovery');
      if (mode==='prior') {
        // Hidden controls should not bypass the guard even when invoked directly.
        $('auto')?.click();
        await settled();
        assert.deepEqual(s.calls,[]);
        assert.equal(marker(),old);
        return;
      }
    } else {
      ui('auto');
      ui('preview');
      assert.ok(!available($('autoRecovery')));
    }

    const start=ui(recovering?'autoRecovery':mode==='preview'?'preview':'auto');
    const seen=[];
    d.querySelector('#app').addEventListener('click',e=>{
      const el=e.target.closest('.status-item,.filters button');
      if (!el) return;
      seen.push(marker());
      if (seen.length!==1) return;
      if (mode==='replace' || mode==='recoverReplace') next();
      if (mode==='changed') d.querySelector('[placeholder="店铺"]').value='变更后的店铺';
      if (mode==='stop' || mode==='recoverStop') $('stop').click();
    },true);
    if (mode==='selected') {
      d.querySelector('thead input').click();
      s.calls.length=0;
    }
    if (mode==='race' || mode==='recoverRace') next();
    if (mode==='lock') w.navigator.locks.request=(name,opts,fn)=>fn(null);
    start.click();
    if (mode==='double' || mode==='recover') start.click();
    await settled();
    assert.equal(prompts,0,'应通过面板一次主动点击完成授权');
    if (['double','single','recover'].includes(mode)) {
      assert.equal($('status').className,'ok',t.log());
      assert.equal(marker(),null);
      assert.equal(s.selected.size,0);
      assert.deepEqual([...s.lists['已采购']].sort(),ids.flat().sort());
      if (recovering) assert.deepEqual(seen.slice(0,3),[old,old,old],'旧中断保护应覆盖三类预检');
      const first=s.calls.findIndex(c=>!queries.has(c.action));
      const scanned=s.calls.slice(0,first).map(c=>c.action);
      assert.ok(stages.every(x=>scanned.includes(x)),'第一个写操作前必须核对所有分类');
      for (const [label,expected] of [
        ['批量申请运单号',ids[0]],['确定',ids[0]],
        ['下载平台面单',[...ids[0],...ids[1]]],
        ['批量采购',ids.flat()],['提交订单',ids.flat()],['确认订单',ids.flat()]
      ]) {
        assert.equal(calls(label).length,1,label+' 只能执行一次 '+t.log());
        assert.deepEqual([...calls(label)[0].ids].sort(),[...expected].sort(),label+' 必须限于预检清单');
      }
      return;
    }
    assert.deepEqual(forbidden(),[],'禁止勾选和提交 '+t.log());
    assert.deepEqual(s.lists['已采购'],[]);
    const altered=['replace','race','recoverReplace','recoverRace'].includes(mode);
    assert.equal(marker(),altered?newer:recovering?old:null,'不得清除或覆盖旧记录 '+t.log());
    if (mode==='selected') assert.equal(s.selected.size,ids.flat().length,'不能擅自取消原有勾选');
    if (mode==='preview') {
      assert.equal($('status').className,'ok',t.log());
      assert.ok(available($('run')),'手动预检应保留原启动方式');
      assert.deepEqual(stages.map((_,i)=>$('n'+i).textContent),ids.map(x=>String(x.length)));
    } else {
      assert.ok(!available($('run')),t.log());
      if (['stop','recoverStop','changed','replace','recoverReplace'].includes(mode))
        assert.ok(seen.length,'应在第一次查询期间触发异常场景');
      if (mode==='empty') assert.deepEqual(stages.map((_,i)=>$('n'+i).textContent),['0','0','0']);
    }
  } finally { t.close(); }
}

for (const [mode,label] of Object.entries({
  single:'普通列表点击一次，自动预检并完成三类订单',
  double:'画布一键入口双击，运单、面单、提交及确认均只执行一次',
  preview:'原预检入口仅查询，等待手动启动',
  prior:'旧中断下普通一键入口不可用，也不自动启动',
  race:'普通入口点击前另一标签写入中断保护',
  replace:'普通一键预检期间出现其他窗口中断，禁止继续',
  duplicate:'两类中出现同一单号，校验失败不执行',
  changed:'预检时店铺发生变化，不执行',
  selected:'已勾选列表不再全选或提交',
  stop:'普通一键查询期间主动停止，不进入正式执行',
  empty:'空列表预检完成后不执行',
  lock:'另一个标签正在运行，拒绝启动',
  recover:'无弹窗的旧中断下，明确点击核查并运行才预检执行，双击不重复',
  recoverReplace:'一键恢复预检中中断时间更新，保留新记录',
  recoverRace:'点击恢复前记录变化，不能清除新保护',
  recoverStop:'一键恢复首个查询时停止，旧中断仍受保护'
})) test(label,()=>exercise(mode));
