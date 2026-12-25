/* Node 验收测试：node tests/verify.cjs
   覆盖任务书量化指标中的物理与识别关键项。 */
'use strict';

require('../js/sources.js');
require('../js/physics.js');
require('../js/recognize.js');

const P = globalThis.SPEC.physics;
const R = globalThis.SPEC.recognize;
const SRC = globalThis.SPEC.sources;

let failures = 0;
const log = [];
function check(name, cond, detail) {
  const ok = !!cond;
  if (!ok) failures++;
  log.push({ name, ok, detail: detail == null ? '' : detail });
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  — ' + detail : ''));
}

function relErr(a, b) { return Math.abs(a - b) / Math.abs(b) * 100; }
function base(over) {
  return P.buildParams(Object.assign({
    linesPerMm: 600, illumWidthMm: 20, slitWidthMm: 0.10,
    distanceMm: 200, detectorWidthMm: 60, samples: 2048,
    centerNm: 580, noise: 0
  }, over || {}));
}
function lineSource(pairs) {
  return { id: 't', name: 't', kind: 'line', lines: pairs.map(([nm, I]) => ({ nm, I: I == null ? 100 : I })) };
}

/* 1. 默认覆盖可见光 */
{
  const p = base();
  const cov = P.coverage(p);
  check('默认参数覆盖 380–780 nm', cov.coversVisible,
    'lo=' + cov.lo.toFixed(1) + ' hi=' + cov.hi.toFixed(1));
}

/* 2. 光栅角与谱线位置：5 个波长 */
{
  const p = base({ detectorWidthMm: 100 });
  const cases = [[450, 450], [500, 500], [550, 550], [600, 600], [650, 650]];
  const src = lineSource(cases.map(c => [c[1], 100]));
  const det = P.computeDetector(p, src, { seed: 1 });
  let maxAng = 0, maxPos = 0;
  for (const [, lam] of cases) {
    const pk = P.nearestPeak(det.peaks, lam, 3);
    if (!pk) { maxAng = 999; maxPos = 999; continue; }
    const ySim = -p.detectorWidthMm / 2 + (pk.subIndex + 0.5) * p.pixelWidthMm;
    const thT = Math.asin(lam * 1e-6 / p.dMm);
    const thS = p.thetaC + Math.atan(ySim / p.distanceMm);
    maxAng = Math.max(maxAng, relErr(thS, thT));
    const yT = p.distanceMm * Math.tan(thT - p.thetaC);
    maxPos = Math.max(maxPos, relErr(ySim, yT));
  }
  check('衍射角理论—仿真（5 组，≤5%）', maxAng <= 5, 'max err=' + maxAng.toFixed(3) + '%');
  check('谱线位置理论—仿真（≤5%）', maxPos <= 5, 'max err=' + maxPos.toFixed(3) + '%');
}

/* 3. 级次合法性 */
{
  const p = base({ linesPerMm: 1000 });
  const ok1 = P.yForLambda(p, 700, 3) === null;
  const ok2 = P.yForLambda(p, 400, 2) !== null;
  const gs = P.gratingScreen({ wavelengthNm: 780, linesPerMm: 1000, distanceMm: 200, screenWidthMm: 400, samples: 3000 });
  const row2 = gs.rows.find(r => r.m === 2);
  check('|mλ/d|>1 的级次被判定为无效', ok1 && !row2.valid, 'm=3@700nm/1000lpm; m=2@780nm');
  check('合法级次正常计算', ok2, 'm=2@400nm/1000lpm');

  const gs2 = P.gratingScreen({ wavelengthNm: 589, linesPerMm: 600, distanceMm: 200, screenWidthMm: 500, samples: 4000 });
  let maxErr = 0;
  for (const row of gs2.rows) {
    if (row.inside && Number.isFinite(row.errorPct)) maxErr = Math.max(maxErr, row.errorPct);
  }
  check('单色光各衍射级位置（≤5%）', maxErr <= 5, 'max err=' + maxErr.toFixed(3) + '%');
}

/* 4. 双缝条纹间距 */
{
  const ds = P.doubleSlit({
    wavelengthNm: 632.8, separationMm: 0.25, distanceMm: 1500,
    screenWidthMm: 40, samples: 4000, slitWidthMm: 0.03
  });
  check('双缝条纹间距 Δx=λL/d（≤5%）', ds.errorPct <= 5,
    'theory=' + ds.theorySpacing.toFixed(3) + ' mm, measured=' + ds.measuredSpacing.toFixed(3) + ' mm, err=' + ds.errorPct.toFixed(2) + '%');
}

/* 5. 分辨本领与狭缝影响 */
{
  const narrow = P.buildParams({
    linesPerMm: 1000, illumWidthMm: 30, slitWidthMm: 0.05,
    distanceMm: 200, detectorWidthMm: 6, samples: 2048,
    centerNm: 589.3, noise: 0
  });
  const wide = Object.assign({}, narrow, { slitWidthMm: 0.60 });
  const a = P.measureDoublet(narrow, 589.00, 589.59);
  const b = P.measureDoublet(wide, 589.00, 589.59);
  check('钠双线在窄狭缝下可分辨', a.resolved, 'FWHM=' + a.fwhmTheory.toFixed(3) + ' nm, dip=' + (a.dip == null ? '—' : a.dip.toFixed(3)));
  check('宽狭缝下钠双线不可分辨（方向正确）', !b.resolved, 'FWHM=' + b.fwhmTheory.toFixed(3) + ' nm');
}

