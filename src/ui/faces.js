// Adın yanındaki Minecraft yüzü ve onu seçme penceresi. Yüz oyundaki görünüşü değiştirmez, yalnızca Nearlan'da görünür.
import { t, tr } from './i18n.js';
import { icon } from './icons.js';
import { FACES, cleanFace } from '../core/face.js';

const st = { name: '', face: null, from: null, busy: false, error: null };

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
  /** Yüz varsa kafa, yoksa adın ilk harfi. Yüz başkasından geldiği için çizmeden önce yeniden denetlenir. */
  function head({ name, face }, cls = '') {
    const f = cleanFace(face);
    return f ? draw(f, cls) : h('span.kafa.harf', { class: cls, 'aria-hidden': 'true' }, initial(name));
  }
  const mine = () => ({ name: getV().settings.name, face: getV().settings.face });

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
    if (!(await act('yuzKaydet', { face, name: st.from === 'ad' ? st.name : null }))) return;
    closePane();
    say(face ? t`Görünüşün kaydedildi.` : t`Yüz kaldırıldı, adının ilk harfi görünecek.`);
  }
  function choose() {
    const s = getV().settings;
    Object.assign(st, { name: s.faceName ?? (/^\w{1,16}$/.test(s.name) ? s.name : ''), face: s.face, from: s.faceName ? 'ad' : null, busy: false, error: null });
    openPane(() => [h('header', {}, h('h2', { id: 'pencere-baslik' }, t`Minecraft görünüşün`), h('p.soluk', {}, t`Odada ve sohbette adının yanında bu yüz görünür. Oyundaki görünüşün değişmez.`)),
      h('div.gorunus', {}, head({ name: st.name || getV().settings.name, face: st.face }, 'dev'),
        h('div.bolum', {}, h('label.kucuk.soluk', { htmlFor: 'yuzad' }, t`Minecraft adın`),
          h('div.satir', {}, h('input.doldur', { id: 'yuzad', type: 'text', maxLength: 16, value: st.name, spellcheck: false, autocomplete: 'off', 'data-k': 'yuzad', oninput: (e) => { st.name = e.target.value; if (st.from === 'ad') st.from = null; }, onkeydown: (e) => { if (e.key === 'Enter') find(); } }),
            btn(st.busy ? t`Aranıyor…` : t`Bul`, find, { disabled: st.busy, 'data-k': 'yuzbul' })),
          st.error ? h('p.kucuk.kotu', { role: 'alert' }, st.error) : st.from === 'ad' ? h('p.kucuk.iyi', { role: 'status' }, t`Görünüşün bulundu.`) : h('p.kucuk.soluk', {}, t`Adın yalnızca “Bul” dediğinde Minecraft'a sorulur.`))),
      h('div.hazir', {}, h('p.kucuk.soluk', {}, t`Orijinal hesabın yoksa hazır bir yüz seç ya da skin dosyanı göster.`),
        h('div.yuzler', { role: 'group', 'aria-label': t`Hazır yüzler` }, FACES.map((f, i) => btn(head({ face: f }), () => { Object.assign(st, { face: f, from: 'hazir', error: null }); render(); }, { cls: st.face === f ? 'secili' : '', 'aria-pressed': String(st.face === f), 'aria-label': t`Hazır yüz ${i + 1}`, 'data-k': 'yuz-' + i })))),
      h('div.satir.sar', {}, btn(t`Skin dosyası seç…`, file, { busy: 'yuzDosya', 'data-k': 'yuzdosya' }), s.face && btn(t`Yüzü kaldır`, () => save(null), { cls: 'yazi', 'data-k': 'yuzsil' }), h('span.doldur'),
        btn(t`Vazgeç`, closePane, { cls: 'yazi', 'data-k': 'pencere-kapat' }), btn(t`Kaydet`, () => save(st.face), { cls: 'ana', disabled: !st.face || st.busy, busy: 'yuzKaydet', 'data-k': 'yuzkaydet' }))]);
  }
  /** Kendi yüzümüz; basınca seçme penceresi açılır. */
  const button = (key, cls = '') => btn(getV().settings.face ? head(mine()) : icon('kisi', 22), choose, { cls: 'yuzdugme ' + cls, title: t`Minecraft görünüşünü seç`, 'aria-label': t`Minecraft görünüşünü seç`, 'data-k': key });
  /** Ayarlar ekranındaki bölüm. */
  const section = () => h('section.adim', {}, h('h2', {}, t`Minecraft görünüşün`), h('div.satir', {}, head(mine(), 'orta'), h('p.kucuk.soluk.doldur', {}, t`Odada ve sohbette adının yanında bu yüz görünür. Oyundaki görünüşün değişmez.`), btn(getV().settings.face ? t`Değiştir` : t`Yüz seç`, choose, { 'data-k': 'yuzayar' })));
  return { head, choose, button, section };
}
