// Adın yanındaki resim ve onu seçme penceresi: kişinin fotoğrafı ya da Minecraft yüzü. Oyundaki görünüşü değiştirmez, yalnızca Nearlan'da görünür.
import { t, tr } from './i18n.js';
import { icon } from './icons.js';
import { FACES, cleanFace } from '../core/face.js';
import { MAX_PHOTO, PHOTO_SIZE, cleanPhoto } from '../core/photo.js';

const st = { name: '', face: null, from: null, busy: false, error: null, tab: 'foto', bmp: null, zoom: 1, x: 0, y: 0 };
const CROP = 440, MAX_FILE = 40 * 1024 * 1024;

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
  function head({ name, face, photo }, cls = '') {
    const p = cleanPhoto(photo), f = p ? null : cleanFace(face);
    return p ? h('img.kafa', { class: cls, src: `data:image/jpeg;base64,${p}`, alt: '', draggable: 'false', 'aria-hidden': 'true' }) : f ? draw(f, cls) : h('span.kafa.harf', { class: cls, 'aria-hidden': 'true' }, initial(name));
  }
  /** Odadaki kişinin resmi; ad oyundaki gibi farklı olabilir. */
  const of = (members, id, name, cls) => { const m = members.find((x) => x.id === id); return head({ name, face: m?.face, photo: m?.photo }, cls); };
  const mine = () => { const { name, face, photo } = getV().settings; return { name, face, photo }; };
  const isMc = () => { const V = getV(); return (V.session?.room?.kind ?? V.settings.kind) !== 'diger'; };

  // ---- fotoğraf ----
  function pickPhoto() {
    const i = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
    i.onchange = () => i.files[0] && usePhoto(i.files[0]);
    i.click();
  }
  async function usePhoto(file) {
    try {
      if (file.size > MAX_FILE) throw new Error('BUYUK');
      const bmp = await createImageBitmap(file, { resizeWidth: 900, resizeQuality: 'high' });
      st.bmp?.close();
      Object.assign(st, { bmp, zoom: 1, x: 0, y: 0, error: null });
    } catch { st.error = t`Bu resim açılamadı. Başka bir resim dene.`; }
    render();
  }
  /** Resmin karede görünen kısmı; kayma kenarda durur, boşluk kalmaz. */
  function view(size) {
    const { bmp, zoom } = st, k = (size / Math.min(bmp.width, bmp.height)) * zoom, w = bmp.width * k, g = bmp.height * k, lim = (v, m) => Math.max(-m, Math.min(m, v));
    st.x = lim(st.x, (w / size - 1) / 2);
    st.y = lim(st.y, (g / size - 1) / 2);
    return [(size - w) / 2 + st.x * size, (size - g) / 2 + st.y * size, w, g];
  }
  function paint(cv) {
    const c = cv.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.fillStyle = '#fff'; // saydam resmin arkası
    c.fillRect(0, 0, cv.width, cv.height);
    c.drawImage(st.bmp, ...view(cv.width));
  }
  /** Çizimden sonra kırpma karesi doldurulur. */
  function after() { const cv = document.querySelector('[data-k=fotokirp]'); if (cv && st.bmp) paint(cv); }
  const move = (x, y) => { st.x += x; st.y += y; after(); };
  function drag(e) { if (e.buttons & 1) move(e.movementX / e.currentTarget.clientWidth, e.movementY / e.currentTarget.clientHeight); }
  function arrows(e) { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); move(d[0] * 0.03, d[1] * 0.03); } }
  const crop = () => h('canvas.kirp', { width: CROP, height: CROP, tabIndex: 0, role: 'img', 'aria-label': t`Fotoğrafı kaydırmak için sürükle ya da ok tuşlarını kullan`, 'data-sabit': '', 'data-k': 'fotokirp', onpointerdown: (e) => e.currentTarget.setPointerCapture(e.pointerId), onpointermove: drag, onkeydown: arrows,
    onwheel: (e) => { e.preventDefault(); st.zoom = Math.max(1, Math.min(4, st.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))); render(); } });
  async function savePhoto() {
    const cv = h('canvas', { width: PHOTO_SIZE, height: PHOTO_SIZE });
    paint(cv);
    let photo;
    for (let q = 0.9; q > 0.2; q -= 0.12) { photo = cv.toDataURL('image/jpeg', q).split(',')[1]; if (photo.length <= MAX_PHOTO) break; }
    if (!(await act('fotoKaydet', photo))) return;
    close();
    say(t`Fotoğrafın kaydedildi.`);
  }
  async function dropPhoto() { if (!(await act('fotoKaydet', null))) return; close(); say(t`Fotoğrafın kaldırıldı.`); }
  function close() { st.bmp?.close(); st.bmp = null; closePane(); }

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
  const cancel = () => btn(t`Vazgeç`, close, { cls: 'yazi', 'data-k': 'pencere-kapat' });
  const photoTab = () => {
    const { photo } = getV().settings;
    return [h('div.fotosec', {}, st.bmp ? [crop(), h('label.yakin', {}, h('span.gizli', {}, t`Yakınlaştır`), icon('eksi', 18), h('input', { type: 'range', min: 1, max: 4, step: 0.01, value: st.zoom, 'data-k': 'fotoyakin', oninput: (e) => { st.zoom = Number(e.target.value); after(); } }), icon('arti', 18)), h('p.kucuk.soluk', {}, t`Kaydırmak için resmi sürükle.`)]
        : [head(mine(), 'dev'), h('p.kucuk.soluk', {}, t`Fotoğrafını yalnızca aynı odada olduğun kişiler görür.`)]),
      st.error && h('p.kucuk.kotu', { role: 'alert' }, st.error),
      h('div.satir.sar', {}, btn(st.bmp ? t`Başka fotoğraf` : t`Fotoğraf seç…`, pickPhoto, { cls: st.bmp ? '' : 'ana', 'data-k': 'fotosec' }), photo && !st.bmp && btn(t`Fotoğrafı kaldır`, dropPhoto, { cls: 'yazi', busy: 'fotoKaydet', 'data-k': 'fotosil' }), h('span.doldur'),
        cancel(), st.bmp && btn(t`Kaydet`, savePhoto, { cls: 'ana', busy: 'fotoKaydet', 'data-k': 'fotokaydet' }))];
  };
  const faceTab = () => [
    h('div.gorunus', {}, head({ name: st.name || getV().settings.name, face: st.face }, 'dev'),
      h('div.bolum', {}, h('label.kucuk.soluk', { htmlFor: 'yuzad' }, t`Minecraft adın`),
        h('div.satir', {}, h('input.doldur', { id: 'yuzad', type: 'text', maxLength: 16, value: st.name, spellcheck: false, autocomplete: 'off', 'data-k': 'yuzad', oninput: (e) => { st.name = e.target.value; if (st.from === 'ad') st.from = null; }, onkeydown: (e) => { if (e.key === 'Enter') find(); } }),
          btn(st.busy ? t`Aranıyor…` : t`Bul`, find, { disabled: st.busy, 'data-k': 'yuzbul' })),
        st.error ? h('p.kucuk.kotu', { role: 'alert' }, st.error) : st.from === 'ad' ? h('p.kucuk.iyi', { role: 'status' }, t`Görünüşün bulundu.`) : h('p.kucuk.soluk', {}, t`Adın yalnızca “Bul” dediğinde Minecraft'a sorulur.`))),
    h('div.hazir', {}, h('p.kucuk.soluk', {}, t`Orijinal hesabın yoksa hazır bir yüz seç ya da skin dosyanı göster.`),
      h('div.yuzler', { role: 'group', 'aria-label': t`Hazır yüzler` }, FACES.map((f, i) => btn(head({ face: f }), () => { Object.assign(st, { face: f, from: 'hazir', error: null }); render(); }, { cls: st.face === f ? 'secili' : '', 'aria-pressed': String(st.face === f), 'aria-label': t`Hazır yüz ${i + 1}`, 'data-k': 'yuz-' + i })))),
    h('div.satir.sar', {}, btn(t`Skin dosyası seç…`, file, { busy: 'yuzDosya', 'data-k': 'yuzdosya' }), getV().settings.face && btn(t`Yüzü kaldır`, () => save(null), { cls: 'yazi', 'data-k': 'yuzsil' }), h('span.doldur'),
      cancel(), btn(t`Kaydet`, () => save(st.face), { cls: 'ana', disabled: !st.face || st.busy, busy: 'yuzKaydet', 'data-k': 'yuzkaydet' }))];
  function choose() {
    const s = getV().settings, tab = (k, text) => btn(text, () => { Object.assign(st, { tab: k, error: null }); render(); }, { cls: st.tab === k ? 'secili' : '', 'aria-pressed': st.tab === k, 'data-k': 'resimsekme-' + k });
    st.bmp?.close();
    Object.assign(st, { name: s.faceName ?? (/^\w{1,16}$/.test(s.name) ? s.name : ''), face: s.face, from: s.faceName ? 'ad' : null, busy: false, error: null, bmp: null, tab: isMc() && s.face && !s.photo ? 'yuz' : 'foto' });
    openPane(() => [h('header', {}, h('h2', { id: 'pencere-baslik' }, t`Profil resmin`), h('p.soluk', {}, t`Odada ve sohbette adının yanında görünür. Oyundaki görünüşün değişmez.`)),
      isMc() && h('div.tur', { role: 'group', 'aria-label': t`Profil resmin` }, tab('foto', t`Fotoğraf`), tab('yuz', t`Minecraft yüzü`)), st.tab === 'yuz' ? faceTab() : photoTab()].flat());
  }
  const has = () => Boolean(getV().settings.photo || getV().settings.face);
  /** Kendi resmimiz; basınca seçme penceresi açılır. */
  const button = (key, cls = '') => btn(has() ? head(mine()) : icon('kisi', 22), choose, { cls: 'yuzdugme ' + cls, title: t`Profil resmini seç`, 'aria-label': t`Profil resmini seç`, 'data-k': key });
  /** Ayarlar ekranındaki bölüm. */
  const section = () => h('section.adim', {}, h('h2', {}, t`Profil resmin`), h('div.satir', {}, head(mine(), 'orta'), h('p.kucuk.soluk.doldur', {}, t`Odada ve sohbette adının yanında görünür. Oyundaki görünüşün değişmez.`), btn(has() ? t`Değiştir` : t`Resim seç`, choose, { 'data-k': 'yuzayar' })));
  return { head, of, choose, button, section, after };
}
