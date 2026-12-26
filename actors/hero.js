// Kavi — Hero character rig, GLB/LOD loader, AnimationMixer, contact shadow disc,
// Moebius 1.6px inverted-hull outline, cloth sash attachment, and render interpolation.
//
// Contract (ARCHITECTURE.md):
//   const hero = makeHero(scene, look, clothSystem);
//   await hero.ready;                      // resolves to real GLB or articulated fallback
//   hero.beginStep();                      // called at start of fixed simulation tick
//   hero.setClip(name, opts);              // smooth crossfade / scrubbed time / twos hold
//   hero.draw(dt, alpha, meta);            // interpolated render & mixer/cloth/shadow update
//   hero.getHandWorldPos('right', outVec); // exact wrist/hand bone world position
//   hero.snapToContact(pos, facingDir);    // instant 0-lag snap before hitstop freeze
//   hero.setMirrorMode(bool);              // swaps to hero-lite.js & hides outline/shadow
//   hero.setDamageTint(hpRatio);           // diegetic low-vitality tint feedback

import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

const TARGET_HEIGHT = 1.80;
const TWOS_RATE = 14;
const SHADOW_OFFSET_Y = 0.03;
const CLOSEUP_DIST = 2.8;

const UP = new THREE.Vector3(0, 1, 0);

