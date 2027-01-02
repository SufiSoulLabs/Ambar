// AMBAR — The Storm-Warden (1.0x Exact Hero Height, 3-Phase Adaptive Final Boss).
// Implements DESIGN_BIBLE.md Section 5:
//   Phase 1 (Mirror Stance, 180/140, uBreak 0.0): 2-hit chain, parry-riposte, adapts at 3 repeats.
//   Phase 2 (Monsoon Gust, 200/160, uBreak 0.5): 28 m/s Wind-Dash (deflect skids into monolith
//     for +80 posture), 3-hit 0.38s Monsoon Flurry, adapts at 2 repeats with 0.65s stumble opening.
//   Phase 3 (Breaking Sky, 220/180, uBreak 1.0): mask shatters revealing calm face, Pillar-Shatter
//     Slam (1.05s leap, 4.2m ground rim shattering monoliths within 5m, 1.40s kneel-recovery),
//     Wind-Dash feint into aerial Gale-Dive; 0 HP triggers 0.25x slow-mo yield by Fifth Bell.

import * as THREE from 'three';
import {
  clamp,
  ease,
  damp,
  computePostureRecoveryRate,
  loadSharedFighterRig,
  loadOptionalTexture,
  createFighterVisual,
  FAIRNESS,
} from './enemies.js';

export const SUMMIT_ARENA = {
  center: [0, 56.0, -424],
  radius: 18.0,
  spawnPos: [0, 56.0, -432],
  yieldPos: [2.8, 56.0, -438.5],
  bellPos: [0, 56.5, -441],
  monolithRingRadius: 14.5,
  monolithCount: 8,
};

export const WARDEN_PHASES = [
  {
    phase: 1,
    name: 'Mirror Stance',
    maxHp: 180,
    maxPosture: 140,
    maskBreak: 0.0,
    restSec: 1.8,
    adaptLimit: 3,
    moveSpeed: 8.6,
    firstTelegraph: 0.9,
    followupTelegraph: 0.42,
    riposteTelegraph: 0.85,
    lockSec: 0.28,
    stumbleOpenSec: 0.55,
  },
  {
    phase: 2,
    name: 'Monsoon Gust',
    maxHp: 200,
    maxPosture: 160,
    maskBreak: 0.5,
    restSec: 1.45,
    adaptLimit: 2,
    moveSpeed: 9.4,
    firstTelegraph: 0.86,
    followupTelegraph: 0.38, // 3-Hit Monsoon Flurry cadence: clang-clang-CLANG!
    riposteTelegraph: 0.82,
    windDashTelegraph: 0.9,
    windDashSpeed: 28.0,
    windDashSkidPosture: 80,
    lockSec: 0.28,
    stumbleOpenSec: 0.65,
  },
  {
    phase: 3,
    name: 'Breaking Sky',
    maxHp: 220,
    maxPosture: 180,
    maskBreak: 1.0,
    restSec: 1.2,
    adaptLimit: 2,
    moveSpeed: 10.0,
    firstTelegraph: 0.82,
    followupTelegraph: 0.36,
    riposteTelegraph: 0.78,
    windDashTelegraph: 0.86,
    windDashSpeed: 28.0,
    windDashSkidPosture: 80,
    slamLeapSec: 1.05,
    slamRadius: 4.2,
    slamMonolithRadius: 5.0,
    slamRecoverySec: 1.4,
    feintCrouchSec: 0.55,
    feintDiveSec: 0.72,
    lockSec: 0.28,
    stumbleOpenSec: 0.65,
  },
];

const WARDEN_PALETTE = {
  body: 0x1f2433,   // Charcoal cloak (VISUAL_RULES.md)
  accent: 0x529b8e, // Verdigris trim
  dark: 0x181c29,
  skin: 0x996d50,
  rim: 0x8ce0d0,    // Verdigris rim
};

// Build fallback summit monolith coordinates if world.findHazard isn't queried directly.
function getDefaultMonolithPositions() {
  const pts = [];
  for (let i = 0; i < SUMMIT_ARENA.monolithCount; i++) {
    const a = (i / SUMMIT_ARENA.monolithCount) * Math.PI * 2 + Math.PI / 8;
    pts.push(
      new THREE.Vector3(
        SUMMIT_ARENA.center[0] + Math.cos(a) * SUMMIT_ARENA.monolithRingRadius,
        SUMMIT_ARENA.center[1],
        SUMMIT_ARENA.center[2] + Math.sin(a) * SUMMIT_ARENA.monolithRingRadius,
      ),
    );
  }
  return pts;
}

