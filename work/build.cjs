'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const {app,demo,read}=require('./src.cjs');
const out=path.join(__dirname,'..','outputs'),ext=path.join(out,'扩展版');
fs.mkdirSync(ext,{recursive:true});
const save=(name,data)=>fs.writeFileSync(path.join(out,name),data);
(async()=>{
 const prod='('+read('auto.js')+')('+app+');';
 new vm.Script(prod);
 const guide=read('guide.html').replace('__FOLDER__',()=>ext);
 save('开始使用.html',guide);
 save('离线演练.html',demo);
 const site='https://erp.westmonth.com/*';
 const manifest={
  manifest_version:3,name:'西之月发货助手',version:app.match(/VERSION='([\d.]+)'/)[1],
  description:'进入西之月 ERP 订单管理页自动显示发货标签，悬停显示快捷栏，点击展开查看详情。手动启动后预检订单、申请运单、下载面单并确认采购。',
  permissions:['scripting'],host_permissions:[site],
  content_scripts:[{matches:[site],js:['assistant.js'],run_at:'document_idle',all_frames:false}],
  action:{default_title:'打开西之月发货助手'},background:{service_worker:'action.js'}
 };
 if(!guide.includes('Edge 扩展版 '+manifest.version)) throw Error('Guide version mismatch');
 save('扩展版/manifest.json',JSON.stringify(manifest,null,2));
 save('扩展版/assistant.js',prod);
 save('扩展版/action.js',read('action.js'));
 console.log('Build complete', {ext,demo:demo.length});
})().catch(e=>{console.error(e);process.exitCode=1});
