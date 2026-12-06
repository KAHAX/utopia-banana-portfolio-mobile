import { GodRaysPass } from './god-rays.js';
import {createDayNight} from './day-night.js';
let dayNight=null;
import {beginStartup,runBatches} from './startup.js';
import { QUALITY } from './mobile-quality.js';
import {createRadioInsertion} from './radio-insertion.js';
import {createCollection} from './collection.js';
let collection=null,collectionTape=null;
import {loadGuiguiAssets} from './guigui-rig.js';
import {createGuigui} from './guigui.js';
import {createGuiguiSceneAdapter} from './guigui-scene.js';
let guigui=null,guiguiFlap=null,guiguiFlapClose=null;
import { initialPixelRatio, createAdaptiveResolution } from './adaptive-resolution.js';
import {createSnowLife,loadSnowLifeAsset} from './snow-life.js';
import { createWeather } from './weather.js';
import {weatherScore} from './weather-score.js';
let weather;
import {radioMusic} from './background-music.js';
import {loadStreetProps,loadStreetPropsAsset} from './street-props.js';
import { wireSceneReset } from './scene-reset.js';
import { sounds } from './sounds.js';
import { createStreetLife } from './street-life.js';
/**
 * main.js — 自动作品机 / the portfolio.
 *
 * A floating island, one vending machine, one lamp, one mailbox, and a night
 * that never ends.  The visitor walks up to the machine, feeds it a coin,
 * opens its catalogue, watches a product drop into their hands, and — if they
 * look to the right — finds a letter in the postbox.
 *
 * Three rules run through the whole file:
 *
 *  1. One table, not four branches.  Every mode says what it shows, what can
 *     be clicked, what is in focus and how blurred the picture is — all in
 *     STAGE below.  The click handler, the hover handler and the prompt
 *     handler all read from that one table, so they cannot disagree.
 *
 *  2. Nothing pops.  The camera never jumps unless it was asked to, and every
 *     long animation carries a token, so leaving a state cancels what was in
 *     flight instead of letting it fire later into a scene that has moved on.
 *
 *  3. The chalk notes are objects in the street, not a DOM layer.  Every hint
 *     in the diorama is a real 3D drawing that leans, catches the bloom and
 *     keeps pointing at the thing it is talking about.
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FilmGrade } from './film-grade.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import layout from './layout.json';
import manifest from './manifest.json';
import { loadWorld, buildEnvironment, buildEnvMap, makeIdle } from './world.js';
import {
  buildProducts, createHero, createCoin, buildEnvelope, advanceQueue, resetQueue,
} from './goods.js';
import { createPrompts } from './prompt3d.js';
import { OverlayPass } from './overlaypass.js';
import { buildLampGlow } from './haze.js';
import * as T from './textures.js';
import { COLS, PRICE, CATEGORIES, WORKS, PROFILE, workAt, worksOf } from './data.js';
import { DofShader } from './dof.js';
import { createDiag } from './diag.js';
import { createFrameGate } from './framegate.js';
import { createOpening } from './product-opening.js';
import { buildRainStreet } from './rain-street.js';
import { createIslandReveal } from './island-reveal.js';
import { setIslandWeather } from './island-material.js';
import { createAchievements } from './achievements.js';
import { createWeatherToggle } from './weather-toggle.js';
import { createMobilePerf } from './mobile-perf.js';
import { downscaleMobileTextures, applyMobileShelfLOD, applyMobileWorldLOD } from './mobile-lod.js';
let rainStreet, islandReveal, letterKey, streetProps, achievements, weatherToggle, mobilePerf, daylightRays;
import { localVertices, envelopeDock, productTransit } from './transit.js';

/** the .blend's own object names, as measured by the exporter */
const ROLE = manifest.roles;

const $ = (s) => document.querySelector(s);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInCubic = (t) => t * t * t;
const easeOutBack = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);

const SLOT_LETTERS = ['A', 'B', 'C', 'D', 'E'];

/** scratch vectors, so the frame loop does not allocate */
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3();
const _bb = new THREE.Box3();

/* ============================================================== camera rig */

/**
 * The camera is a point on a sphere around a target.
 *
 * `theta` is the turn around the vertical axis — 0 looks straight at the
 * front of the machine — and `phi` is the tilt: pi/2 is level with the
 * target, less looks down on it.
 *
 *   x = target.x + r·sinφ·sinθ
 *   y = target.y + r·cosφ
 *   z = target.z + r·sinφ·cosθ
 */
const cam = {
  tgt: new THREE.Vector3(),
  r: 10.4,
  theta: -0.555,
  phi: 1.30,
};

/**
 * The framings the site knows.
 *
 * `fit` is the width of the world that has to be visible at the target plane;
 * the radius is worked out from it, so the machine and the postbox stay in
 * frame on a phone as well as on a wide monitor.  `r` alone is used when the
 * framing is about a single object rather than a view of the street.
 */
const VIEWS = {
  home: QUALITY.mobile ? {
    key: 'home',
    // Mathematically centered on the floating island & laser axis (0, y, 0); closer so the pipe sits cleanly near the bottom.
    tgt: [0, 1.02, 0], theta: -0.50, phi: 1.300,
    fit: 3.92, rMin: 7.1, rMax: 9.0,
  } : {
    key: 'home',
    // Mathematically centered on the floating island & laser axis (0, y, 0).
    tgt: [0, 1.20, 0], theta: -0.555, phi: 1.300,
    /* the width of the world that has to be visible at the machine's own plane.
       It was 7.2, which left the machine a long way off on a tablet held
       upright: the picture was showing the whole island and the machine was
       a small thing in the middle of it.  At 4.8 the eye stands where it
       stands on a wide monitor, and the machine is the nearer of the two. */
    fit: 4.8, rMin: 9.4, rMax: 12.0,
  },
  machine: QUALITY.mobile ? {
    key: 'machine',
    // Closer portrait framing on the vending machine; tilting the phone right reveals the mailbox for tapping.
    tgt: [-0.26, 1.28, 0.36], theta: 0, phi: 1.498,
    fit: 1.62, fitH: 1.82, rMin: 2.80, rMax: 4.10,
  } : {
    key: 'machine',
    /* the frame is wide enough to keep the postbox in sight on the right:
       hovering it is how the visitor finds the other half of the site */
    tgt: [-0.18, 1.30, 0.30], theta: 0, phi: 1.498,
    fit: 2.90, fitH: 1.75, rMin: 2.60, rMax: 6.00,
  },
  showcase: QUALITY.mobile ? {
    key: 'showcase',
    // Slightly lower target shifts the 3D product cleanly into the upper-center above the bottom mobile card.
    tgt: [-0.28, 1.06, 0.42], theta: 0, phi: 1.500,
    r: 2.15,
  } : {
    key: 'showcase',
    tgt: [-0.28, 1.22, 0.42], theta: 0, phi: 1.500,
    r: 1.90,
  },
  flap: {
    key: 'flap',
    tgt: [-0.31, 0.66, 0.56], theta: 0, phi: 1.500,
    r: 0.95,
  },
  mailbox: {
    key: 'mailbox',
    /* the postbox is the subject of this framing: the eye is put on it and
       turned well round to the side, so the slot and the letter in it read,
       and the vending machine's window comes into the picture as well with
       the goods on the shelves in it. */
    /* the whole rig is slid a step along the street to the left, the way an
       eye moves when it walks past a thing: the machine's cut-off front comes
       fully into the picture, and the postbox slides over towards the right
       of it.  The turn of the eye is left as it was. */
    tgt: [0.706, 1.00, 0.417], theta: 0.795, phi: 1.462,
    /* the eye stands a little further back than it used to: the postbox then
       sits in its street instead of filling the frame, and the machine's
       shelves come in beside it */
    fit: 1.73, fitH: 1.55, rMin: 1.20, rMax: 4.20,
  },
  letter: {
    key: 'letter',
    tgt: [1.01, 1.10, 0.24], theta: 0.20, phi: 1.480,
    r: 1.05,
  },
};

/* `?cam=theta,phi,fit,tx,ty,tz` — a framing to try out on the postbox */
const camTry = new URLSearchParams(location.search).get('cam');
if (camTry) {
  const n = camTry.split(',').map(Number);
  if (n.length >= 6 && n.every(Number.isFinite)) {
    VIEWS.mailbox = {
      ...VIEWS.mailbox,
      theta: n[0], phi: n[1], fit: n[2],
      tgt: [n[3], n[4], n[5]],
    };
  }
}

/** how far the visitor may turn the diorama on the home page */
const TURN_MIN = -1.12;
const TURN_MAX = 1.12;
const TILT_MIN = 0.88;
const TILT_MAX = 1.52;
/** and how far the wheel may pull the camera in or out */
const ZOOM_MIN = QUALITY.mobile ? 0.62 : 0.82;
const ZOOM_MAX = 1.22;

/** the distance the product is held at while it is being looked at */
const SHOWCASE_DIST = 1.42;
/** the machine's front plane — the side of the box that is "the front" */
const MACHINE_FRONT_Z = 0.575;

/**
 * The postbox's mouth, measured off the model.
 *
 * The letter is 224 mm wide and 186 mm long, and it leans back into the
 * slot with its painted face towards the street.  The slot is 252 mm wide:
 * its sill is at y = 1.088, its back at y = 1.147, and the mouth itself is
 * the plane z = 0.348.  The letter is placed by these numbers and not by
 * eye, so that it goes into the hole *through* the hole and never through
 * the metal underneath it.
 */
const SLOT = {
  mouthZ: 0.348,   // the plane the mouth is in
  sillY: 1.088,    // the bottom of the opening
  backY: 1.147,    // the top of the opening
  crossY: 1.113,   // where the letter should cross the mouth
  proud: 0.034,    // and how far its lower edge stands proud of the metal
};

/** how far the letter is held in front of the lens when it is being read */
const LETTER_DIST = 0.78;
const LETTER_DIST_CLOSE = 0.50;
/* the letter is held a little to the left of the middle of the picture: the
   profile panel lives on the right, and the letter should sit clear of it */
const LETTER_SHIFT = -0.02;
/* the profile panel and the air around it, in css pixels */
const PANEL_W = 386;
/* ---- the tablet layout ------------------------------------------------
   Below this width the profile is a strip along the bottom of the picture
   instead of a panel at the side.  The letter then has to be read in the
   space above that strip: it is held in the middle of the picture, a little
   higher up, and further from the lens — at the old distance it is wider
   than the screen and the strip cuts it in half. */
const TABLET_W = 900;
const LETTER_DIST_CLOSE_TAB = 0.70;
const LETTER_ANCHOR_Y_TAB = 0.33;
/* the letter is 224mm across — half of it, for the arithmetic below */
const LETTER_HALF_W = 0.112;
/* how far the letter may be tipped towards and away from the eye.  It is a
   sheet of paper: tipped too far it would show its back, and a letter is
   meant to be read, not turned over. */
const LETTER_PITCH = 0.30;
/* the layer the letter is kept on while it is being read.  The picture is
   blurred as one piece and the letter is drawn on top of it, sharp — so the
   blur never has to know where the letter is or which way it is turned. */
const LETTER_LAYER = 1;

/* ================================================================== state */

/**
 * The one table the whole site reads from.
 *
 * `prompt`  the chalk note that is showing in this stage
 * `hits`    what the pointer can reach
 * `focus`   what the lens is focused on
 * `dof`     how blurred the rest of the picture is
 * `screen`  what the machine's LCD is showing
 *
 * The click handler, the hover handler and the prompt handler all ask this
 * table instead of each keeping its own copy of the truth.
 */
const STAGE = {
  home: {
    prompt: 'start', hits: ['coin', 'screen', 'mailbox', 'machineFront'],
    focus: 'scene', dof: 0, screen: 'standby', drag: 'orbit',
  },
  machine: {
    prompt: 'coin', hits: ['coin', 'mailbox'],
    focus: 'machine', dof: 1, screen: 'insert', drag: null,
  },
  picking: {
    prompt: 'work', hits: ['screen', 'mailbox'],
    focus: 'machine', dof: 1, screen: 'grid', drag: null,
  },
  dispense: {
    prompt: null, hits: [],
    focus: 'hero', dof: 0.92, screen: 'selected', drag: null,
  },
  showcase: {
    prompt: null, hits: ['hero'],
    /* the product is the only sharp thing in the picture: the machine behind
       it goes soft, so the eye has nowhere else to go */
    focus: 'hero', dof: 1.0, dofUniform: true, screen: 'selected', drag: 'product',
  },
  slides: {
    prompt: null, hits: ['hero'],
    focus: 'hero', dof: 1.0, dofUniform: true, screen: 'selected', drag: 'product',
  },
  returning: {prompt:null,hits:[],focus:'machine',dof:1,screen:'selected',drag:null},
  mailbox: {
    prompt: 'resume', hits: ['mailbox', 'envelope', 'machineFront'],
    focus: 'mailbox', dof: 1, screen: 'standby', drag: null,
  },
  profile: {
    prompt: null, hits: ['envelope'],
    focus: 'envelope', dof: 1, screen: 'standby', drag: 'letter',
    /* The letter is being read, so it is the only sharp thing in the picture.
     * The whole picture behind it is blurred as one piece, and the letter is
     * drawn on top of the blur — so the postbox, the street and the sky all
     * fall away together, and nothing about the blur moves when the letter
     * is turned. */
    dofUniform: true, dofMax: 2.1,
  },
};

const S = {
  mode: 'home',
  view: 'home',
  paid: false,
  busy: false,
  selected: null,       // {r, c}
  products: null,       // { slots, order }
  hero: null,
  heroWork: null,
  heroCode: null,
  heroSlot: null,
  heroBase: null,       // where the product rests in the middle of the frame
  heroRect: null,       // where it stands on the screen, over the deck
  heroMix: 0,           // 0 = middle of the frame, 1 = top-left corner
  heroCorner: null,     // where the product stands while the deck is open
  heroScale0: 0.35,     // the product's own size, before it is brought close
  heroUnitH: 0.4,       // the product's own height, so the corner copy can be fitted
  heroUnitW: 0.3,       // and its width, so it can sit on a corner square
  heroPose: { yaw: -0.30, pitch: -0.22, vel: 0 },
  heroFade: 0,
  heroRig: null,
  flap: null,
  flapRest: 0,
  flapState: { phase: 'closed', t: 0, start: 0 },
  heroClear: true,      // is the product out of the retrieval door?
  envelope: null,
  envState: 'gone',     // in | out | center | gone
  envHome: null,
  envOut: null,
  envMix: 0,
  envRot: new THREE.Euler(),
  envYaw: 0,
  envVel: 0,
  envPitch: 0,        // the tip towards and away from the eye, from the drag
  envPitchVel: 0,
  envScale: 1,          // the wheel's grip on the letter, once it is out
  ticker: [],           // the scrolling line of type on the machine's shoulder
  hoverMail: false,
  hoverMachine: false,
  anim: null,
  viewObj: null,        // the framing the camera is in, for the wheel
  zoom: 1,              // how far the wheel has pulled the lens in or out
  zoomVel: 0,           // and how fast that pull is still going
  follow: null,         // { pos: Vector3, weight }
  seq: 0,               // the token every long animation carries
  uiDirty: true,
  focus: new THREE.Vector2(0.5, 0.5),
  focusWant: new THREE.Vector2(0.5, 0.5),
  dofWant: 0,
  /* How much of the picture falls away as one piece instead of away from the
     focus point.  It is a slide, not a step: the picture has to go soft while
     the letter is on its way to the middle of the frame. */
  dofFlat: 0,
  dofFlatWant: 0,
  /* is the letter on its own layer, drawn on top of the blur? */
  letterOnLayer: false,
  slides: { pages: [], index: 0, data: null },
};

/** the things the pointer can reach, by kind */
const HITS = {
  coin: [],
  screen: [],
  mailbox: [],
  machineFront: [],
  envelope: [],
  hero: [],
};

let scene, camera, renderer, composer, bloomPass, smaaPass, filmGradePass, dofPass, dofPassVertical, letterPass, notePass, world, env, idle, prompts;
/** the mixer that plays the cat and the bird */
let mixer = null;
let streetLife = null;
/* the camera without the mouse parallax — the chalk notes are measured
   through it, so they do not slide around when the pointer moves */
let anchorCam = null;
let raycaster, pointer;
let parallax = { x: 0, y: 0, tx: 0, ty: 0 };
/** the inertia of a flick: angular velocity, rad/s */
const spin = { theta: 0, phi: 0 };
let shadowsDirty = true;

/* --- how much picture the machine can afford --------------------------- */

/* DOM labels and slides stay sharp while the 3D buffers scale down. */
const MIN_SCALE = 0.45;
/* The device pixel ratio.  Decided once, at startup, and never changed again:
   three's renderer.setPixelRatio() re-allocates the canvas's drawing buffer,
   and a re-allocated drawing buffer is exactly what the compositor turns into
   a black rectangle.  See setRenderScale(). */
let curDpr = 1;
/* The resolution of the post-processing chain.  This one is allowed to move:
   it costs the picture sharpness, not the canvas. */
let renderScale = QUALITY.initialScale;
/* `?adapt=dpr` turns the old way back on: the device pixel ratio moves, and
   the canvas is re-allocated with it.  It is here so the two ways can be
   compared in one build, with one probe — not for use. */
const ADAPT_DPR = new URLSearchParams(location.search).get('adapt') === 'dpr';
let frameMs = 16, legacyAdaptClock = 0;
const adaptiveResolution = createAdaptiveResolution(renderScale);

let contextLosses = 0;
let dprLocked = false;
let frameCount = 0;
/* the last viewport the scene was drawn into — see the frame loop */
const _vp = new THREE.Vector4();
let lastVpX = -1, lastVpY = -1, lastVpW = -1, lastVpH = -1;
/* the diagnostic probe — see src/diag.js.  Null until the renderer exists. */
let diag = null;

/** Resize only off-screen buffers; the visible canvas remains allocated.
 * Called immediately before rendering, never from pointer event handlers. */
function setRenderScale(s) {
  if (dprLocked) return;
  const next = Math.max(MIN_SCALE, Math.min(1, s));
  if (Math.abs(next - renderScale) < 0.001) return;
  renderScale = next;
  /* Only the off-screen render targets are thrown away and made again.  They
     are never on the screen, so the compositor never sees them. */
  diag?.note(`SCALE ${renderScale.toFixed(2)} — 后期链重分配（画布不动）`);
  composer.setPixelRatio(curDpr * renderScale);
}

/**
 * The old way, kept for the A/B only.
 *
 * It moves the device pixel ratio, and three's setPixelRatio() re-allocates
 * the canvas's drawing buffer with it — which is the thing that puts a black
 * rectangle on the screen.  `?adapt=dpr` turns this on so the two can be
 * compared side by side in one build.
 */
function setDprLegacy(pr) {
  if (dprLocked) return;
  const cap = initialPixelRatio(window.innerWidth, window.innerHeight, window.devicePixelRatio, QUALITY);
  const next = Math.max(1.0, Math.min(cap, pr));
  if (Math.abs(next - curDpr) < 0.02) return;
  curDpr = next;
  diag?.note(`DPR ${curDpr.toFixed(2)} — 画布与后期链重分配（旧路径）`);
  renderer.setPixelRatio(curDpr);
  composer.setPixelRatio(curDpr);
  composer.setSize(window.innerWidth, window.innerHeight);
}

/** give pixels back — the chain's resolution, or (for the A/B) the canvas's */
function adaptQuality(rawMs) {
  const isBusy = !!S.anim || !!S.heroScreenFlight || dragging || tweens.length > 0;
  if (mobilePerf) {
    mobilePerf.sample(rawMs, { busy: isBusy });
    return;
  }
  if (ADAPT_DPR) {
    legacyAdaptClock += rawMs / 1000;
    if (legacyAdaptClock < .75) return;
    legacyAdaptClock = 0;
    if (frameMs > 26) setDprLegacy(curDpr - 0.2);
    else if (frameMs < 14) setDprLegacy(curDpr + 0.1);
    return;
  }
  const next = adaptiveResolution.sample(rawMs, {
    // Defer allocations during direct manipulation/short state transitions,
    // but continue adapting in picking, showcase, slides and mailbox views.
    busy: isBusy,
    targetMs: frameCap ? 1000 / frameCap : 1000 / 60,
  });
  if (next !== null) setRenderScale(next);
}
let pendingSnap = null;
let pendingSnap2 = null;

const STILL = new URLSearchParams(location.search).has('still');
const PROBE = new URLSearchParams(location.search).get('probe');

/**
 * `?fx=` — turn the pipeline down, one layer at a time.
 *
 *   flat      no tone mapping
 *   nodof     no defocus
 *   nobloom   no bloom
 *   noshadow  no shadows
 *   noblur    no CSS backdrop blur (the usual suspect: a backdrop filter
 *             sitting on a WebGL canvas that repaints every frame)
 *   stats     frame rate in the corner
 *   safe      all of the above at once
 *
 * `?fx=nodof,nobloom` switches off two layers.
 */
const FX = (new URLSearchParams(location.search).get('fx') || '')
  .split(',').map((s) => s.trim()).filter(Boolean);
const fxOff = (k) => FX.includes(k) || FX.includes('safe');
/* The .blend is rendered with AgX at +0.5 EV — the same curve, the same
   exposure, so the web lands on the same colours.  It is asked of every
   canvas on the page, the street and the little one the product stands in. */
const FLAT = new URLSearchParams(location.search).has('flat') || fxOff('flat');

/* ================================================================= tweens */

/**
 * Every long animation is a tween with a tag.
 *
 * The tag is how a state change cancels what was in flight: leaving a stage
 * drops the tweens that belong to it, so nothing fires half a second later
 * into a scene that has already moved on.
 */
const tweens = [];
function tween(dur, fn, ease = easeInOutCubic, done = null, tag = null) {
  /* The clock is the wall clock, not the frame clock: a page that is only
     drawing a couple of frames a second — a background tab, a panel that is
     not on screen — still finishes the move in the time it was promised. */
  const w = { start: performance.now(), dur: dur * 1000, fn, ease, done, tag };
  tweens.push(w);
  return w;
}
function cancelTweens(tag) {
  if (tag === 'coin') hideCoin();
  for (let i = tweens.length - 1; i >= 0; i--) {
    if (tweens[i].tag === tag) tweens.splice(i, 1);
  }
}
function tickTweens() {
  const now = performance.now();
  for (let i = tweens.length - 1; i >= 0; i--) {
    const w = tweens[i];
    const k = clamp((now - w.start) / w.dur, 0, 1);
    w.fn(w.ease(k), k);
    if (k >= 1) {
      tweens.splice(i, 1);
      if (w.done) w.done();
    }
  }
}

/* ============================================================ camera maths */

/**
 * The radius a framing needs, so the world it has to show actually fits.
 *
 * `fit` is the width that has to be visible and `fitH` the height; whichever
 * asks for more room wins, so the machine is never cut off at the top and
 * the postbox never slides off the side.
 */
function radiusFor(v) {
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  let r = 0;
  if (v.fit) r = Math.max(r, (v.fit / 2) / (half * Math.max(camera.aspect, 0.35)));
  if (v.fitH) r = Math.max(r, (v.fitH / 2) / half);
  if (!r) return v.r;
  return clamp(r, v.rMin ?? 1, v.rMax ?? 99);
}

/** the world point the given spherical state looks at */
function camPosition(state, out = new THREE.Vector3()) {
  const sp = Math.sin(state.phi);
  return out.set(
    state.tgt.x + state.r * sp * Math.sin(state.theta),
    state.tgt.y + state.r * Math.cos(state.phi),
    state.tgt.z + state.r * sp * Math.cos(state.theta),
  );
}

/**
 * Move to a framing.
 *
 * The turn is interpolated the short way round, so arriving at the machine
 * from the left does not spin the whole diorama through the back.
 */
function flyTo(v, dur = 1.4) {
  if (!v) return;
  let dTheta = v.theta - cam.theta;
  while (dTheta > Math.PI) dTheta -= Math.PI * 2;
  while (dTheta < -Math.PI) dTheta += Math.PI * 2;

  S.anim = {
    from: { tgt: cam.tgt.clone(), r: cam.r, theta: cam.theta, phi: cam.phi },
    to: {
      tgt: new THREE.Vector3(...v.tgt),
      r: radiusFor(v),
      theta: cam.theta + dTheta,
      phi: v.phi,
    },
    /* the wall clock again: the move takes the time it was promised even if
       the page is only drawing a frame now and then */
    start: performance.now(), dur: dur * 1000,
  };
  S.view = v.key || null;
  S.viewObj = v;
  S.zoom = 1;
  S.uiDirty = true;
}

/** put the camera somewhere without moving it there */
function jumpTo(v) {
  if (!v) return;
  cam.tgt.set(...v.tgt);
  cam.r = radiusFor(v);
  cam.theta = v.theta;
  cam.phi = v.phi;
  S.view = v.key || null;
  S.viewObj = v;
  S.anim = null;
  S.zoom = 1;
  S.zoomVel = 0;
  S.uiDirty = true;
}

/**
 * The world point that lands on a given pixel of the screen.
 *
 * The product has to fly to the top-left corner of the picture, but the
 * picture is a projection — so the corner is turned back into a place in the
 * street, at whatever distance the object already is.
 */
