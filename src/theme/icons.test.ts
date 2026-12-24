import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ICON_GROUPS } from './icons';

test('the same icons are offered everywhere', () => {
  const offered = ICON_GROUPS.flatMap(({ icons }) => Object.keys(icons)).sort();
  const names = (folder: string) => readdirSync(folder).map((file) => file.replace(/\.\w+$/, '')).sort();
  expect(names('public/icons')).toEqual(offered);
  expect(names('src-tauri/icons/choices')).toEqual(offered);
  const list = /icons!\[\n([^\]]+)\]/.exec(readFileSync('src-tauri/src/icon.rs', 'utf8'))?.[1] ?? '';
  expect([...list.matchAll(/"(\w+)"/g)].map(([, name]) => name).sort()).toEqual(offered);
});
