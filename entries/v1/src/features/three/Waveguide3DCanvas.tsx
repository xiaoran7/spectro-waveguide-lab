import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { WaveguideChannelSpec } from "../../data/opticalCatalog";
import { wavelengthToRgb } from "../../physics/wavelengthColor";
import { computeWaveguideCoupling } from "../../physics/waveguide";
import type { WaveguideConfig } from "../../physics/types";

interface Waveguide3DCanvasProps {
  wgConfig: WaveguideConfig;
  channels: WaveguideChannelSpec[];
  enableDispersion: boolean;
  motionEnabled: boolean;
}

type WgCamPreset = "glasses" | "section" | "incoupler" | "eye";

const WG_CAMERAS: Record<WgCamPreset, { pos: [number, number, number]; target: [number, number, number]; label: string }> = {
  glasses: { pos: [2.4, 2.2, 7.6], target: [0, 0.1, 0], label: "眼镜 3D 全景" },
  section: { pos: [0.0, 6.8, 1.4], target: [0, 0.0, 0], label: "俯视全内反射" },
  incoupler: { pos: [-4.4, 1.5, 3.8], target: [-2.6, 0.1, 0], label: "耦入光栅特写" },
  eye: { pos: [1.6, 1.0, -5.6], target: [0.8, 0.0, 0.2], label: "人眼眼盒视角" }
};

function createSrgPatchTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, "rgba(129, 140, 248, 0.35)");
  grad.addColorStop(0.5, "rgba(56, 189, 248, 0.32)");
  grad.addColorStop(1, "rgba(52, 211, 153, 0.35)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
  ctx.lineWidth = 1;
  for (let x = 2; x < 128; x += 5) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }
  return new THREE.CanvasTexture(c);
}

