// The globe, printed in two inks: blue for the world left alone, red for the world with the wingbeat. Where they agree, the inks fall on the same place and make one dark line.
const NLAT = 96, NLON = 192, S = NLAT * NLON, TOP = 88.572, GAP = 1.86521, RAD = Math.PI / 180;
export const INK = { blue: [0 / 255, 104 / 255, 183 / 255], red: [255 / 255, 82 / 255, 74 / 255], paper: [1, 1, 1], land: [232 / 255, 235 / 255, 237 / 255] };
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`, READ = `
uniform sampler2D uA0, uA1, uB0, uB1; uniform float uMix;
const vec2 SIZE = vec2(${NLON}., ${NLAT}.);
vec2 place(float lon, float lat) { return vec2(lon / 360. + .5 / SIZE.x, ((${TOP} - lat) / ${GAP} + .5) / SIZE.y); }
/* smooth between the squares of the model: four readings instead of sixteen */
vec4 smoothly(sampler2D s, vec2 uv) { vec2 p = uv * SIZE - .5, f = fract(p), i = p - f; vec2 f2 = f * f, f3 = f2 * f, w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3; vec4 h = vec4(i - .5 + w1 / g0, i + 1.5 + w3 / g1) / SIZE.xyxy; return mix(mix(texture(s, h.zw), texture(s, h.xw), g0.x), mix(texture(s, h.zy), texture(s, h.xy), g0.x), g0.y); }
`;
const BASE_V = HEAD + `void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; gl_Position = vec4(p, 0., 1.); }`;
const BASE_F = HEAD + READ + `
uniform vec2 uMid; uniform float uRad, uClip, uDpr, uLines; uniform mat3 uEye; uniform sampler2D uCoast; uniform vec3 uBlue, uRed, uPaper, uLand; out vec4 o;
/* one line every 4 hPa, a stronger one every 20 */
float lines(float p, float g, float high) { float q = p / 4., k = floor(q + .5), d = abs(q - k) / max(g, 1e-5), w = (mod(k, 5.) == 0. ? .95 : .55) * uDpr, few = smoothstep(.0012, .004, g * uDpr), many = 1. - smoothstep(.16, .34, g * uDpr); return (1. - smoothstep(w - .5, w + .7, d)) * few * many * (1. - .85 * smoothstep(1400., 2600., high)); }
void main() {
  vec2 p = (gl_FragCoord.xy - uMid) / uRad; float r = length(p), px = 1. / uRad, left = uClip - r * uRad, inside = clamp(left + .5, 0., 1.); if (inside <= 0.) { o = vec4(uPaper, 1.); return; }
  float z = sqrt(max(0., 1. - r * r)); vec3 e = uEye * vec3(p, z); float lat = asin(clamp(e.z, -1., 1.)) / ${RAD}, lon = atan(e.y, e.x) / ${RAD};
  float c = texture(uCoast, vec2(lon / 360. + .5, (90. - lat) / 180.)).r * 255. - 128., cg = max(fwidth(c), 1e-3); if (cg > 40.) cg = 1.; float land = clamp(c / cg + .5, 0., 1.), shore = (1. - smoothstep(.2 * uDpr, .9 * uDpr, abs(c) / cg)) * smoothstep(.05, .3, z);
  vec3 col = mix(uPaper, uLand, land); col *= 1. - .30 * shore;
  vec2 uv = place(lon < 0. ? lon + 360. : lon, lat); vec4 a = mix(smoothly(uA0, uv), smoothly(uA1, uv), uMix), b = mix(smoothly(uB0, uv), smoothly(uB1, uv), uMix); float edge = smoothstep(.06, .3, z);
  float ga = fwidth(a.x) / 4., gb = fwidth(b.x) / 4.; if (ga > 3.) ga = 1.; if (gb > 3.) gb = 1.;
  col *= mix(vec3(1.), uBlue, lines(a.x, ga, a.w) * edge * uLines); col *= mix(vec3(1.), uRed, lines(b.x, gb, a.w) * edge * uLines);
  float rim = 1. - smoothstep(0., 1.4 * uDpr, left); col *= 1. - .55 * rim; o = vec4(mix(uPaper, col, inside), 1.);
}`;
// one drop for each point of a sunflower on the sphere: its size is the rain there; below freezing it is a small star
const DROP_V = HEAD + READ + `
in vec4 aAt; uniform mat3 uEye; uniform vec2 uMid, uRes; uniform float uRad, uClip, uDpr, uStep, uWhich; out float vR, vSnow, vS;
void main() {
  vec3 q = aAt.xyz * uEye; vec2 uv = place(aAt.w, asin(aAt.z) / ${RAD}); vec4 f = uWhich < .5 ? mix(textureLod(uA0, uv, 0.), textureLod(uA1, uv, 0.), uMix) : mix(textureLod(uB0, uv, 0.), textureLod(uB1, uv, 0.), uMix);
  float rain = max(0., f.y - .12), r = min(.50, .17 * pow(rain, .42)) * uStep * smoothstep(0., .05, rain); vSnow = 1. - smoothstep(-.5, 1.5, f.z); r *= mix(1., 1.35, vSnow) * mix(.55, 1., smoothstep(0., .5, q.z)); vR = r; vS = 2. * r + 2.; gl_PointSize = vS;
  gl_Position = r < .3 || q.z < .02 || length(q.xy) * uRad > uClip - r ? vec4(2., 2., 2., 1.) : vec4((uMid + q.xy * uRad) / uRes * 2. - 1., 0., 1.);
}`, DROP_F = HEAD + `
in float vR, vSnow, vS; uniform vec3 uInk; uniform float uDpr; out vec4 o;
void main() { vec2 p = (gl_PointCoord - .5) * vS; float d = length(p), dot = 1. - smoothstep(vR - .5, vR + .5, d); vec2 a = abs(p), b = abs(vec2(.5 * p.x + .866 * p.y, .5 * p.y - .866 * p.x)), c = abs(vec2(.5 * p.x - .866 * p.y, .5 * p.y + .866 * p.x)); float arm = min(a.x, min(b.x, c.x)), w = max(.45, .13 * vR), star = (1. - smoothstep(w - .4, w + .5, arm)) * dot; o = vec4(mix(vec3(1.), uInk, mix(dot, star, step(.5, vSnow))), 1.); }`;
// what the wingbeat has touched, however little: a fine red dust, thicker where the two worlds differ more
const DUST_V = HEAD + `
in vec4 aAt; uniform mat3 uEye; uniform vec2 uMid, uRes; uniform float uRad, uClip, uDpr, uMix, uDust; uniform sampler2D uD0, uD1; out float vA;
void main() { vec3 q = aAt.xyz * uEye; vec2 uv = vec2(aAt.w / 360. + .5 / ${NLON}., ((${TOP} - asin(aAt.z) / ${RAD}) / ${GAP} + .5) / ${NLAT}.); float d = mix(textureLod(uD0, uv, 0.).r, textureLod(uD1, uv, 0.).r, uMix), h = fract(sin(float(gl_VertexID) * 12.9898) * 43758.5453); vA = smoothstep(h - .02, h + .06, d * .9) * uDust; gl_PointSize = 1.5 * uDpr; gl_Position = vA < .02 || q.z < .03 || length(q.xy) * uRad > uClip - uDpr ? vec4(2., 2., 2., 1.) : vec4((uMid + q.xy * uRad) / uRes * 2. - 1., 0., 1.); }`, DUST_F = HEAD + `in float vA; uniform vec3 uInk; out vec4 o; void main() { o = vec4(mix(vec3(1.), uInk, vA * .8), 1.); }`;
export class Globe {
  constructor(canvas, coast) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('no WebGL2'); canvas.addEventListener('webglcontextlost', e => e.preventDefault()); this.canvas = canvas; this.lon = 0; this.lat = 25; this.zoom = 1; this.mid = [.5, .5]; this.size = .46; this.mix = 0; this.dust = 0; this.lines = 1;
    const make = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.bindAttribLocation(p, 0, 'aAt'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
    this.base = make(BASE_V, BASE_F); this.drop = make(DROP_V, DROP_F); this.dusty = make(DUST_V, DUST_F); const tex = (unit, w, h, inside, fmt, type, data) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, inside, w, h, 0, fmt, type, data); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
    tex(0, 2048, 1024, gl.R8, gl.RED, gl.UNSIGNED_BYTE, coast); this.T = [1, 2, 3, 4].map(u => tex(u, NLON, NLAT, gl.RGBA16F, gl.RGBA, gl.FLOAT, new Float32Array(4 * S))); this.D = [5, 6].map(u => tex(u, NLON, NLAT, gl.R8, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(S)));
    this.points(20000); this.held = {}; this.empty = gl.createVertexArray();
  }
  /** drops spread evenly over the sphere */
  points(n) { const { gl } = this; if (this.many && Math.abs(n / this.many - 1) < .12) return; this.many = n = Math.round(n); const a = new Float32Array(4 * n), G = (Math.sqrt(5) - 1) / 2; for (let i = 0; i < n; i++) { const z = 1 - (2 * i + 1) / n, l = (i * G % 1) * 360, c = Math.sqrt(1 - z * z); a[4 * i] = c * Math.cos(l * RAD); a[4 * i + 1] = c * Math.sin(l * RAD); a[4 * i + 2] = z; a[4 * i + 3] = l; } this.vao ??= gl.createVertexArray(); this.buf ??= gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); }
  /** hands over what to draw. a, b: the two worlds, each {p, rain, t} for the earlier and the later moment; d: the difference, 0 to 255 */
  show(a0, a1, b0, b1, d0, d1, high, mix) {
    const { gl, held } = this, put = (i, f) => { if (held[i] === f) return; held[i] = f; const x = this.tmp ??= new Float32Array(4 * S); for (let k = 0; k < S; k++) { x[4 * k] = f.p[k] / 50; x[4 * k + 1] = f.rain[k] ** 2 / 1600; x[4 * k + 2] = f.c[k] / 2; x[4 * k + 3] = high[k]; } gl.activeTexture(gl.TEXTURE1 + i); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NLON, NLAT, gl.RGBA, gl.FLOAT, x); };
    put(0, a0); put(1, a1); put(2, b0); put(3, b1); for (const [i, d] of [[4, d0], [5, d1]]) if (held[i] !== d) { held[i] = d; gl.activeTexture(gl.TEXTURE1 + i); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NLON, NLAT, gl.RED, gl.UNSIGNED_BYTE, d); } this.mix = mix;
  }
  fit(dpr) { const c = this.canvas, w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } this.dpr = dpr; }
  get radius() { return Math.min(this.canvas.width, this.canvas.height) * this.size * this.zoom; }
  /** the globe is seen through a round window that keeps its size when we come closer */
  get window() { return Math.min(this.canvas.width, this.canvas.height) * this.size * Math.min(1, this.zoom); }
  eye() { const l = this.lon * RAD, a = this.lat * RAD, cl = Math.cos(l), sl = Math.sin(l), ca = Math.cos(a), sa = Math.sin(a); return [-sl, cl, 0, -sa * cl, -sa * sl, ca, ca * cl, ca * sl, sa]; }
  /** where a place is on the canvas, in CSS pixels, and whether it faces us (z > 0) */
  project(lat, lon) { const E = this.eye(), l = lon * RAD, a = lat * RAD, v = [Math.cos(a) * Math.cos(l), Math.cos(a) * Math.sin(l), Math.sin(a)], d = i => v[0] * E[i] + v[1] * E[i + 1] + v[2] * E[i + 2], R = this.radius / this.dpr, x = d(0) * R, y = d(3) * R; return { x: this.canvas.clientWidth * this.mid[0] + x, y: this.canvas.clientHeight * this.mid[1] - y, z: Math.hypot(x, y) > this.window / this.dpr ? -1 : d(6) }; }
  /** the place under a point of the canvas, or null beside the globe */
  pick(x, y) { const R = this.radius / this.dpr, a = (x - this.canvas.clientWidth * this.mid[0]) / R, b = -(y - this.canvas.clientHeight * this.mid[1]) / R, r = a * a + b * b; if (r > 1 || Math.sqrt(r) * this.radius > this.window) return null; const z = Math.sqrt(1 - r), E = this.eye(), v = [0, 1, 2].map(i => a * E[i] + b * E[3 + i] + z * E[6 + i]); return { lat: Math.asin(Math.max(-1, Math.min(1, v[2]))) / RAD, lon: Math.atan2(v[1], v[0]) / RAD }; }
  draw() {
    const { gl, base, drop, dusty, dpr } = this, w = this.canvas.width, h = this.canvas.height, R = this.radius, E = this.eye(), mid = [w * this.mid[0], h * (1 - this.mid[1])], step = Math.max(5.2, Math.min(8.4, R / dpr / 52)) * dpr; this.points(Math.min(60000, 4 * Math.PI * R * R / (step * step) * 1.05)); gl.viewport(0, 0, w, h);
    const common = (g, o) => { gl.useProgram(g.p); const u = g.u; gl.uniform2f(u.uMid, ...mid); gl.uniform1f(u.uRad, R); gl.uniform1f(u.uClip, this.window); gl.uniform1f(u.uDpr, dpr); gl.uniformMatrix3fv(u.uEye, false, E); gl.uniform1f(u.uMix, this.mix); if (u.uRes) gl.uniform2f(u.uRes, w, h); ['uA0', 'uA1', 'uB0', 'uB1', 'uD0', 'uD1'].forEach((n, i) => { if (u[n]) gl.uniform1i(u[n], i + 1); }); for (const [k, v] of Object.entries(o)) Array.isArray(v) ? gl.uniform3f(u[k], ...v) : gl.uniform1f(u[k], v); };
    gl.disable(gl.BLEND); gl.bindVertexArray(this.empty); common(base, { uBlue: INK.blue, uRed: INK.red, uPaper: INK.paper, uLand: INK.land, uLines: this.lines }); gl.uniform1i(base.u.uCoast, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_COLOR); gl.bindVertexArray(this.vao); if (this.dust > 0) { common(dusty, { uInk: INK.red, uDust: this.dust }); gl.drawArrays(gl.POINTS, 0, this.many); }
    for (const [k, ink] of [[0, INK.blue], [1, INK.red]]) { common(drop, { uInk: ink, uWhich: k, uStep: step }); gl.drawArrays(gl.POINTS, 0, this.many); } gl.bindVertexArray(null);
  }
}
