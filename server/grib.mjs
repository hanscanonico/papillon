// Reads the weather services' GRIB2 files: plain packing, and the packing by groups with differences that NOAA uses.
const signed = (v, bits) => v >= 2 ** (bits - 1) ? -(v - 2 ** (bits - 1)) : v; // GRIB writes the sign in the first bit
/** reads whole numbers of any width, one after the other */
class Bits {
  constructor(b, at) { this.b = b; this.p = at * 8; }
  take(n) { let v = 0; while (n > 0) { const i = this.p >> 3, free = 8 - (this.p & 7), k = Math.min(free, n); v = v * 2 ** k + (this.b[i] >> free - k & (1 << k) - 1); this.p += k; n -= k; } return v; }
  align() { this.p = this.p + 7 & ~7; }
}
/** @param b the bytes of one message. @returns {{ni, nj, la1, lo1, la2, lo2, values: Float64Array}} rows from the first latitude to the last */
export function decode(b) {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength); if (d.getUint32(0) !== 0x47524942 || b[7] !== 2) throw new Error('not a GRIB2 message');
  let at = 16, grid = null, pack = null, mask = null, out = null; const end = Number(d.getBigUint64(8));
  while (at < end - 4) {
    const len = d.getUint32(at), sec = b[at + 4], o = i => at + i - 1;
    if (sec === 3) { if (d.getUint16(o(13)) !== 0) throw new Error('grid template ' + d.getUint16(o(13))); const deg = i => signed(d.getUint32(o(i)), 32) / 1e6; grid = { ni: d.getUint32(o(31)), nj: d.getUint32(o(35)), la1: deg(47), lo1: deg(51), la2: deg(56), lo2: deg(60), scan: b[o(72)] }; if (grid.scan & 0xB0) throw new Error('scanning mode ' + grid.scan); }
    else if (sec === 5) { const t = d.getUint16(o(10)); pack = { t, n: d.getUint32(o(6)), R: d.getFloat32(o(12)), E: signed(d.getUint16(o(16)), 16), D: signed(d.getUint16(o(18)), 16), bits: b[o(20)] }; if (t === 2 || t === 3) Object.assign(pack, { miss: b[o(23)], ng: d.getUint32(o(32)), w0: b[o(36)], wb: b[o(37)], l0: d.getUint32(o(38)), li: b[o(42)], last: d.getUint32(o(43)), lb: b[o(47)], order: t === 3 ? b[o(48)] : 0, extra: t === 3 ? b[o(49)] : 0 }); else if (t !== 0) throw new Error('packing ' + t); }
    else if (sec === 6) { const k = b[o(6)]; if (k === 0) mask = o(7); else if (k !== 255) throw new Error('bitmap ' + k); }
    else if (sec === 7) {
      const { n, R, E, D, bits } = pack, x = new Float64Array(n), r = new Bits(b, o(6));
      if (pack.t === 0) { if (bits) for (let i = 0; i < n; i++) x[i] = r.take(bits); }
      else {
        const { ng, order, extra } = pack; if (pack.miss) throw new Error('missing values in groups'); const first = []; let low = 0; if (order) { for (let i = 0; i < order; i++) first.push(signed(r.take(8 * extra), 8 * extra)); low = signed(r.take(8 * extra), 8 * extra); }
        const ref = Array.from({ length: ng }, () => bits ? r.take(bits) : 0); r.align(); const wide = Array.from({ length: ng }, () => pack.w0 + (pack.wb ? r.take(pack.wb) : 0)); r.align(); const long = Array.from({ length: ng }, () => pack.l0 + pack.li * (pack.lb ? r.take(pack.lb) : 0)); r.align(); long[ng - 1] = pack.last;
        let k = 0; for (let g = 0; g < ng; g++) for (let i = 0; i < long[g]; i++) x[k++] = ref[g] + (wide[g] ? r.take(wide[g]) : 0); if (k !== n) throw new Error(`groups hold ${k} values instead of ${n}`);
        if (order === 1) { x[0] = first[0]; for (let i = 1; i < n; i++) x[i] += low + x[i - 1]; } else if (order === 2) { x[0] = first[0]; x[1] = first[1]; for (let i = 2; i < n; i++) x[i] += low + 2 * x[i - 1] - x[i - 2]; }
      }
      const e = 2 ** E, f = 10 ** -D; for (let i = 0; i < n; i++) x[i] = (R + x[i] * e) * f;
      if (mask == null) out = x; else { const N = grid.ni * grid.nj; out = new Float64Array(N).fill(NaN); let k = 0; for (let i = 0; i < N; i++) if (b[mask + (i >> 3)] >> 7 - (i & 7) & 1) out[i] = x[k++]; }
    }
    at += len;
  }
  return { ...grid, values: out };
}
