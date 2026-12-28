// Sohbetteki resimler ve oyunun ekran görüntüleri. Resimler tuvale çizilir; sayfaya dışarıdan resim adresi girmez.
import { locale, t } from './i18n.js';
import { icon } from './icons.js';

const PIC = /\.(png|jpe?g|webp|gif)$/i, MAX = 25 * 1024 * 1024, RETRY = 30000;
const st = { open: false, list: null, picked: new Set(), big: null };

/** dialog: index.html'deki #buyuk (mod resimleriyle ortak) */
export function createPictures({ h, btn, act, say, getV, render, dialog, size }) {
  const small = new Map(); // anahtar → { bmp, failed, busy }
  const bitmap = (bytes) => createImageBitmap(new Blob([bytes]));
  /** Küçük resim bir kez istenir; gelmezse bir süre sonra yeniden denenir. */
  function load(key, ask) {
    let e = small.get(key);
    if (e && (e.bmp || e.busy || Date.now() - e.failed < RETRY)) return e;
    if (small.size > 120) { const [k, old] = small.entries().next().value; old.bmp?.close(); small.delete(k); }
    small.set(key, e = { bmp: null, busy: true, failed: 0 });
    ask().then((r) => { if (!r?.value) throw new Error('YOK'); return bitmap(r.value); }).then((b) => { e.bmp = b; }, () => { e.failed = Date.now(); }).finally(() => { e.busy = false; render(); });
    return e;
  }
  const ofChat = (id) => load('s:' + id, () => window.nearlan.yap('resimBak', { id })), ofShot = (name) => load('o:' + name, () => window.nearlan.yap('ssResim', name));
  const canvas = (key, k) => { const b = small.get(key)?.bmp; return h('canvas', { width: b?.width ?? 16, height: b?.height ?? 9, 'data-sabit': '', 'data-resim': key, 'data-k': `${k}-${b ? 1 : 0}` }); };
  const isPic = (f) => PIC.test(f.name) && f.size <= MAX;

  /** Sohbet satırı: resim görünüyorsa kendisi, görünmüyorsa null (dosya satırı çizilir). */
  function row(S, c) {
    if (!isPic(c.file)) return null;
    const e = ofChat(c.file.id);
    if (!e.bmp && !e.busy) return null;
    return h('button.resimli', { type: 'button', onclick: () => e.bmp && show(c), title: t`Büyütmek için tıkla`, 'aria-label': t`Resim: ${c.file.name}. Büyütmek için tıkla`, disabled: !e.bmp, 'data-k': 'resim-' + c.file.id }, e.bmp ? canvas('s:' + c.file.id, 'rc-' + c.file.id) : h('span.kucuk.soluk', { role: 'status' }, t`Resim geliyor…`));
  }
  // ---- büyük hâli ----
  async function show(c) {
    const { id, name } = c.file, mine = c.by === getV().session?.self, big = st.big = { id, mine, bmp: null }, e = small.get('s:' + id);
    const cv = h('canvas', { width: e?.bmp?.width ?? 16, height: e?.bmp?.height ?? 9 });
    if (e?.bmp) cv.getContext('2d').drawImage(e.bmp, 0, 0);
    Object.assign(big, { cv, bar: h('span.satir'), note: h('p.kucuk.soluk', { role: 'status' }, t`Resim geliyor…`) });
    dialog.classList.remove('iniyor', 'simge');
    dialog.replaceChildren(h('header', {}, h('h2', { id: 'buyuk-baslik' }, name), h('span.kucuk.soluk', {}, size(c.file.size)), big.bar, h('button.yazi.kapa', { type: 'button', onclick: () => dialog.close(), 'data-k': 'resimkapa' }, icon('carpi', 20), h('span.gizli', {}, t`Kapat`))), h('div.perde', { onclick: (x) => { if (x.target === x.currentTarget) dialog.close(); } }, cv), big.note);
    bar();
    if (!dialog.open) dialog.showModal();
    const r = await window.nearlan.yap('resimBak', { id, big: true }).catch(() => null);
    if (st.big !== big) return;
    try {
      const b = await bitmap(r.value);
      if (st.big !== big) { b.close(); return; }
      Object.assign(cv, { width: b.width, height: b.height });
      cv.getContext('2d').drawImage(b, 0, 0);
      b.close();
      big.full = true;
      big.note.textContent = '';
    } catch { big.note.textContent = t`Tam boyu alınamadı; küçük hâli gösteriliyor.`; }
    bar();
  }
  dialog.addEventListener('close', () => { st.big = null; });
  /** Büyük resmin düğmeleri; indirme sürerken yenilenir. */
  function bar() {
    const b = st.big, S = getV().session;
    if (!b?.bar) return;
    const j = S?.files[b.id], state = `${b.full}|${j?.state}|${j?.pct}`;
    if (b.state === state) return;
    b.state = state;
    b.bar.replaceChildren(...[btn([icon('kopya', 16), t`Kopyala`], () => copy(b), { disabled: !b.full, 'data-k': 'resimkopya' }),
      !b.mine && (j?.state === 'bitti' ? btn(t`Klasörde göster`, () => act('dosyaGoster', b.id), { 'data-k': 'resimgoster' }) : btn([icon('indir', 16), j?.state === 'iniyor' ? t`Kaydediliyor…` : t`Kaydet`], () => act('dosyaAl', b.id, 'al-' + b.id), { disabled: j?.state === 'iniyor', 'data-k': 'resimkaydet' }))].filter(Boolean));
  }
  const copy = (b) => b.cv.toBlob(async (x) => { if (await act('resimKopyala', new Uint8Array(await x.arrayBuffer()))) say(t`Resim kopyalandı.`); }, 'image/png');

  // ---- ekran görüntüleri ----
  const can = (S) => S?.room?.kind === 'minecraft' && S.room.level >= 5;
  const send = async (names) => { const n = await act('ssGonder', names); if (!n) return; Object.assign(st, { open: false, picked: new Set() }); say(n > 1 ? t`${n} ekran görüntüsü sohbete gönderildi.` : t`Ekran görüntüsü sohbete gönderildi.`); render(); };
  async function openDrawer() { st.open = !st.open; st.picked = new Set(); render(); if (!st.open) return; st.list = null; const r = await window.nearlan.yap('ssListe'); st.list = r.value ?? []; render(); }
  /** Yazma alanının düğmesi */
  const button = (S) => can(S) && btn(icon('resim', 19), openDrawer, { title: t`Ekran görüntüsü gönder`, 'aria-label': t`Ekran görüntüsü gönder`, 'aria-pressed': st.open, 'data-k': 'ssac' });
  function drawer(S) {
    if (!st.open || !can(S)) return null;
    const pick = (n) => { if (st.picked.has(n)) st.picked.delete(n); else if (st.picked.size < 4) st.picked.add(n); else say(t`Bir seferde en çok 4 resim gönderebilirsin.`); render(); };
    return h('div.cekmece', { 'data-k': 'sscekmece' }, h('div.satir', {}, h('b.doldur', {}, t`Son ekran görüntülerin`), btn(t`Klasör`, () => act('ssKlasor'), { cls: 'yazi kucuk', 'data-k': 'ssklasor' })),
      !st.list ? h('p.kucuk.soluk', { role: 'status' }, t`Bakılıyor…`) : !st.list.length ? h('p.kucuk.soluk', {}, t`Henüz ekran görüntün yok. Oyunda F2 tuşuna basınca burada çıkar.`)
        : h('div.sonss', {}, st.list.map((x) => { ofShot(x.name); const on = st.picked.has(x.name), at = new Date(x.at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }); return h('button', { type: 'button', class: on ? 'sec' : '', 'aria-pressed': on, title: at, 'aria-label': t`Ekran görüntüsü, ${at}`, onclick: () => pick(x.name), 'data-k': 'ss-' + x.name }, canvas('o:' + x.name, 'oc-' + x.name)); })),
      st.list?.length > 0 && btn(st.picked.size > 1 ? t`Seçilen ${st.picked.size} resmi gönder` : t`Seçileni gönder`, () => send([...st.picked]), { cls: 'ana', disabled: !st.picked.size, busy: 'ssGonder', 'data-k': 'ssgonder' }));
  }
  /** Oyunda F2'ye basılınca çıkan kutu. Kendiliğinden hiçbir şey gönderilmez. */
  function toast() {
    const { shot, session: S } = getV();
    if (!shot || !can(S)) return null;
    ofShot(shot.name);
    return h('div.ssbildirim', { role: 'status', 'data-k': 'ssbildirim' }, canvas('o:' + shot.name, 'ot-' + shot.name), h('div.doldur', {}, h('b', {}, t`Ekran görüntüsü aldın`), h('p.kucuk.soluk', {}, t`İstersen odadakilere göster.`), h('div.satir', {}, btn(t`Sohbete gönder`, () => send([shot.name]), { cls: 'ana', busy: 'ssGonder', 'data-k': 'ssbgonder' }), btn(t`Kapat`, () => act('ssGizle'), { cls: 'yazi', 'data-k': 'ssbkapat' }))));
  }
  /** Çizimden sonra boş tuvaller doldurulur. */
  function after() {
    for (const c of document.querySelectorAll('canvas[data-resim]')) {
      const b = small.get(c.dataset.resim)?.bmp;
      if (!b || c._drawn === b) continue;
      Object.assign(c, { width: b.width, height: b.height });
      c.getContext('2d').drawImage(b, 0, 0);
      c._drawn = b;
    }
    bar();
  }
  return { row, button, drawer, toast, after };
}
