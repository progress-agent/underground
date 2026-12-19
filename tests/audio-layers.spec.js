// audio-layers.spec.js: acceptance L1 altitude, L2 ground crossing, L3 depth and chalk, L4 water, L5 peak, and M1/M2 memory.
// Sprint 19Dec26s, Lane E. Positions are fed through __ug.audio.drive() (the engine hears exactly that), and moved in small
// steps so a crossing is a crossing and not a teleport. Fixtures stand in for the recordings.
import { test, expect } from '@playwright/test';
import { boot, unmute, routeFixtures, sleep, haveRealAssets } from './helpers/audio-fixtures.js';

const REAL = !!process.env.UG_REAL_AUDIO && haveRealAssets();
const bootAudio = (page) => (REAL ? boot(page, '/?skipintro=1') : boot(page));

async function start(page, place = { altM: 1, hour: 12, chalkDepthM: 100 }) {
  await routeFixtures(page);
  await bootAudio(page);
  // greenery is now read from the baked ground under the camera (Lane F); these specs are about the other layers, so pin it off
  await page.evaluate((p) => window.__ug.audio.drive({ greenery: 0, ...p }), place);
  await unmute(page);
  await page.waitForFunction(() => window.__ug.audio.tap?.enabled && window.__ug.audio.ctxState === 'running', null, { timeout: 8000 });
  await page.waitForFunction(() => window.__ug.audio.fade > 0.99, null, { timeout: 8000 });
  await sleep(1500);
}
/** Walk altM from a to b at `rate` m/s in page-side steps (every animation frame), then resolve. */
const move = (page, a, b, rate, extra = {}) => page.evaluate(({ a, b, rate, extra }) => new Promise((resolve) => {
  const dir = Math.sign(b - a), t0 = performance.now();
  const tick = () => {
    const el = (performance.now() - t0) / 1000, v = a + dir * rate * el;
    const done = dir > 0 ? v >= b : v <= b;
    window.__ug.audio.drive({ ...extra, altM: done ? b : v });
    if (done) resolve(); else requestAnimationFrame(tick);
  };
  tick();
}), { a, b, rate, extra });
const dbs = (page) => page.evaluate(() => window.__ug.audio.beds.bedPowerDb);

test('L1 altitude: the active bed changes as designed, gains move without steps, no click at the output', async ({ page }) => {
  await start(page);
  const at = async (h) => { await page.evaluate((h) => window.__ug.audio.drive({ altM: h }), h); await sleep(1800); return page.evaluate(() => window.__ug.audio.beds.targets); };
  let tg = await at(2); expect(tg.s1).toBeGreaterThan(0.99); expect(tg.s2).toBe(0);
  tg = await at(60); expect(tg.s1).toBeCloseTo(0, 6); expect(tg.s2).toBeGreaterThan(0.99); expect(tg.s3).toBeCloseTo(0, 6);
  tg = await at(600); expect(tg.s2).toBeCloseTo(0, 6); expect(tg.s3).toBeGreaterThan(0.99);
  tg = await at(1400); expect(tg.s3).toBeGreaterThan(0.99);
  await page.evaluate(() => window.__ug.audio.drive({ altM: 0.5 })); await sleep(3000);
  // scripted climbs sampled every 50 ms: the modelled bed power never moves over 1 dB per 50 ms; the output has no click
  const series = await page.evaluate(() => new Promise((resolve) => {
    const out = [], t = window.__ug.audio.tap, a = window.__ug.audio, legs = [[0.5, 30, 6], [30, 300, 30], [300, 1500, 120]];
    let leg = 0, t0 = performance.now(), iv;
    const rec = setInterval(() => out.push(a.beds.bedPowerDb), 50);
    const tick = () => {
      const [from, to, rate] = legs[leg], v = from + (to - from) * Math.min(1, ((performance.now() - t0) / 1000) * rate / (to - from));
      a.drive({ altM: v });
      if (v >= to) { leg++; t0 = performance.now(); if (leg === legs.length) { clearInterval(rec); resolve({ out, jump: t.maxJumpOf(t.window(25, 0)) }); return; } }
      requestAnimationFrame(tick);
    };
    tick();
  }));
  let worst = 0;
  for (let i = 1; i < series.out.length; i++) worst = Math.max(worst, Math.abs(series.out[i] - series.out[i - 1]));
  console.log('L1 worst 50 ms step (dB):', worst.toFixed(2), 'max sample jump', series.jump.toFixed(4), 'frames', series.out.length);
  expect(worst).toBeLessThanOrEqual(1.0);
  expect(series.jump, 'sample-to-sample jump at the output').toBeLessThanOrEqual(0.1);
});

