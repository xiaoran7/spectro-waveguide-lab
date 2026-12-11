// src/cutB/SceneB6_CraneAR.tsx
// Shot Card: opening/crane-rise-reveal (faithful to CraneRiseReveal.tsx)
// Starts tight on the 4x hi-res AR Eye-Box HUD (score 98/100, FOV 46.2°) at scale 2.15x (Q2 crisp!),
// holds 22f, then executes a single-progress Easing.out(quad) crane rise & pullback revealing
// the full light-mode Tab 5 3D AR Smart Glasses 3-Layer Exploded View workspace, with synchronized
// dark arrival pulse when the 3D AR glasses viewport crosses into view -> >= 50f true static hold!

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CLAMP, PALETTE } from '../shared/tokens';
import layout from '../live-layout.json';

const PAGE_H = layout.light.tab5.pageH; // 1539
const AR_BOX = layout.light.tab5.ar3dBox; // { x: 233, y: 266, w: 1088, h: 561 }
const HUD_BOX = layout.light.tab5.hudBox; // { x: 233, y: 843, w: 1088, h: 391 }

const HOLD = 22;
const MOVE_END = 122; // 100f smooth decelerating crane rise -> static hold 122..177 (55f!)
const ease = Easing.out(Easing.quad);

const F0 = { x: HUD_BOX.x + HUD_BOX.w / 2, y: HUD_BOX.y + HUD_BOX.h / 2 - 42 }; // Eye-Box HUD center (zero lower cards peeking below caption!)
const F1 = { x: 960, y: 614 }; // visTop = 614 - 540/0.85 = -21px -> full uncropped top header + 3D AR glasses + Eye-Box HUD!
const S0 = 2.28;
const S1 = 0.85;

const camAt = (frame: number) => {
  const p = Math.min(1, Math.max(0, (frame - HOLD) / (MOVE_END - HOLD)));
  const e = ease(p);
  const s = S0 + (S1 - S0) * e;
  const fx = F0.x + (F1.x - F0.x) * e;
  const fy = F0.y + (F1.y - F0.y) * e;
  return { s, tx: 960 - fx * s, ty: 540 - fy * s, visTop: fy - 540 / s };
};

// Exact frame when visible top edge crosses AR 3D glasses panel top
const arTriggerFrame = (() => {
  for (let f = HOLD; f <= MOVE_END; f++) {
    if (camAt(f).visTop <= AR_BOX.y + 80) return f;
  }
  return MOVE_END;
})();

export const SceneB6_CraneAR: React.FC = () => {
  const frame = useCurrentFrame();
  const { s, tx, ty } = camAt(frame);

  // Dark arrival pulse on light surface (calibrated rule: white surface uses darkening overlay!)
  const pulseOp = interpolate(frame, [arTriggerFrame, arTriggerFrame + 5, arTriggerFrame + 24], [0, 0.16, 0], CLAMP);

  return (
    <AbsoluteFill style={{ background: PALETTE.light.bg, overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          width: 1920,
          height: PAGE_H,
          transformOrigin: '0 0',
          transform: `translate(${tx}px, ${ty}px) scale(${s})`,
        }}
      >
        <Img
          src={staticFile('textures/live/light-tab5-exploded-full.png')}
          style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: PAGE_H, display: 'block' }}
        />

        {/* 4x hi-res HUD overlay at exact HUD_BOX so 2.05x opening close-up is razor sharp (Q2) */}
        <Img
          src={staticFile('textures/live/light-tab5-hud-4x.png')}
          style={{
            position: 'absolute',
            left: HUD_BOX.x,
            top: HUD_BOX.y,
            width: HUD_BOX.w,
            height: HUD_BOX.h,
            display: 'block',
          }}
        />

        {/* Synchronized arrival pulse when 3D AR Smart Glasses enters top of frame */}
        {pulseOp > 0.002 && (
          <div
            style={{
              position: 'absolute',
              left: AR_BOX.x,
              top: AR_BOX.y,
              width: AR_BOX.w,
              height: AR_BOX.h,
              borderRadius: 16,
              background: '#09090b',
              opacity: pulseOp,
              pointerEvents: 'none',
            }}
          />
        )}
      </div>
    </AbsoluteFill>
  );
};
