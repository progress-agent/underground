// foot.js: the walker's audio state shared between mode-sfx.js (which plays) and the residency rule (which decides what stays
// decoded), plus that rule (sprint 19Dec26s, Lane F; design s11).
//
// Residency, design s11: hard steps for the Pedestrian; station steps in a station or bore; grass, wading, strokes and climb-out near
// grass or water and released above 6 m and on the board; the board set on mounting; the drone and the burner by mode (the burner
// is also the jetpack: Pedestrian above ground).

import { surface } from './surface.js';

/** What mode-sfx.js knows about the body (written by sfx.body(), read by the rule and the tests). Never rebuilt. */
export const FOOT = {
  active: false,        // the Pedestrian is the active mode and has fed body() recently
  state: 'ground',      // 'ground' | 'air' | 'swim'
  board: false,         // on the skateboard
  phase: 0,             // the Pedestrian's audioPhase: 0 open, 1 bore, 2 station
  speed: 0,             // ground speed, m/s
  cls: 'pavement',      // the committed underfoot class
  jet: false,           // the jetpack is firing
  greenNear: false,
  tick: null,           // set by mode-sfx.js: housekeeping at the beds' 30 Hz tick
};

const BOARD_IDS = ['board-roll', 'board-push', 'board-land', 'board-pop', 'board-tick'];
const HYS_UP = 6, HYS_DOWN = 8;   // grass and water sets: wanted below 6 m, kept to 8 m (never churn at the boundary)

/** A residency rule for beds.addResidencyRule: fn(state, wanted). Also the 30 Hz tick of the mode voices. */
export function footResidency(S, wanted) {
  const ped = S.mode === 'pedestrian';
  const drone = S.mode === 'drone', balloon = S.mode === 'balloon';
  const near = wanted['steps-hard'] ? S.h < HYS_DOWN : S.h < HYS_UP;
  const onFoot = ped && !FOOT.board;
  FOOT.greenNear = onFoot && S.d <= 0 && surface.greenNear(S.x, S.z);
  wanted['steps-hard'] = onFoot && (near || S.d > 0 || S.pedPhase > 0);
  wanted['steps-station'] = onFoot && S.pedPhase > 0;
  wanted['steps-grass'] = onFoot && S.d <= 0 && near && FOOT.greenNear;
  const wet = onFoot && (S.inWater || S.sub > 0 || S.w < 40) && S.d <= 0;
  wanted['steps-wade'] = wet; wanted['w-strokes'] = wet; wanted['w-climb'] = wet;
  const board = ped && FOOT.board;
  for (let i = 0; i < BOARD_IDS.length; i++) wanted[BOARD_IDS[i]] = board;
  wanted['drone'] = drone;
  const swimming = S.sub > 0 || (S.inWater && S.hw < 1);
  wanted['burner'] = balloon || (ped && S.d <= 0 && S.pedPhase === 0 && !swimming);
  if (ped) surface.pump();
  if (FOOT.tick) FOOT.tick(S);
}
