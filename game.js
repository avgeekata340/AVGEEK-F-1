// Driving, rivals, cameras, weather, sound and the interface.
'use strict';
{
const $ = id => document.getElementById(id), Q = new URLSearchParams(location.search), MOB = matchMedia('(pointer:coarse)').matches;
const cv = $('cv'), RED = matchMedia('(prefers-reduced-motion:reduce)').matches;
let gfx, T, W, V, now = 0, state = 'load', cam = 0, orbit = 0, wet = 0, rain = 0, sunI = 0;
const save = (() => { try { return JSON.parse(localStorage.getItem('agp') || '{}'); } catch { return {}; } })();
const store = () => { try { localStorage.setItem('agp', JSON.stringify(save)); } catch {} };
const DEF = { team: 0, laps: 10, rain: 0, dusk: 0, tyre: 0, lvl: 1, dmg: 1, simple: 1, alpha: 60, zoom: 1.6, steerA: 1, brakeA: 1, tc: 1, gasA: 0, man: 0, steerT: 0, sens: 100, size: 100, q: -1, blur: 1, focus: 1, fov: 0, shake: 1, auto: 1, map: 1, tower: 1, mph: 0, snd: 1, vol: 70, eng: 100, fx: 100, cam: 0,
  keys: { l: 'ArrowLeft', r: 'ArrowRight', up: 'ArrowUp', dn: 'ArrowDown', boost: 'ShiftLeft', drs: 'KeyE', gu: 'KeyX', gd: 'KeyZ', cam: 'KeyC', rain: 'KeyY', reset: 'KeyR', rew: 'KeyB', pause: 'Escape' }, pos: {} };
const opt = Object.assign({}, DEF, save.opt || {}); opt.keys = Object.assign({}, DEF.keys, opt.keys);
const keep = () => { save.opt = opt; store(); }; cam = opt.cam;

// ---------- weather and light ----------
const env = { sun: [0, 1, 0], sunC: [0, 0, 0], amb: [0, 0, 0], wet: 0, rain: 0, sunVis: 1, exp: 1 };
function weather(dt) {
  const k = 1 - Math.exp(-dt / 2.2); rain += (opt.rain - rain) * k; wet += (opt.rain - wet) * (1 - Math.exp(-dt / (opt.rain ? 5 : 14))); sunI += (opt.dusk - sunI) * k;
  const el = mix(.66, .135, sunI), az = mix(2.35, 2.72, sunI), se = Math.sin(el), m = 1 / (se + .04), st = smooth(.1, .9, rain);
  env.sun = [Math.cos(el) * Math.sin(az), se, Math.cos(el) * Math.cos(az)]; const tr = [.052, .115, .27].map(t => Math.exp(-t * m)), I = 22 * mix(1, .035, st);
  env.sunC = tr.map(t => t * I); env.amb = [.10, .10, .072].map((a, i) => a * (env.sunC[i] * se / Math.PI + mix(mix(1.3, .45, sunI), .55, st)));
  env.sunI = 1; env.cov = mix(.40, .93, st); env.den = mix(1, 1.5, st); env.storm = st; env.wet = clamp(wet, 0, 1); env.rain = rain; env.sunVis = 1 - st; env.cloudSh = .75 * (1 - st);
  env.exp = mix(mix(.62, 1.25, sunI), mix(2.3, 4.2, sunI), st);
}
// Tyre compounds: dry grip, wet grip, sidewall colour, grooved
const TYRES = [['Otomatik'], ['Soft', 1.86, 1.00, [.85, .05, .05]], ['Medium', 1.79, 1.00, [.9, .72, .06]], ['Hard', 1.72, .98, [.85, .85, .85]], ['Inter', 1.52, 1.27, [.06, .55, .12], 1], ['Wet', 1.38, 1.33, [.05, .25, .8], 1]];
const autoTyre = () => opt.rain ? 5 : 1, comp = p => TYRES[p && opt.tyre || autoTyre()], gripOf = t => mix(t[1], t[2], clamp(wet * 1.1, 0, 1)), grip = p => gripOf(comp(p));
const muPlan = () => { const t = comp(1); return mix(t[1], t[2], opt.rain) * .95; };

// ---------- cars ----------
const NAMES = TEAMS.map((_, i) => 'ARAÇ ' + (i + 1));
const cars = [];
const mkCar = i => ({ id: i, liv: i, player: i === 0, col: [[.5, .5, .5], [.5, .5, .5], [.5, .5, .5]], best: 0, m: new Float32Array(16), w: [0, 1, 2, 3].map(() => new Float32Array(16)), x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, v: 0, steer: 0, spin: 0, rainLight: 0, heat: 0, drs: 0, sec: [], lap: 0, prog: 0, s: 0, lat: 0, last: 0, t0: 0 });
function paint() { cars.forEach((c, i) => { c.liv = i === 0 ? opt.team : i <= opt.team ? i - 1 : i; c.col = TEAMS[c.liv].slice(0, 3).map(lin); }); }
function pose(c) { // body and wheel matrices from yaw, slope and roll
  const f = [Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch)], l0 = [Math.cos(c.yaw), Math.tan(c.roll), -Math.sin(c.yaw)], l = norm(l0), u = norm(cross(f, l)), L = cross(u, f);
  const set = (m, a, b, d, p) => { m[0] = a[0]; m[1] = a[1]; m[2] = a[2]; m[3] = 0; m[4] = b[0]; m[5] = b[1]; m[6] = b[2]; m[7] = 0; m[8] = d[0]; m[9] = d[1]; m[10] = d[2]; m[11] = 0; m[12] = p[0]; m[13] = p[1]; m[14] = p[2]; m[15] = 1; };
  const h = c.y, P = (x, y, z) => [c.x + L[0] * x + u[0] * y + f[0] * z, h + L[1] * x + u[1] * y + f[1] * z, c.z + L[2] * x + u[2] * y + f[2] * z]; const dp = c.dive || 0, dr = c.lean || 0;
  const f2 = norm([f[0] - u[0] * dp, f[1] - u[1] * dp, f[2] - u[2] * dp]), L2 = norm([L[0] + u[0] * dr, L[1] + u[1] * dr, L[2] + u[2] * dr]); set(c.m, L2, cross(f2, L2), f2, P(0, c.ride || 0, 0)); c.f = f; c.l = L; c.u = u;
  for (let k = 0; k < 4; k++) { const sd = k % 2 ? -1 : 1, fr = k < 2, a = fr ? c.steer : 0, C = Math.cos(a), S = Math.sin(a), ff = [0, 1, 2].map(i => f[i] * C + L[i] * S), ll = [0, 1, 2].map(i => L[i] * C - f[i] * S), sp = c.spin, cs = Math.cos(sp), sn = Math.sin(sp);
    const uu = [0, 1, 2].map(i => u[i] * cs + ff[i] * sn), fw = [0, 1, 2].map(i => ff[i] * cs - u[i] * sn); sd > 0 ? set(c.w[k], ll, uu, fw, P(CAR.tf, CAR.r, CAR.zf)) : set(c.w[k], ll.map(x => -x), uu, fw.map(x => -x), P(-CAR.tf, CAR.r, CAR.zf));
    const p = P(sd * (fr ? CAR.tf : CAR.tr), CAR.r + (c.sus ? c.sus[k] : 0), fr ? CAR.zf : CAR.zr); c.w[k][12] = p[0]; c.w[k][13] = p[1]; c.w[k][14] = p[2]; }
}
const RT = [0, 23, 34, 45, 55, 65, 75, 85, 96];
const P = { vx: 0, vy: 0, r: 0, thr: 0, brk: 0, st: 0, gear: 1, rpm: 4000, ers: 1, boost: 0, slip: 0, off: 0, ti: 0, drs: 0, dOn: 0, cut: 0, bump: 0, ax: 0, ay: 0 };
const input = { l: 0, r: 0, up: 0, dn: 0, boost: 0, pad: null };
function placePlayer(s, lat) { const c = cars[0], p = T.pos(s, lat); c.x = p.x; c.z = p.z; c.y = p.y; c.yaw = Math.atan2(p.tx, p.tz); Object.assign(P, { vx: 0, vy: 0, r: 0, st: 0, thr: 0, brk: 0, gear: 1, ti: p.i }); c.s = ((s % T.L) + T.L) % T.L; }
function grid() {
  cars.forEach((c, i) => { const slot = i === 0 ? 5 : i <= 5 ? i - 1 : i, s = T.start - 5 - slot * 8, lat = slot % 2 ? -3 : 3; c.lap = 0; c.prog = s - T.start; c.s = ((s % T.L) + T.L) % T.L; c.lat = lat; c.v = 0; c.spin = 0; c.best = 0; c.last = 0; c.t0 = 0; c.sec = []; c.secN = 0; c.fin = 0; c.skill = [.80, .885, .945][opt.lvl] + .006 * (9 - i); if (i === 0) placePlayer(s, lat); else setAI(c, 0); });
}
function driver(c) { // autopilot used for the menu, demo mode and tests
  const L = T.loc(c.x, c.z, P.ti), v = Math.max(P.vx, 5), la = 7 + v * .42, i = T.W(Math.round((L.s + la) / T.ds)), tx = T.x[i] + T.tz[i] * T.line[i] - c.x, tz = T.z[i] - T.tx[i] * T.line[i] - c.z, a = Math.atan2(tx, tz) - c.yaw, al = Math.atan2(Math.sin(a), Math.cos(a));
  const want = Math.atan(2 * 3.6 * Math.sin(al) / Math.hypot(tx, tz)) + 0, tv = V[T.W(Math.round((L.s + v * .12) / T.ds))] * .93; return { st: want * 1.25, thr: v < tv ? clamp((tv - v) * .5 + .25, 0, 1) : 0, brk: v > tv + .6 ? clamp((v - tv) * .28, 0, 1) : 0 };
}
function physics(dt, auto) {
  const c = cars[0], L = T.loc(c.x, c.z, P.ti); P.ti = L.i; P.L = L; const v = Math.max(P.vx, 0), a = 1.98, b = 1.62, m = 800, Iz = 1150, al = Math.abs(L.lat);
  const onKerb = al > 7 && al < 8.6, gr = al > 8.6 ? L.grav * smooth(9.5, 11, al) : 0, off = al > 8.6 ? 1 : 0; P.off = off; const mu = grip(1) * (off ? mix(.55, .42, gr) : onKerb ? .95 : 1);
  // controls
  let want, tT, tB; const DF = (3.1 - .55 * P.drs) * v * v, lim = clamp(3.6 * mu * (9.81 + DF / m) / Math.max(v * v, 30) + .115, .03, .36);
  if (auto) { const d = driver(c); want = clamp(d.st, -lim, lim); tT = d.thr; tB = d.brk; }
  else { const s = clamp((input.pad !== null ? input.pad : input.l - input.r) * opt.sens / 100, -1, 1); want = s * lim; tB = input.dn; tT = opt.gasA && !tB ? 1 : input.up; if (opt.brakeA || opt.steerA) { const tv = Math.min(...[.1, .5, .9].map(k => V[T.W(Math.round((L.s + v * k * .55) / T.ds))])) * 1.02; if (opt.brakeA && v > tv + 1.5 && !tB) { tT = 0; tB = clamp((v - tv) * .16, 0, .9); } const line = T.pos(L.s + 8 + v * .35, clamp(L.lat, -5.5, 5.5)), h = Math.atan2(line.tx, line.tz) - c.yaw, e = Math.atan2(Math.sin(h), Math.cos(h)); if (opt.steerA && v > 5) want = clamp(want + e * mix(.42, .16, Math.abs(s)) - P.r * .012, -lim, lim); } if (state === 'grid') { tT = 0; tB = 1; } }
  const rs = (auto ? 9 : Math.abs(want) < Math.abs(P.st) ? 9 : 5) * dt; P.st += clamp((want - P.st) * Math.min(1, rs * 1.6), -rs * .12, rs * .12); P.thr += clamp(tT - P.thr, -9 * dt, 5 * dt); P.brk += clamp(tB - P.brk, -12 * dt, 9 * dt);
  P.boost = input.boost && !auto && P.ers > .01 && P.thr > .5 && state === 'race' ? 1 : 0; P.ers = clamp(P.ers - P.boost * dt / 14 + (P.brk * .09 + .004) * dt * (v > 15), 0, 1);
  // loads, slip angles, tyre forces with a friction circle
  const beta = v > 4 ? Math.atan2(P.vy, v) : 0, st = P.st - (v > 12 ? clamp(beta + P.r * b / Math.max(v, 8) * .0, -.25, .25) * -.35 * (opt.steerA ? 1 : .6) : 0); const tr = m * P.ax * .28 / 3.6; const Ff = Math.max(500, m * 9.81 * .45 + DF * .44 - tr), Fr = Math.max(500, m * 9.81 * .55 + DF * .56 + tr);
  const vv = Math.max(v, 3), af = Math.atan2(P.vy + a * P.r, vv) - st, ar = Math.atan2(P.vy - b * P.r, vv), pj = x => -Math.sin(1.55 * Math.atan(12 * x)); const rg = opt.steerA || auto ? 1.2 : 1.08; let Fyf = pj(af) * mu * Ff, Fyr = pj(ar) * mu * rg * Fr;
  const rf = P.vx / RT[P.gear], pw = (750e3 + P.boost * 130e3) * P.thr * (opt.man && !auto ? (rf > 1.02 ? 0 : smooth(.18, .72, rf) * .9 + .1) : 1) * (now < P.cut ? .25 : 1), room = Math.sqrt(Math.max(.05, 1 - (Fyr / (mu * rg * 1.02 * Fr)) ** 2)), trac = mu * Fr * (opt.tc ? .92 : 1.04) * room; let drive = Math.min(pw / Math.max(v, 12), 17500 * P.thr); P.ws = drive > trac ? (drive - trac) / trac : 0; drive = Math.min(drive, trac);
  const bmax = mu * (Ff + Fr) * .90 * Math.sqrt(Math.max(.1, 1 - (Fyf / (mu * Ff * 1.02)) ** 2)), br = P.brk * bmax * (v > .3 ? 1 : v / .3), drag = (1.0 - .19 * P.drs) * v * v + 180 + off * (900 + gr * 5200) * Math.min(1, v / 5) + (1 - P.thr) * 900 * Math.min(1, v / 10);
  const Fx = drive - br - drag * Math.min(1, v), ax = Fx / m - Fyf * Math.sin(st) / m - 9.81 * L.pitch; let ay = (Fyf * Math.cos(st) + Fyr) / m - 9.81 * L.bank * .9; const M = a * Fyf * Math.cos(st) - b * Fyr - P.r * 900 * (opt.steerA ? 2.2 : 1.1);
  if (v < 4) { P.vy *= Math.exp(-dt * 12); P.vx *= P.drs * 0 + 1; P.r = mix(P.r, v * Math.tan(P.st) / 3.6, Math.min(1, dt * 12)); ay = 0; } else P.r += M / Iz * dt;
  if ((opt.steerA || auto) && Math.abs(beta) > .09) { P.vy *= Math.exp(-dt * 5); P.r *= Math.exp(-dt * 3.5); } // stability control
  P.vx = Math.max(0, P.vx + (ax + P.vy * P.r) * dt); P.vy += (ay - v * P.r) * dt * (v < 4 ? 0 : 1); P.ax = mix(P.ax, ax, dt * 8); P.ay = mix(P.ay, v * P.r, dt * 8); P.slip = Math.max(Math.abs(af), Math.abs(ar)); c.yaw += P.r * dt;
  if (P.vx < .4 && P.brk > .5 && P.thr < .1) P.vx = 0;
  const S = Math.sin(c.yaw), C = Math.cos(c.yaw); c.x += (S * P.vx + C * P.vy) * dt; c.z += (C * P.vx - S * P.vy) * dt; c.spin += (P.vx * (1 + (P.ws > .1 ? .25 : 0))) / CAR.r * dt; c.steer = P.st; c.v = P.vx;
  // barriers: slide along, losing speed with the angle of impact
  const N = T.loc(c.x, c.z, P.ti), mg = 1.05, over = N.lat > 0 ? N.lat - (N.bl - mg) : -N.lat - (N.br - mg); if (over > 0) { const sg = Math.sign(N.lat), nx = N.tz * sg, nz = -N.tx * sg; c.x -= nx * over; c.z -= nz * over; const wx = S * P.vx + C * P.vy, wz = C * P.vx - S * P.vy, vn = wx * nx + wz * nz; if (vn > 0) { const k = 1.25 * vn, qx = (wx - nx * k) * (1 - Math.min(.25, vn * .02)), qz = (wz - nz * k) * (1 - Math.min(.25, vn * .02)); P.vx = Math.max(0, qx * S + qz * C); P.vy = qx * C - qz * S; const h = Math.atan2(N.tx, N.tz) - c.yaw; P.r = Math.sin(h) * Math.min(3, vn * .25); if (vn > 12.5 && opt.dmg && state === 'race' && !auto) { crash(vn, nx, nz, wx, wz); return; } if (vn > 2) { P.bump = Math.min(1, vn / 14); hit(vn); for (let i = 0; i < 16; i++) gfx.emit(c.x + nx, c.y + .3, c.z + nz, wx * .6 + (Math.random() - .5) * 6, Math.random() * 5, wz * .6 + (Math.random() - .5) * 6, .7, 2, .012, 1); } } }
  P.kerb = onKerb; P.stuck = state === 'race' && P.vx < 4 && P.thr > .5 ? (P.stuck || 0) + dt : 0; if (P.stuck > 2.2) { P.stuck = 0; reset(); }
}
function setAI(c, dt) { const p = T.pos(c.s, c.lat), q = T.pos(c.s + 3, c.lat + (c.dl || 0) * 3); c.x = p.x; c.z = p.z; c.y = p.y; c.yaw = Math.atan2(q.x - p.x, q.z - p.z); c.pitch = Math.atan(p.pitch); c.roll = Math.atan(p.bank); c.steer = clamp(T.lk[p.i] * 3.6, -.3, .3); c.spin += c.v / CAR.r * dt; }
function rivals(dt) {
  const pl = cars[0];
  for (let i = 1; i < cars.length; i++) {
    const c = cars[i], j = T.W(Math.round((c.s + c.v * .12) / T.ds)), gap = (pl.prog || 0) - c.prog, rub = clamp(gap / 900, -.045, .05); let tv = V[j] * (c.skill + rub), tl = T.line[j] * .9;
    for (const o of cars) { if (o === c) continue; let d = o.prog - c.prog; d -= Math.round(d / T.L) * T.L; const ol = o.player ? (P.L ? P.L.lat : 0) : o.lat; if (d > -5.5 && d < 26 && Math.abs(ol - c.lat) < 2.6) { tl = ol + (ol > 0 ? -3.1 : 3.1); if (d > 0 && d < 9 && Math.abs(ol - c.lat) < 1.9) tv = Math.min(tv, o.v * .985); } }
    tl = clamp(tl, -5.6, 5.6); const nl = c.lat + clamp((tl - c.lat) * 1.2, -4, 4) * dt * Math.min(1, c.v / 20); c.dl = clamp((nl - c.lat) / Math.max(.2, c.v * dt), -.12, .12); c.lat = nl;
    const mu = grip(), a = tv > c.v ? Math.min((tv - c.v) * 4, mu * 7, 750e3 / 800 / Math.max(c.v, 12)) : Math.max((tv - c.v) * 5, -mu * (9 + .0036 * c.v * c.v)); c.brk = a < -6; c.v = Math.max(0, c.v + a * dt); const d = c.v * dt; c.s = (c.s + d) % T.L; c.prog += d; setAI(c, dt); c.dive = clamp(-a * .0006, -.01, .016); lapCheck(c);
  }
  if (state === 'crash') return;
  // contact between cars: push apart along the shortest side
  for (let i = 1; i < cars.length; i++) { const o = cars[i], dx = pl.x - o.x, dz = pl.z - o.z; if (dx * dx + dz * dz > 30) continue; const f = [Math.sin(o.yaw), Math.cos(o.yaw)], lz = dx * f[0] + dz * f[1], lx = dx * f[1] - dz * f[0], ox = 2.02 - Math.abs(lx), oz = 5.2 - Math.abs(lz); if (ox > 0 && oz > 0) { if (ox < oz * .8) { const s = Math.sign(lx) || 1; pl.x += f[1] * s * ox * .6; pl.z -= f[0] * s * ox * .6; o.lat = clamp(o.lat - s * ox * .4, -6, 6); P.vy += s * .4; } else { const s = Math.sign(lz) || 1, dv = P.vx - o.v; pl.x += f[0] * s * oz * .5; pl.z += f[1] * s * oz * .5; if (dv * s < 0) { P.vx -= dv * .6; o.v += dv * .3; if (Math.abs(dv) > 17 && opt.dmg && state === 'race' && P.live) { crash(Math.abs(dv), f[0] * -s, f[1] * -s, Math.sin(pl.yaw) * P.vx, Math.cos(pl.yaw) * P.vx, 1); return; } if (Math.abs(dv) > 3) { P.bump = .6; hit(Math.abs(dv)); } } } } }
}
function sector(c) { const k = Math.floor((((c.prog % T.L) + T.L) % T.L) / T.L * 3); if (c.prog > 0 && k !== c.secN) { const t = now - (c.secT || c.t0), j = c.secN; c.secT = now; c.secN = k; const b = save.sec || (save.sec = []), good = !b[j] || t < b[j]; if (good) b[j] = t; c.sec[j] = [t, good]; if (k === 1) { c.sec[1] = c.sec[2] = 0; } } }
function lapCheck(c) { if (c.player) sector(c); const l = Math.floor(c.prog / T.L); if (l > c.lap - 1 && c.prog >= 0) { if (c.lap > 0) { c.last = now - c.t0; if (!c.best || c.last < c.best) c.best = c.last; if (opt.laps && c.lap >= opt.laps && !c.fin) { c.fin = now; if (c.player && state === 'race') finish(); } else if (c.player && state === 'race') lapDone(c); } c.t0 = now; c.lap = l + 1; } }

