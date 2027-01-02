// Coarse 14x4 Verlet cloth net (1/120s fixed substeps, max 4 substeps, 6 bone capsules,
// clean teleport re-hang > 2m) driving a smooth pleated high-res silk wind-sash mesh
// with 3-band satin gouache shading for Kavi and optional cloak tail for Storm-Warden.

import * as THREE from 'three';
import { COLORS, COMMON_GLSL } from './look.js';
import { sampleWind } from './weather.js';

export const CLOTH_COLS = 4;
export const CLOTH_ROWS = 14;
const NODE_COUNT = CLOTH_COLS * CLOTH_ROWS;
const FIXED_STEP = 1 / 120;
const MAX_SUBSTEPS = 4;
const TELEPORT_DIST_SQ = 4.0; // 2.0 m threshold for instant clean re-hang

const FINE_U = 18;
const FINE_V = 48;

let sharedFineGeo = null;
function getFineRibbonGeometry() {
  if (sharedFineGeo) return sharedFineGeo;
  const vertCount = (FINE_U + 1) * (FINE_V + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  for (let r = 0; r <= FINE_V; r++) {
    for (let c = 0; c <= FINE_U; c++) {
      const idx = r * (FINE_U + 1) + c;
      uvs[idx * 2] = c / FINE_U;
      uvs[idx * 2 + 1] = r / FINE_V;
      if (r < FINE_V && c < FINE_U) {
        const nextRow = idx + FINE_U + 1;
        indices.push(idx, idx + 1, nextRow, idx + 1, nextRow + 1, nextRow);
      }
    }
  }

  sharedFineGeo = new THREE.BufferGeometry();
  sharedFineGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  sharedFineGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  sharedFineGeo.setIndex(indices);
  return sharedFineGeo;
}

function createSashMaterial(look, opts) {
  const isWarden = opts.variant === 'warden';
  const outer = opts.outerColor || (isWarden ? COLORS.wardenCloak : [0.34, 0.21, 0.11]);
  const lining = opts.liningColor || (isWarden ? [0.0273, 0.0437, 0.0931] : [0.22, 0.13, 0.07]);
  const trim = opts.trimColor || (isWarden ? COLORS.wardenVerdigris : [0.88, 0.42, 0.05]);
  const accent = opts.accentColor || (isWarden ? COLORS.wardenRim : COLORS.kaviIvory);

  return new THREE.ShaderMaterial({
    uniforms: {
      ...look.uniforms,
      uNet: { value: null },
      uOuterCol: { value: new THREE.Vector3(outer[0], outer[1], outer[2]) },
      uLiningCol: { value: new THREE.Vector3(lining[0], lining[1], lining[2]) },
      uTrimCol: { value: new THREE.Vector3(trim[0], trim[1], trim[2]) },
      uAccentCol: { value: new THREE.Vector3(accent[0], accent[1], accent[2]) },
      uPleatAmp: { value: isWarden ? 0.038 : 0.024 },
      uStillnessGold: { value: 0 },
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform sampler2D uNet;
      uniform float uPleatAmp;

      varying vec3 vW;
      varying vec3 vN;
      varying vec2 vUv;
      varying float vPleat;

      const vec2 NET_SIZE = vec2(${CLOTH_COLS}.0, ${CLOTH_ROWS}.0);

      vec4 catmullWeights(float t) {
        float t2 = t * t;
        float t3 = t2 * t;
        return vec4(
          -0.5 * t3 + t2 - 0.5 * t,
           1.5 * t3 - 2.5 * t2 + 1.0,
          -1.5 * t3 + 2.0 * t2 + 0.5 * t,
           0.5 * t3 - 0.5 * t2
        );
      }

      vec3 fetchNode(vec2 ij) {
        vec2 c = clamp(ij, vec2(0.0), NET_SIZE - 1.0);
        vec3 p = texture2D(uNet, (c + 0.5) / NET_SIZE).xyz;
        if (all(equal(ij, c))) return p;
        vec2 mirror = clamp(2.0 * c - ij, vec2(0.0), NET_SIZE - 1.0);
        return 2.0 * p - texture2D(uNet, (mirror + 0.5) / NET_SIZE).xyz;
      }

      vec3 evalSurface(vec2 uv) {
        vec2 g = uv * (NET_SIZE - 1.0);
        vec2 base = min(floor(g), NET_SIZE - 2.0);
        vec2 f = g - base;
        vec4 wx = catmullWeights(f.x);
        vec4 wy = catmullWeights(f.y);
        vec3 acc = vec3(0.0);
        for (int y = 0; y < 4; y++) {
          vec3 row = vec3(0.0);
          for (int x = 0; x < 4; x++) {
            row += fetchNode(base + vec2(float(x) - 1.0, float(y) - 1.0)) * wx[x];
          }
          acc += row * wy[y];
        }
        return acc;
      }

      float evalPleat(vec2 uv) {
        float wave = uv.x * 6.283185 * 3.5 + sin(uv.x * 8.0 + 0.7) * 0.65 + sin(uv.y * 4.5 + uv.x * 4.0) * 0.30;
        return sin(wave) + 0.22 * sin(wave * 2.0 + 0.8);
      }

      void main() {
        vUv = uv;
        float edgeDist = abs(uv.x * 2.0 - 1.0);
        // Subtle swallowtail hem taper on the trailing tip of the wind-sash.
        float hemCut = 1.0 - 0.08 * edgeDist * edgeDist;
        vec2 t = vec2(uv.x, uv.y * hemCut);
        vec2 d = vec2(0.014, 0.010);

        vec3 p = evalSurface(t);
        vec3 px = evalSurface(min(t + vec2(d.x, 0.0), vec2(1.0))) - p;
        vec3 py = evalSurface(min(t + vec2(0.0, d.y), vec2(1.0))) - p;
        vec3 n = normalize(cross(py, px) + vec3(1e-6));

        float amp = (0.003 + uPleatAmp * smoothstep(0.05, 0.78, t.y)) * smoothstep(1.0, 0.90, edgeDist);
        float h0 = evalPleat(t);
        float h1 = evalPleat(t + vec2(d.x, 0.0));
        float h2 = evalPleat(t + vec2(0.0, d.y));
        vPleat = h0;

        p += n * h0 * amp;
        vec3 pn = normalize(cross(py + n * (h2 - h0) * amp, px + n * (h1 - h0) * amp) + vec3(1e-6));

        vW = p;
        vN = pn;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: COMMON_GLSL + /* glsl */ `
      uniform vec3 uOuterCol;
      uniform vec3 uLiningCol;
      uniform vec3 uTrimCol;
      uniform vec3 uAccentCol;
      uniform float uStillnessGold;

      varying vec3 vW;
      varying vec3 vN;
      varying vec2 vUv;
      varying float vPleat;

      void main() {
        vec3 N = normalize(vN);
        vec3 V = normalize(uEye - vW);
        bool isFront = gl_FrontFacing;
        if (dot(N, V) < 0.0) N = -N;

        // Edge border piping & delicate accent stripe along sash edges & hem.
        float edgeX = min(vUv.x, 1.0 - vUv.x);
        float edgeY = 1.0 - vUv.y;
        float e = min(edgeX * 1.15, edgeY * 1.45);
        float aa = fwidth(e) * 1.2 + 0.004;

        float outerBorder = smoothstep(0.032 - aa, 0.032 + aa, e) *
                            (1.0 - smoothstep(0.088 - aa, 0.088 + aa, e));
        float fineThread = smoothstep(0.105 - aa, 0.105 + aa, e) *
                           (1.0 - smoothstep(0.126 - aa, 0.126 + aa, e));

        vec3 base = isFront ? uOuterCol : uLiningCol;
        base = mix(base, uTrimCol, outerBorder);
        base = mix(base, uAccentCol, fineThread * 0.85);

        // 3-band satin gouache shading: cool dark valley -> cloth -> sunlit silk ridge.
        vec3 keyDir = normalize(uSunDir + V * 0.55);
        float s = dot(N, keyDir);
        float valley = smoothstep(-0.12, -0.90, vPleat * (isFront ? 1.0 : -1.0));
        float satinLit = clamp(s * 0.72 + 0.34 - valley * 0.28, 0.0, 1.0);

        vec3 lo = base * vec3(0.42, 0.44, 0.68) + uStoneShadow * 0.18;
        vec3 md = base;
        vec3 hi = base * 1.24 + uLiningCol * (0.14 + 0.14 * uWeather);
        vec3 col = paint3(hi, md, lo, satinLit);

        // Subtle satin ridge sheen & warm Fresnel silk edge.
        float fres = pow(1.0 - max(dot(N, V), 0.0), 2.4);
        col = mix(col, mix(uLiningCol, uAccentCol, 0.35), fres * 0.26);

        // Stillness Path mastery replay: fine woven molten-gold hem sheen.
        float glow = 0.0;
        if (uStillnessGold > 0.01) {
          float hemGold = clamp(outerBorder + fineThread + smoothstep(0.80, 0.96, vUv.y) * 0.55, 0.0, 1.0);
          vec3 goldSilk = vec3(0.95, 0.66, 0.14) * (1.15 + 0.35 * fres);
          col = mix(col, goldSilk, hemGold * uStillnessGold * 0.72);
          glow = hemGold * uStillnessGold * 0.32;
        }

        // Crisp thin Moebius contour along hem edge.
        col = mix(INK_LIN, col, smoothstep(0.016 - aa, 0.016 + aa, e));

        gl_FragColor = vec4(applyFog(col, vW), glow);
      }
    `,
  });
}

// 6 body capsule descriptors matching hero/warden skeleton bone names.
const CAPSULE_SPECS = [
  ['Hip', 'Neck', 0.22],
  ['Neck', 'Head', 0.15],
  ['L_Thigh', 'L_Calf', 0.14],
  ['R_Thigh', 'R_Calf', 0.14],
  ['L_Upperarm', 'L_Forearm', 0.11],
  ['R_Upperarm', 'R_Forearm', 0.11],
];

export function makeWindSash(scene, look, opts = {}) {
  const isWarden = opts.variant === 'warden';
  const length = opts.length ?? (isWarden ? 1.44 : 0.62);
  const topWidth = opts.topWidth ?? (isWarden ? 0.54 : 0.14);
  const bottomWidth = opts.bottomWidth ?? (isWarden ? 0.82 : 0.22);
  const attachHeight = opts.attachHeight ?? (isWarden ? 1.44 : 1.40);
  const gravity = isWarden ? -24.0 : -26.5;

  const pos = new Float32Array(NODE_COUNT * 3);
  const prev = new Float32Array(NODE_COUNT * 3);

  // Build structural, shear, and bending distance constraints once at init.
  const linkList = [];
  const nodeId = (r, c) => r * CLOTH_COLS + c;
  const rowWidth = (r) => {
    const t = r / (CLOTH_ROWS - 1);
    return topWidth + (bottomWidth - topWidth) * Math.pow(t, 0.85);
  };
  const segH = length / (CLOTH_ROWS - 1);

  for (let r = 0; r < CLOTH_ROWS; r++) {
    const stepW = rowWidth(r) / (CLOTH_COLS - 1);
    for (let c = 0; c < CLOTH_COLS; c++) {
      if (c + 1 < CLOTH_COLS) {
        linkList.push([nodeId(r, c), nodeId(r, c + 1), stepW, 1.0]);
      }
      if (r + 1 < CLOTH_ROWS) {
        linkList.push([nodeId(r, c), nodeId(r + 1, c), segH, 1.0]);
      }
      if (r + 1 < CLOTH_ROWS && c + 1 < CLOTH_COLS) {
        const diag = Math.hypot(stepW, segH);
        linkList.push([nodeId(r, c), nodeId(r + 1, c + 1), diag, 0.52]);
        linkList.push([nodeId(r, c + 1), nodeId(r + 1, c), diag, 0.52]);
      }
      if (r + 2 < CLOTH_ROWS) {
        linkList.push([nodeId(r, c), nodeId(r + 2, c), segH * 2, 0.08]);
      }
    }
  }

  const linkCount = linkList.length;
  const linkEnds = new Uint16Array(linkCount * 2);
  const linkRest = new Float32Array(linkCount * 2);
  for (let i = 0; i < linkCount; i++) {
    linkEnds[i * 2] = linkList[i][0] * 3;
    linkEnds[i * 2 + 1] = linkList[i][1] * 3;
    linkRest[i * 2] = linkList[i][2];
    linkRest[i * 2 + 1] = linkList[i][3];
  }

  // Float RGBA DataTexture storing local-to-world Verlet positions (4 cols x 14 rows).
  const texData = new Float32Array(NODE_COUNT * 4);
  const netTex = new THREE.DataTexture(
    texData,
    CLOTH_COLS,
    CLOTH_ROWS,
    THREE.RGBAFormat,
    THREE.FloatType,
  );
  netTex.minFilter = THREE.NearestFilter;
  netTex.magFilter = THREE.NearestFilter;
  netTex.generateMipmaps = false;
  netTex.needsUpdate = true;

  const material = createSashMaterial(look, opts);
  material.uniforms.uNet.value = netTex;

  const mesh = new THREE.Mesh(getFineRibbonGeometry(), material);
  mesh.name = isWarden ? 'ambar-warden-cloak' : 'ambar-kavi-sash';
  mesh.frustumCulled = false;
  if (scene) {
    scene.add(mesh);
  }

  // Pre-allocated scratch storage — strictly ZERO per-frame allocations.
  const capsules = new Float64Array(CAPSULE_SPECS.length * 8);
  const pinCoords = new Float32Array(CLOTH_COLS * 3);
  const _lastAnchor = new THREE.Vector3(1e9, 0, 0);
  const _right = new THREE.Vector3(1, 0, 0);
  const _back = new THREE.Vector3(0, 0, 1);
  const _up = new THREE.Vector3(0, 1, 0);
  const _shoulderL = new THREE.Vector3();
  const _shoulderR = new THREE.Vector3();
  const _hip = new THREE.Vector3();
  const _neck = new THREE.Vector3();
  const _boneA = new THREE.Vector3();
  const _boneB = new THREE.Vector3();
  const _wind = new THREE.Vector3();

  let acc = 0;
  let needsReset = true;
  let pinTopY = attachHeight;

  function computePins(anchorPos, backDir, bones) {
    _back.copy(backDir).normalize();
    _right.crossVectors(_up, _back);
    if (_right.lengthSq() < 1e-4) {
      _right.set(1, 0, 0);
    } else {
      _right.normalize();
    }

    const hasShoulders = Boolean(
      bones && bones.L_Upperarm && bones.R_Upperarm && bones.Neck,
    );
    if (hasShoulders) {
      _shoulderL.setFromMatrixPosition(bones.L_Upperarm.matrixWorld).sub(anchorPos);
      _shoulderR.setFromMatrixPosition(bones.R_Upperarm.matrixWorld).sub(anchorPos);
      _neck.setFromMatrixPosition(bones.Neck.matrixWorld).sub(anchorPos);
      if (bones.Hip) {
        _hip.setFromMatrixPosition(bones.Hip.matrixWorld).sub(anchorPos);
      } else {
        _hip.set(0, _neck.y - 0.54, 0);
      }
    } else {
      const halfW = topWidth * 0.5;
      _shoulderL.copy(_right).multiplyScalar(-halfW - 0.08).setY(attachHeight + 0.36);
      _shoulderR.copy(_right).multiplyScalar(halfW).setY(attachHeight + 0.36);
      _hip.set(0, attachHeight - 0.06, 0);
      _neck.set(0, attachHeight + 0.44, 0);
    }

    if (isWarden) {
      // Storm-Warden cloak spans full shoulders cleanly behind the collar.
      pinTopY = (_shoulderL.y + _shoulderR.y) * 0.5 + 0.04;
      for (let c = 0; c < CLOTH_COLS; c++) {
        const t = c / (CLOTH_COLS - 1);
        const e = Math.abs(t - 0.5) * 2;
        const backOff = 0.13 - 0.03 * e * e;
        const yOff = 0.035 - 0.025 * e * e;
        pinCoords[c * 3 + 0] = _shoulderR.x + (_shoulderL.x - _shoulderR.x) * t + _back.x * backOff;
        pinCoords[c * 3 + 1] = _shoulderR.y + (_shoulderL.y - _shoulderR.y) * t + yOff + _back.y * backOff;
        pinCoords[c * 3 + 2] = _shoulderR.z + (_shoulderL.z - _shoulderR.z) * t + _back.z * backOff;
      }
      return;
    }

    // Kavi's earth-ochre shawl-tail: anchored cleanly beneath the upper-back
    // draped rain-shawl (off the hip so it never clashes with the split skirt).
    const midX = (_shoulderL.x + _shoulderR.x) * 0.5;
    const midY = (_shoulderL.y + _shoulderR.y) * 0.5 - 0.04;
    const midZ = (_shoulderL.z + _shoulderR.z) * 0.5;
    const knotX = (_neck.x * 0.25 + midX * 0.75) + _right.x * 0.06 + _back.x * 0.14;
    const knotY = midY;
    const knotZ = (_neck.z * 0.25 + midZ * 0.75) + _right.z * 0.06 + _back.z * 0.14;
    pinTopY = knotY + 0.03;
    const halfTop = topWidth * 0.5;

    for (let c = 0; c < CLOTH_COLS; c++) {
      const t = c / (CLOTH_COLS - 1);
      const span = (0.5 - t) * 2.0; // +1 right -> -1 left
      pinCoords[c * 3 + 0] = knotX + _right.x * (span * halfTop);
      pinCoords[c * 3 + 1] = knotY + span * 0.018;
      pinCoords[c * 3 + 2] = knotZ + _right.z * (span * halfTop);
    }
  }

  function updateCapsules(anchorPos, bones) {
    for (let i = 0; i < CAPSULE_SPECS.length; i++) {
      const [nameA, nameB, rawRad] = CAPSULE_SPECS[i];
      // Keep torso capsule slightly tighter for Kavi's shawl-tail so it sits flush against his back.
      const rad = !isWarden && i === 0 ? 0.16 : rawRad;
      if (bones && bones[nameA] && bones[nameB]) {
        _boneA.setFromMatrixPosition(bones[nameA].matrixWorld).sub(anchorPos);
        _boneB.setFromMatrixPosition(bones[nameB].matrixWorld).sub(anchorPos);
      } else {
        if (i === 0) {
          _boneA.set(0, 0.92, 0);
          _boneB.set(0, 1.46, 0);
        } else if (i === 1) {
          _boneA.set(0, 1.48, 0);
          _boneB.set(0, 1.72, 0);
        } else if (i === 2) {
          _boneA.copy(_right).multiplyScalar(-0.11).setY(0.88);
          _boneB.copy(_right).multiplyScalar(-0.11).setY(0.46);
        } else if (i === 3) {
          _boneA.copy(_right).multiplyScalar(0.11).setY(0.88);
          _boneB.copy(_right).multiplyScalar(0.11).setY(0.46);
        } else if (i === 4) {
          _boneA.copy(_right).multiplyScalar(-0.22).setY(1.38);
          _boneB.copy(_right).multiplyScalar(-0.24).setY(1.06);
        } else {
          _boneA.copy(_right).multiplyScalar(0.22).setY(1.38);
          _boneB.copy(_right).multiplyScalar(0.24).setY(1.06);
        }
      }
      const ex = _boneB.x - _boneA.x;
      const ey = _boneB.y - _boneA.y;
      const ez = _boneB.z - _boneA.z;
      const lenSq = ex * ex + ey * ey + ez * ez || 1.0;
      const off = i * 8;
      capsules[off + 0] = _boneA.x;
      capsules[off + 1] = _boneA.y;
      capsules[off + 2] = _boneA.z;
      capsules[off + 3] = ex;
      capsules[off + 4] = ey;
      capsules[off + 5] = ez;
      capsules[off + 6] = lenSq;
      capsules[off + 7] = rad;
    }
  }

  function hangCleanly(anchorPos, backDir, bones) {
    computePins(anchorPos, backDir, bones);
    const sideDrift = isWarden ? 0 : 0.004;
    const backDrift = isWarden ? 0.022 : 0.018;
    for (let r = 0; r < CLOTH_ROWS; r++) {
      for (let c = 0; c < CLOTH_COLS; c++) {
        const idx = (r * CLOTH_COLS + c) * 3;
        const px = pinCoords[c * 3 + 0] + _back.x * (r * backDrift) + _right.x * (r * sideDrift);
        const py = pinCoords[c * 3 + 1] - r * segH;
        const pz = pinCoords[c * 3 + 2] + _back.z * (r * backDrift) + _right.z * (r * sideDrift);
        pos[idx] = prev[idx] = px;
        pos[idx + 1] = prev[idx + 1] = py;
        pos[idx + 2] = prev[idx + 2] = pz;
      }
    }
    acc = 0;
    _lastAnchor.copy(anchorPos);
    needsReset = false;
    uploadTexture(anchorPos);
  }

  function uploadTexture(anchorPos) {
    for (let i = 0; i < NODE_COUNT; i++) {
      const p3 = i * 3;
      const t4 = i * 4;
      texData[t4 + 0] = pos[p3 + 0] + anchorPos.x;
      texData[t4 + 1] = pos[p3 + 1] + anchorPos.y;
      texData[t4 + 2] = pos[p3 + 2] + anchorPos.z;
      texData[t4 + 3] = 1.0;
    }
    netTex.needsUpdate = true;
  }

  return {
    mesh,
    material,
    cols: CLOTH_COLS,
    rows: CLOTH_ROWS,

    reset(anchorPos, backDir = _back, bones = null) {
      if (anchorPos) {
        hangCleanly(anchorPos, backDir, bones);
      } else {
        needsReset = true;
      }
    },

    setVisible(visible) {
      mesh.visible = Boolean(visible);
    },

    setStillnessGold(enabled) {
      material.uniforms.uStillnessGold.value = enabled ? 1.0 : 0.0;
    },

    update(dt, anchorPos, vel, backDir, floorY = -999, bones = null) {
      if (!anchorPos) return;
      const bd = backDir || _back;

      // Teleport guard: re-hang cleanly when actor moves > 2 m in one tick.
      if (needsReset || anchorPos.distanceToSquared(_lastAnchor) > TELEPORT_DIST_SQ) {
        hangCleanly(anchorPos, bd, bones);
        return;
      }
      _lastAnchor.copy(anchorPos);

      computePins(anchorPos, bd, bones);
      updateCapsules(anchorPos, bones);

      const time = look.uniforms.uTime.value;
      sampleWind(anchorPos.x, anchorPos.z, time, look.uniforms.uAir.value, _wind);

      const vxActor = vel ? vel.x : 0;
      const vyActor = vel ? vel.y : 0;
      const vzActor = vel ? vel.z : 0;
      const horizSpeed = Math.hypot(vxActor, vzActor);
      const speed = Math.hypot(vxActor, vyActor, vzActor);
      const dragCap = Math.min(0.62, 11.0 / Math.max(1, speed));

      // Gentle ambient breeze when standing/fighting; sleek backward sweep when sprinting/gliding.
      const runRatio = Math.min(1, horizSpeed / 12.0);
      const sideBias = isWarden ? 0 : -(0.55 + 0.95 * runRatio);
      const windScale = 0.24 + 0.22 * runRatio;

      const wx = -vxActor * dragCap + _wind.x * windScale + _back.x * (0.45 + 0.65 * runRatio) + _right.x * sideBias;
      const wy = -Math.max(-4, Math.min(12, vyActor)) * dragCap * 0.45 - 2.2;
      const wz = -vzActor * dragCap + _wind.z * windScale + _back.z * (0.45 + 0.65 * runRatio) + _right.z * sideBias;

      // CRITICAL: Never allow a stale floorY > anchorPos.y to shove the sash upward above feet!
      const rawFloor = Number.isFinite(floorY) ? floorY - anchorPos.y + 0.04 : -2.0;
      const localFloor = Math.min(0.06, rawFloor);
      // Keep every sash node strictly below shoulder height so it can never curl behind Kavi's head.
      const maxSashY = isWarden ? pinTopY + 0.10 : pinTopY + 0.05;

      const capLen = capsules.length;
      const neckX = _neck.x;
      const neckY = _neck.y;
      const neckZ = _neck.z;
      const bx = _back.x;
      const by = _back.y;
      const bz = _back.z;

      acc = Math.min(MAX_SUBSTEPS * FIXED_STEP, acc + Math.max(0, dt));
      const dtSq = FIXED_STEP * FIXED_STEP;

      let steps = 0;
      while (acc >= FIXED_STEP && steps < MAX_SUBSTEPS) {
        acc -= FIXED_STEP;
        steps++;

        for (let i = CLOTH_COLS; i < NODE_COUNT; i++) {
          const j = i * 3;
          const r = (i / CLOTH_COLS) | 0;
          const c = i % CLOTH_COLS;

          const vx = pos[j] - prev[j];
          const vy = pos[j + 1] - prev[j + 1];
          const vz = pos[j + 2] - prev[j + 2];

          const rx = wx - vx / FIXED_STEP;
          const ry = wy - vy / FIXED_STEP;
          const rz = wz - vz / FIXED_STEP;
          const relSpeed = Math.hypot(rx, ry, rz);
          const flutter =
            Math.sin(time * 9.0 - r * 0.62 + c * 0.65) * 0.28 * relSpeed * (r / CLOTH_ROWS);

          prev[j] = pos[j];
          prev[j + 1] = pos[j + 1];
          prev[j + 2] = pos[j + 2];

          pos[j] += vx * 0.982 + (rx * 1.40 + _right.x * flutter * 0.40) * dtSq;
          pos[j + 1] += vy * 0.982 + (gravity + ry * 1.20) * dtSq;
          pos[j + 2] += vz * 0.982 + (rz * 1.40 + _right.z * flutter * 0.40) * dtSq;
        }

        // Pin top row firmly to waist/collar anchors.
        for (let c = 0; c < CLOTH_COLS; c++) {
          const j = c * 3;
          pos[j] = prev[j] = pinCoords[j];
          pos[j + 1] = prev[j + 1] = pinCoords[j + 1];
          pos[j + 2] = prev[j + 2] = pinCoords[j + 2];
        }

        // Constraint solver + 6-capsule body collision + safe floor & ceiling clamps.
        for (let iter = 0; iter < 4; iter++) {
          for (let e = 0; e < linkCount; e++) {
            const ia = linkEnds[e * 2];
            const ib = linkEnds[e * 2 + 1];
            const rest = linkRest[e * 2];
            const stiff = linkRest[e * 2 + 1];

            const dx = pos[ib] - pos[ia];
            const dy = pos[ib + 1] - pos[ia + 1];
            const dz = pos[ib + 2] - pos[ia + 2];
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;

            const wa = ia < CLOTH_COLS * 3 ? 0 : 1;
            const wb = ib < CLOTH_COLS * 3 ? 0 : 1;
            const wSum = wa + wb;
            if (wSum === 0) continue;

            const compress = d < rest ? 0.14 : 1.0;
            const factor = ((d - rest) / d) * stiff * compress / wSum;
            const fa = factor * wa;
            const fb = factor * wb;
            pos[ia] += dx * fa;
            pos[ia + 1] += dy * fa;
            pos[ia + 2] += dz * fa;
            pos[ib] -= dx * fb;
            pos[ib + 1] -= dy * fb;
            pos[ib + 2] -= dz * fb;
          }

          if ((iter & 1) === 0) {
            for (let j = CLOTH_COLS * 3; j < NODE_COUNT * 3; j += 3) {
              let x = pos[j];
              let y = pos[j + 1];
              let z = pos[j + 2];

              for (let l = 0; l < capLen; l += 8) {
                const ax = capsules[l];
                const ay = capsules[l + 1];
                const az = capsules[l + 2];
                const ex = capsules[l + 3];
                const ey = capsules[l + 4];
                const ez = capsules[l + 5];
                const invLenSq = capsules[l + 6];
                const rad = capsules[l + 7];

                let t = ((x - ax) * ex + (y - ay) * ey + (z - az) * ez) / invLenSq;
                if (t < 0) t = 0;
                else if (t > 1) t = 1;

                const dx = x - ax - ex * t;
                const dy = y - ay - ey * t;
                const dz = z - az - ez * t;
                const dSq = dx * dx + dy * dy + dz * dz;
                if (dSq < rad * rad && dSq > 1e-9) {
                  const push = rad / Math.sqrt(dSq) - 1.0;
                  x += dx * push;
                  // Keep capsule ejection horizontal so legs/hips never kick sash upward!
                  y += Math.min(0, dy * push);
                  z += dz * push;
                }
              }

              // Keep sash gently clear behind the torso plane.
              const backDot = (x - neckX) * bx + (y - neckY) * by + (z - neckZ) * bz;
              if (backDot < 0.08) {
                const pushBack = (0.08 - backDot) * 0.28;
                x += bx * pushBack;
                z += bz * pushBack;
              }

              if (y < localFloor) y = localFloor;
              if (y > maxSashY) y = maxSashY;
              pos[j] = x;
              pos[j + 1] = y;
              pos[j + 2] = z;
            }
          }
        }
      }

      uploadTexture(anchorPos);
    },

    dispose() {
      material.dispose();
      netTex.dispose();
    },
  };
}
