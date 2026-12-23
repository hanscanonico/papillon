//! The air: the primitive equations in vorticity and divergence, on ten layers that follow the ground.
//! Spectral transform, leapfrog, fast waves treated implicitly (Hoskins and Simmons, 1975), energy-consistent layers (Simmons and Burridge, 1981).
use crate::{fft::*, layers::*, simd::*, sphere::*, weather::*};
pub type C = [f32; 2 * L];
/// vorticity, divergence, temperature (virtual, minus 300 K), humidity, and the logarithm of the pressure at the ground
#[derive(Clone)]
pub struct State { pub z: Vec<C>, pub d: Vec<C>, pub t: Vec<C>, pub q: Vec<C>, pub p: Vec<[f32; 2]> }
impl State { pub fn new() -> State { State { z: vec![[0.0; 2 * L]; NS], d: vec![[0.0; 2 * L]; NS], t: vec![[0.0; 2 * L]; NS], q: vec![[0.0; 2 * L]; NS], p: vec![[0.0; 2]; NS] } } }

/// what is known of the ground at each point
pub const NB: usize = 6;
/// what is reported at each point
pub const ND: usize = 12;
pub struct Air {
    pub s: Sphere, pub v: Layers, fft: Fft,
    pub a: State, pub b: State,
    pub phis: Vec<[f32; 2]>, pub clim: Vec<C>, pub force: State, pub relax: [f32; L],
    pub ground: Vec<f32>, pub diag: Vec<f32>,
    pub dt: f64, pub filter: f32, pub off_centre: f64, pub moist: bool, pub look: bool, pub mass: f64, pub mass0: f64,
    pub hyper: [f64; 4], pub top: [f64; 2],
    solver: Vec<[[f32; L]; L]>, xi: f64, damp: Vec<[C; 2]>, late: Vec<[F4; 4 * L]>, fast: [f32; L],
    x: Vec<[F4; 2 * KI]>, f: Vec<[F4; 4 * KI]>, g: Vec<[F4; 4 * KO]>, y: Vec<[F4; 2 * KO]>,
}
const AW: f32 = 0.53; // Williams's share of the time filter
#[inline(always)] fn lanes_mut(x: &mut [F4; 2 * KI]) -> &mut [f32; 8 * KI] { unsafe { &mut *(x as *mut [F4; 2 * KI] as *mut [f32; 8 * KI]) } }
#[inline(always)] fn lanes(x: &[F4; 2 * KO]) -> &[f32; 8 * KO] { unsafe { &*(x as *const [F4; 2 * KO] as *const [f32; 8 * KO]) } }

