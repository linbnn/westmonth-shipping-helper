  const disposeDrag = (() => {
    const grip=$('grip'), key=ROOT+'-position', view=window.visualViewport;
    const events=new AbortController();
    const on=(el,name,fn)=>el?.addEventListener(name,fn,{signal:events.signal});
    const fold=$('fold'), body=$('body');
    const shell=$('shell'), edge=$('edgeTab');
    // 小标签和快捷栏共用停靠角。只有点击“展开”才显示详情并恢复原位置。
    let preferred=null, drag=null, dock={right:true,bottom:true};
    let hoverTimer, inside=false;
    const peeking=()=>shell.dataset.view==='peek';
    // 只记录当前标签页的位置。不支持会话存储时仍可移动。
    try {
      const saved=JSON.parse(sessionStorage.getItem(key));
      if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) preferred=saved;
    } catch {}
    function save() {
      try {
        if (preferred) sessionStorage.setItem(key,JSON.stringify(preferred));
        else sessionStorage.removeItem(key);
      } catch {}
    }
    const bounds=()=>({
      w:view?.width || document.documentElement.clientWidth || innerWidth,
      h:view?.height || document.documentElement.clientHeight || innerHeight,
      left:view?.offsetLeft || 0,top:view?.offsetTop || 0
    });
    function nearestCorner() {
      const r=rect(host),{w,h,left,top}=bounds();
      return {right:r.left+r.width/2>=left+w/2,bottom:r.top+r.height/2>=top+h/2};
    }
    // 展开位置与收起后的停靠角独立，调整视口时保持各自的定位方式。
    function place(point=drag?.point) {
      shell.toggleAttribute('data-left',!!dock && !dock.right);
      const {w,h,left,top}=bounds();
      const {width,height}=rect(host);
      point ??= dock ? {x:dock.right?left+w-width-8:left+8,y:dock.bottom?top+h-height-8:top+8} : preferred;
      const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
      const x=clamp(point?.x ?? left+w-width-18,left+8,left+w-width-8);
      const y=clamp(point?.y ?? top+h-height-20,top+8,top+h-height-8);
      Object.assign(host.style,{left:x+'px',top:y+'px',right:'auto',bottom:'auto'});
      return {x,y};
    }
    function fit() {
      const {w,h}=bounds();
      host.style.setProperty('--wm-view-w',w+'px');
      host.style.setProperty('--wm-view-h',h+'px');
      place();
    }
    function finish(e) {
      if (!drag || (e?.pointerId!=null && e.pointerId!==drag.id)) return;
      const {id,point}=drag;
      drag=null;
      grip.classList.remove('moving');
      if (grip.hasPointerCapture?.(id)) grip.releasePointerCapture(id);
      if (!point) return;
      if (dock) {
        dock=nearestCorner();
        place();
        if (peeking() && !inside) scheduleClose();
      } else {
        preferred=point;
        save();
      }
    }
    function display(mode) {
      clearTimeout(hoverTimer);
      const hidden=mode!=='pinned';
      shell.dataset.view=mode;
      edge.hidden=mode!=='tab';
      edge.setAttribute('aria-expanded',String(mode!=='tab'));
      body.hidden=hidden;
      renderCompact();
      fold.textContent=hidden?'展开':'收起';
      fold.title=hidden?'展开并回到原位置':'收起到最近的角落';
      fold.setAttribute('aria-expanded',String(!hidden));
      place();
    }
    function collapse(hidden) {
      finish();
      if (!hidden) dock=null;
      else if (!dock) dock=nearestCorner();
      display(hidden?'tab':'pinned');
    }
    function scheduleClose() {
      clearTimeout(hoverTimer);
      if (inside || !peeking() || drag) return;
      hoverTimer=setTimeout(()=>{
        if (inside || !peeking() || drag || ui.activeElement?.matches(':focus-visible')) return;
        display('tab');
      },350);
    }
    on(host,'pointerenter',e=>{
      if (e.pointerType==='touch') return;
      inside=true;
      clearTimeout(hoverTimer);
      if (edge.hidden || drag || e.buttons) return;
      hoverTimer=setTimeout(()=>{
        if (inside && !edge.hidden && !drag && host.isConnected) display('peek');
      },140);
    });
    on(host,'pointerleave',()=>{inside=false; scheduleClose();});
    on(host,'pointercancel',()=>{inside=false; scheduleClose();});
    on(ui,'focusout',()=>{if (!inside && peeking()) scheduleClose();});
    on(edge,'click',()=>{
      if (edge.hidden) return;
      display('peek');
      grip.focus({preventScroll:true});
    });
    on(ui,'keydown',e=>{
      if (e.key!=='Escape' || !edge.hidden || drag || e.target.closest('input,select,textarea,[contenteditable]')) return;
      e.preventDefault();
      e.stopPropagation();
      collapse(true);
      edge.focus({preventScroll:true});
    });
    fold.onclick=()=>collapse(!body.hidden);
    on(host,'wm-show',e=>{
      e.preventDefault();
      clearTimeout(hoverTimer);
      if (edge.hidden) collapse(true);
    });
    function reset() {
      if (drag) return;
      if (dock) {dock={right:true,bottom:true};place();return;}
      preferred=null;
      place();
      save();
    }
    on(grip,'pointerdown',e=>{
      if (drag || e.button!==0 || e.isPrimary===false || e.target.closest('button')) return;
      const r=rect(host);
      grip.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,dx:e.clientX-r.left,dy:e.clientY-r.top};
      grip.classList.add('moving');
      e.stopPropagation();
    });
    on(grip,'pointermove',e=>{
      if (!drag || drag.id!==e.pointerId) return;
      drag.point=place({x:e.clientX-drag.dx,y:e.clientY-drag.dy});
      e.stopPropagation();
    });
    for (const name of ['pointerup','pointercancel','lostpointercapture']) on(grip,name,finish);
    on(window,'blur',()=>{finish();inside=false;scheduleClose();});
    on(grip,'dblclick',e=>{
      if (!e.target.closest('button')) {e.stopPropagation();reset();}
    });
    on(grip,'keydown',e=>{
      if (e.target!==grip || drag || e.altKey || e.metaKey || e.ctrlKey) return;
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if (!delta && e.key!=='Home') return;
      e.preventDefault();
      e.stopPropagation();
      if (!delta) return reset();
      if (dock) {
        if (delta[0]) dock.right=delta[0]>0;
        if (delta[1]) dock.bottom=delta[1]>0;
        place();
        return;
      }
      const r=rect(host), step=e.shiftKey?1:16;
      preferred=place({x:r.left+step*delta[0],y:r.top+step*delta[1]});
      save();
    });
    on(window,'resize',fit);
    on(view,'resize',fit);
    on(view,'scroll',()=>place());
    const resize=window.ResizeObserver && new ResizeObserver(()=>place());
    resize?.observe(host);
    fit();
    return ()=>{finish();clearTimeout(hoverTimer);fold.onclick=null;events.abort();resize?.disconnect();};
  })();
