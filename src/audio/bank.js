// bank.js: fetch once, decode on demand, one at a time, reference-counted (sprint 19Dec26s, Lane E).
//
//  - Nothing is requested before load() (called after the Unmute click). load() reads public/audio/index.json (or the
//    dev build's ?audioindex= override) and fetches every compressed file once; only decoding follows the listener's place.
//  - sync(wanted) is told which ids are wanted (curves.residency). Wanted and not decoded: queued, decoded one at a time.
//    Decoded, not wanted and not in use (refs === 0): released. A buffer a layer is still playing is never pulled from under it:
//    the layer releases it once it has faded out.
//  - A missing id is silent, never an error: acquire() returns null and the layer stays silent.
//  - The ledger counts decoded bytes now and at peak (design s11; acceptance M1, M2).

export function createBank({ engine, indexUrl = '/audio/index.json', fetchImpl = (...a) => globalThis.fetch(...a) } = {}) {
  const B = {
    index: null,
    base: '',
    entries: new Map(),     // id -> { meta, compressed: ArrayBuffer|null, buffer: AudioBuffer|null, refs, state, id }
    list: [],               // the same entries in an array: the per-tick sync walks this one (a Map walk allocates)
    queue: [],
    busy: false,
    wanted: Object.create(null),
    ledger: { now: 0, peak: 0, compressed: 0, decoded: 0, released: 0, fetched: 0, failed: 0 },
    ready: false,
    requests: [],           // dev: URLs requested
    onDecoded: null,
  };

  const bytesOf = (b) => b.length * b.numberOfChannels * 4;
  const log = (url) => { B.requests.push(url); };

  B.load = async () => {
    if (B.ready || B.loading) return B.loading;
    B.loading = (async () => {
      try {
        log(indexUrl);
        const r = await fetchImpl(indexUrl, { cache: 'no-cache' });
        if (!r.ok) throw new Error(`index ${r.status}`);
        const ct = r.headers?.get?.('content-type') || '';
        if (/html/i.test(ct)) throw new Error('index is html (Vite SPA fallback): no audio built');
        B.index = await r.json();
        B.base = indexUrl.replace(/[^/]*$/, '');
      } catch (e) {
        B.index = { sounds: {} }; // no assets: every layer stays silent
        B.error = String(e.message || e);
        B.ready = true;
        return;
      }
      const ids = Object.keys(B.index.sounds || {});
      for (const id of ids) { const e = { meta: B.index.sounds[id], compressed: null, buffer: null, refs: 0, state: 'new', id }; B.entries.set(id, e); B.list.push(e); }
      B.ready = true;
      await Promise.all(ids.map(async (id) => {
        const e = B.entries.get(id);
        const url = B.base + e.meta.file;
        try {
          log(url);
          const r = await fetchImpl(url);
          if (!r.ok) throw new Error(String(r.status));
          e.compressed = await r.arrayBuffer();
          B.ledger.compressed += e.compressed.byteLength; B.ledger.fetched++;
          e.state = 'fetched';
        } catch (_) { e.state = 'missing'; B.ledger.failed++; }
      }));
      pump();
    })();
    return B.loading;
  };

  B.has = (id) => { const e = B.entries.get(id); return !!e && e.state !== 'missing'; };
  B.meta = (id) => B.entries.get(id)?.meta ?? null;

  /** Declare which ids should be resident (the caller owns `wanted`; this copies nothing, it reads it on each pump). */
  B.sync = (wanted) => {
    if (!B.ready) return;
    B.wanted = wanted;
    const list = B.list;
    for (let i = 0; i < list.length; i++) {
      const e = list[i], want = !!wanted[e.id];
      if (want && !e.buffer && e.state === 'fetched' && !e.queued) { e.queued = true; B.queue.push(e.id); }
      else if (!want && e.buffer && e.refs === 0) release(e);
    }
    pump();
  };

  function release(e) {
    B.ledger.now -= bytesOf(e.buffer); e.buffer = null; e.state = 'fetched'; B.ledger.released++;
  }

  /** Called every tick: a plain function, so a tick with nothing queued makes no Promise. */
  function pump() { if (!B.busy && engine.ctx && B.queue.length) decodeQueue(); }
  async function decodeQueue() {
    B.busy = true;
    try {
      while (B.queue.length) {
        const id = B.queue.shift();
        const e = B.entries.get(id);
        e.queued = false;
        if (!e || e.buffer || !e.compressed || !B.wanted[id]) continue;
        try {
          const buf = await engine.ctx.decodeAudioData(e.compressed.slice(0));
          // still wanted when it lands? If not, drop it at once (nothing holds it).
          if (!B.wanted[id] && e.refs === 0) { B.ledger.decoded++; B.ledger.released++; continue; }
          e.buffer = buf; e.state = 'decoded';
          B.ledger.decoded++;
          B.ledger.now += bytesOf(buf);
          if (B.ledger.now > B.ledger.peak) B.ledger.peak = B.ledger.now;
          B.onDecoded?.(id);
        } catch (_) { e.state = 'missing'; B.ledger.failed++; }
      }
    } finally { B.busy = false; }
  }

  /** The buffer for a layer to play, or null (not decoded yet, or no such sound). Counts a reference until release(). */
  B.acquire = (id) => {
    const e = B.entries.get(id);
    if (!e || !e.buffer) return null;
    e.refs++;
    return e.buffer;
  };
  B.drop = (id) => {
    const e = B.entries.get(id);
    if (!e) return;
    e.refs = Math.max(0, e.refs - 1);
    if (e.refs === 0 && e.buffer && !B.wanted[id]) release(e);
  };
  B.refs = (id) => B.entries.get(id)?.refs ?? 0;
  /** Everything decoded and unreferenced is dropped (mute: loops have stopped). */
  B.releaseAll = () => {
    B.wanted = Object.create(null);
    for (const e of B.entries.values()) { if (e.buffer && e.refs === 0) release(e); }
    B.queue.length = 0;
    for (const e of B.entries.values()) e.queued = false;
  };
  /** Sum of the sizes of the buffers actually held (cross-check of the ledger, acceptance M1). */
  B.heldBytes = () => { let n = 0; for (const e of B.entries.values()) if (e.buffer) n += bytesOf(e.buffer); return n; };
  B.heldIds = () => { const a = []; for (const [id, e] of B.entries) if (e.buffer) a.push(id); return a; };
  B.dispose = () => { B.releaseAll(); B.entries.clear(); B.list.length = 0; B.ready = false; B.loading = null; };
  return B;
}
