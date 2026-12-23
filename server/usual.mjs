// What the weather usually is, anywhere, any day: from thirty years of the real one, from what the last years have added, and from the model's own long worlds.
import fs from 'node:fs'; import path from 'node:path'; import { readBox } from '../public/pack.mjs'; import { around, plus, SEASONS } from '../public/world.mjs';
const NX = 1440, NY = 721, gamma = x => { const g = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]; x--; let a = .99999999999980993; g.forEach((c, i) => a += c / (x + i + 1)); const t = x + 7.5; return Math.sqrt(2 * Math.PI) * t ** (x + .5) * Math.exp(-t) * a; };
/** the rain of wet days as a Weibull curve: its mean, and what one wet day in three exceeds */
export function wet(mean, dry, high) { const P = Math.max(.02, 1 - dry), m = Math.max(.15, mean / P - .25), h = Math.max(.02, high - .25), L3 = Math.log(3); let lo = .35, hi = 1.6; for (let i = 0; i < 30; i++) { const k = (lo + hi) / 2, s = h / L3 ** (1 / k); if (s * gamma(1 + 1 / k) > m) lo = k; else hi = k; } const k = (lo + hi) / 2; return { k, s: m / gamma(1 + 1 / k) }; }
export class Usual {
  constructor(dir) { this.fd = fs.openSync(path.join(dir, 'climate.bin'), 'r'); const h = fs.readFileSync(path.join(dir, 'heights.bin')); this.h = new Int16Array(h.buffer, h.byteOffset, h.length / 2); const b = readBox(fs.readFileSync(path.join(dir, 'habits.bin'))); this.m = b.parts; for (const k of ['za', 'zb', 'lt']) { const u = b.parts[k], o = this.m[k] = new Int8Array(u.length); for (let i = 0; i < o.length; i++) o[i] = u[i] - 128; } this.Q = b.head.levels.length; this.Z = b.head.shares.length; this.E = b.head.leads; const w = fs.readFileSync(new URL('./warming.bin', import.meta.url)); this.warm = new Int8Array(w.buffer, w.byteOffset, w.length); }
  /** how much warmer the last years are than the thirty of the usual weather (tools/warming.mjs) */
  warmer(lat, lon) { const y = Math.max(0, Math.min(88.999, (lat + 89) / 2)), x = ((lon + 179) / 2 + 180) % 180, j = Math.floor(y), i = Math.floor(x), fy = y - j, fx = x - i, v = (a, b) => this.warm[a * 180 + b % 180] / 20; return +((v(j, i) * (1 - fx) + v(j, i + 1) * fx) * (1 - fy) + (v(j + 1, i) * (1 - fx) + v(j + 1, i + 1) * fx) * fy).toFixed(2); }
  /** 24 seasons of a quarter-degree square */
  square(j, i) { const b = Buffer.alloc(8 * SEASONS); fs.readSync(this.fd, b, 0, b.length, (j * NX + i) * 8 * SEASONS); return Array.from({ length: SEASONS }, (_, s) => { const o = 8 * s; return { t: (b.readUInt16LE(o) - 32768) / 100, a: b[o + 2] / 10, w: b[o + 3] / 10, c: b[o + 4] / 250, m: (b[o + 5] / 40) ** 2, d: b[o + 6] / 250, h: (b[o + 7] / 40) ** 2 }; }); }
  /** @param cell the model's square. @returns n days from `day`, each what `read` wants */
  at(lat, lon, height, cell, day, n) {
    const y = Math.min(NY - 1.001, Math.max(0, (90 - lat) * 4)), x = ((lon + 360) % 360) * 4, j = Math.floor(y), i = Math.floor(x) % NX, fy = y - j, fx = x - Math.floor(x), C = [[j, i, (1 - fy) * (1 - fx)], [j, (i + 1) % NX, (1 - fy) * fx], [j + 1, i, fy * (1 - fx)], [j + 1, (i + 1) % NX, fy * fx]].map(([a, b, w]) => ({ q: this.square(a, b), h: this.h[a * NX + b], w }));
    const near = C.reduce((a, b) => b.w > a.w ? b : a), year = near.q.map((o, s) => { let t = 0, a = 0; for (const c of C) { t += c.w * (c.q[s].t + (height == null ? 0 : (c.h - height) * .0055)); a += c.w * c.q[s].a; } const dry = Math.min(.985, o.d); return { t, a, w: Math.max(.8, o.w), c: o.c, d: dry, ...wet(o.m, dry, o.h) }; });
    const { tm, ts, t2, za, zb, lt, lr, lw, lc, q } = this.m, { Q, Z, E } = this, mix = (A, B, f) => A + (B - A) * f, k = s => cell * SEASONS + s, out = [], g = this.warmer(lat, lon);
    for (let e = 0; e < n; e++) {
      const [a, b, f] = around(plus(day, e)), A = year[a], B = year[b], o = { g }; for (const v of ['t', 'a', 'w', 'c', 'd', 'k', 's']) o[v] = +mix(A[v], B[v], f).toFixed(3); const two = (M, w = 1, i = 0) => mix(M[k(a) * w + i], M[k(b) * w + i], f);
      // the first days of a world start from the real sky, and have not taken all the model's habits yet
      let x = 0; while (x < E.length - 2 && E[x + 1] <= e) x++; const y = Math.max(0, Math.min(1, (e - E[x]) / (E[x + 1] - E[x]))), lead = M => mix(M[cell * E.length + x], M[cell * E.length + x + 1], y), h = Math.floor(a / 6), z = (a % 6 + .5 + f) / 6 - .5, drift = s => { const c = cell * 4 + (s + 4) % 4; return mix(lt[c * E.length + x], lt[c * E.length + x + 1], y); };
      o.mt = +(two(tm) / 100 + mix(drift(z < 0 ? h - 1 : h), drift(z < 0 ? h : h + 1), z < 0 ? z + 1 : z) / 20).toFixed(2); o.ms = +(two(ts) / 20).toFixed(2); o.sd = +(two(t2) / 20).toFixed(2); o.za = Array.from({ length: Z }, (_, i) => +(two(za, Z, i) / 30).toFixed(2)); o.zb = Array.from({ length: Z }, (_, i) => +(two(zb, Z, i) / 30).toFixed(2));
      [['qr', lr], ['qw', lw], ['qc', lc]].forEach(([v, M], r) => { const m = lead(M) / 100; o[v] = Array.from({ length: Q }, (_, l) => +(two(q, 3 * Q, r * Q + l) * m).toFixed(1)); }); out.push(o);
    }
    return out;
  }
}