// ---------- effects from the tyres ----------
let spA = 0;
function wheels(dt) {
  const lim = gfx.q.spray, C0 = camS.e; spA += dt;
  if (spA < .016) return; const n = spA / .016; spA %= .016;
  for (const c of cars) {
    const d = Math.hypot(c.x - C0[0], c.z - C0[2]); if (d > 260 || !c.f) continue; const v = c.v, k = clamp((v - 9) / 55, 0, 1) * wet * lim * (d > 90 ? .4 : 1), wx = c.f[0] * v, wz = c.f[2] * v;
    for (let w = 0; w < 4; w++) { const m = c.w[w], px = m[12] - c.f[0] * .3, pz = m[14] - c.f[2] * .3, rear = w > 1;
      // standing water: a wall of mist thrown up behind each tyre, with streaking drops inside it
      if (wet > .15) { const q = k * n * (rear ? 1.7 : .55); for (let e = Math.floor(q + Math.random()); e-- > 0;) { const o = (Math.random() - .5) * 3.2 + (w % 2 ? -.7 : .7), dr = .34 + Math.random() * .30; gfx.emit(px + c.l[0] * (Math.random() - .5) * .3, c.y + .10 + Math.random() * .25, pz + c.l[2] * (Math.random() - .5) * .3, wx * dr + c.l[0] * o, 1.6 + v * (rear ? .115 : .05) * Math.random(), wz * dr + c.l[2] * o, 1 + Math.random() * 1.1, 0, .32 + Math.random() * .5, .40 * (.35 + .65 * k)); }
        if (d < 45) for (let e = Math.floor(q * 1.6 + Math.random()); e-- > 0;) { const o = (Math.random() - .5) * 5, dr = .45 + Math.random() * .4; gfx.emit(px, c.y + .08 + Math.random() * .3, pz, wx * dr + c.l[0] * o, 1.2 + v * .10 * Math.random(), wz * dr + c.l[2] * o, .35 + Math.random() * .5, 3, .006 + Math.random() * .006, .8); } }
      if (c.player && P.off && v > 6 && Math.random() < .5 * n) gfx.emit(px, c.y + .1, pz, wx * .3 + Math.random() * 2 - 1, 1.5 + Math.random() * 2.5, wz * .3 + Math.random() * 2 - 1, 1.1, wet > .5 ? 0 : 1, .35, .5);
      if (c.player && wet < .5 && rear && v > 3 && (P.ws > .5 || P.slip > .17) && Math.random() < .6 * n) gfx.emit(px, c.y + .1, pz, wx * .25, .7, wz * .25, 1.0, 0, .3, .30); }
    // the diffuser lifts a tall plume off the road between the rear wheels
    if (wet > .15 && Math.random() < k * n * 1.1) gfx.emit(c.x - c.f[0] * 2.4 + c.l[0] * (Math.random() - .5) * .8, c.y + .3, c.z - c.f[2] * 2.4 + c.l[2] * (Math.random() - .5) * .8, wx * .42, 3 + v * .10 * Math.random(), wz * .42, 1.6 + Math.random(), 0, .6 + Math.random() * .4, .30 * k);
    if (wet < .4 && v > 74 && Math.random() < .10 * n) for (let i = 0; i < 5; i++) gfx.emit(c.x - c.f[0] * 1.7 + (Math.random() - .5) * .5, c.y + .06, c.z - c.f[2] * 1.7 + (Math.random() - .5) * .5, wx * .72 + (Math.random() - .5) * 5, 1 + Math.random() * 3.2, wz * .72 + (Math.random() - .5) * 5, .35 + Math.random() * .4, 2, .009, 1);
  }
}

