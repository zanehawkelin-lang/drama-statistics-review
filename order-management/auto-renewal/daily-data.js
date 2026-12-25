// Synthetic demonstration data only. Each load creates a snapshot in UTC+8.
export function formatDemoTimestamp(now = new Date()) {
  return new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' ');
}
export const AS_OF = formatDemoTimestamp();
export const APPS = ['DramaVideo', 'QuikDrama', 'Prutora'];
export const PLATFORMS = ['Meta', 'TikTok', 'Snapchat', 'AppLovin', 'Google', 'Pinterest', 'NewsBreak', '自然流量', '未归因'];
export const STOP_TYPES = [
  {metric: 'voluntary', type: 'voluntary', label: '用户取消'},
  {metric: 'terminated', type: 'payment_failure', label: '支付原因终止'},
  {metric: 'platform', type: 'platform', label: '平台关闭'},
  {metric: 'unknown', type: 'unknown', label: '原因待确认'},
];

const dayOf = value => String(value || '').slice(0, 10);
const shiftDay = (day, count) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};
const demoToday = dayOf(AS_OF);
const demoYesterday = shiftDay(demoToday, -1);
export const DEFAULT_RANGE = {start: shiftDay(demoToday, -7), end: demoYesterday};
const at = (day, time) => `${day} ${time}:00`;
const uniqueAttempts = attempts => [...new Map(attempts.map(a => [a.id, a])).values()]
  .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
const reasonLabel = type => STOP_TYPES.find(item => item.type === type)?.label || '原因待确认';
const amountList = rows => {
  const cents = new Map();
  for (const row of rows) cents.set(row.currency, (cents.get(row.currency) || 0) + Math.round(row.amount * 100));
  return [...cents].map(([currency, value]) => ({currency, amount: value / 100}))
    .sort((a, b) => a.currency === b.currency ? 0 : a.currency === 'USD' ? -1 : b.currency === 'USD' ? 1 : a.currency.localeCompare(b.currency));
};

const bills = [], stops = [], periods = [], firstPayments = [];
const seededSubscriptions = new Set();
function makeBill(key, day, app, mode, extra = {}) {
  const index = APPS.indexOf(app);
  const currency = 'USD';
  const amount = mode % 2 === 0 ? 9.99 : 19.99;
  const billingId = `DEMO-BILL-${key}`;
  const subscriptionId = `DEMO-SUB-D-${key}`;
  const base = {
    id: billingId, billingId, orderId: `DEMO-RENEW-${key}`, subscriptionId, purchaseType: 'auto_renewal',
    userId: String(810001 + ((Number(key.replace(/\D/g, '').slice(-4)) || index) % 4)),
    app, product: mode % 2 === 0 ? '7天会员' : '30天会员', amount, currency,
    provider: index === 1 ? 'PayPal' : mode % 3 === 2 ? 'Waffo' : 'Airwallex', method: index === 1 ? 'PayPal' : 'Card Pay',
    cycle: 1, dueAt: at(day, '08:00'),
    entitlementEnd: at(shiftDay(day, mode % 2 === 0 ? 7 : 30), '09:00'), attempts: [], ...extra,
  };
  // Seed a separate purchase event for each demo subscription, outside the renewal feed.
  const termDays = base.product === '7天会员' ? 7 : 30;
  const purchaseKey = JSON.stringify([app,base.subscriptionId]);
  if (!seededSubscriptions.has(purchaseKey)) {
    firstPayments.push({app, subscriptionId: base.subscriptionId, paidAt: at(shiftDay(day, -termDays * base.cycle), '08:00')});
    seededSubscriptions.add(purchaseKey);
  }
  const attempt = (suffix, date, time, status, reason = '', nextAt = '') => ({
    id: `DEMO-ATT-${key}-${suffix}`, at: at(date, time), status, reason,
    amount: base.amount, currency: base.currency, nextAt,
    platform: base.platform, provider: base.provider, method: base.method,
    transactionId: `DEMO-TXN-${key}-${suffix}`,
  });
  if (mode === 0) base.attempts.push(attempt('01', day, '09:20', '成功'));
  if (mode === 1) base.attempts.push(attempt('01', day, '10:45', '成功'));
  if (mode === 2) base.attempts.push(
    attempt('01', day, '10:00', '失败', '余额不足', at(day, '14:10')),
    attempt('02', day, '14:10', '成功'),
  );
  if (mode === 3) base.attempts.push(
    attempt('01', day, '11:30', '失败', '发卡行暂时拒绝', at(shiftDay(day, 1), '09:40')),
    attempt('02', shiftDay(day, 1), '09:40', '成功'),
  );
  if (mode === 4) {
    base.attempts.push(
      attempt('01', day, '12:05', '失败', '银行卡已过期', at(day, '15:00')),
      attempt('02', day, '15:00', '失败', '银行卡已过期'),
    );
    stops.push({...base, id: `DEMO-STOP-${key}`, eventAt: at(day, '17:00'), stopType: 'payment_failure', reason: '银行卡已过期，已结束重试并停止自动续费'});
  }
  if (mode === 5) {
    base.attempts.push(
      attempt('01', day, '16:30', '失败', '余额不足', at(shiftDay(day, 2), '10:00')),
      attempt('02', shiftDay(day, 2), '10:00', '失败', '余额不足', at(shiftDay(day, 4), '09:30')),
      attempt('03', shiftDay(day, 4), '09:30', '失败', '余额不足'),
    );
    stops.push({...base, id: `DEMO-STOP-${key}`, eventAt: at(shiftDay(day, 4), '10:00'), stopType: 'payment_failure', reason: '扣款失败后重试期结束，停止自动续费'});
  }
  periods.push({app, platform: base.platform, userId: base.userId, subscriptionId: base.subscriptionId, billingId, cycle: base.cycle,
    dueAt: base.dueAt, product: base.product, provider: base.provider, amount: base.amount, currency: base.currency});
  bills.push(base);
  return base;
}

