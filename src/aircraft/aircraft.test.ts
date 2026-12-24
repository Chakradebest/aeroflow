/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { AIRCRAFT, fullName } from '../data/aircraft';
import { AIRLINES } from '../data/airlines';
import { LIVERIES, liveryOf, paint } from './livery';
import { iconOf, lengthOf, modelOf } from './models';

test('every aircraft has a model, an icon and a length', () => {
  for (const aircraft of AIRCRAFT) {
    const name = modelOf(fullName(aircraft));
    expect(existsSync(`public/aircraft/${name}.glb`), name).toBe(true);
    expect(existsSync(`public${iconOf(fullName(aircraft))}`), name).toBe(true);
    expect(lengthOf(fullName(aircraft)), name).not.toBe(45);
  }
});

test('every airline has its colors', () => {
  for (const { code } of AIRLINES) expect(LIVERIES[code], code).toBeDefined();
});

test('painting changes colors and nothing else', () => {
  const file = readFileSync('public/aircraft/787-9.glb');
  const model = file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer;
  const read = (data: Uint8Array) => {
    const view = new DataView(data.buffer, data.byteOffset);
    const length = view.getUint32(12, true);
    return { total: view.getUint32(8, true), json: JSON.parse(new TextDecoder().decode(data.slice(20, 20 + length))), rest: data.slice(20 + length) };
  };
  const [before, after] = [read(new Uint8Array(model)), read(paint(model, liveryOf('KL')))];
  expect(after.total).toBe(20 + JSON.stringify(after.json).length + after.rest.length + ((4 - (JSON.stringify(after.json).length % 4)) % 4));
  expect(after.rest).toEqual(before.rest);
  const color = (found: typeof before, name: string) =>
    found.json.materials.find((m: { name: string }) => m.name === name).pbrMetallicRoughness.baseColorFactor;
  expect(color(after, 'top')).not.toEqual(color(before, 'top'));
  expect(color(after, 'glass')).toEqual(color(before, 'glass'));
  expect(() => paint(new ArrayBuffer(64), liveryOf('KL'))).toThrow();
});
