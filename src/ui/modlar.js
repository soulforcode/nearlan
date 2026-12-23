// "Minecraft için Modlar" ekranı. Yalnızca Minecraft içindir; diğer oyunlarda oda aynen çalışır.
import { locale, t, tr } from './dil.js';

const LOADERS = [['fabric', 'Fabric'], ['neoforge', 'NeoForge'], ['forge', 'Forge']];
const nameOf = (t) => LOADERS.find(([k]) => k === t)?.[1] ?? 'Fabric';
/** Odada "forge-47.4.32" gibi gelir; yalnız sayıysa Fabric'tir. */
const typeOf = (loader) => /^(neoforge|forge)-/.exec(loader ?? '')?.[1] ?? 'fabric';
const st = { q: '', hits: null, total: 0, searching: false, seq: 0, preview: null, ask: null, more: false };

/** Ortak yardımcıları arayuz.js verir; böylece ekran parçaları tek yerde kalır. */
export function createMods({ h, btn, act, say, nf, select, brand, bold, langPicker, getV, render, goBack }) {
  let timer = null;
  const compact = (n) => new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n);

  async function find({ more = false } = {}) {
    const seq = ++st.seq; // sürümü ana süreç bilir; buradaki durum birkaç an geriden gelebilir
    st.searching = true;
    render();
    const r = await window.nearlan.yap('modAra', { query: st.q.trim(), offset: more ? st.hits.length : 0 });
    if (seq !== st.seq) return;
    st.searching = false;
    if (r.error) say(tr(r.error));
    else { st.hits = more ? [...st.hits, ...r.value.hits] : r.value.hits; st.total = r.value.total; }
    st.hits ??= [];
    render();
  }
  async function open() { if (await act('modAc')) find(); }
  async function changeVersion(mc, type = getV().mods.type, force = false) {
    st.ask = null;
    const M = getV().mods, same = mc === M.mc && type === M.type;
    const r = await act('modSurum', { mc, type, force }, 'mod');
    if (r?.missing) { st.ask = { mc: r.mc, type, missing: r.missing }; render(); } else if (r) { say(same ? t`Modlar güncel.` : t`${nameOf(type)}, Minecraft ${r.mc} seçildi.`); if (!same) find(); }
  }

  function roomCard(S, M) {
    const R = S.room, L = R?.mods;
    if (!R) return null;
    const share = (text, cls) => btn(text, async () => { if (await act('modPaylas', true)) say(t`Listen odayla paylaşıldı.`); }, { cls, busy: 'modPaylas', disabled: !M.key || Boolean(M.busy), 'data-k': 'modpaylas' });
    if (!L) {
      return h('section.mododa', {}, h('h3', {}, t`Odadakilerle aynı modlar`),
        h('p.kucuk.soluk', {}, M.key ? t`Listeni paylaş; arkadaşların tek tıkla aynı modları kursun.` : t`Önce mod ekle ya da arkadaşının listesini paylaşmasını bekle.`),
        M.key && h('div.satir', {}, share(t`Listemi odayla paylaş`, 'ana')));
    }
    const mine = L.by === S.self, same = M.key === L.key;
    const behind = R.members.filter((m) => m.online && !m.mods && m.id !== S.self).map((m) => m.name);
    const p = st.preview?.key === L.key ? st.preview : null;
    const line = (t, l) => l.length > 0 && h('p.kucuk', {}, h('b', {}, `${t} (${l.length}): `), l.join(', '));
    return h('section.mododa', {}, h('h3', {}, mine ? t`Listen odada paylaşılıyor` : t`${L.byName} mod listesini paylaştı`),
      h('p.kucuk.soluk', {}, t`Minecraft ${L.mc}, ${nameOf(typeOf(L.loader))}, ${L.mods.length} mod`),
      same ? h('p.kucuk.iyi', { role: 'status' }, behind.length ? t`Senin modların listeyle aynı. Henüz eşitlemeyen: ${behind.join(', ')}` : t`Odadaki herkesin modları aynı.`)
        : p ? h('div.adim', {}, line(t`Kurulacak`, p.add), line(t`Sürümü değişecek`, p.change), line(t`Listenden çıkacak`, p.drop),
          p.mc !== M.mc && h('p.kucuk', {}, t`Minecraft sürümün ${p.mc} olacak.`),
          p.type !== M.type && h('p.kucuk', {}, t`Mod yükleyicin ${nameOf(p.type)} olacak.`),
          p.type !== 'fabric' && h('p.kucuk.soluk', {}, t`${nameOf(p.type)} sende yoksa resmî kurulum programı arka planda çalıştırılır; 1-2 dakika sürebilir.`),
          h('div.satir.sar', {}, btn(p.mb ? t`İndir ve eşitle (${nf(p.mb, 1)} MB)` : t`Eşitle`, async () => { if (await act('modEsitle', p.key, 'mod')) { st.preview = null; say(t`Modların odayla aynı.`); find(); } }, { cls: 'ana', busy: 'mod', disabled: Boolean(M.busy), 'data-k': 'modesitle' }),
            btn(t`Vazgeç`, () => { st.preview = null; render(); })))
          : h('div.satir', {}, btn(t`Farkları gör`, async () => { const r = await act('modOnizle'); if (r) { st.preview = r; render(); } }, { cls: 'ana', busy: 'modOnizle', disabled: Boolean(M.busy), 'data-k': 'modonizle' })),
      L.other.length > 0 && h('div.uyari', {}, h('p.kucuk', {}, t`Bunlar Modrinth'te yok, kendiliğinden inmez. Paylaşan kişiden nereden indirdiğini öğren:`, ' ', h('b', {}, L.other.join(', ')))),
      h('div.satir.sar', {}, !same && M.key && !mine && share(t`Benimkini paylaş`, 'yazi'), (mine || S.owner) && btn(t`Paylaşımı kaldır`, () => act('modPaylas', false), { cls: 'yazi', 'data-k': 'modkaldir' })));
  }

  function myList(M) {
    const off = Boolean(M.busy);
    const main = M.mods.filter((m) => !m.auto), extra = M.mods.filter((m) => m.auto);
    const versions = M.versions ?? (M.mc ? [M.mc] : []);
    return h('section.adim', {}, h('header', {}, h('h2', {}, t`Modların`)),
      h('label.alan', {}, h('span', {}, t`Mod yükleyici`), select(LOADERS, M.type, (t) => changeVersion(M.mc, t), off || !M.versions, 'modtur')),
      h('p.kucuk.soluk', {}, M.type === 'fabric' ? t`Emin değilsen Fabric kalsın. Aradığın mod yoksa diğerlerini dene.` : t`${nameOf(M.type)} ilk modla birlikte kendiliğinden kurulur (1-2 dakika).`),
      versions.length > 0 && h('label.alan', {}, h('span', {}, t`Minecraft sürümü`),
        select(versions.map((v) => [v, M.local.includes(v) ? t`${v} (bilgisayarında var)` : v]), M.mc, (v) => changeVersion(v), off, 'modsurum')),
      M.mc && !M.local.includes(M.mc) && h('p.kucuk.soluk', {}, t`${M.mc} bilgisayarında yok. Sorun değil: Minecraft Launcher ilk açılışta kendisi indirir.`),
      st.ask && h('div.uyari', {}, h('p.kucuk', {}, t`Şu modların ${nameOf(st.ask.type)} ${st.ask.mc} sürümü yok: ${st.ask.missing.join(', ')}. Devam edersen kaldırılırlar.`),
        h('div.satir', {}, btn(t`Yine de geç`, () => changeVersion(st.ask.mc, st.ask.type, true), { cls: 'ana', 'data-k': 'modzorla' }), btn(t`Vazgeç`, () => { st.ask = null; render(); }))),
      off && h('div.bolum', { role: 'status' }, h('p.kucuk.soluk', {}, tr(M.busy.text)), h('progress', { max: 100, value: M.busy.pct, class: M.busy.pct === null ? 'belirsiz' : '' })),
      main.length ? h('ul.modliste', {}, main.map((m) => h('li', { 'data-k': 'kurulu-' + m.project }, h('span.doldur', {}, m.title, h('span.kucuk.soluk', { title: m.number }, ` ${m.number}`)),
        btn(t`Kaldır`, () => act('modSil', m.project, 'mod'), { cls: 'yazi kucuk', disabled: off, 'data-k': 'sil-' + m.project, title: t`${m.title} modunu kaldır` })))) : h('p.soluk', {}, t`Henüz mod yok. Sağdan arayıp ekle.`),
      extra.length > 0 && h('p.kucuk.soluk', {}, t`Birlikte kurulan yardımcılar: ${extra.map((m) => m.title).join(', ')}`),
      M.foreign.length > 0 && h('div.uyari', {}, h('p.kucuk', {}, t`Mod klasöründe Nearlan'ın kurmadığı ${M.foreign.length} dosya var. Bunlara dokunulmaz ama oyun onları da yükler.`),
        h('div.satir', {}, btn(t`Tanınanları listeye al`, async () => { const r = await act('modTara', undefined, 'mod'); if (r) say(r.added ? t`${r.added} mod listeye alındı.` : t`Bu sürüm için tanınan mod bulunamadı.`); }, { disabled: off, 'data-k': 'modtara' }))),
      M.key && h('div.oynama', {}, h('h3', {}, t`Modlarla oynamak için`), h('ol.yapilacak', {},
        h('li', {}, t`Minecraft Launcher açıksa kapatıp yeniden aç.`),
        h('li', {}, bold(M.launcher ? t`Sol alttan **Nearlan** profilini seçip Oyna de.` : t`Sürüm listesinden **${M.versionId}** sürümünü seç.`)),
        h('li', {}, t`Eski dünyanı modlarla açmadan önce kopyasını al; geri dönüş her zaman mümkün olmaz.`))),
      h('div.satir.sar', {}, main.length > 0 && btn(t`Modları güncelle`, () => changeVersion(M.mc), { disabled: off, 'data-k': 'modguncel' }),
        btn(t`Mod klasörünü aç`, () => act('modKlasor'), { 'data-k': 'modklasor', disabled: !M.found }), btn(t`Klasörü değiştir`, () => act('modKlasorSec', undefined, 'mod'), { cls: 'yazi', disabled: off, 'data-k': 'modklasorsec' })),
      h('p.kucuk.soluk.yol', {}, M.dir));
  }

  function browser(M) {
    const have = new Set(M.mods.filter((m) => !m.auto).map((m) => m.project));
    return h('section.adim.arama', {},
      h('label.alan', {}, h('span', {}, t`Mod ara (Modrinth, ${[nameOf(M.type), M.mc].filter(Boolean).join(', ')})`),
        h('input', { type: 'text', maxLength: 80, value: st.q, placeholder: t`Örneğin minimap, voice chat, sodium`, 'data-k': 'modara', spellcheck: false,
          oninput: (e) => { st.q = e.target.value; clearTimeout(timer); timer = setTimeout(find, 350); }, onkeydown: (e) => { if (e.key === 'Enter') { clearTimeout(timer); find(); } } })),
      !st.hits ? h('p.soluk', { role: 'status' }, t`Modlar yükleniyor…`) : !st.hits.length ? h('p.soluk', {}, st.searching ? t`Aranıyor…` : t`Bu aramaya uyan ${nameOf(M.type)} ${M.mc} modu bulunamadı. Başka bir yükleyici ya da Minecraft sürümü dene.`)
        : h('ul.modsonuc', { class: st.searching ? 'bekliyor' : '' }, st.hits.map((m) => h('li', { 'data-k': 'sonuc-' + m.project },
          m.icon ? h('img', { src: m.icon, alt: '', width: 44, height: 44 }) : h('span.simgesiz', { 'aria-hidden': 'true' }, [...m.title][0] ?? ''),
          h('div', {}, h('button.baslik', { type: 'button', onclick: () => act('modSite', { id: m.project }), title: t`Modrinth sayfasını aç` }, m.title), h('p.kucuk.soluk', {}, m.text), h('p.kucuk.soluk', {}, t`${compact(m.downloads)} indirme`)),
          have.has(m.project) ? h('span.kucuk.iyi', {}, t`Kurulu`) : btn(t`Ekle`, async () => { if (await act('modEkle', m.project, 'mod')) say(t`${m.title} kuruldu.`); }, { disabled: Boolean(M.busy) || !M.found, 'data-k': 'ekle-' + m.project, title: t`${m.title} modunu ekle` })))),
      h('div.satir.sar', {}, st.hits && st.hits.length < st.total && st.hits.length > 0 && btn(t`Daha fazla göster`, () => find({ more: true }), { disabled: st.searching, 'data-k': 'moddaha' }),
        btn(t`CurseForge'da ara`, () => act('modSite', { site: 'curseforge', query: st.q.trim() }), { cls: 'yazi', 'data-k': 'modcf' })),
      h('p.kucuk.soluk', {}, t`CurseForge uygulamalara anahtarsız indirme izni vermiyor. Oradan indirdiğin .jar dosyasını mod klasörüne at (${nameOf(M.type)} sürümü olmalı), sonra “Tanınanları listeye al”a bas.`));
  }

  function screen() {
    const V = getV(), M = V.mods;
    return [h('header.ust', {}, btn(t`← Geri`, goBack, { cls: 'yazi', 'data-k': 'modgeri' }), brand(), h('span.kucuk.soluk', {}, t`Minecraft için Modlar`), h('div.itici'), langPicker()),
      h('div.modlar', {}, h('div.modsol', {},
        !V.session && V.notice && h('div.uyari', { role: 'alert' }, tr(V.notice)),
        !M.found && h('div.uyari.hata', { role: 'alert' }, h('p', {}, t`Minecraft bulunamadı. Oyunu bir kez açıp kapat ya da Minecraft klasörünü göster.`), h('div.satir', {}, btn(t`Klasörü seç`, () => act('modKlasorSec', undefined, 'mod'), { cls: 'ana' }), btn(t`Yeniden bak`, open))),
        !M.versions && M.found && h('div.satir', {}, btn(t`Sürüm listesini yeniden al`, open, { busy: 'modAc' })),
        V.session && roomCard(V.session, M), myList(M)), browser(M))];
  }
  /** Odadayken paylaşılan liste varsa kısa haber. */
  function notice(S, go) {
    const L = S.room?.mods;
    if (!L) return null;
    const same = getV().mods.key === L.key;
    return h('div.modhaber', {}, h('span.doldur', {}, h('b', {}, L.by === S.self ? t`Mod listen odada` : t`${L.byName} Minecraft modlarını paylaştı`), h('span.kucuk.soluk', {}, ' ', t`${L.mods.length} mod`, `, ${L.mc}`, same && [' · ', t`sende aynısı var`])),
      btn(same ? t`Modlar` : t`Bak ve eşitle`, go, { cls: same ? '' : 'ana', 'data-k': 'modhaber' }));
  }
  return { open, screen, notice };
}
