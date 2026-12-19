// engine.js: the AudioContext, the master chain and the lifecycle (sprint 19Dec26s, Lane E).
//
// One owner of "may sound come out, and how loud". Beds, events, mode effects and (later) trains all feed `E.mix`;
// everything downstream is here and only here:
//
//   mix -> openLP (the Unmute filter) -> fade (Unmute curve, mute, hidden tab) -> vol (the player's volume)
//       -> limiter (safety, design s9) -> trim -> destination      (and, in the dev build, an analyser tap after the limiter)
//
// Nothing exists before the Unmute click: createContext() is only reached from unmute(), which main.js calls inside the
// click handler (so it is a user gesture on Safari and Chrome both). Mute, volume and the hidden tab are three separate
// pieces of intent: the setters never overwrite each other (the old engine's hidden-tab volume bug).

import { UNMUTE_S, UNMUTE_FILTER_FROM_HZ, FIRST_EVENT_S, unmuteGain, DEFAULT_VOLUME, clamp } from './curves.js';

export const MUTE_FADE_S = 0.4;
export const HIDE_FADE_S = 0.2;
export const HIDE_SUSPEND_AFTER_S = 0.35;
export const RETURN_FADE_S = 0.3;
export const UNLOCK_TIMEOUT_MS = 1500;
export const LIMITER = { threshold: -6, knee: 3, ratio: 20, attack: 0.002, release: 0.2 }; // design s9
/** Chrome's DynamicsCompressor adds make-up gain; this trim after it cancels it so levels read at the output are the design's. */
export const OUTPUT_TRIM = 0.81; // measured in tests/audio-engine.spec.js (see notes.md)
const SEGMENTS = 25;

