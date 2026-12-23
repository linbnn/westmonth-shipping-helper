'use strict';

// Only a local jsdom fixture and the packaged extension. No live ERP connection.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mk,target,wait}=require('./try.cjs');
const {app,read}=require('./src.cjs');
const packed=read('../outputs/扩展版/assistant.js');
const versionPattern=/VERSION\s*=\s*['"](\d+\.\d+\.\d+)['"]/;
const current=packed.match(versionPattern)[1];
const id='wm-ship-helper-2026';
const pending=JSON.stringify({action:'提交订单',count:3,time:'2024/01/31 09:05:00'});

async function check({version='1.5.7',busy=false,replace=false,inert=false}) {
  const t=await mk({unapplied:0,ready:3,start:'待提交采购'},true,target,'');
  const {w,s}=t,d=w.document;
  try {
    const drawer=d.createElement('section');
    drawer.className='el-drawer';
    drawer.setAttribute('role','dialog');
    drawer.innerHTML='<h3>发起采购</h3><div>订单数：3　订单金额总计：30.00</div>'+
      '<button>确认订单</button><button>返回上一步</button><button>取消</button>';
    d.body.append(drawer);
    const original=drawer.outerHTML;
    const action=drawer.querySelector('button');
    w.localStorage.setItem(id+'-pending',pending);
    w.eval('('+app.replace(versionPattern,"VERSION='"+version+"'")+')(false);');
    let old=d.getElementById(id);
    if (inert) {
      // A detached extension context can leave an inert shadow DOM on the tab.
      const shell=d.createElement('div');
      shell.id=id;
      shell.attachShadow({mode:'open'}).innerHTML=old.shadowRoot.innerHTML;
      old.replaceWith(shell);
      old=shell;
    }
    const ui=old.shadowRoot;
    const field=name=>ui.getElementById(name);
    assert.ok(field('name').textContent.endsWith(version));
    if (version===current && !inert) {
      assert.ok(field('body').hidden);
      field('fold').click();
      assert.equal(field('body').hidden,false);
    }
    if (busy) field('dismiss').disabled=true;
    const clicks=[];
    d.addEventListener('click',()=>clicks.push('document'),true);
    ui.addEventListener('click',()=>clicks.push('prior panel'),true);
    const before=[...s.selected];
    w.eval(packed);
    await wait(40);
    const shown=d.getElementById(id);
    assert.equal(d.querySelectorAll('#'+id).length,1);
    assert.equal(shown!==old,replace,'面板替换条件不符合预期');
    const active=name=>shown.shadowRoot.getElementById(name);
    assert.ok(active('name').textContent.endsWith(replace?current:version));
    if (version===current || replace) {
      assert.equal(active('body').hidden,true);
      assert.equal(active('fold').getAttribute('aria-expanded'),'false');
      assert.equal(active('fold').textContent,'展开');
      assert.ok(active('compactStart').disabled);
      assert.match(active('compactState').textContent,/核查.*展开/);
    }
    if (busy) assert.equal(active('dismiss').disabled,true);
    if (replace) {
      assert.equal(active('resume').hidden,false);
      assert.equal(active('run').disabled,true);
    }
    assert.equal(w.localStorage.getItem(id+'-pending'),pending);
    assert.ok(drawer.isConnected && drawer.querySelector('button')===action);
    assert.equal(drawer.outerHTML,original);
    assert.deepEqual(clicks,[]);
    assert.deepEqual(s.calls,[]);
    assert.deepEqual([...s.selected],before);
  } finally {t.close();}
}

test('已停止的 1.5.7 升级后保留采购窗口和中断记录，不点击任何按钮',()=>check({replace:true}));
test('旧版面板失去监听器也可原页升级',()=>check({replace:true,inert:true}));
test('重复点击工具栏只收起原面板，保留未核实记录',()=>check({version:current}));
test('旧版关闭按钮被禁用时不替换仍在运行的面板',()=>check({busy:true}));
test('已有更高版本时不得降级',()=>check({version:'1.50.0'}));
test('同版扩展重载后，接替没有事件响应的空闲面板',()=>check({version:current,inert:true,replace:true}));
