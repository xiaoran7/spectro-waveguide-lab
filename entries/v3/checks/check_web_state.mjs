import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appJsPath = path.resolve(__dirname, '../web/app.js');
const stage2JsPath = path.resolve(__dirname, '../web/stage2.js');
const appSource = fs.readFileSync(appJsPath, 'utf8');
const stage2Source = fs.readFileSync(stage2JsPath, 'utf8');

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
    offsetParent: null,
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
    append: () => {},
    before: () => {},
    after: () => {},
    insertAdjacentHTML: () => {},
    toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=',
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
  'globalThis.__test = { getState: () => ({ tab, current, unknown, revision, currentRevision, records }), setState: s => { if ("tab" in s) tab = s.tab; if ("current" in s) current = s.current; if ("unknown" in s) unknown = s.unknown; if ("revision" in s) revision = s.revision; if ("currentRevision" in s) currentRevision = s.currentRevision; if ("records" in s) records = s.records; }, render, renderRecognition, clearUnknown, hasFreshResult };\n'
);

const storage = new Map();
let uuidCounter = 0;
const context = {
  console,
  setTimeout,
  clearTimeout,
  crypto: { randomUUID: () => `test-uuid-${++uuidCounter}` },
  localStorage: {
    getItem: k => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
  },
  window: { devicePixelRatio: 1, addEventListener: () => {} },
  document: {
    querySelector: sel => getEl(sel),
    querySelectorAll: () => [],
    createElement: tag => makeElement(tag),
  },
  fetch: async () => ({ ok: false, json: async () => ({}) }),
  // Minimal stage1 globals expected by stage2.js
  stageResults: {},
  stageRun: async () => {},
  renderStage: () => {},
};
context.globalThis = context;
vm.createContext(context);
vm.runInContext(instrumentedSource, context, { filename: 'app.js' });

// Wire the real #save handler from app.js before loading stage2.js so stage2.js wraps it identically to production.
vm.runInContext(`
  $('#save').onclick = () => {
    if (!hasFreshResult()) { status('请等待有效计算完成。', true); return false; }
    records.unshift({ schema: 'spectra.record.v1', time: new Date().toISOString(), tab, note: $('#record-note').value, result: current, doubleSlit: slitData, comparison, unknown: tab === 'recognition' ? unknown : null });
    persist(); renderRecords(); status('已记录参数、曲线与计算结果。'); return true;
  };
`, context);
vm.runInContext(stage2Source + '\nglobalThis.__stage2 = { getJournal: () => experimentJournal, legacyJournalResult };\n', context, { filename: 'stage2.js' });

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

// 5. Regression (stage2.js #save): unknown sample generated at density=300 preserved after sidebar switches to density=600.
const unknownDensity300Data = { x_mm: [5, 15], wavelength_nm: [589.0, 589.6], intensity: [0.9, 1.0] };
const unknownDensity300 = {
  token: 'tok-d300',
  parameters: { order: 1, density: 300, slit: 0.2 },
  data: unknownDensity300Data,
  recognition: {
    label: '钠灯',
    scores: [{ name: '钠灯', score: 0.997 }],
    method: 'cosine',
    peaks: [{ wavelength_nm: 589.0, intensity: 1.0, pixel: 420 }],
  },
};
api.setState({ tab: 'recognition', current: currentOrder1, unknown: unknownDensity300, revision: 4, currentRevision: 4 });
getEl('#save').onclick();
let journal = context.__stage2.getJournal();
assert.strictEqual(journal.length, 1, 'stage2 #save must add an entry to experimentJournal');
assert.strictEqual(journal[0].result.sample_kind, 'unknown');
assert.strictEqual(journal[0].result.parameters.density, 300, 'Unified history must persist unknown sample density (300), not current (600)');
assert.strictEqual(journal[0].result.recognition.label, '钠灯', 'Unified history must persist unknown sample recognition, not known source');
assert.strictEqual(journal[0].result.data, unknownDensity300Data, 'Unified history data must match unknown.data');
assert.strictEqual(journal[0].result.displayed_data, unknownDensity300Data, 'Unified history displayed_data must match unknown.data');

// 6. Regression (stage2.js #save): zero-order unknown sample (recognition === null, density=300) saved after switching to order=1, density=600.
const zeroOrderUnknownD300 = {
  token: 'tok-zero-d300',
  parameters: { order: 0, density: 300 },
  data: zeroOrderUnknownData,
  recognition: null,
  answer: { answer: '钠灯', id: 'sodium' },
};
api.setState({ tab: 'recognition', current: currentOrder1, unknown: zeroOrderUnknownD300, revision: 5, currentRevision: 5 });
getEl('#save').onclick();
journal = context.__stage2.getJournal();
assert.strictEqual(journal[0].result.sample_kind, 'unknown');
assert.strictEqual(journal[0].result.parameters.order, 0, 'Zero-order unknown history entry must preserve order=0');
assert.strictEqual(journal[0].result.parameters.density, 300, 'Zero-order unknown history entry must preserve density=300');
assert.strictEqual(journal[0].result.recognition, null, 'Zero-order unknown history entry must preserve recognition=null');
assert.strictEqual(journal[0].result.data, zeroOrderUnknownData);
assert.strictEqual(journal[0].result.displayed_data, zeroOrderUnknownData);
assert.deepStrictEqual(journal[0].result.answer, { answer: '钠灯', id: 'sodium' }, 'Revealed answer should be preserved when present');

// 7. Known recognition save (unknown === null) still records current's parameters, recognition, and data.
api.setState({ tab: 'recognition', current: currentOrder1, unknown: null, revision: 6, currentRevision: 6 });
getEl('#save').onclick();
journal = context.__stage2.getJournal();
assert.strictEqual(journal[0].result.parameters.density, 600);
assert.strictEqual(journal[0].result.recognition.label, '汞灯');
assert.strictEqual(journal[0].result.data, knownData);
assert.strictEqual(journal[0].result.displayed_data, knownData);

console.log('Web state checks passed: zero-order unknown recognition isolation, non-zero unknown isolation, known restore, fresh-result revision gate, stage2 unified history unknown persistence');
