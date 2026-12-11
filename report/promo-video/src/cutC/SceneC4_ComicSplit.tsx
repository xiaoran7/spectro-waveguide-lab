// src/cutC/SceneC4_ComicSplit.tsx
// Shot Card: rhythm/panel-grid-moves (style: comic-panel-split, faithful to ComicPanelSplit.tsx)
// Same-subject 3-angle diagonal split of REAL dark Tab 2 Sodium D Doublet & 2D Rayleigh Phase Map:
// 0..20 full Tab 2 -> 20..27 3 oblique 12° panels pop in (2f stagger, 16px dark + 10px white seam!)
//   Panel 1 (left): full Tab 2 overview (1.0x)
//   Panel 2 (center): zoomed Sodium D twin-peak Gaussian decomposition (1.6x)
//   Panel 3 (right): zoomed 2D Rayleigh Phase Map with glowing white boundary (1.65x)
// -> 27..47 hold with living micro-push -> 47..59 Panel 3 oblique edge expands to swallow screen
// -> mask unmounted cleanly at f59 -> >= 100f razor-sharp reading hold!

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CLAMP, PALETTE } from '../shared/tokens';

const SPLIT = 20;
const POP = 3;
const STAGGER = 3;
const HOLD_END = 52;
const EXPAND_END = 64;
const PAGE_H = 1283;
const outCubic = Easing.out(Easing.cubic);

const Tab2Full: React.FC = () => (
  <Img
    src={staticFile('textures/live/dark-tab2-full.png')}
    style={{ width: 1920, height: PAGE_H, display: 'block' }}
  />
);

type PanelSpec = {
  clip: () => string;
  centroidX: number;
  originX: number;
  originY: number;
  baseScale: number;
  tx: number;
  ty: number;
  z: number;
};

export const SceneC4_ComicSplit: React.FC = () => {
  const frame = useCurrentFrame();

  // Settled frame (mask & SVG seams completely unmounted for zero jitter!)
  if (frame >= EXPAND_END) {
    return (
      <AbsoluteFill style={{ background: PALETTE.dark.bg, overflow: 'hidden' }}>
        <div
          style={{
            width: 1920,
            height: PAGE_H,
            transform: 'translate(135px, -420px) scale(1.52)',
            transformOrigin: '830px 960px',
          }}
        >
          <Tab2Full />
        </div>
      </AbsoluteFill>
    );
  }

  // Stage 1: Full Tab 2 establish
  if (frame < SPLIT) {
    return (
      <AbsoluteFill style={{ background: PALETTE.dark.bg }}>
        <Img
          src={staticFile('textures/live/dark-tab2-after.png')}
          style={{ width: 1920, height: 1080, display: 'block' }}
        />
      </AbsoluteFill>
    );
  }

  // Stage 2 & 3: 3-panel diagonal split + Panel 3 expansion
  const push = interpolate(frame, [SPLIT + 2 * STAGGER + POP, HOLD_END], [0, 1], CLAMP);
  const ex = interpolate(frame, [HOLD_END, EXPAND_END], [0, 1], { ...CLAMP, easing: outCubic });

  const e3Top = 1410 + ex * (-60 - 1410);
  const e3Bot = 1180 + ex * (-290 - 1180);

  const panels: PanelSpec[] = [
    {
      clip: () => 'polygon(0px 0px, 745px 0px, 515px 1080px, 0px 1080px)',
      centroidX: 315,
      originX: 600,
      originY: 480,
      baseScale: 1.0 + push * 0.03,
      tx: -120,
      ty: 0,
      z: 1,
    },
    {
      clip: () => 'polygon(755px 0px, 1400px 0px, 1170px 1080px, 525px 1080px)',
      centroidX: 962,
      originX: 775,
      originY: 480,
      baseScale: 1.62 + push * 0.055,
      tx: 190,
      ty: 50,
      z: 1,
    },
    {
      clip: () => `polygon(${e3Top}px 0px, 1920px 0px, 1920px 1080px, ${e3Bot}px 1080px)`,
      centroidX: 1607,
      originX: 830,
      originY: 960,
      baseScale: 1.52 + push * 0.08 * (1 - ex),
      tx: 645 + ex * (135 - 645),
      ty: -420,
      z: 3,
    },
  ];

  const seam1O = Math.min(
    interpolate(frame, [SPLIT + STAGGER, SPLIT + STAGGER + 2], [0, 1], CLAMP),
    interpolate(frame, [HOLD_END, HOLD_END + 3], [1, 0], CLAMP),
  );
  const seam2O = Math.min(
    interpolate(frame, [SPLIT + 2 * STAGGER, SPLIT + 2 * STAGGER + 2], [0, 1], CLAMP),
    interpolate(frame, [EXPAND_END - 4, EXPAND_END], [1, 0], CLAMP),
  );

  return (
    <AbsoluteFill style={{ background: '#09090b' }}>
      {panels.map((p, i) => {
        const start = SPLIT + i * STAGGER;
        if (frame < start) return null;
        const pop = interpolate(frame, [start, start + POP], [0, 1], { ...CLAMP, easing: outCubic });
        const popScale = 1.06 - 0.06 * pop;
        const pulse = 0.28 * (1 - pop);
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: p.z,
              clipPath: p.clip(),
              transform: `scale(${popScale})`,
              transformOrigin: `${p.centroidX}px 540px`,
            }}
          >
            <div
              style={{
                width: 1920,
                height: PAGE_H,
                transform: `translate(${p.tx}px, ${p.ty}px) scale(${p.baseScale})`,
                transformOrigin: `${p.originX}px ${p.originY}px`,
              }}
            >
              <Tab2Full />
            </div>
            {pulse > 0.005 && (
              <div style={{ position: 'absolute', inset: 0, background: `rgba(255,255,255,${pulse})` }} />
            )}
          </div>
        );
      })}

      {/* Signature 12° comic oblique white seam with dark ink casing */}
      {(seam1O > 0.005 || seam2O > 0.005) && (
        <svg
          width={1920}
          height={1080}
          style={{ position: 'absolute', inset: 0, zIndex: 5, pointerEvents: 'none' }}
        >
          {seam1O > 0.005 && (
            <g opacity={seam1O}>
              <line x1={750} y1={-10} x2={520} y2={1090} stroke="#09090b" strokeWidth={16} />
              <line x1={750} y1={-10} x2={520} y2={1090} stroke="#fafafa" strokeWidth={10} />
            </g>
          )}
          {seam2O > 0.005 && (
            <g opacity={seam2O}>
              <line x1={e3Top - 5} y1={-10} x2={e3Bot - 5} y2={1090} stroke="#09090b" strokeWidth={16} />
              <line x1={e3Top - 5} y1={-10} x2={e3Bot - 5} y2={1090} stroke="#fafafa" strokeWidth={10} />
            </g>
          )}
        </svg>
      )}
    </AbsoluteFill>
  );
};
