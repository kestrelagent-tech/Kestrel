"""Three more original backing tracks for the Kestrel video, each a different style.

  cinematic : slow pads, deep pulses, soft bell motif, big hits on every cut. No drum loop.
  lofi      : half-time dusty beat, warm electric-piano chords, vinyl crackle, swing hats.
  dark      : minor-key driving synth bass, gated chords, toms, tense and modern.
All are 39.5 s and keep the cuts at 4.0, 9.0, 14.0, 20.5, 25.5, 30.5, 35.0.
"""
import sys
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile

import os
SR = 44100; BEAT = 0.5
# Length and scene cuts can be set per video, e.g.
#   KESTREL_DUR=49.5 KESTREL_CUTS=4,11,18,24.5,32,39,45 python3 media/music.py dark
# The first cut is the drop, the second to last starts the breakdown, the last is the final hit.
DUR = float(os.environ.get("KESTREL_DUR", 39.5))
CUTS = [float(c) for c in os.environ.get("KESTREL_CUTS", "4,9,14,20.5,25.5,30.5,35").split(",")]
N = int(SR * DUR)
DROP, BREAK, FINAL = CUTS[0], CUTS[-2], CUTS[-1]
OUTDIR = os.environ.get("KESTREL_OUT", "/tmp/vid")

def t_arr(d): return np.arange(int(SR * d)) / SR
def midi(m): return 440.0 * 2 ** ((m - 69) / 12)
def lp(x, f, o=2): return sosfilt(butter(o, f, "low", fs=SR, output="sos"), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, "high", fs=SR, output="sos"), x)
def bp(x, lo, hi): return sosfilt(butter(2, [lo, hi], "band", fs=SR, output="sos"), x)
def saw(f, t, ph=0.0): return 2 * ((f * t + ph) % 1.0) - 1
def sq(f, t): return np.sign(np.sin(2 * np.pi * f * t))

class Mix:
    def __init__(s): s.L = np.zeros(N); s.R = np.zeros(N)
    def add(s, sig, at, pan=0.0, g=1.0):
        i = int(at * SR)
        if i >= N or i < 0: return
        j = min(N, i + len(sig)); k = j - i
        s.L[i:j] += sig[:k] * g * np.sqrt(0.5 * (1 - pan)); s.R[i:j] += sig[:k] * g * np.sqrt(0.5 * (1 + pan))
    def bus(s): return np.zeros(N)

def place(buf, sig, at):
    i = int(at * SR)
    if 0 <= i < N:
        j = min(N, i + len(sig)); buf[i:j] += sig[: j - i]

def reverb(x, secs, mix, rng, bright=5000):
    t = t_arr(secs)
    ir = lp(rng.normal(0, 1, len(t)) * np.exp(-t * (6.5 / secs)), bright)
    wet = fftconvolve(x, ir)[: len(x)]
    wet *= (np.max(np.abs(x)) + 1e-9) / (np.max(np.abs(wet)) + 1e-9)
    return x * (1 - mix) + wet * mix

def master(m, path, drive=1.3, target_peak=0.89):
    mix = np.stack([m.L, m.R], 1)
    mix = hp(mix.T, 28).T
    fi = np.minimum(1, np.arange(N) / (SR * 0.1)); fo = np.clip((DUR - np.arange(N) / SR) / 2.4, 0, 1)
    mix *= (fi * fo)[:, None]
    mix = np.tanh(mix * drive) / np.tanh(drive)
    mix *= target_peak / np.max(np.abs(mix))
    wavfile.write(path, SR, (mix * 32767).astype(np.int16))

def impact(rng, d=3.0, low=30):
    t = t_arr(d)
    f = low + 70 * np.exp(-t * 5)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.6)
    air = hp(rng.normal(0, 1, len(t)), 3000) * np.exp(-t * 2.2) * 0.14
    return boom * 0.8 + air

