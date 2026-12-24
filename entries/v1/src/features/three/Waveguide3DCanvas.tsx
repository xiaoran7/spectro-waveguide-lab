import {
  ArrowsHorizontal,
  CubeTransparent,
  Eyeglasses,
  Flashlight,
  Stack,
  Tag
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Frac, MathEq, Var } from "../../components/FormulaMath";
import { HelpTip } from "../../components/HelpTip";
import { ScenePopoverCloseButton } from "../../components/ScenePopoverCloseButton";
import { SliderControl } from "../../components/SliderControl";
import { WAVEGUIDE_SUBSTRATES, type WaveguideChannelSpec } from "../../data/opticalCatalog";
import { wavelengthToRgb } from "../../physics/wavelengthColor";
import {
  computeWaveguideCoupling,
  type EyeBoxHudMetrics,
  type WaveguideLightPreset
} from "../../physics/waveguide";
import type { WaveguideConfig } from "../../physics/types";
import {
  UNIT_PULSE_SPHERE_GEO,
  clearThreeGroup,
  createDetailedIrisTexture,
  createHolographicGratingTexture,
  createStudioRenderer,
  createVolumetricBeam,
  projectWorldToScreen,
  type StudioRendererBundle
} from "./threeStudio";

interface Waveguide3DCanvasProps {
  wgConfig: WaveguideConfig;
  channels: WaveguideChannelSpec[];
  enableDispersion: boolean;
  motionEnabled: boolean;
  hudMetrics: EyeBoxHudMetrics;
  lightPreset: WaveguideLightPreset;
  onWgConfigChange: (next: WaveguideConfig | ((prev: WaveguideConfig) => WaveguideConfig)) => void;
  onLightPresetChange: (next: WaveguideLightPreset) => void;
  onStatusChange?: (message: string) => void;
}

type WgCamPreset = "glasses" | "section" | "incoupler" | "eye";
type WgPartId = "projector" | "lens" | "hud";

const WG_PART_ORDER: WgPartId[] = ["projector", "lens", "hud"];
const WG_PART_LABELS: Record<WgPartId, string> = {
  projector: "Micro-LED 微光机",
  lens: "衍射光波导镜片",
  hud: "悬浮虚像 HUD"
};

const WG_CAMERAS: Record<
  WgCamPreset,
  { pos: [number, number, number]; target: [number, number, number]; label: string }
> = {
  glasses: { pos: [6.2, 3.0, 6.6], target: [1.0, 0.0, 0.2], label: "AR 眼镜全景" },
  section: { pos: [1.8, 9.2, 2.2], target: [1.8, 0.0, 0.1], label: "俯视全内反射" },
  incoupler: { pos: [5.4, 1.5, 3.6], target: [3.4, 0.05, 0.1], label: "微光机与耦入特写" },
  eye: { pos: [1.6, 0.8, -5.8], target: [1.6, 0.0, 1.8], label: "人眼看虚像视角" }
};

function makeLensContour(cx: number, cy: number, halfW: number, halfH: number, r = 0.36): THREE.Path {
  const p = new THREE.Path();
  p.moveTo(cx - halfW + r, cy + halfH);
  p.lineTo(cx + halfW - r, cy + halfH);
  p.quadraticCurveTo(cx + halfW, cy + halfH, cx + halfW, cy + halfH - r);
  p.lineTo(cx + halfW - 0.08, cy - halfH + r * 1.3);
  p.quadraticCurveTo(cx + halfW - 0.14, cy - halfH, cx + halfW - r * 1.4, cy - halfH);
  p.lineTo(cx - halfW + r * 1.4, cy - halfH);
  p.quadraticCurveTo(cx - halfW + 0.14, cy - halfH, cx - halfW + 0.08, cy - halfH + r * 1.3);
  p.lineTo(cx - halfW, cy + halfH - r);
  p.quadraticCurveTo(cx - halfW, cy + halfH, cx - halfW + r, cy + halfH);
  return p;
}

function createGlassesFrameGeometry(): THREE.ExtrudeGeometry {
  const outer = new THREE.Shape();
  outer.moveTo(-4.35, 1.24);
  outer.quadraticCurveTo(-2.3, 1.36, -0.55, 1.12);
  outer.quadraticCurveTo(0, 1.0, 0.55, 1.12);
  outer.quadraticCurveTo(2.3, 1.36, 4.35, 1.24);
  outer.quadraticCurveTo(4.62, 1.2, 4.58, 0.82);
  outer.lineTo(4.32, -0.82);
  outer.quadraticCurveTo(4.15, -1.26, 3.5, -1.28);
  outer.lineTo(1.22, -1.24);
  outer.quadraticCurveTo(0.68, -1.2, 0.52, -0.54);
  outer.quadraticCurveTo(0.32, 0.42, 0, 0.44);
  outer.quadraticCurveTo(-0.32, 0.42, -0.52, -0.54);
  outer.quadraticCurveTo(-0.68, -1.2, -1.22, -1.24);
  outer.lineTo(-3.5, -1.28);
  outer.quadraticCurveTo(-4.15, -1.26, -4.32, -0.82);
  outer.lineTo(-4.58, 0.82);
  outer.quadraticCurveTo(-4.62, 1.2, -4.35, 1.24);

  outer.holes.push(makeLensContour(-2.48, 0.02, 1.72, 1.02, 0.36));
  outer.holes.push(makeLensContour(2.48, 0.02, 1.72, 1.02, 0.36));

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.045,
    bevelSegments: 4,
    curveSegments: 24
  });
  geo.translate(0, 0, -0.12);
  return geo;
}

