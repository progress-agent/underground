// curves.js: the pure arithmetic of the audio engine (sprint 19Dec26s, Lane E).
// No Web Audio, no DOM, no allocation inside the per-frame functions (they write into a
// caller-owned `out`). Every number cites sound-design.md ("design sN"). Tested in
// tests/audio-curves.test.mjs.

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
export const dbToLin = (db) => Math.pow(10, db / 20);
export const linToDb = (x) => 20 * Math.log10(Math.max(x, 1e-9));
/** Equal-power crossfade weights for a fade position x in [0, 1] (design s1). */
export const eqIn = (x) => Math.sin(clamp(x, 0, 1) * Math.PI / 2);
export const eqOut = (x) => Math.cos(clamp(x, 0, 1) * Math.PI / 2);
/** Position of h between a and b on a log scale, clamped to [0, 1] (altitude fades are linear in log height). */
export function logPos(h, a, b) {
  return clamp((Math.log(Math.max(h, 1e-6)) - Math.log(a)) / (Math.log(b) - Math.log(a)), 0, 1);
}
/** Log-frequency interpolation. */
export const logLerp = (a, b, t) => a * Math.pow(b / a, t);

export const DEFAULT_VOLUME = 0.6; // the HUD slider's default: levels in the design are at this setting

// ── Design s2: the Unmute curve ────────────────────────────────────────────
export const UNMUTE_S = 2.5;
export const UNMUTE_FILTER_FROM_HZ = 800;
/** No one-shot, spot or scheduled event in the first 3 s after Unmute (design s2; acceptance Q2). The chalk's 1.0 s rumble is the one exception. */
export const FIRST_EVENT_S = 3;
/** Master gain at t seconds after Unmute: (t / 2.5 s) squared, full at 2.5 s. */
export const unmuteGain = (t) => { const k = clamp(t / UNMUTE_S, 0, 1); return k * k; };
/** Fill a Float32Array (length n) with the Unmute curve for setValueCurveAtTime. */
export function fillUnmuteCurve(arr) {
  const n = arr.length;
  for (let i = 0; i < n; i++) arr[i] = unmuteGain((i / (n - 1)) * UNMUTE_S);
  return arr;
}

// ── Design s1: altitude beds ───────────────────────────────────────────────
/**
 * out.s1, out.s2, out.s3: crossfade weights (0..1, equal power, log height).
 * out.s3Db: S3's extra level above 1,500 m (-6 dB per doubling, plus a ramp that lands on the -60 dBFS floor by 6 km:
 * -18 dB re the bed's -42, which is -12 dB from the doublings and -6 dB more from the ramp).
 * out.s3HpHz: S3's high-pass, 80 Hz rising to 400 Hz between 1,500 m and 6 km.
 */
export function altitudeWeights(h, out) {
  out.s1 = h <= 8 ? 1 : eqOut(logPos(h, 8, 30));
  out.s2 = eqIn(logPos(h, 8, 30)) * eqOut(logPos(h, 120, 300));
  out.s3 = eqIn(logPos(h, 120, 300));
  const k = Math.max(0, Math.log(Math.max(h, 1) / 1500));
  out.s3Db = h <= 1500 ? 0 : -6 * (k / Math.LN2) - 6 * smooth(k / Math.log(4));
  out.s3HpHz = logLerp(80, 400, logPos(h, 1500, 6000));
  return out;
}

// ── Design s3: the surface group below ground ──────────────────────────────
/**
 * The surface group (S1, S4, W1, open-air trains) as the listener goes under: one low-pass sweeping 20 kHz to 350 Hz on a
 * log scale over 3 m, falling 10 dB over the same 3 m, -30 dB at 12 m, off at 15 m. Submerged: snaps to 500 Hz and -18 dB.
 * out.lpHz, out.gain (linear).
 */
export function surfaceGroup(d, sub, out) {
  const dd = Math.max(0, d);
  let db;
  if (dd <= 3) db = -10 * dd / 3;
  else if (dd < 12) db = -10 - 20 * (dd - 3) / 9;
  else db = -30;
  let g = dbToLin(db);
  if (dd > 12) g *= clamp((15 - dd) / 3, 0, 1);
  let f = logLerp(20000, 350, clamp(dd / 3, 0, 1));
  const s = clamp(sub, 0, 1);
  if (s > 0) { f = logLerp(f, 500, s); g *= dbToLin(-18 * s); }
  out.lpHz = f; out.gain = g;
  return out;
}

/**
 * The earth bed U1 (design s3): fade in over 0.5 to 4 m; from 5 m to D - 8 the rate falls 1.00 to 0.60, the low-pass
 * 2.4 kHz to 700 Hz, the level rises 3 dB by 70% of the way; the hush drops it 10 dB from D - 8.
 * out.weight (equal power, depth only), out.rate, out.lpHz, out.levelDb (incl. hush).
 */
