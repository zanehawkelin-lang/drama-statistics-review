'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const code = ['../model.js', 'report-model.js'].map(f => readFileSync(path.join(__dirname, f), 'utf8')).join('\n');
const api = vm.runInNewContext(code + '\n({groupDates, pointForDay, sumRows, matureSeries, csvMatrix, generateScopeFacts, reportMetrics, platforms, applications})');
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
assert.equal(api.matureSeries(subset,3).period,3);
const csv = api.csvMatrix(subset,{...defaults,...both});
const d2 = csv[0].indexOf('Day2 增长（USD）');
assert.equal(csv[1][0],'Facebook');
assert.equal(csv[1][1],'Dramuzi');
assert.equal(csv[1][d2],'0.00');
assert.equal(csv[2][d2],'');
assert.equal(csv.at(-1)[2],'筛选合计');
assert.equal(csv.at(-1)[3],'25.00');
assert.ok(csv.every(line => line.length === csv[0].length));

const demo = api.generateScopeFacts();
assert.equal(new Set(demo.map(f=>[f.date,f.platform,f.application].join('|'))).size,demo.length);
const all = api.groupDates(demo,defaults);
const allTotal = api.sumRows(all);
for (const [dimension,catalog] of [['platforms',api.platforms],['applications',api.applications]]) {
  const parts = catalog.map(name => api.sumRows(api.groupDates(demo,{...defaults,[dimension]:[name]})));
  for (const key of ['cost','users','revenue']) {
    assert.equal(parts.reduce((sum,part)=>sum+part[key],0),allTotal[key]);
  }
}
for (const row of all) {
  assert.ok(row.days.every((parts,i)=>parts.reduce((sum,x)=>sum+x,0) === row.values[i] && row.values[i] >= (row.values[i-1] || 0)));
}
console.log('Passed separate scopes, intersections, multi-select, weighted ROI, first recovery, eligibility and CSV checks.');
