'use strict';

// Run with node work/pager-cases.cjs. Only the offline preview button is used.
const assert = require('node:assert/strict');
const test = require('node:test');
const {mk} = require('./try.cjs');
const stages = ['未申请运单号', '运单号申请中', '待提交采购'];

function outsideTotal(t, mode) {
  const d = t.w.document;
  const pager = d.querySelector('.el-pagination');
  // The fixture updates this node on refresh. Leave it connected but hidden
  // outside the footer, and mirror only its visible text in the real layout.
  const source = pager.querySelector('.el-pagination__total');
  source.hidden = true;
  d.body.append(source);
  const footer = d.createElement('footer');
  pager.before(footer);
  const total = mode === 'raw' ? d.createTextNode('') : d.createElement('span');
  footer.append(total, pager);
  if (mode === 'conflict') {
    const conflicting = d.createElement('span');
    conflicting.textContent = '共 17 条';
    total.before(conflicting);
  }
  const draw = () => {
    const count = source.textContent.match(/\d+/)[0];
    if (mode === 'nested') {
      total.innerHTML = '<span>共</span>&nbsp;<b><em>' + count + '</em></b>\u200b<span> 条</span>';
    } else total.textContent = '共 ' + count + ' 条';
  };
  draw();
  const observer = new t.w.MutationObserver(draw);
  observer.observe(source, {childList:true, characterData:true, subtree:true});
  assert.ok(!pager.querySelector('.el-pagination__total'));
  assert.doesNotMatch(pager.textContent, /共/);
  return observer;
}

async function check(mode, counts = [6, 0, 0], pageSize = 200) {
  const [unapplied, applying, ready] = counts;
  const t = await mk({unapplied, applying, ready, pageSize, delay:250}, true);
  const observer = outsideTotal(t, mode);
  try {
    await t.go('preview');
    assert.equal(t.s.selected.size, 0);
    assert.equal(t.s.lists['已采购'].length, 0);
    assert.ok(t.s.calls.every(c => [...stages, '搜索'].includes(c.action)), t.log());
    if (mode === 'conflict') {
      assert.equal(t.$('status').className, 'bad', t.log());
      assert.equal(t.$('run').disabled, true, t.log());
      return;
    }
    assert.equal(t.$('status').className, 'ok', t.log());
    assert.deepEqual(stages.map((s, i) => t.$('n' + i).textContent), counts.map(String), t.log());
    const all = counts.reduce((sum, n) => sum + n, 0);
    assert.match(t.log(), new RegExp(all + ' 个不同的系统单号'));
  } finally {
    observer.disconnect();
    t.close();
  }
}

test('总数在分页栏同级的独立标签里，画布首屏五单，预检需读齐六单', () => check('span'));
test('总数是分页栏前的裸文本节点，每页 200 条', () => check('raw'));
test('分页栏外嵌套总数随筛选、换页、空列表更新', () => check('nested', [3, 0, 2], 2));
test('同一页脚存在两个相互冲突的可见总数，拒绝继续', () => check('conflict'));
