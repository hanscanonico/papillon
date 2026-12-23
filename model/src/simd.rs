//! Four numbers at a time. Only plain WebAssembly SIMD: every operation is defined to the last bit,
//! so the same start gives the same weather on every machine.
use core::arch::wasm32::*;
use core::ops::{Add, AddAssign, Div, Mul, MulAssign, Neg, Sub, SubAssign};

#[derive(Clone, Copy)]
#[repr(transparent)]
pub struct F4(pub v128);

macro_rules! op { ($t:ident, $f:ident, $i:ident) => { impl $t for F4 { type Output = F4; #[inline(always)] fn $f(self, o: F4) -> F4 { F4($i(self.0, o.0)) } } }; }
op!(Add, add, f32x4_add);
op!(Sub, sub, f32x4_sub);
op!(Mul, mul, f32x4_mul);
op!(Div, div, f32x4_div);
impl Neg for F4 { type Output = F4; #[inline(always)] fn neg(self) -> F4 { F4(f32x4_neg(self.0)) } }
impl AddAssign for F4 { #[inline(always)] fn add_assign(&mut self, o: F4) { *self = *self + o; } }
impl SubAssign for F4 { #[inline(always)] fn sub_assign(&mut self, o: F4) { *self = *self - o; } }
impl MulAssign for F4 { #[inline(always)] fn mul_assign(&mut self, o: F4) { *self = *self * o; } }
impl Mul<f32> for F4 { type Output = F4; #[inline(always)] fn mul(self, o: f32) -> F4 { self * F4::s(o) } }
impl Add<f32> for F4 { type Output = F4; #[inline(always)] fn add(self, o: f32) -> F4 { self + F4::s(o) } }
impl Sub<f32> for F4 { type Output = F4; #[inline(always)] fn sub(self, o: f32) -> F4 { self - F4::s(o) } }

/// a mask: all ones or all zeros in each lane
#[derive(Clone, Copy)]
pub struct M4(pub v128);
impl M4 {
    #[inline(always)] pub fn and(self, o: M4) -> M4 { M4(v128_and(self.0, o.0)) }
    #[inline(always)] pub fn or(self, o: M4) -> M4 { M4(v128_or(self.0, o.0)) }
    #[inline(always)] pub fn not(self) -> M4 { M4(v128_not(self.0)) }
    #[inline(always)] pub fn any(self) -> bool { v128_any_true(self.0) }
    /// a where the mask is set, b elsewhere
    #[inline(always)] pub fn pick(self, a: F4, b: F4) -> F4 { F4(v128_bitselect(a.0, b.0, self.0)) }
}

pub const ZERO: F4 = F4(f32x4(0.0, 0.0, 0.0, 0.0));
impl F4 {
    #[inline(always)] pub fn s(x: f32) -> F4 { F4(f32x4_splat(x)) }
    #[inline(always)] pub fn of(a: f32, b: f32, c: f32, d: f32) -> F4 { F4(f32x4(a, b, c, d)) }
    #[inline(always)] pub fn min(self, o: F4) -> F4 { F4(f32x4_pmin(self.0, o.0)) }
    #[inline(always)] pub fn max(self, o: F4) -> F4 { F4(f32x4_pmax(self.0, o.0)) }
    #[inline(always)] pub fn sqrt(self) -> F4 { F4(f32x4_sqrt(self.0)) }
    #[inline(always)] pub fn gt(self, o: F4) -> M4 { M4(f32x4_gt(self.0, o.0)) }
    #[inline(always)] pub fn lt(self, o: F4) -> M4 { M4(f32x4_lt(self.0, o.0)) }
    #[inline(always)] pub fn lanes(self) -> [f32; 4] { [f32x4_extract_lane::<0>(self.0), f32x4_extract_lane::<1>(self.0), f32x4_extract_lane::<2>(self.0), f32x4_extract_lane::<3>(self.0)] }
    /// e to the x (Cephes), good to one part in ten million
    #[inline(always)]
    pub fn exp(self) -> F4 {
        let x = self.max(F4::s(-87.0)).min(F4::s(88.0));
        let n = F4(f32x4_floor((x * 1.442_695_04 + 0.5).0));
        let x = x - n * 0.693_359_375 + n * 2.121_944_4e-4;
        let z = x * x;
        let y = ((((x * 1.987_569_2e-4 + 1.398_2e-3) * x + 8.333_452e-3) * x + 4.166_579_6e-2) * x + 1.666_666_5e-1) * x + 5.000_000_1e-1;
        let y = y * z + x + 1.0;
        let e = i32x4_shl(i32x4_add(i32x4_trunc_sat_f32x4(n.0), i32x4_splat(127)), 23);
        y * F4(e)
    }
    /// natural logarithm (Cephes), for x > 0
    #[inline(always)]
    pub fn ln(self) -> F4 {
        let b = self.0;
        let e = i32x4_sub(u32x4_shr(b, 23), i32x4_splat(126));
        let m = F4(v128_or(v128_and(b, i32x4_splat(0x007f_ffff)), i32x4_splat(0x3f00_0000)));
        let small = m.lt(F4::s(0.707_106_77));
        let e = F4(f32x4_convert_i32x4(e)) - small.pick(F4::s(1.0), ZERO);
        let x = small.pick(m + m, m) - 1.0;
        let z = x * x;
        let y = (((((((x * 7.037_683_6e-2 - 1.151_461e-1) * x + 1.167_699_9e-1) * x - 1.242_014_1e-1) * x + 1.424_932_3e-1) * x - 1.666_805_7e-1) * x + 2.000_071_5e-1) * x - 2.499_999_4e-1) * x + 3.333_333_1e-1;
        let y = y * x * z - e * 2.121_944_4e-4 - z * 0.5;
        x + y + e * 0.693_359_375
    }
}
/// turns four rows of four into four columns of four
#[inline(always)]
pub fn transpose(a: F4, b: F4, c: F4, d: F4) -> [F4; 4] {
    let (p, q) = (i32x4_shuffle::<0, 4, 1, 5>(a.0, b.0), i32x4_shuffle::<2, 6, 3, 7>(a.0, b.0));
    let (r, s) = (i32x4_shuffle::<0, 4, 1, 5>(c.0, d.0), i32x4_shuffle::<2, 6, 3, 7>(c.0, d.0));
    [F4(i64x2_shuffle::<0, 2>(p, r)), F4(i64x2_shuffle::<1, 3>(p, r)), F4(i64x2_shuffle::<0, 2>(q, s)), F4(i64x2_shuffle::<1, 3>(q, s))]
}
