// train-laws.js: the pure arithmetic of the train voices (sprint 19Dec26s, Lane T). Design section 5, section 9.
// No Web Audio, no DOM, no allocation in the per-tick functions (they write into a caller-owned `out`).
// Everything here works in REAL metres: the caller has already divided every height by the vertical exaggeration, and no
// Master factor exists at this level (acceptance T1). Tested in tests/audio-trains-laws.test.mjs.

import { clamp, lerp, smooth, dbToLin, logLerp } from './curves.js';

// ── levels (design s9): the roll at its reference distance, dBFS RMS at the output, volume at default ──
/** T2 (open-air roll) at gain 1 within its reference distance: "Train, open air, 5 m: -12 RMS". */
export const LEVEL_T2_DB = -12;
/** T1 (tunnel roll) at gain 1 within its reference distance: "Tunnel pass (Pedestrian): -10 RMS". */
export const LEVEL_T1_DB = -10;
/** Through the viewer: "-10 RMS, peak -3" for either roll. */
export const LEVEL_THROUGH_DB = -10;
/** The wet send of a voice heard from the chalk: with the 300 Hz low-pass and the tank it lands near the table's -26. */
export const WET_SEND = 0.6;
/** s5c: a fading voice (or a pass-by) cut to make room for the pass-by or the second read ramps to 0 over this, and the newcomer starts when it ends. */
export const ROOM_CUT_S = 0.02;

/** Make-up gain (linear): the design's level minus the file's mastered level, read from the index (s5b: the rolls now reach -12 and -10, so it is 1). */
export const makeupGain = (designDb, fileLevelDb) => dbToLin(designDb - (Number.isFinite(fileLevelDb) ? fileLevelDb : designDb));

// ── type factors (design s5) ──
export const TYPE = {
  tube: { rate: 1.00, db: 0, hpHz: 0 },
  dlr: { rate: 1.12, db: -2, hpHz: 180 },
  overground: { rate: 0.90, db: 1, hpHz: 0 },
};

// ── speed laws ──
export const SPEED_CAP_MPS = 22;       // the design's top speed for the rate law; faster (time-lapse) trains read as 22
export const SILENT_BELOW_MPS = 1;
/** Rate = type factor x (0.85 + 0.30 x v / 22 m/s). */
export const speedRate = (v, typeFactor) => typeFactor * (0.85 + 0.30 * Math.min(Math.max(v, 0), SPEED_CAP_MPS) / SPEED_CAP_MPS);
const MAX_SPEED_GAIN = dbToLin(2);
/** Gain scales as (v / 15)^1.2, capped at +2 dB; silent under 1 m/s. */
export function speedGain(v) {
  if (!(v >= SILENT_BELOW_MPS)) return 0;
  return Math.min(MAX_SPEED_GAIN, Math.pow(Math.min(v, SPEED_CAP_MPS) / 15, 1.2));
}
/** Doppler, from the TRAIN's speed towards the listener (positive: approaching), clamped to plus or minus 5%. */
export const DOPPLER_MAX = 0.05;
export const dopplerFactor = (vr) => clamp(1 + vr / 343, 1 - DOPPLER_MAX, 1 + DOPPLER_MAX);

// ── distance ──
/** Web Audio's inverse model: ref / (ref + k x (max(dist, ref) - ref)). */
export const invGain = (dist, ref, k) => { const d = dist > ref ? dist : ref; return ref / (ref + k * (d - ref)); };
/** 1 up to `a`, falling linearly to 0 at `b`. */
export const fadeOut = (dist, a, b) => (dist <= a ? 1 : dist >= b ? 0 : (b - dist) / (b - a));

// ── pan (design s5): sin(azimuth) x spread; spread = clamp(horizontal / 20 m, 0.2, 1) x cos(elevation) ──
export function panLaw(sinAz, horiz, dist, spreadMul = 1) {
  const cosEl = dist > 1e-6 ? clamp(horiz / dist, 0, 1) : 0;
  const spread = clamp(horiz / 20, 0.2, 1) * cosEl * spreadMul;
  return clamp(sinAz * spread, -1, 1);
}
/** Sources behind the listener get 0.6 x the low-pass cutoff. fwd is the cosine of the angle from straight ahead (-1 behind). */
export const behindFactor = (fwd) => 1 - 0.4 * smooth((0.2 - fwd) / 0.6);

