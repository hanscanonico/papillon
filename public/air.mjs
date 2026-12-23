// The model, seen from JavaScript. The same file runs in the browser, on the server and in the checks.
export class Air {
  /** @param code the bytes of air.wasm, or a compiled module */
  static async open(code) { const m = code instanceof WebAssembly.Module ? code : await WebAssembly.compile(code); return new Air(await WebAssembly.instantiate(m, {})); }
  constructor({ exports: x }) { this.x = x; [this.N, this.nlat, this.nlon, this.L, this.NS, this.NB, this.ND] = [0, 1, 2, 3, 4, 5, 6].map(i => x.size(i)); this.S = this.nlat * this.nlon; this.lat = Array.from({ length: this.nlat }, (_, j) => x.latitude(j)); this.sigma = Array.from({ length: this.L }, (_, k) => x.layer(k)); x.place(0); }
  view(i, n) { const p = this.x.place(i); return new Float32Array(this.x.memory.buffer, p, n); }
  get grid() { return this.view(0, (4 * this.L + 1) * this.S); }
  get ground() { return this.view(1, this.NB * this.S); }
  /** one reported field: 0 rain (mm, added up), 1 cloud (hours, added up), 2 pressure at the ground, 3 temperature, 4 and 5 wind, 6 pressure at sea level, 7 height of 500 hPa, 8 relative humidity, 9 temperature near 700 hPa */
  report(f) { const p = this.x.place(2); return new Float32Array(this.x.memory.buffer, p + 4 * f * this.S, this.S); }
  /** the state: five arrays of coefficients, now (or one step before) */
  state(before = false) { const o = before ? 8 : 3, c = 2 * this.L * this.NS; return [0, 1, 2, 3].map(i => this.view(o + i, c)).concat(this.view(o + 4, 2 * this.NS)); }
}
export const SETTINGS = { dt: 0, filter: 1, implicit: 2, weather: 3, report: 4 };
