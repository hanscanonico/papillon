// One world: the air of a morning, left alone or with one wingbeat, and what becomes of it. The night's worlds on the server and the visitor's own are made here, by the same code.
import { readBox, unpackWaves } from './pack.mjs';
export const DT = 1200, DAY = 86400 / DT, FRAME = 9, FRAMES = DAY / FRAME, TAU = 25, SEASONS = 24, YEAR = 365.2425;
export const plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
/** place in the year, from 0 to 24: season p is centred on p + 0.5 */
export const season = d => { const t = Date.parse(d); return (t - Date.UTC(new Date(t).getUTCFullYear(), 0, 1)) / 864e5 / YEAR * SEASONS; };
/** the two seasons around a day, and how far it is from the first to the second */
export const around = d => { const s = season(d) - .5, p = Math.floor(s); return [(p + SEASONS) % SEASONS, (p + 1) % SEASONS, s - p]; };
const WAVES = ['z', 'd', 't', 'q', 'p'];
export class World {
  /** @param air a model. @param ground, start: boxes. @param seasons (p) => box of a season */
  constructor(air, ground, start, seasons) {
    const { N, NS, L, S } = air; Object.assign(this, { air, start, day: start.head.day }); this.K = [L, L, L, L, 1];
    air.view(13, 2 * NS).set(unpackWaves({ s: ground.parts.hs, w: ground.parts.h }, N, 1, new Float32Array(2 * NS))); this.land = Float32Array.from(ground.parts.land, v => v / 250); this.drag = Float32Array.from(ground.parts.drag, v => v * 1e-6); this.high = Float32Array.from(ground.parts.high, v => v / 5);
    this.wave = WAVES.map((n, i) => unpackWaves({ s: start.parts[n + 's'], w: start.parts[n] }, N, this.K[i], new Float32Array(2 * this.K[i] * NS))); this.ice = Float32Array.from(start.parts.ice, v => v / 250); this.soil = Float32Array.from(start.parts.soil, v => v / 250); this.sst = Float32Array.from(start.parts.sst, v => 280 + v / 200);
    const cache = new Map(); this.known = p => { let c = cache.get(p); if (!c) { const b = seasons(p); if (!b) throw new Error('no season ' + p); cache.set(p, c = { F: WAVES.map((n, i) => unpackWaves({ s: b.parts[n + 's'], w: b.parts[n] }, N, this.K[i], new Float32Array(2 * this.K[i] * NS))), clim: unpackWaves({ s: b.parts.cs, w: b.parts.c }, N, L, new Float32Array(2 * L * NS)), sst: Float32Array.from(b.parts.sst, v => 280 + v / 200) }); } return c; };
    this.sst0 = this.mix(this.day, c => c.sst); this.S = S;
  }
  mix(d, f) { const [a, b, w] = around(d), A = f(this.known(a)), B = f(this.known(b)), o = new Float32Array(A.length); for (let i = 0; i < o.length; i++) o[i] = A[i] + (B[i] - A[i]) * w; return o; }
  /** the correction, the climate and the sea of day n */
  dawn(n) { const { air } = this, { NS, L, S } = air, d = plus(this.day, n); this.K.forEach((k, i) => air.view(15 + i, 2 * k * NS).set(this.mix(d, c => c.F[i]))); air.view(14, 2 * L * NS).set(this.mix(d, c => c.clim)); air.view(20, L).fill(1 / (TAU * 86400)); const s = this.mix(d, c => c.sst), g = air.ground; for (let i = 0; i < S; i++) g[S + i] = Math.max(271.3, this.sst[i] + s[i] - this.sst0[i]); }
  /** back to the first morning. @param flap [latitude, longitude, metres per second, kilometres], or nothing for the world left alone */
  begin(flap = null) {
    const { air } = this, { x, S } = air, g = air.ground; for (let i = 0; i < S; i++) { const l = this.land[i]; g[i] = l + (1 - l) * this.ice[i]; g[2 * S + i] = this.drag[i]; g[3 * S + i] = l * this.soil[i]; g[4 * S + i] = this.high[i]; g[5 * S + i] = this.ice[i]; }
    this.dawn(0); air.state().forEach((a, i) => a.set(this.wave[i])); x.set(0, DT); x.set(3, 1); x.set(4, 1); x.clear(); if (flap) x.flap(...flap); x.start(); this.n = 1;
  }
  /** three hours more. The arrays it gives are the model's own: copy what must be kept */
  frame() { const { air } = this, { x } = air; if (this.n > 1) x.clear(); if (this.n % DAY === 0) this.dawn(this.n / DAY); const k = FRAME - this.n % FRAME; x.step(k); this.n += k; return { hour: this.n * DT / 3600, rain: air.report(0), cloud: air.report(1), t: air.report(3), u: air.report(4), v: air.report(5), sea: air.report(6), z5: air.report(7) }; }
}
/** what a square keeps of a day, on four bytes: temperature of the low air, rain, strongest wind, cloud */
export const scale = { t: [v => Math.round((v - 273.15) * 2) + 160, b => (b - 160) / 2], rain: [v => Math.round(Math.sqrt(Math.max(0, v)) * 20), b => (b / 20) ** 2], wind: [v => Math.round(v * 5), b => b / 5], cloud: [v => Math.round(v * 250), b => b / 250] };
export class Diary {
  constructor(S) { this.S = S; this.t = new Float64Array(S); this.r = new Float64Array(S); this.w = new Float64Array(S); this.c = new Float64Array(S); this.n = 0; }
  add(f) { const { S, t, r, w, c } = this; for (let i = 0; i < S; i++) { t[i] += f.t[i]; r[i] += f.rain[i]; c[i] += f.cloud[i]; const v = Math.sqrt(f.u[i] * f.u[i] + f.v[i] * f.v[i]); if (v > w[i]) w[i] = v; } this.n++; return this.n === FRAMES; }
  /** the day in bytes, four for each square, and a new page */
  close() { const { S, t, r, w, c } = this, o = new Uint8ClampedArray(4 * S); for (let i = 0; i < S; i++) { o[4 * i] = scale.t[0](t[i] / this.n); o[4 * i + 1] = scale.rain[0](r[i]); o[4 * i + 2] = scale.wind[0](w[i]); o[4 * i + 3] = scale.cloud[0](Math.min(1, c[i] / 24)); } this.clear(); return new Uint8Array(o.buffer); }
  clear() { for (const a of [this.t, this.r, this.w, this.c]) a.fill(0); this.n = 0; }
}
