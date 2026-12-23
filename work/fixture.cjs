'use strict';

// Local fixture only. No network requests, real customer records or browser dependencies.
module.exports = function setup(window, options = {}) {
  const d = window.document;
  const {unapplied = 2, applying = 0, ready = 0, delay = 25, pageSize = 200,
    start = '全部', fail = '', geometry = true} = options;
  const NEW = '未申请运单号', WAIT = '运单号申请中', READY = '待提交采购';
  let seq = 0;
  const orders = n => Array.isArray(n) ? n.map(String) :
    Array.from({length: n}, () => '990000000000' + String(++seq).padStart(6, '0'));
  const lists = {
    [NEW]: orders(unapplied), [WAIT]: orders(applying),
    '运单号申请失败': orders(options.failed || 0), [READY]: orders(ready),
    '采购失败': orders(options.rejected || 0), '已采购': []
  };
  const stages = [NEW, WAIT, '运单号申请失败', READY, '采购失败'];
  const all = () => stages.flatMap(key => lists[key]);
  const platform = new Map(all().map((id, i) => [id, '980000000000' + String(i + 1).padStart(6, '0')]));
  const calls = [], selected = new Set();
  let current = start, busy = false, page = 1;
  const record = (action, ids = [...selected]) => calls.push({action, ids: [...ids]});
  const content = (parent, tag, text = '', cls = '') => {
    const node = d.createElement(tag);
    node.className = cls;
    node.textContent = text;
    parent.append(node);
    return node;
  };
  const button = (parent, label, handler) => {
    const node = content(parent, 'button', '', 'el-button el-button--primary');
    node.type = 'button';
    content(node, 'span', label);
    node.onclick = handler;
    return node;
  };
  d.body.innerHTML = `
    <main id="app">
      <nav>客户后台　订单管理</nav>
      <section class="status-list"><span>订单状态：</span></section>
      <section class="sub-status-list"></section>
      <section class="filters">
        <span>销售平台：</span><span class="active">全部</span> <span>Tiktok</span>
        <div class="el-select"><input placeholder="店铺" readonly value="演示店铺"></div>
        <span>下单时间</span>
        <input placeholder="开始时间" value="2024-01-01 00:00:00"> 至
        <input placeholder="结束时间" value="2024-01-31 23:59:59">
        <span>系统单号</span><input placeholder="双击或回车可批量搜索">
      </section>
      <div class="toolbar"></div><div class="selection"></div>
      <div class="el-table">
        <table>
          <thead><tr>
            <th><label class="el-checkbox"><input type="checkbox" aria-label="全选"></label></th>
            <th>系统单号</th><th>店铺</th><th>平台单号</th><th>物流信息</th><th>采购状态</th>
          </tr></thead>
          <tbody></tbody>
        </table>
      </div>
      <div class="el-pagination">
        <span class="el-pagination__total"></span><span class="el-pagination__sizes"></span>
        <button class="btn-prev" disabled aria-label="上一页">‹</button>
        <ul class="el-pager"><li class="number is-active" aria-current="page">1</li></ul>
        <button class="btn-next" aria-label="下一页">›</button>
        <span>前往</span><input type="number" value="1"><span>页</span>
      </div>
    </main>`;
  const $ = selector => d.querySelector(selector);
  // jsdom has no layout engine. Leave Chromium and caller-provided layout mocks intact.
  if (geometry && /jsdom/i.test(window.navigator.userAgent) && !d.body.getClientRects().length) {
    const proto = window.HTMLElement.prototype;
    const visible = node => {
      if (!node.isConnected) return false;
      for (let p = node; p; p = p.parentElement) {
        if (p.hidden || p.style.display === 'none' || p.style.visibility === 'hidden') return false;
      }
      return true;
    };
    const rect = node => visible(node) ? new window.DOMRect(10, 10, 105, 26) : new window.DOMRect();
    proto.getBoundingClientRect = function() {return rect(this);};
    proto.getClientRects = function() {return visible(this) ? [rect(this)] : [];};
    for (const key of ['offsetWidth', 'offsetHeight', 'offsetParent']) {
      Object.defineProperty(proto, key, {configurable: true, get() {
        if (key === 'offsetParent') return visible(this) ? this.parentElement : null;
        return rect(this)[key === 'offsetWidth' ? 'width' : 'height'];
      }});
    }
    if (!proto.scrollIntoView) proto.scrollIntoView = () => {};
  }
  const header = $('thead input');
  const counters = new Map();
  function tab(selector, name, onClick) {
    const group = content($(selector), 'div', '', 'status-item');
    content(group, 'span', name);
    const count = content(group, 'span', '', 'count');
    if (onClick) group.onclick = onClick;
    return {group, count};
  }
  const main = tab('.status-list', '待采购', () => switchTo('全部', '待采购'));
  main.group.classList.add('active');
  const purchased = tab('.status-list', '已采购');
  for (const name of ['全部', ...stages]) {
    counters.set(name, tab('.sub-status-list', name, () => switchTo(name)));
  }
  function load(done) {
    if (busy) return;
    busy = true;
    const mask = content($('.el-table'), 'div', '加载中', 'el-loading-mask');
    if (fail === 'hang') return;
    window.setTimeout(() => {mask.remove(); busy = false; done();}, delay);
  }
  function switchTo(name, action = name) {
    record(action);
    if (busy) return;
    load(() => {current = name; page=1; refresh();});
  }
  function sync() {
    const rows = [...d.querySelectorAll('tbody input[type=checkbox]')];
    for (const input of rows) {
      input.checked = selected.has(input.value);
      input.closest('label').classList.toggle('is-checked', input.checked);
    }
    header.checked = rows.length > 0 && rows.every(node => node.checked);
    header.indeterminate = !header.checked && selected.size > 0;
    header.closest('label').classList.toggle('is-checked', header.checked);
    header.disabled = !rows.length;
    $('.selection').textContent = '已选择 ' + selected.size + ' 条';
  }
  header.onchange = () => {
    selected.clear();
    if (header.checked) for (const input of d.querySelectorAll('tbody input')) selected.add(input.value);
    record(header.checked ? '全选' : '取消全选');
    sync();
  };
  function refresh() {
    selected.clear();
    main.count.textContent = all().length || '';
    purchased.count.textContent = lists['已采购'].length || '';
    for (const [name, {group, count}] of counters) {
      group.classList.toggle('active', current === name);
      count.textContent = (name === '全部' ? all() : lists[name]).length || '';
    }
    const ids = current === '全部' ? all() : lists[current];
    const body = $('tbody');
    body.replaceChildren();
    page=Math.min(page,Math.max(1,Math.ceil(ids.length/pageSize)));
    for (const id of ids.slice((page-1)*pageSize, page*pageSize)) {
      const row = content(body, 'tr', '', 'el-table__row');
      const label = content(content(row, 'td'), 'label', '', 'el-checkbox');
      const input = content(label, 'input');
      input.type = 'checkbox'; input.value = id;
      input.onchange = () => {
        if (input.checked) selected.add(id);
        else selected.delete(id);
        sync();
      };
      content(row, 'td', id);
      content(row, 'td', 'Tiktok/演示店铺');
      content(row, 'td', platform.get(id) || id);
      const stage = stages.find(s => lists[s].includes(id));
      content(row, 'td', '运单号：' + (stage === READY ? 'TEST-' + id : stage));
      content(row, 'td', '待采购');
    }
    if (!ids.length) content(content(body, 'tr'), 'td', '暂无数据', 'el-table__empty-text').colSpan = 6;
    $('.el-pagination__total').textContent = '共 ' + ids.length + ' 条';
    $('.el-pagination__sizes').textContent = pageSize + '条/页';
    $('.btn-next').disabled = ids.length <= page*pageSize;
    $('.btn-prev').disabled = page<=1;
    $('.el-pager li').textContent = page;
    $('.el-pagination input').value = page;
    sync();
  }
  $('.btn-next').onclick=()=>load(()=>{page++;refresh()});
  $('.btn-prev').onclick=()=>load(()=>{page--;refresh()});
  function message(text, error = false) {
    const node = content(d.body, 'div', text, 'el-message el-message--' + (error ? 'error' : 'success'));
    node.setAttribute('role', 'alert');
    window.setTimeout(() => node.remove(), 2000);
  }
  function modal(title, text, action, ids, next, box = false) {
    const overlay = content(d.body, 'div', '', 'el-overlay');
    const dialog = content(overlay, 'div', '', box ? 'el-message-box' : 'el-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-label', title);
    content(dialog, 'div', title, box ? 'el-message-box__title' : 'el-dialog__title');
    const body = content(dialog, 'div', text, box ? 'el-message-box__message' : 'el-dialog__body');
    if (action === '提交订单' || action === '确认订单') {
      for (const id of ids) content(body, 'div', '系统单号：' + id);
      content(body, 'div', '合计 ¥' + (ids.length * 10).toFixed(2));
    }
    const footer = content(dialog, 'div', '', box ? 'el-message-box__btns' : 'el-dialog__footer');
    if (action !== '关闭') button(footer, '取消', () => overlay.remove());
    button(footer, action, () => {record(action, ids); overlay.remove(); if (next) load(next);});
  }
  function move(ids, source, target) {
    lists[source] = lists[source].filter(id => !ids.includes(id));
    lists[target].push(...ids);
    refresh();
  }
  function run(action, source, actionFn) {
    button($('.toolbar'), action, () => {
      const ids = [...selected];
      record(action, ids);
      if (!ids.length || !ids.every(id => lists[source].includes(id))) return message('请选择有效订单', true);
      load(() => actionFn(ids));
    });
  }
  button($('.filters'), '搜索', () => switchTo(current, '搜索'));
  button($('.filters'), '重置', () => switchTo('全部', '重置'));
  run('下载平台面单', WAIT, ids => {
    if (fail !== 'download') move(ids, WAIT, READY);
    const result = fail === 'download' ? '下载失败，请稍后重试' : '下载成功，共 ' + ids.length + ' 条';
    modal('下载平台面单', result, '关闭', ids);
  });
  run('批量采购', READY, ids => {
    modal('批量采购', '已选 ' + ids.length + ' 笔订单', '提交订单', ids, () => {
      modal('确认订单', '确定提交采购订单吗？', '确认订单', ids, () => {
        if (fail === 'purchase') return message('采购失败', true);
        move(ids, READY, '已采购');
        if (fail!=='silent') message('采购订单提交成功');
      });
    });
  });
  run('批量申请运单号', NEW, ids => {
    modal('提示', '确定为选中的 ' + ids.length + ' 条订单批量申请运单号吗？', '确定', ids, () => {
      if (fail === 'apply') return message('申请运单号失败', true);
      move(ids, NEW, WAIT);
      message('申请运单号成功');
    }, true);
  });
  for (const name of ['批量重新申请运单号', '批量更新面单', '批量打回待审核', '批量作废']) {
    button($('.toolbar'), name, () => record(name));
  }
  refresh();
  return {lists, calls, selected, refresh, get current() {return current;}, get busy() {return busy;}};
};
