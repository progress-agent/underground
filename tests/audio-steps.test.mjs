// Unit tests for the pure arithmetic of footsteps, the board and the bodies (src/audio/steps.js). Sprint 19Dec26s, Lane F.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/audio/steps.js';
import { mulberry32 } from '../src/audio/curves.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} (tol ${tol})`);

test('variant choice is never either of the last two (design s7), for every set size the library has', () => {
  const rand = mulberry32(7);
  for (const n of [3, 4, 5]) {
    let l1 = -1, l2 = -1;
    const seen = new Set();
    for (let i = 0; i < 5000; i++) {
      const v = S.pickVariant(n, l1, l2, rand());
      assert.ok(v >= 0 && v < n);
      assert.notEqual(v, l1, `set of ${n}: repeated the last`);
      assert.notEqual(v, l2, `set of ${n}: repeated the one before`);
      seen.add(v); l2 = l1; l1 = v;
    }
    assert.equal(seen.size, n, `set of ${n}: every variant is used`);
  }
});

test('with three variants the order cycles (one choice is left); with two or one the rule relaxes without failing', () => {
  let l1 = -1, l2 = -1; const order = [];
  for (let i = 0; i < 9; i++) { const v = S.pickVariant(3, l1, l2, 0.37); order.push(v); l2 = l1; l1 = v; }
  for (let i = 3; i < 9; i++) assert.equal(order[i], order[i - 3], 'the cycle repeats every three');
  assert.equal(new Set(order.slice(0, 3)).size, 3);
  assert.equal(S.pickVariant(1, 0, 0, 0.9), 0);
  for (let i = 0; i < 50; i++) assert.notEqual(S.pickVariant(2, 1, 0, 0.5), 1);
});

test('variant choice spreads over the free ones (uniform draw)', () => {
  const counts = [0, 0, 0, 0, 0];
  const rand = mulberry32(11);
  for (let i = 0; i < 6000; i++) counts[S.pickVariant(5, 0, 1, rand())]++;
  assert.equal(counts[0], 0); assert.equal(counts[1], 0);
  for (const k of [2, 3, 4]) near(counts[k] / 6000, 1 / 3, 0.03);
});

test('step parameters: rate +-6%, level +-2 dB, pan alternates, faster is 3 dB louder and 3% higher', () => {
  const o = {};
  S.stepParams('pavement', 1.4, 5, -1, -1, 0, 0, 0.5, 0.5, o);
  near(o.rate, 1.04 * 0.94, 1e-9, 'low rate edge'); near(o.gain, 1, 1e-9); assert.equal(o.pan, -0.12); assert.equal(o.set, 'steps-hard');
  S.stepParams('pavement', 1.4, 5, -1, -1, 1, 1, 0.5, 0.5, o);
  near(o.rate, 1.04 * 1.06, 1e-9, 'high rate edge'); assert.equal(o.pan, 0.12);
  S.stepParams('pavement', 1.4, 5, -1, -1, 0, 0.5, 1, 0.5, o); near(20 * Math.log10(o.gain), 2, 1e-6);
  S.stepParams('pavement', 6, 5, -1, -1, 0, 0.5, 0.5, 0.5, o);
  near(o.rate, 1.04 * 1.03, 1e-9); near(20 * Math.log10(o.gain), 3, 1e-6);
  S.stepParams('pavement', 30, 5, -1, -1, 0, 0.5, 0.5, 0.5, o); near(20 * Math.log10(o.gain), 3, 1e-6, 'capped at the run');
});

test('class laws: the hard set serves road (0.96, 5 kHz), pavement (1.04), bridge deck; grass, station, wading have their own sets', () => {
  const o = {};
  S.stepParams('road', 1.4, 5, -1, -1, 0, 0.5, 0.5, 0.5, o); assert.equal(o.set, 'steps-hard'); assert.equal(o.lpHz, 5000); near(o.rate, 0.96, 1e-9);
  S.stepParams('bridge', 3, 5, -1, -1, 0, 0.5, 0.5, 0.5, o); assert.equal(o.set, 'steps-hard'); assert.equal(o.lpHz, 0);
  S.stepParams('unknown', 3, 5, -1, -1, 0, 0.5, 0.5, 0.5, o); assert.equal(o.set, 'steps-hard');
  S.stepParams('grass', 3, 4, -1, -1, 0, 0.5, 0.5, 0.5, o); assert.equal(o.set, 'steps-grass');
  S.stepParams('station', 3, 3, -1, -1, 0, 0.5, 0.5, 0.5, o); assert.equal(o.set, 'steps-station');
  S.stepParams('water', 3, 3, -1, -1, 0, 0.5, 0.5, 0.5, o); assert.equal(o.set, 'steps-wade');
});

test('cadence and timing jitter', () => {
  near(S.cadence(1.4), 1.764, 1e-9); assert.equal(S.cadence(40), 3.4);
  near(S.stepInterval(6, 0.5), 1 / S.cadence(6), 1e-9);
  near(S.stepInterval(6, 0) * S.cadence(6), 0.96, 1e-9); near(S.stepInterval(6, 1) * S.cadence(6), 1.04, 1e-9);
});

