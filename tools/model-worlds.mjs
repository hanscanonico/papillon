// Long worlds from past midnights, day by day, to know the model's own habits (tools/model-climate.mjs reads them). It can be stopped and started again: a world already there is not run twice.
// node tools/model-worlds.mjs <states> <out folder> [days between starts] [first start, in days] [threads]
import fs from 'node:fs'; import path from 'node:path'; import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { Air } from '../public/air.mjs'; import { World, Diary, plus } from '../public/world.mjs'; import { readBox, packWaves, writeBox } from '../public/pack.mjs'; import { readState } from './states.mjs'; import { seasonBox, here } from '../server/night.mjs'; import { MODEL } from '../server/model.mjs';
const NAMES = ['z', 'd', 't', 'q', 'p']; export const DAYS = 35;
/** a past midnight as a start box */
export function pastStart(air, file, day, land) { const s = readState(air, file), { N, L, S } = air, parts = {}; s.x.forEach((a, i) => { const w = packWaves(a, N, i < 4 ? L : 1); parts[NAMES[i] + 's'] = w.s; parts[NAMES[i]] = w.w; }); parts.sst = Int16Array.from({ length: S }, (_, i) => Math.round((s.ground[S + i] - 280) * 200)); parts.ice = Uint8Array.from({ length: S }, (_, i) => Math.round(s.ground[5 * S + i] * 250)); parts.soil = Uint8Array.from({ length: S }, (_, i) => land[i] > 0 ? Math.round(Math.min(1, s.ground[3 * S + i] / (land[i] / 250)) * 250) : 0); return readBox(writeBox({ what: 'start', day }, parts)); }
if (process.argv[1] === import.meta.filename) {
  if (isMainThread) {
    const [src, out, every = 9, first = 0, threads = 4] = process.argv.slice(2), dir = path.join(out, MODEL), all = fs.readdirSync(src).filter(f => f.endsWith('.state')).map(f => f.slice(0, 10)).sort(), have = new Set(all), jobs = []; fs.mkdirSync(dir, { recursive: true });
    for (let d = plus(all[0], +first); d <= all.at(-1); d = plus(d, +every)) if (have.has(d) && !fs.existsSync(path.join(dir, d + '.bin'))) jobs.push(d); const n = jobs.length, t0 = Date.now(); let done = 0; console.log(n, 'worlds of', DAYS, 'days to run in', dir);
    await Promise.all(Array.from({ length: Math.min(+threads, n) }, () => new Promise((ok, no) => { const w = new Worker(import.meta.filename, { workerData: { src, dir } }), next = () => { const d = jobs.shift(); if (d) w.postMessage(d); else w.terminate().then(ok); }; w.on('message', bad => { if (bad) console.log('a world broke:', bad); if (++done % 10 === 0 || done === n) console.log(done, 'of', n, ((Date.now() - t0) / 1000).toFixed(0), 's'); next(); }); w.on('error', no); next(); })));
  } else {
    const { src, dir } = workerData, air = await Air.open(fs.readFileSync(here('air.wasm'))), ground = readBox(fs.readFileSync(here('ground.bin')));
    // [day][square][temperature, rain, wind, cloud]; a world that breaks is kept up to there, the rest at zero
    parentPort.on('message', d => { const w = new World(air, ground, pastStart(air, path.join(src, d + '.state'), d, ground.parts.land), seasonBox), diary = new Diary(air.S), o = new Uint8Array(4 * air.S * DAYS), f = path.join(dir, d + '.bin'); let bad = ''; w.begin(null); for (let k = 0; k < DAYS && !bad; k++) { let f; do f = w.frame(); while (!diary.add(f)); for (let i = 0; i < air.S; i += 97) if (!(f.sea[i] > 800)) bad = `${d}, day ${k}`; if (!bad) o.set(diary.close(), 4 * air.S * k); } fs.writeFileSync(f + '.part', o); fs.renameSync(f + '.part', f); parentPort.postMessage(bad); });
  }
}
