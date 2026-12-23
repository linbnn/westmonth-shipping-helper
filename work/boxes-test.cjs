'use strict';
const assert = require('node:assert/strict');
const read = require('node:fs').readFileSync;
const find = require('node:vm').runInNewContext('(' + read(__dirname + '/boxes.js','utf8') + ')');
const p = require('node:child_process').spawnSync('python', ['-c', [
  'import sys, os, json',
  'from PIL import Image',
  'for arg in sys.argv[2:]:',
  '    with Image.open(os.path.join(sys.argv[1],arg)) as img:',
  '        assert img.mode == "RGBA"',
  '        print(json.dumps(dict(data=list(img.tobytes()),width=img.width,height=img.height)))'
].join('\n'), process.argv[2] || require('node:path').join(__dirname,'test-images'),
    'checkbox-large.png','checkbox-small.png'], {encoding:'utf8'});
if (p.status!==0) throw new Error(p.stderr || p.error);
let tests = 0;
function check(image,sx,sy,state,x,y) {
  const mark=find(image,sx,sy);
  if (state===null) assert.equal(mark,null);
  else {
    assert.equal(mark?.state, state, JSON.stringify({sx,sy,state,mark}));
    assert.ok(Math.abs(x-mark.x)<1 && Math.abs(y-mark.y)<1,JSON.stringify({x,y,mark}));
  }
  tests++;
}
const [a,b] = p.stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line));
check(a,1,1,'empty',16,13.5);
check(b,1,1,'empty',12,12.5);
// A simple independent vector fixture with supersampling, no browser or network.
function mock(sx,sy,types=[],background=[247,248,250,255]) {
  const width=Math.round(90*sx), height=Math.round(50*sy);
  const data = new Uint8ClampedArray(4*width*height);
  const white=[255,255,255,255], blue=[24,144,255,255];
  function color(x,y) {
    const i=Math.floor(x/30), u=x-(i*30+15.3), v=y-18.2, d=Math.max(Math.abs(u),Math.abs(v));
    const type=types[i];
    if(!type || d>7 || Math.abs(u)+Math.abs(v)>13) return background;
    if(type==='empty' || type==='text') return d<6 ? white : (type==='text'?[30,30,30,255]:[220,223,230,255]);
    if(type==='partial' && Math.abs(u)<4 && Math.abs(v)<1) return white;
    if(type==='checked' && u>=-4 && u<4.4 && Math.abs(v-(2.6-Math.abs(u+1.4)))<1.1) return white;
    if(type==='plus' && (Math.abs(v)<1 && Math.abs(u)<4 || Math.abs(u)<1 && Math.abs(v)<4)) return white;
    return blue;
  }
  for (let y=0; y<height; y++) for(let x=0; x<width; x++) {
    const rgba=[0,0,0,0];
    for(let j=0;j<4;j++) for(let i=0;i<4;i++){
      const pixels=color((x+(i+.5)/4)/sx,(y+(j+.5)/4)/sy);
      for (let k=0;k<4;k++) rgba[k]+=pixels[k]/16;
    }
    data.set(rgba,(y*width+x)*4);
  }
  return {width,height,data};
}
for (const [sx,sy] of [[.75,.75],[.8,.8],[.9,.9],[1,1],[1.25,1.25],[1.5,1.5],[2,2],[2,1.5],[3,3]]) {
  for(const state of ['empty','checked','partial']){
    check(mock(sx,sy,[state]),sx,sy,state,15.3,18.2);
    check(mock(sx,sy,[state],[0,0,0,0]),sx,sy,state,15.3,18.2);
  }
  for(const types of [[],['empty','empty'],['checked','empty'],['checked','partial'],['plus'],['text'],['solid']]) {
    check(mock(sx,sy,types),sx,sy,null);
  }
  check(mock(sx,sy,[],[0,0,0,0]),sx,sy,null);
}
check(a,0,1,null);
check(null,1,1,null);
console.log('Passed '+tests+' cases, including both original RGBA templates.');
