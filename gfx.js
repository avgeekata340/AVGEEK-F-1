// Renderer: raw WebGL2. Forward PBR into HDR + normals + depth, then GI, SSR, particles, bloom, output.
'use strict';
const M4 = {
  mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
  persp(f, a, n, r) { const t = 1 / Math.tan(f / 2); return new Float32Array([t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0]); },
  ortho(w, n, f) { return new Float32Array([1 / w, 0, 0, 0, 0, 1 / w, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]); },
  look(e, z, up) { z = norm(z); const x = norm(cross(up, z)), y = cross(z, x), d = q => -(q[0] * e[0] + q[1] * e[1] + q[2] * e[2]); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1]); },
  part(o, [a, b, c]) { const A = Math.cos(a), S = Math.sin(a), B = Math.cos(b), T = Math.sin(b), C = Math.cos(c), U = Math.sin(c); return new Float32Array([B * C, B * U, -T, 0, S * T * C - A * U, S * T * U + A * C, S * B, 0, A * T * C + S * U, A * T * U - S * C, A * B, 0, ...o, 1]); },
  inv(m) { // general inverse in doubles
    const a = Float64Array.from(m), o = new Float64Array(16), b = [];
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) b.push([a[i] * a[4 + j] - a[j] * a[4 + i], a[8 + i] * a[12 + j] - a[8 + j] * a[12 + i]]);
    const [b0, b1, b2, b3, b4, b5] = b.map(q => q[0]), [c0, c1, c2, c3, c4, c5] = b.map(q => q[1]), d = 1 / (b0 * c5 - b1 * c4 + b2 * c3 + b3 * c2 - b4 * c1 + b5 * c0);
    o[0] = a[5] * c5 - a[6] * c4 + a[7] * c3; o[1] = a[2] * c4 - a[1] * c5 - a[3] * c3; o[2] = a[13] * b5 - a[14] * b4 + a[15] * b3; o[3] = a[10] * b4 - a[9] * b5 - a[11] * b3;
    o[4] = a[6] * c2 - a[4] * c5 - a[7] * c1; o[5] = a[0] * c5 - a[2] * c2 + a[3] * c1; o[6] = a[14] * b2 - a[12] * b5 - a[15] * b1; o[7] = a[8] * b5 - a[10] * b2 + a[11] * b1;
    o[8] = a[4] * c4 - a[5] * c2 + a[7] * c0; o[9] = a[1] * c2 - a[0] * c4 - a[3] * c0; o[10] = a[12] * b4 - a[13] * b2 + a[15] * b0; o[11] = a[9] * b2 - a[8] * b4 - a[11] * b0;
    o[12] = a[5] * c1 - a[4] * c3 - a[6] * c0; o[13] = a[0] * c3 - a[1] * c1 + a[2] * c0; o[14] = a[13] * b1 - a[12] * b3 - a[14] * b0; o[15] = a[8] * b3 - a[9] * b1 + a[10] * b0;
    return Float32Array.from(o, x => x * d);
  }
};

