// Ayarlar, grup istatistikleri ve "Neden bağlanamıyorum?" ekran parçaları.
import { locale, t, tr } from './i18n.js';
import { MC_THEMES, THEMES } from './themes.js';
import { icon } from './icons.js';
import { celebrate } from './party.js';
import { PARTIES } from '../core/party.js';

const st = { doctor: null, from: null, report: null, reportOpen: false, story: '', hook: '' };

export function createSettings({ h, select, btn, act, say, nf, confirmRow, ask, confirmed, getV, render, brand, langPicker, goBack, openPage, openGuide, openStorage, faces, modViews, skins, mcLook, pageTitle, leave, closes, editNow }) {
  const back = () => btn(t`← Geri`, goBack, { cls: 'yazi', 'data-k': 'geri' });
  const themeNames = () => ({ grafit: t`Grafit`, gece: t`Gece mavisi`, orman: t`Orman`, murdum: t`Mürdüm`, kum: t`Kum (açık)`, kar: t`Kar (açık)` });

  const colorNames = () => ({ harita: t`Harita`, gece: t`Gece mavisi`, murdum: t`Mürdüm`, toprak: t`Toprak`, kum: t`Kum (açık)`, kar: t`Kar (açık)` });
  const partyNames = () => ({ konfeti: t`Konfeti`, havai: t`Havai fişek`, isik: t`Işık`, yok: t`Yok` });
  /** Seçilen kutlama hemen bir kez gösterilir. */
  const party = (s) => select(PARTIES.map((k) => [k, partyNames()[k]]), s.party, (v) => { act('ayar', { ad: 'party', deger: v }, 'ayar-party'); celebrate(v); }, false, 'kutlama');
  const links = (V) => [btn(t`Grup istatistikleri`, () => openPage('istatistik'), { 'data-k': 'istatistik' }), btn(t`Depolama`, openStorage, { 'data-k': 'depolama' }), btn(t`Kullanım kılavuzu`, () => act('kilavuz'), { 'data-k': 'kilavuz' }), btn(t`Sorun bildir`, openReport, { 'data-k': 'rapor' }), !V.session && btn(t`Rehberi yeniden aç`, openGuide, { 'data-k': 'rehber' })];
  /** Minecraft teması: iki sütun kart, her satırda bir ad ve karşısında düğmesi. */
  function mcScreen() {
    const V = getV(), s = V.settings;
    const line = (title, text, ...x) => h('div.mcsatir', {}, h('span.doldur', {}, h('b', {}, title), text && h('span.kucuk.soluk', {}, text)), ...x);
    const flip = (ad, title, text) => h('label.mcsatir.anahtar', {}, h('span.doldur', {}, h('b', {}, title), text && h('span.kucuk.soluk', {}, text)), h('input', { type: 'checkbox', role: 'switch', checked: s[ad], 'data-k': 'ayar-' + ad, onchange: (e) => act('ayar', { ad, deger: e.target.checked }, 'ayar-' + ad) }));
    const part = (title, ...kids) => h('section.sp-kart.mcayar', {}, h('h2.yesil', {}, title), ...kids);
    return [pageTitle(t`Ayarlar`), h('div.zaman', {}, h('div.ic.mcikili', {},
      h('div', {}, part(t`Görünüm`, skins('gorunum'),
        line(t`Renkler`, null, h('div.mcrenkler', { role: 'group', 'aria-label': t`Renkler` }, Object.keys(MC_THEMES).map((k) => h('button.tema.mcrenk', { type: 'button', class: s.mcTheme === k ? 'secili' : '', 'aria-pressed': s.mcTheme === k, 'aria-label': colorNames()[k], title: colorNames()[k], 'data-tema': 'mc-' + k, 'data-k': 'mctema-' + k, onclick: () => act('ayar', { ad: 'mcTheme', deger: k }, 'ayar-theme') })))),
        flip('pixelText', t`Piksel yazı`, t`Kapatırsan düz yazı görünür.`), flip('sounds', t`Düğme sesleri`, t`Bir şeye bastığında kısa bir tık sesi gelir.`),
        line(t`Sunucu açılınca kutlama`, null, party(s)), flip('motion', t`Hareketli resimleri oynat`, t`Kapatırsan hareketli fotoğraflar ve arka planlar durur.`)),
      part('Discord', s.discordReady && flip('presence', t`Discord profilimde göster`, t`Oynadığın oyun ve odadaki kişi sayısı görünür. Oda kodu ve arkadaşların görünmez.`), news(V.hook))),
      h('div', {}, part(t`Profil`, h('div.mcsatir', {}, faces.head(faces.mine(), 'orta'), h('span.doldur', {}, h('b', {}, s.name || t`Adın`), h('span.kucuk.soluk', {}, t`Odada ve sohbette adının yanında görünür.`)), btn(t`Değiştir`, faces.choose, { 'data-k': 'yuzayar' }))),
        part(t`Uygulama`, line(t`Dil`, null, langPicker()), flip('tray', t`Pencereyi kapatınca açık kal`, t`Nearlan saatin yanına küçülür, odan sürer ve davetler gelir. Tamamen kapatmak için simgesine sağ tıklayıp Çık de.`),
          !V.app.store && flip('autostart', t`Windows ile birlikte aç`, t`Bilgisayar açılınca pencere göstermeden saatin yanında başlar.`), !V.app.store && flip('links', t`Davet linklerini Nearlan'da aç`, t`Linke tıklayınca oda sorulur, sen onaylamadan girilmez.`))),
      h('div.satir.sar.mcson', {}, links(V), V.session && btn([icon('cikis'), closes() ? t`Odayı kapat` : t`Odadan ayrıl`], leave, { cls: 'sp-kirmizi', 'data-k': 'ayarayril' }), h('span.kucuk.soluk', {}, `Nearlan ${V.app.version}`))))];
  }
  function screen() {
    if (mcLook()) return mcScreen();
    const V = getV(), s = V.settings;
    const box = (ad, title, text) => h('label.kutu', {}, h('input', { type: 'checkbox', checked: s[ad], 'data-k': 'ayar-' + ad, onchange: (e) => act('ayar', { ad, deger: e.target.checked }, 'ayar-' + ad) }), h('span', {}, h('b', {}, title), h('br'), h('span.kucuk.soluk', {}, text)));
    return [h('header.ust', {}, back(), h('b', {}, t`Ayarlar`), h('div.itici'), langPicker()),
      h('div.zaman', {}, h('div.ic', {},
        h('section.adim', {}, h('h2', {}, t`Tema`), skins('gorunum'), s.skin === 'ozel' ? h('div.satir.sar', {}, h('p.kucuk.soluk.doldur', {}, t`Renkleri, resmi, yazıyı ve düzeni arayüzünün içinden değiştirirsin.`), btn(t`Arayüzler`, () => openPage('arayuzler'), { 'data-k': 'arayuzler' }), btn(t`Arayüzünü düzenle`, () => editNow(), { cls: 'ana', 'data-k': 'arayuzduzenle' })) : [h('h3', {}, t`Renkler`), h('div.temalar', { role: 'group', 'aria-label': t`Renkler` }, Object.keys(THEMES).map((k) => h('button.tema', { type: 'button', class: s.theme === k ? 'secili' : '', 'aria-pressed': s.theme === k, 'data-tema': k, 'data-k': 'tema-' + k, onclick: () => act('ayar', { ad: 'theme', deger: k }, 'ayar-theme') },
          h('span.ornek', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), themeNames()[k])))],
          box('sounds', t`Düğme sesleri`, t`Bir şeye bastığında kısa bir tık sesi gelir.`), box('motion', t`Hareketli resimleri oynat`, t`Kapatırsan hareketli fotoğraflar ve arka planlar durur.`),
          h('label.kutlasec', {}, h('b', {}, t`Sunucu açılınca kutlama`), party(s))),
        h('section.adim', {}, h('h2', {}, t`Modlar sayfasının görünümü`), modViews('ayargorunum')),
        faces.section(),
        h('section.adim', {}, h('h2', {}, t`Arka planda çalışma`),
          box('tray', t`Pencereyi kapatınca açık kal`, t`Nearlan saatin yanına küçülür, odan sürer ve davetler gelir. Tamamen kapatmak için simgesine sağ tıklayıp Çık de.`),
          !V.app.store && box('autostart', t`Windows ile birlikte aç`, t`Bilgisayar açılınca pencere göstermeden saatin yanında başlar.`)),
        h('section.adim', {}, h('h2', {}, t`Davet ve görünürlük`),
          !V.app.store && box('links', t`Davet linklerini Nearlan'da aç`, t`Linke tıklayınca oda sorulur, sen onaylamadan girilmez.`),
          s.discordReady && box('presence', t`Discord profilimde göster`, t`Oynadığın oyun ve odadaki kişi sayısı görünür. Oda kodu ve arkadaşların görünmez.`), news(V.hook)),
        h('div.satir.sar', {}, links(V), h('span.kucuk.soluk', {}, `Nearlan ${V.app.version}`))))];
  }

  /** Sunucu açılınca Discord kanalına yazma. Adres gizlidir, kaydedildikten sonra bir daha gösterilmez. */
  function news(H) {
    const save = async () => { if (await act('haber', st.hook)) { st.hook = ''; st.hookOpen = false; say(t`Bağlandı. Kanalına bir deneme iletisi gitti.`); render(); } };
    return h('div.haber', { 'data-k': 'haber' }, h('div.satir', {}, h('span.doldur', {}, h('b', {}, t`Sunucu açılınca Discord kanalıma yaz`), h('br'), h('span.kucuk.soluk', {}, t`Sunucunun açıldığı ve kaç kişinin oynadığı yazılır. Oda kodu ve oyuncu adları gitmez.`)),
      H.on ? [h('span.kucuk.iyi', {}, t`Bağlı`), btn(t`Kaldır`, () => act('haber', ''), { cls: 'yazi', busy: 'haber', 'data-k': 'haberkaldir' })] : btn(st.hookOpen ? t`Vazgeç` : t`Bağla`, () => { st.hookOpen = !st.hookOpen; st.hook = ''; render(); }, { 'data-k': 'haberac', 'aria-expanded': Boolean(st.hookOpen) })),
    H.error && h('p.kucuk.kotu', { role: 'alert' }, t`Discord bu adresi artık kabul etmiyor. Kaldırıp yeniden bağla.`),
    !H.on && st.hookOpen && [h('p.kucuk.soluk', {}, t`Discord'da kanalın ayarlarını aç, Entegrasyonlar bölümünde bir webhook oluştur ve adresini kopyalayıp buraya yapıştır. Adresi kimseyle paylaşma; bilen herkes kanalına yazabilir.`),
      h('div.satir', {}, h('input.doldur', { type: 'password', maxLength: 300, value: st.hook, autocomplete: 'off', placeholder: 'https://discord.com/api/webhooks/…', 'aria-label': t`Webhook adresi`, 'data-k': 'haberadres', oninput: (e) => { st.hook = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') save(); } }), btn(t`Kaydet`, save, { cls: 'ana', busy: 'haber', 'data-k': 'haberkaydet' }))]);
  }

  // ---- istatistik ----
  const hours = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? t`${m} dk` : t`${nf(Math.floor(m / 60))} sa ${m % 60} dk`; };
  function statsScreen() {
    const { people, since } = getV().stats, others = people.filter((p) => !p.me), top = (l, f) => l.filter((p) => f(p)).sort((a, b) => f(b) - f(a))[0];
    const name = (p) => (p.me ? t`${p.name} (sen)` : p.name);
    const mate = top(others, (p) => p.ms), host = top(people, (p) => p.opened), fast = people.filter((p) => p.ping !== null).sort((a, b) => a.ping - b.ping)[0];
    const card = (title, p, value) => p && h('div.kart', {}, h('span.kucuk.soluk', {}, title), h('b', {}, name(p)), h('span', {}, value));
    return [h('header.ust', {}, back(), h('b', {}, t`Grup istatistikleri`), h('div.itici')),
      h('div.zaman', {}, h('div.ic', {},
        !people.length ? h('div.bosluk', {}, h('h2', {}, t`Henüz birlikte oynamadınız`), h('p.soluk', {}, t`Odada sunucu açılıp en az iki kişi olunca süre işlemeye başlar.`)) : [
          h('div.kartlar', {}, card(t`En çok birlikte oynadığın`, mate, mate && hours(mate.ms)), card(t`Sunucuyu en çok açan`, host, host && t`${host.opened} kez`), card(t`İnterneti en hızlı yanıt veren`, fast, fast && `${nf(fast.ping)} ms`)),
          h('table.tablo', {}, h('thead', {}, h('tr', {}, [t`Kişi`, t`Oyun süresi`, t`Açtığı sunucu`, t`Kendi interneti`].map((x) => h('th', { scope: 'col' }, x)))),
            h('tbody', {}, people.map((p) => h('tr', { 'data-k': 'ist-' + p.id }, h('th', { scope: 'row' }, name(p)), h('td', {}, hours(p.ms)), h('td', {}, nf(p.opened)), h('td', {}, p.ping === null ? '–' : `${nf(p.ping)} ms`))))),
          h('p.kucuk.soluk', {}, since && t`${new Date(since).toLocaleDateString(locale(), { dateStyle: 'long' })} tarihinden beri.`, ' ', t`Bu sayılar yalnızca senin bilgisayarında tutulur, kimseye gönderilmez.`),
          confirmed('istsil') ? confirmRow(t`Bütün istatistikler silinsin mi?`, async () => { if (await act('istatistikSil')) say(t`İstatistikler silindi.`); }) : h('div.satir', {}, btn(t`Sıfırla`, () => ask('istsil'), { cls: 'yazi', 'data-k': 'istsil' }))]))];
  }

  // ---- neden bağlanamıyorum ----
  async function check(where) { st.doctor = null; st.from = where; const r = await act('teshis'); if (r) { st.doctor = r; render(); } }
  /** where: 'giris' ya da odanın kodu; başka yerde yapılan denetimin sonucu gösterilmez. */
  function doctor(where, busy) {
    const d = st.from === where ? st.doctor : null, mark = { iyi: '✓', uyari: '!', kotu: '✕', atla: '–' };
    return h('section.doktor', { 'data-k': 'doktor' },
      btn([icon('yardim'), busy ? t`Bakılıyor, birkaç saniye sürer…` : d ? t`Yeniden denetle` : t`Neden bağlanamıyorum?`], () => check(where), { busy: 'teshis', 'data-k': 'teshis' }),
      d && !busy && h('div.sonuc', { role: 'status', class: d.ok ? 'tamam' : '' }, h('b', {}, tr(d.text)), h('p', {}, tr(d.fix)),
        h('ul', {}, d.steps.map((s) => h('li', {}, h('span.im', { class: s.state, 'aria-hidden': 'true' }, mark[s.state]), tr(s.name), h('span.gizli', {}, s.state === 'iyi' ? t`sorun yok` : s.state === 'atla' ? t`bakılamadı` : t`sorun var`)))),
        h('div.satir', {}, btn(t`Sorun bildir`, openReport, { 'data-k': 'doktorrapor' }))));
  }

  // ---- sorun bildir ----
  async function openReport() { st.report = null; openPage('rapor'); const r = await act('rapor'); if (typeof r === 'string') { st.report = r; render(); } }
  async function copyReport(open) {
    if (open && !st.story.trim()) { say(t`Önce ne olduğunu kısaca yaz.`); document.querySelector('[data-k=raporyazi]')?.focus(); return; }
    if (await act('raporKopyala', { text: st.story, ac: open })) say(open ? t`Rapor kopyalandı. Açılan sayfada yazı alanına tıklayıp Ctrl+V'ye bas.` : t`Rapor kopyalandı.`);
  }
  function reportScreen() {
    const ready = st.report !== null;
    return [h('header.ust', {}, back(), h('b', {}, t`Sorun bildir`), h('div.itici')),
      h('div.zaman', {}, h('div.ic.rapor', {},
        h('label.alan', {}, h('h2', {}, t`Ne oldu?`), h('textarea', { rows: 5, maxLength: 4000, value: st.story, 'data-k': 'raporyazi', placeholder: t`Ne yapıyordun, ne oldu? Örneğin: Arkadaşım odaya girdi ama sunucuyu göremedi.`, oninput: (e) => { st.story = e.target.value; } })),
        h('section.adim', {},
          h('p', {}, t`Nearlan yazdıklarına kısa bir teknik rapor ekler. Hiçbir şey kendiliğinden gönderilmez.`),
          h('div.satir.sar', {}, btn(t`Kopyala ve GitHub'ı aç`, () => copyReport(true), { cls: 'ana', disabled: !ready, busy: 'raporKopyala', 'data-k': 'raporgithub' }), btn(t`Raporu kopyala`, () => copyReport(false), { disabled: !ready, busy: 'raporKopyala', 'data-k': 'raporkopya' }), !ready && h('span.kucuk.soluk', { role: 'status' }, t`Rapor hazırlanıyor, birkaç saniye sürer…`)),
          h('p.kucuk.soluk', {}, t`GitHub'a yazdıklarını herkes görür ve ücretsiz bir GitHub hesabı gerekir. Hesabın yoksa raporu kopyalayıp Nearlan'ı sana öneren arkadaşına gönderebilirsin.`)),
        ready && h('details', { open: st.reportOpen, ontoggle: (e) => { st.reportOpen = e.target.open; } }, h('summary', { 'data-k': 'raporbak' }, t`Eklenen raporu gör`),
          h('div.adim', {}, h('p.kucuk.soluk', {}, t`Bilinen adlar, oda kodu, IP adresleri ve klasör yolları silindi. Yine de göndermeden önce göz at. Kendi yazdığın adlar silinmez.`), h('div.gunluk', { tabindex: 0 }, st.report)))))];
  }
  return { screen, statsScreen, reportScreen, doctor };
}
