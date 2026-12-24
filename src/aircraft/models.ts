import { Cache } from '../world/tiles';
import { paint, picturesOf } from './livery';
import { spotsOf } from './skin';

/** Types that look the same from outside share a model. As in tools/aircraft/paint.py. */
const SAME: Record<string, string> = {
  'A321-100': 'A321-200',
  A321XLR: 'A321neo',
  'A350-900ULR': 'A350-900',
  '737-900ER': '737-900',
};

/** "Boeing 787-9" and "787-9" both give "787-9". */
export function modelOf(aircraft: string): string {
  const variant = aircraft.replace(/^(Airbus|Boeing) /, '');
  return (SAME[variant] ?? variant).toLowerCase().replaceAll(' ', '-');
}

/** From above, nose up, rendered from the model itself. */
export const iconOf = (aircraft: string) => `/aircraft/${modelOf(aircraft)}.png`;

const files = new Cache<ArrayBuffer>(12, async (path) => {
  const answer = await fetch(path);
  if (!answer.ok) throw new Error(`${path} is missing`);
  return answer.arrayBuffer();
});

export async function paintedModel(aircraft: string, airline: string, open = false) {
  const name = modelOf(aircraft);
  const [hull, parts] = picturesOf(name, airline);
  const [model, ...pictures] = await Promise.all([files.get(`/aircraft/${name}.glb`), files.get(hull), files.get(parts)]);
  // The fan of the open 737 MAX has gaps between its blades. 2 stands for one that has to be replaced.
  const engines = spotsOf(name).engines.map((engine) => (name.startsWith('737-max') ? engine.with(6, 2) : engine));
  return paint(model, pictures, open, engines.filter(([, , , , , pipe, fan]) => pipe === 0 || fan !== 1));
}

/** Length in meters, for placing cameras. Published figures. */
const LENGTHS: Record<string, number> = {
  'a220-100': 35, 'a220-300': 38.7, 'a318-100': 31.4, 'a319-100': 33.8, 'a320-200': 37.6,
  'a321-200': 44.5, a320neo: 37.6, a321neo: 44.5, 'a330-200': 58.8, 'a330-300': 63.7,
  'a330-900': 63.7, 'a340-300': 63.7, 'a350-900': 66.8, 'a350-1000': 73.8, 'a380-800': 72.7,
  '717-200': 37.8, '737-700': 33.6, '737-800': 39.5, '737-900': 42.1, '737-max-8': 39.5,
  '737-max-9': 42.2, '747-400': 70.7, '747-8i': 76.3, '757-200': 47.3, '757-300': 54.4,
  '767-300er': 54.9, '767-400er': 61.4, '777-200er': 63.7, '777-200lr': 63.7, '777-300er': 73.9,
  '787-8': 56.7, '787-9': 62.8, '787-10': 68.3, 'atr-72-600': 27.2,
};
export const lengthOf = (aircraft: string) => LENGTHS[modelOf(aircraft)] ?? 45;
