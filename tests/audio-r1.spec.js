// audio-r1.spec.js: fix round 1 of the Audio sprint (19Dec26s), after the independent check's HOLD. Each test names the finding it closes.
// Fixtures stand in for the recordings; with the real assets in public/audio, run with UG_REAL_AUDIO=1.
import { test, expect, devices } from '@playwright/test';
import { boot, unmute, routeFixtures, sleep, haveRealAssets } from './helpers/audio-fixtures.js';
import { api } from './player-vehicles-helpers.mjs';

const REAL = !!process.env.UG_REAL_AUDIO && haveRealAssets();
const bootAudio = (page) => (REAL ? boot(page, '/?skipintro=1') : boot(page));

/** Boot, route fixtures, press Unmute for real, and leave the camera state to main.js (no audio.drive override). */
async function startReal(page) {
  await routeFixtures(page);
  await bootAudio(page);
  await page.evaluate(() => { window.__ug.sim.paused = true; document.getElementById('hudDetails').open = true; });
  await unmute(page);
  await page.waitForFunction(() => window.__ug.audio.tap?.enabled && window.__ug.audio.ctxState === 'running' && window.__ug.audio.fade > 0.99, null, { timeout: 12000 });
}

test.describe('finding 1: water height is the height ABOVE the water (L4, the real camera, no audio.drive)', () => {
  test('100 m over the Thames the river is silent; 2 m over the water and at the bank it is heard', async ({ page }) => {
    await startReal(page);
    // a point on the river: walk east from the Embankment until the Thames footprint contains it
    const pt = await page.evaluate(() => {
      const u = window.__ug; u.audio.drive(null);
      let p = u.llToXZ(51.502, -0.122);
      for (let dx = -200; dx <= 200; dx += 10) if (u.isInThames(p.x + dx, p.z)) { p = { x: p.x + dx, z: p.z }; break; }
      return p;
    });
    const place = (y, x = pt.x, z = pt.z) => page.evaluate(({ x, y, z }) => {
      const u = window.__ug, VE = u.VERTICAL_EXAGGERATION;
      u.camera.position.set(x, u.WATER_TOP_Y + y * VE, z);
      u.controls.target.set(x + 50, u.WATER_TOP_Y + y * VE, z);
      u.controls.update();
    }, { x, y, z });
    const read = async (ms = 3500) => { await sleep(ms); return page.evaluate(() => ({ s: window.__ug.audio.state, t: window.__ug.audio.beds.targets })); };
    await place(100);
    let r = await read(5000);
    console.log('R1 water 100 m', JSON.stringify({ inWater: r.s.inWater, hw: r.s.hw, w1: r.t.w1 }));
    expect(r.s.inWater, 'over the Thames footprint').toBe(true);
    expect(r.s.hw, 'height above the water').toBeGreaterThan(95);
    expect(r.s.hw).toBeLessThan(105);
    expect(r.t.w1, 'the river is silent above 60 m over the water').toBe(0);
    await place(2);
    r = await read();
    console.log('R1 water 2 m', JSON.stringify({ hw: r.s.hw, w1: r.t.w1 }));
    expect(r.s.hw).toBeGreaterThan(1.5); expect(r.s.hw).toBeLessThan(2.5);
    expect(r.t.w1, 'low over the water the river is heard').toBeGreaterThan(0.5);
    // the bank: step east until main.js says the camera is no longer over the water, then stand 2 m above the ground there
    const bank = await page.evaluate(async ({ x, z }) => {
      const u = window.__ug, VE = u.VERTICAL_EXAGGERATION, frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      for (let dx = 4; dx <= 400; dx += 4) {
        const gy = u.getTerrainMeshSurfaceY({ x: x + dx, z });
        if (gy == null) continue;
        u.camera.position.set(x + dx, gy + 2 * VE, z); u.controls.target.set(x + dx + 50, gy + 2 * VE, z); u.controls.update();
        await frame();
        if (!u.audio.state.inWater && u.audio.state.altM > 1 && u.audio.state.altM < 3) return { dx, w: u.audio.state.w };
      }
      return null;
    }, pt);
    expect(bank, 'found the bank').not.toBeNull();
    r = await read();
    console.log('R1 water bank', JSON.stringify({ bank, inWater: r.s.inWater, w: r.s.w, h: r.s.altM, w1: r.t.w1 }));
    expect(r.s.inWater).toBe(false);
    expect(r.t.w1, 'at the water edge the river is heard').toBeGreaterThan(0.3);
  });
});

