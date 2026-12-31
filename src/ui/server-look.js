// Sunucu Paneli'ndeki "Sunucu listesinde görünüş": Minecraft'ın listesinde çıkan yazı, rengi ve resim.
import { icon } from './icons.js';
import { t } from './i18n.js';

/** Minecraft'ın kendi yazı renkleri. */
const COLORS = [['f', '#ffffff', () => t`Beyaz`], ['e', '#ffff55', () => t`Sarı`], ['6', '#ffaa00', () => t`Turuncu`], ['a', '#55ff55', () => t`Yeşil`], ['b', '#55ffff', () => t`Turkuaz`], ['9', '#5555ff', () => t`Mavi`], ['d', '#ff55ff', () => t`Pembe`], ['c', '#ff5555', () => t`Kırmızı`]];
const SIDE = 64, MAX_FILE = 30 * 1024 * 1024;

export function createServerLook({ h, btn, card, press, reopen, say }) {
  /** Seçilen resmin ortası kare kesilip Minecraft'ın istediği boya küçültülür. */
  async function use(file) {
    let bytes = null;
    try {
      if (file.size > MAX_FILE) throw new Error('BUYUK');
      const bmp = await createImageBitmap(file), n = Math.min(bmp.width, bmp.height), cv = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE }), c = cv.getContext('2d');
      c.imageSmoothingEnabled = n > SIDE; // küçük piksel resimler bulanıklaşmasın
      c.imageSmoothingQuality = 'high';
      c.drawImage(bmp, (bmp.width - n) / 2, (bmp.height - n) / 2, n, n, 0, 0, SIDE, SIDE);
      bmp.close();
      bytes = new Uint8Array(await (await new Promise((ok) => { cv.toBlob(ok, 'image/png'); })).arrayBuffer());
    } catch { say(t`Bu resim açılamadı. Başka bir resim dene.`); return; }
    press({ is: 'simge', value: bytes });
  }
  function pick() {
    const i = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
    i.onchange = () => { i.remove(); if (i.files[0]) use(i.files[0]); };
    i.oncancel = () => i.remove();
    document.body.append(i); // sayfada durmazsa seçim gelmeden bellekten silinebilir
    i.click();
  }
  return (d) => {
    const s = d.sign;
    if (!s) return null;
    const color = COLORS.find(([k]) => k === s.renk) ?? COLORS[0];
    return card(t`Sunucu listesinde görünüş`, h('p.kucuk.soluk', {}, t`Yazı LAN listesinde de görünür. Resim yalnız sunucuyu Minecraft'taki listene eklersen çıkar.`),
      h('div.spvit', { 'data-k': 'spvitrin' }, s.resim ? h('img', { src: `data:image/png;base64,${s.resim}`, alt: '', width: SIDE, height: SIDE }) : h('span.spvit-bos', {}, icon('resim', 24)), h('span.spvit-yazi', { style: { color: s.ad ? color[1] : '#ffffff' } }, s.ad || s.asil)),
      h('div.satir.sar', {}, h('input.doldur', { type: 'text', maxLength: 45, value: s.ad, placeholder: s.asil, 'aria-label': t`Sunucunun listedeki adı`, autocomplete: 'off', spellcheck: false, 'data-k': 'spad', onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }, onchange: (e) => press({ is: 'vitrin', value: e.target.value }) }),
        btn(s.resim ? t`Resmi değiştir` : t`Resim seç`, pick, { busy: 'sp-simge', 'data-k': 'spresim' }), s.resim && btn(t`Kaldır`, () => press({ is: 'simge', value: null }), { cls: 'yazi', busy: 'sp-simge', 'data-k': 'spresimsil' })),
      s.ad !== '' && h('div.spvit-renk', { role: 'group', 'aria-label': t`Renk` }, COLORS.map(([k, hex, name]) => h('button', { type: 'button', class: k === s.renk ? 'secili' : '', 'aria-pressed': k === s.renk, 'aria-label': name(), title: name(), style: { backgroundColor: hex }, 'data-k': 'sprenk-' + k, onclick: () => press({ is: 'vitrin', renk: k }) }, k === s.renk && icon('onay', 18)))),
      s.wait && reopen(d, 'spvitrinyeni', t`Yeni görünüş sunucu yeniden açılınca geçerli olur.`));
  };
}
