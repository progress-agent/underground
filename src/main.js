import { openingWork } from './opening-start.js'; // s21:L: first, so the workers start before the rest of the bundle is evaluated
import { LANDMARK_INFO } from './landmark-info.js';
import * as THREE from 'three';
import { createRenderQuality } from './render-quality.js';
import { createAdaptiveQuality } from './adaptive-quality.js';
import { createVerticalScaleController } from './vertical-scale.js';
// ── s25:S ──
import { bindMasterController, onMasterChange, structureHeightScale, boreRadiusM, tubeAxisAttribute, patchTrueProportionMaterial } from './true-proportion.js';
import * as TrueProportion from './true-proportion.js';
// ── /s25:S ──
import { createMiniMap } from './mini-map.js';
import { createAirports, createAirportsSteps, isAirportBuilding, getAirportHoverInfo, AIRPORT_DATA } from './airports.js';
import { createAirportDockWater, installAirportDockTerrainMask, getAirportDockSurfaceY, getAirportDockInfo } from './airport-docks.js';
import { airportSuppressionSignature } from './airport-suppression.js';
import { createDlrProfile } from './dlr-profile.js';
import { createPhoneViewport } from './phone-viewport.js';
import { createPhoneLandmarkBatches } from './phone-landmark-batches.js';
import { createPhoneCityBatches } from './phone-city-batches.js';
import { createFrameTimeReadout } from './frame-time-readout.js';
import { createMotorway, createMotorwaySteps, MOTORWAY_REPLACED_BRIDGES } from './m25-motorway.js';
// ── s21:L ──
import { createLateLayers, LATE_LAYER_ORDER } from './late-layers.js';
import { openingHooks } from './opening-hooks.js';
// ── /s21:L ──
// ── s21:V2 ── chosen opening: sky, radial city rise, governed descent: start height and landing by URL
import { createOpeningPath, accelerateOpeningPath, cappedStartAltM } from './opening-path.js';
import { VISTA_BY_ID } from './opening-vistas.js';
import { createOpeningV2 } from './opening-v2.js';
import { createOpeningPrograms } from './opening-programs.js';
import { createOpeningUploads } from './opening-uploads.js';
import { installMatrixCache } from './matrix-cache.js';
import { createTubeGeometrySteps } from './tube-geometry-steps.js';
import {yieldMain,setLoadingSliceBudget} from './yield-main.js';
import { createAssemblyMask } from './assembly-mask.js';
const s21V2Url = new URLSearchParams(window.location.search);
const s21V2StartReq = Number(s21V2Url.get('ostart'));
const s21V2StartOk = Number.isFinite(s21V2StartReq) && s21V2StartReq >= 5000 && s21V2Url.get('ostart') !== null && s21V2Url.get('ostart') !== '';
const s21V2VistaOk = Object.hasOwn(VISTA_BY_ID, s21V2Url.get('ovista'));
const s21V2Vista = s21V2VistaOk ? VISTA_BY_ID[s21V2Url.get('ovista')] : VISTA_BY_ID['kings-cross'];
const s21V2Honoured = { start: s21V2Url.get('ostart') === null ? null : s21V2StartOk, vista: s21V2Url.get('ovista') === null ? null : s21V2VistaOk };
openingHooks.buildOrder = { origin: { x: s21V2Vista.C.x, z: s21V2Vista.C.z } }; // hook 1: tiles nearest the crossing first
let s21V2 = null, s21V2Mask = null, s21V2PumpMs = 24;
// ── /s21:V2 ──
// ── sprint:F ──
import { createFlights, createFlightsSteps } from './flights.js';
// ── /sprint:F ──
// ── sprint:integrate ──
// One world wind (D-037): aircraft choose runways from the same surface wind
// the Balloon drifts on. Wired once, at module evaluation, before any flight
// is planned (setWindSource clears the runway cache, so never re-wire live).
import { setWindSource, getFlightWind } from './flights.js';
import { getSurfaceWind } from './wind.js';
setWindSource(getSurfaceWind);
// ── /sprint:integrate ──
import { BNG_REF_E, BNG_REF_N } from './coordinates.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import proj4 from 'proj4';
import { fetchRouteSequence, fetchBundledRouteSequenceIndex, fetchTubeLines } from './tfl.js';
// ── s30:P ──
import { tflStats } from './tfl.js';
// ── /s30:P ──
import { loadStationDepthAnchors, depthForStation, debugDepthStats, buildDepthInterpolator } from './depth.js';
import { tryCreateTerrainMesh, xzToTerrainUV, terrainHeightToWorldY, getTerrainSurfaceY, getTerrainMeshSurfaceY, getStructuralSurfaceY, getTerrainBounds, TERRAIN_CONFIG, VERTICAL_EXAGGERATION, applyParkUndersideTexture, getTerrainRiverBed } from './terrain.js';
import { createParkLabels } from './park-labels.js';
import { createSkyDome, updateEnvironment, createAtmosphere, updateLighting, ENV_CONFIG } from './environment.js';
// ── s02:F ──
import { createViewRange } from './view-range.js';
import { resolveBuildingsPath, BUILDINGS_PATH_REV } from './buildings-path.js';
// ── /s02:F ──
// ── sprint:D ──
import { registerGroundNight, updateNightScene } from './night-scene.js';
import { createRoads, ROAD_CLEARANCE_CANON } from './roads.js';
import { defaultOutlineSet } from './outline-default.js'; // D-076
import { createStars } from './stars.js';
import { createSunSystem } from './sun.js';
// ── /sprint:D ──
// ── s24:S ──
import { createSkySystem } from './sky.js';
import { attachSky } from './environment.js';
// ── /s24:S ──
// ── s25:C ──
// Importing clouds.js patches the lit shader chunks for cloud shadows; it must
// precede any compile, as every import does.
import { createCloudSystem } from './clouds.js';
// ── /s25:C ──
import { createStationMarkers, cleanStationName, getLabelPolicy } from './stations.js';
// ── s02:B ──
import { setSurfaceLabelAnchor } from './stations.js';
import { loadStationBuildings, stationBuildingState, buildStationBuildingsWhenReady, withStationHides, siteKeyOf as s02bSiteKeyOf,
  stationExitPose as s02bStationExitPose, entrancesForBuilding as s02bEntrancesForBuilding, networksLine as s02bNetworksLine,
  rayBlockedByBoxes as s02bRayBlockedByBoxes, rayBlockedByGround as s02bRayBlockedByGround } from './station-buildings.js';
// ── /s02:B ──
// ── s14:B ──
import { addSurfaceLabelOccluder } from './stations.js';
import { createTidewayLabelCover } from './tideway-label-cover.js';
import { anchorReservoirBuildings } from './reservoir-buildings.js';
// ── /s14:B ──
import { createUnifiedShafts } from './shafts.js';
import { registerStationForShafts, getShaftRegistry } from './shaft-registry.js';
import { loadThamesData, createThamesVolume, WATER_LEVEL_M, WATER_TOP_Y, updateWater } from './thames.js';
import { createThamesProfileSampler } from './thames-profile.js';
import { loadM25Data, generateM25Mask, applyM25Mask, createM25Road, createThamesWaterfalls, computeThamesCrossings, computeThamesCrossingsSteps, initM25Boundary, isInsideM25, sampleM25Insideness } from './m25.js';
import { createGeologyExterior, createGeologyExteriorSteps } from './geology-exterior.js';
// ── sprint:B ──
import { getMapEdgePointsBNG, getMapEdgeRing, trimRibbonVolumeToRing, isOffMapEdge } from './m25-edge.js';
// ── s25:E ──
import { clipWaterToMapEdge, clipWaterToMapEdgeSteps, clipLineSegmentsToMapEdge, SCENE_XZ } from './map-edge-clip.js';
import { findBridgeCrossings, tubeOnDeckY } from './rail-truth.js';
import { WATER_LIFT as S25E_WATER_LIFT } from './render-layers.js';
// ── /s25:E ──
// Buildings between the outer barrier and the bake's support ring would stand
// over the void now the ground ends at the barrier; suppress them alongside
// any existing suppression (airports).
const withOffMapSuppression = (suppress) => {
  const tidewayExcludes=createTidewayBuildingExclusion(llToXZ);
  return (b) => isOffMapEdge(b) || tidewayExcludes(b) || !!suppress?.(b);
};
// ── /sprint:B ──
// ── s02:B ── Station buildings (D-048 items 2 to 4). The data starts loading at
// module evaluation: the baked path awaits it before its first tile builds, the
// live path hides what it can and rebuilds its tiles once the data lands.
let stationBuildingsFailed = false;
let stationBuildingsMesh = null;      // the meshes object (station-buildings.js createStationBuildingMeshes)
const stationBuildingsPromise = loadStationBuildings().catch((err) => {
  stationBuildingsFailed = true;
  console.warn('Station buildings unavailable:', err.message);
  return null;
});
// ── /s02:B ──
import { loadTidewayData, createTidewaySystem, addTidewayToLegend, snapTidewayShaftsToTerrain } from './tideway.js';
import { loadCrossrailData, createCrossrailTunnel, addCrossrailToLegend } from './crossrail.js';
import { getInfraHazeStrength } from './infra-materials.js';
import { buildCrownRibbonsSteps } from './crown-ribbon.js';
import { createGeologicalStrata, addGeologyToLegend, getChalkSurfaceY, CHALK_TOP_Y, updateGeologyClarity, createChalkPlane } from './geology.js';
import { chalkRingFromPoints } from './chalk-field.js'; // s21:L
import { loadReservoirData, createReservoirs, createReservoirsSteps, addReservoirsToLegend } from './reservoirs.js';
import { loadCanalData, createCanals, createCanalsSteps, addCanalsToLegend } from './canals.js';
import { createBridges } from './bridges.js';
import { createOverground } from './overground.js';
import { loadSewerData, createSewerTunnels, addSewersToLegend } from './sewers.js';
import { lookupInfraMeta, lookupLineMeta } from './infra-meta.js';
import { createTrainSystem, createTrains, updateTrains, disposeTrains, prepareTrainCurve } from './trains.js';
import { createSurfaceTexture, rasteriseTile, applySurfaceTexture, setSurfaceTextureEnabled, sceneBBoxToUVBounds } from './surface-texture.js';
import { loadBakedGround } from './baked-ground.js';
import { createTileBuildings, disposeTileGeometry, setSurfaceGeometryVisible, setBuildingHeightScale, getBuildingHeightScale, getBuildingMaterial } from './surface-geometry.js';
import { initSurfaceLoader, updateSurfaceLoader, getFullSceneBBox, makeTileDedup, getSurfaceLoaderStats, resetLoadedTiles } from './surface-loader.js';
import { fetchBakedBuildings, createBakedBuildingBuilder } from './baked-buildings.js';
import { fetchLandmarkFootprints, createLandmarkModels } from './landmark-models.js';
import { initThamesMask, isInThames } from './thames-mask.js';
import { initThamesZones, getZoneAt, nearestThamesSegment } from './thames-zones.js';
import { RENDER_ORDER } from './render-layers.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createLensSystem } from './lens.js';
import { updateAudio, setMasterVolume, setMuted, setTabVisible, isAudioReady, isAudioActive, isMuted, onAudioState, initSpatialSources, initSurfaceSources, createAudioState } from './audio.js';
import { createIntro } from './intro.js';
import { initIntroTuner } from './intro-tuner.js';
// ── s24:O ──
import { createOpeningGate } from './loading-gate.js';
import { applyShadowPolicy } from './sun.js';
import { getSurfaceTileStates } from './surface-loader.js';
// ── /s24:O ──
import { initLandscapeLock } from './landscape-lock.js';
import { isTouchDevice, installTouchUi } from './touch-ui.js';
import { initControlsGuide } from './controls-guide.js';
import { initCushionLuma, sampleCushion, resetCushion, _cushionState } from './cushion-luma.js';
import { initReadout } from './readout.js';
import { getWaterTuningSurface } from './water-material.js';
import { createMaterialResistance } from './material-resistance.js';
import { applyRiverBedMaterial, setRiverMaterialSubmerged } from './river-materials.js';
import { createUnderwaterSurface } from './underwater-surface.js';
import { createLakeInteriorMask } from './water-interior-mask.js';
// ── sprint:C ──
import { createSeaLife } from './sea-life.js';
// ── /sprint:C ──
// ── s25:W ──
import { createTidewayPlatformsSteps, createTidewayBuildingExclusion } from './tideway-platforms.js';
import { clampSewersUnderRiverBed, getSewerRoutes } from './sewers.js';
import { getAirportDockBedY } from './airport-docks.js';
// ── /s25:W ──
// ── s24:R ──
import { createEconomies, isShown } from './render-economies.js';
import { createUndergroundCull, isAboveGroundView } from './underground-cull.js';
// ── s30:R ──
import { createTubeSurfaceRail, SURFACE_RAIL_TYPE } from './tube-surface-rail.js';
import { dlrHeightLabel } from './dlr-profile.js';
// ── /s30:R ──
// ── s30:T ──
import { createSurfaceTrains } from './surface-trains.js';
// ── /s30:T ──
// ── s02:T ──
// Lines to their termini beyond the M25 (D-048 item 7). The hidden ground is the
// terrain grid's own heights, smoothed beyond the map edge (src/hidden-ground.js;
// identical to the raw samplers on the map): the track beyond the ring, the
// walker and "Up to the street" stand on it. The corridor round the beyond-ring
// lines scopes the underground look, sound and labels (src/beyond-edge.js).
import { createHiddenGround } from './hidden-ground.js';
import { createBeyondEdgeCorridor, regimeFrom, corridorSources } from './beyond-edge.js';
import { cullModeFor } from './underground-cull.js';
const s02HiddenGround = createHiddenGround({ getTerrainMeshSurfaceY, getStructuralSurfaceY, getTerrainBounds, isOffMapEdge });
const s02Corridor = createBeyondEdgeCorridor({ isOffMapEdge });
/** One object, rewritten each frame (DEV: window.__ug.termini.regime). */
const s02Regime = { beyond: false, corridor: 0, under: false, audioUnderground: false, labelsUnderground: false, cullMode: null, regimeInsideness: 0 };
// Hoisted above tick (the block-scope and TDZ traps in AGENTS.md).
let s02Under = false, s02RegimeInsideness = 0, s02CullMode = null;
// ── /s02:T ──
import { installDoubleSideSplit } from './double-side-split.js';
import { createShadowCache, casterVersionOf } from './shadow-cache.js';
import { setTrainEconomies, trainBatchStats } from './trains.js';
// ── /s24:R ──
// ── sprint:A1 ──
import { installModes } from './modes/index.js';
import { deityRegimeSpeed } from './modes/deity-speed.js';
import { getMasterBus, audioDebug, registerTrainFleets } from './audio.js';
// ── /sprint:A1 ──
// ── s25:P ──
import { createTubeInterior } from './tube-interior.js';
// ── s02:O ── the Overground's entry into the Pedestrian walk network (D-048 item 5)
import { createOvergroundNetworkSource, OG_PREFIX } from './modes/overground-network.js';
// ── /s02:O ──
// ── /s25:P ──
// ── s14:P ── the player: the figure, its camera rig, flames and shadow (src/player/)
import { createPlayer } from './player/index.js';
import { createFigureLabelCover } from './player/label-cover.js';
import { SUN_CONFIG } from './sun.js';
// ── /s14:P ──
// ── s14:D ── the skateboard, the Drone and the Balloon seen from outside (src/vehicles/)
import { createVehicles } from './vehicles/index.js';
// ── /s14:D ──
// ── s16:R ── render economies of sprint 16Oct26f (lane R): see economies in src/render-economies.js
import { setTrainCulled, trainPoseStats } from './trains.js';
import { setLegibilityCssHeight } from './tube-surface-rail.js';
// ── /s16:R ──

// Version: 2026-02-06-1330 - UnderGround MVP
// Emergency debugging: catch all errors
window.addEventListener('error', (e) => {
  console.error('GLOBAL ERROR:', e.error);
  document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;top:10px;left:10px;background:red;color:white;padding:10px;z-index:9999">ERROR: ${e.error?.message || e.message}</div>`);
});

// Mobile debug overlay: shows key logs on screen (only when ?debug=1 or on error)
(function setupMobileDebug() {
  const urlParams = new URLSearchParams(location.search);
  const debugEnabled = urlParams.get('debug') === '1';
  
  let debugDiv = null;
  let logs = [];
  
  function createDebugDiv() {
    if (debugDiv) return debugDiv;
    debugDiv = document.createElement('div');
    debugDiv.id = 'mobile-debug';
    debugDiv.style.cssText = 'position:fixed;bottom:10px;left:10px;right:10px;max-height:150px;overflow:auto;background:rgba(0,0,0,0.85);color:#0f0;font-family:monospace;font-size:11px;padding:8px;z-index:10000;border-radius:8px;pointer-events:none;';
    document.body.appendChild(debugDiv);
    // Populate with any buffered logs
    if (logs.length > 0) {
      debugDiv.textContent = logs.join('\n');
    }
    return debugDiv;
  }
  
  function show(msg) {
    logs.push(msg);
    if (logs.length > 10) logs.shift();
    if (debugDiv) {
      debugDiv.textContent = logs.join('\n');
    }
  }
  
  // If debug mode enabled via URL, create immediately
  if (debugEnabled) {
    createDebugDiv();
  }
  
  // Capture key logs only when debug is enabled or after an error
  const origLog = console.log;
  console.log = (...args) => {
    origLog.apply(console, args);
    if (!debugEnabled) return;
    const msg = args.join(' ');
    if (msg.includes('stations') || msg.includes('labels') || msg.includes('update')) {
      show(msg.slice(0, 100));
    }
  };
  
  // Expose show() for error handlers to use even when debug not enabled
  window.mobileDebug = {
    show: (msg) => {
      createDebugDiv();
      show(msg);
    }
  };
})();

// Boot-log gate: verbose "X added to scene" style logs only when ?debug=1
const __ugDebugEnabled = new URLSearchParams(location.search).get('debug') === '1';
function dbg(...args) {
  if (__ugDebugEnabled) console.log(...args);
}

// Real-world tube tunnels are built as parallel bores roughly 5–10 m apart (centre-to-centre).
// With 4.5m radius tubes, we need ~6-8m half-spacing to show clear separation.
const TUNNEL_OFFSET_METRES = 6.0;

// Twin tunnel toggle preference (initialized after prefs loads)
let twinTunnelsEnabled = true;
let tunnelOffsetM = TUNNEL_OFFSET_METRES;
let twinTunnelOffset = TUNNEL_OFFSET_METRES;

function setNetStatus({ kind, text }) {
  const el = document.getElementById('netStatus');
  if (!el) return;
  el.classList.remove('ok', 'warn', 'err');
  el.classList.add(kind);
  el.textContent = text;
  el.style.display = 'block';
  // auto-hide happy path after a moment
  if (kind === 'ok') {
    setTimeout(() => { el.style.display = 'none'; }, 2500);
  }
}

// ---------- Scene ----------
const app = document.getElementById('app');
// #compass and #altimeter replaced by src/readout.js module

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
// Filmic tone mapping (applied by OutputPass at the end of the composer
// chain — scene renders linear HDR into the HalfFloat target). AgX chosen
// over ACES after A/B: preserves the warm terracotta/gold identity and
// ceiling detail underground where ACES crushes mids to black.
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.15;
// Use a lighter background so scene is visible even if nothing renders
renderer.setClearColor(0x1a1a2e, 1);
app.appendChild(renderer.domElement);
// On mobile browsers, allow OrbitControls to handle gestures without the page
// also panning/zooming.
renderer.domElement.style.touchAction = 'none';
renderer.domElement.style.webkitTapHighlightColor = 'transparent';

// Per-tooltip framebuffer luma sampler — drives `.cushion-light` polarity
// on `#hoverTip` so the Halo cushion adapts to the scene under each hover.
initCushionLuma(renderer);

const scene = new THREE.Scene();
installMatrixCache(scene);
// Re-enabled fog with lighter color for better above-ground visibility
scene.fog = new THREE.Fog(0x1a2a3a, 800, 20000);

// ── Bloom post-processing (makes headlight beams glow) ──
// EffectComposer's default render target is single-sampled, so
// renderer's antialias:true flag never reaches the screen once RenderPass
// draws into it. Build the target explicitly with samples:4 (MSAA) so
// geometry edges are anti-aliased before bloom/output passes run.
const composerPixelRatio = renderer.getPixelRatio();
const composerRenderTarget = new THREE.WebGLRenderTarget(
  window.innerWidth * composerPixelRatio,
  window.innerHeight * composerPixelRatio,
  { samples: 4, type: THREE.HalfFloatType }
);
// The existing lens pass samples scene depth to keep surface refraction off
// opaque riverbanks/bed. This target is only read while post writes to rt2.
composerRenderTarget.depthTexture = new THREE.DepthTexture(
  composerRenderTarget.width, composerRenderTarget.height, THREE.UnsignedIntType);
const composer = new EffectComposer(renderer, composerRenderTarget);
// With an explicit target, r161 treats its physical dimensions as CSS size.
// Normalise before adding passes, or DPR is applied twice to every bloom level
// until the first window resize (4x unnecessary post-processing pixels at DPR2).
composer.setSize(window.innerWidth, window.innerHeight);
// A1 (05Sep26s): the post ping-pong buffer does not need MSAA — only the pass
// that draws the scene does. EffectComposer builds renderTarget2 as
// `renderTarget.clone()`, so it silently inherited samples:4 and every bloom /
// lens / output pass was resolving a second 4x HalfFloat target for nothing.
// RenderPass has needsSwap:false and draws into readBuffer, so pointing
// readBuffer at the MSAA target and writeBuffer at a plain one keeps the scene
// at 4x while the post chain runs single-sampled. Pixel-identical by
// construction; measured +7% overview / +12% street / +11% underground
// (M5, dpr 2). Do not "tidy" these two assignments away — without the role
// flip the scene lands in the non-MSAA target and all edge AA is lost.
composer.renderTarget2.dispose();
composer.renderTarget2 = new THREE.WebGLRenderTarget(
  composerRenderTarget.width,
  composerRenderTarget.height,
  { samples: 0, type: THREE.HalfFloatType }
);
composer.renderTarget2.texture.name = 'EffectComposer.rt2';
composer.readBuffer = composer.renderTarget1;
composer.writeBuffer = composer.renderTarget2;
// RenderPass and camera added after camera creation (below)

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 1.0, 50000);
// All city data and camera poses remain canonical VE5. One paired view-matrix
// transform changes the display of every current and late-loaded scene layer.
const masterHeight = createVerticalScaleController({ camera, value: 1.1 });
// ── s25:S ── D-039: Master stretches the landscape only; every structure hears
// Master through true-proportion.js and keeps its true proportions.
bindMasterController(masterHeight);
// Filled in by the HUD block: flush() runs any pending structure morph now
// (tests and tools); morphs counts completed CPU morph passes.
const structureMorph = { flush: () => {}, morphs: 0, pending: false };
// ── /s25:S ──
// ── s02:F ── the depth range follows the camera's display height above 20,000 units (src/view-range.js)
const viewRange = createViewRange(camera, masterHeight);
// ── /s02:F ──
// Street-level view looking across central London
const INITIAL_VIEW = {
  position: new THREE.Vector3(-200, 85, 400),   // Above terrain (central London ground ≈ Y=75 at VE=5)
  target: new THREE.Vector3(0, 20, 0)            // Looking slightly down into the network
};
camera.position.copy(INITIAL_VIEW.position);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.copy(INITIAL_VIEW.target);
controls.minDistance = 10;
controls.maxDistance = 40000;
// Lock controls during initial load to prevent accidental movement
controls.enabled = false;

// Mobile touch v1 — D-001 §4.
// - 1 finger: pan (move across the map)
// - 2 fingers: pinch to dolly, twist to rotate
// OrbitControls' `touches` config cannot express full Google-Earth vocabulary
// (no parallel-drag pitch, no 3-finger altitude); that's v2 via a bespoke
// Pointer-Events layer. This config ships a viable mobile experience for the
// personal/friends audience.
controls.enablePan = true;
controls.screenSpacePanning = false;
controls.touches = {
  ONE: THREE.TOUCH.PAN,
  TWO: THREE.TOUCH.DOLLY_ROTATE,
};

// D-002 chalk slowdown base speeds. Zoom/pan are scaled by substrateSpeedFactor
// per-frame in tick() so mouse users feel the same drag as keyboard flight.
// Captured ONCE (never compounded) — the tick multiplies base × factor.
const _baseZoomSpeed = controls.zoomSpeed;
const _basePanSpeed = controls.panSpeed;

// D6: half-width of the CLAY/CHALK readout hysteresis band (total ~10 units)
// around getChalkSurfaceY(x,z).
const CHALK_HYSTERESIS_HALF = 5;

// ── Finish EffectComposer setup now that camera exists ──
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.55,  // strength — moderate, let window brightness drive the glow
  0.4,   // radius — moderate spread for warm halo
  0.88   // threshold — catch amber windows, not terrain/stations
);
composer.addPass(bloomPass);
// D-058 item 8 (Jordan, 01Nov26u): no glow on phones; its blur passes are spent on resolution instead.
if (isTouchDevice()) bloomPass.enabled = false;
composer.addPass(new OutputPass());

// ── Lens character simulation (barrel distortion, CA, vignette) ──
const lensSystem = createLensSystem(camera, composer, controls);
const underwaterSurface = createUnderwaterSurface({ camera, lensPass: lensSystem.pass,
  sceneTarget: composer.renderTarget1 });
const lakeInteriorMask = createLakeInteriorMask(underwaterSurface);
const renderQuality = createRenderQuality({ renderer, composer });
let syncRenderQualityUi = () => {};
// D-058 item 8: phones aim for 30 fps, so Automatic stops trading resolution for a 60 fps a phone cannot hold.
const adaptiveQuality = createAdaptiveQuality({ apply: quality => {
  renderQuality.set(quality);
  syncRenderQualityUi();
}, tuning: isTouchDevice() ? { targetMs: 1000 / 30, slowFrameRatio: 1, maxDescentRungs: 1, rungWindowMs: 30000 } : {} });

const frameTimeReadout = new URLSearchParams(location.search).get('fps') === '1'
  ? createFrameTimeReadout({ getRung: () => adaptiveQuality.get().level }) : null;
const phoneViewport = isTouchDevice() ? createPhoneViewport(renderer.domElement) : null;
const phoneCityBatches = isTouchDevice() ? createPhoneCityBatches() : null;
const phoneLandmarkBatches = isTouchDevice() ? createPhoneLandmarkBatches() : null;

// ── s24:R ──
// Render economies (sprint 24Sep26h, D-038): savings that leave the picture
// unchanged, each switchable (?econ=0 restores the e367efd path for ABBA).
const economies = createEconomies();
// D-040: nothing underground is drawn from an above-ground camera (trade-offs 7 and 8).
const undergroundCull = createUndergroundCull({ scene });
let _aboveGroundView = false;
const doubleSideSplit = installDoubleSideSplit({ renderer, scene, enabled: economies.on('dsplit') });
let shadowCache = null;
let _s24LayerEconomyVersion = 0;
const _s24Applied = new WeakMap();
const _s24Viewport = { w: 0, h: 0 };
economies.onChange((name, value) => {
  if (name === 'dsplit') doubleSideSplit.setEnabled(value);
  if (name === 'shadowCache') shadowCache?.invalidate();
  _s24LayerEconomyVersion++;
});
function applyLayerEconomies() {
  const on = economies.flags;
  const apply = (group, fn) => {
    if (!group || _s24Applied.get(group) === _s24LayerEconomyVersion) return;
    fn(group.userData); _s24Applied.set(group, _s24LayerEconomyVersion);
  };
  apply(motorwayGroup, u => u.setEconomies?.({ frustumCulling: on.m25Cull, fogCulling: on.m25FogCull, instanceRanges: on.instanceRanges, hiddenSkip: on.hiddenSkip }));
  apply(overgroundGroup, u => u.setEconomies?.({ compact: on.instanceRanges, ranges: on.instanceRanges, skipHidden: on.hiddenSkip }));
  apply(flightsGroup, u => u.setEconomies?.({ ranges: on.instanceRanges, skipHidden: on.hiddenSkip, pool: on.flightsPool, cull: on.flightCull }));
  setTrainEconomies({ reusePose: on.trainPose, batch: on.trainBatch });
}
// ── /s24:R ──

// ── Train system (shared state) ──
const trainSystem = createTrainSystem({ scene, renderer, camera });

// ── Audio: nothing starts before the Unmute button (HUD). Its click creates or resumes the AudioContext (src/audio.js). ──
// The old first-gesture unlock is gone: a click, key or touch elsewhere starts no audio and fetches nothing.
const audioState = createAudioState(); // one object, filled and reused every frame (src/audio/state.js)
registerTrainFleets({ trainSystem, overground: () => overgroundGroup, surfaceTrains: () => surfaceTrains, groundY: getTerrainMeshSurfaceY, VE: VERTICAL_EXAGGERATION }); // audio:T

// ── Tab visibility — fade audio when backgrounded ──
document.addEventListener('visibilitychange', () => {
  setTabVisible(!document.hidden);
});

// ---------- FPS-style Keyboard Controls ----------
// WASD translate + Q/E vertical + arrow keys rotate. Shift-hold OR the HUD
// flight toggle multiplies speed by sprintMultiplier (3×).
const fpsControls = {
  enabled: true,
  moveSpeed: 500.0,          // base movement speed (units/sec)
  sprintMultiplier: 3.0,     // Shift-hold or HUD flight toggle
  flightToggle: false,       // latching 3× toggle, mirrors Shift
  rotateSpeed: 1.0,          // arrow key rotation speed (rad/sec)
  keys: new Set(),           // currently pressed keys (lowercase .key)
  active: false,             // true when any movement key is held
};

// Hoisted scratch for updateFpsControls — zero per-frame allocation while a
// movement key is held (was 4×Vector3 + Euler + quaternion clone per frame).
const _fwd = new THREE.Vector3();
const _fwdXZ = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _rotFwd = new THREE.Vector3();
const _surfQuery = { x: 0, z: 0 }; // reused arg for getTerrainMeshSurfaceY

// D-002 substrate speed multiplier — applied in the movement funnel. Default
// 1.0 (no effect); a later wave (chalk slowdown) drives it via window.__ug.
let substrateSpeedFactor = 1.0;

// Item B clarity signals (chalk-relative, computed each tick — see tick()).
// Ramps are mutable so they can be tuned live via window.__ug without a reload.
let _clayClarityRamp = ENV_CONFIG.clayClarityRamp;   // scene units above chalk to full daylight
let _chalkClarityRamp = ENV_CONFIG.chalkClarityRamp; // scene units below chalk to full clarity
let _clayLift = 1;      // last computed clay clarity gradient [0,1]
let _chalkClarity = 0;  // last computed inside-chalk clarity [0,1]

// ── Submerged (Thames water volume, 12Jul26u) ──────────────────────────────
// Shared water classification for readout, atmosphere and keyboard speed.
// Thames membership follows rendered cross-sections AND actual carved terrain;
// the narrower building suppression corridor is not a navigation boundary.
function waterGroundAt(point) {
  return deepWater?.groundAt(point.x,point.z) ?? getTerrainMeshSurfaceY(point);
}
function waterSurfaceAt(x,z) {
  const lakeY=deepWater?.surfaceAt(x,z);if(lakeY!=null)return lakeY;
  const dockY=airportDockGroup?getAirportDockSurfaceY({x,z},VERTICAL_EXAGGERATION):null;
  return dockY ?? (thamesMesh?.userData.navigation?.containsXZ(x,z)?WATER_TOP_Y:null);
}
function isSubmergedAt(x, y, z) {
  const lake=deepWater?.at(x,z);if(lake)return lake.contains({x,y,z});
  // Docks retain their published impounded surface reference. They have no
  // bathymetry dataset; do not fabricate a floor while fixing the Thames.
  const dockY=airportDockGroup?getAirportDockSurfaceY({x,z},VERTICAL_EXAGGERATION):null;
  if(dockY!==null)return y<dockY && y>(getAirportDockBedY({x,z},VERTICAL_EXAGGERATION) ?? -Infinity); // s25:W dock bed
  return thamesMesh?.userData.navigation?.contains({x,y,z}) ?? false;
}
function classifySubstrateAt(point) {
  if(isSubmergedAt(point.x,point.y,point.z))return 'WATER';
  const surface=waterGroundAt(point);
  if(point.y >= (surface ?? 0))return 'AIR';
  return point.y < getChalkSurfaceY(point.x,point.z) ? 'CHALK' : 'CLAY';
}
const materialResistance=createMaterialResistance({classify:classifySubstrateAt,
  riverNormal:(point,movement)=>{
    const lake=deepWater?.outwardNormal(point,movement);if(lake)return lake;
    const dock=airportDockGroup?getAirportDockSurfaceY(point,VERTICAL_EXAGGERATION):null;
    return dock!==null?null:thamesMesh?.userData.navigation?.outwardNormal(point,movement);
  }});
// Last computed submerged blend [0,1] — short spatial smoothstep below the
// water top (see tick()); drives fog/lighting/audio and __ug exposure.
let _submergedBlend = 0;

// D6: CLAY/CHALK readout hysteresis state. Persists the last flip direction
// so the HUD label doesn't chatter when the camera sits right on the
// getChalkSurfaceY boundary — see the substrate classification in tick().
let _substrateInChalk = false;

// Left-button (ROTATE) drag flag. r161 OrbitControls has no getState(); we
// track the drag locally. Set on a capture-phase left pointerdown (before
// OrbitControls dispatches 'start'), cleared on pointerup/cancel/blur.
// Consumed by the rotate re-pivot (gate) and the hover cascade (skip mid-drag).
let _dragActive = false;

// Rising-edge tracker for the fps damping handover (see tick()).
let _fpsWasActive = false;

function isFormInput(target) {
  return target?.matches?.('input, select, textarea, [role="slider"]') || target?.isContentEditable;
}

window.addEventListener('keydown', (e) => {
  if (isFormInput(e.target)) return;
  fpsControls.keys.add(e.key.toLowerCase());
});

window.addEventListener('keyup', (e) => {
  fpsControls.keys.delete(e.key.toLowerCase());
  // A release/repress can occur entirely between display frames. Clear
  // pressure synchronously so the next press cannot inherit an old hold.
  if(!['w','s','a','d','q','e'].some(key=>fpsControls.keys.has(key)))materialResistance.cancel();
});

// Clear stuck keys when window loses focus (prevents runaway movement on
// cmd-tab away mid-hold — a keyup may never fire in that case).
window.addEventListener('blur', () => {
  fpsControls.keys.clear();
  materialResistance.cancel();
});

