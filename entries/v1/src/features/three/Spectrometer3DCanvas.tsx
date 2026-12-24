import {
  Aperture,
  ArrowsHorizontal,
  CubeFocus,
  LightbulbFilament,
  Monitor,
  SlidersHorizontal,
  Tag,
  X
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { memo, useEffect, useId, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Frac, MathEq, Var } from "../../components/FormulaMath";
import { HelpTip } from "../../components/HelpTip";
import { SliderControl } from "../../components/SliderControl";
import { computeGratingLinePosition, doubleSlitFringeSpacingMm, gratingPeriodNm } from "../../physics/grating";
import { wavelengthToRgb } from "../../physics/wavelengthColor";
import type { AbsorptionMedium, AbsorptionSample } from "../../physics/absorptionAndPhoto";
import type {
  DoubleSlitSample,
  SpectrometerConfig,
  SpectrometerSimulationResult,
  SpectrumSource
} from "../../physics/types";
import type { BenchMode } from "../spectrometer/OpticalBenchCanvas";
import {
  UNIT_PULSE_SPHERE_GEO,
  clearThreeGroup,
  createBiconvexLensGeometry,
  createHolographicGratingTexture,
  createPrecisionBreadboardTexture,
  createStudioRenderer,
  createVolumetricBeam,
  projectWorldToScreen,
  type StudioRendererBundle
} from "./threeStudio";

interface Spectrometer3DCanvasProps {
  mode: BenchMode;
  config: SpectrometerConfig;
  activeSource: SpectrumSource;
  sourceId: string;
  availableSources: Array<{ id: string; shortName: string }>;
  absorptionMedium: AbsorptionMedium;
  simResult: SpectrometerSimulationResult;
  absorptionSamples: AbsorptionSample[];
  doubleSlitSamples: DoubleSlitSample[];
  monoWavelengthNm: number;
  dsWavelengthNm: number;
  dsSeparationMm: number;
  dsDistanceMm: number;
  motionEnabled: boolean;
  onConfigChange: (next: SpectrometerConfig) => void;
  onSourceChange: (nextSourceId: string) => void;
  onStatusChange?: (message: string) => void;
}

type CameraPreset = "orbit" | "top" | "detector" | "grating";
type ActivePartId = "lamp" | "slit" | "grating" | "screen";

const PART_ORDER: ActivePartId[] = ["screen", "slit", "grating", "lamp"];
const PART_LABELS: Record<ActivePartId, string> = {
  lamp: "光谱灯光源",
  slit: "微调入射狭缝",
  grating: "全息衍射光栅",
  screen: "移动观察屏"
};

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number]; label: string }
> = {
  orbit: { pos: [5.0, 4.4, 8.6], target: [0.5, 1.1, 0], label: "3D 全景" },
  top: { pos: [0.6, 11.4, 0.01], target: [0.6, 1.1, 0], label: "俯视光路" },
  detector: { pos: [-1.2, 2.3, 6.2], target: [4.2, 1.25, 0.45], label: "观察屏正面" },
  grating: { pos: [0.5, 2.5, 3.6], target: [-1.4, 1.2, 0], label: "狭缝与光栅特写" }
};