/** Unmute with the place pinned by audio.drive; resolves with the ctx time of the Unmute. */
async function startDriven(page, place) {
  await routeFixtures(page);
  await bootAudio(page);
  await page.evaluate((p) => { window.__ug.sim.paused = true; window.__ug.audio.drive({ greenery: 0, hour: 12, ...p }); }, place);
  await unmute(page);
  await page.waitForFunction(() => window.__ug.audio.tap?.enabled && window.__ug.audio.ctxState === 'running' && window.__ug.audio.fade > 0.99, null, { timeout: 12000 });
  return page.evaluate(() => window.__ug.audio.unmuteAt);
}
const shotsOf = (page, id) => page.evaluate((id) => window.__ug.audio.beds.shotLog.filter((s) => s.id === id).map((s) => s.t), id);
const waitShots = (page, id, n, timeout) => page.waitForFunction(({ id, n }) => window.__ug.audio.beds.shotLog.filter((s) => s.id === id).length >= n, { id, n }, { timeout });

test.describe('finding 2: the scheduled spots and drips fire, inside the design intervals', () => {
  test('a car in the street by day: the first 28 to 53 s after Unmute', async ({ page }) => {
    const u0 = await startDriven(page, { altM: 1.5, chalkDepthM: 100 });
    await waitShots(page, 'spot-car', 1, 62000);
    const [t] = await shotsOf(page, 'spot-car');
    console.log('R1 first car at Unmute +', (t - u0).toFixed(2));
    expect(t - u0).toBeGreaterThanOrEqual(3 + 25 - 1); expect(t - u0).toBeLessThanOrEqual(3 + 50 + 2);
  });
  test('birds over greenery by day: the first 9 to 17 s after Unmute, the next 6 to 14 s later', async ({ page }) => {
    const u0 = await startDriven(page, { altM: 1.5, chalkDepthM: 100, greenery: 1 });
    await waitShots(page, 'spot-birds', 2, 50000);
    const ts = await shotsOf(page, 'spot-birds');
    console.log('R1 birds at Unmute +', ts.map((t) => (t - u0).toFixed(2)).join(', '));
    expect(ts[0] - u0).toBeGreaterThanOrEqual(3 + 6 - 1); expect(ts[0] - u0).toBeLessThanOrEqual(3 + 14 + 2);
    expect(ts[1] - ts[0]).toBeGreaterThanOrEqual(6 - 0.2); expect(ts[1] - ts[0]).toBeLessThanOrEqual(14 + 0.2);
  });
  test('chalk drips below c = 3 m: the first 15 to 43 s after Unmute', async ({ page }) => {
    const u0 = await startDriven(page, { altM: -110, chalkDepthM: 100 });
    await waitShots(page, 'u5-drips', 1, 62000);
    const [t] = await shotsOf(page, 'u5-drips');
    console.log('R1 first drip at Unmute +', (t - u0).toFixed(2));
    expect(t - u0).toBeGreaterThanOrEqual(3 + 12 - 1); expect(t - u0).toBeLessThanOrEqual(3 + 40 + 2);
  });
});

test.describe('finding 4: no one-shot in the first 3 s after Unmute, footsteps included (acceptance Q2)', () => {
  test.skip(!haveRealAssets(), 'the footsteps are recordings: they need public/audio');
  test('walk, mute, Unmute while still walking: the first step is at least 3 s after Unmute', async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const h = api(page);
    await h.boot('/?fast=1&buildings=baked&outlines=0');
    await page.waitForFunction(() => window.__ug.modes.ctx.tubeRoutes?.size > 11, null, { timeout: 180000 });
    await h.activatePedestrian();
    await page.evaluate(() => { document.getElementById('hudDetails').open = true; });
    await page.locator('#audioMute').click();
    await page.waitForFunction(() => window.__ug.audio.ctxState === 'running' && window.__ug.audio.fade > 0.99, null, { timeout: 15000 });
    await page.waitForFunction(() => window.__ug.audio.ledger?.fetched > 20, null, { timeout: 20000 });
    await h.ev(() => window.__ug.modes.registry.get('pedestrian').place(164.9, -2507.9, { yaw: 0 }));
    await h.wait(3000);
    await h.keysDown('w');
    await page.waitForFunction(() => window.__ug.modes.sfx.debug().counts.steps >= 4, null, { timeout: 20000 });
    const steps = () => page.evaluate(() => window.__ug.modes.sfx.debug().log.filter((e) => e.kind === 'steps').map((e) => e.t));
    // a quick mute and Unmute (the buffers are still held, which is how the old build stepped at +0.1 s), then a full one (decoded again)
    for (const pauseMs of [200, 1500]) {
      await page.locator('#audioMute').click();
      await sleep(pauseMs);
      await page.locator('#audioMute').click();
      const u0 = await page.evaluate(() => window.__ug.audio.unmuteAt);
      await sleep(7000);
      const ts = (await steps()).filter((t) => t >= u0);
      console.log(`R1 steps after an Unmute (mute ${pauseMs} ms): first at +${ts.length ? (ts[0] - u0).toFixed(3) : 'none'} s, ${ts.length} steps in 7 s`);
      expect(ts.length, 'the walker steps once the 3 s are over').toBeGreaterThan(2);
      expect(ts[0] - u0, 'no step in the first 3 s').toBeGreaterThanOrEqual(3);
    }
    await h.releaseKeys();
    await page.close();
  });
});

