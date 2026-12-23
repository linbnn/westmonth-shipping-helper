'use strict';
// Exercise the packaged content script in a local document. No live ERP requests.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mk,target,wait}=require('./try.cjs');
const {read}=require('./src.cjs');
const packed=read('../outputs/扩展版/assistant.js');
const id='wm-ship-helper-2026', other='/erp/home/history';

async function visit(url,scenario) {
  const t=await mk({unapplied:1,applying:1,ready:1},false,url,'');
  const {w,s}=t, d=w.document;
  const alerts=[];
  w.alert=message=>alerts.push(message);
  const inject=()=>w.eval(packed);
  const host=()=>d.getElementById(id);
  const field=name=>host().shadowRoot.getElementById(name);
  const bar=()=>{
    assert.equal(d.querySelectorAll('#'+id).length,1);
    assert.ok(field('body').hidden);
    assert.equal(field('fold').textContent,'展开');
    assert.equal(field('compactStart').textContent.trim(),'一键发货');
    assert.ok(!field('compactStart').disabled && !field('compactStart').closest('[hidden]'));
    assert.ok(field('stop').disabled);
  };
  async function untilShown(expected) {
    const deadline=Date.now()+3000;
    while (!!host()!==expected && Date.now()<deadline) await wait(20);
    assert.equal(!!host(),expected,w.location.href);
  }
  try {
    inject();
    await scenario({w,inject,host,field,bar,untilShown});
    assert.deepEqual(alerts,[],'自动加载时不应弹出提示');
    assert.deepEqual(s.calls,[],'进入、切换页面和打开面板均不能触发预检或发货');
    assert.equal(s.selected.size,0);
    assert.equal(w.localStorage.getItem(id+'-pending'),null);
  } finally { t.close(); }
}

test('直接打开订单页自动显示收起栏，改变筛选参数不会收起已展开的面板',()=>
  visit(target+'/?store=1#list',async({w,host,field,bar})=>{
    bar();
    const initial=host();
    field('fold').click();
    w.history.replaceState({},'',target+'?store=2#list');
    w.dispatchEvent(new w.PopStateEvent('popstate'));
    await wait(1100);
    assert.equal(host(),initial);
    assert.equal(field('body').hidden,false);
  }));

test('同文档菜单跳转自动显示和移除助手，关闭后只有重新进入订单页才自动显示',()=>
  visit(new URL(other,target).href,async({w,host,field,bar,untilShown})=>{
    assert.equal(host(),null);
    w.history.pushState({},'',target);
    await untilShown(true);
    bar();
    w.history.replaceState({},'',other);
    await untilShown(false);
    const navigate=path=>{
      w.history.replaceState({},'',path);
      w.dispatchEvent(new w.PopStateEvent('popstate'));
    };
    navigate(target);
    await untilShown(true);
    bar();
    field('dismiss').click();
    navigate(target+'?store=2');
    await wait(1100);
    assert.equal(host(),null,'关闭后不应在原页面反复弹出');
    navigate(other);
    navigate(target);
    await untilShown(true);
    bar();
  }));

test('自动显示后点击工具栏不重复挂载，关闭后可用工具栏再次打开',()=>
  visit(target,async({inject,host,field,bar})=>{
    bar();
    const initial=host();
    field('fold').click();
    inject();
    assert.equal(host(),initial);
    bar();
    field('dismiss').click();
    assert.equal(host(),null);
    inject();
    inject();
    bar();
  }));

test('相似路径、其他域名及非 HTTPS 页面不显示助手也不弹窗',async()=>{
  for (const url of [target+'s',target+'/detail',target.replace('erp.','other.'),target.replace('https:','http:')]) {
    await visit(url,async({host})=>assert.equal(host(),null,url));
  }
});

