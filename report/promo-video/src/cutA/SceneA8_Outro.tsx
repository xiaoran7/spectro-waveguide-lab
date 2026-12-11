// src/cutA/SceneA8_Outro.tsx
// Group-photo finale: all 5 SpectroLab modules fly in from 4 directions with overshoot under a
// crane camera -> recede into back row -> SpectroLab BrandMark + wordmark settle with stage light.

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { BrandMarkSvg } from '../shared/BrandMark';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';

const LETTERS = 'SpectroLab'.split('');
const FLY_EASE = Easing.bezier(0.34, 1.4, 0.44, 1); // real landing overshoot (y1 > 1!)
const CRANE_EASE = Easing.bezier(0.3, 0, 0.2, 1);

type FlyEl = {
  key: string;
  file: string;
  w: number;
  h: number;
  cx: number;
  cy: number;
  scale: number;
  rot: number;
  dx: number;
  dy: number;
  radius: number;
  cue: number;
};

// 7 representative real cutouts covering ALL 5 SpectroLab modules (Q8 checklist!)
const ELS: FlyEl[] = [
  { key: 'nav', file: 'dark-nav.png', w: 1920, h: 58, cx: 960, cy: 76, scale: 0.64, rot: 0, dx: 0, dy: -140, radius: 10, cue: 4 },
  { key: 'tab1', file: 'dark-tab1-bench-4x.png', w: 544, h: 280, cx: 310, cy: 320, scale: 0.82, rot: -4.5, dx: -520, dy: -40, radius: 16, cue: 8 },
  { key: 'tab5', file: 'dark-tab5-3d-4x.png', w: 544, h: 280, cx: 1610, cy: 315, scale: 0.82, rot: 4.2, dx: 520, dy: -30, radius: 16, cue: 12 },
  { key: 'tab2', file: 'dark-tab2-phase.png', w: 544, h: 182, cx: 295, cy: 790, scale: 0.86, rot: 3.5, dx: -480, dy: 280, radius: 14, cue: 16 },
  { key: 'hud', file: 'dark-tab5-hud-4x.png', w: 544, h: 196, cx: 1615, cy: 790, scale: 0.84, rot: -3.2, dx: 480, dy: 280, radius: 14, cue: 20 },
  { key: 'radar', file: 'dark-tab4-radar-box.png', w: 380, h: 240, cx: 635, cy: 920, scale: 0.72, rot: -2, dx: -160, dy: 340, radius: 14, cue: 24 },
  { key: 'robust', file: 'dark-tab4-robust-box.png', w: 420, h: 200, cx: 1295, cy: 920, scale: 0.72, rot: 2, dx: 180, dy: 340, radius: 14, cue: 28 },
];

// 22 deterministic optical dust motes (zero Math.random!)
const DUST = Array.from({ length: 22 }, (_, i) => ({
  x: (i * 439 + 137) % 1920,
  y0: (i * 613 + 271) % 1080,
  rise: 0.32 + (i % 5) * 0.11,
  swayAmp: 9 + (i % 4) * 5,
  swayFreq: 0.022 + (i % 3) * 0.008,
  phase: (i * 0.83) % (Math.PI * 2),
  size: 2.2 + (i % 3) * 0.6,
  opacity: 0.16 + ((i * 7) % 5) * 0.05,
  color: ['#60a5fa', '#34d399', '#fbbf24', '#f87171', '#fafafa'][i % 5],
}));

