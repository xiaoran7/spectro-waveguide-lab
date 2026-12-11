// src/cutA/SceneA7_ExplodedAR.tsx
// Shot Card: camera/space-camera-moves (style: exploded-view, faithful to ExplodedView.tsx)
// Uses REAL captured dark Tab 5 AR Smart Glasses modular layers at their exact layout.json coords:
// 22f tilted establish -> staggered 3f ease-out-back(1.7) Z-axis explosion (90..310px) with cast
// drop shadows & depth lighting -> 58f readable hover -> reverse ease-in assembly -> 2f exponential
// impact screen shake (13*exp(-t/1.3)) -> >= 32f crisp static hold!

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';
import layout from '../live-layout.json';

const B = layout.dark.tab5.fullBoxes;

const EXPLODE = 20;
const ASSEMBLE = 114;
const STAGGER = 4;
const N = 5;
const CLOSE = ASSEMBLE + (N - 1) * STAGGER + 12; // 142 -> shake 142..149 -> static hold 149..174

type LayerSpec = {
  key: string;
  file: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  order: number;
  radius: number;
};

// Exact pixel positions mapped cleanly inside 1920x1080 hero stage (shifted slightly upward so HUD fits!)
const Y_SHIFT = -110;
const LAYERS: LayerSpec[] = [
  {
    key: 'header',
    file: 'dark-tab5-nav.png',
    x: B.header.x,
    y: 0,
    w: 1920,
    h: B.header.h,
    z: 90,
    order: 0,
    radius: 0,
  },
  {
    key: 'metrics',
    file: 'dark-tab5-metrics.png',
    x: B.metrics.x,
    y: B.metrics.y + Y_SHIFT + 40,
    w: B.metrics.w,
    h: B.metrics.h,
    z: 170,
    order: 1,
    radius: 14,
  },
  {
    key: 'inspector',
    file: 'dark-tab5-inspector.png',
    x: B.inspector.x,
    y: B.inspector.y + Y_SHIFT + 40,
    w: B.inspector.w,
    h: B.inspector.h,
    z: 140,
    order: 2,
    radius: 14,
  },
  {
    key: 'ar3d',
    file: 'dark-tab5-3d-4x.png',
    x: B.ar3dPanel.x,
    y: B.ar3dPanel.y + Y_SHIFT + 40,
    w: B.ar3dPanel.w,
    h: B.ar3dPanel.h,
    z: 300, // closest hero layer!
    order: 3,
    radius: 16,
  },
  {
    key: 'hud',
    file: 'dark-tab5-hud-4x.png',
    x: B.hudPanel.x,
    y: B.hudPanel.y + Y_SHIFT + 36,
    w: B.hudPanel.w,
    h: Math.round(B.hudPanel.h * 0.78),
    z: 245,
    order: 4,
    radius: 16,
  },
];

