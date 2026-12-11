// src/cutB/SceneB2_GrazeTour.tsx
// Shot Card: camera/graze-face-tour (faithful to GrazeFaceTour.tsx)
// Oblique 2.5D low-altitude graze over real porcelain light Tab 1 UI, with floating live formula
// popover & 3D optical bench card descending smoothly from altitude H=130px with same-shape soft
// shadows converging to zero upon touchdown (easeFall = bezier(0.5, 0.05, 0.6, 1)).

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CLAMP, PALETTE } from '../shared/tokens';
import layout from '../live-layout.json';

const easeIO = Easing.bezier(0.45, 0, 0.25, 1);
const easeFall = Easing.bezier(0.5, 0.05, 0.6, 1);

const liftOf = (t: number, land: number, H = 135) => {
  const FALL = 0.36;
  const p = Math.min(1, Math.max(0, (t - (land - FALL)) / FALL));
  return (1 - easeFall(p)) * H;
};

const FloatLayer: React.FC<{
  h: number;
  x: number;
  y: number;
  w: number;
  height: number;
  radius?: number;
  src: string;
}> = ({ h, x, y, w, height, radius = 14, src }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: w, height }}>
    {/* Converging same-shape soft shadow on the UI plane */}
    {h > 1.5 && (
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: radius,
          background: 'rgba(9, 9, 11, 0.28)',
          transform: `translate(${h * 0.22}px, ${h * 0.40}px) scale(${1 + h * 0.001})`,
          filter: `blur(${4 + h * 0.09}px)`,
          opacity: Math.min(0.42, 0.14 + h * 0.003),
          pointerEvents: 'none',
        }}
      />
    )}
    <div
      style={{
        position: 'absolute',
        inset: 0,
        borderRadius: radius,
        overflow: 'hidden',
        transform: `translate(${-h * 0.30}px, ${-h * 0.72}px)`,
        boxShadow: h > 2 ? '0 18px 42px rgba(9,9,11,0.18)' : '0 4px 14px rgba(9,9,11,0.08)',
      }}
    >
      <Img src={staticFile(src)} style={{ width: '100%', height: '100%', display: 'block' }} />
    </div>
  </div>
);

const BENCH = layout.light.tab1.bench4x; // { x: 225, y: 251, w: 1088, h: 561 }
const FORMULA = layout.light.tab1.formula; // { x: 603, y: 178, w: 378, h: 268 }

export const SceneB2_GrazeTour: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();

  // Segment 1 (0..78): graze left->center across 3D optical bench as 4x bench & live formula popover land
  // Segment 2 (70..148): crossfade >= 8f (no black flash!) grazing down to spectrum waterfall + inspector
  const SEG1_END = 78;
  const FADE = 10;

  const t1 = Math.min(1, Math.max(0, frame / SEG1_END));
  const t2 = Math.min(1, Math.max(0, (frame - (SEG1_END - FADE)) / (duration - (SEG1_END - FADE))));

  const op1 = interpolate(frame, [0, 8, SEG1_END - FADE, SEG1_END], [0, 1, 1, 0], CLAMP);
  const op2 = interpolate(frame, [SEG1_END - FADE, SEG1_END, duration - 6, duration], [0, 1, 1, 1], CLAMP);

  // Camera 1: oblique left-side graze gliding diagonally across Tab 1
  const x1 = interpolate(t1, [0, 1], [120, -40], { easing: easeIO });
  const y1 = interpolate(t1, [0, 1], [60, -80], { easing: easeIO });

  // Camera 2: opposite oblique graze gliding across lower spectrum curve & right parameter inspector
  const x2 = interpolate(t2, [0, 1], [-180, 40], { easing: easeIO });
  const y2 = interpolate(t2, [0, 1], [-220, -340], { easing: easeIO });

  return (
    <AbsoluteFill style={{ background: PALETTE.light.bg, overflow: 'hidden' }}>
      {/* Segment 1: 3D Bench + Floating Live Formula Popover Landing */}
      {op1 > 0.005 && (
        <AbsoluteFill style={{ opacity: op1, perspective: 1150, perspectiveOrigin: '50% 48%' }}>
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: 0,
              height: 0,
              transformStyle: 'preserve-3d',
              transform: 'scale(1.16) rotateX(15deg) rotateY(22deg) rotateZ(-4deg)',
            }}
          >
            <div style={{ position: 'absolute', transform: `translate3d(${x1}px, ${y1}px, 0)` }}>
              <div style={{ position: 'relative', width: 1920, height: 1360, transform: 'translate(-50%, -44%)' }}>
                <Img
                  src={staticFile('textures/live/light-tab1-emission-full.png')}
                  style={{ width: 1920, height: 1360, display: 'block', borderRadius: 16 }}
                />
                {/* Elevated 4x 3D Optical Bench settling into plane */}
                <FloatLayer
                  h={liftOf(t1, 0.48, 120)}
                  x={BENCH.x}
                  y={BENCH.y}
                  w={BENCH.w}
                  height={BENCH.h}
                  radius={14}
                  src="textures/live/light-tab1-bench-4x.png"
                />
                {/* Floating live formula popover landing cleanly beside KPI strip */}
                <FloatLayer
                  h={liftOf(t1, 0.72, 160)}
                  x={FORMULA.x + 80}
                  y={FORMULA.y + 30}
                  w={Math.round(FORMULA.w * 1.25)}
                  height={Math.round(FORMULA.h * 1.25)}
                  radius={16}
                  src="textures/live/light-tab1-formula.png"
                />
              </div>
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* Segment 2: Opposite Oblique Graze over Formula + Spectrum Waterfall */}
      {op2 > 0.005 && (
        <AbsoluteFill style={{ opacity: op2, perspective: 1150, perspectiveOrigin: '50% 48%' }}>
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: 0,
              height: 0,
              transformStyle: 'preserve-3d',
              transform: 'scale(1.14) rotateX(14deg) rotateY(-18deg) rotateZ(3deg)',
            }}
          >
            <div style={{ position: 'absolute', transform: `translate3d(${x2}px, ${y2}px, 0)` }}>
              <div style={{ position: 'relative', width: 1920, height: 1360, transform: 'translate(-50%, -40%)' }}>
                <Img
                  src={staticFile('textures/live/light-tab1-emission-full.png')}
                  style={{ width: 1920, height: 1360, display: 'block', borderRadius: 16 }}
                />
                <FloatLayer
                  h={liftOf(t2, 0.56, 130)}
                  x={233}
                  y={828}
                  w={1088}
                  height={488}
                  radius={14}
                  src="textures/live/light-tab1-emission-spectrum.png"
                />
              </div>
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* Subtle porcelain edge depth-of-field softening */}
      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          background:
            'radial-gradient(ellipse 92% 84% at 50% 48%, transparent 52%, rgba(244,244,245,0.45) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};
