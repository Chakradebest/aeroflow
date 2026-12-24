/** Shapes that depend on where the aisles are: dividers, and the bodies of galleys and lavatories. */
import { BufferAttribute, BufferGeometry } from 'three';
import SHELLS from './shells.json';
import { type Block, type ShellName, wallAt } from './layout';

/**
 * An upright block with rounded corners. On the outside it follows the wall. Seen from a height map: rings of
 * points from the floor, or from `foot`, to `top`.
 */
export function blockShape(shell: ShellName, { x0, x1, y0, y1 }: Block, top: number, foot = 0): BufferGeometry {
  const edge = wallAt(shell, 0.6);
  const r = Math.min(0.035, (x1 - x0) / 2.2);
  const heights = [0.05, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4].filter((z) => z > foot + 0.04 && z < top - 0.04);
  heights.unshift(foot);
  heights.push(top);
  const corner = [0, 0.4, 0.8, 1.2, Math.PI / 2];
  const points: number[] = [];
  const baked: number[] = [];
  const uv: number[] = [];
  const faces: number[] = [];
  const ring = (z: number) => {
    const out = wallAt(shell, z) + 0.03;
    const left = y1 > edge ? out : y1;
    const right = y0 < -edge ? -out : y0;
    const line: [number, number][] = [];
    const add = (cx: number, cy: number, from: number) => {
      for (const a of corner) line.push([cx + r * Math.cos(from + a), cy + r * Math.sin(from + a)]);
    };
    add(x1 - r, left - r, 0);
    add(x0 + r, left - r, Math.PI / 2);
    add(x0 + r, right + r, Math.PI);
    add(x1 - r, right + r, Math.PI * 1.5);
    return line;
  };
  // Brighter towards the lamps, darker by the floor: close to what was worked out for flat walls.
  const light = (z: number) => [0.34 + 0.24 * (z / 2.2), 0.11 + 0.05 * Math.min(1, z), 0.3 + 0.2 * (z / 2.2)];
  const count = corner.length * 4;
  heights.forEach((z, row) => {
    ring(z).forEach(([x, y], i) => {
      points.push(x, z, -y);
      const dim = z < 0.06 ? 0.6 : 1;
      baked.push(...light(z).map((v) => v * dim));
      uv.push(x + y, z);
      if (row) {
        const [a, b] = [(row - 1) * count + i, (row - 1) * count + ((i + 1) % count)];
        faces.push(a, b, b + count, a, b + count, a + count);
      }
    });
  });
  const lid = points.length / 3;
  for (const [x, y] of ring(top)) {
    points.push(x, top, -y);
    baked.push(...light(top));
    uv.push(x, y);
  }
  for (let i = 1; i < count - 1; i++) faces.push(lid, lid + i, lid + i + 1);
  if (foot) {
    const under = points.length / 3;
    for (const [x, y] of ring(foot)) {
      points.push(x, foot, -y);
      baked.push(...light(foot));
      uv.push(x, y);
    }
    for (let i = 1; i < count - 1; i++) faces.push(under, under + i + 1, under + i);
  }
  const made = new BufferGeometry();
  made.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  made.setAttribute('baked', new BufferAttribute(new Float32Array(baked), 3));
  made.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  made.setIndex(faces);
  made.computeVertexNormals();
  return made;
}

/**
 * The lining of the fuselage above the ceiling. Where a high piece of ceiling meets a low one there is a step, and
 * without this one could look through it into the sky.
 */
export function lining(shell: ShellName, front: number, back: number): BufferGeometry {
  const { height } = SHELLS[shell];
  const half: [number, number][] = [1.62, 1.8, 2, 2.2].filter((z) => z < height + 0.1).map((z) => [wallAt(shell, z) + 0.07, z]);
  const [reach = 1] = half.at(-1) ?? [];
  half.push([reach * 0.72, height + 0.22], [reach * 0.36, height + 0.32], [0, height + 0.35]);
  const line = [...half, ...half.slice(0, -1).reverse().map(([y, z]): [number, number] => [-y, z])];
  const points: number[] = [];
  const faces: number[] = [];
  for (const x of [front + 0.1, back - 0.1]) for (const [y, z] of line) points.push(x, z, -y);
  const count = line.length;
  // Seen from below.
  for (let i = 0; i < count - 1; i++) faces.push(i, i + 1, i + count, i + 1, i + 1 + count, i + count);
  const made = new BufferGeometry();
  made.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  made.setAttribute('baked', new BufferAttribute(new Float32Array(Array.from({ length: points.length / 3 }, () => [0.6, 0.13, 0.58]).flat()), 3));
  made.setAttribute('uv', new BufferAttribute(new Float32Array((points.length / 3) * 2), 2));
  made.setIndex(faces);
  made.computeVertexNormals();
  // The middle of it has to look down.
  const middle = Math.floor(count / 2);
  if (made.getAttribute('normal').getY(middle) > 0) {
    made.setIndex(faces.map((_, i) => faces[i - (i % 3) + (2 - (i % 3))] as number));
    made.computeVertexNormals();
  }
  return made;
}

/** Galleys and lavatories reach the ceiling, dividers end above the heads. */
export const topOf = (kind: Block['kind'], shell: ShellName) =>
  kind === 'divider' ? Math.min(1.62, SHELLS[shell].height - 0.3) : SHELLS[shell].height + 0.02;
