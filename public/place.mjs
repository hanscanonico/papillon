// Reads a day of the model as a day in a real place. The model has squares of 200 km and its own habits: its driest days become the driest days of the place, its windiest the windiest.
export const LEVELS = [.05, .1, .2, .3, .4, .5, .6, .7, .8, .9, .95, .98, .995];
/** how rare a value is in the model: 0.9 when nine days in ten are below it. Where the model never rains, its first drop is a rare day, not the flood of the century: hence the 12 */
export function rank(q, b) { if (b <= q[0]) return LEVELS[0] * (q[0] > 0 ? b / q[0] : .5); for (let i = 1; i < q.length; i++) if (b <= q[i]) return LEVELS[i - 1] + (LEVELS[i] - LEVELS[i - 1]) * (b - q[i - 1]) / (q[i] - q[i - 1]); return 1 - .005 * Math.min(1, Math.max(q.at(-1), 12) / b); }
/** the usual cloud of a place, from clear to grey: a bent line through its mean */
const cloudy = (u, mean) => { const m = Math.max(.03, Math.min(.97, mean)); return u ** ((1 - m) / m) * .97 + .03 * m; };
/** the shares of days that are colder, where the model's temperatures and the real ones are compared */
export const SHARES = [.01, .03, .1, .25, .5, .75, .9, .97, .99];
/** a bent line through points; beyond the ends it goes on with the slope `more` */
export function bend(X, Y, x, more = 0) { const n = X.length - 1; if (x <= X[0]) return Y[0] + (x - X[0]) * more; if (x >= X[n]) return Y[n] + (x - X[n]) * more; let i = 1; while (x > X[i]) i++; return Y[i - 1] + (Y[i] - Y[i - 1]) * (x - X[i - 1]) / (X[i] - X[i - 1]); }
/** the strongest gust of a day by its rank, over that of a usual day: forty towns, four months of ERA5 */
const RANKS = [.01, .05, .1, .25, .5, .75, .9, .95, .98, .995, 1], GUSTS = [.47, .61, .68, .84, .98, 1.14, 1.32, 1.48, 1.68, 1.96, 2.4];
/** @param u what is usual there that day (server/usual.mjs). @param b four bytes: temperature, rain, wind, cloud, as a diary closes them */
export function read(u, b, at = 0) {
  // temperature: how far from the model's own habits, in its own spreads, then what that is worth in the place; its rarest days become the rarest days there
  const rise = u.sd * bend(u.za, u.zb, ((b[at] - 160) / 2 - u.mt) / u.ms, .5), t = u.t + u.g + rise, c = cloudy(rank(u.qc, b[at + 3]), u.c), ur = Math.min(.9995, rank(u.qr, b[at + 1])), uw = rank(u.qw, b[at + 2]); let rain = 0; if (ur > u.d) rain = .25 + u.s * (-Math.log((1 - ur) / (1 - u.d))) ** (1 / u.k);
  // from the coldest hour to the warmest: the usual course of a day there, and what the weather adds to it; less under clouds
  const swing = Math.hypot(1.05 * u.a, .4 * u.sd + .9) * (1 - .5 * (c - u.c)), gust = (26 + 3.6 * u.w) * bend(RANKS, GUSTS, uw), flakes = rain > 0 ? Math.max(0, Math.min(1, (1.6 - t) / 1.6)) : 0;
  return { t, lo: t - swing, hi: t + swing, rise, rain, snow: rain * flakes * (t < -3 ? 1.1 : .8), flakes, cloud: c, gust, uw };
}
/** the wishes: what must be true, and how much of it there is (to choose the best) */
export const WISHES = {
  snow: { is: x => x.snow >= 1, much: x => x.snow },
  rain: { is: x => x.rain >= 2 && x.flakes < .5, much: x => x.rain },
  dry: { is: x => x.rain < .25, much: x => -x.rain - x.cloud },
  sun: { is: x => x.rain < .25 && x.cloud < .3, much: x => 1 - x.cloud },
  storm: { is: x => x.uw >= .95 && x.gust >= 60, much: x => x.gust },
  warm: { is: (x, u) => x.rise >= Math.max(2.5, 1.2 * u.sd), much: x => x.rise },
  cold: { is: (x, u) => x.rise <= -Math.max(2.5, 1.2 * u.sd), much: x => -x.rise },
  frost: { is: x => x.lo <= -1, much: x => -x.lo },
};
/** one word for a day */
export function sky(x) { if (x.snow >= 1) return x.snow >= 8 ? 'heavysnow' : 'snow'; if (x.rain >= .25 && x.flakes > .3) return x.rain >= 1 && x.flakes <= .8 ? 'sleet' : x.flakes > .5 ? 'flakes' : 'drops'; if (x.rain >= 12) return 'downpour'; if (x.rain >= 1) return 'rain'; if (x.rain >= .25) return 'drops'; if (x.uw >= .97 && x.gust >= 65) return 'gale'; return x.cloud < .25 ? 'clear' : x.cloud < .62 ? 'clouds' : 'grey'; }
/** how much each word weighs, and in which family */
export const KIND = { clear: ['fair', 1.2], clouds: ['fair', .7], grey: ['fair', .4], drops: ['wet', .5], rain: ['wet', 1.4], downpour: ['wet', 3], flakes: ['white', .8], sleet: ['white', 1.5], snow: ['white', 3], heavysnow: ['white', 5], gale: ['wind', 3.4] };
/** how unlike two words are: snow and a clear sky more than rain and heavy rain */
export const unlike = (a, b) => KIND[a][0] === KIND[b][0] ? Math.abs(KIND[a][1] - KIND[b][1]) : KIND[a][1] + KIND[b][1];
