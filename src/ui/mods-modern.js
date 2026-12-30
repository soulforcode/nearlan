// Modern mod sayfası: solda kategoriler ve filtreler, sağda raflar ve resimli kartlar. Kurma, oda ve mod sayfası mods.js'teki kodla yapılır.
import { t, tr } from './i18n.js';
import { CATEGORIES } from '../core/mod-categories.js';
import { GROUPS, SORTS } from '../core/mod-topics.js';
import { icon } from './icons.js';

const PICS = {
  boyut: 'dunya', biyom: 'yaprak', yapi: 'ev', koy: 'kapi', zindan: 'sandik', magara: 'harita', hayvan: 'pati', canavar: 'kisi', boss: 'kupa', silah: 'kilic', korku: 'ay', buyu: 'yildiz', teknoloji: 'ayar', yemek: 'gunes', tasit: 'ok', gorev: 'bayrak',
  mobilya: 'koltuk', blok: 'mod', depo: 'paket', harita: 'hedef', bilgi: 'soru', hiz: 'yardim', ses: 'goz', birlikte: 'sohbet',
};
const GROUP_PICS = { dunya: 'dunya', canli: 'kilic', oynanis: 'yildiz', insa: 'koltuk', yardimci: 'hedef' };
/** view: kesfet, konular, hepsi ya da konu. shown: ekrandaki listenin hangi kategoriye ait olduğu. */
const fresh = (view) => ({ view, topic: null, q: '', sort: null, who: '', hide: false, hits: null, next: 0, total: 0, open: false, more: false, other: null, searching: false, seq: 0, shown: null });
const md = { mod: fresh('kesfet'), paket: fresh('hepsi'), shader: fresh('hepsi'), doku: fresh('hepsi'), groups: new Set(), parts: new Set(), key: null, found: null, foundError: null, topics: {}, asked: new Set(), tries: 0, loaders: {} };

