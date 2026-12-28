// Run with node --test tests/chart_units.js. No network or browser required.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function script(file, globals = {}) {
  const ctx = vm.createContext({document: {addEventListener() {}},
    localStorage: {getItem: () => "1"},
    fetch: async () => { throw new Error("offline"); }, ...globals});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../static/js', file), 'utf8'), ctx);
  return ctx;
}

test('the cone uses zero arithmetic drift and annualized percent volatility', () => {
  const app = script('app.js');
  const data = {last: 100, realized_vol: 20, expected_5d: 2.82};
  const dates = ['2025-11-03T14:30:00Z'];
  for (const [tf, bpy] of Object.entries({'5m':78*252, '1h':7*252, '4h':2*252, '1d':252, '1w':52})) {
    const traces = app._buildGbmCone(data, dates, tf);
    assert.deepEqual(traces, app._buildGbmCone({...data, expected_5d: 99}, dates, tf));
    assert.match(traces[4].name, /μ = 0/);
    for (const i of [0, 1, 5, 20]) {
      const sigma = 0.20 * Math.sqrt(i / bpy);
      const median = 100 * Math.exp(-0.5 * sigma**2);
      [2, -2, 1, -1, 0].forEach((z, j) => {
        assert.ok(Math.abs(traces[j].y[i] - median * Math.exp(z * sigma)) < 1e-10);
      });
    }
  }
  assert.equal(app._buildGbmCone({...data, realized_vol: null}, dates, '1d').length, 0);
  assert.equal(app._buildGbmCone({...data, realized_vol: 0}, dates, '1d')[4].y[20], 100);
});

test('density and heatmap ignore unsigned volatility magnitude as drift', () => {
  const elements = {'chart-density': {}, 'load-density': {classList: {add(){}, remove(){}}},
    'ctrl-horizon': {value: '20'}, 'ctrl-space': {value: 'return'}, 'foot-density': {}};
  let rendered;
  const lab = script('lab3d.js', {
    document: {addEventListener() {}, getElementById: id => elements[id]},
    Plotly: {react: (el, traces) => { rendered = traces[0]; }, purge: () => { rendered = null; }}
  });
  const render = (move, vol, mode) => {
    lab.item = {symbol:'SPY', last:100, realized_vol:vol, expected_5d:move, direction:'LONG'};
    lab.mode = mode;
    vm.runInContext('chartMode[1] = mode; opportunitiesData = [item]; buildDensitySurface()', lab);
    return rendered;
  };
  const z = render(1, 20, '3d').z;
  assert.ok(z.some(row => row.some(p => p > 0)));
  assert.match(elements['foot-density'].textContent, /arithmetic drift μ=0%/);
  assert.deepEqual(render(75, 20, '2d').z, z);
  assert.equal(render(1, null, '3d'), null);
  assert.match(elements['foot-density'].textContent, /unavailable/);
});

test('stale or wrongly labelled data never repopulates a missing 4h chart', async () => {
  const app = script('app.js');
  const messages = [];
  for (const key of ['updateDetailHeader','_updateMdsChip','clearActionBar','panelLoading',
    'clearContextBar','clearTradeStructure','clearWhyNow','clearNews','renderActionBar',
    'renderChart','renderContextBar','renderTradeStructure','renderWhyNow','renderNews']) {
    app[key] = () => {};
  }
  app.panelError = app.panelEmpty = (id, msg) => messages.push(msg);
  let resolveFirst;
  app.apiFetch = () => new Promise(resolve => { resolveFirst = resolve; });
  const first = app.loadInstrument('SPY', 'Index');
  vm.runInContext("selectedTf = '4h'", app);
  app.apiFetch = async () => { throw new Error('HTTP 404: unavailable'); };
  await app.loadInstrument('SPY', 'Index');
  resolveFirst({timeframe:'1d'});
  await first;
  assert.match(messages[0], /Four-hour data unavailable/);
  assert.equal(vm.runInContext('lastInstrumentData', app), null);
  for (const row of [{timeframe:'1h'}, {timeframe:'4h', data_source:'yfinance'}]) {
    app.apiFetch = async () => row;
    await app.loadInstrument('SPY', 'Index');
    assert.equal(vm.runInContext('lastInstrumentData', app), null);
  }
  assert.equal(messages.length, 3);
  app.apiFetch = async () => ({timeframe: '4h', data_source: 'ibkr'});
  await app.loadInstrument('SPY', 'Index');
  assert.equal(vm.runInContext('lastInstrumentData.timeframe', app), '4h');
});

test('display trade percentage points once and retain the actual side', () => {
  const elements = {};
  const view = script('backtest.js', {
    window: {addEventListener() {}},
    document: {getElementById: id => elements[id] ??= {}}
  });
  view._renderDistStats({win_rate: 0.5, avg_win: 10, avg_loss: -5, median_trade: 2.5});
  const html = elements['dist-stats'].innerHTML;
  for (const x of ['50.0%', '10.00%', '-5.00%', '2.50%']) assert.ok(html.includes('>'+x+'<'));
  view._renderTradeLog([{side: 'LONG', return_pct: 10}, {side: 'SHORT', return_pct: -5}]);
  assert.match(elements['trade-log-body'].innerHTML, /LONG.*10\.00%.*SHORT.*-5\.00%/s);
});

test('historical fallback removes a previous live badge', () => {
  const elements = {'ibkr-badge': {}, 'tape-items': {}};
  const view = script('app.js', {document: {addEventListener(){}, getElementById: id => elements[id]}});
  view.renderTape([{status:'live'}]);
  assert.equal(elements['ibkr-badge'].textContent, 'IBKR Live');
  view.renderTape([{status:'historical', source:'yfinance'}]);
  assert.equal(elements['ibkr-badge'].textContent, 'No current quote');
  assert.match(elements['tape-items'].innerHTML,/yfinance \/ historical/);
});

test('bootstrap band fills between quantiles, observed return is in percentage points', () => {
  let traces;
  const view = script('backtest.js', {window:{addEventListener(){}},
    document: {getElementById: () => ({classList:{remove(){}}})},
    Plotly: {newPlot: (_, data) => {traces = data;}}});
  view._renderMonteCarlo({ok:true,n_trades:2,p5:[1,1],p95:[2,2],p50:[1,1]},
    [{return_pct:10},{return_pct:-5}]);
  assert.equal(traces[0].fill, undefined);
  assert.equal(traces[1].fill, 'tonexty');
  assert.equal(traces[3].y[1],1.045);
});
