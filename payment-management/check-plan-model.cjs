const assert=require('node:assert/strict');
const M=require('./model.js');
const P=require('./plan-model.js');
const coverage=require('./site-capabilities.js');
const today='2026-12-09';
const testerUid='QA-LIVE-1001';
const setup=()=>({...M.seed(),paymentBook:P.seed()});
const follow={site:'dv',mode:'default',template:'dv-standard',episode:'1',name:'TideWatch'};
function take(data,method='card',opts={}){
  const {link=follow,sku='dv-500',uid='',env='live',id='order-1',date=today}=opts;
  return P.route(data,link,method,M.get(data.skus,sku),uid,env,id,date);
}
let count=0;
function test(title,run){run(setup());count++;console.log('PASS '+title);}
test('六站各自使用一套方案，全部已分配规则与站点能力相容',d=>{
  assert.equal(new Set(d.paymentBook.plans.flatMap(p=>p.sites)).size,6);
  for(const s of d.sites)assert.deepEqual(P.siteIssues(d,P.sitePlan(d.paymentBook,s.id),s.id),[]);
});
test('多选站点按支付方式取共同开通的 PSP，保存时仍逐站检查',d=>{
  const limited=M.copy(coverage);
  limited.environments.live.subotiz.card=['dv'];
  limited.environments.live.paypal.paypal=['dv'];
  assert(P.useSiteCoverage(limited));
  try{
    assert.deepEqual(P.sharedProviders(d,'card',[]),[]);
    assert(P.sharedProviders(d,'card',['dv']).includes('subotiz'));
    const sites=['dv','lumi'],common=P.sharedProviders(d,'card',sites);
    assert.deepEqual(common,['waffo','latipay','antom']);
    assert.deepEqual(P.sharedProviders(d,'card',[...sites].reverse()),common);
    assert.deepEqual(P.sharedProviders(d,'paypal',sites),[]);
    const plan={...M.copy(P.sitePlan(d.paymentBook,'dv')),id:'new-group',name:'共同开通校验',sites};
    assert(P.savePlan(d,d.paymentBook,plan).issues.some(issue=>issue.includes('QuikDrama')&&issue.includes('Subotiz')));
    plan.methods.card.weights[1].provider='antom';
    assert.deepEqual(P.savePlan(d,d.paymentBook,plan).issues,[]);
  }finally{P.useSiteCoverage(coverage);}
});
test('复制方案可以先保存草稿，分配前不改变本站收款',d=>{
  const p=P.blank('新草稿');p.id='draft';const {next}=P.savePlan(d,d.paymentBook,p);
  assert.equal(P.sitePlan(next,'dv').id,'standard');assert.equal(next.plans.length,d.paymentBook.plans.length+1);
});
test('整套替换站点同时移除原站点测试授权',d=>{
  const p=P.blank('替换');p.id='replace';p.sites=['dv'];
  const {next}=P.savePlan(d,d.paymentBook,p);
  assert.equal(P.sitePlan(next,'dv').id,'replace');assert.equal(P.sitePlan(next,'lumi').id,P.sitePlan(d.paymentBook,'lumi').id);
  assert(!next.entries.some(e=>e.site==='dv'));
});
test('四种方式整套分配给六站，主账户读取接入配置，旧浏览器授权不会覆盖新范围',d=>{
  const p={...M.copy(d.paymentBook.plans[0]),id:'new-six',name:'六站新方案',sites:d.sites.map(s=>s.id)};
  p.methods.apple.provider='antom';p.methods.paypal.status='public';
  p.methods.card.weights=[{provider:'waffo',percent:60},{provider:'latipay',percent:15},{provider:'subotiz',percent:25}];
  const oldAccounts=JSON.stringify(d.accounts),result=P.savePlan(d,d.paymentBook,p);
  assert.deepEqual(result.issues,[]);d.paymentBook=result.next;
  for(const site of d.sites){
    assert.equal(P.sitePlan(d.paymentBook,site.id).name,p.name);assert.deepEqual(P.sitePlan(d.paymentBook,site.id).sites,[site.id]);
    for(const env of ['live','sandbox']){
      const link={...follow,site:site.id};
      assert.deepEqual(P.available(d,link,M.get(d.skus,'dv-500'),'',env).map(m=>m.id),['apple','google','card','paypal']);
      assert.equal(take(d,'paypal',{link,env}).channel.id,'paypal');
    }
  }
  assert.equal(JSON.stringify(d.accounts),oldAccounts);
});
test('开通范围收缩后，保存、收银台和白名单按环境与站点校验',d=>{
  const narrower=M.copy(coverage);
  narrower.environments.live.paypal.paypal=narrower.environments.live.paypal.paypal.filter(id=>id!=='mini');
  assert(P.useSiteCoverage(narrower));
  try{
    const p=M.copy(P.sitePlan(d.paymentBook,'mini'));p.methods.paypal.status='public';
    assert(P.savePlan(d,d.paymentBook,p).issues.some(s=>s.includes('PlotNests 尚未开通 PayPal 收款')));
    d.paymentBook.plans[d.paymentBook.plans.findIndex(v=>v.id===p.id)]=p;
    assert.equal(take(d,'paypal',{link:{...follow,site:'mini'}}),null);
    assert.equal(take(d,'paypal',{link:{...follow,site:'mini'},env:'sandbox'}).channel.id,'paypal');
    const v={plan:p.id,site:'mini',env:'live',method:'paypal',provider:'paypal',until:''};
    assert(P.addEntries(d,d.paymentBook,v,['user'],today,()=> 'w').issues.length);
    assert(P.addEntries(d,d.paymentBook,{...v,env:'sandbox'},['user'],today,()=> 'w').issues.length);
    const {env,...scope}=v;
    assert(P.addEntries(d,d.paymentBook,scope,['user'],today,()=> 'w').issues.length);
    assert.deepEqual(P.choices(d,'paypal','mini','live'),[]);
    assert.deepEqual(P.choices(d,'paypal','mini','sandbox'),['paypal']);
    assert.equal(P.useSiteCoverage({revision:1,environments:{}}),false);
    assert.equal(P.supports(d,'paypal','paypal','mini'),false);
  }finally{assert(P.useSiteCoverage(coverage));}
});
test('同步保留账户启停、专用通道、订阅能力及历史指定账户的原授权',d=>{
  assert.equal(P.supports(d,'waffo','card','lumi',null,'live','waffo-second'),false);
  assert.equal(P.supports(d,'waffo','apple','dv'),false);
  assert.equal(P.supports(d,'paypal','card','mini'),false);
  assert.equal(P.supports(d,'paypal','paypal','mini',M.get(d.skus,'dv-vip')),false);
  d.accounts.find(a=>a.id==='waffo-main').enabled=false;
  assert.equal(P.supports(d,'waffo','google','mini'),false);
});
test('默认只暴露工程维护的主账户',d=>{
  assert.equal(take(d,'google').account.id,'waffo-main');
  assert.equal(take(d,'apple').account.id,'subotiz-main');
  assert(!P.choices(d,'apple','dv').includes('waffo'));
});
test('三家分流按整数权重运行，固定订单命中相同 PSP',d=>{
  const r=d.paymentBook.plans[0].methods.card;r.weights=[{provider:'waffo',percent:60},{provider:'subotiz',percent:30},{provider:'antom',percent:10}];
  assert.deepEqual(P.settingsIssues(d,d.paymentBook.plans[0]),[]);
  const n={waffo:0,subotiz:0,antom:0};
  for(let i=0;i<3000;i++){const id='order-'+i,route=take(d,'card',{id});assert.equal(route.channel.id,take(d,'card',{id}).channel.id);n[route.channel.id]++;}
  for(const w of r.weights)assert(Math.abs(n[w.provider]/30-w.percent)<3);
});
test('0%暂停单家且须手动补足100%，不改变其他支付方式',d=>{
  const p=d.paymentBook.plans[0],r=p.methods.card;r.weights[1].percent=0;
  assert(P.settingsIssues(d,p).some(s=>s.includes('100%')));assert.equal(r.weights[0].percent,70);
  r.weights[0].percent=100;
  for(let i=0;i<200;i++)assert.equal(take(d,'card',{id:String(i)}).channel.id,'waffo');
  assert.equal(take(d,'apple').channel.id,'subotiz');
});
test('拒绝重复制定、非整数比例、能力不匹配及跨方式混用 PayPal',d=>{
  const p=d.paymentBook.plans[0];p.methods.card.weights=[{provider:'waffo',percent:1.5},{provider:'waffo',percent:1}];
  assert(P.settingsIssues(d,p).length>=2);
  p.methods.card.provider='paypal';assert(P.settingsIssues(d,p).some(x=>x.includes('默认 PSP')));
  p.methods.paypal.split=true;assert(P.settingsIssues(d,p).some(x=>x.includes('专用')));
});
test('暂停整个分流后使用该方式的默认 PSP',d=>{
  d.paymentBook.plans[0].methods.card.split=false;assert.equal(take(d).source,'plan');
});
test('订阅首单按支持订阅的默认 PSP，与一次性流量独立',d=>{
  assert.equal(take(d,'card',{sku:'dv-vip'}).source,'plan');assert.equal(take(d,'card',{sku:'dv-vip'}).channel.id,'waffo');
});
test('四种方式只有启用和禁用，禁用 PayPal 时名单、指定链接和普通付款均不可用',d=>{
  assert.deepEqual(Object.values(P.statuses),['启用','禁用']);
  const scope={plan:'standard',site:'dv',method:'paypal',provider:'paypal',until:''};
  assert(P.addEntries(d,d.paymentBook,scope,[testerUid],today,()=> 'blocked').issues.length);
  d.paymentBook.entries.push({...scope,id:'stale',uid:testerUid,env:'live'});
  assert.equal(take(d,'paypal'),null);
  assert.equal(take(d,'paypal',{uid:testerUid}),null);
  assert.equal(P.activeTestEntry(d.paymentBook,'dv',testerUid,today,'paypal'),undefined);
  assert.equal(take(d,'paypal',{uid:testerUid,link:{...follow,mode:'specific',channelId:'paypal',providerOnly:true}}),null);
  d.paymentBook.plans[0].methods.paypal.status='public';assert.equal(take(d,'paypal').account.id,'paypal-main');
  assert.equal(take(d,'paypal',{uid:testerUid}).source,'whitelist');
  assert.equal(take(d,'paypal',{uid:testerUid,env:'sandbox'}).source,'plan');
  assert.equal(take(d,'paypal',{uid:testerUid,sku:'dv-vip'}),null);
  assert.deepEqual(P.choices(d,'paypal'),['paypal']);
});
test('白名单仅在正式环境匹配本站 UID 和支付方式',d=>{
  assert.equal(take(d,'card',{uid:testerUid}).channel.id,'antom');
  assert.equal(take(d,'card',{uid:testerUid,env:'sandbox'}).source,'weighted');
  assert.equal(take(d,'card',{uid:testerUid,link:{...follow,site:'lumi'}}).source,'weighted');
  assert.equal(take(d,'google',{uid:testerUid}).source,'plan');
  assert.equal(take(d,'card',{uid:'visitor'}).source,'weighted');
});
test('旧沙箱授权不出现在正式名单，显式重新添加后才生效',d=>{
  const book=d.paymentBook;
  book.plans[0].name='自定义方案';
  const legacy={...book.entries[0],id:'legacy-sandbox',uid:'QA-1001',env:'sandbox'};
  book.entries.push(legacy);
  assert(P.validBook(book));assert.equal(P.liveEntries(book).length,1);
  assert(!P.activeTestEntry(book,'dv',legacy.uid,today));
  for(const env of ['sandbox','live'])assert.equal(take(d,'card',{uid:legacy.uid,env}).source,'weighted');
  assert.equal(P.addEntries(d,book,legacy,['blocked'],today,()=> 'never').next,undefined);
  const scope={site:'dv',plan:'standard',provider:'antom',method:'card',until:''};
  const result=P.addEntries(d,book,scope,[legacy.uid],today,()=> 'explicit-live');
  assert.deepEqual(result.issues,[]);d.paymentBook=result.next;
  assert.equal(P.activeTestEntry(result.next,'dv',legacy.uid,today).env,'live');
  assert.equal(take(d,'card',{uid:legacy.uid}).source,'whitelist');
  assert.equal(take(d,'card',{uid:legacy.uid,env:'sandbox'}).source,'weighted');
  assert.deepEqual(result.next.entries.find(e=>e.id===legacy.id),legacy);
  assert.equal(result.next.plans[0].name,'自定义方案');
});
test('只提供正式环境开通范围时可添加用户并按指定 PSP 测试',d=>{
  const onlyLive={revision:coverage.revision,environments:{live:M.copy(coverage.environments.live)}};
  assert(P.useSiteCoverage(onlyLive));
  try{
    const scope={site:'dv',plan:'standard',provider:'antom',method:'card',until:''};
    const result=P.addEntries(d,d.paymentBook,scope,['LIVE-ONLY'],today,()=> 'new-live');
    assert.deepEqual(result.issues,[]);d.paymentBook=result.next;
    assert.equal(take(d,'card',{uid:'LIVE-ONLY'}).account.code,'ANTOM-DEMO-001');
    assert.equal(take(d,'card',{uid:'LIVE-ONLY',env:'sandbox'}),null);
  }finally{assert(P.useSiteCoverage(coverage));}
});
test('添加正式白名单不占用公开流量，可批量去重，重复冲突整批拒绝',d=>{
  const v={plan:'standard',site:'dv',method:'card',provider:'antom',until:today};
  const emptyCatalog={...d,skus:[],templates:[],links:[]};
  let n=0;const id=()=>String(++n),result=P.addEntries(emptyCatalog,d.paymentBook,v,[' U1 ','U1','U2'],today,id);
  assert.equal(emptyCatalog.orders.length,0);
  assert.deepEqual(result.issues,[]);assert.equal(result.next.entries.length,3);d.paymentBook=result.next;
  assert.equal(take(d,'card',{uid:'U1'}).source,'whitelist');assert.equal(take(d,'card',{uid:'U1',date:'2026-12-10'}).source,'weighted');
  assert(!P.addEntries(d,result.next,v,['U2','U3'],today,id).next);
  assert.equal(take(d,'card',{uid:'other'}).source,'weighted');
});
test('指定 PSP 的新推广链接按主账户，历史指定链接仍按原账户',d=>{
  const link={...follow,mode:'specific',channelId:'waffo',providerOnly:true};
  assert.equal(take(d,'card',{link,uid:testerUid}).source,'link');
  assert.equal(take(d,'card',{link}).account.id,'waffo-main');
  assert.equal(take(d,'card',{link:M.get(d.links,'demo-1005')}).account.id,'waffo-second');
  assert.equal(take(d,'paypal',{link,uid:testerUid}),null);
});
test('测试订单保存实际环境、方式、PSP、账户、金额和方案版本',d=>{
  const o=M.snapshot(d,follow,'dv-500',today+' 12:00','card',testerUid,'','live').order;
  assert(o.testOrder&&o.isWhitelistTest);assert.equal(o.environment,'live');assert.equal(o.accountCode,'ANTOM-DEMO-001');assert.equal(o.amount,4.99);
  d.paymentBook.entries=[];d.paymentBook.plans[0].methods.card.provider='subotiz';
  assert.equal(o.channelId,'antom');assert.equal(o.planRevision,1);assert.equal(o.methodId,'card');
});
test('测试环境的成功记录不改变正式用户的付费身份',d=>{
  d.orders.push(M.snapshot(d,follow,'dv-500',today,'card','demo-dv-a','','sandbox').order);
  assert.equal(M.paymentAudience(d,'dv','demo-dv-a'),'unpaid');
  d.orders.push(M.snapshot(d,follow,'dv-500',today,'card','demo-dv-a','','live').order);
  assert.equal(M.paymentAudience(d,'dv','demo-dv-a'),'paid');
});
test('保留已有数据并把旧比例规则迁移至相应支付方式',d=>{
  assert.deepEqual(P.migrate(d,M),P.seed());d.splitRules[0].enabled=true;
  const book=P.migrate(d,M);assert.equal(book.plans.length,6);
  assert.equal(P.sitePlan(book,'dv').methods.card.weights[1].percent,10);assert.equal(P.sitePlan(book,'dv').methods.card.split,true);
  assert.equal(P.sitePlan(book,'dv').methods.google.split,false);assert(P.validBook(book));
});
test('名单开放与公开收银台分别校验，专用方式不能替代默认链接所有商品',d=>{
  assert.deepEqual(M.checkLink(d,follow).issues,[]);assert(M.checkLink(d,{...follow,mode:'specific',providerOnly:true,channelId:'paypal'}).issues.length);
  d.paymentBook.plans[0].methods.paypal.status='public';assert(P.publicProviders(d,'dv',[M.get(d.skus,'dv-500')]).includes('paypal'));
  assert(!P.publicProviders(d,'dv',[M.get(d.skus,'dv-vip')]).includes('paypal'));
});
test('旧版自建 Antom 的指定链接保留原商户，停用通道后不能收款',d=>{
  d.channels.push({id:'psp-legacy',provider:'Antom',enabled:true});
  d.accounts.push({...M.copy(d.accounts[0]),id:'acct-legacy',channelId:'psp-legacy',code:'OLD-ANTOM-01'});
  const link={...follow,mode:'specific',channelId:'psp-legacy',accountId:'acct-legacy'};
  assert.equal(take(d,'card',{link}).account.code,'OLD-ANTOM-01');
  d.channels.at(-1).enabled=false;assert.equal(take(d,'card',{link}),null);
});
test('测试 PSP 不支持订阅时不从其他 PSP 下单',d=>{
  const opts={uid:testerUid,sku:'dv-vip'};
  assert.equal(take(d,'card',opts),null);assert.equal(take(d,'google',opts).channel.id,'waffo');
});
test('新建推广链接与模板允许不同商品由不同支付方式承接',d=>{
  const p=d.paymentBook.plans[0];
  p.methods.card.split=false;
  d.accounts[0].types=['subscription'];d.accounts[2].types=['once'];
  const t=M.get(d.templates,'dv-standard');
  assert.deepEqual(P.publicProviders(d,'dv',M.templateSkuIds(t).map(id=>M.get(d.skus,id))),[]);
  assert.deepEqual(M.checkLink(d,follow).issues,[]);
  assert.deepEqual(M.checkTemplateSave(d,{...t,id:'test-combo',name:'组合'}).issues,[]);
});
test('禁用时移除对应授权，重新启用后需要重新添加 UID，历史测试单可追溯',d=>{
  d.paymentBook.plans[0].methods.paypal.status='public';
  const scope={plan:'standard',site:'dv',method:'paypal',provider:'paypal',until:''};
  d.paymentBook=P.addEntries(d,d.paymentBook,scope,[testerUid],today,()=> 'new-paypal').next;
  const order=M.snapshot(d,follow,'dv-500',today,'paypal',testerUid).order;
  const p=M.copy(d.paymentBook.plans[0]);p.methods.paypal.status='off';
  const {next}=P.savePlan(d,d.paymentBook,p);
  assert.deepEqual(next.entries.map(e=>e.id),['sample-live-card']);
  d.paymentBook=next;assert.equal(take(d,'paypal',{uid:testerUid}),null);
  p.methods.paypal.status='public';d.paymentBook=P.savePlan(d,next,p).next;
  assert.equal(take(d,'paypal',{uid:testerUid}).source,'plan');
  assert.equal(order.source,'whitelist');assert.equal(order.accountId,'paypal-main');
});
test('旧方案的仅白名单转为禁用，只移除对应的正式授权，重复读取结果一致',d=>{
  const saved={...M.copy(d.paymentBook),version:1};
  saved.plans=saved.plans.filter(p=>['standard','wallet','cards'].includes(p.id));
  const [standard,other,cards]=saved.plans;
  standard.sites=['dv','lumi'];other.sites=['dramazas','dramuzi'];cards.sites=['mini','prutora'];
  saved.plans.forEach(p=>delete p.published);
  standard.name='已有自定义名称';standard.methods.paypal.status='test';
  other.methods.paypal.status='public';
  const entry={...saved.entries[0],method:'paypal',provider:'paypal'};
  saved.entries.push({...entry,id:'retired'},{...entry,id:'other',plan:other.id,site:other.sites[0]});
  const restored=P.restoreBook(saved);
  assert.equal(standard.methods.paypal.status,'test');
  assert.equal(restored.plans[0].methods.paypal.status,'off');
  assert.equal(restored.plans[0].name,'已有自定义名称');
  assert.equal(restored.plans[0].revision,standard.revision+1);
  assert.deepEqual(P.sitePlan(restored,'dramazas'),{...other,sites:['dramazas'],published:true});
  assert.deepEqual(restored.entries.map(e=>e.id),['sample-live-card','other']);
  assert.equal(P.restoreBook(restored),restored);
  assert.equal(P.restoreBook({...saved,version:99}),null);
  assert(P.validBook(restored));d.paymentBook=restored;
  assert.equal(take(d,'paypal',{uid:testerUid}),null);
  assert.equal(take(d,'card',{uid:testerUid}).source,'whitelist');
});

