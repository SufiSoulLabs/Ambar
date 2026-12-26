// Travelling Papertrails wind field, roof-culled slanted monsoon rain sheets (<= 2 layers),
// golden breaking-cloud sun-shafts (uWeather >= 0.45), and visible rising thermal ribbons.

import * as THREE from 'three';
import { COMMON_GLSL } from './look.js';

const MAX_COVER_ZONES = 8;
const _windFallback = new THREE.Vector3();

// Default roofed Sanctuary II colonnade bays & Sanctuary I north pavilion for rain culling.
export const DEFAULT_COVERED_ZONES = [
  { id: 's1-north-pavilion', x0: -22, x1: 22, z0: -56, z1: -44, floorY: 4.0, roofY: 16.5 },
  { id: 's2-south-bay', x0: -20.5, x1: 20.5, z0: -112.5, z1: -97.5, floorY: 11.5, roofY: 21.0 },
  { id: 's2-north-bay', x0: -20.5, x1: 20.5, z0: -142.5, z1: -131.5, floorY: 11.5, roofY: 21.0 },
  { id: 's2-west-aisle', x0: -20.5, x1: -10.2, z0: -132.5, z1: -111.5, floorY: 11.5, roofY: 21.0 },
  { id: 's2-east-aisle', x0: 10.2, x1: 20.5, z0: -132.5, z1: -111.5, floorY: 11.5, roofY: 21.0 },
];

// Default thermal updraft coordinates matching DESIGN_BIBLE.md Section 2.
export const DEFAULT_THERMALS = [
  { id: 's3-thermal-1', x: 0, y: 10, z: -179, r: 5.0, topY: 23.5 },
  { id: 's3-thermal-2', x: 4, y: 16, z: -214, r: 5.5, topY: 31.0 },
  { id: 's3-thermal-3', x: -5, y: 19, z: -220, r: 5.0, topY: 31.0 },
  { id: 's5-thermal-w', x: -6, y: 38, z: -374, r: 5.0, topY: 50.0 },
  { id: 's5-thermal-e', x: 6, y: 38, z: -374, r: 5.0, topY: 50.0 },
  { id: 's5-thermal-top', x: 0, y: 47, z: -394, r: 5.5, topY: 60.0 },
];

// Papertrails-style zero-allocation deterministic travelling wind field.
// Matches WIND_VERTEX_GLSL in render/look.js so cloth, banners, and rain move as one front.
export function sampleWind(x, z, t, airStrength = 1.0, out = _windFallback) {
  const phase = x * 0.866 + z * 0.5;
  const cross = -x * 0.5 + z * 0.866;
  const front = phase * 0.055 - t * 1.05 + 1.35 * Math.sin(cross * 0.032);
  const gust = 0.5 + 0.34 * Math.sin(front) + 0.16 * Math.sin(phase * 0.11 - t * 2.1);
  const mag = (gust * gust * 4.8 + 1.2) * airStrength;
  const swirl = Math.sin(phase * 0.24 - t * 2.6) * 0.45 * airStrength;
  return out.set(0.866 * mag - 0.5 * swirl, 0.22 * mag, 0.5 * mag + 0.866 * swirl);
}

