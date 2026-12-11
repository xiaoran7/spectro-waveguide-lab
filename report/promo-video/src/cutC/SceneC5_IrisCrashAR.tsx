// src/cutC/SceneC5_IrisCrashAR.tsx
// Shot Cards: transition/circle-match-iris + camera/crash-zoom-punch (CrashImpactReal)
// Exact concentric match-cut iris from Tab 4's real 4-Axis Engineering Radar center (592, 394)
// blasting open into Tab 5's 3D AR Smart Glasses 3-Layer Exploded View -> followed on a strong
// kick beat by a 6-frame Crash Impact Zoom (wrapped in CameraMotionBlur ONLY during f98..106!)
// with 4x hi-res AR texture (Q2) + 14px exponential damped landing shake + floating Eye-Box 98/100 inset!

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CameraMotionBlur } from '@remotion/motion-blur';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';
import layout from '../live-layout.json';

// Exact real circle center of Tab 4's 4-Axis Radar Chart from live-layout.json!
const CX = layout.dark.tab4.radarCenter.cx; // 592
const CY = layout.dark.tab4.radarCenter.cy; // 394
const AR_BOX = layout.dark.tab5.ar3d4x; // { x: 225, y: 266, w: 1088, h: 561 }

// Crash zoom target: center of the 3-layer exploded RGB waveguide lens inside AR_BOX
const ZOOM_START = 100;
const HIT = 106; // 6-frame rapid crash zoom!
const TARGET = { cx: AR_BOX.x + AR_BOX.w * 0.56, cy: AR_BOX.y + AR_BOX.h * 0.56 };

