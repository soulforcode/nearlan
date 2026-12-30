// CurseForge'dan elle indirilen modlar, haritalar ve paketler: bekleme kutusu, inen dosyanın onayı ve eklenenlerin listesi.
import { t } from './i18n.js';
import { searchName } from '../core/mod-text.js';

const NAMES = { fabric: 'Fabric', neoforge: 'NeoForge', forge: 'Forge', quilt: 'Quilt' };

export function createHandMods({ guard, h, btn, act, say, bold, getV, icon, nameOf, findMod, kindNow, size, showPack, added, shown }) {
  const open = (q = '', kind = kindNow()) => act('elleBekle', { kind, q: String(q).trim() });
  const page = (x) => act('elleBekle', { kind: x.kind, slug: x.slug });
  /** Sayfanın altındaki düğme ve kısa açıklaması. */
  const button = (q, cls = 'yazi') => btn([icon('indir', 16), t`CurseForge'da ara`], () => open(q), { cls, busy: 'elleBekle', title: t`CurseForge tarayıcında açılır, indirdiğin modu Nearlan bulur.`, 'data-k': 'modcf' });
  /** Mod paketi, shader ve doku sayfalarının düğmesi. */
  const more = (q, cls = '') => btn([icon('indir'), h('span', {}, t`CurseForge'dan ekle`)], () => open(q), { cls, title: t`CurseForge tarayıcında açılır, indirdiğin dosyayı Nearlan bulur.`, busy: 'elleBekle', 'data-k': 'curseforge' });
  const hint = () => h('p.kucuk.soluk', {}, t`Burada bulamadığın modu CurseForge'dan indir. Nearlan inen dosyayı kendisi bulur ve eklemeyi sorar.`);

  const kinds = () => ({ harita: t`Harita`, paket: t`Mod paketi`, shader: t`Shader`, doku: t`Doku paketi` });
  const strange = (f) => !f.curse && h('p.kucuk', {}, f.from ? t`Bu dosya CurseForge'dan değil, ${f.from} adresinden indi. Oraya güvenmiyorsan ekleme.` : t`Dosyanın nereden indiği anlaşılamadı. Güvendiğin yerden indirmediysen ekleme.`);
  /** Harita, mod paketi, shader ya da doku paketi. */
  function bundle(f, M) {
    const V = getV(), off = Boolean(M.busy) || Boolean(V.looks.busy) || Boolean(V.worlds.busy), busy = { harita: 'dunya', paket: 'mod' }[f.what] ?? 'gorunum';
    const about = [kinds()[f.what], f.what === 'harita' && f.count > 1 && t`${f.count} dünya`, f.type && nameOf(f.type), f.mc && `Minecraft ${f.mc}`, f.what === 'paket' && t`${f.count} mod`, f.what !== 'paket' && size(f.size)].filter(Boolean).join(' · ');
    const go = f.what === 'paket' ? btn(t`İçine bak`, async () => { const r = await act('cfPaketBak', f.key, 'mod'); if (r) showPack(r); }, { cls: 'ana', busy, disabled: off || !M.found, 'data-k': 'ellebak-' + f.key })
      : btn(f.what === 'harita' ? t`Haritalarıma ekle` : t`Ekle`, async () => { const r = await act('elleEkle', { key: f.key }, busy); if (r) { say(t`${r.title} eklendi.`); added(r); } }, { cls: 'ana', busy, disabled: off || !M.found, 'data-k': 'elleekle-' + f.key });
    return h('div.eldeki', { 'data-k': 'eldeki-' + f.key }, h('p', {}, h('b', {}, f.title), ' ', h('span.kucuk.soluk', {}, f.number)), h('p.kucuk.soluk', {}, about), f.why === 'twin' && h('p.kucuk', {}, t`Bu paket zaten kurulu.`), strange(f),
      h('div.satir.sar', {}, f.why !== 'twin' && go, btn(f.why === 'twin' ? t`Kapat` : t`Vazgeç`, () => act('elleGec', f.key), { cls: 'yazi', 'data-k': 'ellegec-' + f.key })));
  }
  function row(f, M) {
    if (f.what !== 'mod') return bundle(f, M);
    const off = Boolean(M.busy), want = `${nameOf(M.type)} ${M.mc}`, close = btn(t`Kapat`, () => act('elleGec', f.key), { cls: 'yazi', 'data-k': 'ellegec-' + f.key });
    const add = (text, force) => btn(text, async () => { const r = await act('elleEkle', { key: f.key, force }, 'mod'); if (r) say(t`${r.title} kuruldu.`); }, { cls: force ? '' : 'ana', busy: 'mod', disabled: off || !M.found, 'data-k': 'elleekle-' + f.key });
    return h('div.eldeki', { 'data-k': 'eldeki-' + f.key }, h('p', {}, h('b', {}, f.title), ' ', h('span.kucuk.soluk', {}, f.number), ' ', guard.badge(f.safe)),
      f.safe?.k === 'zararli' ? h('p.kucuk.kotu', {}, t`Dosyada zararlı yazılım izi var. Eklenemez, dosyayı İndirilenler'den sil.`) : f.why === 'twin' ? h('p.kucuk', {}, t`Bu mod zaten kurulu.`)
        : f.why === 'loader' ? h('p.kucuk', {}, bold(t`Bu dosya ${f.types.map((x) => NAMES[x]).join(', ')} için, sende ${nameOf(M.type)} seçili. Çalışmaz. Sitede **${want}** yazan dosyayı indir.`))
          : f.why === 'mc' ? h('p.kucuk', {}, bold(t`Bu dosya Minecraft ${M.mc} için yapılmamış, oyun açılmayabilir. Sitede **${want}** yazan dosya varsa onu indir.`))
            : h('p.kucuk.iyi', {}, t`${want} ile uyumlu görünüyor.`),
      strange(f),
      !['twin', 'loader'].includes(f.why) && f.needs.length > 0 && h('div.satir.sar', {}, h('span.kucuk', {}, t`Bunlar da gerekli, yoksa oyun açılmaz:`), f.needs.map((x) => btn([icon('ara', 14), x], () => findMod(x.replace(/[-_]+/g, ' ')), { cls: 'kucuk', 'data-k': `ellegerek-${x}` }))),
      f.safe?.k === 'zararli' ? h('div.satir', {}, close) : h('div.satir.sar', {}, !f.why && [add(t`Ekle`, false), btn(t`Vazgeç`, () => act('elleGec', f.key), { cls: 'yazi', 'data-k': 'ellegec-' + f.key })],
        f.why === 'loader' && btn(t`Siteyi yeniden aç`, () => open(f.title, 'mod'), { cls: 'ana', 'data-k': 'elleyeniden' }), f.why === 'mc' && [btn(t`Siteyi yeniden aç`, () => open(f.title, 'mod'), { cls: 'ana', 'data-k': 'elleyeniden' }), add(t`Yine de ekle`, true)], f.why && close));
  }
  /** Beklerken ve dosya inince sayfanın en üstünde durur. */
  function box(M) {
    const H = getV().hand;
    if ((!H?.waiting && !H?.found.length) || shown()) return null; // paketin içi gösterilirken kutu ikinci kez durmasın
    return h('section.mododa.elle', { role: 'status', 'data-k': 'ellekutu' },
      H.found.length > 0 && [h('h3', {}, t`İndirdiğin dosya bulundu`), H.found.map((f) => row(f, M))],
      H.waiting && h('div.elbekle', {}, h('div', {}, h('b', {}, H.found.length ? t`Başka dosya da indirebilirsin` : t`CurseForge'dan indirmeni bekliyorum`),
        h('p.kucuk.soluk', {}, H.want === 'mod' ? bold(t`Sitede modu aç, **${nameOf(M.type)} ${M.mc ?? ''}** dosyasını indir.`) : t`Sitede beğendiğini aç ve indir.`, ' ', t`İnince burada görünür. Yalnızca İndirilenler klasörüne yeni gelen dosyalara bakılır.`)),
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
  /** CurseForge paketinin Modrinth'te bulunamayan modları; her biri sitede kendi sayfasında açılır. */
  function packRest(M) {
    const rest = M.pack?.rest ?? [], n = rest.length;
    if (!n) return null;
    return h('details.uyari.paketkalan', { 'data-k': 'paketkalan', open: n <= 8 }, h('summary', {}, t`Paketten ${n} dosya eksik`), h('p.kucuk', {}, t`Bunlar Modrinth'te bulunamadı. Aç'a bas, sitede dosyayı indir; Nearlan bulup ekler. Hepsi eklenmeden oyun açılmayabilir.`),
      h('ul.modliste', {}, rest.map((x) => h('li', { 'data-k': 'kalan-' + x.slug }, h('span.doldur', {}, x.title), btn(t`Aç`, () => page(x), { cls: 'kucuk', busy: 'elleBekle', 'data-k': 'kalanac-' + x.slug })))),
      h('div.satir', {}, btn(t`Bu listeyi kapat`, () => act('cfKalanGec'), { cls: 'yazi kucuk', 'data-k': 'kalangec' })));
  }
  /** Odanın listesinde olup Modrinth'te bulunmayanlar. Bu bilgisayarda olanlar sorulmaz. */
  function roomRest(L, M) {
    const here = new Set([...M.foreign, ...M.hand.filter((x) => x.on).map((x) => x.file)].map((x) => x.toLowerCase())), rest = L.other.filter((x) => !here.has(x.toLowerCase()));
    return rest.length > 0 && h('div.uyari', {}, h('p.kucuk', {}, t`Bunlar Modrinth'te yok, kendiliğinden inmez. Modları olan arkadaşın Sohbet'ten gönderebilir ya da CurseForge'dan kendin indirirsin, Nearlan ekler:`),
      h('ul.modliste', {}, rest.map((x) => h('li', { 'data-k': 'eksik-' + x }, h('span.doldur', {}, x), btn(t`CurseForge'da ara`, () => open(searchName(x), 'mod'), { cls: 'kucuk', 'data-k': 'eksikara-' + x })))));
  }
  return { open, button, more, hint, box, list, roomRest, packRest };
}
