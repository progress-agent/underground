// debug.js: dev-build measuring helpers for the output tap (sprint 19Dec26s). Never imported in production.
//
// The tap is an AnalyserNode after the limiter (engine.analyser) for quick level reads, plus an opt-in ring recorder
// (a ScriptProcessorNode, deprecated but gapless in every browser) so tests can measure whole windows exactly.
// RMS in dBFS, band levels (150 Hz to 1 kHz, 4 to 16 kHz), spectral flatness 200 Hz to 8 kHz (geometric over arithmetic
// mean of power, Welch-averaged over 4096-point Hann frames) over the last N seconds.

const N = 4096;

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
let hann = null, hannSum2 = 0;
function ensureHann() {
  if (hann) return;
  hann = new Float32Array(N);
  for (let i = 0; i < N; i++) { hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)); hannSum2 += hann[i] * hann[i]; }
}

/** Mean power per FFT bin (Welch), hop N/2. Returns Float64Array(N/2+1) of mean-square contributions per bin. */
export function psd(x) {
  ensureHann();
  const out = new Float64Array(N / 2 + 1);
  const re = new Float64Array(N), im = new Float64Array(N);
  let frames = 0;
  for (let s = 0; s + N <= x.length; s += N / 2) {
    for (let i = 0; i < N; i++) { re[i] = x[s + i] * hann[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k <= N / 2; k++) out[k] += (re[k] * re[k] + im[k] * im[k]) * (k === 0 || k === N / 2 ? 1 : 2) / (N * hannSum2);
    frames++;
  }
  if (frames) for (let k = 0; k < out.length; k++) out[k] /= frames;
  return out;
}
const toDb = (p) => 10 * Math.log10(Math.max(p, 1e-20));
export function rmsDb(x) { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return toDb(s / Math.max(1, x.length)); }
export function bandDb(x, f0, f1, sr) {
  const p = psd(x); let sum = 0;
  for (let k = 0; k < p.length; k++) { const f = k * sr / N; if (f >= f0 && f < f1) sum += p[k]; }
  return toDb(sum);
}
/** Spectral flatness 200 Hz to 8 kHz: geometric over arithmetic mean of the Welch power. */
export function flatness(x, sr, f0 = 200, f1 = 8000) {
  const p = psd(x); let n = 0, ls = 0, as = 0;
  for (let k = 0; k < p.length; k++) { const f = k * sr / N; if (f >= f0 && f < f1) { const v = Math.max(p[k], 1e-20); ls += Math.log(v); as += v; n++; } }
  return n ? Math.exp(ls / n) / (as / n) : 0;
}
export function maxJump(x) { let m = 0; for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m; }
export function peakDb(x) { let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); return toDb(m * m); }

