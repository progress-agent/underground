// trains.js: the recorded train voices (sprint 19Dec26s, Lane T). Design sections 5 and 9; sound-design.md is the authority.
//
// A rolling loop driven by distance and speed is the train; a recorded pass-by (T3) fires only for near passes and through
// the viewer. Three buffers from the bank: t1-tunnel-roll (below ground), t2-open-roll (above), t3-passby. The listener's
// side picks the roll: through earth the two are indistinguishable, so each serves every train on its side.
//
// ONE ACOUSTIC FRAME, REAL METRES (acceptance T1). Every position here is x and z as they are (1 scene unit = 1 m) and
// y / VE (the canonical vertical exaggeration cancelled once, at the fleet readers below). Master and the structure scale
// never enter: they live in the camera's display matrices and in the surface rail's drawn height, and the readers below
// use the canonical positions the trains simulate in. Distances, speeds, Doppler and the pan law all read that frame.
//
// Fleets (registered from main.js through audio.js registerTrainFleets):
//   tube / dlr   trainSystem.allTrains. A train on open, drawn track is heard at its SURFACE twin (surface-trains.js: the same
//                train, mapped onto the drawn track), reported as fleet 'surface'; underground it is at its own position.
//   overground   overgroundGroup.userData.fleets[].userData.trains (ping-pong services; the tunnel class sits below ground).
//
// Per voice: source, [high-pass for the DLR], low-pass, gain, StereoPannerNode, and a wet send for the chalk: updated at 15 Hz
// by elapsed time, every param through E.slew. Nothing allocates per tick: the candidate list, the trackers and the voice
// selector are fixed; nodes are made only when a voice is assigned or a one-shot fires.
//
//   attach(api)            api = { E, bank, buses, addResidencyRule }
//   update(state, dt)      once per frame while audio is active (state.js); the tick runs at 15 Hz
//   stopAll(), dispose()   every voice off (mute), every node freed
//   chalkVoiceAgeS(now), predictedLevelDb(), bedDuckDb(), tunnelApproachInS(), tunnelSuctionDb()   the hooks the beds read
//   setFleets(opts)        { trainSystem, overground: () => group, surfaceTrains: () => obj, groundY: ({x,z}) => canonical y, VE }
//   debug()                dev: the voices, the candidates, the passes

import { clamp, dbToLin, smooth, mulberry32 } from './curves.js';
import * as TL from './train-laws.js';
import { readTunnelPass, setRecordedTrainsLive } from './train-feed.js';
import { isTouchDevice } from '../touch-ui.js';
import { runAt, sAt, sampleRun } from '../surface-train-map.js';
import { boreRadiusM } from '../true-proportion.js';

const ROLL_ABOVE = 't2-open-roll', ROLL_BELOW = 't1-tunnel-roll', PASS = 't3-passby';
const TICK_S = 1 / 15;
const MAX_CAND = 48, MAX_SLOTS = 8;
const RANGE_M = 520;                       // nothing beyond this is ever heard (the longest row fades out by 500)
const TUBE_PLAN_M = RANGE_M + 900;         // a Tube train's chord position is within 900 m of its surface twin (surface-train-map.js)
const GAIN_TAU = 0.05;                     // 150 ms fades (design s5)
const LP_TAU = 0.12, PAN_TAU = 0.06, RATE_TAU = 0.1;   // Doppler slewed 0.1 s
const DIE_AFTER_S = 0.4;
const VEL_TAU = 0.25;                      // a stop fades over about 0.4 s (silent under 1 m/s)
const FLOOR_DB = TL.T_FLOOR_DB;
const CAR_STEP_OG = 20.5;                  // overground-trains.js

const KIND_TYPE = { tube: 'tube', dlr: 'dlr', overground: 'overground', surface: null };

// ── velocity trackers: one per fleet, indexed by the train's place in its fleet; fixed typed arrays, grown only when a fleet grows ──
class Tracker {
  constructor() { this.cap = 0; }
  ensure(n) {
    if (n <= this.cap) return;
    const cap = Math.max(n, this.cap * 2, 64), old = this.cap ? this.snapshot() : null;
    this.px = new Float64Array(cap); this.py = new Float64Array(cap); this.pz = new Float64Array(cap);
    this.vx = new Float32Array(cap); this.vy = new Float32Array(cap); this.vz = new Float32Array(cap);
    this.t = new Float64Array(cap); this.st = new Uint8Array(cap); this.mode = new Uint8Array(cap);
    if (old) for (const k of Object.keys(old)) this[k].set(old[k]);
    this.cap = cap;
  }
  snapshot() { return { px: this.px, py: this.py, pz: this.pz, vx: this.vx, vy: this.vy, vz: this.vz, t: this.t, st: this.st, mode: this.mode }; }
  reset() { if (this.cap) this.st.fill(0); }
  /** Returns true when the smoothed velocity (vx, vy, vz at i) is valid. mode changes (surface twin to chord) keep the velocity. */
  observe(i, x, y, z, mode, t) {
    const dt = t - this.t[i];
    if (this.st[i] === 0 || dt > 0.6 || dt <= 0) {
      if (this.st[i] !== 0 && dt <= 0) return this.st[i] === 2;
      this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.t[i] = t; this.mode[i] = mode; this.st[i] = 1;
      this.vx[i] = this.vy[i] = this.vz[i] = 0;
      return false;
    }
    const mx = (x - this.px[i]) / dt, my = (y - this.py[i]) / dt, mz = (z - this.pz[i]) / dt;
    const jump = this.mode[i] !== mode || mx * mx + my * my + mz * mz > 800 * 800;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.t[i] = t; this.mode[i] = mode;
    if (jump) return this.st[i] === 2;                    // a portal, a wrap: carry the last velocity over
    const a = TL.alpha(dt, VEL_TAU);
    if (this.st[i] === 2) { this.vx[i] += (mx - this.vx[i]) * a; this.vy[i] += (my - this.vy[i]) * a; this.vz[i] += (mz - this.vz[i]) * a; }
    else { this.vx[i] = mx; this.vy[i] = my; this.vz[i] = mz; this.st[i] = 2; }
    return true;
  }
}