// ---------- cameras ----------
const camS = { e: [0, 5, 0], d: [0, 0, 1], up: [0, 1, 0], fov: 1, near: .12, far: 2600, vel: [0, 0, 0] }; let ls = null, tv = null, shake = 0, SP = null, spot = null, zm = 1.6, WR = null, lastRec = 0; const HIST = [];
const orb = { a: .75, ta: .75, h: .22, th: .22, t: -9 }; const CAMS = ['TAKİP', 'ÜST KAMERA', 'DİREKSİYON', 'BURUN', 'SPOTTER'];
function camera(dt, still) {
  const c = cars[0], v = P.vx, A = gfx.W / gfx.H, old = [...camS.e]; let hf = 1.25 + v * .0022, look; shake = mix(shake, 0, Math.min(1, dt * 5)); if (P.bump) { shake = RED ? 0 : P.bump; P.bump = 0; }
  const at = (x, y, z) => { const m = c.m; return [m[12] + m[0] * x + m[4] * y + m[8] * z, m[13] + m[1] * x + m[5] * y + m[9] * z, m[14] + m[2] * x + m[6] * y + m[10] * z]; };
  if (state === 'garage') { const p = A < 1.1; orb.a += (orb.ta - orb.a) * Math.min(1, dt * 5); orb.h += (orb.th - orb.h) * Math.min(1, dt * 5); if (now - orb.t > 5 && !RED && dt) orb.ta += dt * .16; const R = p ? 8.4 : 7.2; camS.e = [c.x + Math.sin(orb.a) * R * Math.cos(orb.h), c.y + .35 + Math.sin(orb.h) * R, c.z + Math.cos(orb.a) * R * Math.cos(orb.h)]; look = [c.x, c.y + .36, c.z]; hf = p ? .80 : .92; camS.up = [0, 1, 0]; }
  else if (state === 'menu') { orbit += dt * .11; const p = A < 1, R = p ? 7.8 : 6.6, a = c.yaw + .62 + Math.sin(orbit) * .5; camS.e = [c.x + Math.sin(a) * R, c.y + 1.15 + Math.sin(orbit * .7) * .25, c.z + Math.cos(a) * R]; look = [c.x, c.y + (p ? .1 : .42), c.z]; if (!p) { const rx = Math.cos(a), rz = -Math.sin(a); look[0] -= rx * 1.5; look[2] -= rz * 1.5; } hf = p ? .74 : .9; camS.up = [0, 1, 0]; }
  else if (WR && (state === 'crash' || state === 'rew')) { const g = T.pos(WR.s, WR.lat > 0 ? -5.5 : 5.5), a = Math.min(1, WR.t / 6); camS.e = [g.x + g.tx * (9 - a * 5), g.y + 2.2 + a * 1.6, g.z + g.tz * (9 - a * 5)]; const q = c.m; WR.look = WR.look || [q[12], q[13] + .5, q[14]]; look = WR.look = WR.look.map((x, i) => mix(x, q[12 + i] + (i === 1 ? .5 : 0), Math.min(1, dt * 7 + .02))); const D = Math.hypot(look[0] - camS.e[0], look[2] - camS.e[2]); hf = clamp(2 * Math.atan(5.2 / Math.max(6, D)), .16, 1.15); camS.up = [0, 1, 0]; }
  else if (cam === 4) { // trackside spotter: long lens, framing locked to the car at any distance
    if (!SP) { SP = []; for (let s = 0; s < T.L - 90; s += 190) { const i = T.W(Math.round(s / T.ds)); let q = 0; for (let k = -14; k <= 14; k++) q += T.k[T.W(i + k)]; const sd = Math.abs(T.x[i]) < 30 && Math.abs(T.z[i]) < 440 ? -1 : q > 0 ? 1 : -1, p = T.pos(s, sd * ((sd > 0 ? T.bl[i] : T.br[i]) + 3.2)); SP.push({ s, e: [p.x, T.y[i] + 8.5, p.z] }); } }
    const far = q => Math.abs(((q.s - c.s - 45) / T.L % 1 + 1.5) % 1 - .5) * T.L; let b = SP[0]; for (const q of SP) if (far(q) < far(b)) b = q; if (!spot || far(b) < far(spot) - 25 || still) spot = b;
    zm = mix(zm, opt.zoom, Math.min(1, dt * 6) || 1); const fr = 26 / zm, f = [Math.sin(c.yaw), Math.cos(c.yaw)], ah = fr * .16 * Math.min(1, v / 30); camS.e = [...spot.e]; look = [c.x + f[0] * ah, c.y + .55, c.z + f[1] * ah]; const D = Math.hypot(look[0] - camS.e[0], look[1] - camS.e[1], look[2] - camS.e[2]); hf = 2 * Math.atan(fr / 2 / D); camS.up = [0, 1, 0]; }
  else if (cam === 0) { const h = Math.atan2(Math.sin(c.yaw + clamp(P.vy / Math.max(v, 8), -.3, .3) * .6), Math.cos(c.yaw + clamp(P.vy / Math.max(v, 8), -.3, .3) * .6)); if (ls === null || still) ls = h; const df = Math.atan2(Math.sin(h - ls), Math.cos(h - ls)); ls += df * Math.min(1, dt * 7); const D = 6.3 + v * .010 - P.ax * .012, f = [Math.sin(ls), Math.cos(ls)]; camS.e = [c.x - f[0] * D, c.y + 1.9, c.z - f[1] * D]; look = [c.x + f[0] * 9, c.y + .72 + (c.f ? c.f[1] * 9 : 0), c.z + f[1] * 9]; const L = T.loc(camS.e[0], camS.e[2], P.ti); camS.e[1] = Math.max(camS.e[1], L.y + 1.1); camS.up = [0, 1, 0]; hf = 1.12 + v * .0030; }
  else { const q = [[0, 1.17, -.62, 0, .72, 8, 1.25], [0, .845, .13, 0, .72, 9, 1.32], [0, .60, 2.15, 0, .52, 12, 1.30]][cam - 1]; camS.e = at(q[0], q[1], q[2]); look = at(q[3] + P.st * 2.2, q[4], q[5]); hf = q[6]; camS.up = [c.m[4], c.m[5], c.m[6]]; }
  if (tv) { camS.e = tv.e; look = tv.l; hf = tv.f || .8; camS.up = [0, 1, 0]; }
  camS.spot = cam === 4 || state === 'crash' || state === 'rew'; if (opt.shake && !RED && state !== 'garage' && !tv && !camS.spot) { const k = (v * v * .0000009 * (cam ? .5 : 1) + (P.off ? .012 : P.kerb ? .008 : 0) * Math.min(1, v / 20) + shake * .10); camS.e[1] += (Math.sin(now * 71) + Math.sin(now * 113)) * k; look[1] += Math.sin(now * 97) * k * 2; look[0] += Math.sin(now * 83) * k * 2; }
  if (!camS.spot) hf += opt.fov * .01; camS.d = norm([look[0] - camS.e[0], look[1] - camS.e[1], look[2] - camS.e[2]]); const fv = 2 * Math.atan(Math.tan(hf / 2) / A); camS.fov = clamp(A < 1 && state !== 'garage' && !camS.spot ? Math.max(fv * .82, .9) : fv, camS.spot ? .02 : .4, 1.5); camS.zoom = camS.spot ? clamp(camS.fov / .9, .03, 1) : 1;
  if (dt > 0) camS.vel = [0, 1, 2].map(i => { const q = (camS.e[i] - old[i]) / dt; return Math.abs(q) > 130 ? 0 : q; });
}