function paintFloatingHudTexture(
  canvas: HTMLCanvasElement,
  metrics: EyeBoxHudMetrics,
  multiLayerMode: boolean,
  lightPreset: WaveguideLightPreset
): void {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  const degToPx = (w - 40) / 80;
  const drawChannel = (color: string, dxPx: number, blurPx: number) => {
    ctx.save();
    ctx.translate(dxPx, 0);
    if (blurPx > 0.4 && "filter" in ctx) {
      ctx.filter = `blur(${Math.min(6, blurPx).toFixed(2)}px)`;
    }
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const cx = w / 2;
    const cy = h / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 46, -Math.PI * 0.78, Math.PI * 0.78);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx, cy + 22);
    ctx.lineTo(cx, cy - 12);
    ctx.lineTo(cx + 18, cy - 12);
    ctx.moveTo(cx + 9, cy - 21);
    ctx.lineTo(cx + 19, cy - 12);
    ctx.lineTo(cx + 9, cy - 3);
    ctx.stroke();

    ctx.strokeRect(cx - 215, cy - 42, 134, 72);
    ctx.font = '600 22px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText("120 m", cx - 200, cy - 8);
    ctx.font = '500 14px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.fillText("前方右转", cx - 200, cy + 16);

    ctx.strokeRect(cx + 82, cy - 42, 134, 72);
    ctx.font = '600 22px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.fillText("24 km/h", cx + 96, cy - 8);
    ctx.font = '500 14px Inter, "HarmonyOS Sans SC", sans-serif';
    ctx.fillText(multiLayerMode ? "三层全彩波导" : "单层波导", cx + 96, cy + 16);
    ctx.restore();
  };

  const blurPx = metrics.linewidthBlurDeg * degToPx * 0.24;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const specs: Array<{ vp: [number, number] | null; col: string; dx: number }> = [
    { vp: metrics.channelViewports.red, col: "rgba(255, 72, 72, 0.94)", dx: metrics.redShiftDeg * degToPx },
    { vp: metrics.channelViewports.green, col: "rgba(68, 255, 118, 0.94)", dx: 0 },
    { vp: metrics.channelViewports.blue, col: "rgba(72, 148, 255, 0.94)", dx: metrics.blueShiftDeg * degToPx }
  ];
  for (const s of specs) {
    if (!s.vp) continue;
    const x0 = 20 + s.vp[0] * (w - 40);
    const x1 = 20 + s.vp[1] * (w - 40);
    if (x1 <= x0 + 2) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, 10, x1 - x0, h - 20);
    ctx.clip();
    drawChannel(s.col, s.dx, blurPx);
    ctx.restore();
  }
  ctx.restore();

  if (metrics.rainbowGlareFactor > 0.16 && lightPreset !== "rgb-laser") {
    const a = Math.min(0.28, metrics.rainbowGlareFactor * 0.28);
    const rb = ctx.createLinearGradient(0, 0, w, h);
    rb.addColorStop(0.15, `rgba(99,102,241,${a})`);
    rb.addColorStop(0.5, `rgba(34,197,94,${a})`);
    rb.addColorStop(0.85, `rgba(239,68,68,${a})`);
    ctx.fillStyle = rb;
    ctx.fillRect(0, 0, w, h);
  }
}

