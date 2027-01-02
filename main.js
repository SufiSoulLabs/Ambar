// AMBAR — Main Entry, Subsystem Coordinator, UI Controller & window.ambar Telemetry/QA.
// Connects engine/*, render/*, actors/*, audio/cues.js, and story/* into one zero-HUD,
// zero-stutter 3D browser martial-arts & monsoon stepwell experience.

import * as THREE from 'three';

import { makeLoop } from './engine/loop.js';
import { makeInput } from './engine/input.js';
import { makeCamera } from './engine/camera.js';
import { makeSound } from './engine/sound.js';
import { makeWarn } from './engine/warn.js';
import { makeAmbarKeep } from './engine/keep.js';

import { cues, beds, cooldowns } from './audio/cues.js';

import { makeLook } from './render/look.js';
import { makeWorld } from './render/world.js';
import { makeWater } from './render/water.js';
import { makeWeather } from './render/weather.js';
import { makeWindSash } from './render/cloth.js';
import { makeCranes } from './render/cranes.js';

import { makeHero } from './actors/hero.js';
import { makeMovement } from './actors/movement.js';
import { makeParkour } from './actors/parkour.js';
import { makeEnemies } from './actors/enemies.js';
import { makeWarden } from './actors/warden.js';
import { makeCombat } from './actors/combat.js';

import { makeOpening, OPENING_SPAWN } from './story/opening.js';
import { makeBells, BELL_SPECS } from './story/bells.js';
import { makeFinale, selectEndingLine } from './story/finale.js';

const CLEARED_STORAGE_KEY = 'ambar_cleared';