function makeTube(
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
    depthWrite: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

export function Waveguide3DCanvas({
  wgConfig,
  channels,
  enableDispersion,
  motionEnabled
}: Waveguide3DCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [camPreset, setCamPreset] = useState<WgCamPreset>("glasses");
  const [webglError, setWebglError] = useState<string | null>(null);

  const motionRef = useRef(motionEnabled);
  motionRef.current = motionEnabled;

  const stateRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    renderer: THREE.WebGLRenderer;
    lensGroup: THREE.Group;
    rayGroup: THREE.Group;
    pulseGroup: THREE.Group;
    projectorGroup: THREE.Group;
    pulses: Array<{ mesh: THREE.Mesh; points: THREE.Vector3[]; offset: number }>;
    srgTex: THREE.CanvasTexture;
  } | null>(null);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    } catch {
      setWebglError("当前浏览器未启用 WebGL，可切换 2D 剖面视图继续使用。");
      return;
    }

    const width = container.clientWidth || 860;
    const height = 370;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0c0c0e");

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 60);
    camera.position.set(...WG_CAMERAS.glasses.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...WG_CAMERAS.glasses.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 2.8;
    controls.maxDistance = 16;

    scene.add(new THREE.AmbientLight("#e4e4e7", 0.65));
    const key = new THREE.DirectionalLight("#ffffff", 1.25);
    key.position.set(5, 8, 7);
    scene.add(key);
    const back = new THREE.DirectionalLight("#94a3b8", 0.65);
    back.position.set(-5, 4, -6);
    scene.add(back);

    // Subtle dark studio ground grid for spatial orientation
    const grid = new THREE.GridHelper(16, 24, "#27272a", "#18181b");
    grid.position.y = -1.95;
    scene.add(grid);

    // AR Smart Glasses sleek titanium frame silhouette around the active right waveguide lens
    const frameMat = new THREE.MeshStandardMaterial({
      color: "#27272a",
      metalness: 0.82,
      roughness: 0.25
    });

    // Top rim + temple arm + nose bridge accent
    const topRim = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.14, 0.26), frameMat);
    topRim.position.set(0, 1.32, 0);
    const botRim = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.1, 0.22), frameMat);
    botRim.position.set(0, -1.32, 0);
    const leftSideRim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.74, 0.26), frameMat);
    leftSideRim.position.set(-3.45, 0, 0);
    const rightSideRim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.74, 0.26), frameMat);
    rightSideRim.position.set(3.45, 0, 0);

    // Temple arm extending backward toward micro-projector
    const templeArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 4.2), frameMat);
    templeArm.position.set(-3.55, 0.72, -2.0);
    scene.add(topRim, botRim, leftSideRim, rightSideRim, templeArm);

    // Micro-LED light engine projector mounted near temple side
    const projectorGroup = new THREE.Group();
    projectorGroup.position.set(-2.55, 0, 1.45);
    const projBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.44, 0.72),
      new THREE.MeshStandardMaterial({ color: "#3f3f46", metalness: 0.7, roughness: 0.3 })
    );
    const projLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.18, 20),
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        emissive: "#e4e4e7",
        emissiveIntensity: 1.4
      })
    );
    projLens.rotation.x = Math.PI / 2;
    projLens.position.z = -0.36;
    projectorGroup.add(projBody, projLens);
    scene.add(projectorGroup);

    // Semi-transparent schematic human eyeball behind the EPE out-coupler (z = -2.2)
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(1.55, 0, -2.25);
    const eyeball = new THREE.Mesh(
      new THREE.SphereGeometry(0.72, 24, 24),
      new THREE.MeshPhysicalMaterial({
        color: "#e4e4e7",
        transparent: true,
        opacity: 0.22,
        roughness: 0.15
      })
    );
    const iris = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.3, 24),
      new THREE.MeshBasicMaterial({ color: "#38bdf8", side: THREE.DoubleSide })
    );
    iris.position.z = 0.71;
    const pupil = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 20),
      new THREE.MeshBasicMaterial({ color: "#09090b", side: THREE.DoubleSide })
    );
    pupil.position.z = 0.72;
    eyeGroup.add(eyeball, iris, pupil);
    scene.add(eyeGroup);

    const lensGroup = new THREE.Group();
    const rayGroup = new THREE.Group();
    const pulseGroup = new THREE.Group();
    scene.add(lensGroup, rayGroup, pulseGroup);

    const srgTex = createSrgPatchTexture();

    stateRef.current = {
      scene,
      camera,
      controls,
      renderer,
      lensGroup,
      rayGroup,
      pulseGroup,
      projectorGroup,
      pulses: [],
      srgTex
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

      const st = stateRef.current;
      if (st && motionRef.current && !prefersReduced) {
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
      } else if (st) {
        for (const p of st.pulses) p.mesh.visible = false;
      }

      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      srgTex.dispose();
      renderer.dispose();
      stateRef.current = null;
    };
  }, []);

  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;
    const c = WG_CAMERAS[camPreset];
    st.camera.position.set(...c.pos);
    st.controls.target.set(...c.target);
    st.controls.update();
  }, [camPreset]);

  // Rebuild 3D waveguide glass slab(s) & internal TIR zigzag rays whenever parameters change
  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;

    const clearGroup = (g: THREE.Group) => {
      while (g.children.length > 0) {
        const obj = g.children[0] as THREE.Mesh;
        g.remove(obj);
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material?.dispose();
      }
    };
    clearGroup(st.lensGroup);
    clearGroup(st.rayGroup);
    clearGroup(st.pulseGroup);
    st.pulses = [];

    // Visual 3D thickness scaled cleanly so internal zigzag reflections are unmistakably clear
    const totalSlabDepth = 0.42 + wgConfig.substrateThicknessMm * 0.48;
    const lensWidth = 6.72;
    const lensHeight = 2.48;

    const glassMatBase = new THREE.MeshPhysicalMaterial({
      color: "#f4f4f5",
      transparent: true,
      opacity: 0.16,
      roughness: 0.06,
      metalness: 0.04,
      clearcoat: 1,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    if (wgConfig.multiLayerMode) {
      // Three distinct stacked glass waveguide plates for B / G / R channels
      const layerDepth = totalSlabDepth / 3 - 0.03;
      [-1, 0, 1].forEach((slot) => {
        const plate = new THREE.Mesh(
          new THREE.BoxGeometry(lensWidth, lensHeight, layerDepth),
          glassMatBase.clone()
        );
        plate.position.z = slot * (layerDepth + 0.045);
        st.lensGroup.add(plate);
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(lensWidth, lensHeight, layerDepth)),
          new THREE.LineBasicMaterial({ color: "rgba(255,255,255,0.22)", transparent: true, opacity: 0.28 })
        );
        edges.position.z = plate.position.z;
        st.lensGroup.add(edges);
      });
    } else {
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(lensWidth, lensHeight, totalSlabDepth),
        glassMatBase
      );
      st.lensGroup.add(slab);
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(lensWidth, lensHeight, totalSlabDepth)),
        new THREE.LineBasicMaterial({ color: "#e4e4e7", transparent: true, opacity: 0.32 })
      );
      st.lensGroup.add(edges);
    }

    // In-coupler SRG patch (front face, left/temple side) & EPE out-coupler patch (back face, right/eye side)
    const inPatch = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 1.05),
      new THREE.MeshBasicMaterial({ map: st.srgTex, transparent: true, side: THREE.DoubleSide })
    );
    inPatch.position.set(-2.55, 0, totalSlabDepth / 2 + 0.012);
    const outPatch = new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 1.35),
      new THREE.MeshBasicMaterial({ map: st.srgTex, transparent: true, side: THREE.DoubleSide })
    );
    outPatch.position.set(1.55, 0, -(totalSlabDepth / 2 + 0.012));
    st.lensGroup.add(inPatch, outPatch);

    // Orient micro-projector toward in-coupler according to theta_i
    const inX = -2.55;
    const frontZ = totalSlabDepth / 2;
    const incRad = (wgConfig.incidentAngleDeg * Math.PI) / 180;
    const projDist = 1.6;
    const projPos = new THREE.Vector3(
      inX - projDist * Math.sin(incRad),
      0,
      frontZ + projDist * Math.cos(incRad)
    );
    st.projectorGroup.position.copy(projPos);
    st.projectorGroup.lookAt(inX, 0, frontZ);

    // White incident beam from micro-projector to in-coupler
    const inPoint = new THREE.Vector3(inX, 0, frontZ);
    st.rayGroup.add(makeTube(projPos, inPoint, 0.04, new THREE.Color("#fafafa"), 0.82));

    // Trace exact 3D TIR zigzag rays for each RGB channel
    const propSpanX = 5.05; // maps propagationLengthMm across glass width from inX to out-coupler right edge
    const outZoneStartX = 0.52;

    channels.forEach((ch, chIdx) => {
      const coupling = computeWaveguideCoupling(ch.wavelengthNm, wgConfig, enableDispersion);
      if (coupling.status === "evanescent" || coupling.rayPoints.length < 2) return;

      const rgb = wavelengthToRgb(ch.wavelengthNm, 1);
      const col = new THREE.Color(rgb.r / 255, rgb.g / 255, rgb.b / 255);

      // In 3-layer mode, each channel propagates inside its dedicated glass layer slab along Z;
      // in single-layer mode, all 3 bounce between frontZ and -frontZ with tiny vertical Y offset for legibility
      const layerDepth = totalSlabDepth / 3 - 0.03;
      const layerCenterZ = wgConfig.multiLayerMode ? (chIdx - 1) * (layerDepth + 0.045) : 0;
      const halfZ = wgConfig.multiLayerMode ? layerDepth / 2 : totalSlabDepth / 2;
      const rayY = wgConfig.multiLayerMode ? (chIdx - 1) * 0.16 : (chIdx - 1) * 0.12;

      const pts3D = coupling.rayPoints.map((pt) => {
        const x3 = inX + (pt.xMm / wgConfig.propagationLengthMm) * propSpanX;
        // yMm = 0 -> front surface (+halfZ), yMm = t -> back surface (-halfZ)
        const normDepth = pt.yMm / Math.max(0.01, wgConfig.substrateThicknessMm);
        const z3 = layerCenterZ + halfZ - normDepth * (2 * halfZ);
        return new THREE.Vector3(x3, rayY, z3);
      });

      for (let i = 0; i < pts3D.length - 1; i++) {
        st.rayGroup.add(
          makeTube(pts3D[i], pts3D[i + 1], 0.026, col, coupling.trappedByTir ? 0.88 : 0.35)
        );
      }

      if (!coupling.trappedByTir) {
        // Show leaked ray escaping out the back face of glass
        const last = pts3D[pts3D.length - 1];
        const leakedEnd = last.clone().add(new THREE.Vector3(0.45, 0, -1.2));
        st.rayGroup.add(makeTube(last, leakedEnd, 0.022, col, 0.3));
      } else {
        // Animated photon dot along 3D zigzag trajectory
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(0.052, 10, 10),
          new THREE.MeshBasicMaterial({ color: col })
        );
        st.pulseGroup.add(dot);
        st.pulses.push({ mesh: dot, points: pts3D, offset: chIdx * 0.22 });

        // EPE out-coupled beams shooting backward into the eye pupil
        const backHits = pts3D.filter((p) => p.x >= outZoneStartX && p.z <= layerCenterZ - halfZ + 0.06);
        const emitters = backHits.length > 0 ? backHits : [pts3D[pts3D.length - 1]];
        emitters.forEach((origin, eIdx) => {
          const exitEnd = new THREE.Vector3(
            origin.x + 1.55 * Math.sin(incRad),
            rayY * 0.4,
            -(totalSlabDepth / 2 + 1.55 * Math.cos(incRad))
          );
          st.rayGroup.add(
            makeTube(origin, exitEnd, 0.024, col, Math.max(0.42, 0.88 - eIdx * 0.16))
          );
        });
      }
    });
  }, [wgConfig, channels, enableDispersion]);

  if (webglError) {
    return <div className="callout">{webglError}</div>;
  }

  return (
    <div style={{ position: "relative" }}>
      <div ref={hostRef} style={{ width: "100%", height: 370, cursor: "grab" }} />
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
        {(Object.keys(WG_CAMERAS) as WgCamPreset[]).map((key) => (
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
            {WG_CAMERAS[key].label}
          </button>
        ))}
      </div>
      <div className="viewport-footer">
        <span>3D AR 镜片可自由旋转缩放 · 切换「三层分色」可观察三片独立玻璃波导层</span>
        <span>
          Cauchy 色散：<strong>{enableDispersion ? "已开启" : "关闭"}</strong> · θᵢ ={" "}
          <strong>{wgConfig.incidentAngleDeg}°</strong>
        </span>
      </div>
    </div>
  );
}
