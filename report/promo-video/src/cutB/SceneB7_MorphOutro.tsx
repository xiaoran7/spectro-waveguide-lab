// src/cutB/SceneB7_MorphOutro.tsx
// Shot Card: outro/ui-to-brand-morph (style: icon-flip-bloom, faithful to IconFlipBloomLogo.tsx
// PLUS the shot card's calibrated wordmark improvement: per-letter scale 1.45->1 + blur 14->0
// landing rather than horizontal smear!).
// Porcelain #fafafa clean studio finish: optical grating icon anticipation wobble -> Y-axis flatten
// (scaleX -> 0.04 with 2 blurred motion ghosts) -> entity swap at thinnest frame -> spring bloom
// into SpectroLab Prism Mark -> shift left -> SpectroLab wordmark lands cleanly -> >= 65f static hold!

import React from 'react';
import {
  AbsoluteFill,
  Easing,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { BrandMarkSvg } from '../shared/BrandMark';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';

// Clean minimal optical diffraction grating UI icon before morphing into Prism BrandMark
const GratingIcon: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
    <rect x="4" y="4" width="56" height="56" rx="14" fill="#ffffff" stroke="#18181b" strokeWidth="3.5" />
    {[18, 26, 34, 42, 50].map((x) => (
      <line key={x} x1={x} y1="15" x2={x} y2="49" stroke="#18181b" strokeWidth="3" strokeLinecap="round" />
    ))}
    <circle cx="32" cy="32" r="20" stroke="#059669" strokeWidth="2.5" strokeDasharray="5 5" opacity="0.65" />
  </svg>
);

const WORD = 'SpectroLab';

export const SceneB7_MorphOutro: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const FLIP_START = 34;
  const FLIP_MID = 46; // exact swap frame where scaleX === 0.04
  const WORD_START = 66;

  // Entrance spring
  const inT = spring({ frame, fps, config: { damping: 13, stiffness: 140, mass: 0.8 } });

  // Anticipation escalating wobble (-12 / +14 / -18 -> 0, origin 78%)
  const wobble = interpolate(frame, [12, 18, 24, 30, FLIP_START], [0, -12, 14, -18, 0], {
    ...CLAMP,
    easing: Easing.inOut(Easing.sin),
  });

  // Accelerate into Y-axis edge
  const flipIn = interpolate(frame, [FLIP_START, FLIP_MID], [0, 1], {
    ...CLAMP,
    easing: Easing.in(Easing.cubic),
  });
  const iconScaleX = interpolate(flipIn, [0, 1], [1, 0.04]);

  // Spring bloom after thinnest edge
  const bloomSpring = spring({
    frame: frame - FLIP_MID,
    fps,
    config: { damping: 11, stiffness: 130, mass: 0.9 },
  });
  const bloom = frame < FLIP_MID ? 0 : bloomSpring;
  const markScaleX = interpolate(bloom, [0, 1], [0.04, 1]);
  const beamProg = interpolate(frame, [FLIP_MID + 2, FLIP_MID + 22], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });

  // Mark shifts left to yield center to wordmark
  const shift = interpolate(frame, [WORD_START - 2, WORD_START + 16], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const markX = interpolate(shift, [0, 1], [0, -400]);

  const showIcon = frame < FLIP_MID;
  const ghosts = frame >= FLIP_START && frame < FLIP_MID ? [0.12, 0.24] : [];

  // Spectral accent rule & sign-off tagline (lands by f126 -> static hold f126..196 = 70f = 2.3s!)
  const ruleP = interpolate(frame, [104, 118], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const tagOp = interpolate(frame, [112, 126], [0, 1], CLAMP);
  const fadeOut = interpolate(frame, [duration - 10, duration], [1, 0], CLAMP);

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 85% 70% at 50% 46%, #ffffff 0%, ${PALETTE.light.bg} 78%)`,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: fadeOut,
      }}
    >
      <div
        style={{
          position: 'relative',
          width: 1920,
          height: 360,
          marginTop: -60,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Icon -> Prism BrandMark container */}
        <div
          style={{
            position: 'absolute',
            left: 960 + markX,
            top: 180,
            transform: 'translate(-50%, -50%)',
          }}
        >
          {showIcon ? (
            <>
              {ghosts.map((g, i) => {
                const gs = Math.min(1, iconScaleX + g);
                return (
                  <div
                    key={i}
                    style={{
                      position: 'absolute',
                      left: '50%',
                      top: '50%',
                      transform: `translate(-50%, -50%) scaleX(${gs})`,
                      opacity: 0.22 - i * 0.08,
                      filter: 'blur(6px)',
                    }}
                  >
                    <GratingIcon size={230} />
                  </div>
                );
              })}
              <div
                style={{
                  transform: `scale(${inT}) rotate(${wobble}deg) scaleX(${iconScaleX})`,
                  transformOrigin: 'center 78%',
                  filter: flipIn > 0.3 ? `blur(${flipIn * 5}px)` : undefined,
                  opacity: inT,
                }}
              >
                <GratingIcon size={230} />
              </div>
            </>
          ) : (
            <div
              style={{
                transform: `scaleX(${markScaleX}) scale(${0.88 + 0.12 * Math.min(1.1, bloom)})`,
                filter: 'drop-shadow(0 18px 36px rgba(9,9,11,0.16))',
              }}
            >
              <BrandMarkSvg size={210} beamProgress={beamProg} idSuffix="b7" />
            </div>
          )}
        </div>

        {/* Wordmark: per-letter scale 1.45->1 + blur 14->0 landing (card calibrated spec!) */}
        <div
          style={{
            position: 'absolute',
            left: 960 + markX + 148,
            top: 180,
            transform: 'translateY(-50%)',
            display: 'flex',
            fontFamily: FONT_SANS,
            fontWeight: 800,
            fontSize: 144,
            color: PALETTE.light.text,
            letterSpacing: '-0.03em',
          }}
        >
          {WORD.split('').map((ch, i) => {
            const cT = interpolate(frame, [WORD_START + i * 3.2, WORD_START + i * 3.2 + 12], [0, 1], {
              ...CLAMP,
              easing: Easing.out(Easing.cubic),
            });
            return (
              <span
                key={i}
                style={{
                  display: 'inline-block',
                  opacity: cT,
                  transform: cT >= 1 ? undefined : `scale(${1.45 - 0.45 * cT})`,
                  filter: cT >= 1 ? undefined : `blur(${(1 - cT) * 14}px)`,
                }}
              >
                {ch}
              </span>
            );
          })}
        </div>
      </div>

      {/* Spectral underline rule + clean Q11 sign-off */}
      <div
        style={{
          width: 440,
          height: 5,
          borderRadius: 3,
          background: PALETTE.spectrum.gradient,
          transform: `scaleX(${ruleP})`,
          marginTop: 12,
        }}
      />
      <div
        style={{
          marginTop: 32,
          fontFamily: FONT_SANS,
          fontSize: 38,
          fontWeight: 600,
          letterSpacing: '0.06em',
          color: PALETTE.light.secondary,
          opacity: tagOp,
        }}
      >
        智能光谱分析仪与 AR 衍射光波导虚拟实验室 · 离线独立运行 · TANNER
      </div>
    </AbsoluteFill>
  );
};
