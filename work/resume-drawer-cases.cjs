'use strict';

// Local jsdom only. Run with node --test work/resume-drawer-cases.cjs.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mk,target,wait}=require('./try.cjs');
const {app}=require('./src.cjs');
const key='wm-ship-helper-2026-pending';
const prior={action:'提交订单',count:3,time:'2024/01/31 09:05:00'};
const stage='待提交采购';

async function scenario(mode) {
  // Mount the assistant only after restoring the existing purchase drawer.
  const t=await mk({unapplied:0,ready:3,start:stage},true,target,'');
  const {s,w}=t,d=w.document;
  const marker=()=>JSON.parse(w.localStorage.getItem(key));
  const setMarker=value=>w.localStorage.setItem(key,JSON.stringify(value));
  const old={...prior};
  if(mode==='confirmed') old.action='确认订单';
  if(mode==='otherCount') old.count=2;
  setMarker(old);
  const original=[...s.lists[stage]];
  const onPage=[...d.querySelectorAll('tbody tr')].map(r=>r.cells[3].textContent);
  d.querySelector('thead input').click(); // ERP state left behind by the previous run.
  s.calls.length=0;
  const sheet=d.createElement('section');
  sheet.className='el-drawer rtl';
  sheet.setAttribute('role','dialog');
  sheet.setAttribute('aria-label','发起采购');
  sheet.innerHTML='<header class="el-drawer__header">发起采购<button aria-label="关闭">×</button></header>'+
    '<section class="el-drawer__body">'+
    '<div class="el-steps"><span>1 提交订单</span><span>2 确认订单</span></div>'+
    '<div>订单信息　采购商品　价格/数量　发货区域/库存　收货信息　配送方式</div>'+
    onPage.map(n=>'<div><div>店铺：演示店铺</div><span>平台单号：</span><span class="platform">'+n+
      '</span><div>品名：演示商品</div><div>¥10 × 1</div><div>平台物流</div></div>').join('')+
    '</section><footer class="el-drawer__footer">'+
    '<span>订单数：</span><b id="count">3</b><span>商品采购总数：3</span><span>运费总计：0.00</span>'+
    '<span>订单金额总计：</span><b id="amount">30.00</b>'+
    '<button id="confirm" class="el-button el-button--primary"><span>确认订单</span></button>'+
    '<button>返回上一步</button><button>取消</button></footer>';
  d.body.append(sheet);
  const confirm=sheet.querySelector('#confirm');
  const box=(el,x,y,width,height)=>{
    el.getBoundingClientRect=()=>new w.DOMRect(x,y,width,height);
    el.getClientRects=()=>el.isConnected?[el.getBoundingClientRect()]:[];
  };
  box(sheet,145,0,1295,1000);
  box(confirm,680,926,90,29);
  const fallback=d.elementFromPoint.bind(d);
  let covered=false;
  d.elementFromPoint=(x,y)=>sheet.isConnected && x>=680 && x<770 && y>=926 && y<955?
    (covered?sheet:confirm.firstChild):fallback(x,y);
  const clicked=[],atClick=[],before=[],after=[];
  d.querySelector('#app').addEventListener('click',e=>(clicked.length?after:before).push(e.target.tagName),true);
  sheet.addEventListener('click',e=>{
    clicked.push(e.target.closest('button')?.textContent);
    atClick.push(marker());
  },true);
  confirm.onclick=()=>{
    sheet.remove();
    s.lists['已采购'].push(...s.lists[stage].splice(0));
    s.refresh();
    if(mode==='silent') return;
    const msg=d.createElement('div');
    msg.className='el-message el-message--success';
    msg.setAttribute('role','alert');
    msg.textContent='采购订单提交成功';
    d.body.append(msg);
    w.setTimeout(()=>msg.remove(),2000);
  };
  let prompts=0;
  w.confirm=()=>{prompts++;return false;};
  try {
    w.eval(app+';installAssistant(false);');
    const ui=d.querySelector('#wm-ship-helper-2026').shadowRoot;
    const $=id=>ui.getElementById(id);
    assert.ok($('body').hidden && $('compactStart').disabled);
    $('fold').click();
    const visible=b=>!!b && !b.disabled && !b.closest('[hidden]');
    const log=()=>$('status').textContent+' '+$('log').textContent;
    const settle=async()=>{
      const end=Date.now()+8000;
      await wait(30);
      while(!$('stop').disabled || $('dismiss').disabled){
        assert.ok(Date.now()<end,'测试超时 '+log());
        await wait(20);
      }
      await wait(25);
    };
    const unchanged=(expected=old)=>{
      assert.deepEqual(before,[],log());
      assert.deepEqual(clicked,[],log());
      assert.deepEqual(s.calls,[],log());
      assert.deepEqual([...s.selected],original,log());
      assert.deepEqual(s.lists['已采购'],[]);
      assert.deepEqual(marker(),expected,log());
      assert.equal(prompts,0);
      assert.ok(sheet.isConnected);
      assert.equal($('run').disabled,true);
    };
    unchanged();
    assert.equal(sheet.querySelectorAll('button').length,4);
    if(mode==='confirmed' || mode==='otherCount'){
      if(visible($('resume'))) { $('resume').click(); await settle(); }
      assert.ok(!visible($('resumeApprove')),log());
      unchanged();
      return;
    }
    assert.ok(visible($('resume')),'应提供续接当前采购页入口。'+log());
    $('resume').click();
    await settle();
    unchanged();
    assert.ok(visible($('resumeCount')),'应提供预计订单数输入框。'+log());
    assert.equal($('resumeCount').value,'','必须由本人填写预计订单数。');
    assert.ok(!visible($('resumeApprove')),'填写订单数前不能批准。');
    assert.match(ui.textContent,/30\.00/);
    assert.match(ui.textContent,/3\s*(?:单|笔)/);
    $('resumeCount').value=mode==='expectedTwo'?'2':'3';
    $('resumeCount').dispatchEvent(new w.Event('input',{bubbles:true}));
    await wait(25);
    unchanged();
    if(mode==='expectedTwo'){
      assert.ok(!visible($('resumeApprove')),'预期两单，不能确认三单。'+log());
      if ($('resumeApprove')?.disabled) $('resumeApprove').click();
      await settle();
      unchanged();
      return;
    }
    assert.ok(visible($('resumeApprove')),'填写与当前确认页一致的预期订单数后才可批准。'+log());
    let expected=old;
    if(mode==='amount') sheet.querySelector('#amount').textContent='30.01';
    if(mode==='count') sheet.querySelector('#count').textContent='2';
    if(mode==='platform') sheet.querySelector('.platform').textContent='980000000000999999';
    if(mode==='covered') covered=true;
    if(mode==='cross'){
      expected={...prior,time:'2024/01/31 09:06:00'};
      setMarker(expected);
    }
    if(mode==='payment') sheet.querySelector('footer').insertAdjacentHTML('beforeend','<button>确认付款</button>');
    if(mode==='locked') w.navigator.locks.request=(name,options,fn)=>fn(null);
    const approve=$('resumeApprove');
    if(visible(approve)) {
      approve.click();
      approve.click(); // A second click cannot submit the batch again.
      await settle();
    }
    if(mode!=='ok' && mode!=='silent'){
      unchanged(expected);
      return;
    }
    assert.deepEqual(before,[],log());
    assert.deepEqual(clicked,['确认订单'],log());
    assert.equal(atClick[0]?.action,'确认订单','点击前必须先记下中断保护');
    assert.equal(atClick[0]?.count,3);
    assert.equal(prompts,0);
    assert.deepEqual(s.lists['已采购'],original);
    assert.ok(s.calls.every(c=>['搜索',stage].includes(c.action)),log());
    assert.equal($('run').disabled,true);
    assert.ok(!visible($('resumeApprove')));
    if(mode==='silent'){
      assert.equal($('status').className,'bad',log());
      assert.equal(marker()?.action,'确认订单');
    }else{
      assert.equal($('status').className,'ok',log());
      assert.equal(marker(),null);
    }
  }finally{ t.close(); }
}

for(const [mode,name] of Object.entries({
  ok:'旧版提交后停在确认页，只读核对后仅确认原 3 单一次，不重查或重新提交',
  amount:'核对后总金额变动 0.01 元，禁止确认',
  platform:'订单数未变但已替换一个平台单号，禁止确认',
  count:'核对后订单数变动，禁止确认',
  cross:'其他标签替换同数量的中断标记，禁止确认且不清除新标记',
  confirmed:'已有确认订单中断记录，不提供再次确认',
  otherCount:'中断标记两单而当前页面三单，禁止续接',
  expectedTwo:'预期只确认两单，输入 2 时绝不能批准当前三单',
  payment:'核对后出现付款按钮，禁止确认',
  covered:'核对后确认按钮被遮挡，禁止确认',
  locked:'另一标签持有锁，禁止确认',
  silent:'仅点击一次，未收到成功回执继续保留中断保护'
})) test(name,()=>scenario(mode));