test('批量保存生成独立方案，整批校验同站重名；其他站允许同名',d=>{
  const original=M.copy(d.paymentBook),incoming={...P.blank('银行卡候选'),id:'batch',sites:['dv','lumi'],published:false};
  const saved=P.savePlan(d,d.paymentBook,incoming);assert.deepEqual(saved.issues,[]);
  const rows=saved.next.plans.filter(p=>p.name===incoming.name);assert.equal(rows.length,2);assert.notEqual(rows[0].id,rows[1].id);
  assert.deepEqual(saved.next.entries,original.entries);
  const update=M.copy(rows[0]);update.methods.card.provider='latipay';
  const changed=P.savePlan(d,saved.next,update).next;assert.equal(changed.plans.find(p=>p.id===rows[1].id).methods.card.provider,'waffo');
  assert(!P.savePlan(d,changed,{...incoming,id:'duplicate',sites:['mini','dv']}).next);
  assert(!P.savePlan(d,changed,{...rows[1],sites:['mini']}).next);
  assert.deepEqual(d.paymentBook,original);
});
test('本站切换保留老方案，旧白名单失效；切回不恢复授权，原订单快照仍有效',d=>{
  const order=take(d,'card',{uid:testerUid}),before=P.sitePlan(d.paymentBook,'lumi');
  const sw=P.changePublication(d,d.paymentBook,'dv-cards','publish');assert.deepEqual(sw.issues,[]);
  assert.equal(P.sitePlan(sw.next,'dv').id,'dv-cards');assert.deepEqual(P.sitePlan(sw.next,'lumi'),before);
  assert.equal(sw.next.plans.find(p=>p.id==='standard').published,false);assert.deepEqual(sw.next.entries,[]);
  assert(!P.changePublication(d,sw.next,'dv-cards','delete').next);
  const back=P.changePublication(d,sw.next,'standard','publish').next;assert.equal(P.sitePlan(back,'dv').id,'standard');assert.deepEqual(back.entries,[]);
  const off=P.changePublication(d,back,'standard','unpublish').next;d.paymentBook=off;
  assert.equal(P.sitePlan(off,'dv'),undefined);assert.equal(take(d,'card'),null);assert.equal(order.account.code,'ANTOM-DEMO-001');
  const gone=P.changePublication(d,off,'dv-cards','delete').next;
  assert(gone.plans.find(p=>p.id==='dv-cards').deleted);assert(!P.changePublication(d,gone,'dv-cards','publish').next);
  assert(P.validBook(gone));assert(P.savePlan(d,gone,{...P.blank('银行卡方案'),id:'replacement',sites:['dv']}).next);
});
test('旧共享方案拆为单站记录，保留用户授权、草稿及既有生效关系',d=>{
  const legacy=structuredClone(d.paymentBook);legacy.version=1;
  const std={...legacy.plans[0],sites:['dv','lumi']};delete std.published;
  legacy.plans=[std,{...P.blank('原草稿'),id:'standard@lumi',sites:[],revision:2}];
  legacy.entries.push({...legacy.entries[0],id:'lumi-test',site:'lumi'});
  const upgraded=P.restoreBook(legacy);assert(P.validBook(upgraded));
  assert.equal(upgraded.plans.length,3);const lumi=P.sitePlan(upgraded,'lumi');
  assert.equal(upgraded.entries[1].plan,lumi.id);assert.notEqual(lumi.id,'standard@lumi');
  assert.equal(P.sitePlan(upgraded,'dv').id,'standard');assert(!upgraded.plans.find(p=>p.id==='standard@lumi').published);
  assert.equal(P.restoreBook(upgraded),upgraded);
});
test('启用时重验能力，拒绝不兼容方案并保持原上架方案',d=>{
  const narrowed=M.copy(coverage);narrowed.environments.live.waffo.card=['lumi'];P.useSiteCoverage(narrowed);
  try{assert(!P.changePublication(d,d.paymentBook,'dv-cards','publish').next);assert.equal(P.sitePlan(d.paymentBook,'dv').id,'standard');}
  finally{P.useSiteCoverage(coverage);}
  const plan=M.copy(d.paymentBook.plans[0]);plan.methods.card.weights=Array.from({length:6},(_,i)=>({provider:'waffo',percent:i?0:100}));
  assert(P.settingsIssues(d,plan).some(e=>e.includes('最多可配置 5 家')));
});
console.log('通过 '+count+' 项支付方案检查');
