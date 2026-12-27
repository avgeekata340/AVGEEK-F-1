// Mesh toolkit + the car model. The car is sculpted from smooth lofts, aerofoil
// sweeps and lathes; nothing on it is a stock box.
// Car space: +z forward, +y up, +x left. Units are metres.
'use strict';
const TAU = Math.PI * 2;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

// Material ids shared with the object shader
const MAT = { PAINT: 0, CARBON: 1, TYRE: 2, RIM: 3, BLACK: 4, RAIN: 5, HELMET: 6, WALL: 7, MIRROR: 8, SUIT: 9,
  MATTE: 10, GLOW: 11, ATLAS: 12, FENCE: 13, STEEL: 14, GLASS: 15, CONCRETE: 16, LED: 17, WEB: 18 };

class Mesh {
  constructor() { this.v = []; this.i = []; this.T = null; }
  at(x, y, z, yaw = 0) { this.T = [x, y, z, Math.sin(yaw), Math.cos(yaw)]; return this; }
  xf(p) {
    const T = this.T; if (!T) return p;
    return [T[0] + p[0] * T[4] + p[2] * T[3], T[1] + p[1], T[2] - p[0] * T[3] + p[2] * T[4]];
  }
  get count() { return this.v.length / 12; }
  put(p, n, u, v, m, c) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], u, v, m, c[0], c[1], c[2]); }
  // A smooth patch: f(u,v) -> [x,y,z]. wrap closes it in v.
  grid(nu, nv, f, m, o = {}) {
    const P = [], W = nv + 1, c = o.c || [1, 1, 1];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) P.push(this.xf(f(i / nu, o.wrap && j === nv ? 0 : j / nv)));
    const N = P.map(() => [0, 0, 0]), I = [];
    const face = (a, b, d) => {
      const A = P[a], B = P[b], D = P[d], ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      if (x * x + y * y + z * z < 1e-16) return;
      I.push(a, b, d);
      for (const k of [a, b, d]) { N[k][0] += x; N[k][1] += y; N[k][2] += z; }
    };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = i * W + j, b = a + W; face(a, b, a + 1); face(b, b + 1, a + 1); // same last vertex, so a quad is one material
    }
    if (o.wrap) for (let i = 0; i <= nu; i++) { const a = N[i * W], b = N[i * W + nv]; for (let k = 0; k < 3; k++) a[k] = b[k] = a[k] + b[k]; }
    const base = this.count;
    P.forEach((p, k) => {
      const n = N[k], l = Math.hypot(n[0], n[1], n[2]) || 1, u = (k / W | 0) / nu, v = (k % W) / nv;
      const t = o.uv ? o.uv(u, v) : [u, v];
      this.put(p, [n[0] / l, n[1] / l, n[2] / l], t[0], t[1], typeof m === 'function' ? m(u, v) : m, typeof c === 'function' ? c(u, v) : c);
    });
    for (const k of I) this.i.push(base + k);
    return this;
  }
  quad(a, b, c, d, m, col = [1, 1, 1], uv = [0, 0, 1, 1]) { // a-b along u, a-d along v
    return this.grid(1, 1, (u, v) => { const q = k => mix(mix(a[k], b[k], u), mix(d[k], c[k], u), v); return [q(0), q(1), q(2)]; }, m,
      { c: col, uv: (u, v) => [mix(uv[0], uv[2], u), mix(uv[1], uv[3], v)] });
  }
  box(x, y, z, sx, sy, sz, m, col) { // architecture only
    const X = sx / 2, Y = sy / 2, Z = sz / 2, p = (a, b, c) => [x + a * X, y + b * Y, z + c * Z];
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), m, col); this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), m, col);
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), m, col); this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), m, col);
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), m, col); return this;
  }
  // Sweep an ellipse along a smooth path. ry/rx lets a tube become an aero strut.
  tube(path, rx, ry, seg, m, n = path.length > 2 ? path.length * 5 : 1, c) {
    const S = spline(path);
    return this.grid(n, seg, (u, v) => {
      const p = S(u), a = S(Math.max(0, u - .01)), b = S(Math.min(1, u + .01));
      let t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      let s = Math.abs(t[1]) > .97 ? [1, 0, 0] : norm(cross([0, 1, 0], t)); const w = norm(cross(t, s)); s = norm(cross(w, t));
      const x = Math.cos(v * TAU) * rx, y = Math.sin(v * TAU) * ry;
      return [p[0] + s[0] * x + w[0] * y, p[1] + s[1] * x + w[1] * y, p[2] + s[2] * x + w[2] * y];
    }, m, { wrap: 1, c });
  }
  lathe(prof, seg, m, o = {}) { // spins [radius, x] pairs round the x axis
    const n = prof.length - 1;
    return this.grid(n, seg, (u, v) => { const q = prof[Math.round(u * n)]; return [q[1], Math.cos(v * TAU) * q[0], Math.sin(v * TAU) * q[0]]; }, m, { wrap: 1, ...o });
  }
  // Wing: fn(t) -> {x,y,z,c(hord),a(ngle),th(ickness)}; vertical makes a fin
  wing(ns, nc, fn, m, vertical, c) {
    return this.grid(ns, nc * 2, (t, w) => {
      const s = fn(t), k = w < .5 ? 1 - w * 2 : w * 2 - 1, e = k * k, top = w < .5 ? 1 : -1; // e: 0 leading, 1 trailing
      const th = 5 * (s.th || .1) * s.c * (.2969 * Math.sqrt(e) - .126 * e - .3516 * e * e + .2843 * e * e * e - .1036 * e * e * e * e);
      const along = e * s.c, up = top * th + (s.cam === undefined ? .12 : s.cam) * s.c * (e * e - e), C = Math.cos(s.a), S = Math.sin(s.a);
      return vertical ? [s.x + up * C + along * S, s.y, s.z - along * C + up * S] : [s.x, s.y + along * S + up * C, s.z - along * C + up * S];
    }, m, { wrap: 1, c, uv: (t, w) => { const k = w < .5 ? 1 - w * 2 : w * 2 - 1; return [t, k * k]; } });
  }
  data() { return { v: new Float32Array(this.v), i: new Uint32Array(this.i) }; }
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function spline(P) {
  const n = P.length - 1;
  return t => {
    const x = clamp(t, 0, 1) * n, i = Math.min(n - 1, x | 0), f = x - i;
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n, i + 2)];
    return b.map((_, k) => .5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f));
  };
}
// Smooth curve through keyed rows [t, a, b, ...], Hermite with finite-difference tangents
function curve(K) {
  const n = K.length, D = K.map((k, i) => { const a = K[Math.max(0, i - 1)], b = K[Math.min(n - 1, i + 1)]; return k.map((_, j) => (b[j] - a[j]) / (b[0] - a[0])); });
  return t => {
    let i = 0; while (i < n - 2 && t > K[i + 1][0]) i++;
    const A = K[i], B = K[i + 1], h = B[0] - A[0], f = clamp((t - A[0]) / h, 0, 1), f2 = f * f, f3 = f2 * f;
    return A.slice(1).map((_, j) => (2 * f3 - 3 * f2 + 1) * A[j + 1] + (f3 - 2 * f2 + f) * h * D[i][j + 1] + (3 * f2 - 2 * f3) * B[j + 1] + (f3 - f2) * h * D[i + 1][j + 1]);
  };
}
// Superellipse ring point; e<1 squares the section off
const ring = (v, hw, hh, e) => { const a = v * TAU, c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), e) * hw, Math.sign(s) * Math.pow(Math.abs(s), e) * hh]; };

