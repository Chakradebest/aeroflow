// Turns the drawings in public/icons into src-tauri/icons/choices/*.ico, and the first one into the app's own icon.
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scratch = mkdtempSync(join(tmpdir(), 'aeroflow-icons-'));
const make = (id) => {
  const out = join(scratch, id);
  execSync(`npx tauri icon "public/icons/${id}.svg" -o "${out}"`, { stdio: 'pipe' });
  return out;
};
mkdirSync('src-tauri/icons/choices', { recursive: true });
for (const file of readdirSync('public/icons')) {
  const id = file.replace('.svg', '');
  const made = make(id);
  cpSync(join(made, 'icon.ico'), `src-tauri/icons/choices/${id}.ico`);
  if (id !== 'window') continue;
  for (const name of ['32x32.png', '128x128.png', '128x128@2x.png', 'icon.png', 'icon.icns', 'icon.ico']) cpSync(join(made, name), `src-tauri/icons/${name}`);
  cpSync('public/icons/window.svg', 'src-tauri/icons/icon.svg');
}