// Thirty days of deterministic examples, without implying real business performance.
for (let offset = 0; offset < 30; offset++) {
  const day = shiftDay(demoToday, offset - 29);
  APPS.forEach((app, appIndex) => {
    const count = 4 + (offset + appIndex) % 4;
    for (let n = 0; n < count; n++) {
      const platform = n < 3 ? PLATFORMS[(appIndex * 2 + n) % 3]
        : PLATFORMS[3 + (offset + appIndex * 2 + n - 3) % (PLATFORMS.length - 3)];
      makeBill(`${day.replaceAll('-', '')}-${appIndex}-${n}`, day, app, (offset + appIndex + n) % 6,
        {platform, cycle: 1 + (offset + n) % 4});
    }
    if ((offset + appIndex) % 3 === 0) {
      const key = `VOL-${day.replaceAll('-', '')}-${appIndex}`;
      firstPayments.push({app, subscriptionId: `DEMO-SUB-${key}`, paidAt: at(shiftDay(day, -18), '09:00')});
      stops.push({
        id: `DEMO-STOP-${key}`, subscriptionId: `DEMO-SUB-${key}`, userId: String(810001 + (offset % 4)),
        app, platform: PLATFORMS[offset % 3], product: '30天会员', eventAt: at(day, '13:25'), stopType: 'voluntary',
        reason: '用户主动关闭自动续费', entitlementEnd: at(shiftDay(day, 12), '09:00'),
        currency: 'USD', amount: null, attempts: [],
      });
    }
  });
}

export const FIXTURE_IDS = {
  crossDay: 'DEMO-BILL-FIX-CROSS', sameDay: 'DEMO-BILL-FIX-SAME',
  pending: 'DEMO-BILL-FIX-PENDING', terminated: 'DEMO-BILL-FIX-TERMINATED',
  voluntary: 'DEMO-SUB-FIX-VOLUNTARY',
  manual: 'DEMO-SUB-FIX-MANUAL', unknown: 'DEMO-SUB-FIX-UNKNOWN',
  service: 'DEMO-SUB-FIX-SERVICE', refund: 'DEMO-BILL-FIX-SAME',
};
const cross = makeBill('FIX-CROSS', demoYesterday, 'DramaVideo', 3, {platform: 'Meta', userId: '810001'});
const same = makeBill('FIX-SAME', demoToday, 'DramaVideo', 2, {platform: 'TikTok', userId: '810001'});
// Repeated provider notifications have the same attempt identifier and never add orders or amounts.
same.attempts.push({...same.attempts[1]});
const pending = makeBill('FIX-PENDING', demoYesterday, 'DramaVideo', 5, {platform: 'Snapchat', userId: '810002'});
const terminated = makeBill('FIX-TERMINATED', demoToday, 'DramaVideo', 4, {platform: 'Meta', userId: '810003'});
stops.push({
  id: 'DEMO-STOP-FIX-VOLUNTARY', subscriptionId: FIXTURE_IDS.voluntary, platform: 'TikTok', userId: '810004',
  app: 'DramaVideo', product: '30天会员', eventAt: at(demoToday, '09:45'), stopType: 'voluntary',
  reason: '用户主动关闭自动续费', entitlementEnd: at(shiftDay(demoToday, 13), '09:45'), currency: 'USD', amount: null, attempts: [],
});

