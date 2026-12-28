// Depolama sayfası: Nearlan'ın diskte ne tuttuğu ve gereksizlerin temizlenmesi.
import { locale, t } from './i18n.js';

export function createStorage({ h, btn, act, say, nf, getV, brand, goBack, openPage, confirmRow, ask, confirmed }) {
  const size = (b) => (b >= 1e9 ? `${nf(b / 1e9, 1)} GB` : b >= 1e6 ? `${nf(b / 1e6)} MB` : b > 0 ? t`1 MB'tan az` : '0 MB');
  const open = () => { openPage('depolama'); act('depoOlc'); };
  const junk = () => ({ artik: [t`Yarım kalmış yedekler`, t`Bilgisayar ya da program birden kapanınca geride kalan geçici kopyalar.`], modlar: [t`Sunucu klasörlerindeki mod kopyaları`, t`Sunucu açılınca yeniden yerleştirilir.`], inen: [t`İnmiş kurulum dosyaları`, t`Gerekirse yeniden iner.`], gecici: [t`Eski günlükler ve geçici dosyalar`, t`Artık kullanılmıyor.`], onbellek: [t`Mod resimlerinin önbelleği`, t`Mod sayfası açılınca yeniden iner.`] });
  /** Silmeden önceki ve sonraki toplamdan ne kadar yer açıldığı söylenir. */
  async function clean(name, arg, key) {
    const was = getV().storage.data?.total ?? 0, r = await act(name, arg, key);
    if (r?.total !== undefined) say(was > r.total ? t`${size(was - r.total)} yer açıldı.` : t`Temizlendi.`);
  }
  function screen() {
    const { busy, data: d } = getV().storage, one = (k) => clean('depoTemizle', k, 'depo-' + k), part = (n) => ({ width: `${(100 * n) / Math.max(1, d.total)}%` });
    const waste = d?.junk.reduce((n, x) => n + x.n, 0) ?? 0, worldSum = d?.worlds.reduce((n, w) => n + w.n, 0) ?? 0;
    return [h('header.ust', {}, brand(), btn(t`← Geri`, goBack, { cls: 'yazi', 'data-k': 'geri' }), h('div.itici')),
      h('div.dep', { 'data-k': 'depolama' }, h('h1', {}, t`Depolama`),
        !d ? h('p.soluk', { role: 'status' }, t`Bakılıyor…`) : [
          h('section.sp-kart', {}, h('div.depust', {}, h('div', {}, h('b.buyukyazi', {}, size(d.total)), h('p.soluk', {}, t`Nearlan'ın kullandığı yer`, d.free !== null && ` · ${t`diskte ${size(d.free)} boş`}`)), btn(busy ? t`Bakılıyor…` : t`Yeniden bak`, () => act('depoOlc'), { cls: 'yazi', disabled: busy, 'data-k': 'depobak' })),
            h('div.depbar', { 'aria-hidden': 'true' }, h('i.d1', { style: part(worldSum) }), h('i.d2', { style: part(d.backups) }), h('i.d3', { style: part(waste) })),
            h('ul.depac', {}, h('li', {}, h('i.d1'), t`Dünyalar`, ' ', h('b', {}, size(worldSum))), h('li', {}, h('i.d2'), t`Yedekler`, ' ', h('b', {}, size(d.backups))), h('li', {}, h('i.d3'), t`Silinebilir`, ' ', h('b', {}, size(waste))), h('li', {}, h('i.d4'), t`Nearlan'ın kendi dosyaları`, ' ', h('b', {}, size(d.needed))))),
          h('section.sp-kart', {}, h('div.satir', {}, h('h3.doldur', {}, t`Güvenle silinebilir`), waste > 0 && btn(t`Hepsini temizle`, () => one('hepsi'), { cls: 'ana', busy: 'depo-hepsi', disabled: busy, 'data-k': 'depohepsi' })),
            d.junk.length ? d.junk.map((x) => h('div.depsat', { 'data-k': 'depo-' + x.k }, h('span', {}, h('b', {}, junk()[x.k][0]), h('br'), h('span.kucuk.soluk', {}, junk()[x.k][1])), h('span', {}, size(x.n)), btn(t`Temizle`, () => one(x.k), { busy: 'depo-' + x.k, disabled: busy, 'data-k': 'depot-' + x.k }))) : h('p.soluk', {}, t`Silinecek bir şey yok.`)),
          h('section.sp-kart', {}, h('h3', {}, t`Dünyalar`), d.worlds.length ? d.worlds.map((w) => {
            const name = w.name ?? t`Adı bilinmeyen dünya`, locked = w.current || w.held;
            return h('div.depsat', { 'data-k': 'depod-' + w.id }, h('span', {}, h('b', {}, name), h('br'), h('span.kucuk.soluk', {}, [w.current ? t`odanın dünyası` : w.at ? t`son kayıt ${new Date(w.at).toLocaleDateString(locale(), { dateStyle: 'medium' })}` : null, w.snaps > 0 && t`${w.snaps} yedek`].filter(Boolean).join(' · '))), h('span', {}, size(w.n)),
              h('span.satir', {}, (w.old > 0 || w.snaps > 2) && !w.held && !confirmed('depoe-' + w.id) && btn(t`Eskileri sil`, () => ask('depoe-' + w.id), { cls: 'yazi', disabled: busy, 'data-k': 'depoe-' + w.id }), locked ? h('span.kucuk.soluk', {}, w.held && !w.current ? t`kaydı bitmedi, silinmez` : t`kullanılıyor, silinmez`) : !confirmed('depos-' + w.id) && btn(t`Sil`, () => ask('depos-' + w.id), { cls: 'yazi sp-tehlike', disabled: busy, 'data-k': 'depos-' + w.id })),
              confirmed('depoe-' + w.id) && confirmRow(t`${name} dünyasının eski sürümleri ve son ikisi dışındaki yedekleri silinecek. Dünyanın şimdiki hâli kalır.`, () => clean('depoEski', w.id, 'depoe')),
              confirmed('depos-' + w.id) && confirmRow(w.here ? t`${name} dünyasının Nearlan'daki kopyaları ve yedekleri silinecek, geri gelmez. Minecraft'taki dünya durur.` : t`Dikkat: bu, ${name} dünyasının bu bilgisayardaki son kopyası. Silersen dünya tamamen gider ve geri gelmez.`, () => clean('depoSil', w.id, 'depos')));
          }) : h('p.soluk', {}, t`Henüz dünya yok.`), h('p.kucuk.soluk', {}, t`Oynadığın dünya buradan silinemez. Minecraft'ın kendi dünya klasörüne de dokunulmaz.`))])];
  }
  return { screen, open };
}
