// Fix round 1, finding 7: the audio update allocates no objects per tick. A child node runs the real beds, bank, trains and mode-sfx over the
// fake engine with a semi-space big enough that no scavenge happens, and reports the heap that grew per tick over a steady state with no events.
// What remains is V8 boxing a double that crosses a function that is not inlined (about 400 to 600 bytes a tick in these scenes); the object
// and array literals, iterators, closures and Promises the sprint's build made per tick measured 2,200 to 2,800 bytes a tick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const probe = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'helpers/audio-alloc-probe.mjs');
const LIMIT_BYTES_PER_TICK = 1200;

test('the beds, bank, trains and walker allocate no objects per tick in steady state', { timeout: 120000 }, () => {
  const out = execFileSync(process.execPath, ['--expose-gc', '--min-semi-space-size=128', '--max-semi-space-size=128', probe], { encoding: 'utf8', timeout: 110000 });
  const rows = out.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(rows.length, 4);
  for (const r of rows) {
    console.log(`alloc ${r.name}: ${r.bytesPerTick.toFixed(0)} bytes per tick (${r.running} beds running, ${r.voices} train voices)`);
    assert.equal(r.shotsDuring, 0, `${r.name}: an event fired during the measurement`);
    assert.ok(r.bytesPerTick < LIMIT_BYTES_PER_TICK, `${r.name}: ${r.bytesPerTick.toFixed(0)} bytes per tick`);
  }
  assert.ok(rows.some((r) => r.voices > 0), 'train voices were live in the measurement');
});
