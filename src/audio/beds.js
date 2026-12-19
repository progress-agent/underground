// beds.js: the soundscape layers (sprint 19Dec26s, Lane E). Design = sound-design.md; section numbers in comments.
//
// Every bed is one short mono recording read twice (design s0 rule 2): two source nodes on the same buffer, the second
// half a loop later at rate 0.985 (noise-like beds) or 1 (tonal), panned -0.6 and +0.6. Position moves values; time fires events.
//
// Buses (all feed engine.mix):
//   surface: S1, S2, S3, W1, spots (and, later, open-air trains) -> one low-pass -> volume (depth sweep, underwater) -> bump
//   earth:   U1, U2, U3, W2
//   events:  X1 X2 X3, drips, rumble (dry)
//   reverbIn -> chalk reverb (built on approach, disconnected after) -> mix
//   modes:   mode-sfx.js enters here
// then a beds duck (trains) and a mix duck (the crossing's pressure change) before the master.

import {
  clamp, dbToLin, eqIn, eqOut, smooth, altitudeWeights, surfaceGroup, earthParams, chalkIn, chalkOutOfEarth, earthReverbSend,
  river, leanPans, isNight, birdsAllowed, mulberry32, carGap, birdGap, dripGap, dripLevel, speedDb, rumbleParams,
  CrossingTrigger, ReverbGate, rt60For, residency, FIRST_EVENT_S, EventRing,
} from './curves.js';
import { buildChalkReverb, REVERB_NODE_COUNT } from './reverb.js';

const TICK_S = 1 / 30;           // beds are driven at 30 Hz; crossings are checked every frame
const START_EPS = 0.002, STOP_EPS = 0.0003, QUIET_S = 2;
const FIRST_RUMBLE_S = 1.0;      // except the chalk's rumble at 1.0 s
export const RUMBLE_SEND = 0.25;  // tuned by ear against the real T1 (design s13); the wet level is calibrated here
export const NIGHT_DB = -4, NIGHT_LP_HZ = 6000, PARK_DB = -6;
const BORE_DB = -2, BORE_LP = 1500, STATION_LP = 6000, SWELL_DB = 6, SWELL_LP = 5000;
const U2_TAU = 0.2;              // 0.6 s crossfade

class Bed {
  constructor(ctx, id, o = {}) {
    this.c = ctx; this.id = id; this.bus = o.bus; this.noise = o.noise !== false; this.width = o.width ?? 0.6;
    this.hp = !!o.hp; this.lp = !!o.lp; this.tau = o.tau ?? 0.25;
    this.running = false; this.quietSince = -1; this.target = 0; this.eff = 0;
  }
  start() {
    const { E, bank } = this.c;
    const buf = bank.acquire(this.id);
    if (!buf) return false;
    const meta = bank.meta(this.id) || {};
    const ls = meta.loop ? meta.loop[0] : 0, le = meta.loop ? Math.min(meta.loop[1], buf.duration) : buf.duration;
    this.rateB = this.noise ? 0.985 : 1;
    this.a = E.source(buf, { loop: true, loopStart: ls, loopEnd: le });
    this.b = E.source(buf, { loop: true, loopStart: ls, loopEnd: le, rate: this.rateB });
    this.pa = E.pan(-this.width); this.pb = E.pan(this.width);
    this.g = E.gain(0);
    this.a.connect(this.pa).connect(this.g); this.b.connect(this.pb).connect(this.g);
    let tail = this.g;
    if (this.hp) { this.hpf = E.filter('highpass', 20, 0.7); tail.connect(this.hpf); tail = this.hpf; }
    if (this.lp) { this.lpf = E.filter('lowpass', 22000, 0.5); tail.connect(this.lpf); tail = this.lpf; }
    tail.connect(this.bus);
    E.start(this.a, 0, ls);
    E.start(this.b, 0, ls + (le - ls) / 2);
    this.sg = E.slew(this.g.gain, this.tau * 1.4, 1e-5);
    this.spa = E.slew(this.pa.pan, 0.2, 1e-3); this.spb = E.slew(this.pb.pan, 0.2, 1e-3);
    this.sra = E.slew(this.a.playbackRate, 0.3, 1e-4); this.srb = E.slew(this.b.playbackRate, 0.3, 1e-4);
    if (this.hpf) this.shp = E.slew(this.hpf.frequency, 0.4, 0.5);
    if (this.lpf) this.slp = E.slew(this.lpf.frequency, 0.12, 5);
    this.running = true; this.buf = buf;
    return true;
  }
  stop() {
    if (!this.running) return;
    const { E, bank } = this.c;
    E.kill(this.a, this.b);
    E.free(this.pa, this.pb, this.g, this.hpf, this.lpf);
    this.a = this.b = this.pa = this.pb = this.g = this.hpf = this.lpf = null;
    this.running = false; this.quietSince = -1; this.buf = null;
    bank.drop(this.id);
  }
  /** target: gain at the bed's own node; eff: audible level after the bus (decides starting and stopping). */
  drive(now, target, eff) {
    this.target = target; this.eff = eff;
    const { bank } = this.c;
    if (!this.running) {
      if (eff > START_EPS && bank.has(this.id) && !this.c.silent) this.start();
      if (!this.running) return false;
      this.sg.jump(0);
    }
    this.sg.to(target);
    if (eff < STOP_EPS) {
      if (!bank.wanted[this.id]) { this.stop(); return false; }
      if (this.quietSince < 0) this.quietSince = now; else if (now - this.quietSince > QUIET_S) { this.stop(); return false; }
    } else this.quietSince = -1;
    return true;
  }
  rate(r) { this.sra.to(r); this.srb.to(r * this.rateB); }
  pans(a, b) { this.spa.to(a); this.spb.to(b); }
  hpHz(f) { this.shp?.to(f); }
  lpHz(f) { this.slp?.to(f); }
}

