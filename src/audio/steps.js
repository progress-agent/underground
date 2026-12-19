// steps.js: the pure arithmetic of footsteps, the board and the bodies (sprint 19Dec26s, Lane F; design s7, s8). No Web Audio,
// no DOM: unit-tested in tests/audio-steps*.test.mjs. The sound itself is src/modes/mode-sfx.js.

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const dbToLin = (db) => Math.pow(10, db / 20);

// ── Footsteps (design s7) ───────────────────────────────────────────────────
export const STEP = Object.freeze({
  rateJitter: 0.06,      // +-6% playback rate
  levelJitterDb: 2,      // +-2 dB
  pan: 0.12,             // alternates -0.12 / +0.12
  timingJitter: 0.04,    // step interval +-4%
  fastDb: 3,             // faster walking is 3 dB louder ...
  fastRate: 0.03,        // ... and 3% higher
  walkMps: 1.4,          // walking pace
  runMps: 6,             // the Pedestrian's run speed: "fast"
  minMps: 0.4,           // below this the feet are still
  landSpacingS: 0.03,    // a landing is two hard steps 30 ms apart ...
  landRate: 0.8,         // ... at rate 0.8 ...
  landDb: 5,             // ... and +5 dB
});

/** Where the feet are, as a class (design s7). `unknown` has no evidence and sounds as pavement. */
export const CLASSES = Object.freeze(['road', 'pavement', 'grass', 'bridge', 'station', 'water', 'unknown']);

/** The set and treatment each class plays: the hard set serves road, pavement and bridge deck, re-pitched (design s7). */
export const CLASS_LAW = Object.freeze({
  road: { set: 'steps-hard', rate: 0.96, lpHz: 5000 },
  pavement: { set: 'steps-hard', rate: 1.04, lpHz: 0 },
  bridge: { set: 'steps-hard', rate: 1.0, lpHz: 0 },
  unknown: { set: 'steps-hard', rate: 1.04, lpHz: 0 },
  grass: { set: 'steps-grass', rate: 1, lpHz: 0 },
  station: { set: 'steps-station', rate: 1, lpHz: 0 },
  water: { set: 'steps-wade', rate: 1, lpHz: 0 },
});

/**
 * A variant index in [0, n) that is neither of the last two played (design s7: "never either of the last two variants").
 * `r` is a uniform [0, 1). With three variants exactly one choice is left, so the order cycles; with one or two the rule
 * relaxes (two: not the last; one: that one).
 */
export function pickVariant(n, last1, last2, r) {
  if (n <= 1) return 0;
  const avoid2 = n >= 3;
  let free = 0;
  for (let i = 0; i < n; i++) if (i !== last1 && !(avoid2 && i === last2)) free++;
  let k = Math.min(free - 1, Math.floor(r * free));
  for (let i = 0; i < n; i++) {
    if (i === last1 || (avoid2 && i === last2)) continue;
    if (k === 0) return i;
    k--;
  }
  return 0;
}

/** 0 at walking pace, 1 at the run: how much "faster walking" applies. */
export const speedFactor = (v) => clamp((v - STEP.walkMps) / (STEP.runMps - STEP.walkMps), 0, 1);

/** Steps per second at ground speed v (m/s): about 1.8 at a walk, 3.4 at a sprint. */
export const cadence = (v) => Math.min(3.4, 1.4 + v * 0.26);

/** The next interval, with 4% timing jitter. */
export const stepInterval = (v, r) => (1 / cadence(v)) * (1 + (r * 2 - 1) * STEP.timingJitter);

/**
 * Fill `out` with one step's parameters. `r1..r3` are uniform [0,1) draws (rate, level, variant); `foot` is 0 or 1 (alternates).
 * out.set, out.variant (index into the set), out.rate, out.gain (linear, on top of the file's own level), out.pan, out.lpHz.
 */
export function stepParams(cls, v, nVariants, last1, last2, foot, r1, r2, r3, out) {
  const law = CLASS_LAW[cls] || CLASS_LAW.unknown;
  const f = speedFactor(v);
  out.set = law.set;
  out.variant = pickVariant(nVariants, last1, last2, r3);
  out.rate = law.rate * (1 + (r1 * 2 - 1) * STEP.rateJitter) * (1 + STEP.fastRate * f);
  out.gain = dbToLin((r2 * 2 - 1) * STEP.levelJitterDb + STEP.fastDb * f);
  out.pan = foot ? STEP.pan : -STEP.pan;
  out.lpHz = law.lpHz;
  return out;
}

// ── The board (design s7) ───────────────────────────────────────────────────
export const BOARD = Object.freeze({
  rateMin: 0.7, rateMax: 1.3,   // roll loop rate with speed
  fullMps: 16,                  // speed at which the roll is at full level and rate 1.3 (the board's cruising speed is 12, boosted 18)
  silentBelowMps: 0.15,         // the board at rest makes no sound
  rangeDb: 10,                  // "level rising 10 dB from walking pace to full speed"
  width: 0.3,                   // dual read width
  tickEveryM: 2.4, tickGapS: 0.06,
});

