// "Minecraft'ı başlat": kişinin launcher'ını açar; hangisi olduğu belli değilse bir kez sorar.
import { t } from './i18n.js';
import { icon } from './icons.js';

export function createPlay({ h, btn, act, say, getV, openPane, closePane }) {
  const L = () => getV().launcher, picked = () => L().list.find((x) => x.id === L().pick);
  function told(r) {
    const M = getV().mods;
    say(r.own ? t`${r.name} açılıyor. Bu launcher modları kendi klasöründen yükler; Nearlan'ın kurdukları orada görünmez.`
      : !M.key ? t`${r.name} açılıyor…` : M.launcher && r.id === 'resmi' ? t`${r.name} açılıyor. Modların için sol alttan Nearlan profilini seç.` : t`${r.name} açılıyor. Modların için ${M.versionId ?? 'Nearlan'} sürümünü seç.`);
  }
  async function start(id) {
    const r = await act('launcherAc', typeof id === 'string' ? id : undefined, 'launcher');
    if (!r) return;
    if (r.ask) { ask(); return; }
    closePane();
    told(r);
  }
  const other = async () => { if (await act('launcherSec', undefined, 'launcher')) start('kendi'); };
  /** Launcher seçme penceresi. */
  function ask() {
    openPane(() => {
      const { list, pick } = L();
      return [h('header', {}, h('h2', { id: 'pencere-baslik' }, list.length ? t`Hangi launcher'ı kullanıyorsun?` : t`Launcher'ını göster`),
        h('p.soluk', {}, list.length ? t`Seçimin hatırlanır, bundan sonra tek tıkla açılır.` : t`Bilgisayarında tanıdığım bir Minecraft launcher'ı bulamadım. Kullandığını bir kez göster, bundan sonra tek tıkla açılsın.`)),
      list.length > 0 && h('div.secenekler', {}, list.map((x) => btn([h('b', {}, x.name), x.own && h('span.kucuk.soluk', {}, t`Modları kendi klasöründen yükler`)], () => start(x.id), { cls: x.id === pick ? 'secili' : '', busy: 'launcher', 'data-k': 'launcher-' + x.id }))),
      h('div.satir.sar.sonda', {}, btn(t`Vazgeç`, closePane, { cls: 'yazi', 'data-k': 'pencere-kapat' }), btn(list.length ? t`Başka launcher seç…` : t`Launcher'ını seç`, other, { cls: list.length ? '' : 'ana', busy: 'launcher', 'data-k': 'launcher-baska' }))];
    });
  }
  const button = (key, cls = '') => btn([icon('oynat', 16), t`Minecraft'ı başlat`], () => start(), { cls, busy: 'launcher', 'data-k': key });
  /** Giriş ekranındaki kart. */
  function card() {
    const x = picked();
    return h('section.oyunkart', { 'data-k': 'oyunkart' }, h('div.doldur', {}, h('h3', {}, 'Minecraft'), h('p.kucuk.soluk', {}, x ? x.name : L().list.length ? t`Birden çok launcher bulundu, ilk açılışta sorulur.` : t`Launcher'ını ilk açılışta gösterirsin.`)),
      x && btn(t`Değiştir`, ask, { cls: 'yazi kucuk', title: t`Başka launcher seç…`, 'data-k': 'launcher-degistir' }), button('mcbaslat'));
  }
  return { card, button };
}
