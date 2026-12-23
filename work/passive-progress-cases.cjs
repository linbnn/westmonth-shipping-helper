'use strict';

// Synthetic ERP only. Run with node --test work/passive-progress-cases.cjs.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mk} = require('./try.cjs');

async function check(text, {before = false, blocked = false, spin=false, afterText='', milliseconds} = {}) {
  const t = await mk({unapplied:0, ready:2});
  const {s, w, $} = t, d = w.document;
  const original = [...s.lists['待提交采购']];
  const calls = name => s.calls.filter(c => c.action === name);
  let previous, appeared = false, disappeared = false;
  const premature = [];
  const layer = d.createElement('div');
  layer.className = 'el-dialog';
  layer.setAttribute('role','dialog');
  layer.textContent = text;
  if (spin) {
    const icon=d.createElement('i');
    icon.className='el-icon is-loading';
    layer.append(icon);
  }
  d.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b?.textContent === '提交订单' && !previous)
      previous = b.closest('.el-overlay');
    if (layer.isConnected && b) premature.push(b.textContent);
  }, true);
  const observer = new w.MutationObserver(() => {
    const next = d.querySelector('.el-dialog[aria-label="确认订单"]')?.closest('.el-overlay');
    if (!next || !previous || appeared) return;
    observer.disconnect();
    appeared = true;
    if (before) {
      // Keep the real first-step controls visible while the ERP generates the summary.
      const sheet = previous.querySelector('.el-dialog');
      sheet.className = 'el-drawer';
      sheet.setAttribute('aria-label','发起采购');
      for (let i=0;i<10;i++) sheet.append(d.createElement('button'));
      next.replaceWith(previous);
    }
    d.body.append(layer);
    if (afterText) w.setTimeout(()=>layer.prepend(afterText),750);
    w.setTimeout(() => {
      layer.remove();
      if (before) previous.replaceWith(next);
      disappeared = true;
    }, milliseconds ?? (blocked ? 850 : 3200));
  });
  try {
    await t.go('preview');
    assert.equal($('run').disabled,false,t.log());
    observer.observe(d.body,{childList:true,subtree:true});
    await t.go('run');
    assert.ok(appeared,t.log());
    assert.deepEqual(premature,[],'未等弹窗消失就触发了按钮');
    for (const label of ['批量采购','提交订单']) {
      assert.equal(calls(label).length,1,t.log());
      assert.deepEqual(calls(label)[0].ids,original);
    }
    if (blocked) {
      assert.equal(calls('确认订单').length,0,t.log());
      assert.equal($('status').className,'bad',t.log());
      assert.deepEqual(s.lists['已采购'],[]);
      assert.equal($('run').disabled,true);
      assert.equal($('clear').hidden,false);
      assert.equal(JSON.parse(w.localStorage.getItem('wm-ship-helper-2026-pending'))?.action,'提交订单');
      if (text.includes('库存不足')) assert.match(t.log(),/库存不足/);
      if (text.includes('立即付款')) assert.match(t.log(),/立即付款/);
    } else {
      assert.ok(disappeared,t.log());
      assert.equal(calls('确认订单').length,1,t.log());
      assert.deepEqual(calls('确认订单')[0].ids,original);
      assert.deepEqual(s.lists['已采购'],original);
      assert.equal($('status').className,'ok',t.log());
      assert.equal(w.localStorage.getItem('wm-ship-helper-2026-pending'),null);
      if (spin) assert.match(t.log(),/等待转圈结束/);
    }
  } finally {observer.disconnect(); t.close();}
}

test('第一步抽屉仍在，等待风险措辞的进度层消失后才确认两单',() =>
  check('正在处理，请勿关闭窗口，否则可能导致提交失败',{before:true}));
test('转圈中提示关闭页面可能导致提交订单失败，需等加载结束',() =>
  check('请勿关闭页面，否则可能导致提交订单失败',{before:true,spin:true}));
test('转圈中明确提示提交订单失败，禁止自动确认',() =>
  check('提交订单失败',{before:true,spin:true,blocked:true}));
test('确认页和核对进度层同时出现，等待未完成提示消失',() =>
  check('正在核对，当前操作未完成，请稍候'));
test('进度中成功 0、失败 0，等到提示消失再确认一次',() =>
  check('订单处理中，成功 0，失败 0'));
for (const text of ['库存不足，提交失败','请立即付款','失败 1 条']) {
  test('无按钮提示短暂出现也禁止确认 · '+text,() => check(text,{before:true,blocked:true}));
}
test('无文字的小转圈遮住确认页，消失后才允许点击',()=>check('',{spin:true}));
test('12 个按钮的抽屉旁转圈 16 秒并有条件说明，期间不点击',()=>
  check('加载中，请勿关闭窗口，否则会导致订单状态异常',{before:true,spin:true,milliseconds:16000}));
test('转圈期间出现真正的失败计数，应立即停止',()=>
  check('操作中，请勿关闭窗口，否则可能导致提交失败',{before:true,spin:true,afterText:'失败 1 条。',milliseconds:2500,blocked:true}));
test('提示只有一瞬也要拦住付款指令',()=>check('请立即付款',{spin:true,blocked:true,milliseconds:40}));
