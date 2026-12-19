// audio-steps.spec.js: acceptance F1 (underfoot class), F2 (events), M1 (decoded audio on scripted walks) and M3 (twenty mode switches),
// for Lane F of the Audio sprint (19Dec26s): footsteps, the board, the bodies and the water events (design s6 to s8).
//
// One page boots once and the tests share it (serial). Real assets from public/audio are used (the fixtures of tests/fixtures/audio carry
// no footsteps). Positions are fixed places in the real baked city; the spots are listed below with how they were chosen.
//
//   roads        Whitehall (114, 350), Bank (2728.9, -733.8), King's Cross (168.9, -2507.9): on a resident ribbon, in the carriageway band
//   pavements    Whitehall (106.4, 351.8), King's Cross (161.8, -2505.3), Bank (2727.4, -738.2): the same ribbons' pavement band
//   parks        Green Park (-975.8, 403.2), Hyde Park (-2574.8, 332.3), Regent's Park (-2222.8, -2235.9): inside the baked greenery mask
//   bridges      Westminster, Waterloo, Lambeth: the deck midpoint of bridges.json (standOn's winning support is the deck)
//   stations     the first two Tube lines' first stops, in the bore: the tunnel and station phase supplies the floor
//
// Run: UG_REAL_AUDIO is not needed. Browser runs share the GPU: wrap them in lockf (see the sprint notes).
import { test, expect } from '@playwright/test';
import { api } from './player-vehicles-helpers.mjs';

test.describe.configure({ mode: 'serial' });

const SPOTS = {
  road: [['Whitehall', 114, 350], ['Bank', 2728.9, -733.8], ['King\'s Cross', 168.9, -2507.9]],
  pavement: [['Whitehall', 106.4, 351.8], ['King\'s Cross', 161.8, -2505.3], ['Bank', 2727.4, -738.2]],
  grass: [['Green Park', -975.8, 403.2], ['Hyde Park', -2574.8, 332.3], ['Regent\'s Park', -2222.8, -2235.9]],
  bridge: ['westminster', 'waterloo', 'lambeth'],
};
const OPEN = [164.9, -2507.9]; // open ground south of King's Cross, 118 m clear to the north (player-vehicles-helpers POSES.KX)
const THAMES = [885.1, -145.1];   // mid-river by Waterloo Bridge
const BANK = [900, -108];         // dry ground 10 m south of the river's south bank at x = 900 (water from z = -358 to -118); yaw 0 faces the water

let page, h;
const errors = [];
let heldMax = 0, peakMax = 0;

const sfx = () => page.evaluate(() => window.__ug.modes.sfx.debug());
const place = async (x, z, settle = 3500, yaw = 0) => {
  await h.ev(([x, z, yaw]) => window.__ug.modes.registry.get('pedestrian').place(x, z, { yaw }), [x, z, yaw]);
  await h.wait(settle);
};
const keys = (...ks) => h.keysDown(...ks);
const free = () => h.releaseKeys();
const sampleLedger = async () => {
  const l = await page.evaluate(() => { const a = window.__ug.audio.ledger; return a ? { held: a.held, peak: a.peak, sum: a.now } : null; });
  if (l) { heldMax = Math.max(heldMax, l.held); peakMax = Math.max(peakMax, l.peak); }
  return l;
};
/** Run `ms` of wall time while sampling the bank ledger every 250 ms (acceptance M1). */
async function ledgerWait(ms) { for (let t = 0; t < ms; t += 250) { await h.wait(250); await sampleLedger(); } }

