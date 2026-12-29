// CurseForge'dan elle indirilen modlar: bekleme kutusu, inen dosyanın onayı ve eklenenlerin listesi.
import { t } from './i18n.js';
import { searchName } from '../core/mod-text.js';

const NAMES = { fabric: 'Fabric', neoforge: 'NeoForge', forge: 'Forge', quilt: 'Quilt' };

export function createHandMods({ guard, h, btn, act, say, bold, getV, icon, nameOf, findMod }) {
  const open = (q = '') => act('elleBekle', String(q).trim());
  /** Sayfanın altındaki düğme ve kısa açıklaması. */
  const button = (q, cls = 'yazi') => btn([icon('indir', 16), t`CurseForge'da ara`], () => open(q), { cls, busy: 'elleBekle', title: t`CurseForge tarayıcında açılır, indirdiğin modu Nearlan bulur.`, 'data-k': 'modcf' });
  const hint = () => h('p.kucuk.soluk', {}, t`Burada bulamadığın modu CurseForge'dan indir. Nearlan inen dosyayı kendisi bulur ve eklemeyi sorar.`);

  function row(f, M) {
    const off = Boolean(M.busy), want = `${nameOf(M.type)} ${M.mc}`, close = btn(t`Kapat`, () => act('elleGec', f.key), { cls: 'yazi', 'data-k': 'ellegec-' + f.key });
    const add = (text, force) => btn(text, async () => { const r = await act('elleEkle', { key: f.key, force }, 'mod'); if (r) say(t`${r.title} kuruldu.`); }, { cls: force ? '' : 'ana', busy: 'mod', disabled: off || !M.found, 'data-k': 'elleekle-' + f.key });
    return h('div.eldeki', { 'data-k': 'eldeki-' + f.key }, h('p', {}, h('b', {}, f.title), ' ', h('span.kucuk.soluk', {}, f.number), ' ', guard.badge(f.safe)),
      f.safe?.k === 'zararli' ? h('p.kucuk.kotu', {}, t`Dosyada zararlı yazılım izi var. Eklenemez, dosyayı İndirilenler'den sil.`) : f.why === 'twin' ? h('p.kucuk', {}, t`Bu mod zaten kurulu.`)
        : f.why === 'loader' ? h('p.kucuk', {}, bold(t`Bu dosya ${f.types.map((x) => NAMES[x]).join(', ')} için, sende ${nameOf(M.type)} seçili. Çalışmaz. Sitede **${want}** yazan dosyayı indir.`))
          : f.why === 'mc' ? h('p.kucuk', {}, bold(t`Bu dosya Minecraft ${M.mc} için yapılmamış, oyun açılmayabilir. Sitede **${want}** yazan dosya varsa onu indir.`))
            : h('p.kucuk.iyi', {}, t`${want} ile uyumlu görünüyor.`),
      !f.curse && h('p.kucuk', {}, f.from ? t`Bu dosya CurseForge'dan değil, ${f.from} adresinden indi. Oraya güvenmiyorsan ekleme.` : t`Dosyanın nereden indiği anlaşılamadı. Güvendiğin yerden indirmediysen ekleme.`),
      !['twin', 'loader'].includes(f.why) && f.needs.length > 0 && h('div.satir.sar', {}, h('span.kucuk', {}, t`Bunlar da gerekli, yoksa oyun açılmaz:`), f.needs.map((x) => btn([icon('ara', 14), x], () => findMod(x.replace(/[-_]+/g, ' ')), { cls: 'kucuk', 'data-k': `ellegerek-${x}` }))),
      f.safe?.k === 'zararli' ? h('div.satir', {}, close) : h('div.satir.sar', {}, !f.why && [add(t`Ekle`, false), btn(t`Vazgeç`, () => act('elleGec', f.key), { cls: 'yazi', 'data-k': 'ellegec-' + f.key })],
        f.why === 'loader' && btn(t`Siteyi yeniden aç`, () => open(f.title), { cls: 'ana', 'data-k': 'elleyeniden' }), f.why === 'mc' && [btn(t`Siteyi yeniden aç`, () => open(f.title), { cls: 'ana', 'data-k': 'elleyeniden' }), add(t`Yine de ekle`, true)], f.why && close));
  }
  /** Beklerken ve dosya inince sayfanın en üstünde durur. */
  function box(M) {
    const H = getV().hand;
    if (!H?.waiting && !H?.found.length) return null;
    return h('section.mododa.elle', { role: 'status', 'data-k': 'ellekutu' },
      H.found.length > 0 && [h('h3', {}, t`İndirdiğin mod bulundu`), H.found.map((f) => row(f, M))],
      H.waiting && h('div.elbekle', {}, h('div', {}, h('b', {}, H.found.length ? t`Başka mod da indirebilirsin` : t`CurseForge'dan indirmeni bekliyorum`),
        h('p.kucuk.soluk', {}, bold(t`Sitede modu aç, **${nameOf(M.type)} ${M.mc ?? ''}** dosyasını indir. İnince burada görünür. Yalnızca İndirilenler klasörüne yeni gelen .jar dosyalarına bakılır.`))),
      h('div.satir.sar', {}, btn(t`Dosyayı kendim seçeyim`, () => act('elleSec', undefined, 'elleSec'), { busy: 'elleSec', 'data-k': 'ellesec' }), btn(t`Beklemeyi bırak`, () => act('elleDur'), { cls: 'yazi', 'data-k': 'elledur' }))));
  }
  /** Modlarım sayfasında: elle eklenenler. */
  function list(M) {
    return M.hand.length > 0 && h('section.adim', { 'data-k': 'elleliste' }, h('h3', {}, t`CurseForge'dan eklediklerin (${M.hand.length})`),
      h('ul.modkartlar', {}, M.hand.map((x) => h('li', { 'data-k': 'elle-' + x.file }, h('span.simgesiz', { 'aria-hidden': 'true' }, [...x.title][0] ?? ''),
        h('div', {}, h('b', {}, x.title), h('p.kucuk.soluk', { title: x.file }, x.on ? x.number || x.file : x.paused ? t`Kapalı` : t`Kapalı, ${nameOf(M.type)} ${M.mc} sürümüne uymuyor`), guard.badge(x.safe)),
        btn(t`Kaldır`, () => act('elleSil', x.file, 'mod'), { cls: 'yazi kucuk', disabled: Boolean(M.busy), 'data-k': 'ellesil-' + x.file, title: t`${x.title} modunu kaldır` })))),
      h('p.kucuk.soluk', {}, t`Bunlar kendiliğinden güncellenmez. Odadaki arkadaşlarına Sohbet'ten gönderebilirsin.`));
  }
  /** Odanın listesinde olup Modrinth'te bulunmayanlar. Bu bilgisayarda olanlar sorulmaz. */
  function roomRest(L, M) {
    const here = new Set([...M.foreign, ...M.hand.filter((x) => x.on).map((x) => x.file)].map((x) => x.toLowerCase())), rest = L.other.filter((x) => !here.has(x.toLowerCase()));
    return rest.length > 0 && h('div.uyari', {}, h('p.kucuk', {}, t`Bunlar Modrinth'te yok, kendiliğinden inmez. Modları olan arkadaşın Sohbet'ten gönderebilir ya da CurseForge'dan kendin indirirsin, Nearlan ekler:`),
      h('ul.modliste', {}, rest.map((x) => h('li', { 'data-k': 'eksik-' + x }, h('span.doldur', {}, x), btn(t`CurseForge'da ara`, () => open(searchName(x)), { cls: 'kucuk', 'data-k': 'eksikara-' + x })))));
  }
  return { open, button, hint, box, list, roomRest };
}