/* 6. 距离缩放 */
{
  const p1 = base({ distanceMm: 200, detectorWidthMm: 100 });
  const p2 = base({ distanceMm: 100, detectorWidthMm: 100 });
  const src = lineSource([[650, 100]]);
  const d1 = P.computeDetector(p1, src, { seed: 2 });
  const d2 = P.computeDetector(p2, src, { seed: 3 });
  const k1 = P.nearestPeak(d1.peaks, 650, 3);
  const k2 = P.nearestPeak(d2.peaks, 650, 3);
  const y1 = -50 + (k1.subIndex + 0.5) * (100 / 2048);
  const y2 = -50 + (k2.subIndex + 0.5) * (100 / 2048);
  const ratio = y1 / y2;
  check('距离缩放 y∝L（≤5%）', Math.abs(ratio - 2) / 2 * 100 <= 5, 'ratio=' + ratio.toFixed(4));
}

/* 7. 采样与确定性 */
{
  const p = base({ samples: 512, noise: 0.01 });
  const a = P.computeDetector(p, SRC.get('mercury'), { seed: 42 });
  const b = P.computeDetector(p, SRC.get('mercury'), { seed: 42 });
  const c = P.computeDetector(p, SRC.get('mercury'), { seed: 43 });
  let same = a.intensity.length === 512 && a.intensity.length === b.intensity.length;
  for (let i = 0; i < a.intensity.length && same; i++) if (a.intensity[i] !== b.intensity[i]) same = false;
  let differ = false;
  for (let i = 0; i < a.intensity.length && !differ; i++) if (a.intensity[i] !== c.intensity[i]) differ = true;
  check('采样点数与数组长度一致', a.intensity.length === 512 && a.lambdaNm.length === 512);
  check('固定种子结果可复现', same);
  check('不同种子噪声不同', differ);
}

/* 8. 连续谱物理趋势 */
{
  const inc = SRC.get('incandescent');
  const i400 = inc.continuum(400), i750 = inc.continuum(750);
  check('白炽灯连续谱可见区趋势合理', i750 > i400 * 1.5,
    'I(750)/I(400)=' + (i750 / i400).toFixed(2));
}

/* 9. 盲测识别 */
{
  const p = base({ noise: 0.005, detectorWidthMm: 60 });
  const run = R.runBlindTest(p, 10, 123456);
  check('低噪声盲测 10 次正确率 ≥80%', run.accuracy >= 0.8,
    'correct=' + run.correct + '/' + run.count + ' (' + (run.accuracy * 100).toFixed(0) + '%)');
  if (run.accuracy < 0.8) {
    run.trials.forEach(t => console.log('   trial', t.index, t.truthName, '→', t.predictedName, t.score.toFixed(3)));
  }
}

/* 10. 验证套件 */
{
  const v = P.runValidation();
  const measurable = v.rows.filter(r => r.group !== '分辨本领');
  const bad = v.rows.filter(r => !r.pass);
  check('模型验证 ≥6 组可判定对照', measurable.length >= 6, 'rows=' + measurable.length);
  check('模型验证全部相对误差 ≤5%', bad.length === 0,
    bad.map(r => r.group + '/' + r.name + ' ' + (Number.isFinite(r.errorPct) ? r.errorPct.toFixed(2) + '%' : 'NaN')).join('; ') || 'all pass');
  v.rows.forEach(r => {
    if (!r.pass) console.log('   failing:', JSON.stringify(r));
  });
}

/* 11. 双线只覆盖一部分不能报分辨；覆盖范围跨过 0° 时仍可反演有效像元。 */
{
  const p = base({ centerNm: 525, detectorWidthMm: 10, linesPerMm: 1000, distanceMm: 300 });
  const r = P.measureDoublet(p, 500, 550);
  check('双线中心在窗内不代表两条谱线都被覆盖', !r.covered && !r.resolved && r.dip == null);
  const wide = base({ distanceMm: 100, detectorWidthMm: 200, linesPerMm: 300 });
  check('探测器跨过正入射方向不产生虚假零波长', P.coverage(wide).lo === null && Number.isNaN(P.lambdaAtY(wide, -100, 1)));
}

/* 12. 波导解析边界、镜像和独立角度扫描。 */
require('../js/waveguide.js');
{
  const solve = globalThis.SPEC.waveguide.solve;
  const params = { period: 400, index: 1.8, incidence: 0, ambient: -50, order: 1 };
  const s = solve(params), mirror = solve({ ...params, order: -1, ambient: 50 });
  const expected = (Math.asin(1.8 - 635 / 400) - Math.asin(1 - 450 / 400)) * 180 / Math.PI;
  check('三色均导通且视场解析值一致', s.rows.every(r => r.state === '导通') && Math.abs(s.fov - expected) < 1e-9, s.fov.toFixed(4) + '°');
  check('反转级次和入射方向得到镜像', Math.abs(s.lo + mirror.hi) < 1e-9 && s.rows.every((r, i) => Math.abs(r.theta + mirror.rows[i].theta) < 1e-9 && Math.abs(r.exit + mirror.rows[i].exit) < 1e-9));
  check('临界角等号判为漏出，掠射等号判为截止', solve({ ...params, period: 450 }).rows[0].state === '漏出' && solve({ ...params, index: 635 / 400 }).rows[2].state === '截止');
  check('空气侧无传播级次时不输出伪角度', solve({ ...params, ambient: 0 }).rows.every(r => r.exit === null));
  check('无共同视场时宽度为零', solve({ ...params, period: 350, index: 1.5 }).fov === 0);
  let errors = 0;
  for (const order of [-1, 1]) for (const period of [350, 400, 500]) for (const index of [1.5, 1.8, 2]) {
    for (let incidence = -89; incidence <= 89; incidence++) {
      const test = solve({ ...params, order, period, index, incidence });
      if ((incidence > test.lo && incidence < test.hi) !== test.rows.every(r => r.state === '导通')) errors++;
    }
  }
  check('3222 组波导视场区间与逐色导通条件相符', errors === 0, errors + ' discrepancies');
}

