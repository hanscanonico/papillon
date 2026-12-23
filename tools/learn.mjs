// Learns what the model does wrong on average: for each of 24 seasons, runs it for a day from many midnights, looks at the next midnight, and keeps the mean difference.
// node tools/learn.mjs <states> <out> [seasons, e.g. 23,0,1 or all] [threads] [rounds] [last year used] [largest wave kept]
import fs from 'node:fs'; import path from 'node:path'; import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'; import { Air } from '../public/air.mjs'; import { readState } from './states.mjs'; import { openGround } from '../server/morning.mjs'; import { season, SEASONS, YEAR, TAU, DT } from '../public/world.mjs';
const WIDE = 9.5;
const far = (d, p) => { const x = Math.abs(season(d) - p - .5); return Math.min(x, SEASONS - x) * YEAR / SEASONS; }, next = d => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);
export const sizes = a => { const c = 2 * a.L * a.NS; return [c, c, c, c, 2 * a.NS]; };
/** sets the mean-error correction and the climate the temperature is held to */
export function correct(a, F, clim, tau = TAU) { sizes(a).forEach((n, i) => a.view(15 + i, n).set(F[i])); a.view(14, 2 * a.L * a.NS).set(clim); a.view(20, a.L).fill(1 / (tau * 86400)); }
/** keeps the wide part of a correction: the narrow part is mostly the noise of a hundred days */
export const KEEP = 31; export function soften(a, F, keep) { const { N, L } = a; let at = 0; for (const K of [L, L, L, L, 1]) for (let m = 0; m <= N; m++) for (let n = m; n <= N + 1; n++) { const x = (n / (keep + 1) - .7) / .3, f = keep >= N ? 1 : x <= 0 ? 1 : x >= 1 ? 0 : Math.cos(x * Math.PI / 2) ** 2; for (let k = 0; k < 2 * K; k++) F[at++] *= f; } }
if (process.argv[1] === import.meta.filename) {
  if (isMainThread) {
    const [src, out, which = 'all', threads = 8, rounds = 3, upto = 2100, keep = KEEP] = process.argv.slice(2), P = which === 'all' ? Array.from({ length: SEASONS }, (_, i) => i) : which.split(',').map(Number), all = fs.readdirSync(src).filter(f => f.endsWith('.state')).map(f => f.slice(0, 10)).sort(), have = new Set(all), a = await Air.open(fs.readFileSync(new URL('../public/air.wasm', import.meta.url))), N = sizes(a), T = N.reduce((s, n) => s + n), CL = 2 * a.L * a.NS; fs.mkdirSync(out, { recursive: true });
    const pool = Array.from({ length: +threads }, () => new Worker(import.meta.filename, { workerData: { src } })), idle = [...pool], wait = [];
    const run = m => new Promise((ok, no) => { const go = w => { w.once('message', r => { w.off('error', no); const n = wait.shift(); if (n) n(w); else idle.push(w); ok(r); }); w.once('error', no); w.postMessage(m); }; const w = idle.pop(); if (w) go(w); else wait.push(go); });
    await Promise.all(P.map(async p => {
      const D = all.filter(d => +d.slice(0, 4) <= +upto && have.has(next(d)) && +next(d).slice(0, 4) <= +upto && far(d, p) <= WIDE); const file = path.join(out, `season-${String(p).padStart(2, '0')}.f32`), wasm = new URL('../public/air.wasm', import.meta.url); let hoped = 0; for (let t = Date.UTC(2021, 2, 23); t < Date.now() - 2 * 864e5; t += 864e5) { const d = new Date(t).toISOString().slice(0, 10); if (+d.slice(0, 4) <= +upto && far(d, p) <= WIDE) hoped++; }
      if (D.length < 12 || which === 'all' && (D.length < hoped * .94 || fs.existsSync(file) && fs.statSync(file).mtimeMs > fs.statSync(wasm).mtimeMs)) return;
      const F = new Float32Array(new SharedArrayBuffer(4 * T)), clim = new Float32Array(new SharedArrayBuffer(4 * CL)); let told = `season ${p}: ${D.length} days `;
      { const s = new Float64Array(CL); for (const d of D) { const x = readState(a, path.join(src, d + '.state')).x[2]; for (let i = 0; i < CL; i++) s[i] += x[i]; } for (let i = 0; i < CL; i++) clim[i] = s[i] / D.length; }
      for (let r = 0; r <= +rounds; r++) { const R = await Promise.all(D.map(d => run({ d, n: next(d), F, clim }))), s = new Float64Array(T); let ez = 0, ep = 0, bz = 0; for (const x of R) { for (let i = 0; i < T; i++) s[i] += x.e[i]; ez += x.z ** 2; ep += x.p ** 2; bz += x.b; } told += ` | ${Math.sqrt(ez / D.length).toFixed(1)} m ${Math.sqrt(ep / D.length).toFixed(2)} hPa (${(bz / D.length).toFixed(1)})`; if (r < +rounds) { for (let i = 0; i < T; i++) F[i] += s[i] / D.length / 86400 * (r ? .8 : 1); soften(a, F, +keep); } }
      fs.writeFileSync(file, Buffer.concat([Buffer.from(Float32Array.from(F).buffer), Buffer.from(Float32Array.from(clim).buffer)])); console.log(told);
    })); for (const w of pool) w.terminate();
  } else {
    const { src } = workerData, a = await Air.open(fs.readFileSync(new URL('../public/air.wasm', import.meta.url))), { x, S } = a, N = sizes(a), T = N.reduce((s, n) => s + n), W = new Float64Array(S); openGround(a, fs.readFileSync(new URL('../public/ground.bin', import.meta.url))); let tot = 0; for (let i = 0; i < S; i++) tot += W[i] = Math.cos(a.lat[Math.floor(i / a.nlon)] * Math.PI / 180);
    parentPort.on('message', ({ d, n, F, clim }) => { const A = readState(a, path.join(src, d + '.state')), B = readState(a, path.join(src, n + '.state')); let at = 0; correct(a, N.map(k => F.subarray(at, at += k)), clim); a.ground.set(A.ground); a.state().forEach((v, i) => v.set(A.x[i])); x.set(0, DT); x.set(3, 1); x.set(4, 1); x.clear(); x.start(); x.step(86400 / DT - 1);
      const e = new Float32Array(T), st = a.state(); at = 0; st.forEach((v, i) => { for (let k = 0; k < N[i]; k++) e[at + k] = B.x[i][k] - v[k]; at += N[i]; }); let z = 0, p = 0, b = 0; const Z = a.report(7), Q = a.report(6); for (let i = 0; i < S; i++) { z += W[i] * (Z[i] - B.z[i]) ** 2; b += W[i] * (Z[i] - B.z[i]); p += W[i] * (Q[i] - B.p[i]) ** 2; } parentPort.postMessage({ e, z: Math.sqrt(z / tot), p: Math.sqrt(p / tot), b: b / tot }); });
  }
}
