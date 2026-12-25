/**
 * High-precision Three.js studio rendering helpers:
 * - Studio IBL reflections via RoomEnvironment + PMREMGenerator
 * - Selective optical laser glow via EffectComposer + UnrealBloomPass
 * - Soft Fresnel volumetric laser beam meshes & continuous spectral dispersion fan curtains
 * - Procedural optical breadboard, holographic grating, and human iris textures
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

export interface StudioRendererBundle {
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  envTarget: THREE.WebGLRenderTarget;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

/** Creates a physically based WebGL renderer with Studio IBL and optical laser bloom. */
export function createStudioRenderer(
  container: HTMLElement,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  height: number,
  bloomStrength = 0.28
): StudioRendererBundle {
  const width = container.clientWidth || 860;
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  // Subtle studio softbox reflections for realistic anodized metal & crystal glass highlights
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const envTarget = pmrem.fromScene(envScene, 0.06);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.34;
  envScene.dispose();
  pmrem.dispose();

  // Half-float HDR render target + threshold > 1.0 so ONLY optical laser cores & emitters bloom,
  // keeping brushed steel rails, breadboard edges, and glass waveguides razor-sharp without white washout.
  const rt = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    samples: renderer.capabilities.isWebGL2 ? 4 : 0
  });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    bloomStrength,
    0.24,
    1.04
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  const resize = (nextW: number, nextH: number) => {
    const w = Math.max(120, nextW);
    const h = Math.max(120, nextH);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);
  };

  const dispose = () => {
    composer.dispose();
    envTarget.dispose();
    renderer.dispose();
  };

  return { renderer, composer, bloomPass, envTarget, resize, dispose };
}