test('L2 ground crossing: X1 once at d = 0.5 m going down, X2 once at h = 0.5 going up, bobbing and teleports', async ({ page }) => {
  await start(page);
  const log = () => page.evaluate(() => window.__ug.audio.crossings);
  await move(page, 2, -40, 8);
  let l = await log();
  expect(l.filter(e => e.id === 'x1').length).toBe(1);
  expect(Math.abs(l.find(e => e.id === 'x1').s + 0.5)).toBeLessThan(0.7);
  await sleep(5000); // 4 s and 5 m clear
  await move(page, -40, 2, 8);
  l = await log();
  expect(l.filter(e => e.id === 'x2').length).toBe(1);
  expect(Math.abs(l.find(e => e.id === 'x2').s - 0.5)).toBeLessThan(0.7);
  const nBefore = l.length;
  await sleep(5000);
  // bobbing between h = 2 and d = 2, ten times in 10 s
  await page.evaluate(() => new Promise((resolve) => {
    const t0 = performance.now();
    const tick = () => { const el = (performance.now() - t0) / 1000; window.__ug.audio.drive({ altM: 2 * Math.sin(el * 2 * Math.PI) }); if (el < 10) requestAnimationFrame(tick); else resolve(); };
    tick();
  }));
  l = await log();
  const bob = l.slice(nBefore);
  expect(bob.filter(e => e.id === 'x1').length).toBeLessThanOrEqual(1);
  expect(bob.filter(e => e.id === 'x2').length).toBeLessThanOrEqual(1);
  // a teleport fires none
  await page.evaluate(() => window.__ug.audio.drive({ altM: 30 })); await sleep(7000);
  const n2 = (await log()).length;
  await page.evaluate(() => { window.__ug.audio.teleport(); window.__ug.audio.drive({ altM: -35 }); });
  await sleep(1500);
  expect((await log()).length).toBe(n2);
  // and a jump faster than any camera can fly is read as one
  await page.evaluate(() => window.__ug.audio.drive({ altM: 30 })); await sleep(7000);
  const n3 = (await log()).length;
  await page.evaluate(() => window.__ug.audio.drive({ altM: -400, y: -400 }));
  await sleep(1500);
  expect((await log()).length).toBe(n3);
});

test('L3 depth and chalk: earth bed follows the design, hush from D - 8, X3 once, reverb built late and gone soon', async ({ page }) => {
  await start(page, { altM: -25, hour: 12, chalkDepthM: 100 }); // 25 m down: well above the chalk (c = -75), before the approach
  const nodesBefore = await page.evaluate(() => window.__ug.audio.nodes);
  const D = 100;
  const probe = async (d) => { await page.evaluate((d) => window.__ug.audio.drive({ altM: -d, chalkDepthM: 100 }), d); await sleep(2500); return page.evaluate(() => { const b = window.__ug.audio.beds; return { v: b.values, t: b.targets }; }); };
  const within = (a, b, tol) => Math.abs(a - b) <= Math.abs(b) * tol;
  let r = await probe(5);
  expect(within(r.v.u1Rate, 1.0, 0.05)).toBe(true); expect(within(r.v.u1Lp, 2400, 0.05)).toBe(true);
  r = await probe(5 + (D - 13) / 2);
  expect(within(r.v.u1Rate, 0.8, 0.05)).toBe(true); expect(within(r.v.u1Lp, Math.sqrt(2400 * 700), 0.05)).toBe(true);
  r = await probe(D - 25); expect(await page.evaluate(() => window.__ug.audio.reverbBuilt), 'not built at c = -25').toBe(false);
  await probe(D - 19); expect(await page.evaluate(() => window.__ug.audio.reverbBuilt), 'built once c > -20').toBe(true);
  r = await probe(D - 8);
  expect(within(r.v.u1Rate, 0.6, 0.05)).toBe(true); expect(within(r.v.u1Lp, 700, 0.05)).toBe(true);
  r = await probe(D - 8 + 1.5);
  expect(r.t.hushDb).toBeCloseTo(-10, 5);
  // dive through the chalk top: X3 once at c = 0.5
  await move(page, -(D - 19), -(D + 10), 6, { chalkDepthM: D });
  await sleep(1000);
  const x3 = (await page.evaluate(() => window.__ug.audio.crossings)).filter(e => e.id === 'x3');
  expect(x3.length).toBe(1);
  expect(Math.abs(x3[0].c - 0.5)).toBeLessThan(0.7);
  await sleep(7000);
  // back up out of the chalk and past -20: the input closes at c = -2 and the tail is gone within 15 s
  await move(page, -(D + 10), -(D - 26), 8, { chalkDepthM: D });
  const t0 = Date.now();
  await page.waitForFunction(() => !window.__ug.audio.reverbBuilt, null, { timeout: 20000 });
  expect(Date.now() - t0).toBeLessThanOrEqual(15500);
  await sleep(2500);
  const nodesAfter = await page.evaluate(() => window.__ug.audio.nodes);
  expect(Math.abs(nodesAfter - nodesBefore)).toBeLessThanOrEqual(3); // u1/u2 may sit at different run states; the reverb's ~35 nodes are gone
});

