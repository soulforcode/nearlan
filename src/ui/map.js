// Dünya haritası sayfası. Resimler sunucuyu açandan gelir; gezinme, işaretler ve konum kartı burada çizilir.
import { t } from './i18n.js';
import { icon } from './icons.js';
import { planRoute, twin } from '../core/route.js';

const TILE = 512, SMALL = 0.3, MIN = 0.08, MAX = 9, EVERY = 4000, RETRY = 10000, KEEP = 160;
const ICONS = ['ev', 'kazma', 'kapi', 'bayrak', 'sandik', 'olum'];
const fresh = () => ({ data: null, tiles: new Map(), id: null, kok: null, no: null, imgs: new Map(), loading: 0, dim: 0, x: 0, z: 0, s: 1.5, placed: false, sel: null, mark: null, marking: false, spot: null, ghost: null, name: '', icon: 'ev', priv: false, cursor: null });
const st = { room: null, on: false, seq: 0, ...fresh() };

/** Panelden istenen kırmızı yerler: kalabalık noktalar [{ d, x, z, n }] ya da silinecek bölgeler [[d, x, z]]. */
const red = { hot: [], cut: [] };
export function createMap({ h, btn, act, say, nf, getV, render, goBack, mcLook, confirmRow, ask, confirmed, faces, morph }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let el = null, fly = 0, drag = null, frame = 0;

  // ---- veri ----
  /** Sayfa açıkken birkaç saniyede bir bakılır; kapanınca durur, sunucuya da soru gitmez. */
  async function poll(seq) {
    while (st.on && seq === st.seq) {
      await refresh();
      await new Promise((r) => setTimeout(r, EVERY));
    }
  }
  async function refresh() {
    const r = await window.nearlan.yap('haritaBak', { id: st.id, kok: st.kok, no: st.no });
    if (r.value && st.on) take(r.value);
  }
  function take(d) {
    st.data = d;
    const m = d.map;
    if (m) {
      if (m.id !== st.id || m.kok !== st.kok) { for (const i of st.imgs.values()) i.bmp?.close(); st.imgs.clear(); if (m.id !== st.id) Object.assign(st, { placed: st.target === true, sel: null, mark: null }); st.target = false; }
      if (m.tiles) { st.tiles = new Map(m.tiles.map(([dim, x, z, no]) => [`${dim}.${x}.${z}`, { dim, x, z, no }])); Object.assign(st, { id: m.id, kok: m.kok, no: m.no }); }
      if (!st.placed && (st.tiles.size || m.people.some((p) => p.pos))) place();
    }
    render();
  }
  const me = () => st.data?.map?.people.find((p) => p.u !== null && p.u === st.data.self) ?? null;
  /** İlk açılışta kişinin kendi yeri, yoksa arkadaşları, yoksa çizilmiş yerler görünür. */
  function place() {
    const mine = me()?.pos, any = mine ?? st.data.map.people.find((p) => p.pos && p.pos.d < 3)?.pos;
    if (any && any.d < 3) Object.assign(st, { dim: any.d, x: any.x, z: any.z }); else center();
    st.placed = true;
  }
  function center() {
    const l = [...st.tiles.values()].filter((q) => q.dim === st.dim).sort((a, b) => Math.hypot(a.x + 0.5, a.z + 0.5) - Math.hypot(b.x + 0.5, b.z + 0.5))[0];
    if (l) Object.assign(st, { x: (l.x + 0.5) * TILE, z: (l.z + 0.5) * TILE });
  }
  /** Görünen karolar yüklenir; uzaktan bakınca küçük resimleri yeter. */
  function want(w, H) {
    const small = st.s * devicePixelRatio < SMALL, d = st.dim, a = (v, half) => Math.floor((v - half / st.s) / TILE), b = (v, half) => Math.floor((v + half / st.s) / TILE), list = [];
    for (const [k, q] of st.tiles) if (q.dim === d && q.x >= a(st.x, w / 2) && q.x <= b(st.x, w / 2) && q.z >= a(st.z, H / 2) && q.z <= b(st.z, H / 2)) list.push([k, q]);
    const far = ([, q]) => Math.hypot((q.x + 0.5) * TILE - st.x, (q.z + 0.5) * TILE - st.z);
    list.sort((p, q) => far(p) - far(q));
    for (const [k, q] of list) load(k + (small ? 'k' : ''), q, small);
    return list;
  }
  async function load(key, q, small) {
    const old = st.imgs.get(key);
    if (old) { old.used = Date.now(); if (old.no === q.no || old.busy || (old.failed && Date.now() - old.failed < RETRY)) return; }
    if (st.loading >= 3) return;
    const e = old ?? { bmp: null, no: 0, used: Date.now() }, { kok } = st;
    e.busy = true;
    st.imgs.set(key, e);
    st.loading++;
    try {
      const r = await window.nearlan.yap('haritaKaro', { d: q.dim, x: q.x, z: q.z, k: small });
      if (!r.value) throw new Error(r.error);
      const bmp = await createImageBitmap(new Blob([r.value], { type: 'image/png' }));
      if (st.kok !== kok || st.imgs.get(key) !== e) bmp.close(); else { e.bmp?.close(); Object.assign(e, { bmp, no: q.no, failed: 0 }); }
    } catch { e.failed = Date.now(); }
    e.busy = false;
    st.loading--;
    // Uzun gezinmede bellek dolmasın: en eski bakılanlar bırakılır.
    if (st.imgs.size > KEEP * 2) for (const [k, i] of [...st.imgs].filter(([, i]) => !i.busy).sort((a, b) => a[1].used - b[1].used).slice(0, KEEP)) { i.bmp?.close(); st.imgs.delete(k); }
    paint();
  }

  // ---- çizim ----
  const W = () => el.box.clientWidth, H = () => el.box.clientHeight;
  const sx = (x) => (x - st.x) * st.s + W() / 2, sz = (z) => (z - st.z) * st.s + H() / 2;
  const dist = (a, b) => Math.round(Math.hypot(a.x - b.x, a.z - b.z));
  function paint() { if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); }
  function draw() {
    if (!el?.box.isConnected) return;
    const w = W(), hh = H(), d = devicePixelRatio, { cv, g } = el;
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(hh * d)) { cv.width = Math.round(w * d); cv.height = Math.round(hh * d); }
    g.setTransform(d, 0, 0, d, 0, 0);
    g.imageSmoothingEnabled = st.s < 1;
    g.clearRect(0, 0, w, hh);
    // Gezilmemiş yerlerde Minecraft'ın 16 blokluk ızgarası soluk noktalarla görünür.
    const step = 16 * st.s;
    g.fillStyle = mcLook() ? getComputedStyle(el.box).getPropertyValue('--koyu') : '#1b2224';
    if (step > 9) for (let X = ((sx(0) % step) + step) % step; X < w; X += step) for (let Z = ((sz(0) % step) + step) % step; Z < hh; Z += step) g.fillRect(X - 0.75, Z - 0.75, 1.5, 1.5);
    for (const [k, q] of want(w, hh)) {
      const big = st.imgs.get(k)?.bmp, small = st.imgs.get(`${k}k`)?.bmp, bmp = st.s * d < SMALL ? small ?? big : big ?? small;
      if (!bmp) continue;
      const x0 = Math.round(sx(q.x * TILE) * d) / d, z0 = Math.round(sz(q.z * TILE) * d) / d, x1 = Math.round(sx((q.x + 1) * TILE) * d) / d, z1 = Math.round(sz((q.z + 1) * TILE) * d) / d;
      g.drawImage(bmp, x0, z0, x1 - x0, z1 - z0);
    }
    g.fillStyle = '#ff4d4d59';
    g.strokeStyle = '#ff6b6b';
    g.lineWidth = 1.5;
    for (const [dd, x, z] of red.cut) if (dd === st.dim) { const a = sx(x * TILE), b = sz(z * TILE), n = TILE * st.s; if (a < w && b < hh && a + n > 0 && b + n > 0) { g.fillRect(a, b, n, n); g.strokeRect(a + 0.75, b + 0.75, n - 1.5, n - 1.5); } }
    for (const k of red.hot) if (k.d === st.dim) { g.beginPath(); g.arc(sx(k.x), sz(k.z), Math.max(14, 24 * st.s), 0, 2 * Math.PI); g.fill(); g.stroke(); }
    const p = picked(), to = p && shown(p), mine = to && !p.me && (st.ghost ? here(me()?.pos) : me()?.pos?.d === st.dim && me().pos);
    if (mine) {
      g.lineCap = 'round';
      g.setLineDash([1, 9]);
      for (const [c, l] of [['#0b0e0fcc', 6], ['#ffffff', 2.5]]) { g.strokeStyle = c; g.lineWidth = l; g.beginPath(); g.moveTo(sx(mine.x), sz(mine.z)); g.lineTo(sx(to.x), sz(to.z)); g.stroke(); }
      g.setLineDash([]);
    }
    el.layer.classList.toggle('uzakta', st.s < 0.4); // uzaktan bakınca yazılar üst üste binmesin
    for (const n of el.layer.children) {
      if (n.dataset.x === undefined) continue;
      n.style.transform = `translate(${sx(Number(n.dataset.x) + 0.5).toFixed(1)}px, ${sz(Number(n.dataset.z) + 0.5).toFixed(1)}px)`;
    }
    const card = el.layer.querySelector('.dhkart'), at = st.mark ?? to;
    if (card && at) {
      const cw = card.offsetWidth, ch = card.offsetHeight, X = sx(at.x), Z = sz(at.z), side = X + 34 + cw < w - 70 ? X + 34 : X - 34 - cw;
      card.style.transform = `translate(${Math.round(Math.max(16, Math.min(w - cw - 16, side)))}px, ${Math.round(Math.max(16, Math.min(hh - ch - 16, Z - 40)))}px)`;
    }
    const nice = [5, 10, 20, 50, 100, 200, 500, 1000, 2000].find((n) => n * st.s >= 60) ?? 2000, scale = document.getElementById('olcek');
    if (scale) { scale.firstChild.style.width = `${nice * st.s}px`; scale.lastChild.textContent = t`${nf(nice)} blok`; }
  }
  function go(x, z, s = st.s) {
    cancelAnimationFrame(fly);
    const a = { x: st.x, z: st.z, s: st.s }, t0 = performance.now(), ms = calm.matches ? 0 : 420;
    const f = (now) => {
      const k = ms ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1, e = 1 - (1 - k) ** 3;
      Object.assign(st, { x: a.x + (x - a.x) * e, z: a.z + (z - a.z) * e, s: a.s * (s / a.s) ** e });
      draw();
      if (k < 1) fly = requestAnimationFrame(f);
    };
    f(t0);
  }
  function zoom(k, X = W() / 2, Z = H() / 2) {
    cancelAnimationFrame(fly);
    const s = Math.max(MIN, Math.min(MAX, st.s * k)), x = (X - W() / 2) / st.s + st.x, z = (Z - H() / 2) / st.s + st.z;
    Object.assign(st, { x: x - (X - W() / 2) / s, z: z - (Z - H() / 2) / s, s });
    paint();
  }
  /** Tuval ve üstündekiler bir kez kurulur; sayfanın geri kalanı yenilenirken yerinde kalır. */
  function mount(box) {
    const cv = document.createElement('canvas'), layer = document.createElement('div');
    layer.className = 'dhust';
    cv.tabIndex = 0;
    cv.setAttribute('role', 'application');
    cv.setAttribute('aria-label', t`Dünya haritası`);
    box.replaceChildren(cv, layer);
    el = { box, cv, layer, g: cv.getContext('2d') };
    const at = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, world = ([X, Z]) => [Math.floor((X - W() / 2) / st.s + st.x), Math.floor((Z - H() / 2) / st.s + st.z)];
    cv.addEventListener('pointerdown', (e) => { if (e.button > 1) return; drag = { x: e.clientX, y: e.clientY, vx: st.x, vz: st.z, moved: false }; cv.setPointerCapture(e.pointerId); cancelAnimationFrame(fly); });
    cv.addEventListener('pointermove', (e) => {
      const [x, z] = world(at(e)), c = document.getElementById('imlec');
      if (c) c.textContent = `X ${x}   Z ${z}`;
      if (!drag) return;
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true;
      if (drag.moved) { st.x = drag.vx - (e.clientX - drag.x) / st.s; st.z = drag.vz - (e.clientY - drag.y) / st.s; paint(); }
    });
    cv.addEventListener('pointerup', (e) => { if (drag && !drag.moved) { if (st.marking) form(...world(at(e))); else if (st.sel || st.mark) { Object.assign(st, { sel: null, mark: null, spot: null, ghost: null }); render(); } else { const [x, z] = world(at(e)); Object.assign(st, { spot: { d: st.dim, x, z }, sel: 'x:' }); render(); } } drag = null; });
    cv.addEventListener('pointercancel', () => { drag = null; });
    box.addEventListener('wheel', (e) => { if (e.target.closest('.dhkart')) return; e.preventDefault(); zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) / 600 * (e.ctrlKey ? 4 : 1)), ...at(e)); }, { passive: false });
    cv.addEventListener('keydown', (e) => {
      const n = 80 / st.s, move = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[e.key];
      if (move) { st.x += move[0]; st.z += move[1]; paint(); } else if (e.key === '+' || e.key === '=') zoom(1.3); else if (e.key === '-') zoom(1 / 1.3); else if (e.key === 'Enter' && st.marking) form(Math.floor(st.x), Math.floor(st.z)); else if (e.key === 'Escape') { Object.assign(st, { marking: false, mark: null, sel: null, spot: null, ghost: null }); render(); } else return;
      e.preventDefault();
    });
    new ResizeObserver(paint).observe(box);
  }

  // ---- kişiler ve yerler ----
  const dimName = (d) => [t`Dünya`, 'Nether', 'End'][d] ?? t`Başka bir boyut`;
  const WAYS = [(n) => t`${n} blok doğuda`, (n) => t`${n} blok güneydoğuda`, (n) => t`${n} blok güneyde`, (n) => t`${n} blok güneybatıda`, (n) => t`${n} blok batıda`, (n) => t`${n} blok kuzeybatıda`, (n) => t`${n} blok kuzeyde`, (n) => t`${n} blok kuzeydoğuda`];
  const way = (p, from) => WAYS[(Math.round(Math.atan2(p.z - from.z, p.x - from.x) / (Math.PI / 4)) + 8) % 8](nf(dist(p, from)));
  const since = (ms) => { const m = Math.round(ms / 60000); return m < 1 ? t`az önce` : m < 60 ? t`${m} dakika önce` : m < 1440 ? t`${Math.round(m / 60)} saat önce` : t`${Math.round(m / 1440)} gün önce`; };
  function people() {
    const S = getV().session, m = st.data?.map;
    return (m?.people ?? []).map((p) => { const x = S.room.members.find((k) => k.id === p.u), mine = p.u !== null && p.u === st.data.self; return { key: `p:${p.n}`, name: x?.name ?? p.n, head: { name: x?.name ?? p.n, face: x?.face, photo: x?.photo, round: x?.round }, me: mine, pos: p.pos, hidden: p.hidden, person: true, death: p.death }; })
      .sort((a, b) => b.me - a.me || a.name.localeCompare(b.name));
  }
  function places() {
    const m = st.data?.map;
    if (!m) return [];
    return [...m.marks.map((k) => ({ key: `m:${k.id}`, id: k.id, name: k.name, icon: k.icon, pos: k, by: k.by, priv: k.ozel === true })),
      ...people().filter((p) => p.death).map((p) => ({ key: `o:${p.key}`, name: p.me ? t`Burada öldün` : t`${p.name} burada öldü`, icon: 'olum', dead: true, pos: p.death, age: p.death.age }))];
  }
  const spotted = () => (st.spot ? [{ key: 'x:', name: t`Seçtiğin yer`, icon: 'hedef', spot: true, pos: { ...st.spot, y: null } }] : []);
  /** Seçilen yer bu boyutta nerede duruyor? ghost: Dünya'daki yerin Nether'daki kapısı gösteriliyor. */
  const shown = (p) => (p.pos.d === st.dim ? p.pos : st.ghost === p.key && twin(p.pos)?.d === st.dim ? twin(p.pos) : null);
  const here = (p) => (p?.d === st.dim ? p : p && twin(p)?.d === st.dim ? twin(p) : null);
  function picked() { return st.sel ? [...people(), ...places(), ...spotted()].find((p) => p.key === st.sel && p.pos) ?? null : null; }
  function where(p) {
    if (p.hidden && !p.me) return t`Konumunu gizliyor`;
    if (!p.pos) return t`Yeri bekleniyor`;
    if (p.pos.d === 3) return dimName(3);
    const near = st.data.map.marks.filter((k) => k.d === p.pos.d).map((k) => ({ k, n: dist(k, p.pos) })).filter((x) => x.n <= 80).sort((a, b) => a.n - b.n)[0], xz = `${p.pos.x}, ${p.pos.z}`;
    return near ? t`${near.k.name} yakınında` : p.pos.d ? `${dimName(p.pos.d)} · ${xz}` : xz;
  }
  function pick(p) {
    Object.assign(st, { mark: null, marking: false, spot: null, ghost: null, sel: st.sel === p.key ? null : p.key });
    if (st.sel && p.pos && p.pos.d < 3) {
      st.dim = p.pos.d;
      const mine = me()?.pos;
      if (p.me || mine?.d !== p.pos.d || dist(p.pos, mine) > 1500) go(p.pos.x, p.pos.z, Math.max(st.s, 1.5)); else go((p.pos.x + mine.x) / 2, (p.pos.z + mine.z) / 2, Math.max(0.3, Math.min(2.4, 330 / Math.max(60, dist(p.pos, mine)))));
    }
    render();
  }
  function form(x, z) { Object.assign(st, { sel: null, spot: null, ghost: null, marking: false, mark: { d: st.dim, x, z }, name: '', icon: 'ev' }); render(); document.querySelector('[data-k=dhad]')?.focus(); }
  async function save() {
    const name = st.name.trim(), m = st.mark;
    if (!m) return;
    if (!name) { say(t`Önce bir ad yaz.`); document.querySelector('[data-k=dhad]')?.focus(); return; }
    const r = await act('haritaIsaret', { is: 'ekle', name, icon: st.icon, ozel: st.priv, ...m });
    if (r) { st.mark = null; take(r); }
  }
  // ---- yol tarifi ----
  const xz = (p) => `${p.x}, ${p.z}`;
  async function lead(p) {
    const r = await act('haritaYol', p ? { is: 'goster', name: p.name, ...p.pos } : { is: 'dur' }, 'haritaYol');
    if (!r) return;
    take(r);
    if (p) say(r.xaero ? t`Ekranının altında yön ve uzaklık yazıyor. Sohbete Xaero haritan için bir işaret de geldi.` : t`Oyunda, ekranının altında yön ve uzaklık yazıyor.`);
  }
  /** Kapının Nether'da kurulacağı yeri gösterir. */
  function gate(p, b) { st.ghost = p.key; st.dim = 1; go(b.x, b.z, Math.max(st.s, 1.5)); render(); }
  function route(p, mine) {
    const r = p.me ? null : planRoute(mine, p.pos), b = r?.b;
    if (!r || r.kind === 'yuru') return !mine && p.spot && twin(p.pos) && h('p.soluk', {}, p.pos.d ? t`Dünya'daki karşılığı: ${xz(twin(p.pos))}` : t`Nether'daki karşılığı: ${xz(twin(p.pos))}`);
    const show = b && st.dim !== 1 && btn([icon('kapi', 16), t`Portalın yerini göster`], () => gate(p, b), { cls: 'yazi', 'data-k': 'dhkapi' });
    if (r.kind === 'gir') return h('div.dhyol', { 'data-k': 'dhyol' }, h('b', {}, t`Nether'da: ${nf(r.through)} blok`), h('p', {}, t`Olduğun yerdeki portaldan geç, sonra ${xz(p.pos)} noktasına yürü.`));
    return h('div.dhyol', { 'data-k': 'dhyol' }, h('b', {}, r.kind === 'nether' ? t`Nether'dan: ${nf(r.through)} blok` : t`Kalan yol: ${nf(r.through)} blok`),
      h('ol', {}, r.kind === 'nether' && h('li', {}, t`Yakınındaki portaldan Nether'a geç.`), h('li', {}, t`Nether'da ${xz(b)} noktasına git.`), h('li', {}, t`Orada portal kur; buraya çıkarsın.`)),
      h('p.kucuk.soluk', {}, t`Yakında başka portal varsa ona çıkabilirsin.`), show);
  }
  /** Bu yere şu an oyunda yol gösteriliyor mu? */
  const led = (p) => { const to = st.data?.map?.yol?.to; return Boolean(to && to.d === p.pos.d && to.x === p.pos.x && to.z === p.pos.z); };
  function card() {
    if (st.mark) {
      return h('div.dhkart', { 'data-k': 'dhform' }, h('h3', {}, t`Yer işaretle`),
        h('label.alan', {}, h('span', {}, t`Adı`), h('input', { type: 'text', maxLength: 32, value: st.name, autocomplete: 'off', 'data-k': 'dhad', oninput: (e) => { st.name = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) save(); else if (e.key === 'Escape') { st.mark = null; render(); } } })),
        h('div.turler', { role: 'group', 'aria-label': t`Simge` }, ICONS.map((k) => h('button', { type: 'button', 'aria-pressed': String(k === st.icon), 'aria-label': { ev: t`Ev`, kazma: t`Maden`, kapi: t`Kapı`, bayrak: t`Bayrak`, sandik: t`Sandık`, olum: t`Tehlike` }[k], 'data-k': `dhs-${k}`, onclick: () => { st.icon = k; render(); } }, icon(k)))),
        h('div.dhkim', { role: 'group', 'aria-label': t`Kim görsün?` }, [[false, t`Herkes görsün`], [true, t`Sadece ben göreyim`]].map(([v, x]) => btn(x, () => { st.priv = v; render(); }, { cls: st.priv === v ? 'secili' : '', 'aria-pressed': st.priv === v, 'data-k': `dhkim-${v ? 'ben' : 'herkes'}` }))),
        h('p.soluk', {}, `X ${st.mark.x}, Z ${st.mark.z}`, !st.priv && [' · ', t`Kişi başı en çok 10 işaret`]),
        h('div.dugmeler', {}, btn(t`Kaydet`, save, { cls: 'ana', busy: 'haritaIsaret', 'data-k': 'dhkaydet' }), btn(t`Vazgeç`, () => { st.mark = null; render(); }, { cls: 'yazi', 'data-k': 'dhvazgec' })));
    }
    const p = picked();
    if (!p || !shown(p)) return null;
    const S = getV().session, { x, y, z } = p.pos, xyz = y === null ? `X ${x}, Z ${z}` : `${x} ${y} ${z}`, mine = me()?.pos, canLead = st.data.state === 'canli' && st.data.map.yol && mine && !p.me && p.pos.d < 3 && (mine.d === p.pos.d || mine.d + p.pos.d === 1), own = p.id && (p.priv || p.by === S.room.members.find((m) => m.id === S.self)?.name || S.owner || S.isHost);
    return h('div.dhkart', { 'data-k': `dhkart-${p.key}` },
      h('header', {}, p.person ? faces.head(p.head) : h('i', { 'data-olum': p.dead }, icon(p.icon)), h('div', {}, h('h3', {}, p.name), h('p.soluk', {}, p.spot ? dimName(p.pos.d) : p.person ? where(p) : p.dead ? (p.age === null ? t`Son öldüğü yer` : since(p.age)) : p.priv ? t`Sadece sen görüyorsun` : t`${p.by} işaretledi`))),
      h('dl', {}, h('div', {}, h('dt', {}, t`Konum`), h('dd', {}, xyz)), !p.me && mine?.d === p.pos.d && h('div', {}, h('dt', {}, t`Sana uzaklığı`), h('dd', {}, way(p.pos, mine)))),
      route(p, mine), canLead && p.priv && !getV().session.isHost && h('p.kucuk.soluk', {}, t`Oyunda gösterirsen bu yer sunucuyu açanın bilgisayarına da gider.`),
      confirmed(p.key) ? confirmRow(p.priv ? t`Bu yer haritandan silinsin mi?` : t`Bu yer herkesin haritasından silinsin mi?`, async () => { const r = await act('haritaIsaret', { is: 'sil', no: p.id, ozel: p.priv }); if (r) { st.sel = null; take(r); } })
        : h('div.dugmeler', {}, canLead && (led(p) ? btn(t`Yolu gösterme`, () => lead(null), { busy: 'haritaYol', 'data-k': 'dhyolb' }) : btn([icon('hedef', 16), t`Oyunda göster`], () => lead(p), { cls: 'ana', busy: 'haritaYol', 'data-k': 'dhyolg' })), p.spot && st.data.state === 'canli' && btn(t`Burayı işaretle`, () => { st.dim = p.pos.d; form(p.pos.x, p.pos.z); }, { 'data-k': 'dhburasi' }), btn([icon('kopya', 16), t`Konumu kopyala`], () => { window.nearlan.yap('kopyala', y === null ? `${x} ~ ${z}` : xyz); say(t`Konum kopyalandı.`); }, { cls: p.spot || canLead ? 'yazi' : '', 'data-k': 'dhkopya' }),
          !p.spot && btn(t`Sohbete gönder`, async () => { if (await act('sohbet', `${p.name}: ${xyz}${p.pos.d ? ` (${dimName(p.pos.d)})` : ''}`)) say(t`Sohbete gönderildi.`); }, { cls: 'yazi', busy: 'sohbet', 'data-k': 'dhsohbet' }), own && btn(t`Sil`, () => ask(p.key), { cls: 'yazi', 'data-k': 'dhsil' })));
  }
  function overlay() {
    const next = el.layer.cloneNode(false), in_ = (p) => p.pos && p.pos.d === st.dim, c = card(), sel = picked(), at = sel && (sel.spot || st.ghost) && shown(sel);
    const pin = (p) => h(p.person ? 'button.oyuncu' : 'button.yerimi', { type: 'button', class: st.sel === p.key ? 'secili' : '', 'data-ben': p.me, 'data-ozel': p.priv, 'data-olum': p.dead, 'data-x': p.pos.x, 'data-z': p.pos.z, 'data-k': `dhp-${p.key}`, onclick: () => pick(p) }, p.person ? faces.head(p.head) : h('i', {}, icon(p.icon, 16)), h('span', {}, p.me ? t`${p.name} (sen)` : p.name));
    next.append(...places().filter(in_).map(pin), ...people().filter(in_).map(pin));
    if (at) next.append(h('div.taslakpin', { 'data-x': at.x, 'data-z': at.z, 'data-k': 'dhspot' }, icon(at === sel.pos ? 'hedef' : 'kapi', 16)));
    if (st.mark?.d === st.dim) next.append(h('div.taslakpin', { 'data-x': st.mark.x, 'data-z': st.mark.z, 'data-k': 'dhtaslak' }, icon(st.icon, 16)));
    if (c) next.append(c);
    morph(el.layer, next);
  }

  // ---- sayfa ----
  function row(p) {
    const mine = me()?.pos;
    return h('li', { 'data-k': `dhl-${p.key}` }, h('button', { type: 'button', class: st.sel === p.key ? 'secili' : '', disabled: !p.pos || p.pos.d === 3, onclick: () => pick(p) }, p.person ? faces.head(p.head) : h('i', { 'data-olum': p.dead }, icon(p.icon)),
      h('span.ad', { title: p.name }, p.me ? t`${p.name} (sen)` : p.name), h('span.nerede', {}, p.person ? where(p) : `${p.pos.d ? `${dimName(p.pos.d)} · ` : ''}${p.dead && p.age !== null ? since(p.age) : `${p.pos.x}, ${p.pos.z}`}`),
      !p.me && p.pos && mine?.d === p.pos.d && h('span.uzak', {}, t`${nf(dist(p.pos, mine))} blok`)));
  }
  function status(d) {
    const m = d.map, why = { eski: t`Sunucuyu açan kişinin Nearlan sürümü eski. Haritanın görünmesi için güncellemesi gerekiyor.`, ulasilamadi: t`Sunucuyu açan kişiye ulaşılamadı, yeniden deneniyor.` }[d.why];
    if (d.state === 'son') return h('div.uyari', { role: 'status' }, h('p.kucuk', {}, why ?? t`Sunucu kapalı.`, ' ', m.at ? t`Bu, haritanın son hâli (${since(Date.now() - m.at)}).` : t`Bu, haritanın son hâli.`));
    if (m?.busy) return h('div.bolumcuk', { role: 'status' }, h('p.kucuk.soluk', {}, t`Harita çiziliyor… ${m.busy.done}/${m.busy.total}`), h('progress', { max: m.busy.total, value: m.busy.done }));
    if (d.state === 'canli' && !m.live) return h('p.kucuk.soluk.icerlek', {}, t`Dünya oyunun içinden açıldı; oyuncuların yeri yalnızca sunucuyu Nearlan açtığında görünür.`);
    if (m?.blind) return h('p.kucuk.soluk.icerlek', {}, t`Bu Minecraft sürümü oyuncuların yerini vermiyor.`);
    return null;
  }
  const leading = (d) => d.state === 'canli' && d.map.yol?.to && h('div.dhyolda', { role: 'status', 'data-k': 'dhyolda' }, h('span.doldur', {}, t`Yol gösteriliyor: ${d.map.yol.to.name}`), btn(t`Bırak`, () => lead(null), { cls: 'yazi kucuk', busy: 'haritaYol', 'data-k': 'dhyolbirak' }));
  function side(d) {
    const m = d.map, all = people(), P = places(), hide = d.me.gizli, unknown = m.people.filter((p) => p.u === null), mc = mcLook();
    if (mc && !st.list && !(d.state === 'canli' && !me() && unknown.length)) { const x = [status(d), leading(d)].filter(Boolean); return x.length > 0 && h('div.dhnot', { 'data-k': 'dhnot' }, x); }
    return h('aside.dhsol', { 'data-k': 'dhsol' }, h('div.dhbas', {}, h('h2', {}, m.name), h('p.soluk', {}, [m.mc && `Minecraft ${m.mc}`, m.day && t`${nf(m.day)}. gün`].filter(Boolean).join(' · '))), status(d),
      leading(d),
      d.state === 'canli' && m.live && h('section', {}, h('h3', {}, t`Oyundakiler`), all.length ? h('ul.dhliste', {}, all.map(row)) : h('p.kucuk.soluk.icerlek', {}, t`Şu an oyunda kimse yok.`),
        !me() && unknown.length > 0 && h('label.alan.icerlek', { 'data-k': 'dhkim' }, h('span', {}, t`Oyunda hangisi sensin?`), h('select', { 'data-k': 'dhkims', onchange: async (e) => { if (e.target.value && await act('haritaAyar', { ad: e.target.value })) refresh(); } }, [['', t`Seç`], ...unknown.map((p) => [p.n, p.n])].map(([v, x]) => h('option', { value: v }, x))))),
      h('section', {}, h('h3', {}, t`İşaretli yerler`), P.length ? h('ul.dhliste', {}, P.map(row)) : h('p.kucuk.soluk.icerlek', {}, t`Henüz işaretli yer yok. “Yer işaretle” ile evini ya da madenini ekle; kimin göreceğini sen seçersin.`)),
      h('label.kutu', {}, h('input', { type: 'checkbox', checked: !hide, 'data-k': 'dhgoster', onchange: async (e) => { const v = !e.target.checked; if (await act('haritaAyar', { gizli: v })) { st.data.me.gizli = v; refresh(); } } }), h('span', {}, t`Yerimi odadakilere göster`, h('br'), h('span.kucuk.soluk', {}, hide ? t`Yerini ve öldüğün yeri yalnızca sen görürsün.` : t`Kapatırsan yerini ve öldüğün yeri yalnızca sen görürsün.`))));
  }
  function empty(d) {
    const none = d && d.state !== 'bekle';
    return h('div.dhbos', {}, h('h2', {}, none ? t`Henüz harita yok` : t`Harita getiriliyor…`), none ? h('p.soluk', {}, d.why === 'eski' ? t`Sunucuyu açan kişinin Nearlan sürümü eski. Haritanın görünmesi için güncellemesi gerekiyor.` : d.why === 'ulasilamadi' ? t`Sunucuyu açan kişiye ulaşılamadı, yeniden deneniyor.` : t`Sunucu açılınca dünyanın haritası burada çizilir. Kimsenin mod kurması gerekmez.`) : h('progress', { class: 'belirsiz' }));
  }
  /** Sayfanın üst çubuğu app.js'ten gelir. */
  function screen(top, chat) {
    const d = st.data, m = d?.map, canMark = d?.state === 'canli';
    if (!m) return [top, h('div.dhsayfa.bos', { 'data-k': 'dhs0' }, empty(d))];
    const mine = me()?.pos, drawn = [...st.tiles.values()].some((q) => q.dim === st.dim), dim = (k) => btn(dimName(k), () => { if (k === st.dim) return; const from = st.dim; Object.assign(st, { dim: k, sel: null, mark: null, spot: null, ghost: null }); if (mine?.d === k) Object.assign(st, { x: mine.x, z: mine.z }); else if (k === 2 || from === 2) { st.x = st.z = 0; if (!st.tiles.has(`${k}.0.0`)) center(); } else { const f = k === 1 ? 1 / 8 : 8; st.x *= f; st.z *= f; } render(); }, { cls: st.dim === k ? 'secili' : '', 'aria-pressed': st.dim === k, 'data-k': `dhd-${k}` });
    return [top, h('div.dhsayfa', { class: chat ? 'sohbetli' : '', 'data-k': 'dhs1' }, side(d),
      h('div.dhalan', { class: st.marking ? 'isaretle' : '' }, h('div.dh', { 'data-sabit': '', 'data-k': 'dh' }),
        !drawn && !m.busy && h('p.dhyok', {}, t`Burası henüz gezilmemiş.`),
        (red.cut.length > 0 || red.hot.length > 0) && h('div.dhkirmizi', { role: 'status' }, h('span', {}, red.cut.length ? t`Kırmızı yerler silinecek; gidilince yeniden oluşur.` : t`Kırmızı yerler en kalabalık olanlar.`), btn(t`Kapat`, () => { red.cut = red.hot = []; render(); }, { cls: 'yazi kucuk', 'data-k': 'dhkirmizik' })),
        h('div.dhustte', { role: 'group', 'aria-label': t`Boyut` }, dim(0), dim(1), dim(2), mcLook() && btn([icon('liste'), t`Liste`], () => { st.list = !st.list; render(); }, { cls: st.list ? 'secili dhac' : 'dhac', 'aria-pressed': Boolean(st.list), 'data-k': 'dhliste' })),
        canMark && h('div.dhisaret', {}, st.marking && h('span', { role: 'status' }, t`Haritada bir yere tıkla`), btn(st.marking ? t`Vazgeç` : t`Yer işaretle`, () => { Object.assign(st, { marking: !st.marking, sel: null, mark: null, spot: null, ghost: null }); render(); }, { cls: st.marking ? '' : 'ana', 'data-k': 'dhisaretle' })),
        h('div.dhalt', {}, h('span', { id: 'olcek', 'data-sabit': '', 'data-k': 'olcek' }, h('i'), h('span')), h('span', { id: 'imlec', 'data-sabit': '', 'data-k': 'imlec' }), canMark && m.at && h('span', {}, t`${since(Date.now() - m.at)} güncellendi`)),
        h('div.dhyakin', {}, mine && mine.d < 3 && btn(icon('hedef'), () => { st.dim = mine.d; go(mine.x, mine.z, Math.max(st.s, 2)); render(); }, { title: t`Beni göster`, 'aria-label': t`Beni göster`, 'data-k': 'dhben' }), btn(icon('arti'), () => zoom(1.5), { title: t`Yakınlaştır`, 'aria-label': t`Yakınlaştır`, 'data-k': 'dhyakin' }), btn(icon('eksi'), () => zoom(1 / 1.5), { title: t`Uzaklaştır`, 'aria-label': t`Uzaklaştır`, 'data-k': 'dhuzak' }))), chat)];
  }
  /** Ekran çizildikten sonra: tuval yerine konur, üstündekiler yenilenir. */
  function after() {
    const box = document.querySelector('[data-k=dh]');
    if (!box) return;
    if (!box.firstChild) mount(box);
    overlay();
    draw();
  }
  function open() {
    const { code } = getV().session;
    if (st.room !== code) { for (const i of st.imgs.values()) i.bmp?.close(); Object.assign(st, fresh(), { room: code }); }
    st.on = true;
    poll(++st.seq);
  }
  /** Haritada kırmızıyla gösterilecekler; bütün bölgeler görünecek kadar uzaklaşılır. */
  function mark(what, list) {
    red.hot = []; red.cut = [];
    red[what] = list;
    const l = list.map((k) => (what === 'cut' ? { d: k[0], x: (k[1] + 0.5) * TILE, z: (k[2] + 0.5) * TILE } : k)), dim = l[0].d, own = l.filter((k) => k.d === dim), a = Math.min(...own.map((k) => k.x)), b = Math.max(...own.map((k) => k.x)), c = Math.min(...own.map((k) => k.z)), e = Math.max(...own.map((k) => k.z));
    show(dim, (a + b) / 2, (c + e) / 2);
    if (what === 'cut') st.s = Math.max(MIN, Math.min(1, 700 / (Math.max(b - a, e - c) + 2 * TILE)));
  }
  function close() { st.on = false; Object.assign(st, { marking: false, mark: null }); }
  /** Sunucu Paneli'nden bir yere bakmak için. */
  function show(dim, x, z) { cancelAnimationFrame(fly); Object.assign(st, { room: getV().session.code, dim, x, z, s: 3, placed: true, sel: null, mark: null, target: true }); }
  const button = (onclick, on) => btn([icon('harita'), t`Harita`], onclick, { cls: on ? 'yazi simdi' : 'yazi', 'aria-pressed': on, 'data-k': 'harita' });
  const back = () => btn(t`← Oda`, goBack, { cls: 'yazi', 'data-k': 'geri' });
  return { screen, after, open, close, show, mark, button, back, get on() { return st.on; } };
}
