'use strict';

(() => {
  const app = document.getElementById('roi-app');
  const byId = id => document.getElementById(id);
  const startOfMonth = '2026-10-01';
  const endOfMonth = '2026-10-31';
  const defaultFilters = { start: startOfMonth, end: endOfMonth, horizon: 30, status: 'all' };
  const state = { ...defaultFilters, page: 1, size: 10, sort: 'date', ascending: false, view: 'rows' };
  const columns = [
    {id: 'date', label: '投放日期', width: 116, fixed: true},
    {id: 'payers', label: '新增充值用户', width: 115},
    {id: 'revenue', label: '累计充值', width: 105},
    {id: 'cost', label: '成本', width: 98},
    {id: 'roi', label: '累计回本率', width: 104},
    {id: 'period', label: '首次回本', width: 103, fixed: true},
    {id: 'gap', label: '回收差额', width: 108, optional: true}
  ];
  const dailyOptions = [
    {id: 'amount', label: '当日充值', fixed: true},
    {id: 'dailyRate', label: '回 · 累计回本率'},
    {id: 'gain', label: '增 · 较上日变化（百分点）'}
  ];
  const options = [...columns, ...dailyOptions];
  const defaultColumnIds = options.filter(option => !option.optional).map(option => option.id);
  const storageKey = 'jd-h5.roi.columns.v2';
  let visibleColumns = readColumns();
  let draftColumns = [...visibleColumns];
  let draftRange = { start: startOfMonth, end: endOfMonth };
  let pickingEnd = false;
  let openPanel = null;
  let toastTimer;

  function readColumns() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(saved)) return options.filter(c => c.fixed || saved.includes(c.id)).map(c => c.id);
      const legacy = JSON.parse(localStorage.getItem('jd-h5.roi.columns.v1'));
      if (Array.isArray(legacy)) {
        const shared = ['cost', 'revenue', 'roi', 'gap'];
        return options.filter(c => shared.includes(c.id) ? legacy.includes(c.id) : !c.optional).map(c => c.id);
      }
    } catch { /* Column preferences are optional when browser storage is unavailable. */ }
    return [...defaultColumnIds];
  }

  function sortValue(row, key) {
    if (key === 'date') return row.day;
    if (key === 'payers' || key === 'cost') return row[key];
    return cohortMetrics(row, state.horizon)[key];
  }

  function filteredRows() {
    return batches.filter(row => row.date >= state.start && row.date <= state.end)
      .filter(row => state.status === 'all' || cohortMetrics(row, state.horizon).status === state.status)
      .sort((a,b) => {
        const left = sortValue(a, state.sort);
        const right = sortValue(b, state.sort);
        if (left === null || right === null) return Number(left === null) - Number(right === null) || b.day - a.day;
        return (state.ascending ? left - right : right - left) || b.day - a.day;
      });
  }

  function signedMoney(cents) {
    return (cents > 0 ? '+' : cents < 0 ? '−' : '') + currency(Math.abs(cents));
  }

  function dayMarkup(day, point, isFirst) {
    const tip = point.count === undefined ? '' : '，已观察到本日的批次 ' + point.count + ' 个，成本 ' + currency(point.cost);
    const amount = '<span class="day-amount">' + currency(point.amount) +
      (isFirst ? '<small class="hit-flag" aria-label="首次回本">回本</small>' : '') + '</span>';
    const rate = visibleColumns.includes('dailyRate') ? '<span class="daily-rate"><i>回</i>' + percent(point.cumulative, point.cost) + '</span>' : '';
    let growth = '';
    if (visibleColumns.includes('gain')) {
      const lift = dailyLift(day, point.amount, point.cost);
      const value = (lift > 0 ? '+' : '') + lift.toFixed(2);
      growth = '<span class="daily-gain' + (lift > 0 ? ' increased' : '') + '" title="较上日变化 ' + value + ' 个百分点' + tip + '"><i>增</i>' + value + '<small> pp</small></span>';
    }
    return '<div class="day-values">' + amount + rate + growth + '</div>';
  }

  function baseCell(field, row, stats, total) {
    const summary = Boolean(total);
    let value;
    switch (field) {
      case 'date':
        value = summary ? '合计<small class="cell-note">' + total.count + ' 个批次</small>'
          : '<button class="date-detail" data-detail="' + row.day + '" aria-label="查看 ' + row.date + ' 批次详情">' + row.date + '</button>';
        break;
      case 'payers': value = row.payers; break;
      case 'revenue': value = currency(stats.revenue); break;
      case 'cost': value = currency(row.cost); break;
      case 'roi': value = percent(stats.revenue, row.cost); break;
      case 'gap': value = signedMoney(stats.revenue - row.cost); break;
      case 'period':
        if (summary) {
          const group = total.mature;
          const label = group.period ? '第 ' + group.period + ' 天' : group.count ? '未回本' : '—';
          value = '<span class="group-period" title="合计回本周期仅统计完整观察 ' + state.horizon + ' 天的批次">' + label +
            '<small class="cell-note">满窗 ' + group.count + ' 批</small></span>';
        } else if (stats.period) {
          value = '<button class="payback-link" data-jump="' + row.day + '" data-observation="' + stats.period + '" title="定位到首次回本日" aria-label="定位 ' + row.date + ' 第 ' + stats.period + ' 日的首次回本">第 ' + stats.period + ' 天</button>';
        } else {
          const status = stats.status === 'pending' ? '观察中' : '未回本';
          value = '<span class="period-status">' + status + '</span><small class="cell-note">已观察 ' + stats.lastDay + ' 天</small>';
        }
        break;
    }
    return '<td class="base-cell' + (field === 'date' ? ' pin-date' : '') + '">' + value + '</td>';
  }

  function cohortTableRow(row, fields) {
    const stats = cohortMetrics(row, state.horizon);
    const cells = fields.map(c => baseCell(c.id, row, stats, null));
    for (let day = 1; day <= state.horizon; day++) {
      if (day > stats.lastDay) {
        cells.push('<td class="future" aria-label="第 ' + day + ' 日尚未到达" title="尚未到第 ' + day + ' 日">—</td>');
        continue;
      }
      const point = {amount: dayAmount(row, day - 1), cumulative: row.values[day - 1], cost: row.cost};
      const isFirst = day === stats.period;
      const attrs = isFirst ? ' class="first-payback" id="hit-' + row.day + '" tabindex="-1" title="首次回本 · ' + row.date + ' 第 ' + day + ' 日"' : '';
      cells.push('<td' + attrs + '>' + dayMarkup(day, point, isFirst) + '</td>');
    }
    return '<tr>' + cells.join('') + '</tr>';
  }

  function summaryTableRow(total, fields) {
    if (!total.count) return '';
    const cells = fields.map(c => baseCell(c.id, total, total, total));
    total.days.forEach((point, index) => {
      if (!point.count) {
        cells.push('<td class="future" title="没有批次已到此日">—</td>');
      } else {
        cells.push('<td title="已到第 ' + (index + 1) + ' 日的 ' + point.count + ' 个批次，成本 ' + currency(point.cost) + '">' +
          dayMarkup(index + 1, point, false) + '</td>');
      }
    });
    return '<tr>' + cells.join('') + '</tr>';
  }

  function renderTable() {
    const fields = columns.filter(c => visibleColumns.includes(c.id));
    if (!fields.some(c => c.id === state.sort)) { state.sort = 'date'; state.ascending = false; }
    const rows = filteredRows();
    const pages = Math.max(1, Math.ceil(rows.length / state.size));
    state.page = Math.max(1, Math.min(pages, state.page));
    const offset = (state.page - 1) * state.size;
    const dayWidth = 118;
    const days = Array.from({length: state.horizon}, (_, i) => i + 1);
    byId('results').style.width = (fields.reduce((sum, col) => sum + col.width, 0) + days.length * dayWidth) + 'px';
    byId('table-cols').innerHTML = [...fields.map(c => c.width), ...days.map(() => dayWidth)]
      .map(width => '<col style="width:' + width + 'px">').join('');
    const headers = fields.map(({id, label}) => {
      const order = id === state.sort ? (state.ascending ? 'ascending' : 'descending') : 'none';
      return '<th scope="col" class="' + (id === 'date' ? 'pin-date' : '') + '" aria-sort="' + order + '"><button class="sort-button" data-sort="' + id +
        '" aria-label="按' + label + '排序">' + label + '<span class="sort-mark" aria-hidden="true"></span></button></th>';
    });
    for (const day of days) headers.push('<th scope="col" title="第 ' + day + ' 日的新增充值、累计回本率和较上日变化">第' + day + '日充值</th>');
    byId('table-head').innerHTML = '<tr>' + headers.join('') + '</tr>';
    if (rows.length) {
      byId('table-body').innerHTML = rows.slice(offset, offset + state.size).map(r => cohortTableRow(r, fields)).join('');
      byId('table-summary').innerHTML = summaryTableRow(summarizeCohorts(rows, state.horizon), fields);
    } else {
      byId('table-body').innerHTML = '';
      byId('table-summary').innerHTML = '';
    }
    byId('table-empty').hidden = rows.length > 0;
    byId('page-count').textContent = '共 ' + rows.length + ' 条';
    byId('page-buttons').innerHTML = Array.from({length: pages}, (_, i) => {
      const page = i + 1;
      return '<button data-page="' + page + '" aria-label="第 ' + page + ' 页"' + (page === state.page ? ' aria-current="page"' : '') + '>' + page + '</button>';
    }).join('');
    byId('previous').disabled = state.page <= 1;
    byId('next').disabled = state.page >= pages;
    byId('jump-page').max = pages;
    byId('jump-page').value = state.page;
    byId('table-scroll').scrollTop = 0;
  }

  function renderTrend() {
    const total = summarizeCohorts(filteredRows(), state.horizon);
    const group = total.mature;
    const rate = group.count ? (group.period ? '第 ' + group.period + ' 天' : '未回本') : '—';
    const values = [
      ['完整观察批次回本周期', rate], ['广告成本', currency(total.cost)],
      ['累计充值', currency(total.revenue)], ['已回本批次', total.states.yes + ' / ' + total.count]
    ];
    byId('trend-stats').innerHTML = values.map(([label,value]) => '<div><small>' + label + '</small><strong>' + value + '</strong></div>').join('');
    renderRecoveryChart(byId('chart'), group, state.horizon);
    byId('chart-note').textContent = '曲线覆盖已观察满 ' + state.horizon + ' 天的 ' + group.count + ' 个批次，每天使用同一组广告成本。';
    byId('distribution').innerHTML = Object.entries(total.states).map(([key,count]) =>
      '<button data-status="' + key + '"' + (count ? '' : ' disabled') + '>' + statusNames[key] + ' ' + count + ' 批</button>').join('');
  }

  function refresh() {
    byId('report-note').textContent = '演示数据 · 截至 ' + reportAsOf + ' · USD';
    byId('filter-summary').textContent = '投放日期　' + state.start + ' 至 ' + state.end + '　　观察窗口　' + state.horizon + ' 天　　回本状态　' + statusNames[state.status];
    renderTable();
    if (state.view === 'trend') renderTrend();
  }

  function showView(view) {
    state.view = view;
    const trend = view === 'trend';
    byId('rows-view').hidden = trend;
    byId('trend-view').hidden = !trend;
    byId('table-tools').hidden = trend;
    byId('rows-tab').setAttribute('aria-pressed', String(!trend));
    byId('trend-tab').setAttribute('aria-pressed', String(trend));
    if (trend) renderTrend(); else renderTable();
  }

  function closePanel(restoreFocus = false) {
    if (!openPanel) return;
    const { element, trigger } = openPanel;
    openPanel = null;
    element.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
  }

  function positionPanel() {
    if (!openPanel) return;
    const { element, trigger } = openPanel;
    const anchor = trigger.getBoundingClientRect();
    const margin = 8;
    const height = window.innerHeight;
    const width = window.innerWidth;
    const below = height - anchor.bottom - margin;
    const above = anchor.top - margin;
    element.style.maxHeight = Math.max(80, height - 2 * margin) + 'px';
    const panelHeight = element.offsetHeight;
    let top = anchor.bottom + margin;
    if (below < panelHeight) {
      top = above >= panelHeight ? anchor.top - panelHeight - margin : height - panelHeight - margin;
    }
    const left = element.id === 'column-panel' ? anchor.right - element.offsetWidth : anchor.left;
    element.style.left = Math.max(margin, Math.min(left, width - element.offsetWidth - margin)) + 'px';
    element.style.top = Math.max(margin, top) + 'px';
  }

  function togglePanel(element, trigger, firstFocus) {
    if (openPanel?.element === element && openPanel.trigger === trigger) { closePanel(true); return; }
    closePanel();
    openPanel = { element, trigger };
    element.hidden = false;
    element.style.maxHeight = '';
    trigger.setAttribute('aria-expanded', 'true');
    positionPanel();
    firstFocus?.focus({preventScroll: true});
  }

  document.addEventListener('pointerdown', event => {
    if (openPanel && !openPanel.element.contains(event.target) && !openPanel.trigger.contains(event.target)) closePanel();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && openPanel) { event.preventDefault(); closePanel(true); }
  });
  window.addEventListener('resize', positionPanel);
  document.addEventListener('scroll', positionPanel, true);

  function renderColumnSettings() {
    const groups = [['汇总列', columns], ['每日格内显示', dailyOptions]];
    byId('column-options').innerHTML = groups.map(([heading, items]) =>
      '<fieldset><legend>' + heading + '</legend>' + items.map(({id, label, fixed}) =>
        '<label><input type="checkbox" value="' + id + '"' + (draftColumns.includes(id) ? ' checked' : '') +
        (fixed ? ' disabled' : '') + '><span>' + label + '</span>' + (fixed ? '<small>固定</small>' : '') + '</label>'
      ).join('') + '</fieldset>'
    ).join('');
  }
  app.querySelectorAll('[data-columns]').forEach(button => button.addEventListener('click', () => {
    if (state.view !== 'rows') showView('rows');
    draftColumns = [...visibleColumns];
    renderColumnSettings();
    togglePanel(byId('column-panel'), button, byId('column-options').querySelector('input:not(:disabled)'));
  }));
  byId('default-columns').onclick = () => { draftColumns = [...defaultColumnIds]; renderColumnSettings(); };
  byId('cancel-columns').onclick = () => closePanel(true);
  byId('apply-columns').onclick = () => {
    visibleColumns = [...byId('column-options').querySelectorAll('input:checked')].map(input => input.value);
    try { localStorage.setItem(storageKey, JSON.stringify(visibleColumns)); } catch { /* Session-only settings remain usable. */ }
    closePanel(true);
    renderTable();
  };

  function syncDateButton() {
    byId('range-from').textContent = draftRange.start;
    byId('range-to').textContent = draftRange.end;
  }
  function renderCalendar() {
    const start = byId('date-start').value;
    const end = byId('date-end').value;
    const cells = ['一','二','三','四','五','六','日'].map(day => '<span>' + day + '</span>');
    const weekday = (new Date(startOfMonth + 'T00:00:00Z').getUTCDay() + 6) % 7;
    cells.push(...Array(weekday).fill('<span aria-hidden="true"></span>'));
    for (let day = 1; day <= 31; day++) {
      const date = '2026-10-' + String(day).padStart(2, '0');
      const cls = date === start || date === end ? 'endpoint' : date > start && date < end ? 'within' : '';
      cells.push('<button type="button" class="' + cls + '" data-date="' + date + '" aria-label="' + date + '">' + day + '</button>');
    }
    byId('calendar').innerHTML = cells.join('');
    const valid = start && end && start >= startOfMonth && end <= endOfMonth && start <= end;
    byId('apply-dates').disabled = !valid;
    byId('date-hint').textContent = !valid ? '请选择 10 月内有效的起止日期。' : pickingEnd ? '再点一天，设置结束日期。' : '可在日历或日期框中选择。';
  }
  byId('date-trigger').onclick = event => {
    byId('date-start').value = draftRange.start;
    byId('date-end').value = draftRange.end;
    pickingEnd = false;
    renderCalendar();
    togglePanel(byId('date-panel'), event.currentTarget, byId('date-start'));
  };
  byId('calendar').onclick = event => {
    const day = event.target.closest('[data-date]')?.dataset.date;
    if (!day) return;
    if (!pickingEnd) {
      byId('date-start').value = byId('date-end').value = day;
    } else {
      const range = [byId('date-start').value, day].sort();
      byId('date-start').value = range[0]; byId('date-end').value = range[1];
    }
    pickingEnd = !pickingEnd;
    renderCalendar();
    byId('calendar').querySelector('[data-date="' + day + '"]').focus({preventScroll:true});
  };
  for (const input of ['date-start','date-end']) byId(input).oninput = () => { pickingEnd = false; renderCalendar(); };
  byId('whole-month').onclick = () => {
    byId('date-start').value = startOfMonth; byId('date-end').value = endOfMonth;
    pickingEnd = false; renderCalendar();
  };
  byId('apply-dates').onclick = () => {
    draftRange = { start: byId('date-start').value, end: byId('date-end').value };
    syncDateButton(); closePanel(true);
  };

  function setFiltersCollapsed(collapsed) {
    closePanel();
    byId('filters').hidden = collapsed;
    byId('filter-summary').hidden = !collapsed;
    const toggle = byId('collapse-filter');
    toggle.closest('.filter-card').classList.toggle('is-collapsed', collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.title = collapsed ? '展开筛选条件' : '收起筛选条件';
    toggle.setAttribute('aria-label', toggle.title);
  }
  byId('collapse-filter').onclick = () => setFiltersCollapsed(!byId('filters').hidden);
  byId('filter-summary').onclick = () => setFiltersCollapsed(false);
  function applyFilters() {
    closePanel();
    Object.assign(state, draftRange, { horizon: Number(byId('horizon').value), status: byId('status').value, page: 1 });
    byId('table-scroll').scrollLeft = 0;
    refresh();
  }
  byId('run-query').onclick = applyFilters;
  byId('filters').onsubmit = event => { event.preventDefault(); applyFilters(); };
  byId('filters').onkeydown = event => {
    if (event.key === 'Enter' && event.target.matches('select')) { event.preventDefault(); applyFilters(); }
  };
  byId('reset-filters').onclick = () => {
    closePanel();
    byId('horizon').value = String(defaultFilters.horizon);
    byId('status').value = defaultFilters.status;
    draftRange = { start: startOfMonth, end: endOfMonth };
    Object.assign(state, defaultFilters, { page: 1, sort: 'date', ascending: false });
    syncDateButton(); byId('table-scroll').scrollLeft = 0; refresh();
  };

  byId('collapse-side').onclick = event => {
    const collapsed = app.classList.toggle('side-closed');
    const button = event.currentTarget;
    button.setAttribute('aria-expanded', String(!collapsed));
    button.title = collapsed ? '展开侧栏' : '收起侧栏';
    button.setAttribute('aria-label', button.title);
    closePanel();
  };
  byId('rows-tab').onclick = () => showView('rows');
  byId('trend-tab').onclick = () => showView('trend');
  byId('distribution').onclick = event => {
    const filter = event.target.closest('[data-status]')?.dataset.status;
    if (!filter) return;
    state.status = byId('status').value = filter;
    state.page = 1; showView('rows'); refresh();
  };

  byId('table-head').onclick = event => {
    const key = event.target.closest('[data-sort]')?.dataset.sort;
    if (!key) return;
    state.ascending = state.sort === key ? !state.ascending : key === 'period';
    state.sort = key; state.page = 1; renderTable();
    byId('table-head').querySelector('[data-sort="' + key + '"]')?.focus({preventScroll:true});
  };
  function setPage(number) { if (Number.isFinite(number) && Number.isInteger(number)) state.page = number; renderTable(); }
  byId('previous').onclick = () => setPage(state.page - 1);
  byId('next').onclick = () => setPage(state.page + 1);
  byId('page-buttons').onclick = event => { const button = event.target.closest('[data-page]'); if (button) setPage(Number(button.dataset.page)); };
  byId('jump-page').onchange = event => setPage(Number(event.target.value));
  byId('jump-page').onkeydown = event => { if (event.key === 'Enter') setPage(Number(event.currentTarget.value)); };
  byId('page-size').onchange = event => { state.size = Number(event.target.value); setPage(1); };

  function showDialog(id) {
    closePanel();
    const dialog = byId(id);
    dialog.showModal(); dialog.querySelector('.dialog-body').scrollTop = 0;
  }
  for (const dialog of app.querySelectorAll('dialog')) {
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });
  }
  byId('guide').onclick = () => showDialog('definitions');
  function showDetail(row) {
    const stats = cohortMetrics(row, state.horizon);
    const gap = stats.gap;
    let evidence;
    if (stats.period) {
      const hit = stats.period - 1;
      const before = hit ? '前一天累计回本率为 ' + percent(row.values[hit - 1], row.cost) + '，' : '';
      evidence = before + '第 ' + stats.period + ' 日达到 ' + percent(row.values[hit], row.cost) + '。';
    } else {
      evidence = '已观察到第 ' + stats.lastDay + ' 日，累计回本率 ' + percent(stats.revenue, row.cost) + '。';
    }
    const progress = row.values.slice(0, stats.lastDay).map((value, index) => {
      const first = index + 1 === stats.period;
      return '<tr' + (first ? ' class="detail-hit"' : '') + '><td>第 ' + (index + 1) + ' 日' + (first ? ' · 回本' : '') + '</td><td>' +
        currency(dayAmount(row, index)) + '</td><td>' + currency(value) + '</td><td>' + percent(value, row.cost) + '</td></tr>';
    }).join('');
    const labels = ['整剧购买', '金币充值', 'VIP 非订阅', 'VIP 订阅'];
    const mix = splitDemoRevenue(stats.revenue, row.day)
      .map((amount, i) => ({amount, label: labels[i]})).sort((a,b) => b.amount - a.amount)
      .map(({amount,label}) => '<div class="mix"><span>' + label + '</span><div class="bar"><i style="width:' +
        (100 * amount / (stats.revenue || 1)) + '%"></i></div><b>' + currency(amount) + '</b></div>').join('');
    byId('detail-title').textContent = row.date + ' 批次详情';
    byId('detail-body').innerHTML = '<div class="detail-summary"><small>首次回本</small><strong>' + formatPeriod(stats, state.horizon) + '</strong><p>' + evidence + '</p></div>' +
      '<div class="detail-stats"><div><small>广告成本</small><b>' + currency(row.cost) + '</b></div><div><small>' + (gap >= 0 ? '超出成本' : '距离回本还差') + '</small><b>' + currency(Math.abs(gap)) + '</b></div></div>' +
      '<h3>逐日回收进度</h3><table class="mini"><thead><tr><th>观察日</th><th>当日充值</th><th>累计充值</th><th>累计回本率</th></tr></thead><tbody>' +
      progress + '</tbody></table><h3>截至第 ' + stats.lastDay + ' 日的收入构成</h3>' + mix;
    showDialog('detail');
  }
  byId('table-body').onclick = event => {
    const detail = event.target.closest('[data-detail]');
    if (detail) {
      showDetail(batches.find(row => row.day === Number(detail.dataset.detail)));
      return;
    }
    const link = event.target.closest('[data-jump]');
    if (!link) return;
    const cell = byId('hit-' + link.dataset.jump);
    const viewport = byId('table-scroll');
    const pinned = byId('table-head').querySelector('.pin-date').offsetWidth;
    const box = cell.getBoundingClientRect();
    const goal = pinned + (viewport.clientWidth - pinned - box.width) / 2;
    viewport.scrollLeft += box.left - viewport.getBoundingClientRect().left - goal;
    cell.focus({preventScroll: true});
  };

  const sideLinks = [...byId('side-menu').querySelectorAll('a[href]')];
  for (const link of sideLinks) {
    link.title = link.textContent.trim();
    if (link.hasAttribute('aria-current')) {
      link.onclick = event => { event.preventDefault(); showView('rows'); };
    } else { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  }
  function renderSearch() {
    const query = byId('search-text').value.trim().toLowerCase();
    const entries = [['按天统计','rows'],['回收趋势','trend'],['指标口径','help']];
    const list = byId('search-results');
    list.replaceChildren();
    for (const [title, action] of entries) {
      if (!title.toLowerCase().includes(query)) continue;
      const button = document.createElement('button'); button.textContent = title;
      button.onclick = () => { byId('quick-search').close(); if (action === 'help') showDialog('definitions'); else showView(action); };
      list.append(button);
    }
    for (const original of sideLinks.filter(link => !link.hasAttribute('aria-current'))) {
      if (!original.title.toLowerCase().includes(query)) continue;
      const link = document.createElement('a'); link.textContent = original.title; link.href = original.href; link.target = '_blank'; link.rel = 'noopener noreferrer'; list.append(link);
    }
    if (!list.childElementCount) list.textContent = '没有匹配的菜单或报表';
  }
  byId('open-search').onclick = () => { byId('search-text').value = ''; renderSearch(); showDialog('quick-search'); byId('search-text').focus(); };
  byId('search-text').oninput = renderSearch;

  function toast(message) {
    byId('toast').textContent = message; clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { byId('toast').textContent = ''; }, 2500);
  }
  byId('export').onclick = () => {
    const rows = filteredRows();
    if (!rows.length) { toast('当前筛选条件下没有可导出的批次'); return; }
    const lines = buildMatrixExport(rows, state.horizon);
    const csv = '\uFEFF' + lines.map(line => line.map(v => '"' + String(v).replaceAll('"','""') + '"').join(',')).join('\r\n');
    if (app.hasAttribute('data-page-preview')) {
      byId('csv-count').textContent = '当前筛选共 ' + rows.length + ' 个投放批次，金额单位为 USD。';
      byId('csv-data').value = csv.trimStart();
      byId('copy-hint').textContent = '';
      showDialog('csv-preview');
      return;
    }
    const url = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a'); link.href = url; link.download = '演示数据_投放回本_' + state.start + '_' + state.end + '_D' + state.horizon + '.csv';
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); toast('已导出 ' + rows.length + ' 个批次');
  };
  byId('copy-csv').onclick = async () => {
    const data = byId('csv-data');
    try {
      await navigator.clipboard.writeText(data.value);
      byId('copy-hint').textContent = 'CSV 已复制';
    } catch {
      data.focus(); data.select();
      byId('copy-hint').textContent = '已选中，可按 ⌘C 或 Ctrl+C 复制。';
    }
  };

  let chartWidth = 0;
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(([entry]) => {
    const width = Math.round(entry.contentRect.width);
    if (state.view === 'trend' && width > 0 && width !== chartWidth) {
      chartWidth = width; renderRecoveryChart(byId('chart'), summarizeCohorts(filteredRows(), state.horizon).mature, state.horizon);
    }
  }).observe(byId('chart'));
  refresh();
})();
