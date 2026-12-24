import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const inModules = (path: string) => fileURLToPath(new URL(`./node_modules/${path}/`, import.meta.url));
const CESIUM = inModules('@cesium/engine/Build');
const DRACO = inModules('three/examples/jsm/libs/draco/gltf');
const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
};

/** Files that a library loads by itself, while running, from an address of their own. */
function libraryFiles(address: string, from: string, folders: string[]): Plugin {
  return {
    name: `files-${address}`,
    configureServer(server) {
      server.middlewares.use(`/${address}`, (request, response, next) => {
        const path = normalize((request.url ?? '').split('?')[0] ?? '').replace(/^[\\/]+/, '');
        const file = join(from, path);
        if (!folders.some((folder) => path.startsWith(folder)) || !statSync(file, { throwIfNoEntry: false })?.isFile())
          return next();
        response.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
        response.end(readFileSync(file));
      });
    },
    generateBundle() {
      for (const folder of folders)
        for (const name of readdirSync(join(from, folder), { recursive: true }) as string[]) {
          const file = join(from, folder, name);
          if (statSync(file).isFile())
            this.emitFile({
              type: 'asset',
              fileName: [address, folder, name.replaceAll('\\', '/')].filter(Boolean).join('/'),
              source: readFileSync(file),
            });
        }
    },
  };
}

/**
 * CesiumJS checks every argument of every calculation, thousands of times per frame. Its own
 * release builds leave those checks out, and so does this.
 */
function withoutChecks(): Plugin {
  const block = /\/\/>>includeStart\('debug', pragmas\.debug\);[\s\S]*?\/\/>>includeEnd\('debug'\);?/g;
  return {
    name: 'without-cesium-checks',
    apply: 'build',
    enforce: 'pre',
    transform: (code, id) =>
      id.includes('@cesium/engine/Source') && code.includes('includeStart')
        ? { code: code.replace(block, ''), map: null }
        : undefined,
  };
}

export default defineConfig({
  plugins: [
    react(),
    libraryFiles('cesium', CESIUM, ['Assets', 'ThirdParty', 'Workers']),
    libraryFiles('draco', DRACO, ['']),
    withoutChecks(),
  ],
  clearScreen: false,
  server: {
    host: 'localhost',
    port: 1430,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**', '**/crates/**', '**/target/**'] },
  },
  // CesiumJS is large, but loads from disk, and only when it is needed.
  build: { target: ['chrome120', 'safari16.4'], modulePreload: { polyfill: false }, chunkSizeWarningLimit: 5000 },
  worker: { format: 'es' },
  test: { include: ['src/**/*.test.ts'] },
});
