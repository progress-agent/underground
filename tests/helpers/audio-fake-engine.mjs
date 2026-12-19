// A fake engine, bank and graph for node tests of src/audio/beds.js (and the players that sit on it): the same helper surface as
// engine.js (gain, filter, pan, delay, merger, source, start, stop, free, kill, slew) over plain recording objects, a clock the test
// moves, and a graph the test can walk to read what a one-shot really sends where (peak gain along every path).

class Param {
  constructor(v) { this.value = v; this.events = []; }
  setValueAtTime(v, t) { this.events.push({ k: 'set', v, t }); if (t <= 0) this.value = v; return this; }
  linearRampToValueAtTime(v, t) { this.events.push({ k: 'ramp', v, t }); return this; }
  exponentialRampToValueAtTime(v, t) { this.events.push({ k: 'ramp', v, t }); return this; }
  setTargetAtTime(v, t) { this.events.push({ k: 'target', v, t }); this.value = v; return this; }
  cancelScheduledValues() { this.events.length = 0; return this; }
  /** Largest magnitude the param is ever scheduled to reach (an envelope's plateau). */
  peak() { let m = Math.abs(this.value); for (const e of this.events) m = Math.max(m, Math.abs(e.v)); return m; }
}

export function makeFake({ sounds = {} } = {}) {
  const clock = { t: 0 };
  const all = [];
  const mk = (kind, props = {}) => {
    const n = { kind, out: [], freed: false, started: false, stopped: false, ...props };
    n.connect = (d) => { n.out.push(d); return d; };
    n.disconnect = () => { n.out.length = 0; };
    all.push(n);
    return n;
  };
  const E = {
    ctx: { get currentTime() { return clock.t; }, sampleRate: 48000 },
    muted: false, unmuteAt: 0, nodeCount: 0, voices: 0, boostUntil: 0,
    activeNow: true,
    active() { return E.activeNow; },
  };
  E.gain = (v = 1) => { E.nodeCount++; return mk('gain', { gain: new Param(v) }); };
  E.filter = (type, f, q) => { E.nodeCount++; return mk('filter', { type, frequency: new Param(f), Q: new Param(q) }); };
  E.pan = (p = 0) => { E.nodeCount++; return mk('pan', { pan: new Param(p) }); };
  E.delay = (t) => { E.nodeCount++; return mk('delay', { delayTime: new Param(t) }); };
  E.merger = () => { E.nodeCount++; return mk('merger'); };
  E.source = (buffer, { loop = false, rate = 1 } = {}) => { E.nodeCount++; return mk('source', { buffer, loop, playbackRate: new Param(rate), _ugLive: false }); };
  E.start = (s, when = 0, offset = 0, dur) => { s.started = true; s.startAt = clock.t; s.offset = offset; s.dur = dur; if (!s._ugLive) { s._ugLive = true; E.voices++; } };
  E.stop = (s) => { s.stopped = true; };
  E.free = (...nodes) => { for (const n of nodes) { if (!n) continue; n.out.length = 0; n.freed = true; if (n._ugLive) { n._ugLive = false; E.voices--; } E.nodeCount--; } };
  E.kill = (...srcs) => { for (const s of srcs) { if (!s) continue; E.stop(s); E.free(s); } };
  E.boost = () => {};
  E.slew = (param) => ({ param, to(v) { param.value = v; }, jump(v) { param.value = v; } });
  E.eventsOpen = () => E.active() && clock.t >= E.unmuteAt + 3;
  E.mix = mk('mix');
  E.sources = () => all.filter((n) => n.kind === 'source');
  /** Sources started and neither stopped nor freed. */
  E.running = () => all.filter((n) => n.kind === 'source' && n.started && !n.stopped && !n.freed);

  const bank = {
    wanted: Object.create(null), ledger: { now: 0 }, drops: 0,
    has: (id) => !!sounds[id],
    meta: (id) => sounds[id]?.meta ?? null,
    acquire: (id) => sounds[id]?.buffer ?? null,
    drop: () => { bank.drops++; },
    sync: (w) => { bank.wanted = w; },
    buffers: sounds,
  };
  const trains = {
    chalkVoiceAgeS: () => Infinity, tunnelApproachInS: () => Infinity, tunnelSuctionDb: () => 0, predictedLevelDb: () => -120, bedDuckDb: () => 0,
  };
  /** Peak transfer from `from` to `to`: the product of the peak gain of every gain node on the way (max over paths; panners and filters are 1). */
  function transfer(from, to, seen = new Set()) {
    if (from === to) return 1;
    if (seen.has(from)) return 0;
    seen.add(from);
    const own = from.kind === 'gain' ? from.gain.peak() : 1;
    let best = 0;
    for (const d of from.out) best = Math.max(best, transfer(d, to, new Set(seen)));
    return own * best;
  }
  return { E, bank, trains, clock, all, transfer };
}

export const fakeBuffer = (seconds = 1) => ({ duration: seconds, length: Math.round(seconds * 48000), numberOfChannels: 1 });
export const fakeSounds = (spec) => Object.fromEntries(Object.entries(spec).map(([id, m]) => [id, { buffer: fakeBuffer(m.seconds ?? 1), meta: { seconds: 1, ...m } }]));