impl Air {
    pub fn new() -> Air {
        let mut a = Air { s: Sphere::new(), v: Layers::new(), fft: Fft::new(NLON), a: State::new(), b: State::new(), phis: vec![[0.0; 2]; NS], clim: vec![[0.0; 2 * L]; NS], force: State::new(), relax: [0.0; L], ground: vec![0.0; NB * NLAT * NLON], diag: vec![0.0; ND * NLAT * NLON],
            dt: 900.0, filter: 0.1, off_centre: 0.55, moist: false, look: false, mass: 0.0, mass0: 0.0, hyper: [3.0, 3.0, 3.0, 3.0], top: [2.0, 8.0], solver: vec![], xi: 0.0, damp: vec![], late: vec![[ZERO; 4 * L]; NLAT * NLON / 4], fast: [0.0; L],
            x: vec![[ZERO; 2 * KI]; NS], f: vec![[ZERO; 4 * KI]; (N + 1) * NH], g: vec![[ZERO; 4 * KO]; (N + 1) * NH], y: vec![[ZERO; 2 * KO]; NS] };
        a.settle(900.0); a
    }
    /// prepares the implicit step for a time interval `two` (twice the time step, except when starting)
    fn settle(&mut self, two: f64) {
        self.xi = self.off_centre * two; self.solver = self.v.solve(self.xi);
        // the smallest waves are worn away: hours for the last wave number, for vorticity, divergence, temperature, humidity
        self.damp = (0..=N + 1).map(|n| {
            let r = (n * (n + 1)) as f64 / (N * (N + 1)) as f64; let mut o = [[0f32; 2 * L]; 2];
            for k in 0..L { let r8 = r * r * r * r; let sponge = if k < 2 { r / (self.top[k] * 3600.0) } else { 0.0 }; let f = |h: f64| (1.0 / (1.0 + two * (r8 / (h * 3600.0) + sponge))) as f32; o[0][k] = f(self.hyper[0]); o[0][L + k] = f(self.hyper[1]); o[1][k] = f(self.hyper[2]); o[1][L + k] = f(self.hyper[3]); }
            o
        }).collect();
    }
    /// coefficients of everything the grid needs, from the state at time t
    fn unfold(&mut self) {
        let (o, e, st) = (self.s.off, &self.s.eps, &self.b); let zero = [0f32; 2 * L];
        for m in 0..=N { for n in m..=N + 1 {
            let i = o[m] + n - m; let r = lanes_mut(&mut self.x[i]); *r = [0.0; 8 * KI]; let (nn, mm) = (n as f64, m as f64);
            let (z, d) = (&st.z[i], &st.d[i]);
            let c0 = if n > 0 { (A * mm / (nn * (nn + 1.0))) as f32 } else { 0.0 }; let c1 = if n > m { (A * e[i] / nn) as f32 } else { 0.0 }; let c2 = if n <= N { (A * e[i + 1] / (nn + 1.0)) as f32 } else { 0.0 };
            let (zm, dm) = if n > m { (&st.z[i - 1], &st.d[i - 1]) } else { (&zero, &zero) }; let (zp, dp) = if n <= N { (&st.z[i + 1], &st.d[i + 1]) } else { (&zero, &zero) };
            for k in 0..L {
                let (kr, ki) = (k, L + k); let h = 4 * KI;
                r[k] = z[kr]; r[h + k] = z[ki]; r[L + k] = d[kr]; r[h + L + k] = d[ki];
                r[2 * L + k] = c0 * d[ki] - c1 * zm[kr] + c2 * zp[kr]; r[h + 2 * L + k] = -c0 * d[kr] - c1 * zm[ki] + c2 * zp[ki];
                r[3 * L + k] = c0 * z[ki] + c1 * dm[kr] - c2 * dp[kr]; r[h + 3 * L + k] = -c0 * z[kr] + c1 * dm[ki] - c2 * dp[ki];
                r[4 * L + k] = st.t[i][kr]; r[h + 4 * L + k] = st.t[i][ki]; r[5 * L + k] = st.q[i][kr]; r[h + 5 * L + k] = st.q[i][ki];
            }
            let h = 4 * KI; let p = st.p[i]; r[6 * L] = p[0]; r[h + 6 * L] = p[1]; r[6 * L + 1] = -(m as f32) * p[1]; r[h + 6 * L + 1] = m as f32 * p[0];
            let c1 = if n > m { (-(nn - 1.0) * e[i]) as f32 } else { 0.0 }; let c2 = if n <= N { ((nn + 2.0) * e[i + 1]) as f32 } else { 0.0 }; let (pm, pp) = (if n > m { st.p[i - 1] } else { [0.0; 2] }, if n <= N { st.p[i + 1] } else { [0.0; 2] });
            r[6 * L + 2] = c1 * pm[0] + c2 * pp[0]; r[h + 6 * L + 2] = c1 * pm[1] + c2 * pp[1];
        } }
    }
    /// to the grid, one pair of latitudes at a time; what happens in each column; and back
    fn columns(&mut self, start: bool) {
        let z0 = [ZERO; W]; let mut zr = vec![vec![z0; NLON]; KI / W]; let mut zi = zr.clone(); let mut wr = vec![vec![z0; NLON]; KO / W]; let mut wi = wr.clone(); let (mut t1, mut t2) = (vec![z0; NLON], vec![z0; NLON]);
        let sky = Sky::new(&self.v); let mut mass = 0.0; let mut top = [ZERO; L];
        for j in 0..NH {
            for b in 0..KI / W {
                let (r, i) = (&mut zr[b], &mut zi[b]); for k in N + 1..NLON - N { r[k] = z0; i[k] = z0; }
                for m in 0..=N { let f = &self.f[m * NH + j]; for l in 0..W { let (nr, ni, sr, si) = (f[W * b + l], f[KI + W * b + l], f[2 * KI + W * b + l], f[3 * KI + W * b + l]); r[m][l] = nr - si; i[m][l] = ni + sr; if m > 0 { r[NLON - m][l] = nr + si; i[NLON - m][l] = sr - ni; } } }
                self.fft.run(i, r, &mut t1, &mut t2);
            }
            let mu = self.s.mu[j]; let c2 = 1.0 - mu * mu; let mut sum = [0f64; 2];
            for h in 0..2 {
                let f = if h == 0 { 2.0 * OMEGA * mu } else { -2.0 * OMEGA * mu }; let row = if h == 0 { j } else { NLAT - 1 - j };
                for i in (0..NLON).step_by(4) {
                    let mut x = [ZERO; 4 * KI]; let mut y = [ZERO; 4 * KO];
                    for b in 0..KI / W { let z = if h == 0 { &zr[b] } else { &zi[b] }; for l in 0..W { let t = transpose(z[i][l], z[i + 1][l], z[i + 2][l], z[i + 3][l]); for c in 0..4 { x[4 * (W * b + l) + c] = t[c]; } } }
                    let at = row * NLON + i; motion(&x, &mut y, &self.v, f as f32, c2); for k in 0..L { top[k] = top[k].max(y[2 * L + k]); }
                    if self.moist || self.look {
                        // the weather acts one step late, from the state the step starts from: anything that damps would otherwise feed a false oscillation
                        let mut w = [ZERO; 4 * L]; sky.weather(&x, &mut w, &self.ground, &mut self.diag, at, c2, self.dt as f32, self.moist, self.look);
                        let old = &mut self.late[at / 4]; let now = if start { &w } else { &*old }; for k in 0..L { y[k] += now[k]; y[L + k] += now[L + k]; y[3 * L + k] += now[2 * L + k]; y[6 * L + k] += now[3 * L + k]; } *old = w;
                    }
                    for v in y[9 * L + 1].lanes() { sum[h] += v as f64; }
                    for b in 0..KO / W { let z = if h == 0 { &mut wr[b] } else { &mut wi[b] }; for l in 0..W { let q = 4 * (W * b + l); let t = transpose(y[q], y[q + 1], y[q + 2], y[q + 3]); for c in 0..4 { z[i + c][l] = t[c]; } } }
                }
            }
            mass += self.s.w[j] * (sum[0] + sum[1]) / (2 * NLON) as f64;
            let s = (0.5 * self.s.w[j] / NLON as f64) as f32;
            for b in 0..KO / W {
                self.fft.run(&mut wr[b], &mut wi[b], &mut t1, &mut t2); let (r, i) = (&wr[b], &wi[b]);
                for m in 0..=N { let o = if m == 0 { 0 } else { NLON - m }; let g = &mut self.g[m * NH + j]; for l in 0..W {
                    let (nr, ni) = (r[m][l] + r[o][l], i[m][l] - i[o][l]); let (sr, si) = (i[m][l] + i[o][l], r[o][l] - r[m][l]); let q = W * b + l;
                    g[q] = (nr + sr) * s; g[KO + q] = (ni + si) * s; g[2 * KO + q] = (nr - sr) * s; g[3 * KO + q] = (ni - si) * s;
                } }
            }
        }
        self.mass = mass; for k in 0..L { let t = top[k].lanes(); self.fast[k] = (2.0 * t[0].max(t[1]).max(t[2]).max(t[3])).sqrt(); }
    }
    /// one step: `two` is the interval between the state before and the state after
    fn advance(&mut self, two: f64, start: bool, keep_mass: f64) {
        self.unfold(); self.s.inverse(&self.x, &mut self.f); self.columns(start); self.s.forward(&self.g, &mut self.y);
        let (o, e) = (self.s.off, &self.s.eps); let (xi, al) = (self.xi as f32, self.off_centre as f32); let h = 4 * KO; let ia = (1.0 / A) as f32; let two = two as f32; let nu = 0.5 * self.filter;
        let mut g = [[0f32; L]; L]; let mut tau = g; let mut ds = [0f32; L]; for k in 0..L { ds[k] = self.v.ds[k] as f32; for i in 0..L { g[k][i] = self.v.g[k][i] as f32; tau[k][i] = self.v.tau[k][i] as f32; } } let rt = (RD * TR) as f32;
        // where a wind crosses more than a wave can bear in one step, the shortest waves of that layer are held back
        let mut brake = [[1f32; L]; N + 1]; for k in 0..L { let most = 0.92 * A as f32 / (self.fast[k].max(1.0) * 0.5 * two); for n in 0..=N { let x = n as f32 - most; if x > 0.0 { brake[n][k] = 1.0 / (1.0 + 0.5 * x * x); } } }
        for m in 0..=N { for n in m..=N {
            let i = o[m] + n - m; let (nn, mm) = (n as f32, m as f32); let br = &brake[n]; let c = ((n * (n + 1)) as f64 / (A * A)) as f32;
            let cp = nn * e[i + 1] as f32 * ia; let cm = if n > m { (nn + 1.0) * e[i] as f32 * ia } else { 0.0 }; let mi = mm * ia;
            let y = lanes(&self.y[i]); let yp = lanes(&self.y[i + 1]); let ym = lanes(&self.y[if n > m { i - 1 } else { i }]);
            let damp = self.damp[n]; let sol = &self.solver[n];
            for ri in 0..2 {
                // i m X: the real part takes minus the imaginary one
                let (o0, o1, sg) = if ri == 0 { (0, h, -mi) } else { (h, 0, mi) }; let kk = ri * L;
                let (mut nz, mut nd, mut nt, mut nq) = ([0f32; L], [0f32; L], [0f32; L], [0f32; L]);
                for k in 0..L {
                    nz[k] = sg * y[o1 + L + k] - cp * yp[o0 + k] + cm * ym[o0 + k] + self.force.z[i][kk + k];
                    nd[k] = sg * y[o1 + k] + cp * yp[o0 + L + k] - cm * ym[o0 + L + k] + c * (y[o0 + 2 * L + k] + self.phis[i][ri]) + self.force.d[i][kk + k];
                    nt[k] = y[o0 + 3 * L + k] - (sg * y[o1 + 4 * L + k] + cp * yp[o0 + 5 * L + k] - cm * ym[o0 + 5 * L + k]) + self.force.t[i][kk + k] + self.relax[k] * (self.clim[i][kk + k] - self.a.t[i][kk + k]);
                    nq[k] = y[o0 + 6 * L + k] - (sg * y[o1 + 7 * L + k] + cp * yp[o0 + 8 * L + k] - cm * ym[o0 + 8 * L + k]) + self.force.q[i][kk + k];
                }
                let np = y[o0 + 9 * L] + self.force.p[i][ri];
                let mut tt = [0f32; L]; for k in 0..L { tt[k] = self.a.t[i][kk + k] + xi * nt[k]; } let pp = self.a.p[i][ri] + xi * np;
                let mut r = [0f32; L]; for k in 0..L { let mut s = rt * pp; for l in k..L { s += g[k][l] * tt[l]; } r[k] = self.a.d[i][kk + k] + xi * (nd[k] + c * s); }
                let mut db = [0f32; L]; for k in 0..L { let mut s = 0.0; for l in 0..L { s += sol[k][l] * r[l]; } db[k] = s; }
                let mut dp = 0.0; for k in 0..L { dp += ds[k] * db[k]; }
                let put = |a: &mut f32, b: &mut f32, x: f32| { let d = if start { 0.0 } else { nu * (*a - 2.0 * *b + x) }; *a = *b + AW * d; *b = x + (AW - 1.0) * d; };
                for k in 0..L {
                    let mut s = 0.0; for l in 0..=k { s += tau[k][l] * db[l]; } let tb = tt[k] - xi * s; let q = kk + k;
                    let zn = (self.a.z[i][q] + two * nz[k]) * damp[0][k] * br[k]; let dn = (self.a.d[i][q] + (db[k] - self.a.d[i][q]) / al) * damp[0][L + k] * br[k];
                    let tn = (self.a.t[i][q] + (tb - self.a.t[i][q]) / al) * damp[1][k] * br[k]; let qn = (self.a.q[i][q] + two * nq[k]) * damp[1][L + k] * br[k];
                    put(&mut self.a.z[i][q], &mut self.b.z[i][q], zn); put(&mut self.a.d[i][q], &mut self.b.d[i][q], dn); put(&mut self.a.t[i][q], &mut self.b.t[i][q], tn); put(&mut self.a.q[i][q], &mut self.b.q[i][q], qn);
                }
                let pn = self.a.p[i][ri] + (pp - xi * dp - self.a.p[i][ri]) / al; put(&mut self.a.p[i][ri], &mut self.b.p[i][ri], pn);
            }
        } }
        // the air weighs the same from one step to the next
        if keep_mass > 0.0 { let d = ((keep_mass / self.mass).ln() * 2f64.sqrt()) as f32; self.a.p[0][0] += d; self.b.p[0][0] += d; }
    }
    /// starts from the state b: half a step forward, then a step across it, and the leapfrog can run
    pub fn start(&mut self) { let dt = self.dt; self.a = self.b.clone(); self.settle(dt / 2.0); self.advance(dt / 2.0, true, 0.0); self.mass0 = self.mass; self.settle(dt); let first = self.a.clone(); self.advance(dt, true, 0.0); self.a = first; self.settle(2.0 * dt); }
    pub fn step(&mut self, n: usize) { for _ in 0..n { self.advance(2.0 * self.dt, false, self.mass0); } }
}

