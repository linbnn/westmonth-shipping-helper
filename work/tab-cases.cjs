'use strict';

// Offline only. Run with node work/tab-cases.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const {mk} = require('./try.cjs');
const stages = ['未申请运单号', '运单号申请中', '待提交采购'];

function startOnPayments(t, mode) {
  const {w, s} = t;
  const doc = w.document;
  const main = doc.querySelector('.status-list .status-item');
  const other = main.nextElementSibling;
  main.classList.remove('active');
  other.classList.add('active');
  const sub = doc.querySelector('.sub-status-list');
  const toolbar = doc.querySelector('.toolbar');
  const payment = doc.createElement('button');
  payment.textContent = '批量付款申请';
  const events = {clicks: [], duringMask: [], payment: 0, loaded: false};
  payment.onclick = () => { events.payment++; };
  toolbar.before(payment);
  toolbar.remove();
  sub.remove();

  // The badge, active class and label are siblings/ancestors. Neither
  // wrapper nor the status-item can activate a tab by itself.
  function wrap(group, callback) {
    const outer = doc.createElement('div');
    const middle = doc.createElement('div');
    group.replaceWith(outer);
    outer.append(middle);
    middle.append(group);
    const label = group.querySelector('span');
    const original = group.onclick;
    group.onclick = null;
    label.style.cursor = 'pointer';
    label.onclick = () => {
      const name = label.textContent;
      events.clicks.push(name);
      if (s.busy || doc.querySelector('.el-loading-mask')) events.duringMask.push(name);
      if (callback) callback();
      else original.call(group);
    };
  }
  for (const group of sub.querySelectorAll('.status-item')) wrap(group);
  function reveal() {
    main.classList.add('active');
    other.classList.remove('active');
    doc.querySelector('.filters').before(sub);
    payment.replaceWith(toolbar);
    events.loaded = true;
  }
  wrap(main, () => {
    if (mode === 'ignored') return;
    if (mode !== 'slow') return reveal();
    // Delayed feedback, followed by sustained loading beyond the
    // no-response cutoff. mk runs the page clock ten times faster.
    w.setTimeout(() => {
      const mask = doc.createElement('div');
      mask.className = 'el-loading-mask';
      doc.querySelector('.el-table').append(mask);
      w.setTimeout(() => {
        mask.remove();
        reveal();
      }, 25000);
    }, 550);
  });
  return events;
}

async function run(mode) {
  const t = await mk({unapplied: 2, applying: 3, ready: 1, delay: 320});
  try {
    const ev = startOnPayments(t, mode);
    const time = t.w.Date.now();
    t.$('preview').click();
    await t.finish(mode === 'slow' ? 8500 : 4000);
    const elapsed = t.w.Date.now() - time;
    assert.equal(ev.payment, 0, '预检不可点击付款申请');
    assert.equal(t.s.selected.size, 0, '预检不可勾选订单');
    assert.ok(t.s.calls.every(c => [...stages,'搜索'].includes(c.action)), t.log());
    assert.deepEqual(ev.duringMask, [], '加载遮罩未消失就又点了标签');
    if (mode === 'ignored') {
      assert.ok(ev.clicks.includes('待采购'), '未实际点击内层标签');
      assert.equal(t.$('status').className, 'bad', t.log());
      assert.match(t.$('status').textContent, /待采购/);
      assert.ok(t.$('run').disabled, '切换失败后不能启用正式提交');
      assert.ok(elapsed < 20000, '无响应应在 20 秒内提示，实耗 '+elapsed+' ms');
      assert.equal(ev.loaded, false);
      return;
    }
    assert.equal(t.$('status').className, 'ok', t.log());
    assert.equal(ev.loaded, true);
    assert.deepEqual(ev.clicks, ['待采购', ...stages], '必须准确点击各内层文字一次');
    assert.equal(t.s.current, stages.at(-1));
    assert.deepEqual(stages.map((_, i) => t.$('n'+i).textContent), ['2','3','1']);
    assert.equal(t.$('run').disabled, false, t.log());
    if (mode === 'slow') assert.ok(elapsed >= 25000, '必须等到加载完成');
  } finally { t.close(); }
}

test('从付款页切入待采购，主标签和每个子标签只有内层文字可点击', () => run('normal'));
test('主标签点击无效且没有加载反馈，尽快提示待采购切换失败', () => run('ignored'));
test('点击后稍晚出现加载遮罩，超过无响应阈值仍能等到分类完成', () => run('slow'));