// Prevent default scrolling for control keys
window.addEventListener('keydown', (e) => {
  if (isFormInput(e.target)) return;
  const controlKeys = ['s', 'w', 'a', 'd', 'e', 'q', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
  if (controlKeys.includes(e.key.toLowerCase())) {
    e.preventDefault();
  }
}, { passive: false });

// ── sprint:A1 ──
// Conveyance modes (D-037). Installed at the end of module evaluation; a mode
// that owns the camera this frame replaces the Deity keyboard code below.
let modeSystem = null;
// ── /sprint:A1 ──
function updateFpsControls(dt) {
  if (!fpsControls.enabled) return;
  // ── sprint:A1 ──
  if (modeSystem?.update(dt)) {
    fpsControls.active = true;   // holds OrbitControls off in tick()
    controls.enabled = false;
    materialResistance.cancel();
    return;
  }
  // ── /sprint:A1 ──

  const keys = fpsControls.keys;
  const hasFpsKey = ['w', 's', 'a', 'd', 'e', 'q', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']
    .some(k => keys.has(k));

  fpsControls.active = hasFpsKey;

  if (!hasFpsKey) { materialResistance.cancel(); return; }

  // Disable OrbitControls while using FPS controls to prevent fighting
  controls.enabled = false;

  const moveSpeed = fpsControls.moveSpeed;
  const sprinting = keys.has('shift') || fpsControls.flightToggle;
  const speedMult = sprinting ? fpsControls.sprintMultiplier : 1.0;

  // Submerged check (12Jul26u): inside the Thames water volume the terrain
  // query below returns the CARVED BED, so the camera reads as "above ground"
  // at tiny altitude and the D-002 clamp pins speed to the 0.3× crawl. A
  // submerged camera is an underground-style regime: constant base speed.
  const submerged = isSubmergedAt(camera.position.x, camera.position.y, camera.position.z);

  // D-002 speed regimes (design LOCKED). Above ground, horizontal reach scales
  // with real altitude (0.3×–20× of base) so low flying is precise and high
  // flying covers ground fast. Below ground, constant base (no depth scaling) —
  // chalk slowdown will later come via substrateSpeedFactor. surfaceY===null
  // (terrain not yet loaded, or outside the mesh) falls to the constant base.
  _surfQuery.x = camera.position.x;
  _surfQuery.z = camera.position.z;
  const surfaceY = getTerrainMeshSurfaceY(_surfQuery);
  // ── sprint:A1 ──
  // D-037 water rule (supersedes D-020 §3): a submerged camera moves at the
  // speed just above the surface at the same point, not the constant base
  // (measured 500 vs 150 m/s, 3.33x). See src/modes/deity-speed.js.
  const regimeSpeed = deityRegimeSpeed({
    moveSpeed, y: camera.position.y, surfaceY, submerged, VE: VERTICAL_EXAGGERATION,
    waterSurfaceY: submerged ? waterSurfaceAt(camera.position.x, camera.position.z) : null,
  });
  const effectiveSpeed = regimeSpeed * speedMult * substrateSpeedFactor;
  fpsControls.lastSpeed = effectiveSpeed; // controller speed (scene units/s) for tests
  // ── /sprint:A1 ──

  // Get camera's current forward direction (from camera matrix)
  camera.getWorldDirection(_fwd);

  // Project forward onto XZ plane for movement (keep Y separate)
  _fwdXZ.set(_fwd.x, 0, _fwd.z).normalize();

  // Right vector is perpendicular to forward in XZ plane
  _right.set(-_fwd.z, 0, _fwd.x).normalize();

  // Calculate movement direction (standard FPS convention: W forward, S back)
  _moveDir.set(0, 0, 0);
  if (keys.has('w')) _moveDir.add(_fwdXZ);
  if (keys.has('s')) _moveDir.sub(_fwdXZ);
  if (keys.has('a')) _moveDir.sub(_right);
  if (keys.has('d')) _moveDir.add(_right);
  if (keys.has('e')) _moveDir.y += 1;
  if (keys.has('q')) _moveDir.y -= 1;

  // Apply movement — translate-together preserves controls offset invariant
  // so minDistance/maxDistance/polar clamps survive (see
  // _REPORTS/24Apr26f/sources/consult-0109/loopback-gemini-target.md §3).
  if (_moveDir.lengthSq() > 0) {
    _moveDir.normalize();
    // Single funnel for all speed (regime × sprint × substrate).
    const displacement = _moveDir.multiplyScalar(effectiveSpeed * dt);
    // Vertical (Q/E) parity (12Jul26u, Jordan-locked): 1.0 — ON-SCREEN
    // scene-unit parity with horizontal. The old 2.5 factor compensated for
    // real-metre speed under VE=5, but what the eye tracks is scene units,
    // and unequal on-screen rates made Q/E feel sluggish next to WASD.
    displacement.y *= 1.0;
    const allowed=materialResistance.apply(camera.position,displacement,dt);
    camera.position.add(allowed);
    controls.target.add(allowed);
  } else materialResistance.cancel();

  // Arrow keys rotate the camera (yaw and pitch)
  const yawSpeed = fpsControls.rotateSpeed;
  const pitchSpeed = fpsControls.rotateSpeed;

  let yaw = 0;
  let pitch = 0;

  if (keys.has('arrowleft')) yaw += yawSpeed * dt;
  if (keys.has('arrowright')) yaw -= yawSpeed * dt;
  if (keys.has('arrowup')) pitch += pitchSpeed * dt;
  if (keys.has('arrowdown')) pitch -= pitchSpeed * dt;

  if (yaw !== 0 || pitch !== 0) {
    // Get current rotation (reuse hoisted Euler; no quaternion clone)
    _euler.setFromQuaternion(camera.quaternion, 'YXZ');

    // Apply yaw (Y axis rotation)
    _euler.y += yaw;

    // Apply pitch (X axis rotation) with clamping
    _euler.x = THREE.MathUtils.clamp(_euler.x + pitch, -Math.PI / 2 + 0.1, Math.PI / 2 - 0.1);

    // Set new rotation
    camera.quaternion.setFromEuler(_euler);

    // Update OrbitControls target to match new look direction
    const lookDistance = camera.position.distanceTo(controls.target);
    _rotFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    controls.target.copy(camera.position).add(_rotFwd.multiplyScalar(lookDistance));
  }
}

// ---------- HUD 3× flight toggle (latching, mirrors Shift-hold) ----------
{
  const btn = document.getElementById('flightSprint');
  if (btn) {
    const render = () => {
      const on = fpsControls.flightToggle;
      btn.textContent = `Fast flight: ${on ? 'on' : 'off'}`;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.style.background = on ? 'rgba(201,184,150,0.22)' : 'rgba(255,255,255,0.06)';
      btn.style.borderColor = on ? 'rgba(201,184,150,0.55)' : 'rgba(255,255,255,0.14)';
      btn.style.color = on ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,0.88)';
    };
    btn.addEventListener('click', () => {
      fpsControls.flightToggle = !fpsControls.flightToggle;
      render();
    });
    render();
  }
}

// ---------- OrbitControls ROTATE-start re-pivot ----------
// When the user begins a rotate drag, adopt the DEPTH of whatever is under the
// pointer as the new orbit radius: controls.target is re-placed on the CURRENT
// view ray at the clicked point's depth. Only the target moves, and it stays
// on the view axis, so update()'s lookAt(target) is a no-op — zero camera
// translation AND zero rotation on engage. (The earlier translate-both
// approach — moving target AND camera by hit.point - target — preserved the
// OFFSET but not the VIEW: it teleported the camera by |hit - target|, ~25km
// at altitude, because target is habitually re-synced to a fixed 1000 units
// ahead of the camera by the FPS hand-back and intro finalize. The consult
// doc's "no visual jump" claim for that pattern was wrong.)
{
  const repivotRaycaster = new THREE.Raycaster();
  const lastNdc = new THREE.Vector2(0, 0);
  const _repivotDir = new THREE.Vector3();
  const _repivotTmp = new THREE.Vector3();
  let haveNdc = false;

  const updateNdcFromEvent = (ev) => {
    const rect = renderer.domElement.getBoundingClientRect();
    const rawX = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    const rawY = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
    // Lens distortion maps screen NDC to framebuffer NDC — raycast against
    // what the user sees, not the undistorted pixel.
    const corrected = lensSystem?.distortNdc
      ? lensSystem.distortNdc(rawX, rawY)
      : { x: rawX, y: rawY };
    lastNdc.set(corrected.x, corrected.y);
    haveNdc = true;
  };
  renderer.domElement.addEventListener('pointerdown', updateNdcFromEvent);
  renderer.domElement.addEventListener('pointermove', updateNdcFromEvent);

  // Track left-button drag state locally (r161 has no controls.getState()).
  // Capture phase so the flag is set BEFORE OrbitControls' own bubble-phase
  // pointerdown handler fires and dispatches its synchronous 'start' event —
  // otherwise the re-pivot handler below would read a stale (false) flag.
  // button 0 === controls.mouseButtons.LEFT === THREE.MOUSE.ROTATE. Restrict
  // to pointerType 'mouse' so a touch pinch/pan (whose pointerdown also reports
  // button 0) does not spuriously re-pivot — the previous getState() gate was
  // dead code, so this behaviour is entirely new and must not regress touch.
  controls.domElement.addEventListener('pointerdown', (ev) => {
    if (ev.button === 0 && ev.pointerType === 'mouse') {
      // Refresh NDC here (capture fires before OrbitControls' bubble handler
      // dispatches 'start') so the raycast uses THIS click's pixel even when
      // no pointermove preceded it, e.g. first click after alt-tab.
      updateNdcFromEvent(ev);
      _dragActive = true;
    }
  }, true);
  const clearDrag = () => { _dragActive = false; };
  window.addEventListener('pointerup', clearDrag, true);
  window.addEventListener('pointercancel', clearDrag, true);
  window.addEventListener('blur', clearDrag);

  // Candidate targets: terrain first (broad, reliable hit), then surface
  // buildings, then line tubes. Stations/shafts/infra are fine fallbacks but
  // terrain+buildings cover ~all visible frames.
  const collectRepivotTargets = () => {
    const targets = [];
    if (terrain?.mesh) targets.push(terrain.mesh);
    if (terrain?.undersideMesh) targets.push(terrain.undersideMesh);
    if (surfaceGeometryGroup) {
      surfaceGeometryGroup.traverse(obj => {
        if (obj.isMesh || obj.isInstancedMesh) targets.push(obj);
      });
    }
    for (const m of linePickables) targets.push(m);
    return targets;
  };

  controls.addEventListener('start', () => {
    // Only re-pivot on a left-button ROTATE drag. r161 OrbitControls exposes no
    // getState(); _dragActive is set true only for button 0 (LEFT === ROTATE),
    // so a middle/right dolly or pan leaves it false and preserves the pivot.
    if (!_dragActive) return;
    if (!haveNdc) return;
    if (intro.isRunning?.()) return;

    const targets = collectRepivotTargets();
    if (targets.length === 0) return;

    repivotRaycaster.setFromCamera(lastNdc, camera);
    const hits = repivotRaycaster.intersectObjects(targets, true);
    if (!hits || hits.length === 0) return;

    // Re-pivot along the CURRENT view ray at the clicked point's depth. Only
    // controls.target moves, and it stays on the view axis, so update()'s
    // lookAt(target) is a no-op: zero camera motion on engage. Offset
    // DIRECTION is unchanged, so polar/azimuth clamps are untouched; clamping
    // the depth ourselves prevents update()'s internal radius clamp from
    // dollying the camera when a hit lies beyond maxDistance.
    camera.getWorldDirection(_repivotDir);
    const depth = _repivotTmp.copy(hits[0].point).sub(camera.position).dot(_repivotDir);
    if (!(depth > 0)) return; // degenerate / behind-camera guard
    const d = THREE.MathUtils.clamp(depth, controls.minDistance, controls.maxDistance);
    controls.target.copy(camera.position).addScaledVector(_repivotDir, d);
  });
}

// ---------- Landscape lock (Week-1 Step 3) ----------
// Portrait + narrow viewport → full-screen rotate-device overlay. iOS Safari
// silently rejects screen.orientation.lock(), so CSS + matchMedia is the
// load-bearing path.
// D-058 (01Nov26u): a touch device gets the phone layout in either orientation, so no rotate wall there.
const TOUCH_UI = isTouchDevice();
const landscapeLock = TOUCH_UI ? null : initLandscapeLock();

// ---------- Control-guide widget (D-003) ----------
// Round 4 widget — typographic-grid keys, glow-on-press, timed caption fade,
// "Hold shift to go faster" reveal. Self-contained — fires on ug:intro-done.
// Click/touch dispatches synthetic KeyboardEvents so the existing window
// keydown handler drives fpsControls.keys.
const controlsGuide = initControlsGuide();
const readout = initReadout();

// ---------- Persistent UI prefs (localStorage) ----------
const PREFS_KEY = 'ug:prefs:v2';
function loadPrefs() {
  if (typeof localStorage === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {};
  } catch {
    return {};
  }
}
function savePrefs(next) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota/private mode
  }
}
function resetPrefsAndCache() {
  if (typeof localStorage === 'undefined') return;
  try {
    // clear prefs
    localStorage.removeItem(PREFS_KEY);
    // clear TfL cache entries
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('ug:tfl:')) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch {
    // ignore
  }
}
const prefs = loadPrefs();
const initialMasterHeight = getUrlNumberParam('mh') ?? prefs.masterHeight ?? 1.1;
masterHeight.setValue(Number.isFinite(initialMasterHeight) ? initialMasterHeight : 1.1);
renderQuality.set({ scale: prefs.renderScale ?? 1, samples: prefs.edgeSamples ?? 4 });
let renderQualityMode = prefs.renderMode === 'manual' ? 'manual' : 'auto';
if (renderQualityMode === 'auto') adaptiveQuality.start(performance.now());

function setRenderQualityMode(next) {
  renderQualityMode = next === 'manual' ? 'manual' : 'auto';
  prefs.renderMode = renderQualityMode;
  if (renderQualityMode === 'auto') {
    adaptiveQuality.start(performance.now());
  } else {
    const quality = renderQuality.get();
    prefs.renderScale = quality.scale;
    prefs.edgeSamples = quality.samples;
  }
  savePrefs(prefs);
  syncRenderQualityUi();
}
// Prefs loaded silently

// Initialize twin tunnel settings now that prefs is loaded
twinTunnelsEnabled = prefs.twinTunnelsEnabled ?? true;
tunnelOffsetM = prefs.tunnelOffsetM ?? TUNNEL_OFFSET_METRES;
twinTunnelOffset = twinTunnelsEnabled ? tunnelOffsetM : 0;

// ---------- Simulation params ----------
// Set by the terrain loader when/if a terrain mesh exists.
let applyTerrainOpacity = null;
let terrain = null;

function getUrlNumberParam(key) {
  const sp = new URLSearchParams(location.search);
  if (!sp.has(key)) return null;
  const n = Number(sp.get(key));
  return Number.isFinite(n) ? n : null;
}

function getUrlStringParam(key) {
  const sp = new URLSearchParams(location.search);
  if (!sp.has(key)) return null;
  const v = (sp.get(key) ?? '').trim();
  return v.length ? v : null;
}

const urlTimeScale = getUrlNumberParam('t');
const urlHorizontalScale = getUrlNumberParam('hx');

// Optional: pre-focus camera on a line id (e.g. ?focus=victoria)
const urlFocusLine = getUrlStringParam('focus');

// ── Buildings render path (06Sep26u) ──
//   'live'  — per-tile JSON: parse, M25 + river filter, terrain lookup, dedup
//             and InstancedMesh build on every tile arrival, repeated each time
//             a disposed tile re-enters LOAD_RADIUS. The path since day one.
//   'baked' — one precompiled UGB1 payload (scripts/bake-surface.mjs), whole
//             city resident from load, never disposed, no per-arrival work.
//
// BAKED IS THE DEFAULT (sprint 02Oct26f, D-048 item 6); live is the automatic
// fallback (a failed payload or footprint companion, activateBakedBuildings)
// and an explicit choice. ?buildings=baked or ?buildings=live overrides for one
// visit; the HUD toggle persists the choice. A 'live' saved before this release
// is dropped once (src/buildings-path.js).
const urlBuildingsPath = getUrlStringParam('buildings');
// Keep the live ground path for controlled comparison and graceful recovery.
let groundPath = getUrlStringParam('ground') === 'live' ? 'live' : 'baked';
// ── s02:F ── replaces: urlBuildingsPath ?? (prefs.buildingsPath === 'baked' ? 'baked' : 'live')
const _buildingsChoice = resolveBuildingsPath(urlBuildingsPath, prefs);
if (_buildingsChoice.migrated) savePrefs(prefs);
let buildingsPath = _buildingsChoice.path;
// ── /s02:F ──

// Assigned by the HUD block below so an async payload failure can correct the
// toggle's label. Declared HERE, above that block: it is assigned at module
// evaluation, so a declaration further down the file is a TDZ throw at boot.
let renderBuildingsToggle = () => {};
let bridgesGroup = null;
let overgroundGroup = null;
let landmarkGroup = null;
let airportsGroup = null;
let airportInitError = null;
let airportDockGroup = null;
let airportDockInitError = null;
let motorwayGroup = null;
let motorwayInitError = null;
// ── sprint:F ──
// Living air traffic (flights.js). The integrator wires setWindSource(getSurfaceWind).
let flightsGroup = null;
let flightsInitError = null;
// ── /sprint:F ──
function syncMotorwayBridges() {
  if (!motorwayGroup || !bridgesGroup) return;
  for (const slug of MOTORWAY_REPLACED_BRIDGES) {
    const bridge = bridgesGroup.userData.registry.get(slug);
    if (bridge) bridge.group.visible = false;
  }
}
// ── s21:L ── the fingerprint is pure on the airport data, so it is computed at boot and the payload's
// airport check runs after the fetch (src/baked-buildings.js awaits it beside the payload).
let airportFingerprintPromise = airportSuppressionSignature(AIRPORT_DATA);
let s21SurfaceRailFailed = false; // the gate's 'overground' item waits for the open-air track (built async, 60 ms when it lands)
// ── /s21:L ──
let dlrProfile = null;
const dlrStationPoints = [];
// ── s30:R ── Open-air Tube and DLR drawn as surface railway (D-041 item 2).
// Top-level groups `surface-rail-<line>` (never `line:`, so D-040's cull leaves
// them drawn above ground), surfaceOnly station markers registered beside the
// line layers as `surface:<line>`, and shared track drawn once with bands.
let surfaceRail = null, surfaceRailStarting = false;
function startSurfaceRail() {
  if (surfaceRail || surfaceRailStarting || !terrain) return;
  surfaceRailStarting = true;
  // The DLR's surface deck is read from the shared profile: make sure it has
  // sampled the terrain (snapAllTubesToTerrain may not have run yet).
  if (dlrProfile?.terrainPending) dlrProfile.refresh({ structureScale: getBuildingHeightScale() });
  createTubeSurfaceRail({ scene, getTerrainMeshSurfaceY: s02HiddenGround.structuralSurfaceY, projectStation: llToXZ, // s02:T: beyond the ring the track rides the hidden ground (the same call on the map)
    heightScale: getBuildingHeightScale(), overground: overgroundGroup, dlrProfile }).then(rail => {
    surfaceRail = rail;
    // ── s21:L ──
    s21DefineSurfaceTrains();
    // ── /s21:L ──
    for (const [key, layers] of rail.stationLayers) {
      layers.stationsLayer.mesh.visible = stationsVisible;
      lineShaftLayers.set(key, layers);
    }
    dbg('Surface railway (Tube, DLR) added to scene');
  }).catch(err => {
    surfaceRailStarting = false;
    console.warn('Could not create the surface railway:', err.message);
    // ── s21:L ──
    s21SkipLayers(['surfaceTrains']);
    s21SurfaceRailFailed = true;
    // ── /s21:L ──
  });
}
// ── s02:B ── The s01:R roof lift (surface station markers lifted over building roofs) is
// gone with the white spheres: every station is now a building, and its label hangs above
// the building's roof (stations.js setSurfaceLabelAnchor, set below). ──
// ── /s02:B ──
function surfaceRailTooltip(mesh, hitPoint, faceIndex = null) {
  // Fix round 2: the hit's face names the piece of track under the pointer;
  // the DLR's height is read there, as drawn (a shared stretch says so too).
  const d = surfaceRail.describe(mesh, hitPoint, faceIndex);
  const at = d.dlrPoint ? dlrLocationLabel(d.dlrPoint._dlrProfile) : null;
  const sub = at ? (d.shared ? `${d.subtitle} · ${at}` : at) : d.subtitle;
  return `<b>${d.title}</b><div class="sub">${sub}</div>`;
}
// ── /s30:R ──
// ── s30:T ── Surface trains (D-041 item 2): the underground timetable's own
// trains drawn on the open-air track (src/surface-trains.js). Created once the
// surface railway exists (its paths are the track); a top-level group, never
// `line:`, so D-040's cull leaves it drawn above ground.
let surfaceTrains = null;
// ── s21:L ── (approach E) The trains are created after landing, once the surface railway exists (the
// 'surfaceTrains' late layer, defined where the railway is built); until then there is nothing to update.
function updateSurfaceTrains() {
  surfaceTrains?.update(camera);
}
function s21DefineSurfaceTrains() {
  if (!surfaceRail || lateLayers.ids().includes('surfaceTrains')) return;
  lateLayers.define('surfaceTrains', {
    name: 'surface-trains',
    steps: function* () {
      yield;
      // createSurfaceTrains adds its group to the scene it is given; hand it a stand-in and attach the group later.
      let held = null;
      const trains = createSurfaceTrains({ scene: { add: (group) => { held = group; } }, trainSystem, surfaceRail, overground: overgroundGroup, dlrProfile,
        getTerrainMeshSurfaceY: s02HiddenGround.structuralSurfaceY, projectStation: llToXZ, heightScale: getBuildingHeightScale() }); // s02:T
      return { trains, group: held || trains.group };
    },
    objects: (r) => [r.group],
    prepare: (r) => { applyShadowPolicy(r.group); const now = getBuildingHeightScale(); if (r.trains.ratio !== now) r.trains.setHeightScale(now); },
    attach: (r) => { scene.add(r.group); surfaceTrains = r.trains; },
  });
}
// ── /s21:L ──
// ── /s30:T ──

const sim = {
  trains: [],
  paused: prefs.paused ?? false,
  // 1 = real-time, >1 = sped up
  timeScale: urlTimeScale ?? (prefs.timeScale ?? 8),
  verticalScale: VERTICAL_EXAGGERATION,
  horizontalScale: urlHorizontalScale ?? (prefs.horizontalScale ?? 1.0),
};

// Persist current values back to prefs so the next load (without URL params)
// uses the last-seen settings.
prefs.timeScale = sim.timeScale;
prefs.horizontalScale = sim.horizontalScale;
prefs.paused = !!sim.paused;
savePrefs(prefs);

function setUrlParam(key, value) {
  const url = new URL(location.href);
  url.searchParams.set(key, String(value));
  history.replaceState(null, '', url.toString());
}

function deleteUrlParam(key) {
  const url = new URL(location.href);
  url.searchParams.delete(key);
  history.replaceState(null, '', url.toString());
}

// HUD controls (optional)
{
  const scaleInput = document.getElementById('renderScale');
  const scaleValue = document.getElementById('renderScaleValue');
  const edgeInput = document.getElementById('edgeQuality');
  const modeInput = document.getElementById('renderMode');
  const syncQualityControls = () => {
    const q = renderQuality.get();
    const automatic = renderQualityMode === 'auto';
    if (modeInput) modeInput.value = renderQualityMode;
    if (scaleInput) scaleInput.disabled = automatic;
    if (edgeInput) edgeInput.disabled = automatic;
    if (scaleInput) scaleInput.value = String(Math.round(q.scale * 100));
    if (scaleValue) scaleValue.textContent = `${Math.round(q.scale * 100)}%`;
    if (edgeInput) edgeInput.value = String(q.samples);
  };
  const applyQualityControls = () => {
    if (renderQualityMode !== 'manual') return;
    const q = renderQuality.set({
      scale: scaleInput ? Number(scaleInput.value) / 100 : renderQuality.get().scale,
      samples: edgeInput ? Number(edgeInput.value) : renderQuality.get().samples,
    });
    prefs.renderScale = q.scale;
    prefs.edgeSamples = q.samples;
    savePrefs(prefs);
    syncQualityControls();
  };
  syncRenderQualityUi = syncQualityControls;
  syncQualityControls();
  modeInput?.addEventListener('change', () => setRenderQualityMode(modeInput.value));
  scaleInput?.addEventListener('input', () => {
    if (scaleValue) scaleValue.textContent = `${scaleInput.value}%`;
  });
  // Commit once on release, avoiding framebuffer reallocations during dragging.
  scaleInput?.addEventListener('change', applyQualityControls);
  edgeInput?.addEventListener('change', applyQualityControls);
  // Handlers check for existence before applying.

  const el = document.getElementById('timeScale');
  const out = document.getElementById('timeScaleValue');
  if (el) {
    // initialise from URL param t
    el.value = String(sim.timeScale);
    if (out) out.textContent = `${sim.timeScale}×`;

    el.addEventListener('input', () => {
      sim.timeScale = Number(el.value) || 1;
      prefs.timeScale = sim.timeScale;
      savePrefs(prefs);
      if (out) out.textContent = `${sim.timeScale}×`;
    });

    el.addEventListener('change', () => {
      const v = Number(el.value) || 1;
      if (v === 8) deleteUrlParam('t');
      else setUrlParam('t', v);
    });
  }

  // ── Focal length slider ──
  const flEl = document.getElementById('focalLength');
  const flOut = document.getElementById('focalLengthValue');
  const initialFl = getUrlNumberParam('fl') ?? prefs.focalLength ?? 30;
  if (flEl) {
    flEl.value = String(initialFl);
    if (flOut) flOut.textContent = `${initialFl}mm`;
    lensSystem.setFocalLength(initialFl);

    flEl.addEventListener('input', () => {
      const mm = Number(flEl.value) || 30;
      lensSystem.setFocalLength(mm);
      prefs.focalLength = mm;
      savePrefs(prefs);
      if (flOut) flOut.textContent = `${mm}mm`;
    });

    flEl.addEventListener('change', () => {
      const mm = Number(flEl.value) || 30;
      if (mm === 30) deleteUrlParam('fl');
      else setUrlParam('fl', mm);
    });
  }

  // ── s25:S ── Structures at true proportions (D-039, supersedes the D-023
  // Structure slider and the D-036 Structure 2 default). There is no Structure
  // control any more and the old bh= parameter is ignored: every structure's
  // height factor follows Master (1 / Master for VE5-authored geometry), so the
  // camera's Master / 5 display stretch cancels it and buildings, landmarks,
  // bridges, rail earthworks, airports and the M25 stand at real proportions
  // while the landscape under them is stretched. The shader uniforms (buildings,
  // tube bores, markers) follow at once; the CPU morphs (bridges, airports,
  // M25, rail, DLR resnap) are rate-limited as below.
  if (prefs.buildingHeight !== undefined) { delete prefs.buildingHeight; savePrefs(prefs); }
  // CPU morph cost measured on the M5 (25Sep26f): motorway ~145ms, airports
  // ~29ms, Overground ~21ms, bridges ~10ms, plus the DLR resnap. So during a
  // Master drag or the Pedestrian ease they run at most every MORPH_GAP_MS
  // (leading and trailing edge; the trailing pass always lands the final
  // value), while buildings, landmarks, bores, trains and markers follow Master
  // every frame for free.
  const MORPH_GAP_MS = 200;
  let lastMorphAt = -Infinity, morphTimer = null;
  const morphStructures = () => {
    if (morphTimer !== null) { clearTimeout(morphTimer); morphTimer = null; }
    structureMorph.pending = false;
    lastMorphAt = performance.now();
    const value = getBuildingHeightScale();
    landmarkGroup?.userData.setHeightScale(value);
    bridgesGroup?.userData.setHeightScale(value);
    overgroundGroup?.userData.setHeightScale(value);
    airportsGroup?.userData.setHeightScale(value);
    motorwayGroup?.userData.setHeightScale(value);
    if (dlrProfile && terrain && lineBranchCenterPts.has('dlr')) snapAllTubesToTerrain({ onlyLine: 'dlr' });
    // ── s30:R ── after the DLR profile has refreshed at this scale
    surfaceRail?.setHeightScale(value);
    // ── /s30:R ──
    // ── s30:T ── the cars ride the rail as it is morphed (as the Overground's)
    surfaceTrains?.setHeightScale(value);
    // ── /s30:T ──
    // ── s25:integrate ── Lane E x Lane S: the District rides the Fulham and Kew
    // railway-bridge decks, whose height is a structure (true size, so its
    // canonical height follows 1 / Master). Re-seat it on the morphed decks.
    if (terrain && lineBranchCenterPts.get('district')?.some(b => b.some(p => p._bridge))) snapAllTubesToTerrain({ onlyLine: 'district' });
    // ── /s25:integrate ──
    refreshOvergroundStationMarkers();
    structureMorph.morphs++;
  };
  const scheduleMorph = () => {
    if (structureMorph.pending) return;
    structureMorph.pending = true;
    const wait = Math.max(0, lastMorphAt + MORPH_GAP_MS - performance.now());
    morphTimer = setTimeout(() => { morphTimer = null; requestAnimationFrame(() => { if (structureMorph.pending) morphStructures(); }); }, wait);
  };
  const applyStructureScale = ({ immediate = false } = {}) => {
    setBuildingHeightScale(structureHeightScale());
    // Landmarks are a group scale: free, so they never lag the terrain.
    landmarkGroup?.userData.setHeightScale(getBuildingHeightScale());
    syncHeightExplanation();
    if (immediate) morphStructures(); else scheduleMorph();
  };
  structureMorph.flush = () => { if (structureMorph.pending) morphStructures(); };
  applyStructureScale({ immediate: true });
  onMasterChange(() => applyStructureScale());
  // ── /s25:S ──

  const mhEl = document.getElementById('masterHeight');
  const mhOut = document.getElementById('masterHeightValue');
  const syncMasterHeight = () => {
    if (mhEl) mhEl.value = String(masterHeight.value);
    if (mhOut) mhOut.textContent = `${masterHeight.value.toFixed(1)}\u00d7`;
    syncHeightExplanation();
  };
  syncMasterHeight();
  mhEl?.addEventListener('input', () => {
    masterHeight.setValue(Number(mhEl.value));
    prefs.masterHeight = masterHeight.value;
    savePrefs(prefs);
    syncMasterHeight();
    _clearHoverForMotion?.();
  });
  mhEl?.addEventListener('change', () => {
    if (masterHeight.value === 1.1) deleteUrlParam('mh');
    else setUrlParam('mh', masterHeight.value);
  });

  // ── Baked city toggle (06Sep26u) ──
  // Swaps the buildings render path in place so a live/baked comparison happens
  // inside one session. On is the baked city, the default since 02Oct26f; off is the live per-tile path.
  //
  // Lives in THIS HUD block, not the fps-controls one that holds Fast flight:
  // both run at module evaluation, and only this one runs after `buildingsPath`
  // is initialised. Reading it from the earlier block is a TDZ throw at boot.
  const bakedBtn = document.getElementById('bakedBuildings');
  if (bakedBtn) {
    const renderBaked = () => {
      const on = buildingsPath === 'baked';
      bakedBtn.textContent = `Baked city: ${on ? 'on' : 'off'}`;
      bakedBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      bakedBtn.style.background = on ? 'rgba(201,184,150,0.22)' : 'rgba(255,255,255,0.06)';
      bakedBtn.style.borderColor = on ? 'rgba(201,184,150,0.55)' : 'rgba(255,255,255,0.14)';
      bakedBtn.style.color = on ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,0.88)';
    };
    renderBuildingsToggle = renderBaked;
    bakedBtn.addEventListener('click', () => {
      setBuildingsPath(buildingsPath === 'baked' ? 'live' : 'baked');
      renderBaked();
    });
    renderBaked();
  }
}

// ---------- Lights & Atmosphere ----------
// Remove old lighting setup - we'll use the atmospheric system
let atmosphereLights = null;
let skyDome = null;

// Initialize atmospheric lighting (adapts based on camera height)
atmosphereLights = createAtmosphere(scene);

// Create sky dome for above-ground visibility
skyDome = createSkyDome(scene);

// ── sprint:D ──
// Time-of-day sun (Dawn to Dusk) and near-camera shadows, persisted in prefs.
// Controls are inserted into the settings HUD above the Rendering row.
const sunSystem = createSunSystem({ renderer, scene, lights: atmosphereLights, prefs, savePrefs });
// ── s24:R ──
shadowCache = createShadowCache({ renderer, light: atmosphereLights.sun });
// ── /s24:R ──
sunSystem.mountControls(document.getElementById('renderMode')?.closest('p') ?? null);
// ── /sprint:D ──

// ── s24:S ──
// Visible sun disc and analytic sky (D-038).
// updateEnvironment drives it each frame; nothing else in the tick changes.
const skySystem = createSkySystem({ scene });
const starSystem = createStars({scene, renderer, composer, camera, bloomPass});
attachSky(skySystem);
// ── s25:L ──
// Clear is the only sky (D-039): the hidden Sky row and ?sky= are retired, so
// nothing is mounted here any more.
// ── /s25:L ──
// ── /s24:S ──
// ── s25:C ──
// Fair-weather cumulus and city-wide cloud shadows (D-039). Lit by the sun and
// sky each frame; hidden underground and underwater. ?clouds=0 turns them off.
// D-058 item 8: phones draw half the cover, the first clouds of the same sky (an override of D-043 on phones only).
const cloudSystem = createCloudSystem({ scene, sunSystem, skySystem, preset: TOUCH_UI ? 'fairCumulusPhone' : undefined });
// ── /s25:C ──

// Keep rim light for tube highlighting
const rim = new THREE.DirectionalLight(0x9bd6ff, 0.65);
rim.position.set(-60, 80, -40);
scene.add(rim);

