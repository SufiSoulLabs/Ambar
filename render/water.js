// Planar mirror-reflection water basins (oblique near-plane clip rendered EVERY frame
// at 0.55x desktop / 0.32x mobile), procedural raindrop rings, 8-slot dynamic impact
// ripple buffer, horizon-bent reflection fallback, and pooled ring-out water plumes.

import * as THREE from 'three';
import { COMMON_GLSL } from './look.js';

const MAX_RIPPLES = 8;
const PLUME_SLOTS = 6;
const DROPS_PER_PLUME = 18;
const TOTAL_PLUME_INSTANCES = PLUME_SLOTS * DROPS_PER_PLUME;

// Default basins matching DESIGN_BIBLE.md Section 2 when caller omits explicit basins.
// Vast monsoon valley river sheet at Y=0 extends cleanly into horizon mist (zero floating edge!).
export const DEFAULT_BASINS = [
  { id: 'valley-gorge-river', x0: -360, x1: 360, z0: -620, z1: 260, y: 0.0 },
  { id: 'passage-gutter', x0: -7.2, x1: 7.2, z0: -92, z1: -56, y: 4.0 },
  { id: 's2-lotus-w', x0: -20.2, x1: -16.6, z0: -150, z1: -94, y: 10.6 },
  { id: 's2-lotus-e', x0: 16.6, x1: 20.2, z0: -150, z1: -94, y: 10.6 },
  { id: 's4-mirror', x0: -19.6, x1: 19.6, z0: -343, z1: -281, y: 28.08 },
  { id: 's4-tank-w', x0: -24.2, x1: -19.6, z0: -336, z1: -288, y: 24.0 },
  { id: 's4-tank-e', x0: 19.6, x1: 24.2, z0: -336, z1: -288, y: 24.0 },
  { id: 's5-summit-ring', cx: 0, cz: -424, rIn: 11.8, rOut: 17.2, y: 56.05 },
];

