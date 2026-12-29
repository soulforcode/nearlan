// İlk açılış rehberi: tema, ad, oyun, bağlantı, sonra doğrudan oda. Yalnızca uygulamayı ilk kez açana çıkar.
import { FACES } from '../core/face.js';
import { icon } from './icons.js';
import { t, tr } from './i18n.js';

const FRIENDS = [['Kaan', 60], ['Ece', 130], ['Mert', 45], ['Lara', 110]];

export function createFirstRun({ h, btn, act, say, brand, bold, langPicker, getV, render, faces, form, map, isMc, setupInfo, enter, joinLink, skins, settingsButton }) {
  let coach = false; // Ayarlar düğmesini gösteren balon
  let now = null; // açık adımın sırası; rehber kapalıysa null
  /** Store sürümünde yalnız basit bağlantı var, o adım sorulmaz. */
  const list = () => ['tema', 'sen', 'oyun', !getV().app.store && 'ag', 'basla'].filter(Boolean);
  const finish = () => act('rehberBitti', { name: form.name, mode: form.mode });
  function start() { now = 0; }
  function stop() { now = null; coach = false; }
  function skip() { stop(); finish(); render(); }
  function next() {
    const at = list()[now];
    if (at === 'tema' && !coach) { coach = true; render(); document.querySelector('[data-k=rehber-anladim]')?.focus({ preventScroll: true }); return; }
    coach = false;
    if (at === 'sen' && !form.name.trim()) { say(t`Önce adını yaz.`); document.querySelector('[data-k=ad]')?.focus(); return; }
    now++;
    if (now === list().length - 1) finish(); // bundan sonra kapatan, bir dahakine rehberi görmez
    render();
    if (now === list().length - 1) document.querySelector('.rehber .ana')?.focus({ preventScroll: true });
  }
  const last = () => now === list().length - 1;

  /** Soldaki harita: önce yalnız sen, her adımda yeni arkadaşlar. */
  function people() {
    const me = { id: '0', name: form.name.trim() || t`sen`, ready: true, online: true, face: getV().settings.face, photo: getV().settings.photo, round: getV().settings.round };
    const el = map([me, ...FRIENDS.map(([name], i) => ({ id: String(i + 1), name, ready: last(), online: true, face: FACES[i + 1] }))],
      { ranking: [{ id: '0', ms: 8 }, ...FRIENDS.map(([, ms], i) => ({ id: String(i + 1), ms }))], hostId: last() ? '0' : null });
    const all = [...el.querySelectorAll('.kisi')], show = { tema: 1, sen: 1, oyun: 3, ag: 4, basla: 5 }[list()[now]];
    all.slice(show).forEach((x) => x.remove());
    all[0].querySelector('.etiket').textContent = me.name;
    if (show === 1) Object.assign(all[0].style, { left: '50%', top: '50%' });
    return el;
  }
  const choice = (key, on, ic, title, text, pick) => h('button', { type: 'button', class: on ? 'secili' : '', 'aria-pressed': on, onclick: pick, 'data-k': 'rehber-' + key }, icon(ic, 22), h('b', {}, title), h('span.kucuk.soluk', {}, text));
  const heading = (title, text) => h('header', {}, h('h2', {}, title), h('p.kucuk.soluk', {}, text));

  const steps = {
    tema: () => ({
      left: [t`Hoş geldin`, t`Nearlan, uzaktaki arkadaşlarınla aynı evdeymiş gibi oynaman için. Birkaç kısa adımda hazırsın.`],
      card: [heading(t`Nasıl görünsün?`, t`Üçüncüsünü kendin yaparsın: renkleri, resmi ve düzeni Ayarlar'dan değiştir.`), skins('rehbertema')],
    }),
    sen: () => ({
      left: [t`Seni tanıyalım`, t`Adın ve resmin, aynı odada olduğun arkadaşlarına görünür.`],
      card: [heading(t`Arkadaşların seni nasıl görsün?`, t`Bunları sonra değiştirebilirsin.`),
        h('div.adsatir', {}, faces.button('yuzum'), h('label.alan.doldur', {}, h('span', {}, t`Adın`),
          h('input', { type: 'text', maxLength: 20, value: form.name, 'data-k': 'ad', placeholder: t`Arkadaşların bunu görecek`, oninput: (e) => { form.name = e.target.value; render(); }, onkeydown: (e) => { if (e.key === 'Enter') next(); } }))),
        h('p.kucuk.soluk', {}, t`Fotoğraf eklemek için kareye bas. İstemezsen boş bırak.`)],
    }),
    oyun: () => ({
      left: [t`Birlikte oynayın`, t`Bir kişi oda açar, diğerleri kodla girer. Modem ayarı gerekmez.`],
      card: [heading(t`Ne oynayacaksınız?`, t`Her odada yeniden seçebilirsin.`),
        h('div.secim', { role: 'group', 'aria-label': t`Ne oynayacaksınız?` },
          choice('minecraft', isMc(), 'mod', 'Minecraft', t`Tek tıkla sunucu, mod eşitleme ve dünya yedekleri de gelir.`, () => act('odaTuru', 'minecraft')),
          choice('diger', !isMc(), 'oyun', t`Başka bir oyun`, t`Yerel ağda oynanabilen oyunlar.`, () => act('odaTuru', 'diger')))],
    }),
    ag: () => ({
      left: [t`Windows bir şey sorabilir`, t`Oyununun arkadaşlarını yerel ağda görmesi için geçici bir ağ kartı kurulur. Oda kapanınca silinir.`],
      card: [heading(t`Nasıl bağlanalım?`, t`Emin değilsen önerilen seçenekte bırak.`),
        h('div.secim', { role: 'group', 'aria-label': t`Nasıl bağlanalım?` },
          choice('tam', form.mode === 'tam', 'ag', t`Tam yerel ağ (önerilen)`, t`Odada “Hazırım” deyince Windows izin sorar, “Evet” de. Sunucu oyunun listesinde görünür.`, () => { form.mode = 'tam'; render(); }),
          choice('basit', form.mode === 'basit', 'ok', t`Basit`, t`İzin sormaz. Sunucunun adresini oyuna kendin yazarsın.`, () => { form.mode = 'basit'; render(); }))],
    }),
    basla: () => {
      const V = getV(), busy = V.joining, note = V.notice && h('div.uyari', { role: 'alert' }, tr(V.notice)), open = (cls) => btn(busy ? t`Hazırlanıyor…` : t`Oda aç`, () => enter('odaAc'), { cls, busy: 'giris', disabled: busy, 'data-k': 'odaac' });
      return {
        left: [t`Sonra ne olacak?`, h('ol.sonra', {}, (V.link
          ? [t`**Odaya katıl.** Arkadaşların seni orada bekliyor.`, t`**Herkes “Hazırım” der.** Nearlan bağlantıları ölçer.`, t`**Sunucuyu açacak kişi seçilir.** Kararı oda sahibi verir.`]
          : [t`**Kodu gönder.** Arkadaşların kodla ya da davet linkiyle girer.`, t`**Herkes “Hazırım” der.** Nearlan bağlantıları ölçer.`, t`**Sunucuyu kimin açacağını seç.** Nearlan en uygun kişiyi önerir.`])
          .concat(t`**Oynayın.** Oda kapanınca geçici ağ da silinir.`).map((x) => h('li', {}, h('span', {}, bold(x)))))],
        card: V.link ? [heading(t`Hazırsın, ${form.name.trim()}`, t`Davet edildiğin oda seni bekliyor.`), note,
          h('div.bolum', { 'data-k': 'rehber-davet' }, btn(busy ? t`Bağlanıyor…` : t`Davet edildiğin odaya katıl`, joinLink, { cls: 'ana buyuk', busy: 'giris', disabled: busy, 'data-k': 'link-katil' })),
          h('div.bolum', {}, h('span.kucuk.soluk', {}, t`Ya da kendi odanı aç`), open('')), setupInfo()]
          : [heading(t`Hazırsın, ${form.name.trim()}`, t`Yeni bir oda aç ya da arkadaşınınkine gir.`), note,
            h('div.bolum', { 'data-k': 'rehber-oda' }, open('ana buyuk')),
            h('div.bolum', {}, h('label.kucuk.soluk', { htmlFor: 'kodgir' }, t`Arkadaşın kod mu gönderdi?`),
              h('div.satir.sar', {}, h('input.kodgir', { id: 'kodgir', type: 'text', maxLength: 400, value: form.code, 'data-k': 'kod', placeholder: 'XXXX-XXXX-XXXX-XXXX', spellcheck: false, autocomplete: 'off',
                oninput: (e) => { form.code = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') enter('katil'); } }), btn(t`Giriş izni iste`, () => enter('katil'), { busy: 'giris', disabled: busy, 'data-k': 'katil' }))), setupInfo()],
      };
    },
  };

  function screen() {
    const all = list(), n = now + 1, { left: [title, text], card } = steps[all[now]]();
    return [h('header.ust', {}, brand(), h('div.itici'), !last() && btn(t`Rehberi geç`, skip, { cls: 'yazi', 'data-k': 'rehber-gec' }), h('span.ayaryeri', { class: coach ? 'isikta' : '' }, settingsButton(), coach && balloon()), langPicker()),
      h('div.giris.rehber', {},
        h('section.tanit', {}, people(), h('h1', {}, title), typeof text === 'string' ? h('p.soluk', {}, text) : text),
        h('section.kutucuk', {},
          h('div.ilerleme', { role: 'img', 'aria-label': t`Adım ${n} / ${all.length}` }, all.map((_, i) => h('i', { class: i < now ? 'bitti' : i === now ? 'simdi' : '' }))),
          h('div.icerik', { 'data-k': 'rehber-' + all[now] + '-adimi' }, card),
          h('div.alt', {}, now ? btn(t`← Geri`, () => { now--; render(); }, { cls: 'yazi', 'data-k': 'rehber-geri', disabled: getV().joining }) : h('span'),
            last() ? btn(t`Önce etrafa bakayım`, () => { stop(); render(); }, { cls: 'yazi', 'data-k': 'rehber-bitir', disabled: getV().joining }) : btn(t`Devam`, next, { cls: 'ana buyuk', 'data-k': 'rehber-ileri', disabled: coach })))), coach && h('div.karart', { 'aria-hidden': 'true' })];
  }
  /** Ayarlar düğmesini okla gösterir. */
  function balloon() {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 70 74');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', 'M8 68C40 66 54 44 52 8 M39 21L52 7l13 14');
    svg.append(path);
    return h('div.balon', { role: 'dialog', 'aria-label': t`Ayarlar`, 'data-k': 'balon' }, svg, h('div.balonic', {}, h('b', {}, t`Fikrin değişirse buraya bas`), h('p.kucuk', {}, t`Temayı, renkleri ve sesleri Ayarlar'dan her zaman değiştirebilirsin.`), btn(t`Anladım`, next, { cls: 'ana', 'data-k': 'rehber-anladim' })));
  }
  return { screen, start, stop, get on() { return now !== null; }, get step() { return now; }, get last() { return now !== null && last(); } };
}