// ---------- Thames (flat-level 3D volume) ----------
let thamesMesh = null;
let parkLabelsGroup = null;
let parkUndersideController = null;
let thamesProfileSampler = null;
// ── sprint:C ──
let deepWater = null; // s24:W, deferred independent reservoir/dock basins
let seaLife = null; // silent sea life in the Thames, drawn only while submerged
// ── /sprint:C ──
const thamesDataPromise = loadThamesData();
let deferOpeningTubeGeometry = false;
let resolveTubeTerrain;
const tubeTerrainReady = new Promise(resolve => {resolveTubeTerrain=resolve;});
// ── s21:L ── (approach E) Layers the descent never shows are built after landing, one at a time in slices of a few
// milliseconds a frame, each compiled with renderer.compileAsync before it is attached (src/late-layers.js). On a deep
// link the opening is bypassed and they start at once. The registry is lane V's hook 2 (src/opening-hooks.js).
const lateLayers = createLateLayers({
  isOpen: () => { const phase = intro.getPhase(); return phase === 'done' || phase === 'bypassed'; },
  // The programs are linked for the render target the scene is drawn into (the composer's), not the canvas: tone mapping and the
  // output colour space are part of a program's key, so compiling against the canvas links variants nothing draws with.
  compile: (objects) => {
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(composer.readBuffer);
    try { return Promise.all(objects.map(object => renderer.compileAsync(object, camera, scene))); }
    finally { renderer.setRenderTarget(target); }
  },
});
openingHooks.register({ lateLayers });
// s25:R: data and buffers start only after landing; the off path allocates no road buffers.
const roads = createRoads({ scene, phone: TOUCH_UI, groundCue: getUrlStringParam('groundcue'), look: getUrlStringParam('roadlook'), getCamera: () => camera, getRatio: getBuildingHeightScale, getBridges: () => bridgesGroup,
  compile: object => { const target = renderer.getRenderTarget(); renderer.setRenderTarget(composer.readBuffer);
    try { return renderer.compileAsync(object, camera, scene); } finally { renderer.setRenderTarget(target); } },
  isOpen: () => ['done','bypassed'].includes(intro.getPhase()) });
roads.setEnabled(getUrlStringParam('roads') !== '0');
const roadsToggle = document.getElementById('roadsVisible');
if (roadsToggle) { roadsToggle.checked = roads.enabled;
  roadsToggle.addEventListener('change', () => roads.setEnabled(roadsToggle.checked)); }
// s26:R: a uniform-only look switch, beside the existing Roads toggle.
const roadLookControl = document.getElementById('roadLook');
if (roadLookControl) { roadLookControl.value = String(roads.look);
  roadLookControl.addEventListener('change', () => roads.setLook(roadLookControl.value)); }


// s26:O, D-076: set a is the desktop default. A touch device keeps the rectangles unless the link asks:
// the set makes its frames about 20% longer into town. Off imports, requests and allocates nothing.
const outlineSet = defaultOutlineSet(location.search, TOUCH_UI);
let outlineBuildings = null, outlineStarted = false;
function updateOutlineTrial() {
  if (!outlineSet) return;
  if (!outlineStarted && ['done','bypassed'].includes(intro.getPhase()) && bakedBuilder?.isDone()) {
    outlineStarted = true;
    import('./outline-buildings.js').then(({ createOutlineBuildings }) => {
      outlineBuildings = createOutlineBuildings({set:outlineSet, scene:surfaceGeometryGroup, VE:VERTICAL_EXAGGERATION,
        getMeshes:()=>bakedMeshes, isReady:()=>lateLayers.settled(),
        upload:(object,material)=>openingUploads.upload(object,scene,material),
        invalidate:mesh=>modeSystem?.collision.invalidateBuilding(mesh),
        compile:object=>{const target=renderer.getRenderTarget();renderer.setRenderTarget(composer.readBuffer);
          try{return renderer.compileAsync(object,camera,scene);}finally{renderer.setRenderTarget(target);}}});
    }).catch(e=>console.error('[outlines]',e));
  }
  if(outlineBuildings){outlineBuildings.group.visible=buildingsPath==='baked' && !!surfaceGeometryGroup?.visible;outlineBuildings.update();}
}

// settled() and ug:late-layers-done wait for all eight; a layer whose parent step or data failed is skipped, so they never hang.
lateLayers.expect(LATE_LAYER_ORDER);
const s21SkipLayers = (ids) => { for (const id of ids) lateLayers.skip(id); };
// The solo/layer selection last applied (applySoloSelection), so a layer attached later honours it.
let s21SoloValue = 'all';
let s21CorridorQueued = false; // the beyond-edge corridor is queued as a late layer once its sources exist
let s21M25Ready = false; // the readiness item 'm25': the M25 mask is applied and the chalk floor is built
// A late layer's legend entry keeps the place it had when the layer was built before the veil: reserve it now, fill it at attach.
function s21LegendSlot() {
  const legend = document.getElementById('legend');
  if (!legend) return null;
  const slot = document.createElement('div');
  slot.style.display = 'contents';
  legend.appendChild(slot);
  return slot;
}
// ── /s21:L ──
// ── s21:L ── (approach F) The chalk floor's displacement (526 ms of noise and ring distances) runs in a worker as
// soon as the terrain's extent and the M25 ring both exist, long before the M25 chain needs it, so the descent does
// no geology work and the main thread only builds the plane, normals, colours and material.
let s21Bounds = null, s21M25 = null, s21GeologyStarted = false, s21GeologyResolve = () => {};
const s21GeologyPromise = new Promise(resolve => { s21GeologyResolve = resolve; });
function s21TryStartGeologyWork() {
  if (s21GeologyStarted || !s21Bounds || !s21M25) return;
  s21GeologyStarted = true;
  try {
    const ring = chalkRingFromPoints(s21M25.supportPoints || s21M25.points);
    const plane = createChalkPlane(s21Bounds);
    openingWork.chalkDisplacement({ ring, x: plane.x, z: plane.z, centerX: plane.centerX, centerZ: plane.centerZ })
      .then(disp => s21GeologyResolve({ geom: plane.geom, disp }), () => s21GeologyResolve(null));
  } catch (error) {
    console.warn(`[opening] chalk displacement not started (${error.message}); the floor is built here`);
    s21GeologyResolve(null);
  }
}
// ── /s21:L ──

