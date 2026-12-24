/* ============================================================
   轻量 Canvas 绘图工具：坐标轴、曲线、理论标记、光标
   ============================================================ */
(function (global) {
  'use strict';

  const S = global.SPEC = global.SPEC || {};
  const MONO = '"Cascadia Mono", Consolas, monospace';
  const SANS = '"Microsoft YaHei UI", "Segoe UI", sans-serif';

  function prepare(canvas, size) {
    const dpr = (size && Number.isFinite(size.dpr) && size.dpr > 0)
      ? size.dpr
      : Math.min(global.devicePixelRatio || 1, 2.5);
    const parentW = canvas.parentElement ? canvas.parentElement.clientWidth : 0;
    const cssW = (size && Number.isFinite(size.w) && size.w > 0)
      ? size.w
      : Math.max(1, canvas.clientWidth || parentW || 600);
    const cssH = (size && Number.isFinite(size.h) && size.h > 0)
      ? size.h
      : Math.max(1, canvas.clientHeight || 200);
    const w = Math.max(1, Math.round(cssW)), h = Math.max(1, Math.round(cssH));
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h, dpr: dpr };
  }

  function niceTicks(min, max, count) {
    const span = max - min;
    if (!(span > 0)) return [min];
    const step0 = span / Math.max(2, count || 5);
    const mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const norm = step0 / mag;
    let step;
    if (norm <= 1) step = 1;
    else if (norm <= 2) step = 2;
    else if (norm <= 2.5) step = 2.5;
    else if (norm <= 5) step = 5;
    else step = 10;
    step *= mag;
    const start = Math.ceil(min / step - 1e-9) * step;
    const out = [];
    for (let v = start; v <= max + step * 1e-6; v += step) out.push(Math.abs(v) < 1e-12 ? 0 : v);
    return out;
  }

  function tickFormat(v, step) {
    const dec = Math.max(0, Math.min(6, -Math.floor(Math.log10(Math.abs(step) || 1))));
    return Number(v).toFixed(dec);
  }

  function drawCursor(ctx, geom, cursor) {
    if (!ctx || !geom || !cursor || !Number.isFinite(cursor.x)) return;
    const X = geom.px(cursor.x);
    if (X < geom.left || X > geom.right) return;
    const pw = Math.max(10, geom.right - geom.left);
    const ph = Math.max(10, geom.bottom - geom.top);
    ctx.save();
    ctx.beginPath();
    ctx.rect(geom.left, geom.top, pw, ph);
    ctx.clip();
    ctx.save();
    ctx.strokeStyle = 'rgba(95,200,220,0.6)';
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X, geom.top);
    ctx.lineTo(X, geom.bottom);
    ctx.stroke();
    ctx.restore();
    if (Number.isFinite(cursor.y)) {
      const Y = geom.py(cursor.y);
      ctx.beginPath();
      ctx.fillStyle = '#269db8';
      ctx.strokeStyle = '#0e1116';
      ctx.lineWidth = 1.5;
      ctx.arc(X, Y, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function lineChart(canvas, opts) {
    opts = opts || {};
    const prep = prepare(canvas, opts.size);
    const ctx = prep.ctx, W = prep.w, H = prep.h;
    const series = opts.series || [];
    const markers = opts.markers || [];
    const points = opts.points || [];
    const pad = Object.assign({ l: opts.yLabel ? (W < 420 ? 54 : 68) : 48, r: 20, t: 22, b: opts.xLabel ? 46 : 32 }, opts.padding || {});

    let xMin = opts.xMin, xMax = opts.xMax;
    if (xMin == null || xMax == null) {
      let lo = Infinity, hi = -Infinity;
      series.forEach(function (s) {
        for (let i = 0; i < s.x.length; i++) {
          if (Number.isFinite(s.x[i]) && Number.isFinite(s.y[i])) {
            if (s.x[i] < lo) lo = s.x[i];
            if (s.x[i] > hi) hi = s.x[i];
          }
        }
      });
      if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
      if (xMin == null) xMin = lo;
      if (xMax == null) xMax = hi;
    }
    let yMin = opts.yMin == null ? 0 : opts.yMin;
    let yMax = opts.yMax;
    if (yMax == null) {
      let hi = -Infinity;
      series.forEach(function (s) {
        for (let i = 0; i < s.y.length; i++) if (Number.isFinite(s.y[i])) hi = Math.max(hi, s.y[i]);
      });
      yMax = Number.isFinite(hi) && hi > 0 ? hi * 1.06 : 1;
    }
    if (yMax <= yMin) yMax = yMin + 1;

    const left = pad.l, right = W - pad.r, top = pad.t, bottom = H - pad.b;
    const pw = Math.max(10, right - left), ph = Math.max(10, bottom - top);
    const px = function (x) { return left + (x - xMin) / (xMax - xMin) * pw; };
    const py = function (y) { return bottom - (y - yMin) / (yMax - yMin) * ph; };
    const fromPx = function (X) { return xMin + (X - left) / pw * (xMax - xMin); };

    ctx.save();
    ctx.font = '11px ' + MONO;
    ctx.textBaseline = 'middle';
    const xTicks = niceTicks(xMin, xMax, Math.max(2, Math.min(opts.xTickCount || 6, Math.floor(pw / 75))));
    const yTicks = niceTicks(yMin, yMax, opts.yTickCount || 5);
    const xStep = xTicks.length > 1 ? xTicks[1] - xTicks[0] : (xMax - xMin);
    const yStep = yTicks.length > 1 ? yTicks[1] - yTicks[0] : (yMax - yMin);

    ctx.strokeStyle = 'rgba(255,255,255,0.055)';
    ctx.lineWidth = 1;
    for (let i = 0; i < xTicks.length; i++) {
      const X = Math.round(px(xTicks[i])) + 0.5;
      if (X < left - 1 || X > right + 1) continue;
      ctx.beginPath(); ctx.moveTo(X, top); ctx.lineTo(X, bottom); ctx.stroke();
    }
    for (let i = 0; i < yTicks.length; i++) {
      const Y = Math.round(py(yTicks[i])) + 0.5;
      if (Y < top - 1 || Y > bottom + 1) continue;
      ctx.beginPath(); ctx.moveTo(left, Y); ctx.lineTo(right, Y); ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.moveTo(left + 0.5, top);
    ctx.lineTo(left + 0.5, bottom + 0.5);
    ctx.lineTo(right, bottom + 0.5);
    ctx.stroke();

    ctx.fillStyle = '#a8b6c8';
    ctx.textAlign = 'right';
    for (let i = 0; i < yTicks.length; i++) {
      const Y = py(yTicks[i]);
      if (Y < top - 1 || Y > bottom + 1) continue;
      ctx.fillText(tickFormat(yTicks[i], yStep), left - 8, Y);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i < xTicks.length; i++) {
      const X = px(xTicks[i]);
      if (X < left - 1 || X > right + 1) continue;
      ctx.fillText(tickFormat(xTicks[i], xStep), X, bottom + 7);
    }

    if (opts.xLabel) {
      ctx.fillStyle = '#b5c4d5';
      ctx.font = '12px ' + SANS;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(opts.xLabel, (left + right) / 2, H - 2);
    }
    if (opts.yLabel) {
      ctx.save();
      ctx.fillStyle = '#b5c4d5';
      ctx.font = '12px ' + SANS;
      ctx.translate(12, (top + bottom) / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.yLabel, 0, 0);
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, pw, ph);
    ctx.clip();

    for (let mi = 0; mi < markers.length; mi++) {
      const mk = markers[mi];
      if (!Number.isFinite(mk.x)) continue;
      const X = px(mk.x);
      if (X < left - 1 || X > right + 1) continue;
      ctx.save();
      ctx.strokeStyle = mk.color || 'rgba(192,139,33,0.42)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(X) + 0.5, top);
      ctx.lineTo(Math.round(X) + 0.5, bottom);
      ctx.stroke();
      ctx.restore();
      if (mk.label) {
        ctx.fillStyle = mk.labelColor || '#b5c4d5';
        ctx.font = '9.5px ' + MONO;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(mk.label, X + 3, top + 2);
      }
    }

    for (let si = 0; si < series.length; si++) {
      const s = series[si];
      ctx.save();
      ctx.strokeStyle = s.color || '#269db8';
      ctx.lineWidth = s.width == null ? 2 : s.width;
      ctx.globalAlpha = s.alpha == null ? 1 : s.alpha;
      if (s.dash) ctx.setLineDash(s.dash);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (s.glow) { ctx.shadowColor = s.color || '#269db8'; ctx.shadowBlur = s.glow; }
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < s.x.length; i++) {
        const xv = s.x[i], yv = s.y[i];
        if (!Number.isFinite(xv) || !Number.isFinite(yv)) { started = false; continue; }
        const X = px(xv), Y = py(yv);
        if (!started) { ctx.moveTo(X, Y); started = true; }
        else ctx.lineTo(X, Y);
      }
      ctx.stroke();
      ctx.restore();
    }

    for (let pi = 0; pi < points.length; pi++) {
      const pt = points[pi];
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
      const X = px(pt.x), Y = py(pt.y);
      ctx.beginPath();
      ctx.fillStyle = pt.color || '#c08b21';
      ctx.strokeStyle = '#0e1116';
      ctx.lineWidth = 2;
      ctx.arc(X, Y, pt.r || 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (pt.label) {
        ctx.fillStyle = 'rgba(232,227,215,0.8)';
        ctx.font = '9px ' + MONO;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(pt.label, X, Y - 6);
      }
    }

    ctx.restore();

    const geom = {
      w: W, h: H, left: left, right: right, top: top, bottom: bottom,
      xMin: xMin, xMax: xMax, yMin: yMin, yMax: yMax,
      px: px, py: py, fromPx: fromPx
    };

    if (opts.cursor) {
      drawCursor(ctx, geom, opts.cursor);
    }

    return geom;
  }

  function sparkline(canvas, xs, ys, opts) {
    opts = opts || {};
    const prep = prepare(canvas);
    const ctx = prep.ctx, W = prep.w, H = prep.h;
    let yMax = 0;
    let xMin = Infinity, xMax = -Infinity;
    for (let i = 0; i < ys.length; i++) {
      if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) continue;
      if (ys[i] > yMax) yMax = ys[i];
      if (xs[i] < xMin) xMin = xs[i];
      if (xs[i] > xMax) xMax = xs[i];
    }
    if (!(yMax > 0) || !Number.isFinite(xMin) || !(xMax > xMin)) return;
    const pad = 3;
    const px = function (x) { return pad + (x - xMin) / (xMax - xMin) * (W - pad * 2); };
    const py = function (y) { return H - pad - (y / yMax) * (H - pad * 2); };
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < xs.length; i++) {
      if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) continue;
      const X = px(xs[i]), Y = py(ys[i]);
      if (!started) { ctx.moveTo(X, Y); started = true; }
      else ctx.lineTo(X, Y);
    }
    ctx.strokeStyle = opts.color || 'rgba(192,139,33,0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    if (opts.fill !== false && started) {
      ctx.lineTo(px(xMax), H - pad);
      ctx.lineTo(px(xMin), H - pad);
      ctx.closePath();
      ctx.fillStyle = opts.fill || 'rgba(192,139,33,0.08)';
      ctx.fill();
    }
  }

  // 每个显示列取所覆盖像元的实测最大值，缩小谱带时保留窄线。
  function strongestPixel(intensity, x, width) {
    let i = Math.floor(x * intensity.length / width);
    const end = Math.floor((x + 1) * intensity.length / width);
    for (let j = i + 1; j < end; j++) if (intensity[j] > intensity[i]) i = j;
    return i;
  }

  S.plot = { strongestPixel, prepare: prepare, lineChart: lineChart, drawCursor: drawCursor, sparkline: sparkline, niceTicks: niceTicks };
})(typeof window !== 'undefined' ? window : globalThis);
