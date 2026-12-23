// Prints photographs in the site's two inks, with dots.
import { INK } from './globe.js';
let TABLE = null; const N = 16, M = 24, screens = new Map();
/** for each colour, how much blue and how much red come closest to it */
function table() { if (TABLE) return TABLE; const T = new Uint8Array(2 * N * N * N), C = []; for (let a = 0; a <= M; a++) for (let b = 0; b <= M; b++) C.push([0, 1, 2].map(k => (1 - a / M * (1 - INK.blue[k])) * (1 - b / M * (1 - INK.red[k]))).concat(a, b)); for (let r = 0; r < N; r++) for (let g = 0; g < N; g++) for (let u = 0; u < N; u++) { const x = r / (N - 1), y = g / (N - 1), z = u / (N - 1); let best = 9, p = null; for (const c of C) { const d = 2 * (c[0] - x) ** 2 + 4 * (c[1] - y) ** 2 + 2.4 * (c[2] - z) ** 2; if (d < best) { best = d; p = c; } } const i = 2 * ((r * N + g) * N + u); T[i] = p[3]; T[i + 1] = p[4]; } return TABLE = T; }
/** the two screens of dots, each at its own angle: how dark a tone must be to leave ink in each pixel */
function screen(w, h, cell) { const k = [w, h, cell].join(); if (!screens.has(k)) { if (screens.size > 8) screens.clear(); const f = Math.PI * 2 / cell; screens.set(k, [.26, 1.31].map(a => { const co = Math.cos(a), si = Math.sin(a), o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = .5 + .25 * (Math.cos((x * co + y * si) * f) + Math.cos((y * co - x * si) * f)); return o; })); } return screens.get(k); }
/** the photograph fills the canvas, with a little more contrast, as printers do; `tones` says how much of each ink a pixel wants, `near` how much closer to look at the middle */
function ink(img, cv, cell, order, tones, near = 1) {
  const w = cv.width, h = cv.height, c = cv.getContext('2d', { willReadFrequently: true }), s = near * Math.max(w / img.naturalWidth, h / img.naturalHeight), W = img.naturalWidth * s, H = img.naturalHeight * s, n = w * h; c.drawImage(img, (w - W) / 2, (h - H) / 2, W, H); const p = c.getImageData(0, 0, w, h), d = p.data, light = i => (d[i] * 54 + d[i + 1] * 183 + d[i + 2] * 19) >> 8;
  const hist = new Uint32Array(256); for (let i = 0; i < 4 * n; i += 4) hist[light(i)]++; let lo = 0, hi = 255, q = 0; while (q + hist[lo] < n * .01) q += hist[lo++]; q = 0; while (q + hist[hi] < n * .03) q += hist[hi--]; const k = 1 / Math.max(60, hi - lo), S = screen(w, h, cell), z = [0, 0], at = v => Math.max(0, Math.min(1, (v - lo) * k));
  for (let i = 0; i < n; i++) { const e = 4 * i; tones(z, at(d[e]), at(d[e + 1]), at(d[e + 2]), light(e), at); const a = Math.max(0, Math.min(1, (z[0] - S[0][i]) * cell * .9 + .5)), b = Math.max(0, Math.min(1, (z[1] - S[1][i]) * cell * .9 + .5)); for (let j = 0; j < 3; j++) d[e + j] = 255 * (1 - a * (1 - order[0][j])) * (1 - b * (1 - order[1][j])); d[e + 3] = 255; }
  c.putImageData(p, 0, 0);
}
/** in both inks, as close to the colours as they can come. @param cell size of a dot, in pixels of the canvas */
export function print(img, cv, cell = 4) { const T = table(), g = N - 1; ink(img, cv, cell, [INK.blue, INK.red], (z, r, v, b) => { const t = 2 * ((Math.round(r * g) * N + Math.round(v * g)) * N + Math.round(b * g)); z[0] = T[t] / M; z[1] = T[t + 1] / M; }); }
/** small and in one ink, red or blue, with the other only in the shadows */
export function stamp(img, cv, red, cell = 4) { ink(img, cv, cell, red ? [INK.red, INK.blue] : [INK.blue, INK.red], (z, r, v, b, l, at) => { const x = at(l); z[0] = Math.min(1, (1 - x) * 1.2); z[1] = Math.max(0, (.4 - x) * 2.1); }, 1.35); }
