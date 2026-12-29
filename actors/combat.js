// AMBAR — Martial Arts Combat, Sekiro Forearm Deflect, Posture & Synchronized 2-Person Throws.
// Implements DESIGN_BIBLE.md Section 4 & VISUAL_RULES.md:
//   - 6 rotating grounded 3-hit chains (STANDS, never repeats back-to-back)
//   - Exact 0.125s contact (HIT_AT), magnetic close-in (gap = 1.25m), frame-0 hero & victim snap
//     BEFORE hitstop (0.050-0.095s) so every still frame shows crisp fist-to-body impact
//   - Parkour vault / wall-flip / glide / airborne -> Flying Kick (5.5m lunge, instant guard-break)
//   - Timed Forearm Deflect (0.220s -> 0.140s -> 0.080s spam decay; resets on deflect or 0.50s calm)
//     + early hold standard guard (80% block, +28 posture) + vitality-coupled posture recovery
//   - Synchronized PAIR (swing/swung) 2-person wrist-locked throw auto-aiming hazards within +-40deg
//     (11.0m) -> Jali Screen shatter (+20 HP), Sandstone Pillar slam (2.2x + 2.2s stun),
//     Balustrade Ring-Out water plume (+20 HP), and Enemy Bowling (50 HP + 65 posture to both).

import * as THREE from 'three';
import { clamp, ease, computePostureRecoveryRate } from './enemies.js';

const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------------------
// Combat Frame Data Table (F) — Exact DESIGN_BIBLE.md Section 4 Numbers
// ---------------------------------------------------------------------------

export const F = {
  // 6 rotating grounded 3-hit chains (never plays the exact same chain twice in a row).
  STANDS: [
    ['crossG', 'hookG', 'roundG'],
    ['hookG', 'crossG', 'sideG'],
    ['roundG', 'crossG', 'upperG'],
    ['crossG', 'upperG', 'heel'],
    ['hookG', 'sideG', 'scythe'],
    ['crossG', 'roundG', 'sideG'],
  ],

  HIT_AT: 0.125,
  COUNTER_HIT_AT: 0.11,
  CONTACT_GAP: 1.25,
  INPUT_BUFFER_SEC: 0.22,
  TARGET_LOCK_RANGE: 7.5,

  // 3-hit grounded chain frame data.
  CHAIN_HITS: [
    {
      index: 0,
      hitAt: 0.125,
      lunge: 3.6,
      hp: 18,
      posture: 22,
      hitstop: 0.05,
      cancelAt: 0.14,
      dropRecovery: 0.28,
      knockback: 1.8,
      sound: 'hit_light',
      shake: 0.18,
    },
    {
      index: 1,
      hitAt: 0.125,
      lunge: 3.2,
      hp: 22,
      posture: 28,
      hitstop: 0.065,
      cancelAt: 0.18,
      dropRecovery: 0.32,
      knockback: 2.6,
      sound: 'hit_light',
      shake: 0.24,
    },
    {
      index: 2,
      hitAt: 0.125,
      lunge: 3.8,
      hp: 34,
      posture: 45,
      hitstop: 0.095,
      cancelAt: 0.38,
      dropRecovery: 0.38,
      knockback: 7.5,
      sound: 'hit_heavy',
      shake: 0.42,
    },
  ],

  FLYING_KICK: {
    windowSec: 0.45,
    hitAt: 0.125,
    lunge: 5.5,
    hp: 36,
    posture: 60,
    hitstop: 0.09,
    recovery: 0.3,
    knockback: 6.5,
    guardBreak: true,
    sound: 'hit_kick',
    shake: 0.38,
  },

  COUNTER_STRIKE: {
    windowSec: 0.6,
    hitAt: 0.11,
    lunge: 4.2,
    hp: 42,
    posture: 65,
    hitstop: 0.1,
    recovery: 0.26,
    knockback: 6.0,
    healHp: 10,
    snapSec: 0.09,
    sound: 'hit_heavy',
    shake: 0.44,
  },

  DEFLECT: {
    windows: [0.22, 0.14, 0.08],         // Spam decay sequence
    stillnessWindows: [0.16, 0.11, 0.07], // Stillness Path mastery replay windows
    spamWindowSec: 0.45,                 // Tapping again within 0.45s without landing narrows window
    calmResetSec: 0.5,                   // Holding calm 0.50s resets immediately to base window
    guardBlockRatio: 0.8,                // Standard guard blocks 80% HP dmg
    guardPostureAdd: 28,                 // Standard guard adds +28 Kavi posture
    maxPosture: 100,
    playerStaggerSec: 0.65,              // Kavi posture break duration
    playerStaggerEvadeAt: 0.45,          // Evade-cancelable at 0.45s
    hitstop: 0.085,
    snapSec: 0.11,
    counterWindowSec: 0.6,
    enemyPostureLight: 55,
    enemyPostureHeavy: 75,
    enemyPostureAntiAir: 100,            // Instant full posture break on Gale-Leaper dive!
  },

  POSTURE_RECOVERY: {
    delaySec: 2.2,
    rates: [16.0, 10.0, 5.0, 1.6], // >75%, 50-75%, 25-50%, <25% HP
  },

  THROW: {
    range: 3.6,
    aimConeCos: Math.cos((40 * Math.PI) / 180), // +-40 deg cone
    hazardMaxDist: 11.0,
    launchSpeed: 24.0,
    launchUp: 3.8,
    spinBaseSec: 0.36,
    spinPerRad: 0.028,
    spinMinSec: 0.42,
    spinMaxSec: 0.54,
    cameraPullback: 2.2,
    jaliBossDmg: 110,
    jaliHeal: 20,
    jaliHitstop: 0.11,
    jaliSnap: 0.14,
    pillarDmg: 80,
    pillarPosture: 60,
    pillarStunSec: 2.2,
    pillarHitstop: 0.1,
    pillarSnap: 0.1,
    ringoutParapetY: 0.95,
    ringoutHeal: 20,
    ringoutHitstop: 0.11,
    ringoutSnap: 0.16,
    bowlRadius: 1.1,
    bowlDmg: 50,
    bowlPosture: 65,
    bowlGetupSec: 1.1,
  },

  PLAYER: {
    maxHp: 100,
    mercyIframesSec: 1.0,
    respawnSec: 1.2,
    duelEngageDist: 11.5,
  },
};

// Map strike clip name to victim frame-0 hurt reaction clip (bodies-and-fights.md).
const REACTION_BY_MOVE = {
  crossG: 'hit',
  hookG: 'whip',
  roundG: 'whip',
  sideG: 'whip',
  heel: 'whip',
  upperG: 'lifted',
  scythe: 'lifted',
  flying_kick: 'whip',
  counter: 'whip',
};

const SANCTUARY_TO_BELL_IDX = {
  'sanctuary-1': 0,
  'sanctuary-2': 1,
  'sanctuary-3': 2,
  'sanctuary-4': 3,
  'sanctuary-5': 4,
};

// ---------------------------------------------------------------------------
// Pre-Allocated Impact VFX Pool (molten gold deflect sparks, hit rings, dust)
// Zero runtime allocations; strictly AMBAR palette (#FFF5D1 / #F2B738 / #E84A27).
// ---------------------------------------------------------------------------

const TAPER_ARC_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Razor-thin crescent slash / deflect ring shader: soft tapered tips & hot ivory core,
// strictly hollow center so Kavi & enemy silhouettes stay 100% readable at contact!
const TAPER_ARC_FRAG = `
uniform vec3 uCoreColor;
uniform vec3 uEdgeColor;
uniform float uAlpha;
uniform float uClosed;
varying vec2 vUv;
void main() {
  // RingGeometry maps UVs across the disc; compute angle & radius from center (0.5, 0.5).
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float radial = smoothstep(0.84, 0.94, r) * (1.0 - smoothstep(0.96, 1.0, r));
  float ang = atan(p.y, p.x); // -PI..PI
  float arcTaper = uClosed > 0.5 ? 1.0 : smoothstep(1.15, 0.15, abs(ang));
  float a = radial * arcTaper * uAlpha;
  if (a < 0.01) discard;
  vec3 col = mix(uEdgeColor, uCoreColor, smoothstep(0.35, 0.85, radial * arcTaper));
  gl_FragColor = vec4(col, a);
}
`;

const DUST_PUFF_FRAG = `
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float soft = smoothstep(1.0, 0.18, r);
  gl_FragColor = vec4(uColor, soft * soft * uAlpha);
}
`;

