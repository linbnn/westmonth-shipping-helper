'use strict';
const {mk,target}=require('./try.cjs');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const js=fs.readFileSync('outputs/扩展版/assistant.js','utf8');
(async()=>{
  const t=await mk({unapplied:0,ready:2}, false,target,js);
  const d=t.w.document;
  const watcher=new t.w.MutationObserver(()=>{
    const dialog=d.querySelector('[aria-label="确认订单"]');
    if (!dialog) return;
    watcher.disconnect();
    dialog.querySelector('.el-dialog__body').prepend('订单数：3');
  });
  try {
    await t.go('preview');
    watcher.observe(d.body,{childList:true,subtree:true});
    await t.go('run');
    const first=t.$('status').textContent;
    assert.match(first,/与本次选中的 2 单不符/);
    const allCalls=t.s.calls.length;
    for(let i=0;i<20;i++) await t.go('clear');
    assert.equal(t.$('log').children.length,80);
    assert.equal(t.s.calls.length,allCalls);
    assert.equal(t.s.calls.filter(c=>c.action==='确认订单').length,0);
    assert.equal(t.s.calls.filter(c=>c.action==='提交订单').length,1);
    let exported;
    t.w.URL.createObjectURL=blob=>{exported=blob;return 'blob:in-memory'};
    t.w.HTMLAnchorElement.prototype.click=()=>{};
    t.$('logs').click();
    const text=await new Promise((resolve,reject)=>{
      const reader=new t.w.FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=reject;
      reader.readAsText(exported);
    });
    assert.ok(text.includes(first));
    assert.ok(text.includes('已点击“提交订单”一次'));
    assert.ok(!text.includes('已点击“确认订单”'));
    assert.doesNotMatch(text,/\d{12,}/);
    console.log('OK 20 次失败重试后，打包版导出的记录仍保留首次异常和最后点击，未触发任何订单操作。');
  }finally {watcher.disconnect();t.close();}
})().catch(err=>{ console.error(err.message);process.exitCode=1; });