/* 13. 显示采样、探测边界、空谱和拒识。 */
require('../js/plot.js');
{
  const pixel = globalThis.SPEC.plot.strongestPixel;
  const xs = Array(2048).fill(0);
  xs[1037] = 1;
  check('窄谱线在缩放光谱带中保留真实峰值像元', [301, 640, 1024, 2048, 2400].every(w =>
    Array.from({ length: w }, (_, x) => pixel(xs, x, w)).includes(1037)));
  const wide = base({ centerNm: 780, linesPerMm: 1000, distanceMm: 100, detectorWidthMm: 200 });
  const c = P.coverage(wide);
  const valid = P.computeDetector(wide, SRC.get('mercury')).lambdaNm.filter(Number.isFinite);
  check('探测器跨过掠射角仍覆盖可见光，有效边界与实际像元一致', c.hi === null && c.coversVisible &&
    Math.abs(c.sampledLo - valid[0]) < 1e-9 && Math.abs(c.sampledHi - valid[valid.length - 1]) < 1e-9);
  const p = base({ noise: 0.005 });
  const invalid = SRC.makeCustom([{ nm: 349, I: 10 }, { nm: 500, I: 0 }, { nm: 600, I: 1001 }, { nm: 1101, I: 10 }]);
  const dark = P.computeDetector(p, invalid);
  check('超限和零强度自定义谱线不产生信号', invalid.lines.length === 0 && dark.intensity.every(v => v === 0));
  check('空谱和库外单色光均拒识', R.recognize(dark, p).reject && R.recognize(P.computeDetector(p, SRC.makeCustom([{ nm: 510, I: 50 }])), p).reject);
  const first = P.computeDetector(p, SRC.get('hydrogen'));
  const masked = { lambdaNm: first.lambdaNm, intensity: first.intensity, peaks: first.peaks };
  check('移除光源标签后仍能识别氢谱', R.recognize(masked, p).best?.id === 'hydrogen');
  const zero = R.runBlindTest(p, 10, 0);
  check('盲测支持种子 0 且结果可复现', zero.seed === 0 && JSON.stringify(zero) === JSON.stringify(R.runBlindTest(p, 10, 0)));
  let invalidWaveguide = false;
  try { globalThis.SPEC.waveguide.solve({ period: 0, index: 1.8, order: 1, incidence: 0, ambient: 0 }); }
  catch (e) { invalidWaveguide = e instanceof RangeError; }
  check('非法光栅周期被拦截', invalidWaveguide);
}

/* 14. 模型验证 CSV 导出：无注释表头与非有限值守卫。 */
require('../js/labs.js');
{
  const formatCSV = globalThis.SPEC.labs.formatValidationCSV;
  const v = P.runValidation();
  const realLines = formatCSV(v.rows).split('\n');
  check('验证 CSV 表头无 # 前缀且列名完整',
    realLines[0].startsWith('# ') &&
    !realLines[1].startsWith('#') &&
    realLines[1] === '分组,对比项,理论值,仿真值,单位,相对误差%,判定',
    realLines[1]);
  check('验证 CSV 正常结果不包含字面量 NaN/Infinity',
    realLines.slice(2).every(line => !/\b(NaN|Infinity)\b/.test(line)));

  const edgeRows = [
    { group: '衍射角', name: 'missing peak', theory: 18.2, sim: NaN, unit: '°', errorPct: NaN, pass: false },
    { group: '谱线位置', name: 'non-finite theory', theory: Infinity, sim: -Infinity, unit: 'mm', errorPct: Infinity, pass: false },
    { group: '谱线位置', name: 'nullish values', theory: null, sim: undefined, unit: 'mm', errorPct: undefined, pass: false },
    { group: '谱线位置', name: 'zero and negative', theory: 0, sim: -12.34, unit: 'mm', errorPct: 0, pass: true }
  ];
  const edgeLines = formatCSV(edgeRows).split('\n');
  check('验证 CSV 非有限 theory/sim/errorPct 序列化为空串',
    edgeLines[2] === '衍射角,missing peak,18.2,,°,,未通过' &&
    edgeLines[3] === '谱线位置,non-finite theory,,,mm,,未通过' &&
    edgeLines[4] === '谱线位置,nullish values,,,mm,,未通过',
    edgeLines.slice(2, 5).join(' | '));
  check('验证 CSV 保留 0 与负有限值',
    edgeLines[5] === '谱线位置,zero and negative,0,-12.34,mm,0.0000,通过',
    edgeLines[5]);
}

