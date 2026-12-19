// pedestrian.spec.js: Pedestrian mode in the real app (sprint 23Sep26w, D-037,
// lane A2). Pins what can be pinned: the real-scale ease and its restore, the
// sliders staying adjustable, facade collision against the real baked city,
// station descent to the platform's true modelled depth, the lock inside a
// rendered tunnel bore and sprint, ascent at a platform, and swim entry and exit
// at a real Thames bank. Physics details (jump arcs, jetpack roof landing,
// Mario-swim sink and strokes, junction choice) are pinned deterministically
// in tests/pedestrian.test.mjs.
//
// Movement is injected through fpsControls.keys (the same shared held-key set
// real keydown fills, as controls-week1 and modes.spec do); E and Space go
// through page.keyboard so the mode's own edge latch is exercised.

import { test, expect } from '@playwright/test';
import { installDrawnBuildingFrames } from './helpers/drawn-building-frames.js';

const VE = 5;

async function boot(page) {
  await page.goto('/?skip=1&buildings=baked');
  await page.waitForFunction(() => !!(window.__ug && window.__ug.modes && window.__ug.intro
    && !window.__ug.intro.isRunning()), null, { timeout: 90000 });
  // Every baked tile, not just a count: tiles build in batches, and a count
  // threshold can pass while the neighbourhood around the camera is still empty.
  await page.waitForFunction(() => {
    const b = window.__ug.bakedStats;
    return !!b && b.tilesTotal > 0 && b.tilesBuilt === b.tilesTotal && window.__ug.lineBranchCenterPts.size > 5;
  }, null, { timeout: 90000 });
}

const setSlider = (page, id, v) => page.evaluate(([id, v]) => {
  const el = document.getElementById(id);
  el.value = String(v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return Number(el.value);
}, [id, v]);
const sliders = (page) => page.evaluate(() => ({
  master: Number(document.getElementById('masterHeight').value),
  // D-039 (sprint 25Sep26f): no Structure slider. What the viewer sees of a
  // structure is Master x height factor, which is now always 1 (true).
  structure: +(window.__ug.getBuildingHeightScale() * window.__ug.masterHeight.value).toFixed(6),
  masterRatio: window.__ug.masterHeight.ratio,
}));
const dbg = (page) => page.evaluate(() => window.__ug.modes.registry.get('pedestrian').debug());
const frames = (page, n) => page.evaluate(async (n) => {
  for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r));
}, n);

// Enter Pedestrian and wait for the ~1s ease to finish.
async function enter(page) {
  await page.keyboard.press('2');
  await page.waitForFunction(() => window.__ug.modes.registry.get('pedestrian').debug().phase === 'body',
    null, { timeout: 30000 });
  await firstPerson(page);
}

// s14:P (D-053 item 3): Pedestrian above ground now opens in third person once the figure has loaded, so every check
// below that reads the first-person camera selects first person after activation. No numeric pin changes.
async function firstPerson(page) {
  await page.evaluate(() => window.__ug.modes.registry.get('pedestrian').setView('first'));
  await frames(page, 3);
}