// ---------- sound: V6 firing orders, wind, tyres, rain ----------
let au = null;
function audio() {
  if (au) { au.c.resume(); return; } const X = window.AudioContext || window.webkitAudioContext; if (!X) return; const c = new X(), g = c.createGain(), cp = c.createDynamicsCompressor(); g.gain.value = 0; g.connect(cp).connect(c.destination);
  const N = 40, re = new Float32Array(N), im = new Float32Array(N); [[1, .25], [2, .35], [3, 1], [4, .3], [6, .85], [9, .55], [12, .42], [15, .25], [18, .2], [24, .12], [30, .07]].forEach(([h, a], i) => { re[h] = a * Math.cos(i * 2); im[h] = a * Math.sin(i * 2); }); const w = c.createPeriodicWave(re, im);
  const sh = c.createWaveShaper(); sh.curve = Float32Array.from({ length: 512 }, (_, i) => Math.tanh((i / 256 - 1) * 2.6)); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; const eg = c.createGain(), o = [1, 1.004, .5].map(k => { const q = c.createOscillator(); q.setPeriodicWave(w); q.connect(sh); q.start(); return [q, k]; }); sh.connect(lp).connect(eg).connect(g);
  const bf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = bf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const nz = (t, f, q) => { const s = c.createBufferSource(); s.buffer = bf; s.loop = true; const b = c.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = q; const h = c.createGain(); h.gain.value = 0; s.connect(b).connect(h).connect(g); s.start(0, Math.random()); return [h, b]; };
  const ro = c.createOscillator(), rg = c.createGain(); ro.type = 'sawtooth'; ro.connect(rg).connect(g); rg.gain.value = 0; ro.start(); au = { bf, c, g, o, lp, eg, wind: nz('bandpass', 500, .5), scr: nz('bandpass', 1500, 5), rn: nz('highpass', 2400, .3), th: nz('lowpass', 160, 1), ro, rg };
}
function hit(v) { if (au && opt.snd) { const t = au.c.currentTime; au.th[0].gain.cancelScheduledValues(t); au.th[0].gain.setValueAtTime(Math.min(2.5, v * .22), t); au.th[0].gain.exponentialRampToValueAtTime(.0001, t + .35); } }
function beep(f, d) { if (!au || !opt.snd) return; const o = au.c.createOscillator(), g = au.c.createGain(), t = au.c.currentTime; o.frequency.value = f; g.gain.setValueAtTime(.18, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g).connect(au.c.destination); o.start(); o.stop(t + d); }
function sound() { if (!au) return; const t = au.c.currentTime, s = (p, v, k = .04) => p.setTargetAtTime(v, t, k), on = opt.snd && (state === 'race' || state === 'grid' || state === 'end' || state === 'crash'), f = P.rpm / 60 * .5; s(au.g.gain, on ? .8 * opt.vol / 100 : 0, .1); for (const [o, k] of au.o) s(o.frequency, f * k, .015); s(au.lp.frequency, 700 + P.thr * 5200 + P.rpm * .12); s(au.eg.gain, (.10 + P.thr * .22) * opt.eng / 100); s(au.wind[0].gain, (Math.min(.35, P.vx * P.vx * .00005)) * opt.fx / 100); s(au.wind[1].frequency, 300 + P.vx * 9); s(au.scr[0].gain, (P.off ? 0 : smooth(.12, .22, P.slip) * .22 * (1 - wet * .7) * (P.vx > 8 ? 1 : 0)) * opt.fx / 100); s(au.rn[0].gain, (rain * .10 + wet * Math.min(.12, P.vx * .002)) * opt.fx / 100); s(au.rg.gain, P.kerb && P.vx > 5 ? .12 : 0, .01); s(au.ro.frequency, Math.max(20, P.vx * .9)); }

