//! What the air does besides moving: clouds and rain, storms that carry moist air up, heat and water from the sea, friction on the ground.
//! Simple schemes, on purpose: condensation above a threshold, convection by relaxation to a moist profile (Betts and Miller, simplified by Frierson, 2007).
use crate::{layers::*, simd::*, sphere::*};
pub struct Sky { full: [f32; L], ds: [f32; L], ln: [f32; L], al: [f32; L], /** sigma to the power kappa, and its inverse */ ex: [f32; L], ix: [f32; L] }

const EPS: f32 = 0.622;
const LC: f32 = (LV / CP) as f32;
/// humidity of saturated air, and how fast it grows with temperature
#[inline(always)]
fn wet(t: F4, p: F4) -> (F4, F4) {
    let t = t.max(F4::s(150.0)); let r = F4::s(1.0) / (t - 29.65); let e = ((t - 273.15) * r * 17.67).exp() * 611.2; let e = e.min(p * 0.4); let q = e * EPS / (p - e * 0.378); (q, q * r * r * 4302.645)
}
impl Sky {
    pub fn new(v: &Layers) -> Sky { let f = |g: &dyn Fn(usize) -> f64| { let mut o = [0f32; L]; for k in 0..L { o[k] = g(k) as f32; } o }; Sky { full: f(&|k| v.full[k]), ds: f(&|k| v.ds[k]), ln: f(&|k| v.ln[k]), al: f(&|k| v.al[k]), ex: f(&|k| v.full[k].powf(KAPPA)), ix: f(&|k| v.full[k].powf(-KAPPA)) } }
    /// x: the four columns; y: what the weather does to the wind (twice), the temperature and the humidity; ground: land, sea temperature, drag, wetness, height, ice; diag: what is reported
    #[inline(always)]
    pub fn weather(&self, x: &[F4; 4 * KI], y: &mut [F4; 4 * L], ground: &[f32], diag: &mut [f32], at: usize, c2: f64, dt: f32, act: bool, look: bool) {
        const S: usize = NLAT * NLON; let here = |b: usize| { let i = b * S + at; F4::of(ground[i], ground[i + 1], ground[i + 2], ground[i + 3]) };
        let (land, sea, drag, soil, high) = (here(0), here(1), here(2), here(3), here(4)); let one = F4::s(1.0);
        let ps = x[6 * L].exp() * P0 as f32; let ci = F4::s((1.0 / c2) as f32); let g = G as f32; let cp = CP as f32; let rd = RD as f32;
        let (mut t, mut q, mut p, mut qs, mut dq, mut gz) = ([ZERO; L], [ZERO; L], [ZERO; L], [ZERO; L], [ZERO; L], [ZERO; L]); let mut hf = ZERO;
        for k in (0..L).rev() {
            let tv = x[4 * L + k] + TR as f32; q[k] = x[5 * L + k].max(ZERO); t[k] = tv / (q[k] * 0.608 + 1.0); p[k] = ps * self.full[k]; let (a, b) = wet(t[k], p[k]); qs[k] = a; dq[k] = b;
            gz[k] = hf + tv * (rd * self.al[k]); hf += tv * (rd * self.ln[k]); // height above the ground, times gravity
        }
        let (mut tt, mut tq) = ([ZERO; L], [ZERO; L]); let mut rain = ZERO; let b = L - 1;
        let u = x[2 * L + b]; let w = x[3 * L + b]; let wind = ((u * u + w * w) * ci + 16.0).sqrt();
        if act {
            // —— convection: air from the ground rises along its moist adiabat; the column relaxes towards it ——
            let h = t[b] * cp + q[b] * LV as f32; let mut on = M4(core::arch::wasm32::i32x4_splat(-1)); let mut tr = t; let mut qr = q; let mut deep = [ZERO; L]; let mut cape = ZERO; let mut rises = M4(core::arch::wasm32::i32x4_splat(0));
            deep[b] = one; qr[b] = qs[b] * 0.8;
            for k in (2..b).rev() {
                let dry = (h - q[b] * LV as f32 - gz[k] + gz[b]) * (1.0 / cp); let target = h - gz[k] + gz[b]; let mut tp = dry.max(t[k] - 15.0).min(t[k] + 15.0); // a parcel that keeps its energy and is saturated
                for _ in 0..3 { let (s, d) = wet(tp, p[k]); tp = tp - (tp * cp + s * LV as f32 - target) / (d * LV as f32 + cp); }
                let (sd, _) = wet(dry, p[k]); let cloudy = q[b].gt(sd); let tp = cloudy.pick(tp, dry); let warm = tp.gt(t[k]);
                rises = rises.or(warm.and(cloudy)); on = on.and(warm.or(rises.not().and(M4(core::arch::wasm32::i32x4_splat(if self.full[k] > 0.65 { -1 } else { 0 }))))); // it may have to push through a cool layer first
                let c = on.pick(one, ZERO); deep[k] = c; cape += c * (tp - t[k]) * (rd * self.ln[k]); tr[k] = on.pick(tp, t[k]); let (s, _) = wet(tr[k], p[k]); qr[k] = on.pick(s * 0.75, q[k]);
            }
            let (mut heat, mut water, mut deepness) = (ZERO, ZERO, ZERO); for k in 1..L { let m = deep[k] * self.ds[k]; heat += (t[k] - tr[k]) * m; water += (q[k] - qr[k]) * m; deepness += m; }
            let go = rises.and(cape.gt(F4::s(20.0))).and(water.gt(ZERO)); let shift = (heat + water * LC) / deepness; let rate = go.pick(F4::s(1.0 / 9000.0), ZERO);
            for k in 1..L { let r = deep[k] * rate; tt[k] -= (t[k] - tr[k] - shift) * r; let c = (q[k] - qr[k]) * r; tq[k] -= c; rain += c * self.ds[k]; }
            // —— clouds in layers: what the air cannot hold falls as rain ——
            for k in 1..L { let e = (q[k] - qs[k] * if k > 6 { 0.95 } else { 0.9 }).max(ZERO); let c = e / (dq[k] * LC + 1.0) * (1.0 / 7200.0); tt[k] += c * LC; tq[k] -= c; rain += c * self.ds[k]; }
            // —— the sea warms and wets the air, the ground wets it a little ——
            let k = wind * (g / (rd * self.ds[b])) / t[b]; let (so, _) = wet(sea, ps); let ocean = one - land;
            let c = k * ocean * 1.1e-3; tt[b] += c * (sea - t[b] * self.ix[b]); tq[b] += c * (so * 0.98 - q[b]).max(ZERO) + k * land * soil * 1.5e-3 * (qs[b] - q[b]).max(ZERO);
            // —— friction, shared with the layer above ——
            let f = k * drag; let (u1, w1) = (x[2 * L + b - 1], x[3 * L + b - 1]); let m = F4::s(1.0 / 43200.0); let part = self.ds[b] / self.ds[b - 1];
            y[b] -= (f * u + m * (u - u1)) * ci; y[L + b] -= (f * w + m * (w - w1)) * ci; y[b - 1] += m * part * (u - u1) * ci; y[L + b - 1] += m * part * (w - w1) * ci;
            // —— mixing near the ground, and wherever warm air lies under cold ——
            for k in (1..b).rev() {
                let low = k + 1; let (a, c) = (self.ds[k], self.ds[low]); let s = 1.0 / (a + c); let up = t[low] * (self.ix[low] * self.ex[k]) - t[k]; let r = up.gt(ZERO).pick(F4::s(1.0 / 7200.0), ZERO) * up;
                tt[k] += r * (c * s); tt[low] -= r * (a * s) * (self.ix[k] * self.ex[low]);
                if k >= b - 2 { let r = (q[low] - q[k] * (qs[low] / qs[k].max(F4::s(1e-7))).min(F4::s(3.0))).max(ZERO) * (1.0 / 21600.0); tq[k] += r * (c * s); tq[low] -= r * (a * s); }
            }
            for k in 0..L { let tv = q[k] * 0.608 + 1.0; y[2 * L + k] += tt[k] * tv + t[k] * tq[k] * 0.608; y[3 * L + k] += tq[k] + (x[5 * L + k] - q[k]) * (-1.0 / 7200.0); }
        }
        let mm = rain * ps * (dt / g); let mut put = |f: usize, v: F4, add: bool| { let i = f * S + at; for (c, z) in v.lanes().iter().enumerate() { if add { diag[i + c] += z; } else { diag[i + c] = *z; } } };
        put(0, mm, true);
        // cloud: how close each layer is to saturation
        let mut clear = one; for k in 3..L { let r = q[k] / qs[k]; let r0 = 0.55 + 0.2 * (self.full[k] - 0.3).max(0.0); let c = ((r - r0) * (1.0 / (1.0 - r0))).max(ZERO).min(one); clear *= one - c * c * 0.8; }
        put(1, (one - clear) * (dt / 3600.0), true);
        if look {
            let c = ci.sqrt(); put(2, ps * 0.01, false); put(3, t[b], false); put(4, u * c, false); put(5, w * c, false);
            // pressure brought down to the level of the sea
            let ts = t[b] * (1.0 + 0.0065 * rd / g * (1.0 / self.full[b] - 1.0)); let z = high * g; let r = z / (ts * rd); let a = r * (0.0065 * rd / g) * 1.0; put(6, ps * 0.01 * (r * (one - a * 0.5 + a * a * (1.0 / 3.0))).exp(), false);
            // height of the 500 hPa surface
            let want = F4::s(50000.0); let mut z5 = high + (gz[b] + t[b] * rd * (p[b] / want).ln()) * (1.0 / g); let mut hf = high * g;
            let mut full = [ZERO; L]; for k in (0..L).rev() { let tv = x[4 * L + k] + TR as f32; full[k] = hf + tv * (rd * self.al[k]); hf += tv * (rd * self.ln[k]); }
            for k in 1..L { let m = p[k].gt(want).and(p[k - 1].lt(want).or(p[k - 1].gt(want).not())); let f = (want / p[k - 1]).ln() / (p[k] / p[k - 1]).ln(); z5 = m.pick((full[k - 1] + (full[k] - full[k - 1]) * f) * (1.0 / g), z5); }
            put(7, z5, false); put(8, q[b] / qs[b], false); put(9, t[6], false);
        }
    }
}