// ── the table of section 5: distance and tone for each listener and train placement ──
export const T_FLOOR_DB = -64;
export const STREET_DB = -16, STREET_LP_HZ = 220, STREET_SPREAD = 0.3, STREET_MAX_M = 60;
export const OPEN_REF = 15, OPEN_FADE_A = 350, OPEN_FADE_B = 500;
export const BORE_REF = 25, BORE_K = 0.6, BORE_FADE_A = 350, BORE_FADE_B = 450;
export const CLAY_REF = 15, CLAY_MAX_M = 150;
export const CHALK_REF = 40, CHALK_MAX_M = 300, CHALK_LP_HZ = 300;
export const DEPTH_BLEND_M = 3;     // street to underground: one blend over the first 3 m, as the surface group's sweep
export const CHALK_BLEND_M = 6;     // clay to chalk: over c = 0 to 6 m, as the chalk air

/** Open air to open air: gain (linear) and low-pass (14 kHz within 25 m, 1.5 kHz at 400 m). */
export function openRow(dist, out) {
  out.gain = invGain(dist, OPEN_REF, 1) * fadeOut(dist, OPEN_FADE_A, OPEN_FADE_B);
  out.lp = dist <= 25 ? 14000 : logLerp(14000, 1500, clamp((dist - 25) / 375, 0, 1));
  out.spread = 1;
  return out;
}
/** A listener at the street (or underground) and a train in a tunnel below (or open air above): -16 dB, 220 Hz, spread x 0.3, to 60 m. */
export function streetRow(dist, out) {
  out.gain = invGain(dist, OPEN_REF, 1) * fadeOut(dist, STREET_MAX_M * 0.75, STREET_MAX_M) * dbToLin(STREET_DB);
  out.lp = STREET_LP_HZ;
  out.spread = STREET_SPREAD;
  return out;
}
/** In the bore with the same tunnel: ref 25, k 0.6; 180 Hz at 400 m opening to 8 kHz within 30 m. */
export function boreRow(dist, out) {
  out.gain = invGain(dist, BORE_REF, BORE_K) * fadeOut(dist, BORE_FADE_A, BORE_FADE_B);
  out.lp = dist <= 30 ? 8000 : logLerp(8000, 180, clamp((dist - 30) / 370, 0, 1));
  out.spread = 1;
  return out;
}
/** The tone by metres of earth between: low-pass 5 kHz at 1 m to 280 Hz at 10 m, and -1 dB per metre to -14 dB. */
export function earthFilter(earthM, out) {
  const e = Math.max(0, earthM);
  out.lp = logLerp(5000, 280, clamp((e - 1) / 9, 0, 1));
  out.db = -Math.min(e, 14);
  return out;
}
/** In solid clay with the train in a tunnel: ref 15, k 1, to 150 m; the earth between sets tone and level. */
const _ef = { lp: 0, db: 0 };
export function clayRow(dist, earthM, out) {
  earthFilter(earthM, _ef);
  out.gain = invGain(dist, CLAY_REF, 1) * fadeOut(dist, CLAY_MAX_M * 0.75, CLAY_MAX_M) * dbToLin(_ef.db);
  out.lp = _ef.lp;
  out.spread = 1;
  return out;
}
/** In the chalk, any train: ref 40, k 1, to 300 m, low-pass 300 Hz, reverb only. */
export function chalkRow(dist, out) {
  out.gain = invGain(dist, CHALK_REF, 1) * fadeOut(dist, CHALK_MAX_M * 0.75, CHALK_MAX_M);
  out.lp = CHALK_LP_HZ;
  out.spread = 1;
  return out;
}

const _a = { gain: 0, lp: 0, spread: 1 }, _b = { gain: 0, lp: 0, spread: 1 }, _c = { gain: 0, lp: 0, spread: 1 };
const dbOf = (g) => 20 * Math.log10(Math.max(g, 1e-6));
/**
 * The whole placement table for one listener and one train. Inputs (p):
 *   dist        true 3-D distance in real metres
 *   tunnel      the train is in a tunnel (not on open track)
 *   u           0 above ground .. 1 underground: blend over the first 3 m of depth (a bore listener is 1)
 *   w4          0 .. 1 into the chalk (blend over c = 0 to 6 m)
 *   ped         the listener is the Pedestrian in a bore or station
 *   sameBore    (ped only) the train is in the walker's own tunnel
 *   earthM      metres of earth between the listener and the train's bore (clay listener, tunnel train)
 *   sub         submerged blend 0..1 (snaps to 500 Hz and -18 dB, as the surface group does)
 * Writes out.gain (dry, linear), out.wet (linear, before WET_SEND), out.lp (Hz), out.spread (0..1).
 */
