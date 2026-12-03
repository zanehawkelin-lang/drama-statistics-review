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
  const helpPanel = $('field-help');
  let helpTrigger = null;
  const fixedColumns = [
    {id:'date', title:'日期', width:114}, {id:'cost', title:'当日消耗', width:116},
    {id:'users', title:'新增用户', width:102}, {id:'cpa', title:'CPA', width:92},
    {id:'roi', title:'总ROI', width:91, help:'totalRoi'}, {id:'period', title:'首次回本', width:105}
  ];

  function helpButton(key, label) {
    return '<button type="button" class="field-question" data-help="' + key +
      '" aria-haspopup="dialog" aria-controls="field-help" aria-expanded="false" aria-label="查看' + label +
      '口径"><span aria-hidden="true">?</span></button>';
  }
  function fieldLabel(label, key) {
    return '<span class="field-label">' + label + helpButton(key,label) + '</span>';
  }
  for (const label of $('filters').querySelectorAll('[data-filter-help]')) {
    label.insertAdjacentHTML('beforeend', helpButton(label.dataset.filterHelp,label.textContent));
  }
  function closeHelp(restoreFocus = false) {
    if (!helpTrigger) return;
    const trigger = helpTrigger;
    helpTrigger = null;
    helpPanel.hidden = true;
    trigger.setAttribute('aria-expanded','false');
    if (restoreFocus && trigger.isConnected) trigger.focus({preventScroll:true});
  }
  function openHelp(trigger) {
    if (helpTrigger === trigger) { closeHelp(true); return; }
    closeHelp();
    const key = trigger.dataset.help;
    const body = $('field-help-body');
    if (key.startsWith('day-')) {
      const day = Number(key.slice(4));
      $('field-help-title').textContent = 'Day' + day + ' 口径';
      const when = day === 1 ? '投放当天' : '投放日期后的第 ' + (day - 1) + ' 个自然日';
      const growth = day === 1 ? 'Day1 的充值计入总充值，增长从 Day2 开始展示。'
        : '当日增长 = Day' + day + ' 累计充值 − Day' + (day - 1) + ' 累计充值。';
      const otherMetrics = selectedDayMetrics(applied.metrics).filter(metric => metric !== 'roi');
      const definitions = otherMetrics.map(metric => {
        const term = $('def-' + metric);
        const definition = metric === 'growth' ? growth : term.nextElementSibling.innerHTML;
        return '<dt>' + term.textContent + '</dt><dd>' + definition + '</dd>';
      }).join('');
      body.innerHTML = '<p>Day' + day + ' 是' + when + '。</p><p>累计回本率 = 截至 Day' + day +
        ' 的累计充值 ÷ 该投放日消耗 × 100%。达到 100% 即回本。</p><p>尚未观察到 Day' + day +
        ' 时显示「—」。本列合计只统计已观察到 Day' + day + ' 的投放日期。</p>' +
        (definitions ? '<dl>' + definitions + '</dl>' : '');
    } else {
      const term = $('def-' + key);
      $('field-help-title').textContent = term.textContent;
      body.innerHTML = term.nextElementSibling.innerHTML;
    }
    const host = trigger.closest('dialog') || root;
    if (helpPanel.parentElement !== host) host.append(helpPanel);
    helpTrigger = trigger;
    trigger.setAttribute('aria-expanded','true');
    helpPanel.hidden = false;
    body.scrollTop = 0;
    positionPanel();
    $('field-help-close').focus({preventScroll:true});
  }
  root.addEventListener('click', event => {
    const trigger = event.target.closest('[data-help]');
    if (trigger) openHelp(trigger);
  });
  $('field-help-close').onclick = () => closeHelp(true);

  function scopeText(filters) {
    return (filters.platforms.join('、') || '全部平台') + ' · ' + (filters.applications.join('、') || '全部应用');
  }

  function syncDraft() {
    $('range-from').textContent = draft.start;
    $('range-to').textContent = draft.end;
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
    $('pending').hidden = JSON.stringify(draft) === JSON.stringify(applied);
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

  function placePanel(panel, trigger) {
    const anchor = trigger.getBoundingClientRect();
    const margin = 8;
    const maxHeight = panel === helpPanel
      ? Math.min(430, Math.max(anchor.top, window.innerHeight - anchor.bottom) - margin * 2)
      : window.innerHeight - margin * 2;
    panel.style.maxHeight = maxHeight + 'px';
    const height = panel.offsetHeight;
    const fitsBelow = anchor.bottom + height + margin * 2 <= window.innerHeight;
    const top = fitsBelow ? anchor.bottom + margin : Math.max(margin, Math.min(anchor.top - height - margin, window.innerHeight - height - margin));
    const rightLimit = window.innerWidth - panel.offsetWidth - margin;
    const left = panel === helpPanel && anchor.left > rightLimit ? anchor.right - panel.offsetWidth : anchor.left;
    panel.style.left = Math.max(margin, Math.min(left, rightLimit)) + 'px';
    panel.style.top = top + 'px';
  }
  function positionPanel() {
    if (opened) placePanel(opened.panel, opened.trigger);
    if (!helpTrigger) return;
    const anchor = helpTrigger.getBoundingClientRect();
    const clip = helpTrigger.closest('.table-scroll, .dialog-body, #choice-options')?.getBoundingClientRect();
    if (!helpTrigger.isConnected || (clip && (anchor.right <= clip.left || anchor.left >= clip.right ||
        anchor.bottom <= clip.top || anchor.top >= clip.bottom))) {
      closeHelp(); return;
    }
    placePanel(helpPanel, helpTrigger);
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
      if (key === 'metrics' && value) {
        const option = document.createElement('div');
        option.className = 'metric-option';
        option.append(label);
        option.insertAdjacentHTML('beforeend', helpButton(value, picker.name(value)));
        list.append(option);
      } else list.append(label);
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
    if (helpPanel.contains(event.target)) return;
    if (helpTrigger && !helpTrigger.contains(event.target)) closeHelp();
    if (opened && !opened.panel.contains(event.target) && !opened.trigger.contains(event.target)) closePanel();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && helpTrigger) { event.preventDefault(); closeHelp(true); return; }
    if (event.key === 'Escape' && opened) { event.preventDefault(); closePanel(true); }
  });
  document.addEventListener('focusin', event => {
    if (helpTrigger && !helpPanel.contains(event.target) && !helpTrigger.contains(event.target)) closeHelp();
  });
  window.addEventListener('resize', positionPanel);
  document.addEventListener('scroll', positionPanel, true);

  function validDates() {
    const start = $('date-start').value, end = $('date-end').value;
    const valid = start >= scopeEarliest && end <= scopeAsOf && start <= end && Boolean(start && end);
    $('apply-dates').disabled = !valid;
    $('date-hint').textContent = valid ? '' : '请选择演示范围内有效的起止日期。';
    return valid;
  }
  for (const id of ['date-start','date-end']) {
    $(id).min = scopeEarliest;
    $(id).max = scopeAsOf;
    $(id).oninput = validDates;
  }
  $('date-trigger').onclick = () => {
    if (opened?.panel === $('date-panel')) { closePanel(true); return; }
    showPanel($('date-panel'), $('date-trigger'), 'date');
    $('date-start').value = draft.start;
    $('date-end').value = draft.end;
    validDates(); positionPanel(); $('date-start').focus({preventScroll:true});
  };
  for (const btn of document.querySelectorAll('[data-range]')) btn.onclick = () => {
    $('date-start').value = btn.dataset.range === 'all' ? scopeEarliest : isoDay(dateNumber(scopeAsOf) - Number(btn.dataset.range) + 1);
    $('date-end').value = scopeAsOf;
    validDates();
  };
  $('apply-dates').onclick = () => {
    if (!validDates()) return;
    draft.start = $('date-start').value; draft.end = $('date-end').value;
    syncDraft(); closePanel(true);
  };

  function valueForSort(row) {
    if (sort === 'date') return dateNumber(row.date);
    if (sort === 'roi') return row.cost ? row.revenue / row.cost : null;
    if (sort === 'cpa') return row.users ? row.cost / row.users : null;
    if (sort === 'firstRenewal') return firstRenewalRate(row);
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
  function metricCell(point, dailyMetrics) {
    if (!point) return '—';
    const lines = [];
    for (const key of dailyMetrics) {
      const value = metricValue(key, point);
      if (key === 'growth' && value == null) continue;
      const text = key === 'roi' ? percent(point.revenue, point.cost) : currency(value);
      lines.push('<div class="metric-line" data-metric="' + key + '"><span class="metric-name">' + metricLabels[key] + '</span>' + text + '</div>');
    }
    return lines.join('') || '—';
  }
  function renewalCell(row) {
    const rate = firstRenewalLabel(row);
    if (!row.firstSubscribers) return '<td title="暂无首购自动续费会员">' + rate + '</td>';
    const note = row.renewalDue
      ? '<span>' + row.renewalSuccess.toLocaleString('en-US') + ' 人首续成功</span> / <span>' + row.renewalDue.toLocaleString('en-US') + ' 人已到首次续费日</span>'
      : row.firstSubscribers.toLocaleString('en-US') + ' 人已首购';
    return '<td>' + (row.renewalDue ? '<strong class="renewal-rate">' + rate + '</strong>' : rate) +
      '<small class="renewal-counts">' + note + '</small></td>';
  }
  function tableRow(row, display, footer = false) {
    const prefix = footer ? fieldLabel('本页合计','summary') : '<button class="date-detail" data-detail="' + row.date + '">' + row.date + '</button>';
    const period = footer ? '<span title="回本天数按每个投放日分别计算">—</span>' :
      '<button class="' + (row.period ? 'payback-link' : 'date-detail recovering') + '" data-detail="' + row.date + '" data-focus-day="' +
      (row.period || '') + '" title="查看已观察 ' + row.values.length + ' 天的逐日明细">' + recoveryLabel(row) + '</button>';
    let html = '<td class="pin-date">' + prefix + '</td><td>' + currency(row.cost) + '</td><td>' + row.users.toLocaleString('en-US') +
      '</td><td>' + cpa(row) + '</td><td>' + percent(row.revenue, row.cost) + '</td><td>' + period + '</td>';
    if (display.withRenewal) html += renewalCell(row);
    for (const day of display.days) {
      const point = footer ? row.points.get(day) : pointForDay(row, day);
      const hit = !footer && day === row.period;
      html += '<td class="day-cell' + (hit ? ' first-payback' : '') + (point ? '' : ' future') + '"' +
        (point ? '' : ' title="尚未观察到 Day' + day + '"') + '>' + metricCell(point, display.dailyMetrics) + '</td>';
    }
    return '<tr>' + html + '</tr>';
  }
  function renderTable() {
    const dailyMetrics = selectedDayMetrics(applied.metrics);
    const display = {dailyMetrics, days: dailyMetrics.length ? reportDays : [], withRenewal: applied.metrics.includes('firstRenewal')};
    const dayWidth = dailyMetrics.some(m => m === 'sub' || m === 'vip') ? 220 : 170;
    const cols = [...fixedColumns];
    if (display.withRenewal) cols.push({id:'firstRenewal', title:metricLabels.firstRenewal, width:224});
    cols.push(...display.days.map(day => ({id:'day-' + day, title:'Day' + day, width: dayWidth})));
    $('results').style.width = cols.reduce((sum,col) => sum + col.width,0) + 'px';
    $('table-cols').innerHTML = cols.map(col => '<col style="width:' + col.width + 'px">').join('');
    $('table-head').innerHTML = '<tr>' + cols.map(col => {
      const cls = col.id === 'date' ? 'pin-date' : col.id.startsWith('day-') ? 'day-cell' : '';
      const direction = sort !== col.id ? 'none' : ascending ? 'ascending' : 'descending';
      return '<th scope="col" class="' + cls + '" aria-sort="' + direction + '"><span class="field-label"><button type="button" class="sort-button" data-sort="' + col.id +
        '" aria-label="按' + col.title + '排序">' + col.title + '<span class="sort-mark" aria-hidden="true"></span></button>' +
        helpButton(col.help || col.id,col.title) + '</span></th>';
    }).join('') + '</tr>';
    const pageCount = Math.max(1,Math.ceil(rows.length / size));
    page = Math.max(1,Math.min(page,pageCount));
    const current = rows.slice((page - 1) * size,page * size);
    $('table-body').innerHTML = current.map(row => tableRow(row,display)).join('');
    $('table-summary').innerHTML = current.length ? tableRow(sumRows(current),display,true) : '';
    $('table-empty').hidden = current.length > 0;
    $('export').disabled = !rows.length;
    $('page-count').textContent = '共 ' + rows.length + ' 条';
    $('previous').disabled = page === 1; $('next').disabled = page === pageCount;
    $('page-buttons').innerHTML = Array.from({length: pageCount}, (_,i) => '<button type="button" data-page="' + (i+1) +
      '" aria-label="第 ' + (i+1) + ' 页"' + (i+1 === page ? ' aria-current="page"' : '') + '>' + (i+1) + '</button>').join('');
    $('table-scroll').scrollTop = 0;
  }
  function query() {
    if (!draft.metrics.length) return;
    closePanel();
    applied = {...draft, metrics:[...draft.metrics], platforms:[...draft.platforms], applications:[...draft.applications]};
    if ((sort === 'firstRenewal' && !applied.metrics.includes('firstRenewal')) ||
        (sort.startsWith('day-') && !selectedDayMetrics(applied.metrics).length)) {
      sort = 'date'; ascending = false;
    }
    rows = groupDates(facts,applied);
    sortRows(); page = 1;
    $('table-scroll').scrollLeft = 0;
    const scope = scopeText(applied);
    $('applied-scope').textContent = applied.platforms.length || applied.applications.length ? scope : '';
    $('applied-scope').title = scope;
    $('filter-summary').textContent = applied.start + ' 至 ' + applied.end + '　·　' + scope + '　·　' + applied.metrics.length + ' 项指标';
    $('cutoff').textContent = '数据截至 ' + scopeAsOf + (selectedDayMetrics(applied.metrics).length ? '　·　投放当天为 Day1，向右可逐日查看至 Day' + scopeWindow : '');
    syncDraft(); renderTable();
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
  $('table-head').addEventListener('focusin', event => {
    const button = event.target.closest('button');
    if (!button || button.closest('.pin-date') || !button.matches(':focus-visible')) return;
    const dateEdge = $('table-head').querySelector('.pin-date').getBoundingClientRect().right;
    const overlap = dateEdge + 4 - button.getBoundingClientRect().left;
    if (overlap > 0) $('table-scroll').scrollLeft -= overlap;
  });
  $('previous').onclick = () => { page--; renderTable(); };
  $('next').onclick = () => { page++; renderTable(); };
  $('page-buttons').onclick = event => { const btn = event.target.closest('[data-page]'); if (btn) { page = Number(btn.dataset.page); renderTable(); } };
  $('page-size').onchange = () => { size = Number($('page-size').value); page = 1; renderTable(); };

  function showDialog(id) {
    closePanel(); $(id).showModal(); $(id).querySelector('.dialog-body').scrollTop = 0;
  }
  for (const dialog of root.querySelectorAll('dialog')) {
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => { if (helpTrigger && dialog.contains(helpTrigger)) closeHelp(); });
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
      return '<tr' + (day === row.period ? ' class="detail-hit"' : '') + '><td>Day' + day + (day === row.period ? ' · 回本' : '') +
        '</td><td>' + currency(dayAmount(row,i)) + '</td><td>' + currency(value) + '</td><td>' + percent(value,row.cost) + '</td></tr>';
    });
    $('detail-body').innerHTML = '<p class="scope-description"></p><div class="detail-summary"><small>' + fieldLabel('首次回本','period') + '</small><strong>' +
      recoveryLabel(row) + '</strong><p>已观察 ' + row.values.length + ' 天，累计 ROI 为 ' + percent(row.revenue,row.cost) + '。</p></div>' +
      '<div class="detail-stats"><div><small>' + fieldLabel('当日消耗','cost') + '</small><b>' + currency(row.cost) +
      '</b></div><div><small>' + fieldLabel('累计充值','total') + '</small><b>' + currency(row.revenue) +
      '</b></div></div><h3>逐日回收明细</h3><table class="mini"><thead><tr>' +
      [['观察日','observation'],['当日充值','dayAmount'],['累计充值','total'],['ROI','roi']].map(([label,key]) =>
        '<th scope="col">' + fieldLabel(label,key) + '</th>').join('') +
      '</tr></thead><tbody>' + entries.join('') + '</tbody></table>';
    $('detail-body').querySelector('.scope-description').textContent = scopeText(applied);
    showDialog('detail');
    if (btn.dataset.focusDay) $('detail-body').querySelector('.detail-hit')?.scrollIntoView({block:'nearest'});
  };
  function quickSearch() {
    const queryText = $('search-text').value.trim().toLowerCase();
    const pages = [['ROI数据统计', () => $('pick-platforms').focus()],['投放平台',() => { collapseFilters(false); openPicker('platforms'); }],
      ['所属应用',() => { collapseFilters(false); openPicker('applications'); }],['指标口径',() => showDialog('definitions')]];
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
  query();
})();
