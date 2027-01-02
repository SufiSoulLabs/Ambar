// AMBAR painterly gouache, Moebius ink, Ghibli atmosphere, 9-slice shadow,
// and Kurosawa black-and-gold woodblock snap rendering pipeline.
//
// All shaders compute in linear RGB using the exact 5-state palette from
// docs/VISUAL_RULES.md and tone-map + encode to sRGB once in the Finish pass.

import * as THREE from 'three';

const DEG2RAD = Math.PI / 180;

// Exact 5-state linear RGB weather palette (uWeather: 0.00, 0.25, 0.50, 0.75, 1.00).
const WEATHER_STOPS = [
  {
    skyZenith: [0.0103, 0.0176, 0.0513],
    skyHorizon: [0.0612, 0.0976, 0.1746],
    cloudRim: [0.1981, 0.2623, 0.3663],
    sunColor: [0.3372, 0.4342, 0.5776],
    stoneLit: [0.3916, 0.1981, 0.0931],
    stoneMid: [0.1356, 0.0953, 0.1022],
    stoneShadow: [0.0273, 0.0437, 0.0931],
    floorSlab: [0.0685, 0.0648, 0.0887],
    waterBase: [0.0130, 0.0262, 0.0545],
    rainColor: [0.1529, 0.2159, 0.3185],
    quietSlate: [0.0685, 0.0908, 0.1470],
    sunEl: 24,
    sunAz: -38,
    fillRatio: 0.42,
    fogDensity: 0.0068,
    rainOpacity: 0.85,
    rainSlant: 14,
    wet: 0.95,
    air: 1.35,
  },
  {
    skyZenith: [0.0185, 0.0395, 0.1070],
    skyHorizon: [0.1470, 0.2086, 0.3050],
    cloudRim: [0.4621, 0.5210, 0.5711],
    sunColor: [0.6867, 0.5776, 0.4233],
    stoneLit: [0.5520, 0.2705, 0.1119],
    stoneMid: [0.2051, 0.1384, 0.1221],
    stoneShadow: [0.0437, 0.0685, 0.1384],
    floorSlab: [0.1070, 0.0908, 0.1046],
    waterBase: [0.0222, 0.0513, 0.0953],
    rainColor: [0.2705, 0.3467, 0.4342],
    quietSlate: [0.0950, 0.1080, 0.1420],
    sunEl: 26,
    sunAz: -35,
    fillRatio: 0.34,
    fogDensity: 0.0052,
    rainOpacity: 0.55,
    rainSlant: 11,
    wet: 0.78,
    air: 1.10,
  },
  {
    skyZenith: [0.0262, 0.0704, 0.1714],
    skyHorizon: [0.3372, 0.3663, 0.3419],
    cloudRim: [0.7835, 0.6514, 0.4179],
    sunColor: [0.9131, 0.6308, 0.2542],
    stoneLit: [0.6939, 0.3325, 0.1221],
    stoneMid: [0.2874, 0.1812, 0.1274],
    stoneShadow: [0.0595, 0.0865, 0.1714],
    floorSlab: [0.1620, 0.1221, 0.1070],
    waterBase: [0.0343, 0.0802, 0.1248],
    rainColor: [0.5776, 0.5149, 0.3467],
    quietSlate: [0.1320, 0.1240, 0.1350],
    sunEl: 28,
    sunAz: -32,
    fillRatio: 0.28,
    fogDensity: 0.0040,
    rainOpacity: 0.28,
    rainSlant: 8,
    wet: 0.62,
    air: 0.95,
  },
  {
    skyZenith: [0.0423, 0.1170, 0.2747],
    skyHorizon: [0.6584, 0.4508, 0.2705],
    cloudRim: [0.9301, 0.7379, 0.4452],
    sunColor: [1.0000, 0.6584, 0.2307],
    stoneLit: [0.7835, 0.3916, 0.1413],
    stoneMid: [0.3663, 0.2159, 0.1384],
    stoneShadow: [0.0723, 0.0976, 0.1946],
    floorSlab: [0.2232, 0.1559, 0.1170],
    waterBase: [0.0482, 0.1095, 0.1529],
    rainColor: [0.7682, 0.5711, 0.3419],
    quietSlate: [0.1680, 0.1400, 0.1280],
    sunEl: 22,
    sunAz: -28,
    fillRatio: 0.24,
    fogDensity: 0.0030,
    rainOpacity: 0.08,
    rainSlant: 4,
    wet: 0.42,
    air: 0.80,
  },
  {
    skyZenith: [0.0762, 0.2232, 0.4621],
    skyHorizon: [0.8879, 0.6240, 0.3515],
    cloudRim: [1.0000, 0.9047, 0.7011],
    sunColor: [1.0000, 0.7991, 0.3916],
    stoneLit: [0.8714, 0.4910, 0.1946],
    stoneMid: [0.4508, 0.2705, 0.1559],
    stoneShadow: [0.0931, 0.1384, 0.2542],
    floorSlab: [0.2961, 0.1981, 0.1329],
    waterBase: [0.0844, 0.1878, 0.2623],
    rainColor: [0.9301, 0.7379, 0.4621],
    quietSlate: [0.2051, 0.1559, 0.1221],
    sunEl: 17,
    sunAz: -24,
    fillRatio: 0.22,
    fogDensity: 0.0018,
    rainOpacity: 0.00,
    rainSlant: 0,
    wet: 0.25,
    air: 0.55,
  },
];

// Reserved linear RGB colours from VISUAL_RULES.md Section 3.
export const COLORS = Object.freeze({
  kaviIvory: [0.9560, 0.8879, 0.7529],
  kaviSaffron: [0.8879, 0.2623, 0.0212],
  kaviIndigo: [0.0116, 0.0176, 0.0437],
  kaviPiping: [0.1070, 0.0467, 0.0212],
  kaviRim: [1.0000, 0.8148, 0.4793],
  wardenCloak: [0.0137, 0.0176, 0.0331],
  wardenVerdigris: [0.0844, 0.3278, 0.2705],
  wardenRim: [0.2623, 0.7454, 0.6308],
  wardenMask: [0.4793, 0.2307, 0.0685],
  wardenCrack: [0.9131, 0.5149, 0.0782],
  bellPatina: [0.0467, 0.1946, 0.1559],
  bellGold: [0.6584, 0.3712, 0.0723],
  jaliTeak: [0.1559, 0.0578, 0.0252],
  envBanner: [0.4793, 0.0865, 0.0232],
  thermalMist: [0.9131, 0.6795, 0.2705],
  telegraphEmber: [0.8070, 0.0685, 0.0203],
  deflectFlash: [1.0000, 0.9131, 0.6376],
  snapInk: [0.0044, 0.0052, 0.0091],
  snapPaper: [0.9301, 0.8714, 0.7305],
  snapGold: [0.8879, 0.4735, 0.0395],
  contourInk: [0.0091, 0.0144, 0.0319],
  craneWhite: [0.9387, 0.8963, 0.8070],
  contactShadow: [0.0065, 0.0110, 0.0273],
});

