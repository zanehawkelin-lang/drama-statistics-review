'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const code = ['../model.js', 'report-model.js'].map(f => readFileSync(path.join(__dirname, f), 'utf8')).join('\n');
const api = vm.runInNewContext(code + '\n({groupDates, pointForDay, sumRows, csvMatrix, generateScopeFacts, firstRenewalRate, firstRenewalLabel, dateNumber, reportDays, reportMetrics, platforms, applications})');
const facts = [
  {date:'2026-12-01', platform:'Facebook', application:'Dramuzi', cost:1000, users:2, days:[[500,0,0,0],[500,0,0,0],[1000,0,0,0]]},
  {date:'2026-12-01', platform:'Snapchat', application:'Dramuzi', cost:4000, users:4, days:[[0,1000,0,0],[0,1600,0,0],[0,2500,0,0]]},
  {date:'2026-12-01', platform:'Facebook', application:'QuikDrama', cost:500, users:3, days:[[0,0,700,0],[0,0,900,0],[0,0,1100,0]]},
  {date:'2026-12-03', platform:'Facebook', application:'Dramuzi', cost:1500, users:5, days:[[600,0,0,100]]}
];
const defaults = {start:'2026-11-03', end:'2026-12-03', platforms:[], applications:[], metrics:['growth','total','roi']};
const read = scope => api.groupDates(facts, {...defaults,...scope});
const rows = read({});
assert.equal(rows.length,2);
assert.equal(rows[0].cost,5500);
assert.equal(rows[0].revenue,4600);
assert.equal(rows[0].users,9);
assert.equal(rows[0].period,null);
assert.equal(read({platforms:['Facebook']})[0].cost,1500);
assert.equal(read({applications:['Dramuzi']})[0].cost,5000);
const both = {platforms:['Facebook'], applications:['Dramuzi']};
const subset = read(both);
assert.equal(subset[0].period,3);
assert.equal(subset[0].revenue,1000);
assert.equal(api.pointForDay(subset[0],2).growth,0);
assert.equal(api.pointForDay(subset[1],2),null);
const multi = read({platforms:['Facebook','Snapchat'], applications:['Dramuzi']});
assert.equal(multi[0].cost,5000);
assert.equal(multi[0].revenue,3500);
assert.equal(read({platforms:['Snapchat'], applications:['QuikDrama']}).length,0);
assert.equal(read({...both, start:'2026-12-03'}).length,1);
const totals = api.sumRows(subset);
assert.equal(totals.cost,2500);
assert.equal(totals.points.get(1).cost,2500);
assert.equal(totals.points.get(2).cost,1000);
assert.equal(totals.points.get(2).growth,0);
const csv = api.csvMatrix(subset,{...defaults,...both});
const d2 = csv[0].indexOf('Day2 增长（USD）');
assert.equal(csv[1][0],'Facebook');
assert.equal(csv[1][1],'Dramuzi');
assert.equal(csv[1][d2],'0.00');
assert.equal(csv[2][d2],'');
assert.equal(csv.at(-1)[2],'筛选合计');
assert.equal(csv.at(-1)[3],'25.00');
assert.ok(csv.every(line => line.length === csv[0].length));
assert.ok(!csv[0].includes('首次续订率'));

