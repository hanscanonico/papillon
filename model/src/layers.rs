//! The vertical: ten layers, the weight of the air above, and the matrices of the fast gravity waves.
use crate::sphere::*;
pub struct Layers {
    pub ds: [f64; L], pub full: [f64; L], pub ln: [f64; L], pub al: [f64; L],
    /// height of each layer from the temperatures, and cooling by divergence
    pub g: [[f64; L]; L], pub tau: [[f64; L]; L],
}
impl Layers {
    pub fn new() -> Layers {
        let (mut ds, mut full, mut ln, mut al) = ([0.0; L], [0.0; L], [0.0; L], [0.0; L]);
        for k in 0..L { ds[k] = HALF[k + 1] - HALF[k]; full[k] = 0.5 * (HALF[k] + HALF[k + 1]); if k == 0 { ln[k] = 0.0; al[k] = 2f64.ln(); } else { ln[k] = (HALF[k + 1] / HALF[k]).ln(); al[k] = 1.0 - HALF[k] / ds[k] * ln[k]; } }
        let (mut g, mut tau) = ([[0.0; L]; L], [[0.0; L]; L]);
        for k in 0..L { for j in 0..L { g[k][j] = if j == k { RD * al[k] } else if j > k { RD * ln[j] } else { 0.0 }; tau[k][j] = KAPPA * TR * if j == k { al[k] } else if j < k { ln[k] / ds[k] * ds[j] } else { 0.0 }; } }
        Layers { ds, full, ln, al, g, tau }
    }
    /// for each degree, the inverse of 1 + xi² n(n+1)/a² (G tau + R Tr ds)
    pub fn solve(&self, xi: f64) -> Vec<[[f32; L]; L]> {
        (0..=N + 1).map(|n| {
            let c = xi * xi * (n * (n + 1)) as f64 / (A * A); let mut m = [[0.0; 2 * L]; L];
            for k in 0..L { for j in 0..L { let mut s = RD * TR * self.ds[j]; for i in 0..L { s += self.g[k][i] * self.tau[i][j]; } m[k][j] = c * s + if j == k { 1.0 } else { 0.0 }; } m[k][L + k] = 1.0; }
            for i in 0..L {
                let mut b = i; for r in i..L { if m[r][i].abs() > m[b][i].abs() { b = r; } } m.swap(i, b); let d = m[i][i]; for x in m[i].iter_mut() { *x /= d; } let row = m[i];
                for r in 0..L { if r != i { let f = m[r][i]; for c in 0..2 * L { m[r][c] -= f * row[c]; } } }
            }
            let mut o = [[0f32; L]; L]; for k in 0..L { for j in 0..L { o[k][j] = m[k][L + j] as f32; } } o
        }).collect()
    }
}
