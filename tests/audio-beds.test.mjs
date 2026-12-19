// Node tests of src/audio/beds.js over a fake engine (tests/helpers/audio-fake-engine.mjs): the scheduled spots and drips at their real
// call sites (fix round 1, finding 2), and what a one-shot sends to the dry bus and the reverb (finding 10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBeds } from '../src/audio/beds.js';
import { playShot } from '../src/audio/voices.js';
import { carGap, birdGap, dripGap, mulberry32 } from '../src/audio/curves.js';
import { makeFake, fakeSounds } from './helpers/audio-fake-engine.mjs';

const IDS = ['s1-street', 's2-rooftop', 's3-highair', 'spot-car', 'spot-birds', 'u1-earth', 'u2-tunnel', 'u3-chalk', 'u5-drips', 'x1-down', 'x2-up',
  'x3-chalk', 't1-tunnel-roll', 't2-open-roll', 't3-passby', 'w1-river', 'w2-underwater', 'w-splash'];
const SEGS = { 'spot-birds': [[0, 0.4], [0.5, 0.4], [1, 0.4]], 'u5-drips': [[0, 0.4], [0.5, 0.4]] };
function rig() {
  const f = makeFake({ sounds: fakeSounds(Object.fromEntries(IDS.map((id) => [id, { seconds: 2, loop: [0, 2], segments: SEGS[id] || null, levelDb: -36 }]))) });
  f.beds = createBeds({ E: f.E, bank: f.bank, trains: f.trains });
  return f;
}
const street = (o = {}) => ({ x: 0, z: 0, y: 1, altM: 1.5, h: 1.5, d: 0, D: 100, c: -100, sub: 0, w: 1e6, hw: 1e6, inWater: false, riverSin: 0, vy: 0,
  pedPhase: 0, mode: 'deity', hour: 12, greenery: 0, tele: false, teleport: false, ...o });
/** Run the beds for `seconds` of fake time at 30 Hz; returns the one-shot log for `id` as [t, ...]. */
function run(f, S, seconds) {
  const dt = 1 / 30;
  for (let i = 0; i < seconds * 30; i++) { f.clock.t += dt; f.beds.update(S, dt); }
  return f.beds.debug();
}
const times = (dbg, id) => dbg.shotLog.filter((s) => s.id === id).map((s) => s.t);
const gaps = (ts) => ts.slice(1).map((t, i) => t - ts[i]);

test('the gap functions take one number in [0, 1) and return a finite gap inside the design interval (not the generator)', () => {
  const r = mulberry32(1);
  for (let i = 0; i < 2000; i++) {
    const u = r();
    for (const [g, lo, hi] of [[carGap(u, false), 25, 50], [carGap(u, true), 60, 120], [birdGap(u, true), 6, 14], [birdGap(u, false), 30, 60], [dripGap(u), 12, 40]]) {
      assert.ok(Number.isFinite(g) && g >= lo && g <= hi, `${g} not in ${lo}..${hi}`);
    }
  }
  assert.ok(Number.isNaN(carGap(mulberry32(1), false)), 'passing the generator is the fault: NaN');
});

test('cars fire in the street by day: the first 25 to 50 s after the first 3 s, then every 25 to 50 s', () => {
  const f = rig(), S = street();
  const dbg = run(f, S, 400);
  const ts = times(dbg, 'spot-car');
  assert.ok(ts.length >= 6, `cars fired ${ts.length} times in 400 s`);
  assert.ok(ts[0] >= 3 + 25 - 0.1 && ts[0] <= 3 + 50 + 0.1, `first car at ${ts[0]}`);
  for (const g of gaps(ts)) assert.ok(g >= 25 - 0.1 && g <= 50 + 0.1, `car gap ${g}`);
});

test('cars at night: every 60 to 120 s', () => {
  const f = rig(), S = street({ hour: 2 });
  const ts = times(run(f, S, 900), 'spot-car');
  assert.ok(ts.length >= 5, `${ts.length} cars`);
  assert.ok(ts[0] >= 3 + 60 - 0.1 && ts[0] <= 3 + 120 + 0.1, `first night car at ${ts[0]}`);
  for (const g of gaps(ts)) assert.ok(g >= 60 - 0.1 && g <= 120 + 0.1, `night car gap ${g}`);
});

