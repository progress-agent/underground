// audio-trains.spec.js: acceptance T1 to T4 and L5's combined pass (a train through the viewer), sprint 19Dec26s, Lane T.
// Synthetic trains (tests/helpers/audio-trains-harness.js) give exact geometry; the real fleets are checked in T3. Fixtures stand in
// for the recordings unless UG_REAL_AUDIO=1 (then public/audio is used and the level checks are the real ones).
import { test, expect, devices } from '@playwright/test';
import { boot, unmute, routeFixtures, sleep, haveRealAssets } from './helpers/audio-fixtures.js';
import { startScene, stopScene, sampleTrains, trainDebug, setMaster } from './helpers/audio-trains-harness.js';

const REAL = !!process.env.UG_REAL_AUDIO && haveRealAssets();
const { defaultBrowserType, ...IPHONE } = devices['iPhone 15 Pro Max'];
const db = (x) => 20 * Math.log10(Math.max(x, 1e-9));
const speedRate = (v, f) => f * (0.85 + 0.30 * Math.min(v, 22) / 22);

async function setup(page, { drive = {}, paused = true, url = null } = {}) {
  await routeFixtures(page);
  await (REAL ? boot(page, url ?? '/?skipintro=1') : boot(page, url ?? undefined));
  await page.evaluate(({ paused, drive }) => {
    window.__ug.sim.paused = paused; window.__ug.sim.timeScale = 1;
    window.__ug.audio.drive({ x: 100, z: 100, y: 20, altM: 1.5, chalkDepthM: 200, pedPhase: 0, mode: 'deity', hour: 12, ...drive });
  }, { paused, drive });
  await unmute(page);
  await page.waitForFunction(() => window.__ug.audio.tap?.enabled && window.__ug.audio.ctxState === 'running' && window.__ug.audio.fade > 0.99, null, { timeout: 12000 });
  await page.waitForFunction(() => { const d = window.__ug.audio.trains; return d && d.residentRolls.t2; }, null, { timeout: 15000 });
  await sleep(3000);
}
const settle = (ms = 700) => sleep(ms);
const cand = (d, id) => d.candidates.find((c) => c.id === id);
const L = { x: 100, y: 20, z: 100 };
const trueDist = (t, l) => Math.hypot(t[0] - l.x, t[1] - l.y, t[2] - l.z);

