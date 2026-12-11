// src/cutA/SceneA4_ScrubDoublet.tsx
// Shot Card: data/before-after-slider-scrub (faithful to BeforeAfterSliderScrub.tsx)
// Pixel-aligned REAL screenshots of Tab 2:
//   BEFORE = dark-tab2-before.png (600 lines/mm, unresolved sodium doublet, dip 5.2%, red zone)
//   AFTER  = dark-tab2-after.png  (900 lines/mm high-res, resolved sodium doublet, dip 100%, green zone)
// Preserves exact 5:1 fast-fling vs slow-scrub cadence + velocity-driven handle stretch + true hold >= 40f.

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';

const T0 = 14;
const FLING = 26; // 12f fast fling 8% -> 68% (never slices right-side BEFORE badge at x=1338!)
const BOUNCE = 38; // 12f bounce 68% -> 64%
const HOLD = 56; // 18f pause to read full After state
const SCRUB = 104; // 48f slow scrub 64% -> 39.5% (5:1 speed ratio; golden split showing BOTH resolved left peak & merged Before right peak!)

const posAt = (f: number): number => {
  if (f < FLING) {
    return interpolate(f, [T0, FLING], [8, 68], { ...CLAMP, easing: Easing.out(Easing.cubic) });
  }
  if (f < BOUNCE) {
    return interpolate(f, [FLING, BOUNCE], [68, 64], {
      ...CLAMP,
      easing: Easing.inOut(Easing.cubic),
    });
  }
  if (f < HOLD) return 64;
  return interpolate(f, [HOLD, SCRUB], [64, 39.5], {
    ...CLAMP,
    easing: Easing.inOut(Easing.quad),
  });
};

export const SceneA4_ScrubDoublet: React.FC = () => {
  const frame = useCurrentFrame();
  const p = posAt(frame);
  const x = (p / 100) * 1920;

  // Velocity-driven handle stretch (exact formula from demo TSX)
  const v = Math.abs(posAt(frame) - posAt(frame - 1));
  const squish = 1 + Math.min(v / 8, 1) * 0.18;

  return (
    <AbsoluteFill style={{ background: PALETTE.dark.bg, overflow: 'hidden' }}>
      {/* BEFORE: unresolved sodium D doublet (600 lines/mm) + non-overlapping BEFORE badge in void below sidebar */}
      <Img
        src={staticFile('textures/live/dark-tab2-before.png')}
        style={{ position: 'absolute', inset: 0, width: 1920, height: 1080, display: 'block' }}
      />
      <div
        style={{
          position: 'absolute',
          left: 1338,
          top: 742,
          padding: '12px 22px',
          borderRadius: 12,
          background: 'rgba(225, 29, 72, 0.92)',
          border: '1.5px solid rgba(251, 113, 133, 0.85)',
          fontFamily: FONT_SANS,
          fontSize: 32,
          fontWeight: 700,
          color: '#ffffff',
          boxShadow: '0 12px 28px rgba(0,0,0,0.55)',
          whiteSpace: 'nowrap',
        }}
      >
        初始 600 条/mm · 混叠
      </div>

      {/* AFTER: high-resolution resolved sodium D doublet (900 lines/mm, R=10800), revealed left of slider */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          clipPath: `inset(0 ${1920 - x}px 0 0)`,
        }}
      >
        <Img
          src={staticFile('textures/live/dark-tab2-after.png')}
          style={{ position: 'absolute', inset: 0, width: 1920, height: 1080, display: 'block' }}
        />
        {/* Non-overlapping Q11 >= 32px AFTER badge in pure empty chart void below lambda1 label (y=492..552) */}
        <div
          style={{
            position: 'absolute',
            left: 264,
            top: 492,
            padding: '10px 20px',
            borderRadius: 12,
            background: 'rgba(5, 150, 105, 0.94)',
            border: '1.5px solid rgba(52, 211, 153, 0.88)',
            fontFamily: FONT_SANS,
            fontSize: 32,
            fontWeight: 700,
            color: '#ffffff',
            boxShadow: '0 10px 26px rgba(0,0,0,0.55)',
            whiteSpace: 'nowrap',
          }}
        >
          高分辨 R=10800 · 清晰
        </div>
      </div>

      {/* Crisp vertical optical divider + handle */}
      <div
        style={{
          position: 'absolute',
          left: x - 2.5,
          top: 0,
          width: 5,
          height: 1080,
          background: '#fafafa',
          boxShadow: '0 0 18px rgba(52, 211, 153, 0.55), 0 0 6px rgba(0, 0, 0, 0.8)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: x - 44,
          top: 540 - 44,
          width: 88,
          height: 88,
          borderRadius: 44,
          background: '#fafafa',
          border: '3px solid #18181b',
          boxShadow: '0 8px 28px rgba(0, 0, 0, 0.65)',
          transform: `scaleX(${squish})`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
        }}
      >
        <div
          style={{
            width: 0,
            height: 0,
            borderTop: '10px solid transparent',
            borderBottom: '10px solid transparent',
            borderRight: '14px solid #18181b',
          }}
        />
        <div
          style={{
            width: 0,
            height: 0,
            borderTop: '10px solid transparent',
            borderBottom: '10px solid transparent',
            borderLeft: '14px solid #18181b',
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
