// AMBAR Hero Movement Physics & Ground/Collision Controller.
// Implements every exact T parameter from docs/DESIGN_BIBLE.md Section 3:
//   - Capsule r=0.34, h=1.80; walk 4.5 / run 11.5 / sprint 14.5 m/s
//   - Ground accel 42 / decel 56 / air accel 14 m/s^2
//   - Jump 14.0 m/s; gravity 38 rise / 52 fall / 0.55x apex hang (|vy| < 1.8); 0.45x jump cut
//   - Coyote 0.12s, jump buffer 0.25s, zero landing jump lockout
//   - Insomniac invisible help: 0.55m corner-slip & 2.40m auto-mantle (movement-direction gated)
//   - Deep-basin / gorge fall recovery (0.7s smooth return to last safe dry terrace, -10 HP)
//   - Footstep audio cadence (step_stone / step_water + water.addRipple)

import * as THREE from 'three';

export const T = Object.freeze({
  // Capsule collider (matches Kavi 7.4-head 1.80m build)
  radius: 0.34,
  height: 1.80,

  // Ground locomotion speeds (m/s)
  walkSpeed: 4.5,
  runSpeed: 11.5,
  sprintSpeed: 14.5,
  sprintRampSec: 0.55,

  // Accelerations (m/s^2)
  groundAccel: 42.0,
  groundDecel: 56.0,
  airAccel: 14.0,

  // Jump & gravity
  jumpSpeed: 14.0,
  gravityRise: 38.0,
  gravityFall: 52.0,
  apexThreshold: 1.8,
  apexGravityMult: 0.55,
  jumpCutMult: 0.45,
  maxFallSpeed: 38.0,

  // Timing forgiveness (seconds)
  coyoteTime: 0.12,
  jumpBuffer: 0.25,
  landingLockout: 0.0,

  // Invisible help (strictly along active movement vector)
  cornerSlipDist: 0.55,
  mantleMinHeight: 0.45,
  mantleMaxHeight: 2.40,
  mantleLipVelCap: 2.2,
  stepDownSnap: 0.42,

  // Deep-basin / gorge void fall recovery
  voidRespawnSec: 0.70,
  voidDamage: 10,

  // Parkour constants (single source of truth shared with actors/parkour.js)
  vaultMinSpeed: 6.5,
  vaultMinHeight: 0.70,
  vaultMaxHeight: 2.20,
  vaultMaxDepth: 2.60,
  vaultGrabInSec: 0.20,
  vaultGrabOutSec: 0.33,
  vaultExitBoost: 2.0,
  flyingKickWindow: 0.45,

  wallRunMinSpeed: 7.0,
  wallRunMinAngleDeg: 15,
  wallRunMaxAngleDeg: 65,
  wallRunSpeed: 13.5,
  wallRunMaxDur: 1.40,
  wallRunGravity: 6.0,
  wallRunSameLockout: 0.45,
  wallFlipAwaySpeed: 10.5,
  wallFlipUpSpeed: 12.5,
  wallFlipDur: 0.62,

  diveMinDrop: 4.5,
  diveMinHorizSpeed: 5.0,
  diveRollDur: 0.55,
  diveRollSpeed: 12.0,
  diveSpringWindow: 0.20,
  diveSpringMult: 1.25,

  glideHoldSec: 0.22,
  glideCruiseSpeed: 15.5,
  glideMaxSink: 3.2,
  glideDiveSpeed: 24.0,
  skimMinHeight: 0.9,
  skimMaxHeight: 2.4,
  skimSpeedBoost: 4.5,
  thermalTargetVy: 11.5,

  evadeSpeed: 22.0,
  evadeDur: 0.18,
  evadeIframes: 0.18,
  evadeCooldown: 0.35,
});

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function ease(rate, dt) {
  return 1 - Math.exp(-rate * dt);
}

// Sanctuary void plane elevation below which Kavi triggers smooth 0.7s recovery.
// Matches render/world.js sanctuary boundaries (including Passage I->II Z=-56..-92 climbing Y=4.5..12.0).
// Shallow mirror basins (Sanctuary IV Y=28.08, Sanctuary V Y=56.05) remain safely walkable.
function voidPlaneFor(sanctuary, z) {
  if (sanctuary === 'opening' || z > 6.0) return 6.0;
  if (sanctuary === 'sanctuary-1' || z > -92.0) return -1.5;
  if (sanctuary === 'sanctuary-2' || z > -152.0) return 10.0;
  if (sanctuary === 'sanctuary-3' || z > -276.0) return 4.0;
  if (sanctuary === 'sanctuary-4' || z > -346.0) return 23.8;
  if (z < -404.0) return 46.0;
  return 24.0;
}

// True when standing on one of Opening Aqueduct's 3 collapsing dynamic bridge spans
// (gaps between fixed segments [86..76], [68..54], [46..32], [24..16.5] in render/world.js).
function isCollapsingAqueductSpan(pos) {
  if (!pos || pos.z <= 16.5) return false;
  const z = pos.z;
  return (z > 67.5 && z < 76.5) || (z > 45.5 && z < 54.5) || (z > 23.5 && z < 32.5);
}