/* 15. 0 级衍射、探测器背面光线与非正输入防护。 */
{
  const p = base({ linesPerMm: 600, centerNm: 580, distanceMm: 200 });
  const expectedY0 = -p.distanceMm * Math.tan(p.thetaC);
  const y0 = P.yForLambda(p, 589, 0);
  const disp0 = P.dispersion(p, 589, 0);
  const inst0 = P.instrument(p, 589, 0);
  check('m=0 不被强转为 m=1（lambdaAtY/yForLambda/dispersion/instrument）',
    Number.isNaN(P.lambdaAtY(p, 0, 0)) &&
    Number.isNaN(P.lambdaAtY(p, 0, NaN)) &&
    y0 != null && Math.abs(y0 - expectedY0) < 1e-9 &&
    disp0 === 0 &&
    inst0.Rgrating === 0 &&
    inst0.dispersion === 0 &&
    Number.isNaN(inst0.dLamDiff) &&
    Number.isNaN(inst0.dLamSlit) &&
    Number.isNaN(inst0.dLam) &&
    Number.isNaN(inst0.fwhmMm),
    'y0=' + (y0 == null ? 'null' : y0.toFixed(3)) + ' mm');

  check('省略或传入 null 级次仍默认按 m=1 计算',
    P.lambdaAtY(p, 0) === P.lambdaAtY(p, 0, 1) &&
    P.lambdaAtY(p, 0, null) === P.lambdaAtY(p, 0, 1) &&
    P.yForLambda(p, 589) === P.yForLambda(p, 589, 1) &&
    P.yForLambda(p, 589, null) === P.yForLambda(p, 589, 1) &&
    P.dispersion(p, 589) === P.dispersion(p, 589, 1) &&
    P.instrument(p, 589).dLam === P.instrument(p, 589, 1).dLam);

  const rearP = base({ linesPerMm: 1200, centerNm: 780, distanceMm: 200 });
  check('探测器背面光线被拒（g=1200, centerNm=780, lam=450, m=-1）',
    P.yForLambda(rearP, 450, -1) === null &&
    Number.isNaN(P.dispersion(rearP, 450, -1)) &&
    Number.isNaN(P.instrument(rearP, 450, -1).fwhmMm));

  const grazeP = base({ linesPerMm: 1000 });
  const grazeGs = P.gratingScreen({ wavelengthNm: 1000, linesPerMm: 1000, distanceMm: 200, screenWidthMm: 500, samples: 4000 });
  check('掠射角与非正波长均返回无效值',
    P.yForLambda(grazeP, 1000, 1) === null &&
    Number.isNaN(P.dispersion(grazeP, 1000, 1)) &&
    !grazeGs.rows.find(r => r.m === 1).valid &&
    P.yForLambda(p, 0, 1) === null &&
    P.yForLambda(p, -500, 1) === null &&
    Number.isNaN(P.dispersion(p, 0, 1)) &&
    Number.isNaN(P.dispersion(p, -500, 0)));

  const gs0 = P.gratingScreen({ wavelengthNm: 589, linesPerMm: 600, distanceMm: 200, screenWidthMm: 500, samples: 4000 });
  const row0 = gs0.rows.find(r => r.m === 0);
  check('gratingScreen 0 级相对误差有限且为 0%',
    row0 && row0.valid && row0.inside && Number.isFinite(row0.errorPct) && row0.errorPct === 0,
    'errorPct=' + (row0 ? row0.errorPct : 'missing'));

  function throwsRange(fn) {
    try { fn(); return false; } catch (e) { return e instanceof RangeError; }
  }
  const defParams = P.buildParams({ linesPerMm: undefined });
  const nullParams = P.buildParams({ linesPerMm: null });
  const defGs = P.gratingScreen({ wavelengthNm: undefined, linesPerMm: null });
  check('非正刻线密度或波长抛出 RangeError，省略参数保留默认值',
    throwsRange(() => P.buildParams({ linesPerMm: 0 })) &&
    throwsRange(() => P.buildParams({ linesPerMm: -600 })) &&
    throwsRange(() => P.gratingScreen({ wavelengthNm: 0 })) &&
    throwsRange(() => P.gratingScreen({ wavelengthNm: -589 })) &&
    throwsRange(() => P.gratingScreen({ linesPerMm: 0 })) &&
    throwsRange(() => P.gratingScreen({ linesPerMm: -600 })) &&
    defParams.linesPerMm === 600 &&
    nullParams.linesPerMm === 600 &&
    defGs.wavelengthNm === 589 &&
    defGs.linesPerMm === 600);
}