def whoosh(rng, d, up=True):
    t = t_arr(d); n = rng.normal(0, 1, len(t)); out = np.zeros_like(n); seg = 1024
    for s0 in range(0, len(n), seg):
        x = s0 / len(n); x = x if up else 1 - x
        f = 300 + 6000 * x ** 2
        out[s0:s0 + seg] = bp(n[max(0, s0 - 2048):s0 + seg], f, min(f * 1.7, 18000))[-len(n[s0:s0 + seg]):]
    env = (t / d) ** 2 if up else (1 - t / d) ** 2
    return out * env * 0.22

# ---------------- cinematic ----------------
def cinematic(path):
    rng = np.random.default_rng(11); m = Mix()
    # D major-ish, slow: D - Bm - G - A, 4 s each, lush
    CH = [[50, 57, 62, 66, 69], [47, 54, 59, 62, 66], [43, 50, 55, 59, 62], [45, 52, 57, 61, 64]]
    padL, padR = m.bus(), m.bus()
    for k in range(10):
        at = k * 4.0; d = 4.6; t = t_arr(d)
        env = np.minimum(1, t / 1.2) * np.minimum(1, (d - t) / 1.0)
        for n_, note in enumerate(CH[k % 4]):
            f = midi(note)
            for det, ph, side in ((-6, .1, 0), (6, .6, 1), (0, .3, 2)):
                v = lp(saw(f * 2 ** (det / 1200), t, ph), 1400) * env * 0.035
                if side != 1: place(padL, v, at)
                if side != 0: place(padR, v, at)
    padL = reverb(padL, 4.0, 0.45, rng); padR = reverb(padR, 4.0, 0.45, rng)
    swell = np.interp(np.arange(N) / SR, [0, 3, 4, 30, 31, 35, 39.5], [0.3, 0.9, 0.75, 0.85, 0.45, 1.0, 0.8])
    m.L += padL * swell; m.R += padR * swell
    # heartbeat pulse in the low end from 4 s
    pulse = m.bus()
    at = 4.0
    while at < 30.5:
        for off in (0, 0.28):
            t = t_arr(0.6); f = 42 + 30 * np.exp(-t * 20)
            place(pulse, np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 6) * (0.55 if off == 0 else 0.35), at + off)
        at += 1.0
    m.L += pulse; m.R += pulse
    # bell motif: soft FM bells on a simple rising line
    bells = m.bus()
    motif = [74, 76, 78, 81, 78, 76, 74, 73]
    at, i = 9.0, 0
    while at < 30.5:
        f = midi(motif[i % len(motif)]); t = t_arr(1.6)
        s = np.sin(2 * np.pi * f * t + 1.8 * np.exp(-t * 3) * np.sin(2 * np.pi * f * 3.5 * t)) * np.exp(-t * 2.6) * 0.09
        place(bells, s, at); at += 1.0 if at < 20.5 else 0.5; i += 1
    bells = reverb(bells, 3.0, 0.5, rng, 7000)
    m.add(bells, 0, -0.3); m.add(np.roll(bells, int(0.18 * SR)) * 0.5, 0, 0.5)
    # string-like tremolo layer in the last third
    t = t_arr(10.5); trem = (0.6 + 0.4 * np.sin(2 * np.pi * 8 * t))
    for note in (62, 66, 69):
        s = lp(saw(midi(note), t) + saw(midi(note) * 1.003, t), 2500) * trem * np.minimum(1, t / 3) * np.minimum(1, (10.5 - t) / 1.5) * 0.03
        m.add(s, 20.5, 0.2 * (note - 66) / 3)
    # hits and whooshes on every cut
    for c in CUTS:
        m.add(whoosh(rng, 1.2), c - 1.2, 0, 0.8)
        m.add(impact(rng, 3.0 if c in (4.0, 35.0) else 1.6), c, 0, 1.0 if c in (4.0, 35.0) else 0.55)
    m.add(whoosh(rng, 3.8), 0.2, 0, 1.0)
    master(m, path, drive=1.2)

