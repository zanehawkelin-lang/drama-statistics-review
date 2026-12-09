const assert = require('node:assert/strict');
const M = require('./model.js');
let checks = 0;
function test(name, fn) { fn(); checks++; console.log('PASS ' + name); }
const pair = (channelId,accountId) => ({channelId,accountId});
const form = (mode='default',channelId='',accountId='') => ({name:'示例链接',site:'dv',template:'dv-standard',mode,channelId,accountId,episode:'1'});
const rule = (d,fields) => ({id:'new-rule',name:'新站点配置',siteIds:['dv'],channelId:'waffo',accountId:'waffo-second',enabled:true,...fields});

test('初始多账户配置无冲突',()=>assert.deepEqual(M.routingIssues(M.seed()),[]));
test('一个 PSP 下有多个独立账户',()=>assert.equal(M.seed().accounts.filter(a=>a.channelId==='waffo').length,2));
test('未覆盖站点继承全局 PSP 与主账户',()=>{const r=M.effective(M.seed(),'dv');assert.equal(r.source,'global');assert.equal(r.channel.provider,'Waffo');assert.equal(r.account.id,'waffo-main');});
test('站点覆盖整组优先于全局',()=>{const r=M.effective(M.seed(),'lumi');assert.equal(r.source,'site');assert.equal(r.account.id,'subotiz-main');});
test('链接可指定相同 PSP 下的第二账户',()=>{const r=M.effective(M.seed(),'dv',pair('waffo','waffo-second'));assert.equal(r.source,'link');assert.equal(r.account.id,'waffo-second');});
test('链接指定整组优先于站点覆盖',()=>{const d=M.seed(),r=M.effective(d,'lumi',pair('waffo','waffo-main'));assert.equal(r.source,'link');assert.equal(r.account.id,'waffo-main');});
test('只指定 PSP 不能从其他层补账户',()=>{const r=M.effective(M.seed(),'dv',pair('waffo',''));assert.ok(r.error.includes('请选择收款账户'));assert.equal(r.source,'link');assert.equal(r.account,undefined);});
test('其他 PSP 的账户不能混配',()=>{const r=M.effective(M.seed(),'dv',pair('waffo','subotiz-main'));assert.ok(r.error.includes('不属于'));});
test('同 PSP 新账户按交易能力承接商品',()=>{
  const d=M.seed(), a={...M.copy(d.accounts[0]),id:'waffo-new',name:'第三账户',code:'WAFFO-DEMO-003'};
  const out=M.checkAccount(d,a);
  assert.deepEqual(out.issues,[]);
  assert.equal(out.next.accounts.filter(account=>account.channelId==='waffo').length,3);
  assert.deepEqual(M.compatible(out.next,'dv','waffo',a.id,'dv-standard'),[]);
  assert.equal(d.accounts.length,4);
});
test('同 PSP 同环境重复商户号被拒绝',()=>{const d=M.seed(),a={...d.accounts[0],id:'duplicate'};assert.ok(M.checkAccount(d,a).issues.some(x=>x.includes('已存在此商户号')));});
test('不同 PSP 可使用相同示例商户号',()=>{const d=M.seed(),a={...d.accounts[0],id:'subotiz-other',channelId:'subotiz'};assert.deepEqual(M.checkAccount(d,a).issues,[]);});
test('已有账户身份不能被改写',()=>{const d=M.seed(),a={...d.accounts[0],code:'CHANGED'};assert.ok(M.checkAccount(d,a).issues.some(x=>x.includes('不能修改')));});
test('同 PSP 内切换全局账户仅影响继承配置',()=>{const out=M.checkGlobal(M.seed(),pair('waffo','waffo-second'));assert.deepEqual(out.issues,[]);assert.equal(M.effective(out.next,'dv').account.id,'waffo-second');assert.equal(M.effective(out.next,'lumi').account.id,'subotiz-main');assert.equal(M.effective(out.next,'dv',pair('subotiz','subotiz-main')).account.id,'subotiz-main');});
test('未授权站点不能选用第二账户',()=>{const r=M.effective(M.seed(),'lumi',pair('waffo','waffo-second'));assert.ok(r.error.includes('未授权'));assert.equal(r.account.id,'waffo-second');});
test('一次性账户不能承接包含 VIP 的全局配置',()=>{const out=M.checkGlobal(M.seed(),pair('latipay','latipay-main'));assert.ok(out.issues.some(x=>x.includes('VIP')));});
test('未选择账户不能生成推广链接',()=>assert.ok(M.checkLink(M.seed(),form('specific','waffo','')).issues.some(x=>x.includes('收款账户'))));
test('默认主账户不能直接停用',()=>{const d=M.seed(),a={...d.accounts[0],enabled:false};assert.ok(M.checkAccount(d,a).issues.some(x=>x.includes('全局默认')));});
test('显式链接使用的第二账户不能直接停用',()=>{const d=M.seed(),a={...d.accounts[1],enabled:false};assert.ok(M.checkAccount(d,a).issues.some(x=>x.includes('在用链接')));});
test('在用 PSP 整体停用会检查其账户引用',()=>{const d=M.seed(),c={...d.channels[0],enabled:false},out=M.checkChannel(d,c);assert.ok(out.issues.some(x=>x.includes('全局默认')));assert.ok(out.issues.some(x=>x.includes('在用链接')));});
test('无引用账户可停用且不影响同 PSP 其他账户',()=>{const d=M.seed();d.links.find(l=>l.id==='demo-1005').enabled=false;const out=M.checkAccount(d,{...d.accounts[1],enabled:false});assert.deepEqual(out.issues,[]);assert.equal(M.effective(out.next,'dv').account.id,'waffo-main');const r=M.effective(out.next,'dv',pair('waffo','waffo-second'));assert.ok(r.error.includes('已停用'));assert.equal(r.account.id,'waffo-second');});
test('停用站点覆盖后整组恢复全局',()=>{const d=M.seed(),out=M.checkRule(d,{...d.rules[0],enabled:false});assert.deepEqual(out.issues,[]);assert.equal(M.effective(out.next,'lumi').account.id,'waffo-main');});
test('同站点的重复启用配置被拒绝',()=>{const d=M.seed();assert.ok(M.checkRule(d,rule(d,{siteIds:['lumi'],accountId:'waffo-main'})).issues.some(x=>x.includes('QuikDrama')));});
test('一条配置可以覆盖多个站点',()=>{const d=M.seed(),out=M.checkRule(d,rule(d,{siteIds:['dv','mini']}));assert.deepEqual(out.issues,[]);assert.equal(M.effective(out.next,'mini').account.id,'waffo-second');});
test('账户交易能力变更会检查在用链接',()=>{
  const d=M.seed(), account={...d.accounts[1],types:['subscription']};
  assert.ok(M.checkAccount(d,account).issues.some(issue=>issue.includes('TideWatch · Waffo 第二账户')&&issue.includes('一次性购买')));
});
test('测试账户不能用于正式配置',()=>{const d=M.seed();d.accounts.push({...d.accounts[1],id:'waffo-test',environment:'test'});assert.ok(M.checkGlobal(d,pair('waffo','waffo-test')).issues.some(x=>x.includes('测试环境')));});
test('PSP 不重复创建，新增账户复用服务商',()=>{const d=M.seed(),c={...d.channels[0],id:'waffo-copy'};assert.ok(M.checkChannel(d,c).issues.some(x=>x.includes('新增账户')));});
test('历史订单在同 PSP 账户切换后仍固定原账户',()=>{const d=M.seed(),first=M.snapshot(d,form(),'dv-500','2026-11-03 11:00').order,out=M.checkGlobal(d,pair('waffo','waffo-second')),second=M.snapshot(out.next,form(),'dv-500','2026-11-03 11:05').order;assert.equal(first.provider,second.provider);assert.equal(first.accountId,'waffo-main');assert.equal(first.accountCode,'WAFFO-DEMO-001');assert.equal(second.accountId,'waffo-second');});
test('账户重命名不会改写历史订单快照',()=>{const d=M.seed(),first=M.snapshot(d,form(),'dv-500','2026-11-03').order,out=M.checkAccount(d,{...d.accounts[0],name:'新名称'});assert.deepEqual(out.issues,[]);assert.equal(first.account,'Waffo 主收款账户');assert.equal(M.snapshot(out.next,form(),'dv-500','2026-11-03').order.account,'新名称');});

