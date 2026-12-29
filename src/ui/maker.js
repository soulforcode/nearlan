// "Arayüzler" sayfası ve "Kendi arayüzünü yap": solda ayarlar, sağda canlı önizleme. Kaydedilene dek uygulamanın görünüşü değişmez.
import { lang, t } from './i18n.js';
import { icon } from './icons.js';
import { BACKS, MAX_PIC, MAX_THUMB, MOVES, PALETTES, PRESETS, START, cleanLook, contrast, fix, fromHsv, fromPixels, isOwn, mix, problems, randomLook, toHsv } from '../core/look.js';
import { backUrl, clipUrl, keepClip, keepPic, picUrl, toUrl } from './backdrops.js';
import { MAX_SOURCE, createClipMaker } from './clip-maker.js';
import { isAnimated, isVideo, openVideo } from './clips.js';

const pct = (n) => (n / 100).toLocaleString(lang(), { style: 'percent' });
const PAGES = ['arayuzler', 'arayuzyap'], MAX_FILE = 40 * 1024 * 1024;
const st = { id: null, look: null, first: null, undo: [], redo: [], tab: 'renk', page: 'oda', color: 'v', hsv: [0, 0, 0], hexText: null, focus: null, before: false, more: false, last: '', at: 0, scroll: false, busy: false };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function createMaker({ h, btn, act, say, getV, render, design, openPage, openPane, closePane, ask, confirmed, confirmRow, goBack }) {
  const clips = createClipMaker({ h, btn, render, openPane, closePane });
  const names = () => design.presetNames();
  const nameOf = (id) => (id.startsWith('hazir:') ? names()[id.slice(6)] : getV().designs.list.find((x) => x.id === id)?.look.name || t`Yeni arayüz`);
  const on = (page) => PAGES.includes(page);

  // ---- değişiklikler ----
  function open(id, look) {
    const l = cleanLook(look);
    Object.assign(st, { id, look: l, first: l, undo: [], redo: [], tab: 'renk', page: 'oda', focus: null, before: false, last: '', hexText: null });
    aim('v');
    openPage('arayuzyap');
  }
  /** Hazır olan değiştirilirse kopyası yapılır, kendisi hep kalır. */
  function edit(id) { const x = getV().designs.list.find((e) => e.id === id); if (x) open(x.id, x.look); else open(null, { ...PRESETS[id.slice(6)] ?? START, name: names()[id.slice(6)] ?? '' }); }
  const editNow = () => edit(getV().designs.now);
  function aim(k) { st.color = k; st.hsv = toHsv(colorOf(k)); st.hexText = null; }
  /** Aynı ayar art arda değişirse (kaydırırken) tek adım sayılır. */
  function change(patch, what) {
    const next = cleanLook({ ...st.look, ...patch }), now = Date.now();
    if (!next || same(next, st.look)) return;
    if (what !== st.last || now - st.at > 900) st.undo = [...st.undo.slice(-60), st.look];
    Object.assign(st, { look: next, redo: [], last: what, at: now, before: false });
    render();
  }
  function step(from, to) {
    const x = st[from].at(-1);
    if (!x) return;
    document.activeElement?.blur(); // odaktaki kaydırıcı da eski yerine gelsin
    st[to] = [...st[to], st.look];
    Object.assign(st, { [from]: st[from].slice(0, -1), look: x, last: '', before: false });
    aim(st.color);
    render();
  }
  const dark = () => toHsv(st.look.z)[2] < 0.5;
  /** Seçilmemiş ek renk, dört renkten kendiliğinden çıkar. */
  function colorOf(k) { const l = st.look; return l[k] ?? (k === 'line' ? mix(l.y, l.t, 0.2) : k === 'ok' ? (dark() ? '#6fdcb4' : '#0e7a53') : dark() ? '#ffc46b' : '#8a5a05'); }
  const paintColor = () => { st.hexText = null; change({ [st.color]: fromHsv(...st.hsv) }, 'renk-' + st.color); };

  // ---- resim ----
  const canvas = (w, hh) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(hh)) });
  function draw(bmp, max) { const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = canvas(bmp.width * k, bmp.height * k), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); return c; }
  const pixels = (bmp) => { const c = draw(bmp, 72); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; };
  const jpeg = (c, q) => new Promise((ok) => { c.toBlob(ok, 'image/jpeg', q); });
  /** video: hareketli olanlar da seçilebilir ve ona dosya olarak verilir. */
  function choose(then, video = null) {
    const i = Object.assign(document.createElement('input'), { type: 'file', accept: video ? 'image/*,video/mp4,video/webm,video/quicktime' : 'image/*', hidden: true });
    i.onchange = async () => {
      i.remove();
      const f = i.files[0];
      if (!f) return;
      let bmp = null;
      try {
        const live = video && (isVideo(f) || (f.size <= MAX_FILE && await isAnimated(f)));
        if (live && f.size > MAX_SOURCE) { say(t`Video en fazla 100 MB olabilir.`); return; }
        if (live) { await video(f); return; }
        if (f.size > MAX_FILE) throw new Error('BUYUK');
        bmp = await createImageBitmap(f);
        await then(bmp);
      } catch { say(isVideo(f) ? t`Bu video açılamadı. MP4, WebM ya da GIF dene.` : t`Bu resim açılamadı. Başka bir resim dene.`); } finally { bmp?.close(); render(); }
    };
    i.oncancel = () => i.remove();
    document.body.append(i); // sayfada durmazsa seçim gelmeden bellekten silinebilir
    i.click();
  }
  // Arka plan önizlemede tutulup kaydırılır. Kıpırdamadan bırakılan tıklama sayılır ve o yerin ayarını açar.
  const hold = { x: 0, y: 0, posx: 50, posy: 50, on: false, moved: false };
  const movable = () => st.tab === 'arka' && st.look.bg !== 'duz' && !st.before;
  /** Resmin kutudan taşan kısmı (ekran noktası); kayabileceği yer bu kadardır. */
  function slack(box, near = st.look.near) {
    const img = box.querySelector('.arka > :is(img, video)'), w = img?.naturalWidth || img?.videoWidth, g = img?.naturalHeight || img?.videoHeight;
    if (!w || !g) return null;
    const k = Math.max(box.clientWidth / w, box.clientHeight / g) * (1 + near / 100);
    return [w * k - box.clientWidth, g * k - box.clientHeight];
  }
  function shift(box, dx, dy) {
    let near = st.look.near, room = slack(box);
    if (!room) return;
    // Resim o yöne tam sığıyorsa kayacak yeri yoktur; biraz yakınlaşır.
    if (room[Math.abs(dx) > Math.abs(dy) ? 0 : 1] < 6 && near < 15) { near = 15; room = slack(box, near); }
    const go = (from, d, over) => (over < 1 ? from : Math.max(0, Math.min(100, from - (100 * d) / over)));
    change({ near, posx: go(hold.posx, dx, room[0]), posy: go(hold.posy, dy, room[1]) }, 'yer');
  }
  const grab = {
    onpointerdown: (e) => { if (e.button) return; Object.assign(hold, { x: e.clientX, y: e.clientY, posx: st.look.posx, posy: st.look.posy, on: true, moved: false }); st.last = ''; },
    onpointermove: (e) => {
      if (!hold.on) return;
      if (!(e.buttons & 1)) { hold.on = false; return; }
      const dx = e.clientX - hold.x, dy = e.clientY - hold.y;
      if (!hold.moved && Math.hypot(dx, dy) < 5) return;
      if (!hold.moved) { hold.moved = true; e.currentTarget.setPointerCapture(e.pointerId); }
      st.at = Date.now(); // sürüklerken duraklasa da tek adım sayılır
      shift(e.currentTarget, dx, dy);
    },
    onpointerup: () => { hold.on = false; setTimeout(() => { hold.moved = false; }); }, // sürüklemenin sonundaki tıklama ayar açmasın
    onkeydown: (e) => { const d = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault(); Object.assign(hold, { posx: st.look.posx, posy: st.look.posy }); shift(e.currentTarget, d[0] * 12, d[1] * 12); },
    tabIndex: 0,
  };
  /** Resim yeniden kaydedilir: küçülür ve içindeki konum gibi bilgiler gider. */
  const ownPic = () => choose(async (bmp) => {
    let blob = null;
    for (const [size, q] of [[1920, 0.84], [1600, 0.8], [1280, 0.74], [960, 0.66]]) { blob = await jpeg(draw(bmp, size), q); if (blob && blob.size <= MAX_PIC) break; }
    const key = await act('arayuzResimEkle', new Uint8Array(await blob.arrayBuffer()));
    if (typeof key !== 'string') return;
    keepPic(key, await toUrl(blob));
    change({ bg: 'resim', pic: key, tone: fromPixels(pixels(bmp)).tone, dim: Math.max(st.look.dim, 30) }, 'resim');
  }, async (file) => {
    const r = await clips.make(file);
    if (!r) return;
    const key = await act('arayuzResimEkle', new Uint8Array(await r.blob.arrayBuffer()));
    if (typeof key === 'string') { keepClip(key, r.blob); change({ bg: 'video', pic: key, tone: fromPixels(r.px).tone, dim: Math.max(st.look.dim, 30), move: 'yok' }, 'resim'); }
  });
  /** Kişinin resmi ya da videosunun ilk karesi; bulunamazsa null. */
  async function ownBitmap(look) {
    const r = await window.nearlan.yap('arayuzResim', look.pic);
    if (!r.value) return null;
    if (look.bg === 'resim') return createImageBitmap(new Blob([r.value], { type: 'image/jpeg' }));
    const { v, done } = await openVideo(new Blob([r.value], { type: 'video/webm' }));
    try { return await createImageBitmap(v); } finally { done(); }
  }
  const takeColors = (bmp) => { const r = fromPixels(pixels(bmp)); if (r) { change({ ...r.colors, ok: null, warn: null, line: null }, 'resimden'); aim(st.color); } };
  async function fromPicture() {
    const bmp = isOwn(st.look.bg) && await ownBitmap(st.look).catch(() => null);
    if (!bmp) return choose(async (b) => takeColors(b));
    takeColors(bmp);
    return bmp.close();
  }
  async function thumb(look) {
    const bmp = look.pic && await ownBitmap(look);
    if (!bmp) return null;
    for (const [size, q] of [[240, 0.6], [200, 0.5], [160, 0.4]]) { const c = draw(bmp, size), s = c.toDataURL('image/jpeg', q).split(',')[1]; if (s.length <= MAX_THUMB) return s; }
    return null;
  }

  // ---- kaydet, gönder ----
  const canSend = () => getV().session?.room?.level >= 10;
  async function send(look) {
    if (!getV().session?.room) { say(t`Göndermek için önce bir odaya gir.`); return; }
    if ((await act('arayuzGonder', { look, thumb: await thumb(look).catch(() => null) })) !== undefined) say(t`Arayüz sohbete gönderildi.`);
  }
  async function save() {
    const look = { ...st.look, name: st.look.name || t`Benim arayüzüm` };
    if (!(await act('arayuzKaydet', { id: st.id, look, use: true }))) return;
    st.first = st.look;
    openPage(null);
    say(t`Arayüzün kaydedildi.`);
  }
  function leave() {
    if (same(st.look, st.first)) { openPage('arayuzler'); return; }
    openPane(() => [h('header', {}, h('h2', { id: 'pencere-baslik' }, t`Kaydetmeden çıkılsın mı?`), h('p.soluk', {}, t`Yaptığın değişiklikler silinir.`)),
      h('div.satir.sar', {}, h('span.doldur'), btn(t`Düzenlemeye dön`, closePane, { cls: 'yazi', 'data-k': 'pencere-kapat' }), btn(t`Kaydetmeden çık`, () => { st.first = st.look; closePane(); openPage('arayuzler'); }, { cls: 'ana', 'data-k': 'yapim-cik' }))]);
  }

  // ---- küçük parçalar ----
  const group = (key, title, ...kids) => h('section.ybol', { 'data-grup': key, 'data-k': 'ybol-' + key }, title && h('h3', {}, title), ...kids);
  const pickOne = (k, list, cls = 'uc') => h('div', { class: cls, role: 'group' }, list.map(([v, text, pic]) => h('button.ysec', { type: 'button', class: st.look[k] === v ? 'secili' : '', 'aria-pressed': st.look[k] === v, onclick: () => change({ [k]: v }, k), 'data-k': `y-${k}-${v}` }, pic && h('span.yresim', {}, pic), h('span', {}, text))));
  const slide = (k, title, lo, hi, unit = pct) => h('label.ysurgu', {}, h('span', {}, title), h('input', { type: 'range', min: lo, max: hi, step: 1, value: st.look[k], style: { backgroundSize: `${(100 * (st.look[k] - lo)) / (hi - lo)}% 5px, 100% 5px` }, 'data-k': 'y-' + k, oninput: (e) => change({ [k]: Number(e.target.value) }, k) }), h('b', {}, unit(st.look[k])));
  const flip = (k, title) => h('label.yanahtar', {}, h('span', {}, title), h('input', { type: 'checkbox', role: 'switch', checked: st.look[k], 'data-k': 'y-' + k, onchange: (e) => change({ [k]: e.target.checked }, k) }));
  const NS = 'http://www.w3.org/2000/svg';
  function shape(s) {
    const e = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 62 44', width: 62, height: 44, 'aria-hidden': 'true' })) e.setAttribute(k, v);
    for (const [name, props, cls] of s) { const x = document.createElementNS(NS, name); for (const [k, v] of Object.entries(props)) x.setAttribute(k, v); x.setAttribute('class', cls); e.append(x); }
    return e;
  }
  const dot = (cx, cy, r, cls = 'o') => ['circle', { cx, cy, r }, cls], line = (d) => ['path', { d }, 'c'];

  // ---- renk ----
  function square() {
    const [hue, s, v] = st.hsv, hold = (f) => (e) => { if (e.type === 'pointerdown') { st.last = ''; e.currentTarget.setPointerCapture(e.pointerId); } else if (!(e.buttons & 1)) return; const q = e.currentTarget.getBoundingClientRect(), lim = (n) => Math.max(0, Math.min(1, n)); f(lim((e.clientX - q.left) / q.width), lim((e.clientY - q.top) / q.height)); paintColor(); };
    const arrows = (f) => (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); f(...d); paintColor(); };
    const lim = (n, m = 1) => Math.max(0, Math.min(m, n)), area = hold((x, y) => { st.hsv = [st.hsv[0], x, 1 - y]; }), bar = hold((_, y) => { st.hsv = [Math.min(359.9, y * 360), st.hsv[1], st.hsv[2]]; });
    return h('div.yrenk', {},
      h('div.ykare', { tabIndex: 0, role: 'slider', 'aria-label': t`Rengin tonu`, 'aria-valuetext': colorOf(st.color), 'aria-valuenow': Math.round(s * 100), style: { backgroundColor: fromHsv(hue, 1, 1) }, onpointerdown: area, onpointermove: area, onkeydown: arrows((x, y) => { st.hsv = [st.hsv[0], lim(st.hsv[1] + x * 0.03), lim(st.hsv[2] - y * 0.03)]; }), 'data-k': 'y-kare' }, h('i', { style: { left: `${s * 100}%`, top: `${(1 - v) * 100}%`, backgroundColor: colorOf(st.color) } })),
      h('div.yton', { tabIndex: 0, role: 'slider', 'aria-label': t`Renk`, 'aria-valuenow': Math.round(hue), 'aria-valuemin': 0, 'aria-valuemax': 360, onpointerdown: bar, onpointermove: bar, onkeydown: arrows((x, y) => { st.hsv = [(st.hsv[0] + (x + y) * 4 + 360) % 360, st.hsv[1], st.hsv[2]]; }), 'data-k': 'y-ton' }, h('i', { style: { top: `${hue / 3.6}%` } })));
  }
  function swatch(k, text) { return h('button.ykutu', { type: 'button', class: st.color === k ? 'secili' : '', 'aria-pressed': st.color === k, onclick: () => { aim(k); st.last = ''; render(); }, 'data-k': 'y-renk-' + k }, h('i', { style: { backgroundColor: colorOf(k) } }), h('span', {}, text)); }
  const typeHex = (e) => { st.hexText = e.target.value.slice(0, 9); const x = `#${st.hexText.replace(/[^0-9a-f]/gi, '')}`.toLowerCase(); if (x.length === 7) { st.hsv = toHsv(x); change({ [st.color]: x }, 'renk-' + st.color); } };
  const tabs = {
    renk: () => [
      group('hazir', t`Hazır renkler`, h('div.ypalet', {}, PALETTES.map((p, i) => { const now = ['z', 'y', 'v', 't'].every((k, n) => st.look[k] === p[n]); return h('button', { type: 'button', class: now ? 'secili' : '', 'aria-pressed': now, 'aria-label': t`Hazır renk ${i + 1}`, onclick: () => { change({ z: p[0], y: p[1], v: p[2], t: p[3], ok: null, warn: null, line: null }, 'palet' + i); aim(st.color); render(); }, 'data-k': 'y-palet-' + i }, p.map((c) => h('i', { style: { backgroundColor: c } }))); }))),
      group('renk', t`Renklerin`, h('div.ykutular', {}, swatch('z', t`Zemin`), swatch('y', t`Kutular`), swatch('v', t`Vurgu`), swatch('t', t`Yazı`)), square(),
        h('div.satir', {}, btn([icon('resim', 17), t`Resimden renk al`], fromPicture, { cls: 'ygri doldur', 'data-k': 'y-resimden' }), h('input.yhex', { type: 'text', maxLength: 9, spellcheck: false, autocomplete: 'off', value: st.hexText ?? colorOf(st.color).toUpperCase(), 'aria-label': t`Renk kodu`, 'data-k': 'y-hex', oninput: typeHex, onblur: () => { st.hexText = null; render(); } }))),
      h('details.ydiger', { open: st.more, ontoggle: (e) => { st.more = e.target.open; } }, h('summary', { 'data-k': 'y-diger' }, h('span', {}, t`Diğer renkler`, ' ', h('span.soluk', {}, t`sunucu açık, uyarı, çizgi`)), icon('asagi', 18)),
        h('div.ykutular.uclu', {}, swatch('ok', t`Sunucu açık`), swatch('warn', t`Uyarı`), swatch('line', t`Çizgi`)), ['ok', 'warn', 'line'].some((k) => st.look[k]) && btn(t`Kendiliğinden seçilsin`, () => { change({ ok: null, warn: null, line: null }, 'digerleri'); aim('v'); render(); }, { cls: 'yazi kucuk', 'data-k': 'y-digersil' }))],
    arka: () => { const picked = (k) => (k === 'resim' ? isOwn(st.look.bg) : st.look.bg === k), back = (k, kid, more = {}) => h('button.yarka', { type: 'button', class: `${picked(k) ? 'secili' : ''} ${k}`, 'aria-pressed': picked(k), 'data-k': 'y-arka-' + k, onclick: () => (k === 'resim' ? ownPic() : change({ bg: k }, 'bg')), ...more }, kid); const labels = names();
      return [group('zemin', t`Resim`, h('div.yarkalar', {}, BACKS.filter((k) => k !== 'video').map((k) => (k === 'duz' ? back(k, h('span', {}, t`Düz renk`), { style: { backgroundColor: st.look.z, color: contrast('#ffffff', st.look.z) > 4 ? '#ffffff' : '#101415' } }) : k === 'resim' ? back(k, [st.look.bg === 'video' && clipUrl(st.look.pic, render) ? h('video', { src: clipUrl(st.look.pic, render), muted: true, preload: 'auto' }) : st.look.bg === 'resim' && picUrl(st.look.pic, render) ? h('img', { src: picUrl(st.look.pic, render), alt: '' }) : icon('arti', 18), h('span', {}, t`Resim, video`)]) : back(k, h('img', { src: backUrl(k), alt: '' }), { 'aria-label': labels[k], title: labels[k] }))))),
        st.look.bg !== 'duz' && group('gorunus', t`Resmin görünüşü`, slide('dim', dark() ? t`Karartma` : t`Soldurma`, 0, 90), slide('blur', t`Bulanıklık`, 0, 20, (n) => pct(n * 5)), slide('near', t`Yakınlık`, 0, 100),
          h('div.satir.yer', {}, h('p.kucuk.soluk.doldur', {}, t`Resmi önizlemede tutup kaydırabilirsin.`), (st.look.posx !== 50 || st.look.posy !== 50) && btn(t`Ortala`, () => change({ posx: 50, posy: 50 }, 'ortala'), { cls: 'yazi kucuk', 'data-k': 'y-ortala' }))),
        group('hareket', t`Hareket`, pickOne('move', MOVES.map((k) => [k, { yok: t`Yok`, yildiz: t`Yıldız`, kar: t`Kar`, yagmur: t`Yağmur`, yaprak: t`Yaprak` }[k]]), 'bes'), h('p.kucuk.soluk', {}, t`Oyuna geçince kendiliğinden durur.`)),
        st.look.bg !== 'duz' && group('ayni', null, flip('same', t`Her sayfada aynı resim`))]; },
    sekil: () => [
      group('kose', t`Köşeler`, pickOne('corner', [['kare', t`Kare`, h('i.kose')], ['kesik', t`Kesik`, h('i.kose.kesik')], ['yuvarlak', t`Yuvarlak`, h('i.kose.yuv')], ['hap', t`Hap`, h('i.kose.hap')]], 'dort')),
      group('dugme', t`Düğmeler`, pickOne('button', [['duz', t`Düz`, h('i.dgm', {}, t`Başlat`)], ['kabarik', t`Kabarık`, h('i.dgm.kab', {}, t`Başlat`)], ['cerceve', t`Kenarlık`, h('i.dgm.cer', {}, t`Başlat`)], ['piksel', t`Piksel`, h('i.dgm.pik', {}, t`Başlat`)]], 'dort')),
      group('kutu', t`Kutular`, h('div.uc', { role: 'group' }, [['dolu', t`Dolu`], ['cam', t`Cam`], ['cerceveli', t`Çerçeveli`]].map(([v, text]) => h('button.ysec', { type: 'button', class: st.look.box === v ? 'secili' : '', 'aria-pressed': st.look.box === v, onclick: () => change({ box: v, clear: v === 'dolu' ? 0 : st.look.clear || (v === 'cam' ? 45 : 0) }, 'box'), 'data-k': 'y-box-' + v }, h('span', {}, text)))), st.look.box !== 'dolu' && slide('clear', t`Saydamlık`, 0, 80)),
      group('yuz', t`Profil resimleri`, pickOne('face', [['kisi', t`Kişinin seçtiği`], ['daire', t`Daire`], ['kare', t`Kare`]]))],
    yazi: () => [
      group('baslik', t`Yazı tipi`, pickOne('font', [['duz', t`Düz`], ['piksel', t`Piksel`], ['tabela', t`Tabela`], ['yumusak', t`Yumuşak`]].map(([k, text]) => [k, text, h('i.yornek', { class: k }, 'Aa')]), 'dort')),
      group('boy', t`Boyut`, slide('size', t`Yazılar`, 90, 115), slide('title', t`Başlık`, 30, 64, (n) => String(n)))],
    duzen: () => [
      group('kisiler', t`Arkadaşların görünümü`, pickOne('people', [['liste', t`Liste`, shape([dot(12, 10, 4.5, 'n'), dot(12, 22, 4.5), dot(12, 34, 4.5), line('M22 10h30M22 22h30M22 34h30')])],
        ['yildiz', t`Yıldızlar`, shape([line('M12 30L30 12M12 30L36 34M12 30L54 14'), dot(12, 30, 5, 'n'), dot(30, 12, 4), dot(36, 34, 4), dot(54, 14, 4)])],
        ['masa', t`Masa`, shape([['circle', { cx: 31, cy: 22, r: 10 }, 'c'], dot(12, 22, 4.5, 'n'), dot(50, 22, 4.5), dot(31, 5, 4.5), dot(31, 39, 4.5)])], ['metro', t`Metro`, shape([line('M10 32h14L38 12h14M10 32h42'), dot(10, 32, 5, 'n'), dot(52, 12, 4.5), dot(52, 32, 4.5)])]], 'dort')),
      group('menu', t`Menünün yeri`, pickOne('menu', [['sol', t`Solda`], ['ust', t`Üstte`], ['alt', t`Altta`]]), slide('nav', t`Saydamlık`, 0, 100)),
      group('menuyazi', t`Menüde ne yazsın`, pickOne('label', [['simge', t`Simge`], ['ikisi', t`Simge ve yazı`], ['yazi', t`Yazı`]])),
      group('bosluk', t`Boşluk`, pickOne('gap', [['ferah', t`Ferah`], ['normal', t`Normal`], ['siki', t`Sıkı`]])),
      group('goster', null, st.look.people !== 'liste' && flip('speed', t`Bağlantı hızını göster`), flip('hide', t`Oda kodunu gizle`))],
  };
  /** Önizlemede tıklanan yerin ayarı hangi sekmede? */
  const PLACE = { zemin: ['arka', 'zemin'], menu: ['duzen', 'menu'], baslik: ['yazi', 'baslik'], dugme: ['sekil', 'dugme'], kutu: ['sekil', 'kutu'], yuz: ['sekil', 'yuz'], kisiler: ['duzen', 'kisiler'], vurgu: ['renk', 'renk'] };
  function pick(is) { if (hold.moved) return; st.tab = PLACE[is][0]; st.focus = is; st.scroll = true; if (is === 'vurgu') aim('v'); render(); }

  function screen() {
    const bad = problems(st.look), l = st.before ? st.first : st.look;
    const tab = (k, ic, text) => h('button', { type: 'button', class: st.tab === k ? 'secili' : '', 'aria-pressed': st.tab === k, onclick: () => { Object.assign(st, { tab: k, focus: null }); render(); }, 'data-k': 'ysekme-' + k }, icon(ic, 18), h('span', {}, text));
    const page = (k, text) => h('button.ysec', { type: 'button', class: st.page === k ? 'secili' : '', 'aria-pressed': st.page === k, onclick: () => { st.page = k; render(); }, 'data-k': 'ysayfa-' + k }, text);
    return h('div.yapim', { 'data-k': 'yapim' },
      h('aside.ysol', {}, h('header', {}, h('div.satir', {}, btn(icon('sola', 20), leave, { cls: 'yazi tek', title: t`Geri`, 'aria-label': t`Geri`, 'data-k': 'geri' }), h('h1', {}, t`Kendi arayüzünü yap`)),
        h('div.satir', {}, h('input.doldur', { type: 'text', maxLength: 24, value: st.look.name, placeholder: t`Arayüzünün adı`, 'aria-label': t`Arayüzünün adı`, 'data-k': 'y-ad', oninput: (e) => change({ name: e.target.value }, 'ad') }), btn(t`Şaşırt beni`, () => { change(randomLook(st.look), 'sans' + Date.now()); aim(st.color); render(); }, { cls: 'ygri', 'data-k': 'y-sans' })),
        h('nav.ysekmeler', { 'aria-label': t`Ayarlar` }, tab('renk', 'palet', t`Renk`), tab('arka', 'resim', t`Arka plan`), tab('sekil', 'sekil', t`Şekil`), tab('yazi', 'harf', t`Yazı`), tab('duzen', 'duzen', t`Düzen`))),
      h('div.yayar', { 'data-k': 'yayar-' + st.tab }, tabs[st.tab]()),
      h('footer.satir', {}, btn(t`Kaydet ve kullan`, save, { cls: 'ana doldur', busy: 'arayuzKaydet', 'data-k': 'y-kaydet' }), btn([icon('ok', 17), t`Gönder`], () => send({ ...st.look, name: st.look.name || t`Benim arayüzüm` }), { cls: 'ygri', busy: 'arayuzGonder', title: canSend() ? t`Odadaki sohbete gönder` : t`Göndermek için önce bir odaya gir.`, 'data-k': 'y-gonder' }))),
      h('div.ysag', {}, h('header.satir', {}, h('div.ysayfalar', { role: 'group', 'aria-label': t`Önizleme` }, page('oda', t`Oda`), page('modlar', t`Modlar`), page('sohbet', t`Sohbet`), page('ayarlar', t`Ayarlar`)), h('span.doldur'),
        btn(icon('geri', 19), () => step('undo', 'redo'), { cls: 'ygri tek', disabled: !st.undo.length, title: t`Geri al`, 'aria-label': t`Geri al`, 'data-k': 'y-gerial' }), btn(icon('ileri', 19), () => step('redo', 'undo'), { cls: 'ygri tek', disabled: !st.redo.length, title: t`Yinele`, 'aria-label': t`Yinele`, 'data-k': 'y-yinele' }),
        btn(st.before ? t`Yenisine dön` : t`Öncesine bak`, () => { st.before = !st.before; render(); }, { cls: 'ygri', 'aria-pressed': st.before, disabled: !st.before && same(st.look, st.first), 'data-k': 'y-once' })),
      design.preview('canli', l, { page: st.page, pick, focus: st.focus, on: movable() ? { ...grab, 'aria-label': t`Resmi kaydırmak için sürükle ya da ok tuşlarını kullan` } : null }),
      h('div.ydurum', { role: 'status', class: bad.length ? 'kotu' : '' }, bad.length ? [h('span.doldur', {}, bad.includes('yazi') ? t`Yazılar zor okunuyor.` : bad.includes('resim') ? t`Resmin üstündeki yazılar zor okunuyor.` : !bad.includes('kutu') ? t`Menüdeki yazılar zor okunuyor.` : t`Saydam kutulardaki yazılar zor okunuyor.`), btn(t`Düzelt`, () => { change(fix(st.look), 'duzelt'); aim(st.color); render(); }, { cls: 'ana', 'data-k': 'y-duzelt' })]
        : [icon('onay', 18), h('span.doldur', {}, t`Yazılar rahat okunuyor.`), h('span.soluk', {}, t`Önizlemede bir yere tıkla, ayarı açılsın.`)])));
  }
  document.addEventListener('keydown', (e) => {
    if (!document.querySelector('.yapim') || document.querySelector('dialog[open]') || !(e.ctrlKey || e.metaKey) || e.target.matches?.('input[type=text]')) return;
    const k = e.key.toLowerCase();
    if (k === 'z' || k === 'y') { e.preventDefault(); if (k === 'y' || e.shiftKey) step('redo', 'undo'); else step('undo', 'redo'); }
  });

  // ---- arayüzler ----
  function gallery() {
    const { list, now, trial } = getV().designs, used = getV().settings.skin === 'ozel' && !trial ? now : null;
    const use = async (id) => { if (await act('arayuzKullan', id, 'kullan-' + id)) say(t`${nameOf(id)} kullanılıyor.`); };
    const card = (id, look, by) => h('li', { 'data-k': 'ara-' + id }, h('div.gkutu', {}, design.preview('g-' + id, look, {})),
      h('div.satir', {}, h('div.doldur', {}, h('b', {}, nameOf(id)), h('span.kucuk.soluk', {}, by ? t`${by} yaptı` : id.startsWith('hazir:') ? t`Hazır` : t`Senin`)),
        !id.startsWith('hazir:') && btn(icon('cop', 17), () => ask('arasil-' + id), { cls: 'yazi tek', title: t`Sil`, 'aria-label': t`${nameOf(id)} silinsin`, 'data-k': 'ara-sil-' + id }),
        !id.startsWith('hazir:') && canSend() && btn(icon('ok', 17), () => send(look), { cls: 'yazi tek', busy: 'arayuzGonder', title: t`Odadaki sohbete gönder`, 'aria-label': t`Odadaki sohbete gönder`, 'data-k': 'ara-gonder-' + id }),
        btn(icon('kalem', 17), () => edit(id), { cls: 'yazi tek', title: t`Değiştir`, 'aria-label': t`${nameOf(id)} üzerinde değişiklik yap`, 'data-k': 'ara-duzenle-' + id }),
        used === id ? h('span.gkullan', {}, t`Kullanılıyor`) : btn(t`Kullan`, () => use(id), { cls: 'ygri', busy: 'kullan-' + id, 'data-k': 'ara-kullan-' + id })),
      confirmed('arasil-' + id) && confirmRow(t`${nameOf(id)} silinsin mi?`, () => act('arayuzSil', id)));
    return h('div.arayuzler', { 'data-k': 'arayuzler' }, h('header.gust', {}, btn(icon('sola', 20), goBack, { cls: 'yazi tek', title: t`Geri`, 'aria-label': t`Geri`, 'data-k': 'geri' }), h('h1', {}, t`Arayüzler`)),
      h('div.gic', {}, h('div.gsol', {}, list.length > 0 && [h('h2', {}, t`Senin arayüzlerin`), h('ul.gliste', {}, list.map((x) => card(x.id, x.look, x.by))), h('h2', {}, t`Hazır arayüzler`)], h('ul.gliste', {}, Object.entries(PRESETS).map(([k, l]) => card('hazir:' + k, l, null)))),
        h('aside.gsag', {}, h('section', {}, h('h2', {}, t`Yeni arayüz`), h('p.soluk', {}, t`Boştan başla ya da hazır birini kalemle değiştir.`), btn([icon('arti', 17), t`Yeni yap`], () => open(null, { ...START, bg: 'duz', name: '' }), { cls: 'ana', 'data-k': 'ara-yeni' })),
          h('section', {}, h('h2', {}, t`Arkadaşlarınla paylaş`), h('p.soluk', {}, t`Yaptığın arayüzü odadaki sohbete gönder. Beğenen tek tuşla dener.`)))));
  }
  /** Sohbette gelen arayüz: önce denenir, beğenilirse saklanır. */
  function chatCard(S, c) {
    const { look, thumb: small } = c.look, mine = c.by === S.self, key = 'm' + c.no, saved = getV().designs.list.some((x) => same(x.look, look)), trying = same(getV().designs.trial?.look, look), take = async (keep) => { if ((await act('arayuzAl', { no: c.no, keep }, 'al-' + key)) !== undefined && keep) say(t`Arayüz saklandı. Arayüzler sayfasında bulabilirsin.`); };
    return h('div.arakart', { 'data-k': 'arakart-' + c.no }, design.preview('c-' + c.no, look, { thumb: small }), h('b', {}, look.name || t`Yeni arayüz`),
      !mine && h('div.satir.sar', {}, trying ? h('span.kucuk.soluk', {}, t`Deneniyor`) : btn(t`Dene`, () => take(false), { cls: 'ana kucuk', busy: 'al-' + key, 'data-k': 'ara-dene-' + c.no }), saved ? h('span.kucuk.soluk', {}, t`Saklandı`) : btn(t`Sakla`, () => take(true), { cls: 'kucuk', busy: 'al-' + key, 'data-k': 'ara-sakla-' + c.no })));
  }
  /** Tıklanan ayar görünür yere gelir. */
  function after() {
    if (!st.scroll) return;
    st.scroll = false;
    const e = st.focus && document.querySelector(`[data-grup="${PLACE[st.focus][1]}"]`);
    if (!e) return;
    e.scrollIntoView({ block: 'nearest' });
    e.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 260 });
  }
  return { on, screen, gallery, after, editNow, chatCard };
}
