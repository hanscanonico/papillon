// What the weather usually is, anywhere, any day: from thirty years of the real one and from the model's own long worlds.
import fs from 'node:fs'; import path from 'node:path'; import { readBox } from '../public/pack.mjs'; import { around, plus, SEASONS } from '../public/world.mjs';
const NX = 1440, NY = 721, gamma = x => { const g = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]; x--; let a = .99999999999980993; g.forEach((c, i) => a += c / (x + i + 1)); const t = x + 7.5; return Math.sqrt(2 * Math.PI) * t ** (x + .5) * Math.exp(-t) * a; };
/** the rain of wet days as a Weibull curve: its mean, and what one wet day in three exceeds */
export function wet(mean, dry, high) { const P = Math.max(.02, 1 - dry), m = Math.max(.15, mean / P - .25), h = Math.max(.02, high - .25), L3 = Math.log(3); let lo = .35, hi = 1.6; for (let i = 0; i < 30; i++) { const k = (lo + hi) / 2, s = h / L3 ** (1 / k); if (s * gamma(1 + 1 / k) > m) lo = k; else hi = k; } const k = (lo + hi) / 2; return { k, s: m / gamma(1 + 1 / k) }; }
export class Usual {
  constructor(dir) { this.fd = fs.openSync(path.join(dir, 'climate.bin'), 'r'); const h = fs.readFileSync(path.join(dir, 'heights.bin')); this.h = new Int16Array(h.buffer, h.byteOffset, h.length / 2); const b = readBox(fs.readFileSync(path.join(dir, 'model.bin'))); this.m = b.parts; this.Q = b.head.levels.length; }
  /** 24 seasons of a quarter-degree square */
  square(j, i) { const b = Buffer.alloc(8 * SEASONS); fs.readSync(this.fd, b, 0, b.length, (j * NX + i) * 8 * SEASONS); return Array.from({ length: SEASONS }, (_, s) => { const o = 8 * s; return { t: (b.readUInt16LE(o) - 32768) / 100, a: b[o + 2] / 10, w: b[o + 3] / 10, c: b[o + 4] / 250, m: (b[o + 5] / 40) ** 2, d: b[o + 6] / 250, h: (b[o + 7] / 40) ** 2 }; }); }
  /** @param cell the model's square. @returns n days from `day`, each what `read` wants */
  at(lat, lon, height, cell, day, n) {
    const y = Math.min(NY - 1.001, Math.max(0, (90 - lat) * 4)), x = ((lon + 360) % 360) * 4, j = Math.floor(y), i = Math.floor(x) % NX, fy = y - j, fx = x - Math.floor(x), C = [[j, i, (1 - fy) * (1 - fx)], [j, (i + 1) % NX, (1 - fy) * fx], [j + 1, i, fy * (1 - fx)], [j + 1, (i + 1) % NX, fy * fx]].map(([a, b, w]) => ({ q: this.square(a, b), h: this.h[a * NX + b], w }));
    const near = C.reduce((a, b) => b.w > a.w ? b : a), year = near.q.map((o, s) => { let t = 0, a = 0; for (const c of C) { t += c.w * (c.q[s].t + (height == null ? 0 : (c.h - height) * .0055)); a += c.w * c.q[s].a; } const dry = Math.min(.985, o.d); return { t, a, w: Math.max(.8, o.w), c: o.c, d: dry, ...wet(o.m, dry, o.h) }; });
    const { tm, ts, t2, wm, q } = this.m, { Q } = this, mix = (A, B, f) => A + (B - A) * f, k = s => cell * SEASONS + s, out = [];
    for (let e = 0; e < n; e++) { const [a, b, f] = around(plus(day, e)), A = year[a], B = year[b], o = {}; for (const v of ['t', 'a', 'w', 'c', 'd', 'k', 's']) o[v] = +mix(A[v], B[v], f).toFixed(3); o.mt = +mix(tm[k(a)], tm[k(b)], f).toFixed(1) / 100; const sm = mix(ts[k(a)], ts[k(b)], f) / 20, s2 = mix(t2[k(a)], t2[k(b)], f) / 20; o.sd = +s2.toFixed(2); o.r = +Math.max(.35, Math.min(2.2, s2 / Math.max(.3, sm))).toFixed(3); o.mw = +mix(wm[k(a)], wm[k(b)], f).toFixed(1); ['qr', 'qw', 'qc'].forEach((v, r) => { o[v] = Array.from({ length: Q }, (_, l) => +mix(q[(k(a) * 3 + r) * Q + l], q[(k(b) * 3 + r) * Q + l], f).toFixed(1)); }); out.push(o); }
    return out;
  }
}
