/**
 * The flight decks: one per family of aircraft, from open models of the real ones (see ASSETS.md). Each comes
 * with a picture of its surfaces, and one of the light that Blender worked out: red is light from the windows,
 * green from the lamps, and blue how open a place is. The captain's eyes are at the origin.
 */
import {
  Box3,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
} from 'three';
import { loader } from '../aircraft/hangar';
import { modelOf } from '../aircraft/models';
import DECKS from './decks.json';
import type { Light } from './materials';

/** A family's flight deck. The A340 shares that of the A330, and the 767 that of the 757, as Airbus and Boeing meant. */
const FAMILIES: [RegExp, string][] = [
  [/^a31|^a32/, 'a320'], [/^a33|^a34/, 'a330'], [/^a35/, 'a350'], [/^a38/, 'a380'], [/^a22/, 'a220'], [/^atr/, 'atr'],
  [/^717/, '717'], [/^737-max/, '737max'], [/^737/, '737'], [/^747-8/, '7478'], [/^747/, '747'], [/^757|^767/, '757'],
  [/^777/, '777'], [/^787/, '787'],
];
export const deckOf = (aircraft: string) => FAMILIES.find(([name]) => name.test(modelOf(aircraft)))?.[1];

/** What someone who knows the type should know about its flight deck here. */
export function deckNote(aircraft: string): string {
  const model = modelOf(aircraft);
  if (model.startsWith('atr')) return 'This is the flight deck of an ATR 72-500. That of the 72-600 has larger screens.';
  if (model.startsWith('767')) return 'This is the flight deck of the 757, which Boeing made nearly the same.';
  if (model.startsWith('a34')) return 'This is the flight deck of the A330, which the A340 shares but for its four engines.';
  return 'The flight deck of this family, from an open FlightGear model.';
}

/** Where the captain's eyes are in the aircraft, in meters: behind its nose, and above its middle line. */
export function eyesIn(aircraft: string): { behind: number; above: number } {
  return (DECKS as Record<string, { behind: number; above: number }>)[modelOf(aircraft)] ?? { behind: 3.5, above: 0.7 };
}

const pictures = new TextureLoader();
const picture = async (path: string): Promise<Texture> => {
  const texture = await pictures.loadAsync(path);
  // As models in this format expect.
  texture.flipY = false;
  texture.anisotropy = 8;
  return texture;
};

function lit(material: MeshStandardMaterial, baked: Texture, light: Light) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, light, { baked: { value: baked } });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D baked;\nuniform vec3 lampLight, dayLight, moodLight;')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        vec3 layers = texture2D(baked, vMapUv).rgb;
        layers *= layers;
        vec3 worked = layers.r * dayLight * 14.0 + layers.g * lampLight * 0.7 + layers.b * (moodLight * 0.16 + dayLight * 0.5 + 0.012);
        irradiance = PI * worked;
        #if defined( USE_ENVMAP )
          radiance *= clamp(dot(worked, vec3(0.6)) * 1.6, 0.02, 0.8);
        #endif`);
  };
  material.customProgramCacheKey = () => 'deck';
}

export async function flightDeck(aircraft: string, light: Light, screens: Record<string, Texture>) {
  const name = deckOf(aircraft);
  if (!name) throw new Error(`There is no flight deck for ${aircraft}`);
  const [file, color, baked] = await Promise.all([
    loader.loadAsync(`/cabin/deck-${name}.glb`), picture(`/cabin/deck-${name}.webp`), picture(`/cabin/deck-${name}-light.webp`),
  ]);
  color.colorSpace = SRGBColorSpace;
  const made = new Map<string, MeshStandardMaterial>();
  const material = (kind: string): MeshStandardMaterial => {
    const known = made.get(kind);
    if (known) return known;
    const screen = screens[kind];
    const fresh = screen
      ? new MeshStandardMaterial({ color: '#050608', roughness: 0.12, emissive: '#ffffff', emissiveMap: screen })
      : new MeshStandardMaterial({ map: color, roughness: 0.62, side: DoubleSide, shadowSide: DoubleSide });
    if (!screen) {
      lit(fresh, baked, light);
      if (kind === 'film') Object.assign(fresh, { transparent: true, alphaTest: 0.04, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    }
    fresh.name = kind;
    made.set(kind, fresh);
    return fresh;
  };
  const group = new Group();
  const glass = new Box3();
  file.scene.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const kind = (part.material as MeshStandardMaterial).name;
    const mesh = new Mesh(part.geometry, material(kind));
    mesh.castShadow = kind === 'deck';
    mesh.receiveShadow = kind !== 'film';
    group.add(mesh);
    if (screens[kind]) glass.expandByObject(mesh);
  });
  // The dark inside of the panel, where the open model has holes around its screens and dials.
  const [deep, top, low] = [glass.max.x + 0.1, glass.max.y + 0.07, glass.min.y - 0.1];
  if (!glass.isEmpty()) {
    const back = new Mesh(new PlaneGeometry(glass.max.z - glass.min.z + 0.16, top - low), new MeshBasicMaterial({ color: '#07080a', side: DoubleSide }));
    back.position.set(deep, (top + low) / 2, (glass.max.z + glass.min.z) / 2);
    back.rotation.y = -Math.PI / 2;
    group.add(back);
  }
  const dispose = () => {
    color.dispose();
    baked.dispose();
  };
  return { group, materials: material, dispose };
}