const CAR = { zf: 1.8, zr: -1.8, r: .36, tf: .8, tr: .765, wf: .305, wr: .405, len: 5.4 };

function buildCar(q = 1) {
  let M = new Mesh(); const body0 = M, parts = {}, part = (k, x, y, z) => { M = parts[k] = new Mesh(); M.T = [-x, -y, -z, 0, 1]; M.pivot = [x, y, z]; }, main = () => { M = body0; };
  const n = x => Math.max(2, Math.round(x * q)), P = MAT.PAINT, C = MAT.CARBON, B = MAT.BLACK;
  const side = f => { f(1); f(-1); };

  // Survival cell, nose and engine cover: one continuous skin. z, centre y, half width, half height, squareness
  const body = curve([
    [-2.32, .37, .035, .045, .9], [-2.1, .37, .075, .10, .85], [-1.7, .38, .13, .17, .8], [-1.2, .40, .21, .23, .75], [-.7, .42, .30, .27, .7],
    [-.2, .44, .36, .27, .62], [.3, .45, .36, .255, .6], [.8, .455, .315, .225, .62], [1.3, .445, .255, .185, .66], [1.8, .41, .20, .145, .7],
    [2.25, .345, .165, .10, .75], [2.6, .275, .135, .068, .8], [2.82, .23, .115, .045, .85], [2.9, .215, .07, .022, .95]]);
  const hole = z => smooth(-.36, -.22, z) * (1 - smooth(.52, .78, z));
  M.grid(n(96), n(56), (u, v) => {
    const z = mix(-2.32, 2.9, u), [cy, hw, hh, e] = body(z), r = ring(v, hw, hh, e), h = hole(z);
    let x = r[0], y = r[1];
    if (y > 0 && h > 0) { const w = .245 * Math.sqrt(h); if (Math.abs(x) < w) y -= h * .36 * smooth(1, .78, Math.abs(x) / w); }
    if (z > 1.9) y += .02 * (1 - Math.pow(Math.abs(x) / hw, 2)) * smooth(1.9, 2.4, z);
    return [x, cy + y, z];
  }, (u, v) => {
    const z = mix(-2.32, 2.9, u), [, hw, hh, e] = body(z), r = ring(v, hw, hh, e), h = hole(z);
    if (r[1] > 0 && h > .3 && Math.abs(r[0]) < .235 * Math.sqrt(h)) return B;
    return r[1] < -hh * .62 ? C : P;
  }, { wrap: 1 });

  // Padded rim round the cockpit opening
  { const E = [], z0 = -.345, z1 = .755; for (let i = 0; i <= 20; i++) { const z = mix(z0, z1, i / 20), [cy, hw, hh, e] = body(z), x = Math.min(.245 * Math.sqrt(hole(z)), hw * .97); E.push([x, cy + hh * Math.pow(Math.max(0, 1 - Math.pow(x / hw, 2 / e)), e / 2) + .004, z]); }
    M.tube([...E, ...E.slice(0, -1).reverse().map(p => [-p[0], p[1], p[2]])], .020, .017, n(8), B, n(90)); }

  // Airbox, spine and shark fin
  const spine = curve([[-2.2, .47, .012, .03], [-1.8, .52, .03, .07], [-1.3, .61, .062, .13], [-.9, .70, .095, .18], [-.6, .775, .118, .18], [-.42, .83, .118, .145], [-.36, .845, .112, .125]]);
  M.grid(n(36), n(26), (u, v) => { const z = mix(-2.2, -.36, u), [y, w, h] = spine(z), r = ring(v, w * (1 - .0 * u), h, .85); return [r[0] * (1 + .35 * smooth(.02, -.12, r[1])), y + r[1], z]; }, P, { wrap: 1 });
  M.grid(3, n(26), (u, v) => { const k = [1, .84, .74, 0][Math.round(u * 3)], z = [-.36, -.345, -.42, -.55][Math.round(u * 3)], r = ring(v, .112 * k, .125 * k, .85); return [r[0], .845 + r[1], z]; }, u => u > .4 ? B : C, { wrap: 1 });
  M.grid(n(16), 3, (u, v) => { const z = mix(-2.18, -.95, u), b = spine(z), t = b[0] + b[2]; return [0, mix(t - .03, Math.max(t, .84 - .10 * smooth(-1.3, -2.2, z)) * (1 - smooth(-1.25, -.95, z)) + t * smooth(-1.25, -.95, z), v), z]; }, P);

  // Sidepods: letterbox inlet, deep undercut, coke-bottle tail
  const pod = curve([[-1.95, .20, .335, .06, .05], [-1.6, .30, .325, .13, .085], [-1.1, .43, .345, .23, .13], [-.6, .53, .39, .275, .165], [-.1, .575, .44, .275, .165], [.25, .585, .475, .27, .135], [.42, .585, .49, .262, .105], [.47, .585, .493, .25, .09]]);
  side(s => {
    M.grid(n(44), n(34), (u, v) => {
      const z = mix(-1.95, .47, u), [cx, cy, hw, hh] = pod(z), r = ring(v, hw, hh, .6), low = smooth(.3, -1, r[1] / hh);
      const under = low * .55 * smooth(-1.9, -.2, z);
      return [s * (cx + (r[0] > 0 ? r[0] * (1 - under) : r[0])), cy + r[1] - .05 * smooth(0, 1, r[0] / hw) * smooth(-.2, -1.6, z), z];
    }, (u, v) => Math.sin(v * TAU) < -.75 ? C : P, { wrap: 1 });
    M.grid(4, n(34), (u, v) => { const i = Math.round(u * 4), k = [1, .93, .86, .82, 0][i], z = [.47, .485, .47, .2, .1][i], r = ring(v, .25 * k, .09 * (k - .06), .6); return [s * (.585 + r[0]), .493 + r[1], z]; }, u => u > .5 ? B : C, { wrap: 1 });
    // cooling louvres on the shoulder
    for (let k = 0; k < 6; k++) { const z = -.75 - k * .1, [cx, cy, hw, hh] = pod(z); M.wing(n(6), 4, t => ({ x: s * (cx + mix(-.12, .13, t)), y: cy + hh + .004, z, c: .06, a: -.35, th: .08, cam: 0 }), C); }
  });

  // Floor with curled edge, and a diffuser with strakes
  const half = curve([[-2.22, .47], [-1.95, .49], [-1.55, .50], [-1.35, .63], [-1, .745], [-.2, .775], [.5, .74], [.85, .60], [1.02, .40]]);
  const rise = z => .30 * Math.pow(smooth(-1.2, -2.35, z), 1.3);
  for (const t of [0, .022]) M.grid(n(50), n(24), (u, v) => { const z = mix(-2.22, 1.02, u), w = half(z)[0], x = mix(-1, 1, v); return [x * w, .052 + t + rise(z) + .05 * Math.pow(Math.abs(x), 14) * smooth(-1.3, -.6, z) + .08 * smooth(.6, 1.02, z), z]; }, C);
  side(s => {
    for (const x of [.14, .27, .40]) M.grid(n(10), 1, (u, v) => { const z = mix(-2.24, -1.5, u); return [s * (x + .05 * (1 - u)), v ? .055 + rise(z) : .045 + .1 * (1 - u) * .3, z]; }, C);
    M.grid(n(10), n(4), (u, v) => { const z = mix(-2.24, -1.55, u); return [s * (.47 + .03 * v), mix(.05, .07 + rise(z), v), z]; }, C);
    for (let k = 0; k < 4; k++) M.grid(n(10), 3, (u, v) => { const z = mix(.35 - k * .03, 1.05 - k * .05, u); return [s * (.34 + k * .115 + .05 * u * u * (3 - k)), mix(.06, .10 + .12 * Math.sin(u * 2.6), v), z]; }, C);
    M.wing(n(22), 5, t => ({ x: s * (.77 + .02 * Math.sin(t * 3.1)), y: mix(.115, .10, t), z: mix(-.75, .30, t) + .02, c: .08, a: .3, th: .1 }), C);
  });

  // Front wing: four elements, spooned at the centre, washed out toward the tips
  const fw = [[.085, 2.92, .27, .10], [.112, 2.72, .20, .34], [.152, 2.58, .17, .52], [.198, 2.47, .13, .68]];
  fw.forEach(([y, z, c, a], k) => {
    const el = (x0, x1, ns) => M.wing(ns, n(8), t => { const x = mix(x0, x1, t), A = Math.abs(x), out = smooth(.25, .95, A);
      return { x, y: y + .05 * smooth(.32, 0, A) + .018 * Math.sin(A * 5) + k * .012 * (1 - out), z: z - .19 * A * A + .02, c: c * (k ? mix(1.05, .72, out) : 1), a: a * mix(1, .55, out), th: .11 }; }, k > 1 ? P : k ? C : C);
    if (k === 0) el(-.96, .96, n(48)); else { el(.12, .96, n(24)); el(-.96, -.12, n(24)); }
  });
  side(s => {
    M.grid(n(18), n(8), (u, v) => { const z = mix(2.24, 2.80, u); return [s * (.955 + .035 * Math.sin(v * 1.6) + .035 * (1 - u) * v), .05 + v * mix(.27, .10, Math.pow(u, 1.6)), z]; }, (u, v) => v < .14 ? C : P);
    M.wing(n(10), 5, t => ({ x: s * mix(.97, 1.0, t), y: .16 + .02 * t, z: 2.62, c: .28, a: .22, th: .08 }), C);
    M.wing(n(10), 5, t => ({ x: s * .055, y: mix(.10, .235, t), z: 2.86 - .02 * t, c: .22, a: 0, th: .09, cam: 0 }), P, 1); // nose pylons
  });

  // Rear wing: main plane + flap rolling into the endplates, two beam elements, swan necks
  const rw = (y, z, c, a, mat, col) => M.wing(n(40), n(9), t => { const x = mix(-1, 1, t), A = Math.abs(x), k = Math.pow(A, 9); return { x: x * .485, y: y - .10 * k + .028 * (1 - x * x) * -1, z: z, c: c * (1 - .15 * k), a: a * (1 - .4 * k), th: .12 }; }, mat, 0, col);
  // The web address is lettered on the top of the main plane and on the rear face of the flap
  const web = (y, z, c, a, bottom) => rw(y, z, c, a, (t, w) => (bottom ? w > .5 : w < .5) ? MAT.WEB : C, bottom ? [1, 0, 0] : [1, 1, 1]);
  web(.875, -2.02, .24, .22, 0); part('flap', 0, .925, -2.23); web(.925, -2.23, .155, .72, 1); main();
  for (const [y, z, a] of [[.36, -2.06, .35], [.43, -2.16, .6]]) M.wing(n(20), 5, t => ({ x: mix(-.47, .47, t), y: y + .03 * Math.cos((t - .5) * 3), z, c: .13, a, th: .1 }), C);
  side(s => {
    M.grid(n(16), n(18), (u, v) => { const zf = mix(-1.93, -1.90, v) - .10 * smooth(.55, .1, v), zb = -2.42 + .12 * smooth(.55, .15, v), w = .492 - .035 * smooth(.6, .2, v) - .02 * Math.pow(v, 10); return [s * w, mix(.24, .955 - .03 * u, v), mix(zb, zf, u)]; }, (u, v) => v < .25 ? C : P, { uv: (u, v) => [u, v] });
    M.tube([[s * .09, .42, -2.0], [s * .09, .70, -1.93], [s * .09, .93, -1.97], [s * .09, .925, -2.06]], .035, .007, 8, C);
  });
  M.tube([[0, .93, -2.10], [0, .955, -2.17], [0, .945, -2.27]], .018, .014, 8, C);

  // Halo
  const H = [[-.335, .66, -.36], [-.325, .80, -.22], [-.295, .905, .02], [-.215, .945, .30], [-.10, .948, .47], [0, .945, .53]];
  M.tube([...H, ...H.slice(0, -1).reverse().map(p => [-p[0], p[1], p[2]])], .034, .026, n(14), C, n(56));
  M.tube([[0, .64, .80], [0, .74, .73], [0, .86, .61], [0, .94, .52]], .017, .04, n(12), C);

  // Driver, seat back, steering wheel. Helmet and wheel move on their own.
  part('head', 0, .66, -.05);
  M.grid(n(18), n(24), (u, v) => { const a = u * Math.PI, r = Math.sin(a); return [r * Math.cos(v * TAU) * .128, .79 + Math.cos(a) * .142, -.05 + r * Math.sin(v * TAU) * .152]; }, (u, v) => u > .33 && u < .56 && v > .08 && v < .42 ? MAT.MIRROR : MAT.HELMET, { wrap: 1 });
  main(); M.grid(n(10), n(18), (u, v) => { const a = u * Math.PI / 2, r = Math.sin(a + .2); return [r * Math.cos(v * TAU) * .215, .655 - (1 - Math.cos(a)) * .22, -.06 + r * Math.sin(v * TAU) * .15]; }, MAT.SUIT, { wrap: 1 });
  M.grid(n(8), n(10), (u, v) => [mix(-.23, .23, v), mix(.56, .80, u) - .05 * Math.pow(v * 2 - 1, 2), -.24 - .06 * u + .10 * Math.pow(v * 2 - 1, 2)], B);
  side(s => M.tube([[s * .19, .62, -.03], [s * .21, .53, .14], [s * .125, .60, .35]], .042, .042, 8, MAT.SUIT));
  part('wheel', 0, .62, .385); side(s => M.tube([[s * .115, .57, .375], [s * .135, .605, .372], [s * .135, .645, .372]], .032, .028, 8, MAT.SUIT));
  M.tube([[-.13, .585, .40], [-.135, .645, .385], [-.09, .672, .378], [.09, .672, .378], [.135, .645, .385], [.13, .585, .40]], .014, .014, 8, B);
  M.quad([-.09, .58, .392], [.09, .58, .392], [.09, .662, .372], [-.09, .662, .372], MAT.LED, [1, 1, 1], [1, .9, 0, 1]); main();
  M.grid(n(10), 3, (u, v) => { const x = mix(-.2, .2, u); return [x, .69 + v * .055 - x * x * .8, .62 - v * .06 - x * x * 2]; }, MAT.GLASS);

  // Mirrors, T-camera, antenna, exhaust, rain light
  side(s => {
    M.grid(n(8), n(16), (u, v) => { const r = ring(v, .095, .034, .7), k = Math.sqrt(1 - Math.pow(u, 3)); return [s * .60 + r[0] * k, .735 + r[1] * k, .55 + u * .10]; }, P, { wrap: 1 });
    M.grid(1, n(16), (u, v) => { const r = ring(v, .09 * u, .030 * u, .7); return [s * .60 + r[0], .735 + r[1], .551]; }, MAT.MIRROR, { wrap: 1 });
    M.tube([[s * .28, .66, .60], [s * .40, .70, .60], [s * .54, .715, .59]], .018, .007, 6, C);
    M.tube([[s * .60, .56, .40], [s * .63, .64, .48], [s * .63, .71, .57]], .014, .006, 6, C);
  });
  M.wing(n(10), 5, t => ({ x: mix(-.13, .13, t), y: 1.005, z: -.44, c: .11, a: 0, th: .28, cam: 0 }), B);
  M.tube([[0, .95, -.5], [0, 1.0, -.48]], .02, .01, 6, C);
  M.tube([[0, .60, 1.12], [0, .74, 1.08]], .003, .012, 5, B);
  M.tube([[0, .455, -1.95], [0, .475, -2.2], [0, .48, -2.36]], .055, .055, n(16), MAT.RIM);
  M.grid(n(6), n(10), (u, v) => { const r = ring(v, .042 * (1 - .6 * Math.pow(u, 4)), .062 * (1 - .6 * Math.pow(u, 4)), .5); return [r[0], .30 + r[1], -2.32 - u * .06]; }, MAT.RAIN, { wrap: 1 });
  side(s => M.grid(n(10), 2, (u, v) => [s * (.497 + .006), mix(.55, .88, u), -2.40 + v * .02], MAT.RAIN));

  // Suspension: wing-section wishbones, push/pull rods, track rods, driveshafts, brake drums
  const arm = (a, b, s, c = .05) => M.tube([[s * a[0], a[1], a[2]], [s * b[0], b[1], b[2]]], c * .5, .009, 8, C, 1);
  side(s => {
    const fx = CAR.tf - .20, rx = CAR.tr - .24;
    arm([.18, .50, 1.98], [fx, .53, 1.83], s, .07); arm([.23, .49, 1.35], [fx, .53, 1.77], s, .07);
    arm([.16, .30, 2.05], [fx, .20, 1.83], s, .07); arm([.22, .30, 1.30], [fx, .20, 1.77], s, .07);
    arm([.19, .52, 1.62], [fx, .23, 1.79], s, .035); arm([.19, .37, 2.02], [fx, .34, 1.94], s, .04);
    arm([.12, .46, -1.45], [rx, .52, -1.77], s, .07); arm([.08, .44, -2.02], [rx, .52, -1.83], s, .07);
    arm([.17, .22, -1.35], [rx, .20, -1.77], s, .07); arm([.10, .24, -2.05], [rx, .20, -1.83], s, .07);
    arm([.15, .24, -1.55], [rx, .50, -1.74], s, .035); arm([.09, .36, -1.80], [rx, .36, -1.80], s, .045);
    for (const [z, x, w] of [[CAR.zf, fx, .1], [CAR.zr, rx, .12]]) {
      M.grid(4, n(24), (u, v) => { const r = [0, .215, .235, .235, .16][Math.round(u * 4)], X = [-.07, -.07, -.05, w, w][Math.round(u * 4)]; return [s * (x + X), CAR.r + Math.cos(v * TAU) * r, z + Math.sin(v * TAU) * r]; }, C, { wrap: 1 });
      M.grid(n(6), n(8), (u, v) => { const r = ring(v, .035, .10, .6); return [s * (x - .05 + r[0]), CAR.r + .06 + r[1], z + .10 + u * .17]; }, B, { wrap: 1 });
    }
    // wheel-arch winglet over the front tyre
    M.grid(n(14), 3, (u, v) => { const a = mix(.1, 1.25, u); return [s * mix(CAR.tf - .19, CAR.tf - .05, v), CAR.r + Math.sin(a + .7) * .41, CAR.zf - Math.cos(a + .7) * .41]; }, C);
  });
  body0.parts = parts; return body0;
}

