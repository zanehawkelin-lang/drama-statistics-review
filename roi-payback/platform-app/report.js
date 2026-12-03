'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const root = $('roi-app');
  const facts = generateScopeFacts();
  const pickers = {
    metrics: {label: '数据筛选', all: '全部指标', options: reportMetrics, name: key => metricLabels[key]},
    platforms: {label: '投放平台', all: '全部平台', options: platforms, name: value => value},
    applications: {label: '所属应用', all: '全部应用', options: applications, name: value => value}
  };
  const defaults = () => ({start: scopeDefaultStart, end: scopeAsOf, metrics: [...reportMetrics], platforms: [], applications: []});
  let draft = defaults();
  let applied = defaults();
  let rows = [];
  let page = 1;
  let size = 10;
  let sort = 'date';
  let ascending = false;
  let opened = null;
  let dateMode = 'range';
  let anchorDay = 1;
  let windows = [];
  let lastTableWidth = 0;
  const fixedColumns = [
    {id:'date', title:'投放日期', width:114, narrow:104}, {id:'cost', title:'当日消耗', width:116, narrow:100},
    {id:'users', title:'新增用户', width:102, narrow:78}, {id:'cpa', title:'CPA', width:92, narrow:72},
    {id:'roi', title:'总ROI', width:91, narrow:78}, {id:'period', title:'首次回本', width:105, narrow:90}
  ];
  const metricOrder = ['roi', ...reportMetrics.filter(key => key !== 'roi')];
  const linkKeys = {platforms: 'platform', applications: 'app', metrics: 'metric'};

  function readReportLink() {
    const params = new URLSearchParams(location.search);
    const start = params.get('date') || params.get('from') || draft.start;
    const end = params.get('date') || params.get('to') || draft.end;
    const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= scopeEarliest && value <= scopeAsOf &&
      Number.isFinite(dateNumber(value)) && isoDay(dateNumber(value)) === value;
    if (validDate(start) && validDate(end) && start <= end) {
      draft.start = start; draft.end = end;
    }
    for (const [key,param] of Object.entries(linkKeys)) {
      const values = params.getAll(param);
      const options = pickers[key].options;
      const selected = options.filter(value => values.includes(value));
      if (selected.length && (key === 'metrics' || selected.length < options.length)) draft[key] = selected;
    }
    const day = Number(params.get('day'));
    if (Number.isInteger(day) && day >= 1 && day <= scopeWindow) anchorDay = day;
  }

  function syncReportLink() {
    const url = new URL(location.href);
    for (const key of ['date','from','to','day',...Object.values(linkKeys)]) url.searchParams.delete(key);
    if (applied.start === applied.end) url.searchParams.set('date',applied.start);
    else {
      if (applied.start !== scopeDefaultStart) url.searchParams.set('from',applied.start);
      if (applied.end !== scopeAsOf) url.searchParams.set('to',applied.end);
    }
    for (const [key,param] of Object.entries(linkKeys)) {
      if (key === 'metrics' && applied.metrics.length === reportMetrics.length) continue;
      for (const value of applied[key]) url.searchParams.append(param,value);
    }
    if (anchorDay > 1) url.searchParams.set('day',String(anchorDay));
    if (url.href !== location.href && /^https?:$/.test(url.protocol)) history.replaceState(null,'',url);
  }

  function scopeText(filters) {
    return (filters.platforms.join('、') || '全部平台') + ' · ' + (filters.applications.join('、') || '全部应用');
  }

  function syncDraft() {
    const single = draft.start === draft.end;
    const pending = JSON.stringify(draft) !== JSON.stringify(applied);
    $('range-from').textContent = draft.start;
    $('range-to').textContent = draft.end;
    $('range-to').hidden = $('range-dash').hidden = single;
    $('date-trigger').setAttribute('aria-label', '选择投放日期，' + (single ? draft.start : draft.start + ' 至 ' + draft.end));
    $('date-prev').hidden = $('date-next').hidden = !single;
    $('date-prev').disabled = pending || draft.start <= scopeEarliest;
    $('date-next').disabled = pending || draft.end >= scopeAsOf;
    for (const [key, picker] of Object.entries(pickers)) {
      const trigger = $('pick-' + key);
      const selected = draft[key];
      const placeholder = key === 'metrics' ? '请选择指标' : picker.all;
      const label = selected.length ? selected.map(picker.name).join('、') : placeholder;
      trigger.setAttribute('aria-label', picker.label + '，' + label);
      trigger.title = label;
      const value = trigger.querySelector('.pick-value');
      value.replaceChildren();
      if (!selected.length) { value.textContent = placeholder; continue; }
      const first = document.createElement('span');
      first.className = 'pick-tag';
      first.textContent = picker.name(selected[0]);
      value.append(first);
      if (selected.length > 1) {
        const count = document.createElement('span');
        count.className = 'pick-count';
        count.textContent = '+' + (selected.length - 1);
        value.append(count);
      }
    }
    $('pending').hidden = !pending;
    $('pending').textContent = draft.metrics.length ? '筛选待搜索' : '请选择至少一项指标';
    $('run-query').disabled = !draft.metrics.length;
  }

  function closePanel(returnFocus = false) {
    if (!opened) return;
    const {panel, trigger} = opened;
    opened = null;
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (returnFocus) trigger.focus({preventScroll: true});
  }

  function positionPanel() {
    if (!opened) return;
    const {panel, trigger} = opened;
    const anchor = trigger.getBoundingClientRect();
    const margin = 8;
    panel.style.maxHeight = (window.innerHeight - margin * 2) + 'px';
    const height = panel.offsetHeight;
    const fitsBelow = anchor.bottom + height + margin * 2 <= window.innerHeight;
    const top = fitsBelow ? anchor.bottom + margin : Math.max(margin, Math.min(anchor.top - height - margin, window.innerHeight - height - margin));
    panel.style.left = Math.max(margin, Math.min(anchor.left, window.innerWidth - panel.offsetWidth - margin)) + 'px';
    panel.style.top = top + 'px';
  }

  function showPanel(panel, trigger, key) {
    closePanel();
    opened = {panel, trigger, key};
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
  }

  function renderOptions() {
    const key = opened.key;
    const picker = pickers[key];
    const query = key === 'applications' ? $('choice-search').value.trim().toLowerCase() : '';
    const results = picker.options.filter(value => picker.name(value).toLowerCase().includes(query));
    const list = $('choice-options');
    list.replaceChildren();
    const choices = query ? results : ['', ...results];
    for (const value of choices) {
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = value;
      box.checked = value ? draft[key].includes(value) : key === 'metrics' ? draft.metrics.length === picker.options.length : draft[key].length === 0;
      if (key === 'metrics' && !value) box.indeterminate = draft.metrics.length > 0 && draft.metrics.length < picker.options.length;
      label.append(box, value ? picker.name(value) : picker.all);
      list.append(label);
    }
    $('choice-empty').hidden = results.length > 0;
    positionPanel();
  }

  function openPicker(key) {
    const trigger = $('pick-' + key);
    if (opened?.trigger === trigger) { closePanel(true); return; }
    showPanel($('choice-panel'), trigger, key);
    $('choice-title').textContent = pickers[key].label;
    $('choice-search').value = '';
    $('choice-search').hidden = key !== 'applications';
    renderOptions();
    (key === 'applications' ? $('choice-search') : $('choice-options').querySelector('input')).focus({preventScroll: true});
  }
  for (const btn of document.querySelectorAll('[data-pick]')) btn.onclick = () => openPicker(btn.dataset.pick);
  $('choice-search').oninput = renderOptions;
  $('choice-options').onchange = event => {
    const key = opened.key;
    const value = event.target.value;
    const catalog = pickers[key].options;
    if (!value) draft[key] = key === 'metrics' && event.target.checked ? [...catalog] : [];
    else {
      const selected = new Set(draft[key]);
      if (event.target.checked) selected.add(value); else selected.delete(value);
      draft[key] = key !== 'metrics' && selected.size === catalog.length ? [] : catalog.filter(item => selected.has(item));
    }
    syncDraft();
    renderOptions();
    const focus = [...$('choice-options').querySelectorAll('input')].find(input => input.value === value && !input.disabled);
    (focus || $('finish-choice')).focus({preventScroll: true});
  };
  $('finish-choice').onclick = () => closePanel(true);
  document.addEventListener('pointerdown', event => {
    if (opened && !opened.panel.contains(event.target) && !opened.trigger.contains(event.target)) closePanel();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && opened) { event.preventDefault(); closePanel(true); }
  });
  window.addEventListener('resize', positionPanel);
  document.addEventListener('scroll', positionPanel, true);

  function validDates() {
    const single = dateMode === 'single';
    const start = single ? $('date-single').value : $('date-start').value;
    const end = single ? start : $('date-end').value;
    const valid = start >= scopeEarliest && end <= scopeAsOf && start <= end && Boolean(start && end);
    $('apply-dates').disabled = !valid;
    $('date-hint').textContent = valid ? '' : '可选 ' + scopeEarliest + ' 至 ' + scopeAsOf;
    return valid;
  }
  function setDateMode(mode) {
    dateMode = mode;
    $('range-fields').hidden = mode === 'single';
    $('single-fields').hidden = mode === 'range';
    for (const button of $('date-panel').querySelectorAll('[data-mode]')) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    }
    validDates();
    positionPanel();
  }
  for (const button of $('date-panel').querySelectorAll('[data-mode]')) {
    button.onclick = () => setDateMode(button.dataset.mode);
  }
  for (const id of ['date-start','date-end','date-single']) {
    $(id).min = scopeEarliest;
    $(id).max = scopeAsOf;
    $(id).oninput = validDates;
  }
  $('date-trigger').onclick = () => {
    if (opened?.panel === $('date-panel')) { closePanel(true); return; }
    showPanel($('date-panel'), $('date-trigger'), 'date');
    $('date-start').value = draft.start;
    $('date-end').value = draft.end;
    $('date-single').value = draft.end;
    setDateMode(draft.start === draft.end ? 'single' : 'range');
    $(dateMode === 'single' ? 'date-single' : 'date-start').focus({preventScroll:true});
  };
  for (const btn of document.querySelectorAll('[data-range]')) btn.onclick = () => {
    $('date-start').value = btn.dataset.range === 'all' ? scopeEarliest : isoDay(dateNumber(scopeAsOf) - Number(btn.dataset.range) + 1);
    $('date-end').value = scopeAsOf;
    validDates();
  };
  $('apply-dates').onclick = () => {
    if (!validDates()) return;
    draft.start = dateMode === 'single' ? $('date-single').value : $('date-start').value;
    draft.end = dateMode === 'single' ? draft.start : $('date-end').value;
    syncDraft(); closePanel(true);
  };
  function stepDate(offset) {
    const date = isoDay(dateNumber(applied.start) + offset);
    if (date < scopeEarliest || date > scopeAsOf) return;
    draft.start = draft.end = date;
    query(true);
  }
  $('date-prev').onclick = () => stepDate(-1);
  $('date-next').onclick = () => stepDate(1);

  function valueForSort(row) {
    if (sort === 'date') return dateNumber(row.date);
    if (sort === 'roi') return row.cost ? row.revenue / row.cost : null;
    if (sort === 'cpa') return row.users ? row.cost / row.users : null;
    if (sort.startsWith('day-')) {
      const point = pointForDay(row, Number(sort.slice(4)));
      return point?.cost ? point.revenue / point.cost : null;
    }
    return row[sort];
  }
  function sortRows() {
    rows.sort((a, b) => {
      const left = valueForSort(a), right = valueForSort(b);
      if (left == null || right == null) return Number(left == null) - Number(right == null) || b.date.localeCompare(a.date);
      return (ascending ? left - right : right - left) || b.date.localeCompare(a.date);
    });
  }
  function cpa(row) { return row.users ? '$' + (row.cost / 100 / row.users).toFixed(3) : '—'; }
  function metricCell(point) {
    if (!point) return '—';
    const lines = [];
    for (const key of metricOrder) {
      if (!applied.metrics.includes(key)) continue;
      const value = metricValue(key, point);
      if (key === 'growth' && value == null) continue;
      const text = key === 'roi' ? percent(point.revenue, point.cost) : currency(value);
      lines.push('<div class="metric-line" data-metric="' + key + '"><span class="metric-name">' + metricLabels[key] + '</span>' + text + '</div>');
    }
    return lines.join('') || '—';
  }
  function tableRow(row, visibleDays, footer = false) {
    const prefix = footer ? '本页合计' : '<button class="date-detail" data-detail="' + row.date + '">' + row.date + '</button>';
    const period = footer ? '<span title="回本天数按每个投放日分别计算">—</span>' :
      '<button class="' + (row.period ? 'payback-link' : 'date-detail recovering') + '" data-detail="' + row.date + '" data-focus-day="' +
      (row.period || '') + '" title="查看已观察 ' + row.values.length + ' 天的逐日明细">' + recoveryLabel(row) + '</button>';
    let html = '<td class="pin-date">' + prefix + '</td><td>' + currency(row.cost) + '</td><td>' + row.users.toLocaleString('en-US') +
      '</td><td>' + cpa(row) + '</td><td>' + percent(row.revenue, row.cost) + '</td><td>' + period + '</td>';
    for (const day of visibleDays) {
      const point = footer ? row.points.get(day) : pointForDay(row, day);
      const hit = !footer && day === row.period;
      const date = footer ? '' : observationDate(row.date, day);
      let stamp = '';
      if (point && !footer && (applied.start !== applied.end || hit)) {
        const time = applied.start === applied.end ? '' : '<time datetime="' + date + '">' + date.slice(5) + '</time>';
        stamp = '<div class="day-stamp">' + time + (hit ? '<span>首次回本</span>' : '') + '</div>';
      }
      const title = point ? date : '尚未观察到 Day' + day + (date ? '（' + date + '）' : '');
      html += '<td class="day-cell' + (hit ? ' first-payback' : '') + (point ? '' : ' future') + '"' +
        (title ? ' title="' + title + '"' : '') + '>' + stamp + metricCell(point) + '</td>';
    }
    return '<tr>' + html + '</tr>';
  }
  function renderTable(resetScroll = true) {
    const width = $('table-scroll').clientWidth;
    lastTableWidth = width;
    const compact = width < 1200;
    $('results').classList.toggle('compact-fixed', compact);
    const base = fixedColumns.map(col => ({...col, width: compact ? col.narrow : col.width}));
    const fixedWidth = base.reduce((sum,col) => sum + col.width, 0);
    const minDayWidth = applied.metrics.some(key => key === 'sub' || key === 'vip') ? 198 : 148;
    const count = Math.max(1, Math.min(7, Math.floor((width - fixedWidth) / minDayWidth)));
    windows = observationWindows(count);
    const index = Math.floor((anchorDay - 1) / count);
    const visibleDays = windows[index];
    const select = $('day-window');
    if (select.dataset.count !== String(count)) {
      select.replaceChildren(...windows.map((days,i) => {
        const label = days.length === 1 ? 'Day' + days[0] : 'Day' + days[0] + ' – Day' + days.at(-1);
        return new Option(label, String(i));
      }));
      select.dataset.count = String(count);
    }
    select.value = String(index);
    select.disabled = !rows.length;
    $('days-prev').disabled = !rows.length || index === 0;
    $('days-next').disabled = !rows.length || index === windows.length - 1;
    const cols = [...base, ...visibleDays.map(day => ({id:'day-' + day, title:'Day' + day, day}))];
    $('table-cols').innerHTML = cols.map(col => col.width ? '<col style="width:' + col.width + 'px">' : '<col>').join('');
    $('table-head').innerHTML = '<tr>' + cols.map(col => {
      const cls = col.id === 'date' ? 'pin-date' : col.id.startsWith('day-') ? 'day-cell' : '';
      const direction = sort !== col.id ? 'none' : ascending ? 'ascending' : 'descending';
      const date = col.day && applied.start === applied.end ? observationDate(applied.start, col.day) : '';
      const sortLabel = '按' + col.title + (col.day ? '累计 ROI' : '') + '排序';
      return '<th scope="col" class="' + cls + '" aria-sort="' + direction + '"><button class="sort-button" data-sort="' + col.id +
        '" title="' + sortLabel + '" aria-label="' + sortLabel + '">' + col.title + '<span class="sort-mark" aria-hidden="true"></span></button>' +
        (date ? '<time class="head-date" datetime="' + date + '">' + date + '</time>' : '') + '</th>';
    }).join('') + '</tr>';
    const pageCount = Math.max(1,Math.ceil(rows.length / size));
    page = Math.max(1,Math.min(page,pageCount));
    const current = rows.slice((page - 1) * size,page * size);
    $('table-body').innerHTML = current.map(row => tableRow(row,visibleDays)).join('');
    $('table-summary').innerHTML = current.length ? tableRow(sumRows(current),visibleDays,true) : '';
    $('table-empty').hidden = current.length > 0;
    $('export').disabled = !rows.length;
    $('page-count').textContent = '共 ' + rows.length + ' 条';
    $('previous').disabled = page === 1; $('next').disabled = page === pageCount;
    $('page-buttons').innerHTML = Array.from({length: pageCount}, (_,i) => '<button type="button" data-page="' + (i+1) +
      '" aria-label="第 ' + (i+1) + ' 页"' + (i+1 === page ? ' aria-current="page"' : '') + '>' + (i+1) + '</button>').join('');
    if (resetScroll) $('table-scroll').scrollTop = 0;
  }
  function changeWindow(index) {
    if (!windows[index]) return;
    anchorDay = windows[index][0];
    renderTable(false);
    syncReportLink();
  }
  $('days-prev').onclick = () => changeWindow(Number($('day-window').value) - 1);
  $('days-next').onclick = () => changeWindow(Number($('day-window').value) + 1);
  $('day-window').onchange = event => changeWindow(Number(event.target.value));
  new ResizeObserver(() => {
    if ($('table-scroll').clientWidth !== lastTableWidth) renderTable(false);
  }).observe($('table-scroll'));

  function query(keepWindow = false) {
    if (!draft.metrics.length) return;
    closePanel();
    applied = {...draft, metrics:[...draft.metrics], platforms:[...draft.platforms], applications:[...draft.applications]};
    rows = groupDates(facts,applied);
    sortRows(); page = 1;
    if (!keepWindow) anchorDay = 1;
    $('table-scroll').scrollLeft = 0;
    const scope = scopeText(applied);
    $('applied-scope').textContent = applied.platforms.length || applied.applications.length ? scope : '';
    $('applied-scope').title = scope;
    const dateLabel = applied.start === applied.end ? applied.start : applied.start + ' 至 ' + applied.end;
    $('filter-summary').textContent = dateLabel + '　·　' + scope + '　·　' + applied.metrics.length + ' 项指标';
    $('cutoff').textContent = '数据截至 ' + scopeAsOf + '　·　投放当天为 Day1';
    syncDraft(); renderTable(); syncReportLink();
  }
  function reset() {
    draft = defaults(); sort = 'date'; ascending = false; query();
  }
  $('filters').onsubmit = event => { event.preventDefault(); query(); };
  $('reset-filters').onclick = $('clear-empty').onclick = reset;
  function collapseFilters(collapse) {
    closePanel();
    $('filters').hidden = collapse;
    $('filter-summary').hidden = !collapse;
    $('collapse-filter').closest('section').classList.toggle('is-collapsed',collapse);
    $('collapse-filter').setAttribute('aria-expanded',String(!collapse));
    $('collapse-filter').setAttribute('aria-label',collapse ? '展开筛选条件' : '收起筛选条件');
  }
  $('collapse-filter').onclick = () => collapseFilters(!$('filters').hidden);
  $('filter-summary').onclick = () => collapseFilters(false);
  $('collapse-side').onclick = () => {
    const collapsed = root.classList.toggle('side-closed');
    $('collapse-side').setAttribute('aria-expanded',String(!collapsed));
    $('collapse-side').setAttribute('aria-label',collapsed ? '展开侧栏' : '收起侧栏');
    closePanel();
  };
  $('metric-shortcut').onclick = () => { collapseFilters(false); openPicker('metrics'); };
  $('table-head').onclick = event => {
    const key = event.target.closest('[data-sort]')?.dataset.sort;
    if (!key) return;
    ascending = sort === key ? !ascending : key === 'period';
    sort = key; page = 1; sortRows(); renderTable();
    $('table-head').querySelector('[data-sort="' + key + '"]').focus({preventScroll: true});
  };
  $('previous').onclick = () => { page--; renderTable(); };
  $('next').onclick = () => { page++; renderTable(); };
  $('page-buttons').onclick = event => { const btn = event.target.closest('[data-page]'); if (btn) { page = Number(btn.dataset.page); renderTable(); } };
  $('page-size').onchange = () => { size = Number($('page-size').value); page = 1; renderTable(); };

  function showDialog(id) {
    closePanel(); $(id).showModal(); $(id).querySelector('.dialog-body').scrollTop = 0;
  }
  for (const dialog of root.querySelectorAll('dialog')) {
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.onclick = event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    };
  }
  $('guide').onclick = () => showDialog('definitions');
  $('table-body').onclick = event => {
    const btn = event.target.closest('[data-detail]');
    if (!btn) return;
    const row = rows.find(item => item.date === btn.dataset.detail);
    $('detail-title').textContent = row.date + ' 投放明细';
    const entries = row.values.map((value,i) => {
      const day = i + 1;
      const date = observationDate(row.date, day);
      return '<tr' + (day === row.period ? ' class="detail-hit"' : '') + '><td><time datetime="' + date + '">' + date +
        '</time><small>Day' + day + (day === row.period ? ' · 首次回本' : '') + '</small>' +
        '</td><td>' + currency(dayAmount(row,i)) + '</td><td>' + currency(value) + '</td><td>' + percent(value,row.cost) + '</td></tr>';
    });
    $('detail-body').innerHTML = '<p class="scope-description"></p><div class="detail-summary"><small>首次回本</small><strong>' +
      recoveryLabel(row) + '</strong><p>已观察 ' + row.values.length + ' 天，累计 ROI 为 ' + percent(row.revenue,row.cost) + '。</p></div>' +
      '<div class="detail-stats"><div><small>当日消耗</small><b>' + currency(row.cost) + '</b></div><div><small>累计充值</small><b>' + currency(row.revenue) +
      '</b></div></div><h3>逐日回收明细</h3><table class="mini"><thead><tr><th>观察日期</th><th>当日充值</th><th>累计充值</th><th>累计 ROI</th></tr></thead><tbody>' + entries.join('') + '</tbody></table>';
    $('detail-body').querySelector('.scope-description').textContent = scopeText(applied);
    showDialog('detail');
    if (btn.dataset.focusDay) $('detail-body').querySelector('.detail-hit')?.scrollIntoView({block:'nearest'});
  };
  function trendView() {
    const horizon = Number($('horizon').value);
    const series = matureSeries(rows,horizon);
    $('trend-scope').textContent = scopeText(applied);
    $('trend-scope').title = scopeText(applied);
    const period = series.period ? '第 ' + series.period + ' 天' : series.count ? '窗口内未回本' : '—';
    const stats = [['首次回本',period],['完整观察批次',series.count + ' 批'],['批次消耗',currency(series.cost)]];
    $('trend-stats').innerHTML = stats.map(([k,v]) => '<div><small>' + k + '</small><strong>' + v + '</strong></div>').join('');
    $('chart-note').textContent = '统计已观察满 ' + horizon + ' 天的批次，按各批次消耗加权。';
    renderRecoveryChart($('chart'), series, horizon);
  }
  function openTrend() { showDialog('trend'); trendView(); }
  $('trend-button').onclick = openTrend;
  $('horizon').onchange = trendView;
  window.addEventListener('resize', () => { if ($('trend').open) trendView(); });

  function quickSearch() {
    const queryText = $('search-text').value.trim().toLowerCase();
    const pages = [['ROI数据统计', () => $('pick-platforms').focus()],['投放平台',() => { collapseFilters(false); openPicker('platforms'); }],
      ['所属应用',() => { collapseFilters(false); openPicker('applications'); }],['回收趋势',openTrend],['指标口径',() => showDialog('definitions')]];
    const list = $('search-results');
    list.replaceChildren();
    for (const [title, action] of pages) {
      if (!title.toLowerCase().includes(queryText)) continue;
      const button = document.createElement('button'); button.textContent = title;
      button.onclick = () => { $('quick-search').close(); action(); }; list.append(button);
    }
    for (const menu of $('side-menu').querySelectorAll('a[href]:not([aria-current])')) {
      if (!menu.textContent.toLowerCase().includes(queryText)) continue;
      const link = document.createElement('a'); link.textContent = menu.textContent; link.href = menu.href; list.append(link);
    }
    if (!list.childElementCount) list.textContent = '没有匹配的菜单或报表';
  }
  $('open-search').onclick = () => { $('search-text').value = ''; quickSearch(); showDialog('quick-search'); $('search-text').focus(); };
  $('search-text').oninput = quickSearch;
  $('export').onclick = () => {
    if (!rows.length) return;
    const data = csvMatrix(rows,applied);
    const escape = value => '"' + String(value).replaceAll('"','""') + '"';
    const csv = '\uFEFF' + data.map(line => line.map(escape).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url; link.download = ['ROI演示',applied.platforms.join('-') || '全部平台',applied.applications.join('-') || '全部应用',applied.start,applied.end].join('_') + '.csv';
    link.click(); setTimeout(() => URL.revokeObjectURL(url),2000);
  };
  readReportLink();
  query(true);
})();
