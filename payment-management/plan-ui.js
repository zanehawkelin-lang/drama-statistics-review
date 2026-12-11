(function(root){
  'use strict';
  const P=root.PaymentPlans;
  root.createPaymentPlanUI=function(ctx){
    const {esc,opt,tag,table,modal,close,toast,heading,problems,refresh,commit,refund}=ctx;
    const $=selector=>document.querySelector(selector);
    const data=()=>ctx.data(),book=()=>data().paymentBook,scope=()=>ctx.scope();
    const today=()=>ctx.now().slice(0,10);
    const siteName=id=>data().sites.find(s=>s.id===id)?.name||id;
    const planById=id=>book().plans.find(p=>p.id===id&&!p.deleted);
    const makeId=()=>crypto.randomUUID();
    const provider=id=>P.providers[id]||'待配置';
    const button=(text,action,attrs='',kind='btn-link')=>`<button type="button" class="${kind}" data-plan-action="${action}" ${attrs}>${text}</button>`;
    const pid=id=>'data-plan="'+esc(id)+'"';
    const mid=id=>'data-method="'+esc(id)+'"';
    const status=s=>tag(P.statuses[s],s==='public'?'success':'info');
    const tabNames={plans:'支付方案',list:'测试白名单'};
    let tab='plans',methodFilter='all',relatedSites=[],draft=null,entryDraft=null,step=1,selected='card',revision=0;
    let coverageState='ready',savingAssignment=false,usingNewDefaults=false;
    let planSearch='',publicationFilter='all',pendingChange=null;
    function init(){planSearch='';publicationFilter='all';pendingChange=null;tab='plans';methodFilter='all';relatedSites=[];draft=entryDraft=null;}
    function changeTab(next){tab=next;relatedSites=[];methodFilter='all';refresh();}
    function clearRelatedSites(){
      const active=relatedSites.length>0;
      relatedSites=[];
      return active;
    }
    function includesSite(id){
      return (scope()==='all'||id===scope())&&(!relatedSites.length||relatedSites.includes(id));
    }
    function entrySites(){return data().sites.filter(s=>includesSite(s.id)&&P.sitePlan(book(),s.id));}
    function entryProviders(site,method){
      const rule=P.sitePlan(book(),site)?.methods[method];
      return rule?.status==='public'?P.choices(data(),method,site):[];
    }
    function resolveTestProvider(available,selected){
      if(available.length===1)return available[0];
      return available.includes(selected)?selected:'';
    }
    function planCell(p,m){
      const r=p.methods[m.id];
      const text=r.status==='off'?P.statuses.off:m.id==='paypal'?'PayPal 专用通道':(r.split?'默认 ':'')+provider(r.provider);
      const detail=r.status==='off'?'':m.id==='paypal'?P.statuses.public:r.split?r.weights.map(g=>provider(g.provider)+' '+g.percent+'%').join(' / '):'默认收款';
      return button(esc(text),'edit',pid(p.id)+' '+mid(m.id)+' aria-label="'+esc('配置 '+m.label+' · '+text)+'"','mp-cell')+(detail?`<div class="subtext">${detail}</div>`:'');
    }
    function siteForPlan(p){return data().sites.find(s=>s.id===p.sites[0]);}
    function publicationLabel(p){return p.published?tag('已上架','success'):tag('已下架','info');}
    function matchingPlans(){
      const query=planSearch.trim().toLowerCase();
      return book().plans.filter(p=>{
        if(p.deleted||scope()!=='all'&&!p.sites.includes(scope()))return false;
        if(publicationFilter!=='all'&&(!p.sites.length||(publicationFilter==='on')!==p.published))return false;
        const s=siteForPlan(p);
        return !query||[p.name,s?.name,s?.domain,s?.id].some(v=>v?.toLowerCase().includes(query));
      });
    }
    function planRows(){
      const found=matchingPlans(),rows=[];
      for(const site of data().sites){
        const records=found.filter(p=>p.sites[0]===site.id).sort((a,b)=>Number(b.published)-Number(a.published));
        for(const p of records){
          const alternate=p.published&&book().plans.some(other=>!other.deleted&&!other.published&&other.sites[0]===site.id);
          rows.push(`<tr data-site="${esc(site.id)}" data-record="${esc(p.id)}">
            <td class="mp-site-title"><strong>${esc(site.name)}</strong><div class="subtext">${esc(site.domain)}</div></td>
            <td class="mp-title-cell">${button(esc(p.name),'detail',pid(p.id),'mp-plan-name')}</td><td class="mp-state-cell">${publicationLabel(p)}</td>
            ${P.methods.map(m=>'<td class="mp-method-cell" data-label="'+m.label+'">'+planCell(p,m)+'</td>').join('')}
            <td class="mp-row-actions"><div class="actions">${button('编辑','edit',pid(p.id))}
              ${p.published?(alternate?button('切换方案','switch',pid(p.id)):''):button('上架','publish',pid(p.id))}
              ${button('更多','more',pid(p.id)+' aria-label="更多方案操作"')}</div></td></tr>`);
        }
      }
      const unassigned=found.filter(p=>!p.sites.length);
      const drafts=unassigned.length?`<div class="mp-drafts"><h3>待分配草稿</h3>${unassigned.map(p=>`<div><strong>${esc(p.name)}</strong>
        <span class="actions">${button('选择站点','assign',pid(p.id))}${button('删除','delete',pid(p.id))}</span></div>`).join('')}</div>`:'';
      return {count:rows.length,body:table(['站点','方案名称','上架状态',...P.methods.map(m=>m.label),'操作'],rows)+drafts};
    }
    function updateResults(){
      const result=planRows();
      $('#mp-plan-results').innerHTML=result.body;
      $('#mp-plan-count').textContent='共 '+result.count+' 条';
    }
    function plansPage(){
      const result=planRows();
      return `<section class="panel mp-panel mp-site-plans"><div class="panel-head"><h2>支付方案</h2><span id="mp-plan-count" class="subtext" aria-live="polite">共 ${result.count} 条</span></div>
        <div class="filter-bar mp-plan-filters"><div class="field"><label for="mp-plan-search">搜索</label><input type="search" id="mp-plan-search" placeholder="方案名称、站点或域名" value="${esc(planSearch)}"></div>
          <div class="field"><label for="mp-list-state">上架状态</label><select id="mp-list-state">${opt('all','全部状态',publicationFilter)+opt('on','已上架',publicationFilter)+opt('off','已下架',publicationFilter)}</select></div></div>
        <div id="mp-plan-results">${result.body}</div></section>`;
    }
    function listFilters(){
      return `<div class="filter-bar mp-filters">
        <div class="field"><label for="mp-method-filter">支付方式</label><select id="mp-method-filter">${opt('all','全部支付方式',methodFilter)+P.methods.map(m=>opt(m.id,m.label,methodFilter)).join('')}</select></div></div>`;
    }
    function listed(){return P.liveEntries(book()).filter(e=>includesSite(e.site)&&(methodFilter==='all'||e.method===methodFilter));}
    function listPage(){
      const entries=listed();
      return `<section class="panel mp-panel mp-allowlist"><div class="panel-head"><h2>测试白名单</h2><span class="subtext">${entries.length} 条记录</span></div>${listFilters()}
        ${table(['站点','用户 UID','支付方式','测试 PSP','有效期','操作'],entries.map(e=>{
          const expired=e.until&&e.until<today();
          return `<tr><td><strong>${esc(siteName(e.site))}</strong></td><td><span class="mono">${esc(e.uid)}</span></td>
          <td>${P.methodOf(e.method).label}</td><td>${esc(provider(e.provider))}</td><td>${expired?'已到期 · ':''}${esc(e.until||'长期有效')}</td>
          <td>${button('移除','remove-entry','data-id="'+esc(e.id)+'"')}</td></tr>`;
        }))}</section>`;
    }
    function page(){
      const onPlans=tab==='plans';
      const actions=onPlans?button('＋ 新建支付方案','new','','btn btn-primary'):
        button('＋ 添加测试用户','add-entry','','btn btn-primary');
      const siteGroup=onPlans?'':relatedSites.map(siteName).join('、');
      return heading('支付管理','',actions,siteGroup)+`<nav class="payment-tabs mp-tabs" aria-label="支付管理视图">${Object.entries(tabNames).map(([id,name])=>`<button type="button" data-plan-action="tab" data-tab="${id}" class="${tab===id?'active':''}" aria-current="${tab===id?'page':'false'}">${name}</button>`).join('')}</nav>`+(onPlans?plansPage():listPage());
    }
    function details(id){
      const p=planById(id);if(!p)return;
      modal(p.name,`<p class="mp-detail-sites">适用站点　${esc(p.sites.map(siteName).join('、')||'待分配')}　${p.sites.length?publicationLabel(p):''}</p>${table(['支付方式','默认收款通道','状态','流量占比','操作'],P.methods.map(m=>{
        const r=p.methods[m.id],share=r.status==='public'&&r.split?r.weights.map(g=>provider(g.provider)+' '+g.percent+'%').join(' / '):'—';
        const listAttrs=pid(id)+' '+mid(m.id)+(p.published?'':' disabled title="上架后可管理本站测试白名单"');
        return `<tr><td><strong>${m.label}</strong></td><td>${m.id==='paypal'?'PayPal 专用通道':esc(provider(r.provider))}</td><td>${status(r.status)}</td><td>${esc(share)}</td><td><div class="actions">${button('配置','edit',pid(id)+' '+mid(m.id))}${button('白名单','method-list',listAttrs)}</div></td></tr>`;
      }))}`,button('关闭','close','','btn'),true);
      $('#modalRoot .modal').classList.add('mp-modal');
    }
    function moreActions(id){
      const p=planById(id);if(!p)return;
      const last=p.published?button('下架方案','unpublish',pid(id),'btn'):button('删除方案','delete',pid(id),'btn');
      modal('方案操作',`<p class="mp-detail-sites">${esc(siteName(p.sites[0]))} · ${esc(p.name)}</p>
        <div class="actions mp-more-actions">${button('复制方案','copy',pid(id),'btn')}${last}</div>`,button('关闭','close','','btn'));
    }
    function openTransition(id,action){
      const p=planById(id);if(!p)return;
      const options=action==='switch'?book().plans.filter(q=>q.sites[0]===p.sites[0]&&!q.published&&!q.deleted):[];
      if(action==='switch'&&!options.length){toast('本站还没有可切换的已下架方案。',true);return;}
      pendingChange={source:id,action,options,target:options[0]?.id||id,expected:book().revision};
      drawTransition();
    }
    function drawTransition(){
      const {source,action,options,target}=pendingChange,p=planById(source),to=planById(target);
      if(!p||!to){close();refresh();return;}
      const site=siteName(p.sites[0])||'待分配草稿',active=P.sitePlan(book(),p.sites[0]);
      const verb={switch:'切换',publish:'上架',unpublish:'下架',delete:'删除'}[action];
      let content=`<div class="mp-transition-scope"><strong>${esc(site)}</strong></div>`;
      if(action==='delete')content+='<p>确认从方案列表移除「'+esc(p.name)+'」？历史订单仍可按原记录查询。</p>';
      else{
        content+=`<div class="field"><span class="field-label">当前上架方案</span><strong>${esc(active?.name||'暂无上架方案')}</strong></div>`;
        if(action==='switch')content+=`<div class="field"><label for="mp-switch-target">切换到</label><select id="mp-switch-target">${options.map(q=>opt(q.id,q.name,target)).join('')}</select></div>`;
        else if(action==='publish')content+='<div class="field"><span class="field-label">准备上架</span><strong>'+esc(to.name)+'</strong></div>';
        const effect=P.planImpact(book(),{...to,published:action!=='unpublish'});
        const message=action==='unpublish'?'下架后，本站的新订单将没有可用的支付方案。':
          active?'确认后原方案同时下架，本站新订单使用选定方案。':'确认后本站新订单使用选定方案。';
        content+=`<div class="mp-impact"><p>${message}</p>${effect.removed.length?'<p>将移除 '+effect.removed.length+' 条原方案测试白名单记录。</p>':''}</div>`;
      }
      modal(verb+'支付方案','<div class="mp-transition">'+content+'</div><div id="mp-transition-errors" aria-live="polite"></div>',
        button('取消','close','','btn')+button('确认'+verb,'confirm-transition','id="mp-confirm-transition"','btn btn-primary'));
    }
    async function applyTransition(){
      const change=pendingChange,submit=$('#mp-confirm-transition');
      if(!change||!submit||submit.disabled)return;
      const action=change.action==='switch'?'publish':change.action;
      const target=change.target;submit.disabled=true;
      const select=$('#mp-switch-target');if(select)select.disabled=true;
      let result;
      if(action==='publish'){
        let ok=false;try{ok=await ctx.syncCoverage();}catch(_){/* Show a retryable error below. */}
        if(!submit.isConnected)return;
        if(!ok)result={issues:['未能同步开通状态，请重试。']};
      }
      result??=P.changePublication(data(),book(),target,action);
      if(result.issues.length){
        $('#mp-transition-errors').innerHTML=problems(result.issues);submit.disabled=false;if(select)select.disabled=false;return;
      }
      if(await commit(result.next,change.expected)){
        pendingChange=null;close();refresh();toast({publish:'本站收款方案已上架。',unpublish:'本站收款方案已下架。',delete:'方案已删除。'}[action]);
      }
    }
    function edit(id,mode,method){
      const source=planById(id);
      draft=source?structuredClone(source):P.blank();
      if(!source||mode==='copy'){
        draft.id='plan-'+makeId();draft.revision=0;draft.sites=scope()!=='all'&&!source?[scope()]:[];
        draft.published=true;
        if(source)draft.name=source.name+' 副本';
      }
      if(mode==='assign'&&!source?.sites.length)draft.published=true;
      revision=book().revision;selected=method||'card';step=1;usingNewDefaults=!source;
      coverageState='ready';savingAssignment=false;
      editor();
      syncAssignment();
    }
    function providerOptions(available,current,used=[]){
      let options='';
      if(!current)options='<option value="" disabled selected>请选择 PSP</option>';
      else if(!available.includes(current))options=`<option value="${esc(current)}" disabled selected>${esc(provider(current))}（所选站点未全部开通）</option>`;
      return options+available.map(id=>`<option value="${esc(id)}"${id===current?' selected':''}${used.includes(id)?' disabled':''}>${esc(provider(id))}</option>`).join('');
    }
    function weighted(r,available){
      const assigned=r.weights.map(g=>g.provider);
      return `<div class="mp-weight-box"><div class="mp-weight-title"><strong>流量占比 <small class="subtext">最多 ${P.maxSplitProviders} 家 PSP</small></strong>${button('添加 PSP','add-weight',(assigned.length>=P.maxSplitProviders||available.every(id=>assigned.includes(id)))?'disabled':'')}</div>
        ${r.weights.map((g,i)=>`<div class="mp-weight-row"><select data-weight-provider="${i}" aria-label="第 ${i+1} 家分流 PSP">${providerOptions(available,g.provider,assigned.filter((_,index)=>index!==i))}</select>
          <div class="mp-percent"><input data-weight-rate="${i}" aria-label="${esc(provider(g.provider))} 流量占比" type="number" min="0" max="100" step="1" value="${Number.isFinite(g.percent)?g.percent:''}"><span>%</span></div>
          ${button('移除','remove-weight','data-index="'+i+'" '+(r.weights.length<=2?'disabled':''))}</div>`).join('')}
        <div class="mp-weight-total">合计 <strong id="mp-total"></strong> · 一次性新订单按此分配。设为 0% 可暂停该 PSP 的分流，其余比例需手动调整。</div></div>`;
    }
    function methodFields(){
      const m=P.methodOf(selected),r=draft.methods[selected],available=P.sharedProviders(data(),m.id,draft.sites);
      const canStartSplit=available.length>=2&&available.includes(r.provider);
      return `<div class="mp-method-head"><h3>${m.label}</h3>${m.id==='paypal'?'<span class="subtext">专用通道</span>':''}</div>
        <div class="form-grid mp-method-form"><div class="field"><label for="mp-status">支付方式状态</label><select id="mp-status">
          <option value="public"${r.status==='public'?' selected':''}${available.length?'':' disabled'}>${P.statuses.public}</option>${opt('off',P.statuses.off,r.status)}</select></div>
        ${r.status==='off'?'':m.id==='paypal'?'<div class="field"><label>收款通道</label><div class="mp-fixed">PayPal 专用通道</div></div>':
        `<div class="field"><label for="mp-provider">默认 PSP</label><select id="mp-provider">${providerOptions(available,r.provider)}</select></div>`}</div>
        ${available.length?'':`<p class="hint">所选站点没有共同开通 ${m.label} 的服务商。可返回上一步调整站点。</p>`}
        ${m.id!=='paypal'&&r.status==='public'?`<label class="mp-check"><input type="checkbox" id="mp-split" ${r.split?'checked':''} ${!r.split&&!canStartSplit?'disabled':''}> 开启 PSP 分流</label>
          ${r.split?weighted(r,available):''}`:''}`;
    }
    function coverageLine(){
      return `<div class="mp-coverage-line"><span id="mp-coverage-status" role="status"></span>
        ${ctx.canSyncCoverage?button('同步开通状态','sync-coverage','id="mp-sync-coverage"'):''}</div>`;
    }
    function nameField(){
      return `<div class="field mp-name"><label class="required" for="mp-name">方案名称</label><input id="mp-name" maxlength="55" placeholder="输入方案名称" value="${esc(draft.name)}"></div>`;
    }
    function siteFields(){
      const fixed=planById(draft.id)?.sites[0];
      return `<div class="mp-assignment"><div class="mp-assignment-head"><h3>适用站点 <span class="subtext" id="mp-site-count"></span></h3>
        ${fixed?'':'<label class="mp-check"><input type="checkbox" id="mp-all-sites">全选站点</label>'}</div>
        ${coverageLine()}<div class="mp-site-options">${data().sites.filter(s=>!fixed||s.id===fixed).map(s=>{
          const old=P.sitePlan(book(),s.id);
          return `<label class="mp-site-choice"><input type="checkbox" data-assign-site="${esc(s.id)}" ${fixed?'disabled':''}>
            <span><strong>${esc(s.name)}</strong><small>${esc(s.domain)}</small><small>${esc(old?('已上架 · '+old.name):'暂无上架方案')}</small></span></label>`;
        }).join('')}</div><div id="mp-impact"></div>
        <details id="mp-unassigned" class="mp-unassigned"><summary>暂存为待分配方案</summary>${nameField()}
          <div id="mp-draft-errors" aria-live="polite"></div>${button('保存为待分配','save-unassigned','id="mp-save-unassigned"','btn')}</details></div>`;
    }
    function paymentFields(){
      return `<div class="mp-selected-sites"><strong>适用站点（${draft.sites.length}）</strong><span>${esc(draft.sites.map(siteName).join('、'))}</span></div>${coverageLine()}<div class="form-grid mp-plan-identity">${nameField()}
        <div class="field"><label for="mp-publication">保存后的状态</label><select id="mp-publication">${opt('on','上架',draft.published?'on':'off')+opt('off','下架',draft.published?'on':'off')}</select></div></div>
        <div class="mp-method-editor"><div class="mp-method-nav">${P.methods.map(m=>`<button type="button" data-plan-action="method" data-method="${m.id}" class="${m.id===selected?'current':''}"><strong>${m.label}</strong><small>${P.statuses[draft.methods[m.id].status]}</small></button>`).join('')}</div>
        <div class="mp-method-main">${methodFields()}</div></div><div id="mp-impact"></div><div id="mp-errors" aria-live="polite"></div>`;
    }
    function editor(){
      const title=planById(draft.id)?'编辑支付方案':'新建支付方案',sitesFirst=step===1;
      const steps=`<nav id="mp-steps" class="mp-steps" aria-label="支付方案配置步骤"><button type="button" data-plan-action="back" ${sitesFirst?'class="current" aria-current="step"':''}>1　选择站点</button><span>›</span>
        <button type="button" data-plan-action="next" id="mp-payment-step" ${sitesFirst?'':'class="current" aria-current="step"'}>2　配置支付方式</button></nav>`;
      modal(title,steps+(sitesFirst?siteFields():paymentFields()),
        `<div class="actions">${button('取消','close','','btn')}${sitesFirst?button('下一步 · 配置支付方式','next','id="mp-next"','btn btn-primary'):button('上一步','back','id="mp-back"','btn')+button('保存支付方案','save','id="mp-save"','btn btn-primary')}</div>`,true);
      $('#modalRoot .modal').classList.add('mp-modal');validateEditor();
    }
    function impactLines(draft){
      const effect=P.planImpact(book(),draft);
      const lines=effect.changes.map(c=>siteName(c.site)+'：'+(c.previous||'暂无上架方案')+' → '+(c.next||'暂无上架方案'));
      if(effect.removed.length)lines.push('将移除 '+effect.removed.length+' 条原方案测试白名单记录');
      return lines;
    }
    function impact(){
      const lines=impactLines(draft);
      if(draft.sites.length>1)lines.unshift('分别保存 '+draft.sites.length+' 条站点方案，各站可独立编辑与切换。');
      if(!draft.published&&draft.sites.length&&!draft.sites.some(id=>P.sitePlan(book(),id)?.id===draft.id))lines.push('方案保存为已下架，收款继续按各站当前上架方案处理。');
      return lines.length?`<div class="mp-impact"><strong>保存后的变更</strong>${lines.map(v=>'<div>'+esc(v)+'</div>').join('')}</div>`:'';
    }
    function validateEditor(){
      const count=draft.sites.length,ready=coverageState==='ready';
      $('#mp-coverage-status').textContent=coverageState==='loading'?'正在读取站点开通状态…':coverageState==='error'?'开通状态未能更新，请重试。':
        ctx.canSyncCoverage?'开通状态已从接入配置同步':'使用本文件内置的开通配置';
      if($('#mp-sync-coverage'))$('#mp-sync-coverage').disabled=coverageState==='loading';
      if(step===1){
        const all=$('#mp-all-sites');if(all){all.checked=count===data().sites.length;all.indeterminate=count>0&&!all.checked;}
        $('#mp-site-count').textContent='已选 '+count+' 个';
        for(const box of document.querySelectorAll('[data-assign-site]')){
          box.checked=draft.sites.includes(box.dataset.assignSite);box.closest('label').classList.toggle('selected',box.checked);
        }
        $('#mp-next').disabled=$('#mp-payment-step').disabled=!count||!ready;
        $('#mp-unassigned').hidden=count>0;
        if(count)$('#mp-unassigned').open=false;
        $('#mp-impact').innerHTML=count?'':impact();
        if(count)return ready;
      }
      const issues=P.planIssues(data(),book(),draft);
      const errors=step===1?$('#mp-draft-errors'):$('#mp-errors');
      if(step===2){
        $('#mp-impact').innerHTML=impact();
        if($('#mp-total')){
          const total=draft.methods[selected].weights.reduce((sum,g)=>sum+g.percent,0);
          $('#mp-total').textContent=Number.isFinite(total)?total+'%':'—';
        }
        $('#mp-save').disabled=!!issues.length||!count||!ready||savingAssignment;
        $('#mp-back').disabled=savingAssignment;
        $('#modalRoot .modal-body').inert=savingAssignment;
      }else $('#mp-save-unassigned').disabled=!!issues.length;
      errors.innerHTML=problems(issues.filter(message=>message!=='请填写方案名称'||draft.name.length));
      return !issues.length;
    }
    function nextStep(){
      if(step!==1||!draft.sites.length||coverageState!=='ready')return;
      if(usingNewDefaults){
        for(const m of P.methods){
          const rule=draft.methods[m.id],available=P.sharedProviders(data(),m.id,draft.sites);
          if(!available.length)rule.status='off';
          else if(rule.status==='public'&&!available.includes(rule.provider))rule.provider='';
        }
        usingNewDefaults=false;
      }
      step=2;editor();
    }
    async function syncAssignment(saveAfter=false){
      if(savingAssignment||coverageState==='loading')return;
      const active=draft;
      savingAssignment=saveAfter;coverageState='loading';validateEditor();
      let synced=false;
      try{synced=await ctx.syncCoverage();}catch(_){synced=false;}
      if(draft!==active||!$('#mp-steps'))return;
      savingAssignment=false;coverageState=synced?'ready':'error';
      if(step===2)editor();else validateEditor();
      if(saveAfter&&synced&&step===2&&!$('#mp-save').disabled)saveDraft();
    }
    async function saveDraft(){
      const result=P.savePlan(data(),book(),draft);
      if(result.issues.length){(step===1?$('#mp-draft-errors'):$('#mp-errors')).innerHTML=problems(result.issues);return;}
      if(await commit(result.next,revision)){close();refresh();toast(draft.sites.length>1?'已保存 '+draft.sites.length+' 条站点方案。':'支付方案已保存。');}
    }
    function showList(plan,method){
      const sites=planById(plan)?.sites;
      if(!sites?.length||!planById(plan)?.published)return;
      close();tab='list';methodFilter=method;
      relatedSites=[];
      if(scope()==='all'&&sites.length===1){ctx.selectSite(sites[0]);return;}
      if(scope()==='all'&&sites.length<data().sites.length)relatedSites=sites.slice();
      refresh();
    }
    function newEntry(){
      if(!entrySites().length){toast('请先为站点上架支付方案。',true);return;}
      const site=scope()==='all'?'':scope();
      const method=methodFilter==='all'?'':methodFilter;
      entryDraft={site,method,provider:'',resolvedProvider:'',limited:false,until:'',uids:''};
      revision=book().revision;entryEditor();
    }
    function entryEditor(){
      const f=entryDraft,p=P.sitePlan(book(),f.site);
      if(f.site&&!p){close();toast('请先为站点上架支付方案。',true);return;}
      const expanded=$('#mp-entry-scope')?.open;
      const previouslyResolved=Boolean(f.resolvedProvider);
      const chooseMethod=methodFilter==='all';
      const select=(key,label,options)=>{
        const id='mp-entry-'+key,value=f[key];
        const prompt=opt('','请选择'+label,value);
        return `<div class="field"><label for="${id}" class="required">${label}</label>
          <select id="${id}" required${options&&!value?' autofocus':''}${options?'':' disabled'}>${prompt}${options}</select></div>`;
      };
      let fields='',issue='';
      if(scope()==='all'){
        const sites=entrySites().filter(s=>chooseMethod||entryProviders(s.id,methodFilter).length);
        fields+=select('site','站点',sites.map(s=>opt(s.id,s.name,f.site)).join(''));
        if(!sites.length&&!chooseMethod)issue='当前范围内没有可测试 '+P.methodOf(methodFilter).label+' 的站点，请返回列表调整筛选。';
      }
      if(chooseMethod){
        const methods=p?P.methods.filter(m=>entryProviders(f.site,m.id).length):[];
        if(!methods.some(m=>m.id===f.method))f.method='';
        if(p){
          fields+=select('method','支付方式',methods.map(m=>opt(m.id,m.label,f.method)).join(''));
          if(!methods.length)issue=siteName(f.site)+' 暂无可测试的支付方式。';
        }
      }
      const opts=entryProviders(f.site,f.method);
      f.resolvedProvider=resolveTestProvider(opts,f.provider);
      f.provider=opts.length>1?f.resolvedProvider:'';
      if(opts.length){
        f.plan=p.id;
        if(opts.length>1)fields+=select('provider','测试 PSP',opts.map(id=>opt(id,provider(id),f.provider)).join(''));
        fields+=`<div class="field"><span class="field-label" id="mp-validity-label">有效期</span>
          <div class="radio-row" role="radiogroup" aria-labelledby="mp-validity-label">
            <label class="radio-option"><input id="mp-validity-permanent" type="radio" name="mp-validity" value="permanent"${f.limited?'':' checked'}>长期有效</label>
            <label class="radio-option"><input id="mp-validity-limited" type="radio" name="mp-validity" value="limited"${f.limited?' checked':''}>指定截止日期</label>
          </div>
          ${f.limited?`<label class="required" for="mp-entry-until">截止日期（含当天）</label>
            <input type="date" id="mp-entry-until" required min="${today()}" max="9999-12-31" value="${esc(f.until)}" aria-describedby="mp-date-error">
            <span id="mp-date-error" class="field-error" role="status" hidden>请选择今天或之后的日期。</span>`:''}</div>`;
      }else{
        f.plan='';
        if(p&&!chooseMethod){
          const methodName=P.methodOf(methodFilter).label;
          issue=p.methods[methodFilter].status==='off'?siteName(f.site)+' 已禁用 '+methodName+'，请先在支付方案中启用该方式。':
            siteName(f.site)+' 的 '+methodName+' 在正式环境暂无可用的测试 PSP。';
        }
      }
      const needsDate=f.limited&&!$('#mp-entry-until')?.validity.valid;
      const showScope=!f.resolvedProvider||needsDate||(expanded&&previouslyResolved);
      // The modal restores the focused field by ID when it rebuilds.
      if(expanded&&!showScope)$('#mp-entry-uids').focus({preventScroll:true});
      const scopeFields=fields?`<details class="mp-entry-scope" id="mp-entry-scope" ${showScope?'open':''}>
        <summary>测试范围 <span id="mp-entry-summary"></span></summary><div class="form-grid">${fields}</div></details>`:'';
      modal('添加测试用户',`<div class="field"><label class="required" for="mp-entry-uids">本站用户 UID</label>
        <textarea id="mp-entry-uids"${f.resolvedProvider?' autofocus':''} required spellcheck="false" rows="3" placeholder="输入用户 UID，多个 UID 可换行或用逗号分隔">${esc(f.uids)}</textarea></div>
        ${scopeFields}
        ${issue?problems([issue]):''}
        <div id="mp-entry-errors" aria-live="polite"></div>`,button('取消','close','','btn')+button('添加到白名单','save-entry','id="mp-save-entry"','btn btn-primary'));
      updateEntryState();
    }
    function updateEntryState(){
      const f=entryDraft,summary=$('#mp-entry-summary'),date=$('#mp-entry-until');
      if(summary){
        const target=f.method==='paypal'&&f.resolvedProvider?'PayPal 专用通道':
          [P.methodOf(f.method)?.label,f.resolvedProvider&&provider(f.resolvedProvider)].filter(Boolean).join(' → ');
        const validity=f.limited?(f.until?'至 '+f.until:'待选截止日期'):'长期有效';
        summary.textContent=[siteName(f.site),target,f.plan&&validity].filter(Boolean).join(' · ');
        summary.hidden=!summary.textContent;
      }
      if(date)date.min=today();
      const validDate=!f.limited||Boolean(date&&f.until&&date.validity.valid);
      if(date){
        const invalid=Boolean(f.until&&!validDate);
        date.setAttribute('aria-invalid',String(invalid));
        $('#mp-date-error').hidden=!invalid;
      }
      const ready=Boolean(f.resolvedProvider&&f.uids.trim()&&validDate);
      $('#mp-save-entry').disabled=!ready;
      return ready;
    }
    async function saveEntry(){
      if(!updateEntryState())return;
      const {uids,resolvedProvider,limited,...values}=entryDraft;
      values.until=limited?values.until:'';
      values.provider=resolveTestProvider(entryProviders(values.site,values.method),values.provider);
      if(!values.provider||values.provider!==resolvedProvider){
        entryEditor();toast('可用测试 PSP 已更新，请确认测试范围后再保存。',true);return;
      }
      const result=P.addEntries(data(),book(),values,uids.split(/[\n,，]+/),today(),makeId);
      if(result.issues.length){$('#mp-entry-errors').innerHTML=problems(result.issues);return;}
      if(await commit(result.next,revision)){tab='list';close();refresh();toast('测试用户已添加。');}
    }
    async function action(b){
      const a=b.dataset.planAction,id=b.dataset.id,plan=b.dataset.plan,m=b.dataset.method;
      switch(a){
        case 'tab':changeTab(b.dataset.tab);break;
        case 'close':close();break;
        case 'detail':details(plan);break;
        case 'more':moreActions(plan);break;
        case 'switch':case 'publish':case 'unpublish':case 'delete':openTransition(plan,a);break;
        case 'confirm-transition':await applyTransition();break;
        case 'new':case 'edit':case 'copy':case 'assign':edit(plan,a,m);break;
        case 'method':if(step===2&&!savingAssignment){selected=m;editor();}break;
        case 'next':nextStep();break;
        case 'back':if(step===2&&!savingAssignment){step=1;editor();syncAssignment();}break;
        case 'add-weight':{
          const r=draft.methods[selected],id=P.sharedProviders(data(),selected,draft.sites).find(p=>!r.weights.some(g=>g.provider===p));
          if(id&&r.weights.length<P.maxSplitProviders)r.weights.push({provider:id,percent:Math.max(0,Math.min(100,100-r.weights.reduce((sum,g)=>sum+(g.percent||0),0)))});
          editor();break;
        }
        case 'remove-weight':{const r=draft.methods[selected];if(r.weights.length>2)r.weights.splice(Number(b.dataset.index),1);editor();break;}
        case 'sync-coverage':syncAssignment();break;
        case 'save':if(step===2&&draft.sites.length&&validateEditor())syncAssignment(true);break;
        case 'save-unassigned':if(step===1&&!draft.sites.length&&validateEditor())saveDraft();break;
        case 'method-list':showList(plan,m);break;
        case 'add-entry':newEntry();break;
        case 'save-entry':saveEntry();break;
        case 'remove-entry':{
          const e=P.liveEntries(book()).find(v=>v.id===id);if(!e)return;revision=book().revision;
          modal('移除测试用户',`<p>确认移除 ${esc(siteName(e.site))} 的 ${esc(e.uid)}？后续新订单将按该支付方式的开放状态处理。</p>`,button('取消','close','','btn')+button('确认移除','confirm-remove','data-id="'+esc(id)+'"','btn btn-primary'));break;
        }
        case 'confirm-remove':{
          const next={...book(),entries:book().entries.filter(e=>e.id!==id||e.env!=='live'),revision:book().revision+1};
          if(await commit(next,revision)){close();refresh();toast('测试用户已移除。');}break;
        }
        case 'refund':{
          const o=data().orders.find(v=>v.id===id);if(!o||!o.testOrder||o.refunded)return;
          modal('演示原路退款',`<p>向 ${esc(o.provider)} 的原收款账户 <span class="mono">${esc(o.accountCode)}</span> 退回 ${esc(o.currency)} ${o.amount.toFixed(2)}。</p>`,button('取消','close','','btn')+button('确认演示退款','confirm-refund','data-id="'+esc(id)+'"','btn btn-primary'));break;
        }
        case 'confirm-refund':if(refund(id)){close();refresh();}break;
      }
    }
    function change(el){
      if(el.id==='mp-list-state'){publicationFilter=el.value;updateResults();return;}
      if(el.id==='mp-switch-target'&&pendingChange){pendingChange.target=el.value;drawTransition();return;}
      if(el.id==='mp-method-filter'){methodFilter=el.value;refresh();return;}
      if(el.name==='mp-validity'&&entryDraft){
        entryDraft.limited=el.value==='limited';
        if(!entryDraft.limited)entryDraft.until='';
        entryEditor();return;
      }
      if(el.id==='mp-entry-uids'||el.id==='mp-entry-until'){input(el);return;}
      if(el.id.startsWith('mp-entry-')&&entryDraft){
        const key=el.id.slice(9);
        if((key==='site'||key==='method')&&entryDraft[key]!==el.value)entryDraft.provider='';
        entryDraft[key]=el.value;
        entryEditor();
        return;
      }
      if(!draft)return;
      if(el.id==='mp-all-sites'){draft.sites=el.checked?data().sites.map(s=>s.id):[];validateEditor();return;}
      if(el.dataset.assignSite){draft.sites=draft.sites.filter(id=>id!==el.dataset.assignSite);if(el.checked)draft.sites.push(el.dataset.assignSite);validateEditor();return;}
      const r=draft.methods[selected];
      if(el.id==='mp-publication'){draft.published=el.value==='on';validateEditor();return;}
      if(el.id==='mp-status'){r.status=el.value;editor();}
      if(el.id==='mp-provider'){r.provider=el.value;editor();$('#mp-provider').focus();}
      if(el.id==='mp-split'){
        r.split=el.checked;
        if(r.split&&r.weights.length<2){const other=P.sharedProviders(data(),selected,draft.sites).find(id=>id!==r.provider);r.weights=[{provider:r.provider,percent:90},{provider:other,percent:10}];}
        editor();
      }
      if(el.dataset.weightProvider!==undefined){r.weights[Number(el.dataset.weightProvider)].provider=el.value;editor();}
    }
    function input(el){
      if(el.id==='mp-plan-search'){planSearch=el.value;updateResults();return;}
      if(el.id==='mp-name'){draft.name=el.value;validateEditor();}
      if(el.dataset.weightRate!==undefined){draft.methods[selected].weights[Number(el.dataset.weightRate)].percent=el.valueAsNumber;validateEditor();}
      if(el.id==='mp-entry-uids'||el.id==='mp-entry-until'){
        entryDraft[el.id.slice(9)]=el.value;
        $('#mp-entry-errors').textContent='';
        updateEntryState();
      }
    }
    return {page,action,change,input,init,clearRelatedSites};
  };
})(window);
