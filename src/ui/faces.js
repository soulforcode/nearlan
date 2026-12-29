// Adın yanındaki resim ve onu seçme penceresi: kişinin fotoğrafı ya da Minecraft yüzü. Oyundaki görünüşü değiştirmez, yalnızca Nearlan'da görünür.
import { t, tr } from './i18n.js';
import { icon } from './icons.js';
import { FACES, cleanFace } from '../core/face.js';
import { FRAMES, GRID, MAX_MOVE_MS, MAX_PHOTO, MAX_SHEET, PHOTO_SIZE, SHEET, cleanFrame, cleanMove, cleanPhoto } from '../core/photo.js';
import { toUrl } from './backdrops.js';
import { isVideo, takeFrames } from './clips.js';

const st = { name: '', face: null, from: null, busy: false, error: null, tab: 'foto', bmp: null, frames: null, ms: 0, reading: false, zoom: 1, x: 0, y: 0 };
const CROP = 440, MAX_FILE = 40 * 1024 * 1024, MAX_MOVING = 5 * 1024 * 1024, COUNT = GRID * GRID;
const sheets = new Map(); // özet → data: adresi ya da null (yolda)
const drop = () => { for (const b of new Set([st.bmp, ...(st.frames ?? [])])) b?.close(); Object.assign(st, { bmp: null, frames: null }); };

