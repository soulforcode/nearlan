// "Minecraft için Modlar" ekranı: modlar, hazır mod paketleri, shader ve doku paketleri, dünya yedekleri. Yalnızca Minecraft içindir.
import { locale, t, tr } from './i18n.js';

const LOADERS = [['fabric', 'Fabric'], ['neoforge', 'NeoForge'], ['forge', 'Forge']];
const nameOf = (t) => LOADERS.find(([k]) => k === t)?.[1] ?? 'Fabric';
/** Odada "forge-47.4.32" gibi gelir; yalnız sayıysa Fabric'tir. */
const typeOf = (loader) => /^(neoforge|forge)-/.exec(loader ?? '')?.[1] ?? 'fabric';
const fresh = () => ({ q: '', hits: null, total: 0, searching: false, seq: 0 });
const st = { tab: 'mod', s: { mod: fresh(), paket: fresh(), shader: fresh(), doku: fresh() }, preview: null, look: null, pack: null, ask: null, all: null };

/** Ortak yardımcıları app.js verir; böylece ekran parçaları tek yerde kalır. */
export function createMods({ h, btn, act, say, nf, select, brand, bold, langPicker, getV, render, goBack, confirmRow, ask, confirmed, offList }) {
  let timer = null;
  const compact = (n) => new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  const level6 = (S) => S?.room?.level >= 6;
  const size = (b) => (b >= 1e9 ? `${nf(b / 1e9, 1)} GB` : `${nf(Math.max(1, b / 1e6))} MB`);
  const busyBar = (b) => b && h('div.bolum', { role: 'status' }, h('p.kucuk.soluk', {}, tr(b.text)), h('progress', { max: 100, value: b.pct ?? 0, class: b.pct === null ? 'belirsiz' : '' }));

  async function find({ more = false } = {}) {
    const kind = st.tab, s = st.s[kind];
    if (!s) return;
    const seq = ++s.seq; // sürümü ana süreç bilir; buradaki durum birkaç an geriden gelebilir
    s.searching = true;
    render();
    const r = await window.nearlan.yap('modAra', { kind, query: s.q.trim(), offset: more ? s.hits.length : 0 });
    if (seq !== s.seq) return;
    s.searching = false;
    if (r.error) say(tr(r.error));
    else { s.hits = more ? [...s.hits, ...r.value.hits] : r.value.hits; s.total = r.value.total; }
    s.hits ??= [];
    render();
  }
  /** Sürüm ya da yükleyici değişince eski sonuçlar geçersizdir. */
  function refind() { for (const s of Object.values(st.s)) s.hits = null; find(); }
  async function open(tab = st.tab) {
    st.tab = tab;
    act('dunyaListe');
    if (await act('modAc') && !st.s[st.tab]?.hits) find();
  }
  function search(q) { st.s.mod.q = q; st.s.mod.hits = null; open('mod'); }
  function go(tab) { st.tab = tab; clearTimeout(timer); if (st.s[tab] && !st.s[tab].hits) find(); else render(); if (tab === 'dunya') act('dunyaListe'); scrollTo(0, 0); }

  async function changeVersion(mc, type = getV().mods.type, force = false) {
    st.ask = null;
    const M = getV().mods, same = mc === M.mc && type === M.type;
    const r = await act('modSurum', { mc, type, force }, 'mod');
    if (r?.missing) { st.ask = { mc: r.mc, type, missing: r.missing }; render(); } else if (r) { say(same ? t`Modlar güncel.` : t`${nameOf(type)}, Minecraft ${r.mc} seçildi.`); if (!same) refind(); }
  }

  // ---- odadaki ortak listeler ----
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
    const line = (t, l) => l.length > 0 && h('p.kucuk', {}, h('b', {}, `${t} (${l.length}): `), l.slice(0, 40).join(', '), l.length > 40 && '…');
    return h('section.mododa', {}, h('h3', {}, mine ? t`Listen odada paylaşılıyor` : t`${L.byName} mod listesini paylaştı`),
      h('p.kucuk.soluk', {}, t`Minecraft ${L.mc}, ${nameOf(typeOf(L.loader))}, ${L.mods.length} mod`),
      same ? h('p.kucuk.iyi', { role: 'status' }, behind.length ? t`Senin modların listeyle aynı. Henüz eşitlemeyen: ${behind.join(', ')}` : t`Odadaki herkesin modları aynı.`)
        : p ? h('div.adim', {}, line(t`Kurulacak`, p.add), line(t`Sürümü değişecek`, p.change), line(t`Listenden çıkacak`, p.drop),
          p.mc !== M.mc && h('p.kucuk', {}, t`Minecraft sürümün ${p.mc} olacak.`),
          p.type !== M.type && h('p.kucuk', {}, t`Mod yükleyicin ${nameOf(p.type)} olacak.`),
          L.pack && h('p.kucuk.soluk', {}, t`Bu liste bir mod paketinden geliyor, paketin ayar dosyaları da alınır. Sende aynı adlı dosya varsa önce yedeklenir.`),
          p.type !== 'fabric' && h('p.kucuk.soluk', {}, t`${nameOf(p.type)} sende yoksa resmî kurulum programı arka planda çalıştırılır; 1-2 dakika sürebilir.`),
          h('div.satir.sar', {}, btn(p.mb ? t`İndir ve eşitle (${nf(p.mb, 1)} MB)` : t`Eşitle`, async () => { if (await act('modEsitle', p.key, 'mod')) { st.preview = null; say(t`Modların odayla aynı.`); refind(); } }, { cls: 'ana', busy: 'mod', disabled: Boolean(M.busy), 'data-k': 'modesitle' }),
            btn(t`Vazgeç`, () => { st.preview = null; render(); })))
          : h('div.satir', {}, btn(t`Farkları gör`, async () => { const r = await act('modOnizle'); if (r) { st.preview = r; render(); } }, { cls: 'ana', busy: 'modOnizle', disabled: Boolean(M.busy), 'data-k': 'modonizle' })),
      L.other.length > 0 && h('div.uyari', {}, h('p.kucuk', {}, t`Bunlar Modrinth'te yok, kendiliğinden inmez. Paylaşan kişiden nereden indirdiğini öğren:`, ' ', h('b', {}, L.other.join(', ')))),
      h('div.satir.sar', {}, !same && M.key && !mine && share(t`Benimkini paylaş`, 'yazi'), (mine || S.owner) && btn(t`Paylaşımı kaldır`, () => act('modPaylas', false), { cls: 'yazi', 'data-k': 'modkaldir' })));
  }
  function looksRoom(S) {
    if (!S?.room) return null;
    const R = S.room, L = R.looks, K = getV().looks, off = Boolean(K.busy);
    if (!level6(S)) return h('p.kucuk.soluk', {}, t`Odadakilerle eşitlemek için oda sahibinin de son sürüme geçmesi gerekiyor.`);
    const share = (text, cls) => btn(text, async () => { if (await act('gorunumPaylas', true)) say(t`Listen odayla paylaşıldı.`); }, { cls, busy: 'gorunumPaylas', disabled: !K.key || off, 'data-k': 'gorunumpaylas' });
    if (!L) {
      return h('section.mododa', {}, h('h3', {}, t`Odadakilerle aynı görünüm`),
        h('p.kucuk.soluk', {}, K.key ? t`Shader ve doku paketlerini paylaş; arkadaşların tek tıkla aynılarını kursun.` : t`Önce shader ya da doku paketi ekle veya arkadaşının paylaşmasını bekle.`), K.key && h('div.satir', {}, share(t`Paketlerimi odayla paylaş`, 'ana')));
    }
    const mine = L.by === S.self, me = R.members.find((m) => m.id === S.self), same = Boolean(me?.looks), p = st.look?.key === L.key ? st.look : null;
    const behind = R.members.filter((m) => m.online && !m.looks && m.id !== S.self).map((m) => m.name);
    return h('section.mododa', {}, h('h3', {}, mine ? t`Paketlerin odada paylaşılıyor` : t`${L.byName} shader ve doku paketlerini paylaştı`),
      same ? h('p.kucuk.iyi', { role: 'status' }, behind.length ? t`Paketlerin hepsi sende var. Henüz almayan: ${behind.join(', ')}` : t`Odadaki herkeste aynı paketler var.`)
        : p ? h('div.adim', {}, h('p.kucuk', {}, h('b', {}, t`Kurulacak`, ` (${p.add.length}): `), p.add.join(', ')), h('p.kucuk.soluk', {}, t`Kendi paketlerin silinmez.`),
          h('div.satir.sar', {}, btn(p.mb ? t`İndir ve eşitle (${nf(p.mb, 1)} MB)` : t`Eşitle`, async () => { if (await act('gorunumEsitle', p.key, 'gorunum')) { st.look = null; say(t`Paketler kuruldu. Oyunda seçmeyi unutma.`); } }, { cls: 'ana', busy: 'gorunum', disabled: off, 'data-k': 'gorunumesitle' }), btn(t`Vazgeç`, () => { st.look = null; render(); })))
          : h('div.satir', {}, btn(t`Farkları gör`, async () => { const r = await act('gorunumOnizle'); if (r) { st.look = r; render(); } }, { cls: 'ana', busy: 'gorunumOnizle', disabled: off, 'data-k': 'gorunumonizle' })),
      h('div.satir.sar', {}, K.key && K.key !== L.key && share(t`Benimkileri paylaş`, 'yazi'), (mine || S.owner) && btn(t`Paylaşımı kaldır`, () => act('gorunumPaylas', false), { cls: 'yazi', 'data-k': 'gorunumkaldir' })));
  }

  // ---- modlar ----
  function howToPlay(M) {
    return M.key && h('div.oynama', {}, h('h3', {}, t`Modlarla oynamak için`), h('ol.yapilacak', {},
      h('li', {}, t`Minecraft Launcher açıksa kapatıp yeniden aç.`),
      h('li', {}, bold(M.launcher ? t`Sol alttan **Nearlan** profilini seçip Oyna de.` : t`Sürüm listesinden **${M.versionId}** sürümünü seç.`)),
      h('li', {}, t`Eski dünyanı modlarla açmadan önce kopyasını al; geri dönüş her zaman mümkün olmaz.`)));
  }
  const removePack = () => (confirmed('paketsil') ? confirmRow(t`Paketin modları kaldırılacak. Senin değiştirmediğin ayar dosyaları da eski hâline dönecek.`, async () => { if (await act('paketKaldir', undefined, 'mod')) say(t`Mod paketi kaldırıldı.`); })
    : btn(t`Paketi kaldır`, () => ask('paketsil'), { disabled: Boolean(getV().mods.busy), 'data-k': 'paketkaldir' }));
  function myList(M) {
    const off = Boolean(M.busy);
    const main = M.mods.filter((m) => !m.auto), extra = M.mods.filter((m) => m.auto);
    const versions = M.versions ?? (M.mc ? [M.mc] : []);
    const list = main.length > 0 && h('ul.modliste', {}, main.map((m) => h('li', { 'data-k': 'kurulu-' + m.project }, h('span.doldur', {}, m.title, h('span.kucuk.soluk', { title: m.number }, ` ${m.number}`)),
      btn(t`Kaldır`, () => act('modSil', m.project, 'mod'), { cls: 'yazi kucuk', disabled: off, 'data-k': 'sil-' + m.project, title: t`${m.title} modunu kaldır` }))));
    return h('section.adim', {}, h('header', {}, h('h2', {}, t`Modların`)),
      M.pack ? h('div.mododa', {}, h('p', {}, bold(t`Kurulu mod paketi: **${M.pack.title}** ${M.pack.number}`)), h('p.kucuk.soluk', {}, t`${nameOf(M.type)}, Minecraft ${M.mc}. Sürümü değiştirmek için önce paketi kaldır.`), h('div.satir.sar', {}, removePack()))
        : [h('label.alan', {}, h('span', {}, t`Mod yükleyici`), select(LOADERS, M.type, (t) => changeVersion(M.mc, t), off || !M.versions, 'modtur')),
          h('p.kucuk.soluk', {}, M.type === 'fabric' ? t`Emin değilsen Fabric kalsın. Aradığın mod yoksa diğerlerini dene.` : t`${nameOf(M.type)} ilk modla birlikte kendiliğinden kurulur (1-2 dakika).`), versionPicker(M, versions)],
      st.ask && h('div.uyari', {}, h('p.kucuk', {}, t`Şu modların ${nameOf(st.ask.type)} ${st.ask.mc} sürümü yok: ${st.ask.missing.join(', ')}. Devam edersen kaldırılırlar.`),
        h('div.satir', {}, btn(t`Yine de geç`, () => changeVersion(st.ask.mc, st.ask.type, true), { cls: 'ana', 'data-k': 'modzorla' }), btn(t`Vazgeç`, () => { st.ask = null; render(); }))),
      busyBar(M.busy),
      !main.length ? h('p.soluk', {}, t`Henüz mod yok. Sağdan arayıp ekle.`) : main.length > 15 ? h('details', { open: st.listOpen, ontoggle: (e) => { st.listOpen = e.target.open; } }, h('summary', {}, t`${main.length} mod kurulu`), list) : list,
      extra.length > 0 && h('p.kucuk.soluk', {}, t`Birlikte kurulan yardımcılar: ${extra.map((m) => m.title).join(', ')}`),
      M.extra.length > 0 && h('p.kucuk.soluk', {}, t`Paketin kendi içinden gelenler: ${M.extra.join(', ')}`),
      M.foreign.length > 0 && h('div.uyari', {}, h('p.kucuk', {}, t`Mod klasöründe Nearlan'ın kurmadığı ${M.foreign.length} dosya var. Bunlara dokunulmaz ama oyun onları da yükler.`),
        h('div.satir', {}, btn(t`Tanınanları listeye al`, async () => { const r = await act('modTara', undefined, 'mod'); if (r) say(r.added ? t`${r.added} mod listeye alındı.` : t`Bu sürüm için tanınan mod bulunamadı.`); }, { disabled: off, 'data-k': 'modtara' }))),
      offList(),
      howToPlay(M),
      h('div.satir.sar', {}, main.length > 0 && !M.pack && btn(t`Modları güncelle`, () => changeVersion(M.mc), { disabled: off, 'data-k': 'modguncel' }),
        btn(t`Mod klasörünü aç`, () => act('modKlasor'), { 'data-k': 'modklasor', disabled: !M.found }), btn(t`Klasörü değiştir`, () => act('modKlasorSec', undefined, 'mod'), { cls: 'yazi', disabled: off, 'data-k': 'modklasorsec' })),
      h('p.kucuk.soluk.yol', {}, M.dir));
  }
  function versionPicker(M, versions) {
    return [versions.length > 0 && h('label.alan', {}, h('span', {}, t`Minecraft sürümü`),
      select(versions.map((v) => [v, M.local.includes(v) ? t`${v} (bilgisayarında var)` : v]), M.mc, (v) => changeVersion(v), Boolean(M.busy), 'modsurum')),
    M.mc && !M.local.includes(M.mc) && h('p.kucuk.soluk', {}, t`${M.mc} bilgisayarında yok. Sorun değil: Minecraft Launcher ilk açılışta kendisi indirir.`)];
  }

  // ---- hazır mod paketleri ----
  async function look(project, version) { const r = await act('paketBak', { project, version }, 'mod'); if (r) { st.pack = r; render(); scrollTo(0, 0); } }
  function packSide(M) {
    const p = st.pack, off = Boolean(M.busy), few = (l) => l.slice(0, 12).join(', ') + (l.length > 12 ? '…' : '');
    return h('section.adim', {}, h('header', {}, h('h2', {}, t`Hazır mod paketleri`)),
      busyBar(M.busy),
      p ? h('div.mododa', { 'data-k': 'paketozet' }, h('h3', {}, p.title), h('p.kucuk.soluk', {}, t`Minecraft ${p.mc}, ${nameOf(p.type)}, ${p.count} mod`),
        p.versions.length > 1 && h('label.alan', {}, h('span', {}, t`Paket sürümü`), select(p.versions.map((v) => [v.id, `${v.number} (${v.mc}, ${nameOf(v.type)})`]), p.version, (v) => look(p.project, v), off, 'paketsurum')),
        p.drop.length > 0 && h('p.kucuk', {}, h('b', {}, t`Listenden çıkacak`, ` (${p.drop.length}): `), few(p.drop)),
        p.files > 0 && h('p.kucuk.soluk', {}, t`${p.files} ayar dosyası da gelir. Sende aynı adlı dosya varsa önce yedeklenir.`),
        p.looks > 0 && h('p.kucuk.soluk', {}, t`${p.looks} shader ya da doku paketi de kurulur.`),
        p.jars.length > 0 && h('p.kucuk.soluk', {}, t`Paketin kendi içinden gelenler: ${few(p.jars)}`),
        (p.other.length > 0 || p.lost > 0) && h('div.uyari', {}, h('p.kucuk', {}, t`Paketin ${p.other.length + p.lost} modu Modrinth'ten alınamıyor, onlar kurulmaz: ${few([...p.other, ...(p.lost ? [`+${p.lost}`] : [])])}`)),
        h('p.kucuk.soluk', {}, t`Modlar program gibi çalışır. Yalnızca bilinen ve çok indirilen paketleri kur.`),
        h('div.satir.sar', {}, btn(M.pack?.version === p.version ? t`Kurulu` : t`Kur (${nf(p.mb)} MB)`, async () => { if (await act('paketKur', p.version, 'mod')) { say(t`${p.title} kuruldu.`); st.pack = null; refind(); } }, { cls: 'ana', busy: 'mod', disabled: off || M.pack?.version === p.version, 'data-k': 'paketkur' }), btn(t`Vazgeç`, () => { st.pack = null; render(); }, { disabled: off })))
        : M.pack ? h('div.mododa', {}, h('p', {}, bold(t`Kurulu mod paketi: **${M.pack.title}** ${M.pack.number}`)), h('p.kucuk.soluk', {}, t`Minecraft ${M.mc}, ${nameOf(M.type)}, ${M.mods.length} mod`),
          h('div.satir.sar', {}, btn(t`Yeni sürümüne bak`, () => look(M.pack.project), { disabled: off, 'data-k': 'paketguncel' }), removePack()))
          : h('p.soluk', {}, t`Bir paket seç; modları, yükleyicisi ve ayarlarıyla birlikte kurulur. Odadayken paylaşırsan herkeste aynısı olur.`),
      howToPlay(M));
  }

  // ---- shader ve doku paketleri ----
  function looksSide(kind, M) {
    const V = getV(), K = V.looks, list = K.list.filter((x) => x.kind === kind), off = Boolean(K.busy), helper = M.type === 'forge' ? 'Oculus' : 'Iris';
    return h('section.adim', {}, h('header', {}, h('h2', {}, kind === 'shader' ? t`Shader'ların` : t`Doku paketlerin`)),
      kind === 'shader' && !V.shaderMod && h('div.uyari', {}, h('p.kucuk', {}, t`Shader'lar ${helper} modu olmadan görünmez.`),
        h('div.satir', {}, btn(t`${helper} modunu kur`, async () => { if (await act('shaderMod', undefined, 'mod')) say(t`${helper} kuruldu.`); }, { cls: 'ana', busy: 'mod', disabled: Boolean(M.busy) || !M.found || !M.mc, 'data-k': 'shadermod' }))),
      busyBar(K.busy ?? (kind === 'shader' ? M.busy : null)),
      list.length ? h('ul.modliste', {}, list.map((x) => h('li', { 'data-k': 'paket-' + x.project }, h('span.doldur', {}, x.title, h('span.kucuk.soluk', {}, ` ${x.number}`)), btn(t`Kaldır`, () => act('gorunumSil', x.project, 'gorunum'), { cls: 'yazi kucuk', disabled: off, 'data-k': 'gsil-' + x.project, title: t`${x.title} paketini kaldır` }))))
        : h('p.soluk', {}, kind === 'shader' ? t`Henüz shader yok. Sağdan arayıp ekle.` : t`Henüz doku paketi yok. Sağdan arayıp ekle.`),
      !M.pack && versionPicker(M, M.versions ?? (M.mc ? [M.mc] : [])),
      h('div.oynama', {}, h('h3', {}, t`Oyunda açmak için`), h('ol.yapilacak', {}, kind === 'shader'
        ? [h('li', {}, bold(M.launcher ? t`Sol alttan **Nearlan** profilini seçip Oyna de.` : t`Sürüm listesinden **${M.versionId ?? helper}** sürümünü seç.`)), h('li', {}, t`Seçenekler, Görüntü Ayarları, Shader Paketleri bölümüne gir ve paketi seç.`), h('li', {}, t`Oyun yavaşlarsa paketin ayarlarından düşük kaliteyi seç.`)]
        : [h('li', {}, t`Seçenekler, Kaynak Paketleri bölümüne gir.`), h('li', {}, t`Paketi sağ tarafa al ve Bitti'ye bas.`)])),
      h('div.satir', {}, btn(kind === 'shader' ? t`Shader klasörünü aç` : t`Doku klasörünü aç`, () => act('gorunumKlasor', kind), { disabled: !M.found, 'data-k': 'gklasor' })));
  }

  // ---- arama ----
  function browser(M, kind) {
    const s = st.s[kind], K = getV().looks, mod = kind === 'mod', off = Boolean(M.busy) || Boolean(K.busy);
    const have = new Set(mod ? M.mods.filter((m) => !m.auto || M.pack).map((m) => m.project) : kind === 'paket' ? [M.pack?.project] : K.list.map((x) => x.project));
    const place = { mod: t`Mod ara (Modrinth, ${[nameOf(M.type), M.mc].filter(Boolean).join(', ')})`, paket: t`Mod paketi ara (Modrinth)`, shader: t`Shader ara (Modrinth)`, doku: t`Doku paketi ara (Modrinth, ${M.mc ?? ''})` }[kind];
    const hint = { mod: t`Örneğin minimap, voice chat, sodium`, paket: t`Örneğin fabulously optimized, cobblemon`, shader: t`Örneğin complementary, bsl, photon`, doku: t`Örneğin faithful, fresh animations` }[kind];
    const action = (m) => (mod ? btn(t`Ekle`, async () => { if (await act('modEkle', m.project, 'mod')) say(t`${m.title} kuruldu.`); }, { disabled: off || !M.found, 'data-k': 'ekle-' + m.project, title: t`${m.title} modunu ekle` })
      : kind === 'paket' ? btn(t`Bak`, () => look(m.project), { disabled: off || !M.found, busy: 'mod', 'data-k': 'bak-' + m.project })
        : btn(t`Ekle`, async () => { if (await act('gorunumEkle', { kind, project: m.project }, 'gorunum')) say(t`${m.title} kuruldu.`); }, { disabled: off || !M.found, busy: 'gorunum', 'data-k': 'gekle-' + m.project }));
    return h('section.adim.arama', { 'data-k': 'ara-' + kind },
      h('label.alan', {}, h('span', {}, place),
        h('input', { type: 'text', maxLength: 80, value: s.q, placeholder: hint, 'data-k': 'modara', spellcheck: false,
          oninput: (e) => { s.q = e.target.value; clearTimeout(timer); timer = setTimeout(find, 350); }, onkeydown: (e) => { if (e.key === 'Enter') { clearTimeout(timer); find(); } } })),
      !s.hits ? h('p.soluk', { role: 'status' }, mod ? t`Modlar yükleniyor…` : t`Aranıyor…`) : !s.hits.length ? h('p.soluk', {}, s.searching ? t`Aranıyor…` : mod ? t`Bu aramaya uyan ${nameOf(M.type)} ${M.mc} modu bulunamadı. Başka bir yükleyici ya da Minecraft sürümü dene.` : t`Bu aramaya uyan paket bulunamadı.`)
        : h('ul.modsonuc', { class: s.searching ? 'bekliyor' : '' }, s.hits.map((m) => h('li', { 'data-k': 'sonuc-' + m.project },
          m.icon ? h('img', { src: m.icon, alt: '', width: 44, height: 44 }) : h('span.simgesiz', { 'aria-hidden': 'true' }, [...m.title][0] ?? ''),
          h('div', {}, h('button.baslik', { type: 'button', onclick: () => act('modSite', { id: m.project, site: mod ? undefined : 'proje' }), title: t`Modrinth sayfasını aç` }, m.title), h('p.kucuk.soluk', {}, m.text), h('p.kucuk.soluk', {}, t`${compact(m.downloads)} indirme`)),
          have.has(m.project) && kind !== 'paket' ? h('span.kucuk.iyi', {}, t`Kurulu`) : action(m)))),
      h('div.satir.sar', {}, s.hits && s.hits.length < s.total && s.hits.length > 0 && btn(t`Daha fazla göster`, () => find({ more: true }), { disabled: s.searching, 'data-k': 'moddaha' }),
        mod && btn(t`CurseForge'da ara`, () => act('modSite', { site: 'curseforge', query: s.q.trim() }), { cls: 'yazi', 'data-k': 'modcf' })),
      mod && h('p.kucuk.soluk', {}, t`CurseForge uygulamalara anahtarsız indirme izni vermiyor. Oradan indirdiğin .jar dosyasını mod klasörüne at (${nameOf(M.type)} sürümü olmalı), sonra “Tanınanları listeye al”a bas.`));
  }

  // ---- dünya zaman makinesi ----
  const whys = () => ({ cikis: t`oyundan çıkınca`, oyunda: t`oyun sırasında`, elle: t`elle alındı`, geri: t`geri dönmeden önce` });
  const when = (at) => new Date(at).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  function timeMachine() {
    const V = getV(), W = V.worlds, T = V.time, off = Boolean(W.busy), shared = V.session?.room?.world;
    const rows = [...W.saves.map((x) => ({ ...x, w: T.worlds.find((y) => y.folder === x.folder) })), ...T.worlds.filter((y) => !W.saves.some((x) => x.folder === y.folder)).map((w) => ({ folder: w.folder, name: w.name, gone: true, w }))];
    return h('div.zaman', {}, h('div.ic', {}, h('header', {}, h('h2', {}, t`Dünya zaman makinesi`), h('p.soluk', {}, t`Koruduğun dünya, her oyundan çıkışında ve uzun oyunlarda 20 dakikada bir yedeklenir. Nearlan açık olmalı. İstediğin ana dönebilirsin.`)),
      busyBar(W.busy),
      T.error === 'DISK_DOLU' && h('div.uyari.hata', { role: 'alert' }, t`Diskte yeterli boş yer yok, dünya yedeklenmedi.`),
      !rows.length && h('div.satir.sar', {}, h('p.soluk.doldur', {}, t`Bilgisayarında Minecraft Java dünyası bulunamadı.`), btn(t`Yeniden bak`, () => act('dunyaListe'), { cls: 'yazi', busy: 'dunyaListe' })),
      rows.map(({ folder, name, mc, id, gone, w }) => h('section.mododa', { 'data-k': 'zaman-' + folder },
        h('div.satir.sar', {}, h('h3.doldur', {}, name, mc && h('span.kucuk.soluk', {}, ` ${mc}`)),
          gone ? h('span.kucuk.kotu', {}, t`Bu dünya silinmiş, geri getirebilirsin.`) : [h('label.kutu.kucuk', {}, h('input', { type: 'checkbox', checked: Boolean(w?.on), disabled: off, 'data-k': 'koru-' + folder, onchange: (e) => act('zamanKoru', { folder, on: e.target.checked }, 'zaman') }), h('span', {}, t`Koru`)),
            btn(t`Şimdi yedekle`, async () => { if (await act('zamanAl', folder, 'zaman')) say(t`Yedek alındı.`); }, { busy: 'zaman', disabled: off, 'data-k': 'zal-' + folder })]),
        w?.snaps.length > 0 && h('ul.yedekler', {}, (st.all === w.key ? w.snaps : w.snaps.slice(0, 5)).map((s) => h('li', { 'data-k': `an-${w.key}-${s.at}` },
          confirmed(`don-${w.key}-${s.at}`) ? confirmRow([t`Dünya ${when(s.at)} hâline dönecek. Şimdiki hâli önce yedeklenir.`, shared && id === shared.id && [' ', t`Bu dünya odayla paylaşıldığı için eski hâli herkese gider.`]], async () => { if (await act('zamanDon', { key: w.key, at: s.at }, 'zaman')) say(t`Dünya o ana döndü.`); })
            : [h('span.doldur', {}, when(s.at), h('span.soluk', {}, ` · ${whys()[s.why] ?? ''} · ${size(s.size)}`)), btn(t`Bu ana dön`, () => ask(`don-${w.key}-${s.at}`), { disabled: off, 'data-k': 'don' })]))),
        w?.snaps.length > 0 && h('div.satir.sar', {}, w.snaps.length > 5 && btn(st.all === w.key ? t`Daha az göster` : t`Hepsini göster (${w.snaps.length})`, () => { st.all = st.all === w.key ? null : w.key; render(); }, { cls: 'yazi kucuk' }),
          confirmed('zsil-' + w.key) ? confirmRow(t`Bu dünyanın bütün yedekleri kalıcı olarak silinsin mi? Dünyanın kendisi silinmez.`, () => act('zamanSil', w.key, 'zaman')) : btn(t`Yedekleri sil`, () => ask('zsil-' + w.key), { cls: 'yazi kucuk', disabled: off, 'data-k': 'zsil-' + folder })))),
      T.bytes > 0 && h('p.kucuk.soluk', {}, t`Yedekler toplam ${size(T.bytes)} yer kaplıyor (en fazla 10 GB). Son 8 yedek ve son 14 günün her birinden bir tane tutulur.`)));
  }

  // ---- ekran ----
  function screen() {
    const V = getV(), M = V.mods, tab = st.tab, S = V.session;
    const tabs = [['mod', t`Modlar`], ['paket', t`Mod paketleri`], ['shader', t`Shader`], ['doku', t`Doku paketleri`], ['dunya', t`Dünya yedekleri`]];
    return [h('header.ust', {}, btn(t`← Geri`, goBack, { cls: 'yazi', 'data-k': 'modgeri' }), h('nav.sekmeler', { 'aria-label': t`Minecraft için Modlar` }, tabs.map(([k, text]) => btn(text, () => go(k), { cls: tab === k ? 'secili' : '', 'aria-current': tab === k ? 'page' : null, 'data-k': 'sekme-' + k }))), h('div.itici')),
      tab === 'dunya' ? timeMachine() : h('div.modlar', {}, h('div.modsol', { 'data-k': 'sol-' + tab },
        !S && V.notice && h('div.uyari', { role: 'alert' }, tr(V.notice)),
        !M.found && h('div.uyari.hata', { role: 'alert' }, h('p', {}, t`Minecraft bulunamadı. Oyunu bir kez açıp kapat ya da Minecraft klasörünü göster.`), h('div.satir', {}, btn(t`Klasörü seç`, () => act('modKlasorSec', undefined, 'mod'), { cls: 'ana' }), btn(t`Yeniden bak`, () => open()))),
        !M.versions && M.found && h('div.satir', {}, btn(t`Sürüm listesini yeniden al`, () => open(), { busy: 'modAc' })),
        S && (['shader', 'doku'].includes(tab) ? looksRoom(S) : roomCard(S, M)),
        tab === 'mod' ? myList(M) : tab === 'paket' ? packSide(M) : looksSide(tab, M)), browser(M, tab))];
  }
  /** Odadayken paylaşılan listeler varsa kısa haber. */
  function notice(S, go) {
    const L = S.room?.mods, K = S.room?.looks, me = S.room?.members.find((m) => m.id === S.self), same = L && getV().mods.key === L.key;
    return [L && h('div.modhaber', {}, h('span.doldur', {}, h('b', {}, L.by === S.self ? t`Mod listen odada` : t`${L.byName} Minecraft modlarını paylaştı`), h('span.kucuk.soluk', {}, ' ', t`${L.mods.length} mod`, `, ${L.mc}`, same && [' · ', t`sende aynısı var`])),
      btn(same ? t`Modlar` : t`Bak ve eşitle`, () => go('mod'), { cls: same ? '' : 'ana', 'data-k': 'modhaber' })),
    K && !me?.looks && h('div.modhaber', {}, h('b.doldur', {}, t`${K.byName} shader ve doku paketlerini paylaştı`), btn(t`Bak ve eşitle`, () => go('shader'), { cls: 'ana', 'data-k': 'gorunumhaber' }))];
  }
  return { open, search, screen, notice };
}
