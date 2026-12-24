/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { AIRCRAFT, fullName } from '../data/aircraft';
import { AIRLINES } from '../data/airlines';
import { paint, picturesOf } from './livery';
import { iconOf, lengthOf, modelOf } from './models';

test('every aircraft has a model, an icon and a length', () => {
  for (const aircraft of AIRCRAFT) {
    const name = modelOf(fullName(aircraft));
    expect(existsSync(`public/aircraft/${name}.glb`), name).toBe(true);
    expect(existsSync(`public${iconOf(fullName(aircraft))}`), name).toBe(true);
    expect(lengthOf(fullName(aircraft)), name).not.toBe(45);
  }
});

test('every aircraft that an airline flies has its colors', () => {
  for (const { code, fleet } of AIRLINES)
    for (const { aircraft } of fleet)
      for (const path of picturesOf(modelOf(aircraft), code)) {
        expect(path).toContain(`-${code.toLowerCase()}-`);
        expect(existsSync(`public${path}`), path).toBe(true);
      }
  expect(picturesOf('787-9', 'XX')[0]).toBe('/aircraft/paint/787-9-plain-hull.webp');
});

test('painting puts two pictures into a model and leaves its shape alone', () => {
  const bytes = (path: string) => {
    const file = readFileSync(path);
    return file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer;
  };
  const model = bytes('public/aircraft/787-9.glb');
  const [hull, parts] = picturesOf('787-9', 'KL').map((path) => bytes(`public${path}`)) as [ArrayBuffer, ArrayBuffer];
  const read = (data: Uint8Array) => {
    const view = new DataView(data.buffer, data.byteOffset);
    const length = view.getUint32(12, true);
    return { total: view.getUint32(8, true), json: JSON.parse(new TextDecoder().decode(data.slice(20, 20 + length))), rest: data.slice(28 + length) };
  };
  const [before, after, open] = [read(new Uint8Array(model)), read(paint(model, [hull, parts])), read(paint(model, [hull, parts], true))];
  expect(after.total % 4).toBe(0);
  expect(after.json.buffers[0].byteLength).toBe(after.rest.length);
  expect(after.rest.slice(0, before.rest.length)).toEqual(before.rest);
  const picture = (index: number) => {
    const { byteOffset, byteLength } = after.json.bufferViews[after.json.images[index].bufferView];
    return after.rest.slice(byteOffset, byteOffset + byteLength);
  };
  expect(picture(0)).toEqual(new Uint8Array(hull));
  expect(picture(1)).toEqual(new Uint8Array(parts));
  const wears = (name: string) => after.json.materials.find((m: { name: string }) => m.name === name).pbrMetallicRoughness.baseColorTexture;
  expect([wears('hull').index, wears('parts').index, wears('glass')]).toEqual([0, 1, undefined]);
  // Seen from inside, the hull is gone and the wings are not.
  const used = open.json.meshes.flatMap((mesh: { primitives: { material: number }[] }) => mesh.primitives.map(({ material }) => open.json.materials[material].name));
  expect(used).toContain('parts');
  expect(used).not.toContain('hull');
  expect(() => paint(new ArrayBuffer(64), [hull, parts])).toThrow();
});
