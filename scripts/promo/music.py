"""Synthesise the homepage promo soundtrack with numpy: F major, 80 BPM, four acts of 16 beats (48 s).

Every sound effect is placed on the beat that scene.js exports in cues.json, so the music and the
picture come from one timeline. Run through render.mjs rather than directly: it writes cues.json first
and encodes the result into web/public/promo/theme.m4a.

Requires Python 3 with numpy and scipy (`pip install numpy scipy`).
"""
import json
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, fftconvolve

SR = 48000
cues = json.load(open("cues.json", encoding="utf-8"))
BEAT = 60 / cues["bpm"]
DUR = cues["beats"] * BEAT
N = int(round(DUR * SR))
PAD = SR * 4
dry = np.zeros((2, N + PAD))
wet_send = np.zeros((2, N + PAD))
rng = np.random.default_rng(7)
SEMI = {"C": 0, "C#": 1, "Db": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "Ab": 8, "A": 9, "Bb": 10, "B": 11}


def hz(n):
    return 440 * 2 ** ((12 * (int(n[-1]) + 1) + SEMI[n[:-1]] - 69) / 12)


def tt(d):
    return np.arange(int(d * SR)) / SR


def filt(x, kind, fc, order=2):
    return sosfilt(butter(order, fc, kind, fs=SR, output="sos"), x)


def noise(d):
    return rng.standard_normal(int(d * SR))


def add(sig, beat, gain=1.0, pan=0.0, rev=0.35):
    i = int(round(beat * BEAT * SR))
    if i >= N + PAD or i < 0:
        return
    s = sig[: N + PAD - i] * gain
    l, r = np.cos((pan + 1) * np.pi / 4) * 1.414, np.sin((pan + 1) * np.pi / 4) * 1.414
    for ch, g in ((0, l), (1, r)):
        dry[ch, i : i + len(s)] += s * g
        wet_send[ch, i : i + len(s)] += s * g * rev


# ---------- instruments ----------
def musicbox(f, d=2.6):
    t = tt(d)
    s = np.sin(2 * np.pi * f * t) * np.exp(-t * 2.0)
    s += 0.26 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 4)
    s += 0.09 * np.sin(2 * np.pi * f * 3.01 * t) * np.exp(-t * 6)
    s += 0.05 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t * 14)
    return s * np.minimum(1, t / 0.003) * 0.5


def bell(f, d=3.2):
    t = tt(d)
    parts = [(1, 1, 1.5), (2.0, 0.3, 2.6), (2.76, 0.22, 3.4), (5.4, 0.1, 6), (8.93, 0.04, 9)]
    s = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * dk) for r, a, dk in parts)
    return filt(s * np.minimum(1, t / 0.002), "low", 7000) * 0.35


def kalimba(f, d=1.6):
    t = tt(d)
    s = np.sin(2 * np.pi * f * t + 0.35 * np.sin(2 * np.pi * f * t) * np.exp(-t * 30)) * np.exp(-t * 3.4)
    s += 0.14 * np.sin(2 * np.pi * f * 6.1 * t) * np.exp(-t * 14)
    return s * np.minimum(1, t / 0.002) * 0.4


def pad(notes, beats, attack=0.8, cutoff=1500):
    d = beats * BEAT
    t = tt(d + 1.6)
    s = np.zeros_like(t)
    for n in notes:
        f = hz(n)
        for k, det in enumerate((-0.0045, 0, 0.005)):
            vib = 0.0015 * np.sin(2 * np.pi * (4.6 + k * 0.7) * t)
            for h in range(1, 7):
                s += np.sin(2 * np.pi * f * (1 + det) * h * t * (1 + vib) + k * h) / h**1.8
    env = np.minimum(1, t / attack) * np.where(t < d, 1, np.exp(-(t - d) * 2.4))
    return filt(s * env, "low", cutoff) * 0.05 / len(notes)


def bass(n, beats):
    d = beats * BEAT
    t = tt(d + 0.6)
    f = hz(n)
    s = np.sin(2 * np.pi * f * t) + 0.18 * np.sin(4 * np.pi * f * t)
    return s * np.minimum(1, t / 0.02) * np.exp(-t * 0.7) * np.where(t < d, 1, np.exp(-(t - d) * 8)) * 0.24


def click(f=2500, d=0.05, bright=0.4):
    t = tt(d)
    return np.sin(2 * np.pi * f * t) * np.exp(-t * 110) + bright * filt(noise(d), "band", [3000, 8000]) * np.exp(-t * 140)


