// Haritalar sayfası: tür seçimi ve arama (CurseForge kişinin tarayıcısında açılır), indirilen haritaların listesi.
import { t } from './i18n.js';
import { icon } from './icons.js';

/** Sitede kendi sayfası olan türler page ile, diğerleri aramayla açılır. */
const KINDS = [['adventure', 'bayrak', { page: 'adventure' }], ['parkour', 'ok', { page: 'parkour' }], ['puzzle', 'soru', { page: 'puzzle' }], ['survival', 'kazma', { q: 'survival' }], ['horror', 'ay', { q: 'horror' }], ['creation', 'ev', { page: 'creation' }], ['skyblock', 'dunya', { q: 'skyblock' }], ['minigame', 'kupa', { q: 'minigame' }]];

export function createMaps({ h, btn, act, say, bold, getV, render, busyBar, alerts, confirmRow, ask, confirmed, size, openOnServer }) {
  const st = { q: '' };
  const names = () => ({ adventure: t`Macera`, parkour: t`Parkur`, puzzle: t`Bulmaca`, survival: t`Hayatta kalma`, horror: t`Korku`, creation: t`Şehirler ve yapılar`, skyblock: 'Skyblock', minigame: t`Mini oyunlar` });
  const open = (o) => act('elleBekle', { kind: 'harita', ...o });
  const mine = () => getV().worlds.saves.filter((x) => x.map).sort((a, b) => b.at - a.at);
  /** Sunucuyu bu bilgisayar açacaksa harita doğrudan sunucu seçimine götürülür. */
  const canHost = () => { const V = getV(), S = V.session; return Boolean(S?.isHost && S.net === 'hazir' && !V.mc.active && S.room?.kind !== 'diger'); };
  function card(x, off) {
    const key = 'hsil-' + x.folder;
    if (confirmed(key)) return h('li.haritasor', { 'data-k': 'harita-' + x.folder }, confirmRow(t`“${x.name}” ve içinde oynadıkların Geri Dönüşüm Kutusu'na taşınsın mı?`, async () => { if (await act('haritaSil', x.folder, 'dunya')) say(t`Harita kaldırıldı.`); }));
    return h('li', { 'data-k': 'harita-' + x.folder }, h('span.simgesiz', { 'aria-hidden': 'true' }, icon('harita', 20)),
      h('div', {}, h('b', {}, x.name), h('p.kucuk.soluk', {}, [x.mc && `Minecraft ${x.mc}`, x.size > 0 && size(x.size)].filter(Boolean).join(' · ')), x.art && h('p.kucuk.soluk', { title: t`Tek kişilik oyunda kendiliğinden açılır, sunucuda görünmez.` }, t`Kendi doku paketi var`)),
      h('div.satir', {}, canHost() && btn(t`Sunucuda aç`, () => openOnServer(x.folder), { cls: 'ana', disabled: off, 'data-k': 'hsunucu-' + x.folder }), btn(t`Kaldır`, () => ask(key), { cls: 'yazi kucuk', disabled: off, 'data-k': key })));
  }
  function page(S, M) {
    const W = getV().worlds, list = mine(), off = Boolean(W.busy), n = names();
    return h('div.zaman', {}, h('div.ic', { 'data-k': 'haritalar' }, h('header', {}, h('h2', {}, t`Haritalar`), h('p.soluk', {}, t`Bir tür seç, site tarayıcında açılsın. İndirdiğin haritayı Nearlan bulur ve Minecraft'ına ekler.`)),
      alerts(S, M), busyBar(W.busy),
      h('section.konular', {}, h('ul.haritatur', {}, KINDS.map(([k, pic, o]) => h('li', {}, h('button.konukart', { type: 'button', onclick: () => open(o), 'data-k': 'htur-' + k }, icon(pic, 20), h('span.konuad', {}, h('b', {}, n[k]))))))),
      h('form.satir.haritaara', { role: 'search', onsubmit: (e) => { e.preventDefault(); open({ q: st.q }); } }, h('input.doldur', { type: 'text', maxLength: 80, value: st.q, placeholder: t`Harita adı ya da konusu`, 'aria-label': t`Harita ara`, 'data-k': 'haritaara', spellcheck: false, oninput: (e) => { st.q = e.target.value; } }), btn([icon('ara', 16), t`CurseForge'da ara`], () => open({ q: st.q }), { busy: 'elleBekle', 'data-k': 'haritaarab' })),
      list.length > 0 && h('section.adim', { 'data-k': 'haritaliste' }, h('h3', {}, t`İndirdiğin haritalar (${list.length})`), h('ul.modkartlar.haritalar', {}, list.map((x) => card(x, off))),
        h('p.kucuk.soluk', {}, canHost() ? t`Tek başına oynamak istersen Minecraft'ta Tek Oyunculu listesinde de görünür.` : t`Odada sunucuyu açarken bu haritaları seçebilirsin. Tek başına oynamak için Minecraft'ta Tek Oyunculu listesine bak.`))));
  }
  return { page, open };
}
