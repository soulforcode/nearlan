// Mod resimlerini büyük gösteren pencere. Küçük resim hemen açılır, büyüğü ve modun diğer resimleri inince yerine geçer.
import { icon } from './icons.js';
import { t } from './i18n.js';

/** dialog: index.html'deki #buyuk */
export function createViewer({ h, btn, dialog }) {
  let now = null; // { title, list: [{ small, big, title, icon }], at, visit }
  const loaded = new Set(); // büyüğü inmiş resimler; geri dönünce küçüğü görünüp kaybolmasın
  const img = h('img', { alt: '', draggable: false }), title = h('h2', { id: 'buyuk-baslik' }), count = h('span.kucuk.soluk', { role: 'status' }), note = h('p.kucuk.soluk'), page = h('span');
  const arrow = (d, name) => h('button.gez', { type: 'button', class: d < 0 ? 'geri' : 'ileri', onclick: () => step(d) }, icon('ok', 24), h('span.gizli', {}, name));
  let prev, next, close, built = false;

  function build() {
    prev = arrow(-1, t`Önceki resim`);
    next = arrow(1, t`Sonraki resim`);
    close = h('button.yazi.kapa', { type: 'button', onclick: () => dialog.close() }, icon('carpi', 20), h('span.gizli', {}, t`Kapat`));
    dialog.replaceChildren(h('header', {}, title, count, page, close), h('div.perde', {}, prev, img, next), note);
    if (built) return;
    built = true;
    dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.classList.contains('perde')) dialog.close(); });
    dialog.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else return; e.preventDefault(); });
    dialog.addEventListener('close', () => { now = null; img.removeAttribute('src'); });
  }
  function step(d) { if (!now || now.list.length < 2) return; now.at = (now.at + d + now.list.length) % now.list.length; draw(); }
  /** Büyüğü arkada indirir; o sırada kişi başka resme geçtiyse yerine koymaz. */
  function fetchBig(x, show) {
    if (loaded.has(x.big)) return;
    const pre = new Image();
    pre.onload = () => { loaded.add(x.big); if (show && now?.list[now.at] === x) { img.src = x.big; dialog.classList.remove('iniyor'); } };
    pre.onerror = () => { if (show && now?.list[now.at] === x) dialog.classList.remove('iniyor'); }; // küçüğü ekranda kalır
    pre.src = x.big;
  }
  function draw() {
    const x = now.list[now.at], many = now.list.length > 1, ready = loaded.has(x.big) || x.big === x.small;
    title.textContent = now.title;
    count.textContent = many ? `${now.at + 1} / ${now.list.length}` : '';
    note.textContent = x.title ?? '';
    prev.hidden = next.hidden = !many;
    img.alt = x.title || now.title;
    img.src = ready ? x.big : x.small;
    dialog.classList.toggle('iniyor', !ready);
    dialog.classList.toggle('simge', x.icon === true);
    fetchBig(x, true);
    if (many) fetchBig(now.list[(now.at + 1) % now.list.length], false);
  }
  /** m: { project, title, icon, pic }. what: 'pic' (kart resmi) ya da 'icon'; list, at: resimleri zaten bilinen mod; visit: sayfasını açar. */
  function open(m, { what = 'icon', list = null, at = 0, visit = null } = {}) {
    const first = what === 'pic' ? m.pic : m.icon;
    if (!list?.length && !first) return;
    build();
    const mine = now = { title: m.title, list: list?.length ? list : [{ small: first, big: first, title: '', icon: what === 'icon' }], at };
    page.replaceChildren(...(visit ? [btn(t`Sayfasını aç`, () => { dialog.close(); visit(); }, { cls: 'yazi' })] : []));
    draw();
    if (!dialog.open) dialog.showModal();
    close.focus({ focusVisible: false });
    if (list?.length || !m.project) return;
    window.nearlan.yap('modResimler', m.project).then((r) => {
      if (now !== mine || !r?.value) return; // kapatıldı ya da başka mod açıldı
      const { gallery, icon: big } = r.value, was = mine.at;
      if (what === 'icon') mine.list = [{ ...mine.list[0], big: big ?? first }, ...gallery];
      else if (gallery.length) { const i = gallery.findIndex((g) => g.small === first); mine.list = i < 0 ? [mine.list[0], ...gallery] : gallery; mine.at = Math.max(0, i); }
      if (was || what === 'icon') mine.at = was;
      draw();
    }).catch(() => {});
  }
  return { open };
}
