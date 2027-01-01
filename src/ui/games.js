// Sunucu Paneli'nin Oyunlar sekmesi: mini oyunlar ve erzak sandığı.
import { t } from './i18n.js';
import { icon } from './icons.js';

/** Oyun türü → en az kaç kişi */
const LEAST = { av: 2, salgin: 3, saklambac: 2, bomba: 3, sumo: 2, tepe: 2, dalga: 1, daralan: 2 };
const COUNTS = { av: [5, 10, 20], salgin: [5, 10, 20], saklambac: [5, 10, 20], bomba: [20, 30, 45], sumo: [1, 2, 3], tepe: [2, 3, 5], dalga: [5, 10, 15], daralan: [5, 10, 15] };
const HUNT = ['av', 'salgin', 'saklambac'], FIGHTS = ['sumo', 'tepe', 'daralan'];
export const gameName = (k) => ({ av: t`Av`, salgin: t`Salgın`, saklambac: t`Saklambaç`, bomba: t`Bomba`, sumo: 'Sumo', tepe: t`Tepenin Kralı`, dalga: t`Zombi Dalgası`, daralan: t`Daralan Alan` })[k] ?? '';

export function createGames({ h, btn, press, card, small, head, select, nf, say, render, confirmed, ask, confirmRow }) {
  const pick = { mode: 'av', name: null, rival: null, all: false, size: 'orta', n: {} };
  const texts = () => ({ av: t`Bir kişi kaçar, diğerleri yakalar.`, salgin: t`Yakalanan da avcı olur. Son kalan kazanır.`, saklambac: t`Herkes saklanır, bir kişi arar.`, bomba: t`Bomba dokununca geçer, elinde patlayan çıkar.`, sumo: t`Rakibini platformdan düşüren kazanır.`, tepe: t`Tepede en uzun duran kazanır.`, dalga: t`Dalga dalga gelen zombilere birlikte dayanın.`, daralan: t`Sandıkları bulun, son kalan kazanır.` });
  /** Oyun nerede oynanır? */
  const place = (k) => (HUNT.includes(k) ? t`Dünyanızda, bulunduğunuz yerde oynanır.` : k === 'daralan' ? t`Evlerinizden uzakta oynanır. Herkes boş elle başlar, eşyalar saklanır ve oyun bitince geri verilir.` : t`Gökyüzünde geçici bir alan kurulur, oyun bitince silinir.`);
  const clock = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const row = (label, list, key, now = pick[key], set = (v) => { pick[key] = v; }) => h('div.pnsatir', {}, h('span', {}, label), h('div.tur', { role: 'group', 'aria-label': label, 'data-n': list.length }, list.map(([v, x]) => btn(x, () => { set(v); render(); }, { cls: now === v ? 'secili' : '', 'aria-pressed': now === v, 'data-k': `oy-${key}-${v}` }))));
  const whom = (d, label, key, k, not = null) => h('div.pnsatir', {}, h('span', {}, label), h('div', {}, select([['', t`Rastgele`], ...d.people.filter((p) => p.name !== not).map((p) => [p.name, p.name])], pick[key] ?? '', (v) => { pick[key] = v || null; render(); }, false, k)));
  function choose(d) {
    const off = d.games.off ?? [], list = Object.keys(LEAST).filter((k) => !off.includes(k)), names = texts();
    if (!list.includes(pick.mode)) pick.mode = 'av';
    for (const k of ['name', 'rival']) if (!d.people.some((p) => p.name === pick[k])) pick[k] = null;
    if (pick.rival === pick.name) pick.rival = null;
    const { mode, all } = pick, sumo = mode === 'sumo', count = pick.n[mode] ?? COUNTS[mode][1], sized = HUNT.includes(mode) || mode === 'daralan', two = sumo && !all;
    const stop = d.people.length < LEAST[mode] ? t`Bu oyun için oyunda en az ${LEAST[mode]} kişi olmalı.` : FIGHTS.includes(mode) && d.games.fights === false ? t`Bu oyun için oyuncular birbirine vurabilmeli. Dünya ayarları sekmesinden aç.` : mode === 'dalga' && d.games.calm ? t`Barışçıl zorlukta zombi çıkmaz. Zorluğu değiştirip yeniden dene.` : d.games.busy ? t`Önceki oyunun alanı siliniyor.` : null;
    const start = () => press({ is: 'oyunAc', value: mode, name: HUNT.includes(mode) || two ? pick.name : null, ...(sumo ? { rival: two ? pick.rival : null, all } : {}), min: count, size: sized ? pick.size : null }, 'oyunAc', t`Çağrı oyundakilere gönderildi.`);
    const [label, text] = { bomba: [t`Bombanın süresi`, (n) => t`${n} saniye`], sumo: [t`Kazanmak için`, (n) => (n === 1 ? t`1 kez düşür` : t`${n} kez düşür`)], dalga: [t`Dalga sayısı`, (n) => t`${n} dalga`] }[mode] ?? [t`Oyun süresi`, (n) => t`${n} dk`];
    return [h('p.soluk', {}, t`Kimsenin eşyası düşmez. Oyun bitince herkes eski yerine döner.`),
      h('div.oyunsec', { role: 'group', 'aria-label': t`Oyunlar` }, list.map((k) => btn([gameName(k), h('span.kucuk.soluk', {}, names[k])], () => { pick.mode = k; render(); }, { cls: mode === k ? 'secili' : '', 'aria-pressed': mode === k, 'data-k': 'oy-' + k }))),
      card(gameName(mode), h('p.kucuk.soluk', {}, place(mode)),
        HUNT.includes(mode) && whom(d, { av: t`Kaçan`, salgin: t`İlk avcı`, saklambac: t`Arayan` }[mode], 'name', 'oykim'),
        sumo && row(t`Kimler`, [[false, t`İki kişi`], [true, t`Herkes sırayla`]], 'all'),
        two && whom(d, t`Birinci`, 'name', 'oykim', pick.rival), two && whom(d, t`Rakibi`, 'rival', 'oyrakip', pick.name),
        row(label, COUNTS[mode].map((n) => [n, text(n)]), 'min', count, (v) => { pick.n[mode] = v; }),
        sized && row(t`Alan`, [['kucuk', t`Küçük, ${nf(150)} blok`], ['orta', t`Orta, ${nf(300)} blok`], ['buyuk', t`Büyük, ${nf(600)} blok`]], 'size'),
        h('div.satir.sar', {}, btn([icon('oynat', 17), t`Başlat`], start, { cls: 'ana', disabled: Boolean(stop), busy: 'sp-oyunAc', 'data-k': 'oybaslat' }), h('span.doldur.kucuk.soluk', {}, stop ?? t`Herkes oyundaki sohbete "hazırım" yazınca başlar.`)))];
  }
  /** Herkesin hazır demesi beklenirken. */
  function waiting(d, G) {
    const one = (name, ok) => h('li', { 'data-k': 'oyh-' + name }, head(d.people.find((p) => p.name === name) ?? { name, u: null }), h('span.doldur', {}, name), G.dead?.includes(name) ? small(t`ölüm ekranında`) : ok ? h('span.kucuk.iyi', {}, '✓ ', t`hazır`) : small(t`bekleniyor`));
    const short = d.people.length < LEAST[G.mode];
    return card(gameName(G.mode), h('p', { role: 'status' }, t`Herkes oyundaki sohbete "hazırım" yazınca başlar.`), h('ul.sp-liste', {}, G.ready.map((n) => one(n, true)), G.wait.map((n) => one(n, false))),
      h('div.satir.sar', {}, btn(G.saved ? t`Beklemeden başlat` : t`Dünya yedekleniyor…`, () => press({ is: 'oyunBasla' }), { cls: 'ana', disabled: !G.saved || short, busy: 'sp-oyunBasla', 'data-k': 'oysimdi' }), btn(t`Vazgeç`, () => press({ is: 'oyunBitir' }), { busy: 'sp-oyunBitir', 'data-k': 'oybitir' })));
  }
  function playing(d, G) {
    const hide = G.mode === 'saklambac', roles = { avci: hide ? t`arıyor` : t`avcı`, kacan: hide ? t`saklanıyor` : t`kaçıyor`, yakalandi: t`yakalandı`, bulundu: t`bulundu`, cikti: t`oyundan çıktı`, oyunda: t`oyunda`, bomba: t`bomba onda`, elendi: t`elendi`, sirada: t`sırada`, izliyor: t`izliyor` };
    const over = ['bitti', 'topla'].includes(G.phase), score = (n) => ({ sumo: t`${n} kez düşürdü`, tepe: t`${n} puan` })[G.mode];
    return card(gameName(G.mode), h('p', { role: 'status' }, G.phase === 'kur' ? (G.mode === 'daralan' ? t`Uzakta bir alan hazırlanıyor, eşyalar saklanıyor.` : t`Oyun alanı kuruluyor.`) : G.phase === 'kac' ? t`Birazdan başlıyor.` : G.wave && !over ? (G.wave[0] ? t`Dalga ${G.wave[0]} / ${G.min}, ${G.wave[1]} zombi kaldı` : t`Birazdan başlıyor.`) : over ? t`Bitti, herkes eski yerine dönüyor.` : t`${clock(G.left)} kaldı`),
      h('ul.sp-liste', {}, G.men.map((m) => h('li', { 'data-k': 'oyk-' + m.name }, head(d.people.find((p) => p.name === m.name) ?? { name: m.name, u: null }), h('span.doldur', {}, m.name), h('span.kucuk', { class: ['kacan', 'oyunda', 'bomba'].includes(m.role) ? 'iyi' : 'soluk' }, [roles[m.role] ?? '', m.n !== null && m.n !== undefined && score(m.n)].filter(Boolean).join(', '))))),
      !over && (confirmed('oybitir') ? confirmRow(t`Oyun durdurulacak, herkes eski yerine dönecek.`, () => press({ is: 'oyunBitir' })) : h('div.satir', {}, btn(t`Oyunu durdur`, () => ask('oybitir'), { busy: 'sp-oyunBitir', 'data-k': 'oybitir' }))));
  }
  /** Erzak sandığı: düşürme ve aç kapa. */
  function crate(d) {
    const C = d.crate;
    if (!C?.can) return null;
    return card(t`Erzak sandığı`, h('p.kucuk.soluk', {}, t`Oyunculardan uzağa içi dolu bir sandık düşer ve yeri herkese yazılır. İlk varan alır.`, ' ', C.mods === 0 ? t`Sunucuda sandığa eşya koyan mod yok, Minecraft'ın kendi eşyaları çıkar.` : C.mods ? t`İçindekiler sunucudaki modlardan gelir. Şu an ${C.mods} modun eşyaları çıkabilir.` : t`İçindekiler sunucudaki modlardan gelir.`),
      h('label.kutu', {}, h('input', { type: 'checkbox', checked: C.on, 'data-k': 'oysandikoto', onchange: (e) => press({ is: 'sandikOto', value: e.target.checked }) }), h('span', {}, t`Ara sıra kendiliğinden düşsün`, h('br'), small(t`Oyunda biri varken 40 ile 80 dakikada bir.`))),
      h('div.satir.sar', {}, C.now ? h('span', { role: 'status' }, t`Bekleyen sandık: ${`${C.now.x}, ${C.now.y}, ${C.now.z}`}`) : btn([icon('sandik', 17), C.busy ? t`Yer aranıyor…` : t`Şimdi bir sandık düşür`], () => press({ is: 'sandik' }, 'sandik', t`Sandık düştü, yeri herkese yazıldı.`), { busy: 'sp-sandik', disabled: C.busy || Boolean(d.games.now), 'data-k': 'oysandik' })));
  }
  function last(L) {
    const who = L.win.join(', ');
    return h('p.kucuk.soluk', { 'data-k': 'oyson' }, who ? t`Son oyun: ${gameName(L.mode)}. Kazanan: ${who}` : t`Son oyun: ${gameName(L.mode)}`);
  }
  return (d) => {
    const g = d.games;
    if (!g) return h('p.soluk', {}, t`Bunun için sunucuyu açan kişinin Nearlan'ı güncellemesi gerekiyor.`); // onun sürümü bu sekmeyi bilmiyor
    if (!g.can) return h('p.soluk', {}, t`Bu Minecraft sürümünde oyun oynatılamıyor. En az 1.16 olmalı.`);
    return [g.now ? (g.now.phase === 'bekle' ? waiting(d, g.now) : playing(d, g.now)) : choose(d), !g.now && g.last && last(g.last), crate(d)];
  };
}
