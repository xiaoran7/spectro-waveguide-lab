// src/shared/StudioCaption.tsx
// High-legibility Q11-compliant narrative subtitle bar (>= 58px effective height on 1080p,
// readable even when scaled down to 480px mobile width). Supports dark & light studio themes.

import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { CLAMP, FONT_SANS, PALETTE } from './tokens';

export const StudioCaption: React.FC<{
  text: string;
  sub?: string;
  duration: number;
  tone?: 'dark' | 'light';
  bottom?: number;
  accent?: string;
}> = ({
  text,
  sub,
  duration,
  tone = 'dark',
  bottom = 44,
  accent = PALETTE.spectrum.cyan,
}) => {
  const frame = useCurrentFrame();
  const inT = interpolate(frame, [0, 10], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const outT = interpolate(frame, [duration - 6, duration], [1, 0], CLAMP);
  const opacity = inT * outT;

  const isDark = tone === 'dark';

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 80,
        opacity,
        transform: `translateY(${(1 - inT) * 14}px)`,
      }}
    >
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 18,
          padding: '16px 34px',
          borderRadius: 18,
          background: isDark ? 'rgba(9, 9, 11, 0.88)' : 'rgba(255, 255, 255, 0.97)',
          border: isDark
            ? '1.5px solid rgba(255, 255, 255, 0.14)'
            : '1.5px solid rgba(24, 24, 27, 0.12)',
          boxShadow: isDark
            ? '0 16px 42px rgba(0, 0, 0, 0.65)'
            : '0 16px 40px rgba(9, 9, 11, 0.14)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          fontFamily: FONT_SANS,
        }}
      >
        <span
          style={{
            width: 8,
            height: 44,
            borderRadius: 4,
            background: accent,
            flexShrink: 0,
          }}
        />
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 18 }}>
          <span
            style={{
              fontSize: 58,
              fontWeight: 700,
              lineHeight: 1.12,
              letterSpacing: '-0.02em',
              color: isDark ? '#fafafa' : '#09090b',
              whiteSpace: 'nowrap',
            }}
          >
            {text}
          </span>
          {sub ? (
            <span
              style={{
                fontSize: 34,
                fontWeight: 500,
                lineHeight: 1.15,
                color: isDark ? '#a1a1aa' : '#52525b',
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              {sub}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
};
