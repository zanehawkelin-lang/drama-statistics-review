'use strict';

// Illustrative cohorts only. All amounts are generated in USD cents.
const checkpoints = [1, 2, 3, 4, 5, 6, 7, 14, 30];
// Cumulative gross-revenue rates in basis points at the nine observation days.
const recoveryProfiles = [
  [1420, 1870, 2130, 2410, 2650, 2910, 3190, 4800, 7350],
  [2470, 3060, 3590, 4160, 4650, 5010, 5520, 8260, 11720],
  [3980, 5030, 5490, 6250, 6800, 7620, 8090, 10850, 14600],
  [1900, 2380, 2810, 3240, 3780, 4120, 4640, 7910, 9680],
  [2920, 3580, 4310, 4920, 5470, 6090, 6520, 9530, 12940],
  [5860, 7410, 8530, 9280, 10060, 10730, 11190, 13150, 16150]
];

function splitDemoRevenue(cents, day) {
  const wholeDrama = Math.floor(cents * (22 + day % 9) / 100);
  const coins = Math.floor(cents * (3 + day % 4) / 100);
  const vip = Math.floor(cents * (8 + day % 6) / 100);
  return [wholeDrama, coins, vip, cents - wholeDrama - coins - vip];
}

const batches = [];
for (let day = 1; day <= 31; day++) {
  if (day % 5 === 0) continue;
  const cost = 28000 + ((day * 14737 + 8149) % 139300);
  const profile = recoveryProfiles[(day - 1) % recoveryProfiles.length];
  const values = profile.map(rate => Math.round(cost * rate / 10000));
  batches.push({
    day, date: '2026-10-' + String(day).padStart(2, '0'), cost, values,
    mix: {
      7: splitDemoRevenue(values[6], day),
      14: splitDemoRevenue(values[7], day),
      30: splitDemoRevenue(values[8], day)
    }
  });
}

const usd = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
const currency = cents => usd.format(cents / 100);
const percent = (value, cost) => cost ? (100 * value / cost).toFixed(2) + '%' : '—';

function firstRecovery(values, cost, end) {
  if (!cost) return null;
  const index = values.findIndex((value, i) => checkpoints[i] <= end && value >= cost);
  if (index < 0) return null;
  return {lo: index ? checkpoints[index - 1] + 1 : 1, hi: checkpoints[index]};
}

function periodText(period) {
  if (!period) return '';
  return period.lo === period.hi ? String(period.hi) : period.lo + '–' + period.hi;
}

function sumRows(rows) {
  return {
    cost: rows.reduce((sum, row) => sum + row.cost, 0),
    values: checkpoints.map((_, i) => rows.reduce((sum, row) => sum + row.values[i], 0))
  };
}