// Canonical sanctuary presets used by resume & QA skips so every arrival has matching
// bells, weather, enemies/boss, and grounded checkpoint coordinates.
const CANONICAL_SANCTUARIES = {
  opening: {
    spawn: [0, 24.0, 82.0],
    yaw: 0,
    bells: [],
    weather: 0.0,
    mode: 'opening',
  },
  'sanctuary-1': {
    spawn: [0, 16.0, 0.0],
    court: [0, 4.0, -20.0],
    yaw: 0,
    bells: [],
    weather: 0.0,
    mode: 'play',
  },
  'sanctuary-2': {
    spawn: [0, 12.0, -94.0],
    yaw: 0,
    bells: ['bell-1'],
    weather: 0.25,
    mode: 'play',
  },
  'sanctuary-3': {
    spawn: [0, 28.0, -234.0],
    viaduct: [0, 13.5, -155.0],
    yaw: 0,
    bells: ['bell-1', 'bell-2'],
    weather: 0.5,
    mode: 'play',
  },
  'sanctuary-4': {
    spawn: [0, 28.1, -280.0],
    yaw: 0,
    bells: ['bell-1', 'bell-2', 'bell-3'],
    weather: 0.75,
    mode: 'play',
  },
  'sanctuary-5': {
    spawn: [0, 56.0, -406.0],
    yaw: 0,
    bells: ['bell-1', 'bell-2', 'bell-3', 'bell-4'],
    weather: 0.88,
    mode: 'boss',
  },
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function toVec3(v, out) {
  if (Array.isArray(v)) {
    return out.set(Number(v[0]) || 0, Number(v[1]) || 0, Number(v[2]) || 0);
  }
  return out.set(Number(v?.x) || 0, Number(v?.y) || 0, Number(v?.z) || 0);
}

function isGameCleared() {
  try {
    return globalThis.localStorage?.getItem(CLEARED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function markGameCleared() {
  try {
    globalThis.localStorage?.setItem(CLEARED_STORAGE_KEY, '1');
  } catch {
    // Ignore storage restriction in private browsing.
  }
}

// ============================================================================
// DOM & Zero-HUD UI Helpers (always explicit boolean !! on classList.toggle)
// ============================================================================

const elCanvas = document.getElementById('stage');
const elTitle = document.getElementById('title-overlay');
const elBegin = document.getElementById('begin');
const elFresh = document.getElementById('fresh');
const elStillnessTitle = document.getElementById('btn-stillness-title');
const elResumeNote = document.getElementById('resume-note');
const elTitleSound = document.getElementById('btn-sound');
const elPrompt = document.getElementById('prompt');
const elCaption = document.getElementById('caption');
const elSkipHint = document.getElementById('skip-hint');
const elEnding = document.getElementById('ending');
const elEndingLine = document.getElementById('ending-line');
const elReplay = document.getElementById('replay');
const elStillnessEnd = document.getElementById('btn-stillness-end');
const elEmber = document.getElementById('ember-vignette');
const elVeil = document.getElementById('veil');

const elPauseDialog = document.getElementById('pause-dialog');
const elPauseSound = document.getElementById('pause-sound');
const elPauseMotion = document.getElementById('pause-motion');
const elPauseResume = document.getElementById('pause-resume');
const elPauseRestart = document.getElementById('pause-restart');

let currentPromptText = '';
let currentCaptionText = '';
let currentEndingLine =
  'Five bells answered. Lanterns burn along every stepwell, and the caravans walk home in morning light.';

const ui = {
  setTitleVisible(visible) {
    const show = Boolean(visible);
    elTitle.hidden = !show;
    elTitle.classList.toggle('fading', !show);
    // Sound toggle lives ONLY on the title screen and vanishes completely during play.
    elTitleSound.hidden = !show;
  },

  setPrompt(text) {
    const next = text || '';
    if (next === currentPromptText) return;
    currentPromptText = next;
    elPrompt.textContent = next;
    elPrompt.classList.toggle('on', Boolean(next));
  },

  setCinema(active) {
    document.body.classList.toggle('cinema', Boolean(active));
  },

  setCaption(text) {
    const next = text || '';
    if (next === currentCaptionText) return;
    currentCaptionText = next;
    elCaption.textContent = next;
    elCaption.classList.toggle('on', Boolean(next));
  },

  setSkipHint(active, text = null) {
    if (typeof text === 'string' && text.length > 0 && elSkipHint.textContent !== text) {
      elSkipHint.textContent = text;
    }
    elSkipHint.classList.toggle('on', Boolean(active));
  },

  setEndingLine(text) {
    const next =
      text ||
      'Five bells answered. Lanterns burn along every stepwell, and the caravans walk home in morning light.';
    currentEndingLine = next;
    if (elEndingLine) elEndingLine.textContent = next;
  },

  setEndingVisible(visible) {
    const show = Boolean(visible);
    elEnding.hidden = !show;
    if (elStillnessEnd) {
      elStillnessEnd.hidden = !(show && isGameCleared());
    }
  },

  syncStillnessUnlocks() {
    const unlocked = isGameCleared();
    if (elStillnessTitle) {
      elStillnessTitle.hidden = !(unlocked && ready);
    }
    if (elStillnessEnd && !elEnding.hidden) {
      elStillnessEnd.hidden = !unlocked;
    }
  },

  setVeil(active) {
    elVeil.classList.toggle('on', Boolean(active));
  },

  setEmber(hp) {
    const alpha = hp < 35 ? clamp((35 - hp) / 35, 0, 1) : 0;
    elEmber.style.setProperty('--ember-alpha', alpha.toFixed(3));
  },

  syncSoundLabels(soundOn) {
    const on = Boolean(soundOn);
    elTitleSound.textContent = on ? 'Sound on' : 'Sound off';
    elTitleSound.setAttribute('aria-pressed', String(on));
    elPauseSound.textContent = on ? 'Sound: On' : 'Sound: Off';
    elPauseSound.setAttribute('aria-pressed', String(on));
  },

  syncReducedMotion(enabled) {
    const flag = Boolean(enabled);
    document.documentElement.dataset.reducedMotion = flag ? 'true' : 'false';
    elPauseMotion.textContent = flag ? 'Reduced Motion: On' : 'Reduced Motion: Off';
    elPauseMotion.setAttribute('aria-pressed', String(flag));
  },
};

// ============================================================================
// Core Renderer, World, Actors, Audio & Story Assembly
// ============================================================================

const gl = new THREE.WebGLRenderer({
  canvas: elCanvas,
  antialias: false,
  powerPreference: 'high-performance',
  stencil: false,
});
gl.toneMapping = THREE.NoToneMapping;
gl.outputColorSpace = THREE.SRGBColorSpace;
gl.autoClear = true;

const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(
  58,
  (window.innerWidth || 1) / Math.max(1, window.innerHeight || 1),
  0.15,
  900,
);

let reducedMotion =
  window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;

const look = makeLook(gl, scene, cam, { reducedMotion });
const world = makeWorld(scene, look);
const water = makeWater(gl, scene, look, world.basins);
world.setWater(water);

const weather = makeWeather(scene, look, world.coveredZones, world.thermals);
const cranes = makeCranes(scene, look);
const heroSash = makeWindSash(scene, look, { variant: 'hero' });
const hero = makeHero(scene, look, heroSash);

// Keep planar mirror clean & fast: hide rain sheets, sun shafts, and swap actors to lite LOD.
water.setHideList(weather.hideInMirror);

const keep = makeAmbarKeep();
const savedRun = keep.get();

const sound = makeSound({
  cues,
  beds,
  cooldowns,
  songs: { manifest: './story/score/manifest.json' },
  maxPolyphony: 12,
});

// Silent >12s post-bell nudge state (cancelled immediately on any look or move input).
let postBellWatch = null;

const eye = makeCamera(cam, {
  ray: (from, dir, far) => world.raycast(from, dir, far),
  far: 4.8,
  up: 1.65,
  fov: 58,
  calm: reducedMotion,
});

const input = makeInput({
  area: gl.domElement,
  onLook: (dx, dy) => {
    if (postBellWatch) postBellWatch.lookRemain = 0;
    eye.turn(dx, dy);
  },
});
input.on = false;
input.setTouchVisible(false);

const warn = makeWarn({
  cam,
  onNew: (side) => sound.play('enemy_warn', { pan: side, gain: 0.72 }),
});

const movement = makeMovement(hero, world, input, eye, sound, { water });
const parkour = makeParkour(hero, movement, world, input, eye, sound, { water });
const enemies = makeEnemies(scene, look, world);

let ready = false;
let started = false;
// 'title' | 'intro' | 'opening' | 'play' | 'bell' | 'arrival' | 'boss' | 'climax' | 'done'
let mode = 'title';
let currentSanctuary = 'opening';
let userPaused = false;
let qaPoseActor = null;
let veilTimer = 0;
let activeBellPrompt = null;
let wardenYieldedFlag = false;
let stillnessMode = false;

// Area 4 — Teach Through Play: one-at-a-time contextual hints that vanish permanently once performed.
const tutDone = {
  move: false,
  vault: false,
  deflect: false,
  throw: false,
  bell: false,
};
let tutMovedDist = 0;
const _lastTutPos = new THREE.Vector3(...OPENING_SPAWN);
let _hasTutPos = false;

const _shotPos = new THREE.Vector3();
const _shotTarget = new THREE.Vector3();

function resetTutorialCoach() {
  tutDone.move = false;
  tutDone.vault = false;
  tutDone.deflect = false;
  tutDone.throw = false;
  tutDone.bell = false;
  tutMovedDist = 0;
  _hasTutPos = false;
}

const warden = makeWarden(scene, look, world, {
  onYield() {
    wardenYieldedFlag = true;
    bells.unlock('bell-5');
    if (mode === 'boss') {
      mode = 'play';
    }
    sound.setMood({ boss: false, duelHeat: 0, flowSpeed: 0 });
    persistSafeState({ force: true });
  },
  onPhaseChange() {
    persistSafeState({ force: false });
  },
});

water.setActorSwap((inMirror) => {
  hero.setMirrorMode(inMirror);
  enemies.setMirrorMode(inMirror);
  warden.setMirrorMode(inMirror);
});

// Forward reference holder so loop is cleanly accessible to combat & story modules.
let loopRef = null;
const loopProxy = {
  freeze: (sec) => loopRef?.freeze(sec),
  pause: (flag) => loopRef?.pause(flag),
  slow: (scale) => loopRef?.slow(scale),
  get now() {
    return loopRef
      ? loopRef.now
      : { frames: 0, time: 0, sharp: 1, every: 1, speed: 1, frozen: false, lastGap: 1 / 60 };
  },
};

const combatSys = makeCombat({
  hero,
  movement,
  parkour,
  world,
  enemies,
  warden,
  input,
  eye,
  loop: loopProxy,
  look,
  sound,
  warn,
  water,
  scene,
  cam,
  canRingBell: () => Boolean(activeBellPrompt),
  onHeroDown: () => respawnAtCurrentSanctuary(),
});

function applyStillnessMode(enabled) {
  stillnessMode = Boolean(enabled);
  combatSys.setStillnessMode?.(stillnessMode);
  warden.setStillnessMode?.(stillnessMode);
  heroSash.setStillnessGold?.(stillnessMode);
}

function setWeatherImmediate(u) {
  const clamped = clamp(Number(u) || 0, 0, 1);
  look.setWeather(clamped, { immediate: true });
  weather.update();
  if (sound.now.started && !sound.now.silenced) {
    sound.setBed('rain_bed', Math.max(0, 1 - clamped));
  }
}

// Honest bell count: ALWAYS reflects bells.rungList.length directly (never fabricated!).
function getLiveCounters() {
  return {
    strikes: combatSys.counters.strikes,
    deflects: combatSys.counters.deflects,
    throws: combatSys.counters.throws,
    envKOs: combatSys.counters.envKOs,
    vaults: parkour.counters.vaults,
    wallRuns: parkour.counters.wallRuns,
    glides: parkour.counters.glides,
    bellsRung: bells.rungList.length,
    hitsTaken: combatSys.counters.hitsTaken,
  };
}

function buildSaveSnapshot() {
  const spawn =
    world.spawns[currentSanctuary]?.pos ||
    CANONICAL_SANCTUARIES[currentSanctuary]?.spawn ||
    OPENING_SPAWN;
  const groundedSafe = Boolean(hero.grounded) && currentSanctuary !== 'opening';
  const posArr = groundedSafe
    ? [hero.pos.x, hero.pos.y, hero.pos.z]
    : [spawn[0], spawn[1], spawn[2]];

  return {
    sanctuary: currentSanctuary,
    bells: bells.rungList,
    weather: Number(look.weather.toFixed(3)),
    spawn: posArr,
    yaw: Number.isFinite(hero.yaw) ? hero.yaw : 0,
    wardenDefeated: Boolean(wardenYieldedFlag || warden.isYielded()),
    grounded: groundedSafe || !started,
    inCombatBlow: Boolean(hero.inCombatBlow),
    inCutscene: Boolean(opening.introActive || mode === 'bell' || mode === 'arrival' || mode === 'climax'),
  };
}

function persistSafeState({ force = false, throttleMs = 2000 } = {}) {
  if (!started) return false;
  return keep.saveSafe(buildSaveSnapshot(), { force, throttleMs });
}

function syncGatesAndShelters() {
  for (let i = 0; i < 4; i++) {
    const rung = bells.isRung(BELL_SPECS[i].id);
    world.setGateOpen?.(i, rung);
    world.setBellShelterState?.(i, rung);
  }
}

const opening = makeOpening({
  hero,
  warden,
  world,
  eye,
  input,
  sound,
  ui,
  onIntroComplete() {
    mode = 'play';
    _lastTutPos.copy(hero.pos);
    _hasTutPos = true;
  },
  onArrive() {
    currentSanctuary = 'sanctuary-1';
    mode = 'play';
    movement.markSafe?.(world.spawns['sanctuary-1'].pos, 0);
    persistSafeState({ force: true });
  },
});

const finale = makeFinale({
  scene,
  world,
  hero,
  warden,
  cranes,
  eye,
  input,
  loop: loopProxy,
  sound,
  water,
  look,
  ui,
  getCounters: getLiveCounters,
  onWeatherChange(u) {
    look.setWeather(u, { immediate: true });
    weather.update();
  },
  onBellFiveRung() {
    bells.markRung('bell-5');
    wardenYieldedFlag = true;
    markGameCleared();
    ui.syncStillnessUnlocks();
    persistSafeState({ force: true });
  },
  onModeChange(nextMode) {
    mode = nextMode;
  },
  onComplete() {
    markGameCleared();
    ui.syncStillnessUnlocks();
    persistSafeState({ force: true });
  },
  onArrivalFinish() {
    persistSafeState({ force: true });
  },
});

const bells = makeBells({
  scene,
  world,
  hero,
  eye,
  input,
  loop: loopProxy,
  sound,
  water,
  ui,
  getWeather: () => look.weather,
  onWeatherChange(u) {
    look.setWeather(u, { immediate: true });
    weather.update();
  },
  onBellRung(spec) {
    tutDone.bell = true;
    combatSys.healFull();
    if (spec?.sanctuary) currentSanctuary = spec.sanctuary;
    syncGatesAndShelters();

    // Start silent >12s exit-arch nudge watch for Sanctuaries I-IV.
    if (spec && spec.index < 4) {
      postBellWatch = {
        sanctuary: spec.sanctuary,
        bellIdx: spec.index,
        startZ: hero.pos.z,
        timer: 0,
        nudged: false,
        lookRemain: 0,
      };
    }

    const sp = world.spawns[currentSanctuary]?.pos || [hero.pos.x, hero.pos.y, hero.pos.z];
    keep.saveSafe(
      {
        sanctuary: currentSanctuary,
        bells: bells.rungList,
        weather: spec.weather,
        spawn: [sp[0], sp[1], sp[2]],
        yaw: 0,
        wardenDefeated: Boolean(wardenYieldedFlag),
        grounded: true,
        inCombatBlow: false,
        inCutscene: false,
      },
      { force: true },
    );
  },
  onStartFinale() {
    postBellWatch = null;
    finale.start();
  },
  onModeChange(nextMode) {
    mode = nextMode;
  },
});

function flashVeil(sec = 0.42) {
  veilTimer = Math.max(veilTimer, sec);
  ui.setVeil(true);
}

function respawnAtCurrentSanctuary() {
  flashVeil(0.45);
  const spec = CANONICAL_SANCTUARIES[currentSanctuary] || CANONICAL_SANCTUARIES['sanctuary-1'];
  const sp = spec.spawn;
  hero.place(sp[0], sp[1], sp[2], spec.yaw || 0);
  hero.grounded = true;
  hero.groundY = sp[1];
  movement.reset();
  parkour.reset();
  combatSys.healFull();
  warn.clear();
  eye.yaw = spec.yaw || 0;
  eye.pitch = 0.16;
  eye.clearShot({ snap: true });
  eye.cut();
}

movement.setOnVoidFall(() => {
  if (opening.active) return; // opening.js handles seamless wind-carry rescue!
  combatSys.state.hp = Math.max(15, combatSys.state.hp - 10);
  hero.hp = Math.round(combatSys.state.hp);
});

// ============================================================================
// Area 4 — One-At-A-Time Device-Aware Contextual Hint Coach
// ============================================================================

function computeContextualHint() {
  // Update permanent completion flags from real player actions.
  if (_hasTutPos) {
    const stepD = Math.hypot(hero.pos.x - _lastTutPos.x, hero.pos.z - _lastTutPos.z);
    if (stepD < 8.0) tutMovedDist += stepD;
  }
  _lastTutPos.copy(hero.pos);
  _hasTutPos = true;

  if (!tutDone.move && tutMovedDist >= 4.0) tutDone.move = true;
  if (
    !tutDone.vault &&
    (parkour.counters.vaults >= 1 || (!hero.grounded && hero.vel.y > 4.2 && !opening.active))
  ) {
    tutDone.vault = true;
  }

  const sig = combatSys.getTutorialSignals?.() || {
    blockedStrikeCount: 0,
    deflectCount: combatSys.counters.deflects,
    throwCount: combatSys.counters.throws,
    strikeCount: combatSys.counters.strikes,
    enemyTelegraphing: false,
    canThrow: combatSys.canThrow(),
  };

  if (!tutDone.deflect && (sig.deflectCount >= 1 || combatSys.counters.deflects >= 1)) {
    tutDone.deflect = true;
  }
  if (!tutDone.throw && (sig.throwCount >= 1 || combatSys.counters.throws >= 1)) {
    tutDone.throw = true;
  }
  if (!tutDone.bell && bells.rungList.length >= 1) {
    tutDone.bell = true;
  }

  const lblMove = input.label?.('move') || 'WASD';
  const lblJump = input.label?.('jump') || 'Space';
  const lblDeflect = input.label?.('deflect') || 'Right Click / K';
  const lblAction = input.label?.('action') || 'E';

  // Priority 1: Live contextual Bell prompt (always visible when in range of an unlocked bell).
  if (activeBellPrompt) {
    return activeBellPrompt.prompt;
  }

  // Priority 2: Live contextual Throw prompt (also serves as Hint #4 when posture-broken!).
  const throwPrompt = combatSys.getContextualPrompt?.();
  if (throwPrompt) {
    return throwPrompt;
  }

  // Priority 3: Opening Aqueduct Move & Vault/Jump hints (one at a time).
  if (opening.active) {
    if (!tutDone.move) return `${lblMove} — Run`;
    if (!tutDone.vault && hero.pos.z <= 70.0) return `${lblJump} — Vault & Jump`;
    return '';
  }

  // Priority 4: Deflect teach-through-play in Sanctuary I (or any early fight before first deflect).
  if (mode === 'play' || mode === 'boss') {
    const activeFoes = enemies.getActiveCount() + (warden.isActive() && warden.isAlive() ? 1 : 0);
    if (!tutDone.deflect && activeFoes > 0) {
      if (sig.blockedStrikeCount >= 2) {
        return `Strikes bounce off — ${lblDeflect} on gold flash`;
      }
      if (sig.enemyTelegraphing || currentSanctuary === 'sanctuary-1') {
        return `${lblDeflect} — Deflect`;
      }
    }

    // Priority 5: First Bell unlocked guidance until Bell I is rung.
    if (!tutDone.bell && bells.isUnlocked('bell-1') && currentSanctuary === 'sanctuary-1') {
      return `Ring the Bell — ${lblAction}`;
    }

    if (!tutDone.move) return `${lblMove} — Run`;
  }

  return '';
}

// ============================================================================
// Title Screen, Resume, Pause Dialog & Clean Full Replay Reset
// ============================================================================

function configureTitleButtons(saved) {
  if (saved) {
    elBegin.textContent = ready ? 'Continue' : 'Preparing';
    elBegin.dataset.action = 'continue';
    elResumeNote.textContent = keep.describe(saved);
    elResumeNote.hidden = false;
    elFresh.hidden = false;
  } else {
    elBegin.textContent = ready ? 'Begin' : 'Preparing';
    elBegin.dataset.action = 'begin';
    elResumeNote.textContent = '';
    elResumeNote.hidden = true;
    elFresh.hidden = true;
  }
  elBegin.disabled = !ready;
  ui.syncStillnessUnlocks();
}

function enterSanctuaryState(id, opts = {}) {
  const key = id in CANONICAL_SANCTUARIES ? id : 'sanctuary-1';
  const preset = CANONICAL_SANCTUARIES[key];

  // Stop any running story sequence or slow-mo.
  opening.finish();
  finale.reset();
  look.clearSnap?.();
  loopRef?.slow(1.0);
  loopRef?.pause(false);
  postBellWatch = null;
  ui.setEndingVisible(false);
  ui.setCinema(false);
  ui.setCaption('');
  ui.setSkipHint(false);
  ui.setPrompt('');
  warn.clear();

  enemies.reset();
  warden.reset();
  cranes.reset();
  world.resetHazards();
  water.reset();
  movement.reset();
  parkour.reset();
  combatSys.reset();
  combatSys.healFull();
  applyStillnessMode(stillnessMode);

  const bellList = Array.isArray(opts.bells) ? opts.bells : preset.bells;
  const targetWeather =
    typeof opts.weather === 'number' && Number.isFinite(opts.weather)
      ? opts.weather
      : preset.weather;

  bells.syncState(bellList, []);
  syncGatesAndShelters();
  setWeatherImmediate(targetWeather);
  currentSanctuary = key;
  wardenYieldedFlag = Boolean(opts.yielded);

  let sp = preset.spawn;
  if (opts.spawn && Array.isArray(opts.spawn) && opts.spawn.length === 3) {
    sp = opts.spawn;
  } else if (opts.court && preset.court) {
    sp = preset.court;
  } else if (opts.viaduct && preset.viaduct) {
    sp = preset.viaduct;
  }

  const yaw = typeof opts.yaw === 'number' && Number.isFinite(opts.yaw) ? opts.yaw : preset.yaw;
  hero.place(sp[0], sp[1], sp[2], yaw);
  hero.grounded = true;
  hero.groundY = sp[1];
  hero.setCloseUp(false);
  movement.markSafe?.(sp, yaw);
  _lastTutPos.copy(hero.pos);
  _hasTutPos = true;

  eye.yaw = yaw;
  eye.pitch = 0.16;
  eye.setDuel(null, null, 0);
  eye.clearShot({ snap: true });
  eye.cut();

  if (key === 'opening') {
    if (opts.playIntro) {
      mode = 'opening';
      opening.startIntro();
    } else {
      mode = 'play';
      opening.begin();
      if (opts.spawn) {
        hero.place(sp[0], sp[1], sp[2], yaw);
        hero.grounded = true;
        hero.groundY = sp[1];
      }
      sound.setMood({ flowSpeed: 0.9, duelHeat: 0 });
    }
  } else if (key === 'sanctuary-5') {
    if (opts.skipArrival !== false) {
      finale.markArrivalPlayed();
    }
    if (opts.yielded) {
      mode = 'play';
      bells.unlock('bell-5');
      sound.setMood({ boss: false, duelHeat: 0, flowSpeed: 0 });
    } else if (!opts.peaceful) {
      mode = 'boss';
      warden.spawn();
      sound.setMood({ boss: true });
    } else {
      mode = 'play';
      sound.setMood({ boss: false, duelHeat: 0, flowSpeed: 0 });
    }
  } else {
    mode = 'play';
    if (!opts.peaceful && !bellList.includes(`bell-${key.slice(-1)}`)) {
      enemies.startSanctuary(key);
    }
    sound.setMood({ duelHeat: 0, flowSpeed: 0, boss: false, dawn: false });
  }

  if (started && !opening.introActive) {
    input.on = true;
    input.setTouchVisible(true);
  }
}

function dismissTitleAndStart({ resume = false, stillness = false, playIntro = false } = {}) {
  if (!ready) return;
  sound.start();
  sound.play('ui_tap', { gain: 0.7 });

  applyStillnessMode(stillness);
  started = true;
  ui.setTitleVisible(false);
  ui.setEndingVisible(false);

  const saved = resume && !stillness ? keep.get() : null;
  if (saved) {
    // Resumed players already know core controls unless bells=0.
    if (saved.bells.length > 0) {
      tutDone.move = true;
      tutDone.vault = true;
      tutDone.deflect = true;
      tutDone.bell = true;
    }
    const isPostWarden = saved.wardenDefeated && !saved.bells.includes('bell-5');
    enterSanctuaryState(saved.sanctuary, {
      bells: saved.bells,
      weather: saved.weather,
      spawn: saved.spawn,
      yaw: saved.yaw,
      yielded: isPostWarden,
      peaceful: saved.bells.includes('bell-5'),
    });
  } else {
    resetTutorialCoach();
    enterSanctuaryState('opening', { bells: [], weather: 0.0, playIntro });
  }
}

function fullReplayReset({ clearSave = true, stillness = false } = {}) {
  flashVeil(0.38);
  if (clearSave) {
    keep.clear();
  }
  if (elPauseDialog.open) {
    elPauseDialog.close();
    elPauseDialog.returnValue = '';
  }
  userPaused = false;
  wardenYieldedFlag = false;
  activeBellPrompt = null;
  postBellWatch = null;
  resetTutorialCoach();
  applyStillnessMode(stillness);

  sound.restoreMusic(0.05);
  sound.layer('dawn', false, { immediate: true });
  sound.layer('boss', false, { immediate: true });
  sound.layer('duel', false, { immediate: true });
  sound.layer('flow', false, { immediate: true });
  sound.layer('calm', true, { immediate: true });

  started = true;
  ui.setTitleVisible(false);
  ui.setEndingVisible(false);
  enterSanctuaryState('opening', { bells: [], weather: 0.0, playIntro: false });
  sound.setBed('rain_bed', 1.0);
}

function openPauseDialog() {
  if (
    !started ||
    userPaused ||
    mode === 'title' ||
    opening.introActive ||
    mode === 'arrival' ||
    mode === 'climax' ||
    mode === 'done'
  ) {
    return;
  }
  userPaused = true;
  input.on = false;
  input.setTouchVisible(false);
  loopRef?.pause(true);
  if (document.pointerLockElement) {
    document.exitPointerLock?.();
  }
  if (!elPauseDialog.open) {
    elPauseDialog.showModal();
  }
}

function closePauseDialog() {
  if (!userPaused) return;
  userPaused = false;
  if (elPauseDialog.open) {
    elPauseDialog.close();
  }
  elPauseDialog.returnValue = '';
  loopRef?.pause(false);
  if (
    started &&
    !opening.introActive &&
    mode !== 'bell' &&
    mode !== 'arrival' &&
    mode !== 'climax' &&
    mode !== 'done'
  ) {
    input.on = true;
    input.setTouchVisible(true);
  }
}

// Real Begin click on a fresh run plays the skippable Premise C (~19s) opening!
elBegin.addEventListener('click', () => {
  const shouldResume = elBegin.dataset.action === 'continue';
  dismissTitleAndStart({ resume: shouldResume, stillness: false, playIntro: !shouldResume });
});

elFresh.addEventListener('click', () => {
  keep.clear();
  dismissTitleAndStart({ resume: false, stillness: false, playIntro: true });
});

elStillnessTitle?.addEventListener('click', () => {
  keep.clear();
  dismissTitleAndStart({ resume: false, stillness: true, playIntro: false });
});

elTitleSound.addEventListener('click', () => {
  sound.start();
  const isOn = sound.toggle();
  ui.syncSoundLabels(isOn);
  if (isOn) sound.play('ui_tap', { gain: 0.65 });
});

elReplay.addEventListener('click', () => {
  sound.start();
  sound.play('ui_tap', { gain: 0.7 });
  fullReplayReset({ clearSave: true, stillness: false });
});

elStillnessEnd?.addEventListener('click', () => {
  sound.start();
  sound.play('ui_tap', { gain: 0.75 });
  fullReplayReset({ clearSave: true, stillness: true });
});

elPauseResume.addEventListener('click', () => {
  sound.play('ui_tap', { gain: 0.6 });
  closePauseDialog();
});

elPauseSound.addEventListener('click', () => {
  sound.start();
  const isOn = sound.toggle();
  ui.syncSoundLabels(isOn);
  if (isOn) sound.play('ui_tap', { gain: 0.6 });
});

elPauseMotion.addEventListener('click', () => {
  reducedMotion = !reducedMotion;
  look.setReducedMotion(reducedMotion);
  eye.setCalm?.(reducedMotion);
  ui.syncReducedMotion(reducedMotion);
  sound.play('ui_tap', { gain: 0.6 });
});

elPauseRestart.addEventListener('click', () => {
  sound.play('ui_tap', { gain: 0.65, back: true });
  fullReplayReset({ clearSave: true, stillness: false });
});

elPauseDialog.addEventListener('close', () => {
  elPauseDialog.returnValue = '';
  if (userPaused) {
    closePauseDialog();
  }
});

// Global key handling: Premise C intro skip, Bell I-IV skip, Warden arrival skip, Esc pause.
window.addEventListener('keydown', (e) => {
  if (opening.introActive) {
    if (
      (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') &&
      opening.trySkipIntro()
    ) {
      e.preventDefault();
    }
    return;
  }
  if (bells.active && bells.trySkip()) {
    e.preventDefault();
    return;
  }
  if (finale.arrivalActive && finale.trySkipArrival()) {
    e.preventDefault();
    return;
  }
  if (e.code === 'Escape') {
    if (elPauseDialog.open) return; // Native <dialog> handles Esc close automatically.
    if (started && (mode === 'play' || mode === 'boss')) {
      e.preventDefault();
      openPauseDialog();
    }
  }
});

window.addEventListener('pointerdown', () => {
  if (opening.introActive) {
    opening.trySkipIntro();
    return;
  }
  if (bells.active) {
    bells.trySkip();
    return;
  }
  if (finale.arrivalActive) {
    finale.trySkipArrival();
  }
});

// Flush grounded checkpoint on tab hide / mobile close.
keep.bindLifecycle(() => (started ? buildSaveSnapshot() : null));

// ============================================================================
// Fixed-Step Simulation & Interpolated Render Loop
// ============================================================================

function stepPostBellNudge(dt, horizSpeed) {
  if (!postBellWatch) return;

  const movedNorth = postBellWatch.startZ - hero.pos.z > 6.5;
  const changedSanctuary = currentSanctuary !== postBellWatch.sanctuary;
  const inFight = combatSys.getDuelHeat() > 0.25 || enemies.getActiveCount() > 0;
  if (movedNorth || changedSanctuary || inFight) {
    postBellWatch = null;
    return;
  }

  const mv = input.move();
  if (Math.abs(mv.x) > 0.1 || Math.abs(mv.y) > 0.1 || horizSpeed > 1.5) {
    postBellWatch.lookRemain = 0;
  }

  postBellWatch.timer += dt;
  if (!postBellWatch.nudged && postBellWatch.timer >= 12.0) {
    postBellWatch.nudged = true;
    postBellWatch.lookRemain = 1.2;
    sound.play('wind_chime', { bell: postBellWatch.bellIdx, gain: 0.16 });
  }

  if (postBellWatch.lookRemain > 0) {
    postBellWatch.lookRemain = Math.max(0, postBellWatch.lookRemain - dt);
    const wrappedYaw = Math.atan2(Math.sin(eye.yaw), Math.cos(eye.yaw));
    eye.yaw -= wrappedYaw * Math.min(0.15, (1 - Math.exp(-1.5 * dt)) * 0.15);
  }
}

function syncSanctuaryProgression() {
  const detected = world.sanctuaryAt(hero.pos);
  if (
    hero.grounded &&
    mode !== 'boss' &&
    detected &&
    detected !== 'opening' &&
    detected !== currentSanctuary
  ) {
    currentSanctuary = detected;
    persistSafeState({ force: false, throttleMs: 1200 });
  }

  // Unlock Bells I-IV once each sanctuary's encounter waves are cleared.
  for (let i = 0; i < 4; i++) {
    const spec = BELL_SPECS[i];
    if (!bells.isRung(spec.id) && enemies.isSanctuaryCleared(spec.sanctuary)) {
      bells.unlock(spec.id);
    }
  }

  // Area 5 strict gate: ONLY trigger Iron-Ringer Boss when ALL 4 bells are rung AND
  // Kavi is physically standing on the Summit Arena (never from under-world glide!).
  const onSummit =
    typeof world.isOnSummit === 'function'
      ? world.isOnSummit(hero.pos)
      : hero.pos.z <= -404 && hero.pos.y >= 54.0 && Math.hypot(hero.pos.x, hero.pos.z + 424) <= 22.0;

  if (
    bells.hasAllFourBells() &&
    onSummit &&
    !warden.isActive() &&
    !wardenYieldedFlag &&
    !bells.isRung('bell-5') &&
    mode === 'play'
  ) {
    if (!finale.arrivalPlayed) {
      mode = 'arrival';
      finale.startArrival();
    } else {
      mode = 'boss';
      warden.spawn();
      sound.setMood({ boss: true });
      persistSafeState({ force: true });
    }
  }

  if (warden.isYielded() && !bells.isRung('bell-5')) {
    bells.unlock('bell-5');
  }
}

function step(dt) {
  if (userPaused) return;

  hero.beginStep();

  if (mode === 'title') {
    opening.updateTitleCamera(dt, reducedMotion);
    world.update(dt);
    water.update(dt);
    cranes.update(dt);
    return;
  }

  // Premise C skippable opening cutscene (mode === 'opening' until skipped or finished).
  if (mode === 'opening' && opening.introActive) {
    world.update(dt);
    water.update(dt);
    cranes.update(dt);
    ui.setPrompt('');
    ui.setEmber(100);
    return;
  }

  // Live playable Opening Aqueduct sprint (mode === 'play' while opening.active).
  if (mode === 'play' && opening.active) {
    movement.setCombatLocked(false);
    parkour.setCombatLocked(false);
    parkour.setActionGuards({ hasBellTarget: false, hasThrowTarget: false });

    opening.step(dt);
    movement.step(dt);
    parkour.step(dt);
    world.update(dt);
    water.update(dt);
    cranes.update(dt);

    sound.setMood({ flowSpeed: 0.9, duelHeat: 0, boss: false, dawn: false });
    sound.setBed('rain_bed', Math.max(0, 1 - look.weather));
    ui.setPrompt(computeContextualHint());
    ui.setEmber(hero.hp);
    return;
  }

  if (mode === 'play' || mode === 'boss') {
    if (input.take('reset')) {
      respawnAtCurrentSanctuary();
      return;
    }

    syncSanctuaryProgression();
    if (mode === 'arrival') return;

    // Check contextual Bell prompt BEFORE combat/parkour consume E!
    activeBellPrompt = bells.getNearbyReadyBell(hero.pos);
    const hasThrow = !activeBellPrompt && combatSys.canThrow();
    parkour.setActionGuards({
      hasBellTarget: Boolean(activeBellPrompt),
      hasThrowTarget: hasThrow,
    });

    if (activeBellPrompt && input.take('action', 220)) {
      const targetBell = activeBellPrompt.id;
      activeBellPrompt = null;
      bells.trigger(targetBell);
      return;
    }

    const locked = combatSys.isCombatLocked();
    movement.setCombatLocked(locked);
    parkour.setCombatLocked(locked);

    movement.step(dt);
    parkour.step(dt);
    combatSys.step(dt);
    world.update(dt);
    water.update(dt);
    cranes.update(dt);

    // Trigger hanging temple brass chimes when Kavi dashes past an archway.
    const horizSpeed = movement.horizSpeed || Math.hypot(hero.vel.x, hero.vel.z);
    const chimeIdx = world.checkChimes?.(hero.pos, horizSpeed);
    if (typeof chimeIdx === 'number' && chimeIdx >= 0) {
      sound.play('wind_chime', { bell: chimeIdx, gain: 0.14 });
    }

    // Silent >12s post-bell exit-arch nudge outside combat.
    stepPostBellNudge(dt, horizSpeed);

    // Zero-HUD diegetic feedback + one-at-a-time teach-through-play hint coach.
    ui.setPrompt(computeContextualHint());
    ui.setEmber(hero.hp);

    // Adaptive bar-synced music mood & rain bed driven by 1 - uWeather.
    const isBossFight = warden.isActive() && warden.isAlive();
    const speedNorm = clamp(horizSpeed / 14.0, 0, 1);
    sound.setMood({
      duelHeat: combatSys.getDuelHeat(),
      flowSpeed: parkour.isGliding || parkour.isWallRunning ? 1.0 : speedNorm,
      boss: isBossFight,
      dawn: false,
    });
    sound.setBed('rain_bed', Math.max(0, 1 - look.weather));

    persistSafeState({ force: false, throttleMs: 2000 });
    return;
  }

  // Cinematic modes ('bell', 'arrival', 'climax', 'done'): keep world & water gently alive.
  world.update(dt);
  water.update(dt);
  cranes.update(dt);
  ui.setPrompt('');
  ui.setEmber(100);
}

function draw(dt, alpha, meta) {
  if (veilTimer > 0) {
    veilTimer = Math.max(0, veilTimer - dt);
    if (veilTimer <= 0) ui.setVeil(false);
  }

  // Drive cinematic story clocks in draw(dt) so hitstop freezes (0.08s / 0.18s) never stall
  // rituals while remaining exact real-time seconds on 30Hz/60Hz/120Hz GPUs.
  if (!userPaused) {
    const rawGap = loopRef ? loopRef.now.lastGap : dt;
    const safeGap = Number.isFinite(rawGap) ? rawGap : dt;
    const cap = finale.active && finale.elapsed >= 3.4 ? 1.0 : 0.42;
    const storyDt = Math.min(Math.max(dt, safeGap), cap);
    opening.updateIntro(storyDt);
    bells.update(storyDt);
    finale.update(storyDt);
  }

  // Keep hanging bells solid during bell/climax rituals and camera-clear during live play/boss.
  look.setBellAside?.(mode !== 'bell' && mode !== 'climax');
  look.setRenderScale?.(loopRef?.now?.sharp ?? 1);

  if (qaPoseActor) {
    hero.draw(0, 1, { frozen: true, speed: 0 });
    combatSys.draw(0, 1);
  } else {
    hero.draw(dt, alpha, meta);
    combatSys.draw(dt, alpha);
  }

  // Follow camera + cinematic shot updates.
  eye.follow(hero.renderPos, hero.vel, dt);

  // Sync shared uniforms AFTER eye.follow(...) so uEye never lags cam.position!
  look.update(dt, hero.renderPos, hero.vel);
  weather.update();

  // Render 9-slice shadow map + every-frame planar water mirror + gouache/woodblock finish pass.
  look.render(water);
}

const loop = makeLoop({
  gl,
  step,
  draw,
  size(w, h, dpr) {
    cam.aspect = w / Math.max(1, h);
    cam.updateProjectionMatrix();
    look.resize(w, h, dpr);
    water.resize(w, h, dpr);
  },
  seconds: 1 / 60,
});
loopRef = loop;

// ============================================================================
// window.ambar Live Telemetry Getter (NEVER Object.assign!) & QA Interface
// ============================================================================

window.ambar = {
  get now() {
    const enemyList = enemies.getTelemetry();
    const bossData = warden.getTelemetry();
    if (bossData) {
      enemyList.push({
        id: 'storm_warden',
        kind: 'storm_warden',
        x: bossData.x,
        y: bossData.y,
        z: bossData.z,
        hp: bossData.hp,
        posture: bossData.posture,
        state: bossData.state,
        telegraphHeat: bossData.telegraphHeat,
        alive: warden.isAlive(),
      });
    }

    const tutSig = combatSys.getTutorialSignals?.() || {
      blockedStrikeCount: 0,
      deflectCount: combatSys.counters.deflects,
      throwCount: combatSys.counters.throws,
      strikeCount: combatSys.counters.strikes,
      enemyTelegraphing: false,
      canThrow: combatSys.canThrow(),
    };

    return {
      ready,
      started,
      mode,
      sanctuary: currentSanctuary,
      bells: bells.rungList,
      weather: Number(look.weather.toFixed(3)),
      snap: Number(look.snap.toFixed(3)),
      stillness: stillnessMode,
      cleared: isGameCleared(),
      endingLine: currentEndingLine,
      hint: currentPromptText,
      isTouch: Boolean(input.isTouch),
      input: {
        isTouch: Boolean(input.isTouch),
      },
      tutorial: {
        ...tutDone,
        canThrow: Boolean(tutSig.canThrow),
        blockedStrikeCount: tutSig.blockedStrikeCount,
        deflectCount: tutSig.deflectCount,
        throwCount: tutSig.throwCount,
        strikeCount: tutSig.strikeCount,
        enemyTelegraphing: Boolean(tutSig.enemyTelegraphing),
      },
      hero: {
        x: Number(hero.pos.x.toFixed(3)),
        y: Number(hero.pos.y.toFixed(3)),
        z: Number(hero.pos.z.toFixed(3)),
        vx: Number(hero.vel.x.toFixed(3)),
        vy: Number(hero.vel.y.toFixed(3)),
        vz: Number(hero.vel.z.toFixed(3)),
        yaw: Number(hero.yaw.toFixed(3)),
        grounded: Boolean(hero.grounded),
        state: hero.state,
        clip: hero.clip,
        hp: combatSys.hp,
        maxHp: hero.maxHp,
        posture: combatSys.posture,
        combo: combatSys.combo,
        deflectWindow: Number(combatSys.deflectWindow.toFixed(3)),
        airborneSec: Number((hero.airborneSec || 0).toFixed(3)),
      },
      enemies: enemyList,
      boss: bossData,
      camera: eye.now,
      loop: loop.now,
      sound: sound.now,
      counters: getLiveCounters(),
    };
  },

  qa: {
    start(opts = {}) {
      dismissTitleAndStart({
        resume: Boolean(opts.resume),
        stillness: Boolean(opts.stillness),
        playIntro: Boolean(opts.intro),
      });
    },

    startIntro() {
      dismissTitleAndStart({ resume: false, stillness: false, playIntro: true });
    },

    place(x, y, z, yaw = 0) {
      const ground = world.sampleGround(x, y + 1.5, z);
      const placedY = Number.isFinite(y) ? y : ground?.y ?? 0;
      hero.place(x, placedY, z, yaw);
      hero.grounded = true;
      hero.groundY = ground && Number.isFinite(ground.y) ? Math.min(placedY, ground.y) : placedY;
      hero.vel.set(0, 0, 0);
      movement.markSafe?.([x, placedY, z], yaw);
      eye.yaw = yaw;
      eye.cut();
      look.update(0, hero.renderPos, hero.vel);
    },

    gotoSanctuary(id, opts = {}) {
      if (!started) {
        started = true;
        ui.setTitleVisible(false);
        input.on = true;
        input.setTouchVisible(true);
      }
      enterSanctuaryState(id, opts);
      look.update(0, hero.renderPos, hero.vel);
    },

    spawnEnemy(kind, x, y, z) {
      if (kind === 'storm_warden') {
        mode = 'boss';
        return warden.spawn(x, y, z);
      }
      return enemies.spawn(kind, x, y, z);
    },

    clearEnemies() {
      enemies.clear();
      warden.reset();
      warn.clear();
      if (mode === 'boss') mode = 'play';
    },

    setWeather(u) {
      setWeatherImmediate(u);
    },

    triggerSnap(sec = 0.14) {
      look.triggerSnap(sec, [0.5, 0.5], { force: true });
    },

    setShot(pos, target, fov = 56) {
      toVec3(pos, _shotPos);
      toVec3(target, _shotTarget);
      eye.setShot(_shotPos, _shotTarget, fov, { snap: true });
      eye.follow(hero.renderPos, hero.vel, 0);
      look.update(0, hero.renderPos, hero.vel);
    },

    clearShot() {
      eye.clearShot({ snap: true });
      eye.follow(hero.renderPos, hero.vel, 0);
      look.update(0, hero.renderPos, hero.vel);
    },

    triggerBell(bellId) {
      if (!started) {
        started = true;
        ui.setTitleVisible(false);
      }
      const spec =
        typeof bellId === 'number'
          ? BELL_SPECS[bellId]
          : BELL_SPECS.find((s) => s.id === bellId || s.sanctuary === bellId);
      if (!spec) return false;
      if (spec.index === 4) {
        window.ambar.qa.startFinale();
        return true;
      }
      bells.unlock(spec.id);
      return bells.trigger(spec.id);
    },

    triggerWardenArrival() {
      if (!started) {
        started = true;
        ui.setTitleVisible(false);
      }
      enterSanctuaryState('sanctuary-5', {
        bells: ['bell-1', 'bell-2', 'bell-3', 'bell-4'],
        weather: 0.88,
        peaceful: true,
        skipArrival: false,
      });
      mode = 'arrival';
      return finale.startArrival();
    },

    // Honest startFinale: preserves ONLY actually rung bells (never fabricates bell-1..4!).
    startFinale() {
      if (!started) {
        started = true;
        ui.setTitleVisible(false);
      }
      const actualBells = bells.rungList.slice();
      const actualWeather = actualBells.length >= 4 ? Math.max(look.weather, 0.88) : look.weather;
      enterSanctuaryState('sanctuary-5', {
        bells: actualBells,
        weather: actualWeather,
        yielded: true,
      });
      bells.syncState(actualBells, []);
      syncGatesAndShelters();
      finale.start();
    },

    pose(actor, clip = 'idle', time = 0.25, opts = {}) {
      if (!actor) {
        qaPoseActor = null;
        userPaused = false;
        for (const m of hero.getMeshes()) m.visible = true;
        if (heroSash.mesh) heroSash.mesh.visible = true;
        return { ok: true, paused: false };
      }

      if (!started) {
        started = true;
        ui.setTitleVisible(false);
      }
      ui.setEndingVisible(false);
      ui.setCinema(false);
      ui.setCaption('');
      ui.setPrompt('');
      input.on = false;
      input.setTouchVisible(false);

      qaPoseActor = actor;
      userPaused = true;
      mode = 'play';

      const px = Array.isArray(opts.pos) ? opts.pos[0] : Number.isFinite(opts.x) ? opts.x : 0;
      const py = Array.isArray(opts.pos) ? opts.pos[1] : Number.isFinite(opts.y) ? opts.y : 56.0;
      const pz = Array.isArray(opts.pos) ? opts.pos[2] : Number.isFinite(opts.z) ? opts.z : -424.0;
      const pyaw = Number.isFinite(opts.yaw) ? opts.yaw : 0;
      const t = Number.isFinite(time) ? time : 0.25;

      if (actor === 'hero') {
        enemies.clear();
        warden.reset();
        for (const m of hero.getMeshes()) m.visible = true;
        if (heroSash.mesh) heroSash.mesh.visible = true;

        hero.place(px, py, pz, pyaw);
        hero.pos.set(px, py, pz);
        hero.prevPos.set(px, py, pz);
        hero.vel.set(0, 0, 0);
        hero.yaw = pyaw;
        hero.grounded = true;
        hero.groundY = py;
        hero.setCloseUp?.(true);

        // Flush crossfade cleanly before pinning exact clip timestamp.
        const flushClip = clip === 'idle' ? 'walk' : 'idle';
        hero.setClip?.(flushClip, { snap: true });
        hero.setClip?.(clip, { snap: true, time: t, loop: false });
        hero.draw(0.001, 1, { frozen: false, speed: 1 });
        heroSash.reset?.();
        look.update(0, hero.renderPos, hero.vel);
        return { ok: true, actor: 'hero', clip, time: t };
      }

      if (actor === 'warden') {
        enemies.clear();
        // Hide Kavi cleanly off-frame so only the Iron-Ringer occupies the summit mirror court.
        hero.place(0, -900, 0, 0);
        hero.vel.set(0, 0, 0);
        for (const m of hero.getMeshes()) m.visible = false;
        if (heroSash.mesh) heroSash.mesh.visible = false;

        if (!warden.isActive()) {
          warden.spawn(px, py, pz);
        }
        const maskBreak = Number.isFinite(opts.maskBreak) ? opts.maskBreak : 0;
        if (typeof warden.setPoseForQa === 'function') {
          warden.setPoseForQa(clip, t, { pos: [px, py, pz], yaw: pyaw, maskBreak });
        } else if (warden.boss) {
          const b = warden.boss;
          b.active = true;
          b.pos.set(px, py, pz);
          b.prevPos.set(px, py, pz);
          b.vel.set(0, 0, 0);
          b.floorY = py;
          b.facing.set(-Math.sin(pyaw), 0, -Math.cos(pyaw)).normalize();
          b.maskCrack = maskBreak;
          b.targetMaskCrack = maskBreak;
          b.visual?.setBreak?.(maskBreak);
          b.visual?.setTelegraph?.(0, false);
          b.visual?.setHitFlash?.(0);
          b.visual?.show?.(true);
          b.visual?.snap?.(clip, t);
          b.visual?.update?.(0.001, b.pos, b.prevPos, 1, b.facing, b.floorY);
        }
        const focus = warden.boss?.pos || hero.renderPos;
        look.update(0, focus, hero.vel);
        return { ok: true, actor: 'warden', clip, time: t, maskBreak };
      }

      return { ok: false };
    },

    setStillnessMode(enabled) {
      applyStillnessMode(enabled);
    },

    selectEndingLine,

    save() {
      return keep.saveSafe(buildSaveSnapshot(), { force: true });
    },

    clearSave() {
      keep.clear();
    },

    reset(opts = {}) {
      fullReplayReset({ clearSave: true, stillness: Boolean(opts.stillness) });
    },
  },
};

// ============================================================================
// Boot Sequence: Load Assets -> Unseen Shader Warm-Up -> Enable Live Title C
// ============================================================================

async function boot() {
  ui.syncSoundLabels(true);
  ui.syncReducedMotion(reducedMotion);
  configureTitleButtons(savedRun);

  // Lock all gates & shelter states to initial storm state on boot.
  syncGatesAndShelters();

  // Stage Title C (Kneeling Diya Threshold) on the foreground stone ledge.
  setWeatherImmediate(0.0);
  opening.placeOnTitleThreshold();
  opening.updateTitleCamera(0.016, reducedMotion);
  eye.follow(hero.renderPos, hero.vel, 0.016);
  look.update(0.016, hero.renderPos, hero.vel);

  // Wait for packed hero/enemy/warden GLB rigs so unseen warm-up compiles real skinned shaders.
  await Promise.allSettled([hero.ready, enemies.ready, warden.ready]);

  // Re-apply Title C kneeling pose once real GLB mixer is loaded.
  opening.placeOnTitleThreshold();

  // Register hero meshes as shadow casters and run unseen shader + mirror + uSnap warm-up!
  const warmMeshes = [
    ...hero.getMeshes(),
    heroSash.mesh,
    cranes.mesh,
    ...enemies.getWarmMeshes(),
    ...warden.getWarmMeshes(),
  ];
  for (const m of hero.getMeshes()) {
    if (m.castShadow) look.registerShadowCaster(m);
  }

  loop.fit();
  hero.draw(0.016, 1, { frozen: false, speed: 1 });
  look.update(0.016, hero.renderPos, hero.vel);
  look.warm(gl, scene, cam, warmMeshes, water);

  // Start continuous live render loop behind Title C.
  await loop.start();

  ready = true;
  configureTitleButtons(keep.get());
}

boot().catch((err) => {
  console.error('AMBAR boot failed:', err);
});
