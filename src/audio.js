// audio.js: the facade over src/audio/ (sprint 19Dec26s, Lane E). main.js and the modes talk to this file only.
//
//   src/audio/engine.js   context, master chain, Unmute / mute / volume / hidden tab / interruption, limiter
//   src/audio/bank.js     fetch once after Unmute, decode on demand one at a time, reference counts, the ledger
//   src/audio/beds.js     the altitude, ground-crossing, depth, chalk, water and tunnel beds; spots; the chalk reverb
//   src/audio/curves.js   the pure arithmetic (unit-tested)
//   src/audio/trains.js   Lane T's interface (silent for now)
//   src/audio/surface.js  the underfoot class for footsteps and the board; src/audio/foot.js the walker's shared state and residency (Lane F)
//
// Nothing is created, fetched or decoded before the Unmute click: setMuted(false), called inside that click, is the unlock.
// The procedural beds, the Thames emitter ring and the brown-noise train pool of the old engine are gone (Jordan: "a white
// noise generator"). The per-frame state is ONE object (createAudioState) main.js fills and this file finishes.

import { createEngine } from './audio/engine.js';
import { createBank } from './audio/bank.js';
import { createBeds } from './audio/beds.js';
import { createTrains } from './audio/trains.js';
import { createRiverProbe } from './audio/river.js';
import { createAudioState } from './audio/state.js';
import { surface } from './audio/surface.js';
import { FOOT, footResidency } from './audio/foot.js';
import { clamp } from './audio/curves.js';
import { createTap } from './audio/debug.js'; // dev only: unused (and dropped) in production builds

export { createAudioState };

const DEV = !!(import.meta.env && import.meta.env.DEV);
let E = null, bank = null, beds = null, trains = null, tapApi = null;
const probe = createRiverProbe();
const Q = { w: 1e6, dx: 0, dz: 0 };
let pendingVolume = 0.6;
let pendingHidden = false;
let trainSystemRef = null;
let override = null;
let lastState = null;
let hasPrev = false, px = 0, py = 0, pz = 0, pH = 0;
let clockT = 0;
let forcedTeleport = false;
let stateListener = null;
let fleetOpts = null;
const ruleQueue = [];

function indexUrl() {
  if (DEV) {
    const u = new URLSearchParams(globalThis.location?.search || '').get('audioindex');
    if (u) return u;
  }
  return '/audio/index.json';
}

function build() {
  if (E) return;
  E = createEngine({ tap: DEV, onState: (s) => { if (stateListener) stateListener(s); } });
  bank = createBank({ engine: E, indexUrl: indexUrl() });
  trains = createTrains();
  E.setVolume(pendingVolume);
  E.hooks.audible = () => { hasPrev = false; beds?.onAudible(); };
  E.hooks.resumed = () => { hasPrev = false; beds?.onAudible(); };
  E.hooks.silenced = () => { beds?.stopAll(); trains?.stopAll?.(); FOOT.stop?.(); bank.releaseAll(); };
  // beds need the context's nodes, so they are made once the context exists (E.unmute creates it)
}

function ensureBeds() {
  if (beds || !E.ctx) return;
  beds = createBeds({ E, bank, trains });
  trains.attach({ E, bank, buses: beds.buses, addResidencyRule: beds.addResidencyRule });
  if (fleetOpts) trains.setFleets(fleetOpts);
  beds.addResidencyRule(footResidency); // Lane F: steps, board, bodies and water events (design s11)
  for (const r of ruleQueue) beds.addResidencyRule(r);
  if (DEV) installDebug();
}

/** Called once per click on Unmute (inside the click handler: this is the unlock). */
function unlock() {
  build();
  const ok = E.unmute();
  if (E.ctx) { ensureBeds(); bank.load(); if (pendingHidden) E.setHidden(true); }
  return ok;
}

// ── API kept from the old engine (main.js imports) ────────────────────────
/** Kept so old call sites compile: audio is created by the Unmute click, never by a first gesture. */
export function initAudio() { return !!E?.ctx; }
export function isAudioReady() { return !!E?.ctx && E.state !== 'off'; }
/** Is anything sounding or about to? main.js builds the per-frame state only then. */
export function isAudioActive() { return !!E && E.active(); }
export function setMuted(muted) {
  if (muted) { if (E) E.mute(); return; }
  unlock();
}
export function isMuted() { return !E || E.muted; }
export function setMasterVolume(v) {
  pendingVolume = clamp(v, 0, 1);
  E?.setVolume(pendingVolume);
}
export function getMasterVolume() { return pendingVolume; }
export function setTabVisible(visible) {
  pendingHidden = !visible;
  E?.setHidden(!visible);
}
/** The button label follows the engine: 'failed' means the context never ran and the player should press Unmute again. */
export function onAudioState(fn) { stateListener = fn; }
export function getAudioEngineState() { return E ? E.state : 'off'; }
/** Thames waypoints for the river bed; the train system is held for Lane T. */
export function initSpatialSources({ trainSystem, thamesPoints } = {}) {
  if (trainSystem) trainSystemRef = trainSystem;
  if (thamesPoints?.length) probe.setPoints(thamesPoints);
}
export function getTrainSystem() { return trainSystemRef; }
/**

 * Lane T: the fleets the train voices listen to (src/audio/trains.js). One call from main.js, with getters so the late layers
 * resolve when they exist: { trainSystem, overground: () => group, surfaceTrains: () => obj, groundY: ({x,z}) => y, VE }.
 */