// Shared GLSL library included in world, actor, water, cloth, and sky shaders.
export const COMMON_GLSL = /* glsl */ `
uniform float uTime;
uniform float uWeather;
uniform float uSnap;
uniform vec2 uSnapAt;
uniform vec3 uHeroPos;
uniform vec3 uSunDir;
uniform vec3 uEye;
uniform float uWet;
uniform float uAir;
uniform float uReducedMotion;

uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uCloudRim;
uniform vec3 uSunColor;
uniform vec3 uStoneLit;
uniform vec3 uStoneMid;
uniform vec3 uStoneShadow;
uniform vec3 uFloorSlab;
uniform vec3 uWaterBase;
uniform vec3 uRainColor;
uniform vec3 uQuietSlate;
uniform float uFogDensity;
uniform float uKeyFill;
uniform float uInMirror;
uniform float uBellAside;

uniform highp sampler2D uSh;
uniform mat4 uShM;
uniform float uShN;

const vec3 INK_LIN = vec3(0.0091, 0.0144, 0.0319);

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm2(vec2 p) {
  float v = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += amp * noise2(p);
    p = rot * p * 2.03 + vec2(17.1, 31.7);
    amp *= 0.5;
  }
  return v;
}

// 3-band stepped sandstone gouache from VISUAL_RULES.md Section 5.
vec3 paint3(vec3 L, vec3 M, vec3 S, float lit) {
  float b1 = smoothstep(0.26, 0.34, lit);
  float b2 = smoothstep(0.60, 0.68, lit);
  return mix(mix(S, M, b1), L, b2);
}

// Slope-scaled 9-tap B-spline PCF shadow map re-cut cleanly without saw-tooth edges.
float sunlit(vec3 w, vec3 n) {
  float ndl = max(dot(n, uSunDir), 0.0);
  vec3 biased = w + n * (0.14 + 0.24 * (1.0 - ndl));
  vec3 p = (uShM * vec4(biased, 1.0)).xyz * 0.5 + 0.5;
  if (min(p.x, p.y) < 0.01 || max(p.x, p.y) > 0.99 || p.z <= 0.0 || p.z >= 0.999) {
    return 1.0;
  }
  vec2 t = p.xy * uShN;
  vec2 i = floor(t);
  vec2 f = t - i - 0.5;
  vec2 a = 0.5 * (0.5 - f) * (0.5 - f);
  vec2 b = 0.75 - f * f;
  vec2 c = 0.5 * (0.5 + f) * (0.5 + f);
  float z = p.z - (0.0007 + 0.0014 * (1.0 - ndl));
  float lit = 0.0;
  for (int y = -1; y <= 1; y++) {
    float row = 0.0;
    for (int x = -1; x <= 1; x++) {
      float wx = (x < 0) ? a.x : (x > 0 ? c.x : b.x);
      vec2 uv = (i + vec2(float(x), float(y)) * 1.35 + 0.5) / uShN;
      row += wx * step(z, texture2D(uSh, uv).r);
    }
    float wy = (y < 0) ? a.y : (y > 0 ? c.y : b.y);
    lit += row * wy;
  }
  return smoothstep(0.30, 0.70, lit);
}

// Background-quietening aura directly behind Kavi (1.2-3.4 m radius, behind only).
float quiet(vec3 w) {
  if (uInMirror > 0.5 || uHeroPos.y < -500.0) return 0.0;
  vec3 heroMid = uHeroPos + vec3(0.0, 1.05, 0.0);
  vec3 a = heroMid - uEye;
  vec3 d = w - uEye;
  float l = length(a);
  float r = length(d);
  float t = dot(d, a) / max(l * l, 0.01);
  if (t <= 0.0) return 0.0;
  float lateral = length(d / t - a);
  float radial = 1.0 - smoothstep(1.2, 3.4, lateral);
  float behind = smoothstep(l + 0.8, l + 4.5, r);
  return radial * behind;
}

// Exact 4x4 Bayer threshold matrix for smooth print-like foreground occluder dissolve.
float bayer4x4(vec2 p) {
  int x = int(mod(floor(p.x), 4.0));
  int y = int(mod(floor(p.y), 4.0));
  int idx = y * 4 + x;
  if (idx == 0) return 0.0 / 16.0;
  if (idx == 1) return 8.0 / 16.0;
  if (idx == 2) return 2.0 / 16.0;
  if (idx == 3) return 10.0 / 16.0;
  if (idx == 4) return 12.0 / 16.0;
  if (idx == 5) return 4.0 / 16.0;
  if (idx == 6) return 14.0 / 16.0;
  if (idx == 7) return 6.0 / 16.0;
  if (idx == 8) return 3.0 / 16.0;
  if (idx == 9) return 11.0 / 16.0;
  if (idx == 10) return 1.0 / 16.0;
  if (idx == 11) return 9.0 / 16.0;
  if (idx == 12) return 15.0 / 16.0;
  if (idx == 13) return 7.0 / 16.0;
  if (idx == 14) return 13.0 / 16.0;
  return 5.0 / 16.0;
}

// Strong smooth 4x4 Bayer camera-to-hero occluder dissolve (>= 88% clear inside inner cone).
void aside(vec3 w) {
  if (uInMirror > 0.5 || uHeroPos.y < -500.0) return;
  vec3 heroMid = uHeroPos + vec3(0.0, 1.02, 0.0);
  vec3 a = heroMid - uEye;
  float L = length(a);
  float t = dot(w - uEye, a) / max(L * L, 0.01);
  if (t > 0.04 && t < 1.0 - 0.35 / max(L, 0.5)) {
    float rad = 0.48 + 0.96 * t;
    float lat = length(w - uEye - a * t);
    if (lat < rad) {
      // Inner core (lat <= rad*0.58) stays <= 10% opaque; smooth print-like ramp to outer edge.
      float keepAlpha = mix(0.06, 1.0, smoothstep(rad * 0.55, rad, lat));
      float thresh = (bayer4x4(gl_FragCoord.xy) + 0.5) / 16.0;
      if (keepAlpha <= thresh) discard;
    }
  }
}

// Shared Ghibli sky + monsoon-to-dawn cumulus evaluation (also drives fog & water).
vec3 evalSky(vec3 dir, bool withClouds) {
  vec3 d = normalize(dir);
  float elev = max(d.y, 0.0);
  float grad = pow(elev, 0.58);
  vec3 col = mix(uSkyHorizon, uSkyZenith, grad);

  // Subtle warm sun aureole in the sky dome, capped in mirror pass so water never blows out white.
  float sunDot = max(dot(d, uSunDir), 0.0);
  float mirScale = uInMirror > 0.5 ? 0.36 : 1.0;
  float aureole = pow(sunDot, 5.0) * (0.14 + 0.34 * uWeather) * mirScale;
  float sunDisc = smoothstep(0.9965, 0.9992, sunDot) * smoothstep(0.18, 0.75, uWeather);
  col += uCloudRim * aureole + uSunColor * sunDisc * (1.35 * mirScale);

  if (withClouds && d.y > -0.04) {
    float skyPlane = max(d.y, 0.045) + 0.12;
    vec2 uv = d.xz / skyPlane * 1.45 + vec2(uTime * 0.0085, -uTime * 0.0042);
    float warp = fbm2(uv * 0.9 + vec2(3.1, 7.4));
    float field = fbm2(uv * 1.35 + warp * 0.65);

    // Monsoon (0.0) has thick layered cumulus; Dawn (1.0) parts into sunlit banks.
    float cover = mix(0.28, 0.62, uWeather);
    float cloudMask = smoothstep(cover, cover + 0.22, field) * smoothstep(-0.02, 0.14, d.y);

    // Sun-lit cloud ridge sample offset toward sun azimuth.
    vec2 sunStep = normalize(uSunDir.xz + vec2(1e-4)) * 0.16;
    float towardSun = fbm2((uv + sunStep) * 1.35 + warp * 0.65);
    float rimLight = clamp((field - towardSun) * 2.8 + 0.38 + sunDot * 0.45, 0.0, 1.0);

    // Painted 3-band gouache cumulus body + sunlit gold rim belly.
    vec3 cloudShadow = mix(uSkyZenith * 1.25 + vec3(0.006, 0.010, 0.024), uSkyHorizon * 0.72, 0.35);
    vec3 cloudMid = mix(uSkyHorizon * 0.92, uCloudRim * 0.72, 0.35 + 0.30 * uWeather);
    vec3 cloudCol = paint3(uCloudRim, cloudMid, cloudShadow, rimLight);

    // Extra luminous gold rim strictly on sun-facing cloud bellies as uWeather rises.
    float bellyGold = smoothstep(0.45, 0.82, rimLight) * (0.20 + 0.80 * uWeather);
    cloudCol += uCloudRim * bellyGold * (0.14 + 0.28 * pow(sunDot, 2.0));

    col = mix(col, cloudCol, cloudMask * mix(0.92, 0.76, uWeather));
  }
  return col;
}

// Horizon fog derived mathematically from the sky horizon function.
vec3 evalHorizonFog(vec3 rayDir) {
  vec3 d = normalize(vec3(rayDir.x, 0.04, rayDir.z));
  float sunAlign = pow(max(dot(d, uSunDir), 0.0), 3.0);
  return uSkyHorizon + uCloudRim * sunAlign * (0.06 + 0.16 * uWeather);
}

vec3 applyFog(vec3 col, vec3 w) {
  vec3 diff = w - uEye;
  float dist = length(diff);
  vec3 fogCol = evalHorizonFog(diff);
  float expFog = 1.0 - exp(-dist * uFogDensity);
  // Subtle cool valley mist pooled deep in the gorge (Y < 10 m).
  float valleyMist = exp(-max(w.y, 0.0) * 0.12) * smoothstep(18.0, 110.0, dist) * 0.34;
  float amt = clamp(expFog + valleyMist * (1.0 - 0.55 * uWeather), 0.0, 0.92);
  return mix(col, fogCol, amt);
}

// Piecewise waterline elevation across AMBAR's 5 sanctuaries for base wetness/AO.
float waterlineAt(float z) {
  if (z < -398.0) return 56.05;
  if (z < -274.0) return 28.08;
  if (z < -90.0 && z > -154.0) return 10.6;
  if (z < -54.0 && z > -90.0) return 4.0;
  return 0.0;
}

// Band-limited world-space Moebius pen hatching STRICTLY on vertical shaded masonry walls
// (abs(n.y) < 0.50 — open arena floors remain calm wet gouache with zero zebra stripes!).
float moebiusHatch(vec3 w, vec3 n, float shadowWeight, float dist) {
  float verticalMask = 1.0 - smoothstep(0.32, 0.50, abs(n.y));
  float distFade = (1.0 - smoothstep(22.0, 36.0, dist)) * verticalMask;
  if (distFade <= 0.001 || shadowWeight <= 0.02) return 0.0;
  vec3 an = abs(n);
  vec2 uv = (an.x > an.z) ? w.zy : w.xy;
  float coord = (uv.x * 0.85 + uv.y * 0.52) * 3.8 + sin(uv.y * 1.4 + uv.x * 0.7) * 0.14;
  float fw = fwidth(coord);
  // Band-limit smoothly to zero before aliasing occurs on Chand Baori steps.
  float bandLimit = 1.0 - smoothstep(0.30, 0.72, fw);
  if (bandLimit <= 0.001) return 0.0;
  float lineId = floor(coord);
  float lift = 0.72 + 0.28 * sin(lineId * 2.7 + (uv.y - uv.x) * 0.65);
  float width = clamp(shadowWeight * 0.32 * lift, 0.04, 0.38);
  float stripe = 1.0 - smoothstep(width - fw, width + fw, abs(fract(coord) - 0.5) * 2.0);
  return stripe * distFade * bandLimit * shadowWeight;
}
`;

// Papertrails travelling wind vertex helper (used ONLY on banners/reeds/hanging cords).
export const WIND_VERTEX_GLSL = /* glsl */ `
uniform float uTime;
uniform float uAir;
uniform vec4 uWake;
uniform vec3 uRush;
attribute float loose;

vec3 blowVertex(vec3 w) {
  if (loose <= 0.0001) return w;
  float t = floor(uTime * 18.0) / 18.0;
  float phase = dot(w.xz, vec2(0.866, 0.5));
  float crossPhase = dot(w.xz, vec2(-0.5, 0.866));
  float front = phase * 0.055 - t * 1.05 + 1.35 * sin(crossPhase * 0.032);
  float gust = 0.50 + 0.34 * sin(front) + 0.16 * sin(phase * 0.11 - t * 2.1);
  float flutter = sin(phase * 1.1 + w.y * 1.7 - t * 7.8) * (0.06 + 0.14 * gust);
  vec3 dir = vec3(0.866, 0.0, 0.5);
  vec3 disp = dir * (gust * gust * 0.95 + flutter) * uAir;
  float nearHero = uWake.w * smoothstep(10.0, 2.0, length(w - uWake.xyz));
  disp += uRush * nearHero * (0.95 + 0.25 * sin(t * 24.0 + phase * 1.6));
  disp.y += 0.22 * length(disp.xz);
  return w + disp * loose;
}
`;

function lerp3(out, a, b, t) {
  out.set(
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  );
}

function lerpScalar(a, b, t) {
  return a + (b - a) * t;
}

