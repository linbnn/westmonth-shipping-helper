  const errorWord=x=>x.replace(/(?:失败|错误|异常)(?:数量|订单|条数|数)?[：:]?0(?!\d)|(?<!\d)0(?:条|笔|个|单)失败/g,'')
    .match(/库存不足|余额不足|采购失败|提交失败|失败|出错|错误|异常|超时|无权限|不足|请重试|失效|未成功|未完成|无法|不能|有误|已取消|请先选择|请选择有效|重新登录|需要登录|请登录|网络不稳定/)?.[0];
  const isBad=x=>!!errorWord(x);
  let receipt=false;
  // “操作成功”也可能来自搜索、下载等请求。只有明确的采购结果才能省去最后的核对。
  const purchaseReceipt=/^(?:发起采购成功|采购成功|(?:采购)?订单(?:已)?提交成功|下单成功|成功(?:采购|下单))[！!。]?$/;
  const positive=(s,x)=>!isBad(x) && (s===C?purchaseReceipt:s===B?/下载成功|提交成功|任务已提交|下载中心|面单已|成功下载|生成成功|完成下载|已完成/:/成功|已提交/).test(x);
  const alerts = () => visible('.el-message,.el-notification,[role=alert],.ant-message-notice');
  function readAlerts() {
      for (const e of alerts()) {
        if (warnings.has(e)) continue;
        const x=txt(e);
        if (pending && positive(pending.action==='确认订单'?C:pending.action===labels[B]?B:A,x)) receipt=true;
        if (isBad(x) || e.matches('.el-message--error,.el-notification--error,.el-message--warning')) {
          observedError='ERP 报错或发出警告，请查看页面提示和订单日志。';
        }
      }
  }
  function listen() {
    warnings = new Set(alerts());
    const observer=new MutationObserver(()=>{
      readAlerts();
      // 不能漏掉两次轮询之间短暂出现的真正报错和支付指令。
      if (submitting && ['提交订单','确认订单'].includes(pending?.action) && !observedError) {
        for (const d of dialogs()) {
          const state=purchaseLayer(d);
          if (state.block) {observedError=state.block;break;}
        }
      }
    });
    observer.observe(document.body,{childList:true,subtree:true,characterData:true});
    return observer;
  }
  function emptyOrRows(pg) {
    if (!pg.total) return noData();
    return !!(pg.count && screenIDs(canvas()).length);
  }
  function ensureNoDialog() {
    if (dialogs().length) fail('检测到未处理的弹窗，请先在 ERP 核查。');
  }
  async function chooseTab(name,arrived) {
    status('正在切换到“'+name+'”');
    note('切换筛选 · '+name);
    tapStatus(name);
    let idle=0;
    await until('等待“'+name+'”分类显示',()=>{
      ensureNoDialog();
      if (busy()) { idle=0;status('ERP 正在加载“'+name+'”');return; }
      if (arrived()) return true;
      idle ||= Date.now();
      if (Date.now()-idle>=15000) fail('未能切换到“'+name+'”。请检查当前分类。');
      status('等待“'+name+'”切换生效');
    },250);
  }
  async function readyPage(s,page) {
    let unreadable=0,stalled=0,lastIssue='';
    const waiting=why=>{
      if (lastIssue!==why) {lastIssue=why;stalled=Date.now();}
      status(s+' · '+why);
      if (Date.now()-stalled>limitMs()) fail(s+' · '+why+'，已暂停。请核对分类、分页和筛选后重试。');
    };
    const result=await until('等待“'+s+'”第 '+page+' 页加载',()=>{
      ensureNoDialog();
      if (busy()) {unreadable=0;lastIssue='';status('ERP 正在加载“'+s+'”第 '+page+' 页');return;}
      if (!isStage(s) || !button(labels[s])) return waiting('未识别到该分类的操作栏');
      const pg=pagination();
      if (!pg || pg.page!==page) return waiting('等待第 '+page+' 页分页信息');
      if (!emptyOrRows(pg)) {
        if (pg.total && canvas()) {
          unreadable ||= Date.now();
          if (Date.now()-unreadable>limitMs()) fail('订单画布没有可读取的系统单号，请检查左侧固定列。');
        }
        return waiting(pg.total?'正在等待系统单号显示':'等待空列表提示');
      }
      const badge=txt(tab(s)).replace(/\D/g,'');
      if (badge && Number(badge)!==pg.total) return waiting('标签 '+badge+' 单，列表 '+pg.total+' 单，等待同步');
      if (!pg.total && screenIDs(canvas()).length) return waiting('等待上一页数据清除');
      status('核对“'+s+'”第 '+page+' 页，共 '+pg.total+' 条');
      return {key:[pg.page,pg.total,pg.limit,badge,...screenIDs(canvas())].join('/'),pg};
    },650);
    safe(s);
    return result.pg;
  }
  async function openStage(s) {
    safe();
    const t=tab(s);
    if (!t) fail('未在“待采购”中找到“'+s+'”。');
    if (isStage(s)) tap(requireButton('搜索'));
    else await chooseTab(s,()=>isStage(s) && !!button(labels[s]));
    await delay(120);
    return readyPage(s,1);
  }
  // 只包裹只读遍历。翻页中有订单进入或移出时，丢弃那次不完整的扫描。
  // 勾选、下载和采购始终在此循环之外，筛选改变或重复单号等异常不重试。
  class ListChanged extends Error {}
  async function stableList(name,read) {
    for (let retry=0;;retry++) {
      try { return await read(retry); }
      catch (e) {
        if (!(e instanceof ListChanged) || retry>=2) throw e;
        note('“'+name+'”读取时条数变化，按原清单从第一页重新核对（'+(retry+1)+' / 2）。');
        await delay(600*(retry+1));
        safe();
        ownRecord();
      }
    }
  }
  async function nextPage(s,p) {
    safe(s);
    if (!p.more || disabled(p.next)) fail('找不到下一页，未继续执行。');
    tap(p.next);
    await delay(120);
    const q=await readyPage(s,p.page+1);
    if (q.limit!==p.limit) fail('翻页时每页条数变化，请重新预检。');
    if (q.total!==p.total) throw new ListChanged('翻页时订单数持续变化，请重新预检。');
    return q;
  }
  async function batchOn(s,p) {
    if (!p.total) return {...p,ids:[]};
    status('正在读取“'+s+'”第 '+p.page+' 页系统单号');
    const ids=await pageIDs(s,p);
    const batch={...p,ids};
    validate(s,batch);
    const h=header();
    if (!h) fail('无法辨认“'+s+'”的表头全选框，请保持表头可见。');
    if (h.state!=='empty') fail('“'+s+'”已有勾选。请取消全选后重新预检。');
    return batch;
  }
  function showCount(i,count) { $('n'+i).textContent=count; }
  function reportView(reason) {
    try {
      const pg=pagination(), c=canvas(), n=screenIDs(c).length;
      const grid=c?'画布':tables().length?'表格':'未见表格';
      note(reason+' · '+(pg?'第 '+pg.page+' 页，共 '+pg.total+' 条':'未读到分页')+
        ' · '+grid+' · 可见系统单号 '+n+' 个');
      if (!pg || !c && !n || reason==='停止检查') {
        const pagers=displayed('.el-pagination,.ant-pagination');
        const totals=displayed('.el-pagination__total,.ant-pagination-total-text');
        const layout=e=>String(e?.innerText||e?.textContent||'').replace(/[^0-9共条页/总计笔个单至前往第,]/g,'').replace(/\d{10,}/g,'…').slice(0,48);
        if (!pg) note('分页显示 · '+(layout(pagers[0])||'未显示')+' · 总数栏 '+(layout(totals[0])||'未显示'));
        const tags=stages.map(s=>tab(s)).map(t=>t?txt(t).replace(/\D/g,'')||'0':'–');
        note('分类计数 '+tags.join(' / ')+' · 可见分页 '+displayed('.el-pagination,.ant-pagination').length+
          ' · 画布 '+displayed('canvas').length+' · 列表组件 '+(listRoots().length-1)+
          ' · '+(busy()?'加载中':'无遮罩')+' · '+(noData()?'有空列表提示':'无空列表提示'));
      }
    } catch(err) {note('未能完整读取页面 · '+err.message);}
  }
  // 只有一个非空分类、父级与本页总数相符时，直接滚动当前页核对单号。
  // 正式执行仍逐个重新查询三个分类。
  function currentPagePlan() {
    if (busy() || dialogs().length || !active(tab('待采购'))) return;
    const pg=pagination();
    if (!pg || pg.page!==1 || pg.more || !pg.total || pg.count!==pg.total) return;
    const tags=stages.map(tab);
    if (tags.some(t=>!t)) return;
    const counts=tags.map(t=>Number(txt(t).replace(/\D/g,'')||0));
    const i=counts.findIndex(n=>n===pg.total);
    if (i<0 || counts.filter(Boolean).length!==1 || Number(txt(tab('待采购')).replace(/\D/g,''))!==pg.total) return;
    const s=stages[i];
    if (!button(labels[s]) || stages.some(x=>x!==s && active(tab(x)))) return;
    const c=canvas(), ids=screenIDs(c);
    if (!ids.length || ids.length>pg.total || (!c && ids.length!==pg.total) ||
        new Set(ids).size!==ids.length || header()?.state!=='empty') return;
    return {s,pg,counts,ids,c,key:JSON.stringify([s,pg.total,pg.limit])};
  }
  // 只读核对。订单可以正常前进到下一个状态，但删单、换单和状态倒退均需重做预检。
  async function collect(expected=null,extras=null) {
    const items=new Map(), scanned=new Set();
    for (const [i,s] of stages.entries()) {
      let p=await openStage(s);
      const seen=new Set();
      while (true) {
        const batch=await batchOn(s,p);
        for (const id of batch.ids) {
          if (scanned.has(id)) fail('同一单号重复出现，可能正在切换状态，请重新预检。');
          scanned.add(id); seen.add(id);
          if (expected && !expected.has(id)) { extras.add(id); continue; }
          if (expected && stages.indexOf(expected.get(id))>i)
            fail('单号或订单状态已变化，未执行本批，请重新预检。');
          items.set(id,s);
        }
        if (!p.more) break;
        p=await nextPage(s,p);
      }
      if (seen.size!==p.total) fail('订单总数和读取数不符。');
      if (!expected) note(s+' · '+seen.size+' 单'+(!seen.size?'，跳过':''));
      showCount(i,expected?[...seen].filter(id=>expected.has(id)).length:seen.size);
    }
    if (expected && items.size!==expected.size)
      fail('预检后已有 '+(expected.size-items.size)+' 单移出本批，可能已手动处理。未提交，请重新预检。');
    return items;
  }
  async function preview(recovering=false) {
    plan=null; snapshot='';
    stages.forEach((s,i)=>showCount(i,'–'));
    await until('正在识别订单管理页',()=>!busy() && button('搜索') && tab('待采购'),350);
    safe();
    reportView('当前列表');
    const initialMark=header()?.state;
    if (initialMark==='partial' || initialMark==='checked') fail('页面已有订单勾选，请先取消勾选。');
    const initialFilters=filters();
    if (!tab(A)) {
      await chooseTab('待采购',()=>!!(tab(A) && tab(B) && tab(C)));
      reportView('待采购列表');
    }
    snapshot=filters();
    if (snapshot!==initialFilters) fail('切换到待采购后筛选条件有变化，请核对筛选再预检。');
    $('scope').textContent=scopeText();
    // 中断后当前页可能还保留上次提交前的内容，必须重新查三个分类。
    let quick=recovering?null:currentPagePlan();
    if (quick) {
      await delay(300); check();
      const confirm=currentPagePlan();
      if (!confirm || confirm.key!==quick.key || confirm.c!==quick.c || confirm.ids.join()!==quick.ids.join() || filters()!==snapshot)
        fail('预检期间列表变化，请等数据更新后再预检。');
      let ids=quick.ids;
      if (ids.length<quick.pg.total) {
        note('首屏显示 '+ids.length+' / '+quick.pg.total+' 单，正在向下核对。');
        ids=await pageIDs(quick.s,quick.pg);
        safe();
        const end=currentPagePlan();
        if (!end || end.key!==quick.key || end.c!==quick.c || [...quick.ids,...end.ids].some(id=>!ids.includes(id)))
          fail('滚动期间列表变化，请重新预检。');
      }
      quick.items=new Map(ids.map(id=>[id,quick.s]));
      if (quick.items.size!==quick.pg.total) fail('核对单号数与订单总数不符，请重新预检。');
      quick.counts.forEach((n,i)=>showCount(i,n));
      note('分类计数 '+quick.counts.join(' / ')+'，与待采购总数一致。');
      note('当前页已核齐 '+quick.items.size+' 单，无需逐个切换分类。','ok');
    } else note('逐个核对三个分类中的订单。');
    const items=quick?quick.items:await collect();
    if (!items.size) {
      compactText='暂无订单';
      status('三个状态都没有订单，无需操作。','ok'); return;
    }
    plan={items,at:Date.now(),snapshot};
    status('已核对 '+items.size+' 单。请确认当前店铺、日期和数量。','ok');
    $('progress').textContent='预检完成，未勾选或提交订单';
    note('核对通过 · '+items.size+' 个不同的系统单号 · 用时 '+((Date.now()-since)/1000).toFixed(1)+' 秒','ok');
    $('run').textContent=demo?'模拟执行 '+items.size+' 单':'启动并自动确认 '+items.size+' 单';
    note('范围已锁定。新出现的单号不会加入本次执行。','ok');
  }
  function scopeText(){
    const f=JSON.parse(snapshot)[0];
    const dates=f.filter(([k,v])=>/开始|结束/.test(k) && v).map(x=>x[1].slice(0,10));
    const store=f.find(([k,v])=>/店铺/.test(k) && v);
    return (store?store[1]:'按 ERP 当前店铺筛选')+(dates.length===2?' · '+dates.join(' 至 '):' · 当前日期范围');
  }
  const actionWord=x=>x.match(/立即支付|确认支付|确认付款|立即付款|去付款|去支付|支付密码|支付订单|提交支付|授权扣款|请立即付款|请先付款|请先支付|请付款|请支付|删除订单|作废订单|重新申请运单号|打回待审核/)?.[0];
  const riskDialog=x=>!!(actionWord(x) || errorWord(x));
  // 仅对采购过程中正在转圈、没有交互控件的进度窗口使用。
  // 统计栏标题“失败”可能先于数值出现。单独的标题既不代表失败，也不代表成功。
  function spinnerError(x) {
    const text=x.normalize('NFKC');
    const other=errorWord(text.replaceAll('失败',''));
    if (other) return other;
    if (!text.includes('失败')) return;
    // “成功 2 单 失败 -- 单”中 2 属于成功列。先分开相邻计数，再看失败前后的数值。
    const fields=text.replace(/(?:成功|已处理|已完成|剩余)[:为]?\d+(?:条|个|笔|单)?(?:订单)?/g,'|');
    const positiveCount=/失败(?:的)?(?:订单|任务|条目)?(?:数量|笔数|条数|个数|单数|数|共计|共)?[:为共计有了(\[【]*(?:0*[1-9]\d*|[一二三四五六七八九十百两]+(?:条|个|笔|单))|[1-9]\d*(?:条|个|笔|单)(?:订单|任务)?(?:已)?失败/;
    if (positiveCount.test(fields)) return '有失败记录';
    const rest=fields.replace(/失败(?:订单|任务)?(?:数量|笔数|条数|个数|单数|数)?[:为(\[]*(?:0+(?!\d)|--+|—+)|(?<!\d)0+(?:条|个|笔|单)(?:订单|任务)?失败/g,'');
    const explicit=rest.match(/(?:提交|采购|支付|付款|扣款|操作|下单|校验|验证|处理|创建|生成|获取|请求|加载|提交订单|确认订单|保存|申请|执行|匹配|网络连接|订单已|已)失败|失败原因|失败详情|失败[，,。!！:]*请(?:重试|检查|联系|重新)/);
    if (explicit) return explicit[0];
    // 未填、破折号或单独的统计标题只能进入等待分支，绝不据此确认。
  }
  const progressLayers=new WeakMap();
  // 只排除商品格中可定位的图片占位文字。其他加载错误、采购错误以及警告照常拦截。
  function purchaseText(d) {
    const x=dialogText(d);
    if (!x.includes('加载失败') || !d.matches('.el-drawer,.el-dialog,[role=dialog]')) return x;
    let imageErrors=0;
    for (const e of all('div,span,p,i',d)) {
      if (e.childElementCount || !/^(?:图片)?加载失败$/.test(txt(e)) || !show(e)) continue;
      const cell=e.closest('td,[role=cell],.el-table__cell');
      if (!cell || !/品名[：:]|货盘SKU[：:]|采购商品/.test(txt(cell)) ||
          e.closest('[role=alert],.el-alert,.el-message,.is-error')) continue;
      if (e.closest('.el-image,.el-image__error,[class*="image-error"],[class*="image-placeholder"]') ||
          /^(?:图片)?加载失败品名[：:]/.test(dialogText(cell))) imageErrors++;
    }
    if (!imageErrors || x.split('加载失败').length-1!==imageErrors) return x;
    return x.replace(/(?:图片)?加载失败/g,'');
  }
  function purchaseLayer(d) {
    const x=purchaseText(d);
    const action=actionWord(x);
    if (action) return {block:'采购窗口出现“'+action+'”，已停止。请核查 ERP。'};
    const passive=!d.matches('.el-drawer,[role=alertdialog],.el-message-box') &&
      !visible('button,[role=button],a[href],a.el-button,input:not([type=hidden]),select,textarea,iframe,[contenteditable=true]',d).some(onScreen);
    if (d.matches('[role=alertdialog],.el-message--error,.is-error') ||
        visible('.el-alert--error,.el-alert--warning,.el-message--error,.is-error,[role=alert]',d).length)
      return {block:'采购窗口有明确的警告或错误提示，已停止。请核查 ERP。'};
    const spinning=hasSpinner(d);
    const progress=passive && (spinning ||
      /正在|处理中|进行中|加载中|提交中|核对中|请稍[候等]|请耐心等待|请勿关闭|请不要关闭|任务进度|请勿刷新|请勿离开/.test(x));
    // 只移除过程说明中完整的条件短语。若同时存在真实的失败数、权限或库存问题，仍会拦截。
    let checkText=x;
    if (progress) checkText=x
      .replace(/(?:否则|以免|避免|(?:关闭|刷新|离开)(?:(?:此|本|当前|该)?(?:页面|窗口|弹窗|浏览器))?(?=可能|会|将))(?:可能)?(?:会|将)?(?:导致|造成|引起)?(?:本次)?(?:订单|数据|订单数据)?(?:提交订单|确认订单|提交|操作|采购|处理|任务|下单|发货|状态)?(?:失败|异常|错误)(?![：:\d])/g,'')
      .replace(/(?:不能|无法)(?:关闭|刷新|离开)(?:此|本|当前|该)?(?:页面|窗口|弹窗|浏览器)/g,'')
      .replace(/(?:当前操作|当前任务|操作|处理|任务|进度)(?:尚|还)?未完成(?=[，,。；;！!、]*请稍[等候])/g,'');
    const prior=progressLayers.get(d);
    // 退出动画可能先移除转圈图标，稍后再销毁弹窗。文字改变时立即按新内容判断。
    const leaving=passive && !spinning && prior && prior.text===x && Date.now()-prior.at<1200;
    const word=passive && spinning ? spinnerError(checkText) : leaving ? null : errorWord(checkText);
    if (word) return {block:'采购窗口提示含“'+word+'”，已停止。请核查 ERP。'};
    if (passive && spinning) progressLayers.set(d,{text:x,at:Date.now()});
    if (leaving) return {wait:'等待进度窗口完全关闭'};
    if (spinning) return {wait:'ERP 正在加载，等待转圈结束',unresolved:passive && checkText.includes('失败')};
    if (passive) return {wait:progress?'ERP 正在处理，等待进度窗口关闭':'等待无按钮提示关闭'};
    return {};
  }
  function orderCounts(x) {
    // 页脚同时有“订单数”和“商品采购总数”。只把订单数量同勾选的单号数比较。
    return Array.from(x.matchAll(/订单(?:总)?数(?:量)?[：:]?(\d+(?:,\d{3})*)/g),m=>Number(m[1].replace(/,/g,'')));
  }
  function describeDialogs() {
    const ds=dialogs();
    if (!ds.length) return;
    const summary=ds.slice(0,5).map(d=>{
      const x=purchaseText(d);
      const type=d.matches('.el-drawer')?'抽屉':d.matches('.el-message-box,[role=alertdialog]')?'提示框':'弹窗';
      const buttons=visible('button,[role=button],a.el-button',d).filter(onScreen);
      const known=buttons.map(txt).filter(x=>['确定','提交订单','确认订单','返回上一步','关闭','取消'].includes(x));
      const n=orderCounts(x)[0];
      const confirm=buttons.filter(b=>txt(b)==='确认订单');
      let state='';
      if (confirm.length===1) {
        const b=confirm[0],r=rect(b);
        const hit=document.elementFromPoint?.(r.left+r.width/2,r.top+r.height/2);
        state=disabled(b)?' · 确认按钮未启用':hit===host?' · 助手遮挡':b.contains(hit||null)?' · 确认可见':' · 确认按钮被遮挡';
      }
      const hitWord=actionWord(x)||errorWord(x);
      return type+'('+buttons.length+' 个按钮'+(hasSpinner(d)?' · 加载中':'')+(known.length?' · '+known.join('/'):'')+
        (n!==undefined?' · 订单数 '+n:'')+state+(hitWord?' · 匹配“'+hitWord+'”':'')+')';
    });
    note('页面可见 '+ds.length+' 层 · '+summary.join('、'));
  }
  function previousSheet(d,previous,ids) {
    const x=purchaseText(d);
    if (riskDialog(x) || !/发起采购|批量采购|订单信息/.test(x)) return false;
    const submit=button('提交订单',d);
    if (!submit || (!disabled(submit) && d!==previous)) return false;
    const counts=orderCounts(x);
    if (counts.some(n=>n!==ids.length) || (!counts.length && d!==previous)) return false;
    return !visible('button,[role=button],a.el-button',d).some(el=>onScreen(el) &&
      !disabled(el) && el!==submit && !['关闭','取消',''].includes(txt(el)));
  }
  function dialogFor(action,ids,previous=null,waitForLayout=fail) {
    const ds=dialogs();
    if (!ds.length || busy()) return;
    if (action==='确认订单') {
      const states=ds.map(purchaseLayer);
      const blocked=states.find(v=>v.block);
      if (blocked) fail(blocked.block);
      if (states.some(v=>v.wait)) return;
    }
    const found=ds.filter(d=>onScreen(button(action,d)));
    if (!found.length) return;
    const d=one(found,action+'弹窗');
    const x=purchaseText(d), b=button(action,d);
    if (action!=='确认订单' && ds.some(layer=>riskDialog(purchaseText(layer))))
      fail('弹窗包含错误、支付或其他非预期操作，已停止。');
    const others=ds.filter(o=>o!==d);
    if (action==='确认订单' && others.length===1 && others[0]===previous && !previousSheet(previous,previous,ids))
      return waitForLayout('上一步采购窗口还未退出');
    if (others.length && !(action==='确认订单' && previous && others.length===1 && previousSheet(others[0],previous,ids)))
      fail('还有其他可见弹窗，未点击“'+action+'”。请核对 ERP 页面和订单日志。');
    const expected={'确定':/运单号|面单申请|申请物流/,'提交订单':/采购|订单信息|订单确认|商品信息|订单金额|合计|系统单号/,
      '确认订单':/采购|确认提交|确定提交|确认下单|合计|商品信息|订单金额|系统单号|订单总额|提交订单|确认订单[？?]/,'关闭':/平台面单|下载|面单获取/};
    if (!expected[action].test(x)) fail('“'+action+'”弹窗内容无法核实，未继续。');
    if (disabled(b)) return;
    if (action==='关闭' && /正在|处理中|加载中|请稍候|请稍等|进行中/.test(x) && !/成功|已完成|已提交/.test(x)) return;
    const counts=orderCounts(x);
    const count=x.match(/(?:已选(?:择|中)?|选中的?|共计|共|本次(?:选择|申请|采购)?)[：:]?(\d+)(?:条|个|笔|单)(?!商品|产品|包裹|SKU)(?:订单)?/);
    if (action==='确认订单' && counts.length===1 && counts[0]===0)
      return waitForLayout('采购确认页订单数暂为 0');
    if (counts.some(n=>n!==ids.length) || (!counts.length && count && +count[1]!==ids.length))
      fail('弹窗订单数量与本次选中的 '+ids.length+' 单不符。');
    const numbers=Array.from(x.matchAll(/系统单号[：:]?([A-Za-z0-9_-]{9,45})/g),m=>m[1]).filter(idOK);
    if (numbers.some(n=>!ids.includes(n)) || (numbers.length && new Set(numbers).size!==ids.length))
      fail('弹窗系统单号与本批不符。');
    if (action==='确认订单') {
      if (!counts.length && !count && !numbers.length) return waitForLayout('确认页尚未显示订单数或系统单号');
      if (d.matches('.el-drawer') || x.includes('发起采购') || others.length) {
        if (!previous || (!counts.length && !numbers.length) || !/返回上一步|确定提交|确认提交/.test(x))
          return waitForLayout('尚未核实发起采购的确认步骤');
        const r=rect(b), hit=document.elementFromPoint?.(r.left+r.width/2,r.top+r.height/2);
        if (!hit || !b.contains(hit)) return waitForLayout(hit===host?'请拖开遮住确认订单按钮的助手':'确认订单按钮被遮挡或尚未就位');
      }
    }
    if (action==='关闭' && positive(B,x)) receipt=true;
    return {b,d,key:action+'-'+counts.join(',')+'-'+x.slice(-160)};
  }
  async function confirmStep(action,ids,s,previous=null,partial=false) {
    let entered=0, layoutSince=0, lastReason='',waiting=0, lastButton, lastLayer, generation=0, waitingLayer='';
    const waitForLayout=reason=>{
      if (action!=='确认订单') fail(reason);
      layoutSince ||= Date.now();
      if (reason!==lastReason) {
        lastReason=reason;
        note(reason+'，暂不点击。');
        describeDialogs();
        status(reason+'，正在等页面就绪。');
      }
      if (Date.now()-layoutSince>(/遮挡|拖开/.test(reason)?12000:orderWait(ids.length))) fail(reason+'，未点击确认订单。请核查采购记录。');
    };
    const ready=await until('等待“'+action+'”弹窗',()=>{
      // 等候抽屉滑入、上一步退出和底部汇总渲染完毕，再决定是否可以继续。
      if (action==='确认订单') {
        const ds=dialogs();
        const states=ds.map(purchaseLayer);
        const block=states.find(r=>r.block);
        if (block) fail(block.block);
        const pause=states.find(r=>r.wait);
        if (pause) {
          entered=0; waiting=0; layoutSince=0;
          if (waitingLayer!==pause.wait) {
            waitingLayer=pause.wait;
            status(pause.wait+'，不会重复提交。');
            note(pause.wait+'，暂停所有点击。'+(pause.unresolved?'进度窗口含“失败”字样，暂未发现明确失败结果。':''));
            describeDialogs();
          }
          return;
        }
        if (busy()) {entered=0;waiting=0;return;}
        if (waitingLayer) {
          waitingLayer=''; lastReason='';
          status('提示已消失，重新核对订单数和确认按钮。');
          note('提示已消失，重新核对确认页。');
        }
        if (!ds.some(d=>visible('button,[role=button],a.el-button',d).some(b=>txt(b)===action && onScreen(b) && !disabled(b)))) {
          entered=0;
          waiting ||= Date.now();
          if (Date.now()-waiting>5000 && !lastReason) {
            lastReason='等待 ERP 显示可用的确认订单按钮，不会重复提交。';
            note(lastReason); status(lastReason); describeDialogs();
          }
          return;
        }
        entered ||= Date.now();
        if (Date.now()-entered<800) return;
      }
      const match=dialogFor(action,ids,previous,waitForLayout);
      if (!match) return;
      if (match.b!==lastButton || match.d!==lastLayer) {
        generation++;
        lastButton=match.b;
        lastLayer=match.d;
      }
      return {...match,content:match.key,key:generation+'-'+match.key};
    },520,orderWait(ids.length),true);
    safe(s,true);
    const match=dialogFor(action,ids,previous);
    if (!match || match.key!==ready.content || match.b!==ready.b || match.d!==ready.d)
      fail('弹窗已变化，未点击“'+action+'”。');
    if (action==='确认订单') note('确认页已核对本次 '+ids.length+' 笔订单。');
    if (action!=='关闭') {
      ownRecord();
      receipt=false;
      saveMarker(action,ids.length,{partial});
      if (action==='提交订单') submittedPage={raw:JSON.stringify(pending),ids:[...ids],scope:snapshot};
    }
    tap(match.b);
    note('已点击“'+action+'”一次');
    return match.d;
  }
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
  /* PURCHASED */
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
          status('已点击确认订单，等待 ERP 处理完成和采购回执。');
          note('确认后出现进度窗口，等待回执，不会重复点击。');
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
          // 先做完预检清单；前一批没收到回执时，后到的通用提示不能替前一批作证。
          if (!receipt || pending.prior) {
            if (scope.waiting && !scope.allAttempted()) {
              note('原单已移出，缺少独立回执，保留单号到最后一次核对。');
              return new Set();
            }
            if (!pending.prior) {
              const untilReceipt=Math.min(deadline,Date.now()+1200);
              while (!receipt && Date.now()<untilReceipt) { await delay(180); check(); }
              safe(s);
              checkFailures();
              if (receipt) return;
            }
            const lookup=scope.waiting?{...batch,ids:scope.waiting()}:batch;
            task='本轮确认结束，核对采购结果';
            note('本轮原单均已点确认并移出待提交采购。停止发货操作，只核对一次结果。');
            // 分类切换、加载、滚动、翻页和返回待采购共用同一个期限。绝不延长到下一轮。
            lookupUntil=Date.now()+45000;
            try { return await verifyPurchased(lookup,scope,checkFailures); }
            catch(e) { fail('采购回执无法单独核实。'+e.message); }
            finally { lookupUntil=0; }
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
  async function perform(s,batch,scope) {
    const ids=batch.ids;
    task=labels[s]+' '+ids.length+' 单';
    ownRecord();
    scope.checkFailures();
    await selectPage(s,batch);
    ownRecord();
    scope.checkFailures();
    const trigger=requireButton(labels[s]);
    batch.failed=failureCount(s);
    receipt=false;
    saveMarker(labels[s],ids.length);
    tap(trigger); note('已点击“'+labels[s]+'”一次');
    if (s===A) await confirmStep('确定',ids,s);
    if (s===B) await confirmStep('关闭',ids,s);
    if (s===C) {
      const first=await confirmStep('提交订单',ids,s,null,!!batch.pageIds);
      await confirmStep('确认订单',ids,s,first);
      submittedPage=null;
      scope.confirmed(ids);
    }
    const matched=await after(s,batch,scope);
    check();
    ownRecord();
    if (s===C) scope.verified(matched||ids);
    keepUnverified(scope.waiting().length);
    note(s===B?'面单弹窗已关闭，继续核对采购状态。':ids.length+' 单已移出“'+s+'”。','ok');
    task='';
  }
  let runSummary='';
  async function execute(fresh=false) {
    if (!plan) fail('请先预检。');
    const {items:expected,at}=plan; snapshot=plan.snapshot; plan=null;
    if (Date.now()-at>15*60000) fail('预检时间已超过 15 分钟，请重新预检。');
    safe();
    if (!fresh) {
      $('progress').textContent='正在复核全部单号，尚未提交';
      note('启动前复核 '+expected.size+' 单，检查是否已手动处理。');
    }
    const deferred=new Set();
    const items=fresh?expected:await stableList('待采购',()=>collect(expected,deferred));
    if (deferred.size) note('启动复核时发现 '+deferred.size+' 个新单号，已排除，仍按预检的 '+items.size+' 单执行。');
    if (marker()) fail('其他窗口已有待核查操作，已停止。');
    $('progress').textContent='已复核 '+items.size+' 单，正在自动处理';
    const done=new Set(), used=stages.map(()=>new Set()), attempted=used[2];
    const baseline=failureCount(C);
    let step='处理中';
    const progress=()=>{
      runSummary='本批 '+items.size+' 单 · 已核实 '+done.size+' · 已点确认待核实 '+(attempted.size-done.size)+' · 未点确认 '+(items.size-attempted.size);
      $('progress').textContent=runSummary;
      compactText=(attempted.size>done.size?'已点确认':step)+' '+attempted.size+'/'+items.size;
      renderCompact();
    };
    const scope={
      wasConfirmed:id=>attempted.has(id),
      confirmed(ids) { for (const id of ids) attempted.add(id); progress(); },
      verified(ids) { for (const id of ids) done.add(id); progress(); },
      waiting:()=>[...attempted].filter(id=>!done.has(id)),
      allAttempted:()=>attempted.size===items.size,
      checkFailures() {
        const now=failureCount(C);
        if (baseline!==null && now!==null && now>baseline) fail('ERP 的采购失败订单数增加，请先核查失败列表。');
      },
      defer(s,ids) {
        const before=deferred.size;
        for (const id of ids) if (!items.has(id)) deferred.add(id);
        if (deferred.size>before) note('“'+s+'”发现 '+(deferred.size-before)+' 个预检外单号，留到下次预检。本批仍为 '+items.size+' 单。');
      }
    };
    progress();
    note('开始处理已预检的 '+items.size+' 单。');
    let lastProgress=Date.now(),interval=1200;
    async function nextBatch(s,index) {
      let p=await openStage(s);
      scope.checkFailures();
      while (p.total) {
        const batch=await batchOn(s,p);
        const pageIds=batch.ids;
        scope.defer(s,pageIds);
        const original=pageIds.filter(id=>items.has(id));
        if (original.some(x=>attempted.has(x) || stages.indexOf(items.get(x))>index))
          fail('出现已经处理过或状态倒退的订单，请核查。');
        const ids=original.filter(id=>!used[index].has(id));
        if (s!==B && ids.length!==original.length) fail('检测到重复单号，已阻止再次提交。');
        if (!ids.length) {
          if (p.more) { p=await nextPage(s,p); continue; }
          return;
        }
        if (ids.length!==pageIds.length) {
          batch.pageIds=pageIds;
          batch.ids=ids;
          note('“'+s+'”同页只勾本批 '+ids.length+' 单，跳过 '+(pageIds.length-ids.length)+' 单。');
        }
        return batch;
      }
    }
    async function processStage(s,index) {
      step=['申请运单','下载面单','采购中'][index];
      progress();
      while (true) {
        const batch=await stableList(s,()=>nextBatch(s,index));
        if (!batch) return;
        await perform(s,batch,scope);
        if (s!==C) batch.ids.forEach(x=>used[index].add(x));
        if (s===C && scope.waiting().length) {
          note(runSummary+'。'+(scope.allAttempted()?'':'继续处理其余原单，待核单不会再提交。'));
        }
        lastProgress=Date.now(); interval=1200;
        progress();
        if (s===B || !batch.more || scope.allAttempted()) return;
      }
    }
    await processStage(A,0);
    while (!scope.allAttempted()) {
      await processStage(B,1);
      await processStage(C,2);
      if (scope.allAttempted()) break;
      const left=items.size-attempted.size;
      if (Date.now()-lastProgress>=orderWait(left)) {
        fail('仍有 '+left+' 单未进入或未完成采购，请检查运单和失败列表。不会重复提交。');
      }
      status('还有 '+left+' 单在等待状态变化，仅刷新查询');
      await delay(interval);
      interval=Math.min(15000,interval*1.7);
    }
    if (done.size!==items.size)
      fail('本轮发货操作已结束，仍有 '+(items.size-done.size)+' 单待核查。已停止查询，请看 ERP 订单日志，勿重复提交。');
    compactText='已完成 '+done.size+' 单';
    status(done.size+' 单已执行到确认订单，并移出待提交采购。','ok');
    if (deferred.size) $('progress').textContent='已核对本批 '+done.size+' 单。另有 '+deferred.size+' 个预检外单号，未处理。';
    note(runSummary+'。已完成本批，请在 ERP 核对已采购和失败列表。','ok');
  }
  let displayedMarker=null, waitingForUser=false;
  /* RESUME */
  // 恢复只等用户处理遗留窗口和勾选。此处不操作弹窗、不选择订单，不重放提交。
  async function waitForCleanList(unchanged) {
    let last='', stable=0;
    const deadline=Date.now()+limitMs();
    waitingForUser=true;
    try {
      while (true) {
        check();
        unchanged();
        const ds=dialogs();
        let hint='';
        if (ds.length) {
          const d=ds[0];
          const purchase=ds.length===1 && d.matches('.el-drawer,[role=dialog]') &&
            /发起采购/.test(dialogText(d)+d.getAttribute('aria-label')) && button('取消',d);
          if (!purchase) fail('ERP 还有未处理的弹窗，请先核查并关闭。未点击任何订单按钮。');
          if (button('确认订单',d)) hint='已到采购确认页。请先核对订单日志，处理并关闭“发起采购”窗口。不要重复提交。';
          else if (button('提交订单',d)) hint='请先核对订单日志，再用“发起采购”窗口右上角的 × 关闭窗口。无需再次提交。';
          else fail('采购窗口的步骤不明确，请先核查并关闭窗口。');
        } else if (busy()) {
          hint='等待 ERP 加载完成。';
        } else {
          const mark=header()?.state;
          if (mark==='checked' || mark==='partial')
            hint='列表仍有勾选。请取消已选订单，让表头方框变空。';
        }
        if (!hint) {
          if (!last) return;
          stable ||= Date.now();
          if (Date.now()-stable>=650) {
            note('已回到未勾选的订单列表，自动继续预检。');
            return;
          }
        } else {
          stable=0;
          if (hint!==last) {
            last=hint;
            status(hint);
            renderCompact();
            $('progress').textContent='已在等待，处理好后自动预检。无需再点按钮，不会自动采购。';
            note(hint);
            if (ds.length) describeDialogs();
          }
        }
        if (Date.now()>=deadline) fail('等待页面就绪超时，中断保护仍有效。'+last);
        await delay(260);
      }
    } finally { waitingForUser=false; renderCompact(); }
  }
  // 收起栏与完整面板共用任务、预检清单和中断保护。它不提供解除中断的快捷入口。
  let compactText='';
  const quickBar=()=>$('body').hidden;
  function renderCompact() {
    const folded=quickBar(), state=$('compactState'), launch=$('compactStart'), halt=$('compactStop');
    const review=!!displayedMarker || !!resumeReview;
    const bad=$('status').classList.contains('bad');
    const blocked=review || (bad && !stopped);
    $('grip').classList.toggle('compact',folded);
    $('name').hidden=folded;
    state.hidden=!folded;
    launch.hidden=launch.disabled=!folded || running || blocked;
    halt.hidden=!folded || !running;
    halt.disabled=halt.hidden || stopped;
    if (!folded) return;
    launch.textContent=demo?'一键模拟':'一键发货';
    launch.title=demo?'仅处理演练订单':(plan?'按预检清单处理 '+plan.items.size+' 单':'预检当前筛选的订单')+'并自动确认采购，可能产生费用';
    let text=compactText||$('name').textContent;
    let tone='';
    if (running) {
      if (stopped) text='停止中';
      else if (waitingForUser) text='请展开处理';
    } else if (blocked) {
      text=review?'待核查 · 请展开':'已暂停 · 请展开';
      tone='bad';
    } else if (stopped) {
      text='已停止';
    } else if (plan) {
      text='已预检 '+plan.items.size+' 单';
    } else if (compactText) {
      tone='ok';
    } else if ($('setupHint').textContent) {
      text='需重载扩展 · 展开';
      tone='bad';
    }
    const edge=$('edgeTab');
    if (state.textContent!==text) state.textContent=text;
    state.dataset.tone=tone;
    state.title=(!running && review && $('notice').textContent) || runSummary || $('status').textContent;
    const progress=text.match(/\d+\/\d+/)?.[0];
    let label=demo?'模拟':'发货';
    if (running) label=stopped?'停止中':waitingForUser?'待处理':progress?.length<=5?progress:'运行中';
    else if (blocked) label=review?'待核查':'暂停';
    else if (stopped) label='已停止';
    else if (plan) label='已预检';
    else if (tone==='bad') label='需重载';
    else if (tone==='ok') label=text==='暂无订单'?'无订单':'完成';
    edge.dataset.tone=running?(waitingForUser?'bad':'busy'):tone;
    $('edgeLabel').textContent=label;
    edge.setAttribute('aria-label','发货助手，'+text+'，悬停或点击显示快捷栏');
  }
  function controls() {
    const interrupted=marker();
    displayedMarker=interrupted?JSON.stringify(interrupted):null;
    $('preview').disabled=running||!!interrupted;
    $('run').disabled=running||!plan||!!interrupted;
    $('run').hidden=!plan || !!interrupted;
    $('auto').hidden=running||!!plan||!!interrupted;
    $('auto').disabled=$('auto').hidden;
    if (demo) $('auto').textContent='一键模拟预检和确认';
    $('stop').disabled=!running;
    $('timeout').disabled=running;
    $('clear').hidden=!interrupted||running;
    $('dismiss').disabled=running;
    if (!plan&&!running) $('run').textContent=demo?'模拟执行':'启动并自动确认';
    resumeControls(interrupted);
    $('autoRecovery').hidden=!interrupted||running||!!resumeReview||!!dialogs().length;
    $('autoRecovery').disabled=$('autoRecovery').hidden;
    $('notice').textContent=interrupted&&!running && !resumeReview?(interrupted.held?'本轮还有 '+interrupted.count+' 单已点确认，结果未核实。':'上次在 '+interrupted.time+' 操作“'+interrupted.action+'” '+interrupted.count+' 单，结果未核实。')+
      (interrupted.prior?'另有前批 '+interrupted.prior+' 单已点确认待核实。':'')+
      (interrupted.partial?'上次只选了本页部分订单，无法按整页续接。请核对原确认页和 ERP 记录，不要重复提交。':
       resumeAvailable(interrupted)?'若仍在确认页，请核对本页后继续，无需再次提交。':'请先查 ERP 订单日志。已尝试的确认不会自动重试。'):'';
    renderCompact();
  }
  function stop() {
    if (!running) return;
    stopped=true;
    status('停止中，不会再执行新的操作。','bad');
    $('stop').disabled=true;
    renderCompact();
  }
  function trackUser(e) {
    if (!running || !e.isTrusted || e.composedPath().includes(host)) return;
    if (waitingForUser && !submitting) return;
    if (e.type==='keydown' && !e.isComposing) {
      const switchKey=(e.ctrlKey || e.metaKey) && !e.altKey &&
        (['Tab','PageUp','PageDown'].includes(e.key) || /^[1-9tTnN]$/.test(e.key));
      if (switchKey || (e.altKey && e.key==='Tab')) return;
    }
    if (!submitting && (e.type==='wheel' || (e.type==='keydown' && ['Control','Shift','Alt','Meta','Tab','PageUp','PageDown','ArrowUp','ArrowDown','Home','End'].includes(e.key)))) return;
    if (e.type!=='keydown' || !['Shift','Alt','Control','Meta'].includes(e.key)) stop();
  }
  // 只向本扩展发送本次运行的标识，不发送订单号、店铺或页面内容。
  async function enableBackgroundFrames() {
    if (demo || !globalThis.chrome?.runtime?.sendMessage) return;
    const run=crypto.randomUUID();
    const finish=()=>document.dispatchEvent(new Event('wm-stop-frames-'+run));
    try {
      const ready=await chrome.runtime.sendMessage({type:'wm-start-frames',run});
      if (!ready) note('后台画布辅助未启用。若页面重绘缓慢，请切回订单页。');
    } catch {
      note('扩展未响应后台画布请求，建议保持订单页可见。');
    }
    return finish;
  }
  async function start(live,recovery=null,resumeMode='',auto=false) {
    if (running) return;
    if (live && !demo && document.hidden) {
      status('请在订单页启动本次任务。启动后可切到其他标签页。','bad');
      renderCompact();
      return;
    }
    const approved=resumeReview, priorMarker=displayedMarker;
    runSummary='';
    compactText=resumeMode?'核对确认页':recovery?'核查中':live&&!auto?'复核中':'预检中';
    $('elapsed').textContent='0 秒';
    resumeReview=null;
    running=true; submitting=live; stopped=false; observedError=''; task=''; phase=recovery?'正在核对上次中断':live?'正在启动':'准备预检'; since=Date.now();
    if (resumeMode) {
      plan=null; snapshot='';
      phase=live?'正在复核本页确认信息':'正在读取原采购确认页';
      $('progress').textContent=live?'仅续接当前页的确认动作':'本步只读，不提交或确认采购';
      note(phase);
    } else if (!live || auto) {
      plan=null;
      if (!recovery) $('log').replaceChildren();
      $('progress').textContent=auto?'正在预检，核对通过后会自动确认采购。可随时停止。':'预检不会勾选、申请或提交';
      note('西之月发货助手 '+VERSION+' · '+(demo?'离线演练':'ERP 订单管理'));
      if (recovery) note('已选择核查后重新预检，重新读取三个分类，不重放上次的操作。');
    }
    controls();
    const obs=listen();
    let finishFrames;
    timer=setInterval(()=>{$('elapsed').textContent=seconds()+' 秒';},500);
    const locked=async lock=>{
      if (!lock) fail('已有另一个窗口在执行，请勿同时运行。');
      check();
      finishFrames=await enableBackgroundFrames();
      check();
      if (resumeMode) return continueDrawer(resumeMode,priorMarker,approved);
      if (auto) {
        const unchanged=()=>{
          check();
          if ((marker()?JSON.stringify(marker()):null)!==recovery)
            fail('中断记录已变化，已停止一键发货。');
        };
        unchanged();
        ensureNoDialog();
        note('一键发货已启动，预检通过后自动执行当前筛选的订单。');
        await preview(true);
        safe();
        unchanged();
        if (recovery) { saveMarker(null); submittedPage=null; }
        if (!plan) {
          $('progress').textContent='没有需要处理的订单，未提交。';
          return;
        }
        return execute(true);
      }
      if (recovery && !live) {
        const unchanged=()=>{
          if (JSON.stringify(marker())!==recovery) fail('中断记录已变化，请查看最新提示后再核查。');
        };
        unchanged();
        await waitForCleanList(unchanged);
        check();
        unchanged();
        $('progress').textContent='正在重查三个分类，预检不会勾选、申请或提交';
        await preview(true);
        safe();
        unchanged();
        saveMarker(null);
        submittedPage=null;
        note('重新预检已完成，中断提示已解除。没有自动启动。','ok');
        return;
      }
      if (marker()) fail('上一次操作结果待核查。');
      if (live) await execute(); else await preview();
    };
    try {
      if (demo) await locked(true);
      else {
        if (!navigator.locks?.request) fail('当前环境不支持跨标签防重，请使用 Edge 或 Chrome。');
        await navigator.locks.request(ROOT,{ifAvailable:true},locked);
      }
    } catch(e) {
      plan=null; resumeReview=null;
      const where=task||phase;
      status(e.message||'执行出错，请核查 ERP。','bad');
      if (recovery && !auto) $('progress').textContent='预检未完成，中断保护仍有效。没有重放上次操作。';
      if (auto) $('progress').textContent='一键发货已停止。请查看上方原因和运行记录。';
      if (runSummary) { $('progress').textContent=runSummary; note(runSummary); }
      if (resumeMode) $('progress').textContent='续接已停止。请核查 ERP 记录，勿重复提交。';
      note('已停在 '+where+' · '+(e.message||'未知错误'),'bad');
      describeDialogs();
      reportView('停止检查');
      if (live || !$('log').querySelector('[data-incident]')) {
        for (const row of $('log').querySelectorAll('[data-incident]')) row.removeAttribute('data-incident');
        for (const row of Array.from($('log').children).slice(-18)) row.dataset.incident='1';
      }
    } finally {
      finishFrames?.();
      obs.disconnect(); running=false; submitting=false; clearInterval(timer); $('elapsed').textContent=seconds()+' 秒';
      if (resumeMode && !marker()) compactText=live?'续接完成':'';
      controls();
    }
  }
  $('preview').onclick=()=>start(false);
  $('auto').onclick=()=>{if (!running && !displayedMarker && !plan) start(true,null,'',true);};
  $('autoRecovery').onclick=()=>{if (!running && displayedMarker && !$('autoRecovery').hidden) start(true,displayedMarker,'',true);};
  $('run').onclick=()=>start(true);
  $('stop').onclick=stop;
  $('compactStart').onclick=e=>{
    if (running || displayedMarker || !quickBar() || $('compactStart').disabled || e.detail>1) return;
    // 已有预检结果时只启动原清单，不把之后进来的新单加入本轮。
    $(plan?'run':'auto').click();
  };
  $('compactStop').onclick=()=>{
    if (quickBar() && running && !stopped) stop();
  };
  $('clear').onclick=()=>{ if (!running && displayedMarker) start(false,displayedMarker); };
  $('logs').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob(['\ufeff'+Array.from($('log').children,e=>e.textContent).join('\r\n')],{type:'text/plain;charset=utf-8'}));
    a.download='西之月运行记录-'+Date.now()+'.txt'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  };
  for (const event of ['pointerdown','keydown','wheel']) document.addEventListener(event,trackUser,true);
  const visibility=()=>{
    if (running && !stopped) note(document.hidden?'已切到后台，继续处理原清单。':'已回到订单页，任务继续。');
  };
  // 切标签只改变可见性。真正离开页面时作废任务，缓存恢复也不重放。
  const leave=()=>{
    plan=null; resumeReview=null; stop();
    if (!demo) disposePanel();
  };
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('pagehide',leave);
  function releasePanel() {
    // 在同一文档切到其他菜单也算离开。运行中不能从订单页强制关闭助手。
    if (!demo && (!url() || !host.isConnected)) leave();
    else if (!running) disposePanel();
  }
  function disposePanel() {
    host.removeEventListener('wm-release-panel',releasePanel);
    for (const event of ['pointerdown','keydown','wheel']) document.removeEventListener(event,trackUser,true);
    document.removeEventListener('visibilitychange',visibility);
    window.removeEventListener('pagehide',leave);
    disposeDrag();
    host.remove();
  }
  $('dismiss').onclick=()=>{
    if (running) return;
    onDismiss?.();
    releasePanel();
  };
  host.addEventListener('wm-release-panel',releasePanel);
  /* DRAG */
  try {
    controls();
    if (resumeAvailable(marker())) {
      status('上次停在提交之后，请先核实 ERP 采购记录。');
      $('progress').textContent='若“确认订单”页还开着，点“从确认页继续”先核对，暂不执行。';
    } else if (marker()?.action==='确认订单') {
      status('上次已尝试确认，结果未核实，请勿重复提交。','bad');
      $('progress').textContent='先到 ERP 的已采购、采购失败和订单日志核实原单，再重新预检。';
    }
  } catch(e) {status(e.message,'bad'); $('preview').disabled=true; renderCompact();}

