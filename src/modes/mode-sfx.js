// mode-sfx.js: non-spatial sound for the conveyance modes (sprint 23Sep26w, D-037, lane A1; recorded voices sprint 19Dec26s, Lane F).
// Jordan: "not spatial at all, they sound the same wherever you are". Footsteps, the board, the bodies (Drone, Balloon burner,
// jetpack) and the water events are recordings from the audio bank (design s6 to s8), routed into the modes bus of the beds
// (audio.js getMasterBus), which sits before the master gain, so mute, volume and tab visibility are respected with no extra
// plumbing. The tunnel train is still the old synth (Lane T replaces it) and keeps its own shared noise buffer.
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

import { surface } from '../audio/surface.js';
import { FOOT } from '../audio/foot.js';
import { LoopVoice, playShot } from '../audio/voices.js';
import { mulberry32 } from '../audio/curves.js';
import {
  STEP, CLASS_LAW, BOARD, dbToLin, clamp, stepInterval, stepParams, pickVariant,
  boardRate, boardDb, boardLpHz, boardTicks, boardLandGain,
  droneRate, droneGain, DRONE_SECOND_READ, jetRate, jetGain, jetSubGain, JET_HP_HZ,
} from '../audio/steps.js';

const GLIDE = 0.06;       // seconds, setTargetAtTime constant for continuous voices
const BUS_LEVEL = 0.4;    // the tunnel-train synth's level into the modes bus (turned down to the sound-design mix table, s9, 19Dec26s); recordings are mastered to level and go in at 1
const BURNER_GAIN = 0.79; // the burner at -20 dBFS RMS: its file is mastered to the jetpack's -18 (design s9)
const PUSH_ON = 0.02;

export function createModeSfx({ getMasterBus = () => null } = {}) {
  let g = null; // built graph
  const rand = mulberry32(0xF007);

  function build() {
    if (g) return g;
    const bus = getMasterBus();
    if (!bus?.ctx || !bus?.input) return null;
    const ctx = bus.ctx;
    const out = ctx.createGain();
    out.gain.value = BUS_LEVEL;
    out.connect(bus.input);

    // Two seconds of white noise shared by every voice.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    // Deterministic LCG: the texture is identical every session.
    let s = 0x9e3779b9;
    for (let i = 0; i < data.length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      data[i] = (s / 4294967296) * 2 - 1;
    }
    const loopNoise = (rate = 1) => {
      const src = ctx.createBufferSource();
      src.buffer = noise; src.loop = true; src.playbackRate.value = rate;
      src.start();
      return src;
    };

    // Jetpack's one generated sound (design s8): a 42 Hz tone 12 dB under the re-pitched burner recording. It enters the modes bus
    // directly (the recordings are mastered to level; BUS_LEVEL belongs to the tunnel-train synth below).
    const jetSub = ctx.createOscillator(); jetSub.type = 'sawtooth'; jetSub.frequency.value = 42;
    const jetSubLP = ctx.createBiquadFilter(); jetSubLP.type = 'lowpass'; jetSubLP.frequency.value = 140;
    const jetSubGain = ctx.createGain(); jetSubGain.gain.value = 0;
    jetSub.connect(jetSubLP).connect(jetSubGain).connect(bus.input); jetSub.start();

    // ── s30:P ── Tunnel train: the air it pushes ahead (band-passed noise that
    // opens up as it arrives) and its rumble (low-passed noise over a sub tone).
    const rushGain = ctx.createGain(); rushGain.gain.value = 0;
    const rushBP = ctx.createBiquadFilter(); rushBP.type = 'bandpass'; rushBP.frequency.value = 500; rushBP.Q.value = 0.55;
    loopNoise(1.12).connect(rushBP).connect(rushGain).connect(out);
    const rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0;
    const rumbleLP = ctx.createBiquadFilter(); rumbleLP.type = 'lowpass'; rumbleLP.frequency.value = 150; rumbleLP.Q.value = 0.9;
    loopNoise(0.55).connect(rumbleLP).connect(rumbleGain).connect(out);
    const rumbleSub = ctx.createOscillator(); rumbleSub.type = 'sine'; rumbleSub.frequency.value = 38;
    const rumbleSubGain = ctx.createGain(); rumbleSubGain.gain.value = 0;
    rumbleSub.connect(rumbleSubGain).connect(out); rumbleSub.start();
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

    g = { ctx, out, noise, jetSubGain, kit, V,
      // control values (what levels() reports); the 30 Hz tick drives the voices from these
      ctl: { jet: 0, drone: -1, burner: 0 },
      nextStep: 0, stepFoot: 0, last1: -1, last2: -1, lastSet: '', lastStroke1: -1, lastStroke2: -1, lastPush1: -1, lastLand1: -1,
      bodyT: 0, travel: 0, prevPush: 0, prevPhase: 0, prevState: 'ground', prevBoard: false, firstBody: true,
      sp: { set: '', variant: 0, rate: 1, gain: 1, pan: 0, lpHz: 0 },
      log: [], logAt: 0, counts: { steps: 0, push: 0, land: 0, pop: 0, tick: 0, splash: 0, stroke: 0, climb: 0 },
      rushGain, rushBP, rumbleGain, rumbleLP, rumbleSub, rumbleSubGain }; // s30:P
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
    graph.jetSubGain.gain.setTargetAtTime(c.jet > 0 ? jetSubGain(c.jet) : 0, now, GLIDE);
    // the board's roll: on the board and on the ground only
    const v = FOOT.speed;
    if (FOOT.board && FOOT.state === 'ground') V.roll.drive(now, dbToLin(boardDb(FOOT.cls, v)), boardRate(FOOT.cls, v), boardLpHz(FOOT.cls));
    else V.roll.drive(now, 0, 1);
  }
  function stopVoices() {
    if (!g?.V) return;
    for (const k of Object.keys(g.V)) g.V[k].stop();
    g.ctl.jet = 0; g.ctl.drone = -1; g.ctl.burner = 0;
    g.jetSubGain.gain.cancelScheduledValues(0); g.jetSubGain.gain.value = 0;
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
  const underwater = () => { const st = getMasterBus()?.state; return !!st && st.sub > 0.5; };

  return {
    get ready() { return !!(g || build()); },

    footsteps(speedMps) {
      const graph = build();
      if (!graph) return;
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
      const graph = build();
      if (!graph) return;
      const r = Math.min(1, Math.max(0, Number(rush) || 0));
      const m = Math.min(1, Math.max(0, Number(rumble) || 0));
      glide(graph.rushGain.gain, 0.62 * Math.pow(r, 1.4), graph);
      glide(graph.rushBP.frequency, 380 + 2200 * r, graph);
      glide(graph.rumbleGain.gain, 0.5 * m, graph);
      glide(graph.rumbleLP.frequency, 110 + 160 * m, graph);
      glide(graph.rumbleSubGain.gain, 0.2 * m, graph);
      glide(graph.rumbleSub.frequency, 34 + 14 * m, graph);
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
      for (const p of [g.rushGain.gain, g.rumbleGain.gain, g.rumbleSubGain.gain]) glide(p, 0, g); // s30:P train voices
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
        trainRush: g.rushGain.gain.value, trainRumble: g.rumbleGain.gain.value }; // s30:P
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
