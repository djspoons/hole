// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// `npm run bench-browser`: opens the page in Playwright's Chromium with the Autopilot on, at several Block counts,
// and prints the frame rate, how long physics and drawing took each frame, and how many Blocks were awake.
//
//   --counts 250,1000,4000   which Block counts
//   --seconds 20             how long to measure each, after a 3 s warm-up
//   --headed                 show the window (a real GPU, where the machine has one)
//   --dpr 2                  drawing resolution passed as ?dpr=
//   --query ground=hills     more of the page's address settings, e.g. ground=bowl&shapes=boxes
//
// Headless Chromium on a machine with no GPU draws WebGL in software (SwiftShader), so the draw times it reports
// are far worse than a real device's. The physics times are real CPU times, on this machine's CPU.

import { chromium } from 'playwright';
import { context } from 'esbuild';
import { options } from './build.mjs';
import { summarise, table } from './bench-summary.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i < 0 ? d : process.argv[i + 1];
};
const counts = arg('counts', '250,500,1000,2000,4000').split(',').map(Number);
const seconds = Number(arg('seconds', 20));
const dpr = Number(arg('dpr', 1));
const headed = process.argv.includes('--headed');
const query = arg('query', '');

const ctx = await context({ ...options, outfile: 'src/main.js', logLevel: 'error' });
const { port } = await ctx.serve({ servedir: 'src', port: 0, host: '127.0.0.1' });
const browser = await chromium.launch({ headless: !headed, args: ['--enable-unsafe-swiftshader', '--disable-gpu-vsync'] });
const page = await browser.newPage({ viewport: { width: 1180, height: 820 } });
page.on('pageerror', (e) => console.error('page error:', e.message));
const gl = await (async () => {
  await page.goto(`http://127.0.0.1:${port}/?blocks=10`);
  return page.evaluate(() => {
    const g = document.createElement('canvas').getContext('webgl2');
    const d = g.getExtension('WEBGL_debug_renderer_info');
    return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
  });
})();
console.log(`Chromium ${browser.version()}, WebGL renderer: ${gl}, ${seconds} s per count, dpr ${dpr}\n`);

const rows = [];
for (const n of counts) {
  await page.goto(`http://127.0.0.1:${port}/?blocks=${n}&auto=1&dpr=${dpr}&${query}`);
  await page.waitForFunction(() => window.holeStats?.frames.length > 10, null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.holeStats.reset());
  await page.waitForTimeout(seconds * 1000);
  const frames = await page.evaluate(() => window.holeStats.frames);
  rows.push({ n, ...summarise(frames) });
}
console.log(table(rows));
await browser.close();
await ctx.dispose();