def sweep(f0, f1, d, decay=12):
    t = tt(d)
    ph = 2 * np.pi * np.cumsum(f0 * (f1 / f0) ** (t / d)) / SR
    return np.sin(ph) * np.exp(-t * decay) * np.minimum(1, t / 0.005)


def notes(seq, start, step, fn, gain, pan=0.0, rev=0.35):
    for k, n in enumerate(seq.split()):
        if n != "-":
            add(fn(hz(n)), start + k * step, gain, pan, rev)


# ================= act 1 · breaking out (beats 0-16) =================
# 0-3: a low drone and terminal air, cut off by the breakout
d = 3 * BEAT
t = tt(d + 0.3)
env = np.minimum(1, t / 1.2) * np.where(t < d, 1, np.exp(-(t - d) * 30))
drone = (np.sin(2 * np.pi * hz("F2") * t) + 0.5 * np.sin(2 * np.pi * hz("C3") * t) + 0.25 * np.sin(2 * np.pi * hz("F3") * t * 1.002)) * env
add(drone, 0, 0.1, 0, 0.2)
add(filt(noise(d + 0.3), "band", [3000, 9000]) * env * (t / d) ** 2, 0, 0.007, 0, 0.3)

# breakout: an F major bloom plus tinkling pixel debris
add(pad(["F3", "C4", "A4", "F5"], 1, 0.05, 2600), 3, 1.1, 0, 0.6)
notes("F5 A5 C6 F6", 3, 0.04, bell, 0.28, 0.1, 0.6)
pent = ["F6", "G6", "A6", "C7", "D7"]
for k in range(10):
    add(bell(hz(pent[rng.integers(5)]), 1.6), 3.25 + k * 0.125 + rng.uniform(0, 0.05), 0.09 * (1 - k / 12), rng.uniform(-0.8, 0.8), 0.6)

# 4-16: music-box theme over pad and bass
MELODY1 = [(4, "C6"), (5, "A5"), (6, "F5"), (6.5, "G5"), (7, "A5"), (8, "D6"), (9, "A5"), (9.5, "F5"), (10, "G5"), (10.5, "E5"), (11, "G5"), (13, "D6"), (13.5, "C6"), (14, "C6"), (14.5, "D6"), (15, "E6"), (15.5, "G6")]
for b, n in MELODY1:
    add(musicbox(hz(n)), b, 0.5, 0.2)
for b, ns, beats, g in [(4, ["F3", "C4", "A4"], 4, 0.55), (8, ["D3", "A3", "F4"], 2, 0.6), (10, ["C3", "G3", "E4"], 2, 0.6), (12, ["Bb2", "F3", "D4", "A4"], 2, 0.95), (14, ["C3", "G3", "E4"], 2, 0.8)]:
    add(pad(ns, beats), b, g, 0, 0.5)
for b, n, beats in [(4, "F2", 4), (8, "D2", 2), (10, "C2", 2), (12, "Bb1", 2), (14, "C2", 2)]:
    add(bass(n, beats), b, 0.8, 0, 0.05)
notes("Bb3 F4 Bb4 D5 C4 G4 C5 E5", 12, 0.5, kalimba, 0.32, -0.35)

# reverse swell into the touch
d = 0.9 * BEAT
t = tt(d)
add(filt(noise(d), "band", [1500, 7000]) * (t / d) ** 3, 12 - 0.9, 0.03, 0, 0.3)


# ================= act 2 · building the site (beats 16-32) =================
def kick(g=1.0):
    t = tt(0.35)
    return np.sin(2 * np.pi * np.cumsum(120 * np.exp(-t * 28) + 48) / SR) * np.exp(-t * 9) * g


def hat(d=0.04):
    t = tt(d)
    return filt(noise(d), "high", 7000) * np.exp(-t * 90)


def clap():
    t = tt(0.18)
    env = sum(np.exp(-np.maximum(t - o, 0) * 60) * (t >= o) for o in (0, 0.012, 0.024))
    return filt(noise(0.18), "band", [900, 3500]) * env * 0.5


def pluck(f, d=0.5):
    t = tt(d)
    return (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t)) * np.exp(-t * 14) * np.minimum(1, t / 0.002) * 0.5


# 16-20 sketch: music box, kalimba arpeggios, shaker
for b, n in [(16, "A5"), (16.5, "C6"), (17, "F6"), (18, "E6"), (18.5, "D6"), (19, "C6"), (19.5, "G5")]:
    add(musicbox(hz(n)), b, 0.45, 0.2)
