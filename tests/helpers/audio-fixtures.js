// Shared helpers for the audio specs (sprint 19Dec26s, Lane E).
// Fixtures live in tests/fixtures/audio (synthetic, named fixture-*.m4a). They are served through page.route so the
// spec's network log sees exactly what the engine asked for. When the real assets exist in public/audio/, pass { real: true }.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FIX_DIR = path.resolve(here, '../fixtures/audio');
export const FIX_URL = '/audio-fx/index.json';
export const REAL_INDEX = path.resolve(here, '../../public/audio/index.json');
export const haveRealAssets = () => fs.existsSync(REAL_INDEX);

/** Serve /audio-fx/* from tests/fixtures/audio and record every request that looks like audio. */
export async function routeFixtures(page, log = []) {
  await page.route((u) => u.pathname.startsWith('/audio-fx/'), async (route) => {
    const url = new URL(route.request().url());
    log.push(url.pathname);
    const name = url.pathname.replace('/audio-fx/', '');
    const file = path.join(FIX_DIR, name);
    if (!file.startsWith(FIX_DIR) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'no such fixture' });
    const type = name.endsWith('.json') ? 'application/json' : 'audio/mp4';
    return route.fulfill({ status: 200, contentType: type, body: fs.readFileSync(file) });
  });
  return log;
}

/** Count AudioContexts and note when their sources start, before any page script runs. */
export async function spyAudio(page) {
  await page.addInitScript(() => {
    window.__ac = { contexts: 0, sourcesStarted: 0 };
    for (const name of ['AudioContext', 'webkitAudioContext']) {
      const Orig = window[name];
      if (!Orig) continue;
      window[name] = class extends Orig {
        constructor(...a) { super(...a); window.__ac.contexts++; }
      };
    }
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) { window.__ac.sourcesStarted++; return start.apply(this, a); };
  });
}

export async function boot(page, url = `/?skipintro=1&audioindex=${FIX_URL}`) {
  await page.goto(url);
  await page.waitForFunction(() => !!(window.__ug && window.__ug.modes && window.__ug.audio && window.__ug.intro
    && !window.__ug.intro.isRunning()), null, { timeout: 90000 });
}

/** Open the HUD and press Unmute with a real click. */
export async function unmute(page) {
  await page.evaluate(() => { document.getElementById('hudDetails').open = true; });
  await page.locator('#audioMute').click();
}
export const A = (page, fn, ...args) => page.evaluate(fn, ...args);
export const sleep = (ms) => new Promise(r => setTimeout(r, ms));
