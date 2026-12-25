import {APPS, PLATFORMS, AS_OF, DEFAULT_RANGE, summarize, recordsFor, dueRecords, cycleLabel, stopCategory} from './daily-data.js?v=7c8eed7e7f03';

const root = document.getElementById('renewal-review-root');
const icons = {
  clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  orders:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  film:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4m-4 6h4m10-6h4m-4 6h4"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
  chat:'<path d="M20 15a3 3 0 0 1-3 3H8l-5 3V6a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3z"/>',
  banner:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 17 6-5 4 3 3-5 5 6"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  export:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 10v7m0-11v1"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  down:'<path d="m5 9 7 7 7-7"/>',
  sidebar:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m7-12-3 4 3 4"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.info}</svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = value => Number(value || 0).toLocaleString('en-US');
const money = value => Number(value || 0).toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2});
const labels = {success:'续订成功订单', failed:'续订失败订单', stopped:'停止续费订阅'};
const today = AS_OF.slice(0,10);
const params = new URLSearchParams(location.search);
let filters = {...DEFAULT_RANGE, app: APPS.includes(params.get('app')) ? params.get('app') : '',
  platform: PLATFORMS.includes(params.get('platform')) ? params.get('platform') : ''};
let sort = {field:'date', direction:'desc'};
const lookupLabels={userId:'用户 ID',orderId:'续费订单号',subscriptionId:'订阅号',transactionId:'三方交易号'};
const retryLabels={pending:'待重试',recovered:'重试成功',ended:'已结束仍失败'};
let view='stats',datesPinned=false,moreOpen=false,dueQuery={},dueRows=[],duePage=1;
let summary, drawerMetric='all',drawerDay='',drawerQuery={},drawerApp='',singlePeriod='',recordQuery='',recordPage=1,lastFocus,toastTimer;
let retryFilter='',failureFilter='',stopFilter='';
function options(items,first){return '<option value="">'+esc(first)+'</option>'+Object.entries(items).map(([key,label])=>'<option value="'+esc(key)+'">'+esc(label)+'</option>').join('');}
function rangeText(query){return query.allHistory?'全部历史':query.start===query.end?query.start:query.start+' 至 '+query.end;}
function dimensionText(query){return [query.app||'全部应用',query.platform||'全部平台',query.provider==='unknown'?'服务商未记录':query.provider,query.cycle==='3+'?'第三次及以上':query.cycle==='unknown'?'未关联账期':query.cycle?cycleLabel(Number(query.cycle)):'',query.product].filter(Boolean).join(' · ');}
const pageSize = 8;
const drawer = root.querySelector('#daily-drawer');

