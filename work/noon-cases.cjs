'use strict';

// Offline DOM regressions. Run with node work/noon-cases.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const {mk} = require('./try.cjs');

const stages = ['未申请运单号', '运单号申请中', '待提交采购'];

function startOnAll(doc, change) {
  const main = doc.querySelector('.status-list .status-item');
  const sub = doc.querySelector('.sub-status-list');
  const filters = doc.querySelector('.filters');
  const all = doc.createElement('div');
  all.className = 'status-item active';
  all.innerHTML = '<span>全部</span>';
  main.before(all);
  main.classList.remove('active');
  sub.remove();

  // The All tab alone renders this empty Element Plus combobox.
  const extra = doc.createElement('div');
  extra.className = 'el-select';
  extra.innerHTML = `
    <div class="el-select__wrapper"><div class="el-select__selection">
      <div class="el-select__selected-item el-select__input-wrapper">
        <input class="el-select__input" role="combobox" value="">
      </div>
      <div class="el-select__selected-item el-select__placeholder"><span>订单状态</span></div>
    </div></div>`;
  filters.querySelector('.el-select').after(extra);

  const onClick = main.onclick;
  main.onclick = function (event) {
    all.classList.remove('active');
    main.classList.add('active');
    extra.remove();
    filters.before(sub);
    if (change) filters.querySelector('input[placeholder="' + change.field + '"]').value = change.value;
    onClick.call(this, event);
  };
  return extra;
}

async function check(change) {
  const t = await mk({unapplied: 2, applying: 3, ready: 1, delay: 320});
  try {
    const extra = startOnAll(t.w.document, change);
    await t.go('preview');
    const actions = t.s.calls.map(c => c.action);
    assert.equal(extra.isConnected, false, '应从全部切到待采购');
    assert.equal(t.s.selected.size, 0, '预检不可勾选订单');
    assert.ok(actions.every(action => ['待采购', ...stages, '搜索'].includes(action)),
      '预检不得执行批量操作或勾选订单 ' + actions.join('、'));
    if (change) {
      assert.deepEqual(actions, ['待采购'], '发现条件变动时应立即停止');
      assert.equal(t.$('status').className, 'bad', t.log());
      assert.match(t.$('status').textContent, /筛选.*变/);
      assert.equal(t.$('run').disabled, true, '不能启动正式处理');
    } else {
      assert.equal(t.$('status').className, 'ok', t.log());
      assert.deepEqual(actions.filter(a => a !== '搜索'), ['待采购', ...stages]);
      assert.deepEqual(stages.map((_, i) => t.$('n' + i).textContent), ['2', '3', '1']);
      assert.equal(t.$('run').disabled, false, t.log());
    }
  } finally {
    t.close();
  }
}

test('全部切入待采购后空的订单状态占位消失，仍能预检三类订单', () => check());
for (const change of [
  {field: '店铺', value: '另一家演示店铺'},
  {field: '开始时间', value: '2024-01-02 00:00:00'},
  {field: '结束时间', value: '2024-01-30 23:59:59'},
]) {
  test('全部切入待采购时' + change.field + '发生实质变化，预检立即停止', () => check(change));
}