test('用户提供的六个域名分别对应六个独立站点',()=>{const sites=M.seed().sites;assert.equal(sites.length,6);assert.equal(new Set(sites.map(s=>s.id)).size,6);assert.deepEqual(sites.map(s=>s.domain),['tide-watch.com','quikdrama.com','plotnests.com','prutora.com','dramazas.com','dramuzi.com']);});
test('各站可复用共用模板及 SKU',()=>{
  const d=M.seed();
  d.sites.forEach(site=>{
    const template=M.get(d.templates,site.template);
    assert.equal(Object.hasOwn(template,'site'),false);
    assert.ok(template.skus.every(id=>M.get(d.skus,id).enabled));
  });
  assert.ok(M.get(d.templates,'dv-standard').skus.includes('dv-500'));
  assert.ok(M.get(d.templates,'mini-coins').skus.includes('dv-500'));
  assert.ok(d.skus.every(sku=>!Object.hasOwn(sku,'site')));
  assert.deepEqual(M.compatible(d,'prutora','waffo','waffo-main','dramuzi-standard'),[]);
});

test('同一账户在不同站点可启用不同支付方式',()=>{const d=M.seed();assert.deepEqual(M.methodsFor(d,'dv','waffo-main'),['银行卡','Google Pay']);assert.deepEqual(M.methodsFor(d,'mini','waffo-main'),['银行卡']);});
test('本站支付方式变更不会修改其他站点或账户能力',()=>{const d=M.seed(),out=M.checkSiteMethods(d,'lumi','subotiz-main',['银行卡']);assert.deepEqual(out.issues,[]);assert.deepEqual(M.methodsFor(out.next,'lumi','subotiz-main'),['银行卡']);assert.deepEqual(M.methodsFor(out.next,'dv','subotiz-main'),['银行卡','Apple Pay']);assert.deepEqual(out.next.accounts[2].methods,['银行卡','Apple Pay']);assert.deepEqual(M.methodsFor(d,'lumi','subotiz-main'),['银行卡','Apple Pay']);});
test('不能为账户未授权的站点配置支付方式',()=>{const out=M.checkSiteMethods(M.seed(),'lumi','waffo-second',['银行卡']);assert.ok(out.issues.some(x=>x.includes('未关联本站')));});
test('不能启用账户能力外的支付方式',()=>{const out=M.checkSiteMethods(M.seed(),'dv','waffo-main',['Apple Pay']);assert.ok(out.issues.some(x=>x.includes('能力以外')));});
test('默认账户不能清空本站支付方式',()=>{const out=M.checkSiteMethods(M.seed(),'dv','waffo-main',[]);assert.ok(out.issues.some(x=>x.includes('未启用支付方式')));});
test('本站覆盖只改变当前站点而不改全局',()=>{const d=M.seed(),out=M.checkSiteDefault(d,'dv',pair('waffo','waffo-second'),'2026-11-03');assert.deepEqual(out.issues,[]);assert.equal(M.effective(out.next,'dv').account.id,'waffo-second');assert.equal(M.effective(out.next,'mini').account.id,'waffo-main');assert.deepEqual(out.next.globalDefault,d.globalDefault);});
test('在共享站点配置中单独修改本站保留其他站点',()=>{const d=M.seed(),shared=M.checkRule(d,{id:'shared',name:'共享',siteIds:['dv','mini'],channelId:'subotiz',accountId:'subotiz-main',enabled:true});assert.deepEqual(shared.issues,[]);const out=M.checkSiteDefault(shared.next,'dv',pair('waffo','waffo-second'));assert.deepEqual(out.issues,[]);assert.equal(M.effective(out.next,'dv').account.id,'waffo-second');assert.equal(M.effective(out.next,'mini').account.id,'subotiz-main');assert.deepEqual(out.next.rules.find(r=>r.id==='shared').siteIds,['mini']);});
test('本站恢复继承不会停用共享配置的其他站点',()=>{const d=M.seed(),shared=M.checkRule(d,{id:'shared',name:'共享',siteIds:['dv','mini'],channelId:'subotiz',accountId:'subotiz-main',enabled:true});const out=M.checkSiteDefault(shared.next,'dv',null);assert.deepEqual(out.issues,[]);assert.equal(M.effective(out.next,'dv').source,'global');assert.equal(M.effective(out.next,'mini').source,'site');});
test('下单只能使用本站实际启用的支付方式',()=>{const d=M.seed(),f={...form(),site:'mini',template:'mini-coins'};assert.ok(M.snapshot(d,f,'dv-500','2026-11-03','Google Pay').issues.some(x=>x.includes('不可用')));});
test('历史订单固定站点和支付方式',()=>{const d=M.seed(),first=M.snapshot(d,form(),'dv-500','2026-11-03','Google Pay').order,out=M.checkSiteMethods(d,'dv','waffo-main',['银行卡']);assert.deepEqual(out.issues,[]);assert.equal(first.siteId,'dv');assert.equal(first.paymentMethod,'Google Pay');assert.equal(M.snapshot(out.next,form(),'dv-500','2026-11-03').order.paymentMethod,'银行卡');});
const gift = (fields={}) => ({name:'活动金币包',kind:'coins',price:9.99,originalPrice:12.99,benefit:{base:1000,bonus:200,bonusValidDays:7},...fields});
const standardTemplate = (skus, fields={}) => M.migrateTemplateAudiences({id:'test-standard',name:'活动模板',version:'V1',sourceId:'',skus,recommendedSku:'',...fields});