// ---------- Ground (terrain if available, else debug grid) ----------
{
  // Debug fallback: visible grid if terrain fails
  const grid = new THREE.GridHelper(24000, 120, 0x6b7280, 0x334155);
  grid.position.y = -6;
  grid.material.transparent = true;
  grid.material.opacity = 0.25;
  grid.visible = false; // Hidden by default, shown if terrain fails
  scene.add(grid);
  
  // Attempt to load generated terrain heightmap
  terrain = null;
  applyTerrainOpacity = (opacity) => {
    if (!terrain?.mesh?.material) return;
    terrain.mesh.material.opacity = opacity;
    terrain.mesh.material.needsUpdate = true;
  };

  // Emergency debugging: ensure something is visible
  // Scene init
  
  // During the watched opening, collect the network first and make its
  // geometry once against the terrain, rather than drawing and replacing it.
  thamesDataPromise.then(thamesData => {
    thamesProfileSampler = createThamesProfileSampler(thamesData?.points);
    tryCreateTerrainMesh({ opacity: 1.0, wireframe: false, thamesData, textureSource: openingWork,
      onBounds: (bounds) => { s21Bounds = bounds; s21TryStartGeologyWork(); } }) /* s21:L */.then(result => {
      resolveTubeTerrain();
      if (!result) {
        grid.visible = true;
        s21SkipLayers(LATE_LAYER_ORDER); // s21:L
        return;
      }
      terrain = result;
      lakeInteriorMask.install(result.topMat,result.mesh);lakeInteriorMask.install(result.undersideMat,result.undersideMesh);
      scene.add(result.mesh);
      if (result.undersideMesh) scene.add(result.undersideMesh);
      // ── s25:E ──
      // Contours are marched over the whole terrain grid, which runs past the
      // map edge; drop the segments beyond the cliff (sprint 25Sep26f).
      if (result.contourLines) {
        const lp = result.contourLines.position;
        window.__ugContourClip = clipLineSegmentsToMapEdge(result.contourLines.geometry, lp.x, lp.z, isOffMapEdge);
      }
      // ── /s25:E ──
      if (result.contourLines) scene.add(result.contourLines);
      createParkLabels({getSurfaceY:getTerrainMeshSurfaceY}).then(group=>{
        parkLabelsGroup=group;
        scene.add(group);
      }).catch(error=>console.error('Park inscriptions unavailable:',error.message));

      // ── s21:L ── (approach E) The airport models and the flights are built after landing. The airport
      // suppression of the baked buildings travels in the payload (bakedPayload.airportSuppression), and the live
      // path suppresses by the airport data (isAirportBuilding), so nothing waits for the models. Keep this group
      // across buildings-path switches. If the models cannot be built the baked city keeps its suppressed footprints
      // (the warning says so); before this change that case fell back to the live path.
      let s21AirportScale = 1;
      lateLayers.define('airports', {
        name: 'airports',
        steps: () => { s21AirportScale = getBuildingHeightScale(); return createAirportsSteps({ getSurfaceY: getStructuralSurfaceY,
          VE: VERTICAL_EXAGGERATION, heightScale: s21AirportScale }); },
        prepare: (group) => { const now = getBuildingHeightScale(); if (now !== s21AirportScale) group.userData.setHeightScale(now); applyShadowPolicy(group); },
        stagger: (group) => group.userData.pickables, // megabytes of buffers: shown one a frame
        attach: (group) => { airportsGroup = group; scene.add(group); },
        onFail: (error) => {
          airportInitError = error.message;
          airportsGroup = null;
          console.warn(`Airport models unavailable (${error.message}); the buildings keep their airport footprints suppressed`);
        },
      });
      // ── sprint:F ──
      lateLayers.define('flights', {
        name: 'flights',
        steps: function* () {
          yield;
          flightsGroup?.userData.dispose();
          return yield* createFlightsSteps({ getSurfaceY: getStructuralSurfaceY,
            VE: VERTICAL_EXAGGERATION, getHeightScale: getBuildingHeightScale,
            ...(phoneViewport ? { viewportHeightCssPx: () => phoneViewport.windowHeight } : {}) });
        },
        prepare: (group) => applyShadowPolicy(group),
        attach: (group) => { flightsGroup = group; scene.add(group); group.userData.prepareLights(renderer, camera, scene, composer.readBuffer); },
        onFail: (error) => {
          flightsInitError = error.message;
          flightsGroup = null;
          console.warn(`Flights unavailable (${error.message})`);
        },
      });
      // ── /sprint:F ──
      // ── /s21:L ──

      try {
        airportDockGroup=createAirportDockWater({VE:VERTICAL_EXAGGERATION});
        scene.add(airportDockGroup);
      } catch(error) {
        airportDockInitError=error.message;
        console.warn(`Airport dock water unavailable (${error.message}); retaining terrain`);
      }

      // Initialise Thames river corridor helpers before snapping tubes, because
      // the river-bed clearance clamp depends on the same corridor mask.
      if (thamesData?.points) {
        initThamesMask(thamesData.points);
        initThamesZones(thamesData.points);
      }

      // Reposition tubes + stations to terrain-relative depth, then snap shafts.
      if (!deferOpeningTubeGeometry || tubeStationsReady) snapAllTubesToTerrain();
      snapAllShaftsToTerrain();
      snapTidewayShaftsToTerrain(getStructuralSurfaceY);
      // ── s25:W ──
      // Victorian sewers under the modelled river bed, like the tube lines.
      clampSewersUnderRiverBed();
      // ── /s25:W ──

      // Build Thames 3D volume (flat water level, no terrain sampling needed)
      if (thamesData) {
        thamesMesh = createThamesVolume(thamesData, getTerrainMeshSurfaceY, { compactMasks: TOUCH_UI && renderer.capabilities.isWebGL2 });
        if (thamesMesh) {
          scene.add(thamesMesh);
          underwaterSurface.setGeometry(thamesMesh.userData.surfaceGeometry);
        }

        // Register spatial audio sources (trains added dynamically, Thames static)
        initSpatialSources({
          trainSystem,
          thamesPoints: thamesData.points,
        });
      }

      // ── sprint:C ──
      // Sea life on the same cross-sections as the water volume. The octopus
      // clings to a drawn bridge pier, so the bridge axes come along too.
      if (thamesMesh && thamesData?.points) {
        fetch('/data/bridges.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}))
          .then(data => {
            // ── s21:L ── built after landing (approach E); its update runs only once it is attached
            lateLayers.define('seaLife', {
              name: 'seaLife',
              steps: function* () {
                yield;
                return createSeaLife({ thamesPoints: thamesData.points, navigation: thamesMesh.userData.navigation,
                  bridges: data?.bridges ?? [], VE: VERTICAL_EXAGGERATION, topY: WATER_TOP_Y, waterLevelM: WATER_LEVEL_M });
              },
              objects: (life) => [life.group],
              prepare: (life) => applyShadowPolicy(life.group),
              attach: (life) => { seaLife = life; scene.add(life.group); },
              onFail: (error) => console.warn('Sea life unavailable:', error.message),
            });
            // ── /s21:L ──
          }).catch(error => { console.warn('Sea life unavailable:', error.message); s21SkipLayers(['seaLife']); }); // s21:L
      } else s21SkipLayers(['seaLife']); // s21:L
      // ── /sprint:C ──

      createBridges({ getTerrainMeshSurfaceY, heightScale:getBuildingHeightScale() }).then(group => {
        if (group) {
          bridgesGroup = group;
          scene.add(bridgesGroup);
          syncMotorwayBridges();
          dbg('Bridges added to scene');
        }
      }).catch(err => {
        console.warn('Could not create Thames bridges:', err.message);
      });

      // Overground surface rail — needs the terrain mesh for at-grade Y (D-019)
      createOverground({ getTerrainMeshSurfaceY: s02HiddenGround.structuralSurfaceY, projectStation: llToXZ, heightScale:getBuildingHeightScale() }).then(group => { // s02:T
        if (group) {
          overgroundGroup = group;
          scene.add(overgroundGroup);
          initialiseOvergroundStations();
          dbg('Overground rail added to scene');
        }
        // ── s30:R ── after the Overground: shared track lays bands on its corridors
        startSurfaceRail();
        // ── /s30:R ──
      }).catch(err => {
        console.warn('Could not create Overground rail:', err.message);
        // ── s30:R ──
        startSurfaceRail();
        // ── /s30:R ──
      });

      // Reservoirs — data fetch started at module scope, create now that terrain is ready
      reservoirDataPromise.then(data => {
        if (data) {
          // ── s21:L ── built after landing (approach E); the legend entry keeps its old place
          const legendSlot = s21LegendSlot();
          lateLayers.define('reservoirs', {
            name: 'reservoirs',
            steps: function* () {
              yield;
              // ── s25:E ── clip reservoirs and lakes to the map edge at load
              const clipped = yield* clipWaterToMapEdgeSteps(data, llToXZ, getMapEdgeRing(), { kind: 'polygon' });
              (window.__ugWaterClip ||= {}).reservoirs = clipped.report;
              yield;
              return yield* createReservoirsSteps(clipped.data, SCENE_XZ, getTerrainMeshSurfaceY);
              // ── /s25:E ──
            },
            prepare: (mesh) => { if (mesh) applyShadowPolicy(mesh); },
            objects: (mesh) => (mesh ? [mesh] : []),
            attach: (mesh) => {
              reservoirsMesh = mesh;
              if (reservoirsMesh) {
                reservoirsMesh.visible = s21SoloValue === 'all' || s21SoloValue === 'reservoirs';
                scene.add(reservoirsMesh);
                addReservoirsToLegend(legendSlot);
                dbg('Reservoirs added to scene');
              }
            },
          });
          // ── /s21:L ──
        } else s21SkipLayers(['reservoirs']); // s21:L
      });

      // Canals — data fetch started at module scope, create now that terrain is ready
      canalDataPromise.then(data => {
        if (data) {
          // ── s21:L ── built after landing (approach E); the dock mask joins the canal materials before they are
          // compiled (prepare), and the legend entry keeps its old place
          const legendSlot = s21LegendSlot();
          lateLayers.define('canals', {
            name: 'canals',
            steps: function* () {
              yield;
              // ── s25:E ── clip canals to the map edge at load; cut ends pulled
              // back past the ribbon's 5 m half-width so no corner overhangs.
              const clipped = yield* clipWaterToMapEdgeSteps(data, llToXZ, getMapEdgeRing(), { kind: 'polyline', endInsetM: 6 });
              (window.__ugWaterClip ||= {}).canals = clipped.report;
              yield;
              return yield* createCanalsSteps(clipped.data, SCENE_XZ, getTerrainMeshSurfaceY);
              // ── /s25:E ──
            },
            prepare: (mesh) => {
              if (!mesh) return;
              if(airportDockGroup?.parent && airportDockGroup.visible) {
                // The old centreline dataset includes two dock ribbons. Clip
                // only their exact wet-polygon overlap, keeping connections.
                const materials=new Set();
                mesh.traverse(m=>{if(m.isMesh)materials.add(m.material);});
                for(const material of materials)installAirportDockTerrainMask(material);
              }
              applyShadowPolicy(mesh);
            },
            objects: (mesh) => (mesh ? [mesh] : []),
            attach: (mesh) => {
              canalsMesh = mesh;
              if (canalsMesh) {
                canalsMesh.visible = s21SoloValue === 'all' || s21SoloValue === 'canals';
                scene.add(canalsMesh);
                addCanalsToLegend(legendSlot);
                dbg('Canals added to scene');
              }
            },
          });
          // ── /s21:L ──
        } else s21SkipLayers(['canals']); // s21:L
      });

      // s24:W: data, geometry and animals begin only AFTER landing. Slow
      // network is a waiting late layer and never joins the opening's gate.
      let waterModule=null,waterData=null,waterError=null,waterStarted=false;
      lateLayers.define('deepWater', {
        name:'deepWater',
        steps:function* () {
          if(!waterStarted) {
            waterStarted=true;
            import('./deep-water.js').then(async m=>{waterModule=m;waterData=await m.loadDeepWaterData();}).catch(e=>{waterError=e;});
          }
          while(!waterData&&!waterError)yield;
          if(waterError)throw waterError;
          return yield* waterModule.createDeepWaterSteps(waterData,getTerrainMeshSurfaceY,getMapEdgeRing(),{VE:VERTICAL_EXAGGERATION,legacyCanals:canalsMesh});
        },
        objects:water=>[water.group,...lakeInteriorMask.proxies()],
        prepare:water=>applyShadowPolicy(water.group),
        attach:water=>{
          deepWater=water;scene.add(water.group);water.setSolo(s21SoloValue);
          water.buildingAnchors=anchorReservoirBuildings(water,surfaceGeometryGroup,bakedMeshes,
            mesh=>modeSystem.collision.invalidateBuilding(mesh));
          applyShadowPolicy(surfaceGeometryGroup); // foundation variants need the matching depth twin immediately
          water.hideLegacy(reservoirsMesh,airportDockGroup);
        },
        onFail:error=>console.warn('Deep water unavailable:',error.message),
      });

      // Apply M25 world boundary: mask terrain, add road ring + cliff pillar
      // ── s21:L ── the chalk floor's textures come from a worker (a failure there is the main-thread path)
      Promise.all([m25DataPromise, openingWork.chalkSet.catch(() => null), s21GeologyPromise]).then(([m25Data, s21Chalk, s21Plane]) => {
      // ── /s21:L ──
        if (!m25Data?.points?.length) {
          // Dock water is independently sourced; its paired wet-polygon mask
          // must also exist when the optional M25 boundary fetch fails.
          if(airportDockGroup) {
            if(result.topMat)installAirportDockTerrainMask(result.topMat);
            if(result.undersideMat)installAirportDockTerrainMask(result.undersideMat);
          }
          applyRiverBedMaterial(result.topMat);
          s21SkipLayers(['motorway', 'cliff']); // s21:L: no M25 ring, no motorway and no cliff
          return;
        }
        const supportPoints = m25Data.supportPoints || m25Data.points;
        // ── sprint:B ──
        // Map edge = outer face of the outer carriageway (D-037). Rendering
        // only: terrain/chalk mask, waterfalls, skirt notches and the cliff use
        // it; membership (isInsideM25) and the bake keep the support ring.
        let mapEdgePoints = supportPoints;
        try { mapEdgePoints = getMapEdgePointsBNG(); } catch (error) { console.warn(`Map edge unavailable (${error.message}); using support ring`); }
        // ── /sprint:B ──

        // Generate mask and apply to both terrain materials
        const maskTex = generateM25Mask(mapEdgePoints, undefined, undefined, { compact: TOUCH_UI && renderer.capabilities.isWebGL2 }); // sprint:B
        if (result.topMat) applyM25Mask(result.topMat, maskTex);
        if (result.undersideMat) applyM25Mask(result.undersideMat, maskTex);
        // Exact wet polygons hide terrain only when their water replacement
        // exists. Chain after M25, whose installer owns the preceding hook.
        if(airportDockGroup) {
          if(result.topMat)installAirportDockTerrainMask(result.topMat);
          if(result.undersideMat)installAirportDockTerrainMask(result.undersideMat);
        }
        applyRiverBedMaterial(result.topMat);

        // Chalk floor — build now that the M25 ring is available (rim-flatten),
        // then clip it with the same mask as the terrain (same UV→world map).
        geologyGroup = createGeologicalStrata(supportPoints, sim.verticalScale, { textures: s21Chalk, plane: s21Plane }); // s21:L
        if (geologyGroup) {
          scene.add(geologyGroup);
          if (geologyGroup.userData.chalkMat) applyM25Mask(geologyGroup.userData.chalkMat, maskTex);
          addGeologyToLegend();
          dbg('Chalk floor added to scene');
        }

        // ── s21:L ── (approach E) The motorway (traffic included) is built after landing, in slices, and the map
        // edge's cliff (the Thames waterfalls and the exterior column) with it: the descent never shows either
        // (profile section 3). Both bring their own fallbacks and side effects at attach. The Thames trim below
        // stays before the veil: it rewrites the river's geometry before its upload.
        // Both carriageways and Dartford routes use mapped OSM geometry.
        // Keep the established ring and curated bridges as failure fallback.
        let s21MotorwayScale = 1;
        lateLayers.define('motorway', {
          name: 'm25Motorway',
          steps: () => { s21MotorwayScale = getBuildingHeightScale(); return createMotorwaySteps({ getSurfaceY: getStructuralSurfaceY,
            VE: VERTICAL_EXAGGERATION, heightScale: s21MotorwayScale, initialUpdate: false, spatialChunks: TOUCH_UI, ...(phoneViewport ? { viewportHeightPx: () => phoneViewport.state.nativeHeight } : {}) }); },
          prepare: (group) => { const now = getBuildingHeightScale(); if (now !== s21MotorwayScale) group.userData.setHeightScale(now); applyShadowPolicy(group); },
          stagger: (group) => group.userData.pickables, // the six static meshes (10+ MB of buffers): shown one a frame
          attach: (group) => { motorwayGroup = group; scene.add(group); syncMotorwayBridges(); },
          onFail: (error) => {
            motorwayInitError = error.message;
            console.warn(`Motorway unavailable (${error.message}); retaining previous road and bridges`);
            m25Road = createM25Road(m25Data.points, getStructuralSurfaceY);
            if (m25Road) scene.add(m25Road);
          },
        });
        // ── /s21:L ──

        // ── s21:L ── Thames waterfalls at disc edge (needs both Thames and M25 data), the boundary crossings and the
        // exterior tapered column (D1: clay disc skirt + fading chalk column, FrontSide-outward, so invisible from
        // inside the disc; the skirt is notched at the Thames crossings so the waterfalls spill over the edge).
        lateLayers.define('cliff', {
          name: 'geology-exterior',
          steps: function* () {
            let waterfalls = null;
            let thamesCrossings = [];
            if (thamesData?.points?.length) {
              // Boundary crossings feed the waterfall ribbons and the skirt notch, so water spills over cleanly: one
              // computation (the waterfalls used to repeat it with the same inputs).
              thamesCrossings = yield* computeThamesCrossingsSteps(thamesData.points, mapEdgePoints, getTerrainMeshSurfaceY); // sprint:B
              yield;
              waterfalls = createThamesWaterfalls(thamesData.points, mapEdgePoints, getTerrainMeshSurfaceY, thamesCrossings); // sprint:B
              yield;
            }
            const exterior = yield* createGeologyExteriorSteps(
              mapEdgePoints, CHALK_TOP_Y, getTerrainMeshSurfaceY, thamesCrossings // sprint:B
            );
            return { waterfalls, exterior };
          },
          objects: (r) => [r.waterfalls, r.exterior].filter(Boolean),
          prepare: (r) => { if (r.waterfalls) applyShadowPolicy(r.waterfalls); if (r.exterior) applyShadowPolicy(r.exterior); },
          attach: (r) => {
            if (r.waterfalls) scene.add(r.waterfalls);
            geologyExteriorGroup = r.exterior;
            if (geologyExteriorGroup) {
              geologyExteriorGroup.visible = geologyGroup ? geologyGroup.visible : true;
              scene.add(geologyExteriorGroup);
            }
          },
        });
        // ── /s21:L ──
        // ── sprint:B ──
        // The river ends at the cliff where its waterfall spills, rather than
        // floating on past the map edge (thames.json runs 3.4km W / 1km E past it).
        if (thamesMesh && mapEdgePoints !== supportPoints) {
          const edgeRing = getMapEdgeRing();
          trimRibbonVolumeToRing(thamesMesh.geometry, edgeRing);
          if (thamesMesh.userData.interiorShell) trimRibbonVolumeToRing(thamesMesh.userData.interiorShell.geometry, edgeRing);
        }
        // ── /sprint:B ──

        s21M25Ready = true; // s21:L: the M25 mask is on the terrain top, underside and chalk materials and the chalk floor is built
        dbg('M25 world boundary applied');

        // ── Surface features: tiled progressive loading ──
        // Create parent group for per-tile building meshes
        surfaceGeometryGroup = new THREE.Group();
        surfaceGeometryGroup.name = 'surfaceGeometry';
        surfaceGeometryGroup.visible = true; // hybrid surface on by default
        scene.add(surfaceGeometryGroup);

        initSurfaceLoader({
          onTileLoaded: (tileData, tileEntry) => {
            // DEV-only arrival-cost accounting. Vite substitutes `false` for
            // import.meta.env.DEV in a production build and the branches are
            // eliminated, so this costs nothing shipped. It exists because the
            // remaining flight stutter has to be ATTRIBUTED rather than guessed
            // at: with buildings baked, whatever hitch survives is rasterise
            // (measured here) plus the tile's own JSON parse (measured in
            // scripts/measure-baked.mjs), and only one of those is worth a
            // second compiler.
            const _t0 = import.meta.env.DEV ? performance.now() : 0;

            // Rasterise parks + roads into persistent full-map texture
            if (surfaceTexState && groundPath === 'live') {
              rasteriseTile(surfaceTexState, tileData);
            }
            const _tRaster = import.meta.env.DEV ? performance.now() : 0;
            // A baked ground texture never changes on tile arrivals. The
            // loader runs only if at least one layer is live (or has fallen
            // back). Fully baked flight does not request source tile JSON.
            if (buildingsPath === 'baked') {
              if (import.meta.env.DEV) recordArrivalCost(_tRaster - _t0, 0);
              return;
            }

            // Filter buildings: M25 boundary + Thames river corridor exclusion
            const filteredBuildings = tileData.buildings
              ? tileData.buildings.filter(b => isInsideM25(b.cx, b.cz) && !isInThames(b.cx, b.cz))
              : [];
            // Create buildings as InstancedMesh for this tile
            const mesh = createTileBuildings(
              filteredBuildings, getStructuralSurfaceY,
              VERTICAL_EXAGGERATION, makeTileDedup(tileEntry.file),
              withStationHides(withOffMapSuppression(airportInitError ? null : isAirportBuilding), 'live') // sprint:B s02:B s21:L: by the airport data, the models come later
            );
            if (mesh) {
              mesh.name = `buildings-${tileEntry.file}`;
              surfaceGeometryGroup.add(mesh);
            }
            if (import.meta.env.DEV) recordArrivalCost(_tRaster - _t0, performance.now() - _tRaster);
          },
          onTileDisposed: (tileEntry) => {
            // Remove tile's building mesh from scene
            const meshName = `buildings-${tileEntry.file}`;
            const mesh = surfaceGeometryGroup.getObjectByName(meshName);
            if (mesh) {
              surfaceGeometryGroup.remove(mesh);
              disposeTileGeometry(mesh);
            }
          },
        }).then(async manifest => {
          const fullBBox = getFullSceneBBox();

          // Keep all 4096² texels; phones store only the two used mask channels.
          if (groundPath === 'baked') {
            try {
              // ── s21:L ── behind the opening veil nothing is watched, so the expansion runs in 48 ms slices;
              // a deep link keeps the per-chunk pacing over its live scene.
              surfaceTexState = await loadBakedGround(fullBBox, { paced: intro.isBypassed(), compact: TOUCH_UI && renderer.capabilities.isWebGL2 });
              // ── /s21:L ──
              renderer.initTexture(surfaceTexState.texture);
              dbg('Baked ground ready: full-city parks and roads');
            } catch (err) {
              groundPath = 'live';
              console.warn(`Baked ground unavailable (${err.message}); using live tiles`);
            }
          }
          if (!surfaceTexState) surfaceTexState = createSurfaceTexture(fullBBox, 4096, { compact: TOUCH_UI && renderer.capabilities.isWebGL2 });

          // Inject surface shader into terrain material (chains after M25 mask)
          if (result.topMat) {
            const uvBounds = sceneBBoxToUVBounds(fullBBox);
            applySurfaceTexture(result.topMat, surfaceTexState.texture, uvBounds);
            registerGroundNight(result.topMat, fullBBox);
            setSurfaceTextureEnabled(result.topMat, true); // hybrid surface on by default
            surfaceTextureMaterial = result.topMat;
          }
          if(result.undersideMat) {
            parkUndersideController=applyParkUndersideTexture(result.undersideMat,
              surfaceTexState.texture,sceneBBoxToUVBounds(fullBBox));
          }

          surfaceDataLoaded = true;
          dbg(`Surface loader ready: ${manifest.tiles.length} tiles, ${manifest.cols}×${manifest.rows} grid`);

          // Kick the baked payload only once the terrain and the group exist.
          // A failure here is NOT fatal and must not be: it falls back to the
          // live path, which is the whole point of keeping this behind a
          // switch. A missing payload on a deploy would otherwise be a blank
          // city rather than a slower one.
          if (buildingsPath === 'baked') activateBakedBuildings();
        }).catch(err => console.warn('Surface loader failed:', err.message));
      // ── s21:L ── (the chain used to end here with no catch: an exception was an unhandled rejection; it still logs)
      }).catch(error => { console.error('M25 chain failed:', error); s21SkipLayers(['motorway', 'cliff']); });
      // ── /s21:L ──
    }).catch(error => {resolveTubeTerrain();console.warn('Terrain creation failed:',error);});
  }).catch(error => {resolveTubeTerrain();console.warn('Terrain source failed:',error);});
  
  // Legacy surface plane removed — terrain mesh provides surface visual at full opacity
}

// Helper: snap all line shafts to current terrain height (module-scoped
// so it's accessible from both the terrain .then() callback and the
// per-line shaft loading code).
function snapAllShaftsToTerrain() {
  if (unifiedShaftLayer) {
    unifiedShaftLayer.updateGroundYPositions(getStructuralSurfaceY);
  }
}

// ── s25:E ──
// Tube lines that cross the Thames on a sourced railway bridge (rail-truth.js)
// get two deck points spliced in once, and every snap puts them on the deck:
// the live bridge registry's deckY when bridges have built, otherwise the same
// formula bridges.js uses (water level + clearance, scaled like the bridges).
function placeTubeOnRailBridges(lineId, branchPts) {
  if (!branchPts.some(p => p._bridge)) {
    const hits = findBridgeCrossings(lineId, branchPts, { e: BNG_REF_E, n: BNG_REF_N });
    for (const hit of hits.sort((p, q) => q.index - p.index)) {
      const pa = new THREE.Vector3(hit.ends.a.x, 0, hit.ends.a.z);
      const pb = new THREE.Vector3(hit.ends.b.x, 0, hit.ends.b.z);
      pa._bridge = pb._bridge = hit.crossing;
      branchPts.splice(hit.index + 1, 0, pa, pb);
    }
  }
  // Deck points are not stations: keep trains from dwelling on the bridge.
  // (_stationIndices is the DLR's existing hook in stationUsFromPolyline;
  // set only on branches that carry a bridge, so no other line changes.)
  // A getter, because later passes still splice river-bed points in.
  if (branchPts.some(p => p._bridge) && !Object.getOwnPropertyDescriptor(branchPts, '_stationIndices')) {
    Object.defineProperty(branchPts, '_stationIndices', { configurable: true,
      get() { return this.map((p, i) => (p._bridge ? -1 : i)).filter(i => i >= 0); } });
  }
  const ratio = getBuildingHeightScale();
  for (const pt of branchPts) {
    if (!pt._bridge) continue;
    const c = pt._bridge;
    const live = bridgesGroup?.userData?.registry?.get(c.bridge)?.deckY;
    const water = WATER_LEVEL_M * VERTICAL_EXAGGERATION + S25E_WATER_LIFT;
    const deckY = Number.isFinite(live) ? live : water + c.clearanceM * VERTICAL_EXAGGERATION * ratio;
    // s25:integrate (Lane E x Lane S seam): the bore is drawn round at its true
    // radius, so its canonical half-height is boreRadiusM x VE x ratio (= 5 / Master).
    pt.y = tubeOnDeckY(deckY, VERTICAL_EXAGGERATION * ratio, boreRadiusM(lineId) * VERTICAL_EXAGGERATION * ratio);
  }
}
// ── /s25:E ──

// Snap all tube centerPts, geometry, stations, and shaft platformY to terrain surface.
// Called once after terrain loads so that depth is terrain-relative, not sea-level-relative.
function snapAllTubesToTerrain(options) {
  for (const step of snapAllTubesToTerrainSteps(options)) { /* interactive rebuild stays synchronous */ }
}

function* snapAllTubesToTerrainSteps({ onlyLine = null } = {}) {
  if (!terrain) return;
  let snappedTubes = 0;
  let snappedStations = 0;
  if (!onlyLine || onlyLine === 'dlr') dlrProfile?.refresh({ structureScale: getBuildingHeightScale() });

  // 4a. Update centerPt Y values to terrain-relative depth
  for (const [lineId, branches] of lineBranchCenterPts) {
    if (onlyLine && lineId !== onlyLine) continue;
    for (const branchPts of branches) {
      if (lineId === 'dlr') {
        dlrProfile.resnap(branchPts,{ structureScale:getBuildingHeightScale(), refreshTerrain:false });
        continue;
      }
      for (const pt of branchPts) {
        const surfaceY = getStructuralSurfaceY({ x: pt.x, z: pt.z });
        if (surfaceY !== null) {
          // Synthetic river samples store depth below water level. Reusing
          // that depth below the carved bed on a second snap sinks the line
          // again, making geometry depend on terrain/network arrival order.
          pt.y = pt._synthetic
            ? (WATER_LEVEL_M - (pt._depthM ?? 0)) * sim.verticalScale
            : surfaceY - (pt._depthM ?? 0) * sim.verticalScale;
        }
      }
      // ── s25:E ── sourced railway-bridge crossings (District at Putney and
      // Kew): the line rides the bridge deck instead of diving under the bed.
      placeTubeOnRailBridges(lineId, branchPts);
      // ── /s25:E ──
    }
    yield;
  }

  // 4a-ii. River-clearance clamp: ensure tubes pass below local river bed
  const VE = sim.verticalScale;
  const RIVER_BED_CLEARANCE_M = 2; // metres below local bathymetric bed
  const waterY = WATER_LEVEL_M * VE;
  const SYNTHETIC_RIVER_SAMPLE_M = 35;

  function riverClearanceY(x, z) {
    const prof = thamesProfileSampler?.sampleAt(x, z);
    const localDepthM = prof?.d ?? 3;
    return {
      y: waterY - (localDepthM + RIVER_BED_CLEARANCE_M) * VE,
      depthM: localDepthM,
    };
  }

  function isRiverCorridorPoint(x, z) {
    if (isInThames(x, z)) return true;
    const surfaceY = getTerrainMeshSurfaceY({ x, z });
    return surfaceY !== null && surfaceY <= waterY;
  }

  for (const [lineId, branches] of lineBranchCenterPts) {
    if (lineId === 'dlr' || (onlyLine && lineId !== onlyLine)) continue;
    for (const branchPts of branches) {
      for (const pt of branchPts) {
        if (pt._bridge) continue; // s25:E: deck points stay on the deck
        if (isRiverCorridorPoint(pt.x, pt.z)) {
          const clearance = riverClearanceY(pt.x, pt.z);
          pt.y = Math.min(pt.y, clearance.y);
        }
      }
    }
    yield;
  }

  // 4a-iii. Synthetic river-bed control points: prevent CatmullRom arcing into the river volume
  for (const [lineId, branches] of lineBranchCenterPts) {
    if (lineId === 'dlr' || (onlyLine && lineId !== onlyLine)) continue;
    for (const branchPts of branches) {
      for (let i = branchPts.length - 2; i >= 0; i--) {
        const a = branchPts[i];
        const b = branchPts[i + 1];
        if (a._bridge || b._bridge) continue; // s25:E: bridge approaches and deck
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const horizontalLen = Math.sqrt(dx * dx + dz * dz);
        const sampleCount = Math.max(2, Math.ceil(horizontalLen / SYNTHETIC_RIVER_SAMPLE_M));
        const inserts = [];

        for (let j = 1; j < sampleCount; j++) {
          const t = j / sampleCount;
          const x = a.x + dx * t;
          const z = a.z + dz * t;
          if (!isRiverCorridorPoint(x, z)) continue;

          const clearance = riverClearanceY(x, z);
          const lerpY = a.y + (b.y - a.y) * t;
          if (lerpY <= clearance.y) continue;

          const synPt = new THREE.Vector3(x, clearance.y, z);
          synPt._depthM = clearance.depthM + RIVER_BED_CLEARANCE_M;
          synPt._synthetic = true;
          inserts.push(synPt);
        }

        if (inserts.length > 0) {
          branchPts.splice(i + 1, 0, ...inserts);
        }
      }
    }
    yield;
  }

  // 4b. Rebuild tube geometry for each line
  for (const [lineId, branches] of lineBranchCenterPts) {
    if (onlyLine && lineId !== onlyLine) continue;
    const group = lineGroups.get(lineId);
    if (!group) continue;
    const colour = lineColoursById.get(lineId) ?? 0xffffff;

    // Remove old tube meshes and train groups from scene group
    const toRemove = [];
    for (const child of [...group.children]) {
      if (child === group) continue;
      // DLR height changes keep train phase/dwell state; only their paths move.
      if (lineId === 'dlr' && child.isGroup && child.userData.lineId === 'dlr') continue;
      toRemove.push(child);
    }
    // Dispose old trains via train system before removing
    const oldTrains = toRemove.filter(c => c.isGroup && c.userData.lineId);
    if (oldTrains.length > 0) disposeTrains(trainSystem, oldTrains);
    for (const obj of toRemove) {
      group.remove(obj);
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    }

    // Remove old entries from linePickables
    const oldMeshes = lineMeshesById.get(lineId) || [];
    for (const m of oldMeshes) {
      const idx = linePickables.indexOf(m);
      if (idx >= 0) linePickables.splice(idx, 1);
    }
    // ...including crown ribbons (their geometry/material were already
    // disposed by the group-children sweep above; this is the bookkeeping).
    const oldRibbons = lineRibbonsById.get(lineId) || [];
    for (const m of oldRibbons) {
      const idx = linePickables.indexOf(m);
      if (idx >= 0) linePickables.splice(idx, 1);
    }
    lineRibbonsById.delete(lineId);

    // Remove old trains for this line from sim.trains
    if (lineId !== 'dlr') sim.trains = sim.trains.filter(t => {
      if (t.parent === group) return false;
      return true;
    });

    // Rebuild per branch
    const newMeshes = [];
    const mergedCenterPts = [];
    const ribbonCurves = [];

    for (const centerPts of branches) {
      if (centerPts.length < 2) continue;
      mergedCenterPts.push(...centerPts);

      const stationUs = stationUsFromPolyline(centerPts).sort((a, b) => a - b);
      const { leftCurve, rightCurve } = buildOffsetCurvesFromCenterline(centerPts, twinTunnelsEnabled ? tunnelOffsetM : 0);

      const segs = lineSegmentCount(lineId, centerPts);
      const radius = boreRadiusM(lineId); // s25:S true bore, drawn round at every Master

      const leftMesh = new THREE.Mesh(tubeAxisAttribute((yield* createTubeGeometrySteps(leftCurve, segs, radius, 10, false))), frostedTubeMaterial(colour)); // s25:S
      yield;
      const rightMesh = new THREE.Mesh(tubeAxisAttribute((yield* createTubeGeometrySteps(rightCurve, segs, radius, 10, false))), frostedTubeMaterial(colour)); // s25:S
      yield;
      leftMesh.userData.lineId = lineId;
      rightMesh.userData.lineId = lineId;
      leftMesh.userData.type = 'tube-line';
      rightMesh.userData.type = 'tube-line';
      leftMesh.renderOrder = RENDER_ORDER.INFRA_TUNNEL;
      rightMesh.renderOrder = RENDER_ORDER.INFRA_TUNNEL;

      newMeshes.push(leftMesh, rightMesh);
      linePickables.push(leftMesh, rightMesh);
      group.add(leftMesh, rightMesh);
      ribbonCurves.push({ curve: leftCurve, segments: segs, baseRadius: radius - 0.1 }, { curve: rightCurve, segments: segs, baseRadius: radius - 0.1 }); // s25:S

      // Recreate trains on new curves (density scales with track length)
      if (lineId === 'dlr' && centerPts._trains) {
        prepareTrainCurve(leftCurve);prepareTrainCurve(rightCurve);
        for (const train of centerPts._trains) {
          const ud=train.userData;ud.curve=ud.dir>0?leftCurve:rightCurve;
          ud.curveLengthM=ud.curve.getLength();ud.stationUs=stationUs;
          train.position.copy(ud.curve.getPointAt(ud.t));
        }
      } else {
        const branchTrains = createTrains({ system: trainSystem, leftCurve, rightCurve, stationUs, lineId, colour, group });
        if (lineId === 'dlr') centerPts._trains = branchTrains;
        sim.trains.push(...branchTrains);
      }
      snappedTubes++;
      yield;
    }

    // Rebuild crown ribbons on the snapped curves (same helper as the
    // initial build in addLineFromStopPoints — keep the two sites in lockstep).
    yield* attachCrownRibbonsSteps(lineId, colour, group, ribbonCurves);

    lineMeshesById.set(lineId, newMeshes);
    lineCenterPoints.set(lineId, mergedCenterPts);
    yield;
  }

  // 4c. Update station markers (terrain-relative depth + surfaceY for labels)
  for (const [lineId, layers] of lineShaftLayers) {
    if (onlyLine && lineId !== onlyLine) continue;
    if (!layers.stationsLayer?.stations) continue;
    const stations = layers.stationsLayer.stations;

    for (const st of stations) {
      if (lineId === 'dlr') {
        const point=dlrProfile.station({id:st.id,nodeIndex:st.dlrProfile.nodeIndex,structureScale:getBuildingHeightScale()});
        st.pos.copy(point);st.depthM=point._depthM;st.dlrProfile=point._dlrProfile;
        st.surfaceY=getStructuralSurfaceY(st.pos);
        continue;
      }
      if (st.depthM == null) continue;
      const surfaceY = getStructuralSurfaceY({ x: st.pos.x, z: st.pos.z });
      if (surfaceY !== null) {
        st.pos.y = surfaceY - st.depthM * sim.verticalScale;
        st.surfaceY = surfaceY;
      }
    }

    // Rebuild InstancedMesh matrices with updated positions
    const mesh = layers.stationsLayer.mesh;
    if (mesh) {
      const dummy = new THREE.Object3D();
      for (let i = 0; i < stations.length; i++) {
        dummy.position.copy(stations[i].pos);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    snappedStations += stations.length;
    yield;
  }

  // 4d. Update unified shaft platformY from updated centerPts
  if (unifiedShaftLayer) {
    unifiedShaftLayer.updatePlatformYPositions(lineCenterPoints);
  }

  dbg(`snapAllTubesToTerrain: ${snappedTubes} tube branches, ${snappedStations} stations repositioned to terrain-relative depth`);
}

// ---------- M25 world boundary ----------
let m25Road = null;
const m25DataPromise = loadM25Data();
m25DataPromise.then(data => {
  if (data?.points?.length) initM25Boundary(data.supportPoints || data.points);
  // ── s21:L ──
  if (data?.points?.length) { s21M25 = data; s21TryStartGeologyWork(); } else s21GeologyResolve(null);
  // ── /s21:L ──
});

// ---------- Surface features (tiled progressive loading) ----------
let surfaceGeometryGroup = null;  // Parent group for per-tile building InstancedMeshes
let surfaceTextureMaterial = null; // Terrain material ref for texture toggle
let surfaceTexState = null;       // { texture, pixels, size, bbox } from createSurfaceTexture
let surfaceDataLoaded = false;

// Baked-buildings state. bakedMeshes is retained across a toggle back to
// 'live' so returning to 'baked' is a re-attach rather than a rebuild — an A/B
// comparison has to happen inside ONE browser session (camera state and
// OrbitControls settling both drift between reloads), so the swap must be cheap
// in both directions.
let bakedPayload = null;
// ── s21:L ──
// The payload's download, decompression, checks and parse start at boot (its bytes are already on the
// way from index.html), not at the end of the long build chain. activateBakedBuildings consumes it.
let s21BakedPayloadPromise = null;
function s21StartBakedPayload() {
  s21BakedPayloadPromise ||= fetchBakedBuildings(undefined, { airportFingerprint: airportFingerprintPromise });
  s21BakedPayloadPromise.catch(() => {}); // activateBakedBuildings reports a failure, once
  return s21BakedPayloadPromise;
}
if (buildingsPath === 'baked') s21StartBakedPayload();
// ── /s21:L ──
let bakedBuilder = null;
let bakedMeshes = [];
let bakedLoadMs = 0;
let landmarkDataPromise = null;


// Per-frame slice spent turning payload records into instance matrices. Six
// milliseconds leaves room inside a 16.7ms budget on a machine already drawing
// the city; the whole 1.2M-building set completes in a fraction of a second of
// wall clock and then never runs again.
const BAKED_BUILD_BUDGET_MS = 6;

// Rolling per-arrival cost log, DEV only (see onTileLoaded). Bounded so a long
// session cannot grow it without limit.
const arrivalCosts = [];
function recordArrivalCost(rasteriseMs, buildingsMs) {
  arrivalCosts.push({ rasteriseMs, buildingsMs, at: performance.now() });
  if (arrivalCosts.length > 2000) arrivalCosts.shift();
}

/**
 * Load (once) and build the baked payload into the surface group.
 *
 * Failure is non-fatal by design: it warns, reverts to the live path and lets
 * the loader repopulate. A payload missing from a deploy must degrade to a
 * slower city, never a blank one.
 */
async function activateBakedBuildings() {
  if (!surfaceGeometryGroup) return;

  // Already built — a toggle back is a re-attach, not a rebuild.
  if (bakedMeshes.length) {
    for (const m of bakedMeshes) surfaceGeometryGroup.add(m);
    if (landmarkGroup) surfaceGeometryGroup.add(landmarkGroup);
    dbg(`Baked buildings: re-attached ${bakedMeshes.length} tile meshes`);
    return;
  }

  try {
    const t0 = performance.now();
    landmarkDataPromise ||= fetchLandmarkFootprints().catch(err => { landmarkDataPromise = null; throw err; });
    const [payload, footprints] = await Promise.all([
      bakedPayload || s21StartBakedPayload(), landmarkDataPromise, // s21:L
      stationBuildingsPromise, // s02:B: the station data must be ready before the first baked tile builds
    ]);
    // ── s21:L ── as before: if the airport models could not be built, a payload that carries their
    // suppression cannot be used (the footprints would be missing), so the live path takes over.
    if (airportInitError && payload.airportSuppression) throw new Error('baked airport replacements unavailable or incompatible');
    // ── /s21:L ──
    bakedPayload = payload;
    bakedLoadMs = Math.round(performance.now() - t0);

    // The path may have been switched back while the fetch was in flight.
    if (buildingsPath !== 'baked') return;
    // A second toggle may have awaited the same fetch. The first activation
    // owns the incremental builder; never create a second set of tile meshes.
    if (bakedBuilder) {
      for (const mesh of bakedMeshes) surfaceGeometryGroup.add(mesh);
      if (landmarkGroup) surfaceGeometryGroup.add(landmarkGroup);
      return;
    }

    if (!landmarkGroup) landmarkGroup = createLandmarkModels(footprints, {
      getSurfaceY: getStructuralSurfaceY,
      VE: VERTICAL_EXAGGERATION,
      heightScale: getBuildingHeightScale(),
    });
    surfaceGeometryGroup.add(landmarkGroup);

    bakedBuilder = createBakedBuildingBuilder(bakedPayload, {
      VE: VERTICAL_EXAGGERATION,
      material: getBuildingMaterial(),
      releasePayload: true, // s26:B: matrices own the geometry after upload; release the decode buffer
      suppressBuilding: withStationHides(withOffMapSuppression(!airportInitError && !bakedPayload.airportSuppression ? isAirportBuilding : null), 'baked'), // sprint:B s02:B s21:L
      ...(openingHooks.buildOrder || {}), // s21:L (hook 1 for lane V): { order } or { origin }; null keeps index order
      onMesh: (mesh) => {
        bakedMeshes.push(mesh);
        // A switch during the incremental build must not mix both cities.
        if (buildingsPath === 'baked') surfaceGeometryGroup.add(mesh);
      },
    });
    dbg(`Baked buildings: ${(bakedPayload.bytes / 1048576).toFixed(2)}MB, ${bakedPayload.buildings.toLocaleString()} buildings across ${bakedPayload.tiles.length} tiles, fetched+parsed in ${bakedLoadMs}ms`);
  } catch (err) {
    console.warn(`Baked buildings unavailable (${err.message}) — falling back to the live tile path`);
    s21BakedPayloadPromise = null; // s21:L: a later try fetches again, as before
    buildingsPath = 'live';
    bakedBuilder = null;
    resetLoadedTiles();
    // The toggle already painted itself 'on' before the fetch resolved. Without
    // this it keeps claiming a path that is not running.
    renderBuildingsToggle();
  }
}

/** Detach the baked meshes without discarding them. */
function deactivateBakedBuildings() {
  for (const m of bakedMeshes) surfaceGeometryGroup?.remove(m);
  if (landmarkGroup) surfaceGeometryGroup?.remove(landmarkGroup);
}

/** Remove every live per-tile building mesh from the surface group. */
function clearLiveBuildingMeshes() {
  if (!surfaceGeometryGroup) return 0;
  const live = surfaceGeometryGroup.children.filter(c => c.name?.startsWith('buildings-'));
  for (const m of live) {
    surfaceGeometryGroup.remove(m);
    disposeTileGeometry(m);
  }
  return live.length;
}

/**
 * Switch the buildings render path at runtime.
 *
 * A reload would be simpler, but the comparison this exists to serve has to
 * happen in one session: OrbitControls.update() runs even with controls
 * disabled, so two visits to the same camera coordinates settle differently and
 * matched captures taken across a reload are not matched.
 *
 * @param {'live'|'baked'} next
 */
function setBuildingsPath(next) {
  if (next !== 'live' && next !== 'baked') return;
  if (next === buildingsPath) return;
  buildingsPath = next;
  prefs.buildingsPath = next;
  prefs.buildingsPathRev = BUILDINGS_PATH_REV; // s02:F: a choice made after the release persists (src/buildings-path.js)
  savePrefs(prefs);
  // s02:F: baked is the default path, so it carries no parameter; live is named.
  if (next === 'baked') deleteUrlParam('buildings'); else setUrlParam('buildings', next);

  if (next === 'baked') {
    const cleared = clearLiveBuildingMeshes();
    dbg(`Buildings path -> baked (cleared ${cleared} live tile meshes)`);
    activateBakedBuildings();
  } else {
    deactivateBakedBuildings();
    // Loaded tiles hold no building meshes while baked was active, so they have
    // to re-fire onTileLoaded. Returning them to 'idle' sends them back through
    // the ordinary arrival path rather than inventing a second one.
    const reset = resetLoadedTiles();
    dbg(`Buildings path -> live (${reset} tiles queued for reload)`);
  }
}

// Module-scoped function assigned inside buildNetworkMvp (needs cross-block access)
let applySoloSelection = () => {};

// ---------- Tideway + Lee Tunnel (Super Sewer system) ----------
let tidewayMesh = null;
let tidewayPlatforms = null;
addSurfaceLabelOccluder(createTidewayLabelCover({getGroup:()=>tidewayPlatforms,
  getFrame:()=>renderer.info.render.frame,distortNdc:(x,y)=>lensSystem.distortNdc(x,y)}));
lateLayers.define('tidewayPlatforms', {
  deps: () => !!terrain,
  steps: () => createTidewayPlatformsSteps({ llToXZ, floorAt: (x,z) => getTerrainMeshSurfaceY({x,z}), VE: VERTICAL_EXAGGERATION }),
  objects: g => [g],
  attach: g => { tidewayPlatforms = g; scene.add(g); },
});
loadTidewayData().then(tidewayData => {
  if (tidewayData) {
    tidewayMesh = createTidewaySystem(tidewayData, llToXZ, sim.verticalScale);
    if (tidewayMesh) {
      scene.add(tidewayMesh);
      addTidewayToLegend();
      if (terrain) snapTidewayShaftsToTerrain(getStructuralSurfaceY);
      dbg('Tideway + Lee Tunnel system added to scene');
    }
  }
});

// ---------- Crossrail/Elizabeth Line (deep rail infrastructure) ----------
let crossrailMesh = null;
loadCrossrailData().then(crossrailData => {
  if (crossrailData) {
    crossrailMesh = createCrossrailTunnel(crossrailData, llToXZ, sim.verticalScale);
    if (crossrailMesh) {
      scene.add(crossrailMesh);
      addCrossrailToLegend();
      dbg('Crossrail added to scene');
    }
  }
});

// ---------- Geological Strata (London Clay & Chalk bedrock) ----------
// Created inside the M25 promise (see terrain .then chain) so the chalk floor
// can be rim-flattened against the M25 ring and clipped by the same mask as
// the terrain. Declared here at module scope; assigned once M25 data resolves.
let geologyGroup = null;
let geologyExteriorGroup = null;

// ---------- Reservoirs (surface water polygons) ----------
// Data fetch starts immediately; creation deferred until terrain is ready (see terrain .then() chain)
let reservoirsMesh = null;
const reservoirDataPromise = loadReservoirData();

// ---------- Canals (surface water ribbons) ----------
// Data fetch starts immediately; creation deferred until terrain is ready (see terrain .then() chain)
let canalsMesh = null;
const canalDataPromise = loadCanalData();

// ---------- Sewer Tunnels (underground infrastructure) ----------
let sewersMesh = null;
loadSewerData().then(data => {
  if (data) {
    sewersMesh = createSewerTunnels(data, llToXZ, sim.verticalScale);
    if (sewersMesh) {
      scene.add(sewersMesh);
      addSewersToLegend();
      dbg('Sewer tunnels added to scene');
    }
  }
});

// ---------- Tube lines (real TfL route sequences) ----------
// Brand-ish colours (can refine later)
const LINE_COLOURS = {
  bakerloo: 0xb36305,
  central: 0xdc241f,
  circle: 0xffd300,
  district: 0x00782a,
  'hammersmith-city': 0xf3a9bb,
  jubilee: 0x868f98,
  metropolitan: 0x9b0056,
  northern: 0x000000,
  piccadilly: 0x0019a8,
  victoria: 0x0098d4,
  'waterloo-city': 0x93ceba,
  // TfL canonical DLR teal. Added 10Jul26f (Item A) — DLR previously fell
  // through to the 0xffffff white fallback, so this also re-tints the DLR
  // tunnels themselves (deliberate, flagged).
  dlr: 0x00a4a7,
};

// Persisted line visibility (defaults to all-on)
// Line visibility now managed by solo dropdown (no per-line persistence needed)

// Track line groups so we can toggle visibility.
const lineGroups = new Map();
// Store approximate centerline points per line (for camera focus helpers).
const lineCenterPoints = new Map();
// Per-branch centerPts with _depthM stashed on each Vector3 (for terrain snap).
const lineBranchCenterPts = new Map(); // lineId -> [[branchPts], ...]
// Line colour cache (hex) for tube rebuild after terrain snap.
const lineColoursById = new Map();     // lineId -> hex colour
// ── s30:P ──
// TfL's ordered routes per line (the source of "towards X" on the Pedestrian
// platform chooser, D-041). The route loader used to keep only the stop
// sequences and discard these. lineId -> { lineName, orderedLineRoutes, names }
const s30pTubeRoutes = new Map();
// ── /s30:P ──
// Pickable meshes for raycast selection (click-to-focus).
const linePickables = [];
// Track meshes by lineId for hover highlight.
const lineMeshesById = new Map();
// Crown ribbon meshes by lineId (colour ribbon + optional casing). SEPARATE
// from lineMeshesById on purpose: setHoverHighlight hard-resets every mesh in
// that map with glass-material values (opacity 0.42 / thickness 0.6) that
// would stomp the opaque ribbon material.
const lineRibbonsById = new Map();


function setLineVisible(lineId, visible) {
  const g = lineGroups.get(lineId);
  // ── s30:R ── the line's open-air railway and surface markers follow it
  surfaceRail?.setLineVisible(lineId, visible);
  // ── /s30:R ──
  if (!g) return;
  g.visible = visible;
}

function normalizeLineId(id) {
  return String(id || '').trim().toLowerCase().replace(/\s+/g, '-');
}

function brightenIfTooDark(hex, { minLuma = 0.08, floor = 0x2a2a2a } = {}) {
  const c = new THREE.Color(hex);
  // Relative luminance-ish (linear RGB); good enough for UI visibility decisions.
  const luma = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  if (luma >= minLuma) return { base: hex, emissive: hex };
  // For very dark colours (e.g. Northern line black), keep base colour but
  // lift emissive so the geometry remains readable.
  return { base: hex, emissive: floor };
}

// D-021 (05Sep26s, Jordan's call: "sharp is fine, makes no visible difference").
// Tube glass without `transmission`. This completes the 10Jul26f transparency
// pass, which dropped transmission from shafts.js and tideway.js on taste
// grounds but never touched the tube lines. What is behind the glass now shows
// through sharp instead of refracted and blurred — visible only underground and
// close up. The cost it removes is not cosmetic: a transmissive material makes
// three.js run a full second scene render into its own MSAA HalfFloat target
// with a mip chain, 1,228 extra draw calls here. Measured +33% overview /
// +32% street / +27% underground (M5, dpr 2).
//
// Unlike the shafts, opacity is NOT compensated upward (they went 0.27 -> 0.33).
// Jordan assessed the uncompensated A/B and passed it; if the tubes ever read
// thin, ~0.50 is the equivalent bump. thickness / ior / attenuation* are gone
// because they are inert without transmission, not because the look changed.
function frostedTubeMaterial(hex) {
  const { base, emissive } = brightenIfTooDark(hex);
  return patchTrueProportionMaterial(new THREE.MeshPhysicalMaterial({ // s25:S round bore at every Master
    color: base,
    transparent: true,
    opacity: 0.42,
    roughness: 0.45,
    metalness: 0.0,
    transmission: 0,
    clearcoat: 0.22,
    clearcoatRoughness: 0.6,
    emissive: new THREE.Color(emissive),
    emissiveIntensity: 0.0,
    fog: true,
    depthWrite: true,
  }), { mode: 'axis' });
}

// Geo projection: lon/lat -> x/z in *metres* (local tangent plane-ish), centred on London.
// This makes scene units ≈ metres, so train speeds and station spacing can feel real.
// Shared OSGB36/BNG definition and exact origin live in coordinates.js.

function llToXZ(lat, lon) {
  const [e, n] = proj4('EPSG:4326', 'EPSG:27700', [lon, lat]);
  const x = (e - BNG_REF_E) * sim.horizontalScale;
  const z = -(n - BNG_REF_N) * sim.horizontalScale;
  return { x, z };
}

let miniMap = null;
try {
  // D-058 item 9: on a phone the map starts open and stays open until the viewer closes it.
  miniMap = createMiniMap({ camera, projectStation: llToXZ, onFocus: () => fpsControls.keys.clear(), autoCollapse: !TOUCH_UI });
} catch (error) {
  console.warn(`Tube orientation map unavailable: ${error.message}`);
}
try {
  dlrProfile = createDlrProfile({ project: llToXZ, sampleSurfaceY: getStructuralSurfaceY, verticalExaggeration: VERTICAL_EXAGGERATION });
} catch (error) {
  console.warn(`DLR elevation profile unavailable: ${error.message}`);
}

// Shared station registry: all lines use same X/Z for stations with same NaPTAN ID
// This ensures interchanges show vertical stacks, not offset tubes
const sharedStationPositions = new Map(); // naptanId -> { x, z, lat, lon }
const stationLineCount = new Map(); // naptanId -> number of tube lines serving this station

function registerStationPosition(naptanId, lat, lon) {
  if (!naptanId) return;
  const key = String(naptanId).trim();
  if (sharedStationPositions.has(key)) {
    // Already registered — return canonical position
    return sharedStationPositions.get(key);
  }
  const { x, z } = llToXZ(lat, lon);
  sharedStationPositions.set(key, { x, z, lat, lon });
  return { x, z, lat, lon };
}

function getStationPosition(naptanId) {
  if (!naptanId) return null;
  return sharedStationPositions.get(String(naptanId).trim());
}

function rebuildFromSimScales() {
  // MVP: easiest way to apply hx/vz changes is a hard reload.
  // (We currently bake scales into geometry.)
  // Later: refactor to allow dynamic rescaling without re-fetching.
  const url = new URL(location.href);
  url.searchParams.set('t', String(sim.timeScale));
  url.searchParams.set('hx', String(sim.horizontalScale));

  // Avoid a full navigation to preserve devtools state; still reloads the page.
  history.replaceState(null, '', url.toString());
  location.reload();
}

function buildOffsetCurvesFromCenterline(centerPts, halfSpacing = 1.0) {
  // Create two offset polylines (left/right) in XZ plane.
  // For each point, estimate tangent and take a perpendicular in XZ.
  const left = [];
  const right = [];

  for (let i = 0; i < centerPts.length; i++) {
    const p = centerPts[i];
    const pPrev = centerPts[Math.max(0, i - 1)];
    const pNext = centerPts[Math.min(centerPts.length - 1, i + 1)];

    const tangent = new THREE.Vector3().subVectors(pNext, pPrev);
    tangent.y = 0;
    tangent.normalize();

    // perpendicular in XZ: (x,z) -> (-z,x)
    const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();

    left.push(new THREE.Vector3().copy(p).addScaledVector(normal, halfSpacing));
    right.push(new THREE.Vector3().copy(p).addScaledVector(normal, -halfSpacing));
  }

  return {
    leftCurve: new THREE.CatmullRomCurve3(left),
    rightCurve: new THREE.CatmullRomCurve3(right),
  };
}

function stationUsFromPolyline(centerPts) {
  // Convert station polyline vertices into approximate curve parameters u in [0,1]
  // by using cumulative distances along the polyline.
  let total = 0;
  const cum = [0];
  for (let i = 1; i < centerPts.length; i++) {
    total += centerPts[i].distanceTo(centerPts[i - 1]);
    cum.push(total);
  }
  if (total <= 0) return centerPts.map(() => 0);
  const indices = centerPts._stationIndices || cum.map((_,i)=>i);
  return indices.map(i => cum[i] / total);
}

function lineSegmentCount(lineId,points) {
  if(lineId!=='dlr')return Math.max(80,points.length*10);
  let length=0;for(let i=1;i<points.length;i++)length+=points[i].distanceTo(points[i-1]);
  return Math.max(80,Math.ceil(length/25));
}

function dlrLocationLabel(profile) {
  if(!profile)return 'DLR';
  const names={elevated:'Elevated railway',embankment:'Railway embankment',surface:'Surface railway',tunnel:'Underground railway',cutting:'Railway cutting',portal:'Tunnel portal'};
  const name=names[profile.classification]||'DLR';
  if(profile.classification==='portal')return name;
  const height=dlrHeightLabel(profile); // s30:R: true metres; a deck reads as its deck (LiDAR or estimate), and says where it is drawn otherwise
  return height?`${name} · ${height}`:name;
}

function syncHeightExplanation() {
  const element=document.getElementById('heightExplanation');
  // ── s25:S ──
  if(element)element.textContent=`Master stretches the landscape ${masterHeight.value.toFixed(1)}× (terrain, river bed, geology and depths). Buildings and every structure stay at their true proportions.`;
  // ── /s25:S ──
}

// Extract inbound branch sequences from TfL route data, deduplicating stops.
// Returns { branches: [[sp, ...], ...], allStops: [sp, ...] }
function extractBranches(sequences) {
  const inbound = sequences.filter(s => s.direction === 'inbound');
  if (inbound.length === 0) {
    // Fallback: if no inbound, use all sequences
    const all = sequences.filter(s => s.stopPoint?.length > 0);
    if (all.length === 0) return { branches: [], allStops: [] };
    // Just pick longest as single branch
    const longest = all.reduce((best, cur) =>
      (cur.stopPoint.length > (best?.stopPoint?.length || 0)) ? cur : best, null);
    const sps = longest?.stopPoint || [];
    return { branches: [sps], allStops: sps };
  }

  const branches = inbound
    .map(s => s.stopPoint || [])
    .filter(arr => arr.length >= 2);

  // Deduplicate all stops by ID, preserving first occurrence
  const seen = new Set();
  const allStops = [];
  for (const branch of branches) {
    for (const sp of branch) {
      if (!seen.has(sp.id)) {
        seen.add(sp.id);
        allStops.push(sp);
      }
    }
  }

  return { branches, allStops };
}

// Crown ribbons (Item A): one merged colour-ribbon mesh per line (+ one
// casing mesh for CASING_LINES), built over the SAME offset curves as the
// tunnels — one ribbon per tunnel crown, left AND right (both carry trains).
// Shared by addLineFromStopPoints AND the snapAllTubesToTerrain 4b rebuild so
// the two sites cannot drift. Ribbons are pickable (Tier-2/3 hover from
// above) and live in lineRibbonsById, NOT lineMeshesById (hover-stomp trap).
function attachCrownRibbons(...args) {
  const steps=attachCrownRibbonsSteps(...args);let step=steps.next();
  while(!step.done)step=steps.next();return step.value;
}
function* attachCrownRibbonsSteps(lineId, colour, group, ribbonCurves) {
  const ribbons = yield* buildCrownRibbonsSteps({
    lineId,
    colour,
    curves: ribbonCurves,
    userData: { lineId, type: 'tube-line' },
  });
  for (const rm of ribbons) {
    group.add(rm);
    linePickables.push(rm);
  }
  lineRibbonsById.set(lineId, ribbons);
  return ribbons;
}

function addLineFromStopPoints(lineId, colour, stopPoints, depthAnchors, sim, { branches = null, deferGeometry = false } = {}) {
  // If branches provided, build one tube per branch. Otherwise treat stopPoints as single branch.
  const branchArrays = branches && branches.length > 0 ? branches : [stopPoints];

  const group = new THREE.Group();
  group.name = `line:${lineId}`;
  lineGroups.set(lineId, group);
  scene.add(group);

  const allCenterPts = []; // merged for camera focus
  const allBranchCenterPts = []; // per-branch (for terrain snap rebuild)
  const allMeshes = [];
  const allTrains = [];
  const ribbonCurves = []; // per-tunnel-crown curves for the merged ribbon build

  for (const branchStops of branchArrays) {
    const validStopPoints = branchStops.filter(sp => Number.isFinite(sp.lat) && Number.isFinite(sp.lon));
    if (validStopPoints.length < 2) continue;

    const interpolateDepth = buildDepthInterpolator(validStopPoints, depthAnchors);
    let centerPts = [];

    if (lineId === 'dlr') {
      const branch=dlrProfile.buildBranch({points:validStopPoints,structureScale:getBuildingHeightScale()});
      centerPts=branch.points;centerPts._stationIndices=branch.stationIndices;
      dlrStationPoints.push(...branch.stationPoints);
    } else {

    for (const sp of validStopPoints) {
      registerStationPosition(sp.id, sp.lat, sp.lon);
      const pos = getStationPosition(sp.id);
      let depthM = interpolateDepth(sp.id);
      if (depthM === null) {
        depthM = depthForStation({ naptanId: sp.id, lineId, anchors: depthAnchors });
      }
      const y = -depthM * sim.verticalScale;
      const pt = new THREE.Vector3(pos.x, y, pos.z);
      pt._depthM = depthM; // stash for terrain-relative repositioning
      centerPts.push(pt);
    }
    }

    allCenterPts.push(...centerPts);
    allBranchCenterPts.push(centerPts);
    if(deferGeometry)continue;

    const stationUs = stationUsFromPolyline(centerPts).sort((a, b) => a - b);
    const { leftCurve, rightCurve } = buildOffsetCurvesFromCenterline(centerPts, twinTunnelsEnabled ? tunnelOffsetM : 0);

    const segs = lineSegmentCount(lineId, centerPts);
    const radius = boreRadiusM(lineId); // s25:S true bore, drawn round at every Master

    const leftMesh = new THREE.Mesh(tubeAxisAttribute(new THREE.TubeGeometry(leftCurve, segs, radius, 10, false)), frostedTubeMaterial(colour)); // s25:S
    const rightMesh = new THREE.Mesh(tubeAxisAttribute(new THREE.TubeGeometry(rightCurve, segs, radius, 10, false)), frostedTubeMaterial(colour)); // s25:S
    leftMesh.userData.lineId = lineId;
    rightMesh.userData.lineId = lineId;
    leftMesh.userData.type = 'tube-line';
    rightMesh.userData.type = 'tube-line';
    leftMesh.renderOrder = RENDER_ORDER.INFRA_TUNNEL;
    rightMesh.renderOrder = RENDER_ORDER.INFRA_TUNNEL;

    allMeshes.push(leftMesh, rightMesh);
    linePickables.push(leftMesh, rightMesh);
    group.add(leftMesh, rightMesh);
    ribbonCurves.push({ curve: leftCurve, segments: segs, baseRadius: radius - 0.1 }, { curve: rightCurve, segments: segs, baseRadius: radius - 0.1 }); // s25:S

    // Trains per branch (density scales with track length)
    const branchTrains = createTrains({ system: trainSystem, leftCurve, rightCurve, stationUs, lineId, colour, group });
    if (lineId === 'dlr') centerPts._trains = branchTrains;
    sim.trains.push(...branchTrains);
    allTrains.push(...branchTrains);
  }

  // Crown ribbons: merged per line, added to the line group so the solo-line
  // dropdown filters them for free.
  attachCrownRibbons(lineId, colour, group, ribbonCurves);

  // Keep merged center points for camera focus
  lineCenterPoints.set(lineId, allCenterPts);
  // Per-branch data for terrain snap rebuild
  lineBranchCenterPts.set(lineId, allBranchCenterPts);
  lineColoursById.set(lineId, colour);

  // Track all meshes for hover highlight
  lineMeshesById.set(lineId, allMeshes);

  if (allMeshes.length === 0) return null;
  return { group, meshes: allMeshes, trains: allTrains };
}

// (trains are kept in sim.trains)

// Victoria station markers/labels (legacy - now per-line tracking below)
let victoriaStationsLayer = null;
// prefs keys migrated from victoria*Visible -> generic *Visible (04Jul26 sweep);
// fall back to the old key so existing localStorage prefs still apply.
let stationsVisible = prefs.stationsVisible ?? prefs.victoriaStationsVisible ?? true;
let labelsVisible = prefs.labelsVisible ?? prefs.victoriaLabelsVisible ?? true;

// Victoria station shafts visibility (legacy - now per-line tracking below)
let shaftsVisible = prefs.shaftsVisible ?? prefs.victoriaShaftsVisible ?? true;

// Per-line station layer tracking (supports all 11 Underground lines + DLR)
let tubeStationsReady = false;
function refreshOvergroundStationMarkers(){
  if(!overgroundGroup?.userData.stationsAttached)return;
  const dummy=new THREE.Object3D();
  for(const {id,stations} of overgroundGroup.userData.stationSets){
    const mesh=lineShaftLayers.get(id)?.stationsLayer?.mesh;if(!mesh)continue;
    stations.forEach((st,i)=>{dummy.position.copy(st.pos);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);});
    mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
  }
}
function initialiseOvergroundStations() {
  if (!tubeStationsReady || !overgroundGroup || overgroundGroup.userData.stationsAttached) return;
  const servedBy=new Map();
  for(const {stationsLayer} of lineShaftLayers.values())for(const station of stationsLayer.stations) {
    const name=cleanStationName(station.name);servedBy.set(name,Math.max(servedBy.get(name)||0,station.lineCount||1));
  }
  for(const {stations} of overgroundGroup.userData.stationSets)for(const station of stations) {
    const name=cleanStationName(station.name);servedBy.set(name,(servedBy.get(name)||0)+1);
  }
  for (const {id,colour,stations} of overgroundGroup.userData.stationSets) {
    for(const station of stations)station.lineCount=servedBy.get(cleanStationName(station.name))||1;
    const stationsLayer=createStationMarkers({scene,stations,colour,size:6,labels:true,surfaceOnly:true,draw:false}); // s02:B: no sphere
    stationsLayer.mesh.visible=stationsVisible;
    stationsLayer.setLabelsVisible(labelsVisible);
    lineShaftLayers.set(id,{stationsLayer});
  }
  overgroundGroup.userData.stationsAttached=true;
}
const lineShaftLayers = new Map(); // lineId -> { stationsLayer }
let unifiedShaftLayer = null; // single frosted-glass shaft layer for all stations
const lineStationsVisible = new Map(); // lineId -> boolean
const lineLabelsVisible = new Map(); // lineId -> boolean
const lineShaftsVisible = new Map(); // lineId -> boolean

// Simple camera focus helpers (MVP)
function focusCameraOnStations({ stations, controls, camera, pad = 1.35 } = {}) {
  if (!stations || stations.length === 0) return;

  const box = new THREE.Box3();
  for (const st of stations) box.expandByPoint(st.pos);

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Frame the box: distance derived from vertical fov.
  // Ignore Y when framing; depth exaggeration can make Y huge and force the camera absurdly far.
  const maxDim = Math.max(size.x, size.z);
  const fov = camera.fov * Math.PI / 180;
  const dist = (maxDim * pad) / Math.max(1e-6, 2 * Math.tan(fov / 2));

  controls.target.copy(center);

  // Put camera at a pleasing oblique angle.
  // Keep a minimum zoom so we don't fly out so far that translucency/fog makes everything vanish.
  const distClamped = THREE.MathUtils.clamp(dist, 250, 6000);

  const dir = new THREE.Vector3(1, 0.6, 1).normalize();
  camera.position.copy(center).addScaledVector(dir, distClamped);

  controls.update();
}

async function buildNetworkMvp() {
  // Track loading start time for minimum display duration
  window.loadingStartTime = Date.now();
  let usedCacheFallback = false;
  const deferredLines=[];
  try {
    setNetStatus({ kind: 'warn', text: 'Loading TfL tube lines…' });
    const depthAnchors = await loadStationDepthAnchors();

    // Render all TfL tube lines we know about.
    // If the bundled cache index exists, use it as the source of truth (keeps demo working offline
    // and avoids hard-coding line ids in two places).
    const bundledIndex = await fetchBundledRouteSequenceIndex();

    // Decide which line ids to render.
    // Priority:
    // 1) bundled cache index (best for offline demos)
    // 2) live discovery from TfL (/Line/Mode/tube)
    // 3) hard-coded fallback list
    let wanted;
    if (bundledIndex?.lines) {
      wanted = Object.keys(bundledIndex.lines);
    } else {
      try {
        const tubeLines = await fetchTubeLines({ ttlMs: 24 * 60 * 60 * 1000, useCache: true });
        wanted = (Array.isArray(tubeLines) ? tubeLines : [])
          .map(l => normalizeLineId(l?.id))
          .filter(Boolean);
      } catch {
        wanted = null;
      }

      if (!wanted || wanted.length === 0) {
        wanted = [
          'bakerloo','central','circle','district','hammersmith-city',
          'jubilee','metropolitan','northern','piccadilly','victoria','waterloo-city'
        ];
      }
    }

    // Keep a stable order for UI.
    wanted = Array.from(new Set(wanted)).sort();

    // Build solo-line dropdown (replaces per-line checkboxes)
    {
      const soloSelect = document.getElementById('soloLine');
      if (soloSelect) {
        for (const id of wanted) {
          const opt = document.createElement('option');
          opt.value = id;
          opt.textContent = id.replace(/-/g, ' ');
          soloSelect.appendChild(opt);
        }
        // Add infrastructure layers as additional options
        soloSelect.appendChild(Object.assign(document.createElement('option'), { disabled: true, textContent: '───────────' }));
        soloSelect.appendChild(Object.assign(document.createElement('option'), { value: 'crossrail', textContent: 'Crossrail' }));
        soloSelect.appendChild(Object.assign(document.createElement('option'), { value: 'tideway', textContent: 'Tideway + Lee Tunnel' }));
        soloSelect.appendChild(Object.assign(document.createElement('option'), { value: 'geology', textContent: 'Geology' }));
        soloSelect.appendChild(Object.assign(document.createElement('option'), { value: 'reservoirs', textContent: 'Reservoirs' }));
        soloSelect.appendChild(Object.assign(document.createElement('option'), { value: 'canals', textContent: 'Canals' }));
        soloSelect.appendChild(Object.assign(document.createElement('option'), { value: 'sewers', textContent: 'Sewers' }));
        soloSelect.appendChild(Object.assign(document.createElement('option'), { disabled: true, textContent: '───────────' }));
        soloSelect.appendChild(Object.assign(document.createElement('option'), { value: 'surface-hybrid', textContent: 'Surface (Hybrid)' }));
        soloSelect.appendChild(Object.assign(document.createElement('option'), { value: 'surface-texture', textContent: 'Surface (Texture)' }));
        soloSelect.appendChild(Object.assign(document.createElement('option'), { value: 'surface-geometry', textContent: 'Surface (Geometry)' }));

        // Restore from URL or prefs
        const focusParam = normalizeLineId(getUrlStringParam('focus'));
        if (focusParam && focusParam !== 'all') soloSelect.value = focusParam;

        soloSelect.addEventListener('change', () => {
          const val = soloSelect.value;
          applySoloSelection(val);
          if (val === 'all') deleteUrlParam('focus');
          else setUrlParam('focus', val);
          updateSimUi();
        });
      }
    }

    // Assign module-scoped applySoloSelection (needs cross-block access from keyboard/click handlers)
    applySoloSelection = function(val) {
      s21SoloValue = val; // s21:L: a late layer attached after this call honours the selection
      const isInfra = ['crossrail', 'tideway', 'geology', 'reservoirs', 'canals', 'sewers', 'surface-texture', 'surface-geometry', 'surface-hybrid'].includes(val);
      const isSurface = val === 'surface-texture' || val === 'surface-geometry' || val === 'surface-hybrid';

      // Tube lines + their stations: show all or just selected
      for (const id of wanted) {
        const visible = val === 'all' || id === val;
        setLineVisible(id, visible);

        // Toggle per-line station markers and labels
        const layers = lineShaftLayers.get(id);
        if (layers) {
          if (layers.stationsLayer?.mesh) layers.stationsLayer.mesh.visible = visible;
          if (layers.stationsLayer?.setLabelsVisible) layers.stationsLayer.setLabelsVisible(visible);
        }
      }

      // Unified shafts: filter by line or show all
      if (unifiedShaftLayer) {
        if (val === 'all') {
          unifiedShaftLayer.setFilteredLines(null);
        } else if (!isInfra) {
          unifiedShaftLayer.setFilteredLines(new Set([val]));
        }
      }

      // Infrastructure: visible when "all" or when specifically solo'd
      if (tidewayMesh) tidewayMesh.visible = val === 'all' || val === 'tideway';
      if (crossrailMesh) crossrailMesh.visible = val === 'all' || val === 'crossrail';
      if (geologyGroup) geologyGroup.visible = val === 'all' || val === 'geology';
      if (geologyExteriorGroup) geologyExteriorGroup.visible = val === 'all' || val === 'geology';
      if (reservoirsMesh) reservoirsMesh.visible = val === 'all' || val === 'reservoirs';
      if (canalsMesh) canalsMesh.visible = val === 'all' || val === 'canals';
      deepWater?.setSolo(val);
      if (sewersMesh) sewersMesh.visible = val === 'all' || val === 'sewers';

      // Surface features: hybrid (texture + geometry) enabled for "all" mode
      if (surfaceTextureMaterial) {
        setSurfaceTextureEnabled(surfaceTextureMaterial, val === 'all' || val === 'surface-texture' || val === 'surface-hybrid');
      }
      parkUndersideController?.setEnabled(val==='all'||val==='surface-texture'||val==='surface-hybrid');
      if (surfaceGeometryGroup) {
        setSurfaceGeometryVisible(surfaceGeometryGroup, val === 'all' || val === 'surface-geometry' || val === 'surface-hybrid');
      }

      // Focus camera on the selected line / feature
      // Surface modes: don't move camera — features are full-map, visible wherever you are
      if (!isSurface && !isInfra && val !== 'all') {
        const pts = lineCenterPoints.get(val);
        if (pts && pts.length > 0) {
          focusCameraOnStations({ stations: pts.map(pos => ({ pos })), controls, camera, pad: 1.22 });
        }
      }
    };

    const failed = [];
    let loadedCount = 0;
    const totalLines = wanted.length;

    // Loading bar helper
    function updateLoadingProgress(current, total) {
      _s24TubeProgress = total ? current / total : 0; // s24:O (the opening gate owns the bar)
      const fill = document.getElementById('loadingFill');
      if (fill && intro.isBypassed()) {
        const pct = Math.round((current / total) * 100);
        fill.style.width = `${pct}%`;
      }
    }

    for (const id of wanted) {
      setNetStatus({ kind: 'warn', text: `Loading TfL route sequences… (${loadedCount}/${wanted.length})` });
      updateLoadingProgress(loadedCount, totalLines);

      try {
        const colour = LINE_COLOURS[id] ?? 0xffffff;

        // Prefer live fetch, but allow cached fallback for robustness.
        // (fetchRouteSequence internally falls back to cache on network error.)
        let seq;
        try {
          seq = await fetchRouteSequence(id, { ttlMs: 24 * 60 * 60 * 1000, useCache: true, preferCache: false });
        } catch (err) {
          // If we fail here, retry preferring cache explicitly (covers cases where
          // the first throw happened before fallback due to a parse error etc.)
          usedCacheFallback = true;
          seq = await fetchRouteSequence(id, { ttlMs: 7 * 24 * 60 * 60 * 1000, useCache: true, preferCache: true });
        }

        const sequences = seq.stopPointSequences || [];
        const { branches, allStops } = extractBranches(sequences);
        // ── s30:P ── keep the ordered routes (towards X) and every stop's name
        {
          const names = new Map();
          for (const sq of sequences) for (const sp of sq.stopPoint || []) if (sp?.id && !names.has(sp.id)) names.set(sp.id, sp.name);
          s30pTubeRoutes.set(id, { lineName: seq.lineName || id, orderedLineRoutes: seq.orderedLineRoutes || [], names });
        }
        // ── /s30:P ──

        const sps = allStops;

        // Populate stationLineCount from TfL stopPoint.lines (Underground mode only)
        for (const sp of sps) {
          if (!sp.id || stationLineCount.has(sp.id)) continue;
          stationLineCount.set(sp.id, (sp.lines || []).length || 1);
        }

        const ds = debugDepthStats({ lineId: id, stopPoints: sps, anchors: depthAnchors });
        addLineFromStopPoints(id, colour, sps, depthAnchors, sim, { branches, deferGeometry:deferOpeningTubeGeometry });
        if(deferOpeningTubeGeometry)deferredLines.push({id,colour,sps,depthAnchors,branches});
        setLineVisible(id, true);

        // Station markers + labels + shafts for all lines
        const DEEP_LINES_WITH_SHAFTS = new Set(['victoria', 'bakerloo', 'central', 'jubilee', 'northern', 'piccadilly', 'waterloo-city', 'circle', 'district', 'hammersmith-city', 'metropolitan', 'dlr']);
        if (DEEP_LINES_WITH_SHAFTS.has(id)) {
          // Build interpolated depth map from all branches (matches tube centerline)
          const branchArrays = branches && branches.length > 0 ? branches : [sps];
          const interpolatedDepths = new Map();
          for (const branchStops of id==='dlr'?[]:branchArrays) {
            const validBranch = branchStops.filter(sp => Number.isFinite(sp.lat) && Number.isFinite(sp.lon));
            if (validBranch.length < 2) continue;
            const interp = buildDepthInterpolator(validBranch, depthAnchors);
            for (const sp of validBranch) {
              const d = interp(sp.id);
              if (d !== null && !interpolatedDepths.has(sp.id)) {
                interpolatedDepths.set(sp.id, d);
              }
            }
          }

          // Identify terminus stations (first + last of each branch)
          const terminusIds = new Set();
          for (const br of branchArrays) {
            if (br.length >= 2) {
              terminusIds.add(br[0].id);
              terminusIds.add(br[br.length - 1].id);
            }
          }

          const sourceStops=new Map(sps.map(sp=>[sp.id,sp]));
          const stations = id==='dlr' ? [...new Map(dlrStationPoints.map(p=>[`${p.stationId}:${p._dlrProfile.nodeIndex}`,p])).values()].map(p=>({
            id:p.stationId,name:sourceStops.get(p.stationId)?.name || dlrProfile.data.stations[p.stationId].name,
            pos:p.clone(),depthM:p._depthM,dlrProfile:p._dlrProfile,network:'dlr',
            lineCount:stationLineCount.get(p.stationId)||1,isTerminus:terminusIds.has(p.stationId),
          })) : sps
            .filter(sp => Number.isFinite(sp.lat) && Number.isFinite(sp.lon))
            .map(sp => {
              const { x, z } = llToXZ(sp.lat, sp.lon);
              const depthM = interpolatedDepths.get(sp.id) ?? depthForStation({ naptanId: sp.id, lineId: id, anchors: depthAnchors });
              const y = -depthM * sim.verticalScale;
              return {
                id: sp.id,
                name: sp.name,
                pos: new THREE.Vector3(x, y, z),
                depthM,
                lineCount: stationLineCount.get(sp.id) || 1,
                isTerminus: terminusIds.has(sp.id),
              };
            });

          // Dispose old per-line station layer if it exists
          const existing = lineShaftLayers.get(id);
          existing?.stationsLayer?.dispose?.();

          const stationsLayer = createStationMarkers({
            scene,
            stations,
            colour,
            size: 6.0,
            labels: true,
            draw: false, // s02:B: the sphere retires (D-048 item 4); the station building and its label stand instead
          });
          const sv = lineStationsVisible.get(id) ?? stationsVisible;
          const lv = lineLabelsVisible.get(id) ?? labelsVisible;
          stationsLayer.setLabelsVisible(lv);
          stationsLayer.mesh.visible = sv;

          // Register stations in shaft registry for unified shaft creation after loop
          for (const st of stations) {
            registerStationForShafts({
              naptanId: st.id,
              name: st.name,
              x: st.pos.x,
              z: st.pos.z,
              lineId: id,
              depthM: st.depthM,
              needsShaft: st.dlrProfile?.needsShaft,
              tflLineCount: st.lineCount || 1,
            });
          }

          // Store per-line station layer for later access (labels, markers, hover)
          lineShaftLayers.set(id, { stationsLayer });

          // Keep HUD checkboxes in sync
          if (id === 'victoria') {
            const stCb = document.getElementById('victoriaStations');
            if (stCb) stCb.checked = stationsVisible;
            const lbCb = document.getElementById('victoriaLabels');
            if (lbCb) lbCb.checked = labelsVisible;
            const shCb = document.getElementById('victoriaShafts');
            if (shCb) shCb.checked = shaftsVisible;
          }
        }

        loadedCount++;
      } catch (e) {
        console.warn('Failed to build line', id, e);
        failed.push(id);
      }
    }

    // Create unified shaft layer from registry (one frosted glass cylinder per station)
    unifiedShaftLayer = createUnifiedShafts({
      scene,
      registry: getShaftRegistry(),
      getTerrainMeshSurfaceY: terrain ? getStructuralSurfaceY : null,
      verticalScale: sim.verticalScale,
    });
    if (unifiedShaftLayer?.group) {
      unifiedShaftLayer.group.visible = shaftsVisible;
    }
    dbg(`Unified shafts: ${getShaftRegistry().size} stations from shaft registry`);

    if(deferOpeningTubeGeometry)await tubeTerrainReady;
    // If terrain already loaded, snap tubes to terrain-relative depth.
    // (Handles race condition: terrain may load before or after network.)
    // snap is idempotent — safe to call even if terrain callback already ran.
    if (terrain) {
      for (const step of snapAllTubesToTerrainSteps()) await yieldMain();
      snapAllShaftsToTerrain();
      // Tideway and terrain callbacks already snap whichever arrives second.
      // Tube completion changes neither their source sites nor the terrain.
    } else if(deferOpeningTubeGeometry) {
      // Terrain failure keeps the existing flat fallback. No initial mesh was
      // made, so build that fallback now rather than leaving empty groups.
      dlrStationPoints.length=0;
      for(const {id,colour,sps,depthAnchors,branches} of deferredLines) {
        scene.remove(lineGroups.get(id));
        addLineFromStopPoints(id,colour,sps,depthAnchors,sim,{branches});
        await yieldMain();
      }
    }

    tubeStationsReady = true;
    initialiseOvergroundStations();

    // Loading complete: set bar to 100% and hide it
    updateLoadingProgress(totalLines, totalLines);
    // Ensure minimum display time so loading feedback is visible even with fast cache
    const MIN_LOADING_DISPLAY_MS = 1200;
    const elapsed = Date.now() - window.loadingStartTime;
    const remaining = Math.max(0, MIN_LOADING_DISPLAY_MS - elapsed);
    setTimeout(() => {
      const loadingBar = document.getElementById('loadingBar');
      // s24:O: with the opening, the gate fades the bar when the whole
      // readiness set is complete; deep links keep this tube-line bar.
      if (loadingBar && intro.isBypassed()) loadingBar.classList.add('done');
      // Cinematic intro was started before network build began (main.js:1578)
      // so it runs concurrently with tile/terrain streaming. No controls call
      // here — intro.finalize() re-enables controls on every exit path.
    }, 300 + remaining);

    // Summary status
    if (failed.length) {
      setNetStatus({
        kind: 'warn',
        text: `Loaded ${loadedCount}/${wanted.length} lines (failed: ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''})`,
      });
    } else if (navigator.onLine === false) {
      setNetStatus({ kind: 'warn', text: 'Offline mode (using cached TfL data if available)' });
    } else if (usedCacheFallback) {
      setNetStatus({ kind: 'warn', text: 'TfL unstable — using cached data' });
    } else {
      setNetStatus({ kind: 'ok', text: 'TfL data loaded' });
    }

    // Optional: focus on a specific line after everything is built.
    const focusId = normalizeLineId(urlFocusLine);
    if (focusId && focusId !== 'all') {
      applySoloSelection(focusId);
      // Sync dropdown
      const soloSelect = document.getElementById('soloLine');
      if (soloSelect) soloSelect.value = focusId;
    }

    // Update HUD focus label once the network is built.
    updateSimUi();
  } catch (e) {
    console.warn('Network build failed:', e);

    const offline = (typeof navigator !== 'undefined' && navigator.onLine === false);
    // Try to detect whether a bundled cache exists, so we can show a less misleading error.
    let hasBundled = false;
    try {
      const idx = await fetchBundledRouteSequenceIndex();
      hasBundled = !!(idx && idx.lines && Object.keys(idx.lines).length);
    } catch {
      hasBundled = false;
    }

    if (offline && hasBundled) {
      setNetStatus({ kind: 'err', text: 'Offline: bundled TfL cache missing/unreadable. Rebuild with cached data.' });
    } else if (offline) {
      setNetStatus({ kind: 'err', text: 'Offline: no cached TfL data yet. Load once online or bundle cache.' });
    } else {
      setNetStatus({ kind: 'err', text: 'TfL fetch failed. Try refresh; the app will use cache when available.' });
    }
  }
}

// ---------- Cinematic intro (Track C) ----------
// Fire immediately — intro runs concurrently with network build / tile
// streaming. Camera descends from 5000m while terrain + buildings stream in
// beneath it. finalize() re-enables controls on every exit path.
const intro = createIntro({ camera, controls, fpsControls, llToXZ });
// ── s21:V2 ──
const s21V2StartAltM = cappedStartAltM(s21V2StartOk ? s21V2StartReq : 18000, masterHeight.value);
const s21V2Path = accelerateOpeningPath(createOpeningPath({ C: s21V2Vista.C, surfaceYAtC: s21V2Vista.surfaceYAtC, E: s21V2Vista.E, L: s21V2Vista.L,
  startAltM: s21V2StartAltM, master: masterHeight.value, totalMs: 10000, tauMs: 800 }));
intro.setPath(s21V2Path, { watchdogExtraMs: 50000, rate: () => s21V2?.rate() ?? 1, skipOpen: () => (s21V2 ? s21V2.skipOpen() : true) });
// ── /s21:V2 ──
intro.run();
deferOpeningTubeGeometry = !intro.isBypassed();
// Existing Share link now includes an exact canonical camera pose. A valid
// view is an intentional location deep-link and follows the intro skip path.
const sharedView = getUrlStringParam('view')?.split(',').map(Number);
if (sharedView?.length === 6 && sharedView.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e6)) {
  const position = new THREE.Vector3(...sharedView.slice(0,3));
  const target = new THREE.Vector3(...sharedView.slice(3));
  if (position.distanceToSquared(target) > .01) {
    camera.position.copy(position);
    controls.target.copy(target);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
  }
}
initIntroTuner({ intro, camera, controls });

// ── s24:O ──
// Opening gate (D-038): the honest loading bar holds the descent until what it
// shows is ready, shaders are compiled and warm-up frames rendered; then the
// descent plays silently from frame 0 (src/loading-gate.js). Deep links keep
// the compact tube-line bar over a progressively building scene (D-028).
let _s24TubeProgress = 0;
const _s24Failed = new Set();
thamesDataPromise.then(d => { if (!d?.points?.length) _s24Failed.add('thames'); }, () => _s24Failed.add('thames'));
m25DataPromise.then(d => { if (!d?.points?.length) _s24Failed.add('m25'); }, () => _s24Failed.add('m25'));
reservoirDataPromise.then(d => { if (!d) _s24Failed.add('reservoirs'); }, () => _s24Failed.add('reservoirs'));
canalDataPromise.then(d => { if (!d) _s24Failed.add('canals'); }, () => _s24Failed.add('canals'));
// Live path (the default without ?buildings=baked): waiting for every tile
// within the loader's 12km of both poses measured ~22s on the M5, over the
// plan's ~20s limit, so the bar waits for the descent's footprint instead:
// tiles whose centres lie within 6km of the path's ground track (about 34
// tiles, ~10s). The rest wait while the descent plays (see the loader call in
// tick) and then stream in, nearest first, after landing.
const S24_FOOTPRINT_M = 6000;
function _s24FootprintTiles() {
  if (!surfaceDataLoaded) return false;
  const p = intro.getParams();
  const vx = p.endX - p.startX, vz = p.endZ - p.startZ, vv = vx * vx + vz * vz || 1;
  let total = 0, settled = 0;
  for (const t of getSurfaceTileStates()) {
    const u = Math.max(0, Math.min(1, ((t.cx - p.startX) * vx + (t.cz - p.startZ) * vz) / vv));
    if (Math.hypot(t.cx - p.startX - vx * u, t.cz - p.startZ - vz * u) > S24_FOOTPRINT_M) continue;
    total++;
    if (t.state === 'loaded' || t.state === 'disposed') settled++;
  }
  return total && settled === total ? true : (total ? settled / total : false);
}
const _s24Or = (ready, failedKey) => ready ? true : (_s24Failed.has(failedKey) ? 'failed' : false);
const openingGate = createOpeningGate({
  intro, renderer, composer, scene, camera,
  el: document.getElementById('loadingBar'),
  coreIds: ['terrain', 'ground', 'buildings', 'tube'],
  items: [
    { id: 'terrain', label: 'Shaping the terrain', weight: 4,
      check: () => terrain ? true : (scene.children.some(c => c.isGridHelper && c.visible) ? 'failed' : false) },
    { id: 'water', label: 'Filling the Thames', weight: 1, check: () => _s24Or(!!thamesMesh, 'thames') },
    // ── s21:L ── 'm25' now means the M25 mask is on the terrain top, underside and chalk materials and the chalk floor is
    // built (the motorway and the cliff are late layers); 'airports' means the airport fingerprint was checked against the
    // payload (or the path is live): the models are a late layer, the buildings' suppression travels in the payload.
    { id: 'm25', label: 'Laying the M25', weight: 1, check: () => _s24Or(s21M25Ready, 'm25') },
    { id: 'airports', label: 'Clearing the airport sites', weight: 1,
      check: () => buildingsPath === 'live' || !!bakedPayload },
    // ── /s21:L ──
    { id: 'ground', label: 'Painting the ground', weight: 2,
      check: () => surfaceDataLoaded && (groundPath === 'baked' || _s24FootprintTiles() === true) },
    { id: 'buildings', label: 'Raising the buildings', weight: 4, check: () => {
      if (buildingsPath === 'baked') {
        if (!bakedBuilder) return false;
        const st = bakedBuilder.stats();
        return bakedBuilder.isDone() && !!landmarkGroup ? true : (st.tilesTotal ? st.tilesBuilt / st.tilesTotal : false);
      }
      return _s24FootprintTiles();
    } },
    // ── s02:B ──
    { id: 'stations', label: 'Raising the stations', weight: 0.5,
      check: () => stationBuildingsMesh ? true : (stationBuildingsFailed ? 'failed' : false) },
    // ── /s02:B ──
    { id: 'tube', label: 'Tracing the tube lines', weight: 3,
      check: () => tubeStationsReady && !!unifiedShaftLayer && document.querySelector('.station-label') ? true : _s24TubeProgress },
    // s21:L: 'reservoirs' and 'canals' left the gate (late layers)
    { id: 'bridges', label: 'Spanning the river', weight: 0.5, check: () => !!bridgesGroup },
    // ── s21:L ── 'overground' also waits for the open-air Tube and DLR track (created asynchronously after the Overground):
    // with the veil lifting early it landed in the descent's first frame (about 60 ms of mesh and normals work).
    { id: 'overground', label: 'Running the Overground', weight: 0.5,
      check: () => !!overgroundGroup?.userData?.stationsAttached && (!!surfaceRail || s21SurfaceRailFailed) },
    // ── /s21:L ──
    { id: 'parks', label: 'Naming the parks', weight: 0.5, check: () => !!parkLabelsGroup },
    { id: 'infrastructure', label: 'Tunnelling the infrastructure', weight: 1,
      check: () => !!(crossrailMesh && tidewayMesh && sewersMesh) },
  ],
  beforeCompile: () => {
    for (const child of scene.children) applyShadowPolicy(child);
    return openingPrograms.ready();
  },
  // Programs are prepared under the cover. Ordinary opening frames upload the
  // geometry; a second full render at seven hidden poses would stall descent.
  compileScene: false, warmFractions: [],
  revealDetail: () => ({ work: openingWork.timings() }), // s21:L
  onReady: (snap) => { s21V2?.onGateReady(snap); }, keepRunning: true, // s21:V2: the director owns the cover and the moment; the gate keeps working in the descent
  whileWaiting: () => {
    // Behind the bar the frame is not being watched: spend more of it
    // building the baked city (the tick spends its usual 6ms slice as well).
    if (bakedBuilder && !bakedBuilder.isDone()) bakedBuilder.pump(s21V2PumpMs); // s21:V2 (was 24)
    // Live tiles load around the camera; also load around the landing, so
    // the descent does not stream tiles in (load 12km, unload 18km, and the
    // two poses are about 2.2km apart). Alternate 500ms loader windows.
    if (surfaceDataLoaded && !(buildingsPath === 'baked' && groundPath === 'baked')
      && Math.floor(performance.now() / 500) % 2 === 1) {
      const p = intro.getParams();
      updateSurfaceLoader(p.endX, p.endZ);
    }
  },
});
if (intro.isBypassed()) document.getElementById('loadingBar')?.classList.remove('veil');
// ── /s24:O ──
// ── s21:L ── the hooks lane V's previews import (src/opening-hooks.js): the gate, the landing lock, the baked builder's reach
openingHooks.register({ gate: openingGate, getBuilder: () => bakedBuilder, getSurfaceY: getStructuralSurfaceY,
  VE: VERTICAL_EXAGGERATION, bypassed: () => intro.isBypassed() });
// ── /s21:L ──
// ── s21:V2 ──
if (!intro.isBypassed()) {
  s21V2 = createOpeningV2({ camera, intro, gate: openingGate, path: s21V2Path, vista: s21V2Vista, startAltM: s21V2StartAltM, masterHeight,
    getBuilder: () => bakedBuilder, getLandmarkGroup: () => landmarkGroup, setPumpMs: (ms) => { s21V2PumpMs = ms; },
    params: { ostart: s21V2Url.get('ostart'), ovista: s21V2Url.get('ovista'), honoured: s21V2Honoured } });
  s21V2Mask = createAssemblyMask({ getGroup: () => landmarkGroup, getOrigin: () => s21V2.origin(), getFront: () => s21V2.maskFront() });
} else document.getElementById('ugSkyTitle')?.remove();
// ── /s21:V2 ──

buildNetworkMvp();

// ---------- Resize ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderQuality.resize();
  lensSystem.updateAspect(camera.aspect);
});

