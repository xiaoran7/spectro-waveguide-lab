/* ============================================================
   光谱仪物理引擎
   模型要点（详见 README）：
   - 光栅方程 d sinθ = mλ，d = 1/N（N 为刻线密度，条/mm）
   - 可旋转探测臂：探测器垂直于中心角 θc 的光线，
     平面探测器坐标 y = L·tan(θ − θc)
   - 色散 dy/dλ = L·m / [d·cosθ·cos²(θ−θc)]
   - 仪器展宽近似：Δλ = sqrt(Δλ_狭缝² + Δλ_衍射²)，
     Δλ_狭缝 = b / (dy/dλ)，Δλ_衍射 = λ/(|m|N_eff)，
     线型取等效高斯。像元采样由逐像元积分与峰检测体现。
   - 理想光栅、无闪耀/偏振/像差；狭缝像按 1:1 成像处理。
   ============================================================ */
(function (global) {
  'use strict';

  const S = global.SPEC = global.SPEC || {};
  const VIS_MIN = 380;
  const VIS_MAX = 780;
  const FLUX_SCALE = 0.01; // 谱线相对强度换算到显示强度的比例（任意单位）
  const TWO_PI_SQRT = Math.sqrt(2 * Math.PI);

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function num(v, d) {
    if (v == null) return d;
    const x = Number(v);
    return Number.isFinite(x) ? x : d;
  }
  function assertPositive(v, label) {
    if (v == null) return;
    const x = Number(v);
    if (!Number.isFinite(x) || x <= 0) {
      throw new RangeError(label + '必须为正数');
    }
  }
  function assertNonNegative(v, label) {
    if (v == null) return;
    const x = Number(v);
    if (!Number.isFinite(x) || x < 0) {
      throw new RangeError(label + '必须为非负数');
    }
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gaussianRandom(rng) {
    let u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function buildParams(input) {
    const o = input || {};
    if (o.linesPerMm != null) {
      const rawLpm = Number(o.linesPerMm);
      if (!Number.isFinite(rawLpm) || rawLpm <= 0) {
        throw new RangeError('刻线密度 linesPerMm 必须为正数');
      }
    }
    const linesPerMm = clamp(num(o.linesPerMm, 600), 100, 1500);
    const illumWidthMm = clamp(num(o.illumWidthMm, 20), 1, 60);
    const slitWidthMm = clamp(num(o.slitWidthMm, 0.10), 0.005, 3);
    const distanceMm = clamp(num(o.distanceMm, 200), 20, 1000);
    const detectorWidthMm = clamp(num(o.detectorWidthMm, 60), 5, 400);
    const samples = Math.round(clamp(num(o.samples, 2048), 64, 8192));
    const centerNm = clamp(num(o.centerNm, 580), 300, 1100);
    const noise = clamp(num(o.noise, 0), 0, 0.25);
    const dMm = 1 / linesPerMm;
    let u = centerNm * 1e-6 / dMm;
    if (u > 0.9995) u = 0.9995;
    if (u < 1e-9) u = 1e-9;
    return {
      linesPerMm: linesPerMm,
      illumWidthMm: illumWidthMm,
      slitWidthMm: slitWidthMm,
      distanceMm: distanceMm,
      detectorWidthMm: detectorWidthMm,
      samples: samples,
      centerNm: centerNm,
      noise: noise,
      includeSecondOrder: !!o.includeSecondOrder,
      dMm: dMm,
      thetaC: Math.asin(u),
      pixelWidthMm: detectorWidthMm / samples
    };
  }

  function lambdaAtY(p, yMm, order) {
    order = order == null ? 1 : Number(order);
    const y = Number(yMm);
    if (!Number.isFinite(order) || order === 0 || !Number.isFinite(y)) return NaN;
    const th = p.thetaC + Math.atan(y / p.distanceMm);
    if (!(th > -Math.PI / 2 && th < Math.PI / 2)) return NaN;
    const lamMm = p.dMm * Math.sin(th) / order;
    if (!(Number.isFinite(lamMm) && lamMm > 0)) return NaN;
    return lamMm * 1e6;
  }

  function yForLambda(p, lamNm, order) {
    order = order == null ? 1 : Number(order);
    const lam = Number(lamNm);
    if (!Number.isFinite(order) || !(Number.isFinite(lam) && lam > 0)) return null;
    const u = order * lam * 1e-6 / p.dMm;
    if (!(Math.abs(u) < 1)) return null;
    const th = Math.asin(u);
    if (!(Math.cos(th - p.thetaC) > 1e-6)) return null;
    return p.distanceMm * Math.tan(th - p.thetaC);
  }

  function dispersion(p, lamNm, order) {
    order = order == null ? 1 : Number(order);
    const lam = Number(lamNm);
    if (!Number.isFinite(order) || !(Number.isFinite(lam) && lam > 0)) return NaN;
    const u = order * lam * 1e-6 / p.dMm;
    if (!(Math.abs(u) < 1)) return NaN;
    const th = Math.asin(u);
    const cosD = Math.cos(th - p.thetaC);
    if (!(cosD > 1e-6)) return NaN;
    if (order === 0) return 0;
    const dyDtheta = p.distanceMm / (cosD * cosD);
    const dthetaDlambda = Math.abs(order) * 1e-6 / (p.dMm * Math.max(1e-6, Math.cos(th)));
    return Math.abs(dyDtheta * dthetaDlambda); // mm / nm
  }

  function instrument(p, lamNm, order) {
    order = order == null ? 1 : Number(order);
    const lam = Number(lamNm);
    const disp = dispersion(p, lam, order);
    const Neff = Math.max(1, p.illumWidthMm * p.linesPerMm);
    const Rgrating = Number.isFinite(order) ? Math.abs(order) * Neff : NaN;
    const dLamDiff = Rgrating > 0 && Number.isFinite(lam) && lam > 0 ? lam / Rgrating : NaN;
    const dLamSlit = Rgrating > 0 && disp > 0 ? p.slitWidthMm / disp : NaN;
    const dLam = Rgrating > 0 ? Math.sqrt(dLamSlit * dLamSlit + dLamDiff * dLamDiff) : NaN;
    return {
      Neff: Neff,
      Rgrating: Rgrating,
      dispersion: disp,
      dLamDiff: dLamDiff,
      dLamSlit: dLamSlit,
      dLam: dLam,
      fwhmMm: Rgrating > 0 ? dLam * disp : NaN
    };
  }

  function coverage(p) {
    const loL = lambdaAtY(p, -p.detectorWidthMm / 2, 1);
    const hiL = lambdaAtY(p, p.detectorWidthMm / 2, 1);
    const lo = Number.isFinite(loL) ? loL : null;
    const hi = Number.isFinite(hiL) ? hiL : null;
    const visLo = Math.max(VIS_MIN, lo == null ? VIS_MIN : lo);
    // 探测器右端越过掠射角时，一级谱的有效上界趋近光栅周期。
    const visHi = Math.min(VIS_MAX, hi == null ? p.dMm * 1e6 : hi);
    const overlap = Math.max(0, visHi - visLo);
    // 从两端寻找实际像元中心，排除超出一级衍射角域的无效像元。
    function sampledEdge(sign) {
      for (let i = 0; i < p.samples; i++) {
        const y = sign * (p.detectorWidthMm / 2 - (i + 0.5) * p.pixelWidthMm);
        const nm = lambdaAtY(p, y, 1);
        if (Number.isFinite(nm)) return nm;
      }
      return null;
    }
    return {
      lo: lo,
      hi: hi,
      sampledLo: sampledEdge(-1),
      sampledHi: sampledEdge(1),
      visibleLo: visLo,
      visibleHi: visHi,
      coverageFrac: overlap / (VIS_MAX - VIS_MIN),
      coversVisible: overlap >= (VIS_MAX - VIS_MIN) - 0.75
    };
  }

  function metrics(p) {
    const cov = coverage(p);
    const inst = instrument(p, p.centerNm, 1);
    const samplingNm = p.pixelWidthMm / inst.dispersion;
    return {
      coverage: cov,
      dispersion: inst.dispersion,
      samplingNm: samplingNm,
      fwhmNm: inst.dLam,
      slitNm: inst.dLamSlit,
      diffNm: inst.dLamDiff,
      Rgrating: inst.Rgrating,
      Reff: p.centerNm / inst.dLam,
      Neff: inst.Neff,
      thetaCDeg: p.thetaC * 180 / Math.PI
    };
  }

  function addGaussianLine(arr, pixelW, widthMm, y0, sigma, area) {
    if (!(area > 0) || !(sigma > 0)) return;
    const step = Math.min(pixelW, sigma) * 0.5;
    const kmax = Math.ceil(5 * sigma / step);
    const norm = area * step / (sigma * TWO_PI_SQRT);
    for (let k = -kmax; k <= kmax; k++) {
      const yy = y0 + k * step;
      const val = norm * Math.exp(-0.5 * Math.pow((yy - y0) / sigma, 2));
      if (!(val > 0)) continue;
      const idxF = (yy + widthMm / 2) / pixelW - 0.5;
      const i0 = Math.floor(idxF);
      const frac = idxF - i0;
      if (i0 >= 0 && i0 < arr.length) arr[i0] += val * (1 - frac);
      if (i0 + 1 >= 0 && i0 + 1 < arr.length) arr[i0 + 1] += val * frac;
    }
  }

  function interpAt(arr, xf) {
    const n = arr.length;
    const i0 = Math.max(0, Math.min(n - 2, Math.floor(xf)));
    const t = clamp(xf - i0, 0, 1);
    const a = arr[i0], b = arr[i0 + 1];
    if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
    return a + (b - a) * t;
  }

  function measureFwhm(xs, ys, i) {
    const n = ys.length;
    const half = ys[i] / 2;
    let l = i, r = i;
    while (l > 0 && ys[l - 1] >= half) {
      if (ys[l - 1] > ys[i]) { l = i; break; }
      l--;
    }
    while (r < n - 1 && ys[r + 1] >= half) {
      if (ys[r + 1] > ys[i]) { r = i; break; }
      r++;
    }
    if (l < 1 || r > n - 2) return NaN;
    const yLA = ys[l - 1], yLB = ys[l];
    const xLA = xs[l - 1], xLB = xs[l];
    const yRA = ys[r], yRB = ys[r + 1];
    const xRA = xs[r], xRB = xs[r + 1];
    if (!(yLB !== yLA) || !(yRB !== yRA)) return NaN;
    const tL = clamp((half - yLA) / (yLB - yLA), 0, 1);
    const tR = clamp((half - yRA) / (yRB - yRA), 0, 1);
    const xl = xLA + (xLB - xLA) * tL;
    const xr = xRA + (xRB - xRA) * tR;
    return xr - xl;
  }

  function detectPeaks(xs, ys, opts) {
    opts = opts || {};
    const n = ys.length;
    if (n < 5) return [];
    const minRel = opts.minRel != null ? opts.minRel : 0.02;
    const promRel = opts.promRel != null ? opts.promRel : 0;
    const minSepPix = opts.minSepPix != null ? opts.minSepPix : 2;
    let maxY = 0;
    for (let i = 0; i < n; i++) if (Number.isFinite(ys[i]) && ys[i] > maxY) maxY = ys[i];
    if (!(maxY > 0)) return [];

    const cands = [];
    for (let i = 1; i < n - 1; i++) {
      const y0 = ys[i];
      if (!Number.isFinite(y0)) continue;
      if (!(y0 >= ys[i - 1] && y0 > ys[i + 1])) continue;
      if (y0 < minRel * maxY) continue;
      let lmin = y0, rmin = y0;
      for (let j = i - 1, k = 0; j >= 0 && k < 12; j--, k++) {
        if (ys[j] > y0) break;
        lmin = Math.min(lmin, ys[j]);
      }
      for (let j = i + 1, k = 0; j < n && k < 12; j++, k++) {
        if (ys[j] > y0) break;
        rmin = Math.min(rmin, ys[j]);
      }
      const prom = y0 - Math.max(lmin, rmin);
      if (prom < promRel * maxY) continue;
      cands.push(i);
    }

    const merged = [];
    for (let c = 0; c < cands.length; c++) {
      const i = cands[c];
      const last = merged[merged.length - 1];
      if (last != null && i - last < minSepPix) {
        if (ys[i] > ys[last]) merged[merged.length - 1] = i;
      } else {
        merged.push(i);
      }
    }

    const peaks = [];
    for (let c = 0; c < merged.length; c++) {
      const i = merged[c];
      const yl = ys[i - 1], y0 = ys[i], yr = ys[i + 1];
      const denom = yl - 2 * y0 + yr;
      let sub = i;
      if (denom < -1e-12) {
        const d = 0.5 * (yl - yr) / denom;
        if (Number.isFinite(d) && Math.abs(d) <= 0.75) sub = i + d;
      }
      const x = interpAt(xs, sub);
      if (!Number.isFinite(x)) continue;
      const fwhm = measureFwhm(xs, ys, i);
      peaks.push({
        index: i,
        subIndex: sub,
        x: x,
        lambda: x,
        intensity: y0,
        fwhm: fwhm,
        fwhmNm: fwhm
      });
    }
    return peaks;
  }

  function computeDetector(p, source, opts) {
    opts = opts || {};
    const N = p.samples;
    const W = p.detectorWidthMm;
    const pixelW = W / N;
    const yMm = new Float64Array(N);
    const lambdaNm = new Float64Array(N);
    const raw = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      yMm[i] = -W / 2 + (i + 0.5) * pixelW;
      lambdaNm[i] = lambdaAtY(p, yMm[i], 1);
    }

    const ghostOn = p.includeSecondOrder && !opts.disableSecondOrder;
    const orders = ghostOn ? [1, 2] : [1];
    const lines = (source && source.lines) ? source.lines : [];

    if (source && typeof source.continuum === 'function') {
      for (let oi = 0; oi < orders.length; oi++) {
        const m = orders[oi];
        const wgt = m === 1 ? 1 : 0.25;
        for (let i = 0; i < N; i++) {
          const lm = lambdaAtY(p, yMm[i], m);
          if (!Number.isFinite(lm) || lm < 120 || lm > 1600) continue;
          const dens = Math.max(0, Number(source.continuum(lm)) || 0);
          if (!(dens > 0)) continue;
          const disp = dispersion(p, lm, m);
          if (!(disp > 0)) continue;
          raw[i] += dens * (pixelW / disp) * wgt;
        }
      }
    }

    for (let oi = 0; oi < orders.length; oi++) {
      const m = orders[oi];
      const wgt = m === 1 ? 1 : 0.25;
      for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        const y0 = yForLambda(p, line.nm, m);
        if (y0 == null) continue;
        if (y0 < -W / 2 - 6 || y0 > W / 2 + 6) continue;
        const inst = instrument(p, line.nm, m);
        const sigma = Math.max(inst.fwhmMm / 2.354820045, pixelW * 0.12);
        addGaussianLine(raw, pixelW, W, y0, sigma, Math.max(0, line.I || 0) * FLUX_SCALE * wgt);
      }
    }

    let maxRaw = 0;
    for (let i = 0; i < N; i++) if (raw[i] > maxRaw) maxRaw = raw[i];
    const seed = opts.seed != null ? opts.seed : 20260101;
    if (p.noise > 0 && maxRaw > 0) {
      const rng = mulberry32(seed);
      for (let i = 0; i < N; i++) {
        raw[i] += gaussianRandom(rng) * p.noise * maxRaw;
        if (raw[i] < 0) raw[i] = 0;
      }
      maxRaw = 0;
      for (let i = 0; i < N; i++) if (raw[i] > maxRaw) maxRaw = raw[i];
    }

    const intensity = new Float64Array(N);
    if (maxRaw > 0) for (let i = 0; i < N; i++) intensity[i] = raw[i] / maxRaw;

    let start = 0;
    while (start < N && !Number.isFinite(lambdaNm[start])) start++;
    let end = N;
    while (end > 0 && !Number.isFinite(lambdaNm[end - 1])) end--;
    let peaks = [];
    if (end - start > 4) {
      const xs = Array.prototype.slice.call(lambdaNm, start, end);
      const ys = Array.prototype.slice.call(intensity, start, end);
      peaks = detectPeaks(xs, ys, { minRel: 0.015 }).map(function (pk) {
        return {
          index: pk.index + start,
          subIndex: pk.subIndex + start,
          x: pk.x,
          lambda: pk.lambda,
          intensity: pk.intensity,
          fwhm: pk.fwhm,
          fwhmNm: pk.fwhmNm
        };
      });
    }

    const markers = [];
    for (let li = 0; li < lines.length; li++) {
      const y0 = yForLambda(p, lines[li].nm, 1);
      if (y0 == null) continue;
      if (y0 < -W / 2 - 2 || y0 > W / 2 + 2) continue;
      markers.push({ nm: lines[li].nm, intensity: lines[li].I, yMm: y0 });
    }

    const met = metrics(p);
    return {
      p: p,
      source: source,
      yMm: Array.from(yMm),
      lambdaNm: Array.from(lambdaNm),
      intensity: Array.from(intensity),
      peaks: peaks,
      markers: markers,
      coverage: met.coverage,
      metrics: met,
      pixelWidthMm: pixelW,
      noiseFrac: p.noise,
      seed: seed
    };
  }

  function nearestPeak(peaks, lam, tol) {
    let best = null, bd = Infinity;
    for (let i = 0; i < peaks.length; i++) {
      const d = Math.abs(peaks[i].x - lam);
      if (d < bd) { bd = d; best = peaks[i]; }
    }
    return (best && bd <= (tol == null ? 3 : tol)) ? best : null;
  }

  function measureDoublet(p, lam1, lam2) {
    const loLam = Math.min(lam1, lam2);
    const hiLam = Math.max(lam1, lam2);
    const mean = (lam1 + lam2) / 2;
    const inst = instrument(p, mean, 1);
    const src = {
      id: 'doublet', name: '双谱线', kind: 'line', note: '',
      lines: [{ nm: lam1, I: 100 }, { nm: lam2, I: 100 }]
    };
    const pp = Object.assign({}, p, { noise: 0, includeSecondOrder: false });
    const det = computeDetector(pp, src, { seed: 7, disableSecondOrder: true });
    const win = Math.max(4, 1.8 * (hiLam - loLam) + 5 * inst.dLam, 5);
    const wlo = loLam - win;
    const whi = hiLam + win;
    const peaks = det.peaks.filter(function (pk) {
      return pk.x >= wlo && pk.x <= whi && pk.intensity > 0.05;
    });
    let a = null, b = null;
    const tol = Math.max(3, 3 * inst.dLam);
    const near1 = nearestPeak(peaks, lam1, tol);
    const near2 = nearestPeak(peaks, lam2, tol);
    a = near1;
    b = near2;
    let dip = null;
    let measuredSep = null;
    let resolved = false;
    const covered = [loLam, hiLam].every(function (nm) {
      const y = yForLambda(p, nm, 1);
      return y != null && Math.abs(y) <= p.detectorWidthMm / 2;
    });
    if (covered && a && b && Math.abs(a.index - b.index) >= 2) {
      const ia = Math.min(a.index, b.index);
      const ib = Math.max(a.index, b.index);
      let midMin = Infinity;
      for (let i = ia + 1; i < ib; i++) midMin = Math.min(midMin, det.intensity[i]);
      dip = midMin / Math.min(a.intensity, b.intensity);
      measuredSep = Math.abs(b.x - a.x);
      resolved = dip <= 0.8;
    }
    return {
      p: pp,
      det: det,
      window: [wlo, whi],
      covered: covered,
      separation: hiLam - loLam,
      fwhmTheory: inst.dLam,
      peaks: peaks,
      peakA: a,
      peakB: b,
      dip: dip,
      measuredSep: measuredSep,
      resolved: resolved
    };
  }

  function doubleSlit(o) {
    o = o || {};
    assertPositive(o.wavelengthNm, '波长 wavelengthNm ');
    assertPositive(o.separationMm, '双缝间距 separationMm ');
    assertPositive(o.distanceMm, '屏距 distanceMm ');
    assertPositive(o.screenWidthMm, '屏幕宽度 screenWidthMm ');
    assertNonNegative(o.slitWidthMm, '狭缝宽度 slitWidthMm ');
    const lamNm = num(o.wavelengthNm, 632.8);
    const dMm = num(o.separationMm, 0.25);
    const LMm = num(o.distanceMm, 1500);
    const widthMm = num(o.screenWidthMm, 40);
    const samples = Math.round(clamp(num(o.samples, 3000), 256, 8000));
    const aMm = num(o.slitWidthMm, 0.03);
    const lamMm = lamNm * 1e-6;
    const xs = new Float64Array(samples);
    const ys = new Float64Array(samples);
    const pix = widthMm / samples;
    let maxY = 0;
    for (let i = 0; i < samples; i++) {
      const x = -widthMm / 2 + (i + 0.5) * pix;
      const alpha = Math.PI * dMm * x / (lamMm * LMm);
      const beta = Math.PI * aMm * x / (lamMm * LMm);
      const env = Math.abs(beta) < 1e-12 ? 1 : Math.pow(Math.sin(beta) / beta, 2);
      const v = Math.pow(Math.cos(alpha), 2) * env;
      xs[i] = x;
      ys[i] = v;
      if (v > maxY) maxY = v;
    }
    if (maxY > 0) for (let i = 0; i < samples; i++) ys[i] /= maxY;
    const peaks = detectPeaks(Array.prototype.slice.call(xs), Array.prototype.slice.call(ys), {
      minRel: 0.08, minSepPix: 3
    });
    const theorySpacing = lamMm * LMm / dMm;
    const diffs = [];
    for (let i = 1; i < peaks.length; i++) {
      const d = peaks[i].x - peaks[i - 1].x;
      if (d > theorySpacing * 0.4 && d < theorySpacing * 2.6) diffs.push(d);
    }
    let measuredSpacing = NaN;
    if (diffs.length) {
      const sorted = diffs.slice().sort(function (a, b) { return a - b; });
      measuredSpacing = sorted[Math.floor(sorted.length / 2)];
    }
    const errorPct = Number.isFinite(measuredSpacing) && theorySpacing > 0
      ? Math.abs(measuredSpacing - theorySpacing) / theorySpacing * 100
      : NaN;
    return {
      x: Array.from(xs),
      I: Array.from(ys),
      peaks: peaks,
      theorySpacing: theorySpacing,
      measuredSpacing: measuredSpacing,
      errorPct: errorPct,
      count: peaks.length,
      params: { wavelengthNm: lamNm, separationMm: dMm, distanceMm: LMm, slitWidthMm: aMm }
    };
  }

  function gratingScreen(o) {
    o = o || {};
    assertPositive(o.wavelengthNm, '波长 wavelengthNm ');
    assertPositive(o.linesPerMm, '刻线密度 linesPerMm ');
    assertPositive(o.distanceMm, '屏距 distanceMm ');
    assertPositive(o.screenWidthMm, '屏幕宽度 screenWidthMm ');
    const lamNm = num(o.wavelengthNm, 589);
    const linesPerMm = clamp(num(o.linesPerMm, 600), 50, 2000);
    const LMm = num(o.distanceMm, 200);
    const widthMm = num(o.screenWidthMm, 500);
    const samples = Math.round(clamp(num(o.samples, 4000), 500, 12000));
    const dMm = 1 / linesPerMm;
    const lamMm = lamNm * 1e-6;
    const pix = widthMm / samples;
    const xs = new Float64Array(samples);
    const ys = new Float64Array(samples);
    for (let i = 0; i < samples; i++) xs[i] = -widthMm / 2 + (i + 0.5) * pix;
    const rows = [];
    for (let m = -2; m <= 2; m++) {
      const u = m * lamMm / dMm;
      if (!(Math.abs(u) < 1)) {
        rows.push({ m: m, valid: false, inside: false, thetaDeg: NaN, xTheory: NaN, xMeasured: NaN, thetaMeasuredDeg: NaN, errorPct: NaN });
        continue;
      }
      const th = Math.asin(u);
      const x0 = LMm * Math.tan(th);
      const inside = Math.abs(x0) <= widthMm / 2 - 1;
      rows.push({
        m: m, valid: true, inside: inside,
        thetaDeg: th * 180 / Math.PI,
        xTheory: x0,
        xMeasured: NaN, thetaMeasuredDeg: NaN, errorPct: NaN
      });
      if (inside) {
        const wgt = m === 0 ? 1 : 1 / (m * m);
        addGaussianLine(ys, pix, widthMm, x0, Math.max(pix * 1.6, 0.12), 100 * wgt);
      }
    }
    let maxY = 0;
    for (let i = 0; i < samples; i++) if (ys[i] > maxY) maxY = ys[i];
    if (maxY > 0) for (let i = 0; i < samples; i++) ys[i] /= maxY;
    const peaks = detectPeaks(Array.prototype.slice.call(xs), Array.prototype.slice.call(ys), { minRel: 0.05 });
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (!row.inside) continue;
      const pk = nearestPeak(peaks, row.xTheory, Math.max(1.2, pix * 4));
      if (pk) {
        row.xMeasured = pk.x;
        row.thetaMeasuredDeg = Math.atan(pk.x / LMm) * 180 / Math.PI;
        if (Math.abs(row.thetaDeg) < 1e-12) {
          row.errorPct = Math.abs(row.thetaMeasuredDeg) < 1e-6 ? 0 : NaN;
        } else {
          row.errorPct = Math.abs(row.thetaMeasuredDeg - row.thetaDeg) / Math.abs(row.thetaDeg) * 100;
        }
      }
    }
    return { x: Array.from(xs), I: Array.from(ys), peaks: peaks, rows: rows, dMm: dMm, wavelengthNm: lamNm, linesPerMm: linesPerMm, distanceMm: LMm };
  }

  function makeLineSource(entries) {
    return {
      id: 'validation',
      name: '验证光源',
      kind: 'line',
      note: '',
      lines: entries.map(function (e) { return { nm: e[0], I: e[1] == null ? 100 : e[1] }; })
    };
  }

  function runValidation() {
    const base = buildParams({
      linesPerMm: 600, illumWidthMm: 20, slitWidthMm: 0.10,
      distanceMm: 200, detectorWidthMm: 100, samples: 2048,
      centerNm: 580, noise: 0
    });
    const rows = [];
    const src3 = makeLineSource([[656.28, 100], [546.07, 100], [589.00, 100]]);
    const det3 = computeDetector(base, src3, { seed: 101 });
    const angleCases = [
      ['Hα 656.3 nm', 656.28],
      ['Hg 546.1 nm', 546.07],
      ['Na 589.0 nm', 589.00]
    ];
    for (let ci = 0; ci < angleCases.length; ci++) {
      const name = angleCases[ci][0];
      const lam = angleCases[ci][1];
      const pk = nearestPeak(det3.peaks, lam, 4);
      const thTheory = Math.asin(lam * 1e-6 / base.dMm);
      let ySim = NaN, thSim = NaN, angErr = NaN, yErr = NaN;
      if (pk) {
        ySim = -base.detectorWidthMm / 2 + (pk.subIndex + 0.5) * base.pixelWidthMm;
        thSim = base.thetaC + Math.atan(ySim / base.distanceMm);
        angErr = Math.abs(thSim - thTheory) / thTheory * 100;
      }
      rows.push({
        group: '衍射角', name: name,
        theory: thTheory * 180 / Math.PI, sim: thSim * 180 / Math.PI,
        unit: '°', errorPct: angErr, pass: Number.isFinite(angErr) && angErr <= 5
      });
      const yTheory = base.distanceMm * Math.tan(thTheory - base.thetaC);
      yErr = Number.isFinite(ySim) && Math.abs(yTheory) > 1e-9
        ? Math.abs(ySim - yTheory) / Math.abs(yTheory) * 100
        : NaN;
      rows.push({
        group: '谱线位置', name: name,
        theory: yTheory, sim: ySim,
        unit: 'mm', errorPct: yErr, pass: Number.isFinite(yErr) && yErr <= 5
      });
    }

    const srcD = makeLineSource([[500, 100], [510, 100]]);
    const detD = computeDetector(base, srcD, { seed: 102 });
    const pk500 = nearestPeak(detD.peaks, 500, 3);
    const pk510 = nearestPeak(detD.peaks, 510, 3);
    if (pk500 && pk510) {
      const y500 = -base.detectorWidthMm / 2 + (pk500.subIndex + 0.5) * base.pixelWidthMm;
      const y510 = -base.detectorWidthMm / 2 + (pk510.subIndex + 0.5) * base.pixelWidthMm;
      const measured = Math.abs(y510 - y500) / 10;
      const theory = dispersion(base, 505, 1);
      const err = Math.abs(measured - theory) / theory * 100;
      rows.push({
        group: '色散', name: '500/510 nm 附近',
        theory: theory, sim: measured,
        unit: 'mm/nm', errorPct: err, pass: err <= 5
      });
    }

    const distSrc = makeLineSource([[650, 100]]);
    const p200 = buildParams({
      linesPerMm: 600, illumWidthMm: 20, slitWidthMm: 0.10,
      distanceMm: 200, detectorWidthMm: 100, samples: 2048,
      centerNm: 580, noise: 0
    });
    const p100 = buildParams({
      linesPerMm: 600, illumWidthMm: 20, slitWidthMm: 0.10,
      distanceMm: 100, detectorWidthMm: 100, samples: 2048,
      centerNm: 580, noise: 0
    });
    const det200 = computeDetector(p200, distSrc, { seed: 103 });
    const det100 = computeDetector(p100, distSrc, { seed: 104 });
    const pk200 = nearestPeak(det200.peaks, 650, 3);
    const pk100 = nearestPeak(det100.peaks, 650, 3);
    if (pk200 && pk100) {
      const y200 = -p200.detectorWidthMm / 2 + (pk200.subIndex + 0.5) * p200.pixelWidthMm;
      const y100 = -p100.detectorWidthMm / 2 + (pk100.subIndex + 0.5) * p100.pixelWidthMm;
      const ratio = y200 / y100;
      const err = Math.abs(ratio - 2) / 2 * 100;
      rows.push({
        group: '距离缩放', name: 'L: 200→100 mm',
        theory: 2, sim: ratio,
        unit: '倍', errorPct: err, pass: err <= 5
      });
    }

    const pF = buildParams({
      linesPerMm: 600, illumWidthMm: 20, slitWidthMm: 0.40,
      distanceMm: 200, detectorWidthMm: 100, samples: 2048,
      centerNm: 580, noise: 0
    });
    const fwhmSrc = makeLineSource([[575, 100]]);
    const detF = computeDetector(pF, fwhmSrc, { seed: 105 });
    const pkF = nearestPeak(detF.peaks, 575, 3);
    if (pkF && Number.isFinite(pkF.fwhmNm)) {
      const theory = instrument(pF, 575, 1).dLam;
      const err = Math.abs(pkF.fwhmNm - theory) / theory * 100;
      rows.push({
        group: '仪器展宽', name: '狭缝 0.40 mm 线宽',
        theory: theory, sim: pkF.fwhmNm,
        unit: 'nm', errorPct: err, pass: err <= 5
      });
    }

    const ds = doubleSlit({
      wavelengthNm: 632.8, separationMm: 0.25, distanceMm: 1500,
      screenWidthMm: 40, samples: 4000, slitWidthMm: 0.03
    });
    if (Number.isFinite(ds.errorPct)) {
      rows.push({
        group: '双缝条纹', name: 'Δx = λL/d',
        theory: ds.theorySpacing, sim: ds.measuredSpacing,
        unit: 'mm', errorPct: ds.errorPct, pass: ds.errorPct <= 5
      });
    }

    const allPass = rows.every(function (r) { return r.pass; });
    return {
      rows: rows,
      allPass: allPass,
      conditions: {
        linesPerMm: base.linesPerMm,
        illumWidthMm: base.illumWidthMm,
        slitWidthMm: base.slitWidthMm,
        distanceMm: base.distanceMm,
        detectorWidthMm: base.detectorWidthMm,
        samples: base.samples,
        centerNm: base.centerNm
      }
    };
  }

  S.physics = {
    VIS_MIN: VIS_MIN,
    VIS_MAX: VIS_MAX,
    clamp: clamp,
    mulberry32: mulberry32,
    gaussianRandom: gaussianRandom,
    buildParams: buildParams,
    lambdaAtY: lambdaAtY,
    yForLambda: yForLambda,
    dispersion: dispersion,
    instrument: instrument,
    coverage: coverage,
    metrics: metrics,
    computeDetector: computeDetector,
    detectPeaks: detectPeaks,
    interpAt: interpAt,
    nearestPeak: nearestPeak,
    measureDoublet: measureDoublet,
    doubleSlit: doubleSlit,
    gratingScreen: gratingScreen,
    runValidation: runValidation
  };
})(typeof window !== 'undefined' ? window : globalThis);