test('birds over greenery by day: first 6 to 14 s after the first 3 s, then every 6 to 14 s; elsewhere 30 to 60 s; none at night', () => {
  let f = rig(), ts = times(run(f, street({ greenery: 1 }), 200), 'spot-birds');
  assert.ok(ts.length >= 10, `${ts.length} bird phrases over greenery`);
  assert.ok(ts[0] >= 3 + 6 - 0.1 && ts[0] <= 3 + 14 + 0.1, `first bird at ${ts[0]}`);
  for (const g of gaps(ts)) assert.ok(g >= 6 - 0.1 && g <= 14 + 0.1, `bird gap ${g}`);
  f = rig(); ts = times(run(f, street(), 600), 'spot-birds');
  assert.ok(ts.length >= 6, `${ts.length} bird phrases elsewhere`);
  assert.ok(ts[0] >= 3 + 30 - 0.1 && ts[0] <= 3 + 60 + 0.1, `first bird (no greenery) at ${ts[0]}`);
  for (const g of gaps(ts)) assert.ok(g >= 30 - 0.1 && g <= 60 + 0.1, `bird gap (no greenery) ${g}`);
  f = rig(); assert.equal(times(run(f, street({ hour: 22 }), 200), 'spot-birds').length, 0, 'no birds after 20:00');
});

test('chalk drips: from c over 3 m, the first 12 to 40 s after the first 3 s, then every 12 to 40 s', () => {
  const f = rig(), S = street({ altM: -110, h: 0, d: 110, D: 100, c: 10 });
  const dbg = run(f, S, 400);
  const ts = times(dbg, 'u5-drips');
  assert.ok(ts.length >= 9, `${ts.length} drips`);
  assert.ok(ts[0] >= 3 + 12 - 0.1 && ts[0] <= 3 + 40 + 0.1, `first drip at ${ts[0]}`);
  for (const g of gaps(ts)) assert.ok(g >= 12 - 0.1 && g <= 40 + 0.1, `drip gap ${g}`);
});

test('nothing but the rumble fires in the first 3 s after Unmute (spots, drips)', () => {
  for (const S of [street({ greenery: 1 }), street({ altM: -110, h: 0, d: 110, D: 100, c: 10 })]) {
    const f = rig();
    const dbg = run(f, S, 3);
    assert.deepEqual(dbg.shotLog.filter((s) => s.t < 3), []);
  }
});

// ── finding 3: a mute takes down every source (beds.stopAll) ──
test('stopAll stops the chalk rumble and any one-shot still ringing: no source left running, no buffer reference held', () => {
  const f = rig(), S = street({ altM: -110, h: 0, d: 110, D: 100, c: 10 });
  run(f, S, 3.6);
  assert.equal(f.beds.debug().rumbles, 1, 'the chalk rumble began');
  assert.ok(f.beds.oneShot('x3-chalk', { gain: 1 }));
  const before = f.E.running().length;
  assert.ok(before >= 3, `beds, rumble and a shot are running (${before})`);
  f.beds.stopAll();
  assert.deepEqual(f.E.running().map((s) => s.buffer), [], 'nothing left running');
  assert.equal(f.E.voices, 0);
  assert.equal(f.beds.debug().live, 0);
  // a later Unmute may start a rumble again
  run(f, S, 9);
  assert.equal(f.beds.debug().rumbles, 2);
});

// ── finding 4: one event gate in the shared players ──
test('the shared players refuse every one-shot in the first 3 s after Unmute, and play it after', () => {
  const f = rig();
  const kit = { E: f.E, bank: f.bank, out: f.E.mix, shots: 0 };
  f.E.unmuteAt = 10; f.clock.t = 12.9;
  const nBefore = f.E.sources().length;
  assert.equal(playShot(kit, 'x1-down', {}), false, 'a mode shot (footstep, board, water) at +2.9 s');
  assert.equal(f.beds.oneShot('x1-down', { gain: 1 }), false, 'a crossing or spot at +2.9 s');
  assert.equal(f.E.sources().length, nBefore, 'no source was made');
  assert.equal(f.bank.drops, 0);
  f.clock.t = 13.01;
  assert.equal(playShot(kit, 'x1-down', {}), true, 'a mode shot at +3.01 s');
  assert.equal(f.beds.oneShot('x1-down', { gain: 1 }), true, 'a crossing at +3.01 s');
  // a second Unmute closes the gate again
  f.E.unmuteAt = 20; f.clock.t = 21;
  assert.equal(playShot(kit, 'x1-down', {}), false);
});

