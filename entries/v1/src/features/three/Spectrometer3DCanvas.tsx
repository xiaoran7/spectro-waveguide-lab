import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { computeGratingLinePosition, doubleSlitFringeSpacingMm } from "../../physics/grating";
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
  clearThreeGroup,
  createBiconvexLensGeometry,
  createHolographicGratingTexture,
  createPrecisionBreadboardTexture,
  createStudioRenderer,
  createVolumetricBeam,
  type StudioRendererBundle
} from "./threeStudio";

interface Spectrometer3DCanvasProps {
  mode: BenchMode;
  config: SpectrometerConfig;
  activeSource: SpectrumSource;
  absorptionMedium: AbsorptionMedium;
  simResult: SpectrometerSimulationResult;
  absorptionSamples: AbsorptionSample[];
  doubleSlitSamples: DoubleSlitSample[];
  monoWavelengthNm: number;
  dsWavelengthNm: number;
  dsSeparationMm: number;
  dsDistanceMm: number;
  motionEnabled: boolean;
}

type CameraPreset = "orbit" | "top" | "detector" | "grating";

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number]; label: string }
> = {
  orbit: { pos: [5.0, 4.4, 8.6], target: [0.5, 1.1, 0], label: "3D 全景" },
  top: { pos: [0.6, 11.4, 0.01], target: [0.6, 1.1, 0], label: "俯视光路" },
  detector: { pos: [-1.2, 2.3, 6.2], target: [4.2, 1.25, 0.45], label: "观察屏正面" },
  grating: { pos: [0.5, 2.5, 3.6], target: [-1.4, 1.2, 0], label: "狭缝与光栅特写" }
};