function buildMergedWaterGeometry(basins) {
  const positions = [];
  const planeYs = [];
  const indices = [];
  let vertOffset = 0;

  for (let b = 0; b < basins.length; b++) {
    const basin = basins[b];
    if (typeof basin.rOut === 'number') {
      const segs = 48;
      const cx = basin.cx || 0;
      const cz = basin.cz || 0;
      const rIn = basin.rIn || 0;
      const rOut = basin.rOut;
      const y = basin.y;
      for (let i = 0; i <= segs; i++) {
        const ang = (i / segs) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        positions.push(cx + ca * rIn, y, cz + sa * rIn);
        planeYs.push(y);
        positions.push(cx + ca * rOut, y, cz + sa * rOut);
        planeYs.push(y);
      }
      for (let i = 0; i < segs; i++) {
        const a = vertOffset + i * 2;
        const c = a + 1;
        const d = a + 2;
        const e = a + 3;
        indices.push(a, d, c, c, d, e);
      }
      vertOffset += (segs + 1) * 2;
    } else {
      const { x0, x1, z0, z1, y } = basin;
      // Subdivide large sheets cleanly so vertex precision stays crisp across long distances.
      const nx = Math.max(1, Math.min(8, Math.ceil(Math.abs(x1 - x0) / 16)));
      const nz = Math.max(1, Math.min(10, Math.ceil(Math.abs(z1 - z0) / 18)));
      for (let iz = 0; iz <= nz; iz++) {
        const vz = z0 + ((z1 - z0) * iz) / nz;
        for (let ix = 0; ix <= nx; ix++) {
          const vx = x0 + ((x1 - x0) * ix) / nx;
          positions.push(vx, y, vz);
          planeYs.push(y);
        }
      }
      const row = nx + 1;
      for (let iz = 0; iz < nz; iz++) {
        for (let ix = 0; ix < nx; ix++) {
          const a = vertOffset + iz * row + ix;
          const bIdx = a + 1;
          const cIdx = a + row;
          const dIdx = cIdx + 1;
          // Winding faces +Y (upward).
          indices.push(a, cIdx, bIdx, bIdx, cIdx, dIdx);
        }
      }
      vertOffset += (nx + 1) * (nz + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aPlaneY', new THREE.Float32BufferAttribute(planeYs, 1));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function buildPlumeGeometry() {
  // Tapered teardrop splash column built as a lightweight 6-sided spindle.
  const geo = new THREE.CylinderGeometry(0.08, 0.36, 1.0, 6, 1, false);
  geo.translate(0, 0.5, 0);
  return geo;
}

export function makeWater(gl, scene, look, basins = DEFAULT_BASINS) {
  const activeBasins = Array.isArray(basins) && basins.length > 0 ? basins : DEFAULT_BASINS;
  const mobile = Boolean(look && look.mobile);
  const scale = mobile ? 0.32 : 0.55;
  const hasGL = Boolean(gl && typeof gl.render === 'function');
  const isWebGL2 = Boolean(hasGL && gl.capabilities && gl.capabilities.isWebGL2);

  const mirTarget = hasGL
    ? new THREE.WebGLRenderTarget(16, 16, {
        depthBuffer: true,
        samples: isWebGL2 ? (mobile ? 0 : 2) : 0,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      })
    : null;

  if (mirTarget && look.uniforms.uMir) {
    look.uniforms.uMir.value = mirTarget.texture;
  }

  const ripples = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -99, 0));
  let rippleCursor = 0;

  const waterUniforms = {
    ...look.uniforms,
    uMirPlaneY: { value: 0.0 },
    uMirReady: { value: mirTarget ? 1.0 : 0.0 },
    uRipples: { value: ripples },
  };

  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    transparent: false,
    vertexShader: /* glsl */ `
      attribute float aPlaneY;
      varying vec3 vW;
      varying float vPlaneY;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        vPlaneY = aPlaneY;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: COMMON_GLSL + /* glsl */ `
      uniform sampler2D uMir;
      uniform mat4 uMirM;
      uniform float uMirPlaneY;
      uniform float uMirReady;
      uniform vec4 uRipples[8];

      varying vec3 vW;
      varying float vPlaneY;

      void main() {
        vec3 toSurf = vW - uEye;
        float dist = length(toSurf);
        vec3 V = toSurf / max(dist, 1e-4);
        float up = abs(V.y);

        // Capillary monsoon wind ripples across the water sheet.
        float wA = noise2(vW.xz * vec2(0.58, 0.92) + uTime * vec2(0.18, 0.24) * uAir) - 0.5;
        float wB = noise2(vW.xz * vec2(2.10, 2.80) - uTime * vec2(0.32, 0.20) * uAir) - 0.5;
        float detailFade = 1.0 / (1.0 + dist * 0.045);
        vec2 waveOff = vec2(wA * 1.15 + wB * 0.55 * detailFade, wA * 0.85 - wB * 0.65 * detailFade);

        // 8-slot dynamic impact / footstep / ring-out expanding concentric rings.
        float ringGrad = 0.0;
        float ringFoam = 0.0;
        for (int i = 0; i < 8; i++) {
          vec4 rp = uRipples[i];
          float age = uTime - rp.z;
          if (age > 0.0 && age < 2.6 && rp.w > 0.01) {
            float d = length(vW.xz - rp.xy);
            float radius = age * 4.4;
            float env = exp(-abs(d - radius) * 2.2) * (1.0 - age / 2.6) * rp.w;
            float wave = sin((d - radius) * 9.5) * env;
            ringGrad += wave;
            ringFoam += max(0.0, wave) * 0.42;
          }
        }

        // Subtle standing ripple around Kavi when wading in shallow water (Mirror Court / Summit).
        float heroClear = abs(uHeroPos.y - vPlaneY);
        if (heroClear < 0.35) {
          float hd = length(vW.xz - uHeroPos.xz);
          float hWave = sin(hd * 7.5 - uTime * 4.8) * exp(-hd * 0.85) * smoothstep(0.15, 0.45, hd);
          ringGrad += hWave * 0.45;
          ringFoam += max(0.0, hWave) * 0.16;
        }

        // Procedural raindrop concentric rings while uWeather < 0.7.
        float rainRing = 0.0;
        float rainAmt = (1.0 - smoothstep(0.45, 0.72, uWeather)) * (1.0 - smoothstep(22.0, 68.0, dist));
        if (rainAmt > 0.01) {
          for (int i = 0; i < 2; i++) {
            vec2 g = vW.xz * (0.85 + 0.55 * float(i)) + float(i) * 17.3;
            vec2 cell = floor(g);
            vec2 f = fract(g) - 0.5;
            float seed = hash21(cell);
            float phase = fract(uTime * (0.9 + 0.55 * seed) + seed * 11.0);
            vec2 jitter = (vec2(hash21(cell + 3.1), hash21(cell + 9.7)) - 0.5) * 0.44;
            float l = length(f - jitter) - phase * 0.32;
            float band = 1.0 - smoothstep(0.008, 0.024 + dist * 0.001, abs(l));
            rainRing += band * (1.0 - phase) * (1.0 - phase);
          }
          rainRing *= rainAmt;
        }

        // Horizon-bent reflection ray so puddles & steep pools never look like black holes.
        vec3 bentN = normalize(vec3(
          waveOff.x * 0.045 + ringGrad * 0.06,
          1.0,
          waveOff.y * 0.045 + ringGrad * 0.06
        ));
        vec3 refRay = reflect(V, bentN);
        refRay.y = abs(refRay.y) * 0.35 + 0.12;
        vec3 skyRef = evalSky(refRay, true);

        // True oblique-clipped planar reflection for basins matching active mirror plane.
        vec3 reflected = skyRef;
        float planeMatch = 1.0 - smoothstep(0.20, 0.65, abs(vPlaneY - uMirPlaneY));
        if (uMirReady > 0.5 && planeMatch > 0.01) {
          vec4 proj = uMirM * vec4(vW, 1.0);
          vec2 uv = proj.xy / max(proj.w, 1e-4);
          uv += waveOff * vec2(0.004, 0.011) * smoothstep(0.0, 8.0, dist) + vec2(0.006, 0.012) * ringGrad;
          vec3 mirCol = texture2D(uMir, clamp(uv, 0.003, 0.997)).rgb;
          // Blend planar mirror cleanly with horizon-bent sky so extreme edges stay seamless.
          float edgeMask = smoothstep(0.0, 0.03, uv.x) * smoothstep(1.0, 0.97, uv.x) *
                           smoothstep(0.0, 0.03, uv.y) * smoothstep(1.0, 0.97, uv.y);
          reflected = mix(skyRef, mirCol, planeMatch * edgeMask);
        }

        // Fresnel blend between rich monsoon-to-dawn water tint and luminous reflection.
        // Softly compress ultra-bright sun highlights to rich molten amber-gold (<= 0.76 linear)
        // so Sanctuary IV Mirror Court never blows out to blinding white behind Kavi.
        vec3 refCap = min(reflected, vec3(0.76, 0.62, 0.42));
        float refLuma = dot(reflected, vec3(0.2126, 0.7152, 0.0722));
        vec3 goldHighlight = vec3(0.74, 0.48, 0.16);
        reflected = mix(refCap, goldHighlight, smoothstep(0.62, 1.05, refLuma) * (0.45 + 0.45 * uWeather));

        float fres = mix(0.46, 0.90, pow(1.0 - clamp(up, 0.0, 1.0), 2.1));
        vec3 baseTint = mix(uWaterBase, uWaterBase * 1.18 + uCloudRim * 0.08, uWeather);
        vec3 col = mix(baseTint, reflected, fres);

        // Rich molten amber-gold sun path shimmer (strictly capped <= 0.76 linear, zero whiteout).
        vec3 H = normalize(uSunDir - V);
        float sunGlint = smoothstep(0.955, 0.994, max(dot(bentN, H), 0.0)) * (0.20 + 0.65 * uWeather);
        col = mix(col, vec3(0.76, 0.50, 0.16), sunGlint * 0.62);

        // Crisp concentric ripple highlights & raindrop rings.
        col += mix(uRainColor, vec3(0.76, 0.58, 0.28), 0.45 + 0.45 * uWeather) * (rainRing * 0.38 + ringFoam * 0.48);
        col = min(col, vec3(0.76, 0.66, 0.48));

        gl_FragColor = vec4(applyFog(col, vW), 0.0);
      }
    `,
  });

  const waterGeo = buildMergedWaterGeometry(activeBasins);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.name = 'ambar-water';
  waterMesh.frustumCulled = false;
  if (scene) {
    scene.add(waterMesh);
  }

  // ---- Pooled Rising Water Plume VFX (zero runtime allocations) ----
  const plumeGeo = buildPlumeGeometry();
  const plumeMat = new THREE.ShaderMaterial({
    uniforms: look.uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vW;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: COMMON_GLSL + /* glsl */ `
      varying vec3 vW;
      varying vec2 vUv;
      void main() {
        float fade = (1.0 - smoothstep(0.65, 1.0, vUv.y)) * smoothstep(0.0, 0.14, vUv.y);
        vec3 spray = mix(uRainColor * 1.25, uCloudRim * 1.12, 0.45 + 0.45 * uWeather);
        gl_FragColor = vec4(applyFog(spray, vW), fade * 0.78);
      }
    `,
  });

  const plumeMesh = new THREE.InstancedMesh(plumeGeo, plumeMat, TOTAL_PLUME_INSTANCES);
  plumeMesh.name = 'ambar-water-plumes';
  plumeMesh.frustumCulled = false;
  plumeMesh.visible = false;
  if (scene) {
    scene.add(plumeMesh);
  }

  const plumeSlots = Array.from({ length: PLUME_SLOTS }, () => ({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    age: 0,
    scale: 1,
    dirs: Array.from({ length: DROPS_PER_PLUME }, (_, idx) => {
      const ang = (idx / DROPS_PER_PLUME) * Math.PI * 2 + (idx % 3) * 0.21;
      const spread = 0.75 + (idx % 5) * 0.48;
      const speedY = 6.2 + (idx % 4) * 1.65;
      return {
        vx: Math.cos(ang) * spread,
        vz: Math.sin(ang) * spread,
        vy: speedY,
        rad: 0.55 + (idx % 3) * 0.25,
      };
    }),
  }));
  let plumeCursor = 0;

  // Scratch math objects for zero-allocation oblique mirror pass and plumes.
  const mirCam = new THREE.PerspectiveCamera();
  const _eyePos = new THREE.Vector3();
  const _lookDir = new THREE.Vector3();
  const _targetPos = new THREE.Vector3();
  const _upDir = new THREE.Vector3();
  const _clipPlane = new THREE.Plane();
  const _clipNormal = new THREE.Vector3(0, 1, 0);
  const _clipVec = new THREE.Vector4();
  const _qVec = new THREE.Vector4();
  const _biasMat = new THREE.Matrix4().set(
    0.5, 0, 0, 0.5,
    0, 0.5, 0, 0.5,
    0, 0, 0.5, 0.5,
    0, 0, 0, 1,
  );
  const _savedEye = new THREE.Vector3();
  const _savedHero = new THREE.Vector3();
  const _tmpMat = new THREE.Matrix4();
  const _tmpPos = new THREE.Vector3();
  const _tmpQuat = new THREE.Quaternion();
  const _tmpScale = new THREE.Vector3();
  const _zeroScale = new THREE.Vector3(0, 0, 0);
  const _drawSize = new THREE.Vector2();

  const hideList = [waterMesh, plumeMesh];
  const savedHideVis = [];
  let actorSwapFn = null;

  function resizeMirror(w, h) {
    if (!mirTarget) return;
    const rw = Math.max(64, Math.ceil(w * scale));
    const rh = Math.max(64, Math.ceil(h * scale));
    if (mirTarget.width !== rw || mirTarget.height !== rh) {
      mirTarget.setSize(rw, rh);
    }
  }

  if (hasGL) {
    gl.getDrawingBufferSize(_drawSize);
    if (_drawSize.x > 0 && _drawSize.y > 0) {
      resizeMirror(_drawSize.x, _drawSize.y);
    }
  }

  // Pick the active reflection water plane elevation nearest to camera/hero.
  function selectActivePlaneY(camPos) {
    const z = camPos.z;
    const y = camPos.y;
    if (z < -388 && y > 48) return 56.05;
    if (z < -270 && z > -352 && y > 25) return 28.08;
    if (z < -88 && z > -154 && y > 10.7) return 10.6;
    return 0.0;
  }

  // Zero-alloc oblique near-plane clip (Lengyel 2005) so submerged stone never leaks.
  function applyObliqueClip(camera, planeY) {
    _clipNormal.set(0, 1, 0);
    _clipPlane.set(_clipNormal, -(planeY - 0.02));
    _clipPlane.applyMatrix4(camera.matrixWorldInverse);
    _clipVec.set(
      _clipPlane.normal.x,
      _clipPlane.normal.y,
      _clipPlane.normal.z,
      _clipPlane.constant,
    );
    const m = camera.projectionMatrix.elements;
    _qVec.set(
      (Math.sign(_clipVec.x) + m[8]) / m[0],
      (Math.sign(_clipVec.y) + m[9]) / m[5],
      -1.0,
      (1.0 + m[10]) / m[14],
    );
    const denom = _clipVec.dot(_qVec);
    if (Math.abs(denom) > 1e-6) {
      _clipVec.multiplyScalar(2.0 / denom);
      m[2] = _clipVec.x;
      m[6] = _clipVec.y;
      m[10] = _clipVec.z + 1.0;
      m[14] = _clipVec.w;
    }
  }

  const water = {
    mesh: waterMesh,
    plumeMesh,
    basins: activeBasins,
    target: mirTarget,
    scale,

    addHide(obj) {
      if (obj && !hideList.includes(obj)) {
        hideList.push(obj);
      }
    },

    setHideList(objs) {
      hideList.length = 0;
      hideList.push(waterMesh, plumeMesh);
      if (Array.isArray(objs)) {
        for (let i = 0; i < objs.length; i++) {
          if (objs[i]) hideList.push(objs[i]);
        }
      }
    },

    setActorSwap(fn) {
      actorSwapFn = typeof fn === 'function' ? fn : null;
    },

    resize(w, h, dpr = 1) {
      resizeMirror(w * dpr, h * dpr);
    },

    addRipple(x, z, amp = 1.0) {
      const slot = ripples[rippleCursor];
      rippleCursor = (rippleCursor + 1) & (MAX_RIPPLES - 1);
      slot.set(x, z, look.uniforms.uTime.value, amp);
    },

    spawnPlume(x, y, z, plumeScale = 1.0) {
      const slot = plumeSlots[plumeCursor];
      plumeCursor = (plumeCursor + 1) % PLUME_SLOTS;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.age = 0;
      slot.scale = plumeScale;
      plumeMesh.visible = true;
      water.addRipple(x, z, 2.2 * plumeScale);
    },

    update(dt) {
      if (!plumeMesh.visible) return;
      let anyActive = false;
      let idx = 0;
      for (let s = 0; s < PLUME_SLOTS; s++) {
        const slot = plumeSlots[s];
        if (slot.active) {
          slot.age += dt;
          if (slot.age >= 1.15) {
            slot.active = false;
          }
        }
        if (slot.active) {
          anyActive = true;
          const t = slot.age;
          const fade = Math.max(0, 1 - t / 1.15);
          for (let d = 0; d < DROPS_PER_PLUME; d++) {
            const p = slot.dirs[d];
            const py = slot.y + Math.max(0, p.vy * t - 6.8 * t * t) * slot.scale;
            const px = slot.x + p.vx * t * slot.scale;
            const pz = slot.z + p.vz * t * slot.scale;
            const stretchY = Math.max(0.25, (1.8 * fade + 0.35) * slot.scale);
            const r = p.rad * (0.45 + 0.55 * fade) * slot.scale;
            _tmpPos.set(px, py, pz);
            _tmpScale.set(r, stretchY, r);
            _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
            plumeMesh.setMatrixAt(idx++, _tmpMat);
          }
        } else {
          _tmpPos.set(0, -999, 0);
          _tmpMat.compose(_tmpPos, _tmpQuat, _zeroScale);
          for (let d = 0; d < DROPS_PER_PLUME; d++) {
            plumeMesh.setMatrixAt(idx++, _tmpMat);
          }
        }
      }
      plumeMesh.instanceMatrix.needsUpdate = true;
      plumeMesh.visible = anyActive;
    },

    // Rendered EVERY frame (never alternating frames!) for stutter-free reflections.
    renderMirror(renderer, targetScene, cam) {
      const activeGl = renderer || gl;
      const activeScene = targetScene || scene;
      if (!activeGl || !mirTarget || !activeScene || !cam) return;

      _eyePos.setFromMatrixPosition(cam.matrixWorld);
      const planeY = selectActivePlaneY(_eyePos);
      waterUniforms.uMirPlaneY.value = planeY;

      if (_eyePos.y < planeY + 0.04) {
        waterUniforms.uMirReady.value = 0.0;
        return;
      }
      waterUniforms.uMirReady.value = 1.0;

      _lookDir.set(0, 0, -1).transformDirection(cam.matrixWorld);
      _targetPos.copy(_eyePos).add(_lookDir);
      _upDir.set(0, 1, 0).transformDirection(cam.matrixWorld);

      mirCam.position.set(_eyePos.x, 2 * planeY - _eyePos.y, _eyePos.z);
      mirCam.up.set(_upDir.x, -_upDir.y, _upDir.z).negate();
      mirCam.lookAt(_targetPos.x, 2 * planeY - _targetPos.y, _targetPos.z);
      mirCam.projectionMatrix.copy(cam.projectionMatrix);
      mirCam.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
      mirCam.updateMatrixWorld(true);
      mirCam.matrixWorldInverse.copy(mirCam.matrixWorld).invert();

      applyObliqueClip(mirCam, planeY);

      look.uniforms.uMirM.value
        .copy(_biasMat)
        .multiply(mirCam.projectionMatrix)
        .multiply(mirCam.matrixWorldInverse);

      savedHideVis.length = hideList.length;
      for (let i = 0; i < hideList.length; i++) {
        savedHideVis[i] = hideList[i].visible;
        hideList[i].visible = false;
      }

      if (!water._mirSkipScanned) {
        water._mirSkipScanned = true;
        water._mirSkip = [];
        activeScene.traverse((obj) => {
          if (
            obj &&
            (obj.name === 'ambar-wind-chimes' ||
              obj.name === 'ambar-makara-runoff' ||
              obj.name === 'ambar-mirror-blossoms')
          ) {
            water._mirSkip.push(obj);
          }
        });
      }
      const mirSkip = water._mirSkip;
      const savedSkip = water._mirSkipVis || (water._mirSkipVis = []);
      savedSkip.length = mirSkip.length;
      for (let i = 0; i < mirSkip.length; i++) {
        savedSkip[i] = mirSkip[i].visible;
        mirSkip[i].visible = false;
      }

      if (actorSwapFn) actorSwapFn(true);

      _savedEye.copy(look.uniforms.uEye.value);
      _savedHero.copy(look.uniforms.uHeroPos.value);
      look.uniforms.uEye.value.copy(mirCam.position);
      look.uniforms.uInMirror.value = 1;

      const prevTarget = activeGl.getRenderTarget();
      activeGl.setRenderTarget(mirTarget);
      activeGl.render(activeScene, mirCam);
      activeGl.setRenderTarget(prevTarget);

      look.uniforms.uInMirror.value = 0;
      look.uniforms.uEye.value.copy(_savedEye);
      look.uniforms.uHeroPos.value.copy(_savedHero);

      if (actorSwapFn) actorSwapFn(false);

      for (let i = 0; i < mirSkip.length; i++) {
        mirSkip[i].visible = savedSkip[i];
      }
      for (let i = 0; i < hideList.length; i++) {
        hideList[i].visible = savedHideVis[i];
      }
    },

    reset() {
      for (let i = 0; i < MAX_RIPPLES; i++) {
        ripples[i].set(0, 0, -99, 0);
      }
      for (let s = 0; s < PLUME_SLOTS; s++) {
        plumeSlots[s].active = false;
      }
      plumeMesh.visible = false;
    },

    dispose() {
      waterGeo.dispose();
      waterMat.dispose();
      plumeGeo.dispose();
      plumeMat.dispose();
      if (mirTarget) mirTarget.dispose();
    },
  };

  return water;
}
