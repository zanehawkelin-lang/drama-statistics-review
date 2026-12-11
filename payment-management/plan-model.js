(function(root){
  'use strict';
  const methods=[
    {id:'apple',label:'Apple Pay',cap:'Apple Pay'},
    {id:'google',label:'Google Pay',cap:'Google Pay'},
    {id:'card',label:'CardPay',cap:'银行卡'},
    {id:'paypal',label:'PayPal',cap:'PayPal'}
  ];
  const providers={waffo:'Waffo',subotiz:'Subotiz',latipay:'Latipay',antom:'Antom',paypal:'PayPal'};
  const statuses={public:'启用',off:'禁用'};
  const environments={sandbox:'沙箱',live:'正式环境'};
  const copy=value=>JSON.parse(JSON.stringify(value));
  const maxSplitProviders=5;
  const sitePlan=(book,site)=>book.plans.find(p=>p.published&&!p.deleted&&p.sites.includes(site));
  const liveEntries=book=>book.entries.filter(entry=>entry.env==='live');
  const methodOf=id=>methods.find(m=>m.id===id||m.cap===id||m.label===id);
  const initialCoverage=typeof module==='object'&&module.exports?require('./site-capabilities.js'):root.DramaVideoSiteCapabilities;
  let currentCoverage;
  function useSiteCoverage(snapshot){
    if(!Number.isSafeInteger(snapshot?.revision)||snapshot.revision<1||snapshot.revision<(currentCoverage?.revision||0))return false;
    for(const env of Object.keys(environments)){
      const matrix=snapshot.environments?.[env];
      if(env==='sandbox'&&matrix===undefined)continue;
      for(const id of Object.keys(providers)){
        const grants=matrix?.[id];
        if(!grants||typeof grants!=='object'||Array.isArray(grants))return false;
        for(const [method,sites] of Object.entries(grants)){
          if(!methods.some(m=>m.id===method)||(method==='paypal')!==(id==='paypal')||!Array.isArray(sites)||sites.some(s=>typeof s!=='string'||!s))return false;
        }
      }
    }
    currentCoverage=copy(snapshot);return true;
  }
  useSiteCoverage(initialCoverage);
  function providerId(data,id){
    if(Object.hasOwn(providers,id))return id;
    const old=data.channels.find(c=>c.id===id);
    return old&&Object.keys(providers).find(key=>providers[key]===old.provider);
  }
  function account(data,id,environment='live',pinned=''){
    if(!Object.hasOwn(providers,id)||!Object.hasOwn(environments,environment))return;
    if(!currentCoverage?.environments[environment])return;
    const configured=data.channels.find(c=>c.provider===providers[id]);
    let result,isMain=true;
    if(configured){
      if(!configured.enabled)return;
      const accounts=data.accounts.filter(a=>a.channelId===configured.id&&a.environment==='live');
      let main=accounts.find(a=>a.id===id+'-main');
      if(!main&&configured.id!==id&&accounts.length===1)main=accounts[0];
      result=pinned?accounts.find(a=>a.id===pinned):main;
      isMain=!!main&&result?.id===main.id;
      if(!result?.enabled)return;
    }else if(id==='paypal'||id==='antom'){
      const caps=id==='paypal'?['PayPal']:['银行卡','Apple Pay','Google Pay'];
      result={id:id+'-main',channelId:id,name:providers[id]+' 主收款账户',code:id.toUpperCase()+'-DEMO-001',
        methods:caps,types:['once'],currencies:['USD'],enabled:true,environment:'live',revision:1};
      if(pinned&&pinned!==result.id)return;
    }
    if(!result)return;
    if(isMain){
      const grants=currentCoverage?.environments[environment][id]||{},siteMethods=Object.create(null);
      const enabledMethods=[];
      for(const m of methods){
        const sites=grants[m.id]||[];
        if(!sites.length||!result.methods.includes(m.cap))continue;
        enabledMethods.push(m.cap);
        for(const site of sites)(siteMethods[site]??=[]).push(m.cap);
      }
      result={...result,methods:enabledMethods,siteIds:Object.keys(siteMethods),siteMethods};
    }
    return environment==='sandbox'?{...result,id:'sbx-'+result.id,code:'SBX-'+result.code,environment:'sandbox'}:result;
  }
  function supports(data,id,methodId,site,sku,environment='live',pinned=''){
    const m=methodOf(methodId),a=account(data,id,environment,pinned);
    if(!a||!m||(m.id==='paypal')!==(id==='paypal'))return false;
    if(!a.methods.includes(m.cap))return false;
    if(site&&(!a.siteIds.includes(site)||!(a.siteMethods?.[site]||a.methods).includes(m.cap)))return false;
    return !sku||(sku.enabled!==false&&a.currencies.includes(sku.currency)&&a.types.includes(sku.type));
  }
  const choices=(data,method,site='',environment='live')=>Object.keys(providers).filter(id=>supports(data,id,method,site,null,environment));
  function sharedProviders(data,method,sites){
    if(!sites.length)return [];
    return Object.keys(providers).filter(id=>sites.every(site=>site&&supports(data,id,method,site)));
  }
  const rule=(provider,status='public')=>({status,provider,split:false,weights:[]});
  function blank(name=''){
    return {id:'',name,sites:[],published:true,revision:0,methods:{apple:rule('subotiz'),google:rule('waffo'),card:rule('waffo'),paypal:rule('paypal','off')}};
  }
  // The first record keeps the source ID, including when assigning an old unassigned draft.
  function siteCopies(plan,occupied){
    const sites=plan.sites.length?plan.sites:[null];
    return sites.map((site,index)=>{
      const record=copy(plan);
      if(index){
        let id=plan.id+'@'+site;
        while(occupied.has(id))id+='~';
        record.id=id;
      }
      occupied.add(record.id);
      record.sites=site?[site]:[];
      record.published=Boolean(site&&plan.published);
      return record;
    });
  }
  function seed(){
    const standard=blank('标准收款方案');
    Object.assign(standard,{id:'standard',sites:['dv','lumi'],revision:1});
    standard.methods.card.split=true;
    standard.methods.card.weights=[{provider:'waffo',percent:70},{provider:'subotiz',percent:30}];
    const wallet=blank('钱包与银行卡方案');
    Object.assign(wallet,{id:'wallet',sites:['dramazas','dramuzi'],revision:1});
    const cards=blank('银行卡方案');
    Object.assign(cards,{id:'cards',sites:['mini','prutora'],revision:1});
    cards.methods.apple.status=cards.methods.google.status='off';
    const alternate=copy(cards);
    Object.assign(alternate,{id:'dv-cards',sites:['dv'],published:false});
    const ids=new Set([standard.id,wallet.id,cards.id,alternate.id]);
    return {version:2,revision:1,plans:[standard,wallet,cards,alternate].flatMap(p=>siteCopies(p,ids)),entries:[
      {id:'sample-live-card',plan:'standard',site:'dv',env:'live',method:'card',uid:'QA-LIVE-1001',provider:'antom',until:''}
    ]};
  }
  function migrate(data,legacy){
    const fresh=seed(),base=legacy.seed();
    const changed=['channels','accounts','rules','globalDefault'].some(key=>JSON.stringify(data[key])!==JSON.stringify(base[key]));
    if(!changed&&JSON.stringify(data.splitRules)===JSON.stringify(base.splitRules))return fresh;
    const book={version:2,revision:1,plans:[],entries:[]};
    for(const site of data.sites){
      const plan=blank(site.name+' 收款方案'),old=legacy.effective(data,site.id);
      Object.assign(plan,{id:'import-'+site.id,sites:[site.id],revision:1});
      const split=legacy.getSplitRule(data,site.id);
      const coverage=split?legacy.validateSplitRule(data,split):null;
      for(const m of methods){
        const r=plan.methods[m.id];r.status='off';
        if(!old.account||old.error||!legacy.methodsFor(data,site.id,old.account.id).includes(m.cap))continue;
        const primary=providerId(data,old.channel.id);
        if(!supports(data,primary,m.id,site.id))continue;
        r.provider=primary;r.status='public';
        if(coverage&&!coverage.issues.length&&coverage.methods.includes(m.cap)){
          const weights=new Map();
          for(const group of split.groups){const provider=providerId(data,group.channelId);weights.set(provider,(weights.get(provider)||0)+group.percent);}
          if(weights.size>1&&[...weights.keys()].every(id=>supports(data,id,m.id,site.id))){
            r.weights=Array.from(weights,([provider,percent])=>({provider,percent}));r.split=split.enabled;
          }
        }
      }
      book.plans.push(plan);
    }
    return book;
  }
  function settingsIssues(data,p){
    const issues=[];
    if(!p.name.trim())issues.push('请填写方案名称');
    for(const m of methods){
      const r=p.methods[m.id];
      if(!r||!Object.hasOwn(statuses,r.status)){issues.push(m.label+' 的开放状态无效');continue;}
      if(m.id==='paypal'&&(r.provider!=='paypal'||r.split||r.weights.length)){issues.push('PayPal 仅使用专用通道');continue;}
      if(r.status==='off')continue;
      if(!supports(data,r.provider,m.id))issues.push(m.label+' 需要选择支持该方式的默认 PSP');
      if(!r.split||r.status!=='public')continue;
      if(r.weights.length<2)issues.push(m.label+' 分流至少需要两家 PSP');
      if(r.weights.length>maxSplitProviders)issues.push(m.label+' 分流最多可配置 '+maxSplitProviders+' 家 PSP');
      if(new Set(r.weights.map(g=>g.provider)).size!==r.weights.length)issues.push(m.label+' 的分流 PSP 重复');
      if(r.weights.some(g=>!supports(data,g.provider,m.id)))issues.push(m.label+' 包含不支持该方式的 PSP');
      if(r.weights.some(g=>!Number.isInteger(g.percent)||g.percent<0||g.percent>100))issues.push(m.label+' 的比例须为 0 至 100 的整数');
      else if(r.weights.reduce((sum,g)=>sum+g.percent,0)!==100)issues.push(m.label+' 的流量合计须为 100%');
    }
    return issues;
  }
  function siteIssues(data,p,id){
    const name=data.sites.find(s=>s.id===id)?.name;
    if(!name)return ['请选择有效站点'];
    const issues=[];
    for(const m of methods){
      const r=p.methods[m.id];if(r.status==='off')continue;
      const psps=new Set([r.provider,...(r.status==='public'&&r.split?r.weights.map(g=>g.provider):[])]);
      for(const provider of psps)if(provider&&!supports(data,provider,m.id,id)){
        issues.push(m.id==='paypal'?name+' 尚未开通 PayPal 收款':name+' 的 '+m.label+' 暂不能使用 '+(providers[provider]||'所选 PSP')+' 收款');
      }
    }
    return issues;
  }
  function planIssues(data,book,p){
    const current=book.plans.find(other=>other.id===p.id);
    const issues=[...settingsIssues(data,p),...p.sites.flatMap(id=>siteIssues(data,p,id))];
    if(!p.id||current?.deleted)issues.push('方案已删除或无效，请刷新后重试');
    if(current?.sites.length&&(p.sites.length!==1||p.sites[0]!==current.sites[0]))issues.push('编辑仅限本站；请通过复制为其他站点创建方案');
    for(const site of p.sites.length?p.sites:[null]){
      const duplicate=book.plans.some(other=>!other.deleted&&other.id!==p.id&&other.name===p.name.trim()&&(other.sites[0]||null)===site);
      if(duplicate)issues.push((data.sites.find(s=>s.id===site)?.name||'待分配草稿')+' 已有同名方案');
    }
    return issues;
  }
  function planImpact(book,draft){
    const changes=[],removed=[];
    for(const site of draft.sites){
      const active=sitePlan(book,site);
      const next=draft.published?draft:active?.id===draft.id?null:active;
      if(active?.id!==next?.id)changes.push({site,previous:active?.name||'',next:next?(next.name.trim()||'新方案'):''});
      if(active){
        removed.push(...liveEntries(book).filter(e=>e.site===site&&e.plan===active.id&&
          (active.id!==next?.id||next.methods[e.method]?.status!=='public')));
      }
    }
    return {changes,removed};
  }
  function savePlan(data,book,draft){
    const p=copy(draft);p.name=p.name.trim();p.sites=[...new Set(p.sites)];
    const issues=planIssues(data,book,p);
    if(issues.length)return {issues};
    const next=copy(book);
    const records=siteCopies(p,new Set(next.plans.map(other=>other.id)));
    for(const record of records){
      const pos=next.plans.findIndex(other=>other.id===record.id);
      record.revision=pos<0?1:next.plans[pos].revision+1;
      if(record.published){
        const previous=sitePlan(next,record.sites[0]);
        if(previous&&previous.id!==record.id){previous.published=false;previous.revision++;}
      }
      if(pos<0)next.plans.push(record);else next.plans[pos]=record;
    }
    const removed=new Set(planImpact(book,p).removed);
    next.entries=book.entries.filter(e=>!removed.has(e)).map(copy);
    next.revision++;
    return {next,issues:[]};
  }
  function changePublication(data,book,id,action){
    const plan=book.plans.find(p=>p.id===id&&!p.deleted);
    if(!plan)return {issues:['方案已删除，请刷新后重试']};
    if(action==='publish'){
      if(!plan.sites.length||plan.published)return {issues:['请选择本站已下架的方案']};
      return savePlan(data,book,{...plan,published:true});
    }
    if(action!=='unpublish'&&action!=='delete')return {issues:['无效的方案操作']};
    if(action==='delete'&&plan.published)return {issues:['请先下架方案，再删除']};
    if(action==='unpublish'&&!plan.published)return {issues:['该方案已下架']};
    const next=copy(book),target=next.plans.find(p=>p.id===id);
    target.published=false;target.revision++;
    if(action==='delete')target.deleted=true;
    next.entries=next.entries.filter(e=>e.env!=='live'||e.plan!==id);
    next.revision++;
    return {next,issues:[]};
  }
  function addEntries(data,book,values,uids,today,makeId){
    if(values.env!==undefined&&values.env!=='live')return {issues:['测试白名单仅用于正式环境']};
    const issues=[],p=sitePlan(book,values.site),m=methodOf(values.method);
    if(!p||p.id!==values.plan)issues.push('请选择已分配该方案的站点');
    if(!m||p?.methods[m.id]?.status!=='public')issues.push('请先在支付方案中启用该支付方式');
    if(!supports(data,values.provider,m?.id,values.site))issues.push('所选 PSP 尚未在本站正式环境开通此支付方式');
    const unique=[...new Set(uids.map(id=>id.trim()).filter(Boolean))];
    if(!unique.length||unique.some(uid=>uid.length>80||/\s/.test(uid)))issues.push('请填写本站用户 UID，每行一个，最多 80 个字符');
    if(values.until&&(!/^\d{4}-\d{2}-\d{2}$/.test(values.until)||values.until<today))issues.push('有效期须为今天或之后');
    const conflict=liveEntries(book).find(e=>e.site===values.site&&e.method===values.method&&unique.includes(e.uid)&&(!e.until||e.until>=today));
    if(conflict)issues.push('UID '+conflict.uid+' 已绑定 '+providers[conflict.provider]+'，请先移除原记录');
    if(issues.length)return {issues};
    const next=copy(book);
    next.entries=next.entries.filter(e=>!(e.site===values.site&&e.env==='live'&&e.method===values.method&&unique.includes(e.uid)));
    for(const uid of unique)next.entries.unshift({...values,env:'live',uid,id:makeId()});
    next.revision++;
    return {issues:[],next};
  }
  function bucket(site,method,id){
    let hash=2166136261;
    for(const char of site+'|'+method+'|'+id)hash=Math.imul(hash^char.charCodeAt(0),16777619);
    return (hash>>>0)%100;
  }
  function activeTestEntry(book,site,uid,today,method){
    if(!uid)return;
    const plan=sitePlan(book,site);
    if(!plan)return;
    return liveEntries(book).find(e=>e.site===site&&e.plan===plan.id&&e.uid===uid&&
      (!method||e.method===method)&&plan.methods[e.method]?.status==='public'&&(!e.until||e.until>=today));
  }
  function route(data,link,methodId,sku,user,env,orderId,today){
    const m=methodOf(methodId),book=data.paymentBook,p=sitePlan(book,link.site);
    if(!m||!p||link.enabled===false||!Object.hasOwn(environments,env))return null;
    const r=p.methods[m.id];
    if(r?.status!=='public')return null;
    let provider=r.provider,source='plan',pinned='';
    if(link.mode==='specific'){
      provider=providerId(data,link.channelId);pinned=link.providerOnly?'':link.accountId;
      if(!provider||(!link.providerOnly&&!pinned))return null;
      if(link.providerOnly&&provider!==r.provider&&!(r.split&&r.weights.some(g=>g.provider===provider&&g.percent>0)))return null;
      source='link';
    }else{
      const match=env==='live'&&activeTestEntry(book,link.site,user,today,m.id);
      if(match){provider=match.provider;source='whitelist';}
      else if(r.split&&sku.type==='once'){
        if(r.weights.length<2||r.weights.some(g=>g.percent>0&&!supports(data,g.provider,m.id,link.site,sku,env)))return null;
        let point=bucket(link.site,m.id,orderId);
        const target=r.weights.find(g=>{point-=g.percent;return point<0;});
        if(!target)return null;
        provider=target.provider;source='weighted';
      }
    }
    if(!supports(data,provider,m.id,link.site,sku,env,pinned))return null;
    return {site:data.sites.find(s=>s.id===link.site),channel:{id:provider,provider:providers[provider],revision:1},
      account:account(data,provider,env,pinned),source,rule:{name:p.name},planId:p.id,planRevision:p.revision,
      method:m.id,paymentMethod:m.label,environment:env,isWhitelistTest:source==='whitelist',testOrder:source==='whitelist'||env==='sandbox'};
  }
  function available(data,link,sku,uid='',env='live',today=''){
    if(!sku)return [];
    return methods.filter(m=>route(data,link,m.id,sku,uid,env,'preview',today));
  }
  function publicProviders(data,site,skus){
    return Object.keys(providers).filter(id=>skus.length&&skus.every(sku=>available(data,{site,mode:'specific',channelId:id,providerOnly:true},sku).length));
  }
  function validStructure(value,version){
    if(value?.version!==version||!Number.isInteger(value.revision)||!Array.isArray(value.plans)||!Array.isArray(value.entries))return false;
    const ids=new Set(),sites=new Set();
    for(const p of value.plans){
      if(!p||typeof p.id!=='string'||ids.has(p.id)||typeof p.name!=='string'||!Array.isArray(p.sites)||!Number.isInteger(p.revision))return false;
      ids.add(p.id);
      if(version===2&&(p.sites.length>1||typeof p.published!=='boolean'||p.published&&(p.deleted||!p.sites.length)))return false;
      for(const id of p.sites){
        if(typeof id!=='string'||!id)return false;
        if(version===1||p.published){if(sites.has(id))return false;sites.add(id);}
      }
      for(const m of methods){
        const r=p.methods?.[m.id];
        if(!r||!Object.hasOwn(statuses,r.status)||typeof r.provider!=='string'||typeof r.split!=='boolean'||!Array.isArray(r.weights)||r.weights.some(g=>!g||typeof g.provider!=='string'||!Number.isInteger(g.percent)))return false;
      }
    }
    return value.entries.every(e=>e&&typeof e.id==='string'&&typeof e.uid==='string'&&typeof e.until==='string'&&ids.has(e.plan)&&methodOf(e.method)&&Object.hasOwn(environments,e.env)&&Object.hasOwn(providers,e.provider));
  }
  const validBook=value=>validStructure(value,2);
  function restoreBook(stored){
    if(validBook(stored))return stored;
    if(stored?.version!==1||!Array.isArray(stored.plans)||!Array.isArray(stored.entries))return null;
    const next=copy(stored);
    for(const plan of next.plans){
      const retired=methods.filter(m=>plan?.methods?.[m.id]?.status==='test');
      if(!retired.length)continue;
      for(const m of retired)plan.methods[m.id].status='off';
      plan.revision++;
      next.entries=next.entries.filter(e=>e?.env!=='live'||e.plan!==plan.id||!retired.some(m=>m.id===e.method));
    }
    if(!validStructure(next,1))return null;
    const occupied=new Set(next.plans.map(p=>p.id));
    const original=next.plans;next.plans=[];
    for(const plan of original){
      const records=siteCopies({...plan,published:true},occupied);
      next.plans.push(...records);
      for(const entry of next.entries.filter(e=>e.plan===plan.id)){
        const record=records.find(p=>p.sites.includes(entry.site));
        if(record)entry.plan=record.id;
      }
    }
    next.version=2;next.revision++;
    return next;
  }
  const api={methods,providers,statuses,environments,methodOf,providerId,sitePlan,liveEntries,activeTestEntry,choices,sharedProviders,supports,account,blank,seed,migrate,settingsIssues,siteIssues,planIssues,planImpact,savePlan,changePublication,maxSplitProviders,addEntries,route,available,publicProviders,validBook,restoreBook,useSiteCoverage};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.PaymentPlans=api;
})(typeof window==='object'?window:globalThis);