test('未付费和已付费面板都需要商品',()=>{
  const d=M.seed(),draft=standardTemplate(['dv-500']);
  assert.ok(M.checkTemplateSave(d,{...draft,skus:[]}).issues.some(issue=>issue.startsWith('未付费用户')));
  assert.ok(M.checkTemplateSave(d,{...draft,audiences:{paid:{skus:[]}}}).issues.some(issue=>issue.startsWith('已付费用户')));
  assert.deepEqual(M.checkTemplateSave(d,draft).issues,[]);
});

test('旧模板按原人群配置迁移商品、推荐项和剧目范围',()=>{
  const legacy={skus:['整剧-通用'],recommendedSku:'整剧-通用',dramaScopes:{'整剧-通用':['dv-drama-1']},
    audiences:{unpaid:{skus:['dv-500'],recommendedSku:'dv-500'}}};
  const migrated=M.migrateTemplateAudiences(legacy);
  assert.deepEqual(M.templatePanel(migrated,'unpaid').panel.skus,['dv-500']);
  assert.deepEqual(M.templatePanel(migrated,'paid').panel,{
    skus:['整剧-通用'],recommendedSku:'整剧-通用',dramaScopes:{'整剧-通用':['dv-drama-1']}
  });
  assert.deepEqual(migrated.audiences,M.migrateTemplateAudiences(migrated).audiences);
  migrated.audiences.paid.skus.pop();
  assert.deepEqual(legacy.skus,['整剧-通用']);
});

