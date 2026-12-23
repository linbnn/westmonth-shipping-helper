'use strict';

// Local, synthetic ERP only. Run with node --test work/drawer-cases.cjs.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mk} = require('./try.cjs');
const A = '未申请运单号', B = '运单号申请中', C = '待提交采购';

// The two step labels in this drawer are plain text, not order actions.
// Move the fixture's real confirm button into the footer to keep its order
// transition and success receipt identical in every test.
function renderDrawer(w, drawer, variant) {
  const d = w.document;
  const confirm = [...drawer.querySelectorAll('button')].find(b => b.textContent === '确认订单');
  const count = variant === 'wrong-count' ? 11 : 12;
  drawer.className = 'el-drawer rtl';
  drawer.setAttribute('aria-label', '发起采购');
  drawer.innerHTML = '<header class="el-drawer__header">发起采购</header>' +
    '<section class="el-drawer__body">' +
    '<div class="el-steps"><span>1</span><span>提交订单</span><span>2</span><span>确认订单</span></div>' +
    '<div>订单信息　采购商品　价格/数量　发货区域/库存　收货信息　配送方式</div>' +
    '<div>平台单号：990999000000001</div></section>' +
    '<footer class="el-drawer__footer"><span>订单数：</span><b>' + count + '</b>' +
    '<span>商品采购总数：</span><b>13</b><span>运费总计：0.00</span><span>订单金额总计：130.00</span>' +
    '<button>返回上一步</button><button>取消</button></footer>';
  drawer.querySelector('button').before(confirm);
  const box = (el, x, y, width, height) => {
    el.getBoundingClientRect = () => new w.DOMRect(x, y, width, height);
    el.getClientRects = () => el.isConnected ? [el.getBoundingClientRect()] : [];
  };
  box(drawer, 50, 0, 940, 740);
  box(confirm, 450, 685, 85, 30);
  const originalHit = d.elementFromPoint?.bind(d);
  d.elementFromPoint = (x, y) => {
    if (confirm.isConnected && x >= 450 && x < 535 && y >= 685 && y < 715) return confirm;
    if (drawer.isConnected && x >= 50 && x < 990 && y >= 0 && y < 740) return drawer;
    return originalHit?.(x, y) || null;
  };
  confirm.addEventListener('click', () => {
    if (originalHit) d.elementFromPoint = originalHit;
    else delete d.elementFromPoint;
  }, {once:true});
  if (variant === 'settle' || variant === 'covered') {
    const stableHit=d.elementFromPoint;
    const countLabel=drawer.querySelector('footer b');
    if (variant === 'settle') {
      countLabel.textContent='0';
      w.setTimeout(()=>{countLabel.textContent='12';},2300);
      w.setTimeout(()=>{d.elementFromPoint=stableHit;},4000);
    }
    d.elementFromPoint=()=>d.getElementById('wm-ship-helper-2026');
    return;
  }
  if (variant === 'wrong-count') return;
  if (variant === 'payment') {
    drawer.querySelector('footer').insertAdjacentHTML('beforeend', '<button>确认付款</button>');
    return;
  }
  const extra = d.createElement('div');
  extra.setAttribute('role', 'dialog');
  extra.className = 'el-dialog';
  drawer.before(extra);
  if (variant === 'zero') box(extra, 0, 0, 0, 0);
  if (variant === 'previous') {
    extra.className = 'el-drawer';
    extra.setAttribute('aria-label','发起采购');
    extra.innerHTML = '<header>发起采购</header><span>订单数：12</span><button disabled>提交订单</button>';
  }
  if (variant === 'unrelated') extra.innerHTML = '<h2>配送方式</h2><button>保存设置</button>';
  if (variant === 'dangerous-previous')
    extra.innerHTML = '<h2>发起采购</h2><button disabled>提交订单</button><button>立即支付</button>';
  if (variant === 'duplicate') extra.innerHTML = '<h2>发起采购</h2><span>订单数：12</span><button>确认订单</button>';
}