// Confirmed closure examples. Refund amounts never reduce the gross renewal-paid metric.
stops.push(
  {
    id: 'DEMO-STOP-FIX-MANUAL', subscriptionId: FIXTURE_IDS.manual, platform: 'Meta', userId: '810002',
    app: 'DramaVideo', product: '30天会员', eventAt: at(demoYesterday, '16:20'), stopType: 'platform',
    reasonCode: 'manual_close', reason: '后台人工关闭', source: '管理后台', operator: '运营（演示）',
    entitlementEnd: at(shiftDay(demoToday, 11), '09:00'), closureStatus: 'succeeded',
  },
  {
    ...same, id: 'DEMO-STOP-FIX-REFUND', eventAt: at(demoToday, '17:35'), stopType: 'platform',
    reasonCode: 'refund_succeeded', reason: '退款成功自动关闭', source: '系统自动', operator: '',
    entitlementEnd: '', closureStatus: 'succeeded',
    refund: {id: 'DEMO-REFUND-FIX-SAME', orderId: same.orderId, subscriptionId: same.subscriptionId,
      status: 'succeeded', type: 'full', amount: same.amount, currency: same.currency, succeededAt: at(demoToday, '17:30')},
  },
  {
    id: 'DEMO-STOP-FIX-SERVICE', subscriptionId: FIXTURE_IDS.service, platform: 'AppLovin', userId: '810004',
    app: 'DramaVideo', product: '7天会员', eventAt: at(demoToday, '16:45'), stopType: 'voluntary',
    reasonCode: 'user_requested', reason: '客服按用户要求取消', source: '客服后台', operator: '客服（演示）',
    entitlementEnd: at(shiftDay(demoToday, 5), '09:00'), closureStatus: 'succeeded',
  },
  {
    id: 'DEMO-STOP-FIX-UNKNOWN', subscriptionId: FIXTURE_IDS.unknown, platform: '未归因', userId: '810003',
    app: 'QuikDrama', product: '30天会员', eventAt: at(demoToday, '17:10'), stopType: 'unknown',
    reason: '渠道已确认关闭，未提供具体原因', source: '支付渠道', operator: '',
    entitlementEnd: at(shiftDay(demoToday, 8), '09:00'), closureStatus: 'succeeded',
  },
);

// A single older charge makes the date-independent lookup directly testable.
makeBill('HISTORY-100', shiftDay(demoToday, -100), 'DramaVideo', 0, {platform: 'Meta', userId: '810100'});

// Review examples, with one persistent subscription spanning two weekly renewal periods.
const weeklyAccount = {platform: 'Meta', userId: '810020', subscriptionId: 'DEMO-SUB-WEEKLY-20', provider: 'Waffo'};
makeBill('WEEKLY-FIRST', shiftDay(demoToday, -8), 'DramaVideo', 0, {...weeklyAccount, cycle: 1});
makeBill('RETRY', demoYesterday, 'DramaVideo', 2, {...weeklyAccount, cycle: 2});

// These scheduled periods exist before a charge or an order has been created.
const plannedPeriod = {app: 'DramaVideo', platform: 'Meta', product: '7天会员', provider: 'Waffo', amount: 9.99, currency: 'USD', cycle: 1};
periods.push(
  {...plannedPeriod, subscriptionId: 'DEMO-SUB-DUE-200', userId: '810200', dueAt: at(demoToday, '00:00')},
  {...plannedPeriod, subscriptionId: 'DEMO-SUB-DUE-201', platform: 'TikTok', userId: '810201', provider: 'Airwallex', cycle: 2, dueAt: at(demoYesterday, '08:00')},
  {...plannedPeriod, subscriptionId: 'DEMO-SUB-FUTURE', userId: '810202', dueAt: at(shiftDay(demoToday, 1), '08:00')},
  {...plannedPeriod, subscriptionId: 'DEMO-SUB-CANCELLED', userId: '810203', dueAt: at(demoToday, '00:00')}
);
stops.push({...plannedPeriod, userId:'810203', subscriptionId:'DEMO-SUB-CANCELLED', id:'DEMO-STOP-CANCELLED',
  eventAt:at(demoYesterday,'19:00'), stopType:'voluntary', reason:'用户在本期应续时间前取消'});

