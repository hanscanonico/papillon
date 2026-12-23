// The usual weather of every place, for each of 24 seasons, from 30 years of ERA5 (Copernicus) as averaged by WeatherBench 2, every quarter of a degree.
// node tools/climate-maps.mjs <out folder>. Makes climate.bin: [place][season][8 bytes] and heights.bin
import fs from 'node:fs'; import path from 'node:path'; import { piece } from '../server/zarr.mjs'; import { SEASONS, YEAR } from '../public/world.mjs';
const [out] = process.argv.slice(2), B = 'https://storage.googleapis.com/weatherbench2/datasets/', C = B + 'era5-hourly-climatology/1990-2019_6h_1440x721.zarr/', NY = 721, NX = 1440, P = NX * NY, tmp = path.join(out, 'seasons'); fs.mkdirSync(tmp, { recursive: true });
if (!fs.existsSync(path.join(out, 'heights.bin'))) { const z = await piece(B + 'era5/1959-2023_01_10-wb13-6h-1440x721.zarr/geopotential_at_surface/0.0'); console.log('heights', z.length); fs.writeFileSync(path.join(out, 'heights.bin'), Int16Array.from(z, v => Math.round(v / 9.80665))); }
for (let s = 0; s < SEASONS; s++) {
  const file = path.join(tmp, s + '.bin'); if (fs.existsSync(file)) continue; const day = Math.floor((s + .5) * YEAR / SEASONS), c = Math.floor(day / 3), k = day % 3, t0 = Date.now();
  // one map for each of the four hours (0, 6, 12, 18 UTC)
  const hours = async v => { const a = await piece(`${C}${v}/0.${c}.0.0`), b = await piece(`${C}${v}/1.${c}.0.0`); return [0, 1, 2].map(h => a.subarray((h * 3 + k) * P, (h * 3 + k + 1) * P)).concat([b.subarray(k * P, (k + 1) * P)]); }, last = async v => (await piece(`${C}${v}/1.${c}.0.0`)).subarray(k * P, (k + 1) * P);
  const o = new Uint8Array(8 * P), put16 = (i, v) => { const q = Math.round(v * 100) + 32768; o[i] = q & 255; o[i + 1] = q >> 8; }, b = (x, m) => Math.max(0, Math.min(255, Math.round(x * m)));
  { const T = await hours('2m_temperature'); for (let i = 0; i < P; i++) { const [a, e, d, f] = T.map(x => x[i]); put16(8 * i, (a + e + d + f) / 4 - 273.15); o[8 * i + 2] = b(Math.hypot((a - d) / 2, (e - f) / 2), 10); } }
  { const W = await hours('10m_wind_speed'); for (let i = 0; i < P; i++) o[8 * i + 3] = b((W[0][i] + W[1][i] + W[2][i] + W[3][i]) / 4, 10); }
  { const W = await hours('total_cloud_cover'); for (let i = 0; i < P; i++) o[8 * i + 4] = b((W[0][i] + W[1][i] + W[2][i] + W[3][i]) / 4, 250); }
  { const m = await last('total_precipitation_24hr'), d = await last('total_precipitation_24hr_seeps_dry_fraction'), h = await last('total_precipitation_24hr_seeps_threshold'); for (let i = 0; i < P; i++) { o[8 * i + 5] = b(Math.sqrt(Math.max(0, m[i]) * 1000), 40); o[8 * i + 6] = b(d[i], 250); o[8 * i + 7] = b(Math.sqrt(Math.max(0, h[i] || 0) * 1000), 40); } }
  fs.writeFileSync(file + '.part', o); fs.renameSync(file + '.part', file); console.log(new Date().toISOString().slice(11, 19), 'season', s, 'day', day + 1, ((Date.now() - t0) / 1000).toFixed(0), 's');
}
// turned around, so that one reading gives a place's whole year
const f = Array.from({ length: SEASONS }, (_, s) => fs.readFileSync(path.join(tmp, s + '.bin'))), all = Buffer.alloc(P * SEASONS * 8); for (let i = 0; i < P; i++) for (let s = 0; s < SEASONS; s++) f[s].copy(all, (i * SEASONS + s) * 8, i * 8, i * 8 + 8); fs.writeFileSync(path.join(out, 'climate.bin'), all); console.log('done', (all.length / 1e6).toFixed(0), 'MB');