// ---------- interface ----------
const fmt = t => !t ? '-:--.---' : (t / 60 | 0) + ':' + (t % 60).toFixed(3).padStart(6, '0'); let msgT = 0, lightsAt = 0, uiT = 0, back = 'race', U = null;
const say = (a, b = '') => { $('msg').textContent = ''; const h = document.createElement('b'); h.textContent = a; $('msg').append(h, b); $('msg').className = 'on'; msgT = now + 2.4; };
function lapDone(c) { const rec = !save.best || c.last < save.best; if (rec) save.best = c.last; store(); say(fmt(c.last), rec ? 'BEST LAP' : 'LAP ' + c.lap); }
const mm = $('map').getContext('2d'); let mapB = null; const css = q => `rgb(${q.map(v => Math.pow(v, .5) * 255 | 0)})`;
function drawMap() { const w = 148; if (!mapB) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < T.N; i++) { a = Math.min(a, T.x[i]); b = Math.max(b, T.x[i]); c = Math.min(c, T.z[i]); d = Math.max(d, T.z[i]); } const k = (w - 22) / Math.max(b - a, d - c); mapB = (x, z) => [w - ((x - a) * k + (w - (b - a) * k) / 2), w - ((z - c) * k + (w - (d - c) * k) / 2)]; } mm.setTransform(2, 0, 0, 2, 0, 0); mm.clearRect(0, 0, w, w); mm.beginPath(); for (let i = 0; i <= T.N; i += 3) mm.lineTo(...mapB(T.x[i % T.N], T.z[i % T.N])); mm.closePath(); mm.lineJoin = 'round'; mm.lineWidth = 6; mm.strokeStyle = 'rgba(0,0,0,.6)'; mm.stroke(); mm.lineWidth = 2.5; mm.strokeStyle = '#f2f2f0'; mm.stroke();
  for (let i = cars.length - 1; i >= 0; i--) { const c = cars[i], p = mapB(c.x, c.z); mm.beginPath(); mm.arc(p[0], p[1], i ? 3.4 : 6, 0, TAU); mm.fillStyle = css(c.col[0]); mm.fill(); mm.lineWidth = i ? 1 : 2.4; mm.strokeStyle = i ? '#000' : '#fff'; mm.stroke(); } }
