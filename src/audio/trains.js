// trains.js: the interface Lane T (trains) fills in. Silent in Lane E's build: the old brown-noise train pool is gone,
// nothing is wired to the surface fleets yet.
//
// Lane T replaces the body of createTrains(); the beds read ONLY the four hooks below (design s3, s4, s5, s9).
//
//   attach(api)                api = { E, bank, buses, state, addResidencyRule }  (see beds.js: `buses` has surface, earth, events, reverbIn, mix)
//   update(state, dt)          once per frame while audio is active; `state` is the shared audio state (state.js)
//   dispose()                  stop every voice, free every node
//   chalkVoiceAgeS(now)        seconds since a train voice last sounded while the listener was in the chalk (Infinity: never).
//                              The scheduled chalk rumble fires only if this is at least 8 (design s4).
//   predictedLevelDb()         dBFS of the loudest train voice predicted at the output (-120: none). The beds duck by up to
//                              4 dB when it is above -18 (design s9) by control value, not analysis.
//   bedDuckDb()                the through-the-viewer duck, 0 to -6 (design s5), and 0 otherwise. Added to the predicted duck.
//   tunnelApproachInS()        seconds until a train arrives in the Pedestrian's tunnel (Infinity: none within 6 s). Drives U2's swell.
//   tunnelSuctionDb()          U2's dip after a train has passed through the viewer: 0, or -4 for 2 s (design s5).

export function createTrains() {
  return {
    attach() {},
    update() {},
    dispose() {},
    chalkVoiceAgeS() { return Infinity; },
    predictedLevelDb() { return -120; },
    bedDuckDb() { return 0; },
    tunnelApproachInS() { return Infinity; },
    tunnelSuctionDb() { return 0; },
  };
}