export function createBeds({ E, bank, trains, tap = false }) {
  const C = { E, bank, silent: false };
  const rand = mulberry32(0x19DEC26);
  const wanted = Object.create(null);
  const A = { s1: 0, s2: 0, s3: 0, s3Db: 0, s3HpHz: 80 };
  const SG = { lpHz: 20000, gain: 1 };
  const EP = { weight: 0, rate: 1, lpHz: 2400, levelDb: 0, hushDb: 0 };
  const RV = { gain: 0, lpHz: 20000, lean: 0 };
  const RIV = { w: 0, h: 0, over: false, hw: 0, sub: 0, sinAz: 0 };   // river()'s input, rewritten in place each tick
  const PN = { a: 0, b: 0 };
  const RU = { rate: 0.5, gapMul: 1, levelDb: 0, gap: 12 };
  const rules = [];

  // ── buses ──
  const surface = E.gain(1), surfaceLP = E.filter('lowpass', 22000, 0.5), surfaceVol = E.gain(1), surfaceBump = E.gain(1);
  const earth = E.gain(1), events = E.gain(1), reverbIn = E.gain(0), modes = E.gain(1);
  const bedsDuck = E.gain(1), mixDuck = E.gain(1);
  surface.connect(surfaceLP).connect(surfaceVol).connect(surfaceBump).connect(bedsDuck);
  earth.connect(bedsDuck);
  bedsDuck.connect(mixDuck); events.connect(mixDuck); modes.connect(mixDuck);
  mixDuck.connect(E.mix);
  const buses = { surfaceLP, surfaceVol, surface, earth, events, reverbIn, modes, mixDuck, bedsDuck, mix: E.mix };
  const sLP = E.slew(surfaceLP.frequency, 0.12, 5), sVol = E.slew(surfaceVol.gain, 0.25, 1e-4), sDuck = E.slew(bedsDuck.gain, 0.3, 1e-3);
  const sRev = E.slew(reverbIn.gain, 0.17, 1e-3);

  const mk = (id, o) => new Bed(C, id, o);
  const s1 = mk('s1-street', { bus: surface, lp: true });
  const s2 = mk('s2-rooftop', { bus: surface });
  const s3 = mk('s3-highair', { bus: surface, hp: true });
  const w1 = mk('w1-river', { bus: surface, lp: true });
  const u1 = mk('u1-earth', { bus: earth, lp: true });
  const u2 = mk('u2-tunnel', { bus: earth, lp: true, noise: false, tau: U2_TAU });
  const u3 = mk('u3-chalk', { bus: earth, tau: 0.5 });
  const w2 = mk('w2-underwater', { bus: earth });
  const beds = [s1, s2, s3, w1, u1, u2, u3, w2];
  // U1's 15% send into the reverb: a gain tapped off the bed's bus would also carry U2/U3, so U1 gets its own send node.
  let u1Send = null, u1SendSlew = null;

  // ── reverb lifecycle ──
  const gate = new ReverbGate();
  let rev = null;
  const nodesBeforeReverb = () => E.nodeCount;
  function ensureReverb(c, t) {
    if (gate.build && !rev) {
      rev = buildChalkReverb(E, rt60For(c));
      reverbIn.connect(rev.input); rev.output.connect(mixDuck);
      C.reverbBuilds = (C.reverbBuilds || 0) + 1;
    } else if (!gate.build && rev) {
      try { reverbIn.disconnect(rev.input); } catch (_) { /* noop */ }
      rev.dispose(); rev = null;
      C.reverbTeardowns = (C.reverbTeardowns || 0) + 1;
    }
    if (rev) rev.setRt60(rt60For(c), E);
  }

  // ── one-shots ──
  let live = 0;
  const shotLog = new EventRing(64);   // the last 64 one-shots: {t, id}
  const sounding = new Set();   // one-shot sources still sounding: a mute takes them down with everything else
  function oneShot(id, { gain = 1, rate = 1, pan = 0, seg = -1, bus = events, wet = 0, dry = 1 } = {}) {
    if (!E.eventsOpen()) return false;   // the event gate (acceptance Q2): crossings and spots alike wait out the first 3 s after Unmute
    const buf = bank.acquire(id);
    if (!buf) return false;
    const meta = bank.meta(id) || {};
    let off = 0, dur = buf.duration;
    if (meta.segments && seg >= 0 && meta.segments[seg]) { off = meta.segments[seg][0]; dur = meta.segments[seg][1]; }
    dur = Math.min(dur, buf.duration - off);
    const s = E.source(buf, { rate });
    const g = E.gain(0), p = E.pan(pan);
    s.connect(g).connect(p);
    const t = E.ctx.currentTime, len = dur / rate;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.setValueAtTime(gain, Math.max(t + 0.004, t + len - 0.012));
    g.gain.linearRampToValueAtTime(0, t + len);
    // the envelope carries `gain` once; the two sends are then exactly gain x dry (to the bus) and gain x wet (to the reverb)
    let d = null, w = null;
    if (dry !== 1) { d = E.gain(dry); p.connect(d); d.connect(bus); } else p.connect(bus);
    if (wet > 0 && rev) { w = E.gain(wet); p.connect(w); w.connect(reverbIn); }
    E.start(s, 0, off, dur);
    live++; C.shots = (C.shots || 0) + 1; shotLog.push(t, id);
    s._ugShot = { id, g, p, d, w };
    sounding.add(s);
    s.onended = () => { sounding.delete(s); s._ugShot = null; E.free(s, g, p, d, w); bank.drop(id); live--; };
    return true;
  }
  function duck(db, holdS, recoverS) {
    const g = mixDuck.gain, t = E.ctx.currentTime, lo = dbToLin(-db);
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(lo, t + 0.01);
    g.setValueAtTime(lo, t + holdS);
    g.linearRampToValueAtTime(1, t + holdS + recoverS);
  }
  function bump(db, holdS) {
    const g = surfaceBump.gain, t = E.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(dbToLin(db), t);
    g.linearRampToValueAtTime(1, t + holdS);
  }

  // ── crossing ──
  const xing = new CrossingTrigger();
  C.xlog = xing.log;
  function fireCrossing(bits, S, now) {
    const vdb = speedDb(S.vy), g = dbToLin(vdb);
    if (bits & 1) { oneShot('x1-down', { gain: g, rate: 1 }); duck(5, 0.12, 0.4); }
    if (bits & 2) { oneShot('x2-up', { gain: g, rate: 1 }); bump(2, 1.5); }
    if (bits & 4) { oneShot('x3-chalk', { gain: 1, wet: 0.7, dry: 0.3 }); duck(5, 0.12, 0.4); }
  }

  // ── scheduled events ──
  let nextCar = -1, nextBird = -1, nextDrip = -1, nextRumble = -1, rumbling = false, rumbleVoice = null;
  function schedule(S, now) {
    const afterFirst = now > E.unmuteAt + FIRST_EVENT_S;
    const above = S.d <= 0 && S.h < 25 && S.sub <= 0 && !(S.inWater && S.hw < 1);
    if (above) {
      if (nextCar < 0) nextCar = Math.max(now, E.unmuteAt + FIRST_EVENT_S) + carGap(rand(), isNight(S.hour));
      if (nextBird < 0) nextBird = Math.max(now, E.unmuteAt + FIRST_EVENT_S) + birdGap(rand(), S.greenery > 0);
      if (afterFirst && now >= nextCar) {
        oneShot('spot-car', { gain: A.s1, rate: 0.9 + rand() * 0.2, pan: (rand() * 2 - 1) * 0.7, bus: surface });
        nextCar = now + carGap(rand(), isNight(S.hour));
      }
      if (afterFirst && now >= nextBird) {
        if (birdsAllowed(S.hour)) {
          const meta = bank.meta('spot-birds'), n = meta?.segments?.length || 0;
          oneShot('spot-birds', { gain: A.s1, rate: 0.9 + rand() * 0.2, pan: (rand() * 2 - 1) * 0.7, seg: n ? Math.floor(rand() * n) : -1, bus: surface });
        }
        nextBird = now + birdGap(rand(), S.greenery > 0);
      }
    }
    if (S.c > 3 && afterFirst) {
      if (nextDrip < 0) nextDrip = now + dripGap(rand());
      if (now >= nextDrip) {
        const meta = bank.meta('u5-drips'), n = meta?.segments?.length || 0;
        const lv = dripLevel(S.c);
        if (lv > 0.01) oneShot('u5-drips', { gain: lv, pan: (rand() * 2 - 1) * 0.6, seg: n ? Math.floor(rand() * n) : -1, wet: 0.8, dry: 0.2 });
        nextDrip = now + dripGap(rand());
      }
    } else nextDrip = -1;
    if (S.c > 0 && rev && gate.open) {
      if (nextRumble < 0) nextRumble = E.unmuteAt + FIRST_RUMBLE_S > now ? E.unmuteAt + FIRST_RUMBLE_S : now + 3;
      if (!rumbling && now >= nextRumble && (now < E.unmuteAt + FIRST_EVENT_S + 1 || afterFirst)) {
        if (trains.chalkVoiceAgeS(now) >= 8) rumble(S, now);
        else nextRumble = now + 2;
      }
    } else nextRumble = -1;
  }
  function rumble(S, now) {
    const buf = bank.acquire('t1-tunnel-roll');
    if (!buf) { nextRumble = now + 0.4; return; }
    rumbleParams(S.c, rand(), RU);
    const hold = 3 + rand() * 3, swell = 2.5, out = 4, dur = swell + hold + out;
    const meta = bank.meta('t1-tunnel-roll') || {};
    const ls = meta.loop ? meta.loop[0] : 0, le = meta.loop ? Math.min(meta.loop[1], buf.duration) : buf.duration;
    const s = E.source(buf, { loop: true, loopStart: ls, loopEnd: le, rate: RU.rate });
    const lp = E.filter('lowpass', 450, 0.7), g = E.gain(0), p = E.pan(0), dryG = E.gain(0.12), wetG = E.gain(RUMBLE_SEND);
    const lvl = dbToLin(RU.levelDb);
    s.connect(lp).connect(g).connect(p);
    p.connect(dryG).connect(events); p.connect(wetG).connect(reverbIn);
    const t = E.ctx.currentTime, side = rand() < 0.5 ? -1 : 1;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lvl, t + swell);
    g.gain.setValueAtTime(lvl, t + swell + hold); g.gain.linearRampToValueAtTime(0, t + dur);
    p.pan.setValueAtTime(-0.4 * side, t); p.pan.linearRampToValueAtTime(0.4 * side, t + dur);
    E.start(s, 0, ls + rand() * (le - ls)); E.stop(s, t + dur + 0.05);
    rumbling = true; C.rumbles = (C.rumbles || 0) + 1;
    rumbleVoice = { s, lp, g, p, dryG, wetG };
    s.onended = () => { rumbleVoice = null; E.free(s, lp, g, p, dryG, wetG); bank.drop('t1-tunnel-roll'); rumbling = false; };
    nextRumble = now + dur + RU.gap;
  }

  // ── the per-frame update ──
  let acc = 0, lastTick = 0;
  const T = { s1: 0, s2: 0, s3: 0, w1: 0, u1: 0, u2: 0, u3: 0, w2: 0, surfaceLpHz: 20000, surfaceGain: 1, earthRate: 1, earthLpHz: 2400,
    hushDb: 0, earthSend: 0, revOpen: 0, bedsDuckDb: 0, riverLean: 0, s3Db: 0, nightDb: 0 };
  C.targets = T;
  function update(S, dt) {
    if (!E.active()) return;
    const now = E.ctx.currentTime;
    if (S.tele) { E.boost(0.6); }
    // crossings every frame
    const bits = xing.step(S.h > 0 ? S.h : -S.d, S.c, now, S.tele);
    if (bits) fireCrossing(bits, S, now);
    acc += dt;
    if (acc < TICK_S && !S.tele) return;
    acc = 0;
    // residency: what should be decoded now
    residency(S, wanted);
    for (let i = 0; i < rules.length; i++) rules[i](S, wanted);
    bank.sync(wanted);
    // layers
    altitudeWeights(S.h, A);
    surfaceGroup(S.d, S.sub, SG);
    const night = isNight(S.hour), park = S.greenery > 0 && S.h < 30;
    const nightDb = night ? NIGHT_DB : 0;
    const surfaceVolTarget = SG.gain;
    sLP.to(SG.lpHz); sVol.to(surfaceVolTarget);
    T.surfaceLpHz = SG.lpHz; T.surfaceGain = SG.gain;
    // S1, S2, S3
    const dbS1 = nightDb + (park ? PARK_DB : 0);
    T.s1 = A.s1 * dbToLin(dbS1); T.s2 = A.s2; T.s3 = A.s3 * dbToLin(A.s3Db); T.s3Db = A.s3Db; T.nightDb = nightDb;
    if (s1.drive(now, T.s1, T.s1 * SG.gain)) s1.lpHz(night ? NIGHT_LP_HZ : 22000);
    s2.drive(now, T.s2, T.s2 * SG.gain);
    if (s3.drive(now, T.s3, T.s3 * SG.gain)) s3.hpHz(A.s3HpHz);
    // W1: the river voice
    RIV.w = S.w; RIV.h = S.h; RIV.over = S.inWater; RIV.hw = S.hw; RIV.sub = S.sub; RIV.sinAz = S.riverSin;
    river(RIV, RV);
    T.w1 = S.d > 0 ? 0 : RV.gain; T.riverLean = RV.lean;
    if (w1.drive(now, T.w1, T.w1 * SG.gain)) { leanPans(RV.lean, 0.6, PN); w1.pans(PN.a, PN.b); w1.lpHz(RV.lpHz); }
    // W2: underwater
    T.w2 = eqIn(S.sub);
    w2.drive(now, T.w2, T.w2);
    // U2: tunnel and station air; replaces U1
    const ped = S.pedPhase > 0;
    const swellK = ped ? clamp(1 - trains.tunnelApproachInS() / 6, 0, 1) : 0;
    T.u2 = ped ? dbToLin((S.pedPhase === 2 ? 0 : BORE_DB) + SWELL_DB * swellK + trains.tunnelSuctionDb()) : 0;
    if (u2.drive(now, T.u2, T.u2)) u2.lpHz((S.pedPhase === 2 ? STATION_LP : BORE_LP) * Math.pow(SWELL_LP / (S.pedPhase === 2 ? STATION_LP : BORE_LP), swellK));
    // U1: the earth bed
    earthParams(S.d, S.D, EP);
    T.u1 = ped || S.d <= 0 ? 0 : EP.weight * chalkOutOfEarth(S.c) * dbToLin(EP.levelDb);
    T.earthRate = EP.rate; T.earthLpHz = EP.lpHz; T.hushDb = EP.hushDb;
    if (u1.drive(now, T.u1, T.u1)) { u1.rate(EP.rate); u1.lpHz(EP.lpHz); }
    // U3: chalk air
    T.u3 = chalkIn(S.c);
    u3.drive(now, T.u3, T.u3);
    // reverb
    gate.step(S.c, now);
    ensureReverb(S.c, now);
    T.revOpen = gate.open && rev ? 1 : 0;
    sRev.to(T.revOpen);
    T.earthSend = ped ? 0 : earthReverbSend(S.c) * (u1.running ? 1 : 0);
    if (rev && u1.running) {
      if (!u1Send) { u1Send = E.gain(0); u1.lpf.connect(u1Send); u1Send.connect(reverbIn); u1SendSlew = E.slew(u1Send.gain, 0.17, 1e-3); }
      u1SendSlew.to(T.earthSend);
    }
    if (u1Send && (!rev || !u1.running)) { E.free(u1Send); u1Send = null; u1SendSlew = null; }
    // beds duck under trains (design s9): control value, not analysis
    const pl = trains.predictedLevelDb();
    T.bedsDuckDb = Math.min(0, (pl > -18 ? -Math.min(4, (pl + 18) * 0.5 + 1) : 0) + trains.bedDuckDb());
    sDuck.to(dbToLin(T.bedsDuckDb));
    schedule(S, now);
    lastTick = now;
  }

  /** Take down what is sounding outside the beds: the rumble's looping source and any one-shot still ringing. Their end handlers never run. */
  function stopEvents() {
    if (rumbleVoice) {
      const v = rumbleVoice; rumbleVoice = null; v.s.onended = null;
      E.kill(v.s); E.free(v.lp, v.g, v.p, v.dryG, v.wetG); bank.drop('t1-tunnel-roll'); rumbling = false;
    }
    for (const s of sounding) {
      const o = s._ugShot; s.onended = null; s._ugShot = null;
      E.kill(s); E.free(o.g, o.p, o.d, o.w); bank.drop(o.id); live--;
    }
    sounding.clear();
  }
  function stopAll() {
    stopEvents();
    for (const b of beds) b.stop();
    if (u1Send) { E.free(u1Send); u1Send = null; u1SendSlew = null; }
    if (rev) { try { reverbIn.disconnect(rev.input); } catch (_) { /* noop */ } rev.dispose(); rev = null; }
    gate.build = false; gate.open = false; gate.wasInChalk = false; gate.suppressed = false;
    nextCar = nextBird = nextDrip = nextRumble = -1;
    xing.prevS = NaN; xing.prevC = NaN;
    C.silent = false;
  }
  /** The mix duck and bumps back to rest (after a mute). */
  function onAudible() { nextCar = nextBird = nextDrip = nextRumble = -1; xing.prevS = NaN; xing.prevC = NaN; acc = 1; }

  /** Σ (gain × bus × file level)² over the running beds, in dB: moves smoothly under an equal-power crossfade. */
  function bedPowerDb() {
    let p = 0;
    for (const b of beds) {
      if (!b.running) continue;
      const lvl = Math.pow(10, (bank.meta(b.id)?.levelDb ?? -36) / 20);
      const bus = b.bus === surface ? surfaceVol.gain.value * surfaceBump.gain.value : 1;
      p += (b.g.gain.value * bus * lvl) ** 2;
    }
    return 10 * Math.log10(Math.max(p, 1e-12));
  }
  return {
    buses, update, stopAll, onAudible, trains, oneShot,
    addResidencyRule(fn) { rules.push(fn); },
    get wanted() { return wanted; },
    debug() {
      return {
        targets: { ...T }, rev: !!rev, gate: { build: gate.build, open: gate.open, wasInChalk: gate.wasInChalk, suppressed: gate.suppressed },
        reverbBuilds: C.reverbBuilds || 0, reverbTeardowns: C.reverbTeardowns || 0, rumbles: C.rumbles || 0,
        running: beds.filter(b => b.running).map(b => b.id), live, shots: C.shots || 0, shotLog: shotLog.last(40), xlog: xing.log.last(40),
        // the modelled output power of the beds from the live gain nodes (dB), for the crossfade smoothness test
        bedPowerDb: bedPowerDb(),
        values: {
          s1: s1.running ? s1.g.gain.value : 0, u1: u1.running ? u1.g.gain.value : 0, u1Rate: u1.running ? u1.a.playbackRate.value : 0,
          u1Lp: u1.running ? u1.lpf.frequency.value : 0, surfaceLp: surfaceLP.frequency.value, surfaceVol: surfaceVol.gain.value,
        },
        reverbNodes: REVERB_NODE_COUNT,
      };
    },
  };
}