export function Waveguide3DCanvas({
  wgConfig,
  channels,
  enableDispersion,
  motionEnabled,
  hudMetrics,
  lightPreset,
  onWgConfigChange,
  onLightPresetChange,
  onStatusChange
}: Waveguide3DCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const descId = useId();
  const [camPreset, setCamPreset] = useState<WgCamPreset>("glasses");
  const [explodedView, setExplodedView] = useState<boolean>(false);
  const [showVirtualHud, setShowVirtualHud] = useState<boolean>(true);
  const [showPins, setShowPins] = useState<boolean>(true);
  const [activePart, setActivePart] = useState<WgPartId | null>(null);
  const [kbPart, setKbPart] = useState<WgPartId>("projector");
  const [popoverPos, setPopoverPos] = useState<{ left: number; top: number }>({ left: 24, top: 64 });
  const [dragAngleMsg, setDragAngleMsg] = useState<string | null>(null);
  const [hoverCursor, setHoverCursor] = useState<"grab" | "ew-resize" | "pointer">("grab");
  const [webglError, setWebglError] = useState<string | null>(null);

  const pinRefs = useRef<Record<WgPartId, HTMLButtonElement | null>>({
    projector: null,
    lens: null,
    hud: null
  });

  const wgConfigRef = useRef(wgConfig);
  wgConfigRef.current = wgConfig;
  const onWgChangeRef = useRef(onWgConfigChange);
  onWgChangeRef.current = onWgConfigChange;
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;
  const kbPartRef = useRef<WgPartId>(kbPart);
  kbPartRef.current = kbPart;
  const motionRef = useRef(motionEnabled);
  motionRef.current = motionEnabled;
  const showPinsRef = useRef(showPins);
  showPinsRef.current = showPins;
  const showHudRef = useRef(showVirtualHud);
  showHudRef.current = showVirtualHud;

  const stateRef = useRef<{
    studio: StudioRendererBundle;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    waveguideGroup: THREE.Group;
    rayGroup: THREE.Group;
    pulseGroup: THREE.Group;
    projectorGroup: THREE.Group;
    hudGroup: THREE.Group;
    hudCanvas: HTMLCanvasElement;
    hudTexture: THREE.CanvasTexture;
    pulses: Array<{ mesh: THREE.Mesh; points: THREE.Vector3[]; offset: number }>;
    srgTex: THREE.CanvasTexture;
    layerNodes: Array<{ group: THREE.Group; layerIdx: number; baseSpread: number }>;
    inPatch: THREE.Mesh | null;
    outPatch: THREE.Mesh | null;
    layerDepth: number;
    explodeAnim: number;
    explodeTarget: number;
    camGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null;
    needsRender: boolean;
    projAnchor: THREE.Vector3;
  } | null>(null);

  const openPopoverNearPart = (part: WgPartId) => {
    const st = stateRef.current;
    const container = hostRef.current;
    if (!st || !container) {
      setActivePart(part);
      return;
    }
    const w = container.clientWidth || 860;
    const h = 440;
    const anchors: Record<WgPartId, THREE.Vector3> = {
      projector: st.projAnchor.clone().add(new THREE.Vector3(0, 0.45, 0)),
      lens: new THREE.Vector3(2.48, 1.35, 0),
      hud: new THREE.Vector3(1.75, 0.92, 3.65)
    };
    const pt = projectWorldToScreen(anchors[part], st.camera, w, h);
    if (pt) {
      const cardW = 248;
      const left = Math.max(12, Math.min(w - cardW - 12, pt.x - cardW / 2));
      const top = Math.max(54, Math.min(h - 215, pt.y + 10));
      setPopoverPos({ left, top });
    }
    setActivePart((cur) => (cur === part ? null : part));
  };

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const canvasH = 440;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#09090c");

    const camera = new THREE.PerspectiveCamera(
      37,
      (container.clientWidth || 860) / canvasH,
      0.1,
      65
    );
    camera.position.set(...WG_CAMERAS.glasses.pos);

    let studio: StudioRendererBundle;
    try {
      studio = createStudioRenderer(container, scene, camera, canvasH, 0.28);
    } catch {
      setWebglError("当前浏览器未启用 WebGL，可切换 2D 剖面视图继续使用。");
      return;
    }

    const controls = new OrbitControls(camera, studio.renderer.domElement);
    controls.target.set(...WG_CAMERAS.glasses.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.minDistance = 2.6;
    controls.maxDistance = 18;

    const key = new THREE.DirectionalLight("#ffffff", 0.9);
    key.position.set(6, 9, 8);
    scene.add(key);
    const rim = new THREE.DirectionalLight("#94a3b8", 0.42);
    rim.position.set(-7, 5, -7);
    scene.add(rim);

    const grid = new THREE.GridHelper(18, 28, "#27272a", "#141418");
    grid.position.y = -2.2;
    scene.add(grid);

    const frameMat = new THREE.MeshStandardMaterial({
      color: "#22242a",
      metalness: 0.65,
      roughness: 0.38
    });
    const hingeMat = new THREE.MeshStandardMaterial({
      color: "#94a3b8",
      metalness: 0.82,
      roughness: 0.34
    });
    const nosePadMat = new THREE.MeshPhysicalMaterial({
      color: "#e4e4e7",
      transparent: true,
      opacity: 0.45,
      roughness: 0.2
    });

    const frontFrame = new THREE.Mesh(createGlassesFrameGeometry(), frameMat);
    scene.add(frontFrame);

    const makeTempleArm = (side: -1 | 1) => {
      const g = new THREE.Group();
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.34), hingeMat);
      hinge.position.set(side * 4.5, 0.76, -0.18);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 4.52, 0.76, -0.25),
        new THREE.Vector3(side * 4.62, 0.72, -2.1),
        new THREE.Vector3(side * 4.52, 0.62, -4.3),
        new THREE.Vector3(side * 4.38, 0.16, -5.2),
        new THREE.Vector3(side * 4.25, -0.45, -5.45)
      ]);
      const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.125, 12, false), frameMat);
      g.add(hinge, arm);
      return g;
    };
    scene.add(makeTempleArm(-1), makeTempleArm(1));

    for (const side of [-1, 1]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 14), nosePadMat);
      pad.scale.set(0.55, 1.35, 0.7);
      pad.position.set(side * 0.48, 0.08, -0.26);
      scene.add(pad);
    }

    const leftShape = new THREE.Shape(makeLensContour(-2.48, 0.02, 1.68, 0.98, 0.34).getPoints(28));
    const leftLens = new THREE.Mesh(
      new THREE.ExtrudeGeometry(leftShape, { depth: 0.08, bevelEnabled: false }),
      new THREE.MeshPhysicalMaterial({
        color: "#94a3b8",
        transparent: true,
        opacity: 0.12,
        roughness: 0.08,
        ior: 1.52,
        reflectivity: 0.35,
        clearcoat: 0.35,
        envMapIntensity: 0.35,
        depthWrite: false
      })
    );
    leftLens.position.z = -0.04;
    scene.add(leftLens);

    // Compact brushed-titanium Micro-LED Light Engine Projector (draggable in 3D to tilt theta_i!)
    const projectorGroup = new THREE.Group();
    const projBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.24, 0.46),
      new THREE.MeshStandardMaterial({ color: "#4b505c", metalness: 0.78, roughness: 0.34 })
    );
    const projTrim = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.14), hingeMat);
    projTrim.position.z = 0.06;
    const projCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 24), hingeMat);
    projCollar.rotation.x = Math.PI / 2;
    projCollar.position.z = 0.3;
    const projEmitter = new THREE.Mesh(
      new THREE.CircleGeometry(0.09, 20),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.7) })
    );
    projEmitter.position.z = 0.4;
    projectorGroup.add(projBody, projTrim, projCollar, projEmitter);
    projectorGroup.traverse((o) => {
      o.userData.wgPart = "projector";
    });
    scene.add(projectorGroup);

    // High-detail 3D Human Eyeball
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(2.05, 0.02, -2.15);
    const sclera = new THREE.Mesh(
      new THREE.SphereGeometry(0.7, 32, 32),
      new THREE.MeshPhysicalMaterial({
        color: "#e2e8f0",
        transparent: true,
        opacity: 0.26,
        roughness: 0.1,
        clearcoat: 0.65
      })
    );
    const irisTex = createDetailedIrisTexture();
    const irisDisk = new THREE.Mesh(
      new THREE.CircleGeometry(0.32, 32),
      new THREE.MeshBasicMaterial({ map: irisTex, transparent: true, side: THREE.DoubleSide })
    );
    irisDisk.position.z = 0.695;
    eyeGroup.add(sclera, irisDisk);
    scene.add(eyeGroup);

    // Floating 3D Virtual AR Hologram Screen
    const hudGroup = new THREE.Group();
    const hudCanvas = document.createElement("canvas");
    hudCanvas.width = 512;
    hudCanvas.height = 220;
    const hudTexture = new THREE.CanvasTexture(hudCanvas);
    hudTexture.colorSpace = THREE.SRGBColorSpace;

    const hudPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.38),
      new THREE.MeshBasicMaterial({
        map: hudTexture,
        transparent: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    hudPlane.position.set(1.75, 0.04, 3.65);
    hudPlane.userData.wgPart = "hud";
    hudGroup.add(hudPlane);

    const eyeOrigin = new THREE.Vector3(2.05, 0.02, -1.46);
    const corners = [
      new THREE.Vector3(1.75 - 1.6, 0.04 + 0.69, 3.65),
      new THREE.Vector3(1.75 + 1.6, 0.04 + 0.69, 3.65),
      new THREE.Vector3(1.75 + 1.6, 0.04 - 0.69, 3.65),
      new THREE.Vector3(1.75 - 1.6, 0.04 - 0.69, 3.65)
    ];
    const frustumPts: THREE.Vector3[] = [];
    for (const c of corners) frustumPts.push(eyeOrigin, c);
    hudGroup.add(
      new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(frustumPts),
        new THREE.LineBasicMaterial({ color: "#71717a", transparent: true, opacity: 0.28 })
      )
    );
    scene.add(hudGroup);

    const waveguideGroup = new THREE.Group();
    const rayGroup = new THREE.Group();
    const pulseGroup = new THREE.Group();
    scene.add(waveguideGroup, rayGroup, pulseGroup);

    const srgTex = createHolographicGratingTexture();

    stateRef.current = {
      studio,
      scene,
      camera,
      controls,
      waveguideGroup,
      rayGroup,
      pulseGroup,
      projectorGroup,
      hudGroup,
      hudCanvas,
      hudTexture,
      pulses: [],
      srgTex,
      layerNodes: [],
      inPatch: null,
      outPatch: null,
      layerDepth: 0.25,
      explodeAnim: 0,
      explodeTarget: 0,
      camGoal: null,
      needsRender: true,
      projAnchor: new THREE.Vector3(3.72, 0.02, 1.4)
    };

    const onControlStart = () => {
      if (stateRef.current) {
        stateRef.current.camGoal = null;
        stateRef.current.needsRender = true;
      }
    };
    const onControlChange = () => {
      if (stateRef.current) stateRef.current.needsRender = true;
    };
    controls.addEventListener("start", onControlStart);
    controls.addEventListener("change", onControlChange);

    // Direct 3D Raycasting on Micro-LED Projector (drag horizontal to tilt theta_i) & Lens/HUD click
    const domEl = studio.renderer.domElement;
    domEl.tabIndex = 0;
    domEl.setAttribute("role", "application");
    domEl.setAttribute("aria-describedby", descId);
    domEl.classList.add("accessible-canvas", "accessible-canvas-interactive");
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let dragPart: WgPartId | null = null;
    let downPt = { x: 0, y: 0 };
    let didDrag = false;
    let startAngleDeg = 0;

    const getHitPart = (ev: PointerEvent): WgPartId | null => {
      const rect = domEl.getBoundingClientRect();
      ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const targets: THREE.Object3D[] = [projectorGroup, waveguideGroup];
      if (showHudRef.current) targets.push(hudPlane);
      const hits = raycaster.intersectObjects(targets, true);
      for (const h of hits) {
        const p = h.object.userData?.wgPart as WgPartId | undefined;
        if (p) return p;
      }
      return null;
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      const hit = getHitPart(ev);
      if (!hit) return;
      downPt = { x: ev.clientX, y: ev.clientY };
      didDrag = false;
      dragPart = hit;
      if (hit === "projector") {
        controls.enabled = false;
        domEl.setPointerCapture(ev.pointerId);
        startAngleDeg = wgConfigRef.current.incidentAngleDeg;
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (dragPart === "projector") {
        const dx = ev.clientX - downPt.x;
        if (Math.abs(dx) > 4) didDrag = true;
        if (!didDrag) return;
        const nextDeg = Math.max(-35, Math.min(35, Math.round(startAngleDeg + dx * 0.22)));
        setDragAngleMsg(`旋转微光机入射角 θᵢ = ${nextDeg > 0 ? `+${nextDeg}` : nextDeg}°`);
        if (nextDeg !== wgConfigRef.current.incidentAngleDeg) {
          onWgChangeRef.current((prev) => ({ ...prev, incidentAngleDeg: nextDeg }));
        }
        return;
      }
      const hit = getHitPart(ev);
      if (hit === "projector") setHoverCursor("ew-resize");
      else if (hit === "lens" || hit === "hud") setHoverCursor("pointer");
      else setHoverCursor("grab");
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (!dragPart) return;
      const released = dragPart;
      dragPart = null;
      controls.enabled = true;
      if (domEl.hasPointerCapture(ev.pointerId)) {
        domEl.releasePointerCapture(ev.pointerId);
      }
      setDragAngleMsg(null);
      const dist = Math.hypot(ev.clientX - downPt.x, ev.clientY - downPt.y);
      if (!didDrag && dist < 6) {
        openPopoverNearPart(released);
      }
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      const part = kbPartRef.current;

      if (ev.key === "[" || ev.key === "]") {
        ev.preventDefault();
        const curIdx = WG_PART_ORDER.indexOf(part);
        const nextPart =
          WG_PART_ORDER[(curIdx + (ev.key === "]" ? 1 : -1) + WG_PART_ORDER.length) % WG_PART_ORDER.length];
        kbPartRef.current = nextPart;
        setKbPart(nextPart);
        const msg = `3D AR 眼镜已选中${WG_PART_LABELS[nextPart]}，按方向键调节参数，按 Enter 打开调节浮窗`;
        setDragAngleMsg(`键盘焦点：${WG_PART_LABELS[nextPart]}`);
        onStatusChangeRef.current?.(msg);
        return;
      }

      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        openPopoverNearPart(part);
        onStatusChangeRef.current?.(`已打开${WG_PART_LABELS[part]}参数浮窗`);
        return;
      }

      if (ev.key === "Escape") {
        setActivePart(null);
        setDragAngleMsg(null);
        onStatusChangeRef.current?.("已关闭 3D AR 波导浮窗");
        return;
      }

      const isInc = ev.key === "ArrowRight" || ev.key === "ArrowUp" || ev.key === "PageUp";
      const isDec = ev.key === "ArrowLeft" || ev.key === "ArrowDown" || ev.key === "PageDown";
      if (!isInc && !isDec) return;

      ev.preventDefault();
      const dir = isInc ? 1 : -1;
      const isCoarse = ev.shiftKey || ev.key === "PageUp" || ev.key === "PageDown";

      if (part === "projector") {
        const step = isCoarse ? 5 : 1;
        const nextDeg = Math.max(-35, Math.min(35, wgConfigRef.current.incidentAngleDeg + dir * step));
        if (nextDeg !== wgConfigRef.current.incidentAngleDeg) {
          onWgChangeRef.current((prev) => ({ ...prev, incidentAngleDeg: nextDeg }));
        }
        const msg = `3D 微光机入射角 θᵢ = ${nextDeg > 0 ? `+${nextDeg}` : nextDeg}°`;
        setDragAngleMsg(msg);
        onStatusChangeRef.current?.(msg);
      } else if (part === "lens") {
        const step = isCoarse ? 20 : 5;
        const nextPeriod = Math.max(350, Math.min(520, wgConfigRef.current.gratingPeriodNm + dir * step));
        if (nextPeriod !== wgConfigRef.current.gratingPeriodNm) {
          onWgChangeRef.current((prev) => ({ ...prev, gratingPeriodNm: nextPeriod }));
        }
        const msg = `3D 波导光栅周期 d = ${nextPeriod} nm`;
        setDragAngleMsg(msg);
        onStatusChangeRef.current?.(msg);
      } else if (part === "hud") {
        const nextShow = !showHudRef.current;
        setShowVirtualHud(nextShow);
        const msg = nextShow ? "已开启 3D 悬浮虚像 HUD" : "已隐藏 3D 悬浮虚像 HUD";
        setDragAngleMsg(msg);
        onStatusChangeRef.current?.(msg);
      }
    };

    domEl.addEventListener("pointerdown", onPointerDown);
    domEl.addEventListener("pointermove", onPointerMove);
    domEl.addEventListener("pointerup", onPointerUp);
    domEl.addEventListener("pointercancel", onPointerUp);
    domEl.addEventListener("keydown", onKeyDown);

    const resizeObserver = new ResizeObserver(() => {
      studio.resize(container.clientWidth || 860, canvasH);
      if (stateRef.current) stateRef.current.needsRender = true;
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let phase = 0;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const updateFloatingPins = (st: NonNullable<typeof stateRef.current>) => {
      const w = container.clientWidth || 860;
      const anchors: Record<WgPartId, THREE.Vector3> = {
        projector: st.projAnchor.clone().add(new THREE.Vector3(0, 0.42, 0)),
        lens: new THREE.Vector3(2.48, 1.32, 0),
        hud: new THREE.Vector3(1.75, 0.92, 3.65)
      };
      (Object.keys(anchors) as WgPartId[]).forEach((key) => {
        const el = pinRefs.current[key];
        if (!el) return;
        if (!showPinsRef.current || (key === "hud" && !showHudRef.current)) {
          el.style.opacity = "0";
          el.style.pointerEvents = "none";
          return;
        }
        const pt = projectWorldToScreen(anchors[key], st.camera, w, canvasH);
        if (!pt || pt.x < 28 || pt.x > w - 28 || pt.y < 52 || pt.y > canvasH - 42) {
          el.style.opacity = "0";
          el.style.pointerEvents = "none";
          return;
        }
        el.style.opacity = "1";
        el.style.pointerEvents = "auto";
        el.style.left = `${pt.x.toFixed(1)}px`;
        el.style.top = `${pt.y.toFixed(1)}px`;
      });
    };

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      if (document.hidden) return;
      const st = stateRef.current;
      if (!st) return;

      let activeFrame = st.needsRender;

      // Smooth spring camera preset glide
      if (st.camGoal) {
        st.camera.position.lerp(st.camGoal.pos, 0.11);
        st.controls.target.lerp(st.camGoal.target, 0.11);
        activeFrame = true;
        if (
          st.camera.position.distanceTo(st.camGoal.pos) < 0.025 &&
          st.controls.target.distanceTo(st.camGoal.target) < 0.025
        ) {
          st.camera.position.copy(st.camGoal.pos);
          st.controls.target.copy(st.camGoal.target);
          st.camGoal = null;
        }
      }

      // Smooth spring animation for 3-Layer Exploded View Z separation!
      if (Math.abs(st.explodeAnim - st.explodeTarget) > 0.002) {
        st.explodeAnim += (st.explodeTarget - st.explodeAnim) * 0.14;
        if (Math.abs(st.explodeAnim - st.explodeTarget) <= 0.002) {
          st.explodeAnim = st.explodeTarget;
        }
        const curGap = 0.035 + st.explodeAnim * (0.52 - 0.035);
        for (const node of st.layerNodes) {
          node.group.position.z = (node.layerIdx - 1) * (st.layerDepth + curGap);
        }
        const halfSpread = st.layerNodes.length === 3 ? st.layerDepth + curGap : 0;
        if (st.inPatch) st.inPatch.position.z = halfSpread + st.layerDepth / 2 + 0.012;
        if (st.outPatch) st.outPatch.position.z = -halfSpread - st.layerDepth / 2 - 0.012;
        activeFrame = true;
      }

      const damped = controls.update();
      if (damped) activeFrame = true;

      if (motionRef.current && !prefersReduced) {
        phase = (phase + 0.005) % 1;
        for (const p of st.pulses) {
          if (p.points.length < 2) continue;
          const total = p.points.length - 1;
          const u = ((phase + p.offset) % 1) * total;
          const idx = Math.min(total - 1, Math.floor(u));
          const frac = u - idx;
          p.mesh.position.lerpVectors(p.points[idx], p.points[idx + 1], frac);
          p.mesh.visible = true;
        }
        activeFrame = true;
      } else if (st.pulses.some((p) => p.mesh.visible)) {
        for (const p of st.pulses) p.mesh.visible = false;
        activeFrame = true;
      }

      if (activeFrame) {
        st.needsRender = false;
        studio.composer.render();
        updateFloatingPins(st);
      }
    };
    tick();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("change", onControlChange);
      domEl.removeEventListener("pointerdown", onPointerDown);
      domEl.removeEventListener("pointermove", onPointerMove);
      domEl.removeEventListener("pointerup", onPointerUp);
      domEl.removeEventListener("pointercancel", onPointerUp);
      domEl.removeEventListener("keydown", onKeyDown);
      controls.dispose();
      irisTex.dispose();
      srgTex.dispose();
      hudTexture.dispose();
      studio.dispose();
      stateRef.current = null;
    };
  }, []);

  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;
    const c = WG_CAMERAS[camPreset];
    st.camGoal = {
      pos: new THREE.Vector3(...c.pos),
      target: new THREE.Vector3(...c.target)
    };
    st.needsRender = true;
  }, [camPreset]);

  // Smooth spring target for exploded view
  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;
    st.explodeTarget = wgConfig.multiLayerMode && explodedView ? 1 : 0;
    st.needsRender = true;
  }, [explodedView, wgConfig.multiLayerMode]);

  useEffect(() => {
    if (stateRef.current) stateRef.current.needsRender = true;
  }, [showPins]);

  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;
    st.hudGroup.visible = showVirtualHud;
    if (showVirtualHud) {
      paintFloatingHudTexture(st.hudCanvas, hudMetrics, wgConfig.multiLayerMode, lightPreset);
      st.hudTexture.needsUpdate = true;
    }
    st.needsRender = true;
  }, [hudMetrics, wgConfig.multiLayerMode, lightPreset, showVirtualHud]);

  // Rebuild waveguide layers & TIR beams (each multi-layer slab + its own TIR beams sit inside its layerGroup so exploded spring glides glass + rays together!)
  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;

    clearThreeGroup(st.waveguideGroup);
    clearThreeGroup(st.rayGroup);
    clearThreeGroup(st.pulseGroup);
    st.pulses = [];
    st.layerNodes = [];

    const rightShape = new THREE.Shape(makeLensContour(2.48, 0.02, 1.68, 0.98, 0.34).getPoints(28));
    const totalDepth = 0.28 + wgConfig.substrateThicknessMm * 0.34;
    const layerDepth = wgConfig.multiLayerMode ? Math.max(0.12, totalDepth / 3) : totalDepth;
    st.layerDepth = layerDepth;

    const curGap = 0.035 + st.explodeAnim * (0.52 - 0.035);
    const layerCount = wgConfig.multiLayerMode ? 3 : 1;

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: "#94a3b8",
      transparent: true,
      opacity: wgConfig.multiLayerMode ? 0.095 : 0.14,
      roughness: 0.08,
      metalness: 0.0,
      ior: wgConfig.substrateRefractiveIndex,
      reflectivity: 0.35,
      clearcoat: 0.32,
      envMapIntensity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    const layerGroups: THREE.Group[] = [];
    for (let lIdx = 0; lIdx < layerCount; lIdx++) {
      const lGroup = new THREE.Group();
      lGroup.position.z = wgConfig.multiLayerMode ? (lIdx - 1) * (layerDepth + curGap) : 0;

      const geo = new THREE.ExtrudeGeometry(rightShape, { depth: layerDepth, bevelEnabled: false });
      geo.translate(0, 0, -layerDepth / 2);
      const plate = new THREE.Mesh(geo, glassMat.clone());
      plate.userData.wgPart = "lens";
      lGroup.add(plate);

      const edgeColor = wgConfig.multiLayerMode
        ? lIdx === 0
          ? "#60a5fa"
          : lIdx === 1
            ? "#4ade80"
            : "#f87171"
        : "#e4e4e7";
      lGroup.add(
        new THREE.LineSegments(
          new THREE.EdgesGeometry(geo, 22),
          new THREE.LineBasicMaterial({
            color: edgeColor,
            transparent: true,
            opacity: wgConfig.multiLayerMode ? 0.78 : 0.45
          })
        )
      );

      st.waveguideGroup.add(lGroup);
      layerGroups.push(lGroup);
      if (wgConfig.multiLayerMode) {
        st.layerNodes.push({ group: lGroup, layerIdx: lIdx, baseSpread: layerDepth + curGap });
      }
    }

    const halfSpread = wgConfig.multiLayerMode ? layerDepth + curGap : 0;
    const frontFaceZ = halfSpread + layerDepth / 2;
    const backFaceZ = -halfSpread - layerDepth / 2;

    const inPatch = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.78),
      new THREE.MeshBasicMaterial({ map: st.srgTex, transparent: true, side: THREE.DoubleSide })
    );
    inPatch.position.set(3.72, 0.02, frontFaceZ + 0.012);
    inPatch.userData.wgPart = "lens";
    const outPatch = new THREE.Mesh(
      new THREE.PlaneGeometry(1.58, 1.05),
      new THREE.MeshBasicMaterial({ map: st.srgTex, transparent: true, side: THREE.DoubleSide })
    );
    outPatch.position.set(2.05, 0.02, backFaceZ - 0.012);
    outPatch.userData.wgPart = "lens";
    st.inPatch = inPatch;
    st.outPatch = outPatch;
    st.waveguideGroup.add(inPatch, outPatch);

    // Orient right-temple Micro-LED projector toward in-coupler
    const inX = 3.72;
    const incRad = (wgConfig.incidentAngleDeg * Math.PI) / 180;
    const projDist = 1.15;
    const projPos = new THREE.Vector3(
      inX + projDist * Math.sin(incRad),
      0.02,
      frontFaceZ + projDist * Math.cos(incRad)
    );
    st.projAnchor.copy(projPos);
    st.projectorGroup.position.copy(projPos);
    st.projectorGroup.lookAt(inX, 0.02, frontFaceZ);

    const inHit = new THREE.Vector3(inX, 0.02, frontFaceZ);
    st.rayGroup.add(createVolumetricBeam(projPos, inHit, 0.036, new THREE.Color("#ffffff"), 0.88));

    const propSpanX = 2.48;
    const epeMaxX = 2.85;

    channels.forEach((ch, chIdx) => {
      const coupling = computeWaveguideCoupling(ch.wavelengthNm, wgConfig, enableDispersion);
      if (coupling.status === "evanescent" || coupling.rayPoints.length < 2) return;

      const rgb = wavelengthToRgb(ch.wavelengthNm, 1);
      const col = new THREE.Color(rgb.r / 255, rgb.g / 255, rgb.b / 255);
      const targetLayerGroup = wgConfig.multiLayerMode ? layerGroups[chIdx] : layerGroups[0];
      const halfZ = layerDepth / 2;
      const rayY = 0.02 + (chIdx - 1) * (explodedView ? 0.14 : 0.11);

      // Build rays in layer-local coordinates so spring-exploding moves glass + TIR rays smoothly in lockstep!
      const ptsLocal = coupling.rayPoints.map((pt) => {
        const x3 = inX - (pt.xMm / wgConfig.propagationLengthMm) * propSpanX;
        const normDepth = pt.yMm / Math.max(0.01, wgConfig.substrateThicknessMm);
        const z3 = halfZ - normDepth * (2 * halfZ);
        return new THREE.Vector3(x3, rayY, z3);
      });

      for (let i = 0; i < ptsLocal.length - 1; i++) {
        targetLayerGroup.add(
          createVolumetricBeam(ptsLocal[i], ptsLocal[i + 1], 0.026, col, coupling.trappedByTir ? 1.0 : 0.35)
        );
      }

      if (!coupling.trappedByTir) {
        const last = ptsLocal[ptsLocal.length - 1];
        targetLayerGroup.add(
          createVolumetricBeam(last, last.clone().add(new THREE.Vector3(-0.35, 0, -1.1)), 0.022, col, 0.32)
        );
      } else {
        const dot = new THREE.Mesh(
          UNIT_PULSE_SPHERE_GEO,
          new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.6) })
        );
        dot.scale.set(0.044, 0.044, 0.044);
        targetLayerGroup.add(dot);
        st.pulses.push({ mesh: dot, points: ptsLocal, offset: chIdx * 0.22 });

        const backHits = ptsLocal.filter((p) => p.x <= epeMaxX && p.z <= -halfZ + 0.05);
        const emitters = backHits.length > 0 ? backHits : [ptsLocal[ptsLocal.length - 1]];
        emitters.forEach((origin, eIdx) => {
          const exitTarget = new THREE.Vector3(
            origin.x - 1.38 * Math.sin(incRad),
            rayY * 0.45,
            -halfZ - 1.38 * Math.cos(incRad)
          );
          targetLayerGroup.add(
            createVolumetricBeam(origin, exitTarget, 0.024, col, Math.max(0.45, 0.92 - eIdx * 0.14))
          );
        });
      }
    });

    st.needsRender = true;
  }, [wgConfig, channels, enableDispersion, explodedView]);

  const canvasLabel = `3D AR 衍射光波导眼镜（入射角 θᵢ = ${wgConfig.incidentAngleDeg}°，折射率 n₂ = ${wgConfig.substrateRefractiveIndex.toFixed(2)}，周期 d = ${wgConfig.gratingPeriodNm} nm，公共视场角 ${hudMetrics.commonFovDeg.toFixed(1)}°）`;
  const canvasDesc = `${canvasLabel}。当前键盘选中部件：${WG_PART_LABELS[kbPart]}。按左右方括号 [ 或 ] 切换微光机、波导镜片与 HUD，按方向键调节入射角或周期，按 Enter 或 Space 打开参数浮窗，按 Escape 关闭。`;

  useEffect(() => {
    const domEl = stateRef.current?.studio.renderer.domElement;
    if (!domEl) return;
    domEl.setAttribute("aria-label", canvasLabel);
    domEl.setAttribute("aria-describedby", descId);
    domEl.textContent = canvasDesc;
  }, [canvasLabel, canvasDesc, descId]);

  if (webglError) {
    return <div className="callout">{webglError}</div>;
  }

  const criticalAngleDeg = (Math.asin(1 / wgConfig.substrateRefractiveIndex) * 180) / Math.PI;

  return (
    <div style={{ position: "relative" }}>
      <div ref={hostRef} style={{ width: "100%", height: 440, cursor: hoverCursor }} />
      <p id={descId} className="sr-only">
        {canvasDesc}
      </p>

      {/* Top Camera & View Controls */}
      <div
        style={{
          position: "absolute",
          top: 12,
          left: 12,
          right: 12,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: 8,
          pointerEvents: "none",
          zIndex: 10
        }}
      >
        <div
          style={{
            display: "inline-flex",
            gap: 3,
            padding: 3,
            borderRadius: 9,
            background: "rgba(9, 9, 11, 0.8)",
            backdropFilter: "blur(10px)",
            border: "1px solid rgba(255, 255, 255, 0.12)",
            pointerEvents: "auto"
          }}
        >
          {(Object.keys(WG_CAMERAS) as WgCamPreset[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setCamPreset(key)}
              style={{
                height: 26,
                padding: "0 10px",
                borderRadius: 6,
                border: "none",
                fontSize: 12,
                fontWeight: 500,
                cursor: "pointer",
                background: camPreset === key ? "#fafafa" : "transparent",
                color: camPreset === key ? "#09090b" : "#a1a1aa"
              }}
            >
              {WG_CAMERAS[key].label}
            </button>
          ))}
        </div>

        <div style={{ display: "inline-flex", gap: 6, pointerEvents: "auto" }}>
          {wgConfig.multiLayerMode ? (
            <button
              type="button"
              onClick={() => setExplodedView((v) => !v)}
              style={{
                height: 32,
                padding: "0 10px",
                borderRadius: 9,
                border: "1px solid rgba(255, 255, 255, 0.16)",
                background: explodedView ? "#fafafa" : "rgba(9, 9, 11, 0.78)",
                color: explodedView ? "#09090b" : "#d4d4d8",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 5
              }}
            >
              <Stack size={14} weight="duotone" />
              <span>{explodedView ? "三层爆炸：开" : "三层爆炸展开"}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setShowVirtualHud((v) => !v)}
            style={{
              height: 32,
              padding: "0 10px",
              borderRadius: 9,
              border: "1px solid rgba(255, 255, 255, 0.16)",
              background: showVirtualHud ? "rgba(250, 250, 250, 0.92)" : "rgba(9, 9, 11, 0.78)",
              color: showVirtualHud ? "#09090b" : "#d4d4d8",
              fontSize: 12,
              fontWeight: 500,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 5
            }}
          >
            <CubeTransparent size={14} weight="duotone" />
            <span>{showVirtualHud ? "空间虚像：开" : "空间虚像：关"}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPins((v) => !v)}
            style={{
              height: 32,
              padding: "0 10px",
              borderRadius: 9,
              border: "1px solid rgba(255, 255, 255, 0.14)",
              background: showPins ? "rgba(250, 250, 250, 0.92)" : "rgba(9, 9, 11, 0.78)",
              color: showPins ? "#09090b" : "#d4d4d8",
              fontSize: 12,
              fontWeight: 500,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 5
            }}
          >
            <Tag size={14} weight="duotone" />
            <span>{showPins ? "就近调参" : "显示标点"}</span>
          </button>
        </div>
      </div>

      {/* World-Projected Interactive Pins */}
      <button
        ref={(el) => {
          pinRefs.current.projector = el;
        }}
        type="button"
        className={`scene-pin ${activePart === "projector" ? "active" : ""}`}
        style={{ opacity: 0 }}
        onClick={() => openPopoverNearPart("projector")}
      >
        <span className="scene-pin-dot" style={{ background: "#fbbf24" }} />
        <span>微光机 θᵢ = {wgConfig.incidentAngleDeg > 0 ? `+${wgConfig.incidentAngleDeg}` : wgConfig.incidentAngleDeg}°</span>
      </button>

      <button
        ref={(el) => {
          pinRefs.current.lens = el;
        }}
        type="button"
        className={`scene-pin ${activePart === "lens" ? "active" : ""}`}
        style={{ opacity: 0 }}
        onClick={() => openPopoverNearPart("lens")}
      >
        <span className="scene-pin-dot" style={{ background: "#34d399" }} />
        <span>波导镜片 n₂ = {wgConfig.substrateRefractiveIndex.toFixed(2)}</span>
      </button>

      <button
        ref={(el) => {
          pinRefs.current.hud = el;
        }}
        type="button"
        className={`scene-pin ${activePart === "hud" ? "active" : ""}`}
        style={{ opacity: 0 }}
        onClick={() => openPopoverNearPart("hud")}
      >
        <span className="scene-pin-dot" style={{ background: "#38bdf8" }} />
        <span>全息虚像 · 评分 {hudMetrics.visualQualityScore}</span>
      </button>

      {dragAngleMsg ? (
        <div className="scene-drag-badge">
          <ArrowsHorizontal size={13} weight="bold" style={{ verticalAlign: "-2px", marginRight: 5 }} />
          {dragAngleMsg}
        </div>
      ) : null}

      {/* Contextual Floating Quick-Controller anchored next to the clicked 3D AR component */}
      <AnimatePresence>
        {activePart ? (
          <motion.div
            key={activePart}
            className="scene-popover"
            style={{ left: popoverPos.left, top: popoverPos.top }}
            initial={{ opacity: 0, scale: 0.94, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            {activePart === "projector" ? (
              <>
                <div className="scene-popover-header">
                  <span className="scene-popover-title">
                    <Flashlight size={15} weight="duotone" />
                    <span>微光机斜入射耦合</span>
                    <HelpTip
                      variant="viewport"
                      title="介质内斜入射光栅方程"
                      body="微光机以视场角 θᵢ 斜射表面浮雕光栅（SRG），当介质内衍射角超过全内反射临界角 θc 时才能被锁在镜片内传输。"
                      formula={
                        <MathEq>
                          <Var sub="2">n</Var> sin<Var sub="m">θ</Var> − <Var sub="1">n</Var> sin<Var sub="i">θ</Var> ={" "}
                          <Frac num={<><Var>m</Var>λ</>} den={<Var sub="wg">d</Var>} />
                        </MathEq>
                      }
                      liveCalc={`当前 θᵢ = ${wgConfig.incidentAngleDeg}°，n₂ = ${wgConfig.substrateRefractiveIndex.toFixed(2)}，θc = ${criticalAngleDeg.toFixed(1)}°`}
                      condition="全内反射导通区间为 1/n₂ < |sinθₘ| < 1；超出则透射漏光或成为倏逝波。"
                    />
                  </span>
                  <ScenePopoverCloseButton
                    label="关闭微光机斜入射耦合面板"
                    onClick={() => setActivePart(null)}
                  />
                </div>
                <SliderControl
                  label="入射视场角 θᵢ"
                  value={wgConfig.incidentAngleDeg}
                  min={-35}
                  max={35}
                  step={1}
                  formatValue={(v) => `${v > 0 ? `+${v}` : v}°`}
                  onChange={(v) => onWgConfigChange((p) => ({ ...p, incidentAngleDeg: v }))}
                />
                <span style={{ fontSize: 11.5, color: "#a1a1aa" }}>
                  提示：也可直接按住 3D 微光机左右拖动旋转入射角
                </span>
              </>
            ) : null}

            {activePart === "lens" ? (
              <>
                <div className="scene-popover-header">
                  <span className="scene-popover-title">
                    <Eyeglasses size={15} weight="duotone" />
                    <span>波导基底与结构</span>
                    <HelpTip
                      variant="viewport"
                      title="高折射率临界角与三层分色"
                      body="提升基底折射率 n₂ 可缩小全内反射临界角 θc，扩大导通 FOV；三层波导为 R/G/B 分配各自最优周期消除色缺。"
                      formula={
                        <MathEq>
                          <Var sub="c">θ</Var> = arcsin(
                          <Frac num="1" den={<Var sub="2">n</Var>} />)
                        </MathEq>
                      }
                      liveCalc={`n₂ = ${wgConfig.substrateRefractiveIndex.toFixed(2)} → θc = ${criticalAngleDeg.toFixed(2)}°`}
                      condition="含玻璃 Cauchy 色散 n(λ) 时，蓝光折射率略高于红光。"
                    />
                  </span>
                  <ScenePopoverCloseButton
                    label="关闭波导基底与结构面板"
                    onClick={() => setActivePart(null)}
                  />
                </div>
                <div className="choice-grid-2">
                  <button
                    type="button"
                    className={`choice-tile ${!wgConfig.multiLayerMode ? "active" : ""}`}
                    style={{ height: 28, fontSize: 12 }}
                    onClick={() => onWgConfigChange((p) => ({ ...p, multiLayerMode: false }))}
                  >
                    单层波导
                  </button>
                  <button
                    type="button"
                    className={`choice-tile ${wgConfig.multiLayerMode ? "active" : ""}`}
                    style={{ height: 28, fontSize: 12 }}
                    onClick={() => onWgConfigChange((p) => ({ ...p, multiLayerMode: true }))}
                  >
                    三层分色
                  </button>
                </div>
                <div className="choice-grid-2">
                  {WAVEGUIDE_SUBSTRATES.map((mat) => (
                    <button
                      key={mat.id}
                      type="button"
                      className={`choice-tile ${Math.abs(wgConfig.substrateRefractiveIndex - mat.nd) < 0.02 ? "active" : ""}`}
                      style={{ height: 27, fontSize: 11.5 }}
                      onClick={() => onWgConfigChange((p) => ({ ...p, substrateRefractiveIndex: mat.nd }))}
                    >
                      {mat.label}
                    </button>
                  ))}
                </div>
                <SliderControl
                  label="光栅周期 d"
                  value={wgConfig.gratingPeriodNm}
                  min={300}
                  max={560}
                  step={5}
                  unit="nm"
                  onChange={(v) => onWgConfigChange((p) => ({ ...p, gratingPeriodNm: v }))}
                />
              </>
            ) : null}

            {activePart === "hud" ? (
              <>
                <div className="scene-popover-header">
                  <span className="scene-popover-title">
                    <CubeTransparent size={15} weight="duotone" />
                    <span>微显示光源与彩虹效应</span>
                    <HelpTip
                      variant="viewport"
                      title="出射色散与线宽彩虹模糊"
                      body="光源光谱线宽 Δλ 越宽，经光栅衍射后的出射角展宽 Δθ ≈ (Δλ/d)/cosθ 越大，虚像边缘出现彩色重影。"
                      formula={
                        <MathEq>
                          Δθ ≈ <Frac num="Δλ" den={<><Var sub="wg">d</Var> cosθ</>} />
                        </MathEq>
                      }
                      liveCalc={`当前眼盒视效评分 ${hudMetrics.visualQualityScore}/100 · 线宽模糊 ${hudMetrics.linewidthBlurDeg.toFixed(2)}°`}
                      condition="窄带 RGB 激光或三层独立周期波导可将彩虹色散压至 1° 以内。"
                    />
                  </span>
                  <ScenePopoverCloseButton
                    label="关闭微显示光源与彩虹效应面板"
                    onClick={() => setActivePart(null)}
                  />
                </div>
                <div className="choice-grid-3">
                  {(
                    [
                      ["broadband-led", "宽带 LED"],
                      ["micro-oled", "OLED"],
                      ["rgb-laser", "RGB 激光"]
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`choice-tile ${lightPreset === id ? "active" : ""}`}
                      style={{ height: 28, fontSize: 11.5 }}
                      onClick={() => onLightPresetChange(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="viewport-footer">
        <span>直接拖拽 3D 微光机旋转 θᵢ · 点击标点或镜片就近切换材质与光源 · 三层爆炸弹簧动画</span>
        <span>
          Cauchy 色散：<strong>{enableDispersion ? "开" : "关"}</strong> · θᵢ ={" "}
          <strong>{wgConfig.incidentAngleDeg}°</strong>
        </span>
      </div>
    </div>
  );
}