export const SceneA7_ExplodedAR: React.FC = () => {
  const frame = useCurrentFrame();

  const layerP = (order: number) => {
    const out = interpolate(
      frame,
      [EXPLODE + order * STAGGER, EXPLODE + order * STAGGER + 14],
      [0, 1],
      { ...CLAMP, easing: Easing.out(Easing.back(1.7)) },
    );
    const back = interpolate(
      frame,
      [ASSEMBLE + (N - 1 - order) * STAGGER, ASSEMBLE + (N - 1 - order) * STAGGER + 12],
      [0, 1],
      { ...CLAMP, easing: Easing.in(Easing.cubic) },
    );
    return out * (1 - back);
  };

  const g =
    interpolate(frame, [EXPLODE, EXPLODE + 24], [0, 1], {
      ...CLAMP,
      easing: Easing.out(Easing.cubic),
    }) *
    (1 -
      interpolate(frame, [ASSEMBLE, CLOSE], [0, 1], {
        ...CLAMP,
        easing: Easing.in(Easing.cubic),
      }));

  // Impact landing screen shake on assembly completion (exact ExplodedView.tsx formula)
  const since = frame - CLOSE;
  const env = since >= 0 ? 13 * Math.exp(-since / 1.3) : 0;
  const shakeX = env * Math.sin(since * 3.3);
  const shakeY = env * 0.7 * Math.sin(since * 4.7 + 1.1);

  // Spec callout badge during exploded hover window
  const badgeOp =
    interpolate(frame, [EXPLODE + 18, EXPLODE + 30], [0, 1], CLAMP) *
    interpolate(frame, [ASSEMBLE - 6, ASSEMBLE + 4], [1, 0], CLAMP);

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 80% 70% at 50% 45%, #12151f 0%, ${PALETTE.dark.bg} 78%)`,
        overflow: 'hidden',
      }}
    >
      <AbsoluteFill
        style={{
          perspective: 1600,
          transform: `translate(${shakeX}px, ${shakeY}px)`,
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: 1920,
            height: 1080,
            transform: 'scale(0.82) rotateX(16deg) rotateY(-11deg)',
            transformOrigin: '50% 48%',
            transformStyle: 'preserve-3d',
          }}
        >
          {/* Base optical plane at Z=0, dims 22% during explosion */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: '#09090b',
              border: '1.5px solid rgba(255,255,255,0.12)',
              borderRadius: 20,
              filter: `brightness(${1 - g * 0.24})`,
            }}
          />

          {/* Cast shadows onto base plane (move & soften with Z*p) */}
          {LAYERS.map((L) => {
            const p = Math.min(1, Math.max(0, layerP(L.order)));
            if (p <= 0.01) return null;
            return (
              <div
                key={`sh-${L.key}`}
                style={{
                  position: 'absolute',
                  left: L.x + L.z * 0.16 * p,
                  top: L.y + L.z * 0.25 * p,
                  width: L.w,
                  height: L.h,
                  borderRadius: L.radius,
                  background: 'rgba(0,0,0,0.68)',
                  filter: `blur(${10 + L.z * 0.09 * p}px)`,
                  opacity: 0.65 * p,
                  transform: 'translateZ(2px)',
                }}
              />
            );
          })}

          {/* Exploding real modular layers */}
          {LAYERS.map((L) => {
            const p = layerP(L.order);
            const pc = Math.min(1, Math.max(0, p));
            const bright = 1 - (1 - L.z / 300) * 0.26 * pc;
            return (
              <div
                key={L.key}
                style={{
                  position: 'absolute',
                  left: L.x,
                  top: L.y,
                  width: L.w,
                  height: L.h,
                  borderRadius: L.radius,
                  overflow: 'hidden',
                  transform: `translateZ(${L.z * p}px)`,
                  filter: `brightness(${bright})`,
                  border: pc > 0.05 ? '1px solid rgba(255,255,255,0.16)' : 'none',
                  boxShadow:
                    pc > 0.02
                      ? `0 ${12 + L.z * 0.1 * pc}px ${20 + L.z * 0.15 * pc}px rgba(0,0,0,${0.35 + 0.25 * pc})`
                      : 'none',
                }}
              >
                <Img
                  src={staticFile(`textures/live/${L.file}`)}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </div>
            );
          })}
        </div>
      </AbsoluteFill>

      {/* Clean floating spec callout placed in top-left negative space (zero UI overlap, Q11 >= 34px) */}
      {badgeOp > 0.01 && (
        <div
          style={{
            position: 'absolute',
            left: 48,
            top: 34,
            padding: '14px 24px',
            borderRadius: 14,
            background: 'rgba(9, 9, 11, 0.88)',
            border: '1.5px solid rgba(52, 211, 153, 0.48)',
            boxShadow: '0 16px 40px rgba(0,0,0,0.68)',
            fontFamily: FONT_SANS,
            opacity: badgeOp,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div style={{ fontSize: 36, fontWeight: 700, color: '#34d399', fontVariantNumeric: 'tabular-nums' }}>
            FOV 4.1° → 46.2°
          </div>
          <div style={{ fontSize: 32, fontWeight: 500, color: '#e4e4e7', fontVariantNumeric: 'tabular-nums' }}>
            三层分色 · Eye-Box 视效 98/100
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
