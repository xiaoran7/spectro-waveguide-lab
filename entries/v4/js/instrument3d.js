/* 本地 WebGL 光学仪器模型。所有光线落点使用 SPEC.physics，与探测器共用参数。 */
(function () {
  'use strict';
  const S = window.SPEC;
  const partNames = ['光源灯箱', '可调狭缝', '准直镜筒', '光栅转台', '阵列探测器'];

  S.createInstrument3D = function (host, onSelect) {
    const T = window.THREE;
    if (!T) throw new Error('本地 3D 渲染文件未加载');
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setClearColor(0x101e2c);
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.domElement.setAttribute('aria-label', '三维光学实验台。方向键旋转，加减键缩放，Home 复位；可通过部件按钮选择仪器。');
    renderer.domElement.tabIndex = 0;
    host.appendChild(renderer.domElement);
    const scene = new T.Scene();
    scene.fog = new T.Fog(0x101e2c, 2400, 5500);
    const camera = new T.PerspectiveCamera(37, 1, 1, 8000);
    const target = new T.Vector3(-45, 20, 25);
    const orbit = { azimuth: .56, polar: .89, radius: 1320 };
    const parts = [], labels = [], rays = new T.Group(), lid = new T.Group();
    const materials = [];
    let lastView, lastOptions, width = 1, height = 1, frame = 0, visible = true, failed = false;
    let selected = 0, exploded = false, lastStats = {}, fittedRadius = null;
    const material = function (color, metalness, roughness, extra) {
      const m = new T.MeshStandardMaterial(Object.assign({ color: color, metalness: metalness || 0, roughness: roughness == null ? .4 : roughness }, extra));
      materials.push(m); return m;
    };
    const silver = material(0x9daeb9, .65, .32), dark = material(0x263342, .6, .36);
    const black = material(0x10171e, .15, .55), brass = material(0xbfa065, .65, .28);
    const glass = material(0x64dbe7, .18, .15, { transparent: true, opacity: .42, side: T.DoubleSide });
    const blue = material(0x246b8c, .45, .3), rubber = material(0x101419, 0, .9);
    const lit = material(0xffefd0, .05, .25, { emissive: 0xffbf60, emissiveIntensity: .9 });
    const sensor = material(0x10171d, .25, .2, { emissive: 0x152832, emissiveIntensity: .2 });
    scene.add(new T.HemisphereLight(0xd5ecff, 0x425164, .85));
    const key = new T.DirectionalLight(0xfff2dc, 1.6); key.position.set(-250, 650, 250);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -650, right: 650, top: 480, bottom: -480, near: 1, far: 1500 });
    key.shadow.bias = -.0007; scene.add(key);
    const rim = new T.DirectionalLight(0x80beef, 1.3); rim.position.set(200, 240, -450); scene.add(rim);
    const fill = new T.DirectionalLight(0xffffff, .65); fill.position.set(600, 200, 500); scene.add(fill);

    function box(parent, w, h, d, x, y, z, m) {
      const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
    }
    function cylinder(parent, radius, length, x, y, z, m, axis, bottomRadius) {
      const mesh = new T.Mesh(new T.CylinderGeometry(radius, bottomRadius == null ? radius : bottomRadius, length, 40), m);
      if (axis === 'x') mesh.rotation.z = Math.PI / 2;
      if (axis === 'z') mesh.rotation.x = Math.PI / 2;
      mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
    }
    function textPlate(parent, text, w, h, x, y, z, color) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 128;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#1a2936'; ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = '#78909f'; ctx.lineWidth = 4; ctx.strokeRect(5, 5, 502, 118);
      ctx.fillStyle = color || '#e0ecf3'; ctx.font = '500 46px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 256, 66);
      const texture = new T.CanvasTexture(c); texture.encoding = T.sRGBEncoding;
      const mesh = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: texture }));
      mesh.position.set(x, y, z); parent.add(mesh); return mesh;
    }
    function mount(parent, x, z, h) {
      box(parent, 56, 10, 52, x, 8, z, dark);
      [-19, 19].forEach(function (a) { cylinder(parent, 3, 2, x + a, 14, z + 16, silver); });
      cylinder(parent, 7, h - 12, x, h / 2 + 6, z, silver);
      cylinder(parent, 12, 20, x, 30, z, dark);
      cylinder(parent, 7, 14, x, 30, z + 17, brass, 'z');
    }
    function group(index, x, z) {
      const g = new T.Group(); g.position.set(x, 0, z); g.userData.part = index; scene.add(g);
      parts[index] = g;
      const b = document.createElement('button'); b.className = 'instrument-label'; b.textContent = partNames[index];
      b.type = 'button'; b.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      b.addEventListener('click', function () { onSelect(index); }); host.appendChild(b); labels.push(b);
      return g;
    }
    // 带孔金属面包板、侧边铭牌、橡胶减震脚。
    const bench = new T.Group(); scene.add(bench);
    box(bench, 910, 24, 460, -40, -13, 35, silver);
    box(bench, 900, 5, 452, -40, 1.5, 35, material(0x243444, .6, .42));
    const holeGeo = new T.CylinderGeometry(2.2, 2.2, .8, 8);
    const holes = new T.InstancedMesh(holeGeo, black, 34 * 16);
    const matrix = new T.Matrix4(); let hi = 0;
    for (let x = -450; x <= 375; x += 25) for (let z = -155; z <= 220; z += 25) {
      matrix.makeTranslation(x, 4.4, z); holes.setMatrixAt(hi++, matrix);
    }
    bench.add(holes);
    [-410, 330].forEach(function (x) { [-130, 190].forEach(function (z) { cylinder(bench, 24, 28, x, -39, z, rubber); }); });
    textPlate(bench, '光栅光谱分析实验台', 220, 14, -230, -12, 265.2);
    const floor = box(scene, 14000, 4, 14000, 0, -57, 0, material(0x010306, .05, .85)); floor.castShadow = false;

    const source = group(0, -355, 0); mount(source, 0, 0, 58);
    box(source, 105, 93, 88, 0, 94, 0, silver);
    box(source, 108, 10, 91, 0, 145, 0, dark);
    box(source, 5, 78, 78, 55, 94, 0, dark);
    for (let x = -38; x < 40; x += 10) box(source, 4, 2, 60, x, 151, 0, black);
    for (let x = -35; x < 40; x += 11) box(source, 4, 36, 2, x, 105, 45, dark);
    cylinder(source, 25, 16, 64, 94, 0, dark, 'x');
    const bulb = cylinder(source, 17, 2, 73, 94, 0, lit, 'x');
    cylinder(source, 5, 3, -34, 67, 46, brass, 'z');
    textPlate(source, '光源电源', 59, 14, 0, 69, 45.1);
    const powerLED = new T.Mesh(new T.SphereGeometry(3, 12, 12), material(0x75eec2, .1, .3, { emissive: 0x43cf9d }));
    powerLED.position.set(34, 69, 47); source.add(powerLED);

    const slit = group(1, -245, 0); mount(slit, 0, 0, 58);
    box(slit, 12, 76, 68, 0, 94, 0, dark);
    const blades = [box(slit, 14, 60, 28, 1, 94, -16, silver), box(slit, 14, 60, 28, 1, 94, 16, silver)];
    box(slit, 16, 7, 70, 0, 135, 0, dark);
    cylinder(slit, 9, 30, 0, 151, 0, brass);
    for (let a = 0; a < 12; a++) { const angle = a * Math.PI / 6; cylinder(slit, .6, 23, Math.cos(angle) * 9, 151, Math.sin(angle) * 9, dark); }

    const collimator = group(2, -142, 0); mount(collimator, 0, 0, 70);
    cylinder(collimator, 26, 100, 0, 94, 0, black, 'x');
    [-49, -28, 28, 49].forEach(function (x) { cylinder(collimator, 29, 5, x, 94, 0, silver, 'x'); });
    cylinder(collimator, 23.5, 1, 52, 94, 0, glass, 'x');
    cylinder(collimator, 23.5, 1, -52, 94, 0, glass, 'x');
    box(collimator, 24, 11, 60, 0, 66, 0, blue);
    cylinder(collimator, 6, 16, 0, 78, 35, brass, 'z');

    const grating = group(3, 0, 0);
    cylinder(grating, 57, 10, 0, 10, 0, dark);
    cylinder(grating, 48, 4, 0, 18, 0, silver);
    for (let a = 0; a < 360; a += 5) {
      const angle = a * Math.PI / 180, tick = box(grating, 1, 1, a % 30 ? 4 : 8, Math.sin(angle) * 44, 20.5, Math.cos(angle) * 44, black); tick.rotation.y = angle;
    }
    cylinder(grating, 10, 40, 0, 43, 0, dark);
    box(grating, 11, 82, 76, 0, 99, 0, silver);
    box(grating, 13, 68, 63, 0, 99, 0, black);
    box(grating, 14, 58, 54, 0, 99, 0, glass);
    const grooves = new T.Group(); grating.add(grooves);
    for (let z = -25; z <= 25; z += 2) box(grooves, .5, 56, .35, 7.4, 99, z, silver);
    cylinder(grating, 9, 22, 55, 18, 0, brass, 'x');
    textPlate(grating, '透射光栅', 61, 13, 0, 143, 39);

    const detector = group(4, 0, 0); mount(detector, 0, 0, 56);
    // 检测面局部位于 x=0、沿 z 排列，绕 y 转到中心衍射方向。
    const detectorHead = new T.Group(); detector.add(detectorHead);
    const detectorBody = box(detectorHead, 30, 72, 88, 16, 94, 0, silver);
    const sensorStrip = box(detectorHead, 2, 40, 60, -1, 94, 0, sensor);
    const spectralCanvas = document.createElement('canvas'); spectralCanvas.width = 1024; spectralCanvas.height = 32;
    const spectralTexture = new T.CanvasTexture(spectralCanvas); spectralTexture.encoding = T.sRGBEncoding;
    const displayMaterial = new T.MeshBasicMaterial({ map: spectralTexture, side: T.DoubleSide });
    const spectralFace = new T.Mesh(new T.PlaneGeometry(1, 38), displayMaterial); spectralFace.rotation.y = -Math.PI / 2;
    spectralFace.position.set(-2.2, 94, 0); detectorHead.add(spectralFace);
    [-29, 29].forEach(function (y) { box(detectorHead, 5, 6, 90, -2, 94 + y, 0, dark); });
    textPlate(detectorHead, '阵列探测器', 71, 15, 17, 136, 45);
    cylinder(detectorHead, 5, 16, 34, 88, 25, black, 'x');

    // 可移除的遮光罩。关闭时只遮挡器件，不改变物理引擎的探测数据。
    box(lid, 360, 8, 130, -108, 165, 0, dark);
    box(lid, 360, 130, 5, -108, 98, 67, dark);
    box(lid, 360, 130, 5, -108, 98, -67, dark);
    box(lid, 48, 9, 12, -108, 176, 0, silver);
    textPlate(lid, '光学系统遮光罩', 180, 24, -108, 105, 70);
    scene.add(lid, rays);
    const selection = new T.Mesh(new T.TorusGeometry(41, 1.1, 8, 80), new T.MeshBasicMaterial({ color: 0xe4c58e, transparent: true, opacity: .9, depthTest: false }));
    selection.rotation.x = -Math.PI / 2; selection.renderOrder = 10; scene.add(selection);

    function syncCamera() {
      camera.position.set(target.x + orbit.radius * Math.sin(orbit.polar) * Math.sin(orbit.azimuth), target.y + orbit.radius * Math.cos(orbit.polar), target.z + orbit.radius * Math.sin(orbit.polar) * Math.cos(orbit.azimuth));
      camera.lookAt(target); camera.updateMatrixWorld();
    }
    function updateLabels() {
      const v = new T.Vector3(), occupied = [];
      // 选中项优先；相机转到侧面时错开重叠标签，无法容纳时只保留可读项。
      const order = [selected, ...parts.map((g, i) => i).filter(i => i !== selected)];
      order.forEach(i => {
        const label = labels[i];
        v.set(0, i === 0 ? 190 : 181, 0); parts[i].localToWorld(v); v.project(camera);
        const x = Math.max(48, Math.min(width - 48, (v.x + 1) * width / 2));
        const anchor = (1 - v.y) * height / 2;
        let y = Math.min(height - 84, anchor);
        while (y >= 65 && occupied.some(p => Math.abs(p.x - x) < 95 && Math.abs(p.y - y) < 34)) y -= 35;
        label.hidden = Math.abs(v.z) > 1 || Math.abs(v.x) > 1 || anchor > height || y < 65 || (lid.visible && i > 0 && i < 4);
        label.setAttribute('aria-pressed', String(i === selected));
        if (label.hidden) return;
        occupied.push({ x, y });
        label.style.left = x + 'px'; label.style.top = y + 'px';
        label.style.setProperty('--leader', Math.max(10, anchor - y + 14) + 'px');
      });
    }
    function paint() {
      frame = 0; if (!visible || document.hidden || document.body.dataset.view !== 'physical' || failed) return;
      syncCamera(); renderer.render(scene, camera); updateLabels();
      lastStats = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    }
    function requestPaint() { if (!frame) frame = requestAnimationFrame(paint); }
    function fitRadius() { return T.MathUtils.clamp(620 / (Math.tan(camera.fov * Math.PI / 360) * Math.min(width / height, 1.4)), 1150, 3200); }
    function resize() {
      const rect = host.getBoundingClientRect(); width = Math.max(1, rect.width); height = Math.max(1, rect.height);
      if (renderer.domElement.width !== Math.floor(width * renderer.getPixelRatio()) || renderer.domElement.height !== Math.floor(height * renderer.getPixelRatio())) renderer.setSize(width, height, false);
      camera.aspect = width / height; camera.updateProjectionMatrix();
      if (fittedRadius == null || Math.abs(orbit.radius - fittedRadius) < .01) orbit.radius = fitRadius();
      fittedRadius = fitRadius();
      requestPaint();
    }
    function clearRays() {
      while (rays.children.length) { const o = rays.children[0]; rays.remove(o); o.geometry.dispose(); o.material.dispose(); }
    }
    function beam(a, b, color, opacity, radius) {
      const diff = new T.Vector3().subVectors(b, a);
      if (diff.length() < .001) return;
      const geo = new T.CylinderGeometry(radius || .85, radius || .85, diff.length(), 6);
      const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ color: color, transparent: true, opacity: opacity, depthWrite: false }));
      mesh.position.copy(a).add(b).multiplyScalar(.5); mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), diff.normalize()); rays.add(mesh);
    }
    function opticalPoint(index) { const v = new T.Vector3(0, 94, 0); return parts[index].localToWorld(v); }
    function update(v, options) {
      lastView = v; lastOptions = options; selected = options.step; exploded = options.exploded;
      const p = v.p;
      parts.forEach(function (g, i) { g.position.y = exploded ? [30, 65, 95, 130, 65][i] : 0; });
      detector.position.x = p.distanceMm * Math.cos(p.thetaC); detector.position.z = p.distanceMm * Math.sin(p.thetaC);
      detectorHead.rotation.y = -p.thetaC;
      detectorBody.scale.z = (p.detectorWidthMm + 28) / 88;
      sensorStrip.scale.z = p.detectorWidthMm / 60; spectralFace.scale.x = p.detectorWidthMm;
      detectorHead.children.forEach(function (o) { if (o.geometry && o.geometry.type === 'BoxGeometry' && o.geometry.parameters.height === 6) o.scale.z = (p.detectorWidthMm + 30) / 90; });
      blades[0].position.z = -(14 + Math.min(4, p.slitWidthMm * 4)); blades[1].position.z = -blades[0].position.z;
      lit.emissiveIntensity = options.lampOn ? .95 : 0; lit.color.setHex(options.lampOn ? 0xffefd0 : 0x37404b);
      powerLED.visible = options.lampOn; bulb.material = lit;
      lid.visible = !options.uncovered && !exploded;
      selection.position.copy(parts[selected].position); selection.position.y += 16;
      const ctx = spectralCanvas.getContext('2d'); ctx.fillStyle = '#080d12'; ctx.fillRect(0, 0, 1024, 32);
      if (options.lampOn) for (let x = 0; x < 1024; x++) {
        // PlaneGeometry 的横坐标映射至探测器局部 +z，必须与 yForLambda 的方向一致。
        const i = S.plot.strongestPixel(v.det.intensity, x, 1024);
        const nm = v.det.lambdaNm[i]; if (nm < 380 || nm > 780 || !Number.isFinite(nm)) continue;
        const rgb = S.sources.wavelengthToRGB(nm), a = Math.pow(Math.max(0, Math.min(1, v.det.intensity[i])), .55);
        ctx.fillStyle = 'rgb(' + Math.round(rgb.r * a) + ',' + Math.round(rgb.g * a) + ',' + Math.round(rgb.b * a) + ')'; ctx.fillRect(x, 0, 1, 32);
      }
      spectralTexture.needsUpdate = true;
      scene.updateMatrixWorld(true); clearRays();
      let hitCount = 0;
      if (options.lampOn && options.showRays && (v.source.lines.length || typeof v.source.continuum === 'function')) {
        for (let i = 0; i < 3; i++) beam(opticalPoint(i), opticalPoint(i + 1), 0xe6f4ff, .75, 1.2);
        let lams = v.source.lines.map(function (l) { return l.nm; });
        if (typeof v.source.continuum === 'function') lams = lams.concat([420, 460, 500, 540, 580, 620, 660, 700, 740]);
        lams = Array.from(new Set(lams)).slice(0, 24);
        lams.forEach(function (nm) {
          const y = S.physics.yForLambda(p, nm, 1); if (y == null) return;
          const theta = Math.asin(nm * p.linesPerMm / 1e6);
          if (!Number.isFinite(theta)) return;
          const rgb = S.sources.wavelengthToRGB(nm), color = new T.Color('rgb(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ')');
          const start = opticalPoint(3), end = new T.Vector3();
          const inside = Math.abs(y) <= p.detectorWidthMm / 2;
          if (inside) { end.set(0, 94, y); detectorHead.localToWorld(end); hitCount++; }
          else { end.copy(start).add(new T.Vector3(Math.cos(theta) * p.distanceMm * 1.2, 0, Math.sin(theta) * p.distanceMm * 1.2)); }
          beam(start, end, color, inside ? .92 : .22, inside ? .9 : .55);
        });
        beam(opticalPoint(3), opticalPoint(3).add(new T.Vector3(p.distanceMm + 50, 0, 0)), 0x97a8ba, .2, .6);
      }
      host.dataset.hitCount = hitCount; host.dataset.exploded = exploded; host.dataset.power = options.lampOn;
      requestPaint();
    }
    // 鼠标、触控与键盘使用同一个球面相机。静止时不运行连续动画。
    const pointers = new Map(); let down = null, pinch = 0;
    renderer.domElement.addEventListener('pointerdown', function (e) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); renderer.domElement.setPointerCapture(e.pointerId);
      down = { x: e.clientX, y: e.clientY, moved: false };
      if (pointers.size === 2) { const a = Array.from(pointers.values()); pinch = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); }
    });
    renderer.domElement.addEventListener('pointermove', function (e) {
      if (!pointers.has(e.pointerId)) return;
      const old = pointers.get(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down.moved = true;
      if (pointers.size === 2) {
        const a = Array.from(pointers.values()), dist = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        if (pinch > 0 && dist > 0) orbit.radius = T.MathUtils.clamp(orbit.radius * pinch / dist, 450, 3200); pinch = dist;
      } else {
        orbit.azimuth -= (e.clientX - old.x) * .006; orbit.polar = T.MathUtils.clamp(orbit.polar - (e.clientY - old.y) * .005, .08, 1.48);
      }
      requestPaint();
    });
    const raycaster = new T.Raycaster();
    function release(e) {
      const click = down && !down.moved && pointers.size === 1 && e.type === 'pointerup';
      pointers.delete(e.pointerId); down = null;
      if (click) {
        const rect = renderer.domElement.getBoundingClientRect(); syncCamera();
        raycaster.setFromCamera(new T.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1), camera);
        const hits = raycaster.intersectObjects(lid.visible ? [parts[0], parts[4], lid] : parts, true);
        if (hits.length) { let obj = hits[0].object; while (obj && obj.userData.part == null) obj = obj.parent; if (obj) onSelect(obj.userData.part); }
      }
    }
    renderer.domElement.addEventListener('pointerup', release); renderer.domElement.addEventListener('pointercancel', release);
    renderer.domElement.addEventListener('dblclick', () => reset(false));
    renderer.domElement.addEventListener('wheel', function (e) { e.preventDefault(); orbit.radius = T.MathUtils.clamp(orbit.radius * Math.exp(e.deltaY * .001), 450, 3200); requestPaint(); }, { passive: false });
    renderer.domElement.addEventListener('keydown', function (e) {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', 'Home'].includes(e.key)) return;
      e.preventDefault();
      if (e.key === 'ArrowLeft') orbit.azimuth -= .13; if (e.key === 'ArrowRight') orbit.azimuth += .13;
      if (e.key === 'ArrowUp') orbit.polar = Math.max(.08, orbit.polar - .1); if (e.key === 'ArrowDown') orbit.polar = Math.min(1.48, orbit.polar + .1);
      if (e.key === '+' || e.key === '=') orbit.radius = Math.max(450, orbit.radius * .9); if (e.key === '-') orbit.radius = Math.min(3200, orbit.radius * 1.1);
      if (e.key === 'Home') reset(); requestPaint();
    });
    function reset(top) { orbit.azimuth = top ? 0 : .56; orbit.polar = top ? .08 : .89; orbit.radius = fitRadius(); fittedRadius = orbit.radius; requestPaint(); }
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(host);
    if ('IntersectionObserver' in window) new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; if (visible) requestPaint(); }).observe(host);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) requestPaint(); });
    renderer.domElement.addEventListener('webglcontextlost', function (e) { e.preventDefault(); failed = true; host.classList.add('context-lost'); });
    renderer.domElement.addEventListener('webglcontextrestored', function () { failed = false; host.classList.remove('context-lost'); if (lastView) update(lastView, lastOptions); });
    resize();
    return {
      update: update, resize: resize, reset: reset,
      zoom: function (factor) { orbit.radius = T.MathUtils.clamp(orbit.radius * factor, 450, 3200); requestPaint(); },
      exportPNG: function () { paint(); const a = document.createElement('a'); a.download = '3D光栅光谱实验仪器.png'; a.href = renderer.domElement.toDataURL('image/png'); a.click(); },
      status: function () { return { renderer: 'WebGL / Three.js r128', camera: Object.assign({}, orbit), selected: selected, exploded: exploded, rays: rays.children.length, visible: visible, failed: failed, render: lastStats }; }
    };
  };
})();
