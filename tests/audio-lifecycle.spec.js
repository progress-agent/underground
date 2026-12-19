// audio-lifecycle.spec.js: acceptance Q1 (nothing before Unmute) and M3 (mute, volume, hidden tab, mode switches), sprint 19Dec26s.
import { test, expect, devices } from '@playwright/test';
import { boot, unmute, routeFixtures, spyAudio, FIX_URL, sleep } from './helpers/audio-fixtures.js';

const { defaultBrowserType, ...IPHONE } = devices['iPhone 15 Pro Max'];

async function clickAbout(page, touch) {
  const vp = page.viewportSize();
  for (let i = 0; i < 6; i++) {
    if (touch) await page.touchscreen.tap(vp.width * 0.5, vp.height * 0.55 + i * 6);
    else await page.mouse.click(vp.width * 0.5, vp.height * 0.55 + i * 6);
    await page.keyboard.press('KeyW'); await page.keyboard.press('Space'); await page.keyboard.press('KeyE');
    await sleep(400);
  }
}

for (const variant of ['desktop', 'phone']) {
  test(`Q1 nothing before Unmute (${variant}): no context, no request to /audio/, then the Unmute click creates it`, async ({ browser }) => {
    const opts = variant === 'phone' ? { ...IPHONE } : { viewport: { width: 1280, height: 800 } };
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const fixtureLog = [], requests = [];
    page.on('request', (r) => { const p = new URL(r.url()).pathname; if (p.startsWith('/audio/') || p.startsWith('/audio-fx/')) requests.push(p); });
    await spyAudio(page);
    await routeFixtures(page, fixtureLog);
    await boot(page);
    // 30 s of clicks, keys and touches after landing
    const t0 = Date.now();
    while (Date.now() - t0 < 30000) await clickAbout(page, variant === 'phone');
    const before = await page.evaluate(() => ({ ac: window.__ac, a: { unlocked: window.__ug.audio.unlocked, ctx: window.__ug.audio.ctxState, led: window.__ug.audio.ledger } }));
    expect(before.ac.contexts).toBe(0);
    expect(before.ac.sourcesStarted).toBe(0);
    expect(before.a.unlocked).toBe(false);
    expect(before.a.ctx).toBeNull();
    expect(requests, 'no request to an audio path before Unmute').toEqual([]);
    // the real click on the HUD's Unmute is the unlock
    await unmute(page);
    await page.waitForFunction(() => window.__ug.audio.ctxState === 'running', null, { timeout: 5000 });
    await page.waitForFunction(() => (window.__ug.audio.ledger?.fetched ?? 0) > 5, null, { timeout: 15000 });
    const after = await page.evaluate(() => ({ ac: window.__ac, label: document.getElementById('audioMute').textContent, state: window.__ug.audio.engineState, muted: window.__ug.audio.muted }));
    expect(after.ac.contexts).toBe(1);
    expect(after.label).toBe('Mute');
    expect(after.state).toBe('on');
    expect(requests.some(u => u.endsWith('/index.json'))).toBe(true);
    await ctx.close();
  });
}