test('访客和未付费用户走未付费面板，首单后切换到已付费面板',()=>{
  const draft=standardTemplate(['dv-500'],{audiences:{paid:{skus:['dv-1200']}}});
  const {next,issues}=M.checkTemplateSave(M.seed(),draft);
  assert.deepEqual(issues,[]);
  const link={...form(),template:draft.id};
  const order=(sku,uid)=>M.snapshot(next,link,sku,'2026-12-09','银行卡',uid);
  assert.equal(order('dv-500','').order.panelAudience,'unpaid');
  assert.ok(order('dv-1200','').issues.length);
  const first=order('dv-500','demo-dv-a').order;
  assert.equal(first.panelAudience,'unpaid');
  next.orders.push(first);
  assert.ok(order('dv-500','demo-dv-a').issues.length);
  assert.equal(order('dv-1200','demo-dv-a').order.panelAudience,'paid');
});

test('两个商品类型各有一次性和订阅的共用示例',()=>{
  const d=M.seed();
  const weekly=M.get(d.skus,'dv-coin-weekly');
  assert.equal(weekly.kind,'coins');
  assert.equal(weekly.type,'subscription');
  assert.equal(weekly.renewalPrice,9.99);
  assert.deepEqual(weekly.benefit,{base:500,bonus:100,bonusValidDays:7,cycleDays:7});
  assert.equal(M.get(d.skus,'dv-500').type,'once');
  assert.equal(M.get(d.skus,'vip-7d').type,'once');
  assert.equal(M.get(d.skus,'dv-vip').type,'subscription');
  assert.ok(!Object.hasOwn(d,'skuPSPs'));
  assert.ok(d.accounts.every(account=>!Object.hasOwn(account,'supports')));
});
test('金币续费价默认跟随首购价，并分别校验周期、金额和赠币有效期',()=>{
  const d=M.seed(),sample=M.get(d.skus,'dv-coin-weekly');
  const draft={...sample,id:'',renewalPrice:null,benefit:{base:500,bonus:0,cycleDays:30}};
  const saved=M.checkSkuSave(d,draft);
  assert.deepEqual(saved.issues,[]);
  assert.equal(M.get(saved.next.skus,saved.id).renewalPrice,4.99);
  for(const renewalPrice of [0,-2,9.999,NaN]){
    assert.ok(M.checkSkuSave(d,{...draft,renewalPrice}).issues.some(i=>i.includes('续费价')));
  }
  for(const cycleDays of [null,0,-1,1.5]){
    assert.ok(M.checkSkuSave(d,{...draft,benefit:{...draft.benefit,cycleDays}}).issues.some(i=>i.includes('扣款周期')));
  }
  const invalid={...sample,benefit:{...sample.benefit,bonusValidDays:null}};
  assert.ok(M.skuFields(d,invalid,{restoring:true}).issues.some(i=>i.includes('赠币有效期')));
});
test('金币订阅沿用续费收款能力，每份新购收首期价并固定当期条款',()=>{
  const d=M.seed(),sample=M.get(d.skus,'dv-coin-weekly');
  const panel=standardTemplate([sample.id]);
  const saved=M.checkTemplateSave(d,panel);
  assert.deepEqual(saved.issues,[]);
  assert.ok(M.checkSkuSave(saved.next,{...sample,renewalPrice:12.99}).issues.some(i=>i.includes('复制 SKU')));
  assert.ok(M.checkSkuSave(saved.next,{...sample,benefit:{...sample.benefit,cycleDays:10}}).issues.some(i=>i.includes('复制 SKU')));
  const link={...form(),template:panel.id};
  const unsupported={...form('specific','latipay','latipay-main'),template:panel.id};
  assert.ok(M.checkLink(saved.next,unsupported).issues.some(i=>i.includes('账户不支持自动续费')));
  for(let purchase=0;purchase<2;purchase++){
    const {order}=M.snapshot(saved.next,link,sample.id,'2026-12-08','银行卡','demo-dv-a');
    assert.equal(order.amount,4.99);
    assert.equal(order.renewalPrice,9.99);
    assert.deepEqual(order.benefit,sample.benefit);
    saved.next.orders.push(order);
    saved.next.nextOrder++;
  }
});

