// src/cutA/SceneA6_Card2.tsx
// Shot Card: typography/gradient-word-sweep (faithful to GradientWordSweep.tsx v3)
// Fast 18f prism-gradient sweep charging the hero keyword "AR 衍射光波导" on pure darkroom black,
// 34% bright leading-edge wave trail, 4-layer restrained glow (0.52/0.58/0.66), sparse fine magenta
// deterministic mulberry32 electric bolts, static white surrounding copy.

import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { CLAMP, FONT_SANS, mulberry32, PALETTE } from '../shared/tokens';

const GRAD = 'linear-gradient(92deg, #60a5fa 0%, #34d399 34%, #fbbf24 68%, #f87171 100%)';
const FILL_START = 12;
const FILL_END = 30; // 18f fast sweep
const LIGHT_START = FILL_END + 3;

const rand = mulberry32(20261210);
const FLICKER: number[] = Array.from({ length: 140 }, () => rand());

type Bolt = { d: string; long: boolean };
const makeLongBolt = (r: () => number): Bolt => {
  const x0 = 40 + r() * 240;
  const x1 = x0 + 180 + r() * 320;
  const yBase = 36 + r() * 38;
  const n = 7 + Math.floor(r() * 4);
  let d = `M ${x0.toFixed(1)} ${(yBase + 24 + r() * 18).toFixed(1)}`;
  for (let i = 1; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n + (r() - 0.5) * 20;
    const arch = Math.sin((i / n) * Math.PI) * -20;
    const y = yBase + arch + (r() - 0.5) * 26 + (i === n ? 28 + r() * 16 : 0);
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return { d, long: true };
};

const BOLTS: Bolt[] = Array.from({ length: 14 }, () => makeLongBolt(rand));
type Flash = { at: number; life: number; bolt: number };
// Sparse flashes: <= 2 on screen, spaced gently across steady state
const FLASHES: Flash[] = [
  { at: LIGHT_START + 2, life: 4, bolt: 0 },
  { at: LIGHT_START + 13, life: 3, bolt: 3 },
  { at: LIGHT_START + 24, life: 4, bolt: 6 },
  { at: LIGHT_START + 36, life: 3, bolt: 9 },
  { at: LIGHT_START + 47, life: 4, bolt: 12 },
];

const KEYWORD = 'AR 衍射光波导';

export const SceneA6_Card2: React.FC = () => {
  const frame = useCurrentFrame();

  const enter = interpolate(frame, [0, 12], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });

  const p = interpolate(frame, [FILL_START, FILL_END], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.quad),
  });
  const pPct = p * 100;
  const filling = frame >= FILL_START && frame <= FILL_END + 4;
  const headFade = interpolate(frame, [FILL_END, FILL_END + 6], [1, 0], CLAMP);

  const trailFade = interpolate(frame, [FILL_END, FILL_END + 10], [1, 0], CLAMP);
  const TRAIL = 34;
  const trailMask =
    `linear-gradient(90deg, transparent 0%, transparent ${Math.max(0, pPct - TRAIL)}%, ` +
    `rgba(0,0,0,0.9) ${Math.max(0, pPct - 3)}%, rgba(0,0,0,0.9) ${Math.min(100, pPct + 1)}%, ` +
    `transparent ${Math.min(100, pPct + 6)}%)`;

  const noise = FLICKER[Math.min(frame, FLICKER.length - 1)];
  const active = FLASHES.filter((f) => frame >= f.at && frame < f.at + f.life);
  const boltBoost = active.length > 0 ? 0.28 : 0;
  const glowLvl =
    interpolate(frame, [FILL_START, FILL_END], [0, 1], CLAMP) * (0.84 + 0.16 * noise) + boltBoost;

  const softMask = (soft: number): string =>
    p >= 1
      ? 'none'
      : `linear-gradient(90deg, #000 0%, #000 ${Math.max(0, pPct - soft)}%, transparent ${Math.min(100, pPct + soft * 0.6)}%)`;
  const maskStyle = (soft: number): React.CSSProperties =>
    p >= 1 ? {} : { WebkitMaskImage: softMask(soft), maskImage: softMask(soft) };

  const lineStyle: React.CSSProperties = {
    fontFamily: FONT_SANS,
    fontWeight: 800,
    fontSize: 104,
    letterSpacing: '-0.02em',
    lineHeight: 1.26,
    color: '#ffffff',
    whiteSpace: 'nowrap',
  };

  const gradText: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    backgroundImage: GRAD,
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    color: 'transparent',
  };

  return (
    <AbsoluteFill
      style={{ background: '#070709', justifyContent: 'center', alignItems: 'center' }}
    >
      {/* Ambient spectral bloom behind energized keyword */}
      <div
        style={{
          position: 'absolute',
          width: 960,
          height: 320,
          borderRadius: '50%',
          background:
            'radial-gradient(closest-side, rgba(96,165,250,0.38), rgba(52,211,153,0.18) 55%, transparent 78%)',
          filter: 'blur(44px)',
          opacity: 0.55 * glowLvl,
        }}
      />

      <div
        style={{
          textAlign: 'center',
          opacity: enter,
          transform: `translateY(${(1 - enter) * 32}px)`,
        }}
      >
        <div style={lineStyle}>
          <span>拓展创新 · </span>
          <span style={{ position: 'relative', display: 'inline-block' }}>
            <span>{KEYWORD}</span>
            {/* 4 restrained glow layers (calibrated opacity <= 0.68) */}
            <span
              aria-hidden
              style={{
                ...gradText,
                ...maskStyle(14),
                filter: 'blur(42px) saturate(1.4)',
                opacity: 0.48 * glowLvl,
                transform: 'scale(1.04)',
              }}
            >
              {KEYWORD}
            </span>
            <span
              aria-hidden
              style={{
                ...gradText,
                ...maskStyle(10),
                filter: 'blur(16px) saturate(1.3) brightness(1.1)',
                opacity: 0.56 * glowLvl,
              }}
            >
              {KEYWORD}
            </span>
            <span
              aria-hidden
              style={{
                ...gradText,
                ...maskStyle(7),
                filter: 'blur(5px) brightness(1.2)',
                opacity: 0.66 * Math.min(1, glowLvl + 0.08),
              }}
            >
              {KEYWORD}
            </span>
            {/* Sharp gradient body */}
            <span
              aria-hidden
              style={{
                ...gradText,
                clipPath: `inset(-25% ${100 - pPct}% -25% 0)`,
              }}
            >
              {KEYWORD}
            </span>
            {/* Bright leading-edge wave trail */}
            {trailFade > 0.01 && (
              <span
                aria-hidden
                style={{
                  ...gradText,
                  WebkitMaskImage: trailMask,
                  maskImage: trailMask,
                  filter: 'blur(9px) saturate(1.6) brightness(1.65)',
                  opacity: 0.9 * trailFade,
                }}
              >
                {KEYWORD}
              </span>
            )}
            {/* Overexposed character-shaped wave head (zero floating spark dots!) */}
            {filling && p < 1 && (
              <span
                aria-hidden
                style={{
                  position: 'absolute',
                  inset: 0,
                  color: '#fff',
                  clipPath: `inset(-25% ${Math.max(0, 100 - pPct)}% -25% ${Math.max(0, pPct - 10)}%)`,
                  filter: 'blur(3px)',
                  opacity: 0.88 * headFade,
                  textShadow:
                    '0 0 22px rgba(255,255,255,0.9), 0 0 48px rgba(96,165,250,0.75)',
                }}
              >
                {KEYWORD}
              </span>
            )}
            {/* Sparse fine magenta electric arcs (exact 6 / 2.4 / 1.4 stroke spec) */}
            <svg
              aria-hidden
              viewBox="0 0 760 240"
              style={{
                position: 'absolute',
                left: -20,
                top: -58,
                width: 760,
                height: 240,
                overflow: 'visible',
                pointerEvents: 'none',
              }}
            >
              {active.map((f, i) => {
                const b = BOLTS[f.bolt];
                const decay = 1 - (frame - f.at) / f.life;
                return (
                  <g key={`${f.at}-${i}`} opacity={Math.min(1, 1.05 * decay)}>
                    <path
                      d={b.d}
                      fill="none"
                      stroke="rgba(216,60,190,0.6)"
                      strokeWidth={6}
                      style={{ filter: 'blur(6px)' }}
                    />
                    <path
                      d={b.d}
                      fill="none"
                      stroke="rgba(235,110,215,0.88)"
                      strokeWidth={2.4}
                      style={{ filter: 'blur(1.5px)' }}
                    />
                    <path d={b.d} fill="none" stroke="#ffd8f2" strokeWidth={1.4} />
                  </g>
                );
              })}
            </svg>
          </span>
        </div>

        {/* Readable subtitle >= 36px (Q11) */}
        <div
          style={{
            marginTop: 34,
            fontFamily: FONT_SANS,
            fontSize: 38,
            fontWeight: 500,
            letterSpacing: '0.08em',
            color: PALETTE.dark.secondary,
          }}
        >
          斜入射光栅耦合 · 三层全内反射 · 第一人称 Eye-Box 视网膜实景
        </div>
      </div>
    </AbsoluteFill>
  );
};
