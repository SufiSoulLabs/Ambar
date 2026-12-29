// AMBAR Parkour Flow Controller:
//   - Auto-Vault (hand -> kong -> legs, never repeats twice) with palm-to-edge grab (0.20s in / 0.33s out)
//     + +2.0 m/s exit burst + 0.45s flyingKickReady window
//   - Wall-Run (13.5 m/s, max 1.40s, g=6.0, same-wall-only 0.45s lockout) & Wall-Backflip (off: 10.5 away + 12.5 up)
//   - High-Drop Dive-Roll (>=4.5m drop, >=5.0 m/s horiz -> fall_dive -> 0.55s roll @ 12 m/s, 1.25x spring cancel in last 0.20s)
//   - Monsoon Wind-Glide (hold Space >0.22s or thermal -> 15.5 m/s / 3.2 m/s sink = 4.84:1, dive up to 24 m/s,
//     ground-skim 0.9-2.4m +4.5 m/s boost & mist ripples, golden thermal lift up to topY)
//   - Contextual Evade Side-Flip (turn) / Bound Dash (bound) (22 m/s for 0.18s, 0.18s i-frames, 0.35s cooldown)
//   - Combat coordination hooks: isCombatLocked, consumeFlyingKick(), isInvulnerable(), applyExternalImpulse()

import * as THREE from 'three';
import { T } from './movement.js';

// Exact recorded parkour.json alignment timestamps (from vesper/library/motion/recordings.py).
// `at` = clip timestamp where palm touches vault edge / hands meet floor / foot pushes wall.
export const TRICKS = Object.freeze({
  hand:   Object.freeze({ at: 0.488, from: 0.12, to: 1.00, hands: ['right'] }),
  kong:   Object.freeze({ at: 0.567, from: 0.24, to: 1.15, hands: ['left', 'right'] }),
  legs:   Object.freeze({ at: 0.480, from: 0.12, to: 0.94, hands: ['right'] }),
  dive:   Object.freeze({ at: 0.720, from: 0.05, to: 1.56, hands: [] }),
  off:    Object.freeze({ at: 0.150, from: 0.12, to: 0.88, hands: [] }),
  turn:   Object.freeze({ at: 0.000, from: 0.04, to: 0.76, hands: [] }),
  bound:  Object.freeze({ at: 0.030, from: 0.02, to: 0.58, hands: [] }),
  boundR: Object.freeze({ at: 0.030, from: 0.02, to: 0.58, hands: [] }),
  back:   Object.freeze({ at: 0.000, from: 0.04, to: 0.78, hands: [] }),
});

const VAULT_ORDER = ['hand', 'kong', 'legs'];
const WALL_MAX_SIN = Math.sin((T.wallRunMaxAngleDeg * Math.PI) / 180); // sin(65 deg) ≈ 0.9063
const WALL_MIN_SIN = Math.sin((T.wallRunMinAngleDeg * Math.PI) / 180); // sin(15 deg) ≈ 0.2588
const DEFAULT_FOV = 58;
const GLIDE_FOV = 66;
const KICK_BACKFLIP_DUR = 0.56;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep01(u) {
  const c = clamp(u, 0, 1);
  return c * c * (3 - 2 * c);
}

function ease(rate, dt) {
  return 1 - Math.exp(-rate * dt);
}

