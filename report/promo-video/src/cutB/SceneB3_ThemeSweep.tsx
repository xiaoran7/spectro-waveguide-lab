// src/cutB/SceneB3_ThemeSweep.tsx
// Shot Card: interaction/theme-switch-moves (style: theme-sweep-toggle, faithful to ThemeSweepToggle.tsx)
// Pixel-identical Light vs Dark real screenshots of Tab 1 Fraunhofer Solar Absorption mode
// (3D continuous 128-slice rainbow dispersion curtain + dark absorption bands).
// 15° oblique glowing white light blade sweeps across in 38f (out poly3), dark layer settles
// (1->0.988->1), light layer conditionally unmounts after sweep -> >= 50f crisp static hold!

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';

const SWEEP0 = 16;
const SWEEP1 = 54; // 38f out poly(3)
const SETTLE0 = 54;
const SETTLE1 = 66;
const SLANT = 1080 * Math.tan((15 * Math.PI) / 180); // ~289.4px

export const SceneB3_ThemeSweep: React.FC = () => {
  const frame = useCurrentFrame();

  const p = interpolate(frame, [SWEEP0, SWEEP1], [-20, 1920 + SLANT + 40], {
    ...CLAMP,
    easing: Easing.out(Easing.poly(3)),
  });

  // Slightly boosted settle per card tuning note (0.988 -> 1)
  const settle = interpolate(frame, [SETTLE0, SETTLE0 + 2, SETTLE1], [1, 0.988, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });

  const lineOp = interpolate(frame, [SWEEP0, SWEEP0 + 4, SWEEP1 - 4, SWEEP1 + 2], [0, 1, 1, 0], CLAMP);
  const sweeping = frame >= SWEEP0 && frame < SWEEP1 + 2;
  const sweepDone = frame >= SWEEP1 + 2;

  return (
    <AbsoluteFill style={{ background: sweepDone ? PALETTE.dark.bg : PALETTE.light.bg, overflow: 'hidden' }}>
      {/* Light mode base (conditionally unmounted after sweep for true static hold!) */}
      {!sweepDone && (
        <Img
          src={staticFile('textures/live/light-tab1-absorb.png')}
          style={{ position: 'absolute', inset: 0, width: 1920, height: 1080, display: 'block' }}
        />
      )}

      {/* Dark mode layer clipped along 15° oblique blade */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          clipPath: sweepDone ? undefined : `polygon(0 0, ${p}px 0, ${p - SLANT}px 1080px, 0 1080px)`,
          transform: frame < SETTLE1 ? `scale(${settle})` : undefined,
          transformOrigin: '50% 50%',
        }}
      >
        <Img
          src={staticFile('textures/live/dark-tab1-absorb.png')}
          style={{ position: 'absolute', inset: 0, width: 1920, height: 1080, display: 'block' }}
        />
      </div>

      {/* 4px glowing white optical blade */}
      {sweeping && (
        <div
          style={{
            position: 'absolute',
            left: p - SLANT / 2 - 2,
            top: 540 - 640,
            width: 4,
            height: 1280,
            background: '#ffffff',
            boxShadow: '0 0 22px 5px rgba(255,255,255,0.82), 0 0 42px 8px rgba(56,189,248,0.42)',
            transform: 'rotate(15deg)',
            transformOrigin: '50% 50%',
            opacity: lineOp,
          }}
        />
      )}

      {/* Clean theme state pill flips precisely when the light blade crosses it */}
      {(() => {
        const pillDark = sweepDone || p > 1640;
        return (
          <div
            style={{
              position: 'absolute',
              right: 52,
              top: 76,
              padding: '10px 22px',
              borderRadius: 12,
              background: pillDark ? 'rgba(9,9,11,0.88)' : 'rgba(255,255,255,0.94)',
              border: pillDark ? '1.5px solid rgba(255,255,255,0.18)' : '1.5px solid rgba(24,24,27,0.14)',
              fontFamily: FONT_SANS,
              fontSize: 32,
              fontWeight: 700,
              color: pillDark ? '#fafafa' : '#09090b',
              boxShadow: '0 10px 26px rgba(0,0,0,0.22)',
            }}
          >
            {pillDark ? '暗室模式 · 夫琅禾费吸收暗线 3D 光幕' : '瓷白工作台 · 双主题原生无缝切换'}
          </div>
        );
      })()}
    </AbsoluteFill>
  );
};
