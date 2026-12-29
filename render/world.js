// Complete articulated 5-Sanctuary Indian Stepwell World for AMBAR:
// Opening Collapsing Aqueduct -> Sanctuary I (Chand Baori) -> Passage I-II ->
// Sanctuary II (Rani ki Vav Hall of Jali Screens) -> Sanctuary III (Wind Viaduct & Gorge) ->
// Sanctuary IV (Mirror Court) -> Sanctuary V (Great Bell Spire Ascent & Summit Boss Arena).
//
// Static masonry is merged by zone/material (< 55 draw calls total) and every spatial query
// (raycast, sampleGround, collideHorizontal, findVault, findWallRun, findHazard, getThermal)
// runs with strictly zero per-frame JS allocations.

import * as THREE from 'three';
import { COMMON_GLSL, WIND_VERTEX_GLSL } from './look.js';
import { DEFAULT_BASINS } from './water.js';
import { DEFAULT_COVERED_ZONES, DEFAULT_THERMALS } from './weather.js';

const TAU = Math.PI * 2;
const DEBRIS_WOOD_POOL = 96;
const DEBRIS_STONE_POOL = 96;

// Lightweight indexed geometry builder with guaranteed position/normal/uv/color attributes.
class GeoBuilder {
  constructor(withLoose = false) {
    this.pos = [];
    this.norm = [];
    this.uv = [];
    this.col = [];
    this.loose = withLoose ? [] : null;
    this.idx = [];
    this.vCount = 0;
  }

  addQuad(p0, p1, p2, p3, n, c, u0 = 0, v0 = 0, u1 = 1, v1 = 1, looseArr = null) {
    const base = this.vCount;
    const pts = [p0, p1, p2, p3];
    const uvs = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
    for (let i = 0; i < 4; i++) {
      this.pos.push(pts[i][0], pts[i][1], pts[i][2]);
      this.norm.push(n[0], n[1], n[2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
      this.col.push(c[0], c[1], c[2]);
      if (this.loose) {
        this.loose.push(looseArr ? looseArr[i] : 0);
      }
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.vCount += 4;
  }

  addBox(cx, cy, cz, sx, sy, sz, col = [1, 1, 1], rotY = 0) {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const tf = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const tn = (x, y, z) => [x * c + z * s, y, -x * s + z * c];

    // +Y top
    this.addQuad(
      tf(-hx, hy, hz), tf(hx, hy, hz), tf(hx, hy, -hz), tf(-hx, hy, -hz),
      tn(0, 1, 0), col, 0, 0, sx, sz,
    );
    // -Y bottom
    this.addQuad(
      tf(-hx, -hy, -hz), tf(hx, -hy, -hz), tf(hx, -hy, hz), tf(-hx, -hy, hz),
      tn(0, -1, 0), [col[0] * 0.78, col[1] * 0.78, col[2] * 0.85], 0, 0, sx, sz,
    );
    // +Z front
    this.addQuad(
      tf(-hx, -hy, hz), tf(hx, -hy, hz), tf(hx, hy, hz), tf(-hx, hy, hz),
      tn(0, 0, 1), col, 0, 0, sx, sy,
    );
    // -Z back
    this.addQuad(
      tf(hx, -hy, -hz), tf(-hx, -hy, -hz), tf(-hx, hy, -hz), tf(hx, hy, -hz),
      tn(0, 0, -1), col, 0, 0, sx, sy,
    );
    // +X right
    this.addQuad(
      tf(hx, -hy, hz), tf(hx, -hy, -hz), tf(hx, hy, -hz), tf(hx, hy, hz),
      tn(1, 0, 0), col, 0, 0, sz, sy,
    );
    // -X left
    this.addQuad(
      tf(-hx, -hy, -hz), tf(-hx, -hy, hz), tf(-hx, hy, hz), tf(-hx, hy, -hz),
      tn(-1, 0, 0), col, 0, 0, sz, sy,
    );
  }

  addPrism(cx, baseY, cz, rBot, rTop, height, sides = 8, col = [1, 1, 1], rotY = 0, capTop = true) {
    const y0 = baseY;
    const y1 = baseY + height;
    for (let i = 0; i < sides; i++) {
      const a0 = rotY + (i / sides) * TAU;
      const a1 = rotY + ((i + 1) / sides) * TAU;
      const am = (a0 + a1) * 0.5;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const nm = [Math.cos(am), 0, Math.sin(am)];
      this.addQuad(
        [cx + c0 * rBot, y0, cz + s0 * rBot],
        [cx + c1 * rBot, y0, cz + s1 * rBot],
        [cx + c1 * rTop, y1, cz + s1 * rTop],
        [cx + c0 * rTop, y1, cz + s0 * rTop],
        nm,
        col,
      );
    }
    if (capTop && rTop > 0.01) {
      const center = this.vCount;
      this.pos.push(cx, y1, cz);
      this.norm.push(0, 1, 0);
      this.uv.push(0.5, 0.5);
      this.col.push(col[0], col[1], col[2]);
      if (this.loose) this.loose.push(0);
      this.vCount++;

      for (let i = 0; i <= sides; i++) {
        const a = rotY + (i / sides) * TAU;
        this.pos.push(cx + Math.cos(a) * rTop, y1, cz + Math.sin(a) * rTop);
        this.norm.push(0, 1, 0);
        this.uv.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
        this.col.push(col[0], col[1], col[2]);
        if (this.loose) this.loose.push(0);
        this.vCount++;
      }
      for (let i = 0; i < sides; i++) {
        // Counter-clockwise viewed from +Y.
        this.idx.push(center, center + 1 + i + 1, center + 1 + i);
      }
    }
  }

  addSlopedRamp(x0, x1, zStart, yStart, zEnd, yEnd, thickness = 1.2, col = [1, 1, 1]) {
    const dz = zEnd - zStart;
    const dy = yEnd - yStart;
    const len = Math.hypot(dz, dy) || 1;
    // Normal pointing upward perpendicular to ramp plane in YZ.
    const ny = Math.abs(dz) / len;
    const nz = (dy / len) * (dz < 0 ? 1 : -1);
    const nTop = [0, ny, nz];
    const zMin = Math.min(zStart, zEnd);
    const zMax = Math.max(zStart, zEnd);
    const yAtMin = zStart < zEnd ? yStart : yEnd;
    const yAtMax = zStart < zEnd ? yEnd : yStart;

    // Top sloped surface (winding faces +Y).
    this.addQuad(
      [x0, yAtMax, zMax], [x1, yAtMax, zMax],
      [x1, yAtMin, zMin], [x0, yAtMin, zMin],
      nTop, col,
    );
    // Side walls closing the ramp solidly underneath.
    const yLow = Math.min(yStart, yEnd) - thickness;
    this.addQuad(
      [x0, yLow, zMin], [x0, yLow, zMax], [x0, yAtMax, zMax], [x0, yAtMin, zMin],
      [-1, 0, 0], [col[0] * 0.9, col[1] * 0.9, col[2] * 0.95],
    );
    this.addQuad(
      [x1, yLow, zMax], [x1, yLow, zMin], [x1, yAtMin, zMin], [x1, yAtMax, zMax],
      [1, 0, 0], [col[0] * 0.9, col[1] * 0.9, col[2] * 0.95],
    );
  }

  toGeometry(brazierLights = null) {
    if (this.vCount === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.loose) {
      geo.setAttribute('loose', new THREE.Float32BufferAttribute(this.loose, 1));
    }
    const warm = new Float32Array(this.vCount);
    if (brazierLights && brazierLights.length > 0) {
      const lCount = brazierLights.length;
      for (let i = 0; i < this.vCount; i++) {
        const vx = this.pos[i * 3 + 0];
        const vy = this.pos[i * 3 + 1];
        const vz = this.pos[i * 3 + 2];
        let acc = 0;
        for (let k = 0; k < lCount; k++) {
          const bl = brazierLights[k];
          const dx = vx - bl[0];
          const dy = vy - bl[1];
          const dz = vz - bl[2];
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < 150) {
            acc += 1.0 / (1.0 + dSq * 0.085);
          }
        }
        warm[i] = acc > 1.0 ? 1.0 : acc;
      }
    }
    geo.setAttribute('aWarm', new THREE.BufferAttribute(warm, 1));
    geo.setIndex(this.idx);
    geo.computeBoundingSphere();
    return geo;
  }
}

// Articulated architectural kit helpers writing into GeoBuilders.
function buildArticulatedPillar(b, x, baseY, z, r, h, col = [1.0, 0.98, 0.95]) {
  const plinthH = Math.min(0.48, h * 0.12);
  const capH = Math.min(0.68, h * 0.16);
  const shaftH = Math.max(0.4, h - plinthH - capH);
  const pale = [col[0] * 1.08, col[1] * 1.05, col[2] * 1.02];
  const dark = [col[0] * 0.88, col[1] * 0.88, col[2] * 0.92];

  // Stepped square plinth + chamfered base collar.
  b.addBox(x, baseY + plinthH * 0.35, z, r * 2.45, plinthH * 0.7, r * 2.45, dark);
  b.addPrism(x, baseY + plinthH * 0.7, z, r * 1.25, r * 1.02, plinthH * 0.35, 8, col, Math.PI / 8);
  // Octagonal fluted shaft.
  b.addPrism(x, baseY + plinthH, z, r * 0.98, r * 0.90, shaftH, 8, col, Math.PI / 8, false);
  // Subtle flush carved stone astragal band (no projecting flat cap disc slicing the shaft!).
  if (h > 4.2) {
    b.addPrism(x, baseY + plinthH + shaftH * 0.50, z, r * 0.99, r * 1.02, 0.14, 8, pale, Math.PI / 8, false);
    b.addPrism(x, baseY + plinthH + shaftH * 0.50 + 0.14, z, r * 1.02, r * 0.97, 0.12, 8, col, Math.PI / 8, false);
  }
  // Stepped Maru-Gurjara bracket capital flaring along X and Z.
  const capY = baseY + plinthH + shaftH;
  b.addPrism(x, capY, z, r * 0.92, r * 1.18, capH * 0.40, 8, pale, Math.PI / 8);
  b.addBox(x, capY + capH * 0.58, z, r * 2.95, capH * 0.34, r * 1.35, pale);
  b.addBox(x, capY + capH * 0.58, z, r * 1.35, capH * 0.34, r * 2.95, pale);
  b.addBox(x, capY + capH * 0.88, z, r * 2.55, capH * 0.24, r * 2.55, col);
}

function buildSteppedDeck(floorB, wallB, x0, x1, yTop, z0, z1, thickness = 1.2) {
  const cx = (x0 + x1) * 0.5;
  const cz = (z0 + z1) * 0.5;
  const sx = Math.abs(x1 - x0);
  const sz = Math.abs(z1 - z0);
  // Main calm walkable floor slab (top 0.35m) + masonry sub-course with moulded cornice lip.
  floorB.addBox(cx, yTop - 0.18, cz, sx, 0.36, sz, [0.96, 0.96, 0.98]);
  wallB.addBox(cx, yTop - 0.36 - (thickness - 0.36) * 0.5, cz, sx - 0.18, thickness - 0.36, sz - 0.18, [0.92, 0.90, 0.92]);
  // Projecting bevelled cornice trim band right below deck lip.
  wallB.addBox(cx, yTop - 0.28, cz, sx + 0.28, 0.22, sz + 0.28, [1.06, 1.02, 0.98]);
}

function buildBalustrade(wallB, x0, z0, x1, z1, baseY, height = 0.95) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 0.4) return;
  const rotY = Math.atan2(dx, dz);
  const cx = (x0 + x1) * 0.5;
  const cz = (z0 + z1) * 0.5;

  // Moulded base kerb.
  wallB.addBox(cx, baseY + 0.11, cz, 0.38, 0.22, len, [0.92, 0.90, 0.94], rotY);
  // Moulded projecting top coping rail.
  wallB.addBox(cx, baseY + height - 0.08, cz, 0.42, 0.16, len + 0.06, [1.06, 1.02, 0.96], rotY);
  // End newel posts + intermediate faceted balusters.
  const count = Math.max(2, Math.floor(len / 1.15) + 1);
  const midH = height - 0.34;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const px = x0 + dx * t;
    const pz = z0 + dz * t;
    const isEnd = i === 0 || i === count - 1;
    if (isEnd) {
      wallB.addBox(px, baseY + height * 0.52, pz, 0.46, height + 0.10, 0.46, [1.04, 1.0, 0.96], rotY);
    } else {
      wallB.addPrism(px, baseY + 0.20, pz, 0.13, 0.10, midH * 0.5, 6, [0.98, 0.95, 0.94], rotY, false);
      wallB.addPrism(px, baseY + 0.20 + midH * 0.5, pz, 0.10, 0.13, midH * 0.5, 6, [1.02, 0.98, 0.95], rotY, false);
    }
  }
}

// Smooth curved / cusped Rajput sandstone arch extrusion (zero blocky stair-steps!).
function buildRecessedArch(b, cx, baseY, cz, spanW, height, depth = 1.2, rotY = 0) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const tf = (lx, ly, lz) => [cx + lx * c + lz * s, baseY + ly, cz - lx * s + lz * c];
  const tn = (nx, ny, nz) => [nx * c + nz * s, ny, -nx * s + nz * c];
  const place = (lx, ly, lz, sx, sy, sz, col) => {
    b.addBox(cx + lx * c + lz * s, baseY + ly, cz - lx * s + lz * c, sx, sy, sz, col, rotY);
  };

  const pierW = Math.max(0.75, spanW * 0.17);
  const outerHalf = spanW * 0.5;
  const pierCenter = outerHalf - pierW * 0.5;
  const openHalf = outerHalf - pierW;
  const springY = height * 0.56;
  const topArchY = height - 0.62;
  const archH = Math.max(0.8, topArchY - springY);
  const hd = depth * 0.46;
  const trimHd = depth * 0.52;

  // Twin side piers rising cleanly to cornice with chamfered plinth & springing capital.
  for (const side of [-1, 1]) {
    place(side * pierCenter, 0.22, 0, pierW * 1.24, 0.44, depth * 1.18, [0.90, 0.88, 0.92]);
    place(side * pierCenter, (height - 0.36) * 0.5, 0, pierW, height - 0.36, depth, [1.0, 0.97, 0.94]);
    place(side * pierCenter, springY, 0, pierW * 1.26, 0.26, depth * 1.18, [1.08, 1.03, 0.98]);
  }

  // Sample smooth pointed Rajput ogee/cusped arch curve (12 smooth segments per side).
  const segs = 12;
  const curveX = new Float32Array(segs + 1);
  const curveY = new Float32Array(segs + 1);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ang = t * Math.PI * 0.5;
    // Gentle pointed Rajput arch profile with subtle graceful inflection near apex.
    const cusp = 0.045 * Math.sin(t * Math.PI * 2.0) * (1 - t);
    curveX[i] = Math.max(0, openHalf * Math.pow(Math.cos(ang), 0.88) - openHalf * cusp);
    curveY[i] = springY + archH * Math.pow(Math.sin(ang), 0.86);
  }
  curveX[0] = openHalf;
  curveY[0] = springY;
  curveX[segs] = 0;
  curveY[segs] = topArchY;

  const spandrelCol = [0.98, 0.95, 0.93];
  const soffitCol = [0.90, 0.89, 0.94];
  const trimCol = [1.08, 1.03, 0.97];
  const trimW = Math.min(0.32, openHalf * 0.14);
  const nFront = tn(0, 0, 1);
  const nBack = tn(0, 0, -1);
  const wallOuter = outerHalf - pierW * 0.2;

  for (let i = 0; i < segs; i++) {
    const x0 = curveX[i], y0 = curveY[i];
    const x1 = curveX[i + 1], y1 = curveY[i + 1];
    const tx = x1 - x0;
    const ty = y1 - y0;
    const segLen = Math.hypot(tx, ty) || 1;
    // Smooth inward-downward soffit normal for right half; mirrored for left half.
    const nxR = -ty / segLen;
    const nyR = tx / segLen;
    const nSoffR = tn(nxR, nyR, 0);
    const nSoffL = tn(-nxR, nyR, 0);

    // Right half spandrel (front + back) & curved soffit.
    b.addQuad(
      tf(x0, y0, hd), tf(wallOuter, y0, hd), tf(wallOuter, y1, hd), tf(x1, y1, hd),
      nFront, spandrelCol,
    );
    b.addQuad(
      tf(wallOuter, y0, -hd), tf(x0, y0, -hd), tf(x1, y1, -hd), tf(wallOuter, y1, -hd),
      nBack, spandrelCol,
    );
    b.addQuad(
      tf(x0, y0, -hd), tf(x0, y0, hd), tf(x1, y1, hd), tf(x1, y1, -hd),
      nSoffR, soffitCol,
    );

    // Left half spandrel (front + back) & curved soffit.
    b.addQuad(
      tf(-wallOuter, y0, hd), tf(-x0, y0, hd), tf(-x1, y1, hd), tf(-wallOuter, y1, hd),
      nFront, spandrelCol,
    );
    b.addQuad(
      tf(-x0, y0, -hd), tf(-wallOuter, y0, -hd), tf(-wallOuter, y1, -hd), tf(-x1, y1, -hd),
      nBack, spandrelCol,
    );
    b.addQuad(
      tf(-x0, y0, hd), tf(-x0, y0, -hd), tf(-x1, y1, -hd), tf(-x1, y1, hd),
      nSoffL, soffitCol,
    );

    // Raised curved sandstone archivolt moulding framing both front and back faces!
    const ox0 = Math.min(wallOuter, x0 - nxR * trimW);
    const oy0 = Math.min(topArchY + 0.12, y0 - nyR * trimW);
    const ox1 = Math.min(wallOuter, x1 - nxR * trimW);
    const oy1 = Math.min(topArchY + 0.12, y1 - nyR * trimW);
    b.addQuad(tf(x0, y0, trimHd), tf(ox0, oy0, trimHd), tf(ox1, oy1, trimHd), tf(x1, y1, trimHd), nFront, trimCol);
    b.addQuad(tf(ox0, oy0, -trimHd), tf(x0, y0, -trimHd), tf(x1, y1, -trimHd), tf(ox1, oy1, -trimHd), nBack, trimCol);
    b.addQuad(tf(-ox0, oy0, trimHd), tf(-x0, y0, trimHd), tf(-x1, y1, trimHd), tf(-ox1, oy1, trimHd), nFront, trimCol);
    b.addQuad(tf(-x0, y0, -trimHd), tf(-ox0, oy0, -trimHd), tf(-ox1, oy1, -trimHd), tf(-x1, y1, -trimHd), nBack, trimCol);
  }

  // Solid lintel frieze + projecting stepped chhajja cornice cap.
  place(0, height - 0.42, 0, spanW + 0.12, 0.48, depth * 0.96, [1.04, 1.0, 0.95]);
  place(0, height - 0.14, 0, spanW + 0.58, 0.26, depth + 0.42, [1.08, 1.03, 0.98]);
  place(0, height + 0.09, 0, spanW + 0.88, 0.20, depth + 0.68, [1.02, 0.98, 0.95]);
}

// Sculptural Chand Baori V-shaped zig-zag double staircase bank along E/W well walls.
// Lower tiers step boldly INWARD (+normal) into the flooded well cavity like an inverted pyramid!
function buildChandBaoriBank(wallB, floorB, { originX, originZ, dirX, dirZ, normalX, normalZ, width, yBot, yTop, tiers = 3 }) {
  const tierH = (yTop - yBot) / tiers;
  const bayCount = Math.max(2, Math.floor(width / 6.8));
  const bayW = width / bayCount;
  const rotY = Math.atan2(normalX, normalZ);

  for (let t = 0; t < tiers; t++) {
    const y0 = yBot + t * tierH;
    const y1 = y0 + tierH;
    // Lower tiers protrude further inward (+normal) toward the center basin; top tier hugs outer rim.
    const inwardStep = (tiers - 1 - t) * 1.95;
    const ledgeDepth = 1.75;
    const cx = originX + dirX * (width * 0.5) + normalX * (inwardStep + ledgeDepth * 0.5);
    const cz = originZ + dirZ * (width * 0.5) + normalZ * (inwardStep + ledgeDepth * 0.5);

    // Horizontal gallery landing slab + solid terraced backing wall beneath it.
    floorB.addBox(cx, y1 - 0.18, cz, width, 0.36, ledgeDepth, [1.06, 1.0, 0.92], rotY);
    wallB.addBox(
      originX + dirX * (width * 0.5) + normalX * ((inwardStep + ledgeDepth) * 0.5),
      y0 + tierH * 0.5,
      originZ + dirZ * (width * 0.5) + normalZ * ((inwardStep + ledgeDepth) * 0.5),
      width,
      tierH,
      inwardStep + ledgeDepth,
      [0.84, 0.85, 0.92],
      rotY,
    );

    // Interlocking symmetrical V-diamond sculptural step flights with warm-ochre tread contrast!
    const stepCount = Math.max(6, Math.round(tierH / 0.42));
    const stepH = tierH / stepCount;
    const facePush = inwardStep + ledgeDepth + 0.55;
    for (let b = 0; b < bayCount; b++) {
      const bayMid = (b + 0.5) * bayW;
      for (const side of [-1, 1]) {
        for (let s = 0; s < stepCount; s++) {
          const frac = (s + 0.5) / stepCount;
          const along = bayMid + side * (0.28 + frac * (bayW * 0.44));
          const sy = y0 + (s + 0.5) * stepH;
          const sx = originX + dirX * along + normalX * facePush;
          const sz = originZ + dirZ * along + normalZ * facePush;
          const treadW = (bayW * 0.46) / stepCount + 0.34;
          wallB.addBox(sx, sy, sz, treadW, stepH * 0.98, 1.18, [1.14, 1.05, 0.92], rotY);
        }
      }
      // Sculpted vertical shadow pier separating each diamond V-bay.
      const pierAlong = b * bayW;
      const px = originX + dirX * pierAlong + normalX * (facePush + 0.12);
      const pz = originZ + dirZ * pierAlong + normalZ * (facePush + 0.12);
      wallB.addBox(px, y0 + tierH * 0.5, pz, 0.62, tierH, 1.38, [0.92, 0.90, 0.94], rotY);
    }
  }
}

// Single carved open oiled-teak Jali lattice geometry (zero solid central chunk!).
function buildJaliScreenGeometry() {
  const b = new GeoBuilder();
  const w = 2.4;
  const h = 2.6;
  const d = 0.13;
  const col = [1.0, 0.96, 0.92];
  const hi = [1.14, 1.06, 0.96];

  // Outer carved teak frame stiles & rails.
  b.addBox(-w * 0.47, h * 0.5, 0, 0.15, h, d * 1.25, col);
  b.addBox(w * 0.47, h * 0.5, 0, 0.15, h, d * 1.25, col);
  b.addBox(0, 0.10, 0, w, 0.18, d * 1.25, col);
  b.addBox(0, h - 0.10, 0, w, 0.18, d * 1.25, col);

  // Delicate open Mughal/Maru-Gurjara vertical & horizontal lattice mullions.
  for (let i = -2; i <= 2; i++) {
    b.addBox(i * 0.42, h * 0.5, 0, 0.068, h - 0.2, d * 0.80, col);
  }
  for (let r = 1; r <= 4; r++) {
    b.addBox(0, (r / 5) * h, 0, w - 0.2, 0.068, d * 0.80, col);
  }

  // Open hollow central octagonal lattice ring (8 slender carved teak bars, light passes straight through!).
  const cy = h * 0.5;
  const ringR = 0.44;
  for (let k = 0; k < 8; k++) {
    const a0 = (k / 8) * TAU;
    const a1 = ((k + 1) / 8) * TAU;
    const x0 = Math.cos(a0) * ringR, y0 = cy + Math.sin(a0) * ringR;
    const x1 = Math.cos(a1) * ringR, y1 = cy + Math.sin(a1) * ringR;
    const mx = (x0 + x1) * 0.5, my = (y0 + y1) * 0.5;
    const dx = x1 - x0, dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    // Slender hollow perimeter bar using quads along XY.
    const nx = -dy / len * 0.045, ny = dx / len * 0.045;
    const hd = d * 0.55;
    b.addQuad([x0 - nx, y0 - ny, hd], [x1 - nx, y1 - ny, hd], [x1 + nx, y1 + ny, hd], [x0 + nx, y0 + ny, hd], [0, 0, 1], hi);
    b.addQuad([x1 - nx, y1 - ny, -hd], [x0 - nx, y0 - ny, -hd], [x0 + nx, y0 + ny, -hd], [x1 + nx, y1 + ny, -hd], [0, 0, -1], hi);
  }

  return b.toGeometry();
}

