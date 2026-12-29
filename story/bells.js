// Sanctuary I-V bronze bell progression, golden aura / harmonic readiness cue,
// device-aware prompts, living shelter/gate transitions, and directed palm-strike ritual
// for Bells I-IV (Bell V delegates to finale.js).

import * as THREE from 'three';

export const WEATHER_STEPS = [0.0, 0.25, 0.5, 0.75, 0.88, 1.0];

export const BELL_SPECS = [
  {
    id: 'bell-1',
    index: 0,
    sanctuary: 'sanctuary-1',
    pos: [0, 4.5, -46],
    weather: 0.25,
    caption: 'The flood remembers the sky.',
    shelterCaption: 'Lanterns wake along the steps. The passage north opens.',
    shelterPan: {
      from: [-6.4, 10.2, -31.0],
      to: [4.8, 9.6, -40.5],
      targetFrom: [2.2, 6.2, -36.0],
      targetTo: [0.0, 7.0, -54.0],
    },
  },
  {
    id: 'bell-2',
    index: 1,
    sanctuary: 'sanctuary-2',
    pos: [0, 13.0, -146],
    weather: 0.5,
    caption: 'Light breaks through carved stone.',
    shelterCaption: 'Gallery lanterns answer the bronze. The viaduct gate rises.',
    shelterPan: {
      from: [-5.5, 16.4, -135.0],
      to: [4.2, 16.0, -141.0],
      targetFrom: [0.0, 14.5, -142.0],
      targetTo: [0.0, 14.8, -151.0],
    },
  },
  {
    id: 'bell-3',
    index: 2,
    sanctuary: 'sanctuary-3',
    pos: [0, 29.0, -271],
    weather: 0.75,
    caption: 'The gorge opens to the wind.',
    shelterCaption: 'Beacon lamps kindle across the gorge. The mirror court opens.',
    shelterPan: {
      from: [-5.8, 32.4, -260.0],
      to: [4.5, 32.0, -266.0],
      targetFrom: [0.0, 30.5, -268.0],
      targetTo: [0.0, 30.6, -275.0],
    },
  },
  {
    id: 'bell-4',
    index: 3,
    sanctuary: 'sanctuary-4',
    pos: [0, 29.2, -340],
    weather: 0.88,
    caption: 'Still water holds the sun.',
    shelterCaption: 'The valley lanterns shine as one. The summit ascent stands open.',
    shelterPan: {
      from: [-6.0, 32.6, -329.0],
      to: [4.8, 32.4, -335.0],
      targetFrom: [0.0, 30.8, -337.0],
      targetTo: [0.0, 31.2, -345.0],
    },
  },
  {
    id: 'bell-5',
    index: 4,
    sanctuary: 'sanctuary-5',
    pos: [0, 56.5, -441],
    weather: 1.0,
    caption: '',
    shelterCaption: '',
  },
];

const RITUAL = {
  STRIKE_AT: 0.6,
  SKIP_AT: 1.0,
  SHELTER_PAN_START: 1.75,
  CLEAR_END: 3.65,
  UNLOCK_AT: 4.25,
  TOTAL: 5.05,
  RANGE: 3.4,
  GREAT_BELL_RANGE: 4.0,
};

function smoothstep(a, b, x) {
  const k = Math.max(0, Math.min(1, (x - a) / Math.max(0.0001, b - a)));
  return k * k * (3 - 2 * k);
}