class Gfx {
  constructor(cv, tier, safe = 0) {
    const g = this.g = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!g) throw new Error('webgl2');
    this.cv = cv; this.hdr = !!(g.getExtension('EXT_color_buffer_float') || g.getExtension('EXT_color_buffer_half_float')); g.getExtension('OES_texture_float_linear');
    this.aniso = g.getExtension('EXT_texture_filter_anisotropic');
    this.safe = safe; if (safe > 0) this.hdr = false; // 1: 8-bit targets, 2: also no bloom, reflections or GI
    this.tier = tier; // 0 low, 1 medium, 2 high
    // six quality levels: render scale, sky size, shadows, GI samples, reflection steps, tree detail range, spray
    this.q = [[.58, 1.5, 512, 6, 26, 1024, 0, 10, 45, .35], [.72, 1.5, 512, 6, 30, 1024, 5, 14, 70, .5], [.8, 2, 1024, 8, 34, 2048, 7, 18, 95, .7], [.92, 2, 1024, 8, 38, 2048, 9, 22, 120, .85], [1, 1.5, 1024, 8, 44, 2048, 12, 28, 150, 1], [1, 2, 2048, 10, 50, 4096, 18, 42, 220, 1]].map(([scale, dpr, dome, tiles, steps, sh, gi, ssr, near, spray]) => ({ scale, dpr, dome, tiles, steps, sh, gi, ssr, near, spray }))[tier]; if (safe > 1) this.q.gi = 0; if (this.q.sh > g.getParameter(g.MAX_TEXTURE_SIZE)) this.q.sh = 2048;
    this.vao0 = g.createVertexArray(); this.scale = 1; this.prog = {}; this.tex = {}; this.prev = null; this.time = 0;
    this.ubo = g.createBuffer(); this.ud = new Float32Array(144); g.bindBuffer(g.UNIFORM_BUFFER, this.ubo); g.bufferData(g.UNIFORM_BUFFER, this.ud.byteLength, g.DYNAMIC_DRAW); g.bindBufferBase(g.UNIFORM_BUFFER, 0, this.ubo);
    // particles
    this.pn = 5200; this.pd = new Float32Array(this.pn * 12).fill(-99); this.pi = 0; this.pb = g.createBuffer(); this.pvao = g.createVertexArray(); g.bindVertexArray(this.pvao); g.bindBuffer(g.ARRAY_BUFFER, this.pb); g.bufferData(g.ARRAY_BUFFER, this.pd.byteLength, g.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, 4, g.FLOAT, false, 48, i * 16); g.vertexAttribDivisor(i, 1); }
    this.dirty0 = 1e9; this.dirty1 = -1;
  }
  compile(name, vs, fs, def = '') {
    const safe = s => s.replace(/\b(pow|sqrt|normalize|smoothstep)\(/g, (_, k) => ({ pow: 'Pow', sqrt: 'Sqrt', normalize: 'Norm', smoothstep: 'Step' })[k] + '('), cut = GL_HEAD.length; if (vs.startsWith(GL_HEAD)) vs = GL_HEAD + safe(vs.slice(cut)); fs = safe(fs);
    const g = this.g, mk = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); return o; };
    const p = g.createProgram(), v = mk(g.VERTEX_SHADER, vs), f = mk(g.FRAGMENT_SHADER, GL_HEAD + def + fs); g.attachShader(p, v); g.attachShader(p, f); g.linkProgram(p); this.prog[name] = { p, v, f, name, u: null };
  }
  use(n) {
    const g = this.g, q = this.prog[n];
    if (!q.u) {
      if (!g.getProgramParameter(q.p, g.LINK_STATUS)) throw new Error(n + ': ' + (g.getShaderInfoLog(q.v) || '') + (g.getShaderInfoLog(q.f) || '') + (g.getProgramInfoLog(q.p) || ''));
      q.u = {}; q.s = {}; let unit = 0; g.useProgram(q.p);
      const c = g.getProgramParameter(q.p, g.ACTIVE_UNIFORMS);
      for (let i = 0; i < c; i++) { const a = g.getActiveUniform(q.p, i), l = g.getUniformLocation(q.p, a.name); if (!l) continue; q.u[a.name] = l; if ([g.SAMPLER_2D, g.SAMPLER_3D, g.SAMPLER_2D_SHADOW].includes(a.type)) { q.s[a.name] = unit; g.uniform1i(l, unit++); } }
      const b = g.getUniformBlockIndex(q.p, 'G'); if (b < 1e6) g.uniformBlockBinding(q.p, b, 0);
    }
    g.useProgram(q.p); this.cur = q;
    for (const s in q.s) if (this.tex[s]) this.bind(s, this.tex[s]);
    return q.u;
  }
  bind(name, t) { const g = this.g, u = this.cur.s[name]; if (u === undefined) return; g.activeTexture(g.TEXTURE0 + u); g.bindTexture(t.d3 ? g.TEXTURE_3D : g.TEXTURE_2D, t.t); }
  texture(w, h, ifmt, fmt, type, o = {}) {
    const g = this.g, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t);
    if (o.mips) g.texStorage2D(g.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, ifmt, w, h); else g.texStorage2D(g.TEXTURE_2D, 1, ifmt, w, h);
    const f = o.near ? g.NEAREST : g.LINEAR; g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, f); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, o.mips ? g.LINEAR_MIPMAP_LINEAR : f);
    const c = o.rep ? g.REPEAT : g.CLAMP_TO_EDGE; g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, c); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, c);
    if (o.cmp) { g.texParameteri(g.TEXTURE_2D, g.TEXTURE_COMPARE_MODE, g.COMPARE_REF_TO_TEXTURE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_COMPARE_FUNC, g.LEQUAL); }
    if (o.aniso && this.aniso) g.texParameterf(g.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, o.aniso);
    return { t, w, h, mips: o.mips };
  }
  hdrTex(w, h, o) { const g = this.g; return this.hdr ? this.texture(w, h, g.RGBA16F, g.RGBA, g.HALF_FLOAT, o) : this.texture(w, h, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, o); }
  canvasTex(c, o = {}) { const g = this.g, t = this.texture(c.width, c.height, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, { mips: 1, aniso: 8, ...o }); g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, g.RGBA, g.UNSIGNED_BYTE, c); g.generateMipmap(g.TEXTURE_2D); t.c = c; return t; }
  reCanvas(t) { const g = this.g; g.bindTexture(g.TEXTURE_2D, t.t); g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, g.RGBA, g.UNSIGNED_BYTE, t.c); g.generateMipmap(g.TEXTURE_2D); }
  fbo(cols, depth) { const g = this.g, f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f); cols.forEach((c, i) => g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0 + i, g.TEXTURE_2D, c.t, 0)); if (depth) g.framebufferTexture2D(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.TEXTURE_2D, depth.t, 0); g.drawBuffers(cols.length ? cols.map((_, i) => g.COLOR_ATTACHMENT0 + i) : [g.NONE]); const r = cols[0] || depth; return { f, w: r.w, h: r.h, c: cols }; }
  to(f) { const g = this.g; g.bindFramebuffer(g.FRAMEBUFFER, f ? f.f : null); g.viewport(0, 0, f ? f.w : this.cv.width, f ? f.h : this.cv.height); }
  full() { const g = this.g; g.bindVertexArray(this.vao0); g.drawArrays(g.TRIANGLES, 0, 3); }
  mips(t) { const g = this.g; g.activeTexture(g.TEXTURE15); g.bindTexture(g.TEXTURE_2D, t.t); g.generateMipmap(g.TEXTURE_2D); }
  focusTarget() {
    const g = this.g, w = this.cv.width, h = this.cv.height; if (this.fo && this.fo.w === w && this.fo.h === h) return this.fo.ok;
    if (this.fo) { g.deleteFramebuffer(this.fo.ms); g.deleteFramebuffer(this.fo.f); g.deleteRenderbuffer(this.fo.c); g.deleteRenderbuffer(this.fo.d); g.deleteTexture(this.fo.t.t); }
    const F = this.hdr ? g.RGBA16F : g.RGBA8, n = Math.min(4, (g.getInternalformatParameter(g.RENDERBUFFER, F, g.SAMPLES) || [0])[0] | 0), rb = f => { const r = g.createRenderbuffer(); g.bindRenderbuffer(g.RENDERBUFFER, r); g.renderbufferStorageMultisample(g.RENDERBUFFER, n, f, w, h); return r; };
    const o = this.fo = { w, h, c: rb(F), d: rb(g.DEPTH_COMPONENT24), t: this.hdrTex(w, h) }; const R = this.fbo([o.t]); o.f = R.f; o.ms = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, o.ms); g.framebufferRenderbuffer(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.RENDERBUFFER, o.c); g.framebufferRenderbuffer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.RENDERBUFFER, o.d); g.drawBuffers([g.COLOR_ATTACHMENT0]); o.ok = g.checkFramebufferStatus(g.FRAMEBUFFER) === g.FRAMEBUFFER_COMPLETE; return o.ok;
  }
  // Only the rectangle the car covers is touched, so this costs a fraction of a full-resolution frame
  focusCar(scene, VP) {
    const g = this.g, o = this.fo, c = scene.cars[0], m = c.m; let x0 = 1, y0 = 1, x1 = -1, y1 = -1, near = 0;
    if (c.off) near = 1; else for (const x of [-1.25, 1.25]) for (const y of [-.1, 1.25]) for (const z of [-2.7, 3.1]) { const p = [0, 1, 2].map(k => m[12 + k] + m[k] * x + m[4 + k] * y + m[8 + k] * z), q = k => VP[k] * p[0] + VP[4 + k] * p[1] + VP[8 + k] * p[2] + VP[12 + k], w = q(3); if (w < .15) { near = 1; break; } x0 = Math.min(x0, q(0) / w); x1 = Math.max(x1, q(0) / w); y0 = Math.min(y0, q(1) / w); y1 = Math.max(y1, q(1) / w); }
    if (near) x0 = y0 = -1, x1 = y1 = 1; const X = Math.max(0, (x0 * .5 + .5) * o.w - 4 | 0), Y = Math.max(0, (y0 * .5 + .5) * o.h - 4 | 0), W = Math.min(o.w, (x1 * .5 + .5) * o.w + 5 | 0) - X, H = Math.min(o.h, (y1 * .5 + .5) * o.h + 5 | 0) - Y; if (W < 2 || H < 2) return;
    g.bindFramebuffer(g.FRAMEBUFFER, o.ms); g.viewport(0, 0, o.w, o.h); g.enable(g.SCISSOR_TEST); g.scissor(X, Y, W, H); g.clearColor(0, 0, 0, 0); g.enable(g.DEPTH_TEST); g.depthMask(true); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); const u = this.use('object'); this.drawCars([c], u, 0, scene.cam); g.disable(g.DEPTH_TEST);
    g.bindFramebuffer(g.READ_FRAMEBUFFER, o.ms); g.bindFramebuffer(g.DRAW_FRAMEBUFFER, o.f); g.blitFramebuffer(X, Y, X + W, Y + H, X, Y, X + W, Y + H, g.COLOR_BUFFER_BIT, g.NEAREST);
    this.to(null); const e = this.env0, v = this.use('focus'), d = -((m[12] - scene.cam.e[0]) * -scene.cam.d[0] + (m[13] - scene.cam.e[1]) * -scene.cam.d[1] + (m[14] - scene.cam.e[2]) * -scene.cam.d[2]); this.bind('tH', o.t); g.uniform4f(v.fx, e.exp, 0, 0, this.safe > 1 ? 0 : mix(.05, .115, e.wet)); g.uniform1f(v.far, c.off ? 0 : Math.max(0, d - 4)); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); this.full(); g.disable(g.BLEND); g.disable(g.SCISSOR_TEST);
  }
  // How much of the canvas is blown-out white or empty: call right after frame()
  look() { const c = this.eye || (this.eye = document.createElement('canvas')); c.width = 32; c.height = 18; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.fillRect(0, 0, 32, 18); x.drawImage(this.cv, 0, 0, 32, 18); const d = x.getImageData(0, 0, 32, 18).data; let w = 0, b = 0; for (let i = 0; i < d.length; i += 4) { const m = Math.min(d[i], d[i + 1], d[i + 2]), M = Math.max(d[i], d[i + 1], d[i + 2]); if (m > 250) w++; if (M < 3) b++; } return this.g.isContextLost() ? 'lost' : w > 420 ? 'white' : b > 570 ? 'black' : ''; }
  mesh(m) {
    const g = this.g, d = m.data(), a = g.createVertexArray(); g.bindVertexArray(a); const vb = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, vb); g.bufferData(g.ARRAY_BUFFER, d.v, g.STATIC_DRAW); let o = 0;
    [3, 3, 2, 1, 3].forEach((n, i) => { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, n, g.FLOAT, false, 48, o); o += n * 4; }); const ib = g.createBuffer(); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, ib); g.bufferData(g.ELEMENT_ARRAY_BUFFER, d.i, g.STATIC_DRAW);
    return { a, vb, ib, n: d.i.length };
  }
  inst(vao, buf) { const g = this.g; g.bindVertexArray(vao); g.bindBuffer(g.ARRAY_BUFFER, buf); for (let i = 0; i < 2; i++) { g.enableVertexAttribArray(5 + i); g.vertexAttribPointer(5 + i, 4, g.FLOAT, false, 32, i * 16); g.vertexAttribDivisor(5 + i, 1); } }

  // ---- setup, in steps so the loading bar can move ----
  *init(world, cars) {
    const g = this.g, Q = GL_QUAD, q = this.q;
    for (const n of ['noise', 'asphalt', 'ground', 'vol', 'dome']) this.compile(n, Q, SH[n], n === 'dome' ? `#define STEPS ${q.steps}\n` : '');
    const H = GL_HEAD;
    this.compile('sky', Q, SH.sky); this.compile('terrain', H + SH.ribV, SH.terrain); this.compile('road', H + SH.ribV, SH.road); this.compile('object', H + SH.meshV, SH.object);
    this.compile('tree', H + SH.treeV, SH.tree); this.compile('bb', H + SH.bbV, SH.bb); this.compile('imp', H + SH.impV, SH.imp); this.compile('crowd', H + SH.crowdV, SH.crowd);
    this.compile('studio', Q, SH.studio); this.compile('floor', H + SH.ribV, SH.floor);
    this.compile('dep', H + SH.depV, SH.dep); this.compile('depT', H + SH.depTV, SH.depT);
    this.compile('gi', Q, SH.gi, `#define GISAMP ${q.gi || 1}\n`); this.compile('blur', Q, SH.blur); this.compile('comp', Q, SH.comp, `#define SSR ${this.safe > 1 ? 0 : 1}\n#define SSRN ${q.ssr}\n`);
    this.compile('part', H + SH.partV, SH.part); this.compile('rain', H + SH.rainV, SH.rain); this.compile('down', Q, SH.down); this.compile('up', Q, SH.up); this.compile('final', Q, SH.final); this.compile('fxaa', Q, SH.fxaa); this.compile('sharp', Q, SH.sharp); this.compile('focus', Q, SH.focus);
    yield 'Dokular hazırlanıyor';
    g.disable(g.DEPTH_TEST);
    const bake = (n, s, key) => { const t = this.texture(s, s, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, { mips: 1, rep: 1, aniso: 8 }), f = this.fbo([t]); this.to(f); this.use(n); this.full(); this.mips(t); g.deleteFramebuffer(f.f); this.tex[key] = t; };
    bake('noise', 256, 'tNoise'); yield 0; bake('asphalt', 1024, 'tAsph'); yield 'Asfalt işleniyor'; bake('ground', 1024, 'tGround'); yield 0;
    { const S = 64, t = g.createTexture(); g.bindTexture(g.TEXTURE_3D, t); g.texStorage3D(g.TEXTURE_3D, 5, g.RGBA8, S, S, S); g.texParameteri(g.TEXTURE_3D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); g.texParameteri(g.TEXTURE_3D, g.TEXTURE_MAG_FILTER, g.LINEAR); for (const w of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T, g.TEXTURE_WRAP_R]) g.texParameteri(g.TEXTURE_3D, w, g.REPEAT);
      const f = g.createFramebuffer(), u = this.use('vol');
      for (let z = 0; z < S; z++) { g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTextureLayer(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, t, 0, z); g.viewport(0, 0, S, S); g.useProgram(this.prog.vol.p); g.uniform1f(u.z, (z + .5) / S); this.full(); if (z % 16 === 15) yield z === 15 ? 'Bulut hacmi örülüyor' : 0; }
      g.activeTexture(g.TEXTURE14); g.bindTexture(g.TEXTURE_3D, t); g.generateMipmap(g.TEXTURE_3D); g.deleteFramebuffer(f); this.tex.tVol = { t, d3: 1 }; }
    const art = makeArt(); for (const k in art) this.tex[k] = this.canvasTex(art[k], { rep: k === 'tWall' });
    yield 'Ağaçlar dikiliyor';
    // tree impostors are photographed from the real tree meshes
    this.trees = world.treeMesh.map(m => this.mesh(m));
    { const t = this.texture(1024, 512, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, { mips: 1 }), d = this.texture(1024, 512, g.DEPTH_COMPONENT24, 0, 0, { near: 1 }), f = this.fbo([t], d); this.to(f); g.clearColor(.6, .4, 1, 0); g.enable(g.DEPTH_TEST); g.clear(16640); const u = this.use('imp'); this.trees.forEach((m, i) => { g.uniform1f(u.con, i); g.bindVertexArray(m.a); g.drawElements(g.TRIANGLES, m.n, g.UNSIGNED_INT, 0); }); this.mips(t); g.deleteFramebuffer(f.f); this.tex.tImp = t; }
    this.cells = world.cells; this.tb = [0, 1, 2].map(() => ({ b: g.createBuffer(), d: new Float32Array(23000 * 8), n: 0 })); // near broadleaf, near conifer, billboards
    for (const t of this.tb) { g.bindBuffer(g.ARRAY_BUFFER, t.b); g.bufferData(g.ARRAY_BUFFER, t.d.byteLength, g.DYNAMIC_DRAW); }
    this.trees.forEach((m, i) => this.inst(m.a, this.tb[i].b)); this.bbv = g.createVertexArray(); this.inst(this.bbv, this.tb[2].b);
    this.cb = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, this.cb); g.bufferData(g.ARRAY_BUFFER, world.crowd, g.STATIC_DRAW); this.cv0 = g.createVertexArray(); this.inst(this.cv0, this.cb); this.cn = world.crowd.length / 8;
    yield 'Pist döşeniyor';
    this.ribbon = this.mesh(world.ribbon); this.terrain = this.mesh(world.terrain); this.props = this.mesh(world.props); yield 0;
    // each level of detail: body, front wheel, rear wheel, then the parts that move on a pivot
    this.car = cars.map(([b, f, r]) => ({ g: [b, f, r].map(m => this.mesh(m)), p: ['flap', 'head', 'wheel', 'fwing'].map(k => ({ ...this.mesh(b.parts[k]), k, o: b.parts[k].pivot })) }));
    { const S = new Mesh(); S.grid(4, 3, (u, v) => [(u - .5) * .42 * (1 - v * .5), .03 * Math.sin(u * 5 + v * 3), (v - .5) * .30 + u * .06], MAT.CARBON); S.grid(2, 2, (u, v) => [(u - .5) * .2, .02 + .02 * u * v, (v - .5) * .16], MAT.PAINT); this.shard = this.mesh(S); }
    { const F = new Mesh(); F.quad([-40, 0, 40], [40, 0, 40], [40, 0, -40], [-40, 0, -40], 0); this.floor = this.mesh(F); const t = this.hdrTex(512, 512, { mips: 1 }), f = this.fbo([t]); this.to(f); this.use('studio'); this.full(); this.mips(t); this.studio = t; this.liv = makeLiveries().map(l => l.map(c => this.canvasTex(c))); }
    const S = q.sh; this.sm = [0, 1].map(() => { const t = this.texture(S, S, g.DEPTH_COMPONENT24, 0, 0, { cmp: 1 }); return { t, f: this.fbo([], t), m: null }; }); this.tex.sh0 = this.sm[0].t; this.tex.sh1 = this.sm[1].t;
    this.dome = [0, 1, 2].map(() => { const t = this.hdrTex(q.dome, q.dome, { mips: 1 }); return { t, f: this.fbo([t]) }; }); this.dk = 0; this.db = 1; this.tex.domeA = this.dome[0].t; this.tex.domeB = this.dome[1].t; this.domeLod = Math.log2(q.dome);
    yield 'Gökyüzü hesaplanıyor';
  }
  resize(w, h) {
    const g = this.g, W = Math.max(64, w * this.scale | 0), H = Math.max(64, h * this.scale | 0); if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; } if (this.W === W && this.H === H) return; this.W = W; this.H = H; this.prev = null;
    if (this.rt) { for (const t of this.rt) g.deleteTexture(t.t); for (const f of this.rf) g.deleteFramebuffer(f.f); }
    const T = this.rt = [], F = this.rf = [], tx = t => (T.push(t), t), fb = (...a) => { const f = this.fbo(...a); F.push(f); return f; }, w2 = W >> 1, h2 = H >> 1;
    this.tC = tx(this.hdrTex(W, H, { mips: 1 })); this.tN = tx(this.texture(W, H, g.RGB10_A2, g.RGBA, 0, { near: 1 })); this.tD = tx(this.texture(W, H, g.DEPTH_COMPONENT24, 0, 0, { near: 1 })); this.fMain = fb([this.tC, this.tN], this.tD);
    this.gi = [0, 1].map(() => { const t = tx(this.hdrTex(w2, h2)); return fb([t]); }); this.lit = fb([tx(this.hdrTex(W, H))]); this.fxb = fb([tx(this.hdrTex(w2, h2))]);
    this.bl = []; for (let i = 1; i < 7 && (H >> i) > 6; i++) this.bl.push(fb([tx(this.hdrTex(W >> i, H >> i))])); this.ldr = fb([tx(this.texture(W, H, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE))]); this.aa = fb([tx(this.texture(W, H, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE))]);
  }

  // Sky: march clouds a tile at a time into a back buffer, then cross-fade to it
  stepDome(env, all) {
    const g = this.g, D = this.q.dome, n = this.q.tiles, tot = n * n, w = [0, 1, 2].find(i => i !== this.db && i !== this.da0());
    if (this.dk === 0) this.denv = [env.sun[0], env.sun[1], env.sun[2], env.sunI, env.cov, env.den, env.storm, this.time];
    const u = this.use('dome'), e = this.denv; g.uniform4f(u.sunD, e[0], e[1], e[2], e[3]); g.uniform4f(u.cl, e[4], e[5], e[6], e[7]); this.to(this.dome[w].f); g.disable(g.DEPTH_TEST); g.enable(g.SCISSOR_TEST);
    let c = all ? all : 1; while (c-- && this.dk < tot) { const s = Math.ceil(D / n), x = this.dk % n, y = this.dk / n | 0; g.scissor(x * s, y * s, s, s); this.full(); this.dk++; } g.disable(g.SCISSOR_TEST);
    if (this.dk >= tot) { this.mips(this.dome[w].t); this.dA = this.db; this.db = w; this.dk = 0; this.fade = 0; this.tex.domeA = this.dome[this.dA].t; this.tex.domeB = this.dome[w].t; return true; } return false;
  }
  da0() { return this.dA === undefined ? 0 : this.dA; }

  emit(x, y, z, vx, vy, vz, life, kind, size, alpha) { const i = this.pi, d = this.pd, o = i * 12; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.time; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life; d[o + 8] = kind; d[o + 9] = size; d[o + 10] = Math.random(); d[o + 11] = alpha; this.dirty0 = Math.min(this.dirty0, i); this.dirty1 = Math.max(this.dirty1, i); this.pi = (i + 1) % this.pn; }

  gather(cam) {
    const T = this.tb, near = this.q.near / Math.max(.4, cam.zoom || 1); T.forEach(t => t.n = 0); const P = this.fr, lim = cam.far;
    for (const c of this.cells) {
      const dx = c.x - cam.e[0], dz = c.z - cam.e[2], d = Math.hypot(dx, dz);
      if (d - c.r > lim) continue; let vis = 1; for (const p of P) if (p[0] * c.x + p[1] * (c.y + 6) + p[2] * c.z + p[3] < -c.r - 8) { vis = 0; break; } if (!vis) continue;
      if (d - c.r > near) { T[2].d.set(c.a, T[2].n * 8); T[2].n += c.n; continue; }
      const a = c.a; for (let i = 0; i < a.length; i += 8) { const q = Math.hypot(a[i] - cam.e[0], a[i + 2] - cam.e[2]) < near ? a[i + 5] : 2, t = T[q], o = t.n++ * 8; for (let k = 0; k < 8; k++) t.d[o + k] = a[i + k]; }
    }
    const g = this.g; for (const t of T) if (t.n) { g.bindBuffer(g.ARRAY_BUFFER, t.b); g.bufferSubData(g.ARRAY_BUFFER, 0, t.d, 0, t.n * 8); }
  }
  // Car parts: 0 body, then wheels FL FR RL RR
  drawCars(cars, u, dep, cam) {
    const g = this.g;
    for (const c of cars) {
      const d = Math.hypot(c.m[12] - cam.e[0], c.m[14] - cam.e[2]) * (cam.zoom || 1), D = this.car[c.player || d < 14 ? 0 : 1], L = D.g; if (d > 900) continue;
      if (dep && d > 60) continue;
      if (!dep) { g.uniform3fv(u.pA, c.col[0]); g.uniform3fv(u.pB, c.col[1]); g.uniform3fv(u.pC, c.col[2]); g.uniform3fv(u.pT, c.tyre || [.9, .76, .1]); g.uniform4f(u.st, c.rainLight, c.heat, c.tread ? 1 : 0, 1); g.uniform1f(u.spin, Math.min(.5, (c.v || 0) / CAR.r / TAU / 60 * 1.2)); this.bind('tSide', this.liv[c.liv][0]); this.bind('tTop', this.liv[c.liv][1]); }
      g.uniformMatrix4fv(u.M, false, c.m); g.bindVertexArray(L[0].a); g.drawElements(g.TRIANGLES, L[0].n, g.UNSIGNED_INT, 0);
      if (d < 160) for (const p of D.p) { const a = p.k === 'flap' ? [c.drs || 0, 0, 0] : p.k === 'head' ? [c.nod || 0, -c.steer * .5, c.tilt || 0] : p.k === 'fwing' ? [0, 0, 0] : [0, 0, -c.steer * 5.5]; g.uniformMatrix4fv(u.M, false, c.off && c.off[p.k] || M4.mul(c.m, M4.part(p.o, a))); g.bindVertexArray(p.a); g.drawElements(g.TRIANGLES, p.n, g.UNSIGNED_INT, 0); }
      if (c.deb) for (const m of c.deb) { g.uniformMatrix4fv(u.M, false, m); g.bindVertexArray(this.shard.a); g.drawElements(g.TRIANGLES, this.shard.n, g.UNSIGNED_INT, 0); }
      for (let k = 0; k < 4; k++) { g.uniformMatrix4fv(u.M, false, c.w[k]); g.bindVertexArray(L[k < 2 ? 1 : 2].a); g.drawElements(g.TRIANGLES, L[k < 2 ? 1 : 2].n, g.UNSIGNED_INT, 0); }
    }
  }
  shadowMat(i, c, r, sun) { // stabilised by snapping to texels
    const S = this.q.sh, V = M4.look([0, 0, 0], sun, [0, 1, .01]), t = 2 * r / S, x = V[0] * c[0] + V[4] * c[1] + V[8] * c[2], y = V[1] * c[0] + V[5] * c[1] + V[9] * c[2], z = V[2] * c[0] + V[6] * c[1] + V[10] * c[2];
    V[12] = -Math.round(x / t) * t; V[13] = -Math.round(y / t) * t; V[14] = -z; const n = i ? 700 : 90; return M4.mul(M4.ortho(r, -n, n), V);
  }

  frame(scene, dt) {
    const g = this.g, { cam, env, cars } = scene, ID = Gfx.I || (Gfx.I = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])); this.time = scene.time; this.env0 = env; this.fc = (this.fc || 0) + 1;
    const ST = scene.studio; if (ST) { this.tex.domeA = this.tex.domeB = this.studio; } else if (this.dA !== undefined) { this.tex.domeA = this.dome[this.dA].t; this.tex.domeB = this.dome[this.db].t; } if (!scene.freezeSky && !ST) this.stepDome(env); this.fade = Math.min(1, (this.fade ?? 1) + dt * 1.2);
    const A = this.W / this.H, V = M4.look(cam.e, [-cam.d[0], -cam.d[1], -cam.d[2]], cam.up || [0, 1, 0]), VP = M4.mul(M4.persp(cam.fov, A, cam.near, cam.far + 2600), V), iVP = M4.inv(VP);
    this.fr = [0, 1, 2, 3].map(k => { const s = k & 1 ? -1 : 1, r = k >> 1, p = [0, 1, 2, 3].map(j => VP[j * 4 + 3] + s * VP[j * 4 + r]), l = Math.hypot(p[0], p[1], p[2]); return p.map(x => x / l); });
    const f0 = scene.focus, k0 = cam.spot ? 0 : 1, fw = [cam.d[0] * k0, 0, cam.d[2] * k0], sd = env.sun; this.sm[0].m = this.shadowMat(0, [f0[0] + fw[0] * 5, f0[1], f0[2] + fw[2] * 5], 13, sd);
    this.shUpd = !this.sm[1].m || this.fc % (this.eco > 1 ? 8 : 4) === 0 || scene.still; if (this.shUpd) { this.sm[1].c = cam.spot ? f0 : [cam.e[0] + fw[0] * 110, f0[1], cam.e[2] + fw[2] * 110]; this.sm[1].m = this.shadowMat(1, this.sm[1].c, 170, sd); }
    const U = this.ud, si = env.sunC; U.set(VP, 0); U.set(iVP, 16); U.set(this.prev || VP, 32); U.set(this.sm[0].m, 48); U.set(this.sm[1].m, 64);
    U.set([...cam.e, this.time % 4000, ...sd, env.wet, ...si, env.rain, this.fade, ST ? 9 : this.domeLod, this.W, this.H, cam.near, cam.far + 2600, env.cloudSh, Math.min(10, cars.length), ...env.amb, cam.zoom || 1], 80); cars.slice(0, 10).forEach((c, i) => U.set([c.m[12], c.m[14], c.m[8], c.m[10]], 104 + i * 4));
    this.prev = VP; g.bindBuffer(g.UNIFORM_BUFFER, this.ubo); g.bufferSubData(g.UNIFORM_BUFFER, 0, U);
    if (!ST) this.gather(cam); g.enable(g.DEPTH_TEST); g.depthMask(true); g.disable(g.BLEND); g.disable(g.CULL_FACE);
    // shadow cascades
    g.enable(g.POLYGON_OFFSET_FILL); g.polygonOffset(2, 3);
    for (let i = 0; i < 2; i++) {
      if (i && (!this.shUpd || ST)) continue; this.to(this.sm[i].f); g.clear(g.DEPTH_BUFFER_BIT); let u = this.use('dep'); g.uniformMatrix4fv(u.LP, false, this.sm[i].m); g.uniformMatrix4fv(u.M, false, ID);
      if (!ST) { g.bindVertexArray(this.props.a); g.drawElements(g.TRIANGLES, this.props.n, g.UNSIGNED_INT, 0); } this.drawCars(cars, u, 1, cam);
      if (i) { u = this.use('depT'); g.uniformMatrix4fv(u.LP, false, this.sm[i].m);
        { this.trees.forEach((m, k) => { const b = this.tb[k]; if (b.n) { g.bindVertexArray(m.a); g.drawElementsInstanced(g.TRIANGLES, m.n, g.UNSIGNED_INT, 0, b.n); } }); } }
    }
    g.disable(g.POLYGON_OFFSET_FILL);
    // opaque
    this.to(this.fMain); g.clear(g.DEPTH_BUFFER_BIT); if (ST) { g.clearBufferfv(g.COLOR, 0, [.004, .0045, .005, 1]); g.clearBufferfv(g.COLOR, 1, [.5, .5, 1, 0]); }
    let u = this.use('object'); g.uniformMatrix4fv(u.M, false, ID); this.drawCars(cars, u, 0, cam);
    if (ST) { this.use('floor'); g.bindVertexArray(this.floor.a); g.drawElements(g.TRIANGLES, this.floor.n, g.UNSIGNED_INT, 0); g.disable(g.DEPTH_TEST); } else {
    g.uniformMatrix4fv(u.M, false, ID); g.uniform4f(u.st, 0, 0, 0, 0); g.bindVertexArray(this.props.a); g.drawElements(g.TRIANGLES, this.props.n, g.UNSIGNED_INT, 0);
    u = this.use('road'); g.uniform2f(u.trk, scene.start, 0); g.bindVertexArray(this.ribbon.a); g.drawElements(g.TRIANGLES, this.ribbon.n, g.UNSIGNED_INT, 0);
    this.use('tree'); this.trees.forEach((m, k) => { if (this.tb[k].n) { g.bindVertexArray(m.a); g.drawElementsInstanced(g.TRIANGLES, m.n, g.UNSIGNED_INT, 0, this.tb[k].n); } });
    u = this.use('bb'); g.uniform3f(u.face, 0, 0, 0); if (this.tb[2].n) { g.bindVertexArray(this.bbv); g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, this.tb[2].n); }
    this.use('crowd'); g.bindVertexArray(this.cv0); g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, this.cn);
    this.use('terrain'); g.bindVertexArray(this.terrain.a); g.drawElements(g.TRIANGLES, this.terrain.n, g.UNSIGNED_INT, 0);
    g.depthFunc(g.LEQUAL); g.depthMask(false); u = this.use('sky'); g.uniform1f(u.sunVis, env.sunVis); this.full(); g.depthMask(true); g.depthFunc(g.LESS); g.disable(g.DEPTH_TEST); }
    // screen space
    this.mips(this.tC); const X = this.tex; X.tC = this.tC; X.tN = this.tN; X.tD = this.tD;
    if (!this.q.gi || this.eco > 0) { if (!this.noGI) { this.noGI = this.texture(1, 1, g.RGBA8, 0, 0); g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); } X.tG = this.noGI; } else {
    this.to(this.gi[0]); this.use('gi'); this.full(); X.tG = this.gi[0].c[0]; this.to(this.gi[1]); u = this.use('blur'); g.uniform2f(u.dir, 1 / this.gi[0].w, 0); this.full(); X.tG = this.gi[1].c[0]; this.to(this.gi[0]); u = this.use('blur'); g.uniform2f(u.dir, 0, 1 / this.gi[0].h); this.full(); X.tG = this.gi[0].c[0]; }
    this.to(this.lit); this.use('comp'); this.full();
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    if (env.rain > .02) { u = this.use('rain'); g.uniform3fv(u.vel, cam.vel); g.bindVertexArray(this.vao0); g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, (this.tier + 2) * 1300 * env.rain | 0); }
    g.disable(g.BLEND);
    // particles at half resolution
    this.to(this.fxb); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.enable(g.BLEND); if (this.dirty1 >= 0) { g.bindBuffer(g.ARRAY_BUFFER, this.pb); g.bufferSubData(g.ARRAY_BUFFER, 0, this.pd); this.dirty0 = 1e9; this.dirty1 = -1; }
    u = this.use('part'); g.uniform3f(u.cr, V[0], V[4], V[8]); g.uniform3f(u.cu, V[1], V[5], V[9]); g.bindVertexArray(this.pvao); g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, this.pn); g.disable(g.BLEND);
    // bloom: progressive downsample, then tent-filter back up
    let src = this.lit.c[0]; const B = this.bl; this.use('down'); B.forEach((b, i) => { this.to(b); const q = this.prog.down.u; this.bind('t', src); g.uniform3f(q.px, .5 / src.w * 1.5, .5 / src.h * 1.5, i ? 0 : mix(.9, .35, env.storm) / env.exp); this.full(); src = b.c[0]; });
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); u = this.use('up'); for (let i = B.length - 1; i > 0; i--) { this.to(B[i - 1]); this.bind('t', B[i].c[0]); g.uniform3f(u.px, 1 / B[i].w, 1 / B[i].h, .85); this.full(); } g.disable(g.BLEND);
    X.tC = this.lit.c[0]; X.tB = B[0].c[0]; X.tF = this.fxb.c[0]; this.to(this.ldr); u = this.use('final'); g.uniform4f(u.fx, env.exp, scene.blur, env.rain * scene.lens, this.safe > 1 ? 0 : mix(.05, .115, env.wet)); this.full();
    // smooth edges at render size first, then stretch to the canvas: doing both at once speckles low settings
    const up = this.W !== this.cv.width || this.H !== this.cv.height; this.to(up ? this.aa : null); u = this.use('fxaa'); this.bind('t', this.ldr.c[0]); g.uniform2f(u.px, 1 / this.W, 1 / this.H); this.full();
    if (up) { this.to(null); u = this.use('sharp'); this.bind('t', this.aa.c[0]); g.uniform4f(u.px, 1 / this.W, 1 / this.H, this.W, this.H); this.full(); }
    if (scene.focusCar && this.focusTarget()) this.focusCar(scene, VP); X.tC = this.tC;
  }
}