export function createModern({ mcLook, h, btn, act, say, nf, select, getV, render, openPane, closePane, st, LOADERS, nameOf, compact, catNames, picture, enlarge, titleButton, visit, addButton, modPage, have, changeVersion, removePack, askBox, busyBar, alerts, roomCard, looksRoom, steps, playable, hand, packBox, looksWarn, looksList, looksSteps, guard, pageOf }) {
  let timer = null;
  const isMod = () => st.tab === 'mod', S = () => md[st.tab];
  const topicNames = () => ({
    boyut: t`Yeni boyutlar`, biyom: t`Biyomlar ve doğa`, yapi: t`Yapılar`, koy: t`Köyler`, zindan: t`Zindanlar`, magara: t`Mağara ve okyanus`,
    hayvan: t`Hayvanlar`, canavar: t`Canavarlar`, boss: t`Boss savaşları`, silah: t`Silah ve zırh`, korku: t`Korku`,
    buyu: t`Büyü`, teknoloji: t`Teknoloji`, yemek: t`Çiftlik ve yemek`, tasit: t`Taşıtlar`, gorev: t`Görev ve yetenek`,
    mobilya: t`Mobilya`, blok: t`Yapı blokları`, depo: t`Depo ve çanta`,
    harita: t`Haritalar`, bilgi: t`Tarif ve bilgi`, hiz: t`Performans`, ses: t`Ses ve görüntü`, birlikte: t`Birlikte oynama`,
  });
  const groupNames = () => ({ dunya: t`Dünya`, canli: t`Canlılar ve savaş`, oynanis: t`Oynanış`, insa: t`İnşa`, yardimci: t`Yardımcılar` });
  const sortNames = () => ({ ilgi: t`En uygun sonuç`, indirme: t`En çok indirilen`, begeni: t`En çok beğenilen`, guncel: t`Yeni güncellenen`, yeni: t`Yeni çıkan` });
  const whoNames = () => ({ '': t`Fark etmez`, ben: t`Yalnızca bende`, herkes: t`Odadaki herkeste` });
  const kindNames = () => ({ mod: t`Modlar`, paket: t`Mod paketleri`, shader: t`Shader`, doku: t`Doku paketleri`, harita: t`Haritalar`, modlarim: t`Modlarım`, paketim: t`Mod paketlerim`, dunya: t`Dünya yedekleri` });
  /** Sıralama seçilmediyse aramada en uygun, listede en çok indirilen önce gelir. */
  const sortNow = (s) => s.sort ?? (s.q.trim() && !(isMod() && s.topic) ? 'ilgi' : 'indirme');
  const top = () => { const x = document.querySelector('.raflar'); if (x) x.scrollTop = 0; };

  // ---- veri ----
  async function find({ more = false } = {}) {
    const kind = st.tab, s = md[kind];
    if (!s) return;
    const seq = ++s.seq, at = `${s.view}|${s.topic ?? ''}`;
    s.searching = true;
    if (!more && s.shown !== at) Object.assign(s, { hits: null, other: null }); // başka kategorinin listesi bunun gibi görünmesin
    render();
    // Kurulu olanlar gizliyken sayfa boş kalmasın diye birkaç sayfa ileri bakılır.
    for (let turn = 0, next = more ? s.next : 0; turn < 4; turn++) {
      const r = await window.nearlan.yap('modGez', { kind, topic: s.topic, query: s.q.trim(), sort: sortNow(s), who: s.who || null, offset: next });
      if (seq !== s.seq) return;
      if (r.error) { say(tr(r.error)); s.hits ??= []; s.failed = true; break; }
      const v = r.value, old = next ? s.hits ?? [] : [], known = new Set(old.map((m) => m.project)), added = v.hits.filter((m) => !known.has(m.project));
      next += v.hits.length;
      Object.assign(s, { hits: [...old, ...added], next, total: v.total, open: Boolean(v.open), more: v.more, other: next > v.hits.length ? s.other : v.other, shown: at, failed: false });
      if (!s.more || !v.hits.length || !(s.hide && isMod()) || added.some((m) => !have('mod').has(m.project))) break;
    }
    s.searching = false;
    render();
  }
  async function discover() {
    const key = md.key;
    md.foundError = null;
    const r = await window.nearlan.yap('modKesfet');
    if (key !== md.key) return;
    if (r.error) md.foundError = tr(r.error); else md.found = r.value;
    render();
  }
  async function counts(keys) {
    const key = md.key, left = keys.filter((k) => !md.asked.has(k));
    if (!left.length) return;
    left.forEach((k) => md.asked.add(k));
    const r = await window.nearlan.yap('modKonular', left);
    if (key !== md.key) return;
    if (r.value) Object.assign(md.topics, r.value);
    const missing = left.filter((k) => !md.topics[k]);
    missing.forEach((k) => md.asked.delete(k));
    // Modrinth dakikada belli sayıda isteğe yanıt verir; kalanlar biraz sonra yeniden sorulur.
    if (missing.length && md.tries++ < 3) setTimeout(() => { if (key === md.key && isMod()) counts(missing); }, 20000);
    render();
  }
  async function loaders() {
    const mc = getV().mods.mc;
    if (!mc || md.loaders[mc]) return;
    md.loaders[mc] = {};
    const r = await window.nearlan.yap('modYukleyiciler');
    if (r.value && getV().mods.mc === mc) { md.loaders[mc] = r.value; render(); } else delete md.loaders[mc];
  }
  const keyOf = (M) => `${M.type}|${M.mc}`;
  /** Ekranda gereken ne eksikse onu ister. Sürüm değişmişse her şey yeniden alınır. */
  function load() {
    const M = getV().mods;
    if (md.key !== keyOf(M)) forget(keyOf(M));
    const s = S();
    if (!s || !M.mc) { render(); return; }
    if (isMod()) {
      if (s.view === 'kesfet' && !md.found) discover();
      if (s.view === 'konular' || mcLook()) counts(Object.values(GROUPS).flat());
      else if (md.groups.size) counts([...md.groups].flatMap((g) => GROUPS[g]));
      loaders();
    }
    if (['hepsi', 'konu'].includes(s.view) && !s.hits) find(); else render();
  }
  function forget(key = null) {
    Object.assign(md, { key, found: null, foundError: null, topics: {}, asked: new Set(), tries: 0 });
    for (const k of ['mod', 'paket', 'shader', 'doku']) { md[k].seq++; Object.assign(md[k], { hits: null, other: null, searching: false, shown: null }); }
  }
  /** Başka bir görünüme geçer; açık olan mod sayfası kapanır. */
  function show(view, topic = null, more = {}) {
    const s = S();
    clearTimeout(timer);
    delete st.pages[st.tab];
    const same = s.view === view && s.topic === topic && !s.q.trim() && !Object.keys(more).length; // aramadayken yeniden basınca liste baştan gelir
    Object.assign(s, { view, topic, ...(same ? {} : { q: '', sort: null }), ...more });
    if (!same) { s.seq++; s.searching = false; s.hits = null; }
    const box = document.querySelector('[data-k=modara]');
    if (box) box.value = s.q; // odaktaki kutuya ekran yenilenirken dokunulmaz
    load();
    top();
  }
  const change = (o) => { const s = S(); Object.assign(s, o); if (s.view === 'kesfet' || s.view === 'konular') s.view = 'hepsi'; delete st.pages[st.tab]; find(); top(); };
  function type(q) {
    const s = S();
    clearTimeout(timer);
    s.q = q;
    if (!q.trim() && s.sort === 'ilgi') s.sort = null;
    // Yazmaya başlayınca bütün modlarda aranır.
    timer = setTimeout(() => { if (['kesfet', 'konular'].includes(s.view)) { if (!s.q.trim()) return; s.view = 'hepsi'; } find(); top(); }, 350);
  }
  function search(q) { const s = md.mod; delete st.pages.mod; s.seq++; Object.assign(s, fresh('hepsi'), { seq: s.seq, q }); }

  // ---- seçim kutuları ----
  /** Klavye ve odak tarayıcının kendi seçim kutusundan gelir; yalnızca görünüşü bizimdir. */
  const combo = (label, face, items, value, on, key, cls = '') => h('select.acilan', { class: cls, 'aria-label': label, title: label, 'data-k': key, onchange: (e) => on(e.target.value) }, h('button', { type: 'button' }, face, icon('asagi', 16)),
    items.map((x) => (x ? h('option', { value: x[0], selected: x[0] === value }, x[2] && icon(x[2]), h('span', {}, x[1])) : h('hr'))));
  const TAB_PICS = { mod: 'mod', paket: 'paket', shader: 'gunes', doku: 'resim', harita: 'harita', modlarim: 'liste', paketim: 'paketim', dunya: 'saat' };
  function kindBox(go) {
    const names = kindNames(), item = (k) => [k, names[k], TAB_PICS[k]];
    return combo(t`Ne arıyorsun?`, [icon(TAB_PICS[st.tab]), h('b', {}, names[st.tab])], [...['mod', 'paket', 'shader', 'doku', 'harita'].map(item), null, ...['modlarim', 'paketim', 'dunya'].map(item)], st.tab, go, 'modsec', 'cesit');
  }

  // ---- sol sütun ----
  function sidebar(M) {
    const s = S(), mod = isMod(), names = mod ? topicNames() : catNames(), gnames = groupNames(), K = getV().looks;
    const item = (on, pic, text, go, key, extra) => h('li', {}, btn([pic && icon(pic), h('span', {}, text), extra], go, { cls: on ? 'secili' : '', 'aria-current': on ? 'true' : null, 'data-k': key }));
    const n = (k) => { const x = md.topics[k]; return x && h('small', {}, nf(x.n) + (x.more ? '+' : '')); };
    const group = (g) => {
      const open = md.groups.has(g), inside = GROUPS[g].includes(s.topic);
      return h('li', { 'data-k': 'grup-' + g }, h('button.gbas', { type: 'button', class: open || inside ? 'acik' : '', 'aria-expanded': open, 'data-k': 'gac-' + g, onclick: () => { if (open) md.groups.delete(g); else { md.groups.add(g); counts(GROUPS[g]); } render(); } }, icon(GROUP_PICS[g]), h('span', {}, gnames[g]), icon(open ? 'yukari' : 'asagi', 16)),
        open && h('ul.katlar.icli', {}, GROUPS[g].map((k) => item(s.topic === k, null, names[k], () => show('konu', k), 'konu-' + k, n(k)))));
    };
    const active = [s.topic, s.who, s.hide].filter(Boolean).length;
    return h('aside.solsuzgec', { 'data-k': 'solmodern-' + st.tab },
      h('div.suzgecic', {}, mod ? [h('ul.katlar', {}, item(s.view === 'kesfet', 'ev', t`Keşfet`, () => show('kesfet'), 'kesfet'), item(s.view === 'konular', 'sut', t`Bütün kategoriler`, () => show('konular'), 'konular'), item(s.view === 'hepsi', 'mod', t`Bütün modlar`, () => show('hepsi'), 'hepsi'),
        h('li', {}, btn([icon('indir'), h('span', {}, t`CurseForge'dan ekle`)], () => hand.open(s.q), { title: t`CurseForge tarayıcında açılır, indirdiğin modu Nearlan bulur.`, busy: 'elleBekle', 'data-k': 'curseforge' }))),
        h('h3.suzbaslik', {}, t`Kategoriler`), h('ul.katlar', {}, Object.keys(GROUPS).map(group)),
        h('h3.suzbaslik', {}, t`Filtreler`, active > 0 && [h('span.rozet', {}, nf(active)), btn(t`Hepsini temizle`, clear, { cls: 'yazi kucuk temizle', 'data-k': 'suztemiz' })]), filters(M, s)]
        : [h('h3.suzbaslik', {}, t`Kategoriler`), h('ul.katlar', {}, item(!s.topic, TAB_PICS[st.tab], t`Tümü`, () => show('hepsi'), 'hepsi'), Object.keys(CATEGORIES[st.tab]).map((k) => item(s.topic === k, null, names[k], () => show('konu', k), 'konu-' + k)), h('li', {}, hand.more(s.q))),
          st.tab === 'doku' && !M.pack && section('surum', t`Minecraft sürümü`, M.mc, versions(M)), st.tab !== 'paket' && looksList(st.tab)]),
      h('div.solalt', {}, busyBar(M.busy ?? K.busy), (mod || st.tab === 'paket') ? playable(M) && btn([icon('soru'), t`Nasıl oynarım?`], () => howTo(() => steps(getV().mods)), { cls: 'yazi', 'data-k': 'nasil' }) : btn([icon('soru'), t`Oyunda nasıl açarım?`], () => { const kind = st.tab; howTo(() => looksSteps(kind, getV().mods)); }, { cls: 'yazi', 'data-k': 'nasil' })));
  }
  const howTo = (body) => openPane(() => [body(), h('div.satir.sonda', {}, btn(t`Kapat`, closePane, { 'data-k': 'pencere-kapat' }))]);
  function clear() { const s = S(); Object.assign(s, { who: '', hide: false }); if (s.topic) show('hepsi', null, { who: '', hide: false }); else if (['hepsi', 'konu'].includes(s.view)) find(); else render(); }
  const section = (k, title, value, body) => {
    const open = md.parts.has(k);
    return h('section.suzbolum', { 'data-k': 'suz-' + k }, h('button.suzac', { type: 'button', 'aria-expanded': open, 'data-k': 'suzac-' + k, onclick: () => { open ? md.parts.delete(k) : md.parts.add(k); render(); } }, h('b', {}, title), !open && h('span.deger', {}, value), icon(open ? 'yukari' : 'asagi', 18)), open && h('div.suzici', {}, body));
  };
  const radios = (name, items, value, on, off) => h('div.secimler', { role: 'radiogroup' }, items.map(([k, text, note]) => h('label', {}, h('input', { type: 'radio', name, value: k, checked: k === value, disabled: off, 'data-k': `${name}-${k || 'hepsi'}`, onchange: () => on(k) }), h('span', {}, text), note && h('small', {}, note))));
  const versions = (M) => [select((M.versions ?? (M.mc ? [M.mc] : [])).map((v) => [v, M.local.includes(v) ? t`${v} (bilgisayarında var)` : v]), M.mc, (v) => changeVersion(v), Boolean(M.busy) || !M.versions, 'modsurum'),
    M.mc && !M.local.includes(M.mc) && h('p.kucuk.soluk', {}, t`${M.mc} bilgisayarında yok. Sorun değil: Minecraft Launcher ilk açılışta kendisi indirir.`)];
  function filters(M, s) {
    const off = Boolean(M.busy), n = md.loaders[M.mc] ?? {}, who = whoNames(), order = [...LOADERS].sort((a, b) => (n[b[0]] ?? 0) - (n[a[0]] ?? 0));
    return [M.pack ? h('section.suzbolum', { 'data-k': 'suz-paket' }, h('div.suzici', {}, h('b', {}, `${nameOf(M.type)} ${M.mc}`), h('p.kucuk.soluk', {}, t`${M.pack.title} paketi kurulu. Sürümü değiştirmek için önce paketi kaldır.`), removePack()))
      : [section('yukleyici', t`Mod yükleyici`, nameOf(M.type), radios('yukleyici', order.map(([k, x]) => [k, x, n[k] !== undefined && t`${nf(n[k])} adet mod`]), M.type, (k) => changeVersion(M.mc, k), off || !M.versions)),
        section('surum', t`Oyun sürümü`, M.mc ?? '–', versions(M))],
    section('kimde', t`Kimde olmalı?`, who[s.who], radios('kimde', Object.entries(who), s.who, (k) => change({ who: k }))),
    hideSwitch(s)];
  }
  const hideSwitch = (s) => h('label.salter', {}, h('span', {}, t`Kurulu olanları gizle`), h('input', { type: 'checkbox', role: 'switch', checked: s.hide, 'data-k': 'kurulugizle', onchange: (e) => { s.hide = e.target.checked; if (['hepsi', 'konu'].includes(s.view)) find(); else render(); } }));

  // ---- Minecraft temasında kategoriler üstte, hepsi bir arada durur ----
  function mcTopics(M) {
    const s = S(), mod = isMod(), names = mod ? topicNames() : catNames(), gnames = groupNames(), n = (k) => { const x = md.topics[k]; return x && h('small', {}, nf(x.n) + (x.more ? '+' : '')); };
    const link = (on, text, go, key, extra) => h('button.mckat', { type: 'button', class: on ? 'secili' : '', 'aria-pressed': on, onclick: go, 'data-k': key }, h('span', {}, text), extra);
    if (!mod) return h('div.mckatsira', { role: 'group', 'aria-label': t`Kategoriler` }, link(!s.topic, t`Tümü`, () => show('hepsi'), 'hepsi'), Object.keys(CATEGORIES[st.tab]).map((k) => link(s.topic === k, names[k], () => show('konu', k), 'konu-' + k)));
    return h('div.mckatlar', { role: 'group', 'aria-label': t`Kategoriler` }, Object.entries(GROUPS).map(([g, keys]) => h('div', { 'data-k': 'grup-' + g }, h('h3', {}, icon(GROUP_PICS[g]), h('span.t.yesil', {}, gnames[g])), keys.map((k) => link(s.topic === k, names[k], () => (s.topic === k ? show('kesfet') : show('konu', k)), 'konu-' + k, n(k))))));
  }
  /** Seyrek gereken işler ve seçimler; açılınca tek sıra olur. */
  function mcMore(M) {
    const s = S(), K = getV().looks, mod = isMod(), off = Boolean(M.busy), field = (text, x) => h('label.alan', {}, h('span', {}, text), x);
    const tools = [mod && s.view !== 'kesfet' && btn(t`Keşfet`, () => show('kesfet'), { cls: 'yazi', 'data-k': 'kesfet' }), mod && s.view !== 'hepsi' && btn(t`Bütün modlar`, () => show('hepsi'), { cls: 'yazi', 'data-k': 'hepsi' }), mod && btn(t`CurseForge'dan ekle`, () => hand.open(s.q), { cls: 'yazi', title: t`CurseForge tarayıcında açılır, indirdiğin modu Nearlan bulur.`, busy: 'elleBekle', 'data-k': 'curseforge' }), !mod && hand.more(s.q, 'yazi'),
      mod || st.tab === 'paket' ? playable(M) && btn(t`Nasıl oynarım?`, () => howTo(() => steps(getV().mods)), { cls: 'yazi', 'data-k': 'nasil' }) : btn(t`Oyunda nasıl açarım?`, () => { const kind = st.tab; howTo(() => looksSteps(kind, getV().mods)); }, { cls: 'yazi', 'data-k': 'nasil' })];
    return [md.filters && mod && h('div.mcsuzgec', { 'data-k': 'mcsuzgec' }, M.pack ? h('div', {}, h('p.kucuk.soluk', {}, t`${M.pack.title} paketi kurulu. Sürümü değiştirmek için önce paketi kaldır.`), removePack())
      : [field(t`Mod yükleyici`, select(LOADERS.map(([k, x]) => { const n = md.loaders[M.mc]?.[k]; return [k, n === undefined ? x : `${x} (${nf(n)})`]; }), M.type, (k) => changeVersion(M.mc, k), off || !M.versions, 'yukleyici')), field(t`Oyun sürümü`, versions(M))],
    field(t`Kimde olmalı?`, select(Object.entries(whoNames()), s.who, (k) => change({ who: k }), false, 'kimde')), hideSwitch(s)),
    st.tab === 'doku' && !M.pack && h('div.mcsuzgec', {}, field(t`Minecraft sürümü`, versions(M))), !mod && st.tab !== 'paket' && h('div.mckurulu', {}, looksList(st.tab)),
    busyBar(M.busy ?? K.busy), tools.some(Boolean) && h('div.satir.sar.mcisler', {}, tools)];
  }
  const mcFilter = (M, s) => { const n = [s.who, s.hide].filter(Boolean).length; return btn([h('span.soluk.kucuk', {}, t`Oyun`), `${nameOf(M.type)} ${M.mc ?? ''}`, n > 0 && h('span.rozet', {}, nf(n)), icon(md.filters ? 'yukari' : 'asagi', 16)], () => { md.filters = !md.filters; render(); }, { cls: 'mcoyun', title: t`Filtreler`, 'aria-expanded': Boolean(md.filters), 'data-k': 'suzac' }); };
  /** Kısa yazılı kart: resim, ad, konu, güvenlik ve düğme. */
  function mcCard(m, tag = null) {
    const [client, server] = m.sides, short = client === 'unsupported' ? t`Sunucuda` : client === 'required' && server === 'required' ? t`Herkeste` : client === 'required' || server === 'unsupported' ? t`Sana özel` : t`İsteğe bağlı`;
    return h('li.vitrin.mcvitrin', { 'data-k': 'kart-' + m.project, onclick: opens(m), title: m.text }, h('div.gorsel', { class: m.pic ? '' : 'bos', 'aria-hidden': 'true' }, m.pic ? h('img.buyur', { src: m.pic, alt: '', loading: 'lazy', ...enlarge(m, { what: 'pic', ...toPage(m) }) }) : picture(m, toPage(m))),
      h('div.vitrinalt', {}, titleButton(m, { kind: st.tab }), h('span.kucuk.soluk', {}, [tag, t`${compact(m.downloads)} indirme`].filter(Boolean).join(' · ')), h('div.mcbilgi', {}, isMod() && guard.badge(m.safe, true), isMod() && h('span.kucuk.soluk', { title: who(m.sides) }, short)), h('div.vitrinson', {}, action(m))));
  }

  // ---- kartlar ----
  function who([client, server]) {
    if (client === 'unsupported') return t`Yalnızca sunucuda olmalı`;
    if (client === 'required' && server === 'required') return t`Herkeste olmalı`;
    return client === 'required' || server === 'unsupported' ? t`Yalnızca sende olması yeter` : t`İsteğe bağlı`;
  }
  const opens = (m) => (e) => { if (!e.target.closest('button') && !getSelection().toString()) visit(m, { kind: st.tab }); };
  const toPage = (m) => ({ visit: () => visit(m, { kind: st.tab }) });
  const action = (m) => (st.tab !== 'paket' && have(st.tab).has(m.project) ? h('span.kucuk.iyi', {}, t`Kurulu`) : addButton(m, st.tab));
  /** Resmi olmayan modun yerinde kendi simgesi durur; kartların boyu değişmez. */
  const card = (m, tag = null) => h('li.vitrin', { 'data-k': 'kart-' + m.project, onclick: opens(m) }, h('div.gorsel', { class: m.pic ? '' : 'bos', 'aria-hidden': 'true' }, m.pic ? h('img.buyur', { src: m.pic, alt: '', loading: 'lazy', ...enlarge(m, { what: 'pic', ...toPage(m) }) }) : picture(m, toPage(m))),
    h('div.vitrinalt', {}, h('div.vitrinbas', {}, picture(m, toPage(m)), h('div', {}, titleButton(m, { kind: st.tab }), h('span.kucuk.soluk', {}, [tag, t`${compact(m.downloads)} indirme`].filter(Boolean).join(' · ')))), h('p.kucuk.soluk', {}, m.text), h('div.vitrinson', {}, action(m), isMod() && h('div.vitrinyan', {}, guard.badge(m.safe, true), h('span.kucuk.soluk', {}, who(m.sides))))));
  const small = (m) => h('li.ufak', { 'data-k': 'ufak-' + m.project, onclick: opens(m) }, picture(m, toPage(m)), h('div', {}, titleButton(m, { kind: st.tab }), h('span.kucuk.soluk', {}, t`${compact(m.downloads)} indirme`), isMod() && guard.badge(m.safe, true)), action(m));
  const ghosts = (n, cls) => Array.from({ length: n }, (_, i) => h('li.iskelet', { class: cls, 'data-k': 'iskelet-' + i, 'aria-hidden': 'true' }));
  const shelf = (title, list, draw, n, all, cls = '') => h('section.raf', { class: cls, 'data-k': 'raf-' + cls }, h('header', {}, h('h2', {}, title), btn([t`Hepsini gör`, icon('ok', 16)], all, { cls: 'yazi', 'data-k': 'hepsinigor-' + cls })), h('ul', { 'aria-busy': !list }, list ? list.map(draw) : ghosts(n, cls === 'onde' ? 'vitrin' : 'ufak')));

  // ---- sağ taraf ----
  function bar(M, s) {
    const names = sortNames(), now = sortNow(s), at = [nameOf(M.type), M.mc].filter(Boolean).join(' ');
    const place = { mod: s.topic ? t`${topicNames()[s.topic]} içinde ara` : t`Mod ara (${at})`, paket: t`Mod paketi ara`, shader: t`Shader ara`, doku: t`Doku paketi ara (${M.mc ?? ''})` }[st.tab];
    const list = Object.keys(SORTS).filter((k) => k !== 'ilgi').map((k) => [k, names[k]]);
    if (s.q.trim() && !(isMod() && s.topic)) list.unshift(['ilgi', names.ilgi]);
    return h('div.arabar', { role: 'search' }, h('div.arakutu', {}, icon('ara'), h('input', { type: 'text', maxLength: 80, value: s.q, placeholder: place, 'aria-label': place, 'data-k': 'modara', spellcheck: false, oninput: (e) => type(e.target.value), onkeydown: (e) => { if (e.key === 'Enter') { clearTimeout(timer); if (s.q.trim() || ['hepsi', 'konu'].includes(s.view)) change({}); } } })),
      s.view !== 'konular' && combo(t`Sıralama`, [h('span.soluk', {}, t`Sırala:`), h('span', {}, names[now])], list, now, (k) => change({ sort: k }), 'sirala', 'sirala'), mcLook() && isMod() && mcFilter(M, s));
  }
  function chips(s) {
    const l = [s.topic && [isMod() ? topicNames()[s.topic] : catNames()[s.topic], () => show('hepsi', null, { q: s.q, who: s.who, hide: s.hide })], s.who && [whoNames()[s.who], () => change({ who: '' })], s.hide && [t`Kurulu olanlar gizli`, () => { s.hide = false; find(); }]].filter(Boolean);
    return l.length > 0 && h('div.cipler', {}, l.map(([text, off]) => btn([text, icon('carpi', 14)], off, { title: t`${text} filtresini kaldır`, 'data-k': 'cip-' + text })));
  }
  function discoverPage() {
    if (md.foundError) return h('div.uyari.hata', { role: 'alert' }, h('p', {}, md.foundError), h('div.satir', {}, btn(t`Yeniden dene`, () => { discover(); render(); })));
    const d = md.found, names = topicNames();
    if (d && !d.popular.length) return h('p.soluk', {}, t`Bu sürüm için mod bulunamadı. Soldan başka bir oyun sürümü ya da mod yükleyici seç.`);
    const list = (k) => d && d[k].filter((m) => !(md.mod.hide && have('mod').has(m.project)));
    return [d?.look.length !== 0 && shelf(t`Göz atmaya değer`, d && d.look.slice(0, mcLook() ? 4 : 3), (m) => (mcLook() ? mcCard : card)(m, names[m.topic]), mcLook() ? 4 : 3, () => show(mcLook() ? 'hepsi' : 'konular'), 'onde'), shelf(t`En çok indirilenler`, list('popular'), small, 6, () => show('hepsi', null, { sort: 'indirme' }), 'cok'), d?.fresh.length !== 0 && shelf(t`Yeni güncellenenler`, list('fresh'), small, 3, () => show('hepsi', null, { sort: 'guncel' }), 'taze')];
  }
  function topicsPage() {
    const names = topicNames(), gnames = groupNames();
    return Object.entries(GROUPS).map(([g, keys]) => h('section.konular', { 'data-k': 'konular-' + g }, h('h2', {}, gnames[g]), h('ul', {}, keys.map((k) => {
      const x = md.topics[k];
      return h('li', {}, h('button.konukart', { type: 'button', onclick: () => show('konu', k), 'data-k': 'konukart-' + k }, icon(PICS[k], 20), h('span.konuad', {}, h('b', {}, names[k]), h('span.kucuk.soluk', {}, x ? t`${nf(x.n) + (x.more ? '+' : '')} adet mod` : '…')), h('span.konuresim', { 'aria-hidden': 'true' }, x?.icons.map((src) => h('img', { src, alt: '', loading: 'lazy' })))));
    }))));
  }
  /** Aranan mod var ama seçili sürümde yok. */
  function elsewhere(o, M) {
    const where = (w) => `${nameOf(w.type)} ${w.mc}`;
    return h('section.baskayerde', { role: 'status', 'data-k': 'baskayerde' }, picture(o), h('div', {}, titleButton(o, { kind: 'mod' }), h('p', {}, t`${where({ type: M.type, mc: M.mc })} için yok.`, ' ', o.works.length ? t`Şurada var: ${o.works.map(where).join(', ')}` : t`Yakın bir sürümde de bulunamadı.`)),
      o.works.length > 0 && !M.pack && h('div.satir.sar', {}, o.works.map((w, i) => btn(w.mc === M.mc ? t`${nameOf(w.type)} yükleyicisine geç` : t`Minecraft ${w.mc} sürümüne geç`, () => changeVersion(w.mc, w.type), { cls: i ? '' : 'ana', disabled: Boolean(M.busy), 'data-k': `gec-${w.type}-${w.mc}` }))));
  }
  function results(M, s) {
    const mod = isMod(), shown = s.hits?.filter((m) => !(mod && s.hide && have('mod').has(m.project))), count = nf(s.total) + (s.open ? '+' : ''), at = `${nameOf(M.type)} ${M.mc}`;
    const empty = () => h('div.adim', {}, h('p.soluk', {}, s.failed ? t`Liste alınamadı. İnternetini denetleyip yeniden dene.` : !mod ? t`Bu aramaya uyan paket bulunamadı.` : s.topic && s.q.trim() ? t`Bu kategoride aramana uyan mod yok.` : t`${at} için uygun mod bulunamadı.`),
      h('div.satir.sar', {}, s.failed && btn(t`Yeniden dene`, () => find()), mod && s.topic && s.q.trim() && btn(t`Bütün modlarda ara`, () => show('hepsi', null, { q: s.q }), { cls: 'ana', 'data-k': 'hepsindeara' }), mod && (s.who || s.hide) && btn(t`Filtreleri temizle`, clear, { 'data-k': 'bosaltemiz' })));
    return [mod && s.other && elsewhere(s.other, M),
      h('p.kucuk.soluk.kacmod', { role: 'status' }, !s.hits ? mod ? t`Modlar yükleniyor…` : t`Aranıyor…` : mod && shown.length > 0 && t`${at} için ${count} adet mod`),
      s.hits && !shown.length ? !s.searching && !s.other && empty() : h('section.raf.izgara', { 'data-k': 'izgara' }, h('ul', { class: s.searching && s.hits ? 'bekliyor' : '', 'aria-busy': s.searching }, shown ? shown.map((m) => (mcLook() ? mcCard : card)(m)) : ghosts(6, 'vitrin'))),
      h('div.satir.sar', {}, s.more && shown?.length > 0 && btn(t`Daha fazla göster`, () => find({ more: true }), { disabled: s.searching, 'data-k': 'moddaha' }), mod && s.hits && hand.button(s.q)),
      mod && s.hits && hand.hint()];
  }
  function content(M) {
    const V = getV(), s = S(), room = V.session, page = pageOf(st.tab), box = st.tab === 'paket' && packBox(M);
    if (page) return modPage(page, M, catNames(), st.tab !== 'paket' && have(st.tab).has(page.project) ? h('span.kucuk.iyi', {}, t`Kurulu`) : addButton(page, st.tab, 'ana buyuk'), { kind: st.tab });
    return h('div.raflar', { 'data-k': 'raflar-' + st.tab },
      h('div.haberler', {}, alerts(room, M), askBox(), room && (['shader', 'doku'].includes(st.tab) ? looksRoom(room) : roomCard(room, M)), box, st.tab === 'shader' && looksWarn('shader', M)),
      bar(M, s), mcLook() && [mcTopics(M), mcMore(M)], h('div.cipyeri', {}, chips(s)),
      h('div.raflaric', { 'data-k': `ic-${s.view}` }, !M.mc ? null : s.view === 'kesfet' ? discoverPage() : s.view === 'konular' ? topicsPage() : results(M, s)));
  }
  /** Sürüm başka bir yerden değişmiş ya da yeni öğrenilmiş olabilir (oda eşitlemesi, paket kurma, ilk açılış). */
  function body(M) {
    if (M.mc && md.key !== keyOf(M)) queueMicrotask(load);
    return h('div.yenimod', {}, !mcLook() && sidebar(M), content(M));
  }
  return { load, forget, search, kindBox, body, part: () => { const s = S(); return s ? `${s.view}|${s.topic ?? ''}` : ''; } };
}