export function earthParams(d, D, out) {
  out.weight = eqIn((d - 0.5) / 3.5);
  const span = Math.max(1, D - 8 - 5);
  const f = clamp((d - 5) / span, 0, 1);
  out.rate = 1 - 0.4 * f;
  out.lpHz = logLerp(2400, 700, f);
  out.hushDb = -10 * smooth(d - (D - 8)); // one metre to take effect; holds from there
  out.levelDb = 3 * clamp(f / 0.7, 0, 1) + out.hushDb;
  return out;
}

/** Chalk air U3 weight in, earth bed weight out, over c = 0 to 6 m (design s1). */
export const chalkIn = (c) => eqIn(c / 6);
export const chalkOutOfEarth = (c) => eqOut(c / 6);

/** Reverb send of the earth bed: 15% over the last 15 m above the chalk (design s3). */
export const earthReverbSend = (c) => (c >= -15 && c < 0 ? 0.15 : 0);

// ── Design s6: water ───────────────────────────────────────────────────────
/**
 * The river voice W1, as a gain relative to its file (mastered at the bank level, -34 dBFS):
 * bank (street bed +2 dB) then -6 dB per doubling of distance from 10 m, silent by 120 m;
 * over the water: swimming +8 dB re street bed (= +6 re the file) at the surface, falling to the bridge's -4 dB (= -6) by 3 m,
 * low-pass 12 kHz at 3 m to 2 kHz at 25 m, out between 25 and 60 m. Submerged: crossfaded out for W2.
 * lean = sin(azimuth) x min(1, w / 30): -1 left .. +1 right (centred over the water).
 */
export function river({ w, h, over, hw, sub, sinAz }, out) {
  let gain, lp = 20000, lean;
  if (over) {
    const hh = Math.max(0, hw);
    let db;
    if (hh <= 0.4) db = 6;
    else if (hh < 3) db = lerp(6, -6, (hh - 0.4) / 2.6);
    else db = -6;
    gain = dbToLin(db);
    if (hh > 3) lp = logLerp(12000, 2000, clamp((hh - 3) / 22, 0, 1));
    if (hh > 25) gain *= 1 - clamp((hh - 25) / 35, 0, 1);
    lean = 0;
  } else {
    const wb = w > 0 ? w : 0, hb = h > 2 ? h - 2 : 0, we = Math.sqrt(wb * wb + hb * hb); // height above the bank counts as distance
    gain = we < 10 ? 1 : 10 / we;
    if (we > 90) gain *= clamp((120 - we) / 30, 0, 1);
    lean = clamp(sinAz, -1, 1) * Math.min(1, Math.max(0, w) / 30);
  }
  gain *= eqOut(sub);
  out.gain = gain; out.lpHz = lp; out.lean = lean;
  return out;
}
/** The two reads' pan positions for a lean and a dual-read width (0.6 by default; design s0 rule 2). */
export function leanPans(lean, width, out) {
  const spread = width * (1 - Math.abs(lean));
  out.a = clamp(lean * 0.9 - spread, -1, 1);
  out.b = clamp(lean * 0.9 + spread, -1, 1);
  return out;
}

// ── Design s1: night, spots ────────────────────────────────────────────────
/** Night 23:00 to 05:00 (design s1). */
export const isNight = (hour) => hour >= 23 || hour < 5;
export const birdsAllowed = (hour) => hour >= 5 && hour < 20;
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Seconds to the next car spot (design s1: 25 to 50 s by day, 60 to 120 s at night). `u` is one random draw in [0, 1), not the generator. */
export function carGap(u, night) { return night ? 60 + u * 60 : 25 + u * 25; }
/** Seconds to the next bird phrase (6 to 14 s over greenery, 30 to 60 s elsewhere). */
export function birdGap(u, greenery) { return greenery ? 6 + u * 8 : 30 + u * 30; }
/** Drip gap, 12 to 40 s; fades out by c = 200 m. */
export function dripGap(u) { return 12 + u * 28; }
export const dripLevel = (c) => (c <= 3 ? 0 : 1 - smooth((c - 100) / 100));

// ── A fixed-size history ───────────────────────────────────────────────────
/**
 * The event histories (crossings, one-shots) are rings of preallocated entries, in every build: a long session never grows them, and
 * pushing writes into an existing entry. last(k) is for the dev surface only and does allocate (a copy, oldest first).
 */
