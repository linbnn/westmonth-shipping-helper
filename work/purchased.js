  // 只查看订单管理中的主分类。不要进入侧栏“已采订单”，也不改写搜索条件。
  function mainSelected(name) {
    let e=tab(name);
    const ownLabel=new RegExp('^'+name+'(?:[（(]?[0-9,]+[）)]?)?$');
    for (let i=0;e && i<5 && ownLabel.test(txt(e));i++,e=e.parentElement) {
      if (active(e)) return true;
    }
    return false;
  }
  // 物流分类本身不代表采购成功，必须在本行的“采购状态”列看到“已采购”。
  function purchasedRows() {
    const table=one(tables(),'订单表格');
    if (!table) return [];
    const columns=all('thead th',table).map(txt);
    const col=columns.indexOf('采购状态');
    if (col<0 || columns.lastIndexOf('采购状态')!==col) return [];
    return rows().filter(({r})=>{
      const cell=r.cells[col];
      return show(cell) && /^已采购(?:$|OP\d+|采购单状态)/.test(txt(cell)) &&
        !/失败|取消|作废|未采购|待采购|未支付|待支付/.test(txt(cell));
    }).map(row=>row.id);
  }
  function purchasedCanvasRows(c) {
    const box=rect(c), positions=canvasRows(c,true), cells=[];
    for (const e of nodes('a,span,div,b,strong,p,em,label,small,[role=cell]')) {
      if (e.childElementCount>4 || e.closest(dialogCSS)) continue;
      const text=txt(e);
      if (!/^(采购状态|已采购|未采购|待采购|采购失败|已取消|已作废|待支付|未支付|已退款)$/.test(text) ||
          Array.from(e.children).some(child=>txt(child)===text) || !onScreen(e)) continue;
      const r=rect(e);
      if (r.left<box.left+80 || r.left>=box.right || r.top<box.top-8 || r.bottom>box.bottom+2) continue;
      cells.push({text,x:r.left,y:r.top+r.height/2,top:r.top});
    }
    const heads=cells.filter(v=>v.text==='采购状态' && v.top<=box.top+55);
    const verified=new Map();
    if (heads.length!==1) return verified;
    const column=cells.filter(v=>v.text!=='采购状态' && Math.abs(v.x-heads[0].x)<=40 && v.top>=box.top+28);
    const centers=positions.map(({r})=>r.top+r.height/2);
    for (let i=0;i<positions.length;i++) {
      // 画布的列分别渲染。按相邻系统单号行距限制纵向范围，避开滚动中重叠的行。
      const y=centers[i], gap=Math.min(y-(centers[i-1]??-Infinity),(centers[i+1]??Infinity)-y);
      const {id,r}=positions[i];
      if (gap<Math.max(36,r.height*1.5) || positions.some((p,j)=>j!==i && p.id===id)) continue;
      const line=column.filter(v=>Math.abs(v.y-y)<=Math.min(44,gap*.45));
      if (line.length===1 && line[0].text==='已采购')
        verified.set(id,[r.left,r.top,line[0].x,line[0].y].join('/'));
    }
    return verified;
  }
  async function verifyPurchased(batch,scope,checkFailures) {
    const wanted=new Set(batch.ids), raw=JSON.stringify(pending), paid='已采购';
    const recorded=pending?.count+(scope.waiting?(pending?.prior||0):0);
    if (!wanted.size || wanted.size!==batch.ids.length || !batch.ids.every(idOK) ||
        pending?.action!=='确认订单' || recorded!==wanted.size)
      fail('缺少本次确认时的完整系统单号，不能自动判定。');
    const unchanged=()=>{
      check();
      if (JSON.stringify(marker())!==raw) fail('原确认记录已变化，请核实 ERP。');
    };
    const categories=[paid,...['发货中','已发货','待发货'].filter(name=>tab(name))];
    let current=paid;
    const inLedger=()=>mainSelected(current) && !mainSelected('待采购') && !active(tab(C)) &&
      !button(labels[C]) && !categories.some(n=>n!==current && mainSelected(n));
    const guard=()=>{
      unchanged();
      safe();
      if (!inLedger()) fail('当前没有选中“'+current+'”，未判定成功。');
    };
    async function ready(page) {
      const got=await until('正在读取“'+current+'”第 '+page+' 页',()=>{
        unchanged();
        ensureNoDialog();
        if (busy() || !inLedger()) return;
        const p=pagination();
        if (!p || p.page!==page || !emptyOrRows(p)) return;
        const ids=screenIDs(canvas());
        if (ids.length>p.count || (!p.total && ids.length)) return;
        return {key:[p.page,p.limit,p.total,...ids].join('/'),p};
      },700,orderWait(wanted.size));
      guard();
      return got.p;
    }
    async function scan(already) {
      const matched=new Set(), seen=new Set();
      const count=()=>already.size+matched.size;
      let p=await ready(1);
      while (p.total) {
        const here=p;
        function guardPage() {
          guard();
          const q=pagination();
          if (q && q.page===here.page && q.limit===here.limit && q.total!==here.total)
            throw new ListChanged(current+'列表总数持续变化，未确认结果。');
          if (!q || q.page!==here.page || q.limit!==here.limit)
            fail(current+'列表在读取时发生变化，未确认结果。');
        }
        status('正在核对“'+current+'”第 '+p.page+' 页，已找到 '+count()+' / '+wanted.size+' 单');
        const proof=new Set();
        const visit=async c=>{
          const visible=screenIDs(c,true);
          if (current!==paid && visible.some(id=>wanted.has(id) && !already.has(id) && !proof.has(id))) {
            // 画布滚动时两列可能分帧更新，单号和同一行的状态必须在两次读数中位置一致。
            const first=purchasedCanvasRows(c);
            await delay(200);
            guardPage();
            const second=purchasedCanvasRows(c);
            if (visible.join('/')!==screenIDs(c,true).join('/')) return [];
            for (const id of visible) {
              if (first.has(id) && first.get(id)===second.get(id)) proof.add(id);
            }
          }
          return visible;
        };
        const found=local=>batch.ids.every(id=>already.has(id) || matched.has(id) ||
          (local.has(id) && (current===paid || proof.has(id))));
        const ids=await pageIDs(current,p,{guard:guardPage,found},visit);
        guardPage();
        if (current!==paid && !canvas()) for (const id of purchasedRows()) proof.add(id);
        const visibleNow=screenIDs(canvas(),true);
        if (!visibleNow.length || visibleNow.some(id=>!ids.includes(id)) || ids.length>p.count)
          fail(current+'单号在读取时发生变化，未确认结果。');
        for (const id of ids) {
          if (seen.has(id)) fail(current+'分页中出现重复系统单号，未继续。');
          seen.add(id);
          if (wanted.has(id) && !already.has(id) && (current===paid || proof.has(id))) matched.add(id);
        }
        note(current+' · 第 '+p.page+' 页，累计核实原单 '+count()+' / '+wanted.size+' 单。');
        if (count()===wanted.size || !p.more) break;
        if (disabled(p.next)) fail(current+'列表还有下一页，但无法翻页。');
        tap(p.next);
        p=await ready(here.page+1);
        if (p.limit!==here.limit) fail(current+'翻页时每页条数变化。');
        if (p.total!==here.total) throw new ListChanged(current+'翻页时订单总数持续变化。');
      }
      if (!p.total) note(current+' · 列表暂时为空，累计核实 '+count()+' / '+wanted.size+' 单。');
      return matched;
    }
    safe(C);
    checkFailures();
    unchanged();
    note((pending.prior?'前批仍有待核订单':'未收到可单独核实的回执')+'，自动打开已采购，按 '+wanted.size+' 个完整系统单号核对。不重复提交。');
    // 各个主分类只进入一次，找到全部原单就结束，不循环刷新空列表。
    const matched=new Set();
    for (const name of categories) {
      if (matched.size===wanted.size) break;
      unchanged();
      safe();
      current=name;
      compactText='只读核对 · '+current;
      renderCompact();
      await chooseTab(current,inLedger);
      const result=await scan(matched);
      for (const id of result) matched.add(id);
    }
    guard();
    await chooseTab('待采购',()=>!mainSelected(current) && !!(tab(A)&&tab(B)&&tab(C)));
    unchanged();
    safe();
    checkFailures();
    if (await remainingInStage(C,batch,scope)) fail('已核对的原单仍在待提交采购中，未继续。');
    unchanged();
    safe(C);
    checkFailures();
    if (batch.failed!==null && failureCount(C)===null) fail('无法核实采购失败数量，请核查。');
    if (matched.size===wanted.size) note('已逐单核实全部 '+wanted.size+' 单的采购结果，已返回待采购。','ok');
    else {
      const msg='采购结果只核实 '+matched.size+' / '+wanted.size+' 单';
      if (!scope.waiting) fail(msg+'，已暂停，未重复提交。');
      note(msg+'，已返回待采购，未核实的订单不会再提交。');
    }
    return matched;
  }
