  // 从打开的第二步接续。仅核对当前已经选好的整页，不调用预检、全选或提交订单。
  // 旧标记只有动作和数量，必须由用户核对本页平台单号、总额并明确填写整批数量。
  let resumeReview=null, submittedPage=null;
  function resumeAvailable(m) {
    return m?.action==='提交订单' && !m.partial && Number.isSafeInteger(m.count) && m.count>0;
  }
  function resumeUnchanged(raw) {
    if (!raw || JSON.stringify(marker())!==raw) fail('中断记录已变化，请重新核对本页。');
  }
  function resumeInfo(raw,full=null) {
    resumeUnchanged(raw);
    const old=JSON.parse(raw);
    if (!resumeAvailable(old)) fail('上次操作不是等待确认的提交步骤，不能重复确认。');
    safe(C,true);
    const ds=dialogs();
    if (ds.length!==1) fail('请保持原来的“发起采购”确认页打开，等转圈结束后再核对。');
    const d=ds[0], x=purchaseText(d).normalize('NFKC');
    const layer=purchaseLayer(d);
    if (layer.block) fail(layer.block);
    if (layer.wait) fail('采购页仍在加载，请稍后核对本页。');
    const b=button('确认订单',d);
    if (!d.matches('.el-drawer,[role=dialog]') || !/发起采购/.test(x+(d.getAttribute('aria-label')||'')) ||
        !onScreen(b) || disabled(b) || !onScreen(button('返回上一步',d)) || button('提交订单',d))
      fail('当前没有可用的第二步“确认订单”。不会从头提交。');
    const rectB=rect(b), hit=document.elementFromPoint?.(rectB.left+rectB.width/2,rectB.top+rectB.height/2);
    if (!hit || !b.contains(hit)) fail('确认按钮被挡住了。请移开助手或其他窗口，再核对本页。');
    const counts=orderCounts(x);
    if (counts.length!==1 || counts[0]!==old.count) fail('本页订单数与中断记录不符，不能续接。');
    const amounts=Array.from(x.matchAll(/订单金额总计:?([¥￥]?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?![\d.,])/g));
    if (amounts.length!==1) fail('无法准确读取订单金额总计，不确认。');
    const price=amounts[0][2].replace(/,/g,'')+'.'+(amounts[0][3]||'').padEnd(2,'0');
    if (!Number.isSafeInteger(Number(price.replace('.',''))) || Number(price)<=0) fail('订单金额需要人工核查。');
    const platform=Array.from(x.matchAll(/平台单号:?(\d{9,40})(?!\d)/g),m=>m[1]);
    if (platform.length!==old.count || new Set(platform).size!==old.count)
      fail('本页平台单号不完整或有重复，不能确认整批。');
    // 平台单号用于用户核对，最终回查必须使用背后原列表中的系统单号。
    const pg=pagination(), visibleIds=screenIDs(canvas()), ids=full||visibleIds, scope=filters();
    if (!pg || pg.count!==old.count || !visibleIds.length || ids.length>old.count ||
        (full && (ids.length!==old.count || visibleIds.some(id=>!ids.includes(id)))) ||
        new Set(ids).size!==ids.length || header()?.state!=='checked')
      fail('无法核实原列表的整页勾选和系统单号，未确认。请先查看 ERP 订单日志。');
    if (submittedPage && (submittedPage.raw!==raw || submittedPage.scope!==scope ||
        submittedPage.ids.length!==ids.length || ids.some(id=>!submittedPage.ids.includes(id))))
      fail('本页与上次提交时的清单不一致，未确认。');
    const key=JSON.stringify([pg.page,pg.total,pg.limit,platform,price,scope,x]);
    return {d,b,pg,raw,platform,ids,price,scope,key,count:old.count};
  }
  // 加载层可以覆盖确认页。读到金额和单号后锁住它们，直到可以安全地点击。
  function drawerQuote(d) {
    const x=purchaseText(d).normalize('NFKC');
    const total=x.match(/订单金额总计:?[¥￥]?(\d[\d,]*(?:\.\d{1,2})?)/)?.[1];
    return total?{d,total,key:JSON.stringify([total,orderCounts(x),Array.from(x.matchAll(/平台单号:?(\d{9,40})/g),m=>m[1])])}:null;
  }
  let shownQuote=null;
  async function readDrawer(raw,quote) {
    const old=JSON.parse(raw);
    let noticed=false;
    const initial=await until('等待采购页完成加载',()=>{
      resumeUnchanged(raw);
      const ds=dialogs(), states=ds.map(purchaseLayer);
      const unsafe=states.find(v=>v.block);
      if (unsafe) fail(unsafe.block);
      const sheet=ds.find(d=>button('确认订单',d)&&button('返回上一步',d));
      const now=sheet&&drawerQuote(sheet);
      if (quote && now && (quote.d!==sheet || quote.key!==now.key))
        fail('本页单号或金额发生变化，请核查，未确认。');
      if (!quote && now && Number(now.total.replace(/,/g,''))>0) quote=now;
      if (busy() || states.some(v=>v.wait) || sheet && (disabled(button('确认订单',sheet)) || !now || !Number(now.total.replace(/,/g,''))) ||
          !sheet && ds.some(d=>button('提交订单',d))) {
        if (!noticed) {note('等待采购窗口加载完成，不会再次提交。');noticed=true;}
        status('等待 ERP 加载确认页，暂不点击。');
        return;
      }
      if (!sheet) fail('没有找到第二步确认页，未执行任何提交。');
      return resumeInfo(raw);
    },550,orderWait(old.count),true);
    let ids=initial.ids;
    if (ids.length<initial.count) {
      note('原列表首屏可见 '+ids.length+' / '+initial.count+' 单，自动滚动核对其余系统单号。');
      ids=await pageIDs(C,initial.pg);
    }
    const verified=resumeInfo(raw,ids);
    if (initial.key!==verified.key || initial.d!==verified.d || initial.b!==verified.b ||
        initial.ids.some(id=>!ids.includes(id))) fail('核对时确认页或原列表已变化，未确认。');
    return verified;
  }
  function resumeButtons() {
    const r=resumeReview, count=$('resumeCount').value.trim();
    $('resumeApprove').disabled=running || !r || count!==String(r.count);
    if (!r) return;
    $('resumeHint').textContent=count && count!==String(r.count)?
      '本页有 '+r.count+' 单，不能只确认 '+count.replace(/\D/g,'').slice(0,4)+' 单。请勿确认整批。':
      '请核对以上单号并确认尚未采购。下方按钮将一次确认本页全部订单，可能产生费用。';
  }
  function resumeControls(interrupted) {
    if (resumeReview && displayedMarker!==resumeReview.raw) resumeReview=null;
    const review=!!resumeReview && !running;
    $('resumeBox').hidden=!review;
    $('resume').hidden=running || review || !resumeAvailable(interrupted);
    $('resume').disabled=$('resume').hidden;
    $('resumeNow').hidden=$('resume').hidden;
    $('resumeNow').disabled=$('resumeNow').hidden;
    if (!$('resumeNow').hidden) {
      const sheet=dialogs().find(d=>button('确认订单',d)&&button('返回上一步',d));
      shownQuote=sheet?drawerQuote(sheet):null;
      if (shownQuote && !Number(shownQuote.total.replace(/,/g,''))) shownQuote=null;
      $('resumeNow').textContent='核对并确认本页全部 '+interrupted.count+' 单'+(shownQuote?' · ¥'+shownQuote.total:'');
    }
    $('clear').hidden=!interrupted || running || review;
    if (review) {
      const r=resumeReview;
      $('resumeSum').textContent='本页共 '+r.count+' 单，合计 ¥'+r.price;
      $('resumeIds').textContent=r.platform.join('\n');
      $('resumeApprove').textContent='确认本页全部 '+r.count+' 单 · ¥'+r.price;
    } else {
      $('resumeSum').textContent=''; $('resumeIds').textContent=''; $('resumeCount').value='';
    }
    resumeButtons();
  }
  async function continueDrawer(mode,raw,approved) {
    const approving=mode==='approve' || mode==='direct';
    const initial=mode==='approve'?approved:await readDrawer(raw,mode==='direct'?shownQuote:null);
    if (!initial || initial.raw!==raw) fail('请先核对当前确认页。');
    if (mode==='direct' && !submittedPage && initial.platform.some(id=>!initial.ids.includes(id)))
      fail('平台单号与原系统单号不能逐一对应。请用“仅核对本页单号和金额”人工核对，不用重新提交。');
    const compare=()=>{
      const now=resumeInfo(raw,initial.ids);
      if (now.key!==initial.key || now.b!==initial.b || now.d!==initial.d)
        fail('订单、金额、筛选或窗口已变化，未确认。请重新核对。');
      return now;
    };
    await until('核对当前确认页的订单和总额',compare,550,8000);
    check();
    const current=compare();
    if (!approving) {
      resumeReview=current;
      status('已读取确认页，请核对单号、数量和金额。');
      $('progress').textContent='只读核对完成。没有重新提交，也未点击确认。';
      note('已读取本页 '+current.count+' 单，等待本人核对。');
      return;
    }
    const batch={ids:current.ids,failed:failureCount(C)};
    snapshot=current.scope;
    receipt=false;
    task='续接确认 '+current.count+' 单';
    resumeUnchanged(raw);
    const prior=JSON.parse(raw).prior||0;
    saveMarker('确认订单',current.count,{prior});
    const sent=JSON.stringify(pending);
    tap(current.b);
    note('已点击“确认订单”一次。没有重放提交订单。');
    $('progress').textContent='正在等待 ERP 加载并检查本页原单是否移出待提交采购。';
    await after(C,batch,{defer(){}});
    check();
    resumeUnchanged(sent);
    keepUnverified(prior);
    submittedPage=null;
    status('本页 '+current.count+' 单已点确认并移出待提交采购。','ok');
    $('progress').textContent=prior?'前批还有 '+prior+' 单待核实，已保留中断记录。':'仅续接了本页，没有处理其他订单。';
    note('已完成本页续接，共 '+current.count+' 单。','ok');
  }
  $('resume').onclick=()=>{ if (!running && displayedMarker) start(false,null,'inspect'); };
  $('resumeNow').onclick=()=>{ if (!running && displayedMarker && !$('resumeNow').disabled) start(true,null,'direct'); };
  $('resumeCount').oninput=resumeButtons;
  $('resumeApprove').onclick=()=>{
    if (running || !resumeReview || $('resumeCount').value.trim()!==String(resumeReview.count)) return;
    start(true,null,'approve');
  };
  $('resumeCancel').onclick=()=>{
    if (running) return;
    resumeReview=null;
    status('已退出本页核对。没有确认，原中断保护仍有效。');
    controls();
  };