test.describe('Pedestrian mode', () => {
  test('entering eases to real scale, leaving restores the prior sliders, sliders stay adjustable', async ({ page }) => {
    await boot(page);
    await setSlider(page, 'masterHeight', 3);
    // Record the Master slider every frame through the ease.
    await page.evaluate(() => {
      window.__masterTrace = [];
      const rec = () => {
        window.__masterTrace.push(Number(document.getElementById('masterHeight').value));
        if (window.__masterTrace.length < 400) requestAnimationFrame(rec);
      };
      requestAnimationFrame(rec);
    });
    await page.keyboard.press('2');
    expect(await page.evaluate(() => window.__ug.modes.activeId)).toBe('pedestrian');
    await firstPerson(page); // s14:P
    await page.waitForFunction(() => {
      const d = window.__ug.modes.registry.get('pedestrian').debug();
      return d.phase === 'body' && !d.ease.running;
    }, null, { timeout: 30000 });
    const trace = await page.evaluate(() => window.__masterTrace.slice());
    // Eased, not snapped: intermediate values were shown on the way down.
    expect(trace.some(v => v < 2.95 && v > 1.05)).toBe(true);
    const at = await sliders(page);
    expect(at.master).toBe(1);
    expect(at.structure).toBe(1);
    expect(at.masterRatio).toBeCloseTo(0.2, 6);

    // Standing at a 1.7m eye height on whatever is below.
    const d = await dbg(page);
    expect(d.state).toBe('ground');
    expect((d.eyeY - d.y) / VE).toBeCloseTo(1.7, 3);
    const ground = await page.evaluate(([x, z]) => window.__ug.modes.collision.standHeightAt(x, z, Infinity, 0), [d.x, d.z]);
    expect(Math.abs(d.y - ground)).toBeLessThan(0.5 * VE);

    // Sliders stay adjustable while walking: the mode does not fight them.
    await setSlider(page, 'masterHeight', 2.5);
    await page.evaluate(() => window.__ug.fpsControls.keys.add('w'));
    await frames(page, 20);
    await page.evaluate(() => window.__ug.fpsControls.keys.delete('w'));
    expect(await sliders(page)).toMatchObject({ master: 2.5, structure: 1 });
    // Physics is canonical: the eye height is unchanged by the Master slider.
    const d2 = await dbg(page);
    expect((d2.eyeY - d2.y) / VE).toBeCloseTo(1.7, 3);

    // Leaving restores what the sliders were before entry.
    await page.keyboard.press('1');
    expect(await page.evaluate(() => window.__ug.modes.activeId)).toBe('deity');
    expect(await sliders(page)).toMatchObject({ master: 3, structure: 1 });
  });

  test('a pedestrian cannot walk through a real building; it slides along the facade', async ({ page }) => {
    await boot(page);
    await enter(page);
    await page.evaluate(installDrawnBuildingFrames);
    const setup = await page.evaluate(() => {
      const ug = window.__ug, c = ug.modes.collision, m = ug.modes.registry.get('pedestrian');
      c.sync();
      const p = ug.camera.position;
      const near=window.__drawnBuildingFrames(c.buildingsNear(p.x,p.z,2000));
      for(const b of near){
        // The former square-width condition implied a long sliding face too.
        if(b.width<=10||b.depth<=10||b.roofY-b.baseY<=20)continue;
        const sx=b.cx-b.ux*(b.width/2+8),sz=b.cz-b.uz*(b.width/2+8),vx=-b.uz,vz=b.ux;
        if(c.waterAt(sx,sz))continue;const ground=c.groundHeightAt(sx,sz);
        if(ground===null||c.standHeightAt(sx,sz,Infinity,0)!==ground)continue;
        let clear=true;
        for(let t=0;t<=3&&clear;t+=.5){const x=b.cx-b.ux*(b.width/2+.36)+vx*t,z=b.cz-b.uz*(b.width/2+.36)+vz*t;
          for(const o of near){if(o===b||o.roofY<=ground||o.baseY>=ground+9.25)continue;const dx=x-o.cx,dz=z-o.cz;
            if(Math.abs(dx*o.ux+dz*o.uz)<o.width/2+.35&&Math.abs(-dx*o.uz+dz*o.ux)<o.depth/2+.35){clear=false;break;}}
        }
        if(!clear)continue;
        const probe=c.moveAndSlide({x:sx,y:ground,z:sz},{x:12*b.ux,y:0,z:12*b.uz},{radius:.35,height:9.25,step:2});
        const along=(probe.x-b.cx)*b.ux+(probe.z-b.cz)*b.uz;
        if(!probe.hit||Math.abs(along-(-b.width/2-.35))>.01)continue;
        m.place(sx,sz,{yaw:Math.atan2(-b.ux,-b.uz)});
        return{found:true,facade:-b.width/2,cx:b.cx,cz:b.cz,ux:b.ux,uz:b.uz,vx,vz,ground};
      }
      return { found: false, candidates: near.length };
    });
    expect(setup.found).toBe(true);
    await page.evaluate(() => window.__ug.fpsControls.keys.add('w'));
    await page.waitForFunction(setup=>{
      const d = window.__ug.modes.registry.get('pedestrian').debug();
      return(d.x-setup.cx)*setup.ux+(d.z-setup.cz)*setup.uz>setup.facade-.5&&Math.abs(d.vx*setup.ux+d.vz*setup.uz)<1e-6;
    },setup,{timeout:20000});
    await frames(page, 10);
    let d = await dbg(page);
    expect((d.x-setup.cx)*setup.ux+(d.z-setup.cz)*setup.uz).toBeLessThanOrEqual(setup.facade-.34);
    expect((d.x-setup.cx)*setup.ux+(d.z-setup.cz)*setup.uz).toBeGreaterThan(setup.facade-.5);
    expect(d.state).toBe('ground');
    // W+D into the facade: slides along it (Z changes), never enters.
    const z0=d.x*setup.vx+d.z*setup.vz;
    await page.evaluate(() => window.__ug.fpsControls.keys.add('d'));
    // Every frame of the slide stays outside the facade.
    const slide = await page.evaluate(async ([setup,z0])=>{
      const m = window.__ug.modes.registry.get('pedestrian');
      let maxX = -Infinity, d = m.debug();
      for (let i = 0; i < 600 && Math.abs(d.x*setup.vx+d.z*setup.vz-z0) < 2; i++) {
        await new Promise(r => requestAnimationFrame(r));
        d = m.debug();
        maxX=Math.max(maxX,(d.x-setup.cx)*setup.ux+(d.z-setup.cz)*setup.uz);
      }
      return { dz: Math.abs(d.x*setup.vx+d.z*setup.vz-z0), maxX };
    },[setup,z0]);
    await page.evaluate(() => { window.__ug.fpsControls.keys.delete('w'); window.__ug.fpsControls.keys.delete('d'); });
    expect(slide.dz).toBeGreaterThanOrEqual(2);
    expect(slide.maxX).toBeLessThanOrEqual(setup.facade - 0.34);
  });

  test('jetpack: holding Space lifts off a real street and lands on a real roof', async ({ page }) => {
    await boot(page);
    await enter(page);
    const setup = await page.evaluate(() => {
      const ug = window.__ug, c = ug.modes.collision, m = ug.modes.registry.get('pedestrian');
      c.sync();
      const p = ug.camera.position;
      // A roof 8m to 30m up, wide enough to land on, open ground 3m west of it.
      const near = c.buildingsNear(p.x, p.z, 2000).filter(b => b.maxX - b.minX > 28 && b.maxZ - b.minZ > 16
        && b.roofY - b.baseY > 8 * 5 && b.roofY - b.baseY < 30 * 5);
      for (const b of near) {
        const cz = (b.minZ + b.maxZ) / 2, sx = b.minX - 3;
        if (c.waterAt(sx, cz)) continue;
        const ground = c.groundHeightAt(sx, cz);
        if (ground === null || c.standHeightAt(sx, cz, Infinity, 0) !== ground) continue;
        if ([4, 10, 16, 22].some(k => c.roofHeightAt(b.minX + k, cz) !== b.roofY)) continue; // no taller neighbour on the landing spot
        m.place(sx, cz, { yaw: -Math.PI / 2 });
        return { found: true, roofY: b.roofY, minX: b.minX, maxX: b.maxX };
      }
      return { found: false };
    });
    expect(setup.found).toBe(true);
    await page.evaluate(() => { document.getElementById('hudDetails').open = true; }); await page.locator('#audioMute').click(); // the Unmute button is the unlock (sprint 19Dec26s); a bare click starts no audio
    await page.waitForFunction(() => window.__ug.isAudioReady(), null, { timeout: 5000 });
    await page.keyboard.down(' ');
    await page.evaluate(() => window.__ug.fpsControls.keys.add('w'));
    // Thrust until clear of the roof and over it, then let go.
    await page.waitForFunction(({ roofY, minX }) => {
      const d = window.__ug.modes.registry.get('pedestrian').debug();
      return d.y > roofY + 2 && d.x > minX + 1;
    }, setup, { timeout: 30000 });
    const mid = await dbg(page);
    expect(mid.jet).toBe(true);
    expect(mid.state).toBe('air');
    // Mode SFX follow the physics: the jetpack roars while it thrusts ...
    expect((await page.evaluate(() => window.__ug.modes.sfx.levels())).jetpack).toBeGreaterThan(0.2);
    await page.keyboard.up(' ');
    await page.evaluate(() => window.__ug.fpsControls.keys.delete('w'));
    await page.waitForFunction(() => window.__ug.modes.registry.get('pedestrian').debug().state === 'ground',
      null, { timeout: 30000 });
    // ... and falls silent once it stops.
    await frames(page, 30);
    expect((await page.evaluate(() => window.__ug.modes.sfx.levels())).jetpack).toBeLessThan(0.05);
    const d = await dbg(page);
    expect(d.x).toBeGreaterThan(setup.minX);
    expect(d.x).toBeLessThan(setup.maxX);
    const roof = await page.evaluate(([x, z]) => window.__ug.modes.collision.roofHeightAt(x, z), [d.x, d.z]);
    expect(d.y).toBeCloseTo(roof, 3);
    expect(d.y).toBeGreaterThan(setup.roofY - 0.01);
  });

  // s30:P (D-041 item 4): E at a station opens the platform chooser and a row
  // picks the platform; the facing pick is gone. This test picks the row for
  // the platform facing would have chosen and pins everything as before.
  test('station: E descends the shaft to the platform at true depth; tunnel lock, sprint, E ascends', async ({ page }) => {
    await boot(page);
    await enter(page);
    // A deep station with a single-line platform, well clear of the river.
    const st = await page.evaluate(() => {
      const ug = window.__ug, m = ug.modes.registry.get('pedestrian');
      const net = m.rebuildNetwork();
      const e = net.entrances.filter(en => en.stops.length === 1 && en.stops[0].depthM > 20)
        .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
      const stop = e.stops[0];
      // The station marker record main.js keeps for this platform.
      const layer = ug.modes.ctx.tubeNetwork.stationLayers.get(stop.lineId);
      const marker = layer.stationsLayer.stations.find(s => Math.hypot(s.pos.x - stop.x, s.pos.z - stop.z) < 3);
      ug.modes.physics.set('pedestrian', 'shaftSpeed', 200);
      m.place(e.x + 12, e.z + 5, { yaw: 0 });
      return { name: e.name, x: e.x, z: e.z, lineId: stop.lineId, platformY: stop.platformY,
        markerY: marker.pos.y, markerSurfaceY: marker.surfaceY, markerDepthM: marker.depthM, stats: net.stats };
    });
    expect(st.stats.entrances).toBeGreaterThan(100);
    await expect(page.locator('#ug-mode-hint')).toContainText(/E: choose a platform/);
    await page.keyboard.press('e');
    await page.waitForFunction(() => window.__ug.modes.registry.get('pedestrian').debug().card?.kind === 'shaft',
      null, { timeout: 30000 });
    await page.keyboard.press('1');
    await page.waitForFunction(() => window.__ug.modes.registry.get('pedestrian').debug().phase === 'tunnel',
      null, { timeout: 30000 });
    let d = await dbg(page);
    // True depth: exactly the platform the markers and shafts use.
    expect(d.eyeY).toBeCloseTo(st.platformY, 6);
    expect(st.platformY).toBeCloseTo(st.markerY, 3);
    expect((st.markerSurfaceY - d.eyeY) / VE).toBeCloseTo(st.markerDepthM, 2);
    // The platform is in one of the twin bores main.js draws either side of
    // the line's centreline (a cross passage from the shaft foot leads to it),
    // so the camera sits one half-spacing off the station's centreline point.
    const cam = await page.evaluate(() => ({ x: window.__ug.camera.position.x, z: window.__ug.camera.position.z,
      half: window.__ug.modes.ctx.tubeNetwork.halfSpacing }));
    expect(cam.half).toBeGreaterThan(0);
    expect(Math.hypot(cam.x - st.x, cam.z - st.z)).toBeCloseTo(cam.half, 3);
    expect(Math.abs(d.tunnel.side)).toBe(1);
    expect(d.tunnel.lineId).toBe(st.lineId);
    await expect(page.locator('#ug-mode-hint')).toContainText(/E: exits and changes/);

    // Tunnel lock: hold W, then sprint; every frame the camera must be inside a
    // tunnel that is actually DRAWN. This measures against the rendered
    // TubeGeometry meshes of the line (their own curves and radius, read from
    // the scene), not against anything the mode computes.
    const walk = await page.evaluate(async (lineId) => {
      const ug = window.__ug, m = ug.modes.registry.get('pedestrian');
      const frame = () => new Promise(r => requestAnimationFrame(r));
      const net = m.network;
      const tubes = [];
      ug.scene.traverse(o => {
        if (o.isMesh && o.userData.type === 'tube-line' && o.userData.lineId === lineId
          && o.geometry?.parameters?.path) {
          o.updateWorldMatrix(true, false);
          const pts = o.geometry.parameters.path.getPoints(6000).map(q => q.applyMatrix4(o.matrixWorld));
          tubes.push({ pts, radius: o.geometry.parameters.radius });
        }
      });
      const segDist = (pts, p) => {
        let best = Infinity;
        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k], b = pts[k + 1];
          const vx = b.x - a.x, vy = b.y - a.y, vz = b.z - a.z, len2 = vx * vx + vy * vy + vz * vz || 1;
          const u = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy + (p.z - a.z) * vz) / len2));
          best = Math.min(best, Math.hypot(p.x - a.x - vx * u, p.y - a.y - vy * u, p.z - a.z - vz * u));
        }
        return best;
      };
      const inside = () => {
        const p = ug.camera.position;
        let best = Infinity, radius = 0;
        for (const t of tubes) { const d = segDist(t.pts, p); if (d < best) { best = d; radius = t.radius; } }
        return { best, radius };
      };
      // Distance to the mode's own polyline for this bore (bookkeeping check).
      const onOwn = () => {
        const t = m.debug().tunnel, path = net.paths[t.path];
        const a = t.side > 0 ? path.left : t.side < 0 ? path.right : path;
        const pts = Array.from({ length: path.n }, (_, k) => ({ x: a.x[k], y: a.y[k], z: a.z[k] }));
        return segDist(pts, ug.camera.position);
      };
      const trace = [];
      let own = 0;
      const start = ug.camera.position.clone();
      trace.push(inside());
      ug.fpsControls.keys.add('w');
      for (let i = 0; i < 40; i++) {
        await frame();
        trace.push(inside());
        own = Math.max(own, onOwn());
      }
      const moved = ug.camera.position.distanceTo(start);
      // Shift: superhuman sprint, still inside the drawn bore.
      ug.fpsControls.keys.add('shift');
      for (let i = 0; i < 90; i++) { await frame(); if (i % 5 === 0) trace.push(inside()); }
      const sprint = m.debug().tunnel.speed;
      const sprintMoved = ug.camera.position.distanceTo(start);
      ug.fpsControls.keys.delete('w'); ug.fpsControls.keys.delete('shift');
      return { tubes: tubes.length, trace, own, moved, sprintMoved, sprint, phase: m.debug().phase, boreRadius: ug.trueProportion.boreRadiusM(lineId) };
    }, st.lineId);
    expect(walk.tubes).toBeGreaterThanOrEqual(2);
    for (const f of walk.trace) {
      // D-039: bores are drawn at their true per-line size, not a fixed 4.5m.
      expect(f.radius).toBeCloseTo(walk.boreRadius, 9);
      // On the bore's axis: far inside its wall (the verifier measured
      // 6.0 to 6.9m here when the walker was on the shared centreline).
      expect(f.best).toBeLessThan(0.5);
    }
    expect(walk.own).toBeLessThan(0.01);
    expect(walk.moved).toBeGreaterThan(1);
    expect(walk.sprintMoved).toBeGreaterThan(walk.moved);
    expect(walk.phase).toBe('tunnel');
    // D-041 item 5 (Jordan, D-040 item 5: "the speed of transit in tunnels
    // should be 10x faster automatically"): the tunnel walk is 60 m/s (10x the
    // 6 m/s run) and Shift sprints at 200 m/s, both on the Physics panel. The
    // pin was 20 m/s, the old tunnelSprint default (sprint 23Sep26w).
    expect(walk.sprint).toBeCloseTo(200, 1);

    // Back to a platform and up: E ascends to the street at eye height.
    await page.evaluate(() => {
      const m = window.__ug.modes.registry.get('pedestrian');
      const net = m.network, t = m.debug().tunnel;
      const stops = net.paths[t.path].stops;
      const nearest = stops.reduce((a, b) => (Math.abs(b.s - t.s) < Math.abs(a.s - t.s) ? b : a));
      window.__ascendAt = nearest.stop;
    });
    // Walk back toward that platform by facing it (turn 180 degrees) until the hint offers E.
    await page.evaluate(() => {
      const m = window.__ug.modes.registry.get('pedestrian');
      m.turn(Math.PI, 0);
      window.__ug.fpsControls.keys.add('w');
    });
    await expect(page.locator('#ug-mode-hint')).toContainText(/E: exits and changes|choose \(1-9/, { timeout: 30000 });
    await page.evaluate(() => window.__ug.fpsControls.keys.delete('w'));
    // Coming to rest on a platform after arriving opens the card by itself
    // (D-041 item 4); otherwise E opens it. "Up to the street" is row 1.
    await page.waitForFunction(() => window.__ug.modes.registry.get('pedestrian').debug().tunnel?.speed === 0, null, { timeout: 30000 });
    if (!(await dbg(page)).card) await page.keyboard.press('e');
    await page.waitForFunction(() => window.__ug.modes.registry.get('pedestrian').debug().card?.kind === 'arrival',
      null, { timeout: 30000 }).catch(async (err) => {
      const d = await dbg(page);
      throw new Error(`${err.message}\n${JSON.stringify({ tunnel: d.tunnel, card: d.card, arrived: d.arrived, arrivals: d.arrivals.slice(-3),
        hint: await page.locator('#ug-mode-hint').textContent() })}`);
    });
    expect((await dbg(page)).chooser.rows[0]).toBe('Up to the street');
    await page.keyboard.press('1');
    await page.waitForFunction(() => window.__ug.modes.registry.get('pedestrian').debug().phase === 'body',
      null, { timeout: 30000 });
    d = await dbg(page);
    expect(d.state).toBe('ground');
    const g = await page.evaluate(([x, z]) => window.__ug.modes.collision.groundHeightAt(x, z), [d.x, d.z]);
    expect(d.y).toBeCloseTo(g, 3);
    expect((d.eyeY - d.y) / VE).toBeCloseTo(1.7, 3);
  });

  test('at a real branch fork, the facing direction picks the branch', async ({ page }) => {
    await boot(page);
    await enter(page);
    const r = await page.evaluate(async () => {
      const T = await import('/src/modes/pedestrian-tunnels.js');
      const net = window.__ug.modes.registry.get('pedestrian').rebuildNetwork();
      // Find a Y fork: a trunk heading A whose two other headings both continue "ahead" of it.
      for (const entries of new Set(net.junctionAt.values())) {
        const heads = [];
        for (const e of entries) {
          const p = net.paths[e.path];
          for (const d of [1, -1]) {
            if (d > 0 ? e.s >= p.length - 1e-6 : e.s <= 1e-6) continue;
            const h = T.headingAt(p, e.s, d);
            if (!heads.some(o => o.h.x * h.x + o.h.z * h.z > 0.95)) heads.push({ h, path: e.path, s: e.s, d });
          }
        }
        if (heads.length !== 3) continue;
        for (const A of heads) {
          const [B, C] = heads.filter(x => x !== A);
          const ahead = (x) => -(x.h.x * A.h.x + x.h.z * A.h.z);
          if (ahead(B) < 0.3 || ahead(C) < 0.3 || B.h.x * C.h.x + B.h.z * C.h.z > 0.8) continue;
          // Start 150m out along the trunk, then walk back through the fork facing B, then facing C.
          const start = { path: A.path, s: A.s + A.d * 150, dir: -A.d };
          // Sprint 01Oct26h (D-042 item 1, Lane P): the walk no longer holds at a tunnel mouth (holdAtPortals:
          // false, as pedestrian.js walks), so the 30Sep26w skip of forks with a mouth within the walk is gone:
          // the first fork found is taken, as on c820ea9.
          const runTo = (want) => {
            const pos = { ...start };
            const res = T.advance(net, pos, 400, want, { holdAtPortals: false });
            return { pos, p: T.pointAt(net.paths[pos.path], pos.s), portal: res.portal };
          };
          const toB = runTo(B.h), toC = runTo(C.h);
          if (toB.portal || toC.portal) return { found: false, portal: true };
          const j = T.pointAt(net.paths[A.path], A.s);
          const dirOf = (q) => { const dx = q.p.x - j.x, dz = q.p.z - j.z, l = Math.hypot(dx, dz) || 1; return { x: dx / l, z: dz / l }; };
          const db = dirOf(toB), dc = dirOf(toC);
          return {
            found: true, line: net.paths[A.path].lineId, apart: Math.hypot(toB.p.x - toC.p.x, toB.p.z - toC.p.z),
            bOnB: db.x * B.h.x + db.z * B.h.z, bOnC: db.x * C.h.x + db.z * C.h.z,
            cOnC: dc.x * C.h.x + dc.z * C.h.z, cOnB: dc.x * B.h.x + dc.z * B.h.z,
          };
        }
      }
      return { found: false };
    });
    expect(r.found).toBe(true);
    expect(r.apart).toBeGreaterThan(40);
    expect(r.bOnB).toBeGreaterThan(r.bOnC);
    expect(r.cOnC).toBeGreaterThan(r.cOnB);
  });

  test('the river: walking off a real Thames bank enters swim; Space strokes up; climbing out at the bank', async ({ page }) => {
    await boot(page);
    await enter(page);
    await page.mouse.click(5, 300); // user gesture starts audio so the splash has a bus
    // Find a real bank: land to the south, water to the north, on a north-south line.
    const bank = await page.evaluate(() => {
      const c = window.__ug.modes.collision;
      for (let x = -2000; x <= 4000; x += 125) {
        for (let z = -3000; z <= 3000; z += 5) {
          if (c.waterAt(x, z) || !c.waterAt(x, z - 5)) continue;
          // z is land, z-5 is water. Need 30m of water beyond and open land behind.
          let ok = true;
          for (let k = 1; k <= 6 && ok; k++) if (!c.waterAt(x, z - 5 * k)) ok = false;
          for (let k = 0; k <= 4 && ok; k++) if (c.waterAt(x, z + 5 * k) || c.standHeightAt(x, z + 5 * k, Infinity, 0) !== c.groundHeightAt(x, z + 5 * k)) ok = false;
          if (ok) return { x, z, surfaceY: c.waterAt(x, z - 5).surfaceY };
        }
      }
      return null;
    });
    expect(bank).not.toBeNull();
    // Stand 10m back from the edge facing the water (north = -Z, yaw 0) and run in.
    await page.evaluate(({ x, z }) => {
      window.__ug.modes.registry.get('pedestrian').place(x, z + 10, { yaw: 0 });
      window.__ug.fpsControls.keys.add('w');
    }, bank);
    await page.waitForFunction(() => window.__ug.modes.registry.get('pedestrian').debug().state === 'swim',
      null, { timeout: 30000 });
    await page.evaluate(() => window.__ug.fpsControls.keys.delete('w'));
    let d = await dbg(page);
    expect(d.z).toBeLessThan(bank.z);
    await expect(page.locator('#ug-mode-hint')).toContainText(/Swimming/);

    // Idle: sinks slowly (Mario-swim), never faster than the sink speed.
    await frames(page, 60);
    d = await dbg(page);
    expect(d.vy).toBeLessThan(0);
    expect(d.vy).toBeGreaterThanOrEqual(-0.55 - 1e-6);
    // Space strokes upward.
    const before = d.vy;
    await page.keyboard.press(' ');
    await frames(page, 2);
    d = await dbg(page);
    expect(d.vy).toBeGreaterThan(before + 1);
    // Head never above the water top by more than the head-out allowance.
    expect(d.eyeY).toBeLessThanOrEqual(bank.surfaceY + 0.2 * VE + 1e-6);

    // Turn back to the bank (face +Z) and swim with strokes until out.
    await page.evaluate(() => {
      const m = window.__ug.modes.registry.get('pedestrian');
      m.turn(Math.PI, 0);
      window.__ug.fpsControls.keys.add('w');
      window.__strokeTimer = setInterval(() => m.press('jump'), 400);
    });
    await page.waitForFunction(() => window.__ug.modes.registry.get('pedestrian').debug().state === 'ground',
      null, { timeout: 60000 });
    await page.evaluate(() => { clearInterval(window.__strokeTimer); window.__ug.fpsControls.keys.delete('w'); });
    d = await dbg(page);
    expect(d.z).toBeGreaterThanOrEqual(bank.z - 5);
    const onLand = await page.evaluate(([x, z]) => window.__ug.modes.collision.waterAt(x, z), [d.x, d.z]);
    expect(onLand).toBeNull();
  });
});
