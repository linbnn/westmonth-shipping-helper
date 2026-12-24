  // 提交之后，只读查询整个分类。新单可能填满首页，原单也可能被挤到下一页。
  // 整个核对过程不勾选任何行，只有页数、总数和单号能互相印证才采用结果。
  function remainingInStage(s,batch,scope) {
    return stableList(s,()=>scanRemaining(s,batch,scope));
  }
  async function scanRemaining(s,batch,scope) {
    const sent=new Set(batch.ids), seen=new Set();
    let p=await openStage(s), left=0;
    while (p.total) {
      status('正在核对“'+s+'”第 '+p.page+' 页，检查本次 '+sent.size+' 单的去向');
      const ids=await pageIDs(s,p);
      validate(s,{...p,ids});
      for (const id of ids) {
        if (seen.has(id)) fail('核对提交结果时发现跨页重复单号，请在 ERP 核查。不会重复提交。');
        seen.add(id);
        if (sent.has(id)) left++;
        else if (scope.wasConfirmed?.(id)) fail('已点过确认的原单又出现在“'+s+'”，未重复提交。请核查 ERP。');
      }
      if (!p.more) break;
      p=await nextPage(s,p);
    }
    if (seen.size!==p.total) fail('核对提交结果时读取的单号数和总数不符，请在 ERP 核查。');
    scope.defer(s,seen);
    return left;
  }
  async function after(s,batch,scope) {
    let waitingResult=false;
    await until('等待'+labels[s]+'返回结果',()=>{
      const ds=dialogs();
      if (s===C) {
        const states=ds.map(purchaseLayer);
        const blocked=states.find(v=>v.block);
        if (blocked) fail(blocked.block);
        if (states.some(v=>v.wait) && !waitingResult) {
          waitingResult=true;
          status('已点击确认订单，等待 ERP 完成加载。');
          note('确认后等待进度窗口关闭，不重复点击。');
          describeDialogs();
        }
      } else if (ds.some(d=>isBad(txt(d)))) fail('ERP 的结果弹窗显示异常，请核查。');
      if (ds.length || busy()) return;
      return true;
    },550,orderWait(batch.ids.length),true);
    // 查询可以重读。提交或确认绝不自动重试。
    const checkFailures=()=>{
      scope.checkFailures?.();
      const now=failureCount(s);
      if (batch.failed!==null && now!==null && now>batch.failed)
        fail('ERP 的失败订单数增加，请先核查失败列表。');
    };
    checkFailures();
    if (s===B && receipt) return;
    let deadline=Date.now()+orderWait(batch.ids.length);
    let backoff=1500, previous=-1, attempt=0, fewest=batch.ids.length;
    while (true) {
      if (Date.now()>=deadline) fail('提交结果未能核实，请在 ERP 核查。不会重复提交。');
      const left=await remainingInStage(s,batch,scope);
      checkFailures();
      if (!left) {
        if (s===C) {
          safe(s);
          checkFailures();
          if (batch.failed!==null && failureCount(C)===null) fail('不能核对采购失败数量，已停止。');
          // 只看这批原单是否全部移出。没有成功提示也结束，不打开其他分类。
          if (!demo && !receipt) {
            await rememberMissing(batch.ids);
            safe(C);
            checkFailures();
            if (batch.failed!==null && failureCount(C)===null) fail('不能核对采购失败数量，已停止。');
          }
        }
        return;
      }
      if (left<fewest) {fewest=left;deadline=Date.now()+orderWait(left);}
      if (left!==previous) {backoff=1500;previous=left;}
      const wait=Math.min(backoff,deadline-Date.now());
      if (wait<=0) fail('仍有 '+left+' 单未移出“'+s+'”，请在 ERP 核查。不会重复提交。');
      const msg='“'+s+'”中仍有本次 '+left+' / '+batch.ids.length+' 单，'+Math.ceil(wait/1000)+' 秒后只查状态';
      status(msg);
      note('第 '+(++attempt)+' 次核对 · '+msg);
      await delay(wait);
      backoff=Math.min(30000,backoff*2);
    }
  }