// Articulated fluted destructible monolith geometry for Sanctuary V Summit (8 instances).
function buildMonolithGeometry() {
  const b = new GeoBuilder();
  buildArticulatedPillar(b, 0, 0, 0, 0.95, 5.5, [1.02, 0.98, 0.94]);
  return b.toGeometry();
}

// Watertight lathe-turned Sacred Verdigris Bronze Bell with single-mesh swinging clapper.
function buildBellMesh(bellMat, radius, height) {
  const pts = [
    new THREE.Vector2(0.01, height * 0.50),
    new THREE.Vector2(radius * 0.24, height * 0.48),
    new THREE.Vector2(radius * 0.48, height * 0.36),
    new THREE.Vector2(radius * 0.62, height * 0.12),
    new THREE.Vector2(radius * 0.76, -height * 0.22),
    new THREE.Vector2(radius * 1.00, -height * 0.46),
    new THREE.Vector2(radius * 0.96, -height * 0.50),
    new THREE.Vector2(radius * 0.84, -height * 0.45),
    new THREE.Vector2(radius * 0.66, -height * 0.16),
    new THREE.Vector2(radius * 0.48, height * 0.18),
    new THREE.Vector2(radius * 0.28, height * 0.38),
    new THREE.Vector2(0.01, height * 0.42),
  ];
  const bellGeo = new THREE.LatheGeometry(pts, 20);
  bellGeo.translate(0, -height * 0.50, 0);
  const count = bellGeo.attributes.position.count;
  bellGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(1.0), 3));

  const pivot = new THREE.Group();
  const bellMesh = new THREE.Mesh(bellGeo, bellMat);
  pivot.add(bellMesh);

  // Single lathe-turned clapper rod + bronze striker bob.
  const clapperPts = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(radius * 0.055, -0.02),
    new THREE.Vector2(radius * 0.055, -height * 0.84),
    new THREE.Vector2(radius * 0.20, -height * 0.94),
    new THREE.Vector2(radius * 0.22, -height * 1.04),
    new THREE.Vector2(radius * 0.12, -height * 1.14),
    new THREE.Vector2(0.01, -height * 1.16),
  ];
  const clapperGeo = new THREE.LatheGeometry(clapperPts, 10);
  const cCount = clapperGeo.attributes.position.count;
  clapperGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cCount * 3).fill(1.05), 3));
  const clapperPivot = new THREE.Mesh(clapperGeo, bellMat);
  pivot.add(clapperPivot);

  return { pivot, clapperPivot, bellMesh };
}

// Anchored hanging banner: builds cloth strip + solid bronze horizontal crossbar, finials,
// and wall/pier mounting brackets so ZERO banners ever float pole-less in mid-air!
function addBannerToBuilder(b, x, topY, z, width, length, rotY = 0, poleB = null, bracketDir = -1) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const cols = 3;
  const rows = 8;
  const colRgb = [1, 1, 1];
  const n = [-s, 0, c];

  // Solid bronze crossbar pole + end finials + twin wall mounting brackets.
  if (poleB) {
    const rodLen = width + 0.34;
    poleB.addBox(x, topY + 0.04, z, rodLen, 0.085, 0.085, [1.05, 0.96, 0.84], rotY);
    for (const end of [-1, 1]) {
      const fx = x + end * (rodLen * 0.5 + 0.06) * c;
      const fz = z - end * (rodLen * 0.5 + 0.06) * s;
      poleB.addBox(fx, topY + 0.04, fz, 0.14, 0.14, 0.14, [1.14, 1.02, 0.86], rotY);
      // Horizontal wall-anchor bracket arm extending back into supporting stone pier.
      const bx = x + end * (width * 0.38) * c + n[0] * bracketDir * 0.42;
      const bz = z - end * (width * 0.38) * s + n[2] * bracketDir * 0.42;
      poleB.addBox(bx, topY + 0.06, bz, 0.09, 0.09, 0.90, [0.92, 0.86, 0.80], rotY);
      // Small supporting vertical post down onto nearby kerb when freestanding on viaduct/aqueduct.
      if (bracketDir === 0) {
        poleB.addBox(x + end * (width * 0.44) * c, topY - length * 0.52, z - end * (width * 0.44) * s, 0.10, length * 1.08, 0.10, [0.88, 0.84, 0.78], rotY);
      }
    }
  }

  for (let r = 0; r < rows; r++) {
    const v0 = r / rows;
    const v1 = (r + 1) / rows;
    const y0 = topY - v0 * length;
    const y1 = topY - v1 * length;
    const w0 = width * 0.5 * (1 - 0.08 * v0);
    const w1 = width * 0.5 * (1 - 0.08 * v1);
    const l0 = Math.pow(v0, 1.35) * 0.72;
    const l1 = Math.pow(v1, 1.35) * 0.72;
    for (let k = 0; k < cols; k++) {
      const u0 = k / cols;
      const u1 = (k + 1) / cols;
      const lx0 = (u0 * 2 - 1) * w0;
      const lx1 = (u1 * 2 - 1) * w0;
      const bx0 = (u0 * 2 - 1) * w1;
      const bx1 = (u1 * 2 - 1) * w1;
      const p = (lx, y) => [x + lx * c, y, z - lx * s];
      b.addQuad(
        p(lx0, y0), p(lx1, y0), p(bx1, y1), p(bx0, y1),
        n, colRgb, u0, 1 - v0, u1, 1 - v1, [l0, l0, l1, l1],
      );
    }
  }
}

// Hammered bronze oil-brazier with sculpted glowing ember bed & layered organic flame tongues.
function addBrazierToBuilders(bowlB, flameB, x, baseY, z, lightList = null) {
  if (lightList) {
    lightList.push([x, baseY + 1.5, z]);
  }
  // Stepped bronze tripod pedestal + wide fluted fire bowl + recessed dark ember coal bed.
  bowlB.addPrism(x, baseY, z, 0.42, 0.24, 0.32, 6, [0.85, 0.82, 0.80]);
  bowlB.addPrism(x, baseY + 0.32, z, 0.16, 0.18, 0.58, 6, [0.92, 0.90, 0.88]);
  bowlB.addPrism(x, baseY + 0.90, z, 0.26, 0.56, 0.34, 8, [1.05, 1.0, 0.92]);
  bowlB.addPrism(x, baseY + 1.12, z, 0.44, 0.36, 0.12, 8, [0.55, 0.34, 0.20]);

  // 4 asymmetric overlapping rectangular cards sculpted into organic dancing flame tongues by shader!
  const flameBase = baseY + 1.18;
  const tongues = [
    { ang: 0.15, r: 0.34, h: 0.64, ox: 0.0, oz: 0.0 },
    { ang: 1.72, r: 0.32, h: 0.58, ox: 0.03, oz: -0.02 },
    { ang: 0.92, r: 0.26, h: 0.46, ox: -0.07, oz: 0.06 },
    { ang: 2.48, r: 0.25, h: 0.44, ox: 0.07, oz: 0.05 },
  ];
  for (let i = 0; i < tongues.length; i++) {
    const tg = tongues[i];
    const c = Math.cos(tg.ang) * tg.r;
    const s = Math.sin(tg.ang) * tg.r;
    const fx = x + tg.ox;
    const fz = z + tg.oz;
    // 2 vertical tiers so vertex sway curves naturally like real tongues of hearth fire!
    const midY = flameBase + tg.h * 0.5;
    const topY = flameBase + tg.h;
    flameB.addQuad(
      [fx - c, flameBase, fz - s],
      [fx + c, flameBase, fz + s],
      [fx + c * 0.92, midY, fz + s * 0.92],
      [fx - c * 0.92, midY, fz - s * 0.92],
      [0, 1, 0], [1, 1, 1], 0, 0, 1, 0.5,
    );
    flameB.addQuad(
      [fx - c * 0.92, midY, fz - s * 0.92],
      [fx + c * 0.92, midY, fz + s * 0.92],
      [fx + c * 0.65, topY, fz + s * 0.65],
      [fx - c * 0.65, topY, fz - s * 0.65],
      [0, 1, 0], [1, 1, 1], 0, 0.5, 1, 1,
    );
  }
}

// Grounded ritual vignette cluster (1 per sanctuary outside combat lanes: brass kalasha urns,
// copper offering tray, stepped lamp plinth — 0 extra draw calls!).
function addRitualVignette(stoneB, brassB, x, baseY, z, rotY = 0) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const pt = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];

  // Low weathered sandstone offering plinth.
  stoneB.addBox(x, baseY + 0.14, z, 1.65, 0.28, 1.15, [0.96, 0.94, 0.92], rotY);
  // Big brass kalasha water urn (grounded on plinth).
  const [ux, uz] = pt(-0.35, 0.05);
  brassB.addPrism(ux, baseY + 0.28, uz, 0.18, 0.28, 0.28, 8, [1.05, 0.96, 0.82]);
  brassB.addPrism(ux, baseY + 0.56, uz, 0.28, 0.14, 0.26, 8, [1.10, 1.00, 0.86]);
  brassB.addPrism(ux, baseY + 0.82, uz, 0.14, 0.20, 0.10, 8, [1.12, 1.02, 0.88]);
  // 2 medium copper vessels / overturned offering bowl.
  const [mx1, mz1] = pt(0.28, -0.14);
  brassB.addPrism(mx1, baseY + 0.28, mz1, 0.22, 0.26, 0.14, 8, [0.96, 0.86, 0.76]);
  const [mx2, mz2] = pt(0.42, 0.22);
  brassB.addPrism(mx2, baseY + 0.28, mz2, 0.14, 0.18, 0.22, 8, [1.02, 0.92, 0.80]);
  // 3 small brass oil diyas clustered at front edge.
  for (const [dx, dz] of [[0.0, 0.34], [0.22, 0.38], [-0.22, 0.36]]) {
    const [lx, lz] = pt(dx, dz);
    brassB.addPrism(lx, baseY + 0.28, lz, 0.09, 0.12, 0.08, 6, [1.14, 1.02, 0.84]);
  }
}

// Organic 3-layer Monsoon Mountain Ranges + authentic flat-topped stepped Rajasthani Fort Bastions
// & domed Chhatri silhouettes (zero witch-hat needle cones! 1 single draw call, ~1,800 tris).
function buildHorizonRingGeometry() {
  const b = new GeoBuilder();
  const centerZ = -180;

  // 3 organic layered Aravalli / Western Ghats monsoon ridge bands with natural mesas & saddles.
  const rings = [
    { r: 270, segs: 52, baseH: 22, amp1: 16, amp2: 9, phase: 0.7, plateau: 34, col: [0.88, 0.90, 0.95] },
    { r: 380, segs: 56, baseH: 42, amp1: 26, amp2: 14, phase: 2.1, plateau: 62, col: [0.82, 0.86, 0.94] },
    { r: 510, segs: 60, baseH: 64, amp1: 36, amp2: 18, phase: 4.0, plateau: 92, col: [0.76, 0.82, 0.92] },
  ];
  for (let rk = 0; rk < rings.length; rk++) {
    const ring = rings[rk];
    const peakY = new Float32Array(ring.segs + 1);
    for (let i = 0; i <= ring.segs; i++) {
      const ang = (i / ring.segs) * TAU;
      const spireNotch = 1.0 - 0.36 * Math.exp(-Math.pow(Math.sin(ang + Math.PI * 0.5) * 2.2, 2));
      const raw =
        (ring.baseH +
          ring.amp1 * (0.5 + 0.5 * Math.sin(ang * 3.0 + ring.phase)) +
          ring.amp2 * (0.5 + 0.5 * Math.cos(ang * 7.0 - ring.phase * 1.4)) +
          7.0 * Math.sin(ang * 13.0 + rk * 2.3)) *
        spireNotch;
      // Soft Deccan tabletop plateau cap so mountains read wide, ancient, and geological (never spiky).
      peakY[i] = Math.max(12, Math.min(ring.plateau, raw));
    }
    const rOut = ring.r + 95;
    for (let i = 0; i < ring.segs; i++) {
      const a0 = (i / ring.segs) * TAU;
      const a1 = ((i + 1) / ring.segs) * TAU;
      const am = (a0 + a1) * 0.5;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const nIn = [-Math.cos(am) * 0.75, 0.66, -Math.sin(am) * 0.75];
      b.addQuad(
        [c0 * ring.r, -4, centerZ + s0 * ring.r],
        [c1 * ring.r, -4, centerZ + s1 * ring.r],
        [c1 * rOut, peakY[i + 1], centerZ + s1 * rOut],
        [c0 * rOut, peakY[i], centerZ + s0 * rOut],
        nIn,
        ring.col,
      );
    }
  }

  // Authentic stepped Rajasthani hill-fort ramparts & rounded domed Chhatri pavilions on flanking mesas.
  const forts = [
    [-190, 20, -75, 28, 16],
    [196, 22, -110, 32, 18],
    [-178, 26, -225, 30, 18],
    [184, 24, -255, 34, 20],
    [-205, 30, -370, 32, 22],
    [210, 28, -385, 30, 20],
  ];
  for (let i = 0; i < forts.length; i++) {
    const [fx, fy, fz, fw, fh] = forts[i];
    // Broad battered stone fort plinth & terraced bastion wall (flat horizon silhouette, zero needles!).
    b.addBox(fx, fy * 0.5, fz, fw * 1.4, fy + 8, fw * 1.1, [0.84, 0.86, 0.92]);
    b.addBox(fx, fy + fh * 0.35, fz, fw, fh * 0.7, fw * 0.75, [0.90, 0.90, 0.94]);
    b.addBox(fx, fy + fh * 0.75, fz, fw * 0.62, fh * 0.25, fw * 0.52, [0.95, 0.93, 0.95]);
    // Gentle rounded Rajasthani Chhatri cupola dome crowning the hill-fort terrace.
    const domeY = fy + fh * 0.88;
    const domeR = fw * 0.20;
    b.addPrism(fx, domeY, fz, domeR, domeR * 0.88, fh * 0.22, 8, [0.94, 0.92, 0.95], Math.PI / 8, false);
    b.addPrism(fx, domeY + fh * 0.22, fz, domeR * 0.88, domeR * 0.45, fh * 0.16, 8, [0.98, 0.95, 0.95], Math.PI / 8, true);
  }

  return b.toGeometry();
}