function makeSkyDome(uniforms) {
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 clip = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: COMMON_GLSL + /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec3 n = normalize(vDir);
        vec3 col = evalSky(n, true);

        // Distant layered monsoon stepwell/Aravalli hill silhouette along the horizon.
        float az = atan(n.z, n.x);
        for (int i = 0; i < 2; i++) {
          float layer = float(i);
          float u = az * (12.0 - layer * 4.0) + layer * 4.7;
          float ridge = 0.012 + (0.028 - layer * 0.008) * (0.5 + 0.5 * sin(u) * cos(u * 0.63 + layer * 2.1));
          float ridgeMask = 1.0 - smoothstep(ridge - 0.0025, ridge + 0.0025, n.y);
          vec3 ridgeCol = mix(uSkyHorizon, uStoneShadow, 0.22 + 0.16 * layer);
          col = mix(col, ridgeCol, ridgeMask * step(-0.08, n.y));
        }

        // Below-horizon fill matches horizon mist cleanly for deep gorge sightlines.
        if (n.y < -0.02) {
          col = mix(col, mix(uSkyHorizon, uStoneShadow, 0.35), smoothstep(-0.02, -0.22, n.y));
        }
        gl_FragColor = vec4(col, 0.0);
      }
    `,
  });
  mat.fog = false;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat);
  mesh.name = 'ambar-sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

// 9-slice amortized texel-snapped directional sun shadow map.
class AmortizedShadowMap {
  constructor(size, uniforms) {
    this.size = size;
    this.uniforms = uniforms;
    this.radius = 86;
    const makeTarget = () =>
      new THREE.WebGLRenderTarget(size, size, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: true,
        depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType),
      });

    this.front = makeTarget();
    this.back = makeTarget();
    this.uniforms.uSh.value = this.front.depthTexture;
    this.uniforms.uShN.value = size;

    this.cam = new THREE.OrthographicCamera(
      -this.radius,
      this.radius,
      this.radius,
      -this.radius,
      1,
      420,
    );
    this.depthMat = new THREE.ShaderMaterial({
      colorWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        #include <common>
        #include <skinning_pars_vertex>
        void main() {
          #include <skinbase_vertex>
          #include <begin_vertex>
          #include <skinning_vertex>
          vec4 wp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * wp;
        }
      `,
      fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
    });

    this.lastCenter = new THREE.Vector3(1e9, 0, 0);
    this.lastSunDir = new THREE.Vector3(0, 1, 0);
    this.basisX = new THREE.Vector3();
    this.basisY = new THREE.Vector3();
    this.upVec = new THREE.Vector3(0, 1, 0);
    this.lookAtVec = new THREE.Vector3();
    this.pendingMatrix = new THREE.Matrix4();
    this.frustum = new THREE.Frustum();

    this.casters = [];
    this.casterVis = [];
    this.queue = [];
    this.savedVis = [];
    this.sliceBatch = [];
    this.slicePerFrame = 1;
    this.sliceBudget = 1;
    this.firstSlice = true;
    this.inProgress = false;
  }

  casterWeight(m) {
    const geo = m && m.geometry;
    const verts = geo
      ? geo.index
        ? geo.index.count
        : geo.attributes && geo.attributes.position
          ? geo.attributes.position.count
          : 0
      : 0;
    return 4000 + (m && m.count ? m.count : 1) * verts;
  }

  register(obj) {
    if (obj && !this.casters.includes(obj)) {
      this.casters.push(obj);
    }
  }

  startCycle(center, sunDir, immediate) {
    this.lastCenter.copy(center);
    this.lastSunDir.copy(sunDir);

    this.basisX.crossVectors(this.upVec, sunDir).normalize();
    this.basisY.crossVectors(sunDir, this.basisX).normalize();

    const texelWorld = (2 * this.radius) / this.size;
    const sx = Math.round(center.dot(this.basisX) / texelWorld) * texelWorld;
    const sy = Math.round(center.dot(this.basisY) / texelWorld) * texelWorld;
    const sz = center.dot(sunDir);

    this.cam.position
      .copy(this.basisX)
      .multiplyScalar(sx)
      .addScaledVector(this.basisY, sy)
      .addScaledVector(sunDir, sz + 180);
    this.cam.up.copy(this.basisY);
    this.lookAtVec.copy(this.cam.position).addScaledVector(sunDir, -180);
    this.cam.lookAt(this.lookAtVec);
    this.cam.updateMatrixWorld(true);
    this.pendingMatrix.multiplyMatrices(
      this.cam.projectionMatrix,
      this.cam.matrixWorldInverse,
    );
    this.frustum.setFromProjectionMatrix(this.pendingMatrix);

    this.queue.length = 0;
    let totalWeight = 0;
    for (let i = 0; i < this.casters.length; i++) {
      const m = this.casters[i];
      if (!m.visible) continue;
      if (m.geometry && m.geometry.boundingSphere) {
        if (!this.frustum.intersectsObject(m)) continue;
      }
      this.queue.push(m);
      totalWeight += this.casterWeight(m);
    }

    if (this.queue.length === 0) {
      this.inProgress = false;
      this.uniforms.uShM.value.copy(this.pendingMatrix);
      return;
    }

    // Sort ascending so queue.pop() processes heaviest casters first and packs lighter ones within budget.
    this.queue.sort((a, b) => this.casterWeight(a) - this.casterWeight(b));
    this.firstSlice = true;
    this.inProgress = true;
    this.slicePerFrame = immediate ? this.queue.length : Math.max(1, Math.ceil(this.queue.length / 9));
    this.sliceBudget = immediate ? Infinity : Math.max(1, Math.ceil(totalWeight / 9));
  }

  tick(gl, scene, center, sunDir, forceImmediate = false) {
    const moved = this.lastCenter.distanceTo(center);
    const sunTurned = this.lastSunDir.dot(sunDir) < 0.9992;
    const teleported = moved > 45;

    if (!this.inProgress || teleported || forceImmediate) {
      if (!forceImmediate && !teleported && moved < 8 && !sunTurned) {
        return;
      }
      this.startCycle(center, sunDir, forceImmediate || teleported);
      if (!this.inProgress) return;
    }

    const children = scene.children;
    this.savedVis.length = children.length;
    for (let i = 0; i < children.length; i++) {
      this.savedVis[i] = children[i].visible;
      children[i].visible = false;
    }
    this.casterVis.length = this.casters.length;
    for (let i = 0; i < this.casters.length; i++) {
      this.casterVis[i] = this.casters[i].visible;
      this.casters[i].visible = false;
    }

    let drawn = 0;
    let sliceCost = 0;
    this.sliceBatch.length = 0;
    while (this.queue.length > 0) {
      const m = this.queue[this.queue.length - 1];
      const w = this.casterWeight(m);
      if (drawn > 0 && sliceCost + w > this.sliceBudget) break;
      this.queue.pop();
      let cur = m;
      while (cur && cur !== scene) {
        if (!cur.visible) {
          this.sliceBatch.push(cur);
          cur.visible = true;
        }
        cur = cur.parent;
      }
      sliceCost += w;
      drawn++;
    }

    const prevOverride = scene.overrideMaterial;
    const prevAutoClear = gl.autoClear;
    const prevTarget = gl.getRenderTarget();

    scene.overrideMaterial = this.depthMat;
    gl.setRenderTarget(this.back);
    gl.autoClear = this.firstSlice;
    gl.render(scene, this.cam);
    gl.autoClear = prevAutoClear;
    scene.overrideMaterial = prevOverride;
    gl.setRenderTarget(prevTarget);

    for (let i = 0; i < this.sliceBatch.length; i++) {
      this.sliceBatch[i].visible = false;
    }
    for (let i = 0; i < this.casters.length; i++) {
      this.casters[i].visible = this.casterVis[i];
    }
    for (let i = 0; i < children.length; i++) {
      children[i].visible = this.savedVis[i];
    }

    this.firstSlice = false;
    if (this.queue.length === 0) {
      this.inProgress = false;
      const tmp = this.front;
      this.front = this.back;
      this.back = tmp;
      this.uniforms.uSh.value = this.front.depthTexture;
      this.uniforms.uShM.value.copy(this.pendingMatrix);
    }
  }

  dispose() {
    this.front.dispose();
    this.back.dispose();
    this.depthMat.dispose();
  }
}

// Post/Finish pass: depth+normal Sobel ink contour, subtle >1.0 glow,
// Kurosawa black-and-gold woodblock snap, and single linear->sRGB gouache shoulder.
class FinishPipeline {
  constructor(gl, uniforms, mobile) {
    this.gl = gl;
    this.uniforms = uniforms;
    this.mobile = mobile;
    this.width = 4;
    this.height = 4;

    const isWebGL2 = Boolean(gl.capabilities && gl.capabilities.isWebGL2);
    const hasHalfFloat =
      isWebGL2 &&
      (gl.extensions.has('EXT_color_buffer_float') ||
        gl.extensions.has('EXT_color_buffer_half_float'));
    const rtType = hasHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;

    const makeRT = (opts = {}) =>
      new THREE.WebGLRenderTarget(4, 4, {
        depthBuffer: false,
        type: rtType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        ...opts,
      });

    this.main = makeRT({
      depthBuffer: true,
      samples: isWebGL2 ? (mobile ? 2 : 4) : 0,
      depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType),
    });
    this.glowA = makeRT();
    this.glowB = makeRT();
    this.glowC = makeRT();
    this.glowD = makeRT();