add(bell(hz("A5")), 16, 0.25, 0, 0.6)
notes("F4 C5 F5 A5 F5 C5 A4 C5 C4 G4 C5 E5 C5 G4 E4 G4", 16, 0.25, kalimba, 0.26, -0.35)
for b, ns, beats, g in [(16, ["F3", "C4", "A4"], 2, 0.7), (18, ["C3", "G3", "E4"], 2, 0.7)]:
    add(pad(ns, beats), b, g, 0, 0.5)
for b, n in [(16, "F2"), (18, "C2")]:
    add(bass(n, 2), b, 0.8, 0, 0.05)
for k in range(64):
    add(hat(), 16 + k * 0.25, 0.05 if k % 2 else 0.025, 0.25, 0.1)

# 20-24 build: a chord per beat over four-on-the-floor kicks
CH = [("F3 C4 A4", "F2"), ("C3 G3 E4", "C2"), ("D3 A3 F4", "D2"), ("Bb2 F3 D4", "Bb1")]
for k in range(4):
    ns, bn = CH[k]
    add(pad(ns.split(), 1), 20 + k, 0.75, 0, 0.5)
    add(bass(bn, 1), 20 + k, 0.8, 0, 0.05)
for k in range(4):
    add(kick(), 20 + k, 0.5, 0, 0.02)
for k in range(4):
    add(clap(), 20.5 + k, 0.22, 0, 0.3)
notes("F4 A4 C5 F5 C4 E4 G4 C5 D4 F4 A4 D5 Bb3 D4 F4 Bb4", 20, 0.25, kalimba, 0.22, -0.35)
add(pad(["F3", "C4", "A4", "F5"], 0.5), 23.5, 0.6, 0, 0.5)

# 24-27.2 the bug: kicks drop out for sneaky D minor plucks
for k, n in enumerate("D3 F3 A3 F3 C#3 E3 A3 E3 D3 F3 A3 D4 C#4 A3 E3 C#3 D3 F3 A3 C#4 D4".split()):
    add(pluck(hz(n)), 24 + k * 0.125 * 1.2, 0.55, -0.1, 0.15)
for b, ns, beats in [(24, ["D3", "A3", "F4"], 1), (25, ["A2", "E3", "C#4"], 1), (26, ["D3", "A3", "F4"], 0.5), (26.5, ["A2", "E3", "C#4"], 0.7)]:
    add(pad(ns, beats, 0.1), b, 0.45, 0, 0.4)

# 27.2 caught -> 28 launch: big F major chord, cymbal-like shimmer, bell theme
add(pad(["F3", "C4", "A4", "F5"], 2.5, 0.05, 2800), 28, 1.0, 0, 0.6)
t = tt(3.0)
add(filt(noise(3.0), "high", 6000) * np.exp(-t * 2.2), 28, 0.04, 0, 0.5)
for b, n in [(28, "F6"), (28.5, "E6"), (29, "C6"), (29.5, "A5"), (30, "Bb5"), (30.5, "D6"), (31, "E6"), (31.5, "G6")]:
    add(bell(hz(n)), b, 0.3, 0.1, 0.5)
    add(musicbox(hz(n)), b, 0.25, -0.1)
for b, ns, beats in [(30, ["Bb2", "F3", "D4"], 1), (31, ["C3", "G3", "E4", "Bb4"], 1)]:
    add(pad(ns, beats), b, 0.8, 0, 0.5)
for b, n, beats in [(28, "F2", 2), (30, "Bb1", 1), (31, "C2", 1)]:
    add(bass(n, beats), b, 0.9, 0, 0.05)
for k in range(4):
    add(kick(), 28 + k, 0.45, 0, 0.02)
for k in range(4):
    add(clap(), 28.5 + k, 0.22, 0, 0.3)
for k in range(12):
    add(bell(hz(pent[rng.integers(5)]), 1.4), 28 + k * 0.125, 0.08, rng.uniform(-0.8, 0.8), 0.6)


# ================= act 3 · the first image (beats 32-48) =================
# 32-35 into the canvas, typing the prompt: dreamy pad, sparse music box
add(pad(["F3", "C4", "A4", "E5"], 2, 0.3, 2200), 32, 0.9, 0, 0.6)
add(pad(["D3", "A3", "F4", "C5"], 1, 0.4), 34, 0.7, 0, 0.6)
notes("F5 A5 C6 E6", 32, 0.06, bell, 0.22, 0, 0.7)
for b, n in [(32.5, "C6"), (33, "A5"), (34, "F5"), (34.5, "A5")]:
    add(musicbox(hz(n)), b, 0.4, 0.2)
