/**
 * Turns building outlines into walls and roofs. Outline and height come from OpenStreetMap.
 * Small houses get a pitched roof, which is a guess: the data rarely says. Windows are made up
 * when a building is drawn. Roofs show the aerial photo, where there is one.
 */
import earcut from 'earcut';

/** Rings of [east, north] in meters. The first is the outline, the others are courtyards. */
export interface Building {
  rings: [number, number][][];
  /** Meters above the ground at which it starts and ends. */
  from: number;
  to: number;
  /** Height of the ground below it. */
  ground: number;
}

export interface Mesh {
  /** Meters east, north and up. */
  positions: Float64Array;
  normals: Float32Array;
  /** Along the wall and up it, in meters. Roofs have a negative second value. */
  places: Float32Array;
  /** One number from 0 to 1 per building, to tell them apart, then its height. */
  seeds: Float32Array;
  /** Where on the square's photo it is, from 0 to 1, from the south west, then a zero. */
  photo: Float32Array;
  indices: Uint32Array;
}

/** Walls go on below the ground, which is never quite flat. */
const CELLAR = 6;

/** Twice the area, positive if it runs counterclockwise. */
export const turn = (ring: [number, number][]) => {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[j] as [number, number], ring[i] as [number, number]];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum;
};

const open = (ring: [number, number][]) => {
  const [first, last] = [ring[0], ring.at(-1)];
  const closed = first && last && first[0] === last[0] && first[1] === last[1];
  return closed ? ring.slice(0, -1) : ring;
};

/** The corners without points that lie on a straight wall. */
function cornersOf(ring: [number, number][]): [number, number][] {
  return ring.filter((point, i) => {
    const before = ring[(i + ring.length - 1) % ring.length] as [number, number];
    const after = ring[(i + 1) % ring.length] as [number, number];
    const [ax, ay] = [point[0] - before[0], point[1] - before[1]];
    const [bx, by] = [after[0] - point[0], after[1] - point[1]];
    return Math.abs(ax * by - ay * bx) > 0.08 * Math.hypot(ax, ay) * Math.hypot(bx, by);
  });
}

/**
 * The four corners of a small rectangular house, starting with a long wall. `undefined` for
 * everything that is more likely to have a flat roof.
 */
export function houseShape(outline: [number, number][], height: number) {
  const corners = cornersOf(outline);
  const area = Math.abs(turn(outline)) / 2;
  if (corners.length !== 4 || height > 13 || height < 3.5 || area < 30 || area > 420) return undefined;
  const [a, b, c, d] = corners as [[number, number], [number, number], [number, number], [number, number]];
  const side = (p: [number, number], q: [number, number]) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  // Both diagonals of a rectangle are equally long.
  if (Math.abs(side(a, c) - side(b, d)) > 0.08 * side(a, c)) return undefined;
  return side(a, b) >= side(b, c) ? [a, b, c, d] as const : [b, c, d, a] as const;
}