    const fsVert = /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = position.xy * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `;

    const makePass = (frag, passUniforms) =>
      new THREE.ShaderMaterial({
        vertexShader: fsVert,
        fragmentShader: frag,
        uniforms: passUniforms,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
      });

    // High-threshold (> 1.0 linear OR explicit alpha glow flag) bloom extract.
    this.pickMat = makePass(
      /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tScene;
        uniform vec2 uTexel;
        void main() {
          vec3 sum = vec3(0.0);
          for (int i = 0; i < 4; i++) {
            vec2 off = vec2(float(i / 2) * 2.0 - 1.0, float(i - (i / 2) * 2) * 2.0 - 1.0);
            vec4 s = texture2D(tScene, vUv + uTexel * off);
            vec3 hdrOver = max(s.rgb - vec3(1.0), vec3(0.0));
            vec3 flagOver = s.rgb * clamp(s.a, 0.0, 1.0) * 0.65;
            sum += max(hdrOver, flagOver);
          }
          gl_FragColor = vec4(sum * 0.25, 1.0);
        }
      `,
      {
        tScene: { value: null },
        uTexel: { value: new THREE.Vector2(1 / 4, 1 / 4) },
      },
    );

    this.blurMat = makePass(
      /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tIn;
        uniform vec2 uStep;
        void main() {
          vec3 s = texture2D(tIn, vUv).rgb * 0.227027;
          s += (texture2D(tIn, vUv + uStep * 1.384615).rgb +
                texture2D(tIn, vUv - uStep * 1.384615).rgb) * 0.316216;
          s += (texture2D(tIn, vUv + uStep * 3.230769).rgb +
                texture2D(tIn, vUv - uStep * 3.230769).rgb) * 0.070270;
          gl_FragColor = vec4(s, 1.0);
        }
      `,
      {
        tIn: { value: null },
        uStep: { value: new THREE.Vector2(1 / 4, 0) },
      },
    );

    // Final composite pass: depth + reconstructed-normal Sobel ink, glow,
    // Kurosawa uSnap woodblock flash, and single linear->sRGB gouache shoulder.
    this.endMat = makePass(
      /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tScene;
        uniform sampler2D tGlowA;
        uniform sampler2D tGlowB;
        uniform highp sampler2D tDepth;
        uniform vec2 uTexel;
        uniform vec2 uRes;
        uniform float uNear;
        uniform float uFar;
        uniform float uTanHalfFov;
        uniform float uAspect;
        uniform float uSnap;
        uniform vec2 uSnapAt;
        uniform float uReducedMotion;
        uniform float uTime;
        uniform vec2 uHeroScreen;
        uniform float uHeroDepth;
        uniform float uCrisp;

        const vec3 CONTOUR_INK = vec3(0.0091, 0.0144, 0.0319);
        const vec3 SNAP_INK = vec3(0.0044, 0.0052, 0.0091);
        const vec3 SNAP_PAPER = vec3(0.9301, 0.8714, 0.7305);
        const vec3 SNAP_GOLD = vec3(0.8879, 0.4735, 0.0395);

        float linearDepth(vec2 uv) {
          float d = texture2D(tDepth, uv).r;
          return (uNear * uFar) / max(uFar - d * (uFar - uNear), 1e-4);
        }

        vec3 viewPosAt(vec2 uv, float z) {
          vec2 ndc = uv * 2.0 - 1.0;
          return vec3(ndc.x * uTanHalfFov * uAspect * z, ndc.y * uTanHalfFov * z, -z);
        }

        vec3 viewNormalAt(vec2 uv, float zc) {
          vec2 dx = vec2(uTexel.x, 0.0);
          vec2 dy = vec2(0.0, uTexel.y);
          float zl = linearDepth(uv - dx);
          float zr = linearDepth(uv + dx);
          float zd = linearDepth(uv - dy);
          float zu = linearDepth(uv + dy);
          vec3 pc = viewPosAt(uv, zc);
          vec3 px = (abs(zr - zc) < abs(zl - zc))
            ? (viewPosAt(uv + dx, zr) - pc)
            : (pc - viewPosAt(uv - dx, zl));
          vec3 py = (abs(zu - zc) < abs(zd - zc))
            ? (viewPosAt(uv + dy, zu) - pc)
            : (pc - viewPosAt(uv - dy, zd));
          return normalize(cross(px, py) + vec3(1e-6));
        }

        // Identity-preserving linear gouache shoulder: preserves exact palette below 0.82
        // and softly compresses HDR glow > 1.0 without double tone-mapping.
        vec3 gouacheShoulder(vec3 c) {
          vec3 lo = c;
          vec3 over = max(c - vec3(0.82), vec3(0.0));
          vec3 hi = vec3(0.82) + (over / (vec3(1.0) + over * 4.2)) * 0.22;
          return mix(lo, hi, step(vec3(0.82), c));
        }

        vec3 linearToSrgb(vec3 c) {
          c = clamp(c, 0.0, 1.0);
          vec3 lo = c * 12.92;
          vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
          return mix(lo, hi, step(vec3(0.0031308), c));
        }

        void main() {
          vec3 col = texture2D(tScene, vUv).rgb;
          if (uCrisp > 0.01) {
            vec2 px = uTexel;
            vec3 cL = texture2D(tScene, vUv - vec2(px.x, 0.0)).rgb;
            vec3 cR = texture2D(tScene, vUv + vec2(px.x, 0.0)).rgb;
            vec3 cD = texture2D(tScene, vUv - vec2(0.0, px.y)).rgb;
            vec3 cU = texture2D(tScene, vUv + vec2(0.0, px.y)).rgb;
            vec3 lo = min(col, min(min(cL, cR), min(cD, cU)));
            vec3 hi = max(col, max(max(cL, cR), max(cD, cU)));
            vec3 avg = (cL + cR + cD + cU) * 0.25;
            float lLo = dot(lo, vec3(0.2126, 0.7152, 0.0722));
            float lHi = dot(hi, vec3(0.2126, 0.7152, 0.0722));
            float mask = 1.0 - smoothstep(0.10, 0.38, lHi - lLo);
            col = clamp(col + (col - avg) * (uCrisp * mask), lo, hi);
          }
          float zc = linearDepth(vUv);

          // Depth + reconstructed-normal Sobel ink contour (fading cleanly 45 -> 160 m).
          if (zc < uFar * 0.48) {
            float distFade = 1.0 - smoothstep(45.0, 160.0, zc);
            if (distFade > 0.002) {
              vec2 ox = vec2(uTexel.x, 0.0);
              vec2 oy = vec2(0.0, uTexel.y);

              float zL = linearDepth(vUv - ox);
              float zR = linearDepth(vUv + ox);
              float zD = linearDepth(vUv - oy);
              float zU = linearDepth(vUv + oy);
              float zUL = linearDepth(vUv - ox + oy);
              float zUR = linearDepth(vUv + ox + oy);
              float zDL = linearDepth(vUv - ox - oy);
              float zDR = linearDepth(vUv + ox - oy);

              float gxZ = (zUR + 2.0 * zR + zDR) - (zUL + 2.0 * zL + zDL);
              float gyZ = (zUL + 2.0 * zU + zUR) - (zDL + 2.0 * zD + zDR);
              float depthEdge = length(vec2(gxZ, gyZ)) / max(zc * 1.15, 0.5);

              vec3 nC = viewNormalAt(vUv, zc);
              vec3 nR = viewNormalAt(vUv + ox, zR);
              vec3 nU = viewNormalAt(vUv + oy, zU);
              float normEdge = (1.0 - clamp(dot(nC, nR), 0.0, 1.0)) +
                               (1.0 - clamp(dot(nC, nU), 0.0, 1.0));
              // Guard against grazing-angle depth quantization stripes on large flat floors.
              float flatGuard = smoothstep(0.18, 0.42, abs(nC.z));

              // Suppress depth-Sobel ink rings on foreground pillars being Bayer-dissolved by aside().
              float minZ = min(zc, min(min(zL, zR), min(zD, zU)));
              vec2 heroDelta = (vUv - uHeroScreen) * vec2(uAspect, 1.0);
              float inAsideZone = (1.0 - smoothstep(0.11, 0.25, length(heroDelta))) *
                                  step(minZ, uHeroDepth - 0.55) * step(0.5, uHeroDepth);

              // Attenuate high-curvature normal edge lines on very dark hair pixels (< 0.08 luma).
              float colLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
              float darkGuard = smoothstep(0.015, 0.085, colLuma);

              float depthLine = smoothstep(0.11, 0.26, depthEdge) * (1.0 - inAsideZone);
              float normLine = smoothstep(0.42, 0.78, normEdge) * flatGuard * darkGuard *
                               (1.0 - smoothstep(14.0, 44.0, zc)) * (1.0 - inAsideZone * 0.90);
              float inkWeight = max(depthLine, normLine * 0.65) * distFade;
              vec3 lineTint = mix(col * vec3(0.32, 0.36, 0.50), CONTOUR_INK, 0.55);
              col = mix(col, lineTint, inkWeight * 0.86);
            }
          }

          // Subtle high-threshold glow (strictly > 1.0 linear highlights).
          vec3 bloom = texture2D(tGlowA, vUv).rgb * 0.42 + texture2D(tGlowB, vUv).rgb * 0.68;
          col += bloom * 0.62;

          // Kurosawa black-and-gold woodblock snap strictly on impact peaks.
          if (uSnap > 0.004) {
            vec2 q = (vUv - uSnapAt) * vec2(uAspect, 1.0);
            float r = length(q);
            if (uReducedMotion > 0.5) {
              // Reduced-motion mode: calm local molten-gold ring (luma step <= 0.045).
              float ring = exp(-abs(r - (0.08 + (1.0 - uSnap) * 0.22)) * 28.0);
              col += SNAP_GOLD * ring * uSnap * 0.042;
            } else {
              float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
              float rawAng = atan(q.y, q.x);
              float angle = rawAng * 12.732;
              float rayId = floor(angle);
              float rnd = fract(sin(rayId * 91.7 + floor(uTime * 16.0) * 13.1) * 43758.5453);

              // Hollow molten-gold shockwave ring + crisp outer echo ring leaving center razor-clear!
              float ringR = 0.14 + (1.0 - uSnap) * 0.26;
              float shockRing = 1.0 - smoothstep(0.006, 0.019, abs(r - ringR));
              float echoRing = (1.0 - smoothstep(0.003, 0.009, abs(r - (ringR + 0.042)))) * 0.75;

              // Sharp tapered radial woodblock speed-lines & fine gold slash sparks radiating outward.
              float rayWidth = clamp((r - ringR - 0.01 - rnd * 0.14) * (0.95 + rnd * 0.65), 0.0, 0.72);
              float speedRay = step(abs(fract(angle) - 0.5) * 2.0, rayWidth) * step(ringR + 0.005, r);
              float goldAngle = rawAng * 5.093 + 0.4;
              float gId = floor(goldAngle);
              float gRnd = fract(sin(gId * 57.3 + 7.1) * 14375.5);
              float slashTaper = clamp(1.0 - (r - ringR * 0.65) / (0.16 + gRnd * 0.18), 0.0, 1.0);
              float goldSlash = step(abs(fract(goldAngle) - 0.5) * 2.0, 0.055 * slashTaper) *
                                step(ringR * 0.62, r) * step(r, ringR + 0.22 + gRnd * 0.14);

              // Crisp 2-tone sumi-e ink & warm rice paper silhouette so clashing forearms stay 100% clear!
              vec3 woodblock = (luma < 0.14) ? SNAP_INK : SNAP_PAPER;
              // Midtone ink contour emphasis on outer surroundings only.
              woodblock = mix(woodblock, SNAP_INK, speedRay * 0.88);
              woodblock = mix(woodblock, SNAP_GOLD, clamp(shockRing + echoRing + goldSlash * 0.92, 0.0, 1.0));
              col = mix(col, woodblock, smoothstep(0.0, 0.78, uSnap));
            }
          }

          // Subtle paper micro-tooth grain (no blur) + single tone-map + sRGB encode.
          float grain = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
          col = gouacheShoulder(col);
          col = linearToSrgb(col) + grain * 0.006;
          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }
      `,
      {
        tScene: { value: null },
        tGlowA: { value: null },
        tGlowB: { value: null },
        tDepth: { value: null },
        uTexel: { value: new THREE.Vector2(1 / 4, 1 / 4) },
        uRes: uniforms.uRes,
        uNear: { value: 0.3 },
        uFar: { value: 1200 },
        uTanHalfFov: { value: 0.55 },
        uAspect: { value: 16 / 9 },
        uSnap: uniforms.uSnap,
        uSnapAt: uniforms.uSnapAt,
        uReducedMotion: uniforms.uReducedMotion,
        uTime: uniforms.uTime,
        uHeroScreen: { value: new THREE.Vector2(0.5, 0.5) },
        uHeroDepth: { value: 0.0 },
        uCrisp: uniforms.uCrisp,
      },
    );

    this._heroProj = new THREE.Vector3();
    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const triGeo = new THREE.BufferGeometry();
    triGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    this.fsTri = new THREE.Mesh(triGeo, this.endMat);
    this.fsTri.frustumCulled = false;
  }

  resize(w, h) {
    const rw = Math.max(4, Math.floor(w));
    const rh = Math.max(4, Math.floor(h));
    if (rw === this.width && rh === this.height) return;
    this.width = rw;
    this.height = rh;
    this.main.setSize(rw, rh);
    this.glowA.setSize(Math.max(2, rw >> 2), Math.max(2, rh >> 2));
    this.glowB.setSize(Math.max(2, rw >> 2), Math.max(2, rh >> 2));
    this.glowC.setSize(Math.max(2, Math.floor(rw / 12)), Math.max(2, Math.floor(rh / 12)));
    this.glowD.setSize(Math.max(2, Math.floor(rw / 12)), Math.max(2, Math.floor(rh / 12)));
    this.uniforms.uRes.value.set(rw, rh);
  }

  runPass(mat, target) {
    this.fsTri.material = mat;
    this.gl.setRenderTarget(target);
    this.gl.render(this.fsTri, this.orthoCam);
  }

  blurChain(src, tmp) {
    const bu = this.blurMat.uniforms;
    bu.tIn.value = src.texture;
    bu.uStep.value.set(1 / src.width, 0);
    this.runPass(this.blurMat, tmp);
    bu.tIn.value = tmp.texture;
    bu.uStep.value.set(0, 1 / src.height);
    this.runPass(this.blurMat, src);
  }

  draw(scene, cam) {
    const gl = this.gl;
    gl.setRenderTarget(this.main);
    gl.render(scene, cam);

    const pu = this.pickMat.uniforms;
    pu.tScene.value = this.main.texture;
    pu.uTexel.value.set(1 / this.width, 1 / this.height);
    this.runPass(this.pickMat, this.glowA);

    this.blurChain(this.glowA, this.glowB);
    this.blurMat.uniforms.tIn.value = this.glowA.texture;
    this.blurMat.uniforms.uStep.value.set(1 / this.glowA.width, 0);
    this.runPass(this.blurMat, this.glowC);
    this.blurChain(this.glowC, this.glowD);

    const eu = this.endMat.uniforms;
    eu.tScene.value = this.main.texture;
    eu.tGlowA.value = this.glowA.texture;
    eu.tGlowB.value = this.glowC.texture;
    eu.tDepth.value = this.main.depthTexture;
    eu.uTexel.value.set(1 / this.width, 1 / this.height);
    eu.uNear.value = cam.near;
    eu.uFar.value = cam.far;
    eu.uTanHalfFov.value = Math.tan(cam.fov * 0.5 * DEG2RAD);
    eu.uAspect.value = cam.aspect || this.width / Math.max(1, this.height);

    // Project Kavi torso once per frame (zero alloc) so aside() dither dissolves never get inked.
    const hp = this.uniforms.uHeroPos.value;
    if (hp.y > -500) {
      this._heroProj.set(hp.x, hp.y + 1.02, hp.z);
      const dist = this._heroProj.distanceTo(cam.position);
      this._heroProj.project(cam);
      eu.uHeroScreen.value.set(this._heroProj.x * 0.5 + 0.5, this._heroProj.y * 0.5 + 0.5);
      eu.uHeroDepth.value = this._heroProj.z < 1.0 ? dist : 0.0;
    } else {
      eu.uHeroDepth.value = 0.0;
    }

    this.runPass(this.endMat, null);
  }

  dispose() {
    this.main.dispose();
    this.glowA.dispose();
    this.glowB.dispose();
    this.glowC.dispose();
    this.glowD.dispose();
    this.pickMat.dispose();
    this.blurMat.dispose();
    this.endMat.dispose();
    this.fsTri.geometry.dispose();
  }
}