const order = () => [...cars].sort((a, b) => (a.fin && b.fin ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : b.prog - a.prog));
function hud(dt) {
  if (now > msgT) $('msg').className = ''; uiT += dt; if (uiT < .07) return; uiT = 0; const c = cars[0]; $('spd').textContent = Math.round(P.vx * (opt.mph ? 2.237 : 3.6)); $('gear').textContent = state === 'grid' ? 'N' : P.gear; const k = clamp((P.rpm - 7000) / 4900, 0, 1) * 12; [...$('rev').children].forEach((e, i) => e.className = i < k ? 'on' : ''); $('ers').style.transform = `scaleX(${P.ers})`; $('dChip').className = P.dOn ? 'on' : P.dz && wet <= .4 ? 'rdy' : ''; $('tyChip').textContent = comp(1)[0].toUpperCase(); $('tDrs').classList.toggle('rdy', !!P.dz && wet <= .4);
  const ord = order(), pos = ord.indexOf(c) + 1; $('pos').textContent = pos; $('of').textContent = '/' + cars.length; $('lap').textContent = 'LAP ' + clamp(c.lap, 1, opt.laps || 999) + (opt.laps ? '/' + opt.laps : ''); $('cur').textContent = c.lap && state !== 'grid' ? fmt(now - c.t0) : '0:00.000'; $('best').textContent = fmt(save.best);
  for (let i = 0; i < 3; i++) { const e = $('sec').children[i], q = c.sec[i]; e.textContent = 'S' + (i + 1) + (q ? ' ' + q[0].toFixed(1) : ''); e.className = q ? q[1] ? 'best' : 'done' : ''; }
  [...$('tower').children].forEach((e, i) => { const o = ord[i]; e.children[0].textContent = i + 1; e.children[1].style.background = css(o.col[0]); e.children[2].textContent = NAMES[o.liv]; const g = i ? (ord[0].prog - o.prog) / Math.max(30, o.v) : 0; e.children[3].textContent = i ? '+' + Math.min(99.9, g).toFixed(1) : 'LEADER'; e.className = o.player ? 'me' : ''; }); drawMap();
}
function setState(s) { state = s; document.body.dataset.s = s; size(); }
function start() { clean(); WR = null; HIST.length = 0; $('rwd').className = ''; gfx.pd.fill(-99); gfx.dirty1 = 1; document.body.classList.remove('insp'); audio(); V = T.speeds(muPlan()); grid(); P.ers = 1; P.dOn = P.drs = 0; ls = null; acc = 0; document.body.classList.remove('res'); rain = wet = opt.rain; sunI = opt.dusk; weather(0); sky(); setState('grid'); lightsAt = now + 1.4; $('lights').className = 'on'; [...$('lights').children].forEach(e => e.className = ''); U.layout(); U.sync(); }
let skyKey = ''; function sky() { const k = opt.rain + '-' + opt.dusk; if (k === skyKey) return; skyKey = k; for (let i = 0; i < 2; i++) while (!gfx.stepDome(env, 4)); gfx.fade = 1; }
function lights() { const t = now - lightsAt, n = clamp(Math.floor(t) + 1, 0, 5); [...$('lights').children].forEach((e, i) => { const on = i < n && t < 5.9; if (on && !e.className) beep(440, .12); e.className = on ? 'on' : ''; }); if (t > 5.9) { setState('race'); beep(880, .5); $('lights').className = ''; say('GO', opt.laps ? opt.laps + ' LAPS' : 'SINIRSIZ'); cars.forEach(c => { c.t0 = c.secT = now; }); } }
function finish() { const c = cars[0], rec = !save.best || c.last < save.best; if (rec) save.best = c.last; store(); setState('end'); say('FINISH', 'P' + (order().indexOf(c) + 1)); setTimeout(() => { if (state !== 'end') return; const B = $('table'); B.textContent = ''; const L = order(), t0 = L[0].fin || now; $('rpos').textContent = 'P' + (L.indexOf(c) + 1); L.forEach((o, i) => { const r = document.createElement('li'); const f = o.fin ? (i ? '+' + (o.fin - t0).toFixed(3) : 'LEADER') : '+' + Math.max(.1, (L[0].prog - o.prog) / 62).toFixed(3); for (const [tag, x] of [['i', i + 1], ['s', ''], ['b', NAMES[o.liv]], ['u', fmt(o.best)], ['u', f]]) { const e = document.createElement(tag); e.textContent = x; if (tag === 's') e.style.background = css(o.col[0]); r.append(e); } if (o.player) r.className = 'me'; B.append(r); }); document.body.classList.add('res'); }, 3200); }
// ---------- crash, rewind, restart ----------
const cp = a => a.map(m => Float32Array.from(m)), PK = ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'spin', 'steer', 's', 'lat', 'prog', 'lap', 't0', 'secT', 'secN', 'v', 'last', 'best'], RK = ['vx', 'vy', 'r', 'gear', 'rpm', 'ers', 'ti', 'st'];
function record() { lastRec = now; const c = cars[0], pick = (o, K) => K.map(k => o[k]); HIST.push({ now, p: pick(c, PK), P: pick(P, RK), r: cars.slice(1).map(o => pick(o, PK)), m: Float32Array.from(c.m), w: cp(c.w), off: c.off && Object.fromEntries(Object.entries(c.off).map(([k, m]) => [k, Float32Array.from(m)])), deb: c.deb && cp(c.deb) }); if (HIST.length > 420) HIST.shift(); }
function crash(vn, nx, nz, wx, wz, car) { WR = { vn, nx, nz, wx, wz, car, t: 0, s: cars[0].s, lat: P.L ? P.L.lat : 0, look: null }; setState('crash'); }
function wreckStart() {
  const c = cars[0], w = WR, k = Math.min(1, w.vn / 32), box = [-.95, .95].flatMap(x => [.06, .62].flatMap(y => [-2.3, 0, 2.7].map(z => [x, y, z]))).concat([[0, 1.0, .5], [0, .95, -2.1], [0, 1, -.5]]), C = w.body = Crash.body(c.m, [0, .34, 0], box, 800, 950), L = c.l, side = w.nx * L[0] + w.nz * L[2] > 0 ? 0 : 1;
  C.v = [w.wx - w.nx * w.vn * 1.35, 2.2 + 4.2 * k, w.wz - w.nz * w.vn * 1.35]; C.w = [c.f[0] * (side ? -1 : 1) * (2.5 + 7 * k) + L[0] * (Math.random() - .3) * 3 * k, (side ? 1 : -1) * (1.5 + 3 * k), c.f[2] * (side ? -1 : 1) * (2.5 + 7 * k) + L[2] * (Math.random() - .3) * 3 * k]; C.hint = P.ti;
  const im = M4.inv(c.m), ring = Array.from({ length: 8 }, (_, i) => [i % 2 ? .13 : -.13, Math.cos(i * .785) * CAR.r, Math.sin(i * .785) * CAR.r]), fling = (o, s) => { o.v = [C.v[0] * (.8 + Math.random() * .5) - w.nx * Math.random() * 5, 3 + Math.random() * 6 * s, C.v[2] * (.8 + Math.random() * .5) - w.nz * Math.random() * 5]; o.w = [0, 1, 2].map(() => (Math.random() - .5) * 26); o.hint = P.ti; return o; };
  w.rel = c.w.map(m => M4.mul(im, m)); w.loose = {}; const lost = [side, w.vn > 19 ? side + 2 : -1, w.vn > 27 ? 1 - side : -1]; for (const q of lost) if (q >= 0) w.loose[q] = fling(Crash.body(c.w[q], [0, 0, 0], ring, 12, 1.1), 1);
  const o = CAR_FW; w.wing = fling(Crash.body(M4.mul(c.m, M4.part(o, [0, 0, 0])), [0, 0, 0], [[-.95, 0, 0], [.95, 0, 0], [0, .1, .25], [0, 0, -.3]], 12, 3), .8);
  w.sh = Array.from({ length: 16 }, () => { const m = M4.mul(c.m, M4.part([(Math.random() - .5) * 1.6, .3 + Math.random() * .4, 1 + Math.random() * 1.6], [Math.random() * 6, Math.random() * 6, 0])); return fling(Crash.body(m, [0, 0, 0], [[-.2, 0, 0], [.2, 0, 0], [0, 0, .15]], 1, .02), 1); });
  P.thr = 0; P.brk = 0; P.dOn = 0; hit(30); crunch(); HIST.at(-1) && record(); burst(c.x + w.nx, c.y + .5, c.z + w.nz, 70, C.v); wreckDraw(); camera(0, 1); hud(.1); say('KAZA', Math.round(Math.hypot(w.wx, w.wz) * 3.6) + ' KM/H');
}
function burst(x, y, z, n, v) { for (let i = 0; i < n; i++) gfx.emit(x, y, z, v[0] * Math.random() + (Math.random() - .5) * 14, Math.random() * 9, v[2] * Math.random() + (Math.random() - .5) * 14, .4 + Math.random() * .9, 2, .008 + Math.random() * .008, 1); for (let i = 0; i < n / 7; i++) gfx.emit(x, y, z, v[0] * .4 * Math.random() + (Math.random() - .5) * 5, Math.random() * 3, v[2] * .4 * Math.random() + (Math.random() - .5) * 5, 1.4 + Math.random(), P.off || wet < .5 ? 1 : 0, .5, .5); }
function wreckDraw() { const c = cars[0], w = WR; Crash.mat(w.body, c.m); c.off = c.off || { fwing: new Float32Array(16) }; Crash.mat(w.wing, c.off.fwing); c.deb = c.deb || w.sh.map(() => new Float32Array(16)); w.sh.forEach((o, i) => Crash.mat(o, c.deb[i])); for (let k = 0; k < 4; k++) if (w.loose[k]) Crash.mat(w.loose[k], c.w[k]); else c.w[k].set(M4.mul(c.m, w.rel[k])); c.x = c.m[12]; c.y = c.m[13]; c.z = c.m[14]; c.f = [c.m[8], c.m[9], c.m[10]]; c.l = [c.m[0], c.m[1], c.m[2]]; c.v = 0; }
function wreck(dt) {
  const w = WR, C = w.body; w.t += dt; const slow = RED ? 1 : w.t < 1.9 ? .32 : mix(.32, 1, smooth(1.9, 2.5, w.t)), sd = dt * slow; w.acc = (w.acc || 0) + sd; const h = 1 / 240; let big = 0;
  while (w.acc > h) { w.acc -= h; Crash.step(C, h, T, .28, .55); big = Math.max(big, C.hit); for (const k in w.loose) Crash.step(w.loose[k], h, T, .62, .25); Crash.step(w.wing, h, T, .3, .5); for (const s of w.sh) Crash.step(s, h, T, .35, .5); }
  now -= dt - sd; msgT -= dt - sd; gfx.time = now; rivals(sd); wreckDraw(); if (now - lastRec > 1 / 30) record();
  if (big > 2.2 && C.at) { burst(C.at[0], C.at[1] + .05, C.at[2], Math.min(26, big * 2.5) | 0, C.v); if (big > 4 && now - (w.snd || 0) > .16) { w.snd = now; hit(big * 1.6); crunch(big / 14); } }
  if (Math.random() < .5) gfx.emit(C.p[0], C.p[1] + .2, C.p[2], C.v[0] * .3, 1.6, C.v[2] * .3, 2.2, 0, .5, .22); P.rpm = mix(P.rpm, 0, dt * 3); P.vx = Math.hypot(C.v[0], C.v[2]); P.slip = P.vx > 4 ? .2 : 0;
  if (w.t > 4.6 && !w.ask) { w.ask = 1; document.body.classList.add('cr'); }
}
const clean = () => { const c = cars[0]; c.off = c.deb = null; document.body.classList.remove('cr'); };
function goBack() { if (!['race', 'crash', 'pause'].includes(state) || HIST.length < 12) return; audio(); document.body.classList.remove('cr'); const end = HIST.at(-1).now, at = WR && state === 'crash' ? HIST.findIndex(h => h.off) : HIST.length; const from = HIST[Math.max(0, (at < 0 ? HIST.length : at) - 1)].now; RW = { i: HIST.length - 1, to: Math.max(0, HIST.findIndex(h => h.now >= from - 4)), f: 0 }; if (state !== 'crash') WR = null; setState('rew'); $('rwd').className = 'on'; }
let RW = null; const put = (o, K, a) => K.forEach((k, i) => o[k] = a[i]);
function rewind(dt) {
  RW.f += dt * 30 * 2.6; while (RW.f >= 1 && RW.i > RW.to) { RW.f--; RW.i--; } const h = HIST[RW.i], c = cars[0]; gfx.pd.fill(-99); gfx.dirty1 = 1; put(c, PK, h.p); put(P, RK, h.P); h.r.forEach((r, i) => { put(cars[i + 1], PK, r); setAI(cars[i + 1], 0); }); c.off = h.off; c.deb = h.deb; if (!c.off) { WR = null; pose(c); } c.m.set(h.m); c.w.forEach((m, k) => m.set(h.w[k])); if (c.off) { c.x = c.m[12]; c.y = c.m[13]; c.z = c.m[14]; }
  if (RW.i <= RW.to) { const d = now - h.now; for (const o of cars) { o.t0 += d; if (o.secT) o.secT += d; if (o.fin) o.fin += d; } HIST.length = 0; clean(); WR = null; ls = null; P.thr = P.brk = 0; P.L = null; $('rwd').className = ''; setState('race'); say('DEVAM'); }
}
function fromHere() { const s = WR ? WR.s : cars[0].s, d = cars[0].prog; clean(); gfx.pd.fill(-99); gfx.dirty1 = 1; const c = cars[0]; placePlayer(s, clamp(WR ? WR.lat : 0, -3, 3)); c.prog = d; P.vx = 14; P.drs = 0; WR = null; HIST.length = 0; ls = null; setState('race'); say('KAZA YERİNDEN DEVAM'); }
function crunch(v = 1) { if (!au || !opt.snd) return; const t = au.c.currentTime, s = au.c.createBufferSource(), b = au.c.createBiquadFilter(), g = au.c.createGain(); s.buffer = au.bf; b.type = 'bandpass'; b.frequency.setValueAtTime(2600, t); b.frequency.exponentialRampToValueAtTime(240, t + .5); b.Q.value = .8; g.gain.setValueAtTime(Math.min(1, v) * .9 * opt.fx / 100, t); g.gain.exponentialRampToValueAtTime(.001, t + .6); s.connect(b).connect(g).connect(au.g); s.start(t, Math.random()); s.stop(t + .65); }

