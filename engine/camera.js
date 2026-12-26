// Wall-colliding 3rd-person follow camera with side-angle duel framing,
// trauma screen shake (honoring prefers-reduced-motion), and cinematic shot override.
//
// Usage:
//   const eye = makeCamera(cam, { ray: (from, dir, far) => hitDist });
//   eye.turn(dx, dy);
//   eye.setDuel(heroPos, enemyPos, weight);   // side-angle framing so back never hides blows
//   eye.setShot(pos, target, fov);            // cinematic override; clearShot() to return
//   eye.follow(heroPos, heroVel, dt);

import * as THREE from 'three';

function ease(rate, dt) {
  return 1 - Math.exp(-rate * dt);
}

export function makeCamera(
  cam,
  {
    ray = (_from, _dir, far) => far,
    far = 4.8,
    up = 1.65,
    side = 0.45,
    ahead = 0.04,
    fov = cam.fov || 58,
    calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false,
  } = {},
) {
  // Pre-allocated scratch vectors — zero per-frame allocations inside follow().
  const anchor = new THREE.Vector3();
  const target = new THREE.Vector3();
  const lookPoint = new THREE.Vector3();
  const orbitDir = new THREE.Vector3();
  const across = new THREE.Vector3();
  const walkOut = new THREE.Vector3();

  const duelHero = new THREE.Vector3();
  const duelEnemy = new THREE.Vector3();
  const duelAxis = new THREE.Vector3();
  const duelPerp = new THREE.Vector3();
  const duelDir = new THREE.Vector3();

  const shotPos = new THREE.Vector3();
  const shotTarget = new THREE.Vector3();
  const shotCurrentTarget = new THREE.Vector3();

  let dist = far;
  let trauma = 0;
  let clock = 0;
  let first = true;
  const baseFov = fov;
  let smoothFov = fov;
  let wantFov = fov;
  let isCalm = Boolean(calm);

  // Smooth damped FOV impulse (e.g. deflect -2.5 deg, throw +3.5 deg).
  let pulseOffset = 0;
  let pulseGoal = 0;
  let pulseHold = 0;
  let pulseRecover = 0.16;

  let duelWant = 0;
  let duelBlend = 0;
  let duelSideSign = 1;

  let shotActive = false;
  let shotSnap = false;
  let shotRate = 8;
  let shotFov = fov;

  const eye = {
    yaw: 0,
    pitch: 0.16,
    far,
    low: -1.05,
    high: 1.2,

    turn(dx, dy) {
      eye.yaw -= dx;
      eye.pitch = Math.min(eye.high, Math.max(eye.low, eye.pitch + dy));
    },

    setCalm(flag) {
      isCalm = Boolean(flag);
      if (isCalm) {
        trauma = 0;
        pulseOffset = 0;
        pulseGoal = 0;
        pulseHold = 0;
      }
    },

    shake(amount) {
      if (!isCalm && amount > 0) {
        trauma = Math.min(1, trauma + amount);
      }
    },

    // Snap camera immediately on next follow() (after teleports, respawns, or sanctuary skips).
    cut() {
      first = true;
    },

    // Adjust gameplay FOV smoothly (e.g. wider lens during wind-glide).
    setFov(nextFov) {
      if (Number.isFinite(nextFov) && nextFov > 20 && nextFov < 110) {
        wantFov = nextFov;
      }
    },

    // Brief damped FOV punch (deflect -2.5 deg, throw +3.5 deg); auto-disabled under reduced motion.
    pulseFov(deltaDeg, holdSec = 0.08, recoverSec = 0.16) {
      if (isCalm || !Number.isFinite(deltaDeg) || deltaDeg === 0) return;
      pulseGoal = Math.max(-12, Math.min(12, deltaDeg));
      pulseHold = Math.max(0, Number.isFinite(holdSec) ? holdSec : 0.08);
      pulseRecover = Math.max(0.04, Number.isFinite(recoverSec) ? recoverSec : 0.16);
    },

    // Side-angle duel framing so the hero's back never conceals strikes or deflects.
    // Pass null or weight=0 to ease smoothly back to standard follow framing.
    setDuel(heroPos, enemyPos, weight = 1) {
      if (!heroPos || !enemyPos || weight <= 0) {
        duelWant = 0;
        return;
      }
      duelHero.copy(heroPos);
      duelEnemy.copy(enemyPos);
      duelWant = Math.min(1, Math.max(0, weight));
    },

    // Cinematic camera override (opening sweep, bell ritual, dawn spire reveal).
    // Pass pos=null to exit shot mode.
    setShot(pos, targetPos, nextFov = baseFov, { snap = false, rate = 8 } = {}) {
      if (!pos || !targetPos) {
        eye.clearShot({ snap });
        return;
      }
      shotPos.copy(pos);
      shotTarget.copy(targetPos);
      shotFov = Number.isFinite(nextFov) ? nextFov : baseFov;
      shotRate = rate;
      shotSnap = snap || !shotActive;
      shotActive = true;
    },

    clearShot({ snap = false } = {}) {
      shotActive = false;
      wantFov = baseFov;
      if (snap) first = true;
    },

    // Convert 2D stick/WASD input { x: right, y: forward } into world XZ movement vector.
    walk(moveVec) {
      const s = Math.sin(eye.yaw);
      const c = Math.cos(eye.yaw);
      return walkOut.set(
        moveVec.x * c - moveVec.y * s,
        0,
        -moveVec.x * s - moveVec.y * c,
      );
    },

    follow(heroPos, heroVel, dt) {
      clock += dt;

      if (shotActive) {
        const k = shotSnap ? 1 : ease(shotRate, dt);
        if (shotSnap) {
          cam.position.copy(shotPos);
          shotCurrentTarget.copy(shotTarget);
          shotSnap = false;
        } else {
          cam.position.lerp(shotPos, k);
          shotCurrentTarget.lerp(shotTarget, k);
        }
        lookPoint.copy(shotCurrentTarget);
        cam.lookAt(lookPoint);

        if (Math.abs(cam.fov - shotFov) > 0.05) {
          cam.fov += (shotFov - cam.fov) * k;
          cam.updateProjectionMatrix();
        }
        applyTrauma(dt);
        return;
      }

      // Smoothly update duel framing blend.
      duelBlend += (duelWant - duelBlend) * ease(7, dt);
      if (duelBlend < 0.001) duelBlend = 0;

      // Portrait screens (aspect < 0.75) pull back +1.2m and aim slightly lower so Kavi sits
      // comfortably in the upper-middle third (42-54% Y), completely above the lower 30% touch zone.
      const portrait = cam.aspect > 0 && cam.aspect < 0.75;
      const portraitPull = portrait ? 1.25 : 0;
      const portraitTargetDrop = portrait ? 0.62 : 0;

      // Desired anchor point above hero, slightly leading velocity.
      target.copy(heroPos).addScaledVector(heroVel, isCalm ? 0 : ahead);
      target.y += up - portraitTargetDrop;

      // Shift look target partway toward the duel opponent so both fighters sit clearly in frame.
      let duelValid = false;
      if (duelBlend > 0) {
        duelAxis.subVectors(duelEnemy, duelHero);
        duelAxis.y = 0;
        const sep = duelAxis.length();
        if (sep > 0.25) {
          duelValid = true;
          duelAxis.divideScalar(sep);
          const midShift = Math.min(2.4, sep * 0.34) * duelBlend;
          target.addScaledVector(duelAxis, midShift);
        }
      }

      if (first || anchor.distanceTo(target) > 14) {
        anchor.copy(target);
        dist = eye.far + portraitPull;
        first = false;
      } else {
        anchor.lerp(target, ease(16, dt));
      }

      // Base orbit vector from yaw and pitch.
      const cosPitch = Math.cos(eye.pitch);
      orbitDir.set(
        Math.sin(eye.yaw) * cosPitch,
        Math.sin(eye.pitch),
        Math.cos(eye.yaw) * cosPitch,
      );

      // Blend orbit vector toward a crisp ~42-degree side angle during melee duels.
      let activeFar = eye.far + portraitPull;
      if (duelValid) {
        duelPerp.set(-duelAxis.z, 0, duelAxis.x);
        const sideDot = orbitDir.x * duelPerp.x + orbitDir.z * duelPerp.z;
        // Small hysteresis keeps camera from flipping back and forth across 0.
        if (sideDot > 0.12) duelSideSign = 1;
        else if (sideDot < -0.12) duelSideSign = -1;

        // Place camera mostly perpendicular to the exchange, slightly behind hero.
        const sideMix = 0.72 * duelSideSign;
        const backMix = -0.68;
        duelDir.set(
          duelPerp.x * sideMix + duelAxis.x * backMix,
          Math.max(0.18, orbitDir.y),
          duelPerp.z * sideMix + duelAxis.z * backMix,
        ).normalize();

        const angleWeight = duelBlend * (isCalm ? 0.45 : 0.85);
        orbitDir.lerp(duelDir, angleWeight).normalize();
        activeFar += 0.75 * duelBlend;
      }

      // Horizontal right vector perpendicular to final orbit direction.
      across.set(orbitDir.z, 0, -orbitDir.x);
      const acrossLen = across.length();
      if (acrossLen > 0.0001) {
        across.divideScalar(acrossLen);
      } else {
        across.set(1, 0, 0);
      }

      // Wall collision: pull in immediately on obstruction, ease back out smoothly.
      const clearDist = Math.max(
        1.1,
        Math.min(activeFar, ray(anchor, orbitDir, activeFar + 0.6) - 0.6),
      );
      dist = clearDist < dist ? clearDist : dist + (clearDist - dist) * ease(5, dt);

      const shoulderOffset = side * (1 - duelBlend * 0.65) * (portrait ? 0.25 : 1) * Math.min(1, dist / 5);
      cam.position
        .copy(anchor)
        .addScaledVector(orbitDir, dist)
        .addScaledVector(across, shoulderOffset);
      // Keep camera eye height comfortable in portrait while aiming slightly lower.
      if (portrait) cam.position.y += portraitTargetDrop * 0.65;
      lookPoint.copy(anchor).addScaledVector(across, shoulderOffset);
      cam.lookAt(lookPoint);

      // Update damped FOV impulse (disabled under reduced motion).
      if (!isCalm && (pulseHold > 0 || Math.abs(pulseOffset) > 0.01)) {
        if (pulseHold > 0) {
          pulseHold = Math.max(0, pulseHold - dt);
          pulseOffset += (pulseGoal - pulseOffset) * ease(34, dt);
        } else {
          pulseGoal = 0;
          pulseOffset += (0 - pulseOffset) * ease(3.6 / pulseRecover, dt);
          if (Math.abs(pulseOffset) < 0.01) pulseOffset = 0;
        }
      } else {
        pulseOffset = 0;
      }

      smoothFov += (wantFov - smoothFov) * ease(8, dt);
      const targetFov = Math.max(25, Math.min(105, smoothFov + pulseOffset));
      if (Math.abs(cam.fov - targetFov) > 0.02) {
        cam.fov = targetFov;
        cam.updateProjectionMatrix();
      }

      applyTrauma(dt);
    },

    get now() {
      return {
        yaw: eye.yaw,
        pitch: eye.pitch,
        dist,
        fov: cam.fov,
        aspect: cam.aspect,
        pos: [cam.position.x, cam.position.y, cam.position.z],
        target: [lookPoint.x, lookPoint.y, lookPoint.z],
        duelWeight: duelBlend,
        pulseFov: pulseOffset,
        mode: shotActive ? 'shot' : duelBlend > 0.05 ? 'duel' : 'follow',
      };
    },
  };

  function applyTrauma(dt) {
    trauma = Math.max(0, trauma - dt * 1.6);
    if (trauma > 0 && !isCalm) {
      const k = trauma * trauma;
      cam.rotateZ(Math.sin(clock * 47) * 0.048 * k);
      cam.rotateX(Math.sin(clock * 61 + 1) * 0.028 * k);
      cam.rotateY(Math.sin(clock * 53 + 2) * 0.028 * k);
    }
  }

  return eye;
}