test.describe('trains, desktop', () => {
  let page;
  test.beforeAll(async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('PAGEERR', e.message));
    await setup(page);
  });
  test.afterAll(async () => { await page?.context().close(); });
  test.afterEach(async () => { await stopScene(page); });

  test('T1 acoustic frame: listener to train distance is the true distance (1%), above and below ground, at Master 1.1 and 10', async () => {
    const rows = [];
    for (const master of [1.1, 10]) {
      expect(await setMaster(page, master)).toBeCloseTo(master, 5);
      for (const sep of [10, 40, 100, 300]) {
        // listener at the street, the train in a bore `sep` m below and 30 m east, 40 m south
        await startScene(page, { listener: { ...L, altM: 1.5, pedPhase: 0 }, trains: [{ id: 'test-a', kind: 'tube', tunnel: true, pos: [L.x + 30, L.y - sep, L.z + 40], vel: [0, 0, 0] }], follow: -1 });
        await settle();
        let d = await trainDebug(page);
        rows.push({ master, sep, where: 'street over bore', got: cand(d, 'test-a')?.distance, want: trueDist([L.x + 30, L.y - sep, L.z + 40], L) });
        // listener underground in clay, the train on open track `sep` m above and 60 m west
        await startScene(page, { listener: { ...L, altM: -(sep + 5), pedPhase: 0 }, trains: [{ id: 'test-b', kind: 'surface', tunnel: false, pos: [L.x - 60, L.y + sep, L.z], vel: [0, 0, 0] }], follow: -1 });
        await settle();
        d = await trainDebug(page);
        rows.push({ master, sep, where: 'clay under open track', got: cand(d, 'test-b')?.distance, want: trueDist([L.x - 60, L.y + sep, L.z], L) });
      }
    }
    await setMaster(page, 1.1);
    console.log('T1', JSON.stringify(rows.map((r) => [r.master, r.sep, r.where, r.got?.toFixed(3), r.want.toFixed(3)])));
    for (const r of rows) {
      expect(r.got, `${r.where} sep ${r.sep} master ${r.master}`).toBeDefined();
      expect(Math.abs(r.got - r.want) / r.want, `${r.where} sep ${r.sep} master ${r.master}`).toBeLessThanOrEqual(0.01);
    }
  });

  test('T1 real fleet: a real Tube train underground is measured from its canonical position in real metres', async () => {
    await page.waitForFunction(() => window.__ug.trainSystem.allTrains.length > 100, null, { timeout: 120000 });
    const r = await page.evaluate(async () => {
      const a = window.__ug.audio, VE = window.__ug.VERTICAL_EXAGGERATION, out = [];
      const all = window.__ug.trainSystem.allTrains;
      const picks = all.filter((t) => t.userData.lineId === 'northern' || t.userData.lineId === 'victoria' || t.userData.lineId === 'central').slice(0, 40);
      for (const t of picks) {
        const p = t.position;
        a.drive({ x: p.x + 20, z: p.z + 15, y: p.y / VE + 30, altM: 1.5, pedPhase: 0 });
        await new Promise((r) => setTimeout(r, 450));
        const d = a.trains, c = d.candidates.find((c) => c.id === t.userData.id);
        if (c && c.fleet === 'tube') out.push({ id: c.id, got: c.distance, want: Math.hypot(p.x + 20 - p.x, p.z + 15 - p.z, 30) });
        if (out.length >= 3) break;
      }
      return out;
    });
    console.log('T1 real', JSON.stringify(r));
    expect(r.length).toBeGreaterThan(0);
    for (const x of r) expect(Math.abs(x.got - x.want) / x.want).toBeLessThanOrEqual(0.01);
  });

  test('T2 fall-off: level falls monotonically with distance; a near pass is 12 dB over the bed; never more than 5 voices (desktop)', async () => {
    const gains = [];
    for (const d of [10, 40, 100, 200, 300, 400]) {
      await startScene(page, { listener: { ...L, altM: 1.5 }, trains: [{ id: 'test-a', kind: 'overground', line: 'weaver', tunnel: false, pos: [L.x - d, L.y, L.z], vel: [12, 0, 0] }], follow: 0 });
      await settle(900);
      const c = cand(await trainDebug(page), 'test-a');
      gains.push({ d, p: c?.predictedDb, gain: c?.gain, dist: c?.distance, speed: c?.speed });
    }
    console.log('T2 falloff', JSON.stringify(gains.map((g) => [g.d, g.dist?.toFixed(1), g.speed?.toFixed(1), g.gain?.toFixed(4), g.p?.toFixed(1)])));
    for (let i = 1; i < gains.length; i++) expect(gains[i].gain).toBeLessThan(gains[i - 1].gain);
    expect(gains[0].gain).toBeGreaterThan(0);
    // a crowd: twelve trains around the listener, all moving
    const crowd = Array.from({ length: 12 }, (_, i) => ({ id: `test-c${i}`, kind: i % 2 ? 'overground' : 'surface', line: 'weaver', tunnel: false, pos: [L.x + 20 + i * 15, L.y, L.z + (i % 3) * 10], vel: [0, 0, 12] }));
    await startScene(page, { listener: { ...L, altM: 1.5 }, trains: crowd, follow: -1 });
    let worst = 0;
    for (let i = 0; i < 12; i++) { await sleep(250); const d = await trainDebug(page); worst = Math.max(worst, d.voices.length + (d.secondRead ? 1 : 0)); }
    console.log('T2 crowd max voices', worst);
    expect(worst).toBeLessThanOrEqual(5);
    expect(worst).toBeGreaterThan(0);
    await stopScene(page);
    // near pass: 8 m abeam at 14 m/s; the output rises at least 12 dB over the bed
    await settle(1500);
    const bed = await page.evaluate(() => window.__ug.audio.tap.rmsDb(1.5, 0));
    await startScene(page, { listener: { ...L, altM: 1.5 }, trains: [{ id: 'test-n', kind: 'overground', line: 'weaver', tunnel: false, halfLen: 51, pos: [L.x - 80, L.y, L.z + 8], vel: [14, 0, 0] }], follow: -1 });
    const peak = await page.evaluate(() => new Promise((resolve) => { let m = -200; const iv = setInterval(() => { m = Math.max(m, window.__ug.audio.tap.rmsDb(0.4, 0)); }, 100); setTimeout(() => { clearInterval(iv); resolve(m); }, 14000); }));
    console.log('T2 near pass: bed', bed.toFixed(1), 'peak window', peak.toFixed(1), 'delta', (peak - bed).toFixed(1));
    expect(peak - bed).toBeGreaterThanOrEqual(12);
  });

  test('T3 through the viewer: one voice, T3 0.9 s before the nose and again at the tail, wide second read, beds duck, the old synth stays silent', async () => {
    // the Pedestrian in a bore, a Tube train running through him at 20 m/s along x
    const v = 20, hl = 51.8, x0 = L.x - hl - 60;
    const logFrom = await page.evaluate(() => window.__ug.audio.now);
    await startScene(page, { listener: { ...L, altM: -20, pedPhase: 1, mode: 'pedestrian' }, trains: [{ id: 'test-t', kind: 'tube', tunnel: true, halfLen: hl, pos: [x0, L.y, L.z], vel: [v, 0, 0] }], follow: -1, watch: true, sfxTunnel: [1, 1] });
    const samples = await sampleTrains(page, 11500, 50);
    const T = await page.evaluate(() => ({ nose: window.__tt.nose, tail: window.__tt.tail }));
    const d = await trainDebug(page);
    const log = d.t3.log.filter((e) => e.at >= logFrom);
    console.log('T3 through: nose', T.nose?.toFixed(2), 'tail', T.tail?.toFixed(2), 'log', JSON.stringify(log.map((e) => [e.why, e.at.toFixed(2), e.gain.toFixed(2), e.offset])));
    const nose = log.find((e) => e.why === 'nose'), tail = log.find((e) => e.why === 'tail');
    expect(T.nose).not.toBeNull(); expect(nose, 'T3 at the nose').toBeDefined(); expect(tail, 'T3 at the tail').toBeDefined();
    expect(T.nose - nose.at).toBeGreaterThanOrEqual(0.65); expect(T.nose - nose.at).toBeLessThanOrEqual(1.0);
    expect(tail.at - T.tail).toBeGreaterThanOrEqual(-0.15); expect(tail.at - T.tail).toBeLessThanOrEqual(0.35);
    expect(tail.offset).toBe(0.5); expect(db(tail.gain)).toBeCloseTo(-4, 0);
    expect(log.filter((e) => e.why === 'nose').length).toBe(1);
    const inside = samples.filter((s) => s.through && s.now > T.nose + 0.6 && s.now < T.tail - 0.3);
    expect(inside.length).toBeGreaterThan(10);
    for (const s of inside) {
      expect(s.voices.filter((x) => x.id === 'test-t').length, 'one voice for the train').toBe(1);
      expect(s.second, 'the second read').toBe(true);
      expect(s.voices[0].inside).toBe(true);
    }
    // the beds duck 6 dB for as long as the train overlaps the camera
    const ducked = inside.filter((s) => s.now > T.nose + 1.2);
    expect(ducked.length).toBeGreaterThan(5);
    for (const s of ducked) expect(s.duck).toBeLessThanOrEqual(-5.5);
    // the old synthesised voice is silent while the recordings run
    for (const s of samples.filter((s) => s.now > T.nose - 0.5 && s.now < T.tail + 0.5 && s.rush !== null)) expect(s.rush).toBeLessThan(0.01);
    // the suction after the tail: -4 dB for 2 s, then gone
    const after = samples.filter((s) => s.now > T.tail + 0.4 && s.now < T.tail + 1.6);
    expect(after.length).toBeGreaterThan(5);
    for (const s of after) expect(s.hooks.suctionDb).toBe(-4);
    const later = samples.filter((s) => s.now > T.tail + 2.6);
    expect(later.length).toBeGreaterThan(3);
    for (const s of later) expect(s.hooks.suctionDb).toBe(0);
    // the approach hook: the swell starts within 6 s of arrival
    const appr = samples.filter((s) => s.now < T.nose - 0.2 && s.hooks.approachS < 6);
    expect(appr.length).toBeGreaterThan(5);
  });

  test('T3 near pass: T3 fires 0.9 s before the nose of a train passing 8 m away, panning across; a train 30 m away gets none', async () => {
    const v = 14, hl = 51;
    await startScene(page, { listener: { ...L, altM: 1.5 }, trains: [{ id: 'test-p', kind: 'overground', line: 'weaver', halfLen: hl, pos: [L.x - hl - 45, L.y, L.z + 8], vel: [v, 0, 0] }], follow: -1, watch: true });
    await sleep(6500);
    let d = await trainDebug(page);
    const T = await page.evaluate(() => window.__tt.nose);
    const near = d.t3.log.filter((e) => e.why === 'near');
    console.log('T3 near', JSON.stringify(near), 'nose', T);
    expect(near.length).toBe(1);
    expect(near[0].gain).toBeCloseTo(5 / 8, 2);
    await stopScene(page);
    const before = d.t3.count;
    await startScene(page, { listener: { ...L, altM: 1.5 }, trains: [{ id: 'test-q', kind: 'overground', line: 'weaver', halfLen: hl, pos: [L.x - hl - 45, L.y, L.z + 30], vel: [v, 0, 0] }], follow: -1 });
    await sleep(6500);
    d = await trainDebug(page);
    expect(d.t3.count).toBe(before);
  });

  test('T4 buried trains: from the street a train 15 m below is at least 12 dB under the same train heard from inside its bore, at 220 Hz; Doppler within 5%', async () => {
    const v = 14;
    const run = async (listener, off) => {
      await startScene(page, { listener, trains: [{ id: 'test-u', kind: 'tube', tunnel: true, pos: [L.x - off[0], L.y - off[1], L.z], vel: [v, 0, 0] }], follow: 0 });
      await settle(2500);
      const rms = await page.evaluate(() => window.__ug.audio.tap.rmsDb(1.5, 0));
      const d = await trainDebug(page);
      return { c: cand(d, 'test-u'), v: d.voices.find((x) => x.id === 'test-u'), rms };
    };
    const street = await run({ ...L, altM: 1.5, pedPhase: 0 }, [0, 15]);
    const bore = await run({ ...L, altM: -15, pedPhase: 1, mode: 'pedestrian' }, [15, 0]);
    console.log('T4 street', JSON.stringify({ g: street.c.gain, lp: street.c.filter, d: street.c.distance, rms: street.rms }), 'bore', JSON.stringify({ g: bore.c.gain, lp: bore.c.filter, d: bore.c.distance, rms: bore.rms }));
    expect(street.c.distance).toBeCloseTo(15, 0); expect(bore.c.distance).toBeCloseTo(15, 0);
    expect(db(bore.c.gain) - db(street.c.gain)).toBeGreaterThanOrEqual(12);
    expect(street.c.filter).toBeLessThanOrEqual(300);
    expect(bore.c.filter).toBeGreaterThan(1000);
    expect(bore.rms - street.rms).toBeGreaterThanOrEqual(12);
    for (const x of [street, bore]) {
      const ratio = x.c.rate / speedRate(x.c.speed, 1);
      expect(ratio).toBeGreaterThanOrEqual(0.95 - 1e-3); expect(ratio).toBeLessThanOrEqual(1.05 + 1e-3);
    }
  });

  test('Doppler never leaves plus or minus 5%, approaching or receding, at any speed', async () => {
    const seen = [];
    for (const [vel, x0] of [[40, -300], [-40, 300], [90, -400], [6, -60]]) {
      await startScene(page, { listener: { ...L, altM: 1.5 }, trains: [{ id: 'test-d', kind: 'overground', line: 'weaver', tunnel: false, pos: [L.x + x0, L.y, L.z + 12], vel: [vel, 0, 0] }], follow: -1 });
      const s = await sampleTrains(page, 4000, 100);
      for (const x of s) { const c = x.cands.find((c) => c.id === 'test-d'); if (c && c.speed > 1) seen.push(c.rate / speedRate(c.speed, 0.9)); }
    }
    console.log('Doppler ratios min/max', Math.min(...seen).toFixed(4), Math.max(...seen).toFixed(4), 'n', seen.length);
    expect(seen.length).toBeGreaterThan(20);
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(0.95 - 1e-3); expect(Math.max(...seen)).toBeLessThanOrEqual(1.05 + 1e-3);
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.02); // it does move
  });

  test('chalk: trains are wet only, two voices at most, and the beds hear the voice age', async () => {
    const trains = Array.from({ length: 6 }, (_, i) => ({ id: `test-k${i}`, kind: 'tube', tunnel: true, pos: [L.x + 30 + i * 12, L.y - 5, L.z + 20], vel: [0, 0, 14] }));
    await startScene(page, { listener: { ...L, altM: -150, chalkDepthM: 100, pedPhase: 0, mode: 'deity' }, trains, follow: -1 });
    await sleep(3500);
    const d = await trainDebug(page);
    console.log('chalk', JSON.stringify(d.voices.map((v) => [v.id, v.gain, v.wet, v.filter.toFixed(0)])), 'cap', d.cap, 'age', d.hooks.chalkAge);
    expect(d.voices.length).toBeGreaterThan(0); expect(d.voices.length).toBeLessThanOrEqual(2); expect(d.cap).toBe(2);
    for (const v of d.voices) { expect(v.gain).toBe(0); expect(v.wet).toBeGreaterThan(0); expect(v.filter).toBeLessThanOrEqual(305); }
    expect(d.hooks.chalkAge).toBeLessThan(1.5);
    const ageNow = await page.evaluate(() => window.__ug.audio.parts.trains.chalkVoiceAgeS(window.__ug.audio.now + 10));
    expect(ageNow).toBeGreaterThan(9);
  });

  test('one roll resident: T2 above ground, T1 below; the voices follow the listener across the surface without piling up', async () => {
    await startScene(page, { listener: { ...L, altM: 3 }, trains: [{ id: 'test-r', kind: 'overground', line: 'weaver', tunnel: false, pos: [L.x - 30, L.y, L.z + 10], vel: [12, 0, 0] }], follow: 0 });
    await sleep(2500);
    let d = await trainDebug(page);
    expect(d.roll).toBe('t2-open-roll'); expect(d.voices.every((v) => v.roll === 't2-open-roll')).toBe(true);
    await page.evaluate(() => window.__tt.spec.listener.altM = -6); // the listener's fields are read from the spec copy each frame
    await page.evaluate(() => { window.__ug.audio.teleport(); });
    await sleep(3500);
    d = await trainDebug(page);
    console.log('roll below', d.roll, JSON.stringify(d.voices.map((v) => [v.id, v.roll])), 'resident', JSON.stringify(d.residentRolls), 'ledger', await page.evaluate(() => window.__ug.audio.ledger.ids.join(',')));
    expect(d.roll).toBe('t1-tunnel-roll');
    expect(d.voices.every((v) => v.roll === 't1-tunnel-roll')).toBe(true);
    expect(d.residentRolls.t2).toBe(false);
  });

  test('M3 muting stops every train voice and returns the node count', async () => {
    await startScene(page, { listener: { ...L, altM: 1.5 }, trains: [{ id: 'test-m', kind: 'overground', line: 'weaver', tunnel: false, pos: [L.x - 30, L.y, L.z + 10], vel: [12, 0, 0] }], follow: 0 });
    await sleep(2500);
    expect((await trainDebug(page)).voices.length).toBeGreaterThan(0);
    await page.evaluate(() => window.__ug.audio.setMuted(true));
    await sleep(900);
    const d = await page.evaluate(() => ({ v: window.__ug.audio.parts.trains.debug().voices.length, srcs: window.__ug.audio.voices }));
    expect(d.v).toBe(0); expect(d.srcs).toBe(0);
    await stopScene(page);
    await unmute(page);
    await page.waitForFunction(() => window.__ug.audio.fade > 0.99, null, { timeout: 8000 });
  });

  test('L5 combined pass: a train through the viewer in the open, then underground: peak at or under -1 dBFS, limiter at most 6 dB', async () => {
    await page.evaluate(() => { window.__maxRed = 0; window.__redIv = setInterval(() => { window.__maxRed = Math.max(window.__maxRed, -window.__ug.audio.reduction); }, 20); });
    const v = 20, hl = 51.8;
    await startScene(page, { listener: { ...L, altM: 1.5, y: 20, mode: 'deity' }, trains: [{ id: 'test-l', kind: 'surface', line: 'northern', tunnel: false, halfLen: hl, pos: [L.x - hl - 50, L.y, L.z + 0.5], vel: [v, 0, 0] }], follow: -1, watch: true });
    await sleep(9000);
    await page.evaluate(() => { window.__ug.audio.teleport(); window.__tt.spec.listener.altM = -15; window.__tt.spec.listener.pedPhase = 1; });
    await stopScene(page);
    await startScene(page, { listener: { ...L, altM: -15, pedPhase: 1, mode: 'pedestrian' }, trains: [{ id: 'test-l3', kind: 'tube', tunnel: true, halfLen: hl, pos: [L.x - hl - 50, L.y, L.z], vel: [v, 0, 0] }], follow: -1, sfxTunnel: [1, 1] });
    await sleep(8000);
    const r = await page.evaluate(() => { clearInterval(window.__redIv); const t = window.__ug.audio.tap; return { peak: t.peakOf(t.window(20, 0)), red: window.__maxRed, rms: t.rmsOf(t.window(20, 0)) }; });
    console.log('L5 trains', JSON.stringify(r), REAL ? 'real assets' : 'fixtures');
    expect(r.peak).toBeLessThanOrEqual(-1);
    expect(r.red).toBeLessThanOrEqual(6);
  });

  // ── L5 on the real recordings: the train family's one ceiling (s5a) over the s5b masters ──
  // Listener at rest in the open, every train at 20 m/s on a straight path along x. For each case: the limiter's peak gain reduction
  // (polled every 20 ms), the output true peak (4x oversampled, over the whole run) and the family trim. Bound: 6 dB and -1 dBFS.
  const V = 20, HL_S = 60, HL_O = 51;
  /** A train as the harness wants it, its centre `tC` seconds from the listener's x (negative: not yet arrived), z metres to the side. */
  const trainAt = (id, kind, halfLen, side, dir, tC) => ({ id, kind, line: kind === 'overground' ? 'windrush' : 'northern', tunnel: false, halfLen, pos: [L.x - dir * V * tC, L.y, L.z + side], vel: [dir * V, 0, 0] });
  async function measureCase(name, trains, ms) {
    await page.evaluate(() => {
      window.__m = { red: 0, trimMin: 0, trimMax: -999, redAt: 0, n: 0, t3: 0, startT: window.__ug.audio.now };
      window.__mIv = setInterval(() => {
        const a = window.__ug.audio, m = window.__m, r = -a.reduction;
        if (a.now - m.startT > 1.0 && r > m.red) { m.red = r; m.redAt = a.now - m.startT; }
        m.n++;
        if (m.n % 5 === 0) { const d = a.trains; if (d) { m.trimMin = Math.min(m.trimMin, d.trim.db); m.trimMax = Math.max(m.trimMax, d.trim.db); m.t3 = d.t3.count; } }
      }, 20);
    });
    await startScene(page, { listener: { ...L, altM: 1.5, y: 20, mode: 'deity', pedPhase: 0, chalkDepthM: 200 }, trains, follow: -1 });
    await sleep(ms);
    const r = await page.evaluate((ms) => {
      clearInterval(window.__mIv);
      const t = window.__ug.audio.tap, w = t.window(ms / 1000 - 0.5, 0), sr = t.sampleRate();
      let mx = 0; for (let i = 0; i < w.length; i++) { const a = Math.abs(w[i]); if (a > mx) mx = a; }
      // true peak: 4x oversample with a 48-tap Hann-windowed sinc around every sample within 3 dB of the maximum
      let tp = mx;
      const N = 24;
      for (let i = N; i < w.length - N; i++) {
        if (Math.abs(w[i]) < mx * 0.708) continue;
        for (let ph = 1; ph < 4; ph++) {
          const f = ph / 4; let acc = 0;
          for (let k = -N + 1; k <= N; k++) { const x = k - f, sinc = Math.sin(Math.PI * x) / (Math.PI * x), win = 0.5 + 0.5 * Math.cos(Math.PI * x / N); acc += w[i + k] * sinc * win; }
          if (Math.abs(acc) > tp) tp = Math.abs(acc);
        }
      }
      const m = window.__m;
      return { reductionDb: m.red, reductionAtS: m.redAt, sampleRate: sr, samplePeakDbfs: 20 * Math.log10(Math.max(mx, 1e-9)), truePeakDbfs: 20 * Math.log10(Math.max(tp, 1e-9)), trimMinDb: m.trimMin, trimMaxDb: m.trimMax, t3Count: m.t3, ceilDb: window.__ug.audio.trains.trim.ceilDb };
    }, ms);
    await stopScene(page);
    const row = { name, ...r };
    console.log('L5 measure', JSON.stringify(row));
    if (process.env.UG_L5_LOG) (await import('node:fs')).appendFileSync(process.env.UG_L5_LOG, JSON.stringify(row) + '\n');
    await sleep(2500);
    return row;
  }
  const bounds = (r) => { expect(r.reductionDb, `${r.name} limiter reduction`).toBeLessThanOrEqual(6); expect(r.truePeakDbfs, `${r.name} true peak`).toBeLessThanOrEqual(-1); };

  test('L5 (a) one train passing at 5 m in the open: limiter at most 6 dB, true peak at most -1 dBFS, the family trim stays 0', async () => {
    test.skip(!REAL, 'level figures need the real masters (UG_REAL_AUDIO=1)');
    const r = await measureCase('a: one surface train at 5 m', [trainAt('test-a1', 'surface', HL_S, 5, 1, 5.5)], 13000);
    bounds(r);
    expect(r.trimMinDb, 'a lone surface train is never trimmed').toBeGreaterThan(-0.05);
    expect(r.t3Count).toBeGreaterThanOrEqual(1);
  });

  test('L5 (b) two trains passing within 10 m together: surface at 5 m, Overground at 8 m, opposite ways, centres together', async () => {
    test.skip(!REAL, 'level figures need the real masters (UG_REAL_AUDIO=1)');
    const r = await measureCase('b: surface 5 m + Overground 8 m, centres together', [trainAt('test-b1', 'surface', HL_S, 5, 1, 5.5), trainAt('test-b2', 'overground', HL_O, -8, -1, 5.5)], 13000);
    bounds(r);
    expect(r.trimMinDb, 'two coincident trains are trimmed to the ceiling').toBeLessThan(-0.5);
  });

  test('L5 (c) the through-viewer pass: a surface train 0.5 m to the side and an Overground at 6 m, noses 1 s apart', async () => {
    test.skip(!REAL, 'level figures need the real masters (UG_REAL_AUDIO=1)');
    // nose = centre arrives at half a length before the listener: the surface train's nose at 5 s, the Overground's at 6 s
    const r = await measureCase('c: through the viewer (0.5 m) + Overground 6 m', [trainAt('test-c1', 'surface', HL_S, 0.5, 1, 5 + HL_S / V), trainAt('test-c2', 'overground', HL_O, -6, -1, 6 + HL_O / V)], 14000);
    bounds(r);
    expect(r.trimMinDb, 'the through pair and the second train are trimmed together').toBeLessThan(-0.5);
  });
});