function screenToWorld(sx, sy, dist, out = new THREE.Vector3(), camObj = camera) {
  const w = window.innerWidth, h = window.innerHeight;
  camObj.getWorldDirection(_v1);
  _v2.crossVectors(_v1, camObj.up).normalize();
  _v3.crossVectors(_v2, _v1).normalize();
  const viewH = 2 * Math.tan((camObj.fov * Math.PI) / 360) * dist;
  const viewW = viewH * (w / h);
  const ox = ((sx - w / 2) / w) * viewW;
  const oy = -((sy - h / 2) / h) * viewH;
  out.copy(camObj.position)
    .addScaledVector(_v1, dist)
    .addScaledVector(_v2, ox)
    .addScaledVector(_v3, oy);
  /* The two offsets are measured on the view plane, so the point they land on
     is a little further from the eye than `dist` — and this distance is fed
     back in on the next frame.  Put it back exactly `dist` away: the direction
     (and so the place on the screen) is unchanged, the runaway is not. */
  out.sub(camObj.position);
  const len = out.length();
  if (len > 1e-6) out.multiplyScalar(dist / len);
  out.add(camObj.position);
  return out;
}

/**
 * Where the letter is held when it is being read.
 *
 * A little to the right of the middle of the picture — the profile panel lives
 * on the right, and the letter should not end up behind it.  How far right it
 * may go depends on how big the letter is on the screen, so that is worked out
 * rather than guessed.
 */
function letterAnchor(out) {
  const w = window.innerWidth, h = window.innerHeight;
  /* Portrait or narrow viewports (including 3:4 desktop windows & phones): dock #profile at the bottom
     and showcase the 3D envelope prominently in the upper-center with zero overlap. */
  if (w <= TABLET_W || h > w * 1.02) {
    const halfTan = Math.tan((camera.fov * Math.PI) / 360);
    const aspect = Math.max(w / Math.max(h, 1), 0.42);
    const widthFactor = QUALITY.mobile ? 2.08 : 2.45;
    const fitDist = (LETTER_HALF_W * widthFactor) / (2 * halfTan * aspect);
    const dist = QUALITY.mobile
      ? clamp(fitDist, 0.46, 0.68)
      : clamp(Math.max(LETTER_DIST_CLOSE_TAB, fitDist), 0.62, 0.96);
    const anchorY = QUALITY.mobile ? 0.36 : 0.34;
    return screenToWorld(w * 0.5, h * anchorY, dist, out, QUALITY.mobile ? (anchorCam || camera) : camera);
  }
  const viewH = 2 * Math.tan((camera.fov * Math.PI) / 360) * LETTER_DIST_CLOSE;
  /* half the letter's width, in pixels */
  const half = (LETTER_HALF_W * S.envScale / viewH) * h;
  const want = w * (0.5 + LETTER_SHIFT);
  const limit = w - PANEL_W - 12 - half;
  const x = Math.min(want, Math.max(w * 0.5, limit));
  return screenToWorld(x, h * 0.5, LETTER_DIST_CLOSE, out);
}

/**
 * Where the letter goes when it is being read.
 *
 * The letter is drawn on a layer of its own, so the picture behind it can be
 * blurred as one piece and the letter can be put back on top, sharp.  See
 * letterpass.js for why that is done this way round.
 */
function setLetterLayer(on) {
  if (!S.envelope) return;
  S.envelope.traverse((o) => {
    if (o.isMesh) o.layers.set(on ? LETTER_LAYER : 0);
  });
}

/**
 * The lamps have to light the letter when it is drawn on its own.
 *
 * A light is only collected if it shares a layer with the camera, and while
 * the letter is being drawn the camera is narrowed down to the letter's
 * layer alone.  So every lamp in the diorama is given that layer as well.
 */
function enableLetterLayer() {
  scene.traverse((o) => {
    if (o.isLight) o.layers.enable(LETTER_LAYER);
  });
}

/* ================================================================== boot */

async function boot() {
  const bar = $('#boot .boot-bar i');
  let shownProgress = 0;
  const setBar = (p) => { shownProgress = Math.max(shownProgress,p); bar.style.width = `${Math.round(8 + shownProgress * 92)}%`; };

  performance.mark('utopia-boot-start');
  setBar(0.05);
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const startupReady = beginStartup([
    () => loadWorld(p => setBar(0.18 + p * 0.52)),
    loadStreetPropsAsset, loadSnowLifeAsset, loadGuiguiAssets,
  ], async () => {
    // Local fonts load in parallel with the models, not before them.
    const fonts = Promise.all([
      document.fonts.load('600 54px "Zhi Mang Xing"'),
      document.fonts.load('600 54px "Caveat"'),
      document.fonts.load('500 24px "Noto Sans SC"'),
      document.fonts.load('500 24px "JetBrains Mono"'),
    ]);
    let timer;
    try { await Promise.race([fonts, new Promise(resolve => { timer = setTimeout(resolve, 2500); })]); }
    finally { clearTimeout(timer); }
  });

  /* renderer */
  const canvas = $('#stage');
  renderer = new THREE.WebGLRenderer({
    canvas, antialias: !QUALITY.mobile, powerPreference: 'high-performance', alpha: false,
  });
  /* `?dpr=` forces a pixel ratio, so the picture can be checked at the density
     of a retina screen without one.  The defocus kernel is measured in device
     texels, so this is the switch that shows whether the blur is magnifying
     single pixels. */
  const forcedDpr = Number(new URLSearchParams(location.search).get('dpr'));
  curDpr = forcedDpr > 0 ? forcedDpr : initialPixelRatio(window.innerWidth, window.innerHeight, window.devicePixelRatio, QUALITY);
  if (forcedDpr > 0) dprLocked = true;
  renderer.setPixelRatio(curDpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  /* The diagnostic probe.  `?diag=1` watches every frame, `?diag=4` every
     fourth one.  It is off by default: it costs a downscale and a readback
     per frame, and this page has to be smooth. */
  const diagEvery = Number(new URLSearchParams(location.search).get('diag')) || 0;
  diag = createDiag({
    canvas,
    enabled: diagEvery > 0,
    every: diagEvery || 1,
    inspectBuffers: () => {
      for (const [name, rt] of [
        ['composer1', composer.renderTarget1], ['composer2', composer.renderTarget2],
        ['bloomBright', bloomPass.renderTargetBright],
        ...bloomPass.renderTargetsHorizontal.map((rt, i) => ['bloomH' + i, rt]),
      ]) {
        const pixels = new Uint16Array(rt.width * rt.height * 4);
        renderer.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, pixels);
        let invalid = 0, first = -1;
        for (let i = 0; i < pixels.length; i++) {
          if ((pixels[i] & 0x7c00) === 0x7c00) { invalid++; if (first < 0) first = i; }
        }
        diag.note(`BUFFER ${name} invalidHalf=${invalid} first=${first} size=${rt.width}x${rt.height}`);

      }
    },
    /* Record sizes alongside the float-buffer evidence. Matching sizes do
       not rule out a shader NaN spreading through the bloom pyramid. */
    describe: () => {
      const v = renderer.getViewport(new THREE.Vector4());
      const s = renderer.getSize(new THREE.Vector2());
      const d = renderer.getDrawingBufferSize(new THREE.Vector2());
      const h = heroLayer?.canvas;
      return [
        `buf ${canvas.width}x${canvas.height}`,
        `css ${canvas.clientWidth}x${canvas.clientHeight}`,
        `win ${window.innerWidth}x${window.innerHeight}`,
        `dpr ${window.devicePixelRatio}/${renderer.getPixelRatio()}`,
        `size ${s.x}x${s.y}`,
        `vp ${v.x},${v.y} ${v.z}x${v.w}`,
        `dbuf ${d.x}x${d.y}`,
        `rt1 ${composer.renderTarget1.width}x${composer.renderTarget1.height}`,
        `rt2 ${composer.renderTarget2.width}x${composer.renderTarget2.height}`,
        `hero ${h ? `${h.width}x${h.height}@${h.style.left},${h.style.top}` : '-'}`,
      ].join(' ');
    },
  });
  diag.watchCanvas(canvas, 'stage');
  diag.watchContext(canvas, 'stage');
  /* the clear colour is the night itself, not black: a page that reloads
     shows a deep indigo dip instead of a dead black flash */
  renderer.setClearColor(0x120d22, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = FLAT ? THREE.NoToneMapping : THREE.AgXToneMapping;
  renderer.toneMappingExposure = FLAT ? 1 : 0.5;
  renderer.shadowMap.enabled = !fxOff('noshadow');
  /* the CSS side of the same switch */
  if (fxOff('noblur')) document.documentElement.classList.add('fx-off');
  /**
   * PCF soft shadows, not VSM.
   *
   * VSM is a variance estimate, and a variance estimate of a shadow map that
   * is re-rendered every single frame flickers.  In a scene this dark a
   * flickering shadow reads as the whole picture going black for a frame,
   * which is exactly what it used to do.  PCF is duller and completely steady.
   */
  renderer.shadowMap.type = QUALITY.mobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.05, 200);
  /* The same camera without the mouse parallax.  The chalk notes are measured
     through it, so they stay where they were put instead of sliding across
     the picture every time the pointer moves. */
  anchorCam = new THREE.PerspectiveCamera(38, camera.aspect, 0.05, 200);

  /* the chalk notes that stand in the street — they live in a scene of their
     own, so they can be drawn on top of the picture once it has been blurred */
  prompts = createPrompts(renderer);

  composer = new EffectComposer(renderer);
  /* the chain's resolution is the device pixel ratio times the adaptive scale;
     the scale is the only one of the two that is allowed to move */
  composer.setPixelRatio(curDpr * renderScale);
  // RenderPass can start on either ping-pong target after a day/night toggle.
  for (const target of [composer.renderTarget1, composer.renderTarget2]) {
    target.depthTexture = new THREE.DepthTexture(target.width, target.height, THREE.UnsignedIntType);
  }
  composer.addPass(new RenderPass(scene, camera));
  daylightRays = new GodRaysPass(camera);
  composer.addPass(daylightRays);
  /* the focus: whatever is far from where we are looking softens off */
  dofPass = new ShaderPass(DofShader);
  dofPass.enabled = !fxOff('nodof');
  composer.addPass(dofPass);
  dofPassVertical=new ShaderPass(DofShader);
  dofPassVertical.uniforms={...dofPass.uniforms,tDiffuse:{value:null},uAxis:{value:new THREE.Vector2(0,1)}};
  dofPassVertical.material.uniforms=dofPassVertical.uniforms;
  dofPassVertical.enabled=dofPass.enabled;composer.addPass(dofPassVertical);
  /* the letter, put back on top of the picture once the blur has been done */
  letterPass = new OverlayPass(scene, camera, LETTER_LAYER);
  composer.addPass(letterPass);
  /* and the chalk notes, for the same reason: an instruction that is blurred
     with the shopfront behind it cannot be read */
  notePass = new OverlayPass(prompts.scene, QUALITY.mobile ? anchorCam : camera, null);
  composer.addPass(notePass);
  // Blender's Glare node is a bloom with a threshold of 1.0 and a strength of
  // 0.25; three's UnrealBloomPass is the same idea in the same units
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight), FLAT ? 0 : 0.23, 0.78, 0.95,
  );
  bloomPass.enabled = !fxOff('nobloom');
  composer.addPass(bloomPass);
  // Smooth fine railings/type edges in linear HDR before display conversion (skipped on mobile to save 3 full-screen GPU passes).
  smaaPass = new SMAAPass();
  smaaPass.enabled = !QUALITY.mobile;
  composer.addPass(smaaPass);
  composer.addPass(new OutputPass());
  filmGradePass = new ShaderPass(FilmGrade);
  filmGradePass.uniforms.uResolution.value.set(window.innerWidth, window.innerHeight);
  composer.addPass(filmGradePass);
  /* the small canvas the product stands in, in front of the deck of the slides.
     On mobile, create it lazily on first product view to save an entire WebGL context + PMREM bake at boot. */
  if (!QUALITY.mobile) setupHeroLayer();

  const setBootNote = (msg) => { const n = $('#boot-note'); if (n) n.textContent = msg; };
  setBar(0.18);
  setBootNote('正在加载街角资源…');
  const [loadedWorld, propsAsset, snowAsset, guiguiAssets] = await startupReady();
  performance.mark('utopia-assets-ready');
  setBar(0.62);
  setBootNote('正在点亮灯光与天气…');
  await new Promise(resolve => requestAnimationFrame(resolve));
  world = loadedWorld; scene.add(world);
  streetProps=await loadStreetProps(world,propsAsset);
  rainStreet=buildRainStreet(scene,world);
  weather=createWeather(scene,world,rainStreet,await createSnowLife(world,snowAsset));

  setBar(0.76);
  setBootNote('正在唤醒小机器人…');
  await new Promise(resolve => requestAnimationFrame(resolve));
  collectNodes();
  setupAnimals();
  setupTicker();
  setupSignAnchor();
  setupMailAnchor();

  /* the 25 products, grouped out of the refined model into 25 queues */
  S.products = buildProducts(world, workAt);
  if (QUALITY.mobile) {
    applyMobileShelfLOD(S.products, 0);
    applyMobileWorldLOD(world);
    downscaleMobileTextures(world, { maxAlbedo: 768, maxAux: 256 });
  }

  setBar(0.88);
  env = buildEnvironment(scene, layout, renderer, world);
  daylightRays.emitter = env.sun;
  dayNight=createDayNight({onManualPhase:day=>{
    achievements?.unlock('dayNight');
    if(!day)weatherScore.restartNight();
    radioMusic.restartPhase(day);
  },onChange:value=>{
    env.setDaylight(value);
    daylightRays.daylight = value;
    daylightRays.enabled = value > .001 && !FLAT && (!mobilePerf || mobilePerf.level.godRays);
    document.documentElement.style.setProperty('--daylight',String(value));
    prompts.setDaylight(value);
    filmGradePass.uniforms.uDay.value=value;
    renderer.toneMappingExposure=FLAT?1:.5+.46*value;
    if(heroLayer)heroLayer.renderer.toneMappingExposure=renderer.toneMappingExposure;
    bloomPass.strength=FLAT?0:.23-.11*value;
    bloomPass.radius=.78-.23*value;
    bloomPass.threshold=.95+2.45*value;
    shadowsDirty=true;
  }});
  dayNight.tick(0);
  idle = makeIdle(world);

  /* the letter that waits in the postbox */
  const envGroup = buildEnvelope(world, ROLE.envelope?.names || []);
  if (envGroup) {
    scene.attach(envGroup);
    envGroup.traverse((o) => { if (o.isMesh) o.userData.hit = 'envelope'; });
    S.envelope = envGroup;
    envGroup.visible = false; // The home scene has not entered the mailbox flow.

    // Reposition the unmodified model using its actual vertices and slot depth.
    S.envDock = envelopeDock(localVertices(envGroup));
    S.envHome = S.envDock.home;
    S.envelope.position.copy(S.envHome);
    S.envRot.set(S.envDock.pitch, 0, 0);
    S.envelope.rotation.copy(S.envRot);
    S.envelope.scale.setScalar(1);

    if (new URLSearchParams(location.search).get('debug') === 'env') {
      envGroup.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(envGroup);
      console.log('[debug:env]', JSON.stringify({
        home: S.envHome.toArray().map((v) => +v.toFixed(4)),
        groupPos: envGroup.position.toArray().map((v) => +v.toFixed(4)),
        scale: envGroup.scale.toArray(),
        boxMin: b.min.toArray().map((v) => +v.toFixed(4)),
        boxMax: b.max.toArray().map((v) => +v.toFixed(4)),
        childPos: envGroup.children.map((c) => c.position.toArray().map((v) => +v.toFixed(4))),
        childScale: envGroup.children.map((c) => c.scale.toArray()),
        childRot: envGroup.children.map((c) => c.quaternion.toArray().map((v) => +v.toFixed(4))),
      }));
    }
  }

  buildProxies();
  buildFrames();
  buildPickerRows();
  /* every lamp has to be able to light the letter when it is drawn on its own */
  enableLetterLayer();
  letterKey = QUALITY.mobile
    ? new THREE.PointLight(0xffedda, 0, 3.0, 2)
    : new THREE.RectAreaLight(0xffedda, 0, .65, .65);
  letterKey.layers.set(LETTER_LAYER);
  scene.add(letterKey);
  collection=createCollection({music:radioMusic,onActivity:()=>guigui?.playerActivity(),
    makeModel:work=>{const slot=S.products.slots.get(work.code);return slot?createHero(work,work.code,slot):null;},
    onUse:(work,rect)=>{showcaseFromCollection(work,rect);}
  });
  // Always start with an empty collection.
  collection.reset();
  achievements=createAchievements({onActivity:()=>guigui?.playerActivity()});
  weatherToggle=createWeatherToggle({weatherScore,onActivity:()=>guigui?.playerActivity(),onToggle:()=>achievements?.unlock('weather')});
  if (QUALITY.mobile) {
    document.body.classList.add('is-mobile');
    mobilePerf = createMobilePerf({
      gl: renderer.getContext(),
      onActivity: () => guigui?.playerActivity(),
      onChange: (cfg) => {
        setRenderScale(cfg.scale);
        if (filmGradePass) filmGradePass.uniforms.uPixelSize.value = 0;
        if (smaaPass) smaaPass.enabled = false;
        if (bloomPass) bloomPass.enabled = !fxOff('nobloom') && cfg.bloom;
        if (daylightRays) daylightRays.enabled = cfg.godRays && (dayNight?.value ?? 0) > 0.001 && !FLAT;
        renderer.shadowMap.enabled = cfg.shadows;
        if (cfg.shadows) shadowsDirty = true;
        rainStreet?.setReflectionsEnabled?.(cfg.reflections);
        $('#stage')?.classList.remove('is-pixelated');
      },
    });
  }
  if (QUALITY.mobile) {
    window.__mobileDiag = () => ({
      calls: renderer?.info?.render?.calls ?? -1,
      triangles: renderer?.info?.render?.triangles ?? -1,
      programs: renderer?.info?.programs?.length ?? -1,
      direct: !bloomPass?.enabled && !dofPass?.enabled && !daylightRays?.enabled,
      level: mobilePerf?.level?.label ?? '-',
      pixelRatio: renderer?.getPixelRatio?.() ?? 0,
    });
  }
  const robotAdapter=createGuiguiSceneAdapter({world,streetLife,radioMusic,env,layout,lampAvailable:()=>dayNight.lampAvailable,
    sound:kind=>sounds.play(kind),setFlap:angle=>{if(angle===null&&guiguiFlap!==null)guiguiFlapClose={from:guiguiFlap,start:performance.now()};if(angle!==null)guiguiFlapClose=null;guiguiFlap=angle;},
    makeCoin(){const coin=reusableCoin.clone(true);coin.visible=true;coin.scale.setScalar(1);coin.rotation.set(0,0,0);return coin;},
    makeGoods(r,c){
      const code=SLOT_LETTERS[r]+(c+1),slot=S.products.slots.get(code);if(!slot?.transit||!slot.front?.pivot)return null;
      const object=createHero(workAt(r,c),code,slot),size=manifest.stocks[code][0].size;
      object.scale.setScalar(clamp(Math.max(...size)/.40,.12,1));object.rotation.x=slot.transit.pitch;
      const kind=['book','tape','can','pouch','capsule'][r];return {object,kind,opening:createOpening(object,kind),start:slot.transit.start.clone(),outside:slot.transit.outside.clone()};
    },
    makeLetter(){if(!S.envelope)return null;const object=S.envelope.clone(true);object.visible=true;object.traverse(o=>o.layers.set(0));object.scale.setScalar(1);object.rotation.set(S.envDock?.pitch||0,0,0);return {object,home:S.envHome.clone(),pitch:S.envDock?.pitch||0};},
  });
  const dockDirection=new THREE.Vector3(-.528,0,.849).normalize(),mouth=new THREE.Vector3(-.955,-.5884,1.515);
  guigui=createGuigui({assets:guiguiAssets,world,getMode:()=>S.mode,timeSource:()=>elapsed,
    canVisitCamera,
    dockAnchor:{mouth,position:mouth.clone().addScaledVector(dockDirection,-.16),exit:mouth.clone().addScaledVector(dockDirection,.55),outward:dockDirection},
    followTarget:()=>new THREE.Vector3(-1.15,.65,1.05),collisionBoxes:robotAdapter.collisionBoxes,queryInteractables:robotAdapter.query,
    makePlan:robotAdapter.plan,returnExtras:robotAdapter.returnExtras,onCleanup:robotAdapter.cleanup,
    observer:(distance=.82)=>({position:world.worldToLocal(camera.position.clone()),close:world.worldToLocal(camera.position.clone().addScaledVector(camera.getWorldDirection(new THREE.Vector3()),distance))}),voice:kind=>sounds.play(kind,.65),
    ready:()=>!document.body.classList.contains('island-intro')&&(!$('#boot')||$('#boot').classList.contains('gone')),
  });
  if (QUALITY.mobile) downscaleMobileTextures(guigui.root, { maxAlbedo: 512, maxAux: 512 });

  islandReveal=createIslandReveal(scene,world);

  prepareCoin(); // keep visible for compile + real shadow/composer warm-up below
  // The coin finishes by switching the LCD; upload that map before interaction.
  for (const [state, opts] of [['insert', {}], ['grid', { labels: WORKS.map(w => w.title) }], ['standby', {}]]) {
    setScreen(state, opts);
    if (S.screenMesh?.material.map) renderer.initTexture(S.screenMesh.material.map);
  }
  // Prepare interaction resources while the loading cover is still visible.
  // No scene light or post effect is disabled; only first-use compilation moves.
  S.heroRig = makeHeroRig();
  clearHeroRig();
  setBar(0.90);
  setBootNote('即将进入街角…');
  await new Promise(resolve => requestAnimationFrame(resolve));
  performance.mark('utopia-warmup-start');

  if (QUALITY.mobile) {
    // Fast mobile boot: skip cloning/compiling all 25 hero products across 2 WebGL contexts
    // (each product & heroLayer warms lazily on demand), cutting mobile startup time & VRAM drastically.
    camPosition({ ...VIEWS.home, r: radiusFor(VIEWS.home), tgt: new THREE.Vector3(...VIEWS.home.tgt) }, camera.position);
    camera.lookAt(new THREE.Vector3(...VIEWS.home.tgt));
    camera.updateMatrixWorld(true);
    renderer.shadowMap.needsUpdate = true;
    composer.render();
    await new Promise(resolve => requestAnimationFrame(resolve));
  } else {
    sharedHeroRig.halo.visible = true; // compile the first-use glow too
    const warmProducts = new THREE.Scene();
    await runBatches([...S.products.slots], ([code, slot]) => {
      const hero = createHero(slot.work, code, slot);
      const scale = clamp(Math.max(...manifest.stocks[code][0].size) / .40, .12, 1);
      slot.transit = productTransit(localVertices(hero), scale);
      warmProducts.add(hero);
    }, nextFrame, 5);
    await Promise.all([
      renderer.compileAsync(scene, camera),
      heroLayer.renderer.compileAsync(warmProducts, camera, heroLayer.scene),
    ]);
    // Textures belong to a WebGL context; upload product maps to the overlay too.
    const uploaded = new Set();
    warmProducts.traverse(o => {
      for (const material of (Array.isArray(o.material) ? o.material : [o.material])) {
        if (!material) continue;
        for (const value of Object.values(material)) {
          if (value?.isTexture && !uploaded.has(value)) {
            uploaded.add(value);
          }
        }
      }
    });
    await runBatches([...uploaded], texture => heroLayer.renderer.initTexture(texture), nextFrame, 4);
    // compileAsync cannot prepare shadow/depth and render-target-specific
    // variants by itself. Exercise those real paths behind the loading cover.
    for (const product of warmProducts.children) product.position.set(-.28, 1.22, 1.0);
    scene.add(warmProducts);
    for (const view of [VIEWS.home, VIEWS.showcase, VIEWS.mailbox]) {
      camPosition({ ...view, r: radiusFor(view), tgt: new THREE.Vector3(...view.tgt) }, camera.position);
      camera.lookAt(new THREE.Vector3(...view.tgt));
      camera.updateMatrixWorld(true);
      renderer.shadowMap.needsUpdate = true;
      composer.render();
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    heroLayer.scene.add(warmProducts);
    camPosition({ ...VIEWS.showcase, r: radiusFor(VIEWS.showcase), tgt: new THREE.Vector3(...VIEWS.showcase.tgt) }, camera.position);
    camera.lookAt(new THREE.Vector3(...VIEWS.showcase.tgt));
    camera.updateMatrixWorld(true);
    heroLayer.renderer.render(heroLayer.scene, camera);
    warmProducts.removeFromParent();
    warmProducts.clear(); // clones share geometry/materials with the shelves
    sharedHeroRig.halo.visible = false;
  }
  hideCoin();
  performance.mark('utopia-ready');
  if (new URLSearchParams(location.search).has('loadstats')) {
    for (const [name, from, to] of [
      ['assets', 'utopia-boot-start', 'utopia-assets-ready'],
      ['setup', 'utopia-assets-ready', 'utopia-warmup-start'],
      ['warmup', 'utopia-warmup-start', 'utopia-ready'],
      ['total', 'utopia-boot-start', 'utopia-ready'],
    ]) console.info('[startup]', name, Math.round(performance.measure('utopia-'+name,from,to).duration)+'ms');
  }
  diag?.note(`READY programs=${renderer.info.programs.length}`);
  wireUI();
  wireInput(canvas);

  /* A resize arrives as a burst of events while the panel is being dragged.
     Every one of them re-allocates the canvas, so they are collected into one
     — and the one that is done is done inside the frame loop, where the
     picture is drawn again before the browser can show an empty canvas. */
  window.addEventListener('resize', () => { resizePending = true; });
  onResize();

  jumpTo(VIEWS.home);
  setMode('home');
  shadowsDirty = true;
  setBar(1);
  setTimeout(() => {
    const skipIntro=new URLSearchParams(location.search).has('probe') || new URLSearchParams(location.search).has('view') || new URLSearchParams(location.search).has('letter') || new URLSearchParams(location.search).has('picker') || new URLSearchParams(location.search).has('paid') || new URLSearchParams(location.search).has('mail');
    islandReveal.start((performance.now()-startedAt)/1000,skipIntro);
    document.body.classList.toggle('island-intro',!skipIntro);
    $('#boot').classList.add('gone');
    setTimeout(() => $('#boot')?.remove(), 800);
  }, 420);

  clock.start();
  renderer.setAnimationLoop(frame);

  if (new URLSearchParams(location.search).has('bench')) {
    setTimeout(() => { bench(); }, 600);
  }

  /* A lost WebGL context shows as a black canvas and stays black. */
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLosses++;
    console.warn('[gpu] WebGL 上下文丢失（第 %d 次）——显卡被重置了', contextLosses);
    gpuBadge();
    toast('显卡重置，画面正在恢复…');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    shadowsDirty = true;
    S.uiDirty = true;
    toast('画面已恢复');
  });

  /* `?snap=<name>` writes this frame out to disk once it is on screen */
  const snap = new URLSearchParams(location.search).get('snap');
  if (snap) {
    const name = snap === '1' ? 'web_shot.png' : snap;
    const delay = Number(new URLSearchParams(location.search).get('snapdelay') ?? 0);
    if (delay > 0) pendingSnap = { name, at: performance.now() + delay };
    else pendingSnap = name;
  }

  /* `?snap2=<name>` writes a second frame later */
  const snap2 = new URLSearchParams(location.search).get('snap2');
  if (snap2) {
    const delay = Number(new URLSearchParams(location.search).get('snap2delay') ?? 4000);
    pendingSnap2 = { name: snap2, at: performance.now() + delay };
  }

  /* the slide index, if the site ships one */
  loadSlideIndex().then((d) => {
    S.slides.data = d;
    /* the index may arrive after the deck was already opened with drawn
       pages, so the pages are built again when there is something better */
    if (d && S.slides.pages.length) {
      S.slides.pages = buildSlidePages();
      /* the pages that were drawn belong to the old list */
      for (const url of slideDrawings.values()) URL.revokeObjectURL(url);
      slideDrawings.clear();
      buildSlideDots();
      showSlide(S.slides.index);
    }
  });

  const only = new URLSearchParams(location.search).get('screen');

  /* `?view=<name>` puts the camera straight into one of the framings */
  const view = new URLSearchParams(location.search).get('view');
  if (view && VIEWS[view]) {
    jumpTo(VIEWS[view]);
    if (view === 'home') setMode('home');
    else if (view === 'mailbox') { restoreEnvelope(true); setMode('mailbox'); }
    else if (view === 'showcase') setMode('showcase');
    else setMode('machine');
  }

  /* `?screen=<state>` looks at one screen state on its own */
  if (only) setScreen(only, { labels: WORKS.map((w) => w.title) });

  /* `?paid=1` puts the machine straight into "a coin has gone in" */
  if (new URLSearchParams(location.search).has('paid')) {
    S.paid = true;
    setScreen('grid', { labels: WORKS.map((w) => w.title) });
    setMode('picking');
  }

  /* `?picker=1` opens the works panel on its own, to look at how it is laid
     out on a tablet without having to go through the machine first */
  if (new URLSearchParams(location.search).has('picker')) {
    S.paid = true;
    setScreen('grid', { labels: WORKS.map((w) => w.title) });
    setMode('picking');
    setTimeout(() => openPicker(), 1200);
  }

  /* `?mail=1` opens the mailbox on its own, for testing the letter */
  if (new URLSearchParams(location.search).has('mail')) {
    setTimeout(() => { jumpTo(VIEWS.mailbox); restoreEnvelope(true); setMode('mailbox'); }, 400);
  }

  /* `?letter=1` takes the letter out and opens the profile on its own — the
     one view that cannot be reached with a single click */
  if (new URLSearchParams(location.search).has('letter')) {
    setTimeout(() => {
      jumpTo(VIEWS.mailbox);
      setMode('mailbox');
      // jumpTo updates orbit state; synchronise matrices before unprojecting.
      camPosition(cam, camera.position);
      camera.lookAt(cam.tgt);
      camera.updateMatrixWorld(true);
      restoreEnvelope(true);
      takeEnvelope(true);
    }, 400);
  }

  /* `?probe=<code>` runs the dispense choreography for one slot straight away */
  if (PROBE) {
    const r = SLOT_LETTERS.indexOf(PROBE[0].toUpperCase());
    const c = Number(PROBE.slice(1)) - 1;
    if (r >= 0 && c >= 0 && c < COLS) {
      dispense(workAt(r, c), r, c, !new URLSearchParams(location.search).has('delivery'));
    }
  }

  /* `?forcesize=WxH` — resize the picture on purpose, the way a panel being
     dragged does.  It is here so the black rectangle can be produced on demand
     instead of waited for. */
  const forced = new URLSearchParams(location.search).get('forcesize');
  if (forced) {
    const [fw, fh] = forced.split('x').map(Number);
    if (fw > 0 && fh > 0) {
      setTimeout(() => {
        diag?.note(`FORCED SIZE ${fw}x${fh}`);
        renderer.setSize(fw, fh, false);
        composer.setSize(fw, fh);
      }, 2500);
    }
  }
}

