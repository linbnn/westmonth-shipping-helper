'use strict';

// Offline only. Reproduce a partially completed purchase in a virtual table.
const test = require('node:test');
const assert = require('node:assert/strict');
const {app} = require('./src.cjs');
const {mk, target, wait} = require('./try.cjs');

const key = 'wm-ship-helper-2026-pending';
const marker = JSON.stringify({action:'提交订单', count:2, time:'2024/01/31 09:04:00'});
// jsdom-generated clicks are never trusted. Probe the app's input guard directly
// as well, so these tests exercise the branch used by a manual pointer click.
function installWithInputProbe() {
  const addEvent = document.addEventListener;
  const guards = [];
  document.addEventListener = function(type,handler,options) {
    if (type==='pointerdown' && (options===true || options?.capture)) guards.push(handler);
    return addEvent.call(this,type,handler,options);
  };
  installAssistant(false);
  document.addEventListener = addEvent;
  window.manualInput = target => {
    const path=[];
    for(let node=target;node;node=node.parentNode) path.push(node);
    path.push(window);
    const [clientX,clientY]=target.matches('canvas')?[245,420]:[60,20];
    const e={target,type:'pointerdown',isTrusted:true,button:0,isPrimary:true,clientX,clientY,composedPath:()=>path};
    for(const guard of guards) guard.call(document,e);
  };
}
const js = 'localStorage.setItem('+JSON.stringify(key)+','+JSON.stringify(marker)+');\n'+app+'\n('+installWithInputProbe+')();';
const stages = ['未申请运单号','运单号申请中','待提交采购'];

async function exercise({confirm=false, stopAt='', repeats=1}) {
  const t = await mk({unapplied:0, ready:2, start:stages[2], delay:210}, true, target, js);
  const {s,w,$} = t, d = w.document;
  const pause = ms => new Promise(resolve => w.setTimeout(resolve,ms));
  const pending = () => w.localStorage.getItem(key);
  const header = d.querySelector('thead input');
  const sheet = d.createElement('section');
  sheet.className = 'el-drawer rtl';
  sheet.setAttribute('role','dialog');
  sheet.setAttribute('aria-label','发起采购');
  sheet.innerHTML =
    '<header class="el-drawer__header">发起采购<button aria-label="关闭"></button></header>'+
    '<section class="el-drawer__body"><div class="el-steps"><span>1 提交订单</span><span>2 确认订单</span></div>'+
    '<div>订单信息 采购商品 收货信息</div>'+
    (confirm?'':'<button>批量删除</button>'+'<div><button>删除</button><button>添加</button><button>−</button><button>+</button></div>'.repeat(2))+
    '</section>'+
    '<footer class="el-drawer__footer">'+
    (confirm?'<span>订单数：2</span><span>商品采购总数：3</span><span>订单金额总计：20.00</span>'+
        '<button>确认订单</button><button>返回上一步</button>':'<button>提交订单</button>')+
    '<button>取消</button></footer>';
  const unexpected=[], actionMarkers=[];
  sheet.addEventListener('click',e=>unexpected.push(e.target.textContent),true);
  const assertProtected = () => {
    assert.equal(pending(),marker,'完成核查前必须保留旧记录。'+t.log());
    assert.equal($('run').disabled,true);
    assert.deepEqual(unexpected,[],'助手不能点击采购窗口，包括返回、关闭或取消');
    assert.deepEqual(s.calls,[],'人工解除阻碍前不能调用任何 ERP 操作或查询。'+t.log());
    assert.equal(s.selected.size,2,'须保持原有两单的勾选状态');
    assert.ok(header.checked);
  };
  const stop = async () => {
    assert.equal($('stop').disabled,false,t.log());
    $('stop').click();
    for(let i=0;i<150 && $('dismiss').disabled;i++) await wait(20);
    assert.equal($('dismiss').disabled,false,t.log());
    assert.equal($('clear').hidden,false,t.log());
    assertProtected();
  };
  try {
    header.click(); // Existing ERP selection, before the helper is activated.
    s.calls.length=0;
    d.body.append(sheet);
    d.querySelector('#app').addEventListener('click',e=>{
      if (e.target!==header) actionMarkers.push(pending());
    },true);
    assertProtected();
    for(let i=0;i<repeats;i++) $('clear').click();
    await pause(1000);
    assert.ok(sheet.isConnected,'助手不能擅自关闭发起采购窗口');
    assertProtected();
    if (stopAt==='sheet') await stop();
    w.manualInput(sheet.querySelector('footer button:last-child'));
    sheet.remove(); // User handles the drawer, selection persists.
    await pause(1000);
    assertProtected();
    if (stopAt==='selection') await stop();
    w.manualInput(d.querySelector('canvas'));
    header.click(); // User manually unticks the two old rows.
    assert.deepEqual(s.calls.map(c=>c.action),['取消全选']);
    s.calls.length=0;
    assert.equal(s.selected.size,0);
    if (stopAt) {
      await pause(2000);
      assert.equal(pending(),marker);
      assert.equal($('run').disabled,true);
      assert.deepEqual(s.calls,[],'停止后解除阻碍也不能启动任何查询');
    } else {
      await t.finish(8500);
      assert.equal($('status').className,'ok',t.log());
      assert.deepEqual(s.calls.map(c=>c.action),stages,'一次请求只允许核对三类各一次。'+t.log());
      assert.deepEqual(actionMarkers,[marker,marker,marker],'三类查询完成前不得解除保护');
      assert.deepEqual(stages.map((_,i)=>$('n'+i).textContent),['0','0','2']);
      assert.equal(pending(),null);
      assert.equal($('clear').hidden,true);
      assert.equal($('run').disabled,false);
    }
    assert.deepEqual(unexpected,[]);
    assert.equal(s.selected.size,0);
    assert.equal(s.lists['已采购'].length,0);
    assert.equal(s.lists[stages[2]].length,2);
  } finally {
    t.close();
  }
}

test('发起采购第 1 步，点一次恢复，人工关闭并取消勾选后自动只读预检',()=>exercise({}));
test('发起采购第 2 步不点击确认或返回，恢复按钮连点只预检一次',()=>exercise({confirm:true,repeats:6}));
test('等待用户关闭采购窗口时点停止，保留保护且不再查询',()=>exercise({confirm:true,stopAt:'sheet'}));
test('已关闭采购窗口但仍有勾选时点停止，保留保护且不再查询',()=>exercise({stopAt:'selection'}));
