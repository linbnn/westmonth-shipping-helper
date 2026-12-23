'use strict';

// jsdom only, with the same synthetic order lifecycle and public state as fixture.cjs.
const setup = require('./fixture.cjs');
module.exports = function canvasFixture(window, opts = {}) {
  const s = setup(window, opts), d = window.document;
  const table = d.querySelector('table'), body = table.tBodies[0];
  const header = table.querySelector('thead input'), host = table.parentNode;
  table.hidden = true;
  table.style.display = 'none';
  const element = (tag, parent, x, y, w, h, text = '') => {
    const node = d.createElement(tag);
    node.textContent = text;
    node.getBoundingClientRect = () => new window.DOMRect(x, y, w, h);
    node.getClientRects = () => node.isConnected ? [node.getBoundingClientRect()] : [];
    Object.defineProperties(node, {clientWidth:{value:w}, clientHeight:{value:h}});
    parent.append(node);
    return node;
  };
  const area = [220, 400, 900, 520];
  const canvas = element('canvas', host, ...area);
  canvas.id = 'visactor_layer_2';
  const scale = opts.canvasScale || 1;
  canvas.width = 900 * scale;
  canvas.height = 520 * scale;
  const overlay = element('div', host, ...area);
  overlay.style.pointerEvents = 'none';
  const rowLayer = element('div', overlay, 220, 440, 900, 480);
  element('div', overlay, 286, 410, 58, 20, '系统单号');
  element('div', overlay, 490, 410, 50, 20, '店铺');
  element('div', overlay, 640, 410, 58, 20, '平台单号');
  window.innerWidth = 1440;
  window.innerHeight = 1000;
  d.elementFromPoint = (x, y) => x >= 220 && x < 1120 && y >= 400 && y < 920 ? canvas : null;
  d.elementsFromPoint = (x, y) => d.elementFromPoint(x, y) ? [canvas, host] : [];

  let first = 0;
  const rowInput = i => body.rows[first + i]?.cells[0]?.querySelector('input[type=checkbox]');
  const rowCenter = i => 90 + 100 * i + (opts.rowOffset || 0);
  function draw() {
    rowLayer.replaceChildren();
    if (header.disabled) {
      element('div', rowLayer, 550, 600, 110, 20, '暂无数据');
      return;
    }
    for (let i = 0; i < 5 && first + i < body.rows.length; i++) {
      const cells = body.rows[first + i].cells, y = 480 + 100 * i;
      const holder=element('div', rowLayer, 286, y, 145, 20);
      element('span', holder, 286, y, 145, 20, cells[1].textContent);
      if ((first+i)%3===0) element('span',holder,286,y+21,30,16,'COD');
      element('div', rowLayer, 490, y, 140, 20, cells[2].textContent);
      element('div', rowLayer, 640, y, 145, 20, cells[3].textContent);
      element('div', rowLayer, 820, y, 180, 20, cells[4].textContent);
    }
  }
  new window.MutationObserver(() => {first = 0; draw();}).observe(body, {childList:true});
  draw();
  canvas.addEventListener('wheel', e => {
    if (s.busy || !e.deltaY || opts.stuckScroll) return;
    const next = Math.max(0, Math.min(first + 3 * Math.sign(e.deltaY), body.rows.length - 5));
    if (next !== first) {first = next; draw();}
  });
  // One event per click, irrespective of pointerdown/mousedown sequences.
  canvas.addEventListener(opts.markEvent || 'click', e => {
    if (s.busy || opts.ignoreMark || Math.abs(e.clientX - 245) > 7) return;
    if (Math.abs(e.clientY - 420) <= 7) return header.click();
    if (!opts.ignoreRowMark) {
      for (let i = 0; i < 5; i++) {
        if (Math.abs(e.clientY - area[1] - rowCenter(i)) <= 7) return rowInput(i)?.click();
      }
    }
  });
  const context = {
    canvas,
    getImageData(left, top, width, height) {
      if (opts.tainted) throw new window.DOMException('Canvas blocked', 'SecurityError');
      const data = new Uint8ClampedArray(width * height * 4);
      const bg = [247, 248, 250, 255], white = [255, 255, 255, 255];
      const border = [220, 223, 230, 255], blue = [24, 144, 255, 255];
      const interior = 7 - Math.max(1, 1 / scale); // Keep at least one device pixel of rim.
      const marks = [{y:20, input:header}];
      if (!opts.hideRowMarks && (top + height) / scale > rowCenter(0) - 7) {
        for (let i = 0; i < 5; i++) {
          const input = rowInput(i);
          if (input) marks.push({y:rowCenter(i), input});
        }
      }
      const lines = Array.from({length:height}, (_, y) => {
        const at = (top + y + 0.5) / scale;
        const mark = marks.find(m => Math.abs(at - m.y) < 7);
        return mark ? {input:mark.input, v:at - mark.y} : {};
      });
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const u = (left + x + 0.5) / scale - 25, {input,v} = lines[y];
        const edge = Math.max(Math.abs(u), Math.abs(v));
        let color = bg;
        if (input && !input.disabled && edge < 7) {
          if (input.indeterminate) color = Math.abs(u) < 4 && Math.abs(v) < 1 ? white : blue;
          else if (input.checked) {
            const tick = u >= -4 && u <= 4.5 && Math.abs(v - (2.5 - Math.abs(u + 1.5))) < 1;
            color = tick ? white : blue;
          } else color = edge < interior ? white : border;
        }
        data.set(color, 4 * (y * width + x));
      }
      return {width, height, data};
    }
  };
  canvas.getContext = name => name === '2d' ? context : null;
  return s;
};
