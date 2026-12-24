import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appJsPath = path.resolve(__dirname, '../web/app.js');
const appSource = fs.readFileSync(appJsPath, 'utf8');

function makeElement(id = '') {
  const attrs = new Map();
  const classes = new Set();
  const el = {
    id,
    innerHTML: '',
    textContent: '',
    value: '',
    disabled: false,
    hidden: false,
    dataset: {},
    style: {},
    clientWidth: 800,
    elements: {},
    classList: {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle: (c, force) => (force === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (force ? classes.add(c) : classes.delete(c))),
      contains: c => classes.has(c),
    },
    getAttribute: k => attrs.get(k) ?? null,
    setAttribute: (k, v) => attrs.set(k, String(v)),
    removeAttribute: k => attrs.delete(k),
    addEventListener: () => {},
    querySelector: () => null,
    checkValidity: () => true,
    reportValidity: () => true,
    getContext: () => ({
      scale() {},
      fillRect() {},
      fillText() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
    }),
  };
  return el;
}

const elements = new Map();
const getEl = sel => {
  if (!elements.has(sel)) elements.set(sel, makeElement(sel));
  return elements.get(sel);
};

// Prevent boot() from executing network calls on load; expose state hooks via vm context.
const instrumentedSource = appSource.replace(
  /boot\(\)\.catch\([^\n]*\);\s*$/,
  'globalThis.__test = { getState: () => ({ tab, current, unknown, revision, currentRevision }), setState: s => { if ("tab" in s) tab = s.tab; if ("current" in s) current = s.current; if ("unknown" in s) unknown = s.unknown; if ("revision" in s) revision = s.revision; if ("currentRevision" in s) currentRevision = s.currentRevision; }, render, renderRecognition, clearUnknown, hasFreshResult };\n'
);

const context = {
  console,
  setTimeout,
  clearTimeout,
  localStorage: { getItem: () => '[]', setItem: () => {} },
  window: { devicePixelRatio: 1, addEventListener: () => {} },
  document: {
    querySelector: sel => getEl(sel),
    querySelectorAll: () => [],
  },
  fetch: async () => ({ ok: false, json: async () => ({}) }),
};
context.globalThis = context;
vm.createContext(context);
vm.runInContext(instrumentedSource, context, { filename: 'app.js' });

const api = context.__test;

const knownResolution = { R: 12000, grating_nm: 0.045, effective_nm: 0.12 };
const knownData = { x_mm: [10, 20], wavelength_nm: [435.8, 546.1], intensity: [0.8, 1.0] };
const knownRecognition = {
  label: '汞灯',
  scores: [{ name: '汞灯', score: 0.999 }],
  method: 'cosine',
  peaks: [{ wavelength_nm: 546.1, intensity: 1.0, pixel: 512 }],
};

const zeroOrderUnknownData = { x_mm: [-1, 0, 1], wavelength_nm: [null, null, null], intensity: [0.1, 1.0, 0.1] };
const zeroOrderUnknown = {
  token: 'tok-zero',
  parameters: { order: 0, density: 600 },
  data: zeroOrderUnknownData,
  recognition: null,
};

const nonZeroUnknownData = { x_mm: [12, 22], wavelength_nm: [589.0, 589.6], intensity: [0.95, 1.0] };
const nonZeroUnknown = {
  token: 'tok-nonzero',
  parameters: { order: 1, density: 600 },
  data: nonZeroUnknownData,
  recognition: {
    label: '钠灯',
    scores: [{ name: '钠灯', score: 0.998 }],
    method: 'cosine',
    peaks: [{ wavelength_nm: 589.0, intensity: 1.0, pixel: 600 }],
  },
};

const currentOrder1 = {
  parameters: { source: 'mercury', order: 1, density: 600 },
  resolution: knownResolution,
  coverage: true,
  warnings: [],
  positions: [],
  pair: {},
  data: knownData,
  recognition: knownRecognition,
};

// Spy on chart() to verify the exact data object passed alongside recognition.
let lastChartCall = null;
const origChart = vm.runInContext('chart', context);
vm.runInContext('chart = (id, data, axis) => { globalThis.__lastChart = { id, data, axis }; return globalThis.__origChart(id, data, axis); };', Object.assign(context, { __origChart: origChart }));

// 1. Regression: zero-order unknown sample (recognition === null) preserved when sidebar switches to order=1.
api.setState({ tab: 'recognition', current: currentOrder1, unknown: zeroOrderUnknown, revision: 2, currentRevision: 2 });
api.render();
lastChartCall = context.__lastChart;
const zeroHtml = getEl('#recognition-result').innerHTML;
assert.match(zeroHtml, /零级光无法用于光谱识别/, 'Zero-order unknown sample must render zero-order message');
assert.doesNotMatch(zeroHtml, /汞灯/, 'Zero-order unknown sample must not show current known source label');
assert.strictEqual(lastChartCall.id, '#recognition-chart');
assert.strictEqual(lastChartCall.data, zeroOrderUnknownData, 'Zero-order unknown sample must pass unknown.data to chart');

// 2. Non-zero unknown sample renders its own recognition and data (not current's).
api.setState({ tab: 'recognition', current: currentOrder1, unknown: nonZeroUnknown });
api.render();
lastChartCall = context.__lastChart;
const nonZeroHtml = getEl('#recognition-result').innerHTML;
assert.match(nonZeroHtml, /识别结果：钠灯/);
assert.doesNotMatch(nonZeroHtml, /汞灯/);
assert.strictEqual(lastChartCall.data, nonZeroUnknownData);

// 3. Clearing unknown (#known) restores current's recognition and data.
api.clearUnknown('当前输入光源识别');
api.render();
lastChartCall = context.__lastChart;
const knownHtml = getEl('#recognition-result').innerHTML;
assert.match(knownHtml, /识别结果：汞灯/);
assert.strictEqual(lastChartCall.data, knownData);

// 4. Fresh-result gating tracks currentRevision === revision.
api.setState({ current: currentOrder1, revision: 3, currentRevision: 2 });
assert.strictEqual(api.hasFreshResult(), false, 'Stale currentRevision must block save/export');
api.setState({ currentRevision: 3 });
assert.strictEqual(api.hasFreshResult(), true, 'Matching currentRevision must allow save/export');

console.log('Web state checks passed: zero-order unknown recognition isolation, non-zero unknown isolation, known restore, fresh-result revision gate');
