// train-feed.js: the Pedestrian's close-pass state, handed to the recorded train voices (sprint 19Dec26s, Lane T).
//
// mode-sfx.js's tunnelTrain(rush, rumble) used to synthesise the pass. It now calls feedTunnelPass(), which stores the two
// 0..1 values here; src/audio/trains.js reads them as one more signal for its through-the-viewer logic (design s5: "the
// Pedestrian close-pass state, whose rush and rumble values can drive it"). No imports: mode-sfx.js can take it freely.

const S = { rush: 0, rumble: 0, stamp: -1e9, live: false };
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Called by mode-sfx.js every frame the Pedestrian is running. Returns true when the recorded train voices have taken the
 * pass over (the old synthesised voice then stays silent); false while they are not running (no recordings, muted).
 */
export function feedTunnelPass(rush, rumble) {
  S.rush = rush > 0 ? rush : 0; S.rumble = rumble > 0 ? rumble : 0; S.stamp = now();
  return S.live;
}
/** trains.js: the last fed values, or zeros when the Pedestrian has not fed them for 250 ms. */
export function readTunnelPass(out) {
  const fresh = now() - S.stamp < 250;
  out.rush = fresh ? S.rush : 0; out.rumble = fresh ? S.rumble : 0;
  return out;
}
/** trains.js says whether its voices are running (so the synth can fall back when there is nothing recorded to play). */
export function setRecordedTrainsLive(on) { S.live = !!on; }
