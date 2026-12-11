// src/cutA/SceneA1_Open.tsx
// Shot Card: opening/letterspace-materialize (adapted to SpectroLab darkroom prism identity)
// Key calibrated parameters preserved: START=16, DUR=52, ALL letters draw synchronously
// (zero per-char stagger), continuous single-stroke skeleton paths, aspect ~1.07, wide tracking,
// >= 1s (48f+) static sign-off hold before dissolve.

import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { BrandMarkSvg } from '../shared/BrandMark';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';

// 78x64 wide geometric single-stroke skeleton glyphs for SPECTROLAB (aspect ~1.07)
const GLYPHS: Record<string, string> = {
  S: 'M 62 13 C 51 4, 18 3, 15 15 C 12 26, 29 29, 39 31 C 50 33, 66 37, 63 48 C 60 59, 21 61, 11 50',
  P: 'M 12 59 L 12 5 L 44 5 C 64 5, 64 32, 44 32 L 12 32',
  E: 'M 62 5 L 12 5 L 12 59 L 62 59 M 12 31 L 56 31',
  C: 'M 64 15 C 53 4, 18 3, 13 20 C 9 32, 9 40, 14 50 C 21 61, 52 61, 64 49',
  T: 'M 8 5 L 70 5 M 39 5 L 39 59',
  R: 'M 12 59 L 12 5 L 44 5 C 64 5, 64 31, 44 31 L 12 31 M 42 31 L 64 59',
  O: 'M 39 5 C 14 5, 10 20, 10 32 C 10 44, 14 59, 39 59 C 64 59, 68 44, 68 32 C 68 20, 64 5, 39 5',
  L: 'M 14 5 L 14 59 L 64 59',
  A: 'M 7 59 L 39 5 L 71 59 M 17 41 L 61 41',
  B: 'M 12 59 L 12 5 L 43 5 C 60 5, 60 30, 43 30 L 12 30 M 43 30 C 64 30, 64 59, 43 59 L 12 59',
};

const WORD = 'SPECTROLAB';
const START = 14;
const DUR = 50; // completes at f64 -> true hold f72..120 (48f = 1.6s!)

export const SceneA1_Open: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();

  // Synchronous draw progress across ALL characters (mandatory letterspace-materialize law)
  const p = interpolate(frame, [START, START + DUR], [0, 1], CLAMP);
  const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;

  // Crystallization peak flash on completion
  const doneGlow = interpolate(frame, [START + DUR, START + DUR + 10], [1, 0], CLAMP);
  const glowAmt = p >= 1 ? doneGlow : p > 0.72 ? (p - 0.72) / 0.28 : 0;

  // Emblem draws softly ahead of wordmark
  const prismP = interpolate(frame, [4, 24], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const beamP = interpolate(frame, [20, 52], [0, 1], {
    ...CLAMP,
    easing: Easing.inOut(Easing.cubic),
  });

  // Subtle horizontal dispersion horizon line
  const bandOp = interpolate(frame, [10, 48], [0, 1], CLAMP);

  // Subtitle fades in cleanly right as wordmark finishes crystallizing (f62..74), then full hold
  const subOp = interpolate(frame, [62, 74], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });

  // Clean dissolve out over last 8 frames
  const outOp = interpolate(frame, [duration - 8, duration], [1, 0], CLAMP);

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 90% 70% at 50% 48%, #14141a 0%, ${PALETTE.dark.bg} 72%, #050507 100%)`,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: outOp,
      }}
    >
      {/* Restrained spectral refraction horizon band behind the wordmark */}
      <div
        style={{
          position: 'absolute',
          left: 160,
          right: 160,
          top: 528,
          height: 3,
          background: PALETTE.spectrum.gradient,
          opacity: 0.26 * bandOp,
          filter: 'blur(1px)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 260,
          right: 260,
          top: 470,
          height: 140,
          background:
            'linear-gradient(90deg, rgba(96,165,250,0.08), rgba(52,211,153,0.10) 40%, rgba(251,191,36,0.08) 70%, rgba(248,113,113,0.07))',
          filter: 'blur(42px)',
          opacity: bandOp,
        }}
      />

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 44,
        }}
      >
        {/* Bespoke SpectroLab Prism Emblem */}
        <div
          style={{
            filter: `drop-shadow(0 0 ${12 + glowAmt * 18}px rgba(96,165,250,${0.25 + glowAmt * 0.35}))`,
          }}
        >
          <BrandMarkSvg size={108} prismProgress={prismP} beamProgress={beamP} idSuffix="a1" />
        </div>

        {/* Wide-tracked synchronous skeleton crystallization wordmark */}
        <div style={{ display: 'flex', gap: 26, alignItems: 'center' }}>
          {WORD.split('').map((ch, li) => (
            <svg
              key={li}
              width={70}
              height={58}
              viewBox="0 0 78 64"
              style={{ overflow: 'visible', display: 'block' }}
            >
              {p > 0 && (
                <path
                  d={GLYPHS[ch]}
                  fill="none"
                  stroke="#fafafa"
                  strokeWidth={5.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pathLength={1}
                  strokeDasharray={1}
                  strokeDashoffset={1 - e}
                  style={{
                    filter: `drop-shadow(0 0 ${5 + glowAmt * 12}px rgba(226,232,240,${0.32 + glowAmt * 0.4}))`,
                  }}
                />
              )}
            </svg>
          ))}
        </div>

        {/* Subtitle >= 36px (Q11 compliant) */}
        <div
          style={{
            fontFamily: FONT_SANS,
            fontSize: 36,
            fontWeight: 500,
            letterSpacing: '0.16em',
            color: PALETTE.dark.secondary,
            opacity: subOp,
            transform: `translateY(${(1 - subOp) * 10}px)`,
          }}
        >
          3D 智能光谱分析仪与 AR 衍射光波导虚拟实验室
        </div>
      </div>
    </AbsoluteFill>
  );
};
