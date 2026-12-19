// Unit tests for the ground-crossing trigger and the reverb gate: re-arm logic, bobbing, teleports (design s3, s4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CrossingTrigger, ReverbGate } from '../src/audio/curves.js';

const run = (trig, path, dtS = 0.05, t0 = 0, teleportAt = new Set()) => {
  const fired = []; let t = t0;
  path.forEach((s, i) => { t += dtS; const bits = trig.step(s, -300, t, teleportAt.has(i)); if (bits) fired.push([t, bits]); });
  return fired;
};

test('a descent from 2 m above to 40 m below fires X1 once, at 0.5 m below', () => {
  const trig = new CrossingTrigger(), path = [];
  for (let s = 2; s >= -40; s -= 0.1) path.push(s);
  const f = run(trig, path);
  assert.equal(f.length, 1); assert.equal(f[0][1], 1);
  assert.ok(trig.log.last()[0].id === 'x1');
});

test('a rise from 40 m below to 2 m above fires X2 once, at 0.5 m above', () => {
  const trig = new CrossingTrigger(), path = [];
  for (let s = -40; s <= 2; s += 0.1) path.push(s);
  const f = run(trig, path);
  assert.equal(f.length, 1); assert.equal(f[0][1], 2);
});

test('bobbing between h = 2 m and d = 2 m ten times in 10 s fires X1 and X2 at most once each', () => {
  const trig = new CrossingTrigger(), path = [];
  for (let i = 0; i < 200; i++) path.push(2 * Math.sin(i / 200 * 10 * 2 * Math.PI)); // 10 cycles in 10 s at 20 Hz
  const f = run(trig, path, 0.05);
  const x1 = f.filter(x => x[1] & 1).length, x2 = f.filter(x => x[1] & 2).length;
  assert.ok(x1 <= 1 && x2 <= 1, `x1 ${x1} x2 ${x2}`);
});

test('re-arm needs 5 m from the surface AND 4 s', () => {
  const trig = new CrossingTrigger();
  // down through the surface, down to 6 m, wait 1 s only, back up through it: no X2 (4 s not elapsed)
  let t = 0;
  assert.equal(trig.step(1, -300, t += 0.1, false), 0);
  assert.equal(trig.step(-1, -300, t += 0.1, false), 1);
  assert.equal(trig.step(-6, -300, t += 0.1, false), 0);
  assert.equal(trig.step(-6, -300, t += 1, false), 0);
  assert.equal(trig.step(1, -300, t += 0.1, false), 0, 'too soon');
  // wait 5 s at 6 m above, then down: X1 allowed again
  assert.equal(trig.step(6, -300, t += 5, false), 0);
  assert.equal(trig.step(-1, -300, t += 0.1, false), 1, 're-armed');
});

test('4 s elapsed but never 5 m away: stays disarmed', () => {
  const trig = new CrossingTrigger(); let t = 0;
  trig.step(1, -300, t += 0.1, false);
  assert.equal(trig.step(-1, -300, t += 0.1, false), 1);
  for (let i = 0; i < 100; i++) { trig.step(-2, -300, t += 0.2, false); }
  assert.equal(trig.step(1, -300, t += 0.1, false), 0);
});

test('a teleport fires nothing and rebases', () => {
  const trig = new CrossingTrigger();
  let t = 0;
  trig.step(50, -300, t += 0.1, false);
  assert.equal(trig.step(-40, -300, t += 0.1, true), 0);
  assert.equal(trig.step(-41, -300, t += 0.1, false), 0);
  assert.equal(trig.log.length, 0);
});

test('X3 fires once at c = 0.5 m going down, not going up, and re-arms at 5 m and 6 s', () => {
  const trig = new CrossingTrigger(); let t = 0; let n = 0;
  const step = (c) => { const b = trig.step(-300, c, t += 0.05, false); if (b & 4) n++; return b; };
  for (let c = -20; c <= 20; c += 0.2) step(c);
  assert.equal(n, 1);
  for (let c = 20; c >= -20; c -= 0.2) step(c);
  assert.equal(n, 1, 'no one-shot leaving the chalk');
  t += 7; // 6 s later, 20 m clear: armed again
  for (let c = -20; c <= 20; c += 0.2) step(c);
  assert.equal(n, 2);
});

test('X3 bobbing at the chalk top fires once', () => {
  const trig = new CrossingTrigger(); let t = 0, n = 0;
  for (let i = 0; i < 400; i++) { const b = trig.step(-300, 2 * Math.sin(i / 20), t += 0.05, false); if (b & 4) n++; }
  assert.equal(n, 1);
});

test('reverb gate: built past c = -20, opens at -15, closes at -2 on the way out, torn down 12 s later', () => {
  const g = new ReverbGate(); let t = 0;
  g.step(-30, t += 1); assert.ok(!g.build && !g.open);
  g.step(-19, t += 1); assert.ok(g.build && !g.open);
  g.step(-14, t += 1); assert.ok(g.open);
  g.step(5, t += 1); assert.ok(g.open && g.wasInChalk);
  g.step(-1, t += 1); assert.ok(g.open, 'still open at -1');
  g.step(-3, t += 1); assert.ok(!g.open && g.build, 'input closed, tail rings');
  const closed = t;
  g.step(-10, t += 5); assert.ok(g.build && !g.open, 'stays closed above the chalk until re-entry');
  g.step(-10, t += 5); assert.ok(g.build);
  g.step(-10, closed + 12.5); assert.ok(!g.build, 'disconnected within 15 s of the input closing');
  g.step(3, t = closed + 20); assert.ok(g.build && g.open, 'rebuilt on re-entry');
});

test('reverb gate: approach without entering tears down 12 s after leaving -20', () => {
  const g = new ReverbGate(); let t = 0;
  g.step(-19, t += 1); g.step(-14, t += 1); assert.ok(g.open);
  g.step(-18, t += 1); assert.ok(!g.open && g.build);
  g.step(-25, t += 1); g.step(-25, t += 13); assert.ok(!g.build);
});

test('the crossing log is a fixed ring: ten thousand crossings keep the last 64 and allocate no new entries', () => {
  const trig = new CrossingTrigger(), ring = trig.log, slots = ring.items.slice();
  let t = 0, fired = 0;
  for (let i = 0; i < 10000; i++) {
    // down through the surface, away 6 m for 5 s, back up through it, away again: each pass fires
    for (const s of [1, -1, -6, -6, 1, 6, 6]) { const hit = trig.step(s, -300, t += s === -6 || s === 6 ? 5 : 0.1, false); if (hit) fired++; }
  }
  assert.ok(fired >= 10000, `${fired} crossings fired`);
  assert.equal(trig.log, ring, 'the same ring');
  assert.equal(ring.items.length, 64);
  assert.equal(ring.length, 64);
  assert.equal(ring.total, fired);
  assert.ok(ring.items.every((e, i) => e === slots[i]), 'every entry is one of the preallocated objects');
  const last = ring.last(5);
  assert.equal(last.length, 5);
  assert.ok(last.every((e, i) => i === 0 || e.t > last[i - 1].t), 'oldest first');
  trig.reset();
  assert.equal(trig.log, ring, 'reset reuses the ring'); assert.equal(trig.log.length, 0);
});