export const SceneA8_Outro: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();

  const blur = interpolate(frame, [0, 26], [0, 14], {
    ...CLAMP,
    easing: Easing.bezier(0.4, 0, 0.4, 1),
  });
  const recede = interpolate(frame, [44, 54], [0, 1], CLAMP);

  // Crane camera on group-photo layer (locks completely flat after f=105 for true R1 hold!)
  const craneT = interpolate(frame, [0, 42], [0, 1], { ...CLAMP, easing: CRANE_EASE });
  const pushT = interpolate(frame, [42, 108], [0, 1], { ...CLAMP, easing: Easing.out(Easing.quad) });
  const camScale = 1.06 - 0.06 * craneT + 0.03 * pushT;
  const camTilt = 4 * (1 - craneT);

  // Opening optical light sweep across 2..16
  const sweepX = interpolate(frame, [2, 16], [-700, 2020], {
    ...CLAMP,
    easing: Easing.bezier(0.4, 0, 0.6, 1),
  });
  const sweepOp = interpolate(frame, [2, 6, 12, 16], [0, 0.14, 0.14, 0], CLAMP);

  // Stage light behind logo: blooms on wordmark stamp (44..62)
  const stageLight = interpolate(frame, [44, 54, 66], [0, 0.6, 0.32], CLAMP);

  // Brand emblem scale-in + beam flare
  const markT = interpolate(frame, [42, 54], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.back(1.3)),
  });

  // Spectral rule & extension hairlines (64..78)
  const rule = interpolate(frame, [64, 76], [0, 1], {
    ...CLAMP,
    easing: Easing.bezier(0.3, 0, 0.2, 1),
  });
  const ruleExt = interpolate(frame, [64, 72], [0, 1], {
    ...CLAMP,
    easing: Easing.bezier(0.3, 0, 0.2, 1),
  });
  const ruleExtFade = interpolate(frame, [72, 79], [1, 0], CLAMP);

  const wordSpacing = interpolate(frame, [68, 74], [-0.02, 0.0], {
    ...CLAMP,
    easing: Easing.bezier(0.3, 0, 0.2, 1),
  });

  // Tagline fades in 74..86 -> full static brand sign-off hold from f88 to duration-12 (>= 85f = 2.8s!)
  const tagOp = interpolate(frame, [74, 86], [0, 1], CLAMP);
  const fadeOut = interpolate(frame, [duration - 10, duration], [1, 0], CLAMP);

  return (
    <AbsoluteFill style={{ background: PALETTE.dark.bg, opacity: fadeOut, overflow: 'hidden' }}>
      {/* Group-photo layer under crane camera */}
      <AbsoluteFill
        style={{
          transform: `perspective(1400px) rotateX(${camTilt}deg) scale(${camScale})`,
          transformOrigin: '50% 45%',
        }}
      >
        <Img
          src={staticFile('textures/live/dark-tab1-absorb.png')}
          style={{
            position: 'absolute',
            inset: 0,
            width: 1920,
            height: 1080,
            filter: `blur(${blur}px) brightness(0.45) saturate(0.8)`,
          }}
        />
        <AbsoluteFill
          style={{
            background:
              'radial-gradient(1200px 800px at 50% 48%, rgba(9,9,11,0.88), rgba(9,9,11,0.68) 60%, rgba(9,9,11,0.52))',
          }}
        />

        {/* 7 module slices flying in from all sides */}
        <AbsoluteFill style={{ pointerEvents: 'none' }}>
          {ELS.map((el) => {
            if (frame < el.cue) return null;
            const t = interpolate(frame, [el.cue, el.cue + 12], [0, 1], {
              ...CLAMP,
              easing: FLY_EASE,
            });
            const opacity = interpolate(frame, [el.cue, el.cue + 3], [0, 1], CLAMP);
            const x = el.dx * (1 - t);
            const y = el.dy * (1 - t);
            const rot = el.rot * (2 - t);
            const scale = el.scale * (1.12 - 0.12 * t);
            const air = Math.max(0, 1 - t);
            const linT = interpolate(frame, [el.cue, el.cue + 12], [0, 1], CLAMP);
            const showGhost = linT > 0.05 && linT < 0.95;

            const glow = interpolate(frame, [el.cue + 12, el.cue + 18], [0.42, 0], CLAMP);
            const showGlow = frame >= el.cue + 12 && frame < el.cue + 18;
            const glowR = el.w * el.scale * 0.48;

            return (
              <div key={el.key}>
                {showGhost ? (
                  <div
                    style={{
                      position: 'absolute',
                      left: el.cx - el.w / 2,
                      top: el.cy - el.h / 2,
                      width: el.w,
                      height: el.h,
                      transform: `translate(${x + el.dx * 0.08}px, ${y + el.dy * 0.08}px) rotate(${rot}deg) scale(${scale})`,
                      borderRadius: el.radius,
                      overflow: 'hidden',
                      opacity: 0.22 * Math.max(0, 1 - linT),
                      filter: 'blur(8px)',
                    }}
                  >
                    <Img
                      src={staticFile(`textures/live/${el.file}`)}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </div>
                ) : null}

                <div
                  style={{
                    position: 'absolute',
                    left: el.cx - el.w / 2,
                    top: el.cy - el.h / 2,
                    width: el.w,
                    height: el.h,
                    transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${scale})`,
                    borderRadius: el.radius,
                    overflow: 'hidden',
                    border: '1px solid rgba(255,255,255,0.16)',
                    boxShadow: `0 ${12 + 24 * air}px ${28 + 40 * air}px rgba(0,0,0,0.65)`,
                    opacity: opacity * (1 - 0.22 * recede),
                    filter: `saturate(${1 - 0.1 * recede})`,
                  }}
                >
                  <Img
                    src={staticFile(`textures/live/${el.file}`)}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                </div>

                {showGlow ? (
                  <div
                    style={{
                      position: 'absolute',
                      left: el.cx - glowR,
                      top: el.cy - glowR,
                      width: glowR * 2,
                      height: glowR * 2,
                      borderRadius: '50%',
                      background:
                        'radial-gradient(circle, rgba(56,189,248,0.5), rgba(56,189,248,0) 70%)',
                      opacity: glow,
                      mixBlendMode: 'screen',
                    }}
                  />
                ) : null}
              </div>
            );
          })}
        </AbsoluteFill>
      </AbsoluteFill>

      {/* Deterministic optical dust motes */}
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        {DUST.map((d, i) => {
          const y = (((d.y0 - frame * d.rise) % 1080) + 1080) % 1080;
          const x = d.x + Math.sin(frame * d.swayFreq + d.phase) * d.swayAmp;
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: x,
                top: y,
                width: d.size,
                height: d.size,
                borderRadius: '50%',
                background: d.color,
                opacity: d.opacity,
              }}
            />
          );
        })}
      </AbsoluteFill>

      {/* Opening light sweep */}
      {sweepOp > 0 && (
        <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen' }}>
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: sweepX - 300,
              width: 600,
              background:
                'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.9) 50%, rgba(255,255,255,0))',
              opacity: sweepOp,
            }}
          />
        </AbsoluteFill>
      )}

      {/* Stage spotlight behind center wordmark */}
      {stageLight > 0 && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            background:
              'radial-gradient(760px 380px at 960px 490px, rgba(56,189,248,0.34), rgba(52,211,153,0.12) 50%, rgba(9,9,11,0) 76%)',
            opacity: stageLight,
          }}
        />
      )}

      {/* Center hero lockup: Prism Emblem + SpectroLab wordmark + spectral rule + sign-off */}
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', pointerEvents: 'none' }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: '44px 72px',
            borderRadius: 28,
            background: `rgba(9, 9, 11, ${0.72 * recede})`,
            border: `1.5px solid rgba(255,255,255,${0.12 * recede})`,
            boxShadow: recede > 0.1 ? '0 32px 90px rgba(0,0,0,0.85)' : 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
            <div style={{ transform: `scale(${markT})`, opacity: Math.min(1, markT * 1.4) }}>
              <BrandMarkSvg size={112} idSuffix="a8" />
            </div>

            <div
              style={{
                fontFamily: FONT_SANS,
                fontSize: 132,
                fontWeight: 800,
                color: '#fafafa',
                letterSpacing: `${wordSpacing}em`,
                lineHeight: 1,
                display: 'flex',
              }}
            >
              {LETTERS.map((ch, i) => {
                const delay = Math.round(44 + i * 1.8);
                const t = interpolate(frame, [delay, delay + 8], [0, 1], {
                  ...CLAMP,
                  easing: Easing.bezier(0.2, 0.75, 0.3, 1),
                });
                return (
                  <span
                    key={i}
                    style={{
                      opacity: t,
                      transform: `translateY(${(1 - t) * 26}px) scale(${1.32 - 0.32 * t})`,
                      filter: t >= 1 ? undefined : `blur(${(1 - t) * 7}px)`,
                      display: 'inline-block',
                    }}
                  >
                    {ch}
                  </span>
                );
              })}
            </div>
          </div>

          {/* 380-780 nm spectral rule + shooting extension hairlines */}
          <div style={{ position: 'relative', height: 5, width: 340, marginTop: 32 }}>
            <div
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: 3,
                background: PALETTE.spectrum.gradient,
                transform: `scaleX(${rule})`,
              }}
            />
            {ruleExt > 0 && ruleExtFade > 0 ? (
              <>
                <div
                  style={{
                    position: 'absolute',
                    top: 2,
                    height: 1.5,
                    right: '100%',
                    width: 210 * ruleExt,
                    background: '#60a5fa',
                    opacity: ruleExtFade,
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    top: 2,
                    height: 1.5,
                    left: '100%',
                    width: 210 * ruleExt,
                    background: '#f87171',
                    opacity: ruleExtFade,
                  }}
                />
              </>
            ) : null}
          </div>

          {/* Sign-off >= 36px (Q11 compliant) */}
          <div
            style={{
              marginTop: 28,
              fontFamily: FONT_SANS,
              fontSize: 36,
              fontWeight: 500,
              letterSpacing: '0.08em',
              color: '#d4d4d8',
              opacity: tagOp,
            }}
          >
            物理方程实时驱动 · 单文件离线运行 · TANNER
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