function pause() { if (state !== 'race' && state !== 'grid') return; back = state; setState('pause'); if (au) au.g.gain.value = 0; }
function reset() { if (state !== 'race') return; const L = T.loc(cars[0].x, cars[0].z); placePlayer(L.s, clamp(L.lat, -4, 4)); P.vx = 12; ls = null; }
function garage() { clean(); WR = null; HIST.length = 0; gfx.pd.fill(-99); gfx.dirty1 = 1; document.body.classList.remove('res'); const c = cars[0]; c.x = c.z = 0; c.y = 0; c.yaw = c.pitch = c.roll = c.steer = 0; c.ride = c.dive = c.lean = c.tilt = c.nod = c.drs = 0; c.sus = null; c.steer = .16; c.v = 0; P.vx = 0; Object.assign(orb, { t: -9 }); if (au) au.g.gain.value = 0; U.go('garage'); setState('garage'); }
const genv = { sun: norm([.45, .80, .38]), sunC: [2.1, 2.1, 2.2], amb: [.12, .13, .15], wet: .15, rain: 0, sunVis: 0, cloudSh: 0, exp: 1.0, storm: 0 };
const tap = { cam: () => { U.cams(); }, rain: () => { opt.rain ^= 1; V = T.speeds(muPlan()); keep(); U.sync(); skyKey = ''; say(opt.rain ? 'YAĞMUR' : 'KURUYOR', opt.rain ? 'YOL ISLANIYOR' : ''); }, reset, pause, rew: () => goBack(), drs: () => drsBtn(), gu: () => opt.man && shift(P.gear + 1), gd: () => opt.man && P.vx < RT[Math.max(1, P.gear - 1)] * 1.04 && shift(P.gear - 1) }; const CAR_FW = [0, .16, 2.62];
const level = () => opt.q >= 0 ? opt.q : MOB ? 2 : 4;

