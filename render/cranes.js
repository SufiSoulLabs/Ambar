// 140 instanced articulated white cranes (#F8F3E8) with flapping wing vertex animation:
// circling quietly over Sanctuary III Gorge during play, and erupting skyward from every
// stepwell terrace during the Fifth Bell dawn climax while parting >= 3.0 m clear of lens & hero.

import * as THREE from 'three';
import { COLORS, COMMON_GLSL } from './look.js';

export const CRANE_COUNT = 140;
const GORGE_CIRCLERS = 36;

// Launch terraces across Sanctuaries I-V for the Fifth Bell dawn eruption.
const TERRACE_ORIGINS = [
  [0, 6.5, -26, 18],    // Sanctuary I Chand Baori
  [0, 13.5, -122, 16],  // Sanctuary II Hall of Jali Screens
  [0, 29.5, -252, 18],  // Sanctuary III Gorge Overlook
  [0, 29.5, -312, 22],  // Sanctuary IV Mirror Court
  [0, 57.5, -424, 22],  // Sanctuary V Great Bell Summit
];

function buildCraneGeometry() {
  const pos = [];
  const wing = [];
  const tip = []; // 0 = white plumage, 1 = dark primary wingtip / beak accent

  const pushTri = (a, b, c) => {
    for (const pt of [a, b, c]) {
      pos.push(pt[0], pt[1], pt[2]);
      wing.push(pt[3]);
      tip.push(pt[4]);
    }
  };

  // Forward is +X, wing span is +/-Z, vertical is +Y (metres, ~1.55 m wingspan).
  // Articulated two-segment swept crane wings on both sides.
  for (const s of [1, -1]) {
    // Inner wing (shoulder -> wrist)
    pushTri([0.16, 0.02, 0.04 * s, 0.0, 0.0], [0.20, 0.04, 0.44 * s, 0.45, 0.0], [-0.14, 0.0, 0.05 * s, 0.0, 0.0]);
    pushTri([0.20, 0.04, 0.44 * s, 0.45, 0.0], [-0.12, 0.01, 0.38 * s, 0.42, 0.15], [-0.14, 0.0, 0.05 * s, 0.0, 0.0]);
    // Outer primary wing (wrist -> swept dark wingtip)
    pushTri([0.20, 0.04, 0.44 * s, 0.45, 0.0], [-0.08, 0.02, 0.96 * s, 1.0, 1.0], [-0.12, 0.01, 0.38 * s, 0.42, 0.25]);
    pushTri([-0.08, 0.02, 0.96 * s, 1.0, 1.0], [-0.26, 0.0, 0.72 * s, 0.80, 0.90], [-0.12, 0.01, 0.38 * s, 0.42, 0.25]);
  }

  // Slender torso.
  pushTri([0.24, 0.02, 0.0, 0.0, 0.0], [-0.16, 0.03, 0.06, 0.0, 0.0], [-0.16, 0.03, -0.06, 0.0, 0.0]);
  pushTri([0.24, 0.02, 0.0, 0.0, 0.0], [-0.24, 0.0, 0.0, 0.0, 0.0], [-0.16, 0.03, 0.06, 0.0, 0.0]);
  pushTri([0.24, 0.02, 0.0, 0.0, 0.0], [-0.16, 0.03, -0.06, 0.0, 0.0], [-0.24, 0.0, 0.0, 0.0, 0.0]);

  // Graceful outstretched neck & beak.
  pushTri([0.56, 0.05, 0.0, 0.0, 0.0], [0.22, 0.03, 0.035, 0.0, 0.0], [0.22, 0.03, -0.035, 0.0, 0.0]);
  pushTri([0.74, 0.04, 0.0, 0.0, 1.0], [0.54, 0.06, 0.022, 0.0, 0.4], [0.54, 0.06, -0.022, 0.0, 0.4]);

  // Tail fan & long trailing crane legs.
  pushTri([-0.20, 0.01, 0.0, 0.0, 0.0], [-0.40, 0.0, 0.11, 0.0, 0.2], [-0.40, 0.0, -0.11, 0.0, 0.2]);
  pushTri([-0.18, -0.01, 0.02, 0.0, 0.6], [-0.58, -0.04, 0.04, 0.0, 0.9], [-0.58, -0.04, 0.01, 0.0, 0.9]);
  pushTri([-0.18, -0.01, -0.02, 0.0, 0.6], [-0.58, -0.04, -0.01, 0.0, 0.9], [-0.58, -0.04, -0.04, 0.0, 0.9]);

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1));
  geo.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));

  // Deterministic per-crane instance attributes.
  let s = 42069;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const aOrigin = new Float32Array(CRANE_COUNT * 4); // xyz origin, w = 1 if Gorge ambient circler
  const aOrbit = new Float32Array(CRANE_COUNT * 4);  // radius, speed, phase, riseSpeed
  const aSeed = new Float32Array(CRANE_COUNT * 3);   // scale, delay, flapRate

  for (let i = 0; i < CRANE_COUNT; i++) {
    const isCircler = i < GORGE_CIRCLERS;
    const tIdx = i % TERRACE_ORIGINS.length;
    const ter = TERRACE_ORIGINS[tIdx];
    const ang = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand()) * ter[3];

    if (isCircler) {
      aOrigin[i * 4 + 0] = (rand() - 0.5) * 16;
      aOrigin[i * 4 + 1] = 36 + rand() * 20;
      aOrigin[i * 4 + 2] = -210 + (rand() - 0.5) * 44;
      aOrigin[i * 4 + 3] = 1.0;
      aOrbit[i * 4 + 0] = 26 + rand() * 38;
      aOrbit[i * 4 + 1] = (0.14 + rand() * 0.14) * (i % 2 === 0 ? 1 : -1);
      aOrbit[i * 4 + 2] = rand() * Math.PI * 2;
      aOrbit[i * 4 + 3] = 5.5 + rand() * 4.5;
    } else {
      aOrigin[i * 4 + 0] = ter[0] + Math.cos(ang) * rad;
      aOrigin[i * 4 + 1] = ter[1] + rand() * 4.0;
      aOrigin[i * 4 + 2] = ter[2] + Math.sin(ang) * rad;
      aOrigin[i * 4 + 3] = 0.0;
      aOrbit[i * 4 + 0] = 10 + rand() * 34;
      aOrbit[i * 4 + 1] = (0.28 + rand() * 0.24) * (i % 2 === 0 ? 1 : -1);
      aOrbit[i * 4 + 2] = ang;
      aOrbit[i * 4 + 3] = 7.2 + rand() * 6.5;
    }

    aSeed[i * 3 + 0] = 0.85 + rand() * 0.42;
    aSeed[i * 3 + 1] = rand() * 2.4;
    aSeed[i * 3 + 2] = 5.8 + rand() * 2.4;
  }

  geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(aOrigin, 4));
  geo.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(aOrbit, 4));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSeed, 3));
  geo.instanceCount = CRANE_COUNT;
  return geo;
}