test('新 SKU 直接保存为商品，价格和到账权益明确', ()=>{
  const result=M.checkSkuSave(M.seed(),gift());
  assert.deepEqual(result.issues,[]);
  const saved=M.get(result.next.skus,result.id);
  assert.equal(saved.code,'SKU-0001');
  assert.equal(saved.enabled,true);
  assert.equal(saved.price,9.99);
  assert.equal(saved.originalPrice,12.99);
  assert.equal(saved.rights,'1,200 金币');
  assert.equal(saved.benefit.bonusValidDays,7);
  assert.ok(!Object.hasOwn(saved,'site'));
  assert.ok(M.checkSkuSave(result.next,gift({price:9.999})).issues.length);
  assert.ok(M.checkSkuSave(result.next,gift({originalPrice:6.99})).issues.length);
});
test('含赠币的新商品校验有效期，纯基础金币忽略有效期', ()=>{
  const d=M.seed(), draft=gift();
  for(const days of [null,0,-1,1.5]){
    const benefit={...draft.benefit,bonusValidDays:days};
    assert.ok(M.checkSkuSave(d,{...draft,benefit}).issues.some(issue=>issue.includes('赠币有效期')));
  }
  const benefit={...draft.benefit,bonus:0};
  const saved=M.checkSkuSave(d,{...draft,benefit});
  assert.deepEqual(saved.issues,[]);
  assert.deepEqual(M.get(saved.next.skus,saved.id).benefit,{base:1000,bonus:0});
});
test('旧赠币权益可读回，复制为新商品时补填有效期', ()=>{
  const d=M.seed(), sku=M.get(d.skus,'dv-500');
  sku.benefit={base:500,bonus:100};
  assert.deepEqual(M.skuFields(M.seed(),sku,{restoring:true}).issues,[]);
  assert.deepEqual(M.checkSkuSave(d,{...sku,name:'旧金币包'}).issues,[]);
  assert.ok(M.checkSkuSave(d,{...sku,id:''}).issues.some(issue=>issue.includes('赠币有效期')));
});
test('同一模板跨站使用时按各站的实际账户下单',()=>{
  const saved=M.checkSkuSave(M.seed(),gift());
  const panel=standardTemplate([saved.id]);
  const result=M.checkTemplateSave(saved.next,panel);
  assert.deepEqual(result.issues,[]);
  const sku=M.get(result.next.skus,saved.id);
  assert.ok(M.checkSkuSave(result.next,{...sku,benefit:{...sku.benefit,bonusValidDays:14}}).issues.some(issue=>issue.includes('复制 SKU')));
  for(const [site,account] of [['dv','waffo-main'],['lumi','subotiz-main']]){
    const order=M.snapshot(result.next,{...form(),site,template:panel.id},sku.id,'2026-12-08').order;
    assert.equal(order.skuId,sku.id);
    assert.equal(order.benefit.bonusValidDays,7);
    assert.equal(order.siteId,site);
    assert.equal(order.accountId,account);
  }
});

test('复制 SKU 生成新编号并保留配置',()=>{
  const d=M.seed(), old=M.get(d.skus,'dv-500');
  const copied=M.checkSkuSave(d,{...old,id:'',name:'500 金币副本'});
  assert.deepEqual(copied.issues,[]);
  const sku=M.get(copied.next.skus,copied.id);
  assert.notEqual(sku.code,old.code);
  assert.deepEqual(sku.benefit,old.benefit);
  assert.equal(sku.enabled,true);
  assert.ok(!Object.hasOwn(sku,'site'));
});

test('SKU 配置会员权益，订单使用下单站点和所购交易类型',()=>{
  let state=M.seed();
  for(const type of ['once','subscription']){
    const benefit={name:'全站 VIP 权益',duration:7,unit:'day'};
    const saved=M.checkSkuSave(state,{kind:'membership',name:'7 天会员 '+type,type,price:6.99,benefit});
    assert.deepEqual(saved.issues,[]);
    state=saved.next;
    const template=standardTemplate([saved.id],{id:'member-'+type,name:'会员 '+type});
    const selected=M.checkTemplateSave(state,template);
    assert.deepEqual(selected.issues,[]);
    state=selected.next;
    for(const site of ['mini','lumi']){
      const order=M.snapshot(state,{...form(),site,template:template.id},saved.id,'2026-12-08').order;
      assert.equal(order.siteId,site);
      assert.equal(order.type,type);
      assert.equal(order.kind,'membership');
      assert.deepEqual(order.benefit,benefit);
    }
  }
});

test('旧会员和金币订阅保留权益与扣款条款',()=>{
  const d=M.seed();
  const member=M.skuFields(d,{...M.get(d.skus,'dv-vip'),site:'dv',benefit:{memberId:'site-vip'}},{restoring:true});
  assert.deepEqual(member.issues,[]);
  assert.deepEqual(member.sku.benefit,{name:'全站 VIP 权益',duration:1,unit:'month'});
  const current=M.get(d.skus,'dv-coin-weekly');
  const legacy=M.skuFields(d,{...current,kind:'coinSubscription',site:'dv'},{restoring:true});
  assert.deepEqual(legacy.issues,[]);
  assert.deepEqual(legacy.sku,current);
});

