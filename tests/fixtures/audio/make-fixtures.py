#!/usr/bin/env python3
"""Test fixtures for the audio engine (sprint 19Dec26s, Lane E). NOT assets: short synthetic stand-ins named fixture-*.m4a,
mastered to the design's levels so the engine's level maths can be tested before the real recordings land.
Never copy these into public/audio/. Needs numpy and ffmpeg. Run: python3 make-fixtures.py
Loops are periodic by construction (random-phase spectra), so they are seamless."""
import json, os, subprocess, sys
import numpy as np

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
rng = np.random.default_rng(1912)

def periodic_noise(seconds, lo, hi, slope=0.5):
    n = int(SR * seconds)
    f = np.fft.rfftfreq(n, 1 / SR)
    mag = np.zeros_like(f)
    inband = (f >= lo) & (f <= hi)
    mag[inband] = np.maximum(f[inband], 1.0) ** -slope
    # steep skirts so there is almost nothing above the band
    above = f > hi
    mag[above] = (hi ** -slope) * (hi / f[above]) ** 8
    below = (f < lo) & (f > 1)
    mag[below] = (lo ** -slope) * (f[below] / lo) ** 4
    phase = rng.uniform(0, 2 * np.pi, len(f))
    x = np.fft.irfft(mag * np.exp(1j * phase), n)
    return x / np.sqrt(np.mean(x ** 2))

def hum(seconds, base, n_h=4):
    t = np.arange(int(SR * seconds)) / SR
    k = round(base * seconds) / seconds  # whole cycles per loop
    x = sum(np.sin(2 * np.pi * k * (i + 1) * t + i) / (i + 1) for i in range(n_h))
    return x / np.sqrt(np.mean(x ** 2))

def db(x): return 10 ** (x / 20)

def env_burst(seconds, lo, hi, decay, peak_at=0.0):
    x = periodic_noise(seconds, lo, hi, 0.3)
    t = np.arange(len(x)) / SR
    e = np.where(t < peak_at, t / max(peak_at, 1e-3), np.exp(-(t - peak_at) * decay))
    e[:80] *= np.linspace(0, 1, 80)
    return x * e

def peak_to(x, peak_db):
    return x / np.max(np.abs(x)) * db(peak_db)

SOUNDS = {}
def loop(id_, seconds, x, rms_db, noise=True):
    SOUNDS[id_] = dict(kind='loop', x=x * db(rms_db), seconds=seconds, level=rms_db, loop=[0.0, seconds])
def shot(id_, x, peak_db, kind='oneshot', segments=None, peak_at=None):
    SOUNDS[id_] = dict(kind=kind, x=peak_to(x, peak_db), seconds=len(x) / SR, level=peak_db, loop=None, segments=segments, peak_at=peak_at)

loop('s1-street', 8.0, periodic_noise(8.0, 90, 700), -36)
loop('s2-rooftop', 6.0, periodic_noise(6.0, 100, 900), -39)
loop('s3-highair', 6.0, periodic_noise(6.0, 120, 1500), -42)
loop('u1-earth', 8.0, periodic_noise(8.0, 40, 500, 0.8), -38)
loop('u2-tunnel', 6.0, hum(6.0, 110) * 0.9 + periodic_noise(6.0, 60, 400) * 0.3, -38)
loop('u3-chalk', 5.0, periodic_noise(5.0, 60, 600, 0.8), -46)
loop('w1-river', 6.0, periodic_noise(6.0, 200, 4000, 0.3), -34)
loop('w2-underwater', 5.0, periodic_noise(5.0, 80, 600), -34)
loop('t1-tunnel-roll', 4.0, periodic_noise(4.0, 40, 900, 0.7), -22)
loop('t2-open-roll', 4.0, periodic_noise(4.0, 100, 3000, 0.4), -22)
# pass-by: swell to a peak at 0.9 s then away, 2.2 s
n = int(SR * 2.2); t = np.arange(n) / SR
pb = periodic_noise(2.2, 60, 2500, 0.4) * np.exp(-((t - 0.9) / 0.45) ** 2); pb[:60] *= np.linspace(0, 1, 60); pb[-120:] *= np.linspace(1, 0, 120)
shot('t3-passby', pb, -4, peak_at=0.9)
shot('x1-down', env_burst(1.2, 80, 2500, 5.0), -8)
shot('x2-up', env_burst(0.8, 300, 4000, 7.0), -12)
shot('x3-chalk', env_burst(1.5, 50, 2000, 3.5, 0.02), -6)
d1 = env_burst(0.4, 800, 3500, 18.0, 0.003); gap = np.zeros(int(SR * 0.1))
shot('u5-drips', np.concatenate([d1, gap, d1[::1] * 0.8, gap])[: int(SR * 1.0)], -30, kind='set', segments=[[0.0, 0.4], [0.5, 0.4]])
car = periodic_noise(2.0, 80, 1500, 0.8) * np.sin(np.linspace(0, np.pi, int(SR * 2.0))) ** 2
shot('spot-car', car, -30)
tt = np.arange(int(SR * 1.2)) / SR
chirp = np.sin(2 * np.pi * (2600 + 900 * np.sin(2 * np.pi * 6 * tt)) * tt) * np.sin(np.pi * tt / 1.2) ** 2
shot('spot-birds', np.concatenate([chirp, np.zeros(int(SR * 0.1)), chirp * 0.8, np.zeros(int(SR * 0.1))]), -34, kind='set', segments=[[0.0, 1.2], [1.3, 1.2]])

index = dict(version=1, sampleRate=SR, sounds={})
for id_, s in SOUNDS.items():
    raw = os.path.join('/tmp', f'ugfx-{id_}.f32')
    s['x'].astype('<f4').tofile(raw)
    out = os.path.join(HERE, f'fixture-{id_}.m4a')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', raw, '-c:a', 'aac', '-b:a', '96k', out], check=True)
    os.remove(raw)
    index['sounds'][id_] = dict(file=f'fixture-{id_}.m4a', seconds=round(s['seconds'], 3), kind=s['kind'], loop=s['loop'],
                               segments=s.get('segments'), peakAt=s.get('peak_at'), levelDb=s['level'], licence='test fixture (synthetic, not an asset)', record=None)
with open(os.path.join(HERE, 'index.json'), 'w') as f: json.dump(index, f, indent=1)
print('wrote', len(SOUNDS), 'fixtures')
