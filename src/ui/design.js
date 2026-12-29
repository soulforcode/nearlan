// Kendi arayüzünü bütün uygulamaya giydirir: renkler ve seçimler değişken olarak yazılır, kuralları custom.css'tedir.
// Odanın üstü (arkadaşların liste, yıldız, masa ya da metro olarak görünmesi) ve önizleme de burada çizilir.
import { t } from './i18n.js';
import { icon } from './icons.js';
import { ICONS } from './themes.js';
import { FACES } from '../core/face.js';
import { linkOf } from '../core/live.js';
import { PRESETS, fix, lookData, lookVars } from '../core/look.js';
import { fillBacks } from './backdrops.js';

let worn = null, written = [];
/** look null ise bütün izleri siler. */
export function wear(look) {
  const el = document.documentElement, sig = look && JSON.stringify(look);
  if (sig === worn) return;
  worn = sig;
  for (const k of written) k.startsWith('--') ? el.style.removeProperty(k) : delete el.dataset[k];
  const vars = look ? lookVars(look) : {}, data = look ? lookData(look) : {};
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
  Object.assign(el.dataset, data);
  written = [...Object.keys(vars), ...Object.keys(data)];
}

const NS = 'http://www.w3.org/2000/svg';
const svg = (name, props, ...kids) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); e.append(...kids); return e; };
const STARS = [[15, 58], [42, 24], [57, 72], [86, 46], [68, 18], [35, 86], [76, 82], [24, 20], [50, 47], [93, 74]];

