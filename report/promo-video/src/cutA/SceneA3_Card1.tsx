// src/cutA/SceneA3_Card1.tsx
// Shot Card: typography/type-assembly-moves (style: tracking-expand)
// Faithful to TrackingExpandReveal.tsx: container keeps final letterSpacing constant,
// per-character spans translateX=(1-p)*(i-center)*GAP_DELTA, blur 10->0, scaleX 0.92->1,
// settled frames strip ALL filters/transforms for pixel-identical hold >= 30f.

import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';

const WORD = '亚纳米级分辨';
const FS = 138;
const GAP_DELTA = -0.52 * FS; // >= 71px per gap so expand reads clearly at normal speed

export const SceneA3_Card1: React.FC = () => {
  const frame = useCurrentFrame();

  const p = interpolate(frame, [0, 44], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.poly(5)),
  });
  const blur = 10 * (1 - p);
  const op = interpolate(p, [0, 1], [0.55, 1]);
  const sx = interpolate(p, [0, 1], [0.92, 1]);

  const subOp = interpolate(frame, [30, 50], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.quad),
  });
  const lineScale = interpolate(frame, [24, 52], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });

  const chars = WORD.split('');
  const center = (chars.length - 1) / 2;
  const settled = frame >= 44;

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 80% 60% at 50% 50%, #131318 0%, ${PALETTE.dark.bg} 78%)`,
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            transform: settled ? undefined : `scaleX(${sx})`,
            filter: settled ? undefined : `blur(${blur}px)`,
            opacity: settled ? 1 : op,
          }}
        >
          <div
            style={{
              fontFamily: FONT_SANS,
              fontWeight: 800,
              fontSize: FS,
              color: '#fafafa',
              letterSpacing: '0.14em',
              marginLeft: 0.14 * FS * 0.5,
              whiteSpace: 'pre',
            }}
          >
            {chars.map((ch, i) => {
              const tx = (1 - p) * (i - center) * GAP_DELTA;
              return (
                <span
                  key={i}
                  style={{
                    display: 'inline-block',
                    transform: settled ? undefined : `translateX(${tx}px)`,
                  }}
                >
                  {ch}
                </span>
              );
            })}
          </div>
        </div>

        {/* Spectral hairline rule */}
        <div
          style={{
            width: 560,
            height: 4,
            borderRadius: 2,
            marginTop: 34,
            background: PALETTE.spectrum.gradient,
            transform: `scaleX(${lineScale})`,
          }}
        />

        {/* Subtitle >= 36px (Q11) */}
        <div
          style={{
            marginTop: 32,
            fontFamily: FONT_SANS,
            fontSize: 38,
            fontWeight: 500,
            letterSpacing: '0.12em',
            color: PALETTE.dark.secondary,
            opacity: frame >= 50 ? 1 : subOp,
          }}
        >
          钠 D 双线 589.0 / 589.6 nm · 瑞利判据与 2D 分辨相图
        </div>
      </div>
    </AbsoluteFill>
  );
};
