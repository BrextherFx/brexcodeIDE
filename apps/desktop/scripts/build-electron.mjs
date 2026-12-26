import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

await Promise.all([
  build({
    entryPoints: [path.join(root, 'src/main/index.ts')],
    outfile: path.join(root, 'dist-electron/main.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron', 'node:sqlite'],
    sourcemap: true,
  }),
  build({
    entryPoints: [path.join(root, 'src/preload/index.ts')],
    outfile: path.join(root, 'dist-electron/preload.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    sourcemap: true,
  }),
]);

console.log('[desktop] bundled main.cjs and preload.cjs');