const CoreScene: React.FC = () => {
  const f = useCurrentFrame();

  // ---- Stage A (0..28): Concentric radar pulse guidance ----
  const waves = [2, 14].map((start) => {
    const p = interpolate(f, [start, start + 16], [0, 1], CLAMP);
    return { r: 30 + p * 140, o: f >= start && f < start + 16 ? 0.85 * (1 - p) : 0 };
  });

  // ---- Stage B (28..70): Concentric iris blast from exact (CX, CY) ----
  const irisR = interpolate(f, [28, 70], [24, 2100], {
    ...CLAMP,
    easing: Easing.inOut(Easing.cubic),
  });
  // Glowing iris rim tracks the EXACT expanding clipPath radius!
  const ringOp = interpolate(f, [28, 32, 62, 70], [0, 0.95, 0.85, 0], CLAMP);

  // ---- Stage C (100..106): 6f Crash Zoom Punch onto 3-Layer Exploded AR Lens ----
  const zoom = interpolate(f, [ZOOM_START, HIT], [1, 2.05], {
    ...CLAMP,
    easing: Easing.bezier(0.55, 0, 0.7, 1),
  });
  const cx = interpolate(f, [ZOOM_START, HIT], [960, TARGET.cx], {
    ...CLAMP,
    easing: Easing.in(Easing.quad),
  });
  const cy = interpolate(f, [ZOOM_START, HIT], [540, TARGET.cy], {
    ...CLAMP,
    easing: Easing.in(Easing.quad),
  });

  // 14px exponential damped impact shake (exact CrashImpactReal.tsx formula, settles dry in 6f!)
  const since = f - HIT;
  const env = since >= 0 && since < 14 ? 14 * Math.exp(-since / 1.8) : 0;
  const sx = env * Math.sin(since * 3.3);
  const sy = env * 0.7 * Math.sin(since * 4.1 + 0.9);

  // Floating 4x Eye-Box HUD proof inset pops cleanly in bottom-right after impact settles (f114..124)
  const hudIn = interpolate(f, [112, 122], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.back(1.3)),
  });

  const irisFull = f >= 72;

  return (
    <AbsoluteFill style={{ background: PALETTE.dark.bg, overflow: 'hidden' }}>
      {/* Scene A: Tab 4 4-Axis Engineering Radar Chart (unmounted once iris fully covers screen) */}
      {!irisFull && (
        <>
          <Img
            src={staticFile('textures/live/dark-tab4-radar.png')}
            style={{ position: 'absolute', inset: 0, width: 1920, height: 1080, display: 'block' }}
          />
          <svg
            width={1920}
            height={1080}
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
          >
            {waves.map((w, i) => (
              <circle
                key={i}
                cx={CX}
                cy={CY}
                r={w.r}
                fill="none"
                stroke="#34d399"
                strokeWidth={4}
                opacity={w.o}
              />
            ))}
          </svg>
        </>
      )}

      {/* Scene B: Tab 5 3D AR Smart Glasses 3-Layer Exploded View, revealed via concentric iris */}
      {f >= 28 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            clipPath: irisFull ? undefined : `circle(${irisR}px at ${CX}px ${CY}px)`,
            overflow: 'hidden',
            background: PALETTE.dark.bg,
          }}
        >
          <div
            style={{
              position: 'absolute',
              width: 1920,
              height: 1080,
              transform: `translate(${960 - cx * zoom + sx}px, ${540 - cy * zoom + sy}px) scale(${zoom})`,
              transformOrigin: '0 0',
            }}
          >
            <Img
              src={staticFile('textures/live/dark-tab5-exploded.png')}
              style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, display: 'block' }}
            />
            {/* 4x hi-res AR 3D viewport overlaid at exact AR_BOX so 2.05x crash zoom is razor sharp (Q2!) */}
            <Img
              src={staticFile('textures/live/dark-tab5-3d-4x.png')}
              style={{
                position: 'absolute',
                left: AR_BOX.x,
                top: AR_BOX.y,
                width: AR_BOX.w,
                height: AR_BOX.h,
                display: 'block',
              }}
            />
          </div>

          {/* Concentric iris rim riding ON the expanding clipPath boundary */}
        </div>
      )}

      {f >= 28 && !irisFull && ringOp > 0.01 && (
        <svg
          width={1920}
          height={1080}
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            filter: 'drop-shadow(0 0 12px rgba(56, 189, 248, 0.85))',
          }}
        >
          <circle
            cx={CX}
            cy={CY}
            r={irisR}
            fill="none"
            stroke="#38bdf8"
            strokeWidth={6}
            opacity={ringOp}
          />
          <circle
            cx={CX}
            cy={CY}
            r={irisR}
            fill="none"
            stroke="#ffffff"
            strokeWidth={2}
            opacity={ringOp * 0.9}
          />
        </svg>
      )}

      {/* Floating Eye-Box 98/100 real HUD card sliding in cleanly after impact (Q11 >= 32px!) */}
      {hudIn > 0.01 && (
        <div
          style={{
            position: 'absolute',
            right: 40,
            top: 36,
            width: 656,
            borderRadius: 18,
            overflow: 'hidden',
            border: '2px solid rgba(52, 211, 153, 0.72)',
            background: '#09090b',
            boxShadow: '0 24px 60px rgba(0,0,0,0.78)',
            transform: `translateY(${(1 - hudIn) * -32}px) scale(${0.92 + 0.08 * hudIn})`,
            opacity: Math.min(1, hudIn * 1.4),
          }}
        >
          <Img
            src={staticFile('textures/live/dark-tab5-hud-4x.png')}
            style={{ width: '100%', height: 'auto', display: 'block' }}
          />
          <div
            style={{
              padding: '10px 18px',
              background: 'rgba(5, 150, 105, 0.24)',
              fontFamily: FONT_SANS,
              fontSize: 32,
              fontWeight: 700,
              color: '#34d399',
              textAlign: 'center',
              whiteSpace: 'nowrap',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            三层 TIR · FOV 46.2° · 视效 98/100
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

export const SceneC5_IrisCrashAR: React.FC = () => {
  const frame = useCurrentFrame();
  // Exact CrashImpactReal.tsx rule: CameraMotionBlur wraps ONLY the rapid zoom frames (98..106),
  // keeping the impact shake razor sharp!
  return frame >= ZOOM_START - 2 && frame <= HIT ? (
    <CameraMotionBlur shutterAngle={200} samples={16}>
      <CoreScene />
    </CameraMotionBlur>
  ) : (
    <CoreScene />
  );
};