export function createFaces({ h, btn, act, say, initial, getV, render, openPane, closePane }) {
  /** Yüzü vektör olarak çizer: her renk bir yol. Her ekran ölçeğinde net kalır, yeniden çizilmesi gerekmez. */
  function draw(face, cls) {
    const make = (name, props) => { const e = document.createElementNS('http://www.w3.org/2000/svg', name); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); return e; };
    const paths = new Map(), at = (x, y) => face.substr((y * 8 + x) * 6, 6);
    for (let y = 0; y < 8; y++) for (let x = 0, n; x < 8; x += n) { const c = at(x, y); for (n = 1; x + n < 8 && at(x + n, y) === c; n++); paths.set(c, `${paths.get(c) ?? ''}M${x} ${y}h${n}v1h-${n}z`); }
    const el = make('svg', { class: `kafa ${cls}`.trim(), viewBox: '0 0 8 8', 'aria-hidden': 'true', 'shape-rendering': 'crispEdges' });
    for (const [c, d] of paths) el.append(make('path', { fill: `#${c}`, d }));
    return el;
  }
  /** Fotoğraf varsa o, yoksa yüz, o da yoksa adın ilk harfi. İkisi de başkasından geldiği için çizmeden önce yeniden denetlenir. */
  function head({ name, face, photo, round, frame, move }, cls = '') {
    const c = cleanFrame(frame), p = cleanPhoto(photo), f = p ? null : cleanFace(face), m = p && getV()?.settings.motion !== false && cleanMove(move);
    cls = [cls, round && 'yuvarlak', c && `cerceveli c-${c}`].filter(Boolean).join(' ');
    // Hareketlisi inene dek (ve inemezse) fotoğrafın kendisi durur.
    if (m) return h('span.kafa.canli', { class: cls, 'aria-hidden': 'true', 'data-sabit': '', 'data-hareket': m.key, 'data-ms': m.ms, 'data-k': `canli|${m.key}|${cls}` }, h('i', {}, h('img', { src: `data:image/jpeg;base64,${p}`, alt: '', draggable: 'false' })));
    return p ? h('img.kafa', { class: cls, src: `data:image/jpeg;base64,${p}`, alt: '', draggable: 'false', 'aria-hidden': 'true' }) : f ? draw(f, cls) : h('span.kafa.harf', { class: cls, 'aria-hidden': 'true' }, initial(name));
  }
  /** Odadaki kişinin resmi; ad oyundaki gibi farklı olabilir. */
  const of = (members, id, name, cls) => { const m = members.find((x) => x.id === id); return head({ name, face: m?.face, photo: m?.photo, round: m?.round, frame: m?.frame, move: m?.move }, cls); };
  /** Hareketli fotoğrafların karelerini yerine koyar. */
  function play() {
    for (const e of document.querySelectorAll('.canli:not([data-oynar])')) {
      const key = e.dataset.hareket;
      if (!sheets.has(key)) {
        sheets.set(key, null);
        if (sheets.size > 30) sheets.delete(sheets.keys().next().value);
        window.nearlan.yap('hareketliFoto', key).then((r) => r.value && toUrl(new Blob([r.value], { type: 'image/jpeg' }))).then((u) => { if (u) { sheets.set(key, u); play(); } }, () => {});
      }
      const url = sheets.get(key);
      if (!url) continue;
      e.dataset.oynar = '';
      const img = e.querySelector('img');
      img.style.animationDuration = `${e.dataset.ms / GRID}ms, ${e.dataset.ms}ms`;
      img.src = url;
    }
  }
  const mine = () => { const { name, face, photo, round, frame, move } = getV().settings; return { name, face, photo, round, frame, move }; };
  const isMc = () => { const V = getV(); return (V.session?.room?.kind ?? V.settings.kind) !== 'diger'; };

  // ---- fotoğraf ----
  function pickPhoto() {
    const i = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*,video/mp4,video/webm,video/quicktime', hidden: true });
    i.onchange = () => { i.remove(); if (i.files[0]) usePhoto(i.files[0]); };
    i.oncancel = () => i.remove();
    document.body.append(i); // sayfada durmazsa seçim gelmeden bellekten silinebilir
    i.click();
  }
  async function usePhoto(file) {
    if (st.reading) return;
    Object.assign(st, { reading: true, error: null });
    render();
    try {
      const video = isVideo(file), big = file.size > MAX_MOVING;
      if (video && big) throw new Error('HAREKET_BUYUK');
      if (file.size > MAX_FILE) throw new Error('BUYUK');
      const live = big && file.type !== 'image/gif' ? null : big ? 'buyuk' : await takeFrames(file, { count: COUNT, maxMs: MAX_MOVE_MS, side: 360 });
      if (live === 'buyuk') throw new Error('HAREKET_BUYUK');
      const bmp = live ? live.frames[0] : await createImageBitmap(file, { resizeWidth: 900, resizeQuality: 'high' });
      drop();
      Object.assign(st, { bmp, frames: live?.frames ?? null, ms: live?.ms ?? 0, zoom: 1, x: 0, y: 0 });
    } catch (e) { st.error = e.message === 'HAREKET_BUYUK' ? t`Hareketli fotoğraf en fazla 5 MB olabilir. Daha küçük bir dosya seç.` : e.message === 'VIDEO_BOZUK' ? t`Bu video açılamadı. MP4, WebM ya da GIF dene.` : t`Bu resim açılamadı. Başka bir resim dene.`; }
    st.reading = false;
    render();
  }
  /** Resmin karede görünen kısmı; kayma kenarda durur, boşluk kalmaz. */
  function view(size) {
    const { bmp, zoom } = st, k = (size / Math.min(bmp.width, bmp.height)) * zoom, w = bmp.width * k, g = bmp.height * k, lim = (v, m) => Math.max(-m, Math.min(m, v));
    st.x = lim(st.x, (w / size - 1) / 2);
    st.y = lim(st.y, (g / size - 1) / 2);
    return [(size - w) / 2 + st.x * size, (size - g) / 2 + st.y * size, w, g];
  }
  function paint(cv, bmp = st.bmp) {
    const c = cv.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.fillStyle = '#fff'; // saydam resmin arkası
    c.fillRect(0, 0, cv.width, cv.height);
    c.drawImage(bmp, ...view(cv.width));
  }
  /** Kırparken de oynar; kare kapanınca kendiliğinden biter. */
  let turning = 0;
  function turn() {
    const cv = document.querySelector('[data-k=fotokirp]');
    turning = 0;
    if (!cv || !st.frames) return;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) paint(cv, st.frames[Math.floor(((performance.now() % st.ms) / st.ms) * COUNT)]);
    turning = setTimeout(turn, st.ms / COUNT);
  }
  /** Çizimden sonra kırpma karesi doldurulur. */
  function after() { play(); const cv = document.querySelector('[data-k=fotokirp]'); if (!cv) return; cv.classList.toggle('yuvarlak', Boolean(getV().settings.round)); if (st.bmp) paint(cv); if (st.frames && !turning) turn(); }
  const move = (x, y) => { st.x += x; st.y += y; after(); };
  function drag(e) { if (e.buttons & 1) move(e.movementX / e.currentTarget.clientWidth, e.movementY / e.currentTarget.clientHeight); }
  function arrows(e) { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); move(d[0] * 0.03, d[1] * 0.03); } }
  const crop = () => h('canvas.kirp', { class: getV().settings.round ? 'yuvarlak' : '', width: CROP, height: CROP, tabIndex: 0, role: 'img', 'aria-label': t`Fotoğrafı kaydırmak için sürükle ya da ok tuşlarını kullan`, 'data-sabit': '', 'data-k': 'fotokirp', onpointerdown: (e) => e.currentTarget.setPointerCapture(e.pointerId), onpointermove: drag, onkeydown: arrows,
    onwheel: (e) => { e.preventDefault(); st.zoom = Math.max(1, Math.min(4, st.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))); render(); } });
  async function savePhoto() {
    const cv = h('canvas', { width: PHOTO_SIZE, height: PHOTO_SIZE });
    paint(cv);
    let photo;
    for (let q = 0.9; q > 0.2; q -= 0.12) { photo = cv.toDataURL('image/jpeg', q).split(',')[1]; if (photo.length <= MAX_PHOTO) break; }
    let sheet = null;
    if (st.frames) {
      const all = h('canvas', { width: SHEET, height: SHEET }), g = all.getContext('2d');
      st.frames.forEach((bmp, i) => { paint(cv, bmp); g.drawImage(cv, (i % GRID) * PHOTO_SIZE, Math.floor(i / GRID) * PHOTO_SIZE); });
      for (let q = 0.82; q > 0.2; q -= 0.12) { const b = await new Promise((ok) => { all.toBlob(ok, 'image/jpeg', q); }); if (b.size <= MAX_SHEET) { sheet = new Uint8Array(await b.arrayBuffer()); break; } }
    }
    if (!(await act('fotoKaydet', { photo, sheet, ms: st.ms }))) return;
    close();
    say(t`Fotoğrafın kaydedildi.`);
  }
  async function dropPhoto() { if (!(await act('fotoKaydet', null))) return; close(); say(t`Fotoğrafın kaldırıldı.`); }
  function close() { drop(); closePane(); }

  async function find() {
    const name = st.name.trim();
    if (!name || st.busy) return;
    Object.assign(st, { busy: true, error: null });
    render();
    const r = await window.nearlan.yap('yuzBul', name);
    st.busy = false;
    if (r.error) Object.assign(st, { error: tr(r.error), from: st.from === 'ad' ? null : st.from }); else Object.assign(st, { face: r.value.face, name: r.value.name, from: 'ad' });
    render();
  }
  async function file() {
    const r = await act('yuzDosya');
    if (r?.face) { Object.assign(st, { face: r.face, from: 'dosya', error: null }); render(); }
  }
  async function save(face) {
    // Yüz seçen kişinin fotoğrafı onu örtmesin.
    if (face && getV().settings.photo && !(await act('fotoKaydet', null))) return;
    if (!(await act('yuzKaydet', { face, name: st.from === 'ad' ? st.name : null }))) return;
    close();
    say(face ? t`Görünüşün kaydedildi.` : t`Yüz kaldırıldı, adının ilk harfi görünecek.`);
  }
  /** Resmin çevresi; seçilince hemen geçerli olur, odadakiler de öyle görür. */
  const shape = () => { const on = Boolean(getV().settings.round), one = (k, text) => btn(text, () => act('ayar', { ad: 'round', deger: k }, 'ayar-round'), { cls: on === k ? 'secili' : '', 'aria-pressed': on === k, 'data-k': k ? 'sekil-daire' : 'sekil-kare' });
    return h('div.sekil', {}, h('span.kucuk.soluk', {}, t`Şekil`), h('div.tur', { role: 'group', 'aria-label': t`Şekil` }, one(false, t`Kare`), one(true, t`Daire`))); };
  const frameNames = () => ({ altin: t`Altın`, neon: t`Neon`, piksel: t`Piksel`, alev: t`Alev`, yildiz: t`Yıldız`, buz: t`Buz`, cicek: t`Çiçek` });
  /** Çerçeve; basınca hemen geçerli olur. */
  const frameTab = () => { const me = mine(), names = frameNames(), one = (k, text) => btn([head({ ...me, frame: k, move: null }), h('span', {}, text)], () => act('ayar', { ad: 'frame', deger: k }, 'ayar-frame'), { cls: (me.frame ?? null) === k ? 'secili' : '', 'aria-pressed': (me.frame ?? null) === k, 'data-k': 'cerceve-' + (k ?? 'yok') });
    return [h('div.fotosec', {}, head(me, 'dev'), h('p.kucuk.soluk', {}, t`Aynı odadakiler çerçeveni de görür.`)), h('div.cerceveler', { role: 'group', 'aria-label': t`Çerçeve` }, one(null, t`Yok`), FRAMES.map((k) => one(k, names[k]))),
      h('div.satir', {}, h('span.doldur'), btn(t`Tamam`, close, { cls: 'ana', 'data-k': 'cerceve-tamam' }))]; };
  const cancel = () => btn(t`Vazgeç`, close, { cls: 'yazi', 'data-k': 'pencere-kapat' });
  const photoTab = () => {
    const { photo } = getV().settings;
    return [h('div.fotosec', {}, st.bmp ? [crop(), h('label.yakin', {}, h('span.gizli', {}, t`Yakınlaştır`), icon('eksi', 18), h('input', { type: 'range', min: 1, max: 4, step: 0.01, value: st.zoom, 'data-k': 'fotoyakin', oninput: (e) => { st.zoom = Number(e.target.value); after(); } }), icon('arti', 18)), h('p.kucuk.soluk', {}, t`Kaydırmak için resmi sürükle.`)]
        : [head(mine(), 'dev'), h('p.kucuk.soluk', {}, st.reading ? t`Dosya hazırlanıyor…` : t`Fotoğrafını yalnızca aynı odada olduğun kişiler görür. GIF ya da kısa video da olur: en fazla 5 MB, ilk 3 saniyesi oynar.`)]),
      st.error && h('p.kucuk.kotu', { role: 'alert' }, st.error), shape(),
      h('div.satir.sar', {}, btn(st.bmp ? t`Başka fotoğraf` : t`Fotoğraf seç…`, pickPhoto, { cls: st.bmp ? '' : 'ana', disabled: st.reading, 'data-k': 'fotosec' }), photo && !st.bmp && btn(t`Fotoğrafı kaldır`, dropPhoto, { cls: 'yazi', busy: 'fotoKaydet', 'data-k': 'fotosil' }), h('span.doldur'),
        cancel(), st.bmp && btn(t`Kaydet`, savePhoto, { cls: 'ana', busy: 'fotoKaydet', 'data-k': 'fotokaydet' }))];
  };
  const faceTab = () => [
    h('div.gorunus', {}, head({ name: st.name || getV().settings.name, face: st.face, round: getV().settings.round, frame: getV().settings.frame }, 'dev'),
      h('div.bolum', {}, h('label.kucuk.soluk', { htmlFor: 'yuzad' }, t`Minecraft adın`),
        h('div.satir', {}, h('input.doldur', { id: 'yuzad', type: 'text', maxLength: 16, value: st.name, spellcheck: false, autocomplete: 'off', 'data-k': 'yuzad', oninput: (e) => { st.name = e.target.value; if (st.from === 'ad') st.from = null; }, onkeydown: (e) => { if (e.key === 'Enter') find(); } }),
          btn(st.busy ? t`Aranıyor…` : t`Bul`, find, { disabled: st.busy, 'data-k': 'yuzbul' })),
        st.error ? h('p.kucuk.kotu', { role: 'alert' }, st.error) : st.from === 'ad' ? h('p.kucuk.iyi', { role: 'status' }, t`Görünüşün bulundu.`) : h('p.kucuk.soluk', {}, t`Adın yalnızca “Bul” dediğinde Minecraft'a sorulur.`))),
    h('div.hazir', {}, h('p.kucuk.soluk', {}, t`Orijinal hesabın yoksa hazır bir yüz seç ya da skin dosyanı göster.`),
      h('div.yuzler', { role: 'group', 'aria-label': t`Hazır yüzler` }, FACES.map((f, i) => btn(head({ face: f }), () => { Object.assign(st, { face: f, from: 'hazir', error: null }); render(); }, { cls: st.face === f ? 'secili' : '', 'aria-pressed': String(st.face === f), 'aria-label': t`Hazır yüz ${i + 1}`, 'data-k': 'yuz-' + i })))),
    h('div.satir.sar', {}, shape(), h('span.doldur'), btn(t`Skin dosyası seç…`, file, { busy: 'yuzDosya', 'data-k': 'yuzdosya' })),
    h('div.satir.sar', {}, getV().settings.face && btn(t`Yüzü kaldır`, () => save(null), { cls: 'yazi', 'data-k': 'yuzsil' }), h('span.doldur'),
      cancel(), btn(t`Kaydet`, () => save(st.face), { cls: 'ana', disabled: !st.face || st.busy, busy: 'yuzKaydet', 'data-k': 'yuzkaydet' }))];
  function choose() {
    const s = getV().settings, tab = (k, text) => btn(text, () => { Object.assign(st, { tab: k, error: null }); render(); }, { cls: st.tab === k ? 'secili' : '', 'aria-pressed': st.tab === k, 'data-k': 'resimsekme-' + k });
    drop();
    Object.assign(st, { name: s.faceName ?? (/^\w{1,16}$/.test(s.name) ? s.name : ''), face: s.face, from: s.faceName ? 'ad' : null, busy: false, error: null, tab: isMc() && s.face && !s.photo ? 'yuz' : 'foto' });
    openPane(() => [h('header', {}, h('h2', { id: 'pencere-baslik' }, t`Profil resmin`), h('p.soluk', {}, t`Odada ve sohbette adının yanında görünür. Oyundaki görünüşün değişmez.`)),
      h('div.tur', { class: isMc() ? 'sp-uc' : '', role: 'group', 'aria-label': t`Profil resmin` }, tab('foto', t`Fotoğraf`), isMc() && tab('yuz', t`Minecraft yüzü`), tab('cerceve', t`Çerçeve`)), st.tab === 'yuz' ? faceTab() : st.tab === 'cerceve' ? frameTab() : photoTab()].flat());
  }
  const has = () => Boolean(getV().settings.photo || getV().settings.face || getV().settings.frame);
  /** Kendi resmimiz; basınca seçme penceresi açılır. */
  const button = (key, cls = '') => btn(has() ? head(mine()) : icon('kisi', 22), choose, { cls: 'yuzdugme ' + cls, title: t`Profil resmini seç`, 'aria-label': t`Profil resmini seç`, 'data-k': key });
  /** Ayarlar ekranındaki bölüm. */
  const section = () => h('section.adim', {}, h('h2', {}, t`Profil resmin`), h('div.satir', {}, head(mine(), 'orta'), h('p.kucuk.soluk.doldur', {}, t`Odada ve sohbette adının yanında görünür. Oyundaki görünüşün değişmez.`), btn(has() ? t`Değiştir` : t`Resim seç`, choose, { 'data-k': 'yuzayar' })));
  return { head, mine, of, choose, button, section, after };
}
