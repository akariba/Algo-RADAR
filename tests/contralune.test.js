// Offline deterministic checks for illustrative research series.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '../sybil_research/static/contralune');
const ctx = { window: {} };
vm.runInNewContext(
  ['data.js', 'charts.js']
    .map((file) => fs.readFileSync(path.join(root, file), 'utf8'))
    .join('\n') + '\nthis.fixtures={quotes,series,pairData}',
  ctx,
);
const { quotes, series, pairData } = ctx.fixtures;
test('daily tape and six-week screener match the plotted observations', () => {
  quotes.forEach((q, i) => {
    let xs = series[i];
    assert.ok(Math.abs((xs.at(-1) / xs.at(-2) - 1) * 100 - q[2]) < 1e-8);
    assert.ok(Math.abs((xs.at(-1) / xs.at(-43) - 1) * 100 - q[3]) < 1e-8);
  });
});
test('lag controls align without extrapolation', () => {
  for (let lag = -14; lag <= 14; lag++)
    for (let n of [7, 30, 42, 70]) {
      for (let xs of pairData(6, 7, n, lag)) {
        assert.equal(xs.length, n + 1);
        assert.ok(Math.abs(xs[0] - 100) < 1e-9);
        assert.ok(xs.every(Number.isFinite));
      }
    }
});
test('illustrative model and bounds', () => {
  const calc = ctx.window.stressValue;
  assert.equal(calc(20, 6), 15);
  assert.equal((2e6 * 0.4 * calc(20, 6)) / 100, 120000);
  assert.ok(Math.abs(calc(50, 12) - 60) < 1e-6);
});