root.querySelector('#daily-app').innerHTML = `
<header class="topbar"><div class="brand"><svg class="brand-mark" viewBox="0 0 30 30" aria-hidden="true"><path fill="#d43a9e" stroke="none" d="M7 5h9a9 9 0 0 1 0 18H4z"/><path fill="#6651e9" stroke="none" d="M11 9h6a5 5 0 0 1 0 10H8z"/><path fill="#f8faff" stroke="none" d="m13 12 6 3-7 3z"/></svg><span class="brand-divider"></span>DramaVideo Backend</div><nav class="topnav" aria-label="后台中心"><span>首页</span><span class="active">业务中心</span><span>投放中心</span></nav><span class="demo-label" title="模拟数据，演示时点 ${AS_OF}，UTC+8">演示数据 · ${today.slice(5).replace('-','/')}</span></header>
<div class="shell" id="shell"><aside class="sidebar" aria-label="业务导航"><div class="nav-item">${icon('film')}<span class="nav-label">短剧管理</span></div><div class="nav-item nav-parent">${icon('orders')}<span class="nav-label">订单管理</span>${icon('down')}</div><a class="nav-sub nav-link" href="../">订单列表</a><div class="nav-sub">订单日报</div><div class="nav-sub active" aria-current="page">自动续费</div><div class="nav-item">${icon('user')}<span class="nav-label">用户管理</span></div><div class="nav-item">${icon('chat')}<span class="nav-label">反馈管理</span></div><div class="nav-item">${icon('banner')}<span class="nav-label">Banner管理</span></div><div class="sidebar-foot"><button class="sidebar-toggle" id="collapse-sidebar" aria-label="收起或展开侧栏">${icon('sidebar')}</button><span>业务中心</span></div></aside>
<main class="main daily-main"><div class="page-heading"><div class="heading-copy"><h1>自动续费总览</h1></div></div>
<div class="report-views" role="group" aria-label="报表视图"><button type="button" data-view="stats" aria-pressed="true">续费统计</button><button type="button" data-view="due" aria-pressed="false">应续未扣款</button></div>
<form id="daily-filters" class="surface daily-filters" novalidate>
  <div class="unified-fields">
    <label class="field" for="app">所属应用<select id="app"><option value="">全部应用</option>${APPS.map(a=>`<option>${esc(a)}</option>`).join('')}</select></label>
    <label class="field" for="platform">投放平台<select id="platform"><option value="">全部平台</option>${PLATFORMS.map(p=>`<option>${esc(p)}</option>`).join('')}</select></label>
    <div class="field lookup-field"><label for="lookup-value">编号查询</label><div class="identifier-input"><select id="lookup-type" aria-label="编号类型">${Object.entries(lookupLabels).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select><input type="search" id="lookup-value" placeholder="输入完整用户 ID" autocomplete="off"></div></div>
    <div class="field date-field"><div class="date-label"><span id="date-label">发生日期</span><small>UTC+8</small><button type="button" class="text-button" id="use-all-dates" hidden>改为全部历史</button></div>
      <div id="specific-dates" class="date-range"><input type="date" id="start" aria-label="开始日期" max="${today}"><span>至</span><input type="date" id="end" aria-label="结束日期" max="${today}"></div>
      <div id="all-dates" class="open-range" hidden><span>全部历史</span><button class="text-button" type="button" id="use-specific-dates">指定日期</button></div></div>
    <div class="unified-actions"><button type="button" class="text-button" id="more-filters" aria-expanded="false" aria-controls="extra-filters">更多筛选</button><button class="btn" type="button" id="reset-filters">重置</button><button class="btn primary" type="submit">${icon('search')}查询</button></div>
  </div>
  <div id="extra-filters" class="extra-filters" hidden><label class="field">支付服务商<select id="provider">${options({Airwallex:'Airwallex',Waffo:'Waffo',PayPal:'PayPal',unknown:'未记录／未分配'},'全部服务商')}</select></label>
    <label class="field">续订期次<select id="cycle">${options({'1':'首次续订','2':'第二次续订','3+':'第三次及以上',unknown:'未关联账期'},'全部期次')}</select></label>
    <label class="field">订阅商品<select id="product">${options({'7天会员':'7天会员','30天会员':'30天会员'},'全部商品')}</select></label>
  </div><p id="filter-error" class="filter-error" role="alert"></p>
</form>
<section class="daily-summary" aria-label="续费统计"><div class="metrics-grid" id="metrics" aria-live="polite"></div></section>
<section class="surface daily-results" aria-labelledby="daily-heading"><div class="daily-result-toolbar"><div><h2 id="daily-heading">每日统计<span class="result-count" id="day-count"></span></h2><p id="stats-scope"></p></div><button type="button" class="btn" id="export">${icon('export')}导出统计</button></div><div class="daily-table-scroll" role="region" aria-label="每日续费统计，可横向滚动" tabindex="0"><table class="daily-table"><thead><tr><th data-column="date">${sortButton('date','日期')}</th><th scope="col" class="platform-cell">投放平台</th><th data-column="success">${sortButton('success','续订成功')}</th><th data-column="failed">${sortButton('failed','续订失败')}</th><th data-column="stopped">${sortButton('stopped','停止续费')}</th><th>续订实付金额</th><th>操作</th></tr></thead><tbody id="daily-rows"></tbody></table></div></section>
<section class="surface due-results" id="due-results" hidden aria-labelledby="due-heading">
  <div class="daily-result-toolbar"><div><h2 id="due-heading">应续未扣款<span class="result-count" id="due-count"></span></h2><p id="due-scope"></p></div><button type="button" class="btn" id="export-due">${icon('export')}导出明细</button></div>
  <p class="due-definition">按应续时间查询。仅展示应续时订阅有效、截至 ${AS_OF}（UTC+8）仍未发起扣款的账期。</p>
  <div class="due-table-wrap"><table class="due-table"><thead><tr><th>应续时间</th><th>用户 ID / 订阅号</th><th>所属应用 / 商品</th><th>投放平台</th><th>续订期次</th><th>计划服务商</th><th>操作</th></tr></thead><tbody id="due-rows"></tbody></table></div><div class="drawer-pager" id="due-pager" hidden></div>
</section></main></div><div id="statistics-tooltip" class="statistics-tooltip" role="tooltip" hidden></div>`;

