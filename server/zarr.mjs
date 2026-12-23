// Reads the pieces of the open weather archives kept in the zarr format (blosc, LZ4).
function lz4(src, at, end, out, to) {
  while (at < end) { const k = src[at++]; let n = k >> 4; if (n === 15) { let b; do n += b = src[at++]; while (b === 255); } for (let i = 0; i < n; i++) out[to++] = src[at++]; if (at >= end) break; const back = src[at] | src[at + 1] << 8; at += 2; let m = k & 15; if (m === 15) { let b; do m += b = src[at++]; while (b === 255); } m += 4; let f = to - back; for (let i = 0; i < m; i++) out[to++] = out[f++]; }
  return to;
}
/** one blosc piece, unpacked */
export function blosc(u) {
  const d = new DataView(u.buffer, u.byteOffset, u.byteLength), flags = u[2], size = u[3], total = d.getUint32(4, true), block = d.getUint32(8, true), out = new Uint8Array(total); if (flags & 2) { out.set(u.subarray(16, 16 + total)); return out; } if (flags >> 5 !== 1) throw new Error('compressor ' + (flags >> 5)); if (flags & 4) throw new Error('bit shuffle');
  const n = Math.ceil(total / block), tmp = new Uint8Array(block);
  for (let b = 0; b < n; b++) { const len = Math.min(block, total - b * block), last = len < block, parts = !(flags & 16) && !last && size <= 16 && block / size >= 128 ? size : 1, each = len / parts; let at = d.getUint32(16 + 4 * b, true); const to = flags & 1 && size > 1 ? tmp : out.subarray(b * block, b * block + len);
    for (let p = 0; p < parts; p++) { const c = d.getInt32(at, true); at += 4; if (c === each) to.set(u.subarray(at, at + c), p * each); else { const e = lz4(u, at, at + c, to, p * each); if (e !== (p + 1) * each) throw new Error(`block ${b}: ${e} instead of ${(p + 1) * each}`); } at += c; }
    if (flags & 1 && size > 1) { const q = Math.floor(len / size), o = out.subarray(b * block, b * block + len); for (let j = 0; j < size; j++) for (let i = 0, s = j * q, t = j; i < q; i++, t += size) o[t] = tmp[s + i]; for (let i = q * size; i < len; i++) o[i] = tmp[i]; } }
  return out;
}
const wait = ms => new Promise(f => setTimeout(f, ms));
export async function piece(u) { for (let k = 0; ; k++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(180000) }); if (r.status === 404) return null; if (!r.ok) throw new Error(r.status + ' ' + u); const b = blosc(new Uint8Array(await r.arrayBuffer())); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); } catch (e) { if (k > 4) throw e; await wait(3000 * (k + 1)); } } }