export function createTap(E) {
  let proc = null, ring = null, wr = 0, filled = 0, total = 0, t0 = null;
  const api = {
    enable(seconds = 12) {
      if (proc || !E.ctx) return false;
      const len = Math.ceil(E.ctx.sampleRate * seconds);
      ring = new Float32Array(len); wr = 0; filled = 0; total = 0; t0 = null;
      proc = E.ctx.createScriptProcessor(1024, 1, 1);
      proc.onaudioprocess = (e) => {
        const d = e.inputBuffer.getChannelData(0);
        if (t0 === null) t0 = e.playbackTime;
        for (let i = 0; i < d.length; i++) { ring[wr] = d[i]; wr = (wr + 1) % ring.length; }
        filled = Math.min(ring.length, filled + d.length); total += d.length;
      };
      E.analyser.connect(proc); proc.connect(E.ctx.destination); // a silent sink so the processor runs
      return true;
    },
    get enabled() { return !!proc; },
    /** The last `seconds` of output, offset `endAgo` seconds back from now (mono, post limiter). */
    window(seconds, endAgo = 0) {
      const sr = E.ctx.sampleRate, n = Math.min(Math.floor(seconds * sr), filled), skip = Math.floor(endAgo * sr);
      const out = new Float32Array(n);
      let i0 = (wr - skip - n + ring.length * 2) % ring.length;
      for (let i = 0; i < n; i++) out[i] = ring[(i0 + i) % ring.length];
      return out;
    },
    /** Output between two context times (seconds, the clock of engine.unmuteAt), if still in the ring. */
    between(a, b) {
      const sr = E.ctx.sampleRate;
      let i0 = Math.round((a - t0) * sr), i1 = Math.round((b - t0) * sr);
      i0 = Math.max(i0, total - filled); i1 = Math.min(i1, total);
      const n = Math.max(0, i1 - i0), out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = ring[(i0 + i) % ring.length];
      return out;
    },
    /** Output from `a` to `b` seconds after the last Unmute. */
    sinceUnmute(a, b) { return api.between(E.unmuteAt + a, E.unmuteAt + b); },
    get t0() { return t0; },
    sampleRate: () => E.ctx.sampleRate,
    rmsOf: (x) => rmsDb(x), bandOf: (x, f0, f1) => bandDb(x, f0, f1, E.ctx.sampleRate), flatnessOf: (x) => flatness(x, E.ctx.sampleRate), peakOf: (x) => peakDb(x), maxJumpOf: (x) => maxJump(x),
    rmsDb(seconds, endAgo = 0) { return rmsDb(api.window(seconds, endAgo)); },
    peakDb(seconds, endAgo = 0) { return peakDb(api.window(seconds, endAgo)); },
    low(seconds, endAgo = 0) { return bandDb(api.window(seconds, endAgo), 150, 1000, E.ctx.sampleRate); },
    high(seconds, endAgo = 0) { return bandDb(api.window(seconds, endAgo), 4000, 16000, E.ctx.sampleRate); },
    flatness(seconds, endAgo = 0) { return flatness(api.window(seconds, endAgo), E.ctx.sampleRate); },
    maxJump(seconds, endAgo = 0) { return maxJump(api.window(seconds, endAgo)); },
    /** Analyser-based: RMS of the last 4096 samples, dBFS. */
    quickRmsDb() {
      const a = E.analyser; if (!a) return -Infinity;
      const b = new Float32Array(a.fftSize); a.getFloatTimeDomainData(b); return rmsDb(b);
    },
    /** RMS (dBFS) of consecutive 100 ms windows, newest last, over the last `seconds`. */
    windows(seconds, hopS = 0.1, endAgo = 0) {
      const sr = E.ctx.sampleRate, w = api.window(seconds, endAgo), h = Math.floor(hopS * sr), out = [];
      for (let s = 0; s + h <= w.length; s += h) out.push(w.subarray(s, s + h));
      return out;
    },
    /** Per 100 ms: RMS dBFS and the 4 to 16 kHz band level (for the Unmute test). Every window is analysed whole, at any sample rate. */
    perWindow(seconds, hopS = 0.1, endAgo = 0, win = null) {
      const sr = E.ctx.sampleRate;
      const all = win || api.window(seconds, endAgo), h = Math.floor(hopS * sr), parts = [];
      for (let s = 0; s + h <= all.length; s += h) parts.push(all.subarray(s, s + h));
      return parts.map((w) => ({ rms: rmsDb(w), high: windowBandDb(w, 4000, 16000, sr) }));
    },
  };
  return api;
}
const nextPow2 = (n) => { let p = 1; while (p < n) p <<= 1; return p; };
/**
 * The mean square (dB) of the part of one window that lies between f0 and f1: every sample of `w` is used (a 100 ms window is 4,800
 * samples at 48 kHz and 8,820 at 88.2 kHz), zero-padded to the next power of two, not tapered, so a burst at either edge counts in full.
 * By Parseval the band's mean square is 2 x sum |X_k|^2 over its bins / (M x len); the whole spectrum would give the window's own RMS.
 */
export function windowBandDb(w, f0, f1, sr) {
  const len = w.length, M = nextPow2(Math.max(2, len));
  const re = new Float64Array(M), im = new Float64Array(M);
  for (let i = 0; i < len; i++) re[i] = w[i];
  fft(re, im);
  let sum = 0;
  for (let k = 1; k < M / 2; k++) { const f = k * sr / M; if (f >= f0 && f < f1) sum += 2 * (re[k] * re[k] + im[k] * im[k]); }
  return toDb(sum / (M * Math.max(1, len)));
}
