// audio-levels.spec.js: acceptance Q2 (fade from silence), Q3 (no white noise), Q4 (street bed level), sprint 19Dec26s.
// The state the engine hears is set through __ug.audio.drive() so each place is exact; the camera is not moved.
// Fixtures stand in for recordings (tests/fixtures/audio); with real assets in public/audio, run with UG_REAL_AUDIO=1.
import { test, expect } from '@playwright/test';
import { boot, unmute, routeFixtures, sleep, haveRealAssets } from './helpers/audio-fixtures.js';
import { UNMUTE_S, unmuteGain } from '../src/audio/curves.js';

// The master gain the engine schedules t seconds after Unmute: the curve is laid down as 25 linear segments (engine.js unmuteCurve).
const SEG = 25;
const scheduledUnmuteGain = (t) => { const d = UNMUTE_S / SEG, i = Math.min(SEG - 1, Math.floor(t / d)), g0 = unmuteGain(i * d), g1 = unmuteGain((i + 1) * d); return g0 + (g1 - g0) * Math.min(1, (t - i * d) / d); };

const REAL = !!process.env.UG_REAL_AUDIO && haveRealAssets();
const bootAudio = (page) => (REAL ? boot(page, '/?skipintro=1') : boot(page));

const PLACES = {
  street: { altM: 1, hour: 12 },
  m300: { altM: 300, hour: 12 },
  tunnel: { altM: -30, pedPhase: 1, mode: 'pedestrian', hour: 12, chalkDepthM: 100 },
  chalk: { altM: -110, chalkDepthM: 100, hour: 12 },
};

async function unmuteAt(page, place) {
  await page.evaluate((p) => window.__ug.audio.drive({ greenery: 0, ...p }), place); // greenery is read from the ground now (Lane F): pinned off here
  await unmute(page);
  await page.waitForFunction(() => window.__ug.audio.parts?.trains?.setTestTrains([], true) !== false && !!window.__ug.audio.parts?.trains, null, { timeout: 8000 });   // the beds alone: no live train in the chalk (trains have their own spec)
  await page.waitForFunction(() => window.__ug.audio.tap?.enabled && window.__ug.audio.ctxState === 'running', null, { timeout: 8000 });
}

test.describe('Q2 fade from silence', () => {
  for (const [name, place] of Object.entries(PLACES)) {
    test(`Q2 ${name}`, async ({ page }) => {
      await routeFixtures(page);
      await bootAudio(page);
      await unmuteAt(page, place);
      await sleep(11500);
      const r = await page.evaluate(() => {
        const t = window.__ug.audio.tap, a = window.__ug.audio;
        const rms = (x) => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return 10 * Math.log10(Math.max(s / Math.max(1, x.length), 1e-20)); };
        const first = t.sinceUnmute(0, 0.5), early = t.sinceUnmute(0, 2.5), settle = t.sinceUnmute(3.0, 4.0), steady = t.sinceUnmute(8, 11);
        return {
          firstRms: rms(first), samples: first.length, lead: t.t0 - a.unmuteAt, sr: t.sampleRate(), high: t.perWindow(0, 0.1, 0, early).map(w => w.high),
          settleRms: rms(settle), steadyRms: rms(steady), shots: a.beds.shotLog.filter(s => s.t - a.unmuteAt < 3).map(s => s.id),
        };
      });
      // The tap is made with the context at Unmute, so its first block lands a block or two later (85 to 107 ms seen). What it missed is
      // covered only if the gain there could not carry anything over -50 dBFS: a full-scale source times the scheduled gain at the lead.
      const leadDb = 20 * Math.log10(Math.max(scheduledUnmuteGain(Math.max(0, r.lead)), 1e-9));
      expect(leadDb, `tap starts ${(r.lead * 1000).toFixed(0)} ms after Unmute, where the gain is ${leadDb.toFixed(1)} dB`).toBeLessThanOrEqual(-50);
      expect(r.samples, 'every sample from the tap start to 0.5 s').toBeGreaterThanOrEqual(Math.floor((0.5 - Math.max(0, r.lead)) * r.sr) - 1);
      expect(r.firstRms, 'first 500 ms under -50 dBFS').toBeLessThanOrEqual(-50);
      for (const h of r.high) expect(h, 'no 100 ms window above -50 dBFS in 4 to 16 kHz').toBeLessThanOrEqual(-50);
      expect(Math.abs(r.settleRms - r.steadyRms), `bed reaches its level by 3 to 4 s (steady ${r.steadyRms.toFixed(1)})`).toBeLessThanOrEqual(name === 'chalk' ? 8 : 1.0); // the chalk's one-shot-free level is the rumble swelling from 1 s: it moves by design, the air beneath it (-46) is checked in L3b
      expect(r.shots, 'no one-shot in the first 3 s').toEqual([]);
    });
  }
});

test('Q3 no white noise at street rest; Q4 level -36 plus or minus 2 over 10 s; night 4 dB lower', async ({ page }) => {
  await routeFixtures(page);
  await bootAudio(page);
  await unmuteAt(page, PLACES.street);
  await sleep(14500);
  const m = await page.evaluate(() => {
    const t = window.__ug.audio.tap, a = window.__ug.audio;
    const q3 = t.sinceUnmute(3, 5), q4 = t.sinceUnmute(3.5, 13.5);
    const low = (x) => bandOf(x, 150, 1000), high = (x) => bandOf(x, 4000, 16000);
    return { flat: t.flatnessOf(q3), low: t.bandOf(q3, 150, 1000), high: t.bandOf(q3, 4000, 16000), rms10: t.rmsOf(q4), state: a.beds.targets.s1 };
  });
  console.log('street', JSON.stringify(m));
  expect(m.flat, 'spectral flatness 200 Hz to 8 kHz').toBeLessThanOrEqual(0.30);
  expect(m.high, '4 to 16 kHz at least 20 dB under 150 Hz to 1 kHz').toBeLessThanOrEqual(m.low - 20);
  expect(m.rms10).toBeGreaterThanOrEqual(-38);
  expect(m.rms10).toBeLessThanOrEqual(-34);
  await page.evaluate(() => window.__ug.audio.drive({ altM: 1, hour: 2 }));
  await sleep(6000);
  const n = await page.evaluate(() => ({ rms: window.__ug.audio.tap.rmsDb(4, 0.5) }));
  console.log('night', JSON.stringify(n));
  expect(m.rms10 - n.rms, 'night 4 dB lower').toBeGreaterThan(3);
  expect(m.rms10 - n.rms).toBeLessThan(5);
});
