// Sanctuary V Storm-Warden Arrival Beat (3.2s) & Fifth Bell Dawn Climax (11.5s).
// Follows DESIGN_BIBLE.md Section 6 & POLISH_PLAYBOOK.md Sections 4-5:
//   - Skippable 3.2s silent Storm-Warden arrival beat with 55mm forged-mask close-up
//   - Live geometry-driven palm-to-bell alignment (<= 0.08m contact on t=3.40s freeze)
//   - 35-degree 3/4 close-up showing BOTH Kavi's calm face/palm AND the Great Bell
//   - Unmasked Storm-Warden kneeling cleanly off to the flanking west steps (uBreak = 1.0)
//   - 1.40s total silence -> 0.18s Kurosawa woodblock freeze -> bell_climax.mp3 + dawn.mp3
//   - Rising summit golden mist motes (hard-culled < 2.5m from lens)
//   - 100% pillar-free Dawn Valley panorama framing kneeling Kavi + 140 cranes + poetic serif line

import * as THREE from 'three';

const GREAT_BELL_POS = new THREE.Vector3(0, 56.5, -441.0);
const KAVI_APPROACH_START = new THREE.Vector3(0, 56.0, -434.8);
const KAVI_OVERLOOK_KNEEL = new THREE.Vector3(0, 56.0, -410.8);
const WARDEN_FLANK_KNEEL = new THREE.Vector3(-4.4, 56.0, -435.6);

export const ARRIVAL_CUTS = {
  SKIP_AT: 0.8,
  CLOSEUP: 1.4,
  GLIDE_BACK: 2.4,
  TOTAL: 3.2,
};

export const FINALE_CUTS = {
  CLOSEUP: 1.2,
  SILENCE_START: 2.0,
  STRIKE: 3.4,
  REVEAL_START: 3.58,
  PANORAMA_CUT: 5.4,
  ECHO_TIMES: [4.3, 5.1, 5.9, 6.7],
  HOLD_START: 8.5,
  TOTAL: 11.5,
};

// World-voice poetic reflection line (Premise C — never prints "0" or false bell counts).
export function selectEndingLine(counters = {}) {
  const strikes = Number(counters.strikes) || 0;
  const deflects = Number(counters.deflects) || 0;
  const envKOs = Number(counters.envKOs) || 0;
  const vaults = Number(counters.vaults) || 0;
  const glides = Number(counters.glides) || 0;
  const hitsTaken = Number(counters.hitsTaken) || 0;
  const bellsRung = Number(counters.bellsRung) || 0;

  if (bellsRung > 0 && bellsRung < 5) {
    return 'The great summit bell answered into morning light.';
  }
  if (hitsTaken === 0 && strikes + deflects + envKOs > 0) {
    return 'Not a single storm-blow reached you. Every caravan walks home by your father’s bronze.';
  }
  if (deflects >= 10 && envKOs >= 4) {
    return `You turned ${deflects} blows aside into bronze and answered ${envKOs} with stone and water — the valley roads are open.`;
  }
  if (deflects >= 8) {
    return `You held still and turned ${deflects} strikes aside. The bells remembered their true voice.`;
  }
  if (envKOs >= 4) {
    return `Wood, stone, and water answered ${envKOs} foes. The caravans step out of the dark into morning.`;
  }
  if (vaults + glides >= 12) {
    return 'Your footsteps crossed five flooded sanctuaries without hesitation — every lantern along the steps burns bright.';
  }
  return 'Five bells answered. Lanterns burn along every stepwell, and the caravans walk home in morning light.';
}

function smoothstep(a, b, x) {
  const k = Math.max(0, Math.min(1, (x - a) / Math.max(0.0001, b - a)));
  return k * k * (3 - 2 * k);
}

