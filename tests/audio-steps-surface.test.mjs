// The surface probe's own arithmetic, with a fake ground mask (no browser): the greenery lookup, its time hysteresis, the "near"
// test for the grass set, and the probe's update priority (water, support, road, greenery) with fake collision and roads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSurfaceProbe } from '../src/audio/surface.js';

// a 4x4 mask over x 0..300, z 0..300 (about 100 m texels); channel 1 of 2 is the park channel; texel (1,1) and (2,1) are green
function fakeGround() {
  const size = 4, channels = 2, pixels = new Uint8Array(size * size * channels);
  const set = (px, py) => { pixels[(py * size + px) * channels + 1] = 255; };
  set(1, 1); set(2, 1);
  return { pixels, size, channels, parkChannel: 1, bbox: { minX: 0, maxX: 300, minZ: 0, maxZ: 300 } };
}
const col = (over = {}) => ({
  supportAt: (x, z, feetY, step, out) => { out.kind = over.kind ?? 'ground'; out.y = 0; return 0; },
  waterAt: () => over.water ?? 0,
  standHeightAt: () => 0,
  ...over,
});

test('greenAt reads the mask, -1 without one, 0 outside it', () => {
  const P = createSurfaceProbe();
  assert.equal(P.greenAt(150, 200), -1);
  P.setSources({ ground: () => fakeGround() });
  assert.equal(P.greenAt(100, 200), 1);       // texel (1,1): x 100 -> px 1, z 200 -> py 1
  assert.equal(P.greenAt(10, 10), 0);
  assert.equal(P.greenAt(-50, 10), 0);
  assert.equal(P.greenAt(1000, 10), 0);
});

test('greenery: the mask value, with a one-second hold before it flips either way', () => {
  const P = createSurfaceProbe();
  P.setSources({ ground: () => fakeGround() });
  assert.equal(P.greenery(100, 200, 10), 1);      // first flip allowed: the hold has long passed
  assert.equal(P.greenery(10, 10, 10.3), 1);      // 0.3 s later it is not green any more, but the park rule stays on
  assert.equal(P.greenery(10, 10, 11.2), 0);      // after a second it follows
  assert.equal(P.greenery(100, 200, 11.5), 0);    // and does not flap back at once
  assert.equal(P.greenery(100, 200, 12.4), 1);
});

test('greenNear is true within a texel of green and false far from it', () => {
  const P = createSurfaceProbe();
  P.setSources({ ground: () => fakeGround() });
  assert.equal(P.greenNear(100, 200), true);
  assert.equal(P.greenNear(10, 10), false);
  assert.equal(P.greenAt(100, 140), 0);
  assert.equal(P.greenNear(100, 140), true);      // not green itself, but the 15 m step to z = 155 reaches the green texel
});

test('update: priority is water, then a bridge deck, then greenery, then unknown; the first reading commits at once', () => {
  const P = createSurfaceProbe();
  P.setSources({ ground: () => fakeGround(), collision: () => col(), VE: 5 });
  assert.equal(P.update(0, 100, 0, 200, 'ground', 0), 'grass');
  assert.equal(P.update(5, 10, 0, 10, 'ground', 0), 'unknown');   // 90 m away is a teleport: the new class commits at once
  const Q = createSurfaceProbe();
  Q.setSources({ ground: () => fakeGround(), collision: () => col({ kind: 'bridge' }), VE: 5 });
  assert.equal(Q.update(0, 100, 0, 200, 'ground', 0), 'bridge');
  const W = createSurfaceProbe();
  W.setSources({ ground: () => fakeGround(), collision: () => col({ waterAt: () => ({ surfaceY: 1 }) }), VE: 5 });
  assert.equal(W.update(0, 100, 0, 200, 'swim', 0), 'water');
  const S = createSurfaceProbe();
  S.setSources({ ground: () => fakeGround(), collision: () => col(), VE: 5 });
  assert.equal(S.update(0, 100, 0, 200, 'ground', 2), 'station');
});

test('update: a query inside the requery step returns the cached class and does no new evaluation', () => {
  const P = createSurfaceProbe();
  P.setSources({ ground: () => fakeGround(), collision: () => col(), VE: 5 });
  P.update(0, 100, 0, 200, 'ground', 0);
  const n = P.evals;
  P.update(0.1, 100.2, 0, 200.1, 'ground', 0);
  assert.equal(P.evals, n);
});
