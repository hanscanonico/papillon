// Tonight's butterflies: real ones, each photographed somewhere at this time of year.
import fs from 'node:fs';
export const ALL = JSON.parse(fs.readFileSync(new URL('./butterflies.json', import.meta.url)));
const mix = (a, b) => { let h = Math.imul(a ^ b * 0x9E3779B1, 0x85EBCA6B); h = Math.imul(h ^ h >>> 13, 0xC2B2AE35); return (h ^ h >>> 16) >>> 0; };
/** n butterflies for that day: seen within the month around that date in some year, spread over the world, other ones the next day */
export function choose(day, n, all = ALL) {
  const y = d => Math.floor((Date.parse('2000' + d.slice(4)) - Date.UTC(2000, 0, 1)) / 864e5), t = y(day), seed = Math.floor(Date.parse(day) / 864e5), near = all.map(b => { const x = Math.abs(y(b.day) - t); return { b, far: Math.min(x, 366 - x), r: mix(b.id % 4294967296, seed) / 4294967296 }; }).filter(x => x.far <= 24).sort((a, b) => a.r - b.r), out = [], cells = new Map(), kinds = new Map();
  for (let most = 1; out.length < n && most < 6; most++) for (const x of near) { if (out.length >= n) break; if (x.used) continue; const c = Math.floor((x.b.lat + 90) / 12) + '/' + Math.floor((x.b.lon + 180) / 15), k = x.b.key; if ((cells.get(c) ?? 0) >= most || (kinds.get(k) ?? 0) >= most) continue; x.used = true; cells.set(c, (cells.get(c) ?? 0) + 1); kinds.set(k, (kinds.get(k) ?? 0) + 1); out.push(x.b); }
  return out;
}