/** Creates a realistic anodized aluminum optical breadboard texture with M6 holes and millimeter ruler. */
export function createPrecisionBreadboardTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext("2d")!;

  // Brushed dark anodized aluminum base
  const grad = ctx.createLinearGradient(0, 0, 1024, 512);
  grad.addColorStop(0, "#15161b");
  grad.addColorStop(0.5, "#1b1c22");
  grad.addColorStop(1, "#131418");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle horizontal brushed grain
  ctx.fillStyle = "rgba(255,255,255,0.015)";
  for (let y = 0; y < 512; y += 3) {
    ctx.fillRect(0, y, 1024, 1);
  }

  // Precision M6 tapped hole grid
  for (let x = 24; x < 1004; x += 32) {
    for (let y = 24; y < 492; y += 32) {
      ctx.fillStyle = "#08080a";
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, Math.PI * 2);
      ctx.fill();
      // Chamfered steel rim highlight
      ctx.strokeStyle = "rgba(255,255,255,0.13)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, 4.8, Math.PI * 0.9, Math.PI * 1.9);
      ctx.stroke();
    }
  }

  // Subtle engraved laboratory bench axis line & millimeter ruler markings along center rail
  ctx.strokeStyle = "rgba(228, 228, 231, 0.22)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(40, 294);
  ctx.lineTo(984, 294);
  ctx.stroke();

  ctx.fillStyle = "rgba(228, 228, 231, 0.34)";
  ctx.font = "500 11px Inter, sans-serif";
  ctx.textAlign = "center";
  for (let i = 0; i <= 30; i++) {
    const rx = 44 + i * 31.2;
    const major = i % 5 === 0;
    ctx.fillRect(rx, 294, 1.2, major ? 12 : 6);
    if (major) {
      ctx.fillText(`${i * 10}`, rx, 320);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Creates an iridescent holographic diffraction grating micro-groove texture. */
export function createHolographicGratingTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;

  const rainbow = ctx.createLinearGradient(0, 0, 256, 256);
  rainbow.addColorStop(0.0, "rgba(129, 140, 248, 0.42)");
  rainbow.addColorStop(0.25, "rgba(56, 189, 248, 0.44)");
  rainbow.addColorStop(0.5, "rgba(52, 211, 153, 0.42)");
  rainbow.addColorStop(0.75, "rgba(250, 204, 21, 0.38)");
  rainbow.addColorStop(1.0, "rgba(244, 63, 94, 0.42)");
  ctx.fillStyle = rainbow;
  ctx.fillRect(0, 0, 256, 256);

  // Fine grating rulings
  for (let x = 0; x < 256; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? "rgba(255,255,255,0.45)" : "rgba(0,0,0,0.22)";
    ctx.fillRect(x, 0, 1.5, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Creates a detailed procedural human iris texture for the AR eye-box eyeball model. */
export function createDetailedIrisTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const cx = 128;
  const cy = 128;

  ctx.clearRect(0, 0, 256, 256);
  // Outer limbal dark ring + iris base
  const grad = ctx.createRadialGradient(cx, cy, 26, cx, cy, 124);
  grad.addColorStop(0.0, "#050507");
  grad.addColorStop(0.32, "#050507");
  grad.addColorStop(0.36, "#1e3a5f");
  grad.addColorStop(0.62, "#38bdf8");
  grad.addColorStop(0.86, "#1d4ed8");
  grad.addColorStop(1.0, "#090d16");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  // Radial iris stroma fibers
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(186, 230, 253, 0.34)" : "rgba(15, 23, 42, 0.35)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
    ctx.lineTo(cx + Math.cos(a) * 116, cy + Math.sin(a) * 116);
    ctx.stroke();
  }

  // Crisp pupil
  ctx.fillStyle = "#030305";
  ctx.beginPath();
  ctx.arc(cx, cy, 40, 0, Math.PI * 2);
  ctx.fill();

  // Subtle corneal catchlight reflection
  ctx.fillStyle = "rgba(255,255,255,0.68)";
  ctx.beginPath();
  ctx.ellipse(cx - 28, cy - 30, 12, 8, -0.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Shared unit geometries reused across all volumetric beams & photon pulses (zero GC stutter during live dragging)
const UNIT_CORE_GEO = new THREE.CylinderGeometry(0.46, 0.46, 1, 10, 1, true);
UNIT_CORE_GEO.userData.sharedGeo = true;
const UNIT_HALO_GEO = new THREE.CylinderGeometry(1.15, 1.15, 1, 12, 1, true);
UNIT_HALO_GEO.userData.sharedGeo = true;
export const UNIT_PULSE_SPHERE_GEO = new THREE.SphereGeometry(1, 10, 10);
UNIT_PULSE_SPHERE_GEO.userData.sharedGeo = true;

/**
 * Creates a soft-edged volumetric laser beam (bright core + feathered outer aura)
 * reusing cached unit cylinder geometries so live slider / 3D dragging stays locked at 60 FPS.
 */
export function createVolumetricBeam(
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius: number,
  color: THREE.Color,
  intensity = 1.0
): THREE.Group {
  const group = new THREE.Group();
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = Math.max(0.001, dir.length());
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize()
  );
  const mid = from.clone().addScaledVector(dir, 0.5);

  // 1. Saturated HDR laser core (values > 1.05 selectively trigger UnrealBloom without whitening)
  const coreCol = color.clone().multiplyScalar(1.55 * intensity);
  const core = new THREE.Mesh(
    UNIT_CORE_GEO,
    new THREE.MeshBasicMaterial({
      color: coreCol,
      transparent: true,
      opacity: Math.min(0.95, 0.86 * intensity),
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  core.position.copy(mid);
  core.quaternion.copy(quat);
  core.scale.set(radius, len, radius);

  // 2. Delicate feathered volumetric aura keeping spectral hue deeply saturated
  const halo = new THREE.Mesh(
    UNIT_HALO_GEO,
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: Math.min(0.24, 0.13 * intensity),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );
  halo.position.copy(mid);
  halo.quaternion.copy(quat);
  halo.scale.set(radius, len, radius);

  group.add(core, halo);
  return group;
}

/** Projects a 3D world point to 2D pixel coordinates inside the renderer container (returns null if behind camera). */
export function projectWorldToScreen(
  worldPos: THREE.Vector3,
  camera: THREE.Camera,
  width: number,
  height: number
): { x: number; y: number } | null {
  const v = worldPos.clone().project(camera);
  if (v.z > 1 || v.z < -1) return null;
  return {
    x: (v.x * 0.5 + 0.5) * width,
    y: (-v.y * 0.5 + 0.5) * height
  };
}

/**
 * Recursively disposes non-shared geometries and materials of every child inside a Three.js Group.
 */
export function clearThreeGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && !mesh.geometry.userData?.sharedGeo) {
        mesh.geometry.dispose();
      }
      if (mesh.material) {
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => {
            const mat = m as THREE.MeshBasicMaterial;
            if (mat.userData?.ownedMap) mat.map?.dispose();
            m.dispose();
          });
        } else {
          const mat = mesh.material as THREE.MeshBasicMaterial;
          if (mat.userData?.ownedMap) mat.map?.dispose();
          mat.dispose();
        }
      }
    });
  }
}