// Only demonstrative fixtures. Missing first payments stay unknown in the model.
firstPayments.push(
  {app:'DramaVideo', subscriptionId:FIXTURE_IDS.voluntary, paidAt:at(shiftDay(demoToday,-17),'09:45')},
  {app:'DramaVideo', subscriptionId:FIXTURE_IDS.manual, paidAt:at(shiftDay(demoToday,-19),'09:00')},
  {app:'DramaVideo', subscriptionId:FIXTURE_IDS.service, paidAt:at(shiftDay(demoToday,-2),'09:00')},
  {app:'DramaVideo', subscriptionId:'DEMO-SUB-DUE-200', paidAt:at(shiftDay(demoToday,-7),'00:00')},
  {app:'DramaVideo', subscriptionId:'DEMO-SUB-DUE-201', paidAt:at(shiftDay(demoToday,-15),'08:00')},
  {app:'DramaVideo', subscriptionId:'DEMO-SUB-CANCELLED', paidAt:at(shiftDay(demoToday,-7),'00:00')}
);
export const DEMO_DATA = {bills, stops, periods, firstPayments, asOf: AS_OF};
export const cycleLabel = cycle => cycle ? (cycle === 1 ? '首次续订' : cycle === 2 ? '第二次续订' : '第 ' + cycle + ' 次续订') : '未关联账期';
export function stopCategory(row) {
  if (row.reasonCode === 'refund_succeeded') return '退款成功后关闭';
  if (row.reasonCode === 'manual_close') return '后台人工关闭';
  return reasonLabel(row.stopType);
}