export function makeWarden(scene, look, world, { onYield = null, onPhaseChange = null } = {}) {
  const faceMap = loadOptionalTexture('./warden-face.webp');
  const breakMap = loadOptionalTexture('./warden-break.webp');

  const visual = createFighterVisual(scene, look, {
    archetype: 'storm_warden',
    scale: 1.05, // Option A Bell-Foundry Marshal veteran stature (~1.05x Kavi, never a giant!)
    palette: WARDEN_PALETTE,
    isBoss: true,
    faceMap,
    breakMap,
    hasGroundRim: true,
  });

  // Async upgrade to @hero's MakeHuman rigged warden-data.js + warden-lite.js when available.
  const readyPromise = loadSharedFighterRig('./warden-data.js', './warden-lite.js').then((bundle) => {
    if (bundle) {
      visual.upgradeFromRig(bundle, { faceMap, breakMap });
      return { loaded: true, source: 'warden-data.js', clips: bundle.clips.length };
    }
    return { loaded: false, source: 'fallback', clips: 0 };
  });

  const defaultMonoliths = getDefaultMonolithPositions();

  // Pre-allocated scratch vectors (zero per-frame allocations).
  const toHero = new THREE.Vector3();
  const moveDir = new THREE.Vector3();
  const perpDir = new THREE.Vector3();
  const arenaCenter = new THREE.Vector3(...SUMMIT_ARENA.center);
  const yieldTarget = new THREE.Vector3(...SUMMIT_ARENA.yieldPos);
  const bellTarget = new THREE.Vector3(...SUMMIT_ARENA.bellPos);
  const slamFrom = new THREE.Vector3();
  const slamTo = new THREE.Vector3();
  const skidTarget = new THREE.Vector3();
  const slipDir = new THREE.Vector3();
  const tmpHazardDir = new THREE.Vector3();
  const headWorldPos = new THREE.Vector3();
  const bossStrikePayload = {
    kind: '',
    damage: 24,
    heavy: false,
    aerial: false,
    isWindDash: false,
    isAdaptedCounter: false,
    deflectPosture: 60,
  };

  let stillnessMode = false;

  // Pre-allocated 10-shard forged-bronze mask-fracture pool (POLISH_PLAYBOOK §4, zero runtime GC!).
  const MAX_MASK_SHARDS = 10;
  const maskShards = [];
  if (scene && typeof scene.add === 'function') {
    const shardGeo = new THREE.TetrahedronGeometry(0.055, 0);
    shardGeo.scale(1.35, 0.35, 1.0);
    for (let i = 0; i < MAX_MASK_SHARDS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xf2b738 : 0xb8844a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(shardGeo, mat);
      mesh.visible = false;
      mesh.castShadow = false;
      mesh.renderOrder = 15;
      scene.add(mesh);
      maskShards.push({
        mesh,
        mat,
        vel: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        t: 0,
        dur: 0.72,
        active: false,
      });
    }
  }

  function burstMaskShards(intense = false) {
    if (maskShards.length === 0) return;
    visual.getBoneWorldPos('Head', headWorldPos);
    for (let i = 0; i < maskShards.length; i++) {
      const s = maskShards[i];
      s.active = true;
      s.t = 0;
      s.dur = (intense ? 0.85 : 0.65) + (i % 3) * 0.1;
      s.mesh.visible = true;
      s.mesh.position.copy(headWorldPos);
      s.mesh.position.x += boss.facing.x * 0.12;
      s.mesh.position.z += boss.facing.z * 0.12;
      const a = (i / maskShards.length) * Math.PI * 2 + 0.25;
      const spd = (intense ? 5.2 : 3.8) + (i % 4) * 0.85;
      s.vel.set(
        boss.facing.x * 2.4 + Math.cos(a) * spd,
        2.2 + (i % 3) * 1.15,
        boss.facing.z * 2.4 + Math.sin(a) * spd,
      );
      s.spin.set(6.0 + i * 1.1, 8.5 - i * 0.6, 5.2 + i * 0.9);
      s.mesh.scale.setScalar(intense ? 1.18 : 0.95);
      s.mat.opacity = 1.0;
    }
  }

  function updateMaskShards(dt) {
    for (let i = 0; i < maskShards.length; i++) {
      const s = maskShards[i];
      if (!s.active) continue;
      s.t += dt;
      const k = clamp(s.t / s.dur, 0, 1);
      s.vel.y -= 15.0 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      s.mesh.rotation.z += s.spin.z * dt;
      s.mat.opacity = 1 - k * k;
      if (k >= 1) {
        s.active = false;
        s.mesh.visible = false;
      }
    }
  }

  const boss = {
    id: 'storm_warden',
    kind: 'storm_warden',
    isBoss: true,
    active: false,
    alive: false,
    yielded: false,

    phase: 1,
    phaseSpec: WARDEN_PHASES[0],
    maskCrack: 0.0,
    targetMaskCrack: 0.0,

    hp: WARDEN_PHASES[0].maxHp,
    maxHp: WARDEN_PHASES[0].maxHp,
    posture: 0,
    maxPosture: WARDEN_PHASES[0].maxPosture,
    postureHitAgo: 10,

    pos: new THREE.Vector3(...SUMMIT_ARENA.spawnPos),
    prevPos: new THREE.Vector3(...SUMMIT_ARENA.spawnPos),
    vel: new THREE.Vector3(),
    facing: new THREE.Vector3(0, 0, 1),
    mid: new THREE.Vector3(SUMMIT_ARENA.spawnPos[0], SUMMIT_ARENA.spawnPos[1] + 1.0, SUMMIT_ARENA.spawnPos[2]),
    floorY: SUMMIT_ARENA.center[1],

    state: 'inactive',
    stateTimer: 0,
    restTimer: 1.2,
    staggerRemain: 0,
    stumbleRemain: 0,
    phaseInvuln: 0,
    slowMoTimer: 0,

    // Attack & Telegraph state
    attack: null,
    attackIndex: 0,
    comboStep: 0,
    comboTotal: 2,
    strikeDidHit: false,
    telegraphHeat: 0,
    telegraphLocked: false,
    aimDir: new THREE.Vector3(0, 0, 1),
    movePatternCounter: 0,

    // Shadow-Of-The-Wheel Adaptation & Sekiro Neutral Guard Memory
    lastOpener: null,
    openerRepeatCount: 0,
    adaptedMove: null,
    slipCount: 0,
    neutralBlocks: 0,
    openHitsTaken: 0,

    // Throw / Skid state
    lockedByThrow: false,
    throwFlightTimer: 0,
    throwResistTimer: 0,
    throwIntendedHazard: null,
    skidTimer: 0,
    skidHazardId: null,
    snapFrameFlag: false,
    bowledSet: new Set(),

    visual,
  };

  function sampleFloorY(x, y, z) {
    if (world && typeof world.sampleGround === 'function') {
      const g = world.sampleGround(x, y, z);
      if (g && Number.isFinite(g.y)) return g.y;
    }
    return SUMMIT_ARENA.center[1];
  }

  function setState(nextState) {
    boss.state = nextState;
    boss.stateTimer = 0;
    if (nextState === 'orbit' || nextState === 'approach') {
      boss.openHitsTaken = 0;
    }
    if (nextState === 'stagger' || nextState === 'stumble' || nextState === 'kneel_open' || nextState === 'recover') {
      boss.neutralBlocks = 0;
      boss.openHitsTaken = 0;
    }
    const isTelegraphState =
      nextState === 'aim' ||
      nextState === 'wind_dash_aim' ||
      nextState === 'wind_dash' ||
      nextState === 'slam_leap' ||
      nextState === 'feint_crouch' ||
      nextState === 'feint_dive' ||
      nextState === 'riposte_aim' ||
      nextState === 'strike';
    if (!isTelegraphState) {
      boss.telegraphHeat = 0;
      boss.telegraphLocked = false;
      visual.setTelegraph(0, false);
      visual.setGroundRim(false, 0, 0, 0, 1, 0, false);
    }
    if (nextState !== 'stagger') {
      visual.setStaggerRing(false, boss.pos, boss.floorY, 0);
    }
  }

  function clampToSummitArena(pos) {
    const dx = pos.x - arenaCenter.x;
    const dz = pos.z - arenaCenter.z;
    const dist = Math.hypot(dx, dz);
    if (dist > SUMMIT_ARENA.radius - 0.8) {
      const s = (SUMMIT_ARENA.radius - 0.8) / dist;
      pos.x = arenaCenter.x + dx * s;
      pos.z = arenaCenter.z + dz * s;
    }
  }

  function spawn(x = SUMMIT_ARENA.spawnPos[0], y = SUMMIT_ARENA.spawnPos[1], z = SUMMIT_ARENA.spawnPos[2]) {
    const fy = sampleFloorY(x, y + 1.5, z);
    boss.active = true;
    boss.alive = true;
    boss.yielded = false;

    boss.phase = 1;
    boss.phaseSpec = WARDEN_PHASES[0];
    boss.maskCrack = 0.0;
    boss.targetMaskCrack = 0.0;

    boss.hp = boss.phaseSpec.maxHp;
    boss.maxHp = boss.phaseSpec.maxHp;
    boss.posture = 0;
    boss.maxPosture = boss.phaseSpec.maxPosture;
    boss.postureHitAgo = 10;

    boss.pos.set(x, Math.max(y, fy), z);
    boss.prevPos.copy(boss.pos);
    boss.vel.set(0, 0, 0);
    boss.facing.set(0, 0, 1);
    boss.mid.set(x, boss.pos.y + 1.0, z);
    boss.floorY = fy;

    boss.restTimer = 1.1;
    boss.staggerRemain = 0;
    boss.stumbleRemain = 0;
    boss.phaseInvuln = 0;
    boss.slowMoTimer = 0;
    boss.attack = null;
    boss.strikeDidHit = false;
    boss.movePatternCounter = 0;

    boss.lastOpener = null;
    boss.openerRepeatCount = 0;
    boss.adaptedMove = null;
    boss.slipCount = 0;

    boss.lockedByThrow = false;
    boss.throwFlightTimer = 0;
    boss.skidTimer = 0;
    boss.snapFrameFlag = true;

    visual.setBreak(0.0);
    visual.setFade(1.0);
    visual.setHitFlash(0.0);
    visual.setTelegraph(0.0, false);
    visual.show(true);
    visual.snap('warden_idle', 0);
    setState('orbit');
    return boss;
  }

  function reset() {
    boss.active = false;
    boss.alive = false;
    boss.yielded = false;
    boss.phase = 1;
    boss.phaseSpec = WARDEN_PHASES[0];
    boss.maskCrack = 0;
    boss.targetMaskCrack = 0;
    boss.hp = boss.phaseSpec.maxHp;
    boss.maxHp = boss.phaseSpec.maxHp;
    boss.posture = 0;
    boss.lastOpener = null;
    boss.openerRepeatCount = 0;
    boss.adaptedMove = null;
    boss.lockedByThrow = false;
    boss.state = 'inactive';
    boss.telegraphHeat = 0;
    visual.setBreak(0);
    visual.show(false);
    for (let i = 0; i < maskShards.length; i++) {
      maskShards[i].active = false;
      maskShards[i].mesh.visible = false;
    }
  }

  // -------------------------------------------------------------------------
  // Shadow-Of-The-Wheel Adaptation Engine
  // Tracks player opener ('STRIKE' | 'VAULT_KICK' | 'DASH_STRIKE').
  // Phase 1 triggers after 3 repeats (2 in Stillness Path!); Phase 2 & 3 after 2 repeats.
  // Switching verbs resets memory immediately!
  // -------------------------------------------------------------------------
  function checkAdaptation(openerVerb, heroPos, sound) {
    if (!boss.alive || !openerVerb) return false;
    // Only adapt from neutral stance — NEVER interrupt Warden's own slip, riposte, or committed attacks!
    if (boss.state !== 'orbit' && boss.state !== 'approach') {
      return false;
    }

    if (openerVerb === boss.lastOpener) {
      boss.openerRepeatCount++;
    } else {
      boss.lastOpener = openerVerb;
      boss.openerRepeatCount = 1;
      boss.adaptedMove = null;
    }

    const limit = stillnessMode ? Math.min(2, boss.phaseSpec.adaptLimit) : boss.phaseSpec.adaptLimit;
    if (boss.openerRepeatCount >= limit) {
      boss.adaptedMove = openerVerb;
      boss.slipCount++;

      // Telegraphed 0.35s sidestep slip + counter-palm (or parry-riposte in Phase 1).
      toHero.subVectors(heroPos, boss.pos).setY(0);
      if (toHero.lengthSq() > 0.01) toHero.normalize();
      else toHero.set(0, 0, 1);

      const useParry = boss.phase === 1 && boss.slipCount % 2 === 1;
      boss.facing.copy(toHero);

      if (useParry) {
        boss.vel.set(0, 0, 0);
        visual.snap('blockG', 0.125);
        sound?.play?.('deflect_clang', { bell: 4, gain: 0.78 });
      } else {
        const sideSign = boss.slipCount % 2 === 0 ? 1 : -1;
        slipDir.set(-toHero.z * sideSign, 0, toHero.x * sideSign);
        boss.vel.copy(slipDir).multiplyScalar(15.5);
        visual.snap('warden_warn', 0);
        sound?.play?.('vault_whoosh', { gain: 0.85 });
      }

      boss.snapFrameFlag = true;
      setState('slip');
      return true;
    }
    return false;
  }

  // Called when player deflects or cleanly evades the Warden's adapted counter-palm!
  function onCounterPlaySucceeded(wasDeflected, sound) {
    if (!boss.alive) return;
    if (boss.phase >= 2) {
      boss.stumbleRemain = boss.phaseSpec.stumbleOpenSec; // 0.65s unmistakable off-balance stumble!
      boss.vel.multiplyScalar(0.25);
      visual.snap('warden_stagger', 0);
      setState('stumble');
      if (wasDeflected) {
        sound?.play?.('posture_break', { gain: 0.7 });
      }
    }
  }

  // Called when player Perfect-Deflects Phase 2/3 Wind-Dash Lunge!
  // Skids Storm-Warden into the nearest intact summit monolith for +80 Posture!
  function onWindDashDeflected(ctx) {
    if (!boss.alive) return { skidded: false, postureAdded: 0 };

    // Find nearest monolith along or near the dash skid vector.
    let targetHazard = null;
    if (world && typeof world.findHazard === 'function') {
      tmpHazardDir.copy(boss.aimDir).setY(0);
      if (tmpHazardDir.lengthSq() < 0.01) tmpHazardDir.set(0, 0, 1);
      tmpHazardDir.normalize();
      targetHazard = world.findHazard(boss.pos, tmpHazardDir, 16.0);
    }

    if (targetHazard && targetHazard.pos) {
      skidTarget.copy(targetHazard.pos);
      boss.skidHazardId = targetHazard.id;
    } else {
      // Nearest default monolith on the 14.5m summit ring.
      let best = defaultMonoliths[0];
      let bestDist = Infinity;
      for (let i = 0; i < defaultMonoliths.length; i++) {
        const d = boss.pos.distanceToSquared(defaultMonoliths[i]);
        if (d < bestDist) {
          bestDist = d;
          best = defaultMonoliths[i];
        }
      }
      skidTarget.copy(best);
      boss.skidHazardId = null;
    }

    boss.skidTimer = 0.34;
    boss.vel.subVectors(skidTarget, boss.pos).setY(0);
    const dist = Math.min(8.5, boss.vel.length());
    if (dist > 0.2) {
      boss.vel.normalize().multiplyScalar(dist / 0.32);
    }
    visual.snap('whip', 0);
    boss.snapFrameFlag = true;
    setState('skid');

    const bonusPosture = boss.phaseSpec.windDashSkidPosture || 80;
    const hitRes = applyHit({
      hpDamage: 0,
      postureDamage: bonusPosture,
      isDeflect: true,
      sound: ctx?.sound,
      loop: ctx?.loop,
      look: ctx?.look,
      eye: ctx?.eye,
    });
    return { skidded: true, postureAdded: bonusPosture, ...hitRes };
  }

  function advancePhase(ctx) {
    if (boss.phase < 3) {
      boss.phase++;
      boss.phaseSpec = WARDEN_PHASES[boss.phase - 1];
      boss.hp = boss.phaseSpec.maxHp;
      boss.maxHp = boss.phaseSpec.maxHp;
      boss.posture = 0;
      boss.maxPosture = boss.phaseSpec.maxPosture;
      boss.targetMaskCrack = boss.phaseSpec.maskBreak;
      boss.maskCrack = boss.phaseSpec.maskBreak; // immediate visual crack step (0.5 / 1.0)
      visual.setBreak(boss.maskCrack);

      boss.phaseInvuln = 2.0;
      boss.throwResistTimer = 0;
      boss.lastOpener = null;
      boss.openerRepeatCount = 0;
      boss.adaptedMove = null;
      boss.vel.set(0, 0, 0);
      visual.snap('warden_warn', 0);
      boss.snapFrameFlag = true;
      setState('phase_shift');

      // Phase 2 (uBreak=0.5) & Phase 3 (uBreak=1.0) Mask-Fracture Micro-Beat (POLISH_PLAYBOOK §4)!
      burstMaskShards(boss.phase >= 3);
      ctx?.sound?.play?.('mask_shatter', { gain: 1.0 });
      ctx?.sound?.play?.('boss_phase', { gain: 0.92 });
      ctx?.loop?.freeze?.(0.10);
      ctx?.look?.triggerSnap?.(0.14);
      ctx?.eye?.shake?.(0.55);
      ctx?.eye?.pulseFov?.(-3.0, 0.22, 0.42);
      onPhaseChange?.(boss.phase, boss.phaseSpec);
      return { phased: true, yielded: false };
    }

    // Phase 3 reached 0 HP -> Yield calmly beside the Fifth Bell!
    boss.hp = 0;
    boss.alive = false;
    boss.yielded = true;
    boss.lockedByThrow = false;
    boss.vel.set(0, 0, 0);
    boss.slowMoTimer = 0.9;
    boss.maskCrack = 1.0;
    boss.targetMaskCrack = 1.0;
    visual.setBreak(1.0);
    visual.snap('kneel_dawn', 0);
    boss.snapFrameFlag = true;
    setState('yield');

    ctx?.loop?.freeze?.(0.14);
    ctx?.loop?.slow?.(0.25);
    ctx?.look?.triggerSnap?.(0.18);
    ctx?.sound?.play?.('boss_phase', { gain: 0.9 });
    ctx?.eye?.shake?.(0.45);
    onYield?.(boss);
    return { phased: false, yielded: true };
  }

  function applyHit({
    hpDamage = 0,
    postureDamage = 0,
    reactionClip = 'hit',
    knockbackDir = null,
    knockbackSpeed = 0,
    isExecution = false,
    isDeflect = false,
    isCounter = false,
    isFlyingKick = false,
    isMonolithThrow = false,
    sound = null,
    loop = null,
    look: lookArg = null,
    eye = null,
  } = {}) {
    if (!boss.alive || boss.phaseInvuln > 0) {
      return { hit: false, blocked: false, postureBroken: false, phased: false, yielded: false };
    }

    const isNeutralGuard = boss.state === 'orbit' || boss.state === 'approach';
    const isCommittedAttack =
      boss.state === 'aim' ||
      boss.state === 'riposte_aim' ||
      boss.state === 'wind_dash_aim' ||
      boss.state === 'wind_dash' ||
      boss.state === 'slam_leap' ||
      boss.state === 'feint_crouch' ||
      boss.state === 'feint_dive' ||
      boss.state === 'strike' ||
      boss.state === 'slip';

    // 0. Sidestep slip cleanly evades incoming melee strikes!
    if (boss.state === 'slip' && !isDeflect && !isMonolithThrow && hpDamage < 300) {
      return { hit: false, blocked: true, postureBroken: false, phased: false, yielded: false };
    }

    // 1. Sekiro Neutral Forearm Guard: blocks raw neutral mashing & fires Parry-Riposte after 2 blocks!
    if (
      isNeutralGuard &&
      !isDeflect &&
      !isCounter &&
      !isMonolithThrow &&
      !isFlyingKick &&
      hpDamage < 300
    ) {
      boss.neutralBlocks++;
      boss.posture = Math.min(boss.maxPosture - 1, boss.posture + 10);
      boss.postureHitAgo = 0;
      visual.snap('blockG', 0.125);
      visual.setHitFlash(0.45);
      boss.snapFrameFlag = true;
      sound?.play?.('deflect_clang', { bell: 4, gain: 0.7 });

      if (boss.neutralBlocks >= 2) {
        boss.neutralBlocks = 0;
        boss.attack = {
          kind: 'parry_riposte',
          damage: 26 + (boss.phase - 1) * 4,
          heavy: true,
          isAdaptedCounter: false,
          clip: 'crossG',
          deflectPosture: 75,
        };
        boss.comboStep = 0;
        boss.comboTotal = 1;
        boss.strikeDidHit = false;
        boss.aimDir.copy(boss.facing);
        sound?.play?.('enemy_warn', { gain: 0.85 });
        setState('riposte_aim');
      }
      return { hit: false, blocked: true, postureBroken: false, phased: false, yielded: false };
    }

    // 2. Compute clean damage & posture (Boss martial composure mitigates raw chip;
    //    Monolith Throws deal full 110 HP & Stagger Executions deliver decisive 2.0x finishers!).
    const wasStaggered = boss.state === 'stagger';
    const isTestOverride = hpDamage >= 300;
    const bossArmorScale = isTestOverride || isMonolithThrow ? 1.0 : wasStaggered ? 0.58 : 0.25;
    const mult = isExecution && (wasStaggered || boss.state === 'kneel_open') ? 2.0 : 1.0;
    const poiseScale =
      isCommittedAttack && !isDeflect && !isCounter && !isMonolithThrow && !isTestOverride ? 0.18 : 1.0;
    const flyingNeutralScale = isNeutralGuard && isFlyingKick ? 0.65 : 1.0;
    const postureScale = isDeflect || isMonolithThrow ? 1.0 : isCounter ? 0.34 : 0.40;

    const finalHp = isMonolithThrow ? 110 : hpDamage * mult * bossArmorScale * poiseScale * flyingNeutralScale;
    const finalPosture = isMonolithThrow ? 95 : postureDamage * poiseScale * postureScale;

    boss.hp = Math.max(0, boss.hp - finalHp);
    boss.posture = Math.min(boss.maxPosture, boss.posture + finalPosture);
    boss.postureHitAgo = 0;
    visual.setHitFlash(1.0);
    boss.snapFrameFlag = true;

    // 3. Check Phase transition / Phase 3 Yield at 0 HP.
    if (boss.hp <= 0) {
      const phaseResult = advancePhase({ sound, loop, look: lookArg || look, eye });
      return { hit: true, blocked: false, postureBroken: false, ...phaseResult };
    }

    // 4. Monolith Throw payoff: 110 HP already applied; consumes stagger cleanly, rebounds inward
    //    toward arena center, and grants 14s iron-stance throw resistance (no infinite throw-loop!).
    if (isMonolithThrow) {
      boss.posture = 0;
      boss.throwResistTimer = 14.0;
      boss.restTimer = boss.phaseSpec.restSec * 1.90;
      visual.snap('whip', 0);
      moveDir.subVectors(arenaCenter, boss.pos).setY(0);
      if (moveDir.lengthSq() > 0.04) {
        boss.vel.copy(moveDir.normalize()).multiplyScalar(11.0);
      }
      setState('orbit');
      return { hit: true, blocked: false, postureBroken: false, phased: false, yielded: false };
    }

    // 5. Posture break -> 2.60s stagger open to 2-person Monolith Throw or 2.0x Execution blow!
    const postureBroken = boss.posture >= boss.maxPosture && !wasStaggered;
    if (postureBroken) {
      boss.posture = boss.maxPosture;
      boss.staggerRemain = FAIRNESS.staggerDurationSec;
      boss.vel.set(0, 0, 0);
      visual.snap('warden_stagger', 0);
      setState('stagger');
      sound?.play?.('posture_break', { gain: 0.95 });
      return { hit: true, blocked: false, postureBroken: true, phased: false, yielded: false };
    }

    // 6. Decisive Execution consumes stagger cleanly & disengages into duel spacing!
    if (wasStaggered && !isDeflect) {
      boss.posture = 0;
      boss.restTimer = boss.phaseSpec.restSec * 1.90;
      visual.snap('whip', 0);
      if (knockbackDir && knockbackSpeed > 0) {
        boss.vel.copy(knockbackDir).setY(0).normalize().multiplyScalar(12.5);
      }
      setState('orbit');
      return { hit: true, blocked: false, postureBroken: false, phased: false, yielded: false };
    }

    // 7. Bounded punish windows (Counter Strike or 2 clean punish hits -> martial backstep disengage!).
    if (!isDeflect && !isCommittedAttack && boss.state !== 'skid') {
      boss.openHitsTaken += isCounter ? 2 : 1;
      if (boss.openHitsTaken >= 2) {
        boss.openHitsTaken = 0;
        boss.restTimer = Math.max(boss.restTimer, boss.phaseSpec.restSec * 1.25);
        visual.snap('blockG', 0.125);
        // Clean martial backstep away into 6.2m circling breath!
        if (knockbackDir) {
          boss.vel.copy(knockbackDir).setY(0).normalize().multiplyScalar(12.0);
        }
        setState('orbit');
      } else {
        visual.snap(reactionClip || 'hit', 0);
        if (boss.state !== 'kneel_open') {
          setState('reel');
        }
        if (knockbackDir && knockbackSpeed > 0) {
          boss.vel.copy(knockbackDir).setY(0).normalize().multiplyScalar(knockbackSpeed * 0.45);
        }
      }
    }

    return { hit: true, blocked: false, postureBroken: false, phased: false, yielded: false };
  }

  function enterGrab() {
    boss.lockedByThrow = true;
    boss.vel.set(0, 0, 0);
    visual.snap('swung', 0);
    boss.snapFrameFlag = true;
    setState('grabbed');
  }

  function enterThrownFlight(vx, vy, vz, intendedHazard = null) {
    boss.lockedByThrow = false;
    boss.vel.set(vx, vy, vz);
    boss.throwFlightTimer = 1.4;
    boss.throwIntendedHazard = intendedHazard;
    visual.snap('thrown', 0);
    boss.snapFrameFlag = true;
    setState('thrown');
  }

  function chooseNextAttack(flatDist) {
    const idx = boss.movePatternCounter++;
    if (boss.phase === 1) {
      // Disciplined 2-hit martial chain (DESIGN_BIBLE Sec 4.4: 20 light / 24 follow-up).
      return {
        kind: 'chain_2',
        hits: 2,
        damages: [20, 24],
        clips: ['crossG', 'hookG'],
        deflectPostures: [18, 22],
        heavy: false,
      };
    }
    if (boss.phase === 2) {
      if (flatDist > 7.2 || idx % 3 === 1) {
        return { kind: 'wind_dash', damage: 32, heavy: true, isWindDash: true, deflectPosture: 80 };
      }
      // 3-Hit Monsoon Flurry (clang-clang-CLANG! -> 62 posture for deflecting all 3!).
      return {
        kind: 'monsoon_flurry',
        hits: 3,
        damages: [18, 20, 26],
        clips: ['crossG', 'hookG', 'roundG'],
        deflectPostures: [16, 20, 26],
        heavy: false,
      };
    }
    // Phase 3: Pillar-Shatter Slam (38 HP heavy) + Wind-Dash Feint Gale-Dive + 3-Hit Flurry!
    const mod = idx % 3;
    if (mod === 0) {
      return { kind: 'pillar_slam', damage: 38, heavy: true, deflectPosture: 0 };
    }
    if (mod === 1) {
      return { kind: 'dash_feint_dive', damage: 32, heavy: true, aerial: true, deflectPosture: 90 };
    }
    return {
      kind: 'monsoon_flurry',
      hits: 3,
      damages: [20, 22, 28],
      clips: ['crossG', 'hookG', 'sideG'],
      deflectPostures: [16, 20, 28],
      heavy: false,
    };
  }

  function shatterNearbyMonoliths(centerPos, radius, sound, eye) {
    let shattered = 0;
    if (world && typeof world.findHazard === 'function' && typeof world.breakHazard === 'function') {
      // Probe 8 compass directions around slam impact to shatter any summit monoliths within 5.0m.
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        tmpHazardDir.set(Math.cos(a), 0, Math.sin(a));
        const h = world.findHazard(centerPos, tmpHazardDir, radius);
        if (h && !h.broken && h.kind === 'pillar' && h.pos.distanceTo(centerPos) <= radius) {
          world.breakHazard(h.id, tmpHazardDir, { forceShatter: true });
          shattered++;
        }
      }
    }
    if (shattered > 0) {
      sound?.play?.('pillar_slam', { gain: 1.0 });
      eye?.shake?.(0.65);
    }
    return shattered;
  }

  function step(dt, ctx) {
    if (!boss.active) return;

    // Release 0.25x slow-mo cleanly after 0.9s real/scaled window on Phase 3 yield.
    if (boss.slowMoTimer > 0) {
      boss.slowMoTimer -= dt / 0.25; // counts real time even while slow-mo active
      if (boss.slowMoTimer <= 0) {
        boss.slowMoTimer = 0;
        ctx.loop?.slow?.(1.0);
      }
    }

    boss.prevPos.copy(boss.pos);
    boss.stateTimer += dt;
    boss.restTimer = Math.max(0, boss.restTimer - dt);
    boss.phaseInvuln = Math.max(0, boss.phaseInvuln - dt);
    boss.throwResistTimer = Math.max(0, boss.throwResistTimer - dt);
    boss.postureHitAgo += dt;
    boss.maskCrack = damp(boss.maskCrack, boss.targetMaskCrack, 8, dt);
    visual.setBreak(boss.maskCrack);

    // Vitality-coupled posture recovery after 2.2s calm.
    if (boss.alive && boss.state !== 'stagger' && boss.posture > 0 && boss.postureHitAgo >= FAIRNESS.postureDelaySec) {
      const rate = computePostureRecoveryRate(boss.hp, boss.maxHp);
      boss.posture = Math.max(0, boss.posture - rate * dt);
    }

    // Diegetic 65%->99% posture strain (POLISH_PLAYBOOK §2: hunched sway + progressive floor fracture ring).
    if (boss.alive && boss.state !== 'grabbed' && boss.state !== 'thrown') {
      visual.setPostureStrain(
        boss.maxPosture > 0 ? boss.posture / boss.maxPosture : 0,
        boss.pos,
        boss.floorY,
        boss.state === 'stagger',
      );
    }

    if (boss.state === 'yield') {
      // Walk/glide smoothly to kneel calmly beside the Fifth Great Bell!
      moveDir.subVectors(yieldTarget, boss.pos).setY(0);
      const d = moveDir.length();
      if (d > 0.25) {
        moveDir.divideScalar(d);
        boss.pos.x += moveDir.x * Math.min(d, 3.2 * dt);
        boss.pos.z += moveDir.z * Math.min(d, 3.2 * dt);
        boss.facing.lerp(moveDir, ease(6, dt)).normalize();
        visual.play('walk', { rate: 0.75, fade: 0.2 });
      } else {
        moveDir.subVectors(bellTarget, boss.pos).setY(0).normalize();
        boss.facing.lerp(moveDir, ease(6, dt)).normalize();
        visual.play('kneel_dawn', { rate: 0.85, fade: 0.25 });
      }
      boss.floorY = sampleFloorY(boss.pos.x, boss.pos.y + 1.0, boss.pos.z);
      boss.pos.y = damp(boss.pos.y, boss.floorY, 18, dt);
      boss.mid.set(boss.pos.x, boss.pos.y + 1.0, boss.pos.z);
      return;
    }

    if (boss.state === 'grabbed') {
      boss.mid.set(boss.pos.x, boss.pos.y + 1.0, boss.pos.z);
      return;
    }

    if (boss.state === 'thrown') {
      boss.throwFlightTimer -= dt;
      boss.vel.y -= 18.0 * dt;
      boss.pos.addScaledVector(boss.vel, dt);
      clampToSummitArena(boss.pos);
      boss.floorY = sampleFloorY(boss.pos.x, boss.pos.y + 1.2, boss.pos.z);
      boss.mid.set(boss.pos.x, boss.pos.y + 1.0, boss.pos.z);
      if (boss.pos.y <= boss.floorY && boss.vel.y < 0) {
        boss.pos.y = boss.floorY;
        boss.vel.set(0, 0, 0);
        setState('recover');
      } else if (boss.throwFlightTimer <= 0) {
        setState('recover');
      }
      return;
    }

    const heroPos = ctx.heroPos;
    toHero.subVectors(heroPos, boss.pos);
    const flatDist = Math.hypot(toHero.x, toHero.z);
    const dyHero = heroPos.y - boss.pos.y;

    if (boss.state === 'phase_shift') {
      boss.vel.multiplyScalar(Math.exp(-10 * dt));
      visual.play('warden_warn', { rate: 1, fade: 0.1 });
      if (flatDist > 0.2) {
        boss.facing.lerp(moveDir.set(toHero.x / flatDist, 0, toHero.z / flatDist), ease(10, dt)).normalize();
      }
      if (boss.stateTimer >= 2.0) {
        boss.restTimer = boss.phaseSpec.restSec;
        setState('orbit');
      }
    } else if (boss.state === 'stagger') {
      boss.staggerRemain -= dt;
      boss.vel.multiplyScalar(Math.exp(-10 * dt));
      visual.play('warden_stagger', { rate: 1, fade: 0.08 });
      visual.setStaggerRing(true, boss.pos, boss.floorY, boss.staggerRemain / FAIRNESS.staggerDurationSec);
      if (boss.staggerRemain <= 0) {
        boss.posture = boss.maxPosture * 0.4;
        boss.restTimer = boss.phaseSpec.restSec * 0.85;
        setState('orbit');
      }
    } else if (boss.state === 'stumble') {
      boss.stumbleRemain -= dt;
      boss.vel.multiplyScalar(Math.exp(-8 * dt));
      visual.play('warden_stagger', { rate: 1, fade: 0.08 });
      if (boss.stumbleRemain <= 0) {
        boss.restTimer = boss.phaseSpec.restSec;
        setState('orbit');
      }
    } else if (boss.state === 'kneel_open') {
      // 1.40s recovery kneel after Phase 3 Pillar-Shatter Slam!
      boss.vel.multiplyScalar(Math.exp(-12 * dt));
      visual.play('kneel_dawn', { rate: 1, fade: 0.12 });
      if (boss.stateTimer >= boss.phaseSpec.slamRecoverySec) {
        boss.restTimer = boss.phaseSpec.restSec;
        setState('orbit');
      }
    } else if (boss.state === 'skid') {
      boss.skidTimer -= dt;
      boss.pos.addScaledVector(boss.vel, dt);
      boss.vel.multiplyScalar(Math.exp(-4 * dt));
      clampToSummitArena(boss.pos);
      if (boss.skidTimer <= 0) {
        if (boss.skidHazardId && world?.breakHazard) {
          tmpHazardDir.copy(boss.vel).setY(0).normalize();
          world.breakHazard(boss.skidHazardId, tmpHazardDir, { forceShatter: true });
        }
        ctx.sound?.play?.('pillar_slam', { gain: 0.95 });
        ctx.look?.triggerSnap?.(0.11);
        ctx.eye?.shake?.(0.5);
        boss.stumbleRemain = boss.phaseSpec.stumbleOpenSec;
        if (boss.state === 'skid') setState('stumble');
      }
    } else if (boss.state === 'reel') {
      boss.vel.multiplyScalar(Math.exp(-9 * dt));
      if (boss.stateTimer >= 0.36) {
        setState('orbit');
      }
    } else if (boss.state === 'slip') {
      // Telegraphed 0.35s sidestep slip -> transitions directly into counter-palm!
      boss.vel.multiplyScalar(Math.exp(-6 * dt));
      if (flatDist > 0.15) {
        boss.facing.lerp(moveDir.set(toHero.x / flatDist, 0, toHero.z / flatDist), ease(14, dt)).normalize();
      }
      if (boss.stateTimer >= 0.35) {
        boss.attack = {
          kind: 'counter_palm',
          damage: 26 + (boss.phase - 1) * 4,
          heavy: true,
          isAdaptedCounter: true,
          clip: 'crossG',
          deflectPosture: 75,
        };
        boss.comboStep = 0;
        boss.comboTotal = 1;
        boss.strikeDidHit = false;
        boss.aimDir.copy(boss.facing);
        ctx.sound?.play?.('enemy_warn', { gain: 0.85 });
        setState('riposte_aim');
      }
    } else if (boss.state === 'riposte_aim') {
      const T = boss.phaseSpec.riposteTelegraph;
      const locked = boss.stateTimer >= T - boss.phaseSpec.lockSec;
      boss.vel.multiplyScalar(Math.exp(-12 * dt));
      if (!locked && flatDist > 0.15) {
        boss.aimDir.set(toHero.x / flatDist, 0, toHero.z / flatDist);
        boss.facing.lerp(boss.aimDir, ease(14, dt)).normalize();
      }
      boss.telegraphHeat = clamp(boss.stateTimer / T, 0, 1);
      boss.telegraphLocked = locked;
      visual.setTelegraph(boss.telegraphHeat, locked);
      visual.play('warden_warn', { rate: 1, fade: 0.08 });

      if (boss.stateTimer >= T) {
        boss.vel.copy(boss.aimDir).multiplyScalar(14.5);
        visual.snap('crossG', 0);
        ctx.sound?.play?.('swing', { gain: 0.85 });
        setState('strike');
        boss.telegraphHeat = 1.0;
        boss.telegraphLocked = true;
        visual.setTelegraph(1.0, true);
      }
    } else if (boss.state === 'orbit') {
      // Disciplined circling duel spacing (5.6-6.6m), keeping facing locked onto Kavi.
      const desiredRadius = 6.2;
      if (flatDist > 0.2) {
        moveDir.set(toHero.x / flatDist, 0, toHero.z / flatDist);
        boss.facing.lerp(moveDir, ease(12, dt)).normalize();
        perpDir.set(-moveDir.z, 0, moveDir.x);
        const radialErr = flatDist - desiredRadius;
        const strafeSign = boss.movePatternCounter % 2 === 0 ? 1 : -1;
        boss.vel.x = damp(boss.vel.x, moveDir.x * clamp(radialErr * 1.8, -4.5, 5) + perpDir.x * 3.4 * strafeSign, 8, dt);
        boss.vel.z = damp(boss.vel.z, moveDir.z * clamp(radialErr * 1.8, -4.5, 5) + perpDir.z * 3.4 * strafeSign, 8, dt);
        visual.play(flatDist > 7.5 ? 'run' : 'warden_idle', { rate: 1, fade: 0.14 });
      }

      if (boss.restTimer <= 0 && flatDist < 22.0) {
        const nextAtk = chooseNextAttack(flatDist);
        boss.attack = nextAtk;
        boss.comboStep = 0;
        boss.comboTotal = nextAtk.hits || 1;
        boss.strikeDidHit = false;

        if (nextAtk.kind === 'wind_dash') {
          ctx.sound?.play?.('enemy_warn', { gain: 0.9 });
          setState('wind_dash_aim');
        } else if (nextAtk.kind === 'pillar_slam') {
          slamFrom.copy(boss.pos);
          slamTo.copy(heroPos);
          clampToSummitArena(slamTo);
          slamTo.y = sampleFloorY(slamTo.x, slamTo.y + 1.0, slamTo.z);
          ctx.sound?.play?.('enemy_warn', { gain: 0.95 });
          ctx.sound?.play?.('vault_whoosh', { gain: 0.9 });
          setState('slam_leap');
        } else if (nextAtk.kind === 'dash_feint_dive') {
          ctx.sound?.play?.('enemy_warn', { gain: 0.9 });
          setState('feint_crouch');
        } else {
          setState('approach');
        }
      }
    } else if (boss.state === 'approach') {
      if (flatDist > 0.15) {
        moveDir.set(toHero.x / flatDist, 0, toHero.z / flatDist);
        boss.facing.lerp(moveDir, ease(14, dt)).normalize();
        boss.vel.x = damp(boss.vel.x, moveDir.x * boss.phaseSpec.moveSpeed, 10, dt);
        boss.vel.z = damp(boss.vel.z, moveDir.z * boss.phaseSpec.moveSpeed, 10, dt);
        visual.play('run', { rate: 1.15, fade: 0.08 });
      }
      if (flatDist <= 3.1 || boss.stateTimer > 1.4) {
        boss.aimDir.copy(boss.facing);
        ctx.sound?.play?.('enemy_warn', { gain: 0.8 });
        setState('aim');
      }
    } else if (boss.state === 'aim') {
      const T = boss.comboStep === 0 ? boss.phaseSpec.firstTelegraph : boss.phaseSpec.followupTelegraph;
      const locked = boss.stateTimer >= T - boss.phaseSpec.lockSec;
      boss.vel.multiplyScalar(Math.exp(-12 * dt));
      if (!locked && flatDist > 0.15) {
        boss.aimDir.set(toHero.x / flatDist, 0, toHero.z / flatDist);
        boss.facing.lerp(boss.aimDir, ease(16, dt)).normalize();
      }
      boss.telegraphHeat = clamp(boss.stateTimer / T, 0, 1);
      boss.telegraphLocked = locked;
      visual.setTelegraph(boss.telegraphHeat, locked);
      visual.play('warden_warn', { rate: 1, fade: 0.06 });

      if (boss.stateTimer >= T) {
        boss.strikeDidHit = false;
        const lungeDist = Math.max(0, Math.min(3.6, flatDist - 1.15));
        boss.vel.copy(boss.aimDir).multiplyScalar(Math.min(16.0, lungeDist / 0.125));
        const clip = boss.attack?.clips?.[boss.comboStep] || 'crossG';
        visual.snap(clip, 0);
        ctx.sound?.play?.('swing', { gain: 0.85 });
        setState('strike');
        boss.telegraphHeat = 1.0;
        boss.telegraphLocked = true;
        visual.setTelegraph(1.0, true);
      }
    } else if (boss.state === 'wind_dash_aim') {
      const T = boss.phaseSpec.windDashTelegraph || 0.9;
      const locked = boss.stateTimer >= T - boss.phaseSpec.lockSec;
      boss.vel.multiplyScalar(Math.exp(-12 * dt));
      if (!locked && flatDist > 0.15) {
        boss.aimDir.set(toHero.x / flatDist, 0, toHero.z / flatDist);
        boss.facing.lerp(boss.aimDir, ease(14, dt)).normalize();
      }
      boss.telegraphHeat = clamp(boss.stateTimer / T, 0, 1);
      boss.telegraphLocked = locked;
      visual.setTelegraph(boss.telegraphHeat, locked);
      visual.play('warden_warn', { rate: 1, fade: 0.08 });

      if (boss.stateTimer >= T) {
        boss.strikeDidHit = false;
        boss.vel.copy(boss.aimDir).multiplyScalar(boss.phaseSpec.windDashSpeed || 28.0);
        visual.snap('wind_dash', 0);
        ctx.sound?.play?.('wind_glide', { gain: 0.9 });
        setState('wind_dash');
        boss.telegraphHeat = 1.0;
        boss.telegraphLocked = true;
        visual.setTelegraph(1.0, true);
      }
    } else if (boss.state === 'wind_dash') {
      // 28 m/s cross-arena lunge! Deflecting sends him skidding into an arena monolith (+80 Posture).
      if (!boss.strikeDidHit && flatDist <= 2.4 && Math.abs(dyHero) < 2.2) {
        boss.strikeDidHit = true;
        ctx.combat?.onEnemyStrikeHit?.(boss, boss.attack);
      }
      if (boss.stateTimer >= 0.48 && boss.state === 'wind_dash') {
        boss.vel.multiplyScalar(0.2);
        boss.restTimer = boss.phaseSpec.restSec;
        setState('recover');
      }
    } else if (boss.state === 'slam_leap') {
      // Phase 3 Pillar-Shatter Slam: 1.05s vertical leap + 4.2m ground rim telegraph!
      const T = boss.phaseSpec.slamLeapSec || 1.05;
      const locked = boss.stateTimer >= T - boss.phaseSpec.lockSec;
      const k = clamp(boss.stateTimer / T, 0, 1);

      if (!locked) {
        slamTo.copy(heroPos);
        clampToSummitArena(slamTo);
        slamTo.y = sampleFloorY(slamTo.x, slamTo.y + 1.0, slamTo.z);
      }
      boss.pos.x = slamFrom.x + (slamTo.x - slamFrom.x) * k;
      boss.pos.z = slamFrom.z + (slamTo.z - slamFrom.z) * k;
      boss.pos.y = slamFrom.y + (slamTo.y - slamFrom.y) * k + 4 * 6.5 * k * (1 - k);
      boss.vel.set(0, 0, 0);

      boss.telegraphHeat = k;
      boss.telegraphLocked = locked;
      visual.setTelegraph(k, locked);
      visual.setGroundRim(true, slamTo.x, slamTo.y, slamTo.z, boss.phaseSpec.slamRadius, k, locked);
      visual.play(k < 0.55 ? 'leap' : 'slam', { rate: 1, fade: 0.08 });

      if (boss.stateTimer >= T) {
        boss.pos.copy(slamTo);
        visual.setGroundRim(false, 0, 0, 0, 1, 0, false);
        ctx.sound?.play?.('pillar_slam', { gain: 1.0 });
        ctx.eye?.shake?.(0.65);

        // Shatter any summit monolith within 5.0m!
        shatterNearbyMonoliths(slamTo, boss.phaseSpec.slamMonolithRadius, ctx.sound, ctx.eye);

        // Apply AoE slam damage inside 4.2m radius.
        const impactDist = Math.hypot(heroPos.x - slamTo.x, heroPos.z - slamTo.z);
        if (impactDist <= boss.phaseSpec.slamRadius && Math.abs(heroPos.y - slamTo.y) < 2.8) {
          ctx.combat?.onEnemyStrikeHit?.(boss, boss.attack);
        }

        // Guaranteed 1.40s kneel-recovery opening!
        visual.snap('kneel_dawn', 0);
        setState('kneel_open');
      }
      boss.floorY = sampleFloorY(boss.pos.x, boss.pos.y + 0.8, boss.pos.z);
      boss.mid.set(boss.pos.x, boss.pos.y + 1.0, boss.pos.z);
      return;
    } else if (boss.state === 'feint_crouch') {
      // Phase 3 Wind-Dash feint into aerial Gale-Dive!
      const T = boss.phaseSpec.feintCrouchSec || 0.55;
      boss.vel.multiplyScalar(Math.exp(-12 * dt));
      if (flatDist > 0.15) {
        boss.aimDir.set(toHero.x / flatDist, 0, toHero.z / flatDist);
        boss.facing.lerp(boss.aimDir, ease(14, dt)).normalize();
      }
      boss.telegraphHeat = clamp((boss.stateTimer / T) * 0.55, 0, 0.55);
      visual.setTelegraph(boss.telegraphHeat, false);
      visual.play('warden_warn', { rate: 1, fade: 0.08 });

      if (boss.stateTimer >= T) {
        slamFrom.copy(boss.pos);
        slamTo.copy(heroPos);
        clampToSummitArena(slamTo);
        slamTo.y = sampleFloorY(slamTo.x, slamTo.y + 1.0, slamTo.z);
        boss.strikeDidHit = false;
        ctx.sound?.play?.('vault_whoosh', { gain: 0.85 });
        setState('feint_dive');
      }
    } else if (boss.state === 'feint_dive') {
      const T = boss.phaseSpec.feintDiveSec || 0.72;
      const locked = boss.stateTimer >= T - boss.phaseSpec.lockSec;
      const k = clamp(boss.stateTimer / T, 0, 1);

      if (!locked) {
        slamTo.copy(heroPos);
        clampToSummitArena(slamTo);
        slamTo.y = sampleFloorY(slamTo.x, slamTo.y + 1.0, slamTo.z);
      }
      boss.pos.x = slamFrom.x + (slamTo.x - slamFrom.x) * k;
      boss.pos.z = slamFrom.z + (slamTo.z - slamFrom.z) * k;
      boss.pos.y = slamFrom.y + (slamTo.y - slamFrom.y) * k + 4 * 3.8 * k * (1 - k);
      boss.vel.set(0, 0, 0);

      boss.telegraphHeat = clamp(0.55 + k * 0.45, 0, 1);
      boss.telegraphLocked = locked;
      visual.setTelegraph(boss.telegraphHeat, locked);
      visual.setGroundRim(true, slamTo.x, slamTo.y, slamTo.z, 1.5, k, locked);
      visual.play('dive', { rate: 1.15, fade: 0.06 });

      const dHero = Math.hypot(heroPos.x - boss.pos.x, heroPos.z - boss.pos.z);
      if (!boss.strikeDidHit && k >= 0.74 && dHero <= 2.1 && Math.abs(heroPos.y - boss.pos.y) < 2.2) {
        boss.strikeDidHit = true;
        ctx.combat?.onEnemyStrikeHit?.(boss, boss.attack);
      }

      if (k >= 1 && boss.state === 'feint_dive') {
        boss.pos.copy(slamTo);
        visual.setGroundRim(false, 0, 0, 0, 1, 0, false);
        ctx.sound?.play?.('land_heavy', { gain: 0.7 });
        boss.restTimer = boss.phaseSpec.restSec;
        setState('recover');
      }
      boss.floorY = sampleFloorY(boss.pos.x, boss.pos.y + 0.8, boss.pos.z);
      boss.mid.set(boss.pos.x, boss.pos.y + 1.0, boss.pos.z);
      return;
    } else if (boss.state === 'strike') {
      boss.vel.x = damp(boss.vel.x, 0, 9, dt);
      boss.vel.z = damp(boss.vel.z, 0, 9, dt);

      if (!boss.strikeDidHit && boss.stateTimer >= 0.125) {
        boss.strikeDidHit = true;
        if (flatDist <= 2.85 && Math.abs(dyHero) < 2.2) {
          const hitDmg = boss.attack?.damages
            ? boss.attack.damages[boss.comboStep]
            : (boss.attack?.damage || 26);
          const defPosture = boss.attack?.deflectPostures
            ? boss.attack.deflectPostures[boss.comboStep]
            : (boss.attack?.deflectPosture || 70);
          bossStrikePayload.kind = boss.attack?.kind || '';
          bossStrikePayload.damage = hitDmg;
          bossStrikePayload.heavy = Boolean(boss.attack?.heavy);
          bossStrikePayload.aerial = Boolean(boss.attack?.aerial);
          bossStrikePayload.isWindDash = Boolean(boss.attack?.isWindDash);
          bossStrikePayload.isAdaptedCounter = Boolean(boss.attack?.isAdaptedCounter);
          bossStrikePayload.deflectPosture = defPosture;
          const result = ctx.combat?.onEnemyStrikeHit?.(boss, bossStrikePayload);
          // If player evaded or deflected an adapted counter-palm in Phase 2/3, Warden visibly stumbles!
          if (boss.attack?.isAdaptedCounter && (result === 'deflected' || result === 'evaded')) {
            onCounterPlaySucceeded(result === 'deflected', ctx.sound);
            return;
          }
        } else if (boss.attack?.isAdaptedCounter && boss.phase >= 2) {
          // Player cleanly outspaced/evaded his adapted counter!
          onCounterPlaySucceeded(false, ctx.sound);
          return;
        }
      }

      if (boss.stateTimer >= 0.28 && boss.state === 'strike') {
        boss.comboStep++;
        if (boss.comboStep < boss.comboTotal) {
          setState('aim');
        } else {
          boss.restTimer = boss.phaseSpec.restSec * 1.96;
          setState('recover');
        }
      }
    } else if (boss.state === 'recover') {
      boss.vel.multiplyScalar(Math.exp(-10 * dt));
      visual.play('warden_idle', { rate: 1, fade: 0.12 });
      if (boss.stateTimer >= 0.48) {
        setState('orbit');
      }
    }

    // Integrate grounded position & keep cleanly inside the summit boss arena.
    boss.pos.x += boss.vel.x * dt;
    boss.pos.z += boss.vel.z * dt;
    clampToSummitArena(boss.pos);
    if (world && typeof world.collideHorizontal === 'function') {
      world.collideHorizontal(boss.pos, 0.38, 1.8);
    }
    boss.floorY = sampleFloorY(boss.pos.x, boss.pos.y + 1.2, boss.pos.z);
    boss.pos.y = damp(boss.pos.y, boss.floorY, 22, dt);
    boss.mid.set(boss.pos.x, boss.pos.y + 1.0, boss.pos.z);
  }

  function setUnmaskedKneel(pos = null, yaw = null) {
    boss.active = true;
    boss.alive = false;
    boss.yielded = true;
    boss.phase = 3;
    boss.phaseSpec = WARDEN_PHASES[2];
    boss.hp = 0;
    boss.posture = 0;
    boss.lockedByThrow = false;
    boss.vel.set(0, 0, 0);
    boss.telegraphHeat = 0;
    boss.telegraphLocked = false;
    boss.maskCrack = 1.0;
    boss.targetMaskCrack = 1.0;

    if (pos) {
      const px = Array.isArray(pos) ? pos[0] : pos.x;
      const py = Array.isArray(pos) ? pos[1] : pos.y;
      const pz = Array.isArray(pos) ? pos[2] : pos.z;
      if (Number.isFinite(px) && Number.isFinite(pz)) {
        const fy = Number.isFinite(py) ? py : sampleFloorY(px, SUMMIT_ARENA.center[1] + 2.0, pz);
        boss.pos.set(px, fy, pz);
        boss.prevPos.copy(boss.pos);
        boss.floorY = fy;
      }
    }
    if (Number.isFinite(yaw)) {
      boss.facing.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    } else {
      moveDir.subVectors(bellTarget, boss.pos).setY(0);
      if (moveDir.lengthSq() > 0.01) boss.facing.copy(moveDir.normalize());
    }
    boss.mid.set(boss.pos.x, boss.pos.y + 1.0, boss.pos.z);

    visual.setBreak(1.0);
    visual.setTelegraph(0, false);
    visual.setHitFlash(0);
    visual.setFade(1.0);
    visual.show(true);
    visual.snap('kneel_dawn', 0.4);
    boss.snapFrameFlag = true;
    setState('yield');
  }

  function setPoseForQa(clip = 'warden_idle', time = 0.25, opts = {}) {
    const pos = opts.pos || SUMMIT_ARENA.center;
    const px = Array.isArray(pos) ? pos[0] : pos.x;
    const py = Array.isArray(pos) ? pos[1] : pos.y;
    const pz = Array.isArray(pos) ? pos[2] : pos.z;
    const yaw = Number.isFinite(opts.yaw) ? opts.yaw : 0;
    const maskBreak = clamp(opts.maskBreak ?? 0, 0, 1);

    boss.active = true;
    boss.alive = true;
    boss.yielded = false;
    boss.lockedByThrow = false;
    boss.vel.set(0, 0, 0);
    boss.pos.set(px, py, pz);
    boss.prevPos.copy(boss.pos);
    boss.floorY = py;
    boss.facing.set(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();
    boss.mid.set(px, py + 1.0, pz);
    boss.maskCrack = maskBreak;
    boss.targetMaskCrack = maskBreak;

    visual.setBreak(maskBreak);
    visual.setTelegraph(0, false);
    visual.setHitFlash(0);
    visual.setFade(1.0);
    visual.show(true);
    visual.snap(clip, time);
    boss.snapFrameFlag = true;
    visual.update(0, boss.pos, boss.prevPos, 1, boss.facing, boss.floorY, { snapPos: true });
  }

  function draw(dt, alpha) {
    updateMaskShards(dt);
    if (!boss.active) return;
    visual.update(dt, boss.pos, boss.prevPos, alpha, boss.facing, boss.floorY, {
      lockedByThrow: boss.lockedByThrow,
      snapPos: boss.snapFrameFlag,
    });
    boss.snapFrameFlag = false;
  }

  function getTelemetry() {
    if (!boss.active) return null;
    return {
      phase: boss.phase,
      hp: Math.round(boss.hp),
      maxHp: boss.maxHp,
      posture: Math.round(boss.posture),
      maxPosture: boss.maxPosture,
      state: boss.state,
      adaptedMove: boss.adaptedMove,
      maskCrack: +boss.maskCrack.toFixed(2),
      yielded: boss.yielded,
      x: +boss.pos.x.toFixed(2),
      y: +boss.pos.y.toFixed(2),
      z: +boss.pos.z.toFixed(2),
      telegraphHeat: +boss.telegraphHeat.toFixed(2),
    };
  }

  return {
    ready: readyPromise,
    boss,
    phases: WARDEN_PHASES,
    arena: SUMMIT_ARENA,
    spawn,
    activate: spawn,
    reset,
    step,
    draw,
    applyHit,
    checkAdaptation,
    onWindDashDeflected,
    onCounterPlaySucceeded,
    enterGrab,
    enterThrownFlight,
    setUnmaskedKneel,
    setPoseForQa,
    setStillnessMode(on) {
      stillnessMode = Boolean(on);
    },
    setCloseUp(on) {
      visual.setCloseUp?.(on);
    },
    setMirrorMode(on) {
      visual.setMirrorMode(on);
    },
    getWarmMeshes() {
      return [visual.root];
    },
    getTelemetry,
    isActive() {
      return boss.active;
    },
    isAlive() {
      return boss.alive;
    },
    isYielded() {
      return boss.yielded;
    },
  };
}
