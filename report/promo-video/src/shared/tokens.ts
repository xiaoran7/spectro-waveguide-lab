// src/shared/tokens.ts
// Authentic SpectroLab visual tokens derived directly from entries/v1/src/styles.css
// plus exact librosa-measured beat grids (residual <= +-8ms) for Cuts A, B, and C.

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;

export const FONT_SANS =
  '"Inter", "HarmonyOS Sans SC", "MiSans", "PingFang SC", "Microsoft YaHei UI", system-ui, sans-serif';
export const FONT_MONO =
  '"JetBrains Mono", "Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

export const PALETTE = {
  dark: {
    bg: '#09090b',
    surface: '#111113',
    subtle: '#18181b',
    viewport: '#0c0c0e',
    border: 'rgba(255, 255, 255, 0.11)',
    text: '#fafafa',
    secondary: '#a1a1aa',
    muted: '#71717a',
  },
  light: {
    bg: '#fafafa',
    surface: '#ffffff',
    subtle: '#f4f4f5',
    viewport: '#0c0c0e',
    border: 'rgba(24, 24, 27, 0.11)',
    text: '#09090b',
    secondary: '#52525b',
    muted: '#71717a',
  },
  spectrum: {
    violet: '#818cf8',
    blue: '#60a5fa',
    cyan: '#38bdf8',
    emerald: '#34d399',
    emeraldDark: '#059669',
    amber: '#fbbf24',
    red: '#f87171',
    gradient:
      'linear-gradient(90deg, #60a5fa 0%, #38bdf8 24%, #34d399 50%, #fbbf24 76%, #f87171 100%)',
    prismGradient:
      'linear-gradient(92deg, #60a5fa 0%, #34d399 36%, #fbbf24 72%, #f87171 100%)',
  },
} as const;

export const CLAMP = {
  extrapolateLeft: 'clamp' as const,
  extrapolateRight: 'clamp' as const,
};

/** Deterministic PRNG (mulberry32) — zero Math.random() anywhere in video code. */
export const mulberry32 = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Deterministic sin hash in [0, 1). */
export const detHash = (n: number): number => {
  const s = Math.sin(n * 127.3 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
};

// ============================================================================
// Exact Librosa Beat-Grid Definitions (measured on exact trimmed start offsets)
// ============================================================================
export type BeatGrid = {
  bpm: number;
  beat0Sec: number;
  beatIntSec: number;
  bgmFile: string;
  bgmStartFromFrames: number;
  beatT: (n: number) => number;
  beatF: (n: number) => number;
};

const makeGrid = (
  bpm: number,
  beat0Sec: number,
  beatIntSec: number,
  bgmFile: string,
  offsetSec: number,
): BeatGrid => {
  const beatT = (n: number) => beat0Sec + n * beatIntSec;
  const beatF = (n: number) => Math.round(beatT(n) * FPS);
  return {
    bpm,
    beat0Sec,
    beatIntSec,
    bgmFile,
    bgmStartFromFrames: Math.round(offsetSec * FPS),
    beatT,
    beatF,
  };
};

// Cut A: bgm-tech-house.mp3 (offset 12.0s), BPM=123.994, calibrated to true rendered 40-130Hz kick attack (0.184s)
export const GRID_A = makeGrid(123.994, 0.184, 0.483892, 'audio/bgm/bgm-tech-house.mp3', 12.0);

// Cut B: house-vibez.mp3 (offset 4.0s), BPM=122.012, verified +0.83f from rendered kick attack
export const GRID_B = makeGrid(122.012, 0.0042, 0.491754, 'audio/bgm/house-vibez.mp3', 4.0);

// Cut C: cat-walk.mp3 (offset 30.0s), BPM=130.012, calibrated to true rendered 40-130Hz kick attack (0.077s)
export const GRID_C = makeGrid(130.012, 0.077, 0.461495, 'audio/bgm/cat-walk.mp3', 30.0);
