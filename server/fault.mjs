// Whose fault is this morning's weather? Among the hundred worlds let go a month ago, the one closest to what really happened around a town.
// A month, because after two weeks the worlds are still too much alike: measured on 23 January 2026 around twelve towns, the closest of a hundred was 9.2 hPa away and the middle one 9.5. After a month, on 23 December 2026, 5.9 and 10.2.
import fs from 'node:fs'; import path from 'node:path'; import { plus } from '../public/world.mjs';
export const AGO = 30, NEAR = 1100, NLAT = 48, NLON = 96, S = NLAT * NLON, TOP = 87.64, GAP = 3.73042, RAD = Math.PI / 180;
/** how alike two maps of pressure are around a place: mean gap in hPa, counted less and less as one goes away from it (NEAR, in km) */
export function weights(lat, lon) {
  const L = [], a = lat * RAD; for (let j = 0; j < NLAT; j++) { const b = (TOP - GAP * j) * RAD; for (let i = 0; i < NLON; i++) { const d = 6371 * Math.acos(Math.max(-1, Math.min(1, Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos((i * 3.75 + .9375 - lon) * RAD)))); if (d < 2.6 * NEAR) L.push([j * NLON + i, Math.cos(b) * Math.exp(-((d / NEAR) ** 2))]); } } return L;
}
export function gap(W, real, maps, at) { let s = 0, m = 0; for (const [q, w] of W) { const x = (maps[at + q] - real[q]) / 50; s += w * x * x; m += w; } return Math.sqrt(s / m); }
export class Fault {
  constructor(days) { this.days = days; this.held = new Map(); }
  /** the maps for that morning, or null when we were not there a month earlier */
  open(day) {
    if (this.held.has(day)) return this.held.get(day); const from = plus(day, -AGO), dir = path.join(this.days, from), ints = b => new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); let night, real, fd; try { night = JSON.parse(fs.readFileSync(path.join(dir, 'night.json'))); real = ints(fs.readFileSync(path.join(this.days, day, 'real.bin'))); fd = fs.openSync(path.join(dir, 'sea.bin'), 'r'); } catch { return null; } if (night.days < AGO) { fs.closeSync(fd); return null; }
    // a map is kept at the end of each day: the end of the day before is this morning's midnight
    const W = night.worlds + 1, maps = new Int16Array(W * S), b = Buffer.from(maps.buffer); for (let n = 0; n < W; n++) fs.readSync(fd, b, 2 * n * S, 2 * S, 2 * (n * night.days + AGO - 1) * S); fs.closeSync(fd); if (this.held.size > 2) this.held.delete(this.held.keys().next().value); const o = { day, from, night, real, maps, W }; this.held.set(day, o); return o;
  }
  find(day, lat, lon) {
    const o = this.open(day); if (!o) return null; const w = weights(lat, lon), L = []; for (let n = 1; n < o.W; n++) if (!o.night.broken.includes(n)) L.push([gap(w, o.real, o.maps, n * S), n]); if (!L.length) return null; L.sort((a, b) => a[0] - b[0]); const [g, n] = L[0];
    return { from: o.from, night: o.night, world: n, gap: g, middle: L[L.length >> 1][0], alone: gap(w, o.real, o.maps, 0), real: o.real, map: o.maps.subarray(n * S, (n + 1) * S) };
  }
}
