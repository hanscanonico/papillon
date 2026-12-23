// The strip under the globe: thirty-five days in one town. A hundred pale lines are last night's worlds; the two printed on top are the one left alone, in blue, and the one with the wingbeat, in red.
const BLUE = '#0068b7', RED = '#ff524a', NAVY = '#0b2447';
export class Strip {
  constructor(canvas) { this.cv = canvas; this.c = canvas.getContext('2d'); this.o = null; this.key = ''; }
  /** @param o { days, worlds: [world][day] of what `read` gives, two: [days of the first world, days of the second, up to where], pick, wish: day, temp: °C → text, fahrenheit: round numbers in that scale, rain: the word for the bars, dates: day → text, far: day → text } */
  set(o) { this.o = { ...this.o, ...o }; this.key = ''; }
  get box() { const w = this.cv.clientWidth, h = this.cv.clientHeight, s = w < 640; return { w, h, l: s ? 34 : 48, r: s ? 10 : 22, t: 20, b: 22, wet: Math.min(38, h * .26) }; }
  x(day) { const b = this.box; return b.l + day / this.o.days * (b.w - b.l - b.r); }
  dayAt(x) { const b = this.box; return (x - b.l) / (b.w - b.l - b.r) * this.o.days; }
  draw(t) {
    const { cv, c, o } = this; if (!o?.worlds) return; const b = this.box, D = Math.min(2, devicePixelRatio || 1), key = [b.w, b.h, D, t.toFixed(2), o.two?.[2]].join(); if (key === this.key || !b.w) return; this.key = key;
    if (cv.width !== Math.round(b.w * D) || cv.height !== Math.round(b.h * D)) { cv.width = Math.round(b.w * D); cv.height = Math.round(b.h * D); this.back = null; }
    c.setTransform(D, 0, 0, D, 0, 0); c.clearRect(0, 0, b.w, b.h); const n = o.days, top = b.t, low = b.h - b.b - b.wet - 6, floor = b.h - b.b; let lo = 1e9, hi = -1e9; for (const w of [...o.worlds, ...(o.two ?? []).slice(0, 2)]) for (const d of w ?? []) { if (!d) continue; if (d.t < lo) lo = d.t; if (d.t > hi) hi = d.t; } const m = Math.max(3, (hi - lo) * .06); lo -= m; hi += m; const y = v => low - (v - lo) / (hi - lo) * (low - top), X = d => this.x(d);
    c.globalCompositeOperation = 'source-over'; c.font = '13px "Averia Sans"'; c.lineJoin = 'round';
    // the day of the wish
    if (o.wish != null) { c.fillStyle = '#ffe9e7'; c.fillRect(X(o.wish), top - 4, X(o.wish + 1) - X(o.wish), floor - top + 4); }
    c.fillStyle = '#5b6b84'; c.textBaseline = 'middle'; c.textAlign = 'right'; const [q, z] = o.fahrenheit ? [1.8, 32] : [1, 0], u = [5, 10, 20, 40].find(u => (low - top) / (hi - lo) * u / q >= 22) ?? 40; for (let v = Math.ceil((lo * q + z) / u) * u; v <= hi * q + z; v += u) { const Y = y((v - z) / q); if (Y < top + 4 || Y > low - 2) continue; c.fillText(o.temp((v - z) / q), b.l - 8, Y); c.fillRect(b.l, Math.round(Y) - .5, b.w - b.l - b.r, .5); } c.fillText(o.rain, b.l - (b.w < 640 ? 4 : 8), floor - 7);
    // the hundred worlds
    const line = L => { c.beginPath(); L.forEach((d, i) => i ? c.lineTo(X(i + .5), y(d.t)) : c.moveTo(X(.5), y(d.t))); c.stroke(); }; c.globalCompositeOperation = 'multiply'; c.lineWidth = 1; c.strokeStyle = 'rgba(11,36,71,.13)'; o.worlds.forEach(line);
    // rain and snow, then the two lines
    const w = (X(1) - X(0)), bar = (L, ink, dx) => { c.fillStyle = ink; L.forEach((d, i) => { if (!d || d.rain < .25) return; const h = Math.min(1, Math.sqrt(d.rain / 30)) * b.wet, bw = Math.max(2, w * .5), x0 = X(i + .5) - bw / 2 + dx; if (d.flakes < .5) c.fillRect(x0, floor - h, bw, h); else { const q = Math.max(3, bw / 2.4), N = Math.max(1, Math.round(h / (2 * q))); c.strokeStyle = ink; c.lineWidth = Math.max(1.2, q * .32); for (let k = 0; k < N; k++) for (let a = 0; a < 3; a++) { const s = Math.sin(a * Math.PI / 3) * q, e = Math.cos(a * Math.PI / 3) * q, cy = floor - q - k * 2 * q; c.beginPath(); c.moveTo(x0 + bw / 2 - s, cy - e); c.lineTo(x0 + bw / 2 + s, cy + e); c.stroke(); } } }); };
    const [A, B] = o.two ?? [], shift = Math.min(1.5, w * .06); if (A) { bar(A, BLUE, -shift * .5); if (B) bar(B, RED, shift * .5); else bar(A, RED, -shift * .5); c.lineWidth = b.w < 640 ? 2.4 : 3; c.lineCap = 'round'; c.strokeStyle = BLUE; line(A.filter(Boolean)); c.strokeStyle = RED; line((B ?? A).filter(Boolean)); }
    c.globalCompositeOperation = 'source-over'; c.fillStyle = NAVY; c.fillRect(b.l, floor, b.w - b.l - b.r, 1);
    // dates: every week, the day of the wish, and where we are
    c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = '#5b6b84'; const gone = []; const put = (x, s, strong) => { c.font = `${strong ? '700 ' : ''}13px "Averia Sans"`; const W = c.measureText(s).width / 2 + 6, X0 = Math.max(W - 2, Math.min(b.w - W + 2, x)); if (gone.some(([a, z]) => X0 + W > a && X0 - W < z)) return; gone.push([X0 - W, X0 + W]); c.fillStyle = strong ? NAVY : '#5b6b84'; c.fillText(s, X0, b.h - 6); };
    if (o.wish != null) put(X(o.wish + .5), o.dates(o.wish), true); for (let d = 0; d < n; d += b.w < 640 ? 7 : 5) { c.fillStyle = '#5b6b84'; c.fillRect(X(d + .5) - .5, floor, 1, 4); put(X(d + .5), o.dates(d)); }
    const tx = X(Math.max(0, Math.min(n, t))); c.fillStyle = NAVY; c.fillRect(tx - .75, top - 8, 1.5, floor - top + 8); c.beginPath(); c.moveTo(tx - 6, top - 14); c.lineTo(tx + 6, top - 14); c.lineTo(tx, top - 5); c.fill();
  }
}
