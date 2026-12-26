// Opening Collapsing Aqueduct sequence (Z: +86 -> +16.5 -> Sanctuary I at Z: +4, Y: 16).
// Drives the dramatic full-bleed live title camera framing Kavi in a heroic martial stance
// right-of-center overlooking the monsoon stepwell valley & distant Great Bell Spire, and
// the immediate frame-1 playable sprint, crumbling arches, chasm leap, and wind-carry rescue.

import * as THREE from 'three';

export const OPENING_SPAWN = [0, 24.0, 82.0];
export const SANCTUARY1_ARRIVAL = [0, 16.0, 4.0];

// Crumbling aqueduct arch trigger Z positions from DESIGN_BIBLE.md Section 2.
const COLLAPSE_Z = [72.0, 50.0, 28.0];
const CHASM_LIP_Z = 17.6;

export function makeOpening({
  hero,
  world,
  eye,
  input,
  sound,
  onArrive = () => {},
}) {
  const titleCamPos = new THREE.Vector3();
  const titleLookAt = new THREE.Vector3();
  const rescueTarget = new THREE.Vector3(0, 17.8, 3.2);

  let active = false;
  let done = false;
  let titleClock = 0;
  let elapsed = 0;
  let chasmLaunched = false;
  let rescueActive = false;
  let rescueTimer = 0;
  const collapsed = [false, false, false];

  function placeOnAqueduct({ titlePose = false } = {}) {
    const yaw = titlePose ? -0.22 : 0;
    hero.place?.(OPENING_SPAWN[0], OPENING_SPAWN[1], OPENING_SPAWN[2], yaw);
    if (hero.pos) {
      hero.pos.set(OPENING_SPAWN[0], OPENING_SPAWN[1], OPENING_SPAWN[2]);
    }
    if (hero.prevPos) {
      hero.prevPos.set(OPENING_SPAWN[0], OPENING_SPAWN[1], OPENING_SPAWN[2]);
    }
    if (hero.vel) {
      hero.vel.set(0, 0, 0);
    }
    hero.yaw = yaw;
    hero.grounded = true;
    hero.groundY = OPENING_SPAWN[1];
    hero.setCloseUp?.(titlePose);
    // Heroic grounded wind-ready martial guard on Title (never a stiff A-pose!).
    hero.setClip?.(titlePose ? 'combat_guard' : 'idle', { fade: 0.08, rate: 0.72 });
  }

  function updateTitleCamera(dt, reducedMotion = false) {
    titleClock += dt;
    const swayX = reducedMotion ? 0 : Math.sin(titleClock * 0.38) * 0.12;
    const swayY = reducedMotion ? 0 : Math.cos(titleClock * 0.29) * 0.06;
    const aspect = (globalThis.innerWidth || 16) / Math.max(1, globalThis.innerHeight || 9);

    if (aspect < 1.0) {
      // Portrait mobile: frame Kavi heroically centered in the lower half beneath AMBAR + Begin.
      titleCamPos.set(-0.32 + swayX * 0.5, 25.55 + swayY, 87.6);
      titleLookAt.set(0.0, 25.05, 70.0);
      eye.setShot(titleCamPos, titleLookAt, 58, { snap: titleClock <= dt * 2, rate: 5 });
      return;
    }

    // Desktop & landscape: low dramatic 3/4 monsoon hero shot placing Kavi right-of-center
    // (~68% across viewport), completely clear of top-left serif AMBAR + Begin, while
    // braziers, wet masonry, mountain horizon, and distant Great Bell Spire open north.
    titleCamPos.set(-1.95 + swayX, 25.22 + swayY, 85.45);
    titleLookAt.set(0.95, 25.02, 64.0);
    eye.setShot(titleCamPos, titleLookAt, 50, { snap: titleClock <= dt * 2, rate: 5 });
  }

  function begin() {
    active = true;
    done = false;
    elapsed = 0;
    chasmLaunched = false;
    rescueActive = false;
    rescueTimer = 0;
    collapsed[0] = false;
    collapsed[1] = false;
    collapsed[2] = false;

    placeOnAqueduct({ titlePose: false });
    hero.setCloseUp?.(false);

    // Release title shot immediately into crisp 3rd-person follow facing north (-Z).
    eye.yaw = 0;
    eye.pitch = 0.14;
    eye.clearShot({ snap: true });
    eye.setFov(60);

    // Burst forward on frame 1 so the player feels heroic momentum immediately.
    if (hero.vel) {
      hero.vel.set(0, 0, -11.5);
    }
    hero.setClip?.('sprint', { fade: 0.12 });
    sound.setMood({ flowSpeed: 0.95, duelHeat: 0 });
  }

  function step(dt) {
    if (!active || done) return;
    elapsed += dt;

    const pos = hero.pos;
    const vel = hero.vel;
    if (!pos || !vel) return;

    // 1. Trigger crumbling aqueduct arches right behind Kavi as he crosses each span.
    for (let i = 0; i < COLLAPSE_Z.length; i++) {
      if (!collapsed[i] && pos.z <= COLLAPSE_Z[i]) {
        collapsed[i] = true;
        world.triggerAqueductCollapse?.(i);
        eye.shake(0.16 + i * 0.06);
        sound.play('pillar_slam', { gain: 0.45 + i * 0.1, pan: i === 1 ? 0.25 : -0.2 });
      }
    }

    // 2. Gentle frame-1 forward carry on the aqueduct if the player hasn't pulled back,
    // keeping first-time play immediately kinetic while honoring all player steering.
    const mv = input.move();
    if (!rescueActive && pos.z > CHASM_LIP_Z && elapsed < 1.6 && mv.y >= 0) {
      const targetSpeed = mv.y > 0.1 ? -14.5 : -11.2;
      if (vel.z > targetSpeed) {
        vel.z += (targetSpeed - vel.z) * (1 - Math.exp(-8 * dt));
      }
    }

    // Keep aqueduct auto-vault speed brisk near the two broken parapets (Z=+60 and Z=+38).
    if (!rescueActive && hero.grounded && mv.y >= 0) {
      const nearParapet =
        (pos.z > 59.5 && pos.z < 64.0) || (pos.z > 37.5 && pos.z < 42.0);
      if (nearParapet && vel.z > -10.0) {
        vel.z = -10.5;
      }
    }

    // 3. Broken chasm lip launch (Z=+16.5, Y=24 -> 12.5m gap + 8m drop onto Sanctuary I).
    if (!chasmLaunched && !rescueActive && pos.z <= CHASM_LIP_Z && pos.z >= 12.5 && pos.y >= 20.5) {
      chasmLaunched = true;
      vel.z = Math.min(vel.z, -14.8);
      vel.y = Math.max(vel.y, 6.2);
      hero.grounded = false;
      eye.setFov(65);
      sound.play('wind_glide', { gain: 0.85, priority: 6 });
    }

    // Subtle monsoon tailwind across the chasm so any leap cleanly reaches Sanctuary I.
    if (chasmLaunched && !hero.grounded && pos.z > 4.2 && pos.z < CHASM_LIP_Z) {
      if (vel.z > -13.5) {
        vel.z += (-14.2 - vel.z) * (1 - Math.exp(-5 * dt));
      }
      vel.x += (-pos.x * 1.4 - vel.x) * (1 - Math.exp(-2.2 * dt));
    }

    // 4. Zero-frustration wind-carry rescue if a first-time player slips off the aqueduct.
    const slippedOff =
      !rescueActive &&
      pos.z > 6.8 &&
      (pos.y < 14.8 || (Math.abs(pos.x) > 4.4 && pos.y < 21.5));

    if (slippedOff) {
      rescueActive = true;
      rescueTimer = 0;
      hero.grounded = false;
      eye.setFov(64);
      sound.play('wind_glide', { gain: 0.9, priority: 7, force: true });
      hero.setClip?.('wind_glide', { fade: 0.14 });
    }

    if (rescueActive) {
      rescueTimer += dt;
      const pull = 1 - Math.exp(-4.8 * dt);
      pos.x += (rescueTarget.x - pos.x) * pull;
      pos.y += (rescueTarget.y - pos.y) * pull;
      pos.z += (rescueTarget.z - pos.z) * (1 - Math.exp(-3.4 * dt));
      vel.set(
        (rescueTarget.x - pos.x) * 2.5,
        Math.max(-2.0, (rescueTarget.y - pos.y) * 2.5),
        -12.5,
      );
      if (pos.z <= 5.8 || rescueTimer > 2.4) {
        rescueActive = false;
        pos.set(SANCTUARY1_ARRIVAL[0], SANCTUARY1_ARRIVAL[1] + 0.6, SANCTUARY1_ARRIVAL[2]);
        vel.set(0, -4.0, -9.5);
      }
    }

    // 5. Complete opening upon landing on Sanctuary I arrival terrace.
    const reachedSanctuary1 =
      (pos.z <= 6.2 && pos.y <= 18.8 && hero.grounded) || pos.z <= 1.5;
    if (reachedSanctuary1) {
      active = false;
      done = true;
      rescueActive = false;
      eye.setFov(58);
      onArrive();
    }
  }

  function reset({ titlePose = false } = {}) {
    active = false;
    done = false;
    titleClock = 0;
    elapsed = 0;
    chasmLaunched = false;
    rescueActive = false;
    rescueTimer = 0;
    collapsed[0] = false;
    collapsed[1] = false;
    collapsed[2] = false;
    placeOnAqueduct({ titlePose });
  }

  return {
    get active() {
      return active;
    },
    get done() {
      return done;
    },
    placeOnAqueduct,
    updateTitleCamera,
    begin,
    step,
    reset,
    finish() {
      active = false;
      done = true;
      rescueActive = false;
      eye.setFov(58);
    },
  };
}
