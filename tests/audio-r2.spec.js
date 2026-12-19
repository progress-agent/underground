// audio-r2.spec.js: fix round 2 of the Audio sprint (19Dec26s), after check 2's HOLD on acceptance T2. Design: sound-design.md s5c.
// The ceiling is on every running train source, the pass-by included: 6 desktop, 4 phone. Fixtures stand in for the recordings;
// with the real assets in public/audio, run with UG_REAL_AUDIO=1.
import { test, expect, devices } from '@playwright/test';
import { boot, unmute, routeFixtures, haveRealAssets, sleep } from './helpers/audio-fixtures.js';

const REAL = !!process.env.UG_REAL_AUDIO && haveRealAssets();
const bootAudio = (page) => (REAL ? boot(page, '/?skipintro=1') : boot(page));
const { defaultBrowserType, ...IPHONE } = devices['iPhone 15 Pro Max'];

// An independent spy on the audio clock: a source runs from the time it was scheduled to start until the time it was scheduled
// to stop (or it ended). A newcomer queued to start as a 20 ms cut ends is not counted alongside the voice it replaces.
const SPY = () => {
  window.__srcs = new Set();
  const P = AudioBufferSourceNode.prototype, start = P.start, stop = P.stop;
  P.start = function (when = 0, ...rest) {
    this.__t0 = Math.max(this.context.currentTime, when || 0); this.__t1 = Infinity; window.__srcs.add(this);
    this.addEventListener('ended', () => { this.__t1 = Math.min(this.__t1, this.context.currentTime); });
    return start.call(this, when, ...rest);
  };
  P.stop = function (when = 0) { this.__t1 = Math.min(this.__t1, Math.max(this.context.currentTime, when || 0)); return stop.call(this, when); };
};

for (const [variant, cap] of [['desktop', 6], ['phone', 4]]) {
  test(`T2 with the pass-by, ${variant}: a near pass fired within one fade of a change of nearest group stays at ${cap} train sources or fewer`, async ({ browser }) => {
    const ctx = await browser.newContext(variant === 'phone' ? { ...IPHONE } : { viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.addInitScript(SPY);
    await routeFixtures(page);
    await bootAudio(page);
    await page.evaluate(() => { window.__ug.sim.paused = true; window.__ug.audio.drive({ x: 100, y: 20, z: 100, altM: 1.5, chalkDepthM: 200, pedPhase: 0, mode: 'deity', hour: 12, greenery: 0 }); });
    await unmute(page);
    await page.waitForFunction(() => window.__ug.audio.tap?.enabled && window.__ug.audio.fade > 0.99, null, { timeout: 12000 });
    await page.waitForFunction(() => { const b = window.__ug.audio.parts.bank.entries; return b.get('t2-open-roll')?.buffer && b.get('t3-passby')?.buffer; }, null, { timeout: 20000 });
    await sleep(3500);   // past the 3 s event gate, so the pass-by may fire
    const r = await page.evaluate(async () => {
      const a = window.__ug.audio, bank = a.parts.bank, roll = bank.entries.get('t2-open-roll').buffer, pass = bank.entries.get('t3-passby').buffer;
      const t3Before = a.trains.stats.t3;
      // the checker's case (check 2): five trains 45 to 53 m off, five far; mid-approach the far five swap in at 5 to 11 m
      const ts = Array.from({ length: 10 }, (_, i) => ({ id: 'cap-' + i, kind: 'surface', line: 'northern', tunnel: false, halfLen: 20, x: -100, y: 20, z: i < 5 ? 145 + i * 2 : 300 + i * 2 }));
      a.parts.trains.setTestTrains(ts, true);
      let max = 0, at = null, samples = 0;
      const iv = setInterval(() => {
        let rolls = 0, passes = 0;
        for (const s of window.__srcs) {
          const now = s.context.currentTime;
          if (now < s.__t0 || now >= s.__t1) continue;
          if (s.buffer === roll) rolls++; else if (s.buffer === pass) passes++;
        }
        samples++;
        if (rolls + passes > max) { max = rolls + passes; at = { rolls, passes, t: a.now }; }
      }, 5);
      for (let i = 0; i < 230; i++) {
        for (const t of ts) t.x += 1;
        if (i === 158) for (let j = 0; j < 10; j++) ts[j].z = j < 5 ? 300 + j * 2 : 105 + (j - 5) * 1.5;
        await new Promise((res) => setTimeout(res, 50));
      }
      clearInterval(iv);
      const st = a.trains.stats;
      return { max, at, samples, t3: st.t3 - t3Before, roomCuts: st.roomCuts, t3NoRoom: st.t3NoRoom, maxVoices: st.maxVoices, phone: a.trains.phone };
    });
    console.log(`R2 T2 ${variant}`, JSON.stringify(r));
    expect(r.phone).toBe(variant === 'phone');
    expect(r.samples).toBeGreaterThan(1000);
    expect(r.t3, 'the pass-by fired').toBeGreaterThanOrEqual(1);
    expect(r.t3NoRoom, 'no pass-by went without a place').toBe(0);
    expect(r.max, `running train sources, pass-by included (worst ${JSON.stringify(r.at)})`).toBeLessThanOrEqual(cap);
    expect(r.maxVoices, 'the engine statistic counts the pass-by too').toBeLessThanOrEqual(cap);
    await ctx.close();
  });
}