test('现代浏览器切换菜单和后退缓存恢复时重新收起，保留原中断且不重试',async()=>{
  const t=await mk({ready:2},false,new URL(other,target).href,'');
  const {w,s}=t, d=w.document;
  try {
    const nav=new w.EventTarget();
    Object.defineProperty(w,'navigation',{value:nav});
    const pending=JSON.stringify({action:'确认订单',count:2,time:'12:30'});
    w.localStorage.setItem(id+'-pending',pending);
    w.eval(packed);
    const host=()=>d.getElementById(id);
    const field=name=>host().shadowRoot.getElementById(name);
    const change=path=>{
      w.history.pushState({},'',path);
      nav.dispatchEvent(new w.Event('currententrychange'));
    };
    assert.equal(host(),null);
    change(target);
    const first=host();
    assert.ok(field('body').hidden);
    assert.ok(field('compactStart').disabled);
    field('fold').click();
    change(target+'?filter=1');
    assert.equal(field('body').hidden,false);
    w.dispatchEvent(new w.PageTransitionEvent('pagehide',{persisted:true}));
    w.dispatchEvent(new w.PageTransitionEvent('pageshow',{persisted:true}));
    assert.notEqual(host(),first);
    assert.ok(field('body').hidden);
    assert.ok(field('compactStart').disabled);
    assert.match(field('compactState').textContent,/待核查/);
    change(other);
    assert.equal(host(),null);
    assert.equal(w.localStorage.getItem(id+'-pending'),pending);
    assert.deepEqual(s.calls,[]);
  } finally {t.close();}
});

test('模拟提交后立即离开再返回订单菜单，停止原任务且不自动确认',async()=>{
  const t=await mk({unapplied:0,ready:2},false,target,packed);
  const {w,s,$}=t, d=w.document;
  try {
    const first=d.getElementById(id);
    function navigate(path) {
      w.history.replaceState({},'',path);
      w.dispatchEvent(new w.PopStateEvent('popstate'));
    }
    d.addEventListener('click',e=>{
      if (e.target.closest('button')?.textContent==='提交订单') {
        navigate(other);
        navigate(target);
      }
    });
    $('compactStart').click();
    const deadline=Date.now()+12000;
    while ($('dismiss').disabled && Date.now()<deadline) await wait(20);
    assert.equal($('dismiss').disabled,false,t.log());
    await wait(150);
    const current=d.getElementById(id);
    assert.ok(current && first!==current,t.log());
    assert.ok(current.shadowRoot.getElementById('body').hidden);
    assert.ok(current.shadowRoot.getElementById('compactStart').disabled);
    assert.equal(JSON.parse(w.localStorage.getItem(id+'-pending')).action,'提交订单');
    assert.equal(s.calls.filter(c=>c.action==='提交订单').length,1);
    assert.equal(s.calls.filter(c=>c.action==='确认订单').length,0);
    assert.equal(s.lists['已采购'].length,0);
  } finally {t.close();}
});

test('浏览器提供 navigation 却没有通知菜单跳转时，仍按地址自动显示和移除收起栏',async()=>{
  const t=await mk({ready:2},false,new URL(other,target).href,'');
  const {w,s}=t, d=w.document;
  const host=()=>d.getElementById(id);
  async function expectPanel(visible) {
    const deadline=Date.now()+3000;
    while (!!host()!==visible && Date.now()<deadline) await wait(20);
    assert.equal(!!host(),visible,w.location.href);
    if (visible) {
      assert.equal(d.querySelectorAll('#'+id).length,1);
      assert.ok(host().shadowRoot.getElementById('body').hidden);
      assert.equal(host().shadowRoot.getElementById('compactStart').disabled,false);
    }
  }
  try {
    Object.defineProperty(w,'navigation',{value:new w.EventTarget()});
    w.eval(packed);
    // 让首次 pageshow 先结束。下面的地址变化不触发任何导航事件。
    await wait(40);
    assert.equal(host(),null);
    w.history.pushState({},'',target+'?shop=1');
    await expectPanel(true);
    w.history.replaceState({},'',other);
    await expectPanel(false);
    w.history.replaceState({},'',target+'/');
    await expectPanel(true);
    w.history.pushState({},'',other);
    await expectPanel(false);
    assert.deepEqual(s.calls,[]);
    assert.equal(s.selected.size,0);
    assert.equal(w.localStorage.getItem(id+'-pending'),null);
  } finally {t.close();}
});

test('ERP 重绘移除助手后自动恢复，点击关闭后在原页不再出现',()=>
  visit(target,async({w,host,field,bar,untilShown})=>{
    bar();
    host().remove();
    await untilShown(true);
    bar();
    field('dismiss').click();
    assert.equal(host(),null);
    // 再次模拟页面重绘，手动关闭的助手不应被恢复。
    const placeholder=w.document.createElement('div');
    w.document.body.append(placeholder);
    placeholder.remove();
    await wait(1800);
    assert.equal(host(),null);
  }));
