// Run by tests/audio-alloc.test.mjs in a child node with a huge semi-space (--expose-gc --min/max-semi-space-size=128), so that no scavenge
// happens while it measures: heapUsed then only grows by what the audio update path allocates. Prints one JSON line per scenario:
// bytes allocated per tick, over a steady state with no events (a one-shot makes nodes, which is allowed).
import { createBeds } from '../../src/audio/beds.js';
import { createBank } from '../../src/audio/bank.js';
import { createTrains } from '../../src/audio/trains.js';
import { footResidency } from '../../src/audio/foot.js';
import { makeFake, fakeBuffer } from './audio-fake-engine.mjs';
import { createModeSfx } from '../../src/modes/mode-sfx.js';

const IDS = ['s1-street', 's2-rooftop', 's3-highair', 'spot-car', 'spot-birds', 'u1-earth', 'u2-tunnel', 'u3-chalk', 'u5-drips', 'x1-down', 'x2-up',
  'x3-chalk', 't1-tunnel-roll', 't2-open-roll', 't3-passby', 'w1-river', 'w2-underwater', 'w-splash', 'steps-hard', 'board-roll', 'burner', 'drone'];
const index = { version: 1, sampleRate: 48000, sounds: Object.fromEntries(IDS.map((id) => [id, { file: `${id}.m4a`, seconds: 2, kind: 'loop', loop: [0, 2], segments: null, peakAt: 0.9, levelDb: -36 }])) };

async function rig(withTrains) {
  const f = makeFake();
  f.E.ctx.decodeAudioData = async () => fakeBuffer(2);
  const bank = createBank({
    engine: f.E, indexUrl: '/audio/index.json',
    fetchImpl: async (url) => ({ ok: true, headers: { get: () => 'application/json' }, json: async () => index, arrayBuffer: async () => new ArrayBuffer(16) }),
  });
  await bank.load();
  const trains = createTrains();
  const beds = createBeds({ E: f.E, bank, trains });
  trains.attach({ E: f.E, bank, buses: beds.buses, addResidencyRule: beds.addResidencyRule });
  beds.addResidencyRule(footResidency);
  const movers = [];
  if (withTrains) {
    for (let i = 0; i < 6; i++) movers.push({ id: 'p' + i, kind: 'surface', line: 'northern', tunnel: false, halfLen: 30, x: 100, y: 20, z: 140 + i * 25, base: 100 + i * 7 });
    trains.setFleets({ VE: 5, trainSystem: { allTrains: [] } });
    trains.setTestTrains(movers, true);
  }
  return { ...f, bank, trains, beds, movers };
}
const S0 = { x: 100, z: 100, y: 20, altM: 1.5, h: 1.5, d: 0, D: 100, c: -100, sub: 0, w: 1e6, hw: 1e6, inWater: false, riverSin: 0, vy: 0, rx: 1, rz: 0, t: 0, dt: 0,
  pedPhase: 0, mode: 'deity', hour: 12, greenery: 0, tele: false, teleport: false, chalkDepthM: 100 };

async function scenario(name, over, { ticks = 9000, withTrains = false, ped = false } = {}) {
  const r = await rig(withTrains);
  const S = { ...S0, ...over };
  const dt = 1 / 30;
  // the Pedestrian's side: mode-sfx.js body() and footsteps() every frame, standing still (a step would make nodes: that is an event)
  const bus = { ctx: r.E.ctx, input: r.beds.buses.modes, E: r.E, bank: r.bank, get state() { return S; } };
  const sfx = ped ? createModeSfx({ getMasterBus: () => bus }) : null;
  const body = { x: 100, y: 20, z: 100, state: 'ground', board: false, speed: 0, push: 0, pushPhase: 0, phase: 0 };
  const step = (i) => {
    r.clock.t += dt; S.t = r.clock.t; S.dt = dt;
    for (const m of r.movers) m.x = m.base + 40 * Math.sin(r.clock.t / 9 + m.z);
    if (sfx) { sfx.body(body); sfx.footsteps(0); sfx.jetpack(0); }
    r.beds.update(S, dt); r.trains.update(S, dt);
  };
  // warm up: beds start, decode, the trains take their voices; every first-time allocation is behind us
  for (let i = 0; i < 90 * 30; i++) { step(i); if (i % 15 === 0) { await null; await null; await null; } }
  const events = r.beds.debug().shots;
  global.gc(); global.gc();
  const h0 = process.memoryUsage().heapUsed;
  for (let i = 0; i < ticks; i++) step(i);
  const h1 = process.memoryUsage().heapUsed;
  return { name, ticks, bytesPerTick: (h1 - h0) / ticks, shotsDuring: r.beds.debug().shots - events, running: r.beds.debug().running.length, voices: r.trains.debug().voices.length };
}
const out = [];
// at 100 m there are no spots, no crossings, no drips: nothing but the per-tick work
out.push(await scenario('altitude 100 m', { altM: 100, h: 100 }));
out.push(await scenario('altitude 100 m, six trains', { altM: 100, h: 100 }, { withTrains: true }));
out.push(await scenario('over the river, 30 m', { altM: 30, h: 30, inWater: true, hw: 30, w: 0 }, { withTrains: true }));
out.push(await scenario('pedestrian standing, altitude 100 m', { altM: 100, h: 100, mode: 'pedestrian' }, { ped: true }));
for (const o of out) console.log(JSON.stringify(o));