// Module-level reference for the tooltip formatter — populated from inside the
// bare-block scope below so __ug (and tests) can call it directly.
let _formatInfraTooltipRef = null;
let _clearHoverForMotion = null;

// ---------- Click-to-focus / shift-click toggle + hover tooltip ----------
{
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();

  const tip = document.getElementById('hoverTip');
  let lastHoverLineId = null;

  function prettyLineName(lineId) {
    const raw = String(lineId || '').replace(/-/g, ' ');
    if (raw === 'dlr') return 'DLR';
    if (raw === 'hammersmith city') return 'Hammersmith & City line';
    if (raw === 'waterloo city') return 'Waterloo & City line';
    const titled = raw.replace(/\b\w/g, c => c.toUpperCase());
    return titled + ' line';
  }

  function moveTip(ev, lineId) {
    if (!tip) return;
    if (!lineId) {
      tip.style.display = 'none';
      tip.style.transform = 'translate(-9999px, -9999px)';
      lastHoverLineId = null;
      resetCushion();
      return;
    }

    const name = prettyLineName(lineId);
    if (lastHoverLineId !== lineId) {
      tip.innerHTML = `<b>${name}</b>`;
      tip.style.display = 'block';
      lastHoverLineId = lineId;
    }

    const x = (ev.clientX ?? 0) + 12;
    const y = (ev.clientY ?? 0) + 14;
    tip.style.transform = `translate(${x}px, ${y}px)`;
  }

  function getMouseNdc(ev) {
    const rect = renderer.domElement.getBoundingClientRect();
    const rawX = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    const rawY = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);

    // The lens distortion post-process shader displaces rendered pixels on
    // screen: the pixel at screen NDC (rawX, rawY) actually shows content
    // from a different position in the undistorted framebuffer. Map through
    // the same distortion so the raycaster hits what the user visually sees.
    const corrected = lensSystem.distortNdc(rawX, rawY);
    mouse.x = corrected.x;
    mouse.y = corrected.y;
  }

  function pickLineUnderPointer(ev) {
    getMouseNdc(ev);
    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObjects(linePickables, false);
    if (!hits || hits.length === 0) return null;
    const hit = hits[0].object;
    return hit?.userData?.lineId || null;
  }

  // Station pickables for hover detection
  const stationPickables = [];

  // Hoisted out of pickStationUnderPointer — refilled in place each call so a
  // per-pointermove raycast allocates no array.
  const _allStationMeshes = [];

  function pickStationUnderPointer(ev) {
    getMouseNdc(ev);
    raycaster.setFromCamera(mouse, camera);
    // ── s14:B ── (what stood in front of a building last time is forgotten)
    if (stationBuildingsMesh) stationBuildingsMesh.lastOcclusion = null;
    // ── /s14:B ──
    // ── s02:B ── Above ground a station is its building (the spheres retired): the displayed prism of the
    // building under the pointer (station-buildings.js pickRay; the merged geometry is authored at the unscaled
    // height, so a mesh raycast would hit air above the roof at Master > 1). Below ground this answers null and
    // the glass shaft (Tier 2) names the station.
    if (stationBuildingsMesh?.group.visible) {
      const gy = getStructuralSurfaceY({ x: camera.position.x, z: camera.position.z });
      if (!Number.isFinite(gy) || camera.position.y > gy) {
        const o = raycaster.ray.origin, d = raycaster.ray.direction;
        const hit = stationBuildingsMesh.pickRay(o.x, o.y, o.z, d.x, d.y, d.z);
        if (hit) return { name: hit.building.title, depthM: 0, network: 'building', networks: s02bNetworksLine(hit.building), building: hit.building };
        // ── s14:B ── a bridge or a train in front of the building is named instead (an aircraft returns null here: the
        // aircraft tier right after this one names it with its own label; a map box, the ground or a landmark stays unnamed)
        const oc = stationBuildingsMesh.lastOcclusion;
        if (oc?.kind === 'bridge') return { name: oc.name, depthM: 0, network: 'building', networks: 'Thames bridge' };
        if (oc?.kind === 'train') return { name: 'Train', depthM: 0, network: 'building', networks: 'Surface train' };
        // ── /s14:B ──
      }
    }
    // ── /s02:B ──
    // Check station markers from all line shaft layers
    _allStationMeshes.length = 0;
    for (const [, layers] of lineShaftLayers) {
      if (layers.stationsLayer?.mesh?.visible && !layers.stationsLayer.mesh.userData.retired) { // s02:B: retired spheres are not drawn
        _allStationMeshes.push(layers.stationsLayer.mesh);
      }
    }
    if (_allStationMeshes.length === 0) return null;
    const hits = raycaster.intersectObjects(_allStationMeshes, false);
    if (!hits || hits.length === 0) return null;
    const hit = hits[0];
    const mesh = hit.object;
    // Get instance ID to look up station data
    const instanceId = hit.instanceId;
    if (instanceId == null || !mesh.userData?.stations?.[instanceId]) return null;
    return mesh.userData.stations[instanceId];
  }

  function setHoverHighlight(lineId) {
    // Clear all highlights (cheap; only ~11 lines).
    for (const [id, meshes] of lineMeshesById.entries()) {
      for (const m of meshes) {
        if (!m?.material) continue;
        // Reset to baseline.
        m.material.emissiveIntensity = 0.10;
        m.material.opacity = 0.42;
        m.material.thickness = 0.6;
      }
    }
    // Crown ribbons keep their own baselines (opaque material — never touch
    // opacity/thickness, only the emissive affordance).
    for (const ribbons of lineRibbonsById.values()) {
      for (const m of ribbons) {
        if (!m?.material) continue;
        m.material.emissiveIntensity = m.userData._baseEmissive ?? 0.22;
      }
    }

    if (!lineId) return;
    const meshes = lineMeshesById.get(lineId);
    if (!meshes) return;

    // Make hover state clearly visible even for very dark lines (Northern).
    const isVeryDark = (lineId === 'northern');
    for (const m of meshes) {
      if (!m?.material) continue;
      m.material.emissiveIntensity = isVeryDark ? 0.55 : 0.22;
      m.material.opacity = 0.70;
      m.material.thickness = 1.35;
    }
    const ribbons = lineRibbonsById.get(lineId);
    if (ribbons) {
      for (const m of ribbons) {
        if (!m?.material) continue;
        m.material.emissiveIntensity = m.userData._hoverEmissive ?? 0.45;
      }
    }
  }

  function moveStationTip(ev, station) {
    if (!tip) return;
    if (!station) {
      // Don't hide here - let line hover take over
      return;
    }

    const depthM = station.depthM;
    const depthLabel = station.network==='building' ? station.networks : station.network==='dlr' ? dlrLocationLabel(station.dlrProfile)
      : station.network==='overground' ? `London Overground · ${overgroundGroup.userData.registry.get(station.lineId).name} line` : depthM > 0 ? `${Math.round(depthM)}m below ground` : 'Surface station';

    tip.innerHTML = `<b>${cleanStationName(station.name)}</b><br/><span class="muted">${depthLabel}</span>`;
    tip.style.display = 'block';
    lastHoverLineId = null; // Reset so transition back to line hover updates text

    const x = (ev.clientX ?? 0) + 12;
    const y = (ev.clientY ?? 0) + 14;
    tip.style.transform = `translate(${x}px, ${y}px)`;
  }

  // ---------- Infrastructure hover ----------

  // Display name lookup for line IDs.
  //   LINE_DISPLAY(id)             -> bare canonical name ("Northern", "Hammersmith & City", "DLR").
  //                                   Used in station-shaft tooltip subtitle (multi-line list — the
  //                                   word "line" is implicit in context, suppressed here for compactness).
  //   LINE_DISPLAY_WITH_SUFFIX(id) -> bare canonical name + lowercase " line" suffix
  //                                   ("Northern line", "Hammersmith & City line"), EXCEPT DLR which
  //                                   stays bare (it's a Light Railway, not a Line — TfL convention).
  //                                   Used as the title on tube-line tooltips.
  // Unknown ids fall through to a Title-Case version of the id.
  const _LINE_DISPLAY_MAP = {
    'bakerloo': 'Bakerloo', 'central': 'Central', 'circle': 'Circle',
    'district': 'District', 'hammersmith-city': 'Hammersmith & City', 'jubilee': 'Jubilee',
    'metropolitan': 'Metropolitan', 'northern': 'Northern', 'piccadilly': 'Piccadilly',
    'victoria': 'Victoria', 'waterloo-city': 'Waterloo & City', 'elizabeth': 'Elizabeth',
    'dlr': 'DLR',
  };
  function LINE_DISPLAY(id) {
    return _LINE_DISPLAY_MAP[id] || (id ? id.charAt(0).toUpperCase() + id.slice(1) : '');
  }
  function LINE_DISPLAY_WITH_SUFFIX(id) {
    const base = LINE_DISPLAY(id);
    if (!base) return '';
    if (id === 'dlr') return base; // DLR is a Light Railway, not a Line
    return `${base} line`;
  }

  // Priority tiers — lower = higher priority (small features beat large surfaces)
  const INFRA_TIER = {
    'landmark': 0, 'airport': 0,
    'tideway-shaft': 1, 'lee-shaft': 1, 'crossrail': 1, 'chalk-marker': 1,
    'tideway-tunnel': 2, 'lee-tunnel': 2, 'sewer': 2, 'station-shaft': 2,
    'tube-line': 3, 'overground-line': 3, 'motorway': 3,
    'canal': 3, 'reservoir': 3,
    'thames': 4, 'airport-dock': 4, 'chalk': 4,
    // ── s30:R ──
    [SURFACE_RAIL_TYPE]: 3,
    // ── /s30:R ──
  };

  // Large-area surface types that would intercept every ray — exclude from pickables.
  // Thames is now PICKABLE (zone-aware tooltip via hitPoint nearest-segment lookup).
  // Priority tier 4 ensures any tunnel/shaft/sewer hit at the same pixel beats it.
  const UNPICKABLE_TYPES = new Set(['chalk']);

  function collectInfraPickables() {
    const pickables = [];
    // Chalk mesh excluded via UNPICKABLE_TYPES — 80km² plane intercepts every downward ray.
    // Chalk-marker (small sphere) is kept.
    // thamesMesh now included — small features (shafts/tunnels) beat it via INFRA_TIER.
    // Tube line meshes (linePickables) are flat-pushed below — they live in lineGroups
    // but iterating linePickables directly avoids walking every line group.
    const sources = [tidewayMesh, crossrailMesh, sewersMesh, reservoirsMesh, canalsMesh, geologyGroup, thamesMesh, overgroundGroup, unifiedShaftLayer?.group];
    for (const src of sources) {
      if (!src || !src.visible) continue;
      // Single mesh with userData.type
      if (src.userData?.type && !UNPICKABLE_TYPES.has(src.userData.type)) {
        pickables.push(src); continue;
      }
      // Group — check children (two levels deep for nested groups)
      if (src.children) {
        for (const child of src.children) {
          if (child.userData?.type && !UNPICKABLE_TYPES.has(child.userData.type)) {
            pickables.push(child); continue;
          }
          if (child.children) {
            for (const gc of child.children) {
              if (gc.userData?.type && !UNPICKABLE_TYPES.has(gc.userData.type)) pickables.push(gc);
            }
          }
        }
      }
    }
    // Tube line tubes (left+right per branch). Each carries userData.type='tube-line' + lineId.
    // Parent (lineGroup) visibility controls solo-line filtering — check it, not mesh.visible.
    for (const m of linePickables) {
      if (!m || m.userData?.type !== 'tube-line') continue;
      if (m.parent && m.parent.visible === false) continue;
      pickables.push(m);
    }
    if (landmarkGroup?.parent && landmarkGroup.visible && surfaceGeometryGroup.visible) {
      pickables.push(...landmarkGroup.userData.pickables);
    }
    if (airportsGroup?.visible) pickables.push(...airportsGroup.userData.pickables);
    if (motorwayGroup?.visible) pickables.push(...motorwayGroup.userData.pickables);
    if (airportDockGroup?.visible) pickables.push(...airportDockGroup.userData.pickables);
    // ── s30:R ──
    if (surfaceRail) pickables.push(...surfaceRail.pickables());
    // ── /s30:R ──
    return pickables;
  }

  function pickInfraUnderPointer(ev) {
    const pickables = collectInfraPickables();
    if (pickables.length === 0) return null;

    getMouseNdc(ev);
    raycaster.setFromCamera(mouse, camera);

    // Use recursive:true so child meshes inside any accidentally-collected
    // Groups are still tested, and force-update world matrices on source
    // groups to guarantee transforms are current after async load.
    const infraSources = [tidewayMesh, crossrailMesh, sewersMesh, reservoirsMesh, canalsMesh, geologyGroup, thamesMesh, overgroundGroup, airportsGroup, airportDockGroup, motorwayGroup, unifiedShaftLayer?.group];
    for (const src of infraSources) {
      if (src) src.updateMatrixWorld(true);
    }
    // Tube line meshes live in lineGroups; refresh world matrices so picks land on correct geometry.
    for (const g of lineGroups.values()) g.updateMatrixWorld(true);

    const hits = raycaster.intersectObjects(pickables, true).filter(hit=>{
      // Raycasting cannot see fragment-shader clipping. Mirror the exact
      // wet-polygon mask at the actual intersection, not the canal centre.
      return !(hit.object.userData?.type==='canal' && airportDockGroup?.parent
        && airportDockGroup.visible && getAirportDockInfo(hit.point));
    });
    // ── s30:R ── fix round 2: above ground (D-040's cull active) the underground
    // layer's bores are not drawn; where the ray meets the surface railway
    // drawn there, a bore it also passes through (the DLR's, on a viaduct) does
    // not take the hover from the railway the viewer is pointing at.
    if (undergroundCull.status.active && hits.some(h => h.object.userData?.type === SURFACE_RAIL_TYPE)) {
      for (let i = hits.length - 1; i >= 0; i--) if (hits[i].object.userData?.type === 'tube-line') hits.splice(i, 1);
    }
    // ── /s30:R ──
    if (hits.length === 0) return null;

    // Sort by priority tier first, then distance
    let best = hits[0];
    let bestTier = INFRA_TIER[best.object.userData?.type] ?? 99;
    for (let i = 1; i < hits.length; i++) {
      const tier = INFRA_TIER[hits[i].object.userData?.type] ?? 99;
      if (tier < bestTier || (tier === bestTier && hits[i].distance < best.distance)) {
        best = hits[i];
        bestTier = tier;
      }
    }
    // Return mesh + hitPoint so per-class formatters can do spatial lookups
    // (e.g. Thames zone resolution via nearestThamesSegment(hit.point)).
    return { mesh: best.object, hitPoint: best.point, faceIndex: best.faceIndex };
  }

  // ---------- Tooltip rendering helpers ----------
  //
  // Single shared formatter (Wave 1 plan §4 — locked):
  //   - Header with optional per-class subtitle
  //   - Tabular Plex Mono body for {WIDTH, DEPTH, DATE}
  //   - Rows omitted entirely if value is null/undefined
  //   - Unnamed canal/reservoir => minimal one-row tooltip (type only)
  //   - Chalk/chalk-marker keep string-only semantics (special-cased)
  //
  // Data merge: lookupInfraMeta(mesh) provides defaults; mesh.userData
  // fields take precedence (existing data wins on conflict).

  function _isLikelyOsmAutoName(name) {
    // OSM bulk-export rows leave names like "Canal 1085535988" or
    // "Reservoir 147855520" — treat as effectively unnamed.
    if (!name) return true;
    return /^(Canal|Reservoir)\s+\d+$/i.test(name)
        || /^Reservoir\s*[№#]\d+$/i.test(name);
  }

  function _renderInfraTable(rows) {
    // rows: array of [label, value] pairs; value already stringified.
    // Skips rows with null/undefined/empty value.
    const trs = [];
    for (const [label, value] of rows) {
      if (value === null || value === undefined || value === '') continue;
      trs.push(`<tr><th>${label}</th><td>${value}</td></tr>`);
    }
    if (!trs.length) return '';
    return `<table>${trs.join('')}</table>`;
  }

  _formatInfraTooltipRef = formatInfraTooltip;
  function formatInfraTooltip(mesh, hitPoint = null, faceIndex = null) {
    const ud = mesh.userData;
    const t = ud.type;
    if (t === 'tube-line' && ud.lineId === 'dlr') {
      const point=hitPoint?dlrProfile.sample({x:hitPoint.x,z:hitPoint.z,y:hitPoint.y,structureScale:getBuildingHeightScale()}):null; // s30:R fix round 2: y reads a flyover's own deck
      return `<b>DLR</b>${point?`<div class="sub">${dlrLocationLabel(point._dlrProfile)}</div>`:''}`;
    }
    if (t === 'motorway') return '<b>M25 / A282</b><div class="sub">Orbital motorway · mapped carriageways and modelled road profile</div>';
    if(t==='airport-dock') {
      const name=ud.name.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
      return `<b>${name}</b><div class="sub">Impounded dock water</div>${_renderInfraTable([['REFERENCE LEVEL',`${ud.referenceLevelM.toFixed(2)}m AOD`]])}<div class="sub">Published reference level; not a live measurement</div>`;
    }
    if (t === 'airport') {
      const info = getAirportHoverInfo(mesh, faceIndex);
      const safeName = info.name.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
      return `<b>${safeName}</b>${_renderInfraTable([['HEIGHT',info.heightM ? `${info.heightM}m` : null]])}`;
    }
    if(t === 'overground-line')return `<b>${overgroundGroup.userData.registry.get(ud.lineId).name} line</b><div class="sub">London Overground</div>`;
    // ── s30:R ──
    if (t === SURFACE_RAIL_TYPE && surfaceRail) return surfaceRailTooltip(mesh, hitPoint, faceIndex);
    // ── /s30:R ──
    if(t === 'landmark') {
      const info=LANDMARK_INFO[ud.landmarkId];
      return `<b>${info.name}</b>${_renderInfraTable([['HEIGHT',info.height],[info.dateLabel || 'COMPLETED',info.date]])}`;
    }

    // Special-cases that retain string-only semantics (per Jordan-locked):
    if (t === 'chalk') {
      return `<b>Chalk Boundary</b><br/><span class="muted">${ud.depth} - ${ud.description}</span>`;
    }
    if (t === 'chalk-marker') {
      return `<b>Chalk Boundary</b><br/><span class="muted">${ud.label}</span>`;
    }
    if (t === 'thames') {
      // Zone-aware tooltip: nearest waypoint segment -> zone -> tabular layout.
      // Falls back to plain "River Thames" header if hitPoint missing or zones
      // not yet initialised.
      let zone = null;
      if (hitPoint) {
        const chainM = nearestThamesSegment(hitPoint.x, hitPoint.z);
        if (chainM !== null) zone = getZoneAt(chainM);
      }
      const title = 'River Thames';
      const subtitle = zone ? zone.name : null;
      const rows = [];
      if (zone) {
        rows.push(['WIDTH', `~${zone.meanWidth}m`]);
        // Always show mean+max in metres; if mean===max, just print one value
        const depthVal = (zone.maxDepth > zone.meanDepth)
          ? `${zone.meanDepth}m mean (${zone.maxDepth}m max)`
          : `${zone.meanDepth}m`;
        rows.push(['DEPTH', depthVal]);
      }
      const header = subtitle
        ? `<b>${title}</b><div class="sub">${subtitle}</div>`
        : `<b>${title}</b>`;
      return header + _renderInfraTable(rows);
    }

    // Merge meta (gap-filler) with userData (authoritative).
    const meta = lookupInfraMeta(mesh) || {};
    const merged = {
      name: ud.name ?? meta.name,
      diameter: ud.diameter ?? meta.diameter,
      depth: ud.depth ?? meta.depth,
      installed: ud.installed ?? meta.installed,
      engineer: ud.engineer ?? meta.engineer,
    };

    // Per-class header (title + optional subtitle):
    let title = merged.name || 'Infrastructure';
    let subtitle = null;

    switch (t) {
      case 'tideway-shaft':
        title = 'Thames Tideway Tunnel';
        subtitle = merged.name || null;
        break;
      case 'lee-shaft':
        title = 'Lee Tunnel';
        subtitle = merged.name || null;
        break;
      case 'tideway-tunnel': {
        if (merged.name && merged.name !== 'Thames Tideway Tunnel') {
          title = 'Thames Tideway Tunnel';
          subtitle = merged.name;
        } else {
          title = merged.name || 'Thames Tideway Tunnel';
        }
        break;
      }
      case 'lee-tunnel':
        title = 'Lee Tunnel';
        break;
      case 'crossrail': {
        // Strip existing "Crossrail - " / "Elizabeth Line " prefix off section names
        const raw = merged.name || '';
        const section = raw
          .replace(/^Crossrail\s*[—–\-\/]\s*/i, '')
          .replace(/^Elizabeth Line\s*/i, '')
          .trim();
        title = 'Elizabeth Line';
        subtitle = section || 'Crossrail';
        break;
      }
      case 'sewer':
        title = 'London Sewerage';
        subtitle = merged.name || (ud.tunnelId || null);
        break;
      case 'station-shaft': {
        // Station shafts show NAME + LINE LIST + DATE only. Depth + width
        // live on the line tubes themselves (see 'tube-line' case below) —
        // a station serving multiple lines has different platform depths
        // per line, so depth on the station shaft conflates them.
        title = meta.name || merged.name || 'Station';
        const lineNames = (ud.lines || []).map(LINE_DISPLAY).filter(Boolean);
        subtitle = lineNames.length ? lineNames.join(' • ') : null;
        // Force-clear depth/diameter/engineer so the row-emission below skips them.
        merged.depth = null;
        merged.diameter = null;
        merged.engineer = null;
        break;
      }
      case 'tube-line': {
        // Hover on a Tube line tube: line name + approximate width + approximate
        // depth at this point. Width comes from line-registry diameter (or null
        // for sub-surface lines). Depth derived by finding the nearest station
        // on this line in the unified shaft layer and reading its FOI depth.
        // "Approximate" by design — Jordan-locked at brief.
        const lineId = ud.lineId;
        const lineMeta = lookupLineMeta([lineId]) || {};
        title = LINE_DISPLAY_WITH_SUFFIX(lineId) || 'Tube line';
        subtitle = null;
        // Width — registry value, formatted with leading tilde to read as approximate.
        if (lineMeta.diameter != null) {
          merged.diameter = (typeof lineMeta.diameter === 'number')
            ? `~${lineMeta.diameter}m`
            : `~${lineMeta.diameter}`; // string forms (e.g. "3.81-4.35m") already include unit
        } else {
          merged.diameter = null;
        }
        // Depth — nearest station-shaft on this lineId, by 2D distance to hitPoint.
        merged.depth = null;
        if (hitPoint && unifiedShaftLayer?.group) {
          let bestNaptan = null;
          let bestDist = Infinity;
          unifiedShaftLayer.group.traverse(child => {
            const cud = child.userData;
            if (cud?.type !== 'station-shaft') return;
            if (!cud.lines || !cud.lines.includes(lineId)) return;
            if (!cud.naptanId) return;
            const dx = child.position.x - hitPoint.x;
            const dz = child.position.z - hitPoint.z;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestDist) { bestDist = d2; bestNaptan = cud.naptanId; }
          });
          if (bestNaptan) {
            // Synthesise a fake mesh shape for lookupInfraMeta — it only reads userData.naptanId.
            const stationMeta = lookupInfraMeta({ userData: { naptanId: bestNaptan } });
            if (stationMeta && stationMeta.depth != null) {
              merged.depth = `~${Math.round(stationMeta.depth)}m`;
            }
          }
        }
        // Engineer + installed not surfaced on line hover (they're on station shafts).
        merged.engineer = null;
        merged.installed = null;
        break;
      }
      case 'canal':
        if (_isLikelyOsmAutoName(merged.name)) {
          // Minimal one-row tooltip per Jordan-locked decision
          return `<b>Canal</b>`;
        }
        title = 'Canal';
        subtitle = merged.name;
        break;
      case 'reservoir':
        if (_isLikelyOsmAutoName(merged.name)) {
          return `<b>Reservoir</b>`;
        }
        title = 'Reservoir';
        subtitle = merged.name;
        break;
    }

    // Per-class table rows.
    // Rule: numeric depth -> "<n>m"; string depth (e.g. "68-98m" / "~60m") passes through as-is.
    // Crossrail STATION MARKERS (no tunnelId, smaller geometry) omit diameter row.
    const rows = [];

    // Diameter row — only when meaningful for the class.
    // Sewer userData no longer carries the rendering-geometry diameter (4m
    // uniform was misleading; real Bazalgette sections vary 1.5-4.5m and are
    // egg-shaped). Sewers fall through to the generic merged.diameter check
    // below and emit WIDTH only when the registry supplies a verified value.
    if (t === 'crossrail') {
      // Crossrail station markers (have userData.depth but no tunnelId) lack a meaningful
      // diameter — they're rectangular caverns, not bored tubes. Detect via absence of
      // tunnelId AND geometry hint (markers are small spheres).
      const isStationMarker = !ud.tunnelId && mesh.geometry?.type === 'SphereGeometry';
      if (!isStationMarker && merged.diameter != null) {
        rows.push(['WIDTH', `${merged.diameter}m`]);
      }
    } else if (merged.diameter != null && t !== 'canal' && t !== 'reservoir') {
      // Numeric diameter -> append "m"; string diameter -> already formatted (incl. unit).
      const widthVal = (typeof merged.diameter === 'number')
        ? `${merged.diameter}m`
        : String(merged.diameter);
      rows.push(['WIDTH', widthVal]);
    }

    // Depth row
    if (merged.depth !== null && merged.depth !== undefined && t !== 'canal' && t !== 'reservoir') {
      const depthVal = (typeof merged.depth === 'number')
        ? `${Math.round(merged.depth)}m`
        : String(merged.depth);   // already includes 'm' in registry strings
      rows.push(['DEPTH', depthVal]);
    }

    // Installed row
    if (merged.installed !== null && merged.installed !== undefined) {
      rows.push(['DATE', String(merged.installed)]);
    }

    // Engineer row (currently sewer-only; registry-driven so any class can adopt)
    if (merged.engineer) {
      rows.push(['ENGINEER', String(merged.engineer)]);
    }

    // Reservoir/canal extras (area / length) — surface features, no depth/diameter
    if (t === 'reservoir' && ud.area != null) {
      rows.push(['AREA', `${ud.area.toFixed(0)} ha`]);
    }
    if (t === 'canal' && ud.length != null) {
      rows.push(['LENGTH', `${ud.length.toFixed(1)} km`]);
    }

    const header = subtitle
      ? `<b>${title}</b><div class="sub">${subtitle}</div>`
      : `<b>${title}</b>`;

    return header + _renderInfraTable(rows);
  }

  function moveInfraTip(ev, mesh, hitPoint = null, faceIndex = null) {
    if (!tip || !mesh) return;
    tip.innerHTML = formatInfraTooltip(mesh, hitPoint, faceIndex);
    tip.style.display = 'block';
    lastHoverLineId = null; // Reset so transition back to line hover updates text
    const x = (ev.clientX ?? 0) + 12;
    const y = (ev.clientY ?? 0) + 14;
    tip.style.transform = `translate(${x}px, ${y}px)`;
  }

  // D-058: on touch there is no hover. A finger's moves run no picking at all (they are pans and looks); a clean
  // tap runs the cascade once at the tap and the tip stays pinned until the next touch.
  let _tapStart = null, _tapping = false, _touchCount = 0;
  function clampTipIntoView() {
    if (!tip || tip.style.display === 'none') return;
    // Pinned as a card, centred just above the touch mode bar, so it never sits under the finger or a label.
    const r = tip.getBoundingClientRect();
    const bar = document.querySelector('#ug-touch .modes')?.getBoundingClientRect();
    const floor = bar && bar.top > window.innerHeight / 2 ? bar.top : window.innerHeight - 16;
    const x = Math.max(8, (window.innerWidth - r.width) / 2);
    const y = Math.max(8, floor - r.height - 12);
    tip.style.transform = `translate(${x}px, ${y}px)`;
  }
  function onTouchDown(ev) {
    if (ev.pointerType !== 'touch') return;
    _touchCount++;
    _tapStart = _touchCount === 1 ? { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: performance.now() } : null;
    onPointerLeave();
  }
  function onTouchUp(ev) {
    if (ev.pointerType !== 'touch') return;
    _touchCount = Math.max(0, _touchCount - 1);
    const s0 = _tapStart;
    _tapStart = null;
    if (!s0 || s0.id !== ev.pointerId || ev.type !== 'pointerup') return;
    if (Math.hypot(ev.clientX - s0.x, ev.clientY - s0.y) > 10 || performance.now() - s0.t > 450) return;
    _tapping = true;
    try { onPointerMove(ev); } finally { _tapping = false; }
    clampTipIntoView();
  }

  function onPointerMove(ev) {
    if (ev.pointerType === 'touch' && !_tapping) return;
    // Skip the whole hover cascade (up to three full-scene raycasts) while a
    // rotate drag is active — tooltips are irrelevant mid-drag and the raycasts
    // are the dominant per-move cost. Clear any lingering tip on the way in.
    if (_dragActive || fpsControls.active) {
      onPointerLeave();
      return;
    }

    // Tier 1: Station hover (highest priority)
    const station = pickStationUnderPointer(ev);
    if (station) {
      moveStationTip(ev, station);
      setHoverHighlight(null);
      return;
    }

    // ── sprint:F ──
    // Aircraft: screen-space pick (small, fast-moving), only from above ground.
    if (flightsGroup?.visible) {
      const groundY = getStructuralSurfaceY({ x: camera.position.x, z: camera.position.z });
      if (!Number.isFinite(groundY) || camera.position.y > groundY) {
        getMouseNdc(ev);
        const flight = flightsGroup.userData.pick(mouse, camera, renderer.domElement.getBoundingClientRect());
        if (flight && tip) {
          tip.innerHTML = flightsGroup.userData.formatLabel(flight);
          tip.style.display = 'block';
          lastHoverLineId = null;
          tip.style.transform = `translate(${(ev.clientX ?? 0) + 12}px, ${(ev.clientY ?? 0) + 14}px)`;
          setHoverHighlight(null);
          return;
        }
      }
    }
    // ── /sprint:F ──

    // Tier 2: Infrastructure hover
    const infraHit = pickInfraUnderPointer(ev);
    if (infraHit) {
      moveInfraTip(ev, infraHit.mesh, infraHit.hitPoint, infraHit.faceIndex);
      setHoverHighlight(null);
      return;
    }

    // Tier 3: Line hover
    const lineId = pickLineUnderPointer(ev);
    moveTip(ev, lineId);
    setHoverHighlight(lineId);
  }

  function onPointerLeave() {
    moveTip({}, null);
    setHoverHighlight(null);
  }
  _clearHoverForMotion = onPointerLeave;

  function onPointerDown(ev) {
    // Only left click / primary.
    // Ordinary clicks have no action here. Avoid an unused full line raycast
    // on every orbit start; Shift-click keeps the exact existing selection.
    if (ev.button !== 0 || !ev.shiftKey) return;

    const lineId = pickLineUnderPointer(ev);
    if (!lineId) return;

    // UX:
    // - Click: does nothing (no camera focus)
    // - Shift+Click: toggle visibility for that line
    if (ev.shiftKey) {
      // Solo the clicked line (or back to all if already solo'd)
      const soloSelect = document.getElementById('soloLine');
      const currentSolo = soloSelect?.value || 'all';
      const next = currentSolo === lineId ? 'all' : lineId;
      applySoloSelection(next);
      if (soloSelect) soloSelect.value = next;
      if (next === 'all') deleteUrlParam('focus');
      else setUrlParam('focus', next);
      updateSimUi();
    }
    // Click without shift: no action (intentionally empty)
  }

  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') onPointerLeave(); });
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerdown', onTouchDown);
  renderer.domElement.addEventListener('pointerup', onTouchUp);
  renderer.domElement.addEventListener('pointercancel', onTouchUp);
}