// Wheel centred on the origin; +x is the outer face
function buildWheel(w, q = 1) {
  const M = new Mesh(), seg = Math.max(16, Math.round(56 * q)), R = CAR.r, h = w / 2, T = [];
  for (let k = 0; k <= 8; k++) { const x = mix(-1, 1, k / 8); T.push([R - .009 * x * x, x * (h - .035)]); }
  M.lathe(T, seg, MAT.TYRE, { uv: (u, v) => [v * 10, u] });
  for (const s of [1, -1]) {
    const S = []; for (let k = 0; k <= 9; k++) { const a = k / 9 * Math.PI / 2; S.push([mix(.248, R - .044, k / 9) + 0, s * (h - .004 - .008 * Math.cos(a) * 0 - .010 * (1 - Math.sin(k / 9 * Math.PI)))]); }
    for (let k = 0; k <= 5; k++) { const a = k / 5 * Math.PI / 2; S.push([R - .044 + Math.sin(a) * .035, s * (h - .035 + Math.cos(a) * .021)]); }
    M.lathe(S, seg, MAT.WALL, { uv: (u, v) => [s > 0 ? v : 1 - v, u] });
    M.lathe([[.248, s * (h - .014)], [.243, s * (h - .006)], [.236, s * (h - .012)], [.230, s * (h - .05)], [.226, s * .02]], seg, MAT.RIM);
  }
  // Dished rim with ten twin spokes and the wheel nut
  M.grid(Math.max(5, Math.round(9 * q)), seg * 2, (u, v) => { const r = mix(.055, .232, u), sp = Math.pow(.5 + .5 * Math.cos(v * TAU * 10), 2.2); return [h - .085 + .035 * u * u - .055 * (1 - sp) * smooth(0, .25, u) * smooth(1, .86, u), Math.cos(v * TAU) * r, Math.sin(v * TAU) * r]; },
    (u, v) => .5 + .5 * Math.cos(v * TAU * 10) < .22 && u > .15 && u < .9 ? MAT.BLACK : MAT.RIM, { wrap: 1 });
  M.lathe([[.058, h - .09], [.052, h - .05], [.034, h - .042], [.032, h - .02], [0, h - .018]], 18, MAT.PAINT, { uv: () => [9, 9] });
  M.lathe([[.225, -h + .09], [0, -h + .09]], 24, MAT.BLACK);
  return M;
}
if (typeof module !== 'undefined') module.exports = { Mesh, MAT, CAR, buildCar, buildWheel, clamp, mix, smooth, spline, curve, norm, cross, TAU };
