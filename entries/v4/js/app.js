/* ============================================================
   主界面：状态、参数联动、探测器图像、曲线、查询、导出
   ============================================================ */
(function () {
  'use strict';

  const S = window.SPEC;
  const P = S.physics;
  const $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtNum(v, d) {
    return Number.isFinite(v) ? Number(v).toFixed(d) : '—';
  }

  const DEFAULTS = {
    sourceId: 'mercury',
    params: {
      linesPerMm: 600,
      illumWidthMm: 20,
      slitWidthMm: 0.10,
      distanceMm: 200,
      detectorWidthMm: 60,
      samples: 2048,
      centerNm: 580
    },
    noisePct: 0.5
  };

  const state = {
    sourceId: DEFAULTS.sourceId,
    params: Object.assign({}, DEFAULTS.params),
    noisePct: DEFAULTS.noisePct,
    includeSecondOrder: false,
    showTheory: true,
    customLines: [{ nm: 500, I: 100 }, { nm: 510, I: 80 }],
    cursor: { lambda: null, pinned: false }
  };

  let view = null;
  let chartGeom = null;
  let rafId = 0;
  let cursorRafId = 0;
  let resizeTimer = 0;

  const detectorBase = { canvas: null, view: null, showTheory: null, theme: null, w: 0, h: 0, dpr: 0 };
  const chartBase = { canvas: null, view: null, showTheory: null, theme: null, w: 0, h: 0, dpr: 0, geom: null };

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') || 'light';
  }

  function invalidateCanvasCaches() {
    detectorBase.view = null;
    chartBase.view = null;
  }

  function cancelCursorRefresh() {
    if (cursorRafId) {
      cancelAnimationFrame(cursorRafId);
      cursorRafId = 0;
    }
  }

  function scheduleCursorRefresh() {
    if (cursorRafId) return;
    cursorRafId = requestAnimationFrame(function () {
      cursorRafId = 0;
      refreshCursorViews();
    });
  }

  /* ---------------- 数据与渲染上下文 ---------------- */

  function currentConfig() {
    return {
      sourceId: state.sourceId,
      params: Object.assign({}, state.params),
      noisePct: state.noisePct,
      includeSecondOrder: state.includeSecondOrder,
      customLines: state.customLines.map(function (l) { return { nm: l.nm, I: l.I }; })
    };
  }

  function sourceForConfig(cfg) {
    if (cfg.sourceId === 'custom') return S.sources.makeCustom(cfg.customLines || []);
    return S.sources.get(cfg.sourceId) || S.sources.ALL[0];
  }

  function buildView(cfg) {
    const p = P.buildParams(Object.assign({}, cfg.params, {
      noise: (cfg.noisePct || 0) / 100,
      includeSecondOrder: !!cfg.includeSecondOrder,
      sourceId: cfg.sourceId
    }));
    const source = sourceForConfig(cfg);
    const det = P.computeDetector(p, source, { seed: 20260101 });
    return { p: p, det: det, source: source };
  }

  function makeView() {
    return buildView(currentConfig());
  }

  function render() {
    cancelCursorRefresh();
    invalidateCanvasCaches();
    view = makeView();
    updateSourceUI();
    updateChips();
    updateMetrics();
    if (isBenchView()) {
      S.bench.draw($('benchCanvas'), view);
      $('benchMeta').textContent =
        view.p.linesPerMm + ' 条/mm · L = ' + view.p.distanceMm + ' mm · 狭缝 ' +
        view.p.slitWidthMm.toFixed(2) + ' mm';
      drawDetectorImage();
      const screen = document.querySelector('.detector-screen');
      screen.classList.remove('acquiring');
      if (S.bench.status().enabled && !S.bench.status().reduced) {
        void screen.offsetWidth;
        screen.classList.add('acquiring');
      }
      drawChart();
      drawCompare();
    }
    updateReadout();
    if (S.labs && S.labs.onInstrumentChange) S.labs.onInstrumentChange(view);
    if (S.physicalDemo) S.physicalDemo.render();
  }

  function scheduleRender() {
    if (rafId) return;
    rafId = requestAnimationFrame(function () {
      rafId = 0;
      render();
    });
  }

  /* ---------------- 视图切换 ---------------- */

  const LAB_META = {
    physical: { title: '3D 光学仪器实验台', desc: '旋转观察仪器，拆解光学部件，调节参数完成光栅分光实验。' },
    waveguide: { title: 'AR 衍射光波导', desc: '调节耦入角和光栅周期，判断三色光能否同时在镜片内全反射。' },
    ds: { title: '双缝干涉', desc: '远场双缝条纹、单缝衍射包络与条纹间距的定量测量。' },
    grating: { title: '光栅衍射与分光', desc: '0、±1、±2 级衍射光斑、级次合法性与三波长分光对比。' },
    resolution: { title: '分辨本领', desc: '双谱线分辨判据、R = |m|N 与狭缝—色散—分辨本领的权衡。' },
    recognition: { title: '智能识别', desc: '参考光谱数据库、未知光源匹配与隐藏标签盲测。' },
    validation: { title: '模型验证', desc: '理论公式与仿真结果的实时对照，判据为相对误差 ≤ 5%。' },
    engineering: { title: '工程任务', desc: '三套整机方案、相邻谱线分辨组合与工程盲测。' }
  };

  function isBenchView() {
    return (document.body.dataset.view || 'bench') === 'bench';
  }

  function isGuideModalOpen() {
    return guideMode === 'modal';
  }

  function isGuideActive() {
    return guideMode !== 'closed';
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    if (el.hidden || el.closest('[hidden], .hidden, [inert]')) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return el.getClientRects().length > 0;
  }

  function getGuideFocusable(modal) {
    if (!modal) return [];
    return Array.from(modal.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(isElementVisible);
  }

  function setGuideBackgroundInert(inert) {
    const skipLink = document.querySelector('.skip-link');
    const mainNav = $('mainNav');
    const navBackdrop = $('navBackdrop');
    const appShell = document.querySelector('.app-shell');
    if (skipLink) skipLink.inert = inert;
    if (mainNav) mainNav.inert = inert;
    if (navBackdrop) navBackdrop.inert = inert;
    if (appShell) appShell.inert = inert;
  }

  function setNavOpen(open) {
    const drawer = window.matchMedia('(max-width: 1000px)').matches;
    document.body.dataset.navOpen = String(open && drawer);
    $('navToggle').setAttribute('aria-expanded', String(open && drawer));
    $('navToggle').setAttribute('aria-label', open && drawer ? '关闭实验导航' : '展开实验导航');
    if (isGuideModalOpen()) {
      setGuideBackgroundInert(true);
      return;
    }
    const skipLink = document.querySelector('.skip-link');
    const navBackdrop = $('navBackdrop');
    if (skipLink) skipLink.inert = false;
    if (navBackdrop) navBackdrop.inert = false;
    $('mainNav').inert = drawer && !open;
    document.querySelector('.app-shell').inert = drawer && open;
  }

  function setPresentation(enabled) {
    if (enabled && !isBenchView() && document.body.dataset.view !== 'physical') setView('bench');
    setNavOpen(false);
    document.body.dataset.presentation = String(enabled);
    $('presentationBtn').setAttribute('aria-pressed', String(enabled));
    $('presentationBtn').querySelector('span').textContent = enabled ? '退出演示 · Esc' : '沉浸演示';
    window.scrollTo(0, 0);
    syncGuideBarClearance();
    scheduleRender();
  }

  function updateMotionButton() {
    const motion = S.bench.status();
    $('motionBtn').disabled = motion.reduced;
    $('motionBtn').setAttribute('aria-pressed', String(motion.enabled && !motion.reduced));
    $('motionBtn').textContent = motion.reduced ? '系统已减少动效' : (motion.enabled ? '光点动效：开' : '光点动效：关');
  }

  function setView(id) {
    if (id !== 'bench' && !LAB_META[id]) id = 'bench';
    if (id !== 'bench' && document.body.dataset.presentation === 'true') setPresentation(false);
    const wasMobileNav = document.body.dataset.navOpen === 'true';
    document.body.dataset.view = id;
    setNavOpen(false);
    S.bench.setActive(id === 'bench');
    const meta = LAB_META[id] || { title: '光栅光谱实验台', desc: '调节仪器参数，观察光路、谱线与测量结果的实时变化。' };
    $('workspaceTitle').textContent = meta.title;
    $('workspaceDesc').textContent = meta.desc;
    document.title = meta.title + ' · 光谱实验室';
    document.querySelectorAll('#mainNav .nav-btn').forEach(function (b) {
      const selected = b.dataset.view === id;
      b.classList.toggle('active', selected);
      if (selected) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
    if (wasMobileNav && !isGuideModalOpen()) $('workspaceTitle').focus({ preventScroll: true });
    $('backToBench').hidden = id === 'bench';
    if (id === 'bench') {
      if (S.labs) S.labs.activate('bench');
      requestAnimationFrame(render);
    } else {
      $('labTitle').textContent = LAB_META[id].title;
      $('labDesc').textContent = LAB_META[id].desc;
      document.querySelectorAll('#labPanels .lab-panel').forEach(function (p) {
        p.classList.toggle('active', p.id === 'panel-' + id);
      });
      requestAnimationFrame(function () {
        if (S.labs && document.body.dataset.view === id) S.labs.activate(id);
      });
    }
    try {
      if (history.replaceState) {
        history.replaceState(null, '', '#' + id);
      }
    } catch (e) { /* file:// 下部分浏览器限制 history */ }
  }

  /* ---------------- 主题 ---------------- */

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    invalidateCanvasCaches();
    $('themeLabel').textContent = theme === 'light' ? '深色' : '浅色';
    $('themeIco').textContent = theme === 'light' ? '◑' : '◐';
    $('themeBtn').setAttribute('aria-label', theme === 'light' ? '切换到深色主题' : '切换到浅色主题');
    try { localStorage.setItem('spec-console-theme', theme); } catch (e) { /* 忽略存储限制 */ }
  }

  function toggleTheme() {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light');
  }

  /* ---------------- 顶栏与指标 ---------------- */

  function updateChips() {
    const det = view.det, src = view.source;
    const range = compareRange(view);
    $('statusChips').innerHTML =
      '<span class="chip accent">光源 <span class="value">' + esc(src.name) + '</span></span>' +
      '<span class="chip">探测范围 <span class="value">' + range + '</span></span>' +
      '<span class="chip">FWHM <span class="value">' + fmtNum(det.metrics.fwhmNm, 2) + ' nm</span></span>' +
      '<span class="chip">采样 <span class="value">' + view.p.samples + '</span></span>';
  }

  function updateMetrics() {
    const m = view.det.metrics, p = view.p;
    const rows = [
      ['探测范围', compareRange(view)],
      ['中心波长 λc', p.centerNm + ' nm'],
      ['探测臂角 θc', fmtNum(m.thetaCDeg, 2) + '°'],
      ['色散 dy/dλ', fmtNum(m.dispersion, 4) + ' mm/nm'],
      ['采样间隔', fmtNum(m.samplingNm, 3) + ' nm'],
      ['仪器 FWHM', fmtNum(m.fwhmNm, 3) + ' nm'],
      ['有效照明线数 N', Math.round(m.Neff) + ' 条'],
      ['理论分辨本领 R = |m|N', Math.round(m.Rgrating) + ''],
      ['有效分辨本领 λ/FWHM', Math.round(m.Reff) + '']
    ];
    $('metricsList').innerHTML = rows.map(function (r) {
      return '<div class="metric-row"><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>';
    }).join('');
  }

  /* ---------------- 探测器光谱图像 ---------------- */

  function drawDetectorImage() {
    const canvas = $('detectorCanvas');
    const prep = S.plot.prepare(canvas);
    const c = prep.ctx, w = prep.w, h = prep.h, dpr = prep.dpr;
    const p = view.p, det = view.det;
    const W = p.detectorWidthMm;
    const axisH = 19;
    const imgH = Math.max(20, h - axisH);
    const theme = currentTheme();
    const cacheHit = detectorBase.canvas &&
      detectorBase.view === view &&
      detectorBase.showTheory === state.showTheory &&
      detectorBase.theme === theme &&
      detectorBase.w === w &&
      detectorBase.h === h &&
      detectorBase.dpr === dpr &&
      detectorBase.canvas.width === canvas.width &&
      detectorBase.canvas.height === canvas.height;

    if (!cacheHit) {
      if (!detectorBase.canvas) detectorBase.canvas = document.createElement('canvas');
      const basePrep = S.plot.prepare(detectorBase.canvas, { w: w, h: h, dpr: dpr });
      const bc = basePrep.ctx;

      bc.fillStyle = '#0e1116';
      bc.fillRect(0, 0, w, h);

      for (let x = 0; x < w; x++) {
        const pixel = S.plot.strongestPixel(det.intensity, x, w);
        const lam = det.lambdaNm[pixel], I = det.intensity[pixel];
        let r = 8, g = 11, b = 15;
        if (Number.isFinite(lam) && lam >= 350 && lam <= 820) {
          const rgb = S.sources.wavelengthToRGB(lam);
          r = rgb.r; g = rgb.g; b = rgb.b;
        }
        const br = Math.pow(Math.max(0, Math.min(1, I)), 0.72);
        bc.fillStyle = 'rgb(' + Math.round(r * br) + ',' + Math.round(g * br) + ',' + Math.round(b * br) + ')';
        bc.fillRect(x, 0, 1, imgH);
      }

      const grad = bc.createLinearGradient(0, 0, 0, imgH);
      grad.addColorStop(0, 'rgba(14,17,22,0.55)');
      grad.addColorStop(0.45, 'rgba(14,17,22,0)');
      grad.addColorStop(1, 'rgba(14,17,22,0.55)');
      bc.fillStyle = grad;
      bc.fillRect(0, 0, w, imgH);

      // 探测器中心
      bc.strokeStyle = 'rgba(255,255,255,0.12)';
      bc.lineWidth = 1;
      bc.beginPath();
      bc.moveTo(w / 2 + 0.5, 0);
      bc.lineTo(w / 2 + 0.5, imgH);
      bc.stroke();
      bc.fillStyle = 'rgba(152,161,172,0.6)';
      bc.font = '9px "Cascadia Mono", Consolas, monospace';
      bc.textAlign = 'left';
      bc.textBaseline = 'top';
      bc.fillText('λc', w / 2 + 4, 2);

      // 坐标轴
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < det.lambdaNm.length; i++) {
        const lam = det.lambdaNm[i];
        if (Number.isFinite(lam)) { lo = Math.min(lo, lam); hi = Math.max(hi, lam); }
      }
      lo = Math.max(300, lo);
      hi = Math.min(1100, hi);
      const ticks = S.plot.niceTicks(lo, hi, 6);
      bc.font = '9px "Cascadia Mono", Consolas, monospace';
      bc.textBaseline = 'top';
      bc.textAlign = 'center';
      for (let i = 0; i < ticks.length; i++) {
        const lam = ticks[i];
        if (lam < lo - 0.5 || lam > hi + 0.5) continue;
        const y = P.yForLambda(p, lam, 1);
        if (y == null || Math.abs(y) > W / 2) continue;
        const x = (y / W + 0.5) * w;
        bc.strokeStyle = 'rgba(255,255,255,0.22)';
        bc.beginPath();
        bc.moveTo(x + 0.5, imgH);
        bc.lineTo(x + 0.5, imgH + 4);
        bc.stroke();
        bc.fillStyle = '#7f8894';
        bc.fillText(Math.round(lam) + '', x, imgH + 5);
      }
      bc.fillStyle = '#5f6773';
      bc.textAlign = 'right';
      bc.fillText('nm', w - 2, imgH + 5);

      // 谱峰标注
      const peaks = det.peaks.slice().filter(function (pk) {
        return pk.intensity >= 0.08 && pk.x >= lo && pk.x <= hi;
      }).sort(function (a, b) { return b.intensity - a.intensity; });
      const used = [];
      for (let i = 0; i < peaks.length && used.length < 6; i++) {
        const pk = peaks[i];
        const y = P.yForLambda(p, pk.x, 1);
        if (y == null || Math.abs(y) > W / 2) continue;
        const x = (y / W + 0.5) * w;
        if (used.some(function (u) { return Math.abs(u - x) < 46; })) continue;
        used.push(x);
        bc.strokeStyle = 'rgba(232,227,215,0.38)';
        bc.beginPath();
        bc.moveTo(x + 0.5, 0);
        bc.lineTo(x + 0.5, 6);
        bc.stroke();
        const label = pk.x.toFixed(1);
        bc.font = '9px "Cascadia Mono", Consolas, monospace';
        const tw = bc.measureText(label).width;
        bc.fillStyle = 'rgba(14,17,22,0.68)';
        bc.fillRect(x - tw / 2 - 2, 1, tw + 4, 11);
        bc.fillStyle = 'rgba(232,227,215,0.9)';
        bc.textAlign = 'center';
        bc.textBaseline = 'top';
        bc.fillText(label, x, 2);
      }

      detectorBase.view = view;
      detectorBase.showTheory = state.showTheory;
      detectorBase.theme = theme;
      detectorBase.w = w;
      detectorBase.h = h;
      detectorBase.dpr = dpr;
    }

    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(detectorBase.canvas, 0, 0);
    c.restore();

    // 光标
    const lamC = state.cursor.lambda;
    if (Number.isFinite(lamC)) {
      const y = P.yForLambda(p, lamC, 1);
      if (y != null && Math.abs(y) <= W / 2) {
        const x = (y / W + 0.5) * w;
        c.save();
        c.strokeStyle = 'rgba(95,200,220,0.85)';
        c.setLineDash([3, 4]);
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(x + 0.5, 0);
        c.lineTo(x + 0.5, imgH);
        c.stroke();
        c.restore();
        c.fillStyle = '#269db8';
        c.beginPath();
        c.moveTo(x - 3.5, 0);
        c.lineTo(x + 3.5, 0);
        c.lineTo(x, 6);
        c.closePath();
        c.fill();
      }
    }
  }

  /* ---------------- 光强—波长曲线 ---------------- */

  function drawChart() {
    const canvas = $('chartCanvas');
    const prep = S.plot.prepare(canvas);
    const c = prep.ctx, w = prep.w, h = prep.h, dpr = prep.dpr;
    const det = view.det;
    const theme = currentTheme();
    const cacheHit = chartBase.canvas &&
      chartBase.geom &&
      chartBase.view === view &&
      chartBase.showTheory === state.showTheory &&
      chartBase.theme === theme &&
      chartBase.w === w &&
      chartBase.h === h &&
      chartBase.dpr === dpr &&
      chartBase.canvas.width === canvas.width &&
      chartBase.canvas.height === canvas.height;

    if (!cacheHit) {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < det.lambdaNm.length; i++) {
        const lam = det.lambdaNm[i];
        if (Number.isFinite(lam)) { lo = Math.min(lo, lam); hi = Math.max(hi, lam); }
      }
      lo = Math.max(300, lo);
      hi = Math.min(1100, hi);
      if (!(hi > lo)) { lo = 380; hi = 780; }

      const markers = state.showTheory ? det.markers.map(function (m) {
        return { x: m.nm };
      }) : [];
      let displayPeaks = det.peaks.filter(function (pk) {
        return pk.intensity >= 0.05 && pk.x >= lo && pk.x <= hi;
      });
      // 连续背景上的密集局部极大会遮住曲线，只稀疏显示标记；原始数据与峰检测结果保留。
      if (typeof view.source.continuum === 'function') {
        const spacingNm = (hi - lo) * 24 / Math.max(1, w - 88);
        const selected = [];
        displayPeaks.sort(function (a, b) { return b.intensity - a.intensity; }).forEach(function (pk) {
          if (selected.length < 8 && selected.every(function (other) { return Math.abs(other.x - pk.x) >= spacingNm; })) selected.push(pk);
        });
        displayPeaks = selected;
      }
      const points = displayPeaks.map(function (pk) {
        return { x: pk.x, y: pk.intensity };
      });

      if (!chartBase.canvas) chartBase.canvas = document.createElement('canvas');
      chartBase.geom = S.plot.lineChart(chartBase.canvas, {
        size: { w: w, h: h, dpr: dpr },
        series: [{ x: det.lambdaNm, y: det.intensity, color: '#269db8', width: 2, glow: 6 }],
        xMin: lo, xMax: hi, yMin: 0, yMax: 1.05,
        xLabel: '波长 λ / nm',
        yLabel: '归一化强度',
        xTickCount: 6,
        markers: markers,
        points: points,
        cursor: null
      });
      chartBase.view = view;
      chartBase.showTheory = state.showTheory;
      chartBase.theme = theme;
      chartBase.w = w;
      chartBase.h = h;
      chartBase.dpr = dpr;
      $('chartMeta').textContent = 'λ ' + Math.round(lo) + '–' + Math.round(hi) + ' nm · ' + view.p.samples + ' 点';
    }

    chartGeom = chartBase.geom;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(chartBase.canvas, 0, 0);
    c.restore();

    const cursor = state.cursor.lambda;
    if (Number.isFinite(cursor)) {
      let cursorY = NaN;
      const iv = S.recognize.interpDetector(det, cursor);
      if (iv != null) cursorY = iv;
      S.plot.drawCursor(c, chartGeom, { x: cursor, y: cursorY });
    }
  }

  /* ---------------- 查询与读数 ---------------- */

  function nearestPeak(lam) {
    if (!view) return null;
    let best = null, bd = Infinity;
    for (let i = 0; i < view.det.peaks.length; i++) {
      const d = Math.abs(view.det.peaks[i].x - lam);
      if (d < bd) { bd = d; best = view.det.peaks[i]; }
    }
    const tol = Math.max(1.5, view.det.metrics.fwhmNm * 1.5);
    return best && bd <= tol ? best : null;
  }

  function updateReadout() {
    const box = $('queryResult');
    if (!view) return;
    const lam = state.cursor.lambda;
    if (!Number.isFinite(lam)) {
      box.innerHTML = '移动光标到曲线或探测器上读取数值。点击可钉住，双击清除。';
      return;
    }
    const p = view.p;
    const y = P.yForLambda(p, lam, 1);
    const inside = y != null && Math.abs(y) <= p.detectorWidthMm / 2;
    const I = S.recognize.interpDetector(view.det, lam);
    const theta = inside ? (p.thetaC + Math.atan(y / p.distanceMm)) * 180 / Math.PI : NaN;
    const pk = nearestPeak(lam);
    box.innerHTML =
      '<div class="q-head"><span>λ = <span class="lam">' + lam.toFixed(2) + ' nm</span></span>' +
      '<span>' + (inside ? '范围内' : '超出范围') + '</span></div>' +
      '<div class="q-grid">' +
      '<span>探测器位置</span><span>' + (inside ? y.toFixed(3) + ' mm' : '—') + '</span>' +
      '<span>衍射角 θ</span><span>' + (inside ? theta.toFixed(2) + '°' : '—') + '</span>' +
      '<span>归一化强度</span><span>' + (I != null ? I.toFixed(3) : '—') + '</span>' +
      '<span>最近谱峰</span><span>' + (pk ? pk.x.toFixed(2) + ' nm' : '—') + '</span>' +
      '<span>峰值强度</span><span>' + (pk ? pk.intensity.toFixed(2) : '—') + '</span>' +
      '</div>' +
      '<div class="q-note">' + (state.cursor.pinned ? '已钉住 · 双击曲线或探测器清除' : '单击钉住光标') + '</div>';
  }

  function refreshCursorViews() {
    cancelCursorRefresh();
    if (!view) return;
    if (isBenchView()) {
      drawChart();
      drawDetectorImage();
    }
    updateReadout();
  }

  /* ---------------- 交互 ---------------- */

  function bindHover() {
    const chart = $('chartCanvas');
    chart.addEventListener('mousemove', function (e) {
      if (!view || state.cursor.pinned || !chartGeom) return;
      const rect = chart.getBoundingClientRect();
      const X = e.clientX - rect.left;
      if (X < chartGeom.left || X > chartGeom.right) return;
      state.cursor.lambda = chartGeom.fromPx(X);
      scheduleCursorRefresh();
    });
    chart.addEventListener('mouseleave', function () {
      if (state.cursor.pinned) return;
      state.cursor.lambda = null;
      refreshCursorViews();
    });
    chart.addEventListener('click', function (e) {
      if (!view || !chartGeom) return;
      const rect = chart.getBoundingClientRect();
      const X = e.clientX - rect.left;
      if (X < chartGeom.left || X > chartGeom.right) return;
      state.cursor.lambda = chartGeom.fromPx(X);
      state.cursor.pinned = true;
      refreshCursorViews();
    });
    chart.addEventListener('dblclick', function () {
      state.cursor.lambda = null;
      state.cursor.pinned = false;
      refreshCursorViews();
    });

    const detCanvas = $('detectorCanvas');
    function detLambda(e) {
      if (!view) return null;
      const rect = detCanvas.getBoundingClientRect();
      const X = e.clientX - rect.left;
      const W = rect.width;
      if (X < 0 || X > W) return null;
      const width = detCanvas.clientWidth;
      const x = Math.min(width - 1, Math.floor(X * width / W));
      const lam = view.det.lambdaNm[S.plot.strongestPixel(view.det.intensity, x, width)];
      return Number.isFinite(lam) ? lam : null;
    }
    detCanvas.addEventListener('mousemove', function (e) {
      if (!view || state.cursor.pinned) return;
      const lam = detLambda(e);
      if (lam == null) return;
      state.cursor.lambda = lam;
      scheduleCursorRefresh();
    });
    detCanvas.addEventListener('mouseleave', function () {
      if (state.cursor.pinned) return;
      state.cursor.lambda = null;
      refreshCursorViews();
    });
    detCanvas.addEventListener('click', function (e) {
      const lam = detLambda(e);
      if (lam == null) return;
      state.cursor.lambda = lam;
      state.cursor.pinned = true;
      refreshCursorViews();
    });
    detCanvas.addEventListener('dblclick', function () {
      state.cursor.lambda = null;
      state.cursor.pinned = false;
      refreshCursorViews();
    });
  }

  function doQuery() {
    cancelCursorRefresh();
    const v = parseFloat($('queryInput').value);
    if (!Number.isFinite(v)) {
      $('queryResult').textContent = '请输入有效波长（nm）。';
      return;
    }
    state.cursor.lambda = v;
    state.cursor.pinned = true;
    refreshCursorViews();
  }

  /* ---------------- 控件绑定 ---------------- */

  const RANGE_BINDINGS = [
    ['linesPerMm', 'linesPerMm'],
    ['illumWidthMm', 'illumWidthMm'],
    ['slitWidthMm', 'slitWidthMm'],
    ['distanceMm', 'distanceMm'],
    ['centerNm', 'centerNm'],
    ['detectorWidthMm', 'detectorWidthMm']
  ];

  function paramText(key, v) {
    if (key === 'centerNm') return String(Number(Number(v).toFixed(1)));
    if (key === 'slitWidthMm') return Number(v).toFixed(2);
    return String(Math.round(Number(v)));
  }

  function paintRange(el) {
    const min = Number(el.min), max = Number(el.max), v = Number(el.value);
    const pct = max > min ? Math.max(0, Math.min(100, (v - min) / (max - min) * 100)) : 0;
    el.style.setProperty('--p', pct.toFixed(1) + '%');
  }

  function paintAllRanges(root) {
    (root || document).querySelectorAll('input[type="range"]').forEach(paintRange);
  }

  function bindControls() {
    RANGE_BINDINGS.forEach(function (pair) {
      const el = $(pair[0]);
      const out = $(pair[0] + 'Out');
      el.addEventListener('input', function () {
        state.params[pair[1]] = Number(el.value);
        out.textContent = paramText(pair[1], el.value);
        paintRange(el);
        scheduleRender();
      });
    });

    $('noisePct').addEventListener('input', function () {
      state.noisePct = Number(this.value);
      $('noisePctOut').textContent = state.noisePct.toFixed(1) + '%';
      paintRange(this);
      scheduleRender();
    });

    $('samples').addEventListener('change', function () {
      state.params.samples = Number(this.value);
      $('samplesOut').textContent = String(this.value);
      scheduleRender();
    });

    $('ghostToggle').addEventListener('change', function () {
      state.includeSecondOrder = this.checked;
      scheduleRender();
    });
    $('theoryToggle').addEventListener('change', function () {
      state.showTheory = this.checked;
      scheduleRender();
    });

    $('sourceSelect').addEventListener('change', function () {
      state.sourceId = this.value;
      updateSourceUI();
      scheduleRender();
    });

    $('addCustomLine').addEventListener('click', function () {
      state.customLines.push({ nm: 500, I: 50 });
      buildCustomRows();
      scheduleRender();
    });

    $('queryBtn').addEventListener('click', doQuery);
    $('queryInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') doQuery();
    });

    $('resetBtn').addEventListener('click', resetAll);
    $('exportBtn').addEventListener('click', exportCSV);

    document.querySelectorAll('#mainNav .nav-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { setView(btn.dataset.view); });
    });
    $('backToBench').addEventListener('click', function () { setView('bench'); });
    $('navToggle').addEventListener('click', function () {
      const open = document.body.dataset.navOpen !== 'true';
      setNavOpen(open);
      if (open) document.querySelector('#mainNav .nav-btn.active').focus();
    });
    $('navBackdrop').addEventListener('click', function () { setNavOpen(false); $('navToggle').focus(); });
    document.querySelectorAll('[data-jump]').forEach(function (btn) {
      btn.addEventListener('click', function () { setView(btn.dataset.jump); });
    });
    $('compareDetails').addEventListener('toggle', function () { if (this.open) scheduleRender(); });
    $('controlToggle').addEventListener('click', function () {
      const open = document.body.dataset.controlsOpen !== 'true';
      document.body.dataset.controlsOpen = String(open);
      this.setAttribute('aria-expanded', String(open));
      this.textContent = open ? '收起参数' : '展开参数';
    });

    $('presentationBtn').addEventListener('click', function () {
      setPresentation(document.body.dataset.presentation !== 'true');
    });
    const fullscreenButton = $('fullscreenBtn');
    function syncFullscreen() {
      const enabled = !!document.fullscreenElement;
      fullscreenButton.setAttribute('aria-pressed', String(enabled));
      fullscreenButton.querySelector('span').textContent = enabled ? '退出全屏' : '进入全屏';
      fullscreenButton.removeAttribute('aria-label');
      $('fullscreenStatus').textContent = '';
      scheduleRender();
    }
    let fullscreenAttempt = 0;
    fullscreenButton.addEventListener('click', async function () {
      const attempt = ++fullscreenAttempt, entering = !document.fullscreenElement;
      const fallback = setTimeout(function () {
        if (attempt === fullscreenAttempt && entering && !document.fullscreenElement) $('fullscreenStatus').textContent = '浏览器尚未进入全屏，可尝试按 F11。';
      }, 2500);
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
        else $('fullscreenStatus').textContent = '当前浏览器不支持全屏，请尝试按 F11。';
      } catch (error) {
        $('fullscreenStatus').textContent = '全屏未开启，可在独立浏览器中打开或按 F11。';
      } finally { clearTimeout(fallback); }
    });
    document.addEventListener('fullscreenchange', syncFullscreen);
    syncFullscreen();
    $('motionBtn').addEventListener('click', function () {
      S.bench.setMotion(!S.bench.status().enabled);
      updateMotionButton();
      if (!S.bench.status().enabled) document.querySelector('.detector-screen').classList.remove('acquiring');
    });
    window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', updateMotionButton);
    updateMotionButton();
    document.querySelectorAll('[data-demo-source]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        appApi.applyConfig(preset(btn.dataset.demoSource));
      });
    });
    $('themeBtn').addEventListener('click', toggleTheme);
    $('guideBtn').addEventListener('click', openGuide);
    $('guideClose').addEventListener('click', function () { closeGuide(false); });
    $('guidePrev').addEventListener('click', function () {
      if (guideIndex > 0) { guideIndex--; renderGuide(); }
    });
    $('guideRestart').addEventListener('click', function () {
      guideIndex = 0;
      guideCompleted = false;
      renderGuide();
    });
    $('guideNext').addEventListener('click', function () {
      if (guideIndex < GUIDE_STEPS.length - 1) { guideIndex++; renderGuide(); }
      else closeGuide(true);
    });
    $('guideApply').addEventListener('click', function () {
      if (GUIDE_STEPS[guideIndex]) GUIDE_STEPS[guideIndex].run();
      collapseGuideToBar();
    });
    $('guideBarPrev').addEventListener('click', function () {
      if (guideIndex > 0) {
        guideIndex--;
        renderGuide();
        if (GUIDE_STEPS[guideIndex]) GUIDE_STEPS[guideIndex].run();
      }
    });
    $('guideBarRun').addEventListener('click', function () {
      if (GUIDE_STEPS[guideIndex]) GUIDE_STEPS[guideIndex].run();
    });
    $('guideBarNext').addEventListener('click', function () {
      if (guideIndex < GUIDE_STEPS.length - 1) {
        guideIndex++;
        renderGuide();
        if (GUIDE_STEPS[guideIndex]) GUIDE_STEPS[guideIndex].run();
      } else {
        closeGuide(true);
      }
    });
    $('guideBarExpand').addEventListener('click', openGuide);
    $('guideBarClose').addEventListener('click', function () { closeGuide(false); });
    $('guideModal').addEventListener('click', function (e) {
      if (e.target === this) closeGuide(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey && isGuideModalOpen()) {
        trapGuideFocus(e);
        return;
      }
      if (e.key !== 'Escape') return;
      if (isGuideActive()) {
        closeGuide(false);
        return;
      }
      if (document.body.dataset.presentation === 'true') setPresentation(false);
      if (document.body.dataset.navOpen === 'true') { setNavOpen(false); $('navToggle').focus(); }
    });

    $('saveA').addEventListener('click', function () { saveSlot('A'); });
    $('saveB').addEventListener('click', function () { saveSlot('B'); });
    $('loadA').addEventListener('click', function () {
      if (compare.A) appApi.applyConfig(compare.A);
    });
    $('loadB').addEventListener('click', function () {
      if (compare.B) appApi.applyConfig(compare.B);
    });
    $('clearCompare').addEventListener('click', clearSlots);

    document.addEventListener('click', function (e) {
      const btn = e.target.closest ? e.target.closest('[data-png]') : null;
      if (!btn || btn.disabled) return;
      exportCanvasPNG($(btn.getAttribute('data-png')), btn.getAttribute('data-png-name'));
    });

    document.addEventListener('input', function (e) {
      if (e.target && e.target.type === 'range') paintRange(e.target);
    });
  }

  function preset(id) {
    const params = { ...DEFAULTS.params };
    if (id === 'sodium') Object.assign(params, { linesPerMm: 1000, slitWidthMm: 0.05, detectorWidthMm: 10, centerNm: 589.3 });
    return { sourceId: id, params };
  }

  function matchesPreset(id) {
    return state.sourceId === id && Object.entries(preset(id).params).every(([key, value]) => state.params[key] === value);
  }

  function updateSourceUI() {
    let note = '';
    if (state.sourceId === 'custom') {
      note = '波长 350–1100 nm，强度 0–1000。超限或强度为零的谱线不参与计算。';
    } else {
      const src = S.sources.get(state.sourceId);
      note = src ? src.note : '';
    }
    $('sourceNote').textContent = note;
    $('customEditor').classList.toggle('hidden', state.sourceId !== 'custom');
    document.querySelectorAll('[data-demo-source]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(matchesPreset(btn.dataset.demoSource)));
    });
  }

  function buildCustomRows() {
    const wrap = $('customRows');
    wrap.innerHTML = '';
    state.customLines.forEach(function (line, idx) {
      const row = document.createElement('div');
      row.className = 'custom-row';
      const wl = document.createElement('input');
      wl.type = 'number'; wl.min = '350'; wl.max = '1100'; wl.step = '0.1'; wl.value = line.nm;
      const it = document.createElement('input');
      it.type = 'number'; it.min = '0'; it.max = '1000'; it.step = '1'; it.value = line.I;
      const rm = document.createElement('button');
      wl.setAttribute('aria-label', `第 ${idx + 1} 条谱线波长（nm）`);
      it.setAttribute('aria-label', `第 ${idx + 1} 条谱线相对强度`);
      rm.type = 'button'; rm.className = 'remove'; rm.title = '删除'; rm.textContent = '×';
      wl.addEventListener('input', function () {
        state.customLines[idx].nm = Number(wl.value);
        scheduleRender();
      });
      it.addEventListener('input', function () {
        state.customLines[idx].I = Number(it.value);
        scheduleRender();
      });
      rm.addEventListener('click', function () {
        state.customLines.splice(idx, 1);
        buildCustomRows();
        scheduleRender();
      });
      row.appendChild(wl); row.appendChild(it); row.appendChild(rm);
      wrap.appendChild(row);
    });
  }

  function syncControls() {
    RANGE_BINDINGS.forEach(function (pair) {
      const el = $(pair[0]);
      el.value = state.params[pair[1]];
      $(pair[0] + 'Out').textContent = paramText(pair[1], state.params[pair[1]]);
    });
    $('samples').value = String(state.params.samples);
    $('samplesOut').textContent = String(state.params.samples);
    $('noisePct').value = state.noisePct;
    $('noisePctOut').textContent = state.noisePct.toFixed(1) + '%';
    $('ghostToggle').checked = state.includeSecondOrder;
    $('theoryToggle').checked = state.showTheory;
    $('sourceSelect').value = state.sourceId;
    updateSourceUI();
    buildCustomRows();
    paintAllRanges();
  }

  function resetAll() {
    cancelCursorRefresh();
    state.sourceId = DEFAULTS.sourceId;
    state.params = Object.assign({}, DEFAULTS.params);
    state.noisePct = DEFAULTS.noisePct;
    state.includeSecondOrder = false;
    state.showTheory = true;
    state.cursor.lambda = null;
    state.cursor.pinned = false;
    syncControls();
    render();
  }

  /* ---------------- 导出 ---------------- */

  function download(name, text, mime) {
    const blob = new Blob(['﻿' + text], { type: (mime || 'text/csv') + ';charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  function timestamp() {
    const d = new Date();
    const p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes());
  }

  function exportCSV() {
    if (!view) return;
    const p = view.p, det = view.det, src = view.source;
    const lines = [];
    lines.push('# 光栅光谱分析虚拟实验室 — 光谱数据导出');
    lines.push('# 光源: ' + src.name + ' (' + src.id + ')');
    lines.push('# 参数: 刻线密度=' + p.linesPerMm + ' 条/mm, 有效照明=' + p.illumWidthMm +
      ' mm, 狭缝=' + p.slitWidthMm.toFixed(2) + ' mm, L=' + p.distanceMm +
      ' mm, 探测器宽=' + p.detectorWidthMm + ' mm, 采样=' + p.samples +
      ', 中心波长=' + p.centerNm + ' nm, 噪声=' + (p.noise * 100).toFixed(1) + '%, 二级鬼线=' +
      (state.includeSecondOrder ? '开' : '关'));
    lines.push('# 工作级次: +1; 波长由探测器位置反演；强度按本谱最大值归一化');
    lines.push('pixel_index,y_mm,lambda_nm,intensity_norm');
    for (let i = 0; i < det.intensity.length; i++) {
      const lam = det.lambdaNm[i];
      lines.push(i + ',' + det.yMm[i].toFixed(5) + ',' +
        (Number.isFinite(lam) ? lam.toFixed(4) : '') + ',' + det.intensity[i].toFixed(6));
    }
    download('spectrum_' + src.id + '_' + timestamp() + '.csv', lines.join('\n'));
  }

  /* ---------------- 图片导出 ---------------- */

  function exportCanvasPNG(canvas, name) {
    if (!canvas || !canvas.width || !canvas.height) return;
    const tmp = document.createElement('canvas');
    tmp.width = canvas.width;
    tmp.height = canvas.height;
    const ctx = tmp.getContext('2d');
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, tmp.width, tmp.height);
    ctx.drawImage(canvas, 0, 0);
    const a = document.createElement('a');
    a.href = tmp.toDataURL('image/png');
    a.download = (name || canvas.id) + '_' + timestamp() + '.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  /* ---------------- A/B 方案对比 ---------------- */

  const compare = { A: null, B: null };

  function saveSlot(slot) {
    compare[slot] = currentConfig();
    updateCompare();
  }

  function clearSlots() {
    compare.A = null;
    compare.B = null;
    updateCompare();
  }

  function updateCompare() {
    const hasA = !!compare.A, hasB = !!compare.B;
    $('loadA').disabled = !hasA;
    $('loadB').disabled = !hasB;
    $('clearCompare').disabled = !hasA && !hasB;
    $('compareMeta').textContent = (!hasA && !hasB) ? '尚未保存方案' :
      (hasA && hasB) ? 'A / B 均已保存' : (hasA ? '已保存方案 A' : '已保存方案 B');
    drawCompare();
    if (isBenchView()) buildCompareTable();
  }

  function drawCompare() {
    const canvas = $('compareCanvas');
    if (!canvas || !isBenchView() || !$('compareDetails').open) return;
    const entries = [];
    ['A', 'B'].forEach(function (key) {
      if (!compare[key]) return;
      entries.push({
        key: key,
        v: buildView(compare[key]),
        color: key === 'A' ? '#269db8' : '#c08b21'
      });
    });
    $('comparePng').disabled = entries.length === 0;
    let lo = Infinity, hi = -Infinity;
    entries.forEach(function (e) {
      const lam = e.v.det.lambdaNm;
      for (let i = 0; i < lam.length; i++) {
        if (!Number.isFinite(lam[i])) continue;
        if (lam[i] < lo) lo = lam[i];
        if (lam[i] > hi) hi = lam[i];
      }
    });
    if (!entries.length || !(hi > lo)) {
      const prep = S.plot.prepare(canvas);
      prep.ctx.fillStyle = '#0d1117';
      prep.ctx.fillRect(0, 0, prep.w, prep.h);
      prep.ctx.fillStyle = 'rgba(152,161,172,0.6)';
      prep.ctx.font = '12px "Microsoft YaHei UI", "Segoe UI", sans-serif';
      prep.ctx.textAlign = 'center';
      prep.ctx.textBaseline = 'middle';
      prep.ctx.fillText('保存方案 A 和方案 B 后，这里会叠加两条光谱曲线', prep.w / 2, prep.h / 2);
      return;
    }
    const xMin = Math.max(300, lo), xMax = Math.min(1100, hi);
    S.plot.lineChart(canvas, {
      series: entries.map(function (e) {
        return { x: e.v.det.lambdaNm, y: e.v.det.intensity, color: e.color, width: 2 };
      }),
      xMin: xMin,
      xMax: Math.max(xMin + 1, xMax),
      yMin: 0,
      yMax: 1.05,
      xLabel: '波长 λ / nm',
      yLabel: '归一化强度',
      xTickCount: 6
    });
  }

  function compareRange(v) {
    const { sampledLo, sampledHi } = v.det.coverage;
    return sampledLo == null ? '—' : Math.round(sampledLo) + '–' + Math.round(sampledHi) + ' nm';
  }

  function buildCompareTable() {
    const box = $('compareTable');
    if (S.labs && S.labs.enhanceScrollableTables) S.labs.enhanceScrollableTables(box);
    const a = compare.A ? buildView(compare.A) : null;
    const b = compare.B ? buildView(compare.B) : null;
    if (!a && !b) { box.innerHTML = ''; return; }
    function pair(fn) {
      return [a ? fn(a) : '—', b ? fn(b) : '—'];
    }
    const rows = [
      ['光源', pair(function (v) { return esc(v.source.name); })],
      ['探测范围', pair(compareRange)],
      ['刻线密度', pair(function (v) { return v.p.linesPerMm + ' 条/mm'; })],
      ['狭缝 / 探测器宽', pair(function (v) {
        return v.p.slitWidthMm.toFixed(2) + ' / ' + v.p.detectorWidthMm + ' mm';
      })],
      ['仪器 FWHM', pair(function (v) { return fmtNum(v.det.metrics.fwhmNm, 3) + ' nm'; })],
      ['空间色散', pair(function (v) { return fmtNum(v.det.metrics.dispersion, 4) + ' mm/nm'; })],
      ['有效分辨本领', pair(function (v) { return Math.round(v.det.metrics.Reff); })]
    ];
    box.innerHTML = '<table class="data-table"><thead><tr><th>指标</th><th class="num">方案 A</th>' +
      '<th class="num">方案 B</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td>' + r[0] + '</td><td class="num">' + r[1][0] +
          '</td><td class="num">' + r[1][1] + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  /* ---------------- 状态提示 Toast ---------------- */

  let toastTimer = 0;

  function showStatus(message, durationMs) {
    const el = $('appToast');
    if (!el) return;
    clearTimeout(toastTimer);
    el.textContent = message || '';
    if (!message) return;
    const ms = durationMs == null ? 3600 : durationMs;
    if (ms > 0) {
      toastTimer = setTimeout(function () {
        el.textContent = '';
        toastTimer = 0;
      }, ms);
    }
  }

  /* ---------------- 演示向导 ---------------- */

  let guideMode = 'closed'; // 'closed' | 'modal' | 'bar'
  let guideIndex = 0;
  let guideCompleted = false;
  let guideReturnFocus = null;
  let GUIDE_STEPS = [];

  function buildGuide() {
    GUIDE_STEPS = [
      {
        title: '认识主实验台',
        text: '左侧设置光源与光栅参数，探测器参数可以展开调整。右侧依次显示分光光路、探测器光谱与光强曲线，下方提供仪器指标和波长查询。先恢复默认汞灯光谱，看看特征谱线落在哪里。',
        run: function () {
          setView('bench');
          appApi.applyConfig({
            sourceId: 'mercury',
            params: {
              linesPerMm: 600, illumWidthMm: 20, slitWidthMm: 0.10,
              distanceMm: 200, detectorWidthMm: 60, samples: 2048, centerNm: 580
            },
            noisePct: 0.5
          });
        }
      },
      {
        title: '狭缝越宽，谱线越"糊"',
        text: '把入射狭缝从 0.10 mm 拉到 0.50 mm：狭缝像的几何展宽变大，仪器 FWHM 上升，曲线上的尖峰被抹平。这就是"提高光通量"与"保持分辨能力"之间的取舍。',
        run: function () {
          setView('bench');
          appApi.applyConfig({ params: { slitWidthMm: 0.50 } });
        }
      },
      {
        title: '让钠双线分开',
        text: '进入分辨本领页。默认的钠 D 双线（589.0 / 589.6 nm）在普通工况下不可分辨；点"自动优化参数"后，仪器会切到高刻线密度、窄狭缝和小探测器，两条谱线出现两个峰。',
        run: function () {
          setView('resolution');
          setTimeout(function () {
            if (S.labs && S.labs.guide) S.labs.guide('optimize');
          }, 120);
        }
      },
      {
        title: '盲测识别未知光源',
        text: '进入智能识别页，自动载入全谱段配置、生成一个隐藏标签的未知光源并完成识别。随后可以运行 12 次盲测，看匹配度排序与正确率；种子固定时可复现。',
        run: function () {
          setView('recognition');
          setTimeout(function () {
            if (S.labs && S.labs.guide) S.labs.guide('recognize');
          }, 120);
        }
      },
      {
        title: '工程方案对比',
        text: '进入工程任务页。任务一给出三套整机方案（低刻线密度 / 均衡 / 高分辨），任务二对比不同狭缝下的光通量与分辨能力，任务三可跑工程盲测。参数都可以一键载回实验台。',
        run: function () {
          setView('engineering');
        }
      }
    ];
  }

  function trapGuideFocus(e) {
    const modal = $('guideModal');
    const items = getGuideFocusable(modal);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !modal.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !modal.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }

  function renderGuide() {
    const step = GUIDE_STEPS[guideIndex];
    const isFirst = guideIndex === 0;
    const isLast = guideIndex === GUIDE_STEPS.length - 1;
    $('guideDots').innerHTML = GUIDE_STEPS.map(function (_, i) {
      return '<i class="' + (i === guideIndex ? 'active' : '') + '"></i>';
    }).join('');
    $('guideStepTitle').textContent = (guideIndex + 1) + '. ' + step.title;
    $('guideStepText').textContent = step.text;
    const prevBtn = $('guidePrev');
    const restartBtn = $('guideRestart');
    const barPrevBtn = $('guideBarPrev');
    if (isFirst && document.activeElement === prevBtn) {
      $('guideNext').focus();
    }
    if (isFirst && document.activeElement === restartBtn) {
      $('guideApply').focus();
    }
    if (isFirst && document.activeElement === barPrevBtn) {
      $('guideBarNext').focus();
    }
    prevBtn.disabled = isFirst;
    restartBtn.classList.toggle('hidden', isFirst);
    $('guideNext').textContent = isLast ? '完成' : '下一步';
    $('guideFoot').textContent = '第 ' + (guideIndex + 1) + ' / ' + GUIDE_STEPS.length +
      ' 步 · 点"执行这一步"会折叠为底部控制栏，方便直接观察画面变化';
    $('guideBarStep').textContent = (guideIndex + 1) + ' / ' + GUIDE_STEPS.length;
    $('guideBarTitle').textContent = step.title;
    barPrevBtn.disabled = isFirst;
    $('guideBarNext').textContent = isLast ? '完成' : '下一步';
    if (guideMode === 'bar') syncGuideBarClearance();
  }

  function syncGuideBarClearance() {
    const root = document.documentElement;
    const barHost = $('guideBar');
    if (guideMode !== 'bar' || !barHost || barHost.classList.contains('hidden')) {
      root.removeAttribute('data-guide-bar');
      root.style.removeProperty('--guide-bar-clearance');
      return;
    }
    root.setAttribute('data-guide-bar', 'true');
    const bar = barHost.querySelector('.guide-bar') || barHost;
    const rect = bar.getBoundingClientRect();
    const bottom = parseFloat(window.getComputedStyle(barHost).bottom) || 0;
    if (rect.height > 0) {
      const clearance = Math.ceil(rect.height + bottom + 16);
      root.style.setProperty('--guide-bar-clearance', clearance + 'px');
    } else {
      root.style.removeProperty('--guide-bar-clearance');
    }
  }

  function openGuide() {
    const modal = $('guideModal');
    const bar = $('guideBar');
    if (guideCompleted) {
      guideIndex = 0;
      guideCompleted = false;
    }
    if (!isGuideActive()) {
      const active = document.activeElement;
      guideReturnFocus = (active && active instanceof HTMLElement && active !== document.body && !modal.contains(active) && !bar.contains(active))
        ? active
        : $('guideBtn');
    }
    guideMode = 'modal';
    bar.classList.add('hidden');
    syncGuideBarClearance();
    renderGuide();
    modal.classList.remove('hidden');
    setGuideBackgroundInert(true);
    $('guideClose').focus();
  }

  function collapseGuideToBar() {
    guideMode = 'bar';
    $('guideModal').classList.add('hidden');
    renderGuide();
    $('guideBar').classList.remove('hidden');
    syncGuideBarClearance();
    setNavOpen(document.body.dataset.navOpen === 'true');
    $('guideBarNext').focus();
  }

  function closeGuide(completed) {
    if (!isGuideActive()) return;
    const wasModal = isGuideModalOpen();
    const bar = $('guideBar');
    const active = document.activeElement;
    const shouldRestoreFocus = wasModal || !active || active === document.body || active === document.documentElement || (bar && bar.contains(active));
    guideMode = 'closed';
    $('guideModal').classList.add('hidden');
    bar.classList.add('hidden');
    syncGuideBarClearance();
    if (completed) {
      guideCompleted = true;
      guideIndex = 0;
    }
    setNavOpen(document.body.dataset.navOpen === 'true');
    const target = guideReturnFocus;
    guideReturnFocus = null;
    if (!shouldRestoreFocus) return;
    if (target && isElementVisible(target) && !target.disabled) {
      target.focus();
    } else {
      const fallback = $('workspaceTitle');
      if (fallback) fallback.focus({ preventScroll: true });
    }
  }

  /* ---------------- 初始化 ---------------- */

  function populateSources() {
    const sel = $('sourceSelect');
    S.sources.ALL.forEach(function (src) {
      const opt = document.createElement('option');
      opt.value = src.id;
      opt.textContent = src.name;
      sel.appendChild(opt);
    });
    const custom = document.createElement('option');
    custom.value = 'custom';
    custom.textContent = '自定义光源';
    sel.appendChild(custom);
    sel.value = state.sourceId;
  }

  const appApi = {
    snapshot: function () { return view; },
    state: state,
    preset, matchesPreset,
    applyConfig: function (cfg) {
      if (cfg && cfg.params) {
        Object.keys(cfg.params).forEach(function (k) {
          if (k in state.params) state.params[k] = cfg.params[k];
        });
      }
      if (cfg && cfg.sourceId) state.sourceId = cfg.sourceId;
      if (cfg && cfg.noisePct != null) state.noisePct = cfg.noisePct;
      if (cfg && cfg.includeSecondOrder != null) state.includeSecondOrder = !!cfg.includeSecondOrder;
      if (cfg && cfg.customLines) {
        state.customLines = cfg.customLines.map(function (l) { return { nm: l.nm, I: l.I }; });
      }
      syncControls();
      render();
    },
    download: download,
    exportCSV: exportCSV,
    reset: resetAll,
    paintRanges: paintAllRanges,
    esc: esc,
    scheduleRender: scheduleRender,
    setView: setView,
    showStatus: showStatus
  };

  function init() {
    populateSources();
    syncControls();
    bindControls();
    bindHover();
    buildGuide();
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    render();
    if (S.labs) S.labs.init(appApi);
    if (S.labs && S.labs.enhanceScrollableTables) S.labs.enhanceScrollableTables($('compareTable'));
    paintAllRanges();
    updateCompare();
    const initial = (location.hash || '').replace('#', '');
    setView(initial === 'bench' ? 'bench' : (LAB_META[initial] ? initial : 'physical'));
    window.addEventListener('resize', function () {
      setNavOpen(document.body.dataset.navOpen === 'true');
      syncGuideBarClearance();
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        invalidateCanvasCaches();
        render();
        if (S.labs && S.labs.onResize) S.labs.onResize();
      }, 160);
    });
    window.SPEC_APP = appApi;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