test('共用模板在建链时校验落地站点的收款能力',()=>{
  const panel=standardTemplate(['dv-1200','dv-vip']);
  const {next,issues}=M.checkTemplateSave(M.seed(),panel);
  assert.deepEqual(issues,[]);
  const link={...form('specific','latipay','latipay-main'),template:panel.id};
  assert.ok(M.checkLink(next,link).issues.some(issue=>issue.includes('不支持自动续费')));
});
test('在用模板改商品必须兼容已有链接的收款账户', ()=>{
  const d=M.seed(),t=M.get(d.templates,'dv-coins');
  d.links.push({...form('specific','latipay','latipay-main'),id:'other-site-link',name:'PlotNests · 金币专属',site:'mini',template:t.id,enabled:true});
  assert.deepEqual(M.checkLink(d,d.links.at(-1)).issues,[]);
  const next=M.checkTemplateSave(d,{...t,skus:['dv-500','dv-vip'],recommendedSku:''});
  assert.ok(next.issues.some(x=>x.includes('TideWatch · 金币专属')));
  assert.ok(next.issues.some(x=>x.includes('PlotNests · 金币专属')));
  assert.deepEqual(t.skus,['dv-500','dv-1200']);
});
test('停用商品前需从在用面板移除，订单按原快照展示',()=>{
  const d=M.seed(), sku=M.get(d.skus,'dv-1200');
  const panel=M.get(d.templates,'dv-coins');
  const order=M.snapshot(d,{...form(),template:panel.id},sku.id,'2026-12-08').order;
  d.orders.push(order);
  assert.ok(M.checkSkuSave(d,{...sku,price:8.99}).issues.some(issue=>issue.includes('复制 SKU')));
  const disallowed=M.checkSkuSave(d,{...sku,enabled:false});
  assert.ok(disallowed.issues.some(issue=>issue.includes('在用模板')&&issue.includes('金币专属面板')));
  assert.equal(M.get(disallowed.next.skus,sku.id).enabled,true);
  const removed=M.checkTemplateSave(d,{...panel,skus:['dv-500'],audiences:{paid:{skus:['dv-500']}}});
  assert.deepEqual(removed.issues,[]);
  const disabled=M.checkSkuSave(removed.next,{...sku,enabled:false});
  assert.deepEqual(disabled.issues,[]);
  assert.equal(M.get(disabled.next.skus,sku.id).enabled,false);
  assert.deepEqual(disabled.next.orders,[order]);
  assert.ok(M.checkTemplateSave(disabled.next,standardTemplate([sku.id])).issues.some(issue=>issue.includes('已停用')));
});

test('默认和人群面板限制停用，未在用的模板可后续调整',()=>{
  const d=M.seed(), sku=M.get(d.skus,'vip-7d');
  const idle=standardTemplate([sku.id]);
  const idleSaved=M.checkTemplateSave(d,idle);
  assert.deepEqual(idleSaved.issues,[]);
  const disabled=M.checkSkuSave(idleSaved.next,{...sku,enabled:false});
  assert.deepEqual(disabled.issues,[]);
  assert.deepEqual(M.templateIssues(disabled.next,idle,{allowDisabled:true}),[]);
  assert.ok(M.checkLink(disabled.next,{...form(),template:idle.id}).issues.some(issue=>issue.includes('已停用')));
  const active=M.get(d.templates,'dv-standard');
  const updated=M.checkTemplateSave(d,{...active,audiences:{paid:{skus:[sku.id]}}});
  assert.deepEqual(updated.issues,[]);
  assert.ok(M.checkSkuSave(updated.next,{...sku,enabled:false}).issues.some(issue=>issue.includes('标准付费面板')));
});
test('按 SKU 售价下单，记录整剧、权益与实际收款账户', ()=>{
  const draft=M.checkSkuSave(M.seed(),gift({kind:'drama',name:'整剧解锁',benefit:{mode:'current'}}));
  const t=standardTemplate([draft.id]);
  const saved=M.checkTemplateSave(draft.next,t);
  const o=M.snapshot(saved.next,{...form(),template:t.id},draft.id,'2026-11-23','银行卡').order;
  assert.equal(o.skuId,draft.id);
  assert.equal(o.amount,9.99);
  assert.equal(o.drama,'The Hidden Heiress');
  assert.deepEqual(o.benefit,{mode:'current'});
  const mini=standardTemplate([draft.id],{id:'mini-drama',name:'指定剧目面板',dramaScopes:{[draft.id]:['mini-drama-2']}});
  const miniSaved=M.checkTemplateSave(saved.next,mini);
  assert.deepEqual(miniSaved.issues,[]);
  assert.deepEqual(M.panelSkuIdsForDrama(miniSaved.next,mini,'mini','mini-drama-1'),[]);
  assert.deepEqual(M.checkLink(miniSaved.next,{...form(),site:'mini',template:mini.id}).issues,[]);
  assert.ok(M.checkLink(miniSaved.next,{...form(),template:mini.id}).issues.some(issue=>issue.includes('没有适用商品')));
  const other=M.snapshot(miniSaved.next,{...form(),site:'mini',template:mini.id},draft.id,'2026-12-08','银行卡','','mini-drama-2').order;
  assert.equal(other.drama,'Before We Say Goodbye');
  assert.equal(other.siteId,'mini');
  assert.equal(o.accountId,'waffo-main');
});