// ---------- UI toggles ----------
function updateSimUi() {
  const btn = document.getElementById('togglePause');
  const label = document.getElementById('simStatus');
  if (btn) btn.textContent = sim.paused ? 'Resume' : 'Pause';
  if (label) label.textContent = sim.paused ? 'Paused' : 'Running';

  const focusLabel = document.getElementById('focusStatus');
  if (focusLabel) {
    const soloSelect = document.getElementById('soloLine');
    const focusId = soloSelect?.value || normalizeLineId(getUrlStringParam('focus')) || 'all';
    focusLabel.textContent = focusId === 'all' ? 'All lines' : focusId.replace(/-/g, ' ');
  }

  // Mobile-friendly: auto-collapse the HUD after initial load
  // so the scene is visible without scrolling.
  // (User can re-open via the <summary> header.)
  try {
    const details = document.getElementById('hudDetails');
    if (details && window.innerWidth <= 520 && details.open) {
      // Collapse on next tick to avoid fighting initial layout.
      setTimeout(() => { try { details.open = false; } catch {} }, 50);
    }
  } catch {
    // ignore
  }
}

function setSimPaused(v) {
  sim.paused = !!v;
  prefs.paused = sim.paused;
  savePrefs(prefs);
  updateSimUi();
}

function toggleSimPaused() {
  setSimPaused(!sim.paused);
}

function setStationsVisible(v) {
  stationsVisible = !!v;
  // Toggle visibility for ALL lines with stations
  for (const [lineId, layers] of lineShaftLayers) {
    if (layers.stationsLayer?.mesh) layers.stationsLayer.mesh.visible = stationsVisible;
  }
  stationBuildingsMesh?.setRoundelsVisible(stationsVisible); // s02:B: the toggle drives the roundels
  prefs.stationsVisible = stationsVisible;
  savePrefs(prefs);
}
function setLabelsVisible(v) {
  labelsVisible = !!v;
  // Toggle labels for ALL lines
  for (const [lineId, layers] of lineShaftLayers) {
    layers.stationsLayer?.setLabelsVisible?.(labelsVisible);
  }
  prefs.labelsVisible = labelsVisible;
  savePrefs(prefs);
}

function setShaftsVisible(v) {
  shaftsVisible = !!v;
  // Toggle unified shaft layer visibility
  if (unifiedShaftLayer?.group) unifiedShaftLayer.group.visible = shaftsVisible;
  prefs.shaftsVisible = shaftsVisible;
  savePrefs(prefs);
}

// Hook up HUD controls (optional)
{
  const stCb = document.getElementById('victoriaStations');
  if (stCb) {
    stCb.checked = stationsVisible;
    stCb.addEventListener('change', () => setStationsVisible(stCb.checked));
  }
  const lbCb = document.getElementById('victoriaLabels');
  if (lbCb) {
    lbCb.checked = labelsVisible;
    lbCb.addEventListener('change', () => setLabelsVisible(lbCb.checked));
  }

  const shCb = document.getElementById('victoriaShafts');
  if (shCb) {
    shCb.checked = shaftsVisible;
    shCb.addEventListener('change', () => setShaftsVisible(shCb.checked));
  }

  // ── Audio volume HUD ──
  // The Unmute button IS the unlock (src/audio.js: setMuted(false) creates or resumes the AudioContext inside this click).
  const volSlider = document.getElementById('audioVolume');
  const volOut = document.getElementById('audioVolumeValue');
  const muteBtn = document.getElementById('audioMute');
  const paintAudioButton = () => {
    const muted = isMuted();
    if (muteBtn) muteBtn.textContent = muted ? 'Unmute' : 'Mute';
    if (volSlider) volSlider.disabled = muted;
  };
  paintAudioButton();
  onAudioState(() => paintAudioButton()); // 'failed' (the context never ran) puts the button back to Unmute
  if (volSlider) {
    volSlider.addEventListener('input', () => {
      const v = Number(volSlider.value) / 100;
      setMasterVolume(v);
      if (volOut) volOut.textContent = `${volSlider.value}%`;
    });
  }
  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      setMuted(!isMuted());
      paintAudioButton();
    });
  }

  const resetBtn = document.getElementById('resetPrefs');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      resetPrefsAndCache();
      masterHeight.setValue(1.1);
      for (const key of ['mh', 'bh', 'fl', 't', 'hx']) deleteUrlParam(key);
      location.reload();
    });
  }

  const pauseBtn = document.getElementById('togglePause');
  if (pauseBtn) {
    pauseBtn.addEventListener('click', (e) => {
      e.preventDefault();
      toggleSimPaused();
    });
  }

  const focusAllBtn = document.getElementById('focusAll');
  if (focusAllBtn) {
    focusAllBtn.addEventListener('click', (e) => {
      e.preventDefault();
      // Reset solo dropdown to all lines
      applySoloSelection('all');
      const soloSelect = document.getElementById('soloLine');
      if (soloSelect) soloSelect.value = 'all';
      deleteUrlParam('focus');
      updateSimUi();
      // Focus camera on all lines
      const pts = [];
      for (const [lineId, group] of lineGroups.entries()) {
        if (!group?.visible) continue;
        const cps = lineCenterPoints.get(lineId);
        if (cps && cps.length) pts.push(...cps);
      }
      focusCameraOnStations({ stations: pts.map(pos => ({ pos })), controls, camera, pad: 1.18 });
    });
  }

  const copyLinkBtn = document.getElementById('copyLink');
  if (copyLinkBtn) {
    copyLinkBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      const text = getShareUrl();

      try {
        await navigator.clipboard.writeText(text);
        setNetStatus({ kind: 'ok', text: 'Link copied' });
      } catch {
        // Fallback: prompt-based copy.
        window.prompt('Copy link:', text);
      }
    });
  }

  // Initialize pause UI on load.
  updateSimUi();
}