function within(ring: [number, number][], [x, y]: [number, number]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[ax, ay], [bx, by]] = [ring[i] as [number, number], ring[j] as [number, number]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** `size`: how many meters the square is wide and high, for placing the photo. */
export function meshOf(buildings: Building[], size: [number, number] = [1, 1], details = true): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const places: number[] = [];
  const seeds: number[] = [];
  const photo: number[] = [];
  const indices: number[] = [];

  for (const { rings: given, from, to, ground } of buildings) {
    // Outlines counterclockwise and courtyards clockwise, so every wall faces outward.
    const rings = given
      .map(open)
      .filter((ring) => ring.length >= 3)
      .map((ring, index) => (turn(ring) > 0 === (index === 0) ? ring : [...ring].reverse()));
    const [outline] = rings;
    if (!outline || to <= from || Math.abs(turn(outline)) < 8) continue;
    const [ax, ay] = outline[0] as [number, number];
    const seed = Math.abs(Math.sin(ax * 12.9898 + ay * 78.233) * 43758.5453) % 1;
    const add = (x: number, y: number, z: number, n: readonly number[], u: number, v: number) => {
      positions.push(x, y, z);
      normals.push(n[0] as number, n[1] as number, n[2] as number);
      places.push(u, v);
      seeds.push(seed, to - from, 0);
      photo.push(0.5 + x / size[0], 0.5 + y / size[1], 0);
      return positions.length / 3 - 1;
    };
    const quad = (points: [number, number, number][], normal: readonly number[], v: number) => {
      const first = add(...(points[0] as [number, number, number]), normal, 0, v);
      for (const point of points.slice(1)) add(...point, normal, 0, v);
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    };
    const parapet = (ring: [number, number][], z: number) => {
      const [high, thick] = [z + 1.05, 0.38];
      for (let i = 0; i < ring.length; i++) {
        const [x1, y1] = ring[i] as [number, number];
        const [x2, y2] = ring[(i + 1) % ring.length] as [number, number];
        const length = Math.hypot(x2 - x1, y2 - y1);
        if (length < 1.2) continue;
        const [nx, ny] = [(y2 - y1) / length, (x1 - x2) / length];
        const [ix, iy] = [-nx * thick, -ny * thick];
        quad([[x1, y1, z], [x2, y2, z], [x2, y2, high], [x1, y1, high]], [nx, ny, 0], -3);
        quad([[x2 + ix, y2 + iy, z], [x1 + ix, y1 + iy, z], [x1 + ix, y1 + iy, high], [x2 + ix, y2 + iy, high]], [-nx, -ny, 0], -3);
        quad([[x1, y1, high], [x2, y2, high], [x2 + ix, y2 + iy, high], [x1 + ix, y1 + iy, high]], [0, 0, 1], -3);
      }
    };
    /** Lift housings and cooling units. Like the windows they are made up. */
    const equipment = (ring: [number, number][], z: number, area: number, chance: number) => {
      const middle = ring.reduce(([sx, sy], [x, y]) => [sx + x / ring.length, sy + y / ring.length] as [number, number], [0, 0] as [number, number]);
      // Along the longest wall, as builders place them.
      let [long, ux, uy] = [0, 1, 0];
      ring.forEach(([x, y], i) => {
        const [nextX, nextY] = ring[(i + 1) % ring.length] as [number, number];
        const length = Math.hypot(nextX - x, nextY - y);
        if (length > long) [long, ux, uy] = [length, (nextX - x) / length, (nextY - y) / length];
      });
      const reach = Math.min(long / 2, Math.sqrt(area) / 2);
      const count = 1 + Math.floor(chance * 2.99);
      for (let i = 0; i < count; i++) {
        const some = (n: number) => Math.abs(Math.sin((chance + i * 1.7 + n) * 91.7)) % 1;
        const [along, across] = [(some(1) - 0.5) * reach * 0.9, (some(2) - 0.5) * reach * 0.5];
        const [w, d, h] = i === 0 ? [reach * (0.28 + 0.2 * some(3)), reach * (0.2 + 0.14 * some(4)), 2.8 + 2.4 * some(5)] : [1.4 + 2 * some(3), 1.2 + 1.6 * some(4), 1.3 + some(5)];
        const corner = (a: number, b: number): [number, number] => [middle[0] + ux * (along + a) - uy * (across + b), middle[1] + uy * (along + a) + ux * (across + b)];
        const box = [corner(-w, -d), corner(w, -d), corner(w, d), corner(-w, d)] as [number, number][];
        // Not where it would hang over the edge.
        if (!box.every((point) => within(ring, point))) continue;
        box.forEach(([x, y], n) => {
          const [nextX, nextY] = box[(n + 1) % 4] as [number, number];
          const length = Math.hypot(nextX - x, nextY - y);
          quad([[x, y, z], [nextX, nextY, z], [nextX, nextY, z + h], [x, y, z + h]], [(nextY - y) / length, (x - nextX) / length, 0], -3);
        });
        quad(box.map(([x, y]) => [x, y, z + h] as [number, number, number]), [0, 0, 1], -3);
      }
    };
    const bottom = ground + (from > 0 ? from : -CELLAR);
    const house = from === 0 && rings.length === 1 ? houseShape(outline, to) : undefined;
    const narrow = house
      ? Math.hypot(house[2][0] - house[1][0], house[2][1] - house[1][1])
      : 0;
    const rise = house ? Math.min(narrow * 0.36, 3.8, to * 0.45) : 0;
    // The height in the data includes the roof.
    const top = ground + to - rise;

    for (const ring of rings) {
      let along = 0;
      for (let i = 0; i < ring.length; i++) {
        const [x1, y1] = ring[i] as [number, number];
        const [x2, y2] = ring[(i + 1) % ring.length] as [number, number];
        const length = Math.hypot(x2 - x1, y2 - y1);
        if (length < 0.05) continue;
        const normal = [(y2 - y1) / length, (x1 - x2) / length, 0];
        const low = bottom - ground - from;
        const a = add(x1, y1, bottom, normal, along, Math.max(0, low));
        add(x2, y2, bottom, normal, along + length, Math.max(0, low));
        add(x2, y2, top, normal, along + length, to - from - rise);
        add(x1, y1, top, normal, along, to - from - rise);
        indices.push(a, a + 1, a + 2, a, a + 2, a + 3);
        along += length;
      }
    }
    if (house) {
      const [a, b, c, d] = house;
      const middle = (p: readonly [number, number], q: readonly [number, number]) =>
        [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as const;
      const [near, far] = [middle(d, a), middle(b, c)];
      const ridge = top + rise;
      const slope = (p: readonly [number, number], q: readonly [number, number], r: readonly [number, number], s: readonly [number, number]) => {
        // Outward and up, away from the ridge.
        const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const out = [(q[1] - p[1]) / length, (p[0] - q[0]) / length];
        const flat = Math.hypot(rise, narrow / 2);
        const normal = [((out[0] as number) * rise) / flat, ((out[1] as number) * rise) / flat, narrow / 2 / flat];
        const first = add(p[0], p[1], top, normal, 0, -1);
        add(q[0], q[1], top, normal, 0, -1);
        add(r[0], r[1], ridge, normal, 0, -1);
        add(s[0], s[1], ridge, normal, 0, -1);
        indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
      };
      slope(a, b, far, near);
      slope(c, d, near, far);
      for (const [p, q, peak] of [[b, c, far], [d, a, near]] as const) {
        const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const normal = [(q[1] - p[1]) / length, (p[0] - q[0]) / length, 0];
        const first = add(p[0], p[1], top, normal, 0, 0.5);
        add(q[0], q[1], top, normal, length, 0.5);
        add(peak[0], peak[1], ridge, normal, length / 2, 0.5);
        indices.push(first, first + 1, first + 2);
      }
      continue;
    }
    const area = Math.abs(turn(outline)) / 2;
    const height = to - from;
    // Taller buildings have a low wall around the roof.
    if (details && height > 9 && area > 90)
      for (const ring of rings) parapet(ring, top);
    if (details && from + height > 16 && area > 220 && rings.length === 1) equipment(outline, top, area, seed);
    const flat = rings.flat();
    const holes: number[] = [];
    let count = 0;
    for (const ring of rings.slice(0, -1)) holes.push((count += ring.length));
    const start = positions.length / 3;
    for (const [x, y] of flat) add(x, y, top, [0, 0, 1], x, -1);
    const roof = earcut(flat.flat(), holes);
    for (let i = 0; i < roof.length; i += 3) {
      const [a, b, c] = [roof[i], roof[i + 1], roof[i + 2]] as [number, number, number];
      const corners = [a, b, c].map((n) => flat[n] as [number, number]);
      // Seen from above, all of them have to turn the same way.
      if (turn(corners) > 0) indices.push(start + a, start + b, start + c);
      else indices.push(start + a, start + c, start + b);
    }
  }
  return {
    positions: new Float64Array(positions),
    normals: new Float32Array(normals),
    places: new Float32Array(places),
    seeds: new Float32Array(seeds),
    photo: new Float32Array(photo),
    indices: new Uint32Array(indices),
  };
}