// Flexible clip alias table covering bespoke, fights.json, parkour.json, and universal clips.
const CLIP_ALIASES = {
  idle: ['idle', 'rest', 'Idle', 'Idle_Loop'],
  walk: ['walk', 'Walk_Loop', 'walk_loop'],
  jog: ['jog', 'Jog_Fwd_Loop', 'run'],
  sprint: ['sprint', 'Sprint_Loop', 'run'],
  jump: ['jump', 'Jump_Start', 'leap', 'jump_air'],
  jump_air: ['jump_air', 'jump', 'fall_dive'],
  jump_land: ['jump_land', 'crouch', 'idle'],
  fall_dive: ['fall_dive', 'dive', 'jump_air'],
  wind_glide: ['wind_glide', 'glide', 'fall_dive'],
  hand: ['hand', 'vault_hand', 'kong', 'legs'],
  kong: ['kong', 'vault_kong', 'hand', 'legs'],
  legs: ['legs', 'vault_legs', 'hand', 'kong'],
  dive: ['dive', 'roll', 'fall_dive'],
  roll: ['roll', 'dive'],
  off: ['off', 'back', 'turn'],
  turn: ['turn', 'bound', 'off'],
  bound: ['bound', 'boundR', 'jump'],
  boundR: ['boundR', 'bound', 'jump'],
  front: ['front', 'bound', 'jump'],
  back: ['back', 'off', 'turn'],
  crossG: ['crossG', 'cross'],
  hookG: ['hookG', 'hook'],
  upperG: ['upperG', 'upper'],
  roundG: ['roundG', 'round'],
  sideG: ['sideG', 'side'],
  heel: ['heel', 'roundG', 'flying_kick'],
  scythe: ['scythe', 'flying_kick', 'heel'],
  flying_kick: ['flying_kick', 'kick', 'scythe', 'heel'],
  blockG: ['blockG', 'deflect_stance', 'block', 'combat_guard'],
  deflect_stance: ['deflect_stance', 'blockG', 'combat_guard'],
  guard: ['guard', 'combat_guard', 'idle'],
  combat_guard: ['combat_guard', 'guard', 'idle'],
  swing: ['swing', 'crossG'],
  swung: ['swung', 'hit'],
  bell_palm: ['bell_palm', 'crossG', 'idle'],
  kneel_dawn: ['kneel_dawn', 'crouch', 'idle'],
  getup: ['getup', 'idle'],
  hit: ['hit', 'hit_chest', 'stagger'],
  whip: ['whip', 'hit_head', 'hit'],
  lifted: ['lifted', 'hit_knockback', 'hit'],
  stagger: ['stagger', 'hit', 'idle'],
  slide: ['slide', 'dive', 'sprint'],
  ledge_climb: ['ledge_climb', 'kong', 'hand'],
  crouch: ['crouch', 'jump_land', 'idle'],
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function ease(rate, dt) {
  return 1 - Math.exp(-rate * dt);
}

// Decode a gzipped or raw base64 payload into an ArrayBuffer (browser + Node safe).
async function unpackPayload(b64) {
  if (b64 instanceof ArrayBuffer) return b64;
  if (ArrayBuffer.isView(b64)) {
    return b64.buffer.slice(b64.byteOffset, b64.byteOffset + b64.byteLength);
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (!isGzip) return bytes.buffer;

  if (typeof DecompressionStream === 'function') {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }
  // Node fallback when running headless tests without browser DecompressionStream.
  const zlib = await import('node:zlib');
  const out = zlib.gunzipSync(bytes);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
}

function isGlbBuffer(buf) {
  if (!buf || buf.byteLength < 12) return false;
  const view = new DataView(buf);
  return view.getUint32(0, true) === 0x46546c67; // "glTF"
}

function sharedUniformsFrom(look) {
  const u = look?.uniforms || look?.U || {};
  return {
    uSunDir: u.uSunDir || { value: new THREE.Vector3(-0.45, 0.45, -0.77).normalize() },
    uEye: u.uEye || { value: new THREE.Vector3(0, 2, 5) },
    uWeather: u.uWeather || { value: 0 },
    uSnap: u.uSnap || { value: 0 },
    uTime: u.uTime || { value: 0 },
  };
}

// Built-in AMBAR gouache + line-to-eye hero shader (used if look.createActorMaterial is absent).
function makeFallbackActorMaterial(kind, look, map = null, sharedState = null) {
  const su = sharedUniformsFrom(look);
  const dmgU = sharedState?.uDamageTint || { value: 0 };
  const flashU = sharedState?.uHitFlash || { value: 0 };

  if (kind === 'ink') {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uEye: su.uEye,
      },
      vertexShader: `
        #include <common>
        #include <morphtarget_pars_vertex>
        #include <skinning_pars_vertex>
        uniform vec3 uEye;
        void main() {
          #include <skinbase_vertex>
          #include <beginnormal_vertex>
          #include <skinnormal_vertex>
          #include <begin_vertex>
          #include <morphtarget_vertex>
          #include <skinning_vertex>
          vec3 worldN = normalize(mat3(modelMatrix) * objectNormal);
          vec4 worldP = modelMatrix * vec4(transformed, 1.0);
          float camDist = length(worldP.xyz - uEye);
          // ~1.6px Moebius ink contour at gameplay distance, capped so close-ups never bloat.
          float extrude = clamp(camDist * 0.0016, 0.0028, 0.026);
          worldP.xyz += worldN * extrude;
          gl_Position = projectionMatrix * viewMatrix * worldP;
        }
      `,
      fragmentShader: `
        void main() {
          // Moebius deep indigo-charcoal ink #182032 (linear).
          gl_FragColor = vec4(0.0091, 0.0144, 0.0319, 1.0);
        }
      `,
    });
  }

  const isFace = kind === 'face';
  return new THREE.ShaderMaterial({
    vertexColors: !isFace,
    uniforms: {
      uSunDir: su.uSunDir,
      uEye: su.uEye,
      uWeather: su.uWeather,
      uDamageTint: dmgU,
      uHitFlash: flashU,
      uMap: { value: map },
      uUseMap: { value: map ? 1 : 0 },
    },
    vertexShader: `
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying vec4 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_COLOR
          vColor = vec4(color, 1.0);
        #else
          vColor = vec4(0.956, 0.888, 0.753, 1.0);
        #endif
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        vNormalW = normalize(mat3(modelMatrix) * objectNormal);
        vec4 wp = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uEye;
      uniform float uWeather;
      uniform float uDamageTint;
      uniform float uHitFlash;
      uniform sampler2D uMap;
      uniform float uUseMap;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying vec4 vColor;
      void main() {
        vec3 base = uUseMap > 0.5 ? texture2D(uMap, vUv).rgb : vColor.rgb;
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(uEye - vWorldPos);
        vec3 sideFill = normalize(cross(vec3(0.0, 1.0, 0.0), V) + vec3(0.001, 0.0, 0.0));
        vec3 sun = normalize(uSunDir);
        float sunLit = dot(N, sun) * 0.70 + dot(N, sideFill) * 0.30;
        float band1 = smoothstep(-0.18, 0.04, sunLit);
        float band2 = smoothstep(0.42, 0.58, sunLit);
        vec3 coolShadow = base * vec3(0.44, 0.50, 0.72);
        vec3 warmLit = base * mix(vec3(1.02, 1.02, 1.06), vec3(1.14, 1.05, 0.90), uWeather);
        vec3 col = mix(coolShadow, base, band1);
        col = mix(col, warmLit, band2 * 0.65);

        // Warm Kavi hero Fresnel rim #FFE9B8 (linear).
        float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.6);
        float rimBand = smoothstep(0.32, 0.68, fresnel);
        col = mix(col, vec3(1.0, 0.8148, 0.4793), rimBand * 0.55);

        // Subtle warm-ember vitality tint & brief contact flash.
        col = mix(col, vec3(0.807, 0.0685, 0.0203), uDamageTint * 0.24 * rimBand);
        col = mix(col, vec3(1.0, 0.913, 0.638), uHitFlash * 0.7);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

// Soft elliptical indigo contact shadow disc pinned 0.03m above floor.
function makeContactShadow() {
  const geom = new THREE.PlaneGeometry(1.16, 0.94);
  geom.rotateX(-Math.PI * 0.5);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uOpacity: { value: 0.48 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float r2 = dot(vUv, vUv);
        if (r2 >= 1.0) discard;
        float alpha = (1.0 - smoothstep(0.18, 1.0, r2)) * uOpacity;
        // Cool indigo contact shadow #141B2E (linear).
        gl_FragColor = vec4(0.007, 0.011, 0.028, alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  return { mesh, mat };
}

// Build a clean 7.4-head athletic articulated fallback rig (1.80m tall, +X forward, +Y up, +Z right).
function buildFallbackRig(look, sharedState) {
  const rigRoot = new THREE.Group();
  rigRoot.name = 'kavi_fallback_rig';
  const bones = Object.create(null);
  const meshes = [];

  function makeLimbMat(hex) {
    const c = new THREE.Color(hex);
    if (look?.createActorMaterial) {
      try {
        const custom = look.createActorMaterial({
          kind: 'body',
          tint: [c.r, c.g, c.b],
          rimColor: null,
          isWarden: false,
          vertexColors: false,
        });
        if (custom && custom.isMaterial) return custom;
      } catch {
        // Fall through to clean built-in stylized material.
      }
    }
    const mat = new THREE.MeshStandardMaterial({
      color: c,
      roughness: 0.72,
      metalness: 0.08,
    });
    mat.userData.baseColor = c.clone();
    return mat;
  }

  const matIvory = makeLimbMat('#FAF2E1');
  const matSaffron = makeLimbMat('#F28C28');
  const matIndigo = makeLimbMat('#1C243B');
  const matBronze = makeLimbMat('#5C3D28');
  const matSkin = makeLimbMat('#B87B56');
  const matHair = makeLimbMat('#181B26');
  const tintMaterials = [matIvory, matSaffron, matIndigo, matBronze, matSkin];

  function addBone(name, parent, x, y, z) {
    const b = new THREE.Group();
    b.name = name;
    b.position.set(x, y, z);
    b.userData.restPos = new THREE.Vector3(x, y, z);
    b.userData.restQuat = new THREE.Quaternion();
    parent.add(b);
    bones[name] = b;
    return b;
  }

  function addPart(parent, geom, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geom, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.renderOrder = 12;
    parent.add(m);
    meshes.push(m);
    return m;
  }

  // Exact 1.80m 7.4-head proportions matching build_body.py (+X forward, +Y up, +Z right).
  const root = addBone('Root', rigRoot, 0, 0, 0);
  const hip = addBone('Hip', root, 0, 0.96, 0);
  const spine1 = addBone('Spine1', hip, 0, 0.14, 0);
  const spine2 = addBone('Spine2', spine1, 0, 0.24, 0);
  const neck = addBone('Neck', spine2, 0.01, 0.16, 0);
  const head = addBone('Head', neck, 0.01, 0.08, 0);

  // Pelvis & dhoti waist
  addPart(hip, new THREE.CylinderGeometry(0.155, 0.175, 0.20, 10), matIndigo, 0, 0.02, 0);
  addPart(hip, new THREE.CylinderGeometry(0.162, 0.162, 0.06, 10), matSaffron, 0, 0.09, 0);
  // Athletic V-taper torso: warm ivory wrap + saffron shoulder drape + bronze trim
  addPart(spine1, new THREE.CylinderGeometry(0.185, 0.145, 0.28, 12), matIvory, 0.01, 0.12, 0);
  addPart(spine2, new THREE.CylinderGeometry(0.215, 0.175, 0.22, 12), matIvory, 0.01, 0.06, 0);
  addPart(spine2, new THREE.BoxGeometry(0.20, 0.22, 0.18), matSaffron, 0.02, 0.04, 0.07, 0, 0, 0.18);
  addPart(spine2, new THREE.TorusGeometry(0.16, 0.014, 6, 14), matBronze, 0.01, 0.14, 0, Math.PI * 0.5, 0, 0);
  // Neck, noble head, tied-back dark hair
  addPart(neck, new THREE.CylinderGeometry(0.058, 0.068, 0.10, 10), matSkin, 0, 0.04, 0);
  addPart(head, new THREE.SphereGeometry(0.115, 14, 12), matSkin, 0.01, 0.10, 0);
  addPart(head, new THREE.SphereGeometry(0.118, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), matHair, -0.005, 0.115, 0);
  addPart(head, new THREE.CapsuleGeometry(0.032, 0.10, 4, 8), matHair, -0.12, 0.07, 0, 0, 0, 0.55);

  // Arms & legs (L is -Z, R is +Z in glTF right-handed +X-forward frame)
  for (const [prefix, sideZ] of [['L', -1], ['R', 1]]) {
    const clav = addBone(`${prefix}_Clavicle`, spine2, 0, 0.12, sideZ * 0.08);
    const upper = addBone(`${prefix}_Upperarm`, clav, 0, -0.02, sideZ * 0.15);
    const forearm = addBone(`${prefix}_Forearm`, upper, 0, -0.29, 0);
    const hand = addBone(`${prefix}_Hand`, forearm, 0, -0.26, 0);

    addPart(upper, new THREE.CapsuleGeometry(0.052, 0.20, 6, 10), matSkin, 0, -0.14, 0);
    addPart(forearm, new THREE.CapsuleGeometry(0.042, 0.19, 6, 10), matSkin, 0, -0.13, 0);
    // Bronze forearm bracer rings
    addPart(forearm, new THREE.CylinderGeometry(0.049, 0.046, 0.08, 10), matBronze, 0, -0.16, 0);
    addPart(hand, new THREE.SphereGeometry(0.044, 8, 8), matSkin, 0.01, -0.04, 0);

    const thigh = addBone(`${prefix}_Thigh`, hip, 0, -0.04, sideZ * 0.10);
    const calf = addBone(`${prefix}_Calf`, thigh, 0, -0.44, 0);
    const foot = addBone(`${prefix}_Foot`, calf, 0, -0.43, 0);

    addPart(thigh, new THREE.CapsuleGeometry(0.082, 0.32, 6, 10), matIndigo, 0, -0.22, 0);
    addPart(calf, new THREE.CapsuleGeometry(0.058, 0.32, 6, 10), matIndigo, 0, -0.21, 0);
    addPart(calf, new THREE.CylinderGeometry(0.054, 0.050, 0.10, 10), matIvory, 0, -0.36, 0);
    addPart(foot, new THREE.BoxGeometry(0.22, 0.06, 0.095), matBronze, 0.05, -0.02, 0);
  }

  // Subtle procedural fallback animation so fallback rig moves naturally in unit/dev tests.
  function poseFallback(clipName, t) {
    for (const k in bones) {
      const b = bones[k];
      b.position.copy(b.userData.restPos);
      b.rotation.set(0, 0, 0);
    }
    const s = Math.sin(t * 9.5);
    const c = Math.cos(t * 9.5);
    if (clipName === 'sprint' || clipName === 'jog' || clipName === 'walk') {
      const amp = clipName === 'sprint' ? 0.85 : clipName === 'jog' ? 0.58 : 0.34;
      bones.Hip.position.y += Math.abs(c) * 0.04 * amp;
      bones.Spine1.rotation.z = -0.18 * amp;
      bones.L_Thigh.rotation.z = s * amp;
      bones.R_Thigh.rotation.z = -s * amp;
      bones.L_Calf.rotation.z = -Math.max(0, -s) * amp * 1.1;
      bones.R_Calf.rotation.z = -Math.max(0, s) * amp * 1.1;
      bones.L_Upperarm.rotation.z = -s * amp * 0.9;
      bones.R_Upperarm.rotation.z = s * amp * 0.9;
      bones.L_Forearm.rotation.z = 0.7 * amp;
      bones.R_Forearm.rotation.z = 0.7 * amp;
    } else if (clipName === 'wind_glide') {
      bones.Spine1.rotation.z = -0.92;
      bones.Head.rotation.z = 0.65;
      bones.L_Upperarm.rotation.x = 0.65;
      bones.R_Upperarm.rotation.x = -0.65;
      bones.L_Thigh.rotation.z = -0.35;
      bones.R_Thigh.rotation.z = -0.22;
    } else if (clipName === 'fall_dive' || clipName === 'dive') {
      bones.Spine1.rotation.z = -0.78;
      bones.L_Upperarm.rotation.z = 0.85;
      bones.R_Upperarm.rotation.z = 0.85;
      bones.L_Thigh.rotation.z = 0.35;
      bones.R_Thigh.rotation.z = 0.2;
    } else if (clipName === 'hand' || clipName === 'kong' || clipName === 'legs') {
      bones.Spine1.rotation.z = -0.65;
      bones.R_Upperarm.rotation.z = 1.15;
      bones.R_Forearm.rotation.z = 0.25;
      if (clipName === 'kong') {
        bones.L_Upperarm.rotation.z = 1.15;
        bones.L_Forearm.rotation.z = 0.25;
      }
      bones.L_Thigh.rotation.z = 0.9;
      bones.R_Thigh.rotation.z = 0.75;
    } else if (clipName === 'bell_palm') {
      bones.Hip.position.y -= 0.12;
      bones.Spine1.rotation.z = -0.28;
      bones.R_Upperarm.rotation.z = 1.48;
      bones.R_Forearm.rotation.z = 0.12;
      bones.L_Upperarm.rotation.z = -0.5;
    } else if (clipName === 'kneel_dawn') {
      bones.Hip.position.y -= 0.36;
      bones.L_Thigh.rotation.z = 1.25;
      bones.L_Calf.rotation.z = -1.25;
      bones.R_Thigh.rotation.z = -0.25;
      bones.R_Calf.rotation.z = -1.4;
      bones.Head.rotation.z = 0.25;
    } else if (clipName === 'crossG' || clipName === 'hookG' || clipName === 'upperG' || clipName === 'swing') {
      bones.Spine2.rotation.y = 0.45;
      bones.R_Upperarm.rotation.z = 1.42;
      bones.R_Forearm.rotation.z = 0.22;
      bones.L_Upperarm.rotation.z = 0.55;
      bones.L_Forearm.rotation.z = 1.1;
    } else if (clipName === 'blockG' || clipName === 'deflect_stance' || clipName === 'guard' || clipName === 'combat_guard') {
      bones.Hip.position.y -= 0.08;
      bones.L_Upperarm.rotation.z = 0.95;
      bones.L_Forearm.rotation.z = 1.25;
      bones.R_Upperarm.rotation.z = 0.65;
      bones.R_Forearm.rotation.z = 1.15;
    } else if (clipName === 'flying_kick' || clipName === 'roundG' || clipName === 'sideG' || clipName === 'heel' || clipName === 'scythe') {
      bones.Spine1.rotation.z = 0.25;
      bones.R_Thigh.rotation.z = 1.35;
      bones.R_Calf.rotation.z = -0.15;
      bones.L_Thigh.rotation.z = -0.45;
    } else {
      // Calm breathing idle
      const breath = Math.sin(t * 2.1) * 0.015;
      bones.Spine2.rotation.z = breath;
      bones.L_Upperarm.rotation.x = 0.08;
      bones.R_Upperarm.rotation.x = -0.08;
    }
  }

  return { rigRoot, bones, meshes, tintMaterials, poseFallback };
}

export function makeHero(scene, look = null, clothSystem = null) {
  const group = new THREE.Group();
  group.name = 'hero_kavi';
  if (scene) scene.add(group);

  const shadow = makeContactShadow();
  if (scene) scene.add(shadow.mesh);

  const sharedShaderState = {
    uDamageTint: { value: 0 },
    uHitFlash: { value: 0 },
  };

  // Start immediately with the 7.4-head articulated fallback rig so unit tests and
  // early frame boots never block or fail while packed GLBs load.
  const fallback = buildFallbackRig(look, sharedShaderState);
  group.add(fallback.rigRoot);

  // Pre-allocated scratch math objects (zero per-frame allocations).
  const axisX = new THREE.Vector3(0, 0, -1);
  const axisY = new THREE.Vector3(0, 1, 0);
  const axisZ = new THREE.Vector3(1, 0, 0);
  const backDir = new THREE.Vector3(0, 0, 1);
  const flatFacing = new THREE.Vector3(0, 0, -1);
  const prevFacing = new THREE.Vector3(0, 0, -1);
  const basisMat = new THREE.Matrix4();
  const wantQuat = new THREE.Quaternion();
  const tmpVec = new THREE.Vector3();
  const tmpClothVel = new THREE.Vector3();

  const isTouch = globalThis.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const reducedMotion =
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;

  // Runtime model & animation state
  let usingRealGlb = false;
  let glbRoot = null;
  let bodyMesh = null;
  let faceMesh = null;
  let inkMesh = null;
  let highGeom = null;
  let liteGeom = null;
  let mixer = null;
  let activeCloth = clothSystem || null;
  let mirrorMode = false;
  let closeUpOverride = false;
  let mirrorForceLite = false;

  const actions = Object.create(null);
  const faces = [];
  const activeActorMaterials = [];
  let activeBones = fallback.bones;
  let currentClip = 'idle';
  let currentAction = null;
  let currentActionName = '';
  let clipUsesTwos = false;
  let clipScrubTime = null;
  let clipRate = 1;
  let twosAccum = 0;
  let animClock = 0;
  let fallbackTime = 0;
  let currentRoll = 0;
  let currentPitch = 0;

  const pos = new THREE.Vector3(0, 24.0, 82.0);
  const prevPos = pos.clone();
  const renderPos = pos.clone();
  const vel = new THREE.Vector3();
  const facing = new THREE.Vector3(0, 0, -1);

  const hero = {
    group,
    pos,
    prevPos,
    renderPos,
    vel,
    facing,
    shadowMesh: shadow.mesh,

    // Public state & telemetry fields read by movement, parkour, combat, story, window.ambar
    state: 'idle',
    grounded: false,
    inCombatBlow: false,
    hp: 100,
    maxHp: 100,
    posture: 0,
    maxPosture: 100,
    airborneSec: 0,
    groundY: 0,
    groundSurface: 'stone',
    visualOffsetY: 0,
    pitchTilt: 0,
    rollBank: 0,
    turnRate: 0,
    facingSnap: false,
    loaded: false,

    get clip() {
      return currentClip;
    },
    set clip(name) {
      if (typeof name === 'string') currentClip = name;
    },

    get bones() {
      return activeBones;
    },

    get yaw() {
      return Math.atan2(-facing.x, -facing.z);
    },
    set yaw(rad) {
      if (!Number.isFinite(rad)) return;
      facing.set(-Math.sin(rad), 0, -Math.cos(rad)).normalize();
      prevFacing.copy(facing);
    },

    setFacing(dir) {
      if (!dir) return;
      tmpVec.copy(dir);
      tmpVec.y = 0;
      if (tmpVec.lengthSq() > 1e-6) {
        facing.copy(tmpVec.normalize());
        prevFacing.copy(facing);
      }
    },

    get isRealMesh() {
      return usingRealGlb;
    },

    // Record start-of-tick position for render interpolation.
    beginStep() {
      prevPos.copy(pos);
    },

    // Attach or replace the cloth wind-sash system once constructed.
    attachCloth(nextCloth) {
      activeCloth = nextCloth || null;
      if (activeCloth) {
        activeCloth.attach?.(activeBones, group);
        if (typeof activeCloth.reset === 'function') activeCloth.reset();
        else if ('fresh' in activeCloth) activeCloth.fresh = 1;
      }
    },

    // Resolve and switch animation clip with smooth crossfade, optional scrub time, and twos hold.
    setClip(name, opts = {}) {
      const {
        fade = 0.10,
        rate = 1,
        loop = true,
        time = null,
        snap = false,
        twos = false,
      } = opts;

      currentClip = name;
      clipUsesTwos = Boolean(twos) && !reducedMotion;
      clipScrubTime = typeof time === 'number' && Number.isFinite(time) ? time : null;
      clipRate = Number.isFinite(rate) ? rate : 1;

      if (!usingRealGlb || !mixer) return;

      const resolved = resolveAction(name);
      if (!resolved) return;

      const { key, action } = resolved;
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;

      if (key !== currentActionName) {
        const blend = snap ? 0 : Math.max(0, fade);
        // Stop any older faded actions so rapid parkour transitions never retain stale weights.
        for (const k in actions) {
          const other = actions[k];
          if (other !== action && other !== currentAction && other.isRunning()) {
            other.stop();
          }
        }
        action.reset();
        action.enabled = true;
        action.setEffectiveWeight(1);
        if (blend > 0 && currentAction) {
          action.fadeIn(blend).play();
          currentAction.fadeOut(blend);
        } else {
          if (currentAction) currentAction.stop();
          action.play();
        }
        currentAction = action;
        currentActionName = key;
      }

      if (clipScrubTime !== null) {
        const dur = action.getClip()?.duration || 1;
        action.timeScale = 0;
        action.time = clamp(clipScrubTime, 0, Math.max(0, dur - 0.0005));
      } else {
        action.timeScale = clipRate;
      }

      if (snap) {
        mixer.update(0);
        group.updateMatrixWorld(true);
      }
    },

    // Instant position & optional facing snap on hit contact (eliminates 1-frame hitstop lag).
    snapToContact(targetPos, targetFacing = null) {
      if (targetPos) {
        pos.copy(targetPos);
        prevPos.copy(targetPos);
        renderPos.copy(targetPos);
      }
      if (targetFacing) {
        tmpVec.copy(targetFacing);
        tmpVec.y = 0;
        if (tmpVec.lengthSq() > 1e-6) {
          facing.copy(tmpVec.normalize());
          prevFacing.copy(facing);
        }
      }
      applyTransformImmediate();
    },

    // Clean teleport / respawn placement (resets interpolation and re-hangs cloth cleanly).
    place(x, y, z, yaw = null) {
      let px = x;
      let py = y;
      let pz = z;
      let nextYaw = yaw;
      if (Array.isArray(x) || ArrayBuffer.isView(x)) {
        px = x[0];
        py = x[1];
        pz = x[2];
        nextYaw = y;
      } else if (x && typeof x === 'object') {
        px = x.x;
        py = x.y;
        pz = x.z;
        nextYaw = y;
      }
      if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
        return;
      }
      pos.set(px, py, pz);
      prevPos.copy(pos);
      renderPos.copy(pos);
      vel.set(0, 0, 0);
      hero.visualOffsetY = 0;
      hero.pitchTilt = 0;
      hero.rollBank = 0;
      if (typeof nextYaw === 'number' && Number.isFinite(nextYaw)) {
        hero.yaw = nextYaw;
      }
      applyTransformImmediate();
      if (activeCloth) {
        if (typeof activeCloth.reset === 'function') activeCloth.reset();
        else if ('fresh' in activeCloth) activeCloth.fresh = 1;
      }
    },

    // Return exact world position of right/left hand bone (for 2-person throws & bell sparks).
    getHandWorldPos(side = 'right', outVec = null) {
      const out = outVec || new THREE.Vector3();
      const boneName = side === 'left' || side === 'L' ? 'L_Hand' : 'R_Hand';
      const bone = activeBones[boneName];
      group.updateMatrixWorld(true);
      if (bone) {
        bone.getWorldPosition(out);
      } else {
        out.copy(renderPos).addScaledVector(facing, 0.45);
        out.y += 1.25;
      }
      return out;
    },

    getBoneWorldPos(boneName, outVec = null) {
      const out = outVec || new THREE.Vector3();
      const bone = activeBones[boneName];
      group.updateMatrixWorld(true);
      if (bone) {
        bone.getWorldPosition(out);
      } else {
        out.copy(renderPos);
        out.y += 1.0;
      }
      return out;
    },

    // Swap hero-lite.js LOD and hide outline/contact shadow during planar mirror render pass.
    setMirrorMode(isMirror) {
      mirrorMode = Boolean(isMirror);
      if (bodyMesh && liteGeom) {
        if (mirrorMode) {
          bodyMesh.geometry = liteGeom;
        } else {
          updateActiveLodGeometry();
        }
      }
      if (inkMesh) {
        inkMesh.visible = !mirrorMode;
      }
      if (mirrorMode) {
        shadow.mesh.visible = false;
      }
    },

    // Allow close-up cinematics (e.g. title screen, bell strike) to force high-detail geometry.
    setCloseUp(enabled) {
      closeUpOverride = Boolean(enabled);
      if (!mirrorMode) updateActiveLodGeometry();
    },

    // Diegetic damage tint feedback (never flattens silhouette or breaks 160px pop).
    setDamageTint(hpRatio) {
      const clamped = clamp(Number(hpRatio), 0, 1);
      const intensity = clamped < 0.45 ? (0.45 - clamped) / 0.45 : 0;
      sharedShaderState.uDamageTint.value = intensity;
      for (let i = 0; i < activeActorMaterials.length; i++) {
        const u = activeActorMaterials[i].uniforms?.uDamageTint;
        if (u) u.value = intensity;
      }
      if (!usingRealGlb) {
        for (const m of fallback.tintMaterials) {
          if (m.uniforms?.uDamageTint) {
            m.uniforms.uDamageTint.value = intensity;
          } else if (m.userData.baseColor && m.emissive) {
            m.emissive.setRGB(intensity * 0.16, intensity * 0.02, 0.0);
          }
        }
      }
    },

    setHitFlash(amount) {
      const val = clamp(Number(amount) || 0, 0, 1);
      sharedShaderState.uHitFlash.value = val;
      for (let i = 0; i < activeActorMaterials.length; i++) {
        const u = activeActorMaterials[i].uniforms?.uHitFlash;
        if (u) u.value = val;
      }
    },

    getMeshes() {
      const list = [];
      group.traverse((o) => {
        if (o.isMesh) list.push(o);
      });
      list.push(shadow.mesh);
      return list;
    },

    // Interpolated render update (60/120Hz silky root, optional twos cadence on combat mixer).
    draw(dt, alpha = 1, meta = null) {
      const safeDt = Math.max(0, Math.min(0.05, Number(dt) || 0));
      const frozen = Boolean(meta?.frozen);
      const speedScale = meta && typeof meta.speed === 'number' ? meta.speed : 1;
      const simDt = frozen ? 0 : safeDt * speedScale;
      animClock += simDt;

      // Interpolate root position smoothly; snap immediately on large teleports.
      const jumpDistSq = prevPos.distanceToSquared(pos);
      if (jumpDistSq > 16) {
        renderPos.copy(pos);
        if (activeCloth) {
          if (typeof activeCloth.reset === 'function') activeCloth.reset();
          else if ('fresh' in activeCloth) activeCloth.fresh = 1;
        }
      } else {
        renderPos.lerpVectors(prevPos, pos, clamp(alpha, 0, 1));
      }

      // Decay brief contact flash cleanly across shared and look.js actor materials.
      if (sharedShaderState.uHitFlash.value > 0.001) {
        sharedShaderState.uHitFlash.value *= Math.exp(-18 * safeDt);
      } else {
        sharedShaderState.uHitFlash.value = 0;
      }
      const flashVal = sharedShaderState.uHitFlash.value;
      for (let i = 0; i < activeActorMaterials.length; i++) {
        const u = activeActorMaterials[i].uniforms?.uHitFlash;
        if (u) u.value = flashVal;
      }

      // Compute smooth orientation basis (+X forward, +Y up, +Z right) + agile lean/bank.
      flatFacing.copy(facing);
      flatFacing.y = 0;
      if (flatFacing.lengthSq() < 1e-6) flatFacing.set(0, 0, -1);
      flatFacing.normalize();

      currentPitch += (hero.pitchTilt - currentPitch) * ease(10, safeDt);
      currentRoll += (hero.rollBank - currentRoll) * ease(9, safeDt);

      axisX.copy(flatFacing);
      axisY.copy(UP);
      axisZ.crossVectors(axisX, axisY).normalize();

      if (Math.abs(currentPitch) > 0.001) {
        // Negative angle around right axis (+axisZ) pitches forward nose down cleanly.
        axisX.applyAxisAngle(axisZ, -currentPitch).normalize();
        axisY.crossVectors(axisZ, axisX).normalize();
      }
      if (Math.abs(currentRoll) > 0.001) {
        axisY.applyAxisAngle(axisX, currentRoll).normalize();
        axisZ.crossVectors(axisX, axisY).normalize();
      }

      basisMat.makeBasis(axisX, axisY, axisZ);
      wantQuat.setFromRotationMatrix(basisMat);

      if (hero.facingSnap) {
        group.quaternion.copy(wantQuat);
        hero.facingSnap = false;
      } else {
        const turnRate =
          hero.state === 'vault' || hero.state === 'wallflip' || hero.state === 'wallrun'
            ? 24
            : hero.grounded
              ? 18
              : 12;
        group.quaternion.slerp(wantQuat, ease(turnRate, safeDt));
      }

      group.position.set(renderPos.x, renderPos.y + hero.visualOffsetY, renderPos.z);

      // Update animation mixer: ALWAYS pass simDt even for scrubbed clips (action.timeScale=0
      // holds action.time pinned while simDt advances fadeIn/fadeOut weights to 1.0!).
      if (usingRealGlb && mixer) {
        if (clipScrubTime !== null) {
          if (currentAction) {
            const dur = currentAction.getClip()?.duration || 1;
            currentAction.timeScale = 0;
            currentAction.time = clamp(clipScrubTime, 0, Math.max(0, dur - 0.0005));
          }
          mixer.update(simDt > 0 ? simDt : 0);
        } else if (simDt > 0) {
          if (clipUsesTwos) {
            twosAccum += simDt;
            const stepSec = 1 / TWOS_RATE;
            if (twosAccum >= stepSec) {
              mixer.update(twosAccum);
              twosAccum = 0;
            }
          } else {
            twosAccum = 0;
            mixer.update(simDt);
          }
        }
        updateFaceMorphs(safeDt);
        if (!mirrorMode) updateActiveLodGeometry();
      } else {
        fallbackTime += clipScrubTime !== null ? 0 : simDt * clipRate;
        fallback.poseFallback(currentClip, clipScrubTime !== null ? clipScrubTime : fallbackTime);
      }

      group.updateMatrixWorld(true);

      // Keep grounded contact shadow pinned 0.03m above stone, scaling smoothly with altitude.
      updateContactShadow();

      // Drive cloth wind-sash from live bone world matrices (exact render/cloth.js signature).
      if (activeCloth) {
        backDir.copy(axisX).negate();
        let clothVel = vel;
        if (hero.state === 'glide') {
          // Billow the saffron wind-sash dramatically through monsoon thermals & air currents.
          const gust = 1.48 + 0.18 * Math.sin(animClock * 5.2);
          tmpClothVel.set(
            vel.x * gust + axisZ.x * Math.sin(animClock * 3.7) * 3.2,
            vel.y * 0.75 - 3.0,
            vel.z * gust + axisZ.z * Math.sin(animClock * 3.7) * 3.2,
          );
          clothVel = tmpClothVel;
        }
        if (typeof activeCloth.update === 'function') {
          activeCloth.update(simDt, group.position, clothVel, backDir, hero.groundY, activeBones);
        } else if (typeof activeCloth.tick === 'function') {
          const relFloor = Math.max(-60, hero.groundY - group.position.y);
          activeCloth.tick(simDt, group.position, clothVel, backDir, relFloor, animClock);
        }
      }

      // Keep look's uHeroPos uniform synced when available.
      const uHeroPos = look?.uniforms?.uHeroPos || look?.U?.uHeroPos;
      if (uHeroPos?.value?.set) {
        uHeroPos.value.set(renderPos.x, renderPos.y + 1.0, renderPos.z);
      }

      prevFacing.copy(flatFacing);
    },

    ready: null,
  };

  function resolveAction(name) {
    if (actions[name]) return { key: name, action: actions[name] };
    const candidates = CLIP_ALIASES[name];
    if (candidates) {
      for (let i = 0; i < candidates.length; i++) {
        const k = candidates[i];
        if (actions[k]) return { key: k, action: actions[k] };
      }
    }
    if (actions.idle) return { key: 'idle', action: actions.idle };
    const firstKey = Object.keys(actions)[0];
    return firstKey ? { key: firstKey, action: actions[firstKey] } : null;
  }

  function applyTransformImmediate() {
    flatFacing.copy(facing);
    flatFacing.y = 0;
    if (flatFacing.lengthSq() < 1e-6) flatFacing.set(0, 0, -1);
    flatFacing.normalize();
    axisX.copy(flatFacing);
    axisY.copy(UP);
    axisZ.crossVectors(axisX, axisY).normalize();
    basisMat.makeBasis(axisX, axisY, axisZ);
    group.quaternion.setFromRotationMatrix(basisMat);
    group.position.set(renderPos.x, renderPos.y + hero.visualOffsetY, renderPos.z);
    group.updateMatrixWorld(true);
    updateContactShadow();
  }

  function updateContactShadow() {
    if (mirrorMode || hero.groundSurface === 'void' || hero.state === 'wallrun') {
      shadow.mesh.visible = false;
      return;
    }
    const heightAbove = Math.max(0, renderPos.y - hero.groundY);
    if (heightAbove > 10.0) {
      shadow.mesh.visible = false;
      return;
    }
    shadow.mesh.visible = true;
    shadow.mesh.position.set(renderPos.x, hero.groundY + SHADOW_OFFSET_Y, renderPos.z);
    const heightFrac = clamp(heightAbove / 6.0, 0, 1);
    const scale = 1.0 - 0.62 * heightFrac;
    shadow.mesh.scale.set(scale, 1, scale);
    shadow.mat.uniforms.uOpacity.value = 0.48 * Math.exp(-heightAbove * 0.42);
  }

  function updateActiveLodGeometry() {
    if (!bodyMesh || !highGeom || !liteGeom) return;
    if (mirrorMode || mirrorForceLite || isTouch) {
      bodyMesh.geometry = liteGeom;
      return;
    }
    if (closeUpOverride) {
      bodyMesh.geometry = highGeom;
      return;
    }
    const uEye = look?.uniforms?.uEye?.value || look?.U?.uEye?.value;
    if (uEye && uEye.distanceToSquared(renderPos) < CLOSEUP_DIST * CLOSEUP_DIST) {
      bodyMesh.geometry = highGeom;
    } else {
      bodyMesh.geometry = liteGeom;
    }
  }

  function updateFaceMorphs(dt) {
    if (faces.length === 0) return;
    const blinkCycle = animClock % 3.9;
    const wantBlink = blinkCycle < 0.12 ? 1 : 0;
    const wantEffort =
      hero.inCombatBlow || hero.state === 'vault' || hero.state === 'wallrun' || hero.state === 'evade'
        ? 0.72
        : 0;
    const wantSmile = hero.state === 'kneel' || hero.state === 'glide' ? 0.42 : 0;
    const wantAwe = hero.state === 'bell' ? 0.45 : 0;

    for (let fIdx = 0; fIdx < faces.length; fIdx++) {
      const mesh = faces[fIdx];
      const dict = mesh.morphTargetDictionary;
      const infl = mesh.morphTargetInfluences;
      if (!dict || !infl) continue;
      if (dict.blink !== undefined) infl[dict.blink] = wantBlink;
      if (dict.effort !== undefined) {
        infl[dict.effort] += (wantEffort - infl[dict.effort]) * ease(12, dt);
      }
      if (dict.smile !== undefined) {
        infl[dict.smile] += (wantSmile - infl[dict.smile]) * ease(8, dt);
      }
      if (dict.awe !== undefined) {
        infl[dict.awe] += (wantAwe - infl[dict.awe]) * ease(8, dt);
      }
    }
  }

  function buildMaterial(kind, map) {
    let mat = null;
    if (look?.createActorMaterial) {
      try {
        mat = look.createActorMaterial({
          kind,
          map,
          isWarden: false,
          skinSmooth: kind === 'face',
          vertexColors: kind === 'body',
          rimStrength: kind === 'face' ? 0.55 : 0.72,
        });
      } catch {
        mat = null;
      }
    }
    if (!mat || !mat.isMaterial) {
      mat = makeFallbackActorMaterial(kind, look, map, sharedShaderState);
    }
    if (kind !== 'ink') {
      activeActorMaterials.push(mat);
    }
    return mat;
  }

  async function loadFaceTexture() {
    if (typeof Image === 'undefined') return null;
    try {
      const url = new URL('./hero-face.webp', import.meta.url).href;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = url;
      await img.decode();
      const tex = new THREE.Texture(img);
      tex.flipY = false;
      tex.anisotropy = 8;
      // render/look.js applies explicit sRGB->linear pow(2.2) in shader; avoid double-decoding.
      tex.colorSpace = THREE.NoColorSpace;
      tex.needsUpdate = true;
      return tex;
    } catch {
      return null;
    }
  }

  async function loadRealAssets() {
    let heroDataMod = null;
    try {
      heroDataMod = await import('./hero-data.js');
    } catch {
      // hero-data.js not packed yet — stay cleanly on the 7.4-head articulated fallback rig.
      hero.loaded = true;
      return { loaded: false, fallback: true };
    }

    const rawHero =
      heroDataMod.HERO ?? heroDataMod.HERO_DATA ?? heroDataMod.DATA ?? heroDataMod.default;
    if (!rawHero) {
      hero.loaded = true;
      return { loaded: false, fallback: true };
    }

    let liteDataMod = null;
    try {
      liteDataMod = await import('./hero-lite.js');
    } catch {
      liteDataMod = null;
    }

    try {
      const [glbBuf, faceTex] = await Promise.all([unpackPayload(rawHero), loadFaceTexture()]);
      const loader = new GLTFLoader();
      const gltf = await loader.parseAsync(glbBuf, '');

      glbRoot = gltf.scene;
      // Measure rest standing height and calibrate cleanly to exact 1.80m capsule height.
      glbRoot.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(glbRoot);
      const rawHeight = box.max.y - box.min.y;
      const scale =
        Number.isFinite(rawHeight) && rawHeight > 0.5 && rawHeight < 1.55
          ? TARGET_HEIGHT / rawHeight
          : 1.0;
      glbRoot.scale.setScalar(scale);

      const newBones = Object.create(null);
      const skinnedMeshes = [];
      glbRoot.traverse((obj) => {
        if (obj.isSkinnedMesh) skinnedMeshes.push(obj);
        if (obj.isBone) {
          newBones[obj.name] = obj;
          obj.userData.restQuat = obj.quaternion.clone();
        }
      });

      // Unpack optional seam-preserving hero-lite.js LOD index buffer or GLB.
      let unpackedLite = null;
      const rawLite =
        liteDataMod &&
        (liteDataMod.LITE ?? liteDataMod.HERO_LITE ?? liteDataMod.DATA ?? liteDataMod.default);
      if (rawLite) {
        try {
          unpackedLite = await unpackPayload(rawLite);
        } catch {
          unpackedLite = null;
        }
      }

      const bodyMat = buildMaterial('body', null);
      const faceMat = buildMaterial('face', faceTex);
      const inkMat = buildMaterial('ink', null);
      // Push inverted-hull backfaces cleanly behind foreground strands to prevent dark-hair z-fighting.
      inkMat.polygonOffset = true;
      inkMat.polygonOffsetFactor = 2.5;
      inkMat.polygonOffsetUnits = 2.5;

      for (const skinned of skinnedMeshes) {
        const isFace =
          skinned.name === 'face' ||
          (!skinned.geometry.attributes.color && Boolean(skinned.morphTargetDictionary));
        const isHairOnly = /hair/i.test(skinned.name || '') || Boolean(skinned.userData?.noOutline);
        skinned.material = isFace ? faceMat : bodyMat;
        skinned.frustumCulled = false;
        skinned.castShadow = !isFace;
        skinned.renderOrder = 12;

        if (isFace) {
          faceMesh = skinned;
          faces.push(skinned);
          continue;
        }

        bodyMesh = skinned;
        highGeom = skinned.geometry;
        liteGeom = highGeom;

        if (unpackedLite) {
          if (isGlbBuffer(unpackedLite)) {
            const liteGltf = await loader.parseAsync(unpackedLite, '');
            liteGltf.scene.traverse((o) => {
              if (o.isSkinnedMesh && o.geometry.attributes.color) {
                liteGeom = o.geometry;
              }
            });
          } else {
            const idxArr = new Uint32Array(unpackedLite);
            const gLite = new THREE.BufferGeometry();
            for (const attrKey in highGeom.attributes) {
              gLite.setAttribute(attrKey, highGeom.attributes[attrKey]);
            }
            gLite.setIndex(new THREE.BufferAttribute(idxArr, 1));
            gLite.computeBoundingSphere();
            liteGeom = gLite;
          }
        }

        // 1.6px Moebius inverted-hull ink outline bound directly to hero-lite geometry & skeleton.
        if (!isHairOnly) {
          inkMesh = new THREE.SkinnedMesh(liteGeom, inkMat);
          inkMesh.name = 'hero_ink_outline';
          inkMesh.bind(skinned.skeleton, skinned.bindMatrix);
          inkMesh.frustumCulled = false;
          inkMesh.castShadow = false;
          inkMesh.receiveShadow = false;
          inkMesh.renderOrder = 11;
          skinned.parent.add(inkMesh);
        }
      }

      mixer = new THREE.AnimationMixer(glbRoot);
      for (const clip of gltf.animations) {
        actions[clip.name] = mixer.clipAction(clip);
      }

      // Swap fallback rig out cleanly and attach real GLB + bones + cloth.
      group.remove(fallback.rigRoot);
      group.add(glbRoot);
      activeBones = newBones;
      usingRealGlb = true;
      hero.loaded = true;

      updateActiveLodGeometry();
      hero.setClip(currentClip, { snap: true, rate: clipRate, time: clipScrubTime });

      if (activeCloth) {
        activeCloth.attach?.(activeBones, group);
        if (typeof activeCloth.reset === 'function') activeCloth.reset();
        else if ('fresh' in activeCloth) activeCloth.fresh = 1;
      }

      applyTransformImmediate();
      return {
        loaded: true,
        fallback: false,
        clips: Object.keys(actions),
        bones: Object.keys(activeBones),
      };
    } catch {
      hero.loaded = true;
      return { loaded: false, fallback: true };
    }
  }

  hero.ready = loadRealAssets();
  return hero;
}
