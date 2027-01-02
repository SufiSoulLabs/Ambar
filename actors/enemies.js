// AMBAR — Enemy Cast, Shared Fighter Rig Loader & Fairness Encounter Director.
// Implements DESIGN_BIBLE.md Section 5 (Ash-Runner, Bronze-Warden, Gale-Leaper),
// Sanctuary I-IV Wave 1 & Wave 2 schedules, max-active attack tokens (1 in S1,
// max 2 with >=0.55s stagger in S2-S4), BioShock off-screen wide-arc fairness,
// vitality-coupled posture recovery, and VISUAL_RULES.md zero-HP-bar readability
// (contact shadows, #E84A27 -> #FFF5D1 telegraph glints, golden posture-break ring).

import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------------------
// Shared Math & Combat Helpers (reused by warden.js and combat.js)
// ---------------------------------------------------------------------------

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function ease(rate, dt) {
  return 1 - Math.exp(-rate * dt);
}

export function damp(current, target, rate, dt) {
  return target + (current - target) * Math.exp(-rate * dt);
}

// Vitality-coupled posture recovery (DESIGN_BIBLE.md Section 4.2):
// >75% HP: 16/s, 50-75%: 10/s, 25-50%: 5/s, <25%: 1.6/s (after 2.2s delay).
export function computePostureRecoveryRate(hp, maxHp) {
  const ratio = maxHp > 0 ? hp / maxHp : 0;
  if (ratio > 0.75) return 16.0;
  if (ratio >= 0.5) return 10.0;
  if (ratio >= 0.25) return 5.0;
  return 1.6;
}

// ---------------------------------------------------------------------------
// Enemy Archetype Specifications (DESIGN_BIBLE.md Section 5 + VISUAL_RULES.md)
// ---------------------------------------------------------------------------

export const ENEMY_SPECS = {
  ash_runner: {
    kind: 'ash_runner',
    name: 'Ash-Runner',
    scale: 0.97,
    maxHp: 75,
    maxPosture: 70,
    moveSpeed: 8.2,
    telegraphSec: 0.95,
    followupTelegraphSec: 0.42,
    lockSec: 0.28,
    attackReach: 2.35,
    lungeSpeed: 13.5,
    strikeDur: 0.28,
    hitAt: 0.125,
    restMin: 1.35,
    restMax: 1.95,
    hasIronGuard: false,
    canPerch: false,
    palette: {
      body: 0x6b5e58,
      accent: 0xc84b31,
      dark: 0x2a262c,
      skin: 0x9b6b4c,
      rim: 0xe8b89a,
    },
    attacks: {
      palm_lunge: {
        name: 'palm_lunge',
        damage: 20,
        heavy: false,
        hits: 1,
        clip: 'crossG',
        telegraphSec: 0.95,
        deflectPosture: 65,
      },
      cross_hook: {
        name: 'cross_hook',
        damage: 18,
        secondDamage: 22,
        heavy: false,
        hits: 2,
        clip: 'crossG',
        secondClip: 'hookG',
        telegraphSec: 0.95,
        followupSec: 0.42,
        deflectPosture: 60,
      },
    },
  },

  bronze_warden: {
    kind: 'bronze_warden',
    name: 'Bronze-Warden',
    scale: 1.07,
    maxHp: 130,
    maxPosture: 110,
    moveSpeed: 6.2,
    telegraphSec: 1.05,
    followupTelegraphSec: 0.55,
    lockSec: 0.28,
    attackReach: 2.65,
    lungeSpeed: 10.5,
    strikeDur: 0.34,
    hitAt: 0.14,
    restMin: 1.65,
    restMax: 2.25,
    hasIronGuard: true,
    guardCooldownSec: 3.8,
    canPerch: false,
    palette: {
      body: 0x4a5a58,
      accent: 0xc6974a,
      dark: 0x263038,
      skin: 0x8e6146,
      rim: 0xb2cfcb,
    },
    attacks: {
      overhead_slam: {
        name: 'overhead_slam',
        damage: 32,
        heavy: true,
        hits: 1,
        clip: 'upperG',
        telegraphSec: 1.05,
        deflectPosture: 75,
      },
      wide_sweep: {
        name: 'wide_sweep',
        damage: 26,
        heavy: true,
        hits: 1,
        clip: 'roundG',
        telegraphSec: 1.02,
        deflectPosture: 68,
      },
    },
  },

  gale_leaper: {
    kind: 'gale_leaper',
    name: 'Gale-Leaper',
    scale: 0.95,
    maxHp: 85,
    maxPosture: 75,
    moveSpeed: 9.2,
    telegraphSec: 0.9,
    followupTelegraphSec: 0.4,
    lockSec: 0.28,
    attackReach: 2.2,
    lungeSpeed: 15.0,
    strikeDur: 0.28,
    hitAt: 0.125,
    diveRadius: 1.0,
    diveClearDist: 1.4,
    diveSpeed: 22.0,
    restMin: 1.25,
    restMax: 1.85,
    hasIronGuard: false,
    canPerch: true,
    palette: {
      body: 0x3b4a5e,
      accent: 0xdce5ee,
      dark: 0x1d2535,
      skin: 0x97694b,
      rim: 0x9bc0e6,
    },
    attacks: {
      aerial_dive: {
        name: 'aerial_dive',
        damage: 26,
        heavy: true,
        aerial: true,
        hits: 1,
        clip: 'dive',
        telegraphSec: 0.9,
        deflectPosture: 100, // Anti-air deflect instantly breaks full posture
      },
      gale_kick: {
        name: 'gale_kick',
        damage: 20,
        heavy: false,
        hits: 1,
        clip: 'sideG',
        telegraphSec: 0.88,
        deflectPosture: 60,
      },
    },
  },
};

// Exact Sanctuary I-IV encounter schedule (Sanctuary I = Area 2 Deflect Mastery Lesson; II-IV preserved).
export const SANCTUARY_ENCOUNTERS = {
  'sanctuary-1': {
    index: 0,
    center: [0, 4.0, -26],
    radius: 10.5,
    maxActive: 1,
    wave2Delay: 1.5,
    wave1: [
      {
        kind: 'bronze_warden',
        deflectOnly: true,
        telegraphSec: 1.28,
        maxHp: 115,
        restMin: 0.72,
        restMax: 1.02,
      },
    ],
    wave2: [
      { kind: 'ash_runner', deflectToOpen: true, telegraphSec: 1.08, restMin: 0.75, restMax: 1.10 },
      { kind: 'ash_runner', deflectToOpen: true, telegraphSec: 1.12, restMin: 0.80, restMax: 1.15 },
    ],
    perches: [],
  },
  'sanctuary-2': {
    index: 1,
    center: [0, 12.0, -120],
    radius: 11.5,
    maxActive: 2,
    wave2Delay: 1.5,
    wave1: ['bronze_warden', 'ash_runner', 'ash_runner'],
    wave2: ['bronze_warden', 'bronze_warden', 'ash_runner'],
    perches: [
      [-14, 16.5, -112],
      [14, 16.5, -112],
      [-14, 16.5, -128],
      [14, 16.5, -128],
    ],
  },
  'sanctuary-3': {
    index: 2,
    center: [0, 28.0, -252],
    radius: 12.5,
    maxActive: 2,
    wave2Delay: 1.5,
    wave1: ['gale_leaper', 'gale_leaper', 'ash_runner'],
    wave2: ['gale_leaper', 'gale_leaper', 'bronze_warden'],
    perches: [
      [-12, 32.5, -242],
      [12, 32.5, -242],
      [-12, 32.5, -262],
      [12, 32.5, -262],
    ],
  },
  'sanctuary-4': {
    index: 3,
    center: [0, 28.08, -312],
    radius: 13.0,
    maxActive: 2,
    wave2Delay: 1.5,
    wave1: ['bronze_warden', 'gale_leaper', 'ash_runner', 'ash_runner'],
    wave2: ['bronze_warden', 'gale_leaper', 'gale_leaper', 'ash_runner'],
    perches: [
      [-15, 32.5, -300],
      [15, 32.5, -300],
      [-15, 32.5, -324],
      [15, 32.5, -324],
    ],
  },
};

export const FAIRNESS = {
  attackStaggerSec: 0.55,
  orbitRadiusMin: 4.2,
  orbitRadiusMax: 6.5,
  staggerDurationSec: 2.6,
  postureDelaySec: 2.2,
  wallSlumpSec: 2.2,
  proneGetupSec: 1.1,
  sepRadius: 1.55,
  bioshockWideOffset: 1.35,
  engageRadius: 22.0,
};

// ---------------------------------------------------------------------------
// Shared GLB / Lite Rig Loader (auto-detects @hero's packed JS modules)
// ---------------------------------------------------------------------------

const rigCache = new Map();

