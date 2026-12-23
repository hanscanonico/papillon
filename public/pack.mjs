// Files of numbers: a line of JSON, then the numbers, small. The server and every visitor read exactly the same ones, so the same worlds come out.
const KIND = { f32: Float32Array, i16: Int16Array, u8: Uint8Array };
/** @param head anything to say. @param parts {name: typed array} */
export function writeBox(head, parts) {
  const ix = {}; let at = 0; for (const [n, a] of Object.entries(parts)) { const k = Object.keys(KIND).find(k => a instanceof KIND[k]); if (!k) throw new Error('what is ' + n); ix[n] = [k, at, a.length]; at += Math.ceil(a.byteLength / 4) * 4; }
  let h = JSON.stringify({ ...head, parts: ix }); h += ' '.repeat((4 - (new TextEncoder().encode(h).length + 1) % 4) % 4) + '\n'; const H = new TextEncoder().encode(h), out = new Uint8Array(H.length + at); out.set(H); for (const [n, a] of Object.entries(parts)) out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), H.length + ix[n][1]); return out;
}
/** @param b ArrayBuffer or bytes. @returns {{head: object, parts: object}} */
export function readBox(b) { const u = b instanceof Uint8Array ? b : new Uint8Array(b), e = u.indexOf(10), head = JSON.parse(new TextDecoder().decode(u.subarray(0, e))), whole = u.byteOffset % 4 ? u.slice() : u, parts = {}; for (const [n, [k, at, len]] of Object.entries(head.parts)) parts[n] = new KIND[k](whole.buffer, whole.byteOffset + e + 1 + at, len); return { head, parts }; }
/** coefficients on 16 bits, with one scale for each wave number and each layer. K layers, waves up to `keep` */
export function packWaves(a, N, K, keep = N) {
  const s = new Float32Array((keep + 1) * K), L = []; const each = f => { let i = 0; for (let m = 0; m <= N; m++) for (let n = m; n <= N + 1; n++, i++) if (n <= keep) f(i, n); }; each((i, n) => { for (let r = 0; r < 2; r++) for (let k = 0; k < K; k++) s[n * K + k] = Math.max(s[n * K + k], Math.abs(a[(2 * i + r) * K + k])); });
  each((i, n) => { for (let r = 0; r < 2; r++) for (let k = 0; k < K; k++) { const q = s[n * K + k]; L.push(q > 0 ? Math.round(a[(2 * i + r) * K + k] / q * 32767) : 0); } }); return { s, w: Int16Array.from(L) };
}
export function unpackWaves({ s, w }, N, K, out) { const keep = s.length / K - 1; let i = 0, q = 0; out.fill(0); for (let m = 0; m <= N; m++) for (let n = m; n <= N + 1; n++, i++) if (n <= keep) for (let r = 0; r < 2; r++) for (let k = 0; k < K; k++) out[(2 * i + r) * K + k] = w[q++] * s[n * K + k] / 32767; return out; }
