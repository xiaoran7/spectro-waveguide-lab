// src/cutC/SceneC3_BeatCutAccel.tsx
// Shot Card: rhythm/beat-cut-moves (style: beat-cut-accelerando, faithful to BeatCutAccelerando.tsx)
// 6 real distinct views of the SAME Tab 1 Optical Bench cut hard with halving intervals
// (16 -> 12 -> 8 -> 6 -> 4f, zero fade frames, 1f brightness 1.05 + 6% white shutter flash),
// then dead-stop hold on the 3D continuous rainbow absorption curtain with 20f slow push + 30f static hold!

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CLAMP, PALETTE } from '../shared/tokens';

type View = { file: string; scale: number; cx: number; cy: number };

const VIEWS: View[] = [
  { file: 'dark-tab1-viewport.png', scale: 1.0, cx: 960, cy: 540 }, // v0 establish full bench
  { file: 'dark-tab1-top.png', scale: 1.32, cx: 770, cy: 530 }, // v1 overhead ray path
  { file: 'dark-tab1-grating.png', scale: 1.48, cx: 760, cy: 530 }, // v2 slit & grating macro
  { file: 'dark-tab1-absorb.png', scale: 1.24, cx: 780, cy: 520 }, // v3 continuous rainbow curtain
  { file: 'dark-tab1-2d.png', scale: 1.28, cx: 770, cy: 520 }, // v4 2D direct-drag optical bench
  { file: 'dark-tab1-full.png', scale: 1.38, cx: 780, cy: 1020 }, // v5 darkroom spectrum peak tags
];

// Exact halving-law accelerando cuts: establish 42f -> 16 -> 12 -> 8 -> 6 -> 4 -> final landing at f88
// f88..108 slow push (20f) -> f108..138 true static hold (30f)!
const CUTS = [0, 42, 58, 70, 78, 84, 88];
const FINAL = 88;
const FINAL_VIEW: View = { file: 'dark-tab1-absorb.png', scale: 1.04, cx: 900, cy: 540 };

export const SceneC3_BeatCutAccel: React.FC = () => {
  const frame = useCurrentFrame();

  let seg = 0;
  for (let i = 0; i < CUTS.length; i++) {
    if (frame >= CUTS[i]) seg = i;
  }
  const isFinal = seg === CUTS.length - 1;
  const view = isFinal ? FINAL_VIEW : VIEWS[seg];

  const push = isFinal
    ? interpolate(frame, [FINAL, FINAL + 20], [1, 1.06], {
        ...CLAMP,
        easing: Easing.out(Easing.cubic),
      })
    : 1;

  const isCutFrame = CUTS.some((c, i) => i > 0 && frame === c);
  const flash = isCutFrame ? 1.06 : 1;
  const s = view.scale * push;
  const imgH = view.file === 'dark-tab1-full.png' ? 1360 : 1080;

  return (
    <AbsoluteFill style={{ background: PALETTE.dark.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, filter: isCutFrame ? `brightness(${flash})` : undefined }}>
        <div
          style={{
            width: 1920,
            height: imgH,
            transformOrigin: `${view.cx}px ${view.cy}px`,
            transform: `translate(${960 - view.cx}px, ${540 - view.cy}px) scale(${s})`,
          }}
        >
          <Img
            src={staticFile(`textures/live/${view.file}`)}
            style={{ width: 1920, height: imgH, display: 'block' }}
          />
        </div>
      </div>

      {/* Subtle 1-frame optical shutter glint on hard cuts */}
      {isCutFrame && <AbsoluteFill style={{ background: '#ffffff', opacity: 0.07 }} />}
    </AbsoluteFill>
  );
};
