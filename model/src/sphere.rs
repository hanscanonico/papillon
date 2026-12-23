//! The sphere: where the points are, and the functions the fields are made of.
use crate::simd::*;
/// largest wave number kept
pub const N: usize = 63;
pub const NLAT: usize = 96;
pub const NLON: usize = 192;
/// layers of air
pub const L: usize = 10;
pub const NH: usize = NLAT / 2;
/// coefficients, one degree more than N because the wind needs it
pub const NS: usize = (N + 1) * (N + 2) / 2 + N + 1;
/// vectors of four for the fields sent to the grid (64 of them) and back (96)
pub const KI: usize = 16;
pub const KO: usize = 24;
pub const A: f64 = 6.371e6;
pub const OMEGA: f64 = 7.292e-5;
pub const RD: f64 = 287.04;
pub const CP: f64 = 1004.64;
pub const KAPPA: f64 = RD / CP;
pub const G: f64 = 9.80665;
pub const LV: f64 = 2.501e6;
/// the reference temperature of the fast waves
pub const TR: f64 = 300.0;
pub const P0: f64 = 1.0e5;
/// limits of the layers, from the top of the air to the ground, in parts of the pressure at the ground
pub const HALF: [f64; L + 1] = [0.0, 0.04, 0.10, 0.17, 0.26, 0.37, 0.50, 0.64, 0.78, 0.90, 1.0];

pub struct Sphere {
    pub mu: [f64; NH], pub w: [f64; NH],
    /// where the coefficients of a zonal wave number begin
    pub off: [usize; N + 2],
    /// nodes too close to the pole for this wave number are skipped
    pub jmin: [usize; N + 1],
    /// Legendre functions, by wave number: [node][degree] and [degree][node]
    pub p: Vec<Vec<f32>>, pub q: Vec<Vec<f32>>,
    pub eps: Vec<f64>,
}
impl Sphere {
    pub fn new() -> Sphere {
        let (mut mu, mut w) = ([0.0; NH], [0.0; NH]); let nl = NLAT as f64;
        for j in 0..NH {
            let mut x = (core::f64::consts::PI * (j as f64 + 0.75) / (nl + 0.5)).cos(); let mut dp = 1.0;
            for _ in 0..8 { let (mut a, mut b) = (1.0, x); for k in 2..=NLAT { let k = k as f64; let c = ((2.0 * k - 1.0) * x * b - (k - 1.0) * a) / k; a = b; b = c; } dp = nl * (x * b - a) / (x * x - 1.0); x -= b / dp; }
            mu[j] = x; w[j] = 2.0 / ((1.0 - x * x) * dp * dp);
        }
        let mut off = [0; N + 2]; for m in 0..=N { off[m + 1] = off[m] + N + 2 - m; }
        let mut eps = vec![0.0; NS]; for m in 0..=N { for n in m..=N + 1 { let (a, b) = ((n * n - m * m) as f64, (4 * n * n - 1) as f64); if n > 0 { eps[off[m] + n - m] = (a / b).sqrt(); } } }
        let (mut p, mut q, mut jmin) = (vec![], vec![], [0; N + 1]);
        for m in 0..=N {
            let c = N + 2 - m; let mut t = vec![0f32; NH * c]; let mut big = [0f64; NH];
            for j in 0..NH {
                let s = (1.0 - mu[j] * mu[j]).sqrt(); let mut pmm = 0.5f64.sqrt(); for k in 1..=m { pmm *= ((2 * k + 1) as f64 / (2 * k) as f64).sqrt() * s; }
                let (mut a, mut b) = (0.0, pmm);
                for i in 0..c { let n = m + i; if i > 0 { let e1 = eps[off[m] + i]; let e0 = eps[off[m] + i - 1]; let v = (mu[j] * b - e0 * a) / e1; a = b; b = v; let _ = n; } t[j * c + i] = b as f32; big[j] = big[j].max(b.abs()); }
            }
            let j0 = (0..NH).find(|&j| big[j] > 1e-9).unwrap_or(0); jmin[m] = j0;
            let mut u = vec![0f32; NH * c]; for j in 0..NH { for i in 0..c { u[i * NH + j] = t[j * c + i]; } }
            p.push(t); q.push(u);
        }
        Sphere { mu, w, off, jmin, p, q, eps }
    }
    #[inline(always)] pub fn at(&self, m: usize, n: usize) -> usize { self.off[m] + n - m }

    /// from coefficients to waves along each latitude. x: [real, imaginary]; f: [north re, im, south re, im]
    pub fn inverse(&self, x: &[[F4; 2 * KI]], f: &mut [[F4; 4 * KI]]) {
        for m in 0..=N {
            let (c, x) = (N + 2 - m, &x[self.off[m]..self.off[m] + N + 2 - m]); let t = &self.p[m];
            for j in 0..NH {
                let g = &mut f[m * NH + j]; if j < self.jmin[m] { *g = [ZERO; 4 * KI]; continue; } let p = &t[j * c..j * c + c];
                for b in 0..2 * KI / 4 {
                    let (mut s, mut a) = ([ZERO; 4], [ZERO; 4]); let mut k = 0;
                    unsafe {
                        while k + 1 < c { let (u, v) = (x.get_unchecked(k), x.get_unchecked(k + 1)); let (pu, pv) = (F4::s(*p.get_unchecked(k)), F4::s(*p.get_unchecked(k + 1))); for l in 0..4 { s[l] += *u.get_unchecked(4 * b + l) * pu; a[l] += *v.get_unchecked(4 * b + l) * pv; } k += 2; }
                        if k < c { let u = x.get_unchecked(k); let pu = F4::s(*p.get_unchecked(k)); for l in 0..4 { s[l] += *u.get_unchecked(4 * b + l) * pu; } }
                    }
                    for l in 0..4 { g[4 * b + l] = s[l] + a[l]; g[2 * KI + 4 * b + l] = s[l] - a[l]; }
                }
            }
        }
    }
    /// the way back. g: [even re, im, odd re, im], already weighted
    pub fn forward(&self, g: &[[F4; 4 * KO]], y: &mut [[F4; 2 * KO]]) {
        for m in 0..=N {
            let c = N + 2 - m; let t = &self.q[m]; let g = &g[m * NH..(m + 1) * NH];
            for i in 0..c {
                let o = if i & 1 == 0 { 0 } else { 2 * KO }; let p = &t[i * NH..(i + 1) * NH]; let r = &mut y[self.off[m] + i];
                for b in 0..2 * KO / 4 {
                    let mut s = [ZERO; 4];
                    for j in self.jmin[m]..NH { unsafe { let v = g.get_unchecked(j); let pj = F4::s(*p.get_unchecked(j)); for l in 0..4 { s[l] += *v.get_unchecked(o + 4 * b + l) * pj; } } }
                    for l in 0..4 { r[4 * b + l] = s[l]; }
                }
            }
        }
    }
}
