// Two worlds side by side: the one left alone, computed once, and the one with a wingbeat. Keeps what they send and shows any moment of it.
export const FRAMES = 8, S = 96 * 192;
export class Theatre {
  /** @param at folder of the model. @param files what World needs. @param days how far to go */
  constructor(at, files, days) { this.days = days; this.A = []; this.B = []; this.D = []; this.gap = []; this.dayA = []; this.dayB = []; this.raw = []; this.turn = [1, 0]; this.uptoA = 0; this.uptoB = 0; this.ready = [0, 1].map(w => new Promise((ok, no) => { const k = new Worker(at + 'worker.js', { type: 'module' }); (this.hands ??= [])[w] = k; k.onmessage = ({ data: m }) => { if (m.ready) ok(); else if (m.failed) no(new Error(m.failed)); else this.hear(w, m); }; k.onerror = e => no(new Error(e.message || 'worker')); k.postMessage({ files }); })); }
  hear(w, m) {
    if (m.turn !== this.turn[w]) return; if (m.done) { this.onend?.(w); return; } const o = { p: m.p, rain: m.rain, c: m.c };
    if (w) { this.B[m.k] = o; this.held.set(m.k, m.t); if (m.day) this.dayB[m.k / FRAMES - 1] = m.day; } else { this.A[m.k] = o; this.raw[m.k] = m.t; if (m.day) this.dayA[m.k / FRAMES - 1] = m.day; this.uptoA = m.k; } if (m.k === 1) (w ? this.B : this.A)[0] = o;
    if (this.held) for (let k = this.uptoB + 1; k <= this.uptoA && this.held.has(k); k++) { this.compare(k, this.raw[k], this.held.get(k)); this.held.delete(k); this.uptoB = k; } this.onframe?.(w);
  }
  /** how far apart the two worlds are, everywhere: 0 for nothing, 255 for a degree and more, by powers of ten */
  compare(k, a, b) { const d = new Uint8Array(S); let top = 0, at = 0, sum = 0; for (let i = 0; i < S; i++) { const x = Math.abs(a[i] - b[i]); if (x > top) { top = x; at = i; } if (x > 3e-5) sum += d[i] = Math.min(255, Math.max(0, (Math.log10(x) + 4.6) * 55)); } this.D[k] = d; this.gap[k] = { top, at, all: sum / S / 255 }; if (k === 1) { this.D[0] = new Uint8Array(S); this.gap[0] = { top: 0, at, all: 0 }; } }
  async alone() { if (this.started) return; this.started = true; await this.ready[0]; this.hands[0].postMessage({ turn: 1, days: this.days }); }
  /** lets a butterfly go. @param flap [latitude, longitude, m/s, km] */
  async fly(flap) { const t = ++this.turn[1]; this.B = []; this.D = []; this.gap = []; this.dayB = []; this.held = new Map(); this.uptoB = 0; this.alone(); await this.ready[1]; if (t === this.turn[1]) this.hands[1].postMessage({ turn: t, days: this.days, flap }); }
  rest() { this.turn[1]++; this.held = null; this.uptoB = 0; this.B = []; this.D = []; this.hands[1].postMessage({ stop: true }); }
  /** puts the moment t (in pictures, may fall between two) on a globe; the second ink prints the first world as long as there is no other */
  show(globe, t, high) { const two = this.uptoB > 0, most = two ? this.uptoB : this.uptoA; if (most < 1) return false; const x = Math.max(0, Math.min(most, t)), k = Math.min(Math.floor(x), most - 1), n = k + 1, B = two ? this.B : this.A, none = this.none ??= new Uint8Array(S); globe.show(this.A[k], this.A[n], B[k], B[n], two ? this.D[k] : none, two ? this.D[n] : none, high, x - k); return true; }
}