/* =========================================================== scene wiring */

/** the meshes the exporter assigned to a role */
function byRole(role) {
  const names = new Set(ROLE[role]?.names || []);
  const out = [];
  world.traverse((o) => { if (o.isMesh && names.has(o.name)) out.push(o); });
  return out;
}

/** invisible click magnifiers — the real coin slot is tiny on a phone */
function proxyBox(w, h, pos, kind, parent = scene) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  m.position.copy(pos);
  m.userData.noOutline = true;
  m.userData.hit = kind;
  parent.add(m);
  return m;
}

/** how big a role's meshes are, in world space */
function measureRole(role) {
  const box = new THREE.Box3();
  for (const o of byRole(role)) box.expandByObject(o);
  return box.isEmpty() ? null : box;
}

/** how big one named mesh is, in world space */
function measureName(name) {
  const box = new THREE.Box3();
  let found = false;
  world.traverse((o) => { if (o.isMesh && o.name === name) { box.expandByObject(o); found = true; } });
  return found && !box.isEmpty() ? box : null;
}

function collectNodes() {
  S.screenMesh = byRole('screen')[0] || null;
  if (S.screenMesh) S.screenMesh.userData.hit = 'screen';
  S.flap = byRole('flap')[0] || null;
  if (S.flap) S.flapRest = S.flap.userData.restX ?? S.flap.rotation.x;

  HITS.machineBody=[...byRole('machine'),...byRole('machine_top')];
  for(const o of HITS.machineBody)o.userData.hit='machineBody';
  HITS.screen = [S.screenMesh].filter(Boolean);
  HITS.coin = [...byRole('coin')];
  HITS.mailbox = [...byRole('mailbox')];
  for (const o of HITS.coin) o.userData.hit = 'coin';
  for (const o of HITS.mailbox) o.userData.hit = 'mailbox';
}

/* ------------------------------------------------------------- the animals */

/**
 * The cat and the bird.
 *
 * The .blend carries a cow-coat cat with a forty second performance — sitting
 * and looking around, grooming, lying down, sleeping, and getting up again —
 * and a bird on the roof of the machine that turns its head.  Those clips come
 * inside the glTF, so the web only has to put them on a clock.
 *
 * They are played on a loop, because the street has to keep moving when the
 * visitor does nothing at all.  The clips that drive the flap, the drink in the
 * shelf and the sign on the shoulder are deliberately left alone: the web
 * animates those itself, and two animations fighting over one object is how
 * a vending machine ends up with a door that opens halfway.
 */
const ANIMAL_CLIPS = [
  /^Cat_Sit_Look_Groom_LieDown_Sleep_40sec$/,   // the body
  /^Cat_cat_facial_sync$/,                       // the face
  /^Cat_eye_facial_sync$/,                       // the eyes
  /^Bird_\d+_Idle_Look_Preen$/,                  // the bird on the roof
];

function setupAnimals() {
  const clips = world.userData.clips || [];
  if (!clips.length) return;

  mixer = new THREE.AnimationMixer(world);
  const played = [];
  const idleActions = [];
  for (const clip of clips) {
    if (!ANIMAL_CLIPS.some((re) => re.test(clip.name))) continue;
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
    played.push(clip.name);
    idleActions.push(action);
  }
  streetLife = createStreetLife(world, mixer, idleActions);
  console.log('[animals]', played.length ? played.join(' | ') : 'no clips');
}

/* ------------------------------------------------------------ the hero layer */

/** One transparent viewport renders the held product both at centre and over
 * the deck. Keeping one object, environment and lighting pipeline prevents
 * the previous brightness jump. The backing buffer changes only on resize. */
let heroLayer = null;

function setupHeroLayer() {
  if (heroLayer) return heroLayer;
  const r = new THREE.WebGLRenderer({
    alpha: true, antialias: !QUALITY.mobile, powerPreference: 'low-power',
  });
  r.setPixelRatio(Math.min(curDpr, 1.5));
  r.shadowMap.enabled = false;
  r.setClearColor(0x000000, 0);
  r.toneMapping = renderer.toneMapping;
  /* The exposure is the night: the street is drawn at -1 EV, and a canvas
     that does not know that draws the product twice as bright as the picture
     it stands in — pale, washed out, a different product altogether. */
  r.toneMappingExposure = renderer.toneMappingExposure;
  r.outputColorSpace = renderer.outputColorSpace;
  const c = r.domElement;
  c.id = 'hero-layer';
  c.style.cssText = 'position:fixed;left:0;top:0;z-index:26;pointer-events:none;display:none;';
  document.body.appendChild(c);
  /* the little canvas is a WebGL canvas of its own: when it is resized, its
     backing store is reallocated and it is cleared, exactly like the big one */
  diag?.watchCanvas(c, 'hero-layer');
  diag?.watchContext(c, 'hero-layer');

  const layer = { renderer: r, canvas: c, scene: new THREE.Scene(), rig: null };
  heroLayer = layer;

  /* The same soft world fill the street has.  A texture belongs to the
     context that made it, so this one is baked again for this renderer. */
  buildEnvMap(r, layer.scene, false);
  if (sharedHeroRig && !layer.rig) {
    const k2 = sharedHeroRig.key.clone();
    const r2 = sharedHeroRig.rim.clone();
    layer.scene.add(k2, r2);
    layer.rig = { key: k2, rim: r2 };
  }
  return layer;
}

/** the product stands on the little canvas, in front of the deck */
function renderHeroLayer() {
  if (!heroLayer) return;
  const visible = !!S.hero && (S.heroOpacity ?? 1) > 0;
  heroLayer.canvas.style.opacity=String(S.heroOpacity ?? 1);
  heroLayer.canvas.style.display = visible ? 'block' : 'none';
  if (!visible) return;
  measureHeroLayer();
  // Render heroLayer consistently with anchorCam across dispense/showcase/slides/returning so mode transitions never jump a single frame.
  heroLayer.renderer.render(heroLayer.scene, anchorCam || camera);
}

/** the product moves between the street and the canvas in front of the deck */
function placeHero(onLayer) {
  if (!S.hero) return;
  if (onLayer && !heroLayer) setupHeroLayer();
  if (!heroLayer) return;
  const want = onLayer ? heroLayer.scene : scene;
  if (S.hero.parent === want) return;
  want.attach(S.hero);
}

/* --------------------------------------------------------------- the ticker */

/**
 * The advertising ticker on the machine's shoulder.
 *
 * In the .blend it is a lit sign: two copies of the same line of type sliding
 * to the left, with a pair of planes clipping them to the glass of the screen
 * behind.  The web has to do the same — without the clip the second copy
 * stands out in the street, and without the flattening the first one floats
 * in front of the machine.
 */
function setupTicker() {
  const list = manifest.banner || [];
  if (!list.length) return;

  const glass = world.getObjectByName('R23 dark glass screen');
  if (!glass) return;
  glass.updateWorldMatrix(true, false);
  const win = new THREE.Box3().setFromObject(glass);

  /* the window of the sign is the glass itself */
  const planes = [
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -win.min.x),
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), win.max.x),
    new THREE.Plane(new THREE.Vector3(0, 1, 0), -win.min.y),
    new THREE.Plane(new THREE.Vector3(0, -1, 0), win.max.y),
  ];

  /* a backlit sign is a warm white, not a blue one */
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffe9bd,
    emissive: new THREE.Color(0xffc96e),
    emissiveIntensity: 1.55,
    roughness: 0.45,
    metalness: 0.0,
    clippingPlanes: planes,
    clipShadows: false,
  });

  S.ticker = [];
  for (const entry of list) {
    const mesh = world.getObjectByName(entry.name);
    if (!mesh || !mesh.isMesh) continue;

    mesh.material = mat;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.userData.noOutline = true;

    /* The type is already a flat plate in the .blend, lying a millimetre in
       front of the glass — it is the picture on the screen, not a solid that
       pokes through it.  So it is left exactly where it is: flattening it
       here would grow it (the node carries its own scale) and push it off
       the glass, and then it floats in front of the machine instead of
       glowing inside the screen. */
    S.ticker.push({ mesh, entry });
  }
  renderer.localClippingEnabled = true;
}

/**
 * The left edge of the postbox, at the height of its letter slot.
 *
 * It is what the other "switch view" chalk note hangs beside — the one for the
 * visitor who is standing at the machine and is being pointed at the postbox.
 * Tying it to the postbox's own edge means the note stays beside the postbox,
 * on the empty side of it, instead of drifting across the picture.
 */
let mailAnchor = null;

function setupMailAnchor() {
  const box = measureRole('mailbox');
  if (!box) return;
  const slot = layout.mailbox.slot;
  mailAnchor = new THREE.Vector3(box.min.x, slot.y, box.max.z);
}

/**
 * The black plate the scrolling line of type slides behind.
 *
 * It is what the "switch view" chalk note hangs beside when the visitor is at
 * the postbox and points at the machine: the note has to point back at the
 * machine, so it hangs on the machine's own front rather than wherever the
 * pointer happens to be — otherwise it drifts across the picture and once
 * landed on top of the goods on the shelves.  Tying it to the plate means it
 * always hangs in the same place: just to the left of the sign, clear of
 * everything.
 *
 * The other "switch view" note — the one for the visitor who is at the machine
 * and points at the postbox — hangs by the postbox instead; see NOTE.
 */
let signAnchor = null;

function setupSignAnchor() {
  const sign = world.getObjectByName('R23 dark glass screen');
  if (!sign) return;
  sign.updateWorldMatrix(true, false);
  const b = new THREE.Box3().setFromObject(sign);
  if (b.isEmpty()) return;
  /* the left edge of the plate, at its middle height */
  signAnchor = new THREE.Vector3(b.min.x, (b.min.y + b.max.y) / 2, b.max.z);
}

/**
 * The line of type slides along the glass, and the copy behind it waits its
 * turn: the loop is seamless because the second copy is exactly one text
 * width behind the first, so it arrives exactly as the first one leaves.
 */
function tickTicker() {
  if (!S.ticker.length) return;
  const base = S.ticker.find((t) => t.entry.keys && t.entry.keys.length >= 2);
  if (!base) return;
  const keys = base.entry.keys;
  const fps = base.entry.fps || 24;
  const period = keys[keys.length - 1][0] - keys[0][0];
  if (period <= 0) return;

  const f = keys[0][0] + ((elapsed * fps) % period);
  let x = keys[keys.length - 1][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [f0, x0] = keys[i];
    const [f1, x1] = keys[i + 1];
    if (f >= f0 && f <= f1) {
      const k = (f1 > f0) ? (f - f0) / (f1 - f0) : 0;
      x = x0 + (x1 - x0) * k;
      break;
    }
  }

  const dx0 = keys[0][1];
  for (const t of S.ticker) {
    const k0 = t.entry.keys && t.entry.keys.length ? t.entry.keys[0][1] : t.entry.x;
    t.mesh.position.x = x + (k0 - dx0);
  }
}

function buildProxies() {
  // front panels face +Z, so the proxies need no rotation — a tilted plane
  // here reads edge-on to the camera and silently swallows every click
  const cs = layout.machine.coin_slot;
  const coinProxy = proxyBox(0.20, 0.20, new THREE.Vector3(cs.x, cs.y, 0.612), 'coin');
  HITS.coin.push(coinProxy);

  const sc = layout.machine.screen;
  const screenProxy = proxyBox(sc.w * 1.6, sc.h * 1.35, new THREE.Vector3(sc.x, sc.y, 0.608), 'screen');
  HITS.screen.push(screenProxy);

  const mb = layout.mailbox;
  const mailProxy = proxyBox(0.40, 0.62, new THREE.Vector3(mb.pos[0], 1.06, 0.40), 'mailbox');
  HITS.mailbox.push(mailProxy);

  /* The machine's front face gets its own invisible plate.  The side of the
     box is not "the front", and only the front should offer to switch views
     — so the plate is a plane, not the body itself. */
  const front = proxyBox(0.98, 1.70, new THREE.Vector3(-0.17, 1.20, MACHINE_FRONT_Z + 0.02), 'machineFront');
  HITS.machineFront.push(front);
}

/* ------------------------------------------------------- the edge glows */