export function Spectrometer3DCanvas({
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
  motionEnabled
}: Spectrometer3DCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [camPreset, setCamPreset] = useState<CameraPreset>("orbit");
  const [showCurtain, setShowCurtain] = useState<boolean>(true);
  const [webglError, setWebglError] = useState<string | null>(null);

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
    pulses: Array<{ mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; offset: number }>;
  } | null>(null);

  const motionRef = useRef(motionEnabled);
  motionRef.current = motionEnabled;

  // 1. Initialize precision Thorlabs-style 3D optical bench scene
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
    controls.dampingFactor = 0.065;
    controls.minDistance = 2.4;
    controls.maxDistance = 18;
    controls.maxPolarAngle = Math.PI * 0.49;

    // Clean studio key + cool fill lights supplementing IBL (balanced to stay below HDR bloom threshold)
    const keyLight = new THREE.DirectionalLight("#ffffff", 0.92);
    keyLight.position.set(7, 11, 8);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight("#cbd5e1", 0.36);
    fillLight.position.set(-7, 6, -6);
    scene.add(fillLight);

    // PBR optical instrument materials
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

    // Precision Optical Breadboard Table + stainless steel chamfered edge rails
    const breadTex = createPrecisionBreadboardTexture();
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(16.2, 0.34, 8.0),
      new THREE.MeshStandardMaterial({
        map: breadTex,
        metalness: 0.55,
        roughness: 0.46
      })
    );
    table.position.set(0.7, -0.17, 0);
    scene.add(table);

    const edgeTrimF = new THREE.Mesh(new THREE.BoxGeometry(16.26, 0.08, 0.08), machinedSteel);
    edgeTrimF.position.set(0.7, -0.02, 4.02);
    const edgeTrimB = edgeTrimF.clone();
    edgeTrimB.position.z = -4.02;
    scene.add(edgeTrimF, edgeTrimB);

    // Twin precision dovetail optical rails along X axis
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

    // Helper: Thorlabs-style pedestal base + stainless steel post + brass thumbscrew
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

    // 1. Finned Precision Lamp House (x = -5.5)
    addOpticalPost(-5.5, 0.78);
    const lampGroup = new THREE.Group();
    lampGroup.position.set(-5.5, opticalY, 0);
    const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.05, 28), anodizedBlack);
    lampBody.rotation.z = Math.PI / 2;
    lampGroup.add(lampBody);
    // 7 heat-sink cooling fins around lamp cylinder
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
    scene.add(lampGroup);

    // 2. Optical Quartz Absorption Cuvette Cell (x = -4.2, visible in absorption mode)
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
        opacity: 0.32,
        roughness: 0.05,
        metalness: 0.0,
        ior: 1.46,
        clearcoat: 1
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

    // 3. Precision Micrometer Adjustable Entrance Slit (x = -3.2)
    addOpticalPost(-3.2, 0.65);
    const slitHousing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 16, 40), anodizedBlack);
    slitHousing.rotation.y = Math.PI / 2;
    slitHousing.position.set(-3.2, opticalY, 0);
    scene.add(slitHousing);
    const slitLeft = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.98, 0.55), anodizedBlack);
    const slitRight = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.98, 0.55), anodizedBlack);
    slitLeft.position.set(-3.2, opticalY, -0.31);
    slitRight.position.set(-3.2, opticalY, 0.31);
    // Rotating knurled stainless micrometer drum on top of slit mount
    const micrometerDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.42, 20),
      machinedSteel
    );
    micrometerDrum.position.set(-3.2, opticalY + 0.88, 0);
    const drumTip = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 16), brassAccent);
    drumTip.position.y = 0.26;
    micrometerDrum.add(drumTip);
    scene.add(slitLeft, slitRight, micrometerDrum);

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
        opacity: 0.42,
        roughness: 0.04,
        metalness: 0.02,
        ior: 1.52,
        reflectivity: 0.9,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04
      })
    );
    lensGlass.position.set(-2.0, opticalY, 0);
    scene.add(lensMount, retainingRing, lensGlass);

    // 5. Rotary-Stage Holographic Diffraction Grating (x = -0.8)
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
        roughness: 0.12,
        metalness: 0.25,
        clearcoat: 1
      })
    );
    gratingPlate.position.set(-0.8, opticalY, 0);
    scene.add(rotaryBase, rotaryDial, gratingPillar, gratingFrameOuter, gratingPlate);

    // 6. Precision Sliding Observation Screen + Live High-Res Spectrum Texture + CCD Window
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
    scene.add(screenAssembly);

    const beamGroup = new THREE.Group();
    const pulseGroup = new THREE.Group();
    scene.add(beamGroup, pulseGroup);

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
      pulses: []
    };

    const resizeObserver = new ResizeObserver(() => {
      studio.resize(container.clientWidth || 860, canvasH);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let phase = 0;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      controls.update();

      const st = sceneRef.current;
      if (st && motionRef.current && !prefersReduced) {
        phase = (phase + 0.0075) % 1;
        for (const p of st.pulses) {
          const t = (phase + p.offset) % 1;
          p.mesh.position.lerpVectors(p.from, p.to, t);
          p.mesh.visible = true;
        }
      } else if (st) {
        for (const p of st.pulses) p.mesh.visible = false;
      }

      studio.composer.render();
    };
    tick();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      breadTex.dispose();
      holoTex.dispose();
      screenTexture.dispose();
      studio.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    const st = sceneRef.current;
    if (!st) return;
    const p = CAMERA_PRESETS[camPreset];
    st.camera.position.set(...p.pos);
    st.controls.target.set(...p.target);
    st.controls.update();
  }, [camPreset]);

  // Update physical component geometry, volumetric 3D beams, spectral dispersion curtain, and live screen texture
  useEffect(() => {
    const st = sceneRef.current;
    if (!st) return;

    const opticalY = 1.24;
    const gratingX = -0.8;
    const screenX = gratingX + 2.8 + ((config.screenDistanceMm - 100) / 200) * 4.4;
    st.screenAssembly.position.x = screenX;

    // Slit blades + physical micrometer rotation proportional to slit width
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
          new THREE.SphereGeometry(Math.max(0.036, radius * 0.9), 10, 10),
          new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.5) })
        );
        st.pulseGroup.add(dot);
        st.pulses.push({ mesh: dot, from: from.clone(), to: to.clone(), offset: pulseOffset });
      }
    };

    // Collimated incident light path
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

    // Build physically exact 128-slice radiating volumetric dispersion curtain
    // (every wavelength radiates straight from grating to exact grating-equation z on screen,
    // so black Fraunhofer absorption dips carve straight dark corridors in 3D space)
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
        // Build two intersecting thin sheets (horizontal + tilted vertical slab) for true 3D volume feel
        for (const yOff of [-0.14, 0, 0.14]) {
          const baseVertex = positions.length / 3;
          const sheetWeight = yOff === 0 ? 0.58 : 0.24;
          for (let i = 0; i < validSlices.length; i++) {
            const s = validSlices[i];
            // Vertex 0: grating apex
            positions.push(gratingX, opticalY + yOff * 0.45, 0);
            colors.push(s.r * sheetWeight * 1.15, s.g * sheetWeight * 1.15, s.b * sheetWeight * 1.15);
            // Vertex 1: screen landing point
            positions.push(screenX - 0.02, opticalY + yOff, s.z);
            colors.push(s.r * sheetWeight * 0.55, s.g * sheetWeight * 0.55, s.b * sheetWeight * 0.55);

            if (i < validSlices.length - 1) {
              const a = baseVertex + i * 2;
              const b = a + 1;
              const c = a + 2;
              const d = a + 3;
              indices.push(a, b, d, a, d, c);
            }
          }
        }

        const fanGeo = new THREE.BufferGeometry();
        fanGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        fanGeo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        fanGeo.setIndex(indices);

        const fanMat = new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        st.beamGroup.add(new THREE.Mesh(fanGeo, fanMat));
      }
    }

    // Discrete 3D volumetric diffracted rays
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
          m === 0 ? 0.068 : 0.05,
          col,
          m === 0 ? 1.05 : 0.85,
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
          0.032,
          col,
          power,
          ((m + maxM) * 0.11) % 1
        );
        addBeam(
          new THREE.Vector3(gratingX, opticalY, 0.16),
          new THREE.Vector3(screenX - 0.02, opticalY, zTarget),
          0.032,
          col,
          power
        );
      }
    }

    // Paint high-resolution live spectrum + millimeter scale bar onto 3D observation screen
    const sCtx = st.screenCanvas.getContext("2d")!;
    const sw = st.screenCanvas.width;
    const sh = st.screenCanvas.height;
    sCtx.fillStyle = "#040406";
    sCtx.fillRect(0, 0, sw, sh);

    // Top millimeter graduation ticks on the 3D screen itself
    sCtx.fillStyle = "rgba(255,255,255,0.22)";
    sCtx.font = "500 16px Inter, sans-serif";
    sCtx.textAlign = "center";
    for (let i = 0; i <= 10; i++) {
      const tx = (i / 10) * sw;
      sCtx.fillRect(tx, 0, 2, i % 5 === 0 ? 22 : 12);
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
      // Map each wavelength onto the exact physical +1 order grating position on the 3D screen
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
      // Faint 0th-order white central beam hit at screen center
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

  if (webglError) {
    return <div className="callout">{webglError}</div>;
  }

  return (
    <div style={{ position: "relative" }}>
      <div ref={hostRef} style={{ width: "100%", height: 440, cursor: "grab" }} />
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
          pointerEvents: "none"
        }}
      >
        <div
          style={{
            display: "inline-flex",
            gap: 3,
            padding: 3,
            borderRadius: 9,
            background: "rgba(9, 9, 11, 0.78)",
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

        <button
          type="button"
          onClick={() => setShowCurtain((v) => !v)}
          style={{
            height: 32,
            padding: "0 11px",
            borderRadius: 9,
            border: "1px solid rgba(255, 255, 255, 0.14)",
            background: showCurtain ? "rgba(250, 250, 250, 0.92)" : "rgba(9, 9, 11, 0.78)",
            color: showCurtain ? "#09090b" : "#d4d4d8",
            fontSize: 12,
            fontWeight: 500,
            cursor: "pointer",
            pointerEvents: "auto"
          }}
        >
          {showCurtain ? "色散光幕：开" : "色散光幕：关"}
        </button>
      </div>
      <div className="viewport-footer">
        <span>左键 360° 环绕 · 滚轮缩放 · 狭缝千分尺与观测屏导轨随参数实时联动</span>
        <span>
          <strong>L = {config.screenDistanceMm} mm</strong> · 狭缝{" "}
          <strong>{config.slitWidthMm.toFixed(2)} mm</strong> · 光栅{" "}
          <strong>{config.grooveDensityPerMm} 条/mm</strong>
        </span>
      </div>
    </div>
  );
}
