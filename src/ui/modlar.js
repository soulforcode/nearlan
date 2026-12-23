// "Minecraft için Modlar" ekranı. Yalnızca Minecraft içindir; diğer oyunlarda oda aynen çalışır.
const LOADERS = [['fabric', 'Fabric'], ['neoforge', 'NeoForge'], ['forge', 'Forge']];
const nameOf = (t) => LOADERS.find(([k]) => k === t)?.[1] ?? 'Fabric';
/** Odada "forge-47.4.32" gibi gelir; yalnız sayıysa Fabric'tir. */
const typeOf = (loader) => /^(neoforge|forge)-/.exec(loader ?? '')?.[1] ?? 'fabric';
const st = { q: '', hits: null, total: 0, searching: false, seq: 0, preview: null, ask: null, more: false };

/** Ortak yardımcıları arayuz.js verir; böylece ekran parçaları tek yerde kalır. */
export function createMods({ h, btn, act, say, nf, select, brand, getV, render, goBack }) {
  let timer = null;
  const compact = (n) => new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

  async function find({ more = false } = {}) {
    const seq = ++st.seq; // sürümü ana süreç bilir; buradaki durum birkaç an geriden gelebilir
    st.searching = true;
    render();
    const r = await window.nearlan.yap('modAra', { query: st.q.trim(), offset: more ? st.hits.length : 0 });
    if (seq !== st.seq) return;
    st.searching = false;
    if (r.error) say(r.error);
    else { st.hits = more ? [...st.hits, ...r.value.hits] : r.value.hits; st.total = r.value.total; }
    st.hits ??= [];
    render();
  }
  async function open() { if (await act('modAc')) find(); }
  async function changeVersion(mc, type = getV().mods.type, force = false) {
    st.ask = null;
    const M = getV().mods, same = mc === M.mc && type === M.type;
    const r = await act('modSurum', { mc, type, force }, 'mod');
    if (r?.missing) { st.ask = { mc: r.mc, type, missing: r.missing }; render(); } else if (r) { say(same ? 'Modlar güncel.' : `${nameOf(type)}, Minecraft ${r.mc} seçildi.`); if (!same) find(); }
  }

  function roomCard(S, M) {
    const R = S.room, L = R?.mods;
    if (!R) return null;
    const share = (text, cls) => btn(text, async () => { if (await act('modPaylas', true)) say('Listen odayla paylaşıldı.'); }, { cls, busy: 'modPaylas', disabled: !M.key || Boolean(M.busy), 'data-k': 'modpaylas' });
    if (!L) {
      return h('section.mododa', {}, h('h3', {}, 'Odadakilerle aynı modlar'),
        h('p.kucuk.soluk', {}, M.key ? 'Listeni paylaş; arkadaşların tek tıkla aynı modları kursun.' : 'Önce mod ekle ya da arkadaşının listesini paylaşmasını bekle.'),
        M.key && h('div.satir', {}, share('Listemi odayla paylaş', 'ana')));
    }
    const mine = L.by === S.self, same = M.key === L.key;
    const behind = R.members.filter((m) => m.online && !m.mods && m.id !== S.self).map((m) => m.name);
    const p = st.preview?.key === L.key ? st.preview : null;
    const line = (t, l) => l.length > 0 && h('p.kucuk', {}, h('b', {}, `${t} (${l.length}): `), l.join(', '));
    return h('section.mododa', {}, h('h3', {}, mine ? 'Listen odada paylaşılıyor' : `${L.byName} mod listesini paylaştı`),
      h('p.kucuk.soluk', {}, `Minecraft ${L.mc}, ${nameOf(typeOf(L.loader))}, ${L.mods.length} mod`),
      same ? h('p.kucuk.iyi', { role: 'status' }, behind.length ? `Senin modların listeyle aynı. Henüz eşitlemeyen: ${behind.join(', ')}` : 'Odadaki herkesin modları aynı.')
        : p ? h('div.adim', {}, line('Kurulacak', p.add), line('Sürümü değişecek', p.change), line('Listenden çıkacak', p.drop),
          p.mc !== M.mc && h('p.kucuk', {}, `Minecraft sürümün ${p.mc} olacak.`),
          p.type !== M.type && h('p.kucuk', {}, `Mod yükleyicin ${nameOf(p.type)} olacak.`),
          p.type !== 'fabric' && h('p.kucuk.soluk', {}, `${nameOf(p.type)} sende yoksa resmî kurulum programı arka planda çalıştırılır; 1-2 dakika sürebilir.`),
          h('div.satir.sar', {}, btn(p.mb ? `İndir ve eşitle (${nf(p.mb, 1)} MB)` : 'Eşitle', async () => { if (await act('modEsitle', p.key, 'mod')) { st.preview = null; say('Modların odayla aynı.'); find(); } }, { cls: 'ana', busy: 'mod', disabled: Boolean(M.busy), 'data-k': 'modesitle' }),
            btn('Vazgeç', () => { st.preview = null; render(); })))
          : h('div.satir', {}, btn('Farkları gör', async () => { const r = await act('modOnizle'); if (r) { st.preview = r; render(); } }, { cls: 'ana', busy: 'modOnizle', disabled: Boolean(M.busy), 'data-k': 'modonizle' })),
      L.other.length > 0 && h('div.uyari', {}, h('p.kucuk', {}, 'Bunlar Modrinth\'te yok, kendiliğinden inmez. Paylaşan kişiden nereden indirdiğini öğren: ', h('b', {}, L.other.join(', ')))),
      h('div.satir.sar', {}, !same && M.key && !mine && share('Benimkini paylaş', 'yazi'), (mine || S.owner) && btn('Paylaşımı kaldır', () => act('modPaylas', false), { cls: 'yazi', 'data-k': 'modkaldir' })));
  }

  function myList(M) {
    const off = Boolean(M.busy);
    const main = M.mods.filter((m) => !m.auto), extra = M.mods.filter((m) => m.auto);
    const versions = M.versions ?? (M.mc ? [M.mc] : []);
    return h('section.adim', {}, h('header', {}, h('h2', {}, 'Modların')),
      h('label.alan', {}, h('span', {}, 'Mod yükleyici'), select(LOADERS, M.type, (t) => changeVersion(M.mc, t), off || !M.versions, 'modtur')),
      h('p.kucuk.soluk', {}, M.type === 'fabric' ? 'Emin değilsen Fabric kalsın. Aradığın mod yoksa diğerlerini dene.' : `${nameOf(M.type)} ilk modla birlikte kendiliğinden kurulur (1-2 dakika).`),
      versions.length > 0 && h('label.alan', {}, h('span', {}, 'Minecraft sürümü'),
        select(versions.map((v) => [v, M.local.includes(v) ? `${v} (bilgisayarında var)` : v]), M.mc, (v) => changeVersion(v), off, 'modsurum')),
      M.mc && !M.local.includes(M.mc) && h('p.kucuk.soluk', {}, `${M.mc} bilgisayarında yok. Sorun değil: Minecraft Launcher ilk açılışta kendisi indirir.`),
      st.ask && h('div.uyari', {}, h('p.kucuk', {}, `Şu modların ${nameOf(st.ask.type)} ${st.ask.mc} sürümü yok: ${st.ask.missing.join(', ')}. Devam edersen kaldırılırlar.`),
        h('div.satir', {}, btn('Yine de geç', () => changeVersion(st.ask.mc, st.ask.type, true), { cls: 'ana', 'data-k': 'modzorla' }), btn('Vazgeç', () => { st.ask = null; render(); }))),
      off && h('div.bolum', { role: 'status' }, h('p.kucuk.soluk', {}, M.busy.text), h('progress', { max: 100, value: M.busy.pct, class: M.busy.pct === null ? 'belirsiz' : '' })),
      main.length ? h('ul.modliste', {}, main.map((m) => h('li', { 'data-k': 'kurulu-' + m.project }, h('span.doldur', {}, m.title, h('span.kucuk.soluk', { title: m.number }, ` ${m.number}`)),
        btn('Kaldır', () => act('modSil', m.project, 'mod'), { cls: 'yazi kucuk', disabled: off, 'data-k': 'sil-' + m.project, title: `${m.title} modunu kaldır` })))) : h('p.soluk', {}, 'Henüz mod yok. Sağdan arayıp ekle.'),
      extra.length > 0 && h('p.kucuk.soluk', {}, `Birlikte kurulan yardımcılar: ${extra.map((m) => m.title).join(', ')}`),
      M.foreign.length > 0 && h('div.uyari', {}, h('p.kucuk', {}, `Mod klasöründe Nearlan'ın kurmadığı ${M.foreign.length} dosya var. Bunlara dokunulmaz ama oyun onları da yükler.`),
        h('div.satir', {}, btn('Tanınanları listeye al', async () => { const r = await act('modTara', undefined, 'mod'); if (r) say(r.added ? `${r.added} mod listeye alındı.` : 'Bu sürüm için tanınan mod bulunamadı.'); }, { disabled: off, 'data-k': 'modtara' }))),
      M.key && h('div.oynama', {}, h('h3', {}, 'Modlarla oynamak için'), h('ol.yapilacak', {},
        h('li', {}, 'Minecraft Launcher açıksa kapatıp yeniden aç.'),
        h('li', {}, M.launcher ? 'Sol alttan ' : 'Sürüm listesinden ', h('b', {}, M.launcher ? 'Nearlan' : M.versionId), M.launcher ? ' profilini seçip Oyna de.' : ' sürümünü seç.'),
        h('li', {}, 'Eski dünyanı modlarla açmadan önce kopyasını al; geri dönüş her zaman mümkün olmaz.'))),
      h('div.satir.sar', {}, main.length > 0 && btn('Modları güncelle', () => changeVersion(M.mc), { disabled: off, 'data-k': 'modguncel' }),
        btn('Mod klasörünü aç', () => act('modKlasor'), { 'data-k': 'modklasor', disabled: !M.found }), btn('Klasörü değiştir', () => act('modKlasorSec', undefined, 'mod'), { cls: 'yazi', disabled: off, 'data-k': 'modklasorsec' })),
      h('p.kucuk.soluk.yol', {}, M.dir));
  }

  function browser(M) {
    const have = new Set(M.mods.filter((m) => !m.auto).map((m) => m.project));
    return h('section.adim.arama', {},
      h('label.alan', {}, h('span', {}, `Mod ara (Modrinth, ${nameOf(M.type)}${M.mc ? `, ${M.mc}` : ''})`),
        h('input', { type: 'text', maxLength: 80, value: st.q, placeholder: 'Örneğin minimap, voice chat, sodium', 'data-k': 'modara', spellcheck: false,
          oninput: (e) => { st.q = e.target.value; clearTimeout(timer); timer = setTimeout(find, 350); }, onkeydown: (e) => { if (e.key === 'Enter') { clearTimeout(timer); find(); } } })),
      !st.hits ? h('p.soluk', { role: 'status' }, 'Modlar yükleniyor…') : !st.hits.length ? h('p.soluk', {}, st.searching ? 'Aranıyor…' : `Bu aramaya uyan ${nameOf(M.type)} ${M.mc} modu bulunamadı. Başka bir yükleyici ya da Minecraft sürümü dene.`)
        : h('ul.modsonuc', { class: st.searching ? 'bekliyor' : '' }, st.hits.map((m) => h('li', { 'data-k': 'sonuc-' + m.project },
          m.icon ? h('img', { src: m.icon, alt: '', width: 44, height: 44 }) : h('span.simgesiz', { 'aria-hidden': 'true' }, [...m.title][0] ?? ''),
          h('div', {}, h('button.baslik', { type: 'button', onclick: () => act('modSite', { id: m.project }), title: 'Modrinth sayfasını aç' }, m.title), h('p.kucuk.soluk', {}, m.text), h('p.kucuk.soluk', {}, `${compact(m.downloads)} indirme`)),
          have.has(m.project) ? h('span.kucuk.iyi', {}, 'Kurulu') : btn('Ekle', async () => { if (await act('modEkle', m.project, 'mod')) say(`${m.title} kuruldu.`); }, { disabled: Boolean(M.busy) || !M.found, 'data-k': 'ekle-' + m.project, title: `${m.title} modunu ekle` })))),
      h('div.satir.sar', {}, st.hits && st.hits.length < st.total && st.hits.length > 0 && btn('Daha fazla göster', () => find({ more: true }), { disabled: st.searching, 'data-k': 'moddaha' }),
        btn('CurseForge\'da ara', () => act('modSite', { site: 'curseforge', query: st.q.trim() }), { cls: 'yazi', 'data-k': 'modcf' })),
      h('p.kucuk.soluk', {}, `CurseForge uygulamalara anahtarsız indirme izni vermiyor. Oradan indirdiğin .jar dosyasını mod klasörüne at (${nameOf(M.type)} sürümü olmalı), sonra “Tanınanları listeye al”a bas.`));
  }

  function screen() {
    const V = getV(), M = V.mods;
    return [h('header.ust', {}, btn('← Geri', goBack, { cls: 'yazi', 'data-k': 'modgeri' }), brand(), h('span.kucuk.soluk', {}, 'Minecraft için Modlar')),
      h('div.modlar', {}, h('div.modsol', {},
        !V.session && V.notice && h('div.uyari', { role: 'alert' }, V.notice),
        !M.found && h('div.uyari.hata', { role: 'alert' }, h('p', {}, 'Minecraft bulunamadı. Oyunu bir kez açıp kapat ya da Minecraft klasörünü göster.'), h('div.satir', {}, btn('Klasörü seç', () => act('modKlasorSec', undefined, 'mod'), { cls: 'ana' }), btn('Yeniden bak', open))),
        !M.versions && M.found && h('div.satir', {}, btn('Sürüm listesini yeniden al', open, { busy: 'modAc' })),
        V.session && roomCard(V.session, M), myList(M)), browser(M))];
  }
  /** Odadayken paylaşılan liste varsa kısa haber. */
  function notice(S, go) {
    const L = S.room?.mods;
    if (!L) return null;
    const same = getV().mods.key === L.key;
    return h('div.modhaber', {}, h('span.doldur', {}, h('b', {}, L.by === S.self ? 'Mod listen odada' : `${L.byName} Minecraft modlarını paylaştı`), h('span.kucuk.soluk', {}, ` ${L.mods.length} mod, ${L.mc}${same ? ' · sende aynısı var' : ''}`)),
      btn(same ? 'Modlar' : 'Bak ve eşitle', go, { cls: same ? '' : 'ana', 'data-k': 'modhaber' }));
  }
  return { open, screen, notice };
}
