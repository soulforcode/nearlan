// Gecenin özeti: sunucu kapanınca çıkan küçük kart, penceresi ve sohbete giden resmi.
import { locale, t } from './i18n.js';
import { gameName } from './games.js';
import { cleanFace } from '../core/face.js';
import { cleanPhoto } from '../core/photo.js';

export function createRecap({ h, btn, act, say, nf, faces, getV, render, openPane, closePane }) {
  const span = (ms) => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? t`${m} dk` : t`${Math.floor(m / 60)} sa ${m % 60} dk`; };
  const road = (n) => (n >= 1000 ? `${nf(n / 1000, 1)} km` : `${nf(n)} m`);
  /** Ünvan → [adı, sayısı, sayının birimi] */
  const titles = (x) => ({ zombi: [t`Zombi avcısı`, nf(x.n), t`zombi`], avci: [t`Canavar avcısı`, nf(x.n), t`canlı`], maden: [t`Madenci`, nf(x.n), t`blok`], gezgin: [t`Gezgin`, road(x.n), t`yol`], talihsiz: [t`Talihsiz`, nf(x.n), t`ölüm`], emektar: [t`En çok oynayan`, span(x.n * 1000), t`oyun`] })[x.k];
  const clock = (at) => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  const names = new Map();
  /** Canlıların ve blokların adı kişinin kendi Minecraft'ından okunur; bulunamazsa kimliği yazılır. */
  const plain = (id) => id.split(':')[1].split('/').at(-1).split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  const nameOf = (id) => names.get(`${locale()} ${id}`) ?? plain(id);
  async function learn({ most }) {
    const ask = async (cmd, l) => { const ids = l.filter(Boolean).map(([id]) => id).filter((id) => !names.has(`${locale()} ${id}`)); if (!ids.length) return; const r = await window.nearlan.yap(cmd, ids); for (const id of ids) if (r.value?.[id]) names.set(`${locale()} ${id}`, r.value[id]); };
    await Promise.all([ask('canliAd', [most.kills, most.by]), ask('esyaAd', [most.mined])]);
  }
  /** [ad, sayı, altındaki küçük ayrıntı] */
  const totals = (r) => { const top = (x) => (x ? t`En çok: ${nameOf(x[0])}, ${nf(x[1])}` : null); return [[t`Öldürülen canlı`, nf(r.total.kills), top(r.most.kills)], [t`Kırılan blok`, nf(r.total.mined), top(r.most.mined)], [t`Ölümler`, nf(r.total.deaths), r.most.by ? t`En çok öldüren: ${nameOf(r.most.by[0])}, ${nf(r.most.by[1])}` : null], [t`Yürünen yol`, road(r.total.walk), null]]; };
  /** Kişi kişi tablo; tek kişilik gecede toplamlarla aynı olacağı için çıkmaz. */
  const heads = () => [t`Oynadı`, t`Öldürdü`, t`Kırdı`, t`Yürüdü`, t`Öldü`];
  const cells = (p) => [span(p.sec * 1000), nf(p.kills), nf(p.mined), road(p.walk), nf(p.deaths)];
  const feats = (r) => (r.feats.n > r.feats.list.length ? t`Son başarımlar (toplam ${r.feats.n})` : t`Başarımlar`);
  /** Sunucunun günlüğü canlıları İngilizce yazar; en çok öldürenle aynıysa kişinin dilindeki adı kullanılır. */
  const foe = (r) => (r.most.by && plain(r.most.by[0]) === r.moment.by ? nameOf(r.most.by[0]) : r.moment.by);
  const moment = (r, m = r.moment) => (!m ? null : m.kind === 'olum' ? [t`${m.name} ${m.min} dakikada ${m.n} kez öldü.`, m.by && t`Hepsinin sebebi aynı: ${foe(r)}`].filter(Boolean).join(' ') : m.kind === 'oyun' ? t`${gameName(m.mode)} oyununu kazanan: ${m.name}` : t`${m.name} başarım kazandı: ${m.text}`);
  const about = (r) => `${r.world}${r.day === null ? '' : `, ${t`${r.day + 1}. gün`}`}. ${t`${span(r.ms)} oynadınız.`}`;
  const members = () => getV().session?.room?.members ?? [];
  const headOf = (r, name, cls) => faces.of(members(), r.faces?.[name] ?? null, name, cls);

  // ---- resim ----
  /** Özetin resmi; renkler ve yazı tipi kişinin kendi temasındandır. */
  async function picture(r) {
    const W = 1600, cv = h('canvas', { width: W, height: 100 }), g = cv.getContext('2d'), css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(`--${n}`).trim(), pixel = document.documentElement.dataset.gorunum === 'minecraft' && document.documentElement.dataset.yazi !== 'duz';
    const family = pixel ? '"Nearlan Pixel", "Segoe UI"' : '"Segoe UI Variable Display", "Segoe UI", system-ui';
    /** Sığmayan yazı küçülür. */
    const text = (s, x, y, size, color, max, align = 'left', weight = 400) => { for (let n = size; ; n -= 2) { g.font = `${pixel ? 400 : weight} ${n}px ${family}`; if (n <= 18 || g.measureText(s).width <= max) break; } g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y, max); };
    const box = (x, y, w, k) => { g.fillStyle = v('yuzey'); g.beginPath(); if (pixel) g.rect(x, y, w, k); else g.roundRect(x, y, w, k, 24); g.fill(); };
    /** Uzun cümle en çok üç satıra bölünür. */
    const wrap = (s, size, max) => { g.font = `400 ${size}px ${family}`; const lines = ['']; for (const w of s.split(' ')) { const next = `${lines.at(-1)} ${w}`.trim(); if (lines.at(-1) && g.measureText(next).width > max) lines.push(w); else lines[lines.length - 1] = next; } return lines.slice(0, 3).map((l, i) => (i === 2 && lines.length > 3 ? `${l}…` : l)); };
    async function head(name, x, y, k) {
      [x, y] = [Math.round(x), Math.round(y)]; // buçuklu yerde karelerin arasında çizgi kalır
      const m = members().find((p) => p.id === r.faces?.[name]), photo = cleanPhoto(m?.photo), face = photo ? null : cleanFace(m?.face);
      if (photo) { const i = new Image(); i.src = `data:image/jpeg;base64,${photo}`; try { await i.decode(); g.drawImage(i, x, y, k, k); return; } catch { /* bozuk fotoğrafın yerine harf */ } }
      if (face) { for (let n = 0; n < 64; n++) { g.fillStyle = `#${face.substr(n * 6, 6)}`; g.fillRect(x + ((n % 8) * k) / 8, y + (Math.floor(n / 8) * k) / 8, k / 8, k / 8); } return; }
      g.fillStyle = v('yuzey-2');
      g.fillRect(x, y, k, k);
      text([...name][0]?.toUpperCase() ?? '', x + k / 2, y + k * 0.68, k / 2, v('yazi-2'), k, 'center', 600);
    }
    await Promise.all([document.fonts.load(`36px ${family}`).catch(() => {}), learn(r)]);
    // Önce ölçülür: resim içindekiler kadar uzundur.
    const said = moment(r), L = r.feats.list, side = said || L.length, left = side ? 700 : W - 160, right = 80 + left + 28, inner = W - 80 - right - 72;
    const story = said ? wrap(said, 32, inner) : [], sum = totals(r), men = r.rows.length > 1 ? r.rows.slice(0, 12) : [];
    const sumH = 44 + sum.reduce((a, x) => a + (x[2] ? 92 : 64), 0), sideH = 40 + (said ? 56 + story.length * 43 : 0) + (said && L.length ? 28 : 0) + (L.length ? 56 + L.length * 46 : 0);
    const tableY = r.titles.length ? 608 : 240, tableH = men.length ? 84 + men.length * 60 : 0, lowY = tableY + (tableH ? tableH + 28 : 0), lowH = Math.max(sumH, side ? sideH : 0), H = lowY + lowH + 80;
    cv.height = H;
    g.fillStyle = v('zemin');
    g.fillRect(0, 0, W, H);
    text(t`Gecenin özeti`, 80, 130, 72, v('yazi'), 1000, 'left', 600);
    text(about(r), 80, 190, 36, v('yazi-2'), W - 160);
    const n = Math.max(1, r.titles.length), gap = 28, w = (W - 160 - gap * (n - 1)) / n;
    for (const [i, x] of r.titles.entries()) {
      const X = 80 + i * (w + gap), C = X + w / 2, [name, num, unit] = titles(x);
      box(X, 240, w, 340);
      await head(x.name, C - 44, 270, 88);
      text(name, C, 410, 36, v('iyi'), w - 40, 'center');
      text(num, C, 474, 54, v('yazi'), w - 40, 'center', 600);
      text(unit, C, 512, 28, v('yazi-2'), w - 40, 'center');
      text(x.name, C, 558, 36, v('yazi'), w - 40, 'center');
    }
    if (men.length) {
      const end = [820, 990, 1150, 1330, 1484];
      box(80, tableY, W - 160, tableH);
      heads().forEach((x, i) => text(x, end[i], tableY + 50, 28, v('yazi-2'), 160, 'right'));
      for (const [i, p] of men.entries()) {
        const y = tableY + 70 + i * 60;
        await head(p.name, 116, y + 4, 40);
        text(p.name, 176, y + 36, 34, v('yazi'), 420);
        cells(p).forEach((x, k) => text(x, end[k], y + 36, 34, v('yazi'), k ? 160 : 210, 'right'));
      }
    }
    box(80, lowY, left, lowH);
    const air = Math.min(40, (lowH - sumH) / (sum.length - 1)); // yandaki kutu uzunsa satırlar yayılır
    let y = lowY + 62;
    for (const [k, x, more] of sum) { text(k, 116, y, 34, v('yazi-2'), left - 280); text(x, 80 + left - 36, y, 36, v('yazi'), 220, 'right', 600); if (more) text(more, 116, y + 34, 26, v('yazi-2'), left - 72); y += (more ? 92 : 64) + air; }
    if (side) {
      box(right, lowY, W - 80 - right, lowH);
      y = lowY + 62;
      if (said) { text(t`Gecenin anı`, right + 36, y, 34, v('iyi'), inner); story.forEach((l, i) => text(l, right + 36, y + 48 + i * 43, 32, v('yazi'), inner)); y += 84 + story.length * 43; }
      if (L.length) { text(feats(r), right + 36, y, 34, v('iyi'), inner); L.forEach((e, i) => { text(clock(e.at), right + 36, y + 48 + i * 46, 28, v('yazi-2'), 120); text(`${e.name}: ${e.text}`, right + 166, y + 48 + i * 46, 30, v('yazi'), inner - 130); }); }
    }
    text('Nearlan', W - 80, H - 32, 28, v('yazi-2'), 300, 'right');
    return new Uint8Array(await (await new Promise((ok) => { cv.toBlob(ok, 'image/png'); })).arrayBuffer());
  }
  const run = async (cmd, r, done) => { const x = await act(cmd, await picture(r)); if (x) say(done(x)); };

  // ---- pencere ve kart ----
  function pane() {
    const V = getV(), r = V.recap;
    if (!r) return [h('p.soluk', {}, t`Sunucu yeniden açıldı.`), h('div.satir.sonda', {}, btn(t`Kapat`, closePane, { 'data-k': 'pencere-kapat' }))];
    const said = moment(r), talk = V.session?.stage === 'odada' && V.session.room?.level >= 5;
    return [h('header', {}, h('h2', { id: 'pencere-baslik' }, t`Gecenin özeti`), h('p.soluk', {}, about(r))),
      r.titles.length > 0 && h('div.gecedort', {}, r.titles.map((x) => { const [name, n, unit] = titles(x); return h('div', { 'data-k': 'gece-' + x.k }, headOf(r, x.name, 'orta'), h('span.kucuk.iyi', {}, name), h('b', {}, n), h('span.kucuk.soluk', {}, unit), h('span.gecead', {}, x.name)); })),
      r.rows.length > 1 && h('table.gecetablo', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col', 'aria-label': t`Oyuncular` }), heads().map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, r.rows.map((p) => h('tr', { 'data-k': 'gecek-' + p.name }, h('th', { scope: 'row' }, h('span', {}, headOf(r, p.name, 'mini'), p.name)), cells(p).map((x) => h('td', {}, x)))))),
      h('ul.sp-liste', {}, totals(r).map(([k, x, more]) => h('li', { 'data-k': 'gecet-' + k }, h('span.doldur', {}, k, more && [h('br'), h('span.kucuk.soluk', {}, more)]), h('b', {}, x)))),
      said && h('div.gecean', {}, headOf(r, r.moment.name.split(', ')[0]), h('p', {}, h('span.kucuk.iyi', {}, t`Gecenin anı`), h('br'), said)),
      r.feats.list.length > 0 && h('div.gecebas', {}, h('span.kucuk.iyi', {}, feats(r)), h('ul.sp-olay', {}, r.feats.list.map((e, i) => h('li', { 'data-k': 'geceb-' + i }, h('span.soluk', {}, clock(e.at)), h('span', {}, h('b', {}, e.name), ' ', e.text))))),
      h('div.satir.sar.sonda.gecealt', {}, btn(t`Resim olarak kaydet`, () => run('geceKaydet', r, (f) => t`Kaydedildi: ${f}`), { busy: 'geceKaydet', 'data-k': 'gecekaydet' }), talk && btn(t`Sohbete gönder`, () => run('geceGonder', r, () => t`Özet sohbete gönderildi.`), { cls: 'ana', busy: 'geceGonder', 'data-k': 'gecegonder' }), btn(t`Kapat`, closePane, { cls: talk ? '' : 'ana', 'data-k': 'pencere-kapat' }))];
  }
  /** Sunucu kapanınca odada ve giriş ekranında; sunucu yeniden açılınca kendiliğinden kalkar. */
  function card() {
    const r = getV().recap;
    if (!r) return null;
    return h('section.gecekart', { 'data-k': 'gece', role: 'status' }, h('div.doldur', {}, h('b', {}, t`Gecenin özeti`), h('br'), h('span.kucuk.soluk', {}, about(r))), btn(t`Bak`, () => { openPane(pane); learn(r).then(render, () => {}); }, { cls: 'ana', 'data-k': 'gecebak' }), btn(t`Kapat`, () => act('geceGizle'), { cls: 'yazi', 'data-k': 'gecegizle' }));
  }
  return { card };
}