export function makeLook(gl, scene, cam, opts = {}) {
  const mobile =
    opts.mobile ??
    (typeof globalThis.matchMedia === 'function'
      ? globalThis.matchMedia('(pointer: coarse)').matches
      : false);
  const reducedMotionInit =
    opts.reducedMotion ??
    (typeof globalThis.matchMedia === 'function'
      ? globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false);

  const uniforms = {
    uTime: { value: 0 },
    uWeather: { value: 0 },
    uSnap: { value: 0 },
    uSnapAt: { value: new THREE.Vector2(0.5, 0.5) },
    uHeroPos: { value: new THREE.Vector3(0, 24, 82) },
    uSunDir: { value: new THREE.Vector3(-0.56, 0.41, -0.72).normalize() },
    uEye: { value: new THREE.Vector3() },
    uWet: { value: 0.95 },
    uAir: { value: 1.35 },
    uReducedMotion: { value: reducedMotionInit ? 1 : 0 },

    uSkyZenith: { value: new THREE.Vector3() },
    uSkyHorizon: { value: new THREE.Vector3() },
    uCloudRim: { value: new THREE.Vector3() },
    uSunColor: { value: new THREE.Vector3() },
    uStoneLit: { value: new THREE.Vector3() },
    uStoneMid: { value: new THREE.Vector3() },
    uStoneShadow: { value: new THREE.Vector3() },
    uFloorSlab: { value: new THREE.Vector3() },
    uWaterBase: { value: new THREE.Vector3() },
    uRainColor: { value: new THREE.Vector3() },
    uQuietSlate: { value: new THREE.Vector3() },
    uFogDensity: { value: 0.0068 },
    uKeyFill: { value: 0.42 },
    uRainOpacity: { value: 0.85 },
    uRainSlant: { value: 14 * DEG2RAD },
    uInMirror: { value: 0 },
    uBellAside: { value: 1.0 },
    uCrisp: { value: 0.0 },

    uSh: { value: null },
    uShM: { value: new THREE.Matrix4() },
    uShN: { value: mobile ? 1024 : 2048 },
    uMir: { value: null },
    uMirM: { value: new THREE.Matrix4() },
    uRes: { value: new THREE.Vector2(1280, 720) },
    uWake: { value: new THREE.Vector4(0, -999, 0, 0) },
    uRush: { value: new THREE.Vector3() },
    uPart: { value: 1 },
  };

  let weatherTarget = 0;
  let weatherRate = 1.0;
  let snapHold = 0;
  let snapCooldown = 0;
  const _velScratch = new THREE.Vector3();
  const _drawSize = new THREE.Vector2();

  function applyWeatherPalette(u) {
    const clamped = Math.min(1, Math.max(0, u));
    const scaled = clamped * 4;
    const idx = Math.min(3, Math.floor(scaled));
    const frac = scaled - idx;
    const a = WEATHER_STOPS[idx];
    const b = WEATHER_STOPS[idx + 1];

    lerp3(uniforms.uSkyZenith.value, a.skyZenith, b.skyZenith, frac);
    lerp3(uniforms.uSkyHorizon.value, a.skyHorizon, b.skyHorizon, frac);
    lerp3(uniforms.uCloudRim.value, a.cloudRim, b.cloudRim, frac);
    lerp3(uniforms.uSunColor.value, a.sunColor, b.sunColor, frac);
    lerp3(uniforms.uStoneLit.value, a.stoneLit, b.stoneLit, frac);
    lerp3(uniforms.uStoneMid.value, a.stoneMid, b.stoneMid, frac);
    lerp3(uniforms.uStoneShadow.value, a.stoneShadow, b.stoneShadow, frac);
    lerp3(uniforms.uFloorSlab.value, a.floorSlab, b.floorSlab, frac);
    lerp3(uniforms.uWaterBase.value, a.waterBase, b.waterBase, frac);
    lerp3(uniforms.uRainColor.value, a.rainColor, b.rainColor, frac);
    lerp3(uniforms.uQuietSlate.value, a.quietSlate, b.quietSlate, frac);

    uniforms.uKeyFill.value = lerpScalar(a.fillRatio, b.fillRatio, frac);
    uniforms.uFogDensity.value = lerpScalar(a.fogDensity, b.fogDensity, frac);
    uniforms.uRainOpacity.value = lerpScalar(a.rainOpacity, b.rainOpacity, frac);
    uniforms.uRainSlant.value = lerpScalar(a.rainSlant, b.rainSlant, frac) * DEG2RAD;
    uniforms.uWet.value = lerpScalar(a.wet, b.wet, frac);
    uniforms.uAir.value = lerpScalar(a.air, b.air, frac);

    const el = lerpScalar(a.sunEl, b.sunEl, frac) * DEG2RAD;
    const az = lerpScalar(a.sunAz, b.sunAz, frac) * DEG2RAD;
    const cosEl = Math.cos(el);
    uniforms.uSunDir.value
      .set(Math.sin(az) * cosEl, Math.sin(el), -Math.cos(az) * cosEl)
      .normalize();
  }

  applyWeatherPalette(0);

  const sky = makeSkyDome(uniforms);
  if (scene) {
    scene.add(sky);
  }

  const hasGL = Boolean(gl && typeof gl.render === 'function');
  const shadow = hasGL ? new AmortizedShadowMap(mobile ? 1024 : 2048, uniforms) : null;
  const finish = hasGL ? new FinishPipeline(gl, uniforms, mobile) : null;

  if (hasGL) {
    gl.toneMapping = THREE.NoToneMapping;
    gl.getDrawingBufferSize(_drawSize);
    if (_drawSize.x > 0 && _drawSize.y > 0) {
      finish.resize(_drawSize.x, _drawSize.y);
    }
  }

  // ---- Material Factories ----

  function createStoneMaterial({
    floor = false,
    asideCutout = false,
    hasWarm = false,
    tint = [1, 1, 1],
    vertexColors = true,
  } = {}) {
    const defines = {};
    if (asideCutout) defines.USE_ASIDE = 1;
    if (hasWarm) defines.USE_WARM = 1;

    return new THREE.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uTint: { value: new THREE.Vector3(tint[0], tint[1], tint[2]) },
        uIsFloor: { value: floor ? 1 : 0 },
      },
      vertexColors,
      defines,
      vertexShader: /* glsl */ `
        #ifdef USE_WARM
          attribute float aWarm;
        #endif
        varying vec3 vW;
        varying vec3 vN;
        varying vec3 vCol;
        varying float vWarm;
        void main() {
          vec4 p = vec4(position, 1.0);
          vec3 n = normal;
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
            n = mat3(instanceMatrix) * n;
          #endif
          vec4 wp = modelMatrix * p;
          vW = wp.xyz;
          vN = normalize(mat3(modelMatrix) * n);
          #ifdef USE_WARM
            vWarm = aWarm;
          #else
            vWarm = 0.0;
          #endif
          #if defined(USE_COLOR_ALPHA)
            vCol = color.rgb;
          #elif defined(USE_COLOR)
            vCol = color;
          #else
            vCol = vec3(1.0);
          #endif
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: COMMON_GLSL + /* glsl */ `
        uniform vec3 uTint;
        uniform float uIsFloor;
        varying vec3 vW;
        varying vec3 vN;
        varying vec3 vCol;
        varying float vWarm;

        void main() {
          #ifdef USE_ASIDE
            aside(vW);
          #endif

          vec3 N = normalize(vN);
          vec3 V = normalize(uEye - vW);
          float dist = length(uEye - vW);
          float q = quiet(vW);

          // Sun-keyed lighting with 9-tap B-spline shadows.
          float ndl = max(dot(N, uSunDir), 0.0);
          float sh = ndl > 0.02 ? sunlit(vW, N) : 0.0;
          // Subtle upward step-tread catch-light so Chand Baori treads read crisply against shaded risers.
          float treadCatch = (1.0 - uIsFloor) * smoothstep(0.75, 0.96, N.y) * 0.24;
          float lit = clamp(ndl * sh + treadCatch * (0.45 + 0.55 * sh), 0.0, 1.0);

          // World-space 14 m macro-mottle (+-12% value) & triplanar limestone grain.
          vec3 an = abs(N);
          vec2 triUv = (an.y > 0.65) ? vW.xz : (an.x > an.z ? vW.zy : vW.xy);
          float macro = (noise2(vW.xz * 0.071 + vW.y * 0.05) - 0.5) * 0.24;

          // Band-limited masonry courses & limestone grain (zero moire on Chand Baori steps).
          float fw = length(fwidth(triUv));
          float detailKeep = (1.0 - smoothstep(0.14, 0.55, fw)) * (1.0 - q * 0.85);
          float grain = (noise2(triUv * 2.4) - 0.5) * 0.10 * detailKeep;

          // Non-repeating prime-lattice relief blocks on vertical stone walls.
          vec2 blockCoord = vec2(triUv.x * 0.45, triUv.y * 0.95);
          vec2 blockId = floor(blockCoord);
          vec2 blockF = fract(blockCoord);
          float primeSeed = mod(blockId.x * 9.0 + blockId.y * 5.0, 7.0) / 7.0;
          float seamW = max(0.028, fw * 0.65);
          float seam = (1.0 - smoothstep(0.0, seamW, min(blockF.x, 1.0 - blockF.x))) +
                       (1.0 - smoothstep(0.0, seamW, min(blockF.y, 1.0 - blockF.y)));
          float mortar = clamp(seam, 0.0, 1.0) * detailKeep * (1.0 - uIsFloor * 0.55);
          float reliefTint = (primeSeed - 0.5) * 0.08 * detailKeep * (1.0 - uIsFloor);

          // Select wall vs calm arena floor palette (70/20/10 figure-ground rule).
          float floorMix = max(uIsFloor, step(0.82, N.y) * 0.35);
          vec3 litBand = mix(uStoneLit, uFloorSlab * 1.38, floorMix);
          vec3 midBand = mix(uStoneMid, uFloorSlab, floorMix);
          vec3 shdBand = mix(uStoneShadow, uStoneShadow * 0.92, floorMix);

          // Zero-draw painted Rajasthani flagstone joints + subtle S1 court medallion (<= 8% contrast).
          float floorFlag = 0.0;
          if (uIsFloor > 0.5) {
            float fwXZ = max(length(fwidth(vW.xz)), 1e-4);
            float slabKeep = (1.0 - smoothstep(0.08, 0.36, fwXZ)) * (1.0 - q * 0.65);
            vec2 fgUv = vec2(vW.x * 0.42, vW.z * 0.34);
            vec2 fgId = floor(fgUv);
            fgUv.x += mod(fgId.y, 2.0) * 0.48;
            fgId = floor(fgUv);
            vec2 fgF = fract(fgUv);
            float edge = min(min(fgF.x, 1.0 - fgF.x), min(fgF.y, 1.0 - fgF.y));
            float jw = max(0.024, fwXZ * 0.28);
            float joint = (1.0 - smoothstep(0.0, jw, edge)) * slabKeep;
            float tileTone = (hash21(fgId) - 0.5) * 0.05 * slabKeep;
            litBand *= 1.0 + tileTone;
            midBand *= 1.0 + tileTone * 0.85;
            floorFlag = joint * 0.065;

            if (abs(vW.y - 4.0) < 0.8) {
              vec2 mc = vW.xz - vec2(0.0, -26.0);
              float mr = length(mc);
              if (mr <= 9.5) {
                float mw = max(fwXZ * 1.35, 0.065);
                float ringA = 1.0 - smoothstep(0.0, mw, abs(mr - 9.0));
                float ringB = 1.0 - smoothstep(0.0, mw, abs(mr - 6.1));
                float ringC = 1.0 - smoothstep(0.0, mw, abs(mr - 2.6));
                float ang = atan(mc.y, mc.x);
                float spokeDist = abs(sin(ang * 4.0)) * mr;
                float spokes = (1.0 - smoothstep(0.0, mw * 1.15, spokeDist)) *
                               step(2.6, mr) * (1.0 - smoothstep(8.9, 9.1, mr));
                float med = clamp(ringA + ringB + ringC + spokes * 0.72, 0.0, 1.0) * slabKeep;
                floorFlag = max(floorFlag, med * 0.075);
              }
            }
          }

          // Apply subtle per-piece linear modulation while preserving cool B_lin > R_lin shadow!
          vec3 matTint = uTint * mix(vec3(0.84), vec3(1.14), clamp(vCol, 0.0, 1.0));
          litBand *= matTint * (1.0 + macro + grain + reliefTint);
          midBand *= matTint * (1.0 + macro * 0.75 + grain * 0.6 + reliefTint * 0.6);
          // Shadow tint scales luminance gently without shifting hue muddy brown.
          float tintLuma = dot(matTint, vec3(0.2126, 0.7152, 0.0722));
          shdBand *= clamp(tintLuma, 0.78, 1.12) * (1.0 + macro * 0.45);

          vec3 col = paint3(litBand, midBand, shdBand, lit);

          // Crisp sunlit/warm-ochre edge highlight strictly on sculpted step-well treads.
          if (treadCatch > 0.01) {
            float edgeGlow = smoothstep(0.20, 0.95, detailKeep) * (0.20 + 0.28 * uWeather);
            col = mix(col, uStoneLit * 0.85, edgeGlow * (1.0 - q * 0.7));
          }

          // Subtle mortar groove darkening + calm painted flagstones (cool indigo, never muddy black).
          col = mix(col, mix(uStoneShadow * 0.75, INK_LIN, 0.35), mortar * 0.24);
          if (floorFlag > 0.001) {
            col = mix(col, mix(uStoneShadow * 0.78, INK_LIN, 0.28), floorFlag);
          }

          // Directional Moebius pen hatching strictly on shadow faces.
          float shadowAmount = 1.0 - smoothstep(0.24, 0.38, lit);
          float h = moebiusHatch(vW, N, shadowAmount * (1.0 - q * 0.85), dist);
          col = mix(col, mix(uStoneShadow * 0.72, INK_LIN, 0.42), h * 0.42);

          // Height-based base wetness & grounded AO (0.0-1.4 m above local waterline).
          float waterY = waterlineAt(vW.z);
          float aboveWater = vW.y - waterY;
          float dampBand = (1.0 - smoothstep(0.0, 1.4, aboveWater)) * step(-1.2, aboveWater);
          col *= mix(1.0, 0.72, dampBand * (0.55 + 0.45 * uWet));

          // Warm oil-brazier firelight pools illuminating nearby carved steps & pillars.
          if (vWarm > 0.01) {
            float flick = 0.90 + 0.10 * sin(uTime * 10.5 + vW.x * 1.3 + vW.z * 1.1);
            float warmPool = smoothstep(0.04, 0.85, vWarm) * flick * (1.0 - 0.38 * uWeather);
            vec3 amberLight = vec3(0.56, 0.22, 0.045) * warmPool;
            col += amberLight * (0.65 + 0.35 * max(0.0, N.y));
          }

          // Wet monsoon rain sheen on upward-facing stone slabs (horizon-bent, never black).
          if (N.y > 0.55 && uWet > 0.05) {
            float puddleNoise = noise2(vW.xz * 0.16) * 0.65 + noise2(vW.xz * 0.48) * 0.35;
            float rimDamp = uIsFloor * smoothstep(4.5, 11.5, abs(vW.x)) * (1.0 - uWeather * 0.7);
            float wetPatch = clamp(
              smoothstep(0.42, 0.76, puddleNoise) * uWet * (1.0 - q * 0.5) + rimDamp * 0.24 * uWet,
              0.0,
              1.0
            );
            vec3 refDir = reflect(-V, N);
            refDir.y = abs(refDir.y) * 0.35 + 0.12;
            vec3 skyRef = evalSky(refDir, false);
            float fres = pow(1.0 - max(dot(N, V), 0.0), 2.4);
            col = mix(col, skyRef * 0.85, wetPatch * (0.14 + 0.42 * fres));
            // Warm capped sun glint on wet floor in breaking-sun weather states.
            vec3 H = normalize(uSunDir + V);
            float spec = smoothstep(0.92, 0.985, max(dot(N, H), 0.0)) * sh * wetPatch;
            col += min(uSunColor, vec3(0.75, 0.55, 0.25)) * spec * (0.18 + 0.26 * uWeather);
          }

          // Background-quietening pull toward calm slate strictly behind Kavi.
          col = mix(col, uQuietSlate, q * 0.18);

          gl_FragColor = vec4(applyFog(col, vW), 0.0);
        }
      `,
    });
  }

  function createActorMaterial({
    kind = 'body',
    map = null,
    crackMap = null,
    tint = [1, 1, 1],
    rimColor = null,
    rimStrength = 0.72,
    isWarden = false,
    skinSmooth = false,
    vertexColors = false,
  } = {}) {
    const rim = rimColor || (isWarden ? COLORS.wardenRim : COLORS.kaviRim);
    const defines = {};
    if (kind === 'ink') defines.K_INK = 1;
    if (kind === 'face' || skinSmooth) defines.K_FACE = 1;
    if (map) defines.HAS_MAP = 1;
    if (crackMap) defines.HAS_CRACK_MAP = 1;
    if (isWarden) defines.IS_WARDEN = 1;

    return new THREE.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uMap: { value: map },
        uCrackMap: { value: crackMap },
        uTint: { value: new THREE.Vector3(tint[0], tint[1], tint[2]) },
        uRimColor: { value: new THREE.Vector3(rim[0], rim[1], rim[2]) },
        uRimStrength: { value: rimStrength },
        uBreak: { value: 0 },
        uTelegraph: { value: 0 },
        uTelegraphLock: { value: 0 },
        uHitFlash: { value: 0 },
        uDamageTint: { value: 0 },
      },
      defines,
      vertexColors: kind !== 'ink' && vertexColors,
      side: kind === 'ink' ? THREE.BackSide : THREE.FrontSide,
      vertexShader: /* glsl */ `
        #include <common>
        #include <morphtarget_pars_vertex>
        #include <skinning_pars_vertex>

        uniform vec3 uEye;
        varying vec3 vW;
        varying vec3 vN;
        varying vec2 vUv;
        varying vec3 vCol;

        void main() {
          vUv = uv;
          #if defined(USE_COLOR_ALPHA)
            vCol = color.rgb;
          #elif defined(USE_COLOR)
            vCol = color;
          #else
            vCol = vec3(1.0);
          #endif

          #include <skinbase_vertex>
          #include <beginnormal_vertex>
          #include <skinnormal_vertex>
          #include <begin_vertex>
          #include <morphtarget_vertex>
          #include <skinning_vertex>

          vec3 worldNormal = normalize(mat3(modelMatrix) * objectNormal);
          vec4 wp = modelMatrix * vec4(transformed, 1.0);

          #ifdef K_INK
            float camDist = length(wp.xyz - uEye);
            float thick = clamp(camDist * 0.0021, 0.0032, 0.032);
            wp.xyz += worldNormal * thick;
          #endif

          vW = wp.xyz;
          vN = worldNormal;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: COMMON_GLSL + /* glsl */ `
        uniform sampler2D uMap;
        uniform sampler2D uCrackMap;
        uniform vec3 uTint;
        uniform vec3 uRimColor;
        uniform float uRimStrength;
        uniform float uBreak;
        uniform float uTelegraph;
        uniform float uTelegraphLock;
        uniform float uHitFlash;
        uniform float uDamageTint;

        varying vec3 vW;
        varying vec3 vN;
        varying vec2 vUv;
        varying vec3 vCol;

        void main() {
          #ifdef K_INK
            gl_FragColor = vec4(applyFog(INK_LIN, vW), 0.0);
            return;
          #endif

          vec3 N = normalize(vN);
          vec3 V = normalize(uEye - vW);

          vec3 albedo = uTint * vCol;
          #ifdef HAS_MAP
            vec3 texCol = texture2D(uMap, vUv).rgb;
            // Convert sRGB face/mask map cleanly into linear working space.
            albedo *= pow(max(texCol, vec3(0.0)), vec3(2.2));
          #endif

          // Hybrid world-sun + line-to-eye fill (VISUAL_RULES.md Section 4.4)
          // guarantees zero black silhouettes even in deep monsoon shadow.
          vec3 sideFillDir = normalize(cross(vec3(0.0, 1.0, 0.0), V) + vec3(0.0, 0.35, 0.001));
          float sunDot = dot(N, uSunDir);
          float sh = sunDot > 0.02 ? sunlit(vW, N) : 0.0;
          float fillDot = max(dot(N, sideFillDir), 0.0) * 0.30 + (0.5 + 0.5 * N.y) * 0.24;
          float hybridLit = clamp(max(sunDot, 0.0) * (0.45 + 0.55 * sh) + fillDot, 0.0, 1.0);

          vec3 litCol = albedo * mix(vec3(0.95, 0.97, 1.06), vec3(1.16, 1.06, 0.92), uWeather);
          vec3 midCol = albedo * mix(vec3(0.76, 0.80, 0.92), vec3(0.92, 0.86, 0.82), uWeather);
          vec3 shdCol = albedo * vec3(0.38, 0.44, 0.62) + uStoneShadow * 0.28;

          #ifdef K_FACE
            // Smooth egg-normal skin lighting without harsh crease steps.
            float smoothRamp = smoothstep(0.12, 0.72, hybridLit);
            vec3 col = mix(mix(shdCol, midCol, 0.65), litCol, smoothRamp);
          #else
            vec3 col = paint3(litCol, midCol, shdCol, hybridLit);
          #endif

          // Clean Fresnel hero/boss rim band, smoothly attenuated on dark hair (< 0.08 luma)
          // to eliminate sparkling white pixel static across thin curved hair locks.
          float fres = pow(1.0 - max(dot(N, V), 0.0), 2.6);
          float albedoLuma = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
          float darkHairAtten = mix(0.18, 1.0, smoothstep(0.02, 0.14, albedoLuma));
          float rimBand = smoothstep(0.38, 0.76, fres) * darkHairAtten;
          col = mix(col, uRimColor, rimBand * uRimStrength * (0.65 + 0.35 * uWeather));

          float glow = 0.0;

          // Storm-Warden progressive molten-gold mask crack channel (uBreak: 0 -> 1).
          #ifdef IS_WARDEN
            if (uBreak > 0.01) {
              float crackMask = 0.0;
              #ifdef HAS_CRACK_MAP
                vec3 br = texture2D(uCrackMap, vUv).rgb;
                crackMask = smoothstep(0.30, 0.60, br.r) * step(br.g, uBreak) * step(0.02, br.g);
                crackMask = max(crackMask, smoothstep(0.35, 0.65, br.b) * uBreak);
              #else
                float n1 = abs(noise2(vUv * 12.0) - 0.5);
                float n2 = abs(noise2(vUv * 23.0 + 4.2) - 0.5);
                crackMask = (1.0 - smoothstep(0.01, 0.045 * uBreak, min(n1, n2))) * smoothstep(0.15, 0.45, uBreak);
              #endif
              vec3 crackGold = vec3(0.9131, 0.5149, 0.0782) * 1.45;
              col = mix(col, crackGold, crackMask * 0.92);
              glow = max(glow, crackMask * 0.85);
            }
          #endif

          // Reserved danger telegraph ember (#E84A27) -> deflect aim-lock flash (#FFF5D1).
          if (uTelegraph > 0.01) {
            vec3 telCol = mix(
              vec3(0.8070, 0.0685, 0.0203),
              vec3(1.0000, 0.9131, 0.6376),
              clamp(uTelegraphLock, 0.0, 1.0)
            );
            float telRim = (0.12 + 0.88 * fres) * uTelegraph;
            col = mix(col, telCol * 1.35, telRim * 0.65);
            glow = max(glow, telRim * (0.45 + 0.55 * uTelegraphLock));
          }

          // Low-HP subtle warm ember edge or hit impact flash.
          if (uDamageTint > 0.01) {
            col = mix(col, vec3(0.8070, 0.0685, 0.0203), uDamageTint * fres * 0.35);
          }
          if (uHitFlash > 0.01) {
            col = mix(col, vec3(1.0000, 0.9131, 0.6376) * 1.15, uHitFlash * 0.55);
            glow = max(glow, uHitFlash * 0.45);
          }

          gl_FragColor = vec4(applyFog(col, vW), glow);
        }
      `,
    });
  }

  function createBellMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uRingGlow: { value: 0 },
      },
      vertexColors: true,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec3 vW;
        varying vec3 vN;
        varying vec3 vCol;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          #if defined(USE_COLOR_ALPHA)
            vCol = color.rgb;
          #elif defined(USE_COLOR)
            vCol = color;
          #else
            vCol = vec3(1.0);
          #endif
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vW = wp.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: COMMON_GLSL + /* glsl */ `
        uniform float uRingGlow;
        varying vec3 vW;
        varying vec3 vN;
        varying vec3 vCol;
        varying vec2 vUv;

        void main() {
          if (uBellAside > 0.5) aside(vW);
          vec3 N = normalize(vN);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(uEye - vW);
          float ndl = max(dot(N, uSunDir), 0.0);
          float sh = ndl > 0.02 ? sunlit(vW, N) : 0.0;
          float lit = ndl * (0.4 + 0.6 * sh);

          // Cool verdigris patina body with polished gold strike rim at lower lip (vUv.y < 0.24).
          float goldBand = (1.0 - smoothstep(0.14, 0.26, vUv.y)) +
                           smoothstep(0.68, 0.72, vUv.y) * (1.0 - smoothstep(0.75, 0.79, vUv.y));
          goldBand = clamp(goldBand, 0.0, 1.0);
          vec3 patina = vec3(0.0467, 0.1946, 0.1559);
          vec3 gold = vec3(0.6584, 0.3712, 0.0723);
          vec3 base = mix(patina, gold, goldBand) * vCol;
          // Darken inner bell cavity slightly so interior reads as hollow cast bronze, never transparent.
          if (!gl_FrontFacing) base *= 0.45;

          vec3 L = base * 1.38 + gold * (0.14 + 0.18 * uWeather);
          vec3 M = base * 0.92;
          vec3 S = base * vec3(0.32, 0.44, 0.62) + uStoneShadow * 0.22;
          vec3 col = paint3(L, M, S, lit);

          // Metallic bronze specular glint + Fresnel rim.
          vec3 H = normalize(uSunDir + V);
          float spec = smoothstep(0.84, 0.95, max(dot(N, H), 0.0));
          float fres = pow(1.0 - max(dot(N, V), 0.0), 2.5);
          col += vec3(0.95, 0.78, 0.42) * (spec * 0.55 + fres * 0.25);

          // Harmonic golden aura when ready to strike or newly rung.
          float glow = spec * 0.45 * (0.4 + 0.6 * uWeather);
          if (uRingGlow > 0.01) {
            float pulse = 0.72 + 0.28 * sin(uTime * 4.5);
            vec3 ringCol = vec3(1.0000, 0.8200, 0.3600) * 1.45;
            col += ringCol * uRingGlow * pulse * (0.28 + 0.72 * fres + 0.45 * goldBand);
            glow = max(glow, uRingGlow * pulse * 0.85);
          }

          gl_FragColor = vec4(applyFog(col, vW), glow);
        }
      `,
    });
  }

  function createJaliMaterial() {
    return new THREE.ShaderMaterial({
      uniforms,
      vertexColors: true,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec3 vW;
        varying vec3 vN;
        varying vec3 vCol;
        void main() {
          vec4 p = vec4(position, 1.0);
          vec3 n = normal;
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
            n = mat3(instanceMatrix) * n;
          #endif
          vec4 wp = modelMatrix * p;
          vW = wp.xyz;
          vN = normalize(mat3(modelMatrix) * n);
          #if defined(USE_COLOR_ALPHA)
            vCol = color.rgb;
          #elif defined(USE_COLOR)
            vCol = color;
          #else
            vCol = vec3(1.0);
          #endif
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: COMMON_GLSL + /* glsl */ `
        varying vec3 vW;
        varying vec3 vN;
        varying vec3 vCol;

        void main() {
          aside(vW);
          vec3 N = normalize(vN);
          if (!gl_FrontFacing) N = -N;
          float ndl = max(dot(N, uSunDir), 0.0);
          float sh = ndl > 0.02 ? sunlit(vW, N) : 0.0;
          float lit = ndl * (0.35 + 0.65 * sh);

          vec3 teak = vec3(0.1559, 0.0578, 0.0252) * vCol;
          float woodGrain = (noise2(vW.xy * 6.0 + vW.z * 4.0) - 0.5) * 0.14;
          vec3 L = teak * (1.55 + woodGrain) + vec3(0.06, 0.025, 0.008) * (0.4 + 0.6 * uWeather);
          vec3 M = teak * (1.02 + woodGrain * 0.5);
          vec3 S = mix(teak * vec3(0.36, 0.44, 0.66), uStoneShadow, 0.45);
          vec3 col = paint3(L, M, S, lit);

          gl_FragColor = vec4(applyFog(col, vW), 0.0);
        }
      `,
    });
  }

  function createBannerMaterial() {
    return new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: WIND_VERTEX_GLSL + /* glsl */ `
        varying vec3 vW;
        varying vec3 vN;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          wp.xyz = blowVertex(wp.xyz);
          vW = wp.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: COMMON_GLSL + /* glsl */ `
        varying vec3 vW;
        varying vec3 vN;
        varying vec2 vUv;

        void main() {
          aside(vW);
          vec3 N = normalize(vN);
          if (!gl_FrontFacing) N = -N;
          float ndl = max(dot(N, uSunDir), 0.0);
          float sh = ndl > 0.02 ? sunlit(vW, N) : 0.0;
          float lit = ndl * (0.45 + 0.55 * sh) + 0.12;

          // Muted terracotta (#B8532A) — intentionally darker/duller than Kavi's saffron.
          vec3 cloth = vec3(0.4793, 0.0865, 0.0232);
          float border = step(abs(vUv.x - 0.5), 0.43) * step(0.40, abs(vUv.x - 0.5));
          float hem = step(0.07, vUv.y) * step(vUv.y, 0.13);
          vec3 woven = vec3(0.6584, 0.3712, 0.0723) * 0.72;
          vec3 base = mix(cloth, woven, clamp(border + hem, 0.0, 1.0));

          vec3 L = base * 1.24;
          vec3 M = base * 0.88;
          vec3 S = base * vec3(0.32, 0.38, 0.58) + uStoneShadow * 0.25;
          vec3 col = paint3(L, M, S, lit);

          gl_FragColor = vec4(applyFog(col, vW), 0.0);
        }
      `,
    });
  }

  function createBrazierMaterial() {
    return new THREE.ShaderMaterial({
      uniforms,
      vertexColors: true,
      vertexShader: /* glsl */ `
        varying vec3 vW;
        varying vec3 vN;
        varying vec3 vCol;
        void main() {
          #if defined(USE_COLOR_ALPHA)
            vCol = color.rgb;
          #elif defined(USE_COLOR)
            vCol = color;
          #else
            vCol = vec3(1.0);
          #endif
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vW = wp.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: COMMON_GLSL + /* glsl */ `
        varying vec3 vW;
        varying vec3 vN;
        varying vec3 vCol;
        void main() {
          vec3 N = normalize(vN);
          float lit = max(dot(N, uSunDir), 0.0) * 0.75 + 0.2;
          vec3 brass = vec3(0.28, 0.18, 0.08) * vCol;
          vec3 col = paint3(brass * 1.45, brass, brass * vec3(0.35, 0.42, 0.65), lit);
          gl_FragColor = vec4(applyFog(col, vW), 0.0);
        }
      `,
    });
  }

  function createEmberMaterial() {
    return new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uAir;
        varying vec3 vW;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float h = uv.y;
          float seed = position.x * 1.7 + position.z * 2.3;
          float swayX = (sin(uTime * 8.5 + seed + h * 4.8) * 0.08 + 0.05 * uAir) * h * h;
          float swayZ = (cos(uTime * 7.2 + seed * 1.3 + h * 4.2) * 0.07 + 0.03 * uAir) * h * h;
          p.x += swayX;
          p.z += swayZ;
          p.y += sin(uTime * 11.0 + seed) * 0.04 * h;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vW = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: COMMON_GLSL + /* glsl */ `
        varying vec3 vW;
        varying vec2 vUv;
        void main() {
          // Sculpted organic teardrop flame silhouette via animated domain noise (zero traffic-cone triangles!).
          float x = abs(vUv.x * 2.0 - 1.0);
          float y = vUv.y;
          float n = noise2(vec2(vUv.x * 3.2 + vW.x, y * 4.5 - uTime * 3.8));
          float halfW = pow(max(0.0, 1.0 - y), 0.72) * (0.72 + 0.32 * sin(y * 3.14159)) + (n - 0.5) * 0.24 * y;
          float shape = 1.0 - smoothstep(halfW - 0.16, halfW + 0.04, x);
          float vertical = smoothstep(0.0, 0.14, y) * (1.0 - smoothstep(0.76, 1.0, y));
          float alpha = shape * vertical * 0.92;
          if (alpha < 0.04) discard;

          float flick = 0.88 + 0.16 * sin(uTime * 13.0 + vW.x * 2.7 + vW.z * 2.1);
          // Warm hearth ember core (#FF9A3C) -> fiery orange mid -> crimson-amber curling tip.
          vec3 core = vec3(1.22, 0.56, 0.10) * flick;
          vec3 mid = vec3(1.05, 0.30, 0.035) * flick;
          vec3 tip = vec3(0.68, 0.10, 0.015) * flick;
          vec3 col = mix(core, mid, smoothstep(0.14, 0.55, y));
          col = mix(col, tip, smoothstep(0.55, 0.96, y));
          gl_FragColor = vec4(applyFog(col, vW), alpha);
        }
      `,
    });
  }

  function createContactShadowMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0.48 },
      },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r >= 1.0) discard;
          float alpha = (1.0 - smoothstep(0.25, 1.0, r)) * uOpacity;
          gl_FragColor = vec4(0.0065, 0.0110, 0.0273, alpha);
        }
      `,
    });
  }

  // ---- Public API ----

  const look = {
    uniforms,
    sky,
    mobile,
    colors: COLORS,

    get weather() {
      return uniforms.uWeather.value;
    },

    get snap() {
      return uniforms.uSnap.value;
    },

    setWeather(u, { immediate = false, duration = 3.0 } = {}) {
      weatherTarget = Math.min(1, Math.max(0, Number(u) || 0));
      if (immediate) {
        uniforms.uWeather.value = weatherTarget;
        applyWeatherPalette(weatherTarget);
      } else {
        weatherRate = 3.2 / Math.max(0.25, duration);
      }
    },

    setReducedMotion(enabled) {
      uniforms.uReducedMotion.value = enabled ? 1 : 0;
    },

    setBellAside(on) {
      uniforms.uBellAside.value = on ? 1.0 : 0.0;
    },

    setRenderScale(scale = 1.0) {
      const s = Number.isFinite(scale) ? scale : 1.0;
      uniforms.uCrisp.value = Math.min(0.85, Math.max(0.0, (1.0 - s) * 1.25));
    },

    setHero(pos, vel) {
      if (pos) {
        uniforms.uHeroPos.value.copy(pos);
        uniforms.uWake.value.set(pos.x, pos.y + 0.9, pos.z, 0);
      }
      if (vel) {
        _velScratch.copy(vel);
        const speed = _velScratch.length();
        uniforms.uWake.value.w = Math.min(1, speed / 14);
        if (speed > 0.1) {
          uniforms.uRush.value.copy(_velScratch).divideScalar(speed);
        } else {
          uniforms.uRush.value.set(0, 0, 0);
        }
      }
    },

    // Trigger Kurosawa black-and-gold woodblock snap (0.35s minimum anti-strobe cooldown).
    triggerSnap(sec = 0.14, screenXY = null, { force = false } = {}) {
      if (!force && snapCooldown > 0) return false;
      snapHold = Math.max(0.04, Math.min(0.28, sec));
      snapCooldown = 0.35;
      uniforms.uSnap.value = 1.0;
      if (screenXY) {
        const sx = Array.isArray(screenXY) ? screenXY[0] : screenXY.x;
        const sy = Array.isArray(screenXY) ? screenXY[1] : screenXY.y;
        uniforms.uSnapAt.value.set(
          Math.min(0.95, Math.max(0.05, Number.isFinite(sx) ? sx : 0.5)),
          Math.min(0.95, Math.max(0.05, Number.isFinite(sy) ? sy : 0.5)),
        );
      } else {
        uniforms.uSnapAt.value.set(0.5, 0.52);
      }
      return true;
    },

    clearSnap() {
      snapHold = 0;
      snapCooldown = 0;
      uniforms.uSnap.value = 0;
    },

    // Call once per rendered frame AFTER eye.follow(...) so uEye never lags cam.position.
    update(dt = 1 / 60, heroPos = null, heroVel = null) {
      const step = Math.min(0.1, Math.max(0, dt));
      uniforms.uTime.value += step;

      if (Math.abs(uniforms.uWeather.value - weatherTarget) > 0.0002) {
        const k = 1 - Math.exp(-weatherRate * step);
        uniforms.uWeather.value += (weatherTarget - uniforms.uWeather.value) * k;
        if (Math.abs(uniforms.uWeather.value - weatherTarget) <= 0.0005) {
          uniforms.uWeather.value = weatherTarget;
        }
        applyWeatherPalette(uniforms.uWeather.value);
      }

      if (snapCooldown > 0) {
        snapCooldown = Math.max(0, snapCooldown - step);
      }
      if (snapHold > 0) {
        snapHold = Math.max(0, snapHold - step);
        uniforms.uSnap.value = 1.0;
      } else if (uniforms.uSnap.value > 0) {
        uniforms.uSnap.value *= Math.exp(-14 * step);
        if (uniforms.uSnap.value < 0.003) {
          uniforms.uSnap.value = 0;
        }
      }

      if (cam) {
        uniforms.uEye.value.copy(cam.position);
      }
      if (heroPos) {
        look.setHero(heroPos, heroVel);
      }
    },

    registerShadowCaster(mesh) {
      if (shadow) shadow.register(mesh);
    },

    resize(w, h, dpr = 1) {
      if (!finish) return;
      finish.resize(w * dpr, h * dpr);
    },

    render(waterSystem = null) {
      if (!hasGL) return;
      if (cam) {
        uniforms.uEye.value.copy(cam.position);
      }
      if (shadow) {
        shadow.tick(gl, scene, uniforms.uHeroPos.value, uniforms.uSunDir.value, false);
      }
      if (waterSystem && typeof waterSystem.renderMirror === 'function') {
        waterSystem.renderMirror(gl, scene, cam);
      }
      finish.draw(scene, cam);
    },

    // Unseen boot shader/pipeline warm-up so first hit & first mirror frame never hitch.
    warm(renderer, targetScene, targetCam, extraMeshes = [], waterSystem = null) {
      const activeGl = renderer || gl;
      const activeScene = targetScene || scene;
      const activeCam = targetCam || cam;
      if (!activeGl || !activeScene || !activeCam) return;

      const saved = [];
      for (let i = 0; i < extraMeshes.length; i++) {
        const m = extraMeshes[i];
        if (!m) continue;
        saved.push([m, m.visible]);
        m.visible = true;
      }

      if (typeof activeGl.compile === 'function') {
        activeGl.compile(activeScene, activeCam);
      }
      if (shadow) {
        shadow.tick(activeGl, activeScene, uniforms.uHeroPos.value, uniforms.uSunDir.value, true);
      }
      if (waterSystem && typeof waterSystem.renderMirror === 'function') {
        waterSystem.renderMirror(activeGl, activeScene, activeCam);
      }
      if (finish) {
        const prevSnap = uniforms.uSnap.value;
        uniforms.uSnap.value = 1.0;
        finish.draw(activeScene, activeCam);
        uniforms.uSnap.value = prevSnap;
        finish.draw(activeScene, activeCam);
      }

      for (let i = 0; i < saved.length; i++) {
        saved[i][0].visible = saved[i][1];
      }
    },

    createStoneMaterial,
    createActorMaterial,
    createBellMaterial,
    createJaliMaterial,
    createBannerMaterial,
    createBrazierMaterial,
    createEmberMaterial,
    createContactShadowMaterial,

    dispose() {
      sky.geometry.dispose();
      sky.material.dispose();
      if (shadow) shadow.dispose();
      if (finish) finish.dispose();
    },
  };

  return look;
}
