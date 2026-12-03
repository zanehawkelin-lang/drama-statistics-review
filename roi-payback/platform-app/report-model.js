'use strict';

// Public fixtures. Each record belongs to one acquisition platform, one app and one date.
const scopeAsOf = '2026-12-03';
const scopeEarliest = '2026-09-01';
const scopeDefaultStart = '2026-11-03';
const scopeWindow = 90;
const reportDays = Array.from({length: scopeWindow}, (_, index) => index + 1);
const platforms = ['默认渠道', 'Facebook', 'AppLovin', 'Snapchat', 'Pinterest', 'NewsBreak'];
const applications = ['DramaVideo', 'QuikDrama', 'Dramuzi', 'Prutora', 'Plotnests', 'Dramazas', 'DramaVeyra', 'ReelViora', 'Plotmira', 'Clipnovela'];
const metricLabels = { growth: '增长', total: '总充值', whole: '整本购买', coins: '金币充值', vip: 'VIP非订阅充值', sub: 'VIP订阅充值', roi: 'ROI', firstRenewal: '首次续订率' };
const revenueKeys = ['whole', 'coins', 'vip', 'sub'];
const reportMetrics = Object.keys(metricLabels);
const millisecondsPerDay = 86400000;
const dateNumber = date => Date.parse(date + 'T00:00:00Z') / millisecondsPerDay;
const isoDay = number => new Date(number * millisecondsPerDay).toISOString().slice(0,10);
const sumParts = parts => parts.reduce((sum, part) => sum + part, 0);
const selectedDayMetrics = metrics => metrics.filter(key => key !== 'firstRenewal');

// Each entry represents one acquired user's first paid auto-renewing membership.
// Keep its original due date for cancellations and record at most one successful first renewal.
function demoFirstMemberships(acquisitionDay, users, seed, days) {
  const members = [];
  const purchaseOffsets = [0, 0, 0, 1, 2, 5, 9];
  const subIncome = days.map((parts, i) => parts[3] - (i ? days[i - 1][3] : 0));
  const candidates = Math.floor(users * (5 + seed % 9) / 1000);
  for (let user = 0; user < candidates; user++) {
    const pattern = seed + user * 43;
    const purchase = purchaseOffsets[pattern % purchaseOffsets.length];
    if (!(subIncome[purchase] > 0)) continue;
    const due = purchase + (pattern % 4 === 0 ? 30 : 7);
    const payment = due + (pattern % 5 === 0 ? 2 : 0);
    const pays = (seed * 17 + user * 37) % 100 < 18 + seed % 22;
    members.push({
      purchasedOn: acquisitionDay + purchase,
      firstDueOn: acquisitionDay + due,
      firstRenewedOn: pays && subIncome[payment] > 0 ? acquisitionDay + payment : null
    });
  }
  return members;
}

function generateScopeFacts() {
  // Sample coverage only. Some combinations deliberately have no advertising records.
  const appIndexes = [
    [0,1,2,3,4,5], [0,1,2,3,4,5,6,7,8,9], [0,1,3,6],
    [0,1,2,3,4,5,7], [0,2,4,8], [0,2,5,9]
  ];
  const facts = [];
  const start = dateNumber(scopeEarliest);
  const end = dateNumber(scopeAsOf);
  for (let date = start; date <= end; date++) {
    const offset = date - start;
    const age = Math.min(scopeWindow, end - date + 1);
    for (const [p, apps] of appIndexes.entries()) {
      for (const a of apps) {
        const seed = offset * 137 + p * 73 + a * 41;
        if (p !== 1 && (seed % 7 === 0 || (a > 5 && offset < 55))) continue;
        const cost = 9500 + (seed * 37 % 42100) + (p === 1 ? 14000 : 0);
        const users = Math.floor(cost / (13 + seed % 28));
        const base = [27, 40, 33, 47, 28, 36][p] + (a * 9 + offset * 11) % 32;
        const gain = 4 + ((a * 17 + p * 19 + offset * 5) % 82) / 10;
        const totals = [0, 0, 0, 0];
        const days = [];
        for (let day = 1; day <= age; day++) {
          let rate = day === 1 ? base : gain / (1 + (day - 2) / 8);
          if (day > 1 && (day + seed) % 13 === 0) rate = 0;
          if (day > 1 && day % 7 === 1) rate *= 1.7;
          const income = Math.round(cost * rate / 100);
          const whole = Math.floor(income * (23 + (a * 3 + offset) % 19) / 100);
          const coins = Math.floor(income * ((p + a) % 5) / 100);
          const vip = Math.floor(income * (4 + (p * 5 + a) % 13) / 100);
          const parts = [whole, coins, vip, income - whole - coins - vip];
          parts.forEach((value, index) => { totals[index] += value; });
          days.push([...totals]);
        }
        facts.push({ date: isoDay(date), platform: platforms[p], application: applications[a], cost, users, days,
          firstMemberships: demoFirstMemberships(date, users, seed, days) });
      }
    }
  }
  return facts;
}

