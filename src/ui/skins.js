// Uygulamanın görünüşü (tema) kartları: rehberde ve Ayarlar'da aynı kartlar durur. Hazır olmayanlar yalnızca yerini tutar.
import { t } from './i18n.js';
import { SKINS } from './themes.js';

const NS = 'http://www.w3.org/2000/svg';
function draw(kids) {
  const make = (name, props) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); return e; };
  const svg = make('svg', { viewBox: '0 0 120 80', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid slice' });
  svg.append(...kids.map(([name, props]) => make(name, props)));
  return svg;
}
const ring = (r) => ['circle', { cx: 60, cy: 40, r, class: 'halka' }], dot = (cx, cy, r, cls) => ['circle', { cx, cy, r, class: cls }], box = (x, y, w, h, fill) => ['rect', { x, y, width: w, height: h, fill }];
const PICTURES = {
  nearlan: () => draw([ring(12), ring(24), ring(37), dot(60, 40, 6, 'ben'), dot(80, 27, 4.5, 'biri'), dot(38, 30, 4.5, 'biri'), dot(48, 64, 4.5, 'biri')]),
  // Kuş bakışı harita ve üstünde bir oyuncu
  minecraft: () => draw([box(0, 0, 120, 80, '#6b9449'), box(0, 0, 45, 25, '#3f6fb0'), box(0, 25, 30, 10, '#3f6fb0'), box(45, 0, 5, 30, '#d9cc93'), box(30, 25, 15, 5, '#d9cc93'), box(30, 30, 5, 10, '#d9cc93'), box(0, 35, 30, 5, '#d9cc93'),
    box(85, 50, 35, 30, '#3f6fb0'), box(95, 40, 25, 10, '#3f6fb0'), box(80, 50, 5, 30, '#d9cc93'), box(85, 45, 10, 5, '#d9cc93'), box(90, 35, 30, 5, '#d9cc93'), box(60, 5, 25, 15, '#4c7536'), box(70, 20, 20, 5, '#4c7536'), box(5, 50, 20, 15, '#4c7536'), box(25, 60, 15, 15, '#4c7536'), box(95, 10, 20, 10, '#8d918c'), box(100, 5, 10, 5, '#eef1ef'),
    box(48, 30, 24, 24, '#fff'), box(50, 32, 20, 20, '#e3b08c'), box(50, 32, 20, 6, '#3b2a4a'), box(53, 42, 3, 3, '#3a7fc4'), box(64, 42, 3, 3, '#3a7fc4'), box(55, 47, 10, 2, '#a35b50')]),
  yeni: () => draw([['path', { d: 'M60 28v24M48 40h24', class: 'arti' }]]),
};

export function createSkins({ h, act, getV }) {
  const names = () => ({ minecraft: 'Minecraft', nearlan: 'Nearlan', yeni: t`Başka bir tema` });
  /** key: iki yerde aynı anda durmasa da düğmeler ayrı adlanır. */
  return (key) => {
    const now = getV().settings.skin, all = names();
    return h('div.gorunumler', { role: 'group', 'aria-label': t`Tema` }, Object.entries(SKINS).map(([k, ready]) => h('button.gorunum', { type: 'button', class: `${k} ${now === k ? 'secili' : ''}`, 'aria-pressed': now === k, disabled: !ready, onclick: () => act('ayar', { ad: 'skin', deger: k }, 'ayar-skin'), 'data-k': `${key}-${k}` },
      h('span.resmi', {}, PICTURES[k]()), h('b', {}, all[k]), h('span.kucuk.soluk', {}, !ready ? t`Yakında` : now === k ? t`Seçili` : t`Seç`))));
  };
}