/* 16. 全屏按钮可见文本与无障碍名称一致（WCAG 2.2 SC 2.5.3 Label in Name）。 */
{
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const rootDir = path.resolve(__dirname, '..');

  function verifyInitialButtonMarkup(html, sourceName) {
    const match = html.match(/<button\b[^>]*\bid="fullscreenBtn"[^>]*>[\s\S]*?<\/button>/);
    if (!match) return { ok: false, detail: sourceName + ': missing #fullscreenBtn' };
    const markup = match[0];
    const spanMatch = markup.match(/<span>([^<]+)<\/span>/);
    const visible = spanMatch ? spanMatch[1].trim() : '';
    const ariaMatch = markup.match(/\baria-label="([^"]*)"/);
    const accName = ariaMatch ? ariaMatch[1].trim() : visible;
    const ok = visible === '进入全屏' && accName.startsWith(visible);
    return { ok, detail: sourceName + ': visible=' + visible + ', name=' + accName };
  }

  function verifySyncFullscreenBehavior(sourceText, sourceName) {
    const match = sourceText.match(/function syncFullscreen\s*\(\)\s*\{[\s\S]*?\n\s*\}/);
    if (!match) return { ok: false, detail: sourceName + ': missing syncFullscreen()' };
    const results = [];
    for (const active of [false, true]) {
      const attrs = new Map();
      const span = { textContent: '' };
      const status = { textContent: 'prev' };
      const fullscreenButton = {
        setAttribute(k, v) { attrs.set(k, String(v)); },
        removeAttribute(k) { attrs.delete(k); },
        getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
        querySelector(sel) { return sel === 'span' ? span : null; }
      };
      const sandbox = {
        document: { fullscreenElement: active ? {} : null },
        fullscreenButton,
        $(id) { return id === 'fullscreenStatus' ? status : { textContent: '' }; },
        scheduleRender() {}
      };
      vm.runInNewContext(match[0] + '\nsyncFullscreen();', sandbox);
      const expectedVisible = active ? '退出全屏' : '进入全屏';
      const visible = span.textContent.trim();
      const ariaLabel = fullscreenButton.getAttribute('aria-label');
      const accName = (ariaLabel == null ? visible : ariaLabel).trim();
      const pressed = fullscreenButton.getAttribute('aria-pressed');
      const ok = visible === expectedVisible && accName.startsWith(visible) && pressed === String(active);
      results.push({ ok, state: active ? 'active' : 'exited', visible, accName });
    }
    const allOk = results.every(r => r.ok);
    const detail = sourceName + ': ' + results.map(r => r.state + '(' + r.visible + ' / ' + r.accName + ')').join(', ');
    return { ok: allOk, detail };
  }

  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(rootDir, 'js/app.js'), 'utf8');
  const singleHtml = fs.readFileSync(path.join(rootDir, '光栅光谱分析虚拟实验室-单文件.html'), 'utf8');

  const initIndex = verifyInitialButtonMarkup(indexHtml, 'index.html');
  const initSingle = verifyInitialButtonMarkup(singleHtml, '单文件.html');
  check('全屏按钮初始标记满足 Label in Name', initIndex.ok && initSingle.ok, initIndex.detail + '; ' + initSingle.detail);

  const appCheck = verifySyncFullscreenBehavior(appJs, 'js/app.js');
  const singleCheck = verifySyncFullscreenBehavior(singleHtml, '单文件.html');
  check('全屏按钮动态状态在 app.js 与单文件包中均满足 Label in Name', appCheck.ok && singleCheck.ok, appCheck.detail + '; ' + singleCheck.detail);

  /* 17. 可滚动数据表无障碍辅助函数与焦点样式（WCAG 2.2 SC 2.1.1 / 2.4.7 / 4.1.2）。 */
  const enhance = globalThis.SPEC.labs.enhanceScrollableTables;
  function makeMockNode(id, initAttrs, prevSiblings) {
    const attrs = new Map(Object.entries(initAttrs || {}));
    return {
      id,
      parentElement: null,
      previousElementSibling: prevSiblings || null,
      matches(sel) { return sel === '.table-wrap'; },
      hasAttribute(k) { return attrs.has(k); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      setAttribute(k, v) { attrs.set(k, String(v)); }
    };
  }
  const v4Ids = ['compareTable', 'grTable', 'wgTable', 'resTable', 'recEvidence', 'blTable', 'valTable', 'engTask1', 'engTask2'];
  const mappedNodes = v4Ids.map(id => makeMockNode(id));
  const headingNode = { tagName: 'H3', textContent: '动态实验表标题', previousElementSibling: null };
  const fallbackNode = makeMockNode('futureTable', {}, headingNode);
  const customNode = makeMockNode('resTable', { 'aria-label': '自定义表名' });
  const mockRoot = { querySelectorAll(sel) { return sel === '.table-wrap' ? [...mappedNodes, fallbackNode, customNode] : []; } };
  enhance(mockRoot);
  enhance(mockRoot);
  check('v4 全部 9 个 .table-wrap 容器均注入 tabindex/role/中文 aria-label',
    mappedNodes.every(n => n.getAttribute('tabindex') === '0' && n.getAttribute('role') === 'region' && Boolean(n.getAttribute('aria-label'))),
    mappedNodes.map(n => n.id + '=' + n.getAttribute('aria-label')).join('; '));
  check('enhanceScrollableTables 支持最近标题回退并幂等保留自定义标签',
    fallbackNode.getAttribute('aria-label') === '动态实验表标题' &&
    customNode.getAttribute('aria-label') === '自定义表名',
    'fallback=' + fallbackNode.getAttribute('aria-label') + ', custom=' + customNode.getAttribute('aria-label'));

  const stylesCss = fs.readFileSync(path.join(rootDir, 'styles.css'), 'utf8');
  const focusRe = /\.table-wrap:focus-visible\s*\{[^}]*outline:[^}]*var\(--cyan\)/;
  check('v4 styles.css 与单文件包均包含 .table-wrap:focus-visible 焦点样式',
    focusRe.test(stylesCss) && focusRe.test(singleHtml));
}

