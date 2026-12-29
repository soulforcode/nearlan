// Minecraft temasının iskeleti: soldaki menü ve odanın üstündeki harita. Renkler ve kutular minecraft.css'te.
import { t } from './i18n.js';
import { icon } from './icons.js';
import { ICONS } from './themes.js';

const NS = 'http://www.w3.org/2000/svg';
function logo() {
  const make = (name, props) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); return e; };
  const svg = make('svg', { viewBox: '0 0 24 24', class: 'raylogo', 'aria-hidden': 'true' });
  svg.append(make('circle', { cx: 12, cy: 12, r: 10, class: 'halka' }), make('circle', { cx: 12, cy: 12, r: 4.4, class: 'ben' }), make('circle', { cx: 19, cy: 5, r: 2.8, class: 'biri' }));
  return svg;
}

export function createMinecraft({ h, btn, say, getV, together, isMc, page, go, chat, openPage, openMods, openMap, openPanel }) {
  /** Açık sayfa menüde hangi düğmeye karşılık geliyor? Alt sayfalar Ayarlar'ın altındadır. */
  const NESTED = { istatistik: 'ayarlar', rapor: 'ayarlar', depolama: 'ayarlar', arayuzler: 'ayarlar', arayuzyap: 'ayarlar' };
  function rail() {
    const V = getV(), S = V.session?.room ? V.session : null, now = NESTED[page()] ?? page(), c = S && together.chatInfo(S);
      /** Kutuya sığmayan uzun adlar (Einstellungen gibi) düz ve küçük yazılır. */
    const cls = (text, on) => [on, text.length > 8 && 'uzun'].filter(Boolean).join(' ');
    const item = (key, ic, text, on, onclick, more) => h('button.raybtn', { type: 'button', class: cls(text, on && 'secili'), 'aria-current': on ? 'page' : null, onclick, 'data-k': key }, icon(ic), h('span.t', {}, text), more);
    return h('nav.ray', { 'data-k': 'ray', 'aria-label': t`Menü` }, logo(),
      item('evgit', 'ev', S ? t`Oda` : t`Giriş`, !now, () => go(null)),
      c?.can && h('button.raybtn', { type: 'button', class: cls(t`Sohbet`, c.open && 'acik'), 'aria-pressed': c.open, onclick: chat, 'data-k': 'sohbet' }, icon('sohbet'), h('span.t', {}, t`Sohbet`), c.n > 0 && h('span.sayac', {}, c.n > 99 ? '99+' : String(c.n))),
      S && isMc() && item('harita', 'harita', t`Harita`, now === 'harita', openMap),
      isMc() && item('modlar', 'mod', t`Modlar`, now === 'modlar', () => openMods()),
      S && isMc() && V.mc.sp && item('spac', 'panel', t`Panel`, now === 'panel', () => openPanel()),
      h('span.doldur'), item('ayarlar', 'ayar', t`Ayarlar`, now === 'ayarlar', () => openPage('ayarlar')));
  }

  /** Odanın üstü: harita, haritada odadakiler, dünyanın adı ve sunucunun durumu. */
  function hero(S, R, { people, status, play, code, leave, sure }) {
    const V = getV(), on = R.server.status === 'calisiyor', name = R.world?.name ?? V.mc.sp?.world ?? null, who = R.members.find((m) => m.owner)?.name ?? '', text = name ?? (who ? t`${who} odası` : t`Oda`), address = S.connect?.address;
    const heads = [...people.querySelectorAll('.kisi')], high = [30, 74, 12, 58, 88, 40];
    heads.forEach((e, i) => Object.assign(e.style, { left: `${(100 * (i + 0.5)) / heads.length}%`, top: `${high[i % 6]}%` }));
    return h('section.zirve', { class: on ? 'acik' : '' }, h('div.zirveharita', { 'aria-hidden': 'true' }), people,
      h('div.zirveust', {}, code, leave), sure && h('div.zirvesor.uyari', {}, sure),
      h('div.zirvealt', {}, h('div.doldur', {}, h('div.zirvead', {}, h('h1', { class: text.length > 18 ? 'uzun' : '', title: text }, text), R.icon && R.icon !== ICONS[0] && h('span.odasimge', { 'aria-hidden': 'true' }, R.icon)),
        h('div.satir.sar.zirvedurum', { role: 'status' }, h('span.kare', { class: on ? 'iyi' : R.server.status === 'hata' ? 'kotu' : '', 'aria-hidden': 'true' }), h('span.t', { class: on ? 'yesil' : 'sonuk' }, status),
          on && address && !address.startsWith('http') && btn([h('span', {}, address), icon('kopya', 14)], () => { window.nearlan.yap('kopyala', address); say(t`Adres kopyalandı.`); }, { cls: 'zirveadres', title: t`Kopyala`, 'data-k': 'adresk2' }))), play));
  }
  return { rail, hero };
}