// Narrow HDR emitter plus continuous Gaussian/exponential falloff; generous
// plane margins let bloom spread rather than clipping it into a second border.
function makeFrame(box, pad) {
  if(!box) return null;
  const size=box.getSize(new THREE.Vector3()),centre=box.getCenter(new THREE.Vector3());
  const w=size.x+pad*2,h=size.y+pad*2,margin=.045;
  const mat=new THREE.ShaderMaterial({
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,
    uniforms:{uSize:{value:new THREE.Vector2(w,h)},uPlane:{value:new THREE.Vector2(w+margin*2,h+margin*2)},uIntensity:{value:.4}},
    vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 vUv;uniform vec2 uSize,uPlane;uniform float uIntensity;
      void main(){vec2 p=(vUv-.5)*uPlane;float radius=.004;
      vec2 q=abs(p)-uSize*.5+radius;float d=abs(length(max(q,0.))+min(max(q.x,q.y),0.)-radius);
      float core=exp(-pow(d/.0009,2.));float halo=exp(-d/.009)*.28+exp(-d/.021)*.055;
      vec3 light=vec3(.78,.87,1.)*core*5.5+vec3(.27,.45,1.)*halo;
      gl_FragColor=vec4(light*uIntensity,1.);}`
  });
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w+margin*2,h+margin*2),mat);
  m.position.set(centre.x,centre.y,box.max.z+.0035);m.userData.noOutline=true;m.renderOrder=7;m.visible=false;scene.add(m);return m;
}

let coinGlow, screenGlow;

function buildFrames() {
  /* The coin slot: the light belongs on the square the visitor is being asked
     to drop a coin into, not on the 2mm slit inside it — a frame drawn round
     the slit is a couple of pixels wide on screen and reads as a coloured
     hair rather than a glow.  The white line straddles the edge of the square
     and the halo is kept short, so the metal underneath stays metal. */
  const coinBox = measureName('V3 coin recess');
  coinGlow = makeFrame(coinBox, 0);
  world.attach(coinGlow);
  /* The coin slot is a hole in the machine's front panel, and the panel's face
     stands a little in front of the slot itself.  A light drawn on the edge of
     the hole is therefore behind the panel, and the panel swallows it — so this
     one is drawn over the panel instead.  It is the only thing that stands
     between the camera and the coin slot. */
  coinGlow.material.depthTest = false;

  /* the LCD: a frame around the panel, not a lamp in front of it */
  const scrBox = measureRole('screen');
  screenGlow = makeFrame(scrBox, 0.012);
}

/* -------------------------------------------------------------- the screen */

const screenCache = new Map();

function setScreen(state, opts = {}) {
  if (!S.screenMesh) return;
  const key = `screen:${state}:${JSON.stringify(opts)}`;
  const mat = S.screenMesh.material;
  let map = screenCache.get(key);
  if (!map) {
    map = T.screenTexture(state, opts);
    screenCache.set(key, map);
  }
  mat.map = map;
  mat.needsUpdate = true;
  if (state === 'grid' || state === 'selected') mat.color.setScalar(1.75);
  else if (state === 'insert') mat.color.setScalar(1.5);
  else mat.color.setScalar(1.1);

  /* the five mint row bars stand in front of the LCD.  While the machine is
     asleep they glow the way the .blend has them; once it wakes up and paints
     a grid on the panel they step back so the grid can be read. */
  const rows = S.screenMesh?.userData?.rows || [];
  const awake = state === 'grid' || state === 'selected' || state === 'insert';
  for (const r of rows) {
    const m = r.material;
    if (!m) continue;
    const want = awake ? 0.05 : 1.0;
    if (m.emissiveIntensity !== want) {
      m.emissiveIntensity = want;
      m.needsUpdate = true;
    }
  }
}

/* ============================================================== the modes */

/**
 * Move to a stage.
 *
 * Everything the stage needs — the note that is showing, the depth of field,
 * the machine's face — is read out of STAGE, so a new stage is one row in a
 * table rather than a branch in five different places.
 */
function setMode(m) {
  if(randomRestore){cancelTweens('random-vend');cancelRandomVend();S.busy=false;}
  if (!STAGE[m]) return;
  S.mode = m;
  if(m==='showcase'&&S.hero&&S.heroCode)collection?.add(S.heroCode);
  streetLife?.mode(m);
  const st = STAGE[m];

  S.dofWant = st.dof;
  /* The picture falls away as one piece while the letter is being read.  The
     letter itself is drawn on its own layer, on top of the blur — but that is
     looked after frame by frame, because the layer has to follow the blur and
     not the stage: the blur is already on its way when the stage changes. */
  S.dofFlatWant = st.dofUniform ? 1 : 0;
  if (st.screen === 'grid') setScreen('grid', { labels: WORKS.map((w) => w.title) });
  else if (st.screen === 'insert') setScreen('insert');
  else if (st.screen === 'selected' && S.selected) {
    const work = workAt(S.selected.r, S.selected.c);
    setScreen('selected', { title: work.title, sub: work.sub, price: PRICE[S.selected.c] });
  } else if (st.screen === 'standby') setScreen('standby');

  /* the edge frames: the coin slot while it is still waiting for a coin */
  if (coinGlow) coinGlow.visible = (m === 'machine' && !S.paid);
  if (screenGlow) screenGlow.visible = (m === 'picking');

  /* the navigation */
  document.querySelectorAll('.nav-link').forEach((b) => {
    const on = (b.dataset.nav === 'home' && m === 'home')
      || (b.dataset.nav === 'works' && (m === 'machine' || m === 'picking' || m === 'dispense' || m === 'showcase' || m === 'slides'))
      || (b.dataset.nav === 'profile' && (m === 'mailbox' || m === 'profile'));
    b.classList.toggle('is-active', on);
  });
  const back = $('#nav-back');
  if (back) back.style.opacity = m === 'home' ? '' : '1';

  /* the pointer is somewhere else now, so what it was over is not what it is
     over any more */
  S.hoverMail = false;
  S.hoverMachine = false;
  S.hoverControl = null;
  S.uiDirty = true;
}

/* ============================================================== interaction */

let dragging = false;
let stagePointerId = null, cancelledStageClick = false;
let lastOrbitRelease = -Infinity;
function canVisitCamera(explicit = false) {
  return !(dragging && STAGE[S.mode]?.drag === 'orbit') &&
    (explicit || performance.now() - lastOrbitRelease >= 5000);
}
function finishStageDrag() {
  if (dragging && STAGE[S.mode]?.drag === 'orbit') lastOrbitRelease = performance.now();
  dragging = false;
}
function cancelStageControl() {
  finishStageDrag();
  downAt = null;
  dragMoved = 0;
  cancelledStageClick = true;
  spin.theta = spin.phi = 0;
  S.zoomVel = 0;
  S.heroPose.vel = 0;
  S.envVel = S.envPitchVel = 0;
  const canvas = renderer?.domElement;
  const id = stagePointerId;
  stagePointerId = null;
  if (id !== null && canvas?.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
  canvas?.classList.remove('drag', 'grab');
  pointerOnStage = false; hoverPending = false;
}

let dragMoved = 0;
let lastPtr = { x: 0, y: 0 };
/* where the button went down — a click is a press and a release in the same
   place, and the path in between does not matter */
let downAt = null;
let hoverPending = false, pointerOnStage = false, hoverStamp = -Infinity;
function flushHover(time) {
  if (!pointerOnStage || dragging || (!hoverPending && time-hoverStamp < .1)) return;
  hoverPending=false;hoverStamp=time;
  const hit=hoverHit();
  updateHover(hit);
  renderer.domElement.classList.toggle('grab',!!hit);
}

/**
 * Where the pointer is, and what it can grab.
 *
 * The kind that matters wins over the machine's front plate: the plate is
 * only there to offer "switch view", so a click on the coin slot must still
 * reach the coin slot.
 */
function hoverHit() {
  if (!raycaster || !camera) return null;
  const st = STAGE[S.mode];
  if (!st || !st.hits.length) return null;

  const targets = [];
  if (['home','machine','picking','mailbox'].includes(S.mode)) targets.push(...[...(streetLife?.targets||[]),...(env?.lampTargets||[]),...(streetProps?.targets||[]),...(rainStreet?.targets||[]),...(weather?.targets||[])].filter(o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;}));
  if(S.mode==='home')targets.push(...(HITS.machineBody||[]),...(guigui?.targets||[]));
  for (const kind of st.hits) {
    if (kind === 'hero') { if (S.hero) targets.push(S.hero); }
    else if (kind === 'envelope') { if (S.envelope) targets.push(S.envelope); }
    else targets.push(...(HITS[kind] || []));
  }
  if (!targets.length) return null;

  raycaster.setFromCamera(pointer, (S.mode === 'slides' || S.mode === 'showcase') && anchorCam ? anchorCam : camera);
  if (['home','machine','picking','mailbox'].includes(S.mode)){const animal=streetLife?.pick(raycaster);if(animal)return animal;}
  const hits = raycaster.intersectObjects(targets, true);
  let front = null;
  for (const h of hits) {
    const o = h.object;
    if (o.userData.isOutline) continue;
    const kind = o.userData.hit;
    if (!kind) continue;
    if (kind === 'machineFront') { front = front || { kind, obj: o, point: h.point }; continue; }
    return { kind, obj: o, point: h.point };
  }
  return front;
}

/**
 * The hover that matters: hovering the postbox in front of the machine, or
 * the machine while the postbox has the frame, raises the hand-written
 * "switch view" prompt and moves the focus with it.
 */
function updateHover(hit) {
  const before = `${S.hoverMail}|${S.hoverMachine}`;

  S.hoverControl=hit?.kind;
  if (S.mode === 'machine' || S.mode === 'picking') {
    S.hoverMail = !!hit && hit.kind === 'mailbox';
    S.hoverMachine = false;
  } else if (S.mode === 'mailbox') {
    S.hoverMachine = !!hit && hit.kind === 'machineFront';
    S.hoverMail = false;
  } else {
    S.hoverMail = false;
    S.hoverMachine = false;
    S.hoverControl = null;
  }
  if (before !== `${S.hoverMail}|${S.hoverMachine}`) S.uiDirty = true;
}

/* ============================================================ interaction */

function wireInput(canvas) {
  raycaster = new THREE.Raycaster();
  /* the letter is kept on a layer of its own while it is being read, so the
     pointer has to be able to reach it there */
  raycaster.layers.enable(LETTER_LAYER);
  pointer = new THREE.Vector2();

  let gyroActive = false;
  if (QUALITY.mobile && typeof window !== 'undefined' && 'DeviceOrientationEvent' in window) {
    let baseBeta = null;
    let baseGamma = null;
    const onOrient = (e) => {
      if (STILL || e.beta == null || e.gamma == null) return;
      gyroActive = true;
      if (baseBeta === null || baseGamma === null) {
        baseBeta = e.beta;
        baseGamma = e.gamma;
      } else {
        // Gently adapt neutral hold angle so tilting from any posture stays comfortable.
        baseBeta += (e.beta - baseBeta) * 0.006;
        baseGamma += (e.gamma - baseGamma) * 0.006;
      }
      const dGamma = clamp((e.gamma - baseGamma) / 22, -1, 1);
      const dBeta = clamp((e.beta - baseBeta) / 18, -1, 1);
      parallax.tx = dGamma;
      parallax.ty = -dBeta;
    };
    const startGyro = () => {
      window.addEventListener('deviceorientation', onOrient, { passive: true });
    };
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      const requestOnce = () => {
        DeviceOrientationEvent.requestPermission()
          .then((res) => { if (res === 'granted') startGyro(); })
          .catch(() => {});
      };
      window.addEventListener('pointerdown', requestOnce, { once: true, passive: true });
    } else {
      startGyro();
    }
  }

  const ndc = (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    if (STILL) return;
    if (QUALITY.mobile && (gyroActive || e.pointerType === 'touch')) return;
    parallax.tx = pointer.x;
    parallax.ty = pointer.y;
  };

  // Two-finger pinch-to-zoom state for mobile touchscreens.
  const activeTouches = new Map();
  let pinchDist = 0;
  let wasPinching = false;

  window.addEventListener('pointermove',e=>{if(e.target!==canvas)ndc(e);},{passive:true});
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && activeTouches.has(e.pointerId)) {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouches.size === 2) {
        const pts = [...activeTouches.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinchDist > 8 && dist > 8) {
          const ratio = pinchDist / dist;
          if (S.envelope && (S.envState === 'out' || S.envState === 'center')) {
            S.envScale = clamp(S.envScale / ratio, 0.5, 2.4);
          } else {
            const v = S.viewObj;
            if (v && v.fit && !S.anim) {
              S.zoom = clamp(S.zoom * ratio, ZOOM_MIN, ZOOM_MAX);
              cam.r = radiusFor(v) * S.zoom;
            }
          }
          S.uiDirty = true;
        }
        pinchDist = dist;
        wasPinching = true;
        return;
      }
    }
    ndc(e);
    if (guigui?.inputLocked) { cancelStageControl(); return; }
    // Recover from a release outside the canvas or an interrupted pointer sequence.
    if (dragging && e.pointerId !== stagePointerId) return;
    if (dragging && e.buttons === 0) cancelStageControl();
    const dx = e.clientX - lastPtr.x;
    const dy = e.clientY - lastPtr.y;
    lastPtr.x = e.clientX;
    lastPtr.y = e.clientY;

    const drag = STAGE[S.mode]?.drag;
    if (dragging && drag && !S.anim) {
      dragMoved += Math.hypot(dx, dy);
      if (drag === 'orbit') {
        /* the diorama follows the hand, and the flick keeps its speed */
        const dTheta = -dx * 0.0042;
        const dPhi = -dy * 0.0030;
        cam.theta = clamp(cam.theta + dTheta, TURN_MIN, TURN_MAX);
        cam.phi = clamp(cam.phi + dPhi, TILT_MIN, TILT_MAX);
        /* the speed is capped, so one wild swipe cannot throw the diorama
           round the pole before the damping has eaten it */
        spin.theta = clamp(dTheta * 60, -2.6, 2.6);
        spin.phi = clamp(dPhi * 60, -2.0, 2.0);
      } else if (drag === 'product' && S.hero) {
        /* the product in your hands turns with the hand */
        S.heroPose.yaw = clamp(S.heroPose.yaw + dx * 0.0055, -0.9, 0.9);
        S.heroPose.vel = clamp(dx * 0.0055 * 60, -2.4, 2.4);
      } else if (drag === 'letter' && S.envelope) {
        /* the letter turns the other way round: it lies in the slot with its
           face to the street, so pulling it towards you has to bring its
           right edge towards you */
        S.envYaw = clamp(S.envYaw + dx * 0.0055, -0.9, 0.9);
        S.envVel = clamp(dx * 0.0055 * 60, -2.4, 2.4);
        /* and it tips towards and away from the eye, so the whole face can be
           read and not only the half that happens to be level */
        S.envPitch = clamp(S.envPitch + dy * 0.0045, -LETTER_PITCH, LETTER_PITCH);
        S.envPitchVel = clamp(dy * 0.0045 * 60, -2.4, 2.4);
      }
      canvas.classList.add('drag');
      S.uiDirty = true;
      return;
    }
    if (dragging) return;

    pointerOnStage = true; hoverPending = true;
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (guigui?.inputLocked) { cancelStageControl(); return; }
    if (e.pointerType === 'touch') {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouches.size === 2) {
        const pts = [...activeTouches.values()];
        pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        wasPinching = true;
        dragging = false;
        stagePointerId = null;
        cancelledStageClick = true;
        canvas.classList.remove('drag');
        return;
      }
      if (activeTouches.size > 2) return;
    }
    if(e.button!==0||!e.isPrimary)return;
    cancelledStageClick = false;
    wasPinching = false;
    stagePointerId = e.pointerId;
    ndc(e);
    dragging = true;
    if (STAGE[S.mode]?.drag === 'orbit' && guigui?.task === 'camera') guigui.playerActivity();
    dragMoved = 0;
    downAt = { x: e.clientX, y: e.clientY };
    lastPtr.x = e.clientX;
    lastPtr.y = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  });

  const endDrag = (e) => {
    if (e.pointerType === 'touch') {
      activeTouches.delete(e.pointerId);
      if (activeTouches.size < 2) pinchDist = 0;
    }
    if (e.pointerId !== stagePointerId) return;
    finishStageDrag();
    stagePointerId = null;
    hoverPending = true;
    canvas.classList.remove('drag');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', e => {
    if (e.pointerId === stagePointerId) cancelStageControl();
  });
  canvas.addEventListener('lostpointercapture', endDrag);
  window.addEventListener('blur', cancelStageControl);
  canvas.addEventListener('pointerleave', e => {
    if (!canvas.hasPointerCapture(e.pointerId)) endDrag(e);
    pointerOnStage = false; hoverPending = false;
    canvas.classList.remove('grab');
    parallax.tx = 0;
    parallax.ty = 0;
    S.hoverMail = false;
    S.hoverMachine = false;
    S.hoverControl = null;
    S.uiDirty = true;
  });

  /* The wheel pulls the camera in or out — it gives the lens a push, and the
     push carries on and dies away by itself.  Once the letter is out of the
     postbox the wheel belongs to the letter instead: it is the thing being
     looked at, and the visitor pulls it nearer or pushes it away. */
  canvas.addEventListener('wheel', (e) => {
    const st = STAGE[S.mode];
    if (!st || st.drag === 'product' || S.mode === 'dispense') return;
    e.preventDefault();
    if (S.envelope && (S.envState === 'out' || S.envState === 'center')) {
      const pull = clamp(e.deltaY, -120, 120) * 0.0024;
      S.envScale = clamp(S.envScale * (1 - pull), 0.5, 2.4);
      S.uiDirty = true;
      return;
    }
    const v = S.viewObj;
    if (!v || !v.fit) return;
    const step = clamp(e.deltaY, -120, 120) * 0.0026;
    S.zoomVel = clamp(S.zoomVel + step, -0.85, 0.85);
    S.uiDirty = true;
  }, { passive: false });

  /* The action itself rides on `click`, not on pointerup. */
  canvas.addEventListener('click', (e) => {
    if (cancelledStageClick || guigui?.inputLocked) return;
    ndc(e);
    /* A click is a press and a release in the same place.  The distance
       between the two is what tells a click from a drag — not the length of
       the path the hand took to get there, so a finger that trembles a couple
       of pixels still counts as a click. */
    const moved = downAt ? Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) : 0;
    downAt = null;
    if (moved > 12) return;
    onClick();
  });
}

/**
 * The click.
 *
 * Every branch reads the current stage out of STAGE, so the picture, the
 * clickable things and the note can never fall out of step with each other.
 */
function onClick() {
  const hit = hoverHit();
  const mode = S.mode;
  if (mode === 'slides' && hit?.kind === 'hero') { closeSlides(); return; }
  if(hit?.kind==='guigui'){if(guigui?.state==='parked')achievements?.unlock('guigui');guigui?.click();return;}
  guigui?.playerActivity();
  if(hit?.kind==='snowRoof'||hit?.kind==='snowCliff'){achievements?.unlock('snow');weather.shed(hit);return;}
  if(hit?.kind==='radio'){achievements?.unlock('radio');cancelTweens('collection-insert');collectionTape?.userData.disposeInsertion?.();collectionTape=null;radioMusic.toggle();return;}
  if(hit?.kind==='puddle'){achievements?.unlock('puddle');rainStreet.splash(hit.point);sounds.play('water');return;}
  if(hit?.kind==='luckyKnob'){if(S.paid && !S.busy && ['picking','machine'].includes(mode)){achievements?.unlock('knob');randomVend();}return;}
  if (hit?.kind==='streetLamp'){achievements?.unlock('lamp');env.blink();return;}
  if (hit && streetLife?.click(hit.kind)) {
    if (hit.kind === 'cat') achievements?.unlock('cat');
    else if (hit.kind === 'bird') achievements?.unlock('bird');
    else if (hit.kind === 'streetCan') achievements?.unlock('can');
    return;
  }

  if (mode === 'home') {
    if (hit?.kind === 'mailbox') { achievements?.unlock('mailbox'); goMailbox(); return; }
    if(!hit || !['machineFront','machineBody','coin','screen'].includes(hit.kind))return;
    flyTo(VIEWS.machine, 1.5);
    setMode('machine');
    return;
  }

  if (mode === 'machine') {
    if (!hit) return;
    if (hit.kind === 'coin') { achievements?.unlock('coin'); insertCoin(); return; }
    if (hit.kind === 'mailbox') { achievements?.unlock('mailbox'); goMailbox(); return; }
    return;
  }

  if (mode === 'picking') {
    if (!hit) return;
    if (hit.kind === 'screen') { openPicker(); return; }
    if (hit.kind === 'mailbox') { achievements?.unlock('mailbox'); goMailbox(); return; }
    return;
  }

  if (mode === 'showcase') {
    if (!hit || hit.kind !== 'hero') return;
    openProduct();
    return;
  }

  if (mode === 'mailbox') {
    if (!hit) return;
    if (hit.kind === 'machineFront') { backToMachine(); return; }
    if (hit.kind === 'envelope' || hit.kind === 'mailbox') {
      achievements?.unlock('envelope');
      if (S.envState === 'in') takeEnvelope();
      else if (S.envState === 'out') openProfile();
    }
    return;
  }

  if (mode === 'profile') {
    /* the letter is already out and already in the middle of the picture */
    return;
  }
}

/* ============================================================== sequences */

/* ------------------------------------------------------------- the coin */

/**
 * The coin.
 *
 * It goes in on its edge: a coin that drops flat into the slot is a coin
 * that would not fit.  So the disc stays upright the whole way, and the last
 * stretch is a straight slide down the slit — no wobble, no lying down.
 */
let reusableCoin = null, reusableCoinHalo = null;

function prepareCoin() {
  reusableCoin = createCoin();
  reusableCoinHalo = buildLampGlow([0, 0, 0], .085, [1, .65, .2], 1.6);
  reusableCoin.add(reusableCoinHalo);
  const cs = layout.machine.coin_slot;
  reusableCoin.position.set(cs.x + .16, cs.y + .30, cs.z + .26);
  scene.add(reusableCoin);
  reusableCoin.traverse(o => {
    if (o.material?.map) renderer.initTexture(o.material.map);
  });
}

function hideCoin() {
  if (!reusableCoin) return;
  reusableCoin.visible = false;
  reusableCoin.scale.setScalar(1);
  reusableCoin.rotation.set(0, 0, 0);
  reusableCoinHalo.material.uniforms.uGlowStrength.value = 1.6;
  shadowsDirty = true;
}

function insertCoin() {
  if (S.paid || S.busy) return;
  sounds.play('button');
  S.busy = true;
  S.paid = true;

  const cs = layout.machine.coin_slot;
  const slotPos = new THREE.Vector3(cs.x, cs.y, cs.z + 0.01);
  const coin = reusableCoin;
  const coinHalo = reusableCoinHalo;
  coin.visible = true;
  coin.scale.setScalar(1);
  coinHalo.material.uniforms.uGlowStrength.value = 1.6;
  /* createCoin already stands the disc on its edge; the group keeps that
     pose, so nothing here may lay it flat */
  coin.position.set(cs.x + 0.16, cs.y + 0.30, cs.z + 0.26);
  coin.rotation.set(0, 0, 0);
  shadowsDirty = true;

  const from = coin.position.clone();
  const pre = new THREE.Vector3(cs.x, cs.y, cs.z + 0.17);
  const tag = 'coin';

  /* the fall: it drops onto the slot, still standing */
  tween(0.42, (k) => {
    coin.position.lerpVectors(from, pre, k);
    coin.position.y = from.y + (pre.y - from.y) * (k * k);
    /* a small twist while it is in the air, brought back to zero so the
       last stretch is dead straight */
    coin.rotation.y = Math.sin(k * Math.PI) * 0.42;
  }, easeInCubic, () => {
    /* the last stretch: upright, edge first, straight into the slit */
    tween(0.20, (k) => {
      coin.position.lerpVectors(pre, slotPos, k);
      coin.rotation.set(0, 0, 0);
    }, easeInCubic, () => {
      sounds.play('coin');
      tween(0.14, (k) => {
        coin.scale.setScalar(1 - k);
        coinHalo.material.uniforms.uGlowStrength.value=1.6*(1-k);
      }, easeOutCubic, () => {
        hideCoin();
        sounds.play('ready');
        setScreen('grid', { labels: WORKS.map((w) => w.title) });
        setMode('picking');
        S.busy = false;
      }, tag);
    }, tag);
  }, tag);
}

/* --------------------------------------------------------- the catalogue */

/**
 * The catalogue: five kinds down the panel, five works under each.
 *
 * The panel is the fast way in — no coin, no queue — so it is also what the
 * Works button in the top bar opens.
 */
function buildPickerRows() {
  const rows = $('#pk-rows');
  if (!rows) return;
  rows.innerHTML = '';
  for (const kind of Object.keys(CATEGORIES)) {
    const cat = CATEGORIES[kind];
    const sec = document.createElement('section');
    sec.className = 'pk-cat';

    const head = document.createElement('div');
    head.className = 'pk-cat-head';
    head.innerHTML = `<span class="pk-cat-cn">${cat.label}</span><span class="pk-cat-en">${cat.en}</span>`;
    sec.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'pk-grid';
    for (const work of worksOf(kind)) {
      const idx = WORKS.indexOf(work);
      const r = Math.floor(idx / COLS);
      const c = idx % COLS;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pk-work';
      b.dataset.code = work.code;
      b.innerHTML = `
        <span class="pk-name-cn">${work.title}</span>
        <span class="pk-en">${work.sub}</span>
        <span class="pk-price">${PRICE[c]}</span>`;
      b.addEventListener('click', () => {
        closePanel('#picker');
        choose(r, c);
      });
      grid.appendChild(b);
    }
    sec.appendChild(grid);
    rows.appendChild(sec);
  }
  const sub = $('#pk-sub');
  if (sub) sub.textContent = '点击选择一件作品 / PICK ONE';
  const foot = $('#pk-foot');
  if (foot) foot.textContent = `货道共 ${WORKS.length} 件 · 售完即止`;
}

function openPicker() {
  const el = $('#picker');
  if (!el) return;
  el.classList.remove('hidden');
  el.setAttribute('aria-hidden', 'false');
  S.uiDirty = true;
}

function closePanel(sel) {
  const el = $(sel);
  if (!el) return;
  el.classList.add('hidden');
  el.setAttribute('aria-hidden', 'true');
  S.uiDirty = true;
}

let randomRestore=null;
function cancelRandomVend(){randomRestore?.();randomRestore=null;}
function randomVend(){
  if(!S.paid||S.busy)return;
  S.busy=true;closePanel('#picker');
  const lamps=[];
  for(let r=0;r<5;r++)for(let c=0;c<5;c++){
    const o=world.getObjectByName(`V3 selector lamp ${4-r} ${c}`);
    if(o){const original=o.material,lit=original.clone();lit.color.set('#ff352c');if(lit.emissive){lit.emissive.set('#ff1005');lit.emissiveIntensity=5;}lamps.push({o,original,lit,r,c});}
  }
  const winner=Math.floor(Math.random()*25),r=Math.floor(winner/5),c=winner%5;
  let last=-1,active=null;
  randomRestore=()=>{for(const l of lamps){l.o.material=l.original;l.lit.dispose();}streetProps.knob.quaternion.copy(streetProps.home);};
  tween(2.4,k=>{
    streetProps.knob.quaternion.copy(streetProps.home);streetProps.knob.rotateZ(-Math.PI*2*easeInOutCubic(k));
    // Rapid steps slow down naturally; last .35 seconds hold the winning lamp.
    const step=k>.86?99:Math.floor(26*(1-Math.pow(1-k/.86,2)));
    if(step!==last){last=step;if(active)active.o.material=active.original;
      active=step===99?lamps.find(l=>l.r===r&&l.c===c):lamps[Math.floor(Math.random()*lamps.length)];
      if(active)active.o.material=active.lit;sounds.play('select',.55);
    }
  },k=>k,()=>{cancelRandomVend();S.busy=false;choose(r,c);},'random-vend');
}

let restoreSelector=null;
function choose(r, c) {
  if (S.busy) return;
  achievements?.unlock('buy');
  sounds.play('select');
  S.busy = true;
  S.selected = { r, c };
  const work = workAt(r, c);
  setScreen('selected', { title: work.title, sub: work.sub, price: PRICE[c] });
  const lamp=world.getObjectByName(`V3 selector lamp ${4-r} ${c}`);
  const previous=lamp?.material;
  const lampZ=lamp?.position.z;
  restoreSelector=()=>{
    if(lamp){if(lamp.material!==previous)lamp.material.dispose();lamp.material=previous;lamp.position.z=lampZ;}
    restoreSelector=null;
  };
  if(lamp){lamp.material=previous.clone();lamp.material.color.set('#ff352c');if(lamp.material.emissive){lamp.material.emissive.set('#ff1808');lamp.material.emissiveIntensity=5;}}
  tween(.55,k=>{if(lamp)lamp.position.z=lampZ-Math.sin(k*Math.PI)*.003;},easeInOutCubic,()=>{
    dispense(work,r,c,false);
    tween(.6,()=>{},k=>k,()=>{restoreSelector?.();},'selector-release');
  },'choose');
}

/* -------------------------------------------------------------- dispense */

/**
 * The choreography of a purchase.
 *
 *  1. the product at the front of the shelf is pushed forward and tips over
 *  2. the queue behind it lets go in a wave and closes up
 *  3. the fallen product is recycled to the back of the case, so the shelf
 *     never looks picked-over
 *  4. the camera follows the product down to the retrieval door
 *  5. the door opens, the product comes out, and it flies to the middle of
 *     the frame — with the lens locked on it the whole way
 */
function dispense(work, r, c, probe) {
  const code = `${SLOT_LETTERS[r]}${c + 1}`;
  const slot = S.products.slots.get(code);
  if (!slot || !slot.copies.length) { S.busy = false; return; }

  setMode('dispense');
  const tag = 'dispense';
  cancelTweens(tag);
  const token = ++S.seq;

  const front = slot.copies[0];
  const home = front.home.clone();

  /* the product the visitor receives is a clone of the one in the shelf, and
     it is taken *before* the shelf tips over — the one you are handed stands
     up straight; the one left behind falls. */
  const hero = createHero(work, code, slot);
  const stockSize = (manifest.stocks?.[code]?.[0]?.size || [0.1, 0.1, 0.1]);
  const realMax = Math.max(stockSize[0], stockSize[1], stockSize[2]);
  S.heroScale0 = clamp(realMax / 0.40, 0.12, 1);

  /* The product does not fall out of the machine.  It tips forward inside the
     case and drops down the chute behind the glass, and only the door at the
     bottom of the machine gives it up. */
  const chute = new THREE.Vector3(
    home.x,
    layout.machine.flap.y - 0.055 + (stockSize[1] || 0.2) * 0.40,
    layout.machine.flap.z - 0.075,
  );

  if (probe) {
    tween(0.45, (k) => {
      pushForward(front, home, k, chute);
      advanceQueue(slot, k);
    }, easeInOutCubic, () => {
      recycle(slot, front);
      /* a rehearsal, not a purchase: the case is put back the way it was */
      resetQueue(slot);
      if (QUALITY.mobile) applyMobileShelfLOD(S.products, 0);
      startDelivery(work, slot, hero, token, probe);
    }, tag);
    return;
  }

  /* 1 + 2: the product falls, the queue closes up behind it */
  tween(0.80, (k) => {
    pushForward(front, home, k, chute);
    advanceQueue(slot, k);
  }, easeInOutCubic, () => {
    recycle(slot, front);
    startDelivery(work, slot, hero, token, probe);
  }, tag);
}

/**
 * The product at the front of the shelf goes over the edge.
 *
 * It goes over the edge *inside* the machine: it tips forward a little and
 * drops down the chute to the retrieval door, where the glass is still in
 * front of it.  A product that falls out of the front of the case is not in a
 * vending machine any more, it is on the pavement.
 */
function pushForward(front, home, k, chute) {
  front.pivot.position.z = home.z + (chute.z - home.z) * k;
  front.pivot.position.y = home.y + (chute.y - home.y) * (k * k);
  front.pivot.rotation.x = 1.05 * k;
}

/**
 * Put the fallen product back at the back of the case.
 *
 * The case has to look full at every moment, and the line of goods is a
 * queue: so the one that fell is turned around and stood at the very back,
 * and the queue closes up behind it.  Nothing is created and nothing is
 * thrown away — the same twenty-five objects turn over and over.
 */
function recycle(slot, front) {
  const copies = slot.copies;
  const homes = copies.map((cp) => cp.home.z);
  const rest = copies.slice(1);

  /* everybody who was behind the fallen product takes its place */
  for (let i = 0; i < rest.length; i++) {
    rest[i].home.z = homes[i];
    rest[i].pivot.position.z = homes[i];
  }
  /* and the fallen product goes to the very back */
  front.home.z = homes[homes.length - 1];
  front.pivot.position.copy(front.home);
  front.pivot.quaternion.identity();

  slot.copies = [...rest, front];
  slot.front = slot.copies[0];
  slot.restZ = slot.copies.map((cp) => cp.home.z);

  /* the printed label belongs to whatever is at the front */
  if (slot.label && slot.label.parent !== slot.front.pivot) {
    slot.label.parent?.remove(slot.label);
    slot.front.pivot.add(slot.label);
  }
}

/**
 * The last half of the purchase: the door opens, the product comes out, and
 * the camera never takes its eyes off it.
 */
function startDelivery(work, slot, hero, token, probe) {
  sounds.play('drop');
  diag?.note(`DELIVERY ${work.code} programs=${renderer.info.programs.length}`);
  const tag = 'dispense';
  const f = layout.machine.flap;

  /* the camera goes to the retrieval door */
  const doorView = {
    key: 'flap',
    tgt: [S.flap ? S.flap.position.x : f.x, (S.flap ? S.flap.position.y : f.y) - 0.02, f.z + 0.02],
    theta: 0, phi: 1.500, r: 0.95,
  };
  flyTo(doorView, 1.2);

  /* the door opens on the .blend's own curve */
  setFlap('opening');
  sounds.play('flap');

  /* the product appears in the tray, at its own size */
  const transit = slot.transit || productTransit(localVertices(hero), S.heroScale0);
  hero.position.copy(transit.start);
  hero.scale.setScalar(S.heroScale0);
  hero.rotation.set(transit.pitch, 0, 0);
  hero.traverse((o) => { if (o.isMesh) o.userData.hit = 'hero'; });
  scene.add(hero);
  S.hero = hero;
  S.heroWork = work;
  S.heroCode = work.code;
  S.heroSlot = slot;
  S.heroFade = .35;
  S.heroOpacity = 0;
  S.heroIdle = 0;
  S.heroPose.yaw = -0.30;
  S.heroPose.pitch = -0.22;
  S.heroRig = makeHeroRig();
  /* the door may not come down while the product is still in the tray */
  S.heroClear = false;
  shadowsDirty = true;

  if (probe) {
    hero.scale.setScalar(1);
    S.heroBase = showcaseAnchor();
    hero.position.copy(S.heroBase);
    hero.rotation.set(S.heroPose.pitch, S.heroPose.yaw, 0);
    S.heroFade = 1;
    S.heroOpacity = 1;
    jumpTo(VIEWS.showcase);
    setMode('showcase');
    showHeroCard();
    return;
  }

  // Wait for the GLB door's full opening, then translate without growth/rotation.
  tween((manifest.flapAnim?.tOpen || .5) + .06, () => {}, k => k, () => {
    if (token !== S.seq) return;
    diag?.note(`TRAY_MOVE programs=${renderer.info.programs.length}`);
    tween(.18,k=>{S.heroOpacity=k;},easeInOutCubic,null,'hero-reveal');
    tween(.58, k => {
      hero.position.lerpVectors(transit.start, transit.outside, k);
    }, easeInOutCubic, () => {
      if (token !== S.seq) return;
      diag?.note(`TRAY_CLEAR programs=${renderer.info.programs.length}`);
      const target = showcaseAnchor();
      const from = hero.position.clone();
      const ctrl = from.clone().lerp(target, 0.5).add(new THREE.Vector3(0, 0.20, 0.06));
      /* The camera does not chase the product.  It goes to the framing the
         product is flying into — the product is on the axis of that framing, so
         it arrives in the middle of the picture on its own, and a lens that
         chased it would only ever be half a step behind. */
      flyTo(VIEWS.showcase, 1.25);
      tween(1.05, (k) => {
        const a = from.clone().lerp(ctrl, k);
        const b = ctrl.clone().lerp(target, k);
        hero.position.copy(a.lerp(b, k));
        hero.scale.setScalar(lerp(S.heroScale0, 1, k));
        hero.rotation.y = lerp(0, S.heroPose.yaw, k);
        hero.rotation.x = lerp(transit.pitch, S.heroPose.pitch, k);
        S.heroFade = .35+.65*k;
        S.dofFlatWant = THREE.MathUtils.smoothstep(k,.5,1);
      }, easeInOutCubic, () => {
        if (token !== S.seq) return;
        S.follow = null;
        S.heroClear = true;      /* the product is out: the door may close */
        S.heroBase = showcaseAnchor();
        hero.position.copy(S.heroBase);
        hero.scale.setScalar(1);
        hero.rotation.set(S.heroPose.pitch, S.heroPose.yaw, 0);
        /* the camera settles on the showcase framing */
        // Keep the in-flight camera curve; starting it again here caused a hitch.
        S.busy = false;
        setMode('showcase');
        showHeroCard();
      }, tag);
    }, tag);
  }, tag);
}

/**
 * Where the product is held while it is being looked at: on the axis of the
 * showcase framing, a little in front of where the camera is aiming.
 */
function showcaseAnchor() {
  const v = VIEWS.showcase;
  const state = {
    tgt: new THREE.Vector3(...v.tgt),
    r: radiusFor(v),
    theta: v.theta,
    phi: v.phi,
  };
  const p = camPosition(state, new THREE.Vector3());
  const dir = new THREE.Vector3(...v.tgt).sub(p).normalize();
  return p.addScaledVector(dir, SHOWCASE_DIST);
}

/**
 * The display light that belongs to the product in your hands.
 *
 * The .blend lights a machine standing in the open; the product you are
 * holding is half a metre in front of that machine, in the dark, and without
 * a light of its own it reads as a black slab.
 */
let sharedHeroRig = null;
function makeHeroRig() {
  if (sharedHeroRig) return sharedHeroRig;
  const key = QUALITY.mobile
    ? new THREE.PointLight(new THREE.Color(1.0, 0.93, 0.84), 0, 4.0, 2)
    : new THREE.RectAreaLight(new THREE.Color(1.0, 0.93, 0.84), 0, 0.80, 0.80);
  const rim = QUALITY.mobile
    ? new THREE.PointLight(new THREE.Color(0.42, 0.52, 1.0), 0, 4.0, 2)
    : new THREE.RectAreaLight(new THREE.Color(0.42, 0.52, 1.0), 0, 0.65, 0.65);
  const halo = buildLampGlow([0, 0, 0], 0.62, [0.46, 0.60, 1.0], 0);

  // Product softboxes belong only to its own layer, never to the street.
  // This keeps the vending machine lighting stable when the product leaves.
  const rig = { key, rim, halo, keyI: QUALITY.mobile ? 2.6 : 22, rimI: QUALITY.mobile ? 1.8 : 16 };
  if (heroLayer) {
    /* the same two lights, for the little canvas the product stands in:
       without them it would be a black slab over the deck.  The soft glow
       behind the product stays behind: it is light in the air, and a sheet of
       light lying over the deck would read as a hole in it. */
    const k2 = key.clone();
    const r2 = rim.clone();
    heroLayer.scene.add(k2, r2);
    heroLayer.rig = { key: k2, rim: r2 };
  }
  sharedHeroRig = rig;
  return rig;
}

function clearHeroRig() {
  if (!S.heroRig) return;
  const { key, rim, halo } = S.heroRig;
  // Keep the light count stable: removing/readding RectAreaLights changes
  // every lit material's shader variant, causing a first-delivery stall.
  key.intensity = rim.intensity = 0;
  halo.visible = false;
  halo.material.uniforms.uGlowStrength.value = 0;
  if (heroLayer?.rig) {
    heroLayer.rig.key.intensity = heroLayer.rig.rim.intensity = 0;
  }
  S.heroRig = null;
  S.heroFade = 0;
}

function clearHero() {
  cancelTweens("product-open"); cancelTweens("slides"); cancelTweens("hero-return"); cancelTweens("hero-reveal"); S.heroReturning=false; S.opening=false; S.closingSlides=false; S.openingTilt=0;
  if (S.hero) {
    /* The product in your hands is a clone of the product on the shelf, and
       a clone shares the geometry it was cloned from.  So it is taken off the
       stage and left to the collector — disposing its geometry would take
       the shelf's geometry with it.  It is taken off wherever it is standing:
       over the deck that is the little canvas, not the street. */
    S.hero.removeFromParent();
  }
  S.hero = null;
  S.heroWork = null;
  S.heroCode = null;
  S.heroSlot = null;
  S.heroBase = null;
  S.heroMix = 0;
  S.heroCorner = null;
  S.heroFromCollection = false;
  S.heroScreenFlight = null;
  clearHeroRig();
  $('#heroCard')?.classList.add('hidden');
  $('#heroTapeBtn')?.classList.add('hidden');
  $('#heroTapeBtn')?.classList.add('hidden');
  shadowsDirty = true;
}

function geometryDispose(o) {
  if (o.isMesh && !o.userData.isOutline) o.geometry?.dispose?.();
}

/* -------------------------------------------------------------- showcase */

/** the name card under the product */
function showHeroCard() {
  const work = S.heroWork;
  if (!work) return;
  const cat = CATEGORIES[work.kind];
  const slot = S.heroSlot;
  const card = $('#heroCard');
  if (!card) return;
  card.innerHTML = `
    <div class="hc-name">${work.title}</div>
    <div class="hc-en">${work.sub}</div>
    <div class="hc-desc">${work.desc}</div>
    <div class="hc-meta">${cat.label} · ${work.year} · ${work.tools}${slot ? ` · ${PRICE[slot.col]}` : ''}</div>`;
  card.classList.remove('hidden');
  const tapeBtn = $('#heroTapeBtn');
  if (tapeBtn) tapeBtn.classList.toggle('hidden', work.kind !== 'tape');
  placeHeroCard();
  S.uiDirty = true;

  if (new URLSearchParams(location.search).get('debug') === 'hero') {
    console.log('[showcase]', JSON.stringify({
      heroPos: S.hero.position.toArray().map((v) => +v.toFixed(3)),
      anchor: showcaseAnchor().toArray().map((v) => +v.toFixed(3)),
      cam: camera.position.toArray().map((v) => +v.toFixed(3)),
      view: [window.innerWidth, window.innerHeight],
    }));
  }
}

function backToMachine() {
  clearHero();
  S.busy = false;
  S.selected = null;
  cancelTweens('dispense');
  /* the letter goes back into the postbox when the visitor walks away from it */
  suckEnvelope();
  flyTo(VIEWS.machine, 1.4);
  setMode(S.paid ? 'picking' : 'machine');
}

function showcaseFromCollection(work, rect) {
  if (!work || S.busy || S.opening || S.closingSlides) return;
  const slot = S.products.slots.get(work.code);
  if (!slot) return;
  const prevMode = S.mode === 'showcase' || S.mode === 'slides'
    ? (S.collectionReturnMode || 'home')
    : S.mode;
  S.collectionReturnMode = ['home', 'machine', 'picking', 'mailbox'].includes(prevMode) ? prevMode : 'home';
  if (S.mode === 'slides') { closePanel('#slides'); }
  closePanel('#picker');
  closePanel('#profile');
  cancelTweens('dispense');
  cancelTweens('collection-showcase');
  cancelTweens('collection-insert');
  collectionTape?.userData.disposeInsertion?.();
  collectionTape = null;
  clearHero();
  collection?.close?.();

  const token = ++S.seq;
  S.busy = true;
  const hero = createHero(work, work.code, slot);
  hero.traverse((o) => { if (o.isMesh) o.userData.hit = 'hero'; });

  // Use the exact same VIEWS.showcase framing & product lighting as a purchase.
  // Interpolate in screen space each frame so the item flies in a razor-straight line from the
  // top-right tray cell to screen center with zero left detour while the camera moves.
  const startX = rect ? rect.left + rect.width * 0.5 : window.innerWidth * 0.88;
  const startY = rect ? rect.top + rect.height * 0.5 : window.innerHeight * 0.14;
  S.collectionOrigin = { x: startX, y: startY };

  camera.updateMatrixWorld(true);
  hero.position.copy(screenToWorld(startX, startY, SHOWCASE_DIST, new THREE.Vector3(), anchorCam || camera));
  hero.scale.setScalar(0.16);
  hero.rotation.set(-0.12, -0.10, 0);
  scene.add(hero);

  S.hero = hero;
  S.heroWork = work;
  S.heroCode = work.code;
  S.heroSlot = slot;
  S.heroFromCollection = true;
  S.heroFade = 0.35;
  S.heroOpacity = 1;
  S.heroIdle = 0;
  S.heroPose.yaw = -0.30;
  S.heroPose.pitch = -0.22;
  S.heroRig = makeHeroRig();
  S.heroClear = true;
  shadowsDirty = true;

  // Move hero to heroLayer immediately and warm-upload before starting the flight clock
  // so there is zero mid-flight GPU texture-upload stall.
  placeHero(true);
  if (heroLayer) renderHeroLayer();

  const dur = 0.72;
  flyTo(VIEWS.showcase, dur);
  // Stamp start on the first rendered frame so click-frame setup never eats into frame 1 of the glide.
  if (S.anim) S.anim.start = null;
  S.dofWant = STAGE.showcase.dof;
  S.dofFlatWant = 1;
  S.heroScreenFlight = {
    dir: 'in',
    token,
    start: null,
    dur: dur * 1000,
    x0: startX, y0: startY,
    x1: window.innerWidth * 0.5, y1: window.innerHeight * 0.5,
    s0: 0.16, s1: 1,
    yaw0: -0.10, yaw1: S.heroPose.yaw,
    pitch0: -0.12, pitch1: S.heroPose.pitch,
    fade0: 0.35, fade1: 1,
  };
}

function returnFromCollectionShowcase() {
  if (!S.hero || S.heroReturning) {
    const backMode = S.collectionReturnMode || 'home';
    const backView = backMode === 'mailbox' ? VIEWS.mailbox : (backMode === 'machine' || backMode === 'picking') ? VIEWS.machine : VIEWS.home;
    clearHero();
    S.busy = false;
    S.dofFlatWant = 0;
    flyTo(backView, 0.72);
    setMode(backMode);
    return;
  }
  const backMode = S.collectionReturnMode || 'home';
  const backView = backMode === 'mailbox' ? VIEWS.mailbox : (backMode === 'machine' || backMode === 'picking') ? VIEWS.machine : VIEWS.home;
  const hero = S.hero;
  const token = ++S.seq;
  const dockEl = document.querySelector('#collection .collection-trigger');
  const dockRect = dockEl?.getBoundingClientRect();
  const endX = dockRect ? dockRect.left + dockRect.width * 0.5 : (S.collectionOrigin?.x ?? window.innerWidth - 56);
  const endY = dockRect ? dockRect.top + dockRect.height * 0.5 : (S.collectionOrigin?.y ?? 96);

  S.heroReturning = true;
  S.busy = true;
  S.heroBase = null;
  $('#heroCard')?.classList.add('hidden');
  $('#heroTapeBtn')?.classList.add('hidden');
  setMode('returning');
  const dur = 0.65;
  flyTo(backView, dur);
  if (S.anim) S.anim.start = null;
  S.dofWant = STAGE[backMode]?.dof ?? 0;
  S.dofFlatWant = 0;

  S.heroScreenFlight = {
    dir: 'out',
    token,
    backMode,
    start: null,
    dur: dur * 1000,
    x0: window.innerWidth * 0.5, y0: window.innerHeight * 0.5,
    x1: endX, y1: endY,
    s0: hero.scale.x || 1, s1: 0.14,
    yaw0: hero.rotation.y, yaw1: hero.rotation.y + 0.25,
    pitch0: hero.rotation.x, pitch1: hero.rotation.x,
    fade0: S.heroFade, fade1: 0,
  };
}

function insertShowcaseTapeToRadio() {
  if (!S.hero || S.heroWork?.kind !== 'tape' || S.mode !== 'showcase' || S.opening) return;
  const work = S.heroWork;
  const slot = S.heroSlot;
  const index = Number(work.code[1]) - 1;
  const radio = world.getObjectByName('V64_Radio');
  if (!slot || !radio) return;

  const returnMode = S.heroFromCollection ? (S.collectionReturnMode || 'home') : (S.paid ? 'picking' : 'machine');
  const returnView = returnMode === 'mailbox' ? VIEWS.mailbox : (returnMode === 'machine' || returnMode === 'picking') ? VIEWS.machine : VIEWS.home;

  // Capture current hero world transform before clearing the showcase hero.
  S.hero.updateWorldMatrix(true, false);
  world.updateWorldMatrix(true, false);
  const startWorldPos = S.hero.getWorldPosition(new THREE.Vector3());
  const startWorldQuat = S.hero.getWorldQuaternion(new THREE.Quaternion());
  const startScale = S.hero.scale.x || 1;
  const invWorldQuat = world.getWorldQuaternion(new THREE.Quaternion()).invert();
  const startLocalPos = world.worldToLocal(startWorldPos.clone());
  const startLocalQuat = invWorldQuat.clone().multiply(startWorldQuat);

  const token = ++S.seq;
  S.busy = true;
  // Unlock & start cassette audio synchronously inside the click gesture, fading in when the tape enters the deck.
  void radioMusic.playTape(index, 'player', { delayMs: 920 });
  $('#heroTapeBtn')?.classList.add('hidden');
  $('#heroCard')?.classList.add('hidden');
  cancelTweens('collection-insert');
  collectionTape?.userData.disposeInsertion?.();
  collectionTape = null;
  clearHero();
  S.dofFlatWant = 0;

  // Build the 3D radio insertion cassette and read its deck-front alignment pose.
  const tapeObj = createHero(work, work.code, slot);
  const insertion = createRadioInsertion(world, tapeObj);
  if (!insertion) { S.busy = false; flyTo(returnView, 1.0); setMode(returnMode); return; }
  collectionTape = tapeObj;
  insertion.tick(0);
  const deckPos = tapeObj.position.clone();
  const deckQuat = tapeObj.quaternion.clone();
  const deckScale = 0.21;

  // Frame the radio cleanly from the front-left & slightly elevated to stay 100% clear of the stacked soda cans.
  radio.updateWorldMatrix(true, false);
  const rPos = radio.getWorldPosition(new THREE.Vector3());
  const rFwd = new THREE.Vector3(0, 0, 1).transformDirection(radio.matrixWorld);
  const radioView = {
    tgt: [rPos.x, rPos.y + 0.14, rPos.z],
    r: 1.18,
    theta: Math.atan2(rFwd.x, rFwd.z) - 0.36,
    phi: 1.14,
  };

  // Place tape back at screen-center launch point and fly both tape & camera smoothly to the radio.
  tapeObj.position.copy(startLocalPos);
  tapeObj.quaternion.copy(startLocalQuat);
  tapeObj.scale.setScalar(startScale);
  const flightCtrl = startLocalPos.clone().lerp(deckPos, 0.5).add(new THREE.Vector3(0, 0.22, 0.18));
  flyTo(radioView, 1.0);

  tween(0.92, (k) => {
    if (token !== S.seq) return;
    const a = startLocalPos.clone().lerp(flightCtrl, k);
    const b = flightCtrl.clone().lerp(deckPos, k);
    tapeObj.position.copy(a.lerp(b, k));
    tapeObj.quaternion.slerpQuaternions(startLocalQuat, deckQuat, k);
    tapeObj.scale.setScalar(lerp(startScale, deckScale, k));
  }, easeInOutCubic, () => {
    if (token !== S.seq) return;
    // Phase 2: slide cassette into the radio deck (audio already unlocked on click & fades in here).
    sounds.play('tape');
    achievements?.unlock('tape');
    tween(1.15, (k) => {
      if (token !== S.seq) return;
      insertion.tick(k);
    }, (t) => t, () => {
      insertion.dispose();
      if (collectionTape === tapeObj) collectionTape = null;
      if (token !== S.seq) return;
      // Phase 3: brief beat at the radio, then glide camera smoothly back to the saved viewpoint.
      tween(0.45, () => {}, (k) => k, () => {
        if (token !== S.seq) return;
        flyTo(returnView, 1.1);
        S.busy = false;
        setMode(returnMode);
      }, 'collection-insert');
    }, 'collection-insert');
  }, 'collection-insert');
}

/* ------------------------------------------------------------ the slides */

/**
 * The slide index, if the site ships one.
 *
 * A missing file is not an error: the picture then falls back to pages drawn
 * at runtime, one per work, in the same ink as the interface.
 */
async function loadSlideIndex() {
  try {
    const url = new URL('works/slides.json', document.baseURI).href;
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) return null;
    const j = await res.json();
    const map = (j && j.works && typeof j.works === 'object') ? j.works : j;
    return map && typeof map === 'object' ? map : null;
  } catch {
    return null;
  }
}

/**
 * A page drawn at runtime.
 *
 * It has to look like the rest of the site: the same near-black, the same
 * grid, the same one accent line, and the work's own name on it.
 *
 * It is drawn on a canvas and left on it — the page is turned into an object
 * url when it is asked for, and that encoding is left to the browser's own
 * thread.  Encoding twenty-five pages of png up front, in one go, is what made
 * the deck stutter on the way in.
 */
function drawPlaceholder(work, index) {
  const W = 1200, H = 800;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const cat = CATEGORIES[work.kind];

  ctx.fillStyle = '#0A090C';
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(237,231,220,.045)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

  ctx.fillStyle = cat.tint || '#E24E2B';
  ctx.fillRect(90, 150, 96, 3);

  ctx.fillStyle = 'rgba(237,231,220,.42)';
  ctx.font = '500 20px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(`${String(index + 1).padStart(2, '0')} / ${WORKS.length}  ·  ${work.code}  ·  ${cat.en.toUpperCase()}`, 90, 120);

  ctx.fillStyle = '#EDE7DC';
  ctx.font = '300 74px "Noto Sans SC", "PingFang SC", sans-serif';
  ctx.fillText(work.title, 90, 300);

  ctx.fillStyle = 'rgba(237,231,220,.55)';
  ctx.font = '500 26px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(work.sub, 90, 356);

  ctx.fillStyle = 'rgba(237,231,220,.34)';
  ctx.font = '300 24px "Noto Sans SC", "PingFang SC", sans-serif';
  const desc = work.desc.length > 34 ? `${work.desc.slice(0, 34)}…` : work.desc;
  ctx.fillText(desc, 90, 430);

  ctx.fillStyle = 'rgba(237,231,220,.22)';
  ctx.font = '500 18px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(`${work.year}  ·  ${work.tools}`, 90, 690);

  ctx.strokeStyle = 'rgba(237,231,220,.12)';
  ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
  return c;
}

/**
 * The pages that were drawn at runtime, kept as object urls.
 *
 * The key is the page's place in the deck.  An object url is a pointer to a
 * blob the browser already has: unlike a data url it costs nothing to hand
 * over, and unlike a png encoded on the spot it does not stop the page.
 */
const slideDrawings = new Map();
/** the pages that are being drawn right now */
const slideDrawing = new Set();
/** an empty page, shown while the real one is on its way */
const SLIDE_BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/**
 * Draw one page and hand back its url — when it is already drawn.
 *
 * The first time a page is asked for it is drawn and encoded in the
 * background; the url arrives later, and the caller is told so through
 * `done`.  Nothing waits for it.
 */
function drawSlidePage(index, page, done) {
  const hit = slideDrawings.get(index);
  if (hit) { if (done) done(hit); return hit; }
  if (slideDrawing.has(index)) { if (done) done(null); return null; }
  slideDrawing.add(index);
  const canvas = drawPlaceholder(page.work, page.drawn ?? index);
  canvas.toBlob((blob) => {
    slideDrawing.delete(index);
    if (!blob) { if (done) done(null); return; }
    const url = URL.createObjectURL(blob);
    slideDrawings.set(index, url);
    /* the deck may have moved on while the page was being drawn */
    const img = $('#sl-img');
    if (img && img.dataset.slide === String(index)) img.src = url;
    if (done) done(url);
  }, 'image/png');
  return null;
}

/**
 * The pages that are not on the screen are drawn while the browser is idle,
 * so that turning to the next work is as quick as the first one.
 */
function warmSlidePages() {
  const pages = S.slides.pages;
  if (!pages.length) return;
  let i = 0;
  const idle = window.requestIdleCallback
    ? (fn) => window.requestIdleCallback(fn, { timeout: 2000 })
    : (fn) => setTimeout(fn, 80);
  const step = () => {
    while (i < pages.length) {
      const k = i++;
      const page = pages[k];
      if (page.src || slideDrawings.has(k) || slideDrawing.has(k)) continue;
      /* one page at a time, and the next one is only asked for when this
         one is finished — the deck is never holding a queue of encodings */
      drawSlidePage(k, page, () => idle(step));
      return;
    }
  };
  idle(step);
}

/**
 * The pages of the deck: one per work, or several if the site ships them.
 *
 * `public/works/slides.json` is the index: every key is a work id, every
 * value is a list of pages.  A page is either a path or an object with a
 * `src` and an optional `caption`.  An empty list means the work has no
 * slides yet, and it gets a page drawn at runtime instead.
 */
function buildSlidePages() {
  const pages = [];
  const data = S.slides.data;
  WORKS.forEach((work, i) => {
    const entry = data ? (data[work.id] ?? data[work.code] ?? data[work.code.toLowerCase()]) : null;
    const list = Array.isArray(entry) ? entry
      : (typeof entry === 'string' ? [entry]
        : (entry && Array.isArray(entry.pages) ? entry.pages : null));

    let drew = false;
    if (list && list.length) {
      list.forEach((item, k) => {
        const src = typeof item === 'string' ? item : (item && item.src);
        if (!src) return;
        drew = true;
        pages.push({
          work,
          /* the paths in the index are written relative to the site root */
          src: new URL(src, document.baseURI).href,
          caption: (item && item.caption) || '',
          page: k,
        });
      });
    }
    if (!drew) {
      /* A page that has to be drawn at runtime is not drawn yet: it is drawn
         when the deck is opened, one at a time, in the background. */
      pages.push({ work, src: null, caption: '', page: 0, drawn: i });
    }
  });
  return pages;
}

/**
 * Where the product stands while the deck is open: over the top-left corner
 * of the picture.
 *
 * It is worked out once, when the deck opens, and it is remembered from then
 * on.  The deck is a piece of html that can be taken off the page at any
 * moment — and when it goes, the rectangle it was measured in goes with it,
 * so a corner that is worked out afresh every frame collapses into the very
 * first pixel of the screen the moment the deck is closed.  That is what used
 * to make the product shrink to a speck in the corner and then jump back to
 * the middle of the picture.
 *
 * So the corner is a place in the street, not a place on the panel: the
 * product travels out to it and back again, whatever the deck is doing.
 */
function heroCorner() {
  const camRef = anchorCam || camera;
  const base = S.heroBase || (S.hero ? S.hero.position.clone() : new THREE.Vector3());
  /* the corner is measured at the distance the product already stands at, so
     the size it is given there is the size it reads on the screen */
  const dist = camRef.position.distanceTo(base);
  const perPx = (2 * Math.tan((camRef.fov * Math.PI) / 360) * dist) / window.innerHeight;
  const stage = $('#sl-stage');
  const r = S.slideRect || (stage ? stage.getBoundingClientRect() : null);
  const boxH = r && r.height ? r.height : window.innerHeight * 0.55;
  const boxW = r && r.width ? r.width : window.innerWidth * 0.55;
  /* The product is an accent in the corner of the deck.  It is measured on
     its long side as well as on its height: a tape is a wide flat thing, and
     one that is a quarter of the deck high would sprawl across the page. */
  const scale = clamp(Math.min(
    ((boxH * 0.28) * perPx) / (S.heroUnitH || 0.4),
    ((boxW * 0.28) * perPx) / (S.heroUnitW || 0.3),
  ), 0.05, 0.9);
  const hPx = (S.heroUnitH || 0.4) * scale / perPx;
  const wPx = (S.heroUnitW || 0.3) * scale / perPx;
  /* where the product stands on the screen: the corner of the deck */
  const cx = Math.max(wPx * .55 + 12, (r ? r.left : window.innerWidth * .12) + wPx * .08);
  const cy = Math.max(96 + hPx * .5, (r ? r.top : window.innerHeight * .30) - hPx * .20);
  return { pos: screenToWorld(cx, cy, dist, new THREE.Vector3(), camRef), scale };
}

function openProduct() {
  if (!S.hero || S.opening) return;
  const hero = S.hero, token = S.seq;
  S.opening = true;
  cancelTweens('hero-swap-open');
  cancelTweens('product-open');
  const opening = hero._opening || (hero._opening = createOpening(hero, S.heroWork.kind));
  opening.tick(0);
  sounds.play(({book:'paper',can:'can',pouch:'pouch',capsule:'capsule',tape:'tape'})[S.heroWork.kind]);
  $('#heroCard')?.classList.add('hidden');
  $('#heroTapeBtn')?.classList.add('hidden');
  tween(opening.duration, (k) => { opening.tick(k); }, (k) => k, () => {
    if (token !== S.seq || hero !== S.hero) { S.opening = false; return; }
    openSlides();
    S.opening = false;
  }, 'product-open');
}

function openSlides() {
  if (!S.hero) return;
  /* the list of pages is kept: it is only a list, and rebuilding it would
     throw away the pages that have already been drawn */
  if (!S.slides.pages.length) S.slides.pages = buildSlidePages();
  measureHero();
  const el = $('#slides');
  if (el) {
    el.classList.remove('hidden', 'sl-closing');
    el.setAttribute('aria-hidden', 'false');
  }
  layoutSlides();
  buildSlideDots();
  /* the deck opens on the work that was just bought */
  let start = 0;
  const pages = S.slides.pages;
  for (let i = 0; i < pages.length; i++) {
    if (pages[i].work.code === S.heroCode) { start = i; break; }
  }
  showSlide(start);
  setMode('slides');
  /* where the product is going to stand is worked out once, here */
  S.heroCorner = heroCorner();
  /* the product goes to the top-left corner of the picture */
  cancelTweens('slides');
  const from = S.heroMix;
  setDeckProgress(from);
  tween(0.85, (k) => { S.heroMix = lerp(from, 1, k); setDeckProgress(S.heroMix); }, easeInOutCubic, null, 'slides');
  /* the little canvas over the deck is measured once, here, and it does not
     change while the deck is open */
  measureHeroLayer();
  /* Measuring it gave it a new size, and a new size means a new drawing
     buffer, and a new drawing buffer starts out black.  This happens inside a
     click, not inside a frame — so the little canvas is drawn into again
     right here, before the browser can put the empty one on the screen. */
  renderHeroLayer();
  $('#heroCard')?.classList.add('hidden');
  $('#heroTapeBtn')?.classList.add('hidden');
  /* the pages that are not on the screen are drawn while the browser is idle */
  warmSlidePages();
}

/**
 * The little canvas the product stands in, over the corner of the deck.
 *
 * It is measured once, when the deck opens: the product only ever gets
 * smaller as it travels to the corner, so a box that was big enough for the
 * start is big enough for the whole move.  Setting the width or the height of
 * a canvas reallocates its drawing buffer, and doing that while the product
 * travels would rebuild the texture dozens of times a second.
 */
function measureHeroLayer() {
  if (!heroLayer) return;
  const w=window.innerWidth,h=window.innerHeight;
  const previous=heroLayer.renderer.getSize(new THREE.Vector2());
  if(previous.x!==w || previous.y!==h) heroLayer.renderer.setSize(w,h,false);
  heroLayer.size={w,h};heroLayer.pad=0;
  Object.assign(heroLayer.canvas.style,{left:'0px',top:'0px',width:`${w}px`,height:`${h}px`});
}

/**
 * The dots under the deck.
 *
 * They are built once and then only told which page is on: twenty-five
 * buttons, rebuilt on every turn of the deck, are a small stall of their own.
 */
function buildSlideDots() {
  const dots = $('#sl-dots');
  if (!dots) return;
  const pages = S.slides.pages;
  if (dots.childElementCount === pages.length) return;
  dots.innerHTML = '';
  pages.forEach((p, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sl-dot';
    b.setAttribute('aria-label', `第 ${k + 1} 页`);
    b.addEventListener('click', () => showSlide(k));
    dots.appendChild(b);
  });
}

/**
 * The slides take most of the picture, but the corner is left for the
 * product — which is still a real object in the street, still turning.
 */
function positionSlideDots() {
  const meta = $('#sl-meta');
  const dots = $('#sl-dots');
  if (!meta || !dots) return;
  const wide = window.innerWidth >= 900;
  const metaRect = meta.getBoundingClientRect();
  const baseBottom = metaRect.height > 0 ? metaRect.bottom : (parseFloat(meta.style.top) || (window.innerHeight - 120)) + (wide ? 32 : 52);
  dots.style.top = `${Math.round(Math.min(baseBottom + (wide ? 10 : 12), window.innerHeight - 74))}px`;
  dots.style.bottom = 'auto';
}

function layoutSlides() {
  const el = $('#slides');
  if (!el) return;
  const wide = window.innerWidth >= 900;
  el.style.background = 'transparent';
  /* the panel is a window, not a lid: the street stays visible behind it and
     the product in the corner can still be turned with the hand */
  el.style.pointerEvents = 'none';
  for (const sel of ['#sl-prev', '#sl-next', '#sl-close']) {
    const b = $(sel);
    if (b) b.style.pointerEvents = 'auto';
  }
  const dots = $('#sl-dots');
  if (dots) dots.style.pointerEvents = 'auto';
  const stage = $('#sl-stage');
  const landscape = wide && window.innerWidth >= window.innerHeight;
  let rect = null;
  if (stage) {
    stage.style.left = '50%';
    stage.style.right = 'auto';
    stage.style.transform = 'translateX(-50%)';
    const maxW = landscape ? Math.min(window.innerWidth * 0.78, 1380) : (wide ? Math.min(window.innerWidth * 0.84, 1080) : window.innerWidth * 0.88);
    const topPad = landscape ? 84 : (wide ? 96 : Math.round(window.innerHeight * 0.14));
    const bottomPad = landscape ? 152 : (wide ? 148 : Math.round(window.innerHeight * 0.24));
    const bandH = Math.max(220, window.innerHeight - topPad - bottomPad);
    let h = Math.min(bandH, (maxW * 9) / 16);
    let w = Math.min(maxW, (h * 16) / 9);
    h = (w * 9) / 16;
    stage.style.width = `${Math.round(w)}px`;
    stage.style.height = `${Math.round(h)}px`;
    stage.style.top = `${Math.round(topPad + (bandH - h) * 0.48)}px`;
    stage.style.bottom = 'auto';
    rect = stage.getBoundingClientRect();
    S.slideRect = {left:rect.left,right:rect.right,top:rect.top,width:rect.width,height:rect.height};
    setDeckProgress(S.heroMix || 0);
  }
  const meta = $('#sl-meta');
  const maxMetaTop = window.innerHeight - (landscape ? 132 : 122);
  const metaTop = rect ? Math.min(rect.bottom + 16, maxMetaTop) : maxMetaTop;
  const colW = rect ? `${Math.round(rect.width)}px` : (wide ? 'min(78vw, 1380px)' : '88vw');
  if (meta) {
    meta.style.left = '50%';
    meta.style.right = 'auto';
    meta.style.transform = 'translateX(-50%)';
    meta.style.width = colW;
    meta.style.top = `${Math.round(metaTop)}px`;
    meta.style.bottom = 'auto';
    meta.style.padding = '0';
  }
  /* the dots sit cleanly below the title line, measured from actual meta height so they never overlap */
  if (dots) {
    dots.style.left = '50%';
    dots.style.right = 'auto';
    dots.style.transform = 'translateX(-50%)';
    dots.style.width = colW;
    positionSlideDots();
  }
  /* the arrows stand centered vertically on the slide, just outside its left/right edges */
  const prev = $('#sl-prev');
  const next = $('#sl-next');
  const arrowY = rect ? `${Math.round(rect.top + rect.height * 0.5)}px` : '50%';
  const arrowGap = landscape ? 36 : 24;
  if (prev) {
    prev.style.top = arrowY;
    prev.style.left = Math.max(26, (rect ? rect.left : 26) - arrowGap) + 'px';
  }
  if (next) {
    next.style.top = arrowY;
    next.style.left = Math.min(window.innerWidth - 26, (rect ? rect.right : window.innerWidth - 26) + arrowGap) + 'px';
  }
}

/** show one page, and put the matching product in the corner */
function showSlide(i) {
  if(S.closingSlides) return;
  const pages = S.slides.pages;
  if (!pages.length) return;
  const n = pages.length;
  S.slides.index = ((i % n) + n) % n;
  const page = pages[S.slides.index];

  const img = $('#sl-img');
  if (img) {
    img.dataset.slide = String(S.slides.index);
    if (page.src) {
      img.src = page.src;
    } else {
      /* a page drawn at runtime: if it is already drawn the url is here, and
         if it is not, it is drawn now and the picture arrives a moment later.
         The page that was on the screen is put away meanwhile, so the deck
         never shows one work's page under another work's name. */
      const url = drawSlidePage(S.slides.index, page);
      if (url) img.src = url;
      else img.src = SLIDE_BLANK;
    }
  }
  const meta = $('#sl-meta');
  if (meta) {
    const cat = CATEGORIES[page.work.kind];
    const info = [page.work.code, cat.label, page.work.year];
    if (page.caption) info.push(page.caption);
    meta.innerHTML = `
      <span class="sl-title">${page.work.title}</span>
      <span class="sl-en">${page.work.sub}</span>
      <span class="sl-info">${info.join(' · ')}</span>`;
    positionSlideDots();
  }

  const dots = $('#sl-dots');
  if (dots) {
    const kids = dots.children;
    for (let k = 0; k < kids.length; k++) {
      kids[k].classList.toggle('is-on', k === S.slides.index);
    }
  }

  /* the corner product changes with the page */
  if (S.heroCode !== page.work.code) swapHero(page.work);
}

function setDeckProgress(k) {
  const stage=$('#sl-stage');
  if(stage){stage.style.transform=`translateX(-50%) scale(${.72+.28*k})`;stage.style.opacity=String(k);}
  for(const id of ['#sl-meta','#sl-dots','#sl-prev','#sl-next']){const el=$(id);if(el)el.style.opacity=String(k);}
}
function closeSlides() {
  if (S.closingSlides || S.opening) return;
  S.closingSlides = true; S.opening = true;
  const el = $('#slides');
  el?.setAttribute('aria-hidden', 'true');
  cancelTweens('slides');
  cancelTweens('hero-swap-open');
  const from = S.heroMix;
  tween(0.85, (k) => { S.heroMix = lerp(from, 0, k); setDeckProgress(S.heroMix); }, easeInOutCubic, () => {
    closePanel('#slides'); setMode('showcase');
    const hero = S.hero;
    const opening = hero?._opening;
    const startP = opening ? opening.progress : 0;
    tween(opening && startP > 0.01 ? Math.min(opening.duration, 0.85) : 0.08, (k) => {
      opening?.tick(lerp(startP, 0, k));
    }, (k) => k, () => {
      opening?.reset();
      S.opening = false; S.closingSlides = false; S.busy = false; showHeroCard();
    }, 'product-open');
  }, 'slides');
}

/**
 * How tall the product is, in its own scale.
 *
 * The corner copy has to fit the strip it stands in, and the products are all
 * different sizes — a box of paper and a glass dome do not take the same room.
 * So the height is measured once, on the product's own scale, and the copy in
 * the corner is scaled to suit.
 */
function measureHero() {
  if (!S.hero) return;
  const bb = new THREE.Box3().setFromObject(S.hero);
  const h = (bb.max.y - bb.min.y) / S.hero.scale.x;
  if (h > 1e-4) S.heroUnitH = h;
  const w = (bb.max.x - bb.min.x) / S.hero.scale.x;
  if (w > 1e-4) S.heroUnitW = w;
}

/**
 * Put a different work's product in the corner.
 *
 * Every work has its own model in the machine, so the product in the corner
 * is the real thing from the real shelf — cloned, re-centred and handed over.
 */
function swapHero(work) {
  if (!work || S.closingSlides) return;
  const slot = S.products.slots.get(work.code);
  if (!slot) return;

  const old = S.hero;
  const hero = createHero(work, work.code, slot);
  hero._opening = createOpening(hero, work.kind);
  hero._opening.tick(0);
  hero.traverse((o) => { if (o.isMesh) o.userData.hit = 'hero'; });
  /* measured before the old scale is copied over, so the number is the
     product's own height and not the corner copy's */
  const bb = new THREE.Box3().setFromObject(hero);
  const h = bb.max.y - bb.min.y;
  if (h > 1e-4) S.heroUnitH = h;
  if (old) {
    hero.position.copy(old.position);
    hero.scale.copy(old.scale);
    hero.rotation.copy(old.rotation);
  } else {
    hero.scale.setScalar(0.8);
  }
  hero.position.copy(old ? old.position : hero.position);
  scene.add(hero);
  S.hero = hero;
  S.heroWork = work;
  S.heroCode = work.code;
  S.heroSlot = slot;
  S.heroFade = 1;
  measureHero(); S.heroCorner = heroCorner();
  if (old) {
    old.removeFromParent();
  }
  cancelTweens('hero-swap-open');
  if (work.kind === 'book') {
    sounds.play('paper');
    tween(0.95, (k) => {
      if (S.hero === hero) hero._opening.tick(k);
    }, (k) => k, null, 'hero-swap-open');
  } else {
    hero._opening.tick(1);
  }
  shadowsDirty = true;
}

/* -------------------------------------------------------------- the postbox */

/** the camera goes to the postbox; nothing falls out of it until asked */
function goMailbox() {
  if (S.mode === 'profile') return;
  if (S.envState === 'gone') restoreEnvelope();
  else if (S.envState !== 'out' && S.envState !== 'center') {
    S.envState = 'in';
    /* a letter that was turned is turned back, and one that was pulled out
       goes back into the slot — the postbox has to look the way it did */
    if (S.envelope) {
      S.envelope.position.copy(S.envHome);
      S.envelope.rotation.set(S.envDock?.pitch || 0, 0, 0);
      S.envelope.scale.setScalar(1);
    }
    S.envRot.set(S.envDock?.pitch || 0, 0, 0);
    S.envYaw = 0;
    S.envVel = 0;
    S.envPitch = 0;
    S.envPitchVel = 0;
    S.envScale = 1;
  }
  flyTo(VIEWS.mailbox, 1.5);
  setMode('mailbox');
}

/** the visitor asks for the letter */
function takeEnvelope(openAfter = false) {
  if (S.envState !== 'in') return;
  sounds.play('paper');
  const tag = 'envelope';
  cancelTweens(tag);
  const token = ++S.seq;
  const from = S.envelope.position.clone();
  /* It comes out of the hole and up towards the lens, so that the writing
     on it can be read.  It is put at a fixed place on the screen rather than
     at a fixed place in the street, so the wheel can pull it nearer. */
  const to = screenToWorld(
    window.innerWidth * 0.5,
    window.innerHeight * 0.46,
    LETTER_DIST,
    new THREE.Vector3(),
  );
  S.envOut = to.clone();

  S.envState = 'extracting';
  tween(0.24, k => {
    S.envelope.position.lerpVectors(from, S.envDock.outside, k);
  }, easeInOutCubic, () => {
    if (token !== S.seq) return;
    tween(0.48, k => {
      S.envelope.position.lerpVectors(S.envDock.outside, to, k);
      S.envRot.set(lerp(S.envDock.pitch, 0, k), .16 * k, -.10 * k);
      S.envMix = k;
    }, easeOutCubic, () => {
      if (token !== S.seq) return;
      S.envState = 'out';
      S.uiDirty = true;
      if (openAfter) openProfile();
    }, tag);
  }, tag);
}

/** the letter flies to the middle of the picture, and the profile opens */
function openProfile() {
  if (S.envState !== 'out') return;
  S.envState = 'center';
  const tag = 'envelope';
  cancelTweens(tag);
  const token = ++S.seq;

  /* The picture starts falling away *now*, while the letter is on its way —
     not the moment it arrives.  A picture that only goes soft once the letter
     has stopped reads as a switch, and the eye sees the jump rather than the
     letter. */
  S.dofFlatWant = 1;

  /* the camera comes round to the letter */
  const view = {
    key: 'letter',
    tgt: [S.envOut.x, S.envOut.y + 0.02, S.envOut.z],
    theta: 0.18, phi: 1.485, r: 0.92,
  };
  flyTo(view, 1.4);

  const from = S.envelope.position.clone();
  const rot = S.envRot.clone();
  /* the letter is squared up to the reader again: the tip it was given is
     handed back when it goes home, not when it is opened */
  S.envPitch = 0;
  S.envPitchVel = 0;

  tween(1.0, (k) => {
    const p = letterAnchor(_v4);
    S.envelope.position.lerpVectors(from, p, k);
    S.envRot.x = lerp(rot.x, -0.12, k);
    S.envRot.y = lerp(rot.y, -0.26, k);
    S.envRot.z = lerp(rot.z, 0.10, k);
    S.envMix = k;
  }, easeInOutCubic, () => {
    if (token !== S.seq) return;
    openProfilePanel();
    setMode('profile');
  }, tag);
}

/** the profile panel, filled from the data file */
function openProfilePanel() {
  const p = $('#profile');
  if (!p) return;
  p.querySelector('.pf-name').textContent = PROFILE.name;
  p.querySelector('.pf-role').textContent = PROFILE.role;
  p.querySelector('.pf-body').textContent = PROFILE.body;
  const head = p.querySelector('.pf-head');
  if (head) head.textContent = PROFILE.from;
  const ul = p.querySelector('.pf-links');
  ul.innerHTML = '';
  for (const l of PROFILE.links) {
    const a = document.createElement('a');
    a.href = l.href;
    a.innerHTML = `${l.label}<span>${l.value}</span>`;
    if (l.href !== '#') { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    ul.appendChild(a);
  }
  p.classList.remove('hidden');
  p.setAttribute('aria-hidden', 'false');
  S.uiDirty = true;
}

/** close the profile: the letter goes back into the postbox */
function closeProfile() {
  closePanel('#profile');
  /* and the picture comes back while the letter goes — the same slide, the
     other way round */
  S.dofFlatWant = 0;
  const was = S.envState;
  if (was === 'center' || was === 'out') {
    S.envState = 'returning';
    const tag = 'envelope';
    cancelTweens(tag);
    const token = ++S.seq;
    flyTo(VIEWS.mailbox, 1.0);
    const from = S.envelope.position.clone();
    const rot = new THREE.Vector3(S.envRot.x + S.envPitch,
      clamp(S.envRot.y + S.envYaw, -.9, .9), S.envRot.z);
    const fromScale = S.envelope.scale.x;
    S.envYaw = S.envPitch = S.envVel = S.envPitchVel = 0;
    // Align in front of the mailbox. Only the final, level leg enters metal.
    tween(.65, k => {
      S.envelope.position.lerpVectors(from, S.envDock.outside, k);
      S.envelope.scale.setScalar(lerp(fromScale, 1, k));
      S.envRot.set(lerp(rot.x, S.envDock.pitch, k), lerp(rot.y, 0, k), lerp(rot.z, 0, k));
      S.envMix = 1 - k;
    }, easeInOutCubic, () => {
      if (token !== S.seq) return;
      tween(.30, k => {
        S.envelope.position.lerpVectors(S.envDock.outside, S.envHome, k);
      }, easeInOutCubic, () => {
        if (token !== S.seq) return;
        S.envState = 'in';
        S.envScale = 1;
      }, tag);
    }, tag);
  } else {
    flyTo(VIEWS.mailbox, 1.4);
  }
  setMode('mailbox');
}

/**
 * Suck the letter back into the box.
 *
 * Leaving the postbox takes the letter with it: it shrinks into the slot and
 * is gone, so the next visit finds a postbox that has not been emptied.
 */
function suckEnvelope() {
  if (!S.envelope) return;
  const tag = 'envelope';
  cancelTweens(tag);
  if (S.envState === 'gone') { S.envelope.visible=false; return; }
  S.envState = 'gone';
  const from = S.envelope.scale.x;
  tween(0.5, (k) => {
    S.envelope.scale.setScalar(from * (1 - k));
    S.envelope.position.lerp(S.envHome, Math.min(1, k * 1.4));
    S.envRot.set(S.envDock?.pitch || 0, 0, 0);
    S.envYaw = 0;
    S.envVel = 0;
    S.envPitch = 0;
    S.envPitchVel = 0;
  }, easeInCubic, () => {
    S.envelope.scale.setScalar(0.001);
    S.envelope.visible = false;
    S.envScale = 1;
  }, tag);
}

/** and bring it back out again */
function restoreEnvelope(immediate=false) {
  if (!S.envelope) return;
  if (S.envState !== 'gone') return;
  S.envState = 'in';
  S.envelope.visible = true;
  S.envelope.position.copy(S.envHome);
  S.envelope.scale.setScalar(0.001);
  S.envRot.set(S.envDock?.pitch || 0, 0, 0);
  S.envYaw = 0;
  S.envVel = 0;
  S.envPitch = 0;
  S.envPitchVel = 0;
  S.envScale = 1;
  if(immediate){S.envelope.scale.setScalar(1);return;}
  const from = 0.001;
  tween(0.5, (k) => {
    S.envelope.scale.setScalar(lerp(from, 1, k));
  }, easeOutCubic, null, 'envelope');
}

/* ================================================================== chrome */

function wireUI() {
  wireSceneReset(restartScene);
  // Lock only outside the island during a camera visit; pointer movement still drives parallax.
  const blockRobotVisitInput=e=>{if(!guigui?.inputLocked)return;if(e.type==='keydown'&&e.key==='F11')return;cancelStageControl();e.preventDefault();e.stopImmediatePropagation();};
  for(const type of ['pointerdown','pointerup','click','dblclick','wheel','keydown'])window.addEventListener(type,blockRobotVisitInput,{capture:true,passive:false});
  document.addEventListener('click',e=>{if(e.target.closest?.('#guigui-debug')||e.target.id==='stage')return;if(e.target.closest?.('button,a,input,select'))guigui?.playerActivity();},{capture:true});
  document.addEventListener('keydown',e=>{if(['Escape','Enter','ArrowLeft','ArrowRight'].includes(e.key)&&!e.target.closest?.('#guigui-debug'))guigui?.playerActivity();});
  document.querySelectorAll('[data-close]').forEach((b) => {
    b.addEventListener('click', () => {
      const which = b.dataset.close;
      if (which === 'picker') {
        closePanel('#picker');
        setMode(S.paid ? 'picking' : 'machine');
        return;
      }
      if (which === 'slides') { closeSlides(); return; }
      if (which === 'profile') { closeProfile(); return; }
    });
  });

  $('#heroTapeBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    guigui?.playerActivity();
    insertShowcaseTapeToRadio();
  });

  $('#nav-back')?.addEventListener('click', () => {
    if (S.mode === 'slides') { closeSlides(); return; }
    if (S.mode === 'profile') { closeProfile(); return; }
    /* the product page is a page of the catalogue: going back from it means
       going back to the list of goods it was picked from, not to the street */
    if (S.mode === 'showcase') {
      if (S.heroFromCollection) { returnFromCollectionShowcase(); return; }
      goWorks();
      return;
    }
    /* the catalogue is a panel laid over the shop front: going back from it
       puts the panel away and leaves the visitor at the machine.  Without this
       the button would fall through to the street, and one more press than the
       visitor meant would take them out of the shop altogether */
    if (!$('#picker')?.classList.contains('hidden')) {
      closePanel('#picker');
      setMode(S.paid ? 'picking' : 'machine');
      return;
    }
    if (S.mode === 'mailbox') { goHome(); return; }
    goHome();
  });

  document.querySelectorAll('.nav-link').forEach((b) => {
    b.addEventListener('click', () => {
      const to = b.dataset.nav;
      if (to === 'home') { goHome(); return; }
      if (to === 'works') { goWorks(); return; }
      if (to === 'profile') { goProfile(); return; }
    });
  });

  $('#sl-prev')?.addEventListener('click', () => showSlide(S.slides.index - 1));
  $('#sl-next')?.addEventListener('click', () => showSlide(S.slides.index + 1));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' && S.mode === 'slides') { showSlide(S.slides.index - 1); return; }
    if (e.key === 'ArrowRight' && S.mode === 'slides') { showSlide(S.slides.index + 1); return; }
    if (e.key !== 'Escape') return;
    if (!$('#slides')?.classList.contains('hidden')) { closeSlides(); return; }
    if (!$('#profile')?.classList.contains('hidden')) { closeProfile(); return; }
    if (!$('#picker')?.classList.contains('hidden')) {
      closePanel('#picker');
      setMode(S.paid ? 'picking' : 'machine');
      return;
    }
    if (S.mode !== 'home') goHome();
  });
}

/**
 * The works button: straight to the catalogue, no coin needed.
 *
 * This is also where the product page goes back to: the catalogue is the page
 * a product belongs to, so returning from a product means returning to the
 * list it was picked from.
 */
function returnHeroToCatalogue() {
  if(!S.hero || S.heroReturning) return;
  S.heroReturning=true;
  cancelTweens('product-open');S.opening=false;
  const hero=S.hero,from=hero.position.clone(),scale=hero.scale.x,light=S.heroFade;
  const target=S.heroSlot?.transit?.outside?.clone() || new THREE.Vector3(layout.machine.flap.x,layout.machine.flap.y,layout.machine.flap.z+.3);
  $('#heroCard')?.classList.add('hidden');
  $('#heroTapeBtn')?.classList.add('hidden');
  setMode('returning');flyTo(VIEWS.machine,1.1);
  tween(1.1,k=>{
    hero.position.lerpVectors(from,target,k);
    hero.scale.setScalar(lerp(scale,S.heroScale0,k));
    S.heroOpacity=1-k;S.heroFade=light*(1-k);
  },easeInOutCubic,()=>{clearHero();goWorks(true);},'hero-return');
}

function goWorks(landed=false) {
  if(S.heroReturning) return;
  if(S.hero && S.mode==='showcase'){returnHeroToCatalogue();return;}
  cancelTweens('dispense');
  cancelTweens('envelope');
  cancelTweens('coin');
  cancelTweens('choose');
  /* the move of the product back from the corner of the deck is still in
     flight, maybe: it would land a moment later and put the page back where
     it was, and the ladder would lose a step */
  cancelTweens('slides');
  clearHero();
  closePanel('#slides');
  closePanel('#profile');
  suckEnvelope();
  S.busy = false;
  S.selected = null;
  /* the catalogue is open, so the machine counts as paid: its LCD shows the
     grid and the coin prompt steps aside */
  S.paid = true;
  if(!landed) flyTo(VIEWS.machine, 1.5);
  setMode('picking');
  openPicker();
}

/** the profile button: straight to the postbox */
function goProfile() {
  cancelTweens('dispense');
  cancelTweens('envelope');
  cancelTweens('coin');
  cancelTweens('choose');
  cancelTweens('slides');
  clearHero();
  closePanel('#slides');
  closePanel('#picker');
  S.busy = false;
  goMailbox();
}

/**
 * Back to the street.
 *
 * Everything the visit built is taken down: the coin, the choice, the product
 * in your hands, the letter out of the postbox.  The shelf stays as it is —
 * what was bought has been bought.
 */
function restartScene() {
  cancelStageControl();
  collection?.reset();collectionTape?.userData.disposeInsertion?.();collectionTape=null;
  // Invalidate every pending product/letter transition before restoring objects.
  S.seq++;tweens.length=0;restoreSelector?.();hideCoin();clearHero();
  for(const panel of ['#picker','#slides','#profile','#heroCard'])closePanel(panel);
  const slideEl=$('#slides');
  slideEl?.classList.remove('sl-closing');
  if(slideEl){slideEl.style.transform='';slideEl.style.opacity='';}
  S.slides.index=0;
  for(const slot of S.products.slots.values())resetQueue(slot);
  if (QUALITY.mobile) applyMobileShelfLOD(S.products, 0);
  S.busy=false;S.paid=false;S.selected=null;S.follow=null;S.heroClear=true;
  S.envState='gone';S.envMix=0;S.envScale=1;
  S.envYaw=S.envVel=S.envPitch=S.envPitchVel=0;
  S.envRot.set(S.envDock?.pitch||0,0,0);
  if(S.envelope){S.envelope.visible=false;S.envelope.position.copy(S.envHome);S.envelope.scale.setScalar(1);}
  setLetterLayer(false);S.letterOnLayer=false;
  if(letterKey)letterKey.intensity=0;
  setFlap('closed');tickFlap();
  S.zoom=1;S.zoomVel=0;S.anim=null;
  dragging=false;dragMoved=0;downAt=null;spin.theta=spin.phi=0;
  S.hoverMail=S.hoverMachine=false;S.hoverControl=null;
  parallax.x=parallax.y=parallax.tx=parallax.ty=0;
  setMode('home');jumpTo(VIEWS.home);setScreen('standby');
  cancelRandomVend();streetProps?.reset();rainStreet?.reset();weather?.reset();collection?.reset();
  guigui?.reset();guiguiFlap=null;guiguiFlapClose=null;streetLife?.reset();env.reset();sounds.reset();
  S.dofFlat=0;S.dofFlatWant=0;
  for(const pass of [dofPass,dofPassVertical]){
    pass.uniforms.uStrength.value=0;pass.uniforms.uUniform.value=0;
  }
  clearTimeout(toastTimer);$('#toast')?.classList.add('hidden');
  prompts.hide();
  islandReveal.start((performance.now()-startedAt)/1000,false);
  document.body.classList.add('island-intro');
  achievements?.unlock('reset');
  S.uiDirty=true;shadowsDirty=true;
}

function goHome() {
  S.seq++;
  cancelTweens('dispense');
  cancelTweens('coin');
  cancelTweens('envelope');
  cancelTweens('slides');
  cancelTweens('choose');
  closePanel('#picker');
  closePanel('#slides');
  closePanel('#profile');
  clearHero();
  suckEnvelope();
  setFlap('closed');
  S.busy = false;
  S.paid = false;
  S.selected = null;
  S.follow = null;
  flyTo(VIEWS.home, 1.6);
  setMode('home');
  setScreen('standby');
}

/* ------------------------------------------------------------------ toast */

let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden', 'is-out');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.add('is-out');
    setTimeout(() => el.classList.add('hidden'), 400);
  }, 2400);
}

/* ================================================================== bench */

/**
 * A badge that stays on the page when the GPU has been reset.
 *
 * A context loss is the one failure that shows up as a black flash and then
 * leaves no trace — so the trace is the badge.
 */
function gpuBadge() {
  let el = document.getElementById('gpuBadge');
  if (!el) {
    el = document.createElement('div');
    el.id = 'gpuBadge';
    el.style.cssText = [
      'position:fixed', 'right:12px', 'bottom:12px', 'z-index:95',
      'padding:9px 13px', 'font:500 12px/1.4 var(--font)', 'letter-spacing:.1em',
      'color:#ff5c8a', 'background:rgba(8,5,18,.92)',
      'border:1px solid rgba(255,92,138,.55)', 'pointer-events:none',
    ].join(';');
    document.body.appendChild(el);
  }
  el.textContent = `显卡重置 ×${contextLosses}`;
}

/**
 * `?bench=1` — what is actually costing the frame.
 */
async function bench() {
  const gl = renderer.getContext();
  const rows = [];
  const time = (label, fn, n = 12) => {
    for (let i = 0; i < 3; i++) fn();          // warm
    gl.finish();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) fn();
    gl.finish();
    const t1 = performance.now();
    rows.push(`${label.padEnd(18)} ${((t1 - t0) / n).toFixed(1)} ms`);
  };

  const sceneOnly = () => { renderer.render(scene, camera); };
  const withShadow = () => {
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
  };
  const full = () => { composer.render(); };

  dofPass.enabled = true; bloomPass.enabled = true; renderer.shadowMap.enabled = true;
  time('scene only', sceneOnly);
  time('scene + shadow', withShadow);
  dofPass.enabled = false;
  time('composer no dof', full);
  bloomPass.enabled = false;
  time('composer no fx', full);
  dofPass.enabled = true;
  time('composer no bloom', full);
  bloomPass.enabled = true;
  renderer.shadowMap.enabled = false;
  time('composer no shadow', full);
  renderer.shadowMap.enabled = true;

  const el = document.createElement('div');
  el.style.cssText = [
    'position:fixed', 'left:12px', 'top:12px', 'z-index:95', 'padding:12px 16px',
    'font:500 12px/1.6 ui-monospace,Consolas,monospace', 'letter-spacing:.04em',
    'color:#5ce1ff', 'white-space:pre', 'background:rgba(8,5,18,.92)',
    'border:1px solid rgba(92,225,255,.32)',
  ].join(';');
  el.textContent = rows.join('\n');
  document.body.appendChild(el);
  return rows;
}

/* ================================================================== resize */

/* The size the canvas was last given.  A resize event that does not actually
   change the size must not touch the canvas: writing canvas.width is what
   re-allocates the drawing buffer, and that is what leaves a black tile
   behind. */
let lastW = 0, lastH = 0;
/* one resize per frame, no matter how many events arrive */
let resizePending = false;

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (w === lastW && h === lastH) return;
  lastW = w; lastH = h;
  diag?.note(`RESIZE ${w}x${h} dpr=${curDpr.toFixed(2)} scale=${renderScale.toFixed(2)}`);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const allocated = renderer.getSize(new THREE.Vector2());
  if (allocated.x !== w || allocated.y !== h) renderer.setSize(w, h);
  composer.setSize(w, h);
  /* the composer already hands every pass its size in device pixels — calling
     bloomPass.setSize() again with css pixels quietly shrank the bloom chain
     by a factor of the pixel ratio */
  dofPass.uniforms.uAspect.value = camera.aspect;
  dofPass.uniforms.uMax.value = 7 * Math.min(1.6, Math.max(0.6, h / 900));
  if (filmGradePass) filmGradePass.uniforms.uResolution.value.set(w, h);
  dofPass.uniforms.uResolution.value.set(w, h);

  /* the framings that have to fit something are re-fitted */
  if (!S.anim && S.viewObj) {
    const v = S.viewObj;
    if (v.fit) cam.r = radiusFor(v) * S.zoom;
  }
  if (S.mode === 'slides') {
    layoutSlides();
    /* the corner is measured in pixels, so a picture of a different size needs
       a different corner — and the little canvas with it */
    if (S.heroBase) S.heroBase = showcaseAnchor();
    S.heroCorner = heroCorner();
    if (heroLayer) heroLayer.size = null;
  }
  S.uiDirty = true;
}

/* ==================================================================== loop */

const clock = new THREE.Clock(false);
let elapsed = 0;
const startedAt = performance.now();
/* the shadow map is expensive to draw and it does not need to be drawn every
   frame: the diorama only breathes a few millimetres, and a map that is one
   frame stale is invisible */
let shadowClock = 0;

// Default 60 fps avoids redundant GPU work on high-refresh screens. Explicit fps overrides remain. Simulation clocks advance on admitted
// frames, so a cap does not slow animations or skip accumulated mixer time.
const requestedFps = Number(new URLSearchParams(location.search).get('fps'));
const frameCap = [30, 60, 120].includes(requestedFps) ? requestedFps : QUALITY.fps;
const admitFrame = createFrameGate(frameCap);
let paceStart = 0, paceCallbacks = 0, paceDraws = 0;
function frame() {
  const now = performance.now();
  if (document.hidden) { clock.getDelta(); return; }
  const draw = admitFrame(now);
  if (diag?.state.enabled) {
    if (!paceStart) paceStart = now;
    paceCallbacks++;
    if (draw) paceDraws++;
    if (now - paceStart >= 2000) {
      const seconds = (now - paceStart) / 1000;
      diag.note(`PACE cap=${frameCap || 'native'} callbacksHz=${(paceCallbacks / seconds).toFixed(1)} renderFps=${(paceDraws / seconds).toFixed(1)} mode=${S.mode} hidden=${document.hidden}`);
      paceStart = now; paceCallbacks = paceDraws = 0;
    }
  }
  if (!draw) return;
  const raw = clock.getDelta();
  const dt = Math.min(raw, 0.05);

  /* 0 — the picture was resized since the last frame
   *
   * A resize has to happen **inside** this callback, and not in the event
   * handler that hears about it.  Writing canvas.width re-allocates the
   * drawing buffer, and a re-allocated drawing buffer is cleared to black — so
   * if the canvas is resized between two frames, the browser has a black
   * canvas to put on the screen for the length of a frame, and that is the
   * black rectangle the visitor sees.
   *
   * Here the canvas is made bigger and the picture is drawn into it again
   * before this callback returns, so there is never a moment when the screen
   * could show an empty canvas.
   */
  if (resizePending) {
    resizePending = false;
    onResize();
  }

  /* Two clocks.  `dt` is the frame clock, capped so a long stall cannot jolt the
     scene.  `elapsed` is the wall clock, so the breathing of the diorama and
     the flicker of the lamps keep their own time even on a page that is only
     drawing a frame now and then. */
  const dtReal = Math.min(raw, 0.25);
  elapsed = (performance.now() - startedAt) / 1000;

  /* 1 — the animations in flight */
  tickTweens();
  tickFlap();
  /* the cat and the bird keep their own time: they are on a forty second
     loop, and the loop has to survive the frames the page skips */
  if (mixer) mixer.update(dtReal);
  streetLife?.tick(dtReal, dayNight?.value ?? 0);

  /* 2 — the diorama breathes, unless the camera is inside the scene */
  const close = S.mode !== 'home' || S.heroScreenFlight?.dir === 'in';
  const wantCalm = close || STILL ? 1 : 0;
  S.calmMix = THREE.MathUtils.damp(S.calmMix ?? wantCalm, wantCalm, 5.5, dt);
  idle.setCalm(S.calmMix);
  if (idle.tick(elapsed) && !QUALITY.mobile) {
    shadowClock += dtReal;
    if (shadowClock > QUALITY.shadowInterval) { shadowsDirty = true; shadowClock = 0; }
  }

  /* 3 — the lamps and the haze */
  dayNight?.tick(raw); // Day/night cadence follows elapsed time rather than the capped animation delta.
  if(dayNight)radioMusic.setDaylight(dayNight.value,dayNight.dayAge);
  setIslandWeather(1 - weatherScore.state.snow, weatherScore.state.snow, dayNight?.value ?? 0);
  env.tick(elapsed);
  weather?.tick(elapsed);
  rainStreet?.tick(elapsed);
  streetProps?.tick(elapsed);

  /* 4 — the camera */
  if (S.anim) {
    const nowCam = performance.now();
    if (S.anim.start === null) S.anim.start = nowCam;
    const k = clamp((nowCam - S.anim.start) / S.anim.dur, 0, 1);
    const e = easeInOutCubic(k);
    cam.tgt.lerpVectors(S.anim.from.tgt, S.anim.to.tgt, e);
    cam.r = lerp(S.anim.from.r, S.anim.to.r, e);
    cam.theta = lerp(S.anim.from.theta, S.anim.to.theta, e);
    cam.phi = lerp(S.anim.from.phi, S.anim.to.phi, e);
    if (k >= 1) S.anim = null;
    S.uiDirty = true;
  }
  tickInertia(dtReal);

  /* the lens keeps gliding for a moment after the wheel stops, and the
     glide dies away on its own */
  if (S.zoomVel !== 0) {
    const zv = S.viewObj;
    if (zv && zv.fit && !S.anim) {
      S.zoom = clamp(S.zoom * (1 + S.zoomVel * dtReal), ZOOM_MIN, ZOOM_MAX);
      cam.r = radiusFor(zv) * S.zoom;
      S.uiDirty = true;
    }
    S.zoomVel *= Math.exp(-4.6 * dtReal);
    if (Math.abs(S.zoomVel) < 2e-4) S.zoomVel = 0;
  }

  /* the camera follows the product while it is on its way */
  if (S.follow && S.hero) {
    cam.tgt.lerp(S.follow.pos, Math.min(1, dt * 2.6) * S.follow.weight);
    S.uiDirty = true;
  }

  /* 5 — mouse / gyro parallax: the frame is alive without letting the scene be spun */
  parallax.x += (parallax.tx - parallax.x) * Math.min(1, dt * (QUALITY.mobile ? 4.2 : 3.2));
  parallax.y += (parallax.ty - parallax.y) * Math.min(1, dt * (QUALITY.mobile ? 4.2 : 3.2));
  const wantAmp = QUALITY.mobile
    ? ((S.mode === 'machine' || S.mode === 'picking') ? 0.16
      : S.mode === 'mailbox' ? (S.envState === 'out' ? 0.08 : 0.18)
      : S.mode === 'profile' ? 0.08
      : S.mode === 'home' ? 0.06
      : 0)
    : (S.mode === 'home' ? 0.05 : (S.mode === 'machine' || S.mode === 'picking' || S.mode === 'mailbox') ? 0.03 : 0);
  S.parallaxAmp = THREE.MathUtils.damp(S.parallaxAmp ?? wantAmp, wantAmp, 5, dt);
  const amp = S.parallaxAmp;
  const ampY = QUALITY.mobile ? Math.min(amp, 0.06) : amp * 0.6;
  // On mobile, tilting the phone in machine/mailbox views reveals the adjacent landmark and triggers its switch prompt.
  if (QUALITY.mobile) {
    if (S.mode === 'machine' || S.mode === 'picking') {
      if (parallax.x > 0.36) S.hoverMail = true;
      else if (parallax.x < 0.20) S.hoverMail = false;
      S.hoverMachine = false;
    } else if (S.mode === 'mailbox' && S.envState !== 'out' && S.envState !== 'center') {
      if (parallax.x < -0.34) S.hoverMachine = true;
      else if (parallax.x > -0.18) S.hoverMachine = false;
      S.hoverMail = false;
    } else {
      S.hoverMail = false;
      S.hoverMachine = false;
    }
  }
  camPosition(cam, camera.position);
  camera.lookAt(cam.tgt);
  /* the pose before the parallax is what the chalk notes are measured against:
     the pointer moving must not drag them across the picture */
  if (anchorCam) {
    anchorCam.position.copy(camera.position);
    anchorCam.quaternion.copy(camera.quaternion);
    anchorCam.fov = camera.fov;
    anchorCam.aspect = camera.aspect;
    anchorCam.updateProjectionMatrix();
    anchorCam.updateMatrixWorld();
    anchorCam.matrixWorldInverse.copy(anchorCam.matrixWorld).invert();
  }
  camera.rotateY(-parallax.x * amp);
  camera.rotateX(-parallax.y * ampY);
  // Resolve one queued hover against this frame's camera; idle pointers refresh at 10 Hz.
  camera.updateMatrixWorld();
  if(guigui?.task==='lamp' && !dayNight.lampAvailable)guigui.playerActivity();
  guigui?.tick(dtReal); // Camera-relative visits consume the final parallax pose.
  if (guigui?.inputLocked) cancelStageControl();
  flushHover(elapsed);

  /* 6 — the focus follows whatever the camera is looking at */
  const f = focusPoint();
  if (f) S.focusWant.set(f.x, f.y);
  S.focus.x += (S.focusWant.x - S.focus.x) * Math.min(1, dt * 3.4);
  S.focus.y += (S.focusWant.y - S.focus.y) * Math.min(1, dt * 3.4);
  const dofU = dofPass.uniforms;
  dofU.uResolution.value.set(composer.readBuffer.width,composer.readBuffer.height);
  dofU.uFocus.value.set(S.focus.x, S.focus.y);
  dofU.uStrength.value += (S.dofWant - dofU.uStrength.value) * Math.min(1, dt * 3.0);
  // Skip both 9-tap full-screen DoF passes when blur strength is effectively zero,
  // or in mobile FAST mode so FAST stays 100% on the direct-to-screen pipeline across all views (zero lighting pop).
  const mobileFastMode = QUALITY.mobile && !bloomPass.enabled;
  const dofActive = !fxOff('nodof') && !mobileFastMode && (dofU.uStrength.value > 0.005 || S.dofFlat > 0.005);
  dofPass.enabled = dofActive;
  dofPassVertical.enabled = dofActive;

  /* 6b — and sometimes the whole picture is blurred as one piece */
  const baseMax = 7 * Math.min(1.6, Math.max(0.6, window.innerHeight / 900));
  /* while the letter is being read there is no focus point: the picture falls
     away as a whole, and the letter is put back on top of it afterwards.
     The change is a slide — the picture has to go soft while the letter is
     travelling, not the moment it arrives — so the blend between the two
     kinds of blur is a number that moves, not a switch. */
  S.dofFlat += (S.dofFlatWant - S.dofFlat) * Math.min(1, dt * 2.2);
  dofU.uUniform.value = S.dofFlat;
  dofU.uRadius.value += (0.20 - dofU.uRadius.value) * Math.min(1, dt * 3.0);
  dofU.uSpread.value += (0.40 - dofU.uSpread.value) * Math.min(1, dt * 3.0);
  /* and the blur reaches further as the picture goes soft as a whole */
  const flatMax = S.mode==='profile' ? (STAGE.profile?.dofMax ?? 2.1) : 1.35;
  const maxWant = baseMax * lerp(1, flatMax, S.dofFlat);
  dofU.uMax.value += (maxWant - dofU.uMax.value) * Math.min(1, dt * 3.0);
  /* Held letters stay sharp above the blur. Extraction and docking use the
     normal depth buffer so the mailbox can correctly occlude the envelope. */
  const away = !!S.envelope && !!S.envHome
    && S.envelope.position.distanceToSquared(S.envHome) > 1e-6;
  const letterUp = !!S.envelope && S.envelope.visible
    && (S.envState === 'out' || S.envState === 'center')
    && (away || S.dofFlat > 0.02);
  if (letterUp !== S.letterOnLayer) {
    setLetterLayer(letterUp);
    S.letterOnLayer = letterUp;
  }
  letterPass.enabled = letterUp;
  if(letterKey && S.envelope){
    letterKey.intensity=THREE.MathUtils.damp(letterKey.intensity,S.mode==='profile'?(QUALITY.mobile?2.4:9):0,3.5,dt);
    letterKey.position.copy(camera.position).addScaledVector(_v5.set(1,.6,0).applyQuaternion(camera.quaternion),.22);
    if (letterKey.isRectAreaLight) letterKey.lookAt(S.envelope.position);
  }
  /* and so does every chalk note: they are instructions, and an instruction
     has to be readable */
  notePass.enabled = prompts.showing();

  /* 7 — the edge frames breathe, so the eye finds them */
  const pulse = STILL ? 1 : 0.72 + 0.28 * Math.sin(elapsed * 2.1);
  if(coinGlow) coinGlow.material.uniforms.uIntensity.value=THREE.MathUtils.damp(coinGlow.material.uniforms.uIntensity.value,S.hoverControl==="coin"?1.6:.55+pulse*.12,7,dt);
  if(screenGlow) screenGlow.material.uniforms.uIntensity.value=THREE.MathUtils.damp(screenGlow.material.uniforms.uIntensity.value,S.hoverControl==="screen"?1.6:.55+pulse*.12,7,dt);

  /* 8 — the product in your hands */
  tickHero(dt);

  /* 8b — the line of type on the machine's shoulder */
  tickTicker();

  /* the letter in the middle of the picture can be turned, but never past
     its own front face */
  if (S.envelope) {
    if (S.mode === 'profile') {
      /* the letter is held in the middle of the picture, so it is put back
         there every frame — the camera may still be settling */
      letterAnchor(_v4);
      S.envelope.position.copy(_v4);
      S.envelope.scale.setScalar(S.envScale);
    } else if (S.envState === 'out') {
      /* the wheel's grip on the letter, once it is out of the postbox */
      S.envelope.scale.setScalar(S.envScale);
    }
    const gyroEnvYaw = QUALITY.mobile && (S.mode === 'profile' || S.envState === 'out') ? parallax.x * 0.16 : 0;
    const gyroEnvPitch = QUALITY.mobile && (S.mode === 'profile' || S.envState === 'out') ? parallax.y * 0.08 : 0;
    S.envelope.rotation.set(
      S.envRot.x + S.envPitch + gyroEnvPitch,
      clamp(S.envRot.y + S.envYaw + gyroEnvYaw, -0.9, 0.9),
      S.envRot.z,
    );
  }

  if(islandReveal && !islandReveal.tick(elapsed)) {
    document.body.classList.remove('island-intro');
    achievements?.flushPending();
  }
  weatherToggle?.sync(weatherScore.state.snow);

  /* 9 — the chalk notes in the street */
  updatePrompt();
  if(document.body.classList.contains('island-intro')||(S.mode==='home'&&guigui&&guigui.root.getWorldPosition(_v3).distanceTo(camera.position)<2.2))prompts.hide();
  prompts.tick(dt, elapsed, camera, anchorCam);

  /* the name card under the product follows it */
  if (S.hero && S.mode === 'showcase') placeHeroCard();

  /* 10 — the shadow map */
  if (shadowsDirty) {
    env?.updateSunShadow();
    renderer.shadowMap.needsUpdate = true;
    shadowsDirty = false;
  }

  /* --- is the picture itself going black? ------------------------------
   *
   * A black flash can be two different things, and they need different
   * evidence:
   *
   *   A. the WebGL output really has a black block in it.  The probe in
   *      src/diag.js looks for exactly that: after the frame is drawn it
   *      compares the whole picture with the frame before it and reports
   *      every place that went dark, and what colour it went.
   *   B. the compositor put a black tile over a picture that was fine.  The
   *      page cannot see this — only a recording can.  What the page CAN do
   *      is write down every moment the canvas was re-allocated, because
   *      that is the one thing a page does that the compositor has no way
   *      of recovering from by itself.
   *
   * The check that used to be here read eight pixels in the middle of the
   * frame, sixty frames apart, and before the frame was drawn — it could
   * not have found a black block anywhere but the exact centre, and its
   * zero count proved nothing at all. */
  frameCount++;

  /* --- the picture gives up pixels before the machine gives up --------- */
  frameMs += (raw * 1000 - frameMs) * 0.08;
  adaptQuality(raw * 1000);

  const drawStart = diag?.state.enabled ? performance.now() : 0;
  // Mobile direct-to-screen fast path: bypasses 4-pass RGBA16F EffectComposer ping-pong when bloom/dof/godrays are off.
  const directMobile = QUALITY.mobile && !bloomPass.enabled && !dofPass.enabled && !daylightRays.enabled;
  if (directMobile) {
    renderer.setRenderTarget(null);
    renderer.autoClear = true;
    renderer.render(scene, camera);
    if (letterPass.enabled) {
      renderer.autoClear = false;
      renderer.clearDepth();
      const prevMask = camera.layers.mask;
      camera.layers.set(LETTER_LAYER);
      renderer.render(scene, camera);
      camera.layers.mask = prevMask;
      renderer.autoClear = true;
    }
    if (notePass.enabled) {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(prompts.scene, anchorCam || camera);
      renderer.autoClear = true;
    }
  } else {
    composer.render();
  }
  if (drawStart && performance.now() - drawStart > 100) {
    diag.note(`SLOW_RENDER mode=${S.mode} ms=${(performance.now() - drawStart).toFixed(1)} programs=${renderer.info.programs.length}`);
  }

  /* The viewport is the size the scene is drawn into.  If it does not match
     the picture, part of the picture is simply not drawn — and a render target
     that was just re-allocated is black, so the part that was not drawn comes
     out black.  So every change of it is worth writing down. */
  if (diag?.state.enabled) {
    renderer.getViewport(_vp);
    if (_vp.z !== lastVpW || _vp.w !== lastVpH || _vp.x !== lastVpX || _vp.y !== lastVpY) {
      lastVpX = _vp.x; lastVpY = _vp.y; lastVpW = _vp.z; lastVpH = _vp.w;
      diag.note(`VIEWPORT ${_vp.x},${_vp.y} ${_vp.z}x${_vp.w}`);
    }
  }

  /* The probe reads the frame that has just been drawn — before this it
     would be reading a buffer the browser is about to throw away. */
  diag?.frame();

  /* the product, in front of the deck */
  renderHeroLayer();

  S.uiDirty = false;

  if (pendingSnap) {
    if (typeof pendingSnap === 'string') {
      const name = pendingSnap;
      pendingSnap = null;
      writeSnapshot(name);
    } else if (performance.now() >= pendingSnap.at) {
      const name = pendingSnap.name;
      pendingSnap = null;
      writeSnapshot(name);
    }
  }
  if (pendingSnap2 && performance.now() >= pendingSnap2.at) {
    const name = pendingSnap2.name;
    pendingSnap2 = null;
    writeSnapshot(name);
  }
}

/**
 * The inertia of a flick.
 *
 * A diorama that stops dead when the hand stops feels like a button, not a
 * thing with weight: so the last speed is kept and bled away, the way a
 * spinning top does.
 */
function tickInertia(dt) {
  const drag = STAGE[S.mode]?.drag;
  const decay = Math.exp(-3.2 * dt);

  if (!dragging) {
    if (drag === 'orbit') {
      spin.theta *= decay;
      spin.phi *= decay;
      if (Math.abs(spin.theta) > 1e-4 || Math.abs(spin.phi) > 1e-4) {
        cam.theta = clamp(cam.theta + spin.theta * dt, TURN_MIN, TURN_MAX);
        cam.phi = clamp(cam.phi + spin.phi * dt, TILT_MIN, TILT_MAX);
      }
    } else if (drag === 'product' && S.hero) {
      S.heroPose.vel *= decay;
      if (Math.abs(S.heroPose.vel) > 1e-4) {
        S.heroPose.yaw = clamp(S.heroPose.yaw + S.heroPose.vel * dt, -0.9, 0.9);
      }
    } else if (drag === 'letter' && S.envelope) {
      S.envVel *= decay;
      if (Math.abs(S.envVel) > 1e-4) {
        S.envYaw = clamp(S.envYaw + S.envVel * dt, -0.9, 0.9);
      }
      S.envPitchVel *= decay;
      if (Math.abs(S.envPitchVel) > 1e-4) {
        S.envPitch = clamp(S.envPitch + S.envPitchVel * dt, -LETTER_PITCH, LETTER_PITCH);
      }
    }
  }
}

/**
 * How much room the product needs on the screen, as it is actually seen.
 *
 * The little canvas over the deck is cut to its own bounds, so whatever the
 * product overhangs is cut away with it.  What it overhangs is more than the
 * box the product was measured in — it is leaning over the corner, so it is
 * wider and taller than the thing it was measured from.  So the canvas is
 * sized from the corners of the product as they land on the screen, and
 * nothing of it is cut off.
 */
function heroRectOnScreen() {
  const camRef = (S.mode === 'slides' || S.heroMix > 0.01) && anchorCam ? anchorCam : camera;
  camRef.updateMatrixWorld();
  const bb = _bb.setFromObject(S.hero);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    _v5.set(
      i & 1 ? bb.max.x : bb.min.x,
      i & 2 ? bb.max.y : bb.min.y,
      i & 4 ? bb.max.z : bb.min.z,
    ).project(camRef);
    const sx = (_v5.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-_v5.y * 0.5 + 0.5) * window.innerHeight;
    if (sx < x0) x0 = sx;
    if (sx > x1) x1 = sx;
    if (sy < y0) y0 = sy;
    if (sy > y1) y1 = sy;
  }
  const pad = 6;
  let w = Math.ceil(x1 - x0 + pad * 2);
  let h = Math.ceil(y1 - y0 + pad * 2);
  /* a product behind the camera projects to rubbish, and a canvas the size of
     the street would be worse than no canvas at all */
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) {
    return { x: 0, y: 0, w: 1, h: 1 };
  }
  return {
    x: Math.floor(x0 - pad),
    y: Math.floor(y0 - pad),
    w: Math.min(w, window.innerWidth * 2),
    h: Math.min(h, window.innerHeight * 2),
  };
}

/**
 * The product in your hands.
 *
 * It leans, it turns, it floats — and the visitor can turn it with the hand,
 * as far as the front of the thing.  The back is not for looking at.
 */
function tickHero(dt) {
  if (!S.hero) return;

  /* over the deck the product is drawn in the little canvas, so that it can
     stand in front of the panel instead of behind it */
  placeHero(true);

  /* The product leans over the top-left corner of the deck.  The page does
     not make room for it, and it is small enough to stay out of the way. */
  if (S.mode === 'showcase' || S.mode === 'slides') {
    S.heroIdle=THREE.MathUtils.damp(S.heroIdle || 0,1,5,dt);
    const opening=S.hero._opening, progress=opening?.progress || 0;
    const facing=opening?.facing(progress,S.heroMix);
    const weight=facing?.weight || 0;
    const restYaw=S.heroPose.yaw+Math.sin(elapsed*.5)*.20*(1-weight)*S.heroIdle;
    const restPitch=S.heroPose.pitch+Math.sin(elapsed*.37)*.05*(1-weight)*S.heroIdle;
    const targetYaw=S.heroWork.kind==='can'?lerp(0,S.heroPose.yaw,S.heroMix):(facing?.yaw??restYaw);
    const targetPitch=S.heroWork.kind==='can'?lerp(.48,S.heroPose.pitch,S.heroMix):(facing?.pitch??restPitch);
    S.hero.rotation.y=lerp(restYaw,targetYaw,weight);
    S.hero.rotation.x=lerp(restPitch,targetPitch,weight);
    shadowsDirty = true;
  }

  if (S.mode === 'slides') {
    /* The corner is remembered, not measured: the deck may be hidden, faded
       or gone, and the product still has to know where it is going. */
    const corner = S.heroCorner;
    if (corner) {
      S.hero.position.lerpVectors(S.heroBase || corner.pos, corner.pos, S.heroMix);
      S.hero.scale.setScalar(lerp(1, corner.scale, S.heroMix));
      /* the same slow float it has in the middle of the frame */
      S.hero.position.y += Math.sin(elapsed * 1.1) * 0.016 * (S.heroIdle || 0);
    }
    S.heroRect = heroRectOnScreen();
  } else if (S.heroScreenFlight) {
    S.heroRect = null;
    const fl = S.heroScreenFlight;
    const nowFl = performance.now();
    if (fl.start === null) fl.start = S.anim?.start ?? nowFl;
    const raw = clamp((nowFl - fl.start) / fl.dur, 0, 1);
    const e = easeInOutCubic(raw);
    const sx = lerp(fl.x0, fl.x1, e);
    const sy = lerp(fl.y0, fl.y1, e);
    screenToWorld(sx, sy, SHOWCASE_DIST, S.hero.position, anchorCam || camera);
    S.hero.scale.setScalar(lerp(fl.s0, fl.s1, e));
    S.hero.rotation.y = lerp(fl.yaw0, fl.yaw1, e);
    S.hero.rotation.x = lerp(fl.pitch0, fl.pitch1, e);
    S.heroFade = lerp(fl.fade0, fl.fade1, e);
    if (fl.dir === 'out') S.heroOpacity = 1 - THREE.MathUtils.smoothstep(e, 0.75, 1);
    if (raw >= 1 && !S.anim) {
      S.heroScreenFlight = null;
      if (fl.token === S.seq) {
        if (fl.dir === 'in') {
          S.heroBase = showcaseAnchor();
          S.hero.position.copy(S.heroBase);
          S.hero.scale.setScalar(1);
          S.hero.rotation.set(S.heroPose.pitch, S.heroPose.yaw, 0);
          S.busy = false;
          setMode('showcase');
          showHeroCard();
        } else {
          clearHero();
          S.busy = false;
          S.dofFlatWant = 0;
          setMode(fl.backMode || 'home');
        }
      }
    }
  } else if (S.mode === 'showcase' && S.heroBase) {
    S.heroRect = null;
    S.hero.position.copy(S.heroBase);
    S.hero.position.y += Math.sin(elapsed * 1.1) * 0.016 * (S.heroIdle || 0);
    S.hero.scale.setScalar(1);
  }
  /* the display light rides with the product */
  if (S.heroRig) {
    const rig = S.heroRig;
    rig.key.intensity = rig.keyI * S.heroFade;
    rig.rim.intensity = rig.rimI * S.heroFade;
    rig.halo.material.uniforms.uGlowStrength.value = 0.26 * S.heroFade;
    /* over the deck the product is drawn in the little canvas, so the halo
       has nothing to light up — and a rectangle of light over the deck would
       read as a hole in it */
    rig.halo.visible = false;
    if (S.hero) {
      rig.halo.position.set(S.hero.position.x, S.hero.position.y + 0.02, S.hero.position.z - 0.22);

      /* The two lights are placed relative to the *camera*, not to the
         product, so whichever side of the product faces the eye is the side
         that is lit. */
      const dir = camera.getWorldDirection(_v1);
      const right = _v2.crossVectors(dir, camera.up).normalize();
      const up = _v3.crossVectors(right, dir).normalize();
      const p = S.hero.position;
      const lightScale=S.hero.scale.x;
      rig.key.width=rig.key.height=.80*lightScale;
      rig.rim.width=rig.rim.height=.65*lightScale;

      rig.key.position.copy(p)
        .addScaledVector(right, -0.52 * lightScale)
        .addScaledVector(up, 0.46 * lightScale)
        .addScaledVector(dir, -0.78 * lightScale);
      rig.key.lookAt(p);

      rig.rim.position.copy(p)
        .addScaledVector(right, 0.80 * lightScale)
        .addScaledVector(up, 0.30 * lightScale)
        .addScaledVector(dir, 0.52 * lightScale);
      rig.rim.lookAt(p);
    }
    /* the little canvas gets the same two lights, in the same places */
    if (heroLayer?.rig) {
      const l = heroLayer.rig;
      l.key.position.copy(rig.key.position);
      l.key.quaternion.copy(rig.key.quaternion);
      l.key.intensity = rig.key.intensity;
      l.key.width=rig.key.width;l.key.height=rig.key.height;
      l.rim.position.copy(rig.rim.position);
      l.rim.quaternion.copy(rig.rim.quaternion);
      l.rim.intensity = rig.rim.intensity;
      l.rim.width=rig.rim.width;l.rim.height=rig.rim.height;
    }
  }
}

/** the name card sits under the product, wherever the product is */
function placeHeroCard() {
  const card = $('#heroCard');
  if (!card || !S.hero) return;
  const isCompact = QUALITY.mobile || window.innerWidth <= 640;
  const p = S.hero.position.clone().project(camera);
  const sx = (p.x * 0.5 + 0.5) * window.innerWidth;
  const half = heroScreenHalfHeight();
  const centerY = (-p.y * 0.5 + 0.5) * window.innerHeight;
  if (isCompact) {
    // Dock cleanly in the bottom safe zone via CSS (prevents overlap & clamp bugs on narrow screens).
    card.style.left = '';
    card.style.top = '';
  } else {
    const sy = centerY + half + 26;
    card.style.left = `${clamp(sx, 200, window.innerWidth - 200)}px`;
    card.style.top = `${clamp(sy, 90, window.innerHeight - 190)}px`;
  }
  const tapeBtn = $('#heroTapeBtn');
  if (tapeBtn && !tapeBtn.classList.contains('hidden')) {
    if (isCompact) {
      tapeBtn.style.left = '50%';
      tapeBtn.style.top = `${clamp(centerY - half - 18, 122, window.innerHeight * 0.42)}px`;
    } else {
      const topY = centerY - half - 22;
      tapeBtn.style.left = `${clamp(sx, 120, window.innerWidth - 120)}px`;
      tapeBtn.style.top = `${clamp(topY, 88, window.innerHeight - 240)}px`;
    }
  }
}

/** how tall the product reads on the screen, in pixels */
function heroScreenHalfHeight() {
  if (!S.hero) return 0;
  const bb = new THREE.Box3().setFromObject(S.hero);
  let minY = Infinity;
  let maxY = -Infinity;
  for (const x of [bb.min.x, bb.max.x]) {
    for (const y of [bb.min.y, bb.max.y]) {
      for (const z of [bb.min.z, bb.max.z]) {
        _v4.set(x, y, z).project(camera);
        const sy = (-_v4.y * 0.5 + 0.5) * window.innerHeight;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      }
    }
  }
  return Math.max(0, (maxY - minY) / 2);
}

/* ================================================================ the focus */

/**
 * The point the camera is looking at, in screen uv — the one thing that
 * stays sharp.  It is the subject of the current stage.
 */
function focusPoint() {
  const st = STAGE[S.mode];
  if (!st) return null;

  let p = null;
  if (st.focus === 'hero') p = S.hero ? S.hero.position : null;
  else if (st.focus === 'envelope') p = S.envelope ? S.envelope.position : null;
  else if (st.focus === 'machine') p = _v1.set(-0.14, 1.30, MACHINE_FRONT_Z);
  else if (st.focus === 'mailbox') p = _v1.set(layout.mailbox.pos[0], 1.08, 0.30);

  /* hovering the postbox moves the lens over to it, and the other way round */
  if (S.hoverMail) p = _v1.set(layout.mailbox.pos[0], 1.08, 0.30);
  if (S.hoverMachine) p = _v1.set(-0.14, 1.30, MACHINE_FRONT_Z);

  if (!p) return null;
  const q = p.clone().project(camera);
  return { x: q.x * 0.5 + 0.5, y: q.y * 0.5 + 0.5 };
}

/* ================================================================ prompts */

/**
 * Where every chalk note hangs.
 *
 * The note is an object in the street, so it is put next to the thing it is
 * talking about and nudged clear of it with a screen-space offset: the
 * drawing carries its own arrow, and the arrow has to land on the target.
 *
 * The options are written once: this runs every frame, and a fresh object
 * every frame is a heap that fills up for nothing.
 */
const NOTE = {
  /* the drawings carry their own bent arrow, and the arrow points down and to
     the left — so every note hangs above and to the right of its target */
  /* the first note stands clear of the machine: it sits in the empty sky
     between the machine and the postbox, and points back at the machine */
  start: { dx: 215, dy: -90, size: 195, tilt: -.10, yaw: -.48 },
  coin: { dx: 120, dy: -84, size: 175 },
  work: { dx: 96, dy: -40, size: 150 },
  /* the postbox stands at the right edge of the frame, so its note is nudged
     only a little further right; the machine stands at the left edge */
  /* There are two "switch view" notes and they are not interchangeable: one
     hangs on the machine's sign and points back at the machine, for the
     visitor who is standing at the postbox; the other hangs beside the
     postbox and points at the postbox, for the visitor who is standing at the
     machine.  Same drawing, different side of the picture. */
  switchAtMachine: { dx: -128, dy: 0, size: 118 },
  /* the arrow in the drawing curls down at its right hand edge, so the note is
     pushed left until that edge lands on the postbox */
  switchAtPostbox: { dx: -180, dy: -78, size: 118 },
  resume: { dx: 100, dy: -40, size: 130 },
  /* the letter is out of the box: the note hangs on the right of the postbox,
     the same side as the other notes — never in the gap to the machine */
  profile: { dx: 186, dy: -16, size: 118 },
  select: { dx: 250, dy: -30, size: 105, tilt: -.08, yaw: -.40 },
};

function updatePrompt() {
  const st = STAGE[S.mode];
  if (!st || !st.prompt) { prompts.hide(); return; }

  const cs = layout.machine.coin_slot;
  const sc = layout.machine.screen;
  const mb = layout.mailbox;

  if (S.mode === 'home') {
    prompts.show('start', _v1.set(
      layout.machine.pos[0] + 0.22, layout.machine.pos[1] + 0.52, layout.machine.pos[2] + 0.18,
    ), NOTE.start);
    return;
  }

  if (S.mode === 'machine') {
    if (S.hoverMail) {
      /* the postbox is over there on the right: its note hangs on the empty
         side of it and points at it */
      prompts.show('switch', mailAnchor || _v1.set(mb.pos[0], mb.pos[1] + 0.30, 0.34), NOTE.switchAtPostbox);
    } else {
      prompts.show('coin', _v1.set(cs.x, cs.y, cs.z + 0.03), NOTE.coin);
    }
    return;
  }

  if (S.mode === 'picking') {
    if (S.hoverMail) {
      prompts.show('switch', mailAnchor || _v1.set(mb.pos[0], mb.pos[1] + 0.30, 0.34), NOTE.switchAtPostbox);
    } else {
      prompts.show('work', _v1.set(sc.x, sc.y, sc.z + 0.02), NOTE.work);
    }
    return;
  }

  if (S.mode === 'showcase' && S.hero) {
    prompts.show('select', _v1.copy(S.hero.position), NOTE.select);
    return;
  }

  if (S.mode === 'mailbox') {
    if (S.hoverMachine) {
      /* the machine is over on the left: its note hangs on the sign and points
         back at it */
      prompts.show('switch', signAnchor || _v1.set(-0.10, 1.34, MACHINE_FRONT_Z), NOTE.switchAtMachine);
      return;
    }
    if (S.envState === 'out' && S.envelope) {
      prompts.show('profile', _v1.set(mb.pos[0], mb.pos[1] + 0.26, 0.34), NOTE.profile);
      return;
    }
    /* The letter is on its way to be read.  The note has said what it had to
       say, and it goes the moment the letter is picked up — not a second later,
       when the camera has finished pushing in on it. */
    if (S.envState === 'center') {
      prompts.hide();
      return;
    }
    /* And the note that invites a second visit comes back only once the
       letter is really home in the slot — not while it is still on its way. */
    const home = !S.envelope || !S.envHome
      || S.envelope.position.distanceToSquared(S.envHome) < 1e-6;
    if (home) {
      prompts.show('resume', _v1.set(mb.pos[0], mb.pos[1] + 0.26, 0.34), NOTE.resume);
      return;
    }
    prompts.hide();
    return;
  }

  prompts.hide();
}

/* ============================================================== the flap */

/**
 * The retrieval door.
 *
 * It swings about its own hinge, on the curve the .blend measured: half a
 * second to open, three quarters of a second of open air, and two thirds of
 * a second to come down again.  It only comes down once the product has
 * actually left the tray.
 */
function setFlap(phase) {
  S.flapState.phase = phase;
  S.flapState.t = 0;
  S.flapState.start = performance.now();
}

function tickFlap() {
  const A = manifest.flapAnim || { restX: 0, openX: -1.745329, tOpen: 0.5, tHold: 0.75, tClose: 0.6667 };
  if (!S.flap) return;
  const st = S.flapState;
  st.t = (performance.now() - st.start) / 1000;
  let x = S.flapRest;
  if (st.phase === 'opening') {
    const k = clamp(st.t / A.tOpen, 0, 1);
    x = lerp(S.flapRest, A.openX, easeOutCubic(k));
    if (k >= 1) setFlap('hold');
  } else if (st.phase === 'hold') {
    x = A.openX;
    if (st.t >= A.tHold && S.heroClear) setFlap('closing');
  } else if (st.phase === 'closing') {
    const k = clamp(st.t / A.tClose, 0, 1);
    x = lerp(A.openX, S.flapRest, easeInOutCubic(k));
    if (k >= 1) setFlap('closed');
  }
  if(guiguiFlapClose){const k=clamp((performance.now()-guiguiFlapClose.start)/350,0,1);x=lerp(guiguiFlapClose.from,x,easeInOutCubic(k));if(k===1)guiguiFlapClose=null;}
  S.flap.rotation.x = guiguiFlap ?? x;
}

/* =============================================================== snapshots */

/**
 * Post the canvas to the dev server, which writes it to blender/.
 */
function writeSnapshot(name) {
  const canvas = renderer.domElement;
  canvas.toBlob(async (blob) => {
    if (!blob) return;
    try {
      await fetch(`/__snap?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
    } catch (err) {
      console.warn('[snap] failed', err);
    }
  }, 'image/png');
}

