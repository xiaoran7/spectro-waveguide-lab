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

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number]; label: string }> = {
  orbit: { pos: [5.2, 4.6, 8.8], target: [0.6, 0.9, 0], label: "3D 环绕" },
  top: { pos: [0.8, 11.2, 0.01], target: [0.8, 0.9, 0], label: "俯视光路" },
  detector: { pos: [-1.5, 2.2, 6.2], target: [4.2, 1.1, 0.6], label: "观察屏正面" },
  grating: { pos: [0.6, 2.4, 3.8], target: [-0.8, 1.1, 0], label: "光栅特写" }
};

function createBreadboardTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#16161a";
  ctx.fillRect(0, 0, c.width, c.height);

  // Anodized optical breadboard M6 mounting grid holes
  for (let x = 16; x < c.width; x += 24) {
    for (let y = 16; y < c.height; y += 24) {
      ctx.fillStyle = "#0a0a0d";
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

function createGratingLinesTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "rgba(220, 232, 255, 0.16)";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.48)";
  ctx.lineWidth = 1;
  for (let x = 2; x < 128; x += 4) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createBeamCylinder(
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius: number,
  color: THREE.Color,
  opacity: number
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = Math.max(0.001, dir.length());
  const geo = new THREE.CylinderGeometry(radius, radius, len, 10, 1, true);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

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
  const [webglError, setWebglError] = useState<string | null>(null);

  // Refs to mutable Three.js scene objects updated smoothly without recreating WebGL context
  const sceneRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    renderer: THREE.WebGLRenderer;
    beamGroup: THREE.Group;
    pulseGroup: THREE.Group;
    slitLeft: THREE.Mesh;
    slitRight: THREE.Mesh;
    absorptionCell: THREE.Group;
    screenAssembly: THREE.Group;
    detectorFrame: THREE.LineSegments;
    screenTexture: THREE.CanvasTexture;
    screenCanvas: HTMLCanvasElement;
    lampBulbMat: THREE.MeshStandardMaterial;
    lampLight: THREE.PointLight;
    pulses: Array<{ mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; offset: number }>;
  } | null>(null);

  const motionRef = useRef(motionEnabled);
  motionRef.current = motionEnabled;

  // 1. Initialize Three.js WebGL scene once
  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    } catch {
      setWebglError("当前浏览器未启用 WebGL，请切换回 2D 视图使用完整仿真功能。");
      return;
    }

    const width = container.clientWidth || 860;
    const height = 380;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0c0c0e");
    scene.fog = new THREE.FogExp2("#0c0c0e", 0.028);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 80);
    camera.position.set(...CAMERA_PRESETS.orbit.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.orbit.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 2.6;
    controls.maxDistance = 19;
    controls.maxPolarAngle = Math.PI * 0.49;

    // Studio three-point lighting
    scene.add(new THREE.AmbientLight("#e4e4e7", 0.55));
    const keyLight = new THREE.DirectionalLight("#ffffff", 1.1);
    keyLight.position.set(6, 10, 8);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight("#a1a1aa", 0.55);
    rimLight.position.set(-8, 6, -6);
    scene.add(rimLight);

    // Optical breadboard table
    const breadTex = createBreadboardTexture();
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(15.5, 0.28, 7.6),
      new THREE.MeshStandardMaterial({
        map: breadTex,
        metalness: 0.45,
        roughness: 0.55
      })
    );
    table.position.set(0.8, -0.14, 0);
    scene.add(table);

    // Metallic optical rail along X axis
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(13.2, 0.08, 0.46),
      new THREE.MeshStandardMaterial({ color: "#27272a", metalness: 0.78, roughness: 0.3 })
    );
    rail.position.set(0.6, 0.04, 0);
    scene.add(rail);

    const metalMat = new THREE.MeshStandardMaterial({
      color: "#3f3f46",
      metalness: 0.72,
      roughness: 0.32
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: "#18181b",
      metalness: 0.6,
      roughness: 0.42
    });

    const addMountPost = (x: number, heightVal = 0.72) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, heightVal, 14), metalMat);
      post.position.set(x, heightVal / 2, 0);
      scene.add(post);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.58), darkMetalMat);
      base.position.set(x, 0.08, 0);
      scene.add(base);
    };

    const opticalY = 1.15;

    // 1. Light Source Lamp Housing (x = -5.4)
    addMountPost(-5.4, 0.85);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.85, 0.85), darkMetalMat);
    housing.position.set(-5.55, opticalY, 0);
    scene.add(housing);
    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      emissive: "#ffffff",
      emissiveIntensity: 2.2,
      roughness: 0.2
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 18), lampBulbMat);
    bulb.position.set(-5.05, opticalY, 0);
    scene.add(bulb);
    const lampLight = new THREE.PointLight("#ffffff", 1.8, 7);
    lampLight.position.set(-4.9, opticalY, 0);
    scene.add(lampLight);

    // 2. Optional Quartz Absorption Cell (x = -4.3)
    const absorptionCell = new THREE.Group();
    absorptionCell.position.set(-4.3, opticalY, 0);
    const cellGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.95, 0.75),
      new THREE.MeshPhysicalMaterial({
        color: "#e0f2fe",
        transparent: true,
        opacity: 0.34,
        roughness: 0.08,
        metalness: 0.05,
        transmission: 0.65
      })
    );
    const cellStand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.66, 12), metalMat);
    cellStand.position.set(0, -0.82, 0);
    absorptionCell.add(cellGlass, cellStand);
    absorptionCell.visible = false;
    scene.add(absorptionCell);

    // 3. Dynamic Variable Entrance Slit (x = -3.3)
    addMountPost(-3.3, 0.7);
    const slitLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.65), darkMetalMat);
    const slitRight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.65), darkMetalMat);
    slitLeft.position.set(-3.3, opticalY, -0.36);
    slitRight.position.set(-3.3, opticalY, 0.36);
    scene.add(slitLeft, slitRight);

    // 4. Biconvex Glass Collimating Lens (x = -2.0)
    addMountPost(-2.0, 0.56);
    const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.05, 14, 36), metalMat);
    lensRing.position.set(-2.0, opticalY, 0);
    lensRing.rotation.y = Math.PI / 2;
    scene.add(lensRing);
    const lensGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 24, 24),
      new THREE.MeshPhysicalMaterial({
        color: "#f0f9ff",
        transparent: true,
        opacity: 0.42,
        roughness: 0.06,
        metalness: 0.02,
        clearcoat: 1
      })
    );
    lensGlass.scale.set(0.22, 1, 1);
    lensGlass.position.set(-2.0, opticalY, 0);
    scene.add(lensGlass);

    // 5. Diffraction Grating Plate (x = -0.8)
    addMountPost(-0.8, 0.52);
    const gratingFrame = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.45, 1.45), metalMat);
    gratingFrame.position.set(-0.8, opticalY, 0);
    scene.add(gratingFrame);
    const gratingTex = createGratingLinesTexture();
    const gratingGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 1.24, 1.24),
      new THREE.MeshPhysicalMaterial({
        map: gratingTex,
        color: "#e4e4e7",
        transparent: true,
        opacity: 0.58,
        roughness: 0.14,
        metalness: 0.2
      })
    );
    gratingGlass.position.set(-0.8, opticalY, 0);
    scene.add(gratingGlass);

    // 6. Movable Observation Screen + Live Spectrum Texture + CCD Window
    const screenAssembly = new THREE.Group();
    const screenCanvas = document.createElement("canvas");
    screenCanvas.width = 512;
    screenCanvas.height = 128;
    const screenTexture = new THREE.CanvasTexture(screenCanvas);

    const screenBack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.75, 5.8), darkMetalMat);
    screenBack.position.set(0.08, opticalY, 0);
    const screenFace = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 1.45),
      new THREE.MeshBasicMaterial({ map: screenTexture })
    );
    screenFace.position.set(-0.005, opticalY, 0);
    screenFace.rotation.y = -Math.PI / 2;

    const screenCarriage = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.72), metalMat);
    screenCarriage.position.set(0, 0.1, 0);
    const screenPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.55, 14), metalMat);
    screenPillar.position.set(0, 0.35, 0);

    // Glowing active CCD detector window outline on screen front
    const detGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.08, 1.38, 1.8));
    const detectorFrame = new THREE.LineSegments(
      detGeo,
      new THREE.LineBasicMaterial({ color: "#38bdf8" })
    );
    detectorFrame.position.set(-0.03, opticalY, 1.0);

    screenAssembly.add(screenBack, screenFace, screenCarriage, screenPillar, detectorFrame);
    screenAssembly.position.set(4.0, 0, 0);
    scene.add(screenAssembly);

    const beamGroup = new THREE.Group();
    const pulseGroup = new THREE.Group();
    scene.add(beamGroup, pulseGroup);

    sceneRef.current = {
      scene,
      camera,
      controls,
      renderer,
      beamGroup,
      pulseGroup,
      slitLeft,
      slitRight,
      absorptionCell,
      screenAssembly,
      detectorFrame,
      screenTexture,
      screenCanvas,
      lampBulbMat,
      lampLight,
      pulses: []
    };

    const resizeObserver = new ResizeObserver(() => {
      const nextW = container.clientWidth || 860;
      camera.aspect = nextW / height;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, height);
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

      const state = sceneRef.current;
      if (state && motionRef.current && !prefersReduced) {
        phase = (phase + 0.0085) % 1;
        for (const p of state.pulses) {
          const t = (phase + p.offset) % 1;
          p.mesh.position.lerpVectors(p.from, p.to, t);
          p.mesh.visible = true;
        }
      } else if (state) {
        for (const p of state.pulses) {
          p.mesh.visible = false;
        }
      }
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      breadTex.dispose();
      gratingTex.dispose();
      screenTexture.dispose();
      renderer.dispose();
      sceneRef.current = null;
    };
  }, []);

  // 2. Smoothly move camera when preset button clicked
  useEffect(() => {
    const state = sceneRef.current;
    if (!state) return;
    const p = CAMERA_PRESETS[camPreset];
    state.camera.position.set(...p.pos);
    state.controls.target.set(...p.target);
    state.controls.update();
  }, [camPreset]);

  // 3. Sync 3D physical optical elements, rays & live screen texture whenever parameters change
  useEffect(() => {
    const state = sceneRef.current;
    if (!state) return;

    const opticalY = 1.15;
    const gratingX = -0.8;
    // Physical L (100–300 mm) maps linearly to 3D screen rail X in [2.2, 6.2]
    const screenX = gratingX + 2.8 + ((config.screenDistanceMm - 100) / 200) * 4.2;
    state.screenAssembly.position.x = screenX;

    // Physical slit jaw gap responds to w_s
    const halfGap = 0.03 + config.slitWidthMm * 0.22;
    state.slitLeft.position.z = -(0.325 + halfGap);
    state.slitRight.position.z = 0.325 + halfGap;

    // Show 3D quartz absorption cell only in absorption mode
    state.absorptionCell.visible = mode === "absorption";

    // Lamp color
    const lampColorHex =
      mode === "double-slit"
        ? wavelengthToRgb(dsWavelengthNm, 1)
        : mode === "monochromatic"
          ? wavelengthToRgb(monoWavelengthNm, 1)
          : { r: 245, g: 246, b: 255 };
    const lampCol = new THREE.Color(
      lampColorHex.r / 255,
      lampColorHex.g / 255,
      lampColorHex.b / 255
    );
    state.lampBulbMat.color.copy(lampCol);
    state.lampBulbMat.emissive.copy(lampCol);
    state.lampLight.color.copy(lampCol);

    // Clear old 3D beams and dispose geometries/materials cleanly
    const clearGroup = (group: THREE.Group) => {
      while (group.children.length > 0) {
        const obj = group.children[0] as THREE.Mesh;
        group.remove(obj);
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material?.dispose();
      }
    };
    clearGroup(state.beamGroup);
    clearGroup(state.pulseGroup);
    state.pulses = [];

    const addBeam = (
      from: THREE.Vector3,
      to: THREE.Vector3,
      radius: number,
      color: THREE.Color,
      opacity: number,
      pulseOffset?: number
    ) => {
      state.beamGroup.add(createBeamCylinder(from, to, radius, color, opacity));
      if (pulseOffset !== undefined) {
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(Math.max(0.036, radius * 1.35), 10, 10),
          new THREE.MeshBasicMaterial({ color })
        );
        state.pulseGroup.add(dot);
        state.pulses.push({ mesh: dot, from: from.clone(), to: to.clone(), offset: pulseOffset });
      }
    };

    // Incident collimated optical path: Source -> Slit -> Lens -> Grating
    const pSource = new THREE.Vector3(-5.05, opticalY, 0);
    const pSlit = new THREE.Vector3(-3.3, opticalY, 0);
    const pLens = new THREE.Vector3(-2.0, opticalY, 0);
    const pGrating = new THREE.Vector3(gratingX, opticalY, 0);

    addBeam(pSource, pSlit, 0.055, lampCol, 0.65, 0.0);
    addBeam(pSlit, pLens, 0.08, lampCol, 0.42);
    addBeam(pLens, pGrating, Math.min(0.32, 0.1 + config.illuminatedWidthMm * 0.015), lampCol, 0.34, 0.45);

    // Physical mapping from screen mm to 3D screen Z coordinate (screen spans ±2.75 units)
    const maxDisplayMm = Math.max(125, config.detectorCenterMm + config.detectorWidthMm * 0.72);
    const mmToZ = (mm: number) =>
      Math.max(-2.72, Math.min(2.72, (mm / maxDisplayMm) * 2.68));

    // Update 3D active CCD detector frame position & width
    state.detectorFrame.visible = mode === "multi-wavelength";
    if (mode === "multi-wavelength") {
      const zLow = mmToZ(config.detectorCenterMm - config.detectorWidthMm / 2);
      const zHigh = mmToZ(config.detectorCenterMm + config.detectorWidthMm / 2);
      const zSpan = Math.max(0.25, Math.abs(zHigh - zLow));
      state.detectorFrame.position.z = (zLow + zHigh) / 2;
      state.detectorFrame.scale.set(1, 1, zSpan / 1.8);
    }

    // Generate true physical diffracted 3D rays
    if (mode === "multi-wavelength" || mode === "absorption") {
      const sampleWls = Array.from({ length: 9 }, (_, i) => 395 + i * 45);
      const rays =
        mode === "absorption"
          ? sampleWls.map((wl) => ({
              wl,
              intensity: absorptionMedium.lines.some((l) => Math.abs(l.wavelengthNm - wl) < 12)
                ? 0.25
                : 0.9
            }))
          : activeSource.lines && activeSource.lines.length > 0
            ? activeSource.lines.map((l) => ({ wl: l.wavelengthNm, intensity: l.intensity }))
            : sampleWls.map((wl) => ({ wl, intensity: 0.8 }));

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
              ? { r: 235, g: 238, b: 245 }
              : wavelengthToRgb(item.wl, Math.max(0.45, item.intensity));
          const col = new THREE.Color(rgb.r / 255, rgb.g / 255, rgb.b / 255);
          addBeam(
            pGrating,
            new THREE.Vector3(screenX - 0.02, opticalY, zTarget),
            order === 0 ? 0.045 : 0.036,
            col,
            order === 0 ? 0.28 : 0.68,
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
          m === 0 ? 0.06 : 0.042,
          col,
          m === 0 ? 0.8 : 0.62,
          idx * 0.18
        );
      });
    } else {
      const rgb = wavelengthToRgb(dsWavelengthNm, 1);
      const col = new THREE.Color(rgb.r / 255, rgb.g / 255, rgb.b / 255);
      const deltaXMm = doubleSlitFringeSpacingMm(dsWavelengthNm, dsSeparationMm, dsDistanceMm);
      const maxM = Math.min(5, Math.max(1, Math.floor(5 / Math.max(0.05, deltaXMm))));
      for (let m = -maxM; m <= maxM; m++) {
        const zTarget = (m * deltaXMm / 5) * 2.55;
        const opacity = Math.max(0.2, 0.72 - Math.abs(m) * 0.1);
        addBeam(
          new THREE.Vector3(gratingX, opticalY, -0.14),
          new THREE.Vector3(screenX - 0.02, opticalY, zTarget),
          0.028,
          col,
          opacity,
          ((m + maxM) * 0.11) % 1
        );
        addBeam(
          new THREE.Vector3(gratingX, opticalY, 0.14),
          new THREE.Vector3(screenX - 0.02, opticalY, zTarget),
          0.028,
          col,
          opacity
        );
      }
    }

    // Paint live physical spectrum strip directly onto the 3D observation screen CanvasTexture
    const sCtx = state.screenCanvas.getContext("2d")!;
    const sw = state.screenCanvas.width;
    const sh = state.screenCanvas.height;
    sCtx.fillStyle = "#050507";
    sCtx.fillRect(0, 0, sw, sh);

    if (mode === "multi-wavelength") {
      // Map each detector pixel coordinate onto the 3D screen texture width (-maxDisplayMm .. +maxDisplayMm)
      for (const s of simResult.samples) {
        if (s.intensity < 0.015) continue;
        // PlaneGeometry rotated -PI/2 maps +Z to left or right; align u with zTarget
        const u = 0.5 + (mmToZ(s.positionMm) / 5.6);
        const px = Math.floor(u * sw);
        if (px < 0 || px >= sw) continue;
        const wl = s.invertedWavelengthNm;
        if (wl !== null && wl >= 380 && wl <= 780) {
          const { r, g, b } = wavelengthToRgb(wl, Math.min(1, s.intensity));
          sCtx.fillStyle = `rgb(${r},${g},${b})`;
        } else {
          const lum = Math.round(245 * Math.min(1, s.intensity));
          sCtx.fillStyle = `rgb(${lum},${lum},${lum})`;
        }
        sCtx.fillRect(px, 14, 2, sh - 28);
      }
    } else if (mode === "absorption") {
      for (let i = 0; i < absorptionSamples.length; i++) {
        const s = absorptionSamples[i];
        const px = Math.floor((0.52 + (i / absorptionSamples.length) * 0.44) * sw);
        const { r, g, b } = wavelengthToRgb(s.wavelengthNm, Math.min(1, s.transmittedIntensity));
        sCtx.fillStyle = `rgb(${r},${g},${b})`;
        sCtx.fillRect(px, 14, 2, sh - 28);
      }
    } else if (mode === "double-slit") {
      for (let i = 0; i < doubleSlitSamples.length; i++) {
        const s = doubleSlitSamples[i];
        const px = Math.floor((i / doubleSlitSamples.length) * sw);
        const { r, g, b } = wavelengthToRgb(dsWavelengthNm, Math.min(1, s.intensity));
        sCtx.fillStyle = `rgb(${r},${g},${b})`;
        sCtx.fillRect(px, 14, 2, sh - 28);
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
        const u = 0.5 + mmToZ(pos.screenPositionMm) / 5.6;
        sCtx.fillStyle = `rgb(${r},${g},${b})`;
        sCtx.fillRect(Math.floor(u * sw) - 3, 14, 6, sh - 28);
      }
    }
    state.screenTexture.needsUpdate = true;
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
    dsDistanceMm
  ]);

  if (webglError) {
    return <div className="callout">{webglError}</div>;
  }

  return (
    <div style={{ position: "relative" }}>
      <div ref={hostRef} style={{ width: "100%", height: 380, cursor: "grab" }} />
      <div
        style={{
          position: "absolute",
          top: 12,
          left: 12,
          display: "inline-flex",
          gap: 4,
          padding: 3,
          borderRadius: 9,
          background: "rgba(9, 9, 11, 0.78)",
          backdropFilter: "blur(8px)",
          border: "1px solid rgba(255, 255, 255, 0.1)"
        }}
      >
        {(Object.keys(CAMERA_PRESETS) as CameraPreset[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setCamPreset(key)}
            style={{
              height: 26,
              padding: "0 9px",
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
      <div className="viewport-footer">
        <span>左键拖曳 360° 环绕 · 滚轮缩放 · 右键平移</span>
        <span>
          观察屏实时映射当前物理光谱（<strong>L = {config.screenDistanceMm} mm</strong> · 狭缝{" "}
          <strong>{config.slitWidthMm.toFixed(2)} mm</strong>）
        </span>
      </div>
    </div>
  );
}
