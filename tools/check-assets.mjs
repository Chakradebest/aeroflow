/** Checks every file in public/ before it is accepted: `npm run assets`. ASSETS.md says what is asked of one. */
import { readdirSync, existsSync, readFileSync, statSync } from 'node:fs';

const problems = [];
const wrong = (file, text) => problems.push(`${file}: ${text}`);
const assets = readFileSync('ASSETS.md', 'utf8');
const patterns = [...assets.matchAll(/`([^`]+)`/g)].map(([, name]) => name);

function describe(folder, file) {
  const path = `public/${folder}/${file}`;
  const known = patterns.some((pattern) => {
    const full = pattern.includes('/') ? pattern : `public/${folder}/${pattern}`;
    return new RegExp(`^${full.replaceAll('.', '\\.').replaceAll('*', '[^/]*')}$`).test(path);
  });
  if (!known) wrong(path, 'ASSETS.md says nothing about its origin and license');
}

/** The description inside a GLB file, or `undefined` if it isn't one. */
function read(path) {
  const data = readFileSync(path);
  if (data.length < 20 || data.readUInt32LE(0) !== 0x46546c67 || data.readUInt32LE(4) !== 2) return undefined;
  if (data.readUInt32LE(8) !== data.length) return undefined;
  try {
    return JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8'));
  } catch {
    return undefined;
  }
}

/** Size along each axis, from what the file says about its points. */
function size(gltf) {
  const [low, high] = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]];
  for (const mesh of gltf.meshes ?? [])
    for (const { attributes } of mesh.primitives) {
      const { min, max } = gltf.accessors[attributes.POSITION];
      for (const axis of [0, 1, 2]) {
        low[axis] = Math.min(low[axis], min[axis]);
        high[axis] = Math.max(high[axis], max[axis]);
      }
    }
  return high.map((value, axis) => value - low[axis]);
}

const triangles = (gltf, mesh) =>
  mesh.primitives.reduce((sum, { indices }) => sum + (gltf.accessors[indices]?.count ?? 0) / 3, 0);

function model(path, { most, faces, materials = [], nodes = [], light }) {
  const gltf = read(path);
  if (!gltf) return wrong(path, 'is not a readable GLB file, version 2');
  if (statSync(path).size > most * 1e6) wrong(path, `is larger than ${most} MB`);
  if (gltf.images?.some(({ uri }) => uri && !uri.startsWith('data:'))) wrong(path, 'refers to pictures outside the file');
  const names = (gltf.materials ?? []).map(({ name }) => name);
  for (const name of materials) if (!names.includes(name)) wrong(path, `has no material called "${name}"`);
  const parts = (gltf.nodes ?? []).map(({ name }) => name);
  for (const name of nodes) if (!parts.includes(name)) wrong(path, `has no part called "${name}"`);
  for (const mesh of gltf.meshes ?? []) {
    const count = triangles(gltf, mesh);
    if (count > faces) wrong(path, `"${mesh.name}" has ${Math.round(count)} triangles, more than ${faces}`);
    if (light && mesh.primitives.some(({ attributes }) => attributes.TEXCOORD_1 === undefined))
      wrong(path, `"${mesh.name}" doesn't say where its baked light is`);
  }
  if (light && !existsSync(path.replace('.glb', '-light.webp'))) wrong(path, 'has no picture of its baked light');
  return gltf;
}

for (const file of readdirSync('public/icons')) describe('icons', file);

// Aircraft: nose along +X, in meters, as long and as wide as the real one.
const known = new Map(Object.entries(JSON.parse(readFileSync('tools/aircraft/dimensions.json', 'utf8'))));
const paints = JSON.parse(readFileSync('src/aircraft/paints.json', 'utf8'));
for (const file of readdirSync('public/aircraft')) {
  if (file === 'paint') continue;
  describe('aircraft', file);
  const name = file.replace(/\.\w+$/, '');
  const path = `public/aircraft/${file}`;
  const real = known.get(name);
  if (!real) wrong(path, 'has no published dimensions in tools/aircraft/dimensions.json');
  if (!file.endsWith('.glb') || !real) continue;
  const gltf = model(path, { most: 1, faces: 90_000, materials: ['hull', 'parts'] });
  if (!gltf) continue;
  const [long, , wide] = size(gltf);
  for (const [what, is, should] of [['long', long, real[0]], ['wide', wide, real[1]]])
    if (Math.abs(is / should - 1) > 0.03) wrong(path, `is ${is.toFixed(1)} m ${what}, the real one ${should} m`);
}
for (const name of known.keys())
  for (const end of ['glb', 'png']) {
    try {
      statSync(`public/aircraft/${name}.${end}`);
    } catch {
      wrong(`public/aircraft/${name}.${end}`, 'is missing');
    }
  }
// Two pictures for every airline that flies a type, and two in white.
for (const file of readdirSync('public/aircraft/paint')) describe('aircraft/paint', file);
for (const name of known.keys())
  for (const airline of ['plain', ...(paints[name] ?? [])])
    for (const part of ['hull', 'parts'])
      try {
        statSync(`public/aircraft/paint/${name}-${airline.toLowerCase()}-${part}.webp`);
      } catch {
        wrong(`${name} for ${airline}`, `has no picture of its ${part}`);
      }

// Cabins: the parts that src/cabin/cabin.ts puts together.
const shells = JSON.parse(readFileSync('src/cabin/shells.json', 'utf8'));
for (const file of readdirSync('public/cabin')) {
  describe('cabin', file);
  if (!file.startsWith('deck-') && file.endsWith('-light.webp')) {
    if (!existsSync(`public/cabin/${file.replace('-light.webp', '.glb')}`)) wrong(`public/cabin/${file}`, 'belongs to no cabin');
    continue;
  }
  const path = `public/cabin/${file}`;
  const name = file.replace('.glb', '');
  const shell = shells[name];
  if (file.startsWith('deck-')) {
    if (file.endsWith('.webp')) continue;
    model(path, { most: 4, faces: 520_000, materials: ['deck'] });
    for (const end of ['', '-light'])
      try {
        statSync(`public/cabin/${name}${end}.webp`);
      } catch {
        wrong(path, `has no picture ${name}${end}.webp`);
      }
  }
  else if (name === 'seats')
    model(path, {
      most: 6, faces: 52_000, light: true,
      nodes: ['economy', 'recliner', 'shellseat', 'pod', 'suite'].flatMap((seat) => [seat, `${seat}_far`]).concat('arm', 'galley', 'lavatory'),
    });
  else if (!shell) wrong(path, 'is not in src/cabin/shells.json');
  else
    model(path, { most: 1, faces: 24_000, light: true, nodes: ['window', 'plain', 'door', 'floor', 'roof', 'shade', ...(shell.twin ? ['bins'] : [])] });
}
for (const file of readdirSync('public/earth')) describe('earth', file);

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${known.size} aircraft and ${Object.keys(shells).length} cabins are complete, and every file has an origin.`);
