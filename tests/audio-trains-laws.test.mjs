// Unit tests for the pure train laws (sprint 19Dec26s, Lane T): distance gain, Doppler clamp, pan spread, the earth-between
// filter, the placement table, speed laws and voice selection with its stealing hysteresis (design s5, s9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as TL from '../src/audio/train-laws.js';
import { dbToLin } from '../src/audio/curves.js';

const db = (g) => 20 * Math.log10(g);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (tol ${tol})`);

test('distance gain: Web Audio inverse model, 1 within the reference distance, ref/(ref + k(d - ref)) beyond', () => {
  assert.equal(TL.invGain(5, 15, 1), 1);
  assert.equal(TL.invGain(15, 15, 1), 1);
  near(TL.invGain(30, 15, 1), 0.5, 1e-9);
  near(TL.invGain(50, 15, 1), 0.3, 1e-9);
  near(TL.invGain(400, 25, 0.6), 25 / (25 + 0.6 * 375), 1e-9);
  assert.equal(TL.fadeOut(300, 350, 500), 1);
  assert.equal(TL.fadeOut(500, 350, 500), 0);
  near(TL.fadeOut(425, 350, 500), 0.5, 1e-9);
});

test('open-air row falls monotonically to silence at 500 m, and its low-pass from 14 kHz (25 m) to 1.5 kHz (400 m)', () => {
  const o = { gain: 0, lp: 0, spread: 1 };
  let prev = Infinity;
  for (let d = 1; d <= 520; d += 3) { TL.openRow(d, o); assert.ok(o.gain <= prev + 1e-12, `non-monotonic at ${d}`); prev = o.gain; }
  TL.openRow(500, o); assert.equal(o.gain, 0);
  TL.openRow(20, o); assert.equal(o.lp, 14000);
  TL.openRow(400, o); near(o.lp, 1500, 1);
  TL.openRow(100, o); assert.ok(o.lp < 14000 && o.lp > 1500);
});

test('Doppler: from the train speed towards the listener, clamped to plus or minus 5%', () => {
  near(TL.dopplerFactor(0), 1, 1e-12);
  near(TL.dopplerFactor(10), 1 + 10 / 343, 1e-12);
  near(TL.dopplerFactor(-10), 1 - 10 / 343, 1e-12);
  assert.equal(TL.dopplerFactor(30), 1.05);          // 30 m/s would be 8.7%
  assert.equal(TL.dopplerFactor(-30), 0.95);
  assert.equal(TL.dopplerFactor(5000), 1.05);
  for (let v = -400; v <= 400; v += 7) { const f = TL.dopplerFactor(v); assert.ok(f >= 0.95 && f <= 1.05); }
});

test('pan: sin(azimuth) x spread; a close or straight-above train fills both ears; spread caps at 1', () => {
  // far to the right and level: full right
  near(TL.panLaw(1, 100, 100), 1, 1e-9);
  // 10 m away on the right: spread = 10/20 = 0.5
  near(TL.panLaw(1, 10, 10), 0.5, 1e-9);
  // 1 m away: the floor of 0.2
  near(TL.panLaw(1, 1, 1), 0.2, 1e-9);
  // straight above: cos(elevation) = 0, so centred whatever the azimuth
  near(TL.panLaw(1, 0.01, 100), 0, 0.01);
  // 100 m below and 10 m across: a whisper of width
  assert.ok(Math.abs(TL.panLaw(1, 10, 100.5)) < 0.06);
  // street over a tunnel: spread x 0.3
  near(TL.panLaw(1, 100, 100, 0.3), 0.3, 1e-9);
  for (let s = -1; s <= 1; s += 0.25) for (const h of [0, 1, 10, 50, 400]) assert.ok(Math.abs(TL.panLaw(s, h, Math.hypot(h, 30))) <= 1);
});

test('behind the listener the cutoff is 0.6 of itself; ahead it is untouched', () => {
  near(TL.behindFactor(1), 1, 1e-12);
  near(TL.behindFactor(-1), 0.6, 1e-12);
  assert.ok(TL.behindFactor(0) < 1 && TL.behindFactor(0) > 0.6);
  for (let f = -1; f < 1; f += 0.1) assert.ok(TL.behindFactor(f) <= TL.behindFactor(f + 0.1) + 1e-12);
});

test('earth between: low-pass 5 kHz at 1 m to 280 Hz at 10 m, -1 dB per metre to -14 dB', () => {
  const o = { lp: 0, db: 0 };
  TL.earthFilter(0, o); assert.equal(o.lp, 5000); assert.equal(o.db, -0);
  TL.earthFilter(1, o); near(o.lp, 5000, 1e-6); near(o.db, -1, 1e-9);
  TL.earthFilter(10, o); near(o.lp, 280, 1e-6); near(o.db, -10, 1e-9);
  TL.earthFilter(14, o); near(o.lp, 280, 1e-6); near(o.db, -14, 1e-9);
  TL.earthFilter(40, o); near(o.db, -14, 1e-9);
  let prev = Infinity;
  for (let e = 0; e <= 20; e += 0.5) { TL.earthFilter(e, o); assert.ok(o.lp <= prev + 1e-9); prev = o.lp; }
});

test('speed laws: rate 0.85 + 0.30 v/22 times the type factor; gain (v/15)^1.2 capped at +2 dB; silent under 1 m/s', () => {
  near(TL.speedRate(0, 1), 0.85, 1e-12);
  near(TL.speedRate(22, 1), 1.15, 1e-12);
  near(TL.speedRate(96, 1), 1.15, 1e-12);            // time-lapse trains read as 22
  near(TL.speedRate(11, 1.12), 1.12 * 1.0, 1e-9);
  near(TL.speedRate(11, 0.9), 0.9, 1e-9);
  assert.equal(TL.speedGain(0.9), 0); assert.equal(TL.speedGain(0), 0);
  near(TL.speedGain(15), 1, 1e-12);
  near(db(TL.speedGain(22)), 2, 1e-9);               // (22/15)^1.2 = +4 dB, capped
  near(TL.speedGain(7.5), Math.pow(0.5, 1.2), 1e-12);
  assert.ok(TL.speedGain(1.0) > 0 && TL.speedGain(1.0) < 0.1);
});

test('type factors: Tube 1.00, DLR 1.12 with a 180 Hz high-pass and -2 dB, Overground 0.90 and +1 dB', () => {
  assert.deepEqual(TL.TYPE.tube, { rate: 1, db: 0, hpHz: 0 });
  assert.deepEqual(TL.TYPE.dlr, { rate: 1.12, db: -2, hpHz: 180 });
  assert.deepEqual(TL.TYPE.overground, { rate: 0.9, db: 1, hpHz: 0 });
});

test('make-up gain: the design level minus the mastered level (both rolls were mastered 3 to 5 dB under)', () => {
  near(db(TL.makeupGain(TL.LEVEL_T2_DB, -15.1)), 3.1, 1e-9);
  near(db(TL.makeupGain(TL.LEVEL_T1_DB, -13.8)), 3.8, 1e-9);
  assert.equal(TL.makeupGain(-12, undefined), 1);
});

const row = (p) => { const o = { gain: 0, wet: 0, lp: 0, spread: 1 }; return TL.placement({ dist: 15, tunnel: false, u: 0, w4: 0, ped: false, sameBore: false, earthM: 0, sub: 0, ...p }, o); };

test('placement: open air at 15 m is full level, bright; street over a tunnel is -16 dB, 220 Hz, spread x 0.3 (T4)', () => {
  const open = row({ tunnel: false });
  near(open.gain, 1, 1e-9); assert.ok(open.lp > 10000); assert.equal(open.spread, 1);
  const over = row({ tunnel: true, u: 0 });
  near(db(over.gain), -16, 1e-6); assert.equal(over.lp, 220); near(over.spread, 0.3, 1e-9);
  const bore = row({ tunnel: true, u: 1, ped: true, sameBore: true });
  near(bore.gain, 1, 1e-9); assert.equal(bore.lp, 8000);
  // the same train 15 m below: at least 12 dB quieter than from inside its tunnel at 15 m, at 300 Hz or under
  assert.ok(db(bore.gain) - db(over.gain) >= 12);
  assert.ok(over.lp <= 300);
});

test('placement: a tunnel train heard from solid clay follows the metres of earth between', () => {
  const near1 = row({ tunnel: true, u: 1, earthM: 1 }), far10 = row({ tunnel: true, u: 1, earthM: 10 }), far14 = row({ tunnel: true, u: 1, earthM: 20 });
  near(near1.lp, 5000, 1e-6); near(far10.lp, 280, 1e-6); near(db(near1.gain), -1, 1e-6); near(db(far10.gain), -10, 1e-6); near(db(far14.gain), -14, 1e-6);
  assert.ok(near1.gain > far10.gain && far10.gain > far14.gain);
});

test('placement: the bore row reaches 350 to 450 m and opens to 8 kHz within 30 m', () => {
  const at = (d) => row({ dist: d, tunnel: true, u: 1, ped: true, sameBore: true });
  assert.equal(at(10).lp, 8000); near(at(400).lp, 180, 1e-6); assert.equal(at(450).gain, 0);
  let prev = Infinity;
  for (let d = 5; d < 460; d += 5) { const g = at(d).gain; assert.ok(g <= prev + 1e-12); prev = g; }
  near(at(25).gain, 1, 1e-9);
});

test('placement: in the chalk the dry path is gone and the wet feed is the chalk row (ref 40, k 1, to 300 m, 300 Hz)', () => {
  const c = row({ dist: 40, tunnel: true, u: 1, w4: 1 });
  assert.equal(c.gain, 0); near(c.wet, 1, 1e-9); assert.equal(c.lp, 300);
  assert.equal(row({ dist: 300, tunnel: false, u: 1, w4: 1 }).wet, 0);
  near(row({ dist: 80, u: 1, w4: 1 }).wet, 0.5, 1e-9);
  const half = row({ dist: 40, tunnel: true, u: 1, w4: 0.5 });
  assert.ok(half.gain > 0 && half.wet > 0);
});

test('placement: level falls monotonically with distance for every row (T2)', () => {
  for (const p of [{ tunnel: false, u: 0 }, { tunnel: true, u: 0 }, { tunnel: false, u: 1 }, { tunnel: true, u: 1, earthM: 5 }, { tunnel: true, u: 1, ped: true, sameBore: true }, { tunnel: true, u: 1, w4: 1 }]) {
    let prev = Infinity;
    for (let d = 1; d <= 520; d += 2) {
      const r = row({ ...p, dist: d, earthM: p.earthM !== undefined ? Math.max(0, d - 2) * 0 + p.earthM : 0 });
      const g = r.gain + r.wet; assert.ok(g <= prev + 1e-9, `${JSON.stringify(p)} rises at ${d}`); prev = g;
    }
  }
});

test('submerged: the surface group snaps to 500 Hz and -18 dB', () => {
  const a = row({ dist: 10 }), b = row({ dist: 10, sub: 1 });
  near(b.lp, 500, 1e-6); near(db(b.gain) - db(a.gain), -18, 1e-6);
});

test('prediction: the Tube under the street lands near the mix table (-40), a close open-air train near -12', () => {
  const o = row({ tunnel: true, u: 0 });
  const p = TL.predictDb(TL.LEVEL_T2_DB, o.gain, o.wet, o.lp, 0);
  assert.ok(p <= -36 && p >= -46, `under the street ${p}`);
  const open = row({ tunnel: false });
  near(TL.predictDb(TL.LEVEL_T2_DB, open.gain, 0, open.lp, 0), -12, 0.5);
  assert.equal(TL.predictDb(-12, 0, 0, 1000, 0), -120);
});

test('T3 level: full at 5 m, -6 dB per doubling', () => {
  assert.equal(TL.passGain(2), 1); assert.equal(TL.passGain(5), 1);
  near(db(TL.passGain(10)), -6.02, 0.01); near(db(TL.passGain(20)), -12.04, 0.01);
});

// ── voice selection ──
const mk = (...pairs) => ({ keys: Int32Array.from(pairs.map((p) => p[0])), p: Float64Array.from(pairs.map((p) => p[1])), n: pairs.length });
const stepSel = (sel, c, cap = 3) => sel.step(c.keys, c.p, c.n, cap);

test('selection: the loudest candidates get the slots; quieter than the floor get none', () => {
  const sel = new TL.VoiceSelector(8);
  stepSel(sel, mk([1, -20], [2, -30], [3, -25], [4, -40], [5, -70]), 3);
  assert.equal(sel.active, 3);
  assert.deepEqual([1, 2, 3, 4, 5].filter((k) => sel.slotOf(k) >= 0), [1, 2, 3]);
  assert.equal(sel.slotOf(5), -1);
});

test('selection: a newcomer steals only when 3 dB louder than the weakest voice', () => {
  const sel = new TL.VoiceSelector(8);
  stepSel(sel, mk([1, -20], [2, -30], [3, -25]), 3);
  // 4 arrives 2 dB louder than the weakest (-30): no steal
  stepSel(sel, mk([1, -20], [2, -30], [3, -25], [4, -28]), 3);
  assert.equal(sel.slotOf(4), -1); assert.equal(sel.relCount, 0);
  // 3.5 dB louder: steals key 2's slot
  const slot2 = sel.slotOf(2);
  stepSel(sel, mk([1, -20], [2, -30], [3, -25], [4, -26.5]), 3);
  assert.equal(sel.slotOf(2), -1); assert.equal(sel.slotOf(4), slot2);
  assert.equal(sel.relCount, 1); assert.equal(sel.relKey[0], 2); assert.equal(sel.asgCount, 1); assert.equal(sel.asgKey[0], 4);
});

test('selection: hysteresis stops a pair of near-equal trains swapping slots tick after tick', () => {
  const sel = new TL.VoiceSelector(8);
  stepSel(sel, mk([1, -20], [2, -21]), 1);
  assert.ok(sel.slotOf(1) >= 0);
  let swaps = 0;
  for (let i = 0; i < 200; i++) {
    const a = -20 + 1.5 * Math.sin(i / 5), b = -21 + 1.5 * Math.cos(i / 7);   // wobble within 3 dB of each other
    stepSel(sel, mk([1, a], [2, b]), 1);
    swaps += sel.relCount;
  }
  assert.equal(swaps, 0);
});

test('selection: a voice whose train leaves range or falls under the floor is released; the cap shrinks to two in the chalk', () => {
  const sel = new TL.VoiceSelector(8);
  stepSel(sel, mk([1, -20], [2, -25], [3, -30]), 3);
  stepSel(sel, mk([1, -20], [3, -30]), 3);
  assert.equal(sel.slotOf(2), -1); assert.equal(sel.relCount, 1);
  stepSel(sel, mk([1, -20], [3, -30]), 2);            // the chalk: two voices
  assert.equal(sel.active, 2);
  stepSel(sel, mk([1, -20], [3, -70]), 2);
  assert.equal(sel.slotOf(3), -1); assert.equal(sel.active, 1);
});

test('selection: never more voices than the cap (phone 3, desktop 5) however many candidates', () => {
  for (const cap of [2, 3, 5]) {
    const sel = new TL.VoiceSelector(8), c = mk(...Array.from({ length: 30 }, (_, i) => [i, -15 - i]));
    for (let t = 0; t < 5; t++) { stepSel(sel, c, cap); assert.ok(sel.active <= cap); }
    assert.equal(sel.active, cap);
  }
});

// ── s5a: one ceiling for the train family ──
const famRow = (ps) => { const a = Float64Array.from(ps); const S = TL.powerSumDb(a, a.length); return { S, trim: TL.trimDbFor(S) }; };

test('s5a constants: ceiling -10, through family -12, pass-by hold 1.4 s', () => {
  assert.equal(TL.TRAIN_CEIL_DB, -10);
  assert.equal(TL.THROUGH_FAMILY_DB, -12);
  assert.equal(TL.T3_HOLD_S, 1.4);
});

test('s5a power sum: no voice is -120, one voice is itself, two equal voices add 3.01 dB', () => {
  assert.equal(TL.powerSumDb(new Float64Array(8), 0), -120);
  near(TL.powerSumDb(Float64Array.of(-17), 1), -17, 1e-9);
  near(TL.powerSumDb(Float64Array.of(-10, -10), 2), -6.99, 0.01);
  // entries past n are not counted
  near(TL.powerSumDb(Float64Array.of(-10, 0, 0), 1), -10, 1e-9);
});

test('s5a table: S and trim for each sounding set in the ruling', () => {
  const rows = [
    [[-10], -10, 0],
    [[-10, -10], -7.0, -3.0],
    [[-10, -9], -6.5, -3.5],
    [[TL.THROUGH_FAMILY_DB + TL.TYPE.tube.db, -9], -7.2, -2.8],       // through the viewer, Overground at 6 m: -12 and -9
    [[-10, -10, -9], -4.8, -5.2],
    [[-10, -20.5], -9.6, -0.4],
  ];
  for (const [ps, S, trim] of rows) { const r = famRow(ps); near(r.S, S, 0.1, `S ${ps}`); near(r.trim, trim, 0.1, `trim ${ps}`); }
});

test('s5a: the trim brings the family to the ceiling exactly when over it, and is zero at or under it', () => {
  for (const ps of [[-10, -10], [-10, -9], [-10, -10, -9], [-4], [-3, -3, -3]]) {
    const r = famRow(ps); near(r.S + r.trim, TL.TRAIN_CEIL_DB, 1e-9, `${ps}`);
  }
  for (const ps of [[-10], [-12], [-14, -14], [-120]]) { assert.equal(famRow(ps).trim, 0, `${ps}`); }
  assert.equal(TL.trimDbFor(-120), 0);
  // the one fallback: -11
  near(TL.trimDbFor(-7, -11), -4, 1e-9);
});

test('s5a: the trim keeps every train its place in the balance (a common dB)', () => {
  const ps = [-10, -13, -9]; const r = famRow(ps);
  const after = ps.map((p) => p + r.trim);
  near(after[0] - after[1], 3, 1e-9); near(after[2] - after[0], 1, 1e-9);
});

test('s5a hook level: the family after the trim, never over the ceiling from the rolls; a playing pass-by rides on it', () => {
  const r = famRow([-10, -10]);
  near(TL.familyLevelDb(r.S, r.trim, -120), -10, 1e-9);
  assert.equal(TL.familyLevelDb(-120, 0, -120), -120);
  near(TL.familyLevelDb(-10, 0, -10), -10, 1e-9);
  // a pass-by louder than the family shows through, trimmed with it
  near(TL.familyLevelDb(r.S, r.trim, -4), -4 + r.trim, 1e-9);
  // the lone through state now reads -12 where it read -16.2
  near(TL.familyLevelDb(TL.THROUGH_FAMILY_DB, 0, -120), -12, 1e-9);
});

test('s5a pass-by hold: near and tail wait out a pass-by younger than 1.4 s; nose and late-nose never wait', () => {
  for (const why of ['near', 'tail']) {
    assert.equal(TL.passByHeld(why, true, 0.2), true, why);
    assert.equal(TL.passByHeld(why, true, 1.39), true, why);
    assert.equal(TL.passByHeld(why, true, 1.4), false, why);
    assert.equal(TL.passByHeld(why, false, 0.2), false, why);
  }
  for (const why of ['nose', 'late-nose']) assert.equal(TL.passByHeld(why, true, 0.2), false, why);
});

test('s5a make-up gain reads the index: design level minus levelDb, 1 when the master meets it (s5b)', () => {
  near(TL.makeupGain(TL.LEVEL_T2_DB, -12), 1, 1e-12);
  near(TL.makeupGain(TL.LEVEL_T1_DB, -10), 1, 1e-12);
  near(db(TL.makeupGain(-12, -15.1)), 3.1, 1e-9);     // an older master still gets its make-up
  assert.equal(TL.makeupGain(-12, undefined), 1);
});
