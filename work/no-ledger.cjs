'use strict';
const {mk,target}=require('./try.cjs');
const packed=require('node:fs').readFileSync(require('node:path').join(__dirname,'../outputs/扩展版/assistant.js'),'utf8');
const C='待提交采购',mark='wm-ship-helper-2026-pending';
async function fixture(opts,canvas=false) {
  const t=await mk({unapplied:0,fail:'silent',...opts},canvas,target,packed);
  const d=t.w.document, main=d.querySelector('.status-list');
  const [pending,paid]=main.querySelectorAll('.status-item');
  for(const name of ['发货中','已发货','待发货']) {
    const tab=paid.cloneNode(true);
    tab.firstElementChild.textContent=name;
    tab.querySelector('.count').textContent='74';
    main.append(tab);
  }
  const visits=[];
  main.addEventListener('click',e=>{
    const tab=e.target.closest('.status-item');
    if(tab && tab!==pending) visits.push(tab.firstElementChild.textContent);
  },true);
  const calls=action=>t.s.calls.filter(v=>v.action===action).map(v=>v.ids);
  const tail=()=>t.s.calls.slice(t.s.calls.findLastIndex(v=>v.action==='确认订单')+1).map(v=>v.action);
  return {...t,visits,calls,tail,d,marker:()=>JSON.parse(t.w.localStorage.getItem(mark))};
}
module.exports={fixture,C};
