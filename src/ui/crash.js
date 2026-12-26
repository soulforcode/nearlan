// Çökme doktorunun ekran parçaları: neden çöktü, hangi mod kapatılsın?
import { t } from './i18n.js';

export function createCrash({ h, btn, act, say, nf, bold, getV, searchMod, byHand }) {
  /** Eksik modlar: bulunan tek tıkla kurulur, bulunamayan açıkça söylenir. */
  function lost(items, { key, cmd, again, done, busy }) {
    const ready = items.filter((x) => x.state === 'var' && !x.on), off = busy === 'mod' && Boolean(getV().mods.busy);
    const how = (x) => ({ araniyor: t`Aranıyor…`, var: x.size > 0 && t`Modrinth'te bulundu, ${nf(Math.max(1, Math.round(x.size / 1048576)))} MB`, yok: t`Bu mod eksik ama indiremiyorum: Modrinth'te sana uyan dosyası yok.`, hata: t`Şu an bakılamadı. İnternetini kontrol et.` }[x.state]);
    return [h('ul.modliste', { role: 'status', 'data-k': key }, items.map((x) => h('li', { 'data-k': `${key}-${x.id}` },
      h('span.doldur', {}, h('b', {}, x.title ?? x.id), x.by.length > 0 && h('span.kucuk', {}, ' ', t`(isteyen: ${x.by.join(', ')})`), !x.on && [h('br'), h('span.kucuk', {}, how(x))]),
      x.on ? h('b.kucuk', {}, t`Eklendi`) : x.state === 'yok' && btn(t`CurseForge'da ara`, () => byHand(x.id.replace(/[-_]+/g, ' ')), { cls: 'kucuk', title: t`CurseForge tarayıcında açılır, indirdiğin modu Nearlan bulur.`, 'data-k': `${key}-cf-${x.id}` })))),
    (ready.length > 0 || items.some((x) => x.state === 'hata')) && h('div.satir.sar', {},
      ready.length > 0 && btn(ready.length === 1 ? t`${ready[0].title} modunu indir ve kur` : t`Eksik ${ready.length} modu indir ve kur`, async () => { if (await act(cmd, undefined, busy)) say(done); }, { cls: 'ana', busy, disabled: off, 'data-k': `${key}-kur` }),
      items.some((x) => x.state === 'hata') && btn(t`Yeniden dene`, () => act(again), { 'data-k': `${key}-yine` }))];
  }
  const allIn = (items) => items?.length > 0 && items.every((x) => x.on);
  const canAdd = (c) => c.lost?.some((x) => x.state === 'var') === true;
  /** Oyun daha açılmadan: kurulu modların istediği ama olmayanlar. */
  function missing() {
    const V = getV(), items = V.modCheck ?? [];
    if (!items.length || V.crash?.last?.lost) return null;
    return h('section.uyari.cokme', { 'data-k': 'eksikler' }, h('h3', {}, t`Eksik mod var`), h('p', {}, t`Modlarından bazıları bunları da istiyor. Tamamlamazsan oyun açılmayabilir.`),
      lost(items, { key: 'eksik', cmd: 'eksikKur', again: 'eksikYine', done: t`Eksikler tamamlandı. Minecraft açıksa kapatıp yeniden aç.`, busy: 'mod' }),
      h('div.satir', {}, btn(t`Yok say`, () => act('eksikGizle'), { cls: 'yazi', 'data-k': 'eksikgizle' })));
  }
  /** Kısa açıklama; server: çöken, Nearlan'ın çalıştırdığı sunucuysa. */
  function reason(c, server = false) {
    const [x] = c.suspects, name = x?.title;
    if (c.kind === 'bellek') return server ? t`Sunucunun belleği yetmedi. Sunucuya daha çok RAM ver, modları azalt ya da sunucuyu daha güçlü bilgisayarı olan biri açsın.` : t`Minecraft'ın belleği yetmedi. Launcher'da bu kurulumun ayarlarındaki -Xmx değerini büyüt (örneğin -Xmx6G) ya da ağır modları ve shader'ı kapat.`;
    if (c.kind === 'ekran') return t`Ekran kartı sürücüsü hata verdi. Sürücünü üreticisinin sitesinden güncelle, shader kullanıyorsan kapatıp dene.`;
    if (c.kind === 'java') return name ? bold(t`**${name}** daha yeni bir Java istiyor. Modu kapat ya da Minecraft sürümünü yükselt.`) : t`Bir mod daha yeni bir Java istiyor. Modları güncelle ya da Minecraft sürümünü yükselt.`;
    if (c.kind === 'eksik' && name) return bold(c.needs ? t`**${name}** çalışmak için **${c.needs}** istiyor ama o kurulu değil.` : t`**${name}** için gereken bir mod kurulu değil.`);
    if (c.kind === 'surum' && name) return bold(c.needs ? t`**${name}**, kurulu **${c.needs}** sürümüyle çalışmıyor.` : t`**${name}** diğer modlarla uyuşmuyor.`);
    if (c.kind === 'biyom' && name) return bold(t`Şu modların dünya üretimi birbiriyle çakışıyor: **${c.suspects.map((s) => s.title).join(', ')}**`);
    if (name) return bold(x.sure ? t`Çökmenin nedeni: **${name}**` : t`Büyük olasılıkla neden: **${name}**`);
    return t`Rapor belli bir modu göstermiyor. Son eklediğin modu kapatıp yeniden dene.`;
  }
  /** Ekranın üstünde çıkan kart. */
  function card() {
    const V = getV(), c = V.crash?.last;
    if (!c) return null;
    const busy = Boolean(V.mods.busy), full = allIn(c.lost), done = full || c.suspects.some((x) => x.off);
    return h('section.uyari.cokme', { role: 'alert', 'data-k': 'cokme' }, h('h3', {}, t`Minecraft çöktü`), h('p', {}, reason(c)),
      c.lost && lost(c.lost, { key: 'cokmeeksik', cmd: 'cokmeEksik', again: 'cokmeEksikYine', done: t`Eksikler tamamlandı. Minecraft açıksa kapatıp yeniden aç.`, busy: 'mod' }),
      c.suspects.length > 0 && !full && h('ul.modliste', {}, c.suspects.map((x) => h('li', { 'data-k': 'supheli-' + x.file },
        h('span.doldur', {}, x.title, !x.off && x.users.length > 0 && h('span.kucuk', {}, ' ', t`(onsuz çalışmayanlar da kapanır: ${x.users.join(', ')})`)),
        x.off ? h('b.kucuk', {}, t`Kapatıldı`) : btn(t`Bu modu kapat`, async () => { if (await act('cokmeModKapat', x.file, 'mod')) say(t`${x.title} kapatıldı. Minecraft'ı yeniden aç.`); }, { cls: canAdd(c) ? '' : 'ana', busy: 'mod', disabled: busy, 'data-k': 'cokmekapat' })))),
      done && h('p.kucuk', {}, t`Minecraft'ı yeniden aç. Yine çökerse Nearlan yeni rapora da bakar; mod suçsuz çıkarsa Modlar bölümünden geri açabilirsin.`),
      c.error && h('p.kucuk.yol', {}, c.error),
      h('div.satir.sar', {}, c.kind === 'eksik' && c.needs && !c.lost && !done && btn(t`${c.needs} modunu ara`, () => searchMod(c.needs), { 'data-k': 'cokmeara' }), btn(t`Raporu göster`, () => act('cokmeRapor'), { 'data-k': 'cokmerapor' }), btn(done ? t`Tamam` : t`Yok say`, () => act('cokmeGizle'), { cls: 'yazi', 'data-k': 'cokmegizle' })));
  }
  /** Modlar bölümünde: kapatılmış olanlar geri açılabilir. */
  function offList() {
    const V = getV(), off = V.crash?.off ?? [];
    if (!off.length) return null;
    return h('div.mododa', { 'data-k': 'kapalilar' }, h('h3', {}, t`Çöktüğü için kapattıkların`),
      h('ul.modliste', {}, off.map((o) => h('li', { 'data-k': 'kapali-' + o.id }, h('span.doldur', {}, o.title), btn(t`Geri aç`, async () => { if (await act('cokmeModAc', o.id, 'mod')) say(t`${o.title} yeniden açıldı.`); }, { busy: 'mod', disabled: Boolean(V.mods.busy), 'data-k': 'geriac' }), btn('✕', () => act('cokmeUnut', o.id), { cls: 'yazi kucuk', title: t`Listeden çıkar`, 'aria-label': t`Listeden çıkar` })))));
  }
  return { card, missing, lost, allIn, canAdd, offList, reason };
}
