// src/cutB/SceneB4_RowEmbed.tsx
// Straight-on flat PageCam over light-mode Tab 4 Analytical Validation page. All 8 physics
// validation rows (< 0.5% error) drop from above with rotateX flattening & bottom emerald seam.

import React from 'react';
import { Easing, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CamKey, PageCam } from '../shared/PageCam';
import { CLAMP, PALETTE } from '../shared/tokens';
import layout from '../live-layout.json';

const PAGE_H = layout.light.tab4.pageH;
const ROWS = layout.light.tab4.validationRows; // 8 exact bboxes (y: 293..691)
const FLY_EASE = Easing.bezier(0.3, 0, 0.25, 1);
const pageSrc = staticFile('textures/live/light-tab4-validation-full.png');

// Straight-on smooth vertical pan parallel to row rain, then dead static hold from f=102..147 (45f!)
const CAM_KEYS: CamKey[] = [
  { frame: 0, cx: 960, cy: 400, zoom: 1.12 },
  { frame: 102, cx: 960, cy: 525, zoom: 1.06 },
  { frame: 147, cx: 960, cy: 525, zoom: 1.06 },
];

export const SceneB4_RowEmbed: React.FC = () => {
  const df = useCurrentFrame();

  return (
    <PageCam
      src="textures/live/light-tab4-validation-full.png"
      pageH={PAGE_H}
      keys={CAM_KEYS}
      bg={PALETTE.light.bg}
      ease={Easing.bezier(0.33, 0, 0.15, 1)}
    >
      {ROWS.map((r, i) => {
        const cue = 10 + i * 9; // rows 0..7 cues 10..73 -> last row lands at f85, seam ends at f93
        const land = cue + 12;

        // Clean porcelain slot patch hiding pre-baked row until landing
        const patchOp = interpolate(df, [land, land + 2], [1, 0], CLAMP);

        // Flying row cutout (texture crop, zero redraw mismatch per Q1)
        let flyer: React.ReactNode = null;
        if (df >= cue && df < cue + 16) {
          const p = interpolate(df, [cue, cue + 12], [0, 1], { ...CLAMP, easing: FLY_EASE });
          const appear = interpolate(df, [cue, cue + 3], [0, 1], CLAMP);
          const scale =
            df < land
              ? 1.055 - 0.06 * p
              : interpolate(df, [land, land + 4], [0.995, 1], {
                  ...CLAMP,
                  easing: Easing.out(Easing.quad),
                });
          const air = 1 - p;

          flyer = (
            <div
              key={`row-${i}`}
              style={{
                position: 'absolute',
                left: r.x,
                top: r.y,
                width: r.w,
                height: r.h,
                borderRadius: 8,
                overflow: 'hidden',
                backgroundColor: '#ffffff',
                backgroundImage: `url(${pageSrc})`,
                backgroundSize: `1920px ${PAGE_H}px`,
                backgroundPosition: `-${r.x}px -${r.y}px`,
                opacity: appear,
                transform: `perspective(900px) translateY(${-118 * air}px) rotateX(${16 * air}deg) scale(${scale})`,
                boxShadow: `0 ${26 * air}px ${52 * air}px rgba(9,9,11,${0.18 * air}), 0 ${6 * air}px ${14 * air}px rgba(9,9,11,${0.10 * air})`,
                zIndex: 10 + i,
                pointerEvents: 'none',
              }}
            />
          );
        }

        // Bottom-edge 2px emerald confirmation seam expanding from center (sits on table surface zIndex 2, below airborne rows!)
        let seam: React.ReactNode = null;
        if (df >= land && df < land + 8) {
          const spread = interpolate(df, [land, land + 5], [0, 1], {
            ...CLAMP,
            easing: Easing.out(Easing.cubic),
          });
          const seamOp = interpolate(df, [land, land + 2, land + 8], [1, 1, 0], CLAMP);
          const seamW = r.w * spread;
          seam = (
            <div
              key={`seam-${i}`}
              style={{
                position: 'absolute',
                left: r.x + (r.w - seamW) / 2,
                top: r.y + r.h - 2,
                width: seamW,
                height: 2,
                background: PALETTE.spectrum.emeraldDark,
                boxShadow: '0 0 8px rgba(5, 150, 105, 0.45)',
                opacity: seamOp,
                zIndex: 2,
                pointerEvents: 'none',
              }}
            />
          );
        }

        return (
          <React.Fragment key={i}>
            {patchOp > 0 && (
              <div
                style={{
                  position: 'absolute',
                  left: r.x - 4,
                  top: r.y - 1,
                  width: r.w + 8,
                  height: r.h + 2,
                  background: '#ffffff',
                  opacity: patchOp,
                  zIndex: 1,
                  pointerEvents: 'none',
                }}
              />
            )}
            {flyer}
            {seam}
          </React.Fragment>
        );
      })}
    </PageCam>
  );
};