export function makeCranes(scene, look) {
  const geo = buildCraneGeometry();
  const craneWhite = COLORS.craneWhite;

  const uniforms = {
    ...look.uniforms,
    uEruptStart: { value: -999 },
    uEruptActive: { value: 0 },
    uCraneWhite: { value: new THREE.Vector3(craneWhite[0], craneWhite[1], craneWhite[2]) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPart;
      uniform float uEruptStart;
      uniform float uEruptActive;
      uniform vec3 uEye;
      uniform vec3 uHeroPos;

      attribute float aWing;
      attribute float aTip;
      attribute vec4 aOrigin;
      attribute vec4 aOrbit;
      attribute vec3 aSeed;

      varying float vWing;
      varying float vTip;
      varying vec3 vW;

      vec3 cranePath(float t, float eruptAge) {
        float ang = aOrbit.z + t * aOrbit.y;
        float radius = aOrbit.x + eruptAge * 2.8;
        vec3 p = aOrigin.xyz + vec3(cos(ang) * radius, 0.0, sin(ang) * radius);
        p.y += sin(t * 0.85 + aOrbit.z * 3.0) * 1.4;
        if (eruptAge > 0.0) {
          float climb = eruptAge * aOrbit.w + 0.12 * eruptAge * eruptAge;
          p.y += climb;
          p.z += eruptAge * 2.2;
        }
        return p;
      }

      // Keeps every crane >= 3.0 m clear of both camera lens and hero (uPart parting law).
      vec3 partClear(vec3 p, vec3 obstacle, float minClear) {
        vec3 delta = p - obstacle;
        float d = length(delta);
        if (d < minClear + 1.2) {
          vec3 pushDir = d > 0.001 ? delta / d : vec3(0.0, 1.0, 0.0);
          float pushAmt = smoothstep(minClear + 1.2, minClear * 0.6, d) * (minClear + 0.6 - d);
          p += pushDir * max(0.0, pushAmt) * uPart;
        }
        return p;
      }

      void main() {
        vWing = aWing;
        vTip = aTip;

        float isCircler = aOrigin.w;
        float eruptAge = uEruptActive > 0.5 ? max(0.0, uTime - uEruptStart - aSeed.y) : 0.0;
        float visibleWeight = isCircler;
        if (uEruptActive > 0.5) {
          float riseFade = smoothstep(0.0, 0.55, eruptAge);
          visibleWeight = max(visibleWeight, riseFade);
        }

        if (visibleWeight < 0.01) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        vec3 c0 = cranePath(uTime, eruptAge);
        vec3 c1 = cranePath(uTime + 0.08, eruptAge > 0.0 ? eruptAge + 0.08 : 0.0);

        // Enforce >= 3.0 m clearance from both camera lens and Kavi.
        c0 = partClear(c0, uEye, 3.0);
        c0 = partClear(c0, uHeroPos + vec3(0.0, 1.1, 0.0), 3.0);

        float distEye = length(c0 - uEye);
        float distHero = length(c0 - (uHeroPos + vec3(0.0, 1.1, 0.0)));
        float clearScale = smoothstep(2.95, 3.35, min(distEye, distHero));
        float distBoost = max(1.0, distEye * 0.012);
        float scale = aSeed.x * visibleWeight * clearScale * min(2.4, distBoost);

        if (scale < 0.02) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        vec3 fwd = normalize(c1 - c0 + vec3(1e-4, 0.0, 0.0));
        vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)) + vec3(0.0, 0.0, 1e-4));
        vec3 up = cross(right, fwd);

        // Natural crane flap cycle with periodic gliding pauses during circling.
        float flapSpeed = aSeed.z * (eruptAge > 0.0 && eruptAge < 3.5 ? 1.45 : 1.0);
        float soarMask = eruptAge > 0.0 ? 1.0 : (0.35 + 0.65 * smoothstep(-0.2, 0.4, sin(uTime * 0.45 + aOrbit.z * 5.0)));
        float beat = sin(uTime * flapSpeed + aOrbit.z * 11.0) * soarMask;

        vec3 local = position;
        local.y += aWing * aWing * (0.10 + beat * 0.42);
        local.z *= 1.0 - 0.16 * abs(beat) * aWing;

        vec3 wp = c0 + (fwd * local.x + up * local.y + right * local.z) * scale;
        vW = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: COMMON_GLSL + /* glsl */ `
      uniform vec3 uCraneWhite;
      varying float vWing;
      varying float vTip;
      varying vec3 vW;

      void main() {
        vec3 base = mix(uCraneWhite, INK_LIN * 1.4, smoothstep(0.45, 0.95, vTip));
        // Warm golden dawn rim backlighting as uWeather rises toward 1.0.
        vec3 lit = mix(base * 0.88, base * 1.08 + uCloudRim * 0.24, 0.35 + 0.65 * uWeather);
        lit += uCloudRim * vWing * 0.22 * uWeather;
        float glow = vWing * 0.18 * smoothstep(0.70, 1.0, uWeather);
        gl_FragColor = vec4(applyFog(lit, vW), glow);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ambar-cranes';
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  if (scene) {
    scene.add(mesh);
  }

  let erupted = false;

  return {
    mesh,
    count: CRANE_COUNT,

    get erupted() {
      return erupted;
    },

    erupt() {
      erupted = true;
      uniforms.uEruptActive.value = 1;
      uniforms.uEruptStart.value = look.uniforms.uTime.value;
    },

    reset() {
      erupted = false;
      uniforms.uEruptActive.value = 0;
      uniforms.uEruptStart.value = -999;
    },

    update() {
      // Motion and parting run purely on the GPU from uTime / uEye / uHeroPos.
    },

    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
