'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, 'model.js'), 'utf8');
const model = vm.runInNewContext(source + '\n({batches, reportAsOf, observedAge, cohortMetrics, firstPayback, dailyLift, summarizeCohorts, buildMatrixExport})');

// A mature row reaches exactly 100% and later records an observed zero.
// A younger row with a larger cost must leave later day-column denominators.
const mature = {date:'2026-10-28', cost:10000, payers:2, values:[3000,10000,10000]};
const young = {date:'2026-10-31', cost:30000, payers:3, values:[6000]};
const rows = [mature, young];
assert.equal(model.observedAge('2026-10-31','2026-11-02'), 3);
assert.equal(model.observedAge('2026-11-03','2026-11-02'), 0);
assert.equal(model.firstPayback([3000,10000,10000],10000,3), 2);
assert.equal(model.firstPayback([10000],10000,1), 1);
assert.equal(model.firstPayback([5000],0,1), null);
assert.equal(model.cohortMetrics(young,3).status,'pending');
assert.equal(model.cohortMetrics(young,1).status,'no');
assert.equal(model.cohortMetrics(mature,2).status,'yes');
const total = model.summarizeCohorts(rows,3);
assert.equal(total.revenue,16000);
assert.equal(total.cost,40000);
assert.equal(total.payers,5);
assert.equal(total.days[0].count,2);
assert.equal(total.days[1].cost,10000);
assert.equal(total.days[1].amount,7000);
assert.equal(total.days[2].count,1);
assert.equal(total.days[2].amount,0);
assert.equal(total.mature.count,1);
assert.equal(total.mature.period,2);
assert.equal(model.dailyLift(2,total.days[1].amount,total.days[1].cost),70);
assert.equal(model.dailyLift(1,3000,10000),0);
assert.equal(model.summarizeCohorts([young],3).mature.period,null);

const csv = model.buildMatrixExport(rows,3);
const day3 = csv[0].indexOf('第3日充值（USD）');
assert.equal(csv[1][day3],'0.00');
assert.equal(csv[2][day3],'');
assert.equal(csv[3][0],'合计');
assert.equal(csv[3][day3],'0.00');
assert.ok(csv.every(line => line.length === csv[0].length));
assert.equal(model.buildMatrixExport([],3).length,1);
for (const row of model.batches) {
  assert.equal(row.values.length, model.observedAge(row.date,model.reportAsOf));
  assert.ok(row.values.every((value,i) => Number.isSafeInteger(value) && value >= (row.values[i-1] ?? 0)));
}
for (const window of [7,14,30]) {
  const result = model.summarizeCohorts(model.batches,window);
  assert.equal(result.days.reduce((sum,point) => sum + point.amount,0),result.revenue);
  assert.equal(result.days.at(-1).count,result.mature.count);
  assert.equal(result.states.yes + result.states.pending + result.states.no,result.count);
}
console.log('Passed cohort maturity, daily revenue, weighted rates, payback and CSV checks.');
