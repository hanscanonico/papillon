// Fetches one analysis of the atmosphere made by the American weather service (NOAA GFS, public domain), field by field.
import fs from 'node:fs'; import path from 'node:path'; import { decode } from './grib.mjs';
export const LEVELS = [10, 20, 30, 50, 70, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950, 1000];
/** what a start needs: the air, from the analysis; the ground, the sea and the skin of the air, from the forecast for hour 0 */
export const WANT = { anl: [...LEVELS.flatMap(p => ['TMP', 'UGRD', 'VGRD', ...p >= 150 ? ['SPFH'] : []].map(n => `${n}:${p} mb`)), 'HGT:500 mb', 'PRES:surface', 'HGT:surface', 'PRMSL:mean sea level'], f000: ['TMP:surface', 'ICEC:surface', 'LAND:surface', 'SOILW:0-0.1 m below ground', 'TMP:2 m above ground', 'UGRD:10 m above ground', 'VGRD:10 m above ground', 'TCDC:entire atmosphere'] };
const BASE = 'https://noaa-gfs-bdp-pds.s3.amazonaws.com', wait = ms => new Promise(f => setTimeout(f, ms));
export const url = (day, hour, kind = 'anl') => `${BASE}/gfs.${day.replaceAll('-', '')}/${String(hour).padStart(2, '0')}/atmos/gfs.t${String(hour).padStart(2, '0')}z.pgrb2.1p00.${kind}`;
/** null when it does not exist; tries again when the line is bad */
async function get(u, range) { for (let k = 0; ; k++) { try { const r = await fetch(u, { headers: range ? { range } : {}, signal: AbortSignal.timeout(60000) }); if (r.status === 404 || r.status === 403) { await r.body?.cancel(); return null; } if (!r.ok) throw new Error(r.status + ' ' + u); return new Uint8Array(await r.arrayBuffer()); } catch (e) { if (k > 4) throw e; await wait(1500 * 2 ** k); } } }
/** @returns {Promise<Map<string, Uint8Array> | null>} the raw messages by name, or null if this analysis is not there (yet) */
export async function fetchDay(day, hour = 0, { want = WANT, together = 8, slow = null } = {}) {
  const jobs = [], out = new Map();
  for (const [kind, names] of Object.entries(want)) {
    const u = url(day, hour, kind), ix = await get(u + '.idx'); if (!ix) return null; const rows = new TextDecoder().decode(ix).trim().split('\n').map(l => l.split(':')), at = new Map(); rows.forEach((l, i) => { const k = l[3] + ':' + l[4]; if (!at.has(k)) at.set(k, i); });
    const L = names.map(n => { const i = at.get(n); if (i == null) throw new Error(`no ${n} in ${u}`); return [n, +rows[i][1], rows[i + 1] ? +rows[i + 1][1] : null]; }).sort((a, b) => a[1] - b[1]);
    for (const [n, a, b] of L) { const j = jobs.at(-1); if (j && j.u === u && j.b === a && j.L.length < 6) { j.L.push([n, a, b]); j.b = b; } else jobs.push({ u, a, b, L: [[n, a, b]] }); }
  }
  const work = async () => { for (let j; (j = jobs.shift());) { const x = await get(j.u, `bytes=${j.a}-${j.b == null ? '' : j.b - 1}`); if (!x) throw new Error('lost ' + j.u); for (const [n, a, b] of j.L) out.set(n, x.subarray(a - j.a, b == null ? x.length : b - j.a)); if (slow) await slow(x.length); } };
  await Promise.all(Array.from({ length: together }, work)); return out;
}
/** one day in one file: a line of JSON that says where each message is, then the messages */
export function save(file, M) { let at = 0; const ix = {}; for (const [n, b] of M) { ix[n] = [at, b.length]; at += b.length; } const h = Buffer.from(JSON.stringify(ix) + '\n'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.part', Buffer.concat([h, ...M.values()])); fs.renameSync(file + '.part', file); }
export function load(file) { const b = fs.readFileSync(file), e = b.indexOf(10), ix = JSON.parse(b.subarray(0, e).toString()); return new Map(Object.entries(ix).map(([n, [a, l]]) => [n, new Uint8Array(b.buffer, b.byteOffset + e + 1 + a, l)])); }
/** the fields of a day, unpacked when they are asked for */
export class Day { constructor(M) { this.M = M; this.F = new Map(); } get(n) { let f = this.F.get(n); if (!f) { const b = this.M.get(n); if (!b) return null; this.F.set(n, f = decode(b)); } return f; } }
export async function day(d, { hour = 0, cache = null, want = WANT } = {}) { const f = cache && path.join(cache, `${d}-${String(hour).padStart(2, '0')}.gfs`); if (f && fs.existsSync(f)) return new Day(load(f)); const M = await fetchDay(d, hour, { want }); if (M && f) save(f, M); return M && new Day(M); }
