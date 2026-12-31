// Tek tık Minecraft sunucusunun ekran parçaları: dünya seçimi, koşullar, açma; sunucu açıkken komut ve günlük.
import { locale, t, tr } from './i18n.js';
import { icon } from './icons.js';
import { FLOWS } from '../core/distance.js';
import { grade, linkOf } from '../core/live.js';
import { createDistance, flowNames, flowText } from './distance.js';

/** src: 'benim' (kendi dünyam), 'harita' (indirdiğim harita), 'yeni'. picks: her birinde seçili olan. plain: modsuz aç */
const st = { src: null, picks: {}, plain: null, room: null, way: 'tek', pick: null, name: '', mode: 'survival', difficulty: 'normal', mc: null, eula: false, online: null, said: {}, more: false, upgrade: false, plan: null, key: null };

const ago = (at) => Math.max(0, Math.round((Date.now() - at) / 60000));

export function createMcServer({ h, btn, act, say, nf, select, getV, render, crash, bold, confirmRow, ask, confirmed, findMaps }) {
  const { reason } = crash;
  const params = () => ({ ...(st.pick === 'yeni' ? { kind: 'yeni' } : st.pick === 'oda' ? { kind: 'oda' } : { kind: 'kayit', folder: st.pick.slice(2) }), plain: st.bare === true });
  /** Haritalar sayfasından seçilen harita sunucu ekranında hazır gelir. */
  function pickMap(folder) { Object.assign(st, { room: getV().session?.code ?? null, way: 'tek', src: 'harita', more: false, plain: null, said: {} }); st.picks.harita = `k:${folder}`; }
  /** Bu dünya daha önce buradan açıldıysa hesap seçimi hatırlanır. */
  function remembered() { const V = getV(), l = V.mc.last, id = st.pick === 'oda' ? V.session?.room?.world?.id : V.worlds.saves.find((x) => `k:${x.folder}` === st.pick)?.id; return l && id && l.id === id ? l : null; }
  /** Seçilen dünya için sürüm, mod ve hesap bilgisi ana süreçten gelir. */
  async function plan(key) {
    st.key = key;
    st.plan = null;
    const r = await window.nearlan.yap('mcPlan', params());
    if (st.key !== key) return;
    st.plan = r.value ?? { failed: true };
    st.online = st.said[st.pick] ?? remembered()?.online ?? r.value?.online ?? true; // kişi bu dünya için kendisi seçtiyse öneri onun yerine geçmez
    st.upgrade = false;
    render();
  }
  /** Sunucuya ayrılacak RAM ve akıcılık ayarı. Seçim hatırlanır. */
  const chunkBoxes = createDistance({ h });
  function power(p, busy) {
    const { ram, flow, own } = getV().mc.prefs, mine = own ?? { sim: FLOWS[p.flow]?.sim ?? 5, view: FLOWS[p.flow]?.view ?? 8 }, all = [2, 3, 4, 6, 8, 10, 12, 16, 20, 24, 28].filter((n) => n <= p.maxGb), names = flowNames();
    if (ram && !all.includes(ram)) all.push(ram);
    return [h('div.portsec', {}, h('label.alan', {}, h('span', {}, t`Sunucuya verilecek RAM`), select([['', t`Otomatik: ${p.ramGb} GB (önerilen)`], ...all.sort((a, b) => a - b).map((n) => [String(n), `${n} GB`])], ram ? String(ram) : '', (v) => act('mcAyar', { ram: v ? Number(v) : null }), busy, 'mcram')),
      h('label.alan', {}, h('span', {}, t`Sunucu ayarı`), select([['', t`Otomatik: ${names[p.auto ? p.flow : p.mods > 20 ? 'akici' : 'dengeli']} (önerilen)`], ...Object.entries(names)], flow ?? '', async (v) => { await act('mcAyar', v === 'ozel' ? { flow: v, own: mine } : { flow: v || null }); plan(st.key); }, busy, 'mcakis'))),
    h('p.kucuk.soluk', {}, flowText(p.flow)),
    p.flow === 'ozel' && chunkBoxes({ mc: p.mc, own: mine, mods: p.mods, save: (o) => act('mcAyar', { own: o }), busy }),
    ram && ram > p.freeGb - 1 ? h('p.uyari.kucuk', {}, t`Şu an ${nf(p.freeGb)} GB boş RAM var. Bu kadar verirsen oyun da takılabilir; daha az seç ya da açık programları kapat.`)
      : ram && ram < p.ramGb ? h('p.uyari.kucuk', {}, t`Bu dünya ve modlar için ${p.ramGb} GB öneriliyor. Daha azında sunucu takılabilir.`)
        : h('p.kucuk.soluk', {}, t`Bilgisayarında ${p.totalGb} GB RAM var, ${nf(p.freeGb)} GB'ı boş. Emin değilsen otomatikte bırak; Nearlan mod sayısına göre ayarlar.`)];
  }
  /** En son oynanan dünya: odanınki, yoksa bu bilgisayarda en son açılan, o da yoksa Minecraft'ta en son oynanan. */
  function latest(W, w, last) {
    const save = w ? null : W.saves.find((x) => x.id && x.id === last?.id) ?? W.saves.find((x) => !x.map); // indirilen harita kendiliğinden önerilmez
    if (!w && !save) return null;
    const mine = last && last.id === (w?.id ?? save.id) ? last : null;
    return { map: Boolean(w ? W.saves.find((x) => x.id === w.id)?.map : save.map), pick: w ? 'oda' : `k:${save.folder}`, name: w?.name ?? save.name, at: mine?.at ?? save?.played ?? null, online: mine?.online };
  }
  function form(S, R) {
    const V = getV(), W = V.worlds, w = R.world, busy0 = Boolean(W.busy);
    if (st.room !== S.code) { Object.assign(st, { room: S.code, way: 'tek', more: false, said: {}, pick: null, src: null, picks: {}, plain: null, plan: null, key: null, name: '', mc: null }); act('dunyaListe'); act('mcSurumler'); }
    const top = latest(W, w, V.mc.last), roomMap = Boolean(w && W.saves.find((x) => x.id === w.id)?.map), rows = (map) => [...(w && roomMap === map ? [['oda', t`Odanın dünyası: ${w.name}`]] : []), ...W.saves.filter((x) => Boolean(x.map) === map && (!w || x.id !== w.id)).map((x) => [`k:${x.folder}`, `${x.name}${x.mc ? ` (${x.mc})` : ''}`])];
    const choices = { benim: rows(false), harita: rows(true), yeni: [['yeni', '']] };
    // Liste sonradan gelince öneri de değişir, kişinin seçtiği kalır.
    const src = st.src && (st.src !== 'benim' || choices.benim.length) ? st.src : top ? (top.map ? 'harita' : 'benim') : choices.harita.length ? 'harita' : 'yeni', list = choices[src], quick = src === 'benim' && top !== null && !top.map && !st.more;
    const said = st.picks[src] ?? (top && (src === 'harita') === top.map ? top.pick : null);
    st.pick = quick ? top.pick : list.some(([k]) => k === said) ? said : list[0]?.[0] ?? null;
    const map = src === 'harita' && st.pick ? st.pick === 'oda' ? W.saves.find((x) => x.id === w.id) : W.saves.find((x) => `k:${x.folder}` === st.pick) : null, modsMc = R.mods?.mc ?? (V.mods.key ? V.mods.mc : null);
    st.bare = Boolean(map?.mc && modsMc) && (st.plain ?? remembered()?.plain ?? map.mc !== modsMc); // harita başka sürüm içinse modsuz önerilir
    const key = `${st.pick}|${w?.rev ?? ''}|${R.mods?.key ?? V.mods.key ?? ''}|${st.bare}`;
    if (st.pick && st.key !== key) plan(key);
    const say3 = { benim: t`Kendi dünyam`, harita: t`İndirdiğim harita`, yeni: t`Yeni dünya` }, which = [h('h3.dunyasor', {}, t`Hangi dünya açılsın?`), h('div.tur.sp-uc', { role: 'group', 'aria-label': t`Hangi dünya açılsın?` }, Object.keys(choices).map((k) => btn(say3[k], () => { Object.assign(st, { src: k, plain: null }); render(); }, { cls: src === k ? 'secili' : '', 'aria-pressed': src === k, disabled: busy0 || (k === 'benim' && !choices.benim.length), 'data-k': 'dunyasec-' + k })))];
    if (!st.pick) return h('div.adim', { 'data-k': 'mcform' }, which, h('p.soluk', {}, t`Henüz harita indirmedin.`), h('div.satir', {}, btn([icon('harita'), t`Harita bul`], findMaps, { cls: 'ana', 'data-k': 'haritabul' })));
    const p = st.plan, fresh = st.pick === 'yeni', busy = busy0, eula = V.mc.eula || st.eula;
    const versions = V.mc.versions ?? [], hasMods = p?.mods > 0;
    const go = async () => { if (await act('mcAc', { ...params(), name: st.name, mode: st.mode, difficulty: st.difficulty, mc: st.mc ?? versions[0], online: st.online !== false, eula, upgrade: st.upgrade }, 'mcAc')) Object.assign(st, { more: false, src: null, picks: {}, plain: null }); };
    const warn = p && !p.failed && [p.older && h('div.uyari.hata', {}, t`Bu dünya ${p.from} ile oynanmış, seçili Minecraft sürümü ise daha eski (${p.mc}). Eski sürümde açılırsa bozulur; Modlar bölümünden ${p.from} seç.`),
      p.upgrade && h('label.kutu.uyari', {}, h('input', { type: 'checkbox', checked: st.upgrade, 'data-k': 'mcyukselt', onchange: (e) => { st.upgrade = e.target.checked; render(); } }), h('span.kucuk', {}, t`Dünya ${p.from} sürümünden ${p.mc} sürümüne yükselsin. Geri dönülemez, ama şimdiki hâli yedeklenir.`))];
    const terms = !V.mc.eula && h('label.kutu', {}, h('input', { type: 'checkbox', checked: st.eula, 'data-k': 'mceula', onchange: (e) => { st.eula = e.target.checked; render(); } }),
      h('span', {}, t`Minecraft kullanım koşullarını (EULA) kabul ediyorum.`, ' ', btn(t`Koşulları oku`, (e) => { e.preventDefault(); act('mcKosul'); }, { cls: 'yazi' })));
    const off = !eula || busy || !p || p.failed || p.older || (p.upgrade && !st.upgrade);
    const failed = p?.failed && h('div.uyari', {}, h('p.kucuk', {}, t`Minecraft sürüm listesi alınamadı. İnternetini kontrol et.`), h('div.satir', {}, btn(t`Yeniden dene`, () => plan(key))));
    if (quick) return h('div.adim', { 'data-k': 'mcdevam' }, which,
      h('div', {}, h('p.soluk', {}, t`Kaldığın yerden devam et`), h('h2.dunyaad', {}, top.name), h('p.kucuk.soluk', { role: 'status' }, [top.at && t`son oynadığın: ${new Date(top.at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}`, p && !p.failed && `Minecraft ${p.mc}`, p && !p.failed && (hasMods ? t`${p.mods} mod` : t`modsuz`), !p && t`Dünyaya bakılıyor…`].filter(Boolean).join(' · '))),
      failed, warn,
      p?.flow === 'akici' && p.auto && h('p.kucuk.soluk', {}, t`Çok modlu olduğu için akıcı ayarla açılacak. Sunucu Paneli'nden değiştirebilirsin.`),
      terms,
      h('div.satir.sar', {}, btn([icon('oynat'), t`Sunucuyu aç`], go, { cls: 'ana buyuk', busy: 'mcAc', disabled: off, 'data-k': 'mcac' }), btn(t`Başka dünya ve ayarlar`, () => { st.more = true; render(); }, { cls: 'yazi', 'data-k': 'mcbaska' })),
      h('p.kucuk.soluk', {}, `${t`Hesaplar`}: ${st.online === false ? t`hesapsızlar da girebilir` : t`yalnız orijinal`}`));
    return h('div.adim', { 'data-k': 'mcform' },
      which, h('p.kucuk.soluk', {}, t`Sunucu arka planda çalışır; oyunda olman gerekmez. Bilgisayarın ve Nearlan açık kalsın yeter.`),
      !fresh && h('div.haritasecim', {}, h('label.alan', {}, h('span', {}, src === 'harita' ? t`Harita` : t`Dünya`), select(list, st.pick, (v) => { st.picks[src] = v; st.plain = null; render(); }, busy, 'mcdunya')), src === 'harita' && btn(t`Başka harita bul`, findMaps, { 'data-k': 'haritabul' })),
      map?.mc && modsMc && h('label.kutu', {}, h('input', { type: 'checkbox', checked: st.bare, disabled: busy, 'data-k': 'mcmodsuz', onchange: (e) => { st.plain = e.target.checked; render(); } }), h('span', {}, t`Modsuz aç`, h('br'), h('span.kucuk.soluk', {}, t`Haritaların çoğu modsuz oynanır. Herkes oyunu Minecraft ${map.mc} sürümüyle, modsuz açmalı.`))),
      fresh && h('div.portsec', {}, h('label.alan', {}, h('span', {}, t`Dünyanın adı`), h('input', { type: 'text', maxLength: 40, value: st.name, placeholder: 'Nearlan', 'data-k': 'mcad', oninput: (e) => { st.name = e.target.value; } })),
        h('label.alan', {}, h('span', {}, t`Oyun türü`), select([['survival', t`Hayatta kalma`], ['creative', t`Yaratıcı`]], st.mode, (v) => { st.mode = v; }, false, 'mctur')),
        h('label.alan', {}, h('span', {}, t`Zorluk`), select([['peaceful', t`Barışçıl`], ['easy', t`Kolay`], ['normal', t`Normal`], ['hard', t`Zor`]], st.difficulty, (v) => { st.difficulty = v; }, false, 'mczor')),
        !hasMods && versions.length > 0 && h('label.alan', {}, h('span', {}, t`Minecraft sürümü`), select(versions.map((v) => [v, v]), st.mc ?? versions[0], (v) => { st.mc = v; }, false, 'mcsurum'))),
      !p ? h('p.kucuk.soluk', { role: 'status' }, t`Dünyaya bakılıyor…`) : failed || [h('p.kucuk.soluk', {}, [!(fresh && !hasMods) && `Minecraft ${p.mc}`, hasMods ? t`${p.mods} mod (yalnız oyuncuda gerekenler atlanır)` : t`modsuz`].filter(Boolean).join(' · ')), warn],
      p && !p.failed && power(p, busy),
      h('label.kutu', {}, h('input', { type: 'checkbox', checked: st.online !== false, 'data-k': 'mchesap', onchange: (e) => { st.online = st.said[st.pick] = e.target.checked; render(); } }),
        h('span', {}, t`Herkesin Minecraft hesabı orijinal`, h('br'), h('span.kucuk.soluk', {}, t`Hesapsız (crackli) oynayan varsa kapat; yoksa o kişi giremez.`))),
      terms,
      h('div.satir.sar', {}, btn(t`Sunucuyu başlat`, go, { cls: 'ana buyuk', busy: 'mcAc', disabled: off, 'data-k': 'mcac' })));
  }
  /** Açılışta çöktüyse nedeni ve tek tık çözümü. */
  function problem() {
    const c = getV().mc.problem;
    if (!c) return null;
    return h('div.uyari.cokme', { role: 'alert', 'data-k': 'mccokme' }, c.late && h('h3', {}, t`Sunucu çöktü`), h('p', {}, reason(c, true)), crash.steps(c, true),
      c.lost && crash.lost(c.lost, { key: 'mceksik', cmd: 'mcEksik', again: 'mcEksikYine', done: t`Eksikler sunucuya eklendi. Sunucuyu yeniden başlat.`, busy: 'mcEksik' }),
      c.fix && [h('p', {}, bold(t`**${c.fix.title}** modu bunu düzeltebilir, o zaman hiçbirini kapatman gerekmez. Yalnızca sunucuya konur, arkadaşların kurmaz.`)),
        h('div.satir.sar', {}, c.fix.on ? h('b.kucuk', {}, t`Sunucuya eklendi`) : btn(t`${c.fix.title} modunu sunucuya ekle`, async () => { if (await act('mcDuzelt')) say(t`${c.fix.title} sunucuya eklendi. Yeniden başlat.`); }, { cls: 'ana', busy: 'mcDuzelt', 'data-k': 'mcduzelt' }))],
      c.suspects.length > 0 && !crash.allIn(c.lost) && h('ul.modliste', {}, c.suspects.map((x) => h('li', { 'data-k': 'mcs-' + x.file }, h('span.doldur', {}, x.title, x.content && !x.off && h('span.kucuk.soluk', { style: { display: 'block' } }, t`Bu mod dünyaya blok ya da eşya ekliyor. Sunucuda kapatırsan dünyadakiler silinir.`)), x.off ? h('b.kucuk', {}, t`Sunucuda kapatıldı`) : btn(t`Sunucuda kapat`, async () => { if (await act('mcModKapat', x.file)) say(t`${x.title} sunucuda yüklenmeyecek. Yeniden başlat.`); }, { cls: c.fix || crash.canAdd(c) ? '' : 'ana', busy: 'mcModKapat', 'data-k': 'mcmodkapat' })))));
  }
  /** Seçilen kişinin ekranı: Nearlan açsın ya da oyunun içinden aç. */
  function opener(S, R, manual) {
    const one = (k, text) => btn(text, () => { st.way = k; render(); }, { cls: st.way === k ? 'secili' : '', 'aria-pressed': st.way === k, 'data-k': 'yol-' + k });
    return [problem(), h('div.tur', { role: 'group', 'aria-label': t`Sunucuyu kim çalıştırsın?` }, one('tek', t`Nearlan açsın`), one('oyun', t`Oyunun içinden açacağım`)), st.way === 'tek' ? form(S, R) : manual()];
  }
  const length = (ms) => { const n = Math.max(0, Math.round(ms / 1000)); return n < 60 ? t`${n} sn` : t`${Math.floor(n / 60)} dk ${n % 60} sn`; };
  /** Sunucu açılırken: yüzde, süre ve aşamalar. */
  function opening(message) {
    const o = getV().mc.opening;
    if (!o) return null;
    const list = [['dunya', t`Dünya hazırlanıyor`], ['program', t`Sunucu dosyaları hazırlanıyor`], ['modlar', o.mods ? t`Modlar yerleştiriliyor (${o.mods})` : t`Modlar yerleştiriliyor`], ['yukleme', t`Oyun ve modlar yükleniyor`], ['harita', t`Dünya açılıyor`]], at = list.findIndex(([k]) => k === o.stage);
    return h('div.adim', { 'data-k': 'mcaciliyor' }, h('div.acilis', { role: 'status' }, h('b', {}, `%${nf(o.pct)}`), h('span.soluk', {}, o.last ? t`${length(o.ms)} geçti, geçen sefer ${length(o.last)} sürmüştü` : t`${length(o.ms)} geçti`)), h('progress', { max: 100, value: o.pct, 'aria-label': t`Sunucu açılıyor` }),
      h('ol.asama', {}, list.map(([k, x], i) => h('li', { class: i < at ? 'bitti' : i === at ? 'simdi' : '', 'data-k': 'asama-' + k }, i < at ? icon('onay', 17) : h('i', {}, i === at ? '•' : ''), h('span', {}, x), i === at && k === 'yukleme' && o.line && h('span.kucuk.soluk', {}, o.line)))),
      ['dunya', 'program', 'modlar'].includes(o.stage) && message && h('p.kucuk.soluk', {}, message),
      o.last && o.ms > o.last * 1.8 ? h('p.kucuk', {}, t`Bu sefer uzun sürüyor, ama program çalışıyor. İstersen biraz daha bekle.`) : h('p.kucuk.soluk', {}, t`Takılmadı, çalışıyor. İlerleme durursa burada nedenini yazarız.`));
  }
  /** Sunucu açıkken ana ekranda: kapanış. Ayrıntılar Sunucu Paneli'nde. */
  function closing() {
    return h('div.kapat', { 'data-k': 'mckapat' }, h('div', {}, h('b', {}, t`Bu gecelik bu kadar mı?`), h('p.kucuk.soluk', {}, t`Dünya kaydedilir, kayıt bitince bilgisayar kapanır.`)),
      confirmed('kapatpc') ? confirmRow(t`Oyundakiler düşecek, dünya kaydedilince bilgisayarın kapanacak. Açık işlerini kaydettin mi?`, () => act('kaydetKapat')) : btn(t`Kaydet ve bilgisayarı kapat`, () => ask('kapatpc'), { 'data-k': 'kapatpc' }));
  }
  /** Dünya kaydedilirken bütün ekranın önünde duran pencere. */
  function shuttingDown() {
    const p = getV().power, name = getV().mc.last?.name ?? t`Dünya`;
    if (!p) return null;
    if (p.failed) return [h('header', {}, h('h2', { id: 'pencere-baslik' }, t`Dünya kaydedilemedi`)), h('p', {}, t`Bilgisayar kapatılmadı. Sunucuyu yeniden açıp bir kez daha durdurmayı dene; dünyanın son hâli bu bilgisayarda duruyor.`), h('div.satir', {}, btn(t`Tamam`, () => act('kaydetKapatma'), { cls: 'ana', 'data-k': 'kpkapat' }))];
    return [h('header', {}, h('h2', { id: 'pencere-baslik' }, t`${name} kaydediliyor`), h('p.soluk', {}, !p.off ? t`Bilgisayar açık kalacak.` : t`Kayıt bitince bilgisayar kendiliğinden kapanacak. Bu arada kapatma tuşuna basma.`)),
      h('div.adim', { role: 'status' }, h('progress', { max: 100, value: p.pct }), h('p.kucuk.soluk', {}, p.left ? t`Yaklaşık ${length(p.left)} kaldı` : t`${length(p.ms)} geçti`)),
      p.off && h('div.satir', {}, btn(t`Kaydet ama kapatma`, () => act('kaydetKapatma'), { 'data-k': 'kpkapatma' }))];
  }
  /** Sunucu el değiştirirken herkesin gördüğü. */
  function moving(S, R) {
    const d = R.mcs.devir, me = d.to === S.self;
    return h('section.adim', { 'data-k': 'mcdevir' }, h('header', {}, h('h2', {}, t`Sunucu el değiştiriyor`)), h('div.sunucu.one', {},
      h('p', {}, me ? t`Sunucu senin bilgisayarında açılıyor. Hiçbir şey yapman gerekmiyor.` : t`Sunucu ${d.name} adlı kişinin bilgisayarında açılıyor. Açılınca yeni adres burada çıkar.`),
      h('p.kucuk.soluk', {}, d.ani ? t`Sunucuyu açan kişiye ulaşılamadı; dünya son yedekten sürüyor. En çok son birkaç dakika kaybolur.` : t`Dünya kaydedilip aktarıldı, kayıp yok.`), h('progress', { class: 'belirsiz' })));
  }
  const handOver = async () => { const to = await act('mcDevret'); if (to) say(t`Sunucuyu artık ${to} açıyor.`); };
  /** Sunucu kapanmasın diye yedek bilgisayarlar. */
  function standby(S, R) {
    const V = getV(), H = V.handover, me = R.members.find((m) => m.id === S.self);
    if (!(R.level >= 7) || R.members.length < 2 || (!R.hostMemberId && !H.on)) return null;
    const ready = R.members.filter((m) => m.online && m.snapNo !== null && m.id !== R.mcs?.hostId).map((m) => (m.id === S.self ? t`sen` : m.name)), at = R.mcs?.anlik.at;
    const need = !V.mc.eula, on = H.on;
    const set = (v) => act('mcGonullu', { on: v, eula: st.eula2 });
    return h('section.mododa', { 'data-k': 'mcyedek' }, h('h3', {}, t`Sunucu kapanmasın`),
      h('p.kucuk.soluk', {}, t`Sunucuyu açan kişi çıkar ya da interneti giderse sunucu, burayı işaretleyen birinin bilgisayarında kendiliğinden sürer. Oyun sırasında dünyanın yedeği o kişilere gider.`),
      S.isHost && V.mc.active ? null : [need && !on && h('label.kutu', {}, h('input', { type: 'checkbox', checked: Boolean(st.eula2), 'data-k': 'mceula2', onchange: (e) => { st.eula2 = e.target.checked; render(); } }), h('span', {}, t`Minecraft kullanım koşullarını (EULA) kabul ediyorum.`, ' ', btn(t`Koşulları oku`, (e) => { e.preventDefault(); act('mcKosul'); }, { cls: 'yazi' }))),
        h('label.kutu', {}, h('input', { type: 'checkbox', checked: on, disabled: need && !on && !st.eula2, 'data-k': 'mcgonullu', onchange: (e) => set(e.target.checked) }), h('span', {}, t`Gerekirse benim bilgisayarımda sürsün`, h('br'), h('span.kucuk.soluk', {}, t`Sunucu dosyaları önceden iner. Bilgisayarın açık olduğu sürece geçerli.`))),
        H.state?.is === 'aliyor' && h('div', { role: 'status' }, h('p.kucuk.soluk', {}, t`Dünyanın yedeği alınıyor… %${H.state.pct}`), h('progress', { max: 100, value: H.state.pct }))],
      R.mcs?.active && h('p.kucuk', { class: ready.length ? 'iyi' : 'soluk', role: 'status' }, ready.length ? t`Devralmaya hazır: ${ready.join(', ')}` : t`Henüz devralmaya hazır kimse yok.`, at > 0 && ` · ${ago(at) ? t`son yedek ${ago(at)} dakika önce` : t`son yedek az önce`}`),
      S.isHost && V.mc.active && h('div.satir', {}, btn(t`Sunucuyu şimdi devret`, handOver, { busy: 'mcDevret', disabled: !H.can || H.passing, 'data-k': 'mcdevret' })),
      !me?.peer && h('p.kucuk.soluk', {}, t`Yedek aktarımı şu an kullanılamıyor.`));
  }
  /** Sunucuyu açan bilgisayar zorlanınca: açan kişiye ne yapacağı, diğerlerine nedeni. */
  function strain(S, R, host) {
    const V = getV(), H = V.handover, box = (...kids) => h('div.uyari', { role: 'status', 'data-k': 'zorlanma' }, kids);
    if (S.strain === 'sunucu' && V.mc.sp?.alert) return null; // aynı şeyi lag uyarısı söylüyor
    if (!S.strain) {
      if (!host || host.id === S.self || !S.live?.[host.id]?.zor) return null;
      const fine = grade(linkOf(S.live, S.self, host.id)) === 'iyi' && [null, 'iyi'].includes(grade(S.live[S.self]?.net));
      return box(h('p', {}, t`${host.name} kişisinin bilgisayarı zorlanıyor. Takılma bundan olabilir.`, fine && [' ', t`Senin bağlantın iyi görünüyor.`]));
    }
    const can = V.mc.active && H.can;
    return box(h('p', {}, h('b', {}, S.strain === 'sunucu' ? t`Sunucu oyuna yetişemiyor.` : t`Bilgisayarın zorlanıyor.`), ' ',
      S.strain === 'bellek' ? t`Boş bellek (RAM) çok az kaldı, oyun herkeste takılabilir.` : S.strain === 'islemci' ? t`İşlemci bir süredir neredeyse dolu, oyun herkeste takılabilir.` : t`Oyun herkeste takılabilir. Ağır modlar ve çok sayıda canlı da buna yol açabilir.`),
    h('p.kucuk', {}, t`Kullanmadığın ağır programları kapat.`, can && [' ', t`Düzelmezse sunucuyu devredebilirsin. Oyundakiler kısa süre düşer ve yeni adrese bağlanır.`]),
    can && h('div.satir', {}, btn(t`Sunucuyu şimdi devret`, handOver, { busy: 'mcDevret', disabled: H.passing, 'data-k': 'zordevret' })));
  }
  return { pickMap, opener, problem, opening, closing, shuttingDown, moving, standby, strain };
}
