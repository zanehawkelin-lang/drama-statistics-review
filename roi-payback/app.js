'use strict';

(() => {
  const app = document.getElementById('roi-app');
  const byId = id => document.getElementById(id);
  const startOfMonth = '2026-10-01';
  const endOfMonth = '2026-10-31';
  const defaultFilters = { start: startOfMonth, end: endOfMonth, horizon: 30, status: 'all' };
  const state = { ...defaultFilters, page: 1, size: 10, sort: 'date', ascending: false, view: 'rows' };
  const columns = [
    { id: 'date', label: '投放日期', fixed: true },
    { id: 'cost', label: '广告消耗' },
    { id: 'period', label: '首次回本周期', fixed: true },
    { id: 'revenue', label: '累计充值' },
    { id: 'roi', label: '回收率' },
    { id: 'gap', label: '回收差额' },
    { id: 'd1', label: 'D1 回收率' },
    { id: 'd7', label: 'D7 回收率' },
    { id: 'action', label: '操作', fixed: true }
  ];
  const allColumnIds = columns.map(column => column.id);
  const storageKey = 'jd-h5.roi.columns.v1';
  let visibleColumns = readColumns();
  let draftColumns = [...visibleColumns];
  let draftRange = { start: startOfMonth, end: endOfMonth };
  let pickingEnd = false;
  let openPanel = null;
  let toastTimer;

  function readColumns() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(saved)) return columns.filter(c => c.fixed || saved.includes(c.id)).map(c => c.id);
    } catch { /* Embedded previews can disable browser storage. */ }
    return [...allColumnIds];
  }

  function columnLabel(id) {
    const label = columns.find(c => c.id === id).label;
    return ['roi', 'gap'].includes(id) ? 'D' + state.horizon + ' ' + label : label;
  }

  function activeColumns() {
    return columns.filter(c => visibleColumns.includes(c.id) && !(c.id === 'd7' && state.horizon === 7 && visibleColumns.includes('roi')));
  }

  function selectedRows() {
    return batches.filter(r => r.date >= state.start && r.date <= state.end);
  }

  function metrics(row) {
    const i = checkpoints.indexOf(state.horizon);
    const period = firstRecovery(row.values, row.cost, state.horizon);
    return { period, revenue: row.values[i], roi: row.cost ? row.values[i] / row.cost : 0, gap: row.values[i] - row.cost };
  }

  function sortValue(row, key) {
    switch (key) {
      case 'date': return row.day;
      case 'cost': return row.cost;
      case 'd1': return row.values[0] / row.cost;
      case 'd7': return row.values[6] / row.cost;
      case 'period': return metrics(row).period?.hi ?? Infinity;
      default: return metrics(row)[key];
    }
  }

  function filteredRows() {
    return selectedRows()
      .filter(r => state.status === 'all' || Boolean(metrics(r).period) === (state.status === 'yes'))
      .sort((a,b) => {
        const difference = sortValue(a, state.sort) - sortValue(b, state.sort);
        return (state.ascending ? difference : -difference) || b.day - a.day;
      });
  }

  function periodLabel(row) {
    const period = metrics(row).period;
    if (!row.cost) return '—';
    return period ? '第 ' + periodText(period) + ' 天回本' : '截至 D' + state.horizon + ' 未回本';
  }

  function signedMoney(cents) {
    if (!cents) return currency(0);
    return (cents > 0 ? '+' : '−') + currency(Math.abs(cents));
  }

  function dataCell(row, key, summary) {
    const m = metrics(row);
    switch (key) {
      case 'date': return summary ? '整体汇总' : row.date;
      case 'cost': return currency(row.cost);
      case 'period': return '<span class="' + (summary ? '' : m.period ? 'recovered' : 'not-yet') + '">' + periodLabel(row) + '</span>';
      case 'revenue': return currency(m.revenue);
      case 'roi': return percent(m.revenue, row.cost);
      case 'gap': return signedMoney(m.gap);
      case 'd1': return percent(row.values[0], row.cost);
      case 'd7': return percent(row.values[6], row.cost);
      case 'action': return summary ? '—' : '<button class="link" data-day="' + row.day + '" aria-haspopup="dialog" aria-label="查看 ' + row.date + ' 批次详情">详情</button>';
    }
  }

  function renderTable() {
    const fields = activeColumns();
    if (!fields.some(c => c.id === state.sort)) {
      state.sort = 'date';
      state.ascending = false;
    }
    const rows = filteredRows();
    const pages = Math.max(1, Math.ceil(rows.length / state.size));
    state.page = Math.max(1, Math.min(pages, state.page));
    const offset = (state.page - 1) * state.size;
    byId('results').style.minWidth = Math.max(450, fields.length * 107 - 20) + 'px';
    byId('table-cols').innerHTML = fields.map(({id}) => {
      const width = {date: '130px', period: '16%', action: '72px'}[id];
      return width ? '<col style="width:' + width + '">' : '<col>';
    }).join('');
    byId('table-head').innerHTML = '<tr>' + fields.map(({id}) => {
      const label = columnLabel(id);
      if (id === 'action') return '<th scope="col">操作</th>';
      const order = id === state.sort ? (state.ascending ? 'ascending' : 'descending') : 'none';
      return '<th scope="col" aria-sort="' + order + '"><button class="sort-button" data-sort="' + id + '" aria-label="按' + label + '排序">' + label + '<span class="sort-mark" aria-hidden="true"></span></button></th>';
    }).join('') + '</tr>';

    function cells(row, summary) {
      return '<tr>' + fields.map(({id}) => {
        const cls = summary && id === 'period' ? ' class="summary-payback"' : '';
        return '<td' + cls + '>' + dataCell(row, id, summary) + '</td>';
      }).join('') + '</tr>';
    }
    const cohort = selectedRows();
    byId('table-summary').innerHTML = cohort.length ? cells(sumRows(cohort), true) : '';
    byId('table-body').innerHTML = rows.length ? rows.slice(offset, offset + state.size).map(r => cells(r, false)).join('') :
      '<tr><td class="empty" colspan="' + fields.length + '">当前筛选条件下没有投放批次</td></tr>';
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
    const cohort = selectedRows();
    const total = sumRows(cohort);
    const m = metrics(total);
    const paid = cohort.filter(r => metrics(r).period).length;
    const values = [
      ['整体首次回本周期', periodLabel(total)], ['广告消耗', currency(total.cost)],
      ['D' + state.horizon + ' 累计充值', currency(m.revenue)], ['已回本批次占比', percent(paid, cohort.length)]
    ];
    byId('trend-stats').innerHTML = values.map(([label,value]) => '<div><small>' + label + '</small><strong>' + value + '</strong></div>').join('');
    renderRecoveryChart(byId('chart'), total, state.horizon);
    byId('chart-note').textContent = state.horizon === 7 ? 'D1 为投放当天，各点均为实测值。' : 'D1 为投放当天。D7、D14、D30 之间的虚线连接相邻观测点。';
    byId('distribution').innerHTML = '<button data-status="yes">已回本 ' + paid + ' 批</button><button data-status="no">未回本 ' + (cohort.length - paid) + ' 批</button>';
  }

  function refresh() {
    const rows = selectedRows();
    const n = rows.filter(r => metrics(r).period).length;
    byId('report-note').textContent = '演示数据　·　USD　·　已回本 ' + n + ' / ' + rows.length + ' 批';
    byId('filter-summary').textContent = '投放日期　' + state.start + ' 至 ' + state.end + '　　观察窗口　' + state.horizon + ' 天　　回本状态　' + ({all:'全部',yes:'已回本',no:'未回本'})[state.status];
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
    byId('column-options').innerHTML = columns.map(({id,fixed}) =>
      '<label><input type="checkbox" value="' + id + '"' + (draftColumns.includes(id) ? ' checked' : '') + (fixed ? ' disabled' : '') + '><span>' + columnLabel(id) + '</span>' + (fixed ? '<small>固定</small>' : '') + '</label>'
    ).join('');
  }
  app.querySelectorAll('[data-columns]').forEach(button => button.addEventListener('click', () => {
    if (state.view !== 'rows') showView('rows');
    draftColumns = [...visibleColumns];
    renderColumnSettings();
    togglePanel(byId('column-panel'), button, byId('column-options').querySelector('input:not(:disabled)'));
  }));
  byId('default-columns').onclick = () => { draftColumns = [...allColumnIds]; renderColumnSettings(); };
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
    syncDateButton(); refresh();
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
    const m = metrics(row);
    const i = checkpoints.indexOf(state.horizon);
    const prior = m.period ? checkpoints.indexOf(m.period.lo - 1) : -1;
    let evidence = '截至 D' + state.horizon + ' 已回收 ' + percent(m.revenue, row.cost) + '。';
    if (m.period) evidence = m.period.lo === m.period.hi
      ? 'D' + m.period.hi + ' 首次达到 100% 回收率。'
      : 'D' + (m.period.lo - 1) + ' 回收率为 ' + percent(row.values[prior],row.cost) + '，D' + m.period.hi + ' 达到 ' + percent(row.values[checkpoints.indexOf(m.period.hi)],row.cost) + '。';
    const progress = checkpoints.slice(0,i+1).map((day,j) => '<tr><td>D' + day + '</td><td>' + currency(row.values[j]) + '</td><td>' + percent(row.values[j],row.cost) + '</td></tr>').join('');
    const labels = ['整剧购买','金币充值','VIP 非订阅','VIP 订阅'];
    const mix = row.mix[state.horizon].map((cents,j) => ({cents,label:labels[j]})).sort((a,b) => b.cents-a.cents).map(({cents,label}) =>
      '<div class="mix"><span>' + label + '</span><div class="bar"><i style="width:' + (100*cents/(m.revenue||1)) + '%"></i></div><b>' + currency(cents) + '</b></div>').join('');
    byId('detail-title').textContent = row.date + ' 批次详情';
    byId('detail-body').innerHTML = '<div class="detail-summary"><small>首次回本周期</small><strong>' + periodLabel(row) + '</strong><p>' + evidence + '</p></div>' +
      '<div class="detail-stats"><div><small>广告消耗</small><b>' + currency(row.cost) + '</b></div><div><small>' + (m.gap >= 0 ? '超出广告消耗' : '距离回本还差') + '</small><b>' + currency(Math.abs(m.gap)) + '</b></div></div>' +
      '<h3>回收进度</h3><table class="mini"><thead><tr><th>观察日</th><th>累计充值</th><th>回收率</th></tr></thead><tbody>' + progress + '</tbody></table><h3>D' + state.horizon + ' 收入构成</h3>' + mix;
    showDialog('detail');
  }
  byId('table-body').onclick = event => {
    const button = event.target.closest('[data-day]');
    if (button) showDetail(batches.find(r => r.day === Number(button.dataset.day)));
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
    const entries = [['回本明细','rows'],['回收趋势','trend'],['指标口径','help']];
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
    const lines = [['投放日期','观察窗口（天）','广告消耗（USD）','首次回本周期','累计充值（USD）','回收率','回收差额（USD）','D1 回收率','D7 回收率']];
    for (const row of rows) {
      const m = metrics(row);
      lines.push([row.date,state.horizon,(row.cost/100).toFixed(2),periodLabel(row),(m.revenue/100).toFixed(2),percent(m.revenue,row.cost),(m.gap/100).toFixed(2),percent(row.values[0],row.cost),percent(row.values[6],row.cost)]);
    }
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
      chartWidth = width; renderRecoveryChart(byId('chart'), sumRows(selectedRows()), state.horizon);
    }
  }).observe(byId('chart'));
  refresh();
})();
