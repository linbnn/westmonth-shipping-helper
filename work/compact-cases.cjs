'use strict';
// The same public controls as the extension, against a synthetic ERP only.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mk,target,wait}=require('./try.cjs');
const {app}=require('./src.cjs');
const key='wm-ship-helper-2026-pending';
const prior=JSON.stringify({action:'确认订单',count:2,time:'2024/01/31 09:00:00'});
const available=b=>!!b && !b.disabled && !b.closest('[hidden]');
const A='未申请运单号', B='运单号申请中', C='待提交采购';
const changes=['全选','批量申请运单号','确定','下载平台面单','批量采购','提交订单','确认订单'];

async function compact(mode) {
  const js=(mode==='prior'?'localStorage.setItem('+JSON.stringify(key)+','+JSON.stringify(prior)+');':'')+
    app+';installAssistant(false);';
  const options=mode==='mixed'?{unapplied:1,applying:1,ready:1}:
    {unapplied:0,ready:mode==='empty'?0:2,fail:mode==='failure'?'purchase':''};
  const t=await mk(options,mode==='mixed',target,js);
  const {w,s,$}=t;
  const calls=label=>s.calls.filter(c=>c.action===label);
  const original=[...s.lists[A],...s.lists[B],...s.lists[C]];
  const extra='990000000000000099';
  const marker=()=>w.localStorage.getItem(key);
  const status=()=>$('compactState').textContent.trim();
  const fold=()=>$('fold').click();
  const collapsed=()=>{
    assert.equal($('body').hidden,true,t.log());
    assert.equal($('fold').getAttribute('aria-expanded'),'false');
    assert.equal($('fold').textContent,'展开');
    assert.ok(available($('fold')));
    assert.equal($('compactState').hidden,false);
    assert.ok(!available($('preview')) && !available($('auto')) && !available($('run')));
  };
  const settle=async()=>{
    const deadline=Date.now()+18000;
    while ($('dismiss').disabled) {
      assert.ok(Date.now()<deadline,'任务未退出 '+t.log());
      await wait(15);
    }
    await wait(35);
  };
  try {
    const start=$('compactStart'), stop=$('compactStop');
    assert.ok(start && stop && $('compactState'),'标题栏缺少启动、停止或状态');
    collapsed();
    assert.deepEqual(s.calls,[],'打开助手不应自动预检或提交');
    if (mode==='plan') {
      fold();
      assert.equal($('body').hidden,false);
      assert.ok(!available(start) && !available(stop),'展开时不应出现重复操作入口');
      assert.ok(available($('preview')));
      await t.go('preview');
      assert.ok(available($('run')),t.log());
      s.lists[C].unshift(extra);
      s.refresh();
      const before=s.calls.length;
      fold();
      collapsed();
      assert.equal(s.calls.length,before,'收起本身不能操作 ERP');
    }
    assert.ok($('grip').contains(start) && $('grip').contains(stop));
    assert.equal(stop.textContent.trim(),'停止');
    assert.ok(!available(stop));
    if (mode==='prior') {
      assert.ok(!available(start),'有中断时不能直接执行');
      assert.match(status(),/待核查/,'收起后应能看到上次中断');
      start.click();
      await settle();
      collapsed();
      assert.deepEqual(s.calls,[]);
      assert.equal(marker(),prior);
      fold();
      assert.ok(available($('clear')));
      assert.ok($('notice').textContent.includes('确认订单'));
      return;
    }
    assert.ok(available(start),t.log());
    assert.equal(start.textContent.trim(),'一键发货');
    if (mode==='plan') assert.match(status(),/预检.*2/);
    if (mode==='race') w.localStorage.setItem(key,prior);
    let opened=false;
    const watcher=new w.MutationObserver(mutations=>{
      if (mutations.some(m=>m.oldValue===null) || !$('body').hidden) opened=true;
    });
    if (mode!=='double') watcher.observe($('body'),{attributes:true,attributeFilter:['hidden'],attributeOldValue:true});
    start.click();
    if (mode!=='race') {
      assert.ok(!available(start) && available(stop),'执行中应只允许停止 '+t.log());
      assert.ok(status(),'执行中应显示简短进度');
      if (mode==='double') {
        start.click();
        fold();
        assert.equal($('body').hidden,false);
        assert.ok(available($('stop')) && !available(stop));
        fold();
        assert.ok(available(stop));
      }
      if (mode==='stop') stop.click();
    }
    await settle();
    watcher.disconnect();
    collapsed();
    assert.equal(opened,false,'任务不能自动展开面板');
    assert.ok(!available(stop));
    assert.ok(status(),'结束后应显示简短结果');
    if (mode==='race' || mode==='failure') {
      assert.ok(!available(start),'禁止从收起栏绕过中断保护');
      assert.equal($('status').className,'bad',t.log());
      assert.match(status(),/展开/);
      if (mode==='race') {
        assert.equal(marker(),prior);
        assert.deepEqual(s.calls,[]);
      } else {
        assert.equal(calls('确认订单').length,1,t.log());
        assert.equal(JSON.parse(marker()).action,'确认订单');
      }
      const count=s.calls.length, preserved=marker();
      start.click();
      await settle();
      fold();
      assert.equal($('body').hidden,false);
      assert.ok(available($('clear')) && $('notice').textContent);
      assert.equal(marker(),preserved);
      assert.equal(s.calls.length,count);
      return;
    }
    assert.equal(marker(),null,t.log());
    if (mode==='empty' || mode==='stop') {
      assert.equal($('status').className,mode==='stop'?'bad':'ok',t.log());
      assert.match(status(),mode==='stop'?/停止/:/无.*订单|0 单/);
      assert.deepEqual(s.lists['已采购'],[]);
      assert.ok(!s.calls.some(c=>changes.includes(c.action)));
      return;
    }
    assert.equal($('status').className,'ok',t.log());
    assert.match(status(),new RegExp('完成.*'+original.length));
    assert.deepEqual([...s.lists['已采购']].sort(),[...original].sort());
    for (const label of ['批量采购','提交订单','确认订单']) {
      assert.equal(calls(label).length,1,t.log());
      assert.deepEqual([...calls(label)[0].ids].sort(),[...original].sort());
    }
    if (mode==='mixed') {
      assert.equal(calls('批量申请运单号').length,1);
      assert.equal(calls('下载平台面单').length,1);
      const first=s.calls.findIndex(c=>changes.includes(c.action));
      assert.ok([A,B,C].every(stage=>s.calls.slice(0,first).some(c=>c.action===stage)));
    }
    if (mode==='plan') {
      assert.deepEqual(s.lists[C],[extra]);
      assert.ok(!s.calls.some(c=>c.ids.includes(extra)),'不得扩大上次预检清单');
    }
  } finally {t.close();}
}

