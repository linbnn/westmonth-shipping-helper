// 仅扫描表格左上角的表头小图。坐标为该小图内的 CSS 像素。
function findHeaderMark(image, scaleX = 1, scaleY = 1) {
  if (!image || ![scaleX,scaleY].every(v => Number.isFinite(v) && v > 0)) return null;
  const {width:w,height:h,data} = image, n = w*h;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w<1 || h<1 ||
      w/scaleX>128 || h/scaleY>72 || n>400000 || data?.length!==4*n) return null;
  const plane = new Uint8Array(n), lum = new Uint8Array(n), seen = new Uint8Array(n);
  const queue = new Uint32Array(n), hits = [];
  for (let i=0; i<n; i++) {
    // 将抗锯齿边缘及透明区域按白底合成。
    const j=i*4, a=data[j+3]/255;
    const r=255-(255-data[j])*a, g=255-(255-data[j+1])*a, b=255-(255-data[j+2])*a;
    lum[i]=Math.round((r+2*g+b)/4);
    if (b>160 && b-r>65 && b-g>15 && g-r>12) plane[i]=2;
    else if (Math.max(r,g,b)-Math.min(r,g,b)<20) plane[i]=lum[i]>=220 ? 1 : 3;
  }
  for (let i=0; i<n; i++) {
    const kind=plane[i];
    if (seen[i] || kind!==1 && kind!==2) continue;
    let count=1, l=w, r=0, t=h, b=0;
    queue[0]=i; seen[i]=1;
    // 四连通区域。浅色内芯与背景的亮度有时只差 7 级。
    function add(k,p) {
      if (!seen[k] && plane[k]===kind && (kind===2 || Math.abs(lum[k]-lum[p])<=4)) {
        seen[k]=1; queue[count++]=k;
      }
    }
    for (let j=0; j<count; j++) {
      const p=queue[j], x=p%w, y=(p-x)/w;
      l=Math.min(l,x); r=Math.max(r,x); t=Math.min(t,y); b=Math.max(b,y);
      if (x) add(p-1,p);
      if (x<w-1) add(p+1,p);
      if (y) add(p-w,p);
      if (y<h-1) add(p+w,p);
    }
    const dx=r-l+1, dy=b-t+1, width=dx/scaleX, height=dy/scaleY;
    if (!l || !t || r>=w-1 || b>=h-1 || Math.abs(width-height)>2.2 ||
        Math.min(width,height)<(kind===2?10:8) || Math.max(width,height)>(kind===2?21:18)) continue;
    let state;
    if (kind===1) {
      if (count<.91*dx*dy) continue;
      // 四边都应有浅灰细描边，且边外恢复为更亮的背景。拒绝深色字形和色块。
      function rim(start,step,out,len,margin,scale) {
        const reach=Math.ceil(2*scale);
        if (margin<reach+1) return false;
        let valid=0, total=0;
        for (let j=Math.floor(.2*len); j<Math.ceil(.8*len); j++) {
          const p=start+j*step;
          let v=255;
          for (let k=1; k<=reach; k++) {
            const q=p+k*out;
            if (plane[q]===1 || plane[q]===3) v=Math.min(v,lum[q]);
          }
          if (v>=156 && v+7<=lum[p] && v+3<=lum[p+(reach+1)*out]) valid++;
          total++;
        }
        return valid>=.8*total;
      }
      if (!rim(t*w+l,w,-1,dy,l,scaleX) || !rim(t*w+r,w,1,dy,w-1-r,scaleX) ||
          !rim(t*w+l,1,-w,dx,t,scaleY) || !rim(b*w+l,1,w,dx,h-1-b,scaleY)) continue;
      state='empty';
    } else {
      if (count<.57*dx*dy || count>.99*dx*dy) continue;
      // 蓝色实心框需有明显的白色勾或横线。圆点、纯蓝按钮及白色加号均不算选中。
      const strokes=[];
      const mx=Math.max(1,Math.round(dx*.1)), my=Math.max(1,Math.round(dy*.1));
      for (let x=l+mx; x<=r-mx; x++) {
        let sum=0, k=0;
        for (let y=t+my; y<=b-my; y++) {
          const p=y*w+x;
          if (lum[p]>195 && plane[p]!==2) { sum+=y; k++; }
        }
        if (k) strokes.push({x:(x-l+.5)/dx,y:(sum/k-t+.5)/dy,h:k/dy});
      }
      if (strokes.length<dx*.32 || strokes.some(s=>s.h>.4 || s.x<.055 || s.x>.945)) continue;
      const left=strokes[0], right=strokes.at(-1), bottom=strokes.reduce((a,c)=>a.y>c.y?a:c);
      if (left.x>.39 || right.x<.61 || right.x-left.x<.29) continue;
      if (strokes.every(s=>Math.abs(s.y-.5)<.125 && s.h<.26)) state='partial';
      else if (bottom.x>=.23 && bottom.x<=.63 && bottom.y>.56 && bottom.y<.87 &&
               bottom.y-left.y>.065 && bottom.y-right.y>.17 && right.y<.48 &&
               left.y-right.y>.05) state='checked';
      else continue;
    }
    hits.push({x:(l+r+1)/(2*scaleX), y:(t+b+1)/(2*scaleY), state});
    if (hits.length>1) return null;
  }
  return hits[0] || null;
}
