// src/cutC/SceneC1_BumperDecode.tsx
// Shot Cards: rhythm/trailer-grammar-moves (trailer-bumper) + typography/type-entrance-moves (scramble-decode)
// Faithful to TrailerBumper.tsx + ScrambleDecode.tsx:
// 0..30: 3 equal 10f rapid cuts (each with linear 1->1.04 micro-push so zero dead slides!)
// 30..36: PURE #000000 BLACK SILENCE (6f, zero elements inside!)
// 36..146: Monospace fixed-1ch deterministic ScrambleDecode locking left->right with 2f inverse flash
// + 380-780 nm progress bar + BrandMark emblem -> >= 40f true static hold!

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { BrandMarkSvg } from '../shared/BrandMark';
import { CLAMP, detHash, FONT_MONO, FONT_SANS, PALETTE } from '../shared/tokens';

const CUT_1 = 0;
const CUT_2 = 10;
const CUT_3 = 20;
const BLACK = 30;
const DECODE_START = 36;

const TEXT = 'SPECTROLAB';
const CHARSET = 'ABCDEF0123456789#%@&';
const LOCK_OFFSET = 14; // relative to DECODE_START -> locks from local 14..64 (global 50..100 -> 46f hold!)
const LOCK_STEP = 5;
const FLASH_LEN = 2;

const push = (frame: number, start: number) =>
  interpolate(frame, [start, start + 10], [1, 1.045], CLAMP);

export const SceneC1_BumperDecode: React.FC = () => {
  const frame = useCurrentFrame();

  // Segment 1-3: 3 rapid high-impact 3D visual hooks
  if (frame < BLACK) {
    if (frame < CUT_2) {
      return (
        <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
          <Img
            src={staticFile('textures/live/dark-tab1-absorb.png')}
            style={{
              width: 1920,
              height: 1080,
              transform: `scale(${push(frame, CUT_1)})`,
              transformOrigin: '48% 52%',
            }}
          />
        </AbsoluteFill>
      );
    }
    if (frame < CUT_3) {
      return (
        <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
          <Img
            src={staticFile('textures/live/dark-tab5-exploded.png')}
            style={{
              width: 1920,
              height: 1080,
              transform: `scale(${push(frame, CUT_2)})`,
              transformOrigin: '48% 52%',
            }}
          />
        </AbsoluteFill>
      );
    }
    // Cut 3: tight 1.55x punch-in on 3D AR Smart Glasses 3-layer TIR beams (4x sharp!)
    const s = 1.55 * push(frame, CUT_3);
    return (
      <AbsoluteFill style={{ background: '#000', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        <Img
          src={staticFile('textures/live/dark-tab5-3d-4x.png')}
          style={{
            width: 1520,
            height: 784,
            objectFit: 'cover',
            transform: `scale(${s})`,
            transformOrigin: '52% 52%',
          }}
        />
      </AbsoluteFill>
    );
  }

  // Segment 4: Pure #000000 black silence (6f — MUST contain zero elements!)
  if (frame < DECODE_START) {
    return <AbsoluteFill style={{ background: '#000000' }} />;
  }

  // Segment 5: Deterministic Scramble Decode
  const lf = frame - DECODE_START;
  const chars = TEXT.split('');
  const lockedCount = chars.filter((_, i) => lf >= LOCK_OFFSET + i * LOCK_STEP).length;
  const allLocked = lockedCount === chars.length;

  const markScale = interpolate(lf, [0, 14], [0.7, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.back(1.5)),
  });
  const subOp = interpolate(lf, [LOCK_OFFSET + chars.length * LOCK_STEP, LOCK_OFFSET + chars.length * LOCK_STEP + 10], [0, 1], CLAMP);

  return (
    <AbsoluteFill
      style={{
        background: '#070709',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 38,
      }}
    >
      <div style={{ transform: `scale(${markScale})` }}>
        <BrandMarkSvg size={108} idSuffix="c1" />
      </div>

      {/* Fixed-1ch monospace slot width prevents any horizontal jitter during scramble! */}
      <div
        style={{
          fontFamily: FONT_MONO,
          fontWeight: 800,
          fontSize: 136,
          letterSpacing: '0.06em',
          display: 'flex',
        }}
      >
        {chars.map((ch, i) => {
          const lockFrame = LOCK_OFFSET + i * LOCK_STEP;
          const locked = lf >= lockFrame;
          const flashing = locked && lf < lockFrame + FLASH_LEN;
          const tick = Math.floor(lf / 2);
          const scrambleChar = CHARSET[Math.floor(detHash(i * 101 + tick * 7 + 13) * CHARSET.length)];
          const shown = locked ? ch : scrambleChar;

          return (
            <span
              key={i}
              style={{
                display: 'inline-block',
                width: '1ch',
                textAlign: 'center',
                borderRadius: 8,
                color: flashing ? '#09090b' : locked ? '#fafafa' : '#52525b',
                background: flashing ? '#fafafa' : 'transparent',
              }}
            >
              {shown}
            </span>
          );
        })}
      </div>

      {/* Spectral progress bar synced to lockedCount */}
      <div
        style={{
          width: 820,
          height: 8,
          background: '#1c1c22',
          borderRadius: 4,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${(lockedCount / chars.length) * 100}%`,
            height: '100%',
            background: allLocked ? PALETTE.spectrum.gradient : '#38bdf8',
            borderRadius: 4,
          }}
        />
      </div>

      {/* Subtitle >= 36px (Q11) */}
      <div
        style={{
          fontFamily: FONT_SANS,
          fontSize: 38,
          fontWeight: 600,
          letterSpacing: '0.10em',
          color: '#a1a1aa',
          opacity: subOp,
        }}
      >
        3D 光学光谱仪 · AR 衍射光波导 · 全物理方程实算
      </div>
    </AbsoluteFill>
  );
};
