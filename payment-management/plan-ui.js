(function(root){
  'use strict';
  const P=root.PaymentPlans;
  root.createPaymentPlanUI=function(ctx){
    const {esc,opt,tag,table,modal,close,toast,heading,problems,refresh,commit,checkout,refund}=ctx;
    const $=selector=>document.querySelector(selector);
    const data=()=>ctx.data(),book=()=>data().paymentBook,scope=()=>ctx.scope();
    const today=()=>ctx.now().slice(0,10);
    const siteName=id=>data().sites.find(s=>s.id===id)?.name||id;
    const planById=id=>book().plans.find(p=>p.id===id);
    const makeId=()=>crypto.randomUUID();
    const provider=id=>P.providers[id]||'待配置';
    const button=(text,action,attrs='',kind='btn-link')=>`<button type="button" class="${kind}" data-plan-action="${action}" ${attrs}>${text}</button>`;
    const pid=id=>'data-plan="'+esc(id)+'"';
    const mid=id=>'data-method="'+esc(id)+'"';
    const status=s=>tag(P.statuses[s],s==='public'?'success':s==='test'?'primary':'info');
    const tabNames={plans:'支付方案',list:'测试白名单',records:'测试记录'};
    let tab='plans',envFilter='all',methodFilter='all',planFilter='',draft=null,entryDraft=null,step=1,selected='card',revision=0;
    let coverageState='ready',savingAssignment=false;
    function init(){tab='plans';envFilter=methodFilter='all';planFilter='';draft=entryDraft=null;}
    function changeTab(next){tab=next;planFilter='';methodFilter='all';refresh();}
    function planCell(p,m){
      const r=p.methods[m.id];
      const text=r.status==='off'?'关闭':m.id==='paypal'?'PayPal 专用通道':(r.status==='public'&&r.split?'默认 ':'')+provider(r.provider);
      const detail=r.status==='off'?'':r.status==='test'?'仅白名单':m.id==='paypal'?'正式开放':r.split?r.weights.map(g=>provider(g.provider)+' '+g.percent+'%').join(' / '):'默认收款';
      return button(esc(text),'edit',pid(p.id)+' '+mid(m.id)+' aria-label="'+esc('配置 '+m.label+' · '+text)+'"','mp-cell')+(detail?`<div class="subtext">${detail}</div>`:'');
    }
    function plansPage(){
      const plans=book().plans.filter(p=>scope()==='all'||p.sites.includes(scope()));
      const rows=plans.map(p=>`<tr>
        <td>${button(esc(p.name),'detail',pid(p.id),'mp-plan-name')}<div class="subtext">${p.sites.length?'已分配 '+p.sites.length+' 个站点':'待分配'}</div></td>
        <td class="mp-site-list">${esc(p.sites.map(siteName).join('、')||'—')}</td>
        ${P.methods.map(m=>'<td>'+planCell(p,m)+'</td>').join('')}
        <td><div class="actions">${button('编辑','edit',pid(p.id))}${button('复制','copy',pid(p.id))}${button('分配站点','assign',pid(p.id))}</div></td></tr>`);
      return `<section class="panel mp-panel"><div class="panel-head"><h2>支付方案</h2><span class="subtext">共 ${plans.length} 套</span></div>
        ${table(['方案名称','适用站点',...P.methods.map(m=>m.label),'操作'],rows)}</section>`;
    }
    function filterBar(allow){
      return `<div class="filter-bar mp-filters"><div class="field"><label for="mp-env-filter">环境</label><select id="mp-env-filter">${opt('all','全部环境',envFilter)+Object.entries(P.environments).map(([id,n])=>opt(id,n,envFilter)).join('')}</select></div>
        <div class="field"><label for="mp-method-filter">支付方式</label><select id="mp-method-filter">${opt('all','全部支付方式',methodFilter)+P.methods.map(m=>opt(m.id,m.label,methodFilter)).join('')}</select></div>
        ${allow?`<div class="field"><label for="mp-plan-filter">支付方案</label><select id="mp-plan-filter">${opt('','全部方案',planFilter)+book().plans.map(p=>opt(p.id,p.name,planFilter)).join('')}</select></div>`:''}</div>`;
    }
    function listed(){return book().entries.filter(e=>(scope()==='all'||e.site===scope())&&(envFilter==='all'||e.env===envFilter)&&(methodFilter==='all'||e.method===methodFilter)&&(!planFilter||e.plan===planFilter));}
    function listPage(){
      const entries=listed();
      return `<section class="panel mp-panel"><div class="panel-head"><h2>测试白名单</h2><span class="subtext">${entries.length} 条记录</span></div>${filterBar(true)}
        ${table(['站点 / 用户 UID','环境','支付方式','测试 PSP','方案 / 有效期','操作'],entries.map(e=>{
          const expired=e.until&&e.until<today();
          return `<tr><td><strong>${esc(siteName(e.site))}</strong><div class="mono">${esc(e.uid)}</div></td><td>${tag(P.environments[e.env],e.env==='live'?'primary':'info')}</td>
          <td>${P.methodOf(e.method).label}</td><td>${esc(provider(e.provider))}</td><td>${esc(planById(e.plan)?.name)}<div class="subtext">${expired?'已到期 · ':''}${esc(e.until||'长期有效')}</div></td>
          <td><div class="actions">${expired?'':button('打开测试收银台','checkout','data-id="'+esc(e.id)+'"')}${button('移除','remove-entry','data-id="'+esc(e.id)+'"')}</div></td></tr>`;
        }))}</section>`;
    }
    function recordsPage(){
      const rows=data().orders.filter(o=>o.testOrder&&(scope()==='all'||o.siteId===scope())&&(envFilter==='all'||o.environment===envFilter)&&(methodFilter==='all'||o.methodId===methodFilter));
      return `<section class="panel mp-panel"><div class="panel-head"><h2>测试记录</h2><span class="subtext">共 ${rows.length} 笔</span></div>${filterBar(false)}
      ${table(['订单 / 用户 UID','站点 / 环境','支付方式 / 实际 PSP','金额 / 回调','权益 / 退款','操作'],rows.map(o=>`<tr><td><strong class="mono">${esc(o.id)}</strong><div class="subtext">${esc(o.userId||'访客')}</div></td>
        <td>${esc(o.site)}<div class="subtext">${P.environments[o.environment]} · 演示</div></td><td>${esc(o.paymentMethod)} · ${esc(o.provider)}<div class="subtext mono">${esc(o.accountCode)}</div></td>
        <td>USD ${o.amount.toFixed(2)}<div class="subtext">支付回调已确认</div></td><td>${o.refunded?tag('已原路退款','info'):tag('权益已到账','success')}</td>
        <td>${button('查看','receipt','data-id="'+esc(o.id)+'"')} ${o.refunded?'':button('演示退款','refund','data-id="'+esc(o.id)+'"')}</td></tr>`))}</section>`;
    }
    function page(){
      const actions=button('重置','reset','','btn')+(tab==='plans'?button('＋ 新建支付方案','new','','btn btn-primary'):tab==='list'?button('＋ 添加测试用户','add-entry','','btn btn-primary'):'');
      return heading('支付管理','',actions)+`<nav class="payment-tabs mp-tabs" aria-label="支付管理视图">${Object.entries(tabNames).map(([id,name])=>`<button type="button" data-plan-action="tab" data-tab="${id}" class="${tab===id?'active':''}" aria-current="${tab===id?'page':'false'}">${name}</button>`).join('')}</nav>`+({plans:plansPage,list:listPage,records:recordsPage})[tab]();
    }
    function details(id){
      const p=planById(id);if(!p)return;
      modal(p.name,`<p class="mp-detail-sites">适用站点　${esc(p.sites.map(siteName).join('、')||'待分配')}</p>${table(['支付方式','默认收款通道','开放状态','流量占比','操作'],P.methods.map(m=>{
        const r=p.methods[m.id],share=r.status==='public'&&r.split?r.weights.map(g=>provider(g.provider)+' '+g.percent+'%').join(' / '):'—';
        return `<tr><td><strong>${m.label}</strong></td><td>${m.id==='paypal'?'PayPal 专用通道':esc(provider(r.provider))}</td><td>${status(r.status)}</td><td>${esc(share)}</td><td><div class="actions">${button('配置','edit',pid(id)+' '+mid(m.id))}${button('白名单','method-list',pid(id)+' '+mid(m.id))}</div></td></tr>`;
      }))}`,button('关闭','close','','btn'),true);
      $('#modalRoot .modal').classList.add('mp-modal');
    }
    function edit(id,mode,method){
      const source=planById(id);
      draft=source?structuredClone(source):P.blank();
      if(!source||mode==='copy'){
        draft.id='plan-'+makeId();draft.revision=0;draft.sites=scope()!=='all'&&!source?[scope()]:[];
        if(source)draft.name=source.name+' 副本';
      }
      revision=book().revision;selected=method||'card';step=mode==='assign'?2:1;
      coverageState='ready';savingAssignment=false;
      editor();
      if(step===2)syncAssignment();
    }
    function weighted(r,m){
      return `<div class="mp-weight-box"><div class="mp-weight-title"><strong>流量占比</strong>${button('添加 PSP','add-weight',r.weights.length>=P.choices(data(),m.id).length?'disabled':'')}</div>
        ${r.weights.map((g,i)=>`<div class="mp-weight-row"><select data-weight-provider="${i}" aria-label="第 ${i+1} 家分流 PSP">${P.choices(data(),m.id).map(id=>`<option value="${esc(id)}"${id===g.provider?' selected':''}${r.weights.some((other,j)=>other.provider===id&&j!==i)?' disabled':''}>${esc(provider(id))}</option>`).join('')}</select>
          <div class="mp-percent"><input data-weight-rate="${i}" aria-label="${esc(provider(g.provider))} 流量占比" type="number" min="0" max="100" step="1" value="${Number.isFinite(g.percent)?g.percent:''}"><span>%</span></div>
          ${button('移除','remove-weight','data-index="'+i+'" '+(r.weights.length<=2?'disabled':''))}</div>`).join('')}
        <div class="mp-weight-total">合计 <strong id="mp-total"></strong> · 一次性新订单按此分配。设为 0% 可暂停该 PSP 的分流，其余比例需手动调整。</div></div>`;
    }
    function methodFields(){
      const m=P.methodOf(selected),r=draft.methods[selected];
      return `<div class="mp-method-head"><h3>${m.label}</h3>${m.id==='paypal'?'<span class="subtext">专用通道</span>':''}</div>
        <div class="form-grid mp-method-form"><div class="field"><label for="mp-status">开放状态</label><select id="mp-status">${Object.entries(P.statuses).map(([id,n])=>opt(id,n,r.status)).join('')}</select></div>
        ${r.status==='off'?'':m.id==='paypal'?'<div class="field"><label>收款通道</label><div class="mp-fixed">PayPal 专用通道</div></div>':
        `<div class="field"><label for="mp-provider">默认 PSP</label><select id="mp-provider">${P.choices(data(),m.id).map(id=>opt(id,provider(id),r.provider)).join('')}</select></div>`}</div>
        ${r.status==='test'?'<p class="hint">仅本站当前环境白名单中的用户可使用此方式。</p>':''}
        ${m.id!=='paypal'&&r.status==='public'?`<label class="mp-check"><input type="checkbox" id="mp-split" ${r.split?'checked':''} ${P.choices(data(),m.id).length<2?'disabled':''}> 开启 PSP 分流</label>
          ${r.split?weighted(r,m):''}`:''}`;
    }
    function siteFields(){
      return `<div class="mp-assignment"><div class="mp-assignment-head"><h3>适用站点</h3>
        <label class="mp-check"><input type="checkbox" id="mp-all-sites">全选站点</label></div>
        <div class="mp-coverage-line"><span id="mp-coverage-status" role="status"></span>
        ${ctx.canSyncCoverage?button('同步开通状态','sync-coverage','id="mp-sync-coverage"'):''}</div><div class="mp-site-options">${data().sites.map(s=>{
        const old=P.sitePlan(book(),s.id),selected=draft.sites.includes(s.id);
        return `<label class="mp-site-choice${selected?' selected':''}"><input type="checkbox" data-assign-site="${esc(s.id)}" ${selected?'checked':''}>
          <span><strong>${esc(s.name)}</strong><small>${esc(s.domain)}</small><small>${esc(old?.name||'尚未分配方案')}</small></span></label>`;
      }).join('')}</div><div id="mp-impact"></div></div>`;
    }
    function editor(){
      const title=planById(draft.id)?'编辑支付方案':'新建支付方案';
      const steps=`<div class="mp-steps"><button type="button" data-plan-action="back" class="${step===1?'current':''}">1　配置支付方式</button><span>›</span><button type="button" data-plan-action="next" class="${step===2?'current':''}">2　分配站点</button></div>`;
      const fields=step===1?`<div class="field mp-name"><label class="required" for="mp-name">方案名称</label><input id="mp-name" maxlength="55" placeholder="输入方案名称" value="${esc(draft.name)}"></div>
        <div class="mp-method-editor"><div class="mp-method-nav">${P.methods.map(m=>`<button type="button" data-plan-action="method" data-method="${m.id}" class="${m.id===selected?'current':''}"><strong>${m.label}</strong><small>${P.statuses[draft.methods[m.id].status]}</small></button>`).join('')}</div>
        <div class="mp-method-main">${methodFields()}</div></div>`:siteFields();
      modal(title,steps+fields+'<div id="mp-errors" aria-live="polite"></div>',
        `<div class="actions">${button('取消','close','','btn')}${step===1?button('下一步 · 分配站点','next','id="mp-next"','btn btn-primary'):button('上一步','back','','btn')+button('保存支付方案','save','id="mp-save"','btn btn-primary')}</div>`,true);
      $('#modalRoot .modal').classList.add('mp-modal');validateEditor();
    }
    function validateEditor(){
      const issues=P.settingsIssues(data(),draft);
      if(book().plans.some(p=>p.id!==draft.id&&p.name===draft.name.trim()))issues.push('此方案名称已被使用');
      if(step===2){
        const all=$('#mp-all-sites');
        all.checked=draft.sites.length===data().sites.length;
        all.indeterminate=draft.sites.length>0&&!all.checked;
        all.disabled=savingAssignment;
        for(const box of document.querySelectorAll('[data-assign-site]')){
          box.checked=draft.sites.includes(box.dataset.assignSite);box.disabled=savingAssignment;
          box.closest('label').classList.toggle('selected',box.checked);
        }
        const status=$('#mp-coverage-status'),sync=$('#mp-sync-coverage');
        status.textContent=coverageState==='loading'?'正在读取站点开通状态…':coverageState==='error'?'开通状态未能更新，请重试。':
          ctx.canSyncCoverage?'开通状态已从接入配置同步':'使用本文件内置的开通配置';
        if(sync)sync.disabled=coverageState==='loading';
        for(const id of draft.sites)issues.push(...P.siteIssues(data(),draft,id));
        const changes=data().sites.flatMap(s=>{
          const old=P.sitePlan(book(),s.id);
          if(draft.sites.includes(s.id)&&old?.id!==draft.id)return [s.name+'：'+(old?.name||'未分配')+' → '+draft.name];
          if(!draft.sites.includes(s.id)&&old?.id===draft.id)return [s.name+' 移出后暂无支付方案'];
          return [];
        });
        const lost=book().entries.filter(e=>e.plan===draft.id?(!draft.sites.includes(e.site)||draft.methods[e.method].status==='off'):draft.sites.includes(e.site)).length;
        if(lost)changes.push(lost+' 条原白名单记录将移除');
        $('#mp-impact').innerHTML=`<div class="mp-impact"><strong>保存后生效范围</strong><p>${esc(draft.sites.map(siteName).join('、')||'暂不分配站点')}</p>${changes.map(s=>'<div>'+esc(s)+'</div>').join('')}</div>`;
      }
      if($('#mp-total')){
        const total=draft.methods[selected].weights.reduce((sum,g)=>sum+g.percent,0);
        $('#mp-total').textContent=Number.isFinite(total)?total+'%':'—';
      }
      const visible=issues.filter(i=>i!=='请填写方案名称'||draft.name.length);
      $('#mp-errors').innerHTML=problems(visible);
      const save=$('#mp-save')||$('#mp-next');
      if(save)save.disabled=!!issues.length||step===2&&(savingAssignment||draft.sites.length>0&&coverageState!=='ready');
      return !issues.length;
    }
    async function syncAssignment(saveAfter=false){
      const status=$('#mp-coverage-status');
      if(!status||savingAssignment)return;
      savingAssignment=saveAfter;
      coverageState='loading';validateEditor();
      const synced=await ctx.syncCoverage();
      if(!status.isConnected)return;
      coverageState=synced?'ready':'error';savingAssignment=false;
      if(validateEditor()&&saveAfter&&synced)saveDraft();
    }
    function saveDraft(){
      const result=P.savePlan(data(),book(),draft);
      if(result.issues.length){$('#mp-errors').innerHTML=problems(result.issues);return;}
      if(commit(result.next,revision)){close();refresh();toast('支付方案已保存。');}
    }
    function showList(plan,method){
      close();tab='list';planFilter=plan||'';methodFilter=method||'all';envFilter='all';refresh();
    }
    function newEntry(){
      const plans=book().plans.filter(p=>p.sites.length&&(scope()==='all'||p.sites.includes(scope())));
      if(!plans.length){toast('请先为站点分配支付方案。',true);return;}
      const plan=plans.find(p=>p.id===planFilter)||plans[0];
      entryDraft={plan:plan.id,site:scope()==='all'?plan.sites[0]:scope(),method:methodFilter==='all'?'card':methodFilter,
        env:envFilter==='all'?'sandbox':envFilter,provider:'',until:'',uids:''};
      revision=book().revision;entryEditor();
    }
    function entryEditor(){
      const f=entryDraft,p=planById(f.plan),siteIds=p.sites.filter(id=>scope()==='all'||id===scope());
      if(!siteIds.includes(f.site))f.site=siteIds[0];
      const methods=P.methods.filter(m=>p.methods[m.id].status!=='off');
      if(!methods.some(m=>m.id===f.method))f.method=methods[0]?.id||'';
      const opts=P.choices(data(),f.method,f.site);
      if(!opts.includes(f.provider))f.provider=opts.find(id=>id!==p.methods[f.method]?.provider)||opts[0]||'';
      const select=(id,label,options)=>`<div class="field"><label for="${id}">${label}</label><select id="${id}">${options}</select></div>`;
      modal('添加测试用户',`<div class="form-grid">
        ${select('mp-entry-env','环境',Object.entries(P.environments).map(([id,n])=>opt(id,n,f.env)).join(''))}
        ${select('mp-entry-plan','支付方案',book().plans.filter(v=>v.sites.length&&(scope()==='all'||v.sites.includes(scope()))).map(v=>opt(v.id,v.name,f.plan)).join(''))}
        ${select('mp-entry-site','站点',siteIds.map(id=>opt(id,siteName(id),f.site)).join(''))}
        ${select('mp-entry-method','支付方式',methods.map(m=>opt(m.id,m.label,f.method)).join(''))}
        ${f.method==='paypal'?'<div class="field"><label>测试通道</label><div class="mp-fixed">PayPal 专用通道</div></div>':select('mp-entry-provider','测试 PSP',opts.map(id=>opt(id,provider(id),f.provider)).join(''))}
        <div class="field"><label for="mp-entry-until">有效至（含当天）</label><input type="date" id="mp-entry-until" min="${today()}" value="${esc(f.until)}"></div>
        <div class="field full"><label class="required" for="mp-entry-uids">本站用户 UID</label><textarea id="mp-entry-uids" rows="3" placeholder="每行一个 UID，也可用逗号分隔">${esc(f.uids)}</textarea></div></div>
        <div id="mp-entry-errors" aria-live="polite"></div>`,button('取消','close','','btn')+button('添加到白名单','save-entry','id="mp-save-entry"','btn btn-primary'),true);
      $('#modalRoot .modal').classList.add('mp-modal');
    }
    function saveEntry(){
      const {uids,...values}=entryDraft;
      const result=P.addEntries(data(),book(),values,uids.split(/[\n,，]+/),today(),makeId);
      if(result.issues.length){$('#mp-entry-errors').innerHTML=problems(result.issues);return;}
      if(commit(result.next,revision)){planFilter=values.plan;methodFilter=values.method;envFilter=values.env;tab='list';close();refresh();toast('测试用户已添加。');}
    }
    function receipt(id){
      const o=data().orders.find(order=>order.id===id);if(!o)return;
      const rows=[['站点 / 用户 UID',o.site+' · '+(o.userId||'访客')],['环境 / 支付方式',P.environments[o.environment]+' · '+o.paymentMethod],['实际收款 PSP',o.provider],['原收款账户',o.account+' · '+o.accountCode],['收款金额',o.currency+' '+o.amount.toFixed(2)],['支付回调','已确认'],['权益发放',o.refunded?'已回收（演示）':'已到账 · '+o.rights],['退款状态',o.refunded?'已原路退回 · '+o.refunded:'未退款']];
      modal('测试订单详情',`<h3 class="mono">${esc(o.id)}</h3><p class="hint">${esc(o.rule)} · ${o.isWhitelistTest?'白名单测试':'沙箱演示'}</p><div class="detail-grid">${rows.map(([k,v])=>'<div><span class="subtext">'+esc(k)+'</span><p>'+esc(v)+'</p></div>').join('')}</div>`,button('关闭','close','','btn')+(o.refunded?'':button('演示原路退款','refund','data-id="'+esc(id)+'"','btn btn-primary')));
    }
    function action(b){
      const a=b.dataset.planAction,id=b.dataset.id,plan=b.dataset.plan,m=b.dataset.method;
      switch(a){
        case 'tab':changeTab(b.dataset.tab);break;
        case 'reset':ctx.reset();break;
        case 'close':close();break;
        case 'detail':details(plan);break;
        case 'new':case 'edit':case 'copy':case 'assign':edit(plan,a,m);break;
        case 'method':selected=m;editor();break;
        case 'next':if(step===1&&validateEditor()){step=2;editor();syncAssignment();}break;
        case 'back':savingAssignment=false;step=1;editor();break;
        case 'add-weight':{
          const r=draft.methods[selected],id=P.choices(data(),selected).find(p=>!r.weights.some(g=>g.provider===p));
          if(id)r.weights.push({provider:id,percent:Math.max(0,Math.min(100,100-r.weights.reduce((sum,g)=>sum+(g.percent||0),0)))});
          editor();break;
        }
        case 'remove-weight':{const r=draft.methods[selected];if(r.weights.length>2)r.weights.splice(Number(b.dataset.index),1);editor();break;}
        case 'sync-coverage':syncAssignment();break;
        case 'save':if(draft.sites.length)syncAssignment(true);else saveDraft();break;
        case 'method-list':showList(plan,m);break;
        case 'add-entry':newEntry();break;
        case 'save-entry':saveEntry();break;
        case 'remove-entry':{
          const e=book().entries.find(v=>v.id===id);if(!e)return;revision=book().revision;
          modal('移除测试用户',`<p>确认移除 ${esc(siteName(e.site))} 的 ${esc(e.uid)}？后续新订单将按该支付方式的开放状态处理。</p>`,button('取消','close','','btn')+button('确认移除','confirm-remove','data-id="'+esc(id)+'"','btn btn-primary'));break;
        }
        case 'confirm-remove':{
          const next={...book(),entries:book().entries.filter(e=>e.id!==id),revision:book().revision+1};
          if(commit(next,revision)){close();refresh();toast('测试用户已移除。');}break;
        }
        case 'checkout':{const e=book().entries.find(v=>v.id===id);if(e)checkout(e);break;}
        case 'receipt':receipt(id);break;
        case 'refund':{
          const o=data().orders.find(v=>v.id===id);if(!o||!o.testOrder||o.refunded)return;
          modal('演示原路退款',`<p>向 ${esc(o.provider)} 的原收款账户 <span class="mono">${esc(o.accountCode)}</span> 退回 ${esc(o.currency)} ${o.amount.toFixed(2)}。</p>`,button('取消','close','','btn')+button('确认演示退款','confirm-refund','data-id="'+esc(id)+'"','btn btn-primary'));break;
        }
        case 'confirm-refund':if(refund(id)){close();refresh();receipt(id);}break;
      }
    }
    function change(el){
      if(el.id==='mp-env-filter'){envFilter=el.value;refresh();return;}
      if(el.id==='mp-method-filter'){methodFilter=el.value;refresh();return;}
      if(el.id==='mp-plan-filter'){planFilter=el.value;refresh();return;}
      if(el.id.startsWith('mp-entry-')){
        const key=el.id.slice(9);entryDraft[key]=el.value;
        if(['plan','site','method','env'].includes(key))entryEditor();
        return;
      }
      if(!draft)return;
      if(el.id==='mp-all-sites'){draft.sites=el.checked?data().sites.map(s=>s.id):[];validateEditor();return;}
      if(el.dataset.assignSite){draft.sites=draft.sites.filter(id=>id!==el.dataset.assignSite);if(el.checked)draft.sites.push(el.dataset.assignSite);validateEditor();return;}
      const r=draft.methods[selected];
      if(el.id==='mp-status'){r.status=el.value;editor();}
      if(el.id==='mp-provider'){r.provider=el.value;validateEditor();}
      if(el.id==='mp-split'){
        r.split=el.checked;
        if(r.split&&r.weights.length<2){const other=P.choices(data(),selected).find(id=>id!==r.provider);r.weights=[{provider:r.provider,percent:90},{provider:other,percent:10}];}
        editor();
      }
      if(el.dataset.weightProvider!==undefined){r.weights[Number(el.dataset.weightProvider)].provider=el.value;editor();}
    }
    function input(el){
      if(el.id==='mp-name'){draft.name=el.value;validateEditor();}
      if(el.dataset.weightRate!==undefined){draft.methods[selected].weights[Number(el.dataset.weightRate)].percent=el.valueAsNumber;validateEditor();}
      if(el.id==='mp-entry-uids')entryDraft.uids=el.value;
      if(el.id==='mp-entry-until')entryDraft.until=el.value;
    }
    return {page,action,change,input,init,receipt,scopeChanged:()=>{planFilter='';}};
  };
})(window);
