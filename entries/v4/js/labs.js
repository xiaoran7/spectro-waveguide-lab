/* ============================================================
   实验页：双缝、光栅衍射与分光、分辨本领、智能识别、
   模型验证、工程任务
   ============================================================ */
(function (global) {
  'use strict';

  const S = global.SPEC;
  const P = S.physics;
  const R = S.recognize;
  const $ = function (id) { return document.getElementById(id); };

  let app = null;
  let activeId = 'ds';
  const refs = {};

  const recogState = { unknown: null, result: null, seed: 1000, blind: null, dbDrawn: false };
  const resState = { pairVals: [500, 550] };
  let valState = null;
  let engTask1 = [];
  let engTask2 = [];

  const ENG_DESIGNS = [
    {
      id: 'A', name: '方案 A · 低刻线密度',
      params: { linesPerMm: 300, illumWidthMm: 25, slitWidthMm: 0.10, distanceMm: 200, detectorWidthMm: 30, samples: 2048, centerNm: 580 }
    },
    {
      id: 'B', name: '方案 B · 均衡',
      params: { linesPerMm: 600, illumWidthMm: 20, slitWidthMm: 0.10, distanceMm: 200, detectorWidthMm: 60, samples: 2048, centerNm: 580 }
    },
    {
      id: 'C', name: '方案 C · 高分辨',
      params: { linesPerMm: 1000, illumWidthMm: 20, slitWidthMm: 0.05, distanceMm: 150, detectorWidthMm: 90, samples: 2048, centerNm: 580 }
    }
  ];

  /* ---------------- 通用 ---------------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(x, d) {
    return Number.isFinite(x) ? Number(x).toFixed(d) : '—';
  }
  function badgeOK(ok, yes, no) {
    return '<span class="badge ' + (ok ? 'ok' : 'no') + '">' + (ok ? yes : no) + '</span>';
  }
  function statGrid(items) {
    return items.map(function (it) {
      const cls = it[2] ? ' ' + it[2] : '';
      return '<div class="stat"><div class="stat-label">' + esc(it[0]) + '</div>' +
        '<div class="stat-value' + cls + '">' + it[1] + '</div></div>';
    }).join('');
  }
  const TABLE_WRAP_LABELS = {
    compareTable: '方案 A / B 对比指标表',
    grTable: '光栅各级衍射光斑数据表',
    wgTable: 'AR 衍射光波导三色耦合数据表',
    resTable: '双谱线分辨参数组合对比表',
    recEvidence: '识别谱峰匹配证据表',
    blTable: '隐藏光源盲测结果表',
    valTable: '模型验证理论与仿真对照表',
    engTask1: '任务一 · 可见光光谱仪设计方案对比表',
    engTask2: '任务二 · 相邻谱线分辨设计对比表'
  };

  function nearestHeadingText(el) {
    const stop = typeof document !== 'undefined' ? document.body : null;
    for (let cur = el; cur && cur !== stop; cur = cur.parentElement) {
      for (let prev = cur.previousElementSibling; prev; prev = prev.previousElementSibling) {
        if (/^H[23]$/.test(prev.tagName)) {
          const text = (prev.textContent || '').trim();
          if (text) return text;
        }
        if (prev.querySelectorAll) {
          const nested = prev.querySelectorAll('h2, h3');
          if (nested.length) {
            const text = (nested[nested.length - 1].textContent || '').trim();
            if (text) return text;
          }
        }
      }
    }
    return '';
  }

  function enhanceScrollableTables(root) {
    const scope = root || (typeof document !== 'undefined' ? document : null);
    if (!scope) return;
    const nodes = scope.matches && scope.matches('.table-wrap')
      ? [scope]
      : (scope.querySelectorAll ? Array.prototype.slice.call(scope.querySelectorAll('.table-wrap')) : []);
    nodes.forEach(function (el) {
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
      if (!el.hasAttribute('role')) el.setAttribute('role', 'region');
      if (!(el.getAttribute('aria-label') || '').trim()) {
        const label = (el.id && TABLE_WRAP_LABELS[el.id]) || nearestHeadingText(el) || '可滚动数据表';
        el.setAttribute('aria-label', label);
      }
    });
  }

  function tableHTML(headers, rows) {
    const head = '<thead><tr>' + headers.map(function (h) {
      const label = typeof h === 'string' ? h : h.label;
      const cls = typeof h === 'object' && h.cls ? ' class="' + h.cls + '"' : '';
      return '<th' + cls + '>' + label + '</th>';
    }).join('') + '</tr></thead>';
    const body = '<tbody>' + rows.map(function (r) {
      return '<tr>' + r.map(function (c) {
        if (c && typeof c === 'object') {
          return '<td' + (c.cls ? ' class="' + c.cls + '"' : '') + '>' + (c.html != null ? c.html : esc(c.text)) + '</td>';
        }
        return '<td>' + esc(c) + '</td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody>';
    return '<table class="data-table">' + head + body + '</table>';
  }
  function rangeField(id, label, min, max, step, value, unit, outText) {
    return '<div class="field"><div class="field-head"><label for="' + id + '">' + label +
      '</label><output id="' + id + 'Out">' + (outText != null ? outText : value) + '</output></div>' +
      '<input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="' + step +
      '" value="' + value + '"><div class="field-foot"><span>' + min + '</span><span>' + unit +
      '</span><span>' + max + '</span></div></div>';
  }
  function isInsideDetector(p, lam) {
    const y = P.yForLambda(p, lam, 1);
    return y != null && Math.abs(y) <= p.detectorWidthMm / 2;
  }
  function coverageSpan(p) {
    const c = P.coverage(p);
    return c.sampledLo == null ? null : [c.sampledLo, c.sampledHi];
  }

  /* ---------------- 面板 HTML ---------------- */

  function panelsHTML() {
    return `
<section class="lab-panel active" id="panel-ds">
  <div class="lab-layout">
    <div class="lab-controls">
      <h3>双缝干涉参数</h3>
      ${rangeField('dsLam', '波长 λ', 400, 700, 0.1, 632.8, 'nm', '632.8 nm')}
      ${rangeField('dsD', '双缝间距 d', 0.10, 0.50, 0.01, 0.25, 'mm', '0.25 mm')}
      ${rangeField('dsL', '缝—屏距离 L', 0.5, 3.0, 0.05, 1.5, 'm', '1.50 m')}
      ${rangeField('dsA', '单缝宽 a', 0.01, 0.10, 0.01, 0.03, 'mm', '0.03 mm')}
      <p class="hint small">远场双缝干涉：Δx = λL/d。单缝宽 a 产生衍射包络。</p>
    </div>
    <div class="lab-plot">
      <div class="plot-head"><span>屏上光强分布</span><span class="head-tools"><span class="mono" id="dsMeta">—</span><button type="button" class="png-btn" data-png="dsCanvas" data-png-name="双缝干涉光强分布">PNG</button></span></div>
      <canvas id="dsCanvas" class="ds-canvas" role="img" aria-label="双缝干涉屏上光强分布曲线">双缝干涉与单缝衍射包络屏上光强分布图。</canvas>
      <div class="stat-grid" id="dsStats"></div>
      <p class="lab-note">多缝光栅的主极大满足 d sinθ = mλ；小角度下 x = mλL/d，正是光谱仪分光与波长反演的基础。虚线条件：干涉条纹间距大于采样间隔时才逐条可辨。</p>
    </div>
  </div>
</section>

<section class="lab-panel" id="panel-grating">
  <div class="lab-layout">
    <div class="lab-controls">
      <h3>光栅衍射参数</h3>
      ${rangeField('grLam', '波长 λ', 380, 780, 1, 589, 'nm', '589 nm')}
      ${rangeField('grLpm', '刻线密度', 300, 1000, 10, 600, '条/mm', '600')}
      ${rangeField('grL', '屏距 L', 100, 300, 5, 200, 'mm', '200 mm')}
      <p class="hint small">显示 ±2 级衍射。光栅方程 d sinθ = mλ，屏上位置 x = L tanθ；屏宽固定 500 mm。</p>
    </div>
    <div class="lab-plot">
      <div class="plot-head"><span>各级衍射光斑（单色光）</span><span class="head-tools"><span class="mono" id="grMeta">—</span><button type="button" class="png-btn" data-png="grCanvas" data-png-name="光栅衍射光斑">PNG</button></span></div>
      <canvas id="grCanvas" class="grating-canvas" role="img" aria-label="单色光各级衍射光斑分布图">单色光经光栅形成的各级衍射光斑位置分布图。</canvas>
      <div class="table-wrap" id="grTable"></div>
      <div class="plot-head" style="margin-top:16px"><span>多波长分光</span><span class="head-tools"><span class="mono">430 / 546 / 650 nm</span><button type="button" class="png-btn" data-png="grMulti" data-png-name="多波长分光">PNG</button></span></div>
      <div class="legend" id="grLegend"></div>
      <canvas id="grMulti" class="multi-canvas" role="img" aria-label="多波长光栅分光空间位置分布图">430、546 与 650 nm 多波长光栅分光位置分布图。</canvas>
      <p class="lab-note">同一级次中，不同波长的谱线在空间上分开。测量谱线位置、由光栅方程反演波长，即为光谱仪的基本工作原理。</p>
    </div>
  </div>
</section>

<section class="lab-panel" id="panel-waveguide">
  <div class="lab-layout">
    <div class="lab-controls">
      <h3>单层玻璃波导</h3>
      ${rangeField('wgIncidence', '耦入角 θᵢ', -90, 90, .1, 0, '°', '0°')}
      ${rangeField('wgPeriod', '光栅周期 d', 350, 500, 1, 400, 'nm', '400 nm')}
      ${rangeField('wgIndex', '玻璃折射率 n', 1.5, 2, .01, 1.8, '无量纲', '1.80')}
      <label class="field-block">衍射级次 m<select id="wgOrder"><option value="1">+1 级</option><option value="-1">−1 级</option></select></label>
      ${rangeField('wgAmbient', '环境光入射角', -90, 90, 1, -50, '°', '−50°')}
      <button class="btn small" id="wgReset">恢复初始角度和镜片</button>
      <p class="hint">角度均相对法线。先将耦入角调到 ±20°，再比较三色中哪一种最先漏出或截止。</p>
    </div>
    <div class="lab-plot">
      <div class="plot-head"><span>镜片内的传播路径</span><button class="btn small" id="wgExport">导出三色数据 CSV</button></div>
      <div id="wgRays" class="wg-rays"></div>
      <div class="wg-result"><strong id="wgFov"></strong><span id="wgCritical"></span></div>
      <div class="table-wrap" id="wgTable"></div>
      <p class="lab-note">耦合关系 n sinθₘ = sinθᵢ + mλ/d。右端绝对值 ≤ 1 时漏出，≥ n 时截止；仅在两者之间全反射。导通区间不含临界点，表中角度已四舍五入。示意图分色展示同一镜片截面，未模拟效率、偏振与多次耦出。</p>
      <h3 class="wg-ambient-title">为什么能看到彩虹？</h3><p id="wgRainbow" class="hint"></p>
      <p class="hint">环境光单独按空气到空气透射衍射计算：sinθ出 = sinθ环境 + mλ/d。改变环境光入射角，观察不同波长的出射方向。多层分色设计可分别调整耦合条件。</p>
    </div>
  </div>
</section>

<section class="lab-panel" id="panel-resolution">
  <div class="lab-layout">
    <div class="lab-controls">
      <h3>双谱线分辨</h3>
      <label class="field-block"><span class="field-head"><span>双线对</span></span>
        <select id="resPair">
          <option value="500/550">500 / 550 nm</option>
          <option value="500/510">500 / 510 nm</option>
          <option value="500/502">500 / 502 nm</option>
          <option value="589" selected>589.0 / 589.6 nm（钠 D 双线）</option>
          <option value="custom">自定义</option>
        </select>
      </label>
      <div id="resCustom" class="hidden">
        <div class="field-head"><label for="resLam1">λ₁ / nm</label>
          <input type="number" id="resLam1" min="380" max="780" value="600" step="0.1" style="width:98px"></div>
        <div class="field-head"><label for="resLam2">λ₂ / nm</label>
          <input type="number" id="resLam2" min="380" max="780" value="601" step="0.1" style="width:98px"></div>
      </div>
      <div class="action-row">
        <button type="button" class="btn" id="resRefresh">按当前参数判定</button>
        <button type="button" class="btn primary" id="resOptimize">自动优化参数</button>
      </div>
      <p class="hint small" id="resMsg">判定标准：两峰之间谷深比 ≤ 0.8 视为可分辨（教学判据）。</p>
    </div>
    <div class="lab-plot">
      <div class="plot-head"><span>双线光谱（当前仪器）</span><span class="head-tools"><span class="mono" id="resMeta">—</span><button type="button" class="png-btn" data-png="resCanvas" data-png-name="双线光谱">PNG</button></span></div>
      <div class="res-param-bar" id="resParamBar" role="group" aria-label="分辨本领实时仪器参数">
        <div class="res-param-item">
          <div class="field-head"><label for="resLinesPerMm">刻线密度</label><output id="resLinesPerMmOut">600 条/mm</output></div>
          <input type="range" id="resLinesPerMm" min="300" max="1000" step="10" value="600">
        </div>
        <div class="res-param-item">
          <div class="field-head"><label for="resIllumWidthMm">照明宽度</label><output id="resIllumWidthMmOut">20 mm</output></div>
          <input type="range" id="resIllumWidthMm" min="5" max="30" step="1" value="20">
        </div>
        <div class="res-param-item">
          <div class="field-head"><label for="resSlitWidthMm">入射狭缝</label><output id="resSlitWidthMmOut">0.10 mm</output></div>
          <input type="range" id="resSlitWidthMm" min="0.05" max="1.00" step="0.01" value="0.10">
        </div>
        <div class="res-param-item">
          <div class="field-head"><label for="resDistanceMm">探测距 L</label><output id="resDistanceMmOut">200 mm</output></div>
          <input type="range" id="resDistanceMm" min="100" max="300" step="5" value="200">
        </div>
        <div class="res-param-item">
          <div class="field-head"><label for="resDetectorWidthMm">探测器宽</label><output id="resDetectorWidthMmOut">60 mm</output></div>
          <input type="range" id="resDetectorWidthMm" min="10" max="200" step="1" value="60">
        </div>
      </div>
      <canvas id="resCanvas" class="res-canvas" role="img" aria-label="当前仪器双线分辨光谱曲线">双谱线在当前仪器参数下的合成光强分布曲线。</canvas>
      <div class="stat-grid" id="resStats"></div>
      <div class="table-wrap" id="resTable"></div>
      <p class="lab-note">增大观察距离可增大空间色散，但不提高光栅固有分辨本领 R = |m|N；狭缝宽度、采样间隔和仪器展宽会限制实际可分辨能力。自动优化在参数网格中搜索可分辨组合并载入主界面。</p>
    </div>
  </div>
</section>

<section class="lab-panel" id="panel-recognition">
  <div class="plot-head"><span>参考光谱数据库</span><span class="mono">6 类光源 · NIST / 教学近似</span></div>
  <div class="db-grid" id="dbGrid"></div>

  <div class="recog-actions" style="margin-top:16px">
    <button type="button" class="btn" id="recGenerate">生成随机未知光源</button>
    <button type="button" class="btn primary" id="recIdentify">识别未知光源</button>
    <button type="button" class="btn" id="recWide">载入全谱段配置</button>
    <span class="hint small" id="recState">尚未生成未知光源</span>
  </div>

  <div class="split-2">
    <div class="lab-plot">
      <div class="plot-head"><span id="recChartTitle">测量光谱（隐藏标签）</span><span class="head-tools"><span class="mono" id="recMeta">—</span><button type="button" class="png-btn" data-png="recCanvas" data-png-name="未知光源测量光谱">PNG</button></span></div>
      <canvas id="recCanvas" class="recog-canvas" role="img" aria-label="未知光源测量光谱与参考模板对比曲线">未知光源仪器输出光谱与匹配参考模板对比曲线。</canvas>
      <div class="legend">
        <span><i></i>仪器输出</span>
        <span><i class="dashed"></i>最佳参考谱</span>
      </div>
    </div>
    <div>
      <div class="plot-head"><span>匹配度排序</span><span class="mono" id="recReject"></span></div>
      <div class="score-list" id="recScores"><p class="hint">识别后显示各光源匹配度。</p></div>
      <div class="table-wrap" id="recEvidence"></div>
    </div>
  </div>

  <div class="panel-head" style="margin-top:24px"><h2>盲测（≥10 次）</h2></div>
  <div class="recog-actions">
    <label class="hint small">次数
      <input type="number" id="blCount" min="10" max="30" value="12" style="width:64px;display:inline-block">
    </label>
    <label class="hint small">种子
      <input type="number" id="blSeed" value="2026" style="width:96px;display:inline-block">
    </label>
    <button type="button" class="btn primary" id="blRun">运行盲测</button>
    <button type="button" class="btn" id="blExport">导出盲测 CSV</button>
    <span class="hint small" id="blState"></span>
  </div>
  <div class="split-2">
    <div id="blSummary"></div>
    <div class="table-wrap" id="blTable"></div>
  </div>
  <p class="lab-note">盲测随机生成隐藏标签的未知光源（谱线强度扰动 + 探测噪声），仅使用仪器输出的探测光谱完成识别；种子固定时可复现。正确率为教学仿真指标，不代表真实仪器性能。</p>
</section>

<section class="lab-panel" id="panel-validation">
  <p class="hint" style="max-width:980px">
    以下对照全部由本程序实时计算：从模拟探测器信号中检测谱峰，再与理论公式独立比较。
    基准工况与原参数无关，保证结果可复现。典型非零值判据为相对误差 ≤ 5%。
  </p>
  <div class="recog-actions" style="margin-top:12px">
    <button type="button" class="btn primary" id="valRun">运行验证</button>
    <button type="button" class="btn" id="valExport">导出验证 CSV</button>
    <span class="hint small" id="valSummary"></span>
  </div>
  <div class="table-wrap" id="valTable"></div>
  <p class="hint small" id="valConditions" style="margin-top:10px"></p>
  <h3 style="font-size:12px;color:var(--ink);margin:18px 0 8px;padding-bottom:6px;border-bottom:1px solid var(--line)">模型局限</h3>
  <ul class="lab-note" style="padding-left:18px;margin-top:0">
    <li>仪器函数取等效高斯近似；狭缝像按 1:1 成像处理，未模拟准直镜焦距与像差。</li>
    <li>采用理想光栅，未包含闪耀角、偏振依赖与杂散光；二级鬼线强度按 1/m² 教学近似。</li>
    <li>探测器为垂直于中心光线的平面阵列；强度为归一化相对值，非绝对辐射标定。</li>
    <li>谱线数据取自 NIST ASD 的常用可见谱线；LED 与荧光灯为教学近似模型。</li>
  </ul>
</section>

<section class="lab-panel" id="panel-engineering">
  <div class="panel-head"><h2>任务一 · 380–780 nm 可见光光谱仪设计</h2>
    <span class="mono" id="engRec"></span></div>
  <p class="hint">在给定探测器采样数下比较三种设计方案：测量范围、采样间隔与仪器线宽不可同时最优，需要工程权衡。</p>
  <div class="table-wrap" id="engTask1"></div>

  <div class="panel-head" style="margin-top:24px"><h2>任务二 · 相邻谱线分辨设计</h2>
    <span class="mono">目标：589.0 / 589.6 nm（Δλ = 0.59 nm）</span></div>
  <p class="hint">三种参数组合的定量对比：分辨能力、测量范围、探测器尺寸与光通量（狭缝越大光通量越高）之间的权衡。</p>
  <div class="table-wrap" id="engTask2"></div>

  <div class="panel-head" style="margin-top:24px"><h2>任务三 · 隐藏光源识别测试</h2>
    <span class="mono">≥10 次 · 目标正确率 ≥80%</span></div>
  <p class="hint">使用当前仪器参数随机生成 12 个隐藏标签的未知光源，依次完成识别并统计正确率。</p>
  <div class="recog-actions">
    <button type="button" class="btn primary" id="engBlind">运行 12 次盲测</button>
    <span class="hint small" id="engBlindState"></span>
  </div>
  <div id="engBlindResult"></div>

  <div class="recog-actions" style="margin-top:20px">
    <button type="button" class="btn" id="engExport">导出工程方案 CSV</button>
  </div>
</section>`;
  }

  /* ---------------- 初始化 ---------------- */

  function buildPanels() {
    $('labPanels').innerHTML = panelsHTML();
  }

  function collectRefs() {
    ['dsLam', 'dsD', 'dsL', 'dsA', 'dsLamOut', 'dsDOut', 'dsLOut', 'dsAOut',
     'dsCanvas', 'dsStats', 'dsMeta',
     'grLam', 'grLpm', 'grL', 'grLamOut', 'grLpmOut', 'grLOut',
     'grCanvas', 'grTable', 'grMeta', 'grMulti', 'grLegend',
     'resPair', 'resCustom', 'resLam1', 'resLam2', 'resRefresh', 'resOptimize',
     'resParamBar', 'resLinesPerMm', 'resLinesPerMmOut', 'resIllumWidthMm', 'resIllumWidthMmOut',
     'resSlitWidthMm', 'resSlitWidthMmOut', 'resDistanceMm', 'resDistanceMmOut',
     'resDetectorWidthMm', 'resDetectorWidthMmOut',
     'resCanvas', 'resStats', 'resTable', 'resMeta', 'resMsg',
     'dbGrid', 'recGenerate', 'recIdentify', 'recWide', 'recState', 'recCanvas', 'recChartTitle', 'recMeta', 'recReject', 'recScores', 'recEvidence',
     'blCount', 'blSeed', 'blRun', 'blExport', 'blState', 'blSummary', 'blTable',
     'valRun', 'valExport', 'valSummary', 'valTable', 'valConditions',
     'engTask1', 'engTask2', 'engRec', 'engBlind', 'engBlindState', 'engBlindResult', 'engExport'
    ].forEach(function (id) { refs[id] = $(id); });
  }

  function waveguideParams() {
    return { incidence: +$('wgIncidence').value, period: +$('wgPeriod').value, index: +$('wgIndex').value,
      order: +$('wgOrder').value, ambient: +$('wgAmbient').value };
  }

  function waveguidePath(row) {
    if (row.theta == null) return '';
    const slope = Math.tan(row.theta * Math.PI / 180);
    const dx = 36 * slope;
    let x = 240, y = 10, path = 'M240 10';
    if (row.state === '漏出') {
      path += ` L${x + dx} 46`;
      const s = Math.sin(row.theta * Math.PI / 180) * Number($('wgIndex').value);
      const out = Math.asin(Math.max(-1, Math.min(1, s)));
      return path + ` l${Math.sin(out) * 10} ${Math.cos(out) * 10}`;
    }
    while (x > 0 && x < 480) {
      const next = Math.max(0, Math.min(480, x + dx));
      y += (y === 10 ? 36 : -36) * ((next - x) / dx);
      path += ` L${next} ${y}`;
      x = next;
      y = Math.round(y);
    }
    return path;
  }

  function runWaveguide() {
    const p = waveguideParams(), result = S.waveguide.solve(p);
    $('wgIncidenceOut').textContent = p.incidence.toFixed(1) + '°';
    $('wgPeriodOut').textContent = p.period + ' nm';
    $('wgIndexOut').textContent = p.index.toFixed(2);
    $('wgAmbientOut').textContent = p.ambient + '°';
    const deg = n => n == null ? '无传播级次' : n.toFixed(2) + '°';
    $('wgRays').innerHTML = result.rows.map(row => {
      const rgb = S.sources.wavelengthToRGB(row.nm);
      const ray = waveguidePath(row);
      const title = `${row.name}光 ${row.nm} nm · ${row.state} · ${deg(row.theta)}`;
      return `<div class="wg-channel" title="${title}"><span>${row.name}光 ${row.nm} nm</span><svg viewBox="0 0 480 60" role="img" aria-label="${title}">
        <rect y="10" width="480" height="36" fill="#1c3449" stroke="#6f8b9f"/>
        <path d="M240 0V60" stroke="#adc1d4" stroke-dasharray="3 4"/>
        <path d="M${240 - 10 * Math.sin(p.incidence * Math.PI / 180)} ${10 - 10 * Math.cos(p.incidence * Math.PI / 180)}L240 10" stroke="#edf7ff" stroke-width="2"/>
        ${ray ? `<path d="${ray}" fill="none" stroke="#dceeff" stroke-opacity=".36" stroke-width="4" vector-effect="non-scaling-stroke"/><path d="${ray}" fill="none" stroke="rgb(${rgb.r},${rgb.g},${rgb.b})" stroke-width="2" vector-effect="non-scaling-stroke"/>` : '<path d="M234 16l12 12m0-12-12 12" stroke="#e3eaf0" stroke-width="2"/>'}</svg><strong>${row.state}</strong></div>`;
    }).join('');
    $('wgFov').textContent = result.fov > 0 ? `三色共同视场 ${deg(result.fov)}（${deg(result.lo)} 至 ${deg(result.hi)}）` : '当前镜片没有三色共同视场';
    $('wgCritical').textContent = `全反射临界角 ${deg(result.critical)}`;
    $('wgTable').innerHTML = tableHTML(['波长', '介质内角度', '导通入射角范围', '环境光出射角'], result.rows.map(r => [r.nm + ' nm', deg(r.theta), r.lo < r.hi ? `${deg(r.lo)} 至 ${deg(r.hi)}` : '无', deg(r.exit)]));
    enhanceScrollableTables($('wgTable'));
    const exits = result.rows.map(r => r.exit).filter(x => x != null);
    $('wgRainbow').textContent = exits.length > 1 ? `当前有 ${exits.length} 种颜色出射，最外两束相差 ${deg(Math.max(...exits) - Math.min(...exits))}。` : `当前有 ${exits.length} 种颜色出射，不能形成多色角分离。`;
  }

  function bindAll() {
    $('panel-waveguide').addEventListener('input', runWaveguide);
    $('wgReset').addEventListener('click', function () {
      $('panel-waveguide').querySelectorAll('input').forEach(el => { el.value = el.defaultValue; });
      $('wgOrder').value = '1'; app.paintRanges($('panel-waveguide')); runWaveguide();
    });
    $('wgExport').addEventListener('click', function () {
      const p = waveguideParams(), result = S.waveguide.solve(p);
      const csv = ['lambda_nm,period_nm,index,order,incidence_deg,internal_deg,state,lower_deg,upper_deg,common_fov_deg,ambient_deg,exit_deg'];
      result.rows.forEach(r => csv.push([r.nm, p.period, p.index, p.order, p.incidence, r.theta, r.state, r.lo, r.hi, result.fov, p.ambient, r.exit].join(',')));
      app.download('waveguide.csv', csv.join('\n'));
    });
    ['dsLam', 'dsD', 'dsL', 'dsA'].forEach(function (id) {
      refs[id].addEventListener('input', runDS);
    });
    ['grLam', 'grLpm', 'grL'].forEach(function (id) {
      refs[id].addEventListener('input', runGrating);
    });
    refs.resPair.addEventListener('change', function () {
      const custom = refs.resPair.value === 'custom';
      refs.resCustom.classList.toggle('hidden', !custom);
      refreshRes();
    });
    refs.resLam1.addEventListener('input', refreshRes);
    refs.resLam2.addEventListener('input', refreshRes);
    refs.resRefresh.addEventListener('click', refreshRes);
    refs.resOptimize.addEventListener('click', optimizeRes);
    RES_PARAM_BINDINGS.forEach(function (item) {
      const el = refs[item.id];
      if (!el) return;
      el.addEventListener('input', function () {
        if (!app) return;
        const patch = {};
        patch[item.key] = Number(el.value);
        app.applyConfig({ params: patch });
      });
    });
    refs.recGenerate.addEventListener('click', generateUnknown);
    refs.recIdentify.addEventListener('click', identifyUnknown);
    refs.recWide.addEventListener('click', function () {
      loadWideRecognition();
      refs.recState.textContent = '已载入全谱段识别配置（380–780 nm 覆盖）';
    });
    refs.blRun.addEventListener('click', runBlindTest);
    refs.blExport.addEventListener('click', exportBlind);
    refs.valRun.addEventListener('click', function () { runValidation(true); });
    refs.valExport.addEventListener('click', exportValidation);
    refs.engBlind.addEventListener('click', runEngBlind);
    refs.engExport.addEventListener('click', exportEngineering);
    refs.engTask1.addEventListener('click', function (e) {
      const btn = e.target.closest ? e.target.closest('[data-load]') : null;
      if (!btn) return;
      loadDesign(btn.getAttribute('data-load'));
    });
  }

  function buildDB() {
    refs.dbGrid.innerHTML = '';
    S.sources.ALL.forEach(function (src) {
      const card = document.createElement('div');
      card.className = 'db-card';
      const name = document.createElement('div');
      name.className = 'db-name';
      name.textContent = src.name;
      const cv = document.createElement('canvas');
      cv.setAttribute('role', 'img');
      cv.setAttribute('aria-label', src.name + ' 参考光谱曲线');
      cv.textContent = src.name + ' 参考光谱缩略图：' + src.note;
      const note = document.createElement('div');
      note.className = 'db-note';
      note.textContent = src.note;
      card.appendChild(name);
      card.appendChild(cv);
      card.appendChild(note);
      refs.dbGrid.appendChild(card);
    });
  }

  function drawDB() {
    if (recogState.dbDrawn) return;
    const pRef = P.buildParams({
      linesPerMm: 600, illumWidthMm: 20, slitWidthMm: 0.10,
      distanceMm: 200, detectorWidthMm: 60, samples: 1024,
      centerNm: 580, noise: 0
    });
    const cvs = refs.dbGrid.querySelectorAll('canvas');
    S.sources.ALL.forEach(function (src, i) {
      if (!cvs[i]) return;
      const det = P.computeDetector(pRef, src, { seed: 1 });
      S.plot.sparkline(cvs[i], det.lambdaNm, det.intensity, {
        color: 'rgba(192,139,33,0.85)',
        fill: 'rgba(192,139,33,0.06)'
      });
    });
    recogState.dbDrawn = true;
  }

  /* ---------------- 双缝 ---------------- */

  function runDS() {
    if (!app) return;
    const lam = Number(refs.dsLam.value);
    const d = Number(refs.dsD.value);
    const Lm = Number(refs.dsL.value);
    const a = Number(refs.dsA.value);
    refs.dsLamOut.textContent = lam.toFixed(1) + ' nm';
    refs.dsDOut.textContent = d.toFixed(2) + ' mm';
    refs.dsLOut.textContent = Lm.toFixed(2) + ' m';
    refs.dsAOut.textContent = a.toFixed(2) + ' mm';

    const ds = P.doubleSlit({
      wavelengthNm: lam, separationMm: d, distanceMm: Lm * 1000,
      screenWidthMm: 40, samples: 3000, slitWidthMm: a
    });
    const points = ds.peaks.map(function (pk) {
      return { x: pk.x, y: pk.intensity, color: '#c08b21' };
    });
    S.plot.lineChart(refs.dsCanvas, {
      series: [{ x: ds.x, y: ds.I, color: '#269db8', width: 1.6 }],
      points: points,
      xMin: -20, xMax: 20, yMin: 0, yMax: 1.05,
      xLabel: '屏上位置 x / mm',
      yLabel: '归一化强度',
      xTickCount: 6
    });
    refs.dsMeta.textContent = 'λ=' + lam.toFixed(1) + ' nm · d=' + d.toFixed(2) +
      ' mm · L=' + Lm.toFixed(2) + ' m';
    refs.dsStats.innerHTML = statGrid([
      ['理论条纹间距 λL/d', ds.theorySpacing.toFixed(3) + ' mm'],
      ['实测条纹间距', ds.measuredSpacing.toFixed(3) + ' mm'],
      ['相对误差', fmt(ds.errorPct, 2) + ' %', ds.errorPct <= 5 ? 'ok' : 'no'],
      ['可分辨条纹数', String(ds.count)]
    ]);
  }

  /* ---------------- 光栅衍射与多波长分光 ---------------- */

  function runGrating() {
    if (!app) return;
    const lam = Number(refs.grLam.value);
    const lpm = Number(refs.grLpm.value);
    const L = Number(refs.grL.value);
    refs.grLamOut.textContent = lam + ' nm';
    refs.grLpmOut.textContent = lpm;
    refs.grLOut.textContent = L + ' mm';

    const gs = P.gratingScreen({
      wavelengthNm: lam, linesPerMm: lpm, distanceMm: L,
      screenWidthMm: 500, samples: 4000
    });
    const points = [];
    gs.rows.forEach(function (r) {
      if (!r.inside || !Number.isFinite(r.xMeasured)) return;
      const pk = P.nearestPeak(gs.peaks, r.xMeasured, 1);
      points.push({
        x: r.xMeasured, y: pk ? pk.intensity : 0.9,
        color: '#c08b21',
        label: 'm=' + (r.m > 0 ? '+' : '') + r.m
      });
    });
    S.plot.lineChart(refs.grCanvas, {
      series: [{ x: gs.x, y: gs.I, color: '#269db8', width: 1.6 }],
      points: points,
      xMin: -250, xMax: 250, yMin: 0, yMax: 1.05,
      xLabel: '屏上位置 x / mm',
      yLabel: '归一化强度',
      xTickCount: 6
    });

    const rows = gs.rows.map(function (r) {
      const order = r.m === 0 ? '0' : (r.m > 0 ? '+' : '') + r.m;
      let legal = { html: '<span class="badge ok">有效</span>' };
      if (!r.valid) legal = { html: '<span class="badge no">|mλ/d| ≥ 1</span>' };
      let status = { html: '' };
      if (r.valid && !r.inside) status = { html: '<span class="badge warn">超出屏宽</span>' };
      if (r.valid && r.inside && Number.isFinite(r.xMeasured)) status = { html: '<span class="badge ok">已测量</span>' };
      return [
        order,
        legal,
        Number.isFinite(r.thetaDeg) ? r.thetaDeg.toFixed(3) : '—',
        Number.isFinite(r.xTheory) ? r.xTheory.toFixed(2) : '—',
        Number.isFinite(r.xMeasured) ? r.xMeasured.toFixed(2) : '—',
        Number.isFinite(r.thetaMeasuredDeg) ? r.thetaMeasuredDeg.toFixed(3) : '—',
        Number.isFinite(r.errorPct) ? r.errorPct.toFixed(2) + ' %' : '—',
        status
      ];
    });
    refs.grTable.innerHTML = tableHTML(
      ['级次 m', '合法性', '理论角 θ / °', '理论位置 x / mm', '实测位置 x / mm', '实测角 / °', '相对误差', '状态'],
      rows
    );
    enhanceScrollableTables(refs.grTable);
    refs.grMeta.textContent = 'λ=' + lam + ' nm · ' + lpm + ' 条/mm · L=' + L + ' mm';

    const lams = [430, 546, 650];
    const series = [];
    const mpoints = [];
    let legend = '';
    lams.forEach(function (wl) {
      const g = P.gratingScreen({
        wavelengthNm: wl, linesPerMm: lpm, distanceMm: L,
        screenWidthMm: 500, samples: 3000
      });
      const rgb = S.sources.wavelengthToRGB(wl);
      const col = 'rgb(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ')';
      series.push({ x: g.x, y: g.I, color: col, width: 1.5, alpha: 0.92 });
      const orderOne = g.rows.filter(function (r) { return r.inside && r.m === 1; })[0];
      if (orderOne && Number.isFinite(orderOne.xMeasured)) {
        const pk = P.nearestPeak(g.peaks, orderOne.xMeasured, 1);
        if (pk) {
          mpoints.push({ x: pk.x, y: pk.intensity, color: '#e8e3d7', r: 2.6, label: String(wl) });
        }
      }
      legend += '<span><i style="background:' + col + '"></i>' + wl + ' nm</span>';
    });
    refs.grLegend.innerHTML = legend;
    S.plot.lineChart(refs.grMulti, {
      series: series,
      points: mpoints,
      xMin: -250, xMax: 250, yMin: 0, yMax: 1.05,
      xLabel: '屏上位置 x / mm',
      yLabel: '归一化强度',
      xTickCount: 6
    });
  }

  /* ---------------- 分辨本领 ---------------- */

  function currentPair() {
    const v = refs.resPair.value;
    if (v === 'custom') return [Number(refs.resLam1.value), Number(refs.resLam2.value)];
    if (v === '589') return [589.00, 589.59];
    const parts = v.split('/');
    return [Number(parts[0]), Number(parts[1])];
  }

  const RES_PARAM_BINDINGS = [
    { id: 'resLinesPerMm', key: 'linesPerMm', fmt: function (v) { return Math.round(v) + ' 条/mm'; } },
    { id: 'resIllumWidthMm', key: 'illumWidthMm', fmt: function (v) { return Math.round(v) + ' mm'; } },
    { id: 'resSlitWidthMm', key: 'slitWidthMm', fmt: function (v) { return Number(v).toFixed(2) + ' mm'; } },
    { id: 'resDistanceMm', key: 'distanceMm', fmt: function (v) { return Math.round(v) + ' mm'; } },
    { id: 'resDetectorWidthMm', key: 'detectorWidthMm', fmt: function (v) { return Math.round(v) + ' mm'; } }
  ];

  function syncResControls() {
    if (!app || !app.state || !app.state.params) return;
    const params = app.state.params;
    RES_PARAM_BINDINGS.forEach(function (item) {
      const el = refs[item.id];
      const out = refs[item.id + 'Out'];
      const val = params[item.key];
      if (el && val != null) el.value = val;
      if (out && val != null) out.textContent = item.fmt(val);
    });
    if (refs.resParamBar && app.paintRanges) app.paintRanges(refs.resParamBar);
  }

  function refreshRes() {
    if (!app) return;
    const snap = app.snapshot();
    if (!snap) return;
    const p = snap.p;
    const pair = currentPair();
    const l1 = Math.min(pair[0], pair[1]);
    const l2 = Math.max(pair[0], pair[1]);
    if (!(l1 >= 380 && l2 <= 780 && l2 > l1)) {
      refs.resMeta.textContent = '—';
      refs.resStats.replaceChildren(); refs.resTable.replaceChildren();
      S.plot.prepare(refs.resCanvas);
      refs.resMsg.textContent = '请输入 380–780 nm 范围内的两条不同波长。';
      return;
    }
    const mean = (l1 + l2) / 2;
    resState.pairVals = [l1, l2];
    const r = P.measureDoublet(p, l1, l2);
    const inst = P.instrument(p, mean, 1);
    const inside = r.covered;
    const sampling = p.pixelWidthMm / inst.dispersion;

    const xs = [], ys = [];
    if (inside || isInsideDetector(p, l1) || isInsideDetector(p, l2)) {
      for (let i = 0; i < r.det.lambdaNm.length; i++) {
        const lam = r.det.lambdaNm[i];
        if (!Number.isFinite(lam) || lam < r.window[0] || lam > r.window[1]) continue;
        xs.push(lam); ys.push(r.det.intensity[i]);
      }
    }
    const points = r.peaks.filter(function (pk) { return pk.intensity > 0.04; }).map(function (pk) {
      return { x: pk.x, y: pk.intensity, color: '#c08b21' };
    });
    const xMin = xs.length ? Math.min(r.window[0], mean - (mean - xs[0])) : r.window[0];
    const xMax = xs.length ? Math.max(r.window[1], xs[xs.length - 1]) : r.window[1];
    S.plot.lineChart(refs.resCanvas, {
      series: xs.length ? [{ x: xs, y: ys, color: '#269db8', width: 1.8 }] : [],
      points: points,
      markers: [
        { x: l1, label: 'λ₁', color: 'rgba(192,139,33,0.5)' },
        { x: l2, label: 'λ₂', color: 'rgba(192,139,33,0.5)' }
      ],
      xMin: xMin, xMax: xMax, yMin: 0, yMax: 1.05,
      xLabel: '波长 λ / nm',
      yLabel: '归一化强度',
      xTickCount: 6
    });

    refs.resMeta.textContent = 'N=' + Math.round(inst.Neff) + ' 条 · 采样 ' +
      fmt(sampling, 3) + ' nm';
    refs.resStats.innerHTML = statGrid([
      ['理论分辨本领 R=|m|N', Math.round(inst.Rgrating)],
      ['理论 FWHM', fmt(inst.dLam, 3) + ' nm'],
      ['双线间隔 Δλ', fmt(l2 - l1, 3) + ' nm'],
      ['理论判据 Δλ > FWHM', badgeOK((l2 - l1) > inst.dLam, '可分辨', '不可分辨')],
      ['仿真判定', badgeOK(r.resolved, '可分辨', '不可分辨')],
      ['谷深比（≤0.8 可分辨）', r.dip == null ? '—' : fmt(r.dip, 3)],
      ['实测峰间距', r.measuredSep == null ? '—' : fmt(r.measuredSep, 3) + ' nm'],
      ['采样间隔', fmt(sampling, 3) + ' nm']
    ]);

    if (!inside) {
      const cov = coverageSpan(p);
      refs.resMsg.innerHTML = '当前探测范围（' +
        (cov ? Math.round(cov[0]) + '–' + Math.round(cov[1]) + ' nm' : '—') +
        '）未同时覆盖 ' + l1 + ' 和 ' + l2 + ' nm。请调整中心波长或探测器宽度。';
    } else {
      refs.resMsg.textContent = '判定标准：两峰之间谷深比 ≤ 0.8 视为可分辨（教学判据）。';
    }

    const combos = resCombos(l1, l2, p);
    const rows = combos.map(function (c) {
      const ins = c.r.covered;
      const instC = P.instrument(c.p, mean, 1);
      const samp = c.p.pixelWidthMm / instC.dispersion;
      return [
        c.name,
        String(c.p.linesPerMm),
        c.p.slitWidthMm.toFixed(2),
        String(c.p.detectorWidthMm),
        fmt(instC.dLam, 3),
        fmt(samp, 3),
        { html: ins ? '<span class="badge ok">覆盖</span>' : '<span class="badge no">未覆盖</span>' },
        { html: c.r.resolved ? '<span class="badge ok">可分辨</span>' : '<span class="badge warn">不可分辨</span>' },
        c.r.dip == null ? '—' : fmt(c.r.dip, 3)
      ];
    });
    refs.resTable.innerHTML = tableHTML(
      ['参数组合', '刻线密度', '狭缝 / mm', '探测器宽 / mm', 'FWHM / nm', '采样 / nm', '双线覆盖', '判定', '谷深比'],
      rows
    );
    enhanceScrollableTables(refs.resTable);
  }

  function resCombos(l1, l2, currentP) {
    const mean = (l1 + l2) / 2;
    const sep = l2 - l1;
    const raw = Object.assign({}, app.state.params);
    const out = [{
      name: '当前参数',
      p: currentP,
      r: P.measureDoublet(currentP, l1, l2)
    }];
    const defs = [
      { name: '宽狭缝 · 1000 条/mm', slit: 0.30 },
      { name: '中等狭缝 · 1000 条/mm', slit: 0.10 },
      { name: '窄狭缝 · 1000 条/mm', slit: 0.05 }
    ];
    defs.forEach(function (def) {
      const base = Object.assign({}, raw, {
        linesPerMm: 1000, illumWidthMm: 30, slitWidthMm: def.slit,
        distanceMm: 200, centerNm: Number(mean.toFixed(1)), samples: 2048, noise: 0
      });
      const init = P.buildParams(Object.assign({}, base, { detectorWidthMm: 20 }));
      const disp = P.instrument(init, mean, 1).dispersion;
      const W = P.clamp(Math.ceil((2 * sep + 20) * disp), 10, 200);
      const pp = P.buildParams(Object.assign({}, base, { detectorWidthMm: W }));
      out.push({ name: def.name, p: pp, r: P.measureDoublet(pp, l1, l2) });
    });
    return out;
  }

  function optimizeRes() {
    if (!app) return;
    const pair = currentPair();
    const l1 = Math.min(pair[0], pair[1]);
    const l2 = Math.max(pair[0], pair[1]);
    if (!(l1 >= 380 && l2 <= 780 && l2 > l1)) {
      refs.resMeta.textContent = '—';
      refs.resStats.replaceChildren(); refs.resTable.replaceChildren();
      S.plot.prepare(refs.resCanvas);
      refs.resMsg.textContent = '请输入 380–780 nm 范围内的两条不同波长。';
      return;
    }
    const mean = (l1 + l2) / 2;
    const sep = l2 - l1;
    const raw = Object.assign({}, app.state.params);
    const found = [];
    [600, 800, 1000].forEach(function (lpm) {
      [0.30, 0.20, 0.10, 0.05].forEach(function (slit) {
        const base = Object.assign({}, raw, {
          linesPerMm: lpm, illumWidthMm: 30, slitWidthMm: slit,
          distanceMm: 200, centerNm: Number(mean.toFixed(1)), samples: 2048, noise: 0
        });
        const init = P.buildParams(Object.assign({}, base, { detectorWidthMm: 20 }));
        const disp = P.instrument(init, mean, 1).dispersion;
        const W = P.clamp(Math.ceil((2 * sep + 20) * disp), 10, 200);
        const pp = P.buildParams(Object.assign({}, base, { detectorWidthMm: W }));
        const r = P.measureDoublet(pp, l1, l2);
        if (r.resolved) found.push({ lpm: lpm, slit: slit, W: W, r: r, fwhm: P.instrument(pp, mean, 1).dLam });
      });
    });
    if (!found.length) {
      refs.resMsg.textContent = '在 600–1000 条/mm、狭缝 0.05–0.30 mm 的搜索范围内未能分辨该双线；请提高采样点数或增大刻线密度。';
      return;
    }
    found.sort(function (a, b) { return (b.slit - a.slit) || (a.lpm - b.lpm); });
    const best = found[0];
    app.applyConfig({
      params: {
        linesPerMm: best.lpm,
        slitWidthMm: best.slit,
        illumWidthMm: 30,
        distanceMm: 200,
        centerNm: Number(mean.toFixed(1)),
        detectorWidthMm: best.W,
        samples: 2048
      }
    });
    refs.resMsg.innerHTML = '已载入可分辨配置：<span class="mono">' + best.lpm + ' 条/mm · 狭缝 ' +
      best.slit.toFixed(2) + ' mm · 探测器宽 ' + best.W + ' mm · FWHM ' +
      best.fwhm.toFixed(3) + ' nm</span>';
  }

  /* ---------------- 智能识别 ---------------- */

  function wideCoverage() {
    const snap = app.snapshot();
    const c = snap.det.coverage;
    return c.coverageFrac >= 0.6 && (c.visibleHi - c.visibleLo) >= 250;
  }

  function loadWideRecognition() {
    app.applyConfig({
      params: {
        linesPerMm: 600, illumWidthMm: 20, slitWidthMm: 0.10,
        distanceMm: 200, detectorWidthMm: 60, samples: 2048, centerNm: 580
      }
    });
  }

  function ensureWideCoverage() {
    if (wideCoverage()) return { snap: app.snapshot(), switched: false };
    loadWideRecognition();
    return { snap: app.snapshot(), switched: true };
  }

  function generateUnknown() {
    if (!app) return;
    const ensured = ensureWideCoverage();
    const p = ensured.snap.p;
    recogState.seed = (recogState.seed + 1) % 1000000000;
    const rng = P.mulberry32(recogState.seed);
    const truth = S.sources.ALL[Math.floor(rng() * S.sources.ALL.length) % S.sources.ALL.length];
    const unknown = R.makeUnknown(p, truth, rng);
    recogState.unknown = {
      truthId: truth.id,
      truthName: truth.name,
      det: unknown.det,
      source: unknown.source,
      seed: recogState.seed,
      p: p
    };
    recogState.result = null;
    refs.recState.textContent = (ensured.switched ? '已切换到全谱段识别配置 · ' : '') +
      '已生成隐藏光源 · 种子 ' + recogState.seed + '（标签在识别后显示）';
    refs.recScores.innerHTML = '<p class="hint">点击“识别未知光源”查看匹配结果。</p>';
    refs.recEvidence.innerHTML = '';
    refs.recReject.textContent = '';
    refs.recChartTitle.textContent = '测量光谱（隐藏标签）';
    drawRecChart();
  }

  function identifyUnknown() {
    if (!app) return;
    if (!recogState.unknown) {
      generateUnknown();
      if (!recogState.unknown) return;
    }
    const p = recogState.unknown.p;
    const { lambdaNm, intensity, peaks } = recogState.unknown.det;
    const res = R.recognize({ lambdaNm, intensity, peaks }, p, S.sources.ALL);
    recogState.result = res;
    drawRecChart();
    renderScores(res);
    renderEvidence(res);
    refs.recReject.textContent = res.reject ? '拒识' : '最佳匹配度 ' + Math.round(res.best.score * 100) + '%';
    refs.recState.textContent = '识别完成 · 真实类别：' + recogState.unknown.truthName +
      (res.reject ? ' · 已拒识' : (res.best.id === recogState.unknown.truthId ? ' · 结果正确' : ' · 结果不符'));
  }

  function drawRecChart() {
    const canvas = refs.recCanvas;
    const unk = recogState.unknown;
    if (!unk) {
      const prep = S.plot.prepare(canvas);
      prep.ctx.fillStyle = '#d6dfe8';
      prep.ctx.font = '16px "Microsoft YaHei UI", "Segoe UI", sans-serif';
      prep.ctx.textAlign = 'center';
      prep.ctx.textBaseline = 'middle';
      prep.ctx.fillText('还没有模拟测量数据', prep.w / 2, prep.h / 2 - 15);
      prep.ctx.fillStyle = '#a0adba';
      prep.ctx.font = '12px "Microsoft YaHei UI", "Segoe UI", sans-serif';
      prep.ctx.fillText('点击上方“生成随机未知光源”开始', prep.w / 2, prep.h / 2 + 17);
      return;
    }
    const det = unk.det;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < det.lambdaNm.length; i++) {
      const lam = det.lambdaNm[i];
      if (Number.isFinite(lam)) { lo = Math.min(lo, lam); hi = Math.max(hi, lam); }
    }
    lo = Math.max(380, lo);
    hi = Math.min(780, hi);
    if (!(hi > lo)) { lo = 380; hi = 780; }
    const series = [{ x: det.lambdaNm, y: det.intensity, color: '#269db8', width: 2 }];
    if (recogState.result && recogState.result.best) {
      const src = S.sources.get(recogState.result.best.id);
      if (src) {
        const tpl = R.getReferenceTemplate(unk.p, src);
        series.push({ x: tpl.lambdaNm, y: tpl.intensity, color: '#c08b21', width: 1.3, dash: [5, 4], alpha: 0.9 });
      }
    }
    const points = det.peaks.filter(function (pk) { return pk.intensity > 0.05; }).map(function (pk) {
      return { x: pk.x, y: pk.intensity, color: '#269db8' };
    });
    S.plot.lineChart(canvas, {
      series: series,
      points: points,
      xMin: lo, xMax: hi, yMin: 0, yMax: 1.05,
      xLabel: '波长 λ / nm',
      yLabel: '归一化强度',
      xTickCount: 6
    });
    refs.recMeta.textContent = '种子 ' + unk.seed + ' · ' + unk.p.samples + ' 点';
  }

  function renderScores(res) {
    if (!res.best) {
      refs.recScores.innerHTML = '<p class="hint">无有效识别结果。</p>';
      return;
    }
    refs.recScores.innerHTML = res.scores.map(function (s, i) {
      const pct = Math.round(s.score * 100);
      return '<div class="score-row ' + (i === 0 ? 'best' : 'dim') + '">' +
        '<span class="score-name">' + esc(s.name) + '</span>' +
        '<span class="score-bar"><i style="width:' + pct + '%"></i></span>' +
        '<span class="score-val">' + pct + '%</span></div>';
    }).join('');
  }

  function renderEvidence(res) {
    if (!res.evidence || !res.evidence.length) {
      refs.recEvidence.innerHTML = '<p class="hint">最佳匹配未找到可对应的谱峰。</p>';
      return;
    }
    const rows = res.evidence.map(function (e) {
      return [
        e.peakNm.toFixed(2),
        e.lineNm.toFixed(2),
        (e.errorNm >= 0 ? '+' : '') + e.errorNm.toFixed(3),
        e.intensity.toFixed(2)
      ];
    });
    refs.recEvidence.innerHTML = tableHTML(
      ['实测峰 / nm', '参考线 / nm', '偏差 / nm', '相对强度'],
      rows
    );
    enhanceScrollableTables(refs.recEvidence);
  }

  function runBlindTest() {
    if (!app) return;
    const ensured = ensureWideCoverage();
    const p = ensured.snap.p;
    const count = Math.max(10, Math.min(30, Math.round(Number(refs.blCount.value) || 12)));
    const seed = refs.blSeed.value === '' ? 2026 : Math.trunc(Number(refs.blSeed.value)) >>> 0;
    refs.blCount.value = count;
    refs.blSeed.value = seed;
    refs.blState.textContent = (ensured.switched ? '已切换到全谱段配置 · ' : '') + '运行中…';
    setTimeout(function () {
      const run = R.runBlindTest(p, count, seed, S.sources.ALL);
      run.params = {
        linesPerMm: p.linesPerMm, illumWidthMm: p.illumWidthMm,
        slitWidthMm: p.slitWidthMm, distanceMm: p.distanceMm,
        detectorWidthMm: p.detectorWidthMm, samples: p.samples,
        centerNm: p.centerNm, noisePct: p.noise * 100
      };
      recogState.blind = run;
      renderBlind(run);
      refs.blState.textContent = '完成 · 种子 ' + run.seed;
    }, 20);
  }

  function exportBlind() {
    const run = recogState.blind;
    if (!run) {
      refs.blState.textContent = '请先运行盲测再导出';
      return;
    }
    const lines = ['# 盲测数据 — 光栅光谱分析虚拟实验室'];
    lines.push('# 种子=' + run.seed + ', 次数=' + run.count + ', 正确=' +
      run.correct + ', 正确率=' + (run.accuracy * 100).toFixed(1) + '%');
    if (run.params) {
      lines.push('# 仪器: ' + run.params.linesPerMm + ' 条/mm, 狭缝=' +
        run.params.slitWidthMm.toFixed(2) + ' mm, L=' + run.params.distanceMm +
        ' mm, 探测器宽=' + run.params.detectorWidthMm + ' mm, 采样=' +
        run.params.samples + ', 中心=' + run.params.centerNm + ' nm, 噪声=' +
        run.params.noisePct.toFixed(1) + '%');
    }
    lines.push('序号,真实光源,识别结果,匹配度%,拒识,正确');
    run.trials.forEach(function (t) {
      lines.push([t.index, t.truthName, t.predictedName,
        (t.score * 100).toFixed(1), t.rejected ? '是' : '否', t.correct ? '是' : '否'].join(','));
    });
    app.download('blind_test_' + run.seed + '.csv', lines.join('\n'));
  }

  function renderBlind(run) {
    const ok = run.accuracy >= 0.8;
    refs.blSummary.innerHTML =
      '<div class="accuracy-big ' + (ok ? 'ok' : 'no') + '">' +
      (run.accuracy * 100).toFixed(0) + '%</div>' +
      '<div class="accuracy-caption">正确 ' + run.correct + ' / ' + run.count +
      ' · 种子 ' + run.seed + ' · 目标 ≥ 80%</div>' +
      '<div style="margin-top:8px">' + badgeOK(ok, '达到目标', '未达目标') + '</div>';
    const rows = run.trials.map(function (t) {
      return [
        String(t.index),
        t.truthName,
        t.rejected ? '拒识' : t.predictedName,
        Math.round(t.score * 100) + '%',
        { html: badgeOK(t.correct, '正确', '错误') }
      ];
    });
    refs.blTable.innerHTML = tableHTML(
      ['#', '真实光源', '识别结果', '匹配度', '判定'],
      rows
    );
    enhanceScrollableTables(refs.blTable);
  }

  /* ---------------- 模型验证 ---------------- */

  function runValidation(force) {
    if (!app) return;
    if (valState && !force) return;
    const v = P.runValidation();
    valState = v;
    const passCount = v.rows.filter(function (r) { return r.pass; }).length;
    refs.valSummary.innerHTML = (v.allPass
      ? '<span class="badge ok">全部通过</span>'
      : '<span class="badge no">存在未通过项</span>') +
      ' · ' + passCount + ' / ' + v.rows.length + ' 项 ≤ 5%';
    const rows = v.rows.map(function (r) {
      return [
        r.group,
        r.name,
        fmtVal(r.theory),
        fmtVal(r.sim),
        r.unit,
        Number.isFinite(r.errorPct) ? r.errorPct.toFixed(2) + ' %' : '—',
        { html: r.pass ? '<span class="badge ok">通过</span>' : '<span class="badge no">未通过</span>' }
      ];
    });
    refs.valTable.innerHTML = tableHTML(
      ['分组', '对比项', '理论值', '仿真值', '单位', '相对误差', '判定'],
      rows
    );
    enhanceScrollableTables(refs.valTable);
    const c = v.conditions;
    refs.valConditions.textContent = '基准工况：' + c.linesPerMm + ' 条/mm，照明宽度 ' +
      c.illumWidthMm + ' mm，狭缝 ' + c.slitWidthMm.toFixed(2) + ' mm，L = ' +
      c.distanceMm + ' mm，探测器宽 ' + c.detectorWidthMm + ' mm，采样 ' +
      c.samples + '，中心波长 ' + c.centerNm + ' nm，无噪声。';
  }

  function fmtVal(x) {
    if (!Number.isFinite(x)) return '—';
    const ax = Math.abs(x);
    if (ax >= 1000) return x.toFixed(0);
    if (ax >= 100) return x.toFixed(1);
    if (ax >= 10) return x.toFixed(2);
    if (ax >= 1) return x.toFixed(3);
    return x.toFixed(4);
  }

  function formatValidationCSV(rows) {
    const lines = ['# 模型验证数据 — 光栅光谱分析虚拟实验室'];
    lines.push('分组,对比项,理论值,仿真值,单位,相对误差%,判定');
    rows.forEach(function (r) {
      lines.push([
        r.group,
        r.name,
        Number.isFinite(r.theory) ? String(r.theory) : '',
        Number.isFinite(r.sim) ? String(r.sim) : '',
        r.unit,
        Number.isFinite(r.errorPct) ? r.errorPct.toFixed(4) : '',
        r.pass ? '通过' : '未通过'
      ].join(','));
    });
    return lines.join('\n');
  }

  function exportValidation() {
    if (!valState) runValidation(true);
    if (!valState) return;
    app.download('validation_' + Date.now() + '.csv', formatValidationCSV(valState.rows));
  }

  /* ---------------- 工程任务 ---------------- */

  function buildEng() {
    engTask1 = ENG_DESIGNS.map(function (d) {
      const p = P.buildParams(Object.assign({ noise: 0 }, d.params));
      const m = P.metrics(p);
      const cover = m.coverage;
      return { design: d, p: p, m: m, cover: cover };
    });
    const coverOK = engTask1.filter(function (e) { return e.cover.coversVisible; });
    let rec = null;
    coverOK.forEach(function (e) {
      if (!rec || e.m.fwhmNm < rec.m.fwhmNm) rec = e;
    });
    const rows = engTask1.map(function (e) {
      const c = e.cover;
      const lo = c.sampledLo;
      const hi = c.sampledHi;
      return [
        { html: '<span class="mono">' + e.design.name + '</span>' },
        String(e.p.linesPerMm),
        String(e.p.distanceMm),
        String(e.p.detectorWidthMm),
        e.p.slitWidthMm.toFixed(2),
        (lo != null && hi != null ? Math.round(lo) + '–' + Math.round(hi) : '—'),
        fmt(e.m.samplingNm, 3),
        fmt(e.m.fwhmNm, 3),
        Math.round(e.m.Reff),
        { html: c.coversVisible ? '<span class="badge ok">覆盖 380–780</span>' : '<span class="badge no">未覆盖</span>' },
        { html: '<button type="button" class="btn small" data-load="' + e.design.id + '">载入</button>' }
      ];
    });
    refs.engTask1.innerHTML = tableHTML(
      ['方案', '刻线密度 / 条·mm⁻¹', 'L / mm', '探测器宽 / mm', '狭缝 / mm',
       '覆盖范围 / nm', '采样 / nm', 'FWHM / nm', 'R有效', '全谱段', '操作'],
      rows
    );
    if (rec) {
      refs.engRec.textContent = '推荐：' + rec.design.name;
      refs.engRec.title = '在覆盖 380–780 nm 的方案中线宽最小';
    }

    engTask2 = engTask2Data();
    const rows2 = engTask2.map(function (e) {
      const span = coverageSpan(e.p);
      return [
        e.name,
        String(e.p.linesPerMm),
        e.p.slitWidthMm.toFixed(2),
        String(e.p.detectorWidthMm),
        span ? Math.round(span[0]) + '–' + Math.round(span[1]) : '—',
        (e.p.slitWidthMm / 0.30).toFixed(2),
        fmt(P.instrument(e.p, 589.295, 1).dLam, 3),
        { html: e.r.resolved ? '<span class="badge ok">可分辨</span>' : '<span class="badge warn">不可分辨</span>' },
        e.r.dip == null ? '—' : fmt(e.r.dip, 3)
      ];
    });
    refs.engTask2.innerHTML = tableHTML(
      ['组合', '刻线密度', '狭缝 / mm', '探测器宽 / mm', '覆盖范围 / nm', '相对光通量', 'FWHM / nm', '判定', '谷深比'],
      rows2
    );
    enhanceScrollableTables(refs.engTask1);
    enhanceScrollableTables(refs.engTask2);
  }

  function engTask2Data() {
    const l1 = 589.00, l2 = 589.59;
    const mean = (l1 + l2) / 2;
    const sep = l2 - l1;
    const defs = [
      { name: '宽狭缝（高光通量）', slit: 0.30 },
      { name: '中等狭缝', slit: 0.10 },
      { name: '窄狭缝（高分辨）', slit: 0.05 }
    ];
    return defs.map(function (def) {
      const base = {
        linesPerMm: 1000, illumWidthMm: 30, slitWidthMm: def.slit,
        distanceMm: 200, centerNm: Number(mean.toFixed(1)), samples: 2048, noise: 0
      };
      const init = P.buildParams(Object.assign({}, base, { detectorWidthMm: 20 }));
      const disp = P.instrument(init, mean, 1).dispersion;
      const W = P.clamp(Math.ceil((2 * sep + 20) * disp), 10, 200);
      const p = P.buildParams(Object.assign({}, base, { detectorWidthMm: W }));
      return { name: def.name, p: p, r: P.measureDoublet(p, l1, l2) };
    });
  }

  function loadDesign(id) {
    const d = ENG_DESIGNS.filter(function (x) { return x.id === id; })[0];
    if (!d || !app) return;
    app.applyConfig({ params: Object.assign({}, d.params) });
    if (app.setView) app.setView('bench');
    if (app.showStatus) {
      app.showStatus('已载入' + d.name + '（' + d.params.linesPerMm + ' 条/mm · 狭缝 ' +
        d.params.slitWidthMm.toFixed(2) + ' mm），已切换至光谱实验台');
    }
  }

  function runEngBlind() {
    if (!app) return;
    const ensured = ensureWideCoverage();
    const p = ensured.snap.p;
    refs.engBlindState.textContent = (ensured.switched ? '已切换到全谱段配置 · ' : '') + '运行中…';
    setTimeout(function () {
      const run = R.runBlindTest(p, 12, 2026, S.sources.ALL);
      const ok = run.accuracy >= 0.8;
      refs.engBlindState.textContent = '完成 · 种子 ' + run.seed;
      refs.engBlindResult.innerHTML =
        '<div class="stat-grid" style="max-width:680px">' +
        '<div class="stat"><div class="stat-label">盲测正确率（12 次）</div><div class="stat-value ' +
        (ok ? 'ok' : 'no') + '">' + (run.accuracy * 100).toFixed(0) + '%</div></div>' +
        '<div class="stat"><div class="stat-label">正确次数</div><div class="stat-value">' +
        run.correct + ' / ' + run.count + '</div></div>' +
        '<div class="stat"><div class="stat-label">目标</div><div class="stat-value">≥ 80%</div></div>' +
        '<div class="stat"><div class="stat-label">判定</div><div class="stat-value">' +
        badgeOK(ok, '达标', '未达标') + '</div></div></div>' +
        '<p class="lab-note">当前仪器：' + p.linesPerMm + ' 条/mm，狭缝 ' +
        p.slitWidthMm.toFixed(2) + ' mm，探测器宽 ' + p.detectorWidthMm +
        ' mm，噪声 ' + (p.noise * 100).toFixed(1) + '%。</p>';
    }, 20);
  }

  function exportEngineering() {
    const lines = ['# 工程设计方案数据 — 光栅光谱分析虚拟实验室'];
    lines.push('# 任务一：可见光光谱仪设计对比');
    lines.push('方案,刻线密度/L·mm^-1,L/mm,探测器宽/mm,狭缝/mm,覆盖下限/nm,覆盖上限/nm,采样/nm,FWHM/nm,R_eff,全谱段');
    engTask1.forEach(function (e) {
      const c = e.cover;
      const lo = c.sampledLo ?? '';
      const hi = c.sampledHi ?? '';
      lines.push([e.design.name, e.p.linesPerMm, e.p.distanceMm, e.p.detectorWidthMm,
        e.p.slitWidthMm, lo, hi, e.m.samplingNm, e.m.fwhmNm, e.m.Reff,
        c.coversVisible ? '是' : '否'].join(','));
    });
    lines.push('');
    lines.push('# 任务二：589.0/589.6 nm 双线分辨设计对比');
    lines.push('组合,刻线密度/L·mm^-1,狭缝/mm,探测器宽/mm,相对光通量,FWHM/nm,可分辨,谷深比');
    engTask2.forEach(function (e) {
      lines.push([e.name, e.p.linesPerMm, e.p.slitWidthMm, e.p.detectorWidthMm,
        (e.p.slitWidthMm / 0.30).toFixed(2),
        P.instrument(e.p, 589.295, 1).dLam, e.r.resolved ? '是' : '否',
        e.r.dip == null ? '' : e.r.dip].join(','));
    });
    app.download('engineering_design_' + Date.now() + '.csv', lines.join('\n'));
  }

  /* ---------------- 生命周期 ---------------- */

  const L = {};
  L.init = function (appApi) {
    app = appApi;
    buildPanels();
    collectRefs();
    bindAll();
    syncResControls();
    buildDB();
    buildEng();
    enhanceScrollableTables(document);
    if (S.physicalDemo) S.physicalDemo.init(appApi);
  };
  L.activate = function (id) {
    activeId = id;
    if (id === 'physical' && S.physicalDemo) S.physicalDemo.render();
    else if (id === 'waveguide') runWaveguide();
    else if (id === 'ds') runDS();
    else if (id === 'grating') runGrating();
    else if (id === 'resolution') { syncResControls(); refreshRes(); }
    else if (id === 'recognition') {
      drawDB();
      drawRecChart();
    } else if (id === 'validation') {
      if (!valState) runValidation(false);
    }
  };
  L.guide = function (name) {
    if (name === 'optimize') optimizeRes();
    else if (name === 'recognize') {
      loadWideRecognition();
      generateUnknown();
      identifyUnknown();
    } else if (name === 'blind') runBlindTest();
  };
  L.onInstrumentChange = function () {
    syncResControls();
    if (activeId === 'resolution') refreshRes();
  };
  L.onResize = function () {
    if (activeId === 'physical' && S.physicalDemo) S.physicalDemo.render();
    else if (activeId === 'ds') runDS();
    else if (activeId === 'grating') runGrating();
    else if (activeId === 'resolution') refreshRes();
    else if (activeId === 'recognition') { recogState.dbDrawn = false; drawDB(); drawRecChart(); }
  };

  L.enhanceScrollableTables = enhanceScrollableTables;
  L.formatValidationCSV = formatValidationCSV;
  S.labs = L;
})(typeof window !== 'undefined' ? window : globalThis);