export function placement(p, out) {
  const u = clamp(p.u, 0, 1), w4 = clamp(p.w4, 0, 1);
  let gain, lp, spread;
  if (p.ped && p.tunnel) {
    // the Pedestrian's tunnel: the same bore (row 3) or another one, through clay (row 4)
    if (p.sameBore) boreRow(p.dist, _a); else clayRow(p.dist, p.earthM, _a);
    gain = _a.gain; lp = _a.lp; spread = _a.spread;
  } else if (!p.tunnel) {
    // open-air train: open row at the street, the -16 dB row once underground
    openRow(p.dist, _a); streetRow(p.dist, _b);
    gain = dbToLin(lerp(dbOf(_a.gain), dbOf(_b.gain), u)); lp = logLerp(_a.lp, _b.lp, u); spread = lerp(_a.spread, _b.spread, u);
    if (u <= 0) { gain = _a.gain; }
  } else {
    // tunnel train: the street row from above, the earth row from clay
    streetRow(p.dist, _a); clayRow(p.dist, p.earthM, _b);
    gain = dbToLin(lerp(dbOf(_a.gain), dbOf(_b.gain), u)); lp = logLerp(_a.lp, _b.lp, u); spread = lerp(_a.spread, _b.spread, u);
    if (u <= 0) gain = _a.gain;
  }
  chalkRow(p.dist, _c);
  out.gain = gain * (1 - w4);
  out.wet = _c.gain * w4;
  out.lp = w4 > 0.5 ? CHALK_LP_HZ : lp;
  out.spread = spread;
  if (p.sub > 0) { out.lp = logLerp(out.lp, 500, p.sub); const f = dbToLin(-18 * p.sub); out.gain *= f; out.wet *= f; }
  return out;
}

/** Rough RMS lost to the low-pass on a broadband roll: about 3 dB per octave below 5 kHz (the table's -40 for the Tube under the street). */
export const lpPenaltyDb = (lp) => (lp >= 5000 ? 0 : -Math.min(18, 3 * Math.log2(5000 / Math.max(lp, 50))));
/** The level one voice is predicted to reach at the output (dBFS RMS): design level + its gains + the tone's loss. */
export function predictDb(levelDb, gain, wet, lp, typeDb) {
  const g = gain + wet * WET_SEND;
  if (!(g > 1e-6)) return -120;
  return levelDb + dbOf(g) + typeDb + lpPenaltyDb(lp);
}

// ── voice selection by predicted loudness, with hysteresis ──
export const STEAL_DB = 3;
/**
 * The voice slots. step() takes this tick's candidates (a key and a predicted dB each), keeps the voices that are still
 * heard, and gives a free or stolen slot to a louder newcomer: stealing needs the newcomer to beat the weakest voice by
 * STEAL_DB. Released and assigned slots are written to the preallocated arrays (rel*, asg*); nothing is allocated.
 */
export class VoiceSelector {
  constructor(maxSlots = 8) {
    this.max = maxSlots;
    this.keys = new Int32Array(maxSlots).fill(-1);
    this.p = new Float64Array(maxSlots).fill(-120);
    this.relSlot = new Int32Array(maxSlots * 2); this.relKey = new Int32Array(maxSlots * 2); this.relCount = 0;
    this.asgSlot = new Int32Array(maxSlots * 2); this.asgKey = new Int32Array(maxSlots * 2); this.asgCand = new Int32Array(maxSlots * 2); this.asgCount = 0;
    this.taken = new Uint8Array(256);
  }
  get active() { let n = 0; for (let i = 0; i < this.max; i++) if (this.keys[i] >= 0) n++; return n; }
  slotOf(key) { for (let i = 0; i < this.max; i++) if (this.keys[i] === key) return i; return -1; }
  releaseSlot(i) {
    if (this.relCount < this.relSlot.length) { this.relSlot[this.relCount] = i; this.relKey[this.relCount++] = this.keys[i]; }
    this.keys[i] = -1; this.p[i] = -120;
  }
  /** candKeys: Int32Array, candP: Float64Array (n entries); cap: slots usable now; floorDb: below it nothing is heard. */
  step(candKeys, candP, n, cap, floorDb = T_FLOOR_DB, hyst = STEAL_DB) {
    this.relCount = 0; this.asgCount = 0;
    if (this.taken.length < n) this.taken = new Uint8Array(n * 2);
    const taken = this.taken; taken.fill(0, 0, n);
    // 1. keep what is still heard
    for (let i = 0; i < this.max; i++) {
      const k = this.keys[i];
      if (k < 0) continue;
      let c = -1;
      for (let j = 0; j < n; j++) if (candKeys[j] === k) { c = j; break; }
      if (c < 0 || candP[c] < floorDb || i >= cap) { this.releaseSlot(i); continue; }
      this.p[i] = candP[c]; taken[c] = 1;
    }
    // 2. shrink to the cap (the chalk allows two)
    for (;;) {
      let cnt = 0, weak = -1;
      for (let i = 0; i < this.max; i++) if (this.keys[i] >= 0) { cnt++; if (weak < 0 || this.p[i] < this.p[weak]) weak = i; }
      if (cnt <= cap) break;
      this.releaseSlot(weak);
    }
    // 3. newcomers, loudest first
    for (;;) {
      let best = -1;
      for (let j = 0; j < n; j++) if (!taken[j] && candP[j] >= floorDb && (best < 0 || candP[j] > candP[best])) best = j;
      if (best < 0) break;
      let free = -1, weak = -1, cnt = 0;
      for (let i = 0; i < Math.min(this.max, cap); i++) {
        if (this.keys[i] < 0) { if (free < 0) free = i; } else { cnt++; if (weak < 0 || this.p[i] < this.p[weak]) weak = i; }
      }
      let slot = -1;
      if (free >= 0 && cnt < cap) slot = free;
      else if (weak >= 0 && candP[best] > this.p[weak] + hyst) { this.releaseSlot(weak); slot = weak; }
      if (slot < 0) break;
      taken[best] = 1;
      this.keys[slot] = candKeys[best]; this.p[slot] = candP[best];
      this.asgSlot[this.asgCount] = slot; this.asgKey[this.asgCount] = candKeys[best]; this.asgCand[this.asgCount++] = best;
    }
    return this;
  }
}