export const Spectrometer3DCanvas = memo(function Spectrometer3DCanvas({
  mode,
  config,
  activeSource,
  sourceId,
  availableSources,
  absorptionMedium,
  simResult,
  absorptionSamples,
  doubleSlitSamples,
  monoWavelengthNm,
  dsWavelengthNm,
  dsSeparationMm,
  dsDistanceMm,
  motionEnabled,
  onConfigChange,
  onSourceChange,
  onStatusChange
}: Spectrometer3DCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const descId = useId();
  const [camPreset, setCamPreset] = useState<CameraPreset>("orbit");
  const [showCurtain, setShowCurtain] = useState<boolean>(true);
  const [showPins, setShowPins] = useState<boolean>(true);
  const [activePart, setActivePart] = useState<ActivePartId | null>(null);
  const [kbPart, setKbPart] = useState<ActivePartId>("screen");
  const [popoverPos, setPopoverPos] = useState<{ left: number; top: number }>({ left: 24, top: 64 });
  const [dragStatus, setDragStatus] = useState<string | null>(null);
  const [hoverCursor, setHoverCursor] = useState<"grab" | "ew-resize" | "ns-resize" | "pointer">("grab");
  const [webglError, setWebglError] = useState<string | null>(null);

  const pinRefs = useRef<Record<ActivePartId, HTMLButtonElement | null>>({
    lamp: null,
    slit: null,
    grating: null,
    screen: null
  });

  const configRef = useRef(config);
  configRef.current = config;
  const onConfigChangeRef = useRef(onConfigChange);
  onConfigChangeRef.current = onConfigChange;
  const onSourceChangeRef = useRef(onSourceChange);
  onSourceChangeRef.current = onSourceChange;
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;
  const sourceIdRef = useRef(sourceId);
  sourceIdRef.current = sourceId;
  const availableSourcesRef = useRef(availableSources);
  availableSourcesRef.current = availableSources;
  const kbPartRef = useRef<ActivePartId>(kbPart);
  kbPartRef.current = kbPart;
  const motionRef = useRef(motionEnabled);
  motionRef.current = motionEnabled;
  const showPinsRef = useRef(showPins);
  showPinsRef.current = showPins;

  const sceneRef = useRef<{
    studio: StudioRendererBundle;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    beamGroup: THREE.Group;
    pulseGroup: THREE.Group;
    slitLeft: THREE.Mesh;
    slitRight: THREE.Mesh;
    micrometerDrum: THREE.Mesh;
    absorptionCell: THREE.Group;
    screenAssembly: THREE.Group;
    detectorFrame: THREE.LineSegments;
    screenTexture: THREE.CanvasTexture;
    screenCanvas: HTMLCanvasElement;
    lampCoreMat: THREE.MeshStandardMaterial;
    lampLight: THREE.PointLight;
    interactables: THREE.Object3D[];
    pulses: Array<{ mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; offset: number }>;
    camGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null;
    needsRender: boolean;
    screenX: number;
  } | null>(null);

  const openPopoverNearPart = (part: ActivePartId) => {
    const st = sceneRef.current;
    const container = hostRef.current;
    if (!st || !container) {
      setActivePart(part);
      return;
    }
    const w = container.clientWidth || 860;
    const h = 440;
    const anchors: Record<ActivePartId, THREE.Vector3> = {
      lamp: new THREE.Vector3(-5.5, 2.05, 0),
      slit: new THREE.Vector3(-3.2, 2.45, 0),
      grating: new THREE.Vector3(-0.8, 2.25, 0),
      screen: new THREE.Vector3(st.screenX, 2.45, 0)
    };
    const pt = projectWorldToScreen(anchors[part], st.camera, w, h);
    if (pt) {
      const cardW = 248;
      const left = Math.max(12, Math.min(w - cardW - 12, pt.x - cardW / 2));
      const top = Math.max(54, Math.min(h - 210, pt.y + 10));
      setPopoverPos({ left, top });
    }
    setActivePart((cur) => (cur === part ? null : part));
  };

  // 1. Initialize precision Thorlabs-style 3D optical bench with raycasting direct manipulation
  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const canvasH = 440;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#09090c");
    scene.fog = new THREE.FogExp2("#09090c", 0.022);

    const camera = new THREE.PerspectiveCamera(
      38,
      (container.clientWidth || 860) / canvasH,
      0.1,
      80
    );
    camera.position.set(...CAMERA_PRESETS.orbit.pos);

    let studio: StudioRendererBundle;
    try {
      studio = createStudioRenderer(container, scene, camera, canvasH, 0.28);
    } catch {
      setWebglError("当前浏览器未启用 WebGL，请切换 2D 视图继续使用完整物理仿真。");
      return;
    }

    const controls = new OrbitControls(camera, studio.renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.orbit.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.minDistance = 2.4;
    controls.maxDistance = 18;
    controls.maxPolarAngle = Math.PI * 0.49;

    const keyLight = new THREE.DirectionalLight("#ffffff", 0.92);
    keyLight.position.set(7, 11, 8);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight("#cbd5e1", 0.36);
    fillLight.position.set(-7, 6, -6);
    scene.add(fillLight);

    const anodizedBlack = new THREE.MeshStandardMaterial({
      color: "#1b1c20",
      metalness: 0.68,
      roughness: 0.38
    });
    const machinedSteel = new THREE.MeshStandardMaterial({
      color: "#8b909a",
      metalness: 0.84,
      roughness: 0.34
    });
    const brassAccent = new THREE.MeshStandardMaterial({
      color: "#c99c4a",
      metalness: 0.82,
      roughness: 0.32
    });

    const breadTex = createPrecisionBreadboardTexture();
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(16.2, 0.34, 8.0),
      new THREE.MeshStandardMaterial({ map: breadTex, metalness: 0.55, roughness: 0.46 })
    );
    table.position.set(0.7, -0.17, 0);
    scene.add(table);

    const edgeTrimF = new THREE.Mesh(new THREE.BoxGeometry(16.26, 0.08, 0.08), machinedSteel);
    edgeTrimF.position.set(0.7, -0.02, 4.02);
    const edgeTrimB = edgeTrimF.clone();
    edgeTrimB.position.z = -4.02;
    scene.add(edgeTrimF, edgeTrimB);

    for (const rz of [-0.26, 0.26]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 13.8, 18), machinedSteel);
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0.7, 0.08, rz);
      scene.add(rod);
    }
    const railBed = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.09, 0.72), anodizedBlack);
    railBed.position.set(0.7, 0.045, 0);
    scene.add(railBed);

    const opticalY = 1.24;

    const tagPart = (root: THREE.Object3D, part: ActivePartId) => {
      root.userData.part = part;
      root.traverse((obj) => {
        obj.userData.part = part;
      });
    };

    const addOpticalPost = (x: number, postHeight = 0.72) => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.96), anodizedBlack);
      base.position.y = 0.12;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.28, 22), anodizedBlack);
      collar.position.y = 0.32;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, postHeight, 20), machinedSteel);
      post.position.y = 0.2 + postHeight / 2;
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 14), brassAccent);
      screw.rotation.x = Math.PI / 2;
      screw.position.set(0, 0.34, 0.18);
      g.add(base, collar, post, screw);
      g.position.x = x;
      scene.add(g);
    };

    // 1. Finned Lamp House (x = -5.5)
    addOpticalPost(-5.5, 0.78);
    const lampGroup = new THREE.Group();
    lampGroup.position.set(-5.5, opticalY, 0);
    const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.05, 28), anodizedBlack);
    lampBody.rotation.z = Math.PI / 2;
    lampGroup.add(lampBody);
    for (let i = 0; i < 7; i++) {
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.045, 28), anodizedBlack);
      fin.rotation.z = Math.PI / 2;
      fin.position.x = -0.36 + i * 0.11;
      lampGroup.add(fin);
    }
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.28, 24), machinedSteel);
    snout.rotation.z = Math.PI / 2;
    snout.position.x = 0.62;
    lampGroup.add(snout);

    const lampCoreMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      emissive: "#ffffff",
      emissiveIntensity: 1.85,
      roughness: 0.15
    });
    const lampCore = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 20), lampCoreMat);
    lampCore.position.x = 0.72;
    lampGroup.add(lampCore);
    const lampLight = new THREE.PointLight("#ffffff", 1.5, 7);
    lampLight.position.set(0.82, 0, 0);
    lampGroup.add(lampLight);
    tagPart(lampGroup, "lamp");
    scene.add(lampGroup);

    // 2. Optical Quartz Absorption Cuvette Cell (x = -4.2)
    const absorptionCell = new THREE.Group();
    absorptionCell.position.set(-4.2, 0, 0);
    const cellHolder = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.76), anodizedBlack);
    cellHolder.position.y = opticalY - 0.52;
    const cellPost = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.68, 16), machinedSteel);
    cellPost.position.y = 0.38;
    const cuvetteGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.96, 0.68),
      new THREE.MeshPhysicalMaterial({
        color: "#e0f2fe",
        transparent: true,
        opacity: 0.3,
        roughness: 0.05,
        ior: 1.46,
        clearcoat: 0.6
      })
    );
    cuvetteGlass.position.y = opticalY;
    const gasGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.78, 0.56),
      new THREE.MeshBasicMaterial({
        color: "#38bdf8",
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    gasGlow.position.y = opticalY;
    const stopper = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.16, 20), machinedSteel);
    stopper.position.y = opticalY + 0.55;
    absorptionCell.add(cellHolder, cellPost, cuvetteGlass, gasGlow, stopper);
    absorptionCell.visible = false;
    scene.add(absorptionCell);

    // 3. Micrometer Adjustable Entrance Slit (x = -3.2) — draggable vertically for slit width
    addOpticalPost(-3.2, 0.65);
    const slitGroup = new THREE.Group();
    const slitHousing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 16, 40), anodizedBlack);
    slitHousing.rotation.y = Math.PI / 2;
    slitHousing.position.set(-3.2, opticalY, 0);
    const slitLeft = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.98, 0.55), anodizedBlack);
    const slitRight = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.98, 0.55), anodizedBlack);
    slitLeft.position.set(-3.2, opticalY, -0.31);
    slitRight.position.set(-3.2, opticalY, 0.31);
    const micrometerDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.42, 20),
      machinedSteel
    );
    micrometerDrum.position.set(-3.2, opticalY + 0.88, 0);
    const drumTip = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 16), brassAccent);
    drumTip.position.y = 0.26;
    micrometerDrum.add(drumTip);
    slitGroup.add(slitHousing, slitLeft, slitRight, micrometerDrum);
    tagPart(slitGroup, "slit");
    scene.add(slitGroup);

    // 4. Precision Lathe-turned Biconvex Glass Collimating Lens (x = -2.0)
    addOpticalPost(-2.0, 0.56);
    const lensMount = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.085, 18, 48), anodizedBlack);
    lensMount.rotation.y = Math.PI / 2;
    lensMount.position.set(-2.0, opticalY, 0);
    const retainingRing = new THREE.Mesh(new THREE.TorusGeometry(0.63, 0.03, 12, 48), brassAccent);
    retainingRing.rotation.y = Math.PI / 2;
    retainingRing.position.set(-1.93, opticalY, 0);
    const lensGeo = createBiconvexLensGeometry(0.62, 0.14);
    const lensGlass = new THREE.Mesh(
      lensGeo,
      new THREE.MeshPhysicalMaterial({
        color: "#f8fafc",
        transparent: true,
        opacity: 0.38,
        roughness: 0.06,
        ior: 1.52,
        reflectivity: 0.55,
        clearcoat: 0.65
      })
    );
    lensGlass.position.set(-2.0, opticalY, 0);
    scene.add(lensMount, retainingRing, lensGlass);

    // 5. Rotary-Stage Holographic Diffraction Grating (x = -0.8) — clickable for inline grating controls
    const gratingGroup = new THREE.Group();
    const rotaryBase = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.22, 36), anodizedBlack);
    rotaryBase.position.set(-0.8, 0.16, 0);
    const rotaryDial = new THREE.Mesh(new THREE.CylinderGeometry(0.57, 0.57, 0.05, 36), machinedSteel);
    rotaryDial.position.set(-0.8, 0.29, 0);
    const gratingPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.48, 18), machinedSteel);
    gratingPillar.position.set(-0.8, 0.52, 0);
    const gratingFrameOuter = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.52, 1.52), anodizedBlack);
    gratingFrameOuter.position.set(-0.8, opticalY, 0);
    const holoTex = createHolographicGratingTexture();
    const gratingPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 1.28, 1.28),
      new THREE.MeshPhysicalMaterial({
        map: holoTex,
        color: "#ffffff",
        transparent: true,
        opacity: 0.62,
        roughness: 0.14,
        metalness: 0.2,
        clearcoat: 0.55
      })
    );
    gratingPlate.position.set(-0.8, opticalY, 0);
    gratingGroup.add(rotaryBase, rotaryDial, gratingPillar, gratingFrameOuter, gratingPlate);
    tagPart(gratingGroup, "grating");
    scene.add(gratingGroup);

    // 6. Sliding Observation Screen + Live Spectrum Texture + CCD Window — draggable along rail for L
    const screenAssembly = new THREE.Group();
    const screenCanvas = document.createElement("canvas");
    screenCanvas.width = 1024;
    screenCanvas.height = 256;
    const screenTexture = new THREE.CanvasTexture(screenCanvas);
    screenTexture.colorSpace = THREE.SRGBColorSpace;
    screenTexture.anisotropy = 8;

    const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.2, 1.05), anodizedBlack);
    carriage.position.set(0, 0.13, 0);
    const lockKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 18), brassAccent);
    lockKnob.rotation.x = Math.PI / 2;
    lockKnob.position.set(0, 0.16, 0.62);
    const screenPillarL = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.52, 16), machinedSteel);
    screenPillarL.position.set(0.06, 0.4, -1.6);
    const screenPillarR = screenPillarL.clone();
    screenPillarR.position.z = 1.6;
    const supportBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 4.2), anodizedBlack);
    supportBar.position.set(0.06, 0.24, 0);

    const screenHousing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.88, 6.0), anodizedBlack);
    screenHousing.position.set(0.1, opticalY, 0);
    const screenBezelTop = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 6.04), machinedSteel);
    screenBezelTop.position.set(0.1, opticalY + 0.94, 0);
    const screenBezelBot = screenBezelTop.clone();
    screenBezelBot.position.y = opticalY - 0.94;

    const screenFace = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 1.68),
      new THREE.MeshBasicMaterial({ map: screenTexture })
    );
    screenFace.position.set(-0.005, opticalY, 0);
    screenFace.rotation.y = -Math.PI / 2;

    const detGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.1, 1.48, 1.8));
    const detectorFrame = new THREE.LineSegments(
      detGeo,
      new THREE.LineBasicMaterial({ color: "#38bdf8" })
    );
    detectorFrame.position.set(-0.04, opticalY, 1.0);

    screenAssembly.add(
      carriage,
      lockKnob,
      supportBar,
      screenPillarL,
      screenPillarR,
      screenHousing,
      screenBezelTop,
      screenBezelBot,
      screenFace,
      detectorFrame
    );
    screenAssembly.position.set(4.0, 0, 0);
    tagPart(screenAssembly, "screen");
    scene.add(screenAssembly);

    const beamGroup = new THREE.Group();
    const pulseGroup = new THREE.Group();
    scene.add(beamGroup, pulseGroup);

    const interactables: THREE.Object3D[] = [lampGroup, slitGroup, gratingGroup, screenAssembly];

    sceneRef.current = {
      studio,
      scene,
      camera,
      controls,
      beamGroup,
      pulseGroup,
      slitLeft,
      slitRight,
      micrometerDrum,
      absorptionCell,
      screenAssembly,
      detectorFrame,
      screenTexture,
      screenCanvas,
      lampCoreMat,
      lampLight,
      interactables,
      pulses: [],
      camGoal: null,
      needsRender: true,
      screenX: 4.0
    };

    // Cancel camera glide if user manually orbits
    const onControlStart = () => {
      if (sceneRef.current) {
        sceneRef.current.camGoal = null;
        sceneRef.current.needsRender = true;
      }
    };
    const onControlChange = () => {
      if (sceneRef.current) sceneRef.current.needsRender = true;
    };
    controls.addEventListener("start", onControlStart);
    controls.addEventListener("change", onControlChange);

    // Direct 3D Raycasting Drag (screen rail L & micrometer slit w_s) + Click-to-configure popovers
    const domEl = studio.renderer.domElement;
    domEl.tabIndex = 0;
    domEl.setAttribute("role", "application");
    domEl.setAttribute("aria-describedby", descId);
    domEl.classList.add("accessible-canvas", "accessible-canvas-interactive");
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const benchPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -opticalY);
    const planeHit = new THREE.Vector3();

    let dragPart: ActivePartId | null = null;
    let pointerDownPt = { x: 0, y: 0 };
    let didDrag = false;
    let startSlitMm = 0.08;
    let dragStartWorldX = 0;
    let startScreenL = 200;

    const getHitPart = (ev: PointerEvent): ActivePartId | null => {
      const rect = domEl.getBoundingClientRect();
      ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(interactables, true);
      for (const h of hits) {
        const p = h.object.userData?.part as ActivePartId | undefined;
        if (p) return p;
      }
      return null;
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      const hit = getHitPart(ev);
      if (!hit) return;
      pointerDownPt = { x: ev.clientX, y: ev.clientY };
      didDrag = false;

      if (hit === "screen" || hit === "slit") {
        dragPart = hit;
        controls.enabled = false;
        domEl.setPointerCapture(ev.pointerId);
        startSlitMm = configRef.current.slitWidthMm;
        startScreenL = configRef.current.screenDistanceMm;
        if (hit === "screen" && raycaster.ray.intersectPlane(benchPlane, planeHit)) {
          dragStartWorldX = planeHit.x;
        }
      } else {
        // Lamp or Grating: track click release
        dragPart = hit;
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (dragPart === "screen" || dragPart === "slit") {
        const dist = Math.hypot(ev.clientX - pointerDownPt.x, ev.clientY - pointerDownPt.y);
        if (dist > 4) didDrag = true;
        if (!didDrag) return;

        if (dragPart === "screen") {
          const rect = domEl.getBoundingClientRect();
          ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
          ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(ndc, camera);
          if (raycaster.ray.intersectPlane(benchPlane, planeHit)) {
            const dxWorld = planeHit.x - dragStartWorldX;
            const deltaL = (dxWorld / 4.4) * 200;
            const nextL = Math.max(100, Math.min(300, Math.round((startScreenL + deltaL) / 5) * 5));
            setDragStatus(`导轨滑动调节屏距 L = ${nextL} mm`);
            if (nextL !== configRef.current.screenDistanceMm) {
              onConfigChangeRef.current({ ...configRef.current, screenDistanceMm: nextL });
            }
          }
        } else if (dragPart === "slit") {
          const dy = pointerDownPt.y - ev.clientY;
          const nextSlit = Math.max(
            0.05,
            Math.min(1.0, Math.round((startSlitMm + dy * 0.0045) * 100) / 100)
          );
          setDragStatus(`千分尺调节狭缝 wₛ = ${nextSlit.toFixed(2)} mm`);
          if (nextSlit !== configRef.current.slitWidthMm) {
            onConfigChangeRef.current({ ...configRef.current, slitWidthMm: nextSlit });
          }
        }
        return;
      }

      const hit = getHitPart(ev);
      if (hit === "screen") setHoverCursor("ew-resize");
      else if (hit === "slit") setHoverCursor("ns-resize");
      else if (hit === "grating" || hit === "lamp") setHoverCursor("pointer");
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
      setDragStatus(null);

      const moveDist = Math.hypot(ev.clientX - pointerDownPt.x, ev.clientY - pointerDownPt.y);
      if (!didDrag && moveDist < 6) {
        openPopoverNearPart(released);
      }
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      const part = kbPartRef.current;

      if (ev.key === "[" || ev.key === "]") {
        ev.preventDefault();
        const curIdx = PART_ORDER.indexOf(part);
        const nextPart =
          PART_ORDER[(curIdx + (ev.key === "]" ? 1 : -1) + PART_ORDER.length) % PART_ORDER.length];
        kbPartRef.current = nextPart;
        setKbPart(nextPart);
        const msg = `3D 实验台已选中${PART_LABELS[nextPart]}，按方向键调节参数，按 Enter 打开调节浮窗`;
        setDragStatus(`键盘焦点：${PART_LABELS[nextPart]}`);
        onStatusChangeRef.current?.(msg);
        return;
      }

      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        openPopoverNearPart(part);
        onStatusChangeRef.current?.(`已打开${PART_LABELS[part]}参数浮窗`);
        return;
      }

      if (ev.key === "Escape") {
        setActivePart(null);
        setDragStatus(null);
        onStatusChangeRef.current?.("已关闭 3D 实验台浮窗");
        return;
      }

      const isInc = ev.key === "ArrowRight" || ev.key === "ArrowUp" || ev.key === "PageUp";
      const isDec = ev.key === "ArrowLeft" || ev.key === "ArrowDown" || ev.key === "PageDown";
      if (!isInc && !isDec) return;

      ev.preventDefault();
      const dir = isInc ? 1 : -1;
      const isPage = ev.key === "PageUp" || ev.key === "PageDown";
      const isCoarse = ev.shiftKey || isPage;
      const cfg = configRef.current;

      if (part === "screen") {
        const step = isPage ? 25 : isCoarse ? 20 : 5;
        const nextL = Math.max(100, Math.min(300, cfg.screenDistanceMm + dir * step));
        if (nextL !== cfg.screenDistanceMm) {
          onConfigChangeRef.current({ ...cfg, screenDistanceMm: nextL });
        }
        const msg = `3D 导轨调节屏距 L = ${nextL} mm`;
        setDragStatus(msg);
        onStatusChangeRef.current?.(msg);
      } else if (part === "slit") {
        const step = isCoarse ? 0.1 : 0.02;
        const nextSlit = Math.max(
          0.05,
          Math.min(1.0, Math.round((cfg.slitWidthMm + dir * step) * 100) / 100)
        );
        if (nextSlit !== cfg.slitWidthMm) {
          onConfigChangeRef.current({ ...cfg, slitWidthMm: nextSlit });
        }
        const msg = `3D 千分尺调节狭缝 wₛ = ${nextSlit.toFixed(2)} mm`;
        setDragStatus(msg);
        onStatusChangeRef.current?.(msg);
      } else if (part === "grating") {
        const step = isPage ? 100 : isCoarse ? 50 : 10;
        const nextG = Math.max(300, Math.min(1200, cfg.grooveDensityPerMm + dir * step));
        if (nextG !== cfg.grooveDensityPerMm) {
          onConfigChangeRef.current({ ...cfg, grooveDensityPerMm: nextG });
        }
        const msg = `3D 全息光栅刻线密度 g = ${nextG} 条/mm`;
        setDragStatus(msg);
        onStatusChangeRef.current?.(msg);
      } else if (part === "lamp") {
        const sources = availableSourcesRef.current;
        if (sources.length > 0) {
          const curIdx = Math.max(0, sources.findIndex((s) => s.id === sourceIdRef.current));
          const nextSource = sources[(curIdx + dir + sources.length) % sources.length];
          onSourceChangeRef.current(nextSource.id);
          const msg = `已切换光谱灯光源：${nextSource.shortName}`;
          setDragStatus(msg);
          onStatusChangeRef.current?.(msg);
        }
      }
    };

    domEl.addEventListener("pointerdown", onPointerDown);
    domEl.addEventListener("pointermove", onPointerMove);
    domEl.addEventListener("pointerup", onPointerUp);
    domEl.addEventListener("pointercancel", onPointerUp);
    domEl.addEventListener("keydown", onKeyDown);

    const resizeObserver = new ResizeObserver(() => {
      studio.resize(container.clientWidth || 860, canvasH);
      if (sceneRef.current) sceneRef.current.needsRender = true;
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let phase = 0;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const updateFloatingPins = (st: NonNullable<typeof sceneRef.current>) => {
      const w = container.clientWidth || 860;
      const anchors: Record<ActivePartId, THREE.Vector3> = {
        lamp: new THREE.Vector3(-5.5, 1.88, 0.2),
        slit: new THREE.Vector3(-3.2, 2.7, 0),
        grating: new THREE.Vector3(-0.8, 2.22, 0),
        screen: new THREE.Vector3(st.screenX, 2.42, 0)
      };
      (Object.keys(anchors) as ActivePartId[]).forEach((key) => {
        const el = pinRefs.current[key];
        if (!el) return;
        if (!showPinsRef.current) {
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
      const st = sceneRef.current;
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

      const damped = controls.update();
      if (damped) activeFrame = true;

      if (motionRef.current && !prefersReduced) {
        phase = (phase + 0.0075) % 1;
        for (const p of st.pulses) {
          const t = (phase + p.offset) % 1;
          p.mesh.position.lerpVectors(p.from, p.to, t);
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
      breadTex.dispose();
      holoTex.dispose();
      screenTexture.dispose();
      studio.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Trigger smooth damped camera transition on preset click
  useEffect(() => {
    const st = sceneRef.current;
    if (!st) return;
    const p = CAMERA_PRESETS[camPreset];
    st.camGoal = {
      pos: new THREE.Vector3(...p.pos),
      target: new THREE.Vector3(...p.target)
    };
    st.needsRender = true;
  }, [camPreset]);

  // Wake renderer when pin visibility changes
  useEffect(() => {
    if (sceneRef.current) sceneRef.current.needsRender = true;
  }, [showPins]);

  // 2. Sync physical geometry, 128-slice radiating dispersion curtain, volumetric beams & live screen
  useEffect(() => {
    const st = sceneRef.current;
    if (!st) return;

    const opticalY = 1.24;
    const gratingX = -0.8;
    const screenX = gratingX + 2.8 + ((config.screenDistanceMm - 100) / 200) * 4.4;
    st.screenX = screenX;
    st.screenAssembly.position.x = screenX;

    const halfGap = 0.025 + config.slitWidthMm * 0.24;
    st.slitLeft.position.z = -(0.275 + halfGap);
    st.slitRight.position.z = 0.275 + halfGap;
    st.micrometerDrum.rotation.y = config.slitWidthMm * Math.PI * 6;
    st.absorptionCell.visible = mode === "absorption";

    const lampRgb =
      mode === "double-slit"
        ? wavelengthToRgb(dsWavelengthNm, 1)
        : mode === "monochromatic"
          ? wavelengthToRgb(monoWavelengthNm, 1)
          : { r: 245, g: 247, b: 255 };
    const lampCol = new THREE.Color(lampRgb.r / 255, lampRgb.g / 255, lampRgb.b / 255);
    st.lampCoreMat.color.copy(lampCol);
    st.lampCoreMat.emissive.copy(lampCol);
    st.lampLight.color.copy(lampCol);

    clearThreeGroup(st.beamGroup);
    clearThreeGroup(st.pulseGroup);
    st.pulses = [];

    const addBeam = (
      from: THREE.Vector3,
      to: THREE.Vector3,
      radius: number,
      color: THREE.Color,
      intensity: number,
      pulseOffset?: number
    ) => {
      st.beamGroup.add(createVolumetricBeam(from, to, radius, color, intensity));
      if (pulseOffset !== undefined) {
        const dot = new THREE.Mesh(
          UNIT_PULSE_SPHERE_GEO,
          new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.5) })
        );
        const s = Math.max(0.036, radius * 0.92);
        dot.scale.set(s, s, s);
        st.pulseGroup.add(dot);
        st.pulses.push({ mesh: dot, from: from.clone(), to: to.clone(), offset: pulseOffset });
      }
    };

    const pSource = new THREE.Vector3(-4.8, opticalY, 0);
    const pSlit = new THREE.Vector3(-3.2, opticalY, 0);
    const pLens = new THREE.Vector3(-2.0, opticalY, 0);
    const pGrating = new THREE.Vector3(gratingX, opticalY, 0);

    addBeam(pSource, pSlit, 0.044, lampCol, 0.72, 0.0);
    addBeam(pSlit, pLens, 0.072, lampCol, 0.48);
    addBeam(
      pLens,
      pGrating,
      Math.min(0.24, 0.08 + config.illuminatedWidthMm * 0.012),
      lampCol,
      0.38,
      0.42
    );

    const maxDisplayMm = Math.max(125, config.detectorCenterMm + config.detectorWidthMm * 0.72);
    const mmToZ = (mm: number) => Math.max(-2.82, Math.min(2.82, (mm / maxDisplayMm) * 2.75));

    st.detectorFrame.visible = mode === "multi-wavelength";
    if (mode === "multi-wavelength") {
      const zLow = mmToZ(config.detectorCenterMm - config.detectorWidthMm / 2);
      const zHigh = mmToZ(config.detectorCenterMm + config.detectorWidthMm / 2);
      const zSpan = Math.max(0.25, Math.abs(zHigh - zLow));
      st.detectorFrame.position.z = (zLow + zHigh) / 2;
      st.detectorFrame.scale.set(1, 1, zSpan / 1.8);
    }

    const isContinuousCurtain =
      showCurtain &&
      (mode === "absorption" ||
        (mode === "multi-wavelength" &&
          (activeSource.kind === "continuous" || activeSource.kind === "hybrid")));

    if (isContinuousCurtain) {
      const slices = 128;
      const positions: number[] = [];
      const colors: number[] = [];
      const indices: number[] = [];
      const validSlices: Array<{ z: number; r: number; g: number; b: number }> = [];

      for (let i = 0; i <= slices; i++) {
        const frac = i / slices;
        const wl = 380 + frac * 400;
        const pos = computeGratingLinePosition(
          wl,
          1,
          config.grooveDensityPerMm,
          config.screenDistanceMm
        );
        if (!pos.valid || pos.screenPositionMm === null) continue;
        let strength = 0.68;
        if (mode === "absorption") {
          const idx = Math.round(frac * (absorptionSamples.length - 1));
          strength = absorptionSamples[idx]?.transmittedIntensity ?? 0.65;
        }
        const { r, g, b } = wavelengthToRgb(wl, Math.min(1, strength));
        validSlices.push({
          z: mmToZ(pos.screenPositionMm),
          r: (r / 255) * strength,
          g: (g / 255) * strength,
          b: (b / 255) * strength
        });
      }

      if (validSlices.length >= 2) {
        for (const yOff of [-0.14, 0, 0.14]) {
          const baseVertex = positions.length / 3;
          const sheetWeight = yOff === 0 ? 0.58 : 0.24;
          for (let i = 0; i < validSlices.length; i++) {
            const s = validSlices[i];
            positions.push(gratingX, opticalY + yOff * 0.45, 0);
            colors.push(s.r * sheetWeight * 1.15, s.g * sheetWeight * 1.15, s.b * sheetWeight * 1.15);
            positions.push(screenX - 0.02, opticalY + yOff, s.z);
            colors.push(s.r * sheetWeight * 0.55, s.g * sheetWeight * 0.55, s.b * sheetWeight * 0.55);
            if (i < validSlices.length - 1) {
              const a = baseVertex + i * 2;
              indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
            }
          }
        }
        const fanGeo = new THREE.BufferGeometry();
        fanGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        fanGeo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        fanGeo.setIndex(indices);
        st.beamGroup.add(
          new THREE.Mesh(
            fanGeo,
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: true,
              opacity: 0.72,
              blending: THREE.AdditiveBlending,
              side: THREE.DoubleSide,
              depthWrite: false
            })
          )
        );
      }
    }

    if (mode === "multi-wavelength" || mode === "absorption") {
      const sampleWls = Array.from({ length: 8 }, (_, i) => 400 + i * 50);
      const rays =
        mode === "absorption"
          ? sampleWls.map((wl) => ({
              wl,
              intensity: absorptionMedium.lines.some((l) => Math.abs(l.wavelengthNm - wl) < 12)
                ? 0.2
                : 0.7
            }))
          : activeSource.lines && activeSource.lines.length > 0
            ? activeSource.lines.map((l) => ({ wl: l.wavelengthNm, intensity: l.intensity }))
            : sampleWls.map((wl) => ({ wl, intensity: 0.55 }));

      const ordersToRender = mode === "absorption" ? [0, 1] : config.orders;
      rays.forEach((item, idx) => {
        for (const order of ordersToRender) {
          const pos = computeGratingLinePosition(
            item.wl,
            order,
            config.grooveDensityPerMm,
            config.screenDistanceMm
          );
          if (!pos.valid || pos.screenPositionMm === null) continue;
          const zTarget = mmToZ(pos.screenPositionMm);
          const rgb =
            order === 0
              ? { r: 235, g: 240, b: 250 }
              : wavelengthToRgb(item.wl, Math.max(0.45, item.intensity));
          const col = new THREE.Color(rgb.r / 255, rgb.g / 255, rgb.b / 255);
          addBeam(
            pGrating,
            new THREE.Vector3(screenX - 0.02, opticalY, zTarget),
            order === 0 ? 0.032 : 0.028,
            col,
            order === 0 ? 0.28 : Math.max(0.68, item.intensity * 1.15),
            (idx * 0.13) % 1
          );
        }
      });
    } else if (mode === "monochromatic") {
      const rgb = wavelengthToRgb(monoWavelengthNm, 1);
      const col = new THREE.Color(rgb.r / 255, rgb.g / 255, rgb.b / 255);
      [-2, -1, 0, 1, 2].forEach((m, idx) => {
        const pos = computeGratingLinePosition(
          monoWavelengthNm,
          m,
          config.grooveDensityPerMm,
          config.screenDistanceMm
        );
        if (!pos.valid || pos.screenPositionMm === null) return;
        addBeam(
          pGrating,
          new THREE.Vector3(screenX - 0.02, opticalY, mmToZ(pos.screenPositionMm)),
          m === 0 ? 0.044 : 0.032,
          col,
          m === 0 ? 0.9 : 0.78,
          idx * 0.18
        );
      });
    } else {
      const rgb = wavelengthToRgb(dsWavelengthNm, 1);
      const col = new THREE.Color(rgb.r / 255, rgb.g / 255, rgb.b / 255);
      const deltaXMm = doubleSlitFringeSpacingMm(dsWavelengthNm, dsSeparationMm, dsDistanceMm);
      const maxM = Math.min(5, Math.max(1, Math.floor(5 / Math.max(0.05, deltaXMm))));
      for (let m = -maxM; m <= maxM; m++) {
        const zTarget = ((m * deltaXMm) / 5) * 2.62;
        const power = Math.max(0.32, 0.92 - Math.abs(m) * 0.12);
        addBeam(
          new THREE.Vector3(gratingX, opticalY, -0.16),
          new THREE.Vector3(screenX - 0.02, opticalY, zTarget),
          0.026,
          col,
          power,
          ((m + maxM) * 0.11) % 1
        );
        addBeam(
          new THREE.Vector3(gratingX, opticalY, 0.16),
          new THREE.Vector3(screenX - 0.02, opticalY, zTarget),
          0.026,
          col,
          power
        );
      }
    }

    // Paint live screen texture
    const sCtx = st.screenCanvas.getContext("2d")!;
    const sw = st.screenCanvas.width;
    const sh = st.screenCanvas.height;
    sCtx.fillStyle = "#040406";
    sCtx.fillRect(0, 0, sw, sh);

    sCtx.fillStyle = "rgba(255,255,255,0.22)";
    for (let i = 0; i <= 10; i++) {
      sCtx.fillRect((i / 10) * sw, 0, 2, i % 5 === 0 ? 22 : 12);
    }

    if (mode === "multi-wavelength") {
      for (const s of simResult.samples) {
        if (s.intensity < 0.012) continue;
        const u = 0.5 + mmToZ(s.positionMm) / 5.8;
        const px = Math.floor(u * sw);
        if (px < 0 || px >= sw) continue;
        const wl = s.invertedWavelengthNm;
        if (wl !== null && wl >= 380 && wl <= 780) {
          const { r, g, b } = wavelengthToRgb(wl, Math.min(1, s.intensity));
          sCtx.fillStyle = `rgb(${r},${g},${b})`;
        } else {
          const lum = Math.round(250 * Math.min(1, s.intensity));
          sCtx.fillStyle = `rgb(${lum},${lum},${lum})`;
        }
        sCtx.fillRect(px, 34, 3, sh - 60);
      }
    } else if (mode === "absorption") {
      for (let i = 0; i < absorptionSamples.length; i++) {
        const s = absorptionSamples[i];
        const pos = computeGratingLinePosition(
          s.wavelengthNm,
          1,
          config.grooveDensityPerMm,
          config.screenDistanceMm
        );
        if (!pos.valid || pos.screenPositionMm === null) continue;
        const u = 0.5 + mmToZ(pos.screenPositionMm) / 5.8;
        const px = Math.floor(u * sw);
        if (px < 0 || px >= sw) continue;
        const { r, g, b } = wavelengthToRgb(s.wavelengthNm, Math.min(1, s.transmittedIntensity));
        sCtx.fillStyle = `rgb(${r},${g},${b})`;
        sCtx.fillRect(px, 34, 4, sh - 60);
      }
      sCtx.fillStyle = "rgba(244, 244, 248, 0.85)";
      sCtx.fillRect(Math.floor(sw * 0.5) - 3, 34, 6, sh - 60);
    } else if (mode === "double-slit") {
      for (let i = 0; i < doubleSlitSamples.length; i++) {
        const s = doubleSlitSamples[i];
        const px = Math.floor((i / doubleSlitSamples.length) * sw);
        const { r, g, b } = wavelengthToRgb(dsWavelengthNm, Math.min(1, s.intensity));
        sCtx.fillStyle = `rgb(${r},${g},${b})`;
        sCtx.fillRect(px, 34, 3, sh - 60);
      }
    } else {
      const { r, g, b } = wavelengthToRgb(monoWavelengthNm, 1);
      for (const m of [-2, -1, 0, 1, 2]) {
        const pos = computeGratingLinePosition(
          monoWavelengthNm,
          m,
          config.grooveDensityPerMm,
          config.screenDistanceMm
        );
        if (!pos.valid || pos.screenPositionMm === null) continue;
        const u = 0.5 + mmToZ(pos.screenPositionMm) / 5.8;
        sCtx.fillStyle = `rgb(${r},${g},${b})`;
        sCtx.fillRect(Math.floor(u * sw) - 5, 34, 10, sh - 60);
      }
    }
    st.screenTexture.needsUpdate = true;
    st.needsRender = true;
  }, [
    mode,
    config,
    activeSource,
    absorptionMedium,
    simResult,
    absorptionSamples,
    doubleSlitSamples,
    monoWavelengthNm,
    dsWavelengthNm,
    dsSeparationMm,
    dsDistanceMm,
    showCurtain
  ]);

  const canvasLabel = `3D 精密光学实验台（光源 ${activeSource.name}，g = ${config.grooveDensityPerMm} 条/mm，L = ${config.screenDistanceMm} mm，wₛ = ${config.slitWidthMm.toFixed(2)} mm）`;
  const canvasDesc = `${canvasLabel}。当前键盘选中部件：${PART_LABELS[kbPart]}。按左右方括号 [ 或 ] 切换观察屏、狭缝、光栅与光源，按方向键或 PageUp/PageDown 调节数值，按 Enter 或 Space 打开浮窗，按 Escape 关闭。`;

  useEffect(() => {
    const domEl = sceneRef.current?.studio.renderer.domElement;
    if (!domEl) return;
    domEl.setAttribute("aria-label", canvasLabel);
    domEl.setAttribute("aria-describedby", descId);
    domEl.textContent = canvasDesc;
  }, [canvasLabel, canvasDesc, descId]);

  if (webglError) {
    return <div className="callout">{webglError}</div>;
  }

  const dNm = gratingPeriodNm(config.grooveDensityPerMm);

  return (
    <div style={{ position: "relative" }}>
      <div ref={hostRef} style={{ width: "100%", height: 440, cursor: hoverCursor }} />
      <p id={descId} className="sr-only">
        {canvasDesc}
      </p>

      {/* Top Camera Presets & Overlays */}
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
          {(Object.keys(CAMERA_PRESETS) as CameraPreset[]).map((key) => (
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
              {CAMERA_PRESETS[key].label}
            </button>
          ))}
        </div>

        <div style={{ display: "inline-flex", gap: 6, pointerEvents: "auto" }}>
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
            <span>{showPins ? "就近调参标" : "显示标点"}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCurtain((v) => !v)}
            style={{
              height: 32,
              padding: "0 10px",
              borderRadius: 9,
              border: "1px solid rgba(255, 255, 255, 0.14)",
              background: showCurtain ? "rgba(250, 250, 250, 0.92)" : "rgba(9, 9, 11, 0.78)",
              color: showCurtain ? "#09090b" : "#d4d4d8",
              fontSize: 12,
              fontWeight: 500,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 5
            }}
          >
            <CubeFocus size={14} weight="duotone" />
            <span>{showCurtain ? "色散光幕：开" : "色散光幕：关"}</span>
          </button>
        </div>
      </div>

      {/* World-Projected Interactive Hardware Pins (positioned via direct DOM refs at 60 FPS) */}
      <button
        ref={(el) => {
          pinRefs.current.lamp = el;
        }}
        type="button"
        className={`scene-pin ${activePart === "lamp" ? "active" : ""}`}
        style={{ opacity: 0 }}
        onClick={() => openPopoverNearPart("lamp")}
      >
        <span className="scene-pin-dot" style={{ background: "#fbbf24" }} />
        <span>光源 · {activeSource.shortName.split(" ")[0]}</span>
      </button>

      <button
        ref={(el) => {
          pinRefs.current.slit = el;
        }}
        type="button"
        className={`scene-pin ${activePart === "slit" ? "active" : ""}`}
        style={{ opacity: 0 }}
        onClick={() => openPopoverNearPart("slit")}
      >
        <span className="scene-pin-dot" style={{ background: "#a78bfa" }} />
        <span>狭缝 {config.slitWidthMm.toFixed(2)} mm</span>
      </button>

      <button
        ref={(el) => {
          pinRefs.current.grating = el;
        }}
        type="button"
        className={`scene-pin ${activePart === "grating" ? "active" : ""}`}
        style={{ opacity: 0 }}
        onClick={() => openPopoverNearPart("grating")}
      >
        <span className="scene-pin-dot" style={{ background: "#34d399" }} />
        <span>光栅 {config.grooveDensityPerMm} 条/mm</span>
      </button>

      <button
        ref={(el) => {
          pinRefs.current.screen = el;
        }}
        type="button"
        className={`scene-pin ${activePart === "screen" ? "active" : ""}`}
        style={{ opacity: 0 }}
        onClick={() => openPopoverNearPart("screen")}
      >
        <span className="scene-pin-dot" style={{ background: "#38bdf8" }} />
        <span>观测屏 L = {config.screenDistanceMm} mm</span>
      </button>

      {/* Live 3D Direct-Drag Floating Readout */}
      {dragStatus ? (
        <div className="scene-drag-badge">
          <ArrowsHorizontal size={13} weight="bold" style={{ verticalAlign: "-2px", marginRight: 5 }} />
          {dragStatus}
        </div>
      ) : null}

      {/* Contextual In-Scene Floating Quick-Controller anchored right beside the clicked 3D device */}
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
            {activePart === "lamp" ? (
              <>
                <div className="scene-popover-header">
                  <span className="scene-popover-title">
                    <LightbulbFilament size={15} weight="duotone" />
                    <span>快捷切换光源</span>
                    <HelpTip
                      variant="viewport"
                      title="光源辐射与特征发射谱"
                      body="原子气体放电灯发射分立跃迁特征谱线（参考 NIST ASD）；白炽灯近似遵循普朗克黑体辐射连续分布。"
                      formula={
                        <MathEq>
                          <Var>B</Var>(λ, <Var>T</Var>) ∝{" "}
                          <Frac
                            num="1"
                            den={
                              <>
                                λ<sup>5</sup>(e<sup>hc / λkT</sup> − 1)
                              </>
                            }
                          />
                        </MathEq>
                      }
                      liveCalc={`当前光源：${activeSource.name}`}
                      condition="特征谱线取 NIST 可见光主线相对强度；黑体按理想热辐射体近似。"
                    />
                  </span>
                  <button type="button" className="scene-close-btn" onClick={() => setActivePart(null)}>
                    <X size={13} weight="bold" />
                  </button>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {availableSources.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`choice-tile ${sourceId === s.id ? "active" : ""}`}
                      style={{ height: 28, padding: "0 9px", fontSize: 12 }}
                      onClick={() => onSourceChange(s.id)}
                    >
                      {s.shortName}
                    </button>
                  ))}
                </div>
              </>
            ) : null}

            {activePart === "slit" ? (
              <>
                <div className="scene-popover-header">
                  <span className="scene-popover-title">
                    <SlidersHorizontal size={15} weight="duotone" />
                    <span>入射狭缝千分尺</span>
                    <HelpTip
                      variant="viewport"
                      title="狭缝几何展宽与光通量权衡"
                      body="狭缝越窄光谱峰越锐利，但进光量成正比下降、信噪比降低。"
                      formula={
                        <MathEq>
                          Δλ<sub>slit</sub> ≈ <Var sub="s">w</Var> ·{" "}
                          <Frac num="dλ" den="dx" />
                        </MathEq>
                      }
                      liveCalc={`wₛ = ${config.slitWidthMm.toFixed(2)} mm → 狭缝展宽 ${simResult.broadeningAt550Nm.slitFwhmNm.toFixed(3)} nm，相对进光 ${simResult.relativeThroughput.toFixed(2)}×`}
                      condition="高斯卷积近似，未计入狭缝边缘次级夫琅禾费细纹。"
                    />
                  </span>
                  <button type="button" className="scene-close-btn" onClick={() => setActivePart(null)}>
                    <X size={13} weight="bold" />
                  </button>
                </div>
                <SliderControl
                  label="狭缝宽度 wₛ"
                  value={config.slitWidthMm}
                  min={0.05}
                  max={1.0}
                  step={0.01}
                  formatValue={(v) => `${v.toFixed(2)} mm`}
                  onChange={(v) => onConfigChange({ ...config, slitWidthMm: v })}
                />
                <span style={{ fontSize: 11.5, color: "#a1a1aa" }}>
                  提示：也可直接在 3D 狭缝上按住鼠标上下拖动
                </span>
              </>
            ) : null}

            {activePart === "grating" ? (
              <>
                <div className="scene-popover-header">
                  <span className="scene-popover-title">
                    <Aperture size={15} weight="duotone" />
                    <span>衍射光栅微调</span>
                    <HelpTip
                      variant="viewport"
                      title="光栅方程与固有分辨本领"
                      body="刻线密度 g 决定光栅常数 d = 10⁶/g 与色散角；有效照明宽度 W 与 g 的乘积决定参与衍射的总刻线数 N。"
                      formula={
                        <MathEq>
                          <Var>d</Var> sinθ = <Var>m</Var>λ ， <Var>R</Var> = |<Var>m</Var>|<Var>N</Var> = |<Var>m</Var>|<Var>gW</Var>
                        </MathEq>
                      }
                      liveCalc={`d = ${dNm.toFixed(1)} nm，N = ${Math.round(config.grooveDensityPerMm * config.illuminatedWidthMm)} 条，1 级理论 R = ${Math.round(simResult.broadeningAt550Nm.theoreticalResolvingPower)}`}
                      condition="平行光垂直入射，且需满足 |mλ/d| < 1 才存在实衍射角。"
                    />
                  </span>
                  <button type="button" className="scene-close-btn" onClick={() => setActivePart(null)}>
                    <X size={13} weight="bold" />
                  </button>
                </div>
                <SliderControl
                  label="刻线密度 g"
                  value={config.grooveDensityPerMm}
                  min={300}
                  max={1000}
                  step={10}
                  unit="条/mm"
                  onChange={(v) => onConfigChange({ ...config, grooveDensityPerMm: v })}
                />
                <SliderControl
                  label="照明宽度 W"
                  value={config.illuminatedWidthMm}
                  min={0.5}
                  max={15}
                  step={0.5}
                  formatValue={(v) => `${v.toFixed(1)} mm`}
                  onChange={(v) => onConfigChange({ ...config, illuminatedWidthMm: v })}
                />
              </>
            ) : null}

            {activePart === "screen" ? (
              <>
                <div className="scene-popover-header">
                  <span className="scene-popover-title">
                    <Monitor size={15} weight="duotone" />
                    <span>观测屏与 CCD 窗口</span>
                    <HelpTip
                      variant="viewport"
                      title="屏上投影坐标与空间线色散"
                      body="拉远屏距 L 放大空间线色散 dx/dλ，能缓解狭缝和像素展宽，但不会提高光栅固有分辨本领 R = |m|N。"
                      formula={
                        <MathEq>
                          <Var>x</Var> = <Var>L</Var> tanθ ，{" "}
                          <Frac num="dx" den="dλ" /> ={" "}
                          <Frac
                            num={<><Var>m</Var><Var>L</Var></>}
                            den={<><Var>d</Var> cos<sup>3</sup>θ</>}
                          />
                        </MathEq>
                      }
                      liveCalc={`L = ${config.screenDistanceMm} mm → 线色散 ${simResult.broadeningAt550Nm.linearDispersionMmPerNm.toFixed(3)} mm/nm`}
                      condition="平面观察屏垂直于光轴；超出 CCD 窗口的谱线自动截断。"
                    />
                  </span>
                  <button type="button" className="scene-close-btn" onClick={() => setActivePart(null)}>
                    <X size={13} weight="bold" />
                  </button>
                </div>
                <SliderControl
                  label="观察屏距 L"
                  value={config.screenDistanceMm}
                  min={100}
                  max={300}
                  step={5}
                  unit="mm"
                  onChange={(v) => onConfigChange({ ...config, screenDistanceMm: v })}
                />
                <SliderControl
                  label="探测器中心"
                  value={config.detectorCenterMm}
                  min={-120}
                  max={240}
                  step={2}
                  unit="mm"
                  onChange={(v) => onConfigChange({ ...config, detectorCenterMm: v })}
                />
                <span style={{ fontSize: 11.5, color: "#a1a1aa" }}>
                  提示：也可直接沿导轨左右拖拽 3D 观测屏
                </span>
              </>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="viewport-footer">
        <span>直接拖拽 3D 观测屏(L) / 狭缝(wₛ) · 点击光机标签或器件就近调参 · 左键 360° 环绕</span>
        <span>
          <strong>L = {config.screenDistanceMm} mm</strong> · 狭缝{" "}
          <strong>{config.slitWidthMm.toFixed(2)} mm</strong> · 光栅{" "}
          <strong>{config.grooveDensityPerMm} 条/mm</strong>
        </span>
      </div>
    </div>
  );
});