/* 17. 参考谱模板缓存：调用次数、JSON 一致性、失效与防篡改。 */
{
  const origCompute = P.computeDetector;
  let calls = 0;
  P.computeDetector = function () {
    calls++;
    return origCompute.apply(this, arguments);
  };
  try {
    const pCold = base({ slitWidthMm: 0.123, noise: 0.005 });
    const count = 12;
    calls = 0;
    const runCold = R.runBlindTest(pCold, count, 2026);
    const coldCalls = calls;
    calls = 0;
    const runWarm = R.runBlindTest(pCold, count, 2026);
    const warmCalls = calls;
    check('盲测冷缓存仅调用 count+srcs.length 次 computeDetector，热缓存仅调用 count 次且 JSON 完全一致',
      coldCalls === count + SRC.ALL.length &&
      warmCalls === count &&
      JSON.stringify(runCold) === JSON.stringify(runWarm),
      'cold=' + coldCalls + ', warm=' + warmCalls);

    const pNoisy = base({ slitWidthMm: 0.123, noise: 0.03 });
    const sampleDet = origCompute(pNoisy, SRC.get('mercury'), { seed: 77 });
    const masked = { lambdaNm: sampleDet.lambdaNm, intensity: sampleDet.intensity, peaks: sampleDet.peaks };
    calls = 0;
    const noisyRes = R.recognize(masked, pNoisy, SRC.ALL);
    check('仅修改 p.noise 不绕过模板缓存',
      calls === 0 && noisyRes.best && noisyRes.best.id === 'mercury',
      'calls=' + calls);

    const pSecond = base({ slitWidthMm: 0.123, noise: 0.005, includeSecondOrder: true });
    calls = 0;
    R.recognize(masked, pSecond, SRC.ALL);
    const secondCalls = calls;
    const pGeom = base({ slitWidthMm: 0.145, noise: 0.005 });
    calls = 0;
    R.recognize(masked, pGeom, SRC.ALL);
    const geomCalls = calls;
    check('修改 includeSecondOrder 或几何参数触发模板缓存重建',
      secondCalls === SRC.ALL.length && geomCalls === SRC.ALL.length,
      'secondOrder=' + secondCalls + ', geom=' + geomCalls);

    const fullRes = R.recognize(masked, pCold, SRC.ALL);
    const cropStart = Math.floor(sampleDet.lambdaNm.length * 0.25);
    const cropEnd = Math.floor(sampleDet.lambdaNm.length * 0.75);
    const croppedDet = {
      lambdaNm: sampleDet.lambdaNm.slice(cropStart, cropEnd),
      intensity: sampleDet.intensity.slice(cropStart, cropEnd),
      peaks: sampleDet.peaks
    };
    calls = 0;
    const cropRes = R.recognize(croppedDet, pCold, SRC.ALL);
    check('波长域变化时复用模板并按新域重采样',
      calls === 0 && cropRes.domain && fullRes.domain &&
      cropRes.domain.lo > fullRes.domain.lo && cropRes.domain.hi < fullRes.domain.hi &&
      cropRes.best && cropRes.best.id === 'mercury',
      'calls=' + calls + ', domain=' + cropRes.domain.lo.toFixed(1) + '–' + cropRes.domain.hi.toFixed(1));

    const fakeH = { id: 'hydrogen', name: '伪氢', kind: 'line', lines: [{ nm: 520, I: 100 }] };
    const fakeDet = origCompute(pCold, fakeH, { seed: 9 });
    calls = 0;
    const fakeRes1 = R.recognize({ lambdaNm: fakeDet.lambdaNm, intensity: fakeDet.intensity, peaks: fakeDet.peaks }, pCold, [fakeH]);
    const customCalls1 = calls;
    fakeH.lines[0].nm = 610;
    calls = 0;
    const fakeRes2 = R.recognize({ lambdaNm: fakeDet.lambdaNm, intensity: fakeDet.intensity, peaks: fakeDet.peaks }, pCold, [fakeH]);
    const customCalls2 = calls;
    check('自定义同名光源与原地修改谱线均不复用旧模板',
      customCalls1 === 1 && customCalls2 === 1 &&
      fakeRes1.best && fakeRes1.best.score > 0.9 &&
      fakeRes2.best && fakeRes2.best.score < fakeRes1.best.score,
      'calls=' + customCalls1 + '/' + customCalls2 + ', score=' + fakeRes1.best.score.toFixed(3) + '→' + fakeRes2.best.score.toFixed(3));

    calls = 0;
    const tpl1 = R.getReferenceTemplate(pCold, SRC.get('hydrogen'));
    const getTplCalls = calls;
    const origLam0 = tpl1.lambdaNm[0];
    const origInt0 = tpl1.intensity[0];
    tpl1.lambdaNm[0] = -999;
    tpl1.intensity[0] = 999;
    calls = 0;
    const tpl2 = R.getReferenceTemplate(pCold, SRC.get('hydrogen'));
    check('getReferenceTemplate 复用缓存且外部原地篡改数组不污染缓存',
      getTplCalls === 0 && calls === 0 &&
      tpl2.lambdaNm[0] === origLam0 && tpl2.intensity[0] === origInt0);

    const sod = SRC.get('sodium');
    const evictParams = [];
    for (let k = 0; k < 9; k++) {
      evictParams.push(base({ centerNm: 501 + k, slitWidthMm: 0.111 }));
      R.getReferenceTemplate(evictParams[k], sod);
    }
    calls = 0;
    R.getReferenceTemplate(evictParams[8], sod);
    const newestCalls = calls;
    calls = 0;
    R.getReferenceTemplate(evictParams[0], sod);
    const oldestCalls = calls;
    check('模板缓存受上限约束（8 组）且满时淘汰最旧条目',
      newestCalls === 0 && oldestCalls === 1,
      'newest=' + newestCalls + ', oldest=' + oldestCalls);
  } finally {
    P.computeDetector = origCompute;
  }
}