export function createDesign({ h, btn, say, nf, getV, render, faces }) {
  const presetNames = () => ({ gece: t`Mor gece`, cilek: t`Çilekli süt`, taksi: t`Taksi`, ada: t`Ada`, orman: t`Orman`, dag: t`Gün batımı` });
  const active = () => { const D = getV().designs, id = D.now; return D.trial?.look ?? (id.startsWith('hazir:') ? PRESETS[id.slice(6)] : D.list.find((x) => x.id === id)?.look) ?? PRESETS.gece; };

  /** people: { head, name, ms, me, cls }. Kişi sayısı ne olursa olsun aynı alana sığar. */
  function friends(view, people, speed) {
    const me = people.find((p) => p.me) ?? people[0], rest = people.filter((p) => p !== me), all = [me, ...rest].slice(0, 10), n = all.length, many = n > 6 ? 'cok' : ''; // kalabalıkta küçülür; hızlar zaten aşağıdaki listede yazar
    const tag = (p, x, y, c = '') => speed && !many && p.ms !== null && p.ms !== undefined && h('span.arkhiz', { style: { left: `${x}%`, top: `${y}%` }, class: c }, `${nf(p.ms)} ms`);
    const at = (p, x, y) => h('div.ark', { class: `${p.me ? 'ben' : ''} ${p.cls ?? ''}`, style: { left: `${x}%`, top: `${y}%` }, 'data-k': 'ark-' + p.key }, p.head, h('span.arkad', {}, p.name));
    if (view === 'masa') {
      const seat = (i) => { const a = (Math.PI * 2 * i) / n + Math.PI; return [50 + 41 * Math.cos(a), 46 + 38 * Math.sin(a)]; };
      return h('div.arklar.masa', { class: many, 'aria-hidden': 'true' }, h('div.masaalan', {}, h('i.masaorta', {}, h('i.lamba')), all.map((p, i) => [at(p, ...seat(i)), !p.me && tag(p, 50 + 13 * Math.cos((Math.PI * 2 * i) / n + Math.PI), 46 + 15 * Math.sin((Math.PI * 2 * i) / n + Math.PI))])));
    }
    if (view === 'metro') {
      const Y = 50, m = n - 1;
      const stop = (i) => { const y = m === 1 ? Y : 13 + (i * 70) / (m - 1), k = 22 + Math.abs(y - Y) * 0.32; return { y, k, x: 92 - (i % (many ? 4 : 3)) * (many ? 14 : 11) }; };
      return h('div.arklar.metro', { class: many, 'aria-hidden': 'true' }, svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none' }, ...rest.slice(0, 9).map((_, i) => { const s = stop(i); return svg('polyline', { points: `10,${Y} 19,${Y} ${s.k + 4},${s.y} ${s.x},${s.y}`, class: `hat h${i % 5}` }); })),
        all.map((p, i) => { if (!i) return at(p, 10, Y); const s = stop(i - 1); return [at(p, s.x, s.y), tag(p, (s.k + 4 + s.x) / 2 - 3, s.y, `renkli h${(i - 1) % 5}`)]; }));
    }
    return h('div.arklar.yildiz', { class: many, 'aria-hidden': 'true' }, svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none' }, ...all.slice(1).map((_, i) => svg('line', { x1: STARS[0][0], y1: STARS[0][1], x2: STARS[i + 1][0], y2: STARS[i + 1][1], class: 'bag' }))),
      all.map((p, i) => [at(p, ...STARS[i]), i > 0 && tag(p, (STARS[0][0] + STARS[i][0]) / 2, (STARS[0][1] + STARS[i][1]) / 2)]));
  }

  /** Odanın üstü. rows: üyelerin satırları; listede başlığın altındaki kutuya, ötekilerde aşağıya konur. */
  function hero(S, R, { status, play, code, leave, sure, rows }) {
    const V = getV(), look = active(), on = R.server.status === 'calisiyor', name = R.world?.name ?? V.mc.sp?.world ?? null, who = R.members.find((m) => m.owner)?.name ?? '', text = name ?? (who ? t`${who} odası` : t`Oda`), address = S.connect?.address, list = look.people === 'liste';
    const people = R.members.map((m) => ({ key: m.id, me: m.id === S.self, name: m.name, head: faces.head(m), ms: S.live && m.id !== S.self && m.online ? linkOf(S.live, S.self, m.id)?.[0] ?? null : null, cls: `${m.ready ? 'hazir' : ''} ${m.online ? '' : 'kopuk'} ${on && R.server.memberId === m.id ? 'sunucu' : ''}` }));
    return h('section.kendizirve', { class: look.people, 'data-k': 'kendizirve' }, h('div.zirveust', {}, code, leave), sure && h('div.zirvesor.uyari', {}, sure),
      !list && friends(look.people, people, look.speed),
      h('div.zirvealt', {}, h('div.doldur', {}, h('div.zirvead', {}, h('h1', { title: text, class: text.length > 18 ? 'uzun' : '' }, text), R.icon && R.icon !== ICONS[0] && h('span.odasimge', { 'aria-hidden': 'true' }, R.icon)),
        h('div.satir.sar.zirvedurum', { role: 'status' }, h('span.nokta', { class: on ? 'acik' : R.server.status === 'hata' ? 'kotu' : '', 'aria-hidden': 'true' }), h('span', {}, status),
          on && address && !address.startsWith('http') && btn([h('span', {}, address), icon('kopya', 14)], () => { window.nearlan.yap('kopyala', address); say(t`Adres kopyalandı.`); }, { cls: 'zirveadres', title: t`Kopyala`, 'data-k': 'adresk2' }))), !list && play),
      list && h('div.uyekutu', {}, rows, play));
  }

  // ---- önizleme ----
  const DEMO = [['Nioori', 0, null], ['Sloyix', 1, 18], ['Tera', 2, 24], ['Kueii', 5, 41]];
  /** Kutunun boyu ne olursa olsun 712 birimlik ekran ona sığdırılır. pick(alan): önizlemede bir yere tıklanınca. */
  function preview(look, { page = 'oda', pick = null, focus = null, on = null, key }) {
    const vars = lookVars(look), data = Object.fromEntries(Object.entries(lookData(look)).map(([k, v]) => [`data-${k}`, v]));
    const names = pick ? { zemin: t`Arka plan`, menu: t`Menü`, baslik: t`Yazı`, dugme: t`Düğmeler`, kutu: t`Kutular`, yuz: t`Profil resimleri`, kisiler: t`Arkadaşların görünümü`, vurgu: t`Vurgu` } : {};
    const spot = (is) => (pick ? { 'data-ayar': is, 'data-ad': names[is], ...(focus === is && { 'data-odak': '' }) } : {});
    const face = (i) => faces.head({ name: DEMO[i][0], face: FACES[DEMO[i][1]], round: i % 2 === 0 });
    const play = (text = t`Oyunu başlat`) => h('span.obtn', spot('dugme'), text), title = (text, sub) => h('div.obas', spot('baslik'), h('b', {}, text), sub && h('span', {}, h('i.onokta', spot('vurgu')), sub));
    const nav = [['ev', t`Oda`, 'oda'], ['sohbet', t`Sohbet`, 'sohbet'], ['harita', t`Harita`], ['mod', t`Modlar`, 'modlar'], ['ayar', t`Ayarlar`, 'ayarlar']];
    const room = () => { const list = look.people === 'liste', people = DEMO.map(([name, , ms], i) => ({ key: 'o' + i, me: !i, name, ms, head: face(i) }));
      return list ? [h('i.oitici'), title('Nearlans', t`Sunucu açık`), h('div.okutu.osira', spot('kutu'), h('div.oyuzler', spot('yuz'), DEMO.map(([name], i) => h('span', {}, face(i), name))), play())]
        : [h('div.okisiler', spot('kisiler'), friends(look.people, people, look.speed)), h('div.osira', {}, title('Nearlans', t`Sunucu açık`), play())]; };
    const card = (i) => h('div.okutu.okart', i ? {} : spot('kutu'), h('i.oresim', { class: 'r' + (i % 3) }), h('b', {}, ['Sodium', 'JourneyMap', 'Farmer’s Delight', 'Waystones', 'Create', 'Jade'][i]), h('span', {}, [t`Performans`, t`Harita`, t`Yemek`][i % 3]));
    const row = (a, b, on) => h('div.osatir', {}, h('span', {}, h('b', {}, a), h('small', {}, b)), h('i.osalter', { class: on ? 'acik' : '' }));
    const pages = {
      oda: room,
      modlar: () => [title(t`Modlar`), h('div.ogiris', {}, icon('ara', 16), t`Mod ara`), h('div.oizgara', {}, [0, 1, 2, 3, 4, 5].map(card))],
      sohbet: () => [title(t`Sohbet`), h('div.okutu.osohbet', spot('kutu'), h('p', {}, h('span.osatirb', spot('yuz'), face(2)), t`Sunucu açık mı?`), h('p.benim', {}, t`Evet, bekliyoruz.`), h('p', {}, h('span.osatirb', {}, face(1)), t`Geliyorum!`)), h('div.osira', {}, h('div.ogiris.uzun', {}, t`Mesaj yaz`), play(t`Gönder`))],
      ayarlar: () => [title(t`Ayarlar`), h('div.okutu.oayar', spot('kutu'), row(t`Düğme sesleri`, t`Bir şeye bastığında kısa bir tık sesi gelir.`, true), row(t`Windows ile birlikte aç`, t`Bilgisayar açılınca pencere göstermeden saatin yanında başlar.`, false)), play(t`Değiştir`)],
    };
    const click = pick && ((e) => { const x = e.target.closest('[data-ayar]'); if (x) pick(x.dataset.ayar); });
    const el = h('div.onizle', { 'data-k': key, 'data-sayfa': page, class: `${look.people} ${on ? 'tasinir' : ''}`, ...data, onclick: click, ...on, 'aria-hidden': pick ? null : 'true' },
      h('div.oic', spot('zemin'), h('div.arka', { 'data-sabit': '', 'data-arka': key, 'data-k': 'arka-' + key }), h('div.osayfa', {}, pages[page]()),
        h('div.omenu', spot('menu'), nav.map(([ic, text, p]) => h('span', { class: `${p === page ? 'secili' : ''} ${text.length > 9 ? 'uzun' : ''}` }, icon(ic, 21), h('span', {}, text))))));
    for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
    return el;
  }

  const looks = new Map();
  const show = (key, look, o) => { looks.set(key, [look, o.thumb ?? null]); return preview(look, { ...o, key }); };
  /** Çizimden sonra: arka planlar doldurulur. */
  function after(on) {
    const list = [], motion = getV().settings.motion !== false, page = document.documentElement.dataset.sayfa;
    for (const el of document.querySelectorAll('.onizle')) {
      const [look, thumb] = looks.get(el.dataset.k) ?? [];
      if (!look) continue;
      const live = motion && el.dataset.k === 'canli';
      list.push([el.querySelector('[data-arka]'), look, live, thumb, live && el.dataset.sayfa === 'oda']);
    }
    for (const k of looks.keys()) if (!document.querySelector(`.onizle[data-k="${CSS.escape(k)}"]`)) looks.delete(k);
    const main = document.getElementById('arka');
    list.push([main, on ? active() : null, motion, null, motion && ['oda', 'giris'].includes(page)]); // yazı okunan sayfalarda ilk karesi durur
    fillBacks(list, render);
  }
  /** Denenen arayüzün altta duran sorusu. */
  function trialBar(act) {
    const x = getV().designs.trial;
    return x && h('div.davet.deneme', { role: 'status', 'data-k': 'deneme' }, h('p.doldur', {}, h('b', {}, x.look.name || t`Yeni arayüz`), ' ', t`deneniyor.`), btn(t`Sakla ve kullan`, () => act('arayuzSakla'), { cls: 'ana', 'data-k': 'deneme-sakla' }), btn(t`Eskisine dön`, () => act('arayuzBirak'), { cls: 'yazi', 'data-k': 'deneme-birak' }));
  }
  /** Ayarlar sayfası her arayüzde okunur kalır ki kişi geri dönebilsin. */
  const forPage = (page) => (page === 'ayarlar' ? fix(active()) : active());
  return { active, forPage, hero, preview: show, after, trialBar, presetNames };
}