// Single merged Hanging Brass Wind-Chimes mesh (uses loose attribute for player-wake sway!).
function buildHangingChimes(look, chimeSpecs) {
  const b = new GeoBuilder(true);
  for (let i = 0; i < chimeSpecs.length; i++) {
    const ch = chimeSpecs[i];
    // Horizontal carved bronze hanger bar (loose = 0).
    b.addBox(ch.x, ch.y, ch.z, 1.35, 0.06, 0.06, [0.95, 0.88, 0.76]);
    // 5 graduated brass chime tubes hanging cleanly below (loose increases from 0 -> 0.55 at bottom).
    for (let k = -2; k <= 2; k++) {
      const tx = ch.x + k * 0.24;
      const len = 0.78 - Math.abs(k) * 0.10;
      const w = 0.032;
      const lBot = 0.48 + (2 - Math.abs(k)) * 0.04;
      b.addQuad(
        [tx - w, ch.y, ch.z], [tx + w, ch.y, ch.z],
        [tx + w, ch.y - len, ch.z], [tx - w, ch.y - len, ch.z],
        [0, 0, 1], [1.10, 0.95, 0.65], 0, 1, 1, 0, [0, 0, lBot, lBot],
      );
      b.addQuad(
        [tx, ch.y, ch.z - w], [tx, ch.y, ch.z + w],
        [tx, ch.y - len, ch.z + w], [tx, ch.y - len, ch.z - w],
        [1, 0, 0], [1.02, 0.88, 0.58], 0, 1, 1, 0, [0, 0, lBot, lBot],
      );
    }
  }
  const geo = b.toGeometry();
  const mat = new THREE.ShaderMaterial({
    uniforms: look.uniforms,
    vertexColors: true,
    side: THREE.DoubleSide,
    vertexShader: WIND_VERTEX_GLSL + /* glsl */ `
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
        wp.xyz = blowVertex(wp.xyz);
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
        if (!gl_FrontFacing) N = -N;
        float lit = max(dot(N, uSunDir), 0.0) * 0.7 + 0.25;
        vec3 brass = vec3(0.56, 0.34, 0.09) * vCol;
        vec3 col = paint3(brass * 1.45, brass, brass * vec3(0.35, 0.42, 0.62), lit);
        gl_FragColor = vec4(applyFog(col, vW), 0.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ambar-wind-chimes';
  return { mesh, mat };
}

// Sanctuary IV Mirror Court Floating Marigolds (64) & Jade Lotus Pads (18) in 1 InstancedMesh.
// Displaces radially outward around uHeroPos so dashes & kicks part blossoms across the sky reflection!
function buildMirrorBlossoms(look) {
  const petalCount = 64;
  const padCount = 18;
  const total = petalCount + padCount;

  const geo = new THREE.CircleGeometry(0.28, 7);
  geo.rotateX(-Math.PI * 0.5);

  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = geo.index;
  instGeo.attributes.position = geo.attributes.position;
  instGeo.attributes.uv = geo.attributes.uv;

  let rng = 202612;
  const rand = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967296;
  };

  const aData = new Float32Array(total * 4); // x, z, scale, phase
  const aKind = new Float32Array(total);     // 0 = marigold petal, 1 = jade lotus pad
  for (let i = 0; i < total; i++) {
    const isPad = i >= petalCount;
    // Frame the mirror court naturally without cluttering the dead-center arrival lane.
    let bx = (rand() - 0.5) * 33.0;
    let bz = -285.0 - rand() * 50.0;
    if (Math.abs(bx) < 3.4 && bz > -304) bx += bx >= 0 ? 4.5 : -4.5;
    aData[i * 4 + 0] = bx;
    aData[i * 4 + 1] = bz;
    aData[i * 4 + 2] = isPad ? (1.15 + rand() * 0.65) : (0.36 + rand() * 0.24);
    aData[i * 4 + 3] = rand() * TAU;
    aKind[i] = isPad ? 1.0 : 0.0;
  }

  instGeo.setAttribute('aData', new THREE.InstancedBufferAttribute(aData, 4));
  instGeo.setAttribute('aKind', new THREE.InstancedBufferAttribute(aKind, 1));
  instGeo.instanceCount = total;

  const mat = new THREE.ShaderMaterial({
    uniforms: look.uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uHeroPos;
      attribute vec4 aData;
      attribute float aKind;
      varying vec2 vUv;
      varying float vKind;
      varying vec3 vW;
      void main() {
        vUv = uv;
        vKind = aKind;
        vec2 baseXZ = aData.xy;
        // Gentle water drift + radial parting push around Kavi's feet when wading in Sanctuary IV.
        baseXZ.x += sin(uTime * 0.55 + aData.w) * 0.14;
        baseXZ.y += cos(uTime * 0.48 + aData.w * 1.3) * 0.14;
        if (abs(uHeroPos.y - 28.0) < 1.8) {
          vec2 delta = baseXZ - uHeroPos.xz;
          float d = length(delta);
          if (d < 3.0) {
            vec2 dir = d > 0.01 ? delta / d : vec2(1.0, 0.0);
            float push = (1.0 - smoothstep(0.3, 3.0, d)) * (1.35 - 0.5 * aKind);
            baseXZ += dir * push;
          }
        }
        float rot = aData.w + uTime * (0.18 - 0.12 * aKind);
        float c = cos(rot), s = sin(rot);
        vec3 p = position * aData.z;
        vec3 wp = vec3(
          baseXZ.x + p.x * c - p.z * s,
          28.095 + sin(uTime * 2.1 + aData.w) * 0.008,
          baseXZ.y + p.x * s + p.z * c
        );
        vW = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: COMMON_GLSL + /* glsl */ `
      varying vec2 vUv;
      varying float vKind;
      varying vec3 vW;
      void main() {
        vec2 q = vUv * 2.0 - 1.0;
        float r = length(q);
        // Classic lotus pad notch on jade pads; fluted marigold blossom silhouette on petals.
        if (vKind > 0.5) {
          float ang = atan(q.y, q.x);
          if (r > 0.96 || (abs(ang) < 0.24 && r > 0.16)) discard;
        } else {
          float petalEdge = 0.84 + 0.14 * cos(atan(q.y, q.x) * 6.0);
          if (r > petalEdge) discard;
        }
        vec3 marigold = vec3(0.7913, 0.2542, 0.0130) * (0.78 + 0.22 * uWeather);
        vec3 jadePad = vec3(0.0423, 0.1022, 0.0648) * (0.85 + 0.25 * uWeather);
        vec3 col = mix(marigold, jadePad, vKind);
        col *= 0.84 + 0.24 * (1.0 - r);
        gl_FragColor = vec4(applyFog(col, vW), 0.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(instGeo, mat);
  mesh.name = 'ambar-mirror-blossoms';
  mesh.frustumCulled = false;
  return { mesh, mat };
}

// Single merged Makara rainwater runoff ribbons pouring into Sanctuary I basin & Sanctuary II channels.
function buildRunoffSpouts(look, spouts) {
  const b = new GeoBuilder();
  const segs = 10;
  for (let i = 0; i < spouts.length; i++) {
    const sp = spouts[i];
    const drop = sp.yTop - sp.yBot;
    const hw = sp.width * 0.5;
    // Perpendicular horizontal half-width along Z (spouts project along +/-X).
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const x0 = sp.x + sp.dirX * (t0 * 1.45);
      const x1 = sp.x + sp.dirX * (t1 * 1.45);
      const y0 = sp.yTop - t0 * t0 * drop;
      const y1 = sp.yTop - t1 * t1 * drop;
      const w0 = hw * (1.0 + t0 * 0.45);
      const w1 = hw * (1.0 + t1 * 0.45);
      b.addQuad(
        [x0, y0, sp.z - w0], [x0, y0, sp.z + w0],
        [x1, y1, sp.z + w1], [x1, y1, sp.z - w1],
        [sp.dirX, 0.25, 0], [1, 1, 1], 0, t0, 1, t1,
      );
    }
  }
  const geo = b.toGeometry();
  const mat = new THREE.ShaderMaterial({
    uniforms: look.uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vW;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: COMMON_GLSL + /* glsl */ `
      varying vec2 vUv;
      varying vec3 vW;
      void main() {
        float flowRate = mix(0.22, 1.0, 1.0 - uWeather * 0.78);
        float streak = 0.55 + 0.45 * sin(vUv.y * 22.0 - uTime * (4.5 + 8.0 * flowRate) + vUv.x * 9.0);
        float edgeX = sin(vUv.x * 3.14159265);
        float splashBot = smoothstep(0.75, 1.0, vUv.y) * 0.35;
        float alpha = edgeX * (0.24 + 0.46 * streak + splashBot) * flowRate * 0.75;
        if (alpha < 0.02) discard;
        vec3 col = mix(uRainColor * 1.15, uCloudRim * 1.05, 0.35 + 0.45 * uWeather);
        gl_FragColor = vec4(applyFog(col, vW), alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ambar-makara-runoff';
  mesh.renderOrder = 10;
  return { mesh, mat };
}

// Foreground clay oil diya lamp + father's cracked bronze bell-shard (Title C & Premise C opening).
function addDiyaAndShard(bowlB, flameB, x, baseY, z, lightList = null) {
  if (lightList) {
    lightList.push([x, baseY + 0.45, z]);
  }
  // Pinched terracotta clay oil diya saucer + warm oil pool + pinched wick spout.
  bowlB.addPrism(x, baseY, z, 0.14, 0.22, 0.08, 8, [0.96, 0.52, 0.30]);
  bowlB.addPrism(x, baseY + 0.08, z, 0.22, 0.20, 0.05, 8, [1.06, 0.62, 0.36]);
  bowlB.addBox(x + 0.20, baseY + 0.08, z - 0.06, 0.14, 0.06, 0.10, [1.02, 0.56, 0.32], -0.3);
  // Warm flickering teardrop flame sitting neatly on the pinched wick lip.
  const fx = x + 0.20;
  const fz = z - 0.06;
  const fy = baseY + 0.11;
  const h = 0.28;
  for (let i = 0; i < 2; i++) {
    const a = i * Math.PI * 0.5 + 0.35;
    const c = Math.cos(a) * 0.12;
    const s = Math.sin(a) * 0.12;
    flameB.addQuad(
      [fx - c, fy, fz - s], [fx + c, fy, fz + s],
      [fx + c * 0.85, fy + h * 0.5, fz + s * 0.85], [fx - c * 0.85, fy + h * 0.5, fz - s * 0.85],
      [0, 1, 0], [1, 1, 1], 0, 0, 1, 0.5,
    );
    flameB.addQuad(
      [fx - c * 0.85, fy + h * 0.5, fz - s * 0.85], [fx + c * 0.85, fy + h * 0.5, fz + s * 0.85],
      [fx + c * 0.55, fy + h, fz + s * 0.55], [fx - c * 0.55, fy + h, fz - s * 0.55],
      [0, 1, 0], [1, 1, 1], 0, 0.5, 1, 1,
    );
  }
  // Father's cracked verdigris-gold cast bronze bell-shard resting beside the diya.
  const sx = x - 0.36;
  const sz = z + 0.18;
  bowlB.addBox(sx, baseY + 0.035, sz, 0.32, 0.055, 0.22, [0.58, 0.78, 0.66], 0.42);
  bowlB.addBox(sx + 0.11, baseY + 0.045, sz - 0.06, 0.16, 0.045, 0.14, [1.12, 0.88, 0.48], -0.25);
  bowlB.addBox(sx - 0.10, baseY + 0.025, sz + 0.08, 0.14, 0.035, 0.10, [0.48, 0.68, 0.58], 0.88);
}

// Sculpted stylized low-poly stranded caravan travellers, hanging brass/clay lanterns, and broad
// unfurling shelter canopies across Sanctuaries I-IV (ONLY 3 extra draw calls, ~4.8k tris total).
function buildLivingShelters(look) {
  const uShelterLit = { value: new THREE.Vector4(0, 0, 0, 0) };

  // 21 varied caravan travellers (zero adjacent twins: varied heights, stances, staffs, shawls, facing yaws!).
  // 13 across Sanctuary I's North Pavilion terraces & Chand Baori East/West steps + 8 in Sanctuaries II-IV.
  const people = [
    // Sanctuary I — East North Pavilion terrace (3 distinct figures prominently framed in Bell I pan!)
    { bell: 0, x: 9.6,  y: 4.5, z: -47.2, dx: -0.2, dz: 3.1, yaw: -0.35, hScale: 1.06, staff: true,  armLift: 0.22, col: [0.24, 0.34, 0.56], shawl: [0.96, 0.68, 0.24], hood: [0.20, 0.26, 0.44] },
    { bell: 0, x: 11.7, y: 4.5, z: -47.6, dx: -0.1, dz: 2.9, yaw: -0.55, hScale: 0.90, staff: false, armLift: 0.14, col: [0.78, 0.30, 0.20], shawl: [0.96, 0.80, 0.52], hood: [0.80, 0.34, 0.22] },
    { bell: 0, x: 14.0, y: 4.5, z: -47.9, dx: -0.4, dz: 3.2, yaw: -0.68, hScale: 0.99, staff: false, armLift: 0.26, col: [0.56, 0.34, 0.24], shawl: [0.94, 0.62, 0.22], hood: [0.92, 0.78, 0.56] },
    // Sanctuary I — West North Pavilion terrace (2 figures balancing the terrace naturally)
    { bell: 0, x: -9.6,  y: 4.5, z: -47.3, dx: 0.3, dz: 3.2, yaw: 0.42, hScale: 1.02, staff: true,  armLift: 0.24, col: [0.76, 0.34, 0.18], shawl: [0.96, 0.82, 0.56], hood: [0.78, 0.36, 0.20] },
    { bell: 0, x: -12.1, y: 4.5, z: -47.8, dx: 0.2, dz: 2.8, yaw: 0.58, hScale: 0.86, staff: false, armLift: 0.12, col: [0.30, 0.38, 0.58], shawl: [0.95, 0.66, 0.26], hood: [0.26, 0.34, 0.52] },
    // Sanctuary I — East Chand Baori zig-zag galleries (step westward -X onto lit steps; visible in Cut 2 & Bell I pan!)
    { bell: 0, x: 18.4, y: 5.6,  z: -36.8, dx: -1.7, dz: 0.2,  yaw: -1.35, hScale: 1.04, staff: true,  armLift: 0.24, col: [0.76, 0.38, 0.20], shawl: [0.98, 0.76, 0.38], hood: [0.84, 0.46, 0.22] },
    { bell: 0, x: 18.4, y: 5.6,  z: -26.2, dx: -1.7, dz: -0.2, yaw: -1.65, hScale: 0.92, staff: false, armLift: 0.16, col: [0.30, 0.40, 0.60], shawl: [0.96, 0.84, 0.62], hood: [0.24, 0.32, 0.50] },
    { bell: 0, x: 19.8, y: 10.8, z: -34.2, dx: -1.5, dz: 0.2,  yaw: -1.42, hScale: 0.98, staff: false, armLift: 0.22, col: [0.68, 0.28, 0.22], shawl: [0.96, 0.68, 0.28], hood: [0.90, 0.74, 0.50] },
    { bell: 0, x: 19.8, y: 10.8, z: -21.5, dx: -1.5, dz: -0.1, yaw: -1.60, hScale: 1.05, staff: true,  armLift: 0.20, col: [0.38, 0.44, 0.56], shawl: [0.95, 0.78, 0.48], hood: [0.30, 0.36, 0.48] },
    // Sanctuary I — West Chand Baori zig-zag galleries (step eastward +X onto lit steps!)
    { bell: 0, x: -18.4, y: 5.6,  z: -36.2, dx: 1.7, dz: 0.1,  yaw: 1.38, hScale: 0.96, staff: false, armLift: 0.20, col: [0.80, 0.36, 0.18], shawl: [0.96, 0.80, 0.54], hood: [0.78, 0.34, 0.20] },
    { bell: 0, x: -18.4, y: 5.6,  z: -24.8, dx: 1.7, dz: -0.2, yaw: 1.62, hScale: 1.04, staff: true,  armLift: 0.24, col: [0.28, 0.38, 0.58], shawl: [0.98, 0.70, 0.28], hood: [0.22, 0.30, 0.48] },
    { bell: 0, x: -19.8, y: 10.8, z: -32.8, dx: 1.5, dz: 0.2,  yaw: 1.48, hScale: 0.88, staff: false, armLift: 0.16, col: [0.66, 0.30, 0.24], shawl: [0.94, 0.82, 0.60], hood: [0.88, 0.72, 0.48] },
    { bell: 0, x: -19.8, y: 10.8, z: -20.5, dx: 1.5, dz: 0.0,  yaw: 1.55, hScale: 1.01, staff: false, armLift: 0.22, col: [0.42, 0.42, 0.52], shawl: [0.96, 0.66, 0.26], hood: [0.34, 0.36, 0.46] },
    // Sanctuary II — Upper Gallery alcoves
    { bell: 1, x: -14.8, y: 16.5, z: -114.0, dx: 1.4, dz: 0, yaw: 1.55, hScale: 1.02, staff: true,  armLift: 0.22, col: [0.78, 0.38, 0.22], shawl: [0.95, 0.76, 0.44], hood: [0.74, 0.34, 0.20] },
    { bell: 1, x: 14.8,  y: 16.5, z: -114.0, dx: -1.4, dz: 0, yaw: -1.55, hScale: 0.94, staff: false, armLift: 0.18, col: [0.34, 0.42, 0.60], shawl: [0.92, 0.80, 0.60], hood: [0.28, 0.36, 0.52] },
    { bell: 1, x: -14.8, y: 16.5, z: -128.0, dx: 1.4, dz: 0, yaw: 1.50, hScale: 0.98, staff: false, armLift: 0.20, col: [0.44, 0.38, 0.54], shawl: [0.96, 0.68, 0.30], hood: [0.88, 0.74, 0.52] },
    { bell: 1, x: 14.8,  y: 16.5, z: -128.0, dx: -1.4, dz: 0, yaw: -1.50, hScale: 1.04, staff: true,  armLift: 0.24, col: [0.72, 0.34, 0.22], shawl: [0.94, 0.78, 0.52], hood: [0.68, 0.30, 0.20] },
    // Sanctuary III — Gorge Overlook side niches
    { bell: 2, x: -11.4, y: 28.0, z: -244.0, dx: 1.2, dz: 0.4, yaw: 1.15, hScale: 1.02, staff: true,  armLift: 0.22, col: [0.80, 0.42, 0.20], shawl: [0.95, 0.74, 0.40], hood: [0.76, 0.38, 0.20] },
    { bell: 2, x: 11.4,  y: 28.0, z: -244.0, dx: -1.2, dz: 0.4, yaw: -1.15, hScale: 0.95, staff: false, armLift: 0.18, col: [0.36, 0.44, 0.60], shawl: [0.94, 0.82, 0.60], hood: [0.28, 0.36, 0.52] },
    // Sanctuary IV — Upper Cloister arches
    { bell: 3, x: -23.6, y: 32.5, z: -298.0, dx: 0.9, dz: 0, yaw: 1.55, hScale: 1.00, staff: true,  armLift: 0.22, col: [0.76, 0.36, 0.22], shawl: [0.96, 0.72, 0.34], hood: [0.72, 0.32, 0.20] },
    { bell: 3, x: 23.6,  y: 32.5, z: -298.0, dx: -0.9, dz: 0, yaw: -1.55, hScale: 0.93, staff: false, armLift: 0.18, col: [0.32, 0.40, 0.58], shawl: [0.92, 0.82, 0.62], hood: [0.26, 0.34, 0.50] },
  ];

  // ---- Mesh 1: Articulated Draped Human Travellers + Brass Lantern Cages & Staffs ----
  const pPos = [], pNorm = [], pCol = [], pBell = [], pStep = [], pRise = [], pIdx = [];
  let pv = 0;

  function addTravellerElliptic(p, cy, y0, y1, rx0, rz0, rx1, rz1, ox0, oz0, ox1, oz1, segs, col, r0, r1, capTop = true) {
    const cyaw = Math.cos(p.yaw), syaw = Math.sin(p.yaw);
    const toW = (lx, ly, lz) => [p.x + lx * cyaw + lz * syaw, p.y + ly, p.z - lx * syaw + lz * cyaw];
    const toN = (nx, ny, nz) => [nx * cyaw + nz * syaw, ny, -nx * syaw + nz * cyaw];

    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU;
      const a1 = ((i + 1) / segs) * TAU;
      const am = (a0 + a1) * 0.5;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const nW = toN(Math.cos(am), 0.16, Math.sin(am));
      const v0 = toW(ox0 + c0 * rx0, y0, oz0 + s0 * rz0);
      const v1 = toW(ox0 + c1 * rx0, y0, oz0 + s1 * rz0);
      const v2 = toW(ox1 + c1 * rx1, y1, oz1 + s1 * rz1);
      const v3 = toW(ox1 + c0 * rx1, y1, oz1 + s0 * rz1);
      const verts = [
        [v0, r0], [v1, r0], [v2, r1], [v3, r1],
      ];
      for (let k = 0; k < 4; k++) {
        pPos.push(verts[k][0][0], verts[k][0][1], verts[k][0][2]);
        pNorm.push(nW[0], nW[1], nW[2]);
        pCol.push(col[0], col[1], col[2]);
        pBell.push(p.bell);
        pStep.push(p.dx, 0, p.dz);
        pRise.push(verts[k][1]);
      }
      pIdx.push(pv, pv + 1, pv + 2, pv, pv + 2, pv + 3);
      pv += 4;
    }
    if (capTop) {
      const capStart = pv;
      const tc = toW(ox1, y1, oz1);
      pPos.push(tc[0], tc[1], tc[2]);
      pNorm.push(0, 1, 0);
      pCol.push(col[0] * 1.06, col[1] * 1.04, col[2] * 1.02);
      pBell.push(p.bell);
      pStep.push(p.dx, 0, p.dz);
      pRise.push(r1);
      pv++;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * TAU;
        const vt = toW(ox1 + Math.cos(a) * rx1, y1, oz1 + Math.sin(a) * rz1);
        pPos.push(vt[0], vt[1], vt[2]);
        pNorm.push(0, 1, 0);
        pCol.push(col[0] * 1.06, col[1] * 1.04, col[2] * 1.02);
        pBell.push(p.bell);
        pStep.push(p.dx, 0, p.dz);
        pRise.push(r1);
        pv++;
      }
      for (let i = 0; i < segs; i++) {
        pIdx.push(capStart, capStart + 1 + ((i + 1) % segs), capStart + 1 + i);
      }
    }
    void cy;
  }

  // Track exact world-space hanging lantern centers for Mesh 2 glow!
  const lanternCoords = [];
  const skinCol = [0.68, 0.44, 0.30];
  const sandalCol = [0.34, 0.24, 0.18];
  const brassCol = [0.95, 0.72, 0.30];
  const woodCol = [0.46, 0.30, 0.18];

  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    const s = p.hScale;
    const cyaw = Math.cos(p.yaw), syaw = Math.sin(p.yaw);

    // 1. Staggered grounded feet / ankles (clearly breaks cylinder silhouette at the hem!).
    addTravellerElliptic(p, 0, 0.00, 0.24 * s, 0.08 * s, 0.10 * s, 0.07 * s, 0.08 * s, -0.11 * s, -0.04 * s, -0.10 * s, -0.02 * s, 5, sandalCol, 0.0, 0.02, false);
    addTravellerElliptic(p, 0, 0.00, 0.24 * s, 0.08 * s, 0.10 * s, 0.07 * s, 0.08 * s,  0.11 * s,  0.05 * s,  0.10 * s,  0.03 * s, 5, sandalCol, 0.0, 0.02, false);

    // 2. Flared elliptical draped dhoti / robe skirt (wider across X than Z, natural hip taper!).
    addTravellerElliptic(p, 0, 0.16 * s, 0.94 * s, 0.30 * s, 0.20 * s, 0.21 * s, 0.14 * s, 0, 0, 0, 0, 8, p.col, 0.02, 0.20, false);

    // 3. Broad human shoulders & draped shawl cape (elliptical: 0.30m half-width X, 0.16m depth Z!).
    addTravellerElliptic(p, 0, 0.90 * s, 1.40 * s, 0.22 * s, 0.15 * s, 0.28 * s, 0.15 * s, 0, 0, 0, 0.02 * s, 8, p.shawl, 0.20, 0.34, true);

    // 4. Distinct sculpted neck + warm brown human face + draped Rajasthani turban / headscarf hood!
    addTravellerElliptic(p, 0, 1.38 * s, 1.50 * s, 0.075 * s, 0.07 * s, 0.07 * s, 0.068 * s, 0, 0.02 * s, 0, 0.03 * s, 6, skinCol, 0.34, 0.37, false);
    // Warm sculpted head/face oval facing forward (+Z local).
    addTravellerElliptic(p, 0, 1.48 * s, 1.69 * s, 0.105 * s, 0.115 * s, 0.095 * s, 0.105 * s, 0, 0.04 * s, 0, 0.04 * s, 7, skinCol, 0.37, 0.40, true);
    // Layered Rajasthani turban / draped rain-hood wrapping crown & back of head (leaving face clear!).
    addTravellerElliptic(p, 0, 1.58 * s, 1.77 * s, 0.135 * s, 0.135 * s, 0.115 * s, 0.125 * s, 0, 0.01 * s, 0, -0.01 * s, 8, p.hood, 0.38, 0.42, true);
    // Draped hood shawl-tail cascading neatly down the back of shoulders.
    addTravellerElliptic(p, 0, 1.18 * s, 1.56 * s, 0.18 * s, 0.06 * s, 0.12 * s, 0.05 * s, 0, -0.14 * s, 0, -0.10 * s, 6, p.hood, 0.28, 0.38, false);

    // 5. Left arm bent across chest (clutching shawl or holding tall caravan walking staff).
    addTravellerElliptic(p, 0, 1.06 * s, 1.34 * s, 0.07 * s, 0.07 * s, 0.075 * s, 0.075 * s, -0.26 * s, 0.08 * s, -0.25 * s, 0.02 * s, 5, p.shawl, 0.26, 0.33, true);
    addTravellerElliptic(p, 0, 1.02 * s, 1.12 * s, 0.055 * s, 0.055 * s, 0.06 * s, 0.06 * s, -0.10 * s, 0.16 * s, -0.24 * s, 0.09 * s, 5, skinCol, 0.25, 0.27, true);
    if (p.staff) {
      addTravellerElliptic(p, 0, 0.00, 1.82 * s, 0.026, 0.026, 0.022, 0.022, -0.32 * s, 0.18 * s, -0.30 * s, 0.16 * s, 5, woodCol, 0.0, 0.04, true);
    }

    // 6. Extended right upper arm + forearm holding out a hanging brass oil lantern!
    const handX = 0.26 * s;
    const handY = (1.16 + p.armLift) * s;
    const handZ = 0.46 * s;
    addTravellerElliptic(p, 0, 1.14 * s, 1.35 * s, 0.07 * s, 0.07 * s, 0.075 * s, 0.075 * s, 0.27 * s, 0.14 * s, 0.25 * s, 0.02 * s, 5, p.shawl, 0.28, 0.34, true);
    addTravellerElliptic(p, 0, 1.12 * s, handY, 0.058 * s, 0.058 * s, 0.048 * s, 0.048 * s, 0.27 * s, 0.15 * s, handX, handZ, 5, skinCol, 0.28, 0.31, true);

    // 7. Hanging brass lantern cage suspended beneath the outstretched hand!
    const lanTopY = handY - 0.04;
    const lanBotY = lanTopY - 0.30;
    addTravellerElliptic(p, 0, lanTopY - 0.06, lanTopY + 0.02, 0.11, 0.11, 0.04, 0.04, handX, handZ, handX, handZ, 6, brassCol, 0.30, 0.31, true);
    addTravellerElliptic(p, 0, lanBotY, lanBotY + 0.05, 0.08, 0.08, 0.10, 0.10, handX, handZ, handX, handZ, 6, brassCol, 0.28, 0.29, true);

    // World position of the glowing flame inside this traveller's hanging lantern (at emerged lit=1 position!).
    const wx = p.x + p.dx + handX * cyaw + handZ * syaw;
    const wy = p.y + (lanBotY + lanTopY) * 0.5;
    const wz = p.z + p.dz - handX * syaw + handZ * cyaw;
    lanternCoords.push({ x: wx, y: wy, z: wz, r: 0.28, bell: p.bell });
  }

  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
  pGeo.setAttribute('normal', new THREE.Float32BufferAttribute(pNorm, 3));
  pGeo.setAttribute('color', new THREE.Float32BufferAttribute(pCol, 3));
  pGeo.setAttribute('aBell', new THREE.Float32BufferAttribute(pBell, 1));
  pGeo.setAttribute('aStep', new THREE.Float32BufferAttribute(pStep, 3));
  pGeo.setAttribute('aRise', new THREE.Float32BufferAttribute(pRise, 1));
  pGeo.setIndex(pIdx);
  pGeo.computeBoundingSphere();

  const travellerMat = new THREE.ShaderMaterial({
    uniforms: { ...look.uniforms, uShelterLit },
    vertexColors: true,
    vertexShader: /* glsl */ `
      uniform vec4 uShelterLit;
      attribute float aBell;
      attribute vec3 aStep;
      attribute float aRise;
      varying vec3 vW;
      varying vec3 vN;
      varying vec3 vCol;
      varying float vLit;
      float pickLit(float idx) {
        if (idx < 0.5) return uShelterLit.x;
        if (idx < 1.5) return uShelterLit.y;
        if (idx < 2.5) return uShelterLit.z;
        return uShelterLit.w;
      }
      void main() {
        float lit = smoothstep(0.0, 1.0, pickLit(aBell));
        vLit = lit;
        vec3 pos = position + aStep * lit;
        // Huddle low in darkened storm alcoves before Bell rings; step out upright when lit!
        pos.y -= aRise * (1.0 - lit);
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vW = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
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
      varying float vLit;
      void main() {
        vec3 N = normalize(vN);
        vec3 V = normalize(uEye - vW);
        float ndl = max(dot(N, uSunDir), 0.0) * 0.72 + 0.22;
        vec3 base = vCol * vCol; // linearize painterly Rajasthani cloth & skin tones
        vec3 shd = mix(base * vec3(0.32, 0.40, 0.64), uStoneShadow, 0.42);
        vec3 col = paint3(base * 1.24, base * 0.88, shd, ndl);
        // Warm oil-lantern glow illuminating each emerged traveller's shawl & face!
        float fres = pow(1.0 - max(dot(N, V), 0.0), 2.5);
        col += vec3(0.54, 0.23, 0.045) * vLit * (0.48 + 0.52 * fres);
        gl_FragColor = vec4(applyFog(col, vW), 0.0);
      }
    `,
  });
  const travellersMesh = new THREE.Mesh(pGeo, travellerMat);
  travellersMesh.name = 'ambar-shelter-travellers';
  travellersMesh.frustumCulled = false;

  // ---- Mesh 2: Warm Clay & Brass Lantern Glow Cores (held by travellers + Chand Baori step strings) ----
  const lPos = [], lUv = [], lBell = [], lIdx = [];
  let lv = 0;
  function addLanternQuad(cx, cy, cz, r, bell) {
    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI * 0.5 + 0.4;
      const dx = Math.cos(a) * r;
      const dz = Math.sin(a) * r;
      const pts = [
        [cx - dx, cy - r, cz - dz, 0, 0],
        [cx + dx, cy - r, cz + dz, 1, 0],
        [cx + dx, cy + r, cz + dz, 1, 1],
        [cx - dx, cy + r, cz - dz, 0, 1],
      ];
      for (let k = 0; k < 4; k++) {
        lPos.push(pts[k][0], pts[k][1], pts[k][2]);
        lUv.push(pts[k][3], pts[k][4]);
        lBell.push(bell);
      }
      lIdx.push(lv, lv + 1, lv + 2, lv, lv + 2, lv + 3);
      lv += 4;
    }
  }
  for (let i = 0; i < lanternCoords.length; i++) {
    const lc = lanternCoords[i];
    addLanternQuad(lc.x, lc.y, lc.z, lc.r, lc.bell);
  }
  // Extra warm gallery lantern garlands strung across Sanctuary I Chand Baori landings & North Pavilion arches.
  for (const side of [-1, 1]) {
    for (const lz of [-15, -23, -31, -39]) {
      addLanternQuad(side * 16.4, 7.2, lz, 0.34, 0);
      addLanternQuad(side * 18.4, 12.4, lz, 0.34, 0);
    }
    addLanternQuad(side * 10.6, 7.4, -42.4, 0.34, 0);
    addLanternQuad(side * 14.4, 7.4, -42.4, 0.34, 0);
  }
  const lGeo = new THREE.BufferGeometry();
  lGeo.setAttribute('position', new THREE.Float32BufferAttribute(lPos, 3));
  lGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lUv, 2));
  lGeo.setAttribute('aBell', new THREE.Float32BufferAttribute(lBell, 1));
  lGeo.setIndex(lIdx);
  lGeo.computeBoundingSphere();

  const lanternMat = new THREE.ShaderMaterial({
    uniforms: { ...look.uniforms, uShelterLit },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform vec4 uShelterLit;
      attribute float aBell;
      varying vec2 vUv;
      varying vec3 vW;
      varying float vLit;
      float pickLit(float idx) {
        if (idx < 0.5) return uShelterLit.x;
        if (idx < 1.5) return uShelterLit.y;
        if (idx < 2.5) return uShelterLit.z;
        return uShelterLit.w;
      }
      void main() {
        vUv = uv;
        vLit = smoothstep(0.0, 1.0, pickLit(aBell));
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: COMMON_GLSL + /* glsl */ `
      varying vec2 vUv;
      varying vec3 vW;
      varying float vLit;
      void main() {
        if (vLit < 0.02) discard;
        vec2 q = vUv * 2.0 - 1.0;
        float r = length(q);
        float halo = (1.0 - smoothstep(0.18, 1.0, r));
        float flick = 0.88 + 0.14 * sin(uTime * 11.5 + vW.x * 2.1 + vW.z * 1.7);
        float alpha = halo * vLit * 0.94;
        if (alpha < 0.03) discard;
        vec3 col = mix(vec3(1.18, 0.44, 0.06), vec3(1.50, 0.94, 0.36), 1.0 - smoothstep(0.0, 0.52, r)) * flick;
        gl_FragColor = vec4(applyFog(col, vW), alpha);
      }
    `,
  });
  const lanternsMesh = new THREE.Mesh(lGeo, lanternMat);
  lanternsMesh.name = 'ambar-shelter-lanterns';
  lanternsMesh.frustumCulled = false;
  lanternsMesh.renderOrder = 11;

  // ---- Mesh 3: Broad Unfurling Terracotta / Saffron Shelter Canopies ----
  const tPos = [], tNorm = [], tUv = [], tBell = [], tUnfurl = [], tCol = [], tIdx = [];
  let tv = 0;
  function addShelterTarpX(xWall, yTop, z0, z1, dirX, reach, drop, bell, col) {
    const segs = 3;
    for (let s = 0; s < segs; s++) {
      const za = z0 + (z1 - z0) * (s / segs);
      const zb = z0 + (z1 - z0) * ((s + 1) / segs);
      const pts = [
        [xWall, yTop, za, 0, 0, 0, 0, 0],
        [xWall, yTop, zb, 1, 0, 0, 0, 0],
        [xWall, yTop - 0.12, zb, 1, 1, dirX * reach, -drop, 0],
        [xWall, yTop - 0.12, za, 0, 1, dirX * reach, -drop, 0],
      ];
      for (let k = 0; k < 4; k++) {
        tPos.push(pts[k][0], pts[k][1], pts[k][2]);
        tNorm.push(dirX * 0.25, 0.96, 0);
        tUv.push(pts[k][3], pts[k][4]);
        tUnfurl.push(pts[k][5], pts[k][6], pts[k][7]);
        tBell.push(bell);
        tCol.push(col[0], col[1], col[2]);
      }
      tIdx.push(tv, tv + 1, tv + 2, tv, tv + 2, tv + 3);
      tv += 4;
    }
  }
  function addShelterTarpZ(x0, x1, yTop, zWall, dirZ, reach, drop, bell, col) {
    const segs = 3;
    for (let s = 0; s < segs; s++) {
      const xa = x0 + (x1 - x0) * (s / segs);
      const xb = x0 + (x1 - x0) * ((s + 1) / segs);
      const pts = [
        [xa, yTop, zWall, 0, 0, 0, 0, 0],
        [xb, yTop, zWall, 1, 0, 0, 0, 0],
        [xb, yTop - 0.12, zWall, 1, 1, 0, -drop, dirZ * reach],
        [xa, yTop - 0.12, zWall, 0, 1, 0, -drop, dirZ * reach],
      ];
      for (let k = 0; k < 4; k++) {
        tPos.push(pts[k][0], pts[k][1], pts[k][2]);
        tNorm.push(0, 0.96, dirZ * 0.25);
        tUv.push(pts[k][3], pts[k][4]);
        tUnfurl.push(pts[k][5], pts[k][6], pts[k][7]);
        tBell.push(bell);
        tCol.push(col[0], col[1], col[2]);
      }
      tIdx.push(tv, tv + 1, tv + 2, tv, tv + 2, tv + 3);
      tv += 4;
    }
  }
  for (const side of [-1, 1]) {
    // Broad unfurling terracotta & saffron canopies directly over Sanctuary I's North Pavilion terraces!
    const xA = side > 0 ? 8.0 : -16.8;
    const xB = side > 0 ? 16.8 : -8.0;
    addShelterTarpZ(xA, xB, 8.6, -45.4, 1, 3.6, 0.85, 0, side > 0 ? [0.84, 0.36, 0.14] : [0.88, 0.48, 0.14]);
    // Chand Baori East & West stepwell gallery canopies.
    addShelterTarpX(side * 20.8, 13.6, -15, -26, -side, 2.8, 0.68, 0, [0.76, 0.28, 0.14]);
    addShelterTarpX(side * 20.8, 13.6, -28, -39, -side, 2.8, 0.68, 0, [0.88, 0.48, 0.12]);
    addShelterTarpX(side * 19.0, 8.4, -17, -27, -side, 2.5, 0.58, 0, [0.86, 0.44, 0.14]);
    addShelterTarpX(side * 19.0, 8.4, -29, -39, -side, 2.5, 0.58, 0, [0.74, 0.26, 0.14]);
    // Sanctuary IV Upper Cloister tarps.
    addShelterTarpX(side * 23.4, 36.2, -293, -303, -side, 2.1, 0.50, 3, [0.84, 0.40, 0.14]);
    addShelterTarpX(side * 23.4, 36.2, -317, -327, -side, 2.1, 0.50, 3, [0.78, 0.28, 0.14]);
  }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
  tGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tNorm, 3));
  tGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2));
  tGeo.setAttribute('color', new THREE.Float32BufferAttribute(tCol, 3));
  tGeo.setAttribute('aBell', new THREE.Float32BufferAttribute(tBell, 1));
  tGeo.setAttribute('aUnfurl', new THREE.Float32BufferAttribute(tUnfurl, 3));
  tGeo.setIndex(tIdx);
  tGeo.computeBoundingSphere();

  const tarpMat = new THREE.ShaderMaterial({
    uniforms: { ...look.uniforms, uShelterLit },
    vertexColors: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform vec4 uShelterLit;
      uniform float uTime;
      uniform float uAir;
      attribute float aBell;
      attribute vec3 aUnfurl;
      varying vec3 vW;
      varying vec3 vN;
      varying vec3 vCol;
      varying vec2 vUv;
      float pickLit(float idx) {
        if (idx < 0.5) return uShelterLit.x;
        if (idx < 1.5) return uShelterLit.y;
        if (idx < 2.5) return uShelterLit.z;
        return uShelterLit.w;
      }
      void main() {
        vUv = uv;
        float lit = smoothstep(0.0, 1.0, pickLit(aBell));
        float wave = sin(uTime * 5.2 + (position.x + position.z) * 0.9 + uv.y * 3.0) * 0.08 * uv.y * lit * (0.4 + 0.6 * uAir);
        vec3 p = position + aUnfurl * (0.06 + 0.94 * lit) + vec3(0.0, wave, 0.0);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vW = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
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
      varying vec2 vUv;
      void main() {
        vec3 N = normalize(vN);
        if (!gl_FrontFacing) N = -N;
        float lit = max(dot(N, uSunDir), 0.0) * 0.72 + 0.24;
        float border = step(0.84, vUv.y);
        vec3 base = mix(vCol * vCol, vec3(0.85, 0.52, 0.14), border * 0.72);
        vec3 col = paint3(base * 1.25, base * 0.88, mix(base * 0.4, uStoneShadow, 0.5), lit);
        gl_FragColor = vec4(applyFog(col, vW), 0.0);
      }
    `,
  });
  const tarpsMesh = new THREE.Mesh(tGeo, tarpMat);
  tarpsMesh.name = 'ambar-shelter-tarps';
  tarpsMesh.frustumCulled = false;

  return {
    uShelterLit,
    travellersMesh,
    lanternsMesh,
    tarpsMesh,
    dispose() {
      travellerMat.dispose();
      lanternMat.dispose();
      tarpMat.dispose();
    },
  };
}

// Hammered-bronze temple portcullis gate mesh (slides smoothly upward when its Sanctuary Bell rings!).
function buildBellGateMesh(mat, width, height) {
  const b = new GeoBuilder();
  const barCount = Math.max(7, Math.round(width / 1.05));
  const halfW = width * 0.5;
  const brass = [1.05, 0.96, 0.84];
  const darkBronze = [0.78, 0.74, 0.72];

  // Vertical forged bronze spear bars.
  for (let i = 0; i <= barCount; i++) {
    const lx = -halfW + (i / barCount) * width;
    b.addBox(lx, height * 0.5, 0, 0.13, height, 0.13, darkBronze);
    // Pointed forged spear tip along bottom edge.
    b.addPrism(lx, -0.22, 0, 0.04, 0.11, 0.24, 4, brass);
  }
  // 3 heavy horizontal cross-rails + central bronze temple-bell seal plate.
  for (const ry of [0.55, height * 0.5, height - 0.32]) {
    b.addBox(0, ry, 0, width + 0.2, 0.22, 0.22, brass);
  }
  b.addPrism(0, height * 0.5 - 0.45, 0, 0.65, 0.65, 0.90, 8, [1.14, 1.02, 0.82]);

  const geo = b.toGeometry();
  const mesh = new THREE.Mesh(geo, mat);
  return mesh;
}

export function makeWorld(scene, look) {
  const root = new THREE.Group();
  root.name = 'ambar-world';
  if (scene) scene.add(root);

  // Shared materials from render/look.js (hasWarm enables baked brazier firelight pools!).
  const wallMat = look.createStoneMaterial({ floor: false, asideCutout: false, hasWarm: true, vertexColors: true });
  const floorMat = look.createStoneMaterial({ floor: true, asideCutout: false, hasWarm: true, vertexColors: true });
  const asideWallMat = look.createStoneMaterial({ floor: false, asideCutout: true, hasWarm: true, vertexColors: true });
  const horizonMat = look.createStoneMaterial({ floor: false, asideCutout: false, hasWarm: false, vertexColors: true });
  const jaliMat = look.createJaliMaterial();
  const bannerMat = look.createBannerMaterial();
  const brazierMat = look.createBrazierMaterial();
  const emberMat = look.createEmberMaterial();

  const brazierLights = [];
  const placeBrazier = (x, baseY, z) => {
    addBrazierToBuilders(brazierBowlBuilder, brazierFlameBuilder, x, baseY, z, brazierLights);
  };
  const placeBanner = (x, topY, z, width, length, rotY = 0, bracketDir = -1) => {
    addBannerToBuilder(bannerBuilder, x, topY, z, width, length, rotY, brazierBowlBuilder, bracketDir);
  };

  // 6 spatial zones x 3 static stone buckets -> 18 merged chunks (ideal for 9-slice shadow map!).
  const zoneBuckets = Array.from({ length: 6 }, () => ({
    floor: new GeoBuilder(),
    wall: new GeoBuilder(),
    aside: new GeoBuilder(),
  }));
  const bannerBuilder = new GeoBuilder(true);
  const brazierBowlBuilder = new GeoBuilder();
  const brazierFlameBuilder = new GeoBuilder();

  // ---- Collision & Spatial Query Databases (zero-alloc flat lists) ----
  const walkSlabs = [];      // { x0, x1, z0, z1, y, surface, sanctuary, dynamicSpanIdx }
  const walkCircles = [];    // { cx, cz, r, y, annulusIn, annulusOut, sanctuary }
  const walkRamps = [];      // { x0, x1, z0, z1, y0, y1, nx, ny, nz, sanctuary }
  const solidBoxes = [];     // { x0, x1, y0, y1, z0, z1, wallId, active, hazardIdx, spanIdx }
  const solidCyls = [];      // { x, z, r, y0, y1, wallId, active, hazardIdx }
  const vaultables = [];     // { cx, cz, halfW, halfD, baseY, edgeY, nx, nz, kind, styleHint }
  const wallRuns = [];       // { wallId, x0, x1, z0, z1, y0, y1, nx, nz }
  const hazards = [];        // { id, kind, pos: Vector3, normal: Vector3, radius, broken, hits, maxHits, destructible, instanceIdx, boxIdx, cylIdx, waterY }
  const bells = [];          // { id, index, sanctuary, pos: Vector3, rung, ready, pivot, clapperPivot, mat, angle, vel }
  const aqueductSpans = [];  // { idx, zCenter, group, baseY, collapsed, falling, dropY, tilt, slabIdx, boxIdx }

  const basins = DEFAULT_BASINS.map((b) => ({ ...b }));
  const coveredZones = DEFAULT_COVERED_ZONES.map((z) => ({ ...z }));
  const thermals = DEFAULT_THERMALS.map((t) => ({ ...t }));

  // Helpers to register spatial collision primitives cleanly.
  function addWalkSlab(x0, x1, z0, z1, y, sanctuary, surface = 'stone', dynamicSpanIdx = -1) {
    const idx = walkSlabs.length;
    walkSlabs.push({
      x0: Math.min(x0, x1),
      x1: Math.max(x0, x1),
      z0: Math.min(z0, z1),
      z1: Math.max(z0, z1),
      y,
      surface,
      sanctuary,
      dynamicSpanIdx,
    });
    // Also add thick underside AABB so camera raycast collides against deck edges cleanly.
    const boxIdx = solidBoxes.length;
    solidBoxes.push({
      x0: Math.min(x0, x1),
      x1: Math.max(x0, x1),
      y0: y - 1.4,
      y1: y - 0.04,
      z0: Math.min(z0, z1),
      z1: Math.max(z0, z1),
      wallId: `${sanctuary}-deck`,
      active: true,
      hazardIdx: -1,
      spanIdx: dynamicSpanIdx,
    });
    return { slabIdx: idx, boxIdx };
  }

  function addWalkRamp(x0, x1, zStart, yStart, zEnd, yEnd, sanctuary) {
    const dz = zEnd - zStart;
    const dy = yEnd - yStart;
    const len = Math.hypot(dz, dy) || 1;
    const ny = Math.abs(dz) / len;
    const nz = (dy / len) * (dz < 0 ? 1 : -1);
    walkRamps.push({
      x0: Math.min(x0, x1),
      x1: Math.max(x0, x1),
      zStart,
      yStart,
      zEnd,
      yEnd,
      zMin: Math.min(zStart, zEnd),
      zMax: Math.max(zStart, zEnd),
      nx: 0,
      ny,
      nz,
      sanctuary,
    });
  }

  function addSolidBox(x0, x1, y0, y1, z0, z1, wallId = 'wall', hazardIdx = -1) {
    const idx = solidBoxes.length;
    solidBoxes.push({
      x0: Math.min(x0, x1),
      x1: Math.max(x0, x1),
      y0: Math.min(y0, y1),
      y1: Math.max(y0, y1),
      z0: Math.min(z0, z1),
      z1: Math.max(z0, z1),
      wallId,
      active: true,
      hazardIdx,
      spanIdx: -1,
    });
    return idx;
  }

  function addSolidCyl(x, z, r, y0, y1, wallId = 'pillar', hazardIdx = -1) {
    const idx = solidCyls.length;
    solidCyls.push({ x, z, r, y0, y1, wallId, active: true, hazardIdx });
    return idx;
  }

  function addVault(cx, cz, halfW, halfD, baseY, height, nx, nz, kind = 'parapet', styleHint = 'hand') {
    vaultables.push({
      cx,
      cz,
      halfW,
      halfD,
      baseY,
      edgeY: baseY + height,
      nx,
      nz,
      kind,
      styleHint,
    });
  }

  function addWallRunSurface(wallId, x0, x1, z0, z1, y0, y1, nx, nz) {
    wallRuns.push({
      wallId,
      x0: Math.min(x0, x1),
      x1: Math.max(x0, x1),
      z0: Math.min(z0, z1),
      z1: Math.max(z0, z1),
      y0,
      y1,
      nx,
      nz,
    });
  }

  // Dynamic Jali screen placements (rendered in 1 single InstancedMesh of 16 screens).
  const jaliPlacements = [];
  function placeJaliHazard(zoneIdx, id, x, y, z, rotY = 0) {
    const hIdx = hazards.length;
    const instIdx = jaliPlacements.length;
    const b = zoneBuckets[zoneIdx].aside;
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);

    // Pale sandstone outer portal frame (merged into static aside masonry).
    const halfSpan = 1.38;
    for (const side of [-1, 1]) {
      const px = x + side * halfSpan * c;
      const pz = z - side * halfSpan * s;
      b.addBox(px, y + 1.45, pz, 0.36, 2.9, 0.42, [1.06, 1.02, 0.96], rotY);
    }
    b.addBox(x, y + 2.95, z, 3.25, 0.34, 0.56, [1.08, 1.03, 0.98], rotY);
    b.addBox(x, y + 0.12, z, 3.15, 0.24, 0.48, [0.94, 0.92, 0.94], rotY);

    const halfX = Math.abs(c) * 1.25 + Math.abs(s) * 0.28;
    const halfZ = Math.abs(s) * 1.25 + Math.abs(c) * 0.28;
    const boxIdx = addSolidBox(x - halfX, x + halfX, y, y + 2.8, z - halfZ, z + halfZ, id, hIdx);

    jaliPlacements.push({ x, y, z, rotY, hIdx });
    hazards.push({
      id,
      kind: 'jali',
      pos: new THREE.Vector3(x, y + 1.3, z),
      normal: new THREE.Vector3(-s, 0, c).normalize(),
      radius: 1.45,
      broken: false,
      hits: 0,
      maxHits: 1,
      destructible: true,
      instanceIdx: instIdx,
      boxIdx,
      cylIdx: -1,
      waterY: 0,
    });
  }

  function placePillarHazard(zoneIdx, id, x, y, z, r, h) {
    const hIdx = hazards.length;
    buildArticulatedPillar(zoneBuckets[zoneIdx].aside, x, y, z, r, h);
    const cylIdx = addSolidCyl(x, z, r * 1.05, y, y + h, id, hIdx);
    hazards.push({
      id,
      kind: 'pillar',
      pos: new THREE.Vector3(x, y + 1.4, z),
      normal: new THREE.Vector3(0, 0, 1),
      radius: r * 1.25,
      broken: false,
      hits: 0,
      maxHits: 99,
      destructible: false,
      instanceIdx: -1,
      boxIdx: -1,
      cylIdx,
      waterY: 0,
    });
  }

  // Summit destructible monoliths (rendered in 1 InstancedMesh of 8 monoliths).
  const monolithPlacements = [];
  function placeSummitMonolith(id, x, y, z) {
    const hIdx = hazards.length;
    const instIdx = monolithPlacements.length;
    const cylIdx = addSolidCyl(x, z, 1.02, y, y + 5.5, id, hIdx);
    monolithPlacements.push({ x, y, z, hIdx });
    hazards.push({
      id,
      kind: 'pillar',
      pos: new THREE.Vector3(x, y + 1.8, z),
      normal: new THREE.Vector3(-x, 0, -(z + 424)).normalize(),
      radius: 1.2,
      broken: false,
      hits: 0,
      maxHits: 2,
      destructible: true,
      instanceIdx: instIdx,
      boxIdx: -1,
      cylIdx,
      waterY: 56.05,
    });
  }

  function placeRingoutHazard(id, x, y, z, nx, nz, waterY) {
    hazards.push({
      id,
      kind: 'ringout',
      pos: new THREE.Vector3(x, y + 0.9, z),
      normal: new THREE.Vector3(nx, 0, nz).normalize(),
      radius: 2.2,
      broken: false,
      hits: 0,
      maxHits: 999,
      destructible: false,
      instanceIdx: -1,
      boxIdx: -1,
      cylIdx: -1,
      waterY,
    });
  }

  function placeBellArch(zoneIdx, id, index, sanctuary, x, baseY, z, archH, isGreatSpire = false) {
    const b = zoneBuckets[zoneIdx].wall;
    const spanW = isGreatSpire ? 9.6 : 6.4;
    const depth = isGreatSpire ? 2.4 : 1.7;
    buildRecessedArch(b, x, baseY, z, spanW, archH, depth, 0);

    // Side pier colliders (leaving wide central arch portal completely unobstructed!).
    const pierX = spanW * 0.44;
    addSolidBox(x - pierX - 0.8, x - pierX + 0.8, baseY, baseY + archH, z - depth * 0.5, z + depth * 0.5, `${id}-pier-w`);
    addSolidBox(x + pierX - 0.8, x + pierX + 0.8, baseY, baseY + archH, z - depth * 0.5, z + depth * 0.5, `${id}-pier-e`);

    // Decorative stepped lotus finial crown; Fifth Bell rises to iconic Y = 74.0 m horizon landmark!
    const finialBase = baseY + archH + 0.16;
    if (isGreatSpire) {
      b.addBox(x, finialBase + 1.0, z, 7.6, 2.0, 2.8, [1.06, 1.02, 0.96]);
      b.addPrism(x, finialBase + 2.0, z, 2.8, 1.5, 3.6, 8, [1.08, 1.02, 0.95], Math.PI / 8);
      b.addPrism(x, finialBase + 5.6, z, 1.5, 0.45, 2.8, 8, [1.10, 1.04, 0.96], Math.PI / 8);
      // Flanking pinnacle turrets creating unmistakable distant silhouette from Sanctuary 0 -> V.
      for (const s of [-1, 1]) {
        buildArticulatedPillar(b, x + s * 4.6, baseY, z, 0.72, archH + 3.2);
        b.addPrism(x + s * 4.6, baseY + archH + 3.2, z, 0.95, 0.18, 2.6, 8, [1.08, 1.02, 0.95]);
      }
    } else {
      b.addPrism(x, finialBase, z, 1.4, 0.55, 1.8, 8, [1.06, 1.02, 0.96], Math.PI / 8);
      b.addPrism(x, finialBase + 1.8, z, 0.55, 0.12, 0.95, 8, [1.10, 1.04, 0.96], Math.PI / 8);
    }

    // Braziers framing every Bell Arch.
    placeBrazier(x - pierX - 1.1, baseY, z + 1.6);
    placeBrazier(x + pierX + 1.1, baseY, z + 1.6);

    // Suspended swinging bronze temple bell hung cleanly within Kavi's palm-strike reach (~1.70-1.75m rim!).
    const bellMat = look.createBellMaterial();
    const bellR = isGreatSpire ? 1.75 : 1.08;
    const bellH = isGreatSpire ? 3.20 : 2.15;
    const { pivot, clapperPivot } = buildBellMesh(bellMat, bellR, bellH);
    const hangY = baseY + (isGreatSpire ? 4.95 : 3.85);
    pivot.position.set(x, hangY, z);
    root.add(pivot);

    // Bronze suspension chain rod connecting arch crown to bell yoke.
    b.addPrism(x, hangY, z, 0.10, 0.10, Math.max(0.4, baseY + archH - 0.5 - hangY), 6, [0.75, 0.78, 0.80]);

    bells.push({
      id,
      index,
      sanctuary,
      pos: new THREE.Vector3(x, baseY, z),
      rimPos: new THREE.Vector3(x, hangY - bellH * 0.94, z + bellR * 0.94),
      radius: bellR,
      rung: false,
      ready: false,
      pivot,
      clapperPivot,
      mat: bellMat,
      angle: 0,
      vel: 0,
      clapperAngle: 0,
      clapperVel: 0,
      glowLevel: 0,
    });
  }

  // ============================================================================
  // ZONE 0 — OPENING COLLAPSING AQUEDUCT (Z: +86 -> +16.5, W = 6m, Y = 24.0)
  // ============================================================================
  {
    const zf = zoneBuckets[0].floor;
    const zw = zoneBuckets[0].wall;
    const za = zoneBuckets[0].aside;

    const fixedSegments = [
      [86, 76],
      [68, 54],
      [46, 32],
      [24, 16.5],
    ];
    for (const [zHi, zLo] of fixedSegments) {
      buildSteppedDeck(zf, zw, -3.0, 3.0, 24.0, zLo, zHi, 1.4);
      addWalkSlab(-3.0, 3.0, zLo, zHi, 24.0, 'opening');
      // Low carved stone side curbs (0.55 m tall, decorative, framing the sprint).
      for (const s of [-1, 1]) {
        zw.addBox(s * 2.85, 24.28, (zHi + zLo) * 0.5, 0.34, 0.56, zHi - zLo, [1.02, 0.98, 0.94]);
      }
    }

    // Monumental pointed aqueduct piers descending 24 m down into the monsoon gorge river.
    for (let pz = 84; pz >= 18; pz -= 11) {
      for (const s of [-1, 1]) {
        zw.addBox(s * 2.2, 11.4, pz, 1.65, 22.8, 2.2, [0.92, 0.90, 0.94]);
        zw.addBox(s * 2.2, 22.6, pz, 2.0, 0.55, 2.6, [1.04, 1.0, 0.96]);
      }
      buildRecessedArch(zw, 0, 15.0, pz, 5.8, 8.0, 1.8, 0);
      if (pz === 73 || pz === 51 || pz === 29) {
        placeBanner(-2.95, 27.1, pz, 0.85, 3.1, Math.PI * 0.5, 0);
        placeBanner(2.95, 27.1, pz, 0.85, 3.1, -Math.PI * 0.5, 0);
        placeBrazier(-2.4, 24.0, pz + 2.5);
        placeBrazier(2.4, 24.0, pz + 2.5);
      }
    }

    // 3 Dynamic Crumbling Aqueduct Spans at Z = +72, +50, +28.
    const spanCenters = [72, 50, 28];
    for (let i = 0; i < spanCenters.length; i++) {
      const zc = spanCenters[i];
      const sb = new GeoBuilder();
      sb.addBox(0, -0.65, 0, 6.0, 1.3, 8.0, [0.96, 0.94, 0.94]);
      sb.addBox(0, -0.26, 0, 6.3, 0.24, 8.1, [1.06, 1.02, 0.98]);
      for (const s of [-1, 1]) {
        sb.addBox(s * 2.85, 0.28, 0, 0.34, 0.56, 8.0, [1.0, 0.96, 0.94]);
      }
      const spanMesh = new THREE.Mesh(sb.toGeometry(), wallMat);
      spanMesh.position.set(0, 24.0, zc);
      spanMesh.name = `aqueduct-span-${i}`;
      root.add(spanMesh);
      look.registerShadowCaster(spanMesh);

      const { slabIdx, boxIdx } = addWalkSlab(-3.0, 3.0, zc - 4.0, zc + 4.0, 24.0, 'opening', 'stone', i);
      aqueductSpans.push({
        idx: i,
        zCenter: zc,
        mesh: spanMesh,
        baseY: 24.0,
        collapsed: false,
        falling: false,
        dropY: 0,
        velY: 0,
        tilt: 0,
        slabIdx,
        boxIdx,
      });
    }

    // Title C & Premise C Foreground Prop: warm glowing clay diya + father's cracked bronze bell-shard!
    addDiyaAndShard(brazierBowlBuilder, brazierFlameBuilder, -0.85, 24.0, 79.8, brazierLights);
    // Companion diya & shard on Sanctuary I's Chand Baori South Rim ledge for wide rim framing.
    addDiyaAndShard(brazierBowlBuilder, brazierFlameBuilder, -0.85, 16.0, 1.8, brazierLights);

    // 2 Waist-High Broken Auto-Vault Parapets at Z = +60 (H=1.1m) & Z = +38 (H=1.3m)
    // draped with narrow terracotta parkour affordance cloth strips.
    const parapets = [
      { z: 60, h: 1.1, hint: 'hand' },
      { z: 38, h: 1.3, hint: 'kong' },
    ];
    for (let i = 0; i < parapets.length; i++) {
      const p = parapets[i];
      za.addBox(0, 24.0 + p.h * 0.5, p.z, 5.4, p.h, 0.82, [1.04, 1.0, 0.95]);
      za.addBox(0, 24.0 + p.h - 0.08, p.z, 5.6, 0.16, 0.96, [1.10, 1.05, 0.98]);
      placeBanner(0, 24.0 + p.h - 0.02, p.z + 0.50, 1.35, 0.65, 0, -1);
      addSolidBox(-2.7, 2.7, 24.0, 24.0 + p.h, p.z - 0.42, p.z + 0.42, `aqueduct-parapet-${i}`);
      addVault(0, p.z, 2.7, 0.45, 24.0, p.h, 0, 1, 'parapet', p.hint);
    }

    // Broken jagged chasm lip detail at Z = +16.5.
    zw.addBox(-1.6, 23.85, 16.2, 2.2, 0.5, 0.9, [1.04, 1.0, 0.96], 0.15);
    zw.addBox(1.5, 23.75, 16.3, 2.0, 0.45, 0.8, [1.02, 0.98, 0.94], -0.18);
  }

  // ============================================================================
  // ZONE I — SANCTUARY I: THE FLOODED STEPS (CHAND BAORI) + PASSAGE I->II
  // ============================================================================
  {
    const zf = zoneBuckets[1].floor;
    const zw = zoneBuckets[1].wall;

    // South Arrival Terrace (Z: +4 -> 0, Y = 16.0; Checkpoint (0, 16.0, 0)).
    buildSteppedDeck(zf, zw, -22, 22, 16.0, 0.0, 4.5, 2.0);
    addWalkSlab(-22, 22, 0.0, 4.5, 16.0, 'sanctuary-1');
    buildBalustrade(zw, -22, 4.3, -4.5, 4.3, 16.0, 0.95);
    buildBalustrade(zw, 4.5, 4.3, 22, 4.3, 16.0, 0.95);

    // South Chand Baori Stepped Cascade + smooth 36.9-deg invisible ramp down to combat court (Z: 0 -> -14, Y: 16 -> 4).
    const stepTiers = 28;
    for (let i = 0; i < stepTiers; i++) {
      const t0 = i / stepTiers;
      const t1 = (i + 1) / stepTiers;
      const sy = 16.0 - t1 * 12.0;
      const sz = -t0 * 14.0;
      zw.addBox(0, sy - 0.22, sz - 0.25, 20.0, 0.44, 0.58, [1.0, 0.97, 0.94]);
    }
    // Flanking V-diamond steps on outer South banks + smooth walkable center ramp.
    addWalkRamp(-10.5, 10.5, 0.0, 16.0, -14.0, 4.0, 'sanctuary-1');

    // Iconic East & West 3-tier interlocking Chand Baori zig-zag staircase walls!
    buildChandBaoriBank(zw, zf, {
      originX: -22, originZ: 0, dirX: 0, dirZ: -1, normalX: 1, normalZ: 0,
      width: 44, yBot: 0.4, yTop: 16.0, tiers: 3,
    });
    buildChandBaoriBank(zw, zf, {
      originX: 22, originZ: -44, dirX: 0, dirZ: 1, normalX: -1, normalZ: 0,
      width: 44, yBot: 0.4, yTop: 16.0, tiers: 3,
    });
    // Outer perimeter walls enclosing the square Chand Baori stepwell rim.
    addSolidBox(-23.5, -21.8, 0, 19.0, -56, 4.5, 's1-wall-w');
    addSolidBox(21.8, 23.5, 0, 19.0, -56, 4.5, 's1-wall-e');
    zw.addBox(-22.6, 9.5, -25.5, 1.6, 19.0, 60.5, [0.92, 0.90, 0.94]);
    zw.addBox(22.6, 9.5, -25.5, 1.6, 19.0, 60.5, [0.92, 0.90, 0.94]);

    // Central 24m x 24m Flooded-Court Combat Platform centered (0, 4.0, -26).
    buildSteppedDeck(zf, zw, -12, 12, 4.0, -38, -14, 1.4);
    addWalkSlab(-12, 12, -38, -14, 4.0, 'sanctuary-1');
    // Submerged supporting piers descending into the Y = 0.0 basin.
    for (const px of [-10, 0, 10]) {
      for (const pz of [-16, -26, -36]) {
        zw.addBox(px, 1.5, pz, 2.0, 3.0, 2.0, [0.80, 0.82, 0.88]);
      }
    }

    // Low 0.95 m Balustrades along East & West court edges overhanging flooded Y=0 ring-out pools!
    for (const side of [-1, 1]) {
      const bx = side * 11.85;
      buildBalustrade(zw, bx, -14.5, bx, -24.2, 4.0, 0.95);
      buildBalustrade(zw, bx, -27.8, bx, -37.5, 4.0, 0.95);
      addSolidBox(bx - 0.25, bx + 0.25, 4.0, 4.95, -37.5, -14.5, `s1-balustrade-${side > 0 ? 'e' : 'w'}`);
      addVault(bx, -20.0, 0.3, 4.5, 4.0, 0.95, -side, 0, 'balustrade', 'hand');
      addVault(bx, -32.0, 0.3, 4.5, 4.0, 0.95, -side, 0, 'balustrade', 'legs');
      // Ring-out markers overhanging deep flooded pools (X = +/-16, Z = -20, -26, -32).
      placeRingoutHazard(`s1-ringout-${side > 0 ? 'e' : 'w'}-0`, side * 12.2, 4.0, -20, side, 0, 0.0);
      placeRingoutHazard(`s1-ringout-${side > 0 ? 'e' : 'w'}-1`, side * 12.2, 4.0, -32, side, 0, 0.0);
    }

    // 4 Carved Sandstone Impact Pillars at (+/-8, 4, -18) & (+/-8, 4, -34).
    placePillarHazard(1, 's1-pillar-0', -8, 4.0, -18, 0.82, 5.2);
    placePillarHazard(1, 's1-pillar-1', 8, 4.0, -18, 0.82, 5.2);
    placePillarHazard(1, 's1-pillar-2', -8, 4.0, -34, 0.82, 5.2);
    placePillarHazard(1, 's1-pillar-3', 8, 4.0, -34, 0.82, 5.2);

    // 2 Breakable Carved Teak Jali Screens at (+/-11.5, 4, -26).
    placeJaliHazard(1, 's1-jali-0', -11.5, 4.0, -26, Math.PI * 0.5);
    placeJaliHazard(1, 's1-jali-1', 11.5, 4.0, -26, -Math.PI * 0.5);

    // Warm oil-brazier pools lighting Sanctuary I's interlocking Chand Baori steps & court corners.
    placeBrazier(-10.4, 4.0, -15.6);
    placeBrazier(10.4, 4.0, -15.6);
    placeBrazier(-10.4, 4.0, -36.4);
    placeBrazier(10.4, 4.0, -36.4);
    placeBrazier(-17.4, 5.6, -24.0);
    placeBrazier(17.4, 5.6, -24.0);
    placeBrazier(-19.2, 10.8, -16.0);
    placeBrazier(19.2, 10.8, -16.0);
    placeBrazier(-19.2, 10.8, -34.0);
    placeBrazier(19.2, 10.8, -34.0);

    // North 3-Storey Pillared Pavilion (Mandapa) & Bell I Dais (Z: -38 -> -56, Y: 4.0 -> 4.5).
    addWalkRamp(-12, 12, -38, 4.0, -41, 4.5, 'sanctuary-1');
    zw.addSlopedRamp(-12, 12, -38, 4.0, -41, 4.5, 1.2, [0.98, 0.96, 0.94]);
    buildSteppedDeck(zf, zw, -22, 22, 4.5, -56, -41, 1.5);
    addWalkSlab(-22, 22, -56, -41, 4.5, 'sanctuary-1');

    // 3-storey arched pavilion galleries flanking the central northern portal.
    for (const side of [-1, 1]) {
      for (let storey = 0; storey < 3; storey++) {
        const sy = 4.5 + storey * 4.0;
        buildRecessedArch(zw, side * 14.5, sy, -47, 7.2, 3.8, 2.2, 0);
        // Articulated flanking corner pillars anchoring every pavilion floor slab cleanly.
        buildArticulatedPillar(zw, side * 8.2, sy, -46.8, 0.56, 3.85);
        buildArticulatedPillar(zw, side * 20.8, sy, -46.8, 0.56, 3.85);
        zw.addBox(side * 14.5, sy + 3.9, -50.5, 14.2, 0.5, 9.2, [0.96, 0.94, 0.96]);
        // Recessed shadow backing wall inside the 3-storey mandapa gallery.
        zw.addBox(side * 14.5, sy + 2.0, -54.8, 14.0, 3.8, 0.8, [0.84, 0.84, 0.90]);
      }
      addSolidBox(side > 0 ? 7.2 : -22, side > 0 ? 22 : -7.2, 4.5, 17.5, -56, -45, `s1-pavilion-${side > 0 ? 'e' : 'w'}`);
      placeBanner(side * 7.8, 12.2, -45.2, 1.2, 4.4, 0);
    }
    // Roof slab over North Pavilion (matches coveredZones[0]).
    zw.addBox(0, 16.5, -50, 44, 0.8, 12, [0.94, 0.92, 0.95]);

    // Bell I Arch at exact coordinate (0, 4.5, -46), H = 7.5 m.
    placeBellArch(1, 'bell-1', 0, 'sanctuary-1', 0, 4.5, -46, 7.5, false);

    // Sanctuary I grounded ritual vignette (north terrace outside combat court) + 4 anchored Makara waterspouts.
    addRitualVignette(zw, brazierBowlBuilder, -10.4, 4.5, -43.0, 0.35);
    for (const side of [-1, 1]) {
      for (const mz of [-20.0, -32.0]) {
        zw.addBox(side * 17.6, 8.35, mz, 3.8, 0.45, 0.55, [1.04, 1.0, 0.96]);
      }
    }

    // ---- Passage I -> II: Colonnade Ascent (Z: -55.5 -> -92.5, W = 14m, Y: 4.5 -> 12.0) ----
    // 0.5m generous overlap at BOTH -56 and -92 guarantees zero floating-point floor seams!
    zf.addSlopedRamp(-7.0, 7.0, -55.5, 4.5, -92.5, 12.0, 1.8, [0.96, 0.95, 0.98]);
    addWalkRamp(-7.0, 7.0, -55.5, 4.5, -92.5, 12.0, 'sanctuary-1');

    // Twin Parallel Sandstone Wall-Run Flanks at X = +/-6.5, Z = -64..-78.
    for (const side of [-1, 1]) {
      const wx = side * 6.85;
      zw.addBox(wx, 10.5, -74, 1.1, 12.0, 36.0, [0.96, 0.94, 0.95]);
      // Moulded wall-run frieze course along X = +/-6.5.
      zw.addBox(side * 6.32, 9.5, -71, 0.16, 4.4, 14.5, [1.08, 1.03, 0.97]);
      addSolidBox(wx - 0.6, wx + 0.6, 3.0, 17.0, -92, -56, `p12-wall-${side > 0 ? 'east' : 'west'}`);
      addWallRunSurface(
        `p12-wall-${side > 0 ? 'east' : 'west'}`,
        side * 6.5 - 0.35, side * 6.5 + 0.35, -78, -64, 4.5, 14.5, -side, 0,
      );
      // Flanking colonnade arches, warm guiding braziers & anchored banners leading unmistakably to S2!
      for (const bz of [-60, -70, -80, -88]) {
        const floorY = 4.5 + ((-55.5 - bz) / 37.0) * 7.5;
        buildArticulatedPillar(zw, side * 5.8, floorY, bz, 0.52, 6.2);
        placeBanner(side * 5.2, floorY + 5.6, bz, 0.95, 3.4, side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
        if (bz === -70 || bz === -80) {
          placeBrazier(side * 4.5, floorY, bz);
        }
      }
    }

    // 2 Monumental Passage Arches at Z = -62 & Z = -84 framing a wide unobstructed 5.2m central causeway,
    // with optional vault ledges tucked onto alternating flanking lanes (zero center snag when running straight!).
    const passageVaults = [
      { z: -62, xOff: -3.9, y: 4.5 + (6.5 / 37.0) * 7.5, hint: 'hand' },
      { z: -84, xOff: 3.9, y: 4.5 + (28.5 / 37.0) * 7.5, hint: 'legs' },
    ];
    for (let i = 0; i < passageVaults.length; i++) {
      const pv = passageVaults[i];
      buildRecessedArch(zw, 0, pv.y, pv.z, 12.6, 6.8, 1.4, 0);
      zw.addBox(pv.xOff, pv.y + 0.55, pv.z, 2.4, 1.1, 0.78, [1.06, 1.01, 0.95]);
      placeBanner(pv.xOff, pv.y + 1.06, pv.z + 0.44, 1.15, 0.62, 0, -1);
      addSolidBox(pv.xOff - 1.2, pv.xOff + 1.2, pv.y, pv.y + 1.1, pv.z - 0.4, pv.z + 0.4, `p12-vault-${i}`);
      addVault(pv.xOff, pv.z, 1.2, 0.42, pv.y, 1.1, 0, 1, 'arch-barrier', pv.hint);
      placeBrazier(-4.6, pv.y, pv.z + 1.4);
      placeBrazier(4.6, pv.y, pv.z + 1.4);
    }
  }

  // ============================================================================
  // ZONE II — SANCTUARY II: HALL OF JALI SCREENS (RANI KI VAV, Z: -92 -> -152)
  // ============================================================================
  {
    const zf = zoneBuckets[2].floor;
    const zw = zoneBuckets[2].wall;

    // Main Floor (X: -16.5..+16.5, Z: -92..-142, Y = 12.0; Checkpoint (0, 12.0, -94)).
    buildSteppedDeck(zf, zw, -16.5, 16.5, 12.0, -142, -92, 1.6);
    addWalkSlab(-16.5, 16.5, -142, -92, 12.0, 'sanctuary-2');

    // Outer enclosing hall walls behind the flanking lotus channels (X = +/-20.5).
    for (const side of [-1, 1]) {
      zw.addBox(side * 20.6, 16.0, -122, 1.4, 12.0, 62.0, [0.92, 0.90, 0.94]);
      addSolidBox(side * 20.0 - 0.5, side * 20.0 + 0.5, 10.0, 22.0, -152, -92, `s2-outer-${side > 0 ? 'e' : 'w'}`);
      // Low carved balustrades bordering the flanking lotus channels (Y = 10.6).
      buildBalustrade(zw, side * 16.3, -96, side * 16.3, -140, 12.0, 0.95);
      addSolidBox(side * 16.3 - 0.25, side * 16.3 + 0.25, 12.0, 12.95, -140, -96, `s2-lotus-rail-${side > 0 ? 'e' : 'w'}`);
      placeRingoutHazard(`s2-ringout-${side > 0 ? 'e' : 'w'}`, side * 16.6, 12.0, -120, side, 0, 10.6);
    }

    // Semi-roofed Maru-Gurjara Coffered Ceilings (Y = 20.5) leaving central 20m x 20m Open Skywell!
    // South roofed bay (Z: -98..-112) & North roofed bay (Z: -132..-142).
    zw.addBox(0, 20.6, -105, 41.0, 1.0, 14.2, [0.94, 0.92, 0.95]);
    zw.addBox(0, 20.6, -137, 41.0, 1.0, 10.2, [0.94, 0.92, 0.95]);
    // East & West roofed side aisles bordering the 20m x 20m skywell (Z: -112..-132).
    zw.addBox(-15.5, 20.6, -122, 10.2, 1.0, 20.4, [0.94, 0.92, 0.95]);
    zw.addBox(15.5, 20.6, -122, 10.2, 1.0, 20.4, [0.94, 0.92, 0.95]);
    // Moulded cornice rim around the open 20m x 20m Skywell (X: -10..+10, Z: -112..-132).
    zw.addBox(0, 20.3, -112.1, 21.2, 0.65, 0.75, [1.08, 1.03, 0.97]);
    zw.addBox(0, 20.3, -131.9, 21.2, 0.65, 0.75, [1.08, 1.03, 0.97]);
    zw.addBox(-10.1, 20.3, -122.0, 0.75, 0.65, 20.4, [1.08, 1.03, 0.97]);
    zw.addBox(10.1, 20.3, -122.0, 0.75, 0.65, 20.4, [1.08, 1.03, 0.97]);

    // Upper Gallery Loop (Y = 16.5) for aerial flying kicks!
    const za2 = zoneBuckets[2].aside;
    buildSteppedDeck(zf, zw, -16.2, -12.0, 16.5, -140, -100, 0.8);
    addWalkSlab(-16.2, -12.0, -140, -100, 16.5, 'sanctuary-2');
    buildSteppedDeck(zf, zw, 12.0, 16.2, 16.5, -140, -100, 0.8);
    addWalkSlab(12.0, 16.2, -140, -100, 16.5, 'sanctuary-2');
    buildSteppedDeck(zf, za2, -12.0, 12.0, 16.5, -104, -100, 0.65);
    addWalkSlab(-12.0, 12.0, -104, -100, 16.5, 'sanctuary-2');
    buildSteppedDeck(zf, za2, -12.0, 12.0, 16.5, -140, -136, 0.65);
    addWalkSlab(-12.0, 12.0, -140, -136, 16.5, 'sanctuary-2');

    // 4 Vault Ramps / Wall-Run Piers rising cleanly from Y = 12.0 to Upper Gallery Y = 16.5.
    for (const side of [-1, 1]) {
      const rx0 = side > 0 ? 12.4 : -15.8;
      const rx1 = side > 0 ? 15.8 : -12.4;
      // South ascent ramp (Z: -95 -> -101).
      zf.addSlopedRamp(rx0, rx1, -95, 12.0, -101, 16.5, 0.9, [0.98, 0.96, 0.96]);
      addWalkRamp(rx0, rx1, -95, 12.0, -101, 16.5, 'sanctuary-2');
      // North ascent ramp (Z: -145 -> -139).
      zf.addSlopedRamp(rx0, rx1, -145, 12.0, -139, 16.5, 0.9, [0.98, 0.96, 0.96]);
      addWalkRamp(rx0, rx1, -145, 12.0, -139, 16.5, 'sanctuary-2');
      // Wall-run piers alongside the gallery.
      addWallRunSurface(`s2-gallery-wall-${side > 0 ? 'e' : 'w'}`, side * 16.0 - 0.3, side * 16.0 + 0.3, -134, -106, 12.0, 19.0, -side, 0);
      placeBanner(side * 11.6, 16.2, -112, 1.0, 3.4, side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
      placeBanner(side * 11.6, 16.2, -132, 1.0, 3.4, side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
    }

    // 6 Thick Sandstone Impact Pillars at (+/-9, 12, -106 / -120 / -134) rising to roof (H = 8.4 m).
    const s2Pillars = [
      [-9, -106], [9, -106],
      [-9, -120], [9, -120],
      [-9, -134], [9, -134],
    ];
    for (let i = 0; i < s2Pillars.length; i++) {
      placePillarHazard(2, `s2-pillar-${i}`, s2Pillars[i][0], 12.0, s2Pillars[i][1], 0.88, 8.4);
    }

    // 8 Breakable Carved Teak Jali Screens at EXACT DESIGN_BIBLE coordinates!
    const s2Jalis = [
      [-6, -110, 0], [6, -110, 0],
      [-6, -128, 0], [6, -128, 0],
      [-13, -115, Math.PI * 0.5], [13, -115, -Math.PI * 0.5],
      [-13, -125, Math.PI * 0.5], [13, -125, -Math.PI * 0.5],
    ];
    for (let i = 0; i < s2Jalis.length; i++) {
      placeJaliHazard(2, `s2-jali-${i}`, s2Jalis[i][0], 12.0, s2Jalis[i][1], s2Jalis[i][2]);
    }

    // Bell II Dais & Arch at exact coordinate (0, 13.0, -146).
    addWalkRamp(-12, 12, -142, 12.0, -144, 13.0, 'sanctuary-2');
    zw.addSlopedRamp(-12, 12, -142, 12.0, -144, 13.0, 1.2, [0.98, 0.96, 0.94]);
    buildSteppedDeck(zf, zw, -12, 12, 13.0, -152.5, -144, 1.6);
    addWalkSlab(-12, 12, -152.5, -144, 13.0, 'sanctuary-2');
    placeBellArch(2, 'bell-2', 1, 'sanctuary-2', 0, 13.0, -146, 7.6, false);

    // Sanctuary II grounded ritual vignette + 4 carved Makara waterspouts feeding the lotus channels.
    addRitualVignette(zw, brazierBowlBuilder, -14.5, 12.0, -108.0, Math.PI * 0.5);
    for (const side of [-1, 1]) {
      for (const mz of [-115.0, -125.0]) {
        zw.addBox(side * 19.6, 15.9, mz, 1.35, 0.42, 0.52, [1.04, 1.0, 0.96]);
      }
    }
  }

  // ============================================================================
  // ZONE III — SANCTUARY III: WIND VIADUCT & GORGE OVERLOOK (Z: -152 -> -276)
  // ============================================================================
  {
    const zf = zoneBuckets[3].floor;
    const zw = zoneBuckets[3].wall;
    const za = zoneBuckets[3].aside;

    // Part A: Silent Wind Viaduct (3 broken arched spans + 3 thermals + wall-run cliff slab).
    // Span 1 (Z: -152..-170, Y: 13.0 -> 13.5).
    addWalkRamp(-4.0, 4.0, -152, 13.0, -156, 13.5, 'sanctuary-3');
    zf.addSlopedRamp(-4.0, 4.0, -152, 13.0, -156, 13.5, 1.4, [0.96, 0.96, 0.98]);
    buildSteppedDeck(zf, zw, -4.0, 4.0, 13.5, -170, -156, 1.6);
    addWalkSlab(-4.0, 4.0, -170, -156, 13.5, 'sanctuary-3');
    // Broken parapet for flow auto-vault on Span 1 + cloth affordance strip.
    za.addBox(0, 14.05, -161, 6.2, 1.1, 0.8, [1.04, 1.0, 0.96]);
    placeBanner(0, 14.58, -160.52, 1.35, 0.65, 0, -1);
    addSolidBox(-3.1, 3.1, 13.5, 14.6, -161.4, -160.6, 's3-span1-parapet');
    addVault(0, -161, 3.1, 0.45, 13.5, 1.1, 0, 1, 'parapet', 'kong');

    // Span 2 (Z: -188..-204, Y = 19.0).
    buildSteppedDeck(zf, zw, -4.0, 4.0, 19.0, -204, -188, 1.8);
    addWalkSlab(-4.0, 4.0, -204, -188, 19.0, 'sanctuary-3');

    // Articulated Sandstone Wall-Run Cliff Slab at X = -6.5, Z = -196..-212 (Y = 17.5..27.0).
    // Main carved wall panel flush with X = -6.5 wall-run face + stepped gorge buttresses beneath.
    zw.addBox(-7.25, 22.1, -204, 1.5, 9.6, 16.4, [0.96, 0.94, 0.94]);
    // Deep tapering masonry buttress legs plunging from the cliff slab down into the monsoon gorge!
    for (const bz of [-197.2, -204.0, -210.8]) {
      zw.addBox(-7.7, 9.0, bz, 2.2, 18.0, 2.6, [0.84, 0.85, 0.91]);
      zw.addBox(-7.45, 17.6, bz, 2.4, 0.85, 3.0, [1.02, 0.98, 0.94]);
    }
    // Moulded lower plinth stringcourse & upper recessed frieze band marking the wall-run line!
    zw.addBox(-6.52, 18.3, -204, 0.34, 0.55, 16.8, [1.06, 1.01, 0.96]);
    zw.addBox(-6.44, 21.8, -204, 0.14, 3.8, 15.2, [1.10, 1.04, 0.96]);
    zw.addBox(-6.52, 24.4, -204, 0.34, 0.42, 16.8, [1.06, 1.01, 0.96]);
    // Projecting chamfered chhajja cornice & crenelated stone crown parapet along top (Y = 27.0).
    zw.addBox(-7.15, 26.85, -204, 2.1, 0.44, 17.4, [1.08, 1.03, 0.97]);
    for (let cz = -211.5; cz <= -196.5; cz += 2.5) {
      zw.addBox(-7.15, 27.45, cz, 1.35, 0.82, 1.45, [1.02, 0.98, 0.94]);
    }
    // Twin articulated corner pilasters framing the south & north ends + warm guide braziers & banners!
    buildArticulatedPillar(zw, -7.1, 17.4, -196.0, 0.72, 9.6);
    buildArticulatedPillar(zw, -7.1, 17.4, -212.0, 0.72, 9.6);
    placeBrazier(-6.9, 27.1, -196.0);
    placeBrazier(-6.9, 27.1, -212.0);
    placeBanner(-6.32, 26.4, -199.5, 0.95, 3.8, Math.PI * 0.5, -1);
    placeBanner(-6.32, 26.4, -208.5, 0.95, 3.8, Math.PI * 0.5, -1);
    addSolidBox(-7.8, -6.4, 17.0, 27.5, -212.5, -195.5, 's3-cliff-wall');
    addWallRunSurface('s3-cliff-wall', -6.8, -6.1, -212, -196, 17.5, 27.0, 1, 0);

    // Span 3 (Z: -224..-236, ramps smoothly Y = 26.0 -> 28.0 into Gorge Overlook).
    zf.addSlopedRamp(-5.0, 5.0, -224, 26.0, -236, 28.0, 2.0, [0.96, 0.96, 0.98]);
    addWalkRamp(-5.0, 5.0, -224, 26.0, -236, 28.0, 'sanctuary-3');

    // Deep monumental viaduct piers plunging to Y = 0.0 mist gorge river + grounded stanchion banners!
    const viaductPiers = [
      [-156, 13.0], [-168, 13.5], [-190, 19.0], [-202, 19.0], [-226, 26.2],
    ];
    for (const [pz, py] of viaductPiers) {
      for (const s of [-1, 1]) {
        zw.addBox(s * 2.9, py * 0.5 - 0.6, pz, 1.7, py - 1.2, 2.2, [0.90, 0.89, 0.93]);
      }
      buildRecessedArch(zw, 0, Math.max(2, py - 9.0), pz, 7.2, 7.6, 1.8, 0);
      placeBanner(-3.75, py + 3.2, pz, 0.85, 3.0, Math.PI * 0.5, 0);
      placeBanner(3.75, py + 3.2, pz, 0.85, 3.0, -Math.PI * 0.5, 0);
    }

    // Sanctuary III grounded traveller's ritual shrine outside combat center.
    addRitualVignette(zw, brazierBowlBuilder, 8.8, 28.0, -239.0, -0.55);

    // Part B: Octagonal Gorge Overlook Arena centered (0, 28.0, -252), radius = 16.0 m!
    const arenaCX = 0;
    const arenaCZ = -252;
    const arenaR = 16.0;
    // Top calm wet floor + chamfered octagonal stone cornice & colossal gorge substructure.
    zf.addPrism(arenaCX, 27.62, arenaCZ, arenaR, arenaR, 0.38, 8, [0.96, 0.96, 0.98], Math.PI / 8, true);
    zw.addPrism(arenaCX, 25.4, arenaCZ, arenaR * 0.96, arenaR * 1.02, 2.22, 8, [0.96, 0.94, 0.95], Math.PI / 8, false);
    zw.addPrism(arenaCX, 0.0, arenaCZ, arenaR * 0.72, arenaR * 0.86, 25.4, 8, [0.84, 0.84, 0.90], Math.PI / 8, false);
    walkCircles.push({ cx: arenaCX, cz: arenaCZ, r: arenaR, y: 28.0, annulusIn: 0, annulusOut: 0, sanctuary: 'sanctuary-3' });
    // Connect south & north portals flush to octagon.
    buildSteppedDeck(zf, zw, -5.5, 5.5, 28.0, -238, -232, 1.8);
    addWalkSlab(-5.5, 5.5, -238, -232, 28.0, 'sanctuary-3');

    // Open low 0.95 m balustrades around East, West, NE, NW, SE, SW facets over 28m sheer gorge drop!
    for (let i = 0; i < 8; i++) {
      // Skip exact South entry (facet facing +Z, angle ~PI/2) and North Bell III dais (angle ~-PI/2).
      const a0 = Math.PI / 8 + (i / 8) * TAU;
      const a1 = Math.PI / 8 + ((i + 1) / 8) * TAU;
      const am = (a0 + a1) * 0.5;
      const nx = Math.cos(am);
      const nz = Math.sin(am);
      if (Math.abs(nz) > 0.85) continue;

      const x0 = arenaCX + Math.cos(a0) * (arenaR - 0.35);
      const z0 = arenaCZ + Math.sin(a0) * (arenaR - 0.35);
      const x1 = arenaCX + Math.cos(a1) * (arenaR - 0.35);
      const z1 = arenaCZ + Math.sin(a1) * (arenaR - 0.35);
      buildBalustrade(zw, x0, z0, x1, z1, 28.0, 0.95);
      const mx = (x0 + x1) * 0.5;
      const mz = (z0 + z1) * 0.5;
      addSolidBox(Math.min(x0, x1) - 0.3, Math.max(x0, x1) + 0.3, 28.0, 28.95, Math.min(z0, z1) - 0.3, Math.max(z0, z1) + 0.3, `s3-rail-${i}`);
      placeRingoutHazard(`s3-ringout-${i}`, mx + nx * 0.5, 28.0, mz + nz * 0.5, nx, nz, 0.0);
    }

    // 4 Corner Sandstone Watch-Perches at (+/-12, 32.5, -242) & (+/-12, 32.5, -262).
    const perches = [
      [-12, -242], [12, -242],
      [-12, -262], [12, -262],
    ];
    for (let i = 0; i < perches.length; i++) {
      const [px, pz] = perches[i];
      buildSteppedDeck(zf, zw, px - 1.8, px + 1.8, 32.5, pz - 1.8, pz + 1.8, 0.9);
      addWalkSlab(px - 1.8, px + 1.8, pz - 1.8, pz + 1.8, 32.5, 'sanctuary-3');
      // Sculpted support pier with wall-run face facing arena center.
      zw.addBox(px, 30.0, pz, 2.2, 4.0, 2.2, [0.96, 0.94, 0.95]);
      addSolidBox(px - 1.15, px + 1.15, 28.0, 32.0, pz - 1.15, pz + 1.15, `s3-perch-pier-${i}`);
      addWallRunSurface(`s3-perch-wall-${i}`, px - 1.4, px + 1.4, pz - 1.4, pz + 1.4, 28.0, 33.0, px > 0 ? -1 : 1, 0);
      placeBrazier(px, 32.5, pz);
    }

    // 2 Breakable Jali Windbreaks at (+/-8, 28, -252).
    placeJaliHazard(3, 's3-jali-0', -8, 28.0, -252, Math.PI * 0.5);
    placeJaliHazard(3, 's3-jali-1', 8, 28.0, -252, -Math.PI * 0.5);

    // Bell III Dais & Arch at exact coordinate (0, 29.0, -271), bridging to Sanctuary IV!
    addWalkRamp(-6.0, 6.0, -266, 28.0, -268.5, 29.0, 'sanctuary-3');
    zw.addSlopedRamp(-6.0, 6.0, -266, 28.0, -268.5, 29.0, 1.4, [0.98, 0.96, 0.94]);
    buildSteppedDeck(zf, zw, -8.0, 8.0, 29.0, -276, -268.5, 1.8);
    addWalkSlab(-8.0, 8.0, -276, -268.5, 29.0, 'sanctuary-3');
    placeBellArch(3, 'bell-3', 2, 'sanctuary-3', 0, 29.0, -271, 7.6, false);

    // Gentle descent bridge from Bell III dais (Z: -276..-280, Y: 29.0 -> 28.1) into Mirror Court.
    addWalkRamp(-8.0, 8.0, -276, 29.0, -280, 28.1, 'sanctuary-4');
    zf.addSlopedRamp(-8.0, 8.0, -276, 29.0, -280, 28.1, 1.6, [0.96, 0.96, 0.98]);
  }

  // ============================================================================
  // ZONE IV — SANCTUARY IV: THE MIRROR COURT (Z: -276 -> -346, Water Y = 28.08)
  // ============================================================================
  {
    const zf = zoneBuckets[4].floor;
    const zw = zoneBuckets[4].wall;

    // Arrival dry threshold (Checkpoint (0, 28.1, -280)).
    buildSteppedDeck(zf, zw, -14, 14, 28.1, -283, -279.5, 1.8);
    addWalkSlab(-14, 14, -283, -279.5, 28.1, 'sanctuary-4', 'stone');

    // Expansive Flooded Mirror Court slab (Y = 28.0, covered by 8cm mirror water sheet Y = 28.08!).
    buildSteppedDeck(zf, zw, -19.5, 19.5, 28.0, -342, -282, 2.0);
    addWalkSlab(-19.5, 19.5, -342, -282, 28.0, 'sanctuary-4', 'water');

    // Flanking Deep Stepwell Side-Tanks (Y = 24.0 at X = +/-21..24) + Upper Cloister (Y = 32.5).
    for (const side of [-1, 1]) {
      // Low carved balustrades with 4 wide ring-out openings at Z = -304 & Z = -320!
      const bx = side * 19.35;
      buildBalustrade(zw, bx, -284, bx, -301, 28.0, 0.95);
      buildBalustrade(zw, bx, -307, bx, -317, 28.0, 0.95);
      buildBalustrade(zw, bx, -323, bx, -338, 28.0, 0.95);
      addSolidBox(bx - 0.25, bx + 0.25, 28.0, 28.95, -338, -284, `s4-balustrade-${side > 0 ? 'e' : 'w'}`);

      placeRingoutHazard(`s4-ringout-${side > 0 ? 'e' : 'w'}-0`, side * 19.4, 28.0, -304, side, 0, 24.0);
      placeRingoutHazard(`s4-ringout-${side > 0 ? 'e' : 'w'}-1`, side * 19.4, 28.0, -320, side, 0, 24.0);

      // Grounded monumental gorge substructure plunging cleanly down to Y = 0.0 (zero floating wings!)
      // capped cleanly at Y = 32.5 so the Upper Pillared Cloister arches (Y = 32.5..38.0) stay open to the sky!
      zw.addBox(side * 24.4, 16.25, -312, 3.2, 32.5, 64.0, [0.88, 0.87, 0.92]);
      zw.addBox(side * 23.6, 13.5, -281.5, 4.4, 27.0, 4.2, [0.86, 0.86, 0.92]);
      addSolidBox(side * 24.0 - 0.6, side * 24.0 + 0.6, 24.0, 39.0, -346, -278, `s4-cloister-wall-${side > 0 ? 'e' : 'w'}`);
      buildSteppedDeck(zf, zw, side > 0 ? 22.8 : -25.4, side > 0 ? 25.4 : -22.8, 32.5, -344, -282, 1.0);
      for (let cz = -286; cz >= -338; cz -= 8.5) {
        buildArticulatedPillar(zw, side * 23.2, 32.5, cz, 0.55, 5.2);
        buildRecessedArch(zw, side * 23.2, 32.5, cz - 4.25, 8.2, 5.0, 1.1, Math.PI * 0.5);
        placeBanner(side * 22.4, 37.0, cz, 1.1, 4.0, side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5, -1);
      }
      zw.addBox(side * 24.2, 38.0, -312, 3.6, 0.85, 62.0, [1.04, 1.0, 0.96]);
    }
    // Grounded south retaining terrace supporting Sanctuary IV Mirror Court over the gorge drop.
    zw.addBox(0, 13.5, -281.5, 42.0, 27.0, 3.6, [0.86, 0.86, 0.92]);

    // 8 Colonnade Impact Pillars in r = 14 m ring centered (0, 28.0, -312).
    const ringCX = 0;
    const ringCZ = -312;
    const ringR = 14.0;
    for (let k = 0; k < 8; k++) {
      const ang = (k * 45 + 22.5) * (Math.PI / 180);
      const px = ringCX + Math.sin(ang) * ringR;
      const pz = ringCZ + Math.cos(ang) * ringR;
      placePillarHazard(4, `s4-pillar-${k}`, px, 28.0, pz, 0.86, 6.4);
      if (k % 2 === 0) {
        placeBrazier(px * 0.84, 28.0, ringCZ + Math.cos(ang) * ringR * 0.84);
      }
    }

    // 4 Grounded Breakable Jali Pavilions on carved stone plinths rising cleanly out of Y = 28.08 mirror water!
    const s4Jalis = [
      [-9, -304, Math.PI * 0.25],
      [9, -304, -Math.PI * 0.25],
      [-9, -320, -Math.PI * 0.25],
      [9, -320, Math.PI * 0.25],
    ];
    for (let i = 0; i < s4Jalis.length; i++) {
      const [jx, jz, jrot] = s4Jalis[i];
      zw.addBox(jx, 27.95, jz, 3.6, 0.48, 1.25, [0.96, 0.94, 0.94], jrot);
      zw.addBox(jx, 28.18, jz, 3.3, 0.14, 0.95, [1.06, 1.02, 0.96], jrot);
      placeJaliHazard(4, `s4-jali-${i}`, jx, 28.18, jz, jrot);
    }

    // Sanctuary IV grounded ritual offering basin on dry arrival threshold.
    addRitualVignette(zw, brazierBowlBuilder, 11.2, 28.1, -281.2, -0.4);

    // Bell IV Dry Dais & Arch at exact coordinate (0, 29.2, -340).
    addWalkRamp(-9.0, 9.0, -334, 28.0, -337, 29.2, 'sanctuary-4');
    zw.addSlopedRamp(-9.0, 9.0, -334, 28.0, -337, 29.2, 1.4, [0.98, 0.96, 0.94]);
    buildSteppedDeck(zf, zw, -10.5, 10.5, 29.2, -346.5, -337, 1.8);
    addWalkSlab(-10.5, 10.5, -346.5, -337, 29.2, 'sanctuary-4', 'stone');
    placeBellArch(4, 'bell-4', 3, 'sanctuary-4', 0, 29.2, -340, 7.8, false);
  }

  // ============================================================================
  // ZONE V — SANCTUARY V: GREAT BELL SPIRE ASCENT & SUMMIT BOSS ARENA (-346 -> -446)
  // ============================================================================
  {
    const zf = zoneBuckets[5].floor;
    const zw = zoneBuckets[5].wall;
    const za = zoneBuckets[5].aside;

    // Part A: Monumental Terraced Spire Ascent (Z: -346 -> -405, W = 16m, Y: 29.2 -> 56.0).
    zf.addSlopedRamp(-8.0, 8.0, -346, 29.2, -405, 56.0, 2.4, [0.96, 0.96, 0.98]);
    addWalkRamp(-8.0, 8.0, -346, 29.2, -405, 56.0, 'sanctuary-5');
    // Massive stepped masonry stair-tower core underneath the grand ascent.
    for (let pz = -352; pz >= -402; pz -= 10) {
      const py = 29.2 + ((-346 - pz) / 59) * 26.8;
      zw.addBox(0, py * 0.5 - 1.2, pz, 17.2, py - 2.4, 9.8, [0.88, 0.87, 0.92]);
      buildArticulatedPillar(zw, -7.8, py, pz, 0.65, 4.6);
      buildArticulatedPillar(zw, 7.8, py, pz, 0.65, 4.6);
    }

    // 5 Alternating Vault Ledges at Y = 32, 37, 42, 47, 52 + cloth affordance strips!
    const vaultTiers = [
      { z: -352, y: 31.9, xOff: -2.0, hint: 'hand' },
      { z: -363, y: 36.9, xOff: 2.0, hint: 'kong' },
      { z: -374, y: 41.9, xOff: -2.0, hint: 'legs' },
      { z: -385, y: 46.9, xOff: 2.0, hint: 'hand' },
      { z: -396, y: 51.9, xOff: 0.0, hint: 'kong' },
    ];
    for (let i = 0; i < vaultTiers.length; i++) {
      const vt = vaultTiers[i];
      za.addBox(vt.xOff, vt.y + 0.55, vt.z, 5.4, 1.1, 0.85, [1.06, 1.01, 0.95]);
      placeBanner(vt.xOff, vt.y + 1.06, vt.z + 0.48, 1.25, 0.62, 0, -1);
      addSolidBox(vt.xOff - 2.7, vt.xOff + 2.7, vt.y, vt.y + 1.1, vt.z - 0.44, vt.z + 0.44, `s5-vault-${i}`);
      addVault(vt.xOff, vt.z, 2.7, 0.45, vt.y, 1.1, 0, 1, 'spire-ledge', vt.hint);
    }

    // Sculpted Stepped Terraced Wall-Run Spire Bastions hugging the ascent ramp (zero thin skyscraper fins!).
    for (const side of [-1, 1]) {
      const tiers = [
        { zc: -367, len: 6.4, botY: 36.0, topY: 44.5 },
        { zc: -373, len: 6.4, botY: 38.5, topY: 47.5 },
        { zc: -379, len: 6.4, botY: 41.5, topY: 50.8 },
      ];
      for (let ti = 0; ti < tiers.length; ti++) {
        const tr = tiers[ti];
        const h = tr.topY - tr.botY;
        zw.addBox(side * 8.1, tr.botY + h * 0.5, tr.zc, 2.1, h, tr.len, [0.95, 0.93, 0.94]);
        zw.addBox(side * 8.1, tr.topY + 0.16, tr.zc, 2.45, 0.34, tr.len + 0.3, [1.08, 1.03, 0.97]);
        // Recessed pale wall-run guide frieze flush at X = +/-7.1.
        zw.addBox(side * 7.05, tr.botY + h * 0.5, tr.zc, 0.16, Math.min(4.2, h * 0.65), tr.len - 0.6, [1.08, 1.03, 0.97]);
      }
      addSolidBox(side * 7.8 - 0.6, side * 7.8 + 0.6, 35.0, 52.0, -383, -363, `s5-wall-${side > 0 ? 'east' : 'west'}`);
      addWallRunSurface(`s5-wall-${side > 0 ? 'east' : 'west'}`, side * 7.2 - 0.35, side * 7.2 + 0.35, -382, -364, 36.0, 52.0, -side, 0);
      placeBanner(side * 6.9, 44.2, -367, 1.05, 3.4, side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5, -1);
      placeBanner(side * 6.9, 50.4, -379, 1.05, 3.4, side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5, -1);
    }

    // Part B: Summit Boss Arena (circular r = 19.0 m centered (0, 56.0, -424), Checkpoint (0, 56.0, -406)).
    const sumCX = 0;
    const sumCZ = -424;
    const sumR = 19.0;
    // Flat circular wet-stone summit slab atop monumental stepped lotus drum descending below!
    zf.addPrism(sumCX, 55.62, sumCZ, sumR, sumR, 0.38, 24, [0.96, 0.96, 0.98], 0, true);
    zw.addPrism(sumCX, 53.0, sumCZ, sumR * 0.94, sumR * 1.03, 2.62, 24, [0.98, 0.95, 0.94], 0, false);
    zw.addPrism(sumCX, 28.0, sumCZ, sumR * 0.78, sumR * 0.92, 25.0, 16, [0.88, 0.87, 0.92], 0, false);
    zw.addPrism(sumCX, 0.0, sumCZ, sumR * 0.96, sumR * 0.78, 28.0, 16, [0.80, 0.82, 0.88], 0, false);

    walkCircles.push({
      cx: sumCX,
      cz: sumCZ,
      r: sumR,
      y: 56.0,
      annulusIn: 11.8,
      annulusOut: 17.2,
      sanctuary: 'sanctuary-5',
    });

    // Entry bridge landing cleanly into Summit South portal.
    buildSteppedDeck(zf, zw, -6.5, 6.5, 56.0, -407.5, -403.5, 1.8);
    addWalkSlab(-6.5, 6.5, -407.5, -403.5, 56.0, 'sanctuary-5');

    // Low 0.95 m Carved Stone Rim Balustrade overlooking the entire valley south (+Z).
    const rimSegs = 16;
    for (let i = 0; i < rimSegs; i++) {
      const a0 = (i / rimSegs) * TAU;
      const a1 = ((i + 1) / rimSegs) * TAU;
      const am = (a0 + a1) * 0.5;
      // Leave South entry portal (+Z, sin ~ +1) and North Fifth Bell approach (-Z, sin ~ -1) open!
      const sx = Math.cos(am);
      const sz = Math.sin(am);
      if (Math.abs(sx) < 0.34 && sz > 0.85) continue;
      if (Math.abs(sx) < 0.34 && sz < -0.85) continue;

      const x0 = sumCX + Math.cos(a0) * (sumR - 0.45);
      const z0 = sumCZ + Math.sin(a0) * (sumR - 0.45);
      const x1 = sumCX + Math.cos(a1) * (sumR - 0.45);
      const z1 = sumCZ + Math.sin(a1) * (sumR - 0.45);
      buildBalustrade(zw, x0, z0, x1, z1, 56.0, 0.95);
      addSolidBox(
        Math.min(x0, x1) - 0.3, Math.max(x0, x1) + 0.3,
        56.0, 56.95,
        Math.min(z0, z1) - 0.3, Math.max(z0, z1) + 0.3,
        `s5-rim-${i}`,
      );
    }

    // 8 Destructible Sandstone Monolith Pillars at r = 14.5 m, H = 5.5 m!
    for (let k = 0; k < 8; k++) {
      const ang = (k * 45 + 22.5) * (Math.PI / 180);
      const mx = sumCX + Math.sin(ang) * 14.5;
      const mz = sumCZ + Math.cos(ang) * 14.5;
      placeSummitMonolith(`s5-monolith-${k}`, mx, 56.0, mz);
    }

    // Sanctuary V grounded ceremonial offering plinth flanking the Fifth Great Bell steps.
    addRitualVignette(zw, brazierBowlBuilder, -6.2, 56.5, -440.5, 0.25);

    // 3 Ceremonial Steps & Towering 12 m Fifth Great Bell Arch at EXACT (0, 56.5, -441) (Spire top Y = 74.0 m)!
    addWalkRamp(-6.0, 6.0, -436.5, 56.0, -439.0, 56.5, 'sanctuary-5');
    zw.addBox(0, 56.08, -437.0, 12.0, 0.17, 0.9, [1.04, 1.0, 0.96]);
    zw.addBox(0, 56.25, -437.9, 12.0, 0.17, 0.9, [1.04, 1.0, 0.96]);
    zw.addBox(0, 56.42, -438.8, 12.0, 0.17, 0.9, [1.04, 1.0, 0.96]);
    buildSteppedDeck(zf, zw, -7.5, 7.5, 56.5, -446.5, -439.0, 2.0);
    addWalkSlab(-7.5, 7.5, -446.5, -439.0, 56.5, 'sanctuary-5');
    placeBellArch(5, 'bell-5', 4, 'sanctuary-5', 0, 56.5, -441, 11.8, true);
  }

  // ============================================================================
  // FINALIZE MERGED STATIC MESHES & DYNAMIC INSTANCED HAZARD / DEBRIS POOLS
  // ============================================================================
  const staticMeshes = [];
  for (let z = 0; z < zoneBuckets.length; z++) {
    const entries = [
      ['floor', zoneBuckets[z].floor, floorMat, false],
      ['wall', zoneBuckets[z].wall, wallMat, true],
      ['aside', zoneBuckets[z].aside, asideWallMat, true],
    ];
    for (const [label, builder, mat, castsShadow] of entries) {
      const geo = builder.toGeometry(brazierLights);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `zone-${z}-${label}`;
      root.add(mesh);
      staticMeshes.push(mesh);
      if (castsShadow) {
        look.registerShadowCaster(mesh);
      }
    }
  }

  // Distant Monsoon Mountain & Ancient Stepwell Valley Horizon Ring (1 draw call, ~1,800 tris).
  const horizonGeo = buildHorizonRingGeometry();
  const horizonMesh = horizonGeo ? new THREE.Mesh(horizonGeo, horizonMat) : null;
  if (horizonMesh) {
    horizonMesh.name = 'ambar-horizon-ring';
    horizonMesh.frustumCulled = false;
    root.add(horizonMesh);
  }

  // Living Stepwell Details (POLISH_PLAYBOOK.md §1: 3 draw calls total, ~1,100 tris!).
  // 1. Player-reactive hanging brass wind-chimes anchored strictly beneath real overhead stone
  //    arches & gallery bridge undersides (ZERO floating chimes in open sky!).
  const chimeSpecs = [
    { x: 0, y: 16.08, z: -45.2, bell: 0, lastAt: -99 },    // Sanctuary I North Pavilion stone roof lip
    { x: 0, y: 11.92, z: -62.0, bell: 0, lastAt: -99 },    // Passage I->II Vault Arch #1 keystone
    { x: 0, y: 16.50, z: -84.0, bell: 0, lastAt: -99 },    // Passage I->II Vault Arch #2 keystone
    { x: 0, y: 15.85, z: -102.0, bell: 1, lastAt: -99 },   // Sanctuary II South Gallery bridge underside
    { x: 0, y: 15.85, z: -138.0, bell: 1, lastAt: -99 },   // Sanctuary II North Gallery bridge underside
    { x: -23.2, y: 36.85, z: -304.25, bell: 3, lastAt: -99 }, // Sanctuary IV West Cloister arch keystone
    { x: 23.2, y: 36.85, z: -304.25, bell: 3, lastAt: -99 },  // Sanctuary IV East Cloister arch keystone
  ];
  const chimes = buildHangingChimes(look, chimeSpecs);
  root.add(chimes.mesh);

  // 2. Sanctuary IV Mirror Court floating marigolds (64) & jade lotus pads (18) in 1 InstancedMesh.
  const blossoms = buildMirrorBlossoms(look);
  root.add(blossoms.mesh);

  // 3. Makara rainwater runoff spouts pouring into Sanctuary I basin & Sanctuary II lotus channels.
  const runoffSpecs = [
    { x: -15.7, yTop: 8.3, yBot: 0.0, z: -20.0, dirX: 1, width: 0.42 },
    { x: -15.7, yTop: 8.3, yBot: 0.0, z: -32.0, dirX: 1, width: 0.42 },
    { x: 15.7, yTop: 8.3, yBot: 0.0, z: -20.0, dirX: -1, width: 0.42 },
    { x: 15.7, yTop: 8.3, yBot: 0.0, z: -32.0, dirX: -1, width: 0.42 },
    { x: -19.0, yTop: 15.85, yBot: 10.6, z: -115.0, dirX: 1, width: 0.36 },
    { x: -19.0, yTop: 15.85, yBot: 10.6, z: -125.0, dirX: 1, width: 0.36 },
    { x: 19.0, yTop: 15.85, yBot: 10.6, z: -115.0, dirX: -1, width: 0.36 },
    { x: 19.0, yTop: 15.85, yBot: 10.6, z: -125.0, dirX: -1, width: 0.36 },
  ];
  const runoff = buildRunoffSpouts(look, runoffSpecs);
  root.add(runoff.mesh);

  // 4. Premise C Living Caravan Travellers, Warm Clay Lanterns & Unfurling Shelter Tarps (3 draws total).
  const shelters = buildLivingShelters(look);
  root.add(shelters.travellersMesh, shelters.lanternsMesh, shelters.tarpsMesh);
  const shelterTargets = [0, 0, 0, 0];
  const shelterLevels = [0, 0, 0, 0];

  // 5. Area 5 — 4 Physical Hammered-Bronze Bell Passage Gates (Z = -55, -151, -275, -345)
  // with full-span anti-bypass solid colliders (y: -50..+120) so locked passages cannot be skipped!
  const gateSpecs = [
    { bellIdx: 0, z: -55.0, baseY: 4.5, width: 14.0, height: 7.4, spanX: 26.0 },
    { bellIdx: 1, z: -151.0, baseY: 13.0, width: 12.0, height: 7.4, spanX: 26.0 },
    { bellIdx: 2, z: -275.0, baseY: 28.0, width: 12.0, height: 7.4, spanX: 28.0 },
    { bellIdx: 3, z: -345.0, baseY: 29.2, width: 16.0, height: 7.6, spanX: 28.0 },
  ];
  const bellGates = gateSpecs.map((gs) => {
    const mesh = buildBellGateMesh(brazierMat, gs.width, gs.height);
    mesh.name = `ambar-bell-gate-${gs.bellIdx}`;
    mesh.position.set(0, gs.baseY, gs.z);
    root.add(mesh);
    const boxIdx = addSolidBox(
      -gs.spanX, gs.spanX,
      -50.0, 120.0,
      gs.z - 0.8, gs.z + 0.8,
      `bell-gate-${gs.bellIdx}`,
    );
    return {
      ...gs,
      mesh,
      boxIdx,
      open: false,
      openT: 0,
    };
  });

  const bannerGeo = bannerBuilder.toGeometry();
  const bannerMesh = bannerGeo ? new THREE.Mesh(bannerGeo, bannerMat) : null;
  if (bannerMesh) {
    bannerMesh.name = 'ambar-banners';
    root.add(bannerMesh);
  }

  const brazierBowlGeo = brazierBowlBuilder.toGeometry();
  const brazierBowlMesh = brazierBowlGeo ? new THREE.Mesh(brazierBowlGeo, brazierMat) : null;
  if (brazierBowlMesh) {
    brazierBowlMesh.name = 'ambar-braziers';
    root.add(brazierBowlMesh);
  }

  const brazierFlameGeo = brazierFlameBuilder.toGeometry();
  const brazierFlameMesh = brazierFlameGeo ? new THREE.Mesh(brazierFlameGeo, emberMat) : null;
  if (brazierFlameMesh) {
    brazierFlameMesh.name = 'ambar-brazier-flames';
    brazierFlameMesh.renderOrder = 9;
    root.add(brazierFlameMesh);
  }

  // Instanced Breakable Teak Jali Screens (1 draw call for all 16 screens!).
  const jaliGeo = buildJaliScreenGeometry();
  const jaliMesh = new THREE.InstancedMesh(jaliGeo, jaliMat, Math.max(1, jaliPlacements.length));
  jaliMesh.name = 'ambar-jali-screens';
  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _eul = new THREE.Euler();
  const _col = new THREE.Color();

  function syncJaliInstance(idx, visible) {
    const jp = jaliPlacements[idx];
    if (!jp) return;
    _p.set(jp.x, jp.y, jp.z);
    _eul.set(0, jp.rotY, 0);
    _q.setFromEuler(_eul);
    _s.set(visible ? 1 : 0, visible ? 1 : 0, visible ? 1 : 0);
    _m.compose(_p, _q, _s);
    jaliMesh.setMatrixAt(idx, _m);
    jaliMesh.instanceMatrix.needsUpdate = true;
  }
  for (let i = 0; i < jaliPlacements.length; i++) {
    syncJaliInstance(i, true);
  }
  root.add(jaliMesh);
  look.registerShadowCaster(jaliMesh);

  // Instanced Summit Destructible Monoliths (1 draw call for all 8 monoliths!).
  const monolithGeo = buildMonolithGeometry();
  const monolithMesh = new THREE.InstancedMesh(
    monolithGeo,
    asideWallMat,
    Math.max(1, monolithPlacements.length),
  );
  monolithMesh.name = 'ambar-summit-monoliths';

  function syncMonolithInstance(idx, state) {
    // state: 0 = intact, 1 = cracked (slightly leaning/darkened), 2 = shattered
    const mp = monolithPlacements[idx];
    if (!mp) return;
    _p.set(mp.x, mp.y, mp.z);
    _eul.set(state === 1 ? 0.04 : 0, 0, state === 1 ? -0.03 : 0);
    _q.setFromEuler(_eul);
    const sc = state >= 2 ? 0 : 1;
    _s.set(sc, sc, sc);
    _m.compose(_p, _q, _s);
    monolithMesh.setMatrixAt(idx, _m);
    monolithMesh.instanceMatrix.needsUpdate = true;
    _col.setRGB(state === 1 ? 0.72 : 1.0, state === 1 ? 0.64 : 1.0, state === 1 ? 0.58 : 1.0);
    monolithMesh.setColorAt(idx, _col);
    if (monolithMesh.instanceColor) monolithMesh.instanceColor.needsUpdate = true;
  }
  for (let i = 0; i < monolithPlacements.length; i++) {
    syncMonolithInstance(i, 0);
  }
  root.add(monolithMesh);
  look.registerShadowCaster(monolithMesh);

  // ---- Pooled Spinning Wood Splinters & Angular Sandstone Masonry Chunks (2 draw calls total) ----
  const woodChipGeo = new THREE.BoxGeometry(0.14, 0.62, 0.06);
  const wColAttr = new Float32Array(woodChipGeo.attributes.position.count * 3).fill(1.0);
  woodChipGeo.setAttribute('color', new THREE.BufferAttribute(wColAttr, 3));
  const woodDebrisMesh = new THREE.InstancedMesh(woodChipGeo, jaliMat, DEBRIS_WOOD_POOL);
  woodDebrisMesh.name = 'ambar-jali-splinters';
  woodDebrisMesh.frustumCulled = false;
  woodDebrisMesh.visible = false;
  root.add(woodDebrisMesh);

  const stoneChipGeo = new THREE.BoxGeometry(0.20, 0.12, 0.16);
  const sVerts = stoneChipGeo.attributes.position.count;
  const sColAttr = new Float32Array(sVerts * 3).fill(0.95);
  stoneChipGeo.setAttribute('color', new THREE.BufferAttribute(sColAttr, 3));
  stoneChipGeo.setAttribute('aWarm', new THREE.BufferAttribute(new Float32Array(sVerts), 1));
  const stoneDebrisMesh = new THREE.InstancedMesh(stoneChipGeo, wallMat, DEBRIS_STONE_POOL);
  stoneDebrisMesh.name = 'ambar-stone-debris';
  stoneDebrisMesh.frustumCulled = false;
  stoneDebrisMesh.visible = false;
  root.add(stoneDebrisMesh);

  function makeDebrisPool(count) {
    return Array.from({ length: count }, () => ({
      active: false,
      x: 0, y: -999, z: 0,
      vx: 0, vy: 0, vz: 0,
      rx: 0, ry: 0, rz: 0,
      vrx: 0, vry: 0, vrz: 0,
      scale: 1,
      age: 0,
      life: 1.8,
      floorY: 0,
    }));
  }
  const woodPool = makeDebrisPool(DEBRIS_WOOD_POOL);
  const stonePool = makeDebrisPool(DEBRIS_STONE_POOL);
  let woodCursor = 0;
  let stoneCursor = 0;
  let debrisRng = 9001;
  function nextRand() {
    debrisRng = (Math.imul(debrisRng, 1664525) + 1013904223) >>> 0;
    return debrisRng / 4294967296;
  }

  function spawnDebrisBurst(pool, mesh, isWood, cx, cy, cz, dirX, dirY, dirZ, count, floorY, downwardOnly = false) {
    const len = Math.hypot(dirX, dirY, dirZ) || 1;
    const dx = dirX / len;
    const dy = dirY / len;
    const dz = dirZ / len;
    for (let i = 0; i < count; i++) {
      const idx = isWood ? (woodCursor = (woodCursor + 1) % DEBRIS_WOOD_POOL)
                         : (stoneCursor = (stoneCursor + 1) % DEBRIS_STONE_POOL);
      const d = pool[idx];
      const spread = isWood ? 6.5 : 3.8;
      d.active = true;
      d.x = cx + (nextRand() - 0.5) * (downwardOnly ? 4.2 : 1.4);
      d.y = downwardOnly ? (cy - nextRand() * 0.9) : (cy + (nextRand() - 0.4) * 1.4);
      d.z = cz + (nextRand() - 0.5) * (downwardOnly ? 4.8 : 1.4);
      const spd = (isWood ? 8.5 : 5.2) + nextRand() * (downwardOnly ? 2.5 : 6.0);
      d.vx = downwardOnly ? (nextRand() - 0.5) * 2.8 : (dx * spd + (nextRand() - 0.5) * spread);
      d.vy = downwardOnly ? (-2.2 - nextRand() * 3.0) : Math.max(1.8, dy * spd * 0.45 + 2.8 + nextRand() * 3.6);
      d.vz = downwardOnly ? (nextRand() - 0.5) * 2.8 : (dz * spd + (nextRand() - 0.5) * spread);
      d.rx = nextRand() * TAU;
      d.ry = nextRand() * TAU;
      d.rz = nextRand() * TAU;
      d.vrx = (nextRand() - 0.5) * 12;
      d.vry = (nextRand() - 0.5) * 12;
      d.vrz = (nextRand() - 0.5) * 12;
      d.scale = isWood ? (0.7 + nextRand() * 0.75) : (0.55 + nextRand() * 0.65);
      d.age = 0;
      d.life = downwardOnly ? 1.45 : (isWood ? 2.2 : 2.1);
      d.floorY = floorY;
    }
    mesh.visible = true;
  }

  function tickDebrisPool(pool, mesh, dt) {
    if (!mesh.visible) return;
    let anyActive = false;
    for (let i = 0; i < pool.length; i++) {
      const d = pool[i];
      if (!d.active) {
        _p.set(0, -999, 0);
        _s.set(0, 0, 0);
        _m.compose(_p, _q, _s);
        mesh.setMatrixAt(i, _m);
        continue;
      }
      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        _p.set(0, -999, 0);
        _s.set(0, 0, 0);
        _m.compose(_p, _q, _s);
        mesh.setMatrixAt(i, _m);
        continue;
      }
      anyActive = true;
      d.vy -= 26.0 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y < d.floorY + 0.14) {
        d.y = d.floorY + 0.14;
        d.vy = Math.abs(d.vy) * 0.34;
        d.vx *= 0.72;
        d.vz *= 0.72;
      }
      d.rx += d.vrx * dt;
      d.ry += d.vry * dt;
      d.rz += d.vrz * dt;
      const fade = d.age > d.life - 0.45 ? Math.max(0, (d.life - d.age) / 0.45) : 1.0;
      _p.set(d.x, d.y, d.z);
      _eul.set(d.rx, d.ry, d.rz);
      _q.setFromEuler(_eul);
      const sc = d.scale * fade;
      _s.set(sc, sc, sc);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = anyActive;
  }

  // ============================================================================
  // ZERO-ALLOCATION SPATIAL QUERY API (ARCHITECTURE.md Section 3)
  // ============================================================================
  const _groundOut = { y: -999, normal: new THREE.Vector3(0, 1, 0), surface: 'void', sanctuary: 'opening' };
  const _collideOut = { hit: false, normal: new THREE.Vector3(0, 0, 0), wallId: null };
  const _vaultOut = {
    edgeY: 0,
    overZ: 0,
    normal: new THREE.Vector3(0, 0, 1),
    width: 0,
    styleHint: 'hand',
    kind: 'parapet',
    center: new THREE.Vector3(),
  };
  const _wallRunOut = {
    normal: new THREE.Vector3(1, 0, 0),
    wallId: '',
    height: 0,
    along: new THREE.Vector3(0, 0, -1),
  };

  let linkedWater = null;

  function sanctuaryAtZ(z) {
    if (z > 6) return 'opening';
    if (z > -92) return 'sanctuary-1';
    if (z > -152) return 'sanctuary-2';
    if (z > -276) return 'sanctuary-3';
    if (z > -346) return 'sanctuary-4';
    return 'sanctuary-5';
  }

  // Elevation-gated sanctuary query: falling or gliding underneath a higher sanctuary's floor
  // NEVER reports that higher sanctuary (Area 5 anti-skip guarantee).
  function sanctuaryAt(pos) {
    if (typeof pos === 'number') return sanctuaryAtZ(pos);
    if (!pos) return 'opening';
    const z = pos.z;
    const y = Number.isFinite(pos.y) ? pos.y : 999;
    if (z > 6) return 'opening';
    if (z > -92) return 'sanctuary-1';
    if (z > -152) return y >= 9.0 ? 'sanctuary-2' : 'sanctuary-1';
    if (z > -276) {
      if (y >= 10.0) return 'sanctuary-3';
      return 'sanctuary-1';
    }
    if (z > -346) {
      if (y >= 22.0) return 'sanctuary-4';
      return y >= 10.0 ? 'sanctuary-3' : 'sanctuary-1';
    }
    if (z <= -404) {
      if (y >= 52.0 && Math.hypot(pos.x || 0, z + 424) <= 23.0) return 'sanctuary-5';
      return y >= 22.0 ? 'sanctuary-4' : 'sanctuary-1';
    }
    if (y >= 26.0) return 'sanctuary-5';
    return y >= 22.0 ? 'sanctuary-4' : 'sanctuary-1';
  }

  function isOnSummit(pos) {
    if (!pos) return false;
    return pos.z <= -404 && pos.y >= 54.0 && Math.hypot(pos.x, pos.z + 424) <= 22.0;
  }

  function getWaterY(x, z) {
    if (z < -398) return 56.05;
    if (z < -276 && z > -344) {
      return Math.abs(x) > 19.5 ? 24.0 : 28.08;
    }
    if (z < -92 && z > -152) return 10.6;
    if (z < -56 && z > -92) return 4.0;
    return 0.0;
  }

  function getVoidY(pos) {
    const z = typeof pos === 'number' ? pos : (pos ? pos.z : 0);
    // Use Z-band (not downgraded sanctuaryAt) so gliding underneath higher sanctuaries
    // IMMEDIATELY trips void recovery back to the last safe spot!
    if (z <= -404) return 48.0;
    const s = sanctuaryAtZ(z);
    if (s === 'opening') return 6.0;
    if (s === 'sanctuary-1') return 0.2;
    if (s === 'sanctuary-2') return 10.0;
    if (s === 'sanctuary-3') return 4.0;
    if (s === 'sanctuary-4') return 23.8;
    return 24.0;
  }

  function raycast(from, dir, far = 50) {
    const ox = from.x;
    const oy = from.y;
    const oz = from.z;
    const dLen = Math.hypot(dir.x, dir.y, dir.z);
    if (dLen < 1e-6) return far;
    const invLen = 1 / dLen;
    const dx = dir.x * invLen;
    const dy = dir.y * invLen;
    const dz = dir.z * invLen;
    const invX = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
    const invY = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
    const invZ = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

    let best = far;

    // 1. Slab intersection against all active solid boxes.
    for (let i = 0; i < solidBoxes.length; i++) {
      const b = solidBoxes[i];
      if (!b.active) continue;
      let t1 = (b.x0 - ox) * invX;
      let t2 = (b.x1 - ox) * invX;
      let tmin = t1 < t2 ? t1 : t2;
      let tmax = t1 > t2 ? t1 : t2;

      t1 = (b.y0 - oy) * invY;
      t2 = (b.y1 - oy) * invY;
      if (t1 < t2) {
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
      } else {
        if (t2 > tmin) tmin = t2;
        if (t1 < tmax) tmax = t1;
      }

      t1 = (b.z0 - oz) * invZ;
      t2 = (b.z1 - oz) * invZ;
      if (t1 < t2) {
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
      } else {
        if (t2 > tmin) tmin = t2;
        if (t1 < tmax) tmax = t1;
      }

      if (tmax >= 0 && tmin <= tmax && tmin < best) {
        const hitT = tmin >= 0 ? tmin : tmax;
        if (hitT >= 0.02 && hitT < best) {
          best = hitT;
        }
      }
    }

    // 2. Ray vs vertical cylinders (impact pillars & Summit monoliths).
    const a2d = dx * dx + dz * dz;
    if (a2d > 1e-7) {
      for (let i = 0; i < solidCyls.length; i++) {
        const c = solidCyls[i];
        if (!c.active) continue;
        const rx = ox - c.x;
        const rz = oz - c.z;
        const b2d = 2 * (rx * dx + rz * dz);
        const c2d = rx * rx + rz * rz - c.r * c.r;
        const disc = b2d * b2d - 4 * a2d * c2d;
        if (disc < 0) continue;
        const sq = Math.sqrt(disc);
        const t = (-b2d - sq) / (2 * a2d);
        if (t >= 0.02 && t < best) {
          const hy = oy + dy * t;
          if (hy >= c.y0 && hy <= c.y1) {
            best = t;
          }
        }
      }
    }

    // 3. Downward ray against circular/octagonal arena decks (Gorge Overlook & Summit).
    if (dy < -1e-5) {
      for (let i = 0; i < walkCircles.length; i++) {
        const wc = walkCircles[i];
        const t = (wc.y - oy) / dy;
        if (t >= 0.02 && t < best) {
          const hx = ox + dx * t - wc.cx;
          const hz = oz + dz * t - wc.cz;
          if (hx * hx + hz * hz <= wc.r * wc.r) {
            best = t;
          }
        }
      }
    }

    return best;
  }

  function sampleGround(x, y, z, out = _groundOut) {
    const maxStepY = y + 1.25;
    let bestY = -999;
    let bestNx = 0;
    let bestNy = 1;
    let bestNz = 0;
    let bestSurface = 'void';
    let bestSanctuary = sanctuaryAtZ(z);

    // 1. Flat rectangular walkable slabs.
    for (let i = 0; i < walkSlabs.length; i++) {
      const s = walkSlabs[i];
      if (s.dynamicSpanIdx >= 0) {
        const sp = aqueductSpans[s.dynamicSpanIdx];
        if (sp && sp.dropY > 1.2) continue;
      }
      if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue;
      if (s.y <= maxStepY && s.y > bestY) {
        bestY = s.y;
        bestNx = 0;
        bestNy = 1;
        bestNz = 0;
        bestSurface = s.surface;
        bestSanctuary = s.sanctuary;
      }
    }

    // 2. Circular / octagonal sky arenas (Sanctuary III Overlook & Sanctuary V Summit).
    for (let i = 0; i < walkCircles.length; i++) {
      const c = walkCircles[i];
      const dx = x - c.cx;
      const dz = z - c.cz;
      const dSq = dx * dx + dz * dz;
      if (dSq > c.r * c.r) continue;
      if (c.y <= maxStepY && c.y > bestY) {
        bestY = c.y;
        bestNx = 0;
        bestNy = 1;
        bestNz = 0;
        const inAnnulus =
          c.annulusOut > 0 && dSq >= c.annulusIn * c.annulusIn && dSq <= c.annulusOut * c.annulusOut;
        bestSurface = inAnnulus ? 'water' : 'stone';
        bestSanctuary = c.sanctuary;
      }
    }

    // 3. Smooth sloped stair ramps (Chand Baori, Passage I->II, S2 Galleries, S3 Span 3, S5 Spire).
    for (let i = 0; i < walkRamps.length; i++) {
      const r = walkRamps[i];
      if (x < r.x0 || x > r.x1 || z < r.zMin || z > r.zMax) continue;
      const span = r.zEnd - r.zStart;
      const t = Math.abs(span) > 1e-5 ? Math.min(1, Math.max(0, (z - r.zStart) / span)) : 0;
      const ry = r.yStart + (r.yEnd - r.yStart) * t;
      if (ry <= maxStepY && ry > bestY) {
        bestY = ry;
        bestNx = r.nx;
        bestNy = r.ny;
        bestNz = r.nz;
        bestSurface = 'stone';
        bestSanctuary = r.sanctuary;
      }
    }

    out.y = bestY;
    out.normal.set(bestNx, bestNy, bestNz);
    out.surface = bestSurface;
    out.sanctuary = bestSanctuary;
    return out;
  }

  function collideHorizontal(pos, radius = 0.34, height = 1.8, out = _collideOut) {
    out.hit = false;
    out.normal.set(0, 0, 0);
    out.wallId = null;

    const footY = pos.y + 0.14;
    const headY = pos.y + height - 0.12;

    // 1. Push out of vertical solid AABBs (walls, balustrades, intact jali screens, parapets).
    for (let i = 0; i < solidBoxes.length; i++) {
      const b = solidBoxes[i];
      if (!b.active) continue;
      if (headY <= b.y0 || footY >= b.y1) continue;

      const cx = Math.min(b.x1, Math.max(b.x0, pos.x));
      const cz = Math.min(b.z1, Math.max(b.z0, pos.z));
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const dSq = dx * dx + dz * dz;

      if (dSq >= radius * radius) continue;

      if (dSq > 1e-9) {
        const d = Math.sqrt(dSq);
        const nx = dx / d;
        const nz = dz / d;
        const push = radius - d;
        pos.x += nx * push;
        pos.z += nz * push;
        out.hit = true;
        out.normal.set(nx, 0, nz);
        out.wallId = b.wallId;
      } else {
        // Inside AABB: push along shallowest XZ face.
        const toMinX = Math.abs(pos.x - b.x0);
        const toMaxX = Math.abs(b.x1 - pos.x);
        const toMinZ = Math.abs(pos.z - b.z0);
        const toMaxZ = Math.abs(b.z1 - pos.z);
        const minD = Math.min(toMinX, toMaxX, toMinZ, toMaxZ);
        if (minD === toMinX) {
          pos.x = b.x0 - radius;
          out.normal.set(-1, 0, 0);
        } else if (minD === toMaxX) {
          pos.x = b.x1 + radius;
          out.normal.set(1, 0, 0);
        } else if (minD === toMinZ) {
          pos.z = b.z0 - radius;
          out.normal.set(0, 0, -1);
        } else {
          pos.z = b.z1 + radius;
          out.normal.set(0, 0, 1);
        }
        out.hit = true;
        out.wallId = b.wallId;
      }
    }

    // 2. Push out of active cylindrical pillars & Summit monoliths.
    for (let i = 0; i < solidCyls.length; i++) {
      const c = solidCyls[i];
      if (!c.active) continue;
      if (headY <= c.y0 || footY >= c.y1) continue;

      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const minR = c.r + radius;
      const dSq = dx * dx + dz * dz;
      if (dSq >= minR * minR) continue;
      const d = Math.sqrt(dSq) || 1e-5;
      const nx = dx / d;
      const nz = dz / d;
      pos.x = c.x + nx * minR;
      pos.z = c.z + nz * minR;
      out.hit = true;
      out.normal.set(nx, 0, nz);
      out.wallId = c.wallId;
    }

    return out;
  }

  function findVault(pos, forward, out = _vaultOut) {
    const fLen = Math.hypot(forward.x, forward.z);
    if (fLen < 1e-4) return null;
    const fx = forward.x / fLen;
    const fz = forward.z / fLen;

    let bestScore = Infinity;
    let chosen = null;

    for (let i = 0; i < vaultables.length; i++) {
      const v = vaultables[i];
      const hDiff = v.edgeY - pos.y;
      if (hDiff < 0.50 || hDiff > 2.35) continue;

      const dx = v.cx - pos.x;
      const dz = v.cz - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 3.6 + Math.max(v.halfW, v.halfD)) continue;

      // Check obstacle faces player along forward travel vector.
      const facing = -(fx * v.nx + fz * v.nz);
      // Vault obstacles with nx=0, nz=1 can be vaulted from either +Z or -Z!
      const align = Math.abs(facing);
      if (align < 0.35) continue;

      // Project offset onto obstacle normal & tangent to verify lateral bounds.
      const alongN = dx * v.nx + dz * v.nz;
      const tx = -v.nz;
      const tz = v.nx;
      const alongT = dx * tx + dz * tz;

      const perpDist = Math.abs(alongN);
      const latLimit = Math.abs(v.nx) > 0.5 ? v.halfD + 0.45 : v.halfW + 0.45;
      const thickHalf = Math.abs(v.nx) > 0.5 ? v.halfW : v.halfD;

      if (Math.abs(alongT) > latLimit) continue;
      const gapToFront = perpDist - thickHalf;
      if (gapToFront < -0.35 || gapToFront > 2.45) continue;

      // Ensure player is moving toward the obstacle (dot(delta, forward) > 0).
      const forwardProj = dx * fx + dz * fz;
      if (forwardProj < 0.05) continue;

      if (gapToFront < bestScore) {
        bestScore = gapToFront;
        chosen = v;
      }
    }

    if (!chosen) return null;

    const sign = (fx * chosen.nx + fz * chosen.nz) > 0 ? -1 : 1;
    out.edgeY = chosen.edgeY;
    out.overZ = chosen.cz + (fz >= 0 ? 1 : -1) * (chosen.halfD + 0.95);
    out.normal.set(chosen.nx * sign, 0, chosen.nz * sign);
    out.width = Math.max(chosen.halfW, chosen.halfD) * 2;
    out.styleHint = chosen.styleHint;
    out.kind = chosen.kind;
    out.center.set(chosen.cx, chosen.edgeY, chosen.cz);
    return out;
  }

  function findWallRun(pos, forward, vel = null, out = _wallRunOut) {
    const fLen = Math.hypot(forward.x, forward.z);
    if (fLen < 1e-4) return null;
    const fx = forward.x / fLen;
    const fz = forward.z / fLen;

    for (let i = 0; i < wallRuns.length; i++) {
      const w = wallRuns[i];
      if (pos.y < w.y0 - 0.6 || pos.y > w.y1 - 0.4) continue;

      const cx = Math.min(w.x1, Math.max(w.x0, pos.x));
      const cz = Math.min(w.z1, Math.max(w.z0, pos.z));
      const dist = Math.hypot(pos.x - cx, pos.z - cz);
      if (dist > 1.25) continue;

      // Wall tangent runs perpendicular to wall normal in XZ.
      let tx = -w.nz;
      let tz = w.nx;
      const dotT = fx * tx + fz * tz;
      if (dotT < 0) {
        tx = -tx;
        tz = -tz;
      }
      const absCosAngle = Math.abs(dotT);
      // Approach angle 15-75 degrees relative to wall tangent (or parallel along wall).
      const approachDot = -(fx * w.nx + fz * w.nz);
      if (absCosAngle < 0.35 || approachDot < -0.25) continue;

      out.normal.set(w.nx, 0, w.nz);
      out.wallId = w.wallId;
      out.height = w.y1;
      out.along.set(tx, 0, tz);
      return out;
    }
    return null;
  }

  function findHazard(pos, dir = null, maxDist = 11.0) {
    let hasDir = false;
    let dxDir = 0;
    let dzDir = 0;
    if (dir) {
      const l = Math.hypot(dir.x, dir.z);
      if (l > 1e-4) {
        hasDir = true;
        dxDir = dir.x / l;
        dzDir = dir.z / l;
      }
    }

    const minCos = Math.cos(42 * (Math.PI / 180)); // +/-42 deg cone (slightly wider than 40 deg)
    let bestScore = Infinity;
    let bestHazard = null;

    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      if (h.broken) continue;

      const dx = h.pos.x - pos.x;
      const dz = h.pos.z - pos.z;
      const dy = Math.abs(h.pos.y - (pos.y + 1.0));
      if (dy > 4.2) continue;

      const dist = Math.hypot(dx, dz);
      if (dist > maxDist || dist < 0.25) continue;

      if (hasDir) {
        const align = (dx * dxDir + dz * dzDir) / dist;
        if (align < minCos) continue;
      }

      // Slight priority bonus for smashable jali screens & dramatic ring-outs.
      const kindBias = h.kind === 'jali' ? 0.78 : h.kind === 'ringout' ? 0.85 : 1.0;
      const score = dist * kindBias;
      if (score < bestScore) {
        bestScore = score;
        bestHazard = h;
      }
    }

    return bestHazard;
  }

  function breakHazard(id, impulseDir = null, opts = {}) {
    const h = hazards.find((item) => item.id === id);
    if (!h) return false;
    const ix = impulseDir ? impulseDir.x : h.normal.x;
    const iy = impulseDir ? impulseDir.y : 0.35;
    const iz = impulseDir ? impulseDir.z : h.normal.z;

    if (h.kind === 'jali') {
      if (h.broken) return false;
      h.broken = true;
      h.hits = 1;
      if (h.boxIdx >= 0) solidBoxes[h.boxIdx].active = false;
      if (h.instanceIdx >= 0) syncJaliInstance(h.instanceIdx, false);
      // Shatter into 20 spinning oiled-teak wood splinters!
      spawnDebrisBurst(woodPool, woodDebrisMesh, true, h.pos.x, h.pos.y, h.pos.z, ix, iy, iz, 20, h.pos.y - 1.3);
      return true;
    }

    if (h.kind === 'pillar') {
      if (h.broken) return false;
      h.hits++;
      const floorY = h.pos.y - 1.4;
      if (h.destructible) {
        const shouldShatter = Boolean(opts && opts.forceShatter) || h.hits >= h.maxHits;
        if (shouldShatter) {
          h.broken = true;
          if (h.cylIdx >= 0) solidCyls[h.cylIdx].active = false;
          if (h.instanceIdx >= 0) syncMonolithInstance(h.instanceIdx, 2);
          spawnDebrisBurst(stonePool, stoneDebrisMesh, false, h.pos.x, h.pos.y + 0.6, h.pos.z, ix, iy, iz, 24, floorY);
        } else {
          if (h.instanceIdx >= 0) syncMonolithInstance(h.instanceIdx, 1);
          spawnDebrisBurst(stonePool, stoneDebrisMesh, false, h.pos.x, h.pos.y, h.pos.z, ix, iy, iz, 10, floorY);
        }
      } else {
        // Non-destructible sandstone pillar: radial stone impact chips & dust burst.
        spawnDebrisBurst(stonePool, stoneDebrisMesh, false, h.pos.x, h.pos.y, h.pos.z, -ix, iy, -iz, 12, floorY);
      }
      return true;
    }

    if (h.kind === 'ringout') {
      const splashX = h.pos.x + h.normal.x * 3.2;
      const splashZ = h.pos.z + h.normal.z * 3.2;
      if (linkedWater && typeof linkedWater.spawnPlume === 'function') {
        linkedWater.spawnPlume(splashX, h.waterY, splashZ, 1.15);
      }
      return true;
    }
    return false;
  }

  function getThermal(pos) {
    for (let i = 0; i < thermals.length; i++) {
      const th = thermals[i];
      if (pos.y < th.y - 2.0 || pos.y > th.topY + 1.0) continue;
      const dx = pos.x - th.x;
      const dz = pos.z - th.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > th.r * th.r) continue;
      const topTaper = Math.min(1, Math.max(0, (th.topY + 0.8 - pos.y) / 3.2));
      return 11.5 * (0.35 + 0.65 * topTaper);
    }
    return 0;
  }

  function setGateOpen(bellIdx, open, { immediate = false } = {}) {
    const idx = typeof bellIdx === 'number' ? bellIdx : Number(bellIdx);
    const g = bellGates[idx];
    if (!g) return false;
    g.open = Boolean(open);
    solidBoxes[g.boxIdx].active = !g.open;
    if (immediate) {
      g.openT = g.open ? 1 : 0;
      g.mesh.position.y = g.baseY + g.openT * (g.height + 0.6);
      g.mesh.visible = g.openT < 0.99;
    }
    return true;
  }

  function setBellShelterState(bellIdx, lit, { immediate = false } = {}) {
    const idx = typeof bellIdx === 'number' ? bellIdx : Number(bellIdx);
    if (idx < 0 || idx > 3) return false;
    const val = lit ? 1 : 0;
    shelterTargets[idx] = val;
    if (immediate) {
      shelterLevels[idx] = val;
      shelters.uShelterLit.value.set(
        shelterLevels[0], shelterLevels[1], shelterLevels[2], shelterLevels[3],
      );
    }
    return true;
  }

  function ringBell(idOrIndex) {
    const bell =
      typeof idOrIndex === 'number'
        ? bells[idOrIndex]
        : bells.find((b) => b.id === idOrIndex);
    if (!bell) return null;
    bell.rung = true;
    bell.ready = false;
    bell.vel = 2.6;
    bell.clapperVel = -4.2;
    bell.glowLevel = 1.0;
    if (bell.index >= 0 && bell.index < 4) {
      setGateOpen(bell.index, true);
      setBellShelterState(bell.index, true);
    }
    if (linkedWater) {
      linkedWater.addRipple(bell.pos.x, bell.pos.z, 2.5);
    }
    return bell;
  }

  function setBellReady(idOrIndex, ready = true) {
    const bell =
      typeof idOrIndex === 'number'
        ? bells[idOrIndex]
        : bells.find((b) => b.id === idOrIndex);
    if (!bell) return;
    bell.ready = Boolean(ready) && !bell.rung;
  }

  function triggerAqueductCollapse(spanIndex = 0) {
    const sp = aqueductSpans[spanIndex];
    if (!sp || sp.falling || sp.collapsed) return false;
    sp.falling = true;
    sp.velY = -1.2;
    // Drop crumbling masonry strictly BELOW the breaking deck into the gorge (zero floating rocks!).
    spawnDebrisBurst(stonePool, stoneDebrisMesh, false, 0, sp.baseY - 1.4, sp.zCenter, 0, -1, 0, 12, 0, true);
    return true;
  }

  function checkChimes(heroPos, speed = 0) {
    if (!heroPos || speed <= 6.0) return -1;
    const now = look.uniforms.uTime.value;
    for (let i = 0; i < chimeSpecs.length; i++) {
      const ch = chimeSpecs[i];
      if (now - ch.lastAt < 1.8) continue;
      const dx = heroPos.x - ch.x;
      const dz = heroPos.z - ch.z;
      const dy = Math.abs((heroPos.y + 1.2) - ch.y);
      if (dy < 5.5 && dx * dx + dz * dz < 3.5 * 3.5) {
        ch.lastAt = now;
        return ch.bell;
      }
    }
    return -1;
  }

  function resetHazards() {
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      h.broken = false;
      h.hits = 0;
      if (h.boxIdx >= 0) solidBoxes[h.boxIdx].active = true;
      if (h.cylIdx >= 0) solidCyls[h.cylIdx].active = true;
      if (h.kind === 'jali' && h.instanceIdx >= 0) syncJaliInstance(h.instanceIdx, true);
      if (h.kind === 'pillar' && h.destructible && h.instanceIdx >= 0) syncMonolithInstance(h.instanceIdx, 0);
    }
    for (let i = 0; i < aqueductSpans.length; i++) {
      const sp = aqueductSpans[i];
      sp.collapsed = false;
      sp.falling = false;
      sp.dropY = 0;
      sp.velY = 0;
      sp.tilt = 0;
      sp.mesh.position.set(0, sp.baseY, sp.zCenter);
      sp.mesh.rotation.set(0, 0, 0);
      sp.mesh.visible = true;
      solidBoxes[sp.boxIdx].active = true;
    }
    for (let i = 0; i < bells.length; i++) {
      const b = bells[i];
      b.rung = false;
      b.ready = false;
      b.angle = 0;
      b.vel = 0;
      b.clapperAngle = 0;
      b.clapperVel = 0;
      b.glowLevel = 0;
      b.pivot.rotation.set(0, 0, 0);
      b.clapperPivot.rotation.set(0, 0, 0);
      b.mat.uniforms.uRingGlow.value = 0;
    }
    for (let i = 0; i < bellGates.length; i++) {
      setGateOpen(i, false, { immediate: true });
      setBellShelterState(i, false, { immediate: true });
    }
    for (let i = 0; i < chimeSpecs.length; i++) chimeSpecs[i].lastAt = -99;
    for (let i = 0; i < woodPool.length; i++) woodPool[i].active = false;
    for (let i = 0; i < stonePool.length; i++) stonePool[i].active = false;
    woodDebrisMesh.visible = false;
    stoneDebrisMesh.visible = false;
  }

  function update(dt) {
    const step = Math.min(0.05, Math.max(0, dt));

    // Animate collapsing Opening Aqueduct spans.
    for (let i = 0; i < aqueductSpans.length; i++) {
      const sp = aqueductSpans[i];
      if (!sp.falling) continue;
      sp.velY -= 22.0 * step;
      sp.dropY -= sp.velY * step;
      sp.tilt += (i % 2 === 0 ? 0.52 : -0.46) * step;
      sp.mesh.position.y = sp.baseY - sp.dropY;
      sp.mesh.rotation.z = sp.tilt;
      sp.mesh.rotation.x = sp.tilt * 0.6;
      if (sp.dropY > 1.2) {
        solidBoxes[sp.boxIdx].active = false;
      }
      if (sp.dropY > 28.0) {
        sp.falling = false;
        sp.collapsed = true;
        sp.mesh.visible = false;
      }
    }

    // Smoothly slide unlocked hammered-bronze bell passage gates upward into the arch lintel.
    for (let i = 0; i < bellGates.length; i++) {
      const g = bellGates[i];
      const want = g.open ? 1 : 0;
      if (Math.abs(g.openT - want) > 0.0005) {
        g.openT += (want - g.openT) * (1 - Math.exp(-3.4 * step));
        if (Math.abs(g.openT - want) <= 0.002) g.openT = want;
        g.mesh.position.y = g.baseY + g.openT * (g.height + 0.6);
        g.mesh.visible = g.openT < 0.99;
      }
    }

    // Smoothly emerge caravan travellers, glow clay lanterns, and unfurl shelter tarps as bells ring.
    let shelterDirty = false;
    for (let i = 0; i < 4; i++) {
      const want = shelterTargets[i];
      if (Math.abs(shelterLevels[i] - want) > 0.0005) {
        shelterLevels[i] += (want - shelterLevels[i]) * (1 - Math.exp(-2.6 * step));
        if (Math.abs(shelterLevels[i] - want) <= 0.002) shelterLevels[i] = want;
        shelterDirty = true;
      }
    }
    if (shelterDirty) {
      shelters.uShelterLit.value.set(
        shelterLevels[0], shelterLevels[1], shelterLevels[2], shelterLevels[3],
      );
    }

    // Damped pendulum physics for all 5 sacred bronze bells & hanging clappers.
    for (let i = 0; i < bells.length; i++) {
      const b = bells[i];
      if (Math.abs(b.angle) > 0.0005 || Math.abs(b.vel) > 0.0005) {
        const acc = -9.5 * b.angle - 1.15 * b.vel;
        b.vel += acc * step;
        b.angle += b.vel * step;
        b.pivot.rotation.x = b.angle;
      }
      if (Math.abs(b.clapperAngle) > 0.0005 || Math.abs(b.clapperVel) > 0.0005) {
        const cAcc = -15.0 * b.clapperAngle - 1.55 * b.clapperVel;
        b.clapperVel += cAcc * step;
        b.clapperAngle += b.clapperVel * step;
        b.clapperPivot.rotation.x = b.clapperAngle;
      }
      const targetGlow = b.ready ? 0.85 : 0;
      b.glowLevel += (targetGlow - b.glowLevel) * (1 - Math.exp(-2.2 * step));
      b.mat.uniforms.uRingGlow.value = b.glowLevel;
    }

    tickDebrisPool(woodPool, woodDebrisMesh, step);
    tickDebrisPool(stonePool, stoneDebrisMesh, step);
  }

  // Exact Sanctuary Spawn Map (DESIGN_BIBLE.md Section 2).
  const spawns = {
    opening: { pos: [0, 24.0, 82], yaw: 0 },
    'sanctuary-1': { pos: [0, 16.0, 0], yaw: 0, combatPos: [0, 4.0, -20] },
    'sanctuary-2': { pos: [0, 12.0, -94], yaw: 0 },
    'sanctuary-3': { pos: [0, 28.0, -234], yaw: 0, viaductPos: [0, 13.5, -155] },
    'sanctuary-4': { pos: [0, 28.1, -280], yaw: 0 },
    'sanctuary-5': { pos: [0, 56.0, -406], yaw: 0, ascentPos: [0, 29.2, -347] },
  };

  return {
    root,
    basins,
    coveredZones,
    thermals,
    hazards,
    spawns,

    setWater(waterSystem) {
      linkedWater = waterSystem;
    },

    raycast,
    sampleGround,
    collideHorizontal,
    findVault,
    findWallRun,
    findHazard,
    breakHazard,
    getThermal,
    getBells: () => bells,
    ringBell,
    setBellReady,
    setGateOpen,
    setBellShelterState,
    isGateOpen: (idx) => Boolean(bellGates[idx]?.open),
    isBellShelterLit: (idx) => Boolean(shelterTargets[idx] > 0.5),
    sanctuaryAt,
    isOnSummit,
    getWaterY,
    getVoidY,
    resetHazards,
    triggerAqueductCollapse,
    checkChimes,
    update,

    // Helper returning draw-call & triangle metrics for QA verification.
    getStats() {
      let drawCalls = 0;
      let triangles = 0;
      root.traverse((obj) => {
        if (obj.isMesh && obj.geometry) {
          drawCalls++;
          const g = obj.geometry;
          const baseTris = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
          const mult = obj.isInstancedMesh ? obj.count : 1;
          triangles += baseTris * mult;
        }
      });
      return {
        drawCalls,
        triangles: Math.round(triangles),
        hazards: hazards.length,
        jaliCount: jaliPlacements.length,
        monolithCount: monolithPlacements.length,
        bells: bells.length,
        gates: bellGates.length,
        thermals: thermals.length,
        vaults: vaultables.length,
        wallRuns: wallRuns.length,
      };
    },

    dispose() {
      root.traverse((obj) => {
        if (obj.isMesh && obj.geometry) obj.geometry.dispose();
      });
      wallMat.dispose();
      floorMat.dispose();
      asideWallMat.dispose();
      horizonMat.dispose();
      jaliMat.dispose();
      bannerMat.dispose();
      brazierMat.dispose();
      emberMat.dispose();
      chimes.mat.dispose();
      blossoms.mat.dispose();
      runoff.mat.dispose();
      shelters.dispose();
      for (const b of bells) b.mat.dispose();
    },
  };
}
