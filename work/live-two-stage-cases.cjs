'use strict';

// Replay the observed 12-button drawer -> spinner -> 4-button drawer in jsdom.
// No calls to a browser or to the real ERP. Run node --test work/live-two-stage-cases.cjs.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mk,target} = require('./try.cjs');
const installed = require('node:fs').readFileSync('outputs/扩展版/assistant.js','utf8');

const pendingKey = 'wm-ship-helper-2026-pending';
const placeholder = '已处理 0 单，成功 0 单，失败：--';
const buttonIn = (parent, label) => [...parent.querySelectorAll('button')].find(b=>b.textContent===label);

function purchaseDrawer(d, sheet, final, count) {
  // Keep the original callbacks and the fixture's real selection/receipt handling.
  const action=buttonIn(sheet, final?'确认订单':'提交订单');
  const cancel=buttonIn(sheet,'取消');
  sheet.className='el-drawer';
  sheet.setAttribute('aria-label','发起采购');
  sheet.innerHTML='<header>发起采购<button aria-label="关闭"></button></header>'+
    '<div class="el-steps"><span>1 提交订单</span><span>2 确认订单</span></div>'+
    '<div>订单信息 采购商品 配送方式 收货信息</div>'+
    (final?'':'<button>批量删除</button>'+
      '<section><button>增加</button><button>删除</button><button>+</button><button>−</button></section>'.repeat(2))+
    '<footer class="el-drawer__footer"></footer>';
  const footer=sheet.querySelector('footer');
  if (final) {
    footer.innerHTML='<span>订单数：</span><b>'+count+'</b><span>商品采购总数：3</span><span>订单金额总计：30.00</span>';
    footer.append(action);
    footer.insertAdjacentHTML('beforeend','<button>返回上一步</button>');
    const previousHit=d.elementFromPoint?.bind(d);
    d.elementFromPoint=(x,y)=>{
      const r=action.getBoundingClientRect();
      return action.isConnected && r.left<=x && r.right>=x && r.top<=y && r.bottom>=y ?
        action : previousHit?.(x,y)||null;
    };
  } else footer.append(action);
  footer.append(cancel);
  return sheet.querySelectorAll('button').length;
}

async function check({text=placeholder, count=2, failure='', result='', silent=false}={}) {
  const t=await mk({unapplied:0,ready:2,fail:silent?'silent':''},true,target,installed);
  const {w,s,$}=t, d=w.document;
  const originals=[...s.lists['待提交采购']];
  const calls=label=>s.calls.filter(c=>c.action===label);
  let first,second,loading,started,finishTime,confirmationTime;
  const widths=[], duringLoading=[], attempted=[];
  const showProgress = (message, delay, callback)=>{
    const layer=d.createElement('div');
    layer.className='el-dialog';
    layer.setAttribute('role','dialog');
    const icon=d.createElement('i');
    icon.className='el-icon is-loading';
    layer.append(icon,message);
    loading=layer;
    d.body.append(layer);
    w.setTimeout(()=>{
      layer.remove();
      callback();
    },delay);
  };
  d.addEventListener('click',event=>{
    if (loading?.isConnected) duringLoading.push(event.target.textContent);
    const b=event.target.closest('button');
    if (!b || !b.closest('.el-drawer')) return;
    attempted.push(b.textContent);
    if (b.textContent==='确认订单') {
      confirmationTime=w.Date.now();
      if (result) showProgress(result,3200,()=>{});
    }
  },true);
  const observer=new w.MutationObserver(()=>{
    if (!first) {
      const submit=d.querySelector('.el-dialog[aria-label="批量采购"]');
      if (submit) {
        first=submit.closest('.el-overlay');
        widths.push(purchaseDrawer(d,submit,false,count));
      }
    }
    const confirm=d.querySelector('.el-dialog[aria-label="确认订单"]');
    if (!first || !confirm || second) return;
    observer.disconnect();
    second=confirm.closest('.el-overlay');
    second.replaceWith(first);
    started=w.Date.now();
    showProgress(text,10000,()=>{
      widths.push(purchaseDrawer(d,confirm,true,count));
      first.replaceWith(second);
      finishTime=w.Date.now();
    });
    if (failure) w.setTimeout(()=>loading.append('。'+failure),1700);
  });
  try {
    await t.go('preview');
    assert.equal($('run').disabled,false,t.log());
    assert.equal(calls('全选').length,0);
    observer.observe(d.body,{childList:true,subtree:true});
    await t.go('run');
    assert.ok(started && first && second,t.log());
    assert.equal(widths[0],12);
    assert.deepEqual(duringLoading,[],t.log());
    assert.deepEqual(calls('批量采购').map(c=>c.ids),[originals]);
    assert.deepEqual(calls('提交订单').map(c=>c.ids),[originals]);
    const blockedBeforeConfirmation=!!failure || count!==2;
    assert.deepEqual(attempted,blockedBeforeConfirmation?['提交订单']:['提交订单','确认订单'],t.log());
    assert.deepEqual(calls('确认订单').map(c=>c.ids),blockedBeforeConfirmation?[]:[originals]);
    if (!failure) {
      assert.deepEqual(widths,[12,4],t.log());
      assert.ok(finishTime-started>=9800,t.log());
      if (!blockedBeforeConfirmation) assert.ok(confirmationTime>=finishTime,t.log());
    }
    if (blockedBeforeConfirmation || silent) {
      assert.equal($('status').className,'bad',t.log());
      assert.equal($('run').disabled,true);
      assert.equal($('clear').hidden,false);
      assert.equal(JSON.parse(w.localStorage.getItem(pendingKey))?.action,blockedBeforeConfirmation?'提交订单':'确认订单');
      if (silent) assert.match($('status').textContent,/回执|成功提示/);
      if (count!==2) assert.match($('status').textContent,/数量|选中|订单数/);
      if (failure) assert.match($('status').textContent,/失败|报错/);
    } else {
      assert.equal($('status').className,'ok',t.log());
      assert.ok(!loading.isConnected);
      assert.equal(w.localStorage.getItem(pendingKey),null);
    }
    assert.deepEqual(s.lists['已采购'],blockedBeforeConfirmation?[]:originals);
  } finally {
    observer.disconnect();
    t.close();
  }
}

test('原抽屉有 12 个按钮，成功和失败计数待定，10 秒后只确认一次',()=>
  check({text:'成功 -- 笔，失败 -- 笔'}));
test('转圈中只有“失败”统计列名，确认页 4 个按钮和 2 单',()=>check({text:'失败'}));
test('已处理 0 单、成功 0 单、失败占位未填，转圈期间不操作',()=>check());
test('加载中变为失败 1 条，立即阻止最终确认',()=>check({text:'处理中',failure:'失败 1 条'}));
test('加载中明确提交失败，阻止最终确认',()=>check({text:'加载中',failure:'提交失败'}));
test('转圈结束后确认页数量变成 1，阻止最终确认',()=>check({text:'处理中',count:1}));
test('提交、确认后均有进度层，收到成功回执才完成',()=>check({text:'处理中',result:placeholder}));
test('确认后转圈消失但无回执，保留中断标记',()=>check({text:'处理中',result:placeholder,silent:true}));