// ── the tick's clocks and pass geometry ──
/** One-pole smoothing factor for an interval dt and a time constant tau. */
export const alpha = (dt, tau) => 1 - Math.exp(-Math.max(dt, 0) / tau);
export const TRAIN_HALF_LENGTH = { tube: 51.8, dlr: 28, overground: 51, surface: 60 };
export const THROUGH_PERP_M = 2.5;        // within this of the track's centreline: through the viewer
export const NEAR_PASS_MIN_M = 2.5, NEAR_PASS_MAX_M = 15, NEAR_PASS_MIN_MPS = 6;
export const T3_LEAD_S = 0.9;             // T3 fires this long before the nose arrives (its peak is at 0.9 s)
export const T3_PAN_S = 0.8;              // panning from the approach side to the leaving side across this
export const T3_TAIL_START_S = 0.5, T3_TAIL_DB = -4;
export const THROUGH_PAIR_DB = -3;          // two reads of the same roll sum to about +3 dB: each sits 3 dB under so the pair lands on LEVEL_THROUGH_DB
export const THROUGH_LP_HZ = 1200, THROUGH_PAN = 0.6, THROUGH_DUCK_DB = -6, SUCTION_DB = -4, SUCTION_S = 2;
/** T3's level by closest-approach distance: full at 5 m, -6 dB per doubling. */
export const passGain = (perp) => Math.min(1, 5 / Math.max(perp, 0.5));

// ── s5a: one ceiling for the train family ──
/** The family's ceiling at the output (predicted dBFS RMS): the top of the section 9 train rows. s5a item 7's one fallback is -11. */
export const TRAIN_CEIL_DB = -10;
/** The through-the-viewer pair counts once at this level (plus its type's dB): after the 1.2 kHz low-pass the pair measures about -12 at the output. */
export const THROUGH_FAMILY_DB = -12;
/** A near or tail pass-by does not fire while a pass-by younger than this is still playing (a nose pass-by always fires). */
export const T3_HOLD_S = 1.4;
/** Power sum, in dB, of the first n entries of p (dB each): -120 with none. A scalar loop, nothing allocated. */
export function powerSumDb(p, n) {
  let s = 0;
  for (let i = 0; i < n; i++) s += Math.pow(10, p[i] / 10);
  return s > 1e-12 ? 10 * Math.log10(s) : -120;
}
/** The family's trim in dB (zero or negative): the excess of the sum over the ceiling. */
export const trimDbFor = (sumDb, ceilDb = TRAIN_CEIL_DB) => Math.min(0, ceilDb - sumDb);
/** What predictedLevelDb() reports: the family after the trim, or the pass-by after the trim while one plays. */
export const familyLevelDb = (sumDb, trimDb, t3Db) => Math.max(sumDb + trimDb, t3Db > -120 ? t3Db + trimDb : -120);
/** A near or tail pass-by is held back while one younger than T3_HOLD_S plays. why: 'near' | 'tail' | 'nose' | 'late-nose'. */
export const passByHeld = (why, playing, ageS) => playing && (why === 'near' || why === 'tail') && ageS < T3_HOLD_S;
