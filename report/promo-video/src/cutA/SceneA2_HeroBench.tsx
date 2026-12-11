// src/cutA/SceneA2_HeroBench.tsx
// Hero 3D Optical Bench spotlight showcase: roving spotlight -> 2.5D push-in -> 4x hi-res swap ->
// card levitation with overshoot + 2-lap spectral perimeter beam + 3D page-space annotation.

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CamKey, PageCam } from '../shared/PageCam';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';
import layout from '../live-layout.json';

const CARD = layout.dark.tab1.viewportBench; // { x: 225, y: 251, w: 1088, h: 561 }
const MCX = CARD.x + CARD.w / 2; // 769
const MCY = CARD.y + CARD.h / 2; // 531.5
const RADIUS = 14;

// Camera: full dark viewport -> 16f swing to left-side oblique hero view -> locked flat after reseat!
const CAM_KEYS: CamKey[] = [
  { frame: 0, cx: 960, cy: 540, zoom: 1.0, rotX: 0, rotY: 0, rotZ: 0, persp: 1400 },
  { frame: 28, cx: 960, cy: 540, zoom: 1.0, rotX: 0, rotY: 0, rotZ: 0, persp: 1400 },
  { frame: 44, cx: MCX + 100, cy: MCY + 12, zoom: 1.38, rotX: 6, rotY: 22, rotZ: 1.2, persp: 1400 },
  { frame: 145, cx: MCX + 100, cy: MCY + 12, zoom: 1.38, rotX: 6, rotY: 22, rotZ: 1.2, persp: 1400 },
];

const PUSH_EASE = Easing.bezier(0.35, 0, 0.2, 1);
const POP_EASE = Easing.bezier(0.2, 1.25, 0.3, 1);
const RESEAT_EASE = Easing.bezier(0.4, 0, 0.3, 1.05);