function getShareUrl(base = location.href) {
  const url = new URL(base);
  url.searchParams.set('t', String(sim.timeScale));
  url.searchParams.set('hx', String(sim.horizontalScale));
  url.searchParams.set('buildings', buildingsPath);
  url.searchParams.set('fl', String(lensSystem.getFocalLength()));
  url.searchParams.set('mh', String(masterHeight.value));
  url.searchParams.delete('bh'); // s25:S: structures are always true; bh= is ignored
  const direction=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion);
  const target=camera.position.clone().addScaledVector(direction,1000);
  url.searchParams.set('view',[...camera.position.toArray(),...target.toArray()].map(n=>n.toFixed(3)).join(','));
  return url.toString();
}

// Non-direction keyboard shortcuts removed — only S/W/X/A/D, Q/E, arrows remain active.

// ---------- Animate ----------
let lastFrameTime = null;
// ── s02:B ── Station buildings: the meshes (built once the terrain and the data exist), the
// label anchor, the late rebuild of live tiles, visibility. Called each frame from tick.
let stationBuildingsBuilding = false, stationLateRebuilt = false;
// What is drawn in front of a station building hides it from hover (fix round 1): the ground, the map's own boxes (live
// and baked, at the displayed height) and the landmark models. Canonical world space, as the hover raycaster's rays.
const s02bBoxMeshes = [], s02bOccRay = new THREE.Raycaster(), s02bOccOrigin = new THREE.Vector3(), s02bOccDir = new THREE.Vector3();
// Sprint 14Oct26w: returns false, or what stands in front: { kind: 'map' } (the ground, a box, a landmark: nothing is named) or
// { kind: 'bridge', name } / { kind: 'train' } / { kind: 'aircraft' } (the nearest of those three; pickStationUnderPointer names it).
function s02bOccluded(ox, oy, oz, dx, dy, dz, t, scale) {
  if (s02bRayBlockedByGround(s02HiddenGround.terrainY, ox, oy, oz, dx, dy, dz, t)) return S14B_MAP; // integration: the hidden ground beyond the edge (the same call on the map)
  if (surfaceGeometryGroup?.visible) {
    s02bBoxMeshes.length = 0;
    for (const c of surfaceGeometryGroup.children) if (c.isInstancedMesh && /^(baked-)?buildings-/.test(c.name || '')) s02bBoxMeshes.push(c);
    if (s02bRayBlockedByBoxes(s02bBoxMeshes, ox, oy, oz, dx, dy, dz, t, scale)) return S14B_MAP;
    if (outlineBuildings?.occludes(ox,oy,oz,dx,dy,dz,t,scale)) return S14B_MAP;
    if (landmarkGroup?.parent && landmarkGroup.visible && landmarkGroup.userData.pickables?.length) {
      s02bOccRay.set(s02bOccOrigin.set(ox, oy, oz), s02bOccDir.set(dx, dy, dz));
      s02bOccRay.far = Math.max(0, t - 0.75);
      if (s02bOccRay.intersectObjects(landmarkGroup.userData.pickables, true).length) return S14B_MAP;
    }
  }
  // ── s14:B ── bridges, surface trains and aircraft in front of the building (each only when drawn)
  return s14bInFront(ox, oy, oz, dx, dy, dz, t - 0.75);
  // ── /s14:B ──
}
function s02bFrame() {
  const idx = stationBuildingState.index;
  if (!idx) return;
  if (!stationLateRebuilt) {
    stationLateRebuilt = true;
    // Live tiles that built before the data landed drew boxes under the buildings: build them again.
    if (stationBuildingState.hidden.missedBeforeReady > 0 && buildingsPath === 'live' && surfaceGeometryGroup) {
      clearLiveBuildingMeshes();
      resetLoadedTiles();
    }
  }
  if (!stationBuildingsMesh && !stationBuildingsBuilding && terrain) {
    stationBuildingsBuilding = true;
    // integration: beyond the M25 the seven termini's buildings stand on T's hidden ground, as the track and the walker do
    // (s02HiddenGround.structuralY is the raw sampler itself on the map).
    buildStationBuildingsWhenReady({ data: idx, getStructuralY: s02HiddenGround.structuralY, VE: VERTICAL_EXAGGERATION }).then((m) => {
      stationBuildingsMesh = m;
      m.setOccluder(s02bOccluded);
      m.group.visible = !surfaceGeometryGroup || surfaceGeometryGroup.visible;
      scene.add(m.group);
      m.setRoundelsVisible(stationsVisible);
      setSurfaceLabelAnchor((name) => m.labelAnchor(name));
      addSurfaceLabelOccluder(s14bLabelOccluded);   // s14:B
    }).catch((err) => { stationBuildingsFailed = true; console.warn('Station buildings could not be built:', err.message); });
  }
  // The buildings stand in for the boxes they hid, so they are drawn exactly while the buildings are.
  if (stationBuildingsMesh && surfaceGeometryGroup) {
    const v = surfaceGeometryGroup.visible;
    if (stationBuildingsMesh.group.visible !== v) stationBuildingsMesh.group.visible = v;
  }
}
// ── /s02:B ──
// ── s14:B ── (sprint 14Oct26w, lane B) What stands in front of a station building, for hover; and the label occluder.
const S14B_MAP = Object.freeze({ kind: 'map' });
const s14bRay = new THREE.Raycaster(), s14bOrigin = new THREE.Vector3(), s14bDir = new THREE.Vector3(), s14bPt = new THREE.Vector3();
const s14bInv = new THREE.Matrix4(), s14bMat = new THREE.Matrix4(), s14bLocal = new THREE.Ray(), s14bHit = new THREE.Vector3();
const s14bTrainMeshes = [], s14bBridgeRes = [];
const S14B_TRAIN_BODY = /^(surface-train-bodies|overground-train-bodies)/;
const isDrawnChain = (o) => { for (let p = o; p; p = p.parent) if (p.visible === false) return false; return true; };
/** The nearest drawn surface-train or Overground car the ray (origin o, unit direction d) enters before `far`: its distance, or Infinity. */
function s14bTrainHit(ox, oy, oz, dx, dy, dz, far) {
  s14bTrainMeshes.length = 0;
  if (surfaceTrains?.group) surfaceTrains.group.traverse((c) => { if (c.isInstancedMesh && S14B_TRAIN_BODY.test(c.name || '')) s14bTrainMeshes.push(c); });
  if (overgroundGroup) overgroundGroup.traverse((c) => { if (c.isInstancedMesh && S14B_TRAIN_BODY.test(c.name || '')) s14bTrainMeshes.push(c); });
  let best = Infinity;
  s14bOrigin.set(ox, oy, oz); s14bDir.set(dx, dy, dz);
  for (const mesh of s14bTrainMeshes) {
    if (!mesh.count || !isDrawnChain(mesh)) continue;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const a = mesh.instanceMatrix.array, bb = mesh.geometry.boundingBox;
    for (let i = 0, o = 0; i < mesh.count; i++, o += 16) {
      // a car whose centre is far from the ray cannot be hit (a car is under 30 m long); a hidden car is a zero-scale matrix
      const vx = a[o + 12] - ox, vy = a[o + 13] - oy, vz = a[o + 14] - oz;
      const u = vx * dx + vy * dy + vz * dz;
      if (u < -30 || u > far + 30) continue;
      const px = vx - dx * u, py = vy - dy * u, pz = vz - dz * u;
      if (px * px + py * py + pz * pz > 900) continue;
      s14bMat.fromArray(a, o);
      if (Math.abs(s14bMat.determinant()) < 1e-12) continue;
      s14bInv.copy(s14bMat).invert();
      s14bLocal.origin.copy(s14bOrigin).applyMatrix4(s14bInv);
      s14bLocal.direction.copy(s14bDir).transformDirection(s14bInv).normalize();
      // (the instance matrix sits in the mesh's own space, which has no transform above it but the group's)
      if (!s14bLocal.intersectBox(bb, s14bHit)) continue;
      const d = s14bHit.applyMatrix4(s14bMat).sub(s14bOrigin).length();
      if (d < far && d < best) best = d;
    }
  }
  return best;
}
/** What is drawn in front of a building, nearer than `far` along the ray: { kind: 'bridge', name } | { kind: 'train' } | { kind: 'aircraft' } | false. */
function s14bInFront(ox, oy, oz, dx, dy, dz, far) {
  if (!(far > 0)) return false;
  let kind = null, bestD = Infinity, name = '';
  if (bridgesGroup?.visible) {
    s14bRay.set(s14bOrigin.set(ox, oy, oz), s14bDir.set(dx, dy, dz)); s14bRay.far = far;
    s14bBridgeRes.length = 0;
    s14bRay.intersectObject(bridgesGroup, true, s14bBridgeRes);
    for (const h of s14bBridgeRes) if (isDrawnChain(h.object)) { bestD = h.distance; kind = 'bridge'; name = h.object.userData?.name || h.object.parent?.userData?.name || 'Bridge'; break; }
  }
  const dTrain = s14bTrainHit(ox, oy, oz, dx, dy, dz, Math.min(far, bestD));
  if (dTrain < bestD) { bestD = dTrain; kind = 'train'; }
  if (flightsGroup?.visible) {
    // the pointer's own pixel: any point of the ray, projected (flights are picked on the screen)
    s14bPt.set(ox + dx * 10, oy + dy * 10, oz + dz * 10).project(camera);
    const f = flightsGroup.userData.pick({ x: s14bPt.x, y: s14bPt.y }, camera, renderer.domElement.getBoundingClientRect());
    if (f) { const d = Math.hypot(f.x - ox, f.y - oy, f.z - oz); if (d < far && d < bestD) { bestD = d; kind = 'aircraft'; } }
  }
  return kind ? { kind, name } : false;
}

// Names behind a station building (D-053 item 9, "names hanging over white walls"). Above ground and within 150 m of it, a surface
// label is hidden when the point it HANGS at (the ray from the camera through the bottom centre of its placed rectangle, taken
// to the distance of its anchor) is behind a station building other than its own, a map box or a landmark. The ground, bridges,
// trains and aircraft do not hide a name. Results are cached per name and re-tested only when the camera has moved more than a
// unit or the building-height scale changed, at most 16 fresh tests a frame (never-tested names first): a still camera costs nothing.
const S14B_NEAR = 750, S14B_MOVE = 1.0, S14B_FRESH = 16, S14B_STALE = 12, S14B_OWN_M = 200;
// (Two names are not hidden by the map boxes or landmarks in front of them, only by another station's building: a station's OWN name from
// within 200 m of its building, and the NEAREST name the declutter offers (the one asked about last frame whose anchor is closest). A box
// between the walker and a 250 m terminus's roof hid King's Cross's name from 50 m away, where it is the one name that belongs; and at
// 6 m over the street in the middle of the city every far name is behind some box, which left the view with no name at all. Every other
// name is tested against all three.)
const s14bCache = new Map();
let s14bFrame = -1, s14bFreshN = 0, s14bNear = false, s14bNearestName = null, s14bAskedBest = null, s14bAskedD = Infinity;
function s14bLabelOccluded(rect, cam, info) {
  const m = stationBuildingsMesh;
  if (!m || !m.group.visible) return false;
  const stats = m.labelOcclusion, frame = renderer.info.render.frame;
  stats.byName = s14bCache;   // (introspection: name -> { hidden, why: 'station' | 'box' | 'landmark' | null, px, py } of the last test)
  if (frame !== s14bFrame) {
    s14bFrame = frame; s14bFreshN = 0; stats.frames++;
    s14bNearestName = s14bAskedBest; s14bAskedBest = null; s14bAskedD = Infinity;
    const gy = getStructuralSurfaceY({ x: cam.position.x, z: cam.position.z });
    s14bNear = Number.isFinite(gy) && cam.position.y > gy && cam.position.y - gy <= S14B_NEAR;
  }
  if (!s14bNear || !info) return false;
  const scale = getBuildingHeightScale();
  let c = s14bCache.get(info.name);
  const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
  const dAnchor = Math.hypot(info.x - cx, info.y - cy, info.z - cz);
  if (dAnchor < s14bAskedD) { s14bAskedD = dAnchor; s14bAskedBest = info.name; }
  const exempt = info.name === s14bNearestName || (info.building != null && m.index.distanceTo(info.building, cx, cz) <= S14B_OWN_M);
  const fresh = !c ? true : (Math.hypot(c.cx - cx, c.cy - cy, c.cz - cz) > S14B_MOVE || Math.abs(c.scale - scale) > 1e-9 || c.exempt !== exempt);
  if (fresh && s14bFreshN < (c ? S14B_STALE : S14B_FRESH)) {
    s14bFreshN++;
    const t0 = performance.now();
    if (!c) s14bCache.set(info.name, c = { cx, cy, cz, scale, hidden: false, exempt });
    c.cx = cx; c.cy = cy; c.cz = cz; c.scale = scale; c.exempt = exempt;
    // (the bottom of the label's TEXT: the placed rectangle carries 3 px of padding below it)
    s14bPt.set(((rect.x + rect.w / 2) / info.vw) * 2 - 1, -((rect.y + rect.h - 3) / info.vh) * 2 + 1, 0.5).unproject(cam);
    s14bDir.copy(s14bPt).sub(cam.position).normalize();
    const tMax = dAnchor - 2;
    let hit = false, why = null;
    if (tMax > 0) {
      const own = info.building?.key ?? null;
      hit = m.segmentHitsStation(cx, cy, cz, s14bDir.x, s14bDir.y, s14bDir.z, tMax, own, scale);
      if (hit) why = 'station';
      if (!hit && !exempt && surfaceGeometryGroup?.visible) {
        s02bBoxMeshes.length = 0;
        for (const g of surfaceGeometryGroup.children) if (g.isInstancedMesh && /^(baked-)?buildings-/.test(g.name || '')) s02bBoxMeshes.push(g);
        hit = s02bRayBlockedByBoxes(s02bBoxMeshes, cx, cy, cz, s14bDir.x, s14bDir.y, s14bDir.z, tMax, scale);   // (rayBlockedByBoxes ignores a box that starts within 0.75 m of the end: the acceptance's own slack)
        hit ||= outlineBuildings?.occludes(cx,cy,cz,s14bDir.x,s14bDir.y,s14bDir.z,tMax,scale);
        if (hit) why = 'box';
        if (!hit && landmarkGroup?.parent && landmarkGroup.visible && landmarkGroup.userData.pickables?.length) {
          s02bOccRay.set(s02bOccOrigin.set(cx, cy, cz), s02bOccDir.copy(s14bDir));
          s02bOccRay.far = tMax;
          hit = s02bOccRay.intersectObjects(landmarkGroup.userData.pickables, true).length > 0;
          if (hit) why = 'landmark';
        }
      }
    }
    c.hidden = hit; c.why = why; c.px = (rect.x + rect.w / 2) | 0; c.py = (rect.y + rect.h) | 0;
    stats.tests++; stats.ms += performance.now() - t0;
  }
  if (c?.hidden) { stats.hidden++; return true; }
  return false;
}

// The walker is held out of a box-entrance host's square (fix round 2; B14-2.5). The host is a map box that stands on the ground
// under its centre, so on a slope its base floats over the street on the low side and a walker passes under it (only the host's grey
// skirt, which is visual, closes the gap). collision.js and pedestrian.js are not this lane's files, so the hold is made HERE, once a
// frame after the modes have moved the body (the call sits beside s02bFrame in tick): only a Pedestrian on the ground in its body
// phase, only inside a host's square grown by the wall margin, only below the roof AS DRAWN (baseM x VE + h x VE x height scale, so
// at Master 1.5 a walker on the roof is not thrown off). The body and the camera move together; the card is untouched.
const S14B_HOLD_M = 0.36;   // the same stand-off the contact step keeps from a wall (BODY.radius 0.35 plus a hair)
function s14bHoldWalker() {
  const idx = stationBuildingState.index;
  if (!idx?.hostPushAt || modeSystem?.registry.activeId !== 'pedestrian') return;
  const ped = modeSystem.registry.get('pedestrian'), body = ped?.body;
  if (!body || body.state !== 'ground') return;
  const hp = idx.hostPushAt(body.x, body.z, body.y, VERTICAL_EXAGGERATION, S14B_HOLD_M, getBuildingHeightScale());
  if (!hp || ped.debug().phase !== 'body') return;   // (debug() only for the rare frame inside a host's square: a walker in a bore keeps stale x, z)
  let { x, z } = hp;
  // (the entrance block stands against the host's face: what the push gives is kept out of its footprint too, as the contact step would)
  const hit = idx.contactAt(x, z, 1);
  if (hit && hit.d < S14B_HOLD_M) { x = hit.x + hit.nx * S14B_HOLD_M; z = hit.z + hit.nz * S14B_HOLD_M; }
  body.x = x; body.z = z;
  const normalSpeed=body.vx*hp.nx+body.vz*hp.nz;
  body.vx-=normalSpeed*hp.nx;body.vz-=normalSpeed*hp.nz;
  camera.position.x = x; camera.position.z = z;
  camera.updateMatrixWorld(true);
}
// ── /s14:B ──

const openingUploads = createOpeningUploads({renderer,camera,renderTarget:composer.readBuffer,materialsFor:doubleSideSplit.materialsFor,renderPrepared:doubleSideSplit.renderPrepared});
const openingPrograms = createOpeningPrograms({renderer, composer, scene, camera, undergroundCull, tubeMaterial: frostedTubeMaterial(0xffffff), stars: starSystem});
if(window.__ugOpening)window.__ugOpening.uploads=openingUploads.stats;
let openingUploadsPrimed=false;
function openingLoadingBudget() {
  if (intro.isPlaying()) return 6;
  return intro.isRunning() && s21V2 && !s21V2.isCovered() ? 6 : 16;
}
function tick(frameTime) {
  setLoadingSliceBudget(openingLoadingBudget());
  // Integrate against the display frame, not callback scheduling jitter.
  // GPU/DOM work can delay JS within a frame without changing its timestamp.
  const dt = lastFrameTime === null ? 0 : Math.max(0, (frameTime - lastFrameTime) / 1000);
  lastFrameTime = frameTime;

  // ── s24:O ──
  // Opening gate first: it may start the descent, whose frame 0 is drawn below.
  if (openingPrograms.active) {
    if (!intro.isBypassed() && s21V2?.isCovered()) {
      for (const child of scene.children) applyShadowPolicy(child);
      openingPrograms.prepare();
      if (!openingUploadsPrimed) {openingUploads.prime(scene);openingUploadsPrimed=true;}
    } else openingPrograms.stop();
  }
  if (!intro.isBypassed() && intro.isRunning()) openingUploads.frame(scene,4,openingGate.stage()==='done' && buildingsPath==='baked');
  else openingUploads.stop();
  openingGate.frame();
  // ── /s24:O ──
  // ── s21:V2 ──
  s21V2?.update(dt);
  setLoadingSliceBudget(openingLoadingBudget());
  // ── /s21:V2 ──
  // Cinematic intro — owns camera while running (no-op when not running)
  intro.update(dt);

  // Update FPS controls before orbit controls (keyboard takes precedence)
  // A delayed frame (asset upload, shader compilation, tab resume) must not
  // turn all missed wall-clock time into one large camera jump. Simulation
  // and audio retain their own elapsed time; bound only interactive motion.
  updateFpsControls(Math.min(dt, 0.05));
  // A stationary pointer must not leave a tooltip's synchronous GPU readback
  // running throughout keyboard flight. Hover resumes on the next pointer move.
  if (fpsControls.active && !_fpsWasActive) _clearHoverForMotion?.();

  // Re-enable OrbitControls when not using FPS controls
  if (!intro.isRunning() && !fpsControls.active && !controls.enabled) {
    controls.enabled = true;
    // Sync controls target with current camera direction
    const lookDistance = 1000; // default look distance
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    controls.target.copy(camera.position).add(forward.multiplyScalar(lookDistance));
  }

  // Skip OrbitControls update while the intro owns the camera — controls.enabled=false
  // only blocks input handlers, not update() itself, whose final lookAt(target) would
  // otherwise override intro's lookAt(OXC) and desync renderer vs label projection.
  //
  // Damping handover: while fps controls are actively moving the camera, do NOT
  // run controls.update() — residual OrbitControls damping momentum would bleed
  // into fps-driven frames. On the rising edge of fps activation, flush any
  // pending damping deltas exactly once with damping disabled (so update() zeroes
  // sphericalDelta/panOffset instead of decaying them), which prevents a visible
  // kick when control hands back on key release.
  if (fpsControls.active) {
    if (!_fpsWasActive) {
      const prevDamping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = prevDamping;
    }
    // else: fps owns the camera this frame — skip update() entirely.
  } else if (!intro.isRunning()) {
    controls.update();
  }
  _fpsWasActive = fpsControls.active;
  // DOM label projection runs before renderer.render() flushes this matrix.
  camera.updateMatrixWorld(true);
  miniMap?.update(frameTime);

  // Readout widget — substrate, altitude, compass
  const azimuth = controls.getAzimuthalAngle();
  const dockAtCamera=airportDockGroup?getAirportDockInfo(camera.position):null;
  // Water's visual separation lift is not a physical elevation measurement.
  const lakeAtCamera=deepWater?.at(camera.position.x,camera.position.z);
  const lakeGround=deepWater?.groundAt(camera.position.x,camera.position.z);
  const surfaceYAtCamera = lakeAtCamera ? lakeAtCamera.waterY : lakeGround ?? (dockAtCamera ? dockAtCamera.referenceLevelM*VERTICAL_EXAGGERATION
    : s02HiddenGround.terrainSurfaceY({ x: camera.position.x, z: camera.position.z })); // s02:T: the hidden ground beyond the edge, the same call on the map
  const realAltM = surfaceYAtCamera !== null
    ? Math.round((camera.position.y - surfaceYAtCamera) / VERTICAL_EXAGGERATION)
    : Math.round(camera.position.y / VERTICAL_EXAGGERATION);
  const cameraInsideM25 = isInsideM25(camera.position.x, camera.position.z);
  const isUnderground = !isSubmergedAt(camera.position.x,camera.position.y,camera.position.z) && (cameraInsideM25 || s02Under) && (surfaceYAtCamera !== null
    ? camera.position.y < surfaceYAtCamera
    : camera.position.y < 0);

  // D6: substrate readout. Below-surface is independent of M25 membership —
  // the earlier "AIR at -1076m outside the M25" contradiction came from
  // gating on isUnderground (which requires cameraInsideM25). Outside the
  // disc there is no modelled chalk shaft, but the depth-vs-chalk-datum
  // classification (CLAY above chalk top, CHALK below) still makes sense and
  // beats the false "AIR" reading. Only genuinely above the local terrain
  // surface is AIR, regardless of M25 state.
  const belowSurface = surfaceYAtCamera !== null
    ? camera.position.y < surfaceYAtCamera
    : camera.position.y < 0;

  // Shared analytic chalk surface (D3.1) — same function the atmosphere's
  // chalkBlend and the visible displaced floor use, so felt/seen/read agree.
  const chalkSurfaceY = getChalkSurfaceY(camera.position.x, camera.position.z);

  // Submerged first (12Jul26u): the shared isSubmergedAt predicate covers the
  // whole water column (bed → rendered top). The old belowSurface gate was
  // semantically inverted for water — inside the channel the terrain mesh IS
  // the carved bed, so a camera actually IN the water read AIR and only a
  // camera in the soil under the bed read WATER.
  const submerged = isSubmergedAt(camera.position.x, camera.position.y, camera.position.z);

  let substrate = 'AIR';
  if (submerged) {
    substrate = 'WATER';
    _substrateInChalk = false;
  } else if (belowSurface) {
    // CLAY/CHALK flip with a ~10-unit hysteresis band around chalkSurfaceY
    // so the label doesn't chatter right at the boundary. Direction-aware:
    // must overshoot the last-crossed side by CHALK_HYSTERESIS_HALF before
    // flipping back.
    const flipY = _substrateInChalk
      ? chalkSurfaceY + CHALK_HYSTERESIS_HALF
      : chalkSurfaceY - CHALK_HYSTERESIS_HALF;
    _substrateInChalk = camera.position.y < flipY;
    substrate = _substrateInChalk ? 'CHALK' : 'CLAY';
  } else {
    _substrateInChalk = false;
  }
  readout.update(azimuth, realAltM, substrate);

  // ── Chalk-entry regime (D3.2/D3.3) + M25 edge blend (D5) ──────────────────
  // insideness: continuous M25 membership over a ~1500m band. The chalk
  // white-out and slowdown are gated by insideness so they only happen within
  // the disc — outside, there is no chalk stratum to cloud or slow through.
  const insideness = sampleM25Insideness(camera.position.x, camera.position.z);
  _aboveGroundView = isAboveGroundView({ belowSurface, submerged, insideness });
  // ── s02:T ── beyond the M25 (D-048 item 7): the corridor round the beyond-ring lines puts an
  // underground camera there on the underground regime (audio, labels, fog and light), and the
  // 'lines' cull hides the bored tubes from an above-ground camera outside the full-cull zone.
  if (!s02Corridor.ready && surfaceRail && overgroundGroup?.userData?.linePaths
      && lineBranchCenterPts.has('central') && lineBranchCenterPts.has('metropolitan')) {
    // ── s21:L ── (approach E) The corridor round the beyond-ring lines is built after landing, in slices: it is only
    // read for cameras beyond the M25, and building it in the tick put 40 ms into the descent's first frame once the
    // veil lifted early (it used to land behind the long task). Same inputs, same result (buildSteps drains to build).
    if (!s21CorridorQueued) {
    s21CorridorQueued = true;
    lateLayers.define('corridor', {
      steps: function* () {
        yield;
        yield* s02Corridor.buildSteps(corridorSources({ surfaceRailPaths: surfaceRail.paths, overgroundLinePaths: overgroundGroup.userData.linePaths, boreBranches: lineBranchCenterPts }));
        return null;
      },
      objects: () => [],
      attach: () => {},
    });
    }
    // ── /s21:L ──
  }
  {
    const w = s02Corridor.ready ? s02Corridor.weightAt(camera.position.x, camera.position.z) : 0;
    const r = regimeFrom({ weight: w, belowSurface, submerged, insideness, cameraInsideM25 });
    s02Under = r.under; s02RegimeInsideness = r.regimeInsideness;
    s02CullMode = cullModeFor({ belowSurface, submerged, insideness });
    s02Regime.beyond = isOffMapEdge({ x: camera.position.x, z: camera.position.z });
    s02Regime.corridor = r.corridor; s02Regime.under = r.under; s02Regime.labelsUnderground = r.labelsUnderground;
    s02Regime.cullMode = s02CullMode; s02Regime.regimeInsideness = r.regimeInsideness;
  }
  // ── /s02:T ──
  const chalkBlend = (1 - THREE.MathUtils.smoothstep(
    camera.position.y, chalkSurfaceY - 30, chalkSurfaceY + 30
  )) * insideness;

  // ── Item B clarity signals (both chalk-relative via getChalkSurfaceY) ──────
  // clayLift: 0 at the chalk boundary (today's darkness) → 1 a ramp above it
  // (the existing daylight endpoint). chalkSurfaceY ≈ -300 ± ~120, so the ramp
  // top sits near street depth and any above-ground camera is 1 by construction.
  _clayLift = THREE.MathUtils.clamp(
    (camera.position.y - chalkSurfaceY) / _clayClarityRamp, 0, 1);
  // chalkClarity: 0 at/above the chalk surface (the clay-side white-out is
  // untouched by construction), 1 a short ramp below it. Gated by insideness —
  // outside the disc there is no modelled chalk interior.
  _chalkClarity = THREE.MathUtils.clamp(
    (chalkSurfaceY - camera.position.y) / _chalkClarityRamp, 0, 1) * insideness;

  // ── Submerged blend (12Jul26u) ─────────────────────────────────────────
  // Short SPATIAL smoothstep below the rendered water top — same pattern as
  // every other regime blend (chalkBlend ±30, clarity ramps). The 2-scene-unit
  // (0.4 real m) ramp kills half-in-half-out near-plane flicker at the water
  // plane while still reading as an instant plunge. 0 outside the corridor.
  _submergedBlend = submerged
    ? THREE.MathUtils.smoothstep(waterSurfaceAt(camera.position.x,camera.position.z) - camera.position.y, 0, 2)
    : 0;

  // Interior shell: opaque bank walls + endcaps. Drawn inside the volume AND
  // for any camera above ground. The terrain is a skin cut open at the exact
  // wet footprint, so without the shell the only thing between the bank and
  // the soil beyond it is the translucent water side wall: looking through the
  // surface at a bank showed the chalk floor and tube lines behind it (23Sep26w).
  // BackSide keeps the near bank culled from the land, so only walls seen
  // across or along the channel draw. Hidden for an underground camera outside
  // the channel, which keeps its translucent view of the river body.
  const _shell = thamesMesh?.userData?.interiorShell;
  const insideThames=thamesMesh?.userData.navigation?.contains(camera.position) ?? false;
  if (_shell) _shell.visible = insideThames || !belowSurface;
  setRiverMaterialSubmerged(insideThames);
  deepWater?.update(sim.paused ? 0 : dt * sim.timeScale,camera,{submerged,belowSurface});
  const waterMaskGeometry=deepWater?.active?.topMesh.geometry ?? thamesMesh?.userData.surfaceGeometry;
  if(waterMaskGeometry!==underwaterSurface.geometry)underwaterSurface.setGeometry(waterMaskGeometry);

  // Material resistance is now transient and held-key-only. Chalk cruising,
  // mouse/touch pan and dolly keep their ordinary speeds.
  substrateSpeedFactor = 1.0;
  controls.zoomSpeed = _baseZoomSpeed;
  controls.panSpeed = _basePanSpeed;

  // Controls-guide reveal: fire once when camera drops within 500 scene units
  // (~100m altimeter at VE=5) of the terrain surface. forceReveal() is
  // idempotent — sticky once triggered, so ascending after reveal keeps the
  // widget visible. Falls back to absolute Y when surfaceY is unavailable
  // (camera outside terrain mesh) so the widget still reveals at altitude
  // over central London on the first frame post-intro.
  if (controlsGuide && !controlsGuide.isRevealed()) {
    const altSceneUnits = surfaceYAtCamera !== null
      ? camera.position.y - surfaceYAtCamera
      : camera.position.y;
    if (altSceneUnits < 500) controlsGuide.forceReveal();
  }

  // Update surface tile loader (camera-proximity based loading/unloading)
  // With both static layers resident there is no reason to fetch/parse source
  // tiles. Readiness also prevents a load racing the initial ground download.
  // s24:O: live tiles outside the descent footprint pause while the descent
  // plays (in-flight fetches still land) and resume at landing; streaming them
  // mid-flight cost frame gaps of up to 100ms on the M5.
  if (surfaceDataLoaded && !(buildingsPath === 'baked' && groundPath === 'baked') && !intro.isPlaying()) {
    updateSurfaceLoader(camera.position.x, camera.position.z);
  }

  // Baked buildings: spend a bounded slice per frame turning payload records
  // into instance matrices, then stop forever. Runs only while a build is in
  // flight — this is a few frames after load, not an ongoing per-frame cost.
  if (bakedBuilder && !bakedBuilder.isDone()) {
    if (bakedBuilder.pump(BAKED_BUILD_BUDGET_MS)) {
      const st = bakedBuilder.stats();
      dbg(`Baked buildings resident: ${st.buildings.toLocaleString()} across ${st.meshes} meshes, built in ${st.buildMs}ms of frame time (payload ${bakedLoadMs}ms)`);
    }
  }

  // ── s21:L ── the late layers (motorway, airports, flights, cliff, reservoirs, canals, sea life, surface trains)
  // are built here after landing, a few milliseconds a frame (src/late-layers.js); nothing runs during the descent.
  roads.update({ x: camera.position.x, z: camera.position.z,
    height: (camera.position.y - (surfaceYAtCamera ?? 0)) / VERTICAL_EXAGGERATION,
    belowSurface, submerged,
    airborne: modeSystem?.registry.activeId === 'drone' || modeSystem?.registry.activeId === 'balloon' });
  lateLayers.pump(); // the registry's own budget: 4 ms a frame
  updateOutlineTrial(); // s26:O, selected trials only, after landing
  // ── /s21:L ──
  // ── s24:R ──
  applyLayerEconomies();
  // ── /s24:R ──
  // ── s16:R ── trainCull: this frame's render hides every `line:*` group (and with it every tube train) in the
  // 'full' and 'lines' cull modes, so the trains are not posed or batched for it (their curve position still advances)
  setTrainCulled(economies.on('trainCull') && economies.on('underAbove') && (s02CullMode === 'full' || s02CullMode === 'lines'));
  // ── /s16:R ──
  // Update all trains (simulation, orientation, LOD, SpotLight pool)
  updateTrains(trainSystem, sim, camera, dt);
  // ── s30:T ── the same trains on the open-air track, from the clock just advanced
  updateSurfaceTrains();
  // ── /s30:T ──

  // Overground trains (simple ping-pong runners, distance-culled)
  const surfaceSimulationDt = sim.paused ? 0 : dt * sim.timeScale;
  if (overgroundGroup) overgroundGroup.userData.update(surfaceSimulationDt, camera);
  // ── s16:R ── m25Chunks: a vehicle remembers its route chunk until it could have left it
  motorwayGroup?.userData.setChunkMemory?.(economies.on('m25Chunks'));
  // ── /s16:R ──
  motorwayGroup?.userData.update(surfaceSimulationDt, camera);
  // ── sprint:C ──
  seaLife?.update(surfaceSimulationDt, camera, { submerged: insideThames });
  // ── /sprint:C ──

  // Update living-water shader uniforms.
  updateWater(dt);

  // ── s24:R ── canvas size read once per frame, before any label writes
  const _s24LabelViewport = economies.on('labelViewport')
    ? (_s24Viewport.w = phoneViewport ? phoneViewport.state.w : renderer.domElement.clientWidth, _s24Viewport.h = phoneViewport ? phoneViewport.state.h : renderer.domElement.clientHeight, _s24Viewport)
    : null;
  // ── /s24:R ──
  // ── s14:B ── (the walker's hold runs inside the Pedestrian's update, ctx.s14iHold, before the rig places the camera; see s14:I)
  // ── /s14:B ──
  s02bFrame(); // s02:B
  // Update station label projections for ALL lines
  let updateCallCount = 0;
  for (const [lineId, layers] of lineShaftLayers) {
    if (layers.stationsLayer?.update) {
      layers.stationsLayer.update({
        camera, renderer, terrainSurfaceY: surfaceYAtCamera, insideM25: cameraInsideM25 || s02Under, // s02:T
        // Inside chalk every label hides (Item B); hover tooltips live in the
        // separate #hoverTip path and stay active. Submerged (12Jul26u) hides
        // them too — HTML overlays are not fogged, so labels would otherwise
        // shine through the opaque interior shell walls.
        hideForChalk: _chalkClarity > 0.5,
        hideForWater: submerged || s25InteriorHidesLabels(lineId), // s25:P
        viewport: _s24LabelViewport, // s24:R
      });
      updateCallCount++;
    }
  }
  if (updateCallCount === 0 && lineShaftLayers.size > 0) {
    // Station updates skipped
  }
  // Label writes above can dirty layout. The phone resize cache owns this
  // window-height read, just as it owns the canvas viewport used by stations.
  parkLabelsGroup?.userData.update({camera,viewportHeight:phoneViewport ? phoneViewport.windowHeight : window.innerHeight,submerged,labelsVisible});

  // ── s02:F ── near/far follow the display height (above 20,000 units only); before the sun fit, fog and sky read the range
  viewRange.update();
  // ── /s02:F ──
  // ── s16:R ── shadowSnap: the shadow fit snaps along the light too
  sunSystem.setAlongSnap(economies.on('shadowSnap'));
  // ── /s16:R ──
  // ── sprint:D ──
  // Air-substrate sun blend and shadow fit; must precede the environment and
  // lighting updates below. Automatic quality level 1+ drops shadows first.
  sunSystem.update({ camera, surfaceY: surfaceYAtCamera, submergedBlend: _submergedBlend,
    adaptiveShadows: renderQualityMode !== 'auto' || adaptiveQuality.get().shadows !== false });
  updateNightScene({scene, sun:sunSystem, phone:TOUCH_UI});
  // D-060: use this frame's substrate-weighted night level, including dawn.
  flightsGroup?.userData.update(surfaceSimulationDt, camera);
  airportsGroup?.userData.updateNight((sunSystem.state.night ?? 0) * sunSystem.status.airWeight);
  starSystem.update(camera, sunSystem.hour, (sunSystem.state.night ?? 0) * sunSystem.status.airWeight);
  // ── /sprint:D ──
  // ── s16:R ── shadowFloat: compare what the GPU receives (float32), so a last-bit wobble repeats nothing
  shadowCache.setFloat32(economies.on('shadowFloat'));
  // ── /s16:R ──
  // ── s24:R ── withdraw a shadow-map render that would repeat the last one
  shadowCache.update({
    enabled: economies.on('shadowCache'),
    active: sunSystem.status.active,
    heightScale: getBuildingHeightScale(),
    casterVersion: sunSystem.status.active ? casterVersionOf([surfaceGeometryGroup, landmarkGroup, bridgesGroup, airportsGroup]) ^ sunSystem.status.casterPolicyChanges : 0,
    settled: !bakedBuilder || bakedBuilder.isDone(),
  });
  // ── /s24:R ──

  // Update environment based on camera height (sky/fog/background)
  if (skyDome) {
    updateEnvironment(camera, scene, skyDome, renderer,
      { insideness: s02RegimeInsideness, chalkBlend, clayLift: _clayLift, chalkClarity: _chalkClarity, submergedBlend: _submergedBlend }); // s02:T
  }

  // Update lighting based on camera position
  updateLighting(camera, atmosphereLights,
    { insideness: s02RegimeInsideness, chalkBlend, clayLift: _clayLift, chalkClarity: _chalkClarity, submergedBlend: _submergedBlend }); // s02:T
  // ── s25:C ── after the sun, sky and fog: clouds drift on the world clock
  cloudSystem.update({ camera, time: modeSystem?.ctx.time ?? 0,
    quality: renderQualityMode === 'auto' ? adaptiveQuality.get() : null });
  // ── /s25:C ──

  // Inside-chalk clarity: release the chalk sheet (opacity + depthWrite) so
  // the network above is visible looking up. 0-gated above the chalk surface.
  // (The old updateCrossrailClarity fade-threshold scaling is retired: the
  // infra haze that replaced the Crossrail alpha fade is driven to ZERO in
  // chalk by updateEnvironment, so distance visibility needs no per-module
  // release any more — see infra-materials.js.)
  updateGeologyClarity(_chalkClarity);

  // Update spatial audio (ambient crossfades, filter sweeps, wind)
  // ── s02:T ── exactly what the audio is told
  s02Regime.audioUnderground = isUnderground;
  // ── /s02:T ──
  if (isAudioActive()) {
    // ── audio:E ── the one reused state object; real metres only (VE and Master are not in any of these). No raycasts.
    const AS = audioState, ved = VERTICAL_EXAGGERATION;
    AS.x = camera.position.x; AS.z = camera.position.z; AS.y = camera.position.y / ved;
    AS.altM = surfaceYAtCamera !== null ? (camera.position.y - surfaceYAtCamera) / ved : camera.position.y / ved;
    AS.chalkDepthM = surfaceYAtCamera !== null ? (surfaceYAtCamera - chalkSurfaceY) / ved : 300;
    AS.sub = _submergedBlend;
    const _ws = waterSurfaceAt(camera.position.x, camera.position.z); // the water footprint (a bridge counts: its height above the water is hw)
    AS.inWater = _ws !== null && _ws !== undefined;
    AS.hw = AS.inWater ? AS.y - _ws / ved : 1e6; // the camera's height ABOVE the water, real metres (negative once below the surface)
    const me = camera.matrixWorld.elements, rl = Math.hypot(me[0], me[2]);
    if (rl > 1e-4) { AS.rx = me[0] / rl; AS.rz = me[2] / rl; }
    const _ped = modeSystem?.registry.activeId === 'pedestrian' ? modeSystem.registry.get('pedestrian') : null;
    AS.pedPhase = _ped ? _ped.audioPhase : 0;
    AS.mode = modeSystem?.registry.activeId ?? 'deity';
    AS.hour = sunSystem.hour;
    AS.greenery = 0; // audio.js overwrites it from the baked greenery mask (audio:F) once that is loaded
    updateAudio(dt, AS);
    // ── /audio:E ──
  }

  if (renderQualityMode === 'auto') {
    const ready = surfaceDataLoaded && !intro.isRunning() && !document.hidden &&
      (buildingsPath !== 'baked' || bakedBuilder?.isDone());
    if (ready) adaptiveQuality.update(dt * 1000, frameTime);
    else adaptiveQuality.reset(frameTime);
  }
  underwaterSurface.update(renderer,dt,(insideThames||deepWater?.active)?_submergedBlend:0);
  lakeInteriorMask.update(renderer,deepWater?.active);
  // ── s24:R ── last word on M25 culling, after fog and camera are final for
  // this frame: write any skipped chunk that could now show (fix round 1).
  if (motorwayGroup?.userData.revalidate) { camera.updateMatrixWorld(); motorwayGroup.userData.revalidate(camera); }
  // ── /s24:R ──
  // ── s16:R ── edgeLineSize: the beyond-edge lines read this frame's canvas height, taken before any name was written
  setLegibilityCssHeight(economies.on('edgeLineSize') && _s24LabelViewport ? _s24LabelViewport.h : null);
  // ── /s16:R ──
  // ── s21:L ── (profile C) Behind the opaque veil, while the gate is still loading or compiling shaders, the frame
  // is not seen: skip the render (458 ms of it before the veil). The gate's warm-up renders call the composer
  // themselves and upload everything the descent needs. A skipped frame invalidates the shadow cache, so the
  // first real frame draws its shadow map instead of being told it is unchanged since a frame never drawn.
  const s21BehindVeil = !intro.isBypassed() && !s21V2 /* s21:V2: no veil, the sky is watched */ && (openingGate.stage() === 'loading' || openingGate.stage() === 'compiling');
  if (s21BehindVeil) {
    shadowCache.invalidate();
    setLegibilityCssHeight(null);
  } else {
  // ── /s21:L ──
  phoneCityBatches?.prepare(bakedMeshes, bakedBuilder?.isDone() && !intro.isRunning());
  phoneLandmarkBatches?.prepare(landmarkGroup,bakedBuilder?.isDone() && !intro.isRunning(),getBuildingHeightScale());
  // Walking/skating revisit a small neighbourhood slowly. Surrender cold GPU
  // matrices there; fast flying keeps its cache to avoid repeated uploads.
  phoneCityBatches?.begin(!intro.isRunning(),camera,sunSystem.status.active,modeSystem?.registry.activeId==='pedestrian');
  phoneLandmarkBatches?.begin(!intro.isRunning());
  try {
  lakeInteriorMask.render(() => undergroundCull.render(economies.on('underAbove') ? s02CullMode : false, () => (s21V2Mask ? s21V2Mask.render(() => composer.render(dt)) : composer.render(dt)))); // s21:V2 (the mask) s02:T: 'full' exactly when _aboveGroundView, else 'lines' or null
  } finally { phoneCityBatches?.end(); phoneLandmarkBatches?.end(); }
  frameTimeReadout?.update(frameTime);
  // ── s16:R ──
  setLegibilityCssHeight(null);
  // ── /s16:R ──
  sampleCushion();
  // ── s21:L ──
  }
  // ── /s21:L ──
  requestAnimationFrame(tick);
}