export function makeParkour(hero, movement, world, input, eye, sound = null, opts = {}) {
  let water = opts.water || null;
  let hasBellTarget = opts.hasBellTarget || (() => false);
  let hasThrowTarget = opts.hasThrowTarget || (() => false);

  // Pre-allocated scratch vectors (zero per-frame allocations).
  const forwardDir = new THREE.Vector3(0, 0, -1);
  const vaultDir = new THREE.Vector3(0, 0, -1);
  const wallNormal = new THREE.Vector3(1, 0, 0);
  const wallTangent = new THREE.Vector3(0, 0, -1);
  const flipStartDir = new THREE.Vector3(0, 0, -1);
  const flipEndDir = new THREE.Vector3(0, 0, -1);
  const kickFaceDir = new THREE.Vector3(0, 0, -1);
  const evadeDir = new THREE.Vector3(0, 0, -1);
  const rollDir = new THREE.Vector3(0, 0, -1);
  const tmpHand = new THREE.Vector3();
  const tmpVec = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);

  // Telemetry counters
  const counters = {
    vaults: 0,
    wallRuns: 0,
    glides: 0,
    diveRolls: 0,
    evades: 0,
  };

  // Shared combat/parkour timers
  let combatLocked = false;
  let flyingKickTimer = 0;
  let evadeIframesTimer = 0;
  let mercyIframesTimer = 0;
  let evadeCooldownTimer = 0;

  // Vault state
  let vaultActive = false;
  let vaultStyle = 'hand';
  let lastVaultStyle = '';
  let vaultCycleIdx = 0;
  let vaultEdgeY = 0;
  let vaultStartY = 0;
  let vaultFarY = 0;
  let vaultClipTime = 0;
  let vaultClipRate = 1.25;
  let vaultGrabLift = 0;
  let vaultExitSpeed = T.sprintSpeed;
  let vaultCooldown = 0;

  // Wall-run & wall-backflip state
  let wallRunActive = false;
  let wallRunTimer = 0;
  let wallRunWallId = null;
  let wallRunSideSign = 1;
  let wallRunStepAccum = 0;
  let lastWallId = null;
  let sameWallLockTimer = 0;

  let wallFlipActive = false;
  let wallFlipTimer = 0;
  let wallFlipClipTime = 0;

  // Kick-off backflip finisher state (POLISH_PLAYBOOK.md §2)
  let kickBackflipActive = false;
  let kickBackflipTimer = 0;

  // High-drop fall-dive & dive-roll state
  let fallDiveActive = false;
  let diveRollActive = false;
  let diveRollTimer = 0;
  let diveRollSpeed = T.diveRollSpeed;

  // Monsoon wind-glide & ground-skim state
  let glideActive = false;
  let glideClock = 0;
  let airJumpHoldSec = 0;
  let skimming = false;
  let skimRippleAccum = 0;
  let inThermal = false;

  // Evade side-flip / forward bound state
  let evadeActive = false;
  let evadeTimer = 0;
  let evadeStyle = 'bound';
  let evadeBoundFlip = 0;
  let evadePreSpeed = T.runSpeed;

  function activeMode() {
    if (vaultActive) return 'vault';
    if (wallRunActive) return 'wallrun';
    if (diveRollActive) return 'dive';
    if (evadeActive) return 'evade';
    if (glideActive) return 'glide';
    if (kickBackflipActive) return 'backflip';
    if (wallFlipActive) return 'wallflip';
    if (fallDiveActive) return 'fall_dive';
    return 'none';
  }

  function ownsPhysics() {
    return vaultActive || wallRunActive || diveRollActive || evadeActive || glideActive;
  }

  function ownsClip() {
    return ownsPhysics() || wallFlipActive || kickBackflipActive || fallDiveActive;
  }

  function clearActiveParkour() {
    vaultActive = false;
    wallRunActive = false;
    wallFlipActive = false;
    kickBackflipActive = false;
    fallDiveActive = false;
    diveRollActive = false;
    evadeActive = false;
    if (glideActive) {
      glideActive = false;
      skimming = false;
      inThermal = false;
      eye?.setFov?.(DEFAULT_FOV);
    }
    hero.visualOffsetY = 0;
    hero.pitchTilt = 0;
    hero.rollBank = 0;
  }

  function pickNextVaultStyle(hint) {
    // Strictly cycle all 3 distinct vaults (hand -> kong -> legs -> hand) so consecutive vaults
    // never repeat the same style, honoring hint only when it matches the cycle start.
    if (!lastVaultStyle && hint && VAULT_ORDER.includes(hint)) {
      lastVaultStyle = hint;
      vaultCycleIdx = (VAULT_ORDER.indexOf(hint) + 1) % VAULT_ORDER.length;
      return hint;
    }
    let next = VAULT_ORDER[vaultCycleIdx % VAULT_ORDER.length];
    vaultCycleIdx = (vaultCycleIdx + 1) % VAULT_ORDER.length;
    if (next === lastVaultStyle) {
      next = VAULT_ORDER[vaultCycleIdx % VAULT_ORDER.length];
      vaultCycleIdx = (vaultCycleIdx + 1) % VAULT_ORDER.length;
    }
    lastVaultStyle = next;
    return next;
  }

  function computeForwardDir(out) {
    const hSpeed = Math.hypot(hero.vel.x, hero.vel.z);
    if (hSpeed > 0.5) {
      out.set(hero.vel.x / hSpeed, 0, hero.vel.z / hSpeed);
    } else if (movement.wishLen > 0.15) {
      out.copy(movement.wish).normalize();
    } else {
      out.copy(hero.facing);
      out.y = 0;
      if (out.lengthSq() < 1e-6) out.set(0, 0, -1);
      else out.normalize();
    }
    return out;
  }

  function tryStartVault() {
    if (vaultCooldown > 0 || !world?.findVault) return false;
    const hSpeed = movement.horizSpeed;
    if (movement.wishLen < 0.15) return false;

    computeForwardDir(forwardDir);
    const wishAlign = movement.wish.x * forwardDir.x + movement.wish.z * forwardDir.z;
    if (wishAlign < 0.45) return false;

    const info = world.findVault(hero.pos, forwardDir);
    if (!info) return false;

    const up = info.edgeY - hero.pos.y;
    if (up < T.vaultMinHeight || up > T.vaultMaxHeight) return false;
    if (typeof info.depth === 'number' && info.depth > T.vaultMaxDepth) return false;

    // Direction over the obstacle: prefer opposite of obstacle normal if valid, else forwardDir.
    if (info.normal && Math.hypot(info.normal.x, info.normal.z) > 0.2) {
      vaultDir.set(-info.normal.x, 0, -info.normal.z).normalize();
      if (vaultDir.dot(forwardDir) < 0.25) vaultDir.copy(forwardDir);
    } else {
      vaultDir.copy(forwardDir);
    }

    // Measure actual forward distance to the stone center so palm plant (`spec.at`) hits right on rim.
    let distToCenter = 1.65;
    if (info.center) {
      const dx = info.center.x - hero.pos.x;
      const dz = info.center.z - hero.pos.z;
      const proj = dx * vaultDir.x + dz * vaultDir.z;
      if (Number.isFinite(proj) && proj > 0.2) distToCenter = proj;
    }
    // Wait until within crisp takeoff reach (~2.25m). If physically wedged right against the face
    // (`<= 1.05m`) while pushing full-forward (`wishLen >= 0.45`), allow vaulting over from rest.
    if (distToCenter > 2.25) return false;
    const pressedAgainstFace = distToCenter <= 1.05 && movement.wishLen >= 0.45 && wishAlign >= 0.65;
    if (hSpeed < T.vaultMinSpeed && !pressedAgainstFace) return false;

    vaultStyle = pickNextVaultStyle(info.styleHint);
    const spec = TRICKS[vaultStyle];

    vaultActive = true;
    vaultEdgeY = info.edgeY;
    vaultStartY = hero.pos.y;
    vaultClipRate = 1.25;
    vaultGrabLift = 0;

    // Start clip so recorded palm contact (`spec.at`) lands precisely as Kavi reaches the stone rim.
    const waitToEdge = clamp(distToCenter / Math.max(8.5, hSpeed), 0.10, 0.22);
    vaultClipTime = Math.max(spec.from, spec.at - waitToEdge * vaultClipRate);

    vaultExitSpeed = Math.min(
      T.sprintSpeed + 4.0,
      Math.max(T.runSpeed, hSpeed) + T.vaultExitBoost,
    );

    // Sample actual landing elevation at both near-over distance and projected full vault exit
    // starting from high above (`edgeY + 4.0`) so uphill sloped ramps (e.g. Sanctuary V Spire Ascent)
    // are detected cleanly instead of tunneling beneath the rising ramp!
    const estDur = Math.max(0.18, (spec.to - vaultClipTime) / vaultClipRate);
    const estTravel = vaultExitSpeed * estDur;
    const farDist = typeof info.depth === 'number' ? info.depth + 0.9 : 1.9;
    const probeTopY = vaultEdgeY + 4.0;

    let bestFarY = vaultStartY;
    if (world.sampleGround) {
      const farX = hero.pos.x + vaultDir.x * farDist;
      const farZ = typeof info.overZ === 'number' ? info.overZ : hero.pos.z + vaultDir.z * farDist;
      const nearSample = world.sampleGround(farX, probeTopY, farZ);
      if (nearSample && nearSample.surface !== 'void') {
        bestFarY = nearSample.y;
      }
      const endX = hero.pos.x + vaultDir.x * estTravel;
      const endZ = hero.pos.z + vaultDir.z * estTravel;
      const endSample = world.sampleGround(endX, probeTopY, endZ);
      if (endSample && endSample.surface !== 'void') {
        bestFarY = Math.max(bestFarY, endSample.y);
      }
    }
    vaultFarY = Math.max(vaultStartY, bestFarY);

    hero.grounded = false;
    hero.state = 'vault';
    hero.facing.copy(vaultDir);
    hero.setClip(vaultStyle, { time: vaultClipTime, fade: 0.04, loop: false });
    flyingKickTimer = T.flyingKickWindow;
    movement._clearMantle();
    counters.vaults++;
    sound?.play?.('vault_whoosh');
    return true;
  }

  function stepVault(dt) {
    const spec = TRICKS[vaultStyle];
    vaultClipTime += dt * vaultClipRate;

    const totalClip = Math.max(0.1, spec.to - spec.from);
    const progress = clamp((vaultClipTime - spec.from) / totalClip, 0, 1);
    const apexProgress = clamp((spec.at - spec.from) / totalClip, 0.15, 0.85);

    // Horizontal carry smoothly ramps into the +2.0 m/s exit speed burst.
    const carrySpeed =
      vaultExitSpeed - T.vaultExitBoost * (1 - smoothstep01(progress));
    hero.vel.x = vaultDir.x * carrySpeed;
    hero.vel.z = vaultDir.z * carrySpeed;
    hero.pos.x += hero.vel.x * dt;
    hero.pos.z += hero.vel.z * dt;

    // Track live floor beneath current vault position (from high above so rising uphill ramps
    // always keep vaultFarY and hero.pos.y cleanly above the ramp surface).
    const liveFloor = world?.sampleGround?.(
      hero.pos.x,
      Math.max(vaultEdgeY, hero.pos.y) + 4.0,
      hero.pos.z,
    );
    if (liveFloor && liveFloor.surface !== 'void' && liveFloor.y > vaultFarY) {
      vaultFarY = liveFloor.y;
    }

    // Vertical arc carries Kavi cleanly UP AND OVER vaultEdgeY (and any rising uphill ramp!).
    // At spec.at (palm touch), root sits slightly below edgeY so hand rests flush on edgeY
    // while feet clear cleanly above the parapet (minFootY in hand/kong/legs is +0.58m above root).
    const palmRootY = vaultEdgeY - (vaultStyle === 'legs' ? 0.36 : vaultStyle === 'kong' ? 0.18 : 0.22);
    const overRootY = Math.max(vaultEdgeY + 0.22, vaultFarY + 0.35);
    const ontoTerrace = vaultFarY >= vaultEdgeY - 0.35;

    if (progress <= apexProgress) {
      const riseT = smoothstep01(progress / apexProgress);
      hero.pos.y = vaultStartY + (palmRootY - vaultStartY) * riseT;
      hero.vel.y = Math.max(2.5, (overRootY - vaultStartY) / Math.max(0.14, (apexProgress * totalClip) / vaultClipRate));
    } else if (progress <= apexProgress + 0.26) {
      const clearT = smoothstep01((progress - apexProgress) / 0.26);
      hero.pos.y = palmRootY + (overRootY - palmRootY) * clearT;
      hero.vel.y = 2.0;
    } else {
      const outSpan = Math.max(0.1, 1 - (apexProgress + 0.26));
      const outT = smoothstep01((progress - (apexProgress + 0.26)) / outSpan);
      const targetExitY = ontoTerrace ? vaultFarY : Math.max(vaultStartY + 0.35, vaultEdgeY - 0.45);
      hero.pos.y = overRootY + (targetExitY - overRootY) * outT;
      hero.vel.y = ontoTerrace ? 0 : -1.5;
    }

    // Never allow Kavi to dip below a rising uphill ramp floor during vault descent/exit.
    if (liveFloor && liveFloor.surface !== 'void' && liveFloor.y >= vaultStartY - 0.1) {
      if (hero.pos.y < liveFloor.y) {
        hero.pos.y = liveFloor.y;
        if (hero.vel.y < 0) hero.vel.y = 0;
      }
      hero.groundY = liveFloor.y;
      hero.groundSurface = liveFloor.surface;
    }

    // Palm-to-edge vertical grab offset: eased in over 0.20s, eased out over 0.33s.
    // Tightly clamped [-0.22, +0.36] so palm plants right on edgeY without EVER pulling body into stone!
    hero.setClip(vaultStyle, { time: vaultClipTime, fade: 0.04, loop: false });
    if (vaultClipTime <= spec.at + 0.07 && spec.hands.length > 0) {
      let minHandY = Infinity;
      for (let i = 0; i < spec.hands.length; i++) {
        hero.getHandWorldPos(spec.hands[i], tmpHand);
        const rawY = tmpHand.y - hero.visualOffsetY;
        if (rawY < minHandY) minHandY = rawY;
      }
      if (Number.isFinite(minHandY)) {
        vaultGrabLift = clamp(vaultEdgeY + 0.04 - minHandY, -0.22, 0.36);
      }
    }

    const secBeforeAt = (spec.at - vaultClipTime) / vaultClipRate;
    const secAfterAt = (vaultClipTime - spec.at) / vaultClipRate;
    const env =
      secBeforeAt > 0
        ? smoothstep01(1 - secBeforeAt / T.vaultGrabInSec)
        : smoothstep01(1 - secAfterAt / T.vaultGrabOutSec);
    hero.visualOffsetY = vaultGrabLift * env;
    hero.facing.lerp(vaultDir, ease(22, dt)).normalize();
    hero.state = 'vault';
    hero.pitchTilt = 0;
    hero.rollBank = 0;
    movement.airPeakY = Math.max(movement.airPeakY, hero.pos.y);

    if (vaultClipTime >= spec.to) {
      vaultActive = false;
      vaultCooldown = 0.06;
      hero.visualOffsetY = 0;

      // Clamp cleanly onto the actual landing floor so uphill vaults always exit ON TOP of ramps!
      const endFloor = world?.sampleGround?.(
        hero.pos.x,
        Math.max(vaultEdgeY, hero.pos.y) + 4.0,
        hero.pos.z,
      );
      let landedSolid = ontoTerrace;
      if (endFloor && endFloor.surface !== 'void' && endFloor.y >= vaultStartY - 0.35) {
        if (hero.pos.y <= endFloor.y + 0.12) {
          hero.pos.y = endFloor.y;
          landedSolid = true;
        }
        hero.groundY = endFloor.y;
        hero.groundSurface = endFloor.surface;
      }

      hero.vel.x = vaultDir.x * vaultExitSpeed;
      hero.vel.z = vaultDir.z * vaultExitSpeed;
      hero.vel.y = landedSolid ? 0 : Math.max(0.8, hero.vel.y);
      hero.grounded = landedSolid;
      flyingKickTimer = T.flyingKickWindow; // Full 0.45s Flying Kick window upon vault exit!
      movement.airPeakY = hero.pos.y;
    }
  }

  function tryStartWallRun() {
    if (!world?.findWallRun) return false;
    const hSpeed = movement.horizSpeed;
    const minSpeed = hero.grounded ? T.wallRunMinSpeed : Math.min(T.wallRunMinSpeed, 5.4);
    if (hSpeed < minSpeed || movement.wishLen < 0.15) return false;

    computeForwardDir(forwardDir);
    const info = world.findWallRun(hero.pos, forwardDir, hero.vel);
    if (!info || !info.normal) return false;

    // Same-wall lockout (0.45s) NEVER blocks the opposite wall!
    const wid = info.wallId ?? null;
    if (wid !== null && wid === lastWallId && sameWallLockTimer > 0) {
      return false;
    }

    const nx = info.normal.x;
    const nz = info.normal.z;
    const nLen = Math.hypot(nx, nz);
    if (nLen < 1e-4) return false;
    const unitNx = nx / nLen;
    const unitNz = nz / nLen;

    // Validate entry angle against wall (15°-65° approach or active inward steer while scraping along).
    const intoWall = -(forwardDir.x * unitNx + forwardDir.z * unitNz);
    const wishInto = -(movement.wish.x * unitNx + movement.wish.z * unitNz);
    if (intoWall > WALL_MAX_SIN) return false;
    if (intoWall < WALL_MIN_SIN && wishInto < 0.12) return false;
    if (intoWall < -0.22) return false;

    wallNormal.set(unitNx, 0, unitNz);
    // Tangent along wall matching hero's entry direction.
    wallTangent.set(-unitNz, 0, unitNx);
    if (wallTangent.x * forwardDir.x + wallTangent.z * forwardDir.z < 0) {
      wallTangent.negate();
    }
    // Outward lean sign: rightDir = tangent x UP = (-tangent.z, 0, tangent.x).
    // Positive rollBank tilts head toward +rightDir (away from wall when wall is on left).
    const rightDotNormal = wallNormal.x * -wallTangent.z + wallNormal.z * wallTangent.x;
    wallRunSideSign = rightDotNormal >= 0 ? 1 : -1;

    wallRunActive = true;
    wallRunTimer = 0;
    wallRunWallId = wid;
    wallRunStepAccum = 0;
    wallFlipActive = false;
    kickBackflipActive = false;
    fallDiveActive = false;

    // Push hero cleanly outside wall face (radius + 0.12m) and lift briskly onto wall plane!
    world?.collideHorizontal?.(hero.pos, T.radius + 0.12, T.height);
    const floorNow = world?.sampleGround?.(hero.pos.x, hero.pos.y + 0.4, hero.pos.z);
    if (floorNow && floorNow.surface !== 'void' && hero.pos.y < floorNow.y + 0.55) {
      hero.pos.y = floorNow.y + 0.55;
    }

    hero.grounded = false;
    hero.state = 'wallrun';
    hero.vel.x = wallTangent.x * T.wallRunSpeed;
    hero.vel.z = wallTangent.z * T.wallRunSpeed;
    hero.vel.y = clamp(Math.max(hero.vel.y * 0.5, 3.4), 2.4, 5.2);
    hero.facing.copy(wallTangent);
    hero.rollBank = wallRunSideSign * 0.40;
    hero.setClip('sprint', { fade: 0.06, rate: 1.3 });
    movement.airPeakY = hero.pos.y;
    movement._clearMantle();
    counters.wallRuns++;
    sound?.play?.('wall_run');
    return true;
  }

  function exitWallRun(withBackflip) {
    const exitedId = wallRunWallId;
    wallRunActive = false;
    wallRunWallId = null;
    lastWallId = exitedId;
    sameWallLockTimer = T.wallRunSameLockout;
    hero.rollBank = 0;

    if (withBackflip) {
      const carryAlong = T.wallRunSpeed * 0.72;
      hero.vel.x = wallNormal.x * T.wallFlipAwaySpeed + wallTangent.x * carryAlong;
      hero.vel.z = wallNormal.z * T.wallFlipAwaySpeed + wallTangent.z * carryAlong;
      hero.vel.y = T.wallFlipUpSpeed;
      hero.grounded = false;
      hero.airborneSec = 0;
      movement.airPeakY = hero.pos.y;

      // Wall-backflip (`off`): goes backwards off wall, then twists smoothly toward travel in 2nd half.
      wallFlipActive = true;
      wallFlipTimer = 0;
      wallFlipClipTime = TRICKS.off.from;
      flipStartDir.copy(wallNormal).negate();
      flipEndDir.set(hero.vel.x, 0, hero.vel.z);
      if (flipEndDir.lengthSq() > 1e-4) flipEndDir.normalize();
      else if (eye && typeof eye.yaw === 'number') {
        flipEndDir.set(-Math.sin(eye.yaw), 0, -Math.cos(eye.yaw)).normalize();
      } else {
        flipEndDir.copy(wallNormal);
      }

      flyingKickTimer = T.flyingKickWindow;
      hero.state = 'wallflip';
      hero.setClip('off', { time: wallFlipClipTime, fade: 0.04, loop: false });
      sound?.play?.('vault_whoosh');
    } else {
      hero.vel.x += wallNormal.x * 2.4;
      hero.vel.z += wallNormal.z * 2.4;
      hero.state = 'air';
    }
  }

  function stepWallRun(dt) {
    wallRunTimer += dt;

    // Pressing Space during wall-run fires the `off` wall-backflip (10.5 away + 12.5 up).
    if (movement._consumeJumpBuffer()) {
      exitWallRun(true);
      return;
    }

    // Check if steering sharply away from wall or duration expired.
    const steerAway = movement.wish.x * wallNormal.x + movement.wish.z * wallNormal.z;
    if (wallRunTimer >= T.wallRunMaxDur || steerAway > 0.58) {
      exitWallRun(false);
      return;
    }

    // Verify wall still continues beside hero.
    const probe = world?.findWallRun?.(hero.pos, wallTangent, hero.vel);
    if (!probe) {
      exitWallRun(false);
      return;
    }
    if (probe.normal) {
      wallNormal.set(probe.normal.x, 0, probe.normal.z).normalize();
      const prevTx = wallTangent.x;
      const prevTz = wallTangent.z;
      wallTangent.set(-wallNormal.z, 0, wallNormal.x);
      if (wallTangent.x * prevTx + wallTangent.z * prevTz < 0) {
        wallTangent.negate();
      }
      const rightDotNormal = wallNormal.x * -wallTangent.z + wallNormal.z * wallTangent.x;
      wallRunSideSign = rightDotNormal >= 0 ? 1 : -1;
    }

    hero.vel.x = wallTangent.x * T.wallRunSpeed;
    hero.vel.z = wallTangent.z * T.wallRunSpeed;
    hero.vel.y -= T.wallRunGravity * dt;

    hero.pos.x += hero.vel.x * dt;
    hero.pos.y += hero.vel.y * dt;
    hero.pos.z += hero.vel.z * dt;
    // Keep torso cleanly outside sandstone wall (radius + 0.12m) so shoulder never clips!
    world?.collideHorizontal?.(hero.pos, T.radius + 0.12, T.height);

    // Check void plane / deep water / lateral out-of-bounds during wall-run first.
    const floor = world?.sampleGround?.(hero.pos.x, hero.pos.y + 0.35, hero.pos.z);
    const voidCheck = movement.checkVoidHazard?.(floor);
    if (voidCheck?.void) {
      clearActiveParkour();
      movement.triggerVoidRecovery?.(voidCheck.isWater);
      return;
    }

    // Check ground touchdown while wall-running (after brief initial launch clearance).
    if (
      wallRunTimer > 0.12 &&
      floor &&
      floor.surface !== 'void' &&
      hero.pos.y <= floor.y + 0.04 &&
      hero.vel.y <= 0
    ) {
      hero.pos.y = floor.y;
      hero.vel.y = 0;
      hero.grounded = true;
      exitWallRun(false);
      return;
    }

    hero.facing.lerp(wallTangent, ease(22, dt)).normalize();
    hero.rollBank = wallRunSideSign * 0.40; // ~23 deg outward athletic bank with wall-side foot contact
    hero.pitchTilt = 0;
    hero.state = 'wallrun';
    hero.setClip('sprint', { fade: 0.06, rate: 1.3 });
    movement.airPeakY = Math.max(movement.airPeakY, hero.pos.y);

    wallRunStepAccum += dt;
    if (wallRunStepAccum >= 0.18) {
      wallRunStepAccum -= 0.18;
      sound?.play?.('wall_run');
    }
  }

  function stepWallFlipOverlay(dt) {
    if (!wallFlipActive) return;
    wallFlipTimer += dt;
    const spec = TRICKS.off;
    const progress = clamp(wallFlipTimer / T.wallFlipDur, 0, 1);
    wallFlipClipTime = spec.from + (spec.to - spec.from) * progress;

    // First half looks back off wall; second half twists smoothly toward travel direction.
    const turnBlend = smoothstep01((progress - 0.46) / 0.44);
    tmpVec.copy(flipStartDir).applyAxisAngle(upAxis, Math.PI * turnBlend);
    if (turnBlend > 0.5) {
      tmpVec.lerp(flipEndDir, (turnBlend - 0.5) * 2).normalize();
    }
    hero.facing.copy(tmpVec).normalize();
    hero.state = 'wallflip';
    hero.pitchTilt = 0;
    hero.rollBank = 0;
    hero.setClip('off', { time: wallFlipClipTime, fade: 0.04, loop: false });

    if (progress >= 1 || hero.grounded) {
      wallFlipActive = false;
    }
  }

  function stepKickBackflipOverlay(dt) {
    if (!kickBackflipActive) return;
    kickBackflipTimer += dt;
    const spec = TRICKS.back;
    const progress = clamp(kickBackflipTimer / KICK_BACKFLIP_DUR, 0, 1);
    const clipT = spec.from + (spec.to - spec.from) * progress;

    hero.facing.lerp(kickFaceDir, ease(20, dt)).normalize();
    hero.state = 'backflip';
    hero.pitchTilt = 0;
    hero.rollBank = 0;
    hero.setClip('back', { time: clipT, fade: 0.04, loop: false });

    if (progress >= 1 || (kickBackflipTimer > 0.14 && hero.grounded)) {
      kickBackflipActive = false;
    }
  }

  function startDiveRoll(landingHorizSpeed, surface) {
    diveRollActive = true;
    fallDiveActive = false;
    diveRollTimer = T.diveRollDur;
    diveRollSpeed = Math.max(landingHorizSpeed, T.diveRollSpeed);

    computeForwardDir(rollDir);
    hero.vel.x = rollDir.x * diveRollSpeed;
    hero.vel.z = rollDir.z * diveRollSpeed;
    hero.vel.y = 0;
    hero.grounded = true;
    hero.facing.copy(rollDir);
    hero.pitchTilt = 0;
    hero.rollBank = 0;
    hero.state = 'dive';
    hero.setClip('dive', { time: TRICKS.dive.at, fade: 0.04, loop: false });

    counters.diveRolls++;
    sound?.play?.('dive_roll');
    if (surface === 'water') {
      water?.addRipple?.(hero.pos.x, hero.pos.z, 1.0);
    }
  }

  function stepDiveRoll(dt) {
    diveRollTimer -= dt;

    // Jump-cancelable into 1.25x spring leap during the final 0.20s of the dive-roll!
    if (diveRollTimer <= T.diveSpringWindow && movement._consumeJumpBuffer()) {
      diveRollActive = false;
      hero.vel.x = rollDir.x * Math.min(T.sprintSpeed + 3.0, diveRollSpeed * 1.10);
      hero.vel.z = rollDir.z * Math.min(T.sprintSpeed + 3.0, diveRollSpeed * 1.10);
      movement.launchJump(T.diveSpringMult);
      flyingKickTimer = T.flyingKickWindow;
      hero.state = 'air';
      hero.setClip('bound', { fade: 0.05, loop: false });
      sound?.play?.('vault_whoosh');
      return;
    }

    // Gentle steering during roll while preserving 12.0 m/s momentum.
    if (movement.wishLen > 0.2) {
      rollDir.lerp(movement.wish, ease(4, dt)).normalize();
    }
    hero.vel.x = rollDir.x * diveRollSpeed;
    hero.vel.z = rollDir.z * diveRollSpeed;
    hero.pos.x += hero.vel.x * dt;
    hero.pos.z += hero.vel.z * dt;
    world?.collideHorizontal?.(hero.pos, T.radius, T.height);

    const floor = world?.sampleGround?.(hero.pos.x, hero.pos.y + 0.5, hero.pos.z);
    if (floor && floor.surface !== 'void' && hero.pos.y <= floor.y + T.stepDownSnap) {
      hero.pos.y = floor.y;
      hero.groundY = floor.y;
      hero.groundSurface = floor.surface;
      hero.grounded = true;
    } else {
      hero.grounded = false;
      diveRollActive = false;
      return;
    }

    const progress = clamp(1 - diveRollTimer / T.diveRollDur, 0, 1);
    const clipT = TRICKS.dive.at + (TRICKS.dive.to - TRICKS.dive.at) * progress;
    hero.facing.copy(rollDir);
    hero.state = 'dive';
    hero.setClip('dive', { time: clipT, fade: 0.04, loop: false });

    if (diveRollTimer <= 0) {
      diveRollActive = false;
      hero.state = 'sprint';
    }
  }

  function tryStartGlide(dt) {
    if (hero.grounded) {
      airJumpHoldSec = 0;
      return false;
    }
    if (input?.held?.jump) {
      airJumpHoldSec += dt;
    } else {
      airJumpHoldSec = 0;
    }

    const thermalLift = world?.getThermal?.(hero.pos) || 0;
    const holdTrigger = airJumpHoldSec > T.glideHoldSec && hero.vel.y < 4.5;
    const thermalTrigger = thermalLift > 0 && hero.airborneSec > 0.04;
    if (!holdTrigger && !thermalTrigger) return false;

    glideActive = true;
    fallDiveActive = false;
    wallFlipActive = false;
    kickBackflipActive = false;
    glideClock = 0;
    inThermal = thermalLift > 0;
    skimming = false;
    skimRippleAccum = 0;

    // Ensure crisp entry heading & cruise velocity.
    computeForwardDir(forwardDir);
    hero.facing.copy(forwardDir);
    const hSpeed = Math.max(T.glideCruiseSpeed * 0.85, movement.horizSpeed);
    hero.vel.x = forwardDir.x * hSpeed;
    hero.vel.z = forwardDir.z * hSpeed;

    hero.state = 'glide';
    hero.setClip('wind_glide', { fade: 0.10, rate: 1.45, loop: true });
    eye?.setFov?.(GLIDE_FOV);
    counters.glides++;
    sound?.play?.('wind_glide');
    return true;
  }

  function stepGlide(dt) {
    glideClock += dt;
    const thermalLift = world?.getThermal?.(hero.pos) || 0;
    inThermal = thermalLift > 0;

    // Exit glide when Space released outside thermal.
    if (!input?.held?.jump && !inThermal) {
      glideActive = false;
      skimming = false;
      flyingKickTimer = T.flyingKickWindow;
      hero.pitchTilt = 0;
      hero.rollBank = 0;
      eye?.setFov?.(DEFAULT_FOV);
      return;
    }

    // Steer heading smoothly with graceful wing banking + subtle monsoon air-current oscillation.
    let bankTarget = Math.sin(glideClock * 3.1) * (inThermal ? 0.18 : 0.11);
    if (movement.wishLen > 0.12) {
      const crossY = hero.facing.x * movement.wish.z - hero.facing.z * movement.wish.x;
      bankTarget = clamp(bankTarget - crossY * 0.72, -0.58, 0.58);
      hero.facing.lerp(movement.wish, ease(3.4, dt)).normalize();
    }

    // Sample ground clearance for Ground-Skim bonus (0.9 - 2.4m above stone/water -> +4.5 m/s).
    const floor = world?.sampleGround?.(hero.pos.x, hero.pos.y + 0.3, hero.pos.z);
    const groundY = floor ? floor.y : -999;
    const groundSurf = floor ? floor.surface : 'void';
    hero.groundY = groundY;
    hero.groundSurface = groundSurf;
    const heightAbove = hero.pos.y - groundY;

    const brakingBack =
      movement.wishLen > 0.25 &&
      movement.wish.x * hero.facing.x + movement.wish.z * hero.facing.z < -0.5;

    skimming =
      !inThermal &&
      groundSurf !== 'void' &&
      heightAbove >= T.skimMinHeight &&
      heightAbove <= T.skimMaxHeight &&
      !brakingBack;

    // Pitch-down dive up to 24 m/s when angling camera downward and pushing forward.
    const camPitch = eye?.pitch ?? 0;
    const divingDown = !inThermal && !skimming && camPitch > 0.30 && movement.moveInput.y > 0.55;
    const diveFrac = divingDown ? clamp((camPitch - 0.30) / 0.55, 0, 1) : 0;

    let targetSpeed = T.glideCruiseSpeed;
    let targetVy = -T.glideMaxSink; // 15.5 / 3.2 = 4.84375:1 exact glide ratio

    if (divingDown) {
      targetSpeed = T.glideCruiseSpeed + (T.glideDiveSpeed - T.glideCruiseSpeed) * diveFrac;
      targetVy = -(T.glideMaxSink + 3.6 * diveFrac);
    } else if (skimming) {
      targetSpeed = T.glideCruiseSpeed + T.skimSpeedBoost; // 15.5 + 4.5 = 20.0 m/s
      targetVy = clamp((1.45 - heightAbove) * 2.2, -1.2, 1.4);
      skimRippleAccum += dt;
      if (skimRippleAccum >= 0.11) {
        skimRippleAccum = 0;
        water?.addRipple?.(hero.pos.x, hero.pos.z, 0.38);
      }
    }

    const curH = Math.hypot(hero.vel.x, hero.vel.z);
    const nextH = curH + (targetSpeed - curH) * ease(skimming ? 4.5 : divingDown ? 3.8 : 3.0, dt);
    hero.vel.x = hero.facing.x * nextH;
    hero.vel.z = hero.facing.z * nextH;

    if (inThermal) {
      // Golden thermal lifts smoothly toward +11.5 m/s, following world.js topY taper cleanly.
      const targetThermalVy = Math.min(T.thermalTargetVy, Math.max(4.0, thermalLift));
      const liftRate = Math.max(6.0, thermalLift * 0.55);
      hero.vel.y += (targetThermalVy - hero.vel.y) * ease(liftRate, dt);
    } else {
      hero.vel.y += (targetVy - hero.vel.y) * ease(7.5, dt);
    }

    hero.pos.x += hero.vel.x * dt;
    hero.pos.y += hero.vel.y * dt;
    hero.pos.z += hero.vel.z * dt;
    world?.collideHorizontal?.(hero.pos, T.radius, T.height);

    // Re-sample ground at post-step position and enforce void-plane / deep-water / lateral-OOB guards
    // immediately so players can never glide under or around locked sanctuaries!
    const postFloor = world?.sampleGround?.(hero.pos.x, hero.pos.y + 0.3, hero.pos.z);
    const postGroundY = postFloor ? postFloor.y : -999;
    const postGroundSurf = postFloor ? postFloor.surface : 'void';
    hero.groundY = postGroundY;
    hero.groundSurface = postGroundSurf;

    const voidCheck = movement.checkVoidHazard?.(postFloor);
    if (voidCheck?.void) {
      clearActiveParkour();
      movement.triggerVoidRecovery?.(voidCheck.isWater);
      return;
    }

    // Check ground landing while gliding.
    if (postGroundSurf !== 'void' && hero.pos.y <= postGroundY + 0.06 && hero.vel.y <= 0) {
      hero.pos.y = postGroundY;
      hero.vel.y = 0;
      hero.grounded = true;
      glideActive = false;
      skimming = false;
      inThermal = false;
      hero.pitchTilt = 0;
      hero.rollBank = 0;
      eye?.setFov?.(DEFAULT_FOV);
      movement.airPeakY = hero.pos.y;
      sound?.play?.('land_light');
      if (postGroundSurf === 'water') {
        water?.addRipple?.(hero.pos.x, hero.pos.z, 0.75);
      }
      return;
    }

    hero.grounded = false;
    hero.airborneSec += dt;
    movement.airPeakY = hero.pos.y; // Controlled glide resets free-fall drop height.
    const draftWave = Math.cos(glideClock * 2.4) * 0.07;
    hero.rollBank = bankTarget;
    hero.pitchTilt = (inThermal ? -0.18 : 0.04 + diveFrac * 0.28) + draftWave;
    hero.state = 'glide';
    hero.setClip('wind_glide', { fade: 0.10, rate: inThermal ? 1.65 : 1.35, loop: true });
    flyingKickTimer = Math.max(flyingKickTimer, 0.25); // Striking out of glide triggers Flying Kick!
  }

  function tryStartEvade() {
    if (evadeCooldownTimer > 0) return false;
    // Contextual priority: Bell ritual > 2-Person Throw > Evade Dash.
    if (hasBellTarget() || hasThrowTarget()) return false;
    if (!input?.take?.('action')) return false;

    if (movement.wishLen > 0.15) {
      evadeDir.copy(movement.wish).normalize();
    } else {
      evadeDir.copy(hero.facing);
      evadeDir.y = 0;
      if (evadeDir.lengthSq() < 1e-6) evadeDir.set(0, 0, -1);
      else evadeDir.normalize();
    }

    const sideways = Math.abs(movement.moveInput.x) > Math.abs(movement.moveInput.y) * 0.7;
    if (sideways) {
      evadeStyle = 'turn';
    } else {
      evadeBoundFlip = 1 - evadeBoundFlip;
      evadeStyle = evadeBoundFlip ? 'bound' : 'boundR';
    }

    evadePreSpeed = Math.max(T.runSpeed, movement.horizSpeed);
    evadeActive = true;
    evadeTimer = T.evadeDur;
    evadeIframesTimer = T.evadeIframes;
    evadeCooldownTimer = T.evadeCooldown;

    hero.vel.x = evadeDir.x * T.evadeSpeed;
    hero.vel.z = evadeDir.z * T.evadeSpeed;
    if (!hero.grounded) hero.vel.y = Math.max(hero.vel.y, 1.5);
    hero.facing.copy(evadeDir);
    hero.state = 'evade';
    hero.setClip(evadeStyle, { time: TRICKS[evadeStyle].from, fade: 0.04, loop: false });

    counters.evades++;
    sound?.play?.('vault_whoosh');
    return true;
  }

  function stepEvade(dt) {
    evadeTimer -= dt;
    const progress = clamp(1 - evadeTimer / T.evadeDur, 0, 1);
    const spec = TRICKS[evadeStyle];
    const clipT = spec.from + (spec.to - spec.from) * progress;

    hero.vel.x = evadeDir.x * T.evadeSpeed;
    hero.vel.z = evadeDir.z * T.evadeSpeed;
    hero.pos.x += hero.vel.x * dt;
    hero.pos.z += hero.vel.z * dt;
    if (!hero.grounded) {
      hero.vel.y -= T.gravityFall * 0.35 * dt;
      hero.pos.y += hero.vel.y * dt;
    }

    world?.collideHorizontal?.(hero.pos, T.radius, T.height);

    const floor = world?.sampleGround?.(hero.pos.x, hero.pos.y + 0.5, hero.pos.z);
    if (floor && floor.surface !== 'void' && hero.pos.y <= floor.y + T.stepDownSnap && hero.vel.y <= 0) {
      hero.pos.y = floor.y;
      hero.vel.y = 0;
      hero.grounded = true;
      hero.groundY = floor.y;
      hero.groundSurface = floor.surface;
    }

    hero.facing.copy(evadeDir);
    hero.state = 'evade';
    hero.setClip(evadeStyle, { time: clipT, fade: 0.04, loop: false });

    if (evadeTimer <= 0) {
      evadeActive = false;
      // Zero speed loss on exit: preserve sprint/run momentum seamlessly.
      const exitSpeed = Math.min(T.sprintSpeed, evadePreSpeed);
      hero.vel.x = evadeDir.x * exitSpeed;
      hero.vel.z = evadeDir.z * exitSpeed;
      hero.state = hero.grounded ? 'sprint' : 'air';
    }
  }

  function updateFallDiveState() {
    if (hero.grounded || ownsPhysics() || wallFlipActive || kickBackflipActive) {
      fallDiveActive = false;
      return;
    }
    const hSpeed = movement.horizSpeed;
    const dropSoFar = movement.airPeakY - hero.pos.y;
    const predictedDrop = movement.airPeakY - hero.groundY;
    if (
      hero.vel.y < -6.0 &&
      hSpeed >= T.diveMinHorizSpeed &&
      (dropSoFar >= T.diveMinDrop || predictedDrop >= T.diveMinDrop)
    ) {
      fallDiveActive = true;
      hero.state = 'fall_dive';
      // Streamlined head-first descent using the recorded `dive` approach (0.22 -> 0.60)
      // so Kavi flows naturally into the hands-first shoulder roll (0.72 -> 1.56) on touchdown!
      const steep = clamp(Math.atan2(-hero.vel.y, Math.max(1, hSpeed)) / 1.25, 0, 1);
      const diveApproachT = 0.22 + 0.36 * steep;
      hero.pitchTilt = 0.06 * steep;
      hero.rollBank = 0;
      hero.setClip('dive', { time: diveApproachT, fade: 0.08, loop: false });
    } else {
      fallDiveActive = false;
    }
  }

  // Register tight zero-frame callbacks into movement.js.
  movement.setParkourHook({
    ownsPhysics,
    ownsClip,
    shouldSuppressMantle() {
      if (vaultCooldown > 0 || !world?.findVault) return false;
      if (movement.horizSpeed < T.vaultMinSpeed) return false;
      computeForwardDir(forwardDir);
      const info = world.findVault(hero.pos, forwardDir);
      if (!info) return false;
      const up = info.edgeY - hero.pos.y;
      return up >= T.vaultMinHeight && up <= T.vaultMaxHeight;
    },
    onLand(dropHeight, landingHorizSpeed, surface) {
      wallFlipActive = false;
      kickBackflipActive = false;
      fallDiveActive = false;
      if (!glideActive && dropHeight >= T.diveMinDrop && landingHorizSpeed >= T.diveMinHorizSpeed) {
        startDiveRoll(landingHorizSpeed, surface);
        return true;
      }
      return false;
    },
    onVoidRecovery() {
      clearActiveParkour();
    },
  });

  const parkour = {
    TRICKS,
    counters,

    get mode() {
      return activeMode();
    },
    get isVaulting() {
      return vaultActive;
    },
    get isWallRunning() {
      return wallRunActive;
    },
    get isGliding() {
      return glideActive;
    },
    get isSkimming() {
      return skimming;
    },
    get isInThermal() {
      return inThermal;
    },
    get isDiveRolling() {
      return diveRollActive;
    },
    get isEvading() {
      return evadeActive;
    },
    get isBackflipping() {
      return kickBackflipActive;
    },
    get lastVaultStyle() {
      return lastVaultStyle;
    },
    get flyingKickReady() {
      return flyingKickTimer > 0 || glideActive || vaultActive || wallFlipActive || kickBackflipActive;
    },
    set flyingKickReady(val) {
      if (!val) flyingKickTimer = 0;
      else if (typeof val === 'number') flyingKickTimer = Math.max(0, val);
      else flyingKickTimer = T.flyingKickWindow;
    },
    get isCombatLocked() {
      return combatLocked || hero.inCombatBlow;
    },
    set isCombatLocked(flag) {
      combatLocked = Boolean(flag);
      movement.setCombatLocked(combatLocked);
      if (combatLocked) clearActiveParkour();
    },

    setCombatLocked(flag) {
      parkour.isCombatLocked = flag;
    },

    setWater(waterSystem) {
      water = waterSystem || null;
      movement.setWater(waterSystem);
    },

    setActionGuards({ hasBellTarget: bellFn, hasThrowTarget: throwFn } = {}) {
      if (typeof bellFn === 'function') hasBellTarget = bellFn;
      if (typeof throwFn === 'function') hasThrowTarget = throwFn;
    },

    // Called by combat.js on Strike press: returns true if a Parkour Flying Kick should launch!
    consumeFlyingKick() {
      if (flyingKickTimer <= 0 && !glideActive && !vaultActive && !wallFlipActive && !kickBackflipActive) {
        return false;
      }
      flyingKickTimer = 0;
      if (glideActive) {
        glideActive = false;
        skimming = false;
        inThermal = false;
        hero.pitchTilt = 0;
        hero.rollBank = 0;
        eye?.setFov?.(DEFAULT_FOV);
      }
      vaultActive = false;
      wallFlipActive = false;
      kickBackflipActive = false;
      hero.visualOffsetY = 0;
      return true;
    },

    // Kick-Off Backflip Finisher (POLISH_PLAYBOOK.md §2): called by combat.js on Space/Shift
    // within 0.18s of landing a heavy kick / flying kick on a surviving foe.
    // Launches 6.5 m/s backward + 4.0 m/s upward while playing `back` clip and landing facing enemy!
    triggerKickOffBackflip(awayDir = null) {
      if (movement.isRespawning) return false;
      clearActiveParkour();
      combatLocked = false;
      movement.setCombatLocked(false);

      if (awayDir && (Number.isFinite(awayDir.x) || Number.isFinite(awayDir.z))) {
        tmpVec.set(awayDir.x || 0, 0, awayDir.z || 0);
        if (tmpVec.lengthSq() > 1e-5) tmpVec.normalize();
        else tmpVec.copy(hero.facing).negate();
      } else {
        tmpVec.copy(hero.facing).negate();
      }
      tmpVec.y = 0;
      if (tmpVec.lengthSq() < 1e-5) tmpVec.set(0, 0, 1);
      else tmpVec.normalize();

      // Face back toward the enemy while vaulting cleanly backward off their chest!
      kickFaceDir.copy(tmpVec).negate();
      hero.facing.copy(kickFaceDir);
      hero.vel.set(tmpVec.x * 6.5, 4.0, tmpVec.z * 6.5);
      hero.grounded = false;
      hero.airborneSec = 0;
      movement.airPeakY = hero.pos.y;

      kickBackflipActive = true;
      kickBackflipTimer = 0;
      evadeIframesTimer = Math.max(evadeIframesTimer, 0.28);
      flyingKickTimer = T.flyingKickWindow;
      hero.state = 'backflip';
      hero.setClip('back', { time: TRICKS.back.from, fade: 0.04, loop: false });
      sound?.play?.('vault_whoosh');
      return true;
    },

    // True during evade i-frames (0.18s) or post-hit mercy i-frames.
    isInvulnerable() {
      return evadeIframesTimer > 0 || mercyIframesTimer > 0;
    },

    grantInvulnerability(sec) {
      if (sec > 0) mercyIframesTimer = Math.max(mercyIframesTimer, sec);
    },

    // External impulse from combat hits / knockbacks / deflect pushbacks.
    applyExternalImpulse(vx, vy, vz) {
      if (wallRunActive) exitWallRun(false);
      if (glideActive || vaultActive || diveRollActive) clearActiveParkour();
      movement.applyExternalImpulse(vx, vy, vz);
    },

    reset(opts = {}) {
      clearActiveParkour();
      combatLocked = false;
      flyingKickTimer = 0;
      evadeIframesTimer = 0;
      mercyIframesTimer = 0;
      evadeCooldownTimer = 0;
      vaultCooldown = 0;
      if (opts?.full) {
        lastVaultStyle = '';
        vaultCycleIdx = 0;
      }
      lastWallId = null;
      sameWallLockTimer = 0;
      airJumpHoldSec = 0;
      glideClock = 0;
      counters.vaults = 0;
      counters.wallRuns = 0;
      counters.glides = 0;
      counters.diveRolls = 0;
      counters.evades = 0;
    },

    // Fixed-step parkour update (1/60s). Coordinates cleanly in either call order with movement.step.
    step(dt) {
      const safeDt = Math.max(0, Math.min(0.05, Number(dt) || 0));
      if (safeDt <= 0) return;

      const movementAlreadyIntegrated = movement._consumeMovementIntegrated();

      // Advance shared timers every fixed step.
      if (flyingKickTimer > 0) flyingKickTimer = Math.max(0, flyingKickTimer - safeDt);
      if (evadeIframesTimer > 0) evadeIframesTimer = Math.max(0, evadeIframesTimer - safeDt);
      if (mercyIframesTimer > 0) mercyIframesTimer = Math.max(0, mercyIframesTimer - safeDt);
      if (evadeCooldownTimer > 0) evadeCooldownTimer = Math.max(0, evadeCooldownTimer - safeDt);
      if (sameWallLockTimer > 0) sameWallLockTimer = Math.max(0, sameWallLockTimer - safeDt);
      if (vaultCooldown > 0) vaultCooldown = Math.max(0, vaultCooldown - safeDt);

      if (movement.isRespawning || combatLocked || hero.inCombatBlow) {
        if (ownsPhysics()) clearActiveParkour();
        return;
      }

      // Active exclusive parkour maneuvers own position integration on this tick.
      if (ownsPhysics()) {
        movement._claimParkourStep(safeDt);

        if (vaultActive) stepVault(safeDt);
        else if (wallRunActive) stepWallRun(safeDt);
        else if (diveRollActive) stepDiveRoll(safeDt);
        else if (evadeActive) stepEvade(safeDt);
        else if (glideActive) stepGlide(safeDt);
        return;
      }

      // When parkour.step runs before movement.step, refresh wish without advancing jump timers.
      if (!movementAlreadyIntegrated) {
        movement.syncWish?.();
      }

      // Check parkour entry triggers cleanly (priority: Evade -> Auto-Vault -> Wall-Run -> Wind-Glide).
      const triggered =
        tryStartEvade() || tryStartVault() || tryStartWallRun() || tryStartGlide(safeDt);

      if (triggered) {
        // If parkour.step ran before movement.step, step the newly triggered maneuver right away.
        if (!movementAlreadyIntegrated) {
          movement._claimParkourStep(safeDt);
          if (vaultActive) stepVault(safeDt);
          else if (wallRunActive) stepWallRun(safeDt);
          else if (diveRollActive) stepDiveRoll(safeDt);
          else if (evadeActive) stepEvade(safeDt);
          else if (glideActive) stepGlide(safeDt);
        }
        return;
      }

      // Update non-exclusive aerial overlays (wall-backflip twist, kick-off backflip, fall-dive).
      stepWallFlipOverlay(safeDt);
      stepKickBackflipOverlay(safeDt);
      updateFallDiveState();
    },
  };

  return parkour;
}
