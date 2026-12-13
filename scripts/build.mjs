// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// `npm run build`: writes dist/ (index.html and main.js), a static site to serve from anywhere.
import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const options = {
  entryPoints: ['src/app/main.js'],
  bundle: true,
  format: 'esm',
  target: 'safari16',
  logLevel: 'info',
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await mkdir('dist', { recursive: true });
  await build({ ...options, minify: true, outfile: 'dist/main.js', metafile: false });
  await copyFile('src/index.html', 'dist/index.html');
}