# ---------------- lofi ----------------
def lofi(path):
    rng = np.random.default_rng(23); m = Mix()
    # Fmaj7 - Em7 - Dm9 - Cmaj7, 2 s each, rhodes-like
    CH = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60, 64], [48, 52, 55, 59]]
    keys = m.bus()
    for k in range(20):
        at = k * 2.0
        for j, note in enumerate(CH[k % 4]):
            f = midi(note) * (1 + rng.normal(0, 0.0015)); t = t_arr(2.3)
            tine = np.sin(2 * np.pi * f * t + 0.9 * np.exp(-t * 4) * np.sin(2 * np.pi * f * t))
            s = tine * np.exp(-t * 1.1) * np.minimum(1, t / 0.008) * 0.07
            place(keys, s, at + j * 0.012 + (0.25 if k % 2 else 0) * 0)  # small strum
        if k % 2 == 1:  # little answer phrase
            for j, note in enumerate(CH[k % 4][-2:]):
                t = t_arr(0.8); f = midi(note + 12)
                place(keys, np.sin(2 * np.pi * f * t) * np.exp(-t * 5) * 0.035, at + 1.25 + j * 0.25)
    wow = 1 + 0.002 * np.sin(2 * np.pi * 0.6 * np.arange(N) / SR)
    keys = np.interp(np.arange(N) * wow, np.arange(N), keys)
    keys = lp(reverb(keys, 1.8, 0.3, rng, 3500), 3800)
    m.add(keys, 0, -0.15); m.add(np.roll(keys, int(0.01 * SR)), 0, 0.2, 0.9)
    # half-time boom bap from 4 s (kick 1 and the "and" of 2, snare on 3)
    def kick():
        t = t_arr(0.4); f = 50 + 80 * np.exp(-t * 35)
        return lp(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9), 900) * 0.9
    def snare():
        t = t_arr(0.35)
        return (bp(rng.normal(0, 1, len(t)), 1200, 5000) * np.exp(-t * 14) * 0.3 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 25) * 0.25)
    def hat(g):
        t = t_arr(0.05); return hp(rng.normal(0, 1, len(t)), 6500) * np.exp(-t * 80) * g
    bar = 2.0
    at = 4.0
    while at < 35.0:
        if at < 30.5:
            m.add(kick(), at, 0, 1.0); m.add(kick(), at + 0.75 + 0.03, 0, 0.7); m.add(kick(), at + 1.25, 0, 0.5)
            m.add(lp(snare(), 4500), at + 1.0 + 0.02, 0.05, 1.0)
            for h in range(8):
                swing = 0.045 if h % 2 else 0
                m.add(hat(0.09 if h % 2 == 0 else 0.05), at + h * 0.25 + swing, 0.3, 1.0)
        at += bar
    m.add(kick(), 35.0, 0, 1.0); m.add(lp(snare(), 4000), 35.0, 0, 0.6)
    # bass: soft sine roots, behind the beat
    ROOT = [41, 40, 38, 36]
    bass = m.bus()
    for k in range(2, 18):
        at = k * 2.0; f = midi(ROOT[k % 4] - 12)
        if at >= 30.5: break
        for off, d in ((0.03, 0.7), (0.78, 0.5), (1.28, 0.6)):
            t = t_arr(d); place(bass, np.sin(2 * np.pi * f * t) * np.minimum(1, t / 0.01) * np.exp(-t * 2.5) * 0.35, at + off)
    m.L += bass; m.R += bass
    # vinyl crackle and hiss across the whole track
    crack = np.zeros(N); idx = rng.integers(0, N, 900); crack[idx] = rng.normal(0, 0.25, len(idx))
    crack = bp(crack, 1500, 9000); hiss = lp(rng.normal(0, 0.006, N), 7000)
    m.L += crack + hiss; m.R += np.roll(crack, 37) + hiss
    # tape stop feel into the end card
    m.add(whoosh(rng, 1.0, up=False), 34.8, 0, 0.5)
    master(m, path, drive=1.15)