// Lightweight pooled summit golden mist motes (1 draw call, hard-culled < 2.5m from camera).
function createSummitMotes(scene, look) {
  const count = 64;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (i % 7) * 0.43;
    const r = 3.5 + ((i * 19) % 100) * 0.14;
    positions[i * 3 + 0] = Math.cos(a) * r;
    positions[i * 3 + 1] = 56.4 + ((i * 37) % 100) * 0.08;
    positions[i * 3 + 2] = -422.0 + Math.sin(a) * r;
    seeds[i * 3 + 0] = (i % 13) * 0.51;
    seeds[i * 3 + 1] = 0.65 + (i % 5) * 0.28;
    seeds[i * 3 + 2] = 0.7 + (i % 4) * 0.25;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

  const uEye = look?.uniforms?.uEye || { value: new THREE.Vector3() };
  const uTime = look?.uniforms?.uTime || { value: 0 };
  const moteUniforms = {
    uEye,
    uTime,
    uAlpha: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms: moteUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform vec3 uEye;
      uniform float uTime;
      uniform float uAlpha;
      varying float vFade;
      void main() {
        vec3 wp = position;
        float t = uTime * aSeed.y + aSeed.x;
        wp.y += mod(t * 0.85, 8.5);
        wp.x += sin(t * 0.9) * 0.65;
        wp.z += cos(t * 0.7) * 0.65;

        float distEye = length(wp - uEye);
        // Hard-cull motes within 2.5m of lens so nothing ever crowds the camera.
        float nearMask = smoothstep(2.45, 3.4, distEye);
        float heightMask = smoothstep(56.2, 57.6, wp.y) * (1.0 - smoothstep(63.2, 65.2, wp.y));
        vFade = nearMask * heightMask * uAlpha;

        vec4 mv = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((28.0 * aSeed.z) / max(1.5, -mv.z), 1.5, 9.0) * step(0.01, vFade);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vFade;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0 || vFade < 0.01) discard;
        float soft = (1.0 - r * r);
        vec3 gold = mix(vec3(0.96, 0.75, 0.31), vec3(1.0, 0.95, 0.82), soft);
        gl_FragColor = vec4(gold, soft * soft * vFade * 0.68);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'ambar-summit-motes';
  points.visible = false;
  points.frustumCulled = false;
  points.renderOrder = 16;
  if (scene) scene.add(points);

  return {
    points,
    setAlpha(a) {
      const clamped = Math.max(0, Math.min(1, a));
      moteUniforms.uAlpha.value = clamped;
      points.visible = clamped > 0.01;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

export function makeFinale({
  scene,
  world,
  hero,
  warden,
  cranes,
  eye,
  input,
  loop,
  sound,
  water,
  look,
  ui,
  getCounters = () => ({}),
  onWeatherChange,
  onBellFiveRung,
  onModeChange,
  onComplete,
  onArrivalFinish,
}) {
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const approachStart = new THREE.Vector3();
  const kaviStrikeMark = new THREE.Vector3(0, 56.5, -438.6);
  const rimPoint = new THREE.Vector3(0, 58.1, -439.25);
  const handScratch = new THREE.Vector3();
  const bellBox = new THREE.Box3();
  const motes = createSummitMotes(scene, look);

  // One-shot acoustic bell_climax.mp3 stinger layered squarely onto t=3.40s dawn impact.
  let climaxAudio = null;
  if (typeof Audio !== 'undefined') {
    climaxAudio = new Audio('./story/score/bell_climax.mp3');
    climaxAudio.preload = 'auto';
    climaxAudio.volume = 0.62;
  }

  function playClimaxStinger() {
    if (!climaxAudio || !sound?.now?.on) return;
    try {
      climaxAudio.pause();
      climaxAudio.currentTime = 0;
      climaxAudio.volume = 0.62;
      climaxAudio.play()?.catch?.(() => {});
    } catch {
      // Ignore autoplay restrictions in headless runs.
    }
  }

  function stopClimaxStinger() {
    if (!climaxAudio) return;
    try {
      climaxAudio.pause();
      climaxAudio.currentTime = 0;
    } catch {
      // Ignore audio element reset errors.
    }
  }

  // ---- Storm-Warden Arrival Beat state (3.2s, skippable after 0.8s) ----
  let arrivalActive = false;
  let arrivalElapsed = 0;
  let arrivalPlayed = false;
  let arrivalEnteredClose = false;
  let arrivalEnteredGlide = false;

  function startArrival() {
    if (arrivalActive || arrivalPlayed) return false;
    arrivalActive = true;
    arrivalPlayed = true;
    arrivalElapsed = 0;
    arrivalEnteredClose = false;
    arrivalEnteredGlide = false;

    input.on = false;
    input.setTouchVisible?.(false);
    eye.setDuel(null, null, 0);
    ui.setPrompt('');
    ui.setCaption('');
    ui.setSkipHint(false);
    ui.setCinema(true);

    // Silence music into solitary summit wind while Warden stands utterly still.
    sound.silence(Infinity, 0.04);
    sound.setBed('rain_bed', 0.1);

    if (warden && !warden.isActive()) {
      warden.spawn(0, 56.0, -432.0);
    }
    if (warden?.boss) {
      const b = warden.boss;
      b.pos.set(0, 56.0, -432.0);
      b.prevPos.copy(b.pos);
      b.vel.set(0, 0, 0);
      b.facing.set(0, 0, -1); // Facing the Great Bell before turning calmly at 1.4s.
      b.visual?.snap?.('warden_idle', 0);
    }
    return true;
  }

  function finishArrival() {
    if (!arrivalActive) return;
    arrivalActive = false;
    ui.setCinema(false);
    ui.setSkipHint(false);
    ui.setCaption('');

    if (warden?.boss) {
      warden.boss.facing.set(0, 0, 1);
    }

    eye.yaw = 0;
    eye.pitch = 0.16;
    eye.clearShot();
    sound.restoreMusic(0.05);
    sound.setMood({ boss: true, duelHeat: 0.9 });
    input.on = true;
    input.setTouchVisible?.(true);
    onModeChange?.('boss');
    onArrivalFinish?.();
  }

  function trySkipArrival() {
    if (!arrivalActive || arrivalElapsed < ARRIVAL_CUTS.SKIP_AT) return false;
    finishArrival();
    return true;
  }

  function updateArrival(dt) {
    if (!arrivalActive) return;
    arrivalElapsed += dt;

    if (arrivalElapsed >= ARRIVAL_CUTS.SKIP_AT && arrivalElapsed < ARRIVAL_CUTS.GLIDE_BACK) {
      const skipKey = input.label?.('skip') || 'Space';
      ui.setSkipHint(true, `${skipKey} — Skip`);
    }

    // 0.00 -> 1.40 s: Silent low wide shot of Storm-Warden standing utterly still before Great Bell.
    if (arrivalElapsed < ARRIVAL_CUTS.CLOSEUP) {
      const k = smoothstep(0, ARRIVAL_CUTS.CLOSEUP, arrivalElapsed);
      camPos.set(1.3 - k * 0.4, 57.15 + k * 0.15, -420.2 - k * 3.0);
      camTarget.set(0, 57.8, -433.5);
      eye.setShot(camPos, camTarget, 50, { snap: arrivalElapsed <= dt * 2, rate: 5 });
      return;
    }

    // 1.40 -> 2.40 s: Calm 55mm (FOV 40 deg) close-up on forged bronze storm-mask as he turns.
    if (!arrivalEnteredClose) {
      arrivalEnteredClose = true;
      if (warden?.boss) {
        warden.boss.facing.set(0, 0, 1);
      }
    }

    if (arrivalElapsed < ARRIVAL_CUTS.GLIDE_BACK) {
      const k = smoothstep(ARRIVAL_CUTS.CLOSEUP, ARRIVAL_CUTS.GLIDE_BACK, arrivalElapsed);
      camPos.set(0.88 - k * 0.25, 57.56, -429.35 + k * 0.18);
      camTarget.set(0.0, 57.54, -432.0);
      eye.setShot(camPos, camTarget, 40, { snap: arrivalElapsed < ARRIVAL_CUTS.CLOSEUP + dt * 2, rate: 5 });
      return;
    }

    // 2.40 -> 3.20 s: Smooth glide back behind Kavi as boss.mp3 strikes on bar 1.
    if (!arrivalEnteredGlide) {
      arrivalEnteredGlide = true;
      ui.setSkipHint(false);
      sound.restoreMusic(0.04);
      sound.setMood({ boss: true, duelHeat: 0.9 });
    }

    const g = smoothstep(ARRIVAL_CUTS.GLIDE_BACK, ARRIVAL_CUTS.TOTAL, arrivalElapsed);
    camPos.set(hero.pos.x + (1 - g) * 0.9, hero.pos.y + 1.85, hero.pos.z + 4.4);
    camTarget.set(0, 57.3, -432.0);
    eye.setShot(camPos, camTarget, 40 + g * 18, { rate: 6 });

    if (arrivalElapsed >= ARRIVAL_CUTS.TOTAL) {
      finishArrival();
    }
  }

  // ---- Fifth Bell Dawn Climax state (11.5s) ----
  let active = false;
  let finished = false;
  let elapsed = 0;

  let enteredCloseup = false;
  let enteredSilence = false;
  let struck = false;
  let enteredReveal = false;
  let enteredPanorama = false;
  let enteredHold = false;
  const echoesFired = [false, false, false, false];
  let bellBottomY = 58.6;

  function measureGreatBellAndAlignPalm() {
    const wb = world.getBells?.()?.[4];
    const ground = world.sampleGround?.(0, 58.0, -438.6);
    const floorY = ground && Number.isFinite(ground.y) ? ground.y : 56.5;

    let rimZ = GREAT_BELL_POS.z + 1.75;
    let rimY = floorY + 1.55;
    bellBottomY = floorY + 2.1;

    if (wb?.pivot) {
      const prevAngle = wb.pivot.rotation.x;
      wb.pivot.rotation.x = 0;
      wb.pivot.updateMatrixWorld(true);
      bellBox.setFromObject(wb.pivot);
      wb.pivot.rotation.x = prevAngle;
      wb.pivot.updateMatrixWorld(true);

      if (!bellBox.isEmpty() && Number.isFinite(bellBox.max.z)) {
        rimZ = bellBox.max.z;
        bellBottomY = bellBox.min.y;
        rimY = Math.max(floorY + 1.25, Math.min(floorY + 2.35, bellBox.min.y + 0.35));
      }
    }

    rimPoint.set(GREAT_BELL_POS.x, rimY, rimZ);
    kaviStrikeMark.set(rimPoint.x - 0.14, floorY, rimPoint.z + 0.68);

    // Measure live right hand bone in bell_palm pose so contact is <= 0.08m from bronze lip!
    if (typeof hero.getHandWorldPos === 'function') {
      const px = hero.pos.x;
      const py = hero.pos.y;
      const pz = hero.pos.z;
      const pyaw = hero.yaw;

      hero.pos.copy(kaviStrikeMark);
      hero.prevPos?.copy(kaviStrikeMark);
      hero.renderPos?.copy(kaviStrikeMark);
      hero.yaw = 0;
      hero.setClip?.('bell_palm', { snap: true, time: 0.35, loop: false });
      hero.draw?.(0.001, 1, { frozen: false, speed: 1 });
      hero.getHandWorldPos('right', handScratch);

      const dx = rimPoint.x - handScratch.x;
      const dz = rimPoint.z - 0.42 - handScratch.z;
      if (Number.isFinite(dx) && Math.abs(dx) < 0.95) kaviStrikeMark.x += dx;
      if (Number.isFinite(dz) && Math.abs(dz) < 1.65) kaviStrikeMark.z += dz;

      hero.pos.set(px, py, pz);
      hero.prevPos?.copy(hero.pos);
      hero.yaw = pyaw;
    }
  }

  function computeCloseupFraming(drift = 0) {
    // Frame BOTH Kavi's calm face/upper torso/extended palm (lower-right) AND the
    // monumental bronze Great Bell rim (upper-left) regardless of bell hang elevation.
    const floorY = kaviStrikeMark.y;
    const kaviChestY = floorY + 1.28;
    const bellViewTopY = Math.max(floorY + 2.4, bellBottomY + 0.85);
    const vSpan = Math.max(1.85, bellViewTopY - (floorY + 0.85));
    const midY = (kaviChestY + bellViewTopY) * 0.5;
    const fov = 44;
    const dist = Math.max(3.15, (vSpan * 0.72) / Math.tan((fov * 0.5 * Math.PI) / 180));

    camPos.set(
      kaviStrikeMark.x + dist * 0.76 - drift * 0.14,
      floorY + 1.65,
      kaviStrikeMark.z + dist * 0.65 - drift * 0.1,
    );
    camTarget.set(
      rimPoint.x - 0.12,
      midY,
      (kaviStrikeMark.z + rimPoint.z) * 0.5 - 0.35,
    );
    return fov;
  }

  function placeUnmaskedWardenFlank() {
    if (typeof warden?.setUnmaskedKneel === 'function') {
      warden.setUnmaskedKneel(WARDEN_FLANK_KNEEL, 0.55);
      return;
    }
    if (warden?.boss) {
      const b = warden.boss;
      b.active = true;
      b.alive = false;
      b.yielded = true;
      b.phase = 3;
      b.hp = 0;
      b.state = 'yield';
      b.maskCrack = 1.0;
      b.targetMaskCrack = 1.0;
      b.pos.copy(WARDEN_FLANK_KNEEL);
      b.prevPos.copy(WARDEN_FLANK_KNEEL);
      b.vel.set(0, 0, 0);
      b.facing.set(0.55, 0, -0.84).normalize();
      b.floorY = WARDEN_FLANK_KNEEL.y;
      b.visual?.setBreak?.(1.0);
      b.visual?.setTelegraph?.(0, false);
      b.visual?.show?.(true);
      b.visual?.snap?.('kneel_dawn', 0);
      b.visual?.update?.(0.016, b.pos, b.prevPos, 1, b.facing, b.floorY);
    }
  }

  function start() {
    if (active) return;

    arrivalActive = false;
    active = true;
    finished = false;
    elapsed = 0;
    enteredCloseup = false;
    enteredSilence = false;
    struck = false;
    enteredReveal = false;
    enteredPanorama = false;
    enteredHold = false;
    echoesFired.fill(false);
    motes.setAlpha(0);

    input.on = false;
    input.setTouchVisible?.(false);
    eye.setDuel(null, null, 0);
    onModeChange?.('climax');

    ui.setPrompt('');
    ui.setSkipHint(false);
    ui.setCaption('');
    ui.setCinema(true);
    ui.setEndingVisible(false);

    measureGreatBellAndAlignPalm();
    placeUnmaskedWardenFlank();

    // Position Kavi cleanly at the foot of the Great Bell steps.
    approachStart.copy(KAVI_APPROACH_START);
    hero.place?.(approachStart.x, approachStart.y, approachStart.z, 0);
    hero.pos?.copy(approachStart);
    hero.prevPos?.copy(approachStart);
    hero.vel?.set(0, 0, 0);
    hero.yaw = 0;
    hero.grounded = true;
    hero.groundY = approachStart.y;
    hero.setCloseUp?.(true);
    hero.setClip?.('walk', { fade: 0.12 });

    // Fade out boss music softly into solitary summit breeze.
    sound.layer('boss', false, { immediate: true });
    sound.layer('duel', false, { immediate: true });
    sound.layer('flow', false, { immediate: true });
    sound.layer('calm', false, { immediate: true });
    sound.setBed('rain_bed', 0.08);
  }

  function update(dt) {
    if (arrivalActive) {
      updateArrival(dt);
      return;
    }
    if (!active) return;
    elapsed += dt;

    // ------------------------------------------------------------------------
    // 0.00 -> 1.20 s : Calm 3-step approach beside unmasked kneeling Storm-Warden
    // ------------------------------------------------------------------------
    if (elapsed < FINALE_CUTS.CLOSEUP) {
      const k = smoothstep(0, FINALE_CUTS.CLOSEUP, elapsed);
      hero.pos.lerpVectors(approachStart, kaviStrikeMark, k);
      hero.prevPos?.copy(hero.pos);
      hero.groundY = hero.pos.y;
      hero.yaw = 0;

      // Wide framing showing Kavi approaching, unmasked Warden kneeling calmly on left,
      // and the monumental Fifth Great Bell Arch ahead.
      camPos.set(2.1 - k * 0.35, 57.55 + k * 0.25, -432.6 - k * 2.0);
      camTarget.set(-0.35, 58.1, -440.6);
      eye.setShot(camPos, camTarget, 50, { snap: elapsed <= dt * 2, rate: 5 });
      return;
    }

    // ------------------------------------------------------------------------
    // 1.20 -> 2.00 s : 35-deg 3/4 close-up showing BOTH Kavi's calm face/palm & Great Bell!
    // ------------------------------------------------------------------------
    if (!enteredCloseup) {
      enteredCloseup = true;
      hero.pos.copy(kaviStrikeMark);
      hero.prevPos?.copy(kaviStrikeMark);
      hero.groundY = kaviStrikeMark.y;
      hero.yaw = 0;
      hero.setClip?.('bell_palm', { fade: 0.16, loop: false });
      ui.setCaption('Stillness meets the storm.');
    }

    if (elapsed < FINALE_CUTS.SILENCE_START) {
      const k = smoothstep(FINALE_CUTS.CLOSEUP, FINALE_CUTS.SILENCE_START, elapsed);
      const fov = computeCloseupFraming(k);
      eye.setShot(camPos, camTarget, fov, { snap: elapsed < FINALE_CUTS.CLOSEUP + dt * 2, rate: 4 });
      return;
    }

    // ------------------------------------------------------------------------
    // 2.00 -> 3.40 s : 1.40 s TOTAL SILENCE — camera locked completely still!
    // ------------------------------------------------------------------------
    if (!enteredSilence) {
      enteredSilence = true;
      ui.setCaption('');
      sound.silence(Infinity, 0.03);
      sound.setBed('rain_bed', 0);

      // Lock 3/4 Kavi + Great Bell composition completely still for the held breath.
      const fov = computeCloseupFraming(1.0);
      eye.setShot(camPos, camTarget, fov, { snap: true, rate: 0 });
    }

    if (elapsed < FINALE_CUTS.STRIKE) {
      sound.setBed('rain_bed', 0);
      return;
    }

    // ------------------------------------------------------------------------
    // 3.40 -> 3.58 s : THE STRIKE — 0.18 s Kurosawa woodblock freeze + bell_climax + dawn!
    // ------------------------------------------------------------------------
    if (!struck) {
      struck = true;

      look.triggerSnap?.(0.18, [0.46, 0.48], { force: true });
      loop.freeze(0.18);

      world.ringBell?.(4);
      water.addRipple?.(0, -424.0, 3.8);
      water.addRipple?.(GREAT_BELL_POS.x, GREAT_BELL_POS.z + 2.0, 3.2);

      // Restore audio squarely on the downbeat: bell_climax.mp3 + bell_ring(4) + dawn.mp3!
      sound.restoreMusic(0.02);
      playClimaxStinger();
      sound.play('bell_ring', { bell: 4, gain: 1.0, priority: 10, force: true });
      sound.play('dawn_swell', { gain: 0.88, priority: 9, force: true });
      sound.setMood({ dawn: true });

      onBellFiveRung?.();
    }

    if (elapsed < FINALE_CUTS.REVEAL_START) {
      const fov = computeCloseupFraming(1.0);
      eye.setShot(camPos, camTarget, fov + 2, { snap: true, rate: 12 });
      return;
    }

    // ------------------------------------------------------------------------
    // 3.58 -> 8.50 s : kneel_dawn + 140 white cranes + pillar-free Dawn Valley reveal
    // ------------------------------------------------------------------------
    function snapKneelDawn() {
      // Flush any lingering bell_palm crossfade weight so Kavi settles cleanly into
      // serene noble kneel_dawn with hands resting calm/poised beside his knees.
      hero.setClip?.('idle', { snap: true });
      hero.setClip?.('kneel_dawn', { snap: true, loop: true, rate: 0.72 });
    }

    if (!enteredReveal) {
      enteredReveal = true;
      hero.setCloseUp?.(false);
      hero.groundY = kaviStrikeMark.y;
      hero.setClip?.('kneel_dawn', { fade: 0.28, loop: true, rate: 0.72 });
      cranes?.erupt?.();
      eye.shake(0.12);
    }

    // Four distant bells answering in cascading harmonic fifths across the gorge (IV -> I).
    const echoBells = [3, 2, 1, 0];
    const echoPans = [-0.35, 0.35, -0.25, 0.25];
    const echoGains = [0.42, 0.36, 0.3, 0.24];
    for (let i = 0; i < FINALE_CUTS.ECHO_TIMES.length; i++) {
      if (!echoesFired[i] && elapsed >= FINALE_CUTS.ECHO_TIMES[i]) {
        echoesFired[i] = true;
        sound.play('bell_ring', {
          bell: echoBells[i],
          gain: echoGains[i],
          pan: echoPans[i],
          priority: 5,
          force: true,
        });
      }
    }

    if (elapsed < FINALE_CUTS.HOLD_START) {
      const u = smoothstep(FINALE_CUTS.REVEAL_START, FINALE_CUTS.HOLD_START, elapsed);
      onWeatherChange?.(0.88 + u * 0.115);
      motes.setAlpha(smoothstep(0.05, 0.45, u));
      sound.setBed('rain_bed', 0);

      if (elapsed < FINALE_CUTS.PANORAMA_CUT) {
        // Beat 5A (3.58 -> 5.40 s): Low arc beside kneeling Kavi & ringing Great Bell as
        // golden dawn breaks across the summit and the first white cranes erupt skyward.
        const a = smoothstep(FINALE_CUTS.REVEAL_START, FINALE_CUTS.PANORAMA_CUT, elapsed);
        camPos.set(
          2.6 + a * 2.2,
          57.6 + a * 2.2,
          -436.2 + a * 3.8,
        );
        camTarget.set(0.0, 58.2 + a * 0.6, -440.8 + a * 4.0);
        eye.setShot(camPos, camTarget, 46 + a * 8, { rate: 4.5 });
      } else {
        // Beat 5B (5.40 -> 8.50 s): Clean unobstructed overlook from INSIDE the monolith ring
        // (Z = -415.6, south monolith pair at +-5.55m lies strictly outside the 56-deg frustum!)
        // framing Kavi kneeling serenely in lower-center overlooking Sanctuaries IV -> I & cranes.
        if (!enteredPanorama) {
          enteredPanorama = true;
          const kneelYaw = Math.PI + 0.35;
          hero.place?.(KAVI_OVERLOOK_KNEEL.x, KAVI_OVERLOOK_KNEEL.y, KAVI_OVERLOOK_KNEEL.z, kneelYaw);
          hero.pos?.copy(KAVI_OVERLOOK_KNEEL);
          hero.prevPos?.copy(KAVI_OVERLOOK_KNEEL);
          hero.yaw = kneelYaw;
          hero.grounded = true;
          hero.groundY = KAVI_OVERLOOK_KNEEL.y;
          snapKneelDawn();
        }

        const p = smoothstep(FINALE_CUTS.PANORAMA_CUT, FINALE_CUTS.HOLD_START, elapsed);
        camPos.set(0.0, 58.45 + p * 0.65, -417.0 + p * 1.45);
        camTarget.set(0.0, 55.9 - p * 0.75, -390.0 + p * 26.0);
        eye.setShot(camPos, camTarget, 56, {
          snap: elapsed < FINALE_CUTS.PANORAMA_CUT + dt * 2,
          rate: 3.5,
        });
      }

      if (elapsed >= 6.0 && elapsed < 8.3) {
        ui.setCaption('The sky remembers its colour.');
      } else {
        ui.setCaption('');
      }
      return;
    }

    // ------------------------------------------------------------------------
    // 8.50 -> 11.50 s+ : Serene 100% pillar-free golden wide hold + poetic end-card
    // ------------------------------------------------------------------------
    if (!enteredHold) {
      enteredHold = true;
      finished = true;
      if (!enteredPanorama) {
        enteredPanorama = true;
        const kneelYaw = Math.PI + 0.35;
        hero.place?.(KAVI_OVERLOOK_KNEEL.x, KAVI_OVERLOOK_KNEEL.y, KAVI_OVERLOOK_KNEEL.z, kneelYaw);
        hero.pos?.copy(KAVI_OVERLOOK_KNEEL);
        hero.prevPos?.copy(KAVI_OVERLOOK_KNEEL);
        hero.yaw = kneelYaw;
        hero.grounded = true;
        hero.groundY = KAVI_OVERLOOK_KNEEL.y;
      }
      snapKneelDawn();
      onWeatherChange?.(1.0);
      motes.setAlpha(0.95);
      sound.setBed('rain_bed', 0);
      ui.setCaption('');
      ui.setCinema(false);
      ui.setEndingLine?.(selectEndingLine(getCounters()));
      ui.setEndingVisible(true);
      onModeChange?.('done');
      onComplete?.();
    }

    // Gentle pillar-free summit drift strictly inside the open south gateway (X: +-0.4m, Z: -415.5)
    // keeping Kavi kneeling cleanly in the lower third, zero pillars blocking AMBAR or horizon!
    const driftT = elapsed - FINALE_CUTS.HOLD_START;
    camPos.set(
      Math.sin(driftT * 0.14) * 0.42,
      59.1 + Math.sin(driftT * 0.1) * 0.14,
      -415.55,
    );
    camTarget.set(0.0, 55.15, -364.0);
    eye.setShot(camPos, camTarget, 56, { rate: 2.0 });
  }

  function reset() {
    active = false;
    finished = false;
    elapsed = 0;
    enteredCloseup = false;
    enteredSilence = false;
    struck = false;
    enteredReveal = false;
    enteredPanorama = false;
    enteredHold = false;
    echoesFired.fill(false);

    arrivalActive = false;
    arrivalElapsed = 0;
    arrivalPlayed = false;
    arrivalEnteredClose = false;
    arrivalEnteredGlide = false;

    motes.setAlpha(0);
    stopClimaxStinger();
    ui.setEndingVisible(false);
    ui.setCaption('');
    ui.setSkipHint(false);
    ui.setCinema(false);
    sound.restoreMusic(0.05);
  }

  return {
    get active() {
      return active;
    },
    get arrivalActive() {
      return arrivalActive;
    },
    get arrivalPlayed() {
      return arrivalPlayed;
    },
    get finished() {
      return finished;
    },
    get elapsed() {
      return elapsed;
    },
    markArrivalPlayed() {
      arrivalPlayed = true;
    },
    startArrival,
    trySkipArrival,
    start,
    update,
    reset,
    dispose() {
      motes.dispose();
    },
  };
}
