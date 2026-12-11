// src/cutB/SceneB1_DemoteOpen.tsx
// Shot Card: typography/title-demote-to-label (Style A, faithful to TitleDemoteToLabel.tsx)
// Porcelain light studio (#fafafa): centered SpectroLab title + BrandMark holds >= 1s (34f, R1),
// then single continuous 20f inOut(cubic) tween shrinks (1->0.30) and glides to top-left corner label
// while the real light-mode SpectroLab Studio workspace grows cleanly underneath starting at DEMOTE+12.

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { BrandMarkSvg } from '../shared/BrandMark';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';

const REVEAL = 0; // 0..12 reveal
const DEMOTE = 46; // 12..46 = 34f (>1.1s) centered brand hold (R1)
const DEMOTE_END = DEMOTE + 20; // 66
const GROW = DEMOTE + 12; // 58 — zero dead gap handoff!

export const SceneB1_DemoteOpen: React.FC = () => {
  const frame = useCurrentFrame();

  const rev = interpolate(frame, [REVEAL, REVEAL + 12], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });

  // Single continuous demote tween (scale + x + y + centering correction on ONE curve!)
  const dem = interpolate(frame, [DEMOTE, DEMOTE_END], [0, 1], {
    ...CLAMP,
    easing: Easing.inOut(Easing.cubic),
  });
  const scale = interpolate(dem, [0, 1], [1, 0.30]);
  const x = interpolate(dem, [0, 1], [960, 72]);
  const y = interpolate(dem, [0, 1], [470, 56]);

  // Subtle subtitle under centered title fades smoothly as demote begins
  const subOp =
    interpolate(frame, [10, 22], [0, 1], CLAMP) *
    interpolate(frame, [DEMOTE - 2, DEMOTE + 8], [1, 0], CLAMP);

  // Real SpectroLab porcelain UI workspace grows smoothly underneath starting at GROW
  const uiT = interpolate(frame, [GROW, GROW + 30], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const uiY = interpolate(uiT, [0, 1], [54, 0]);
  const uiScale = interpolate(uiT, [0, 1], [0.95, 1]);

  return (
    <AbsoluteFill style={{ background: PALETTE.light.bg, overflow: 'hidden' }}>
      {/* Subtle porcelain grid texture */}
      <AbsoluteFill
        style={{
          backgroundImage:
            'radial-gradient(rgba(24,24,27,0.06) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
          opacity: 1 - uiT * 0.7,
        }}
      />

      {/* Growing real light-mode SpectroLab workspace */}
      {uiT > 0.005 && (
        <div
          style={{
            position: 'absolute',
            left: 72,
            top: 108,
            width: 1776,
            height: 920,
            borderRadius: 20,
            overflow: 'hidden',
            border: '1.5px solid rgba(24,24,27,0.12)',
            boxShadow: '0 24px 64px rgba(9,9,11,0.10)',
            opacity: uiT,
            transform: `translateY(${uiY}px) scale(${uiScale})`,
            transformOrigin: 'top center',
          }}
        >
          <Img
            src={staticFile('textures/live/light-tab1-clean.png')}
            style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top', display: 'block' }}
          />
        </div>
      )}

      {/* Centered subtitle before demotion (Q11: >= 36px) */}
      {subOp > 0.01 && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 576,
            textAlign: 'center',
            fontFamily: FONT_SANS,
            fontSize: 38,
            fontWeight: 500,
            letterSpacing: '0.08em',
            color: PALETTE.light.secondary,
            opacity: subOp,
          }}
        >
          精密光学仿真与实时物理验证工作台
        </div>
      )}

      {/* Brand title that demotes into top-left section label */}
      <div
        style={{
          position: 'absolute',
          left: x,
          top: y,
          transform: `translate(${-(1 - dem) * 50}%, -50%) scale(${scale})`,
          transformOrigin: 'left center',
          opacity: rev,
          filter: rev >= 1 ? undefined : `blur(${(1 - rev) * 12}px)`,
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 28,
            fontFamily: FONT_SANS,
            fontWeight: 800,
            fontSize: 128,
            color: PALETTE.light.text,
            letterSpacing: '-0.03em',
            whiteSpace: 'nowrap',
          }}
        >
          <BrandMarkSvg size={114} idSuffix="b1" />
          <span>SpectroLab</span>
        </div>
      </div>

      {/* Subtle emerald badge in top-right appearing once label settles */}
      {uiT > 0.2 && (
        <div
          style={{
            position: 'absolute',
            right: 72,
            top: 30,
            padding: '8px 22px',
            borderRadius: 999,
            background: 'rgba(5, 150, 105, 0.10)',
            border: '1px solid rgba(5, 150, 105, 0.28)',
            fontFamily: FONT_SANS,
            fontSize: 32,
            fontWeight: 600,
            color: PALETTE.spectrum.emeraldDark,
            opacity: uiT,
          }}
        >
          v0.8.0 · 21 项物理单测全通过
        </div>
      )}
    </AbsoluteFill>
  );
};
