//! Fourier transform along a latitude circle, for sixteen fields at once (Stockham, radix 4, 3 and 2).
use crate::simd::*;
pub const W: usize = 4; // vectors of four in a block: sixteen fields
pub type V = [F4; W];

#[inline(always)] fn add(a: &V, b: &V) -> V { [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]] }
#[inline(always)] fn sub(a: &V, b: &V) -> V { [a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]] }
#[inline(always)] fn cmul(r: &V, i: &V, wr: F4, wi: F4) -> (V, V) {
    ([r[0] * wr - i[0] * wi, r[1] * wr - i[1] * wi, r[2] * wr - i[2] * wi, r[3] * wr - i[3] * wi], [r[0] * wi + i[0] * wr, r[1] * wi + i[1] * wr, r[2] * wi + i[2] * wr, r[3] * wi + i[3] * wr])
}

pub struct Fft { n: usize, steps: Vec<(usize, usize, usize, Vec<(f32, f32)>)> }
impl Fft {
    pub fn new(n: usize) -> Fft {
        let (mut m, mut s, mut steps) = (n, 1, vec![]);
        while m > 1 {
            let r = if m % 4 == 0 { 4 } else if m % 3 == 0 { 3 } else { 2 };
            let mut w = vec![];
            for p in 0..m / r { for k in 1..r { let a = -2.0 * core::f64::consts::PI * (p * k) as f64 / m as f64; w.push((a.cos() as f32, a.sin() as f32)); } }
            steps.push((r, m, s, w)); m /= r; s *= r;
        }
        Fft { n, steps }
    }
    /// forward transform, sign minus. For the inverse, pass the imaginary part as the real one and the reverse
    pub fn run(&self, re: &mut Vec<V>, im: &mut Vec<V>, yr: &mut Vec<V>, yi: &mut Vec<V>) {
        debug_assert!(re.len() == self.n);
        for (r, n, s, w) in &self.steps {
            let (s, m) = (*s, *n / *r);
            assert!(re.len() >= self.n && im.len() >= self.n && yr.len() >= self.n && yi.len() >= self.n);
            unsafe {
                let (xr, xi, zr, zi) = (re.as_ptr(), im.as_ptr(), yr.as_mut_ptr(), yi.as_mut_ptr());
                match r {
                    4 => for p in 0..m {
                        let t = |k: usize| { let (a, b) = *w.get_unchecked(3 * p + k); (F4::s(a), F4::s(b)) }; let (w1, w2, w3) = (t(0), t(1), t(2));
                        for q in 0..s {
                            let (a, b, c, d) = (q + s * p, q + s * (p + m), q + s * (p + 2 * m), q + s * (p + 3 * m)); let o = q + s * 4 * p;
                            let (sr, si) = (add(&*xr.add(a), &*xr.add(c)), add(&*xi.add(a), &*xi.add(c))); let (dr, di) = (sub(&*xr.add(a), &*xr.add(c)), sub(&*xi.add(a), &*xi.add(c)));
                            let (tr, ti) = (add(&*xr.add(b), &*xr.add(d)), add(&*xi.add(b), &*xi.add(d))); let (er, ei) = (sub(&*xr.add(b), &*xr.add(d)), sub(&*xi.add(b), &*xi.add(d)));
                            *zr.add(o) = add(&sr, &tr); *zi.add(o) = add(&si, &ti);
                            let (a, b) = cmul(&add(&dr, &ei), &sub(&di, &er), w1.0, w1.1); *zr.add(o + s) = a; *zi.add(o + s) = b;
                            let (a, b) = cmul(&sub(&sr, &tr), &sub(&si, &ti), w2.0, w2.1); *zr.add(o + 2 * s) = a; *zi.add(o + 2 * s) = b;
                            let (a, b) = cmul(&sub(&dr, &ei), &add(&di, &er), w3.0, w3.1); *zr.add(o + 3 * s) = a; *zi.add(o + 3 * s) = b;
                        }
                    },
                    3 => for p in 0..m {
                        let t = |k: usize| { let (a, b) = *w.get_unchecked(2 * p + k); (F4::s(a), F4::s(b)) }; let (w1, w2) = (t(0), t(1)); let (h, g) = (F4::s(0.5), F4::s(0.866_025_4));
                        for q in 0..s {
                            let (a, b, c) = (q + s * p, q + s * (p + m), q + s * (p + 2 * m)); let o = q + s * 3 * p;
                            let (tr, ti) = (add(&*xr.add(b), &*xr.add(c)), add(&*xi.add(b), &*xi.add(c))); let (er, ei) = (sub(&*xr.add(b), &*xr.add(c)), sub(&*xi.add(b), &*xi.add(c)));
                            let (ar, ai) = (&*xr.add(a), &*xi.add(a)); let mut ur = tr; let mut ui = ti; let mut vr = er; let mut vi = ei;
                            for l in 0..W { ur[l] = ar[l] - h * tr[l]; ui[l] = ai[l] - h * ti[l]; vr[l] = g * ei[l]; vi[l] = -(g * er[l]); }
                            *zr.add(o) = add(ar, &tr); *zi.add(o) = add(ai, &ti);
                            let (a, b) = cmul(&add(&ur, &vr), &add(&ui, &vi), w1.0, w1.1); *zr.add(o + s) = a; *zi.add(o + s) = b;
                            let (a, b) = cmul(&sub(&ur, &vr), &sub(&ui, &vi), w2.0, w2.1); *zr.add(o + 2 * s) = a; *zi.add(o + 2 * s) = b;
                        }
                    },
                    _ => for p in 0..m {
                        let (a, b) = w[p]; let w1 = (F4::s(a), F4::s(b));
                        for q in 0..s {
                            let (a, b) = (q + s * p, q + s * (p + m)); let o = q + s * 2 * p;
                            *zr.add(o) = add(&*xr.add(a), &*xr.add(b)); *zi.add(o) = add(&*xi.add(a), &*xi.add(b));
                            let (a, b) = cmul(&sub(&*xr.add(a), &*xr.add(b)), &sub(&*xi.add(a), &*xi.add(b)), w1.0, w1.1); *zr.add(o + s) = a; *zi.add(o + s) = b;
                        }
                    },
                }
            }
            core::mem::swap(re, yr); core::mem::swap(im, yi);
        }
    }
}