export class EventRing {
  constructor(size = 64) {
    this.size = size; this.total = 0;
    this.items = new Array(size);
    for (let i = 0; i < size; i++) this.items[i] = { t: 0, id: '', s: 0, c: 0 };
  }
  push(t, id, s = 0, c = 0) {
    const e = this.items[this.total % this.size];
    e.t = t; e.id = id; e.s = s; e.c = c;
    this.total++;
  }
  get length() { return Math.min(this.total, this.size); }
  clear() { this.total = 0; return this; }
  last(k = this.size) {
    const n = Math.min(k, this.length), out = new Array(n);
    for (let i = 0; i < n; i++) { const e = this.items[(this.total - n + i) % this.size]; out[i] = { t: e.t, id: e.id, s: e.s, c: e.c }; }
    return out;
  }
}

// ── Design s3: the crossing one-shots and their re-arm rules ───────────────
export const X_FIRE_DEPTH_M = 0.5;
export const REARM_M = 5, REARM_S_XING = 4, REARM_S_CHALK = 6;
/** One-shot level from vertical speed: full at 8 m/s or more, -8 dB at 1 m/s or less (design s3). */
export const speedDb = (vy) => -8 * (1 - clamp((Math.abs(vy) - 1) / 7, 0, 1));

/**
 * The state machine behind X1, X2 and X3. step() returns 0 (nothing), 1 (X1, going down through d = 0.5),
 * 2 (X2, going up through h = 0.5) or 3 (X3, going down through c = 0.5), as a bit set. A teleport rebases silently.
 * s is the signed height above the surface (+h above ground, -d below); c is depth into the chalk.
 */
export class CrossingTrigger {
  constructor() { this.reset(); }
  reset() {
    this.prevS = NaN; this.prevC = NaN;
    this.armedXing = true; this.armedChalk = true;
    this.tXing = -1e9; this.tChalk = -1e9;
    this.farXing = true; this.farChalk = true; // has the listener been 5 m away since the last fire?
    this.log = this.log ? this.log.clear() : new EventRing(64); // the last 64 crossings: {t, id, s, c}
  }
  step(s, c, t, teleport) {
    let fired = 0;
    if (teleport || Number.isNaN(this.prevS)) {
      this.prevS = s; this.prevC = c;
      // A teleport leaves the one-shots armed only if it landed 5 m clear of both boundaries; otherwise the listener is "near".
      this.farXing = Math.abs(s) >= REARM_M || this.farXing && this.armedXing;
      this.armedXing = this.armedXing || (Math.abs(s) >= REARM_M && t - this.tXing >= REARM_S_XING);
      this.armedChalk = this.armedChalk || (Math.abs(c) >= REARM_M && t - this.tChalk >= REARM_S_CHALK);
      return 0;
    }
    if (!this.armedXing) {
      if (Math.abs(s) >= REARM_M) this.farXing = true;
      if (this.farXing && t - this.tXing >= REARM_S_XING) this.armedXing = true;
    }
    if (!this.armedChalk) {
      if (Math.abs(c) >= REARM_M) this.farChalk = true;
      if (this.farChalk && t - this.tChalk >= REARM_S_CHALK) this.armedChalk = true;
    }
    if (this.armedXing) {
      if (this.prevS > -X_FIRE_DEPTH_M && s <= -X_FIRE_DEPTH_M) fired |= 1;
      else if (this.prevS < X_FIRE_DEPTH_M && s >= X_FIRE_DEPTH_M) fired |= 2;
      if (fired) { this.armedXing = false; this.farXing = false; this.tXing = t; this.log.push(t, fired & 1 ? 'x1' : 'x2', s, 0); }
    }
    if (this.armedChalk && this.prevC < X_FIRE_DEPTH_M && c >= X_FIRE_DEPTH_M) {
      fired |= 4; this.armedChalk = false; this.farChalk = false; this.tChalk = t; this.log.push(t, 'x3', 0, c);
    }
    this.prevS = s; this.prevC = c;
    return fired;
  }
}

// ── Design s4: when the chalk reverb exists ────────────────────────────────
export const REVERB_BUILD_C = -20;      // built when c exceeds this
export const REVERB_OPEN_C = -15;       // its input opens (the earth bed's 15%)
export const REVERB_CLOSE_C = -2;       // going up out of the chalk its input closes here
export const REVERB_LINGER_S = 12;      // and the tail is disconnected this long after the input closed
/**
 * Where the reverb is in its life. step(c, t) returns nothing; read .build (should exist), .open (input open).
 * Built at c > -20; input opens at c > -15 (or c > 0); leaving, the input closes at c < -2 once the listener has been in the
 * chalk (at c < -17 if not) and stays closed until c > 0 or c < -20; disconnect LINGER seconds after the input closed.
 */
