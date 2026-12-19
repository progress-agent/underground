// Unit tests for the pure arithmetic of the audio engine (src/audio/curves.js). Sprint 19Dec26s, Lane E.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/audio/curves.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} (tol ${tol})`);

test('Unmute curve: (t / 2.5 s) squared, -28 dB at 0.5 s, -16 at 1, -4 at 2, full at 2.5', () => {
  near(C.linToDb(C.unmuteGain(0.5)), -28, 0.1);
  near(C.linToDb(C.unmuteGain(1)), -16, 0.1);
  near(C.linToDb(C.unmuteGain(2)), -4, 0.15);
  assert.equal(C.unmuteGain(2.5), 1);
  assert.equal(C.unmuteGain(9), 1);
  assert.equal(C.unmuteGain(0), 0);
  const arr = C.fillUnmuteCurve(new Float32Array(64));
  assert.equal(arr[0], 0); assert.equal(arr[63], 1);
  for (let i = 1; i < 64; i++) assert.ok(arr[i] >= arr[i - 1]);
});

test('equal-power crossfades keep power constant', () => {
  for (let x = 0; x <= 1; x += 0.05) near(C.eqIn(x) ** 2 + C.eqOut(x) ** 2, 1, 1e-9);
});

test('altitude beds: S1 full to 8 m, out by 30 m; S2 in 8..30, full to 120, out by 300; S3 in 120..300', () => {
  const o = {};
  C.altitudeWeights(0, o); assert.equal(o.s1, 1); assert.equal(o.s2, 0); assert.equal(o.s3, 0);
  C.altitudeWeights(8, o); assert.equal(o.s1, 1); near(o.s2, 0, 1e-9);
  C.altitudeWeights(30, o); near(o.s1, 0, 1e-9); assert.equal(o.s2, 1);
  C.altitudeWeights(120, o); assert.equal(o.s2, 1); near(o.s3, 0, 1e-9);
  C.altitudeWeights(300, o); near(o.s2, 0, 1e-9); assert.equal(o.s3, 1);
  C.altitudeWeights(1500, o); assert.equal(o.s3, 1); assert.equal(o.s3Db, 0); near(o.s3HpHz, 80, 1e-6);
});

test('altitude crossfades are equal power and monotone (no step bigger than 0.2 across 1 percent of height)', () => {
  const o = {}, p = {};
  let prev = null;
  for (let h = 1; h < 3000; h *= 1.01) {
    C.altitudeWeights(h, o);
    if (h > 120 && h < 300 || h > 8 && h < 30) near(h < 100 ? o.s1 ** 2 + o.s2 ** 2 : o.s2 ** 2 + o.s3 ** 2, 1, 1e-6, `power at ${h}`);
    if (prev) { for (const k of ['s1', 's2', 's3']) assert.ok(Math.abs(o[k] - prev[k]) < 0.2); }
    prev = { ...o };
  }
});

test('S3 above 1,500 m: -6 dB per doubling plus a ramp that reaches -18 dB by 6 km; high-pass 80 to 400 Hz', () => {
  const o = {};
  C.altitudeWeights(3000, o); near(o.s3Db, -6 - 6 * C.smooth(Math.LN2 / Math.log(4)), 1e-9);
  C.altitudeWeights(6000, o); near(o.s3Db, -18, 1e-9); near(o.s3HpHz, 400, 1e-6);
  C.altitudeWeights(60000, o); assert.ok(o.s3Db < -18);
});

test('surface group below ground: low-pass 20 kHz to 350 Hz over 3 m (log), -10 dB at 3 m, -30 dB at 12 m, gone at 15 m', () => {
  const o = {};
  C.surfaceGroup(0, 0, o); near(o.lpHz, 20000, 1e-6); near(o.gain, 1, 1e-9);
  C.surfaceGroup(1.5, 0, o); near(o.lpHz, Math.sqrt(20000 * 350), 1); near(C.linToDb(o.gain), -5, 1e-6);
  C.surfaceGroup(3, 0, o); near(o.lpHz, 350, 1e-6); near(C.linToDb(o.gain), -10, 1e-6);
  C.surfaceGroup(12, 0, o); near(C.linToDb(o.gain), -30, 1e-6);
  C.surfaceGroup(15, 0, o); assert.equal(o.gain, 0);
  C.surfaceGroup(30, 0, o); assert.equal(o.gain, 0);
});