test.describe('M3 lifecycle', () => {
  test('mute fades 0.4 s then stops the loops; volume and mute are separate; unmute restores', async ({ page }) => {
    await routeFixtures(page); await spyAudio(page);
    await boot(page);
    await unmute(page);
    await page.waitForFunction(() => window.__ug.audio.ctxState === 'running' && window.__ug.audio.voices >= 2, null, { timeout: 20000 });
    await sleep(3000);
    const on = await page.evaluate(() => ({ fade: window.__ug.audio.fade, voices: window.__ug.audio.voices, nodes: window.__ug.audio.nodes }));
    expect(on.fade).toBeGreaterThan(0.99);
    // mute
    await page.locator('#audioMute').click();
    await sleep(120);
    const mid = await page.evaluate(() => window.__ug.audio.fade);
    expect(mid).toBeLessThan(1);
    await sleep(700);
    const off = await page.evaluate(() => ({ fade: window.__ug.audio.fade, voices: window.__ug.audio.voices, held: window.__ug.audio.ledger.held, label: document.getElementById('audioMute').textContent }));
    expect(off.fade).toBe(0);
    expect(off.voices, 'loops stopped after the fade').toBe(0);
    expect(off.held, 'decoded audio released while muted').toBe(0);
    expect(off.label).toBe('Unmute');
    // volume while muted must not unmute it
    await page.evaluate(() => { const s = document.getElementById('audioVolume'); s.disabled = false; s.value = 30; s.dispatchEvent(new Event('input')); });
    await sleep(200);
    expect(await page.evaluate(() => window.__ug.audio.fade)).toBe(0);
    // unmute again: the curve restarts from silence
    await page.locator('#audioMute').click();
    await sleep(300);
    expect(await page.evaluate(() => window.__ug.audio.fade)).toBeLessThan(0.1);
    await page.waitForFunction(() => window.__ug.audio.fade > 0.99, null, { timeout: 6000 });
  });

  test('hidden tab: silent within 0.5 s, suspended; returns to the last choice; a muted player stays muted', async ({ page }) => {
    await routeFixtures(page);
    await boot(page);
    await unmute(page);
    await page.waitForFunction(() => window.__ug.audio.fade > 0.99, null, { timeout: 8000 });
    // hide: dispatch the real event path (visibilitychange with document.hidden forced)
    const hide = (h) => page.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      document.dispatchEvent(new Event('visibilitychange'));
    }, h);
    await hide(true);
    await sleep(500);
    expect(await page.evaluate(() => window.__ug.audio.fade)).toBe(0);
    await sleep(400);
    expect(await page.evaluate(() => window.__ug.audio.ctxState)).toBe('suspended');
    // volume changed while hidden must not break the return
    await page.evaluate(() => { const s = document.getElementById('audioVolume'); s.value = 40; s.dispatchEvent(new Event('input')); });
    await hide(false);
    await page.waitForFunction(() => window.__ug.audio.ctxState === 'running' && window.__ug.audio.fade > 0.99, null, { timeout: 5000 });
    // now muted, hide, return: still muted
    await page.locator('#audioMute').click();
    await sleep(800);
    await hide(true); await sleep(600); await hide(false); await sleep(1200);
    const st = await page.evaluate(() => ({ fade: window.__ug.audio.fade, muted: window.__ug.audio.muted, voices: window.__ug.audio.voices }));
    expect(st.muted).toBe(true); expect(st.fade).toBe(0); expect(st.voices).toBe(0);
  });

  test('twenty mode switches: node and voice counts stable (plus or minus 2)', async ({ page }) => {
    await routeFixtures(page);
    await boot(page);
    await unmute(page);
    await page.waitForFunction(() => window.__ug.audio.fade > 0.99, null, { timeout: 8000 });
    await page.evaluate(() => { const m = window.__ug.modes; m.activate('drone'); m.activate('deity'); }); // builds the mode SFX graph once
    await sleep(1500);
    const base = await page.evaluate(() => ({ n: window.__ug.audio.nodes, v: window.__ug.audio.voices }));
    for (let i = 0; i < 10; i++) {
      await page.evaluate(() => { window.__ug.modes.activate('drone'); });
      await sleep(150);
      await page.evaluate(() => { window.__ug.modes.activate('deity'); });
      await sleep(150);
    }
    await sleep(1500);
    const end = await page.evaluate(() => ({ n: window.__ug.audio.nodes, v: window.__ug.audio.voices }));
    expect(Math.abs(end.n - base.n)).toBeLessThanOrEqual(2);
    expect(Math.abs(end.v - base.v)).toBeLessThanOrEqual(2);
  });

  // ── fix round 1, finding 3: after a mute no source is left running (acceptance M3), seen by a spy of our own ──
  /** Every OscillatorNode and AudioBufferSourceNode that has been start()ed and has not yet fired 'ended'. */
  const spySources = (page) => page.addInitScript(() => {
    window.__live = new Set();
    for (const P of [OscillatorNode.prototype, AudioBufferSourceNode.prototype]) {
      const start = P.start;
      P.start = function (...a) {
        window.__live.add(this);
        this.addEventListener('ended', () => window.__live.delete(this));
        return start.apply(this, a);
      };
    }
  });
  const running = (page) => page.evaluate(() => {
    const out = { osc: 0, buf: 0, loops: 0 };
    for (const n of window.__live) { if (n instanceof OscillatorNode) out.osc++; else { out.buf++; if (n.loop) out.loops++; } }
    return { ...out, voices: window.__ug.audio.voices, held: window.__ug.audio.ledger.held, nodes: window.__ug.audio.nodes };
  });

  test('M3 the jetpack\'s 42 Hz tone exists only while the jetpack sounds; a mute leaves no source running and no decoded audio held', async ({ page }) => {
    await spySources(page); await routeFixtures(page);
    await boot(page);
    await page.evaluate(() => window.__ug.audio.drive({ altM: 1.5, chalkDepthM: 100, hour: 12, greenery: 0 }));
    await unmute(page);
    await page.waitForFunction(() => window.__ug.audio.fade > 0.99, null, { timeout: 8000 });
    await page.evaluate(() => window.__ug.modes.sfx.jetpack(0));   // builds the mode graph
    await sleep(1500);
    expect((await running(page)).osc, 'no tone before the jetpack fires').toBe(0);
    await page.evaluate(() => window.__ug.modes.sfx.jetpack(1));
    await sleep(700);
    const on = await running(page);
    expect(on.osc, 'the tone while the jetpack sounds').toBe(1);
    await page.evaluate(() => window.__ug.modes.sfx.jetpack(0));
    await sleep(1500);
    expect((await running(page)).osc, 'taken down once the jetpack is quiet').toBe(0);
    await page.evaluate(() => window.__ug.modes.sfx.jetpack(1));
    await sleep(700);
    const before = await running(page);
    expect(before.osc).toBe(1); expect(before.buf, 'the beds are running too').toBeGreaterThan(0);
    await page.locator('#audioMute').click();
    await sleep(1000);
    const off = await running(page);
    console.log('R1 jetpack mute +1 s', JSON.stringify(off));
    expect(off.osc, 'tone stopped').toBe(0);
    expect(off.buf, 'no buffer source left running').toBe(0);
    expect(off.voices).toBe(0);
    expect(off.held, 'decoded audio released').toBe(0);
  });

  test('M3 unmuted in the chalk: the rumble\'s looping source stops on mute and its buffer is released', async ({ page }) => {
    await spySources(page); await routeFixtures(page);
    await boot(page);
    await page.evaluate(() => window.__ug.audio.drive({ altM: -120, chalkDepthM: 100, hour: 12, greenery: 0 }));
    await unmute(page);
    await page.waitForFunction(() => window.__ug.audio.beds?.rumbles >= 1, null, { timeout: 15000 });
    await sleep(500);
    const before = await running(page);
    expect(before.loops, 'looping sources running (beds and the rumble)').toBeGreaterThan(0);
    expect(before.held).toBeGreaterThan(0);
    await page.locator('#audioMute').click();
    await sleep(1000);
    const off = await running(page);
    console.log('R1 chalk mute +1 s', JSON.stringify({ before, off }));
    expect(off.buf, 'no source left running').toBe(0);
    expect(off.osc).toBe(0);
    expect(off.voices).toBe(0);
    expect(off.held, 'decoded audio released (the rumble held t1-tunnel-roll)').toBe(0);
  });
});
