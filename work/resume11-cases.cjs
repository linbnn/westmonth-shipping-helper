'use strict';

// Offline jsdom only. Run with node --test work/resume11-cases.cjs.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mk,target,wait}=require('./try.cjs');
const {app}=require('./src.cjs');
const stage='待提交采购', root='wm-ship-helper-2026', key=root+'-pending';
const previous={action:'提交订单',count:11,time:'2024/01/31 09:07:00'};

async function scenario(mode) {
  const t=await mk({unapplied:0,applying:6,ready:11,start:stage},true,target,'');
  const {s,w}=t,d=w.document;
  const original=[...s.lists[stage]];
  const other=[...s.lists['运单号申请中']];
  const marker=()=>JSON.parse(w.localStorage.getItem(key));
  const clicks=[],before=[],markers=[];
  let prompts=0;
  w.confirm=()=>{prompts++;return false;};
  try {
    // The mock's virtual viewport normally has 5 IDs. Add 5 more on the
    // initial frame to reproduce 10 / 11, dropping them when it is scrolled.
    const canvas=d.querySelector('canvas'), layer=canvas.nextElementSibling.firstElementChild;
    const bounds=(node,x,y,width,height)=>{
      node.getBoundingClientRect=()=>new w.DOMRect(x,y,width,height);
      node.getClientRects=()=>node.isConnected?[node.getBoundingClientRect()]:[];
    };
    const packFirst=()=>{
      const visible=[...layer.querySelectorAll('span')].filter(n=>original.includes(n.textContent));
      if (visible.length!==5 || visible[0].textContent!==original[0]) return;
      for (let i=0;i<10;i++) {
        const item=visible[i]||d.createElement('span');
        if (!item.isConnected) {item.textContent=original[i];layer.append(item);}
        bounds(item,286,450+i*45,145,20);
      }
    };
    // Match platform and system numbers as in this purchase drawer.
    for (const row of d.querySelectorAll('tbody tr')) row.cells[3].textContent=row.cells[1].textContent;
    d.querySelector('thead input').click();
    s.calls.length=0;
    packFirst();
    new w.MutationObserver(packFirst).observe(layer,{childList:true});
    assert.equal([...layer.querySelectorAll('span')].filter(n=>original.includes(n.textContent)).length,10);
    w.localStorage.setItem(key,JSON.stringify(previous));
    const sheet=d.createElement('section');
    sheet.className='el-drawer rtl';
    sheet.setAttribute('role','dialog');
    sheet.setAttribute('aria-label','发起采购');
    const broken='<div class="el-image"><div class="el-image__error">加载失败</div></div>';
    const rows=[...original].reverse().map((id,i)=>
      '<tr><td>店铺：演示店铺<div>平台单号：<span class="number">'+id+'</span></div></td>'+
      '<td>'+(i===3?broken:'<div class="el-image"><img alt=""></div>')+
      '<div>品名：演示商品</div><div>货盘SKU：DEMO-'+i+'</div><div>规格：演示规格</div></td>'+
      '<td>￥'+(i===3?'10 × 2':i===4||i===5?'10 × 1':'10 × 1')+'</td>'+
      '<td>发货区域：演示地区</td><td>平台物流</td></tr>').join('');
    sheet.innerHTML='<header class="el-drawer__header">发起采购<button aria-label="关闭">×</button></header>'+
      '<div class="el-drawer__body"><div class="el-steps">1 提交订单　2 确认订单</div>'+
      '<table><thead><tr><th>订单信息</th><th>采购商品</th><th>价格/数量</th><th>发货区域/库存</th><th>配送方式</th></tr></thead>'+
      '<tbody>'+rows+'</tbody></table></div>'+
      '<footer class="el-drawer__footer"><span>订单数：</span><b id="count">11</b>'+
      '<span>商品采购总数：12</span><span>运费总计：0.00</span>'+
      '<span>订单金额总计：</span><b id="amount">120.00</b>'+
      '<button id="confirm" class="el-button el-button--primary"><span>确认订单</span></button>'+
      '<button>返回上一步</button><button>取消</button></footer>';
    d.body.append(sheet);
    const confirm=sheet.querySelector('#confirm');
    bounds(sheet,145,0,1295,1000);
    bounds(confirm,680,926,90,29);
    const cover=d.createElement('div');
    cover.className='el-dialog';
    cover.setAttribute('role','dialog');
    cover.innerHTML='<i class="el-icon is-loading"></i>正在处理，成功 -- 笔，失败 -- 笔';
    const oldHit=d.elementFromPoint.bind(d);
    d.elementFromPoint=(x,y)=>sheet.isConnected && x>=680 && x<770 && y>=926 && y<955 ?
      cover.isConnected?cover:mode==='covered'?sheet:confirm.firstChild : oldHit(x,y);
    d.getElementById('app').addEventListener('click',e=>{if(!clicks.length)before.push(e.target.tagName);},true);
    sheet.addEventListener('click',e=>{
      clicks.push([e.target.closest('button')?.textContent,cover.isConnected]);
      markers.push(marker());
    },true);
    confirm.onclick=()=>{
      sheet.remove();
      s.lists['已采购'].push(...s.lists[stage].splice(0));
      s.refresh();
      const msg=d.createElement('div');
      msg.className='el-message el-message--success';
      msg.setAttribute('role','alert');
      msg.textContent='采购订单提交成功';
      d.body.append(msg);
      w.setTimeout(()=>msg.remove(),2500);
    };
    w.eval(app+';installAssistant(false);');
    const ui=d.getElementById(root).shadowRoot;
    const $=id=>ui.getElementById(id);
    assert.ok($('body').hidden && $('compactStart').disabled);
    $('fold').click();
    const log=()=>$('status').textContent+' '+$('log').textContent;
    const timeout=d.createElement('option');
    timeout.value='0.4';$('timeout').append(timeout);$('timeout').value=timeout.value;
    const readOnly=mode==='inspect';
    const go=$(readOnly?'resume':'resumeNow');
    assert.ok(go && !go.disabled && !go.closest('[hidden]'),'需要当前确认页的'+(readOnly?'只读':'一键')+'入口。'+log());
    assert.equal($('resumeCount').value,'');
    const cell=sheet.querySelector('.el-image__error').closest('td');
    if (mode==='payment') sheet.querySelector('footer').insertAdjacentHTML('beforeend','<button>确认付款</button>');
    if (mode==='inventory') cell.append('库存不足');
    if (mode==='orderError') cell.append('提交订单失败');
    if (mode==='otherLoadError') cell.append('库存数据加载失败');
    if (mode==='count') sheet.querySelector('#count').textContent='10';
    if (mode==='mismatch') sheet.querySelectorAll('.number')[2].textContent='990000000000999999';
    if (mode==='repeat') sheet.querySelectorAll('.number')[2].textContent=original.at(-1);
    if (mode==='ok'||readOnly) {
      d.body.append(cover);
      w.setTimeout(()=>cover.remove(),2200);
    }
    go.click();
    if (!readOnly && mode==='ok') go.click();
    if (mode==='amount') w.setTimeout(()=>{sheet.querySelector('#amount').textContent='120.01';},250);
    const deadline=Date.now()+9000;
    await wait(30);
    while(!$('stop').disabled || $('dismiss').disabled) {
      assert.ok(Date.now()<deadline,'超时 '+log());
      await wait(20);
    }
    await wait(30);
    assert.equal(prompts,0);
    assert.deepEqual(before,[],log());
    assert.deepEqual(s.lists['运单号申请中'],other,'续接不得修改另外 6 单');
    if (mode==='ok') {
      assert.deepEqual(clicks,[['确认订单',false]],'只能等加载结束后点一次确认订单。'+log());
      assert.equal(markers[0]?.action,'确认订单');
      assert.equal(markers[0]?.count,11);
      assert.deepEqual(s.lists['已采购'],original);
      assert.ok(s.calls.every(c=>['搜索',stage].includes(c.action)),log());
      assert.equal(marker(),null,log());
      assert.equal($('status').className,'ok',log());
      return;
    }
    assert.deepEqual(clicks,[],log());
    assert.ok(sheet.isConnected);
    assert.deepEqual(marker(),previous);
    assert.deepEqual(s.calls,[]);
    assert.deepEqual([...s.selected],original);
    assert.deepEqual(s.lists['已采购'],[]);
    if (readOnly) {
      assert.ok(!cover.isConnected,'未等转圈结束就退出。'+log());
      assert.equal($('resumeBox').hidden,false,log());
      assert.deepEqual($('resumeIds').textContent.trim().split(/\s+/).sort(),[...original].sort());
      assert.match($('resumeSum').textContent,/11.*120\.00/);
      assert.ok($('resumeApprove').disabled);
    } else assert.equal($('status').className,'bad',log());
  } finally {t.close();}
}

for(const [mode,label] of Object.entries({
  inspect:'只读入口等转圈消失后核齐 11 单 12 件 120.00 元，全程无提交',
  ok:'商品图加载失败和首屏仅 10 个系统单号，仍等待加载结束后一键确认全部 11 单且仅一次',
  payment:'出现确认付款按钮，不能续接',
  inventory:'图片旁真实库存不足不能忽略',
  orderError:'图片旁真实提交订单失败不能忽略',
  otherLoadError:'非图片的库存数据加载失败仍需停止',
  count:'确认页订单数变化，不能续接',
  mismatch:'平台单号已换掉一个当前可见的系统单号，不能一键确认',
  repeat:'平台单号重复，不能一键确认',
  amount:'核对过程中金额变动一分，不能一键确认',
  covered:'实际确认按钮被遮挡，不能确认'
})) test(label,()=>scenario(mode));
