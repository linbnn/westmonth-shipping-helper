'use strict';
const assert = require('node:assert/strict');
const {mk,wait,target}=require('./try.cjs');
const {app,demo}=require('./src.cjs');
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
let passed=0,errors=0;
const A='未申请运单号',B='运单号申请中',C='待提交采购';
const cnt=(t,n)=>t.s.calls.filter(c=>c.action===n);
const roles=['全选','批量申请运单号','确定','下载平台面单','关闭','批量采购','提交订单','确认订单'];
const cases=[];
function it(name,f){cases.push([name,f])}
async function withApp(o,body,cv=false,domain=target,src) {
 const t=await mk(o,cv,domain,src);
 try {await body(t)} finally {t.close()}
}
async function preview(t) {await t.go('preview');assert(!t.s.calls.some(c=>roles.includes(c.action)),t.log())}
const noSubmit=t=>assert.equal(cnt(t,'确认订单').length,0,t.log());
const interrupted=t=>{assert.notEqual(t.$('notice').textContent,'',t.log());assert(t.$('run').disabled);assert(!t.$('clear').hidden);};
const fail=t=>assert.equal(t.$('status').className,'bad',t.log());
async function complete(t,n){
 await preview(t);
 await t.go('run');
 assert.equal(t.$('status').className,'ok',t.log());
 assert.equal(t.s.lists['已采购'].length,n,t.log());
 assert.equal(new Set(t.s.lists['已采购']).size,n);
 assert(!t.s.calls.some(c=>/重新申请|作废|打回|更新面单/.test(c.action)));
 assert.equal(t.w.localStorage.length,0);
 for (const a of roles.slice(1)){const ids=cnt(t,a).flatMap(x=>x.ids);assert.equal(ids.length,new Set(ids).size,a);}
}
it('混合批次，含存量与两个失败状态',()=>withApp({unapplied:2,applying:3,ready:2,failed:1,rejected:1},async t=>{
 await complete(t,7);assert.deepEqual([cnt(t,'确定')[0].ids.length,cnt(t,'下载平台面单')[0].ids.length,cnt(t,'确认订单')[0].ids.length],[2,5,7]);
 assert.equal(t.s.lists['采购失败'].length,1);assert.equal(t.s.lists['运单号申请失败'].length,1)
}));
it('无订单，不执行',()=>withApp({unapplied:0},async t=>{await preview(t);assert(t.$('run').disabled);assert.match(t.log(),/无需操作/)}));
it('跨页逐批处理',()=>withApp({unapplied:3,applying:2,ready:2,pageSize:2},async t=>{await complete(t,7);assert.equal(cnt(t,'确认订单').length,4)}));
it('移出列表却没有成功回执',()=>withApp({unapplied:0,ready:2,fail:'silent'},async t=>{
 await preview(t);await t.go('run');assert.equal(t.$('status').className,'ok',t.log());assert.ok(t.$('clear').hidden);assert.equal(cnt(t,'确认订单').length,1)
}));
it('十条失败不能被识别成零条失败',()=>withApp({unapplied:0,applying:10},async t=>{
 await preview(t);
 const mo=new t.w.MutationObserver(()=>{const e=t.w.document.querySelector('.el-dialog__body');if(e?.textContent.includes('下载成功'))e.textContent='10条失败';});
 mo.observe(t.w.document.body,{childList:true,subtree:true});await t.go('run');mo.disconnect();fail(t);noSubmit(t)
}));
it('只有待采购，不重取运单',()=>withApp({unapplied:0,ready:3},async t=>{await complete(t,3);assert.equal(cnt(t,'确定').length+cnt(t,'下载平台面单').length,0)}));
it('模拟实际3+41虚拟滚动及125%缩放',()=>withApp({unapplied:0,applying:3,ready:41,canvasScale:1.25},t=>complete(t,44),true));
it('自适应慢加载与状态切换',()=>withApp({unapplied:1,applying:1,ready:1,delay:1800},t=>complete(t,3)));
it('缩放画布 pointerup',()=>withApp({unapplied:2,applying:1,ready:3,canvasScale:1.5,markEvent:'pointerup'},t=>complete(t,6),true));
for (const f of ['apply','download','purchase']) it('ERP 拒绝 '+f,()=>withApp({fail:f},async t=>{
 await preview(t);await t.go('run');fail(t);interrupted(t);assert.equal(cnt(t,'确认订单').length,Number(f==='purchase'));assert.equal(t.s.lists['已采购'].length,0)
}));
it('手工订单在预检后消失',()=>withApp({unapplied:0,ready:3},async t=>{
 await preview(t); t.s.lists[C].shift(); t.s.refresh();await t.go('run');noSubmit(t);fail(t);assert.equal(cnt(t,'全选').length,0);assert.match(t.log(),/已手动处理/)
}));
it('其他状态缺单，整批在申请前停下',()=>withApp({unapplied:3,applying:1,ready:2},async t=>{
 await preview(t);t.s.lists[C].pop();t.s.refresh();await t.go('run');fail(t);assert(!t.s.calls.some(c=>roles.includes(c.action)));assert.equal(t.w.localStorage.length,0);
 await complete(t,5);
}));
it('运单后台完成，可直接进入采购',()=>withApp({unapplied:0,applying:3,ready:1},async t=>{
 await preview(t);t.s.lists[C].push(...t.s.lists[B].splice(0));t.s.refresh();await t.go('run');
 assert.equal(cnt(t,'下载平台面单').length,0);assert.equal(t.s.lists['已采购'].length,4);assert.equal(t.$('status').className,'ok',t.log());
}));
it('加载遮罩消失后列表短暂显示零单',()=>withApp({unapplied:0,applying:2,ready:1},async t=>{
 const d=t.w.document;
 const title=d.querySelector('.el-pagination__total'),body=d.querySelector('tbody');
 const render=new t.w.MutationObserver(()=>{
   if(t.s.current!==B || t.s.busy)return;
   render.disconnect();
   const old=Array.from(body.children);
   title.textContent='共 0 条';body.innerHTML='<tr><td class="el-table__empty-text">暂无数据</td></tr>';
   setTimeout(()=>{title.textContent='共 2 条';body.replaceChildren(...old);},350);
 });
 render.observe(body,{childList:true});await complete(t,3);assert.equal(cnt(t,'下载平台面单')[0].ids.length,2)
}));
it('同一单号采购状态倒退',()=>withApp({unapplied:2,ready:2},async t=>{
 await preview(t);t.s.lists[B].push(t.s.lists[C].pop());t.s.refresh();await t.go('run');fail(t);assert(!t.s.calls.some(c=>roles.includes(c.action)))
}));
it('双击启动也只采购一次',()=>withApp({unapplied:0,ready:2},async t=>{
 await preview(t);t.$('run').click();t.$('run').click();await t.finish();assert.equal(cnt(t,'确认订单').length,1);assert.equal(t.s.lists['已采购'].length,2)
}));
it('篡改日期筛选',()=>withApp({},async t=>{await preview(t);t.w.document.querySelector('[placeholder="开始时间"]').value='changed';await t.go('run');fail(t);assert.equal(cnt(t,'全选').length,0)}));
it('预检后加入新单，即使数量未变仍拒绝',()=>withApp({},async t=>{await preview(t);t.s.lists[A][0]='996666666666666666';t.s.refresh();await t.go('run');fail(t);assert.equal(cnt(t,'全选').length,0)}));
it('弹窗数量不符',()=>withApp({unapplied:0,ready:3},async t=>{
 await preview(t);
 const mo=new t.w.MutationObserver(()=>{const e=t.w.document.querySelector('.el-dialog__body');if(e&&e.firstChild.data?.includes('已选'))e.firstChild.data='已选 80 笔订单';});
 mo.observe(t.w.document.body,{childList:true,subtree:true});
 await t.go('run');mo.disconnect();fail(t);noSubmit(t);assert.equal(cnt(t,'提交订单').length,0)
}));
it('阻止付款弹窗',()=>withApp({unapplied:0,ready:3},async t=>{
 await preview(t);
 const mo=new t.w.MutationObserver(()=>{const e=t.w.document.querySelector('.el-dialog__body');if(e&&e.textContent.includes('确定提交'))e.firstChild.data='确认付款';});
 mo.observe(t.w.document.body,{childList:true,subtree:true});await t.go('run');mo.disconnect();fail(t);noSubmit(t)
}));
it('当前页两单，预检不切换分类',()=>withApp({unapplied:2},async t=>{
 await preview(t);assert.equal(t.s.calls.length,0,t.log());assert.equal(t.$('n0').textContent,'2');assert(!t.$('run').disabled);
},true));
it('后台允许预检，正式执行须在可见的订单页主动启动',()=>withApp({unapplied:1,ready:1},async t=>{
 Object.defineProperty(t.w.document,'hidden',{get:()=>true});await preview(t);assert(!t.$('run').disabled);await t.go('run');fail(t);noSubmit(t);
}));
it('加载不结束，超时不操作',()=>withApp({fail:'hang',ready:1},async t=>{
 t.$('timeout').value='2';let time=0;t.w.Date.now=()=>time+=10000;await preview(t);fail(t);assert.match(t.log(),/超时/);
}));
it('半选启动拒绝',()=>withApp({},async t=>{t.w.document.querySelector('tbody input').click();await preview(t);fail(t)}));
it('上次结果不明，刷新也不可提交',()=>withApp({fail:'purchase'},async t=>{
 await preview(t);await t.go('run');interrupted(t);t.$('dismiss').click();t.w.eval(app+';installAssistant(false);');
 const u=t.w.document.querySelector('#wm-ship-helper-2026').shadowRoot;assert(u.querySelector('#preview').disabled);assert(!u.querySelector('#clear').hidden);
}));
it('未知来源页不注入',()=>withApp({},async t=>{assert(t.refused);assert(!t.ui)},false,'https://example.org/erp/home/order'));
it('已打开则不会创建第二份',()=>withApp({},async t=>{
 t.w.eval(app+';installAssistant(false);');assert.equal(t.w.document.querySelectorAll('#wm-ship-helper-2026').length,1);
}));
it('其他标签正在处理',()=>withApp({},async t=>{t.w.navigator.locks.request=(k,c,f)=>f(null);await preview(t);fail(t);noSubmit(t)}));
it('停止按钮',()=>withApp({},async t=>{await preview(t);t.$('run').click();t.$('stop').click();await wait(500);fail(t);noSubmit(t);assert.equal(cnt(t,'全选').length,0)}));
it('画布跨域不可读',()=>withApp({tainted:true},async t=>{await preview(t);fail(t)},true));
it('虚拟滚动失效',()=>withApp({unapplied:9,stuckScroll:true},async t=>{await preview(t);fail(t)},true));
it('表头点击不生效，不会重复点击',()=>withApp({ignoreMark:true},async t=>{await preview(t);await t.go('run');fail(t);noSubmit(t);assert.equal(cnt(t,'批量申请运单号').length,0)},true));
it('独立离线演练 HTML',async()=>{
 const dom=new JSDOM(demo,{runScripts:'dangerously',pretendToBeVisual:true,url:'file:///mock.html'});
 try{
 const d=dom.window.document,u=d.querySelector('#wm-ship-helper-2026').shadowRoot;
 const now=Date.now();dom.window.Date.now=()=>now+(Date.now()-now)*10;
 const timer=dom.window.setTimeout.bind(dom.window);dom.window.setTimeout=(cb,n,...args)=>timer(cb,n/10,...args);
 assert.ok(u.querySelector('#body').hidden);
 const launch=u.querySelector('#compactStart');
 assert.equal(launch.textContent,'一键模拟');
 assert(!launch.disabled && !launch.hidden,u.querySelector('#log').textContent);
 launch.click();const start=Date.now();
 while (!u.querySelector('#stop').disabled && Date.now()-start<16000) await wait(20);
 assert.ok(u.querySelector('#body').hidden);
 assert(d.querySelector('#done').textContent.includes('7 / 7'),u.querySelector('#status').textContent);
 } finally {dom.window.close()}
});
it('打包后的扩展脚本',async()=>{const js=fs.readFileSync('outputs/扩展版/assistant.js','utf8');await withApp({applying:2,ready:2},t=>complete(t,6),true,target,js)});
async function worker() {
 while(cases.length){
 const [name,fn]=cases.shift();try{await fn();console.log('OK '+name);passed++}catch(e){errors++;console.error('FAIL '+name,e.message.slice(0,600))}
 }
}
(async()=>{await Promise.all([worker(),worker(),worker()]);console.log({passed,errors});if(errors)process.exitCode=1})();

