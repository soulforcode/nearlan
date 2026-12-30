// "Minecraft için Modlar" ekranı: modlar, hazır mod paketleri, shader ve doku paketleri, dünya yedekleri. Yalnızca Minecraft içindir.
import { locale, t, tr } from './i18n.js';
import { CATEGORIES } from '../core/mod-categories.js';
import { createModern } from './mods-modern.js';
import { createHandMods } from './hand-mods.js';
import { createMaps } from './maps.js';
import { icon } from './icons.js';
import { createViewer } from './viewer.js';

const LOADERS = [['fabric', 'Fabric'], ['neoforge', 'NeoForge'], ['forge', 'Forge']];
const nameOf = (t) => LOADERS.find(([k]) => k === t)?.[1] ?? 'Fabric';
/** Odada "forge-47.4.32" gibi gelir; yalnız sayıysa Fabric'tir. */
const typeOf = (loader) => /^(neoforge|forge)-/.exec(loader ?? '')?.[1] ?? 'fabric';
const fresh = () => ({ q: '', cat: null, hits: null, total: 0, searching: false, seq: 0, seen: new Map() }); // seen: bakılmış kategoriler, geri dönünce beklenmesin
const st = { tab: 'mod', s: { mod: fresh(), paket: fresh(), shader: fresh(), doku: fresh(), paketim: fresh() }, mine: { id: null, making: false, name: '', fill: true, versions: null }, preview: null, look: null, pack: null, picks: null, ask: null, all: null, pages: {} }; // pages: sekme -> açık olan mod sayfası

