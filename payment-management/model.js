(function (root) {
  'use strict';
  const Plans=typeof module==='object'&&module.exports?require('./plan-model.js'):root.PaymentPlans;
  const copy = value => JSON.parse(JSON.stringify(value));
  const get = (items, id) => items.find(item => item.id === id);
  const providers = ['Waffo', 'Subotiz', 'Latipay', 'Antom'];
  const skuTypes = {coins:'金币包',membership:'会员',drama:'整剧解锁'};
  const skuTradeTypes = {once:'一次性',subscription:'订阅'};
  const memberUnits = {day:'天',month:'个月'};
  const maxSkus = 126;
  const maxTemplates = 70;
  const siteDramas = (data, siteId) => get(data.sites, siteId)?.dramas || [];
  const templateDramas = data => data.sites.flatMap(site=>(site.dramas||[]).map(drama=>({...drama,siteId:site.id})));
  const panelAudienceNames = {default:'通用面板',unpaid:'未付费用户',paid:'已付费用户'};
  const audienceOverrides = ['unpaid','paid'];
  const templatePanels = template => [template,...audienceOverrides.map(key=>template.audiences?.[key])].filter(Boolean);

  function templatePanel(template, audience) {
    const variant = audienceOverrides.includes(audience) ? template.audiences?.[audience] : null;
    return variant ? {key:audience,panel:variant} : {key:'default',panel:template};
  }

  function templateSkuIds(template) {
    return [...new Set(templatePanels(template).flatMap(panel=>panel.skus||[]))];
  }

  function panelSkuIdsForDrama(data, panel, siteId, dramaId, {includeDisabled=false}={}) {
    const available = includeDisabled ? panel.skus : panel.skus.filter(id=>get(data.skus,id)?.enabled);
    const wholeDramaSkus = available.filter(id=>get(data.skus,id)?.kind==='drama');
    if(!wholeDramaSkus.length) return available;
    const hasDrama = !!get(siteDramas(data,siteId),dramaId);
    const scopes = panel.dramaScopes || {};
    const specific = hasDrama ? wholeDramaSkus.filter(id=>scopes[id]?.includes(dramaId)) : [];
    const general = hasDrama ? wholeDramaSkus.filter(id=>!Object.hasOwn(scopes,id)) : [];
    const offered = specific.length ? specific : general;
    return available.filter(id=>!wholeDramaSkus.includes(id)||offered.includes(id));
  }

  function templateSkuIdsForSite(data, template, siteId) {
    const dramaIds = siteDramas(data,siteId).map(drama=>drama.id);
    if(!dramaIds.length) dramaIds.push('');
    return [...new Set(templatePanels(template).flatMap(panel=>dramaIds.flatMap(dramaId=>
      panelSkuIdsForDrama(data,panel,siteId,dramaId,{includeDisabled:true})
    )))];
  }

  function demoUsers(siteId) {
    return [
      {id:'demo-'+siteId+'-a',name:'演示用户 A',hasSuccessfulOrder:false},
      {id:'demo-'+siteId+'-b',name:'演示用户 B',hasSuccessfulOrder:true}
    ];
  }

  function paymentAudience(data, siteId, userId) {
    const user = get(demoUsers(siteId),userId);
    if(!user&&(!userId||!data.paymentBook)) return 'unknown';
    const hasPaid = user?.hasSuccessfulOrder || data.orders.some(order=>order.siteId===siteId && order.userId===userId&&!order.testOrder&&!order.refunded);
    return hasPaid ? 'paid' : 'unpaid';
  }

  function seed() {
    const sites = [
      {id:'dv', name:'TideWatch', domain:'tide-watch.com', template:'dv-standard', drama:'The Hidden Heiress'},
      {id:'lumi', name:'QuikDrama', domain:'quikdrama.com', template:'lumi-standard', drama:'Love Beyond the Contract'},
      {id:'mini', name:'PlotNests', domain:'plotnests.com', template:'mini-coins', drama:'A Second Chance'},
      {id:'prutora', name:'Prutora', domain:'prutora.com', template:'prutora-standard', drama:'The Last Promise'},
      {id:'dramazas', name:'Dramazas', domain:'dramazas.com', template:'dramazas-standard', drama:'A Love Rewritten'},
      {id:'dramuzi', name:'Dramuzi', domain:'dramuzi.com', template:'dramuzi-standard', drama:'Beyond the Spotlight'}
    ];
    const moreDramaTitles = {
      dv:'The Second Promise',lumi:'A Letter from Paris',mini:'Before We Say Goodbye',
      prutora:'One Last Dance',dramazas:'The Summer We Met',dramuzi:'An Unlikely Star'
    };
    for (const site of sites) {
      site.dramas = [
        {id:site.id+'-drama-1',title:site.drama},
        {id:site.id+'-drama-2',title:moreDramaTitles[site.id]}
      ];
    }
    const skus = [
      {id:'dv-500',name:'500 金币',code:'COIN-500',kind:'coins',price:4.99,benefit:{base:500,bonus:0}},
      {id:'lumi-600',name:'600 金币',code:'COIN-600',kind:'coins',price:5.99,benefit:{base:600,bonus:0}},
      {id:'dv-1200',name:'1,200 金币',code:'COIN-1200',kind:'coins',price:9.99,benefit:{base:1200,bonus:0}},
      {id:'dv-coin-weekly',name:'金币连续订阅包 · 周包',code:'COIN-WEEK',kind:'coins',type:'subscription',
        price:4.99,renewalPrice:9.99,benefit:{cycleDays:7,base:500,bonus:100,bonusValidDays:7}},
      {id:'vip-7d',name:'VIP 7 天',code:'VIP-7D',kind:'membership',price:6.99,
        benefit:{name:'全站 VIP 权益',duration:7,unit:'day'}},
      {id:'dv-vip',name:'VIP 月度订阅',code:'VIP-MONTH-1999',kind:'membership',type:'subscription',price:19.99,
        benefit:{name:'全站 VIP 权益',duration:1,unit:'month'}},
      {id:'lumi-vip',name:'VIP 月度订阅 · 优惠价',code:'VIP-MONTH-1799',kind:'membership',type:'subscription',price:17.99,
        benefit:{name:'全站 VIP 权益',duration:1,unit:'month'}}
    ].map(draft=>skuFields({skus:[]},{...draft,updated:'2026-12-08 10:00'}).sku);
    const templates = [
      {id:'dv-standard',name:'标准付费面板',skus:['dv-500','dv-vip'],version:'V3'},
      {id:'dv-coins',name:'金币专属面板',skus:['dv-500','dv-1200'],version:'V2'},
      {id:'lumi-standard',name:'QuikDrama 标准面板',skus:['lumi-600','lumi-vip'],version:'V1'},
      {id:'mini-coins',name:'PlotNests 金币面板',skus:['dv-500'],version:'V1'}
    ];
    sites.filter(s=>['prutora','dramazas','dramuzi'].includes(s.id)).forEach(s=>{
      templates.push({id:s.template,name:s.name+' 标准面板',skus:['dv-500','dv-vip'],version:'V1'});
    });
    const channels = [
      {id:'waffo',provider:'Waffo',name:'Waffo',enabled:true,revision:1},
      {id:'subotiz',provider:'Subotiz',name:'Subotiz',enabled:true,revision:1},
      {id:'latipay',provider:'Latipay',name:'Latipay',enabled:true,revision:1}
    ];
    const account = (id,channelId,name,code,siteIds,types,methods) => ({id,channelId,name,code,siteIds,types,methods,currencies:['USD'],regions:['美国'],environment:'live',enabled:true,revision:1,updated:'2026-11-03 10:00'});
    const accounts = [
      account('waffo-main','waffo','Waffo 主收款账户','WAFFO-DEMO-001',sites.map(s=>s.id),['once','subscription'],['银行卡','Google Pay']),
      account('waffo-second','waffo','Waffo 第二收款账户','WAFFO-DEMO-002',sites.filter(s=>s.id!=='lumi').map(s=>s.id),['once','subscription'],['银行卡','Apple Pay']),
      account('subotiz-main','subotiz','Subotiz 主收款账户','SUBOTIZ-DEMO-001',sites.map(s=>s.id),['once','subscription'],['银行卡','Apple Pay']),
      account('latipay-main','latipay','Latipay 主收款账户','LATIPAY-DEMO-001',['dv','mini'],['once'],['银行卡'])
    ];
    accounts.forEach(a=>{a.siteMethods=Object.fromEntries(a.siteIds.map(id=>[id,[...a.methods]]));});
    accounts[0].siteMethods.mini=['银行卡'];
    accounts[1].siteMethods.dv=['银行卡'];
    accounts[2].siteMethods.prutora=['银行卡'];
    const rules = [
      {id:'cover-lumi',name:'QuikDrama 收款配置',siteIds:['lumi'],channelId:'subotiz',accountId:'subotiz-main',enabled:true,updated:'2026-11-03 10:10'},
      {id:'cover-mini',name:'PlotNests 停用配置',siteIds:['mini'],channelId:'latipay',accountId:'latipay-main',enabled:false,updated:'2026-11-03 10:15'}
    ];
    const links = [
      {id:'demo-1001',name:'TideWatch · 跟随默认',site:'dv',template:'dv-standard',mode:'default',channelId:'',accountId:'',enabled:true,created:'2026-11-03 10:20'},
      {id:'demo-1002',name:'QuikDrama · 跟随默认',site:'lumi',template:'lumi-standard',mode:'default',channelId:'',accountId:'',enabled:true,created:'2026-11-03 10:25'},
      {id:'demo-1003',name:'TideWatch · 指定 Subotiz',site:'dv',template:'dv-standard',mode:'specific',channelId:'subotiz',accountId:'subotiz-main',enabled:true,created:'2026-11-03 10:30'},
      {id:'demo-1004',name:'TideWatch · 金币专属',site:'dv',template:'dv-coins',mode:'specific',channelId:'latipay',accountId:'latipay-main',enabled:true,created:'2026-11-03 10:35'},
      {id:'demo-1005',name:'TideWatch · Waffo 第二账户',site:'dv',template:'dv-standard',mode:'specific',channelId:'waffo',accountId:'waffo-second',enabled:true,created:'2026-11-03 10:40'}
    ];
    sites.filter(s=>['prutora','dramazas','dramuzi'].includes(s.id)).forEach((s,i)=>{
      links.push({id:'demo-'+(1006+i),name:s.name+' · 跟随默认',site:s.id,template:s.template,mode:'default',channelId:'',accountId:'',enabled:true,created:'2026-11-03 10:45'});
    });
    const splitRules = [{
      siteId:'dv',enabled:false,revision:1,
      groups:[
        {channelId:'waffo',accountId:'waffo-main',percent:90},
        {channelId:'subotiz',accountId:'subotiz-main',percent:10}
      ]
    }];
    return {version:9,sites,skus,templates,channels,accounts,rules,splitRules,links,orders:[],globalDefault:{channelId:'waffo',accountId:'waffo-main'},globalRevision:1,nextLink:1009,nextOrder:1};
  }
  const linkChoice = link => link.mode==='specific'?{channelId:link.channelId,accountId:link.accountId}:null;
  function pairIssues(data, choice, siteIds=[]) {
    if(!choice?.channelId) return ['请选择 PSP'];
    const channel=get(data.channels,choice.channelId);
    if(!channel) return ['所选 PSP 不存在'];
    if(!choice.accountId) return ['请选择收款账户'];
    const account=get(data.accounts,choice.accountId);
    if(!account) return ['所选收款账户不存在'];
    if(account.channelId!==channel.id) return ['收款账户不属于所选 PSP，请重新选择账户'];
    const issues=[];
    if(!channel.enabled) issues.push(channel.provider+' 服务商已停用');
    if(!account.enabled) issues.push(account.name+' 已停用');
    if(account.environment!=='live') issues.push('正式配置不能使用测试环境账户');
    siteIds.forEach(id=>{
      if(!account.siteIds.includes(id)) issues.push(account.name+' 未授权给 '+(get(data.sites,id)?.name||'该站点')+' 使用');
      else if(!methodsFor(data,id,account.id).length) issues.push(account.name+' 在 '+(get(data.sites,id)?.name||'本站')+' 未启用支付方式');
    });
    return issues;
  }
  function effective(data, siteId, specified=null) {
    const site=get(data.sites,siteId);
    if(!site) return {error:'请选择有效站点'};
    let source='global', rule=null, choice=specified;
    if(specified!==null) source='link';
    else {
      const matched=data.rules.filter(r=>r.enabled&&r.siteIds.includes(siteId));
      if(matched.length>1) return {error:'本站存在多条启用的覆盖配置，请先处理冲突'};
      rule=matched[0]||null;source=rule?'site':'global';choice=rule||data.globalDefault;
    }
    const result={site,channel:get(data.channels,choice?.channelId),account:get(data.accounts,choice?.accountId),source,rule};
    const issues=pairIssues(data,choice,[siteId]);
    if(issues.length) return {...result,error:issues.join('；')+'。请调整配置，系统不会自动切换账户。'};
    return result;
  }
  function skuPaymentIssues(account, sku) {
    const issues = [];
    if(!account.currencies.includes(sku.currency)) issues.push(sku.name+'：账户不支持 '+sku.currency);
    if(!account.types.includes(sku.type)) issues.push(sku.name+'：账户不支持'+(sku.type==='subscription'?'自动续费':'一次性购买'));
    return issues;
  }
  function compatible(data, siteId, channelId, accountId, templateId) {
    const account=get(data.accounts,accountId), template=get(data.templates,templateId);
    const issues=pairIssues(data,{channelId,accountId},[siteId]);
    if(!template) issues.push('请选择有效的付费面板');
    if(issues.length) return issues;
    if(!account.methods.length) issues.push('账户未配置可用支付方式');
    const skuIds=templateSkuIdsForSite(data,template,siteId);
    if(!skuIds.length) issues.push('该模板在本站没有适用商品');
    skuIds.forEach(id=>{
      const sku=get(data.skus,id);
      if(!sku) issues.push('面板引用了无效商品');
      else if(!sku.enabled) issues.push(sku.name+' 已停用，请从面板移除');
      else issues.push(...skuPaymentIssues(account,sku));
    });
    return [...new Set(issues)];
  }
  function normalizeSplitRule(rule) {
    if(Array.isArray(rule?.groups)) return rule;
    const groups=[];
    if(rule?.primary && rule.secondary && !Object.hasOwn(rule,'groups')) {
      groups.push({...rule.primary,percent:100-rule.secondaryPercent},
        {...rule.secondary,percent:rule.secondaryPercent});
    }
    return {siteId:rule?.siteId,enabled:rule?.enabled,revision:rule?.revision,groups};
  }
  function getSplitRule(data,siteId) {
    const rule=(data.splitRules||[]).find(item=>item.siteId===siteId);
    return rule && normalizeSplitRule(rule);
  }
  function splitGroupLabel(index) {
    let label='';
    for(let n=index+1;n>0;n=Math.floor((n-1)/26)) {
      label=String.fromCharCode(65+(n-1)%26)+label;
    }
    return label;
  }

  function validateSplitRule(data, rule) {
    const issues=[];
    const {siteId,enabled,groups}=normalizeSplitRule(rule);
    if(!get(data.sites,siteId)) issues.push('请选择适用站点');
    if(typeof enabled!=='boolean') issues.push('请选择分流状态');
    if(groups.length<2) issues.push('请至少配置两个收款组');
    const usedAccounts=new Set();
    let total=0;
    groups.forEach((group,index)=>{
      const label='收款组 '+splitGroupLabel(index);
      issues.push(...pairIssues(data,group,[siteId]).map(issue=>label+'：'+issue));
      if(group?.accountId && usedAccounts.has(group.accountId)) issues.push(label+' 需选择与其他组不同的收款账户');
      if(group?.accountId) usedAccounts.add(group.accountId);
      if(!Number.isInteger(group?.percent)||group.percent<0||group.percent>100) {
        issues.push(label+' 的比例须为 0–100 的整数');
      }
      total+=group?.percent;
    });
    if(!issues.length && total!==100) issues.push(total<100?'还需分配 '+(100-total)+'% 流量，合计须为 100%':'已超出 '+(total-100)+'% 流量，合计须为 100%');
    if(issues.length) return {issues,methods:[],skuIds:[]};

    const baseline=effective(data,siteId);
    const accounts=groups.map(group=>get(data.accounts,group.accountId));
    const groupMethods=accounts.map(account=>methodsFor(data,siteId,account.id));
    const methods=methodsFor(data,siteId,baseline.account?.id).filter(method=>
      groupMethods.every(options=>options.includes(method)));
    const skuIds=data.skus.filter(sku=>sku.enabled&&sku.type==='once'&&
      accounts.every(account=>!skuPaymentIssues(account,sku).length)).map(sku=>sku.id);
    if(!methods.length) issues.push('各收款组与站点默认配置之间没有共同启用的支付方式');
    if(!skuIds.length) issues.push('各收款组没有共同支持的已启用一次性商品');
    return {issues,methods,skuIds};
  }
  function checkSplitSave(data, rule) {
    const result=validateSplitRule(data,rule);
    if(result.issues.length) return result;
    const previous=getSplitRule(data,rule.siteId);
    const next=copy(data);
    next.splitRules=(next.splitRules||[]).filter(saved=>saved.siteId!==rule.siteId);
    next.splitRules.push({...copy(normalizeSplitRule(rule)),revision:(previous?.revision||0)+1});
    return {...result,next};
  }
  function splitBucket(siteId, orderId) {
    let hash=2166136261;
    const key=siteId+'|'+orderId;
    for(let i=0;i<key.length;i++) hash=Math.imul(hash^key.charCodeAt(i),16777619);
    return (hash>>>0)%100;
  }
  function routeNewOrder(data, form, sku, method, orderId, baseline) {
    const rule=getSplitRule(data,form.site);
    if(form.mode!=='default'||sku.type!=='once'||!rule?.enabled) return baseline;
    const {issues,methods,skuIds}=validateSplitRule(data,rule);
    if(issues.length||!skuIds.includes(sku.id)||!methods.includes(method)) return baseline;
    // Count down from 99 so existing A/B rules keep their original order assignments.
    let bucket=99-splitBucket(form.site,orderId);
    for(const [index,group] of rule.groups.entries()) {
      if(bucket<group.percent) {
        return {...baseline,source:'split',rule:{name:baseline.site.name+' PSP 流量分配'},
          channel:get(data.channels,group.channelId),account:get(data.accounts,group.accountId),
          splitGroup:splitGroupLabel(index),splitRevision:rule.revision};
      }
      bucket-=group.percent;
    }
    return baseline;
  }
  function routingIssues(data) {
    const issues=pairIssues(data,data.globalDefault).map(x=>'全局默认：'+x);
    data.sites.forEach(site=>{
      const r=effective(data,site.id);
      if(r.error) issues.push(site.name+'：'+r.error);
      else compatible(data,site.id,r.channel.id,r.account.id,site.template).forEach(msg=>issues.push(site.name+' · 默认面板：'+msg));
    });
    data.links.filter(l=>l.enabled&&!l.providerOnly).forEach(link=>{
      const r=effective(data,link.site,linkChoice(link));
      if(r.error) issues.push('链接「'+link.name+'」：'+r.error);
      else compatible(data,link.site,r.channel.id,r.account.id,link.template).forEach(msg=>issues.push('链接「'+link.name+'」：'+msg));
    });
    data.rules.filter(r=>r.enabled).forEach(r=>issues.push(...pairIssues(data,r,r.siteIds).map(x=>'站点配置「'+r.name+'」：'+x)));
    for(const rule of (data.splitRules||[]).filter(rule=>rule.enabled)){
      const label=(get(data.sites,rule.siteId)?.name||'站点')+' · PSP 流量分配：';
      issues.push(...validateSplitRule(data,rule).issues.map(issue=>label+issue));
    }
    return [...new Set(issues)];
  }
  function checkGlobal(data, choice) {
    const next=copy(data); next.globalDefault=copy(choice); next.globalRevision++;
    return {next,issues:routingIssues(next)};
  }
  function checkRule(data, rule) {
    const issues=[];
    if(!rule.name.trim()) issues.push('请填写配置名称');
    if(!rule.siteIds.length) issues.push('请至少选择一个适用站点');
    if(rule.siteIds.some(id=>!get(data.sites,id))) issues.push('包含无效站点');
    const c=get(data.channels,rule.channelId),a=get(data.accounts,rule.accountId);
    if(!c) issues.push('请选择 PSP');
    if(!a) issues.push('请选择收款账户');
    else if(a.channelId!==rule.channelId) issues.push('收款账户不属于所选 PSP');
    if(rule.enabled) rule.siteIds.forEach(id=>{
      const conflict=data.rules.find(r=>r.id!==rule.id&&r.enabled&&r.siteIds.includes(id));
      if(conflict) issues.push(get(data.sites,id)?.name+' 已在启用配置「'+conflict.name+'」中，请先调整该配置');
    });
    const next=copy(data), index=next.rules.findIndex(r=>r.id===rule.id);
    if(index>=0) next.rules[index]=copy(rule); else next.rules.push(copy(rule));
    if(!issues.length) issues.push(...routingIssues(next));
    return {next,issues:[...new Set(issues)]};
  }
  function dependencies(data, channelId, accountId='') {
    const match = item => item.channelId===channelId&&(!accountId||item.accountId===accountId);
    return {global:match(data.globalDefault),rules:data.rules.filter(r=>r.enabled&&match(r)),links:data.links.filter(l=>l.enabled&&l.mode==='specific'&&match(l))};
  }
  function referenceIssues(deps, label) {
    const issues=[];
    if(deps.global) issues.push(label+'是全局默认，请先更换全局默认 PSP 与账户');
    if(deps.rules.length) issues.push(label+'仍被 '+deps.rules.length+' 条启用的站点配置使用');
    if(deps.links.length) issues.push(label+'仍被 '+deps.links.length+' 条指定收款账户的在用链接使用');
    return issues;
  }
  function checkChannel(data, channel) {
    const issues=[], old=get(data.channels,channel.id);
    if(!channel.name.trim()) issues.push('请填写服务商名称');
    if(!providers.includes(channel.provider)) issues.push('请选择已支持的 PSP');
    if(old&&old.provider!==channel.provider) issues.push('已有服务商不能更换 PSP 类型');
    if(data.channels.some(c=>c.id!==channel.id&&c.provider===channel.provider)) issues.push(channel.provider+' 已存在，请在该服务商下新增账户');
    if(!channel.enabled) issues.push(...referenceIssues(dependencies(data,channel.id),'该服务商'));
    const next=copy(data), index=next.channels.findIndex(c=>c.id===channel.id);
    if(index>=0) next.channels[index]=copy(channel); else next.channels.push(copy(channel));
    if(!issues.length) issues.push(...routingIssues(next));
    return {next,issues:[...new Set(issues)]};
  }
  function checkAccount(data, account) {
    const issues=[], old=get(data.accounts,account.id),channel=get(data.channels,account.channelId);
    if(!account.name.trim()) issues.push('请填写账户名称');
    if(!account.code.trim()) issues.push('请填写示例商户号');
    if(!channel) issues.push('请选择所属 PSP');
    if(old&&(old.channelId!==account.channelId||old.code!==account.code||old.environment!==account.environment)) issues.push('已有账户的 PSP、商户号和环境不能修改，请新增账户');
    if(data.accounts.some(a=>a.id!==account.id&&a.channelId===account.channelId&&a.environment===account.environment&&a.code.toLowerCase()===account.code.toLowerCase())) issues.push('同一 PSP、同一环境下已存在此商户号');
    if(!['live','test'].includes(account.environment)) issues.push('请选择账户环境');
    if(!account.siteIds.length||account.siteIds.some(id=>!get(data.sites,id))) issues.push('请关联有效站点');
    if(!account.currencies.includes('USD')) issues.push('当前仅使用美元交易，请核对账户的美元收款能力');
    if(!account.methods.length) issues.push('请至少选择一种支付方式');
    if(!account.types.length) issues.push('账户交易能力尚未就绪，请核对已有账户配置');
    if(account.siteMethods&&Object.entries(account.siteMethods).some(([id,methods])=>!account.siteIds.includes(id)||!Array.isArray(methods)||methods.some(m=>!account.methods.includes(m)))) issues.push('本站支付方式不能超出账户能力和关联站点');
    if(!account.enabled) issues.push(...referenceIssues(dependencies(data,account.channelId,account.id),'该账户'));
    const next=copy(data), index=next.accounts.findIndex(a=>a.id===account.id);
    if(index>=0) next.accounts[index]=copy(account); else next.accounts.push(copy(account));
    if(!issues.length) issues.push(...routingIssues(next));
    return {next,issues:[...new Set(issues)]};
  }

  function panelIssues(data, panel, {allowDisabled=false}={}) {
    if(!panel || typeof panel!=='object' || Array.isArray(panel)) return ['面板商品配置无效'];
    const issues = [];
    const skus = Array.isArray(panel.skus) ? panel.skus : [];
    if (!skus.length) issues.push('请至少选择一个商品');
    else if (new Set(skus).size !== skus.length || skus.some(id => !get(data.skus,id))) {
      issues.push('请选择已有商品，每个商品只能添加一次');
    } else if (!allowDisabled) {
      for (const id of skus) {
        const sku=get(data.skus,id);
        if(!sku.enabled) issues.push(sku.name+' 已停用，请从面板移除');
      }
    }
    const recommended = panel.recommendedSku ?? '';
    if (typeof recommended !== 'string' || (recommended && !skus.includes(recommended))) {
      issues.push('请从已选商品中设置推荐商品');
    }
    return issues;
  }

  function panelDramaIssues(data, dramas, panel, allowOverlap) {
    if(!panel || !Array.isArray(panel.skus)) return [];
    const scopes = panel.dramaScopes===undefined ? {} : panel.dramaScopes;
    if(!scopes || typeof scopes!=='object' || Array.isArray(scopes)) return ['整剧商品展示范围无效'];
    const whole = panel.skus.filter(id=>get(data.skus,id)?.kind==='drama');
    const assigned = new Set();
    const issues = [];
    for(const [skuId,ids] of Object.entries(scopes)) {
      if(!whole.includes(skuId)) {
        issues.push('仅可为已选的整剧商品设置展示范围');
        continue;
      }
      const sku = get(data.skus,skuId);
      if(!Array.isArray(ids) || !ids.length || new Set(ids).size!==ids.length || ids.some(id=>!get(dramas,id))) {
        issues.push(sku.name+'：请选择适用剧目');
        continue;
      }
      for(const id of ids) {
        if(!allowOverlap && assigned.has(id)) issues.push('「'+get(dramas,id).title+'」只能使用一个专属整剧商品');
        assigned.add(id);
      }
    }
    if(!allowOverlap && whole.filter(id=>!Object.hasOwn(scopes,id)).length>1) {
      issues.push('每个面板只能有一个通用整剧商品');
    }
    return [...new Set(issues)];
  }

  function templateDramaIssues(data, draft, {allowOverlap=false}={}) {
    const dramas = templateDramas(data);
    const issues = panelDramaIssues(data,dramas,draft,allowOverlap);
    for(const key of audienceOverrides) {
      const panel = draft.audiences?.[key];
      if(panel) issues.push(...panelDramaIssues(data,dramas,panel,allowOverlap).map(issue=>panelAudienceNames[key]+'：'+issue));
    }
    return issues;
  }

  function templateIssues(data, draft, options) {
    const issues = [];
    const source = get(data.templates, draft.sourceId);
    const existing = get(data.templates, draft.id);
    const name = typeof draft.name === 'string' ? draft.name.trim() : '';
    if (draft.sourceId && (!source || source.sourceId)) {
      issues.push('请选择标准模板作为复制来源');
    }
    if (!name || name.length > 60) issues.push('请输入 1–60 个字符的模板名称');
    else if (name.toLowerCase()!==existing?.name.toLowerCase() &&
      data.templates.some(t=>t.id!==draft.id && t.name.toLowerCase()===name.toLowerCase())) {
      issues.push('已有同名模板，请修改名称');
    }
    issues.push(...panelIssues(data,draft,options));
    if (draft.audiences !== undefined) {
      const variants = draft.audiences;
      if (!variants || typeof variants !== 'object' || Array.isArray(variants)) {
        issues.push('用户面板配置无效');
      } else {
        for (const [key,panel] of Object.entries(variants)) {
          if (!audienceOverrides.includes(key)) {
            issues.push('请选择有效的面板人群');
            continue;
          }
          issues.push(...panelIssues(data,panel,options).map(issue=>panelAudienceNames[key]+'：'+issue));
        }
      }
    }
    issues.push(...templateDramaIssues(data,draft,options));
    return issues;
  }

  function checkTemplateSave(data, draft) {
    const issues = templateIssues(data, draft);
    const next = copy(data);
    const index = next.templates.findIndex(t=>t.id===draft.id);
    if (index < 0 && next.templates.length >= maxTemplates) issues.push('已达到模板演示上限');
    if (index >= 0 && (next.templates[index].sourceId||'')!==(draft.sourceId||'')) {
      issues.push('已有模板的复制来源固定');
    }
    if (issues.length) return {next,issues};
    const saved = copy(draft);
    delete saved.site;
    if (index < 0) next.templates.push(saved);
    else next.templates[index] = saved;
    if(next.paymentBook){
      for(const site of next.sites.filter(s=>s.template===draft.id&&Plans.sitePlan(next.paymentBook,s.id))){
        const checked=checkLink(next,{name:site.name,site:site.id,template:draft.id,mode:'default',enabled:true,episode:'1'});
        issues.push(...checked.issues.map(msg=>site.name+' · 默认面板：'+msg));
      }
      for(const link of next.links.filter(l=>l.enabled&&l.template===draft.id)){
        const checked=checkLink(next,{...link,episode:link.episode||'1'});
        issues.push(...checked.issues.map(msg=>'链接「'+link.name+'」：'+msg));
      }
    } else {
      issues.push(...routingIssues(next));
    }
    return {next,issues};
  }

  function checkLink(data, form, purchase=false) {
    const issues=[], site=get(data.sites,form.site),template=get(data.templates,form.template);
    if(!form.name?.trim()) issues.push('请填写链接名称');
    if(!site) issues.push('请选择站点');
    if(!template) issues.push('请选择有效的付费面板');
    if(!['default','specific'].includes(form.mode)) issues.push('请选择支付模式');
    if(form.mode==='specific'&&!form.channelId) issues.push('请选择指定 PSP');
    if(form.mode==='specific'&&!form.accountId&&!form.providerOnly) issues.push('请选择指定收款账户');
    if(!Number.isInteger(Number(form.episode))||Number(form.episode)<1||Number(form.episode)>60) issues.push('起播集应为 1–60 的整数');
    if(data.paymentBook){
      const plan=Plans.sitePlan(data.paymentBook,form.site);
      if(!plan)issues.push('本站尚未分配支付方案');
      if(plan&&template&&!purchase){
        const skuIds=templateSkuIdsForSite(data,template,form.site);
        if(!skuIds.length)issues.push('该模板在本站没有适用商品');
        for(const id of skuIds){
          const sku=get(data.skus,id);
          if(!Plans.available(data,{...form,enabled:true},sku).length)issues.push((sku?.name||'商品')+' 没有可用的正式支付方式');
        }
      }
      return {issues:[...new Set(issues)],plan};
    }
    const resolved=effective(data,form.site,linkChoice(form));
    if(resolved.error) issues.push(resolved.error);
    else if(template) issues.push(...compatible(data,form.site,resolved.channel.id,resolved.account.id,form.template));
    return {issues:[...new Set(issues)],resolved};
  }
  function snapshot(data, form, skuId, when, method, userId='', watchedDramaId='', environment='live') {
    const result=checkLink(data,form,true),sku=get(data.skus,skuId),template=get(data.templates,form.template);
    if(result.issues.length) return {issues:result.issues};
    const audience=paymentAudience(data,form.site,userId);
    const {key,panel}=templatePanel(template,audience);
    const dramas=siteDramas(data,form.site);
    const watchedDrama=watchedDramaId?get(dramas,watchedDramaId):dramas[0];
    if(!sku||!panelSkuIdsForDrama(data,panel,form.site,watchedDrama?.id).includes(skuId)) {
      return {issues:['请选择当前付费面板中的商品']};
    }
    const id='DEMO-ORDER-'+data.nextOrder;
    let r,paymentMethod=method;
    if(data.paymentBook){
      r=Plans.route(data,form,method,sku,userId,environment,id,when.slice(0,10));
      if(!r)return {issues:['此用户、商品或环境当前无法使用所选支付方式，请重新选择']};
      paymentMethod=r.paymentMethod;
    }else{
      const baseline=result.resolved,methods=methodsFor(data,form.site,baseline.account.id);
      paymentMethod=method||methods[0];
      if(!methods.includes(paymentMethod)) return {issues:['所选支付方式在本站当前账户下不可用，请重新选择']};
      r=routeNewOrder(data,form,sku,paymentMethod,id,baseline);
    }
    const drama=sku.kind==='drama'?watchedDrama:null;
    return {order:{
      id,site:r.site.name,siteId:r.site.id,paymentMethod,
      sku:sku.name,skuId:sku.id,skuCode:sku.code,amount:sku.price,currency:sku.currency,
      kind:sku.kind,type:sku.type,
      ...(sku.type==='subscription'?{renewalPrice:sku.renewalPrice}:{}),
      rights:sku.rights,benefit:copy(sku.benefit),drama:drama?.title||'',dramaId:drama?.id||'',
      provider:r.channel.provider,channelId:r.channel.id,account:r.account.name,
      accountId:r.account.id,accountCode:r.account.code,source:r.source,rule:r.rule?.name||'',
      created:when,channelRevision:r.channel.revision,accountRevision:r.account.revision,
      globalRevision:data.globalRevision,userId:data.paymentBook?userId:(audience==='unknown'?'':userId),panelAudience:key,
      ...(data.paymentBook?{planId:r.planId,planRevision:r.planRevision,environment:r.environment,methodId:r.method,isWhitelistTest:r.isWhitelistTest,testOrder:r.testOrder}:{}),
      ...(r.source==='split'?{splitGroup:r.splitGroup,splitRevision:r.splitRevision}:{})
    }};
  }
  function methodsFor(data,siteId,accountId) {
    const a=get(data.accounts,accountId);
    if(!a||!a.siteIds.includes(siteId)) return [];
    const configured=a.siteMethods&&Object.hasOwn(a.siteMethods,siteId)?a.siteMethods[siteId]:a.methods;
    return [...new Set(configured.filter(m=>a.methods.includes(m)))];
  }
  function checkSiteMethods(data,siteId,accountId,methods) {
    const a=get(data.accounts,accountId),issues=[];
    if(!get(data.sites,siteId)) issues.push('请选择有效站点');
    if(!a||!a.siteIds.includes(siteId)) issues.push('该账户未关联本站，请到全局管理中维护账户关联');
    if(!Array.isArray(methods)||methods.some(m=>!a?.methods.includes(m))) issues.push('不能启用账户能力以外的支付方式');
    const next=copy(data);
    if(!issues.length){const target=get(next.accounts,accountId);target.siteMethods={...target.siteMethods,[siteId]:[...new Set(methods)]};target.revision++;issues.push(...routingIssues(next));}
    return {next,issues:[...new Set(issues)]};
  }
  function checkSiteDefault(data,siteId,choice,when='') {
    if(!get(data.sites,siteId)) return {next:copy(data),issues:['请选择有效站点']};
    const next=copy(data),matched=next.rules.filter(r=>r.enabled&&r.siteIds.includes(siteId));
    if(matched.length>1) return {next,issues:['本站存在重复启用配置，请到全局管理中处理']};
    matched.forEach(r=>{if(r.siteIds.length>1)r.siteIds=r.siteIds.filter(id=>id!==siteId);else r.enabled=false;r.updated=when;});
    if(choice){
      const name=get(data.sites,siteId).name+' 独立收款配置',id='site-'+siteId;
      const r={id,name,siteIds:[siteId],channelId:choice.channelId,accountId:choice.accountId,enabled:true,updated:when};
      const index=next.rules.findIndex(x=>x.id===id);if(index>=0)next.rules[index]=r;else next.rules.push(r);
    }
    return {next,issues:routingIssues(next)};
  }
  function skuFields(data, draft, {restoring=false}={}) {
    const issues = [];
    const name = typeof draft.name==='string'?draft.name.trim():'';
    const validMoney = n => typeof n==='number' && n>0 &&
      Number.isSafeInteger(Math.round(n*100)) && Math.round(n*100)/100===n;
    const legacyCoinSubscription = restoring && draft.kind==='coinSubscription';
    const kind = legacyCoinSubscription?'coins':draft.kind;
    const type = kind==='drama'?'once':legacyCoinSubscription?'subscription':draft.type??'once';
    const recurring = type==='subscription';
    const enabled = draft.enabled??true;
    if (!name || name.length>60) issues.push('请填写 1–60 个字符的商品名称');
    if (!Object.hasOwn(skuTradeTypes,type)) issues.push('请选择交易类型');
    if (typeof enabled!=='boolean') issues.push('请选择启用状态');
    if (!validMoney(draft.price)) issues.push((recurring?'首购价':'销售价')+'须大于 0，最多保留两位小数');
    if (draft.originalPrice!=null && (!validMoney(draft.originalPrice)||draft.originalPrice<draft.price)) {
      issues.push('展示原价须大于或等于销售价，最多保留两位小数');
    }

    const input = draft.benefit || {};
    let benefit = {}, rights = '', requiresBonusValidity = false;
    const renewalPrice = draft.renewalPrice ?? draft.price;
    if (recurring && !validMoney(renewalPrice)) issues.push('续费价须大于 0，最多保留两位小数');
    if (kind==='coins') {
      const {base,bonus,bonusValidDays} = input;
      benefit = {base,bonus};
      if (!Number.isSafeInteger(base)||base<1||!Number.isSafeInteger(bonus)||bonus<0||!Number.isSafeInteger(base+bonus)) {
        issues.push('基础金币须为正整数，赠送金币须为非负整数');
      } else {
        rights = (base+bonus).toLocaleString('en-US')+' 金币';
      }
      if (bonus>0) {
        const previous=get(data.skus,draft.id);
        const legacy=previous?.kind==='coins' && previous.benefit.bonus===bonus && previous.benefit.bonusValidDays==null;
        requiresBonusValidity=recurring||(!restoring&&!legacy);
        if (Number.isSafeInteger(bonusValidDays)&&bonusValidDays>0) {
          benefit.bonusValidDays=bonusValidDays;
        } else if (requiresBonusValidity||bonusValidDays!=null) {
          issues.push('赠币有效期须为大于 0 的整数天数');
        }
      }
      if (recurring) {
        benefit.cycleDays=input.cycleDays;
        if (!Number.isSafeInteger(input.cycleDays)||input.cycleDays<1) issues.push('扣款周期须为大于 0 的整数天数');
        if (!issues.length) {
          rights='每期 '+base.toLocaleString('en-US')+' 基础金币'+(bonus?' + '+bonus.toLocaleString('en-US')+' 赠币（到账后 '+bonusValidDays+' 天有效）':'');
        }
      }
    } else if (kind==='membership') {
      const legacy = restoring && input.memberId==='site-vip';
      const benefitName = legacy?'全站 VIP 权益':typeof input.name==='string'?input.name.trim():'';
      const duration = legacy?1:input.duration;
      const unit = legacy?'month':input.unit;
      benefit={name:benefitName,duration,unit};
      if (!benefitName || benefitName.length>60) issues.push('请填写 1–60 个字符的会员权益名称');
      if (!Number.isSafeInteger(duration)||duration<1||!Object.hasOwn(memberUnits,unit)) {
        issues.push('请填写大于 0 的整数会员时长，并选择单位');
      } else {
        rights=benefitName+' · '+(recurring?'每期 ':'')+duration+' '+memberUnits[unit];
      }
    } else if (kind==='drama') {
      benefit={mode:'current'};
      rights='解锁当前观看剧目的全部付费集';
    } else {
      issues.push('请选择商品类型');
    }
    return {issues,requiresBonusValidity,sku:{
      id:draft.id,name,code:draft.code,price:draft.price,originalPrice:draft.originalPrice??null,
      currency:'USD',kind,type,enabled,benefit,rights,
      ...(recurring?{renewalPrice}:{}),
      updated:draft.updated||''
    }};
  }

  function skuTermsLocked(data, sku) {
    return data.templates.some(t=>templateSkuIds(t).includes(sku.id)) ||
      data.orders.some(o=>o.skuId?o.skuId===sku.id:o.skuCode?o.skuCode===sku.code:o.sku===sku.name);
  }

  function skuDisableIssues(data, skuId) {
    const activeTemplates = new Set(data.sites.map(site=>site.template));
    data.links.filter(link=>link.enabled).forEach(link=>activeTemplates.add(link.template));
    return data.templates
      .filter(template=>activeTemplates.has(template.id) && templateSkuIds(template).includes(skuId))
      .map(template=>'请先从在用模板「'+template.name+'」移除该商品');
  }

  function checkSkuSave(data, draft, when='') {
    const old=get(data.skus,draft.id);
    const {issues,sku}=skuFields(data,draft);
    const next=copy(data);
    if (draft.id && !old) issues.push('商品不存在');
    const termsChanged=old && (old.kind!==sku.kind||old.type!==sku.type||old.price!==sku.price||old.renewalPrice!==sku.renewalPrice||JSON.stringify(old.benefit)!==JSON.stringify(sku.benefit));
    if (termsChanged && skuTermsLocked(data,old)) issues.push('该商品已被模板或历史订单使用，请复制 SKU 后调整价格或权益');
    if (old?.enabled && !sku.enabled) issues.push(...skuDisableIssues(data,sku.id));
    if (!old && data.skus.length>=maxSkus) issues.push('已达到商品演示上限');
    if (issues.length) return {next,issues};
    if (old) {
      const index=next.skus.findIndex(s=>s.id===old.id);
      next.skus[index]={...sku,code:old.code,updated:when};
      if(typeof old.note==='string'&&old.note)next.skus[index].note=old.note;
    } else {
      let serial=1;
      while(get(data.skus,'sku-'+serial)) serial++;
      sku.id='sku-'+serial;
      sku.code='SKU-'+String(serial).padStart(4,'0');
      sku.updated=when;
      next.skus.unshift(sku);
    }
    return {next,issues,id:sku.id};
  }

  const api={
    seed,copy,get,providers,skuTypes,skuTradeTypes,memberUnits,maxSkus,maxTemplates,siteDramas,templateDramas,
    skuFields,skuTermsLocked,checkSkuSave,
    linkChoice,pairIssues,effective,compatible,routingIssues,checkGlobal,checkRule,dependencies,checkChannel,checkAccount,
    getSplitRule,normalizeSplitRule,splitGroupLabel,validateSplitRule,checkSplitSave,
    panelAudienceNames,templatePanel,templateSkuIds,templateSkuIdsForSite,panelSkuIdsForDrama,templateDramaIssues,templateIssues,checkTemplateSave,
    demoUsers,paymentAudience,checkLink,snapshot,methodsFor,checkSiteMethods,checkSiteDefault
  };
  if(typeof module==='object'&&module.exports) module.exports=api;
  else root.PSPModel=api;
})(typeof window==='object'?window:globalThis);