test('surface group underwater: 500 Hz and -18 dB at full submersion', () => {
  const o = {};
  C.surfaceGroup(0, 1, o); near(o.lpHz, 500, 1e-6); near(C.linToDb(o.gain), -18, 1e-6);
  C.surfaceGroup(0, 0.5, o); assert.ok(o.lpHz < 20000 && o.lpHz > 500);
});

test('earth bed depth mapping: rate 1.0 to 0.6, low-pass 2.4 kHz to 700 Hz, +3 dB by 70%, hush -10 dB from D - 8', () => {
  const o = {}, D = 100;
  C.earthParams(0.5, D, o); near(o.weight, 0, 1e-9); assert.equal(o.rate, 1);
  C.earthParams(4, D, o); near(o.weight, 1, 1e-9);
  C.earthParams(5, D, o); near(o.rate, 1, 1e-9); near(o.lpHz, 2400, 1e-6); near(o.levelDb, 0, 1e-9);
  const mid = 5 + (D - 13) / 2;
  C.earthParams(mid, D, o); near(o.rate, 0.8, 1e-9); near(o.lpHz, Math.sqrt(2400 * 700), 1e-6);
  C.earthParams(5 + 0.7 * (D - 13), D, o); near(o.levelDb, 3, 1e-9);
  C.earthParams(D - 8, D, o); near(o.rate, 0.6, 1e-9); near(o.lpHz, 700, 1e-6); near(o.hushDb, 0, 1e-9);
  C.earthParams(D - 7, D, o); near(o.hushDb, -10, 1e-9); near(o.levelDb, -7, 1e-9);
  C.earthParams(D + 3, D, o); near(o.hushDb, -10, 1e-9);
});

test('chalk air in over 6 m, earth out over the same', () => {
  near(C.chalkIn(0), 0, 1e-9); near(C.chalkIn(6), 1, 1e-9); near(C.chalkIn(3) ** 2 + C.chalkOutOfEarth(3) ** 2, 1, 1e-9);
  assert.equal(C.earthReverbSend(-16), 0); assert.equal(C.earthReverbSend(-10), 0.15); assert.equal(C.earthReverbSend(1), 0);
});

test('comb gains: 10^(-3 x delay / RT60); the design values for 4.5 s', () => {
  const g = C.combGains(4.5);
  near(g[0], 0.885, 0.0006); near(g[1], 0.862, 0.0006); near(g[2], 0.840, 0.0006); near(g[3], 0.817, 0.0006);
  const g2 = C.combGains(6.5);
  for (let i = 0; i < 4; i++) assert.ok(g2[i] > g[i] && g2[i] < 1);
  near(C.combGain(0.1, 6.5), Math.pow(10, -3 * 0.1 / 6.5), 1e-12);
});

test('RT60 by depth: 4.5 s under 20 m, 6.5 s from 120 m', () => {
  assert.equal(C.rt60For(0), 4.5); assert.equal(C.rt60For(20), 4.5); near(C.rt60For(70), 5.5, 1e-9); assert.equal(C.rt60For(120), 6.5); assert.equal(C.rt60For(900), 6.5);
});

test('river: bank gain, -6 dB per doubling from 10 m, silent by 120 m; bridge; swimming; lean', () => {
  const o = {}, a = { w: 5, h: 0, over: false, hw: 99, sub: 0, sinAz: 1 };
  C.river(a, o); assert.equal(o.gain, 1); near(o.lean, 5 / 30, 1e-9);
  C.river({ ...a, w: 20 }, o); near(o.gain, 0.5, 1e-9); near(C.linToDb(o.gain), -6.02, 0.01);
  C.river({ ...a, w: 40 }, o); near(C.linToDb(o.gain), -12.04, 0.01);
  C.river({ ...a, w: 120 }, o); assert.equal(o.gain, 0);
  C.river({ ...a, w: 60 }, o); near(o.lean, 1, 1e-9);
  C.river({ w: 0, h: 5, over: true, hw: 0.2, sub: 0, sinAz: 1 }, o); near(C.linToDb(o.gain), 6, 1e-6); assert.equal(o.lean, 0);
  C.river({ w: 0, h: 8, over: true, hw: 8, sub: 0, sinAz: 1 }, o); near(C.linToDb(o.gain), -6, 1e-6); near(o.lpHz, 12000 * Math.pow(2000 / 12000, 5 / 22), 1);
  C.river({ w: 0, h: 70, over: true, hw: 70, sub: 0, sinAz: 1 }, o); assert.equal(o.gain, 0);
  C.river({ w: 0, h: 0, over: true, hw: 0, sub: 1, sinAz: 0 }, o); near(o.gain, 0, 1e-9);
});

