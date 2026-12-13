// SPDX-FileCopyrightText: 2026 The Hole contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// Shared by the benchmarks: summarises per-frame (or per-step) timings into one table row.

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** @param {{dt?:number, physics:number, draw?:number, awake:number}[]} frames */
export function summarise(frames) {
  const out = {
    physicsMean: mean(frames.map((f) => f.physics)),
    physicsP99: pct(frames.map((f) => f.physics), 99),
    physicsMax: Math.max(...frames.map((f) => f.physics)),
    awakeMean: mean(frames.map((f) => f.awake)),
    awakeMax: Math.max(...frames.map((f) => f.awake)),
  };
  if (frames[0]?.dt !== undefined) {
    const dts = frames.map((f) => f.dt);
    out.fps = 1000 / mean(dts);
    out.fps1Low = 1000 / pct(dts, 99);
    out.over20ms = dts.filter((d) => d > 20).length / dts.length;
    out.drawMean = mean(frames.map((f) => f.draw));
    out.physicsPerStep = mean(frames.map((f) => f.physics)) / mean(frames.map((f) => f.steps));
  }
  return out;
}

export function table(rows) {
  const cols = Object.keys(rows[0]);
  const fmt = (k, v) =>
    typeof v !== 'number'
      ? String(v)
      : k === 'over20ms' ? `${(v * 100).toFixed(1)}%` : Number.isInteger(v) ? String(v) : v.toFixed(k.startsWith('awake') || k.startsWith('fps') ? 0 : 2);
  const lines = [`| ${cols.join(' | ')} |`, `| ${cols.map(() => '---').join(' | ')} |`];
  for (const r of rows) lines.push(`| ${cols.map((k) => fmt(k, r[k])).join(' | ')} |`);
  return lines.join('\n');
}
