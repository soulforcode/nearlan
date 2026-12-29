// Mod taramasının ekran parçaları: her modun yanındaki etiket, kuşkulu dosyada sorulan soru ve çakışma uyarıları.
import { t } from './i18n.js';
import { icon } from './icons.js';

export function createModGuard({ h, btn, act, say, getV }) {
  const about = () => ({
    safe: ['iyi', 'Safe', t`500 binden çok indirilmiş, bilinen bir mod. Bu yüzden taranmaz.`],
    temiz: ['iyi', 'Undetected', t`Nearlan dosyanın içine baktı, bilinen bir zararlı yazılım izi bulmadı. Bu yine de kesin güvence değildir.`],
    supheli: ['orta', t`Şüpheli`, t`Dosyada zararlı modlarda da görülen şeyler var.`],
    zararli: ['kotu', t`Zararlı`, t`Dosyada zararlı yazılım izi var.`],
    yok: ['sonuk', t`Taranamadı`, t`Dosya okunamadığı için içine bakılamadı.`],
    bekler: ['sonuk', t`İnince taranır`, t`500 binden az indirilmiş. Kurulmadan önce dosyanın içine bakılır.`],
  });
  /** x: taramanın sonucu ya da null. ahead: daha inmemiş modda "inince taranır" yazılsın mı? */
  function badge(x, ahead = false) {
    if (!x && !ahead) return null;
    const [cls, text, title] = about()[x?.k ?? 'bekler'] ?? about().yok;
    return h('span.tarama', { class: cls, title: [title, ...(x?.why ?? []).map(reason)].join(' ') }, cls !== 'sonuk' && icon('kalkan', 13), text);
  }
  const reason = (k) => ({
    bilinen: t`Daha önce yakalanmış bir Minecraft zararlısının izi var.`, gizliIndirme: t`Gizlenmiş bir adresten program indirip çalıştırıyor.`, koruma: t`Windows'un virüs korumasını kapatmaya çalışıyor.`, calma: t`Kayıtlı parolaların, hesapların ya da cüzdanların durduğu dosyalara bakıyor.`, jeton: t`Minecraft oturumunu dışarı yollayabilir.`,
    webhook: t`Bir Discord ya da Telegram adresine kendiliğinden mesaj yolluyor.`, gizli: t`İçinde gizlenmiş bir internet adresi var.`, uzaktan: t`İnternetten ek program indirip çalıştırabiliyor.`, komut: t`Windows'ta komut çalıştırıyor.`, baslangic: t`Bilgisayar açılınca kendiliğinden başlamaya çalışıyor.`, dosya: t`İçinde Windows'ta çalışan bir dosya var.`,
  })[k] ?? '';
  const findings = (list, key) => h('ul.modliste', {}, list.map((x) => h('li', { 'data-k': `${key}-${x.title}` }, h('div.doldur', {}, h('b', {}, x.title), ' ', badge({ k: x.k, why: [] }), h('ul.nedenler', {}, x.why.map((w) => h('li.kucuk', {}, reason(w))))))));
  /** Kurulum bunun cevabını bekler; başka bir şeyin arkasında kalmasın diye her sayfada açılır. */
  function pane() {
    const d = getV().mods.doubt;
    if (!d) return null;
    return [h('header', {}, h('h2', { id: 'pencere-baslik' }, d.bad ? t`Zararlı mod engellendi` : d.list.length > 1 ? t`Bu modlar şüpheli görünüyor` : t`Bu mod şüpheli görünüyor`),
      h('p.soluk', {}, d.bad ? t`Dosya kurulmadı ve silindi. Modun adını arkadaşlarına da söyle, başka bir yerden indirip kurma.` : t`Bunu yapan iyi modlar da var, o yüzden kararı sen ver. Yapımcısını tanımıyorsan kurma.`)),
      findings(d.list, 'kusku'),
      h('div.satir.sar.sonda', {}, d.bad ? btn(t`Tamam`, () => act('modKusku', false), { cls: 'ana', autofocus: true, 'data-k': 'kusku-tamam' })
        : [btn(t`Yine de kur`, () => act('modKusku', true), { cls: 'yazi', 'data-k': 'kusku-kur' }), btn(t`Kurma`, () => act('modKusku', false), { cls: 'ana', autofocus: true, 'data-k': 'kusku-kurma' })])];
  }
  /** Zaten kurulu olup iz bulunanlar. Kendiliğinden dokunulmaz. */
  function danger() {
    const M = getV().mods, list = M.danger ?? [], off = Boolean(M.busy);
    if (!list.length) return null;
    const bad = list.some((x) => x.k === 'zararli');
    return h('section.uyari', { class: bad ? 'hata' : '', role: 'alert', 'data-k': 'tehlike' }, h('h3', {}, bad ? t`Kurulu modlarında zararlı yazılım izi var` : t`Kurulu modlarında şüpheli dosya var`),
      bad && h('p.kucuk', {}, t`Modu hemen kapat, Minecraft'ı açma. Oyunu bu modla açtıysan bilgisayarını virüs programıyla tara ve parolalarını değiştir.`),
      h('ul.modliste', {}, list.map((x) => h('li', { 'data-k': 'tehlike-' + x.file }, h('div.doldur', {}, h('b', {}, x.title), h('ul.nedenler', {}, x.why.map((w) => h('li.kucuk', {}, reason(w))))),
        x.k === 'supheli' && btn(t`Güveniyorum`, () => act('modGuven', x.sha512), { cls: 'yazi', disabled: off, 'data-k': 'tguven-' + x.file }),
        btn(t`${x.title} modunu kapat`, async () => { if (await act('modTehlikeKapat', x.file, 'mod')) say(t`${x.title} kapatıldı.`); }, { cls: 'ana', disabled: off, busy: 'mod', 'data-k': 'tkapat-' + x.file })))));
  }
  // ---- çakışma ----
  function clash(c) {
    const [a, b] = c.mods.map((m) => m.title);
    return { ayni: t`${a} ile ${b} aynı işi yapar, birlikte oyun açılmayabilir. Birini seç.`, istemiyor: t`${a} yapımcısı, ${b} ile birlikte çalışmadığını söylüyor.`, bellek: t`${a} ile ${b} birlikteyken sunucunun belleği dolup taşabiliyor.`, portal: t`${a} bu sürümde End çıkışındaki oyuncuyu sunucudan düşürebiliyor.` }[c.why] ?? '';
  }
  /** Kurulmadan önce, açılan pencerede. */
  const before = (list) => list?.length > 0 && h('div.uyari', { role: 'alert', 'data-k': 'cakismaonce' }, h('b', {}, t`Sorun çıkabilir`), list.map((c) => h('p.kucuk', {}, clash(c))));
  /** Kurulu modlar arasında. */
  function clashes() {
    const l = getV().clashes ?? [], off = Boolean(getV().mods.busy);
    if (!l.length) return null;
    return h('section.uyari', { 'data-k': 'cakismalar' }, h('h3', {}, t`Birbiriyle sorun çıkaran modlar`), l.map((c) => h('div.bolum', { 'data-k': 'cakisma-' + c.key }, h('p', {}, clash(c)),
      h('div.satir.sar', {}, c.mods.filter((m) => m.file).map((m) => btn(t`${m.title} modunu kapat`, async () => { if (await act('modKapat', m.file, 'mod')) say(t`${m.title} kapatıldı.`); }, { disabled: off, busy: 'mod', 'data-k': 'ckapat-' + m.file })), btn(t`Yok say`, () => act('cakismaSus', c.key), { cls: 'yazi', 'data-k': 'csus-' + c.key })))));
  }
  return { badge, pane, danger, before, clashes };
}
