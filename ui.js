// Garage, settings, HUD and touch controls. Loaded inside game.js's scope through makeUI(ctx).
'use strict';
const LEVELS = [['DÜŞÜK 1', 'En akıcı. Eski telefonlar için.'], ['DÜŞÜK 2', 'Akıcı, biraz daha net.'], ['ORTA 1', 'Dengeli, akıcılık önde.'], ['ORTA 2', 'Dengeli, netlik önde.'], ['YÜKSEK 1', 'Net görüntü, tüm efektler.'], ['YÜKSEK 2', 'En net. Güçlü bilgisayar ister.']];
const ACTIONS = { up: 'GAZ', dn: 'FREN', l: 'SOLA DÖN', r: 'SAĞA DÖN', boost: 'BOOST', drs: 'DRS', gu: 'VİTES YÜKSELT', gd: 'VİTES DÜŞÜR', cam: 'KAMERA', rain: 'YAĞMUR', reset: 'PİSTE DÖN', pause: 'DURAKLAT' };
const keyName = c => ({ ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'BOŞLUK', ShiftLeft: 'SOL SHIFT', ShiftRight: 'SAĞ SHIFT', ControlLeft: 'SOL CTRL', ControlRight: 'SAĞ CTRL', Escape: 'ESC', Enter: 'ENTER', Tab: 'TAB' })[c] || c.replace(/^(Key|Digit)/, '').toUpperCase();
// [option, label, hint, choices] or [option, label, hint, min, max, step, unit]
const PAGES = {
  race: ['YARIŞ', [['laps', 'YARIŞ UZUNLUĞU', 'Sınırsızda yarış sen bitirene kadar sürer.', [[3, '3 LAP'], [10, '10 LAP'], [20, '20 LAP'], [0, 'SINIRSIZ']]], ['rain', 'HAVA', '', [[0, 'GÜNEŞLİ'], [1, 'YAĞMUR']]], ['dusk', 'SAAT', '', [[0, 'GÜNDÜZ'], [1, 'GÜN BATIMI']]],
    ['tyre', 'LASTİK', 'Yağmurda Inter veya Wet tak. Otomatik, havaya göre seçer.', [[0, 'OTOMATİK'], [1, 'SOFT'], [2, 'MEDIUM'], [3, 'HARD'], [4, 'INTER'], [5, 'WET']]], ['lvl', 'RAKİPLER', '', [[0, 'KOLAY'], [1, 'ORTA'], [2, 'ZOR']]],
    ['steerA', 'DİREKSİYON YARDIMI', 'Aracı virajda yolda tutmaya yardım eder.', [[1, 'AÇIK'], [0, 'KAPALI']]], ['brakeA', 'FREN YARDIMI', 'Viraja hızlı girersen kendisi frenler.', [[1, 'AÇIK'], [0, 'KAPALI']]], ['tc', 'ÇEKİŞ KONTROLÜ', 'Kapalıyken arka lastikler patinaj yapabilir.', [[1, 'AÇIK'], [0, 'KAPALI']]], ['man', 'VİTES', '', [[0, 'OTOMATİK'], [1, 'MANUEL']]]]],
  keys: ['TUŞLAR', [['gasA', 'GAZ', 'Otomatikte araç kendisi gaz verir, sen yalnızca frenlersin.', [[0, 'MANUEL'], [1, 'OTOMATİK']]], ['steerT', 'DOKUNMATİK DİREKSİYON', '', [[0, 'KAYDIRMALI'], [1, 'İKİ TUŞ']]], ['sens', 'DİREKSİYON HASSASİYETİ', '', 50, 160, 5, '%'], ['size', 'DOKUNMATİK TUŞ BOYUTU', '', 70, 140, 5, '%']]],
  gfx: ['GRAFİK', [['blur', 'HAREKET BULANIKLIĞI', '', [[1, 'AÇIK'], [0, 'KAPALI']]], ['shake', 'KAMERA SARSINTISI', '', [[1, 'AÇIK'], [0, 'KAPALI']]], ['fov', 'GÖRÜŞ AÇISI', '', -20, 25, 5, ''], ['auto', 'AKICILIĞI KORU', 'Kare hızı düşerse çözünürlük kendiliğinden azalır.', [[1, 'AÇIK'], [0, 'KAPALI']]], ['tower', 'SIRALAMA TABLOSU', '', [[1, 'GÖSTER'], [0, 'GİZLE']]], ['map', 'PİST HARİTASI', '', [[1, 'GÖSTER'], [0, 'GİZLE']]], ['mph', 'HIZ BİRİMİ', '', [[0, 'KM/H'], [1, 'MPH']]]]],
  snd: ['SES', [['snd', 'SES', '', [[1, 'AÇIK'], [0, 'KAPALI']]], ['vol', 'ANA SES', '', 0, 100, 5, '%'], ['eng', 'MOTOR', '', 0, 150, 5, '%'], ['fx', 'RÜZGÂR, LASTİK VE YAĞMUR', '', 0, 150, 5, '%']]],
};
function makeUI(X) {
  const $ = id => document.getElementById(id), { opt, keep, DEF, input } = X, el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const n in a) n in e && n !== 'list' ? e[n] = a[n] : e.setAttribute(n, a[n]); e.append(...k); return e; };
  let page = 'garage', wait = null;
  const seg = (o, ch) => { const b = el('div', { className: 'seg', role: 'group' }); for (const [v, n] of ch) { const q = el('button', { textContent: n, onclick: () => { opt[o] = v; keep(); X.changed(o); [...b.children].forEach(z => z.setAttribute('aria-pressed', z === q)); } }); q.setAttribute('aria-pressed', opt[o] === v); b.append(q); } return b; };
  const row = (n, h, c) => el('div', { className: 'row' }, el('div', {}, el('b', { textContent: n }), h ? el('span', { textContent: h }) : ''), c);
  function draw() {
    const [title, rows] = PAGES[page]; $('ptitle').textContent = title; const B = $('rows'); B.textContent = '';
    if (page === 'gfx') { const L = el('div', { className: 'levels' }); LEVELS.forEach(([n, d], i) => { const q = el('button', { onclick: () => { if (i === X.level()) return; opt.q = i; keep(); X.reload(); } }, el('b', { textContent: n }), el('span', { textContent: d })); q.setAttribute('aria-pressed', i === X.level()); L.append(q); }); B.append(el('div', { className: 'row wide' }, el('div', {}, el('b', { textContent: 'ÇÖZÜNÜRLÜK VE KALİTE' }), el('span', { textContent: 'Oyun kasıyorsa düşük, akıcıysa yüksek seç. Seçince oyun yeniden yüklenir.' })), L)); }
    for (const r of rows) { if (Array.isArray(r[3])) B.append(row(r[1], r[2], seg(r[0], r[3]))); else { const [o, n, h, a, b, s, u] = r, out = el('output', { textContent: opt[o] + u }), i = el('input', { type: 'range', min: a, max: b, step: s, value: opt[o], oninput: () => { opt[o] = +i.value; out.textContent = opt[o] + u; keep(); X.changed(o); } }); i.setAttribute('aria-label', n); B.append(row(n, h, el('div', { className: 'rng' }, i, out))); } }
    if (page === 'keys') {
      const G = el('div', { className: 'keys' }); for (const k in ACTIONS) { const b = el('button', { onclick: () => { wait = k; draw(); } }, el('span', { textContent: ACTIONS[k] }), el('b', { textContent: wait === k ? 'TUŞA BAS' : keyName(opt.keys[k]) })); if (wait === k) b.className = 'wait'; G.append(b); }
      B.append(el('div', { className: 'row wide' }, el('div', {}, el('b', { textContent: 'KLAVYE' }), el('span', { textContent: 'Değiştirmek istediğin satıra dokun, sonra yeni tuşa bas.' })), G), row('EKRAN TUŞLARININ YERİ', 'Gaz, fren ve direksiyonu parmağınla istediğin yere sürükle.', el('div', { className: 'seg' }, el('button', { textContent: 'YERİNİ DÜZENLE', onclick: edit }))), row('VARSAYILAN TUŞLAR', '', el('div', { className: 'seg' }, el('button', { textContent: 'SIFIRLA', onclick: () => { opt.keys = { ...DEF.keys }; opt.pos = {}; opt.size = 100; opt.sens = 100; keep(); layout(); draw(); } }))));
    }
  }
  function go(p) { page = p; wait = null; document.body.dataset.p = p; for (const b of $('nav').children) b.toggleAttribute('aria-current', b.dataset.p === p); if (p !== 'garage') { draw(); $('page').scrollTop = 0; } X.size(); }
  const view = () => { const a = ((X.orb.a * 180 / Math.PI) % 360 + 360) % 360, h = X.orb.h; if (h > .62) return 'ÜSTTEN GÖRÜNÜM'; return ['ÖN GÖRÜNÜM', 'SOL ÖN GÖRÜNÜM', 'SOL GÖRÜNÜM', 'SOL ARKA GÖRÜNÜM', 'ARKA GÖRÜNÜM', 'SAĞ ARKA GÖRÜNÜM', 'SAĞ GÖRÜNÜM', 'SAĞ ÖN GÖRÜNÜM'][Math.round(a / 45) % 8]; };
  function pick(i) { const n = X.n; opt.team = (i + n) % n; keep(); X.paint(); $('cname').textContent = $('crumb').textContent = 'ARAÇ ' + (opt.team + 1); $('cnt').textContent = String(opt.team + 1).padStart(2, '0'); [...$('thumbs').children].forEach((b, k) => { b.setAttribute('aria-pressed', k === opt.team); if (k === opt.team) { const t = $('thumbs'); t.scrollLeft = b.offsetLeft - t.clientWidth / 2 + b.offsetWidth / 2; } }); }

  // ---- touch ----
  const T = { pad: 'pad', tL: 'l', tR: 'r', tGas: 'up', tBrk: 'dn', tBst: 'boost', tDrs: 'drs', tUp: 'gu', tDn: 'gd' }; let editing = false;
  function layout() { const s = opt.size / 100; for (const id in T) { const e = $(id), p = opt.pos[id] || [0, 0]; e.style.transform = `translate(${p[0] * innerWidth}px,${p[1] * innerHeight}px) scale(${s})`; } $('pad').hidden = !!opt.steerT; $('tL').hidden = $('tR').hidden = !opt.steerT; $('tGas').hidden = !!opt.gasA && !editing; $('tUp').hidden = $('tDn').hidden = !opt.man; $('tower').hidden = !opt.tower; $('map').hidden = !opt.map; $('unit').textContent = opt.mph ? 'MPH' : 'KM/H'; }
  function edit() { editing = true; document.body.classList.add('edit'); layout(); }
  $('edOk').onclick = () => { editing = false; document.body.classList.remove('edit'); layout(); }; $('edNo').onclick = () => { opt.pos = {}; keep(); layout(); };
  for (const id in T) {
    const e = $(id), k = T[id], kn = $('knob'); let pid = null, x0 = 0, y0 = 0, p0 = null;
    const mv = x => { const r = e.getBoundingClientRect(), w = r.width / 2 - 34, q = clamp((x - (r.left + r.width / 2)) / w, -1, 1); input.pad = -Math.sign(q) * Math.pow(Math.abs(q), 1.35); kn.style.transform = `translateX(${q * w / (opt.size / 100)}px)`; };
    e.addEventListener('pointerdown', q => { q.preventDefault(); pid = q.pointerId; try { e.setPointerCapture(pid); } catch {} if (editing) { x0 = q.clientX; y0 = q.clientY; p0 = opt.pos[id] || [0, 0]; return; } if (k === 'pad') mv(q.clientX); else if (X.tap[k]) X.tap[k](); else input[k] = 1; e.classList.add('dn'); });
    e.addEventListener('pointermove', q => { if (q.pointerId !== pid) return; if (editing) { opt.pos[id] = [p0[0] + (q.clientX - x0) / innerWidth, p0[1] + (q.clientY - y0) / innerHeight]; layout(); } else if (k === 'pad') mv(q.clientX); });
    const up = () => { if (pid === null) return; pid = null; e.classList.remove('dn'); if (editing) { keep(); return; } if (k === 'pad') { input.pad = null; kn.style.transform = ''; } else if (!X.tap[k]) input[k] = 0; }; for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(n, up);
  }
  // ---- keyboard ----
  const ALT = { KeyW: 'up', KeyS: 'dn', KeyA: 'l', KeyD: 'r', Space: 'dn', ShiftRight: 'boost', KeyP: 'pause' }, act = c => { for (const k in opt.keys) if (opt.keys[k] === c) return k; return ALT[c]; };
  addEventListener('keydown', e => {
    if (wait) { e.preventDefault(); const old = Object.keys(opt.keys).find(k => opt.keys[k] === e.code); if (old && old !== wait) opt.keys[old] = opt.keys[wait]; opt.keys[wait] = e.code; wait = null; keep(); draw(); return; }
    const k = act(e.code), s = X.state();
    if (s === 'garage') { if (page === 'garage' && !e.target.closest('input')) { if (e.code === 'ArrowLeft') pick(opt.team - 1); else if (e.code === 'ArrowRight') pick(opt.team + 1); else if (e.code === 'Escape') document.body.classList.remove('insp'), X.size(); } return; }
    if (s === 'pause' || s === 'result') { if (k === 'pause' && s === 'pause') X.resume(); return; } if (!k) return; e.preventDefault(); if (X.tap[k]) { if (!e.repeat) X.tap[k](); } else input[k] = 1;
  });
  addEventListener('keyup', e => { const k = act(e.code); if (k && !X.tap[k]) input[k] = 0; }); addEventListener('blur', () => { for (const k of ['l', 'r', 'up', 'dn', 'boost']) input[k] = 0; });
  // ---- garage ----
  for (const b of $('nav').children) b.onclick = () => go(b.dataset.p);
  $('prev').onclick = () => pick(opt.team - 1); $('next').onclick = () => pick(opt.team + 1); for (const b of document.querySelectorAll('[data-go]')) b.onclick = X.start;
  $('insp').onclick = () => { document.body.classList.add('insp'); X.size(); }; $('inspX').onclick = () => { document.body.classList.remove('insp'); X.size(); };
  $('full').onclick = () => { const d = document; (d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen ? d.documentElement.requestFullscreen() : Promise.reject()).catch(() => {}); };
  { const c = $('cv'); let q = null; c.addEventListener('pointerdown', e => { if (X.state() !== 'garage') return; q = [e.clientX, e.clientY, X.orb.ta, X.orb.th]; c.setPointerCapture(e.pointerId); }); c.addEventListener('pointermove', e => { if (!q) return; X.orb.ta = X.orb.a = q[2] - (e.clientX - q[0]) * .008; X.orb.th = X.orb.h = clamp(q[3] + (e.clientY - q[1]) * .006, .04, 1.35); X.orb.t = X.now(); }); for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => q = null); }
  $('resume').onclick = X.resume; $('retry').onclick = $('r2').onclick = X.start; $('exit').onclick = $('exit2').onclick = X.garage; $('bCam').onclick = () => X.tap.cam(); $('bRain').onclick = () => X.tap.rain(); $('bReset').onclick = () => X.tap.reset(); $('bPause').onclick = () => X.tap.pause();
  addEventListener('contextmenu', e => e.preventDefault()); addEventListener('resize', layout);
  return { go, pick, layout, thumbs(L) { L.forEach((c, i) => $('thumbs').append(el('button', { onclick: () => pick(i), 'aria-label': 'Araç ' + (i + 1) }, c, el('span', { textContent: 'ARAÇ ' + (i + 1) })))); $('tot').textContent = String(L.length).padStart(2, '0'); }, tick() { const v = view(); if ($('view').textContent !== v) $('view').textContent = v; }, sync() { $('bRain').setAttribute('aria-pressed', !!opt.rain); } };
}
