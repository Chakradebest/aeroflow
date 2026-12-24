import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const CESIUM = fileURLToPath(new URL('./node_modules/@cesium/engine/Build/', import.meta.url));
const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
};

/** CesiumJS loads its workers and pictures by itself, from /cesium. */
function cesiumFiles(): Plugin {
  const folders = ['Assets', 'ThirdParty', 'Workers'];
  return {
    name: 'cesium-files',
    configureServer(server) {
      server.middlewares.use('/cesium', (request, response, next) => {
        const path = normalize((request.url ?? '').split('?')[0] ?? '').replace(/^[\\/]+/, '');
        const file = join(CESIUM, path);
        if (!folders.some((folder) => path.startsWith(folder)) || !statSync(file, { throwIfNoEntry: false })?.isFile())
          return next();
        response.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
        response.end(readFileSync(file));
      });
    },
    generateBundle() {
      for (const folder of folders)
        for (const name of readdirSync(join(CESIUM, folder), { recursive: true }) as string[]) {
          const file = join(CESIUM, folder, name);
          if (statSync(file).isFile())
            this.emitFile({
              type: 'asset',
              fileName: `cesium/${folder}/${name.replaceAll('\\', '/')}`,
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
  plugins: [react(), cesiumFiles(), withoutChecks()],
  clearScreen: false,
  server: {
    host: 'localhost',
    port: 1430,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**', '**/crates/**', '**/target/**'] },
  },
  // CesiumJS is large, but loads from disk, and only when it is needed.
  build: { target: 'chrome120', modulePreload: { polyfill: false }, chunkSizeWarningLimit: 5000 },
  worker: { format: 'es' },
  test: { include: ['src/**/*.test.ts'] },
});