const splitGroup=(channelId,accountId,percent)=>({channelId,accountId,percent});
const splitDraft=(groups,siteId='dv')=>({siteId,enabled:true,groups});
const threeGroups=()=>[splitGroup('waffo','waffo-main',60),splitGroup('subotiz','subotiz-main',30),splitGroup('latipay','latipay-main',10)];

test('站点分流校验账户、比例、站点授权及共同方式',()=>{
  const d=M.seed(),draft={...M.getSplitRule(d,'dv'),enabled:true};
  const result=M.checkSplitSave(d,draft);
  assert.deepEqual(result.issues,[]);
  assert.deepEqual(result.methods,['银行卡']);
  assert.deepEqual(result.skuIds,['dv-500','lumi-600','dv-1200','vip-7d']);
  assert.equal(result.next.splitRules.length,1);
  assert.equal(M.getSplitRule(result.next,'dv').revision,2);
  assert.deepEqual(result.next.globalDefault,d.globalDefault);
  assert.equal(M.getSplitRule(d,'dv').enabled,false);
  const [first,second]=draft.groups;
  assert.ok(M.validateSplitRule(d,splitDraft([first,{...first,percent:10}])).issues.some(s=>s.includes('不同')));
  assert.ok(M.validateSplitRule(d,splitDraft([first,{...second,percent:101}])).issues.some(s=>s.includes('0–100')));
  assert.ok(M.validateSplitRule(d,splitDraft([first,splitGroup('waffo','waffo-second',10)],'lumi')).issues.some(s=>s.includes('未授权')));
  M.get(d.accounts,'subotiz-main').siteMethods.dv=['Apple Pay'];
  assert.ok(M.validateSplitRule(d,draft).issues.some(s=>s.includes('共同启用')));
});
test('合格订单按站点和订单号稳定分配，实际命中接近配置比例',()=>{
  const d=M.seed(),saved=M.checkSplitSave(d,{...M.getSplitRule(d,'dv'),enabled:true}).next;
  const outcomes=Array.from({length:1000},(_,i)=>
    M.snapshot({...saved,nextOrder:i+1},form(),'dv-500','2026-12-07','银行卡').order);
  assert.ok(outcomes.every(o=>o.source==='split'&&o.splitRevision===2));
  const groupB=outcomes.filter(o=>o.accountId==='subotiz-main');
  assert.ok(groupB.length>70&&groupB.length<130);
  assert.equal(M.snapshot({...saved,nextOrder:100},form(),'dv-500','2026-12-07','银行卡').order.accountId,outcomes[99].accountId);
});
test('指定链接、订阅、非共同支付方式和其他站点沿用原收款关系',()=>{
  const d=M.seed(),saved=M.checkSplitSave(d,splitDraft([splitGroup('waffo','waffo-main',0),splitGroup('subotiz','subotiz-main',100)])).next;
  const snap=(f,sku,method)=>M.snapshot(saved,f,sku,'2026-12-07',method).order;
  assert.equal(snap(form('specific','waffo','waffo-second'),'dv-500','银行卡').source,'link');
  assert.equal(snap(form(),'dv-vip','银行卡').accountId,'waffo-main');
  assert.equal(snap(form(),'dv-500','Google Pay').accountId,'waffo-main');
  assert.equal(snap({...form(),site:'lumi',template:'lumi-standard'},'lumi-600','银行卡').source,'site');
  M.get(saved.accounts,'subotiz-main').types=['subscription'];
  assert.equal(snap({...form(),template:'dv-coins'},'dv-1200','银行卡').source,'global');
});
test('在用分流阻止账户停用，暂停后新订单走默认且保留旧订单账户',()=>{
  const d=M.seed();
  M.get(d.links,'demo-1004').enabled=false;
  const draft=splitDraft([splitGroup('waffo','waffo-main',0),splitGroup('latipay','latipay-main',100)]);
  const saved=M.checkSplitSave(d,draft).next;
  const order=M.snapshot(saved,form(),'dv-500','2026-12-07','银行卡').order;
  assert.equal(order.accountId,'latipay-main');
  const disabled={...M.get(saved.accounts,'latipay-main'),enabled:false};
  assert.ok(M.checkAccount(saved,disabled).issues.some(s=>s.includes('PSP 流量分配')));
  const paused=M.checkSplitSave(saved,{...draft,enabled:false}).next;
  assert.deepEqual(M.checkAccount(paused,disabled).issues,[]);
  assert.equal(M.snapshot(paused,form(),'dv-500','2026-12-07','银行卡').order.accountId,'waffo-main');
  assert.equal(order.accountId,'latipay-main');
});
test('旧双组配置保留账户、比例、版本及原来每个订单的命中结果',()=>{
  const d=M.seed();
  d.splitRules=[{siteId:'dv',enabled:true,revision:8,primary:pair('waffo','waffo-main'),secondary:pair('subotiz','subotiz-main'),secondaryPercent:35}];
  const rule=M.getSplitRule(d,'dv');
  assert.deepEqual(rule.groups,[splitGroup('waffo','waffo-main',65),splitGroup('subotiz','subotiz-main',35)]);
  const outcomes=Array.from({length:16},(_,i)=>M.snapshot({...d,nextOrder:i+1},form(),'dv-500','2026-12-08','银行卡').order);
  assert.equal(outcomes.map(o=>o.splitGroup).join(''),'ABAABAABBAABAAAB');
  assert.ok(outcomes.every(o=>o.splitRevision===8));
  const saved=M.checkSplitSave(d,d.splitRules[0]).next.splitRules[0];
  assert.deepEqual(saved,{...rule,revision:9});
});
test('任意组数检查合计、整数、重复账户和所有组的可用能力',()=>{
  const d=M.seed(),groups=threeGroups();
  const errors=entries=>M.validateSplitRule(d,splitDraft(entries)).issues.join(' ');
  assert.match(errors(groups.slice(0,1)),/至少/);
  for(const percent of [0,11])assert.match(errors([...groups.slice(0,2),{...groups[2],percent}]),/合计须为 100%/);
  assert.match(errors([...groups.slice(0,2),{...groups[2],percent:9.5}]),/整数/);
  assert.match(errors([...groups,{...groups[0],percent:0}]),/收款组 D.*不同/);
  assert.equal(errors([...groups,splitGroup('waffo','waffo-second',0)]),'');
  M.get(d.accounts,'latipay-main').siteMethods.dv=[];
  assert.match(errors(groups),/收款组 C.*未启用/);
  const e=M.seed(); M.get(e.accounts,'latipay-main').types=['subscription'];
  assert.ok(M.validateSplitRule(e,splitDraft(groups)).issues.some(i=>i.includes('一次性商品')));
  assert.deepEqual([0,25,26,39].map(M.splitGroupLabel),['A','Z','AA','AN']);
});
test('三服务商按 60/30/10 分配订单，修改或删除组后可追溯原订单',()=>{
  const d=M.seed(),groups=threeGroups(),saved=M.checkSplitSave(d,splitDraft(groups)).next;
  const counts=[0,0,0];
  const outcomes=Array.from({length:4000},(_,i)=>M.snapshot({...saved,nextOrder:i+1},form(),'dv-500','2026-12-08','银行卡').order);
  for(const o of outcomes){
    const index=groups.findIndex(g=>g.accountId===o.accountId);
    assert.ok(index>=0);
    assert.equal(o.splitGroup,M.splitGroupLabel(index));
    counts[index]++;
  }
  groups.forEach((g,i)=>assert.ok(Math.abs(counts[i]/40-g.percent)<2));
  const prior=outcomes.find(o=>o.splitGroup==='C');
  saved.orders.push(prior);
  const reduced=M.checkSplitSave(saved,splitDraft([splitGroup('waffo','waffo-main',0),splitGroup('subotiz','subotiz-main',100)])).next;
  assert.deepEqual(reduced.orders[0],prior);
  assert.equal(reduced.orders[0].accountId,'latipay-main');
  const future=M.snapshot(reduced,form(),'dv-500','2026-12-08','银行卡').order;
  assert.equal(future.accountId,'subotiz-main');assert.equal(future.splitRevision,prior.splitRevision+1);
});
test('四个账户可分别接单，新增组受在用规则保护',()=>{
  const d=M.seed(),groups=[...threeGroups(),splitGroup('waffo','waffo-second',10)];
  groups[0].percent=50;
  const saved=M.checkSplitSave(d,splitDraft(groups)).next;
  const accounts=new Set(Array.from({length:500},(_,i)=>M.snapshot({...saved,nextOrder:i+1},form(),'dv-500','2026-12-08','银行卡').order.accountId));
  assert.deepEqual(accounts,new Set(groups.map(g=>g.accountId)));
  M.get(saved.links,'demo-1004').enabled=false;
  assert.ok(M.checkAccount(saved,{...M.get(saved.accounts,'latipay-main'),enabled:false}).issues.some(i=>i.includes('PSP 流量分配')));
  assert.equal(M.snapshot(saved,form('specific','subotiz','subotiz-main'),'dv-500','2026-12-08','银行卡').order.source,'link');
  assert.equal(M.snapshot(saved,form(),'dv-vip','2026-12-08','银行卡').order.source,'global');
});
console.log(`通过 ${checks} 项业务规则检查`);