test('board laws: rate 0.7 to 1.3 with speed, level rises 10 dB from walking pace to full speed, grass 0.6x and -6 dB', () => {
  near(S.boardRate('road', 0), 0.7, 1e-9); near(S.boardRate('road', S.BOARD.fullMps), 1.3, 1e-9); near(S.boardRate('road', 99), 1.3, 1e-9);
  near(S.boardRate('grass', S.BOARD.fullMps), 1.3 * 0.6, 1e-9);
  near(S.boardDb('road', 1.4), -10, 1e-9); near(S.boardDb('road', S.BOARD.fullMps), 0, 1e-9);
  near(S.boardDb('grass', S.BOARD.fullMps), -6, 1e-9);
  assert.ok(S.boardDb('road', 0.05) <= -100, 'a board at rest is silent');
  let prev = -Infinity; for (let v = 1.4; v <= 16; v += 0.5) { const d = S.boardDb('pavement', v); assert.ok(d >= prev); prev = d; }
  assert.equal(S.boardLpHz('road'), 3000); assert.equal(S.boardLpHz('grass'), 600); assert.equal(S.boardLpHz('pavement'), 0);
  assert.ok(S.boardTicks('pavement') && S.boardTicks('bridge') && !S.boardTicks('road') && !S.boardTicks('grass'));
  assert.ok(S.boardLandGain(8) > S.boardLandGain(1.2)); near(20 * Math.log10(S.boardLandGain(1)), -8, 1e-9); near(S.boardLandGain(6), 1, 1e-9);
});

test('bodies: drone rate 0.85 to 1.30 and hover 6 dB under full; jetpack rate 1.5 to 1.9; the 42 Hz tone is 12 dB under the voice', () => {
  near(S.droneRate(0), 0.85, 1e-9); near(S.droneRate(40), 1.3, 1e-9); near(S.droneRate(400), 1.3, 1e-9);
  near(20 * Math.log10(S.droneGain(0)), -6.02, 0.01); assert.equal(S.droneGain(40), 1);
  assert.equal(S.DRONE_SECOND_READ, 1.017);
  near(S.jetRate(0), 1.5, 1e-9); near(S.jetRate(1), 1.9, 1e-9);
  assert.equal(S.JET_HP_HZ, 300);
  // the saw's RMS is about 0.55 of its peak after the 140 Hz low-pass; the voice at full thrust is -18 dBFS; the tone must sit at -30
  const toneDb = 20 * Math.log10(S.jetSubGain(1) * 0.55), voiceDb = -18;
  near(toneDb - voiceDb, -12, 1.0);
  assert.equal(S.jetSubGain(0), 0);
});

test('class latch: jitter in place or around a boundary never commits; one steady reading commits once; walking across commits after 0.45 m', () => {
  const L = new S.ClassLatch();
  assert.equal(L.step('road', 0, 0, 0, true), 'road');
  // standing on a boundary: the raw reading alternates every query for 5 s, the feet drift 5 cm
  for (let i = 0; i < 50; i++) L.step(i % 2 ? 'pavement' : 'road', 0.05 * (i % 3), 0, 0.1 * i);
  assert.equal(L.cls, 'road'); assert.equal(L.commits, 1);
  // ... and a reading that is steady for 2.5 s without the feet moving (the ground really changed) commits once
  let changes = 0, prev = L.cls;
  for (let i = 0; i < 80; i++) { const c = L.step('pavement', 0, 0, 5 + 0.1 * i); if (c !== prev) { changes++; prev = c; } }
  assert.equal(changes, 1); assert.equal(L.cls, 'pavement');
  // walking across: committed after 0.45 m, once
  const W = new S.ClassLatch();
  W.step('road', 0, 0, 0, true);
  changes = 0; prev = W.cls;
  for (let i = 0; i < 40; i++) { const c = W.step(i < 3 ? 'road' : 'pavement', i * 0.1, 0, i * 0.1); if (c !== prev) { changes++; prev = c; } }
  assert.equal(changes, 1); assert.equal(W.cls, 'pavement');
  // wobbling around the boundary while shuffling (road, pavement, road, ...) never commits
  const J = new S.ClassLatch();
  J.step('road', 0, 0, 0, true);
  let c2 = 0, p2 = J.cls;
  for (let i = 0; i < 60; i++) { const c = J.step(i % 2 ? 'pavement' : 'road', 0.02 * i, 0, 0.1 * i); if (c !== p2) { c2++; p2 = c; } }
  assert.equal(c2, 0);
  // a first reading, or one after a teleport, commits at once
  assert.equal(J.step('grass', 500, 500, 99, true), 'grass');
});

test('priority of the evidence: deck or roof, then water contact, road, greenery, unknown; a station phase supplies its own floor', () => {
  const R = S.rawClass;
  assert.equal(R(2, 'ground', 0, 1, true), 'station'); assert.equal(R(1, 'ground', 0, 0, false), 'station');
  assert.equal(R(0, 'bridge', 1, 1, true), 'bridge', 'a deck over a water footprint stays a deck');
  assert.equal(R(0, 'motorway', 0, 0, false), 'bridge');
  assert.equal(R(0, 'roof', 0, 1, true), 'pavement');
  assert.equal(R(0, 'ground', 2, 1, false), 'water'); assert.equal(R(0, 'ground', 1, 1, true), 'water');
  assert.equal(R(0, 'ground', 0, 1, true), 'road', 'a road through a park is a road');
  assert.equal(R(0, 'ground', 0, 2, true), 'pavement');
  assert.equal(R(0, 'ground', 0, 0, true), 'grass'); assert.equal(R(0, 'ground', 0, 0, false), 'unknown');
});
