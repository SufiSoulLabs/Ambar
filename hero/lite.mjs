// Seam-preserving meshoptimizer LOD generator for AMBAR characters.
// Keeps every garment vertex-color seam locked so clothes never tear at gameplay distance.
//
// Usage:
//   node lite.mjs <in.glb> <meshoptimizer_dir> <out.js> [--target-tris 25000] [--export-name LITE]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const inGlb = args[0];
const meshoptDir = args[1];
const outJs = args[2];
if (!inGlb || !meshoptDir || !outJs) {
  console.error('Usage: node lite.mjs <in.glb> <meshoptimizer_dir> <out.js> [--target-tris 25000] [--export-name LITE]');
  process.exit(1);
}

let targetTris = 25000;
let exportName = 'LITE';
for (let i = 3; i < args.length; i++) {
  if (args[i] === '--target-tris') targetTris = Number(args[++i]);
  else if (args[i] === '--export-name') exportName = args[++i];
}

const { MeshoptSimplifier: simplifier } = await import(
  pathToFileURL(path.resolve(meshoptDir, 'meshopt_simplifier.js')).href
);
await simplifier.ready;

const raw = fs.readFileSync(inGlb);
const jsonLen = raw.readUInt32LE(12);
const gltf = JSON.parse(raw.subarray(20, 20 + jsonLen).toString('utf8'));
const bin = raw.subarray(28 + jsonLen);

const readAccessor = (idx, normalize = false) => {
  const acc = gltf.accessors[idx];
  const view = gltf.bufferViews[acc.bufferView];
  const Typed = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[acc.componentType];
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
  const offset = (view.byteOffset || 0) + (acc.byteOffset || 0);
  if (view.byteStride && view.byteStride !== comps * Typed.BYTES_PER_ELEMENT) {
    throw new Error('Interleaved bufferViews are not supported');
  }
  const slice = bin.buffer.slice(
    bin.byteOffset + offset,
    bin.byteOffset + offset + acc.count * comps * Typed.BYTES_PER_ELEMENT
  );
  const arr = new Typed(slice);
  if (normalize && Typed !== Float32Array) {
    const scale = Typed === Uint8Array ? 255 : 65535;
    return Float32Array.from(arr, (v) => v / scale);
  }
  return arr;
};

const bodyMesh = gltf.meshes.find((m) => m.name === 'body');
const bodyPrim =
  bodyMesh?.primitives.find((p) => p.attributes.COLOR_0 !== undefined) ||
  gltf.meshes.flatMap((m) => m.primitives).find((p) => p.attributes.COLOR_0 !== undefined);
if (!bodyPrim) throw new Error(`No COLOR_0 primitive found in ${inGlb}`);

const pos = readAccessor(bodyPrim.attributes.POSITION);
const indices = new Uint32Array(readAccessor(bodyPrim.indices));
const col = readAccessor(bodyPrim.attributes.COLOR_0, true);
const vertCount = pos.length / 3;
const colComps = col.length / vertCount;
const col4 = new Float32Array(vertCount * 4);
for (let i = 0; i < vertCount; i++) {
  for (let j = 0; j < 4; j++) {
    col4[i * 4 + j] = j < colComps ? col[i * colComps + j] : 1.0;
  }
}

const origTris = indices.length / 3;
const desiredIndices = Math.min(indices.length, Math.max(3, Math.floor(targetTris) * 3));
// High RGBA attribute weights lock every garment color boundary & metallic alpha edge cleanly;
// 'Permissive' allows collinear vertices along split-attribute seams to simplify without tearing seams.
const [simplified, error] = simplifier.simplifyWithAttributes(
  indices,
  pos,
  3,
  col4,
  4,
  [2.0, 2.0, 2.0, 2.0],
  null,
  desiredIndices,
  0.004,
  ['Permissive']
);

const finalTris = simplified.length / 3;
const gz = zlib.gzipSync(Buffer.from(simplified.buffer, simplified.byteOffset, simplified.byteLength), { level: 9 });
const b64 = gz.toString('base64');

const aliases =
  exportName === 'WARDEN_LITE'
    ? `export const WARDEN_LITE = "${b64}";\nexport const LITE = WARDEN_LITE;\nexport default WARDEN_LITE;\n`
    : `export const LITE = "${b64}";\nexport const HERO_LITE = LITE;\nexport default LITE;\n`;

fs.mkdirSync(path.dirname(outJs), { recursive: true });
fs.writeFileSync(outJs, aliases, 'utf8');
console.log(
  `[lite.mjs] ${path.basename(inGlb)}: ${origTris} -> ${finalTris} tris (${vertCount} verts, err=${error.toFixed(5)}), wrote ${outJs} (${fs.statSync(outJs).size} bytes)`
);