/* ===================================================================== go */

/**
 * 说清楚是哪里断了。
 *
 * 以前这里只写"加载失败，请查看控制台"，人只能自己翻控制台；
 * 而最常见的那一种断法——本地服务器已经停了，模型请求被拒——
 * 在控制台里只是几行 fetch 栈，看不出下一步该做什么。
 */
function bootMessage(err) {
  if (err && err.modelUrl) {
    if (err.offline) return '网络已断开，模型文件没能下载';
    return '模型文件加载失败：请确认本地服务器仍在运行，然后点「重新加载」';
  }
  const msg = String((err && err.message) || err || '');
  if (/webgl/i.test(msg)) return '当前浏览器无法创建 WebGL 上下文';
  if (err instanceof TypeError && /fetch|network/i.test(msg)) return '网络请求失败：服务器没有响应';
  return `加载失败：${msg || '未知错误'}`;
}

boot().catch((err) => {
  console.error('[boot] 启动失败', err);
  const msg = bootMessage(err);
  if (typeof window.__bootFail === 'function') {
    window.__bootFail(msg);
  } else {
    const b = $('#boot .boot-note');
    if (b) b.textContent = msg;
    const bar = $('#boot .boot-bar');
    if (bar) bar.classList.add('failed');
    const r = $('#boot #bootRetry');
    if (r) r.classList.remove('hidden');
  }
});

// UI buttons share a quiet mechanical tap; canvas hits use accepted action hooks.
document.addEventListener('click',e=>{
  const button=e.target.closest?.('button');
  if(button && !button.disabled && button.getAttribute('aria-disabled')!=='true')sounds.play('button');
});