export function createModel({bills:rawBills=[],stops:rawStops=[],periods:rawPeriods=[],firstPayments=[],asOf=AS_OF}={}) {
  const compound=(...parts)=>JSON.stringify(parts);
  const periodKey=row=>compound(row.app,row.subscriptionId,row.cycle);
  const billKey=row=>compound(row.app,row.billingId);
  const subKey=row=>compound(row.app,row.subscriptionId);
  const isVisible=time=>Boolean(time && time<=asOf);
  // Scope first payments by app and subscription, independently of report dates.
  const firstBySubscription=new Map();
  for(const payment of firstPayments) {
    if(!payment.app || !payment.subscriptionId || !isVisible(payment.paidAt))continue;
    const key=subKey(payment), previous=firstBySubscription.get(key);
    if(!previous || payment.paidAt<previous)firstBySubscription.set(key,payment.paidAt);
  }
  const firstTime=row=>firstBySubscription.get(subKey(row)) || '';
  const periodsByKey=new Map(rawPeriods.map(row=>[periodKey(row),row]));
  const billsById=new Map();
  for(const row of rawBills) {
    if(row.purchaseType && row.purchaseType!=='auto_renewal')continue;
    const attempts=uniqueAttempts(row.attempts || []).filter(a=>isVisible(a.at));
    const paid=attempts.find(a=>a.status==='成功');
    billsById.set(billKey(row),{...row,platform:row.platform || '未归因',attempts,
      firstPaidAt:firstTime(row),dueAt:periodsByKey.get(periodKey(row))?.dueAt || row.dueAt || '',
      renewalPaidAt:paid?.at || '',paid});
  }
  const stopsBySubscription=new Map();
  for(const stop of [...rawStops].sort((a,b)=>a.eventAt.localeCompare(b.eventAt)||a.id.localeCompare(b.id))) {
    if(!isVisible(stop.eventAt) || (stop.closureStatus && stop.closureStatus!=='succeeded'))continue;
    if(stop.reasonCode==='refund_succeeded' && (stop.refund?.status!=='succeeded' || stop.refund.subscriptionId!==stop.subscriptionId || stop.refund.succeededAt>stop.eventAt))continue;
    const key=subKey(stop);
    if(stopsBySubscription.has(key))continue;
    const linked=stop.billingId?billsById.get(billKey(stop)):null;
    const bill=linked && linked.subscriptionId===stop.subscriptionId ? linked : null;
    const stopType=STOP_TYPES.some(item=>item.type===stop.stopType)?stop.stopType:'unknown';
    stopsBySubscription.set(key,{...bill,...stop,platform:stop.platform || bill?.platform || '未归因',
      firstPaidAt:firstTime(stop),dueAt:bill?.dueAt || stop.dueAt || '',renewalPaidAt:bill?.renewalPaidAt || '',
      stopType,kind:'stopped',eventType:'stopped',outcome:'停止续费',
      status:reasonLabel(stopType),stopReason:reasonLabel(stopType),operator:stop.operator || '',nextAt:'',paidAmount:null,attempts:bill?.attempts || []});
  }
  const billsByPeriod=new Map([...billsById.values()].map(row=>[periodKey(row),row]));
  const initiatedPeriods=new Set([...billsById.values()].filter(row=>row.attempts.length || isVisible(row.initiatedAt)).map(periodKey));
  const duePeriods=[];
  for(const [key,period] of periodsByKey) {
    const stop=stopsBySubscription.get(subKey(period));
    if(!isVisible(period.dueAt) || period.activeAtDue===false || (stop && stop.eventAt<=period.dueAt))continue;
    const bill=(period.billingId && billsById.get(billKey(period))) || billsByPeriod.get(key);
    if(initiatedPeriods.has(key) || bill?.attempts.length || isVisible(bill?.initiatedAt) || isVisible(period.initiatedAt))continue;
    duePeriods.push({...period,platform:period.platform || bill?.platform || '未归因',
      firstPaidAt:firstTime(period),renewalPaidAt:'',
      id:key,orderId:bill?.orderId || period.orderId || '',kind:'due',eventType:'due',outcome:'应续未扣款',
      eventAt:period.dueAt,paidAmount:null,attempts:[],nextAt:'',reason:'截至数据更新时间尚无扣款发起记录'});
  }

  function interval(filters={},day) {
    if(!day && filters.allHistory)return {...filters,start:'',end:dayOf(asOf)};
    const start=day || filters.start || DEFAULT_RANGE.start;
    const end=day || filters.end || DEFAULT_RANGE.end;
    for(const date of [start,end]) {
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date+'T00:00:00Z'))||shiftDay(date,0)!==date)throw new RangeError('日期格式不正确');
    }
    if(start>end)throw new RangeError('开始日期不能晚于结束日期');
    return {...filters,start,end};
  }
  const inRange=(time,r)=>isVisible(time)&&(!r.start||dayOf(time)>=r.start)&&dayOf(time)<=r.end;
  const byLatest=(a,b)=>b.eventAt.localeCompare(a.eventAt)||a.app.localeCompare(b.app)||a.id.localeCompare(b.id);
  function matches(row,r) {
    if(r.app && row.app!==r.app)return false;
    if(r.platform && row.platform!==r.platform)return false;
    if(r.product && row.product!==r.product)return false;
    if(r.provider && ['due','stopped'].includes(row.kind) && (row.provider || 'unknown')!==r.provider)return false;
    if(r.cycle && (r.cycle==='3+' ? !(row.cycle>=3) : r.cycle==='unknown' ? !!row.cycle : row.cycle!==Number(r.cycle)))return false;
    const id=String(r.lookupValue ?? '').trim();
    if(!id)return true;
    if(r.lookupType==='transactionId')return !['due','stopped'].includes(row.kind) && (row.attempts || []).some(a=>a.transactionId===id && inRange(a.at,r));
    if(r.lookupType==='orderId' && row.kind==='stopped')return false;
    return String(row[r.lookupType || 'userId'] ?? '')===id;
  }
  function dueRecords(filters={},day) {
    const range=interval(filters,day);
    return duePeriods.filter(row=>matches(row,range)&&inRange(row.dueAt,range)).sort(byLatest);
  }
  function billRecord(bill,event,success,failedBeforeSuccess) {
    const last=bill.attempts.at(-1);
    const stop=stopsBySubscription.get(subKey(bill));
    const pending=!success && !stop && last?.status==='失败' && !!last.nextAt;
    const outcome=success ? (failedBeforeSuccess?'重试成功':'续订成功') : (pending?'待重试':'续订失败');
    return {...bill,id:bill.billingId,provider:event.provider || bill.provider,eventAt:event.at,eventType:event.status==='成功'?'success':'failed',kind:success?'success':'failed',
      outcome,status:outcome,retryState:success?(failedBeforeSuccess?'recovered':''):(pending?'pending':'ended'),
      reason:event.reason || '',paidAmount:success?.amount ?? null,nextAt:pending?last.nextAt:'',stopType:stop?.stopType || '',stopReason:stop?.stopReason || ''};
  }
  function recordsFor(metric,filters={},day) {
    if(metric==='due')return dueRecords(filters,day);
    const range=interval(filters,day);
    if(metric==='stopped' || STOP_TYPES.some(x=>x.metric===metric)){
      return [...stopsBySubscription.values()].filter(row=>matches(row,range)&&inRange(row.eventAt,range)&&(metric==='stopped'||STOP_TYPES.some(x=>x.metric===metric&&x.type===row.stopType))).sort(byLatest);
    }
    if(!['all','success','recovered','failed','pending'].includes(metric))throw new RangeError('不支持的指标');
    const result=[];
    for(const bill of billsById.values()){
      if(!matches(bill,range) || !bill.attempts.length)continue;
      const considered=bill.attempts.filter(a=>inRange(a.at,range)
        && (!range.provider || (a.provider || bill.provider || 'unknown')===range.provider)
        && (!range.lookupValue || range.lookupType!=='transactionId' || a.transactionId===range.lookupValue));
      if(!considered.length)continue;
      const success=bill.paid;
      const recovered=!!success && bill.attempts.some(a=>a.status==='失败' && a.at<=success.at);
      const eventSuccess=considered.find(a=>a.status==='成功');
      const eventFailed=considered.filter(a=>a.status==='失败').at(-1);
      const event=metric==='failed'||metric==='pending'?eventFailed:metric==='all'?(eventSuccess || eventFailed):eventSuccess;
      if(!event || (metric==='recovered'&&!recovered))continue;
      const row=billRecord(bill,event,success,recovered);
      if(metric==='failed')row.failuresInScope=considered.filter(a=>a.status==='失败');
      if(metric==='pending'&&row.retryState!=='pending')continue;
      result.push(row);
    }
    if(metric==='all'){
      result.push(...recordsFor('stopped',filters,day));
      if(filters.lookupValue)result.push(...dueRecords(filters,day));
    }
    return result.sort(byLatest);
  }
  const allRecords=(filters={},day)=>recordsFor('all',filters,day);
  const userHistory=userId=>String(userId ?? '').trim()?allRecords({lookupType:'userId',lookupValue:String(userId).trim(),allHistory:true}):[];
  function metricRecords(filters,day){
    return {success:recordsFor('success',filters,day),failed:recordsFor('failed',filters,day),stopped:recordsFor('stopped',filters,day)};
  }
  function aggregate({success,failed,stopped}){
    return {success:success.length,failed:failed.length,stopped:stopped.length,recovered:success.filter(row=>row.retryState==='recovered').length,
      pending:failed.filter(row=>row.retryState==='pending').length,
      ...Object.fromEntries(STOP_TYPES.map(({type,metric})=>[metric,stopped.filter(row=>row.stopType===type).length])),
      amounts:amountList(success.map(r=>({currency:r.currency,amount:r.paidAmount})))};
  }
  function summarize(filters={}){
    const range=interval(filters);
    if(!range.start)throw new RangeError('每日统计需要日期范围');
    const count=Math.round((Date.parse(range.end)-Date.parse(range.start))/86400000)+1;
    if(count>366)throw new RangeError('日期范围过长');
    const days=[], platformRows=[];
    for(let i=0;i<count;i++){
      const date=shiftDay(range.start,i);
      const records=metricRecords(range,date);
      days.push({date,...aggregate(records)});

      // Split the already deduplicated daily events, including failure-only and stop-only rows.
      const groups=new Map();
      for(const [metric,rows] of Object.entries(records)){
        for(const row of rows){
          if(!groups.has(row.platform))groups.set(row.platform,{success:[],failed:[],stopped:[]});
          groups.get(row.platform)[metric].push(row);
        }
      }
      for(const platform of new Set([...PLATFORMS,...groups.keys()])){
        if(!groups.has(platform))continue;
        // The legacy "platform" metric counts closures by the system, not ad traffic.
        const {platform:platformClosed,...counts}=aggregate(groups.get(platform));
        platformRows.push({date,platform,platformClosed,...counts});
      }
    }
    // A failed period may appear on several dates but only once in the range total.
    return {...aggregate(metricRecords(range)),days,platformRows};
  }
  return {summarize,recordsFor,allRecords,userHistory,dueRecords};
}

const defaultModel = createModel(DEMO_DATA);
export const summarize = (...args) => defaultModel.summarize(...args);
export const recordsFor = (...args) => defaultModel.recordsFor(...args);
export const allRecords = (...args) => defaultModel.allRecords(...args);
export const userHistory = (...args) => defaultModel.userHistory(...args);
export const dueRecords = (...args) => defaultModel.dueRecords(...args);