function base64ToUint8(b64) {
  if (typeof atob === 'function') {
    const raw = atob(b64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

async function unpackGzipBase64(b64) {
  const compressed = base64ToUint8(b64);
  if (typeof DecompressionStream === 'function') {
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }
  const zlib = await import('node:zlib');
  const buf = zlib.gunzipSync(compressed);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function pickStringExport(mod, keys) {
  if (!mod) return null;
  for (let i = 0; i < keys.length; i++) {
    const val = mod[keys[i]];
    if (typeof val === 'string' && val.length > 32) return val;
  }
  for (const key of Object.keys(mod)) {
    const val = mod[key];
    if (typeof val === 'string' && val.length > 32) return val;
  }
  return null;
}

export function loadSharedFighterRig(dataRelPath = './warden-data.js', liteRelPath = './warden-lite.js') {
  const cacheKey = `${dataRelPath}|${liteRelPath}`;
  if (rigCache.has(cacheKey)) return rigCache.get(cacheKey);

  const promise = (async () => {
    try {
      const dataMod = await import(dataRelPath);
      const glbB64 = pickStringExport(dataMod, ['WARDEN', 'HERO', 'GLB', 'DATA', 'default']);
      if (!glbB64) return null;

      const { GLTFLoader } = await import('../vendor/GLTFLoader.js');
      const glbBuf = await unpackGzipBase64(glbB64);
      const gltf = await new GLTFLoader().parseAsync(glbBuf, '');

      const skins = [];
      const bonesByName = Object.create(null);
      gltf.scene.traverse((obj) => {
        if (obj.isSkinnedMesh) skins.push(obj);
        if (obj.isBone) {
          bonesByName[obj.name] = obj;
          obj.userData.rest = obj.quaternion.clone();
        }
      });

      // Measure raw standing height so 1.0x always matches exact 1.80m human scale.
      gltf.scene.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(gltf.scene);
      const rawHeight = bounds.max.y - bounds.min.y;
      const unitScale = rawHeight > 0.4 && rawHeight < 3.0 ? 1.8 / rawHeight : 1.525;

      let liteIndices = null;
      if (liteRelPath) {
        try {
          const liteMod = await import(liteRelPath);
          const liteB64 = pickStringExport(liteMod, ['LITE', 'WARDEN_LITE', 'HERO_LITE', 'INDEX', 'default']);
          if (liteB64) {
            const liteBuf = await unpackGzipBase64(liteB64);
            liteIndices = new Uint32Array(liteBuf);
          }
        } catch {
          // Optional lite LOD not yet built; full mesh will be used safely.
        }
      }

      return {
        root: gltf.scene,
        skins,
        liteIndices,
        clips: gltf.animations || [],
        unitScale,
        bonesByName,
      };
    } catch {
      // Packed GLB not present yet; proportional articulated fallback rig stays active.
      return null;
    }
  })();

  rigCache.set(cacheKey, promise);
  return promise;
}

export function loadOptionalTexture(relPath) {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  try {
    const url = new URL(relPath, import.meta.url).href;
    const loader = new THREE.TextureLoader();
    const tex = loader.load(
      url,
      (loaded) => {
        loaded.flipY = false;
        loaded.anisotropy = 8;
        // render/look.js converts sRGB face maps in GLSL and reads crack channels raw linear.
        loaded.colorSpace = THREE.NoColorSpace;
        loaded.needsUpdate = true;
      },
      undefined,
      () => {},
    );
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    return tex;
  } catch {
    return null;
  }
}

const archetypeFaceCache = Object.create(null);

// Procedural 256x256 gouache face/mask textures aligned to MakeHuman face UV layout
// (upper forehead/brows y=0.30..0.44, eyes y=0.45..0.54, nose/cheeks y=0.55..0.72, jaw/wrap y=0.72..0.95).
// Keeps Ash-Runner, Bronze-Warden, and Gale-Leaper visually distinct without reusing Storm-Warden's boss mask!
function getArchetypeFaceTexture(archetype) {
  if (archetypeFaceCache[archetype]) return archetypeFaceCache[archetype];
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (archetype === 'bronze_warden') {
      // Forged oxidized patina-bronze sentinel helm with hammered brass brow-ridge & dark visor slits.
      ctx.fillStyle = '#435552';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#334240';
      ctx.fillRect(0, 150, 256, 106);
      ctx.fillStyle = '#b98b44';
      ctx.fillRect(28, 72, 200, 18);
      ctx.fillRect(118, 76, 20, 86);
      // Dark eye slits
      ctx.fillStyle = '#141922';
      ctx.fillRect(46, 106, 56, 16);
      ctx.fillRect(154, 106, 56, 16);
      // Cheek plates & chin guard
      ctx.fillStyle = '#566b67';
      ctx.fillRect(36, 134, 68, 36);
      ctx.fillRect(152, 134, 68, 36);
      ctx.fillStyle = '#9e7538';
      ctx.fillRect(88, 192, 80, 14);
    } else if (archetype === 'gale_leaper') {
      // Deep indigo-slate wind-cowl mask with pale cloth brow-band & focused dark eye opening.
      ctx.fillStyle = '#2d3a4f';
      ctx.fillRect(0, 0, 256, 256);
      // Pale monsoon cloth headband
      ctx.fillStyle = '#cfdbe6';
      ctx.fillRect(0, 56, 256, 26);
      ctx.fillStyle = '#1b2434';
      ctx.fillRect(0, 82, 256, 8);
      // Warm skin eye opening framed by cowl
      ctx.fillStyle = '#97694b';
      ctx.fillRect(38, 94, 180, 40);
      // Focused dark brows & eyes
      ctx.fillStyle = '#181e2c';
      ctx.fillRect(50, 98, 52, 8);
      ctx.fillRect(154, 98, 52, 8);
      ctx.fillRect(58, 112, 36, 11);
      ctx.fillRect(162, 112, 36, 11);
      // Wrapped lower slate cloth with crisp fold lines
      ctx.fillStyle = '#384860';
      ctx.fillRect(0, 136, 256, 120);
      ctx.strokeStyle = '#1d2638';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 158);
      ctx.lineTo(256, 148);
      ctx.moveTo(0, 188);
      ctx.lineTo(256, 196);
      ctx.stroke();
    } else {
      // Ash-Runner: rich warm bronzed skin with charcoal brow paint & vermilion lower battle-scarf.
      ctx.fillStyle = '#9e6d4e';
      ctx.fillRect(0, 0, 256, 256);
      // Subtle cheek & nose plane shading
      ctx.fillStyle = '#8b5c40';
      ctx.fillRect(0, 0, 36, 256);
      ctx.fillRect(220, 0, 36, 256);
      ctx.fillStyle = '#b47f5d';
      ctx.fillRect(114, 96, 28, 58);
      // Focused dark brows & eyes
      ctx.fillStyle = '#1a1c26';
      ctx.fillRect(48, 86, 56, 10);
      ctx.fillRect(152, 86, 56, 10);
      ctx.fillRect(60, 108, 34, 12);
      ctx.fillRect(162, 108, 34, 12);
      // Vermilion-crimson martial lower scarf (#C84B31) wrapping nose/jaw
      ctx.fillStyle = '#ba452d';
      ctx.fillRect(0, 146, 256, 110);
      ctx.fillStyle = '#8f301e';
      ctx.fillRect(0, 146, 256, 10);
      ctx.fillRect(0, 194, 256, 14);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.anisotropy = 4;
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;
    archetypeFaceCache[archetype] = tex;
    return tex;
  } catch {
    return null;
  }
}

const archetypeColorCache = new Map();

// Remap warden-data.js linear COLOR_0 buckets cleanly per non-boss archetype (cached once/archetype!)
// so Storm-Warden's iconic charcoal + luminous verdigris trim remains 100% exclusive to the final boss.
const ARCHETYPE_VERTEX_PALETTES = {
  ash_runner: {
    coat: [0.115, 0.082, 0.068],   // Warm smoky ash-ochre coat (#5E4F47)
    lining: [0.16, 0.042, 0.025],  // Burnt umber mantle lining
    piping: [0.58, 0.068, 0.028],  // Bold vermilion-rust piping (#C84B31) — zero teal!
    bronze: [0.22, 0.095, 0.042],  // Worn sienna leather vambraces
  },
  bronze_warden: {
    coat: [0.056, 0.084, 0.074],   // Dull weathered patina-olive bronze armor (#43524D)
    lining: [0.032, 0.048, 0.044], // Dark oiled bronze-slate mantle
    piping: [0.54, 0.30, 0.062],   // Hammered antique brass trim (#C6974A) — zero teal!
    bronze: [0.60, 0.34, 0.072],   // Heavy brass bracers & belt
  },
  gale_leaper: {
    coat: [0.038, 0.062, 0.118],   // Deep storm-indigo tunic (#36455D)
    lining: [0.022, 0.036, 0.078], // Midnight slate lining
    piping: [0.68, 0.74, 0.83],    // Pale silver-white wind trim (#DCE5EE) — zero teal!
    bronze: [0.36, 0.44, 0.54],    // Brushed storm-silver clasps
  },
};

function getArchetypeColorAttribute(srcAttr, archetype) {
  const pal = ARCHETYPE_VERTEX_PALETTES[archetype];
  if (!pal || !srcAttr) return srcAttr;
  const key = `${archetype}:${srcAttr.count}:${srcAttr.itemSize}`;
  if (archetypeColorCache.has(key)) return archetypeColorCache.get(key);

  const srcArr = srcAttr.array;
  const Ctor = srcArr.constructor;
  const outArr = new Ctor(srcArr.length);
  const itemSize = srcAttr.itemSize;
  const maxVal = srcAttr.normalized
    ? (Ctor === Uint8Array ? 255 : Ctor === Uint16Array ? 65535 : 1)
    : 1;

  for (let i = 0; i < srcAttr.count; i++) {
    const o = i * itemSize;
    const r = srcArr[o] / maxVal;
    const g = srcArr[o + 1] / maxVal;
    const b = srcArr[o + 2] / maxVal;
    let nr = r;
    let ng = g;
    let nb = b;

    if (g > r * 1.32 && (g > 0.085 || b > 0.11)) {
      // Storm-Warden verdigris piping & bright teal trim -> archetype signature accent!
      const lum = clamp(g * 1.35 + 0.35, 0.65, 1.15);
      nr = pal.piping[0] * lum;
      ng = pal.piping[1] * lum;
      nb = pal.piping[2] * lum;
    } else if (g > r * 1.32 && g >= 0.022) {
      // Storm-Warden dark verdigris coat-tail / shoulder mantle lining!
      nr = pal.lining[0];
      ng = pal.lining[1];
      nb = pal.lining[2];
    } else if (r > b * 1.75 && r > 0.22) {
      // Bronze vambraces & belt trim
      nr = pal.bronze[0];
      ng = pal.bronze[1];
      nb = pal.bronze[2];
    } else if (r < 0.065 && g < 0.075 && b < 0.13) {
      // Main dark coat & trousers
      const shade = 0.78 + clamp((r + g + b) * 3.5, 0, 0.35);
      nr = pal.coat[0] * shade;
      ng = pal.coat[1] * shade;
      nb = pal.coat[2] * shade;
    }

    outArr[o] = maxVal === 1 ? nr : Math.round(clamp(nr, 0, 1) * maxVal);
    outArr[o + 1] = maxVal === 1 ? ng : Math.round(clamp(ng, 0, 1) * maxVal);
    outArr[o + 2] = maxVal === 1 ? nb : Math.round(clamp(nb, 0, 1) * maxVal);
    if (itemSize === 4) outArr[o + 3] = srcArr[o + 3];
  }

  const attr = new THREE.BufferAttribute(outArr, itemSize, srcAttr.normalized);
  archetypeColorCache.set(key, attr);
  return attr;
}

// ---------------------------------------------------------------------------
// Gouache Actor Material & Shared Visual Effects (VISUAL_RULES.md compliant)
// ---------------------------------------------------------------------------

const GOUACHE_ACTOR_VERT = `
#include <common>
#include <skinning_pars_vertex>
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec2 vUv;
varying vec3 vVCol;
void main() {
  vUv = uv;
  #if defined(USE_COLOR_ALPHA)
    vVCol = color.rgb;
  #elif defined(USE_COLOR)
    vVCol = color;
  #else
    vVCol = vec3(1.0);
  #endif
  #include <skinbase_vertex>
  #include <beginnormal_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vNormalW = normalize(mat3(modelMatrix) * objectNormal);
  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const GOUACHE_ACTOR_FRAG = `
uniform vec3 uBaseColor;
uniform vec3 uRimColor;
uniform vec3 uSunDir;
uniform vec3 uEye;
uniform float uWeather;
uniform float uTelegraph;
uniform float uLocked;
uniform float uHitFlash;
uniform float uBreak;
uniform float uFade;
uniform float uHasMap;
uniform float uHasBreakMap;
uniform float uUseVertexColor;
uniform sampler2D uMap;
uniform sampler2D uBreakMap;

varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec2 vUv;
varying vec3 vVCol;

void main() {
  if (uFade <= 0.01) discard;
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(uEye - vWorldPos);
  vec3 sun = normalize(uSunDir);

  // Hybrid world-sun + line-to-eye fill (VISUAL_RULES.md Rule 4: zero black silhouettes).
  vec3 sideFill = normalize(cross(vec3(0.0, 1.0, 0.0), V) + vec3(0.001, 0.35, 0.0));
  float lit = dot(N, sun) * 0.72 + dot(N, sideFill) * 0.28;

  // 3-band stepped gouache with cool cobalt-indigo shadow shift (B_lin > R_lin).
  float b1 = smoothstep(-0.18, -0.06, lit);
  float b2 = smoothstep(0.32, 0.44, lit);

  vec3 texCol = uHasMap > 0.5 ? pow(max(texture2D(uMap, vUv).rgb, vec3(0.0)), vec3(2.2)) : vec3(1.0);
  vec3 base = uBaseColor * mix(vec3(1.0), vVCol, uUseVertexColor) * texCol;

  vec3 coolShadow = base * vec3(0.34, 0.42, 0.62) + vec3(0.012, 0.020, 0.048);
  vec3 midTone = base * mix(vec3(0.76, 0.78, 0.86), vec3(0.94, 0.86, 0.76), uWeather);
  vec3 litTone = base * mix(vec3(1.04, 1.06, 1.12), vec3(1.22, 1.08, 0.88), uWeather);

  vec3 col = mix(coolShadow, midTone, b1);
  col = mix(col, litTone, b2);

  // Progressive Storm-Warden golden mask fracture channel (uBreak: 0.0 -> 0.5 -> 1.0).
  if (uHasBreakMap > 0.5 && uBreak > 0.01) {
    vec3 br = texture2D(uBreakMap, vUv).rgb;
    float crackMask = smoothstep(0.25, 0.55, br.r) * step(br.g, uBreak + 0.06);
    float scar = smoothstep(0.4, 0.7, br.b) * 0.35;
    vec3 crackGold = vec3(0.913, 0.515, 0.078) * 1.45;
    col = mix(col, crackGold, clamp(crackMask + scar * uBreak, 0.0, 1.0));
  }

  // Fresnel actor rim for 160px figure-ground separation.
  float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.6);
  col += uRimColor * fresnel * 0.55;

  // Telegraph rim pulse: reserved ember #E84A27 -> deflect lock #FFF5D1.
  if (uTelegraph > 0.01) {
    vec3 dangerCol = mix(vec3(0.807, 0.068, 0.020), vec3(1.0, 0.913, 0.638), uLocked);
    col = mix(col, dangerCol * 1.25, fresnel * uTelegraph * 0.75 + uLocked * 0.16);
  }

  // Brief impact hit-flash in warm ivory.
  if (uHitFlash > 0.01) {
    col = mix(col, vec3(0.96, 0.88, 0.72), uHitFlash * 0.55);
  }

  gl_FragColor = vec4(col, uFade);
}
`;

const _tmpLinearColor = new THREE.Color();

export function createActorSurfaceMaterial(look, opts = {}) {
  const {
    color = 0x6b5e58,
    tintOverride = null,
    rimColor = 0xe8b89a,
    map = null,
    breakMap = null,
    useVertexColor = false,
    isBoss = false,
    role = 'enemy',
  } = opts;

  const shared = look?.uniforms || look?.U || null;

  // Align 100% natively with render/look.js createActorMaterial({ kind, map, crackMap, tint, rimColor, isWarden, vertexColors }).
  if (look && typeof look.createActorMaterial === 'function') {
    try {
      const kind = role === 'ink' ? 'ink' : role.includes('face') ? 'face' : 'body';
      let tintArr;
      if (Array.isArray(tintOverride) && tintOverride.length === 3) {
        tintArr = tintOverride;
      } else {
        _tmpLinearColor.setHex(color);
        tintArr = [_tmpLinearColor.r, _tmpLinearColor.g, _tmpLinearColor.b];
      }
      _tmpLinearColor.setHex(rimColor);
      const rimArr = [_tmpLinearColor.r, _tmpLinearColor.g, _tmpLinearColor.b];

      const mat = look.createActorMaterial({
        kind,
        map,
        crackMap: breakMap,
        tint: tintArr,
        rimColor: rimArr,
        isWarden: isBoss,
        skinSmooth: kind === 'face',
        vertexColors: useVertexColor,
      });
      if (mat) {
        mat.userData.combatUniforms = {
          uTelegraph: mat.uniforms?.uTelegraph || { value: 0 },
          uLocked: mat.uniforms?.uTelegraphLock || mat.uniforms?.uLocked || { value: 0 },
          uHitFlash: mat.uniforms?.uHitFlash || { value: 0 },
          uBreak: mat.uniforms?.uBreak || { value: 0 },
          uFade: mat.uniforms?.uFade || { value: 1 },
        };
        return mat;
      }
    } catch {
      // Fall through to self-contained AMBAR gouache shader material below.
    }
  }

  const uniforms = {
    uBaseColor: { value: new THREE.Color(color) },
    uRimColor: { value: new THREE.Color(rimColor) },
    uSunDir: shared?.uSunDir || { value: new THREE.Vector3(0.55, 0.62, 0.56).normalize() },
    uEye: shared?.uEye || { value: new THREE.Vector3(0, 4, 8) },
    uWeather: shared?.uWeather || { value: 0.0 },
    uTelegraph: { value: 0.0 },
    uLocked: { value: 0.0 },
    uHitFlash: { value: 0.0 },
    uBreak: { value: 0.0 },
    uFade: { value: 1.0 },
    uHasMap: { value: map ? 1.0 : 0.0 },
    uHasBreakMap: { value: breakMap ? 1.0 : 0.0 },
    uUseVertexColor: { value: useVertexColor ? 1.0 : 0.0 },
    uMap: { value: map },
    uBreakMap: { value: breakMap },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: GOUACHE_ACTOR_VERT,
    fragmentShader: GOUACHE_ACTOR_FRAG,
    vertexColors: useVertexColor,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
  });
  mat.userData.combatUniforms = uniforms;
  return mat;
}

// Soft radial-feathered indigo contact shadow (VISUAL_RULES.md: #141B2E, zero hard manhole disc!).
const CONTACT_SHADOW_FRAG = `
uniform float uOpacity;
varying vec2 vLocal;
void main() {
  float d = length(vLocal);
  if (d > 1.0) discard;
  float soft = smoothstep(1.0, 0.28, d);
  gl_FragColor = vec4(0.011, 0.016, 0.038, soft * soft * uOpacity);
}
`;

// Golden ground fracture ring: progressive faint sheen at 65-99% posture strain, crisp solid gold at 100% Break!
const STAGGER_RING_VERT = `
varying vec2 vLocal;
void main() {
  vLocal = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const STAGGER_RING_FRAG = `
uniform float uPulse;
uniform float uRemain;
uniform float uOpacity;
varying vec2 vLocal;
void main() {
  float d = length(vLocal);
  if (d > 1.0 || d < 0.62) discard;
  float outer = smoothstep(1.0, 0.91, d) * smoothstep(0.74, 0.84, d);
  float inner = smoothstep(0.70, 0.65, d) * smoothstep(0.62, 0.65, d) * 0.42;
  vec3 gold = mix(vec3(0.888, 0.474, 0.040), vec3(1.0, 0.913, 0.638), uPulse * 0.65);
  float alpha = (outer * (0.72 + 0.18 * uPulse) + inner) * clamp(uRemain * 2.2, 0.0, 1.0) * uOpacity;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(gold, alpha);
}
`;

// Ground landing rim for Gale-Leaper aerial dive and Storm-Warden Pillar-Shatter Slam.
const GROUND_RIM_FRAG = `
uniform float uFill;
uniform float uLocked;
varying vec2 vLocal;
void main() {
  float d = length(vLocal);
  if (d > 1.0) discard;
  float rim = smoothstep(0.86, 0.92, d) * (1.0 - smoothstep(0.96, 1.0, d));
  float inner = (1.0 - smoothstep(max(0.02, uFill - 0.04), uFill + 0.02, d)) * 0.28;
  vec3 c = mix(vec3(0.807, 0.068, 0.020), vec3(1.0, 0.913, 0.638), uLocked);
  gl_FragColor = vec4(c, max(rim * 0.92, inner));
}
`;

// Soft S-curved tapered cloth ribbon hanging naturally downward from anchor y=0 (zero rigid batons!).
function createCurvedRibbonGeometry(wTop = 0.036, len = 0.34, segs = 6) {
  const g = new THREE.PlaneGeometry(wTop, len, 1, segs);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = clamp((len * 0.5 - y) / len, 0, 1);
    const taper = 1.0 - t * 0.78;
    pos.setX(i, x * taper);
    pos.setY(i, -t * len);
    pos.setZ(i, Math.sin(t * Math.PI * 1.35) * 0.032 - t * 0.045);
  }
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// Proportional Articulated Martial Fighter Rig (1.80m human scale, +X forward)
// Automatically upgrades to @hero's rigged GLB SkinnedMesh when available!
// ---------------------------------------------------------------------------

// Shared static geometries across all enemy instances (zero per-enemy duplication).
let sharedGeo = null;
function getSharedFallbackGeo() {
  if (sharedGeo) return sharedGeo;
  const glintStar = new THREE.OctahedronGeometry(0.11, 0);
  glintStar.scale(0.62, 1.55, 0.62);
  sharedGeo = {
    pelvis: new THREE.CylinderGeometry(0.145, 0.13, 0.18, 10),
    torso: new THREE.CylinderGeometry(0.205, 0.15, 0.42, 12),
    chestWrap: new THREE.CylinderGeometry(0.215, 0.165, 0.24, 12),
    neck: new THREE.CylinderGeometry(0.058, 0.068, 0.11, 8),
    head: new THREE.SphereGeometry(0.115, 12, 10),
    upperArm: new THREE.CapsuleGeometry(0.056, 0.21, 5, 8),
    forearm: new THREE.CapsuleGeometry(0.046, 0.20, 5, 8),
    hand: new THREE.SphereGeometry(0.048, 8, 6),
    thigh: new THREE.CapsuleGeometry(0.078, 0.30, 5, 10),
    calf: new THREE.CapsuleGeometry(0.058, 0.32, 5, 8),
    foot: new THREE.BoxGeometry(0.22, 0.07, 0.09),
    pauldron: new THREE.SphereGeometry(0.095, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
    bracer: new THREE.CylinderGeometry(0.064, 0.054, 0.22, 10),
    sashTail: createCurvedRibbonGeometry(0.075, 0.42, 6),
    ribbon: createCurvedRibbonGeometry(0.036, 0.30, 6),
    collar: new THREE.CylinderGeometry(0.22, 0.17, 0.18, 12, 1, true),
    cloak: new THREE.CylinderGeometry(0.19, 0.38, 1.05, 12, 1, true),
    mask: new THREE.SphereGeometry(0.122, 12, 10, -Math.PI * 0.45, Math.PI * 0.9, 0.3, Math.PI * 0.65),
    shadowDisc: new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2),
    staggerRing: new THREE.PlaneGeometry(1.75, 1.75).rotateX(-Math.PI / 2),
    groundRim: new THREE.PlaneGeometry(2.0, 2.0).rotateX(-Math.PI / 2),
    glint: glintStar,
    // Single-draw-call (~220 tri) sculpted human martial silhouette for low-res planar water reflections.
    mirrorSilhouette: new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, 0.0),
        new THREE.Vector2(0.22, 0.04),
        new THREE.Vector2(0.19, 0.52),
        new THREE.Vector2(0.21, 0.94),
        new THREE.Vector2(0.16, 1.08),
        new THREE.Vector2(0.26, 1.44),
        new THREE.Vector2(0.10, 1.54),
        new THREE.Vector2(0.125, 1.66),
        new THREE.Vector2(0.10, 1.76),
        new THREE.Vector2(0.01, 1.80),
      ],
      10,
    ),
  };
  return sharedGeo;
}

