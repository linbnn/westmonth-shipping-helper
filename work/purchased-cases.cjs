'use strict';

// Local jsdom only. The ordinary fixture intentionally has no working 已采购 tab.
// Emulate its separate read-only listing here, without changing existing cases.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mk,target} = require('./try.cjs');
const packed=require('node:fs').readFileSync(require('node:path').join(__dirname,'../outputs/扩展版/assistant.js'),'utf8');
const READY='待提交采购', PURCHASED='已采购';
const key='wm-ship-helper-2026-pending';
const incoming='991100000000000777';
const history=['991100000000000111','991100000000000222'];

function installLedger(t, mode, size) {
  const {w,s}=t, d=w.document;
  const find=q=>d.querySelector(q);
  const [pending,paid]=d.querySelectorAll('.status-list .status-item');
  const filters=find('.sub-status-list'), toolbar=find('.toolbar');
  const search=find('.filters button'), next=find('.btn-next'), prev=find('.btn-prev');
  const trace={visits:0,returned:0,pages:[],forbidden:[],missingMarker:false,
    atConfirm:[],atVisit:[],searches:0};
  let viewing=false, page=1;
  const select=(tab,value)=>{
    tab.classList.toggle('active',value);
    tab.firstElementChild.classList.toggle('active',value);
  };
  const setMode=on=>{
    viewing=on;
    filters.hidden=toolbar.hidden=on;
    select(pending,!on);
    select(paid,on && mode!=='inactive');
  };
  setMode(false);
  function show(n) {
    const values=[...s.lists[PURCHASED]];
    // The missing row would only appear on a second search. Do not retry or
    // mistake the rest of the ledger for confirmation of the entire batch.
    if (mode==='late' && !trace.pages.length) values.pop();
    if (mode==='missing') values.pop();
    if (mode==='digits') values[0]=values[0].slice(0,-1)+'8';
    if (mode==='duplicate') values[values.length-1]=values[0];
    const rows=values.slice((n-1)*size,n*size);
    page=n;
    trace.pages.push(n);
    paid.querySelector('.count').textContent=values.length || '';
    find('.el-pagination__total').textContent='共 '+values.length+' 条';
    find('.el-pager li').textContent=String(n);
    find('.el-pagination input').value=String(n);
    prev.disabled=n<=1;
    next.disabled=values.length<=n*size;
    const body=find('tbody');
    body.replaceChildren();
    for (const [i,id] of rows.entries()) {
      const row=body.insertRow();
      row.insertCell().innerHTML='<input type="checkbox">';
      row.insertCell().textContent=id;
      row.insertCell().textContent='演示店铺';
      // The platform column deliberately retains the original number when a
      // single system-ID digit changed. Matching arbitrary row text is unsafe.
      row.insertCell().textContent=s.lists[PURCHASED][(n-1)*size+i];
      row.insertCell().textContent='物流信息';
      row.insertCell().textContent=PURCHASED;
    }
    if (!rows.length) body.insertRow().insertCell().textContent='暂无数据';
    find('thead input').disabled=!rows.length;
  }
  function load(n) {
    const mask=d.createElement('div');
    mask.className='el-loading-mask';
    find('.el-table').append(mask);
    w.setTimeout(()=>{mask.remove(); if (viewing) show(n);},mode==='delayed'?3200:240);
  }
  const verifyMarker=()=>{
    const marker=JSON.parse(w.localStorage.getItem(key));
    if (marker?.action!=='确认订单') trace.missingMarker=true;
  };
  d.addEventListener('click',e=>{
    const el=e.target;
    if (el.closest('button')?.textContent==='确认订单')
      trace.atConfirm.push(JSON.parse(w.localStorage.getItem(key)));
    if (paid.contains(el)) {
      trace.visits++;
      trace.atVisit.push({sent:s.calls.filter(c=>c.action==='确认订单').flatMap(c=>c.ids),
        remaining:[...s.lists[READY]],record:JSON.parse(w.localStorage.getItem(key))});
      verifyMarker();
      if (mode==='noSwitch') return;
      setMode(true);
      if (mode==='changed') find('[placeholder="店铺"]').value='其他店铺';
      load(1);
      return;
    }
    if (!viewing) return;
    verifyMarker();
    if (pending.contains(el)) {
      trace.returned++;
      if(mode==='failureAfter') s.lists['采购失败'].push('980000000000000099');
      setMode(false);
      return; // restore the fixture's normal switchTo('全部','待采购')
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (next.contains(el)) load(page+1);
    else if (prev.contains(el)) load(page-1);
    else if (search.contains(el)) {trace.searches++; load(1);}
    else trace.forbidden.push(el.textContent || el.tagName);
  },true);
  return trace;
}

async function run(mode) {
  const size=mode==='seventeen'?11:['paged','continue','duplicate'].includes(mode)?2:200;
  const ready=mode==='seventeen'?17:mode==='continue'?3:mode==='canvas'?7:2;
  const t=await mk({unapplied:0,ready,pageSize:size,start:READY,fail:mode==='receipt'?'':'silent'},mode==='canvas'||mode==='seventeen',target,packed);
  const {w,s,$}=t;
  const ids=[...s.lists[READY]];
  if (size===2) s.lists[PURCHASED].push(...history);
  const trace=installLedger(t,mode,size);
  const events=action=>s.calls.filter(c=>c.action===action);
  const observer=new w.MutationObserver(()=>{
    if (s.busy || events('确认订单').length!==1 || !s.lists[PURCHASED].includes(ids[0])) return;
    observer.disconnect();
    s.lists[READY].push(incoming);
    s.refresh();
  });
  try {
    if (mode!=='seventeen') await t.go('preview');
    if (mode==='new') observer.observe(w.document.querySelector('tbody'),{childList:true});
    // Limit page readiness waits for intentionally broken tabs.
    const limit=w.document.createElement('option');
    limit.value='0.75';
    $('timeout').append(limit);
    $('timeout').value=limit.value;
    await t.go(mode==='seventeen'?'auto':'run');
    const ok=['single','paged','canvas','continue','new','receipt','seventeen','delayed'].includes(mode);
    const expected=['continue','seventeen'].includes(mode)?2:1;
    if(mode==='seventeen') assert.deepEqual(events('确认订单').map(c=>c.ids.length),[11,6],t.log());
    for (const action of ['全选','批量采购','提交订单','确认订单']) {
      assert.equal(events(action).length,expected,action+' 执行次数不符 '+t.log());
      assert.deepEqual(events(action).flatMap(x=>x.ids),ids,action+' 仅允许原批单号');
    }
    assert.deepEqual(trace.forbidden,[],'核对时只允许翻页和切回待采购');
    assert.equal(trace.searches,0,'结果分类只读一轮，不重复搜索 '+t.log());
    assert.equal(trace.missingMarker,false,'核对结束前不能清除确认订单中断标记');
    if (mode==='receipt') assert.equal(trace.visits,0,'有明确成功回执应直接继续');
    else {
      assert.equal(trace.visits,1,'全部原单完成后只能进入已采购一次 '+t.log());
      const [{sent,remaining,record}]=trace.atVisit;
      assert.deepEqual(sent,ids,'开始核对前应全部确认完毕 '+t.log());
      assert.deepEqual(remaining,mode==='new'?[incoming]:[],'开始核对前全部原单应已移出 '+t.log());
      assert.equal(record.count+(record.prior||0),ids.length,'核对时仍应保护全部无回执原单 '+t.log());
      if (expected===2) assert.equal(trace.atConfirm[1]?.prior,size,'保留首批全部待核单数 '+t.log());
    }
    if (ok) {
      assert.equal($('status').className,'ok',t.log());
      assert.equal(w.localStorage.getItem(key),null);
      if (mode!=='receipt') {
        assert.equal(trace.returned,1,'核齐后应返回待采购一次 '+t.log());
        const expectedPages=mode==='continue'?[1,2,3]:['paged','seventeen'].includes(mode)?[1,2]:[1];
        assert.deepEqual(trace.pages,expectedPages,'跨页原单每页只核对一次 '+t.log());
      }
      if (mode==='new') assert.deepEqual(s.lists[READY],[incoming]);
    } else {
      assert.equal($('status').className,'bad',t.log());
      const record=JSON.parse(w.localStorage.getItem(key));
      assert.equal(record?.action,'确认订单');
      if (['missing','late','digits'].includes(mode)) {
        assert.deepEqual(trace.pages,[1],'缺单不能循环刷新 '+t.log());
        assert.equal(record.count,1,'保留唯一未核实的订单 '+t.log());
      }
      if(mode==='failureAfter') assert.match(t.log(),/失败订单数增加|采购失败订单数增加/);
      if(mode==='duplicate') assert.deepEqual(trace.pages,[1,2],'识别跨页重复单号后停止');
      assert.ok($('run').disabled && !$('clear').hidden && $('resume').hidden);
    }
  } finally {observer.disconnect();t.close();}
}

for (const [mode,label] of Object.entries({
  seventeen:'打包版一键执行17单，先确认11单再确认6单，最后跨页一次核齐',
  delayed:'结果加载慢时等遮罩消失，一轮核齐全部单号',
  late:'一次回查缺单，即使第二次搜索能查到也要保留中断并结束',
  failureAfter:'已采购命中但返回后失败计数增加，保留中断',
  single:'无回执时从已采购核对两单，返回待采购并解除保护',
  paged:'已采购前一页全是历史单，继续翻页核对原单',
  continue:'第一批无回执仍继续下一批，全部确认后一次查完三页，原单均只确认一次',
  canvas:'画布已采购有 7 单，滚动核对首屏以外的单号',
  new:'待提交采购中混入新单，已采购核对只针对本批',
  missing:'已采购漏掉一单，保留中断',
  digits:'18 位系统单号尾数不同，即使平台单号匹配也不能通过',
  duplicate:'已采购跨页重复并缺一单，保留中断',
  inactive:'已采购同名但未选中，即使数据显示原单也不能通过',
  changed:'已采购切换时店铺发生变化，不继续',
  noSwitch:'已采购标签点击无效，不能当作成功',
  receipt:'收到明确成功回执后不额外访问已采购'
})) test(label,()=>run(mode));
