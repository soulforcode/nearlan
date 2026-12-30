// Çökme doktorunun ekran parçaları: neden çöktü, ne yapabilirsin, hangi mod kapatılsın? "Oyunum takılıyor" penceresi de burada.
import { locale, t } from './i18n.js';

export function createCrash({ h, btn, act, say, nf, bold, getV, searchMod, byHand, addMod, openPane, closePane, ask, confirmed, confirmRow }) {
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
  /** Kısa açıklama, kalın yerler ** ile; server: çöken, Nearlan'ın çalıştırdığı sunucuysa. */
  function why(c, server = false) {
    const [x] = c.suspects, name = x?.title;
    if (c.kind === 'bellek') return server ? t`Sunucunun belleği yetmedi. Sunucuya daha çok RAM ver, modları azalt ya da sunucuyu daha güçlü bilgisayarı olan biri açsın.` : c.why === 'pc' ? t`Bilgisayarın belleği doldu, oyuna yer kalmadı.` : t`Minecraft'a ayrılan bellek yetmedi.`;
    if (c.kind === 'ekran') return c.why === 'acilmadi' ? t`Oyun ekran kartını kullanamadı. Sürücüsü kurulu değil ya da çok eski.` : c.why === 'vram' ? t`Ekran kartının belleği doldu.` : c.flywheel ? t`Create modunun hızlı çizimi ekran kartı sürücüsünü çökertti.` : t`Ekran kartı sürücüsü hata verdi.`;
    if (c.kind === 'ayar') return t`**${c.cfg.file}** adlı ayar dosyası bozulmuş.`;
    if (c.kind === 'program') return t`**${c.guest}** oyunun üstüne kendi ekranını çizerken onu çökertti.`;
    if (c.kind === 'disk') return t`Diskte yer kalmadı.`;
    if (c.kind === 'java') return name ? t`**${name}** daha yeni bir Java istiyor. Modu kapat ya da Minecraft sürümünü yükselt.` : t`Bir mod daha yeni bir Java istiyor. Modları güncelle ya da Minecraft sürümünü yükselt.`;
    if (c.kind === 'eksik' && name) return c.needs ? t`**${name}** çalışmak için **${c.needs}** istiyor ama o kurulu değil.` : t`**${name}** için gereken bir mod kurulu değil.`;
    if (c.kind === 'surum' && name) return c.needs ? t`**${name}**, kurulu **${c.needs}** sürümüyle çalışmıyor.` : t`**${name}** diğer modlarla uyuşmuyor.`;
    if (c.kind === 'biyom' && name) return t`Şu modların dünya üretimi birbiriyle çakışıyor: **${c.suspects.map((s) => s.title).join(', ')}**`;
    if (name) return x.sure ? t`Çökmenin nedeni: **${name}**` : t`Büyük olasılıkla neden: **${name}**`;
    return t`Rapor belli bir modu göstermiyor.`;
  }
  const reason = (c, server) => bold(why(c, server));
  const names = { flywheel: () => t`Create'in hızlı çizimi`, shader: () => 'Shader' }, OLD = 180 * 864e5;
  /** En çok üç adım: push(yazı, düğme) ekler, list çizer. */
  function stepList() {
    const out = [], push = (text, button = null) => { if (text && out.length < 3) out.push([text, button]); };
    const doIt = (text, cmd, arg, on, said) => (on ? h('b.kucuk', {}, t`Yapıldı`) : btn(text, async () => { if (await act(cmd, arg)) say(said ?? t`Yapıldı. Minecraft'ı yeniden aç.`); }, { cls: out.length ? '' : 'ana', busy: cmd, 'data-k': `${cmd}-${arg ?? ''}` }));
    const site = (d) => btn(t`Sürücü sayfası`, () => act('surucuSayfasi', d ?? ''), { 'data-k': 'surucu' });
    const list = (key) => (out.length ? h('ol.yapilacak', { 'data-k': key }, out.map(([text, button]) => h('li', {}, text, button))) : null);
    return { out, push, doIt, site, list };
  }
  const day = (at) => new Date(at).toLocaleDateString(locale());
  const some = (l) => (l.length > 6 ? t`${l.slice(0, 6).join(', ')} ve ${l.length - 6} mod daha` : l.join(', '));
  /** Son çalışan listeye dönülünce ne değişecek? Onaylanmadan bir şey yapılmaz. */
  const backRow = (g) => confirmed('cokmedon') && confirmRow([g.gone.length > 0 && t`Kapanacak: ${some(g.gone)}.`, g.back.length > 0 && t`Geri gelecek: ${some(g.back)}.`, g.change.length > 0 && t`Eski sürümüne dönecek: ${some(g.change)}.`, g.lost.length > 0 && t`Dosyası silindiği için geri gelmeyecek: ${some(g.lost)}.`, g.gone.length > 0 && t`Kapanan modların eşyaları, o modlarla açtığın dünyalardan kaybolabilir.`, t`Sunucu dünyan varsa önce yedeklenir.`].filter(Boolean).join(' '), async () => { if (await act('cokmeDon', undefined, 'mod')) say(t`Eski düzene dönüldü. Minecraft'ı yeniden aç.`); });
  function steps(c, server = false) {
    const H = c.help ?? {}, { out, push, doIt, site, list } = stepList(), g = c.good;
    if (g) push(t`Oyun en son ${day(g.at)} günü sorunsuz çalıştı. Modlarını o güne döndür.`, btn(t`O düzene dön`, () => ask('cokmedon'), { cls: c.suspects.length ? '' : 'ana', busy: 'mod', disabled: Boolean(getV().mods.busy), 'data-k': 'cokmedon' }));
    const draw = () => { for (const x of H.switches ?? []) push(x.id === 'flywheel' ? t`Create'in hızlı çizimini kapat. Create çalışmaya devam eder, büyük makinelerde FPS biraz düşebilir.` : t`Shader'ı kapatıp dene.`, doIt(t`Bunu kapat`, 'cokmeOzellik', x.id, x.on)); };
    if (c.kind !== 'bellek') draw();
    if (c.kind === 'ekran' && c.why !== 'vram') {
      const d = H.driver, age = d?.at ? Date.now() - d.at : null, when = d?.at && day(d.at);
      push(age !== null && age < OLD / 2 && c.why === 'surucu' ? t`Sürücün yeni görünüyor (${when}). Çökme sürerse bir önceki sürümünü kur.` : age > OLD ? t`Ekran kartı sürücünü güncelle, seninki ${when} tarihli. Sonra bilgisayarı yeniden başlat.` : t`Ekran kartı sürücünü güncelle, sonra bilgisayarı yeniden başlat.`, site(c.gpu ?? d?.maker));
    }
    if (c.kind === 'ekran' && c.why === 'vram') push(t`Doku paketlerini kapat ve görüş uzaklığını düşür.`);
    if (c.kind === 'bellek' && !server) {
      const m = H.memory;
      if (c.why === 'pc') push(t`Tarayıcı gibi açık programları kapat. Sunucu da bu bilgisayardaysa onu başka biri açsın.`);
      if (m) push(t`Oyunun belleğini ${m.gb} GB yap.`, m.own ? doIt(t`${m.gb} GB yap`, 'cokmeBellek', undefined, m.done) : h('span.kucuk', {}, t`Launcher'da bu kurulumun Java ayarına -Xmx${m.gb}G yaz.`));
      draw();
      if (c.why !== 'pc') push(t`Görüş uzaklığını düşür, ağır modları kapat.`);
    }
    if (c.kind === 'program') push(t`${c.guest} programını ya da onun oyun içi ekranını kapat, sonra oyunu yeniden aç.`);
    if (c.kind === 'disk') push(t`Kullanmadığın dosyaları silip yer aç, sonra yeniden dene.`);
    if (c.kind === 'ayar' && !server) push(c.cfg.rel ? t`Dosyayı kenara al. Mod yenisini kendisi yazar, yalnız o modun ayarları sıfırlanır.` : t`Dünyanın eski bir yedeğine dön ya da dosyayı dünyanın serverconfig klasöründen sil.`, c.cfg.rel && doIt(t`Kenara al`, 'cokmeAyar', undefined, c.cfg.done));
    if (c.place) push(t`Çökme şu noktadaki ${c.place.what} yüzünden oldu: ${c.place.x}, ${c.place.y}, ${c.place.z}. Dünya yine açılmazsa daha eski bir yedeğe dön.`);
    if (c.kind === 'surum') push(t`Modlarını güncelle. Düzelmezse aşağıdaki modu kapat.`);
    if (c.kind === 'bilinmiyor') push(c.recent?.length ? t`Son eklediğin modları birer birer kapatıp dene.` : !g && t`Modlarını güncelle, sonra yeniden dene.`);
    return [list(server ? 'mcadim' : 'cokmeadim'), g && backRow(g)];
  }
  // ---- "Oyunum takılıyor" ----
  const openSlow = () => { openPane(slowPane); act('takilmaBak'); };
  function slowPane() {
    const V = getV(), s = V.crash?.slow, { out, push, doIt, site, list } = stepList(), old = s?.driver?.at && Date.now() - s.driver.at > OLD;
    if (s) {
      if (s.full) push(t`Bilgisayarda boş bellek az. Tarayıcı gibi açık programları kapat.`);
      if (s.strain) push(t`Sunucu da bu bilgisayarda ve onu zorluyor. Bilgisayarı daha güçlü biri açarsa oyunun rahatlar.`);
      if (s.memory) push(t`Oyunun belleğini ${s.memory.gb} GB yap.`, doIt(t`${s.memory.gb} GB yap`, 'cokmeBellek', undefined, s.memory.done));
      if (s.boost) push(t`${s.boost.title} modunu ekle. Görüntüyü bozmadan FPS'i artırır.`, V.mods.mods.some((m) => m.project === s.boost.project) ? h('b.kucuk', {}, t`Eklendi`) : btn(t`Ekle`, () => addMod(s.boost), { cls: out.length ? '' : 'ana', busy: 'mod', disabled: Boolean(V.mods.busy), 'data-k': 'takilmaekle' }));
      if (s.far) push(t`Oyunun ayarlarında görüş uzaklığını ${s.far.now} yerine ${s.far.to} yap.`);
      for (const x of s.switches) push(t`Shader'ı kapatıp dene.`, doIt(t`Bunu kapat`, 'cokmeOzellik', x.id, x.on));
      if (old) push(t`Ekran kartı sürücünü güncelle, seninki ${day(s.driver.at)} tarihli. Sonra bilgisayarı yeniden başlat.`, site(s.driver.maker));
    }
    return [h('header', {}, h('h2', { id: 'pencere-baslik' }, t`Oyunum takılıyor`), h('p.kucuk.soluk', {}, t`Oyun açık ve takılırken bakarsan sonuç daha doğru olur.`)),
      !s ? h('p.soluk', { role: 'status' }, t`Bilgiler alınıyor…`) : list('takilmaadim') ?? h('p', { role: 'status' }, t`Bu bilgisayarda belirgin bir neden bulamadım. Oyun takılırken bir kez daha bak.`),
      s && h('p.kucuk.soluk', {}, t`Yalnız yaratıklar ve bloklar geç tepki veriyorsa takılan sunucudur, bu adımlar onu hızlandırmaz.`),
      h('div.satir.sar.sonda', {}, btn(t`Yeniden bak`, () => act('takilmaBak'), { cls: 'yazi', busy: 'takilmaBak', 'data-k': 'takilmabak' }), btn(t`Kapat`, closePane, { 'data-k': 'pencere-kapat' }))];
  }
  /** Ekranın üstünde çıkan kart. */
  function card() {
    const V = getV(), c = V.crash?.last;
    if (!c) return null;
    const list = [...c.suspects, ...c.recent ?? []], busy = Boolean(V.mods.busy), full = allIn(c.lost), done = full || c.back || list.some((x) => x.off) || c.cfg?.done || c.help?.memory?.done || c.help?.switches?.some((x) => x.on), talk = V.session?.stage === 'odada' && V.session.room?.level >= 5;
    return h('section.uyari.cokme', { role: 'alert', 'data-k': 'cokme' }, h('h3', {}, t`Minecraft çöktü`), h('p', {}, reason(c)), c.back ? h('p', { role: 'status' }, h('b', {}, t`Modların son sorunsuz düzene döndü.`)) : steps(c),
      !c.back && c.lost && lost(c.lost, { key: 'cokmeeksik', cmd: 'cokmeEksik', again: 'cokmeEksikYine', done: t`Eksikler tamamlandı. Minecraft açıksa kapatıp yeniden aç.`, busy: 'mod' }),
      list.length > 0 && !full && !c.back && h('ul.modliste', {}, list.map((x) => h('li', { 'data-k': 'supheli-' + x.file },
        h('span.doldur', {}, x.title, !x.off && x.users.length > 0 && h('span.kucuk', {}, ' ', t`(onsuz çalışmayanlar da kapanır: ${x.users.join(', ')})`)),
        x.off ? h('b.kucuk', {}, t`Kapatıldı`) : btn(t`Bu modu kapat`, async () => { if (await act('cokmeModKapat', x.file, 'mod')) say(t`${x.title} kapatıldı. Minecraft'ı yeniden aç.`); }, { cls: canAdd(c) || !c.suspects.length ? '' : 'ana', busy: 'mod', disabled: busy, 'data-k': 'cokmekapat' })))),
      done && h('p.kucuk', {}, t`Minecraft'ı yeniden aç. Yine çökerse Nearlan yeni rapora da bakar; kapattıklarını Modlar bölümünden geri açabilirsin.`),
      c.error && h('p.kucuk.yol', {}, c.error),
      h('div.satir.sar', {}, c.kind === 'eksik' && c.needs && !c.lost && !done && btn(t`${c.needs} modunu ara`, () => searchMod(c.needs), { 'data-k': 'cokmeara' }), btn(t`Raporu göster`, () => act('cokmeRapor'), { 'data-k': 'cokmerapor' }), talk && btn(t`Odaya sor`, async () => { if (await act('sohbet', t`Oyunum çöktü. ${why(c).replaceAll('**', '')}`)) say(t`Sohbete yazıldı.`); }, { title: t`Çökmenin nedeni sohbete yazılır, rapor gönderilmez.`, busy: 'sohbet', 'data-k': 'cokmesor' }), btn(done ? t`Tamam` : t`Yok say`, () => act('cokmeGizle'), { cls: 'yazi', 'data-k': 'cokmegizle' })));
  }
  /** Modlar bölümünde: kapatılmış olanlar geri açılabilir. */
  function offList() {
    const V = getV(), off = V.crash?.off ?? [];
    if (!off.length) return null;
    return h('div.mododa', { 'data-k': 'kapalilar' }, h('h3', {}, t`Çöktüğü için kapattıkların`),
      h('ul.modliste', {}, off.map((o) => h('li', { 'data-k': 'kapali-' + o.id }, h('span.doldur', {}, names[o.tweak]?.() ?? o.title), btn(t`Geri aç`, async () => { if (await act('cokmeModAc', o.id, 'mod')) say(t`${names[o.tweak]?.() ?? o.title} yeniden açıldı.`); }, { busy: 'mod', disabled: Boolean(V.mods.busy), 'data-k': 'geriac' }), btn('✕', () => act('cokmeUnut', o.id), { cls: 'yazi kucuk', title: t`Listeden çıkar`, 'aria-label': t`Listeden çıkar` })))));
  }
  return { card, missing, lost, allIn, canAdd, offList, reason, steps, openSlow };
}
