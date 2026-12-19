// mode-sfx.js: non-spatial sound for the conveyance modes (sprint 23Sep26w, D-037, lane A1; recorded voices sprint 19Dec26s, Lane F).
// Jordan: "not spatial at all, they sound the same wherever you are". Footsteps, the board, the bodies (Drone, Balloon burner,
// jetpack) and the water events are recordings from the audio bank (design s6 to s8), routed into the modes bus of the beds
// (audio.js getMasterBus), which sits before the master gain, so mute, volume and tab visibility are respected with no extra
// plumbing. The tunnel train is the recorded voices of src/audio/trains.js (Lane T); this file only feeds them the pass. There is
// no synthesised noise here any more (19Dec26s).
//
// ─── API (modes drive it from physics state; unchanged) ─────────────────────
//
//   const sfx = createModeSfx({ getMasterBus });   // () => { ctx, input, E, bank, state } | null
//
//   Continuous voices: call every frame with the current state; they glide.
//     sfx.footsteps(speedMps)       ground speed in m/s; 0 stops. Steps by surface class, never airborne, swimming or on the board
//     sfx.jetpack(thrust)           0..1: the burner recording re-pitched 1.5 to 1.9, high-passed at 300 Hz, plus a 42 Hz tone
//     sfx.droneWhine(speedMps)      the quadcopter hover loop; rate 0.85 to 1.30 with speed
//     sfx.burner(on)                balloon burner: attack, looped sustain, 0.25 s release; boolean (or 0..1)
//     sfx.tunnelTrain(rush, rumble) a train passing through the Pedestrian walker in a tube bore
//                                   (s30:P, D-041 item 3): 0..1 air rush and 0..1 rumble
//   One-shots: call on the event.
//     sfx.splash(intensity = 1)     entering water (recorded; underwater it is swallowed)
//     sfx.strokes(intensity = 1)    one swim stroke (3 recorded variants; underwater: rate 0.7 through 500 Hz)
//   Added by Lane F (audio:F), all optional for a caller:
//     sfx.body(b)                   once per frame from the Pedestrian: { x, y, z (canonical feet), state ('ground'|'air'|'swim'),
//                                   board, speed, push, pushPhase, phase (audioPhase) }: the underfoot class, the board's events
//     sfx.land(fallSpeed)           a landing: two hard steps on foot, a deck slap on the board
//     sfx.climb()                   out of the water at a bank
//   Housekeeping:
//     sfx.silence()                 fade every continuous voice out (the registry calls it on mode switch)
//     sfx.ready                     true once the audio graph exists (first user gesture)
//
// Calls before audio has started (no user gesture yet) are cheap no-ops, so a
// mode never needs to check. Nothing allocates per frame once the graph is
// built; one-shots allocate a few short-lived nodes, which is the WebAudio
// norm.

import { feedTunnelPass } from '../audio/train-feed.js';
import { surface } from '../audio/surface.js';
import { FOOT } from '../audio/foot.js';
import { LoopVoice, playShot, stopShots } from '../audio/voices.js';
import { mulberry32 } from '../audio/curves.js';
import {
  STEP, CLASS_LAW, BOARD, dbToLin, clamp, stepInterval, stepParams, pickVariant,
  boardRate, boardDb, boardLpHz, boardTicks, boardLandGain,
  droneRate, droneGain, DRONE_SECOND_READ, jetRate, jetGain, jetSubGain, JET_HP_HZ,
} from '../audio/steps.js';

const GLIDE = 0.06;       // seconds, setTargetAtTime constant for continuous voices
const BURNER_GAIN = 0.79; // the burner at -20 dBFS RMS: its file is mastered to the jetpack's -18 (design s9)
const PUSH_ON = 0.02;
const SUB_QUIET_S = 0.6;  // the jetpack's tone is taken down this long after the thrust reaches zero