/// the motion of the air in four columns: what the equations say, minus the part of the fast waves that the implicit step takes care of
#[inline(always)]
fn motion(x: &[F4; 4 * KI], y: &mut [F4; 4 * KO], v: &Layers, f: f32, c2: f64) {
    let (z, d, u, w, t, q) = (&x[0..L], &x[L..2 * L], &x[2 * L..3 * L], &x[3 * L..4 * L], &x[4 * L..5 * L], &x[5 * L..6 * L]); let (pl, pm) = (x[6 * L + 1], x[6 * L + 2]);
    let c2i = F4::s((1.0 / c2) as f32); let c2a = F4::s((1.0 / (c2 * A)) as f32); let ra = F4::s((RD / A) as f32); let kap = KAPPA as f32; let ktr = (KAPPA * TR) as f32; let f = F4::s(f);
    let (mut adv, mut ca, mut cd) = ([ZERO; L], [ZERO; L], [ZERO; L]); let (mut sa, mut sd) = (ZERO, ZERO);
    for k in 0..L { let ds = v.ds[k] as f32; adv[k] = (u[k] * pl + w[k] * pm) * c2a; sa += adv[k] * ds; sd += d[k] * ds; ca[k] = sa; cd[k] = sd; }
    let tot = sa + sd; let mut dn = [ZERO; L]; for k in 0..L - 1 { dn[k] = tot * HALF[k + 1] as f32 - ca[k] - cd[k]; }
    for k in 0..L {
        let hd = F4::s((0.5 / v.ds[k]) as f32); let up = if k > 0 { dn[k - 1] * hd } else { ZERO }; let dw = dn[k] * hd; let (a, b) = (if k > 0 { k - 1 } else { k }, if k < L - 1 { k + 1 } else { k });
        let lift = |s: &[F4]| dw * (s[b] - s[k]) + up * (s[k] - s[a]); let za = z[k] + f;
        y[k] = (za * w[k] - lift(u) - ra * t[k] * pl) * c2i; y[L + k] = (-(za * u[k]) - lift(w) - ra * t[k] * pm) * c2i;
        y[2 * L + k] = (u[k] * u[k] + w[k] * w[k]) * c2i * 0.5;
        let ld = if k > 0 { (v.ln[k] / v.ds[k]) as f32 } else { 0.0 }; let al = v.al[k] as f32; let (pa, pd) = if k > 0 { (ca[k - 1], cd[k - 1]) } else { (ZERO, ZERO) };
        let om = adv[k] - (pa + pd) * ld - (adv[k] + d[k]) * al;
        y[3 * L + k] = t[k] * d[k] - lift(t) + t[k] * om * kap + (adv[k] - pa * ld - adv[k] * al) * ktr;
        y[4 * L + k] = u[k] * t[k] * c2i; y[5 * L + k] = w[k] * t[k] * c2i;
        y[6 * L + k] = q[k] * d[k] - lift(q); y[7 * L + k] = u[k] * q[k] * c2i; y[8 * L + k] = w[k] * q[k] * c2i;
    }
    y[9 * L] = -sa; y[9 * L + 1] = x[6 * L].exp();
}

