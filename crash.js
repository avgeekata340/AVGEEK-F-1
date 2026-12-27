// Rigid-body crash: the car, loose wheels, front wing and shards all tumble under real contact impulses.
'use strict';
const Crash = {
  body(m, com, pts, mass, I) { // from a 4x4 matrix; com and contact points are in local space
    const R = [0, 1, 2].map(i => [m[i * 4], m[i * 4 + 1], m[i * 4 + 2]]), o = { R, com, pts: pts.map(p => [p[0] - com[0], p[1] - com[1], p[2] - com[2]]), mass, I, v: [0, 0, 0], w: [0, 0, 0], hit: 0 };
    o.p = [0, 1, 2].map(k => m[12 + k] + R[0][k] * com[0] + R[1][k] * com[1] + R[2][k] * com[2]); return o;
  },
  mat(o, m) { const R = o.R, c = o.com; for (let i = 0; i < 3; i++) { for (let k = 0; k < 3; k++) m[i * 4 + k] = R[i][k]; m[i * 4 + 3] = 0; } for (let k = 0; k < 3; k++) m[12 + k] = o.p[k] - R[0][k] * c[0] - R[1][k] * c[1] - R[2][k] * c[2]; m[15] = 1; return m; },
  step(o, h, T, bounce, fric) {
    o.v[1] -= 9.81 * h; for (let k = 0; k < 3; k++) o.p[k] += o.v[k] * h;
    for (const a of o.R) { const d = cross(o.w, a); for (let k = 0; k < 3; k++) a[k] += d[k] * h; }
    const F = norm(o.R[2]), L = norm(cross(o.R[1], F)); o.R[2] = F; o.R[0] = L; o.R[1] = cross(F, L);
    const G = T.loc(o.p[0], o.p[2], o.hint); o.hint = G.i; o.hit = 0;
    const push = (r, n, depth, e, mu) => {
      const vel = cross(o.w, r).map((x, k) => x + o.v[k]), vn = vel[0] * n[0] + vel[1] * n[1] + vel[2] * n[2]; for (let k = 0; k < 3; k++) o.p[k] += n[k] * depth * .25;
      if (vn >= 0) return; const rn = cross(r, n), j = -(1 + (vn < -1.2 ? e : 0)) * vn / (1 / o.mass + (rn[0] ** 2 + rn[1] ** 2 + rn[2] ** 2) / o.I); const t = vel.map((x, k) => x - vn * n[k]), tl = Math.hypot(...t) || 1, rt = cross(r, t.map(x => x / tl)), jt = Math.min(mu * j, tl / (1 / o.mass + (rt[0] ** 2 + rt[1] ** 2 + rt[2] ** 2) / o.I));
      const J = n.map((x, k) => x * j - t[k] / tl * jt), a = cross(r, J); for (let k = 0; k < 3; k++) { o.v[k] += J[k] / o.mass; o.w[k] += a[k] / o.I; } o.hit = Math.max(o.hit, -vn, tl * .12); o.at = [o.p[0] + r[0], o.p[1] + r[1], o.p[2] + r[2]];
    };
    for (const q of o.pts) {
      const r = [0, 1, 2].map(k => o.R[0][k] * q[0] + o.R[1][k] * q[1] + o.R[2][k] * q[2]), ds = r[0] * G.tx + r[2] * G.tz, dl = r[0] * G.tz - r[2] * G.tx, y = G.y + dl * G.bank + ds * G.pitch, d = y - (o.p[1] + r[1]); if (d > 0) push(r, [0, 1, 0], d, bounce, fric);
      const lat = G.lat + dl, B = lat > 0 ? G.bl : G.br, ov = Math.abs(lat) - B + .05; if (ov > 0 && o.p[1] + r[1] < y + 3.6) { const s = -Math.sign(lat); push(r, [G.tz * s, 0, -G.tx * s], Math.min(ov, .6), bounce * .8, .35); }
    }
    const dv = Math.exp(-h * .25), dw = Math.exp(-h * .5); for (let k = 0; k < 3; k++) { o.v[k] *= dv; o.w[k] = clamp(o.w[k] * dw, -26, 26); }
  },
};
