// Sunucu paneli: yalnızca Nearlan'ın bu bilgisayarda çalıştırdığı Minecraft sunucusu açıkken görünür. Komut yazmadan ayar ve oyuncu yönetimi.
import { t } from './i18n.js';

const st = { menu: null, text: '' };

export function createServerPanel({ h, btn, act, say, select, getV, render, confirmRow, ask, confirmed, faces }) {
  const press = (o, key = o.is) => act('mcPanel', o, 'panel-' + key);
  const levels = () => [['peaceful', t`Barışçıl`], ['easy', t`Kolay`], ['normal', t`Normal`], ['hard', t`Zor`]];
  const modes = () => [['survival', t`Hayatta kalma`], ['creative', t`Yaratıcı`], ['adventure', t`Macera`], ['spectator', t`İzleyici`]];
  /** Yan yana düğmeler; seçili olan dolu görünür. */
  const choice = (label, list, value, is, disabled) => h('div.pnsatir', {}, h('span', {}, label), h('div.tur', { role: 'group', 'aria-label': label, 'data-n': list.length }, list.map(([v, x]) => btn(x, () => press({ is, value: v }), { cls: value === v ? 'secili' : '', 'aria-pressed': value === v, disabled: disabled || value === undefined, busy: 'panel-' + is, 'data-k': `pn-${is}-${v}` }))));
  const once = (label, is, list) => h('div.pnsatir', {}, h('span', {}, label), h('div.satir.sar', {}, list.map(([v, x, done]) => btn(x, async () => { if (await press({ is, value: v }, `${is}-${v}`)) say(done); }, { busy: `panel-${is}-${v}`, 'data-k': `pn-${is}-${v}` }))));
  const rule = (P, is, title, text) => P.rules[is] !== undefined && h('label.kutu', {}, h('input', { type: 'checkbox', checked: P.rules[is], 'data-k': 'pn-' + is, onchange: (e) => press({ is, value: e.target.checked }) }), h('span', {}, title, h('br'), h('span.kucuk.soluk', {}, text)));

  function player(p, S) {
    const x = S.room.members.find((m) => m.id === p.u), open = st.menu === p.name, key = 'at-' + p.name;
    return h('li', { 'data-k': 'pnk-' + p.name }, h('div.satir', {}, faces.head({ name: p.name, face: x?.face }), h('span.doldur', {}, h('b', {}, p.name), h('br'), h('span.kucuk.soluk', {}, [modes().find(([k]) => k === p.mode)?.[1], p.op && t`yetkili`].filter(Boolean).join(' · ') || t`Oyunda`)),
      btn(open ? t`Kapat` : t`Yönet`, () => { st.menu = open ? null : p.name; render(); }, { 'aria-expanded': open, 'data-k': 'pnm-' + p.name })),
    open && h('div.pnkisi', {}, h('label.alan', {}, h('span', {}, t`Oyun türü`), select(modes(), p.mode ?? 'survival', (v) => press({ is: 'kisiTur', name: p.name, value: v }), !p.mode, 'pnt-' + p.name)),
      h('label.kutu', {}, h('input', { type: 'checkbox', checked: p.op, 'data-k': 'pno-' + p.name, onchange: (e) => press({ is: 'yetki', name: p.name, value: e.target.checked }) }), h('span', {}, t`Yetkili (op)`, h('br'), h('span.kucuk.soluk', {}, t`Oyunda komut kullanabilir. Yalnızca güvendiğin kişiye ver.`))),
      confirmed(key) ? confirmRow(t`${p.name} sunucudan atılsın mı? İsterse yeniden girebilir.`, async () => { if (await press({ is: 'at', name: p.name })) say(t`${p.name} sunucudan atıldı.`); }) : h('div.satir', {}, btn(t`Sunucudan at`, () => ask(key), { 'data-k': 'pna-' + p.name }))));
  }
  function panel(S) {
    const P = getV().mc.panel;
    if (!P) return null;
    const send = async () => { const x = st.text.trim(); if (!x) return; if (await press({ is: 'yaz', value: x })) { st.text = ''; const e = document.querySelector('[data-k=pnyaz]'); if (e) e.value = ''; say(t`Mesaj oyundakilere gönderildi.`); } };
    return h('section.mododa.panelim', { 'data-k': 'panel' }, h('header.satir.sar', {}, h('h3.doldur', {}, t`Sunucu paneli`), btn(t`Şimdi kaydet`, async () => { if (await press({ is: 'kaydet' })) say(t`Dünya kaydediliyor.`); }, { cls: 'yazi', busy: 'panel-kaydet', 'data-k': 'pn-kaydet' })),
      h('div.pnbolum', {}, h('h4', {}, t`Oyundakiler`), P.people.length ? h('ul.pnliste', {}, P.people.map((p) => player(p, S))) : h('p.kucuk.soluk', {}, t`Şu an oyunda kimse yok.`),
        P.people.length > 0 && h('div.satir', {}, h('input.doldur', { type: 'text', maxLength: 200, value: st.text, placeholder: t`Oyundakilere mesaj yaz`, 'aria-label': t`Oyundakilere mesaj yaz`, autocomplete: 'off', 'data-k': 'pnyaz', oninput: (e) => { st.text = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) send(); } }), btn(t`Gönder`, send, { busy: 'panel-yaz', 'data-k': 'pnyazg' }))),
      h('div.pnbolum', {}, h('h4', {}, t`Oyun ayarları`),
        P.hardcore ? h('p.kucuk.soluk', {}, t`Bu dünya Zorlu (hardcore) türünde; zorluk değiştirilemez.`) : choice(t`Zorluk`, levels(), P.level ?? undefined, 'zorluk'),
        choice(t`Herkesin oyun türü`, modes(), P.mode ?? undefined, 'tur'),
        once(t`Saat`, 'saat', [['day', t`Gündüz yap`, t`Gündüz oldu.`], ['night', t`Gece yap`, t`Gece oldu.`]]),
        once(t`Hava`, 'hava', [['clear', t`Güneşli`, t`Hava açılıyor.`], ['rain', t`Yağmurlu`, t`Yağmur başlıyor.`], ['thunder', t`Fırtınalı`, t`Fırtına başlıyor.`]])),
      h('div.pnbolum', {}, rule(P, 'esya', t`Ölünce eşyalar kalsın`, t`Ölen kişi eşyalarını ve deneyimini kaybetmez.`), rule(P, 'zarar', t`Yaratıklar dünyaya zarar verebilsin`, t`Kapatırsan Creeper patlaması blokları kırmaz; köylüler de ekin toplamaz.`), rule(P, 'gun', t`Gece ve gündüz ilerlesin`, t`Kapatırsan saat olduğu yerde kalır.`)));
  }
  return { panel };
}
