// Modlarım sayfasındaki araçlar: güncelleme sonucu, mod ayarları, tarif kitabı, kullanılmayan modlar ve değişiklik günlüğü. Hepsi açılır pencerede durur.
import { locale, t, tr } from './i18n.js';
import { icon } from './icons.js';

const MANY = 60, WAIT = 250;
const st = { log: null, files: null, q: '', file: null, edits: new Map(), raw: false, text: '', fq: '', unused: null, folder: '', find: '', hits: null, total: 0, recipe: null, trail: [], pick: null, seq: 0 };

export function createModTools({ h, btn, act, say, nf, select, bold, getV, render, openPane, closePane, confirmRow, ask, confirmed, openSlow }) {
  const head = (title, text) => h('header', {}, h('h2', { id: 'pencere-baslik' }, title), text && h('p.kucuk.soluk', {}, text));
  const foot = (...more) => h('div.satir.sar.sonda', {}, ...more, btn(t`Kapat`, closePane, { 'data-k': 'pencere-kapat' }));
  const wait = (text) => h('p.soluk', { role: 'status' }, text);
  const search = (key, value, label, set) => h('input', { type: 'text', maxLength: 60, value, placeholder: label, 'aria-label': label, autocomplete: 'off', spellcheck: false, 'data-k': key, oninput: (e) => set(e.target.value) });
  const words = (s) => s.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  const title = (s) => { const x = words(s); return x.charAt(0).toUpperCase() + x.slice(1); };

  // ---- güncelleme ----
  async function update() {
    const n = await act('guvenliGuncelle', undefined, 'mod');
    if (n === 0) say(t`Modların hepsi zaten güncel.`); else if (n) say(t`${n} mod güncellendi.`);
  }
  /** Güncellemeden sonra sunucunun bir kez açılması beklenir; sonuç burada söylenir. */
  function note() {
    const { safe } = getV(), { trial, result } = safe;
    if (result) {
      const bad = result.is === 'donemedi', hide = btn(t`Tamam`, () => act('guncelleGizle'), { 'data-k': 'gunctamam' });
      return h('div.uyari', { class: bad ? 'hata' : '', role: 'status', 'data-k': 'guncsonuc' }, h('p', {}, result.is === 'oldu' ? t`Güncellenen modlarla sunucu açıldı, sorun yok.` : bad ? (result.open ? t`Yeni modlarla sunucu açılmadı. Eski modlara dönmek için Minecraft'ı kapat, sonra yeniden dene.` : t`Yeni modlarla sunucu açılmadı ve eski modlara dönülemedi. Yeniden dene.`) : result.auto ? t`Yeni modlarla sunucu açılmadı, bu yüzden eski modlarına dönüldü. Sunucuyu yeniden açabilirsin.` : t`Eski modlarına dönüldü.`),
        h('div.satir', {}, bad && btn(t`Eski modlara dön`, () => act('guncelleGeri', undefined, 'mod'), { cls: 'ana', busy: 'mod', 'data-k': 'guncgeri2' }), hide));
    }
    return null;
  }
  const trial = () => { const x = getV().safe.trial; return x && h('p.kucuk.soluk', { 'data-k': 'guncdeneme' }, t`${x.n} mod güncellendi. Sunucu bir sonraki açılışta açılmazsa eski modlara kendiliğinden dönülür.`, ' ', x.saved ? t`Dünyanın yedeği alındı.` : null, ' ', btn(t`Şimdi geri al`, () => act('guncelleGeri', undefined, 'mod'), { cls: 'yazi kucuk', busy: 'mod', 'data-k': 'guncgeri' })); };

  // ---- değişiklik günlüğü ----
  const kinds = () => ({ ekle: t`eklendi`, cikar: t`çıkarıldı`, guncelle: t`güncellendi`, kapat: t`kapatıldı`, ac: t`açıldı` });
  async function openLog() { st.log = null; openPane(logPane); st.log = (await act('modGunluk')) ?? []; if (!Array.isArray(st.log)) st.log = []; render(); }
  const logPane = () => [head(t`Değişiklik günlüğü`, t`Bir şey bozulursa en son neyin değiştiğine buradan bakabilirsin.`),
    !st.log ? wait(t`Bilgiler alınıyor…`) : !st.log.length ? h('p.soluk', {}, t`Henüz değişiklik yok. Bundan sonra eklediğin, çıkardığın ve güncellediğin modlar burada görünecek.`)
      : h('div.ma-gunluk', {}, st.log.map((x) => h('section', { 'data-k': 'mg-' + x.at }, h('h3', {}, new Date(x.at).toLocaleString(locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }), x.back && h('span.kucuk.soluk', {}, ' · ', t`eski modlara dönüldü`)),
        h('ul', {}, x.list.slice(0, 40).map(([k, name, from, to]) => h('li', {}, h('span', {}, name), h('span.kucuk.soluk', {}, kinds()[k], k === 'guncelle' && from && to && from !== to ? `: ${from} → ${to}` : ''))), x.list.length > 40 && h('li.soluk.kucuk', {}, t`ve ${x.list.length - 40} mod daha`))))), foot()];

  // ---- kullanılmayan modlar ----
  function openUnused() { st.unused = null; st.folder = ''; openPane(unusedPane); }
  async function lookUnused() { const r = await act('modKullanim', st.folder || undefined); if (r?.unused) { st.unused = r; render(); } }
  function unusedPane() {
    const { usage, worlds } = getV(), r = st.unused;
    return [head(t`Kullanılmayan modlar`, t`Dünyanın içine bakılır; bloğu, eşyası ya da canlısı hiç bulunmayan modlar gösterilir. Hiçbir şey kendiliğinden silinmez.`),
      usage ? h('div.bolum', { role: 'status' }, h('p.kucuk.soluk', {}, t`Dünyaya bakılıyor… %${usage.pct}`), h('progress', { max: 100, value: usage.pct }), h('div.satir', {}, btn(t`Durdur`, () => act('modKullanimDur'), { cls: 'yazi', 'data-k': 'kudur' })))
        : [!r && worlds.saves.length > 0 && h('label.alan', {}, h('span', {}, t`Hangi dünyaya bakılsın?`), select([['', t`Sunucunun dünyası`], ...worlds.saves.map((w) => [w.folder, w.name])], st.folder, (v) => { st.folder = v; render(); }, false, 'kudunya')),
          r && [h('p', {}, r.unused.length ? bold(t`**${r.name}** dünyasında ${r.unused.length} modun izi yok.`) : bold(t`**${r.name}** dünyasında bütün modların izi var. Çıkarılacak bir şey yok.`)),
            r.unused.length > 0 && h('ul.sp-liste', {}, r.unused.map((m) => h('li', { 'data-k': 'ku-' + m.file, class: 'ma-sar' }, h('span.doldur', {}, m.title, h('br'), h('span.kucuk.soluk', {}, m.users.length ? t`Bunu kullanan modlar var: ${m.users.join(', ')}. Onlar da kapanır.` : t`${m.things} blok ve eşya ekliyor, hiçbiri kullanılmamış.`)), m.off ? h('span.kucuk.iyi', {}, t`Kapatıldı`) : btn(t`Kapat`, () => ask('ku-' + m.file), { cls: 'yazi', 'data-k': 'kuk-' + m.file }),
              confirmed('ku-' + m.file) && confirmRow(t`${m.title} kapatılsın mı? Modlarım sayfasının altından yeniden açabilirsin.`, async () => { if (await act('modKapat', m.file, 'mod')) { m.off = true; say(t`${m.title} kapatıldı.`); } })))),
            r.plain > 0 && h('p.kucuk.soluk', {}, t`${r.plain} mod blok ya da eşya eklemiyor (yardımcılar, görünüm ve hız modları). Onların kullanılıp kullanılmadığı dünyadan anlaşılamaz.`)]],
      foot(!usage && btn(r ? t`Yeniden bak` : t`Şimdi bak`, lookUnused, { cls: 'ana', busy: 'modKullanim', 'data-k': 'kubak' }))];
  }

  // ---- mod ayarları ----
  async function openConfig() { Object.assign(st, { files: null, file: null, q: '' }); openPane(configPane); const r = await act('ayarListe'); if (r?.files) { st.files = r; render(); } }
  const fileName = (rel) => title(rel.split('/').at(-1).replace(/\.\w+$/, '').replace(/[-_](common|server|client|config)$/i, ' $1'));
  function show(file) { Object.assign(st, { file, edits: new Map(), raw: !file.items, text: file.text, fq: '' }); render(); document.getElementById('pencere')?.scrollTo?.(0, 0); }
  async function openFile(rel) { const r = await act('ayarAc', rel, 'ayarAc'); if (r?.rel) show(r); }
  async function saveFile() {
    const f = st.file, o = st.raw ? { text: st.text } : { edits: [...st.edits.values()] };
    const r = await act('ayarYaz', { rel: f.rel, sum: f.sum, ...o });
    if (r?.rel) { show(r); say(st.files.live ? t`Kaydedildi. Sunucu yeniden açılınca geçerli olur.` : t`Kaydedildi. Sunucuyu açınca geçerli olur.`); }
  }
  function configPane() {
    if (st.file) return filePane(st.file);
    const F = st.files, q = st.q.trim().toLowerCase(), list = F?.files.filter((f) => !q || words(f.rel).toLowerCase().includes(q)) ?? [];
    return [head(t`Mod ayarları`, F?.world ? t`${F.world} sunucusunun ayarları. Değişiklikler sunucu yeniden açılınca geçerli olur.` : null),
      !F ? wait(t`Bilgiler alınıyor…`) : !F.files.length ? h('p.soluk', {}, t`Henüz ayar dosyası yok. Modlar bu dosyaları sunucu ilk kez açılınca oluşturur; sunucuyu bir kez açıp yeniden bak.`)
        : [search('mafiltre', st.q, t`Mod ara`, (v) => { st.q = v; render(); }), h('ul.ma-dosya', {}, list.slice(0, MANY).map((f) => h('li', { 'data-k': 'mad-' + f.rel }, h('button', { type: 'button', onclick: () => openFile(f.rel), title: f.rel, 'data-k': 'mab-' + f.rel }, h('span.doldur', {}, fileName(f.rel)), f.edited && h('span.kucuk.iyi', {}, t`değiştirdin`), icon('ok', 16))))),
          list.length > MANY && h('p.kucuk.soluk', {}, t`${list.length - MANY} dosya daha var, bulmak için adını yaz.`), !list.length && h('p.soluk', {}, t`Bu adla ayar bulunamadı.`)], foot()];
  }
  function field(e) {
    const k = JSON.stringify(e.path), now = st.edits.has(k) ? st.edits.get(k).value : e.value, id = 'maa-' + e.path.join('.');
    const set = (value) => { if (value === e.value) st.edits.delete(k); else st.edits.set(k, { path: e.path, value }); render(); };
    const range = e.min !== null && e.max !== null ? t`${e.min} ile ${e.max} arası` : e.min !== null ? t`en az ${e.min}` : e.max !== null ? t`en çok ${e.max}` : null, bad = e.type === 'int' || e.type === 'num' ? !valid(e, now) : false;
    const text = [h('b', {}, title(e.key)), (e.note || range) && h('span.kucuk.soluk', {}, [e.note, range].filter(Boolean).join(' · '))];
    if (e.type === 'bool') return h('label.ma-ayar', { 'data-k': 'mas-' + k }, h('span', {}, text), h('input', { type: 'checkbox', checked: now, 'data-k': id, onchange: (x) => set(x.target.checked) }));
    return h('label.ma-ayar', { 'data-k': 'mas-' + k }, h('span', {}, text), e.type === 'pick' ? select(e.options.map((x) => [x, x]), now, set, false, id)
      : h('input', { type: 'text', class: bad ? 'yanlis' : '', 'aria-invalid': bad, inputMode: e.type === 'text' ? 'text' : 'decimal', maxLength: 1000, value: typeof now === 'object' ? now.raw : String(now), 'data-k': id, oninput: (x) => { const v = x.target.value; if (e.type === 'text') return set(v); const n = v.trim() === '' ? NaN : Number(v.trim().replace(',', '.')); set(valid(e, n) ? n : { raw: v }); } }));
  }
  const valid = (e, v) => typeof v === 'number' && Number.isFinite(v) && (e.type !== 'int' || Number.isSafeInteger(v)) && (e.min === null || v >= e.min) && (e.max === null || v <= e.max);
  function filePane(f) {
    const q = st.fq.trim().toLowerCase(), items = st.raw ? [] : f.items.filter((e) => !q || words(`${e.path.join(' ')} ${e.note}`).toLowerCase().includes(q)), shown = items.slice(0, MANY), bad = [...st.edits.values()].some((e) => typeof e.value === 'object'), dirty = st.raw ? st.text !== f.text : st.edits.size > 0;
    let group = null;
    return [h('header', {}, btn(t`← Bütün ayarlar`, () => { st.file = null; render(); }, { cls: 'yazi ma-geri', 'data-k': 'mageri' }), h('h2', { id: 'pencere-baslik' }, fileName(f.rel)), h('p.kucuk.soluk.yol', {}, f.rel)),
      st.raw ? h('textarea.ma-metin', { rows: 18, spellcheck: false, value: st.text, 'aria-label': t`Dosyanın yazısı`, 'data-k': 'mametin-' + f.sum, oninput: (e) => { st.text = e.target.value; render(); } })
        : [f.items.length > 12 && search('maayar', st.fq, t`Ayar ara`, (v) => { st.fq = v; render(); }), h('div.ma-ayarlar', {}, shown.flatMap((e) => { const g = e.group !== group && (group = e.group); return [g && h('h3', { 'data-k': 'mag-' + g }, g.split(' › ').map(title).join(' › ')), field(e)]; })),
          items.length > shown.length && h('p.kucuk.soluk', {}, t`${items.length - shown.length} ayar daha var, bulmak için adını yaz.`), !items.length && h('p.soluk', {}, t`Bu adla ayar bulunamadı.`)],
      bad && h('p.kucuk.kotu', { role: 'alert' }, t`Kırmızı kutudaki değer bu ayara uymuyor.`),
      foot(f.items && btn(st.raw ? t`Kutularla düzenle` : t`Metin olarak düzenle`, () => { st.raw = !st.raw; st.text = f.text; st.edits.clear(); render(); }, { cls: 'yazi', 'data-k': 'maham' }), f.back && btn(t`Eski ayara dön`, async () => { const r = await act('ayarDon', f.rel); if (r?.rel) { show(r); say(t`Bir önceki ayara dönüldü.`); } }, { cls: 'yazi', busy: 'ayarDon', 'data-k': 'madon' }), btn(t`Kaydet`, saveFile, { cls: 'ana', disabled: !dirty || bad, busy: 'ayarYaz', 'data-k': 'makaydet' }))];
  }
  /** Sunucuyu açan arkadaş bir mod ayarını değiştirdiyse: sorulmadan uygulanmaz. */
  function offer() {
    const o = getV().config.offer;
    return o && h('div.modhaber', { 'data-k': 'ayaroneri' }, h('span.doldur', {}, h('b', {}, t`${o.name} mod ayarlarını değiştirdi`), h('span.kucuk.soluk', {}, ' ', t`Sende ${o.n} ayar farklı.`)), btn(t`Bak ve eşitle`, () => openPane(offerPane), { cls: 'ana', 'data-k': 'ayaronerib' }));
  }
  function offerPane() {
    const o = getV().config.offer;
    if (!o) return [head(t`Mod ayarları`), h('p.soluk', {}, t`Ayarların sunucuyla aynı.`), foot()];
    const done = async (yes) => { const n = await act('ayarYanit', { key: o.key, yes }); if (n !== undefined) { closePane(); if (yes) say(t`Ayarlar eşitlendi. Minecraft açıksa kapatıp yeniden aç.`); } };
    return [head(t`${o.name} mod ayarlarını değiştirdi`, t`Aynı olması gereken bir ayar farklı kalırsa sunucuya girerken sorun çıkabilir. Eski ayarların saklanır.`),
      h('ul.sp-liste', {}, o.list.map((x) => h('li', { 'data-k': `ao-${x.rel}-${x.key}` }, h('span.doldur', {}, title(x.key), h('br'), h('span.kucuk.soluk', {}, fileName(x.rel))), h('span.kucuk', {}, `${x.was} → ${x.value}`)))), o.n > o.list.length && h('p.kucuk.soluk', {}, t`ve ${o.n - o.list.length} ayar daha`),
      foot(btn(t`Ayarlarım böyle kalsın`, () => done(false), { cls: 'yazi', busy: 'ayarYanit', 'data-k': 'aohayir' }), btn(t`Eşitle`, () => done(true), { cls: 'ana', busy: 'ayarYanit', 'data-k': 'aoevet' }))];
  }

  // ---- tarif kitabı ----
  /** pick verilirse eşya seçmek için açılır (hoş geldin paketi). */
  function openRecipes(pick = null) { Object.assign(st, { pick: typeof pick === 'function' ? pick : null, find: '', hits: null, recipe: null, trail: [] }); openPane(recipePane); find(''); setTimeout(() => document.querySelector('[data-k=tkara]')?.focus(), 60); }
  function find(q) { st.find = q; render(); clearTimeout(st.timer); st.timer = setTimeout(async () => { const seq = ++st.seq, r = await window.nearlan.yap('tarifAra', q); if (seq !== st.seq) return; if (r.value) Object.assign(st, { hits: r.value.hits, total: r.value.total }); else Object.assign(st, { hits: [], total: 0 }); render(); }, WAIT); }
  async function openItem(id, back = false) { if (!back && st.recipe) st.trail.push(st.recipe.id); const r = await act('tarifBak', id, 'tarifBak'); if (r?.id) { st.recipe = r; render(); document.getElementById('pencere')?.scrollTo?.(0, 0); } }
  const stations = () => ({ 'minecraft:crafting_shaped': t`Çalışma masası`, 'minecraft:crafting_shapeless': t`Çalışma masası, sıra fark etmez`, 'minecraft:smelting': t`Fırın`, 'minecraft:blasting': t`Yüksek fırın`, 'minecraft:smoking': t`Tütsüleyici`, 'minecraft:campfire_cooking': t`Kamp ateşi`, 'minecraft:stonecutting': t`Taş kesme makinesi`, 'minecraft:smithing': t`Demirci masası`, 'minecraft:smithing_transform': t`Demirci masası` });
  const station = (type) => stations()[type] ?? (type.includes('shaped') ? stations()['minecraft:crafting_shaped'] : type.includes('shapeless') ? stations()['minecraft:crafting_shapeless'] : type.split(':').map(title).join(' · '));
  const plain = (id) => title(id.split(':')[1].split('/').at(-1));
  const slot = (id, n, name, key, go) => (id ? h(go ? 'button.sp-goz' : 'span.sp-goz', { ...(go ? { type: 'button', onclick: go } : {}), title: name, 'aria-label': name, 'data-k': `tkg-${key}` }, h('canvas', { width: 32, height: 32, 'data-sabit': '', 'data-esya': id, 'data-k': `tkr-${key}-${id}` }), n > 1 && h('i', {}, n)) : h('span.sp-goz', { 'data-k': `tkb-${key}` }));
  function recipePane() {
    const r = st.recipe, pick = st.pick;
    if (r) {
      const name = (id) => r.names[id] ?? plain(id), prev = st.trail.at(-1);
      return [h('header', {}, btn(prev ? t`← Önceki eşya` : t`← Aramaya dön`, () => { if (prev) { st.trail.pop(); openItem(prev, true); } else { st.recipe = null; render(); } }, { cls: 'yazi ma-geri', 'data-k': 'tkgeri' }), h('div.satir', {}, slot(r.id, 1, name(r.id), 'bas'), h('h2', { id: 'pencere-baslik' }, name(r.id)))),
        r.list.length ? h('div.tk-tarifler', {}, r.list.map((x, i) => h('section', { 'data-k': `tkt-${r.id}-${i}` }, h('h3', {}, station(x.type)),
          h('div.tk-tarif', {}, h('div.tk-izgara', { style: { gridTemplateColumns: `repeat(${x.w}, 46px)` } }, x.cells.map((c, j) => slot(c[0], x.counts?.[j] ?? 1, c.length > 1 ? t`${name(c[0])} ya da benzeri` : c[0] ? name(c[0]) : '', `${i}-${j}`, c[0] && (() => openItem(c[0]))))), h('span', { 'aria-hidden': 'true' }, '→'), slot(x.out.id, x.out.n, name(x.out.id), `${i}-son`)),
          h('p.kucuk.soluk', {}, [...x.cells.reduce((m, c, j) => { if (c[0]) { const k = name(c[0]); m.set(k, (m.get(k) ?? 0) + (x.counts?.[j] ?? 1)); } return m; }, new Map())].map(([k, n]) => `${n} ${k}`).join(', ')))))
          : h('p.soluk', {}, t`Bunun bir tarifi yok. Dünyada bulunuyor, bir canlıdan düşüyor ya da özel bir yolla yapılıyor olabilir.`), foot()];
    }
    return [head(pick ? t`Eşya seç` : t`Tarif kitabı`, pick ? null : t`Eşyanın adını yaz, nasıl yapıldığını gör. Bilgiler senin oyun ve mod dosyalarından okunur.`), search('tkara', st.find, t`Eşya ara`, find),
      !st.hits ? wait(t`Eşyalar okunuyor, ilk seferinde birkaç saniye sürer…`) : st.find.trim() && !st.hits.length ? h('p.soluk', {}, t`Bu adla eşya bulunamadı.`)
        : st.hits.length > 0 && h('ul.tk-liste', {}, st.hits.map((x) => h('li', { 'data-k': 'tkl-' + x.id }, h('button', { type: 'button', title: x.id, onclick: () => (pick ? pick(x) : openItem(x.id)), 'data-k': 'tkd-' + x.id }, h('canvas', { width: 32, height: 32, 'data-sabit': '', 'data-esya': x.id, 'data-k': 'tkc-' + x.id }), h('span', {}, x.name))))),
      st.hits && st.total > st.hits.length && st.find.trim() && h('p.kucuk.soluk', {}, t`${nf(st.total)} eşya bulundu, daralmak için biraz daha yaz.`), foot()];
  }

  /** Modlarım sayfasının araç satırı. */
  const row = () => h('nav.araclar', { 'aria-label': t`Mod araçları` }, [['ayar', t`Mod ayarları`, openConfig, 'ayar'], ['sandik', t`Tarif kitabı`, () => openRecipes(), 'tarif'], ['goz', t`Kullanılmayan modlar`, openUnused, 'kullanim'], ['saat', t`Değişiklik günlüğü`, openLog, 'gunluk'], ['yardim', t`Oyunum takılıyor`, () => openSlow(), 'takilma']].map(([i, x, go, k]) => btn([icon(i, 18), x], go, { cls: 'yazi', 'data-k': 'arac-' + k })));
  return { row, update, note, trial, offer, openRecipes };
}
