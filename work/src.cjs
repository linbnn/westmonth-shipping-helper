const fs=require("node:fs"), path=require("node:path");
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const app=read('app.js').replace('/* PANEL */',()=>'ui.innerHTML='+JSON.stringify(read('panel.html'))+';').replace('/* FLOW */',()=>read('flow.js')).replace('/* RESUME */',()=>read('resume.js')).replace('/* PURCHASED */',()=>read('purchased.js')).replace('/* DRAG */',()=>read('drag.js')).replace('/* BOXES */',()=>read('boxes.js'));
const demo=read('demo.html').replace('/* FIXTURE */',()=> 'const setup = '+require('./fixture.cjs').toString()+';').replace('/* APP */',()=>app);
module.exports={app,demo,read};
