// Ayarlar, grup istatistikleri ve "Neden bağlanamıyorum?" ekran parçaları.
import { locale, t, tr } from './i18n.js';
import { THEMES } from './themes.js';
import { icon } from './icons.js';

const st = { doctor: null, from: null };

export function createSettings({ h, btn, act, say, nf, confirmRow, ask, confirmed, getV, render, brand, langPicker, goBack, openPage, faces }) {
  const back = () => btn(t`← Geri`, goBack, { cls: 'yazi', 'data-k': 'geri' });
  const themeNames = () => ({ grafit: t`Grafit`, gece: t`Gece mavisi`, orman: t`Orman`, murdum: t`Mürdüm`, kum: t`Kum (açık)`, kar: t`Kar (açık)` });

  function screen() {
    const V = getV(), s = V.settings;
    const box = (ad, title, text) => h('label.kutu', {}, h('input', { type: 'checkbox', checked: s[ad], 'data-k': 'ayar-' + ad, onchange: (e) => act('ayar', { ad, deger: e.target.checked }, 'ayar-' + ad) }), h('span', {}, h('b', {}, title), h('br'), h('span.kucuk.soluk', {}, text)));
    return [h('header.ust', {}, back(), h('b', {}, t`Ayarlar`), h('div.itici'), langPicker()),
      h('div.zaman', {}, h('div.ic', {},
        h('section.adim', {}, h('h2', {}, t`Tema`), h('div.temalar', { role: 'group', 'aria-label': t`Tema` }, Object.keys(THEMES).map((k) => h('button.tema', { type: 'button', class: s.theme === k ? 'secili' : '', 'aria-pressed': s.theme === k, 'data-tema': k, 'data-k': 'tema-' + k, onclick: () => act('ayar', { ad: 'theme', deger: k }, 'ayar-theme') },
          h('span.ornek', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), themeNames()[k])))),
        faces.section(),
        h('section.adim', {}, h('h2', {}, t`Arka planda çalışma`),
          box('tray', t`Pencereyi kapatınca açık kal`, t`Nearlan saatin yanına küçülür, odan sürer ve davetler gelir. Tamamen kapatmak için simgesine sağ tıklayıp Çık de.`),
          box('autostart', t`Windows ile birlikte aç`, t`Bilgisayar açılınca pencere göstermeden saatin yanında başlar.`)),
        h('section.adim', {}, h('h2', {}, t`Davet ve görünürlük`),
          box('links', t`Davet linklerini Nearlan'da aç`, t`Linke tıklayınca oda sorulur, sen onaylamadan girilmez.`),
          s.discordReady && box('presence', t`Discord profilimde göster`, t`Oynadığın oyun ve odadaki kişi sayısı görünür. Oda kodu ve arkadaşların görünmez.`)),
        h('div.satir.sar', {}, btn(t`Grup istatistikleri`, () => openPage('istatistik'), { 'data-k': 'istatistik' }), btn(t`Kullanım kılavuzu`, () => act('kilavuz'), { 'data-k': 'kilavuz' }), h('span.kucuk.soluk', {}, `Nearlan ${V.app.version}`))))];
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
        h('ul', {}, d.steps.map((s) => h('li', {}, h('span.im', { class: s.state, 'aria-hidden': 'true' }, mark[s.state]), tr(s.name), h('span.gizli', {}, s.state === 'iyi' ? t`sorun yok` : s.state === 'atla' ? t`bakılamadı` : t`sorun var`))))));
  }
  return { screen, statsScreen, doctor };
}