test.describe('trains, real fleets', () => {
  test('T3 fleets: Tube, DLR, Overground and surface trains are each heard when nearest', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('PAGEERR', e.message));
    await setup(page, { paused: false });
    await page.waitForFunction(() => window.__ug.trainSystem.allTrains.length > 100 && window.__ug.surfaceTrains && window.__ug.overground?.userData?.fleets?.length, null, { timeout: 150000 });
    await page.waitForFunction(() => Object.keys(window.__ug.surfaceTrains.snapshot()).length > 0, null, { timeout: 60000, polling: 1000 });
    // find, for each fleet, a place to stand and the id to expect
    const picks = await page.evaluate(async () => {
      const U = window.__ug, VE = U.VERTICAL_EXAGGERATION, all = U.trainSystem.allTrains, out = {};
      const snap = U.surfaceTrains.snapshot();
      const ids = Object.keys(snap);
      const surf = ids.find((id) => snap[id].lineId !== 'dlr');
      const car = (id) => { const m = snap[id].cars[0].m; return [m[12], m[13] / VE, m[14]]; };
      if (surf) out.surface = { id: surf, line: snap[surf].lineId, at: car(surf) };
      const dls = all.filter((t) => t.userData.lineId === 'dlr'), p0 = dls.map((t) => t.position.x + t.position.z);
      await new Promise((r) => setTimeout(r, 900));       // a DLR train at a platform is silent: take one that is moving
      const dl = dls.find((t, i) => Math.abs(t.position.x + t.position.z - p0[i]) > 3); if (dl) out.dlr = { id: dl.userData.id, line: 'dlr', at: [dl.position.x, dl.position.y / VE, dl.position.z] };
      const ug = all.find((t) => !snap[t.userData.id] && ['northern', 'central', 'victoria', 'piccadilly'].includes(t.userData.lineId));
      if (ug) out.tube = { id: ug.userData.id, line: ug.userData.lineId, at: [ug.position.x, ug.position.y / VE, ug.position.z] };
      const f = U.overground.userData.fleets.find((f) => f.userData.trains.length);
      const rec = f.userData.trains[0];
      out.overground = { id: `og:${f.name.replace('overground-trains-', '')}:0`, line: f.name.replace('overground-trains-', ''), at: [rec.position.x, rec.position.y / VE, rec.position.z] };
      return out;
    });
    console.log('T3 picks', JSON.stringify(picks));
    const heard = {};
    for (const kind of ['tube', 'overground', 'surface', 'dlr']) {
      const p = picks[kind];
      if (!p) { heard[kind] = 'no train found'; continue; }
      // stand 14 m from it, below ground for the Tube (clay), on the ground for the rest; follow it, because it moves
      const res = await page.evaluate(async ({ p, kind }) => {
        const a = window.__ug.audio, VE = window.__ug.VERTICAL_EXAGGERATION, U = window.__ug;
        const find = () => {
          if (kind === 'dlr') {   // a DLR train at a platform is silent: follow whichever one is moving now
            const dls = U.trainSystem.allTrains.filter((t) => t.userData.lineId === 'dlr'), prev = (window.__dlrPrev ||= new Map());
            let pick = null;
            for (const t of dls) { const q = prev.get(t) ; if (!pick && q && Math.hypot(t.position.x - q[0], t.position.z - q[1]) > 8) pick = t; prev.set(t, [t.position.x, t.position.z]); }
            pick = pick || (window.__dlrLast && dls.includes(window.__dlrLast) ? window.__dlrLast : dls[0]); window.__dlrLast = pick;
            return [pick.position.x, pick.position.y / VE, pick.position.z];
          }
          if (kind === 'tube') { const t = U.trainSystem.allTrains.find((t) => t.userData.id === p.id); return [t.position.x, t.position.y / VE, t.position.z]; }
          if (kind === 'overground') { const f = U.overground.userData.fleets.find((f) => `og:${f.name.replace('overground-trains-', '')}:0` === p.id); const r = f.userData.trains[0]; return [r.position.x, r.position.y / VE, r.position.z]; }
          const m = U.surfaceTrains.snapshot(undefined, { lineId: p.line })[p.id]; return m ? [m.cars[0].m[12], m.cars[0].m[13] / VE, m.cars[0].m[14]] : null;
        };
        const t0 = performance.now(); let best = null, nearest = null, seenVoice = false;
        while (performance.now() - t0 < 6000) {
          const at = find();
          if (at) a.drive({ x: at[0] + 10, z: at[2] + 10, y: at[1] + (kind === 'tube' ? 8 : 2), altM: kind === 'tube' ? -25 : 1.5, pedPhase: 0, chalkDepthM: 300, mode: 'deity' });
          await new Promise((r) => setTimeout(r, 120));
          const d = a.trains;
          const n = d.candidates[0];
          if (n && n.distance < 40) nearest = { id: n.id, fleet: n.fleet, line: n.line, distance: n.distance, speed: n.speed };
          const v = d.voices.find((v) => v.line === p.line && (kind === 'dlr' || v.id === p.id || v.distance < 40));
          if (v) { seenVoice = true; best = { id: v.id, fleet: v.fleet, line: v.line, distance: v.distance, rate: v.rate, speed: v.speed, gain: v.gain }; }
        }
        return { nearest, voice: best, seenVoice };
      }, { p, kind });
      heard[kind] = res;
      console.log('T3', kind, JSON.stringify(res));
    }
    expect(heard.tube.seenVoice, 'Tube').toBe(true); expect(heard.tube.voice.fleet).toBe('tube');
    expect(heard.overground.seenVoice, 'Overground').toBe(true); expect(heard.overground.voice.fleet).toBe('overground');
    expect(heard.surface.seenVoice, 'surface').toBe(true); expect(heard.surface.voice.fleet).toBe('surface');
    if (picks.dlr) { expect(heard.dlr.seenVoice, 'DLR').toBe(true); expect(heard.dlr.voice.line).toBe('dlr'); }
    await ctx.close();
  });
});