test('lean pans: centred over the water, leaning towards the bank', () => {
  const o = {};
  C.leanPans(0, 0.6, o); near(o.a, -0.6, 1e-9); near(o.b, 0.6, 1e-9);
  C.leanPans(1, 0.6, o); near(o.a, 0.9, 1e-9); near(o.b, 0.9, 1e-9);
  C.leanPans(-1, 0.6, o); near(o.a, -0.9, 1e-9);
});

test('night and birds', () => {
  assert.ok(C.isNight(23) && C.isNight(0) && C.isNight(4.9) && !C.isNight(5) && !C.isNight(22.9));
  assert.ok(C.birdsAllowed(5) && C.birdsAllowed(19.9) && !C.birdsAllowed(20) && !C.birdsAllowed(4));
});

test('spot gaps stay inside the design ranges (seeded)', () => {
  const r = C.mulberry32(7); let lo = 1e9, hi = 0;
  for (let i = 0; i < 500; i++) { const g = C.carGap(r(), false); lo = Math.min(lo, g); hi = Math.max(hi, g); }
  assert.ok(lo >= 25 && hi <= 50);
  for (let i = 0; i < 500; i++) { const g = C.carGap(r(), true); assert.ok(g >= 60 && g <= 120); }
  for (let i = 0; i < 500; i++) { const g = C.birdGap(r(), true); assert.ok(g >= 6 && g <= 14); const h = C.birdGap(r(), false); assert.ok(h >= 30 && h <= 60); const d = C.dripGap(r()); assert.ok(d >= 12 && d <= 40); }
  const a = C.mulberry32(5), b = C.mulberry32(5); for (let i = 0; i < 10; i++) assert.equal(a(), b());
});

test('one-shot level follows vertical speed: full at 8 m/s, -8 dB at 1 m/s', () => {
  near(C.speedDb(8), 0, 1e-9); near(C.speedDb(50), 0, 1e-9); near(C.speedDb(1), -8, 1e-9); near(C.speedDb(0), -8, 1e-9); near(C.speedDb(4.5), -4, 1e-9); near(C.speedDb(-8), 0, 1e-9);
});

test('drips fade out by 200 m of chalk', () => {
  assert.equal(C.dripLevel(2), 0); assert.equal(C.dripLevel(50), 1); assert.equal(C.dripLevel(200), 0); assert.ok(C.dripLevel(150) < 1 && C.dripLevel(150) > 0);
});

test('rumble: gap doubles below 60 m, rate falls to 0.40, four times below 400 m and 8 dB lower', () => {
  const o = {};
  C.rumbleParams(10, 0.5, o); assert.ok(o.rate >= 0.45 && o.rate <= 0.60); near(o.gap, 9 + 0.5 * 13, 1e-9); assert.equal(o.levelDb, 0);
  C.rumbleParams(100, 0.5, o); assert.equal(o.rate, 0.4); near(o.gap, 2 * (9 + 0.5 * 13), 1e-9);
  C.rumbleParams(500, 0.5, o); near(o.gap, 4 * (9 + 0.5 * 13), 1e-9); assert.equal(o.levelDb, -8);
});