# ---------------- dark ----------------
def dark(path):
    rng = np.random.default_rng(5); m = Mix()
    # D minor: Dm - Bb - Gm - A, 2 s each
    CH = [[50, 53, 57], [46, 50, 53], [43, 46, 50], [45, 49, 52]]
    ROOT = [38, 34, 31, 33]
    # rolling 16th bass from 4 s, filter opening across the groove
    bass = m.bus()
    step = BEAT / 4; i = 0
    while i * step < DUR:
        at = i * step
        if DROP <= at < BREAK or FINAL <= at < FINAL + 1.5:
            b = int(at // 2.0) % 4; f = midi(ROOT[b] + (12 if i % 8 in (3, 7) else 0))
            t = t_arr(step * 0.9)
            cut = 300 + 1500 * min(1, (at - DROP) / (BREAK - DROP - 0.5)) if at < BREAK + 0.5 else 900
            s = lp(saw(f, t) + 0.6 * sq(f * 0.5, t), cut) * np.exp(-t * 9) * 0.26
            place(bass, s, at)
        i += 1
    # gated chord stabs (sidechain-like pumping)
    stab = m.bus()
    for k in range(int(DUR / 2) + 1):
        at = k * 2.0; t = t_arr(2.0)
        gate = (np.sin(np.pi * ((t / 0.25) % 1)) ** 0.6)
        for note in CH[k % 4]:
            for det in (-8, 8):
                place(stab, lp(saw(midi(note + 12) * 2 ** (det / 1200), t), 2200) * gate * 0.025, at)
    stab = reverb(stab, 1.5, 0.3, rng)
    lvl = np.interp(np.arange(N) / SR, [0, DROP - 0.1, DROP, BREAK, BREAK + 0.5, FINAL, DUR], [0.5, 0.5, 1, 1, 0.35, 1, 0.6])
    m.L += stab * lvl; m.R += np.roll(stab, int(0.008 * SR)) * lvl
    # drums: tight kick, rimshot-clap, toms fill before cuts, 16th hats
    def kick():
        t = t_arr(0.35); f = 48 + 140 * np.exp(-t * 40)
        return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 11) + rng.normal(0, 1, len(t)) * np.exp(-t * 400) * 0.1
    def clap():
        t = t_arr(0.25); n = bp(rng.normal(0, 1, len(t)), 1100, 4500)
        e = np.exp(-t * 22) + sum(np.where(t > o, np.exp(-(t - o) * 120), 0) * .5 for o in (0.009, 0.018))
        return n * e * 0.25
    def tom(f0):
        t = t_arr(0.4); f = f0 * (1 + 0.6 * np.exp(-t * 18))
        return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 8) * 0.5
    def hat(g):
        t = t_arr(0.04); return hp(rng.normal(0, 1, len(t)), 8000) * np.exp(-t * 110) * g
    b = 0
    while b * BEAT < DUR:
        at = b * BEAT
        if DROP <= at < BREAK or FINAL <= at < FINAL + 1.0:
            m.add(kick(), at, 0, 0.85)
            if b % 2 == 1: m.add(clap(), at, 0.08, 1.0)
            for h in range(4): m.add(hat(0.08 if h == 2 else 0.035), at + h * BEAT / 4, -0.35 if h % 2 else 0.35, 1.0)
        b += 1
    for c in CUTS[1:-1]:
        for j, f0 in enumerate((180, 140, 110, 85)):
            m.add(tom(f0), c - 0.5 + j * 0.125, -0.4 + j * 0.27, 0.8)
    # drone and risers
    t = t_arr(DUR); drone = lp(saw(midi(26), t) + saw(midi(26) * 1.004, t), 180) * 0.06
    m.L += drone; m.R += drone
    m.L += bass; m.R += bass
    m.add(whoosh(rng, DROP - 0.2), 0.2, 0, 1.0); m.add(whoosh(rng, FINAL - BREAK - 0.2), BREAK + 0.2, 0, 1.0)
    for c in (DROP, FINAL): m.add(impact(rng, 3.0, 28), c, 0, 1.0)
    master(m, path, drive=1.5)

if __name__ == "__main__":
    for name in sys.argv[1:]:
        os.makedirs(OUTDIR, exist_ok=True)
        {"cinematic": cinematic, "lofi": lofi, "dark": dark}[name](f"{OUTDIR}/music_{name}.wav")
        print("wrote", name, flush=True)
