/**
 * Materials that are lit by what Blender worked out. Every spot of a model has three numbers in a picture: how much
 * light it gets from the cabin's lamps, from the windows, and from the mood lighting, each path traced with
 * all its reflections. Shapes that are made here have them at their corners instead. The shader mixes them, so the light can change without working it out again. Direct
 * sunlight is added live, with shadows, because it moves.
 */
import {
  CanvasTexture,
  Color,
  DoubleSide,
  FrontSide,
  type IUniform,
  MeshStandardMaterial,
  RepeatWrapping,
  type Texture,
} from 'three';
import type { Colors } from './look';

export interface Light {
  [name: string]: IUniform;
  lampLight: { value: Color };
  dayLight: { value: Color };
  moodLight: { value: Color };
  /** Where the light of the shell and of the seats is kept. */
  shellLight: { value: Texture | null };
  seatLight: { value: Texture | null };
}

/** What "1" stands for in each layer. As SCALES in tools/blender/solid.py. */
const LAYERS = 'vec3(1.0, 10.0, 0.6)';

function lit(material: MeshStandardMaterial, light: Light): MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, light);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 baked;\n#ifdef USE_INSTANCING\nattribute float daylight;\n#endif\nvarying vec3 vBaked;\nvarying float vDay;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBaked = baked;
        #ifdef USE_INSTANCING
          vDay = daylight;
        #else
          vDay = 1.0;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBaked;\nvarying float vDay;\nuniform vec3 lampLight, dayLight, moodLight;\nuniform sampler2D shellLight, seatLight;')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        // The third number says where the light is: at the corners, or in one of the pictures at the first two.
        vec3 inShell = texture2D(shellLight, vBaked.xy).rgb;
        vec3 inSeat = texture2D(seatLight, vBaked.xy).rgb;
        vec3 layers = vBaked.z < 1.5 ? vBaked : vBaked.z < 2.5 ? inShell : inSeat;
        layers *= layers * ${LAYERS};
        // Right beside a window an eye adapts, where a camera would only see white.
        vec3 day = layers.g * vDay * dayLight;
        day /= 1.0 + 0.62 * max(day.r, max(day.g, day.b));
        vec3 worked = layers.r * lampLight + day + layers.b * moodLight;
        // This is all the diffuse light there is, so it replaces what Three.js estimated. Mirrored light
        // is dimmer where little light arrives.
        // A camera sees corners darker than eyes do.
        float much = dot(worked, vec3(0.3, 0.6, 0.1));
        irradiance = PI * worked * mix(0.84, 1.05, smoothstep(0.0, 0.6, much));
        #if defined( USE_ENVMAP )
          radiance *= clamp(dot(worked, vec3(0.6)) * 2.2, 0.02, 1.0);
        #endif`);
  };
  material.customProgramCacheKey = () => 'cabin';
  return material;
}

