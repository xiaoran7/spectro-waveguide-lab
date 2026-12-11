// src/cutC/SceneC6_BeatOutro.tsx
// Shot Card: outro/outro-group-photo-launch (130 BPM beat-locked kinetic finale)
// Tight beat-timed fly-in of all 5 module cutouts (real landing overshoot y1=1.4), landing
// SpectroLab Prism Mark + bold wordmark right on the peak kick beat (local frame 42 = b59!),
// followed by >= 70f rock-solid brand sign-off hold!

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { BrandMarkSvg } from '../shared/BrandMark';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';

const LETTERS = 'SpectroLab'.split('');
const FLY_EASE = Easing.bezier(0.34, 1.4, 0.44, 1);

const CARDS = [
  { key: 'tab1', file: 'dark-tab1-bench-4x.png', w: 520, h: 268, cx: 290, cy: 230, rot: -5, dx: -520, dy: -120, cue: 2 },
  { key: 'tab5', file: 'dark-tab5-3d-4x.png', w: 520, h: 268, cx: 1630, cy: 230, rot: 5, dx: 520, dy: -120, cue: 7 },
  { key: 'absorb', file: 'dark-tab1-absorb.png', w: 460, h: 258, cx: 960, cy: 145, rot: 0, dx: 0, dy: -320, cue: 12 },
  { key: 'tab2', file: 'dark-tab2-phase.png', w: 500, h: 170, cx: 295, cy: 845, rot: 4, dx: -500, dy: 240, cue: 17 },
  { key: 'hud', file: 'dark-tab5-hud-4x.png', w: 500, h: 180, cx: 1625, cy: 845, rot: -4, dx: 500, dy: 240, cue: 22 },
  { key: 'robust', file: 'dark-tab4-robust-box.png', w: 440, h: 196, cx: 960, cy: 930, rot: 0, dx: 0, dy: 340, cue: 27 },
];

export const SceneC6_BeatOutro: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();

  // Peak kick impact frame at local f=42 (= beat 59 on 130 BPM grid!)
  const STAMP = 42;
  const recede = interpolate(frame, [STAMP - 2, STAMP + 8], [0, 1], CLAMP);

  // Brief 4f impact punch shake on logo stamp
  const since = frame - STAMP;
  const env = since >= 0 && since < 10 ? 9 * Math.exp(-since / 1.6) : 0;
  const sx = env * Math.sin(since * 3.8);
  const sy = env * 0.6 * Math.cos(since * 4.2);

  const markT = interpolate(frame, [STAMP, STAMP + 10], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.back(1.4)),
  });
  const ruleP = interpolate(frame, [STAMP + 16, STAMP + 28], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const tagOp = interpolate(frame, [STAMP + 22, STAMP + 34], [0, 1], CLAMP);
  const stageGlow = interpolate(frame, [STAMP, STAMP + 8, STAMP + 24], [0, 0.72, 0.36], CLAMP);

  // True static hold: f78..duration-10 (>= 90f = 3.0s!)
  const fadeOut = interpolate(frame, [duration - 10, duration], [1, 0], CLAMP);

  return (
    <AbsoluteFill
      style={{
        background: '#060608',
        opacity: fadeOut,
        overflow: 'hidden',
        transform: `translate(${sx}px, ${sy}px)`,
      }}
    >
      {/* 6 real module slices flying in around the perimeter */}
      {CARDS.map((c) => {
        if (frame < c.cue) return null;
        const t = interpolate(frame, [c.cue, c.cue + 11], [0, 1], { ...CLAMP, easing: FLY_EASE });
        const op = interpolate(frame, [c.cue, c.cue + 3], [0, 1], CLAMP);
        const x = c.dx * (1 - t);
        const y = c.dy * (1 - t);
        const rot = c.rot * (2 - t);
        const sc = 1.12 - 0.12 * t;
        return (
          <div
            key={c.key}
            style={{
              position: 'absolute',
              left: c.cx - c.w / 2,
              top: c.cy - c.h / 2,
              width: c.w,
              height: c.h,
              borderRadius: 16,
              overflow: 'hidden',
              border: '1.5px solid rgba(255,255,255,0.16)',
              boxShadow: '0 20px 54px rgba(0,0,0,0.75)',
              transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${sc})`,
              opacity: op * (1 - 0.34 * recede),
              filter: `saturate(${1 - 0.15 * recede})`,
            }}
          >
            <Img
              src={staticFile(`textures/live/${c.file}`)}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          </div>
        );
      })}

      {/* Peak prism stage light behind logo */}
      {stageGlow > 0 && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            background:
              'radial-gradient(840px 420px at 960px 520px, rgba(96,165,250,0.42), rgba(52,211,153,0.16) 48%, rgba(6,6,8,0) 76%)',
            opacity: stageGlow,
          }}
        />
      )}

      {/* Center hero lockup stamping down on peak kick beat */}
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', pointerEvents: 'none' }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: '44px 76px',
            borderRadius: 28,
            background: `rgba(7, 7, 10, ${0.84 * recede})`,
            border: `1.5px solid rgba(255,255,255,${0.18 * recede})`,
            boxShadow: recede > 0.1 ? '0 36px 96px rgba(0,0,0,0.9)' : 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
            <div style={{ transform: `scale(${markT})`, opacity: Math.min(1, markT * 1.4) }}>
              <BrandMarkSvg size={116} idSuffix="c6" />
            </div>
            <div
              style={{
                fontFamily: FONT_SANS,
                fontSize: 136,
                fontWeight: 800,
                color: '#ffffff',
                letterSpacing: '-0.02em',
                lineHeight: 1,
                display: 'flex',
              }}
            >
              {LETTERS.map((ch, i) => {
                const d = STAMP + i * 1.4;
                const t = interpolate(frame, [d, d + 7], [0, 1], {
                  ...CLAMP,
                  easing: Easing.out(Easing.cubic),
                });
                return (
                  <span
                    key={i}
                    style={{
                      display: 'inline-block',
                      opacity: t,
                      transform: t >= 1 ? undefined : `scale(${1.35 - 0.35 * t}) translateY(${(1 - t) * 18}px)`,
                      filter: t >= 1 ? undefined : `blur(${(1 - t) * 6}px)`,
                    }}
                  >
                    {ch}
                  </span>
                );
              })}
            </div>
          </div>

          <div
            style={{
              width: 380,
              height: 5,
              borderRadius: 3,
              marginTop: 30,
              background: PALETTE.spectrum.gradient,
              transform: `scaleX(${ruleP})`,
            }}
          />

          <div
            style={{
              marginTop: 26,
              fontFamily: FONT_SANS,
              fontSize: 36,
              fontWeight: 600,
              letterSpacing: '0.08em',
              color: '#e4e4e7',
              opacity: tagOp,
            }}
          >
            3D 光学实验台 · AR 衍射光波导 · TANNER
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