for (const [mode,title] of Object.entries({
  mixed:'默认收起，直接点一次一键发货，保持收起并完成三类订单',
  plan:'已有预检清单时从收起栏只发原单，忽略后来混入的新单',
  double:'收起栏双击并在运行中展开再收起，仍只采购一次',
  empty:'收起栏预检为空时显示结果，不提交',
  stop:'收起栏可直接停止预检，不展开也不提交',
  failure:'采购失败保留中断，收起栏不能重试，展开后可查看',
  prior:'已有中断时收起栏提示异常，不能绕过核查',
  race:'收起后其他窗口写入中断记录，点击一键发货也不会提交'
})) test(title,()=>compact(mode));

test('重复点工具栏、关闭重开都默认收起，只有一键发货才启动，运行中和结束后不重放',async()=>{
  const t=await mk({unapplied:0,ready:2});
  const {w,s}=t;
  const host=()=>w.document.getElementById('wm-ship-helper-2026');
  const get=id=>host().shadowRoot.getElementById(id);
  const checkBar=(busy=false)=>{
    assert.equal(w.document.querySelectorAll('#wm-ship-helper-2026').length,1);
    assert.ok(get('body').hidden);
    assert.equal(get('fold').textContent,'展开');
    assert.equal(available(get('compactStart')),!busy);
    assert.equal(available(get('compactStop')),busy);
    assert.equal(available(get('dismiss')),!busy);
  };
  const toolbar=()=>w.eval(app+';installAssistant(false);');
  try {
    const initial=host();
    checkBar();
    toolbar();
    checkBar();
    assert.equal(host(),initial);
    get('fold').click();
    assert.ok(available(get('preview')));
    toolbar();
    checkBar();
    get('fold').click();
    get('dismiss').click();
    assert.equal(host(),null);
    toolbar();
    assert.notEqual(host(),initial);
    checkBar();
    await wait(80);
    assert.deepEqual(s.calls,[]);
    assert.equal(w.localStorage.getItem(key),null);
    const reopened=host();
    get('compactStart').click();
    checkBar(true);
    toolbar();
    assert.equal(host(),reopened);
    checkBar(true);
    const deadline=Date.now()+18000;
    while (get('dismiss').disabled) {
      assert.ok(Date.now()<deadline,'任务未退出');
      await wait(15);
    }
    checkBar();
    assert.equal(s.lists['已采购'].length,2);
    assert.equal(s.calls.filter(c=>c.action==='确认订单').length,1);
    s.lists[C].push('990000000000000099');
    s.refresh();
    const before=s.calls.length;
    toolbar();
    await wait(80);
    checkBar();
    assert.equal(s.calls.length,before,'重复打开工具栏不应自动处理新单');
    assert.equal(s.lists[C].length,1);
  } finally { t.close(); }
});
