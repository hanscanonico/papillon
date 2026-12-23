// Makes public/coast.bin: for every place of a 2048 x 1024 map, how far the nearest coast is (inside the land above 128, at sea below). From Natural Earth, public domain.
// node tools/coast.mjs <ne_50m_land.geojson> <ne_50m_lakes.geojson>
import fs from 'node:fs';
const [land, lakes] = process.argv.slice(2), W = 4096, H = 2048, m = new Uint8Array(W * H);
function paint(file, v, least = 0) {
  for (const f of JSON.parse(fs.readFileSync(file)).features) { const G = f.geometry, P = G.type === 'Polygon' ? [G.coordinates] : G.coordinates; if (least && (f.properties.scalerank ?? 9) > least) continue;
    for (const rings of P) { const E = []; for (const r of rings) for (let i = 0; i + 1 < r.length; i++) { const [x0, y0] = r[i], [x1, y1] = r[i + 1]; if (y0 !== y1) E.push(y0 < y1 ? [x0, y0, x1, y1] : [x1, y1, x0, y0]); }
      let lo = 90, hi = -90; for (const e of E) { lo = Math.min(lo, e[1]); hi = Math.max(hi, e[3]); }
      for (let j = Math.max(0, Math.floor((90 - hi) / 180 * H) - 1); j < H; j++) { const y = 90 - (j + .5) * 180 / H; if (y < lo) break; const X = []; for (const [x0, y0, x1, y1] of E) if (y >= y0 && y < y1) X.push(x0 + (y - y0) / (y1 - y0) * (x1 - x0)); X.sort((a, b) => a - b); for (let k = 0; k + 1 < X.length; k += 2) { const a = Math.max(0, Math.ceil((X[k] + 180) / 360 * W - .5)), b = Math.min(W - 1, Math.floor((X[k + 1] + 180) / 360 * W - .5)); for (let i = a; i <= b; i++) m[j * W + i] = v; } } } }
}
paint(land, 1); paint(lakes, 0, 2);
// distance to the other side, in degrees, up to 1.4
const w = W / 2, h = H / 2, out = new Uint8Array(w * h), far = 1.4;
for (let j = 0; j < h; j++) { const la = 90 - (j + .5) * 180 / h, c = Math.max(.02, Math.cos(la * Math.PI / 180)), dy = 180 / H, dx = 360 / W * c, R = Math.ceil(far / dy), Q = Math.min(W / 2, Math.ceil(far / dx));
  for (let i = 0; i < w; i++) { const I = 2 * i, J = 2 * j, a = m[J * W + I] + m[J * W + I + 1] + m[(J + 1) * W + I] + m[(J + 1) * W + I + 1], me = a >= 2 ? 1 : 0; let best = far * far; for (let r = 0; r <= R; r++) { const y = (r - .5) * dy; if (r > 1 && y * y >= best) break; for (const s of r ? [-r, r] : [0]) { const row = J + .5 + s; const jj = Math.floor(row); if (jj < 0 || jj >= H) continue; for (let q = 0; q <= Q; q++) { const x = Math.max(0, q - .5) * dx, d = x * x + Math.max(0, r - .5) ** 2 * dy * dy; if (d >= best) break; if (m[jj * W + (I + q) % W] !== me || m[jj * W + (I - q + W) % W] !== me) { best = d; break; } } } } const d = Math.sqrt(best) * (me ? 1 : -1); out[j * w + i] = Math.max(0, Math.min(255, Math.round(128 + d / far * 127))); } }
fs.writeFileSync(new URL('../public/coast.bin', import.meta.url), out); let n = 0; for (const v of out) if (v >= 128) n++; console.log('land', (100 * n / out.length).toFixed(1), '% of the map');