/** A tile of cloth or leather: how its surface stands up, in 256 × 256. Made here, not photographed. */
function surface(kind: 'cloth' | 'leather' | 'carpet' | 'wood'): Texture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
  const image = pen.createImageData(size, size);
  let seed = 7;
  const chance = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // Noise that repeats at the edges.
  const layer = (cells: number) => {
    const values = Array.from({ length: cells * cells }, chance);
    return (x: number, y: number) => {
      const [u, v] = [(x / size) * cells, (y / size) * cells];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const s = (t: number) => t * t * (3 - 2 * t);
      const at = (a: number, b: number) => values[((b + cells) % cells) * cells + ((a + cells) % cells)] ?? 0;
      const [a, b] = [s(u - i), s(v - j)];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const [fine, middle, broad] = [layer(128), layer(48), layer(9)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let v = 0;
      if (kind === 'cloth') {
        const [a, b] = [Math.sin((x / size) * Math.PI * 64), Math.sin((y / size) * Math.PI * 64)];
        const over = (Math.floor((x / size) * 32) + Math.floor((y / size) * 32)) % 2;
        v = 0.55 + 0.3 * (over ? Math.abs(a) : Math.abs(b)) + 0.15 * (fine(x, y) - 0.5);
      } else if (kind === 'leather') v = 0.62 + 0.34 * Math.abs(middle(x, y) - 0.5) * 2 + 0.1 * (fine(x, y) - 0.5);
      else if (kind === 'carpet') v = 0.4 + 0.45 * fine(x, y) + 0.2 * middle(x, y);
      else v = 0.5 + 0.35 * Math.sin((broad(x, y * 0.25) * 9 + y / 22) * 3) * 0.5 + 0.2 * fine(x * 0.1, y);
      image.data.set([v * 255, v * 255, v * 255, 255], (y * size + x) * 4);
    }
  pen.putImageData(image, 0, 0);
  const made = new CanvasTexture(canvas);
  made.wrapS = made.wrapT = RepeatWrapping;
  made.anisotropy = 8;
  const often = { cloth: 5, leather: 6, carpet: 3, wood: 1.6 }[kind];
  made.repeat.set(often, often);
  return made;
}

const surfaces = new Map<string, Texture>();
const tile = (kind: 'cloth' | 'leather' | 'carpet' | 'wood') => {
  const known = surfaces.get(kind) ?? surface(kind);
  surfaces.set(kind, known);
  return known;
};

export type Materials = (name: string) => MeshStandardMaterial;

export function materialsFor(colors: Colors, light: Light, screens: Record<string, Texture>): Materials {
  const made = new Map<string, MeshStandardMaterial>();
  const plain = (color: string, roughness: number, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
  const covered = (color: string, roughness: number, kind: Parameters<typeof tile>[0], bumpScale: number) => {
    const material = plain(color, roughness);
    material.bumpMap = tile(kind);
    material.bumpScale = bumpScale;
    material.map = null;
    return material;
  };
  const make = (name: string): MeshStandardMaterial => {
    const screen = screens[name];
    if (screen) {
      const material = plain('#050608', 0.12);
      material.emissive = new Color('#ffffff');
      material.emissiveMap = screen;
      material.emissiveIntensity = 0.9;
      return material;
    }
    switch (name) {
      case 'seat': return covered(colors.seat, 0.9, 'cloth', 0.8);
      case 'head': return covered(colors.head, 0.5, 'leather', 0.22);
      case 'floor': return covered(colors.floor, 1, 'carpet', 2.2);
      case 'wood': return covered(colors.wood, 0.32, 'wood', 0.12);
      case 'belt': return covered('#23262b', 0.8, 'cloth', 1);
      // Panels of plastic have a fine grain, and are never quite white.
      case 'wall': return covered('#dedbd4', 0.55, 'leather', 0.05);
      case 'bin': return covered('#e2dfd8', 0.36, 'leather', 0.03);
      case 'roof': return covered('#e0ddd6', 0.7, 'leather', 0.04);
      // Cloth on the lower part of the wall, a shade of the floor.
      case 'dado': return covered(`#${new Color(colors.floor).lerp(new Color('#a9a59d'), 0.72).getHexString()}`, 0.95, 'carpet', 0.7);
      case 'trim': return plain('#9b9fa3', 0.45);
      case 'hard': return plain('#a7a9ab', 0.42);
      case 'metal': return plain('#c9ccd0', 0.3, 0.45);
      case 'dark': return plain('#101215', 0.4);
      case 'sign': return plain('#dcdedf', 0.5);
      // Seen from both sides: from the seats, and by the sun outside.
      case 'shade': return Object.assign(covered('#cfcdc6', 0.7, 'leather', 0.3), { transparent: true });
      case 'glow': case 'accent': {
        const material = plain('#ffffff', 0.6);
        material.emissive = new Color('#ffffff');
        return material;
      }
      case 'pane': {
        const material = plain('#dfe9f2', 0.04);
        material.transparent = true;
        material.opacity = 0.05;
        material.depthWrite = false;
        return material;
      }
      default: return plain('#888888', 0.6);
    }
  };
  return (name) => {
    const known = made.get(name);
    if (known) return known;
    const material = lit(make(name), light);
    material.name = name;
    material.side = name === 'shade' ? DoubleSide : FrontSide;
    // The sun has to be stopped by walls that are only drawn from the inside.
    material.shadowSide = DoubleSide;
    made.set(name, material);
    return material;
  };
}