// True when sampled water is a deep ring-out basin rather than walkable ankle-deep mirror water.
function isDeepWater(sanctuary, groundY, z) {
  if (sanctuary === 'sanctuary-4' || (z <= -276 && z > -346)) {
    return groundY < 26.0; // Mirror court is Y=28.08 (walkable); side-tanks are Y=24.0 (deep)
  }
  if (sanctuary === 'sanctuary-5' || z <= -346) {
    return groundY < 50.0; // Summit rainwater ring is Y=56.05 (walkable)
  }
  if (sanctuary === 'sanctuary-1' || (z <= 6.0 && z > -92)) {
    return groundY <= 0.15; // Ring-out basin pools at Y=0.0
  }
  if (sanctuary === 'sanctuary-3' || (z <= -152 && z > -276)) {
    return groundY < 6.0; // Gorge river at Y=0.0
  }
  return groundY < 2.0;
}

export function makeMovement(hero, world, input, eye, sound = null, opts = {}) {
  let water = opts.water || null;
  let onVoidFall = opts.onVoidFall || null;

  // Scratch vectors (zero per-frame allocations in step).
  const wish = new THREE.Vector3();
  const moveInput = { x: 0, y: 0 };
  const lastSafePos = hero.pos.clone();
  const respawnFrom = new THREE.Vector3();
  const respawnTo = new THREE.Vector3();
  const probeOrigin = new THREE.Vector3();
  const probeDir = new THREE.Vector3();
  const upDir = new THREE.Vector3(0, 1, 0);
  const prevFacing = hero.facing.clone();
  const effWish = new THREE.Vector3();
  const wallContactNormal = new THREE.Vector3();
  let wallContactTimer = 0;

  // Internal physics & forgiveness timers
  let coyoteTimer = 0;
  let jumpBufferTimer = 0;
  let prevJumpHeld = false;
  let canJumpCut = false;
  let sprintCharge = 0;
  let groundedSec = 0;
  let airPeakY = hero.pos.y;
  let lastSafeYaw = hero.yaw;

  // Mantle tracking (stops immediately if steering away; strips excess vy at lip)
  let mantleTargetY = null;
  const mantleDir = new THREE.Vector3();

  // Deep-basin / gorge respawn recovery (0.7s smooth return)
  let respawning = false;
  let respawnElapsed = 0;

  // Footstep cadence & landing pulse
  let stepAccum = 0;
  let landAnimTimer = 0;
  let lastFallDrop = 0;
  let lastLandingHorizSpeed = 0;
  let landedThisStep = false;

  // Cross-module coordination hooks (parkour & combat)
  let combatLocked = false;
  let parkourHook = null;
  let deferredToParkour = false;
  let movementIntegrated = false;
  let handledByParkour = false;

  function sampleFloor(x, y, z) {
    if (!world?.sampleGround) {
      return { y: 0, normal: upDir, surface: 'stone', sanctuary: 'sanctuary-1' };
    }
    return world.sampleGround(x, y, z);
  }

  function horizSpeed() {
    return Math.hypot(hero.vel.x, hero.vel.z);
  }

  function refreshInput(dt) {
    const raw = input?.move ? input.move() : { x: 0, y: 0 };
    moveInput.x = raw.x || 0;
    moveInput.y = raw.y || 0;

    if (eye?.walk) {
      wish.copy(eye.walk(moveInput));
    } else {
      wish.set(moveInput.x, 0, -moveInput.y);
    }
    wish.y = 0;
    const len = wish.length();
    if (len > 1) wish.divideScalar(len);

    // Track both buffered press (input.take) and rising hold edge for deterministic headless tests.
    const jumpHeld = Boolean(input?.held?.jump);
    const jumpTapped = Boolean(input?.take?.('jump', T.jumpBuffer * 1000)) || (jumpHeld && !prevJumpHeld);
    prevJumpHeld = jumpHeld;

    if (jumpTapped) {
      jumpBufferTimer = T.jumpBuffer;
    } else if (jumpBufferTimer > 0) {
      jumpBufferTimer = Math.max(0, jumpBufferTimer - dt);
    }

    return Math.min(1, len);
  }

  function fireJump(speedMult = 1) {
    hero.vel.y = T.jumpSpeed * speedMult;
    hero.grounded = false;
    groundedSec = 0;
    coyoteTimer = 0;
    jumpBufferTimer = 0;
    canJumpCut = speedMult <= 1.01;
    airPeakY = hero.pos.y;
    hero.airborneSec = 0;
    hero.state = 'air';
  }

  function applyCornerSlip(colNormal, wishLen, dt) {
    if (wishLen < 0.15) return false;
    const hSpeed = horizSpeed();
    if (hSpeed < 2.0) return false;

    // Strictly along active movement direction: never slip if braking or steering away.
    const velDotWish = hero.vel.x * wish.x + hero.vel.z * wish.z;
    if (velDotWish < 0) return false;
    const intoWall = -(wish.x * colNormal.x + wish.z * colNormal.z);
    if (intoWall < 0.32) return false;

    const tx = -colNormal.z;
    const tz = colNormal.x;
    const rayFn = world?.raycast;
    if (!rayFn) return false;

    probeDir.set(-colNormal.x, 0, -colNormal.z);

    // Confirm center ray actually hits the obstacle; if center is open (e.g. step/ledge), do not corner-slip.
    probeOrigin.set(hero.pos.x, hero.pos.y + 0.65, hero.pos.z);
    if (rayFn(probeOrigin, probeDir, 0.90) >= 0.80) return false;

    let bestSide = 0;
    let bestAlign = -2;

    for (const side of [-1, 1]) {
      const sideWish = side * (wish.x * tx + wish.z * tz);
      if (sideWish < -0.35) continue;

      probeOrigin.set(
        hero.pos.x + side * tx * T.cornerSlipDist,
        hero.pos.y + 0.65,
        hero.pos.z + side * tz * T.cornerSlipDist,
      );
      const hitDist = rayFn(probeOrigin, probeDir, 0.90);
      if (hitDist >= 0.82 && sideWish > bestAlign) {
        bestAlign = sideWish;
        bestSide = side;
      }
    }

    if (bestSide === 0) return false;

    // Gently steer & nudge around corner lip while strictly preserving horizontal speed (never amplifying!).
    const slipStep = Math.min(T.cornerSlipDist, hSpeed * dt * 1.1);
    hero.pos.x += bestSide * tx * slipStep;
    hero.pos.z += bestSide * tz * slipStep;
    const blend = ease(14, dt);
    const nxVel = hero.vel.x + (bestSide * tx * hSpeed - hero.vel.x) * blend;
    const nzVel = hero.vel.z + (bestSide * tz * hSpeed - hero.vel.z) * blend;
    const newLen = Math.hypot(nxVel, nzVel);
    if (newLen > 1e-4) {
      const k = hSpeed / newLen;
      hero.vel.x = nxVel * k;
      hero.vel.z = nzVel * k;
    }
    return true;
  }

  function tryAutoMantle(colNormal, wishLen) {
    if (wishLen < 0.15) return false;

    // Strictly along active movement direction: stop immediately when braking or steering away.
    const velDotWish = hero.vel.x * wish.x + hero.vel.z * wish.z;
    if (velDotWish < 0) return false;
    const intoWall = -(wish.x * colNormal.x + wish.z * colNormal.z);
    if (intoWall < 0.45) return false;

    // Let parkour auto-vault claim valid vault obstacles first.
    if (parkourHook?.shouldSuppressMantle?.(colNormal)) return false;

    const aheadDist = T.radius + 0.38;
    const aheadX = hero.pos.x - colNormal.x * aheadDist;
    const aheadZ = hero.pos.z - colNormal.z * aheadDist;
    const top = sampleFloor(aheadX, hero.pos.y + T.mantleMaxHeight + 0.18, aheadZ);
    if (!top || top.surface === 'void') return false;

    const deltaY = top.y - hero.pos.y;
    if (deltaY < T.mantleMinHeight || deltaY > T.mantleMaxHeight) return false;

    // Check headroom above lip when raycast is available.
    if (world?.raycast) {
      probeOrigin.set(aheadX, top.y + 0.15, aheadZ);
      const headClear = world.raycast(probeOrigin, upDir, 1.45);
      if (headClear < 1.25) return false;
    }

    // High-drop chasm lip forgiveness: if falling from >=4.5m at speed and catching the upper
    // 1.35m of a landing terrace lip, lift cleanly onto the deck straight into a dive-roll!
    const hSpeed = horizSpeed();
    const dropFromPeak = airPeakY - top.y;
    if (!hero.grounded && deltaY <= 1.35 && dropFromPeak >= T.diveMinDrop && hSpeed >= T.diveMinHorizSpeed) {
      hero.pos.set(aheadX, top.y, aheadZ);
      hero.vel.y = 0;
      hero.grounded = true;
      hero.groundY = top.y;
      hero.groundSurface = top.surface;
      mantleTargetY = null;
      if (parkourHook?.onLand?.(dropFromPeak, hSpeed, top.surface) === true) {
        airPeakY = top.y;
        return true;
      }
      airPeakY = top.y;
      return true;
    }

    // Launch cleanly onto ledge lip; excess vy will be stripped once pos.y clears mantleTargetY.
    const neededVy = Math.sqrt(2 * T.gravityRise * (deltaY + 0.14));
    if (hero.vel.y < neededVy) {
      hero.vel.y = Math.min(T.jumpSpeed * 1.05, neededVy);
    }
    hero.grounded = false;
    canJumpCut = false;
    mantleTargetY = top.y + 0.04;
    mantleDir.set(-colNormal.x, 0, -colNormal.z).normalize();
    return true;
  }

  function isFiniteVec3(v) {
    return Boolean(v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z));
  }

  function copySafePos(target, src) {
    if (!src) return false;
    let x;
    let y;
    let z;
    if (Array.isArray(src) || ArrayBuffer.isView(src)) {
      if (src.length < 3) return false;
      x = Number(src[0]);
      y = Number(src[1]);
      z = Number(src[2]);
    } else {
      x = Number(src.x);
      y = Number(src.y);
      z = Number(src.z);
    }
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return false;
    }
    target.set(x, y, z);
    return true;
  }

  function resolveFallbackSafePos(target) {
    const sanc = isFiniteVec3(hero.pos) ? world?.sanctuaryAt?.(hero.pos) : null;
    const sp = (sanc && world?.spawns?.[sanc]) || world?.spawns?.['sanctuary-1'] || world?.spawns?.opening;
    if (sp && copySafePos(target, sp.pos || sp)) {
      return target;
    }
    target.set(0, 16.0, 0);
    return target;
  }

  const _voidCheckOut = { void: false, isWater: false };

  function resolveVoidY(sanctuary, pos) {
    let voidY = voidPlaneFor(sanctuary, pos.z);
    if (world?.getVoidY) {
      const worldVoid = world.getVoidY(pos);
      if (Number.isFinite(worldVoid)) {
        voidY = worldVoid;
      }
    }
    // On the Sanctuary V summit (Z < -404), keep summit recovery plane crisp once on the summit.
    if (pos.z < -404.0 && lastSafePos.y >= 52.0 && voidY < 46.0) {
      voidY = 46.0;
    }
    return voidY;
  }

  function evaluateVoidHazard(floor) {
    _voidCheckOut.void = false;
    _voidCheckOut.isWater = false;

    const surf = floor?.surface ?? 'void';
    const groundY = Number.isFinite(floor?.y) ? floor.y : -999;
    const sanctuary = floor?.sanctuary || world?.sanctuaryAt?.(hero.pos) || 'sanctuary-1';
    const deepWater = surf === 'water' && isDeepWater(sanctuary, groundY, hero.pos.z);

    if (deepWater && hero.pos.y <= groundY + 0.35) {
      _voidCheckOut.void = true;
      _voidCheckOut.isWater = true;
      return _voidCheckOut;
    }

    const voidY = resolveVoidY(sanctuary, hero.pos);
    // Any airborne / gliding / wall-running / void-floor drop below world.getVoidY triggers recovery immediately.
    if ((!hero.grounded || surf === 'void' || deepWater) && hero.pos.y < voidY) {
      _voidCheckOut.void = true;
      _voidCheckOut.isWater = deepWater;
      return _voidCheckOut;
    }

    // Hard lateral out-of-bounds guard over void prevents under-world or around-gate glide skips!
    if (surf === 'void' && Math.abs(hero.pos.x) > 25.0) {
      _voidCheckOut.void = true;
      _voidCheckOut.isWater = false;
      return _voidCheckOut;
    }

    return _voidCheckOut;
  }

  function startVoidRecovery(isWaterFall) {
    if (respawning) return;
    if (!isFiniteVec3(lastSafePos)) {
      resolveFallbackSafePos(lastSafePos);
    }
    if (onVoidFall && onVoidFall(hero, lastSafePos) === true) {
      return;
    }

    parkourHook?.onVoidRecovery?.();
    respawning = true;
    respawnElapsed = 0;
    if (isFiniteVec3(hero.pos)) {
      respawnFrom.copy(hero.pos);
    } else {
      respawnFrom.copy(lastSafePos);
    }
    respawnTo.copy(lastSafePos);
    hero.vel.set(0, 0, 0);
    hero.grounded = false;
    hero.state = 'respawn';
    mantleTargetY = null;

    if (isWaterFall) {
      sound?.play?.('water_plunge');
      water?.spawnPlume?.(respawnFrom.x, respawnFrom.y, respawnFrom.z);
      water?.addRipple?.(respawnFrom.x, respawnFrom.z, 1.4);
    }

    // -10 HP penalty clamped >= 1 so void fall recovery never causes a death soft-lock.
    hero.hp = Math.max(1, hero.hp - T.voidDamage);
    hero.setDamageTint(hero.hp / hero.maxHp);
    sound?.play?.('player_hurt', { gain: 0.6 });
  }

  function tickRespawn(dt) {
    if (!isFiniteVec3(respawnTo)) {
      resolveFallbackSafePos(respawnTo);
      lastSafePos.copy(respawnTo);
    }
    if (!isFiniteVec3(respawnFrom)) {
      respawnFrom.copy(respawnTo);
    }

    respawnElapsed += dt;
    const t = clamp(respawnElapsed / T.voidRespawnSec, 0, 1);
    const smooth = t * t * (3 - 2 * t);
    const arcLift = Math.sin(Math.PI * smooth) * 1.4;
    hero.pos.lerpVectors(respawnFrom, respawnTo, smooth);
    hero.pos.y += arcLift;
    hero.vel.set(0, 0, 0);
    hero.state = 'respawn';
    hero.setClip('wind_glide', { fade: 0.12 });

    if (t >= 1) {
      respawning = false;
      const safeYaw = Number.isFinite(lastSafeYaw) ? lastSafeYaw : 0;
      hero.place(respawnTo.x, respawnTo.y, respawnTo.z, safeYaw);
      hero.grounded = true;
      hero.airborneSec = 0;
      airPeakY = hero.pos.y;
      hero.state = 'idle';
      eye?.cut?.();
    }
  }

  function tickFootsteps(dt, hSpeed, surface) {
    if (!hero.grounded || hSpeed < 0.85 || combatLocked) {
      stepAccum = 0;
      return;
    }
    stepAccum += hSpeed * dt;
    const strideLen = hSpeed < 6.0 ? 1.45 : hSpeed < 12.2 ? 2.15 : 2.60;
    if (stepAccum >= strideLen) {
      stepAccum -= strideLen;
      if (surface === 'water') {
        sound?.play?.('step_water', { gain: clamp(0.45 + hSpeed * 0.035, 0.45, 0.95) });
        water?.addRipple?.(hero.pos.x, hero.pos.z, clamp(0.26 + hSpeed * 0.038, 0.26, 0.85));
      } else {
        sound?.play?.('step_stone', { gain: clamp(0.38 + hSpeed * 0.03, 0.38, 0.85) });
      }
    }
  }

  function updateBaseAnimation(dt, hSpeed) {
    if (combatLocked || hero.inCombatBlow || parkourHook?.ownsClip?.()) return;

    if (landAnimTimer > 0) {
      landAnimTimer = Math.max(0, landAnimTimer - dt);
    }

    if (!hero.grounded) {
      hero.state = 'air';
      if (hero.vel.y > 1.5) {
        hero.setClip('jump', { fade: 0.06, loop: false });
      } else {
        hero.setClip('jump_air', { fade: 0.14, loop: true });
      }
      hero.pitchTilt = 0;
      hero.rollBank = 0;
      return;
    }

    if (landAnimTimer > 0 && hSpeed < 3.0) {
      hero.state = 'land';
      hero.setClip('jump_land', { fade: 0.05, loop: false });
      hero.pitchTilt = 0;
      hero.rollBank = 0;
      return;
    }

    if (hSpeed > 11.8) {
      hero.state = 'sprint';
      hero.setClip('sprint', { fade: 0.10, rate: clamp(hSpeed / 12.2, 0.9, 1.35) });
    } else if (hSpeed > 5.2) {
      hero.state = 'run';
      hero.setClip('jog', { fade: 0.10, rate: clamp(hSpeed / 8.2, 0.75, 1.45) });
    } else if (hSpeed > 0.65) {
      hero.state = 'walk';
      hero.setClip('walk', { fade: 0.12, rate: clamp(hSpeed / 4.2, 0.65, 1.35) });
    } else {
      hero.state = 'idle';
      hero.setClip('idle', { fade: 0.14, rate: 1 });
    }

    // Subtle agile banking on high-speed sprint turns.
    const crossY = hero.facing.x * prevFacing.z - hero.facing.z * prevFacing.x;
    const turnRate = dt > 1e-4 ? crossY / dt : 0;
    hero.rollBank = hSpeed > 6.0 ? clamp(-turnRate * 0.06, -0.26, 0.26) : 0;
    hero.pitchTilt = 0;
  }

  const movement = {
    T,
    wish,
    moveInput,
    lastSafePos,

    get wishLen() {
      return Math.min(1, wish.length());
    },
    get grounded() {
      return hero.grounded;
    },
    get vel() {
      return hero.vel;
    },
    get yaw() {
      return hero.yaw;
    },
    set yaw(rad) {
      hero.yaw = rad;
    },
    get horizSpeed() {
      return horizSpeed();
    },
    get coyote() {
      return coyoteTimer;
    },
    get jumpBuffer() {
      return jumpBufferTimer;
    },
    get airPeakY() {
      return airPeakY;
    },
    set airPeakY(y) {
      airPeakY = y;
    },
    get isRespawning() {
      return respawning;
    },
    get landedThisStep() {
      return landedThisStep;
    },
    get lastFallDrop() {
      return lastFallDrop;
    },
    get lastLandingHorizSpeed() {
      return lastLandingHorizSpeed;
    },
    get isCombatLocked() {
      return combatLocked || hero.inCombatBlow;
    },
    set isCombatLocked(flag) {
      combatLocked = Boolean(flag);
    },

    setCombatLocked(flag) {
      combatLocked = Boolean(flag);
    },

    setWater(waterSystem) {
      water = waterSystem || null;
    },

    setOnVoidFall(fn) {
      onVoidFall = typeof fn === 'function' ? fn : null;
    },

    setParkourHook(hook) {
      parkourHook = hook || null;
    },

    // Coordination helpers used by parkour.js for exact single-step ordering in any call order.
    _consumeMovementIntegrated() {
      const was = movementIntegrated;
      movementIntegrated = false;
      return was;
    },
    _claimParkourStep(dt) {
      if (deferredToParkour) {
        // movement.step already called beginStep() and refreshInput(dt) on this tick.
        deferredToParkour = false;
        return;
      }
      // parkour.step ran first on this tick: own beginStep(), input sample, and skip movement.step.
      hero.beginStep();
      refreshInput(dt);
      handledByParkour = true;
    },
    _consumeJumpBuffer() {
      const had = jumpBufferTimer > 0;
      jumpBufferTimer = 0;
      return had;
    },
    _clearMantle() {
      mantleTargetY = null;
    },

    // Sync wish vector from live input without touching jump buffer edge timers.
    syncWish() {
      const raw = input?.move ? input.move() : { x: 0, y: 0 };
      moveInput.x = raw.x || 0;
      moveInput.y = raw.y || 0;
      if (eye?.walk) wish.copy(eye.walk(moveInput));
      else wish.set(moveInput.x, 0, -moveInput.y);
      wish.y = 0;
      const len = wish.length();
      if (len > 1) wish.divideScalar(len);
      return Math.min(1, len);
    },

    // Refresh input state when needed externally.
    sampleInput(dt) {
      return refreshInput(dt);
    },

    // Launch jump directly (used by parkour dive-roll 1.25x spring cancel, etc.).
    launchJump(speedMult = 1) {
      fireJump(speedMult);
    },

    // Apply external impulse (combat knockback, dash lunge, etc.).
    applyExternalImpulse(vx, vy, vz) {
      hero.vel.x += vx || 0;
      hero.vel.y += vy || 0;
      hero.vel.z += vz || 0;
      if (vy > 0.5) {
        hero.grounded = false;
        canJumpCut = false;
        airPeakY = Math.max(airPeakY, hero.pos.y);
      }
    },

    // Record a known safe grounded checkpoint terrace (accepts [x, y, z] or { x, y, z }).
    markSafe(pos, yaw = hero.yaw) {
      if (pos !== undefined && pos !== null) {
        copySafePos(lastSafePos, pos);
      } else {
        copySafePos(lastSafePos, hero.pos);
      }
      if (Number.isFinite(yaw)) {
        lastSafeYaw = yaw;
      }
    },

    // Public void-recovery trigger used by parkour (glide / wall-run) and external guards.
    triggerVoidRecovery(isWater = false) {
      startVoidRecovery(Boolean(isWater));
    },

    // Shared zero-alloc void / deep-water / lateral-OOB check against world.getVoidY.
    checkVoidHazard(floor) {
      return evaluateVoidHazard(floor);
    },

    // Reset all movement timers cleanly for Replay.
    reset() {
      coyoteTimer = 0;
      jumpBufferTimer = 0;
      prevJumpHeld = false;
      canJumpCut = false;
      sprintCharge = 0;
      groundedSec = 0;
      airPeakY = Number.isFinite(hero.pos.y) ? hero.pos.y : 0;
      mantleTargetY = null;
      respawning = false;
      respawnElapsed = 0;
      stepAccum = 0;
      landAnimTimer = 0;
      landedThisStep = false;
      lastFallDrop = 0;
      lastLandingHorizSpeed = 0;
      combatLocked = false;
      deferredToParkour = false;
      movementIntegrated = false;
      handledByParkour = false;
      if (!copySafePos(lastSafePos, hero.pos)) {
        resolveFallbackSafePos(lastSafePos);
      }
      wallContactTimer = 0;
      lastSafeYaw = Number.isFinite(hero.yaw) ? hero.yaw : 0;
      prevFacing.copy(hero.facing);
    },

    // Fixed-step simulation tick (1/60s).
    step(dt) {
      const safeDt = Math.max(0, Math.min(0.05, Number(dt) || 0));
      if (safeDt <= 0) return;

      landedThisStep = false;
      prevFacing.copy(hero.facing);
      if (wallContactTimer > 0) wallContactTimer = Math.max(0, wallContactTimer - safeDt);

      // If parkour already ran & integrated this tick (Order 2: parkour -> movement), finish cleanly.
      if (handledByParkour) {
        handledByParkour = false;
        deferredToParkour = false;
        movementIntegrated = false;
        const g = sampleFloor(hero.pos.x, hero.pos.y + 0.35, hero.pos.z);
        hero.groundY = g.y;
        hero.groundSurface = g.surface;
        return;
      }

      hero.beginStep();

      if (respawning) {
        deferredToParkour = false;
        movementIntegrated = true;
        tickRespawn(safeDt);
        return;
      }

      const wishLen = refreshInput(safeDt);

      // If parkour owns physics right now (Order 1: movement -> parkour), defer integration cleanly.
      if (parkourHook?.ownsPhysics?.()) {
        deferredToParkour = true;
        movementIntegrated = false;
        return;
      }

      deferredToParkour = false;
      movementIntegrated = true;

      // Combat-locked state: allow external velocity/gravity decay + safe ground clamp only.
      if (combatLocked || hero.inCombatBlow) {
        mantleTargetY = null;
        if (!hero.grounded) {
          const g = hero.vel.y >= 0 ? T.gravityRise : T.gravityFall;
          hero.vel.y = Math.max(hero.vel.y - g * safeDt, -T.maxFallSpeed);
          hero.pos.y += hero.vel.y * safeDt;
        }
        hero.pos.x += hero.vel.x * safeDt;
        hero.pos.z += hero.vel.z * safeDt;
        world?.collideHorizontal?.(hero.pos, T.radius, T.height);
        const floor = sampleFloor(hero.pos.x, hero.pos.y + 0.4, hero.pos.z);
        hero.groundY = floor.y;
        hero.groundSurface = floor.surface;
        if (floor.surface !== 'void' && hero.pos.y <= floor.y + 0.05 && hero.vel.y <= 0) {
          hero.pos.y = floor.y;
          hero.vel.y = 0;
          hero.grounded = true;
          hero.airborneSec = 0;
        }
        return;
      }

      // Compute effective steering direction: when sliding along a wall, project inward push
      // onto the wall tangent so diagonal wall approaches accelerate smoothly to wall-run speed!
      effWish.copy(wish);
      let effWishLen = wishLen;
      if (wallContactTimer > 0 && wishLen > 0.08) {
        const into = -(effWish.x * wallContactNormal.x + effWish.z * wallContactNormal.z);
        if (into > 0.08) {
          const tx = effWish.x + wallContactNormal.x * into;
          const tz = effWish.z + wallContactNormal.z * into;
          const tLen = Math.hypot(tx, tz);
          if (tLen > 0.15) {
            effWish.set((tx / tLen) * wishLen, 0, (tz / tLen) * wishLen);
            effWishLen = wishLen;
          }
        }
      }

      // 1. Update coyote timer & horizontal velocity (ground vs air).
      if (hero.grounded) {
        coyoteTimer = T.coyoteTime;
        groundedSec += safeDt;
        hero.airborneSec = 0;
        canJumpCut = false;

        if (effWishLen > 0.08) {
          // Analog walk (<0.45) vs brisk run (11.5) ramping cleanly to full athletic sprint (14.5).
          let targetSpeed = T.walkSpeed;
          if (effWishLen >= 0.45) {
            const curH = horizSpeed();
            if (curH >= T.runSpeed - 0.5) {
              sprintCharge = Math.min(1, sprintCharge + safeDt / T.sprintRampSec);
            } else {
              sprintCharge = Math.min(1, sprintCharge + safeDt / (T.sprintRampSec * 1.15));
            }
            targetSpeed = T.runSpeed + (T.sprintSpeed - T.runSpeed) * sprintCharge;
            // Preserve parkour speed bursts above sprint with gentle aerodynamic decay.
            if (curH > targetSpeed) {
              targetSpeed = targetSpeed + (curH - targetSpeed) * Math.exp(-3.2 * safeDt);
            }
          } else {
            sprintCharge = Math.max(0, sprintCharge - safeDt * 3);
            targetSpeed = T.walkSpeed * (effWishLen / 0.45);
          }

          const dirScale = effWishLen > 1e-4 ? 1 / effWishLen : 0;
          const dirX = effWish.x * dirScale;
          const dirZ = effWish.z * dirScale;
          const targetVx = dirX * targetSpeed;
          const targetVz = dirZ * targetSpeed;
          const reversing = hero.vel.x * dirX + hero.vel.z * dirZ < -0.1;
          const maxDelta = (reversing ? T.groundDecel : T.groundAccel) * safeDt;
          const dx = targetVx - hero.vel.x;
          const dz = targetVz - hero.vel.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= maxDelta || dist < 1e-6) {
            hero.vel.x = targetVx;
            hero.vel.z = targetVz;
          } else {
            const scale = maxDelta / dist;
            hero.vel.x += dx * scale;
            hero.vel.z += dz * scale;
          }

          // Smoothly rotate facing toward travel wish.
          hero.facing.lerp(effWish, ease(16, safeDt)).normalize();
        } else {
          sprintCharge = Math.max(0, sprintCharge - safeDt * 4);
          const curH = horizSpeed();
          const drop = T.groundDecel * safeDt;
          if (curH <= drop) {
            hero.vel.x = 0;
            hero.vel.z = 0;
          } else {
            const scale = (curH - drop) / curH;
            hero.vel.x *= scale;
            hero.vel.z *= scale;
          }
        }
      } else {
        coyoteTimer = Math.max(0, coyoteTimer - safeDt);
        hero.airborneSec += safeDt;
        airPeakY = Math.max(airPeakY, hero.pos.y);

        if (effWishLen > 0.08) {
          const curH = horizSpeed();
          const cap = Math.max(T.sprintSpeed, curH);
          const dirScale = effWishLen > 1e-4 ? 1 / effWishLen : 0;
          const targetVx = effWish.x * dirScale * cap;
          const targetVz = effWish.z * dirScale * cap;
          const dx = targetVx - hero.vel.x;
          const dz = targetVz - hero.vel.z;
          const dist = Math.hypot(dx, dz);
          const maxDelta = T.airAccel * safeDt;
          if (dist <= maxDelta || dist < 1e-6) {
            hero.vel.x = targetVx;
            hero.vel.z = targetVz;
          } else {
            const scale = maxDelta / dist;
            hero.vel.x += dx * scale;
            hero.vel.z += dz * scale;
          }
          hero.facing.lerp(effWish, ease(8, safeDt)).normalize();
        }
      }

      // 2. Jump launch (coyote + buffer, zero landing jump lockout) & early-release jump cut.
      if (jumpBufferTimer > 0 && (hero.grounded || coyoteTimer > 0)) {
        fireJump(1.0);
        sound?.play?.('vault_whoosh', { gain: 0.45 });
      } else if (!hero.grounded && canJumpCut && hero.vel.y > 0 && !input?.held?.jump) {
        hero.vel.y *= T.jumpCutMult;
        canJumpCut = false;
      }

      // 3. Mantle continuation / cancellation (stops when braking/steering away; strips excess vy).
      if (mantleTargetY !== null) {
        const stillPushing = wishLen > 0.15 && wish.x * mantleDir.x + wish.z * mantleDir.z > 0.15;
        if (!stillPushing) {
          mantleTargetY = null;
        } else if (hero.pos.y >= mantleTargetY) {
          if (hero.vel.y > T.mantleLipVelCap) {
            hero.vel.y = T.mantleLipVelCap;
          }
          mantleTargetY = null;
        }
      }

      // 4. Gravity (asymmetric rise/fall + 0.55x apex hang while |vy| < 1.8 m/s).
      let vyBeforeGravity = hero.vel.y;
      if (!hero.grounded) {
        let g = hero.vel.y >= 0 ? T.gravityRise : T.gravityFall;
        if (Math.abs(hero.vel.y) < T.apexThreshold) {
          g *= T.apexGravityMult;
        }
        hero.vel.y = Math.max(hero.vel.y - g * safeDt, -T.maxFallSpeed);
      }

      // 5. Integrate horizontal position & resolve wall collisions + invisible help.
      hero.pos.x += hero.vel.x * safeDt;
      hero.pos.z += hero.vel.z * safeDt;

      const col = world?.collideHorizontal?.(hero.pos, T.radius, T.height);
      if (col && col.hit && col.normal) {
        const nx = col.normal.x;
        const nz = col.normal.z;
        wallContactNormal.set(nx, 0, nz);
        wallContactTimer = 0.08;

        const slipped = applyCornerSlip(col.normal, wishLen, safeDt);
        const mantled = !slipped && tryAutoMantle(col.normal, wishLen);
        if (mantled) {
          vyBeforeGravity = hero.vel.y;
        }

        if (!slipped && !mantled) {
          const into = hero.vel.x * nx + hero.vel.z * nz;
          if (into < 0) {
            hero.vel.x -= nx * into;
            hero.vel.z -= nz * into;
          }
        }
      }

      // 6. Integrate vertical position (midpoint/Verlet for exact apex height) & resolve landings.
      const prevY = hero.pos.y;
      const wasGrounded = hero.grounded;
      const preImpactVy = hero.vel.y;
      hero.pos.y += 0.5 * (vyBeforeGravity + hero.vel.y) * safeDt;

      const sampleTopY = wasGrounded ? prevY + 0.65 : Math.max(prevY, hero.pos.y) + 0.35;
      const floor = sampleFloor(hero.pos.x, sampleTopY, hero.pos.z);
      hero.groundY = floor.y;
      hero.groundSurface = floor.surface;

      const sanctuary = floor.sanctuary || world?.sanctuaryAt?.(hero.pos) || 'sanctuary-1';
      const deepWater = floor.surface === 'water' && isDeepWater(sanctuary, floor.y, hero.pos.z);

      if (floor.surface !== 'void' && !deepWater) {
        const snapDown = wasGrounded && hero.vel.y <= 0 ? T.stepDownSnap : 0.08;
        if (hero.vel.y <= 0 && hero.pos.y <= floor.y + snapDown && prevY >= floor.y - 0.55) {
          hero.pos.y = floor.y;
          hero.vel.y = 0;
          hero.grounded = true;
          mantleTargetY = null;

          if (!wasGrounded) {
            landedThisStep = true;
            lastFallDrop = Math.max(0, airPeakY - hero.pos.y);
            lastLandingHorizSpeed = horizSpeed();
            const impactSpeed = Math.abs(preImpactVy);

            // Let parkour convert high-drop landings into a momentum-preserving dive-roll on frame 0.
            const consumedByDive =
              parkourHook?.onLand?.(lastFallDrop, lastLandingHorizSpeed, floor.surface) === true;

            if (!consumedByDive) {
              // Zero landing jump lockout: immediately fire buffered jump if waiting!
              if (jumpBufferTimer > 0) {
                fireJump(1.0);
                sound?.play?.('vault_whoosh', { gain: 0.45 });
              } else {
                if (impactSpeed >= 12.5) {
                  sound?.play?.('land_heavy');
                  eye?.shake?.(0.16);
                  landAnimTimer = 0.18;
                } else if (impactSpeed >= 3.5) {
                  sound?.play?.('land_light');
                  landAnimTimer = 0.08;
                }
                if (floor.surface === 'water') {
                  water?.addRipple?.(hero.pos.x, hero.pos.z, clamp(impactSpeed * 0.08, 0.35, 1.3));
                }
              }
            }
          }

          // Record safe checkpoint ONLY when grounded on solid non-collapsing stone
          // (never mid-air, never while falling, never on collapsing aqueduct spans or water).
          if (
            hero.grounded &&
            floor.surface === 'stone' &&
            !deepWater &&
            !isCollapsingAqueductSpan(hero.pos) &&
            isFiniteVec3(hero.pos)
          ) {
            lastSafePos.copy(hero.pos);
            if (Number.isFinite(hero.yaw)) lastSafeYaw = hero.yaw;
          }
          airPeakY = hero.pos.y;
        } else {
          hero.grounded = false;
        }
      } else {
        hero.grounded = false;
      }

      // 7. Deep-basin / gorge / lateral-OOB void fall recovery check.
      const voidCheck = evaluateVoidHazard(floor);
      if (voidCheck.void) {
        startVoidRecovery(voidCheck.isWater);
        return;
      }

      // 8. Footstep audio cadence + mirror water ripples & base animation state.
      const hSpeedNow = horizSpeed();
      tickFootsteps(safeDt, hSpeedNow, floor.surface);
      updateBaseAnimation(safeDt, hSpeedNow);
    },
  };

  return movement;
}
