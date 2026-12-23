// Keeps the midnight analysis of every day since 23 March 2021, to learn the model's mean error from. Slow on purpose: node tools/archive.mjs <folder> [MB/s]
import fs from 'node:fs'; import path from 'node:path'; import { fetchDay, save } from '../server/gfs.mjs';
const [dir, rate = 4.2] = process.argv.slice(2), first = Date.UTC(2021, 2, 23), last = Date.now() - 864e5, L = []; for (let t = first; t < last; t += 864e5) L.push(new Date(t).toISOString().slice(0, 10));
// the season that is about to come first
const now = process.argv[4] ? Date.parse(process.argv[4]) : Date.now(), season = d => { const t = Date.parse('2000' + d.slice(4)), n = Date.parse('2000' + new Date(now - 12 * 864e5).toISOString().slice(4, 10)); return ((t - n) / 864e5 + 732) % 366; }; L.sort((a, b) => Math.floor(season(a) / 10) - Math.floor(season(b) / 10) || (a < b ? -1 : 1));
let owed = 0, t0 = Date.now(), n = 0, bytes = 0; const slow = async b => { bytes += b; owed = Math.max(owed, Date.now()) + b / rate / 1048.576; const w = owed - Date.now(); if (w > 0) await new Promise(f => setTimeout(f, w)); };
const missing = []; fs.mkdirSync(dir, { recursive: true });
for (const d of L) { const f = path.join(dir, d + '-00.gfs'); if (fs.existsSync(f)) continue; let M = null; try { M = await fetchDay(d, 0, { slow }); } catch (e) { console.log(d, e.message); await new Promise(f => setTimeout(f, 20000)); continue; } if (!M) { missing.push(d); console.log(d, 'missing'); continue; } save(f, M); if (++n % 20 === 0) console.log(new Date().toISOString().slice(11, 19), d, n, 'days,', (bytes / 1e9).toFixed(2), 'GB,', (bytes / 1.048576 / (Date.now() - t0) / 1000).toFixed(2), 'MB/s'); }
console.log('done', n, 'missing', missing.join(' '));