test.describe('trains, phone', () => {
  test('voices: three rolling at most (and one more for the pass), by the touch test', async ({ browser }) => {
    const ctx = await browser.newContext({ ...IPHONE });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('PAGEERR', e.message));
    await setup(page);
    const crowd = Array.from({ length: 12 }, (_, i) => ({ id: `test-c${i}`, kind: 'overground', line: 'weaver', tunnel: false, pos: [L.x + 20 + i * 15, L.y, L.z + (i % 3) * 10], vel: [0, 0, 12] }));
    await startScene(page, { listener: { ...L, altM: 1.5 }, trains: crowd, follow: -1 });
    let worst = 0, phone = null;
    for (let i = 0; i < 12; i++) { await sleep(250); const d = await trainDebug(page); phone = d.phone; worst = Math.max(worst, d.voices.length + (d.secondRead ? 1 : 0)); }
    console.log('phone voices', worst, phone);
    expect(phone).toBe(true); expect(worst).toBeGreaterThan(0); expect(worst).toBeLessThanOrEqual(3);
    // through the viewer on the phone: three rolling at most including the second read, plus the pass one-shot
    await stopScene(page);
    await startScene(page, { listener: { ...L, altM: 1.5 }, trains: [{ id: 'test-s', kind: 'overground', line: 'weaver', tunnel: false, halfLen: 51, pos: [L.x - 110, L.y, L.z + 0.5], vel: [20, 0, 0] }, ...crowd.slice(0, 5).map((c, i) => ({ ...c, id: `test-x${i}`, pos: [L.x + 30 + i * 8, L.y, L.z - 20] }))], follow: -1 });
    let worst2 = 0;
    for (let i = 0; i < 60; i++) { await sleep(150); const d = await trainDebug(page); worst2 = Math.max(worst2, d.voices.length + (d.secondRead ? 1 : 0)); }
    console.log('phone through', worst2);
    expect(worst2).toBeLessThanOrEqual(3);
    await ctx.close();
  });
});