export class ReverbGate {
  constructor() { this.build = false; this.open = false; this.wasInChalk = false; this.suppressed = false; this.idleSince = 0; this.closedAt = -1e9; }
  step(c, t) {
    if (c < REVERB_BUILD_C) this.suppressed = false;
    if (c > 0) { this.suppressed = false; this.wasInChalk = true; }
    if (!this.open) {
      if (c > REVERB_OPEN_C && !this.suppressed) this.open = true;
    } else if (this.wasInChalk ? c < REVERB_CLOSE_C : c < REVERB_OPEN_C - 2) {
      this.open = false; this.closedAt = t;
      this.suppressed = this.wasInChalk; this.wasInChalk = false;
    }
    if (this.open || (c > REVERB_BUILD_C && !this.suppressed)) { this.idleSince = t; this.build = true; }
    else if (this.build && t - this.idleSince > REVERB_LINGER_S) this.build = false;
    return this;
  }
}

/** Comb feedback gain 10^(-3 x delay / RT60) (design s4). */
export const combGain = (delayS, rt60) => Math.pow(10, -3 * delayS / rt60);
export const COMB_DELAYS_S = [0.0797, 0.0971, 0.1133, 0.1319];
export function combGains(rt60, out = [0, 0, 0, 0]) {
  for (let i = 0; i < 4; i++) out[i] = combGain(COMB_DELAYS_S[i], rt60);
  return out;
}
/** RT60 by depth into the chalk: 4.5 s under 20 m, rising to 6.5 s by 120 m. */
export const rt60For = (c) => lerp(4.5, 6.5, clamp((c - 20) / 100, 0, 1));

// ── Design s4: the scheduled rumble ────────────────────────────────────────
/** Rate, gap multiplier and level (dB) of the scheduled chalk rumble by depth into the chalk. */
export function rumbleParams(c, rand, out) {
  out.rate = c < 60 ? 0.45 + rand * 0.15 : 0.40;
  out.gapMul = c < 60 ? 1 : c < 400 ? 2 : 4;
  out.levelDb = c < 400 ? 0 : -8;
  out.gap = (9 + rand * 13) * out.gapMul;
  return out;
}

// ── Design s11: residency ──────────────────────────────────────────────────
export const IDS = ['s1-street', 's2-rooftop', 's3-highair', 'spot-car', 'spot-birds', 'u1-earth', 'u2-tunnel', 'u3-chalk',
  'u5-drips', 'x1-down', 'x2-up', 'x3-chalk', 't1-tunnel-roll', 't2-open-roll', 't3-passby', 'w1-river', 'w2-underwater', 'w-splash'];
/**
 * Which buffers should be decoded now (design s11). `wanted` is a caller-owned object keyed by id, rewritten in place;
 * its previous values give the hysteresis (S2 is decoded from 6 m and kept down to 4 m; U1 is kept until 6 m on the way up).
 * Lane T and Lane F add their own ids through the facade's addResidencyRule.
 * State fields used: h, d, c, w, sub, inWater, hw, mode, pedPhase.
 */
export function residency(st, wanted) {
  const above = st.d <= 0;
  const swimming = st.sub > 0 || (st.inWater && st.hw < 1);
  const ped = st.pedPhase > 0;
  const deity = st.mode === 'deity';
  wanted['s1-street'] = st.h < 40 && st.d < 15;
  wanted['s2-rooftop'] = above && (wanted['s2-rooftop'] ? st.h > 4 : st.h > 6) && st.h < 400;
  wanted['s3-highair'] = above && st.h > 90;
  const spots = above && st.h < 25 && !swimming;
  wanted['spot-car'] = spots; wanted['spot-birds'] = spots;
  const nearSurface = Math.abs(st.h > 0 ? st.h : -st.d) < 40;
  wanted['x1-down'] = deity && nearSurface; wanted['x2-up'] = deity && nearSurface;
  wanted['u1-earth'] = !ped && ((st.d > 0 && st.c < 10) || (deity && above && st.h < 6));
  wanted['u2-tunnel'] = ped;
  wanted['u3-chalk'] = st.c > -30; wanted['u5-drips'] = st.c > -30; wanted['x3-chalk'] = st.c > -30;
  wanted['t1-tunnel-roll'] = st.d > 0 || ped || (deity && above && st.h < 6);
  wanted['t2-open-roll'] = above && st.h < 300;
  wanted['t3-passby'] = (above && st.h < 300) || st.d > 0;
  wanted['w1-river'] = above && st.w < 150;
  wanted['w2-underwater'] = swimming;
  wanted['w-splash'] = above && st.w < 150 && st.mode === 'pedestrian';
  return wanted;
}