impl Air {
    /// fields on the grid to coefficients. `all` for a whole state, otherwise only the height of the ground (times gravity), read as the first field
    pub fn absorb(&mut self, grid: &[f32], all: bool) {
        const S: usize = NLAT * NLON; let (mut r, mut i, mut t1, mut t2) = (vec![[ZERO; W]; NLON], vec![[ZERO; W]; NLON], vec![[ZERO; W]; NLON], vec![[ZERO; W]; NLON]);
        // lanes: A and B hold the wind over cos(latitude), then temperature, humidity, pressure
        for j in 0..NH {
            let ci = 1.0 / (1.0 - self.s.mu[j] * self.s.mu[j]).sqrt(); let s = 0.5 * self.s.w[j] / NLON as f64;
            for b in 0..KO / W {
                for x in 0..NLON { let mut v = [[0f32; 16]; 2]; for l in 0..16 { let q = 16 * b + l; let (f, c) = if all { if q < 2 * L { (q, ci as f32) } else if q <= 4 * L { (q, 1.0) } else { continue; } } else if q == 0 { (0, 1.0) } else { continue; }; for h in 0..2 { let row = if h == 0 { j } else { NLAT - 1 - j }; v[h][l] = grid[f * S + row * NLON + x] * c; } }
                    for l in 0..W { r[x][l] = F4::of(v[0][4 * l], v[0][4 * l + 1], v[0][4 * l + 2], v[0][4 * l + 3]); i[x][l] = F4::of(v[1][4 * l], v[1][4 * l + 1], v[1][4 * l + 2], v[1][4 * l + 3]); } }
                self.fft.run(&mut r, &mut i, &mut t1, &mut t2);
                for m in 0..=N { let o = if m == 0 { 0 } else { NLON - m }; let g = &mut self.g[m * NH + j]; for l in 0..W { let (nr, ni) = (r[m][l] + r[o][l], i[m][l] - i[o][l]); let (sr, si) = (i[m][l] + i[o][l], r[o][l] - r[m][l]); let q = W * b + l; let s = s as f32; g[q] = (nr + sr) * s; g[KO + q] = (ni + si) * s; g[2 * KO + q] = (nr - sr) * s; g[3 * KO + q] = (ni - si) * s; } }
            }
        }
        self.s.forward(&self.g, &mut self.y); let (o, e) = (self.s.off, &self.s.eps); let h = 4 * KO; let ia = (1.0 / A) as f32;
        for m in 0..=N { for n in m..=N + 1 { let i = o[m] + n - m; let y = lanes(&self.y[i]);
            if !all { self.phis[i] = if n <= N { [y[0], y[h]] } else { [0.0; 2] }; continue; }
            if n > N { for x in [&mut self.b.z[i], &mut self.b.d[i], &mut self.b.t[i], &mut self.b.q[i]] { *x = [0.0; 2 * L]; } self.b.p[i] = [0.0; 2]; continue; }
            let yp = lanes(&self.y[i + 1]); let ym = lanes(&self.y[if n > m { i - 1 } else { i }]); let cp = n as f32 * e[i + 1] as f32 * ia; let cm = if n > m { (n + 1) as f32 * e[i] as f32 * ia } else { 0.0 }; let mi = m as f32 * ia;
            for ri in 0..2 { let (o0, o1, sg) = if ri == 0 { (0, h, -mi) } else { (h, 0, mi) }; for k in 0..L { let q = ri * L + k;
                self.b.z[i][q] = sg * y[o1 + L + k] - cp * yp[o0 + k] + cm * ym[o0 + k]; self.b.d[i][q] = sg * y[o1 + k] + cp * yp[o0 + L + k] - cm * ym[o0 + L + k];
                self.b.t[i][q] = y[o0 + 2 * L + k] - if i == 0 && ri == 0 { (TR * 2f64.sqrt()) as f32 } else { 0.0 }; self.b.q[i][q] = y[o0 + 3 * L + k]; }
                self.b.p[i][ri] = y[o0 + 4 * L]; }
        } }
    }
    pub fn flap(&mut self, lat: f64, lon: f64, speed: f64, size: f64) {
        let (mu, lon) = (lat.to_radians().sin(), lon.to_radians()); let s = (1.0 - mu * mu).max(0.0).sqrt(); let r = size * 1000.0 / A;
        // a round whirl: its spin is a bell of radius `size`; the fastest wind around it is about 0.32 times radius times spin
        let amp = speed / (0.32 * size * 1000.0) * core::f64::consts::PI * 2.0 * r * r; let mut pmm = 0.5f64.sqrt();
        for m in 0..=N {
            if m > 0 { pmm *= ((2 * m + 1) as f64 / (2 * m) as f64).sqrt() * s; } let (mut a, mut b) = (0.0, pmm); let (cr, ci) = ((m as f64 * lon).cos(), -(m as f64 * lon).sin());
            for n in m..=N { let i = self.s.off[m] + n - m; if n > m { let v = (mu * b - self.s.eps[i - 1] * a) / self.s.eps[i]; a = b; b = v; } if n == 0 { continue; }
                let f = amp / (2.0 * core::f64::consts::PI) * b * (-0.5 * (n * (n + 1)) as f64 * r * r).exp();
                for (k, w) in [(L - 1, 1.0), (L - 2, 0.8), (L - 3, 0.3)] { for st in [&mut self.a, &mut self.b] { st.z[i][k] += (f * cr * w) as f32; st.z[i][L + k] += (f * ci * w) as f32; } }
            }
        }
    }
    /// the reverse of `absorb`: the state now, on the grid
    pub fn spread(&mut self, grid: &mut [f32]) {
        const S: usize = NLAT * NLON; self.unfold(); self.s.inverse(&self.x, &mut self.f); let z0 = [ZERO; W]; let (mut r, mut i, mut t1, mut t2) = (vec![z0; NLON], vec![z0; NLON], vec![z0; NLON], vec![z0; NLON]);
        for j in 0..NH { let ci = (1.0 / (1.0 - self.s.mu[j] * self.s.mu[j]).sqrt()) as f32; for b in 0..KI / W {
            for k in N + 1..NLON - N { r[k] = z0; i[k] = z0; }
            for m in 0..=N { let f = &self.f[m * NH + j]; for l in 0..W { let (nr, ni, sr, si) = (f[W * b + l], f[KI + W * b + l], f[2 * KI + W * b + l], f[3 * KI + W * b + l]); r[m][l] = nr - si; i[m][l] = ni + sr; if m > 0 { r[NLON - m][l] = nr + si; i[NLON - m][l] = sr - ni; } } }
            self.fft.run(&mut i, &mut r, &mut t1, &mut t2);
            for l in 0..16 { let q = 16 * b + l; if q < 2 * L || q > 6 * L { continue; } let (c, a) = if q < 4 * L { (ci, 0.0) } else if q < 5 * L { (1.0, TR as f32) } else { (1.0, 0.0) };
                for x in 0..NLON { grid[(q - 2 * L) * S + j * NLON + x] = r[x][l / 4].lanes()[l % 4] * c + a; grid[(q - 2 * L) * S + (NLAT - 1 - j) * NLON + x] = i[x][l / 4].lanes()[l % 4] * c + a; } }
        } }
    }
}
