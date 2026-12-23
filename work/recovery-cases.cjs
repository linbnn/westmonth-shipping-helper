'use strict';

// Offline only. Exercise the same public controls as a user reopening the extension.
const test = require('node:test');
const assert = require('node:assert/strict');
const {mk, target, wait} = require('./try.cjs');
const {app} = require('./src.cjs');
const key = 'wm-ship-helper-2026-pending';
const previous = JSON.stringify({action:'提交订单', count:12, time:'2024/01/31 09:02:00'});
const replaced = JSON.stringify({action:'确认订单', count:2, time:'2024/01/31 09:03:00'});
const start = 'localStorage.setItem(' + JSON.stringify(key) + ',' + JSON.stringify(previous) + ');\n' +
  app + '\ninstallAssistant(false);';
const queries = ['搜索','待采购','未申请运单号','运单号申请中','待提交采购'];

async function interrupted(run, counts = [0, 2, 12]) {
  const [unapplied, applying, ready] = counts;
  const t = await mk({unapplied, applying, ready, delay:190}, true, target, start);
  const {w, s, $} = t;
  const marker = () => w.localStorage.getItem(key);
  let prompts = 0;
  w.confirm = () => { prompts++; return false; };
  const readOnly = () => {
    assert.equal(prompts, 0, '点击恢复按钮后不应再次询问确认');
    assert.ok(s.calls.every(c => queries.includes(c.action)), '恢复只允许查询。' + t.log());
    assert.equal(s.selected.size, 0);
    assert.equal(s.lists['已采购'].length, 0);
  };
  const protectedUI = (expected = previous) => {
    assert.equal(marker(), expected, '必须保留尚未核实的中断标记。' + t.log());
    assert.equal($('run').disabled, true);
    assert.equal($('clear').hidden, false, '应该允许核查后重试');
    assert.equal($('clear').disabled, false);
    readOnly();
  };
  async function recover() {
    const before = marker();
    const during = [];
    const watcher = () => during.push(marker());
    w.document.querySelector('#app').addEventListener('click', watcher, true);
    try {
      $('clear').click();
      assert.equal(prompts, 0, '恢复按钮应直接预检');
      assert.equal(marker(), before, '预检开始时不能提前清除保护');
      assert.equal($('run').disabled, true);
      await t.finish(9000);
      readOnly();
      assert.equal($('status').className, 'ok', t.log());
      assert.ok(during.length > 0 && during.every(m => m === before), '查询期间应始终保留原标记');
      assert.equal(marker(), null);
      assert.equal($('clear').hidden, true);
      assert.equal($('run').disabled, !counts.some(Boolean));
      assert.deepEqual(counts.map((_, i) => $('n' + i).textContent), counts.map(String));
    } finally {
      w.document.querySelector('#app').removeEventListener('click', watcher, true);
    }
  }
  try {
    protectedUI();
    await run({t, protectedUI, recover});
  } finally {
    t.close();
  }
}

test('旧版中断标记一键预检，读取当前 2 + 12 单，不提交', () =>
  interrupted(({recover}) => recover()));

test('全部处理完的空列表也能完成恢复，仍不可启动', () =>
  interrupted(({recover}) => recover(), [0, 0, 0]));

test('未处理的 ERP 弹窗不被操作，保留中断标记，关闭后一次点击完成预检', () =>
  interrupted(async ({t, protectedUI, recover}) => {
    const sheet = t.w.document.createElement('section');
    sheet.className = 'el-drawer';
    sheet.innerHTML = '<h2>发起采购</h2><p>订单数：12</p><button>确认订单</button>';
    let clicked = 0;
    sheet.querySelector('button').onclick = () => clicked++;
    t.w.document.body.append(sheet);
    await t.go('clear');
    assert.equal(clicked, 0);
    assert.ok(sheet.isConnected);
    protectedUI();
    sheet.remove();
    await recover();
  }));

test('另一个窗口占用运行锁，保持保护，释放后可一键重试', () =>
  interrupted(async ({t, protectedUI, recover}) => {
    const locks = t.w.navigator.locks;
    const request = locks.request;
    locks.request = (k, opts, fn) => fn(null);
    await t.go('clear');
    protectedUI();
    assert.equal(t.s.calls.length, 0);
    locks.request = request;
    await recover();
  }));

test('恢复中立即停止不丢标记，可一次点击重试', () =>
  interrupted(async ({t, protectedUI, recover}) => {
    t.$('clear').click();
    assert.equal(t.$('stop').disabled, false);
    t.$('stop').click();
    // The stop button disables synchronously, before the preview promise unwinds.
    for (let i = 0; i < 150 && t.$('dismiss').disabled; i++) await wait(20);
    protectedUI();
    await recover();
  }));

for (const at of ['提示出现后', '查询过程中']) {
  test(at + '其他窗口写入更新的中断标记，当前窗口无权清除', () =>
    interrupted(async ({t, protectedUI}) => {
      const replace = () => t.w.localStorage.setItem(key, replaced);
      if (at === '提示出现后') replace();
      else t.w.document.querySelector('#app').addEventListener('click', replace, {once:true,capture:true});
      await t.go('clear');
      protectedUI(replaced);
    }));
}