export const SceneA2_HeroBench: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();

  const fadeIn = interpolate(frame, [0, 8], [0, 1], CLAMP);

  // Roving spotlight: 4 deterministic waypoints across dark Tab 1 before locking onto 3D Optical Bench
  const spotEase = Easing.bezier(0.4, 0, 0.3, 1);
  const spotX = interpolate(frame, [0, 8, 16, 22, 28, 44], [78, 78, 22, 55, 42, 46], {
    ...CLAMP,
    easing: spotEase,
  });
  const spotY = interpolate(frame, [0, 8, 16, 22, 28, 44], [24, 24, 68, 30, 50, 50], {
    ...CLAMP,
    easing: spotEase,
  });
  const spotOn = interpolate(frame, [0, 8], [0, 1], CLAMP);

  const poolBase = interpolate(frame, [20, 28, 44], [760, 540, 480], {
    ...CLAMP,
    easing: Easing.bezier(0.4, 0, 0.3, 1),
  });
  const poolPulse = interpolate(frame, [28, 32, 37], [0, 0.06, 0], CLAMP);
  const poolRx = poolBase * (1 + poolPulse);
  const poolRy = poolBase * 0.72 * (1 + poolPulse);
  const vignette = interpolate(frame, [18, 28, 44], [0.22, 0.44, 0.56], CLAMP);

  // Hero card levitation arc: rise 44..54 (10f overshoot) -> hover 54..108 (54f sin bob) -> reseat 108..126 (18f)
  // True static rest: 126..145 (19f+)
  const rise = interpolate(frame, [44, 54], [0, 1], { ...CLAMP, easing: POP_EASE });
  const reseat = interpolate(frame, [108, 126], [0, 1], { ...CLAMP, easing: RESEAT_EASE });
  const lift = rise * (1 - reseat);
  const bob = Math.sin(((frame - 54) / 40) * Math.PI * 2) * 3.5 * lift;
  const z = 82 * lift + bob;
  const landed = frame >= 126;

  const press = interpolate(frame, [122, 125, 126], [1, 0.996, 1], CLAMP);

  // 4x hi-res element capture crossfade over 6f during push-in (Q2)
  const hiresIn = interpolate(frame, [28, 34], [0, 1], CLAMP);

  // Vacated slot outline
  const slotVis = Math.min(1, rise * 2) * (1 - reseat);
  const landPulse = interpolate(frame, [122, 126, 130], [0, 1, 0], CLAMP);
  const slotEdge = Math.min(1, 0.45 * (1 - reseat)) + landPulse * 0.55;

  // Perimeter scan beam: TWO laps (Lap 1 fast bright, Lap 2 slower weaker) — Q4 single hero scan
  const beam1Prog = interpolate(frame, [56, 70], [0, 1], CLAMP);
  const beam1On = frame >= 55 && frame <= 71;
  const beam2Prog = interpolate(frame, [76, 96], [0, 1], {
    ...CLAMP,
    easing: Easing.bezier(0.4, 0, 0.4, 1),
  });
  const beam2On = frame >= 75 && frame <= 97;
  const beamTrail = interpolate(frame, [96, 108], [0.35, 0], CLAMP);

  const bw = CARD.w + 6;
  const bh = CARD.h + 6;

  // 3D floating page-space annotation to the RIGHT of the hero bench (C3: same 3D space!)
  const noteIn = interpolate(frame, [56, 66], [0, 1], {
    ...CLAMP,
    easing: Easing.bezier(0.2, 0.75, 0.3, 1),
  });
  const noteOut = interpolate(frame, [112, 122], [1, 0], CLAMP);
  const noteVis = noteIn * noteOut;
  const noteZ = 76 + Math.sin(((frame - 56) / 44) * Math.PI * 2) * 3;
  const hl = interpolate(frame, [68, 80], [0, 1], {
    ...CLAMP,
    easing: Easing.bezier(0.3, 0, 0.2, 1),
  });

  const outFade = interpolate(frame, [duration - 6, duration], [1, 0], CLAMP);

  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.dark.bg, opacity: fadeIn * outFade }}>
      <PageCam
        src="textures/live/dark-tab1-viewport.png"
        pageH={1080}
        keys={CAM_KEYS}
        bg={PALETTE.dark.bg}
        ease={PUSH_EASE}
      >
        <div style={{ transformStyle: 'preserve-3d' }}>
          {/* Base-plane darkroom spotlight dimming (sits at Z=1px so levitating hero bench & 3D note stay 100% luminous!) */}
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: 1920,
              height: 1080,
              background: `radial-gradient(${poolRx}px ${poolRy}px at ${spotX}% ${spotY}%, rgba(255,255,255,0.04), rgba(9,9,11,0.28) 46%, rgba(5,5,7,${Math.min(0.76, vignette * 1.15) * spotOn}) 100%)`,
              transform: 'translateZ(1px)',
              pointerEvents: 'none',
              opacity: spotOn,
            }}
          />

          {/* Vacated slot outline */}
          {slotVis > 0.02 ? (
            <div
              style={{
                position: 'absolute',
                left: CARD.x - 2,
                top: CARD.y - 2,
                width: CARD.w + 4,
                height: CARD.h + 4,
                background: '#09090b',
                borderRadius: RADIUS,
                border: `1.5px solid rgba(56, 189, 248, ${slotEdge})`,
                boxShadow: `inset 0 0 28px rgba(56, 189, 248, ${0.14 * slotEdge})`,
                opacity: slotVis,
              }}
            />
          ) : null}

          {/* Levitating 3D Optical Bench Card */}
          <div
            style={{
              position: 'absolute',
              left: CARD.x,
              top: CARD.y,
              width: CARD.w,
              height: CARD.h,
              transform: `translateZ(${z}px) scale(${press})`,
              transformOrigin: 'center center',
              transformStyle: 'preserve-3d',
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: RADIUS,
                overflow: 'hidden',
                boxShadow: landed
                  ? 'none'
                  : `0 ${10 * lift}px ${16 + 18 * lift}px rgba(0,0,0,${0.48 * lift}), 0 ${46 * lift}px ${86 * lift}px rgba(0,0,0,${0.55 * lift})`,
              }}
            >
              <Img
                src={staticFile('textures/live/dark-tab1-bench-4x.png')}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  display: 'block',
                  opacity: hiresIn,
                }}
              />
              {/* Restrained top specular sheen, clipped inside border-radius (Q4) */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background:
                    'linear-gradient(155deg, rgba(255,255,255,0.12), transparent 36%)',
                  opacity: lift,
                  pointerEvents: 'none',
                }}
              />
            </div>

            {/* Perimeter scan beam (2 laps, clipped around rounded rect) */}
            {(beam1On || beam2On) && lift > 0.4 ? (
              <svg
                width={bw}
                height={bh}
                viewBox={`0 0 ${bw} ${bh}`}
                style={{
                  position: 'absolute',
                  left: -3,
                  top: -3,
                  overflow: 'visible',
                  pointerEvents: 'none',
                  opacity: beam1On ? 1 : 0.62,
                  filter:
                    'drop-shadow(0 0 7px rgba(56,189,248,0.85)) drop-shadow(0 0 18px rgba(96,165,250,0.45))',
                }}
              >
                <defs>
                  <linearGradient id="beam-spec" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#60a5fa" />
                    <stop offset="50%" stopColor="#34d399" />
                    <stop offset="100%" stopColor="#fbbf24" />
                  </linearGradient>
                </defs>
                <rect
                  x={2}
                  y={2}
                  width={bw - 4}
                  height={bh - 4}
                  rx={RADIUS}
                  fill="none"
                  stroke="url(#beam-spec)"
                  strokeWidth={beam1On ? 5 : 3.5}
                  strokeLinecap="round"
                  pathLength={1}
                  strokeDasharray="0.14 1"
                  strokeDashoffset={-(beam1On ? beam1Prog : beam2Prog)}
                />
                <rect
                  x={2}
                  y={2}
                  width={bw - 4}
                  height={bh - 4}
                  rx={RADIUS}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={beam1On ? 2.2 : 1.5}
                  strokeLinecap="round"
                  pathLength={1}
                  strokeDasharray="0.14 1"
                  strokeDashoffset={-(beam1On ? beam1Prog : beam2Prog)}
                />
              </svg>
            ) : null}

            {beamTrail > 0.01 ? (
              <div
                style={{
                  position: 'absolute',
                  inset: -2,
                  borderRadius: RADIUS + 2,
                  border: '1.5px solid rgba(56,189,248,0.85)',
                  opacity: beamTrail,
                  pointerEvents: 'none',
                }}
              />
            ) : null}
          </div>
        </div>

        {/* 3D floating page-space annotation (C3: opaque high-contrast card above spotlight plane, Q11 >= 32px!) */}
        {frame >= 56 && frame <= 124 ? (
          <div style={{ transformStyle: 'preserve-3d', pointerEvents: 'none' }}>
            <div
              style={{
                position: 'absolute',
                left: CARD.x + CARD.w + 22,
                top: CARD.y + 124,
                width: 386,
                padding: '24px 28px',
                borderRadius: 16,
                background: '#09090b',
                border: '1.5px solid rgba(56, 189, 248, 0.58)',
                boxShadow: '0 24px 58px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255,255,255,0.12)',
                transform: `translateZ(${noteZ}px) translateY(${(1 - noteIn) * 24}px)`,
                opacity: noteVis,
                filter: `blur(${(1 - noteIn) * 4}px)`,
                fontFamily: FONT_SANS,
              }}
            >
              <div
                style={{
                  fontSize: 44,
                  fontWeight: 700,
                  color: '#ffffff',
                  lineHeight: 1.2,
                  letterSpacing: '-0.02em',
                }}
              >
                3D 精密光路
              </div>
              <div style={{ position: 'relative', display: 'inline-block', marginTop: 10 }}>
                <div
                  style={{
                    position: 'absolute',
                    left: -6,
                    top: '8%',
                    bottom: '6%',
                    width: `calc(${hl} * (100% + 12px))`,
                    background: 'rgba(56, 189, 248, 0.30)',
                    borderLeft: '3px solid #38bdf8',
                    borderRadius: 6,
                  }}
                />
                <div
                  style={{
                    position: 'relative',
                    fontSize: 40,
                    fontWeight: 700,
                    color: '#e0f2fe',
                    lineHeight: 1.2,
                  }}
                >
                  物理方程实算
                </div>
              </div>
              <div
                style={{
                  marginTop: 16,
                  fontSize: 30,
                  fontWeight: 600,
                  color: '#e4e4e7',
                  letterSpacing: '0.01em',
                  whiteSpace: 'nowrap',
                }}
              >
                d sin θ = mλ · 实时渲染
              </div>
            </div>
          </div>
        ) : null}
      </PageCam>
    </AbsoluteFill>
  );
};