// ── sprint:A1 ──
modeSystem = installModes({
  THREE, camera, controls, canvas: renderer.domElement, fpsControls,
  VE: VERTICAL_EXAGGERATION, masterHeight,
  getTerrainY: (x,z) => deepWater?.groundAt(x,z) ?? s02HiddenGround.terrainY(x,z), // s02:T: the hidden ground (identical to the raw sampler on the map)
  getStructuralY: s02HiddenGround.structuralY, // s02:T
  isSubmergedAt, waterSurfaceAt,
  // Both render paths: live 'buildings-*' tiles and baked 'baked-buildings-*'.
  getBuildingMeshes: () => (surfaceGeometryGroup?.visible
    ? surfaceGeometryGroup.children.filter(c => c.isInstancedMesh
      && (c.name?.startsWith('buildings-') || c.name?.startsWith('baked-buildings-')))
    : []),
  getHeightScale: getBuildingHeightScale,
  getMasterBus,
});
initSurfaceSources({ roads: () => roads, ground: () => surfaceTexState }); // audio:F: what is under the walker's feet (roads, baked greenery)
// ── /sprint:A1 ──
// D-058: the phone layout (mode bar, thumbstick, buttons) on touch devices only.
const touchUi = TOUCH_UI ? installTouchUi({ registry: modeSystem.registry, canvas: renderer.domElement,
  onLook: (dx, dy) => modeSystem.registry.look(dx, dy), getQuality: () => renderQuality.get() }) : null;
// ── sprint:A2 ──
// Pedestrian mode reads the tube network lazily (stations, platforms and the
// snapped tunnel centrelines); getters so it always sees the current snap.
modeSystem.ctx.tubeNetwork = {
  get branches() { return lineBranchCenterPts; },
  get stationLayers() { return lineShaftLayers; },
  // The rendered tunnels are twin bores this far either side of the centreline.
  get halfSpacing() { return twinTunnelsEnabled ? tunnelOffsetM : 0; },
};
// ── s25:C ── Balloon reads the thermal under each cumulus from here.
modeSystem.ctx.clouds = cloudSystem;
// ── /s25:C ──
// ── /sprint:A2 ──
// ── s30:P ──
// Pedestrian tunnel (D-041): the trains (their batches are drawn inside the
// walker's bore), TfL's ordered routes (the chooser's "towards X", pinned to
// the bundled data) and each line's colour.
modeSystem.ctx.trainSystem = trainSystem;
modeSystem.ctx.tubeRoutes = s30pTubeRoutes;
modeSystem.ctx.lineColour = (lineId) => lineColoursById.get(lineId);
// ── /s30:P ──
// ── s30:integrate ──
// The Pedestrian tunnel's portals come from Lane R's surface railway (each
// line's drawn open-air track, shared track included), not from the depth
// model, which draws most open-air Tube well underground.
modeSystem.ctx.surfaceRail = () => surfaceRail;
modeSystem.ctx.overgroundLinePaths = () => overgroundGroup?.userData?.linePaths ?? null;
// ── /s30:integrate ──
// ── s02:O ──
// The London Overground in the Pedestrian walk (D-048 item 5): every station a stop, changes to and from the Tube
// and DLR, the walk on the drawn track. Its branches and stations are built from the drawn track
// (src/modes/overground-network.js) and handed in through `tubeNetwork.overground`, never through
// lineBranchCenterPts or lineShaftLayers, which also feed tube snapping, hover and the station markers.
{
  const ogSource = createOvergroundNetworkSource({
    group: () => overgroundGroup, VE: VERTICAL_EXAGGERATION,
    getGroundY: (x, z) => getStructuralSurfaceY({ x, z }), getStructuralY: (x, z) => getStructuralSurfaceY({ x, z }),
  });
  let ogColoured = false;
  Object.defineProperty(modeSystem.ctx.tubeNetwork, 'overground', {
    enumerable: true,
    get() {
      const input = ogSource.input();
      if (!input) return null;
      if (!ogColoured) {
        ogColoured = true;
        for (const { id, colour } of overgroundGroup.userData.stationSets) {
          const n = parseInt(String(colour || '').replace('#', ''), 16);
          if (Number.isFinite(n)) lineColoursById.set(OG_PREFIX + id, n);   // the lining and the chooser resolve it like any line
        }
      }
      return input;
    },
  });
  modeSystem.ctx.tubeNetwork.overgroundReport = () => ogSource.report();
  modeSystem.ctx.overground = () => overgroundGroup;
  // TfL's route sequences for the six lines ("Line · towards X"), pinned to the bundled copy. Their own directory:
  // the Tube's index (route-sequence/index.json) makes this file build a Tube line for every entry.
  (async () => {
    try {
      const base = '/data/tfl/route-sequence-overground/';
      const index = await (await fetch(`${base}index.json`)).json();
      for (const [id, meta] of Object.entries(index.lines || {})) {
        const seq = await (await fetch(`${base}${meta.file}`)).json();
        const names = new Map();
        for (const sq of seq.stopPointSequences || []) for (const sp of sq.stopPoint || []) if (sp?.id && !names.has(sp.id)) names.set(sp.id, sp.name);
        s30pTubeRoutes.set(OG_PREFIX + id, { lineName: seq.lineName || id, orderedLineRoutes: seq.orderedLineRoutes || [], names });
      }
    } catch (err) {
      console.warn('[overground] route sequences', err);
    }
  })();
}
// ── /s02:O ──
// ── s01:P ──
// Pedestrian to the ends of the lines (D-042 item 1, D-043 item 4): in the open
// the walker is shown on the drawn track through the surface trains' mapping
// (src/surface-trains.js networkFor, placeAt, stockOf, ratio; run on the
// walker's own paths, src/modes/open-air-map.js), surface trains pass through
// it, and the walk holds at the M25 map edge.
modeSystem.ctx.surfaceTrains = () => surfaceTrains;
modeSystem.ctx.isInsideM25 = isInsideM25;
// ── /s01:P ──
// ── s02:T ──
// The walk no longer holds at the M25 (D-048 item 7): its map-edge predicate is the
// terrain grid's bounds inset 200 m (the seven termini beyond the ring are stops), and
// surface walking has a soft hold at the same box (src/modes/pedestrian.js).
modeSystem.ctx.insideWalkBounds = s02HiddenGround.insideWalkBounds;
Object.defineProperty(modeSystem.ctx, 'walkHoldBox', { get: () => s02HiddenGround.holdBox, enumerable: true, configurable: true });
// ── /s02:T ──
// ── s02:B ── The Pedestrian's contact, card and street exit read the station buildings through this getter
// (null until the data and the meshes exist). It is a function so a later swap is seen.
modeSystem.ctx.stationBuildings = () => {
  const idx = stationBuildingState.index, m = stationBuildingsMesh;
  if (!idx) return null;
  return { index: idx, mesh: m, siteKeyOf: s02bSiteKeyOf, stationExitPose: s02bStationExitPose, entrancesForBuilding: s02bEntrancesForBuilding,
    contactAt: (x, z, r) => idx.contactAt(x, z, r), distanceTo: (b, x, z) => idx.distanceTo(b, x, z), roofOf: (b) => m?.roofOf(b) ?? null };
};
// ── /s02:B ──
// ── s14:S ── Solid bridges and station buildings (D-053 item 8). The collision service reads three getters, so the
// Walker, the Drone and the Balloon collide with the 41 Thames bridges, the M25's crossings (the motorway while it is
// drawn, else the registry deck) and the station buildings through the calls they already make (src/modes/solids.js).
modeSystem.collision.setSolidSources({
  outlines: () => outlineBuildings,
  tideway: () => tidewayPlatforms,
  bridges: () => bridgesGroup,
  motorway: () => motorwayGroup,
  stationBuildings: () => (stationBuildingState.index && stationBuildingsMesh
    ? { index: stationBuildingState.index, meshes: stationBuildingsMesh, VE: VERTICAL_EXAGGERATION } : null),
});
// ── /s14:S ──
// ── s25:P ──
// Pedestrian underground (Lane P, Jordan's note 10): the inside of the walker's
// bore (tube-interior.js). Invisible until Pedestrian mode shows it; the map
// devices that cross a bore (crown ribbons, station markers, station shafts)
// are hidden only while it is shown and restored exactly when it hides.
modeSystem.ctx.tubeInterior = createTubeInterior({
  scene,
  camera, // inside, the camera sees the lining alone (other lines' bores cross it at interchanges)
  lineColour: (lineId) => lineColoursById.get(lineId),
  mapDevices: () => [...lineRibbonsById.values()].flat()
    .concat([...lineShaftLayers.values()].map(l => l.stationsLayer?.mesh).filter(Boolean))
    .concat(unifiedShaftLayer?.group ? [unifiedShaftLayer.group] : []),
});
// Station labels are HTML overlays, never occluded: inside the lining none is
// shown (s01:P; before, the walker's own line kept its own), exactly as the
// submerged shell hides them all (hideForWater below).
function s25InteriorHidesLabels(lineId) {
  const lid = modeSystem?.ctx.tubeInterior?.lineId;
  // ── s01:P ── every line's labels, the walker's own too: its own line's names
  // floated at the far end of the bore, drawn over the lining (sprint 30Sep26w report).
  return !!lid;
  // ── /s01:P ──
}
// ── /s25:P ──
// ── s30:P ──
// A tunnel mouth is drawn as daylight in the Sun slider's sky colour (linear;
// the slider never reaches night), so the opening matches the time of day.
modeSystem.ctx.tubeInterior.setDaylight(() => sunSystem.state.skyColor);
// ── /s30:P ──
// ── s14:P ──
// The player (D-053 items 2 to 4): the Quaternius mannequin as the Pedestrian's body above ground, drawn from
// over its shoulder, with its own planar shadow, jetpack flames and a rectangle the station-name hook can read.
// The model is fetched only after the opening has landed, so the opening's main-thread work does not grow, and
// the view stays first person until it has arrived (no stand-in).
const s14pSunDir = new THREE.Vector3();
const s14pPlayer = createPlayer({
  THREE, scene, masterHeight, collision: modeSystem.collision, isSubmergedAt,
  prepare: object => {
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(composer.readBuffer);
    try { return renderer.compileAsync(object, camera, scene); }
    finally { renderer.setRenderTarget(target); }
  },
  groundShadowLift: () => roads.group.visible ? ROAD_CLEARANCE_CANON : 0,
  distortNdc: (x, y) => lensSystem.distortNdc(x, y),
  sunInfo: () => {
    const L = atmosphereLights.sun;
    s14pSunDir.copy(L.position).sub(L.target.position).normalize();
    return { direction: s14pSunDir, strengthRatio: sunSystem.status.strength / SUN_CONFIG.shadowStrength, elevationDeg: sunSystem.state.elevationDeg };
  },
});
modeSystem.ctx.player = s14pPlayer;
// The lens as the modes use it: 22 mm in third person, the player's own (the HUD slider) otherwise. lens.js
// setFocalLength dollies the camera towards the (stale) OrbitControls target, hundreds of metres from a walker,
// so every change made by a mode puts the camera back where it was.
modeSystem.ctx.lens = {
  get: () => lensSystem.getFocalLength(),
  set: (mm) => {
    const px = camera.position.x, py = camera.position.y, pz = camera.position.z;
    lensSystem.setFocalLength(mm);
    camera.position.set(px, py, pz);
  },
  preferred: () => {
    const v = Number(document.getElementById('focalLength')?.value);
    return Number.isFinite(v) && v > 0 ? v : (prefs.focalLength ?? 30);
  },
};
// Station names hidden where the figure covers them: the function lane B's hook (stations.js
// addSurfaceLabelOccluder) takes. P does not register it; the integrator does.
const s14pLabelCover = createFigureLabelCover({ getFigureScreenRect: () => s14pPlayer.screenRect });
{
  const load = () => { s14pPlayer.load(); };
  const schedule = () => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(load, { timeout: 4000 });
    else setTimeout(load, 500);
  };
  // intro.run() may have fired its bypass event long before this block runs, so the phase is checked first.
  const ph = intro.getPhase();
  if (ph === 'done' || ph === 'bypassed') schedule();
  else window.addEventListener('ug:intro-done', schedule, { once: true });
}
// ── /s14:P ──
// ── s14:D ──
// The vehicles (D-053 items 2 and 3): the skateboard (its model is fetched the first time B is pressed, so the cold load
// fetches no extra file), the Drone and the Balloon seen from outside. They live under lane P's top-level `player` group
// and are built at their true size (D-039). The names hidden behind the Drone or the Balloon: s14dLabelCover, the same
// function shape as P's, for the integrator to register with lane B's hook (stations.js addSurfaceLabelOccluder).
const s14dVehicles = createVehicles({
  THREE, parent: s14pPlayer.group, ratio: () => masterHeight?.ratio ?? 1,
  distortNdc: (x, y) => lensSystem.distortNdc(x, y),
  loadGLTF: async (url) => {
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    return new GLTFLoader().loadAsync(url);
  },
});
modeSystem.ctx.vehicles = s14dVehicles;
const s14dLabelCover = createFigureLabelCover({ getFigureScreenRect: () => s14dVehicles.screenRect });
// ── /s14:D ──
// ── s14:I ── the seams between the sprint's lanes (integration, sprint 14Oct26w)
// Line of sight: the over-the-shoulder camera's segment test (lane P, collision.lineOfSight) also sees the solid
// bridges, M25 crossings and station buildings (lane S, collision.segmentHitsSolids), so it pulls in before them.
modeSystem.collision.setExtraSegmentHit((a, b) => modeSystem.collision.segmentHitsSolids(a, b));
// Label cover: a station name the figure (lane P), or the Drone or the Balloon (lane D), stands in front of is
// hidden for that frame, through lane B's hook (stations.js). Each rectangle is null in first person, so neither hides
// anything there; both run only for names that would otherwise show, above ground.
addSurfaceLabelOccluder(s14pLabelCover);
addSurfaceLabelOccluder(s14dLabelCover);
// Host hold (lane B) and the third-person camera (lane P): s14bHoldWalker moves the body out of a box-entrance host's square and
// writes the camera's x, z to it. Called after the modes had run, that put the camera inside the figure in third person (also after
// W was let go, and on the board). It now runs from the Pedestrian's update between the body's step and onFoot.postUpdate, so the
// rig places the camera from the held body and, in first person, the camera it writes is the one drawn (as before).
modeSystem.ctx.s14iHold = s14bHoldWalker;
// ── /s14:I ──

requestAnimationFrame(tick);

// Dev-only debug exposure for Playwright / console testing
if (import.meta.env.DEV) {
  // Measurement harnesses (scripts/measure-*.mjs) need Frustum/Matrix4/Sphere in
  // page scope to answer "how much is actually being drawn" — renderer.info
  // describes only the composer's final fullscreen pass and cannot.
  window.__ugTHREE = THREE;
  window.__ug = {
    undergroundCull, get aboveGroundView() { return _aboveGroundView; },
    getTerrainRiverBed,
    materialResistance, classifySubstrateAt, underwaterSurface, lakeInteriorMask,
    get parkLabelsGroup() { return parkLabelsGroup; },
    camera, controls, scene, lineShaftLayers, getTerrainMeshSurfaceY, getStructuralSurfaceY, VERTICAL_EXAGGERATION,
    masterHeight, miniMap, llToXZ, sim, getShareUrl, dlrProfile,
    setBuildingHeightScale, getBuildingHeightScale,
    // ── s25:S ──
    structureMorph, trueProportion: TrueProportion,
    // ── /s25:S ──
    // Buildings render path (06Sep26u): 'live' | 'baked'
    setBuildingsPath,
    get buildingsPath() { return buildingsPath; },
    get groundPath() { return groundPath; },
    get groundReady() { return surfaceDataLoaded; },
    get surfaceTexState() { return surfaceTexState; },
    get bakedStats() {
      return bakedBuilder
        ? { ...bakedBuilder.stats(), payloadBytes: bakedPayload?.bytes ?? 0, loadMs: bakedLoadMs }
        : null;
    },
    getChalkSurfaceY, CHALK_TOP_Y,
    trainSystem, composer, bloomPass, lensSystem, renderQuality, isAudioReady,
    adaptiveQuality, setRenderQualityMode,
    get renderQualityMode() { return renderQualityMode; },
    fpsControls, intro, landscapeLock, controlsGuide, readout,
    // ── s24:O ──
    openingGate,
    openingWork, // s21:L
    lateLayers, openingHooks, roads, // s21:L, s25:R
    // ── /s24:O ──
    // ── sprint:A1 ──
    get modes() { return modeSystem; },
    // ── /sprint:A1 ──
    // ── s14:P ──
    player: s14pPlayer, s14pLabelCover,
    // ── /s14:P ──
    // ── s14:D ──
    vehicles: s14dVehicles, s14dLabelCover,
    // ── /s14:D ──
    nearestThamesSegment, getZoneAt,
    isInThames,
    // Submerged regime (12Jul26u): shared inside-the-river predicate + signals.
    isSubmergedAt,
    WATER_TOP_Y,
    get submergedBlend() { return _submergedBlend; },
    get audio() { return audioDebug(); }, // audio:E dev handle
    get thamesInteriorShell() { return thamesMesh?.userData?.interiorShell ?? null; },
    get thamesMesh() { return thamesMesh; },
    get overground() { return overgroundGroup; },
    // ── s30:R ──
    get surfaceRail() { return surfaceRail; },
    // ── /s30:R ──
    // ── s30:T ──
    get surfaceTrains() { return surfaceTrains; },
    // ── /s30:T ──
    water: getWaterTuningSurface(),
    get waterParams() { return getWaterTuningSurface().params; },
    setWaterParams: (next) => getWaterTuningSurface().setWaterParams(next),
    // D-002 substrate speed multiplier — read live, settable by a later wave
    // (chalk slowdown) to throttle movement through dense strata.
    get substrateSpeedFactor() { return substrateSpeedFactor; },
    set substrateSpeedFactor(v) { substrateSpeedFactor = v; },
    // Item B clarity signals (read-only) + runtime-tunable ramps.
    get clayLift() { return _clayLift; },
    get chalkClarity() { return _chalkClarity; },
    get clayClarityRamp() { return _clayClarityRamp; },
    set clayClarityRamp(v) { _clayClarityRamp = Math.max(1, v); },
    get chalkClarityRamp() { return _chalkClarityRamp; },
    set chalkClarityRamp(v) { _chalkClarityRamp = Math.max(1, v); },
    // Item C: live station-label policy snapshot (surface cutoff/fade, priority
    // distance multipliers, declutter cell size) — for specs and tuning.
    get labelPolicy() { return getLabelPolicy(); },
    // Infra haze strength (read-only) — driven by updateEnvironment each tick;
    // 1 in clay underground, 0 above ground / outside the disc / inside chalk.
    get infraHazeStrength() { return getInfraHazeStrength(); },
    cushionLuma: { sample: sampleCushion, reset: resetCushion, state: _cushionState },
    // formatInfraTooltip is closure-scoped to the tooltip block (~L1714-2268).
    // _formatInfraTooltipRef is assigned from inside that block and read via
    // this getter so it lands on __ug after init order resolves.
    get formatInfraTooltip() { return _formatInfraTooltipRef; },
    // Getters so live values are read (set after async loading)
    get unifiedShaftLayer() { return unifiedShaftLayer; },
    get lineCenterPoints() { return lineCenterPoints; },
    get lineBranchCenterPts() { return lineBranchCenterPts; },
    // Crown ribbon registry (Item A) — colour ribbon + optional casing per line.
    get lineRibbonsById() { return lineRibbonsById; },
    // Exposed so specs can force a tube rebuild and assert ribbon bookkeeping
    // (idempotent; runs in normal boot whenever terrain + network both load).
    snapAllTubesToTerrain,
    get thamesProfileSampler() { return thamesProfileSampler; },
    get bridgesGroup() { return bridgesGroup; },
    get bridgeRegistry() { return bridgesGroup?.userData?.registry ?? new Map(); },
    get surfaceLoaderStats() { return getSurfaceLoaderStats(); },
    getSurfaceTileStates, // s24:O
    get surfaceGeometryGroup() { return surfaceGeometryGroup; },
    get landmarkGroup() { return landmarkGroup; },
    get airportsGroup() { return airportsGroup; },
    get airportInitError() { return airportInitError; },
    get airportDockGroup() { return airportDockGroup; },
    get airportDockInitError() { return airportDockInitError; },
    getAirportDockInfo, getAirportDockSurfaceY,
    phoneCityBatches, phoneLandmarkBatches,
    get motorwayGroup() { return motorwayGroup; },
    get motorwayInitError() { return motorwayInitError; },
    // ── sprint:F ──
    get flightsGroup() { return flightsGroup; },
    get flightsInitError() { return flightsInitError; },
    // ── /sprint:F ──
    getTerrainBounds,
    get arrivalCosts() { return arrivalCosts.slice(); },
    clearArrivalCosts() { arrivalCosts.length = 0; },
    // Sum of populated instance counts across all per-tile building InstancedMeshes.
    // This is what the Phase 0b fix actually guards: tiles can be `state='loaded'`
    // yet render zero buildings if the dedup Set rejects them. Assert against this
    // getter (not stats.loaded) to catch the zero-render regression.
    get buildingInstanceCount() {
      if (!surfaceGeometryGroup) return 0;
      let total = 0;
      // Counts BOTH render paths. The live path names its meshes
      // 'buildings-<tile file>' and the baked path 'baked-buildings-<index>';
      // the two prefixes are deliberately non-overlapping, because
      // clearLiveBuildingMeshes() distinguishes them by exactly this test and
      // must never sweep away the baked set.
      surfaceGeometryGroup.traverse((obj) => {
        if (!obj.isInstancedMesh || !obj.name) return;
        if (obj.name.startsWith('buildings-') || obj.name.startsWith('baked-buildings-')) {
          total += obj.count;
        }
      });
      return total;
    },
  };
  // ── sprint:integrate ──
  window.__ug.getFlightWind = getFlightWind;
  window.__ug.getSurfaceWind = getSurfaceWind;
  // ── /sprint:integrate ──
  // ── sprint:C ──
  Object.defineProperty(window.__ug, 'deepWater', { get: () => deepWater, enumerable: true });
  Object.defineProperty(window.__ug, 'outlines', { get: () => outlineBuildings, enumerable: true });
  Object.defineProperty(window.__ug, 'seaLife', { get: () => seaLife, enumerable: true });
  // ── /sprint:C ──
  // ── s25:W ──
  Object.defineProperty(window.__ug, 'tidewayPlatforms', { get: () => tidewayPlatforms, enumerable: true });
  window.__ug.getSewerRoutes = getSewerRoutes;
  window.__ug.getAirportDockBedY = getAirportDockBedY;
  // ── /s25:W ──
  // ── s30:P ──
  window.__ug.tflStats = tflStats;
  // ── /s30:P ──
  // ── s02:T ──
  // Lines to their termini (DEV): the hidden ground, the corridor (wait for corridor.ready) and the per-frame regime.
  Object.defineProperty(window.__ug, 'termini', { get: () => ({ hiddenGround: s02HiddenGround, corridor: s02Corridor, regime: s02Regime }), enumerable: true });
  // ── /s02:T ──
  // ── s24:R ──
  window.__ug.economies = economies;
  window.__ug.trainBatchStats = trainBatchStats;
  window.__ug.doubleSideSplit = doubleSideSplit;
  window.__ug.shadowCache = shadowCache;
  window.__ug.trainPoseStats = trainPoseStats; // s16:R: posed / reused / hidden / culled, for the trainCull checks
  window.__ug.isShown = isShown;
  // ── /s24:R ──
  // ── s02:B ──
  Object.defineProperty(window.__ug, 'stationBuildings', { enumerable: true, get: () => ({
    get ready() { return !!stationBuildingsMesh; },
    get data() { return stationBuildingState.index?.json ?? null; },
    get index() { return stationBuildingState.index; },
    get meshes() { return stationBuildingsMesh; },
    siteKeyOf: s02bSiteKeyOf, stationExitPose: s02bStationExitPose, entrancesForBuilding: s02bEntrancesForBuilding,
    contactAt: (x, z, r) => stationBuildingState.index?.contactAt(x, z, r) ?? null,
    hidden: stationBuildingState.hidden,
    get roundelsVisible() { return !!stationBuildingsMesh?.roundels.visible; },
    setRoundelsVisible: (v) => stationBuildingsMesh?.setRoundelsVisible(v),
    labelAnchor: (n) => stationBuildingsMesh?.labelAnchor(n) ?? null,
    get stats() { return stationBuildingsMesh?.stats ?? null; },
    // s02:I (integration): the exit audit's assert-mode interface (lane F, tests/station-exit-audit.spec.js): every site key,
    // a site's footprint ring, and the point of its building nearest the site's exit, so the audit's "near" and "facing" read
    // the building itself (a terminus's centroid lies far inside it), as the audit's own comment defines them.
    get keys() { const j = stationBuildingState.index?.json; return j ? Object.keys(j.sites) : null; },
    footprintOf: (key) => { const idx = stationBuildingState.index, b = idx?.buildingForSite(key); return b ? idx.items.find(it => it.building === b)?.ring ?? null : null; },
    centreOf: (key) => {
      const idx = stationBuildingState.index, b = idx?.buildingForSite(key), e = b?.exit, ring = b ? idx.items.find(it => it.building === b)?.ring : null;
      if (!ring || !e) return null;
      let best = null;
      for (let i = 0, n = ring.length; i < n; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % n], vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz || 1e-12;
        const t = Math.max(0, Math.min(1, ((e.x - ax) * vx + (e.z - az) * vz) / l2)), x = ax + vx * t, z = az + vz * t, d = Math.hypot(e.x - x, e.z - z);
        if (!best || d < best.d) best = { x, z, d };
      }
      return { x: best.x, z: best.z };
    },
  }) });
  // ── /s02:B ──
}