/* 18. 负级次波长反演与 doubleSlit/gratingScreen 输入边界守卫。 */
{
  let rtTotal = 0;
  let rtPass = 0;
  let maxErrNm = 0;
  for (const linesPerMm of [300, 600, 1000, 1200]) {
    for (const centerNm of [450, 580, 700]) {
      const p = base({ linesPerMm, centerNm, distanceMm: 200 });
      for (const order of [-1, -2]) {
        for (const lam of [400, 500, 589, 656.28, 750]) {
          const y = P.yForLambda(p, lam, order);
          if (y === null) continue;
          rtTotal++;
          const inv = P.lambdaAtY(p, y, order);
          if (Number.isFinite(inv)) {
            const err = Math.abs(inv - lam);
            maxErrNm = Math.max(maxErrNm, err);
            if (err < 1e-9) rtPass++;
          }
        }
      }
    }
  }
  check('负级次 lambdaAtY 与 yForLambda 精确互逆',
    rtTotal > 0 && rtPass === rtTotal,
    rtPass + '/' + rtTotal + ' pass, max err=' + maxErrNm.toExponential(2) + ' nm');

  const p600 = base({ linesPerMm: 600, centerNm: 580, distanceMm: 200 });
  const negTilt = Object.assign({}, p600, { thetaC: -0.5 });
  const yNeg1 = P.yForLambda(p600, 580, -1);
  const yPos1 = P.yForLambda(p600, 580, 1);
  check('lambdaAtY 拒绝符号不匹配、非有限坐标及越界角',
    Number.isNaN(P.lambdaAtY(p600, 0, -1)) &&
    Number.isNaN(P.lambdaAtY(p600, yPos1, -1)) &&
    Number.isNaN(P.lambdaAtY(p600, yNeg1, 1)) &&
    Number.isNaN(P.lambdaAtY(p600, NaN, -1)) &&
    Number.isNaN(P.lambdaAtY(p600, Infinity, 1)) &&
    Number.isNaN(P.lambdaAtY(p600, -Infinity, -1)) &&
    Number.isNaN(P.lambdaAtY(p600, 0, Infinity)) &&
    Number.isNaN(P.lambdaAtY(p600, 0, -Infinity)) &&
    Number.isNaN(P.lambdaAtY(p600, 1e18, 1)) &&
    Number.isNaN(P.lambdaAtY(negTilt, -1e18, -1)));

  function throwsRange(fn) {
    try { fn(); return false; } catch (e) { return e instanceof RangeError; }
  }
  const dsZeroSlit = P.doubleSlit({ slitWidthMm: 0 });
  const dsDefault = P.doubleSlit({
    wavelengthNm: undefined,
    separationMm: null,
    distanceMm: undefined,
    screenWidthMm: null,
    slitWidthMm: undefined
  });
  check('doubleSlit 拒绝非正/非有限光学几何参数并保留零狭缝与默认值',
    throwsRange(() => P.doubleSlit({ wavelengthNm: 0 })) &&
    throwsRange(() => P.doubleSlit({ wavelengthNm: -632.8 })) &&
    throwsRange(() => P.doubleSlit({ wavelengthNm: NaN })) &&
    throwsRange(() => P.doubleSlit({ separationMm: 0 })) &&
    throwsRange(() => P.doubleSlit({ separationMm: -0.25 })) &&
    throwsRange(() => P.doubleSlit({ separationMm: Infinity })) &&
    throwsRange(() => P.doubleSlit({ distanceMm: 0 })) &&
    throwsRange(() => P.doubleSlit({ distanceMm: -1500 })) &&
    throwsRange(() => P.doubleSlit({ screenWidthMm: 0 })) &&
    throwsRange(() => P.doubleSlit({ screenWidthMm: -40 })) &&
    throwsRange(() => P.doubleSlit({ slitWidthMm: -0.01 })) &&
    throwsRange(() => P.doubleSlit({ slitWidthMm: NaN })) &&
    throwsRange(() => P.doubleSlit({ slitWidthMm: Infinity })) &&
    dsZeroSlit.params.slitWidthMm === 0 &&
    dsZeroSlit.I.every(Number.isFinite) &&
    Number.isFinite(dsZeroSlit.theorySpacing) &&
    dsDefault.params.wavelengthNm === 632.8 &&
    dsDefault.params.separationMm === 0.25 &&
    dsDefault.params.distanceMm === 1500 &&
    dsDefault.params.slitWidthMm === 0.03 &&
    dsDefault.x.length === 3000);

  const gsDefault = P.gratingScreen({
    wavelengthNm: undefined,
    linesPerMm: null,
    distanceMm: undefined,
    screenWidthMm: null
  });
  check('gratingScreen 拒绝非正/非有限屏距与屏宽并保留默认值',
    throwsRange(() => P.gratingScreen({ distanceMm: 0 })) &&
    throwsRange(() => P.gratingScreen({ distanceMm: -200 })) &&
    throwsRange(() => P.gratingScreen({ distanceMm: NaN })) &&
    throwsRange(() => P.gratingScreen({ distanceMm: Infinity })) &&
    throwsRange(() => P.gratingScreen({ screenWidthMm: 0 })) &&
    throwsRange(() => P.gratingScreen({ screenWidthMm: -500 })) &&
    throwsRange(() => P.gratingScreen({ screenWidthMm: NaN })) &&
    throwsRange(() => P.gratingScreen({ screenWidthMm: -Infinity })) &&
    gsDefault.wavelengthNm === 589 &&
    gsDefault.linesPerMm === 600 &&
    gsDefault.distanceMm === 200 &&
    gsDefault.x.length === 4000);
}

