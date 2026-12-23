// The towns of the world, by name, in English and in French.
import fs from 'node:fs'; import zlib from 'node:zlib';
export const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const P = [], byId = new Map();
for (const l of zlib.gunzipSync(fs.readFileSync(new URL('./places.tsv.gz', import.meta.url))).toString().split('\n')) { if (!l) continue; const [id, name, fr, other, cc, admin, adminFr, lat, lon, h, pop] = l.split('\t'), p = { id: +id, name, fr: fr || null, cc, admin, adminFr: adminFr || null, lat: +lat, lon: +lon, h: h === '' || +h < -500 ? null : +h, pop: +pop }; p.keys = [...new Set([name, fr, ...other.split('|')].filter(Boolean).flatMap(n => /['’ʻ`]/.test(n) ? [fold(n), fold(n.replace(/['’ʻ`]/g, ''))] : [fold(n)]))]; P.push(p); byId.set(p.id, p); }
// one long text of all the names, the largest towns first: looking through it is quicker than through a list
let LONG = '\n'; const START = [], WHO = []; P.forEach((p, i) => { for (const k of p.keys) { START.push(LONG.length); WHO.push(i); LONG += k + '\n'; } });
const who = at => { let a = 0, b = START.length - 1; while (a < b) { const m = a + b + 1 >> 1; if (START[m] <= at) a = m; else b = m - 1; } return P[WHO[a]]; };
const find = (q, most) => { const s = new Set(); for (let at = LONG.indexOf(q); at >= 0 && s.size < most; at = LONG.indexOf(q, at + 1)) s.add(who(at + 1)); return [...s]; };
export const place = id => byId.get(+id) ?? null;
const lands = { en: new Intl.DisplayNames(['en'], { type: 'region' }), fr: new Intl.DisplayNames(['fr'], { type: 'region' }) };
export const land = (cc, lang) => { try { return lands[lang].of(cc) ?? cc; } catch { return cc; } };
const OF_FRENCH = new Set('FR BE CH LU MC CA RE GP MQ GF PF NC MA TN DZ SN CI CM CD CG GA ML NE BF BJ TG GN TD CF MG KM DJ HT YT BL MF PM WF'.split(' '));
/** « à Lyon », « au Havre », « aux Sables-d’Olonne »; « près de Lyon », « près du Havre », « près d’Oslo » */
export function around(p, lang) { if (lang !== 'fr') return { at: ['in', p.name], near: 'near ' + p.name }; const n = p.fr || p.name, own = p.fr || OF_FRENCH.has(p.cc), m = own && /^(Le|Les) (.+)$/.exec(n); return m ? { at: [m[1] === 'Le' ? 'au' : 'aux', m[2]], near: `près ${m[1] === 'Le' ? 'du' : 'des'} ${m[2]}` } : { at: ['à', n], near: /^([AEIOUÉÈÊÀÂÎÔÛ]|Yv|Hé|Hy|Hel|Hiro|Hono)/.test(n) && !/^Oua/.test(n) ? `près d’${n}` : `près de ${n}` }; }
export const show = (p, lang) => ({ id: p.id, name: lang === 'fr' && p.fr || p.name, ...around(p, lang), admin: lang === 'fr' && p.adminFr || p.admin, land: land(p.cc, lang), cc: p.cc, lat: p.lat, lon: p.lon });
/** towns whose name starts like that, the largest first; then those with a word that does */
export function search(text, lang = 'en', n = 7) { const q = fold(text.slice(0, 60)); if (!q) return []; const exact = find('\n' + q + '\n', 6), start = find('\n' + q, n + 6).filter(p => !exact.includes(p)), word = exact.length + start.length < n && q.length > 2 ? find(' ' + q, n + 6).filter(p => !exact.includes(p) && !start.includes(p)) : []; return [...exact.slice(0, 4), ...start, ...exact.slice(4), ...word].slice(0, n).map(p => show(p, lang)); }
// the towns by squares of two degrees, to look only at those around a point
const GRID = new Map(), box = (j, i) => j * 1000 + (i % 180 + 180) % 180; for (const p of P) { const k = box(Math.floor(p.lat / 2), Math.floor((p.lon + 180) / 2)); if (!GRID.has(k)) GRID.set(k, []); GRID.get(k).push(p); }
/** the largest town near a point, to say where a butterfly is */
export function near(lat, lon, km = 150) { let b = null, s = 0; const c = Math.cos(lat * Math.PI / 180), J = Math.floor(lat / 2), I = Math.floor((lon + 180) / 2), dj = Math.ceil(km / 222), di = Math.min(90, Math.ceil(km / 222 / Math.max(.01, c))); for (let j = J - dj; j <= J + dj; j++) for (let i = I - di; i <= I + di; i++) for (const p of GRID.get(box(j, i)) ?? []) { const dy = (p.lat - lat) * 111, dx = ((p.lon - lon + 540) % 360 - 180) * 111 * c, d = Math.hypot(dx, dy); if (d > km) continue; const v = Math.log10(p.pop + 10) / (1 + d / 25); if (v > s) { s = v; b = p; } } return b; }
/** the largest towns, two at most in a country, none too close to another */
export function cities(n) { const out = [], C = new Map(); for (const p of [...P].sort((a, b) => b.pop - a.pop)) { if (out.length >= n) break; if ((C.get(p.cc) ?? 0) >= (/^(US|RU|CN|CA|AU|BR|IN)$/.test(p.cc) ? 5 : 2) || out.some(o => Math.abs(o.lat - p.lat) < 4 && Math.abs(o.lon - p.lon) < 5)) continue; C.set(p.cc, (C.get(p.cc) ?? 0) + 1); out.push(p); } return out; }
