// src/cutC/SceneC2_BeatStepList.tsx
// Shot Card: rhythm/beat-step-list-theme-cycle (faithful to BeatStepListThemeCycle.tsx)
// Locked to 130 BPM 2-beat cadence (BEAT_LEN = 28f = 2 beats at 130.012 BPM!).
// Three channels driven from ONE identical tInBeat clock (6f snap window: 1 - (1-x)^3.2, 22f static!):
//   1) Left capability list steps up 1 row
//   2) Fixed center pill + full-stage low-luminance dark hue cross-mixes synchronously
//   3) Right real SpectroLab module preview switches on the exact beat frame!

import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CLAMP, FONT_SANS } from '../shared/tokens';

const ROW_H = 148;
// >= N_BEATS + 2 items so bottom never runs dry!
const ITEMS = [
  { word: '3D 精密光路', file: 'dark-tab1-bench-4x.png', tag: 'Three.js HDR · 就近直操', pill: '#38bdf8', bg: '#0c1522', ink: '#07131e' },
  { word: '瑞利分辨相图', file: 'dark-tab2-after.png', tag: '钠 D 双线 589.0 / 589.6 nm', pill: '#34d399', bg: '#0b1915', ink: '#061a12' },
  { word: '强噪盲测识别', file: 'dark-tab4-robust-box.png', tag: '12% 强噪 43.8% → 81.3%', pill: '#a78bfa', bg: '#151024', ink: '#120a24' },
  { word: '解析误差验证', file: 'dark-tab4-radar-box.png', tag: '8 组公式实测误差 < 0.5%', pill: '#fbbf24', bg: '#1e170b', ink: '#1e1405' },
  { word: 'AR 衍射波导', file: 'dark-tab5-3d-4x.png', tag: '三层爆炸 · FOV 46.2° · 视效 98', pill: '#f87171', bg: '#200f12', ink: '#22080c' },
  { word: '单文件离线运行', file: 'dark-tab5-hud-4x.png', tag: '零依赖浏览器直开', pill: '#e4e4e7', bg: '#121215', ink: '#09090b' },
];

const FIRST_BEAT = 26; // 26f establish list first!
const BEAT_LEN = 28; // exact 2 beats @ 130 BPM (0.923s)
const N_BEATS = 4; // 0->1->2->3->4 (steps through all 5 core modules, final hold >= 30f!)

const snap = (t: number) =>
  interpolate(t, [0, 1], [0, 1], {
    ...CLAMP,
    easing: (x) => 1 - Math.pow(1 - x, 3.2),
  });

const mixHex = (a: string, b: string, t: number) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',')})`;
};

export const SceneC2_BeatStepList: React.FC = () => {
  const frame = useCurrentFrame();

  const raw = (frame - FIRST_BEAT) / BEAT_LEN;
  const beat = Math.min(N_BEATS, Math.max(0, Math.floor(raw) + 1));
  const beatStartFrame = FIRST_BEAT + (beat - 1) * BEAT_LEN;
  const tInBeat = beat === 0 ? 1 : snap((frame - beatStartFrame) / 6);
  const step = beat === 0 ? 0 : beat - 1 + tInBeat;

  const listY = -step * ROW_H;

  const prev = ITEMS[Math.max(0, beat - 1)];
  const curr = ITEMS[beat];
  const mixT = beat === 0 ? 1 : tInBeat;

  const pillColor = mixHex(prev.pill, curr.pill, mixT);
  const bgColor = mixHex(prev.bg, curr.bg, mixT);
  const pop = beat === 0 ? 1 : interpolate(tInBeat, [0, 0.6, 1], [1.11, 0.97, 1]);

  // Right preview card subtle punch on beat head (6f)
  const cardScale = beat === 0 ? 1 : interpolate(tInBeat, [0, 0.55, 1], [1.04, 0.995, 1]);

  return (
    <AbsoluteFill style={{ background: bgColor, fontFamily: FONT_SANS, overflow: 'hidden' }}>
      {/* LEFT HALF: Fixed center pill + stepping capability list */}
      <div style={{ position: 'absolute', left: 0, top: 0, width: 860, height: 1080 }}>
        {/* Fixed center pill */}
        <div
          style={{
            position: 'absolute',
            left: 84,
            top: 540 - ROW_H / 2 + 12,
            width: 680,
            height: ROW_H - 24,
            transform: `scale(${pop})`,
            background: pillColor,
            borderRadius: 999,
            boxShadow: '0 18px 46px rgba(0,0,0,0.45)',
          }}
        />

        {/* Stepping word list */}
        <div
          style={{
            position: 'absolute',
            left: 84,
            width: 680,
            top: 540 - ROW_H / 2,
            transform: `translateY(${listY}px)`,
          }}
        >
          {ITEMS.map((item, i) => {
            const isSel = i === beat;
            return (
              <div
                key={item.word}
                style={{
                  height: ROW_H,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span
                  style={{
                    fontSize: 80,
                    fontWeight: 800,
                    letterSpacing: '-0.02em',
                    color: isSel ? curr.ink : 'rgba(255,255,255,0.34)',
                    position: 'relative',
                    zIndex: 2,
                  }}
                >
                  {item.word}
                </span>
              </div>
            );
          })}
        </div>

        {/* Dynamic top & bottom feather gradients locked to bgColor! */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            height: 290,
            background: `linear-gradient(${bgColor}, transparent)`,
            zIndex: 3,
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: 290,
            background: `linear-gradient(transparent, ${bgColor})`,
            zIndex: 3,
          }}
        />
      </div>

      {/* RIGHT HALF: Real SpectroLab module capture synced to exact beat frame */}
      <div
        style={{
          position: 'absolute',
          left: 870,
          right: 76,
          top: 150,
          bottom: 150,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 24,
        }}
      >
        <div
          style={{
            width: '100%',
            height: 620,
            borderRadius: 22,
            overflow: 'hidden',
            border: `2px solid ${pillColor}`,
            background: '#09090b',
            boxShadow: '0 28px 70px rgba(0,0,0,0.62)',
            transform: `scale(${cardScale})`,
            transformOrigin: 'center center',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Img
            src={staticFile(`textures/live/${curr.file}`)}
            style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
          />
        </div>

        {/* High-legibility synced metric caption (>= 38px, Q11) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            paddingLeft: 8,
          }}
        >
          <span
            style={{
              width: 14,
              height: 14,
              borderRadius: 7,
              background: pillColor,
              flexShrink: 0,
            }}
          />
          <span
            style={{
              fontSize: 40,
              fontWeight: 700,
              color: '#fafafa',
              letterSpacing: '0.02em',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {curr.tag}
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