function groupDates(facts, filters) {
  const groups = new Map();
  const cutoff = dateNumber(scopeAsOf);
  for (const fact of facts) {
    if (fact.date < filters.start || fact.date > filters.end) continue;
    if (filters.platforms.length && !filters.platforms.includes(fact.platform)) continue;
    if (filters.applications.length && !filters.applications.includes(fact.application)) continue;
    let row = groups.get(fact.date);
    if (!row) {
      row = {date: fact.date, users: 0, cost: 0, days: [], firstSubscribers: 0, renewalDue: 0, renewalSuccess: 0};
      groups.set(fact.date, row);
    }
    row.users += fact.users;
    row.cost += fact.cost;
    for (const member of fact.firstMemberships ?? []) {
      if (member.purchasedOn > cutoff) continue;
      row.firstSubscribers++;
      if (member.firstDueOn > cutoff) continue;
      row.renewalDue++;
      if (member.firstRenewedOn != null && member.firstRenewedOn <= cutoff) row.renewalSuccess++;
    }
    fact.days.forEach((parts, index) => {
      const into = row.days[index] ??= [0, 0, 0, 0];
      for (let k = 0; k < into.length; k++) into[k] += parts[k];
    });
  }
  return [...groups.values()].map(row => {
    row.values = row.days.map(sumParts);
    row.revenue = row.values.at(-1);
    row.period = firstPayback(row.values, row.cost, scopeWindow);
    return row;
  });
}

function pointForDay(row, day) {
  if (day > row.values.length) return null;
  const i = day - 1;
  return {parts: row.days[i], revenue: row.values[i], cost: row.cost,
    growth: day === 1 ? null : row.values[i] - row.values[i - 1]};
}

function sumRows(rows) {
  const total = {cost: 0, users: 0, revenue: 0, points: new Map(), firstSubscribers: 0, renewalDue: 0, renewalSuccess: 0};
  for (const row of rows) {
    total.cost += row.cost;
    total.users += row.users;
    total.revenue += row.revenue;
    total.firstSubscribers += row.firstSubscribers;
    total.renewalDue += row.renewalDue;
    total.renewalSuccess += row.renewalSuccess;
    for (const day of reportDays) {
      const source = pointForDay(row, day);
      if (!source) continue;
      let dest = total.points.get(day);
      if (!dest) {
        dest = {parts: [0, 0, 0, 0], revenue: 0, cost: 0, growth: day === 1 ? null : 0};
        total.points.set(day, dest);
      }
      dest.revenue += source.revenue;
      dest.cost += source.cost;
      if (day > 1) dest.growth += source.growth;
      source.parts.forEach((part,k) => { dest.parts[k] += part; });
    }
  }
  return total;
}

function metricValue(key, point) {
  if (!point) return null;
  if (key === 'growth') return point.growth;
  if (key === 'total') return point.revenue;
  if (key === 'roi') return point.cost ? point.revenue / point.cost : null;
  return point.parts[revenueKeys.indexOf(key)];
}

function recoveryLabel(row) {
  if (!row.cost) return '无投放成本';
  if (row.period) return '第 ' + row.period + ' 天';
  return row.values.length < scopeWindow ? '观察中' : scopeWindow + ' 天内未回本';
}

function firstRenewalRate(row) {
  return row.renewalDue ? row.renewalSuccess / row.renewalDue : null;
}

function firstRenewalLabel(row) {
  const rate = firstRenewalRate(row);
  if (rate == null) return row.firstSubscribers ? '待到期' : '—';
  return rate === 0 ? '0%' : (rate * 100).toFixed(1) + '%';
}

function csvMatrix(rows, filters) {
  const money = cents => (cents / 100).toFixed(2);
  const pct = (revenue, cost) => cost ? (revenue / cost * 100).toFixed(2) + '%' : '';
  const withRenewal = filters.metrics.includes('firstRenewal');
  const dailyMetrics = selectedDayMetrics(filters.metrics);
  const days = dailyMetrics.length ? reportDays : [];
  const header = ['投放平台','所属应用','日期','当日消耗（USD）','新增用户','CPA（USD）','总ROI','首次回本'];
  if (withRenewal) header.push('首次续订率','首续成功人数','已到首次续费日人数');
  header.push('已观察天数');
  for (const day of days) for (const key of dailyMetrics) {
    header.push('Day' + day + ' ' + metricLabels[key] + (key === 'roi' ? '' : '（USD）'));
  }
  const output = [header];
  const platformScope = filters.platforms.join('、') || '全部平台';
  const appScope = filters.applications.join('、') || '全部应用';
  const write = (row, footer) => {
    const line = [platformScope, appScope, footer ? '筛选合计' : row.date, money(row.cost), row.users,
      row.users ? (row.cost / row.users / 100).toFixed(3) : '', pct(row.revenue,row.cost),
      footer ? '' : recoveryLabel(row)];
    if (withRenewal) line.push(firstRenewalLabel(row),row.renewalSuccess,row.renewalDue);
    line.push(footer ? '' : row.values.length);
    for (const day of days) {
      const point = footer ? row.points.get(day) : pointForDay(row, day);
      for (const key of dailyMetrics) {
        const value = metricValue(key, point);
        line.push(value == null ? '' : key === 'roi' ? (value * 100).toFixed(2) + '%' : money(value));
      }
    }
    output.push(line);
  };
  rows.forEach(row => write(row, false));
  if (rows.length) write(sumRows(rows), true);
  return output;
}
