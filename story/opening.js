// Title C (Kneeling Diya Threshold), Premise C (~19s Skippable Opening), and
// Opening Collapsing Aqueduct sequence (Z: +86 -> +16.5 -> Sanctuary I at Z: +4, Y: 16).

import * as THREE from 'three';

export const OPENING_SPAWN = [0, 24.0, 82.0];
export const SANCTUARY1_ARRIVAL = [0, 16.0, 4.0];
// Title C foreground threshold sits on Sanctuary I's South Rim overlooking monumental Chand Baori.
const TITLE_DIYA_POS = [-0.85, 16.0, 1.8];
// Premise C Cut 3 uses the Opening Aqueduct foreground diya before handing off into the live sprint.
const AQUEDUCT_DIYA_POS = [-0.85, 24.0, 79.8];

// Crumbling aqueduct arch trigger Z positions from DESIGN_BIBLE.md Section 2.
const COLLAPSE_Z = [72.0, 50.0, 28.0];
const CHASM_LIP_Z = 17.6;

export const INTRO_CUTS = {
  SKIP_AT: 0.8,
  CUT2_CARAVANS: 6.0,
  CUT3_DIYA: 12.5,
  RISE_AT: 16.0,
  TOTAL: 19.0,
};

function smoothstep(a, b, x) {
  const k = Math.max(0, Math.min(1, (x - a) / Math.max(0.0001, b - a)));
  return k * k * (3 - 2 * k);
}

