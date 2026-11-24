"""An original, procedurally synthesised music bed (no samples, no models): free to use, CC0.

Tech-house style at a given BPM in A minor (i-VI-III-VII), with a one-bar intro riser, a drop, a fill
halfway, an arpeggio in the second half and a stinger. Returns the exact beat grid so visuals and
sound effects can lock to it. Deterministic for a given seed.
"""
import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100
CHORDS = [(57, 60, 64), (57, 60, 65), (55, 60, 64), (55, 59, 62)]  # Am, F, C, G (voice-led)
ROOTS = [33, 29, 36, 31]


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def filt(x, kind, f):
    return sosfilt(butter(2, f, kind, fs=SR, output="sos"), x)


def saw(f, n, cents=0.0):
    ph = np.arange(n) * (f * 2 ** (cents / 1200)) / SR
    return 2 * (ph - np.floor(ph + 0.5))


def place(buf, x, at, gain=1.0, pan=0.0):
    i = int(round(at * SR))
    if i >= buf.shape[1]:
        return
    x = x[: buf.shape[1] - i]
    buf[0, i : i + len(x)] += x * gain * np.sqrt(0.5 * (1 - pan))
    buf[1, i : i + len(x)] += x * gain * np.sqrt(0.5 * (1 + pan))


def render(seconds=26.0, bpm=120.0, stinger=24.5, seed=7):
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    beat = 60.0 / bpm
    bar = 4 * beat
    drums, music = np.zeros((2, n)), np.zeros((2, n))
    t = lambda s: np.arange(int(s * SR)) / SR

    tk = t(0.45)
    kick = np.sin(2 * np.pi * np.cumsum(45 + 120 * np.exp(-tk / 0.035)) / SR) * np.exp(-tk / 0.26)
    kick[:150] += filt(rng.standard_normal(150), "high", 3000) * 0.3
    tc = t(0.3)
    clap = sum(np.roll(filt(rng.standard_normal(len(tc)), "band", [900, 3600]) * np.exp(-tc / 0.05), int(d * SR)) for d in (0, 0.009, 0.018)) * 0.5
    hat_c = filt(rng.standard_normal(int(0.05 * SR)), "high", 7500) * np.exp(-t(0.05) / 0.012)
    hat_o = filt(rng.standard_normal(int(0.2 * SR)), "high", 6500) * np.exp(-t(0.2) / 0.06)
    crash = filt(rng.standard_normal(int(1.6 * SR)), "high", 4000) * np.exp(-t(1.6) / 0.45)

    beats = [round(i * beat, 4) for i in range(int(stinger / beat) + 1)]
    drop = bar  # the first bar is the intro
    for b in beats:
        if b >= stinger:
            break
        if b >= drop:
            place(drums, kick, b, 0.95)
            k = int(round(b / beat)) % 4
            if k in (1, 3):
                place(drums, clap, b, 0.55)
            place(drums, hat_o, b + beat / 2, 0.22, pan=0.25)
            for s in (0.25, 0.75):
                place(drums, hat_c, b + beat * s, 0.12, pan=-0.3)
    fill = drop + 5 * bar - beat  # a snare fill into the second half
    for i in range(8):
        place(drums, clap, fill + i * beat / 8, 0.18 + 0.05 * i)
    for at in (drop, drop + 6 * bar, stinger):
        place(drums, crash, at, 0.35)
    place(drums, kick, stinger, 1.0)

    # Sidechain: everything melodic ducks under each kick.
    side = np.ones(n)
    for b in beats:
        if drop <= b < stinger:
            i = int(b * SR)
            m = min(n - i, int(0.3 * SR))
            side[i : i + m] *= 1 - 0.65 * np.exp(-np.arange(m) / SR / 0.09)

    for k in range(int(np.ceil(stinger / bar))):
        start = k * bar
        length = min(bar, stinger - start)
        if length <= 0:
            break
        m = int(length * SR)
        chord = CHORDS[k % 4]
        pad = sum(saw(hz(p), m, c) for p in chord for c in (-8, 8)) / 6
        pad = filt(pad, "low", 900 if start < drop else 2200) * np.minimum(1, np.arange(m) / (0.04 * SR))
        place(music, pad, start, 0.32, pan=-0.15)
        place(music, np.roll(pad, int(0.375 * SR)) * 0.5, start, 0.32 * 0.45, pan=0.5)
        if start >= drop:
            root = hz(ROOTS[k % 4])
            for i in range(4):
                tb = t(0.2)
                bass = (saw(root, len(tb)) * 0.6 + np.sin(2 * np.pi * root * tb) * 0.8) * np.exp(-tb / 0.12)
                place(music, filt(bass, "low", 500), start + i * beat + beat / 2, 0.55)
        if start >= drop + 5 * bar:
            notes = [chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[1] + 24]
            for i in range(int(length / (beat / 4))):
                tp = t(0.14)
                pl = filt(saw(hz(notes[i % 4]), len(tp)), "low", 3200) * np.exp(-tp / 0.05)
                place(music, pl, start + i * beat / 4, 0.12, pan=0.35 if i % 2 else -0.35)

    # Intro riser into the drop, and the final chord stab.
    tr = t(drop)
    riser = filt(rng.standard_normal(len(tr)), "band", [1500, 6000]) * (tr / drop) ** 2 * 0.25
    riser += np.sin(2 * np.pi * np.cumsum(200 + 1000 * (tr / drop) ** 2) / SR) * (tr / drop) ** 3 * 0.12
    place(music, riser, 0.0, 1.0)
    ts = t(seconds - stinger)
    stab = sum(saw(hz(p), len(ts), c) for p in CHORDS[0] for c in (-8, 8)) / 6
    place(music, filt(stab, "low", 2500) * np.exp(-ts / 0.5), stinger, 0.5)

    music *= side
    mix = drums + music
    mix = np.tanh(1.3 * mix) / np.tanh(1.3)
    mix *= 0.89 / max(1e-9, np.abs(mix).max())
    downbeats = [b for b in beats if abs((b / bar) - round(b / bar)) < 1e-6]
    return mix.T.astype(np.float32), {"bpm": bpm, "beats": beats, "downbeats": downbeats, "drop": drop, "fill": fill, "stinger": stinger, "seconds": seconds, "seed": seed}
