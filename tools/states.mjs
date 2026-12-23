// Turns the kept analyses into the model's own states: node tools/states.mjs <folder of .gfs> <folder of .state> [threads]
import fs from 'node:fs'; import path from 'node:path'; import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'; import { Air } from '../public/air.mjs'; import { load, Day } from '../server/gfs.mjs'; import { sea, begin, regrid } from '../server/begin.mjs'; import { openGround } from '../server/morning.mjs';
// one file: 5 arrays of coefficients, then the ground of that day (6 maps), then what to compare with: height of 500 hPa, pressure at sea level (hPa), temperature at 2 m, wind at 10 m, cloud (%)
export const readState = (air, f) => { const b = fs.readFileSync(f), a = new Float32Array(b.buffer, b.byteOffset, b.length / 4), c = 2 * air.L * air.NS, S = air.S; let at = 0; const take = n => a.subarray(at, at += n); const x = [c, c, c, c, 2 * air.NS].map(take), ground = take(air.NB * S), [z, p, t2, w10, cl] = [S, S, S, S, S].map(take); return { x, ground, z, p, t2, w10, cl }; };
if (process.argv[1] === import.meta.filename) {
  if (isMainThread) {
    const [src, dst, n = 6] = process.argv.slice(2); fs.mkdirSync(dst, { recursive: true }); const L = fs.readdirSync(src).filter(f => f.endsWith('.gfs')).map(f => f.slice(0, 10)).filter(d => !fs.existsSync(path.join(dst, d + '.state'))).sort(); let k = 0, done = 0; const t0 = Date.now();
    await Promise.all(Array.from({ length: Math.min(+n, L.length) }, () => new Promise((ok, no) => { const w = new Worker(import.meta.filename, { workerData: { src, dst } }); const next = () => k < L.length ? w.postMessage(L[k++]) : w.terminate().then(ok); w.on('message', () => { done++; next(); }); w.on('error', no); next(); }))); console.log(done, 'states in', ((Date.now() - t0) / 1000).toFixed(0), 's');
  } else {
    const { src, dst } = workerData, a = await Air.open(fs.readFileSync(new URL('../public/air.wasm', import.meta.url))); let M = null;
    parentPort.on('message', d => { try { const D = new Day(load(path.join(src, d + '-00.gfs'))); M ??= openGround(a, fs.readFileSync(new URL('../public/ground.bin', import.meta.url))); sea(a, D, M); begin(a, D, M); const u = regrid(a, D.get('UGRD:10 m above ground')), v = regrid(a, D.get('VGRD:10 m above ground'));
      const out = [...a.state(), a.ground, regrid(a, D.get('HGT:500 mb')), regrid(a, D.get('PRMSL:mean sea level')).map(v => v / 100), regrid(a, D.get('TMP:2 m above ground')), u.map((x, i) => Math.hypot(x, v[i])), regrid(a, D.get('TCDC:entire atmosphere'))].map(x => Buffer.from(Float32Array.from(x).buffer)); const f = path.join(dst, d + '.state'); fs.writeFileSync(f + '.part', Buffer.concat(out)); fs.renameSync(f + '.part', f); } catch (e) { console.log(d, e.message); } parentPort.postMessage(d); });
  }
}