export function createModeSfx({ getMasterBus = () => null } = {}) {
  let g = null; // built graph
  const rand = mulberry32(0xF007);

  function build() {
    if (g) return g;
    const bus = getMasterBus();
    if (!bus?.ctx || !bus?.input) return null;
    const ctx = bus.ctx;
    // Jetpack's one generated sound (design s8): a 42 Hz tone 12 dB under the re-pitched burner recording. It is made when the
    // jetpack first sounds and taken down (stopped, disconnected) once the jetpack has been quiet for SUB_QUIET_S or the voices stop.

    // ── s30:P ── The synthesised tunnel-train voice (band-passed white noise) was removed on 19Dec26s: the recorded train
    // voices in src/audio/trains.js own every pass, and with no recording a pass is silent (asset contract: a missing id is silent).
    // ── /s30:P ──

    // ── audio:F ── the recorded voices (they need the engine's node helpers and the bank; a bare test bus has neither: then they are silent)
    const E = bus.E || null, bank = bus.bank || null;
    const kit = E && bank ? { E, bank, out: bus.input, shots: 0 } : null;
    const V = kit ? {
      drone: new LoopVoice(kit, 'drone', { width: BOARD.width, rateB: DRONE_SECOND_READ, tau: 0.1 }),
      burner: new LoopVoice(kit, 'burner', { width: BOARD.width, attack: true, secondFadeS: 0.3, tau: 0.08 }),
      jet: new LoopVoice(kit, 'burner', { width: BOARD.width, attack: true, secondFadeS: 0.3, hp: true, hpHz: JET_HP_HZ, tau: 0.06 }),
      roll: new LoopVoice(kit, 'board-roll', { width: BOARD.width, lp: true, tau: 0.12 }),
    } : null;

    g = { ctx, bus, sub: null, kit, V,
      // control values (what levels() reports); the 30 Hz tick drives the voices from these
      ctl: { jet: 0, drone: -1, burner: 0 },
      nextStep: 0, stepFoot: 0, last1: -1, last2: -1, lastSet: '', lastStroke1: -1, lastStroke2: -1, lastPush1: -1, lastLand1: -1,
      bodyT: 0, travel: 0, prevPush: 0, prevPhase: 0, prevState: 'ground', prevBoard: false, firstBody: true,
      sp: { set: '', variant: 0, rate: 1, gain: 1, pan: 0, lpHz: 0 },
      log: [], logAt: 0, counts: { steps: 0, push: 0, land: 0, pop: 0, tick: 0, splash: 0, stroke: 0, climb: 0 },
    };
    FOOT.tick = tick;
    FOOT.stop = stopVoices;
    return g;
  }

  const glide = (param, v, graph) => param.setTargetAtTime(v, graph.ctx.currentTime, GLIDE);

  // ── audio:F ── recorded voices ───────────────────────────────────────────
  const LOG_N = 96;
  /** Dev test log of the last LOG_N events (preallocated ring: nothing is allocated per event after the first fill). */
  function note(graph, kind, set, variant, rate, gain, pan, cls, delayS = 0) {
    let e = graph.log[graph.logAt % LOG_N];
    if (!e) { e = graph.log[graph.logAt % LOG_N] = { n: 0, t: 0, kind: '', set: '', variant: 0, rate: 0, gain: 0, pan: 0, cls: '' }; }
    e.n = graph.logAt; e.t = graph.ctx.currentTime + delayS; e.kind = kind; e.set = set; e.variant = variant; e.rate = rate; e.gain = gain; e.pan = pan; e.cls = cls;
    graph.logAt++;
    graph.counts[kind] = (graph.counts[kind] || 0) + 1;
  }
  const nSeg = (graph, id) => graph.kit?.bank.meta(id)?.segments?.length || 0;

  /** The 30 Hz tick (from the beds' residency pass): drives every continuous voice from its control value, and stops the quiet ones. */
  function tick(S) {
    const graph = g;
    if (!graph?.V) return;
    const now = graph.ctx.currentTime, V = graph.V, c = graph.ctl;
    V.drone.drive(now, c.drone >= 0 ? droneGain(c.drone) : 0, droneRate(Math.max(0, c.drone)));
    V.burner.drive(now, BURNER_GAIN * c.burner);
    V.jet.drive(now, c.jet > 0 ? jetGain(c.jet) : 0, jetRate(c.jet), 0, JET_HP_HZ);
    if (c.jet > 0) {
      const sub = graph.sub || startSub(graph);
      if (sub) { sub.quietAt = -1; sub.gain.gain.setTargetAtTime(jetSubGain(c.jet), now, GLIDE); }
    } else if (graph.sub) {
      graph.sub.gain.gain.setTargetAtTime(0, now, GLIDE);
      if (graph.sub.quietAt < 0) graph.sub.quietAt = now; else if (now - graph.sub.quietAt > SUB_QUIET_S) stopSub(graph);
    }
    // the board's roll: on the board and on the ground only
    const v = FOOT.speed;
    if (FOOT.board && FOOT.state === 'ground') V.roll.drive(now, dbToLin(boardDb(FOOT.cls, v)), boardRate(FOOT.cls, v), boardLpHz(FOOT.cls));
    else V.roll.drive(now, 0, 1);
  }
  /** The 42 Hz tone: oscillator -> low-pass -> gain -> the modes bus. One set of nodes while the jetpack sounds, none otherwise. */
  function startSub(graph) {
    const E = graph.kit?.E;
    if (!E) return null;
    const osc = E.osc('sawtooth', 42), lp = E.filter('lowpass', 140, 0.5), gain = E.gain(0);
    osc.connect(lp).connect(gain).connect(graph.bus.input);
    E.start(osc);
    return (graph.sub = { osc, lp, gain, quietAt: -1 });
  }
  function stopSub(graph) {
    const sub = graph.sub;
    if (!sub) return;
    graph.sub = null;
    graph.kit.E.kill(sub.osc);
    graph.kit.E.free(sub.lp, sub.gain);
  }
  function stopVoices() {
    if (!g?.V) return;
    for (const k of Object.keys(g.V)) g.V[k].stop();
    g.ctl.jet = 0; g.ctl.drone = -1; g.ctl.burner = 0;
    stopSub(g);
    stopShots(g.kit);
  }

  function oneStep(graph, cls, v, delayS = 0, gainMul = 1, rateMul = 1, forceSet = null) {
    const kit = graph.kit;
    if (!kit) return;
    const law = forceSet ? { set: forceSet } : CLASS_LAW[cls] || CLASS_LAW.unknown;
    const n = nSeg(graph, law.set);
    const sp = graph.sp;
    if (graph.lastSet !== law.set) { graph.last1 = graph.last2 = -1; graph.lastSet = law.set; }
    stepParams(forceSet ? 'unknown' : cls, v, n, graph.last1, graph.last2, graph.stepFoot, rand(), rand(), rand(), sp);
    if (forceSet) { sp.set = forceSet; sp.lpHz = 0; }
    graph.last2 = graph.last1; graph.last1 = sp.variant;
    const ok = playShot(kit, sp.set, { seg: n ? sp.variant : -1, gain: sp.gain * gainMul, rate: sp.rate * rateMul, pan: sp.pan, lpHz: sp.lpHz, delayS });
    if (ok) note(graph, 'steps', sp.set, sp.variant, sp.rate * rateMul, sp.gain * gainMul, sp.pan, cls, delayS);
  }
  /** The engine is sounding (not muted, hidden or still unlocking): the same test updateAudio makes before it does any work. A bare test bus has no engine and counts as live. */
  const live = (graph) => { const E = graph.bus.E; return !E || E.active(); };
  const underwater = () => { const st = getMasterBus()?.state; return !!st && st.sub > 0.5; };

  return {
    get ready() { return !!(g || build()); },

    footsteps(speedMps) {
      const graph = build();
      if (!graph) return;
      if (!live(graph)) { graph.nextStep = 0; return; }
      const v = Math.max(0, Number(speedMps) || 0);
      const now = graph.ctx.currentTime;
      // never rolling on the board, airborne or swimming (acceptance F2); standing still resets the cadence
      if (v < STEP.minMps || FOOT.board || FOOT.state !== 'ground') { graph.nextStep = 0; return; }
      if (graph.nextStep === 0) graph.nextStep = now + 0.08;
      if (now < graph.nextStep) return;
      graph.nextStep = now + stepInterval(v, rand());
      graph.stepFoot ^= 1;
      oneStep(graph, FOOT.cls, v);
    },

    /** Once per frame from the Pedestrian: the underfoot class (cached), and the board's events (push, take-off). */
    body(b) {
      const graph = build();
      if (!graph) return;
      if (!live(graph)) { graph.firstBody = true; graph.travel = 0; graph.nextStep = 0; return; }   // muted, hidden or not yet on: no probe, and the next frame starts clean
      const now = graph.ctx.currentTime;
      const dt = graph.firstBody ? 0 : Math.min(0.25, Math.max(0, now - graph.bodyT));
      graph.bodyT = now;
      FOOT.active = true; FOOT.state = b.state; FOOT.board = !!b.board; FOOT.phase = b.phase | 0; FOOT.speed = b.speed || 0;
      FOOT.cls = surface.update(now, b.x, b.y, b.z, b.state, FOOT.phase);
      if (graph.firstBody) { graph.firstBody = false; graph.prevPush = b.push || 0; graph.prevPhase = b.pushPhase || 0; graph.prevState = b.state; graph.prevBoard = FOOT.board; }
      if (FOOT.board) {
        const push = b.push || 0, ph = b.pushPhase || 0;
        // a push: the kick begins (push rises from rest), and again each time the stroke repeats
        if ((graph.prevPush < PUSH_ON && push >= PUSH_ON) || (graph.prevPhase > 0.7 && ph < 0.3 && push > 0.5 && graph.prevPush > 0.5)) {
          const n = nSeg(graph, 'board-push'), k = pickVariant(n || 1, graph.lastPush1, -1, rand());
          graph.lastPush1 = k;
          if (graph.kit && playShot(graph.kit, 'board-push', { seg: n ? k : -1, gain: dbToLin((rand() * 2 - 1) * 1.5), rate: 1 + (rand() * 2 - 1) * 0.05 })) note(graph, 'push', 'board-push', k, 1, 1, 0, FOOT.cls);
        }
        // the take-off pop
        if (graph.prevBoard && graph.prevState === 'ground' && b.state === 'air' && graph.kit
          && playShot(graph.kit, 'board-pop', { gain: 1, rate: 1 + (rand() * 2 - 1) * 0.04 })) note(graph, 'pop', 'board-pop', 0, 1, 1, 0, FOOT.cls);
        // the crack tick, doubled 60 ms apart, every 2.4 m on pavement and bridge deck
        if (b.state === 'ground' && boardTicks(FOOT.cls)) {
          graph.travel += FOOT.speed * dt;
          if (graph.travel >= BOARD.tickEveryM) {
            graph.travel -= BOARD.tickEveryM;
            if (graph.kit && playShot(graph.kit, 'board-tick', { gain: 1, delayS: 0 })) {
              playShot(graph.kit, 'board-tick', { gain: 0.8, delayS: BOARD.tickGapS });
              note(graph, 'tick', 'board-tick', 0, 1, 1, 0, FOOT.cls);
            }
          }
        } else graph.travel = 0;
      } else graph.travel = 0;
      graph.prevPush = b.push || 0; graph.prevPhase = b.pushPhase || 0; graph.prevState = b.state; graph.prevBoard = FOOT.board;
    },

    /** A landing: two hard steps 30 ms apart at rate 0.8 and +5 dB on foot; a deck slap on the board. */
    land(fallSpeed = 4) {
      const graph = build();
      if (!graph?.kit) return;
      const v = Math.max(0, Number(fallSpeed) || 0);
      if (v < 1) return;
      graph.nextStep = 0; // the next step sounds at once
      if (FOOT.board) {
        const n = nSeg(graph, 'board-land'), k = pickVariant(n || 1, graph.lastLand1, -1, rand());
        graph.lastLand1 = k;
        if (playShot(graph.kit, 'board-land', { seg: n ? k : -1, gain: boardLandGain(v), rate: 1 + (rand() * 2 - 1) * 0.04 })) note(graph, 'land', 'board-land', k, 1, boardLandGain(v), 0, FOOT.cls);
        return;
      }
      if (FOOT.state === 'swim') return;
      const gm = dbToLin(STEP.landDb);
      oneStep(graph, 'pavement', STEP.walkMps, 0, gm, STEP.landRate / CLASS_LAW.unknown.rate, 'steps-hard');
      oneStep(graph, 'pavement', STEP.walkMps, STEP.landSpacingS, gm, STEP.landRate / CLASS_LAW.unknown.rate, 'steps-hard');
      graph.counts.land++;
    },

    jetpack(thrust) {
      const graph = build();
      if (!graph) return;
      graph.ctl.jet = clamp(Number(thrust) || 0, 0, 1);
    },

    droneWhine(speedMps) {
      const graph = build();
      if (!graph) return;
      graph.ctl.drone = Math.max(0, Number(speedMps) || 0);
    },

    burner(on) {
      const graph = build();
      if (!graph) return;
      graph.ctl.burner = on === true ? 1 : clamp(Number(on) || 0, 0, 1);
    },

    // ── s30:P ──
    tunnelTrain(rush = 0, rumble = 0) {
      // Lane T (19Dec26s): the recorded train voices (src/audio/trains.js) own the pass. The Pedestrian's rush and rumble go to
      // them as one more signal. There is no synthesised fallback: with no recordings live, the pass is silent rather than white noise (19Dec26s).
      feedTunnelPass(rush, rumble);
    },
    // ── /s30:P ──

    splash(intensity = 1) {
      const graph = build();
      if (!graph?.kit) return;
      const k = Math.min(1.5, Math.max(0.1, Number(intensity) || 1));
      const uw = underwater();
      // level by intensity (the file's peak is -10 at intensity 1); under the surface the splash is swallowed: 500 Hz and -18 dB
      const gain = Math.min(1.5, Math.max(0.25, k)) * (uw ? dbToLin(-18) : 1), rate = 0.85 + rand() * 0.3;
      if (playShot(graph.kit, 'w-splash', { gain, rate, lpHz: uw ? 500 : 0 })) note(graph, 'splash', 'w-splash', 0, rate, gain, 0, uw ? 'under' : 'surface');
    },

    strokes(intensity = 1) {
      const graph = build();
      if (!graph?.kit) return;
      const k = Math.min(1.5, Math.max(0.1, Number(intensity) || 1));
      const n = nSeg(graph, 'w-strokes'), v = pickVariant(n || 1, graph.lastStroke1, graph.lastStroke2, rand());
      graph.lastStroke2 = graph.lastStroke1; graph.lastStroke1 = v;
      const uw = underwater();
      // heard from inside the water: the same files at rate 0.7 through 500 Hz (design s6)
      const rate = (uw ? 0.7 : 1) * (1 + (rand() * 2 - 1) * 0.05), gain = k * dbToLin((rand() * 2 - 1) * 1.5);
      if (playShot(graph.kit, 'w-strokes', { seg: n ? v : -1, gain, rate, lpHz: uw ? 500 : 0, pan: (rand() * 2 - 1) * 0.15 })) note(graph, 'stroke', 'w-strokes', v, rate, gain, 0, uw ? 'under' : 'surface');
    },

    climb() {
      const graph = build();
      if (!graph?.kit) return;
      if (playShot(graph.kit, 'w-climb', { gain: 1, rate: 0.95 + rand() * 0.1 })) note(graph, 'climb', 'w-climb', 0, 1, 1, 0, '');
    },

    silence() {
      if (!g) return;
      g.ctl.jet = 0; g.ctl.drone = -1; g.ctl.burner = 0;
      g.nextStep = 0; g.firstBody = true; g.travel = 0;
      FOOT.active = false; FOOT.board = false; FOOT.state = 'ground'; FOOT.speed = 0;
      surface.reset();
    },

    // Test hook: current continuous-voice control values (null when the graph is absent).
    levels() {
      if (!g) return null;
      const c = g.ctl;
      return { jetpack: jetGain(c.jet), drone: c.drone >= 0 ? droneGain(c.drone) : 0, burner: c.burner,
        trainRush: 0, trainRumble: 0 }; // s30:P: the synth train voice is gone; kept at 0 for the specs that assert it stays silent
    },

    // Dev test surface (audio:F): the underfoot probe, the voices and the step log.
    debug() {
      if (!g) return null;
      const log = [];
      const n = Math.min(g.logAt, LOG_N);
      for (let i = g.logAt - n; i < g.logAt; i++) log.push({ ...g.log[i % LOG_N] });
      const V = g.V;
      return {
        foot: { ...FOOT, tick: undefined, stop: undefined },
        surface: { cls: surface.cls, raw: surface.raw, support: surface.support, road: surface.road, water: surface.water, green: surface.green,
          phase: surface.phase, evals: surface.evals, lastMs: surface.lastMs, maxMs: surface.maxMs, commits: surface.latch.commits },
        voices: V ? Object.fromEntries(Object.keys(V).map((k) => [k, { running: V[k].running, starts: V[k].starts, target: V[k].target }])) : null,
        counts: { ...g.counts }, shots: g.kit?.shots || 0, log,
      };
    },
  };
}
