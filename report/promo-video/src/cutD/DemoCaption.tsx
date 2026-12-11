// src/cutD/DemoCaption.tsx
// Ultra-restrained, high-legibility functional demo caption pill for CutD-LiveDemo.
// Positioned compactly at bottom (22px) so real live charts/controls stay unobstructed.
// All text >= 32px (Q11 compliant).

import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { CLAMP, FONT_SANS } from '../shared/tokens';

export const DemoCaption: React.FC<{
  step: string;
  text: string;
  accent: string;
  duration: number;
}> = ({ step, text, accent, duration }) => {
  const frame = useCurrentFrame();
  const inT = interpolate(frame, [0, 8], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const outT = interpolate(frame, [duration - 7, duration], [1, 0], CLAMP);
  const opacity = inT * outT;

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 22,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 80,
        opacity,
        transform: `translateY(${(1 - inT) * 8}px)`,
      }}
    >
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 18,
          padding: '12px 26px',
          borderRadius: 14,
          background: 'rgba(9, 9, 11, 0.90)',
          border: '1.5px solid rgba(255, 255, 255, 0.16)',
          boxShadow: '0 14px 36px rgba(0, 0, 0, 0.72)',
          fontFamily: FONT_SANS,
        }}
      >
        <span
          style={{
            padding: '4px 14px',
            borderRadius: 8,
            background: `${accent}24`,
            border: `1px solid ${accent}80`,
            color: accent,
            fontSize: 32,
            fontWeight: 700,
            lineHeight: 1.15,
            whiteSpace: 'nowrap',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {step}
        </span>
        <span
          style={{
            color: '#fafafa',
            fontSize: 38,
            fontWeight: 600,
            lineHeight: 1.2,
            letterSpacing: '-0.01em',
            whiteSpace: 'nowrap',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {text}
        </span>
      </div>
    </div>
  );
};
