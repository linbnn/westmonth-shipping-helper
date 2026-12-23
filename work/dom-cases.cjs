'use strict';

// Run with node work/dom-cases.cjs. Each case is an isolated jsdom document.
// We only press the preview control. No external website, browser or network.
const assert = require('node:assert/strict');
const test = require('node:test');
const {mk} = require('./try.cjs');
const stages = ['未申请运单号','运单号申请中','待提交采购'];

// Leave the fixture's original table and pager attached but hidden: its event
// handlers query them directly. Mirror the rendered view into two open roots.
function shadowView(t, useCanvas) {
  const d = t.w.document;
  const table = d.querySelector('table');
  const pager = d.querySelector('.el-pagination');
  const host = d.createElement('wm-order-list');
  pager.after(host);
  const outer = host.attachShadow({mode: 'open'});
  const innerHost = d.createElement('wm-order-grid');
  outer.append(innerHost);
  const inner = innerHost.attachShadow({mode: 'open'});
  const tablePart = d.createElement('section');
  tablePart.className = 'el-table';
  const pagePart = d.createElement('footer');
  inner.append(tablePart, pagePart);
  table.hidden = true;
  pager.hidden = true;
  if (useCanvas) {
    // Retain the original canvas event handlers and geometry, as well as the
    // fixture's mutation-based redraw of the position-aligned DOM data layer.
    const c = d.querySelector('canvas');
    tablePart.append(c, c.nextElementSibling);
  }
  const events = {next: 0};
  function draw() {
    if (!useCanvas) {
      const view = table.cloneNode(true);
      view.hidden = false;
      tablePart.replaceChildren(view);
    }
    const view = pager.cloneNode(true);
    view.hidden = false;
    view.querySelector('.btn-next').onclick = () => {
      events.next++;
      pager.querySelector('.btn-next').click();
    };
    pagePart.replaceChildren(view);
  }
  draw();
  const observer = new t.w.MutationObserver(draw);
  observer.observe(table.tBodies[0], {childList: true});
  return {events, close: () => observer.disconnect()};
}

// The live fixture re-renders the same counter on every tab/page switch.
// Substitute the displayed markup without touching the underlying count.
function pageText(t, mode) {
  const d = t.w.document;
  const counter = d.querySelector('.el-pagination__total');
  if (mode === 'aria') {
    counter.setAttribute('aria-hidden', 'true');
    assert.ok(counter.getBoundingClientRect().width > 0);
    return;
  }
  const display = d.createElement('div');
  display.className = 'custom-page-count';
  counter.before(display);
  counter.hidden = true;
  d.body.append(counter); // Only the custom representation remains inside the pager.
  const draw = () => {
    const n = counter.textContent.match(/\d+/)[0];
    display.innerHTML = '<span>共</span>&nbsp;<b><em>'+n+'</em></b>\u200b<span> 条</span>';
  };
  draw();
  const observer = new t.w.MutationObserver(draw);
  observer.observe(counter, {childList:true, characterData:true, subtree:true});
  return {close: () => observer.disconnect()};
}

async function preview(config) {
  const {counts = [3,2,1], canvas = false, pageSize = 200, mode} = config;
  const [unapplied, applying, ready] = counts;
  const t = await mk({unapplied, applying, ready, pageSize, delay: 250}, canvas);
  let view;
  try {
    if (mode === 'shadow') view = shadowView(t, canvas);
    else if (mode === 'overlay') {
      const overlay = t.w.document.querySelector('canvas').nextElementSibling;
      overlay.setAttribute('aria-hidden', 'true');
      assert.ok(overlay.getBoundingClientRect().width > 0);
    } else view = pageText(t,mode);
    t.$('preview').click();
    await t.finish(8500);
    assert.equal(t.s.selected.size, 0);
    assert.equal(t.s.lists['已采购'].length, 0);
    assert.equal(t.w.localStorage.length, 0);
    assert.ok(t.s.calls.every(c=>[...stages,'搜索'].includes(c.action)), t.log());
    assert.equal(t.$('status').className, 'ok', t.log());
    assert.deepEqual(stages.map((_,i)=>t.$('n'+i).textContent), counts.map(String), t.log());
    assert.equal(t.$('run').disabled, counts.every(n=>n===0), t.log());
    if (view?.events) {
      const moves = counts.reduce((sum,n)=>sum+Math.max(0, Math.ceil(n/pageSize)-1),0);
      assert.equal(view.events.next, moves, '必须读取每一页且不额外翻页');
    }
  } finally { view?.close(); t.close(); }
}

test('嵌套 open shadowRoot 内的订单表格和分页，跨页预检', () =>
  preview({mode:'shadow',pageSize:2}));
test('嵌套 open shadowRoot 内的订单画布、单号叠层和分页，虚拟滚动', () =>
  preview({mode:'shadow',canvas:true,counts:[0,8,1]}));
test('分页总数带 aria-hidden，但文字有布局且显示在屏幕上', () =>
  preview({mode:'aria',counts:[0,2,1]}));
test('自定义中文分页的共、数字、条分散在多级节点中', () =>
  preview({mode:'nested',counts:[2,0,3],pageSize:2}));
test('画布上有布局的系统单号叠层带 aria-hidden', () =>
  preview({mode:'overlay',canvas:true,counts:[1,0,2]}));