test('residency: S1, S2 hysteresis, S3, X1 and X2 only for Deity, U1 released above 6 m, W1 by distance', () => {
  const w = {};
  const st = (o) => ({ h: 0, d: 0, c: -300, w: 1e6, sub: 0, inWater: false, hw: 1e6, mode: 'deity', pedPhase: 0, ...o });
  C.residency(st({ h: 0 }), w); assert.ok(w['s1-street'] && !w['s2-rooftop'] && !w['s3-highair'] && w['spot-car'] && w['x1-down'] && w['u1-earth'] && w['t1-tunnel-roll'] && w['t2-open-roll']);
  C.residency(st({ h: 7 }), w); assert.ok(w['s2-rooftop']); assert.ok(!w['u1-earth']);
  C.residency(st({ h: 5 }), w); assert.ok(w['s2-rooftop'], 'kept down to 4 m'); C.residency(st({ h: 3 }), w); assert.ok(!w['s2-rooftop']);
  C.residency(st({ h: 5 }), w); assert.ok(!w['s2-rooftop'], 'not re-decoded below 6 m');
  C.residency(st({ h: 100 }), w); assert.ok(w['s3-highair'] && w['s2-rooftop'] && !w['s1-street'] && !w['spot-car'] && !w['x1-down']);
  C.residency(st({ h: 500 }), w); assert.ok(!w['s2-rooftop'] && w['s3-highair'] && !w['t2-open-roll']);
  C.residency(st({ d: 10, c: -90 }), w); assert.ok(w['u1-earth'] && w['s1-street'] && w['t1-tunnel-roll'] && !w['t2-open-roll'] && !w['w1-river']);
  C.residency(st({ d: 20, c: -80 }), w); assert.ok(!w['s1-street']);
  C.residency(st({ d: 95, c: -5 }), w); assert.ok(w['u3-chalk'] && w['x3-chalk'] && w['u5-drips']);
  C.residency(st({ d: 120, c: 20 }), w); assert.ok(!w['u1-earth'] && w['u3-chalk']);
  C.residency(st({ d: 50, c: -50 }), w); assert.ok(!w['u3-chalk']);
  C.residency(st({ h: 2, w: 100 }), w); assert.ok(w['w1-river']); C.residency(st({ h: 2, w: 200 }), w); assert.ok(!w['w1-river']);
  C.residency(st({ h: 0, sub: 0.5, inWater: true, hw: -1 }), w); assert.ok(w['w2-underwater'] && !w['spot-car']);
  C.residency(st({ h: 0, mode: 'pedestrian' }), w); assert.ok(!w['x1-down'] && !w['u1-earth'] && w['w-splash'] === false);
  C.residency(st({ d: 25, c: -70, mode: 'pedestrian', pedPhase: 1 }), w); assert.ok(w['u2-tunnel'] && !w['u1-earth'] && w['t1-tunnel-roll']);
});

test('worst-place residency fits the memory sheet (design s11): decoded seconds', () => {
  // decoded seconds at 48 kHz mono: s1 8, s2 6, s3 6, u1 8, u2 6, u3 5, drips 1, x1+x2 2, x3 1.5, t1 4, t2 4, t3 2.2, w1 6, w2 5, spots 4.4, splash 1
  const secs = { 's1-street': 8, 's2-rooftop': 6, 's3-highair': 6, 'spot-car': 2, 'spot-birds': 2.4, 'u1-earth': 8, 'u2-tunnel': 6, 'u3-chalk': 5, 'u5-drips': 0.8, 'x1-down': 1.2, 'x2-up': 0.8, 'x3-chalk': 1.5,
    't1-tunnel-roll': 4, 't2-open-roll': 4, 't3-passby': 2.2, 'w1-river': 6, 'w2-underwater': 5, 'w-splash': 1 };
  const bytes = (w) => Object.keys(w).filter(k => w[k]).reduce((n, k) => n + secs[k] * 48000 * 4, 0);
  const w = {};
  const st = (o) => ({ h: 0, d: 0, c: -300, w: 1e6, sub: 0, inWater: false, hw: 1e6, mode: 'deity', pedPhase: 0, ...o });
  let worst = 0;
  for (const mode of ['deity', 'pedestrian', 'drone']) for (const h of [0, 3, 5, 7, 10, 20, 35, 50, 100, 200, 350, 500, 3000]) for (const ww of [5, 1e6]) {
    C.residency(st({ h, w: ww, mode }), w); worst = Math.max(worst, bytes(w));
  }
  for (const d of [1, 5, 10, 14, 30, 90, 100, 120, 400]) for (const c of [-300, d - 100]) { C.residency(st({ d, c: d - 100 }), w); worst = Math.max(worst, bytes(w)); }
  assert.ok(worst / 1e6 <= 8, `held ${worst / 1e6} MB`);
});