add(bass("F2", 2), 32, 0.6, 0, 0.05)
add(bass("D2", 1), 34, 0.6, 0, 0.05)
# 35-39 particle stream: rising harmony, climbing bell sixteenths, heartbeat kicks
for b, ns, bn in [(35, "Bb2 F3 D4", "Bb1"), (36, "C3 G3 E4", "C2"), (37, "D3 A3 F4", "D2"), (38, "Bb2 F3 D4", "Bb1"), (38.5, "C3 G3 E4 Bb4", "C2")]:
    beats = 0.5 if b == 38 or b == 38.5 else 1
    add(pad(ns.split(), beats), b, 0.8, 0, 0.5)
    add(bass(bn, beats), b, 0.8, 0, 0.05)
climb = "Bb4 D5 F5 Bb5 C5 E5 G5 C6 D5 F5 A5 D6 F5 Bb5 C6 E6".split()
for k in range(16):
    add(bell(hz(climb[k]), 1.2), 35 + k * 0.25, 0.1 + k * 0.012, -0.5 + (k % 4) * 0.33, 0.5)
for k in range(4):
    add(kick(), 35 + k, 0.25 + k * 0.1, 0, 0.02)
d = 3.9 * BEAT
t = tt(d)
add(filt(noise(d), "band", [2000, 9000]) * (t / d) ** 2.5, 35.1, 0.05, 0, 0.4)
# 39 reveal: big F major chord and the melodic peak
add(pad(["F3", "C4", "A4", "F5"], 1, 0.05, 3000), 39, 1.0, 0, 0.6)
t = tt(2.5)
add(filt(noise(2.5), "high", 6000) * np.exp(-t * 2.4), 39, 0.04, 0, 0.5)
notes("F5 A5 C6 F6", 39, 0.05, bell, 0.3, 0, 0.6)
# 39-43 montage: kicks, offbeat claps, kalimba sixteenths
for k, (ns, bn) in enumerate([("F3 C4 A4", "F2"), ("C3 G3 E4", "C2"), ("D3 A3 F4", "D2"), ("Bb2 F3 D4", "Bb1")]):
    if k:
        add(pad(ns.split(), 1), 39 + k, 0.7, 0, 0.5)
    add(bass(bn, 1), 39 + k, 0.8, 0, 0.05)
for k in range(4):
    add(kick(), 39 + k, 0.45, 0, 0.02)
    add(clap(), 39.5 + k, 0.2, 0, 0.3)
notes("F4 A4 C5 F5 C5 A4 F4 A4 C4 E4 G4 C5 G4 E4 C4 E4 D4 F4 A4 D5 A4 F4 D4 F4 Bb3 D4 F4 Bb4 F4 D4 Bb3 D4", 39, 0.125, kalimba, 0.17, -0.35)
for k in range(32):
    add(hat(), 39 + k * 0.125, 0.04 if k % 2 else 0.02, 0.25, 0.1)
for b, n in [(39.5, "A5"), (40, "C6"), (40.5, "E6"), (41, "D6"), (41.5, "F6"), (42, "D6"), (42.5, "C6")]:
    add(musicbox(hz(n)), b, 0.35, 0.2)
# 43-44.5 the card tips: sneaky plucks; 44.5 set straight -> 45 warm chord
for k, n in enumerate("D3 F3 A3 C#4 A3 F3".split()):
    add(pluck(hz(n)), 43.25 + k * 0.2, 0.45, -0.1, 0.15)
add(pad(["A2", "E3", "C#4"], 1.2, 0.2), 43.3, 0.4, 0, 0.4)
add(pad(["Bb2", "F3", "D4"], 0.5), 44.5, 0.8, 0, 0.5)
add(pad(["F3", "C4", "A4", "E5"], 1.5), 45, 0.8, 0, 0.6)
add(bass("F2", 1.5), 45, 0.7, 0, 0.05)
for b, n in [(45, "A5"), (45.5, "C6"), (46, "E6")]:
    add(musicbox(hz(n)), b, 0.35, 0.2)
# 46.6 the hearts merge -> 47-48 dominant lift into act 4
add(pad(["F3", "C4", "A4", "G5"], 0.4, 0.05, 2600), 46.6, 0.9, 0, 0.6)
add(pad(["C3", "G3", "E4", "Bb4"], 1, 0.3), 47, 0.9, 0, 0.6)
add(bass("C2", 1), 47, 0.8, 0, 0.05)