// Procedural pose keyframes [hipY, spinePitch, spineYaw, lArmZ, lArmX, rArmZ, rArmX, lElb, rElb, lLeg, rLeg]
const PROCEDURAL_POSES = {
  idle: [0.96, 0.06, 0.18, -0.35, 0.22, -0.35, -0.22, 0.72, 0.78, 0.14, -0.14],
  guard: [0.91, 0.14, 0.28, -0.95, 0.42, -1.08, -0.32, 1.38, 1.48, 0.28, -0.24],
  warden_idle: [0.96, 0.04, 0.12, -0.28, 0.18, -0.28, -0.18, 0.52, 0.56, 0.12, -0.12],
  warden_warn: [0.88, 0.22, -0.45, -1.25, 0.35, -0.65, -0.55, 1.25, 0.95, 0.36, -0.32],
  warden_stagger: [0.68, 0.52, 0.16, -0.45, 0.18, -0.35, -0.18, 0.85, 0.75, 0.72, -0.58],
  walk: [0.95, 0.10, 0.08, -0.35, 0.18, -0.35, -0.18, 0.55, 0.55, 0.32, -0.32],
  run: [0.91, 0.24, 0.0, -0.65, 0.15, -0.65, -0.15, 1.05, 1.05, 0.55, -0.55],
  aim: [0.85, 0.24, -0.62, -0.95, 0.48, -1.35, -0.45, 1.32, 1.52, 0.38, -0.35],
  crossG: [0.92, 0.16, 0.78, -0.65, 0.35, -1.52, -0.05, 1.15, 0.18, 0.35, -0.38],
  hookG: [0.90, 0.18, 0.95, -0.82, 0.30, -1.45, -0.78, 1.20, 1.12, 0.38, -0.32],
  roundG: [0.94, -0.18, 1.05, -0.78, 0.45, -0.88, -0.42, 1.15, 1.10, -0.25, 1.32],
  sideG: [0.95, -0.24, 0.92, -0.72, 0.38, -0.72, -0.38, 1.05, 1.05, -0.22, 1.38],
  upperG: [0.96, -0.12, 0.64, -0.55, 0.25, -2.05, -0.18, 1.05, 0.95, 0.32, -0.34],
  blockG: [0.89, 0.12, 0.22, -1.35, 0.65, -1.42, -0.55, 1.65, 1.68, 0.30, -0.28],
  hit: [0.88, -0.38, -0.18, -0.35, 0.48, -0.42, -0.45, 0.62, 0.62, -0.18, 0.22],
  whip: [0.90, -0.24, -0.88, -0.62, 0.55, -0.52, -0.62, 0.75, 0.68, -0.15, 0.28],
  lifted: [1.08, -0.48, 0.12, -1.75, 0.45, -1.75, -0.45, 0.45, 0.45, -0.35, -0.28],
  stagger: [0.66, 0.54, 0.14, -0.42, 0.22, -0.32, -0.22, 0.85, 0.78, 0.78, -0.64],
  swung: [0.96, -0.35, 0.0, -2.45, 0.22, -2.75, -0.12, 0.24, 0.16, -0.42, -0.35],
  thrown: [0.64, -1.15, 0.22, -1.45, 0.55, -1.35, -0.55, 0.55, 0.55, -0.62, -0.48],
  getup: [0.58, 0.62, 0.12, -0.95, 0.28, -0.95, -0.28, 0.95, 0.95, 0.88, -0.42],
  leap: [1.02, 0.32, 0.0, -2.15, 0.35, -2.15, -0.35, 0.45, 0.45, 0.72, -0.55],
  dive: [0.88, 0.78, 0.0, -1.85, 0.42, -1.85, -0.42, 0.55, 0.55, -0.45, 0.55],
  wind_dash: [0.80, 0.48, 0.35, -0.45, 0.35, -1.65, -0.18, 1.15, 0.22, 0.62, -0.65],
  slam: [0.76, 0.68, 0.0, -1.65, 0.32, -1.65, -0.32, 0.65, 0.65, 0.68, -0.52],
  kneel_dawn: [0.56, 0.28, 0.0, -0.42, 0.25, -0.42, -0.25, 0.95, 0.95, 1.12, -0.82],
};

// Priority remaps checked BEFORE direct clip names so hurt/stagger NEVER play wide-arm T-pose clips!
const PREFERRED_CLIPS = {
  hit: ['hit_chest', 'hit_head', 'warden_stagger'],
  whip: ['hit_head', 'hit_chest', 'warden_stagger'],
  stagger: ['warden_stagger', 'hit_chest', 'kneel_dawn'],
  lifted: ['hit_knockback', 'hit_head', 'hit_chest'],
  thrown: ['hit_knockback', 'dive', 'hit_head'],
};

const ONE_SHOT_CLIPS = new Set([
  'hit',
  'whip',
  'hit_chest',
  'hit_head',
  'hit_knockback',
  'lifted',
  'thrown',
  'getup',
]);

// Map canonical clip names onto alternative GLB clip names if needed.
const CLIP_ALIASES = {
  crossG: ['crossG', 'cross', 'punch'],
  hookG: ['hookG', 'hook', 'crossG', 'cross'],
  roundG: ['roundG', 'round', 'roundhouse', 'kick'],
  sideG: ['sideG', 'side', 'side_kick', 'kick'],
  upperG: ['upperG', 'upper', 'uppercut', 'crossG'],
  blockG: ['blockG', 'block', 'deflect_stance', 'guard'],
  guard: ['combat_guard', 'guard', 'warden_idle', 'idle'],
  idle: ['idle', 'warden_idle', 'combat_guard', 'guard'],
  walk: ['walk', 'Walk_Loop', 'jog', 'idle'],
  run: ['sprint', 'jog', 'run', 'walk'],
  aim: ['warden_warn', 'combat_guard', 'guard', 'blockG'],
  hit: ['hit_chest', 'hit_head', 'warden_stagger'],
  whip: ['hit_head', 'hit_chest', 'warden_stagger'],
  lifted: ['hit_knockback', 'hit_head', 'hit_chest'],
  stagger: ['warden_stagger', 'hit_chest', 'kneel_dawn'],
  swung: ['swung', 'hit_knockback', 'hit_chest'],
  thrown: ['hit_knockback', 'dive', 'hit_head'],
  getup: ['getup', 'kneel_dawn', 'idle'],
  leap: ['jump', 'run_leap', 'bound', 'wind_glide'],
  dive: ['fall_dive', 'dive', 'flying_kick', 'jump'],
  wind_dash: ['bound', 'sprint', 'crossG'],
  slam: ['flying_kick', 'dive', 'upperG'],
  kneel_dawn: ['kneel_dawn', 'warden_stagger', 'idle'],
  warden_idle: ['warden_idle', 'combat_guard', 'idle'],
  warden_warn: ['warden_warn', 'combat_guard', 'blockG'],
  warden_stagger: ['warden_stagger', 'hit_chest', 'kneel_dawn'],
};

