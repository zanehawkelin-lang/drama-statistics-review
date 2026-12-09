(() => {
  'use strict';
  const M=window.PSPModel, P=window.PSPPageScopes, $=s=>document.querySelector(s);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const opt=(v,t,s)=>`<option value="${esc(v)}"${v===s?' selected':''}>${esc(t)}</option>`;
  const tag=(text,type='info')=>`<span class="tag tag-${type}">${esc(text)}</span>`;
  const now=()=>new Date().toLocaleString('sv-SE',{timeZone:'Asia/Shanghai',hour12:false}).slice(0,16);
  const KEY='dramavideo-payment-sites-demo-v1';
  const SPLIT_KEY=KEY+'-split-rules', BOOK_KEY=KEY+'-method-plans-v1', Plans=window.PaymentPlans;
  const skuCategoryLabels={coins:'金币产品',membership:'会员产品',drama:'单本解锁产品'};
  const skuBenefitColumns={coins:['金币数','赠币数','赠币有效期'],membership:['会员权益','会员时长'],drama:['解锁权益']};
  const skuNameExamples={
    coins:{once:'例如 1,200 金币',subscription:'例如 金币周包'},
    membership:{once:'例如 30 天会员',subscription:'例如 VIP 月度订阅'},
    drama:{once:'例如 解锁整部剧'}
  };
  const skuPageSizes=[10,20,50];
  const skuMoney=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
  const sourceName={global:'全局默认',site:'站点覆盖',link:'链接指定',split:'站点分流',plan:'支付方案',weighted:'按比例分流',whitelist:'白名单测试'};
  const sourceTag=r=>tag(sourceName[r.source]||'待配置',r.source==='link'?'success':['site','split'].includes(r.source)?'primary':'info');
  function cycleLabel(sku){
    const {cycleDays,duration,unit}=sku.benefit;
    return sku.kind==='membership'?duration+' '+M.memberUnits[unit]:cycleDays+' 天';
  }
  function price(sku){
    const first=sku.currency+' '+sku.price.toFixed(2);
    if(sku.type==='subscription')return '首期 '+first+'，每 '+cycleLabel(sku)+'续费 '+sku.currency+' '+sku.renewalPrice.toFixed(2);
    return first;
  }
  let data=load();
  data.splitRules=loadSplitRules(data);
  data.paymentBook=readStoredBook()||Plans.migrate(data,M);
  const site=id=>M.get(data.sites,id),template=id=>M.get(data.templates,id);
  const scopes=loadPageScopes();
  const skuEntry=/\/sku\/(?:index\.html)?$/.test(location.pathname);
  const ui={page:skuEntry?'products':'payment',orderScope:'public',search:'',skuStatus:'all',skuCategory:'coins',skuPage:1,skuPageSize:10,linkSearch:'',linkStatus:'all',linkForm:null,campaignDraft:null,templateAudience:'default',skuEditor:null,validated:null};
  Object.defineProperty(ui,'site',{get:()=>scopes.get(ui.page),set:value=>scopes.set(ui.page,value)});
  let modalFocus,toastTimer,activeCheckout=null,coverageRequest=null;
  const capabilityScript=document.querySelector('script[src^="site-capabilities.js"]');
  const hostedSku=/^https?:$/.test(location.protocol)&&skuEntry;
  const coverageSource=capabilityScript?.src||(hostedSku?new URL('../site-capabilities.js',location.href).href:'');
  const planUI=window.createPaymentPlanUI({data:()=>data,scope:()=>ui.site,now,esc,opt,tag,table,modal,heading,problems,close:closeModal,toast,refresh:render,commit:commitBook,checkout:openTestCheckout,refund:refundTest,reset,syncCoverage:syncSiteCoverage,canSyncCoverage:!!coverageSource});
  function syncSiteCoverage(){
    if(!coverageSource)return Promise.resolve(Plans.useSiteCoverage(window.DramaVideoSiteCapabilities));
    if(coverageRequest)return coverageRequest;
    const previous=window.DramaVideoSiteCapabilities;
    coverageRequest=new Promise(resolve=>{
      const script=document.createElement('script'),url=new URL(coverageSource);
      url.searchParams.set('sync',String(Date.now()));
      function finish(ok){
        clearTimeout(timer);script.onload=script.onerror=null;script.remove();resolve(ok);
      }
      const timer=setTimeout(()=>finish(false),6000);
      script.onload=()=>finish(window.DramaVideoSiteCapabilities!==previous&&Plans.useSiteCoverage(window.DramaVideoSiteCapabilities));
      script.onerror=()=>finish(false);
      script.src=url.href;document.head.append(script);
    }).finally(()=>{coverageRequest=null;});
    return coverageRequest;
  }
  function readStoredBook(){
    try{const stored=JSON.parse(localStorage.getItem(BOOK_KEY)||'null');return Plans.validBook(stored)?stored:null;}catch(_){return null;}
  }
  function refreshBook(){const current=readStoredBook();if(current)data.paymentBook=current;}
  function commitBook(next,expected){
    refreshBook();
    if(data.paymentBook.revision!==expected){
      closeModal();render();toast('配置已在其他窗口更新，请重新打开后编辑。',true);return false;
    }
    try{localStorage.setItem(BOOK_KEY,JSON.stringify(next));}
    catch(_){toast('此浏览器未能保存更改，请检查本地存储。',true);return false;}
    data.paymentBook=next;return true;
  }
  window.addEventListener('storage',e=>{
    if(e.key===BOOK_KEY){refreshBook();if(!$('#modalRoot').firstElementChild)render();}
    if(e.key===KEY&&e.newValue){refreshShared();if(!$('#modalRoot').firstElementChild)render();}
  });

  function refreshShared(){
    const shared=load();
    data={...shared,splitRules:loadSplitRules(shared),paymentBook:readStoredBook()||data.paymentBook};
  }
  function loadPageScopes(){
    let saved=null,legacy=null;
    try{saved=JSON.parse(localStorage.getItem(KEY+'-scopes')||'null');legacy=localStorage.getItem(KEY+'-scope');}catch(_){}
    return P.create(data.sites.map(s=>s.id),saved,legacy);
  }
  function persistPageScopes(){try{localStorage.setItem(KEY+'-scopes',JSON.stringify(scopes.snapshot()));}catch(_){}}
  function isPaymentPage(){return P.group(ui.page)==='payment';}
  function legacySeedSkuId(id){
    if(/^(mini|prutora|dramazas|dramuzi)-500$/.test(id))return 'dv-500';
    if(/^(prutora|dramazas|dramuzi)-vip$/.test(id))return 'dv-vip';
    return id;
  }

  function restorePanel(panel,legacyDramaIds,version){
    if(!Array.isArray(panel?.skus))return panel;
    const moved=Object.fromEntries(panel.skus.filter(id=>legacyDramaIds.has(id))
      .map(id=>[id,[legacyDramaIds.get(id)]]));
    const restored=Object.keys(moved).length?{...panel,dramaScopes:{...moved,...panel.dramaScopes}}:panel;
    if(version!==6)return restored;
    return {...restored,skus:[...new Set(restored.skus.map(legacySeedSkuId))],
      recommendedSku:legacySeedSkuId(restored.recommendedSku??'')};
  }

  function load(){
    const base=M.seed();
    try {
      const raw=localStorage.getItem(KEY);
      if(!raw||raw.length>350000) return base;
      const d=JSON.parse(raw), idOK=x=>typeof x==='string'&&/^[a-z0-9_-]{1,50}$/.test(x);
      const textOK=(x,n=80)=>typeof x==='string'&&x.length<=n;
      const strings=a=>Array.isArray(a)&&a.every(x=>textOK(x,160));
      const unique=a=>new Set(a.map(x=>x.id)).size===a.length;
      if(![6,7,8,9].includes(d.version)||!['channels','accounts','rules','links','orders'].every(k=>Array.isArray(d[k]))) return base;
      if(d.channels.length>8||d.accounts.length>40||d.rules.length>30||d.links.length>50||d.orders.length>30) return base;
      if(!d.channels.every(c=>idOK(c.id)&&M.providers.includes(c.provider)&&textOK(c.name,60)&&typeof c.enabled==='boolean')||!unique(d.channels)||new Set(d.channels.map(c=>c.provider)).size!==d.channels.length) return base;
      if(!d.accounts.every(a=>idOK(a.id)&&d.channels.some(c=>c.id===a.channelId)&&textOK(a.name,60)&&textOK(a.code,60)&&typeof a.enabled==='boolean'&&strings(a.siteIds)&&a.siteIds.every(id=>base.sites.some(s=>s.id===id))&&['types','methods','currencies','regions'].every(k=>strings(a[k]))&&['live','test'].includes(a.environment))||!unique(d.accounts)) return base;
      if(new Set(d.accounts.map(a=>a.channelId+'|'+a.environment+'|'+a.code.toLowerCase())).size!==d.accounts.length) return base;
      const storedSkus=d.version===6?base.skus:d.skus;
      if(!Array.isArray(storedSkus)||storedSkus.length>M.maxSkus||!unique(storedSkus)) return base;
      const skus=[],legacyDramaIds=new Map();
      for(const raw of storedSkus){
        if(!idOK(raw.id)||!textOK(raw.code,40)||!raw.code||raw.currency!=='USD') return base;
        const result=M.skuFields(base,raw,{restoring:true});
        if(result.issues.length) return base;
        if(raw.kind==='drama'&&raw.benefit?.mode==='fixed'){
          const drama=M.siteDramas(base,raw.site).find(item=>item.title===raw.benefit.title);
          if(drama)legacyDramaIds.set(raw.id,drama.id);
        }
        if(typeof raw.note==='string'&&raw.note)result.sku.note=raw.note;
        skus.push(result.sku);
      }
      if(new Set(skus.map(s=>s.code)).size!==skus.length) return base;
      if(!d.accounts.every(a=>a.siteMethods&&typeof a.siteMethods==='object'&&Object.entries(a.siteMethods).every(([id,methods])=>a.siteIds.includes(id)&&strings(methods)&&methods.every(m=>a.methods.includes(m))))) return base;
      const pairOK=r=>d.accounts.some(a=>a.id===r.accountId&&a.channelId===r.channelId);
      if(!pairOK(d.globalDefault)) return base;
      if(!d.rules.every(r=>idOK(r.id)&&textOK(r.name,60)&&typeof r.enabled==='boolean'&&strings(r.siteIds)&&r.siteIds.every(id=>base.sites.some(s=>s.id===id))&&pairOK(r))||!unique(d.rules)) return base;
      if(d.templates!==undefined&&!Array.isArray(d.templates)) return base;
      const storedTemplates=d.version===6?[...base.templates,...(d.templates||[]).filter(t=>t?.sourceId)]:d.templates;
      if(!Array.isArray(storedTemplates)||storedTemplates.length>M.maxTemplates||!unique(storedTemplates)) return base;
      if(!storedTemplates.every(t=>idOK(t.id)&&textOK(t.name,60)&&strings(t.skus)&&/^V[1-9]\d{0,4}$/.test(t.version)&&
        (t.sourceId===undefined||t.sourceId===''||idOK(t.sourceId)))) return base;
      const templates=storedTemplates.map(t=>{
        let audiences=t.audiences;
        if(audiences&&typeof audiences==='object'&&!Array.isArray(audiences)){
          audiences=Object.fromEntries(Object.entries(audiences)
            .map(([key,panel])=>[key,restorePanel(panel,legacyDramaIds,d.version)]));
        }
        return restorePanel({
          id:t.id,site:t.site,name:t.name.trim(),skus:t.skus,sourceId:t.sourceId||'',
          recommendedSku:t.recommendedSku??'',version:t.version,dramaScopes:t.dramaScopes,audiences
        },legacyDramaIds,d.version);
      });
      if(templates.some(t=>M.templateIssues({...base,skus,templates},t,{allowOverlap:true,allowDisabled:true}).length)) return base;
      if(!d.links.every(l=>idOK(l.id)&&textOK(l.name)&&typeof l.enabled==='boolean'&&base.sites.some(s=>s.id===l.site)&&templates.some(t=>t.id===l.template&&t.site===l.site)&&['default','specific'].includes(l.mode)&&(l.mode!=='specific'||(l.providerOnly?Object.hasOwn(Plans.providers,l.channelId):pairOK(l))))||!unique(d.links)) return base;
      if(!d.orders.every(o=>textOK(o.id)&&textOK(o.provider)&&textOK(o.account)&&textOK(o.accountCode)&&idOK(o.accountId)&&base.sites.some(s=>s.id===o.siteId)&&textOK(o.paymentMethod)&&Number.isFinite(o.amount)&&textOK(o.site))) return base;
      const orders=d.version===6?d.orders.map(o=>{
        if(o.skuId)return o;
        const skuIds=templates.filter(t=>t.site===o.siteId).flatMap(M.templateSkuIds);
        const sku=skus.find(s=>skuIds.includes(s.id)&&s.name===o.sku);
        return sku?{...o,skuId:sku.id,skuCode:o.skuCode||sku.code}:o;
      }):d.orders;
      const accounts=d.accounts.map(({supports,...account})=>account);
      const next={...base,skus,channels:d.channels,accounts,rules:d.rules,templates,links:d.links,orders,globalDefault:d.globalDefault,globalRevision:Number(d.globalRevision)||1,nextLink:Number(d.nextLink)||1009,nextOrder:Number(d.nextOrder)||1};
      return (readStoredBook()||d.withMethodPlans||!M.routingIssues(next).length)?next:base;
    }catch(_){return base;}
  }
  function loadSplitRules(state){
    try{
      const raw=localStorage.getItem(SPLIT_KEY);
      if(!raw)return state.splitRules;
      const stored=JSON.parse(raw);
      if(!Array.isArray(stored)||stored.length>state.sites.length)return state.splitRules;
      const rules=stored.map(M.normalizeSplitRule);
      if(new Set(rules.map(r=>r.siteId)).size!==rules.length)return state.splitRules;
      return rules.filter(r=>M.get(state.sites,r.siteId)&&typeof r.enabled==='boolean'&&
        Number.isInteger(r.revision)&&r.revision>0&&r.groups.length>=2&&
        r.groups.every(g=>typeof g?.channelId==='string'&&typeof g.accountId==='string'&&
          Number.isInteger(g.percent)&&g.percent>=0&&g.percent<=100)&&
        r.groups.reduce((sum,g)=>sum+g.percent,0)===100);
    }catch(_){return state.splitRules;}
  }
  function persist(){
    const {splitRules,paymentBook,...shared}=data;
    try{localStorage.setItem(KEY,JSON.stringify({...shared,withMethodPlans:true}));return true;}catch(_){toast('当前浏览器无法保存记录。',true);return false;}
  }
  function persistSplitRules(rules=data.splitRules){
    try{localStorage.setItem(SPLIT_KEY,JSON.stringify(rules));}
    catch(_){return false;}
    return true;
  }
  function toast(message,error=false){clearTimeout(toastTimer);const el=$('#toast');el.textContent=message;el.className='toast show'+(error?' error':'');toastTimer=setTimeout(()=>el.className='toast',3100);}
  function closeModal(){
    $('#modalRoot').innerHTML='';
    activeCheckout=null;
    ui.campaignDraft=null;
    ui.campaignPicker=null;
    ui.skuEditor=null;
    document.body.classList.remove('modal-open');
    if(modalFocus?.isConnected)modalFocus.focus({preventScroll:true});
  }
  function modal(title,body,footer='',wide=false){
    const previous=$('#modalRoot .modal'),lastId=previous?.contains(document.activeElement)&&$('#modalTitle').textContent===title?document.activeElement.id:'';
    if(!previous)modalFocus=document.activeElement;
    $('#modalRoot').innerHTML=`<div class="modal-backdrop" data-action="backdrop"><section class="modal${wide?' modal-wide':''}" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><header class="modal-header"><h2 id="modalTitle">${esc(title)}</h2><button type="button" class="close-btn" aria-label="关闭对话框" data-action="close">×</button></header><div class="modal-body">${body}</div><footer class="modal-footer">${footer||'<button class="btn" data-action="close">关闭</button>'}</footer></section></div>`;
    document.body.classList.add('modal-open');
    const dialog=$('#modalRoot .modal');
    requestAnimationFrame(()=>{if(dialog.isConnected)(lastId&&document.getElementById(lastId)||dialog.querySelector('button'))?.focus({preventScroll:true});});
  }
  function problems(items){
    if(!items.length)return '';
    return `<div class="alert alert-error" role="alert"><strong>请处理以下问题</strong><ul>${items.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`;
  }
  function modalError(items){const el=$('#formErrors');if(el){el.innerHTML=problems(items);el.scrollIntoView({block:'nearest',behavior:'smooth'});}}
  function confirm(title,body,action,id=''){const label=action==='confirm-reset'?'确认重置':action==='confirm-delete-rule'?'确认删除':action.includes('disable')?'确认停用':action.includes('toggle')?'确认操作':'确认保存';modal(title,body,`<button class="btn" data-action="close">取消</button><button class="btn btn-primary" data-action="${action}" data-id="${esc(id)}">${label}</button>`);}
  function table(headers,rows){return `<div class="table-wrap"><table class="data-table"><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.join(''):`<tr><td colspan="${headers.length}"><div class="empty">暂无符合条件的记录</div></td></tr>`}</tbody></table></div>`;}
  function heading(title,desc,actions=''){
    const current=site(ui.site),payment=isPaymentPage(),linkContext=P.group(ui.page)==='links';
    const moduleName=payment?'支付管理':linkContext?'推广链接管理':'充值模板管理';
    const breadcrumb=`投放中心 <span>/</span> ${moduleName}${ui.page==='create'?' <span>/</span> 新建推广链接':''}`;
    const head=`<div class="breadcrumb">${breadcrumb}</div><div class="page-head"><div><h1>${esc(payment?'支付管理':title)}</h1>${desc?`<p class="subtext">${esc(desc)}</p>`: ''}</div><div class="actions">${actions}</div></div>`;
    const helper=ui.page==='create'?'切换站点后，付费面板和收款选择会重置，请重新校验。':`筛选仅影响${moduleName}，其他模块的站点选择保持独立。`;
    const scopeInfo=payment||['templates','links'].includes(ui.page)?'':`<div class="page-scope-info"><strong>${current?esc(current.name+' · '+current.domain):'全部站点'}</strong><span>${esc(helper)}</span></div>`;
    return head+`<div class="page-scope-bar"><div class="field page-site-field"><label for="pageSite">站点</label><select id="pageSite">${siteOpts(ui.site,true,true)}</select></div>${scopeInfo}</div>`;
  }
  function siteOpts(value,all=false,withDomain=false){return (all?opt('all','全部站点',value):'')+data.sites.map(s=>opt(s.id,s.name+(withDomain?' · '+s.domain:''),value)).join('');}
  function visibleSite(id){return ui.site==='all'||ui.site===id;}
  function render(){
    document.body.classList.toggle('recharge-products',ui.page==='products');
    document.title=(isPaymentPage()?'支付管理':({links:'推广链接管理',create:'新建推广链接',products:'充值产品管理',templates:'充值模板管理'}[ui.page]||'支付与推广管理'))+' · DramaVideo Backend';
    const activePage=isPaymentPage()?'payment':ui.page==='create'?'links':ui.page;
    document.querySelectorAll('.sidebar [data-page]').forEach(b=>{const active=b.dataset.page===activePage;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    $('#view').innerHTML=({payment:renderPayment,links:renderLinks,create:renderCreate,products:renderProducts,templates:renderTemplates}[ui.page]||renderPayment)();
  }
  function renderKeep(){const active=document.activeElement,id=active?.id,start=active?.selectionStart,end=active?.selectionEnd,x=window.scrollX,y=window.scrollY;render();if(id){const next=document.getElementById(id);next?.focus({preventScroll:true});if(next?.setSelectionRange&&typeof start==='number')try{next.setSelectionRange(start,end);}catch(_){}}window.scrollTo(x,y);}
  function navigate(page){closeModal();ui.page=P.group(page)==='payment'?'payment':page;ui.search='';if(ui.page==='products')ui.skuPage=1;if(ui.page==='create'){newLink();return;}render();window.scrollTo(0,0);}

  function renderPayment(){return planUI.page();}
  function planFor(siteId){return Plans.sitePlan(data.paymentBook,siteId);}
  function offeredMethods(f){
    const t=template(f.template);
    const skus=t?M.templateSkuIds(t).map(id=>M.get(data.skus,id)):[];
    return Plans.methods.filter(m=>skus.some(sku=>Plans.available(data,f,sku).some(choice=>choice.id===m.id)));
  }
  function eligibleLinkProviders(f){
    const t=template(f.template);
    return t?Plans.publicProviders(data,f.site,M.templateSkuIds(t).map(id=>M.get(data.skus,id))):[];
  }
  function routeLabel(f){return f.mode==='specific'?(Plans.providers[Plans.providerId(data,f.channelId)]||'待选择 PSP'):(planFor(f.site)?.name||'未分配支付方案');}
  function renderLinks(){
    const scoped=data.links.filter(link=>visibleSite(link.site));
    const query=ui.linkSearch.trim().toLowerCase();
    const rows=scoped.filter(link=>{
      if(ui.linkStatus!=='all'&&String(link.enabled)!==ui.linkStatus)return false;
      if(!query)return true;
      const resolved=routeLabel(link);
      const searchable=[
        link.name,link.id,link.source,site(link.site).name,site(link.site).domain,
        template(link.template).name,resolved,link.mode==='specific'?'指定 PSP':'跟随站点方案'
      ].filter(Boolean).join(' ').toLowerCase();
      return searchable.includes(query);
    });
    const queryValue=esc(ui.linkSearch);
    const stateSummary=`${tag('启用 '+scoped.filter(link=>link.enabled).length,'success')}${tag('停用 '+scoped.filter(link=>!link.enabled).length)}`;
    return `${heading('推广链接管理','统一新建、查看、复制和停用推广链接，查看当前范围的链接汇总与订单记录。','<button class="btn btn-primary" data-action="new-link">＋ 新建推广链接</button>')}
      <section class="panel link-panel">
        <div class="filter-bar link-filters">
          <div class="field grow"><label for="linkSearch">推广链接搜索</label><input id="linkSearch" type="search" value="${queryValue}" placeholder="链接名称 / 编号 / PSP / 支付方案"></div>
          <div class="field"><label for="linkStatus">链接状态</label><select id="linkStatus">${opt('all','全部状态',ui.linkStatus)}${opt('true','已生成',ui.linkStatus)}${opt('false','已停用',ui.linkStatus)}</select></div>
        </div>
        <div class="panel-head"><h2>推广链接</h2><div class="link-count-summary"><span>共 <strong>${scoped.length}</strong> 条</span>${stateSummary}</div></div>
        ${table(['链接名称','所属站点 / 面板','支付选择','生效方案 / 指定 PSP','状态','操作'],rows.map(l=>{return `<tr><td><strong>${esc(l.name)}</strong><div class="subtext">${esc(l.id)} · ${esc(l.created)}</div></td><td>${esc(site(l.site).name)}<div class="subtext">${esc(site(l.site).domain)}</div><div class="subtext">${esc(template(l.template).name)}</div></td><td>${tag(l.mode==='specific'?'指定 PSP':'跟随站点方案',l.mode==='specific'?'success':'info')}</td><td><strong>${esc(routeLabel(l))}</strong></td><td>${tag(l.enabled?'已生成':'已停用',l.enabled?'success':'info')}</td><td><div class="actions"><button class="btn-link" data-action="link-detail" data-id="${l.id}">查看</button><button class="btn-link" data-action="copy-link" data-id="${l.id}">复制</button>${l.enabled?`<button class="btn-link" data-action="disable-link" data-id="${l.id}">停用</button>`:''}</div></td></tr>`;}))}
        <div class="pagination"><span>当前显示 ${rows.length} 条 / 共 ${scoped.length} 条</span><span>按当前站点统计。</span></div>
      </section>${renderOrders()}`;
  }
  function newLink(form=null){
    if(ui.site==='all'&&!form){chooseLinkSite();return;}
    if(form&&ui.site!==form.site)switchScope(form.site,{quiet:true});
    closeModal();const id=ui.site,s=site(id);
    ui.linkForm=form||{site:id,name:'',template:s.template,mode:'default',channelId:'',accountId:'',source:'Meta',episode:'1'};
    ui.linkForm.providerOnly=true;ui.validated=null;ui.page='create';render();window.scrollTo(0,0);
  }

  function setLinkTemplate(templateId){
    const form=ui.linkForm;
    form.template=templateId;
    ui.validated=null;
    if(form.mode!=='specific'||!form.channelId)return;
    if(!eligibleLinkProviders(form).includes(form.channelId))form.channelId='';
  }

  function copyStandardTemplate(){
    if(ui.page!=='create'||!ui.linkForm)return;
    if(data.templates.length>=M.maxTemplates){
      toast('投放模板已达示例上限，可在支付管理页点击「重置」恢复初始数据。',true);
      return;
    }
    const current=template(ui.linkForm.template);
    const source=current.sourceId?template(current.sourceId):current;
    const baseName=source.name.slice(0,51)+' · 投放';
    let name=baseName;
    for(let n=2;data.templates.some(t=>t.site===source.site&&t.name.toLowerCase()===name.toLowerCase());n++){
      name=baseName+' '+n;
    }
    openTemplateEditor({
      id:'campaign-'+Date.now().toString(36)+'-'+data.templates.length,site:source.site,sourceId:source.id,
      name,skus:[...source.skus],recommendedSku:'',version:'V1',
      dramaScopes:M.copy(source.dramaScopes||{}),audiences:M.copy(source.audiences||{})
    },'复制标准模板');
  }

  function newStandardTemplate(){
    if(ui.page!=='templates')return;
    openTemplateEditor({id:'template-'+Date.now().toString(36)+'-'+data.templates.length,
      site:ui.site==='all'?'':ui.site,sourceId:'',name:'',skus:[],recommendedSku:'',version:'V1'
    },'新建标准模板');
  }
  function editTemplate(id){
    const existing=template(id);
    if(!existing)return;
    if(ui.page!=='templates'||!visibleSite(existing.site))switchScope(existing.site,{page:'templates',quiet:true});
    openTemplateEditor({...M.copy(existing),recommendedSku:existing.recommendedSku||''},'编辑模板商品');
  }
  function openTemplateEditor(draft,title){
    ui.campaignDraft=draft;
    ui.templateAudience='default';
    const fromLink=ui.page==='create',existing=template(draft.id),source=template(draft.sourceId);
    const activeLinks=existing?data.links.filter(l=>l.enabled&&l.template===existing.id).length:0;
    const siteField=fromLink||existing?
      `<div class="current-site-field campaign-source"><strong>${esc(site(draft.site).name)}</strong><span>${source?'复制自 '+esc(source.name)+' · '+esc(source.version):esc(site(draft.site).domain)}</span></div>`:
      `<div class="field template-site-field"><label class="required" for="templateSite">所属站点</label><select id="templateSite">${opt('','请选择站点','')}${siteOpts(draft.site,false,true)}</select></div>`;
    modal(title,`<div class="template-editor-layout"><form id="campaignForm" class="template-editor-form">
      ${siteField}
      <div class="field">
        <label class="required" for="campaignName">${fromLink?'投放模板名称':'模板名称'}</label>
        <input id="campaignName" maxlength="60" value="${esc(draft.name)}" placeholder="${fromLink?'例如 美国 · 金币主推':'例如 金币专属'}">
        ${fromLink?'<span class="hint">保存到本站，可在后续推广链接中选用。</span>':''}
      </div>
      ${activeLinks?`<p class="hint template-impact">此模板被 ${activeLinks} 条在用链接引用。保存前会核对这些链接的收款配置。</p>`:''}
      <section class="template-audiences" aria-labelledby="templateAudienceLabel">
        <h3 id="templateAudienceLabel">展示人群</h3>
        <div class="template-audience-tabs" role="group" aria-labelledby="templateAudienceLabel">
          ${Object.entries(M.panelAudienceNames).map(([key,label])=>`<button type="button" class="btn" data-action="template-audience" data-id="${key}" aria-pressed="${key==='default'}">${label}</button>`).join('')}
        </div>
      </section>
      <section class="campaign-skus" aria-labelledby="campaignSkuLabel">
        <div class="campaign-sku-heading">
          <h3 id="campaignSkuLabel">已选商品 <span class="subtext" id="campaignSkuCount"></span></h3>
          <button type="button" class="btn btn-plain btn-small" id="addCampaignSkus" data-action="add-campaign-skus">＋ 添加商品</button>
        </div>
        <p class="hint">可调整展示顺序并设置一个推荐商品。</p>
        <div class="campaign-sku-list" id="campaignSkuList"></div>
      </section>
      <div id="campaignCheck" class="campaign-check" aria-live="polite"></div>
      <div id="formErrors"></div>
    </form><aside class="template-preview" aria-labelledby="campaignPreviewTitle">
      <div class="template-preview-head"><h3 id="campaignPreviewTitle">用户端面板回显</h3><span>结构示意</span></div>
      <div class="field template-drama-preview" id="campaignDramaPreviewField" hidden>
        <label for="campaignPreviewDrama">预览剧目</label><select id="campaignPreviewDrama"></select>
      </div>
      <div id="campaignPreview" aria-live="polite"></div>
    </aside></div>${campaignCatalogDialog()}`,`<button type="button" class="btn" data-action="close">取消</button>
      <button type="submit" class="btn btn-primary" form="campaignForm" id="saveCampaignTemplate">${fromLink?'保存并选用':'保存模板'}</button>`);
    $('#modalRoot .modal').classList.add('campaign-modal');
    $('#campaignCatalog').addEventListener('cancel',event=>{
      event.preventDefault();
      closeCampaignCatalog();
    });
    renderCampaignSkus();
  }

  function editableCampaignPanel(){
    const {campaignDraft:draft,templateAudience:audience}=ui;
    return audience==='default'?draft:draft?.audiences?.[audience];
  }

  function campaignCatalogDialog(){
    return `<dialog class="modal campaign-catalog" id="campaignCatalog" aria-labelledby="campaignCatalogTitle">
      <header class="modal-header">
        <div><h2 id="campaignCatalogTitle">添加商品</h2><p class="subtext" id="campaignCatalogContext"></p></div>
        <button type="button" class="close-btn" aria-label="关闭商品选择器" data-action="close-campaign-catalog">×</button>
      </header>
      <div class="campaign-catalog-filters">
        <div class="field"><label for="campaignCatalogSearch">搜索商品</label>
          <input id="campaignCatalogSearch" type="search" placeholder="商品名称 / SKU 编码" autofocus>
        </div>
        <div class="field"><label for="campaignCatalogType">商品类型</label>
          <select id="campaignCatalogType">${opt('','全部类型','')}${Object.entries(M.skuTypes).map(([kind,label])=>opt(kind,label,'')).join('')}</select>
        </div>
      </div>
      <div class="modal-body campaign-catalog-body">
        <div id="campaignCatalogRows" class="campaign-catalog-rows" role="group" aria-label="共用商品 SKU"></div>
      </div>
      <footer class="modal-footer campaign-catalog-footer">
        <span class="subtext" id="campaignCatalogCount" aria-live="polite"></span>
        <div class="actions">
          <button type="button" class="btn" data-action="close-campaign-catalog">取消</button>
          <button type="button" class="btn btn-primary" id="confirmCampaignCatalog" data-action="confirm-campaign-catalog">确认添加</button>
        </div>
      </footer>
    </dialog>`;
  }

  function openCampaignCatalog(){
    const {campaignDraft:draft,templateAudience:audience}=ui,dialog=$('#campaignCatalog');
    if(!draft?.site||!dialog||dialog.open)return;
    ui.campaignPicker={site:draft.site,audience,pending:new Set()};
    $('#campaignCatalogSearch').value='';
    $('#campaignCatalogType').value='';
    $('#campaignCatalogContext').textContent=site(draft.site).name+' · '+M.panelAudienceNames[audience];
    renderCampaignCatalog();
    dialog.showModal();
  }

  function closeCampaignCatalog(){
    const dialog=$('#campaignCatalog');
    if(!dialog?.open)return;
    dialog.close();
    ui.campaignPicker=null;
    $('#addCampaignSkus')?.focus({preventScroll:true});
  }

  function updateCampaignCatalogCount(){
    const count=ui.campaignPicker.pending.size;
    $('#campaignCatalogCount').textContent='待添加 '+count+' 件';
    $('#confirmCampaignCatalog').disabled=!count;
  }

  function renderCampaignCatalog(){
    const picker=ui.campaignPicker;
    if(!picker)return;
    const query=$('#campaignCatalogSearch').value.trim().toLowerCase(),kind=$('#campaignCatalogType').value;
    const catalog=data.skus.filter(sku=>sku.enabled);
    const existing=new Set(editableCampaignPanel()?.skus);
    const rows=catalog.filter(sku=>
      (!kind||sku.kind===kind)&&(!query||(sku.name+' '+sku.code).toLowerCase().includes(query)));
    $('#campaignCatalogRows').innerHTML=rows.length?rows.map(sku=>{
      const added=existing.has(sku.id),checked=added||picker.pending.has(sku.id);
      return `<label class="campaign-catalog-row">
        <input type="checkbox" name="campaignCatalogSku" value="${esc(sku.id)}"${checked?' checked':''}${added?' disabled':''}>
        <span class="campaign-catalog-item"><strong>${esc(sku.name)}</strong><small>${esc(sku.code)}${added?' · 已添加':''}</small></span>
        ${tag(M.skuTypes[sku.kind]+' · '+M.skuTradeTypes[sku.type])}
        <span class="campaign-price">${esc(price(sku))}</span>
      </label>`;
    }).join(''):`<p class="hint template-products-empty">${catalog.length?
      '没有符合筛选条件的商品。':'暂无已启用商品，请到「充值产品管理」维护。'}</p>`;
    $('#campaignCatalog .modal-body').scrollTop=0;
    updateCampaignCatalogCount();
  }

  function confirmCampaignCatalog(){
    const {campaignPicker:picker,campaignDraft:draft,templateAudience:audience}=ui;
    if(!picker||picker.site!==draft?.site||picker.audience!==audience)return;
    const panel=editableCampaignPanel()||{skus:[],recommendedSku:''};
    for(const id of picker.pending){
      const sku=M.get(data.skus,id);
      if(!sku?.enabled||panel.skus.includes(id))continue;
      if(sku.kind==='drama'&&panel.skus.some(skuId=>
        M.get(data.skus,skuId)?.kind==='drama'&&!Object.hasOwn(panel.dramaScopes||{},skuId))){
        panel.dramaScopes ||= {};
        panel.dramaScopes[id]=[];
      }
      panel.skus.push(id);
    }
    if(audience!=='default'&&panel.skus.length){
      draft.audiences ||= {};
      draft.audiences[audience]=panel;
    }
    closeCampaignCatalog();
    renderCampaignSkus();
  }

  function renderTemplateAudience(){
    document.querySelectorAll('[data-action="template-audience"]').forEach(button=>{
      button.setAttribute('aria-pressed',String(button.dataset.id===ui.templateAudience));
    });
  }

  function campaignDramaScope(sku,panel,siteId){
    const selected=panel.dramaScopes?.[sku.id];
    const key=esc(sku.id);
    return `<div class="campaign-drama-scope">
      <div class="field campaign-drama-mode">
        <label for="drama-scope-${key}">展示范围</label>
        <select id="drama-scope-${key}" name="campaignDramaScope" data-sku-id="${key}">
          ${opt('general','通用（其余剧目）',selected?'specific':'general')}
          ${opt('specific','指定剧目',selected?'specific':'general')}
        </select>
      </div>
      ${selected?`<fieldset class="campaign-drama-choices">
        <legend>适用剧目（可多选）</legend>
        ${M.siteDramas(data,siteId).map(drama=>`<label class="radio-option">
          <input type="checkbox" name="campaignDramaTitle" id="drama-title-${key}-${esc(drama.id)}"
            data-sku-id="${key}" value="${esc(drama.id)}"${selected.includes(drama.id)?' checked':''}>
          ${esc(drama.title)}</label>`).join('')}
      </fieldset>`:'<p class="hint">在没有专属整剧价的剧目中展示。</p>'}
    </div>`;
  }

  function renderCampaignSkus(){
    const draft=ui.campaignDraft,list=$('#campaignSkuList');
    const panel=editableCampaignPanel();
    const active=list.contains(document.activeElement)?document.activeElement:null;
    renderTemplateAudience();
    const selectedIds=panel?.skus||[];
    const items=selectedIds.map(id=>M.get(data.skus,id));
    const emptyHint=!draft.site?'选择所属站点后即可添加商品。':
      ui.templateAudience==='default'?'暂无已选商品，点击「添加商品」从共用商品库选择。':'当前使用通用面板。';
    $('#addCampaignSkus').disabled=!draft.site;
    $('#campaignSkuCount').textContent=items.length+' 件';
    list.innerHTML=items.length?items.map((sku,index)=>{
      const recommended=panel.recommendedSku===sku.id;
      return `<div class="campaign-sku">
        <div class="campaign-sku-info">
          <div class="campaign-sku-details">
            <div class="campaign-sku-name"><strong>${esc(sku.name)}</strong>${tag(M.skuTypes[sku.kind]+' · '+M.skuTradeTypes[sku.type])}${sku.enabled?'':tag('已停用','warning')}</div>
            <small>${esc(sku.code)} · ${skuRights(sku)}</small>
          </div>
          <span class="campaign-price">${esc(price(sku))}</span>
        </div>
        <div class="campaign-sku-actions">
          <button type="button" class="btn-link" data-action="campaign-up" data-id="${esc(sku.id)}" id="campaign-up-${esc(sku.id)}" aria-label="${esc(sku.name)} 上移"${index===0?' disabled':''}>上移</button>
          <button type="button" class="btn-link" data-action="campaign-down" data-id="${esc(sku.id)}" id="campaign-down-${esc(sku.id)}" aria-label="${esc(sku.name)} 下移"${index===selectedIds.length-1?' disabled':''}>下移</button>
          <button type="button" class="btn-link campaign-recommend" data-action="campaign-recommend" data-id="${esc(sku.id)}" id="campaign-recommend-${esc(sku.id)}" aria-label="${esc(sku.name)} 推荐商品" aria-pressed="${recommended}">${recommended?'已推荐':'设为推荐'}</button>
          <button type="button" class="btn-link campaign-sku-remove" data-action="campaign-remove" data-id="${esc(sku.id)}" id="campaign-remove-${esc(sku.id)}" aria-label="移除 ${esc(sku.name)}">移除</button>
        </div>
        ${sku.kind==='drama'?campaignDramaScope(sku,panel,draft.site):''}
      </div>`;
    }).join(''):`<p class="hint template-products-empty">${emptyHint}</p>`;
    if(active){
      const next=document.getElementById(active.id);
      (next?.disabled?document.getElementById('campaign-recommend-'+active.dataset.id):next)?.focus({preventScroll:true});
    }
    $('#formErrors').innerHTML='';
    updateCampaignCheck();
    updateCampaignPreview();
  }

  function updateCampaignPreview(){
    const preview=$('#campaignPreview'),draft=ui.campaignDraft;
    if(!preview||!draft)return;
    const {key,panel}=M.templatePanel(draft,ui.templateAudience);
    const selector=$('#campaignPreviewDrama'),dramas=M.siteDramas(data,draft.site);
    const dramaId=dramas.some(drama=>drama.id===selector.value)?selector.value:dramas[0]?.id;
    $('#campaignDramaPreviewField').hidden=!hasDramaSku(panel.skus);
    selector.innerHTML=dramas.map(drama=>opt(drama.id,drama.title,dramaId)).join('');
    const currentSite=site(draft.site),items=M.panelSkuIdsForDrama(data,panel,draft.site,dramaId).map(id=>M.get(data.skus,id));
    const label=M.panelAudienceNames[ui.templateAudience]+(key!==ui.templateAudience?' · 通用':'');
    const cards=items.length?items.map(sku=>{
      const recommended=panel.recommendedSku===sku.id;
      return '<article class="template-preview-item'+(recommended?' is-recommended':'')+'">'+
        '<div class="template-preview-item-name"><strong>'+esc(sku.name)+'</strong><small>'+skuRights(sku)+'</small></div>'+
        '<div class="template-preview-item-price">'+(recommended?'<span>推荐</span>':'')+'<strong>'+esc(price(sku))+'</strong></div>'+
      '</article>';
    }).join(''):`<div class="template-preview-empty">${panel.skus.length?
      '<p>当前剧目暂无匹配商品。</p>':'<span class="template-preview-empty-mark">商品占位符</span><p>勾选商品后，这里会回显名称、价格和权益。</p>'}</div>`;
    preview.innerHTML='<div class="template-preview-device">'+
      '<div class="template-preview-brand"><strong>'+esc(currentSite?currentSite.name:'选择站点')+'</strong><span>'+esc(label)+'</span></div>'+
      '<div class="template-preview-banner">页面头图占位符</div>'+
      '<section class="template-preview-products"><div class="template-preview-products-head"><strong>选择充值商品</strong><span>'+items.length+' 件</span></div>'+cards+'</section>'+
      '</div>';
  }

  function campaignPayment(draft){
    const current=ui.page==='create'?{...ui.linkForm,template:draft.id}:{site:draft.site,mode:'default'};
    const skus=M.templateSkuIds(draft).map(id=>M.get(data.skus,id));
    const baseline=skus.filter(sku=>!Plans.available(data,{site:draft.site,mode:'default'},sku).length);
    const issues=skus.filter(sku=>!Plans.available(data,current,sku).length).map(sku=>sku.name+' 缺少可用支付方式');
    return {baseline,issues};
  }
  function updateCampaignCheck(){
    const draft=ui.campaignDraft,notice=$('#campaignCheck'),save=$('#saveCampaignTemplate');
    if(!draft.site||!draft.skus.length){
      notice.innerHTML=draft.site?'<div class="alert alert-info">通用面板至少需要一个商品。</div>':'';
      save.disabled=true;return;
    }
    const {baseline,issues}=campaignPayment(draft);
    const blocking=[...M.templateDramaIssues(data,draft),...baseline.map(sku=>sku.name+' 在本站方案中缺少可用支付方式')];
    save.disabled=!!blocking.length;
    notice.innerHTML=problems(blocking)||(!blocking.length&&issues.length?'<div class="alert alert-info">当前链接指定的 PSP 不支持全部商品，建链时可调整支付选择。</div>':'');
  }

  function saveCampaignTemplate(){
    if(!ui.campaignDraft||!['create','templates'].includes(ui.page))return;
    const fromLink=ui.page==='create';
    if(fromLink&&ui.campaignDraft.site!==ui.linkForm?.site)return;
    const draft={...ui.campaignDraft,name:$('#campaignName').value.trim()};
    const existing=template(draft.id);
    if(existing)draft.version='V'+(Number(existing.version.slice(1))+1);
    const result=M.checkTemplateSave(data,draft);
    if(result.issues.length){modalError(result.issues);return;}
    if(fromLink){
      const payment=campaignPayment(draft);
      data=result.next;
      setLinkTemplate(draft.id);
      closeModal();
      renderKeep();
      toast(payment.issues.length?'模板已保存并选用，请选择兼容的 PSP。':'模板已保存并选用于本次推广链接。');
      persist();
    }else{
      apply(result.next,existing?'模板商品已更新。':'标准模板已保存，可在本站建链时选用。');
      if(!visibleSite(draft.site))switchScope(draft.site,{quiet:true});
    }
  }

  function campaignSkuAction(actionName,id){
    const panel=editableCampaignPanel(),index=panel?.skus.indexOf(id);
    if(!panel||index<0)return;
    if(actionName==='campaign-remove'){
      const nearby=panel.skus[index+1]||panel.skus[index-1];
      panel.skus.splice(index,1);
      if(panel.recommendedSku===id)panel.recommendedSku='';
      if(panel.dramaScopes)delete panel.dramaScopes[id];
      if(!panel.skus.length&&ui.templateAudience!=='default')delete ui.campaignDraft.audiences[ui.templateAudience];
      renderCampaignSkus();
      (document.getElementById('campaign-remove-'+nearby)||$('#addCampaignSkus'))?.focus({preventScroll:true});
      return;
    }
    if(actionName==='campaign-recommend'){
      panel.recommendedSku=panel.recommendedSku===id?'':id;
    }else{
      const to=index+(actionName==='campaign-up'?-1:1);
      if(to<0||to>=panel.skus.length)return;
      [panel.skus[index],panel.skus[to]]=[panel.skus[to],panel.skus[index]];
    }
    renderCampaignSkus();
  }

  function updateCampaignDramaScope(field){
    const panel=editableCampaignPanel(),skuId=field.dataset.skuId;
    if(!panel?.skus.includes(skuId)||M.get(data.skus,skuId)?.kind!=='drama')return;
    panel.dramaScopes ||= {};
    if(field.name==='campaignDramaScope'){
      if(field.value==='specific')panel.dramaScopes[skuId] ||= [];
      else delete panel.dramaScopes[skuId];
    }else{
      const selected=panel.dramaScopes[skuId],dramas=M.siteDramas(data,ui.campaignDraft.site);
      if(!selected||!M.get(dramas,field.value))return;
      panel.dramaScopes[skuId]=field.checked?[...new Set([...selected,field.value])]:selected.filter(id=>id!==field.value);
    }
    renderCampaignSkus();
  }

  function hasDramaSku(ids){
    return ids.some(id=>M.get(data.skus,id)?.kind==='drama');
  }

  function templateSkuNames(panel,siteId){
    return panel.skus.map(id=>{
      const sku=M.get(data.skus,id),recommended=id===panel.recommendedSku?' '+tag('推荐','primary'):'';
      if(sku.kind!=='drama')return esc(sku.name)+recommended;
      const scoped=panel.dramaScopes?.[id],dramas=M.siteDramas(data,siteId);
      const scope=scoped?scoped.map(dramaId=>M.get(dramas,dramaId).title).join('、'):'通用整剧价';
      return esc(sku.name)+` <span class="subtext">（${esc(scope)}）</span>`+recommended;
    }).join('、');
  }

  function templateProductsSummary(template){
    const panels=Object.entries(M.panelAudienceNames).filter(([key])=>template.audiences?.[key]);
    if(!panels.length)return templateSkuNames(template,template.site);
    panels.unshift(['default',M.panelAudienceNames.default]);
    return panels.map(([key,label])=>`<div class="template-products-summary"><span class="subtext">${label}</span>
      <span>${templateSkuNames(M.templatePanel(template,key).panel,template.site)}</span></div>`).join('');
  }

  function renderCreate(){
    const f=ui.linkForm,s=site(f.site),t=template(f.template),valid=ui.validated===JSON.stringify(f);
    const options=eligibleLinkProviders(f),offered=offeredMethods(f);
    const landingSkus=M.panelSkuIdsForDrama(data,t,s.id,M.siteDramas(data,s.id)[0]?.id);
    return `${heading('新建推广链接','确定落地站点、付费面板，以及支付方案或指定 PSP。','<button class="btn" data-page="links">返回列表</button>')}<div class="form-layout"><section class="panel"><form id="linkForm"><div class="form-section"><div class="section-title">站点与投放信息</div><div class="form-grid"><div class="field"><label class="required" for="linkSite">所属站点</label><div class="current-site-field" id="linkSite"><strong>${esc(s.name)}</strong><span>${esc(s.domain)}</span></div><span class="hint">切换站点请使用页面内的站点筛选，面板和收款选择会重置。</span></div><div class="field"><label for="linkDomain">落地域名</label><input id="linkDomain" readonly value="${esc(s.domain)}"></div><div class="field full"><label class="required" for="linkName">链接名称</label><input id="linkName" data-link="name" maxlength="80" value="${esc(f.name)}" placeholder="例如：美国 · 标准面板 · CardPay"></div><div class="field"><label for="linkSource">投放平台</label><select id="linkSource" data-link="source">${['Meta','AppLovin'].map(x=>opt(x,x,f.source)).join('')}</select></div><div class="field"><label for="linkAd">广告账户</label><input id="linkAd" readonly value="${esc(s.name+' · '+f.source+' 示例账户')}"></div><div class="field"><label>落地剧目</label><div class="control-value">${esc(s.drama)} · 英语</div></div><div class="field"><label class="required" for="linkEpisode">起播集</label><input id="linkEpisode" data-link="episode" type="number" min="1" max="60" value="${esc(f.episode)}"></div></div></div><div class="form-section"><div class="section-title">付费面板与收款配置</div><div class="form-grid"><div class="field full"><label class="required" for="linkTemplate">付费面板</label><div class="link-template-picker">
      <select id="linkTemplate" data-link="template">${data.templates.filter(t=>t.site===s.id).map(t=>opt(t.id,t.name+' · '+(t.sourceId?'投放模板':t.version),f.template)).join('')}</select>
      <button type="button" class="btn btn-plain" data-action="copy-standard-template" id="copyStandardTemplate">复制标准模板</button>
    </div></div><div class="field full"><label for="linkMode">支付选择</label><select id="linkMode" data-link="mode">${opt('default','跟随站点支付方案',f.mode)}${opt('specific','指定 PSP',f.mode)}</select></div>${f.mode==='specific'?`<div class="field full"><label for="linkChannel">指定 PSP</label><select id="linkChannel" data-link="channelId">${opt('','请选择 PSP',f.channelId)+options.map(id=>opt(id,Plans.providers[id],f.channelId)).join('')}</select></div>`:''}</div><div class="payment-resolution"><span>${f.mode==='specific'?'指定 PSP':'站点支付方案'}</span><strong>${esc(routeLabel(f))}</strong></div><div class="sku-grid">${landingSkus.map(id=>{const sku=M.get(data.skus,id);return `<div class="sku-card"><h4>${esc(sku.name)}${id===t.recommendedSku?' '+tag('推荐','primary'):''}</h4><div class="price">$${sku.price.toFixed(2)}<small>${sku.type==='subscription'?' / 月':''}</small></div>${sku.originalPrice>sku.price?`<del class="sku-original">USD ${sku.originalPrice.toFixed(2)}</del>`:''}<p class="subtext">${skuRights(sku)}</p></div>`;}).join('')}</div></div><div id="linkValidation"></div><div class="form-footer"><button type="button" class="btn" data-page="links">取消</button><button type="button" class="btn btn-plain" data-action="check-link">校验并预览</button><button type="submit" class="btn btn-primary" id="generateLink"${valid?'':' disabled'}>生成推广链接</button></div></form></section><aside class="summary"><h3>本次配置摘要</h3><div class="summary-list"><div><span>站点</span><strong>${esc(s.name)}</strong></div><div><span>面板</span><strong>${esc(t.name)}</strong></div><div><span>支付选择</span><strong>${f.mode==='specific'?'指定 PSP':'跟随站点方案'}</strong></div><div><span>收款配置</span><strong>${esc(routeLabel(f))}</strong></div><div><span>公开支付方式</span><strong>${esc(offered.map(m=>m.label).join('、')||'暂无')}</strong></div></div></aside></div>`;
  }
  function linkSummary(f){
    const t=template(f.template);
    return `<div class="detail-grid"><div><span class="subtext">站点 / 面板</span><p>${esc(site(f.site).name)} · ${esc(t.name)}</p></div>
      <div><span class="subtext">${f.mode==='specific'?'指定 PSP':'站点支付方案'}</span><p>${esc(routeLabel(f))}</p></div>
      <div><span class="subtext">公开支付方式</span><p>${esc(offeredMethods(f).map(m=>m.label).join('、')||'暂无')}</p></div>
      <div><span class="subtext">商品展示顺序</span><div>${templateProductsSummary(t)}</div></div></div>`;
  }
  function linkURL(l){return 'https://'+site(l.site).domain+'/p/'+l.id;}
  function checkLink(){const f=ui.linkForm,result=M.checkLink(data,f);ui.validated=result.issues.length?null:JSON.stringify(f);$('#linkValidation').innerHTML=result.issues.length?problems(result.issues):'<div class="alert alert-success">面板内的商品均有可用支付方式。</div>';$('#generateLink').disabled=!!result.issues.length;if(!result.issues.length)modal('生成前预览',linkSummary(f)+'<div class="alert alert-info">业务域名下的推广路径仅为演示，不会发布到业务站点。跟随方案的新订单读取当前站点的支付方式配置。</div>','<button class="btn" data-action="close">返回调整</button><button class="btn btn-primary" data-action="generate-link">确认生成</button>');}
  function generateLink(){
    if(!ui.linkForm)return;const f=ui.linkForm,result=M.checkLink(data,f);
    if(f.site!==ui.site||ui.validated!==JSON.stringify(f)||result.issues.length){closeModal();ui.validated=null;render();toast('配置已变化，请重新校验。',true);return;}
    if(data.links.length>=50){toast('示例链接已达 50 条，请在支付管理页重置演示数据。',true);return;}
    const l={...M.copy(f),id:'demo-'+data.nextLink++,enabled:true,created:now(),generatedProvider:f.mode==='specific'?Plans.providers[f.channelId]:'',generatedPlan:result.plan.name};
    data.links.unshift(l);persist();closeModal();ui.linkForm=null;ui.validated=null;ui.page='links';render();window.scrollTo(0,0);
    modal('推广链接已生成',`<div class="success-heading"><span class="success-icon">✓</span><h2>链接生成成功</h2><p class="subtext">${esc(l.name)}</p></div><div class="alert alert-info">示例推广地址仅用于展示，不会发布到业务站点。</div><div class="field"><label for="generatedURL">示例推广链接</label><input id="generatedURL" class="mono" readonly value="${esc(linkURL(l))}"></div>${linkSummary(l)}`,'<button class="btn" data-action="close">返回列表</button><button class="btn btn-primary" data-action="copy-link" data-id="'+l.id+'">复制链接</button>');
  }
  function openTestCheckout(entry){
    refreshBook();
    const link=data.links.find(l=>l.enabled&&l.site===entry.site&&l.mode==='default'&&l.template===site(entry.site).template)||
      {site:entry.site,name:'测试收银台',template:site(entry.site).template,mode:'default',episode:'1',enabled:true};
    openCheckout(link,entry);
  }
  function showLink(id){
    const link=M.get(data.links,id);
    if(link){refreshBook();openCheckout(link);}
  }
  function openCheckout(link,entry=null){
    activeCheckout={link,entry};
    const dramas=M.siteDramas(data,link.site),u=entry?'custom':'';
    const users=opt('','访客',u)+M.demoUsers(link.site).map(v=>opt(v.id,v.name,u)).join('')+opt('custom','输入本站用户 UID',u);
    const picker=(id,label,options,locked=false)=>`<div class="field"><label for="${id}">${label}</label><select id="${id}"${locked?' disabled':''}>${options}</select></div>`;
    const dramaField=hasDramaSku(M.templateSkuIds(template(link.template)))?picker('purchaseDrama','当前观看剧目',dramas.map(d=>opt(d.id,d.title,dramas[0]?.id)).join('')):'';
    const details=entry?`<p class="mp-checkout-context"><strong>${esc(site(link.site).name)}</strong> · ${esc(Plans.methodOf(entry.method).label)} · ${esc(Plans.providers[entry.provider])}</p>`:
      `<h3>${esc(link.name)}</h3>${linkSummary(link)}<div class="field"><label for="detailURL">示例推广地址</label><input id="detailURL" class="mono" readonly value="${esc(linkURL(link))}"></div>`;
    modal(entry?'白名单测试收银台':'推广链接详情',details+`<section class="purchase-demo">
      <h3>${entry?'测试付款':'演示收银台'}</h3><p class="subtext">付款、权益发放及退款均在本浏览器内演示。</p>
      <div class="form-grid">${picker('purchaseEnv','环境',Object.entries(Plans.environments).map(([k,n])=>opt(k,n,entry?.env||'live')).join(''),!!entry)}
        ${picker('purchaseUser','访问用户',users,!!entry)}
        <div class="field" id="purchaseUidField" ${entry?'':'hidden'}><label for="purchaseUid">本站用户 UID</label><input id="purchaseUid" maxlength="80" placeholder="输入站点内的 UID" value="${esc(entry?.uid||'')}" ${entry?'readonly':''}></div>
        ${dramaField}${picker('purchaseSku','商品','')}${picker('purchaseMethod','支付方式','',!!entry)}</div>
      <p class="hint" id="purchasePanel" aria-live="polite"></p><div id="purchaseResult" aria-live="polite"></div></section>`,
      `<button class="btn" data-action="close">关闭</button>${entry?'':`<button class="btn" data-action="copy-link" data-id="${esc(link.id)}">复制链接</button>`}<button class="btn btn-primary" data-action="record-order">确认演示付款</button>`,true);
    updatePurchasePanel();
    const panel=$('#purchasePanel');
    syncSiteCoverage().then(ok=>{if(ok&&panel.isConnected&&!activeCheckout?.submitting)updatePurchasePanel();});
  }
  function checkoutUid(){return $('#purchaseUser').value==='custom'?$('#purchaseUid').value.trim():$('#purchaseUser').value;}
  function updatePurchasePanel(){
    if(!activeCheckout||!$('#purchaseSku'))return;
    const {link,entry}=activeCheckout,uid=checkoutUid(),env=$('#purchaseEnv').value;
    const audience=M.paymentAudience(data,link.site,uid),{key,panel}=M.templatePanel(template(link.template),audience);
    const drama=$('#purchaseDrama')?.value||M.siteDramas(data,link.site)[0]?.id;
    const skus=M.panelSkuIdsForDrama(data,panel,link.site,drama).map(id=>M.get(data.skus,id));
    const skuSelect=$('#purchaseSku'),methodSelect=$('#purchaseMethod');
    const eligible=sku=>!entry||Plans.route(data,link,entry.method,sku,uid,env,'preview',now().slice(0,10))?.source==='whitelist';
    const visibleSkus=skus.filter(eligible),sku=visibleSkus.find(s=>s.id===skuSelect.value)||visibleSkus[0];
    skuSelect.innerHTML=visibleSkus.map(s=>opt(s.id,s.name+' · '+price(s),sku?.id)).join('')||opt('','暂无可用商品','');
    skuSelect.disabled=!sku;
    const methods=Plans.available(data,link,sku,uid,env,now().slice(0,10)).filter(m=>!entry||m.id===entry.method);
    const chosen=methods.find(m=>m.id===methodSelect.value)||methods[0];
    methodSelect.innerHTML=methods.map(m=>opt(m.id,m.label,chosen?.id)).join('')||opt('','暂无可用支付方式','');
    methodSelect.disabled=!!entry||!methods.length;
    const custom=$('#purchaseUser').value==='custom';
    $('#purchaseUidField').hidden=!custom;
    $('[data-action="record-order"]').disabled=!!activeCheckout.submitting||!link.enabled||!chosen||(custom&&!uid);
    $('#purchasePanel').textContent=!link.enabled?'此推广链接已停用。':!chosen?'当前商品、用户和环境没有可用的支付方式。':(key==='default'?'通用面板':M.panelAudienceNames[audience]+'专属面板');
  }
  async function recordOrder(){
    const checkout=activeCheckout,button=$('[data-action="record-order"]');
    if(!checkout||!button||button.disabled||checkout.submitting)return;
    const fields=$('.purchase-demo .form-grid');
    checkout.submitting=true;button.disabled=true;fields.inert=true;
    try{
      const synced=await syncSiteCoverage();
      if(checkout!==activeCheckout||!button.isConnected)return;
      if(!synced){$('#purchaseResult').innerHTML=problems(['未能读取最新开通状态，请重新确认演示付款']);return;}
      recordSyncedOrder();
    }finally{
      checkout.submitting=false;
      if(button.isConnected){fields.inert=false;updatePurchasePanel();}
    }
  }
  function recordSyncedOrder(){
    refreshShared();
    const {link,entry}=activeCheckout,current=link.id?M.get(data.links,link.id):link;
    if(!current?.enabled){toast('此推广链接已停用。',true);return;}
    if(data.orders.length>=30){toast('此浏览器已保存 30 笔演示订单，可通过支付管理的「重置」重新体验。',true);return;}
    const uid=checkoutUid(),sku=$('#purchaseSku').value,method=$('#purchaseMethod').value,env=$('#purchaseEnv').value;
    if($('#purchaseUser').value==='custom'&&(!uid||/\s/.test(uid))){$('#purchaseResult').innerHTML=problems(['请填写有效的本站用户 UID']);return;}
    const result=M.snapshot(data,{...current,episode:current.episode||'1'},sku,now(),method,uid,$('#purchaseDrama')?.value,env);
    if(result.issues){$('#purchaseResult').innerHTML=problems(result.issues);updatePurchasePanel();return;}
    const order=result.order;
    if(entry&&(!order.isWhitelistTest||order.channelId!==entry.provider||entry.uid!==uid||entry.env!==env)){
      $('#purchaseResult').innerHTML=problems(['这条测试绑定已变更，请重新打开测试收银台']);updatePurchasePanel();return;
    }
    data.nextOrder++;data.orders.unshift(order);
    if(!persist()){data.nextOrder--;data.orders.shift();return;}
    render();updatePurchasePanel();
    $('#purchaseResult').innerHTML=`<div class="mp-order-result"><strong>${order.testOrder?'测试付款已完成':'演示付款已完成'}</strong>
      <p>${esc(order.id)} · ${esc(order.paymentMethod)} → ${esc(order.provider)} · ${esc(sourceName[order.source])}</p>
      <p>${esc(Plans.environments[order.environment])} · ${esc(order.accountCode)} · USD ${order.amount.toFixed(2)}</p>
      <p>支付回调已确认 · ${esc(order.site)}权益已到账${order.testOrder?'（演示）':''}</p>
      ${order.testOrder?`<button class="btn-link" data-plan-action="receipt" data-id="${esc(order.id)}">查看测试记录</button>`:''}</div>`;
  }
  function refundTest(id){
    refreshShared();
    const o=M.get(data.orders,id);if(!o?.testOrder||o.refunded)return false;
    o.refunded=now();
    if(!persist()){delete o.refunded;return false;}
    toast('已按原收款账户完成演示退款。');return true;
  }
  function renderOrders(){
    const testing=ui.orderScope==='test';
    const rows=data.orders.filter(o=>visibleSite(o.siteId)&&!!o.testOrder===testing);
    const filter=`<div class="field"><label class="sr-only" for="purchaseLogScope">订单范围</label><select id="purchaseLogScope">${opt('public','正式业务订单',testing?'test':'public')}${opt('test','白名单与沙箱测试',testing?'test':'public')}</select></div>`;
    return `<section class="panel"><div class="panel-head"><h2>示例订单记录</h2>${filter}</div>${table(['订单 / 时间','站点 / 商品','金额 / 支付方式','实际 PSP / 收款账户','配置来源'],rows.map(o=>`<tr><td>${esc(o.id)}<div class="subtext">${esc(o.created)}</div></td><td>${esc(o.site)}<div class="subtext">${esc(o.sku)} · ${esc(o.rights)}</div>${o.drama?`<div class="subtext">${esc(o.drama)}</div>`:''}</td>
      <td>${esc(o.currency)} ${o.amount.toFixed(2)}<div class="subtext">${esc(o.paymentMethod)}</div></td><td><strong>${esc(o.provider)}</strong><div class="subtext">${esc(o.account)} · ${esc(o.accountCode)}</div></td>
      <td>${sourceTag(o)}<div class="subtext">${esc(o.rule)} ${o.planRevision?'· V'+esc(o.planRevision):''}</div>${testing?esc(Plans.environments[o.environment])+(o.refunded?' · 已退款':''):''}</td></tr>`))}</section>`;
  }

  async function copyLink(id){const l=M.get(data.links,id);if(!l)return;const url=linkURL(l);try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(url);else{const a=document.createElement('textarea');a.value=url;document.body.appendChild(a);a.select();const ok=document.execCommand('copy');a.remove();if(!ok)throw Error();}toast(l.enabled?'示例链接已复制。':'已复制，请注意该链接已停用。');}catch(_){modal('手动复制链接',`<div class="field"><label for="copyURL">请选中并复制</label><input id="copyURL" readonly value="${esc(url)}"></div>`);requestAnimationFrame(()=>{$('#copyURL')?.focus();$('#copyURL')?.select();});}}

  function skuPrice(sku){
    const original=sku.originalPrice>sku.price? ` <del class="sku-original">USD ${sku.originalPrice.toFixed(2)}</del>`:'';
    if(sku.type==='subscription'){
      return `首期 USD ${sku.price.toFixed(2)}${original}<br><span class="subtext">每 ${esc(cycleLabel(sku))}续费 USD ${sku.renewalPrice.toFixed(2)}</span>`;
    }
    return esc(price(sku))+original;
  }
  function skuRights(sku){
    if(sku.kind!=='coins'||sku.type==='subscription'||!sku.benefit.bonus)return esc(sku.rights);
    const {bonus,bonusValidDays}=sku.benefit;
    const validity=bonusValidDays?` · 赠币有效期 ${bonusValidDays} 天`:'';
    return `${esc(sku.rights)} <span class="subtext">含赠送 ${bonus.toLocaleString('en-US')} 金币${validity}</span>`;
  }
  function skuStatusTag(sku){return sku.enabled?tag('已启用','success'):tag('已停用');}
  function skuStatusSwitch(sku){
    return `<button class="sku-status-switch" type="button" role="switch" data-action="toggle-sku"
      id="sku-status-${esc(sku.id)}" data-id="${esc(sku.id)}" aria-checked="${sku.enabled}" aria-label="${esc(sku.name)} 启用状态">
      <span class="sku-switch-track" aria-hidden="true"></span><span aria-hidden="true">${sku.enabled?'已启用':'已停用'}</span>
    </button>`;
  }

  function skuPriceCell(sku){
    const amount=skuMoney.format(sku.price);
    if(sku.type!=='subscription')return amount;
    return `<div>首期 ${amount}</div><div class="subtext">每 ${esc(cycleLabel(sku))}续费 ${skuMoney.format(sku.renewalPrice)}</div>`;
  }

  function skuBenefitCells(sku){
    const benefit=sku.benefit;
    if(sku.kind==='coins'){
      const period=sku.type==='subscription'?'每期 ':'';
      return `<td class="sku-number">${period}${benefit.base.toLocaleString('en-US')}</td>
        <td class="sku-number">${benefit.bonus?period+benefit.bonus.toLocaleString('en-US'):'—'}</td>
        <td>${benefit.bonusValidDays?benefit.bonusValidDays+' 天':'—'}</td>`;
    }
    if(sku.kind==='membership'){
      return `<td>${esc(benefit.name)}</td><td>${sku.type==='subscription'?'每期 ':''}${benefit.duration} ${esc(M.memberUnits[benefit.unit])}</td>`;
    }
    return `<td>${esc(sku.rights)}</td>`;
  }

  function skuPagination(total,pages){
    const first=Math.max(1,Math.min(ui.skuPage-2,pages-4));
    const buttons=Array.from({length:Math.min(pages,5)},(_,i)=>{
      const page=first+i,active=page===ui.skuPage;
      return `<button type="button" class="sku-page-button" data-action="sku-page" data-id="${page}" id="sku-page-${page}"
        aria-label="第 ${page} 页"${active?' aria-current="page"':''}>${page}</button>`;
    }).join('');
    return `<nav class="sku-pagination" aria-label="商品分页">
      <div class="field"><select id="skuPageSize" aria-label="每页条数">${skuPageSizes.map(size=>opt(String(size),size+' 条/页',String(ui.skuPageSize))).join('')}</select></div>
      <div class="sku-page-controls">
        <button type="button" class="sku-page-button sku-page-step" id="sku-prev-page" data-action="sku-page"
          data-id="${ui.skuPage-1}"${ui.skuPage===1?' disabled':''}>上一页</button>
        ${buttons}
        <button type="button" class="sku-page-button sku-page-step" id="sku-next-page" data-action="sku-page"
          data-id="${ui.skuPage+1}"${ui.skuPage===pages?' disabled':''}>下一页</button>
      </div>
      <span class="sku-page-total" aria-live="polite">共 ${total} 条</span>
    </nav>`;
  }

  function selectSkuCategory(kind){
    if(!Object.hasOwn(skuCategoryLabels,kind))return;
    ui.skuCategory=kind;
    ui.skuPage=1;
    renderKeep();
    $('#sku-category-'+kind).focus({preventScroll:true});
  }

  function renderProducts(){
    const kind=ui.skuCategory, query=ui.search.trim().toLowerCase();
    const products=data.skus.filter(s=>s.kind===kind &&
      (ui.skuStatus==='all'||String(s.enabled)===ui.skuStatus) &&
      (!query||[s.name,s.code,M.skuTradeTypes[s.type]].join(' ').toLowerCase().includes(query)));
    const pages=Math.max(1,Math.ceil(products.length/ui.skuPageSize));
    ui.skuPage=Math.min(pages,Math.max(1,ui.skuPage));
    const start=(ui.skuPage-1)*ui.skuPageSize;
    const rows=products.slice(start,start+ui.skuPageSize);
    const headers=['产品 ID / SKU','产品类型','产品名称','交易类型','产品价格','产品原价',
      ...skuBenefitColumns[kind],'启用状态','最近更新'];
    const tabs=Object.entries(skuCategoryLabels).map(([key,label])=>`<button type="button" role="tab"
      id="sku-category-${key}" data-action="sku-category" data-id="${key}"
      aria-selected="${key===kind}" aria-controls="skuCatalog" tabindex="${key===kind?'0':'-1'}">${label}</button>`).join('');
    return `<h1 class="sku-page-title">充值产品管理</h1>
      <section class="panel sku-category-panel">
        <div class="sku-category-tabs" role="tablist" aria-label="充值产品类型">${tabs}</div>
      </section>
      <section class="panel sku-catalog sku-kind-${kind}" id="skuCatalog" role="tabpanel" aria-labelledby="sku-category-${kind}">
        <div class="sku-toolbar">
          <div class="sku-filters">
            <div class="field"><input id="skuSearch" aria-label="产品搜索" value="${esc(ui.search)}" placeholder="产品名称 / SKU 编号"></div>
            <div class="field"><select id="skuStatusFilter" aria-label="筛选启用状态">
              ${opt('all','全部状态',ui.skuStatus)}${opt('true','已启用',ui.skuStatus)}${opt('false','已停用',ui.skuStatus)}
            </select></div>
          </div>
          <button type="button" class="btn btn-primary sku-add-product" data-action="new-sku">＋ 新增充值产品</button>
        </div>
      ${table(headers,rows.map(s=>`<tr>
        <td class="sku-product-code">${esc(s.code)}</td>
        <td>${skuCategoryLabels[s.kind]}</td>
        <td class="sku-product-name">${esc(s.name)}</td>
        <td>${tag(M.skuTradeTypes[s.type],s.type==='subscription'?'primary':'info')}</td>
        <td class="sku-number">${skuPriceCell(s)}</td>
        <td class="sku-number">${s.originalPrice==null?'—':skuMoney.format(s.originalPrice)}</td>
        ${skuBenefitCells(s)}
        <td>${skuStatusSwitch(s)}</td>
        <td class="sku-updated">${esc(s.updated||'—')}</td>
      </tr>`))}
      ${skuPagination(products.length,pages)}
      </section>`;
  }

  function skuBenefitsForm(draft,locked=false){
    const b=draft.benefit,readOnly=locked?' readonly':'',disabled=locked?' disabled':'';
    const recurring=draft.type==='subscription';
    if(draft.kind==='coins')return `
      ${recurring?`<div class="field"><label class="required" for="skuCycleDays">扣款周期（天）</label><input id="skuCycleDays" type="number" min="1" step="1" placeholder="例如 7" value="${esc(b.cycleDays||'')}"${readOnly}></div>`:''}
      <div class="field"><label class="required" for="skuCoinBase">${recurring?'每期基础金币':'基础金币'}</label><input id="skuCoinBase" type="number" min="1" step="1" placeholder="例如 1000" value="${esc(b.base||'')}"${readOnly}></div>
      <div class="field"><label for="skuCoinBonus">${recurring?'每期赠币':'赠送金币'}</label><input id="skuCoinBonus" type="number" min="0" step="1" placeholder="0" value="${esc(b.bonus??'')}"${readOnly}></div>
      <div class="field" id="skuBonusValidityField" hidden>
        <label for="skuBonusValidDays">赠币有效期（天）</label>
        <input id="skuBonusValidDays" type="number" min="1" step="1" inputmode="numeric" aria-describedby="skuBonusValidityHint" value="${esc(b.bonusValidDays)}"${readOnly}>
        <span class="hint" id="skuBonusValidityHint">从赠币到账时起算。</span>
      </div>`;
    if(draft.kind==='membership')return `
      <div class="field">
        <label class="required" for="skuMemberBenefit">会员权益名称</label>
        <input id="skuMemberBenefit" maxlength="60" placeholder="例如 全站 VIP 权益" value="${esc(b.name)}"${readOnly}>
      </div>
      <div class="sku-member-term">
        <div class="field">
          <label class="required" for="skuMemberDuration">${recurring?'每期会员时长':'会员有效期'}</label>
          <input id="skuMemberDuration" type="number" min="1" step="1" inputmode="numeric" value="${esc(b.duration||'')}"${readOnly}>
        </div>
        <div class="field">
          <label for="skuMemberUnit">时长单位</label>
          <select id="skuMemberUnit"${disabled}>${Object.entries(M.memberUnits).map(([key,label])=>opt(key,label,b.unit??'day')).join('')}</select>
        </div>
      </div>
      <p class="hint full">${recurring?'续费周期跟随会员时长。':''}会员权益发放到用户下单的站点。</p>`;
    return '<p class="hint full">解锁当前观看剧目的全部付费集。指定剧目的活动价可在充值模板中配置。</p>';
  }

  function openSkuEditor(id='',copy=false){
    if(ui.page!=='products')return;
    const original=id?M.get(data.skus,id):null;
    if(id&&!original)return;
    clearTimeout(toastTimer);$('#toast').className='toast';
    const fromCategory=!original;
    const isEdit=original&&!copy;
    const locked=isEdit&&M.skuTermsLocked(data,original);
    const draft=original?{...M.copy(original),id:isEdit?id:'',name:copy?original.name.slice(0,55)+' · 副本':original.name}:
      {id:'',kind:ui.skuCategory,type:'once',enabled:true,name:'',price:'',originalPrice:null,benefit:{}};
    ui.skuEditor={id:draft.id,kind:draft.kind,locked,enabled:draft.enabled};
    const title=fromCategory?'新增'+skuCategoryLabels[draft.kind]:copy?'复制为新 SKU':'编辑商品信息';
    modal(title,`
      <form id="skuForm" novalidate>
        <div class="form-grid sku-input-grid${fromCategory?' sku-create-fields':''}">
          <div class="field${fromCategory?'':' full'}">
            <label class="required" for="skuName">商品名称</label>
            <input id="skuName" value="${esc(draft.name)}" maxlength="60">
          </div>
          ${fromCategory?'':`<div class="field">
            <label class="required" for="skuKind">商品类型</label>
            <select id="skuKind"${locked?' disabled':''}>${Object.entries(M.skuTypes).map(([key,label])=>opt(key,label,draft.kind)).join('')}</select>
          </div>`}
          <div class="field"><label class="required" for="skuTradeType">交易类型</label><select id="skuTradeType"${locked||draft.kind==='drama'?' disabled':''}>${Object.entries(M.skuTradeTypes).map(([key,label])=>opt(key,label,draft.type)).join('')}</select></div>
        </div>
        <section class="sku-form-section" aria-labelledby="skuPriceHeading">
          <h3 id="skuPriceHeading">商品价格</h3>
          ${locked?'<p class="hint sku-lock-note">商品已被模板或历史订单使用。调整价格、交易类型或权益请复制为新 SKU。</p>':''}
          <div class="form-grid sku-input-grid sku-price-fields">
            <div class="field">
              <label class="required" id="skuSalesPriceLabel" for="skuSalesPrice">实际售价（USD）</label>
              <input id="skuSalesPrice" type="number" step=".01" min=".01" inputmode="decimal" placeholder="9.99" value="${esc(draft.price)}"${locked?' readonly':''}>
            </div>
            <div class="field" id="skuRenewalPriceField" hidden>
              <label for="skuRenewalPrice">每期续费价（USD）</label>
              <input id="skuRenewalPrice" type="number" step=".01" min=".01" inputmode="decimal"
                aria-describedby="skuRenewalPriceHint" data-follow-first="${draft.renewalPrice==null||draft.renewalPrice===draft.price}"
                value="${esc(draft.renewalPrice??draft.price)}"${locked?' readonly':''}>
              <span id="skuRenewalPriceHint" class="hint">默认与首购价相同。</span>
            </div>
            <div class="field">
              <label for="skuOriginalPrice">划线原价（USD，选填）</label>
              <input id="skuOriginalPrice" type="number" step=".01" min=".01" inputmode="decimal" placeholder="例如 12.99" value="${esc(draft.originalPrice)}">
            </div>
          </div>
        </section>
        <section class="sku-form-section" aria-labelledby="skuBenefitsHeading">
          <h3 id="skuBenefitsHeading">发放权益</h3>
          <div class="form-grid sku-input-grid" id="skuBenefitsFields">${skuBenefitsForm(draft,locked)}</div>
        </section>
        <section class="sku-front-preview" aria-labelledby="skuPreviewHeading">
          <h3 id="skuPreviewHeading" class="sku-front-preview-title">前端展示预览</h3>
          <div id="skuPreview" aria-live="polite"></div>
        </section>
        <div id="formErrors"></div>
      </form>`,`<button type="button" class="btn" data-action="close">取消</button>
        ${locked?`<button class="btn btn-plain" data-action="copy-sku" data-id="${esc(draft.id)}">复制为新 SKU</button>`:''}
        <button type="submit" class="btn btn-primary" form="skuForm">${isEdit?'保存修改':'保存商品'}</button>`,true);
    $('#modalRoot .modal').classList.add('sku-editor-modal');
    updateSkuPreview();
  }

  function readSkuForm(){
    const kind=$('#skuKind')?.value??ui.skuEditor.kind;
    const type=kind==='drama'?'once':$('#skuTradeType').value;
    const renewal=$('#skuRenewalPrice');
    let benefit={};
    if(kind==='coins'){
      const validity=$('#skuBonusValidDays');
      benefit={
        base:Number($('#skuCoinBase')?.value||0),
        bonus:Number($('#skuCoinBonus')?.value||0),
        bonusValidDays:validity?.validity.badInput?NaN:validity?.value?Number(validity.value):null
      };
      if(type==='subscription')benefit.cycleDays=Number($('#skuCycleDays')?.value||0);
    }
    if(kind==='membership'){
      benefit={
        name:$('#skuMemberBenefit')?.value||'',
        duration:Number($('#skuMemberDuration')?.value||0),
        unit:$('#skuMemberUnit')?.value||'day'
      };
    }
    return {id:ui.skuEditor.id,name:$('#skuName').value,kind,type,enabled:ui.skuEditor.enabled,benefit,
      price:Number($('#skuSalesPrice').value),originalPrice:$('#skuOriginalPrice').value===''?null:Number($('#skuOriginalPrice').value),
      ...(type==='subscription'?{renewalPrice:renewal.validity.badInput?NaN:renewal.value===''?null:renewal.valueAsNumber}:{})};
  }

  function updateSkuPreview(){
    const draft=readSkuForm();
    const recurring=draft.type==='subscription';
    $('#skuName').placeholder=skuNameExamples[draft.kind][draft.type];
    $('#skuRenewalPriceField').hidden=!recurring;
    $('#skuSalesPriceLabel').textContent=recurring?'首购价（USD）':'实际售价（USD）';
    const {sku,issues,requiresBonusValidity}=M.skuFields(data,draft);
    const validityField=$('#skuBonusValidityField');
    if(validityField){
      const input=$('#skuBonusValidDays');
      validityField.hidden=!(draft.benefit.bonus>0);
      input.required=requiresBonusValidity;
      input.placeholder=requiresBonusValidity?'例如 7':'沿用原规则';
      validityField.querySelector('label').classList.toggle('required',requiresBonusValidity);
    }
    const preview=$('#skuPreview');
    $('#formErrors').innerHTML='';
    if(issues.length){
      preview.innerHTML='<p class="hint">填写必填项后可预览用户看到的商品。</p>';
      return;
    }
    const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:sku.currency});
    const {base,bonus,bonusValidDays,cycleDays,duration,unit}=sku.benefit;
    const cycleCount=sku.kind==='membership'?duration:cycleDays;
    const cycleUnit=sku.kind==='membership'?unit:'day';
    const coins=value=>value.toLocaleString('en-US');
    const content=sku.kind==='coins'?
      `<strong>${coins(base+bonus)} ${recurring?'Coins per billing period':'Coins Total'}</strong>
        ${bonus?`<div class="sku-front-coin-parts"><span>${coins(base)} Coins</span><span>+${coins(bonus)} Bonus</span></div>`:''}
        ${bonusValidDays?`<span class="hint">Bonus valid for ${bonusValidDays} ${bonusValidDays===1?'day':'days'} after credit</span>`:''}`:
      `<strong>${esc(sku.name)}</strong><span class="hint">${esc(sku.rights)}</span>`;
    preview.innerHTML=`<div class="sku-front-preview-row">
      <div class="sku-front-preview-content">${content}</div>
      <div class="sku-front-preview-price">
        ${recurring?'<span class="hint">First payment</span>':''}
        <div class="sku-front-preview-amount">
          <strong>${usd.format(sku.price)}</strong>
          ${sku.originalPrice>sku.price?`<del class="sku-original">${usd.format(sku.originalPrice)}</del>`:''}
        </div>
        ${recurring?`<small>Renews at ${usd.format(sku.renewalPrice)} every ${cycleCount} ${cycleUnit}${cycleCount===1?'':'s'}</small>`:''}
      </div>
    </div>`;
  }

  function updateSkuBenefits(){
    const draft=readSkuForm();
    const tradeType=$('#skuTradeType');
    tradeType.value=draft.type;
    tradeType.disabled=ui.skuEditor.locked||draft.kind==='drama';
    $('#skuBenefitsFields').innerHTML=skuBenefitsForm(draft,ui.skuEditor.locked);
    updateSkuPreview();
  }

  function saveSku(){
    if(!ui.skuEditor||ui.page!=='products')return;
    const draft=readSkuForm(),result=M.checkSkuSave(data,draft,now());
    if(result.issues.length){modalError(result.issues);return;}
    data=result.next;
    if(!draft.id||ui.skuCategory!==draft.kind){
      ui.skuCategory=draft.kind;
      ui.skuPage=1;
      ui.search='';
      ui.skuStatus='all';
    }
    closeModal();
    renderKeep();
    persist();
    toast(draft.id?'商品信息已保存。':'商品已保存。');
    showSku(result.id);
  }

  function showSku(id){
    const sku=M.get(data.skus,id);
    if(!sku)return;
    modal('商品详情',`
      <div class="panel-head"><div><h3>${esc(sku.name)}</h3><p class="subtext">${esc(sku.code)} · ${esc(M.skuTypes[sku.kind])} · ${esc(M.skuTradeTypes[sku.type])}</p></div>${skuStatusTag(sku)}</div>
      <div class="sku-preview"><div><span>${sku.type==='subscription'?'首购与自动续费':'实际售价'}</span><strong>${skuPrice(sku)}</strong></div><div><span>到账权益</span><strong>${skuRights(sku)}</strong></div></div>
      ${sku.kind==='membership'?'<p class="hint list-gap">会员权益发放到用户下单的站点。</p>':''}
      ${sku.kind==='coins'&&sku.type==='subscription'?'<p class="hint list-gap">同档可重复订阅，每份独立扣款。首购和续费成功后均发放本期金币。</p>':''}`,
      `<button class="btn" data-action="close">关闭</button>
        <button class="btn" data-action="edit-sku" data-id="${esc(id)}">编辑信息</button>`,true);
  }

  function toggleSku(id){
    if(ui.page!=='products')return;
    const sku=M.get(data.skus,id);
    if(!sku)return;
    const enabled=!sku.enabled;
    const result=M.checkSkuSave(data,{...sku,enabled},now());
    if(result.issues.length){
      modal(enabled?'暂不能启用商品':'暂不能停用商品',problems(result.issues));
      return;
    }
    apply(result.next,enabled?'商品已启用。':'商品已停用。');
  }

  function renderTemplates(){
    const actions='<button class="btn btn-primary" data-action="new-standard-template">＋ 新建标准模板</button>';
    const rows=data.templates.filter(t=>visibleSite(t.site)).map(t=>{
      const methods=offeredMethods({site:t.site,template:t.id,mode:'default'});
      const kinds=new Set(M.templateSkuIds(t).map(id=>M.get(data.skus,id)?.kind));
      const typeTags=Object.entries(M.skuTypes).filter(([kind])=>kinds.has(kind)).map(([,label])=>tag(label)).join('');
      return `<tr>
        <td><strong>${esc(t.name)}</strong> ${tag(t.sourceId?'投放模板':'标准模板',t.sourceId?'primary':'info')}${site(t.site).template===t.id?' '+tag('站点默认','primary'):''}
          ${t.sourceId?`<div class="subtext">复制自 ${esc(template(t.sourceId).name)}</div>`:''}</td>
        <td>${esc(site(t.site).name)}</td><td><div class="template-sku-types">${typeTags}</div></td><td>${templateProductsSummary(t)}</td>
        <td>${methods.map(m=>tag(m.label)).join(' ')||tag('暂无公开方式','warning')}</td>
        <td><button class="btn-link" data-action="edit-template" data-id="${esc(t.id)}">编辑商品</button></td>
      </tr>`;
    });
    return `${heading('充值模板管理','从共用商品库选择商品，为本站配置通用及人群付费面板。',actions)}
      <section class="panel">${table(['模板名称','所属站点','商品类型','关联商品','可用支付方式','操作'],rows)}</section>`;
  }

  function switchScope(id,{page=null,quiet=false}={}){
    if(id!=='all'&&!site(id))return;
    clearTimeout(toastTimer);$('#toast').className='toast';
    const targetPage=page||ui.page,previous=scopes.get(targetPage);
    const currentForm=ui.page==='create'&&P.group(targetPage)==='links'?M.copy(ui.linkForm):null;
    if(previous===id&&!page)return;
    if(currentForm)ui.savedDraft=currentForm;
    scopes.set(targetPage,id);if(isPaymentPage())planUI.scopeChanged();ui.search='';
    if(targetPage==='links'){ui.linkSearch='';ui.linkStatus='all';}
    ui.validated=null;
    if(page)ui.page=P.group(page)==='payment'?'payment':page;
    if(currentForm){
      if(id==='all'){ui.page='links';ui.linkForm=null;}
      else ui.linkForm={site:id,providerOnly:true,name:currentForm.name,source:currentForm.source,episode:currentForm.episode,template:site(id).template,mode:'default',channelId:'',accountId:''};
    }
    persistPageScopes();
    closeModal();renderKeep();window.scrollTo(0,0);
    if(!quiet)toast(id==='all'?(currentForm?'已显示全部站点，本次链接草稿已临时保留。':'当前模块已显示全部站点。'):'当前模块已选择 '+site(id).name+(currentForm?'，面板和收款选择已重置，请重新校验。':'。'));
  }
  function chooseLinkSite(){
    modal('选择推广站点',`<div class="field"><label for="newLinkSite">为哪个站点生成推广链接</label><select id="newLinkSite">${opt('','请选择站点','')}${siteOpts('',false,true)}</select></div><p class="hint">确定后进入该站点，域名、商品和支付配置会一起切换。</p><div id="formErrors"></div>`,`<button class="btn" data-action="close">取消</button><button class="btn btn-primary" data-action="choose-link-site">进入站点并新建</button>`);
  }
  function apply(next,message){data=next;persist();closeModal();renderKeep();toast(message);}
  function reset(){confirm('重置演示数据','<p>确认后，此浏览器中所有站点都会恢复初始演示配置，支付方案、测试名单、推广链接和示例订单等记录都会重置。</p>','confirm-reset');}
  function action(name,id,target,event){
    if(name==='choose-link-site'){const id=$('#newLinkSite').value;if(!site(id)){modalError(['请选择要生成链接的站点']);return;}const draft=ui.savedDraft?.site===id?M.copy(ui.savedDraft):null;switchScope(id,{quiet:true});newLink(draft);return;}
    if(name==='new-sku'){openSkuEditor();return;}
    if(name==='sku-category'){selectSkuCategory(id);return;}
    if(name==='sku-page'){ui.skuPage=Number(id);renderKeep();return;}
    if(name==='toggle-sku'){toggleSku(id);return;}
    if(name==='copy-sku'||name==='edit-sku'){openSkuEditor(id,name==='copy-sku');return;}
    if(name==='new-standard-template'){newStandardTemplate();return;}
    if(name==='edit-template'){editTemplate(id);return;}
    if(name==='close'){closeModal();return;}
    if(name==='backdrop'){if(event.target===target)closeModal();return;}
    if(name==='new-link'){newLink();return;}
    if(name==='copy-standard-template'){copyStandardTemplate();return;}
    if(name==='template-audience'&&ui.campaignDraft){ui.templateAudience=id;renderCampaignSkus();return;}
    if(name==='add-campaign-skus'){openCampaignCatalog();return;}
    if(name==='close-campaign-catalog'){closeCampaignCatalog();return;}
    if(name==='confirm-campaign-catalog'){confirmCampaignCatalog();return;}
    if(['campaign-up','campaign-down','campaign-recommend','campaign-remove'].includes(name)){campaignSkuAction(name,id);return;}
    if(name==='check-link'){checkLink();return;}
    if(name==='generate-link'){generateLink();return;}
    if(name==='copy-link'){copyLink(id);return;}
    if(name==='link-detail'){showLink(id);return;}
    if(name==='disable-link'){confirm('停用推广链接',`<p>停用「${esc(M.get(data.links,id).name)}」后不再生成新的购买记录，历史订单保持原值。</p>`,'confirm-disable-link',id);return;}
    if(name==='confirm-disable-link'){const l=M.get(data.links,id);if(l)l.enabled=false;persist();closeModal();render();toast('推广链接已停用。');return;}
    if(name==='record-order'){recordOrder(id);return;}
    if(name==='reset'){reset();return;}
    if(name==='confirm-reset'){const revision=(readStoredBook()?.revision||data.paymentBook.revision)+1;data=M.seed();data.paymentBook=Plans.seed();data.paymentBook.revision=revision;ui.orderScope='public';try{localStorage.setItem(BOOK_KEY,JSON.stringify(data.paymentBook));}catch(_){}persist();persistSplitRules();planUI.init();closeModal();scopes.reset();persistPageScopes();Object.assign(ui,{page:'payment',search:'',skuStatus:'all',skuCategory:'coins',skuPage:1,skuPageSize:10,linkForm:null,validated:null,savedDraft:null});try{localStorage.removeItem(KEY+'-scope');}catch(_){}render();toast('已恢复示例支付方案与测试名单。');return;}
  }
  document.addEventListener('click',e=>{const planButton=e.target.closest('[data-plan-action]');if(planButton){e.preventDefault();if(!planButton.disabled)planUI.action(planButton);return;}const button=e.target.closest('[data-action]');if(button){if(button.dataset.action==='backdrop'&&e.target!==button)return;if(button.disabled)return;e.preventDefault();action(button.dataset.action,button.dataset.id,button,e);return;}const nav=e.target.closest('[data-page]');if(nav){e.preventDefault();navigate(nav.dataset.page);}});
  document.addEventListener('change',e=>{
    const el=e.target;
    if(el.id==='pageSite'){switchScope(el.value);return;}
    planUI.change(el);
    if(el.id==='linkStatus'){ui.linkStatus=el.value;renderKeep();return;}
    if(el.id==='skuStatusFilter'){ui.skuStatus=el.value;ui.skuPage=1;renderKeep();return;}
    if(el.id==='skuPageSize'){ui.skuPageSize=Number(el.value);ui.skuPage=1;renderKeep();return;}
    if(['skuKind','skuTradeType'].includes(el.id)){updateSkuBenefits();return;}
    if(el.id==='skuRenewalPrice'&&el.dataset.followFirst==='true'&&!el.value){
      el.value=$('#skuSalesPrice').value;
      updateSkuPreview();return;
    }
    if(el.id==='templateSite'&&ui.campaignDraft){
      Object.assign(ui.campaignDraft,{site:el.value,skus:[],recommendedSku:'',dramaScopes:{},audiences:{}});
      ui.templateAudience='default';
      renderCampaignSkus();return;
    }
    if(el.id==='campaignCatalogType'){renderCampaignCatalog();return;}
    if(el.name==='campaignCatalogSku'&&ui.campaignPicker){
      const {pending}=ui.campaignPicker;
      if(el.checked)pending.add(el.value);
      else pending.delete(el.value);
      updateCampaignCatalogCount();return;
    }
    if(el.name==='campaignDramaScope'||el.name==='campaignDramaTitle'){updateCampaignDramaScope(el);return;}
    if(el.id==='campaignPreviewDrama'){updateCampaignPreview();return;}
    if(el.id==='purchaseLogScope'){ui.orderScope=el.value;render();return;}
    if(['purchaseUser','purchaseDrama','purchaseEnv','purchaseSku','purchaseMethod'].includes(el.id)){
      updatePurchasePanel();$('#purchaseResult').innerHTML='';return;
    }
    if(el.id==='linkTemplate'){setLinkTemplate(el.value);renderKeep();return;}
    if(el.dataset.link){const key=el.dataset.link;if(key==='name'||key==='episode')return;ui.linkForm[key]=el.value;ui.validated=null;if(key==='site'){ui.linkForm.template=site(el.value).template;ui.linkForm.channelId='';ui.linkForm.accountId='';}if(key==='mode'){ui.linkForm.channelId='';ui.linkForm.accountId='';}if(key==='channelId'){ui.linkForm.accountId='';ui.linkForm.providerOnly=true;}renderKeep();}
  });
  document.addEventListener('input',e=>{
    const el=e.target;
    planUI.input(el);
    if(el.id==='purchaseUid'){updatePurchasePanel();$('#purchaseResult').innerHTML='';return;}
    if(el.id==='skuSearch'){ui.search=el.value;ui.skuPage=1;renderKeep();return;}
    if(el.id==='linkSearch'){ui.linkSearch=el.value;renderKeep();return;}
    if(el.id==='campaignCatalogSearch'){renderCampaignCatalog();return;}
    if(el.closest('#skuForm')){
      const renewal=$('#skuRenewalPrice');
      if(el===renewal)renewal.dataset.followFirst=String(!el.value&&!el.validity.badInput);
      if(el.id==='skuSalesPrice'&&renewal.dataset.followFirst==='true')renewal.value=el.value;
      updateSkuPreview();return;
    }
    if(el.id==='campaignName'){$('#formErrors').innerHTML='';return;}
    if(el.dataset.link&&['name','episode'].includes(el.dataset.link)){ui.linkForm[el.dataset.link]=el.value;ui.validated=null;$('#generateLink').disabled=true;$('#linkValidation').innerHTML='';}
  });
  document.addEventListener('submit',e=>{e.preventDefault();if(e.target.id==='linkForm')generateLink();if(e.target.id==='skuForm')saveSku();if(e.target.id==='campaignForm')saveCampaignTemplate();});
  document.addEventListener('keydown',e=>{
    const categoryTab=e.target.closest?.('.sku-category-tabs [role="tab"]');
    if(categoryTab&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
      const categories=Object.keys(skuCategoryLabels),index=categories.indexOf(ui.skuCategory);
      const offset=e.key==='ArrowLeft'?-1:1;
      const next=e.key==='Home'?0:e.key==='End'?categories.length-1:(index+offset+categories.length)%categories.length;
      e.preventDefault();
      selectSkuCategory(categories[next]);
      return;
    }
    const root=$('#modalRoot'),catalog=$('#campaignCatalog');
    if(!root.firstElementChild)return;
    if(e.key==='Escape'){
      if(catalog?.open){e.preventDefault();closeCampaignCatalog();}
      else closeModal();
      return;
    }
    if(e.key!=='Tab')return;
    const dialog=catalog?.open?catalog:root;
    const controls=[...dialog.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')]
      .filter(el=>el.getClientRects().length);
    if(!controls.length)return;
    const first=controls[0],last=controls.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  });
  window.prototypeApp={navigate,resetDemo:()=>action('confirm-reset')};
  const hash=location.hash.slice(1);if(['payment','channels','global','links','products','templates'].includes(hash))ui.page=P.group(hash)==='payment'?'payment':hash;
  persistPageScopes();
  render();
})();