/* 19. 演示向导底栏滚动净空与 Esc 焦点保持（WCAG 2.2 SC 2.4.11 / Technique C43）。 */
{
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const rootDir = path.resolve(__dirname, '..');
  const stylesCss = fs.readFileSync(path.join(rootDir, 'styles.css'), 'utf8');
  const appJs = fs.readFileSync(path.join(rootDir, 'js/app.js'), 'utf8');
  const singleHtml = fs.readFileSync(path.join(rootDir, '光栅光谱分析虚拟实验室-单文件.html'), 'utf8');

  const scrollPadDesktopRe = /html\[data-guide-bar="true"\]\s*\{\s*scroll-padding-bottom:\s*var\(--guide-bar-clearance,\s*96px\)/;
  const shellPadDesktopRe = /html\[data-guide-bar="true"\]\s+\.app-shell\s*\{\s*padding-bottom:\s*var\(--guide-bar-clearance,\s*96px\)/;
  const scrollPadMobileRe = /html\[data-guide-bar="true"\]\s*\{\s*scroll-padding-bottom:\s*var\(--guide-bar-clearance,\s*128px\)/;
  const shellPadMobileRe = /html\[data-guide-bar="true"\]\s+\.app-shell\s*\{\s*padding-bottom:\s*var\(--guide-bar-clearance,\s*128px\)/;
  check('v4 styles.css 与单文件包均包含演示向导底栏滚动与布局净空规则',
    scrollPadDesktopRe.test(stylesCss) && shellPadDesktopRe.test(stylesCss) &&
    scrollPadMobileRe.test(stylesCss) && shellPadMobileRe.test(stylesCss) &&
    scrollPadDesktopRe.test(singleHtml) && shellPadDesktopRe.test(singleHtml) &&
    scrollPadMobileRe.test(singleHtml) && shellPadMobileRe.test(singleHtml));

  function verifyGuideBarBehavior(sourceText, sourceName) {
    const syncMatch = sourceText.match(/function syncGuideBarClearance\s*\(\)\s*\{[\s\S]*?\n  \}/);
    const closeMatch = sourceText.match(/function closeGuide\s*\(completed\)\s*\{[\s\S]*?\n  \}/);
    if (!syncMatch || !closeMatch) {
      return { ok: false, detail: sourceName + ': missing syncGuideBarClearance() or closeGuide()' };
    }
    const attrs = new Map();
    const styles = new Map();
    const root = {
      setAttribute(k, v) { attrs.set(k, String(v)); },
      removeAttribute(k) { attrs.delete(k); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      style: {
        setProperty(k, v) { styles.set(k, String(v)); },
        removeProperty(k) { styles.delete(k); },
        getPropertyValue(k) { return styles.has(k) ? styles.get(k) : ''; }
      }
    };
    function makeClassList(initial) {
      const set = new Set(initial || []);
      return {
        add(c) { set.add(c); },
        remove(c) { set.delete(c); },
        contains(c) { return set.has(c); }
      };
    }
    let focused = null;
    const body = { dataset: { navOpen: 'false' } };
    const guideBtn = { id: 'guideBtn', disabled: false, focus() { focused = guideBtn; } };
    const queryBtn = { id: 'queryBtn', disabled: false, focus() { focused = queryBtn; } };
    const barCloseBtn = { id: 'guideBarClose', disabled: false, focus() { focused = barCloseBtn; } };
    const workspaceTitle = { id: 'workspaceTitle', focus() { focused = workspaceTitle; } };
    const guideModal = { classList: makeClassList(['hidden']) };
    const guideBar = {
      classList: makeClassList(),
      contains(el) { return el === barCloseBtn; },
      querySelector(sel) {
        return sel === '.guide-bar' ? { getBoundingClientRect() { return { height: 56 }; } } : null;
      }
    };
    const sandbox = {
      guideMode: 'bar',
      guideCompleted: false,
      guideIndex: 1,
      guideReturnFocus: guideBtn,
      document: { documentElement: root, body, activeElement: queryBtn },
      window: { getComputedStyle() { return { bottom: '16px' }; } },
      $(id) {
        return { guideModal, guideBar, workspaceTitle }[id] || null;
      },
      isGuideActive() { return sandbox.guideMode !== 'closed'; },
      isGuideModalOpen() { return sandbox.guideMode === 'modal'; },
      isElementVisible() { return true; },
      setNavOpen() {}
    };
    vm.runInNewContext(syncMatch[0] + '\n' + closeMatch[0] + '\nsyncGuideBarClearance();', sandbox);
    const activeClearanceOk = root.getAttribute('data-guide-bar') === 'true' &&
      root.style.getPropertyValue('--guide-bar-clearance') === '88px';

    // Case 1: Escape while focus is on main page (#queryBtn) -> keep focus on #queryBtn and clear clearance
    focused = queryBtn;
    sandbox.document.activeElement = queryBtn;
    vm.runInNewContext('closeGuide(false);', sandbox);
    const pageFocusPreserved = focused === queryBtn &&
      root.getAttribute('data-guide-bar') === null &&
      root.style.getPropertyValue('--guide-bar-clearance') === '';

    // Case 2: Closing from inside #guideBar (#guideBarClose) -> restore focus to #guideBtn
    sandbox.guideMode = 'bar';
    sandbox.guideReturnFocus = guideBtn;
    guideBar.classList.remove('hidden');
    focused = barCloseBtn;
    sandbox.document.activeElement = barCloseBtn;
    vm.runInNewContext('closeGuide(false);', sandbox);
    const barCloseRestoresFocus = focused === guideBtn;

    // Case 3: Closing #guideModal -> restore focus to #guideBtn
    sandbox.guideMode = 'modal';
    sandbox.guideReturnFocus = guideBtn;
    guideModal.classList.remove('hidden');
    focused = queryBtn;
    sandbox.document.activeElement = queryBtn;
    vm.runInNewContext('closeGuide(false);', sandbox);
    const modalCloseRestoresFocus = focused === guideBtn;

    const ok = activeClearanceOk && pageFocusPreserved && barCloseRestoresFocus && modalCloseRestoresFocus;
    return {
      ok,
      detail: sourceName + ': clearance=' + activeClearanceOk + ', keepPageFocus=' + pageFocusPreserved +
        ', barCloseRestore=' + barCloseRestoresFocus + ', modalRestore=' + modalCloseRestoresFocus
    };
  }

  const appGuideCheck = verifyGuideBarBehavior(appJs, 'js/app.js');
  const singleGuideCheck = verifyGuideBarBehavior(singleHtml, '单文件.html');
  check('演示向导底栏净空同步与 Esc 焦点保持在 app.js 与单文件包中一致通过',
    appGuideCheck.ok && singleGuideCheck.ok, appGuideCheck.detail + '; ' + singleGuideCheck.detail);
}

console.log('\n' + (failures === 0 ? `ALL ${log.length} TESTS PASSED` : failures + ' TEST(S) FAILED'));
process.exitCode = failures === 0 ? 0 : 1;
