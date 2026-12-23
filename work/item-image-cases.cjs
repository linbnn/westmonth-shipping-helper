'use strict';

// Offline ERP only. Run node --test work/item-image-cases.cjs.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mk} = require('./try.cjs');

async function imageScenario({before=false, warning='', where='footer', ordinary=false, slow=false}={}) {
  const t=await mk({unapplied:0,ready:2,start:'待提交采购'},true);
  const {w,s,$}=t, d=w.document;
  const ids=[...s.lists['待提交采购']];
  const calls=name=>s.calls.filter(c=>c.action===name).map(c=>c.ids);
  let first, second, inserted=false, finished=false;
  const duringLoading=[];
  const overlay=d.createElement('div');
  overlay.className='el-dialog';
  overlay.setAttribute('role','dialog');
  overlay.innerHTML='<i class="el-icon is-loading"></i>已处理 0 单，成功 0 单，失败：--';
  const brokenThumb='<div class="el-image"><div class="el-image__error">加载失败</div></div>';
  function convert(sheet,final) {
    // Retain real fixture callbacks, including ERP movement and the result message.
    const [cancel,action]=sheet.querySelectorAll('button');
    sheet.className='el-drawer';
    sheet.setAttribute('aria-label','发起采购');
    sheet.innerHTML='<header>发起采购<button aria-label="关闭"></button></header>'+
      '<div>1 提交订单 2 确认订单</div><table><thead><tr><th>订单信息</th><th>采购商品</th></tr></thead><tbody>'+
      ids.map((id,i)=>'<tr><td>平台单号：'+id+'</td><td class="product">'+
        (!i && (before||final)?brokenThumb:'')+'品名：演示商品 货盘SKU：SKU01 规格：样品</td></tr>').join('')+
      '</tbody></table><footer></footer>';
    const footer=sheet.querySelector('footer');
    if (final) {
      footer.innerHTML='<span>订单数：2</span><span>商品采购总数：3</span><span>订单金额总计：30.00</span>';
      const prev=d.elementFromPoint.bind(d);
      d.elementFromPoint=(x,y)=>action.isConnected?action:prev(x,y);
      if (warning) {
        const area=where==='product'?sheet.querySelector('.product'):footer;
        if (ordinary) area.insertAdjacentHTML('beforeend',brokenThumb);
        else area.append(warning);
      }
    }
    footer.append(action);
    if (final) footer.insertAdjacentHTML('beforeend','<button>返回上一步</button>');
    footer.append(cancel);
  }
  d.addEventListener('click',e=>{
    if (overlay.isConnected) duringLoading.push(e.target.textContent);
  },true);
  const observer=new w.MutationObserver(()=>{
    if (!first) {
      const submit=d.querySelector('.el-dialog[aria-label="批量采购"]');
      if (submit) {
        first=submit.closest('.el-overlay');
        convert(submit,false);
      }
    }
    const confirm=d.querySelector('.el-dialog[aria-label="确认订单"]');
    if (!first||!confirm||second) return;
    observer.disconnect();
    second=confirm.closest('.el-overlay');
    second.replaceWith(first);
    d.body.append(overlay);
    if (slow) {
      w.setTimeout(()=>overlay.append(' 已处理 1 单'),4500);
      w.setTimeout(()=>overlay.append(' 进度 90%'),10000);
    }
    w.setTimeout(()=>{
      if (!before) first.querySelector('.product').insertAdjacentHTML('afterbegin',brokenThumb);
      inserted=true;
    },900);
    // In production the first drawer remains visible under the spinner for several seconds.
    w.setTimeout(()=>{
      convert(confirm,true);
      first.replaceWith(second);
      overlay.remove();
      finished=true;
    },slow?15000:before?3500:6700);
  });
  try {
    await t.go('preview');
    if (slow) {
      const short=d.createElement('option');
      short.value='0.1';$('timeout').append(short);$('timeout').value=short.value;
    }
    observer.observe(d.body,{subtree:true,childList:true});
    await t.go('run');
    assert.deepEqual(calls('批量采购'),[ids],t.log());
    assert.deepEqual(calls('提交订单'),[ids],t.log());
    assert.ok(inserted&&finished,t.log());
    assert.deepEqual(duringLoading,[],t.log());
    const key='wm-ship-helper-2026-pending';
    if (warning) {
      assert.deepEqual(calls('确认订单'),[],t.log());
      assert.deepEqual(s.lists['已采购'],[],t.log());
      assert.equal($('status').className,'bad',t.log());
      assert.equal(JSON.parse(w.localStorage.getItem(key))?.action,'提交订单',t.log());
    } else {
      assert.deepEqual(calls('确认订单'),[ids],t.log());
      assert.deepEqual(s.lists['已采购'],ids,t.log());
      assert.equal($('status').className,'ok',t.log());
      assert.equal(w.localStorage.getItem(key),null,t.log());
    }
  } finally {observer.disconnect();t.close();}
}

test('提交前商品图已加载失败，等待转圈结束再确认一次',()=>imageScenario({before:true}));
test('基础等待仅6秒，15秒的加载仍有进度时续等，转圈结束只确认一次',()=>imageScenario({slow:true}));
test('转圈期间商品图出现加载失败，确认页保留该提示也只确认一次',()=>imageScenario());
test('商品图失败旁有库存不足，保留中断',()=>imageScenario({warning:'库存不足',where:'product'}));
test('商品图失败与订单加载失败并存，禁止确认',()=>imageScenario({warning:'订单加载失败'}));
test('普通非商品区域出现加载失败，禁止确认',()=>imageScenario({warning:'加载失败'}));
test('页脚图片出现加载失败，禁止把它当作商品缩略图',()=>imageScenario({warning:'加载失败',ordinary:true}));
test('商品图失败旁有采购失败，禁止确认',()=>imageScenario({warning:'采购失败',where:'product'}));
test('商品图失败同时出现确认付款，禁止确认',()=>imageScenario({warning:'确认付款'}));