const member = (purchase, due, success = null) => ({
  purchasedOn: api.dateNumber(purchase), firstDueOn: api.dateNumber(due),
  firstRenewedOn: success && api.dateNumber(success)
});
const cohort = (date, firstMemberships, platform = 'Facebook', application = 'Dramuzi') => ({
  date, platform, application, users:10, cost:1000, days:[[0,0,0,240]], firstMemberships
});
const renewals = [
  cohort('2026-11-18', [
    member('2026-11-25','2026-12-02','2026-12-03'),
    member('2026-11-20','2026-11-27'),
    member('2026-11-30','2026-12-07'),
    member('2026-12-04','2026-12-11')
  ]),
  cohort('2026-11-19', [member('2026-11-26','2026-12-03','2026-12-04')]),
  cohort('2026-11-20', [member('2026-11-28','2026-12-05')]),
  cohort('2026-11-21', []),
  cohort('2026-11-18', [member('2026-11-18','2026-11-25','2026-11-25')], 'Snapchat'),
  cohort('2026-11-18', [member('2026-11-22','2026-11-29')], 'Facebook', 'QuikDrama')
];
const renewalFilter = {...defaults, ...both, end:'2026-11-21', metrics:['firstRenewal']};
const renewalRows = api.groupDates(renewals, renewalFilter);
assert.equal(renewalRows[0].firstSubscribers, 3);
assert.equal(renewalRows[0].renewalDue, 2);
assert.equal(renewalRows[0].renewalSuccess, 1);
assert.deepEqual(Array.from(renewalRows, api.firstRenewalLabel), ['50.0%','0%','待到期','—']);
assert.equal(api.firstRenewalRate(renewalRows[2]), null);
assert.equal(api.firstRenewalLabel(api.sumRows(renewalRows)), '33.3%');
const combined = api.groupDates(renewals, {...renewalFilter, platforms:[], applications:[]})[0];
assert.equal(combined.renewalDue, 4);
assert.equal(combined.renewalSuccess, 2);
const renewalCsv = api.csvMatrix(renewalRows, renewalFilter);
const renewalIndex = renewalCsv[0].indexOf('首次回本') + 1;
assert.deepEqual(Array.from(renewalCsv[0].slice(renewalIndex, renewalIndex + 3)), ['首次续订率','首续成功人数','已到首次续费日人数']);
assert.deepEqual(Array.from(renewalCsv.at(-1).slice(renewalIndex, renewalIndex + 3)), ['33.3%',1,3]);
assert.ok(!renewalCsv[0].some(name => name.startsWith('Day')));
assert.ok(renewalCsv.every(line => line.length === renewalCsv[0].length));
const mixedCsv = api.csvMatrix(renewalRows, {...renewalFilter, metrics:api.reportMetrics});
assert.equal(mixedCsv[0].filter(name => name.includes('首次续订率')).length, 1);
assert.ok(mixedCsv[0].includes('Day1 ROI'));
assert.equal(api.csvMatrix([], renewalFilter).length, 1);

// Adjacent acquisition dates have different observation windows on the same cutoff.
const windowFact = (date, count, cost, dailyIncome) => ({
  date, platform:'Facebook', application:'Dramuzi', users:10, cost,
  days:Array.from({length:count}, (_,i) => [dailyIncome * (i + 1),0,0,0])
});
const windowFilter = {...defaults, start:'2026-09-05', end:'2026-09-06', metrics:['roi','growth']};
const windowRows = api.groupDates([
  windowFact('2026-09-05',90,10000,125),
  windowFact('2026-09-06',89,20000,100)
], windowFilter);
const days = Array.from({length:90}, (_,i) => i + 1);
assert.deepEqual(Array.from(api.reportDays), days);
assert.equal(windowRows[0].period, 80);
const windowTotals = api.sumRows(windowRows);
const windowCsv = api.csvMatrix(windowRows, windowFilter);
assert.deepEqual(Array.from(windowCsv[0].filter(col => col.endsWith(' ROI'))), days.map(day => 'Day' + day + ' ROI'));
for (const day of days) {
  const index = windowCsv[0].indexOf('Day' + day + ' ROI');
  const expectedCost = day === 90 ? 10000 : 30000;
  const expectedRevenue = day * (day === 90 ? 125 : 225);
  assert.equal(windowTotals.points.get(day).cost, expectedCost);
  assert.equal(windowTotals.points.get(day).revenue, expectedRevenue);
  assert.equal(windowCsv.at(-1)[index], (expectedRevenue / expectedCost * 100).toFixed(2) + '%');
}
assert.equal(api.pointForDay(windowRows[0],8).growth,125);
assert.equal(windowCsv[2][windowCsv[0].indexOf('Day90 ROI')],'');
assert.equal(windowCsv[1][windowCsv[0].indexOf('Day90 ROI')],'112.50%');

const demo = api.generateScopeFacts();
assert.equal(new Set(demo.map(f=>[f.date,f.platform,f.application].join('|'))).size,demo.length);
const all = api.groupDates(demo,defaults);
const allTotal = api.sumRows(all);
for (const [dimension,catalog] of [['platforms',api.platforms],['applications',api.applications]]) {
  const parts = catalog.map(name => api.sumRows(api.groupDates(demo,{...defaults,[dimension]:[name]})));
  for (const key of ['cost','users','revenue','firstSubscribers','renewalDue','renewalSuccess']) {
    assert.equal(parts.reduce((sum,part)=>sum+part[key],0),allTotal[key]);
  }
}
for (const row of all) {
  assert.ok(row.days.every((parts,i)=>parts.reduce((sum,x)=>sum+x,0) === row.values[i] && row.values[i] >= (row.values[i-1] || 0)));
  assert.ok(row.renewalSuccess <= row.renewalDue && row.renewalDue <= row.firstSubscribers && row.firstSubscribers <= row.users);
}
console.log('Passed scope, payback, first renewal attribution and eligibility, weighted totals and CSV checks.');
