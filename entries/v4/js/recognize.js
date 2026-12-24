/* ============================================================
   智能光谱识别
   - 将仪器输出的 +1 级光谱与"经同一仪器参数合成"的参考谱
     重采样到公共波长网格后比较。
   - 综合评分：0.5·归一化互相关 + 0.3·谱线匹配 + 0.2·(1−归一化RMSE)
   - 低分时输出"拒识"，用于未知类别测试。
   ============================================================ */
(function (global) {
  'use strict';

  const S = global.SPEC = global.SPEC || {};

  const MAX_PARAM_CACHE = 8;
  const MAX_VEC_CACHE = 8;
  const templateCache = new Map();
  const continuumIds = new WeakMap();
  let nextContinuumId = 1;

  function paramCacheKey(p) {
    return [
      p.linesPerMm,
      p.illumWidthMm,
      p.slitWidthMm,
      p.distanceMm,
      p.detectorWidthMm,
      p.samples,
      p.centerNm,
      p.includeSecondOrder ? 1 : 0
    ].join('|');
  }

  function sourceCacheKey(src) {
    if (!src) return '';
    let contId = 0;
    if (typeof src.continuum === 'function') {
      contId = continuumIds.get(src.continuum);
      if (!contId) {
        contId = nextContinuumId++;
        continuumIds.set(src.continuum, contId);
      }
    }
    const lines = Array.isArray(src.lines) ? src.lines : [];
    let lineSig = '';
    for (let i = 0; i < lines.length; i++) {
      if (i > 0) lineSig += ',';
      lineSig += lines[i].nm + ':' + lines[i].I;
    }
    return (src.id || '') + '|' + contId + '|' + lineSig;
  }

  function getCachedTemplateEntry(p, src) {
    const pKey = paramCacheKey(p);
    let srcMap = templateCache.get(pKey);
    if (!srcMap) {
      if (templateCache.size >= MAX_PARAM_CACHE) {
        const oldestKey = templateCache.keys().next().value;
        templateCache.delete(oldestKey);
      }
      srcMap = new Map();
      templateCache.set(pKey, srcMap);
    }
    const sKey = sourceCacheKey(src);
    let entry = srcMap.get(sKey);
    if (!entry) {
      const p0 = Object.assign({}, p, { noise: 0 });
      const tpl = S.physics.computeDetector(p0, src, { seed: 11 });
      entry = { tpl: tpl, vecs: new Map() };
      srcMap.set(sKey, entry);
    }
    return entry;
  }

  function getCachedRefVec(entry, domain, step) {
    const vKey = domain.lo + '|' + domain.hi + '|' + step;
    let vec = entry.vecs.get(vKey);
    if (!vec) {
      if (entry.vecs.size >= MAX_VEC_CACHE) {
        const oldestKey = entry.vecs.keys().next().value;
        entry.vecs.delete(oldestKey);
      }
      vec = gridVector(entry.tpl, domain, step);
      entry.vecs.set(vKey, vec);
    }
    return vec;
  }

  function getReferenceTemplate(p, src) {
    const tpl = getCachedTemplateEntry(p, src).tpl;
    return Object.assign({}, tpl, {
      yMm: tpl.yMm.slice(),
      lambdaNm: tpl.lambdaNm.slice(),
      intensity: tpl.intensity.slice(),
      peaks: tpl.peaks.slice(),
      markers: tpl.markers.slice()
    });
  }

  function validRange(xs) {
    let start = 0;
    const n = xs.length;
    while (start < n && !Number.isFinite(xs[start])) start++;
    let end = n - 1;
    while (end >= 0 && !Number.isFinite(xs[end])) end--;
    return { start: start, end: end };
  }

  function interpDetector(det, lam) {
    const xs = det.lambdaNm;
    const ys = det.intensity;
    const r = validRange(xs);
    if (r.end <= r.start) return null;
    if (lam < xs[r.start] || lam > xs[r.end]) return null;
    let lo = r.start, hi = r.end;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= lam) lo = mid; else hi = mid;
    }
    const span = xs[hi] - xs[lo];
    if (!(span > 0)) return ys[lo];
    const t = (lam - xs[lo]) / span;
    return ys[lo] + (ys[hi] - ys[lo]) * t;
  }

  function domainOf(det) {
    const r = validRange(det.lambdaNm);
    const xs = det.lambdaNm;
    if (r.end <= r.start) return null;
    const lo = Math.max(S.sources.VIS_MIN, xs[r.start] + 0.25);
    const hi = Math.min(S.sources.VIS_MAX, xs[r.end] - 0.25);
    if (!(hi > lo)) return null;
    return { lo: lo, hi: hi, width: hi - lo };
  }

  function gridVector(det, domain, step) {
    step = step || 1;
    const n = Math.floor(domain.width / step) + 1;
    const out = new Float64Array(n);
    let max = 0;
    for (let i = 0; i < n; i++) {
      const lam = domain.lo + i * step;
      const v = interpDetector(det, lam);
      out[i] = v == null ? 0 : Math.max(0, v);
      if (out[i] > max) max = out[i];
    }
    if (max > 0) for (let i = 0; i < n; i++) out[i] /= max;
    return out;
  }

  function compareVectors(a, b) {
    const n = Math.min(a.length, b.length);
    if (!n) return { ncc: 0, nrmse: 1 };
    let ma = 0, mb = 0;
    for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
    ma /= n; mb /= n;
    let sab = 0, saa = 0, sbb = 0, se = 0;
    for (let i = 0; i < n; i++) {
      const da = a[i] - ma, db = b[i] - mb;
      sab += da * db; saa += da * da; sbb += db * db;
      se += (a[i] - b[i]) * (a[i] - b[i]);
    }
    const ncc = (saa > 1e-12 && sbb > 1e-12) ? sab / Math.sqrt(saa * sbb) : 0;
    const nrmse = Math.sqrt(se / n);
    return { ncc: ncc, nrmse: nrmse };
  }

  function nearestLine(lines, lam) {
    let best = null, bd = Infinity;
    for (let i = 0; i < lines.length; i++) {
      const d = Math.abs(lines[i].nm - lam);
      if (d < bd) { bd = d; best = lines[i]; }
    }
    return { line: best, dist: bd };
  }

  function nearestPeak(peaks, lam) {
    let best = null, bd = Infinity;
    for (let i = 0; i < peaks.length; i++) {
      const d = Math.abs(peaks[i].x - lam);
      if (d < bd) { bd = d; best = peaks[i]; }
    }
    return { peak: best, dist: bd };
  }

  function peakScoreFor(det, src, p, domain) {
    const refLines = (src.lines || []).filter(function (l) {
      return l.nm >= domain.lo && l.nm <= domain.hi && l.I > 0;
    });
    if (!refLines.length) return { score: null, precision: null, coverage: null, toleranceNm: null };
    const maxRef = refLines.reduce(function (m, l) { return Math.max(m, l.I); }, 0);
    const maxPeak = det.peaks.reduce(function (m, pk) { return Math.max(m, pk.intensity); }, 0);
    const measured = det.peaks.filter(function (pk) {
      return pk.x >= domain.lo && pk.x <= domain.hi && pk.intensity >= 0.03 * maxPeak;
    });
    const inst = S.physics.instrument(p, (domain.lo + domain.hi) / 2, 1);
    const tol = Math.max(2.5, 1.5 * (Number.isFinite(inst.dLam) ? inst.dLam : 0));

    let totalW = 0, matchedW = 0;
    for (let i = 0; i < measured.length; i++) {
      const w = measured[i].intensity;
      totalW += w;
      const m = nearestLine(refLines, measured[i].x);
      if (m.line && m.dist <= tol) matchedW += w;
    }
    const precision = totalW > 0 ? matchedW / totalW : 0;

    let refW = 0, covW = 0;
    for (let i = 0; i < refLines.length; i++) {
      const l = refLines[i];
      if (l.I < 0.15 * maxRef) continue;
      refW += l.I;
      const m = nearestPeak(measured, l.nm);
      if (m.peak && m.dist <= tol) covW += l.I;
    }
    const coverage = refW > 0 ? covW / refW : 1;
    return {
      score: 0.6 * precision + 0.4 * coverage,
      precision: precision,
      coverage: coverage,
      toleranceNm: tol
    };
  }

  function recognize(det, p, sourceList) {
    const srcs = sourceList || S.sources.ALL;
    const domain = domainOf(det);
    if (!domain) {
      return { scores: [], best: null, reject: true, reason: '探测器无有效波长范围', domain: null, evidence: [] };
    }
    const measuredVec = gridVector(det, domain, 1);
    const scores = [];
    for (let i = 0; i < srcs.length; i++) {
      const src = srcs[i];
      const entry = getCachedTemplateEntry(p, src);
      const refVec = getCachedRefVec(entry, domain, 1);
      const cmp = compareVectors(measuredVec, refVec);
      const ps = peakScoreFor(det, src, p, domain);
      const peakPart = ps.score == null ? 0.5 : ps.score;
      const total = S.physics.clamp(0.5 * cmp.ncc + 0.3 * peakPart + 0.2 * (1 - cmp.nrmse), 0, 1);
      scores.push({
        id: src.id,
        name: src.name,
        note: src.note,
        score: total,
        ncc: cmp.ncc,
        nrmse: cmp.nrmse,
        peakScore: ps.score,
        precision: ps.precision,
        coverage: ps.coverage,
        toleranceNm: ps.toleranceNm
      });
    }
    scores.sort(function (a, b) { return b.score - a.score; });
    const best = scores[0] || null;
    const reject = !best || best.score < 0.55;
    const evidence = [];
    if (best) {
      const src = srcs.filter(function (s) { return s.id === best.id; })[0];
      if (src && src.lines && src.lines.length) {
        const maxI = det.peaks.reduce(function (m, pk) { return Math.max(m, pk.intensity); }, 0);
        const tol = best.toleranceNm || 3;
        det.peaks.forEach(function (pk) {
          if (pk.x < domain.lo || pk.x > domain.hi) return;
          if (pk.intensity < 0.05 * maxI) return;
          const m = nearestLine(src.lines, pk.x);
          if (m.line && m.dist <= tol) {
            evidence.push({
              peakNm: pk.x,
              lineNm: m.line.nm,
              errorNm: pk.x - m.line.nm,
              intensity: pk.intensity
            });
          }
        });
      }
    }
    return {
      scores: scores,
      best: best,
      reject: reject,
      reason: reject ? '最佳匹配度低于拒识阈值 55%' : '',
      domain: domain,
      evidence: evidence.slice(0, 10)
    };
  }

  function makeUnknown(p, source, rng) {
    const clone = S.sources.clone(source);
    (clone.lines || []).forEach(function (line) {
      line.I = line.I * (0.8 + 0.4 * rng());
      line.nm = line.nm + (rng() * 2 - 1) * 0.15;
    });
    const seed = Math.floor(rng() * 1e9);
    const det = S.physics.computeDetector(p, clone, { seed: seed });
    return { source: clone, det: det };
  }

  function runBlindTest(p, count, seed, sourceList) {
    const srcs = sourceList || S.sources.ALL;
    const n = Math.max(1, Math.round(count || 10));
    const rng = S.physics.mulberry32(seed == null ? 2026 : seed);
    const trials = [];
    let correctCount = 0;
    for (let i = 0; i < n; i++) {
      const truth = srcs[Math.floor(rng() * srcs.length) % srcs.length];
      const unknown = makeUnknown(p, truth, rng);
      const { lambdaNm, intensity, peaks } = unknown.det;
      const res = recognize({ lambdaNm, intensity, peaks }, p, srcs);
      const correct = !res.reject && res.best && res.best.id === truth.id;
      if (correct) correctCount++;
      trials.push({
        index: i + 1,
        truthId: truth.id,
        truthName: truth.name,
        predictedId: res.best ? res.best.id : null,
        predictedName: res.best ? res.best.name : '—',
        score: res.best ? res.best.score : 0,
        rejected: res.reject,
        correct: !!correct
      });
    }
    return {
      trials: trials,
      count: n,
      correct: correctCount,
      accuracy: correctCount / n,
      seed: seed == null ? 2026 : seed
    };
  }

  S.recognize = {
    interpDetector: interpDetector,
    domainOf: domainOf,
    gridVector: gridVector,
    compareVectors: compareVectors,
    getReferenceTemplate: getReferenceTemplate,
    recognize: recognize,
    makeUnknown: makeUnknown,
    runBlindTest: runBlindTest
  };
})(typeof window !== 'undefined' ? window : globalThis);