/** Roll-loop rate for speed v on a surface class: 0.7 to 1.3, grass 0.6 times that. */
export function boardRate(cls, v) {
  const k = clamp(v / BOARD.fullMps, 0, 1);
  const r = BOARD.rateMin + (BOARD.rateMax - BOARD.rateMin) * k;
  return cls === 'grass' ? r * 0.6 : r;
}
/** Roll level in dB relative to the file (which is mastered to the loudest steady state): -10 dB at walking pace, 0 at full speed; grass -6. */
export function boardDb(cls, v) {
  if (v < BOARD.silentBelowMps) return -120;
  const k = clamp((v - STEP.walkMps) / (BOARD.fullMps - STEP.walkMps), 0, 1);
  return -BOARD.rangeDb * (1 - k) + (cls === 'grass' ? -6 : 0);
}
/** Roll low-pass: road 3 kHz, grass 600 Hz, otherwise open (0). */
export const boardLpHz = (cls) => (cls === 'road' ? 3000 : cls === 'grass' ? 600 : 0);
/** Does this surface carry the crack tick (pavement and bridge deck, design s7)? Unknown counts as pavement. */
export const boardTicks = (cls) => cls === 'pavement' || cls === 'bridge' || cls === 'unknown';

/** Landing on the board: level by the speed of the fall, quiet below about 1 m/s and full from 6 m/s. */
export const boardLandGain = (fall) => dbToLin(-8 + 8 * clamp((fall - 1) / 5, 0, 1));

// ── Bodies (design s8) ──────────────────────────────────────────────────────
/** Drone rotor rate: 0.85 at the hover to 1.30 at 40 m/s. */
export const droneRate = (v) => 0.85 + 0.45 * clamp(v / 40, 0, 1);
/** Drone level relative to the file (mastered at full speed, -22): the hover is 6 dB under it (-28). */
export const droneGain = (v) => 0.5 + 0.5 * clamp(v / 40, 0, 1);
export const DRONE_SECOND_READ = 1.017;
/** Jetpack: the burner recording re-pitched 1.5 to 1.9 with thrust. */
export const jetRate = (thrust) => 1.5 + 0.4 * clamp(thrust, 0, 1);
/** Jetpack voice level (linear, on the burner file), by thrust. */
export const jetGain = (thrust) => Math.pow(clamp(thrust, 0, 1), 1.3);
/** The generated 42 Hz tone sits 12 dB under the jetpack: its gain follows the voice's. A saw at 42 Hz low-passed at 140 Hz
 *  reads about 0.55 of its peak as RMS, and the burner file at gain 1 is -18 dBFS RMS: -30 dBFS RMS needs a peak of 0.057. */
export const JET_SUB_PEAK = 0.057;
export const jetSubGain = (thrust) => JET_SUB_PEAK * jetGain(thrust);
export const BURNER_RELEASE_S = 0.25;
export const JET_HP_HZ = 300;

// ── The underfoot class with hysteresis (acceptance F1: standing on a boundary never chatters) ──────────────────────
/**
 * A committed class that follows the raw evidence only once it is steady. When the raw class first differs from the committed
 * one, the spot is remembered; the new class is committed when the feet are `minMove` metres from that spot, or when the raw
 * reading has stayed the new class for `holdS` seconds without once going back (the ground really did change under a feet that
 * did not move: roads streamed in, a level changed). Jitter in place or around a boundary resets the anchor whenever the raw
 * class comes back, so it never commits and never chatters; standing still on a boundary is one steady reading.
 */
export class ClassLatch {
  constructor({ minMove = 0.45, holdS = 2.5 } = {}) {
    this.minMove = minMove; this.holdS = holdS;
    this.cls = 'unknown'; this.pending = null; this.ax = 0; this.az = 0; this.at = 0; this.commits = 0;
  }
  /** Returns the committed class. `first` makes this reading commit at once (the first one, or after a teleport). */
  step(raw, x, z, t, first = false) {
    if (first) { this.cls = raw; this.pending = null; this.commits++; return this.cls; }
    if (raw === this.cls) { this.pending = null; return this.cls; }
    if (this.pending !== raw) { this.pending = raw; this.ax = x; this.az = z; this.at = t; return this.cls; }
    const mx = x - this.ax, mz = z - this.az;
    if (mx * mx + mz * mz >= this.minMove * this.minMove || t - this.at >= this.holdS) {
      this.cls = raw; this.pending = null; this.commits++;
    }
    return this.cls;
  }
}

/**
 * Priority of the underfoot evidence (the old plan, section 2): the actual supporting deck or roof, then water contact,
 * then road and pavement, then greenery, then unknown ground; the tunnel and station phase supplies its own floor.
 * `support`: collision.supportAt's kind ('ground' | 'roof' | 'bridge' | 'motorway' | 'station' | 'tideway' | 'outline').
 * `road`: 0 none, 1 carriageway, 2 pavement. `water`: 0 none, 1 wading, 2 swimming. `phase`: 0 open, 1 bore, 2 station.
 */
export function rawClass(phase, support, water, road, green) {
  if (phase > 0) return 'station';
  if (water === 2) return 'water';
  if (support === 'bridge' || support === 'motorway') return 'bridge';
  if (support === 'roof' || support === 'station' || support === 'tideway' || support === 'outline') return 'pavement';
  if (water === 1) return 'water';
  if (road === 1) return 'road';
  if (road === 2) return 'pavement';
  if (green) return 'grass';
  return 'unknown';
}