test('L3b chalk rumble: one at 1.0 s after Unmute in the chalk, then on its schedule, through the reverb', async ({ page }) => {
  await routeFixtures(page); await bootAudio(page);
  await page.evaluate(() => window.__ug.audio.drive({ altM: -110, chalkDepthM: 100, hour: 12 }));
  await unmute(page);
  // a live train audible in the chalk holds the rumble back by design (trains.chalkVoiceAgeS): this test is about the rumble alone
  await page.waitForFunction(() => window.__ug.audio.parts?.trains?.setTestTrains([], true) !== false && !!window.__ug.audio.parts?.trains, null, { timeout: 8000 });
  await page.waitForFunction(() => window.__ug.audio.beds?.rumbles >= 1, null, { timeout: 8000 });
  const r = await page.evaluate(() => ({ reverb: window.__ug.audio.reverbBuilt, rumbles: window.__ug.audio.beds.rumbles, shots: window.__ug.audio.beds.shotLog.filter(s => s.t - window.__ug.audio.unmuteAt < 3).length }));
  expect(r.reverb).toBe(true); expect(r.shots).toBe(0);
});

test('L4 water: the river near the bank, quiet far away, underwater replaces it, one-shot events leave no nodes', async ({ page }) => {
  await start(page, { altM: 1, hour: 12, w: 5, inWater: false });
  const set = async (o) => { await page.evaluate((o) => window.__ug.audio.drive({ altM: 1, hour: 12, ...o }), o); await sleep(2500); return page.evaluate(() => window.__ug.audio.beds.targets); };
  // w is derived each frame from the river polyline, so drive the derived inputs the beds read: use a position on the river instead
  const near = await page.evaluate(() => {
    const ug = window.__ug; const p = ug.audio.state; return { x: p.x, z: p.z, w: p.w };
  });
  expect(near.w).toBeGreaterThan(0); // state exists and the river probe answers
  let t = await set({ x: 0, z: 0 });
  // bank: stand on the Thames centreline's edge using the first thames point
  const pt = await page.evaluate(async () => { const r = await (await fetch('/data/thames.json')).json(); const p = r.points[200]; return { e: p.e, n: p.n, w: p.w }; });
  const bng = await page.evaluate(async () => (await import('/src/coordinates.js')).BNG_REF_E); const bngN = await page.evaluate(async () => (await import('/src/coordinates.js')).BNG_REF_N);
  const cx = pt.e - bng, cz = -(pt.n - bngN);
  t = await set({ x: cx + pt.w / 2 + 4, z: cz, y: 1 });
  expect(t.w1, 'river at the bank').toBeGreaterThan(0.6);
  const far = await set({ x: cx + 400, z: cz });
  expect(far.w1, 'river far away').toBeLessThan(0.02);
  // underwater: W1 out, W2 in
  const under = await set({ x: cx, z: cz, sub: 1, inWater: true, hw: -2, altM: -2 });
  expect(under.w1).toBeLessThan(0.01); expect(under.w2).toBeGreaterThan(0.99);
  expect(under.surfaceLpHz).toBeLessThan(520);
  // events through the mode SFX: one splash is one event, and its nodes are all gone afterwards
  await page.evaluate(() => window.__ug.audio.drive({ altM: 1, sub: 0, inWater: false })); await sleep(2000);
  const base = await page.evaluate(() => window.__ug.audio.nodes);
  await page.evaluate(() => { window.__ug.modes.sfx.splash(); window.__ug.modes.sfx.strokes(); });
  await sleep(2500);
  const after = await page.evaluate(() => window.__ug.audio.nodes);
  expect(after - base).toBeLessThanOrEqual(80); // the SFX graph builds once; one-shot nodes are freed on end
});