// ── finding 6: the one-shot history is a ring ──
test('ten thousand one-shots leave a bounded history: debug() shows the last 40, in order', () => {
  const f = rig();
  f.E.unmuteAt = 0; f.clock.t = 5;
  for (let i = 0; i < 10000; i++) { f.clock.t += 0.001; f.beds.oneShot('x1-down', { gain: 1 }); }
  const log = f.beds.debug().shotLog;
  assert.equal(log.length, 40);
  assert.ok(log.every((e, i) => i === 0 || e.t > log[i - 1].t));
  assert.equal(f.beds.debug().shots, 10000);
});

// ── finding 10: a one-shot's dry and wet transfers are exactly gain x dry and gain x wet ──
test('X3 (gain 1, dry 0.3, wet 0.7) and a drip (dry 0.2, wet 0.8, level 0.5): the sends are not multiplied by each other', () => {
  const f = rig(), S = street({ altM: -110, h: 0, d: 110, D: 100, c: 10 });
  run(f, S, 3.6);                                   // the reverb is built on approach and the gate is open
  const dbg = f.beds.debug();
  assert.ok(dbg.rev, 'the reverb is built');
  const { events, reverbIn } = f.beds.buses;
  const newest = () => f.E.sources().filter((s) => !s.loop).at(-1);
  const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} vs ${b}`);
  assert.ok(f.beds.oneShot('x3-chalk', { gain: 1, wet: 0.7, dry: 0.3 }));
  let s = newest();
  near(f.transfer(s, events), 0.3, 'X3 dry');
  near(f.transfer(s, reverbIn), 0.7, 'X3 wet');
  assert.ok(f.beds.oneShot('u5-drips', { gain: 0.5, wet: 0.8, dry: 0.2, pan: 0.3 }));
  s = newest();
  near(f.transfer(s, events), 0.1, 'drip dry (0.5 x 0.2)');
  near(f.transfer(s, reverbIn), 0.4, 'drip wet (0.5 x 0.8)');
  // a plain one-shot (dry 1, no wet) is one gain and nothing more; with no reverb built the wet send is not made
  assert.ok(f.beds.oneShot('x1-down', { gain: 0.6 }));
  s = newest();
  near(f.transfer(s, events), 0.6, 'plain one-shot'); near(f.transfer(s, reverbIn), 0, 'no wet');
});

// ── finding 10 (wA): a muted Pedestrian does no work and plays nothing ──
import { createModeSfx } from '../src/modes/mode-sfx.js';
import { surface } from '../src/audio/surface.js';
test('muted: sfx.body() and sfx.footsteps() skip the underfoot probe and make no node; unmuted they run it again', () => {
  const f = makeFake({ sounds: fakeSounds({ 'steps-hard': { seconds: 3, segments: [[0, 0.3], [0.5, 0.3], [1, 0.3]] }, 'w-splash': { seconds: 1 } }) });
  f.E.unmuteAt = 0;
  const bus = { ctx: f.E.ctx, input: f.E.mix, E: f.E, bank: f.bank, state: street() };
  const sfx = createModeSfx({ getMasterBus: () => bus });
  const body = { x: 0, y: 0, z: 0, state: 'ground', board: false, speed: 5, push: 0, pushPhase: 0, phase: 0 };
  const frames = (n) => { for (let i = 0; i < n; i++) { f.clock.t += 1 / 60; body.x += 0.1; sfx.body(body); sfx.footsteps(5); } };
  f.clock.t = 10;
  f.E.activeNow = false;
  const evals0 = surface.evals, nodes0 = f.E.nodeCount;
  frames(300);
  sfx.splash(1); sfx.land(5); sfx.climb();
  assert.equal(surface.evals, evals0, 'no underfoot evaluation while muted');
  assert.equal(f.E.sources().length, 0, 'no shot while muted');
  assert.equal(f.E.nodeCount, nodes0);
  f.E.activeNow = true;
  frames(300);
  assert.ok(surface.evals > evals0 + 5, `the probe runs again once unmuted (${surface.evals - evals0} evaluations)`);
});