/** Ortak yardımcıları app.js verir; böylece ekran parçaları tek yerde kalır. */
export function createMods({ h, btn, act, say, nf, select, brand, bold, langPicker, getV, render, goBack, confirmRow, ask, confirmed, offList, missing, openPane, closePane, playButton, tools, guard, pageTitle, mcLook, openOnServer }) {
  let timer = null;
  const size = (b) => (b >= 1e9 ? `${nf(b / 1e9, 1)} GB` : `${nf(Math.max(1, b / 1e6))} MB`);
  const hand = createHandMods({ openPane, closePane, guard, h, btn, act, say, bold, getV, icon, nameOf, size, findMod: (q) => search(q), shown: () => (st.tab === 'paket' && st.pack?.cf ? st.pack.cf : null), kindNow: () => (['paket', 'shader', 'doku', 'harita'].includes(st.tab) ? st.tab : 'mod'),
    showPack: (r) => { st.pack = r; delete st.pages.paket; if (st.tab === 'paket') render(); else go('paket'); scrollTo(0, 0); if (modern() && scroller()) scroller().scrollTop = 0; }, added: (r) => { if (r.what === 'harita' && st.tab !== 'harita') go('harita'); } });
  const modern = () => getV().settings.modView !== 'legacy';
  const scroller = () => document.querySelector('.raflar, .arama');
  const short = new Map(); // dil -> yazıcı; her kart için yeniden kurulması yavaştır
  const compact = (n) => { const l = locale(); if (!short.has(l)) short.set(l, new Intl.NumberFormat(l, { notation: 'compact', maximumFractionDigits: 1 })); return short.get(l).format(n); };
  const level6 = (S) => S?.room?.level >= 6;
  const busyBar = (b) => b && h('div.bolum', { role: 'status' }, h('p.kucuk.soluk', {}, tr(b.text)), h('progress', { max: 100, value: b.pct ?? 0, class: b.pct === null ? 'belirsiz' : '' }));

  async function find({ more = false } = {}) {
    const own = st.tab === 'paketim', kind = own ? 'mod' : st.tab, s = st.s[st.tab];
    if (!s) return;
    if (own && !st.mine.id) return render(); // paket açık değilse aranacak bir şey yok
    const seq = ++s.seq, key = seenKey(s); // sürümü ana süreç bilir; buradaki durum birkaç an geriden gelebilir
    s.searching = true;
    render();
    const r = await window.nearlan.yap('modAra', { kind, pack: own ? st.mine.id : undefined, query: s.q.trim(), category: s.cat, offset: more ? s.hits.length : 0 });
    if (seq !== s.seq) return;
    s.searching = false;
    if (r.error) { say(tr(r.error)); if (s.shown !== s.cat) s.hits = []; } // başka kategorinin listesi bunun gibi görünmesin
    else { s.hits = more ? [...s.hits, ...r.value.hits] : r.value.hits; s.total = r.value.total; s.shown = s.cat; s.seen.set(key, { hits: s.hits, total: s.total }); }
    s.hits ??= [];
    render();
  }
  /** Sürüm ya da yükleyici değişince eski sonuçlar geçersizdir. */
  function refind() { Object.values(st.s).forEach(forget); Object.values(st.pages).forEach(load); M2.forget(); fill(); }
  /** Açık sekmenin listesi yoksa getirir. Kendi paketimiz iki görünümde de aynı ekranda düzenlenir. */
  function fill() { if (modern() && st.tab !== 'paketim') M2.load(); else if (st.s[st.tab] && !st.s[st.tab].hits) find(); else render(); }
  function forget(s) { s.seq++; s.searching = false; s.hits = null; s.seen.clear(); }
  const seenKey = (s) => (s.cat ?? '') + '|' + s.q.trim();
  async function open(tab = st.tab) {
    st.tab = tab;
    act('dunyaListe');
    if (await act('modAc')) fill();
    pictures();
  }
  function search(q) { forget(st.s.mod); Object.assign(st.s.mod, { q, cat: null }); M2.search(q); delete st.pages.mod; open('mod'); }
  function go(tab) { if (tab === st.tab) delete st.pages[tab]; st.tab = tab; clearTimeout(timer); fill(); if (['dunya', 'harita'].includes(tab)) act('dunyaListe'); if (['modlarim', 'paketim'].includes(tab)) pictures(); scrollTo(0, 0); }
  /** Kurulu modların resimleri; ekranı bekletmez. */
  const pictures = () => window.nearlan.yap('modResim');

  /** pack: kurulu modlar yerine kendi paketlerimizden birinin sürümü değişir. */
  async function changeVersion(mc, type = getV().mods.type, force = false, pack = null) {
    st.ask = null;
    const now = pack ?? getV().mods, same = mc === now.mc && type === now.type;
    const r = await act(pack ? 'paketimSurum' : 'modSurum', { id: pack?.id, mc, type, force }, 'mod');
    if (pack && r) act('paketimAc', pack.id).then((v) => { if (v && st.mine.id === pack.id) { st.mine.versions = v; render(); } });
    if (r?.missing) { st.ask = { mc: r.mc, type, missing: r.missing, pack: pack?.id ?? null }; render(); } else if (r) { say(same ? t`Modlar güncel.` : t`${nameOf(type)}, Minecraft ${r.mc} seçildi.`); if (!same) refind(); }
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
      hand.roomRest(L, M),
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
  const playable = (M) => M.key || M.hand.some((x) => x.on);
  function howToPlay(M) {
    return playable(M) && h('div.oynama', {}, h('h3', {}, t`Modlarla oynamak için`), playList(M), playButton('mcbaslat3'));
  }
  /** Aynı adımlar, modern görünümün açılır penceresi için. */
  const steps = (M) => [h('header', {}, h('h2', { id: 'pencere-baslik' }, t`Modlarla oynamak için`)), playList(M), h('div.satir', {}, playButton('mcbaslat3', 'ana'))];
  function playList(M) {
    return h('ol.yapilacak', {},
      h('li', {}, t`Minecraft Launcher açıksa kapatıp yeniden aç.`),
      h('li', {}, bold(M.launcher ? t`Sol alttan **Nearlan** profilini seçip Oyna de.` : t`Sürüm listesinden **${M.versionId}** sürümünü seç.`)),
      h('li', {}, t`Eski dünyanı modlarla açmadan önce kopyasını al; geri dönüş her zaman mümkün olmaz.`));
  }
  const removePack = () => (confirmed('paketsil') ? confirmRow(t`Paketin modları kaldırılacak. Senin değiştirmediğin ayar dosyaları da eski hâline dönecek.`, async () => { if (await act('paketKaldir', undefined, 'mod')) say(t`Mod paketi kaldırıldı.`); })
    : btn(t`Paketi kaldır`, () => ask('paketsil'), { disabled: Boolean(getV().mods.busy), 'data-k': 'paketkaldir' }));
  const viewer = createViewer({ h, btn, dialog: document.getElementById('buyuk') });
  /** Tıklanınca resmi büyütür; altındaki kartın sayfası açılmaz. Klavyeyle aynı resimlere modun sayfasından ulaşılır. */
  const enlarge = (m, o) => ({ title: t`Resmi büyüt`, onclick: (e) => { e.stopPropagation(); viewer.open(m, o); } });
  const picture = (m, o) => (m.icon ? h('img.buyur', { src: m.icon, alt: '', width: 44, height: 44, loading: 'lazy', ...enlarge(m, o) }) : h('span.simgesiz', { 'aria-hidden': 'true' }, [...m.title][0] ?? ''));
  /** Modun Nearlan içindeki sayfasını açar. own: kendi paketimiz, back: dönülecek sekme. */
  function visit({ project, title, icon: image = null, text = '', downloads = null, cats = [] }, { kind = 'mod', own = null, back = null } = {}) {
    const tab = own ? 'paketim' : kind, p = { project, title, icon: image, text, downloads, cats, kind, own: own?.id ?? null, back, at: scroller()?.scrollTop ?? 0 };
    st.pages[tab] = p;
    st.tab = tab;
    load(p);
  }
  async function load(p) {
    Object.assign(p, { data: null, error: null, pic: 0 });
    render();
    const seq = p.seq = (p.seq ?? 0) + 1, r = await window.nearlan.yap('modSayfa', { project: p.project, kind: p.kind, pack: p.own ?? undefined });
    if (seq !== p.seq) return;
    if (r.error) p.error = tr(r.error); else p.data = r.value;
    render();
  }
  function closeVisit() {
    const p = st.pages[st.tab];
    delete st.pages[st.tab];
    if (p.back) { go(p.back); return; }
    fill();
    const list = scroller();
    if (list) list.scrollTop = p.at;
  }
  const titleButton = (m, o) => h('button.baslik', { type: 'button', onclick: () => visit(m, o), title: t`Sayfasını aç`, 'data-k': 'sayfa-' + m.project }, m.title);
  const siteButton = (m, site) => h('button.baslik', { type: 'button', onclick: () => act('modSite', { id: m.project, site }), title: t`Modrinth sayfasını aç` }, m.title);
  /** Resimli mod listesi. remove yoksa düğme gösterilmez, where: sayfasının nerede açılacağı. */
  const cards = (list, where, remove, off, pick = null) => h('ul.modkartlar', {}, list.map((m) => h('li', { 'data-k': 'kurulu-' + m.project, ...pick?.row('m:' + m.project) }, picture(m, { visit: () => visit(m, where) }), h('div', {}, titleButton(m, where), h('p.kucuk.soluk', { title: m.number }, m.number), guard.badge(m.safe)),
    pick ? pick.box('m:' + m.project, m.title) : remove && btn(t`Kaldır`, () => remove(m), { cls: 'yazi kucuk', disabled: off, 'data-k': 'sil-' + m.project, title: t`${m.title} modunu kaldır` }))));
  const helpers = (list, where) => list.length > 0 && h('details', { open: st.extraOpen, ontoggle: (e) => { st.extraOpen = e.target.open; } }, h('summary', {}, t`Birlikte kurulan yardımcılar (${list.length})`), cards(list, where));
  /** Yeni sürümde olmayan modlar için onay. pack: kendi paketimiz ya da null. */
  const askBox = (pack = null) => st.ask && st.ask.pack === (pack?.id ?? null) && h('div.uyari', {}, h('p.kucuk', {}, t`Şu modların ${nameOf(st.ask.type)} ${st.ask.mc} sürümü yok: ${st.ask.missing.join(', ')}. Devam edersen kaldırılırlar.`),
    h('div.satir', {}, btn(t`Yine de geç`, () => changeVersion(st.ask.mc, st.ask.type, true, pack), { cls: 'ana', 'data-k': 'modzorla' }), btn(t`Vazgeç`, () => { st.ask = null; render(); })));
  /** Modlar sekmesinin sol yanı: hangi sürüm için aranıyor. */
  function modSide(M) {
    const off = Boolean(M.busy), count = M.mods.filter((m) => !m.auto).length + M.hand.length, versions = M.versions ?? (M.mc ? [M.mc] : []), mine = getV().packs.find((p) => p.active);
    return h('section.adim', {}, h('header', {}, h('h2', {}, t`Oyun sürümün`)),
      mine && h('p.kucuk', {}, bold(t`Kullandığın paket: **${mine.name}**. Eklediğin modlar bu pakete de girer.`)),
      M.pack ? h('div.mododa', {}, h('p', {}, bold(t`Kurulu mod paketi: **${M.pack.title}** ${M.pack.number}`)), h('p.kucuk.soluk', {}, t`${nameOf(M.type)}, Minecraft ${M.mc}. Sürümü değiştirmek için önce paketi kaldır.`), h('div.satir.sar', {}, removePack()))
        : [h('label.alan', {}, h('span', {}, t`Mod yükleyici`), select(LOADERS, M.type, (t) => changeVersion(M.mc, t), off || !M.versions, 'modtur')),
          h('p.kucuk.soluk', {}, M.type === 'fabric' ? t`Emin değilsen Fabric kalsın. Aradığın mod yoksa diğerlerini dene.` : t`${nameOf(M.type)} ilk modla birlikte kendiliğinden kurulur (1-2 dakika).`), versionPicker(M, versions)],
      askBox(), busyBar(M.busy),
      h('div.satir', {}, btn(count ? t`Kurulu modlarım (${count})` : t`Modlarım`, () => go('modlarim'), { 'data-k': 'modlarimagit' })),
      howToPlay(M));
  }
  // ---- Modlarım'da toplu seçim ----
  /** Seçim açıkken kartların kutusu; kartın boş yerine basmak da seçer. */
  const flip = (k) => { st.picks.has(k) ? st.picks.delete(k) : st.picks.add(k); ask(null); };
  const picking = (off) => ({
    row: (k) => ({ class: st.picks.has(k) ? 'secili' : '', onclick: (e) => { if (!off && !e.target.closest('button, input, a')) flip(k); } }),
    box: (k, title) => h('input.sec', { type: 'checkbox', checked: st.picks.has(k), disabled: off, 'aria-label': title, 'data-k': 'sec-' + k, onchange: () => flip(k) }),
  });
  function pickBar(M, main, off) {
    const all = [...main.map((m) => 'm:' + m.project), ...M.hand.map((x) => 'h:' + x.file)];
    if (!all.length) { st.picks = null; return null; }
    if (!st.picks) return all.length > 1 && h('div.satir', {}, btn(t`Toplu seç`, () => { st.picks = new Set(); render(); }, { disabled: off, 'data-k': 'topluac' }));
    for (const k of st.picks) if (!all.includes(k)) st.picks.delete(k);
    const n = st.picks.size, every = n === all.length, own = getV().packs.find((p) => p.active), some = [...st.picks].some((k) => k.startsWith('h:'));
    const run = async () => {
      const of = (c) => [...st.picks].filter((k) => k.startsWith(c)).map((k) => k.slice(2)), r = await act('modTopluSil', { projects: of('m:'), files: of('h:') }, 'mod');
      if (!r) return;
      st.picks = null;
      say(r.kept.length ? t`${r.gone} mod kaldırıldı. Başka modlar istediği için şunlar kaldı: ${r.kept.slice(0, 5).join(', ')}` : t`${r.gone} mod kaldırıldı.`);
      render();
    };
    return h('div.toplu', { 'data-k': 'toplu' }, confirmed('toplusil') && n > 0
      ? confirmRow([t`Seçtiğin ${n} mod kaldırılsın mı?`, M.pack && main.every((m) => st.picks.has('m:' + m.project)) && [' ', t`“${M.pack.title}” paketi ayarlarıyla birlikte kalkar.`], own && [' ', t`“${own.name}” paketinden de çıkarlar.`], some && [' ', t`CurseForge'dan eklediklerini geri istersen yeniden indirmen gerekir.`]], run)
      : [h('label.kutu', {}, h('input', { type: 'checkbox', checked: every, disabled: off, 'data-k': 'tumunusec', onchange: () => { st.picks = new Set(every ? [] : all); render(); } }), h('span', {}, t`Tümünü seç`)), h('span.kucuk.soluk.doldur', { role: 'status' }, t`${n} mod seçili`),
        btn(t`Vazgeç`, () => { st.picks = null; render(); }, { cls: 'yazi', 'data-k': 'toplukapat' }), btn(n ? t`Seçilenleri kaldır (${n})` : t`Seçilenleri kaldır`, () => ask('toplusil'), { cls: 'ana', busy: 'mod', disabled: off || !n, 'data-k': 'toplusil' })]);
  }
  /** Modlarım sekmesi: kurulu modlar resimleriyle. */
  function myMods(M) {
    const off = Boolean(M.busy), main = M.mods.filter((m) => !m.auto), extra = M.mods.filter((m) => m.auto), mine = getV().packs.find((p) => p.active);
    return h('div.zaman', {}, h('div.ic', {}, h('header', {}, h('h2', {}, main.length + M.hand.length ? t`Modlarım (${main.length + M.hand.length})` : t`Modlarım`), M.mc && h('p.soluk', {}, `${nameOf(M.type)}, Minecraft ${M.mc}`),
      M.pack && h('p', {}, bold(t`Kurulu mod paketi: **${M.pack.title}** ${M.pack.number}`)), mine && h('p', {}, bold(t`Kullandığın paket: **${mine.name}**. Eklediğin modlar bu pakete de girer.`))),
      busyBar(M.busy), askBox(), guard.danger(), guard.clashes(), tools.note(), tools.trial(), pickBar(M, main, off),
      main.length ? cards(main, { back: 'modlarim' }, (m) => act('modSil', m.project, 'mod'), off, st.picks && picking(off)) : !M.hand.length && h('div.satir.sar', {}, h('p.soluk.doldur', {}, t`Henüz mod yok.`), btn(t`Mod ara`, () => go('mod'), { cls: 'ana', 'data-k': 'modbul' })),
      helpers(extra, { back: 'modlarim' }), hand.packRest(M), hand.list(M, st.picks && picking(off)),
      M.extra.length > 0 && h('details', { 'data-k': 'paketici' }, h('summary', {}, t`Paketin kendi içinden gelenler (${M.extra.length})`), h('p.kucuk.soluk', {}, M.extra.join(', '))),
      M.foreign.length > 0 && h('div.uyari', {}, h('p.kucuk', {}, t`Mod klasöründe Nearlan'ın kurmadığı ${M.foreign.length} dosya var. Bunlara dokunulmaz ama oyun onları da yükler.`),
        h('div.satir', {}, btn(t`Tanınanları listeye al`, async () => { const r = await act('modTara', undefined, 'mod'); if (r) say(r.added ? t`${r.added} mod listeye alındı.` : t`Bu sürüm için tanınan mod bulunamadı.`); }, { disabled: off, 'data-k': 'modtara' }))),
      offList(),
      h('div.satir.sar', {}, main.length > 0 && !M.pack && btn(t`Modları güncelle`, tools.update, { disabled: off || getV().safe.busy, busy: 'mod', title: t`Önce dünyan yedeklenir. Sunucu yeni modlarla açılmazsa eskilerine dönülür.`, 'data-k': 'modguncel' }),
        btn(t`Mod klasörünü aç`, () => act('modKlasor'), { 'data-k': 'modklasor', disabled: !M.found }), btn(t`Klasörü değiştir`, () => act('modKlasorSec', undefined, 'mod'), { cls: 'yazi', disabled: off, 'data-k': 'modklasorsec' })),
      tools.row(), h('p.kucuk.soluk.yol', {}, M.dir)));
  }

  // ---- kendi mod paketlerim ----
  async function openMine(id) {
    Object.assign(st.mine, { id, versions: null });
    st.s.paketim = fresh();
    delete st.pages.paketim;
    render();
    scrollTo(0, 0);
    const v = await act('paketimAc', id);
    if (st.mine.id === id) { if (v) st.mine.versions = v; find(); }
  }
  function closeMine() { clearTimeout(timer); delete st.pages.paketim; st.mine.id = null; st.ask = null; render(); }
  async function make() {
    const { name, fill } = st.mine, M = getV().mods;
    const id = await act('paketimYap', { name, fill: fill && M.mods.length > 0 && !M.pack }, 'paketim');
    if (id) { Object.assign(st.mine, { making: false, name: '', fill: true }); openMine(id); }
  }
  /** Kurulu modlar bir pakette değilse paket kullanılınca listeden çıkar; önce sorulur. */
  function useButton(p, M) {
    const loose = !getV().packs.some((x) => x.active) && M.mods.some((m) => !m.auto), key = 'pkullan-' + p.id;
    const run = async () => { if (await act('paketimKullan', p.id, 'mod')) { say(t`${p.name} kullanılıyor.`); for (const k of ['mod', 'doku']) forget(st.s[k]); } };
    if (p.active) return btn(t`Kullanmayı bırak`, async () => { if (await act('paketimBirak', undefined, 'mod')) say(t`Paketin modları klasörden kaldırıldı. Paketin duruyor.`); }, { disabled: Boolean(M.busy), 'data-k': 'pbirak' });
    if (confirmed(key)) return confirmRow(M.pack ? t`Kurulu “${M.pack.title}” paketi kaldırılıp bu paket kurulacak.` : t`Şu an kurulu modların kaldırılıp bu paket kurulacak. Onları saklamak istersen önce onlardan da bir paket oluştur.`, run);
    return btn(t`Kullan`, () => (loose ? ask(key) : run()), { cls: 'ana', busy: 'mod', disabled: Boolean(M.busy) || !M.found || !p.mods.length, 'data-k': key });
  }
  const packInfo = (p) => t`Minecraft ${p.mc}, ${nameOf(p.type)}, ${p.mods.filter((m) => !m.auto).length} mod`;
  function myPacks(M, packs) {
    const N = st.mine, can = M.mods.length > 0 && !M.pack;
    return h('div.zaman', {}, h('div.ic', {}, h('header', {}, h('h2', {}, t`Mod paketlerim`), h('p.soluk', {}, t`Kendi mod paketlerini yap, aralarında tek tıkla geç. Odadayken kullandığın paketi arkadaşlarınla paylaşabilirsin.`)),
      busyBar(M.busy),
      N.making ? h('form.mododa', { 'data-k': 'paketform', onsubmit: (e) => { e.preventDefault(); make(); } }, h('label.alan', {}, h('span', {}, t`Paketin adı`), h('input', { type: 'text', maxLength: 40, value: N.name, placeholder: t`Örneğin Hafta sonu macerası`, 'data-k': 'paketad', oninput: (e) => { N.name = e.target.value; } })),
        can && h('label.kutu', {}, h('input', { type: 'checkbox', checked: N.fill, 'data-k': 'paketdoldur', onchange: (e) => { N.fill = e.target.checked; } }), h('span', {}, t`Şu an kurulu modlarımı içine koy (${M.mods.filter((m) => !m.auto).length})`)),
        h('div.satir.sar', {}, h('button.ana', { type: 'submit', 'data-k': 'paketyap' }, t`Oluştur`), btn(t`Vazgeç`, () => { N.making = false; render(); })))
        : h('div.satir', {}, btn(t`Mod paketi oluştur`, () => { N.making = true; render(); document.querySelector('[data-k=paketad]')?.focus(); }, { cls: 'ana buyuk', disabled: !M.mc, 'data-k': 'paketyeni' })),
      packs.map((p) => h('section.mododa', { 'data-k': 'paketim-' + p.id }, h('div.satir.sar', {}, h('h3.doldur', {}, p.name), p.active && h('span.kucuk.iyi', {}, t`Kullanılıyor`)), h('p.kucuk.soluk', {}, packInfo(p)),
        p.mods.length > 0 && h('div.resimler', {}, p.mods.filter((m) => !m.auto).slice(0, 10).map((m) => h('span', { title: m.title }, picture(m)))),
        h('div.satir.sar', {}, btn(t`Aç ve düzenle`, () => openMine(p.id), { 'data-k': 'pac-' + p.id }), useButton(p, M))))));
  }
  function mySide(M, p) {
    const off = Boolean(M.busy), main = p.mods.filter((m) => !m.auto), versions = st.mine.versions ?? [p.mc], del = 'psil-' + p.id;
    return h('section.adim', { 'data-k': 'paketimsol' }, h('div.satir', {}, btn(t`← Mod paketlerim`, closeMine, { cls: 'yazi', 'data-k': 'paketimgeri' })), h('header', {}, h('h2', {}, p.name)),
      p.active && h('p.kucuk.iyi', {}, t`Bu paketi kullanıyorsun. Yaptığın değişiklik oyuna hemen işlenir.`),
      h('div.satir.sar', {}, useButton(p, M)),
      h('label.alan', {}, h('span', {}, t`Mod yükleyici`), select(LOADERS, p.type, (x) => changeVersion(p.mc, x, false, p), off, 'pakettur')),
      h('label.alan', {}, h('span', {}, t`Minecraft sürümü`), select(versions.map((v) => [v, v]), p.mc, (v) => changeVersion(v, p.type, false, p), off, 'paketmc')),
      askBox(p), busyBar(M.busy),
      main.length ? cards(main, { own: p }, (m) => act('paketimCikar', { id: p.id, project: m.project }, 'mod'), off) : h('p.soluk', {}, t`Paket boş. Sağdan mod arayıp ekle.`),
      helpers(p.mods.filter((m) => m.auto), { own: p }),
      confirmed(del) ? confirmRow(p.active ? t`“${p.name}” silinsin mi? Kurulu modların yerinde kalır.` : t`“${p.name}” silinsin mi? Bu geri alınamaz.`, async () => { if (await act('paketimSil', p.id)) closeMine(); }) : h('div.satir', {}, btn(t`Paketi sil`, () => ask(del), { cls: 'yazi', disabled: off, 'data-k': 'paketimsil' })));
  }

  function versionPicker(M, versions) {
    return [versions.length > 0 && h('label.alan', {}, h('span', {}, t`Minecraft sürümü`),
      select(versions.map((v) => [v, M.local.includes(v) ? t`${v} (bilgisayarında var)` : v]), M.mc, (v) => changeVersion(v), Boolean(M.busy), 'modsurum')),
    M.mc && !M.local.includes(M.mc) && h('p.kucuk.soluk', {}, t`${M.mc} bilgisayarında yok. Sorun değil: Minecraft Launcher ilk açılışta kendisi indirir.`)];
  }

  // ---- hazır mod paketleri ----
  async function look(project, version) { const r = await act('paketBak', { project, version }, 'mod'); if (r) { st.pack = r; render(); scrollTo(0, 0); if (modern()) scroller().scrollTop = 0; } }
  const packSide = (M) => h('section.adim', {}, h('header', {}, h('h2', {}, t`Hazır mod paketleri`)), busyBar(M.busy), packBox(M), howToPlay(M));
  /** Bakılan paketin özeti, yoksa kurulu paket. */
  function packBox(M) {
    const p = st.pack, off = Boolean(M.busy), few = (l) => l.slice(0, 12).join(', ') + (l.length > 12 ? '…' : '');
    return p ? h('div.mododa', { 'data-k': 'paketozet' }, h('h3', {}, p.title), h('p.kucuk.soluk', {}, t`Minecraft ${p.mc}, ${nameOf(p.type)}, ${p.cf ? p.total : p.count} mod`),
        p.app ? h('p.kucuk', {}, t`Modlar CurseForge uygulamasından kopyalanır, hepsi paketin kendi sürümüdür.`) : p.cf && h('p.kucuk', {}, t`${p.count} mod Modrinth'te bulundu. Bu sürüme uyan en yenileri kurulur, paketin seçtiği sürümlerden farklı olabilir.`),
        p.rest?.length > 0 && h('div.uyari', {}, h('p.kucuk', {}, t`${p.rest.length} dosya Modrinth'te yok: ${few(p.rest)}`), h('p.kucuk', {}, t`Paketi kurduktan sonra bunları tek tek açıp indirebilirsin. Hepsi eklenmeden oyun açılmayabilir.`), h('div.satir.sar', {}, h('p.kucuk.doldur', {}, t`Tek tek uğraşma: paketi CurseForge uygulamasında kur, sonra buradan al.`), hand.fromApp('kucuk'))),
        p.missing > 0 && h('div.uyari', {}, h('p.kucuk', {}, t`${p.missing} mod henüz inmemiş. CurseForge'un bitirmesini bekle.`)),
        p.versions.length > 1 && h('label.alan', {}, h('span', {}, t`Paket sürümü`), select(p.versions.map((v) => [v.id, `${v.number} (${v.mc}, ${nameOf(v.type)})`]), p.version, (v) => look(p.project, v), off, 'paketsurum')),
        p.drop.length > 0 && h('p.kucuk', {}, h('b', {}, t`Listenden çıkacak`, ` (${p.drop.length}): `), few(p.drop)),
        p.files > 0 && h('p.kucuk.soluk', {}, t`${p.files} ayar dosyası da gelir. Sende aynı adlı dosya varsa önce yedeklenir.`),
        p.looks > 0 && h('p.kucuk.soluk', {}, t`${p.looks} shader ya da doku paketi de kurulur.`),
        p.jars.length > 0 && h('p.kucuk.soluk', {}, t`Paketin kendi içinden gelenler: ${few(p.jars)}`),
        (p.other.length > 0 || p.lost > 0) && h('div.uyari', {}, h('p.kucuk', {}, t`Paketin ${p.other.length + p.lost} modu Modrinth'ten alınamıyor, onlar kurulmaz: ${few([...p.other, ...(p.lost ? [`+${p.lost}`] : [])])}`)),
        h('p.kucuk.soluk', {}, t`Modlar program gibi çalışır. Yalnızca bilinen ve çok indirilen paketleri kur.`),
        h('div.satir.sar', {}, btn(M.pack?.version === p.version ? t`Kurulu` : t`Kur (${nf(p.mb)} MB)`, async () => { if (await (p.cf ? act('cfPaketKur', p.cf, 'mod') : act('paketKur', p.version, 'mod'))) { say(t`${p.title} kuruldu.`); st.pack = null; refind(); } }, { cls: 'ana', busy: 'mod', disabled: off || M.pack?.version === p.version, 'data-k': 'paketkur' }), btn(t`Vazgeç`, () => { st.pack = null; render(); }, { disabled: off })))
        : M.pack ? h('div.mododa', {}, h('p', {}, bold(t`Kurulu mod paketi: **${M.pack.title}** ${M.pack.number}`)), h('p.kucuk.soluk', {}, t`Minecraft ${M.mc}, ${nameOf(M.type)}, ${M.mods.length} mod`),
          hand.packRest(M), h('div.satir.sar', {}, M.pack.project && btn(t`Yeni sürümüne bak`, () => look(M.pack.project), { disabled: off, 'data-k': 'paketguncel' }), removePack()))
          : h('p.soluk', {}, t`Bir paket seç; modları, yükleyicisi ve ayarlarıyla birlikte kurulur. Odadayken paylaşırsan herkeste aynısı olur.`);
  }

  // ---- shader ve doku paketleri ----
  const helperOf = (M) => (M.type === 'forge' ? 'Oculus' : 'Iris');
  const looksWarn = (kind, M, helper = helperOf(M)) => kind === 'shader' && !getV().shaderMod && h('div.uyari', {}, h('p.kucuk', {}, t`Shader'lar ${helper} modu olmadan görünmez.`),
    h('div.satir', {}, btn(t`${helper} modunu kur`, () => addMod({ title: helper }, null, true), { cls: 'ana', busy: 'mod', disabled: Boolean(M.busy) || !M.found || !M.mc, 'data-k': 'shadermod' })));
  const looksRows = (list, off) => h('ul.modliste', {}, list.map((x) => h('li', { 'data-k': 'paket-' + x.project }, h('span.doldur', {}, x.title, h('span.kucuk.soluk', {}, ` ${x.number}`)), btn(t`Kaldır`, () => act('gorunumSil', x.project, 'gorunum'), { cls: 'yazi kucuk', disabled: off, 'data-k': 'gsil-' + x.project, title: t`${x.title} paketini kaldır` }))));
  /** CurseForge'dan indirilip eklenenler. */
  const looksByHand = (list, off) => h('ul.modliste', {}, list.map((x) => h('li', { 'data-k': 'elpaket-' + x.file }, h('span.doldur', {}, x.title, h('span.kucuk.soluk', {}, ' CurseForge')), btn(t`Kaldır`, () => act('gorunumElleSil', { kind: x.kind, file: x.file }, 'gorunum'), { cls: 'yazi kucuk', disabled: off, 'data-k': 'gelsil-' + x.file, title: t`${x.title} paketini kaldır` }))));
  const looksFolder = (kind) => btn(kind === 'shader' ? t`Shader klasörünü aç` : t`Doku klasörünü aç`, () => act('gorunumKlasor', kind), { disabled: !getV().mods.found, 'data-k': 'gklasor' });
  /** Modern görünümün sol sütunu için kurulu paketler. */
  const looksList = (kind) => { const K = getV().looks, list = K.list.filter((x) => x.kind === kind), own = K.hand.filter((x) => x.kind === kind); return list.length + own.length > 0 && [h('h3.suzbaslik', {}, kind === 'shader' ? t`Shader'ların` : t`Doku paketlerin`), list.length > 0 && looksRows(list, Boolean(K.busy)), own.length > 0 && looksByHand(own, Boolean(K.busy))]; };
  const looksSteps = (kind, M) => [h('header', {}, h('h2', { id: 'pencere-baslik' }, t`Oyunda açmak için`)), looksOrder(kind, M), h('div.satir', {}, looksFolder(kind))];
  const looksOrder = (kind, M) => h('ol.yapilacak', {}, kind === 'shader'
    ? [h('li', {}, bold(M.launcher ? t`Sol alttan **Nearlan** profilini seçip Oyna de.` : t`Sürüm listesinden **${M.versionId ?? helperOf(M)}** sürümünü seç.`)), h('li', {}, t`Seçenekler, Görüntü Ayarları, Shader Paketleri bölümüne gir ve paketi seç.`), h('li', {}, t`Oyun yavaşlarsa paketin ayarlarından düşük kaliteyi seç.`)]
    : [h('li', {}, t`Seçenekler, Kaynak Paketleri bölümüne gir.`), h('li', {}, t`Paketi sağ tarafa al ve Bitti'ye bas.`)]);
  function looksSide(kind, M) {
    const K = getV().looks, list = K.list.filter((x) => x.kind === kind), own = K.hand.filter((x) => x.kind === kind);
    return h('section.adim', {}, h('header', {}, h('h2', {}, kind === 'shader' ? t`Shader'ların` : t`Doku paketlerin`)),
      looksWarn(kind, M),
      busyBar(K.busy ?? (kind === 'shader' ? M.busy : null)),
      own.length > 0 && looksByHand(own, Boolean(K.busy)), list.length ? looksRows(list, Boolean(K.busy))
        : !own.length && h('p.soluk', {}, kind === 'shader' ? t`Henüz shader yok. Sağdan arayıp ekle.` : t`Henüz doku paketi yok. Sağdan arayıp ekle.`),
      !M.pack && versionPicker(M, M.versions ?? (M.mc ? [M.mc] : [])),
      h('div.oynama', {}, h('h3', {}, t`Oyunda açmak için`), looksOrder(kind, M)), h('div.satir', {}, looksFolder(kind)));
  }

  // ---- mod ekleme: gereken başka modlar varsa önce sorulur ----
  /** own: kendi paketimiz ya da null (kurulu modlar). shader: shader'lar için gereken mod. */
  async function addMod({ project, title }, own = null, shader = false) {
    const r = await act(shader ? 'shaderMod' : 'modGerek', shader ? undefined : { project, pack: own?.id }, 'mod');
    if (!r) return;
    const run = async () => { if (await (own ? act('paketimEkle', { id: own.id, project: r.project }, 'mod') : act('modEkle', r.project, 'mod'))) say(own ? t`${title} pakete eklendi.` : t`${title} kuruldu.`); };
    if (!r.needs.length && !r.clash.length) { run(); return; }
    openPane(() => [!r.needs.length ? h('header', {}, h('h2', { id: 'pencere-baslik' }, t`${title} kurulsun mu?`)) : h('header', {}, h('h2', { id: 'pencere-baslik' }, r.needs.length > 1 ? t`Bunun için ${r.needs.length} mod daha gerekiyor` : t`Bunun için bir mod daha gerekiyor`),
      h('p.soluk', {}, r.needs.length > 1 ? bold(t`**${title}** aşağıdaki modlar olmadan çalışmaz. Onlar da indirilsin mi?`) : bold(t`**${title}** aşağıdaki mod olmadan çalışmaz. O da indirilsin mi?`))),
    guard.before(r.clash),
    r.needs.length > 0 && h('ul.modsonuc.gerekenler', {}, r.needs.map((m) => h('li', { 'data-k': 'gerek-' + m.project }, picture(m), h('div', {}, siteButton(m), m.text && h('p.kucuk.soluk', {}, m.text)), h('span.boyut', {}, h('span.kucuk.soluk', {}, size(m.size)), guard.badge(m.safe, true))))),
    h('div.satir.sar.sonda', {}, btn(t`Vazgeç`, closePane, { cls: 'yazi', 'data-k': 'pencere-kapat' }), btn(r.needs.length ? t`Hepsini indir (${size(r.size)})` : t`Yine de kur`, () => { closePane(); run(); }, { cls: r.clash.length ? '' : 'ana', autofocus: !r.clash.length, 'data-k': 'gerek-evet' }))]);
  }

  // ---- arama ----
  const catNames = () => ({
    macera: t`Macera`, hayatta: t`Hayatta kalma`, hardcore: t`Hardcore`, canli: t`Canlılar`, dunya: t`Yeni diyarlar`, dekor: t`Dekorasyon`, buyu: t`Büyü`, teknoloji: t`Teknoloji`,
    ulasim: t`Ulaşım`, sosyal: t`Sosyal`, hiz: t`Performans`, arac: t`Araçlar`, savas: t`Savaş`, gorev: t`Görevli`, birlikte: t`Çok oyunculu`,
    gercekci: t`Gerçekçi`, fantastik: t`Fantastik`, cizgi: t`Çizgi film`, oyunagibi: t`Oyunun aslına yakın`, zayifpc: t`Zayıf bilgisayar`, sade: t`Sade`, temali: t`Temalı`,
  });
  /** Yeni liste gelene dek eskisi yerinde durur; liste silinip yeniden çizilirse sayfa zıplar. */
  function pickCat(s, cat) {
    if (s.cat === cat) return;
    s.cat = cat;
    clearTimeout(timer);
    const old = s.seen.get(seenKey(s));
    if (!old) return find();
    s.seq++;
    Object.assign(s, old, { searching: false, shown: cat });
    render();
  }
  function catRow(kind, s, names) {
    return h('div.kategoriler', { role: 'group', 'aria-label': t`Kategoriler` }, [[null, t`Tümü`], ...Object.keys(CATEGORIES[kind]).map((k) => [k, names[k]])].map(([k, text]) =>
      btn(text, () => pickCat(s, k), { cls: s.cat === k ? 'secili' : '', 'aria-pressed': String(s.cat === k), 'data-k': 'kat-' + (k ?? 'tumu') })));
  }
  /** Kurulu olanlar; own: kendi paketimizin içindekiler. */
  function have(kind, own = null) {
    const { mods: M, looks: K } = getV();
    return new Set(own ? own.mods.filter((m) => !m.auto).map((m) => m.project) : kind === 'mod' ? M.mods.filter((m) => !m.auto || M.pack).map((m) => m.project) : kind === 'paket' ? [M.pack?.project] : K.list.map((x) => x.project));
  }
  /** Listedeki ve mod sayfasındaki düğme: ekler, mod paketinde içine baktırır. */
  function addButton(m, kind, cls = '', own = null) {
    const { mods: M, looks: K } = getV(), off = Boolean(M.busy) || Boolean(K.busy), add = [icon('arti', 16), t`Ekle`];
    if (own) return btn(add, () => addMod(m, own), { cls, disabled: off, busy: 'mod', 'data-k': 'ekle-' + m.project, title: t`${m.title} modunu ekle` });
    if (kind === 'mod') return btn(add, () => addMod(m), { cls, disabled: off || !M.found, busy: 'mod', 'data-k': 'ekle-' + m.project, title: t`${m.title} modunu ekle` });
    if (kind === 'paket') return btn(t`Bak`, () => { delete st.pages.paket; look(m.project); }, { cls, disabled: off || !M.found, busy: 'mod', 'data-k': 'bak-' + m.project });
    return btn(add, async () => { if (await act('gorunumEkle', { kind, project: m.project }, 'gorunum')) say(t`${m.title} kuruldu.`); }, { cls, disabled: off || !M.found, busy: 'gorunum', 'data-k': 'gekle-' + m.project });
  }
  /** own: kendi paketimiz açıksa arama onun sürümüne göre yapılır ve modlar ona eklenir. */
  function browser(M, kind, own = null) {
    const at = own ?? M, s = own ? st.s.paketim : st.s[kind], names = catNames(), mod = kind === 'mod', mine = have(kind, own);
    const place = { mod: t`Mod ara (Modrinth, ${[nameOf(at.type), at.mc].filter(Boolean).join(', ')})`, paket: t`Mod paketi ara (Modrinth)`, shader: t`Shader ara (Modrinth)`, doku: t`Doku paketi ara (Modrinth, ${M.mc ?? ''})` }[kind];
    const hint = { mod: t`Örneğin minimap, voice chat, sodium`, paket: t`Örneğin fabulously optimized, cobblemon`, shader: t`Örneğin complementary, bsl, photon`, doku: t`Örneğin faithful, fresh animations` }[kind];
    const right = (m, cls) => (mine.has(m.project) && kind !== 'paket' ? h('span.kucuk.iyi', {}, own ? t`Pakette` : t`Kurulu`) : addButton(m, kind, cls, own)), where = { kind, own }, page = st.pages[own ? 'paketim' : kind];
    if (page && page.own === (own?.id ?? null)) return modPage(page, at, names, right(page, 'ana buyuk'), where);
    return h('section.adim.arama', { 'data-k': 'ara-' + (own ? 'paketim' : kind) },
      h('label.alan', {}, h('span', {}, place),
        h('input', { type: 'text', maxLength: 80, value: s.q, placeholder: hint, 'data-k': 'modara', spellcheck: false,
          oninput: (e) => { s.q = e.target.value; clearTimeout(timer); timer = setTimeout(find, 350); }, onkeydown: (e) => { if (e.key === 'Enter') { clearTimeout(timer); find(); } } })),
      catRow(kind, s, names),
      !s.hits ? h('p.soluk', { role: 'status' }, mod ? t`Modlar yükleniyor…` : t`Aranıyor…`) : !s.hits.length ? h('p.soluk', {}, !s.searching && s.cat && mod ? t`Bu kategoride ${nameOf(at.type)} ${at.mc} için uygun mod bulunamadı. Başka bir kategori ya da Minecraft sürümü dene.` : s.searching ? t`Aranıyor…` : mod ? t`Bu aramaya uyan ${nameOf(at.type)} ${at.mc} modu bulunamadı. Başka bir yükleyici ya da Minecraft sürümü dene.` : t`Bu aramaya uyan paket bulunamadı.`)
        : h('ul.modsonuc', { class: s.searching ? 'bekliyor' : '' }, s.hits.map((m) => h('li', { 'data-k': 'sonuc-' + m.project, onclick: (e) => { if (!e.target.closest('button') && !getSelection().toString()) visit(m, where); } },
          picture(m, { visit: () => visit(m, where) }), h('div', {}, titleButton(m, where), h('p.ozet', {}, m.text), h('p.kucuk.soluk', {}, [...m.cats.map((k) => names[k]), t`${compact(m.downloads)} indirme`].join(' · ')), mod && guard.badge(m.safe, true)),
          right(m)))),
      h('div.satir.sar', {}, s.hits && s.hits.length < s.total && s.hits.length > 0 && btn(t`Daha fazla göster`, () => find({ more: true }), { disabled: s.searching, 'data-k': 'moddaha' }),
        mod && !own ? hand.button(s.q) : !mod && hand.more(s.q, 'yazi')),
      mod && !own && hand.hint());
  }

  // ---- mod sayfası ----
  function whoNeeds([client, server]) {
    if (client === 'unsupported') return t`Yalnızca sunucuyu açan kişide`;
    if (server === 'unsupported') return t`Yalnızca isteyen oyuncuda`;
    if (client === 'required') return server === 'required' ? t`Sunucuda ve herkeste` : t`Oyuncuda, sunucuda şart değil`;
    return server === 'required' ? t`Sunucuda, oyuncuda şart değil` : t`İsteyende, kimsede şart değil`;
  }
  /** Açıklama parçaları: başlık, yazı ve art arda gelen maddeler. */
  function prose(parts) {
    const out = [];
    for (const { k, text } of parts) { if (k === 'li') { if (out.at(-1)?.localName !== 'ul') out.push(h('ul')); out.at(-1).append(h('li', {}, text)); } else out.push(h(k === 'h' ? 'h4' : 'p', {}, text)); }
    return out;
  }
  /** at: aranan sürüm, action: sağ üstteki düğme. Bilinenler hemen yazılır, gerisi gelince dolar. */
  function modPage(p, at, names, action, where) {
    const d = p.data, about = d ?? p, pics = d?.gallery ?? [], big = pics[p.pic], info = (k, v) => v && [h('dt', {}, k), h('dd', {}, v)];
    const back = { modlarim: t`← Modlarım` }[p.back] ?? (p.kind === 'mod' ? t`← Mod listesi` : t`← Listeye dön`);
    return h('section.adim.arama.sayfa', { 'data-k': 'modsayfa-' + p.project, 'aria-busy': String(!d && !p.error) }, h('div.satir', {}, btn(back, closeVisit, { cls: 'yazi', 'data-k': 'sayfageri' })),
      h('header.modbas', {}, about.icon ? h('button.resimdugme', { type: 'button', 'aria-label': t`Resmi büyüt`, title: t`Resmi büyüt`, onclick: () => viewer.open({ ...about, project: p.project }), 'data-k': 'simgebuyut' }, h('img', { src: about.icon, alt: '' })) : picture(about), h('div', {}, h('h2', {}, about.title), h('p.kucuk.soluk', {}, [d?.author, about.downloads !== null && t`${compact(about.downloads)} indirme`, ...about.cats.map((k) => names[k])].filter(Boolean).join(' · ')), d && p.kind === 'mod' && guard.badge(d.safe, true)), action),
      p.error && h('div.uyari.hata', { role: 'alert' }, h('p', {}, p.error), h('div.satir', {}, btn(t`Yeniden dene`, () => load(p)))),
      d && !d.version && h('p.uyari', {}, p.kind === 'mod' ? t`Bu modun ${nameOf(at.type)} ${at.mc} sürümü yok.` : t`Bu paketin uygun bir sürümü bulunamadı.`),
      big && h('div.galeri', { class: pics.length > 1 ? '' : 'tekresim' }, h('button.on', { type: 'button', 'aria-label': t`Resmi büyüt`, title: t`Resmi büyüt`, onclick: () => viewer.open(about, { list: pics, at: p.pic }), 'data-k': 'galeribuyut' }, h('img', { src: big.big, alt: big.title })), pics.length > 1 && h('div', { role: 'group', 'aria-label': t`Resimler` }, pics.map((g, i) => h('button', { type: 'button', class: i === p.pic ? 'secili' : '', 'aria-pressed': String(i === p.pic), 'aria-label': g.title || t`Resim ${i + 1}`, onclick: () => { p.pic = i; render(); }, 'data-k': 'resim-' + i }, h('img', { src: g.small, alt: '' }))))),
      h('div.ikili', {}, h('div.aciklama', {}, h('h3', {}, t`Ne işe yarar?`), h('p', {}, about.text), d ? [prose(d.body.parts), d.body.cut && h('p.kucuk.soluk', {}, t`Yazının devamı Modrinth sayfasında.`)] : !p.error && h('p.kucuk.soluk', { role: 'status' }, t`Sayfa yükleniyor…`)),
        h('aside.bilgi', {}, d && h('dl', {}, info(t`Sürüm`, d.version?.number), info(t`Güncelleme`, d.version?.date && new Date(d.version.date).toLocaleDateString(locale(), { dateStyle: 'medium' })), info(t`Boyut`, d.version?.size && size(d.version.size)), info(t`Kimde olmalı?`, d.sides && whoNeeds(d.sides))),
          d?.needs.length > 0 && h('div.birlikte', {}, h('h3', {}, t`Birlikte kurulur`), h('ul', {}, d.needs.map((m) => h('li', { 'data-k': 'birlikte-' + m.project }, picture(m), titleButton(m, where))))),
          btn(t`Modrinth sayfasını aç`, () => act('modSite', { id: p.project, site: p.kind === 'mod' ? undefined : 'proje' }), { cls: 'yazi', 'data-k': 'sayfasite' }))));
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
            : [h('span.doldur', {}, when(s.at), h('span.soluk', {}, ` · ${whys()[s.why] ?? ''} · ${size(s.size)}`), s.ok === true && h('span.kucuk.iyi', { title: t`Yedeğin bütün dosyaları okunup denetlendi.` }, ' · ', t`sağlam`), s.ok === false && h('span.kucuk.kotu', { title: t`Yedeğin bazı dosyaları okunamıyor.` }, ' · ', t`bozuk`)), btn(t`Bu ana dön`, () => ask(`don-${w.key}-${s.at}`), { disabled: off, 'data-k': 'don' })]))),
        w?.snaps.length > 0 && h('div.satir.sar', {}, w.snaps.length > 5 && btn(st.all === w.key ? t`Daha az göster` : t`Hepsini göster (${w.snaps.length})`, () => { st.all = st.all === w.key ? null : w.key; render(); }, { cls: 'yazi kucuk' }),
          confirmed('zsil-' + w.key) ? confirmRow(t`Bu dünyanın bütün yedekleri kalıcı olarak silinsin mi? Dünyanın kendisi silinmez.`, () => act('zamanSil', w.key, 'zaman')) : btn(t`Yedekleri sil`, () => ask('zsil-' + w.key), { cls: 'yazi kucuk', disabled: off, 'data-k': 'zsil-' + folder })))),
      T.bytes > 0 && h('p.kucuk.soluk', {}, t`Yedekler toplam ${size(T.bytes)} yer kaplıyor (en fazla 10 GB). Son 8 yedek ve son 14 günün her birinden bir tane tutulur.`)));
  }

  // ---- ekran ----
  /** Sayfanın en üstünde durması gereken uyarılar. */
  const alerts = (S, M) => [!S && getV().notice && h('div.uyari', { role: 'alert' }, tr(getV().notice)),
    !M.found && h('div.uyari.hata', { role: 'alert' }, h('p', {}, t`Minecraft bulunamadı. Oyunu bir kez açıp kapat ya da Minecraft klasörünü göster.`), h('div.satir', {}, btn(t`Klasörü seç`, () => act('modKlasorSec', undefined, 'mod'), { cls: 'ana' }), btn(t`Yeniden bak`, () => open()))),
    !M.versions && M.found && h('div.satir', {}, btn(t`Sürüm listesini yeniden al`, () => open(), { busy: 'modAc' })),
    ['mod', 'paket', 'shader', 'doku', 'harita'].includes(st.tab) && hand.box(M), ['mod', 'modlarim'].includes(st.tab) && missing(), st.tab === 'mod' && guard.danger()];
  const M2 = createModern({ mcLook, h, btn, act, say, nf, select, getV, render, openPane, closePane, st, LOADERS, nameOf, compact, catNames, picture, enlarge, titleButton, visit, addButton, modPage, have, changeVersion, removePack, askBox, busyBar, alerts, roomCard, looksRoom, steps, playable, hand, packBox, looksWarn, looksList, looksSteps, guard, pageOf: (tab) => st.pages[tab] });
  const maps = createMaps({ h, btn, act, say, bold, getV, render, busyBar, alerts, confirmRow, ask, confirmed, size, openOnServer: (f) => openOnServer(f) });
  // ---- görünüm seçimi ----
  const views = () => [['modern', t`Modern`, t`Raflar, resimler ve filtreler`], ['legacy', t`Legacy`, t`Sayfanın eski hâli`]];
  async function pickView(k) { document.getElementById('gorunumsec')?.hidePopover?.(); if (getV().settings.modView !== k && await act('ayar', { ad: 'modView', deger: k }, 'ayar-modView')) { st.pages = {}; if (document.querySelector('.ust > [data-k=modgeri], .mcsekme')) fill(); } }
  /** Küçük resmi çizimle anlatır; aynı seçim Ayarlar'da da var. */
  const viewCards = (where) => h('div.gorunumler', { role: 'group', 'aria-label': t`Modlar sayfasının görünümü` }, views().map(([k, name, text]) => h('button.gorunum', { type: 'button', class: (getV().settings.modView ?? 'modern') === k ? 'secili' : '', 'aria-pressed': (getV().settings.modView ?? 'modern') === k, 'data-k': `${where}-${k}`, onclick: () => pickView(k) },
    h('span.kucukresim', { class: k, 'aria-hidden': 'true' }, h('i'), h('i'), h('span', {}, Array.from({ length: k === 'modern' ? 6 : 5 }, () => h('i')))), h('b', {}, name), h('span.kucuk.soluk', {}, text))));
  const viewButton = (short) => [h('button.gorbtn', { type: 'button', class: short ? 'tek' : '', popovertarget: 'gorunumsec', title: t`Görünüm`, 'aria-label': t`Görünüm`, 'data-k': 'gorunumac' }, icon('sut'), !short && [h('span', {}, views()[0][1]), icon('asagi', 16)]),
    h('div.gorunumsec', { id: 'gorunumsec', popover: 'auto', 'data-k': 'gorunumsec' }, h('h3', {}, t`Bu sayfa nasıl görünsün?`), viewCards('gorunum'), h('p.kucuk.soluk', {}, t`İstediğin zaman değiştirebilirsin. Modların aynı kalır.`))];
  function modernScreen() {
    const V = getV(), M = V.mods, tab = st.tab, own = tab === 'paketim' ? V.packs.find((p) => p.id === st.mine.id) : null, count = M.mods.filter((m) => !m.auto).length + M.hand.length;
    return [h('header.ust.modernust', {}, btn(t`← Geri`, goBack, { cls: 'yazi', 'data-k': 'modgeri' }), M2.kindBox(go), h('div.itici'), viewButton(false),
      btn([icon('liste'), h('span', {}, count ? t`Modlarım (${count})` : t`Modlarım`)], () => go('modlarim'), { cls: tab === 'modlarim' ? 'simdi' : '', title: t`Modlarım`, 'data-k': 'modlarimagit' }), playButton('mcbaslat4', 'ana')),
    tab === 'dunya' ? timeMachine() : tab === 'harita' ? maps.page(V.session, M) : tab === 'modlarim' ? myMods(M) : tab === 'paketim' ? own ? h('div.modlar', {}, h('div.modsol', { 'data-k': 'sol-paketim' }, mySide(M, own)), browser(M, 'mod', own)) : myPacks(M, V.packs) : M2.body(M)];
  }
  /** Minecraft teması: başlık, üstte sekmeler, altında seçilen sayfa. Kendi modlarımız, paketlerimiz ve dünya yedekleri tek sekmede toplanır. */
  function mcScreen() {
    const V = getV(), M = V.mods, S = V.session, tab = st.tab, mine = ['modlarim', 'paketim', 'dunya'], count = M.mods.filter((m) => !m.auto).length + M.hand.length, now = modern() ? 'modern' : 'legacy', own = tab === 'paketim' ? V.packs.find((p) => p.id === st.mine.id) : null;
    const tabs = [['mod', t`Modlar`], ['paket', t`Mod paketleri`], ['shader', t`Shader`], ['doku', t`Doku paketleri`], ['harita', t`Haritalar`], ['modlarim', count ? t`Modlarım (${count})` : t`Modlarım`]];
    const inner = mine.includes(tab) && !own && !st.pages[tab] && h('div.tur.mcalt', { role: 'group', 'aria-label': t`Modlarım` }, [['modlarim', t`Modlarım`], ['paketim', t`Mod paketlerim`], ['dunya', t`Dünya yedekleri`]].map(([k, text]) => btn(text, () => go(k), { cls: tab === k ? 'secili' : '', 'aria-pressed': tab === k, 'data-k': 'alt-' + k })));
    const page = (x) => { x.firstChild.prepend(inner); return x; };
    return [pageTitle(t`Modlar`, h('div.tur.mcgor', { role: 'group', 'aria-label': t`Modlar sayfasının görünümü` }, [['modern', t`Modern`], ['legacy', t`Eski`]].map(([k, text]) => btn(text, () => pickView(k), { cls: now === k ? 'secili' : '', 'aria-pressed': now === k, 'data-k': 'gorunum-' + k }))), playButton('mcbaslat4')),
      h('nav.sekmeler.mcsekme', { 'aria-label': t`Minecraft için Modlar` }, tabs.map(([k, text]) => { const on = k === 'modlarim' ? mine.includes(tab) : tab === k; return btn(text, () => go(k), { cls: on ? 'secili' : '', 'aria-current': on ? 'page' : null, 'data-k': 'sekme-' + k }); })),
      tab === 'dunya' ? page(timeMachine()) : tab === 'harita' ? maps.page(S, M) : tab === 'modlarim' ? page(myMods(M)) : tab === 'paketim' ? own ? h('div.modlar', {}, h('div.modsol', { 'data-k': 'sol-paketim' }, mySide(M, own)), browser(M, 'mod', own)) : page(myPacks(M, V.packs)) : modern() ? M2.body(M) : h('div.modlar', {}, h('div.modsol', { 'data-k': 'sol-' + tab },
        alerts(S, M), S && (['shader', 'doku'].includes(tab) ? looksRoom(S) : roomCard(S, M)),
        tab === 'mod' ? modSide(M) : tab === 'paket' ? packSide(M) : looksSide(tab, M)), browser(M, tab))];
  }
  function screen() {
    if (mcLook()) return mcScreen();
    if (modern()) return modernScreen();
    const V = getV(), M = V.mods, tab = st.tab, S = V.session, own = tab === 'paketim' ? V.packs.find((p) => p.id === st.mine.id) : null;
    const tabs = [['mod', t`Modlar`, 'mod'], ['paket', t`Mod paketleri`, 'paket'], ['shader', t`Shader`, 'gunes'], ['doku', t`Doku paketleri`, 'resim'], ['harita', t`Haritalar`, 'harita'], ['dunya', t`Dünya yedekleri`, 'saat'], ['modlarim', t`Modlarım`, 'liste'], ['paketim', t`Mod paketlerim`, 'paketim']];
    return [h('header.ust', {}, btn(t`← Geri`, goBack, { cls: 'yazi', 'data-k': 'modgeri' }), h('nav.sekmeler', { 'aria-label': t`Minecraft için Modlar` }, tabs.map(([k, text, pic]) => btn([icon(pic), text], () => go(k), { cls: tab === k ? 'secili' : '', 'aria-current': tab === k ? 'page' : null, title: text, 'data-k': 'sekme-' + k }))), h('div.itici'), viewButton(true)),
      tab === 'dunya' ? timeMachine() : tab === 'harita' ? maps.page(S, M) : tab === 'modlarim' ? myMods(M) : tab === 'paketim' ? own ? h('div.modlar', {}, h('div.modsol', { 'data-k': 'sol-paketim' }, mySide(M, own)), browser(M, 'mod', own)) : myPacks(M, V.packs) : h('div.modlar', {}, h('div.modsol', { 'data-k': 'sol-' + tab },
        alerts(S, M),
        S && (['shader', 'doku'].includes(tab) ? looksRoom(S) : roomCard(S, M)),
        tab === 'mod' ? modSide(M) : tab === 'paket' ? packSide(M) : looksSide(tab, M)), browser(M, tab))];
  }
  /** Odadayken paylaşılan listeler varsa kısa haber. */
  /** Oyuna girmeden önce eksik kalanlar; her biri tek düğmeyle düzelir. Eksik yoksa hiçbir şey görünmez. */
  function ready(L, same) {
    const { fit } = getV();
    return [same && fit?.ver === false && h('div.modhaber', { 'data-k': 'hazirsurum' }, h('span.doldur', {}, h('b', {}, t`Mod yükleyicin eksik`), h('span.kucuk.soluk', {}, ' ', t`Modlar bu yüzden yüklenmez.`)), btn(t`Düzelt`, () => act('modEsitle', L.key, 'mod'), { cls: 'ana', busy: 'mod', 'data-k': 'hazirsurumd' })),
      fit?.ram && h('div.modhaber', { 'data-k': 'hazirbellek' }, h('span.doldur', {}, h('b', {}, t`Oyununun belleği az: ${nf(fit.ram[0], 1)} GB`), h('span.kucuk.soluk', {}, ' ', t`Bu kadar mod için ${nf(fit.ram[1])} GB gerekir. Önce Minecraft Launcher'ı kapat.`)), btn(t`${nf(fit.ram[1])} GB yap`, async () => { if (await act('hazirDuzelt', undefined, 'hazir2')) say(t`Ayarlandı. Minecraft'ı Nearlan profiliyle aç.`); }, { cls: 'ana', busy: 'hazir2', 'data-k': 'hazirbellekd' }))];
  }
  function notice(S, go) {
    const L = S.room?.mods, K = S.room?.looks, me = S.room?.members.find((m) => m.id === S.self), same = L && getV().mods.key === L.key;
    return [L && h('div.modhaber', {}, h('span.doldur', {}, h('b', {}, L.by === S.self ? t`Mod listen odada` : t`${L.byName} Minecraft modlarını paylaştı`), h('span.kucuk.soluk', {}, ' ', t`${L.mods.length} mod`, `, ${L.mc}`, same && [' · ', t`sende aynısı var`])),
      btn(same ? t`Modlar` : t`Bak ve eşitle`, () => go('mod'), { cls: same ? '' : 'ana', 'data-k': 'modhaber' })), ready(L, same),
    K && !me?.looks && h('div.modhaber', {}, h('b.doldur', {}, t`${K.byName} shader ve doku paketlerini paylaştı`), btn(t`Bak ve eşitle`, () => go('shader'), { cls: 'ana', 'data-k': 'gorunumhaber' })), !L && ready(null, false)];
  }
  /** Geçişler için: ekranın bölümü ve o bölümde açık olan sayfa. */
  const scene = () => `${st.tab}|${st.tab === 'paketim' ? st.mine.id : ''}`, part = () => st.pages[st.tab]?.project ?? (modern() ? M2.part() : null);
  return { open, search, screen, notice, scene, part, viewCards, addMod };
}
