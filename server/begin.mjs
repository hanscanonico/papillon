// From an analysis on pressure levels to the model's own layers, mountains and seas.
import { LEVELS } from './gfs.mjs';
const G = 9.80665, RD = 287.04;
const plans = new WeakMap();
/** which squares of a regular 1° map make up each square of the model, and how much of each */
function plan(air, ni, nj) {
  let P = plans.get(air); if (P && P.ni === ni) return P; const { nlat, nlon, lat } = air, rad = Math.PI / 180, dy = 180 / (nj - 1), edge = [90]; for (let j = 0; j < nlat - 1; j++) edge.push((lat[j] + lat[j + 1]) / 2); edge.push(-90);
  const X = [], Y = []; for (let i = 0; i < nlon; i++) { const a = (i - .5) * 360 / nlon, b = (i + .5) * 360 / nlon, s = 360 / ni, L = []; for (let k = Math.floor(a / s + .5); k <= Math.ceil(b / s - .5); k++) { const w = Math.min(b, (k + .5) * s) - Math.max(a, (k - .5) * s); if (w > 1e-9) L.push([(k % ni + ni) % ni, w]); } X.push(L); }
  for (let j = 0; j < nlat; j++) { const R = []; for (let k = 0; k < nj; k++) { const c = 90 - k * dy, t = Math.min(edge[j], c + dy / 2, 90), b = Math.max(edge[j + 1], c - dy / 2, -90); if (t > b) R.push([k, Math.sin(t * rad) - Math.sin(b * rad)]); } Y.push(R); }
  plans.set(air, P = { ni, nj, X, Y }); return P;
}
/** averages a map given every degree onto the model's squares, by area. Rows from the north pole; a missing value counts for nothing */
export function regrid(air, f, weight = null) {
  const { nlat, nlon } = air, { ni, nj, values: v } = f; if (!(f.la1 > f.la2) || f.lo1) throw new Error('unexpected map'); const { X, Y } = plan(air, ni, nj), out = new Float64Array(nlat * nlon);
  for (let j = 0; j < nlat; j++) for (let i = 0; i < nlon; i++) { let s = 0, n = 0; for (const [r, wr] of Y[j]) for (const [k, wk] of X[i]) { const q = r * ni + k, x = v[q], w = weight ? wr * wk * weight[q] : wr * wk; if (x === x && w > 0) { s += x * w; n += w; } } out[j * nlon + i] = n > 0 ? s / n : NaN; }
  return out;
}
/** reads a map of the model at any place of the 1° map */
function finer(air, h, ni, nj) {
  const { nlat, nlon, lat } = air, out = new Float64Array(ni * nj);
  for (let r = 0; r < nj; r++) { const la = 90 - r * 180 / (nj - 1); let j = 0; while (j < nlat - 2 && lat[j + 1] > la) j++; const f = Math.max(0, Math.min(1, (lat[j] - la) / (lat[j] - lat[j + 1]))); for (let c = 0; c < ni; c++) { const x = c * nlon / ni, i = Math.floor(x), g = x - i, a = j * nlon, i2 = (i + 1) % nlon; out[r * ni + c] = (h[a + i] * (1 - g) + h[a + i2] * g) * (1 - f) + (h[a + nlon + i] * (1 - g) + h[a + nlon + i2] * g) * f; } }
  return out;
}
/** the mountains, smoothed to what the model can see, and how rough the land is: the same every day */
export function mountains(air, D) {
  const { x, NS, N, S: P, L } = air, H = D.get('HGT:surface'), h = regrid(air, H), g = air.grid, st = air.state(), kept = st.map(a => a.slice()); for (let i = 0; i < P; i++) g[i] = h[i] * G; x.absorb_ground();
  const c = air.view(13, 2 * NS); let k = 0; for (let m = 0; m <= N; m++) for (let n = m; n <= N + 1; n++, k++) { const f = Math.exp(-((n * (n + 1) / (N * (N + 1))) ** 2)); c[2 * k] *= f; c[2 * k + 1] *= f; }
  for (const a of st) a.fill(0); st[4].set(c); x.spread(); const high = air.grid.slice(4 * L * P, 4 * L * P + P).map(v => v / G); st.forEach((a, i) => a.set(kept[i]));
  const lf = regrid(air, D.get('LAND:surface')), h2 = regrid(air, { ...H, values: H.values.map(v => v * v) }), B = air.ground; for (let i = 0; i < P; i++) { const rough = Math.sqrt(Math.max(0, h2[i] - h[i] ** 2)); B[i] = lf[i]; B[2 * P + i] = (1 - lf[i]) * 1.3e-3 + lf[i] * Math.min(.012, 3.2e-3 + rough * 1.6e-5); B[4 * P + i] = high[i]; }
  return { land: Float32Array.from(lf), drag: B.slice(2 * P, 3 * P), high, coefs: c.slice() };
}
/** sea temperature, sea ice and how wet the soil is, that day. @param M what mountains() returned */
export function sea(air, D, M) {
  const { S: P } = air, land = D.get('LAND:surface').values, ice = D.get('ICEC:surface'), t0 = D.get('TMP:surface'), soil = D.get('SOILW:0-0.1 m below ground'), B = air.ground;
  const fi = regrid(air, ice, land.map(v => 1 - v)), t = regrid(air, t0, land.map((v, i) => (1 - v) * (ice.values[i] < .15 ? 1 : 1e-6) + 1e-12)), wet = regrid(air, { ...soil, values: soil.values.map((v, i) => land[i] > .5 && v > 0 && v < .99 ? v : NaN) });
  for (let i = 0; i < P; i++) { const l = M.land[i], f = fi[i] === fi[i] ? fi[i] : 0; B[i] = l + (1 - l) * f; B[P + i] = Math.max(271.3, t[i] || 271.3); B[2 * P + i] = M.drag[i]; B[3 * P + i] = l * (wet[i] === wet[i] ? Math.max(.02, Math.min(1, (wet[i] - .06) / .28)) : .4); B[4 * P + i] = M.high[i]; B[5 * P + i] = f; }
}
/** puts the analysis on the model's layers, and makes it the model's state */
export function begin(air, D, M) {
  const { x, L, S: P, sigma } = air, K = LEVELS.length, lp = LEVELS.map(p => Math.log(p * 100)), dry = LEVELS.findIndex(p => p >= 150), raw = n => LEVELS.map((p, k) => n === 'SPFH' && k < dry ? null : D.get(`${n}:${p} mb`)), g = air.grid;
  // the pressure at the model's ground, from the true one: up or down the difference of height, through air as warm as it is there
  const ps = D.get('PRES:surface'), H = D.get('HGT:surface').values, { ni, nj } = ps, hm = M.fine ??= finer(air, M.high, ni, nj), TT = raw('TMP'), QQ = raw('SPFH'), lg = new Float64Array(ni * nj);
  for (let i = 0; i < ni * nj; i++) { const l0 = Math.log(ps.values[i]), dz = hm[i] - H[i]; let l = l0; for (let n = 0; n < 3; n++) { const m = (l + l0) / 2; let b = 1; while (b < K - 1 && lp[b] < m) b++; const w = Math.min(1.3, (m - lp[b - 1]) / (lp[b] - lp[b - 1])), t = TT[b - 1].values[i] + (TT[b].values[i] - TT[b - 1].values[i]) * w, q = b >= dry ? QQ[b].values[i] : 0; l = l0 - G * dz / (RD * t * (1 + .608 * q)); } lg[i] = l; }
  const s0 = regrid(air, { ...ps, values: lg }), F = n => raw(n).map(f => f && regrid(air, f)), [T, U, V, Q] = ['TMP', 'UGRD', 'VGRD', 'SPFH'].map(F);
  for (let i = 0; i < P; i++) { const ls = s0[i]; g[4 * L * P + i] = ls - Math.log(1e5);
    for (let s = 0; s < L; s++) { const l = ls + Math.log(sigma[s]); let b = 1; while (b < K - 1 && lp[b] < l) b++; const w = Math.max(0, Math.min(1.4, (l - lp[b - 1]) / (lp[b] - lp[b - 1]))), mix = A => A[b - 1][i] + (A[b][i] - A[b - 1][i]) * w, q = b - 1 >= dry ? Math.max(1e-7, mix(Q)) : 3e-6; g[s * P + i] = mix(U); g[(L + s) * P + i] = mix(V); g[(2 * L + s) * P + i] = mix(T) * (1 + .608 * q); g[(3 * L + s) * P + i] = q; } }
  x.absorb(); x.clear();
}