// ── finding 9: the train voice ceiling counts the voices that are fading out (acceptance T2: 3 + 1 on a phone, 5 + 1 on a desktop) ──
const { defaultBrowserType, ...IPHONE } = devices['iPhone 15 Pro Max'];
for (const [variant, cap] of [['desktop', 6], ['phone', 4]]) {
  test(`T2 ceiling, ${variant}: ten trains, the nearer group swapped every 0.75 s: never more than ${cap} running train sources (independent spy)`, async ({ browser }) => {
    const ctx = await browser.newContext(variant === 'phone' ? { ...IPHONE } : { viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    // a source is running from start() until stop() is called (now) or it ends: the page's own bookkeeping is not used
    await page.addInitScript(() => {
      window.__live = new Set();
      const P = AudioBufferSourceNode.prototype, start = P.start, stop = P.stop;
      P.start = function (...a) { window.__live.add(this); this.addEventListener('ended', () => window.__live.delete(this)); return start.apply(this, a); };
      P.stop = function (...a) { if (!(a[0] > this.context.currentTime + 0.001)) window.__live.delete(this); return stop.apply(this, a); };
    });
    await routeFixtures(page);
    await bootAudio(page);
    await page.evaluate(() => { window.__ug.sim.paused = true; window.__ug.audio.drive({ x: 100, y: 20, z: 100, altM: 1.5, chalkDepthM: 200, pedPhase: 0, mode: 'deity', hour: 12, greenery: 0 }); });
    await unmute(page);
    await page.waitForFunction(() => window.__ug.audio.tap?.enabled && window.__ug.audio.fade > 0.99, null, { timeout: 12000 });
    await page.waitForFunction(() => window.__ug.audio.trains?.residentRolls.t2, null, { timeout: 15000 });
    await sleep(3000);
    const r = await page.evaluate(async () => {
      const a = window.__ug.audio, roll = a.parts.bank.entries.get('t2-open-roll').buffer;
      const ts = Array.from({ length: 10 }, (_, i) => ({ id: 'churn-' + i, kind: 'surface', line: 'northern', tunnel: false, halfLen: 20, x: 100, y: 20, z: i < 5 ? 150 + i * 2 : 300 + i * 2 }));
      a.parts.trains.setTestTrains(ts, true);
      const sleepMs = (ms) => new Promise((res) => setTimeout(res, ms));
      let maxRolls = 0, maxVoices = 0, sampled = 0, voiceMax = 0;
      const sample = () => {
        let n = 0; for (const s of window.__live) if (s.buffer === roll) n++;
        maxRolls = Math.max(maxRolls, n); sampled++;
        const d = a.trains; voiceMax = Math.max(voiceMax, d.voices.length); maxVoices = Math.max(maxVoices, d.stats.maxVoices);
      };
      const iv = setInterval(sample, 20);
      for (let group = 0; group < 14; group++) {
        for (let i = 0; i < 10; i++) ts[i].z = ((i < 5) === (group % 2 === 0) ? 150 : 300) + i * 2;
        for (let n = 0; n < 30; n++) { for (const t of ts) t.x += 0.5; await sleepMs(25); }
      }
      clearInterval(iv);
      const d = a.trains;
      return { maxRolls, maxVoices, voiceMax, sampled, stats: d.stats, phone: d.phone, cap: d.cap };
    });
    console.log(`R1 T2 ${variant}`, JSON.stringify(r));
    expect(r.phone).toBe(variant === 'phone');
    expect(r.sampled).toBeGreaterThan(300);
    expect(r.voiceMax, 'the spy saw voices in use').toBeGreaterThanOrEqual(variant === 'phone' ? 3 : 5);
    expect(r.maxRolls, 'running train sources, selected plus fading').toBeLessThanOrEqual(cap);
    expect(r.maxVoices, 'the engine statistic counts the fading ones too').toBeLessThanOrEqual(cap);
    expect(r.stats.assigns).toBeGreaterThan(10);
    await ctx.close();
  });
}