export function makeBells({
  scene,
  world,
  hero,
  eye,
  input,
  loop,
  sound,
  water,
  ui,
  getWeather,
  onWeatherChange,
  onBellRung,
  onStartFinale,
  onModeChange,
}) {
  const rungIds = new Set();
  const unlockedIds = new Set();

  // Pre-allocated scratch math (zero per-frame allocations).
  const bellPos = new THREE.Vector3();
  const rimPoint = new THREE.Vector3();
  const heroStartPos = new THREE.Vector3();
  const strikeMark = new THREE.Vector3();
  const handScratch = new THREE.Vector3();
  const camFrom = new THREE.Vector3();
  const camTo = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const panFrom = new THREE.Vector3();
  const panTo = new THREE.Vector3();
  const panTargetFrom = new THREE.Vector3();
  const panTargetTo = new THREE.Vector3();
  const pullDir = new THREE.Vector3();
  const rayFrom = new THREE.Vector3();
  const bellBox = new THREE.Box3();

  // Fixed-pool visual readiness aura + golden strike shockwave created once at boot.
  const auraGeo = new THREE.RingGeometry(0.95, 1.85, 36);
  auraGeo.rotateX(-Math.PI / 2);
  const auraMat = new THREE.MeshBasicMaterial({
    color: 0xf5be4f,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const auraMesh = new THREE.Mesh(auraGeo, auraMat);
  auraMesh.visible = false;
  auraMesh.renderOrder = 14;
  scene.add(auraMesh);

  const auraLight = new THREE.PointLight(0xf5be4f, 0, 16, 1.8);
  scene.add(auraLight);

  const waveGeo = new THREE.RingGeometry(0.88, 0.96, 64);
  const waveMat = new THREE.MeshBasicMaterial({
    color: 0xffe7a8,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const waveMesh = new THREE.Mesh(waveGeo, waveMat);
  waveMesh.visible = false;
  waveMesh.renderOrder = 15;
  scene.add(waveMesh);

  let clock = 0;
  let humCooldown = 0;
  let waveAge = -1;

  // Active ritual state for Bells I-IV.
  let active = false;
  let currentBell = null;
  let elapsed = 0;
  let struck = false;
  let unlockedControls = false;
  let startWeather = 0;
  let targetWeather = 0.25;
  let rimMidY = 2.0;

  function findWorldBell(spec) {
    const worldBells = world.getBells?.();
    if (!worldBells) return null;
    return worldBells.find((b) => b.id === spec.id || b.index === spec.index) || null;
  }

  function resolveBellPos(spec, out) {
    const match = findWorldBell(spec);
    if (match?.pos) {
      if (Array.isArray(match.pos)) {
        out.set(match.pos[0], match.pos[1], match.pos[2]);
      } else {
        out.set(match.pos.x, match.pos.y, match.pos.z);
      }
      return out;
    }
    return out.set(spec.pos[0], spec.pos[1], spec.pos[2]);
  }

  function measureBellRim(spec, floorY, outRim) {
    resolveBellPos(spec, bellPos);
    const wb = findWorldBell(spec);
    const defaultRadius = spec.index === 4 ? 1.75 : 1.08;
    const defaultRimY = floorY + 1.55;

    if (wb?.pivot) {
      const prevAngle = wb.pivot.rotation.x;
      wb.pivot.rotation.x = 0;
      wb.pivot.updateMatrixWorld(true);
      bellBox.setFromObject(wb.pivot);
      wb.pivot.rotation.x = prevAngle;
      wb.pivot.updateMatrixWorld(true);

      if (!bellBox.isEmpty() && Number.isFinite(bellBox.max.z)) {
        const rimZ = bellBox.max.z;
        const rimY = Math.max(floorY + 1.15, Math.min(floorY + 2.2, bellBox.min.y + 0.32));
        rimMidY = (bellBox.min.y + bellBox.max.y) * 0.5;
        return outRim.set(bellPos.x, rimY, rimZ);
      }
    }

    rimMidY = floorY + 2.4;
    return outRim.set(bellPos.x, defaultRimY, bellPos.z + defaultRadius);
  }

  function alignStrikeMarkToPalm(floorY) {
    strikeMark.set(rimPoint.x - 0.14, floorY, rimPoint.z + 0.68);
    if (typeof hero.getHandWorldPos !== 'function') return;

    const prevX = hero.pos.x;
    const prevY = hero.pos.y;
    const prevZ = hero.pos.z;
    const prevYaw = hero.yaw;

    hero.pos.copy(strikeMark);
    hero.prevPos?.copy(strikeMark);
    hero.renderPos?.copy(strikeMark);
    hero.yaw = 0;
    hero.setClip?.('bell_palm', { snap: true, time: 0.35, loop: false });
    hero.draw?.(0.001, 1, { frozen: false, speed: 1 });
    hero.getHandWorldPos('right', handScratch);

    const dx = rimPoint.x - handScratch.x;
    const dz = rimPoint.z - 0.28 - handScratch.z;
    if (Number.isFinite(dx) && Math.abs(dx) < 0.9) strikeMark.x += dx;
    if (Number.isFinite(dz) && Math.abs(dz) < 1.5) strikeMark.z += dz;

    hero.pos.set(prevX, prevY, prevZ);
    hero.prevPos?.copy(hero.pos);
    hero.yaw = prevYaw;
  }

  function getBellSpec(idOrIdx) {
    if (typeof idOrIdx === 'number') {
      return BELL_SPECS[idOrIdx] || null;
    }
    return BELL_SPECS.find((s) => s.id === idOrIdx || s.sanctuary === idOrIdx) || null;
  }

  function unlock(idOrSanctuary) {
    const spec = getBellSpec(idOrSanctuary);
    if (!spec || rungIds.has(spec.id)) return false;
    world.setBellReady?.(spec.index, true);
    if (!unlockedIds.has(spec.id)) {
      unlockedIds.add(spec.id);
      return true;
    }
    return false;
  }

  function markRung(bellId) {
    const spec = getBellSpec(bellId);
    if (!spec) return;
    rungIds.add(spec.id);
    unlockedIds.delete(spec.id);
    const wb = world.getBells?.()?.[spec.index];
    if (wb) {
      wb.rung = true;
      wb.ready = false;
    }
    if (spec.index < 4) {
      world.setBellShelterState?.(spec.index, true);
      world.setGateOpen?.(spec.index, true);
    }
  }

  function syncState(bellsArray = [], unlockedArray = []) {
    cancelRitual();
    rungIds.clear();
    unlockedIds.clear();
    const worldBells = world.getBells?.() || [];
    for (let i = 0; i < worldBells.length; i++) {
      worldBells[i].rung = false;
      worldBells[i].ready = false;
    }
    for (let i = 0; i < 4; i++) {
      world.setBellShelterState?.(i, false);
      world.setGateOpen?.(i, false);
    }
    for (const id of bellsArray) {
      const spec = getBellSpec(id);
      if (spec) {
        rungIds.add(spec.id);
        if (worldBells[spec.index]) {
          worldBells[spec.index].rung = true;
          worldBells[spec.index].ready = false;
        }
        if (spec.index < 4) {
          world.setBellShelterState?.(spec.index, true);
          world.setGateOpen?.(spec.index, true);
        }
      }
    }
    for (const id of unlockedArray) {
      const spec = getBellSpec(id);
      if (spec && !rungIds.has(spec.id)) {
        unlockedIds.add(spec.id);
        world.setBellReady?.(spec.index, true);
      }
    }
  }

  function hasAllFourBells() {
    return (
      rungIds.has('bell-1') &&
      rungIds.has('bell-2') &&
      rungIds.has('bell-3') &&
      rungIds.has('bell-4')
    );
  }

  function getNearbyReadyBell(heroPos) {
    if (!heroPos || active) return null;
    let best = null;
    let bestDist = Infinity;
    const act = input.label?.('action') || 'E';

    for (const spec of BELL_SPECS) {
      if (!unlockedIds.has(spec.id) || rungIds.has(spec.id)) continue;
      resolveBellPos(spec, bellPos);
      const dx = heroPos.x - bellPos.x;
      const dz = heroPos.z - bellPos.z;
      const dy = Math.abs(heroPos.y - bellPos.y);
      const horiz = Math.hypot(dx, dz);
      const maxRange = spec.index === 4 ? RITUAL.GREAT_BELL_RANGE : RITUAL.RANGE;
      if (horiz <= maxRange && dy < 4.0 && horiz < bestDist) {
        bestDist = horiz;
        best = {
          ...spec,
          dist: horiz,
          prompt: spec.index === 4 ? `${act} — Ring the Great Bell` : `${act} — Ring Bell`,
        };
      }
    }
    return best;
  }

  function applyStrikeEffects() {
    if (!currentBell || struck) return;
    struck = true;

    rungIds.add(currentBell.id);
    unlockedIds.delete(currentBell.id);
    world.ringBell?.(currentBell.index);

    // Light caravan shelter lanterns/travellers & slide the bronze passage gate open!
    if (currentBell.index < 4) {
      world.setBellShelterState?.(currentBell.index, true);
      world.setGateOpen?.(currentBell.index, true);
    }

    sound.play('bell_ring', {
      bell: currentBell.index,
      gain: 1.0,
      priority: 10,
      force: true,
    });
    sound.play('dawn_swell', { gain: 0.42, priority: 6 });
    sound.duck(0.32, 0.35, 1.4);

    resolveBellPos(currentBell, bellPos);
    water.addRipple?.(bellPos.x, bellPos.z, 2.5);

    waveMesh.position.copy(rimPoint);
    waveMesh.rotation.set(0, 0, 0);
    waveMesh.scale.setScalar(0.5);
    waveMesh.visible = true;
    waveAge = 0;

    loop.freeze(0.08);
    eye.shake(0.14);

    hero.hp = hero.maxHp ?? 100;
    hero.posture = 0;

    onBellRung?.(currentBell);
  }

  function trigger(idOrIdx) {
    const spec = getBellSpec(idOrIdx);
    if (!spec) return false;

    if (spec.index === 4) {
      unlockedIds.delete(spec.id);
      onStartFinale?.();
      return true;
    }

    if (active) return false;

    unlockedIds.add(spec.id);
    currentBell = spec;
    active = true;
    elapsed = 0;
    struck = false;
    unlockedControls = false;
    startWeather = getWeather ? getWeather() : 0;
    targetWeather = Math.max(startWeather, spec.weather);

    resolveBellPos(spec, bellPos);
    const ground = world.sampleGround?.(bellPos.x, bellPos.y + 1.5, bellPos.z + 1.8);
    const floorY = ground && Number.isFinite(ground.y) ? ground.y : bellPos.y;

    measureBellRim(spec, floorY, rimPoint);
    heroStartPos.copy(hero.pos);
    alignStrikeMarkToPalm(floorY);

    input.on = false;
    input.setTouchVisible?.(false);
    eye.setDuel(null, null, 0);
    onModeChange?.('bell');

    ui.setPrompt('');
    ui.setCinema(true);
    ui.setCaption('');
    ui.setSkipHint(false);

    hero.vel?.set(0, 0, 0);
    hero.grounded = true;
    hero.groundY = floorY;
    hero.yaw = 0;
    hero.setClip?.('bell_palm', { fade: 0.12, loop: false });
    return true;
  }

  function finishRitual() {
    if (!active) return;
    if (!struck) applyStrikeEffects();
    onWeatherChange?.(targetWeather);

    active = false;
    currentBell = null;
    ui.setCaption('');
    ui.setSkipHint(false);
    ui.setCinema(false);

    eye.yaw = 0;
    eye.pitch = 0.16;
    eye.clearShot();
    input.on = true;
    input.setTouchVisible?.(true);
    onModeChange?.('play');
  }

  function cancelRitual() {
    if (!active) return;
    active = false;
    currentBell = null;
    ui.setCaption('');
    ui.setSkipHint(false);
    ui.setCinema(false);
    eye.clearShot({ snap: true });
  }

  function trySkip() {
    if (!active || unlockedControls || elapsed < RITUAL.SKIP_AT) return false;
    finishRitual();
    return true;
  }

  function updateAuraAndHum(dt) {
    if (waveAge >= 0) {
      waveAge += dt;
      const u = waveAge / 1.35;
      if (u >= 1) {
        waveAge = -1;
        waveMesh.visible = false;
      } else {
        waveMesh.scale.setScalar(0.5 + u * 9.5);
        waveMat.opacity = (1 - u) * (1 - u) * 0.78;
      }
    }

    let readySpec = null;
    let bestDist = Infinity;
    for (const spec of BELL_SPECS) {
      if (!unlockedIds.has(spec.id) || rungIds.has(spec.id)) continue;
      resolveBellPos(spec, bellPos);
      const d = hero.pos ? hero.pos.distanceTo(bellPos) : 0;
      if (d < bestDist) {
        bestDist = d;
        readySpec = spec;
      }
    }

    if (!readySpec || active) {
      auraMesh.visible = false;
      auraLight.intensity = 0;
      return;
    }

    resolveBellPos(readySpec, bellPos);
    const pulse = 0.5 + 0.5 * Math.sin(clock * 2.8);
    auraMesh.visible = true;
    auraMesh.position.set(bellPos.x, bellPos.y + 0.14, bellPos.z);
    auraMesh.scale.setScalar(0.95 + pulse * 0.18);
    auraMat.opacity = 0.32 + pulse * 0.28;

    auraLight.position.set(bellPos.x, bellPos.y + 2.2, bellPos.z + 0.6);
    auraLight.intensity = 1.6 + pulse * 1.4;

    humCooldown = Math.max(0, humCooldown - dt);
    if (bestDist < 14.0 && humCooldown <= 0) {
      humCooldown = 4.6;
      sound.play('bell_ring', {
        bell: readySpec.index,
        gain: 0.12 * (1 - bestDist / 16.0),
        priority: 1,
      });
    }
  }

  function update(dt) {
    clock += dt;
    updateAuraAndHum(dt);

    if (!active || !currentBell) return;
    elapsed += dt;
    resolveBellPos(currentBell, bellPos);

    const floorY = strikeMark.y;
    const focusY = floorY + 1.42;

    // 0.00 -> 0.60 s: glide Kavi cleanly to bell-rim strike mark & frame full-body Kavi + bell.
    if (elapsed < RITUAL.STRIKE_AT) {
      const k = smoothstep(0, RITUAL.STRIKE_AT, elapsed);
      hero.pos.lerpVectors(heroStartPos, strikeMark, k);
      hero.prevPos?.copy(hero.pos);
      hero.groundY = floorY;
      hero.yaw = 0;

      rayFrom.set(bellPos.x, focusY, (strikeMark.z + bellPos.z) * 0.5);
      pullDir.set(0.62, 0.08, 0.78).normalize();
      const hit = world.raycast ? world.raycast(rayFrom, pullDir, 6.2) : 6.2;
      const clearDist = Math.max(3.4, Math.min(5.2, hit - 0.6));
      camFrom.copy(rayFrom).addScaledVector(pullDir, clearDist);
      camTarget.set(bellPos.x, focusY, bellPos.z + 0.55);
      eye.setShot(camFrom, camTarget, 52, { snap: elapsed <= dt * 2, rate: 8 });
      return;
    }

    // 0.60 s: Palm impact squarely against bronze bell lip -> shelter lanterns + gate open!
    if (!struck) {
      hero.pos.copy(strikeMark);
      hero.prevPos?.copy(hero.pos);
      hero.groundY = floorY;
      applyStrikeEffects();
    }

    if (elapsed >= RITUAL.SKIP_AT && elapsed < RITUAL.UNLOCK_AT) {
      const skipKey = input.label?.('skip') || 'Space';
      ui.setSkipHint(true, `${skipKey} — Skip`);
    }

    // 0.60 -> 1.75 s: Sweep weather & pull back behind ringing bronze bell arch.
    if (elapsed < RITUAL.SHELTER_PAN_START) {
      const wBlend = smoothstep(RITUAL.STRIKE_AT, RITUAL.CLEAR_END, elapsed);
      onWeatherChange?.(startWeather + (targetWeather - startWeather) * wBlend);

      if (elapsed >= 0.8 && currentBell.caption) {
        ui.setCaption(currentBell.caption);
      }

      const p = smoothstep(RITUAL.STRIKE_AT, RITUAL.SHELTER_PAN_START, elapsed);
      rayFrom.set(bellPos.x, focusY + 0.4, strikeMark.z);
      pullDir.set(0.32, 0.24, 0.91).normalize();
      const maxPull = 5.2 + p * 5.2;
      const hit = world.raycast ? world.raycast(rayFrom, pullDir, maxPull + 0.8) : maxPull + 0.8;
      const clearDist = Math.max(4.0, Math.min(maxPull, hit - 0.8));
      camTo.copy(rayFrom).addScaledVector(pullDir, clearDist);
      camTarget.set(bellPos.x, Math.min(rimMidY, focusY + 0.5 + p * 0.4), bellPos.z - p * 2.0);
      eye.setShot(camTo, camTarget, 52 + p * 4, { rate: 4.5 });
      return;
    }

    // 1.75 -> 3.65 s (1.9s): Clear living-world pan showing lit travellers/lanterns & rising gate!
    if (elapsed < RITUAL.CLEAR_END) {
      const wBlend = smoothstep(RITUAL.STRIKE_AT, RITUAL.CLEAR_END, elapsed);
      onWeatherChange?.(startWeather + (targetWeather - startWeather) * wBlend);

      if (currentBell.shelterCaption) {
        ui.setCaption(currentBell.shelterCaption);
      }

      const panSpec = currentBell.shelterPan;
      if (panSpec) {
        const k = smoothstep(RITUAL.SHELTER_PAN_START, RITUAL.CLEAR_END, elapsed);
        panFrom.set(...panSpec.from);
        panTo.set(...panSpec.to);
        panTargetFrom.set(...panSpec.targetFrom);
        panTargetTo.set(...panSpec.targetTo);
        camTo.lerpVectors(panFrom, panTo, k);
        camTarget.lerpVectors(panTargetFrom, panTargetTo, k);
        eye.setShot(camTo, camTarget, 56, {
          snap: elapsed < RITUAL.SHELTER_PAN_START + dt * 2,
          rate: 4.0,
        });
      }
      return;
    }

    // Lock final weather value at 3.65 s and clear caption.
    onWeatherChange?.(targetWeather);
    ui.setCaption('');
    ui.setSkipHint(false);

    // 4.25 s: Smooth blend back into live follow camera and unlock controls (zero hard cut).
    if (!unlockedControls && elapsed >= RITUAL.UNLOCK_AT) {
      unlockedControls = true;
      ui.setCinema(false);
      eye.yaw = 0;
      eye.pitch = 0.16;
      eye.clearShot();
      input.on = true;
      input.setTouchVisible?.(true);
      onModeChange?.('play');
    }

    if (elapsed >= RITUAL.TOTAL) {
      active = false;
      currentBell = null;
    }
  }

  function reset() {
    cancelRitual();
    rungIds.clear();
    unlockedIds.clear();
    for (let i = 0; i < 4; i++) {
      world.setBellShelterState?.(i, false);
      world.setGateOpen?.(i, false);
    }
    waveAge = -1;
    waveMesh.visible = false;
    auraMesh.visible = false;
    auraLight.intensity = 0;
    humCooldown = 0;
  }

  return {
    get active() {
      return active;
    },
    get currentBell() {
      return currentBell;
    },
    get rungList() {
      return BELL_SPECS.map((s) => s.id).filter((id) => rungIds.has(id));
    },
    hasAllFourBells,
    isRung(id) {
      return rungIds.has(id);
    },
    isUnlocked(id) {
      return unlockedIds.has(id);
    },
    unlock,
    markRung,
    syncState,
    getNearbyReadyBell,
    trigger,
    trySkip,
    update,
    reset,
  };
}