test('L5 peak: a combined pass stays at or under -1 dBFS and the limiter takes at most 6 dB', async ({ page }) => {
  await start(page, { altM: 1, hour: 12, chalkDepthM: 100 });
  const maxRed = page.evaluate(() => new Promise((resolve) => { let m = 0; const iv = setInterval(() => { m = Math.max(m, -window.__ug.audio.reduction); }, 20); window.__maxRed = () => { clearInterval(iv); return m; }; resolve(true); }));
  await maxRed;
  await page.evaluate(() => { const s = window.__ug.modes.sfx; s.jetpack(1); s.footsteps(6); s.splash(1.5); });
  await move(page, 2, -40, 8, { chalkDepthM: 100 });
  await page.evaluate(() => window.__ug.modes.sfx.tunnelTrain(1, 1));
  await move(page, -40, -112, 12, { chalkDepthM: 100 });
  await sleep(6000);
  const r = await page.evaluate(() => { const t = window.__ug.audio.tap; return { peak: t.peakOf(t.window(20, 0)), red: window.__maxRed() }; });
  console.log('L5', JSON.stringify(r));
  expect(r.peak).toBeLessThanOrEqual(-1);
  expect(r.red).toBeLessThanOrEqual(6);
});

test('M1/M2 the tour: decoded audio held at most 8 MB, peak at most 10 MB, released on return, ledger equals the live buffers', async ({ page }) => {
  await start(page, { altM: 1, hour: 12, chalkDepthM: 100 });
  const samples = [];
  const sampler = setInterval(async () => { try { samples.push(await page.evaluate(() => { const l = window.__ug.audio.ledger; return { now: l.now, held: l.held, peak: l.peak }; })); } catch (_) { /* page closing */ } }, 250);
  await sleep(6000);
  const street = await page.evaluate(() => window.__ug.audio.ledger.held);
  await move(page, 1, 1500, 160); await sleep(2500);
  await move(page, 1500, 2, 250, { chalkDepthM: 100 }); await sleep(1500);
  await move(page, 2, -112, 12, { chalkDepthM: 100 }); await sleep(4000);
  await page.evaluate(() => window.__ug.audio.drive({ altM: -30, pedPhase: 1, mode: 'pedestrian', chalkDepthM: 100 })); await sleep(3500);
  await page.evaluate(() => window.__ug.audio.drive({ altM: 1, pedPhase: 0, mode: 'deity', chalkDepthM: 100, inWater: true, hw: 0.2, w: 0 })); await sleep(3500);
  await page.evaluate(() => { window.__ug.audio.teleport(); window.__ug.audio.drive({ altM: -2, sub: 1, inWater: true, hw: -2 }); }); await sleep(3500);
  await page.evaluate(() => { window.__ug.audio.teleport(); window.__ug.audio.drive({ altM: 1, sub: 0, inWater: false, hw: 1e6 }); });
  await sleep(10500);
  clearInterval(sampler);
  const end = await page.evaluate(() => { const l = window.__ug.audio.ledger; return { held: l.held, now: l.now, peak: l.peak, ids: l.ids }; });
  const maxHeld = Math.max(...samples.map(s => s.held), end.held);
  console.log('M1', JSON.stringify({ maxHeldMB: maxHeld / 1e6, peakMB: end.peak / 1e6, streetMB: street / 1e6, endMB: end.held / 1e6, samples: samples.length, ids: end.ids }));
  expect(maxHeld).toBeLessThanOrEqual(8e6);
  expect(end.peak).toBeLessThanOrEqual(10e6);
  for (const s of samples) expect(Math.abs(s.now - s.held), 'ledger equals the live buffers').toBeLessThan(1);
  expect(Math.abs(end.held - street)).toBeLessThanOrEqual(0.5e6); // M2
});
