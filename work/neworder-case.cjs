'use strict';

// Local synthetic ERP only. Run with node --test work/neworder-case.cjs.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mk} = require('./try.cjs');
const A = '未申请运单号', B = '运单号申请中', C = '待提交采购';
const incoming = '990000000000999999';

// Once the synthetic ERP moves the submitted orders, populate the old stage
// before the next poll. This makes its total nonzero throughout verification.
async function exercise({stage, action, options, canvas, onArrival, verify}) {
  const t = await mk(options, canvas);
  const {s, w, $} = t;
  const originals = [...s.lists[stage]];
  const events = name => s.calls.filter(c => c.action === name);
  const once = (name, expected) => {
    const calls = events(name);
    assert.equal(calls.length, 1, name + ' 应仅触发一次。' + t.log());
    assert.deepEqual([...calls[0].ids].sort(), [...expected].sort(), name);
  };
  let injected = false, queries = 0;
  const observer = new w.MutationObserver(() => {
    if (injected || s.current !== stage || s.busy || s.lists[stage].length ||
        s.calls.at(-1)?.action !== action) return;
    injected = true;
    observer.disconnect();
    onArrival?.(s);
    s.lists[stage].push(incoming);
    s.refresh();
  });
  try {
    await t.go('preview');
    assert.equal($('run').disabled, false, t.log());
    assert.equal(events('全选').length, 0);
    observer.observe(w.document.querySelector('tbody'), {childList:true});
    // Cut an old-version refresh loop short so the regression fails promptly.
    w.document.querySelector('.filters').addEventListener('click', e => {
      if (injected && s.current === stage && e.target.closest('button')?.textContent === '搜索') {
        if (++queries > 6) $('stop').click();
      }
    }, true);
    await t.go('run');
    assert.ok(injected, '未复现新单到达。' + t.log());
    assert.ok(queries <= 6, '新单到达后仍在反复查询“' + stage + '”。' + t.log());
    assert.deepEqual(s.lists[stage], [incoming], '新单必须留在原分类');
    assert.ok(!s.calls.some(c => c.ids.includes(incoming)), '新单不允许被勾选或处理');
    assert.deepEqual([...s.lists['已采购']].sort(), [...originals].sort());
    for (const label of ['批量采购', '提交订单', '确认订单']) once(label, originals);
    verify({t, originals, queries, once});
  } finally {
    observer.disconnect();
    t.close();
  }
}

test('画布 13 单申请后变成 1 新单、5 申请中、8 待提交，仅完成原有 13 单', () =>
  exercise({
    stage:A, action:'确定', canvas:true, options:{unapplied:13},
    onArrival(s) { s.lists[C].push(...s.lists[B].splice(5)); },
    verify({t, originals, queries, once}) {
      once('批量申请运单号', originals);
      once('确定', originals);
      once('下载平台面单', originals.slice(0,5));
      assert.ok(queries <= 2, '原单都已移出，仍在重复刷新未申请列表');
      assert.equal(t.$('status').className, 'ok', t.log());
      assert.equal(t.w.localStorage.length, 0);
    },
  }));

for (const silent of [false, true]) {
  test('确认采购后仅剩新单，' + (silent ? '无回执仍需拦截' : '收到成功回执后完成'), () =>
    exercise({
      stage:C, action:'确认订单', canvas:false,
      options:{unapplied:0, ready:3, fail:silent ? 'silent' : ''},
      verify({t, queries}) {
        if (!silent) assert.ok(queries <= 2, '反复刷新待提交采购。' + t.log());
        if (silent) {
          assert.equal(t.$('status').className, 'bad', t.log());
          assert.match(t.$('status').textContent, /成功提示|回执|成功反馈/);
          assert.equal(t.$('run').disabled, true);
          assert.equal(t.$('clear').hidden, false);
          assert.ok(t.w.localStorage.length > 0, '无回执须保留中断标记');
        } else {
          assert.equal(t.$('status').className, 'ok', t.log());
          assert.equal(t.w.localStorage.length, 0);
        }
      },
    }));
}
