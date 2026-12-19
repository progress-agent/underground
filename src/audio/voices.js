// voices.js: the recorded voices the mode effects play (sprint 19Dec26s, Lane F). Built on the engine's counted node helpers and
// the bank's reference-counted buffers, so the ledger and the node counts see them.
//
//   LoopVoice   one recording read twice (design s0 rule 2): two sources on one buffer, the second half a loop later, panned
//               -width and +width, equal or slightly different rates. Optional loop region from the index (the burner's sustain),
//               optional attack (start from 0, before the loop region), high-pass, low-pass. Starts when its target is above
//               zero and the buffer is decoded; stops once quiet and no longer wanted.
//   playShot    one segment of a one-shot or a set, with a short envelope, optional low-pass and delay. Frees its nodes at the end.

const START_EPS = 0.002, STOP_EPS = 0.0004, QUIET_S = 1.5;

export class LoopVoice {
  /**
   * @param {object} kit  { E, bank, out } (out: the node the voice feeds)
   * @param {string} id   sound id in the bank
   * @param {object} o    { width, rateB (second read's rate relative to the first), hp (with hpHz), lp, tau, attack (start at 0 before the loop region),
   *                        secondDelayS (second read fades in over this long: the burner's attack plays once) }
   */
  constructor(kit, id, o = {}) {
    this.k = kit; this.id = id;
    this.width = o.width ?? 0.3; this.rateB = o.rateB ?? 1; this.hp = !!o.hp; this.lp = !!o.lp;
    this.tau = o.tau ?? 0.08; this.hpHz = o.hpHz ?? 20; this.attack = !!o.attack; this.secondFadeS = o.secondFadeS ?? 0;
    this.running = false; this.quietSince = -1; this.target = 0; this.gainNow = 0; this.starts = 0;
  }
  start(now) {
    const { E, bank, out } = this.k;
    const buf = bank.acquire(this.id);
    if (!buf) return false;
    const meta = bank.meta(this.id) || {};
    const ls = meta.loop ? meta.loop[0] : 0, le = meta.loop ? Math.min(meta.loop[1], buf.duration) : buf.duration;
    this.a = E.source(buf, { loop: true, loopStart: ls, loopEnd: le });
    this.b = E.source(buf, { loop: true, loopStart: ls, loopEnd: le, rate: this.rateB });
    this.pa = E.pan(-this.width); this.pb = E.pan(this.width);
    this.g = E.gain(0);
    this.gb = E.gain(this.secondFadeS > 0 ? 0 : 1);
    this.a.connect(this.pa).connect(this.g);
    this.b.connect(this.gb).connect(this.pb).connect(this.g);
    let tail = this.g;
    if (this.hp) { this.hpf = E.filter('highpass', this.hpHz, 0.7); tail.connect(this.hpf); tail = this.hpf; }
    if (this.lp) { this.lpf = E.filter('lowpass', 22000, 0.5); tail.connect(this.lpf); tail = this.lpf; }
    tail.connect(out);
    E.start(this.a, 0, this.attack ? 0 : ls);
    E.start(this.b, 0, ls + (le - ls) / 2);
    if (this.secondFadeS > 0) {
      const t = E.ctx.currentTime;
      this.gb.gain.setValueAtTime(0, t); this.gb.gain.setValueAtTime(0, t + this.secondFadeS * 0.5);
      this.gb.gain.linearRampToValueAtTime(1, t + this.secondFadeS * 1.5);
    }
    this.sg = E.slew(this.g.gain, this.tau, 1e-5);
    this.sra = E.slew(this.a.playbackRate, 0.12, 1e-4); this.srb = E.slew(this.b.playbackRate, 0.12, 1e-4);
    if (this.hpf) this.shp = E.slew(this.hpf.frequency, 0.1, 0.5);
    if (this.lpf) this.slp = E.slew(this.lpf.frequency, 0.1, 5);
    this.running = true; this.starts++; this.quietSince = -1;
    this.sg.jump(0);
    return true;
  }
  stop() {
    if (!this.running) return;
    const { E, bank } = this.k;
    E.kill(this.a, this.b);
    E.free(this.pa, this.pb, this.g, this.gb, this.hpf, this.lpf);
    this.a = this.b = this.pa = this.pb = this.g = this.gb = this.hpf = this.lpf = null;
    this.running = false; this.quietSince = -1;
    bank.drop(this.id);
  }
  /**
   * target: the gain at the voice (linear, 0 releases); rate: playback rate of the first read; lpHz / hpHz: filters (when the voice has them).
   * Returns true while the voice is running. Call at any steady cadence while wanted; call with target 0 to release.
   */
  drive(now, target, rate = 1, lpHz = 0, hpHz = 0) {
    const { bank } = this.k;
    this.target = target;
    if (!this.running) {
      if (target > START_EPS && bank.has(this.id)) { if (!this.start(now)) return false; } else return false;
    }
    this.sg.to(target);
    this.sra.to(rate); this.srb.to(rate * this.rateB);
    if (this.slp) this.slp.to(lpHz > 0 ? lpHz : 22000);
    if (this.shp && hpHz > 0) this.shp.to(hpHz);
    if (target < STOP_EPS) {
      if (!bank.wanted[this.id]) { this.stop(); return false; }
      if (this.quietSince < 0) this.quietSince = now; else if (now - this.quietSince > QUIET_S) { this.stop(); return false; }
    } else this.quietSince = -1;
    return true;
  }
  /** Fade out (the burner's 0.25 s release is tau 0.08) and stop when quiet. */
  release(now) { return this.drive(now, 0); }
}