async function scenario(variant, allowed, split = false) {
  const t = await mk(split ? {unapplied:1, applying:2, ready:11} : {unapplied:0, ready:12});
  const {s,w,$} = t;
  const d = w.document, lists = s.lists;
  const actions = name => s.calls.filter(c => c.action === name);
  const initial = [...lists[A], ...lists[B], ...lists[C]];
  const delayed = [...lists[B]];
  let applied = false, downloaded = false, released = false;
  let atConfirm;
  const attempted = [];
  d.addEventListener('click', event => {
    const b = event.target.closest('button');
    if (b && b.closest('.el-overlay') && /确认订单|确认付款|立即支付|保存设置/.test(b.textContent))
      attempted.push(b.textContent);
  }, true);
  const watch = new w.MutationObserver(() => {
    // Reproduce 1/2/11 at preflight and 0/2/12 at the first confirmation.
    // The two remaining orders finish processing after the first batch.
    if (split && !s.busy) {
      if (!applied && actions('确定').length && !lists[A].length) {
        applied = true;
        lists[C].push(lists[B].pop());
        s.refresh();
      }
      if (!downloaded && actions('下载平台面单').length && !lists[B].length) {
        downloaded = true;
        lists[C] = lists[C].filter(id => !delayed.includes(id));
        lists[B].push(...delayed);
        s.refresh();
      }
      if (!released && lists['已采购'].length === 12) {
        released = true;
        lists[C].push(...lists[B].splice(0));
        s.refresh();
      }
    }
    const dialog = d.querySelector('.el-dialog[aria-label="确认订单"]');
    if (!dialog || atConfirm) return;
    atConfirm = [lists[A].length, lists[B].length, lists[C].length];
    renderDrawer(w, dialog, variant);
  });
  try {
    await t.go('preview');
    assert.equal($('run').disabled, false, t.log());
    assert.equal(actions('全选').length, 0);
    if (split) assert.deepEqual([0,1,2].map(i => $('n' + i).textContent), ['1','2','11']);
    watch.observe(d.body, {childList:true, subtree:true});
    await t.go('run');
    assert.deepEqual(atConfirm, [0,split ? 2 : 0,12], t.log());
    assert.equal(actions('提交订单')[0].ids.length, 12);
    if (allowed) {
      if (variant==='settle') {
        assert.match(t.log(),/订单数暂为 0/);
        assert.match(t.log(),/拖开/);
      }
      assert.deepEqual(attempted, split ? ['确认订单','确认订单'] : ['确认订单'], t.log());
      assert.deepEqual(actions('确认订单').map(c => c.ids.length), split ? [12,2] : [12]);
      assert.deepEqual([...lists['已采购']].sort(), [...initial].sort());
      assert.equal($('status').className, 'ok', t.log());
      assert.equal(w.localStorage.length, 0);
    } else {
      assert.deepEqual(attempted, [], t.log());
      assert.equal(actions('提交订单').length, 1);
      assert.equal(actions('确认订单').length, 0);
      assert.equal(lists['已采购'].length, 0);
      assert.equal($('status').className, 'bad', t.log());
      assert.equal($('run').disabled, true);
      assert.equal($('clear').hidden, false);
      assert.ok(w.localStorage.length > 0, '停在确认前应保留中断记录');
    }
  } finally {
    watch.disconnect();
    t.close();
  }
}

test('1/2/11 进入 0/2/12，空尺寸占位不干扰 12 单确认，晚到的 2 单单独确认', () => scenario('zero', true, true));
test('空对话框占位和步骤文字不算额外确认，12 单、13 件只确认一次', () => scenario('empty', true));
test('上一步采购抽屉提交按钮已禁用，只点击当前确认', () => scenario('previous', true));
test('存在无关设置弹窗时拦截', () => scenario('unrelated', false));
test('页脚订单数与预检不符时拦截', () => scenario('wrong-count', false));
test('同一抽屉出现确认付款时拦截', () => scenario('payment', false));
test('其他抽屉即使有提交订单字样也不能忽略支付风险', () => scenario('dangerous-previous', false));
test('两个确认订单按钮均不点击', () => scenario('duplicate', false));
test('采购汇总先显示 0，按钮被短暂遮挡，全部稳定后才确认一次', () => scenario('settle', true));
test('确认按钮持续被挡，停止且保留中断标记', () => scenario('covered', false));