# ================= act 4 · filling the canvas (beats 48-64) =================
# 48-52 the wall spreads: the fullest section, bell theme, kicks, sparkles
for k, (ns, bn) in enumerate([("F3 C4 A4", "F2"), ("C3 G3 E4", "C2"), ("D3 A3 F4", "D2"), ("Bb2 F3 D4", "Bb1")]):
    add(pad(ns.split(), 1), 48 + k, 0.85, 0, 0.5)
    add(bass(bn, 1), 48 + k, 0.9, 0, 0.05)
    add(kick(), 48 + k, 0.5, 0, 0.02)
    add(clap(), 48.5 + k, 0.22, 0, 0.3)
for b, n in [(48, "C6"), (48.5, "A5"), (49, "G5"), (49.5, "C6"), (50, "D6"), (50.5, "F6"), (51, "E6"), (51.5, "G6")]:
    add(bell(hz(n)), b, 0.3, 0.1, 0.5)
    add(musicbox(hz(n)), b, 0.3, -0.1)
notes("F4 A4 C5 F5 C4 E4 G4 C5 D4 F4 A4 D5 Bb3 D4 F4 Bb4", 48, 0.25, kalimba, 0.2, -0.35)
for k in range(24):
    add(bell(hz(pent[rng.integers(5)]), 1.2), 48.4 + k * 0.125, 0.06, rng.uniform(-0.8, 0.8), 0.6)
for k in range(16):
    add(hat(), 48 + k * 0.25, 0.045 if k % 2 else 0.025, 0.25, 0.1)
# 52-54 giant Clawd: F major reveal, then room for the blink and wave
add(pad(["F3", "C4", "A4", "F5"], 2, 0.05, 2800), 52, 0.9, 0, 0.6)
add(bass("F2", 2), 52, 0.9, 0, 0.05)
for b, n in [(52.5, "A5"), (53, "C6")]:
    add(musicbox(hz(n)), b, 0.3, 0.2)
# 54.2-56.5 morph: Bb -> C with harp-like rising arpeggios
add(pad(["Bb2", "F3", "D4", "A4"], 1.3), 54.2, 0.85, 0, 0.6)
add(pad(["C3", "G3", "E4", "Bb4"], 1.0), 55.5, 0.9, 0, 0.6)
add(bass("Bb1", 1.3), 54.2, 0.8, 0, 0.05)
add(bass("C2", 1.0), 55.5, 0.8, 0, 0.05)
harp = "Bb3 D4 F4 Bb4 D5 F5 Bb5 D6 C4 E4 G4 C5 E5 G5 C6 E6".split()
for k, n in enumerate(harp):
    add(kalimba(hz(n)), 54.3 + k * 0.13, 0.22, -0.6 + k * 0.08, 0.5)
# 56.5 heart: warm F major, then the opening music-box theme returns
add(pad(["F3", "C4", "A4", "E5"], 1.5, 0.1, 2400), 56.5, 0.9, 0, 0.6)
for b, ns, beats, g in [(58, ["D3", "A3", "F4"], 1, 0.6), (59, ["Bb2", "F3", "D4"], 0.5, 0.6), (59.5, ["C3", "G3", "E4"], 0.5, 0.6), (60, ["F3", "C4", "A4"], 2, 0.55), (62, ["F3", "C4", "A4", "F5"], 1.2, 0.35)]:
    add(pad(ns, beats), b, g, 0, 0.6)
for b, n, beats in [(56.5, "F2", 1.5), (58, "D2", 1), (59, "Bb1", 0.5), (59.5, "C2", 0.5), (60, "F2", 2)]:
    add(bass(n, beats), b, 0.6, 0, 0.05)
for b, n in [(57.5, "C6"), (58, "A5"), (59, "F5"), (59.5, "G5"), (60, "A5"), (61, "C6"), (62, "F6")]:
    add(musicbox(hz(n)), b, 0.45, 0.2)
for k, n in enumerate(["F4", "A4", "C5", "F5"]):
    add(musicbox(hz(n)), 62.5 + k * 0.08, 0.2, -0.2)

