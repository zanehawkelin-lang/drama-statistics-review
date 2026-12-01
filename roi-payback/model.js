'use strict';

// Public demonstration only. All money amounts are integer USD cents.
const reportAsOf = '2026-11-02';
const maxWindow = 30;
const usd = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
const currency = cents => usd.format(cents / 100);
const percent = (amount, cost) => cost ? (amount * 100 / cost).toFixed(2) + '%' : '—';
const statusNames = {all: '全部', yes: '已回本', pending: '观察中', no: '窗口内未回本'};

// The example includes early recoveries, slow recoveries, and days with zero new revenue.
const demoProfiles = [
  [1420, 1870, 2130, 2410, 2650, 2910, 3190, 4800, 7350],
  [2470, 3060, 3590, 4160, 4650, 5010, 5520, 8260, 11720],
  [3980, 5030, 5490, 6250, 6800, 7620, 8090, 10850, 14600],
  [1900, 2380, 2380, 3240, 3780, 4120, 4640, 7910, 9680],
  [2920, 3580, 4310, 4920, 5470, 6090, 6520, 9530, 12940],
  [5860, 7410, 8530, 9280, 10060, 10730, 11190, 13150, 16150]
];

function observedAge(date, asOf) {
  const days = (Date.parse(asOf + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) / 86400000;
  return Math.max(0, Math.min(maxWindow, days + 1));
}

// Distribute only synthetic revenue across individual demo days, conserving integer totals.
function appendDemoDays(values, target, weights) {
  const start = values[values.length - 1];
  const sum = weights.reduce((a, b) => a + b, 0);
  let weight = 0;
  for (const part of weights) {
    weight += part;
    values.push(start + Math.round((target - start) * weight / sum));
  }
}

function splitDemoRevenue(cents, day) {
  const wholeDrama = Math.floor(cents * (22 + day % 9) / 100);
  const coins = Math.floor(cents * (3 + day % 4) / 100);
  const vip = Math.floor(cents * (8 + day % 6) / 100);
  return [wholeDrama, coins, vip, cents - wholeDrama - coins - vip];
}

const batches = [];
for (let day = 1; day <= 31; day++) {
  if (day % 5 === 0) continue;
  const date = '2026-10-' + String(day).padStart(2, '0');
  const cost = 28000 + ((day * 14737 + 8149) % 139300);
  const profile = demoProfiles[day === 29 ? 5 : (day - 1) % demoProfiles.length];
  const values = profile.slice(0, 7).map(rate => Math.round(cost * rate / 10000));
  appendDemoDays(values, Math.round(cost * profile[7] / 10000), [9, 3, 2, 0, 3, 2, 4]);
  appendDemoDays(values, Math.round(cost * profile[8] / 10000), [8, 2, 1, 0, 2, 1, 2, 7, 1, 1, 0, 2, 1, 1, 5, 1]);
  const observed = values.slice(0, observedAge(date, reportAsOf));
  batches.push({day, date, cost, payers: 16 + day * 19 % 71, values: observed});
}

function dayAmount(row, index) {
  return row.values[index] - (index === 0 ? 0 : row.values[index - 1]);
}

function dailyLift(day, amount, cost) {
  return day === 1 || !cost ? 0 : amount * 100 / cost;
}

function firstPayback(values, cost, horizon) {
  if (!cost) return null;
  const index = values.findIndex((cents, i) => i < horizon && cents >= cost);
  return index < 0 ? null : index + 1;
}

function cohortMetrics(row, horizon) {
  const lastDay = Math.min(row.values.length, horizon);
  const revenue = lastDay ? row.values[lastDay - 1] : 0;
  const period = firstPayback(row.values, row.cost, horizon);
  const status = period ? 'yes' : lastDay < horizon ? 'pending' : 'no';
  return {lastDay, revenue, roi: row.cost ? revenue / row.cost : 0, gap: revenue - row.cost, period, status};
}

function formatPeriod(stats, horizon) {
  if (stats.period) return '第 ' + stats.period + ' 天回本';
  if (stats.status === 'pending') return '观察中（已观察 ' + stats.lastDay + ' 天）';
  return horizon + ' 天内未回本';
}

// A day-column denominator includes only rows which have reached that observation day.
// Overall payback uses a constant set of rows that reached the entire selected window.
function summarizeCohorts(rows, horizon) {
  const total = {
    count: rows.length, cost: 0, revenue: 0, payers: 0,
    states: {yes: 0, pending: 0, no: 0},
    days: Array.from({length: horizon}, () => ({count: 0, amount: 0, cumulative: 0, cost: 0})),
    mature: {count: 0, cost: 0, values: Array(horizon).fill(0), period: null}
  };
  for (const row of rows) {
    const stats = cohortMetrics(row, horizon);
    total.cost += row.cost;
    total.revenue += stats.revenue;
    total.payers += row.payers;
    total.states[stats.status]++;
    const complete = stats.lastDay === horizon;
    if (complete) {
      total.mature.count++;
      total.mature.cost += row.cost;
    }
    for (let i = 0; i < stats.lastDay; i++) {
      const day = total.days[i];
      day.count++;
      day.cost += row.cost;
      day.amount += dayAmount(row, i);
      day.cumulative += row.values[i];
      if (complete) total.mature.values[i] += row.values[i];
    }
  }
  total.mature.period = firstPayback(total.mature.values, total.mature.cost, horizon);
  return total;
}

function buildMatrixExport(rows, horizon) {
  const headers = ['投放日期','新增充值用户','累计充值（USD）','成本（USD）','累计回本率','首次回本（天）','回本状态','已观察天数','观察窗口（天）','数据截至','回收差额（USD）'];
  for (let day = 1; day <= horizon; day++) {
    headers.push('第' + day + '日充值（USD）', '第' + day + '日累计回本率', '第' + day + '日增加（百分点）');
  }
  const dollars = cents => (cents / 100).toFixed(2);
  const records = [headers];
  for (const row of rows) {
    const stats = cohortMetrics(row, horizon);
    const cells = [row.date, row.payers, dollars(stats.revenue), dollars(row.cost), percent(stats.revenue, row.cost),
      stats.period ?? '', statusNames[stats.status], stats.lastDay, horizon, reportAsOf, dollars(stats.gap)];
    for (let i = 0; i < horizon; i++) {
      if (i >= stats.lastDay) cells.push('', '', '');
      else {
        const amount = dayAmount(row, i);
        cells.push(dollars(amount), percent(row.values[i], row.cost), dailyLift(i + 1, amount, row.cost).toFixed(2));
      }
    }
    records.push(cells);
  }
  if (rows.length) {
    const total = summarizeCohorts(rows, horizon);
    const cells = ['合计', total.payers, dollars(total.revenue), dollars(total.cost), percent(total.revenue, total.cost),
      total.mature.period ?? '', '完整观察 ' + total.mature.count + ' 批', '', horizon, reportAsOf, dollars(total.revenue - total.cost)];
    total.days.forEach((point, i) => {
      if (point.count) cells.push(dollars(point.amount), percent(point.cumulative, point.cost), dailyLift(i + 1, point.amount, point.cost).toFixed(2));
      else cells.push('', '', '');
    });
    records.push(cells);
  }
  return records;
}