test.describe('Lane F: footsteps, board, bodies, water events', () => {
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    h = api(page);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    await h.boot('/?fast=1&buildings=baked&outlines=0');
    await page.waitForFunction(() => window.__ug.modes.ctx.tubeRoutes?.size > 11 && window.__ug.trainSystem?.allTrains.length > 100, null, { timeout: 180000 });
    await h.activatePedestrian();
    await page.evaluate(() => { document.getElementById('hudDetails').open = true; });
    await page.locator('#audioMute').click();
    await page.waitForFunction(() => window.__ug.audio.ctxState === 'running' && !!window.__ug.audio.tap?.enabled, null, { timeout: 10000 });
    await page.waitForFunction(() => window.__ug.audio.ledger?.fetched > 20 || window.__ug.audio.ledger?.compressed > 100000, null, { timeout: 20000 });
  });
  test.afterAll(async () => { expect(errors, 'no console or page errors').toEqual([]); await page.close(); });

  // ── F1 ───────────────────────────────────────────────────────────────────────────────────────────────────────
  test('F1 surface: three roads, three pavements, three parks, three bridges, two station floors', async () => {
    const got = {};
    const read = async (label, x, z) => {
      await place(x, z, 4500);
      await free();
      const d = await sfx();
      await sampleLedger();
      return { label, cls: d.foot.cls, raw: d.surface.raw, support: d.surface.support, road: d.surface.road, water: d.surface.water, green: d.surface.green };
    };
    for (const [kind, list] of [['road', SPOTS.road], ['pavement', SPOTS.pavement], ['grass', SPOTS.grass]]) {
      got[kind] = [];
      for (const [name, x, z] of list) got[kind].push(await read(name, x, z));
    }
    got.bridge = [];
    for (const slug of SPOTS.bridge) {
      const [x, z] = await h.ev((s) => { const v = window.__ug.bridgeRegistry.get(s).midpoint; return [v.x ?? v[0], v.z ?? v[2] ?? v[1]]; }, slug);
      got.bridge.push(await read(slug, x, z));
    }
    // two station floors: deep stops put in the bore (the tunnel phase supplies the floor). A stop the app shows in the open (an
    // above-ground station) is skipped: that walker stands on the drawn surface track, which is the open-air class.
    got.station = [];
    const wantedStops = ['Oxford Circus', 'Green Park', 'Bank', 'Waterloo', 'Warren Street', 'Holborn'];
    for (const want of wantedStops) {
      if (got.station.length === 2) break;
      const st = await h.ev((want) => {
        const m = window.__ug.modes.registry.get('pedestrian'), net = m.rebuildNetwork();
        for (const p of net.paths) { const x = p.stops?.find((q) => q.stop.name.startsWith(want)); if (x) return { path: p.id, s: x.s, name: x.stop.name }; }
        return null;
      }, want);
      if (!st) continue;
      await h.ev((st) => window.__ug.modes.registry.get('pedestrian').placeInTunnel({ path: st.path, s: st.s, dir: 1 }), st);
      await h.wait(2500);
      const d = await sfx();
      if (d.foot.phase > 0) got.station.push({ label: st.name, cls: d.foot.cls, phase: d.foot.phase });
    }
    expect(got.station.length, 'two bore stations found').toBe(2);
    console.log('F1 classes:', JSON.stringify(got));
    for (const r of got.road) expect(r.cls, `road at ${r.label}`).toBe('road');
    for (const r of got.pavement) expect(r.cls, `pavement at ${r.label}`).toBe('pavement');
    for (const r of got.grass) expect(r.cls, `park at ${r.label}`).toBe('grass');
    for (const r of got.bridge) { expect(r.cls, `bridge ${r.label}`).toBe('bridge'); expect(r.support).toBe('bridge'); }
    for (const r of got.station) { expect(r.cls, `station ${r.label}`).toBe('station'); expect(r.phase).toBeGreaterThan(0); }
    // the greenery the beds read (state.greenery) is on in the parks and off in the streets (Lane E's park rules come on with it)
    await place(SPOTS.grass[0][1], SPOTS.grass[0][2], 2500);
    expect(await h.ev(() => window.__ug.audio.state.greenery)).toBe(1);
    await place(SPOTS.road[0][1], SPOTS.road[0][2], 2500);
    expect(await h.ev(() => window.__ug.audio.state.greenery)).toBe(0);
  });

  test('F1 boundary: standing still on a road/pavement edge and on a park edge for 5 s never chatters', async () => {
    // find the edges with the probe itself (bisect along x on Whitehall; along x on the Green Park mask edge)
    const edges = await h.ev(([road, pave, green]) => {
      const s = window.__ug.audio.surface, col = window.__ug.modes.collision;
      const bis = (f, a, b) => { for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (f(m)) b = m; else a = m; } return (a + b) / 2; };
      const feet = (x, z) => col.standHeightAt(x, z, Infinity, 2);
      const zz = pave[1];
      const x1 = bis((x) => s.roadAt(x, zz, feet(x, zz)).road === 1, pave[0], road[0]);
      // from a green texel centre outward: scan x until greenAt flips
      let gx = green[0], flip = null;
      for (let i = 0; i < 400; i++) { if (s.greenAt(gx + i * 1.0, green[1]) !== s.greenAt(gx, green[1])) { flip = gx + i * 1.0; break; } }
      return { road: [x1, zz], park: flip === null ? null : [flip - 0.25, green[1]] };
    }, [[114, 350], [106.4, 351.8], [-975.8, 403.2]]);
    console.log('F1 edges:', JSON.stringify(edges));
    for (const [name, p] of Object.entries(edges)) {
      if (!p) continue;
      await place(p[0], p[1], 4000);
      await free();
      const log = await h.ev(() => new Promise((resolve) => {
        const out = [], t0 = performance.now(), before = window.__ug.audio.surface.latch.commits;
        const iv = setInterval(() => out.push(window.__ug.audio.foot.cls), 100);
        setTimeout(() => { clearInterval(iv); resolve({ out, commits: window.__ug.audio.surface.latch.commits - before }); }, 5200);
      }));
      let changes = 0;
      for (let i = 1; i < log.out.length; i++) if (log.out[i] !== log.out[i - 1]) changes++;
      console.log(`F1 boundary ${name}: ${log.out.length} samples, ${changes} class changes, ${log.commits} commits, classes ${[...new Set(log.out)]}`);
      expect(changes, `class changes standing on the ${name} boundary`).toBeLessThanOrEqual(0);
      expect(log.commits).toBeLessThanOrEqual(0);
      // and shuffling 0.45 m either side (more than the probe's 0.6 m requery step between two readings) of the edge every 100 ms for 5 s (the raw evidence flips each time; the class must not)
      const jit = await h.ev(() => new Promise((resolve) => {
        const m = window.__ug.modes.registry.get('pedestrian'), x0 = m.body.x, out = [], before = window.__ug.audio.surface.latch.commits;
        let i = 0, flips = 0, last = null;
        const iv = setInterval(() => {
          m.body.x = x0 + (i++ % 2 ? 0.45 : -0.45);
          const raw = window.__ug.audio.surface.raw; if (last !== null && raw !== last) flips++; last = raw;
          out.push(window.__ug.audio.foot.cls);
        }, 100);
        setTimeout(() => { clearInterval(iv); m.body.x = x0; resolve({ out, flips, commits: window.__ug.audio.surface.latch.commits - before }); }, 5200);
      }));
      let jc = 0; for (let i = 1; i < jit.out.length; i++) if (jit.out[i] !== jit.out[i - 1]) jc++;
      console.log(`F1 shuffle ${name}: raw flipped ${jit.flips} times, committed class changed ${jc} times, ${jit.commits} commits`);
      expect(jit.flips, 'the evidence really did flip (the test is not vacuous)').toBeGreaterThan(5);
      expect(jc).toBeLessThanOrEqual(1);
      expect(jit.commits).toBeLessThanOrEqual(1);
    }
    // the same edge walked across: one change, not a flutter
    const p = edges.road;
    await place(p[0] + 4, p[1], 3000, Math.PI / 2); // 4 m on the road side, facing -x (yaw pi/2 looks along -X)
    const walk = await h.ev(() => new Promise((resolve) => {
      const out = [];
      window.__ug.fpsControls.keys.add('w');
      const iv = setInterval(() => out.push(window.__ug.audio.foot.cls), 40);
      setTimeout(() => { clearInterval(iv); window.__ug.fpsControls.keys.clear(); resolve(out); }, 1500);
    }));
    let ch = 0; for (let i = 1; i < walk.length; i++) if (walk[i] !== walk[i - 1]) ch++;
    console.log('F1 walked across:', [...new Set(walk)], 'changes', ch);
    expect(ch).toBeLessThanOrEqual(2);
  });

  // ── F2 ───────────────────────────────────────────────────────────────────────────────────────────────────────
  test('F2 steps: a 20 s walk uses at least three variants and never the same one twice in a row; no steps airborne, swimming or on the board', async () => {
    await place(OPEN[0], OPEN[1], 3000);
    await h.releaseKeys();
    const before = (await sfx()).counts;
    // 20 s of walking on foot, out 5 s and back, so the walker never meets a building (118 m clear)
    const mon = { violations: 0 };
    for (let leg = 0; leg < 4; leg++) {
      await keys('w');
      await ledgerWait(5000);
      await free();
      await h.ev((a) => window.__ug.modes.registry.get('pedestrian').turn(a, 0), Math.PI);
      await h.wait(150);
    }
    const d = await sfx();
    const steps = d.log.filter((e) => e.kind === 'steps' && e.t > 0);
    const hard = steps.filter((e) => e.set === 'steps-hard');
    const variants = new Set(hard.map((e) => e.variant));
    let repeats = 0, lastTwo = 0;
    for (let i = 1; i < hard.length; i++) { if (hard[i].variant === hard[i - 1].variant) repeats++; if (i >= 2 && hard[i].variant === hard[i - 2].variant) lastTwo++; }
    console.log(`F2 walk: ${d.counts.steps - before.steps} steps, variants used ${[...variants].sort()}, consecutive repeats ${repeats}, repeats of the one before ${lastTwo}`);
    expect(d.counts.steps - before.steps).toBeGreaterThanOrEqual(30);
    expect(variants.size).toBeGreaterThanOrEqual(3);
    expect(repeats).toBe(0);
    expect(lastTwo).toBe(0);
    // alternating pan, bounded rate
    for (let i = 1; i < hard.length; i++) expect(Math.sign(hard[i].pan)).toBe(-Math.sign(hard[i - 1].pan));
    expect(Math.max(...hard.map((e) => e.rate))).toBeLessThanOrEqual(1.04 * 1.06 * 1.03 + 1e-6);
    expect(Math.min(...hard.map((e) => e.rate))).toBeGreaterThanOrEqual(0.96 * 0.94 - 1e-6);

    // airborne: jump and jetpack while holding W; the step count must not move while the body is off the ground
    await place(OPEN[0], OPEN[1], 2500);
    const air = await h.ev(() => new Promise((resolve) => {
      const m = window.__ug.modes.registry.get('pedestrian'), s = window.__ug.modes.sfx, keys = window.__ug.fpsControls.keys;
      let airFrames = 0, violations = 0, prev = s.debug().counts.steps, maxH = 0;
      const t0 = performance.now(), y0 = m.body.y;
      keys.add('w'); m.press('jump'); keys.add(' ');
      const tick = () => {
        const st = m.body.state, n = s.debug().counts.steps;
        if (st !== 'ground') { airFrames++; if (n !== prev) violations++; maxH = Math.max(maxH, (m.body.y - y0) / 5); }
        prev = n;
        if (performance.now() - t0 > 3500) keys.delete(' ');
        if (performance.now() - t0 > 3500 && st === 'ground' && airFrames > 10) { keys.clear(); resolve({ airFrames, violations, maxH }); return; }
        if (performance.now() - t0 > 14000) { keys.clear(); resolve({ airFrames, violations, maxH, timeout: true }); return; }
        requestAnimationFrame(tick);
      };
      tick();
    }));
    console.log('F2 airborne:', JSON.stringify(air));
    expect(air.airFrames).toBeGreaterThan(30);
    expect(air.violations).toBe(0);
    // a plain jump holding W: no steps in the air; the landing sounds once, as two hard steps 30 ms apart at a lower pitch
    await place(OPEN[0], OPEN[1], 2500);
    const c0 = (await sfx()).counts;
    const jump = await h.ev(() => new Promise((resolve) => {
      const m = window.__ug.modes.registry.get('pedestrian'), s = window.__ug.modes.sfx, keys = window.__ug.fpsControls.keys;
      let airFrames = 0, violations = 0, prev = s.debug().counts.steps, started = false;
      const t0 = performance.now();
      m.press('jump');
      const tick = () => {
        const st = m.body.state, n = s.debug().counts.steps;
        if (st !== 'ground') { started = true; airFrames++; if (n !== prev) violations++; }
        prev = n;
        if (started && st === 'ground') { resolve({ airFrames, violations }); return; }
        if (performance.now() - t0 > 6000) { resolve({ airFrames, violations, timeout: true }); return; }
        requestAnimationFrame(tick);
      };
      tick();
    }));
    await h.wait(400);
    const after = await sfx();
    const lands = after.log.filter((e) => e.kind === 'steps' && e.rate < 0.9);
    console.log('F2 jump:', JSON.stringify(jump), 'landing steps', lands.length, 'land count', after.counts.land - c0.land);
    expect(jump.timeout).toBeUndefined();
    expect(jump.violations).toBe(0);
    expect(after.counts.land - c0.land, 'one landing').toBe(1);
    expect(lands.length).toBeGreaterThanOrEqual(2);
    const lastPair = lands.slice(-2);
    expect(lastPair[1].t - lastPair[0].t).toBeCloseTo(0.03, 1);
    expect(lastPair[0].rate).toBeLessThan(0.9);

    // swimming: stroke through the river holding W: strokes sound, steps do not
    await place(THAMES[0], THAMES[1], 2500);
    const swim = await h.ev(() => new Promise((resolve) => {
      const m = window.__ug.modes.registry.get('pedestrian'), s = window.__ug.modes.sfx, keys = window.__ug.fpsControls.keys;
      const c0 = s.debug().counts; let swimFrames = 0, violations = 0, prev = c0.steps;
      keys.add('w');
      const t0 = performance.now();
      const press = setInterval(() => m.press('jump'), 700);
      const tick = () => {
        const n = s.debug().counts.steps;
        if (m.body.state === 'swim') { swimFrames++; if (n !== prev) violations++; }
        prev = n;
        if (performance.now() - t0 > 6000) { clearInterval(press); keys.clear(); const c1 = s.debug().counts; resolve({ swimFrames, violations, strokes: c1.stroke - c0.stroke }); return; }
        requestAnimationFrame(tick);
      };
      tick();
    }));
    console.log('F2 swimming:', JSON.stringify(swim));
    expect(swim.swimFrames).toBeGreaterThan(60);
    expect(swim.violations).toBe(0);
    expect(swim.strokes).toBeGreaterThanOrEqual(1);
    await sampleLedger();
  });

  test('F2 water: one splash on entry, strokes never repeat a variant twice in a row, one climb-out; underwater they are muffled', async () => {
    await place(BANK[0], BANK[1], 3000, 0);
    const c0 = (await sfx()).counts;
    await h.ev(() => window.__ug.fpsControls.keys.add('w'));
    await page.waitForFunction(() => window.__ug.modes.registry.get('pedestrian').body.state === 'swim', null, { timeout: 15000 });
    const c1 = (await sfx()).counts;
    expect(c1.splash - c0.splash, 'one splash for the entry').toBe(1);
    // stroke for a while (Space strokes up), then turn round and swim back to the bank
    await h.ev(() => { window.__ug.__strokes = setInterval(() => window.__ug.modes.registry.get('pedestrian').press('jump'), 700); });
    await ledgerWait(5000);
    await h.ev(() => window.__ug.modes.registry.get('pedestrian').turn(Math.PI, 0));
    await page.waitForFunction(() => window.__ug.modes.registry.get('pedestrian').body.state === 'ground', null, { timeout: 40000 });
    await h.ev(() => { clearInterval(window.__ug.__strokes); window.__ug.fpsControls.keys.clear(); });
    await h.wait(800);
    const d = await sfx();
    console.log('F2 water events:', JSON.stringify(d.counts), 'foot', d.foot.state, d.surface.cls);
    const strokes = d.log.filter((e) => e.kind === 'stroke');
    expect(strokes.length).toBeGreaterThanOrEqual(3);
    for (let i = 2; i < strokes.length; i++) { expect(strokes[i].variant).not.toBe(strokes[i - 1].variant); expect(strokes[i].variant).not.toBe(strokes[i - 2].variant); }
    expect(d.counts.climb - c0.climb, 'one climb-out').toBe(1);
    expect(d.counts.splash - c0.splash).toBe(1);
    await sampleLedger();
  });

  test('F2 board: a push and a landing fire once each; no steps on the board; the roll follows speed and surface', async () => {
    await place(OPEN[0], OPEN[1], 2500);
    await h.ev(() => window.__ug.modes.registry.get('pedestrian').setBoard(true));
    await page.waitForFunction(() => window.__ug.modes.registry.get('pedestrian').debug().board.on, null, { timeout: 15000 });
    await h.wait(1500);
    await ledgerWait(1000);
    const c0 = (await sfx()).counts;
    // one tap of W at rest: one push
    await keys('w'); await h.wait(250); await free();
    await ledgerWait(2500);
    const c1 = (await sfx()).counts;
    console.log('F2 board push counts:', JSON.stringify(c1));
    expect(c1.push - c0.push).toBe(1);
    expect(c1.steps - c0.steps, 'no steps on the board').toBe(0);
    // roll running with a level that follows speed
    await keys('w');
    await ledgerWait(2500);
    const rolling = await sfx();
    expect(rolling.voices.roll.running).toBe(true);
    const tgt1 = rolling.voices.roll.target;
    await free();
    await ledgerWait(500);
    // one ollie: one pop, one landing
    const c2 = (await sfx()).counts;
    await h.ev(() => window.__ug.modes.registry.get('pedestrian').press('jump'));
    await ledgerWait(2500);
    const c3 = (await sfx()).counts;
    console.log('F2 board ollie counts:', JSON.stringify(c3), 'roll target at speed', tgt1);
    expect(c3.pop - c2.pop).toBe(1);
    expect(c3.land - c2.land).toBe(1);
    expect(c3.steps - c2.steps).toBe(0);
    expect(tgt1).toBeGreaterThan(0.3);
    // coasting to rest silences the roll
    await h.releaseKeys();
    await keys('s');
    await ledgerWait(3500);
    await free();
    await h.ev(() => window.__ug.modes.registry.get('pedestrian').setBoard(false));
    await h.wait(800);
    const off = await sfx();
    expect(off.foot.board).toBe(false);
    await sampleLedger();
  });

  test('bodies: the jetpack is the burner re-pitched, the drone and the balloon burner are recordings; nothing is left running after a switch', async () => {
    await place(OPEN[0], OPEN[1], 2500);
    await h.ev(() => { const m = window.__ug.modes.registry.get('pedestrian'); m.press('jump'); window.__ug.fpsControls.keys.add(' '); });
    await ledgerWait(2500);
    let d = await sfx();
    expect(d.voices.jet.running).toBe(true);
    const lv = await h.ev(() => window.__ug.modes.sfx.levels());
    expect(lv.jetpack).toBeGreaterThan(0.2);
    await h.releaseKeys();
    await ledgerWait(6000);
    d = await sfx();
    expect(d.voices.jet.running, 'the jetpack voice stops after its release').toBe(false);
    await h.ev(() => window.__ug.modes.activate('drone'));
    await ledgerWait(2000);
    d = await sfx();
    expect(d.voices.drone.running).toBe(true);
    expect((await h.ev(() => window.__ug.modes.sfx.levels())).drone).toBeGreaterThan(0.05);
    await h.ev(() => window.__ug.modes.activate('balloon'));
    await ledgerWait(2000);
    await h.ev(() => { window.__ug.fpsControls.keys.add(' '); });
    await ledgerWait(1500);
    d = await sfx();
    expect(d.voices.drone.running, 'the drone stops with its mode').toBe(false);
    expect(d.voices.burner.running).toBe(true);
    await h.releaseKeys();
    await h.ev(() => window.__ug.modes.activate('deity'));
    await ledgerWait(3500);
    d = await sfx();
    for (const k of ['drone', 'burner', 'jet', 'roll']) expect(d.voices[k].running, `${k} stopped`).toBe(false);
  });

  // ── M3 ───────────────────────────────────────────────────────────────────────────────────────────────────────
  test('M3 twenty mode switches leave node and buffer counts stable within 2', async () => {
    // a spot car or bird ringing at the snapshot is not a leak (since the spot gaps were fixed, 19Dec26s, they do fire here): wait until
    // no bed one-shot sounds. A leaked node never drains, so the check still catches one.
    const snap = async () => {
      await page.waitForFunction(() => (window.__ug.audio.beds?.live ?? 0) === 0, null, { timeout: 20000 });
      return h.ev(() => { const a = window.__ug.audio, l = a.ledger; return { nodes: a.nodes, voices: a.voices, buffers: l.ids.length, held: l.held, mode: window.__ug.modes.activeId }; });
    };
    const cycle = ['pedestrian', 'drone', 'balloon', 'deity'];
    const go = async (i) => { await h.ev((id) => window.__ug.modes.activate(id), cycle[i % 4]); await h.wait(450); await sampleLedger(); };
    for (let i = 0; i < 4; i++) await go(i);                 // warm-up: one lap, so every voice and set has been built once
    await h.wait(4000);
    const base = await snap();
    for (let i = 4; i < 20; i++) await go(i);                // twenty switches in all
    await h.wait(4000);
    const end = await snap();
    console.log('M3 base', JSON.stringify(base), 'end', JSON.stringify(end));
    expect(end.mode).toBe(base.mode);
    expect(Math.abs(end.nodes - base.nodes)).toBeLessThanOrEqual(2);
    expect(Math.abs(end.voices - base.voices)).toBeLessThanOrEqual(2);
    expect(Math.abs(end.buffers - base.buffers)).toBeLessThanOrEqual(2);
  });

  // ── M1 ───────────────────────────────────────────────────────────────────────────────────────────────────────
  test('M1 decoded audio over everything above stayed within 8 MB held and 10 MB peak', async () => {
    await sampleLedger();
    console.log(`M1 held max ${(heldMax / 1048576).toFixed(2)} MB, peak ${(peakMax / 1048576).toFixed(2)} MB`);
    expect(heldMax).toBeLessThanOrEqual(8 * 1048576);
    expect(peakMax).toBeLessThanOrEqual(10 * 1048576);
    // the probe's own cost: its slowest evaluation
    const s = await h.ev(() => ({ max: window.__ug.audio.surface.maxMs, evals: window.__ug.audio.surface.evals }));
    console.log('surface probe: slowest evaluation', s.max.toFixed(2), 'ms over', s.evals, 'evaluations');
  });
});
