// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// `npm run dev`: serves src/index.html on http://localhost:8083 with src/app/main.js bundled as main.js beside it,
// rebuilt on every reload.
import { context } from 'esbuild';
import { options } from './build.mjs';

const port = Number(process.env.PORT ?? 8083);
const ctx = await context({ ...options, sourcemap: true, outfile: 'src/main.js' });
await ctx.serve({ servedir: 'src', port, host: '0.0.0.0' });
console.log(`http://localhost:${port}/`);
