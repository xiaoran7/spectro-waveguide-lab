import numpy as np
import subprocess
from pathlib import Path
from scipy.signal import butter, filtfilt

OUT = Path(__file__).resolve().parent.parent / "public" / "audio" / "bgm" / "demo-ambient-pad.mp3"
OUT.parent.mkdir(parents=True, exist_ok=True)

sr = 44100
dur = 96.0
n = int(sr * dur)
t = np.arange(n, dtype=np.float64) / sr

# Serene scientific-studio chord progression (4 chords x 6s = 24s loop x 4 = 96s)
# Warm, minimal, non-intrusive: Cmaj9 -> Am9 -> Fmaj7 -> G6/9 (zero drums, zero harsh highs)
CHORDS = [
    [130.81, 196.00, 246.94, 293.66, 329.63],  # Cmaj9 (C3 G3 B3 D4 E4)
    [110.00, 164.81, 220.00, 246.94, 261.63],  # Am9   (A2 E3 A3 B3 C4)
    [174.61, 220.00, 261.63, 329.63, 392.00],  # Fmaj9 (F3 A3 C4 E4 G4)
    [196.00, 246.94, 293.66, 329.63, 440.00],  # G6/9  (G3 B3 D4 E4 A4)
]

chord_dur = 6.0
xfade = 1.4

left = np.zeros(n, dtype=np.float64)
right = np.zeros(n, dtype=np.float64)

num_chords = int(np.ceil(dur / chord_dur))
for ci in range(num_chords):
    notes = CHORDS[ci % len(CHORDS)]
    t0 = ci * chord_dur
    t1 = min(dur, (ci + 1) * chord_dur + xfade)
    i0 = int(t0 * sr)
    i1 = int(t1 * sr)
    seg_t = t[i0:i1] - t0
    seg_len = len(seg_t)
    # Smooth cosine attack & release envelope
    env = np.ones(seg_len, dtype=np.float64)
    att = min(seg_len, int(xfade * sr))
    rel = min(seg_len, int(xfade * sr))
    env[:att] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(att) / att)
    env[-rel:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(rel) / rel)

    # Gentle electric-piano / felt-pad shimmer
    l_seg = np.zeros(seg_len, dtype=np.float64)
    r_seg = np.zeros(seg_len, dtype=np.float64)
    for k, freq in enumerate(notes):
        # Slight stereo detune for lush studio width
        det = 0.0018 * (k - 2)
        ph_l = 2 * np.pi * (freq * (1 - det)) * seg_t + k * 0.7
        ph_r = 2 * np.pi * (freq * (1 + det)) * seg_t + k * 1.1
        # Fundamental + gentle 2nd harmonic + very soft 3rd harmonic
        w_l = np.sin(ph_l) + 0.18 * np.sin(2 * ph_l) + 0.05 * np.sin(3 * ph_l)
        w_r = np.sin(ph_r) + 0.18 * np.sin(2 * ph_r) + 0.05 * np.sin(3 * ph_r)
        # Soft breath LFO
        lfo = 0.88 + 0.12 * np.sin(2 * np.pi * (0.14 + k * 0.03) * seg_t)
        gain = 0.22 if k == 0 else 0.14
        l_seg += gain * w_l * lfo
        r_seg += gain * w_r * lfo

    # Very subtle bell-like gentle pulse on chord onset (warm Rhodes touch)
    top_f = notes[-1] * 2.0
    bell_env = np.exp(-seg_t / 1.8) * (1 - np.exp(-seg_t / 0.04))
    l_seg += 0.045 * bell_env * np.sin(2 * np.pi * top_f * seg_t)
    r_seg += 0.045 * bell_env * np.sin(2 * np.pi * (top_f * 1.0015) * seg_t)

    left[i0:i1] += l_seg * env
    right[i0:i1] += r_seg * env

# Warm low-pass filter at 1350 Hz so it never competes with speech or clicks
b, a = butter(3, 1350 / (sr / 2), btype="low")
left = filtfilt(b, a, left)
right = filtfilt(b, a, right)

# Normalize gently to -14 dB peak (Remotion plays at ~0.28 -> ~-25 dB serene background!)
peak = max(np.max(np.abs(left)), np.max(np.abs(right)), 1e-9)
target_peak = 10 ** (-6.0 / 20.0)
left = left / peak * target_peak
right = right / peak * target_peak

# Global fade-in 2s, fade-out 3s
fi = int(2.0 * sr)
fo = int(3.0 * sr)
left[:fi] *= np.linspace(0, 1, fi)
right[:fi] *= np.linspace(0, 1, fi)
left[-fo:] *= np.linspace(1, 0, fo)
right[-fo:] *= np.linspace(1, 0, fo)

stereo = np.stack([left, right], axis=1)
pcm = np.clip(stereo * 32767.0, -32768, 32767).astype(np.int16)

proc = subprocess.run(
    [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-f", "s16le", "-ar", str(sr), "-ac", "2", "-i", "pipe:0",
        "-c:a", "libmp3lame", "-b:a", "192k", str(OUT)
    ],
    input=pcm.tobytes(),
    check=True,
)
print(f"Created serene studio ambient bed: {OUT} ({OUT.stat().st_size / 1024:.1f} KB)")
