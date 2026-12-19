// state.js: the one audio state object main.js fills in every frame and the engine reads. Created once; never rebuilt.
// Raw fields are written by main.js; derived fields are written by the facade (audio.js) before the beds see it.

export function createAudioState() {
  return {
    // ── written by main.js, in real metres (Master and the vertical stretch are NOT in any of these) ──
    x: 0, z: 0,           // listener position, scene units = metres on the ground plane
    y: 0,                 // listener height above the datum, real metres (camera.position.y / VE)
    altM: 0,              // signed height above the local ground: + above, - below (camera.y - surfaceY) / VE, unrounded
    chalkDepthM: 300,     // D: depth of the chalk top below the local ground, metres
    sub: 0,               // submerged blend 0..1
    inWater: false,       // inside the Thames footprint (above the water too: a bridge, a boat)
    hw: 1e6,              // height above the water surface, metres (only meaningful when inWater)
    rx: 1, rz: 0,         // unit vector of the camera's right on the ground plane (for the river's lean)
    pedPhase: 0,          // Pedestrian: 0 not in a line; 1 in a bore (tunnel); 2 station (platform, shaft, transfer)
    mode: 'deity',        // active mode id
    hour: 12,             // clock hour 0..24 (night-clock.js, sunSystem.hour)
    greenery: 0,          // 1 over greenery underfoot (left 0: not available cheaply, see notes)
    teleport: false,      // main.js sets it on a station card or view link; the facade also detects jumps
    // ── derived by the facade ──
    h: 0, d: 0, D: 300, c: -300,   // design s0 rule 5
    w: 1e6, riverSin: 0,           // distance to the water's edge, sine of the azimuth to it (+ right)
    vy: 0,                         // vertical speed, m/s (smoothed)
    t: 0, dt: 0,                   // context-independent clock, seconds since the first audio frame
    tele: false,                   // teleport this frame (after detection)
  };
}