function mkCand() {
  return {
    key: -1, fleet: 0, idx: 0, id: '', line: '', kind: 'tube', typeKey: 'tube', twin: false, tunnel: false, halfLen: 51.8,
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, speed: 0, dist: 0, horiz: 0, a: 0, rho: 0, tNose: -1, inside: false, earthM: 0, sameBore: false, vr: 0,
    gain: 0, wet: 0, lp: 20000, pan: 0, rate: 1, p: -120, score: -120,
  };
}
const isShown = (o) => { for (; o; o = o.parent) if (o.visible === false) return false; return true; };

export function createTrains() {
  let E = null, bank = null, buses = null;
  let trainBus = null, trimSlew = null;                    // s5a: the one gain node every dry train output goes through
  let fleetOpts = null;
  let phone = false;
  const rand = mulberry32(0x7A1D5);
  const trackers = [new Tracker(), new Tracker(), new Tracker()];       // 0 tube / dlr, 1 overground, 2 test trains (specs only)
  let testTrains = null, testOnly = false;
  const cands = []; for (let i = 0; i < MAX_CAND; i++) cands.push(mkCand());
  let nC = 0;
  const candKeys = new Int32Array(MAX_CAND), candP = new Float64Array(MAX_CAND);
  const selector = new TL.VoiceSelector(MAX_SLOTS);
  const chains = new Array(MAX_SLOTS).fill(null);
  const dying = [];
  let second = null;                                      // the second read of the inside state
  const PT = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, open: 0, drawn: 1, inside: false, extra: 0, run: null, seg: -1 };
  const GQ = { x: 0, z: 0 };
  const PP = { dist: 0, tunnel: false, u: 0, w4: 0, ped: false, sameBore: false, earthM: 0, sub: 0 };
  const PL = { gain: 0, wet: 0, lp: 0, spread: 1 };
  const PED = { rush: 0, rumble: 0 };
  const og = { group: null, nFleets: -1, items: [] };

  // listener, per tick
  let Lx = 0, Ly = 0, Lz = 0, Rx = 1, Rz = 0, Fx = 0, Fz = -1;
  let uBlend = 0, w4 = 0, ped = false, sub = 0, rollId = ROLL_ABOVE, designDb = TL.LEVEL_T2_DB, g0 = 1, g0Through = 1, tickT = 0;
  let rollBelow = false;
  let acc = 0, lastNow = 0;
  const liveRoll = { [ROLL_ABOVE]: 0, [ROLL_BELOW]: 0 };

  // hook values
  let predDb = -120, approachS = Infinity, duckDb = 0, suctionUntil = -1, lastChalkVoice = -1;
  const through = { active: false, key: -1, since: 0, medium: false, perp: 0 };
  const t3 = { chain: null, endAt: 0, startAt: -1e9, db: -120, log: [] };
  const famP = new Float64Array(MAX_SLOTS);                // s5a: the sounding voices' predicted levels, this tick
  let famN = 0, famDb = -120, trimDb = 0;
  const fired = { key: new Int32Array(4).fill(-1), at: new Float64Array(4).fill(-1e9), n: 0 };
  const stats = { ticks: 0, steals: 0, assigns: 0, releases: 0, t3: 0, candidates: 0, maxVoices: 0, maxChains: 0, roomCuts: 0, t3NoRoom: 0 };

  // ── fleet readers ────────────────────────────────────────────────────────
  function ogItems() {
    const g = fleetOpts?.overground?.();
    if (!g) return null;
    const fl = g.userData?.fleets;
    if (!fl) return null;
    if (og.group === g && og.nFleets === fl.length) return og.items;
    og.group = g; og.nFleets = fl.length; og.items = [];
    for (const fleet of fl) {
      const line = String(fleet.name || '').replace('overground-trains-', '') || 'overground';
      const trains = fleet.userData?.trains || [];
      for (let k = 0; k < trains.length; k++) og.items.push({ rec: trains[k], fleet, line, id: `og:${line}:${k}` });
    }
    trackers[1].ensure(og.items.length);
    return og.items;
  }

  /** Finish a candidate (velocity, geometry, the placement table, the gains) and keep it if it is among the loudest. */
  function consider(c, tr, i, t) {
    const hasV = tr.observe(i, c.x, c.y, c.z, c.twin ? 1 : 0, t);
    const vx = tr.vx[i], vy = tr.vy[i], vz = tr.vz[i];
    c.vx = vx; c.vy = vy; c.vz = vz;
    c.speed = hasV ? Math.sqrt(vx * vx + vy * vy + vz * vz) : 0;
    if (!hasV) return false;                       // first sighting: the next tick has a velocity
    const dx = c.x - Lx, dy = c.y - Ly, dz = c.z - Lz;
    const horiz = Math.sqrt(dx * dx + dz * dz), dist = Math.sqrt(horiz * horiz + dy * dy);
    c.horiz = horiz; c.dist = dist;
    if (dist > RANGE_M) return false;
    const sp = c.speed;
    // the train's axis, for the pass geometry (only a moving train has one)
    if (sp >= 2) {
      const ux = vx / sp, uy = vy / sp, uz = vz / sp, rxv = -dx, ryv = -dy, rzv = -dz;
      const a = rxv * ux + ryv * uy + rzv * uz;
      c.a = a; c.rho = Math.sqrt(Math.max(0, dist * dist - a * a));
      c.tNose = a > c.halfLen ? (a - c.halfLen) / sp : -1;
      c.inside = c.rho < TL.THROUGH_PERP_M && Math.abs(a) <= c.halfLen;
    } else { c.a = 0; c.rho = dist; c.tNose = -1; c.inside = false; }
    c.vr = dist > 1e-3 ? (-(vx * dx + vy * dy + vz * dz)) / dist : 0;      // towards the listener: positive
    c.earthM = c.tunnel ? Math.max(0, dist - boreRadiusM(c.line)) : 0;
    c.sameBore = ped && c.tunnel && Math.abs(dy) <= 5.5 && (sp >= 1 ? c.rho <= 4 + 0.25 * dist : dist <= 100);
    PP.dist = dist; PP.tunnel = c.tunnel; PP.u = uBlend; PP.w4 = w4; PP.ped = ped; PP.sameBore = c.sameBore; PP.earthM = c.earthM; PP.sub = sub;
    TL.placement(PP, PL);
    const sinAz = horiz > 0.05 ? (dx * Rx + dz * Rz) / horiz : 0, fwd = horiz > 0.05 ? (dx * Fx + dz * Fz) / horiz : 1;
    c.pan = TL.panLaw(sinAz, horiz, dist, PL.spread);
    c.lp = clamp(PL.lp * TL.behindFactor(fwd), 100, 20000);
    const ty = TL.TYPE[c.typeKey], sg = TL.speedGain(sp), lin = g0 * dbToLin(ty.db) * sg;
    c.rate = TL.speedRate(sp, ty.rate) * TL.dopplerFactor(c.vr);
    c.gain = lin * PL.gain; c.wet = lin * PL.wet * TL.WET_SEND;
    c.p = TL.predictDb(designDb, PL.gain * sg, PL.wet * sg, c.lp, ty.db);
    return true;
  }
  /** Keep c if there is room or it is louder than the weakest kept candidate (silent trains rank by distance, for the debug list). */
  function keep(c) {
    const score = c.p > -119 ? c.p : -120 - c.dist * 0.01;
    c.score = score;
    let slot = -1;
    if (nC < MAX_CAND) slot = nC++;
    else { let w = 0; for (let j = 1; j < nC; j++) if (cands[j].score < cands[w].score) w = j; if (score > cands[w].score) slot = w; else return; }
    // copy into the slot's own object (the working struct `work` is reused by the readers)
    const d = cands[slot];
    d.key = c.key; d.fleet = c.fleet; d.idx = c.idx; d.id = c.id; d.line = c.line; d.kind = c.kind; d.typeKey = c.typeKey; d.twin = c.twin; d.tunnel = c.tunnel; d.halfLen = c.halfLen;
    d.x = c.x; d.y = c.y; d.z = c.z; d.vx = c.vx; d.vy = c.vy; d.vz = c.vz; d.speed = c.speed; d.dist = c.dist; d.horiz = c.horiz; d.a = c.a; d.rho = c.rho; d.tNose = c.tNose;
    d.inside = c.inside; d.earthM = c.earthM; d.sameBore = c.sameBore; d.vr = c.vr; d.gain = c.gain; d.wet = c.wet; d.lp = c.lp; d.pan = c.pan; d.rate = c.rate; d.p = c.p; d.score = score;
  }
  const work = mkCand();

  function readFleets(t) {
    nC = 0;
    const VE = fleetOpts.VE || 5;
    const ts = fleetOpts.trainSystem, all = ts?.allTrains;
    if (all && !testOnly) {
      const tr = trackers[0]; tr.ensure(all.length);
      const surf = fleetOpts.surfaceTrains?.() || null, ratio = surf ? surf.ratio : 1;
      for (let i = 0; i < all.length; i++) {
        const train = all[i], p = train.position, ddx = p.x - Lx, ddz = p.z - Lz;
        if (ddx * ddx + ddz * ddz > TUBE_PLAN_M * TUBE_PLAN_M) continue;
        const ud = train.userData, line = ud.lineId;
        let twin = false, halfLen = TL.TRAIN_HALF_LENGTH.tube;
        work.x = p.x; work.y = p.y / VE; work.z = p.z;
        const stock = surf ? surf.stockOf.get(line) : null;
        if (stock) {
          halfLen = stock.trainM / 2;
          const m = surf.mappingOf(ud, -1);                          // never builds (budget in the past); the surface layer builds them
          if (m && m.runs && m.runs.length) {
            const run = runAt(m.runs, ud.t);
            if (run) {
              sampleRun(run, sAt(run, ud.t), ratio, PT);
              if (PT.inside && PT.open && PT.drawn) { twin = true; work.x = PT.x; work.y = PT.y / VE; work.z = PT.z; }
            }
          }
        }
        const px = work.x - Lx, pz = work.z - Lz;
        if (px * px + pz * pz > RANGE_M * RANGE_M) continue;
        work.key = i; work.fleet = 0; work.idx = i; work.id = ud.id || String(i); work.line = line;
        work.kind = twin ? 'surface' : (line === 'dlr' ? 'dlr' : 'tube'); work.typeKey = line === 'dlr' ? 'dlr' : 'tube';
        work.twin = twin; work.tunnel = !twin; work.halfLen = halfLen;
        if (consider(work, tr, i, t)) keep(work);
      }
    }
    const items = testOnly ? null : ogItems();
    if (items) {
      const tr = trackers[1];
      for (let i = 0; i < items.length; i++) {
        const it = items[i], p = it.rec.position, ddx = p.x - Lx, ddz = p.z - Lz;
        if (ddx * ddx + ddz * ddz > RANGE_M * RANGE_M) continue;
        if (!isShown(it.fleet)) continue;
        let tunnel = false;
        if (fleetOpts.groundY) { GQ.x = p.x; GQ.z = p.z; const gy = fleetOpts.groundY(GQ); tunnel = gy !== null && gy !== undefined && (p.y - gy) / VE < -3; }
        work.x = p.x; work.y = p.y / VE; work.z = p.z;
        work.key = 100000 + i; work.fleet = 1; work.idx = i; work.id = it.id; work.line = it.line; work.kind = 'overground'; work.typeKey = 'overground';
        work.twin = false; work.tunnel = tunnel; work.halfLen = it.rec.cars ? it.rec.cars * CAR_STEP_OG / 2 : TL.TRAIN_HALF_LENGTH.overground;
        if (consider(work, tr, i, t)) keep(work);
      }
    }
    if (testTrains) {
      // specs only (tests/audio-trains.spec.js): plain objects { id, x, y, z (real metres), kind, line, tunnel, halfLen } the page moves itself
      const tr = trackers[2]; tr.ensure(testTrains.length);
      for (let i = 0; i < testTrains.length; i++) {
        const it = testTrains[i];
        work.x = it.x; work.y = it.y; work.z = it.z; work.key = 200000 + i; work.fleet = 2; work.idx = i; work.id = it.id; work.line = it.line || 'northern';
        work.kind = it.kind || 'tube'; work.typeKey = work.kind === 'surface' ? (work.line === 'dlr' ? 'dlr' : 'tube') : work.kind; work.twin = work.kind === 'surface';
        work.tunnel = !!it.tunnel; work.halfLen = it.halfLen || 51.8;
        if (consider(work, tr, i, t)) keep(work);
      }
    }
    for (let j = 0; j < nC; j++) { candKeys[j] = cands[j].key; candP[j] = cands[j].p; }
  }

  // ── voices ───────────────────────────────────────────────────────────────
  const fileLevel = (id) => bank.meta(id)?.levelDb;
  function makeChain(c, id, isSecond, when = 0) {
    const buf = bank.acquire(id);
    if (!buf) return null;
    const meta = bank.meta(id) || {};
    const ls = meta.loop ? meta.loop[0] : 0, le = meta.loop ? Math.min(meta.loop[1], buf.duration) : buf.duration;
    const ty = TL.TYPE[c.typeKey];
    const src = E.source(buf, { loop: true, loopStart: ls, loopEnd: le, rate: c.rate });
    const hp = ty.hpHz > 0 ? E.filter('highpass', ty.hpHz, 0.7) : null;
    const lp = E.filter('lowpass', c.lp, 0.5), g = E.gain(0), pan = E.pan(isSecond ? TL.THROUGH_PAN : c.pan), wet = E.gain(0);
    src.connect(hp || lp); if (hp) hp.connect(lp);
    lp.connect(g); g.connect(pan); pan.connect(trainBus);
    lp.connect(wet); wet.connect(buses.reverbIn);
    E.start(src, when, isSecond ? ls + (le - ls) / 2 : ls + rand() * (le - ls));
    liveRoll[id]++;
    return {
      id, key: c.key, src, hp, lp, g, pan, wet, isSecond, born: tickT,
      sg: E.slew(g.gain, GAIN_TAU, 1e-6), slp: E.slew(lp.frequency, LP_TAU, 4), sp: E.slew(pan.pan, PAN_TAU, 1e-3),
      sr: E.slew(src.playbackRate, RATE_TAU, 1e-4), sw: E.slew(wet.gain, GAIN_TAU, 1e-6),
      cand: c, target: 0, targetWet: 0, dyingAt: 0,
    };
  }
  function freeChain(ch) {
    E.kill(ch.src); E.free(ch.hp, ch.lp, ch.g, ch.pan, ch.wet);
    liveRoll[ch.id]--; bank.drop(ch.id);
  }
  function retire(ch, now) {
    if (!ch) return;
    ch.sg.to(0); ch.sw.to(0); ch.target = ch.targetWet = 0; ch.dyingAt = now + DIE_AFTER_S;
    dying.push(ch); stats.releases++;
  }
  function stopAll() {
    for (let i = 0; i < MAX_SLOTS; i++) { if (chains[i]) { freeChain(chains[i]); chains[i] = null; } selector.keys[i] = -1; }
    if (second) { freeChain(second); second = null; }
    for (const ch of dying) freeChain(ch);
    dying.length = 0;
    for (const ch of cutting) freeChain(ch);
    cutting.length = 0;
    if (t3.chain) { killT3(); }
    through.active = false; through.key = -1; predDb = -120; approachS = Infinity; duckDb = 0; trackers[0].reset(); trackers[1].reset();
    famN = 0; famDb = -120; trimDb = 0; if (trimSlew && E?.ctx) trimSlew.jump(1);
    nC = 0; setRecordedTrainsLive(false);
  }

  /** Per-tick params onto a voice from its candidate. In the through state the voice is non-spatial and wide. */
  function drive(ch, c, inside) {
    if (inside) {
      const gi = g0Through * dbToLin(TL.TYPE[c.typeKey].db + TL.THROUGH_PAIR_DB);
      ch.target = gi; ch.targetWet = 0;
      ch.sg.to(gi); ch.sw.to(0);
      ch.slp.to(TL.THROUGH_LP_HZ); ch.sp.to(ch.isSecond ? TL.THROUGH_PAN : -TL.THROUGH_PAN);
      ch.sr.to(TL.speedRate(c.speed, TL.TYPE[c.typeKey].rate));
    } else {
      ch.target = c.gain; ch.targetWet = c.wet;
      ch.sg.to(c.gain); ch.sw.to(c.wet);
      ch.slp.to(c.lp); ch.sp.to(c.pan); ch.sr.to(c.rate);
    }
  }
  /** Train sources alive right now (s5c item 1): the slots, the second read, every voice still fading out, and the pass-by. */
  const sourcesNow = () => { let n = dying.length + (second ? 1 : 0) + (t3.chain ? 1 : 0); for (let s = 0; s < MAX_SLOTS; s++) if (chains[s]) n++; return n; };
  /** The ceiling on running train sources (s5 / acceptance T2): 6 desktop, 4 phone, 3 in the chalk. */
  const ceiling = () => (w4 > 0.5 ? 2 : (phone ? 3 : 5)) + 1;
  const cutting = [];   // voices cut short to make room: out of the count at once, freed when their 20 ms ramp has stopped them
  /** s5c item 3: ramp a voice's dry and wet to 0 over ROOM_CUT_S and stop it there; it no longer counts. */
  function roomCut(ch, t) {
    for (const p of [ch.g.gain, ch.wet.gain]) { const v = p.value; p.cancelScheduledValues(t); p.setValueAtTime(v, t); p.linearRampToValueAtTime(0, t + TL.ROOM_CUT_S); }
    E.stop(ch.src, t + TL.ROOM_CUT_S);
    cutting.push(ch);
    ch.src.onended = () => { const i = cutting.indexOf(ch); if (i >= 0) { cutting[i] = cutting[cutting.length - 1]; cutting.pop(); freeChain(ch); } };
    stats.roomCuts++;
  }
  /** s5c item 2: cut the fading voices nearest their end until one more source fits. Returns the start delay for the newcomer. */
  function makeRoom(t) {
    let need = sourcesNow() + 1 - ceiling(), cut = false;
    while (need > 0 && dying.length) {
      let k = 0; for (let i = 1; i < dying.length; i++) if (dying[i].dyingAt < dying[k].dyingAt) k = i;
      const ch = dying[k]; dying[k] = dying[dying.length - 1]; dying.pop();
      roomCut(ch, t); need--; cut = true;
    }
    return { need, delay: cut ? TL.ROOM_CUT_S : 0 };
  }
  const hasChainFor = (key) => { for (let s = 0; s < MAX_SLOTS; s++) if (chains[s] && chains[s].key === key) return true; return false; };
  const candOf = (key) => { for (let j = 0; j < nC; j++) if (cands[j].key === key) return cands[j]; return null; };

  // ── one-shots: T3 ────────────────────────────────────────────────────────
  function killT3(forRoom = false) {
    const ch = t3.chain; if (!ch) return false;
    t3.chain = null;
    const t = E.ctx.currentTime;
    if (forRoom) {   // s5c item 3: cut for another pass-by, 20 ms, and the newcomer starts when it ends
      const v = ch.g.gain.value; ch.g.gain.cancelScheduledValues(t); ch.g.gain.setValueAtTime(v, t); ch.g.gain.linearRampToValueAtTime(0, t + TL.ROOM_CUT_S);
      E.stop(ch.src, t + TL.ROOM_CUT_S);
    } else { ch.g.gain.cancelScheduledValues(t); ch.g.gain.setTargetAtTime(0, t, 0.01); E.stop(ch.src, t + 0.06); }
    return true;
  }
  function fireT3(now, gain, pan0, pan1, offsetS, why, key) {
    if (!E.eventsOpen()) return false;                       // the event gate: the pass-by is a one-shot like any other (acceptance Q2)
    if (!bank.entries.get(PASS)?.buffer) return false;
    // s5c item 2: the pass-by always has a place. A pass-by still playing is cut first, then fading voices, nearest their end first.
    const t = E.ctx.currentTime;
    const cutOwn = killT3(true);
    let room = makeRoom(t);
    if (room.need > 0) {
      // guard only: sounding voices and the second read never pass base, so the fades always cover it
      if (why === 'near' || why === 'tail') { stats.t3NoRoom++; return false; }
      let q = -1; for (let s = 0; s < MAX_SLOTS; s++) if (chains[s] && chains[s].key !== key && (q < 0 || chains[s].cand.p < chains[q].cand.p)) q = s;
      if (q >= 0) { roomCut(chains[q], t); chains[q] = null; selector.keys[q] = -1; room = { need: room.need - 1, delay: TL.ROOM_CUT_S }; }
    }
    const buf = bank.acquire(PASS);
    if (!buf) return false;
    const d = cutOwn ? TL.ROOM_CUT_S : room.delay, t0 = t + d;
    const src = E.source(buf), g = E.gain(0), pan = E.pan(pan0);
    src.connect(g); g.connect(pan); pan.connect(trainBus);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + 0.006);
    if (pan1 !== pan0) { pan.pan.setValueAtTime(pan0, t0); pan.pan.linearRampToValueAtTime(pan1, t0 + TL.T3_PAN_S); }
    const meta = bank.meta(PASS) || {}, dur = Math.max(0.1, (meta.seconds || buf.duration) - offsetS);
    E.start(src, t0, offsetS);
    const ch = { src, g, pan };
    t3.chain = ch; t3.endAt = now + d + dur; t3.startAt = now + d;
    t3.db = TL.LEVEL_THROUGH_DB + 20 * Math.log10(Math.max(gain, 1e-3)) * 1;
    stats.t3++; if (t3.log.length < 40) t3.log.push({ at: now, why, key, gain, offset: offsetS });
    src.onended = () => { E.free(src, g, pan); bank.drop(PASS); if (t3.chain === ch) t3.chain = null; };
    return true;
  }
  /** s5a item 4: one pass-by at a time; a near or tail pass-by waits out the one that is playing (a nose pass-by may cut it). */
  const t3Held = (why, now) => TL.passByHeld(why, !!t3.chain && now < t3.endAt, now - t3.startAt);
  const recentlyFired = (key, now) => { for (let i = 0; i < 4; i++) if (fired.key[i] === key && now - fired.at[i] < 6) return true; return false; };
  const markFired = (key, now) => { fired.key[fired.n & 3] = key; fired.at[fired.n & 3] = now; fired.n++; };
  /** T3 is a recording of a pass in one medium: open air with open air, or a bore with a bore. */
  const sameMedium = (c) => sub < 0.5 && (ped || uBlend > 0.5 ? (c.tunnel && (ped || c.earthM <= 1.0)) : (!c.tunnel && uBlend < 0.2));

  // ── the tick ─────────────────────────────────────────────────────────────
  function tick(S, now) {
    tickT = S.t;
    Lx = S.x; Ly = S.y; Lz = S.z; Rx = S.rx; Rz = S.rz; Fx = S.rz; Fz = -S.rx;
    ped = S.pedPhase > 0; sub = S.sub > 0 ? S.sub : 0;
    uBlend = ped ? 1 : smooth(S.d / TL.DEPTH_BLEND_M);
    w4 = smooth(S.c / TL.CHALK_BLEND_M);
    // the roll: the listener's side, with hysteresis so bobbing at the surface does not swap buffers
    rollBelow = rollBelow ? !(S.h > 1 && !ped) : (S.d > 1 || ped);
    rollId = rollBelow ? ROLL_BELOW : ROLL_ABOVE;
    designDb = rollBelow ? TL.LEVEL_T1_DB : TL.LEVEL_T2_DB;
    g0 = TL.makeupGain(designDb, fileLevel(rollId));
    g0Through = TL.makeupGain(TL.LEVEL_THROUGH_DB, fileLevel(rollId));
    const rollReady = !!bank.entries.get(rollId)?.buffer;
    readTunnelPass(PED);
    stats.ticks++;
    // voices whose fade is over go first: a fading voice is still a source, and the budget below counts it
    for (let i = dying.length - 1; i >= 0; i--) if (now >= dying[i].dyingAt) { freeChain(dying[i]); dying[i] = dying[dying.length - 1]; dying.pop(); }

    if (!rollReady || !fleetOpts) {
      // nothing recorded to play yet: no candidates, every voice fades
      nC = 0; setRecordedTrainsLive(false);
    } else {
      setRecordedTrainsLive(true);
      readFleets(S.t);
    }
    stats.candidates = nC;

    // through the viewer: the nearest train whose body is around the camera, or the Pedestrian's own pass state
    let inC = null;
    for (let j = 0; j < nC; j++) { const c = cands[j]; if (c.inside && (!inC || c.rho < inC.rho)) inC = c; }
    if (!inC && PED.rumble > 0.85) {   // the walker is inside a train by the Pedestrian's own reckoning (the open air too)
      for (let j = 0; j < nC; j++) { const c = cands[j]; if (c.speed >= 2 && c.dist < 45 && (!inC || c.dist < inC.dist)) inC = c; }
    }
    if (through.active && (!inC || inC.key !== through.key)) {
      // the tail has passed: T3 again from 0.5 s in, 4 dB lower; the suction in a tunnel
      if (through.medium && !t3Held('tail', now)) fireT3(now, dbToLin(TL.T3_TAIL_DB), 0, 0, TL.T3_TAIL_START_S, 'tail', through.key);
      if (ped) suctionUntil = now + TL.SUCTION_S;
      through.active = false;
      if (second) { retire(second, now); second = null; }
    }
    if (inC && !through.active) {
      through.active = true; through.key = inC.key; through.since = now; through.perp = inC.rho; through.medium = sameMedium(inC);
      if (through.medium && !recentlyFired(inC.key, now)) { fireT3(now, 1, 0, 0, 0.6, 'late-nose', inC.key); markFired(inC.key, now); }
    }

    // T3 before the nose: 0.9 s ahead (its peak is at peakAt), centred through the viewer, across the pair of ears for a near pass
    const peakAt = bank.meta(PASS)?.peakAt || TL.T3_LEAD_S;
    for (let j = 0; j < nC; j++) {
      const c = cands[j];
      if (c.tNose <= 0 || c.tNose > peakAt || c.rho > TL.NEAR_PASS_MAX_M || recentlyFired(c.key, now)) continue;
      const thr = c.rho < TL.THROUGH_PERP_M;
      if (!thr && (c.speed < TL.NEAR_PASS_MIN_MPS || c.rho < TL.NEAR_PASS_MIN_M)) continue;
      if (!sameMedium(c)) continue;
      if (thr) fireT3(now, 1, 0, 0, 0, 'nose', c.key);
      else {
        const q = clamp((c.vx * Rx + c.vz * Rz) / Math.max(c.speed, 1e-3), -1, 1);
        if (!t3Held('near', now)) fireT3(now, TL.passGain(c.rho), -0.9 * q, 0.9 * q, 0, 'near', c.key);
      }
      markFired(c.key, now);
    }

    // voices: by predicted loudness, 3 dB stealing hysteresis
    const base = w4 > 0.5 ? 2 : (phone ? 3 : 5), cap = Math.max(1, base - (through.active ? 1 : 0));
    // s5 / acceptance T2: the ceiling is on running sources (phone 3 + 1, desktop 5 + 1), and a voice that is fading out is one. The +1 is the
    // room a steal or the through pair's second read needs, so a voice given up this tick holds its place until its fade is over.
    const budget = ceiling();
    selector.step(candKeys, candP, nC, cap);
    for (let r = 0; r < selector.relCount; r++) {
      const s = selector.relSlot[r];
      if (chains[s]) { retire(chains[s], now); chains[s] = null; }
    }
    for (let a = 0; a < selector.asgCount; a++) {
      const s = selector.asgSlot[a], c = cands[selector.asgCand[a]];
      if (sourcesNow() >= budget) { selector.keys[s] = -1; continue; }   // no room while others fade: the same train is offered again next tick
      const ch = makeChain(c, rollId, false);
      if (ch) { chains[s] = ch; stats.assigns++; if (selector.relCount) stats.steals++; }
      else { selector.keys[s] = -1; }                                // not decoded after all: try again next tick
    }
    // a voice on the wrong roll (the listener changed sides): let it go; the next tick gives its train a voice on the right one
    for (let s = 0; s < MAX_SLOTS; s++) {
      const ch = chains[s];
      if (ch && ch.id !== rollId) { retire(ch, now); chains[s] = null; selector.keys[s] = -1; }
    }
    let chalkHeard = false, nv = 0;
    famN = 0;
    for (let s = 0; s < MAX_SLOTS; s++) {
      const ch = chains[s];
      if (!ch) continue;
      const c = candOf(ch.key);
      if (!c) { retire(ch, now); chains[s] = null; selector.keys[s] = -1; continue; }
      ch.cand = c;
      const inside = through.active && through.key === ch.key;
      drive(ch, c, inside);
      nv++;
      const p = inside ? TL.THROUGH_FAMILY_DB + TL.TYPE[c.typeKey].db : c.p;   // the through pair counts once
      famP[famN++] = p;
      if (w4 > 0.5 && p > -60 && ch.target + ch.targetWet > 1e-3) chalkHeard = true;   // audibly, not a train fading out at a stop
    }
    // the second read of the inside state
    if (through.active) {
      const c = candOf(through.key);
      if (c) {
        if (!second && hasChainFor(through.key)) {   // s5c item 4: the second read has the pass-by's right to a place
          const room = makeRoom(E.ctx.currentTime);
          if (room.need <= 0) second = makeChain(c, rollId, true, room.delay ? E.ctx.currentTime + room.delay : 0);
        }
        if (second) { second.cand = c; drive(second, c, true); }
      }
    }
    if (second && second.id !== rollId) { retire(second, now); second = null; }
    if (chalkHeard) lastChalkVoice = now;
    // s5a: one ceiling for the family. The trim is common to every train voice (and rides on the pass-by, which is not counted).
    famDb = TL.powerSumDb(famP, famN);
    trimDb = TL.trimDbFor(famDb);
    trimSlew.to(dbToLin(trimDb));
    predDb = TL.familyLevelDb(famDb, trimDb, t3.chain && now < t3.endAt ? t3.db : -120);
    const sources = nv + (second ? 1 : 0) + dying.length + (t3.chain ? 1 : 0);   // every train source (s5c item 1), the pass-by included
    stats.maxVoices = Math.max(stats.maxVoices, sources);
    stats.maxChains = Math.max(stats.maxChains, sources);

    // the hooks the beds read
    approachS = Infinity;
    if (through.active && ped) approachS = 0;
    else if (ped) for (let j = 0; j < nC; j++) {
      const c = cands[j];
      if (c.sameBore && c.speed >= 2 && c.vr > 2) { const ts = (c.dist - c.halfLen) / c.vr; if (ts > 0 && ts < 6 && ts < approachS) approachS = ts; }
    }
    if (through.active) {
      const part = predDb > -18 ? Math.min(4, (predDb + 18) * 0.5 + 1) : 0;     // the beds' own duck under a loud train is part of the 6 dB, not on top
      duckDb = TL.THROUGH_DUCK_DB + part;
    } else duckDb = 0;
  }

  function update(S, dt) {
    if (!E || !E.active()) return;
    acc += dt;
    if (acc < TICK_S && !S.tele) return;
    acc = 0;
    tick(S, E.ctx.currentTime);
  }

  const api = {
    attach(a) {
      E = a.E; bank = a.bank; buses = a.buses;
      trainBus = E.gain(1); trainBus.connect(buses.events);
      trimSlew = E.slew(trainBus.gain, GAIN_TAU, 1e-5);
      phone = isTouchDevice();
      a.addResidencyRule((S, wanted) => {
        // One roll resident (E's residency already gives T2 above ground under 300 m and T1 below, with T1 pre-decoded at the
        // crossing). This rule adds what trains need on top: T3 with either roll, and a roll a live voice is still playing
        // stays decoded until it has faded.
        wanted[PASS] = !!(wanted[ROLL_ABOVE] || wanted[ROLL_BELOW]);
        if (liveRoll[ROLL_ABOVE] > 0) wanted[ROLL_ABOVE] = true;
        if (liveRoll[ROLL_BELOW] > 0) wanted[ROLL_BELOW] = true;
      });
    },
    setFleets(opts) { fleetOpts = opts; },
    /** Specs only: extra trains as plain objects in real metres (null clears). */
    setTestTrains(list, only = false) { testTrains = list; testOnly = !!(list && only); if (!list) trackers[2].reset(); },
    update,
    stopAll,
    dispose() { stopAll(); if (E && trainBus) E.free(trainBus); trainBus = trimSlew = null; E = bank = buses = null; },
    chalkVoiceAgeS(now) { return lastChalkVoice < 0 ? Infinity : Math.max(0, now - lastChalkVoice); },
    predictedLevelDb() { return predDb; },
    bedDuckDb() { return duckDb; },
    tunnelApproachInS() { return approachS; },
    tunnelSuctionDb() { return E?.ctx && E.ctx.currentTime < suctionUntil ? TL.SUCTION_DB : 0; },
    debug() {
      const voices = [];
      for (let s = 0; s < MAX_SLOTS; s++) {
        const ch = chains[s]; if (!ch) continue;
        const c = ch.cand;
        voices.push({
          slot: s, id: c.id, key: c.key, fleet: c.kind, line: c.line, distance: c.dist, horizontal: c.horiz, speed: c.speed, tunnel: c.tunnel,
          gain: ch.target, wet: ch.targetWet, filter: ch.lp.frequency.value, filterTarget: c.lp, pan: ch.pan.pan.value, panTarget: c.pan,
          rate: ch.src.playbackRate.value, rateTarget: c.rate, roll: ch.id, predictedDb: c.p, inside: through.active && through.key === ch.key,
          earthM: c.earthM, sameBore: c.sameBore,
        });
      }
      const candidates = [];
      for (let j = 0; j < nC; j++) { const c = cands[j]; candidates.push({ id: c.id, key: c.key, fleet: c.kind, line: c.line, distance: c.dist, speed: c.speed, tunnel: c.tunnel, predictedDb: c.p, gain: c.gain, wet: c.wet, filter: c.lp, pan: c.pan, rate: c.rate, rho: c.rho, a: c.a, tNose: c.tNose, inside: c.inside, x: c.x, y: c.y, z: c.z }); }
      candidates.sort((a, b) => a.distance - b.distance);
      return {
        voices, secondRead: !!second, t3: { playing: !!t3.chain, log: t3.log.slice(-20), count: stats.t3 },
        through: { ...through }, candidates, roll: rollId, rollBelow, phone, cap: Math.max(1, (w4 > 0.5 ? 2 : (phone ? 3 : 5)) - (through.active ? 1 : 0)),
        trim: { db: trimDb, familyDb: famDb, sounding: famN, gain: trainBus ? trainBus.gain.value : 1, ceilDb: TL.TRAIN_CEIL_DB },
        hooks: { predictedDb: predDb, trimDb, bedDuckDb: duckDb, approachS, suctionDb: api.tunnelSuctionDb(), chalkAge: api.chalkVoiceAgeS(E?.ctx?.currentTime ?? 0) },
        listener: { x: Lx, y: Ly, z: Lz, u: uBlend, w4, ped },
        stats: { ...stats }, dying: dying.length, ped: { ...PED },
        residentRolls: { t1: !!bank?.entries.get(ROLL_BELOW)?.buffer, t2: !!bank?.entries.get(ROLL_ABOVE)?.buffer },
      };
    },
  };
  return api;
}
