// audio-trains-harness.js: moves synthetic trains (real metres) and a listener for tests/audio-trains.spec.js (sprint 19Dec26s, Lane T).
//
// The scene runs in the page on every animation frame: each test train is a plain object { id, kind, line, tunnel, halfLen, x, y, z }
// handed to the engine through parts.trains.setTestTrains(); positions are pos + vel * t. The listener is the engine's drive()
// override (fixed, or following a train at a fixed offset). Nothing here touches the real trains, which the specs pause.

/** spec: { listener: { x, y, z, altM, chalkDepthM, pedPhase, mode, ... }, trains: [{ id, kind, line, tunnel, halfLen, pos, vel }], follow: -1 | index } */
export async function startScene(page, spec) {
  await page.evaluate((spec) => {
    if (window.__tt?.stop) window.__tt.stop();
    const parts = window.__ug.audio.parts;
    const list = spec.trains.map((t) => ({ id: t.id, kind: t.kind || 'tube', line: t.line || 'northern', tunnel: !!t.tunnel, halfLen: t.halfLen || 51.8, x: t.pos[0], y: t.pos[1], z: t.pos[2] }));
    const T = window.__tt = { list, spec, t0: performance.now(), raf: 0, stopped: false, ctxT0: window.__ug.audio.now, samples: [], nose: null, tail: null };
    const f = spec.follow ?? -1;
    const rel = f >= 0 ? [spec.listener.x - spec.trains[f].pos[0], spec.listener.y - spec.trains[f].pos[1], spec.listener.z - spec.trains[f].pos[2]] : null;
    const L = spec.listener;
    const place = () => {
      const t = (performance.now() - T.t0) / 1000;
      for (let i = 0; i < list.length; i++) { const s = spec.trains[i]; list[i].x = s.pos[0] + s.vel[0] * t; list[i].y = s.pos[1] + s.vel[1] * t; list[i].z = s.pos[2] + s.vel[2] * t; }
      const d = { ...L };
      if (rel) { d.x = list[f].x + rel[0]; d.y = list[f].y + rel[1]; d.z = list[f].z + rel[2]; }
      window.__ug.audio.drive(d);
      if (spec.sfxTunnel) window.__ug.modes.sfx.tunnelTrain(spec.sfxTunnel[0], spec.sfxTunnel[1]);
      // analytic nose and tail of train 0 along its own velocity, on the audio clock
      if (spec.watch) {
        const s = spec.trains[0], v = Math.hypot(...s.vel), ux = s.vel[0] / v, uy = s.vel[1] / v, uz = s.vel[2] / v;
        const dx = L.x - list[0].x, dy = L.y - list[0].y, dz = L.z - list[0].z, a = dx * ux + dy * uy + dz * uz, hl = list[0].halfLen;
        const now = window.__ug.audio.now;
        if (T.nose === null && a <= hl) T.nose = now;
        if (T.tail === null && a <= -hl) T.tail = now;
      }
    };
    const loop = () => { if (T.stopped) return; place(); T.raf = requestAnimationFrame(loop); };
    place();
    parts.trains.setTestTrains(list);
    loop();
    T.stop = () => { T.stopped = true; cancelAnimationFrame(T.raf); parts.trains.setTestTrains(null); window.__tt = null; };
  }, spec);
}
export const stopScene = (page) => page.evaluate(() => { window.__tt?.stop?.(); });
/** Poll trains.debug() every `everyMs` for `forMs`; each sample is the voices, hooks and beds duck, with the audio-clock time. */
export const sampleTrains = (page, forMs, everyMs = 50) => page.evaluate(({ forMs, everyMs }) => new Promise((resolve) => {
  const out = [], t0 = performance.now();
  const iv = setInterval(() => {
    const a = window.__ug.audio, d = a.trains;
    out.push({ now: a.now, voices: d.voices, second: d.secondRead, through: d.through.active, hooks: d.hooks, t3: d.t3.count, duck: a.beds?.targets?.bedsDuckDb ?? 0,
      cands: d.candidates.filter((c) => c.id.startsWith('test')), rush: window.__ug.modes.sfx.levels()?.trainRush ?? null, peakRed: -a.reduction });
    if (performance.now() - t0 >= forMs) { clearInterval(iv); resolve(out); }
  }, everyMs);
}), { forMs, everyMs });
export const trainDebug = (page) => page.evaluate(() => window.__ug.audio.trains);
export async function setMaster(page, m) {
  await page.evaluate((m) => {
    const el = document.getElementById('masterHeight');
    el.value = String(m); el.dispatchEvent(new Event('input', { bubbles: true }));
    window.__ug.structureMorph.flush();
  }, m);
  return page.evaluate(() => window.__ug.camera.userData.masterHeightController.value);
}
