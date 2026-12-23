//! Papillon: a small model of the whole atmosphere. One file, no import, the same result everywhere.
mod air; mod fft; mod layers; mod simd; mod sphere; mod weather;
use air::*; use sphere::*;
static mut AIR: Option<Air> = None; static mut GRID: Vec<f32> = Vec::new();
#[allow(static_mut_refs)] fn air() -> &'static mut Air { unsafe { AIR.get_or_insert_with(Air::new) } }
#[allow(static_mut_refs)] fn grid() -> &'static mut Vec<f32> { unsafe { if GRID.is_empty() { GRID = vec![0.0; (4 * L + 1) * NLAT * NLON]; } &mut GRID } }

/// 0 largest wave number, 1 latitudes, 2 longitudes, 3 layers, 4 coefficients, 5 ground fields, 6 reported fields
#[no_mangle] pub extern "C" fn size(i: u32) -> u32 { [N, NLAT, NLON, L, NS, NB, ND][i as usize] as u32 }
/// where things are in memory: 0 grid (for the start), 1 ground, 2 report, 3 to 7 state now, 8 to 12 state before, 13 height of the ground, 14 climate, 15 to 19 correction, 20 relaxation
#[no_mangle] pub extern "C" fn place(i: u32) -> *mut f32 {
    let a = air(); match i { 0 => grid().as_mut_ptr(), 1 => a.ground.as_mut_ptr(), 2 => a.diag.as_mut_ptr(), 3 => a.b.z.as_mut_ptr() as _, 4 => a.b.d.as_mut_ptr() as _, 5 => a.b.t.as_mut_ptr() as _, 6 => a.b.q.as_mut_ptr() as _, 7 => a.b.p.as_mut_ptr() as _,
        8 => a.a.z.as_mut_ptr() as _, 9 => a.a.d.as_mut_ptr() as _, 10 => a.a.t.as_mut_ptr() as _, 11 => a.a.q.as_mut_ptr() as _, 12 => a.a.p.as_mut_ptr() as _, 13 => a.phis.as_mut_ptr() as _, 14 => a.clim.as_mut_ptr() as _,
        15 => a.force.z.as_mut_ptr() as _, 16 => a.force.d.as_mut_ptr() as _, 17 => a.force.t.as_mut_ptr() as _, 18 => a.force.q.as_mut_ptr() as _, 19 => a.force.p.as_mut_ptr() as _, _ => a.relax.as_mut_ptr() }
}
#[no_mangle] pub extern "C" fn latitude(j: u32) -> f64 { let j = j as usize; let s = &air().s; let x = if j < NH { s.mu[j] } else { -s.mu[NLAT - 1 - j] }; x.asin().to_degrees() }
#[no_mangle] pub extern "C" fn layer(k: u32) -> f64 { air().v.full[k as usize] }
/// 0 time step, 1 filter, 2 implicit share, 3 weather on, 4 report on, 5 to 8 smallest waves (hours: vorticity, divergence, temperature, humidity), 9 and 10 top of the air
#[no_mangle] pub extern "C" fn set(i: u32, x: f64) { let a = air(); match i { 0 => a.dt = x, 1 => a.filter = x as f32, 2 => a.off_centre = x, 3 => a.moist = x != 0.0, 4 => a.look = x != 0.0, 5..=8 => a.hyper[i as usize - 5] = x, 9 | 10 => a.top[i as usize - 9] = x, _ => {} } }
#[no_mangle] pub extern "C" fn mass() -> f64 { air().mass }
/// from the grid (wind u and v, virtual temperature, humidity on each layer, ln of the pressure at the ground over 1000 hPa) to the state
#[no_mangle] pub extern "C" fn absorb() { air().absorb(grid(), true) }
/// a single field of the grid, turned into coefficients: which = 13 for the height of the ground
#[no_mangle] pub extern "C" fn absorb_ground() { air().absorb(grid(), false) }
/// the state now, back on the grid
#[no_mangle] pub extern "C" fn spread() { air().spread(grid()) }
#[no_mangle] pub extern "C" fn start() { air().start() }
#[no_mangle] pub extern "C" fn step(n: u32) { air().step(n as usize) }
/// the wingbeat: a small whirl in the lowest layers. Place in degrees, strength in metres per second, size in kilometres
#[no_mangle] pub extern "C" fn flap(lat: f64, lon: f64, speed: f64, size: f64) { air().flap(lat, lon, speed, size) }
/// rain and cloud are added up until this is called
#[no_mangle] pub extern "C" fn clear() { for x in air().diag[..2 * NLAT * NLON].iter_mut() { *x = 0.0; } }