export function createFighterVisual(scene, look, opts = {}) {
  const {
    archetype = 'ash_runner',
    scale = 1.0,
    palette = ENEMY_SPECS.ash_runner.palette,
    isBoss = false,
    faceMap = null,
    breakMap = null,
    hasGroundRim = false,
  } = opts;

  const geo = getSharedFallbackGeo();
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  const bodyContainer = new THREE.Group();
  root.add(bodyContainer);

  const bodyMat = createActorSurfaceMaterial(look, {
    color: palette.body,
    rimColor: palette.rim,
    isBoss,
    role: isBoss ? 'boss' : 'enemy',
  });
  const accentMat = createActorSurfaceMaterial(look, {
    color: palette.accent,
    rimColor: palette.rim,
    isBoss,
    role: isBoss ? 'boss' : 'enemy',
  });
  const darkMat = createActorSurfaceMaterial(look, {
    color: palette.dark,
    rimColor: palette.rim,
    isBoss,
    role: isBoss ? 'boss' : 'enemy',
  });
  const skinMat = createActorSurfaceMaterial(look, {
    color: palette.skin || 0x9b6b4c,
    rimColor: palette.rim,
    map: faceMap,
    breakMap: isBoss ? breakMap : null,
    isBoss,
    role: isBoss ? 'boss_face' : 'enemy_face',
  });

  const trackedMats = [bodyMat, accentMat, darkMat, skinMat];

  // Single-draw-call (~220 tri) colour-matched martial silhouette used for non-boss planar reflections.
  const mirrorProxy = new THREE.Mesh(geo.mirrorSilhouette, bodyMat);
  mirrorProxy.scale.setScalar(scale);
  mirrorProxy.castShadow = false;
  mirrorProxy.receiveShadow = false;
  mirrorProxy.visible = false;
  bodyContainer.add(mirrorProxy);

  // Low-tri (96 tri) distant head cap swapped in for non-boss 7.3k face mesh past 9.5m.
  let glbHeadCap = null;

  // Build articulated hierarchical fallback body (+X forward, +Y up, +Z right).
  const fallbackRoot = new THREE.Group();
  fallbackRoot.scale.setScalar(scale);
  bodyContainer.add(fallbackRoot);

  const bones = Object.create(null);
  const hip = new THREE.Group();
  hip.position.set(0, 0.96, 0);
  fallbackRoot.add(hip);
  bones.Hip = hip;

  const pelvisMesh = new THREE.Mesh(geo.pelvis, darkMat);
  hip.add(pelvisMesh);

  const spine = new THREE.Group();
  spine.position.set(0, 0.08, 0);
  hip.add(spine);
  bones.Spine1 = spine;

  const torsoMesh = new THREE.Mesh(geo.torso, bodyMat);
  torsoMesh.position.set(0, 0.22, 0);
  spine.add(torsoMesh);

  const chestWrap = new THREE.Mesh(geo.chestWrap, accentMat);
  chestWrap.position.set(0, 0.28, 0);
  spine.add(chestWrap);
  bones.Spine2 = spine;

  const neck = new THREE.Group();
  neck.position.set(0, 0.45, 0);
  spine.add(neck);
  bones.Neck = neck;
  neck.add(new THREE.Mesh(geo.neck, skinMat));

  const head = new THREE.Group();
  head.position.set(0, 0.13, 0);
  neck.add(head);
  bones.Head = head;
  head.add(new THREE.Mesh(geo.head, skinMat));

  // Archetype-specific iconic silhouette accessories (readable at 160px!).
  let maskMesh = null;
  let maskMat = null;
  let ironBracerL = null;
  let ironBracerR = null;
  const flowingStrips = [];

  if (archetype === 'ash_runner') {
    // Vermilion martial waist sash (#C84B31) flowing behind hips.
    for (let s = 0; s < 2; s++) {
      const strip = new THREE.Mesh(geo.sashTail, accentMat);
      strip.position.set(-0.14, -0.24, s === 0 ? -0.11 : 0.11);
      strip.rotation.y = Math.PI * 0.5;
      hip.add(strip);
      flowingStrips.push(strip);
    }
  } else if (archetype === 'bronze_warden') {
    // Heavy hammered brass pauldrons & iron forearm guard plates.
    for (const sideSign of [-1, 1]) {
      const pauldron = new THREE.Mesh(geo.pauldron, accentMat);
      pauldron.position.set(0, 0.41, sideSign * 0.24);
      pauldron.rotation.z = -sideSign * 0.2;
      spine.add(pauldron);
    }
  } else if (archetype === 'storm_warden' || isBoss) {
    // Flared high charcoal-verdigris collar, cloak tail, and cracking bronze mask.
    const collar = new THREE.Mesh(geo.collar, accentMat);
    collar.position.set(-0.02, 0.46, 0);
    spine.add(collar);

    const cloak = new THREE.Mesh(geo.cloak, bodyMat);
    cloak.position.set(-0.1, -0.18, 0);
    spine.add(cloak);
    flowingStrips.push(cloak);

    maskMat = createActorSurfaceMaterial(look, {
      color: 0xb8844a,
      rimColor: 0x8ce0d0,
      breakMap,
      isBoss: true,
      role: 'boss_mask',
    });
    trackedMats.push(maskMat);
    maskMesh = new THREE.Mesh(geo.mask, maskMat);
    maskMesh.position.set(0.02, 0, 0);
    head.add(maskMesh);
  }

  // Arms (+Z right, -Z left)
  function buildArm(sideSign, prefix) {
    const upper = new THREE.Group();
    upper.position.set(0, 0.40, sideSign * 0.22);
    spine.add(upper);
    bones[`${prefix}_Upperarm`] = upper;

    const uMesh = new THREE.Mesh(geo.upperArm, bodyMat);
    uMesh.position.set(0, -0.15, 0);
    upper.add(uMesh);

    const fore = new THREE.Group();
    fore.position.set(0, -0.29, 0);
    upper.add(fore);
    bones[`${prefix}_Forearm`] = fore;

    const fMesh = new THREE.Mesh(geo.forearm, skinMat);
    fMesh.position.set(0, -0.14, 0);
    fore.add(fMesh);

    if (archetype === 'bronze_warden') {
      const bracer = new THREE.Mesh(geo.bracer, accentMat);
      bracer.position.set(0.02, -0.14, 0);
      fore.add(bracer);
      if (sideSign < 0) ironBracerL = bracer;
      else ironBracerR = bracer;
    } else if (archetype === 'gale_leaper') {
      const ribbon = new THREE.Mesh(geo.ribbon, accentMat);
      ribbon.position.set(-0.04, -0.24, 0);
      ribbon.rotation.y = Math.PI * 0.5;
      fore.add(ribbon);
      flowingStrips.push(ribbon);
    }

    const hand = new THREE.Group();
    hand.position.set(0, -0.27, 0);
    fore.add(hand);
    bones[`${prefix}_Hand`] = hand;
    hand.add(new THREE.Mesh(geo.hand, skinMat));
  }

  buildArm(-1, 'L');
  buildArm(1, 'R');

  // Legs
  function buildLeg(sideSign, prefix) {
    const thigh = new THREE.Group();
    thigh.position.set(0, -0.05, sideSign * 0.105);
    hip.add(thigh);
    bones[`${prefix}_Thigh`] = thigh;

    const tMesh = new THREE.Mesh(geo.thigh, darkMat);
    tMesh.position.set(0, -0.21, 0);
    thigh.add(tMesh);

    const calf = new THREE.Group();
    calf.position.set(0, -0.43, 0);
    thigh.add(calf);
    bones[`${prefix}_Calf`] = calf;

    const cMesh = new THREE.Mesh(geo.calf, darkMat);
    cMesh.position.set(0, -0.22, 0);
    calf.add(cMesh);

    const foot = new THREE.Group();
    foot.position.set(0.04, -0.44, 0);
    calf.add(foot);
    bones[`${prefix}_Foot`] = foot;
    foot.add(new THREE.Mesh(geo.foot, darkMat));
  }

  buildLeg(-1, 'L');
  buildLeg(1, 'R');

  // Soft feathered indigo contact shadow oval (VISUAL_RULES.md: #141B2E, 0.96m, zero manhole disc!).
  const shadowMat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0.42 },
    },
    vertexShader: STAGGER_RING_VERT,
    fragmentShader: CONTACT_SHADOW_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(geo.shadowDisc, shadowMat);
  shadowDisc.visible = false;
  shadowDisc.castShadow = false;
  shadowDisc.renderOrder = 2;
  scene.add(shadowDisc);

  // Golden ground fracture ring: progressive faint sheen at 65-99% posture strain, crisp solid gold on Break!
  const staggerRingMat = new THREE.ShaderMaterial({
    uniforms: {
      uPulse: { value: 0 },
      uRemain: { value: 1 },
      uOpacity: { value: 1 },
    },
    vertexShader: STAGGER_RING_VERT,
    fragmentShader: STAGGER_RING_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const staggerRing = new THREE.Mesh(geo.staggerRing, staggerRingMat);
  staggerRing.visible = false;
  staggerRing.castShadow = false;
  staggerRing.renderOrder = 4;
  scene.add(staggerRing);

  // Telegraph glint orb (#E84A27 -> #FFF5D1) attached dynamically to active hand.
  const glintMat = new THREE.MeshBasicMaterial({
    color: 0xe84a27,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const glintMesh = new THREE.Mesh(geo.glint, glintMat);
  glintMesh.visible = false;
  glintMesh.renderOrder = 14;
  scene.add(glintMesh);

  // Optional ground rim telegraph (Gale-Leaper aerial dive / Storm-Warden Pillar Slam).
  let groundRim = null;
  let groundRimMat = null;
  if (hasGroundRim) {
    groundRimMat = new THREE.ShaderMaterial({
      uniforms: {
        uFill: { value: 0 },
        uLocked: { value: 0 },
      },
      vertexShader: STAGGER_RING_VERT,
      fragmentShader: GROUND_RIM_FRAG,
      transparent: true,
      depthWrite: false,
    });
    groundRim = new THREE.Mesh(geo.groundRim, groundRimMat);
    groundRim.visible = false;
    groundRim.renderOrder = 5;
    scene.add(groundRim);
  }

  // Real GLB rig state (populated seamlessly when @hero's warden-data.js loads).
  let glbRoot = null;
  let mixer = null;
  let actions = null;
  let activeClipName = '';
  let glbBones = null;
  let glbBodyMeshes = [];
  let glbOutlineMesh = null;
  let glbMaskMesh = null;

  // Procedural animation state.
  let procClip = isBoss ? 'warden_idle' : 'idle';
  let procTime = 0;
  let procCycle = 0;
  const poseValues = Float32Array.from(PROCEDURAL_POSES[procClip]);

  // Pre-allocated scratch math (zero per-frame allocations).
  const tmpPos = new THREE.Vector3();
  const tmpX = new THREE.Vector3();
  const tmpZ = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpTiltQ = new THREE.Quaternion();
  const tmpHand = new THREE.Vector3();
  const emberColor = new THREE.Color(0xe84a27);
  const lockColor = new THREE.Color(0xfff5d1);

  let currentTelegraph = 0;
  let currentLocked = 0;
  let currentHitFlash = 0;
  let currentBreak = 0;
  let currentFade = 1;
  let currentStrain = 0;
  let mirrorMode = false;

  function resolveGlbClip(name) {
    if (!actions) return null;
    // Check preferred T-pose-safe hurt/stagger overrides FIRST!
    const pref = PREFERRED_CLIPS[name];
    if (pref) {
      for (let i = 0; i < pref.length; i++) {
        if (actions[pref[i]]) return pref[i];
      }
    }
    if (actions[name]) return name;
    const candidates = CLIP_ALIASES[name];
    if (candidates) {
      for (let i = 0; i < candidates.length; i++) {
        if (actions[candidates[i]]) return candidates[i];
      }
    }
    const keys = Object.keys(actions);
    return keys.length > 0 ? keys[0] : null;
  }

  function applyUniforms() {
    // Keep body gouache shading 100% readable during attack wind-up (crisp ember rim only —
    // NEVER dip the whole body in flat unshaded burgundy paint! Bright 3D fist flare carries the read).
    const rimTelegraph = currentTelegraph * 0.22 + currentLocked * 0.16;
    for (let i = 0; i < trackedMats.length; i++) {
      const u = trackedMats[i].userData.combatUniforms;
      if (!u) continue;
      if (u.uTelegraph) u.uTelegraph.value = rimTelegraph;
      if (u.uLocked) u.uLocked.value = currentLocked;
      if (u.uHitFlash) u.uHitFlash.value = currentHitFlash;
      if (u.uBreak) u.uBreak.value = currentBreak;
      if (u.uFade) u.uFade.value = currentFade;
    }
    if (maskMesh) {
      // At uBreak >= 0.90 in Phase 3, the bronze mask shatters away revealing the calm veteran face!
      maskMesh.visible = isBoss && currentBreak < 0.90;
    }
    if (glbMaskMesh) {
      glbMaskMesh.visible = isBoss && currentBreak < 0.90 && !mirrorMode;
    }
  }

  function applyProceduralBones(dt, immediate) {
    const target = PROCEDURAL_POSES[procClip] || PROCEDURAL_POSES.idle;
    const blend = immediate ? 1 : ease(16, dt);
    for (let i = 0; i < poseValues.length; i++) {
      poseValues[i] += (target[i] - poseValues[i]) * blend;
    }

    const moving = procClip === 'walk' || procClip === 'run';
    const swing = moving ? Math.sin(procCycle * (procClip === 'run' ? 12.0 : 7.0)) : 0;
    const breath = Math.sin(procTime * 2.4) * 0.015;

    hip.position.y = poseValues[0] + breath;
    spine.rotation.z = -poseValues[1];
    spine.rotation.y = poseValues[2];

    bones.L_Upperarm.rotation.z = poseValues[3] + swing * 0.38;
    bones.L_Upperarm.rotation.x = poseValues[4];
    bones.R_Upperarm.rotation.z = poseValues[5] - swing * 0.38;
    bones.R_Upperarm.rotation.x = poseValues[6];
    bones.L_Forearm.rotation.z = -poseValues[7];
    bones.R_Forearm.rotation.z = -poseValues[8];

    bones.L_Thigh.rotation.z = poseValues[9] - swing * 0.55;
    bones.R_Thigh.rotation.z = poseValues[10] + swing * 0.55;
    bones.L_Calf.rotation.z = moving ? -Math.max(0, swing) * 0.65 - 0.12 : -0.18;
    bones.R_Calf.rotation.z = moving ? -Math.max(0, -swing) * 0.65 - 0.12 : -0.18;

    // Gentle wind flutter on sashes / ribbons / cloak.
    for (let i = 0; i < flowingStrips.length; i++) {
      flowingStrips[i].rotation.z = 0.16 + Math.sin(procTime * 5.2 + i * 1.9) * 0.14;
    }
  }

  function upgradeFromRig(bundle, texOpts = {}) {
    if (!bundle || glbRoot) return false;
    const clone = bundle.root.clone(true);
    const clonedBones = Object.create(null);
    const oldMeshes = [];

    clone.traverse((obj) => {
      if (obj.isBone) clonedBones[obj.name] = obj;
      if (obj.isMesh) oldMeshes.push(obj);
    });
    for (let i = 0; i < oldMeshes.length; i++) oldMeshes[i].removeFromParent();

    if (bundle.skins.length === 0) return false;
    for (let i = 0; i < bundle.skins[0].skeleton.bones.length; i++) {
      const b = bundle.skins[0].skeleton.bones[i];
      if (b.userData.rest && clonedBones[b.name]) {
        clonedBones[b.name].quaternion.copy(b.userData.rest);
      }
    }

    const glbBodyMat = createActorSurfaceMaterial(look, {
      color: 0xffffff,
      rimColor: palette.rim,
      useVertexColor: true,
      isBoss,
      role: isBoss ? 'boss' : 'enemy',
    });
    const resolvedFaceMap = isBoss
      ? (texOpts.faceMap || faceMap)
      : (texOpts.faceMap || faceMap || getArchetypeFaceTexture(archetype));
    const fallbackFaceTint =
      archetype === 'bronze_warden'
        ? 0x4a5a58
        : archetype === 'gale_leaper'
          ? 0x3b4a5e
          : 0x9e6d4e;
    const glbFaceMat = createActorSurfaceMaterial(look, {
      color: resolvedFaceMap ? 0xffffff : fallbackFaceTint,
      rimColor: palette.rim,
      map: resolvedFaceMap,
      breakMap: isBoss ? (texOpts.breakMap || breakMap) : null,
      isBoss,
      role: isBoss ? 'boss_face' : 'enemy_face',
    });
    const glbMaskMat = isBoss
      ? createActorSurfaceMaterial(look, {
          color: 0xffffff,
          rimColor: palette.rim,
          breakMap: texOpts.breakMap || breakMap,
          useVertexColor: true,
          isBoss: true,
          role: 'boss_mask',
        })
      : null;
    trackedMats.push(glbBodyMat, glbFaceMat);
    if (glbMaskMat) trackedMats.push(glbMaskMat);

    glbBodyMeshes = [];
    glbMaskMesh = null;
    for (let i = 0; i < bundle.skins.length; i++) {
      const src = bundle.skins[i];
      const isMask = src.name === 'warden-mask' || /mask/i.test(src.name || '');
      const isRegalia = !isMask && (src.name === 'warden-regalia' || /regalia/i.test(src.name || ''));
      const isFace = !isMask && !isRegalia && !src.geometry.attributes.color;
      const fullGeo = src.geometry;
      let liteGeo = fullGeo;
      if (!isFace && !isMask && !isRegalia) {
        liteGeo = new THREE.BufferGeometry();
        for (const attr in fullGeo.attributes) {
          if (attr === 'color' && !isBoss) {
            liteGeo.setAttribute('color', getArchetypeColorAttribute(fullGeo.attributes.color, archetype));
          } else {
            liteGeo.setAttribute(attr, fullGeo.attributes[attr]);
          }
        }
        if (bundle.liteIndices) {
          liteGeo.setIndex(new THREE.BufferAttribute(bundle.liteIndices, 1));
        } else if (fullGeo.index) {
          liteGeo.setIndex(fullGeo.index);
        }
      }

      const skelBones = src.skeleton.bones.map((b) => clonedBones[b.name]);
      const meshMat = isMask ? (glbMaskMat || glbBodyMat) : isFace ? glbFaceMat : glbBodyMat;
      const mesh = new THREE.SkinnedMesh(isFace || isMask || isRegalia ? fullGeo : liteGeo, meshMat);
      mesh.bind(new THREE.Skeleton(skelBones, src.skeleton.boneInverses), src.bindMatrix);
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.userData.fullGeo = fullGeo;
      mesh.userData.liteGeo = liteGeo;
      mesh.userData.isFace = isFace;
      mesh.userData.isMask = isMask;
      mesh.userData.isRegalia = isRegalia;
      if (isMask) {
        mesh.visible = isBoss && currentBreak < 0.90 && !mirrorMode;
        glbMaskMesh = mesh;
      } else if (isRegalia) {
        mesh.visible = isBoss;
      }
      clone.add(mesh);
      glbBodyMeshes.push(mesh);

      // Inverted-hull Moebius ink outline on body mesh for Boss (never on face, warden-mask, or warden-regalia!).
      if (!isFace && !isMask && !isRegalia && isBoss && !glbOutlineMesh) {
        const inkMat = look && typeof look.createActorMaterial === 'function'
          ? createActorSurfaceMaterial(look, { role: 'ink', isBoss: true })
          : new THREE.MeshBasicMaterial({ color: 0x182032, side: THREE.BackSide });
        glbOutlineMesh = new THREE.SkinnedMesh(liteGeo, inkMat);
        glbOutlineMesh.bind(mesh.skeleton, src.bindMatrix);
        if (!look || typeof look.createActorMaterial !== 'function') {
          glbOutlineMesh.scale.setScalar(1.014);
        }
        glbOutlineMesh.castShadow = false;
        glbOutlineMesh.frustumCulled = false;
        clone.add(glbOutlineMesh);
      }
    }

    // Attach 96-tri shaded mask cap on Head bone for non-boss distant LOD (>9.5m).
    if (!isBoss && clonedBones.Head && !glbHeadCap) {
      const capMat = createActorSurfaceMaterial(look, {
        color: fallbackFaceTint,
        rimColor: palette.rim,
        isBoss: false,
        role: 'enemy_face',
      });
      trackedMats.push(capMat);
      glbHeadCap = new THREE.Mesh(geo.head, capMat);
      glbHeadCap.scale.set(0.76 / bundle.unitScale, 0.92 / bundle.unitScale, 0.78 / bundle.unitScale);
      glbHeadCap.position.set(0.01, 0.055, 0);
      glbHeadCap.castShadow = false;
      glbHeadCap.visible = false;
      clonedBones.Head.add(glbHeadCap);
    }

    // Lightweight (<180 tri) bone-parented silhouette props giving each non-boss archetype
    // unmistakable 160px figure-ground separation from Storm-Warden (0 extra mirror cost!).
    const invU = 1 / bundle.unitScale;
    if (!isBoss && archetype === 'ash_runner' && clonedBones.Hip) {
      const sashMat = createActorSurfaceMaterial(look, {
        color: 0xa63520,
        rimColor: 0xdc7e5a,
        isBoss: false,
        role: 'enemy',
      });
      sashMat.side = THREE.DoubleSide;
      trackedMats.push(sashMat);
      for (let s = 0; s < 2; s++) {
        const tail = new THREE.Mesh(geo.ribbon, sashMat);
        tail.scale.set(invU * 1.15, invU * 0.92, invU * 1.0);
        tail.position.set(-0.04 * invU, -0.22 * invU, (s === 0 ? -0.15 : 0.15) * invU);
        tail.rotation.y = s === 0 ? -0.25 : 0.25;
        tail.rotation.x = s === 0 ? -0.14 : 0.14;
        tail.castShadow = false;
        clonedBones.Hip.add(tail);
        flowingStrips.push(tail);
      }
    } else if (!isBoss && archetype === 'bronze_warden') {
      const brassMat = createActorSurfaceMaterial(look, {
        color: 0xb6863c,
        rimColor: 0xe6d2a2,
        isBoss: false,
        role: 'enemy',
      });
      trackedMats.push(brassMat);
      // Tailored sculpted hammered-brass shoulder armor caps + sleek angular forearm guard shields!
      const armPairs = [
        ['L_Upperarm', 'L_Forearm', -1],
        ['R_Upperarm', 'R_Forearm', 1],
      ];
      for (let p = 0; p < armPairs.length; p++) {
        const [uName, fName, sgn] = armPairs[p];
        if (clonedBones[uName]) {
          const pauldron = new THREE.Mesh(geo.pauldron, brassMat);
          pauldron.scale.set(invU * 0.98, invU * 0.58, invU * 1.08);
          pauldron.position.set(0, 0.03 * invU, sgn * 0.025 * invU);
          pauldron.rotation.x = sgn * 0.28;
          pauldron.castShadow = false;
          clonedBones[uName].add(pauldron);
        }
        if (clonedBones[fName]) {
          const bracer = new THREE.Mesh(geo.bracer, brassMat);
          bracer.scale.set(invU * 0.92, invU * 0.88, invU * 0.96);
          bracer.position.set(0.015 * invU, 0.09 * invU, 0);
          bracer.castShadow = false;
          clonedBones[fName].add(bracer);
          if (sgn < 0) ironBracerL = bracer;
          else ironBracerR = bracer;
        }
      }
    } else if (!isBoss && archetype === 'gale_leaper') {
      const ribbonMat = createActorSurfaceMaterial(look, {
        color: 0xc5d2e0,
        rimColor: 0xeaf2fa,
        isBoss: false,
        role: 'enemy',
      });
      ribbonMat.side = THREE.DoubleSide;
      trackedMats.push(ribbonMat);
      const wristNames = ['L_Forearm', 'R_Forearm'];
      for (let w = 0; w < wristNames.length; w++) {
        const b = clonedBones[wristNames[w]];
        if (!b) continue;
        // Soft curved cloth ribbon hanging gently behind the wrist (never a rigid silver baton!).
        const rib = new THREE.Mesh(geo.ribbon, ribbonMat);
        rib.scale.set(invU * 0.95, invU * 0.92, invU * 0.95);
        rib.position.set(-0.025 * invU, 0.20 * invU, 0);
        rib.rotation.set(0.12, w === 0 ? 0.32 : -0.32, 0.15);
        rib.castShadow = false;
        b.add(rib);
        flowingStrips.push(rib);
      }
      if (clonedBones.Spine2) {
        const scarf = new THREE.Mesh(geo.sashTail, ribbonMat);
        scarf.scale.set(invU * 0.72, invU * 0.85, invU * 0.8);
        scarf.position.set(-0.11 * invU, 0.12 * invU, 0);
        scarf.rotation.y = Math.PI * 0.5;
        scarf.castShadow = false;
        clonedBones.Spine2.add(scarf);
        flowingStrips.push(scarf);
      }
    }

    // Slim non-boss guards laterally so the Iron-Ringer Summit Boss keeps a one-of-a-kind monumental breadth,
    // and lift GLB rig +0.045m so crouched/guard right boots rest squarely ON TOP of stone!
    const baseS = bundle.unitScale * scale;
    if (!isBoss) {
      const xzMult =
        archetype === 'ash_runner'
          ? 0.86
          : archetype === 'gale_leaper'
            ? 0.84
            : archetype === 'bronze_warden'
              ? 0.93
              : 0.88;
      clone.scale.set(baseS * xzMult, baseS, baseS * xzMult);
    } else {
      clone.scale.setScalar(baseS);
    }
    clone.position.y = 0.045 * scale;
    bodyContainer.add(clone);
    fallbackRoot.visible = false;

    glbRoot = clone;
    glbBones = clonedBones;
    mixer = new THREE.AnimationMixer(clone);
    actions = Object.create(null);
    for (let i = 0; i < bundle.clips.length; i++) {
      const clip = bundle.clips[i];
      actions[clip.name] = mixer.clipAction(clip);
    }

    // Re-apply current animation cleanly on swap.
    const mapped = resolveGlbClip(procClip);
    if (mapped) {
      actions[mapped].reset().play();
      activeClipName = mapped;
    }
    applyUniforms();
    return true;
  }

  return {
    root,
    bodyContainer,
    shadowDisc,
    staggerRing,
    glintMesh,
    groundRim,
    upgradeFromRig,

    show(visible) {
      root.visible = visible;
      shadowDisc.visible = visible && !mirrorMode;
      if (!visible) {
        staggerRing.visible = false;
        glintMesh.visible = false;
        if (groundRim) groundRim.visible = false;
      }
    },

    play(clipName, { rate = 1.0, fade = 0.12, loop = THREE.LoopRepeat } = {}) {
      procClip = clipName;
      if (!mixer || !actions) return;
      const mapped = resolveGlbClip(clipName);
      if (!mapped) return;
      const nextAct = actions[mapped];
      nextAct.setLoop(loop, Infinity);
      nextAct.clampWhenFinished = loop === THREE.LoopOnce;
      nextAct.timeScale = rate;
      if (activeClipName === mapped) return;
      nextAct.reset().fadeIn(fade).play();
      if (activeClipName && actions[activeClipName]) {
        actions[activeClipName].fadeOut(fade);
      }
      activeClipName = mapped;
    },

    // Zero-blend frame-0 snap BEFORE hitstop starts (bodies-and-fights.md Law!).
    snap(clipName, atSec = 0) {
      procClip = clipName;
      applyProceduralBones(0.016, true);
      if (!mixer || !actions) return;
      const mapped = resolveGlbClip(clipName);
      if (!mapped) return;
      for (const key in actions) {
        if (key !== mapped) actions[key].stop();
      }
      const act = actions[mapped];
      const isOneShot = ONE_SHOT_CLIPS.has(clipName) || ONE_SHOT_CLIPS.has(mapped);
      act.setLoop(isOneShot ? THREE.LoopOnce : THREE.LoopRepeat, isOneShot ? 1 : Infinity);
      act.clampWhenFinished = isOneShot;
      act.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
      mixer.update(atSec);
      activeClipName = mapped;
    },

    getBoneWorldPos(boneName, outVec) {
      root.updateMatrixWorld(true);
      const bone = (glbBones && glbBones[boneName]) || bones[boneName] || bones.R_Hand;
      if (bone) {
        return bone.getWorldPosition(outVec);
      }
      return outVec.copy(root.position).setY(root.position.y + 1.15);
    },

    setTelegraph(heat, locked) {
      currentTelegraph = clamp(heat, 0, 1);
      currentLocked = locked ? 1 : 0;
    },

    setHitFlash(amount) {
      currentHitFlash = clamp(amount, 0, 0.22);
    },

    setBreak(amount) {
      currentBreak = clamp(amount, 0, 1);
    },

    setFade(amount) {
      currentFade = clamp(amount, 0, 1);
    },

    // Diegetic 65%->99% posture strain (POLISH_PLAYBOOK §2): hunched sway + progressive warm golden floor ring.
    setPostureStrain(ratio, pos, floorY, isBroken = false) {
      if (isBroken) {
        currentStrain = 1.0;
        return;
      }
      const strain = clamp((ratio - 0.65) / 0.34, 0, 1);
      currentStrain = strain;
      if (strain > 0.02 && root.visible && !mirrorMode) {
        staggerRing.visible = true;
        staggerRing.position.set(pos.x, floorY + 0.035, pos.z);
        staggerRing.scale.setScalar(0.86 + strain * 0.12);
        staggerRingMat.uniforms.uPulse.value = 0.25 + 0.35 * Math.sin(procTime * 6.0);
        staggerRingMat.uniforms.uRemain.value = 1.0;
        staggerRingMat.uniforms.uOpacity.value = strain * 0.55;
      } else if (currentStrain <= 0.02) {
        staggerRing.visible = false;
      }
    },

    setGuardHighlight(active) {
      const m = active ? 1.14 : 1.0;
      if (ironBracerL) {
        if (!ironBracerL.userData.baseScale) ironBracerL.userData.baseScale = ironBracerL.scale.clone();
        ironBracerL.scale.copy(ironBracerL.userData.baseScale).multiplyScalar(m);
      }
      if (ironBracerR) {
        if (!ironBracerR.userData.baseScale) ironBracerR.userData.baseScale = ironBracerR.scale.clone();
        ironBracerR.scale.copy(ironBracerR.userData.baseScale).multiplyScalar(m);
      }
    },

    setStaggerRing(active, pos, floorY, remainRatio) {
      staggerRing.visible = active && !mirrorMode;
      if (!active) return;
      staggerRing.position.set(pos.x, floorY + 0.04, pos.z);
      staggerRing.scale.setScalar(1.0);
      staggerRingMat.uniforms.uPulse.value = 0.5 + 0.5 * Math.sin(procTime * 7.5);
      staggerRingMat.uniforms.uRemain.value = clamp(remainRatio, 0, 1);
      staggerRingMat.uniforms.uOpacity.value = 1.0;
    },

    setGroundRim(active, x, y, z, radius, fillRatio, locked) {
      if (!groundRim) return;
      groundRim.visible = active && !mirrorMode;
      if (!active) return;
      groundRim.position.set(x, y + 0.05, z);
      groundRim.scale.setScalar(radius);
      groundRimMat.uniforms.uFill.value = clamp(fillRatio, 0, 1);
      groundRimMat.uniforms.uLocked.value = locked ? 1.0 : 0.0;
    },

    setCloseUp(on) {
      if (!isBoss) return;
      const useFull = Boolean(on) && !mirrorMode;
      for (let i = 0; i < glbBodyMeshes.length; i++) {
        const m = glbBodyMeshes[i];
        if (!m.userData.isFace && !m.userData.isMask && !m.userData.isRegalia) {
          m.geometry = useFull ? m.userData.fullGeo : m.userData.liteGeo;
        }
      }
    },

    setMirrorMode(on) {
      mirrorMode = Boolean(on);
      shadowDisc.visible = root.visible && !mirrorMode;
      if (mirrorMode) {
        staggerRing.visible = false;
        glintMesh.visible = false;
        if (groundRim) groundRim.visible = false;
      }
      if (glbOutlineMesh) glbOutlineMesh.visible = !mirrorMode;

      // Non-boss grunts swap to a 1-draw-call ~220-tri martial silhouette inside the
      // 0.55x planar water reflection pass (saves ~99k tris in Sanctuary IV with 0 extra calls!).
      if (!isBoss && glbRoot) {
        glbRoot.visible = !mirrorMode;
        mirrorProxy.visible = mirrorMode;
        return;
      }

      for (let i = 0; i < glbBodyMeshes.length; i++) {
        const m = glbBodyMeshes[i];
        if (m.userData.isFace) {
          m.visible = !mirrorMode;
        } else if (m.userData.isMask) {
          m.visible = isBoss && currentBreak < 0.90 && !mirrorMode;
        } else if (m.userData.isRegalia) {
          m.visible = isBoss;
        } else {
          m.geometry = m.userData.liteGeo;
        }
      }
    },

    // Lock thrown victim's right wrist directly to hero's hand every rendered frame.
    lockToHeroHand(heroHandPos, swingForward, spinProgress, outPos) {
      tmpX.copy(swingForward).setY(0);
      if (tmpX.lengthSq() < 0.0001) tmpX.set(1, 0, 0);
      tmpX.normalize().negate();
      tmpZ.crossVectors(tmpX, UP).normalize();
      tmpMat.makeBasis(tmpX, UP, tmpZ);
      root.quaternion.setFromRotationMatrix(tmpMat);
      tmpTiltQ.setFromAxisAngle(tmpZ, -1.05 * spinProgress * spinProgress);
      root.quaternion.premultiply(tmpTiltQ);
      root.position.copy(outPos);
      root.updateMatrixWorld(true);

      this.getBoneWorldPos('R_Hand', tmpHand);
      root.position.x += heroHandPos.x + swingForward.x * 0.09 - tmpHand.x;
      root.position.y += heroHandPos.y + swingForward.y * 0.09 - tmpHand.y;
      root.position.z += heroHandPos.z + swingForward.z * 0.09 - tmpHand.z;
      outPos.copy(root.position);
      root.updateMatrixWorld(true);
    },

    update(dt, pos, prevPos, alpha, facing, floorY, optsUpdate = {}) {
      procTime += dt;
      procCycle += dt;
      currentHitFlash = Math.max(0, currentHitFlash - dt * 3.5);
      applyUniforms();

      if (!optsUpdate.lockedByThrow) {
        if (optsUpdate.snapPos) {
          tmpPos.copy(pos);
        } else {
          tmpPos.lerpVectors(prevPos, pos, alpha);
        }
        root.position.copy(tmpPos);

        tmpX.copy(facing).setY(0);
        if (tmpX.lengthSq() < 0.0001) tmpX.set(0, 0, 1);
        tmpX.normalize();
        tmpZ.crossVectors(tmpX, UP).normalize();
        tmpMat.makeBasis(tmpX, UP, tmpZ);
        tmpQuat.setFromRotationMatrix(tmpMat);
        root.quaternion.slerp(tmpQuat, optsUpdate.snapPos ? 1 : ease(14, dt));
      }

      if (mixer) {
        mixer.update(dt);
        // Gentle monsoon flutter on bone-parented sashes & wind ribbons even on GLB rigs.
        for (let i = 0; i < flowingStrips.length; i++) {
          flowingStrips[i].rotation.z = 0.10 + Math.sin(procTime * 5.8 + i * 1.9) * 0.14;
        }
      } else {
        applyProceduralBones(dt, Boolean(optsUpdate.snapPos));
      }

      // Subtle hunched breathing strain when enemy posture approaches break (65%->99%, zero HUD bars).
      if (!optsUpdate.lockedByThrow) {
        const hunchTarget = currentStrain > 0.02 && currentStrain < 1.0
          ? -currentStrain * 0.11 + Math.sin(procTime * 8.5) * currentStrain * 0.025
          : 0;
        bodyContainer.rotation.z += (hunchTarget - bodyContainer.rotation.z) * ease(12, dt);
      } else {
        bodyContainer.rotation.z = 0;
      }

      // Distant non-boss face LOD (>7.5m from camera): swap 7.3k face SkinnedMesh to 96-tri headCap.
      if (!isBoss && glbRoot && !mirrorMode) {
        const eyePos = look?.uniforms?.uEye?.value || look?.U?.uEye?.value;
        const farFace = eyePos ? root.position.distanceToSquared(eyePos) > 56.25 : false;
        for (let i = 0; i < glbBodyMeshes.length; i++) {
          const m = glbBodyMeshes[i];
          if (m.userData.isFace) m.visible = !farFace;
        }
        if (glbHeadCap) glbHeadCap.visible = farFace;
      }

      // Grounded soft feathered indigo contact shadow oval scaling cleanly with height above stone.
      const altitude = Math.max(0, root.position.y - floorY);
      const shadowScale = clamp(1.0 - altitude * 0.14, 0.25, 1.0) * scale;
      shadowDisc.visible = root.visible && !mirrorMode && altitude < 6.5;
      if (shadowDisc.visible) {
        shadowDisc.position.set(root.position.x, floorY + 0.025, root.position.z);
        shadowDisc.scale.setScalar(shadowScale);
        shadowMat.uniforms.uOpacity.value = 0.42 * clamp(1.0 - altitude * 0.16, 0.1, 1.0) * currentFade;
      }

      // Crisp starburst charge flare on striking fist/forearm (#E84A27 amber -> #FFF5D1 aim-lock flash!).
      if (currentTelegraph > 0.05 && root.visible && !mirrorMode) {
        this.getBoneWorldPos('R_Hand', tmpHand);
        glintMesh.visible = true;
        glintMesh.position.copy(tmpHand);
        glintMesh.rotation.y = procTime * 11.0;
        glintMesh.rotation.z = procTime * 7.5;
        const pulse = currentLocked > 0.5 ? 1.85 + Math.sin(procTime * 38) * 0.35 : 0.8 + currentTelegraph * 0.7;
        glintMesh.scale.setScalar(pulse);
        glintMat.color.copy(currentLocked > 0.5 ? lockColor : emberColor);
        glintMat.opacity = currentLocked > 0.5 ? 0.98 : 0.45 + currentTelegraph * 0.48;
      } else {
        glintMesh.visible = false;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Enemy Cast & Sanctuary Fairness Director: makeEnemies(scene, look, world)
// ---------------------------------------------------------------------------

export function makeEnemies(scene, look, world) {
  const MAX_POOL = 8;
  const pool = [];

  // Scratch vectors (zero per-frame allocations).
  const toHero = new THREE.Vector3();
  const slotPos = new THREE.Vector3();
  const sepVec = new THREE.Vector3();
  const moveDir = new THREE.Vector3();
  const stepVec = new THREE.Vector3();
  const widePerp = new THREE.Vector3();
  const strikePayload = {
    name: '',
    damage: 20,
    heavy: false,
    aerial: false,
    deflectPosture: 60,
  };

  // Encounter progression per sanctuary.
  const sanctuaryState = Object.create(null);
  let currentSanctuary = null;
  let attackStaggerTimer = 0;
  let nextEnemyId = 1;
  let rigBundle = null;

  // Kick off async GLB upgrade detection cleanly in background (exposed via enemies.ready).
  const readyPromise = loadSharedFighterRig('./warden-data.js', './warden-lite.js').then((bundle) => {
    if (bundle) {
      rigBundle = bundle;
      for (let i = 0; i < pool.length; i++) {
        for (const key of Object.keys(pool[i].visuals)) {
          pool[i].visuals[key].upgradeFromRig(bundle);
        }
      }
      return { loaded: true, source: 'warden-data.js', clips: bundle.clips.length };
    }
    return loadSharedFighterRig('./hero-data.js', './hero-lite.js').then((heroBundle) => {
      if (!heroBundle) return { loaded: false, source: 'fallback', clips: 0 };
      rigBundle = heroBundle;
      for (let i = 0; i < pool.length; i++) {
        for (const key of Object.keys(pool[i].visuals)) {
          pool[i].visuals[key].upgradeFromRig(heroBundle);
        }
      }
      return { loaded: true, source: 'hero-data.js', clips: heroBundle.clips.length };
    });
  });

  function sampleFloorY(x, y, z) {
    if (world && typeof world.sampleGround === 'function') {
      const g = world.sampleGround(x, y, z);
      if (g && Number.isFinite(g.y)) return g.y;
    }
    return 0;
  }

  function createEnemySlot(slotIdx) {
    return {
      slotIdx,
      id: `enemy-${slotIdx}`,
      kind: 'ash_runner',
      spec: ENEMY_SPECS.ash_runner,
      isBoss: false,
      active: false,
      alive: false,
      sanctuary: null,

      pos: new THREE.Vector3(),
      prevPos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      facing: new THREE.Vector3(0, 0, 1),
      mid: new THREE.Vector3(),
      floorY: 0,

      hp: 75,
      maxHp: 75,
      posture: 0,
      maxPosture: 70,
      postureHitAgo: 10,

      state: 'inactive',
      stateTimer: 0,
      restTimer: 1.0,
      staggerRemain: 0,
      proneRemain: 0,

      // Attack / Telegraph fields
      attack: null,
      attackHitIndex: 0,
      strikeDidHit: false,
      telegraphHeat: 0,
      telegraphLocked: false,
      aimDir: new THREE.Vector3(0, 0, 1),
      wideMiss: false,
      offscreenAttackCount: 0,

      // Archetype specific
      ironGuardUp: false,
      guardBreakCooldown: 0,
      perchFrom: new THREE.Vector3(),
      perchTo: new THREE.Vector3(),
      perchDur: 0.7,
      diveTarget: new THREE.Vector3(),
      perchCooldown: 2.0,

      // Throw / Bowling state
      throwFlightTimer: 0,
      throwIntendedHazard: null,
      bowledSet: new Set(),
      lockedByThrow: false,
      snapFrameFlag: false,

      // Orbit slot angle around hero
      orbitAngle: ((slotIdx % 4) - 1.5) * 0.82,
      orbitRadius: 4.8 + (slotIdx % 3) * 0.7,

      // Visual instances cached per archetype so switching kinds never allocates mid-fight!
      visuals: Object.create(null),
      visual: null,
    };
  }

  function ensureArchetypeVisual(enemy, kind) {
    if (!enemy.visuals[kind]) {
      const spec = ENEMY_SPECS[kind] || ENEMY_SPECS.ash_runner;
      const vis = createFighterVisual(scene, look, {
        archetype: kind,
        scale: spec.scale,
        palette: spec.palette,
        isBoss: false,
        hasGroundRim: kind === 'gale_leaper',
      });
      if (rigBundle) vis.upgradeFromRig(rigBundle);
      enemy.visuals[kind] = vis;
    }
    if (enemy.visual && enemy.visual !== enemy.visuals[kind]) {
      enemy.visual.show(false);
    }
    enemy.visual = enemy.visuals[kind];
  }

  // Pre-build pool upfront (zero runtime geometry/material creation during combat!).
  for (let i = 0; i < MAX_POOL; i++) {
    const e = createEnemySlot(i);
    ensureArchetypeVisual(e, 'ash_runner');
    pool.push(e);
  }

  function setState(enemy, nextState) {
    enemy.state = nextState;
    enemy.stateTimer = 0;
    if (nextState !== 'aim' && nextState !== 'dive_aim' && nextState !== 'strike' && nextState !== 'dive_strike') {
      enemy.telegraphHeat = 0;
      enemy.telegraphLocked = false;
      enemy.visual.setTelegraph(0, false);
      enemy.visual.setGroundRim(false, 0, 0, 0, 1, 0, false);
    }
    if (nextState !== 'stagger') {
      enemy.visual.setStaggerRing(false, enemy.pos, enemy.floorY, 0);
    }
  }

  function configureSpawn(enemy, kind, x, y, z, opts = {}) {
    const sanctuaryId = typeof opts === 'string' ? opts : (opts?.sanctuary || null);
    const cfgOpts = typeof opts === 'object' && opts ? opts : {};
    const spec = ENEMY_SPECS[kind] || ENEMY_SPECS.ash_runner;
    ensureArchetypeVisual(enemy, kind);

    const floorY = sampleFloorY(x, y + 1.5, z);
    const spawnY = Number.isFinite(y) ? Math.max(y, floorY) : floorY;

    enemy.id = `${kind}-${nextEnemyId++}`;
    enemy.kind = kind;
    enemy.spec = spec;
    enemy.active = true;
    enemy.alive = true;
    enemy.sanctuary = sanctuaryId || null;

    enemy.pos.set(x, spawnY, z);
    enemy.prevPos.copy(enemy.pos);
    enemy.vel.set(0, 0, 0);
    enemy.facing.set(0, 0, 1);
    enemy.mid.set(x, spawnY + 1.0, z);
    enemy.floorY = floorY;

    const customMaxHp = Number.isFinite(cfgOpts.maxHp) ? cfgOpts.maxHp : spec.maxHp;
    enemy.hp = customMaxHp;
    enemy.maxHp = customMaxHp;
    enemy.posture = 0;
    enemy.maxPosture = spec.maxPosture;
    enemy.postureHitAgo = 10;

    enemy.deflectOnly = Boolean(cfgOpts.deflectOnly);
    enemy.deflectToOpen = Boolean(cfgOpts.deflectToOpen);
    enemy.telegraphOverride = Number.isFinite(cfgOpts.telegraphSec) ? cfgOpts.telegraphSec : null;
    enemy.restMinOverride = Number.isFinite(cfgOpts.restMin) ? cfgOpts.restMin : null;
    enemy.restMaxOverride = Number.isFinite(cfgOpts.restMax) ? cfgOpts.restMax : null;

    enemy.restTimer = enemy.deflectOnly ? 0.45 : (0.8 + (enemy.slotIdx % 3) * 0.45);
    enemy.staggerRemain = 0;
    enemy.proneRemain = 0;
    enemy.attack = null;
    enemy.attackHitIndex = 0;
    enemy.strikeDidHit = false;
    enemy.telegraphHeat = 0;
    enemy.telegraphLocked = false;
    enemy.wideMiss = false;
    enemy.offscreenAttackCount = 0;

    enemy.ironGuardUp = Boolean(spec.hasIronGuard || enemy.deflectOnly || enemy.deflectToOpen);
    enemy.guardBreakCooldown = 0;
    enemy.perchCooldown = 1.6 + (enemy.slotIdx % 2) * 1.4;
    enemy.throwFlightTimer = 0;
    enemy.throwIntendedHazard = null;
    enemy.bowledSet.clear();
    enemy.lockedByThrow = false;
    enemy.snapFrameFlag = true;

    enemy.visual.setFade(1);
    enemy.visual.setHitFlash(0);
    enemy.visual.setTelegraph(0, false);
    enemy.visual.setGuardHighlight(enemy.ironGuardUp);
    enemy.visual.show(true);
    enemy.visual.snap('guard', 0);
    setState(enemy, 'orbit');
    return enemy;
  }

  function spawn(kind, x, y, z, opts = {}) {
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].active) {
        const spawnOpts = typeof opts === 'object' && opts ? { ...opts } : { sanctuary: opts };
        if (!spawnOpts.sanctuary) spawnOpts.sanctuary = currentSanctuary;
        return configureSpawn(pool[i], kind, x, y, z, spawnOpts);
      }
    }
    return null;
  }

  function spawnWave(sanctuaryId, waveList) {
    const cfg = SANCTUARY_ENCOUNTERS[sanctuaryId];
    if (!cfg) return;
    const count = waveList.length;
    for (let i = 0; i < count; i++) {
      const entry = waveList[i];
      const kind = typeof entry === 'string' ? entry : entry.kind;
      const entryOpts = typeof entry === 'string'
        ? { sanctuary: sanctuaryId }
        : { ...entry, sanctuary: sanctuaryId };
      if (count === 1) {
        // Center Sanctuary I's lone guardian directly along the courtyard sightline!
        spawn(kind, cfg.center[0], cfg.center[1], cfg.center[2] - 2.5, entryOpts);
      } else {
        const angle = ((i / Math.max(1, count)) - 0.5) * Math.PI * 1.15;
        const radius = Math.min(cfg.radius * 0.62, 6.8);
        const sx = cfg.center[0] + Math.sin(angle) * radius;
        const sz = cfg.center[2] - Math.cos(angle) * radius * 0.7;
        spawn(kind, sx, cfg.center[1], sz, entryOpts);
      }
    }
  }

  function startSanctuary(sanctuaryId, { force = false } = {}) {
    const cfg = SANCTUARY_ENCOUNTERS[sanctuaryId];
    if (!cfg) return false;
    currentSanctuary = sanctuaryId;

    let st = sanctuaryState[sanctuaryId];
    if (!st || force) {
      if (force) clear();
      st = {
        started: true,
        wave: 1,
        wave2Pending: false,
        wave2Timer: 0,
        cleared: false,
      };
      sanctuaryState[sanctuaryId] = st;
      spawnWave(sanctuaryId, cfg.wave1);
      return true;
    }
    return false;
  }

  function clear() {
    for (let i = 0; i < pool.length; i++) {
      const e = pool[i];
      e.active = false;
      e.alive = false;
      e.lockedByThrow = false;
      e.state = 'inactive';
      e.telegraphHeat = 0;
      e.visual.show(false);
    }
  }

  function reset() {
    clear();
    for (const key of Object.keys(sanctuaryState)) {
      delete sanctuaryState[key];
    }
    currentSanctuary = null;
    attackStaggerTimer = 0;
  }

  function countActiveAttackers() {
    let n = 0;
    for (let i = 0; i < pool.length; i++) {
      const e = pool[i];
      if (!e.alive) continue;
      const s = e.state;
      if (s === 'approach' || s === 'aim' || s === 'strike' || s === 'dive_aim' || s === 'dive_strike') {
        n++;
      }
    }
    return n;
  }

  function countAliveForSanctuary(sanctuaryId) {
    let n = 0;
    for (let i = 0; i < pool.length; i++) {
      const e = pool[i];
      if (e.alive && (!sanctuaryId || e.sanctuary === sanctuaryId)) n++;
    }
    return n;
  }

  function pickAttackFor(enemy) {
    const attacks = enemy.spec.attacks;
    if (enemy.kind === 'ash_runner') {
      return enemy.slotIdx % 2 === 0 && Math.random() < 0.55
        ? attacks.cross_hook
        : attacks.palm_lunge;
    }
    if (enemy.kind === 'bronze_warden') {
      return Math.random() < 0.55 ? attacks.overhead_slam : attacks.wide_sweep;
    }
    return attacks.gale_kick;
  }

  // Damage & Posture API called directly by combat.js
  function applyHit(enemy, {
    hpDamage = 0,
    postureDamage = 0,
    reactionClip = 'hit',
    knockbackDir = null,
    knockbackSpeed = 0,
    fromAngleDot = 1, // > 0 means strike hit enemy's front
    isFlyingKick = false,
    isExecution = false,
    isDeflect = false,
    ignoreGuard = false,
    stunDuration = 0,
    forceKill = false,
    sound = null,
  } = {}) {
    if (!enemy || !enemy.alive) return { hit: false, blocked: false, postureBroken: false, killed: false };

    // Sanctuary I Wave 1 Deflect-Only Guardian: ONLY a Deflect opens him!
    // Raw strikes clang harmlessly off his iron forearm guard (0 HP, 0 posture, dull clink)
    // and quickly bait his slow 1.28s crimson->gold telegraph so the player learns Deflect!
    if (
      enemy.deflectOnly &&
      !isDeflect &&
      !forceKill &&
      enemy.state !== 'stagger' &&
      enemy.state !== 'prone' &&
      enemy.state !== 'thrown' &&
      enemy.state !== 'grabbed'
    ) {
      enemy.visual.snap('blockG', 0.125);
      enemy.visual.setHitFlash(0.28);
      enemy.snapFrameFlag = true;
      enemy.restTimer = Math.min(enemy.restTimer, 0.22);
      sound?.play?.('strike_clink', { gain: 0.92 });
      return { hit: false, blocked: true, deflectOnlyBlock: true, postureBroken: false, killed: false };
    }

    // Sanctuary I Wave 2 Iron-Disciplined Ash-Runners (deflectToOpen): raw frontal strikes bounce
    // with 0 HP / 0 posture until broken by a Deflect, Vault Flying Kick, or Throw/Bowling!
    if (
      enemy.deflectToOpen &&
      enemy.ironGuardUp &&
      !isFlyingKick &&
      !isDeflect &&
      !ignoreGuard &&
      !forceKill &&
      enemy.state !== 'stagger' &&
      enemy.state !== 'prone' &&
      enemy.state !== 'thrown' &&
      enemy.state !== 'grabbed'
    ) {
      enemy.visual.snap('blockG', 0.125);
      enemy.visual.setHitFlash(0.25);
      enemy.snapFrameFlag = true;
      enemy.restTimer = Math.min(enemy.restTimer, 0.26);
      sound?.play?.('strike_clink', { gain: 0.88 });
      return { hit: false, blocked: true, deflectOnlyBlock: true, postureBroken: false, killed: false };
    }

    // Bronze-Warden frontal iron guard blocks standard frontal strikes (not Flying Kick, Deflect, or Bowling!).
    const isFrontal = fromAngleDot > -0.34; // ~110 deg frontal arc
    if (
      enemy.spec.hasIronGuard &&
      enemy.ironGuardUp &&
      isFrontal &&
      !isFlyingKick &&
      !isDeflect &&
      !ignoreGuard &&
      !forceKill &&
      enemy.state !== 'stagger' &&
      enemy.state !== 'prone' &&
      enemy.state !== 'thrown'
    ) {
      enemy.posture = Math.min(enemy.maxPosture - 1, enemy.posture + 12);
      enemy.postureHitAgo = 0;
      enemy.visual.snap('blockG', 0.125);
      enemy.visual.setHitFlash(0.45);
      enemy.snapFrameFlag = true;
      sound?.play?.('strike_clink', { gain: 0.85 });
      return { hit: false, blocked: true, postureBroken: false, killed: false };
    }

    // Flying Kick, Deflect, or Bowling shatters frontal iron guard!
    if ((enemy.spec.hasIronGuard || enemy.deflectToOpen || enemy.deflectOnly) && enemy.ironGuardUp && (isFlyingKick || isDeflect || ignoreGuard)) {
      enemy.ironGuardUp = false;
      enemy.guardBreakCooldown = enemy.deflectOnly ? 0.5 : (enemy.spec.guardCooldownSec || 3.4);
      enemy.visual.setGuardHighlight(false);
    }

    const mult = isExecution && enemy.state === 'stagger' ? 2.0 : 1.0;
    const finalHp = forceKill ? enemy.hp : hpDamage * mult;
    enemy.hp = Math.max(0, enemy.hp - finalHp);
    enemy.posture = Math.min(enemy.maxPosture, enemy.posture + postureDamage);
    enemy.postureHitAgo = 0;
    enemy.visual.setHitFlash(1.0);
    enemy.snapFrameFlag = true;

    if (enemy.hp <= 0) {
      enemy.alive = false;
      enemy.lockedByThrow = false;
      enemy.visual.snap('thrown', 0);
      setState(enemy, 'dead');
      if (knockbackDir && knockbackSpeed > 0) {
        enemy.vel.copy(knockbackDir).setY(0).normalize().multiplyScalar(knockbackSpeed * 0.75);
        enemy.vel.y = 2.6;
      }
      return { hit: true, blocked: false, postureBroken: false, killed: true };
    }

    const postureBroken = enemy.posture >= enemy.maxPosture && enemy.state !== 'stagger';
    if (postureBroken) {
      enemy.posture = enemy.maxPosture;
      enemy.staggerRemain = enemy.deflectOnly ? 3.2 : FAIRNESS.staggerDurationSec;
      enemy.ironGuardUp = false;
      enemy.visual.setGuardHighlight(false);
      enemy.vel.set(0, 0, 0);
      enemy.visual.snap('stagger', 0);
      setState(enemy, 'stagger');
      sound?.play?.('posture_break');
      return { hit: true, blocked: false, postureBroken: true, killed: false };
    }

    if (stunDuration > 0) {
      enemy.proneRemain = stunDuration;
      enemy.vel.set(0, 0, 0);
      enemy.visual.snap('stagger', 0);
      setState(enemy, 'prone');
      return { hit: true, blocked: false, postureBroken: false, killed: false };
    }

    if (!isDeflect) {
      // After taking a Counter Strike out of stagger, a deflectOnly guardian regains his iron stance cleanly.
      if (enemy.deflectOnly) {
        enemy.posture = 0;
        enemy.ironGuardUp = true;
        enemy.visual.setGuardHighlight(true);
      }
      enemy.visual.snap(reactionClip || 'hit', 0);
      setState(enemy, 'reel');
      if (knockbackDir && knockbackSpeed > 0) {
        enemy.vel.copy(knockbackDir).setY(0).normalize().multiplyScalar(knockbackSpeed);
      } else {
        enemy.vel.set(0, 0, 0);
      }
    }

    return { hit: true, blocked: false, postureBroken: false, killed: false };
  }

  function enterGrab(enemy) {
    enemy.lockedByThrow = true;
    enemy.vel.set(0, 0, 0);
    enemy.visual.snap('swung', 0);
    enemy.snapFrameFlag = true;
    setState(enemy, 'grabbed');
  }

  function enterThrownFlight(enemy, vx, vy, vz, intendedHazard = null) {
    enemy.lockedByThrow = false;
    enemy.vel.set(vx, vy, vz);
    enemy.throwFlightTimer = 1.6;
    enemy.throwIntendedHazard = intendedHazard;
    enemy.bowledSet.clear();
    enemy.bowledSet.add(enemy);
    enemy.visual.snap('thrown', 0);
    enemy.snapFrameFlag = true;
    setState(enemy, 'thrown');
  }

  function enterProneBowling(enemy, pushDir, dmg, postureDmg, getupSec) {
    const res = applyHit(enemy, {
      hpDamage: dmg,
      postureDamage: postureDmg,
      reactionClip: 'thrown',
      knockbackDir: pushDir,
      knockbackSpeed: 9.0,
      ignoreGuard: true,
    });
    if (!res.killed) {
      enemy.proneRemain = getupSec;
      enemy.visual.snap('thrown', 0);
      setState(enemy, 'prone');
    }
    return res;
  }

  function stepSingleEnemy(enemy, dt, ctx) {
    enemy.prevPos.copy(enemy.pos);
    enemy.stateTimer += dt;
    enemy.restTimer = Math.max(0, enemy.restTimer - dt);
    enemy.perchCooldown = Math.max(0, enemy.perchCooldown - dt);
    enemy.postureHitAgo += dt;

    if ((enemy.spec.hasIronGuard || enemy.deflectOnly || enemy.deflectToOpen) && !enemy.ironGuardUp && enemy.state !== 'stagger') {
      enemy.guardBreakCooldown -= dt;
      if (enemy.guardBreakCooldown <= 0) {
        enemy.ironGuardUp = true;
        enemy.visual.setGuardHighlight(true);
      }
    }

    // Vitality-coupled posture recovery after 2.2s calm (DESIGN_BIBLE.md Section 4.2).
    if (enemy.alive && enemy.state !== 'stagger' && enemy.posture > 0 && enemy.postureHitAgo >= FAIRNESS.postureDelaySec) {
      const rate = computePostureRecoveryRate(enemy.hp, enemy.maxHp);
      enemy.posture = Math.max(0, enemy.posture - rate * dt);
    }

    // Diegetic 65%->99% posture strain (POLISH_PLAYBOOK §2: hunched sway + progressive floor fracture ring).
    if (enemy.alive && enemy.state !== 'grabbed' && enemy.state !== 'thrown') {
      enemy.visual.setPostureStrain(
        enemy.maxPosture > 0 ? enemy.posture / enemy.maxPosture : 0,
        enemy.pos,
        enemy.floorY,
        enemy.state === 'stagger',
      );
    }

    if (enemy.state === 'dead') {
      enemy.vel.x *= Math.exp(-5 * dt);
      enemy.vel.z *= Math.exp(-5 * dt);
      enemy.vel.y -= 26 * dt;
      enemy.pos.addScaledVector(enemy.vel, dt);
      const fy = sampleFloorY(enemy.pos.x, enemy.pos.y + 0.8, enemy.pos.z);
      enemy.floorY = fy;
      if (enemy.pos.y < fy) {
        enemy.pos.y = fy;
        enemy.vel.y = 0;
      }
      const fade = clamp(1 - enemy.stateTimer / 0.85, 0, 1);
      enemy.visual.setFade(fade);
      if (enemy.stateTimer >= 0.85) {
        enemy.active = false;
        enemy.state = 'inactive';
        enemy.visual.show(false);
      }
      enemy.mid.set(enemy.pos.x, enemy.pos.y + 1.0, enemy.pos.z);
      return;
    }

    if (enemy.state === 'grabbed') {
      // Position and orientation are synchronized every frame by combat.js wrist lock.
      enemy.mid.set(enemy.pos.x, enemy.pos.y + 1.0, enemy.pos.z);
      return;
    }

    if (enemy.state === 'thrown') {
      enemy.throwFlightTimer -= dt;
      enemy.vel.y -= 18.0 * dt;

      const stepX = enemy.vel.x * dt;
      const stepZ = enemy.vel.z * dt;
      const hStep = Math.hypot(stepX, stepZ);

      // Block thrown flight against tall walls & locked bronze bell gates (y+1.45m ray clears 0.95m balustrades
      // for water ring-outs, and yields to unbroken jali/pillar hazards so combat.js breaks them!).
      if (hStep > 0.005 && world && typeof world.raycast === 'function') {
        moveDir.set(stepX / hStep, 0, stepZ / hStep);
        let nearBreakableHazard = false;
        const intended = enemy.throwIntendedHazard;
        if (intended && !intended.broken && (intended.kind === 'jali' || intended.kind === 'pillar') && intended.pos) {
          const hd = Math.hypot(enemy.pos.x - intended.pos.x, enemy.pos.z - intended.pos.z);
          if (hd <= (intended.radius || 1.2) + 1.55) nearBreakableHazard = true;
        }
        if (!nearBreakableHazard && typeof world.findHazard === 'function') {
          const probe = world.findHazard(enemy.pos, moveDir, 2.2);
          if (probe && !probe.broken && (probe.kind === 'jali' || probe.kind === 'pillar') && probe.pos) {
            const hd = Math.hypot(enemy.pos.x - probe.pos.x, enemy.pos.z - probe.pos.z);
            if (hd <= (probe.radius || 1.2) + 1.55) nearBreakableHazard = true;
          }
        }
        if (!nearBreakableHazard) {
          slotPos.set(enemy.pos.x, enemy.pos.y + 1.45, enemy.pos.z);
          const hitDist = world.raycast(slotPos, moveDir, hStep + 0.48);
          if (Number.isFinite(hitDist) && hitDist < hStep + 0.48) {
            const allow = Math.max(0, hitDist - 0.48);
            enemy.pos.x += moveDir.x * allow;
            enemy.pos.z += moveDir.z * allow;
            enemy.pos.y += enemy.vel.y * dt;
            if (typeof world.collideHorizontal === 'function') {
              world.collideHorizontal(enemy.pos, 0.42, 1.8);
            }
            enemy.vel.x = -moveDir.x * 3.2;
            enemy.vel.z = -moveDir.z * 3.2;
            enemy.vel.y = 1.0;
            enemy.floorY = sampleFloorY(enemy.pos.x, enemy.pos.y + 1.2, enemy.pos.z);
            enemy.mid.set(enemy.pos.x, enemy.pos.y + 1.0, enemy.pos.z);
            const wallDmg = enemy.deflectOnly || enemy.deflectToOpen ? 65 : 45;
            ctx.sound?.play?.('pillar_slam', { gain: 0.85 });
            applyHit(enemy, {
              hpDamage: wallDmg,
              postureDamage: 60,
              stunDuration: FAIRNESS.proneGetupSec,
              reactionClip: 'thrown',
              ignoreGuard: true,
              sound: ctx.sound,
            });
            return;
          }
        }
      }

      enemy.pos.x += stepX;
      enemy.pos.y += enemy.vel.y * dt;
      enemy.pos.z += stepZ;
      enemy.mid.set(enemy.pos.x, enemy.pos.y + 1.0, enemy.pos.z);
      enemy.floorY = sampleFloorY(enemy.pos.x, enemy.pos.y + 1.2, enemy.pos.z);
      // Environmental collisions (jali, pillar, ring-out, enemy bowling) are resolved in combat.js.
      if (enemy.pos.y <= enemy.floorY && enemy.vel.y < 0) {
        enemy.pos.y = enemy.floorY;
        enemy.vel.set(0, 0, 0);
        const floorDmg = enemy.deflectOnly || enemy.deflectToOpen ? 60 : 35;
        ctx.sound?.play?.('land_heavy', { gain: 0.8 });
        applyHit(enemy, {
          hpDamage: floorDmg,
          postureDamage: 45,
          stunDuration: FAIRNESS.proneGetupSec,
          reactionClip: 'thrown',
          ignoreGuard: true,
          sound: ctx.sound,
        });
      } else if (enemy.throwFlightTimer <= 0) {
        enemy.proneRemain = FAIRNESS.proneGetupSec;
        setState(enemy, 'prone');
      }
      return;
    }

    const heroPos = ctx.heroPos;
    toHero.subVectors(heroPos, enemy.pos);
    const flatDist = Math.hypot(toHero.x, toHero.z);
    const dyHero = heroPos.y - enemy.pos.y;

    if (enemy.state === 'stagger') {
      enemy.staggerRemain -= dt;
      enemy.vel.multiplyScalar(Math.exp(-10 * dt));
      enemy.visual.play('stagger', { rate: 1, fade: 0.08 });
      enemy.visual.setStaggerRing(true, enemy.pos, enemy.floorY, enemy.staggerRemain / FAIRNESS.staggerDurationSec);
      if (enemy.staggerRemain <= 0) {
        enemy.posture = enemy.maxPosture * 0.45;
        setState(enemy, 'orbit');
        enemy.restTimer = 0.65;
      }
    } else if (enemy.state === 'prone') {
      enemy.proneRemain -= dt;
      enemy.vel.multiplyScalar(Math.exp(-8 * dt));
      enemy.visual.play(enemy.proneRemain < 0.55 ? 'getup' : 'thrown', { rate: 1, fade: 0.1 });
      if (enemy.proneRemain <= 0) {
        setState(enemy, 'orbit');
        enemy.restTimer = 0.6;
      }
    } else if (enemy.state === 'reel') {
      enemy.vel.multiplyScalar(Math.exp(-9 * dt));
      if (enemy.stateTimer >= 0.42) {
        setState(enemy, 'orbit');
        enemy.restTimer = Math.max(enemy.restTimer, 0.35);
      }
    } else if (enemy.state === 'perch_leap') {
      const k = clamp(enemy.stateTimer / enemy.perchDur, 0, 1);
      enemy.pos.lerpVectors(enemy.perchFrom, enemy.perchTo, k);
      const arcH = Math.max(2.6, Math.abs(enemy.perchTo.y - enemy.perchFrom.y) * 0.5 + 1.8);
      enemy.pos.y += 4 * arcH * k * (1 - k);
      enemy.visual.play('leap', { rate: 1, fade: 0.08 });
      if (flatDist > 0.2) {
        enemy.facing.lerp(moveDir.set(toHero.x / flatDist, 0, toHero.z / flatDist), ease(8, dt)).normalize();
      }
      if (k >= 1) {
        enemy.pos.copy(enemy.perchTo);
        enemy.attack = enemy.spec.attacks.aerial_dive;
        enemy.strikeDidHit = false;
        enemy.diveTarget.copy(heroPos);
        ctx.sound?.play?.('enemy_warn', { gain: 0.9, high: true });
        setState(enemy, 'dive_aim');
      }
      enemy.floorY = sampleFloorY(enemy.pos.x, enemy.pos.y + 0.8, enemy.pos.z);
      enemy.mid.set(enemy.pos.x, enemy.pos.y + 1.0, enemy.pos.z);
      return;
    } else if (enemy.state === 'dive_aim') {
      const T = enemy.attack.telegraphSec;
      const locked = enemy.stateTimer >= T - enemy.spec.lockSec;
      if (!locked) {
        enemy.diveTarget.copy(heroPos);
        enemy.diveTarget.y = sampleFloorY(heroPos.x, heroPos.y + 1.0, heroPos.z);
      }
      if (flatDist > 0.2) {
        enemy.facing.lerp(moveDir.set(toHero.x / flatDist, 0, toHero.z / flatDist), ease(12, dt)).normalize();
      }
      enemy.telegraphHeat = clamp(enemy.stateTimer / T, 0, 1);
      enemy.telegraphLocked = locked;
      enemy.visual.setTelegraph(enemy.telegraphHeat, locked);
      enemy.visual.setGroundRim(true, enemy.diveTarget.x, enemy.diveTarget.y, enemy.diveTarget.z, enemy.spec.diveRadius, enemy.telegraphHeat, locked);
      enemy.visual.play('aim', { rate: 1, fade: 0.08 });

      if (enemy.stateTimer >= T) {
        enemy.perchFrom.copy(enemy.pos);
        const dist = enemy.pos.distanceTo(enemy.diveTarget);
        enemy.perchDur = clamp(dist / enemy.spec.diveSpeed, 0.24, 0.55);
        setState(enemy, 'dive_strike');
        enemy.telegraphHeat = 1.0;
        enemy.telegraphLocked = true;
        enemy.visual.setTelegraph(1.0, true);
        ctx.sound?.play?.('swing', { gain: 0.85 });
      }
      enemy.mid.set(enemy.pos.x, enemy.pos.y + 1.0, enemy.pos.z);
      return;
    } else if (enemy.state === 'dive_strike') {
      const k = clamp(enemy.stateTimer / enemy.perchDur, 0, 1);
      enemy.pos.lerpVectors(enemy.perchFrom, enemy.diveTarget, k);
      enemy.visual.play('dive', { rate: 1.1, fade: 0.06 });
      enemy.visual.setGroundRim(true, enemy.diveTarget.x, enemy.diveTarget.y, enemy.diveTarget.z, enemy.spec.diveRadius, 1.0, true);

      // Check anti-air deflect or landing impact during final 35% of dive.
      const distToHero = Math.hypot(heroPos.x - enemy.pos.x, heroPos.z - enemy.pos.z);
      const yDiff = Math.abs(heroPos.y - enemy.pos.y);
      if (!enemy.strikeDidHit && k >= 0.68 && distToHero <= enemy.spec.diveRadius + 0.35 && yDiff < 2.2) {
        enemy.strikeDidHit = true;
        ctx.combat?.onEnemyStrikeHit?.(enemy, enemy.attack);
      }

      if (k >= 1 && enemy.state === 'dive_strike') {
        enemy.pos.copy(enemy.diveTarget);
        enemy.visual.setGroundRim(false, 0, 0, 0, 1, 0, false);
        ctx.sound?.play?.('land_heavy', { gain: 0.65 });
        enemy.perchCooldown = 5.5;
        enemy.restTimer = enemy.spec.restMin + Math.random() * (enemy.spec.restMax - enemy.spec.restMin);
        setState(enemy, 'recover');
      }
      enemy.floorY = sampleFloorY(enemy.pos.x, enemy.pos.y + 0.8, enemy.pos.z);
      enemy.mid.set(enemy.pos.x, enemy.pos.y + 1.0, enemy.pos.z);
      return;
    } else if (enemy.state === 'orbit') {
      // Shift radial waiting slots toward the camera's side-angle so fighters stay readable.
      const camYaw = ctx.camYaw ?? 0;
      const sideBias = enemy.orbitAngle + Math.sin(enemy.stateTimer * 0.5 + enemy.slotIdx * 1.7) * 0.28;
      const worldAngle = camYaw + Math.PI + sideBias;
      slotPos.set(
        heroPos.x + Math.sin(worldAngle) * enemy.orbitRadius,
        enemy.pos.y,
        heroPos.z + Math.cos(worldAngle) * enemy.orbitRadius,
      );

      moveDir.subVectors(slotPos, enemy.pos).setY(0);
      const slotDist = moveDir.length();
      if (slotDist > 0.35) {
        moveDir.divideScalar(slotDist);
        const speed = Math.min(enemy.spec.moveSpeed * 0.72, slotDist * 2.2);
        enemy.vel.x = damp(enemy.vel.x, moveDir.x * speed, 8, dt);
        enemy.vel.z = damp(enemy.vel.z, moveDir.z * speed, 8, dt);
        enemy.visual.play('walk', { rate: 1.0, fade: 0.14 });
      } else {
        enemy.vel.x = damp(enemy.vel.x, 0, 10, dt);
        enemy.vel.z = damp(enemy.vel.z, 0, 10, dt);
        enemy.visual.play('guard', { rate: 1.0, fade: 0.14 });
      }

      if (flatDist > 0.2) {
        enemy.facing.lerp(stepVec.set(toHero.x / flatDist, 0, toHero.z / flatDist), ease(10, dt)).normalize();
      }

      // Check Fairness Director attack token eligibility.
      const cfg = SANCTUARY_ENCOUNTERS[enemy.sanctuary || currentSanctuary];
      const maxActive = cfg ? cfg.maxActive : 2;
      if (
        enemy.restTimer <= 0 &&
        attackStaggerTimer <= 0 &&
        flatDist < FAIRNESS.engageRadius &&
        Math.abs(dyHero) < 7.0 &&
        countActiveAttackers() < maxActive
      ) {
        attackStaggerTimer = FAIRNESS.attackStaggerSec;

        // Gale-Leaper prefers vaulting onto a sanctuary perch for aerial dive-pounce!
        const perches = cfg?.perches || [];
        if (enemy.spec.canPerch && enemy.perchCooldown <= 0 && perches.length > 0 && Math.random() < 0.65) {
          const p = perches[Math.floor(Math.random() * perches.length)];
          enemy.perchFrom.copy(enemy.pos);
          enemy.perchTo.set(p[0], p[1], p[2]);
          enemy.perchDur = clamp(enemy.pos.distanceTo(enemy.perchTo) / 14.0, 0.45, 0.85);
          ctx.sound?.play?.('vault_whoosh', { gain: 0.65 });
          setState(enemy, 'perch_leap');
        } else {
          enemy.attack = pickAttackFor(enemy);
          enemy.attackHitIndex = 0;
          enemy.strikeDidHit = false;
          setState(enemy, 'approach');
        }
      }
    } else if (enemy.state === 'approach') {
      if (flatDist > 0.1) {
        moveDir.set(toHero.x / flatDist, 0, toHero.z / flatDist);
        enemy.facing.lerp(moveDir, ease(12, dt)).normalize();
        enemy.vel.x = damp(enemy.vel.x, moveDir.x * enemy.spec.moveSpeed, 10, dt);
        enemy.vel.z = damp(enemy.vel.z, moveDir.z * enemy.spec.moveSpeed, 10, dt);
        enemy.visual.play('run', { rate: 1.1, fade: 0.1 });
      }

      if (flatDist <= enemy.spec.attackReach + 1.15 || enemy.stateTimer > 1.8) {
        const isVisible = !ctx.warn || typeof ctx.warn.inView !== 'function' || ctx.warn.inView(enemy.mid, 0.92);
        // BioShock off-screen fairness rule: first off-screen strike arcs wide as a readable warning.
        enemy.wideMiss = !isVisible && enemy.offscreenAttackCount === 0;
        if (!isVisible) enemy.offscreenAttackCount++;

        enemy.aimDir.copy(enemy.facing);
        ctx.sound?.play?.('enemy_warn', { gain: 0.72 });
        setState(enemy, 'aim');
      }
    } else if (enemy.state === 'aim') {
      const atk = enemy.attack;
      const baseT = enemy.telegraphOverride || atk.telegraphSec;
      const T = enemy.attackHitIndex === 0 ? baseT : (atk.followupSec || enemy.spec.followupTelegraphSec);
      const lockWin = enemy.deflectOnly ? 0.34 : enemy.spec.lockSec;
      const locked = enemy.stateTimer >= T - lockWin;

      enemy.vel.x = damp(enemy.vel.x, 0, 12, dt);
      enemy.vel.z = damp(enemy.vel.z, 0, 12, dt);

      if (!locked && flatDist > 0.15) {
        enemy.aimDir.set(toHero.x / flatDist, 0, toHero.z / flatDist);
        if (enemy.wideMiss) {
          // Bias aim wide so first off-screen blow cleanly whistles past Kavi.
          widePerp.set(-enemy.aimDir.z, 0, enemy.aimDir.x);
          enemy.aimDir.addScaledVector(widePerp, FAIRNESS.bioshockWideOffset / Math.max(2.0, flatDist)).normalize();
        }
        enemy.facing.lerp(enemy.aimDir, ease(14, dt)).normalize();
      }

      enemy.telegraphHeat = clamp(enemy.stateTimer / T, 0, 1);
      enemy.telegraphLocked = locked;
      enemy.visual.setTelegraph(enemy.telegraphHeat, locked);
      enemy.visual.play('aim', { rate: 1, fade: 0.08 });

      if (enemy.stateTimer >= T) {
        enemy.strikeDidHit = false;
        const lungeDist = Math.max(0, Math.min(3.2, flatDist - 1.15));
        const lungeSpeed = Math.min(enemy.spec.lungeSpeed, lungeDist / Math.max(0.12, enemy.spec.hitAt));
        enemy.vel.copy(enemy.aimDir).multiplyScalar(lungeSpeed);
        const clip = enemy.attackHitIndex === 0 ? atk.clip : (atk.secondClip || atk.clip);
        enemy.visual.snap(clip, 0);
        ctx.sound?.play?.('swing', { gain: 0.75 });
        setState(enemy, 'strike');
        enemy.telegraphHeat = 1.0;
        enemy.telegraphLocked = true;
        enemy.visual.setTelegraph(1.0, true);
      }
    } else if (enemy.state === 'strike') {
      enemy.vel.x = damp(enemy.vel.x, 0, 9, dt);
      enemy.vel.z = damp(enemy.vel.z, 0, 9, dt);

      if (!enemy.strikeDidHit && enemy.stateTimer >= enemy.spec.hitAt) {
        enemy.strikeDidHit = true;
        if (!enemy.wideMiss && flatDist <= enemy.spec.attackReach + 0.55 && Math.abs(dyHero) < 2.2) {
          const hitDmg = enemy.attackHitIndex === 0 ? enemy.attack.damage : (enemy.attack.secondDamage || enemy.attack.damage);
          strikePayload.name = enemy.attack.name;
          strikePayload.damage = hitDmg;
          strikePayload.heavy = Boolean(enemy.attack.heavy);
          strikePayload.aerial = Boolean(enemy.attack.aerial);
          strikePayload.deflectPosture = enemy.attack.deflectPosture || 60;
          ctx.combat?.onEnemyStrikeHit?.(enemy, strikePayload);
        }
      }

      if (enemy.stateTimer >= enemy.spec.strikeDur && enemy.state === 'strike') {
        enemy.attackHitIndex++;
        if (enemy.attackHitIndex < (enemy.attack?.hits || 1)) {
          enemy.wideMiss = false;
          setState(enemy, 'aim');
        } else {
          const rMin = enemy.restMinOverride ?? enemy.spec.restMin;
          const rMax = enemy.restMaxOverride ?? enemy.spec.restMax;
          enemy.restTimer = rMin + Math.random() * (rMax - rMin);
          setState(enemy, 'recover');
        }
      }
    } else if (enemy.state === 'recover') {
      enemy.vel.x = damp(enemy.vel.x, 0, 10, dt);
      enemy.vel.z = damp(enemy.vel.z, 0, 10, dt);
      enemy.visual.play('guard', { rate: 1, fade: 0.12 });
      if (enemy.stateTimer >= 0.55) {
        setState(enemy, 'orbit');
      }
    }

    // Actor-to-actor soft separation so fighters never overlap into a single clump.
    sepVec.set(0, 0, 0);
    for (let j = 0; j < pool.length; j++) {
      const other = pool[j];
      if (other === enemy || !other.alive || other.state === 'grabbed' || other.state === 'thrown') continue;
      const dx = enemy.pos.x - other.pos.x;
      const dz = enemy.pos.z - other.pos.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > 0.0001 && distSq < FAIRNESS.sepRadius * FAIRNESS.sepRadius) {
        const d = Math.sqrt(distSq);
        const push = (FAIRNESS.sepRadius - d) * 4.5;
        sepVec.x += (dx / d) * push;
        sepVec.z += (dz / d) * push;
      }
    }

    enemy.pos.x += (enemy.vel.x + sepVec.x) * dt;
    enemy.pos.z += (enemy.vel.z + sepVec.z) * dt;

    // Horizontal wall/pillar collision & clean floor grounding (zero root-motion sliding).
    if (world && typeof world.collideHorizontal === 'function') {
      world.collideHorizontal(enemy.pos, 0.38, 1.8);
    }
    const ground = world && typeof world.sampleGround === 'function'
      ? world.sampleGround(enemy.pos.x, enemy.pos.y + 1.2, enemy.pos.z)
      : { y: 0, surface: 'stone' };
    enemy.floorY = Number.isFinite(ground?.y) ? ground.y : 0;

    // Keep grounded enemies on walkable stone (never walk casually into void/deep pools).
    if (ground && ground.surface === 'void') {
      enemy.pos.x = enemy.prevPos.x;
      enemy.pos.z = enemy.prevPos.z;
    } else {
      enemy.pos.y = damp(enemy.pos.y, enemy.floorY, 22, dt);
    }
    enemy.mid.set(enemy.pos.x, enemy.pos.y + 1.0, enemy.pos.z);
  }

  function step(dt, ctx) {
    attackStaggerTimer = Math.max(0, attackStaggerTimer - dt);

    // Auto-start sanctuary encounter when hero enters Sanctuary I-IV combat zone.
    const sancId = ctx.sanctuaryId || (world?.sanctuaryAt ? world.sanctuaryAt(ctx.heroPos) : null);
    if (sancId && SANCTUARY_ENCOUNTERS[sancId] && !sanctuaryState[sancId]) {
      const cfg = SANCTUARY_ENCOUNTERS[sancId];
      const distToArena = Math.hypot(ctx.heroPos.x - cfg.center[0], ctx.heroPos.z - cfg.center[2]);
      if (distToArena <= cfg.radius + 10.0) {
        startSanctuary(sancId);
      }
    }

    // Wave 2 trigger (<= 1 alive, 1.5s dramatic pause) & Sanctuary clear detection.
    if (currentSanctuary && sanctuaryState[currentSanctuary]) {
      const st = sanctuaryState[currentSanctuary];
      const cfg = SANCTUARY_ENCOUNTERS[currentSanctuary];
      const aliveCount = countAliveForSanctuary(currentSanctuary);

      const wave2Threshold = cfg.wave1.length <= 1 ? 0 : 1;
      if (st.wave === 1 && !st.wave2Pending && aliveCount <= wave2Threshold) {
        st.wave2Pending = true;
        st.wave2Timer = cfg.wave2Delay;
      }
      if (st.wave2Pending) {
        st.wave2Timer -= dt;
        if (st.wave2Timer <= 0) {
          st.wave2Pending = false;
          st.wave = 2;
          spawnWave(currentSanctuary, cfg.wave2);
        }
      } else if (st.wave === 2 && !st.cleared && aliveCount === 0) {
        st.cleared = true;
      }
    }

    for (let i = 0; i < pool.length; i++) {
      if (pool[i].active) {
        stepSingleEnemy(pool[i], dt, ctx);
      }
    }
  }

  function draw(dt, alpha) {
    for (let i = 0; i < pool.length; i++) {
      const e = pool[i];
      if (!e.active) continue;
      e.visual.update(dt, e.pos, e.prevPos, alpha, e.facing, e.floorY, {
        lockedByThrow: e.lockedByThrow,
        snapPos: e.snapFrameFlag,
      });
      e.snapFrameFlag = false;
    }
  }

  function setMirrorMode(on) {
    for (let i = 0; i < pool.length; i++) {
      const e = pool[i];
      if (e.visual) e.visual.setMirrorMode(on);
    }
  }

  function getAlive(outList = []) {
    outList.length = 0;
    for (let i = 0; i < pool.length; i++) {
      if (pool[i].alive) outList.push(pool[i]);
    }
    return outList;
  }

  function getThrown(outList = []) {
    outList.length = 0;
    for (let i = 0; i < pool.length; i++) {
      if (pool[i].alive && pool[i].state === 'thrown') outList.push(pool[i]);
    }
    return outList;
  }

  function getTelemetry() {
    const list = [];
    for (let i = 0; i < pool.length; i++) {
      const e = pool[i];
      if (!e.active) continue;
      list.push({
        id: e.id,
        kind: e.kind,
        x: +e.pos.x.toFixed(2),
        y: +e.pos.y.toFixed(2),
        z: +e.pos.z.toFixed(2),
        hp: Math.round(e.hp),
        posture: Math.round(e.posture),
        state: e.state,
        telegraphHeat: +e.telegraphHeat.toFixed(2),
        alive: e.alive,
        deflectOnly: Boolean(e.deflectOnly),
        ironGuardUp: Boolean(e.ironGuardUp),
      });
    }
    return list;
  }

  function getWarmMeshes() {
    const meshes = [];
    const kinds = ['ash_runner', 'bronze_warden', 'gale_leaper'];
    for (let i = 0; i < pool.length; i++) {
      const e = pool[i];
      for (let k = 0; k < kinds.length; k++) {
        ensureArchetypeVisual(e, kinds[k]);
        e.visual.show(false);
      }
      for (let k = 0; k < kinds.length; k++) {
        const v = e.visuals[kinds[k]];
        if (v) meshes.push(v.root);
      }
    }
    return meshes;
  }

  return {
    ready: readyPromise,
    specs: ENEMY_SPECS,
    encounters: SANCTUARY_ENCOUNTERS,
    pool,
    spawn,
    startSanctuary,
    clear,
    reset,
    step,
    draw,
    applyHit,
    enterGrab,
    enterThrownFlight,
    enterProneBowling,
    setMirrorMode,
    getAlive,
    getThrown,
    getWarmMeshes,
    getTelemetry,
    countActiveAttackers,
    isSanctuaryCleared(sanctuaryId) {
      return Boolean(sanctuaryState[sanctuaryId]?.cleared);
    },
    getActiveCount() {
      let n = 0;
      for (let i = 0; i < pool.length; i++) {
        if (pool[i].alive) n++;
      }
      return n;
    },
  };
}