export function createEngine({ tap = false, onState = null } = {}) {
  const E = {
    ctx: null,
    /** 'off' (never unmuted), 'unlocking', 'on', 'interrupted', 'failed' */
    state: 'off',
    muted: true, hidden: false, volume: DEFAULT_VOLUME,
    nodeCount: 0, voices: 0,
    mix: null, analyser: null, limiter: null,
    hooks: { silenced: null, audible: null, resumed: null },
    unmuteAt: -1,           // ctx time of the last Unmute (for the first-3-s rule)
    boostUntil: 0,
    log: [],                // dev: lifecycle events
  };
  let openLP, fade, vol, trim, limiter;
  let fadeModel = { kind: 'lin', t0: 0, from: 0, to: 0, dur: 0 };
  let suspendTimer = 0, silenceTimer = 0, unlockTimer = 0;
  let retryBound = false;

  const emit = (s) => { E.state = s; E.log.push(s); if (onState) onState(s); };
  const nowT = () => E.ctx.currentTime;

  // ── node helpers (counted, so tests can see leaks) ──────────────────────
  E.gain = (v = 1) => { const n = E.ctx.createGain(); n.gain.value = v; E.nodeCount++; return n; };
  E.filter = (type, f, q = 0.5) => { const n = E.ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; E.nodeCount++; return n; };
  E.pan = (p = 0) => { const n = E.ctx.createStereoPanner(); n.pan.value = p; E.nodeCount++; return n; };
  /** A tone source, counted like the others; start() it with E.start and take it down with E.kill. */
  E.osc = (type, hz) => { const n = E.ctx.createOscillator(); n.type = type; n.frequency.value = hz; E.nodeCount++; n._ugLive = false; return n; };
  E.delay = (t, max = 1) => { const n = E.ctx.createDelay(max); n.delayTime.value = t; E.nodeCount++; return n; };
  E.merger = (n = 2) => { const m = E.ctx.createChannelMerger(n); E.nodeCount++; return m; };
  /** A looping or one-shot buffer source; counts as a voice from start() to its end. */
  E.source = (buffer, { loop = false, loopStart = 0, loopEnd = 0, rate = 1 } = {}) => {
    const s = E.ctx.createBufferSource();
    s.buffer = buffer; s.loop = loop;
    if (loop && loopEnd > loopStart) { s.loopStart = loopStart; s.loopEnd = loopEnd; }
    s.playbackRate.value = rate;
    E.nodeCount++;
    s._ugLive = false;
    return s;
  };
  E.start = (s, when = 0, offset = 0, dur) => {
    if (dur === undefined) s.start(when, offset); else s.start(when, offset, dur);
    if (!s._ugLive) { s._ugLive = true; E.voices++; }
  };
  E.stop = (s, when = 0) => { try { s.stop(when); } catch (_) { /* already stopped */ } };
  /** Disconnect and forget nodes (and the voice count of a source that was started). */
  E.free = (...nodes) => {
    for (const n of nodes) {
      if (!n) continue;
      try { n.disconnect(); } catch (_) { /* noop */ }
      if (n._ugLive) { n._ugLive = false; E.voices--; }
      E.nodeCount--;
    }
  };
  /** Stop a source now and free it. */
  E.kill = (...srcs) => { for (const s of srcs) { if (!s) continue; E.stop(s); E.free(s); } };
  /** Teleport and similar: every slew runs at least this slowly for `s` seconds (design s3: crossfade in 0.6 s). */
  E.boost = (s) => { E.boostUntil = Math.max(E.boostUntil, (E.ctx ? nowT() : 0) + s); };
  E.tau = (base) => (E.ctx && nowT() < E.boostUntil ? Math.max(base, 0.2) : base);
  /** A param that is only written when its target moves more than eps. */
  E.slew = (param, tau, eps = 1e-4) => {
    let last = -1e12; // never NaN: abs(v - NaN) > eps is false and the first write would be skipped
    return {
      param,
      to(v) { if (!(Math.abs(v - last) > eps)) return; last = v; param.setTargetAtTime(v, nowT(), E.tau(tau)); },
      jump(v) { last = v; param.cancelScheduledValues(nowT()); param.setValueAtTime(v, nowT()); },
    };
  };

  // ── master fade bookkeeping: the fade gain's value is modelled so a ramp can start from where it is ──
  function fadeNow(t) {
    const m = fadeModel;
    if (m.kind === 'unmute') return unmuteGain(t - m.t0);
    if (m.dur <= 0 || t >= m.t0 + m.dur) return m.to;
    if (t <= m.t0) return m.from;
    return m.from + (m.to - m.from) * ((t - m.t0) / m.dur);
  }
  function fadeTo(target, dur) {
    const t = nowT(), v0 = fadeNow(t), p = fade.gain;
    p.cancelScheduledValues(t);
    p.setValueAtTime(v0, t);
    p.linearRampToValueAtTime(target, t + Math.max(0.005, dur));
    fadeModel = { kind: 'lin', t0: t, from: v0, to: target, dur };
  }
  function unmuteCurve() {
    const t = nowT(), p = fade.gain;
    p.cancelScheduledValues(t);
    p.setValueAtTime(0, t);
    for (let i = 1; i <= SEGMENTS; i++) p.linearRampToValueAtTime(unmuteGain(UNMUTE_S * i / SEGMENTS), t + UNMUTE_S * i / SEGMENTS);
    fadeModel = { kind: 'unmute', t0: t, from: 0, to: 1, dur: UNMUTE_S };
    const f = openLP.frequency, top = Math.min(22000, E.ctx.sampleRate / 2 - 100);
    f.cancelScheduledValues(t);
    f.setValueAtTime(UNMUTE_FILTER_FROM_HZ, t);
    f.exponentialRampToValueAtTime(top, t + UNMUTE_S);
    E.unmuteAt = t;
  }
  E.fadeValue = () => (E.ctx ? fadeNow(nowT()) : 0);

  // ── context ──────────────────────────────────────────────────────────────
  function createContext() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return false;
    E.ctx = new AC({ latencyHint: 'playback' });
    const ctx = E.ctx;
    E.mix = E.gain(1);
    openLP = E.filter('lowpass', Math.min(22000, ctx.sampleRate / 2 - 100), 0.5);
    fade = E.gain(0);
    vol = E.gain(E.volume / DEFAULT_VOLUME);
    limiter = ctx.createDynamicsCompressor(); E.nodeCount++;
    limiter.threshold.value = LIMITER.threshold; limiter.knee.value = LIMITER.knee; limiter.ratio.value = LIMITER.ratio;
    limiter.attack.value = LIMITER.attack; limiter.release.value = LIMITER.release;
    trim = E.gain(OUTPUT_TRIM);
    E.mix.connect(openLP).connect(fade).connect(vol).connect(limiter).connect(trim).connect(ctx.destination);
    E.limiter = limiter;
    if (tap) {
      const an = ctx.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = 0; E.nodeCount++;
      trim.connect(an); E.analyser = an;
    }
    ctx.onstatechange = onCtxState;
    bindListeners();
    return true;
  }

  function onCtxState() {
    const s = E.ctx?.state;
    if (s === 'running') {
      if (E.state === 'unlocking') becomeAudible();
      else if (E.state === 'interrupted' && !E.muted && !E.hidden) { emit('on'); fadeTo(1, RETURN_FADE_S); E.hooks.resumed?.(); }
    } else if ((s === 'interrupted' || s === 'suspended') && E.state === 'on' && !E.hidden && suspendTimer === 0) {
      emit('interrupted'); // the system took the output (a call, Siri, a locked iPhone): recovery waits for a gesture or the tab coming back
    }
  }

  function tryResume() {
    const ctx = E.ctx;
    if (!ctx || ctx.state === 'closed' || E.muted || E.hidden) return;
    if (ctx.state !== 'running') { try { ctx.resume().catch(() => {}); } catch (_) { /* noop */ } }
  }
  function bindListeners() {
    if (retryBound) return;
    retryBound = true;
    // Only after the player pressed Unmute: a gesture while the context is not running retries the resume.
    for (const ev of ['pointerdown', 'click', 'keydown', 'touchend']) globalThis.addEventListener?.(ev, tryResume, { passive: true });
    globalThis.addEventListener?.('pageshow', tryResume);
    globalThis.addEventListener?.('focus', tryResume);
  }

  function becomeAudible() {
    clearTimeout(unlockTimer); unlockTimer = 0;
    if (E.muted || E.hidden) { emit(E.muted ? 'on' : E.state); return; }
    emit('on');
    unmuteCurve();
    E.hooks.audible?.();
  }

  // ── public intent ────────────────────────────────────────────────────────
  /** Called inside the Unmute click. Creates or resumes the context; the curve starts once it is running. */
  E.unmute = () => {
    clearTimeout(silenceTimer); silenceTimer = 0;
    E.muted = false;
    if (!E.ctx && !createContext()) { E.muted = true; emit('failed'); return false; }
    if (E.hidden) { emit('unlocking'); return true; } // becomes audible when the tab returns
    const ctx = E.ctx;
    if (ctx.state === 'running') {
      if (E.state === 'on' || E.state === 'interrupted') { emit('on'); unmuteCurve(); E.hooks.audible?.(); }
      else becomeAudible();
    } else {
      emit('unlocking');
      try { ctx.resume().catch(() => {}); } catch (_) { /* noop */ }
      clearTimeout(unlockTimer);
      unlockTimer = setTimeout(() => {
        if (E.ctx && E.ctx.state !== 'running' && E.state === 'unlocking') { E.muted = true; emit('failed'); }
      }, UNLOCK_TIMEOUT_MS);
    }
    return true;
  };
  E.mute = () => {
    if (E.muted) return;
    E.muted = true;
    clearTimeout(unlockTimer); unlockTimer = 0;
    if (!E.ctx) return;
    if (E.state === 'unlocking') { emit('on'); }
    fadeTo(0, MUTE_FADE_S);
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(() => { silenceTimer = 0; if (E.muted) E.hooks.silenced?.(); }, (MUTE_FADE_S + 0.05) * 1000);
  };
  E.setMuted = (m) => (m ? E.mute() : E.unmute());
  E.setVolume = (v) => {
    E.volume = clamp(v, 0, 1);
    if (vol) vol.gain.setTargetAtTime(E.volume / DEFAULT_VOLUME, nowT(), 0.05);
  };
  /** Hidden tab: fade, then suspend; return to the player's last choice (muted stays muted). */
  E.setHidden = (hidden) => {
    if (hidden === E.hidden) return;
    E.hidden = hidden;
    const ctx = E.ctx;
    if (!ctx) return;
    if (hidden) {
      fadeTo(0, HIDE_FADE_S);
      clearTimeout(suspendTimer);
      suspendTimer = setTimeout(() => {
        suspendTimer = 0;
        if (E.hidden && ctx.state === 'running') ctx.suspend().catch(() => {});
      }, HIDE_SUSPEND_AFTER_S * 1000);
    } else {
      clearTimeout(suspendTimer); suspendTimer = 0;
      const back = () => {
        if (E.muted) { return; }
        if (E.state === 'unlocking') becomeAudible();
        else { fadeTo(1, RETURN_FADE_S); E.hooks.resumed?.(); }
      };
      if (ctx.state === 'running') back();
      else ctx.resume().then(() => { if (!E.hidden) back(); }).catch(() => {});
    }
  };
  /** Should per-frame work happen at all? Muted, hidden or not yet unmuted costs nothing. */
  E.active = () => !!E.ctx && !E.muted && !E.hidden && E.ctx.state === 'running' && (E.state === 'on');
  E.audible = () => E.active();
  /** The one event gate: false while muted, hidden or not yet on, and in the first FIRST_EVENT_S seconds after the last Unmute. Every one-shot player asks it before it makes a node. */
  E.eventsOpen = () => E.active() && E.ctx.currentTime >= E.unmuteAt + FIRST_EVENT_S;
  E.dispose = () => {
    clearTimeout(suspendTimer); clearTimeout(silenceTimer); clearTimeout(unlockTimer);
    try { E.ctx?.close(); } catch (_) { /* noop */ }
    E.ctx = null; E.state = 'off'; E.muted = true;
  };
  return E;
}
