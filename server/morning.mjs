// Today's start: the midnight analysis, made ready for every machine that will run worlds from it.
import fs from 'node:fs'; import path from 'node:path'; import { day as fetchGfs } from './gfs.mjs'; import { begin, sea } from './begin.mjs'; import { packWaves, writeBox, readBox, unpackWaves } from '../public/pack.mjs';
const NAMES = ['z', 'd', 't', 'q', 'p'];
/** the ground, from what mountains() gives */
export function packGround(air, M) { const { NS, N } = air, h = packWaves(M.coefs, N, 1), i16 = (a, k) => Int16Array.from(a, v => Math.round(v * k)); return writeBox({ what: 'ground' }, { hs: h.s, h: h.w, land: Uint8Array.from(M.land, v => Math.round(v * 250)), drag: i16(M.drag, 1e6), high: i16(M.high, 5) }); }
/** what World makes of the ground box, in the shape begin.mjs wants */
export function openGround(air, b) { const { NS, N } = air, { parts: p } = readBox(b), M = { coefs: unpackWaves({ s: p.hs, w: p.h }, N, 1, new Float32Array(2 * NS)), land: Float32Array.from(p.land, v => v / 250), drag: Float32Array.from(p.drag, v => v * 1e-6), high: Float32Array.from(p.high, v => v / 5) }; air.view(13, 2 * NS).set(M.coefs); return M; }
/** @returns the box of the start of that day, or null when the analysis is not out yet */
export async function morning(air, day, M, { cache = null } = {}) {
  const D = await fetchGfs(day, { cache }); if (!D) return null; const { N, L, S } = air; sea(air, D, M); begin(air, D, M); const parts = {}; air.state().forEach((a, i) => { const w = packWaves(a, N, i < 4 ? L : 1); parts[NAMES[i] + 's'] = w.s; parts[NAMES[i]] = w.w; });
  const g = air.ground, land = M.land; parts.sst = Int16Array.from({ length: S }, (_, i) => Math.round((g[S + i] - 280) * 200)); parts.ice = Uint8Array.from({ length: S }, (_, i) => Math.round(g[5 * S + i] * 250)); parts.soil = Uint8Array.from({ length: S }, (_, i) => land[i] > 0 ? Math.round(Math.min(1, g[3 * S + i] / land[i]) * 250) : 0);
  return writeBox({ what: 'start', day, hour: 0, from: 'NOAA GFS' }, parts);
}
/** a season as the learning leaves it, made small. @param keep largest wave number kept */
export function packSeason(air, p, F, clim, sst, keep) { const { N, L } = air, parts = {}; F.forEach((a, i) => { const w = packWaves(a, N, i < 4 ? L : 1, keep); parts[NAMES[i] + 's'] = w.s; parts[NAMES[i]] = w.w; }); const c = packWaves(clim, N, L, keep); parts.cs = c.s; parts.c = c.w; parts.sst = Int16Array.from(sst, v => Math.round((v - 280) * 200)); return writeBox({ what: 'season', season: p, keep }, parts); }