function createImpactVfxPool(scene) {
  if (!scene || typeof scene.add !== 'function') {
    return {
      spawnArc() {},
      spawnDeflectRing() {},
      spawnRing() {},
      spawnBurst() {},
      spawnDust() {},
      update() {},
      reset() {},
    };
  }

  const MAX_ARCS = 8;
  const MAX_SPARKS = 40;
  const MAX_DUST = 24;

  // Razor-thin hollow arc (width 0.10) — never a chunky solid donut!
  const arcGeo = new THREE.RingGeometry(0.90, 1.0, 28, 1, -1.12, 2.24);
  const fullRingGeo = new THREE.RingGeometry(0.92, 1.0, 32);
  // Elongated needle spark streak aligned along +Y so quaternion.setFromUnitVectors(UP, dir) aims it cleanly.
  const streakGeo = new THREE.OctahedronGeometry(0.04, 0);
  streakGeo.scale(0.42, 4.4, 0.42);
  // Soft radial-feathered billboard mist/dust quad (replaces solid grey spheres!).
  const dustGeo = new THREE.PlaneGeometry(0.36, 0.36);

  const arcs = [];
  for (let i = 0; i < MAX_ARCS; i++) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uCoreColor: { value: new THREE.Color(0xfff5d1) },
        uEdgeColor: { value: new THREE.Color(0xf2b738) },
        uAlpha: { value: 0 },
        uClosed: { value: 0 },
      },
      vertexShader: TAPER_ARC_VERT,
      fragmentShader: TAPER_ARC_FRAG,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(arcGeo, mat);
    mesh.visible = false;
    mesh.castShadow = false;
    mesh.renderOrder = 15;
    scene.add(mesh);
    arcs.push({
      mesh,
      mat,
      t: 0,
      dur: 0.16,
      startScale: 0.22,
      maxScale: 0.78,
      spinRate: 2.2,
      active: false,
    });
  }

  const sparks = [];
  for (let i = 0; i < MAX_SPARKS; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfff5d1,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(streakGeo, mat);
    mesh.visible = false;
    mesh.castShadow = false;
    mesh.renderOrder = 16;
    scene.add(mesh);
    sparks.push({
      mesh,
      mat,
      vel: new THREE.Vector3(),
      t: 0,
      dur: 0.2,
      baseScale: 1.0,
      active: false,
    });
  }

  const dusts = [];
  for (let i = 0; i < MAX_DUST; i++) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xc49a6e) },
        uAlpha: { value: 0 },
      },
      vertexShader: TAPER_ARC_VERT,
      fragmentShader: DUST_PUFF_FRAG,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(dustGeo, mat);
    mesh.visible = false;
    mesh.castShadow = false;
    mesh.renderOrder = 14;
    scene.add(mesh);
    dusts.push({
      mesh,
      mat,
      vel: new THREE.Vector3(),
      t: 0,
      dur: 0.24,
      maxOpacity: 0.30,
      active: false,
    });
  }

  const tmpLook = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpTangent = new THREE.Vector3();
  let arcCursor = 0;
  let sparkCursor = 0;
  let dustCursor = 0;

  function configureArc(pos, normal, { startScale, maxScale, coreHex, edgeHex, dur, closed, tilt }) {
    const r = arcs[arcCursor];
    arcCursor = (arcCursor + 1) % MAX_ARCS;
    r.active = true;
    r.t = 0;
    r.dur = dur;
    r.startScale = startScale;
    r.maxScale = maxScale;
    r.spinRate = closed ? 0.5 : 3.2;
    r.mesh.geometry = closed ? fullRingGeo : arcGeo;
    r.mat.uniforms.uCoreColor.value.setHex(coreHex);
    r.mat.uniforms.uEdgeColor.value.setHex(edgeHex);
    r.mat.uniforms.uClosed.value = closed ? 1.0 : 0.0;
    r.mat.uniforms.uAlpha.value = 0.92;
    r.mesh.visible = true;
    r.mesh.position.copy(pos);
    if (normal && normal.lengthSq() > 0.01) {
      tmpLook.copy(pos).add(normal);
      r.mesh.lookAt(tmpLook);
      if (tilt) r.mesh.rotateZ(tilt);
    } else {
      r.mesh.rotation.set(-Math.PI / 2, 0, tilt || 0);
    }
    r.mesh.scale.setScalar(startScale);
  }

  return {
    // Crisp tapered golden-ivory impact arc tightly framing the exact hit point (never obscuring silhouettes!).
    spawnArc(pos, normal, maxScale = 0.72, colorHex = 0xf2b738, dur = 0.15) {
      configureArc(pos, normal, {
        startScale: 0.20,
        maxScale: Math.min(maxScale, 1.05),
        coreHex: 0xfff5d1,
        edgeHex: colorHex,
        dur,
        closed: false,
        tilt: (Math.random() - 0.5) * 1.4,
      });
    },

    // Tight metallic concentric molten-gold clash ring right between clashing forearms on Perfect Deflect!
    spawnDeflectRing(pos, normal, maxScale = 0.68, dur = 0.18) {
      configureArc(pos, normal, {
        startScale: 0.16,
        maxScale,
        coreHex: 0xfff5d1,
        edgeHex: 0xf2b738,
        dur,
        closed: true,
        tilt: 0,
      });
    },

    // Backward-compatible alias used on environmental impacts (tight, hollow, never solid donut).
    spawnRing(pos, normal, maxScale = 1.15, colorHex = 0xf2b738, dur = 0.22) {
      configureArc(pos, normal, {
        startScale: 0.24,
        maxScale: Math.min(maxScale, 1.35),
        coreHex: 0xfff5d1,
        edgeHex: colorHex,
        dur,
        closed: true,
        tilt: 0,
      });
    },

    // Directional needle spark streaks spraying OUTWARD along the blow (never piled on top of contact!).
    spawnBurst(pos, count = 10, speed = 8.5, colorHex = 0xfff5d1, dur = 0.20, dir = null) {
      const n = Math.min(count, MAX_SPARKS);
      const hasDir = Boolean(dir && dir.lengthSq() > 0.01);
      if (hasDir) {
        tmpDir.copy(dir).normalize();
        tmpTangent.set(-tmpDir.z, 0, tmpDir.x);
        if (tmpTangent.lengthSq() < 0.01) tmpTangent.set(1, 0, 0);
        tmpTangent.normalize();
      }
      for (let i = 0; i < n; i++) {
        const s = sparks[sparkCursor];
        sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
        s.active = true;
        s.t = 0;
        s.dur = dur * (0.7 + Math.random() * 0.55);
        s.mat.color.setHex(i % 3 === 0 ? 0xf2b738 : colorHex);
        s.mat.opacity = 1.0;
        s.baseScale = 0.72 + Math.random() * 0.55;
        s.mesh.visible = true;
        s.mesh.position.copy(pos);

        const spd = speed * (0.65 + Math.random() * 0.75);
        if (hasDir) {
          // Spray cleanly in a directional cone along strike momentum + crisp tangent sparks.
          const spread = (Math.random() - 0.5) * 1.45;
          const upAmt = (Math.random() - 0.22) * 0.9;
          s.vel
            .copy(tmpDir)
            .multiplyScalar(0.55 + Math.random() * 0.7)
            .addScaledVector(tmpTangent, spread)
            .setY(upAmt)
            .normalize()
            .multiplyScalar(spd);
        } else {
          // Crisp radial metallic burst (Perfect Deflect!).
          const a = (i / Math.max(1, n)) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
          const elev = (Math.random() - 0.3) * 1.1;
          s.vel.set(Math.cos(a) * Math.cos(elev) * spd, Math.sin(elev) * spd + 1.2, Math.sin(a) * Math.cos(elev) * spd);
        }

        // Start slightly offset along velocity so center of impact stays crisp and unobstructed!
        s.mesh.position.addScaledVector(s.vel, 0.018);
        tmpLook.copy(s.vel).normalize();
        s.mesh.quaternion.setFromUnitVectors(UP, tmpLook);
        s.mesh.scale.setScalar(s.baseScale);
      }
    },

    // Soft radial-feathered surface-matched impact puffs (stone ochre / water spray / teak dust).
    spawnDust(pos, count = 4, dir = null, colorHex = 0xc49a6e) {
      const n = Math.min(count, MAX_DUST);
      for (let i = 0; i < n; i++) {
        const d = dusts[dustCursor];
        dustCursor = (dustCursor + 1) % MAX_DUST;
        d.active = true;
        d.t = 0;
        d.dur = 0.22 + Math.random() * 0.14;
        d.maxOpacity = 0.24 + Math.random() * 0.10;
        d.mat.uniforms.uColor.value.setHex(colorHex);
        d.mat.uniforms.uAlpha.value = d.maxOpacity;
        d.mesh.visible = true;
        d.mesh.position.copy(pos);
        const a = Math.random() * Math.PI * 2;
        const spd = 1.4 + Math.random() * 3.5;
        d.vel.set(
          Math.cos(a) * spd + (dir ? dir.x * 2.6 : 0),
          0.5 + Math.random() * 1.6,
          Math.sin(a) * spd + (dir ? dir.z * 2.6 : 0),
        );
        d.mesh.position.addScaledVector(d.vel, 0.04);
        d.mesh.scale.setScalar(0.55 + Math.random() * 0.35);
      }
    },

    update(dt, camRef = null) {
      for (let i = 0; i < MAX_ARCS; i++) {
        const r = arcs[i];
        if (!r.active) continue;
        r.t += dt;
        const k = clamp(r.t / r.dur, 0, 1);
        const easeOut = 1 - (1 - k) * (1 - k) * (1 - k);
        r.mesh.scale.setScalar(r.startScale + (r.maxScale - r.startScale) * easeOut);
        r.mesh.rotateZ(r.spinRate * dt);
        r.mat.uniforms.uAlpha.value = (1 - k) * (1 - k) * 0.92;
        if (k >= 1) {
          r.active = false;
          r.mesh.visible = false;
        }
      }
      for (let i = 0; i < MAX_SPARKS; i++) {
        const s = sparks[i];
        if (!s.active) continue;
        s.t += dt;
        const k = clamp(s.t / s.dur, 0, 1);
        s.vel.y -= 13.0 * dt;
        s.vel.x *= Math.exp(-3.5 * dt);
        s.vel.z *= Math.exp(-3.5 * dt);
        s.mesh.position.addScaledVector(s.vel, dt);
        if (s.vel.lengthSq() > 0.04) {
          tmpLook.copy(s.vel).normalize();
          s.mesh.quaternion.setFromUnitVectors(UP, tmpLook);
        }
        const shrink = (1 - k) * s.baseScale;
        s.mesh.scale.set(shrink, shrink * (1.25 - k * 0.5), shrink);
        s.mat.opacity = 1 - k * k;
        if (k >= 1) {
          s.active = false;
          s.mesh.visible = false;
        }
      }
      for (let i = 0; i < MAX_DUST; i++) {
        const d = dusts[i];
        if (!d.active) continue;
        d.t += dt;
        const k = clamp(d.t / d.dur, 0, 1);
        d.vel.multiplyScalar(Math.exp(-5.5 * dt));
        d.mesh.position.addScaledVector(d.vel, dt);
        if (camRef && camRef.quaternion) {
          d.mesh.quaternion.copy(camRef.quaternion);
        }
        d.mesh.scale.setScalar(0.55 + k * 1.55);
        d.mat.uniforms.uAlpha.value = (1 - k) * (1 - k) * d.maxOpacity;
        if (k >= 1) {
          d.active = false;
          d.mesh.visible = false;
        }
      }
    },

    reset() {
      for (let i = 0; i < MAX_ARCS; i++) {
        arcs[i].active = false;
        arcs[i].mesh.visible = false;
      }
      for (let i = 0; i < MAX_SPARKS; i++) {
        sparks[i].active = false;
        sparks[i].mesh.visible = false;
      }
      for (let i = 0; i < MAX_DUST; i++) {
        dusts[i].active = false;
        dusts[i].mesh.visible = false;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Main Combat Controller Factory
// ---------------------------------------------------------------------------

export function makeCombat({
  hero,
  movement = null,
  parkour = null,
  world = null,
  enemies = null,
  warden = null,
  input = null,
  eye = null,
  loop = null,
  look = null,
  sound = null,
  warn = null,
  water = null,
  scene = null,
  cam = null,
  onHeroDown = null,
  canRingBell = null,
} = {}) {
  const vfx = createImpactVfxPool(scene);

  // Scratch vectors & pre-allocated pools (zero per-frame allocations).
  const heroForward = new THREE.Vector3(0, 0, -1);
  const heroVelZero = new THREE.Vector3();
  const toTarget = new THREE.Vector3();
  const lungeDir = new THREE.Vector3();
  const contactPos = new THREE.Vector3();
  const handPos = new THREE.Vector3();
  const swingForward = new THREE.Vector3();
  const throwDir = new THREE.Vector3();
  const probeDir = new THREE.Vector3();
  const screenProj = new THREE.Vector3();
  const snapScreenXY = [0.5, 0.5];
  const aliveList = [];
  const thrownList = [];

  // Pre-allocated warn threat pool (up to 10 simultaneous threats, zero GC).
  const MAX_THREATS = 10;
  const threatPool = Array.from({ length: MAX_THREATS }, () => ({
    key: '',
    p: new THREE.Vector3(),
    heat: 0,
  }));
  const activeThreats = [];
  const throwReleaseDir = new THREE.Vector3(0, 0, -1);
  const aiCtx = {
    heroPos: null,
    heroVel: null,
    heroForward,
    camPos: null,
    camYaw: 0,
    warn,
    combat: null,
    sound,
    water,
    loop,
    look,
    eye,
    sanctuaryId: null,
  };

  const baseCameraFar = eye?.far ?? 4.8;

  // Player combat state.
  const state = {
    hp: F.PLAYER.maxHp,
    maxHp: F.PLAYER.maxHp,
    posture: 0,
    maxPosture: F.DEFLECT.maxPosture,
    postureHitAgo: 10,

    mode: 'neutral', // 'neutral' | 'strike' | 'deflect' | 'guard' | 'stagger' | 'throw' | 'down'
    modeTimer: 0,
    mercyTimer: 0,
    respawnTimer: 0,

    // 6 rotating grounded 3-hit chains
    lastChainIdx: -1,
    currentChainIdx: 0,
    chainStep: 0,
    queuedNextStrike: false,
    activeStrike: null, // { kind, clip, spec, target, contactDone, lungeRemaining, openerVerb }

    // Timed forearm deflect + anti-spam decay
    deflectTimer: 0,
    deflectWindowCurrent: F.DEFLECT.windows[0],
    deflectSpamTier: 0,
    deflectSpamResetTimer: 0,
    deflectCalmTimer: 0,
    deflectSpamLockout: 0,

    // Counter / Throw window opened by Perfect Deflect
    counterWindow: 0,
    counterTarget: null,

    // Kick-Off Backflip finisher window (0.18s after Hit 3 kick / Flying Kick on surviving foe)
    backflipWindow: 0,
    backflipAwayDir: new THREE.Vector3(0, 0, 1),

    // Hitstop-safe simulation-time KeyE throw buffer (never drops KeyE pressed during hitstop freeze!)
    throwBufferSec: 0,

    // Stillness Path mastery replay flag (0.16s deflect window + Phase-1 2x boss adaptation)
    stillnessMode: false,

    // Synchronized PAIR 2-person throw state
    throwState: null, // { victim, startAngle, turnRad, duration, elapsed, releaseDir, intendedHazard }

    // Camera duel & music heat
    duelFocus: null,
    duelHeat: 0,
    throwCameraExtra: 0,

    // Counters exposed on window.ambar.now.counters
    counters: {
      strikes: 0,
      deflects: 0,
      throws: 0,
      envKOs: 0,
      hitsTaken: 0,
      blockedStrikes: 0,
    },
  };

  // Pre-allocated tutorial signal payload for main.js Area 4 contextual hints (zero per-frame alloc!).
  const tutorialSignals = {
    blockedStrikeCount: 0,
    deflectCount: 0,
    throwCount: 0,
    strikeCount: 0,
    enemyTelegraphing: false,
    canThrow: false,
  };

  function getActiveDeflectWindows() {
    return state.stillnessMode ? F.DEFLECT.stillnessWindows : F.DEFLECT.windows;
  }

  // Surface-matched contact-point impact puffs (POLISH_PLAYBOOK §2: ochre stone / water spray / wood splinters).
  function spawnSurfacePuff(pos, count, dir, overrideSurface = null) {
    let surface = overrideSurface;
    if (!surface && world && typeof world.sampleGround === 'function') {
      const g = world.sampleGround(pos.x, pos.y + 0.8, pos.z);
      surface = g?.surface || 'stone';
    }
    if (surface === 'water') {
      vfx.spawnDust(pos, count + 2, dir, 0xe8eef2);
      water?.addRipple?.(pos.x, pos.z, 1.45);
    } else if (surface === 'wood') {
      vfx.spawnDust(pos, count + 2, dir, 0x7a4d32);
    } else {
      vfx.spawnDust(pos, count, dir, 0xc49a6e);
    }
  }

  function getHeroPos() {
    return hero?.pos || movement?.pos || contactPos.set(0, 0, 0);
  }

  function getHeroVel() {
    return movement?.vel || hero?.vel || heroVelZero;
  }

  function getHeroYaw() {
    if (typeof hero?.yaw === 'number') return hero.yaw;
    if (typeof movement?.yaw === 'number') return movement.yaw;
    return eye?.yaw ?? 0;
  }

  function setHeroYawFromDir(dir) {
    const yaw = Math.atan2(dir.x, dir.z);
    if (hero && 'yaw' in hero) hero.yaw = yaw;
    if (movement && 'yaw' in movement) movement.yaw = yaw;
    if (hero && typeof hero.setFacing === 'function') hero.setFacing(dir);
  }

  function setHeroClip(name, opts) {
    if (hero && typeof hero.setClip === 'function') {
      hero.setClip(name, opts);
    }
    if (hero && 'clip' in hero) hero.clip = name;
  }

  function syncHeroFields() {
    if (!hero) return;
    hero.hp = Math.round(state.hp);
    hero.maxHp = state.maxHp;
    hero.posture = Math.round(state.posture);
    hero.combo = state.mode === 'strike' ? state.chainStep + 1 : 0;
    hero.deflectWindow = +(state.deflectTimer > 0 ? state.deflectTimer : 0).toFixed(3);
    hero.inCombatBlow =
      state.mode === 'strike' ||
      state.mode === 'throw' ||
      state.mode === 'stagger' ||
      state.mode === 'down';
    if (typeof hero.setDamageTint === 'function') {
      hero.setDamageTint(clamp(state.hp / state.maxHp, 0, 1));
    }
  }

  function computeSanctuaryBellIdx() {
    const hPos = getHeroPos();
    const sanc = world?.sanctuaryAt ? world.sanctuaryAt(hPos) : null;
    if (sanc && sanc in SANCTUARY_TO_BELL_IDX) return SANCTUARY_TO_BELL_IDX[sanc];
    if (warden?.isActive?.()) return 4;
    return 0;
  }

  function projectToSnapXY(worldPos) {
    if (!cam) {
      snapScreenXY[0] = 0.5;
      snapScreenXY[1] = 0.5;
      return snapScreenXY;
    }
    screenProj.copy(worldPos).project(cam);
    snapScreenXY[0] = clamp(screenProj.x * 0.5 + 0.5, 0.1, 0.9);
    snapScreenXY[1] = clamp(-screenProj.y * 0.5 + 0.5, 0.1, 0.9);
    return snapScreenXY;
  }

  function triggerWoodblockSnap(sec, worldPos) {
    if (!look || typeof look.triggerSnap !== 'function') return;
    const xy = worldPos ? projectToSnapXY(worldPos) : null;
    look.triggerSnap(sec, xy);
  }

  function gatherAllAliveTargets(out) {
    out.length = 0;
    if (enemies && typeof enemies.getAlive === 'function') {
      enemies.getAlive(out);
    }
    if (warden && warden.isAlive && warden.isAlive()) {
      out.push(warden.boss);
    }
    return out;
  }

  function getForwardAimDir(out) {
    const moveVec = input && typeof input.move === 'function' ? input.move() : null;
    if (moveVec && (Math.abs(moveVec.x) > 0.15 || Math.abs(moveVec.y) > 0.15) && eye?.walk) {
      out.copy(eye.walk(moveVec)).setY(0);
      if (out.lengthSq() > 0.001) return out.normalize();
    }
    const yaw = eye?.yaw ?? getHeroYaw();
    return out.set(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();
  }

  const wallRayOrigin = new THREE.Vector3();
  const wallRayDir = new THREE.Vector3();
  const safeTargetPos = new THREE.Vector3();

  // Returns true if a tall solid wall or locked bronze bell gate blocks horizontal line-of-sight at chest height.
  function isBlockedByWall(fromPos, toPos, margin = 0.25) {
    if (!world || typeof world.raycast !== 'function') return false;
    const dx = toPos.x - fromPos.x;
    const dz = toPos.z - fromPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.15) return false;
    wallRayOrigin.set(fromPos.x, Math.max(fromPos.y, toPos.y) + 1.15, fromPos.z);
    wallRayDir.set(dx / dist, 0, dz / dist);
    const hitDist = world.raycast(wallRayOrigin, wallRayDir, dist);
    return Number.isFinite(hitDist) && hitDist < dist - margin;
  }

  // Moves desiredPos cleanly from a known-legal anchor (fromPos) without ever jumping past a thin gate centerline
  // or dipping below floor elevation into a supporting terrace slab!
  function clampStepNoWallClip(fromPos, desiredPos, radius = 0.42) {
    if (desiredPos.y < fromPos.y) desiredPos.y = fromPos.y;
    const dx = desiredPos.x - fromPos.x;
    const dz = desiredPos.z - fromPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.001 && world && typeof world.raycast === 'function') {
      wallRayOrigin.set(fromPos.x, fromPos.y + 1.15, fromPos.z);
      wallRayDir.set(dx / dist, 0, dz / dist);
      const hitDist = world.raycast(wallRayOrigin, wallRayDir, dist + radius);
      if (Number.isFinite(hitDist) && hitDist < dist + radius) {
        const allow = Math.max(0, hitDist - radius - 0.02);
        desiredPos.x = fromPos.x + wallRayDir.x * allow;
        desiredPos.z = fromPos.z + wallRayDir.z * allow;
      }
    }
    if (world && typeof world.collideHorizontal === 'function') {
      world.collideHorizontal(desiredPos, radius, 1.8);
    }
    return desiredPos;
  }

  function findBestTarget(maxRange, { preferStaggered = false, requireThrowable = false } = {}) {
    const hPos = getHeroPos();
    getForwardAimDir(heroForward);
    gatherAllAliveTargets(aliveList);

    let best = null;
    let bestScore = Infinity;

    for (let i = 0; i < aliveList.length; i++) {
      const t = aliveList[i];
      if (t.state === 'grabbed' || t.state === 'thrown' || t.state === 'dead' || t.state === 'yield') {
        continue;
      }

      if (requireThrowable) {
        if (t.throwResistTimer > 0) continue;
        const isStaggered = t.state === 'stagger' || t.state === 'kneel_open';
        const isCounterEligible =
          !t.isBoss && state.counterWindow > 0 && (!state.counterTarget || state.counterTarget === t);
        // Sleeping Dogs martial grapple also catches reeling light skirmishers right after a clean hit
        // (NEVER bypasses Sanctuary I deflectOnly / guarded deflectToOpen enemies before a deflect!).
        const isReelingSkirmisher =
          !t.isBoss &&
          !t.deflectOnly &&
          !(t.deflectToOpen && t.ironGuardUp) &&
          t.kind !== 'bronze_warden' &&
          t.state === 'reel';
        if (!isStaggered && !isCounterEligible && !isReelingSkirmisher) continue;
      }

      toTarget.subVectors(t.pos, hPos);
      const dy = Math.abs(toTarget.y);
      const flatDist = Math.hypot(toTarget.x, toTarget.z);
      if (flatDist > maxRange || dy > 3.2) continue;
      if (isBlockedByWall(hPos, t.pos, 0.28)) continue;

      const dot = flatDist > 0.05
        ? (toTarget.x * heroForward.x + toTarget.z * heroForward.z) / flatDist
        : 1;
      let score = flatDist - dot * 2.2;
      if (preferStaggered && t.state === 'stagger') score -= 3.5;
      if (t === state.counterTarget && state.counterWindow > 0) score -= 4.0;
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  function pickNextChainIndex() {
    const count = F.STANDS.length;
    // Rotate through all 6 chains without ever repeating the same chain twice in a row.
    let next = (state.lastChainIdx + 1) % count;
    if (state.lastChainIdx >= 0 && Math.random() < 0.45) {
      const alt = Math.floor(Math.random() * (count - 1));
      next = alt >= state.lastChainIdx ? alt + 1 : alt;
    }
    state.lastChainIdx = next;
    return next;
  }

  // -------------------------------------------------------------------------
  // Player Offensive Actions: 3-Hit Chains, Flying Kick, Deflect Counter
  // -------------------------------------------------------------------------

  function isFlyingKickEligible() {
    if (parkour && typeof parkour.consumeFlyingKick === 'function') {
      if (parkour.consumeFlyingKick()) return true;
    }
    if (parkour && parkour.flyingKickReady > 0) {
      parkour.flyingKickReady = 0;
      return true;
    }
    // Also honor live airborne jump-kick when moving forward off the ground!
    const grounded = movement ? movement.grounded : hero?.grounded ?? true;
    const airSec = movement?.airborneSec ?? hero?.airborneSec ?? 0;
    const hv = getHeroVel();
    const speed = Math.hypot(hv.x, hv.z);
    if (!grounded && airSec > 0.04 && speed >= 4.0) {
      return true;
    }
    return false;
  }

  function startStrike(forcedStep = null) {
    const isFollowup = forcedStep !== null && forcedStep > 0;
    const hPos = getHeroPos();

    let kind = 'chain';
    let spec;
    let clip;
    let openerVerb = 'STRIKE';

    if (!isFollowup && state.counterWindow > 0) {
      kind = 'counter';
      spec = F.COUNTER_STRIKE;
      clip = 'crossG';
      openerVerb = 'DASH_STRIKE';
      state.counterWindow = 0;
    } else if (!isFollowup && isFlyingKickEligible()) {
      kind = 'flying_kick';
      spec = F.FLYING_KICK;
      clip = 'flying_kick';
      openerVerb = 'VAULT_KICK';
    } else {
      if (!isFollowup) {
        state.currentChainIdx = pickNextChainIndex();
        state.chainStep = 0;
      } else {
        state.chainStep = forcedStep;
      }
      spec = F.CHAIN_HITS[clamp(state.chainStep, 0, F.CHAIN_HITS.length - 1)];
      clip = F.STANDS[state.currentChainIdx][state.chainStep];

      // Distinguish Dash-Strike opener for Storm-Warden adaptation memory.
      const hv = getHeroVel();
      if (!isFollowup && Math.hypot(hv.x, hv.z) > 12.2) {
        openerVerb = 'DASH_STRIKE';
      }
    }

    const target = findBestTarget(Math.max(spec.lunge + 1.6, F.TARGET_LOCK_RANGE));
    let lungeDist = 0;

    if (target) {
      lungeDir.subVectors(target.pos, hPos).setY(0);
      const dist = lungeDir.length();
      if (dist > 0.05) {
        lungeDir.divideScalar(dist);
        setHeroYawFromDir(lungeDir);
        lungeDist = clamp(dist - F.CONTACT_GAP, 0, spec.lunge);
      } else {
        getForwardAimDir(lungeDir);
      }
    } else {
      getForwardAimDir(lungeDir);
      setHeroYawFromDir(lungeDir);
      lungeDist = Math.min(1.4, spec.lunge * 0.35);
    }

    state.mode = 'strike';
    state.modeTimer = 0;
    state.queuedNextStrike = false;
    state.activeStrike = {
      kind,
      clip,
      spec,
      target,
      lungeDir: lungeDir.clone(),
      lungeRemaining: lungeDist,
      contactDone: false,
      openerVerb,
      isOpener: !isFollowup,
    };

    setHeroClip(clip, { rate: 1.0, fade: 0.04, twos: true });
    sound?.play?.('swing', { gain: kind === 'flying_kick' ? 0.9 : 0.72 });
  }

  function resolveStrikeContact(strike) {
    strike.contactDone = true;
    const hPos = getHeroPos();
    const target = strike.target;

    // Re-check nearest target if initial target moved or none locked initially.
    const victim = target && target.alive ? target : findBestTarget(2.6);
    if (!victim || !victim.alive) return;

    toTarget.subVectors(victim.pos, hPos);
    const flatDist = Math.hypot(toTarget.x, toTarget.z);
    if (flatDist > 2.85 || Math.abs(toTarget.y) > 2.6) return;
    if (isBlockedByWall(hPos, victim.pos, 0.25)) return;

    if (flatDist > 0.05) {
      lungeDir.set(toTarget.x / flatDist, 0, toTarget.z / flatDist);
      setHeroYawFromDir(lungeDir);
    }

    // 1. Storm-Warden Shadow-Of-The-Wheel opener adaptation check BEFORE contact lands!
    if (victim.isBoss && strike.isOpener && strike.kind !== 'counter' && warden) {
      const adapted = warden.checkAdaptation(strike.openerVerb, hPos, sound);
      if (adapted) {
        // Boss slipped or parried our repeated opener!
        loop?.freeze?.(0.065);
        eye?.shake?.(0.22);
        vfx.spawnRing(victim.mid, UP, 1.4, 0x8ce0d0, 0.25);
        return;
      }
    }

    // 2. Magnetic contact snap: pull hero cleanly to gap = 1.25m without EVER crossing a wall or locked gate!
    const adjust = flatDist - F.CONTACT_GAP;
    if (Math.abs(adjust) < 1.8) {
      contactPos.copy(hPos).addScaledVector(lungeDir, adjust);
      clampStepNoWallClip(hPos, contactPos, 0.40);
      hPos.x = contactPos.x;
      hPos.z = contactPos.z;
      if (hero && typeof hero.snapToContact === 'function') {
        hero.snapToContact(hPos);
      }
    }

    // Compute frontal angle dot for Bronze-Warden iron guard check.
    const fromAngleDot = -(lungeDir.x * victim.facing.x + lungeDir.z * victim.facing.z);
    const reactionClip = REACTION_BY_MOVE[strike.clip] || 'hit';
    const isFlyingKick = strike.kind === 'flying_kick';
    const isCounter = strike.kind === 'counter';
    const isExecution = victim.state === 'stagger' || victim.state === 'kneel_open';
    // Sanctuary I deflect-lesson enemies take a lethal 2.5x Deflect Counter (~76 HP when staggered)!
    const isDeflectLessonTarget = Boolean(victim.deflectOnly || victim.deflectToOpen);
    const strikeHpDmg = isCounter && isDeflectLessonTarget
      ? (isExecution ? 38 : Math.round(strike.spec.hp * 2.5))
      : strike.spec.hp;

    let hitRes;
    if (victim.isBoss && warden) {
      hitRes = warden.applyHit({
        hpDamage: strikeHpDmg,
        postureDamage: strike.spec.posture,
        reactionClip,
        knockbackDir: lungeDir,
        knockbackSpeed: strike.spec.knockback,
        isExecution,
        isCounter,
        isFlyingKick,
        sound,
        loop,
        look,
        eye,
      });
    } else if (enemies) {
      hitRes = enemies.applyHit(victim, {
        hpDamage: strikeHpDmg,
        postureDamage: strike.spec.posture,
        reactionClip,
        knockbackDir: lungeDir,
        knockbackSpeed: strike.spec.knockback,
        fromAngleDot,
        isFlyingKick,
        isExecution,
        sound,
      });
    }

    if (!hitRes) return;
    state.counters.strikes++;

    // Compute exact fist/foot contact midpoint between fighters (nothing covering torsos!).
    contactPos.set(
      hPos.x + (victim.pos.x - hPos.x) * 0.58,
      hPos.y + 1.12,
      hPos.z + (victim.pos.z - hPos.z) * 0.58,
    );

    if (hitRes.blocked) {
      // Iron forearm guard bounce: track blockedStrikeCount for Area 4 coach & spark dull metal recoil!
      state.counters.blockedStrikes++;
      if (victim.isBoss) {
        sound?.play?.('strike_clink', { gain: 0.85 });
      }
      loop?.freeze?.(0.045);
      eye?.shake?.(0.16);
      vfx.spawnDeflectRing(contactPos, lungeDir, 0.36, 0.11);
      vfx.spawnBurst(contactPos, 5, 6.0, 0xd8c8a8, 0.14, null);
      return;
    }

    // Counter Strike heals Kavi +10 HP and fires 0.09s Kurosawa Woodblock Snap!
    if (isCounter) {
      state.hp = Math.min(state.maxHp, state.hp + F.COUNTER_STRIKE.healHp);
      triggerWoodblockSnap(F.COUNTER_STRIKE.snapSec, contactPos);
    }

    // Breaking a Storm-Warden phase (mask crack / shatter) grants a steadying +25 HP second wind!
    if (hitRes.phased) {
      state.hp = Math.min(state.maxHp, state.hp + 25);
      state.posture = 0;
    }

    // Crisp tapered golden-ivory arc + directional needle spark streaks + surface-matched contact puffs!
    const isKickFinisher =
      isFlyingKick ||
      (state.chainStep === 2 &&
        (strike.clip === 'roundG' || strike.clip === 'sideG' || strike.clip === 'heel'));
    if (isFlyingKick || hitRes.postureBroken || hitRes.killed || state.chainStep === 2) {
      vfx.spawnArc(contactPos, lungeDir, hitRes.killed ? 0.96 : 0.82, 0xf2b738, 0.17);
      vfx.spawnBurst(contactPos, hitRes.killed ? 14 : 10, 10.5, 0xfff5d1, 0.20, lungeDir);
      spawnSurfacePuff(contactPos, hitRes.killed ? 5 : 4, lungeDir);
      if (hitRes.killed) {
        triggerWoodblockSnap(0.11, contactPos);
      } else if (isKickFinisher && victim.alive) {
        // Open 0.18s Kick-Off Backflip finisher window (POLISH_PLAYBOOK §2)!
        state.backflipWindow = 0.18;
        state.backflipAwayDir.copy(lungeDir).negate().setY(0);
        if (state.backflipAwayDir.lengthSq() > 0.01) state.backflipAwayDir.normalize();
      }
    } else {
      vfx.spawnArc(contactPos, lungeDir, 0.64, 0xf2b738, 0.14);
      vfx.spawnBurst(contactPos, 7, 8.2, 0xfff5d1, 0.16, lungeDir);
      spawnSurfacePuff(contactPos, 3, lungeDir);
    }

    // Apply hitstop AFTER frame-0 hero & victim snaps!
    const stopSec = hitRes.killed ? Math.max(strike.spec.hitstop, 0.095) : strike.spec.hitstop;
    loop?.freeze?.(stopSec);
    eye?.shake?.(strike.spec.shake);
    sound?.play?.(strike.spec.sound, { gain: isCounter || isFlyingKick ? 0.95 : 0.8 });
    sound?.duck?.(0.25, 0.12, 0.28);
  }

  // -------------------------------------------------------------------------
  // Sekiro Timed Forearm Deflect & Posture System
  // -------------------------------------------------------------------------

  function startDeflectTap() {
    const wins = getActiveDeflectWindows();
    // Spam-decay rule: tapping again within 0.45s without landing a deflect narrows window;
    // further rapid spam enters guard lockout until calm or landed deflect!
    if (state.deflectSpamLockout > 0) {
      state.deflectSpamResetTimer = F.DEFLECT.spamWindowSec;
      state.deflectCalmTimer = 0;
      state.mode = 'guard';
      state.modeTimer = 0;
      state.activeStrike = null;
      setHeroClip('guard', { rate: 1.0, fade: 0.05 });
      return;
    }

    if (state.deflectSpamResetTimer > 0) {
      if (state.deflectSpamTier >= wins.length - 1) {
        state.deflectSpamLockout = 0.3;
        state.deflectTimer = 0;
        state.deflectSpamResetTimer = F.DEFLECT.spamWindowSec;
        state.deflectCalmTimer = 0;
        state.mode = 'guard';
        state.modeTimer = 0;
        state.activeStrike = null;
        setHeroClip('guard', { rate: 1.0, fade: 0.05 });
        return;
      }
      state.deflectSpamTier++;
    } else {
      state.deflectSpamTier = 0;
    }

    state.deflectWindowCurrent = wins[state.deflectSpamTier];
    state.deflectTimer = state.deflectWindowCurrent;
    state.deflectSpamResetTimer = F.DEFLECT.spamWindowSec;
    state.deflectCalmTimer = 0;

    state.mode = 'deflect';
    state.modeTimer = 0;
    state.activeStrike = null;
    setHeroClip('blockG', { rate: 1.0, fade: 0.04 });
    sound?.play?.('swing', { gain: 0.35 });
  }

  // Called by enemies.js and warden.js on the exact active hit frame of an enemy strike!
  // Returns 'deflected' | 'guarded' | 'evaded' | 'hit'.
  function onEnemyStrikeHit(attacker, attackSpec = {}) {
    if (state.mode === 'down' || state.mode === 'throw') return 'evaded';

    const hPos = getHeroPos();
    const isEvading =
      (parkour && typeof parkour.isInvulnerable === 'function' && parkour.isInvulnerable()) ||
      state.mercyTimer > 0;

    // 1. PERFECT FOREARM DEFLECT (inside active 0.220/0.140/0.080s or Stillness 0.160/0.110/0.070s window)
    if (state.deflectTimer > 0) {
      state.counters.deflects++;

      // Reset spam-decay & lockout immediately to full base window on any successful deflect!
      const wins = getActiveDeflectWindows();
      state.deflectSpamTier = 0;
      state.deflectSpamResetTimer = 0;
      state.deflectSpamLockout = 0;
      state.deflectWindowCurrent = wins[0];

      // Sanctuary I Deflect-Lesson enemies grant the strongest reward, picture & sound in AMBAR:
      // instant 100% posture break, +15 HP heal, 0.14s woodblock snap, 0.11s hitstop, -3.5deg FOV!
      const isDeflectLesson = Boolean(attacker?.deflectOnly || attacker?.deflectToOpen);

      // Perfect deflect: 0 HP damage, NEVER breaks Kavi's posture (even at 99/100),
      // and restores composed breath (+15 HP on Sanctuary I lesson, +4 HP elsewhere)!
      state.hp = Math.min(state.maxHp, state.hp + (isDeflectLesson ? 15 : 4));
      state.posture = Math.min(state.maxPosture - 1, state.posture + 10);
      state.postureHitAgo = 0;

      // Face attacker cleanly and snap forearm deflect pose BEFORE hitstop!
      toTarget.subVectors(attacker.pos, hPos).setY(0);
      if (toTarget.lengthSq() > 0.01) {
        toTarget.normalize();
        setHeroYawFromDir(toTarget);
      }
      if (hero && typeof hero.snapToContact === 'function') hero.snapToContact(hPos);
      setHeroClip('blockG', { rate: 1.0, fade: 0.02 });

      // Compute attacker posture damage (+100% instant break on Sanctuary I lesson & Gale-Leaper dive!).
      let attackerPosture = isDeflectLesson
        ? Math.max(100, attacker.maxPosture || 100)
        : (attackSpec.deflectPosture
          || (attackSpec.aerial
            ? F.DEFLECT.enemyPostureAntiAir
            : attackSpec.heavy
              ? F.DEFLECT.enemyPostureHeavy
              : F.DEFLECT.enemyPostureLight));

      if (attacker.isBoss && warden) {
        if (attackSpec.isWindDash) {
          warden.onWindDashDeflected({ sound, loop, look, eye });
        } else {
          warden.applyHit({
            hpDamage: 0,
            postureDamage: attackerPosture,
            isDeflect: true,
            sound,
            loop,
            look,
            eye,
          });
        }
      } else if (enemies) {
        enemies.applyHit(attacker, {
          hpDamage: 0,
          postureDamage: attackerPosture,
          isDeflect: true,
          sound,
        });
      }

      // Open Counter Strike or Throw window (generous 1.2s on Sanctuary I deflect lesson, 0.6s otherwise)!
      state.counterWindow = isDeflectLesson ? 1.2 : F.DEFLECT.counterWindowSec;
      state.counterTarget = attacker;

      // Audio + Kurosawa Woodblock Snap + Hitstop + Tight Molten-Gold Forearm Clash Ring!
      contactPos.set(
        hPos.x + (attacker.pos.x - hPos.x) * 0.5,
        hPos.y + 1.18,
        hPos.z + (attacker.pos.z - hPos.z) * 0.5,
      );
      const bellIdx = computeSanctuaryBellIdx();
      sound?.play?.('deflect_clang', { bell: bellIdx, gain: 1.0, force: true });
      sound?.duck?.(0.35, 0.16, 0.38);
      loop?.freeze?.(isDeflectLesson ? 0.11 : F.DEFLECT.hitstop);
      triggerWoodblockSnap(isDeflectLesson ? 0.14 : F.DEFLECT.snapSec, contactPos);
      eye?.shake?.(isDeflectLesson ? 0.46 : 0.38);
      eye?.pulseFov?.(isDeflectLesson ? -3.5 : -2.5, isDeflectLesson ? 0.10 : 0.08, isDeflectLesson ? 0.22 : 0.16);

      vfx.spawnDeflectRing(contactPos, toTarget, isDeflectLesson ? 0.88 : 0.72, isDeflectLesson ? 0.22 : 0.18);
      vfx.spawnBurst(contactPos, isDeflectLesson ? 20 : 14, isDeflectLesson ? 13.0 : 11.5, 0xfff5d1, 0.24, null);
      return 'deflected';
    }

    // 2. EVADE I-FRAMES OR POST-HIT MERCY I-FRAMES
    if (isEvading) {
      return 'evaded';
    }

    // 3. EARLY HOLD = STANDARD GUARD (80% HP block, +28 Kavi posture)
    const holdingGuard =
      state.mode === 'guard' ||
      (input?.held?.deflect && state.mode !== 'stagger');
    if (holdingGuard) {
      const dmg = (attackSpec.damage || 20) * (1 - F.DEFLECT.guardBlockRatio);
      state.hp = Math.max(1, state.hp - dmg);
      state.posture += F.DEFLECT.guardPostureAdd;
      state.postureHitAgo = 0;

      sound?.play?.('deflect_clang', { bell: computeSanctuaryBellIdx(), gain: 0.5 });
      loop?.freeze?.(0.05);
      eye?.shake?.(0.24);
      vfx.spawnBurst(hPos, 6, 5.5, 0xf2b738, 0.18);

      if (state.posture >= state.maxPosture) {
        state.posture = state.maxPosture;
        state.mode = 'stagger';
        state.modeTimer = 0;
        setHeroClip('stagger', { rate: 1.0, fade: 0.05 });
        sound?.play?.('posture_break', { gain: 0.85 });
        eye?.shake?.(0.45);
      }
      return 'guarded';
    }

    // 4. UNBLOCKED HIT
    const rawDamage = attackSpec.damage || 20;
    state.hp = Math.max(0, state.hp - rawDamage);
    state.posture = Math.min(state.maxPosture - 1, state.posture + 18);
    state.postureHitAgo = 0;
    state.mercyTimer = F.PLAYER.mercyIframesSec;
    state.counters.hitsTaken++;
    state.activeStrike = null;
    state.queuedNextStrike = false;

    toTarget.subVectors(hPos, attacker.pos).setY(0);
    if (toTarget.lengthSq() > 0.01) toTarget.normalize();
    else toTarget.set(0, 0, 1);

    if (parkour && typeof parkour.applyExternalImpulse === 'function') {
      parkour.applyExternalImpulse(toTarget.x * 7.5, 2.2, toTarget.z * 7.5);
    } else if (movement?.vel) {
      movement.vel.x = toTarget.x * 7.5;
      movement.vel.z = toTarget.z * 7.5;
    }

    sound?.play?.('player_hurt', { gain: 0.95 });
    loop?.freeze?.(0.06);
    eye?.shake?.(0.45);
    vfx.spawnBurst(hPos, 10, 7.0, 0xe84a27, 0.24);

    if (state.hp <= 0) {
      state.mode = 'down';
      state.modeTimer = 0;
      state.respawnTimer = F.PLAYER.respawnSec;
      setHeroClip('thrown', { rate: 1.0, fade: 0.06 });
    } else {
      state.mode = 'neutral';
      setHeroClip('hit', { rate: 1.0, fade: 0.04 });
    }
    return 'hit';
  }

  // -------------------------------------------------------------------------
  // Synchronized 2-Person Throw & Environmental Finishers (Sleeping Dogs)
  // -------------------------------------------------------------------------

  function selectThrowReleaseVector(heroPos, victim) {
    getForwardAimDir(heroForward);

    // 1. Auto-aim nearest environmental hazard within +-40deg cone (11.0m max range)!
    let bestHazard = null;
    if (world && typeof world.findHazard === 'function') {
      // Sample center and +-20/+-38 deg rays so we always catch hazards inside +-40deg cone.
      const offsets = [0, 0.32, -0.32, 0.65, -0.65];
      let bestScore = Infinity;
      for (let i = 0; i < offsets.length; i++) {
        const a = offsets[i];
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        probeDir.set(
          heroForward.x * ca - heroForward.z * sa,
          0,
          heroForward.x * sa + heroForward.z * ca,
        ).normalize();
        const h = world.findHazard(heroPos, probeDir, F.THROW.hazardMaxDist);
        if (!h || h.broken) continue;
        toTarget.subVectors(h.pos, heroPos).setY(0);
        const d = toTarget.length();
        if (d < 0.8 || d > F.THROW.hazardMaxDist) continue;
        const cosA = (toTarget.x * heroForward.x + toTarget.z * heroForward.z) / d;
        if (cosA < F.THROW.aimConeCos) continue;
        // Prefer Jali screens and ring-outs slightly over pillars for dramatic instant KOs!
        const kindBonus = h.kind === 'jali' || h.kind === 'ringout' ? -2.2 : 0;
        const score = d + kindBonus - cosA * 1.5;
        if (score < bestScore) {
          bestScore = score;
          bestHazard = h;
        }
      }
    }

    if (bestHazard) {
      throwDir.subVectors(bestHazard.pos, heroPos).setY(0);
      if (throwDir.lengthSq() > 0.01) {
        return { dir: throwDir.normalize().clone(), hazard: bestHazard };
      }
    }

    // 2. Otherwise aim toward another alive enemy inside +-40deg for Enemy Bowling!
    gatherAllAliveTargets(aliveList);
    let bestBowl = null;
    let bestBowlDist = F.THROW.hazardMaxDist;
    for (let i = 0; i < aliveList.length; i++) {
      const other = aliveList[i];
      if (other === victim) continue;
      toTarget.subVectors(other.pos, heroPos).setY(0);
      const d = toTarget.length();
      if (d < 1.5 || d > bestBowlDist) continue;
      const cosA = (toTarget.x * heroForward.x + toTarget.z * heroForward.z) / d;
      if (cosA >= F.THROW.aimConeCos) {
        bestBowlDist = d;
        bestBowl = other;
      }
    }
    if (bestBowl) {
      throwDir.subVectors(bestBowl.pos, heroPos).setY(0).normalize();
      return { dir: throwDir.clone(), hazard: null };
    }

    // 3. Fallback: throw cleanly along player aim direction.
    return { dir: heroForward.clone(), hazard: null };
  }

  function startThrow(victim) {
    const hPos = getHeroPos();
    const { dir: releaseDir, hazard: intendedHazard } = selectThrowReleaseVector(hPos, victim);

    // Compute smooth centrifugal whip arc (len = clamp(0.50 + turnRad * 0.075, 0.55, 0.75)).
    toTarget.subVectors(victim.pos, hPos).setY(0);
    const startAngle = toTarget.lengthSq() > 0.01
      ? Math.atan2(toTarget.z, toTarget.x)
      : Math.atan2(heroForward.z, heroForward.x);
    const endAngle = Math.atan2(releaseDir.z, releaseDir.x);
    let turnRad = ((endAngle - startAngle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    if (turnRad < 1.6) turnRad += Math.PI * 2;
    const duration = clamp(
      F.THROW.spinBaseSec + turnRad * F.THROW.spinPerRad,
      F.THROW.spinMinSec,
      F.THROW.spinMaxSec,
    );

    state.mode = 'throw';
    state.modeTimer = 0;
    state.activeStrike = null;
    state.counterWindow = 0;
    state.counters.throws++;

    state.throwState = {
      victim,
      startAngle,
      turnRad,
      duration,
      elapsed: 0,
      releaseDir,
      intendedHazard,
    };

    if (victim.isBoss && warden) {
      warden.enterGrab();
    } else if (enemies) {
      enemies.enterGrab(victim);
    }

    setHeroClip('swing', { rate: 1.0 / duration, fade: 0.05 });
    sound?.play?.('throw_whoosh', { gain: 0.95 });
    loop?.freeze?.(0.05);
  }

  function stepThrow(dt) {
    const ts = state.throwState;
    if (!ts || !ts.victim || !ts.victim.alive) {
      state.throwState = null;
      state.mode = 'neutral';
      return;
    }

    ts.elapsed += dt;
    const k = clamp(ts.elapsed / ts.duration, 0, 1);
    // Centrifugal acceleration curve matching Vesper's swing feel (k^1.35).
    const angle = ts.startAngle + ts.turnRad * Math.pow(k, 1.35);
    swingForward.set(Math.cos(angle), 0, Math.sin(angle));
    setHeroYawFromDir(swingForward);

    // Pull camera back +2.2m side-angled during throw so neither fighter blocks the frame!
    state.throwCameraExtra = F.THROW.cameraPullback;
    state.duelFocus = ts.victim;

    // Synchronize victim wrist directly to hero's grabbing hand bone every frame!
    const hPos = getHeroPos();
    if (hero && typeof hero.getHandWorldPos === 'function') {
      hero.getHandWorldPos('right', handPos);
    } else {
      handPos.set(
        hPos.x + swingForward.x * 0.85,
        hPos.y + 1.15,
        hPos.z + swingForward.z * 0.85,
      );
    }

    ts.victim.pos.set(
      hPos.x + swingForward.x * 1.25,
      hPos.y,
      hPos.z + swingForward.z * 1.25,
    );
    clampStepNoWallClip(hPos, ts.victim.pos, 0.42);
    ts.victim.visual?.lockToHeroHand?.(handPos, swingForward, k, ts.victim.pos);
    clampStepNoWallClip(hPos, ts.victim.pos, 0.42);
    if (ts.victim.visual?.root) {
      ts.victim.visual.root.position.copy(ts.victim.pos);
    }
    ts.victim.prevPos.copy(ts.victim.pos);
    ts.victim.mid.set(ts.victim.pos.x, ts.victim.pos.y + 1.0, ts.victim.pos.z);

    if (k >= 1) {
      // Launch victim at 24.0 m/s horizontal, +3.8 m/s vertical (clears 0.95m balustrades cleanly!).
      const vx = ts.releaseDir.x * F.THROW.launchSpeed;
      const vy = F.THROW.launchUp;
      const vz = ts.releaseDir.z * F.THROW.launchSpeed;

      setHeroYawFromDir(ts.releaseDir);
      if (ts.victim.isBoss && warden) {
        warden.enterThrownFlight(vx, vy, vz, ts.intendedHazard);
      } else if (enemies) {
        enemies.enterThrownFlight(ts.victim, vx, vy, vz, ts.intendedHazard);
      }

      sound?.play?.('throw_whoosh', { gain: 1.0 });
      eye?.shake?.(0.3);
      eye?.pulseFov?.(3.5, 0.10, 0.22);
      state.throwState = null;
      state.mode = 'neutral';
    }
  }

  // Resolve in-flight environmental finishers & enemy bowling every physics tick!
  function stepThrownFinishers() {
    thrownList.length = 0;
    if (enemies && typeof enemies.getThrown === 'function') {
      enemies.getThrown(thrownList);
    }
    if (warden && warden.isAlive && warden.isAlive() && warden.boss.state === 'thrown') {
      thrownList.push(warden.boss);
    }
    if (thrownList.length === 0) return;

    gatherAllAliveTargets(aliveList);

    for (let i = 0; i < thrownList.length; i++) {
      const victim = thrownList[i];
      const speed = Math.hypot(victim.vel.x, victim.vel.z);
      if (speed > 0.1) {
        throwDir.set(victim.vel.x / speed, 0, victim.vel.z / speed);
      } else {
        throwDir.set(0, 0, 1);
      }

      // 1. Check Balustrade / Flooded Pool / Gorge Ring-Out (non-boss enemies).
      // Let thrown foe clear the 0.95m balustrade and splash cleanly into the flooded water basin!
      if (!victim.isBoss && world && typeof world.sampleGround === 'function') {
        const g = world.sampleGround(victim.pos.x, victim.pos.y + 0.8, victim.pos.z);
        const waterY = g && Number.isFinite(g.y) ? g.y : 0;
        const overWaterSplash =
          g &&
          g.surface === 'water' &&
          (victim.pos.y <= waterY + 1.05 || (victim.pos.y - waterY > 1.2 && victim.vel.y < -0.5));
        const overVoidDrop = g && g.surface === 'void' && victim.vel.y < 0;
        if (overWaterSplash || overVoidDrop) {
          // Instant Ring-Out KO + 4m water plume + expanding mirror ripple + +20 HP heal!
          enemies.applyHit(victim, { forceKill: true, reactionClip: 'thrown' });
          state.hp = Math.min(state.maxHp, state.hp + F.THROW.ringoutHeal);
          state.counters.envKOs++;

          water?.spawnPlume?.(victim.pos.x, waterY, victim.pos.z);
          water?.addRipple?.(victim.pos.x, victim.pos.z, 2.5);
          sound?.play?.('water_plunge', { gain: 1.0 });
          sound?.duck?.(0.35, 0.16, 0.4);
          loop?.freeze?.(F.THROW.ringoutHitstop);
          triggerWoodblockSnap(F.THROW.ringoutSnap, victim.mid);
          eye?.shake?.(0.5);
          vfx.spawnRing(victim.pos, UP, 1.35, 0xe8eef2, 0.35);
          spawnSurfacePuff(victim.pos, 6, UP, 'water');
          continue;
        }
      }

      // 2. Check Jali Screen & Sandstone Pillar / Summit Monolith hazard impacts!
      let hazard = victim.throwIntendedHazard && !victim.throwIntendedHazard.broken
        ? victim.throwIntendedHazard
        : null;
      if (hazard && hazard.kind === 'ringout') hazard = null; // Let ringout foes fly cleanly over parapet into water!
      if (hazard && hazard.pos) {
        const distToH = Math.hypot(victim.pos.x - hazard.pos.x, victim.pos.z - hazard.pos.z);
        if (distToH > (hazard.radius || 1.2) + 0.95) hazard = null;
      }
      if (!hazard && world && typeof world.findHazard === 'function') {
        const probe = world.findHazard(victim.pos, throwDir, 1.6);
        if (probe && !probe.broken && probe.kind !== 'ringout' && probe.pos) {
          const d = Math.hypot(victim.pos.x - probe.pos.x, victim.pos.z - probe.pos.z);
          if (d <= (probe.radius || 1.2) + 0.85) hazard = probe;
        }
      }

      if (hazard) {
        if (hazard.kind === 'jali') {
          world?.breakHazard?.(hazard.id, throwDir);
          if (victim.isBoss && warden) {
            warden.applyHit({
              hpDamage: F.THROW.jaliBossDmg,
              postureDamage: 95,
              isMonolithThrow: true,
              sound,
              loop,
              look,
              eye,
            });
          } else if (enemies) {
            enemies.applyHit(victim, { forceKill: true, reactionClip: 'thrown' });
            state.counters.envKOs++;
          }
          state.hp = Math.min(state.maxHp, state.hp + F.THROW.jaliHeal);
          sound?.play?.('jali_shatter', { gain: 1.0 });
          sound?.duck?.(0.35, 0.16, 0.35);
          loop?.freeze?.(F.THROW.jaliHitstop);
          triggerWoodblockSnap(F.THROW.jaliSnap, hazard.pos);
          eye?.shake?.(0.55);
          vfx.spawnRing(hazard.pos, throwDir, 1.35, 0xf2b738, 0.26);
          vfx.spawnBurst(hazard.pos, 18, 12.0, 0xfff5d1, 0.28, throwDir);
          spawnSurfacePuff(hazard.pos, 6, throwDir, 'wood');
          continue;
        }

        if (hazard.kind === 'pillar') {
          world?.breakHazard?.(hazard.id, throwDir, { forceShatter: Boolean(victim.isBoss) });
          victim.vel.copy(throwDir).multiplyScalar(-3.5);
          victim.vel.y = 1.2;
          if (victim.isBoss && warden) {
            const bRes = warden.applyHit({
              hpDamage: F.THROW.jaliBossDmg,
              postureDamage: 95,
              isMonolithThrow: true,
              sound,
              loop,
              look,
              eye,
            });
            state.hp = Math.min(state.maxHp, state.hp + F.THROW.jaliHeal + (bRes?.phased ? 25 : 0));
            if (bRes?.phased) state.posture = 0;
          } else if (enemies) {
            const res = enemies.applyHit(victim, {
              hpDamage: F.THROW.pillarDmg,
              postureDamage: F.THROW.pillarPosture,
              stunDuration: F.THROW.pillarStunSec,
              reactionClip: 'stagger',
              sound,
            });
            if (res.killed) {
              state.counters.envKOs++;
              state.hp = Math.min(state.maxHp, state.hp + F.THROW.jaliHeal);
            }
          }
          sound?.play?.('pillar_slam', { gain: 1.0 });
          sound?.duck?.(0.32, 0.14, 0.32);
          loop?.freeze?.(F.THROW.pillarHitstop);
          triggerWoodblockSnap(F.THROW.pillarSnap, hazard.pos);
          eye?.shake?.(0.58);
          vfx.spawnRing(hazard.pos, throwDir, 1.25, 0xf2b738, 0.26);
          vfx.spawnBurst(hazard.pos, 14, 10.5, 0xe8b89a, 0.26, throwDir);
          spawnSurfacePuff(hazard.pos, 6, throwDir, 'stone');
          continue;
        }
      }

      // 3. Check Enemy-Into-Enemy Bowling (r = 1.1m -> 50 HP + 65 Posture to both, prone 1.1s)!
      for (let j = 0; j < aliveList.length; j++) {
        const other = aliveList[j];
        if (other === victim || other.state === 'grabbed' || victim.bowledSet?.has(other)) continue;
        const dist = Math.hypot(victim.pos.x - other.pos.x, victim.pos.z - other.pos.z);
        if (dist <= F.THROW.bowlRadius && Math.abs(victim.pos.y - other.pos.y) < 1.8) {
          victim.bowledSet?.add(other);
          if (other.isBoss && warden) {
            warden.applyHit({
              hpDamage: F.THROW.bowlDmg,
              postureDamage: F.THROW.bowlPosture,
              reactionClip: 'thrown',
              knockbackDir: throwDir,
              knockbackSpeed: 7.0,
              sound,
              loop,
              look,
              eye,
            });
          } else if (enemies) {
            enemies.enterProneBowling(other, throwDir, F.THROW.bowlDmg, F.THROW.bowlPosture, F.THROW.bowlGetupSec);
          }
          if (!victim.isBoss && enemies) {
            enemies.enterProneBowling(victim, throwDir, F.THROW.bowlDmg, F.THROW.bowlPosture, F.THROW.bowlGetupSec);
          }
          victim.vel.multiplyScalar(0.35);
          sound?.play?.('hit_heavy', { gain: 1.0 });
          loop?.freeze?.(0.08);
          eye?.shake?.(0.45);
          vfx.spawnRing(other.mid, UP, 2.2, 0xf2b738, 0.3);
          vfx.spawnBurst(other.mid, 14, 9.0, 0xfff5d1, 0.26);
          break;
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Main Fixed-Step Update & Render
  // -------------------------------------------------------------------------

  function updateWarnAndDuelCamera(dt) {
    const hPos = getHeroPos();
    gatherAllAliveTargets(aliveList);

    // Populate zero-alloc warn threats array for all active telegraphs.
    activeThreats.length = 0;
    let closest = null;
    let closestDist = F.PLAYER.duelEngageDist;
    let maxHeat = 0;

    for (let i = 0; i < aliveList.length; i++) {
      const e = aliveList[i];
      const d = Math.hypot(e.pos.x - hPos.x, e.pos.z - hPos.z);
      if (d < closestDist) {
        closestDist = d;
        closest = e;
      }
      if (e.telegraphHeat > 0.05 && activeThreats.length < MAX_THREATS) {
        const slot = threatPool[activeThreats.length];
        slot.key = e.id;
        slot.p.copy(e.mid);
        slot.heat = e.telegraphHeat;
        activeThreats.push(slot);
        if (e.telegraphHeat > maxHeat) maxHeat = e.telegraphHeat;
      }
    }

    if (warn && typeof warn.show === 'function') {
      warn.show(activeThreats, dt);
    }

    // Smoothly manage side-angle duel camera framing & throw +2.2m pullback.
    const focus = state.throwState?.victim || closest;
    state.duelFocus = focus;

    if (eye) {
      const targetExtra = state.mode === 'throw' ? F.THROW.cameraPullback : 0;
      state.throwCameraExtra += (targetExtra - state.throwCameraExtra) * ease(8, dt);
      eye.far = baseCameraFar + state.throwCameraExtra;

      if (focus && focus.alive) {
        const weight = state.mode === 'throw' ? 1.0 : clamp(1.2 - closestDist / F.PLAYER.duelEngageDist, 0.35, 0.95);
        eye.setDuel?.(hPos, focus.pos, weight);
      } else {
        eye.setDuel?.(null, null, 0);
      }
    }

    const wantHeat = focus ? clamp(0.68 + maxHeat * 0.32, 0, 1) : 0;
    state.duelHeat += (wantHeat - state.duelHeat) * ease(4, dt);
  }

  function step(dt) {
    state.modeTimer += dt;
    state.mercyTimer = Math.max(0, state.mercyTimer - dt);
    state.counterWindow = Math.max(0, state.counterWindow - dt);
    if (state.counterWindow <= 0) state.counterTarget = null;
    if (state.backflipWindow > 0) {
      state.backflipWindow = Math.max(0, state.backflipWindow - dt);
    }
    if (state.throwBufferSec > 0) {
      state.throwBufferSec = Math.max(0, state.throwBufferSec - dt);
    }

    // Deflect active window & Sekiro spam-decay timers.
    const activeWins = getActiveDeflectWindows();
    if (state.deflectTimer > 0) {
      state.deflectTimer = Math.max(0, state.deflectTimer - dt);
    }
    if (state.deflectSpamLockout > 0) {
      state.deflectSpamLockout = Math.max(0, state.deflectSpamLockout - dt);
    }
    if (state.deflectSpamResetTimer > 0) {
      state.deflectSpamResetTimer = Math.max(0, state.deflectSpamResetTimer - dt);
      if (state.deflectSpamResetTimer <= 0) {
        state.deflectSpamTier = 0;
        state.deflectSpamLockout = 0;
        state.deflectWindowCurrent = activeWins[0];
      }
    }
    if (state.mode !== 'deflect' && state.deflectSpamTier > 0) {
      state.deflectCalmTimer += dt;
      if (state.deflectCalmTimer >= F.DEFLECT.calmResetSec) {
        state.deflectSpamTier = 0;
        state.deflectSpamResetTimer = 0;
        state.deflectSpamLockout = 0;
        state.deflectWindowCurrent = activeWins[0];
      }
    }

    // Vitality-coupled Kavi posture recovery after 2.2s delay!
    state.postureHitAgo += dt;
    if (state.mode !== 'stagger' && state.posture > 0 && state.postureHitAgo >= F.POSTURE_RECOVERY.delaySec) {
      const rate = computePostureRecoveryRate(state.hp, state.maxHp);
      state.posture = Math.max(0, state.posture - rate * dt);
    }

    // Handle downed player clean 1.2s checkpoint respawn.
    if (state.mode === 'down') {
      state.respawnTimer -= dt;
      if (state.respawnTimer <= 0) {
        state.hp = state.maxHp;
        state.posture = 0;
        state.mode = 'neutral';
        state.mercyTimer = 1.5;
        onHeroDown?.();
      }
      movement?.setCombatLocked?.(true);
      parkour?.setCombatLocked?.(true);
      syncHeroFields();
      return;
    }

    // Kick-Off Backflip Finisher (POLISH_PLAYBOOK §2): tapping Space or Shift within 0.18s of kick hitstop!
    if (
      state.backflipWindow > 0 &&
      state.mode !== 'throw' &&
      parkour &&
      typeof parkour.triggerKickOffBackflip === 'function'
    ) {
      const wantBackflip = (input?.take?.('jump', 160) ?? false) || (input?.held?.shift ?? false);
      if (wantBackflip) {
        state.backflipWindow = 0;
        state.mode = 'neutral';
        state.activeStrike = null;
        parkour.triggerKickOffBackflip(state.backflipAwayDir);
      }
    }

    // Read player combat inputs (respecting 0.22s input buffer!).
    const wantDeflect = input?.take?.('deflect', F.INPUT_BUFFER_SEC * 1000) ?? false;
    const wantStrike = input?.take?.('strike', F.INPUT_BUFFER_SEC * 1000) ?? false;
    const canBellNow = canRingBell ? canRingBell() : false;
    const throwCandidate = !canBellNow ? findBestTarget(F.THROW.range, { preferStaggered: true, requireThrowable: true }) : null;
    const rawThrowInput =
      (input?.take?.('action', F.INPUT_BUFFER_SEC * 1000) ?? false) ||
      state.throwBufferSec > 0;
    const wantThrow =
      throwCandidate &&
      state.mode !== 'throw' &&
      state.mode !== 'stagger' &&
      rawThrowInput;

    if (wantThrow) {
      state.throwBufferSec = 0;
      startThrow(throwCandidate);
    } else if (state.mode === 'stagger') {
      // Kavi posture broken for 0.65s, evade-cancelable at 0.45s!
      if (state.modeTimer >= F.DEFLECT.playerStaggerEvadeAt && input?.peek?.('action', 150)) {
        state.mode = 'neutral';
        state.posture = 0;
      } else if (state.modeTimer >= F.DEFLECT.playerStaggerSec) {
        state.mode = 'neutral';
        state.posture = 0;
      }
    } else if (state.mode === 'throw') {
      stepThrow(dt);
    } else if (state.mode === 'strike') {
      const s = state.activeStrike;
      if (wantDeflect) {
        // Sekiro-grade responsive deflect-cancel (during wind-up or post-contact)!
        startDeflectTap();
      } else {
        if (wantStrike && s.kind === 'chain' && state.chainStep < F.CHAIN_HITS.length - 1) {
          state.queuedNextStrike = true;
        }

        // Magnetic close-in lunge toward target up to HIT_AT (never crosses locked gates or walls!).
        if (!s.contactDone && s.lungeRemaining > 0) {
          const stepDist = Math.min(s.lungeRemaining, (s.spec.lunge / Math.max(0.08, s.spec.hitAt)) * dt);
          const hPos = getHeroPos();
          safeTargetPos.set(hPos.x + s.lungeDir.x * stepDist, hPos.y, hPos.z + s.lungeDir.z * stepDist);
          clampStepNoWallClip(hPos, safeTargetPos, 0.38);
          hPos.x = safeTargetPos.x;
          hPos.z = safeTargetPos.z;
          s.lungeRemaining -= stepDist;
        }

        if (!s.contactDone && state.modeTimer >= s.spec.hitAt) {
          resolveStrikeContact(s);
        }

        const cancelAt = s.spec.cancelAt ?? s.spec.recovery;
        const recovery = s.spec.dropRecovery ?? s.spec.recovery;
        if (state.queuedNextStrike && state.modeTimer >= cancelAt) {
          startStrike(state.chainStep + 1);
        } else if (state.modeTimer >= recovery) {
          state.mode = 'neutral';
          state.activeStrike = null;
        }
      }
    } else if (state.mode === 'deflect') {
      if (wantStrike) {
        startStrike(0);
      } else if (wantDeflect) {
        startDeflectTap();
      } else if (state.deflectTimer <= 0) {
        if (input?.held?.deflect) {
          state.mode = 'guard';
          setHeroClip('guard', { rate: 1.0, fade: 0.08 });
        } else {
          state.mode = 'neutral';
        }
      }
    } else if (state.mode === 'guard') {
      if (wantStrike) {
        startStrike(0);
      } else if (wantDeflect) {
        startDeflectTap();
      } else if (!input?.held?.deflect) {
        state.mode = 'neutral';
      }
    } else {
      // Neutral state
      if (wantDeflect) {
        startDeflectTap();
      } else if (wantStrike) {
        startStrike(0);
      }
    }

    // Step enemy AI & Storm-Warden boss AI with pre-allocated live combat context!
    const hPos = getHeroPos();
    aiCtx.heroPos = hPos;
    aiCtx.heroVel = getHeroVel();
    aiCtx.camPos = cam?.position || null;
    aiCtx.camYaw = eye?.yaw ?? 0;
    aiCtx.combat = api;
    aiCtx.sanctuaryId = world?.sanctuaryAt ? world.sanctuaryAt(hPos) : null;

    if (enemies && typeof enemies.step === 'function') {
      enemies.step(dt, aiCtx);
    }
    if (warden && typeof warden.step === 'function') {
      warden.step(dt, aiCtx);
    }

    // Resolve airborne thrown enemy environmental finishers & bowling!
    stepThrownFinishers();

    // Update warn arrows & side-angle duel camera framing.
    updateWarnAndDuelCamera(dt);
    const locked = api.isCombatLocked();
    movement?.setCombatLocked?.(locked);
    parkour?.setCombatLocked?.(locked);
    syncHeroFields();
  }

  function draw(dt, alpha) {
    // Latch KeyE press during hitstop freeze frames (draw() runs even while loop.freeze pauses step()!)
    if (
      state.mode !== 'throw' &&
      state.mode !== 'stagger' &&
      state.mode !== 'down' &&
      input &&
      (input.held?.action || input.peek?.('action', 260)) &&
      api.canThrow()
    ) {
      state.throwBufferSec = Math.max(state.throwBufferSec, 0.26);
    }
    vfx.update(dt, cam);
    if (enemies && typeof enemies.draw === 'function') {
      enemies.draw(dt, alpha);
    }
    if (warden && typeof warden.draw === 'function') {
      warden.draw(dt, alpha);
    }
    // Re-lock thrown victim wrist to hero hand bone every rendered frame (ARCHITECTURE.md!).
    const ts = state.throwState;
    if (state.mode === 'throw' && ts && ts.victim && ts.victim.alive) {
      const k = clamp(ts.elapsed / ts.duration, 0, 1);
      const angle = ts.startAngle + ts.turnRad * Math.pow(k, 1.35);
      swingForward.set(Math.cos(angle), 0, Math.sin(angle));
      const hPos = getHeroPos();
      if (hero && typeof hero.getHandWorldPos === 'function') {
        hero.getHandWorldPos('right', handPos);
      } else {
        handPos.set(
          hPos.x + swingForward.x * 0.85,
          hPos.y + 1.15,
          hPos.z + swingForward.z * 0.85,
        );
      }
      ts.victim.visual?.lockToHeroHand?.(handPos, swingForward, k, ts.victim.pos);
      clampStepNoWallClip(hPos, ts.victim.pos, 0.42);
      if (ts.victim.visual?.root) {
        ts.victim.visual.root.position.copy(ts.victim.pos);
      }
    }
  }

  function reset() {
    state.hp = state.maxHp;
    state.posture = 0;
    state.postureHitAgo = 10;
    state.mode = 'neutral';
    state.modeTimer = 0;
    state.mercyTimer = 0;
    state.respawnTimer = 0;
    state.lastChainIdx = -1;
    state.chainStep = 0;
    state.queuedNextStrike = false;
    state.activeStrike = null;
    state.deflectTimer = 0;
    state.deflectWindowCurrent = getActiveDeflectWindows()[0];
    state.deflectSpamTier = 0;
    state.deflectSpamResetTimer = 0;
    state.deflectCalmTimer = 0;
    state.deflectSpamLockout = 0;
    state.counterWindow = 0;
    state.counterTarget = null;
    state.backflipWindow = 0;
    state.throwBufferSec = 0;
    state.throwState = null;
    state.duelFocus = null;
    state.duelHeat = 0;
    state.throwCameraExtra = 0;
    state.counters.strikes = 0;
    state.counters.deflects = 0;
    state.counters.throws = 0;
    state.counters.envKOs = 0;
    state.counters.hitsTaken = 0;
    state.counters.blockedStrikes = 0;
    if (eye) {
      eye.far = baseCameraFar;
      eye.setDuel?.(null, null, 0);
    }
    warn?.clear?.();
    vfx.reset();
    syncHeroFields();
  }

  const api = {
    F,
    state,
    counters: state.counters,
    step,
    draw,
    reset,
    onEnemyStrikeHit,

    setStillnessMode(on) {
      state.stillnessMode = Boolean(on);
      state.deflectWindowCurrent = getActiveDeflectWindows()[0];
      warden?.setStillnessMode?.(state.stillnessMode);
    },

    heal(amount = F.PLAYER.maxHp) {
      state.hp = clamp(state.hp + amount, 0, state.maxHp);
      syncHeroFields();
    },

    healFull() {
      state.hp = state.maxHp;
      state.posture = 0;
      syncHeroFields();
    },

    isCombatLocked() {
      return (
        state.mode === 'strike' ||
        state.mode === 'throw' ||
        state.mode === 'stagger' ||
        state.mode === 'down'
      );
    },

    canThrow() {
      if (state.mode === 'throw' || state.mode === 'stagger' || state.mode === 'down') return false;
      if (canRingBell && canRingBell()) return false;
      return Boolean(findBestTarget(F.THROW.range, { preferStaggered: true, requireThrowable: true }));
    },

    getContextualPrompt() {
      if (!api.canThrow()) return null;
      const act = input?.label?.('action') || 'E';
      return `${act} — Throw`;
    },

    getTutorialSignals() {
      let enemyTelegraphing = false;
      gatherAllAliveTargets(aliveList);
      for (let i = 0; i < aliveList.length; i++) {
        if ((aliveList[i].telegraphHeat || 0) >= 0.15) {
          enemyTelegraphing = true;
          break;
        }
      }
      tutorialSignals.blockedStrikeCount = state.counters.blockedStrikes;
      tutorialSignals.deflectCount = state.counters.deflects;
      tutorialSignals.throwCount = state.counters.throws;
      tutorialSignals.strikeCount = state.counters.strikes;
      tutorialSignals.enemyTelegraphing = enemyTelegraphing;
      tutorialSignals.canThrow = api.canThrow();
      return tutorialSignals;
    },

    getDuelHeat() {
      return state.duelHeat;
    },

    get hp() {
      return Math.round(state.hp);
    },

    get posture() {
      return Math.round(state.posture);
    },

    get deflectWindow() {
      return state.deflectTimer;
    },

    get combo() {
      return state.mode === 'strike' ? state.chainStep + 1 : 0;
    },
  };

  // Register live function guard on parkour ONCE so parkour.step() NEVER steals KeyE for evade
  // whenever a throwable enemy is within 3.6m (even if callers later pass booleans!).
  parkour?.setActionGuards?.({ hasThrowTarget: () => api.canThrow() });

  syncHeroFields();
  return api;
}
