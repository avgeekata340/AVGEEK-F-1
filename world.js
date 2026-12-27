// The circuit, terrain, trackside buildings, 23,000 trees and the crowd.
'use strict';
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function buildTrack() {
  const K = [[0, -450], [0, -200], [0, 100], [2, 340], [40, 470], [150, 505], [250, 430], [280, 315], [350, 240], [440, 262], [520, 335], [650, 385], [775, 335], [825, 200], [785, 75], [690, 5], [570, 25], [475, 85], [390, 55], [350, -60], [415, -165], [560, -195], [715, -225], [805, -335], [765, -465], [625, -520], [465, -475], [340, -405], [235, -440], [170, -545], [85, -625], [15, -570]];
  const n = K.length, raw = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < 60; k++) {
    const p = j => K[(i + j + n) % n], a = p(-1), b = p(0), c = p(1), d = p(2), t = k / 60;
    const f = q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
    raw.push([f(0), f(1)]);
  }
  let L = 0; const cum = [0];
  for (let i = 0; i < raw.length; i++) { const a = raw[i], b = raw[(i + 1) % raw.length]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); cum.push(L); }
  const N = Math.round(L / 4), ds = L / N, T = { N, L, ds, hw: 7 };
  for (const k of ['x', 'y', 'z', 'tx', 'tz', 'ty', 'k', 'bank', 'line', 'v', 'bl', 'br', 'grav']) T[k] = new Float32Array(N);
  for (let i = 0, j = 0; i < N; i++) { const s = i * ds; while (cum[j + 1] < s) j++; const t = (s - cum[j]) / (cum[j + 1] - cum[j]), a = raw[j], b = raw[(j + 1) % raw.length]; T.x[i] = mix(a[0], b[0], t); T.z[i] = mix(a[1], b[1], t); }
  const W = i => (i % N + N) % N; T.W = W;
  const blur = (A, r, it = 1) => { for (let q = 0; q < it; q++) { const B = A.slice(); for (let i = 0; i < N; i++) { let s = 0; for (let k = -r; k <= r; k++) s += B[W(i + k)]; A[i] = s / (2 * r + 1); } } };
  blur(T.x, 3, 3); blur(T.z, 3, 3);
  for (let i = 0; i < N; i++) {
    const u = i / N, z = T.z[i], flat = smooth(80, 200, Math.abs(T.x[i])) + (Math.abs(z) > 430 ? smooth(430, 520, Math.abs(z)) : 0);
    T.y[i] = (7 * Math.sin(u * TAU * 2 + .6) + 5 * Math.sin(u * TAU * 3 + 2) + 3.5 * Math.sin(u * TAU * 5 + 1)) * clamp(flat, 0, 1);
  }
  blur(T.y, 14, 3);
  for (let i = 0; i < N; i++) { const a = W(i - 1), b = W(i + 1), dx = T.x[b] - T.x[a], dz = T.z[b] - T.z[a], l = Math.hypot(dx, dz); T.tx[i] = dx / l; T.tz[i] = dz / l; T.ty[i] = (T.y[b] - T.y[a]) / l; }
  for (let i = 0; i < N; i++) { const a = W(i - 2), b = W(i + 2); T.k[i] = (T.tz[a] * T.tx[b] - T.tx[a] * T.tz[b]) / (4 * ds); } // + = left-hander
  blur(T.k, 2, 2);
  for (let i = 0; i < N; i++) T.bank[i] = clamp(-T.k[i] * 5, -.07, .07); // height gain per metre to the left; outside is higher
  blur(T.bank, 6, 2);
  // Barriers: close on straights, wide on the outside of corners
  for (let i = 0; i < N; i++) {
    const R = 1 / Math.max(1e-4, Math.abs(T.k[i])), out = 13 + 15 * smooth(.002, .012, Math.abs(T.k[i])), inn = Math.min(14, R * .62);
    T.bl[i] = T.k[i] > 0 ? inn : out; T.br[i] = T.k[i] > 0 ? out : inn; T.grav[i] = smooth(.004, .009, Math.abs(T.k[i]));
    if (Math.abs(T.x[i]) < 25 && T.z[i] > -420 && T.z[i] < 330) { T.br[i] = 11.5; T.bl[i] = 13; }
  }
  blur(T.bl, 6, 2); blur(T.br, 6, 2); blur(T.grav, 8, 2);
  // Racing line: relax the lateral offsets toward the straightest path, then solve the speed profile
  const o = T.line, lim = T.hw - 1.5;
  for (const st of [24, 12, 6, 3, 1]) for (let q = 0; q < 220; q++) for (let i = 0; i < N; i++) {
    const a = W(i - st), b = W(i + st), px = j => T.x[j] + T.tz[j] * o[j], pz = j => T.z[j] - T.tx[j] * o[j];
    const mx = (px(a) + px(b)) / 2 - T.x[i], mz = (pz(a) + pz(b)) / 2 - T.z[i];
    o[i] = clamp(mix(o[i], mx * T.tz[i] - mz * T.tx[i], .5), -lim, lim);
  }
  blur(o, 3, 2);
  T.lk = new Float32Array(N);
  for (let i = 0; i < N; i++) { const a = W(i - 3), b = W(i + 3), px = j => T.x[j] + T.tz[j] * o[j], pz = j => T.z[j] - T.tx[j] * o[j]; const x1 = px(i) - px(a), z1 = pz(i) - pz(a), x2 = px(b) - px(i), z2 = pz(b) - pz(i); T.lk[i] = 2 * Math.asin(clamp((z1 * x2 - x1 * z2) / (Math.hypot(x1, z1) * Math.hypot(x2, z2)), -1, 1)) / (Math.hypot(x1, z1) + Math.hypot(x2, z2)); }
  blur(T.lk, 2, 2);
  T.speeds = mu => {
    const v = new Float32Array(N), D = 3.1 / 800;
    for (let i = 0; i < N; i++) { const q = Math.abs(T.lk[i]) - mu * D; v[i] = q > 1e-5 ? Math.min(94, Math.sqrt(mu * 9.81 / q)) : 94; }
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < N; i++) { const p = v[W(i - 1)], a = Math.min(mu * (9.81 + D * p * p) * .55, 750e3 / (800 * Math.max(p, 8))) - .0012 * p * p; v[i] = Math.min(v[i], Math.sqrt(Math.max(1, p * p + 2 * a * ds))); }
      for (let i = N - 1; i >= 0; i--) { const p = v[W(i + 1)], a = mu * (9.81 + D * p * p) * .72 + .001 * p * p; v[i] = Math.min(v[i], Math.sqrt(p * p + 2 * a * ds)); }
    }
    return v;
  };
  // Nearest sample; hint makes it a local search
  T.find = (x, z, h) => {
    let bi = 0, bd = 1e18;
    if (h === undefined) for (let i = 0; i < N; i++) { const d = (T.x[i] - x) ** 2 + (T.z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    else for (let k = -12; k <= 12; k++) { const i = W(h + k), d = (T.x[i] - x) ** 2 + (T.z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    return bi;
  };
  // Continuous track frame at a world point
  T.loc = (x, z, h) => {
    const i = T.find(x, z, h), dx = x - T.x[i], dz = z - T.z[i], f = clamp((dx * T.tx[i] + dz * T.tz[i]) / ds, -.6, .6), j = W(i + (f < 0 ? -1 : 1)), t = Math.abs(f);
    const m = A => mix(A[i], A[j], t), tx = m(T.tx), tz = m(T.tz), lat = (x - m(T.x)) * tz - (z - m(T.z)) * tx;
    return { i, s: ((i + f) * ds + L) % L, lat, tx, tz, y: m(T.y) + lat * m(T.bank), pitch: m(T.ty), bank: m(T.bank), k: m(T.k), bl: m(T.bl), br: m(T.br), grav: m(T.grav) };
  };
  T.pos = (s, lat) => {
    const q = ((s / ds) % N + N) % N, i = q | 0, j = W(i + 1), t = q - i, m = A => mix(A[i], A[j], t), tx = m(T.tx), tz = m(T.tz);
    return { x: m(T.x) + tz * lat, z: m(T.z) - tx * lat, y: m(T.y) + lat * m(T.bank), tx, tz, pitch: m(T.ty), bank: m(T.bank), i };
  };
  T.start = T.find(0, 60) * ds; T.zones = []; // DRS on every straight longer than 220 m
  { let run = 0, off = 0; while (Math.abs(T.k[off]) < .0022) off = W(off + 1); for (let q = 0; q <= N; q++) { const i = W(off + q); if (Math.abs(T.k[i]) < .0022) run++; else { if (run * ds > 220) T.zones.push([W(i - run) * ds, run * ds]); run = 0; } } }
  return T;
}

function buildWorld(T, opt) {
  const R = rng(7), N = T.N, W = T.W, w = {};
  // Ribbon: road, kerbs, verges. uv = (s, lateral), mat = gravel, col = (left kerb, right kerb, -)
  const rib = new Mesh(), cols = [-1, -.62, -.4, -.22]; // fractions of the verge
  const lats = []; const near = [-10, -9.2, -8.5, -8.1, -7.7, -7.3, -7, -5, -2.5, 0, 2.5, 5, 7, 7.3, 7.7, 8.1, 8.5, 9.2, 10];
  const kerbL = new Float32Array(N), kerbR = new Float32Array(N);
  for (let i = 0; i < N; i++) { let a = 0; for (let k = -7; k <= 7; k++) a = Math.max(a, Math.abs(T.k[W(i + k)]) * Math.sign(1)); const c = smooth(.0035, .006, a); kerbL[i] = kerbR[i] = c; }
  const v = rib.v, cw = near.length + 6;
  for (let i = 0; i <= N; i++) {
    const j = i % N, s = i * T.ds, R0 = 1 / Math.max(1e-4, Math.abs(T.k[j]));
    const eL = Math.min(T.bl[j] + 9, T.k[j] > 0 ? R0 * .85 : 99), eR = Math.min(T.br[j] + 9, T.k[j] < 0 ? R0 * .85 : 99);
    const row = [-eR, -(eR * .7 + 3), -(eR * .35 + 6.5), ...near, eL * .35 + 6.5, eL * .7 + 3, eL];
    row.forEach((l, c) => {
      if (c > 2 && c < cw - 3) l = clamp(l, -eR, eL);
      const a = Math.abs(l), kb = l > 0 ? kerbL[j] : kerbR[j]; let y = T.y[j] + l * T.bank[j];
      if (a > 7 && a < 9) y += kb * .055 * Math.sin((a - 7) / 2 * Math.PI);
      if (a >= 9.2) y -= .03;
      if (c === 0 || c === cw - 1) y -= 1.6;
      v.push(T.x[j] + T.tz[j] * l, y, T.z[j] - T.tx[j] * l, 0, 1, 0, s, l, T.grav[j], kb, l > 0 === T.k[j] > 0 ? 0 : 1, 0);
    });
  }
  for (let i = 0; i <= N; i++) for (let c = 0; c < cw; c++) {
    const at = (a, b) => ((clamp(a, 0, N) * cw + clamp(b, 0, cw - 1)) * 12), A = at(i - 1, c), B = at(i + 1, c), C = at(i, c - 1), D = at(i, c + 1);
    const n = norm(cross([v[B] - v[A], v[B + 1] - v[A + 1], v[B + 2] - v[A + 2]], [v[D] - v[C], v[D + 1] - v[C + 1], v[D + 2] - v[C + 2]])), o = at(i, c);
    const g = n[1] < 0 ? -1 : 1; v[o + 3] = n[0] * g; v[o + 4] = n[1] * g; v[o + 5] = n[2] * g;
    if (i < N && c < cw - 1) { const a = i * cw + c, b = a + cw; rib.i.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  w.ribbon = rib;

  // Terrain: follows the track nearby, opens into hills and far ridges
  const nz = (x, z) => Math.sin(x * .0061 + 1.3) * Math.cos(z * .0053 - .7) + .5 * Math.sin(x * .0137 + z * .009) + .25 * Math.sin(z * .027 - x * .021 + 2);
  const G = 200, S = 5200, ox = 400 - S / 2, oz = -40 - S / 2, warp = u => { const q = u * 2 - 1; return .5 + .5 * (q * .34 + q * q * q * .66); };
  const height = (x, z) => {
    let sw = 0, sy = 0, dm = 1e9;
    for (let i = 0; i < N; i += 3) { const d = (T.x[i] - x) ** 2 + (T.z[i] - z) ** 2; if (d < dm) dm = d; const q = 1 / (d * d + 1); sw += q; sy += q * T.y[i]; }
    const d = Math.sqrt(dm), r = Math.hypot(x - 400, z + 40), hill = nz(x, z) * 13 + 5 + 210 * Math.pow(smooth(900, 2500, r), 1.5) * (.75 + .35 * nz(x * .7 + 90, z * .7));
    return { h: mix(sy / sw - .75, hill, smooth(34, 230, d)), d };
  };
  const ter = new Mesh(), H = [];
  for (let i = 0; i <= G; i++) for (let j = 0; j <= G; j++) { const x = ox + S * warp(i / G), z = oz + S * warp(j / G), h = height(x, z); H.push(h.h); ter.v.push(x, h.h, z, 0, 1, 0, 0, 0, 0, clamp(h.d / 400, 0, 1), 0, 0); }
  for (let i = 0; i <= G; i++) for (let j = 0; j <= G; j++) {
    const at = (a, b) => (clamp(a, 0, G) * (G + 1) + clamp(b, 0, G)) * 12, V = ter.v, A = at(i - 1, j), B = at(i + 1, j), C = at(i, j - 1), D = at(i, j + 1), o = at(i, j);
    const n = norm([-(V[B + 1] - V[A + 1]) / (V[B] - V[A]), 1, -(V[D + 1] - V[C + 1]) / (V[D + 2] - V[C + 2])]); V[o + 3] = n[0]; V[o + 4] = n[1]; V[o + 5] = n[2];
    if (i < G && j < G) { const a = i * (G + 1) + j, b = a + G + 1; ter.i.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  w.terrain = ter;
  const inv = q => { let a = 0, b = 1; for (let k = 0; k < 22; k++) { const m = (a + b) / 2; warp(m) < q ? a = m : b = m; } return a; };
  const lut = Float32Array.from({ length: 2049 }, (_, i) => inv(i / 2048) * G);
  w.groundY = (x, z) => { const f = (q, o) => { const t = clamp((q - o) / S, 0, .9999) * 2048, k = t | 0; return mix(lut[k], lut[k + 1], t - k); }; const a = Math.min(G - .001, f(x, ox)), b = Math.min(G - .001, f(z, oz)), i = a | 0, j = b | 0, u = a - i, t = b - j, q = (p, r) => H[(i + p) * (G + 1) + j + r]; return mix(mix(q(0, 0), q(1, 0), u), mix(q(0, 1), q(1, 1), u), t); };

  // Trackside
  const P = new Mesh(), rail = [.72, .74, .77], wht = [.86, .87, .88], dark = [.10, .11, .13], blue = [.05, .16, .34], keep = [];
  const place = (s, lat, dy = 0, turn = 0) => { const p = T.pos(s, lat); P.at(p.x, p.y + dy, p.z, Math.atan2(p.tx, p.tz) + turn); return p; };
  for (const sd of [1, -1]) { // steel barrier (three corrugated rails), posts and catch fence
    const B = sd > 0 ? T.bl : T.br, off = (i, y, x = 0) => { const j = W(i), l = sd * (B[j] + x); return [T.x[j] + T.tz[j] * l, T.y[j] + l * T.bank[j] - .03 + y, T.z[j] - T.tx[j] * l]; };
    P.T = null;
    for (let c = 0; c < N; c += 40) {
      const m = Math.min(40, N - c), prof = [[0, 0], [.05, .05], [0, .13], [.05, .21], [.05, .27], [0, .35], [.05, .43], [.05, .5], [0, .58], [.05, .66], [.05, .72], [0, .80], [.05, .88], [.05, .95], [.12, .97]];
      P.grid(m, prof.length - 1, (u, q) => { const e = prof[Math.round(q * (prof.length - 1))]; return off(c + Math.round(u * m), e[1] - .02, e[0]); }, MAT.STEEL, { c: rail });
      P.grid(m, 1, (u, q) => { const i = c + Math.round(u * m); return off(i, .95 + q * 2.7, .35 - (q > .5 ? .0 : 0)); }, MAT.FENCE, { c: [.5, .52, .55], uv: (u, q) => [(c + u * m) * T.ds, q * 2.7] });
    }
    for (let i = 0; i < N; i++) { const a = off(i, -.1, .3), b = off(i, 3.55, .38), d = off(i, 4.0, -.15); P.tube([a, b], .035, .035, 5, MAT.STEEL, 1, [.45, .47, .5]); P.tube([b, d], .03, .03, 4, MAT.STEEL, 1, [.45, .47, .5]); }
    // Tyre wall in front of the rail on the outside of corners
    for (let i = 0; i < N; i++) if (T.grav[i] > .55 && (T.k[i] > 0) !== (sd > 0)) for (let q = 0; q < 1; q++) {
      const a = off(i, 0, -.95), b = off(i + 1, 0, -.95), a2 = off(i, 0, -.1), b2 = off(i + 1, 0, -.1), up = (p, h) => [p[0], p[1] + h, p[2]], col = (i >> 1) % 2 ? [.75, .06, .05] : wht;
      P.quad(a, b, up(b, .95), up(a, .95), MAT.MATTE, col, [0, 0, 4, 1]); P.quad(up(a, .95), up(b, .95), up(b2, .95), up(a2, .95), MAT.MATTE, col);
    }
  }
  // Advertising boards (invented sponsors)
  let bn = 0;
  for (let s = 60; s < T.L; s += 27) {
    const i = s / T.ds | 0, sd = (bn >> 1) % 2 ? 1 : -1, B = sd > 0 ? T.bl : T.br; if (T.grav[i] > .5 && (T.k[i] > 0) !== (sd > 0)) { bn++; continue; }
    const L0 = 9, a = T.pos(s, sd * (B[i] - .06)), b = T.pos(s + L0, sd * (B[W(i + 2)] - .06)), row = bn % 8; bn++; P.T = null;
    const A = [a.x, a.y + .05, a.z], C = [b.x, b.y + .05, b.z], up = p => [p[0], p[1] + 1.0, p[2]], v0 = row / 8, v1 = (row + 1) / 8;
    sd > 0 ? P.quad(A, C, up(C), up(A), MAT.ATLAS, [1, 1, 1], [0, v1, 1, v0]) : P.quad(A, C, up(C), up(A), MAT.ATLAS, [1, 1, 1], [1, v1, 0, v0]);
  }
  // Grandstands with a cantilevered roof; seats feed the crowd
  const crowd = [], seats = [[.10, .28, .55], [.75, .75, .78], [.65, .10, .10]];
  const stand = (s, side, len, rows, gap = 9) => {
    const i = W(Math.round(s / T.ds)), B = side > 0 ? T.bl[i] : T.br[i], yaw = side > 0 ? Math.PI / 2 : -Math.PI / 2, p = place(s, side * (B + gap), 0, yaw);
    keep.push([p.x + p.tz * side * rows * .5, p.z - p.tx * side * rows * .5, len / 2 + 12]);
    // local: +z away from the track, x along it
    const D = .85, U = .46, z1 = rows * D, y1 = 2 + rows * U;
    P.grid(1, rows * 2, (u, v) => { const k = Math.round(v * rows * 2); return [(u - .5) * len, 2 + (k >> 1) * U + (k & 1 ? U : 0) - (k & 1 ? 0 : 0), (k + 0 >> 1) * D + (k & 1 ? 0 : 0)]; }, MAT.CONCRETE, { c: [.62, .62, .6] });
    P.quad([-len / 2, 0, 0], [len / 2, 0, 0], [len / 2, 2.6, 0], [-len / 2, 2.6, 0], MAT.MATTE, blue);
    P.box(0, y1 / 2, z1 + .2, len, y1 + 1, .4, MAT.CONCRETE, [.55, .56, .58]);
    for (const e of [-1, 1]) P.quad([e * len / 2, -1, 0], [e * len / 2, -1, z1], [e * len / 2, y1, z1], [e * len / 2, 2, 0], MAT.CONCRETE, [.5, .5, .52]);
    P.grid(12, 6, (u, v) => [(u - .5) * (len + 4), y1 + 5.4 + Math.sin(v * 2.2) * 1.1 - v * .2, z1 + 2 - v * (z1 + 4)], MAT.MATTE, { c: [.80, .81, .83] });
    for (let x = -len / 2 + 2; x <= len / 2 - 2; x += 9) { P.tube([[x, y1, z1 + .3], [x, y1 + 5.3, z1 + 1.2]], .14, .14, 6, MAT.STEEL, 1, dark); P.tube([[x, y1 + 2, z1 + .6], [x, y1 + 6.2, z1 * .35]], .07, .07, 5, MAT.STEEL, 1, dark); }
    for (let r = 0; r < rows; r++) for (let x = -len / 2 + .6; x < len / 2 - .4; x += .62) {
      if (R() < .22 || Math.abs((x + 100) % 12 - 6) < .5) continue;
      const q = P.xf([x + R() * .1, 2 + r * U + U * .9, r * D + .45]); crowd.push(q[0], q[1], q[2], P.T[3] ? Math.atan2(P.T[3], P.T[4]) : yaw, R(), R(), .85 + R() * .3, R());
    }
  };
  const S0 = T.start; stand(S0 + 30, 1, 90, 18); stand(S0 - 75, 1, 90, 18); stand(S0 - 180, 1, 80, 14);
  const cor = []; for (let i = 0; i < N; i++) if (T.grav[i] > .8 && (!cor.length || i - cor[cor.length - 1] > 75) && Math.abs(T.x[i]) > 60) cor.push(i);
  cor.forEach((i, q) => { if (q % 2 === 0) stand(i * T.ds, T.k[i] > 0 ? -1 : 1, 46, 12, 12); });
  // Pit building with garages, hospitality glass and race control
  { const p = place(S0 - 60, -34, 0, -Math.PI / 2), l = 190; keep.push([p.x, p.z, 120]);
    // local +z points away from the track
    P.box(0, .02, -10, l + 40, .3, 15, MAT.CONCRETE, [.33, .34, .35]);
    P.box(0, 6, 6, l, 12, 15, MAT.CONCRETE, [.80, .81, .82]);
    for (let g = 0; g < 20; g++) { const x = (g - 9.5) * 9.4; P.box(x, 2.1, -1.56, 7.4, 4.0, .1, MAT.MATTE, [.03, .035, .04]); P.box(x, 4.6, -1.7, 9.2, .8, .3, MAT.MATTE, [[.7, .08, .06], [.05, .25, .55], [.9, .55, .05], [.06, .42, .35], [.55, .58, .62]][g % 5]); P.box(x, 3.85, -1.62, 7, .1, .1, MAT.GLOW, [1.6, 1.7, 1.8]); }
    P.box(0, 7.4, -1.9, l - 4, 2.8, .6, MAT.GLASS, [.10, .16, .20]); P.box(0, 10.7, -1.9, l - 4, 2.0, .6, MAT.GLASS, [.10, .16, .20]);
    P.box(0, 12.7, 3, l + 6, .5, 22, MAT.STEEL, [.5, .52, .55]); P.box(-l / 2 + 12, 18, 4, 16, 11, 12, MAT.GLASS, [.08, .14, .18]); P.box(-l / 2 + 12, 23.8, 4, 18, .6, 14, MAT.CONCRETE, wht);
    P.box(0, .7, -19.6, l, 1.4, .3, MAT.CONCRETE, [.82, .82, .82]);
    P.quad([l / 2 - 3, 13.2, -7.7], [l / 2 - 33, 13.2, -7.7], [l / 2 - 33, 16.6, -7.7], [l / 2 - 3, 16.6, -7.7], MAT.LED, [1, 1, 1], [0, .125, 1, 0]);
  }
  // Start gantry, light panel, sponsor bridges
  const gantry = (s, led) => { place(s, 0); const h = 7.2, a = 12.6;
    for (const e of [-1, 1]) for (const z of [-.6, .6]) P.tube([[e * a, -.5, z], [e * a, h + 1.2, z]], .13, .13, 8, MAT.STEEL, 1, rail);
    for (const y of [h, h + 1.3]) for (const z of [-.6, .6]) P.tube([[-a, y, z], [a, y, z]], .09, .09, 6, MAT.STEEL, 1, rail);
    for (let x = -a; x < a; x += 1.4) { P.tube([[x, h, -.6], [x + 1.4, h + 1.3, -.6]], .04, .04, 4, MAT.STEEL, 1, rail); P.tube([[x, h, .6], [x + 1.4, h + 1.3, .6]], .04, .04, 4, MAT.STEEL, 1, rail); }
    P.quad([a - 1, h, -.72], [-a + 1, h, -.72], [-a + 1, h + 1.35, -.72], [a - 1, h + 1.35, -.72], led ? MAT.LED : MAT.ATLAS, [1, 1, 1], led ? [0, .25, 1, .125] : [0, .5, 1, .375]);
    if (led) for (let k = 0; k < 5; k++) P.box((2 - k) * 1.0, h - .65, -.7, .8, 1.1, .2, MAT.BLACK, dark);
  };
  gantry(S0 + 9, 1); gantry(S0 + T.L * .36, 0); gantry(S0 + T.L * .68, 0);
  { const p = T.pos(S0 + 9, 0); w.lights = [0, 1, 2, 3, 4].map(k => { const l = (2 - k) * 1.0; return [p.x + p.tz * l - p.tx * .84, p.y + 6.55, p.z - p.tx * l - p.tz * .84]; }); }
  // Floodlight masts, marshal panels, braking boards
  w.lamps = [];
  for (let s = 35, k = 0; s < T.L; s += 95, k++) {
    const sd = k % 2 ? 1 : -1, i = s / T.ds | 0, lat = sd * ((sd > 0 ? T.bl[i] : T.br[i]) + 4); if (sd > 0 && Math.abs(T.x[i]) < 30 && T.z[i] > -200 && T.z[i] < 160) continue;
    const p = place(s, lat, 0, sd > 0 ? -Math.PI / 2 : Math.PI / 2); // +z faces the track
    P.tube([[0, -1, 0], [0, 17, 0]], .17, .17, 7, MAT.STEEL, 1, [.6, .62, .65]); P.box(0, 17.4, .2, 3.6, 1.7, .25, MAT.STEEL, dark);
    for (let a = 0; a < 5; a++) for (let b = 0; b < 2; b++) P.quad([-1.6 + a * .66, 16.7 + b * .78, .36], [-1.02 + a * .66, 16.7 + b * .78, .36], [-1.02 + a * .66, 17.34 + b * .78, .33], [-1.6 + a * .66, 17.34 + b * .78, .33], MAT.GLOW, [9, 9.4, 10]);
    w.lamps.push([p.x, p.y + 17, p.z]);
  }
  for (const i of cor) for (const m of [100, 50]) for (const sd of [T.k[i] > 0 ? -1 : 1]) { place(i * T.ds - m - 60, sd * 10.2); P.box(0, .9, 0, .9, .8, .06, MAT.MATTE, wht); for (let q = 0; q < m / 50; q++) P.quad([.35 - q * .3, .55, -.05], [.2 - q * .3, .55, -.05], [.05 - q * .3, 1.25, -.05], [.2 - q * .3, 1.25, -.05], MAT.MATTE, [.8, .05, .04]); P.tube([[0, -.1, 0], [0, .6, 0]], .04, .04, 5, MAT.STEEL, 1, rail); }
  P.T = null; w.props = P; w.crowd = new Float32Array(crowd);

  // Exactly 23,000 trees, clustered into woods, stored cell by cell for culling
  const want = 23000, cell = 110, cells = new Map(); let placed = 0, guard = 0;
  while (placed < want && guard++ < 2e6) {
    const r = 60 + Math.pow(R(), .62) * 1350, a = R() * TAU, x = 400 + Math.cos(a) * r, z = -40 + Math.sin(a) * r * .95;
    const dens = .5 + .5 * Math.sin(x * .011 + 2 * Math.sin(z * .007)) * Math.cos(z * .013 + 1.5 * Math.sin(x * .005)); if (R() > dens * 1.25 + .06) continue;
    let ok = 1; for (let i = 0; i < N && ok; i += 2) { const dx = x - T.x[i], dz = z - T.z[i], d = dx * dx + dz * dz; if (d < 1700) { const l = dx * T.tz[i] - dz * T.tx[i], lim = (l > 0 ? T.bl[i] : T.br[i]) + 9; if (d < lim * lim) ok = 0; } }
    if (!ok || keep.some(k => (x - k[0]) ** 2 + (z - k[1]) ** 2 < k[2] ** 2) || (x > -75 && x < 45 && z > -260 && z < 200)) continue;
    const y = w.groundY(x, z), con = Math.sin(x * .008 + 4) + Math.sin(z * .0095) + (R() - .5) * 1.4 + y * .02 > .15 ? 1 : 0;
    const id = (x + 4000) / cell | 0, jd = (z + 4000) / cell | 0, k = id * 1000 + jd; let c = cells.get(k); if (!c) cells.set(k, c = { x: (id + .5) * cell - 4000, z: (jd + .5) * cell - 4000, y, r: cell * .71 + 6, a: [] });
    c.a.push(x, y - .25, z, (con ? 11 : 8.5) * (.7 + R() * .75), R() * TAU, con, R(), R()); placed++;
  }
  w.cells = [...cells.values()].map(c => ({ ...c, a: new Float32Array(c.a), n: c.a.length / 8 })); w.trees = placed;

  // Tree meshes in unit height: trunk plus textured leaf cards. mat: 0 bark, 1 leaf; col = (ao, sway, type)
  w.treeMesh = [0, 1].map(con => {
    const M = new Mesh(), Q = rng(31 + con);
    const card = (c, u, r, con, n) => { const b = M.count, h = [[-1, 0], [1, 0], [1, 1], [-1, 1]]; for (const [a, e] of h) M.put([c[0] + u[0] * a + r[0] * e, c[1] + u[1] * a + r[1] * e, c[2] + u[2] * a + r[2] * e], n, (a + 1) / 4 + con * .5, e, 1, [clamp(.35 + n[1] * .4 + Math.hypot(c[0], c[2]) * 1.2, .25, 1), c[1], con]); M.i.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    M.grid(4, 7, (u, v) => { const r = (con ? .018 : .026) * (1 - u * .7) + (u < .1 ? .01 : 0); return [Math.cos(v * TAU) * r + Math.sin(u * 5) * .01, u * (con ? .97 : .62), Math.sin(v * TAU) * r]; }, 0, { wrap: 1, c: [.8, 0, con], uv: (u, v) => [v, u * 6] });
    if (con) for (let l = 0; l < 13; l++) { const t = l / 12, y = .14 + t * .80, r = (.23 * (1 - t) + .035), k = l > 9 ? 4 : 6; for (let q = 0; q < k; q++) { const a = (q / k + l * .37) * TAU + Q() * .3, c = Math.cos(a), s = Math.sin(a), wd = r * .62; card([c * .005, y + .035, s * .005], [-s * wd, 0, c * wd], [c * r, -.075 - r * .25, s * r], 1, norm([c, .55, s])); } }
    else {
      for (let q = 0; q < 7; q++) { const a = q * 2.4, y = .3 + q * .04; M.tube([[0, y, 0], [Math.cos(a) * .1, y + .10, Math.sin(a) * .1], [Math.cos(a) * .22, y + .2, Math.sin(a) * .22]], .007, .007, 4, 0, 2, [.7, .2, 0]); }
      for (let q = 0; q < 46; q++) { const g = q * 2.39996, h = 1 - 2 * (q + .5) / 46, rr = Math.sqrt(1 - h * h), k = .72 + Q() * .3, n = [Math.cos(g) * rr, h, Math.sin(g) * rr], c = [n[0] * .27 * k, .66 + n[1] * .27 * k, n[2] * .27 * k], s = .10 + Q() * .045; const e = norm([Q() - .5, Q() - .5, Q() - .5]), a = norm(cross(n, e)), b = norm(cross(a, e)); card([c[0] - b[0] * s, c[1] - b[1] * s, c[2] - b[2] * s], a.map(q => q * s), b.map(q => q * s * 2), 0, n); }
    }
    return M;
  });
  return w;
}
if (typeof module !== 'undefined') module.exports = { buildTrack, buildWorld };
