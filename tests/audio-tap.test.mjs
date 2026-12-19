// The dev tap's per-window analysis (fix round 1, finding 5): every sample of a 100 ms window counts, at any sample rate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTap, windowBandDb, rmsDb } from '../src/audio/debug.js';

const tone = (n, f, sr, amp, from = 0, to = n) => { const x = new Float32Array(n); for (let i = from; i < to; i++) x[i] = amp * Math.sin(2 * Math.PI * f * i / sr); return x; };
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);

for (const sr of [44100, 48000, 88200, 96000]) {
  test(`a burst confined to the tail of a 100 ms window is counted in full at ${sr} Hz`, () => {
    const n = Math.floor(0.1 * sr), tail = Math.round(n * 704 / 4800);
    const x = tone(n, 8000, sr, 0.1, n - tail);                    // 8 kHz, only in the last ~15% of the window
    const want = rmsDb(x);                                        // the window's own RMS: all of it is in the band
    const got = windowBandDb(x, 4000, 16000, sr);
    near(got, want, 0.5, 'band level of a tail burst');
    if (sr === 48000) near(got, -31.34, 0.2, 'the checker\'s figure (-31.3408 dBFS)');
    // the same burst at the head, and in the middle, reads the same
    near(windowBandDb(tone(n, 8000, sr, 0.1, 0, tail), 4000, 16000, sr), want, 0.5, 'head burst');
    near(windowBandDb(tone(n, 8000, sr, 0.1, Math.floor((n - tail) / 2), Math.floor((n - tail) / 2) + tail), 4000, 16000, sr), want, 0.5, 'middle burst');
  });
}

test('energy outside 4 to 16 kHz does not read as high band', () => {
  const sr = 48000, n = 4800, x = tone(n, 200, sr, 0.3);
  assert.ok(windowBandDb(x, 4000, 16000, sr) < rmsDb(x) - 60);
});

test('perWindow splits a recording into 100 ms windows and analyses each whole', () => {
  const sr = 48000, n = 4800, w1 = new Float32Array(n), w2 = tone(n, 8000, sr, 0.1, n - 704), w3 = new Float32Array(n);
  const all = new Float32Array(3 * n); all.set(w1, 0); all.set(w2, n); all.set(w3, 2 * n);
  const tap = createTap({ ctx: { sampleRate: sr } });
  const rows = tap.perWindow(0, 0.1, 0, all);
  assert.equal(rows.length, 3);
  near(rows[1].high, -31.34, 0.2, 'window with the tail burst');
  assert.ok(rows[0].high < -150 && rows[2].high < -150);
});
