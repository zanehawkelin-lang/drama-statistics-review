(() => {
  'use strict';
  const M=window.PSPModel, P=window.PSPPageScopes, $=s=>document.querySelector(s);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const opt=(v,t,s)=>`<option value="${esc(v)}"${v===s?' selected':''}>${esc(t)}</option>`;
  const tag=(text,type='info')=>`<span class="tag tag-${type}">${esc(text)}</span>`;
  const now=()=>new Date().toLocaleString('sv-SE',{timeZone:'Asia/Shanghai',hour12:false}).slice(0,16);
  const KEY='dramavideo-payment-sites-demo-v1';
  const SPLIT_KEY=KEY+'-split-rules';
  const skuCategoryLabels={coins:'金币产品',membership:'会员产品',drama:'单本解锁产品'};
  const skuBenefitColumns={coins:['金币数','赠币数','赠币有效期'],membership:['会员权益','会员时长'],drama:['解锁权益']};
  const skuNameExamples={
    coins:{once:'例如 1,200 金币',subscription:'例如 金币周包'},
    membership:{once:'例如 30 天会员',subscription:'例如 VIP 月度订阅'},
    drama:{once:'例如 解锁整部剧'}
  };
  const skuPageSizes=[10,20,50];
  const skuMoney=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
  const sourceName={global:'全局默认',site:'站点覆盖',link:'链接指定',split:'站点分流'};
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
  const site=id=>M.get(data.sites,id), channel=id=>M.get(data.channels,id), account=id=>M.get(data.accounts,id), template=id=>M.get(data.templates,id);
  const scopes=loadPageScopes();
  const ui={page:'products',search:'',skuStatus:'all',skuCategory:'coins',skuPage:1,skuPageSize:10,linkSearch:'',linkStatus:'all',channelStatus:'all',accountProvider:'all',ruleDraft:null,channelDraft:null,accountDraft:null,linkForm:null,campaignDraft:null,templateAudience:'default',skuEditor:null,validated:null,pendingMutation:null};
  Object.defineProperty(ui,'site',{get:()=>scopes.get(ui.page),set:value=>scopes.set(ui.page,value)});
  let modalFocus,toastTimer;

  function loadPageScopes(){
    let saved=null,legacy=null;
    try{saved=JSON.parse(localStorage.getItem(KEY+'-scopes')||'null');legacy=localStorage.getItem(KEY+'-scope');}catch(_){}
    return P.create(data.sites.map(s=>s.id),saved,legacy);
  }
  function persistPageScopes(){try{localStorage.setItem(KEY+'-scopes',JSON.stringify(scopes.snapshot()));}catch(_){}}
  function isPaymentPage(){return P.group(ui.page)==='payment';}
  function requirePaymentManagement(){
    if(isPaymentPage())return true;
    modal('请进入支付管理','<p>共享支付资源在支付管理中维护。</p>','<button class="btn" data-action="close">取消</button><button class="btn btn-primary" data-page="payment">进入支付管理</button>');
    return false;
  }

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
      if(!d.links.every(l=>idOK(l.id)&&textOK(l.name)&&typeof l.enabled==='boolean'&&base.sites.some(s=>s.id===l.site)&&templates.some(t=>t.id===l.template&&t.site===l.site)&&['default','specific'].includes(l.mode)&&(l.mode!=='specific'||pairOK(l)))||!unique(d.links)) return base;
      if(!d.orders.every(o=>textOK(o.id)&&textOK(o.provider)&&textOK(o.account)&&textOK(o.accountCode)&&idOK(o.accountId)&&base.sites.some(s=>s.id===o.siteId)&&textOK(o.paymentMethod)&&Number.isFinite(o.amount)&&textOK(o.site))) return base;
      const orders=d.version===6?d.orders.map(o=>{
        if(o.skuId)return o;
        const skuIds=templates.filter(t=>t.site===o.siteId).flatMap(M.templateSkuIds);
        const sku=skus.find(s=>skuIds.includes(s.id)&&s.name===o.sku);
        return sku?{...o,skuId:sku.id,skuCode:o.skuCode||sku.code}:o;
      }):d.orders;
      const accounts=d.accounts.map(({supports,...account})=>account);
      const next={...base,skus,channels:d.channels,accounts,rules:d.rules,templates,links:d.links,orders,globalDefault:d.globalDefault,globalRevision:Number(d.globalRevision)||1,nextLink:Number(d.nextLink)||1009,nextOrder:Number(d.nextOrder)||1};
      return M.routingIssues(next).length?base:next;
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
    const {splitRules,...shared}=data;
    try{localStorage.setItem(KEY,JSON.stringify(shared));}catch(_){toast('本次操作已生效，当前浏览器无法保留记录。');}
  }
  function persistSplitRules(rules=data.splitRules){
    try{localStorage.setItem(SPLIT_KEY,JSON.stringify(rules));}
    catch(_){return false;}
    return true;
  }
  function toast(message,error=false){clearTimeout(toastTimer);const el=$('#toast');el.textContent=message;el.className='toast show'+(error?' error':'');toastTimer=setTimeout(()=>el.className='toast',3100);}
  function closeModal(){
    $('#modalRoot').innerHTML='';
    ui.campaignDraft=null;
    ui.campaignPicker=null;
    ui.skuEditor=null;
    document.body.classList.remove('modal-open');
    if(modalFocus?.isConnected)modalFocus.focus({preventScroll:true});
  }
  function modal(title,body,footer='',wide=false){
    if(!$('#modalRoot').firstElementChild)modalFocus=document.activeElement;
    $('#modalRoot').innerHTML=`<div class="modal-backdrop" data-action="backdrop"><section class="modal${wide?' modal-wide':''}" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><header class="modal-header"><h2 id="modalTitle">${esc(title)}</h2><button type="button" class="close-btn" aria-label="关闭对话框" data-action="close">×</button></header><div class="modal-body">${body}</div><footer class="modal-footer">${footer||'<button class="btn" data-action="close">关闭</button>'}</footer></section></div>`;
    document.body.classList.add('modal-open');requestAnimationFrame(()=>$('#modalRoot button')?.focus());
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
    const helper=ui.page==='create'?'切换站点后，付费面板和收款选择会重置，请重新校验。':payment?'选择站点查看生效配置和关联账户；共享账户变更会提示全部影响范围。':`筛选仅影响${moduleName}，其他模块的站点选择保持独立。`;
    const scopeInfo=['templates','links'].includes(ui.page)?'':`<div class="page-scope-info"><strong>${current?esc(current.name+' · '+current.domain):'全部站点'}</strong><span>${esc(helper)}</span></div>`;
    return head+`<div class="page-scope-bar"><div class="field page-site-field"><label for="pageSite">站点</label><select id="pageSite">${siteOpts(ui.site,true,true)}</select></div>${scopeInfo}</div>`;
  }
  function siteOpts(value,all=false,withDomain=false){return (all?opt('all','全部站点',value):'')+data.sites.map(s=>opt(s.id,s.name+(withDomain?' · '+s.domain:''),value)).join('');}
  function eligibleAccounts(channelId,siteIds=[]){return data.accounts.filter(a=>a.channelId===channelId&&channel(channelId)?.enabled&&a.enabled&&a.environment==='live'&&siteIds.every(id=>a.siteIds.includes(id)&&M.methodsFor(data,id,a.id).length));}
  function channelOpts(value,{placeholder=false,siteId='',all=false,templateId=''}={}){
    return (placeholder?opt('','请选择 PSP',value):'')+data.channels.filter(c=>all||(c.enabled&&(!siteId||eligibleAccounts(c.id,[siteId]).length))).map(c=>{
      const unavailable=templateId&&siteId&&!eligibleAccounts(c.id,[siteId]).some(a=>!M.compatible(data,siteId,c.id,a.id,templateId).length);
      return `<option value="${esc(c.id)}"${c.id===value?' selected':''}${unavailable?' disabled':''}>${esc(c.provider+(unavailable?'（当前面板不可用）':!c.enabled?'（已停用）':''))}</option>`;
    }).join('');
  }
  function accountOpts(channelId,value,siteIds=[],templateId=''){
    return opt('','请选择收款账户',value)+eligibleAccounts(channelId,siteIds).map(a=>{
      const unavailable=templateId&&siteIds.length===1&&M.compatible(data,siteIds[0],channelId,a.id,templateId).length;
      return `<option value="${esc(a.id)}"${a.id===value?' selected':''}${unavailable?' disabled':''}>${esc(a.name+' · '+a.code+(unavailable?'（与模板商品不兼容）':''))}</option>`;
    }).join('');
  }
  function accountLine(a){return a?`${esc(a.name)}<div class="subtext mono">${esc(a.code)}</div>`:'尚未选择收款账户';}
  function checks(name,values,chosen){return values.map(v=>`<label class="radio-option"><input type="checkbox" name="${name}" value="${esc(v[0])}"${chosen.includes(v[0])?' checked':''}>${esc(v[1])}</label>`).join('');}
  function checkedValues(name){return [...document.querySelectorAll(`[name="${name}"]:checked`)].map(e=>e.value);}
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

  function paymentSummary(){
    const global=ui.site==='all',s=site(ui.site),r=global?{...data.globalDefault,channel:channel(data.globalDefault.channelId),account:account(data.globalDefault.accountId),source:'global'}:M.effective(data,ui.site);
    const own=r.source==='site',inherited=data.sites.filter(s=>!data.rules.some(x=>x.enabled&&x.siteIds.includes(s.id))).length;
    const actions=global?'<button class="btn btn-primary" data-action="edit-global">修改全局默认</button><button class="btn" data-action="show-site-results">查看各站生效结果</button><button class="btn" data-action="show-site-rules">管理站点指定配置</button>':`<button class="btn btn-primary" data-action="edit-site-default">修改本站收款配置</button>${own?'<button class="btn" data-action="restore-site-default">恢复继承全局</button>':''}<button class="btn" data-action="edit-global">修改全局默认</button>`;
    return `<section class="panel payment-current"><div class="panel-head"><div><h2>${global?'全局默认收款配置':esc(s.name)+' 当前收款配置'}</h2><span class="subtext">${global?`${inherited} 个站点继承全局 · ${data.sites.length-inherited} 个站点单独指定`:'配置来源：'+(own?esc(r.rule.name):'继承全局默认')}</span></div>${sourceTag(r)}</div><div class="payment-current-row"><div class="default-provider"><div class="provider-logo ${esc(r.channel?.provider.toLowerCase()||'')}">${esc(r.channel?.provider[0]||'?')}</div><div><strong>${esc(r.channel?.provider||'暂不可用')}</strong><div>${esc(r.account?.name||'')}</div><div class="subtext mono">${esc(r.account?.code||'')}</div></div></div><div class="actions">${actions}</div></div>${global?'<p class="hint">未单独指定的站点整组继承此 PSP 与账户。支付方式可按站点单独设置。</p>':renderMethods(r)+(r.error?problems([r.error]):'')}<p class="hint payment-routing-hint">收款优先级为链接指定 ＞ 符合条件的站点分流 ＞ 站点指定 ＞ 全局默认。已创建订单和原订阅保留原收款关系。</p></section>`;
  }
  function splitStatus(rule){
    if(!rule)return tag('未配置');
    if(!rule.enabled)return tag('已暂停');
    return M.validateSplitRule(data,rule).issues.length?tag('待处理','warning'):tag('已启用','success');
  }
  function splitSummary(){
    const current=site(ui.site);
    const rule=current?M.getSplitRule(data,current.id):null;
    const active=data.splitRules.filter(item=>item.enabled&&!M.validateSplitRule(data,item).issues.length);
    const description=rule?rule.groups.map(group=>esc(account(group.accountId)?.name||'账户不可用')+' '+group.percent+'%').join(' / '):
      current?'按比例将符合条件的新订单分配给本站的收款账户。':`${data.sites.length} 个站点 · ${data.splitRules.length} 条配置 · ${active.length} 个站点已启用`;
    return `<section class="panel split-panel" aria-labelledby="splitPanelTitle">
      <div class="split-panel-body"><div class="split-panel-heading"><h2 id="splitPanelTitle">PSP 流量分配</h2>${current?splitStatus(rule):''}</div>
        <p class="subtext">${description}</p></div>
      <button type="button" class="btn btn-plain" id="editTrafficSplit" data-action="edit-split" data-id="${esc(current?.id||'')}">配置分流</button>
    </section>`;
  }
  function splitAccounts(siteId){
    return data.channels.flatMap(c=>eligibleAccounts(c.id,[siteId]));
  }
  function suggestedSplit(siteId){
    const current=M.effective(data,siteId);
    const first={channelId:current.channel?.id||'',accountId:current.account?.id||'',percent:90};
    const second={channelId:'',accountId:'',percent:10};
    const rule={siteId,groups:[first,second],enabled:false};
    const candidates=splitAccounts(siteId).filter(a=>a.id!==first.accountId);
    const compatible=candidates.filter(a=>!M.validateSplitRule(data,{
      ...rule,groups:[first,{channelId:a.channelId,accountId:a.id,percent:10}]
    }).issues.length);
    const offer=compatible.find(a=>a.channelId!==first.channelId)||compatible[0];
    if(offer)rule.groups[1]={channelId:offer.channelId,accountId:offer.id,percent:10};
    return rule;
  }
  function splitGroupFields(groups,siteId){
    const accounts=splitAccounts(siteId);
    return groups.map((group,index)=>{
      const label=M.splitGroupLabel(index);
      const otherAccounts=new Set(groups.filter((_,i)=>i!==index).map(g=>g.accountId));
      const available=accounts.filter(a=>!otherAccounts.has(a.id));
      const pspOptions=data.channels.filter(c=>c.id===group.channelId||accounts.some(a=>a.channelId===c.id))
        .map(c=>{
          const disabled=!available.some(a=>a.channelId===c.id);
          return `<option value="${esc(c.id)}"${c.id===group.channelId?' selected':''}${disabled?' disabled':''}>${esc(c.provider)}</option>`;
        }).join('');
      const accountOptions=data.accounts.filter(a=>a.id===group.accountId||(a.channelId===group.channelId&&accounts.includes(a)))
        .map(a=>{
          const disabled=!available.includes(a);
          const note=otherAccounts.has(a.id)?'（已选）':disabled?'（不可用）':'';
          return `<option value="${esc(a.id)}"${a.id===group.accountId?' selected':''}${disabled?' disabled':''}>${esc(a.name+' · '+a.code+note)}</option>`;
        }).join('');
      return `<div class="split-group" role="group" aria-label="收款组 ${label}">
        <span class="split-group-label"><span class="split-swatch swatch-${index%6}" aria-hidden="true"></span>${label} 组</span>
        <div class="field split-psp"><label for="splitPSP${label}">支付服务商</label><select id="splitPSP${label}" data-split-psp="${label}">${opt('','请选择 PSP',group.channelId)+pspOptions}</select></div>
        <div class="field split-account"><label for="splitAccount${label}">收款账户</label><select id="splitAccount${label}" data-split-group="${label}">${opt('','请选择收款账户',group.accountId)+accountOptions}</select></div>
        <div class="field split-percent"><label for="splitPercent${label}">流量比例</label><div class="split-number"><input id="splitPercent${label}" data-split-rate="${label}" type="number" inputmode="numeric" min="0" max="100" step="1" value="${Number.isFinite(group.percent)?group.percent:''}"><span>%</span></div></div>
        <button type="button" class="text-btn split-remove" data-action="remove-split-group" data-id="${index}" aria-label="移除收款组 ${label}"${groups.length<=2?' disabled title="分流至少需要两个收款组"':''}>移除</button>
      </div>`;
    }).join('');
  }
  function editSplitRule(siteId=''){
    if(!isPaymentPage())return;
    data.splitRules=loadSplitRules(data);
    const scoped=site(ui.site);
    const current=scoped||site(siteId)||site(data.splitRules[0]?.siteId)||data.sites[0];
    const saved=M.getSplitRule(data,current.id);
    const draft=saved||suggestedSplit(current.id);
    const baseline=M.effective(data,current.id);
    modal('配置 PSP 流量分配',`<form id="splitForm" data-revision="${saved?.revision||0}">
      <div class="form-grid split-settings">
        <div class="field"><label for="splitSite">适用站点</label><select id="splitSite"${scoped?' disabled':''}>${siteOpts(current.id,false,true)}</select></div>
        <div class="field"><label for="splitEnabled">分流状态</label><select id="splitEnabled">${opt('true','启用',String(draft.enabled))}${opt('false','暂停',String(draft.enabled))}</select></div>
      </div>
      <p class="hint split-baseline">本站默认收款：${esc(baseline.account?.name||'待配置')}。暂停分流后，新订单继续按默认收款配置处理。</p>
      <div class="split-list-head"><h3>分流服务商</h3><button class="btn btn-plain" id="addSplitGroup" data-action="add-split-group" type="button">添加服务商</button></div>
      <div class="split-columns" aria-hidden="true"><span>收款组</span><span>支付服务商</span><span>收款账户</span><span>流量比例</span><span></span></div>
      <div id="splitGroups">${splitGroupFields(draft.groups,current.id)}</div>
      <div class="split-allocation"><div class="split-meter" id="splitMeter" aria-hidden="true"></div><div>流量合计 <output id="splitTotal" aria-live="polite"></output></div></div>
      <div id="splitCheck" aria-live="polite"></div>
    </form>`,`<div class="actions">${saved?.enabled?`<button class="btn" data-action="pause-split" data-id="${esc(current.id)}">暂停分流</button>`:''}
      <button class="btn" data-action="close">取消</button><button type="submit" form="splitForm" class="btn btn-primary" id="saveTrafficSplit">保存分流配置</button></div>`,true);
    $('#modalRoot .modal').classList.add('split-modal');
    updateSplitForm();
  }
  function readSplitRule(){
    const groups=[...document.querySelectorAll('#splitGroups .split-group')].map(row=>({
      channelId:row.querySelector('[data-split-psp]').value,
      accountId:row.querySelector('[data-split-group]').value,
      percent:row.querySelector('[data-split-rate]').valueAsNumber
    }));
    return {siteId:$('#splitSite').value,enabled:$('#splitEnabled').value==='true',groups};
  }
  function redrawSplitGroups(rule,focusId){
    $('#splitGroups').innerHTML=splitGroupFields(rule.groups,rule.siteId);
    updateSplitForm();
    document.getElementById(focusId)?.focus();
  }
  function addSplitGroup(){
    const rule=readSplitRule();
    if(rule.groups.some(group=>!group.accountId))return;
    const choices=splitAccounts(rule.siteId).filter(a=>!rule.groups.some(g=>g.accountId===a.id));
    const next=choices.find(a=>!rule.groups.some(g=>g.channelId===a.channelId))||choices[0];
    if(!next)return;
    const assigned=rule.groups.reduce((sum,g)=>sum+(Number.isFinite(g.percent)?g.percent:0),0);
    rule.groups.push({channelId:next.channelId,accountId:next.id,percent:Math.max(0,Math.min(100,100-assigned))});
    redrawSplitGroups(rule,'splitPercent'+M.splitGroupLabel(rule.groups.length-1));
  }
  function removeSplitGroup(index){
    const rule=readSplitRule();
    if(rule.groups.length<=2||!Number.isInteger(index)||index<0||index>=rule.groups.length)return;
    rule.groups.splice(index,1);
    redrawSplitGroups(rule,'splitPSP'+M.splitGroupLabel(Math.min(index,rule.groups.length-1)));
  }
  function updateSplitForm(){
    const rule=readSplitRule();
    const {issues}=M.validateSplitRule(data,rule);
    const total=rule.groups.reduce((sum,g)=>sum+g.percent,0);
    const complete=Number.isFinite(total);
    $('#splitTotal').textContent=complete?total+'%':'—';
    $('#splitTotal').classList.toggle('split-total-error',complete&&total!==100);
    $('#splitMeter').innerHTML=rule.groups.map((g,i)=>`<span class="swatch-${i%6}" style="width:${Number.isFinite(g.percent)?Math.max(0,Math.min(100,g.percent)):0}%"></span>`).join('');
    const add=$('#addSplitGroup');
    const incomplete=rule.groups.some(group=>!group.accountId);
    const exhausted=!splitAccounts(rule.siteId).some(a=>!rule.groups.some(g=>g.accountId===a.id));
    add.disabled=incomplete||exhausted;
    add.title=incomplete?'请先选齐各组的收款账户':exhausted?'本站可用的收款账户已全部添加':'';
    $('#splitCheck').innerHTML=problems(issues);
    const save=$('#saveTrafficSplit');
    save.disabled=!!issues.length;
    save.textContent=rule.enabled?'保存并启用':'保存为暂停';
  }
  function applySplit(next,message){
    if(!persistSplitRules(next.splitRules)){toast('当前浏览器未能保存分流规则。',true);return;}
    data=next;
    closeModal();
    renderKeep();
    toast(message);
  }
  function currentSplitState(siteId,revision){
    const latest={...data,splitRules:loadSplitRules(data)};
    if((M.getSplitRule(latest,siteId)?.revision||0)===revision)return latest;
    data=latest;
    editSplitRule(siteId);
    toast('本站分流配置已更新，请核对最新比例后再保存。',true);
    return null;
  }
  function saveSplitRule(){
    if(!isPaymentPage()||!$('#splitForm'))return;
    const rule=readSplitRule();
    if(ui.site!=='all'&&ui.site!==rule.siteId)return;
    const latest=currentSplitState(rule.siteId,Number($('#splitForm').dataset.revision));
    if(!latest)return;
    const result=M.checkSplitSave(latest,rule);
    if(result.issues.length){updateSplitForm();return;}
    applySplit(result.next,site(rule.siteId).name+(rule.enabled?' 分流规则已启用。':' 分流配置已保存，当前为暂停。'));
  }
  function pauseSplitRule(siteId,confirmed=false){
    if(!isPaymentPage())return;
    const rule=M.getSplitRule(data,siteId);
    if(!rule?.enabled)return;
    if(!confirmed){
      const baseline=M.effective(data,siteId);
      modal('暂停本站分流',`<p>暂停后，${esc(site(siteId).name)} 的后续默认收款订单使用 ${esc(baseline.account?.name||'现行默认配置')}。</p>`,
        `<button class="btn" data-action="edit-split" data-id="${esc(siteId)}">返回配置</button>
        <button class="btn btn-primary" data-action="confirm-pause-split" data-id="${esc(siteId)}">确认暂停</button>`);
      return;
    }
    const latest=currentSplitState(siteId,rule.revision);
    if(!latest)return;
    const splitRules=latest.splitRules.map(item=>item.siteId===siteId?{...item,enabled:false,revision:item.revision+1}:item);
    applySplit({...latest,splitRules},site(siteId).name+' 已暂停分流，本站默认收款生效。');
  }
  function showSiteResults(){
    modal('各站当前默认收款结果',table(['站点','默认 PSP / 收款账户','本站支付方式','配置来源','PSP 流量分配'],data.sites.map(s=>{
      const r=M.effective(data,s.id);
      return `<tr><td>${esc(s.name)}<div class="subtext">${esc(s.domain)}</div></td><td><strong>${esc(r.channel?.provider||'不可用')}</strong>${accountLine(r.account)}${r.error?`<div class="field-error">${esc(r.error)}</div>`:''}</td><td>${r.error?tag('不可用','warning'):M.methodsFor(data,s.id,r.account.id).map(m=>tag(m,'primary')).join(' ')}</td><td>${sourceTag(r)}<div class="subtext">${esc(r.rule?.name||'全局默认配置')}</div></td><td>${splitStatus(M.getSplitRule(data,s.id))}</td></tr>`;
    })),'<button class="btn" data-action="close">关闭</button>',true);
  }
  function showSiteRules(){
    modal('站点指定配置',`<p class="hint rule-list-hint">同一站点最多有一条启用配置；一条配置可适用于多个站点。停用后恢复继承全局。</p>${table(['配置名称 / 适用站点','PSP / 收款账户','状态','操作'],data.rules.map(r=>`<tr><td><strong>${esc(r.name)}</strong><div class="subtext">${r.siteIds.map(id=>esc(site(id).name)).join('、')}</div></td><td><strong>${esc(channel(r.channelId)?.provider)}</strong>${accountLine(account(r.accountId))}</td><td>${tag(r.enabled?'已启用':'已停用',r.enabled?'success':'info')}</td><td><div class="actions"><button class="btn-link" data-action="edit-rule" data-id="${r.id}">编辑</button><button class="btn-link" data-action="toggle-rule" data-id="${r.id}">${r.enabled?'停用':'启用'}</button>${!r.enabled?`<button class="btn-link" data-action="delete-rule" data-id="${r.id}">删除</button>`:''}</div></td></tr>`))}`,'<button class="btn" data-action="close">关闭</button><button class="btn btn-primary" data-action="new-rule">新增站点配置</button>',true);
  }
  function accountDefaultAction(a){
    const global=ui.site==='all',r=global?data.globalDefault:M.effective(data,ui.site),current=global?r.accountId:r.account?.id;
    if(current===a.id)return tag(global?'全局默认':'本站默认','primary');
    const issues=global?M.checkGlobal(data,{channelId:a.channelId,accountId:a.id}).issues:M.compatible(data,ui.site,a.channelId,a.id,site(ui.site).template);
    return `<button class="btn-link" data-action="${global?'use-global-account':'use-site-account'}" data-id="${a.id}"${issues.length?' disabled title="'+esc(issues[0])+'"':''}>${global?'设为全局默认':'设为本站默认'}</button>`;
  }
  function renderPayment(){
    const global=ui.site==='all',scoped=data.accounts.filter(a=>global||a.siteIds.includes(ui.site));
    const providers=data.channels.filter(c=>global||scoped.some(a=>a.channelId===c.id));
    const rows=scoped.filter(a=>(ui.accountProvider==='all'||a.channelId===ui.accountProvider)&&(ui.channelStatus==='all'||String(a.enabled)===ui.channelStatus)&&(!ui.search||`${channel(a.channelId).provider} ${a.name} ${a.code}`.toLowerCase().includes(ui.search.toLowerCase())));
    const actions='<button class="btn btn-plain" data-action="reset" title="重置全部站点的演示数据">重置</button><button class="btn" data-action="new-channel">新增 PSP</button><button class="btn btn-primary" data-action="new-account">新增收款账户</button>';
    return `${heading('支付管理','',actions)}${paymentSummary()}${splitSummary()}
      <details class="panel payment-providers"><summary><span><strong>支付服务商</strong><span class="subtext">${providers.length} 家 PSP · ${scoped.length} 个${global?'':'本站关联'}账户</span></span><span class="hint">展开管理 PSP</span></summary>
      <div class="psp-service-grid">${providers.map(c=>{const accounts=scoped.filter(a=>a.channelId===c.id),available=eligibleAccounts(c.id,global?[]:[ui.site]);return `<article class="psp-service"><div class="psp-service-heading"><div class="provider-logo ${esc(c.provider.toLowerCase())}">${esc(c.provider[0])}</div><div><strong>${esc(c.name)}</strong><div class="subtext">${accounts.length} 个账户 · ${available.length} 个可用</div></div>${tag(c.enabled?'已启用':'已停用',c.enabled?'success':'info')}</div><div class="actions"><button class="btn-link" data-action="filter-provider" data-id="${c.id}">查看账户</button><button class="btn-link" data-action="new-account" data-id="${c.id}">新增账户</button><button class="btn-link" data-action="edit-channel" data-id="${c.id}">编辑</button><button class="btn-link" data-action="toggle-channel" data-id="${c.id}">${c.enabled?'停用 PSP':'启用 PSP'}</button></div></article>`;}).join('')||'<div class="empty">本站尚未关联 PSP，可新增收款账户并授权本站。</div>'}</div></details>
      <section class="panel" id="accountPanel"><div class="panel-head"><div><h2>收款账户</h2><span class="subtext">账户能力和授权对所有关联站点生效，本站支付方式可以单独配置。</span></div></div>
      <div class="filter-bar"><div class="field"><label for="accountProvider">所属 PSP</label><select id="accountProvider">${opt('all','全部 PSP',ui.accountProvider)}${providers.map(c=>opt(c.id,c.provider,ui.accountProvider)).join('')}</select></div><div class="field grow"><label for="channelSearch">账户搜索</label><input id="channelSearch" placeholder="PSP / 账户名称 / 商户号" value="${esc(ui.search)}"></div><div class="field"><label for="channelStatus">账户状态</label><select id="channelStatus">${opt('all','全部状态',ui.channelStatus)}${opt('true','已启用',ui.channelStatus)}${opt('false','已停用',ui.channelStatus)}</select></div><button class="btn" data-action="reset-filters">重置</button></div>
      <div class="list-gap">${table(['PSP / 收款账户','商户号 / 环境',global?'账户支持能力':'本站启用支付方式','关联站点','操作'],rows.map(a=>{const methods=global?a.methods:M.methodsFor(data,ui.site,a.id);return `<tr><td><strong>${esc(a.name)}</strong><div class="subtext">${esc(channel(a.channelId).provider)} ${a.id===data.globalDefault.accountId?tag('全局默认','primary'):''}</div></td><td><span class="mono">${esc(a.code)}</span><div class="subtext">${a.environment==='live'?'正式环境':'测试环境'}</div></td><td>${methods.length?methods.map(x=>tag(x,'primary')).join(' '):tag('本站未启用支付方式','warning')}<div class="subtext">${a.types.map(t=>t==='subscription'?'自动续费':'一次性支付').join(' / ')}</div>${!global?`<div class="subtext">账户能力：${esc(a.methods.join('、'))}</div>`:''}</td><td>${a.siteIds.map(id=>esc(site(id).name)).join('、')} ${tag(a.enabled&&channel(a.channelId).enabled?'已启用':'不可用',a.enabled&&channel(a.channelId).enabled?'success':'warning')}</td><td><div class="actions">${accountDefaultAction(a)}<button class="btn-link" data-action="account-detail" data-id="${a.id}">详情</button><button class="btn-link" data-action="edit-account" data-id="${a.id}">编辑</button><button class="btn-link" data-action="toggle-account" data-id="${a.id}">${a.enabled?'停用':'启用'}</button>${!global?`<button class="btn-link" data-action="site-methods" data-id="${a.id}">配置本站支付方式</button>`:''}</div></td></tr>`;}))}</div><div class="pagination"><span>共 ${rows.length} 个账户</span></div></section>`;
  }
  function editGlobal(accountId=''){
    if(!requirePaymentManagement())return;
    const chosen=account(accountId),g=chosen?{channelId:chosen.channelId,accountId:chosen.id}:data.globalDefault;
    modal('修改全局默认收款配置',`<div class="form-grid"><div class="field"><label class="required" for="globalDefaultSelect">默认 PSP</label><select id="globalDefaultSelect">${channelOpts(g.channelId)}</select></div><div class="field"><label class="required" for="globalDefaultAccount">收款账户</label><select id="globalDefaultAccount">${accountOpts(g.channelId,g.accountId)}</select></div></div><div class="alert alert-info">变更前检查默认面板和在用链接的商品与账户关联。已指定账户的链接、已有订单和原有订阅保留原支付关系。</div><div id="globalCheck"></div>`,`<button class="btn" data-action="close">取消</button><button class="btn btn-primary" data-action="save-global">保存全局默认</button>`,true);
    updateGlobalCheck();
  }
  function readGlobal(){return {channelId:$('#globalDefaultSelect').value,accountId:$('#globalDefaultAccount').value};}
  function updateGlobalCheck(){
    const result=M.checkGlobal(data,readGlobal()),names=data.sites.filter(s=>!data.rules.some(r=>r.enabled&&r.siteIds.includes(s.id))).map(s=>s.name);
    $('#globalCheck').innerHTML=problems(result.issues)+`<div class="subtext">当前直接受影响的站点：${esc(names.join('、')||'无')}。已启用站点配置保持原 PSP 和账户。</div>`;
    $('[data-action="save-global"]').disabled=!!result.issues.length;
  }
  function editRule(id){
    if(!requirePaymentManagement())return;
    ui.ruleDraft=id?M.copy(M.get(data.rules,id)):{id:'cover-'+Date.now(),name:'',siteIds:[],channelId:'waffo',accountId:'',enabled:true,updated:now()};
    const r=ui.ruleDraft;
    const choices=data.sites.map(s=>{
      const used=data.rules.find(x=>x.id!==r.id&&x.enabled&&x.siteIds.includes(s.id)),current=M.effective(data,s.id);
      return `<label class="site-choice${used?' site-choice-occupied':''}"><input type="checkbox" name="ruleSites" value="${s.id}"${r.siteIds.includes(s.id)?' checked':''}><span><strong>${esc(s.name)}</strong><small>${esc(s.domain)}</small><span class="site-choice-current">当前：${esc(current.channel?.provider||'不可用')} · ${current.rule?.id===r.id?'本配置':current.source==='site'?'其他站点配置':'全局默认'}</span>${used?`<span class="site-choice-note">已由「${esc(used.name)}」管理</span>`:''}</span></label>`;
    }).join('');
    modal(id?'编辑站点收款配置':'新增站点收款配置',`<form id="ruleForm"><div class="form-grid">
      <div class="field"><label class="required" for="ruleName">配置名称</label><input id="ruleName" maxlength="60" placeholder="例如：TideWatch 收款配置" value="${esc(r.name)}"></div>
      <div class="field"><label for="ruleEnabled">保存后状态</label><select id="ruleEnabled">${opt('true','启用，保存后生效',String(r.enabled))}${opt('false','停用，仅保留配置',String(r.enabled))}</select></div>
      <div class="field full" role="group" aria-labelledby="ruleSitesLabel" aria-describedby="ruleSitesHint ruleValidation"><div class="rule-sites-head"><span class="field-label required" id="ruleSitesLabel">适用站点（多选）</span><span class="rule-site-count" id="ruleSiteCount" role="status"></span></div><div class="site-choice-grid">${choices}</div><span class="hint" id="ruleSitesHint">所选站点共用以下 PSP 与收款账户；同一站点仅可启用一条配置。</span></div>
      <div class="field"><label class="required" for="rulePSP">支付服务商（PSP）</label><select id="rulePSP">${channelOpts(r.channelId,{all:true})}</select><span class="hint" id="rulePSPHint"></span></div>
      <div class="field"><label class="required" for="ruleAccountSelect">收款账户</label><select id="ruleAccountSelect" aria-describedby="ruleAccountHint">${accountOpts(r.channelId,r.accountId,r.siteIds)}</select><span class="hint" id="ruleAccountHint"></span></div>
      </div><div id="ruleValidation" aria-live="polite"></div><section class="rule-impact" aria-labelledby="ruleImpactTitle"><div class="rule-impact-head"><h3 id="ruleImpactTitle">保存后生效预览</h3><span class="hint" id="ruleImpactCount"></span></div><div id="ruleImpactRows"></div><p class="hint rule-effect-note" id="ruleEffectNote"></p></section><div id="formErrors"></div></form>`,`<span class="rule-save-status" id="ruleSaveStatus" role="status"></span><div class="actions"><button class="btn" data-action="close">取消</button><button class="btn btn-primary" data-action="save-rule">保存并生效</button></div>`,true);
    $('#modalRoot .modal').classList.add('rule-modal');
    updateRuleAccounts(false);
  }
  function readRule(){return {...ui.ruleDraft,name:$('#ruleName').value.trim(),siteIds:checkedValues('ruleSites'),channelId:$('#rulePSP').value,accountId:$('#ruleAccountSelect').value,enabled:$('#ruleEnabled').value==='true',updated:now()};}
  function updateRuleAccounts(clear){
    const c=$('#rulePSP').value,ids=checkedValues('ruleSites'),value=clear?'':$('#ruleAccountSelect').value;
    const accounts=data.accounts.filter(a=>a.channelId===c),select=$('#ruleAccountSelect');
    select.innerHTML=opt('',ids.length?'请选择收款账户':'请先选择适用站点',value)+accounts.map(a=>{
      const issues=M.pairIssues(data,{channelId:c,accountId:a.id},ids),reason=issues.join('；');
      return `<option value="${esc(a.id)}"${a.id===value?' selected':''}${issues.length?' disabled':''}>${esc(a.name+' · '+a.code+(reason?'（不可用：'+reason+'）':''))}</option>`;
    }).join('');
    select.disabled=!ids.length;
    const usable=accounts.filter(a=>!M.pairIssues(data,{channelId:c,accountId:a.id},ids).length).length;
    $('#rulePSPHint').textContent=!ids.length?'先选择站点，再选择可用于这些站点的账户。':`${channel(c)?.provider||'当前 PSP'} 有 ${usable} 个账户可用于全部所选站点。`;
    const selected=account(select.value),issues=selected?M.pairIssues(data,{channelId:c,accountId:selected.id},ids):[];
    if(ids.length&&issues.length)select.value='';
    select.setAttribute('aria-invalid',String(!!ids.length&&!!issues.length));
    $('#ruleAccountHint').className='hint'+(issues.length?' rule-field-error':'');
    $('#ruleAccountHint').textContent=!ids.length?'选择站点后可查看账户可用范围。':issues.length?'已清空原选账户：'+issues.join('；')+'。请重新选择。':!usable?'当前 PSP 没有可用账户。不可用原因见下拉选项，请更换 PSP 或在渠道管理中调整账户授权。':clear?'已切换 PSP，请重新选择其下的收款账户。':'仅正式环境、已启用且授权给全部所选站点的账户可选。';
    updateRulePreview();
  }
  function updateRulePreview(){
    const r=readRule(),result=M.checkRule(data,r),old=M.get(data.rules,r.id),ids=[...new Set([...(old?.siteIds||[]),...r.siteIds])];
    $('#ruleSiteCount').textContent='已选 '+r.siteIds.length+' / '+data.sites.length+' 个站点';
    const required=['请填写配置名称','请至少选择一个适用站点','请选择 PSP','请选择收款账户'];
    const issues=result.issues.filter(x=>!required.includes(x));
    $('#ruleValidation').innerHTML=issues.length?`<div class="rule-validation"><strong>暂不能保存此配置</strong><ul>${issues.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:'';
    const resolution=(d,id)=>{
      const resolved=M.effective(d,id);
      if(resolved.error)return `<span class="rule-field-error">${esc(resolved.error)}</span>`;
      return `<strong>${esc(resolved.channel.provider)}</strong><span>${esc(resolved.account.name)}</span><small>${esc(resolved.account.code)}</small><small>${resolved.source==='site'?'站点配置':'全局默认'} · ${esc(M.methodsFor(d,id,resolved.account.id).join(' / '))}</small>`;
    };
    const signature=x=>[x.channel?.id,x.account?.id,x.source,x.error||''].join('|');
    const changed=ids.filter(id=>signature(M.effective(data,id))!==signature(M.effective(result.next,id)));
    $('#ruleImpactCount').textContent=result.issues.length?'配置尚未通过校验':changed.length?`${changed.length} 个站点的默认配置将变化`:'当前默认收款结果无变化';
    $('#ruleImpactRows').innerHTML=!ids.length?'<p class="rule-impact-empty">选择站点后，查看各站当前配置与保存后的结果。</p>':`<div class="rule-impact-table" role="table" aria-label="站点默认收款变更预览"><div class="rule-impact-row rule-impact-labels" role="row"><span role="columnheader">站点</span><span role="columnheader">当前默认</span><span role="columnheader">保存后默认</span></div>${ids.map(id=>{
      const ready=!r.enabled||!r.siteIds.includes(id)||(r.channelId&&r.accountId),removed=old?.siteIds.includes(id)&&!r.siteIds.includes(id);
      return `<div class="rule-impact-row" role="row"><div role="cell"><strong>${esc(site(id).name)}</strong><small>${esc(site(id).domain)}</small>${removed?'<small class="rule-removed-site">已从本配置移除</small>':''}</div><div role="cell">${resolution(data,id)}</div><div role="cell">${ready?resolution(result.next,id):'<span class="hint">选择 PSP 和收款账户后显示</span>'}</div></div>`;
    }).join('')}</div>`;
    $('#ruleEffectNote').textContent=(r.enabled?'保存后，跟随默认配置的推广链接在新建订单时使用上方结果。':'停用配置不参与收款，上方展示停用后的默认结果。')+'已指定账户的链接、已有订单和原订阅保留原支付关系。';
    const save=$('[data-action="save-rule"]');
    save.disabled=!!result.issues.length;
    save.textContent=r.enabled?(old?.enabled?'保存并生效':'保存并启用'):(old?.enabled?'保存并停用':'保存为停用');
    $('#ruleSaveStatus').textContent=result.issues.length?(issues.length?'请先处理配置问题':required.filter(x=>result.issues.includes(x)).join('；')):changed.length?`将调整 ${changed.length} 个站点的默认收款`:'配置检查通过';
    $('#formErrors').innerHTML='';
  }
  function channelForm(id){
    if(!requirePaymentManagement())return;
    const found=channel(id),c=found?M.copy(found):{id:'psp-'+Date.now(),provider:M.providers.find(p=>!data.channels.some(c=>c.provider===p))||'Waffo',name:'',enabled:true,revision:1};
    ui.channelDraft=c;
    modal(found?'编辑支付服务商':'新增支付服务商',`<form id="channelForm"><div class="field"><label class="required" for="channelProvider">PSP 类型</label><select id="channelProvider"${found?' disabled':''}>${M.providers.map(p=>opt(p,p,c.provider)).join('')}</select></div><div class="field"><label class="required" for="channelName">服务商名称</label><input id="channelName" maxlength="60" placeholder="例如：Antom" value="${esc(c.name)}"></div><div class="field"><label for="channelEnabled">服务商状态</label><select id="channelEnabled">${opt('true','启用',String(c.enabled))}${opt('false','停用',String(c.enabled))}</select></div><p class="hint">服务商创建后，可在其下新增多个独立收款账户。整体停用时会检查所有账户的使用情况。</p><div id="formErrors"></div></form>`,`<button class="btn" data-action="close">取消</button><button class="btn btn-primary" data-action="save-channel">保存 PSP</button>`);
  }
  function readChannel(){return {...ui.channelDraft,name:$('#channelName').value.trim(),provider:$('#channelProvider').value,enabled:$('#channelEnabled').value==='true',revision:ui.channelDraft.revision+1};}
  function accountForm(id,channelId){
    if(!requirePaymentManagement())return;
    const found=account(id),a=found?M.copy(found):{id:'account-'+Date.now(),channelId:channelId||(ui.accountProvider!=='all'?ui.accountProvider:data.channels.find(c=>c.enabled)?.id)||'',name:'',code:'',siteIds:ui.site==='all'?[]:[ui.site],types:['once'],methods:['银行卡'],currencies:['USD'],regions:['美国'],environment:'live',enabled:true,revision:1,updated:now()};
    ui.accountDraft=a;
    modal(found?'编辑收款账户':'新增收款账户',`<form id="accountForm"><div class="shared-impact-note"><strong>全局共享账户</strong><p>${found?`当前关联 ${a.siteIds.length} 个站点：${a.siteIds.map(id=>esc(site(id).name)).join('、')}。账户能力或授权变更会影响这些站点。`:'请明确选择允许使用此账户的站点。'} 本站支付方式可在站点视角单独配置。</p></div><div class="form-grid"><div class="field"><label class="required" for="accountPSP">所属 PSP</label><select id="accountPSP"${found?' disabled':''}>${channelOpts(a.channelId,{all:true})}</select></div><div class="field"><label class="required" for="accountName">账户名称</label><input id="accountName" maxlength="60" placeholder="例如：Waffo 美国收款账户" value="${esc(a.name)}"></div><div class="field"><label class="required" for="accountCode">商户号（示例）</label><input id="accountCode" maxlength="60" placeholder="例如：WAFFO-DEMO-003" value="${esc(a.code)}"${found?' readonly':''}><span class="hint">同一 PSP、同一环境下商户号不可重复。</span></div><div class="field"><label for="accountEnvironment">接入环境</label><select id="accountEnvironment"${found?' disabled':''}>${opt('live','正式环境（示例）',a.environment)}${opt('test','测试环境（示例）',a.environment)}</select><span class="hint">保存后 PSP、商户号和环境固定。</span></div><div class="field full"><label class="required">关联站点</label><div class="radio-row">${checks('accountSites',data.sites.map(s=>[s.id,s.name]),a.siteIds)}</div></div><div class="field full"><label class="required">支付方式</label><div class="radio-row">${checks('accountMethods',['银行卡','Apple Pay','Google Pay','PayPal'].map(s=>[s,s]),a.methods)}</div></div><div class="field"><label for="accountEnabled">账户状态</label><select id="accountEnabled">${opt('true','启用',String(a.enabled))}${opt('false','停用',String(a.enabled))}</select></div></div><div id="formErrors"></div></form>`,`<button class="btn" data-action="close">取消</button><button class="btn btn-primary" data-action="save-account">保存账户</button>`,true);
  }
  function readAccount(){
    const a={...ui.accountDraft,name:$('#accountName').value.trim(),code:$('#accountCode').value.trim(),channelId:$('#accountPSP').value,siteIds:checkedValues('accountSites'),methods:checkedValues('accountMethods'),currencies:['USD'],types:[...ui.accountDraft.types],environment:$('#accountEnvironment').value,enabled:$('#accountEnabled').value==='true',updated:now(),revision:ui.accountDraft.revision+1};
    a.siteMethods=Object.fromEntries(a.siteIds.map(id=>[id,(ui.accountDraft.siteMethods&&Object.hasOwn(ui.accountDraft.siteMethods,id)?ui.accountDraft.siteMethods[id]:a.methods).filter(m=>a.methods.includes(m))]));
    return a;
  }
  function showAccount(id){
    const a=account(id),c=channel(a.channelId),deps=M.dependencies(data,c.id,a.id);
    modal('收款账户详情',`<div class="panel-head"><div><h3>${esc(a.name)}</h3><p class="subtext">${esc(c.provider)} · ${a.environment==='live'?'正式环境':'测试环境'}</p></div>${tag(a.enabled?'已启用':'已停用',a.enabled?'success':'info')}</div><div class="detail-grid"><div><span class="subtext">商户号</span><p class="mono">${esc(a.code)}</p></div><div><span class="subtext">关联站点</span><p>${a.siteIds.map(id=>esc(site(id).name)).join('、')}</p></div><div><span class="subtext">支付方式</span><p>${esc(a.methods.join('、'))}</p></div><div><span class="subtext">已开通交易能力</span><p>${a.types.map(t=>t==='subscription'?'自动续费':'一次性支付').join('、')}</p></div></div><div class="dependency-strip">${deps.global?tag('全局默认','primary'):''}${tag(deps.rules.length+' 条启用站点配置')}${tag(deps.links.length+' 条在用指定链接')}</div><p class="hint">支持能力与商户号均为示例。历史订单保存下单时账户标识和名称。</p>`,`<button class="btn" data-action="close">关闭</button>${isPaymentPage()?`<button class="btn btn-primary" data-action="edit-account" data-id="${id}">编辑共享账户</button>`:`<button class="btn btn-primary" data-action="site-methods" data-id="${id}">配置本站支付方式</button>`}`,true);
  }

  function renderLinks(){
    const scoped=data.links.filter(link=>visibleSite(link.site));
    const query=ui.linkSearch.trim().toLowerCase();
    const rows=scoped.filter(link=>{
      if(ui.linkStatus!=='all'&&String(link.enabled)!==ui.linkStatus)return false;
      if(!query)return true;
      const resolved=M.effective(data,link.site,M.linkChoice(link));
      const searchable=[
        link.name,link.id,link.source,site(link.site).name,site(link.site).domain,
        template(link.template).name,resolved.channel?.provider,resolved.account?.name,
        resolved.account?.code,link.mode==='specific'?'指定 PSP 与账户':'跟随站点默认'
      ].filter(Boolean).join(' ').toLowerCase();
      return searchable.includes(query);
    });
    const queryValue=esc(ui.linkSearch);
    const stateSummary=`${tag('启用 '+scoped.filter(link=>link.enabled).length,'success')}${tag('停用 '+scoped.filter(link=>!link.enabled).length)}`;
    return `${heading('推广链接管理','统一新建、查看、复制和停用推广链接，查看当前范围的链接汇总与订单记录。','<button class="btn btn-primary" data-action="new-link">＋ 新建推广链接</button>')}
      <section class="panel link-panel">
        <div class="filter-bar link-filters">
          <div class="field grow"><label for="linkSearch">推广链接搜索</label><input id="linkSearch" type="search" value="${queryValue}" placeholder="链接名称 / 编号 / PSP / 收款账户"></div>
          <div class="field"><label for="linkStatus">链接状态</label><select id="linkStatus">${opt('all','全部状态',ui.linkStatus)}${opt('true','已生成',ui.linkStatus)}${opt('false','已停用',ui.linkStatus)}</select></div>
        </div>
        <div class="panel-head"><h2>推广链接</h2><div class="link-count-summary"><span>共 <strong>${scoped.length}</strong> 条</span>${stateSummary}</div></div>
        ${table(['链接名称','所属站点 / 面板','支付选择','默认或指定的收款账户','状态','操作'],rows.map(l=>{const r=M.effective(data,l.site,M.linkChoice(l));return `<tr><td><strong>${esc(l.name)}</strong><div class="subtext">${esc(l.id)} · ${esc(l.created)}</div></td><td>${esc(site(l.site).name)}<div class="subtext">${esc(site(l.site).domain)}</div><div class="subtext">${esc(template(l.template).name)}</div></td><td>${tag(l.mode==='specific'?'指定 PSP 与账户':'跟随站点默认',l.mode==='specific'?'success':'info')}</td><td><strong>${esc(r.channel?.provider||'不可用')}</strong> ${sourceTag(r)}<div>${accountLine(r.account)}</div>${r.error?`<div class="field-error">${esc(r.error)}</div>`:''}</td><td>${tag(l.enabled?'已生成':'已停用',l.enabled?'success':'info')}</td><td><div class="actions"><button class="btn-link" data-action="link-detail" data-id="${l.id}">查看</button><button class="btn-link" data-action="copy-link" data-id="${l.id}">复制</button>${l.enabled?`<button class="btn-link" data-action="disable-link" data-id="${l.id}">停用</button>`:''}</div></td></tr>`;}))}
        <div class="pagination"><span>当前显示 ${rows.length} 条 / 共 ${scoped.length} 条</span><span>链接指定优先。符合条件的新订单可按站点分流。</span></div>
      </section>${renderOrders()}`;
  }
  function newLink(form=null){
    if(ui.site==='all'&&!form){chooseLinkSite();return;}
    if(form&&ui.site!==form.site)switchScope(form.site,{quiet:true});
    closeModal();const id=ui.site,s=site(id);
    ui.linkForm=form||{site:id,name:'',template:s.template,mode:'default',channelId:'',accountId:'',source:'Meta',episode:'1'};
    ui.validated=null;ui.page='create';render();window.scrollTo(0,0);
  }

  function setLinkTemplate(templateId){
    const form=ui.linkForm;
    form.template=templateId;
    ui.validated=null;
    if(form.mode!=='specific'||!form.channelId)return;
    const accounts=eligibleAccounts(form.channelId,[form.site]).filter(a=>
      !M.compatible(data,form.site,form.channelId,a.id,templateId).length);
    if(!accounts.length)form.channelId='';
    if(!accounts.some(a=>a.id===form.accountId))form.accountId='';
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
    const preview={...data,templates:[...data.templates,draft]};
    const issuesFor=(channelId,accountId)=>M.compatible(preview,draft.site,channelId,accountId,draft.id);
    const accounts=M.templateAccounts(data,draft);
    const route=M.effective(data,draft.site,M.linkChoice(ui.linkForm));
    const issues=route.error?[route.error]:issuesFor(route.channel.id,route.account.id);
    return {accounts,route,issues};
  }

  function updateCampaignCheck(){
    const draft=ui.campaignDraft,notice=$('#campaignCheck'),save=$('#saveCampaignTemplate');
    if(!draft.site||!draft.skus.length){
      notice.innerHTML=draft.site?'<div class="alert alert-info">通用面板至少需要一个商品。</div>':'';
      save.disabled=true;
      return;
    }
    const dramaIssues=M.templateDramaIssues(data,draft);
    if(dramaIssues.length){
      notice.innerHTML=problems(dramaIssues);
      save.disabled=true;
      return;
    }
    if(ui.page==='templates'){
      const hasCompatibleAccount=M.templateAccounts(data,draft).length>0;
      notice.innerHTML=hasCompatibleAccount?'':
        '<div class="alert alert-error">暂无本站账户支持面板内全部商品。请检查商品启用状态和账户的交易能力。</div>';
      save.disabled=!hasCompatibleAccount;
      return;
    }
    const {accounts,route,issues}=campaignPayment(draft);
    save.disabled=!accounts.length;
    if(!accounts.length){
      notice.innerHTML='<div class="alert alert-error">暂无本站账户支持所选商品。请调整商品组合或核对账户开通的交易类型。</div>';
    }else if(issues.length){
      notice.innerHTML=`<div class="alert alert-info"><strong>建链时请选择兼容的收款账户</strong>
        ${route.account?`<p>${esc(issues[0])}</p>`:''}
        <p>本站有 ${accounts.length} 个账户支持全部商品，保存后可在「支付选择」中指定。</p></div>`;
    }else{
      notice.innerHTML='';
    }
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
      toast(payment.issues.length?'模板已保存并选用，请选择兼容的收款账户。':'模板已保存并选用于本次推广链接。');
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
    const f=ui.linkForm,s=site(f.site),r=M.effective(data,f.site,M.linkChoice(f)),t=template(f.template),valid=ui.validated===JSON.stringify(f);
    const routeError=r.error||M.compatible(data,f.site,r.channel.id,r.account.id,t.id)[0];
    const landingSkus=M.panelSkuIdsForDrama(data,t,s.id,M.siteDramas(data,s.id)[0]?.id);
    return `${heading('新建推广链接','确定落地站点、付费面板，以及默认或指定的 PSP 和账户。','<button class="btn" data-page="links">返回列表</button>')}<div class="form-layout"><section class="panel"><form id="linkForm"><div class="form-section"><div class="section-title">站点与投放信息</div><div class="form-grid"><div class="field"><label class="required" for="linkSite">所属站点</label><div class="current-site-field" id="linkSite"><strong>${esc(s.name)}</strong><span>${esc(s.domain)}</span></div><span class="hint">切换站点请使用页面内的站点筛选，面板和收款选择会重置。</span></div><div class="field"><label for="linkDomain">落地域名</label><input id="linkDomain" readonly value="${esc(s.domain)}"></div><div class="field full"><label class="required" for="linkName">链接名称</label><input id="linkName" data-link="name" maxlength="80" value="${esc(f.name)}" placeholder="例如：美国 · 标准面板 · Waffo 第二账户"></div><div class="field"><label for="linkSource">投放平台</label><select id="linkSource" data-link="source">${['Meta','AppLovin'].map(x=>opt(x,x,f.source)).join('')}</select></div><div class="field"><label for="linkAd">广告账户</label><input id="linkAd" readonly value="${esc(s.name+' · '+f.source+' 示例账户')}"></div><div class="field"><label>落地剧目</label><div class="control-value">${esc(s.drama)} · 英语</div></div><div class="field"><label class="required" for="linkEpisode">起播集</label><input id="linkEpisode" data-link="episode" type="number" min="1" max="60" value="${esc(f.episode)}"></div></div></div><div class="form-section"><div class="section-title">付费面板与收款配置</div><div class="form-grid"><div class="field full"><label class="required" for="linkTemplate">付费面板</label><div class="link-template-picker">
      <select id="linkTemplate" data-link="template">${data.templates.filter(t=>t.site===s.id).map(t=>opt(t.id,t.name+' · '+(t.sourceId?'投放模板':t.version),f.template)).join('')}</select>
      <button type="button" class="btn btn-plain" data-action="copy-standard-template" id="copyStandardTemplate">复制标准模板</button>
    </div></div><div class="field full"><label for="linkMode">支付选择</label><select id="linkMode" data-link="mode">${opt('default','跟随站点默认',f.mode)}${opt('specific','指定 PSP 与收款账户',f.mode)}</select></div>${f.mode==='specific'?`<div class="field"><label class="required" for="linkChannel">指定 PSP</label><select id="linkChannel" data-link="channelId">${channelOpts(f.channelId,{placeholder:true,siteId:s.id,templateId:f.template})}</select></div><div class="field"><label class="required" for="linkAccount">收款账户</label><select id="linkAccount" data-link="accountId">${accountOpts(f.channelId,f.accountId,[s.id],f.template)}</select><span class="hint">切换 PSP 后请重新选择账户。</span></div>`:''}</div><div class="payment-resolution"><span>${f.mode==='specific'?'指定收款配置':'默认收款配置'}</span><strong>${esc(r.channel?.provider||'请选择 PSP')}</strong>${sourceTag(r)}<div>${accountLine(r.account)}</div>${renderMethods(r)}${r.rule?`<div class="hint">命中配置：${esc(r.rule.name)}</div>`:''}${routeError?`<div class="field-error">${esc(routeError)}</div>`:''}</div><div class="sku-grid">${landingSkus.map(id=>{const sku=M.get(data.skus,id);return `<div class="sku-card"><h4>${esc(sku.name)}${id===t.recommendedSku?' '+tag('推荐','primary'):''}</h4><div class="price">$${sku.price.toFixed(2)}<small>${sku.type==='subscription'?' / 月':''}</small></div>${sku.originalPrice>sku.price?`<del class="sku-original">USD ${sku.originalPrice.toFixed(2)}</del>`:''}<p class="subtext">${skuRights(sku)}</p></div>`;}).join('')}</div></div><div id="linkValidation"></div><div class="form-footer"><button type="button" class="btn" data-page="links">取消</button><button type="button" class="btn btn-plain" data-action="check-link">校验并预览</button><button type="submit" class="btn btn-primary" id="generateLink"${valid?'':' disabled'}>生成推广链接</button></div></form></section><aside class="summary"><h3>本次配置摘要</h3><div class="summary-list"><div><span>站点</span><strong>${esc(s.name)}</strong></div><div><span>面板</span><strong>${esc(t.name)}</strong></div><div><span>支付选择</span><strong>${f.mode==='specific'?'指定 PSP 与账户':'跟随站点默认'}</strong></div><div><span>配置 PSP</span><strong>${esc(r.channel?.provider||'待选择')}</strong></div><div><span>支付方式</span><strong>${esc(r.error?'待配置':M.methodsFor(data,f.site,r.account?.id).join('、'))}</strong></div><div><span>收款账户</span><strong>${esc(r.account?.name||'待选择')}</strong></div><div><span>配置来源</span>${sourceTag(r)}</div></div><hr><p class="summary-note">链接指定时固定 PSP 与账户；跟随默认时使用站点配置，未覆盖则使用全局默认。新订单创建后固定实际账户。</p></aside></div>`;
  }
  function linkSummary(f){
    const r=M.effective(data,f.site,M.linkChoice(f)),t=template(f.template);
    const split=f.mode==='default'&&M.getSplitRule(data,f.site);
    const usesSplit=split?.enabled&&!M.validateSplitRule(data,split).issues.length;
    const splitNote=usesSplit?'<p class="hint">本站已启用 PSP 流量分配，符合条件的新订单在付款发起时选择实际账户。</p>':'';
    return `${splitNote}<div class="detail-grid">
      <div><span class="subtext">站点 / 面板</span><p>${esc(site(f.site).name)} · ${esc(t.name)}</p></div>
      <div><span class="subtext">${f.mode==='specific'?'指定':'默认'} PSP / 配置来源</span><p>${esc(r.channel?.provider||'不可用')} ${sourceTag(r)}</p></div>
      <div><span class="subtext">收款账户 / 商户号</span><div class="detail-account">${accountLine(r.account)}</div></div>
      <div><span class="subtext">可用支付方式</span><p>${esc(r.error?'暂无':M.methodsFor(data,f.site,r.account?.id).join('、'))}</p></div>
      <div><span class="subtext">投放信息</span><p>${esc(f.source||'Meta')} · 第 ${esc(f.episode||'1')} 集</p></div>
      <div><span class="subtext">商品展示顺序</span><div>${templateProductsSummary(t)}</div></div>
    </div>`;
  }
  function linkURL(l){return 'https://'+site(l.site).domain+'/p/'+l.id;}
  function checkLink(){const f=ui.linkForm,result=M.checkLink(data,f);ui.validated=result.issues.length?null:JSON.stringify(f);$('#linkValidation').innerHTML=result.issues.length?problems(result.issues):'<div class="alert alert-success">校验通过：PSP 与账户归属、面板全部 SKU、币种、交易类型及商品与账户关联均可用。</div>';$('#generateLink').disabled=!!result.issues.length;if(!result.issues.length)modal('生成前预览',linkSummary(f)+'<div class="alert alert-info">业务域名下的推广路径仅为演示，不会发布到业务站点。跟随默认的新订单读取最新配置；指定链接固定 PSP 与账户。</div>','<button class="btn" data-action="close">返回调整</button><button class="btn btn-primary" data-action="generate-link">确认生成</button>');}
  function generateLink(){
    if(!ui.linkForm)return;const f=ui.linkForm,result=M.checkLink(data,f);
    if(f.site!==ui.site||ui.validated!==JSON.stringify(f)||result.issues.length){closeModal();ui.validated=null;render();toast('配置已变化，请重新校验。',true);return;}
    if(data.links.length>=50){toast('示例链接已达 50 条，请在支付管理页重置演示数据。',true);return;}
    const l={...M.copy(f),id:'demo-'+data.nextLink++,enabled:true,created:now(),generatedProvider:result.resolved.channel.provider,generatedAccount:result.resolved.account.name,generatedAccountId:result.resolved.account.id};
    data.links.unshift(l);persist();closeModal();ui.linkForm=null;ui.validated=null;ui.page='links';render();window.scrollTo(0,0);
    modal('推广链接已生成',`<div class="success-heading"><span class="success-icon">✓</span><h2>链接生成成功</h2><p class="subtext">${esc(l.name)}</p></div><div class="alert alert-info">示例推广地址仅用于展示，不会发布到业务站点。</div><div class="field"><label for="generatedURL">示例推广链接</label><input id="generatedURL" class="mono" readonly value="${esc(linkURL(l))}"></div>${linkSummary(l)}`,'<button class="btn" data-action="close">返回列表</button><button class="btn btn-primary" data-action="copy-link" data-id="'+l.id+'">复制链接</button>');
  }
  function showLink(id){
    const link=M.get(data.links,id),route=M.effective(data,link.site,M.linkChoice(link));
    const dramas=M.siteDramas(data,link.site);
    const dramaField=hasDramaSku(M.templateSkuIds(template(link.template)))?`<div class="field">
      <label for="purchaseDrama">当前观看剧目</label>
      <select id="purchaseDrama" data-link-id="${esc(id)}">${dramas.map(drama=>opt(drama.id,drama.title,dramas[0]?.id)).join('')}</select>
    </div>`:'';
    modal('推广链接详情',`<h3>${esc(link.name)} ${tag(link.enabled?'已生成':'已停用',link.enabled?'success':'info')}</h3>
      ${linkSummary(link)}
      <div class="field"><label for="detailURL">示例地址</label><input id="detailURL" readonly value="${esc(linkURL(link))}" class="mono"></div>
      <section class="purchase-demo" aria-labelledby="purchaseTitle">
        <h3 id="purchaseTitle">下单效果预览</h3>
        <p class="subtext">根据演示用户在本站的成功付款记录匹配面板。</p>
        <div class="field"><label for="purchaseUser">模拟访问身份</label><select id="purchaseUser" data-link-id="${esc(id)}"></select><span class="hint" id="purchasePanel" aria-live="polite"></span></div>
        ${dramaField}
        <div class="field"><label for="purchaseSku">选择示例商品</label><select id="purchaseSku"></select></div>
        <div class="field"><label for="purchaseMethod">支付方式</label><select id="purchaseMethod">${M.methodsFor(data,link.site,route.account?.id).map(m=>opt(m,m,'')).join('')}</select></div>
        <div id="purchaseResult" aria-live="polite"></div>
        <button class="btn btn-plain" data-action="record-order" data-id="${esc(id)}"${link.enabled?'':' disabled'}>记录一次示例下单</button>
      </section>`,`<button class="btn" data-action="close">关闭</button><button class="btn btn-primary" data-action="copy-link" data-id="${esc(id)}">复制链接</button>`,true);
    updatePurchasePanel(link);
  }

  function updatePurchasePanel(link){
    const userSelect=$('#purchaseUser'),skuSelect=$('#purchaseSku'),userId=userSelect.value;
    const audience=M.paymentAudience(data,link.site,userId);
    const {key,panel}=M.templatePanel(template(link.template),audience);
    const dramaId=$('#purchaseDrama')?.value||M.siteDramas(data,link.site)[0]?.id;
    const skuIds=M.panelSkuIdsForDrama(data,panel,link.site,dramaId);
    const selectedSku=skuIds.includes(skuSelect.value)?skuSelect.value:skuIds[0];
    userSelect.innerHTML=opt('','访客 · 身份未识别',userId)+M.demoUsers(link.site).map(user=>{
      const label=M.panelAudienceNames[M.paymentAudience(data,link.site,user.id)];
      return opt(user.id,user.name+' · '+label,userId);
    }).join('');
    skuSelect.innerHTML=skuIds.length?skuIds.map(id=>{
      const sku=M.get(data.skus,id),recommended=id===panel.recommendedSku?' · 推荐':'';
      return opt(id,sku.name+' · '+price(sku)+recommended,selectedSku);
    }).join(''):opt('','当前剧目暂无可选商品','');
    skuSelect.disabled=!skuIds.length;
    $('[data-action="record-order"]').disabled=!link.enabled||!skuIds.length;
    const visitor=audience==='unknown'?'访客':M.panelAudienceNames[audience];
    $('#purchasePanel').textContent=visitor+' · '+(key==='default'?'展示通用面板':'展示专属面板');
  }

  function recordOrder(id){
    const link=M.get(data.links,id);
    if(!link?.enabled)return;
    if(data.orders.length>=30){toast('示例订单已达 30 条，请在支付管理页重置演示数据。',true);return;}
    const userId=$('#purchaseUser').value;
    const firstPayment=M.paymentAudience(data,link.site,userId)==='unpaid';
    const dramaId=$('#purchaseDrama')?.value;
    const result=M.snapshot(data,{...link,episode:link.episode||'1'},$('#purchaseSku').value,now(),$('#purchaseMethod').value,userId,dramaId);
    if(result.issues){$('#purchaseResult').innerHTML=problems(result.issues);return;}
    const order=result.order;
    data.nextOrder++;
    data.orders.unshift(order);
    persist();
    renderKeep();
    updatePurchasePanel(link);
    $('#purchaseResult').innerHTML=`<div class="alert alert-success">已记录 ${esc(order.id)} · ${esc(order.provider)} · ${esc(order.account)} · ${esc(order.accountCode)}。
      ${order.source==='split'?`<p>命中本站分流，分配到收款组 ${esc(order.splitGroup)}。</p>`:''}
      ${order.drama?`<p>订单剧目为《${esc(order.drama)}》，成交价 USD ${order.amount.toFixed(2)}。</p>`:''}
      ${order.kind==='membership'?`<p>权益发放站点 ${esc(order.site)} · ${esc(order.rights)}</p>`:''}
      ${firstPayment?'此用户已切换为已付费，商品列表已更新。':'可在列表下方查看订单记录。'}</div>`;
    toast('示例下单已记录。');
  }
  function renderOrders(){const rows=data.orders.filter(o=>ui.site==='all'||o.siteId===ui.site);return `<section class="panel"><div class="panel-head"><div><h2>示例订单记录</h2><span class="subtext">固定下单时的 PSP、账户标识及名称，后续配置或重命名不改写历史。</span></div>${tag('仅演示，不真实扣款')}</div>${table(['记录编号 / 时间','站点 / 商品','金额 / 支付方式','下单 PSP / 账户','当时的配置来源'],rows.map(o=>`<tr><td>${esc(o.id)}<div class="subtext">${esc(o.created)}</div></td><td>${esc(o.site)}<div class="subtext">${esc(o.sku)} · ${esc(o.rights)}</div>${o.skuCode?`<div class="subtext mono">${esc(o.skuCode)}</div>`:''}${o.drama?`<div class="subtext">剧目 · ${esc(o.drama)}</div>`:''}</td><td>${esc(o.currency)} ${o.amount.toFixed(2)}<div class="subtext">${esc(o.paymentMethod)}</div></td><td><strong>${esc(o.provider)}</strong><div>${esc(o.account)}</div><div class="subtext mono">${esc(o.accountCode)}</div></td><td>${sourceTag(o)}<div class="subtext">${esc(o.rule)}</div>${o.source==='split'?`<div class="subtext">收款组 ${esc(o.splitGroup)} · 规则 V${esc(o.splitRevision)}</div>`:''}</td></tr>`))}${!rows.length?'<p class="hint">打开链接详情，记录示例下单后，再调整全局或站点配置查看差异。</p>':''}</section>`;}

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
      const accounts=M.templateAccounts(data,t);
      const kinds=new Set(M.templateSkuIds(t).map(id=>M.get(data.skus,id)?.kind));
      const typeTags=Object.entries(M.skuTypes).filter(([kind])=>kinds.has(kind)).map(([,label])=>tag(label)).join('');
      return `<tr>
        <td><strong>${esc(t.name)}</strong> ${tag(t.sourceId?'投放模板':'标准模板',t.sourceId?'primary':'info')}${site(t.site).template===t.id?' '+tag('站点默认','primary'):''}
          ${t.sourceId?`<div class="subtext">复制自 ${esc(template(t.sourceId).name)}</div>`:''}</td>
        <td>${esc(site(t.site).name)}</td><td><div class="template-sku-types">${typeTags}</div></td><td>${templateProductsSummary(t)}</td>
        <td>${accounts.length?accounts.map(a=>`<div>${tag(channel(a.channelId).provider,'success')} ${esc(a.name)}</div>`).join(' '):tag('需调整商品或账户','warning')}</td>
        <td><button class="btn-link" data-action="edit-template" data-id="${esc(t.id)}">编辑商品</button></td>
      </tr>`;
    });
    return `${heading('充值模板管理','从共用商品库选择商品，为本站配置通用及人群付费面板。',actions)}
      <section class="panel">${table(['模板名称','所属站点','商品类型','关联商品','兼容 PSP / 收款账户','操作'],rows)}</section>`;
  }

  function renderMethods(r){
    const methods=r.error?[]:M.methodsFor(data,r.site.id,r.account?.id);
    return `<div class="payment-methods"><span class="subtext">可用支付方式</span><div>${methods.length?methods.map(m=>tag(m,'primary')).join(' '):tag('暂无可用方式','warning')}</div></div>`;
  }
  function switchScope(id,{page=null,quiet=false}={}){
    if(id!=='all'&&!site(id))return;
    clearTimeout(toastTimer);$('#toast').className='toast';
    const targetPage=page||ui.page,previous=scopes.get(targetPage);
    const currentForm=ui.page==='create'&&P.group(targetPage)==='links'?M.copy(ui.linkForm):null;
    if(previous===id&&!page)return;
    if(currentForm)ui.savedDraft=currentForm;
    scopes.set(targetPage,id);ui.search='';ui.accountProvider='all';ui.channelStatus='all';
    if(targetPage==='links'){ui.linkSearch='';ui.linkStatus='all';}
    ui.validated=null;
    if(page)ui.page=P.group(page)==='payment'?'payment':page;
    if(currentForm){
      if(id==='all'){ui.page='links';ui.linkForm=null;}
      else ui.linkForm={site:id,name:currentForm.name,source:currentForm.source,episode:currentForm.episode,template:site(id).template,mode:'default',channelId:'',accountId:''};
    }
    persistPageScopes();
    closeModal();renderKeep();window.scrollTo(0,0);
    if(!quiet)toast(id==='all'?(currentForm?'已显示全部站点，本次链接草稿已临时保留。':'当前模块已显示全部站点。'):'当前模块已选择 '+site(id).name+(currentForm?'，面板和收款选择已重置，请重新校验。':'。'));
  }
  function chooseLinkSite(){
    modal('选择推广站点',`<div class="field"><label for="newLinkSite">为哪个站点生成推广链接</label><select id="newLinkSite">${opt('','请选择站点','')}${siteOpts('',false,true)}</select></div><p class="hint">确定后进入该站点，域名、商品和支付配置会一起切换。</p><div id="formErrors"></div>`,`<button class="btn" data-action="close">取消</button><button class="btn btn-primary" data-action="choose-link-site">进入站点并新建</button>`);
  }
  function editSiteDefault(accountId=''){
    if(ui.site==='all')return;
    const r=M.effective(data,ui.site),chosen=accountId?account(accountId):r.account,mode=accountId||r.source==='site'?'override':'inherit';
    modal('修改本站收款配置',`<div class="current-site-field"><strong>${esc(site(ui.site).name)}</strong><span>${esc(site(ui.site).domain)}</span></div><div class="field"><label for="siteDefaultMode">收款策略</label><select id="siteDefaultMode">${opt('inherit','继承全局默认',mode)}${opt('override','本站单独指定 PSP 与账户',mode)}</select></div><div class="form-grid local-default-fields" id="siteDefaultFields"${mode==='inherit'?' hidden':''}><div class="field"><label class="required" for="siteDefaultPSP">PSP</label><select id="siteDefaultPSP">${channelOpts(chosen?.channelId||'',{siteId:ui.site,placeholder:true,templateId:site(ui.site).template})}</select></div><div class="field"><label class="required" for="siteDefaultAccount">收款账户</label><select id="siteDefaultAccount">${accountOpts(chosen?.channelId||'',chosen?.id||'',[ui.site],site(ui.site).template)}</select></div></div><p class="hint">仅更新本站后续默认购买。链接已指定的账户、已有订单和原订阅保持原支付关系。</p><div id="siteDefaultCheck"></div>`,`<button class="btn" data-action="close">取消</button><button class="btn btn-primary" data-action="save-site-default">保存本站配置</button>`,true);
    updateSiteDefaultCheck();
  }
  function readSiteDefault(){return $('#siteDefaultMode').value==='inherit'?null:{channelId:$('#siteDefaultPSP').value,accountId:$('#siteDefaultAccount').value};}
  function updateSiteDefaultCheck(){
    $('#siteDefaultFields').hidden=$('#siteDefaultMode').value==='inherit';
    const choice=readSiteDefault(),out=M.checkSiteDefault(data,ui.site,choice,now());
    const r=M.effective(out.next,ui.site);
    $('#siteDefaultCheck').innerHTML=problems(out.issues)+(!out.issues.length?`<div class="config-result">保存后：<strong>${esc(r.channel.provider)} · ${esc(r.account.name)}</strong>${renderMethods(r)}</div>`:'');
    $('[data-action="save-site-default"]').disabled=!!out.issues.length;
  }
  function editSiteMethods(id){
    if(ui.site==='all')return;
    const a=account(id);if(!a?.siteIds.includes(ui.site))return;
    ui.methodsAccount=id;ui.methodsSite=ui.site;
    modal('配置本站支付方式',`<div class="current-site-field"><strong>${esc(site(ui.site).name)}</strong><span>${esc(site(ui.site).domain)}</span></div><div class="detail-grid"><div><span class="subtext">PSP / 收款账户</span><p>${esc(channel(a.channelId).provider)} · ${esc(a.name)}</p></div><div><span class="subtext">账户支持方式</span><p>${esc(a.methods.join('、'))}</p></div></div><div class="field"><label>本站启用支付方式</label><div class="radio-row">${checks('siteMethods',a.methods.map(m=>[m,m]),M.methodsFor(data,ui.site,id))}</div><span class="hint">只调整本站，不改变账户能力和其他站点。清空后该账户不可用于本站新购买，在用配置会阻止此操作。</span></div><div id="formErrors"></div>`,`<button class="btn" data-action="close">取消</button><button class="btn btn-primary" data-action="save-site-methods">保存本站支付方式</button>`);
  }
  async function copyLink(id){const l=M.get(data.links,id);if(!l)return;const url=linkURL(l);try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(url);else{const a=document.createElement('textarea');a.value=url;document.body.appendChild(a);a.select();const ok=document.execCommand('copy');a.remove();if(!ok)throw Error();}toast(l.enabled?'示例链接已复制。':'已复制，请注意该链接已停用。');}catch(_){modal('手动复制链接',`<div class="field"><label for="copyURL">请选中并复制</label><input id="copyURL" readonly value="${esc(url)}"></div>`);requestAnimationFrame(()=>{$('#copyURL')?.focus();$('#copyURL')?.select();});}}
  function apply(next,message){data=next;persist();closeModal();renderKeep();toast(message);}
  function reset(){confirm('重置演示数据','<p>确认后，此浏览器中所有站点都会恢复初始演示配置，新增的收款账户、推广链接和示例订单等记录将被清除。</p>','confirm-reset');}
  function toggleChannel(id,confirmed=false){
    if(!isPaymentPage())return;
    const c={...M.copy(channel(id)),enabled:!channel(id).enabled,revision:channel(id).revision+1},result=M.checkChannel(data,c);
    if(result.issues.length){modal('暂不能'+(c.enabled?'启用':'停用')+' PSP',problems(result.issues));return;}
    if(!confirmed){confirm(c.enabled?'启用 PSP':'停用 PSP',`<p>${esc(c.provider)} 将${c.enabled?'恢复供新配置选择':'整体停止用于新支付'}，其下账户状态分别保留。历史订单保持原值。</p>`,'confirm-channel-toggle',id);return;}
    apply(result.next,c.enabled?'PSP 已启用。':'PSP 已停用。');
  }
  function toggleAccount(id,confirmed=false){
    if(!isPaymentPage())return;
    const a={...M.copy(account(id)),enabled:!account(id).enabled,revision:account(id).revision+1,updated:now()},result=M.checkAccount(data,a);
    if(result.issues.length){modal('暂不能'+(a.enabled?'启用':'停用')+'账户',problems(result.issues));return;}
    if(!confirmed){confirm(a.enabled?'启用收款账户':'停用收款账户',`<p>${esc(a.name)} 将${a.enabled?'恢复供新配置选择':'停止用于新支付'}，同一 PSP 下的其他账户保持原状态。</p>`,'confirm-account-toggle',id);return;}
    apply(result.next,a.enabled?'收款账户已启用。':'收款账户已停用。');
  }
  function action(name,id,target,event){
    if(name==='edit-split'){editSplitRule(id);return;}
    if(name==='add-split-group'){addSplitGroup();return;}
    if(name==='remove-split-group'){removeSplitGroup(Number(id));return;}
    if(name==='pause-split'||name==='confirm-pause-split'){pauseSplitRule(id,name==='confirm-pause-split');return;}
    if(name==='go-global'){switchScope('all',{page:'global'});return;}
    if(name==='show-site-results'){showSiteResults();return;}
    if(name==='show-site-rules'){showSiteRules();return;}
    if(name==='use-global-account'){editGlobal(id);return;}
    if(name==='choose-link-site'){const id=$('#newLinkSite').value;if(!site(id)){modalError(['请选择要生成链接的站点']);return;}const draft=ui.savedDraft?.site===id?M.copy(ui.savedDraft):null;switchScope(id,{quiet:true});newLink(draft);return;}
    if(name==='edit-site-default'){editSiteDefault();return;}
    if(name==='use-site-account'){editSiteDefault(id);return;}
    if(name==='save-site-default'){if(ui.site==='all')return;const out=M.checkSiteDefault(data,ui.site,readSiteDefault(),now());if(out.issues.length){updateSiteDefaultCheck();return;}apply(out.next,site(ui.site).name+' 的收款配置已保存。');return;}
    if(name==='restore-site-default'){if(ui.site==='all')return;const out=M.checkSiteDefault(data,ui.site,null,now());if(out.issues.length){modal('暂不能恢复继承',problems(out.issues));return;}confirm('恢复本站继承全局',`<p>${esc(site(ui.site).name)} 的后续默认购买将使用 ${esc(channel(data.globalDefault.channelId).provider)} · ${esc(account(data.globalDefault.accountId).name)}。已指定账户的链接、已有订单和原订阅保持原支付关系。</p>`,'confirm-restore-site',ui.site);return;}
    if(name==='confirm-restore-site'){if(ui.site!==id)return;const out=M.checkSiteDefault(data,id,null,now());if(out.issues.length){modal('暂不能恢复继承',problems(out.issues));return;}apply(out.next,'本站已恢复继承全局默认。');return;}
    if(name==='site-methods'){editSiteMethods(id);return;}
    if(name==='save-site-methods'){if(ui.site!==ui.methodsSite)return;const out=M.checkSiteMethods(data,ui.site,ui.methodsAccount,checkedValues('siteMethods'));if(out.issues.length){modalError(out.issues);return;}apply(out.next,'已保存 '+site(ui.site).name+' 的支付方式。');return;}
    if(name==='new-sku'){openSkuEditor();return;}
    if(name==='sku-category'){selectSkuCategory(id);return;}
    if(name==='sku-page'){ui.skuPage=Number(id);renderKeep();return;}
    if(name==='toggle-sku'){toggleSku(id);return;}
    if(name==='copy-sku'||name==='edit-sku'){openSkuEditor(id,name==='copy-sku');return;}
    if(name==='new-standard-template'){newStandardTemplate();return;}
    if(name==='edit-template'){editTemplate(id);return;}
    if(name==='confirm-shared-account'){if(!isPaymentPage()||!ui.pendingAccount)return;const out=M.checkAccount(data,ui.pendingAccount);if(out.issues.length){modal('暂不能保存共享账户',problems(out.issues));return;}ui.pendingAccount=null;apply(out.next,'共享账户已保存，关联站点的可用配置已更新。');return;}
    if(name==='close'){closeModal();return;}
    if(name==='backdrop'){if(event.target===target)closeModal();return;}
    if(name==='new-channel'){channelForm();return;}
    if(name==='edit-channel'){channelForm(id);return;}
    if(name==='new-account'){accountForm(null,id);return;}
    if(name==='edit-account'){accountForm(id);return;}
    if(name==='account-detail'){showAccount(id);return;}
    if(name==='filter-provider'){ui.accountProvider=id;render();$('#accountPanel').scrollIntoView({behavior:'smooth',block:'start'});return;}
    if(name==='new-rule'){editRule();return;}
    if(name==='edit-rule'){editRule(id);return;}
    if(name==='edit-global'){editGlobal();return;}
    if(name==='save-global'){if(!isPaymentPage())return;const result=M.checkGlobal(data,readGlobal());if(result.issues.length){updateGlobalCheck();return;}apply(result.next,'全局默认 PSP 与收款账户已更新。');return;}
    if(name==='save-rule'){if(!isPaymentPage())return;const r=readRule();if(data.rules.length>=30&&!M.get(data.rules,r.id)){modalError(['示例配置已达 30 条，请在支付管理页重置演示数据']);return;}const result=M.checkRule(data,r);if(result.issues.length){modalError(result.issues);return;}apply(result.next,'站点收款配置已保存，生效结果已更新。');return;}
    if(name==='toggle-rule'){const r={...M.copy(M.get(data.rules,id)),enabled:!M.get(data.rules,id).enabled,updated:now()},result=M.checkRule(data,r);if(result.issues.length){modal('暂不能'+(r.enabled?'启用':'停用'),problems(result.issues));return;}apply(result.next,r.enabled?'配置已启用，站点使用指定 PSP 与账户。':'配置已停用，站点恢复使用全局默认。');return;}
    if(name==='delete-rule'){confirm('删除停用配置','<p>仅删除此停用配置，不改变任何站点当前默认收款账户。</p>','confirm-delete-rule',id);return;}
    if(name==='confirm-delete-rule'){const r=M.get(data.rules,id);if(r&&!r.enabled){data.rules=data.rules.filter(x=>x.id!==id);persist();closeModal();render();toast('配置已删除。');}return;}
    if(name==='save-channel'){if(!isPaymentPage())return;const c=readChannel();if(data.channels.length>=8&&!channel(c.id)){modalError(['示例服务商已达上限']);return;}const result=M.checkChannel(data,c);if(result.issues.length){modalError(result.issues);return;}apply(result.next,'PSP 已保存，可在其下新增多个账户。');return;}
    if(name==='save-account'){
      if(!isPaymentPage())return;
      const a=readAccount(),old=account(a.id);
      if(data.accounts.length>=40&&!old){modalError(['示例账户已达 40 个，请在支付管理页重置演示数据']);return;}
      const result=M.checkAccount(data,a);if(result.issues.length){modalError(result.issues);return;}
      const affected=[...new Set([...(old?.siteIds||[]),...a.siteIds])];
      if(old&&affected.length>1){
        ui.pendingAccount=a;
        const changed=[['账户名称','name'],['关联站点','siteIds'],['支付方式能力','methods'],['账户状态','enabled']].filter(([label,key])=>JSON.stringify(old[key])!==JSON.stringify(a[key])).map(([label])=>label);
        modal('确认保存共享账户',`<div class="shared-impact-note"><strong>${esc(a.name)}</strong><p>本次修改：${esc(changed.join('、')||'账户配置')}。影响以下 ${affected.length} 个关联站点：</p><div class="impact-sites">${affected.map(id=>tag(site(id).name,'primary')).join(' ')}</div></div><p class="hint">已检查在用配置的兼容性。已有订单和原订阅保留原支付关系。</p>`,`<button class="btn" data-action="close">取消</button><button class="btn btn-primary" data-action="confirm-shared-account">确认保存共享账户</button>`,true);return;
      }
      apply(result.next,'收款账户已保存。');return;
    }
    if(name==='toggle-channel'||name==='confirm-channel-toggle'){toggleChannel(id,name==='confirm-channel-toggle');return;}
    if(name==='toggle-account'||name==='confirm-account-toggle'){toggleAccount(id,name==='confirm-account-toggle');return;}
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
    if(name==='confirm-reset'){data=M.seed();persist();persistSplitRules();closeModal();scopes.reset();persistPageScopes();Object.assign(ui,{page:'payment',search:'',skuStatus:'all',skuCategory:'coins',skuPage:1,skuPageSize:10,channelStatus:'all',accountProvider:'all',linkForm:null,validated:null,savedDraft:null,pendingAccount:null,ruleDraft:null,accountDraft:null,channelDraft:null,methodsAccount:null,methodsSite:null});try{localStorage.removeItem(KEY+'-scope');}catch(_){}render();toast('已恢复 Waffo 主账户全局默认和多账户示例。');return;}
    if(name==='reset-filters'){ui.search='';ui.channelStatus='all';ui.accountProvider='all';render();}
  }
  document.addEventListener('click',e=>{const button=e.target.closest('[data-action]');if(button){if(button.dataset.action==='backdrop'&&e.target!==button)return;if(button.disabled)return;e.preventDefault();action(button.dataset.action,button.dataset.id,button,e);return;}const nav=e.target.closest('[data-page]');if(nav){e.preventDefault();navigate(nav.dataset.page);}});
  document.addEventListener('change',e=>{
    const el=e.target;
    if(el.id==='pageSite'){switchScope(el.value);return;}
    if(el.id==='splitSite'){editSplitRule(el.value);return;}
    if(el.dataset.splitPsp){
      const rule=readSplitRule(),label=el.dataset.splitPsp;
      const index=rule.groups.findIndex((_,i)=>M.splitGroupLabel(i)===label);
      const choices=eligibleAccounts(el.value,[rule.siteId]).filter(a=>!rule.groups.some((g,i)=>i!==index&&g.accountId===a.id));
      rule.groups[index].accountId=choices.length===1?choices[0].id:'';
      redrawSplitGroups(rule,'splitPSP'+label);return;
    }
    if(el.dataset.splitGroup){redrawSplitGroups(readSplitRule(),el.id);return;}
    if(el.id==='splitEnabled'){updateSplitForm();return;}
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
    if(el.id==='purchaseUser'||el.id==='purchaseDrama'){
      updatePurchasePanel(M.get(data.links,el.dataset.linkId));$('#purchaseResult').innerHTML='';return;
    }
    if(el.id==='linkTemplate'){setLinkTemplate(el.value);renderKeep();return;}
    if(el.id==='accountProvider'){ui.accountProvider=el.value;renderKeep();return;}
    if(el.id==='channelStatus'){ui.channelStatus=el.value;renderKeep();return;}
    if(el.id==='siteDefaultMode'){updateSiteDefaultCheck();return;}
    if(el.id==='siteDefaultPSP'){$('#siteDefaultAccount').innerHTML=accountOpts(el.value,'',[ui.site],site(ui.site).template);updateSiteDefaultCheck();return;}
    if(el.id==='siteDefaultAccount'){updateSiteDefaultCheck();return;}
    if(el.id==='globalDefaultSelect'){$('#globalDefaultAccount').innerHTML=accountOpts(el.value,'');updateGlobalCheck();return;}
    if(el.id==='globalDefaultAccount'){updateGlobalCheck();return;}
    if(el.id==='rulePSP'){updateRuleAccounts(true);return;}
    if(el.name==='ruleSites'){updateRuleAccounts(false);return;}
    if(el.id==='ruleAccountSelect'||el.id==='ruleEnabled'){updateRuleAccounts(false);return;}
    if(el.dataset.link){const key=el.dataset.link;if(key==='name'||key==='episode')return;ui.linkForm[key]=el.value;ui.validated=null;if(key==='site'){ui.linkForm.template=site(el.value).template;ui.linkForm.channelId='';ui.linkForm.accountId='';}if(key==='mode'){ui.linkForm.channelId='';ui.linkForm.accountId='';}if(key==='channelId')ui.linkForm.accountId='';renderKeep();}
  });
  document.addEventListener('input',e=>{
    const el=e.target;
    if(el.hasAttribute('data-split-rate')){updateSplitForm();return;}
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
    if(el.id==='ruleName'){updateRulePreview();return;}
    if(el.id==='channelSearch'){ui.search=el.value;renderKeep();return;}
    if(el.dataset.link&&['name','episode'].includes(el.dataset.link)){ui.linkForm[el.dataset.link]=el.value;ui.validated=null;$('#generateLink').disabled=true;$('#linkValidation').innerHTML='';}
  });
  document.addEventListener('submit',e=>{e.preventDefault();if(e.target.id==='linkForm')generateLink();if(e.target.id==='splitForm')saveSplitRule();if(e.target.id==='skuForm')saveSku();if(e.target.id==='campaignForm')saveCampaignTemplate();if(e.target.id==='ruleForm')action('save-rule');if(e.target.id==='channelForm')action('save-channel');if(e.target.id==='accountForm')action('save-account');});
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