export function registerTrainFleets(opts) { fleetOpts = opts; trains?.setFleets?.(opts); }
/**
 * For mode-sfx.js: the context, the node its voices feed (post mute, volume and the limiter's input; no depth filter), and (Lane F)
 * the engine's node helpers, the bank and the audio state of the last frame. One object, rebuilt only with a new context.
 */
let busObj = null;
export function getMasterBus() {
  if (!(E?.ctx && beds && E.state !== 'off' && E.state !== 'failed')) return null;
  if (!busObj || busObj.ctx !== E.ctx) busObj = { ctx: E.ctx, input: beds.buses.modes, E, bank, get state() { return lastState; } };
  return busObj;
}
/**
 * Sources for the underfoot probe (audio:F): `roads` () => the roads handle (createRoads), `ground` () => the baked ground's CPU
 * texture state (pixels, size, bbox, channels, parkChannel), or null. Given once by main.js; each may be absent.
 */
export function initSurfaceSources(src) { surface.setSources(src); }
/** A teleport (station card, view link): no one-shots, the beds crossfade in 0.6 s. The facade also detects jumps by itself. */
export function markTeleport() { forcedTeleport = true; }
/** Lane T and Lane F add what should be decoded for them: fn(state, wanted) sets wanted[id] = true. */
export function addResidencyRule(fn) { if (beds) beds.addResidencyRule(fn); else ruleQueue.push(fn); }
export function getAudioParts() { return { E, bank, beds, trains }; }
export function dispose() { beds?.stopAll(); trains?.dispose(); bank?.dispose(); E?.dispose(); E = bank = beds = trains = null; }

/**
 * Per frame. `S` is the state object from createAudioState(), already filled by main.js; this finishes it (h, d, c, w, vy,
 * teleport) and drives the beds. Allocates nothing.
 */
export function updateAudio(dt, S) {
  if (!E || !beds) return;
  if (!E.active()) { hasPrev = false; return; }
  { const gr = surface.greenery(S.x, S.z, clockT); if (gr >= 0) S.greenery = gr; } // audio:F: park rules (design s1) from the baked greenery mask
  if (override) Object.assign(S, override);
  lastState = S;
  const d = dt > 0.0001 ? dt : 0.0001;
  clockT += d; S.t = clockT; S.dt = d;
  S.h = S.altM > 0 ? S.altM : 0;
  S.d = S.altM < 0 ? -S.altM : 0;
  S.D = S.chalkDepthM > 20 ? S.chalkDepthM : 20;
  S.c = S.d - S.D;
  probe.query(S.x, S.z, Q);
  S.w = Q.w; S.riverSin = Q.dx * S.rx + Q.dz * S.rz;
  // teleport: station cards and view links, plus any move faster than the camera can fly (Deity: 500 m/s x3 sprint x altitude factor)
  let tele = S.teleport || forcedTeleport;
  S.teleport = false; forcedTeleport = false;
  if (hasPrev && !tele) {
    const dx = S.x - px, dz = S.z - pz, dy = S.y - py;
    const fac = S.d > 0 ? 1 : clamp(Math.max(S.h, pH) / 500, 0.3, 20);
    const allowed = 60 + d * 1.25 * 1500 * fac;
    if (dx * dx + dz * dz + dy * dy > allowed * allowed) tele = true;
  }
  S.tele = tele;
  if (hasPrev && !tele) S.vy = S.vy * 0.7 + 0.3 * ((S.y - py) / d);
  else S.vy = 0;
  px = S.x; py = S.y; pz = S.z; pH = S.h; hasPrev = true;
  beds.update(S, d);
  trains.update(S, d);
}

// ── dev build only: window.__ug.audio ─────────────────────────────────────
function installDebug() {
  tapApi = createTap(E);
  if (E.analyser && !tapApi.enabled) tapApi.enable(20);
}
/** The dev test surface (main.js puts it on window.__ug.audio). Nothing here is reachable in production builds. */
export function audioDebug() {
  const api = {
    get unlocked() { return !!E?.ctx; },
    get engineState() { return E?.state ?? 'off'; },
    get ctxState() { return E?.ctx?.state ?? null; },
    get contextExists() { return !!E?.ctx; },
    get muted() { return E ? E.muted : true; },
    get hidden() { return E ? E.hidden : false; },
    get volume() { return pendingVolume; },
    get ledger() { return bank ? { ...bank.ledger, held: bank.heldBytes(), ids: bank.heldIds(), requests: bank.requests.slice(), error: bank.error ?? null } : null; },
    get nodes() { return E ? E.nodeCount : 0; },
    get voices() { return E ? E.voices : 0; },
    get state() { return lastState ? { ...lastState } : null; },
    get riverDistance() { return lastState ? lastState.w : null; },
    get crossings() { return beds ? beds.debug().xlog : []; },
    get reverbBuilt() { return beds ? beds.debug().rev : false; },
    get beds() { return beds ? beds.debug() : null; },
    get fade() { return E ? E.fadeValue() : 0; },
    get unmuteAt() { return E ? E.unmuteAt : -1; },
    get now() { return E?.ctx ? E.ctx.currentTime : 0; },
    get reduction() { return E?.limiter ? E.limiter.reduction : 0; },
    get log() { return E ? E.log.slice() : []; },
    get trains() { return trains?.debug ? trains.debug() : null; },
    get tap() { return tapApi; },
    /** Override fields of the state the beds receive (for specs that drive the engine without moving the camera). null clears. */
    drive(fields) { override = fields ? { ...(override || {}), ...fields } : null; },
    teleport: markTeleport,
    get parts() { return { E, bank, beds, trains }; },
    get surface() { return surface; },
    get foot() { return FOOT; },
    unlock, setMuted, setMasterVolume, setTabVisible,
  };
  return api;
}
