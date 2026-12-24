const {JSDOM}=require('jsdom');
const {app,demo}=require('./src.cjs');
const assert=require('node:assert/strict');
const target='https://erp.westmonth.com/erp/home/order';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function mk(options={},cv=false,domain=target,js=app+';installAssistant(false);') {
 const dom = new JSDOM('<!doctype html><html><body></body></html>',{url:domain,pretendToBeVisual:true,runScripts:'outside-only'});
 const w=dom.window;
 if (!w.crypto.subtle) Object.defineProperty(w.crypto,'subtle',{value:require('node:crypto').webcrypto.subtle});
 const s=require(cv?'./canvas-fixture.cjs':'./fixture.cjs')(w,options);
 const now=Date.now();w.Date.now=()=>now+(Date.now()-now)*10;
 const native=w.setTimeout.bind(w);
 w.setTimeout=(cb,ms,...args)=>native(cb,Math.max(1,ms/10),...args);
 w.navigator.locks={request:(_k,_c,fn)=>fn({})};
 let refused=false;w.alert=()=>refused=true;
 w.eval(js);
 const ui=w.document.querySelector('#wm-ship-helper-2026')?.shadowRoot;
 const $=id=>ui.getElementById(id);
 const log=()=>$('status').textContent+' :: '+$('log').textContent;
 const finish=async(ms=25000)=>{const start=Date.now();while(!$('stop').disabled){if(Date.now()-start>ms)throw Error('timeout '+log());await wait(15)}await wait(20)};
 const go=async(label)=>{
   const b=$(label);
   if ($('body').hidden && $('body').contains(b)) $('fold').click();
   if(b.disabled || b.closest('[hidden]')) throw Error(label+' unavailable '+log());
   b.click();await finish();
 };
 return {dom,w,s,ui,$,log,finish,go,refused,close:()=>dom.window.close()};
}
module.exports={mk,wait,target};
if (require.main===module) (async()=>{
 for (const cv of [false,true]) {
 const t=await mk({unapplied:2,applying:3,ready:2,delay:230},cv);
 try{
 await t.go('preview');console.log(t.log());await t.go('run');console.log(t.log());
 console.log(t.s.calls.map(x=>x.action).join('|'));assert.equal(t.s.lists['已采购'].length,7)
 }finally{t.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1})