export function makeOpening({
  hero,
  warden,
  world,
  eye,
  input,
  sound,
  ui,
  onIntroComplete = () => {},
  onArrive = () => {},
}) {
  const diyaPos = new THREE.Vector3(...TITLE_DIYA_POS);
  const titleCamPos = new THREE.Vector3();
  const titleLookAt = new THREE.Vector3();
  const introCamPos = new THREE.Vector3();
  const introLookAt = new THREE.Vector3();
  const rescueTarget = new THREE.Vector3(0, 17.8, 3.2);

  let introActive = false;
  let introElapsed = 0;
  let introCut2 = false;
  let introCut3 = false;
  let introRose = false;
  let introWardenPreview = false;

  let active = false;
  let done = false;
  let titleClock = 0;
  let elapsed = 0;
  let chasmLaunched = false;
  let rescueActive = false;
  let rescueTimer = 0;
  const collapsed = [false, false, false];

  function resolveDiyaPos(forAqueduct = false) {
    if (forAqueduct) {
      const p = world.getDiyaPos?.();
      if (p) {
        if (Array.isArray(p)) diyaPos.set(p[0], p[1], p[2]);
        else diyaPos.set(p.x, p.y, p.z);
      } else {
        diyaPos.set(AQUEDUCT_DIYA_POS[0], AQUEDUCT_DIYA_POS[1], AQUEDUCT_DIYA_POS[2]);
      }
      return diyaPos;
    }
    return diyaPos.set(TITLE_DIYA_POS[0], TITLE_DIYA_POS[1], TITLE_DIYA_POS[2]);
  }

  function placeKneelingByDiya(forAqueduct = false) {
    resolveDiyaPos(forAqueduct);
    const kx = diyaPos.x + 1.32;
    const ky = diyaPos.y;
    const kz = diyaPos.z + 0.25;
    // yaw = Math.PI faces camera (+Z); subtracting 0.50 turns Kavi 3/4 forward toward
    // the camera and the warm glowing diya & cracked bronze shard on camera-left!
    const yaw = Math.PI - 0.5;

    hero.place?.(kx, ky, kz, yaw);
    hero.pos?.set(kx, ky, kz);
    hero.prevPos?.set(kx, ky, kz);
    hero.vel?.set(0, 0, 0);
    hero.yaw = yaw;
    hero.grounded = true;
    hero.groundY = ky;
    hero.setCloseUp?.(true);
    // Clean zero-bleed kneel_dawn pose beside the warm diya.
    hero.setClip?.('idle', { snap: true });
    hero.setClip?.('kneel_dawn', { snap: true, loop: true, rate: 0.55 });
  }

  // Title C — Kneeling Diya Threshold overlooking Monumental Chand Baori:
  // Kavi kneels right of the glowing South Rim diya facing 3/4 FORWARD toward the camera,
  // while Chand Baori's interlocking zig-zag steps, flooded court, Bell I arch & distant
  // Great Bell Spire sweep across the middle/background beneath centered AMBAR + BEGIN.
  function placeOnTitleThreshold() {
    placeKneelingByDiya(false);
  }

  function placeOnAqueduct({ titlePose = false } = {}) {
    if (titlePose) {
      placeOnTitleThreshold();
      return;
    }
    hero.place?.(OPENING_SPAWN[0], OPENING_SPAWN[1], OPENING_SPAWN[2], 0);
    hero.pos?.set(OPENING_SPAWN[0], OPENING_SPAWN[1], OPENING_SPAWN[2]);
    hero.prevPos?.set(OPENING_SPAWN[0], OPENING_SPAWN[1], OPENING_SPAWN[2]);
    hero.vel?.set(0, 0, 0);
    hero.yaw = 0;
    hero.grounded = true;
    hero.groundY = OPENING_SPAWN[1];
    hero.setCloseUp?.(false);
    hero.setClip?.('idle', { fade: 0.05 });
  }

  function updateTitleCamera(dt, reducedMotion = false) {
    titleClock += dt;
    resolveDiyaPos(false);
    const swayX = reducedMotion ? 0 : Math.sin(titleClock * 0.36) * 0.08;
    const swayY = reducedMotion ? 0 : Math.cos(titleClock * 0.27) * 0.04;
    const aspect = (globalThis.innerWidth || 16) / Math.max(1, globalThis.innerHeight || 9);

    if (aspect < 1.0) {
      // Portrait mobile: open South Rim center gap (X=-4.5..+4.5) frames glowing diya (lower-left),
      // full uncropped kneeling Kavi (lower-right), Chand Baori zig-zag steps in the center, and
      // clean monsoon clouds overhead behind centered AMBAR + BEGIN!
      titleCamPos.set(diyaPos.x + 0.56 + swayX * 0.5, diyaPos.y + 1.48 + swayY, diyaPos.z + 5.1);
      titleLookAt.set(diyaPos.x + 0.58, diyaPos.y + 0.85, diyaPos.z - 6.5);
      eye.setShot(titleCamPos, titleLookAt, 58, { snap: titleClock <= dt * 2, rate: 5 });
      return;
    }

    // Desktop & landscape: iconic Title C composition over monumental Chand Baori — warm diya
    // foreground-left, Kavi kneeling 3/4-forward right, interlocking zig-zag steps & flooded
    // stepwell court sweeping below, Bell I Arch & distant Great Bell Spire rising into the
    // moody storm sky behind centered classical serif AMBAR + BEGIN.
    titleCamPos.set(diyaPos.x - 0.1 + swayX, diyaPos.y + 1.32 + swayY, diyaPos.z + 3.25);
    titleLookAt.set(diyaPos.x + 0.65, diyaPos.y + 0.25, diyaPos.z - 12.5);
    eye.setShot(titleCamPos, titleLookAt, 48, { snap: titleClock <= dt * 2, rate: 5 });
  }

  // ---- Premise C ("Watchman's Cracked Bronze") ~19s Skippable Opening ----
  function startIntro() {
    introActive = true;
    introElapsed = 0;
    introCut2 = false;
    introCut3 = false;
    introRose = false;
    introWardenPreview = false;
    active = false;
    done = false;

    input.on = false;
    input.setTouchVisible?.(false);
    eye.setDuel(null, null, 0);

    ui?.setPrompt?.('');
    ui?.setCinema?.(true);
    ui?.setCaption?.('The Iron-Ringer silenced the five storm-bells.');
    ui?.setSkipHint?.(false);

    // Stage the Iron-Ringer silently beneath the Fifth Great Bell Spire for Cut 1.
    if (warden) {
      warden.spawn(0, 56.0, -432.0);
      introWardenPreview = true;
      if (warden.boss) {
        warden.boss.facing.set(0, 0, 1);
        warden.boss.vel.set(0, 0, 0);
        warden.boss.visual?.snap?.('warden_idle', 0);
      }
    }

    placeKneelingByDiya(true);
    sound.setMood({ flowSpeed: 0, duelHeat: 0, boss: false, dawn: false });
    sound.setBed('rain_bed', 0.85);
  }

  function finishIntro() {
    if (!introActive) return;
    introActive = false;

    if (introWardenPreview) {
      warden?.reset?.();
      introWardenPreview = false;
    }

    ui?.setCaption?.('');
    ui?.setSkipHint?.(false);
    ui?.setCinema?.(false);

    input.on = true;
    input.setTouchVisible?.(true);
    begin();
    onIntroComplete?.();
  }

  function trySkipIntro() {
    if (!introActive || introElapsed < INTRO_CUTS.SKIP_AT) return false;
    finishIntro();
    return true;
  }

  function updateIntro(dt) {
    if (!introActive) return;
    introElapsed += dt;

    if (introElapsed >= INTRO_CUTS.SKIP_AT && introElapsed < INTRO_CUTS.TOTAL - 0.5) {
      const skipKey = input.label?.('skip') || 'Space';
      ui?.setSkipHint?.(true, `${skipKey} — Skip`);
    }

    // Cut 1 (0.0 -> 6.0 s): Great Bell Spire silhouette & motionless Iron-Ringer.
    if (introElapsed < INTRO_CUTS.CUT2_CARAVANS) {
      const k = smoothstep(0, INTRO_CUTS.CUT2_CARAVANS, introElapsed);
      introCamPos.set(2.3 - k * 1.15, 57.55 + k * 0.25, -424.5 - k * 3.1);
      introLookAt.set(0, 58.65, -439.2);
      eye.setShot(introCamPos, introLookAt, 48, { snap: introElapsed <= dt * 2, rate: 4 });
      return;
    }

    // Cut 2 (6.0 -> 12.5 s): Pillar-free courtyard sweep across Chand Baori steps & huddled travellers.
    if (!introCut2) {
      introCut2 = true;
      if (introWardenPreview) {
        warden?.reset?.();
        introWardenPreview = false;
      }
      ui?.setCaption?.(
        'Caravans shelter in the flooded steps. My father died casting this bronze to guide them home.',
      );
    }

    if (introElapsed < INTRO_CUTS.CUT3_DIYA) {
      const k = smoothstep(INTRO_CUTS.CUT2_CARAVANS, INTRO_CUTS.CUT3_DIYA, introElapsed);
      introCamPos.set(0.2 - k * 2.4, 9.6 - k * 0.6, -15.5 - k * 7.5);
      introLookAt.set(14.0 - k * 4.5, 6.8, -28.0 - k * 8.0);
      eye.setShot(introCamPos, introLookAt, 52, {
        snap: introElapsed < INTRO_CUTS.CUT2_CARAVANS + dt * 2,
        rate: 4,
      });
      return;
    }

    // Cut 3 (12.5 -> 19.0 s): Close 3/4 on Kavi touching father's cracked bronze beside aqueduct diya,
    // then rising smoothly to face Bell I & hand off into live Opening Aqueduct!
    if (!introCut3) {
      introCut3 = true;
      placeKneelingByDiya(true);
      ui?.setCaption?.(
        'A bell cast for peace answers only a blow turned aside — never one struck in anger.',
      );
    }

    resolveDiyaPos(true);
    if (introElapsed < INTRO_CUTS.RISE_AT) {
      const k = smoothstep(INTRO_CUTS.CUT3_DIYA, INTRO_CUTS.RISE_AT, introElapsed);
      introCamPos.set(diyaPos.x - 0.15 + k * 0.25, diyaPos.y + 1.05, diyaPos.z + 2.55 - k * 0.2);
      introLookAt.set(diyaPos.x + 0.72, diyaPos.y + 0.78, diyaPos.z + 0.1);
      eye.setShot(introCamPos, introLookAt, 42, {
        snap: introElapsed < INTRO_CUTS.CUT3_DIYA + dt * 2,
        rate: 4,
      });
      return;
    }

    if (!introRose) {
      introRose = true;
      hero.place?.(OPENING_SPAWN[0], OPENING_SPAWN[1], OPENING_SPAWN[2], 0);
      hero.yaw = 0;
      hero.grounded = true;
      hero.groundY = OPENING_SPAWN[1];
      hero.setCloseUp?.(false);
      hero.setClip?.('combat_guard', { fade: 0.22, rate: 0.85 });
    }

    const r = smoothstep(INTRO_CUTS.RISE_AT, INTRO_CUTS.TOTAL, introElapsed);
    introCamPos.set((1 - r) * -1.4, OPENING_SPAWN[1] + 1.45 + r * 0.45, OPENING_SPAWN[2] + 3.2 + r * 1.4);
    introLookAt.set(0, OPENING_SPAWN[1] + 1.35, OPENING_SPAWN[2] - 18.0);
    eye.setShot(introCamPos, introLookAt, 46 + r * 14, { rate: 5 });

    if (introElapsed >= INTRO_CUTS.TOTAL) {
      finishIntro();
    }
  }

  function begin() {
    introActive = false;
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

    // Release title/intro shot immediately into crisp 3rd-person follow facing north (-Z).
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

    // 2. Gentle frame-1 forward carry on the aqueduct if the player hasn't pulled back.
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
    if (introWardenPreview) {
      warden?.reset?.();
      introWardenPreview = false;
    }
    introActive = false;
    introElapsed = 0;
    introCut2 = false;
    introCut3 = false;
    introRose = false;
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
    get introActive() {
      return introActive;
    },
    get introElapsed() {
      return introElapsed;
    },
    get active() {
      return active;
    },
    get done() {
      return done;
    },
    placeOnTitleThreshold,
    placeOnAqueduct,
    updateTitleCamera,
    startIntro,
    updateIntro,
    trySkipIntro,
    finishIntro,
    begin,
    step,
    reset,
    finish() {
      if (introWardenPreview) {
        warden?.reset?.();
        introWardenPreview = false;
      }
      introActive = false;
      active = false;
      done = true;
      rescueActive = false;
      eye.setFov(58);
    },
  };
}
