/* 3D 仪器控制与实物搭建：依赖本地 instrument3d / Three.js，不发起网络请求。 */
(function () {
  'use strict';
  const S = window.SPEC;
  const $ = function (id) { return document.getElementById(id); };
  let app, instrument = null, lampOn = true, uncovered = true, exploded = false, showRays = true, step = 0, photoURL = null;
  const steps = [
    ['光源灯箱', '金属灯箱包含光源、出光口和散热槽。切换汞灯、钠灯或白光 LED，观察同一套仪器记录的不同光谱。', '金属灯箱 / 光源电源 / 出光口', '切换光源，比较线状光谱和连续背景。'],
    ['可调狭缝', '两片金属刀口限定入射光束。旋钮调节狭缝宽度；减小狭缝可以缩窄谱线，但真实装置的通光量也会减小。模型中的开口为方便观察进行了放大。', '双刀口 / 微调旋钮 / 升降支架', '调宽狭缝，观察下方谱线如何变宽。'],
    ['准直镜筒', '镜筒固定准直透镜，把来自狭缝的光变成近似平行光，再照向光栅。银色压圈、调焦环和支架对应真实光学元件的结构。', '透镜 / 镜筒 / 压圈 / 支杆', '点“拆解观察”查看镜筒与前后器件的位置关系。'],
    ['光栅转台', '透射光栅固定在带角度刻度的转台上。各波长满足 d sinθ = mλ；增加刻线密度，同一波长的一级衍射角会增大。刻线在外观中作了放大示意。', '透射光栅片 / 夹持框 / 刻度转台', '拖动刻线密度，观察彩色光线的偏转。'],
    ['阵列探测器', '探测器朝向中心波长的一级衍射方向。它的位置、朝向、检测面宽度和表面光谱都随实验参数变化；下方光谱带读取同一次计算结果。', '感光阵列 / 金属外壳 / 可调探测臂', '调节中心波长，观察探测器绕光栅转动。']
  ];
  function selectPart(index) { step = index; setInspectorTab('parts'); setSideOpen(true); render(); }
  function setSideOpen(open) {
    document.body.dataset.inspectorOpen = String(open);
    $('physicalPanelToggle').setAttribute('aria-expanded', String(open));
    $('physicalPanelToggle').textContent = open ? '收起面板' : '打开面板';
    $('physicalInspector').inert = !open;
    $('physicalPanelBackdrop').hidden = !open;
  }
  function setInspectorTab(name) {
    ['parameters', 'parts'].forEach(function (id) {
      const selected = id === name;
      const tab = $('inspectorTab-' + id);
      tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1;
      $('inspectorPane-' + id).hidden = !selected;
    });
  }
  function ensureInstrument() {
    if (instrument || $('physicalScene').dataset.failed) return;
    try {
      instrument = S.createInstrument3D($('physicalScene'), selectPart);
    } catch (error) {
      $('physicalScene').dataset.failed = 'true';
      const msg = document.createElement('p'); msg.className = 'instrument-fallback';
      msg.textContent = '无法启动 3D 视图。请用支持 WebGL 的 Chrome 或 Edge 打开，并开启浏览器图形加速。光谱与其他实验页仍可使用。';
      $('physicalScene').appendChild(msg);
      document.querySelectorAll('[data-camera], #physicalExplode, #physicalCapture').forEach(function (b) { b.disabled = true; });
    }
  }

  function init(api) {
    app = api;
    const panel = document.createElement('section');
    panel.id = 'panel-physical';
    panel.className = 'lab-panel';
    panel.innerHTML = `
      <div class="physical-intro">
        <div><h3>一张光学台，走完一束光的旅程。</h3><p>从灯箱到探测器，旋转、拆解、调节，观察每一件仪器如何参与分光。</p></div>
        <span class="physical-label">可交互 3D 仪器模型</span>
      </div>
      <div class="physical-layout">
        <div class="physical-stage">
          <div class="physical-toolbar">
            <label>光源 <select id="physicalSource" aria-label="装置演示光源"></select></label>
            <button class="btn small" id="physicalPower" aria-pressed="true">关闭光源</button>
            <button class="btn small" id="physicalLid" aria-pressed="true">合上机盖</button>
            <button class="btn small" id="physicalExplode" aria-pressed="false">拆解观察</button>
            <label class="ray-toggle"><input type="checkbox" id="physicalRays" checked>光路</label>
            <label class="label-toggle"><input type="checkbox" id="physicalLabels" checked>标注</label>
            <button class="btn small inspector-toggle" id="physicalPanelToggle" aria-expanded="true" aria-controls="physicalInspector">收起面板</button>
          </div>
          <div class="instrument-viewport">
            <div class="instrument-scene-heading"><span><i class="live-dot"></i>透射光栅光谱仪</span><span id="physicalSceneMode">装配视图</span></div>
            <div id="physicalScene" class="physical-scene"><span class="context-message">3D 视图已暂停，请刷新页面恢复。</span></div>
            <div class="instrument-camera" role="group" aria-label="3D 观察视角">
              <button class="btn small" data-camera="reset" title="恢复初始视角">复位视角</button><button class="btn small" data-camera="top">俯视光路</button><button class="btn small" data-camera="in" aria-label="放大仪器">＋</button><button class="btn small" data-camera="out" aria-label="缩小仪器">−</button><button class="btn small" id="physicalCapture">保存视图</button>
            </div>
            <p class="instrument-gesture">拖动旋转 · 滚轮 / 双指缩放 · 点选仪器查看结构</p>
          </div>
          <div class="physical-caption">仪器结构与材质为 3D 示意；光线落点由光栅方程实时计算。彩色光路是观察辅助线。</div>
          <div class="physical-spectrum">
            <div class="spectrum-dock-head"><span><i class="live-dot"></i>探测器光谱</span><button class="text-btn" id="physicalExport">导出 CSV</button><button class="text-btn" id="physicalBench">查看光强曲线 ›</button></div>
            <div class="spectrum-track"><canvas id="physicalSpectrum" tabindex="0" aria-label="模拟探测器光谱带，左右键读取相邻像元，回车锁定，Esc 清除"></canvas><i id="spectrumCursor" hidden></i></div>
            <div class="spectrum-readings"><span id="physicalRange"></span><span id="spectrumProbe">移动读数 · 点击锁定</span></div>
          </div>
        </div>
        <button type="button" id="physicalPanelBackdrop" class="inspector-backdrop" aria-label="关闭仪器面板" hidden></button>
        <aside class="physical-explain" id="physicalInspector" aria-label="仪器控制面板">
          <div class="inspector-heading"><h2>仪器控制</h2><button type="button" class="btn small" id="physicalPanelClose" aria-label="收起仪器控制面板">×</button></div>
          <div class="inspector-tabs" role="tablist" aria-label="仪器控制内容"><button type="button" id="inspectorTab-parameters" role="tab" aria-controls="inspectorPane-parameters" aria-selected="true">实验参数</button><button type="button" id="inspectorTab-parts" role="tab" aria-controls="inspectorPane-parts" aria-selected="false" tabindex="-1">仪器部件</button></div>
          <div class="inspector-content">
            <section id="inspectorPane-parameters" role="tabpanel" aria-labelledby="inspectorTab-parameters">
              <p class="inspector-section-label">快速实验</p>
              <div class="instrument-presets" role="group" aria-label="快速实验配置"><button type="button" data-physical-preset="mercury">汞灯谱线</button><button type="button" data-physical-preset="white_led">白光分光</button><button type="button" data-physical-preset="sodium">钠双线</button></div>
              <h3 class="inspector-section-label parameter-title">光路参数</h3>
              <label class="field"><span class="field-head">刻线密度 <output id="physicalDensityOut"></output></span><input id="physicalDensity" aria-label="装置刻线密度" type="range" min="300" max="1000" step="10"><span class="slider-limits"><span>300</span><span>1000 条/mm</span></span></label>
              <label class="field"><span class="field-head">光栅至探测器 <output id="physicalDistanceOut"></output></span><input id="physicalDistance" aria-label="装置光栅至探测器距离" type="range" min="100" max="300" step="5"><span class="slider-limits"><span>100</span><span>300 mm</span></span></label>
              <label class="field"><span class="field-head">狭缝宽度 <output id="physicalSlitOut"></output></span><input id="physicalSlit" aria-label="装置狭缝宽度" type="range" min="0.05" max="1" step="0.01"><span class="slider-limits"><span>0.05</span><span>1.00 mm</span></span></label>
              <label class="field"><span class="field-head">探测中心波长 <output id="physicalCenterOut"></output></span><input id="physicalCenter" aria-label="装置探测中心波长" type="range" min="380" max="780" step="0.1"><span class="slider-limits"><span>380</span><span>780 nm</span></span></label>
              <div class="instrument-equation"><span>正入射 · 一级衍射</span><strong>d sinθ = λ</strong><p id="physicalReading" class="physical-reading"></p></div>
              <button type="button" class="btn small instrument-reset" id="physicalReset">恢复默认参数</button>
            </section>
            <section id="inspectorPane-parts" role="tabpanel" aria-labelledby="inspectorTab-parts" hidden>
              <p class="inspector-section-label">选择部件，也可以直接点击 3D 仪器</p>
              <div class="physical-step-tabs" role="group" aria-label="查看各部件原理">${steps.map(function (s, i) { return '<button class="btn small" data-part="' + i + '">' + s[0] + '</button>'; }).join('')}</div>
              <div class="instrument-part-info" aria-live="polite"><h3 id="physicalStepTitle"></h3><p id="physicalPartStructure" class="instrument-structure"></p><p id="physicalStepText"></p><p id="physicalPartAction" class="instrument-action"></p></div>
            </section>
          </div>
          <div class="inspector-footer"><span>教学模型 · 光路辅助显示</span><button type="button" class="text-btn" id="physicalNotesOpen">搭建资料</button></div>
        </aside>
      </div>
      <dialog id="physicalNotes" class="physical-notes" aria-labelledby="physicalNotesTitle"><div class="notes-heading"><h2 id="physicalNotesTitle">实物搭建与实验记录</h2><button type="button" class="btn" id="physicalNotesClose" aria-label="关闭搭建资料">×</button></div>
      <section class="instrument-inventory">
        <div><h3>模型里的部件，现实中都有对应。</h3><p>上方为教学光谱仪的结构模型。课程若采用 100 元以内方案，可用下列材料实现定性分光观察。</p></div>
        <div class="instrument-inventory-list"><article><span class="inventory-symbol">光源</span><h4>室内 LED / 荧光灯</h4><p>提供待测光；用家中现有灯具即可。</p></article><article><span class="inventory-symbol">狭缝</span><h4>两片黑卡纸</h4><p>形成细窄入光缝，对应模型中的金属刀口。</p></article><article><span class="inventory-symbol">分光</span><h4>透射光栅膜</h4><p>购买时核对刻线密度和透射类型。</p></article><article><span class="inventory-symbol">记录</span><h4>手机与遮光纸盒</h4><p>相机记录谱带；与上方理想准直布局不同，需独立标定。</p></article></div>
      </section>
      <section class="physical-build">
        <div><h3>想做真正的实物演示？</h3><p>纸盒光谱仪可以实际拍到分光现象。推荐用透射光栅膜；CD / DVD 也能分光，但属于反射布局，需单独调整角度。</p></div>
        <div class="physical-build-grid">
          <div><h4>准备材料</h4><p>不透光纸盒、黑卡纸、胶带、透射光栅膜、现有手机。材料费用以实际采购为准，控制在任务书的 100 元总预算内。</p><p>观察普通室内灯即可。不要直视太阳、激光或强光。</p></div>
          <ol>
            <li><strong>留出窄缝。</strong>在盒子一端用两片黑卡纸形成约 0.2–0.5 mm 的竖缝，封住其他漏光处。</li>
            <li><strong>固定光栅。</strong>在另一端观察孔固定透射光栅膜，刻线方向与狭缝平行；手机相机放在膜后。</li>
            <li><strong>找到一级光谱。</strong>狭缝朝向室内灯，缓慢调整手机方向，拍到中央白像旁的彩色谱带。固定焦点、曝光与白平衡。</li>
            <li><strong>换灯拍对比。</strong>保持布局，分别拍 LED 与荧光灯（若有）。保存原图、光源信息与搭建照片；未做标定时只比较谱带和亮线，不报告精确波长。</li>
          </ol>
        </div>
      </section>
      <section class="physical-evidence">
        <div><h3>真实实验照片</h3><p>当前项目未附实拍素材。可导入自己拍的装置或光谱照片，供演示时对照；图片仅在本机显示，不自动识别或标定波长。</p>
        <label class="btn" for="physicalPhoto">导入实拍照片</label><input class="physical-file" id="physicalPhoto" type="file" accept="image/png,image/jpeg,image/webp">
        <button class="btn ghost small" id="physicalClear" disabled>移除照片</button><p id="physicalPhotoStatus" role="status">暂无实拍照片</p></div>
        <figure id="physicalPhotoBox"><div class="physical-photo-empty">实拍素材待采集<br><span>这里不使用仿真图代替真实照片</span></div><img id="physicalPhotoPreview" alt="本机导入的真实实验照片" hidden><figcaption id="physicalPhotoName"></figcaption></figure>
      </section></dialog>`;
    $('labPanels').appendChild(panel);
    const narrow = window.matchMedia('(max-width: 900px)');
    setSideOpen(!narrow.matches);
    narrow.addEventListener('change', function () { setSideOpen(!narrow.matches); });
    $('physicalPanelToggle').addEventListener('click', function () { setSideOpen(document.body.dataset.inspectorOpen !== 'true'); });
    function closeInspector() { setSideOpen(false); $('physicalPanelToggle').focus(); }
    $('physicalPanelClose').addEventListener('click', closeInspector);
    $('physicalPanelBackdrop').addEventListener('click', closeInspector);
    ['parameters', 'parts'].forEach(function (name, i) {
      const tab = $('inspectorTab-' + name);
      tab.addEventListener('click', function () { setInspectorTab(name); });
      tab.addEventListener('keydown', function (e) {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault(); const next = e.key === 'Home' ? 'parameters' : (e.key === 'End' ? 'parts' : ['parts', 'parameters'][i]);
        setInspectorTab(next); $('inspectorTab-' + next).focus();
      });
    });
    $('physicalNotesOpen').addEventListener('click', function () { $('physicalNotes').showModal(); });
    $('physicalNotesClose').addEventListener('click', function () { $('physicalNotes').close(); });
    $('physicalNotes').addEventListener('click', function (e) { if (e.target === this) { const r = this.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) this.close(); } });
    $('physicalReset').addEventListener('click', function () { lampOn = true; app.reset(); });
    panel.querySelectorAll('[data-physical-preset]').forEach(function (b) { b.addEventListener('click', function () {
      const cfg = app.preset(this.dataset.physicalPreset);
      lampOn = true; app.applyConfig(cfg);
    }); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && document.body.dataset.view === 'physical' && window.innerWidth <= 900 && !$('physicalNotes').open && document.body.dataset.inspectorOpen === 'true') closeInspector();
    });
    S.sources.ALL.forEach(function (src) {
      const opt = document.createElement('option'); opt.value = src.id; opt.textContent = src.name;
      $('physicalSource').appendChild(opt);
    });
    const customOption = document.createElement('option'); customOption.value = 'custom'; customOption.textContent = '自定义光源'; $('physicalSource').appendChild(customOption);
    $('physicalSource').addEventListener('change', function () { app.applyConfig({ sourceId: this.value }); });
    $('physicalPower').addEventListener('click', function () { lampOn = !lampOn; render(); });
    $('physicalLid').addEventListener('click', function () { uncovered = !uncovered; if (!uncovered) exploded = false; render(); });
    $('physicalExplode').addEventListener('click', function () { exploded = !exploded; if (exploded) uncovered = true; render(); });
    $('physicalRays').addEventListener('change', function () { showRays = this.checked; render(); });
    $('physicalLabels').addEventListener('change', function () { $('physicalScene').classList.toggle('without-labels', !this.checked); });
    $('physicalCapture').addEventListener('click', function () { if (instrument) instrument.exportPNG(); });
    $('physicalExport').addEventListener('click', app.exportCSV);
    bindProbe();
    if ('ResizeObserver' in window) new ResizeObserver(function () {
      if (document.body.dataset.view === 'physical') drawSpectrum(app.snapshot());
    }).observe($('physicalSpectrum'));
    panel.querySelectorAll('[data-camera]').forEach(function (b) { b.addEventListener('click', function () {
      if (!instrument) return;
      if (this.dataset.camera === 'in') instrument.zoom(.82);
      else if (this.dataset.camera === 'out') instrument.zoom(1.22);
      else instrument.reset(this.dataset.camera === 'top');
    }); });
    [['physicalDensity', 'linesPerMm'], ['physicalDistance', 'distanceMm'], ['physicalSlit', 'slitWidthMm'], ['physicalCenter', 'centerNm']].forEach(function (pair) {
      $(pair[0]).addEventListener('input', function () { const params = {}; params[pair[1]] = Number(this.value); app.applyConfig({ params: params }); });
    });
    panel.querySelectorAll('[data-part]').forEach(function (btn) { btn.addEventListener('click', function () { selectPart(Number(this.dataset.part)); }); });
    $('physicalBench').addEventListener('click', function () { document.querySelector('#mainNav [data-view="bench"]').click(); });
    $('physicalPhoto').addEventListener('change', loadPhoto);
    $('physicalClear').addEventListener('click', clearPhoto);
  }

  function render() {
    if (!app || document.body.dataset.view !== 'physical' || !$('physicalScene')) return;
    const v = app.snapshot(), p = v.p;
    ensureInstrument();
    if (instrument) { instrument.resize(); instrument.update(v, { lampOn: lampOn, uncovered: uncovered, exploded: exploded, showRays: showRays, step: step }); }
    $('physicalSource').value = v.source.id;
    $('physicalPower').textContent = lampOn ? '关闭光源' : '开启光源';
    $('physicalPower').setAttribute('aria-pressed',String(lampOn));
    $('physicalLid').textContent = uncovered ? '合上机盖' : '打开机盖';
    $('physicalLid').setAttribute('aria-pressed',String(uncovered));
    $('physicalExplode').textContent = exploded ? '还原装配' : '拆解观察';
    $('physicalExplode').setAttribute('aria-pressed', String(exploded));
    $('physicalRays').checked = showRays;
    $('physicalSceneMode').textContent = exploded ? '拆解视图 · 光路连接为结构示意' : (uncovered ? '装配视图' : '遮光罩已合上');
    $('physicalStepTitle').textContent = steps[step][0]; $('physicalStepText').textContent = steps[step][1];
    $('physicalPartStructure').textContent = steps[step][2]; $('physicalPartAction').textContent = steps[step][3];
    $('physicalSlit').value = p.slitWidthMm; $('physicalSlitOut').textContent = p.slitWidthMm.toFixed(2) + ' mm';
    $('physicalCenter').value = p.centerNm; $('physicalCenterOut').textContent = p.centerNm + ' nm';
    document.querySelectorAll('[data-part]').forEach(function (b) { b.setAttribute('aria-pressed',String(Number(b.dataset.part)===step)); });
    $('physicalDensity').value = p.linesPerMm; $('physicalDistance').value = p.distanceMm;
    $('physicalDensityOut').textContent = p.linesPerMm+' 条/mm'; $('physicalDistanceOut').textContent = p.distanceMm+' mm';
    app.paintRanges($('physicalInspector'));
    $('physicalExport').disabled = !lampOn;
    $('physicalBench').disabled = !lampOn;
    $('physicalPower').closest('.physical-stage').classList.toggle('lamp-off', !lampOn);
    $('physicalReading').textContent = '探测臂中心角 ' + (p.thetaC * 180 / Math.PI).toFixed(2) + '° · 理论线宽 ' + v.det.metrics.fwhmNm.toFixed(2) + ' nm';
    document.querySelectorAll('[data-physical-preset]').forEach(function (b) { b.setAttribute('aria-pressed', String(app.matchesPreset(b.dataset.physicalPreset))); });
    drawSpectrum(v);
  }

  let probeIndex = null, pinned = false, columns = [], probeDetector = null;
  function readProbe(index) {
    const det = app.snapshot().det, cursor = $('spectrumCursor');
    probeIndex = lampOn ? index : null;
    cursor.hidden = probeIndex == null;
    if (cursor.hidden) {
      $('spectrumProbe').textContent = lampOn ? '移动读数 · 点击锁定' : '请先开启光源';
      return;
    }
    cursor.style.left = (index + .5) / det.intensity.length * 100 + '%';
    const nm = det.lambdaNm[index];
    $('spectrumProbe').textContent = (pinned ? '已锁定 · ' : '') + (Number.isFinite(nm) ? nm.toFixed(2) + ' nm · 相对强度 ' + det.intensity[index].toFixed(3) : '无有效波长');
  }
  function bindProbe() {
    const canvas = $('physicalSpectrum');
    function sample(e) {
      const r = canvas.getBoundingClientRect();
      return columns[Math.max(0, Math.min(columns.length - 1, Math.floor((e.clientX - r.left) / r.width * columns.length)))];
    }
    canvas.addEventListener('pointermove', e => { if (!pinned && lampOn) readProbe(sample(e)); });
    canvas.addEventListener('pointerleave', () => { if (!pinned) readProbe(null); });
    canvas.addEventListener('click', e => {
      if (!lampOn) return;
      const i = sample(e); pinned = !pinned || i !== probeIndex; readProbe(pinned ? i : null);
    });
    canvas.addEventListener('keydown', e => {
      if (!lampOn || !['ArrowLeft', 'ArrowRight', 'Enter', 'Escape'].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { pinned = false; readProbe(null); return; }
      const n = app.snapshot().det.intensity.length;
      if (e.key === 'Enter') pinned = !pinned;
      const delta = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      readProbe(Math.max(0, Math.min(n - 1, (probeIndex == null ? Math.floor(n / 2) : probeIndex) + delta)));
    });
  }
  function drawSpectrum(v) {
    const c = $('physicalSpectrum'), prep = S.plot.prepare(c), ctx = prep.ctx;
    const det = v.det;
    if (probeDetector !== det || !lampOn) { pinned = false; probeIndex = null; }
    probeDetector = det;
    readProbe(probeIndex);
    ctx.fillStyle = '#080d12'; ctx.fillRect(0, 0, prep.w, prep.h);
    columns = [];
    // 保留每列最强的真实像元，避免窄屏下跳采样丢掉窄谱线；指针与显示使用同一像元。
    if (lampOn) for (let x = 0; x < prep.w; x++) {
      const i = S.plot.strongestPixel(det.intensity, x, prep.w);
      columns.push(i);
      const nm = det.lambdaNm[i]; if (!Number.isFinite(nm) || nm < 380 || nm > 780) continue;
      const rgb = S.sources.wavelengthToRGB(nm), b = Math.pow(Math.max(0, Math.min(1, det.intensity[i])), .6);
      ctx.fillStyle = `rgb(${Math.round(rgb.r*b)},${Math.round(rgb.g*b)},${Math.round(rgb.b*b)})`;
      ctx.fillRect(x, 0, 1, prep.h);
    }
    const { sampledLo, sampledHi } = det.coverage;
    $('physicalRange').textContent = !lampOn ? '光源关闭' : sampledLo != null ? `${sampledLo.toFixed(1)} – ${sampledHi.toFixed(1)} nm` : '无有效波段';
  }

  function clearPhoto() {
    if (photoURL) URL.revokeObjectURL(photoURL); photoURL=null;
    const img=$('physicalPhotoPreview'); img.hidden=true; img.removeAttribute('src');
    $('physicalPhotoBox').querySelector('.physical-photo-empty').hidden=false;
    $('physicalPhotoName').textContent=''; $('physicalPhotoStatus').textContent='暂无实拍照片';
    $('physicalPhoto').value=''; $('physicalClear').disabled=true;
  }
  function loadPhoto() {
    const f=this.files[0]; if (!f) return;
    if (!['image/png','image/jpeg','image/webp'].includes(f.type) || f.size>20*1024*1024) {
      $('physicalPhotoStatus').textContent='请选择不超过 20 MB 的 PNG、JPEG 或 WebP 图片。'; this.value=''; return;
    }
    clearPhoto(); photoURL=URL.createObjectURL(f);
    const img=$('physicalPhotoPreview');
    img.onload=function () { img.hidden=false; $('physicalPhotoBox').querySelector('.physical-photo-empty').hidden=true; $('physicalPhotoName').textContent=f.name; $('physicalPhotoStatus').textContent='已导入本机照片；刷新页面后需重新导入。'; $('physicalClear').disabled=false; };
    img.onerror=function () { clearPhoto(); $('physicalPhotoStatus').textContent='无法读取此图片，请换一张照片。'; };
    img.src=photoURL;
  }
  S.physicalDemo={init:init,render:render,status:function () { return instrument ? instrument.status() : { renderer: 'unavailable' }; }};
})();