function sortButton(field, label) { return `<button type="button" class="daily-sort" data-sort="${field}">${label}<span class="sort-glyph">${icon('down')}</span></button>`; }
function nextDay(day) { const value=new Date(day+'T00:00:00Z');value.setUTCDate(value.getUTCDate()+1);return value.toISOString().slice(0,10); }
function statisticsStatus(day) { return day===today?'<span class="today-label" tabindex="0" data-statistics-tooltip aria-describedby="statistics-tooltip">统计中</span>':''; }
let statisticsTipTimer;
function hideStatisticsTip() { clearTimeout(statisticsTipTimer);root.querySelector('#statistics-tooltip').hidden=true; }
function showStatisticsTip(trigger) {
  if(drawer.open)return;
  clearTimeout(statisticsTipTimer);
  const tip=root.querySelector('#statistics-tooltip');
  tip.innerHTML=`<strong>当天数据尚未完整</strong><p>统计开始：<span class="tooltip-time">${today} 00:00</span><br>统计截止：<span class="tooltip-time">${nextDay(today)} 00:00</span>（不含）</p><p>模拟数据截至：<span class="tooltip-time">${AS_OF}</span><br>以上时间均为 UTC+8。</p><p>仅展示截至更新时间已发生的数据；历史日期按完整自然日展示。</p>`;
  tip.hidden=false;
  const rect=trigger.getBoundingClientRect();
  tip.style.left=Math.max(12,Math.min(rect.left,window.innerWidth-tip.offsetWidth-12))+'px';
  tip.style.top=Math.max(12,rect.bottom+8+tip.offsetHeight>window.innerHeight-12?rect.top-tip.offsetHeight-8:rect.bottom+8)+'px';
}
function scheduleStatisticsTipHide() { clearTimeout(statisticsTipTimer);statisticsTipTimer=setTimeout(hideStatisticsTip,120); }
function countButton(metric, value, row) {
  const context = row ? row.date+' '+row.platform+' ' : '';
  return `<button class="count-link" data-metric="${metric}" aria-label="查看${esc(context)}${labels[metric]} ${num(value)}${metric==='stopped'?'条':'笔'}明细" ${value?'':'disabled'}>${num(value)}</button>`;
}
function statisticsRow(row, index, rows) {
  const {date, platform, success, failed, stopped, amounts} = row;
  const boundary = sort.field==='date' && index>0 && rows[index-1].date!==date;
  const context = esc(date+' '+platform);
  return `<tr data-day="${date}" data-platform="${esc(platform)}" class="${boundary?'next-date':''}">
    <td><span class="daily-date">${date}</span>${statisticsStatus(date)}</td>
    <td class="platform-cell">${esc(platform)}</td>
    <td>${countButton('success',success,row)}</td>
    <td>${countButton('failed',failed,row)}</td>
    <td>${countButton('stopped',stopped,row)}${stopped ? `<span class="cell-note"><button type="button" class="text-button stop-day-details" data-metric="stopped" aria-label="查看${context}的停止原因">查看原因</button></span>` : ''}</td>
    <td>${amountsMarkup(amounts,true)}</td>
    <td><button type="button" class="text-button primary" data-metric="success" aria-label="查看${context}的续费明细">查看明细</button></td>
  </tr>`;
}
function amountsMarkup(amounts, compact=false) { return amounts?.length ? amounts.map(a=>`<span class="${compact?'daily-amount':'metric-money'}"><strong>${money(a.amount)}</strong><span>${esc(a.currency)}</span></span>`).join('') : `<span class="${compact?'daily-amount':'metric-money'}"><strong>0.00</strong><span>USD</span></span>`; }
function render() {
  hideStatisticsTip();
  summary = summarize(filters);
  root.querySelector('#metrics').innerHTML = `
    <article class="metric-card"><h3>续订成功订单数</h3><div class="metric-number">${countButton('success',summary.success)}<span>笔</span></div></article>
    <article class="metric-card"><h3>续订失败订单数</h3><div class="metric-number">${countButton('failed',summary.failed)}<span>笔</span></div></article>
    <article class="metric-card"><h3>停止续费订阅数</h3><div class="metric-number">${countButton('stopped',summary.stopped)}<span>条</span></div></article>
    <article class="metric-card metric-amount"><h3>续订实付金额</h3><div class="metric-money-list">${amountsMarkup(summary.amounts)}</div></article>`;
  root.querySelector('#stats-scope').textContent=rangeText(filters)+' · '+dimensionText(filters);
  const rows = sortedRows(summary.platformRows);
  const dayCount = new Set(rows.map(row=>row.date)).size;
  root.querySelector('#day-count').textContent = `共 ${dayCount} 天 · ${num(rows.length)} 行`;
  root.querySelector('#daily-rows').innerHTML = rows.length ? rows.map(statisticsRow).join('') :
    '<tr><td colspan="7"><div class="daily-empty"><strong>暂无符合条件的统计</strong><p>可调整应用、投放平台或日期范围后查询。</p><button class="btn" data-reset>重置筛选</button></div></td></tr>';
  root.querySelector('.daily-table-scroll').scrollTop = 0;
  root.querySelectorAll('[data-column]').forEach(th=> { const active=th.dataset.column===sort.field; th.setAttribute('aria-sort',active?(sort.direction==='asc'?'ascending':'descending'):'none'); th.querySelector('button').dataset.direction=active?sort.direction:''; });
  root.querySelector('#export').disabled = !rows.length;
}
const $=selector=>root.querySelector(selector);
  const defaultDates=()=>view==='due'?{start:today,end:today}:DEFAULT_RANGE;
  const readDimensions=()=>({app:$('#app').value,platform:$('#platform').value,provider:$('#provider').value,cycle:$('#cycle').value,product:$('#product').value});
  function syncDates(dates){$('#start').value=dates.start;$('#end').value=dates.end;}
  function updateForm(){
    const hasId=!!$('#lookup-value').value.trim();
    const all=hasId&&!datesPinned;
    $('#lookup-value').placeholder='输入完整'+lookupLabels[$('#lookup-type').value];
    $('#date-label').textContent=view==='due'?'应续日期':'发生日期';
    $('#specific-dates').hidden=all;$('#all-dates').hidden=!all;$('#use-all-dates').hidden=!hasId||all;
    $('#extra-filters').hidden=!moreOpen;
    const count=[$('#provider'),$('#cycle'),$('#product')].filter(el=>el.value).length;
    $('#more-filters').textContent='更多筛选'+(count?' ('+count+')':'');
    $('#more-filters').setAttribute('aria-expanded',String(moreOpen));
  }
  function applyFilters({openLookup=true}={}){
    const lookupValue=$('#lookup-value').value.trim();
    const query={...readDimensions(),lookupType:$('#lookup-type').value,lookupValue,allHistory:!!lookupValue&&!datesPinned,start:$('#start').value,end:$('#end').value};
    const span=Math.round((Date.parse(query.end)-Date.parse(query.start))/86400000)+1;
    let error='';
    if(!query.allHistory){
      if(!query.start||!query.end||!Number.isFinite(span))error='请选择完整的开始日期和结束日期。';
      else if(span<1)error='开始日期不能晚于结束日期。';
      else if(query.end>today)error='结束日期不能晚于今天。';
      else if(view==='stats'&&!lookupValue&&span>90)error='按日统计单次最多查询 90 天。';
    }
    $('#filter-error').textContent=error;
    if(error)return;
    if(view==='due'){dueQuery=query;duePage=1;dueRows=dueRecords(query);renderDue();return;}
    const overviewDates=(!query.allHistory&&span<=90)?{start:query.start,end:query.end}:{start:filters.start,end:filters.end};
    filters={...readDimensions(),...overviewDates};
    render();
    if(lookupValue&&openLookup)openRecords('all','',query);
  }
  function reset(){
    $('#daily-filters').reset();datesPinned=false;moreOpen=false;sort={field:'date',direction:'desc'};
    syncDates(defaultDates());updateForm();applyFilters();
  }
  function switchView(next){
    if(view===next)return;
    view=next;
    root.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
    $('.daily-summary').hidden=view!=='stats';$('.daily-results').hidden=view!=='stats';$('#due-results').hidden=view!=='due';
    if(!datesPinned)syncDates(defaultDates());
    updateForm();applyFilters();
  }
  const filterLabels={all:'全部',success:'成功',failed:'失败',stopped:'停止续费',due:'应续未扣款'};
  function renderDue(){
    $('#due-count').textContent=`共 ${num(dueRows.length)} 个账期`;
    $('#due-scope').textContent=[rangeText(dueQuery),dimensionText(dueQuery),dueQuery.lookupValue?lookupLabels[dueQuery.lookupType]+' '+dueQuery.lookupValue:''].filter(Boolean).join(' · ');
    const pages=Math.max(1,Math.ceil(dueRows.length/pageSize));
    duePage=Math.max(1,Math.min(duePage,pages));
    const start=(duePage-1)*pageSize;
    $('#due-rows').innerHTML=dueRows.length?dueRows.slice(start,start+pageSize).map((r,i)=>`<tr>
      <td><time>${esc(r.dueAt)}</time></td><td>${esc(r.userId)}<small>${esc(r.subscriptionId)}</small></td><td>${esc(r.app)}<small>${esc(r.product)}</small></td><td>${esc(r.platform)}</td>
      <td>${esc(cycleLabel(r.cycle))}</td><td>${esc(r.provider || '未分配')}</td><td><button type="button" class="text-button primary" data-due-detail="${start+i}">查看明细</button></td></tr>`).join(''):
      `<tr><td colspan="7" class="daily-empty"><strong>暂无符合条件的应续未扣款账期</strong><p>${dueQuery.lookupValue&&dueQuery.lookupType==='transactionId'?'未发起扣款的账期没有三方交易号，可改查用户 ID 或订阅号。':'可调整投放平台、编号或应续日期。'}</p></td></tr>`;
    $('#export-due').disabled=!dueRows.length;
    $('#due-pager').hidden=pages<=1;$('#due-pager').innerHTML=pagerMarkup(duePage,pages,'due-page');
  }
  function pagerMarkup(page,pages,action){return `<button class="btn" type="button" data-${action}="-1" ${page===1?'disabled':''}>上一页</button><span>第 ${page} / ${pages} 页</span><button class="btn" type="button" data-${action}="1" ${page===pages?'disabled':''}>下一页</button>`;}
  function baseRecords(){
    const rows=recordsFor(drawerMetric,drawerQuery,drawerDay||undefined);
    return rows.filter(r=>(!singlePeriod||r.id===singlePeriod)&&(!drawerApp||r.app===drawerApp));
  }
  function filterRecords(records){
    const query=recordQuery.trim().toLowerCase();
    if(drawerMetric==='failed'&&failureFilter){
      records=records.flatMap(r=>{
        const matched=r.failuresInScope.filter(a=>(a.reason||'未提供失败原因')===failureFilter).at(-1);
        return matched?[{...r,eventAt:matched.at,reason:matched.reason,provider:matched.provider||r.provider}]:[];
      }).sort((a,b)=>b.eventAt.localeCompare(a.eventAt)||a.id.localeCompare(b.id));
    }
    return records.filter(r=>{
      if(drawerMetric==='failed' && retryFilter && r.retryState!==retryFilter)return false;
      if(drawerMetric==='stopped' && stopFilter && stopCategory(r)!==stopFilter)return false;
      return !query || [r.userId,r.subscriptionId,r.orderId,r.billingId,...r.attempts.map(a=>a.transactionId)].some(v=>String(v??'').toLowerCase().includes(query));
    });
  }
  function currentRecords(){return filterRecords(baseRecords());}
  function recordReason(r,kind){
    if(kind==='stopped')return r.reason||r.stopReason||'未提供具体原因';
    if(r.eventType==='due')return r.reason;
    if(r.eventType==='failed')return r.reason||'未提供失败原因';
    return r.outcome;
  }
  function scopeTitle(){
    const label=drawerQuery.lookupValue?lookupLabels[drawerQuery.lookupType]+' '+drawerQuery.lookupValue+' · ':'';
    return label+(drawerDay || rangeText(drawerQuery));
  }