/** Creates a true biconvex spherical lens geometry using LatheGeometry. */
export function createBiconvexLensGeometry(radius = 0.62, maxHalfThickness = 0.14): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 20;
  // Front convex curve (from pole to rim)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = t * radius;
    const y = maxHalfThickness * Math.sqrt(Math.max(0, 1 - t * t));
    pts.push(new THREE.Vector2(r, y));
  }
  // Thin ground cylindrical rim edge
  pts.push(new THREE.Vector2(radius, -0.02));
  // Back convex curve (from rim back to pole)
  for (let i = steps; i >= 0; i--) {
    const t = i / steps;
    const r = t * radius;
    const y = -maxHalfThickness * Math.sqrt(Math.max(0, 1 - t * t));
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 40);
  // Orient optical axis along +X
  geo.rotateZ(-Math.PI / 2);
  return geo;
}

export interface CameraGoal {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

export const CAMERA_GLIDE_LERP = 0.11;
export const CAMERA_GLIDE_SNAP_EPSILON = 0.025;

/** Steps camera position and controls target toward `goal`, snapping to `null` within `snapThreshold`. */
export function stepCameraPresetGlide(
  camera: THREE.Camera,
  controls: { target: THREE.Vector3 },
  goal: CameraGoal | null,
  lerpFactor = CAMERA_GLIDE_LERP,
  snapThreshold = CAMERA_GLIDE_SNAP_EPSILON
): { active: boolean; nextGoal: CameraGoal | null } {
  if (!goal) return { active: false, nextGoal: null };
  camera.position.lerp(goal.pos, lerpFactor);
  controls.target.lerp(goal.target, lerpFactor);
  if (
    camera.position.distanceTo(goal.pos) < snapThreshold &&
    controls.target.distanceTo(goal.target) < snapThreshold
  ) {
    camera.position.copy(goal.pos);
    controls.target.copy(goal.target);
    return { active: true, nextGoal: null };
  }
  return { active: true, nextGoal: goal };
}

/** Projects a 3D anchor into clamped popover coordinates inside the viewport container. */
export function computePopoverPosition(
  worldPos: THREE.Vector3,
  camera: THREE.Camera,
  container: HTMLElement,
  canvasHeight: number,
  bottomMargin = 210,
  cardWidth = 248
): { left: number; top: number } | null {
  const w = container.clientWidth || 860;
  const pt = projectWorldToScreen(worldPos, camera, w, canvasHeight);
  if (!pt) return null;
  return {
    left: Math.max(12, Math.min(w - cardWidth - 12, pt.x - cardWidth / 2)),
    top: Math.max(54, Math.min(canvasHeight - bottomMargin, pt.y + 10))
  };
}

/** Projects 3D world anchor points to viewport pins and hides pins outside safe screen bounds. */
export function updateProjectedFloatingPins<TKey extends string>(options: {
  container: HTMLElement;
  camera: THREE.Camera;
  canvasHeight: number;
  anchors: Record<TKey, THREE.Vector3>;
  pinElements: Record<TKey, HTMLElement | null>;
  showPins: boolean;
  isPinVisible?: (key: TKey) => boolean;
}): void {
  const { container, camera, canvasHeight, anchors, pinElements, showPins, isPinVisible } = options;
  const w = container.clientWidth || 860;
  (Object.keys(anchors) as TKey[]).forEach((key) => {
    const el = pinElements[key];
    if (!el) return;
    const hidden = !showPins || (isPinVisible && !isPinVisible(key));
    const pt = hidden ? null : projectWorldToScreen(anchors[key], camera, w, canvasHeight);
    if (!pt || pt.x < 28 || pt.x > w - 28 || pt.y < 52 || pt.y > canvasHeight - 42) {
      if (typeof document !== "undefined" && document.activeElement === el) {
        const fallbackCanvas = container.querySelector<HTMLElement>(".accessible-canvas-interactive");
        if (fallbackCanvas) {
          fallbackCanvas.focus();
        } else {
          el.blur();
        }
      }
      if (!el.hidden) el.hidden = true;
      if (el instanceof HTMLButtonElement && !el.disabled) el.disabled = true;
      if (el.tabIndex !== -1) el.tabIndex = -1;
      if (el.getAttribute("aria-hidden") !== "true") el.setAttribute("aria-hidden", "true");
      if (el.style.opacity !== "0") el.style.opacity = "0";
      if (el.style.pointerEvents !== "none") el.style.pointerEvents = "none";
      return;
    }
    if (el.hidden) el.hidden = false;
    if (el instanceof HTMLButtonElement && el.disabled) el.disabled = false;
    if (el.tabIndex !== 0) el.tabIndex = 0;
    if (el.hasAttribute("aria-hidden")) el.removeAttribute("aria-hidden");
    if (el.style.opacity !== "1") el.style.opacity = "1";
    if (el.style.pointerEvents !== "auto") el.style.pointerEvents = "auto";
    el.style.left = `${pt.x.toFixed(1)}px`;
    el.style.top = `${pt.y.toFixed(1)}px`;
  });
}

/** Returns whether the user prefers reduced motion. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export interface PulseMeshItem {
  mesh: { visible: boolean };
}

/** Delegates optical pulse updates when motion is active, or hides visible pulse meshes otherwise. */
export function stepOpticalPulses<TPulse extends PulseMeshItem>(
  pulses: readonly TPulse[],
  motionEnabled: boolean,
  onAnimate: (pulses: readonly TPulse[]) => void,
  reducedMotion: boolean = prefersReducedMotion()
): boolean {
  if (motionEnabled && !reducedMotion) {
    onAnimate(pulses);
    return true;
  }
  if (pulses.some((p) => p.mesh.visible)) {
    for (const p of pulses) p.mesh.visible = false;
    return true;
  }
  return false;
}

export interface ViewportControlsLike {
  target: THREE.Vector3;
  update: () => boolean;
  dispose: () => void;
  addEventListener: (type: "start" | "change", listener: () => void) => void;
  removeEventListener: (type: "start" | "change", listener: () => void) => void;
}

export interface ViewportInputHandlers {
  onPointerDown: (ev: PointerEvent) => void;
  onPointerMove: (ev: PointerEvent) => void;
  onPointerUp: (ev: PointerEvent) => void;
  onKeyDown: (ev: KeyboardEvent) => void;
}

/** Wires OrbitControls, pointer/keyboard listeners, and ResizeObserver, returning a teardown callback. */
export function bindViewportListeners(
  options: ViewportInputHandlers & {
    container: HTMLElement;
    domElement: HTMLElement;
    studio: Pick<StudioRendererBundle, "resize">;
    canvasHeight: number;
    controls: Pick<ViewportControlsLike, "addEventListener" | "removeEventListener">;
    onControlStart: () => void;
    onControlChange: () => void;
    onResize: () => void;
  }
): () => void {
  const { container, domElement, studio, canvasHeight, controls, onControlStart, onControlChange, onResize } = options;
  const domEvents: ReadonlyArray<readonly [string, EventListener]> = [
    ["pointerdown", options.onPointerDown as EventListener],
    ["pointermove", options.onPointerMove as EventListener],
    ["pointerup", options.onPointerUp as EventListener],
    ["pointercancel", options.onPointerUp as EventListener],
    ["keydown", options.onKeyDown as EventListener]
  ];
  controls.addEventListener("start", onControlStart);
  controls.addEventListener("change", onControlChange);
  for (const [ev, fn] of domEvents) domElement.addEventListener(ev, fn);

  const resizeObserver = new ResizeObserver(() => {
    studio.resize(container.clientWidth || 860, canvasHeight);
    onResize();
  });
  resizeObserver.observe(container);

  return () => {
    resizeObserver.disconnect();
    controls.removeEventListener("start", onControlStart);
    controls.removeEventListener("change", onControlChange);
    for (const [ev, fn] of domEvents) domElement.removeEventListener(ev, fn);
  };
}

/** Mounts shared 3D viewport listeners, ResizeObserver, RAF loop, and cleanup for a studio canvas. */
export function mountStudioViewport<
  TKey extends string,
  TState extends {
    camera: THREE.Camera;
    controls: ViewportControlsLike;
    camGoal: CameraGoal | null;
    pulses: readonly PulseMeshItem[];
    needsRender: boolean;
  }
>(
  options: ViewportInputHandlers & {
    container: HTMLElement;
    studio: StudioRendererBundle;
    controls: ViewportControlsLike;
    canvasHeight: number;
    descId: string;
    getState: () => TState | null;
    getPinAnchors: (st: TState) => Record<TKey, THREE.Vector3>;
    pinElements: Record<TKey, HTMLElement | null>;
    getShowPins: () => boolean;
    isPinVisible?: (key: TKey) => boolean;
    getMotionEnabled: () => boolean;
    onAnimatePulses: (pulses: TState["pulses"]) => void;
    onStep?: (st: TState) => boolean;
    onDispose: () => void;
  }
): () => void {
  const { container, studio, controls, canvasHeight, descId, getState } = options;
  const domEl = studio.renderer.domElement;
  domEl.tabIndex = 0;
  domEl.setAttribute("role", "application");
  domEl.setAttribute("aria-describedby", descId);
  domEl.classList.add("accessible-canvas", "accessible-canvas-interactive");

  const markDirty = () => {
    const st = getState();
    if (st) st.needsRender = true;
  };
  const unbind = bindViewportListeners({
    ...options,
    domElement: domEl,
    onControlStart: () => { const st = getState(); if (st) { st.camGoal = null; st.needsRender = true; } },
    onControlChange: markDirty,
    onResize: markDirty
  });

  let rafId = 0;
  const prefersReduced = prefersReducedMotion();
  const tick = () => {
    rafId = requestAnimationFrame(tick);
    if (document.hidden) return;
    const st = getState();
    if (!st) return;

    let activeFrame = st.needsRender;
    const glide = stepCameraPresetGlide(st.camera, st.controls, st.camGoal);
    st.camGoal = glide.nextGoal;
    const stepped = options.onStep?.(st) ?? false;
    const damped = controls.update();
    if (glide.active || stepped || damped) activeFrame = true;
    if (stepOpticalPulses(st.pulses, options.getMotionEnabled(), options.onAnimatePulses, prefersReduced)) {
      activeFrame = true;
    }

    if (activeFrame) {
      st.needsRender = false;
      studio.composer.render();
      updateProjectedFloatingPins({
        container, camera: st.camera, canvasHeight,
        anchors: options.getPinAnchors(st), pinElements: options.pinElements,
        showPins: options.getShowPins(), isPinVisible: options.isPinVisible
      });
    }
  };
  tick();

  return () => {
    cancelAnimationFrame(rafId);
    unbind();
    controls.dispose();
    options.onDispose();
    studio.dispose();
  };
}