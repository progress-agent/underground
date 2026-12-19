// reverb.js: the chalk's feedback-delay reverb (design s4). Built on approach, disconnected after; live nowhere else.
//
//   input -> low-pass 2.5 kHz -> pre-delay 70 ms -> all-pass 23.1 ms -> all-pass 37.3 ms
//         -> four parallel feedback combs (79.7, 97.1, 113.3, 131.9 ms; each: delay, low-pass 1.6 kHz Q 0.5, gain 10^(-3 x delay / RT60))
//         -> combs 1 and 3 left, 2 and 4 right -> wet gain -> out
// RT60 4.5 s under c = 20 m rising to 6.5 s by 120 m. No convolution.

import { COMB_DELAYS_S, combGains } from './curves.js';

export const REVERB_WET = 1.0; // the wet level is set by the sends, calibrated against the real assets by listening (notes.md)
export const ALLPASS = [{ t: 0.0231, g: 0.6 }, { t: 0.0373, g: 0.6 }];
const DAMP_HZ = 1600, DAMP_Q = -6, /* Chrome's lowpass Q is in dB: the design's linear 0.5 is -6 dB; at 0 or +0.5 dB the comb loop grows without bound */ IN_LP_HZ = 2500, PREDELAY_S = 0.07;

/** Returns { input, output, setRt60(rt60), nodes: [...], dispose() }. Every node is counted through the engine. */
export function buildChalkReverb(E, rt60 = 4.5) {
  const nodes = [];
  const add = (n) => { nodes.push(n); return n; };
  const input = add(E.gain(1));
  const inLP = add(E.filter('lowpass', IN_LP_HZ, 0.7));
  const pre = add(E.delay(PREDELAY_S, 0.2));
  input.connect(inLP).connect(pre);
  let tail = pre;
  for (const ap of ALLPASS) {
    // u = x + g u[n-D]; y = -g u + u[n-D]
    const sum = add(E.gain(1)), dly = add(E.delay(ap.t, 0.2)), fb = add(E.gain(ap.g)), ff = add(E.gain(-ap.g));
    const out = add(E.gain(1));
    tail.connect(sum);
    sum.connect(dly); dly.connect(fb); fb.connect(sum);
    sum.connect(ff); ff.connect(out); dly.connect(out);
    tail = out;
  }
  const gains = combGains(rt60);
  const merger = add(E.merger(2));
  const fbs = [];
  for (let i = 0; i < 4; i++) {
    const sum = add(E.gain(1)), dly = add(E.delay(COMB_DELAYS_S[i], 0.3));
    const damp = add(E.filter('lowpass', DAMP_HZ, DAMP_Q)); // -6 dB (linear 0.5): any resonance peak above -3 dB makes the feedback loop unstable in Chrome
    const fb = add(E.gain(gains[i]));
    const tap = add(E.gain(0.5));
    tail.connect(sum);
    sum.connect(dly); dly.connect(damp); damp.connect(fb); fb.connect(sum);
    damp.connect(tap);
    tap.connect(merger, 0, i % 2); // 1 and 3 (index 0, 2) left; 2 and 4 right
    fbs.push(fb);
  }
  const output = add(E.gain(REVERB_WET));
  merger.connect(output);
  const scratch = [0, 0, 0, 0];
  return {
    input, output, nodes,
    rt60,
    setRt60(r, E2 = E) {
      if (Math.abs(r - this.rt60) < 0.05) return;
      this.rt60 = r; combGains(r, scratch);
      const t = E2.ctx.currentTime;
      for (let i = 0; i < 4; i++) fbs[i].gain.setTargetAtTime(scratch[i], t, 1.5);
    },
    dispose() { E.free(...nodes); nodes.length = 0; },
  };
}
export const REVERB_NODE_COUNT = 1 + 1 + 1 + 2 * 5 + 1 + 4 * 5 + 1; // input, in-LP, pre-delay, 2 all-pass x (sum, delay, fb, ff, out), merger, 4 combs x (sum, delay, damp, fb, tap), output