function stopFactsMarkup(r) {
  const facts = [
    ...(!hasPeriod(r) ? [['首购支付时间', r.firstPaidAt]] : []),
    ['具体原因', recordReason(r, 'stopped')],
    ['操作人', r.operator || '—'],
  ];
  if(!r.refund) facts.push(['会员权益到期',r.entitlementEnd||'—']);
  if(r.refund) facts.push(['退款订单',r.refund.orderId],['退款类型',r.refund.type==='partial'?'部分退款':'全额退款'],['退款金额',money(r.refund.amount)+' '+r.refund.currency],['退款成功时间',r.refund.succeededAt]);
  return facts.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value||'—')}</dd></div>`).join('');
}
function attemptsMarkup(r) {
    const entries = r.attempts || [];
    if (!entries.length) return '';
    const matched=drawerQuery.lookupType==='transactionId'?drawerQuery.lookupValue:'';
    const items = entries.map((a,index)=>`<li class="attempt-item ${matched && matched===a.transactionId?'matched-attempt':''}">
      <span class="attempt-index">${index + 1}</span><div class="attempt-copy">
        <div><strong class="${a.status === '成功' ? 'attempt-success' : 'attempt-failed'}">${esc(a.status === '成功' ? '扣款成功' : '扣款失败')}</strong><time>${esc(a.at)}</time></div>
        <p>${esc(a.reason || (a.status === '成功' ? '已支付' : '未提供原因'))} · ${money(a.amount)} ${esc(a.currency || r.currency)}${a.provider?' · '+esc(a.provider):''}</p>
        ${a.transactionId ? `<small>三方交易号 ${esc(a.transactionId)}${matched===a.transactionId?' · 本次查询命中':''}</small>` : ''}
      </div></li>`).join('');
    return `<details class="attempts" ${matched?'open':''}><summary><span>${icon('clock')}扣款明细 <b>${entries.length} 次</b></span>${icon('down')}</summary>
      <ol class="attempt-list">${items}</ol>${r.nextAt ? `<p class="retry-next">下次计划重试 ${esc(r.nextAt)}</p>` : ''}
    </details>`;
  }
function hasPeriod(r) {
  return r.eventType!=='stopped' || Boolean(r.billingId || r.dueAt);
}
function paymentTimes(r) {
  if(!hasPeriod(r))return '';
  const fields=[
    ['首购支付时间',r.firstPaidAt],
    ['应续时间',r.dueAt],
    ['续费支付时间',r.renewalPaidAt]
  ];
  return `<dl class="payment-times" aria-label="订阅与续费时间（UTC+8）">${fields.map(([label,value])=>
    `<div><dt>${label}</dt><dd>${value ? `<time datetime="${esc(value.replace(' ','T'))}+08:00">${esc(value)}</time>` : '—'}</dd></div>`
  ).join('')}</dl>`;
}
function recordMarkup(r){
    const stop=r.eventType==='stopped',due=r.eventType==='due',paid=r.eventType==='success';
    const eventLabel=stop?'停止时间':r.eventType==='failed'?'失败时间':'';
    const price=paid?(r.paidAmount??r.amount):r.amount;
    const scope=[r.app,'投放平台 '+r.platform,'用户 ID '+r.userId,cycleLabel(r.cycle),(due?'计划服务商 ':'')+(r.provider || (due?'未分配':'服务商未记录'))];
    return `<article class="record-card" data-record-id="${esc(r.id)}">
      ${eventLabel ? `<div class="record-time"><span>${eventLabel}</span><time>${esc(r.eventAt)}</time></div>` : ''}
      <div class="record-heading"><div class="record-title"><span class="status-pill ${r.outcome==='待重试'||due?'pending':esc(r.kind)}">${esc(r.outcome)}</span><strong>${esc(r.product)}</strong></div>
        ${stop||price==null?'':`<span class="record-price"><small>${due?'应续':paid?'实付':'请求'}</small> ${money(price)} <small>${esc(r.currency)}</small></span>`}</div>
      <div class="record-identity">${scope.map(v=>`<span>${esc(v)}</span>`).join('')}</div>
      <div class="record-identifiers">${r.orderId&&!stop?`<p>续费订单号 <span>${esc(r.orderId)}</span></p>`:''}<p>订阅号 <span>${esc(r.subscriptionId)}</span></p></div>
      ${paymentTimes(r)}
      ${stop?`<dl class="record-facts stopped-facts">${stopFactsMarkup(r)}</dl>`:due?'<p class="due-note">扣款发起次数 0 次</p>':`${r.eventType==='failed'?`<p class="record-reason">本次失败原因 · ${esc(recordReason(r,'failed'))}</p>`:''}${attemptsMarkup(r)}`}</article>`;
  }
  function drawerTabs(){
    const keys=singlePeriod?['due']:['all','success','failed','stopped',...(drawerQuery.lookupValue && ['userId','subscriptionId'].includes(drawerQuery.lookupType)?['due']:[])];
    if(keys.length===1)return '';
    return keys.map(key=>`<button type="button" class="drawer-tab ${key===drawerMetric?'active':''}" data-drawer-metric="${key}" aria-pressed="${key===drawerMetric}">${filterLabels[key]}</button>`).join('');
  }
  function reasonChoices(values){
    return Object.fromEntries([...new Set(values)].sort((a,b)=>a.localeCompare(b,'zh')).map(s=>[s,s]));
  }
  function renderRecords(){
    const base=baseRecords();
    $('#drawer-tabs').innerHTML=drawerTabs();$('#drawer-tabs').hidden=!!singlePeriod;
    $('#outcome-filters').hidden=drawerMetric!=='failed';
    $('#stop-filters').hidden=drawerMetric!=='stopped';
    if(drawerMetric==='failed'){
      $('#failure-reason').innerHTML=options(reasonChoices(base.flatMap(r=>r.failuresInScope.map(a=>a.reason||'未提供失败原因'))),'全部失败原因');
      if(![...$('#failure-reason').options].some(o=>o.value===failureFilter))failureFilter='';
      $('#failure-reason').value=failureFilter;$('#retry-result').value=retryFilter;
    }else if(drawerMetric==='stopped'){
      $('#stop-reason').innerHTML=options(reasonChoices(base.map(stopCategory)),'全部停止原因');
      if(![...$('#stop-reason').options].some(o=>o.value===stopFilter))stopFilter='';
      $('#stop-reason').value=stopFilter;
    }
    const records=filterRecords(base),pages=Math.max(1,Math.ceil(records.length/pageSize));
    recordPage=Math.max(1,Math.min(recordPage,pages));const start=(recordPage-1)*pageSize;
    $('#drawer-record-count').textContent=`共 ${num(records.length)} ${drawerMetric==='due'?'个账期':drawerMetric==='stopped'?'条订阅':['success','failed'].includes(drawerMetric)?'笔订单':'条记录'}`;
    $('#drawer-scope-note').textContent=drawerMetric==='failed'?'按所选日期内的失败事件筛选，重试结果截至 '+AS_OF
      :drawerMetric==='due'?'应续时间已到，扣款发起次数为零':drawerMetric==='stopped'?'按实际停止时间展示':'同一续费期合并展示';
    const searched=!!recordQuery.trim();
    $('#drawer-records').innerHTML=records.length?records.slice(start,start+pageSize).map(recordMarkup).join(''):
      `<div class="daily-empty"><strong>当前条件下暂无匹配记录</strong><p>${drawerQuery.lookupValue?'请核对编号类型、完整编号及当前筛选范围。':'可调整分类、日期或明细筛选。'}</p>${searched?'<button class="btn" type="button" data-clear-record-query>清空明细搜索</button>':''}</div>`;
    $('#drawer-pager').hidden=pages<=1;$('#drawer-pager').innerHTML=pagerMarkup(recordPage,pages,'page-delta');
    $('#drawer-export').disabled=!records.length;

    const box=$('#failure-reasons');
    box.hidden=drawerMetric!=='failed'||!records.length;
    if(!box.hidden){
      const counts=new Map();
      for(const row of records){
        const reasons=new Set(row.failuresInScope.map(a=>a.reason||'未提供失败原因'));
        for(const reason of reasons)if(!failureFilter||reason===failureFilter)counts.set(reason,1+(counts.get(reason)||0));
      }
      box.innerHTML='<strong>常见失败原因</strong>'+[...counts].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([reason,count])=>`<span>${esc(reason)} · ${count} 笔</span>`).join('');
    }
  }
  function updateDrawerSubtitle(){
    $('.drawer-subtitle').textContent=[scopeTitle(),dimensionText({...drawerQuery,app:drawerApp||drawerQuery.app}),'UTC+8'].join(' · ');
  }
  function openRecords(metric='all',day='',query=filters,period=''){
    hideStatisticsTip();lastFocus=document.activeElement;
    drawerMetric=metric;drawerDay=day;drawerQuery={...query};drawerApp='';singlePeriod=period;recordQuery='';recordPage=1;
    retryFilter='';failureFilter='';stopFilter='';
    const title=period?'应续账期明细':query.lookupValue?(query.lookupType==='userId'?'用户续订记录':'编号查询结果'):'续费明细';
    drawer.innerHTML=`<div class="drawer-head"><div><h2 id="daily-drawer-title">${title}</h2><p class="drawer-subtitle"></p></div>
      <button class="icon-button" type="button" data-close aria-label="关闭明细">${icon('close')}</button></div>
      <div class="drawer-body"><div class="detail-controls">
        ${query.lookupValue&&!query.app&&!period?`<label class="app-within-history">所属应用<select id="history-app"><option value="">全部应用</option>${APPS.map(a=>`<option>${esc(a)}</option>`).join('')}</select></label>`:''}
        <label class="detail-search" ${period?'hidden':''}>明细搜索<input id="record-query" type="search" placeholder="用户 ID、订阅号、订单号或三方交易号" autocomplete="off"></label>
        <button class="btn" type="button" id="drawer-export">${icon('export')}导出明细</button></div>
        <div class="drawer-filter-bar" id="drawer-tabs" role="group" aria-label="明细分类"></div>
        <div id="outcome-filters" class="detail-facets" hidden><label>重试结果<select id="retry-result">${options(retryLabels,'全部重试结果')}</select></label><label>失败原因<select id="failure-reason"></select></label></div>
        <div id="stop-filters" class="detail-facets" hidden><label>停止原因<select id="stop-reason"></select></label></div>
        <div class="drawer-record-meta" aria-live="polite"><span id="drawer-record-count"></span><span id="drawer-scope-note"></span></div>
        <div class="failure-reasons" id="failure-reasons" hidden></div><div class="daily-records" id="drawer-records"></div><div class="drawer-pager" id="drawer-pager"></div></div>`;
    updateDrawerSubtitle();renderRecords();
    $('#record-query').addEventListener('input',e=>{recordQuery=e.target.value;recordPage=1;renderRecords();});
    $('#history-app')?.addEventListener('change',e=>{drawerApp=e.target.value;recordPage=1;updateDrawerSubtitle();renderRecords();});
    $('#outcome-filters').addEventListener('change',()=>{retryFilter=$('#retry-result').value;failureFilter=$('#failure-reason').value;recordPage=1;renderRecords();});
    $('#stop-reason').addEventListener('change',e=>{stopFilter=e.target.value;recordPage=1;renderRecords();});
    $('#drawer-export').addEventListener('click',exportRecords);
    if(!drawer.open)drawer.showModal();drawer.querySelector('[data-close]').focus({preventScroll:true});drawer.querySelector('.drawer-body').scrollTop=0;
  }
function download(name, rows) {
  const cell=v=>{const value=String(v??'');return '"'+(/^[=+\-@\t\r]/.test(value)?"'"+value:value).replaceAll('"','""')+'"';};
  const blob=new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  const toast=root.querySelector('#toast');toast.textContent='导出文件已生成';toast.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('visible'),2200);
}
const platformOrder = new Map(PLATFORMS.map((platform,index)=>[platform,index]));
function sortedRows(rows) {
  const direction=sort.direction==='asc'?1:-1;
  return [...rows].sort((a,b)=>{
    const primary=sort.field==='date'?a.date.localeCompare(b.date):a[sort.field]-b[sort.field];
    return primary*direction || b.date.localeCompare(a.date) ||
      (platformOrder.get(a.platform)??Infinity)-(platformOrder.get(b.platform)??Infinity) ||
      a.platform.localeCompare(b.platform,'zh');
  });
}
function exportDays(){
    const rows=[['日期（UTC+8）','所属应用','投放平台','支付服务商','续订期次','订阅商品','续订成功订单数','续订失败订单数','停止续费订阅数','续订实付金额（USD）']];
    for(const d of sortedRows(summary.platformRows))rows.push([d.date,filters.app||'全部应用',d.platform,filters.provider||'全部',filters.cycle||'全部',filters.product||'全部',d.success,d.failed,d.stopped,(d.amounts.find(a=>a.currency==='USD')?.amount || 0).toFixed(2)]);
    download(`自动续费每日统计_${filters.platform || '全部平台'}_${filters.start}_${filters.end}.csv`,rows);
  }
  function exportDetailRows(records,name){
    const rows=[['记录类型','用户ID','所属应用','投放平台','订阅号','续费订单号','商品','续订期次','服务商（未扣款为计划服务商）','首购支付时间（UTC+8）','应续时间（UTC+8）','续费支付时间（UTC+8）','发生时间（UTC+8）','续费期结果','具体原因','金额类型','金额','币种','已知扣款次数','重试结果','会员权益到期时间','操作人','退款订单号','退款类型','退款金额','退款币种','退款成功时间','命中三方交易号']];
    for(const r of records){
      const stop=r.eventType==='stopped',due=r.eventType==='due',paid=r.eventType==='success';
      rows.push([stop?'停止续费':due?'应续未扣款':'续费订单',r.userId,r.app,r.platform,r.subscriptionId,r.orderId||'',r.product,cycleLabel(r.cycle),r.provider||'',r.firstPaidAt||'',r.dueAt||'',r.renewalPaidAt||'',r.eventAt,r.outcome,recordReason(r,r.kind),stop?'':due?'应续金额':paid?'实付金额':'请求金额',stop?'':paid?(r.paidAmount??r.amount):r.amount,stop?'':r.currency,stop?'':r.attempts.length,retryLabels[r.retryState]||'',r.entitlementEnd||'',r.operator||'',r.refund?.orderId||'',r.refund?(r.refund.type==='partial'?'部分退款':'全额退款'):'',r.refund?.amount??'',r.refund?.currency||'',r.refund?.succeededAt||'',r.attempts.some(a=>a.transactionId===drawerQuery.lookupValue)&&drawerQuery.lookupType==='transactionId'?drawerQuery.lookupValue:'']);
    }
    download(name,rows);
  }
  function exportRecords(){
    const name=`续费明细_${drawerQuery.platform || '全部平台'}_${drawerQuery.lookupValue || drawerDay || rangeText(drawerQuery)}_${filterLabels[drawerMetric]}.csv`;
    exportDetailRows(currentRecords(),name);
  }
  $('#lookup-value').addEventListener('input',()=>{updateForm();$('#filter-error').textContent='';});
  $('#lookup-type').addEventListener('change',updateForm);
  $('#more-filters').addEventListener('click',()=>{moreOpen=!moreOpen;updateForm();});
  $('#extra-filters').addEventListener('change',updateForm);
  $('#specific-dates').addEventListener('input',()=>{datesPinned=true;updateForm();});
  $('#specific-dates').addEventListener('change',()=>{datesPinned=true;updateForm();});
  $('#use-all-dates').addEventListener('click',()=>{datesPinned=false;syncDates(defaultDates());updateForm();$('#use-specific-dates').focus();});
  $('#use-specific-dates').addEventListener('click',()=>{datesPinned=true;updateForm();$('#start').focus();});
  $('#export-due').addEventListener('click',()=>exportDetailRows(dueRows,`应续未扣款_${dueQuery.platform || '全部平台'}_${rangeText(dueQuery)}.csv`));
document.addEventListener('mouseover',e=>{const trigger=e.target.closest('[data-statistics-tooltip]');if(trigger)showStatisticsTip(trigger);});
document.addEventListener('mouseout',e=>{if(e.target.closest('[data-statistics-tooltip]'))scheduleStatisticsTipHide();});
document.addEventListener('focusin',e=>{if(e.target.matches('[data-statistics-tooltip]'))showStatisticsTip(e.target);});
document.addEventListener('focusout',e=>{if(e.target.matches('[data-statistics-tooltip]'))scheduleStatisticsTipHide();});
const statisticsTooltip=root.querySelector('#statistics-tooltip');
statisticsTooltip.addEventListener('mouseenter',()=>clearTimeout(statisticsTipTimer));
statisticsTooltip.addEventListener('mouseleave',scheduleStatisticsTipHide);
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideStatisticsTip();});
window.addEventListener('scroll',hideStatisticsTip,true);
window.addEventListener('resize',hideStatisticsTip);
root.querySelector('#daily-filters').addEventListener('submit',e=>{e.preventDefault();applyFilters();});
root.querySelector('#reset-filters').addEventListener('click',reset);
root.querySelector('#export').addEventListener('click',exportDays);
root.querySelector('#collapse-sidebar').addEventListener('click',()=>root.querySelector('#shell').classList.toggle('compact'));
document.addEventListener('click',e=>{
  const button=e.target.closest('button'); if(!button)return;
  if(button.dataset.view)switchView(button.dataset.view);
  else if(button.hasAttribute('data-due-detail')){const row=dueRows[Number(button.dataset.dueDetail)];if(row)openRecords('due','',{...dueQuery,platform:row.platform},row.id);}
  else if(button.dataset.duePage){duePage+=Number(button.dataset.duePage);renderDue();}
  else if(button.hasAttribute('data-reset'))reset();
  else if(button.hasAttribute('data-close'))drawer.close();
  else if(button.dataset.metric){
    const row=button.closest('tr[data-day][data-platform]');
    if(row) openRecords(button.dataset.metric,row.dataset.day,{...filters,platform:row.dataset.platform});
    else openRecords(button.dataset.metric);
  }
  else if(button.dataset.drawerMetric){drawerMetric=button.dataset.drawerMetric;recordPage=1;retryFilter='';failureFilter='';stopFilter='';renderRecords();drawer.querySelector(`[data-drawer-metric="${drawerMetric}"]`)?.focus({preventScroll:true});}
  else if(button.dataset.pageDelta){recordPage+=Number(button.dataset.pageDelta);renderRecords();drawer.querySelector('.drawer-body').scrollTop=0;drawer.querySelector('#drawer-record-count').setAttribute('tabindex','-1');drawer.querySelector('#drawer-record-count').focus({preventScroll:true});}
  else if(button.hasAttribute('data-clear-record-query')){recordQuery='';root.querySelector('#record-query').value='';renderRecords();}
  else if(button.dataset.sort){sort={field:button.dataset.sort,direction:sort.field===button.dataset.sort&&sort.direction==='desc'?'asc':'desc'};render();}
});
drawer.addEventListener('close',()=>{if(lastFocus?.isConnected)lastFocus.focus({preventScroll:true});});
$('#app').value=filters.app;$('#platform').value=filters.platform;syncDates(DEFAULT_RANGE);updateForm();render();
if(params.get('userId')?.trim()){$('#lookup-value').value=params.get('userId').trim();updateForm();applyFilters();}
