/**
 * The inside of an aircraft, drawn by Three.js. Where there are windows the picture is see-through, and the
 * landscape behind it comes from the World, seen by the same eye. Without the World there is a plain sky.
 */
import {
  ACESFilmicToneMapping,
  BackSide,
  Box3,
  BufferAttribute,
  type BufferGeometry,
  Color,
  CubeCamera,
  DirectionalLight,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLCubeRenderTarget,
  type WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { loader } from '../aircraft/hangar';
import { lengthOf } from '../aircraft/models';
import type { Preferences } from '../ipc';
import { deckOf, eyesIn, flightDeck } from './deck';
import { cockpitDisplays, type Display, type Facts, seatScreen } from './displays';
import { type Deck, eyeOf, type Layout, layoutOf, type Seat, type ShellName, step } from './layout';
import { colorsOf, type Mood, MOODS, moodUnder, SUN_IN, type ShadeKind } from './look';
import { type Light, type Materials, materialsFor } from './materials';
import { blockShape, lining, topOf } from './room';
import SHELLS from './shells.json';

export type Place =
  | { kind: 'seat'; seat: Seat }
  | { kind: 'walk'; deck: number }
  | { kind: 'cockpit' };

/** The eye, in meters from the middle of the aircraft: forward, left, up. */
export interface Eye {
  at: [number, number, number];
  to: [number, number, number];
  up: [number, number, number];
  /** Upright, in degrees. */
  fov: number;
  /** From the cockpit nothing of the aircraft itself is to be seen but the deck. */
  cockpit: boolean;
}

type Shape = { geometry: BufferGeometry; name: string }[];

const QUALITY = {
  low: { pixels: 0.8, near: 3, shadow: 0, aa: false },
  medium: { pixels: 1, near: 4.5, shadow: 1024, aa: true },
  high: { pixels: 1.5, near: 7, shadow: 2048, aa: true },
  ultra: { pixels: 2, near: 11, shadow: 4096, aa: true },
} as const;

const files = new Map<string, Promise<Map<string, Shape>>>();
const lights = new Map<string, Promise<Texture>>();
/** The light in a cabin or on its seats, as Blender worked it out. */
function lightOf(file: string): Promise<Texture> {
  const known = lights.get(file);
  if (known) return known;
  const made = new TextureLoader().loadAsync(`/cabin/${file}-light.webp`).then((texture) => {
    // As models in this format expect.
    texture.flipY = false;
    texture.anisotropy = 8;
    return texture;
  });
  made.catch(() => lights.delete(file));
  lights.set(file, made);
  return made;
}

/** The parts in a file, by name. Each point is told where its light is kept: in the picture of the shell or of the seats. */
function parts(file: string): Promise<Map<string, Shape>> {
  const known = files.get(file);
  if (known) return known;
  const made = loader.loadAsync(`/cabin/${file}.glb`).then(({ scene }) => {
    const found = new Map<string, Shape>();
    scene.updateMatrixWorld(true);
    for (const top of [...scene.children]) {
      const shape: Shape = [];
      top.traverse((part) => {
        if (!(part instanceof Mesh)) return;
        const geometry = part.geometry as BufferGeometry;
        geometry.applyMatrix4(part.matrixWorld);
        const spots = geometry.getAttribute('uv1');
        const kept = new Float32Array(spots.count * 3);
        for (let i = 0; i < spots.count; i++) kept.set([spots.getX(i), spots.getY(i), file === 'seats' ? 3 : 2], i * 3);
        geometry.setAttribute('baked', new BufferAttribute(kept, 3));
        geometry.deleteAttribute('uv1');
        shape.push({ geometry, name: (part.material as MeshStandardMaterial).name.replace(/\.\d+$/, '') });
      });
      found.set(top.name, shape);
    }
    return found;
  });
  made.catch(() => files.delete(file));
  files.set(file, made);
  return made;
}

/** The same shape for the other side of the aircraft. */
const flips = new WeakMap<BufferGeometry, BufferGeometry>();
function flipped(shape: Shape): Shape {
  return shape.map(({ geometry, name }) => {
    let other = flips.get(geometry);
    if (!other) {
      other = geometry.clone();
      other.applyMatrix4(new Matrix4().makeScale(1, 1, -1));
      // Writing on a screen still has to read from left to right.
      const uv = other.getAttribute('uv');
      if (name === 'screen') for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      const index = other.getIndex();
      if (index)
        for (let i = 0; i < index.count; i += 3) {
          const keep = index.getX(i);
          index.setX(i, index.getX(i + 2));
          index.setX(i + 2, keep);
        }
      flips.set(geometry, other);
    }
    return { geometry: other, name };
  });
}

interface Copy {
  matrix: Matrix4;
  /** How much of the light from the windows gets here. */
  day: number;
}

/** Daylight fades towards the middle of a wide cabin. */
const dayAt = (shell: ShellName, y: number) => {
  const far = SHELLS[shell].width / 2 - Math.abs(y);
  return Math.max(0.12, Math.min(1, 1.15 - far * 0.42));
};

export class CabinView {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(62, 1, 0.04, 120);
  private readonly sun = new DirectionalLight('#fff4e2', 7);
  private readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly light: Light = {
    lampLight: { value: new Color() }, dayLight: { value: new Color() }, moodLight: { value: new Color() },
    shellLight: { value: null }, seatLight: { value: null },
  };
  private readonly quality;
  private readonly seatDisplay = seatScreen();
  private displays: Record<string, Display> = {};
  private materials: Materials | undefined;
  private room: Group | undefined;
  private chunks: { near: Group; far: Group; x: number }[] = [];
  private blinds: InstancedMesh[] = [];
  private blindPlaces: Matrix4[] = [];
  private layout: Layout | undefined;
  private deck: Deck | undefined;
  private place: Place | undefined;
  private shown = '';
  private half = 30;
  private eyes = { behind: 3.5, above: 0.7 };
  private look = { yaw: 0, pitch: 0 };
  private goal = { yaw: 0, pitch: 0, fov: 62 };
  private body = { x: 0, y: 0, z: 1.2 };
  private target = { x: 0, y: 0, z: 1.2 };
  private readonly keys = new Set<string>();
  private bob = 0;
  private closed: { now: number; goal: number; kind: ShadeKind } = { now: 0, goal: 0, kind: 'pull' };
  private mood: Mood = 'day';
  private lamps = { lamps: 1, mood: 0.1, screens: 1, lamp: new Color('#fff3e2') };
  private accent = new Color('#5cc2ff');
  private frame = 0;
  private last = performance.now();
  private drew = 0;
  private wanted = 0;
  private aside = 0;
  private gone = false;
  private reflected = false;
  private reflection: WebGLRenderTarget | undefined;
  /** Lets go of the pictures of a flight deck. */
  private leave: (() => void) | undefined;
  /** The World draws first and asks for the eye. Then this follows in the same frame. */
  private led = false;
  private shadowAt = new Vector3(1e9, 0, 0);
  private sunFrom = new Vector3(0, 1, 0);

  constructor(
    private readonly canvas: HTMLCanvasElement,
    { earthQuality, renderScale, shadows, smoothEdges }: Pick<Preferences, 'earthQuality' | 'renderScale' | 'shadows' | 'smoothEdges'>,
    private readonly motion: number,
    private readonly facts: () => Facts,
  ) {
    const usual = QUALITY[earthQuality];
    this.quality = {
      ...usual,
      pixels: (usual.pixels * renderScale) / 100,
      shadow: shadows ? usual.shadow : 0,
      aa: usual.aa && smoothEdges,
    };
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: this.quality.aa, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.setClearColor(0, 0);
    if (this.quality.shadow) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = PCFShadowMap;
      this.renderer.shadowMap.autoUpdate = false;
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.setScalar(this.quality.shadow);
      this.sun.shadow.normalBias = 0.012;
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.radius = 2.5;
      const { camera } = this.sun.shadow;
      camera.left = camera.bottom = -6;
      camera.right = camera.top = 6;
      camera.near = 0.5;
      camera.far = 40;
    }
    this.scene.add(this.sun, this.sun.target);
    this.sky = new Mesh(
      new SphereGeometry(100, 32, 24),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        toneMapped: false,
        uniforms: { sun: { value: this.sunFrom }, day: { value: 1 }, low: { value: 0 } },
        vertexShader: 'varying vec3 v; void main() { v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        // Above an endless layer of cloud, as seen from cruising height.
        fragmentShader: `varying vec3 v; uniform vec3 sun; uniform float day, low;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
          void main() {
            vec3 d = normalize(v);
            vec3 c = mix(vec3(0.72, 0.84, 0.95), vec3(0.09, 0.24, 0.55), pow(clamp(d.y, 0.0, 1.0), 0.55));
            if (d.y < -0.012) {
              vec2 p = d.xz / -d.y * 1.4;
              float n = noise(p) * 0.5 + noise(p * 2.7) * 0.28 + noise(p * 6.1) * 0.14 + noise(p * 13.0) * 0.08;
              vec3 cloud = mix(vec3(0.60, 0.68, 0.79), vec3(1.0, 0.99, 0.97), smoothstep(0.25, 0.75, n));
              c = mix(c, cloud, smoothstep(0.012, 0.14, -d.y));
            }
            c = mix(c, c * vec3(1.05, 0.80, 0.66), low * 0.8);
            c = mix(c, mix(vec3(1.0, 0.50, 0.22), vec3(0.62, 0.38, 0.48), smoothstep(0.0, 0.3, d.y)), low * exp(-abs(d.y) * 7.0) * 0.8);
            c = mix(vec3(0.010, 0.016, 0.036) + c * 0.03, c, day);
            c += day * vec3(1.0, 0.9, 0.7) * (pow(max(0.0, dot(d, sun)), 900.0) * 2.0 + pow(max(0.0, dot(d, sun)), 12.0) * 0.12);
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);
    window.addEventListener('keydown', this.pressed);
    window.addEventListener('keyup', this.released);
    window.addEventListener('blur', this.letGo);
    this.canvas.addEventListener('webglcontextlost', this.lost);
    this.frame = requestAnimationFrame(this.own);
  }

  private lost = (event: Event) => event.preventDefault();

  /** Shows a place in an aircraft. Loads what is needed, and keeps the old picture until it is there. */
  async show(airline: string, aircraft: string, place: Place) {
    const turn = ++this.wanted;
    const layout = layoutOf(airline, aircraft);
    if (!layout) throw new Error(`There is no cabin for ${aircraft}`);
    const deckIndex = place.kind === 'seat' ? place.seat.deck : place.kind === 'walk' ? place.deck : -1;
    const key = place.kind === 'cockpit' ? `cockpit ${deckOf(aircraft)}` : `${airline} ${aircraft} ${deckIndex}`;
    if (key !== this.shown) {
      const room = place.kind === 'cockpit' ? await this.cockpit(aircraft) : await this.cabin(airline, layout, deckIndex);
      if (this.gone || turn !== this.wanted) return;
      if (this.room) this.scene.remove(this.room);
      this.clear();
      room.ready();
      this.room = room.group;
      this.scene.add(room.group);
      this.shown = key;
      this.reflected = false;
      this.shadowAt.x = 1e9;
    }
    this.layout = layout;
    this.half = lengthOf(aircraft) / 2;
    this.eyes = eyesIn(aircraft);
    const jump = !this.place || this.place.kind !== 'seat' || place.kind !== 'seat' || this.place.seat.deck !== place.seat.deck;
    this.settle(place, jump);
  }

  private settle(place: Place, jump: boolean) {
    this.place = place;
    if (place.kind === 'seat') {
      this.deck = this.layout?.decks[place.seat.deck];
      this.target = eyeOf(place.seat);
      const { kind, mirrored, y } = place.seat;
      const left = y > 0;
      // Out of the window, from a seat that has one. Otherwise towards the screen.
      const window = kind === 'window';
      this.goal = {
        // The window stands to one side of the picture, with the seats ahead on the other.
        yaw: window ? this.toWindow(left) * 0.8 : mirrored ? -0.1 : 0.1,
        pitch: window ? -0.09 : -0.12,
        fov: window ? 54 : 58,
      };
    } else if (place.kind === 'walk') {
      const deck = this.layout?.decks[place.deck];
      this.deck = deck;
      // In the aisle of the first cabin with some depth, a few rows in, looking toward the windows further back.
      const section = deck?.sections.toSorted((a, b) => Math.min(9, b.x1 - b.x0) - Math.min(9, a.x1 - a.x0))[0];
      const start = section ? section.x1 - Math.min(1.6, (section.x1 - section.x0) / 4) : (deck?.doors[0] ?? 0);
      const aisle = deck?.free.find((box) => !box.passage && box.x0 < start && box.x1 > start);
      const y = aisle ? (aisle.y0 + aisle.y1) / 2 : 0;
      this.target = { x: start, y, z: 1.62 };
      this.goal = { yaw: Math.PI + (y > 0 ? -0.2 : 0.2), pitch: -0.1, fov: 56 };
    } else {
      this.deck = undefined;
      this.target = { x: 0, y: 0, z: 0 };
      this.goal = { yaw: -0.2, pitch: -0.2, fov: 72 };
    }
    if (jump || this.motion === 0) {
      this.body = { ...this.target };
      this.look = { yaw: this.goal.yaw, pitch: this.goal.pitch };
    }
  }

  /** Towards the middle of the window that is best to look through: a little ahead of the eyes. */
  private toWindow(left: boolean): number {
    if (!this.deck) return 1;
    const { panel, width } = SHELLS[this.deck.shell];
    const gap = panel / 2;
    const wanted = this.target.x + 0.2;
    const n = Math.round((this.deck.front - gap / 2 - wanted) / gap);
    const ahead = this.deck.front - gap / 2 - n * gap - this.target.x;
    const beside = width / 2 - Math.abs(this.target.y);
    return Math.atan2(beside, ahead) * (left ? 1 : -1);
  }

  /** Part of the picture is covered on the left, in pixels. What matters then moves to the right. */
  setAside(covered: number) {
    this.aside = covered;
  }

  /** `shades` from 0, which is open, to 1. */
  setLight(mood: Mood, shades: number, kind: ShadeKind) {
    this.mood = mood;
    this.closed.goal = shades;
    if (kind !== this.closed.kind) {
      this.closed.kind = kind;
      this.placeBlinds();
    }
    this.shadowAt.x = 1e9;
  }

  private async cabin(airline: string, layout: Layout, index: number) {
    const deck = layout.decks[index];
    if (!deck) throw new Error('There is no such deck');
    const [shell, seats, inShell, inSeats] = await Promise.all([parts(deck.shell), parts('seats'), lightOf(deck.shell), lightOf('seats')]);
    const colors = colorsOf(airline);
    const materials = materialsFor(colors, this.light, { screen: this.seatDisplay.texture });
    const group = new Group();
    const chunks: typeof this.chunks = [];
    const get = (from: Map<string, Shape>, name: string) => from.get(name) ?? [];

    // The shell, panel by panel. Behind galleys there are no windows.
    const { panel, height, twin, sill } = SHELLS[deck.shell];
    const window = SHELLS[deck.shell].window as number[];
    const count = Math.ceil((deck.front - deck.back) / panel);
    const places: Record<string, Copy[]> = { window: [], plain: [], door: [], floor: [], roof: [], bins: [] };
    const solid = deck.blocks.filter(({ kind }) => kind === 'galley' || kind === 'lavatory');
    for (let i = 0; i < count; i++) {
      const x = deck.front - (i + 0.5) * panel;
      const matrix = new Matrix4().makeTranslation(x, 0, 0);
      const covered = solid.some((block) => x > block.x0 - panel * 0.3 && x < block.x1 + panel * 0.3);
      const door = deck.doors.some((at) => Math.abs(at - x) < 0.1);
      places[door ? 'door' : covered ? 'plain' : 'window']?.push({ matrix, day: 1 });
      places.floor?.push({ matrix, day: 1 });
      const section = deck.sections.find((one) => x > one.x0 && x < one.x1);
      // First and Business have no bins over the middle.
      const open = !twin || door || !section || section.cabin === 'first' || (section.cabin === 'business' && section.across[0] === 1);
      places[open ? 'roof' : 'bins']?.push({ matrix, day: 1 });
    }
    for (const name of ['window', 'plain', 'door', 'floor', 'roof', 'bins'] as const) {
      const shape = get(shell, name);
      group.add(this.copies(shape, places[name] ?? [], materials));
      if (name === 'window' || name === 'plain' || name === 'door')
        group.add(this.copies(flipped(shape), places[name] ?? [], materials));
    }
    // Blinds hang from the top of the window, and are pulled down by stretching them.
    const blinds: InstancedMesh[] = [];
    const hang = (places.window ?? []).map(({ matrix }) => matrix.clone().setPosition(matrix.elements[12] ?? 0, sill + (window[1] ?? 0.3) / 2 + 0.02, 0));
    for (const shape of [get(shell, 'shade'), flipped(get(shell, 'shade'))])
      for (const child of this.copies(shape, hang.map((matrix) => ({ matrix, day: 1 })), materials).children) blinds.push(child as InstancedMesh);
    group.add(...blinds);

    const above = new Mesh(lining(deck.shell, deck.front, deck.back), materials('roof'));
    above.castShadow = true;
    group.add(above);
    const headers = new Set<string>();
    for (const block of deck.blocks) {
      const top = block.kind === 'end' ? height + 0.05 : topOf(block.kind, deck.shell);
      const mesh = new Mesh(blockShape(deck.shell, block, top), materials(block.kind === 'divider' ? 'hard' : 'bin'));
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.geometry.userData.own = true;
      group.add(mesh);
      this.furnish(group, block, seats, materials, deck.shell);
      // Over the aisles beside a kitchen or a lavatory the ceiling is lower.
      if (block.kind === 'galley' || block.kind === 'lavatory') {
        const key = `${block.x0.toFixed(1)} ${block.x1.toFixed(1)}`;
        if (headers.has(key)) continue;
        headers.add(key);
        const over = new Mesh(blockShape(deck.shell, { ...block, y0: -9, y1: 9 }, height + 0.12, Math.min(2.04, height - 0.12)), materials('roof'));
        over.castShadow = over.receiveShadow = true;
        over.geometry.userData.own = true;
        group.add(over);
      }
    }

    // Seats in groups of four rows. Far away, simpler ones do.
    const rows = [...new Set(deck.seats.map(({ row }) => row))];
    for (let i = 0; i < rows.length; i += 4) {
      const own = new Set(rows.slice(i, i + 4));
      const some = deck.seats.filter(({ row }) => own.has(row));
      const [near, far] = [new Group(), new Group()];
      for (const model of new Set(some.map((seat) => seat.model)))
        for (const mirrored of [false, true]) {
          const copies = some
            .filter((seat) => seat.model === model && (seat.model === 'pod' || seat.model === 'suite' ? seat.mirrored : false) === mirrored)
            .map((seat) => ({
              matrix: new Matrix4().makeTranslation(seat.x, 0, -seat.y).scale(new Vector3(1, 1, seat.wide)),
              day: dayAt(deck.shell, seat.y),
            }));
          if (!copies.length) continue;
          const side = (shape: Shape) => (mirrored ? flipped(shape) : shape);
          near.add(this.copies(side(get(seats, model)), copies, materials));
          far.add(this.copies(side(get(seats, `${model}_far`)), copies, materials));
        }
      // Armrests stand between the seats, and at both ends of a block.
      const arms = some.filter(({ model }) => model === 'economy').flatMap((seat) => [seat.y + 0.25 * seat.wide, seat.y - 0.25 * seat.wide].map((y) => ({ x: seat.x, y })));
      const single = [...new Map(arms.map((arm) => [`${arm.x.toFixed(2)} ${arm.y.toFixed(2)}`, arm])).values()];
      const placed = single.map(({ x, y }) => ({ matrix: new Matrix4().makeTranslation(x, 0, -y), day: dayAt(deck.shell, y) }));
      if (placed.length) {
        near.add(this.copies(get(seats, 'arm'), placed, materials));
        far.add(this.copies(get(seats, 'arm'), placed, materials));
      }
      group.add(near, far);
      chunks.push({ near, far, x: some.reduce((sum, { x }) => sum + x, 0) / some.length });
    }
    const ready = () => {
      this.light.shellLight.value = inShell;
      this.light.seatLight.value = inSeats;
      this.materials = materials;
      this.accent = new Color(colors.accent);
      this.chunks = chunks;
      this.blinds = blinds;
      this.blindPlaces = hang;
      this.closed.now = Math.min(0.999, this.closed.goal);
      this.placeBlinds();
      this.displays = { screen: this.seatDisplay };
    };
    return { group, ready };
  }

  /** Doors and kitchens on the fronts of the blocks. */
  private furnish(group: Group, block: Deck['blocks'][number], seats: Map<string, Shape>, materials: Materials, shell: ShellName) {
    if (block.kind === 'divider') return;
    const edge = SHELLS[shell].width / 2 - 0.35;
    const [y0, y1] = [Math.max(-edge, block.y0), Math.min(edge, block.y1)];
    const wide = y1 - y0;
    const x = block.facing > 0 ? block.x1 : block.x0;
    const put = (name: string, y: number, stretch: number) => {
      // The models look backward.
      const matrix = new Matrix4().makeTranslation(x, 0, -y);
      if (block.facing > 0) matrix.multiply(new Matrix4().makeRotationY(Math.PI));
      matrix.scale(new Vector3(1, Math.min(1, SHELLS[shell].height / 2.12), stretch));
      group.add(this.copies(seats.get(name) ?? [], [{ matrix, day: 0.6 }], materials));
    };
    if (block.kind === 'galley') {
      const units = Math.max(1, Math.round(wide));
      for (let i = 0; i < units; i++) put('galley', y0 + ((i + 0.5) * wide) / units, wide / units);
    } else if (block.kind === 'lavatory') put('lavatory', (y0 + y1) / 2, 1);
    else put('lavatory', 0, 1);
  }

  private async cockpit(aircraft: string) {
    const displays = cockpitDisplays();
    const screens = Object.fromEntries(Object.entries(displays).map(([name, { texture }]) => [name, texture]));
    const { group, materials, dispose } = await flightDeck(aircraft, this.light, screens);
    const ready = () => {
      this.materials = materials;
      this.accent = new Color('#ffd9a0');
      this.displays = displays;
      this.leave = dispose;
    };
    return { group, ready };
  }

  private copies(shape: Shape, places: Copy[], materials: Materials): Group {
    const group = new Group();
    if (!places.length) return group;
    const day = new InstancedBufferAttribute(new Float32Array(places.map((place) => place.day)), 1);
    for (const { geometry, name } of shape) {
      const own = geometry.clone();
      // Shares the points themselves, and only adds what differs per copy.
      for (const key of Object.keys(geometry.attributes)) own.setAttribute(key, geometry.getAttribute(key));
      own.setIndex(geometry.getIndex());
      own.setAttribute('daylight', day);
      const mesh = new InstancedMesh(own, materials(name), places.length);
      places.forEach(({ matrix }, i) => mesh.setMatrixAt(i, matrix));
      mesh.castShadow = name !== 'pane' && name !== 'glow';
      mesh.receiveShadow = name !== 'pane';
      if (name === 'pane') mesh.renderOrder = 5;
      group.add(mesh);
    }
    return group;
  }

  private placeBlinds() {
    const { now, kind } = this.closed;
    // A sheer shade is all the way down at one half. Then it turns dark.
    const down = kind === 'sheer' ? Math.min(1, now * 2) : now;
    const blind = this.materials?.('shade');
    if (blind) blind.opacity = kind === 'sheer' ? 0.72 + 0.28 * Math.max(0, now * 2 - 1) : 1;
    const pane = this.materials?.('pane');
    if (pane) {
      const tint = kind === 'tint' ? now : 0;
      pane.opacity = 0.05 + 0.92 * tint;
      pane.color.set('#dfe9f2').lerp(new Color('#03102a'), Math.min(1, tint * 2.5));
    }
    for (const mesh of this.blinds) {
      mesh.visible = kind !== 'tint' && now > 0.01;
      this.blindPlaces.forEach((place, i) => mesh.setMatrixAt(i, place.clone().scale(new Vector3(1, Math.max(0.02, down), 1))));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // Looking around and walking.

  drag(dx: number, dy: number) {
    const speed = (this.camera.fov / 62) * 0.0034;
    this.goal.yaw += dx * speed;
    this.goal.pitch = Math.max(-1.35, Math.min(1.3, this.goal.pitch + dy * speed));
    if (this.place?.kind === 'cockpit') this.goal.yaw = Math.max(-2.2, Math.min(2.2, this.goal.yaw));
  }

  zoomBy(share: number) {
    this.goal.fov = Math.max(24, Math.min(80, this.goal.fov * share));
  }

  private pressed = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if ((event.target as HTMLElement).closest?.('input, select, textarea, [role=grid], [role=radiogroup]')) return;
    const known = /^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(event.code);
    if (!known) return;
    this.keys.add(event.code);
    event.preventDefault();
  };
  private released = (event: KeyboardEvent) => this.keys.delete(event.code);
  private letGo = () => this.keys.clear();

  private move(seconds: number) {
    const on = (...codes: string[]) => (codes.some((code) => this.keys.has(code)) ? 1 : 0);
    const ahead = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
    const side = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
    const { place } = this;
    if (place?.kind === 'walk' && this.deck) {
      if (ahead || side) {
        const far = (Math.min(1, Math.hypot(ahead, side)) * 1.35 * seconds) / Math.max(1, Math.hypot(ahead, side));
        const [c, s] = [Math.cos(this.look.yaw), Math.sin(this.look.yaw)];
        const next = step(this.deck, this.target, (ahead * c + side * s) * far, (ahead * s - side * c) * far);
        const walked = Math.hypot(next.x - this.target.x, next.y - this.target.y);
        this.target.x = next.x;
        this.target.y = next.y;
        this.bob += walked * 4.4;
      }
      this.target.z = 1.62 + Math.sin(this.bob) * 0.012 * this.motion;
    } else if (place) {
      // Leaning over, as far as a neck and a belt allow.
      const home = place.kind === 'seat' ? eyeOf(place.seat) : { x: 0, y: 0, z: 0 };
      const [c, s] = [Math.cos(this.look.yaw), Math.sin(this.look.yaw)];
      const far = place.kind === 'cockpit' ? 0.14 : 0.2;
      this.target.x = home.x + (ahead * c + side * s) * far;
      this.target.y = home.y + (ahead * s - side * c) * far;
    }
  }

  /** The seat at this point of the picture. */
  pick(x: number, y: number): Seat | undefined {
    if (!this.deck || !this.layout) return undefined;
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(x * 2 - 1, 1 - y * 2), this.camera);
    let best: Seat | undefined;
    let least = 14;
    for (const seat of this.deck.seats) {
      const [deep, tall] = seat.model === 'economy' ? [0.3, 1.2] : [0.45, 1.3];
      const box = new Box3(new Vector3(seat.x - deep, 0.25, -seat.y - 0.24), new Vector3(seat.x + 0.28, tall, -seat.y + 0.24));
      const hit = ray.ray.intersectBox(box, new Vector3());
      const far = hit?.distanceTo(ray.ray.origin) ?? 99;
      if (far < least) [least, best] = [far, seat];
    }
    return best?.blocked ? undefined : best;
  }

  resize(width: number, height: number) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.quality.pixels));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
  }

  // Drawing.

  /** For the World: moves the eye on, draws the cabin, and says where the eye is. */
  readonly lead = (): Eye | undefined => {
    this.led = true;
    this.step(performance.now());
    if (!this.place) return undefined;
    const [f, up] = [new Vector3(), new Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion)];
    this.camera.getWorldDirection(f);
    const { x, y, z } = this.camera.position;
    const cockpit = this.place.kind === 'cockpit';
    const floor = this.deck?.floor ?? 0;
    return {
      at: cockpit ? [this.half - this.eyes.behind + x, 0.53 - z, this.eyes.above + y] : [x, -z, y + floor],
      to: [f.x, -f.z, f.y],
      up: [up.x, -up.z, up.y],
      fov: this.camera.fov,
      cockpit,
    };
  };

  private own = (now: number) => {
    if (this.gone) return;
    this.frame = requestAnimationFrame(this.own);
    if (this.led) {
      // As long as the World keeps asking, it sets the pace.
      if (now - this.drew < 200) return;
      this.led = false;
    }
    if (!document.hidden) this.step(now);
  };

  private step(now: number) {
    const seconds = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.drew = performance.now();
    if (!this.room || !this.materials) return;
    const { camera } = this;
    this.move(seconds);
    const ease = (from: number, to: number, speed: number) => from + (to - from) * (1 - Math.exp(-seconds * speed));
    for (const axis of ['x', 'y', 'z'] as const) this.body[axis] = ease(this.body[axis], this.target[axis], this.place?.kind === 'walk' ? 14 : 5);
    this.look.yaw = ease(this.look.yaw, this.goal.yaw, 13);
    this.look.pitch = ease(this.look.pitch, this.goal.pitch, 13);
    const fov = ease(camera.fov, this.goal.fov, 9);
    camera.fov = fov;
    const { clientWidth, clientHeight } = this.canvas;
    if (this.aside && !this.led) camera.setViewOffset(clientWidth, clientHeight, -this.aside / 2, 0, clientWidth, clientHeight);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.position.set(this.body.x, this.body.z, -this.body.y);
    const { yaw, pitch } = this.look;
    camera.lookAt(
      camera.position.x + Math.cos(yaw) * Math.cos(pitch),
      camera.position.y + Math.sin(pitch),
      camera.position.z - Math.sin(yaw) * Math.cos(pitch),
    );
    camera.updateMatrixWorld();

    const facts = this.facts();
    this.lightUp(facts, seconds);
    for (const { near, far, x } of this.chunks) {
      const close = Math.abs(x - camera.position.x) < this.quality.near;
      near.visible = close;
      far.visible = !close;
    }
    this.sky.visible = !this.led;
    this.sky.position.copy(camera.position);
    // The horizon tilts with the aircraft.
    this.sky.rotation.set((facts.roll * Math.PI) / 180, 0, (-facts.pitch * Math.PI) / 180);
    this.showDisplays(facts, now);
    if (!this.reflected) this.reflect();
    this.renderer.render(this.scene, camera);
  }

  /** The share of the daylight that the shades hold back. */
  private daylightKept(): number {
    const { now, kind } = this.closed;
    if (kind === 'sheer') return now <= 0.5 ? now * 0.9 : 0.45 + (now - 0.5) * 1.05;
    return now * (kind === 'tint' ? 0.93 : 0.97);
  }

  private lightUp(facts: Facts, seconds: number) {
    const sun = facts.sun ?? SUN_IN[this.mood];
    const wish = MOODS[facts.sun ? moodUnder(sun.height) : this.mood];
    const share = 1 - Math.exp(-seconds * 2.5);
    this.lamps.lamps += (wish.lamps - this.lamps.lamps) * share;
    this.lamps.mood += (wish.mood - this.lamps.mood) * share;
    this.lamps.screens += (wish.screens - this.lamps.screens) * share;
    this.lamps.lamp.lerp(new Color(wish.lamp), share);
    if (Math.abs(this.closed.now - this.closed.goal) > 0.002) {
      this.closed.now += (this.closed.goal - this.closed.now) * Math.min(1, seconds * (this.closed.kind === 'tint' ? 0.9 : 3.2));
      this.placeBlinds();
      this.shadowAt.x = 1e9;
    }
    const open = this.place?.kind === 'cockpit' ? 1 : 1 - this.daylightKept();
    this.light.lampLight.value.copy(this.lamps.lamp).multiplyScalar(this.lamps.lamps);
    const day = MathUtils.smoothstep(sun.height, -9, 14);
    const low = 1 - MathUtils.smoothstep(sun.height, 2, 22);
    this.light.dayLight.value.set('#dbe8ff').lerp(new Color('#ffbd86'), low * 0.6).multiplyScalar((0.006 + 0.40 * day) * open);
    (this.sky.material.uniforms.day as { value: number }).value = day;
    (this.sky.material.uniforms.low as { value: number }).value = low;
    this.light.moodLight.value.copy(this.accent).multiplyScalar(this.lamps.mood);
    const glow = this.materials?.('glow');
    const accent = this.materials?.('accent');
    if (glow) glow.emissive.copy(this.lamps.lamp).multiplyScalar(0.25 + this.lamps.lamps * 1.3).add(this.accent.clone().multiplyScalar(this.lamps.mood * 0.5));
    // Closed blinds are thin, and glow with the light behind them.
    const blind = this.materials?.('shade');
    if (blind) blind.emissive.set('#ffe6c4').multiplyScalar((this.closed.kind === 'sheer' ? 0.62 - 0.5 * Math.max(0, this.closed.now * 2 - 1) : 0.2) * (0.02 + 0.98 * day));
    if (accent) accent.emissive.copy(this.accent).multiplyScalar(0.35 + this.lamps.mood * 0.9);
    for (const name of Object.keys(this.displays)) {
      const material = this.materials?.(name);
      if (material) material.emissiveIntensity = 0.95 * this.lamps.screens;
    }

    // The same sun as over the landscape, while the aircraft turns under it.
    const rad = Math.PI / 180;
    const flat = Math.cos(sun.height * rad);
    const [east, north, up] = [Math.sin(sun.direction * rad) * flat, Math.cos(sun.direction * rad) * flat, Math.sin(sun.height * rad)];
    const [c, s] = [Math.cos(facts.heading * rad), Math.sin(facts.heading * rad)];
    const from = new Vector3(east * s + north * c, up, east * c - north * s).normalize();
    from.applyAxisAngle(new Vector3(0, 0, 1), -facts.pitch * rad).applyAxisAngle(new Vector3(1, 0, 0), -facts.roll * rad);
    const at = this.camera.position;
    const turned = from.angleTo(this.sunFrom) > 0.002;
    if (turned || at.distanceTo(this.shadowAt) > 0.8) {
      this.sunFrom.copy(from);
      this.shadowAt.copy(at);
      this.sun.target.position.copy(at);
      this.sun.position.copy(at).addScaledVector(from, 18);
      this.renderer.shadowMap.needsUpdate = true;
    }
    // Without shadows it would shine through the roof.
    this.sun.intensity = this.quality.shadow ? 7.5 * MathUtils.smoothstep(sun.height, -1.5, 14) : 0;
    this.sun.color.set('#fff4e2').lerp(new Color('#ff9a52'), low * 0.8);
  }

  private showDisplays(facts: Facts, now: number) {
    // Numbers change once a second, instruments more smoothly.
    const pause = this.place?.kind === 'cockpit' ? 90 : 500;
    for (const display of Object.values(this.displays)) {
      const key = display.texture.userData as { drawn?: number };
      if (key.drawn !== undefined && now - key.drawn < pause) continue;
      key.drawn = now;
      display.draw(facts);
    }
  }

  /** What shiny things mirror: the room itself, looked at once from the middle. */
  private reflect() {
    this.reflected = true;
    const target = new WebGLCubeRenderTarget(128, { type: HalfFloatType });
    const eye = new CubeCamera(0.1, 60, target);
    eye.position.copy(this.camera.position);
    const { visible } = this.sky;
    this.sky.visible = true;
    this.scene.environment = null;
    eye.update(this.renderer, this.scene);
    this.sky.visible = visible;
    const maker = new PMREMGenerator(this.renderer);
    this.reflection = maker.fromCubemap(target.texture);
    this.scene.environment = this.reflection.texture;
    maker.dispose();
    target.dispose();
  }

  get state() {
    return { shown: this.shown, place: this.place?.kind, eye: { ...this.body }, look: { ...this.look }, ...this.renderer.info.render, ...this.renderer.info.memory, programs: this.renderer.info.programs?.length };
  }

  /** Everything that belonged to the last room only. */
  private clear() {
    this.room?.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      if (part instanceof InstancedMesh) part.dispose();
      // The points themselves stay in `files`, and go to the graphics card again when they are needed.
      part.geometry.dispose();
      (part.material as MeshStandardMaterial).dispose();
    });
    for (const [name, display] of Object.entries(this.displays)) if (name !== 'screen') display.texture.dispose();
    this.leave?.();
    this.leave = undefined;
    this.reflection?.dispose();
    this.reflection = undefined;
    this.scene.environment = null;
    this.chunks = [];
    this.blinds = [];
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    window.removeEventListener('keydown', this.pressed);
    window.removeEventListener('keyup', this.released);
    window.removeEventListener('blur', this.letGo);
    this.clear();
    this.seatDisplay.texture.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
