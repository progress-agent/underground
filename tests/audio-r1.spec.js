// audio-r1.spec.js: fix round 1 of the Audio sprint (19Dec26s), after the independent check's HOLD. Each test names the finding it closes.
// Fixtures stand in for the recordings; with the real assets in public/audio, run with UG_REAL_AUDIO=1.
import { test, expect } from '@playwright/test';
import { boot, unmute, routeFixtures, sleep, haveRealAssets } from './helpers/audio-fixtures.js';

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
