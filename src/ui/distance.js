// Sunucu ayarının yazıları ve "Özel" seçilince açılan chunk kutuları. Panel ile sunucu açma ekranı aynısını kullanır.
import { LIMITS, clamp, heavy, oneDistance } from '../core/distance.js';
import { t } from './i18n.js';

export const flowNames = () => ({ akici: t`Akıcı`, dengeli: t`Dengeli`, uzak: t`Uzak görüş`, ozel: t`Özel` });
export const flowText = (flow) => ({ akici: t`Akıcı: 80 bloktan uzaktaki canlılar ve makineler sen yaklaşana kadar durur. Çok modlu dünyalar için önerilir.`, dengeli: t`Dengeli: 128 blok ötesi durur. Az modlu dünyalar için uygundur.`, uzak: t`Uzak görüş: en uzağı gösterir, en çok yükü getirir. Güçlü bilgisayar ister.`, ozel: t`Özel: sayıları sen seçersin. Bir chunk 16 bloktur.` })[flow];

export function createDistance({ h }) {
  let last = null, going = false; // last: seçilip henüz durum bilgisine yansımamış sayılar
  /** Art arda yapılan değişiklikler sırayla kaydedilir; biri sürerken yenisi kaybolmaz. */
  async function keep(save, o) {
    last = o;
    if (going) return;
    going = true;
    try { for (let x = null; last && x !== last;) { x = last; if (!(await save(x)) && x === last) last = null; } } finally { going = false; }
  }
  /** own: şimdiki sayılar, save: yenileri kaydeder. Eski sürümlerde tek sayı vardır. */
  return ({ mc, own: saved, mods, save, busy = false }) => {
    if (!going && last && last.sim === saved.sim && last.view === saved.view) last = null;
    const one = oneDistance(mc), own = last ?? saved;
    const put = (k) => (e) => {
      const now = last ?? own, n = clamp(k, Math.round(Number(e.target.value)) || now[k]);
      e.target.value = n;
      if (n !== now[k]) keep(save, k === 'sim' ? { sim: n, view: Math.max(n, now.view) } : { sim: Math.min(n, now.sim), view: n });
    };
    const box = (k, title, text) => h('label.chunk', {}, h('span', {}, title, text && [h('br'), h('span.kucuk.soluk', {}, text)]), h('input.sp-adet', { type: 'number', min: LIMITS[k][0], max: LIMITS[k][1], step: 1, value: own[k], disabled: busy, 'data-k': 'chunk-' + k, onchange: put(k) }));
    return h('div.chunklar', { 'data-k': 'chunklar' },
      one ? box('sim', t`Chunk sayısı`, null) : [box('sim', t`Çalışan chunk`, t`Canlılar ve makineler bu kadar uzakta çalışır.`), box('view', t`Görünen chunk`, t`Oyuncular en çok bu kadar uzağı görür.`)],
      heavy(one ? { sim: own.sim, view: own.sim } : own, mods) && h('p.uyari.kucuk', { role: 'status' }, t`Bu kadar chunk sunucuyu yorabilir. Oyun takılırsa sayıları düşür.`));
  };
}