// ---------- main loop ----------
let acc = 0, lt = 0, ms = 16, lastScale = 0;
const zone = s => T.zones.some(z => (((s - z[0]) % T.L) + T.L) % T.L < z[1]);
function shift(g) { g = clamp(g, 1, 8); if (g === P.gear) return; P.cut = now + .045; if (g > P.gear && au && opt.snd) hit(1.1); P.gear = g; }
const drsBtn = () => { if (P.dz && wet <= .4 && P.vx > 25) P.dOn ^= 1; };
function step(dt, auto) {
  weather(dt); const run = state === 'race' || state === 'grid' || state === 'end'; const CR = state === 'crash' || state === 'rew'; auto = auto || state === 'end'; if (gfx) gfx.time = now; const c = cars[0];
  if (run) { acc += dt; const h = 1 / 240; const s0 = c.s; P.live = !auto; while (acc >= h) { physics(h, auto); acc -= h; if (state === 'crash') { acc = 0; break; } } if (state === 'crash') { for (const q of cars) pose(q); wreckStart(); return; } const L = T.loc(c.x, c.z, P.ti); let d = L.s - c.s; if (d > T.L / 2) d -= T.L; if (d < -T.L / 2) d += T.L; c.s = L.s; c.prog += d; lapCheck(c); c.y = mix(c.y, L.y, 1 - Math.exp(-dt * 40)); const fd = Math.sin(c.yaw) * L.tx + Math.cos(c.yaw) * L.tz, sd = Math.sin(c.yaw) * L.tz - Math.cos(c.yaw) * L.tx; c.pitch = Math.atan(L.pitch * fd + L.bank * sd); c.roll = Math.atan(L.bank * fd - L.pitch * sd); c.dive = mix(c.dive || 0, clamp(-P.ax * .0006, -.012, .022), .2); c.lean = mix(c.lean || 0, clamp(P.ay * .0005, -.016, .016), .2); c.lat = L.lat; const bz = Math.sin(L.s * 1.7) * .4 + Math.sin(L.s * 3.9) * .3 + Math.sin(L.s * .53) * .3, bm = clamp(P.vx / 70, 0, 1) * .0035 + (P.off ? .014 : P.kerb ? .012 : 0) * Math.min(1, P.vx / 12); c.ride = mix(c.ride || 0, -P.vx * P.vx * 2.6e-6 + bz * bm, .35); c.sus = [0, 1, 2, 3].map(k => Math.sin(L.s * (2.3 + k * .31) + k * 2) * bm * .8); c.tilt = mix(c.tilt || 0, clamp(P.ay * .006, -.24, .24), .12); c.nod = mix(c.nod || 0, clamp(-P.ax * .0045, -.05, .2), .12);
    const z = zone(L.s); P.dz = z; const aid = MOB && opt.simple; if (aid && z && P.thr > .6) P.dOn = 1; if (aid) input.boost = z && P.ers > .15 ? 1 : 0; if (P.brk > .1 || !z || P.vx < 25 || wet > .4) P.dOn = 0; P.drs = mix(P.drs, P.dOn, Math.min(1, dt * 9)); c.drs = P.drs * .62; if (state === 'race' || state === 'end') rivals(dt); else if (state === 'grid') lights();
    if (!opt.man || auto) { let g = 1; while (g < 8 && P.vx > RT[g] * .955) g++; if (g < P.gear && P.vx > RT[g] * .82) g = P.gear; shift(g); } const tr = clamp(P.vx / RT[P.gear], .32, 1.02) * 12000 + (P.vx < 6 ? P.thr * 5000 : 0); P.rpm = mix(P.rpm, tr, Math.min(1, dt * 14)); }
  if (state === 'crash') wreck(dt); else if (state === 'rew') rewind(dt); else if (state === 'race' && now - lastRec > 1 / 30) record();
  for (const q of cars) { q.rainLight = q.player || 1 ? (wet > .25 ? (Math.sin(now * 25 + q.id) > -.2 ? 1 : .15) : (q.player ? P.brk > .3 : q.brk) ? .25 : .03) : 0; const ty = comp(q.player); q.tyre = ty[3]; q.tread = ty[4]; q.heat = mix(q.heat, (q.player ? P.brk > .3 && P.vx > 25 : q.brk) ? 1 : 0, Math.min(1, dt * 2)); if (!q.player || !cars[0].off) pose(q); }
  camera(dt); wheels(dt); hud(dt);
}
const scene = () => ({ cam: camS, env: state === 'garage' ? genv : env, cars: state === 'garage' ? cars.slice(0, 1) : cars, studio: state === 'garage', time: now, focus: [cars[0].x, cars[0].y, cars[0].z], focusCar: !!opt.focus, start: T.start, freezeSky: state === 'garage', blur: RED || state === 'garage' || !opt.blur ? 0 : .26, lens: cam === 0 || cam === 2 ? .8 : 1 });
function loop(t) {
  requestAnimationFrame(loop); const raw = (t - lt) / 1000 || .016; lt = t; if (document.hidden || state === 'pause') return; const dt = clamp(raw, .001, .05); now += dt;
  if (state === 'garage') { if (document.body.dataset.p !== 'garage') return; gfx.time = now; pose(cars[0]); camera(dt); U.tick(); gfx.frame(scene(), dt); return; }
  pads(); step(dt, false); sound(); gfx.frame(scene(), dt); if (state === 'race' && checks < 3 && now - lightsAt > 6.5 + checks * 2) { checks++; const bad = gfx.look(); if (bad) { if (rescue(bad)) return; } }
  ms = mix(ms, raw * 1000, .05); if (opt.auto && t - lastScale > 1800 && raw < .3) { lastScale = t; const s = gfx.scale; // too slow: give up hidden effects first, and only then a little resolution, never below 75%
    if (ms > 25) { if ((gfx.eco | 0) < 2) gfx.eco = (gfx.eco | 0) + 1; else gfx.scale = Math.max(gfx.max * .75, s * .9); } else if (ms < 17.3) { if (s < gfx.max) gfx.scale = Math.min(gfx.max, s * 1.06); } if (gfx.scale !== s) size(); }
}
let gpB = []; function pads() { let g = null; try { g = [...navigator.getGamepads()].find(q => q && q.connected); } catch { return; } if (!g) return; const b = i => g.buttons[i] ? g.buttons[i].value : 0, ax = Math.abs(g.axes[0]) < .08 ? 0 : g.axes[0]; if (ax || gpB.on) { input.pad = ax ? -Math.sign(ax) * Math.pow(Math.abs(ax), 1.4) : null; gpB.on = !!ax; } const v = [b(7), b(6), b(0)]; if (v.some((q, i) => q !== gpB[i])) { input.up = v[0]; input.dn = v[1]; input.boost = v[2]; } [[1, 'drs'], [5, 'gu'], [4, 'gd'], [3, 'cam'], [2, 'reset'], [9, 'pause']].forEach(([i, k]) => { const d = b(i) > .5; if (d && !gpB['b' + i]) tap[k](); gpB['b' + i] = d; }); v.forEach((q, i) => gpB[i] = q); }
function size() { if (!gfx || !gfx.tex.tWeb) return; const L = gfx.q, d = Math.min(devicePixelRatio || 1, L.dpr); let r = { left: 0, top: 0, width: innerWidth, height: innerHeight }; if (state === 'garage') { r = $('hero').getBoundingClientRect(); if (document.body.classList.contains('insp')) r = { left: 0, top: 0, width: innerWidth, height: innerHeight }; } if (r.width < 4 || r.height < 4) return; Object.assign(cv.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); gfx.resize(Math.max(2, r.width * d | 0), Math.max(2, r.height * d | 0)); }
// If this device draws the scene wrong, step down to a safer renderer and load again, once per step
let checks = 0; function rescue(why) { const n = (save.safe | 0) + 1; if (n > 3 || Q.has('nosafe')) return false; save.safe = n; if (why === 'lost' || n === 3) { opt.q = Math.max(0, level() - 2); save.safe = Math.min(n, 2); save.lost = (save.lost | 0) + 1; if (save.lost > 3) return false; } save.why = why; keep(); location.reload(); return true; }
async function boot() {
  const bar = (p, s) => { $('bar').style.transform = `scaleX(${p})`; if (s) $('what').textContent = s.toUpperCase(); }, rest = () => new Promise(r => setTimeout(r, 0));
  try {
    bar(.04, 'PİST ÇİZİLİYOR'); await rest(); T = buildTrack(); V = T.speeds(muPlan()); W = buildWorld(T); bar(.2, 'ARAÇLAR MODELLENİYOR'); await rest();
    const lv = Q.has('q') ? +Q.get('q') : level(), lod = q => [buildCar(q), buildWheel(CAR.wf, q), buildWheel(CAR.wr, q)], L = [lod(lv < 2 ? .7 : lv < 4 ? .85 : 1), lod(lv < 2 ? .34 : .42)]; try { await Promise.race([document.fonts.load('800 60px Montserrat', 'www'), new Promise(r => setTimeout(r, 2500))]); } catch {}
    for (let i = 0; i < TEAMS.length; i++) cars.push(mkCar(i)); opt.team = clamp(opt.team | 0, 0, TEAMS.length - 1); paint(); cv.addEventListener('webglcontextlost', e => { e.preventDefault(); rescue('lost'); }); gfx = new Gfx(cv, lv, Math.min(2, save.safe | 0)); gfx.max = gfx.q.scale; gfx.scale = gfx.max; let p = .25; for (const s of gfx.init(W, L)) { bar(p = Math.min(.7, p + .035), (s || '').replace(/i/g, 'İ')); await rest(); }
    rain = wet = opt.rain; sunI = opt.dusk; weather(0); for (let k = 0; k < 2; k++) while (!gfx.stepDome(env, 3)) { bar(p = Math.min(.92, p + .004)); await rest(); } gfx.fade = 1; skyKey = opt.rain + '-' + opt.dusk;
    for (let i = 0; i < cars.length; i++) $('tower').insertAdjacentHTML('beforeend', '<li><i></i><s></s><b></b><u></u></li>'); $('rev').innerHTML = '<i></i>'.repeat(12);
    grid(); cars.forEach(pose); U = makeUI({ CAMS, cam: () => cam, setCam: i => { cam = opt.cam = i; keep(); ls = null; spot = null; $('zbox').hidden = i !== 4; say(CAMS[i]); }, goBack, fromHere, mob: MOB, opt, keep, DEF, input, tap, orb, n: TEAMS.length, level: () => lv, paint, size, start, garage, now: () => now, state: () => state, resume: () => { audio(); lt = performance.now(); setState(back); }, reload: () => location.reload(), changed: o => { if (o === 'rain' || o === 'tyre') V = T.speeds(muPlan()); U.layout(); if (o === 'cam') cam = opt.cam; } }); U.layout();
    // every car photographed in the studio for the picker
    garage(); const th = [], tm = opt.team; const a0 = orb.a; orb.a = orb.ta = .95; orb.h = orb.th = .24; gfx.scale = 1; for (let i = 0; i < TEAMS.length; i++) { opt.team = i; paint(); state = 'garage'; gfx.resize(320, 180); pose(cars[0]); camera(0); gfx.frame(scene(), 0); if (i === 1) { const bad = gfx.look(); if (bad) { opt.team = tm; if (rescue(bad)) return; opt.team = i; } } const c = document.createElement('canvas'); c.width = 320; c.height = 180; c.getContext('2d').drawImage(cv, 0, 0); th.push(c); bar(.92 + i * .008, 'GARAJ HAZIRLANIYOR'); await rest(); } gfx.scale = gfx.max; orb.a = orb.ta = a0; opt.team = tm; U.thumbs(th); U.pick(tm);
    addEventListener('resize', size); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }); size(); bar(1); $('load').className = 'off';
    if (Q.has('t')) window.G = { step, scene, cars, P, T, W, gfx, env, opt, input, camS, start, setState, garage, pose, camera, orb, U, tap, finish, get now() { return now; }, set now(v) { now = v; }, set cam(v) { cam = v; }, set tv(v) { tv = v; }, get state() { return state; }, set wet(v) { wet = rain = v; opt.rain = v; V = T.speeds(muPlan()); weather(0); }, set dusk(v) { sunI = opt.dusk = v; weather(0); } }; else requestAnimationFrame(loop);
  } catch (e) { console.error(e); $('what').textContent = e.message === 'webgl2' ? 'BU TARAYICI WEBGL2 DESTEKLEMİYOR. GÜNCEL CHROME VEYA SAFARI İLE DENE.' : 'GRAFİK MOTORU AÇILAMADI: ' + String(e.message).slice(0, 160); }
}
boot();
}