# ================= sound effects =================
step_k = 0
for b, name, *rest in cues["sfx"]:
    if name == "step":
        step_k += 1
        add(click(2500 if step_k % 2 else 2100), b, 0.07, 0.3, 0.15)
    elif name == "hop":
        add(sweep(380, 874, 0.22), b, 0.14, 0.2)
    elif name == "land":
        t = tt(0.14)
        add(np.sin(2 * np.pi * 160 * t) * np.exp(-t * 32), b, 0.2, 0, 0.1)
    elif name == "scribble":
        d = rest[0] * BEAT
        t = tt(d)
        am = np.clip(0.55 + 0.45 * np.sin(2 * np.pi * 11 * t + np.sin(2 * np.pi * 3 * t) * 2), 0, 1)
        add(filt(noise(d), "band", [2000, 6500]) * am * np.minimum(1, np.minimum(t, d - t) / 0.04), b, 0.02, -0.25, 0.1)
    elif name == "nod":
        notes("C6 F6", b, 0.12, kalimba, 0.2, 0.2)
    elif name == "type":
        t = tt(0.04)
        add(filt(noise(0.04), "band", [2000, 7000]) * np.exp(-t * 120), b + rng.uniform(0, 0.03), 0.05, 0.3, 0.1)
    elif name == "token":
        add(sweep(500, 1400, 0.3, 6), b, 0.05, 0.3, 0.4)
    elif name == "snap":
        f = hz(["F5", "A5", "C6", "F6", "A6"][rest[0]])
        add(pluck(f, 0.6), b, 0.4, -0.1, 0.3)
        add(click(3200, 0.03, 0.8), b, 0.08, 0, 0.1)
        add(bell(f * 2, 1.2), b, 0.08, 0.2, 0.5)
    elif name == "node":
        add(kalimba(hz(["C6", "E6", "G6"][rest[0]])), b, 0.25, -0.2)
    elif name == "bugpop":
        add(sweep(1500, 700, 0.12, 20), b, 0.12, 0.2)
    elif name == "skitter":
        add(click(3400 + rng.uniform(-400, 400), 0.02, 0.6), b + rng.uniform(0, 0.04), 0.035, 0.2, 0.05)
    elif name == "knock":
        t = tt(0.1)
        add(np.sin(2 * np.pi * 420 * t) * np.exp(-t * 40) + 0.3 * filt(noise(0.1), "band", [500, 2000]) * np.exp(-t * 60), b, 0.25, -0.2, 0.2)
    elif name == "glitch":
        d = 0.35
        t = tt(d)
        x = np.sign(np.sin(2 * np.pi * (300 + 900 * (t * 37 % 1)) * t)) * (np.floor(t * 60) % 2)
        add(filt(x, "band", [400, 5000]) * np.exp(-t * 6), b, 0.07, 0, 0.2)
    elif name == "bonk":
        add(sweep(900, 260, 0.35, 7), b, 0.2, 0, 0.2)
    elif name == "gotcha":
        t = tt(0.25)
        add(filt(noise(0.25), "low", 1200) * np.exp(-t * 16), b, 0.15, 0, 0.2)
        notes("F5 A5 C6", b, 0.04, kalimba, 0.3, 0.1)
    elif name == "fix":
        add(sweep(500, 1000, 0.25, 4), b, 0.06, 0, 0.3)
        add(bell(hz("C7"), 2), b + 0.3, 0.2, 0.2, 0.6)
    elif name == "five":
        add(clap(), b, 0.35, 0, 0.3)
        notes("C6 F6", b, 0.06, bell, 0.2, 0.1, 0.6)
    elif name == "launch":
        t = tt(1.0)
        add(np.sin(2 * np.pi * np.cumsum(80 * np.exp(-t * 4) + 42) / SR) * np.exp(-t * 3), b, 0.5, 0, 0.1)
    elif name == "riser2":
        d = (31.95 - b) * BEAT
        t = tt(d)
        add(filt(noise(d), "band", [1200, 8000]) * (t / d) ** 2.2, b, 0.07, 0, 0.3)
        add(sweep(200, 1600, d, 0.3) * (t / d), b, 0.05, 0, 0.3)
    elif name == "dive":
        d = 0.5 * BEAT
        t = tt(d)
        add(filt(noise(d), "low", 3000) * np.sin(np.pi * t / d) ** 2, b, 0.1, 0, 0.4)
    elif name == "arrive":
        d = 0.8
        t = tt(d)
        add(filt(noise(d), "low", 2500) * np.exp(-t * 5), b, 0.08, 0, 0.5)
    elif name == "tap":
        t = tt(0.15)
        f = hz("C6")
        add(np.sin(2 * np.pi * f * t) * np.exp(-t * 45) + 0.4 * np.sin(2 * np.pi * f * 2.7 * t) * np.exp(-t * 90), b, 0.18, -0.2)
    elif name == "key2":
        t = tt(0.05)
        add(filt(noise(0.05), "band", [1500, 5000]) * np.exp(-t * 100) + 0.3 * np.sin(2 * np.pi * 220 * t) * np.exp(-t * 70), b, 0.09, -0.15, 0.1)
    elif name == "press":
        add(kick(), b, 0.4, 0, 0.1)
        add(sweep(300, 900, 0.4, 5), b, 0.08, 0, 0.4)
    elif name == "reveal":
        t = tt(1.2)
        add(np.sin(2 * np.pi * np.cumsum(90 * np.exp(-t * 3) + 44) / SR) * np.exp(-t * 2.6), b, 0.5, 0, 0.1)
        add(bell(hz("F6")), b, 0.35, 0.1, 0.7)
        add(bell(hz("C7")), b + 0.05, 0.2, -0.2, 0.7)
    elif name == "gen":
        add(sweep(600, 2000, 0.3, 5), b, 0.06, 0.2, 0.4)
        add(filt(noise(0.2), "high", 4000) * np.exp(-tt(0.2) * 15), b, 0.04, 0.2, 0.3)
    elif name == "link":
        add(sweep(700, 1400, 0.16, 12), b, 0.05, -0.3, 0.2)
    elif name == "npop":
        add(kalimba(hz(["C6", "D6", "F6", "G6", "A6"][rest[0]])), b, 0.3, 0.1)
        add(bell(hz(["C7", "D7", "F7", "G7", "A7"][rest[0]]), 1.0), b, 0.05, 0.3, 0.6)
    elif name == "uhoh":
        add(bell(hz("E6"), 1.2), b, 0.26, 0.3)
        t = tt(1.2)
        f = hz("C6") * (1 - 0.03 * np.minimum(1, t / 0.3))
        add(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 3.5) * 0.35, b + 0.25, 0.35, 0.3)
    elif name == "rescue":
        for k, n in enumerate(["F5", "A5", "C6", "F6"]):
            add(bell(hz(n)), b + k / 6, 0.28, -0.2 + k * 0.13, 0.5)
    elif name == "heart":
        notes("A5 C6 F6", b, 0.09, musicbox, 0.32, 0.1)
    elif name == "merge":
        notes("F5 A5 C6 E6 G6", b, 0.06, bell, 0.26, 0, 0.7)
        t = tt(1.0)
        add(np.sin(2 * np.pi * np.cumsum(70 * np.exp(-t * 3) + 45) / SR) * np.exp(-t * 3), b, 0.3, 0, 0.1)
        for k in range(8):
            add(bell(hz(pent[rng.integers(5)]), 1.4), b + 0.2 + k * 0.12, 0.06, rng.uniform(-0.8, 0.8), 0.7)
    elif name == "riser3":
        d = (47.95 - b) * BEAT
        t = tt(d)
        add(filt(noise(d), "band", [1000, 8000]) * (t / d) ** 2.4, b, 0.07, 0, 0.3)
        add(sweep(150, 1200, d, 0.3) * (t / d), b, 0.05, 0, 0.3)
    elif name == "swell":
        d = 0.9 * BEAT
        t = tt(d)
        add(filt(noise(d), "band", [800, 6000]) * (t / d) ** 2, b - 0.9, 0.05, 0, 0.4)
    elif name == "giant":
        t = tt(1.2)
        add(np.sin(2 * np.pi * np.cumsum(85 * np.exp(-t * 3) + 42) / SR) * np.exp(-t * 2.6), b, 0.5, 0, 0.1)
        notes("F5 C6 F6", b, 0.04, bell, 0.3, 0, 0.6)
        add(filt(noise(2.0), "high", 6000) * np.exp(-tt(2.0) * 2.5), b, 0.04, 0, 0.5)
    elif name == "blink":
        add(sweep(900, 500, 0.12, 18), b, 0.14, 0.1)
        add(sweep(500, 900, 0.12, 18), b + 0.2, 0.14, 0.1)
    elif name == "wave":
        notes("C6 F6 C6 F6", b, 0.2, kalimba, 0.26, 0.2)
    elif name == "morph":
        d = 2.2 * BEAT
        t = tt(d)
        add(filt(noise(d), "band", [1500, 7000]) * np.sin(np.pi * t / d) ** 2, b, 0.05, 0, 0.5)
    elif name == "heartdone":
        notes("F5 A5 C6 E6 A6", b, 0.05, bell, 0.28, 0, 0.7)
        for k in range(8):
            add(bell(hz(pent[rng.integers(5)]), 1.4), b + 0.2 + k * 0.12, 0.06, rng.uniform(-0.8, 0.8), 0.7)
    elif name == "beat":
        t = tt(0.3)
        add(np.sin(2 * np.pi * np.cumsum(75 * np.exp(-t * 10) + 45) / SR) * np.exp(-t * 16), b, 0.5, 0, 0.08)
    elif name == "sparkle":
        for k, n in enumerate(["F6", "A6", "C7", "F7"]):
            add(bell(hz(n), 2.4), b + k * 0.1, 0.15, -0.3 + k * 0.2, 0.7)
    elif name == "pat":
        t = tt(0.08)
        add(np.sin(2 * np.pi * 520 * t) * np.exp(-t * 60), b, 0.14, 0.1, 0.1)
    elif name == "unfold":
        d = 0.5 * BEAT
        t = tt(d)
        add(filt(noise(d), "band", [600, 3000]) * np.sin(np.pi * t / d) ** 2, b, 0.05, 0, 0.3)
        add(sweep(220, 440, d, 4), b, 0.05, 0, 0.3)
    elif name == "key":
        t = tt(0.06)
        add(filt(noise(0.06), "band", [1800, 6000]) * np.exp(-t * 90) + 0.5 * np.sin(2 * np.pi * 180 * t) * np.exp(-t * 60), b, 0.13, 0.15, 0.1)
    elif name == "enter":
        t = tt(0.12)
        add(filt(noise(0.12), "band", [800, 4000]) * np.exp(-t * 50) + np.sin(2 * np.pi * 120 * t) * np.exp(-t * 35), b, 0.18, 0.15, 0.15)
    elif name == "print":
        t = tt(0.07)
        add(np.sign(np.sin(2 * np.pi * 1320 * t)) * np.exp(-t * 60) * 0.3, b, 0.1, 0.25, 0.2)
    elif name == "riser":
        d = 0.6 * BEAT
        t = tt(d)
        add(filt(noise(d), "band", [1200, 6000]) * (t / d) ** 2.5, b, 0.07, 0, 0.3)
        add(sweep(180, 900, d, 0.5) * (t / d), b, 0.06, 0, 0.3)
    elif name == "impact":
        t = tt(1.2)
        f = 95 * np.exp(-t * 2.2) + 38
        add(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.4), b, 0.75, 0, 0.1)
        add(filt(noise(0.6), "low", 2500) * np.exp(-tt(0.6) * 9), b, 0.25, 0, 0.5)
    elif name == "bigland":
        t = tt(0.3)
        add(np.sin(2 * np.pi * np.cumsum(120 * np.exp(-t * 6) + 50) / SR) * np.exp(-t * 14), b, 0.45, 0, 0.1)
        add(filt(noise(0.25), "low", 700) * np.exp(-tt(0.25) * 20), b, 0.15, 0, 0.2)
    elif name == "pop":
        add(kalimba(hz("A5")), b, 0.3, -0.4)
        add(kalimba(hz("C6")), b + 0.08, 0.22, -0.4)
    elif name == "alert":
        notes("G6 G6", b, 0.14, musicbox, 0.28, 0.2)
    elif name == "zip":
        add(sweep(700, 1700, 0.18, 10), b, 0.08, -0.3)
    elif name == "hi":
        notes("C6 E6", b, 0.1, kalimba, 0.22, -0.2)
    elif name == "touch":
        notes("Bb5 D6 F6 A6", b, 0.05, bell, 0.34, 0, 0.7)
        add(sweep(1200, 2400, 0.8, 3) * 0.3, b, 0.1, 0, 0.6)
        t = tt(1.0)
        add(np.sin(2 * np.pi * np.cumsum(70 * np.exp(-t * 3) + 45) / SR) * np.exp(-t * 3), b, 0.35, 0, 0.1)
        for k in range(8):
            add(bell(hz(pent[rng.integers(5)]), 1.4), b + 0.25 + k * 0.15, 0.07, rng.uniform(-0.8, 0.8), 0.7)

# ---------- reverb and master ----------
tl = tt(2.6)
ir = np.stack([filt(noise(2.6), "low", 5500) * np.exp(-tl * 2.8) for _ in range(2)])
ir[:, : int(0.02 * SR)] = 0
ir /= np.sqrt((ir**2).sum(axis=1, keepdims=True))
wet = np.stack([fftconvolve(wet_send[c], ir[c])[: N + PAD] for c in range(2)]) * 0.9
mix = (dry + wet)[:, :N]
mix = filt(mix, "high", 30)
peak = np.abs(mix).max()
mix = np.tanh(mix / peak * 1.15) / np.tanh(1.15) * 0.89
fade = int(0.45 * SR)
mix[:, -fade:] *= np.linspace(1, 0, fade) ** 1.5
wavfile.write("music.wav", SR, (mix.T * 32767).astype(np.int16))
print(f"music.wav {DUR:.2f}s")