/**
 * Play one segment of `id` now (or `delayS` later). Returns false when the sound is not decoded. The file is mastered at the
 * design's level, so gain 1 is that level; `lpHz` > 0 adds a low-pass. 4 ms in and 12 ms out keep the cut edges from clicking.
 * Shots counted in kit.shots (dev: the test reads kit.log). Returns false, and plays nothing, in the first 3 s after Unmute.
 */
export function playShot(kit, id, { seg = -1, gain = 1, rate = 1, pan = 0, lpHz = 0, delayS = 0, tag = '' } = {}) {
  const { E, bank, out } = kit;
  if (!E.eventsOpen()) return false;   // the event gate (acceptance Q2): footsteps, the board, the water events and every other shot wait out the first 3 s
  const buf = bank.acquire(id);
  if (!buf) return false;
  const meta = bank.meta(id) || {};
  let off = 0, dur = buf.duration;
  if (meta.segments && seg >= 0 && meta.segments[seg]) { off = meta.segments[seg][0]; dur = meta.segments[seg][1]; }
  dur = Math.max(0.02, Math.min(dur, buf.duration - off));
  const s = E.source(buf, { rate });
  const g = E.gain(0), p = E.pan(pan);
  const f = lpHz > 0 ? E.filter('lowpass', lpHz, 0.5) : null;
  if (f) s.connect(f).connect(g); else s.connect(g);
  g.connect(p).connect(out);
  const t = E.ctx.currentTime + delayS, len = dur / rate;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.004);
  g.gain.setValueAtTime(gain, Math.max(t + 0.004, t + len - 0.012));
  g.gain.linearRampToValueAtTime(0, t + len);
  E.start(s, delayS > 0 ? t : 0, off, dur);
  kit.shots = (kit.shots || 0) + 1;
  s._ugShot = { id, f, g, p };
  (kit.live ||= new Set()).add(s);
  s.onended = () => { kit.live.delete(s); s._ugShot = null; E.free(s, f, g, p); bank.drop(id); };
  return true;
}

/** Stop every shot still sounding and free its nodes (the engine went quiet: mute, hidden tab). Their end handlers never run. */
export function stopShots(kit) {
  if (!kit?.live) return;
  const { E, bank } = kit;
  for (const s of kit.live) {
    const o = s._ugShot; s.onended = null; s._ugShot = null;
    E.kill(s); E.free(o.f, o.g, o.p); bank.drop(o.id);
  }
  kit.live.clear();
}