// Painted textures: livery, tyre lettering, boards, screens, leaves. All brands are invented.
function makeArt() {
  const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); f(x, w, h); return c; }, F = '"Montserrat", Arial, sans-serif', R = rng(99);
  const wall = cv(2048, 256, (x, w, h) => { x.clearRect(0, 0, w, h); x.textAlign = 'center'; x.textBaseline = 'middle'; const n = '#e8c21a'; x.fillStyle = n; x.fillRect(0, 150, w * .30, 12); x.fillRect(w * .5, 150, w * .30, 12); x.fillStyle = '#f2f2ee'; x.font = `800 104px ${F}`; for (const k of [.4, .9]) x.fillText('AVGEEK', w * k, 118, 380); x.font = `600 44px ${F}`; for (const k of [.15, .65]) x.fillText('305-720', w * k, 100); });
  const B = [['www.avgeek.com.tr', '#111', '#e8c21a'], ['VOLTRA', '#0a5a4a', '#fff'], ['LODOS AERO', '#f2f3f4', '#12306b'], ['ZİRVE YAKIT', '#c81414', '#fff'], ['KUZEY SİGORTA', '#12306b', '#fff'], ['MARMARA TV', '#fff', '#c81414'], ['YILDIRIM MOTOR', '#e85a0c', '#111'], ['AVGEEK F1', '#111', '#fff']];
  const atlas = cv(2048, 1024, (x, w, h) => { B.forEach(([s, a, b], i) => { x.fillStyle = a; x.fillRect(0, i * 128, w, 128); x.fillStyle = b; x.fillRect(0, i * 128 + 116, w, 5); x.font = `italic 800 112px ${F}`; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText(s, w * .25, i * 128 + 62, w * .46); x.fillText(s, w * .75, i * 128 + 62, w * .46); }); });
  const screen = cv(1024, 1024, (x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#c81414'); g.addColorStop(1, '#3a0808'); x.fillStyle = g; x.fillRect(0, 0, w, 128); x.fillStyle = '#102a66'; x.fillRect(0, 128, w, 128); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'center'; x.font = `italic 800 96px ${F}`; x.fillText('AVGEEK F1', w / 2, 68); x.fillText('START  ·  FINISH', w / 2, 196); x.fillStyle = '#12e070'; x.fillRect(120, 930, w - 240, 14); x.fillStyle = '#fff'; x.font = `800 70px ${F}`; x.fillText('8', w / 2, 985); });
  const leaf = cv(1024, 512, x => {
    for (let k = 0; k < 230; k++) { const a = R() * TAU, r = Math.sqrt(R()) * 205, X = 256 + Math.cos(a) * r, Y = 256 + Math.sin(a) * r, g = 60 + R() * 150 | 0; x.save(); x.translate(X, Y); x.rotate(R() * TAU); x.scale(1, .55); x.fillStyle = `rgb(0,${g},0)`; const s = 20 + R() * 17; x.beginPath(); x.moveTo(-s, 0); x.quadraticCurveTo(0, -s, s, 0); x.quadraticCurveTo(0, s, -s, 0); x.fill(); x.strokeStyle = `rgb(0,${g * .7 | 0},0)`; x.lineWidth = 2; x.beginPath(); x.moveTo(-s, 0); x.lineTo(s, 0); x.stroke(); x.restore(); }
    x.save(); x.beginPath(); x.rect(514, 0, 508, 512); x.clip(); x.lineCap = 'round'; const tw = (X, Y, a, L, d) => { x.strokeStyle = 'rgb(0,50,0)'; x.lineWidth = d ? 4 : 8; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + Math.cos(a) * L, Y + Math.sin(a) * L); x.stroke(); for (let q = 0; q < L; q += 3.2) for (const s of [1, -1]) { const g = 60 + R() * 130 | 0, l = 20 + R() * 12, b = a + s * (.75 + R() * .3); x.strokeStyle = `rgb(0,${g},0)`; x.lineWidth = 3.4; const e = X + Math.cos(a) * q, f = Y + Math.sin(a) * q; x.beginPath(); x.moveTo(e, f); x.lineTo(e + Math.cos(b) * l, f + Math.sin(b) * l); x.stroke(); } };
    tw(768, 4, Math.PI / 2, 480, 0); for (let i = 0; i < 12; i++) for (const s of [1, -1]) tw(768, 20 + i * 35, Math.PI / 2 - s * (.95 - i * .02), 215 - i * 11 - Math.max(0, 3 - i) * 36, 1); x.restore(); });
  { // bleed leaf colour under transparent texels so mips keep a clean edge
    const x = leaf.getContext('2d'), d = x.getImageData(0, 0, 1024, 512); for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 8) { d.data[i + 1] = 90; d.data[i + 3] = 2; } x.putImageData(d, 0, 0); }
  const web = cv(2048, 256, (x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 190px "Montserrat", Arial, sans-serif'; x.fillText('www.avgeek.com.tr', w / 2, h / 2 - 6, w * .9); });
  return { tWeb: web, tWall: wall, tAtlas: atlas, tScreen: screen, tLeaf: leaf };
}

// Ten original paint schemes. Each has a base colour, a second colour, an accent and its own pattern.
const TEAMS = [
  ['#d3121b', '#f3efe6', '#1a1a1d', 'slash'], ['#14264f', '#8fb7e8', '#f4f6f8', 'wave'], ['#0d5a3e', '#e9dfc4', '#c8743a', 'ribbon'], ['#f07a13', '#22252b', '#ffffff', 'shard'], ['#c9ced4', '#2b2f36', '#e23b2e', 'zebra'],
  ['#1f7fd6', '#ffffff', '#ffb21a', 'chevron'], ['#e85c9b', '#3a1238', '#ffe9f2', 'fade'], ['#f2f3f4', '#16181c', '#0a9c8c', 'check'], ['#17181b', '#d8ff2e', '#6d7178', 'bolt'], ['#5a2ca0', '#ff8a5c', '#f4eefc', 'topo'],
];
const lin = h => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.0));
function makeLiveries() {
  const make = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
  // z runs from the tail (0) to the nose (1), y from the floor (0) up (1)
  const pat = (x, w, h, [a, b, c, k], top) => {
    x.fillStyle = a; x.fillRect(0, 0, w, h); const X = z => z * w, Y = y => top ? y * h : (1 - y) * h, poly = (q, p) => { x.fillStyle = q; x.beginPath(); p.forEach(e => x.lineTo(X(e[0]), Y(e[1]))); x.fill(); }, line = (q, t, f, n = 60) => { x.strokeStyle = q; x.lineWidth = t * h; x.lineJoin = 'round'; x.beginPath(); for (let i = 0; i <= n; i++) x.lineTo(X(i / n), Y(f(i / n))); x.stroke(); };
    const lo = top ? 0 : 0, R = rng(k.length * 7 + a.charCodeAt(2));
    if (k === 'slash') { for (let i = 0; i < 9; i++) { const z = .02 + i * .062; poly(b, [[z, 0], [z + .012 + i * .003, 0], [z + .15 + i * .003, 1], [z + .138, 1]]); } poly(c, [[.86, 0], [1, 0], [1, 1], [.9, 1]]); poly(b, [[.845, 0], [.86, 0], [.9, 1], [.885, 1]]); }
    if (k === 'wave') { for (let j = 0; j < 5; j++) line(j === 2 ? c : b, .045 - j * .005, z => .16 + j * .10 + .11 * Math.sin(z * 9 + j * .55) * (1 - z * .5)); if (!top) poly(b, [[0, 0], [1, 0], [1, .12], [0, .12]]); }
    if (k === 'ribbon') { line(b, .20, z => .24 + .30 * Math.pow(1 - z, 2) + (top ? .1 : 0)); line(c, .035, z => .40 + .30 * Math.pow(1 - z, 2) + (top ? .1 : 0)); line(c, .02, z => .10 + .30 * Math.pow(1 - z, 2)); poly(b, [[.93, 0], [1, 0], [1, 1], [.93, 1]]); }
    if (k === 'shard') for (let i = 0; i < 26; i++) { const z = R() * .75, y = R(), s = .05 + R() * .11; poly(i % 5 ? b : c, [[z, y], [z + s, y + (R() - .5) * .35], [z + s * .4, y - .28 * R() - .08]]); }
    if (k === 'zebra') for (let i = 0; i < 30; i++) { const z = i / 30; x.strokeStyle = i % 10 === 7 ? c : b; x.lineWidth = w * (.007 + .006 * Math.sin(i)); x.beginPath(); for (let q = 0; q <= 12; q++) x.lineTo(X(z + .05 * Math.sin(q * .55 + i * .4) + q * .006), Y(q / 12)); x.stroke(); }
    if (k === 'chevron') { for (let i = 0; i < 7; i++) { const z = .05 + i * .085, m = top ? .5 : .42; x.strokeStyle = i === 3 ? c : b; x.lineWidth = w * .016; x.lineJoin = 'miter'; x.beginPath(); x.lineTo(X(z), Y(0)); x.lineTo(X(z + .11), Y(m)); x.lineTo(X(z), Y(1)); x.stroke(); } poly(b, [[.88, 0], [1, 0], [1, 1], [.88, 1]]); }
    if (k === 'fade') { const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, b); g.addColorStop(.62, a); g.addColorStop(1, c); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = c; for (let i = 0; i < 46; i++) for (let j = 0; j < 14; j++) { const s = Math.max(0, 1 - i / 34) * h * .024; x.beginPath(); x.arc((i + (j % 2) * .5) * w / 46, (j + .5) * h / 14, s, 0, TAU); x.fill(); } }
    if (k === 'check') { const n = 34, q = w / n; for (let i = 0; i < n * .5; i++) for (let j = 0; j * q < h; j++) if ((i + j) % 2 && R() > i / (n * .5)) { x.fillStyle = b; x.fillRect(i * q, j * q, q + 1, q + 1); } line(c, .05, z => .28 + .2 * (1 - z)); poly(c, [[.9, 0], [1, 0], [1, 1], [.94, 1]]); }
    if (k === 'bolt') { const L = [[0, .62], [.20, .42], [.17, .56], [.42, .30], [.39, .44], [.70, .22]]; for (const [d, q, t] of [[.10, c, .02], [0, b, .055], [-.14, b, .012]]) { x.strokeStyle = q; x.lineWidth = t * h; x.lineJoin = 'miter'; x.beginPath(); L.forEach(p => x.lineTo(X(p[0]), Y(p[1] + d))); x.stroke(); } poly(b, [[.95, 0], [1, 0], [1, 1], [.95, 1]]); }
    if (k === 'topo') { for (let j = 0; j < 13; j++) line(j % 4 ? b : c, j % 4 ? .010 : .018, z => j * .085 + .10 * Math.sin(z * 7 + j * .22) + .05 * Math.sin(z * 17 + j * .6), 120); poly(b, [[.91, 0], [1, 0], [1, 1], [.93, 1]]); }
  };
  return TEAMS.map((t, i) => {
    const num = (x, q, px, X, Y) => { x.font = `800 ${px}px "Montserrat", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = px * .22; x.strokeStyle = '#0b0b0c'; x.strokeText(q, X, Y); x.fillStyle = '#fff'; x.fillText(q, X, Y); };
    const side = make(1024, 512, (x, w, H) => { const h = H / 2, p = make(w, h, (y, a, b) => pat(y, a, b, t, 0)); x.drawImage(p, 0, 0); x.save(); x.translate(w, h); x.scale(-1, 1); x.drawImage(p, 0, 0); x.restore(); for (const m of [0, 1]) { const X = z => (m ? 1 - (z + 2.5) / 5.5 : (z + 2.5) / 5.5) * w, Y = y => (1 - y / 1.1) * h + m * h; num(x, i + 1, 30, X(-.25), Y(.475)); num(x, i + 1, 26, X(-1.02), Y(.64)); num(x, i + 1, 22, X(-2.16), Y(.72)); } });
    const top = make(1024, 256, (x, w, h) => { pat(x, w, h, t, 1); x.save(); x.translate((2.18 + 2.5) / 5.5 * w, h / 2); x.rotate(Math.PI / 2); num(x, i + 1, 30, 0, 0); x.restore(); });
    return [side, top];
  });
}
