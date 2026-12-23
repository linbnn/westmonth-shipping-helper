'use strict';
const fs=require('fs'), assert=require('node:assert/strict'), vm=require('node:vm'),{JSDOM}=require('jsdom');
const read=f=>fs.readFileSync('outputs/'+f,'utf8');
const {mk,target}=require('./try.cjs');
(async()=>{
 let h=new JSDOM(read('开始使用.html'),{runScripts:'dangerously',url:'file:///dir/start.html'});
 const d=h.window.document;
 assert(!d.querySelector('[href^="javascript:"], [draggable=true]'));
 assert.equal(d.querySelector('#folder').value,require('path').resolve('outputs/扩展版'));
 assert.equal(d.querySelector('#manager').value,'edge://extensions/');
 d.querySelector('[data-copy="folder"]').click();
 assert.equal(d.activeElement,d.querySelector('#folder'));
 assert.equal(h.window.document.querySelector('.demo').getAttribute('href'),'离线演练.html');
 assert(!read('离线演练.html').includes('/* APP */'));
 assert(!read('离线演练.html').includes('/* FIXTURE */'));
 assert.equal(h.window.document.scripts.length,1);
 const prod=read('扩展版/assistant.js');
 assert(!/fetch\(|XMLHttpRequest|WebSocket|\beval\(/.test(prod));
 const manifest=JSON.parse(read('扩展版/manifest.json'));
 const site='https://erp.westmonth.com/*';
 assert.deepEqual(manifest.permissions,['scripting']);
 assert.deepEqual(manifest.host_permissions,[site]);
 assert.deepEqual(manifest.content_scripts,[{matches:[site],js:['assistant.js'],run_at:'document_idle',all_frames:false}]);
 let handler, injected=[];
 vm.runInNewContext(read('扩展版/action.js'),{URL,chrome:{action:{onClicked:{addListener:f=>handler=f},setTitle(){},setBadgeText(){}},scripting:{executeScript:async opts=>injected.push(opts.target.tabId)}}});
 await handler({id:1,url:'https://example.org/erp/home/order'});
 await handler({id:2,url:'https://erp.westmonth.com/erp/home/orderList'});
 await handler({id:4});
 await handler({id:3,url:target});
 assert.deepEqual(injected,[3]);
 const t=await mk({unapplied:2,applying:1,ready:1},true,target,prod);
 try{
 await t.go('preview');await t.go('run');assert.equal(t.s.lists['已采购'].length,4,t.log());console.log('Saved guide, copy fields, demo, exact-host restriction, extension and 4-order offline flow OK.')
 }finally{t.close();h.window.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
