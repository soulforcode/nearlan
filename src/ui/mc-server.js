// Tek tık Minecraft sunucusunun ekran parçaları: dünya seçimi, koşullar, açma; sunucu açıkken komut ve günlük.
import { t, tr } from './i18n.js';
import { grade, linkOf } from '../core/live.js';

const st = { room: null, way: 'tek', pick: null, name: '', mode: 'survival', difficulty: 'normal', mc: null, eula: false, online: null, said: null, upgrade: false, plan: null, key: null, line: '', log: false };

const ago = (at) => Math.max(0, Math.round((Date.now() - at) / 60000));

export function createMcServer({ h, btn, act, say, nf, select, getV, render, crash, bold }) {
  const { reason } = crash;
  const params = () => (st.pick === 'yeni' ? { kind: 'yeni' } : st.pick === 'oda' ? { kind: 'oda' } : { kind: 'kayit', folder: st.pick.slice(2) });
  /** Seçilen dünya için sürüm, mod ve hesap bilgisi ana süreçten gelir. */
  async function plan(key) {
    st.key = key;
    st.plan = null;
    const r = await window.nearlan.yap('mcPlan', params());
    if (st.key !== key) return;
    st.plan = r.value ?? { failed: true };
    if (st.said !== st.pick) st.online = r.value?.online ?? true; // kişi bu dünya için kendisi seçtiyse öneri onun yerine geçmez
    st.upgrade = false;
    render();
  }
  /** Sunucuya ayrılacak RAM ve görüş mesafesi. Seçim hatırlanır. */
  function power(p, busy) {
    const { ram, view } = getV().mc.prefs, all = [2, 3, 4, 6, 8, 10, 12, 16, 20, 24, 28].filter((n) => n <= p.maxGb);
    if (ram && !all.includes(ram)) all.push(ram);
    return [h('div.portsec', {}, h('label.alan', {}, h('span', {}, t`Sunucuya verilecek RAM`), select([['', t`Otomatik: ${p.ramGb} GB (önerilen)`], ...all.sort((a, b) => a - b).map((n) => [String(n), `${n} GB`])], ram ? String(ram) : '', (v) => act('mcAyar', { ram: v ? Number(v) : null }), busy, 'mcram')),
      h('label.alan', {}, h('span', {}, t`Görüş mesafesi`), select([[6, t`Yakın (en akıcı)`], [8, t`Orta`], [10, t`Normal`], [12, t`Uzak`], [16, t`Çok uzak (güçlü bilgisayar)`]].map(([v, x]) => [String(v), x]), String(view), (v) => act('mcAyar', { view: Number(v) }), busy, 'mcgorus'))),
    ram && ram > p.freeGb - 1 ? h('p.uyari.kucuk', {}, t`Şu an ${nf(p.freeGb)} GB boş RAM var. Bu kadar verirsen oyun da takılabilir; daha az seç ya da açık programları kapat.`)
      : ram && ram < p.ramGb ? h('p.uyari.kucuk', {}, t`Bu dünya ve modlar için ${p.ramGb} GB öneriliyor. Daha azında sunucu takılabilir.`)
        : h('p.kucuk.soluk', {}, t`Bilgisayarında ${p.totalGb} GB RAM var, ${nf(p.freeGb)} GB'ı boş. Emin değilsen otomatikte bırak; Nearlan mod sayısına göre ayarlar.`)];
  }
  function form(S, R) {
    const V = getV(), W = V.worlds, w = R.world;
    if (st.room !== S.code) { Object.assign(st, { room: S.code, way: 'tek', said: null, pick: null, chosen: false, plan: null, key: null, name: '', mc: null }); act('dunyaListe'); act('mcSurumler'); }
    const choices = [...(w ? [['oda', t`Odanın dünyası: ${w.name}`]] : []), ...W.saves.filter((x) => !w || x.id !== w.id).map((x) => [`k:${x.folder}`, `${x.name}${x.mc ? ` (${x.mc})` : ''}`]), ['yeni', t`Yeni dünya oluştur`]];
    if (!st.chosen || !choices.some(([k]) => k === st.pick)) st.pick = choices[0][0]; // liste sonradan gelince öneri de değişir, kişinin seçtiği kalır
    const key = `${st.pick}|${w?.rev ?? ''}|${R.mods?.key ?? V.mods.key ?? ''}`;
    if (st.key !== key) plan(key);
    const p = st.plan, fresh = st.pick === 'yeni', busy = Boolean(W.busy), eula = V.mc.eula || st.eula;
    const versions = V.mc.versions ?? [], hasMods = p?.mods > 0;
    const go = () => act('mcAc', { ...params(), name: st.name, mode: st.mode, difficulty: st.difficulty, mc: st.mc ?? versions[0], online: st.online !== false, eula, upgrade: st.upgrade }, 'mcAc');
    return h('div.adim', { 'data-k': 'mcform' },
      h('p', {}, t`Sunucu arka planda çalışır; oyunda olman gerekmez. Bilgisayarın ve Nearlan açık kalsın yeter.`),
      h('label.alan', {}, h('span', {}, t`Dünya`), select(choices, st.pick, (v) => { st.pick = v; st.chosen = true; render(); }, busy, 'mcdunya')),
      fresh && h('div.portsec', {}, h('label.alan', {}, h('span', {}, t`Dünyanın adı`), h('input', { type: 'text', maxLength: 40, value: st.name, placeholder: 'Nearlan', 'data-k': 'mcad', oninput: (e) => { st.name = e.target.value; } })),
        h('label.alan', {}, h('span', {}, t`Oyun türü`), select([['survival', t`Hayatta kalma`], ['creative', t`Yaratıcı`]], st.mode, (v) => { st.mode = v; }, false, 'mctur')),
        h('label.alan', {}, h('span', {}, t`Zorluk`), select([['peaceful', t`Barışçıl`], ['easy', t`Kolay`], ['normal', t`Normal`], ['hard', t`Zor`]], st.difficulty, (v) => { st.difficulty = v; }, false, 'mczor')),
        !hasMods && versions.length > 0 && h('label.alan', {}, h('span', {}, t`Minecraft sürümü`), select(versions.map((v) => [v, v]), st.mc ?? versions[0], (v) => { st.mc = v; }, false, 'mcsurum'))),
      !p ? h('p.kucuk.soluk', { role: 'status' }, t`Dünyaya bakılıyor…`) : p.failed ? h('div.uyari', {}, h('p.kucuk', {}, t`Minecraft sürüm listesi alınamadı. İnternetini kontrol et.`), h('div.satir', {}, btn(t`Yeniden dene`, () => plan(key))))
        : [h('p.kucuk.soluk', {}, [!(fresh && !hasMods) && `Minecraft ${p.mc}`, hasMods ? t`${p.mods} mod (yalnız oyuncuda gerekenler atlanır)` : t`modsuz`].filter(Boolean).join(' · ')),
          p.older && h('div.uyari.hata', {}, t`Bu dünya ${p.from} ile oynanmış, seçili Minecraft sürümü ise daha eski (${p.mc}). Eski sürümde açılırsa bozulur; Modlar bölümünden ${p.from} seç.`),
          p.upgrade && h('label.kutu.uyari', {}, h('input', { type: 'checkbox', checked: st.upgrade, 'data-k': 'mcyukselt', onchange: (e) => { st.upgrade = e.target.checked; render(); } }), h('span.kucuk', {}, t`Dünya ${p.from} sürümünden ${p.mc} sürümüne yükselsin. Geri dönülemez, ama şimdiki hâli yedeklenir.`))],
      p && !p.failed && power(p, busy),
      h('label.kutu', {}, h('input', { type: 'checkbox', checked: st.online !== false, 'data-k': 'mchesap', onchange: (e) => { st.online = e.target.checked; st.said = st.pick; render(); } }),
        h('span', {}, t`Herkesin Minecraft hesabı orijinal`, h('br'), h('span.kucuk.soluk', {}, t`Hesapsız (crackli) oynayan varsa kapat; yoksa o kişi giremez.`))),
      !V.mc.eula && h('label.kutu', {}, h('input', { type: 'checkbox', checked: st.eula, 'data-k': 'mceula', onchange: (e) => { st.eula = e.target.checked; render(); } }),
        h('span', {}, t`Minecraft kullanım koşullarını (EULA) kabul ediyorum.`, ' ', btn(t`Koşulları oku`, (e) => { e.preventDefault(); act('mcKosul'); }, { cls: 'yazi' }))),
      h('div.satir.sar', {}, btn(t`Sunucuyu başlat`, go, { cls: 'ana buyuk', busy: 'mcAc', disabled: !eula || busy || !p || p.failed || p.older || (p.upgrade && !st.upgrade), 'data-k': 'mcac' })));
  }
  /** Açılışta çöktüyse nedeni ve tek tık çözümü. */
  function problem() {
    const c = getV().mc.problem;
    if (!c) return null;
    return h('div.uyari.cokme', { role: 'alert', 'data-k': 'mccokme' }, h('p', {}, reason(c, true)),
      c.lost && crash.lost(c.lost, { key: 'mceksik', cmd: 'mcEksik', again: 'mcEksikYine', done: t`Eksikler sunucuya eklendi. Sunucuyu yeniden başlat.`, busy: 'mcEksik' }),
      c.fix && [h('p', {}, bold(t`**${c.fix.title}** modu bunu düzeltebilir, o zaman hiçbirini kapatman gerekmez. Yalnızca sunucuya konur, arkadaşların kurmaz.`)),
        h('div.satir.sar', {}, c.fix.on ? h('b.kucuk', {}, t`Sunucuya eklendi`) : btn(t`${c.fix.title} modunu sunucuya ekle`, async () => { if (await act('mcDuzelt')) say(t`${c.fix.title} sunucuya eklendi. Yeniden başlat.`); }, { cls: 'ana', busy: 'mcDuzelt', 'data-k': 'mcduzelt' }))],
      c.suspects.length > 0 && !crash.allIn(c.lost) && h('ul.modliste', {}, c.suspects.map((x) => h('li', { 'data-k': 'mcs-' + x.file }, h('span.doldur', {}, x.title), x.off ? h('b.kucuk', {}, t`Sunucuda kapatıldı`) : btn(t`Sunucuda kapat`, async () => { if (await act('mcModKapat', x.file)) say(t`${x.title} sunucuda yüklenmeyecek. Yeniden başlat.`); }, { cls: c.fix || crash.canAdd(c) ? '' : 'ana', busy: 'mcModKapat', 'data-k': 'mcmodkapat' })))));
  }
  /** Seçilen kişinin ekranı: Nearlan açsın ya da oyunun içinden aç. */
  function opener(S, R, manual) {
    const one = (k, text) => btn(text, () => { st.way = k; render(); }, { cls: st.way === k ? 'secili' : '', 'aria-pressed': st.way === k, 'data-k': 'yol-' + k });
    return [problem(), h('div.tur', { role: 'group', 'aria-label': t`Sunucuyu kim çalıştırsın?` }, one('tek', t`Nearlan açsın`), one('oyun', t`Oyunun içinden açacağım`)), st.way === 'tek' ? form(S, R) : manual()];
  }
  /** Sunucu açıkken, onu çalıştıran kişide. */
  function tools() {
    const V = getV(), send = () => { const x = st.line.trim(); if (!x) return; st.line = ''; const e = document.querySelector('[data-k=mckomut]'); if (e) e.value = ''; act('mcKomut', x, 'komut' + Date.now()); };
    return h('div.adim', { 'data-k': 'mcarac' }, h('p.kucuk.soluk', {}, t`Sunucu bilgisayarında arka planda çalışıyor. Oyundan çıkabilirsin; Nearlan ve bilgisayarın açık kalsın. Durdurunca dünya kaydedilir ve odaya verilir.`, V.mc.gb && [' ', t`Sunucuya ${V.mc.gb} GB RAM ayrıldı.`]),
      h('details', { open: st.log, ontoggle: (e) => { st.log = e.target.open; } }, h('summary', { 'data-k': 'mcgunluk' }, t`Sunucu komutları ve günlük`),
        h('div.adim', {}, h('div.gunluk', { tabindex: 0, 'data-scroll': 'mcgunluk' }, V.localServer.log.map((l) => (l.startsWith('—') ? tr(l) : l)).join('\n')),
          h('div.satir', {}, h('input.doldur', { type: 'text', maxLength: 300, value: st.line, placeholder: t`Örneğin op OyuncuAdı`, 'aria-label': t`Sunucu komutu`, autocomplete: 'off', spellcheck: false, 'data-k': 'mckomut', oninput: (e) => { st.line = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) send(); } }), btn(t`Gönder`, send, { 'data-k': 'mckomutg' })))));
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
  return { opener, problem, tools, moving, standby, strain };
}