function makeRainLayer(look, coverUniforms, { count, box, streakLen, streakWidth, opacityScale, seedOffset }) {
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new Float32Array([
    -1, 0, 0,
     1, 0, 0,
     1, 1, 0,
    -1, 0, 0,
     1, 1, 0,
    -1, 1, 0,
  ]);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(quad, 3));

  // Deterministic LCG seeding so rain distribution is reproducible across runs.
  let s = (1337 + seedOffset * 9187) >>> 0;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) {
    seeds[i] = rand();
  }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geo.instanceCount = count;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...look.uniforms,
      ...coverUniforms,
      uBox: { value: new THREE.Vector3(box[0], box[1], box[2]) },
      uStreak: { value: new THREE.Vector2(streakWidth, streakLen) },
      uLayerOpacity: { value: opacityScale },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uRainOpacity;
      uniform float uRainSlant;
      uniform vec3 uEye;
      uniform vec3 uBox;
      uniform vec2 uStreak;
      uniform float uLayerOpacity;
      uniform int uCoverCount;
      uniform vec4 uCoverXZ[${MAX_COVER_ZONES}];
      uniform vec2 uCoverY[${MAX_COVER_ZONES}];

      attribute vec4 aSeed;
      varying float vAlpha;
      varying float vY;

      void main() {
        vY = position.y;
        if (uRainOpacity < 0.005) {
          vAlpha = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        float fallSpeed = 24.0 + 9.0 * aSeed.w;
        float slantTan = tan(uRainSlant);
        vec3 vel = vec3(0.866 * slantTan * fallSpeed, -fallSpeed, 0.5 * slantTan * fallSpeed);

        vec3 wrapped = (fract((aSeed.xyz * uBox + vel * uTime - uEye) / uBox) - 0.5) * uBox + uEye;

        // Cull any raindrop inside covered Sanctuary II colonnade bays or roofed pavilions.
        bool covered = false;
        for (int i = 0; i < ${MAX_COVER_ZONES}; i++) {
          if (i >= uCoverCount) break;
          vec4 xz = uCoverXZ[i];
          vec2 yr = uCoverY[i];
          if (wrapped.x >= xz.x && wrapped.x <= xz.y &&
              wrapped.z >= xz.z && wrapped.z <= xz.w &&
              wrapped.y <= yr.y) {
            covered = true;
            break;
          }
        }

        if (covered || wrapped.y < -1.0) {
          vAlpha = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        vec3 fallDir = normalize(vel);
        vec3 toDrop = wrapped - uEye;
        float dist = length(toDrop);
        vec3 side = normalize(cross(fallDir, toDrop) + vec3(0.0, 0.0, 1e-4));

        float nearFade = smoothstep(1.8, 5.0, dist);
        float farFade = 1.0 - smoothstep(uBox.x * 0.34, uBox.x * 0.49, dist);
        vAlpha = uRainOpacity * uLayerOpacity * nearFade * farFade * (0.40 + 0.60 * aSeed.w);

        float len = uStreak.y * (0.65 + 0.70 * aSeed.w);
        float wid = uStreak.x + dist * 0.00055;
        vec3 wp = wrapped + fallDir * (position.y * len) + side * (position.x * wid);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uRainColor;
      uniform float uWeather;
      varying float vAlpha;
      varying float vY;
      void main() {
        if (vAlpha < 0.008) discard;
        float tip = smoothstep(0.0, 0.35, vY) * (1.0 - smoothstep(0.80, 1.0, vY));
        // Golden glint on rain streaks once uWeather passes 0.40.
        vec3 col = uRainColor * (0.95 + 0.45 * smoothstep(0.35, 0.65, uWeather));
        gl_FragColor = vec4(col, vAlpha * tip * 0.56);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 14;
  return mesh;
}

function makeSunShafts(look) {
  // Hand-placed monumental sun-shaft anchors piercing Sanctuary II skywell,
  // Sanctuary III Wind Viaduct, Sanctuary IV Mirror Court, and Sanctuary V Summit.
  const anchors = [
    [-4, 11.8, -118, 2.8, 22],
    [3.5, 11.8, -124, 3.2, 24],
    [-2, 11.8, -128, 2.5, 22],
    [0, 14.0, -176, 4.2, 34],
    [2, 19.0, -210, 4.5, 36],
    [-6, 28.0, -252, 4.4, 34],
    [7, 28.0, -258, 4.2, 34],
    [-7, 28.1, -306, 4.8, 36],
    [6, 28.1, -318, 5.2, 38],
    [0, 28.1, -334, 4.4, 36],
    [-5, 56.0, -420, 5.0, 42],
    [5, 56.0, -432, 5.4, 44],
  ];

  // Crossed double-card shaft geometry so rays read cleanly from every camera angle.
  const positions = [];
  const uvs = [];
  const indices = [];
  let vOff = 0;
  for (let p = 0; p < 2; p++) {
    const ang = p * Math.PI * 0.5;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    positions.push(
      -ca, 0, -sa,
       ca, 0,  sa,
       ca * 1.45, 1,  sa * 1.45,
      -ca * 1.45, 1, -sa * 1.45,
    );
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
    vOff += 4;
  }

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const aBase = new Float32Array(anchors.length * 4);
  const aHeight = new Float32Array(anchors.length);
  for (let i = 0; i < anchors.length; i++) {
    aBase[i * 4 + 0] = anchors[i][0];
    aBase[i * 4 + 1] = anchors[i][1];
    aBase[i * 4 + 2] = anchors[i][2];
    aBase[i * 4 + 3] = anchors[i][3];
    aHeight[i] = anchors[i][4];
  }
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(aBase, 4));
  geo.setAttribute('aHeight', new THREE.InstancedBufferAttribute(aHeight, 1));
  geo.instanceCount = anchors.length;

  const mat = new THREE.ShaderMaterial({
    uniforms: look.uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform vec3 uSunDir;
      attribute vec4 aBase;
      attribute float aHeight;
      varying vec2 vUv;
      varying vec3 vW;
      void main() {
        vUv = uv;
        vec3 axis = normalize(uSunDir);
        vec3 sideA = normalize(cross(axis, vec3(0.0, 0.0, 1.0)) + vec3(1e-4, 0.0, 0.0));
        vec3 sideB = normalize(cross(axis, sideA));
        vec3 wp = aBase.xyz
          + (sideA * position.x + sideB * position.z) * aBase.w
          + axis * (position.y * aHeight);
        vW = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: COMMON_GLSL + /* glsl */ `
      varying vec2 vUv;
      varying vec3 vW;
      void main() {
        float appear = smoothstep(0.42, 0.72, uWeather);
        if (appear < 0.005) discard;
        float dist = length(vW - uEye);
        float edgeX = sin(vUv.x * 3.14159265);
        edgeX *= edgeX;
        float edgeY = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.68, 1.0, vUv.y));
        float camFade = smoothstep(4.0, 11.0, dist) * (1.0 - smoothstep(95.0, 180.0, dist));
        float shimmer = 0.86 + 0.14 * sin(uTime * 0.9 + vUv.x * 6.0 + vW.z * 0.08);
        vec3 col = mix(uRainColor, uSunColor, 0.55) * appear * edgeX * edgeY * camFade * shimmer * 0.22;
        gl_FragColor = vec4(col, 0.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ambar-sun-shafts';
  mesh.frustumCulled = false;
  mesh.renderOrder = 12;
  return mesh;
}

function makeThermalRibbons(look, thermals) {
  const positions = [];
  const uvs = [];
  const phases = [];
  const indices = [];
  let vOff = 0;

  const ribbonsPerThermal = 4;
  const segs = 22;

  // Tilt Sanctuary III & V updraft ribbons 12 deg north (-Z) toward target landing ledges
  // and extend visibly 2.0 m above topY so glide height & destination read from 40 m away.
  const tiltTan = Math.tan(12 * (Math.PI / 180));

  for (let t = 0; t < thermals.length; t++) {
    const th = thermals[t];
    const h = Math.max(4, th.topY - th.y + 2.0);
    for (let k = 0; k < ribbonsPerThermal; k++) {
      const startAng = (k / ribbonsPerThermal) * Math.PI * 2 + t * 0.9;
      const radScale = 0.56 + (k % 2) * 0.24;
      const halfWidth = 0.34;
      for (let i = 0; i <= segs; i++) {
        const v = i / segs;
        const ang = startAng + v * Math.PI * 2.8;
        const r = th.r * radScale * (0.85 + 0.22 * Math.sin(v * Math.PI));
        const riseY = v * h;
        const leanZ = -riseY * tiltTan;
        const cx = th.x + Math.cos(ang) * r;
        const cz = th.z + leanZ + Math.sin(ang) * r;
        const cy = th.y + riseY;
        const nx = Math.cos(ang);
        const nz = Math.sin(ang);

        positions.push(cx - nx * halfWidth, cy, cz - nz * halfWidth);
        uvs.push(0, v);
        phases.push(k * 0.25 + t * 0.37);

        positions.push(cx + nx * halfWidth, cy + 0.25, cz + nz * halfWidth);
        uvs.push(1, v);
        phases.push(k * 0.25 + t * 0.37);
      }
      for (let i = 0; i < segs; i++) {
        const a = vOff + i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      vOff += (segs + 1) * 2;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  geo.setIndex(indices);
  geo.computeBoundingSphere();

  const mat = new THREE.ShaderMaterial({
    uniforms: look.uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aPhase;
      varying vec2 vUv;
      varying float vPhase;
      varying vec3 vW;
      void main() {
        vUv = uv;
        vPhase = aPhase;
        vec3 p = position;
        float sway = sin(uTime * 2.4 - uv.y * 7.5 + aPhase * 6.283) * 0.35;
        p.x += sway;
        p.z += cos(uTime * 2.1 - uv.y * 6.5 + aPhase * 6.283) * 0.35;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: COMMON_GLSL + /* glsl */ `
      varying vec2 vUv;
      varying float vPhase;
      varying vec3 vW;
      void main() {
        float across = sin(vUv.x * 3.14159265);
        float verticalEnv = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.78, 1.0, vUv.y));
        float stream = fract(vUv.y * 2.6 - uTime * 0.72 + vPhase);
        float wisp = smoothstep(0.05, 0.35, stream) * (1.0 - smoothstep(0.55, 0.96, stream));
        float alpha = across * verticalEnv * (0.28 + 0.72 * wisp) * 0.62;
        if (alpha < 0.01) discard;
        // Reserved Thermal Wind Mist gold (#F5D78E).
        vec3 mist = vec3(0.9131, 0.6795, 0.2705) * (1.05 + 0.25 * wisp);
        gl_FragColor = vec4(applyFog(mist, vW), alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ambar-thermal-ribbons';
  mesh.renderOrder = 11;
  return mesh;
}

export function makeWeather(
  scene,
  look,
  coveredZones = DEFAULT_COVERED_ZONES,
  thermals = DEFAULT_THERMALS,
) {
  const zones = Array.isArray(coveredZones) && coveredZones.length > 0
    ? coveredZones
    : DEFAULT_COVERED_ZONES;
  const activeThermals = Array.isArray(thermals) && thermals.length > 0
    ? thermals
    : DEFAULT_THERMALS;

  const coverXZ = Array.from({ length: MAX_COVER_ZONES }, () => new THREE.Vector4(0, 0, 0, 0));
  const coverY = Array.from({ length: MAX_COVER_ZONES }, () => new THREE.Vector2(0, 0));
  const coverCount = Math.min(MAX_COVER_ZONES, zones.length);
  for (let i = 0; i < coverCount; i++) {
    const z = zones[i];
    coverXZ[i].set(z.x0, z.x1, z.z0, z.z1);
    coverY[i].set(z.floorY ?? 0, z.roofY ?? 22);
  }
  const coverUniforms = {
    uCoverCount: { value: coverCount },
    uCoverXZ: { value: coverXZ },
    uCoverY: { value: coverY },
  };

  const mobile = Boolean(look && look.mobile);
  // Strictly <= 2 transparent rain sheet layers for mobile fill-rate budget.
  const rainNear = makeRainLayer(look, coverUniforms, {
    count: mobile ? 260 : 420,
    box: [28, 22, 28],
    streakLen: 0.95,
    streakWidth: 0.013,
    opacityScale: 1.0,
    seedOffset: 1,
  });
  rainNear.name = 'ambar-rain-near';

  const rainFar = makeRainLayer(look, coverUniforms, {
    count: mobile ? 180 : 300,
    box: [52, 32, 52],
    streakLen: 1.45,
    streakWidth: 0.020,
    opacityScale: 0.58,
    seedOffset: 2,
  });
  rainFar.name = 'ambar-rain-far';

  const sunShafts = makeSunShafts(look);
  const thermalRibbons = makeThermalRibbons(look, activeThermals);

  if (scene) {
    scene.add(rainNear);
    scene.add(rainFar);
    scene.add(sunShafts);
    scene.add(thermalRibbons);
  }

  return {
    rainNear,
    rainFar,
    sunShafts,
    thermalRibbons,
    coveredZones: zones,
    thermals: activeThermals,
    hideInMirror: [rainNear, rainFar, sunShafts],

    sampleWind(x, z, t = look.uniforms.uTime.value, out = _windFallback) {
      return sampleWind(x, z, t, look.uniforms.uAir.value, out);
    },

    update() {
      const rainOn = look.uniforms.uRainOpacity.value > 0.005;
      rainNear.visible = rainOn;
      rainFar.visible = rainOn;
      sunShafts.visible = look.uniforms.uWeather.value >= 0.42;
    },

    dispose() {
      rainNear.geometry.dispose();
      rainNear.material.dispose();
      rainFar.geometry.dispose();
      rainFar.material.dispose();
      sunShafts.geometry.dispose();
      sunShafts.material.dispose();
      thermalRibbons.geometry.dispose();
      thermalRibbons.material.dispose();
    },
  };
}
