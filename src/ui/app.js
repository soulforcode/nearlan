import { createMods } from './mods.js';
import { createModGuard } from './mod-guard.js';
import { createModTools } from './mod-tools.js';
import { createTogether } from './together.js';
import { createSettings } from './settings.js';
import { createFirstRun } from './first-run.js';
import { createCrash } from './crash.js';
import { createMcServer } from './mc-server.js';
import { createPlay } from './play.js';
import { createMap } from './map.js';
import { createRecap } from './recap.js';
import { createServerPanel } from './server-panel.js';
import { createFaces } from './faces.js';
import { createPictures } from './pictures.js';
import { createStorage } from './storage.js';
import { createSkins } from './skins.js';
import { createSounds } from './sounds.js';
import { createMinecraft } from './minecraft.js';
import { paintGround } from './ground.js';
import { createDesign, wear } from './design.js';
import { createMaker } from './maker.js';
import { icon } from './icons.js';
import { celebrate } from './party.js';
import { FACES } from '../core/face.js';
import { ICONS } from './themes.js';
import { LANGS, lang, locale, setLang, t, tr, trNumbers, trReason } from './i18n.js';

/** İlk çizimden önce de doğru renkler gelsin diye temanın adı adresin sonunda verilir. */
function dress(name, plain) {
  const d = document.documentElement.dataset, mc = name.startsWith('mc-');
  if (name !== 'ozel') wear(null);
  d.tema = name;
  d.gorunum = mc ? 'minecraft' : name === 'ozel' ? 'ozel' : 'nearlan';
  d.yazi = plain ? 'duz' : 'piksel';
  if (mc) paintGround();
}
dress(location.hash.slice(1));
/** Oyuna ya da başka pencereye geçilince ekrandaki hareketler durur. */
const doze = () => document.documentElement.toggleAttribute('data-uyku', document.hidden || !document.hasFocus());
for (const e of ['focus', 'blur']) addEventListener(e, doze);
document.addEventListener('visibilitychange', doze);
doze();
const root = document.getElementById('kok');
const toast = document.getElementById('bildirim');
const pane = document.getElementById('pencere');
let V = null;            // ana süreçten gelen son durum
const form = { name: null, mode: null, code: '' };
const ui = { game: null, version: null, options: {}, backups: null, backupsFor: null, logOpen: false, consent: false, port: '', proto: 'tcp', confirm: null, page: null, busy: new Set() };

// ---- küçük yardımcılar ----
function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'boolean' && k.startsWith('aria-')) { el.setAttribute(k, String(v)); continue; } // boş değer "seçili" sayılmaz
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) { (el._on ??= {})[k.slice(2)] = v; el.addEventListener(k.slice(2), dispatch); }
    else if (k === 'style') Object.assign(el.style, v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
/** Olay işleyicileri düğmenin üstünde durur; ekran yenilenince düğme aynı kalır, işleyici güncellenir. */
function dispatch(e) { return e.currentTarget.isConnected && e.currentTarget._on?.[e.type]?.(e); }

/** Eski ekranı yenisine dönüştürür: odak, kaydırma ve geçişler bozulmaz. */
function morph(old, now) {
  if (old.nodeType !== now.nodeType || old.nodeName !== now.nodeName || old.dataset?.k !== now.dataset?.k) { old.replaceWith(now); return; }
  if (now.dataset?.sabit !== undefined) return; // içini kendi yöneten parça (harita tuvali)
  if (old.nodeType === Node.TEXT_NODE) { if (old.data !== now.data) old.data = now.data; return; }
  for (const { name } of [...old.attributes]) if (name !== 'style' && !now.hasAttribute(name)) old.removeAttribute(name);
  for (const { name, value } of now.attributes) if (name !== 'style' && old.getAttribute(name) !== value) old.setAttribute(name, value);
  if (old.style.cssText !== now.style.cssText) old.style.cssText = now.style.cssText;
  for (const t of Object.keys(now._on ?? {})) if (!old._on?.[t]) old.addEventListener(t, dispatch);
  old._on = now._on;
  const a = [...old.childNodes], b = [...now.childNodes];
  b.forEach((n, i) => (a[i] ? morph(a[i], n) : old.append(n)));
  a.slice(b.length).forEach((n) => n.remove());
  if (old.matches('input,select')) {
    if (old.checked !== now.checked) old.checked = now.checked;
    if (old !== document.activeElement && old.value !== now.value) old.value = now.value;
  }
}
let toastTimer;
function say(text) {
  if (!text) return;
  toast.textContent = text;
  if (toast.matches(':popover-open')) toast.hidePopover();
  toast.showPopover(); // açık pencerenin de üstünde kalsın
  toast.classList.add('acik');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('acik'), 6000);
}
let told = 0;
/** Ekrandaki beklenmeyen hata günlüğe yazılır; "Sorun bildir" ile görülebilsin. */
function report(text) { if (told++ < 5) window.nearlan.yap('ekranHatasi', String(text).slice(0, 900)).catch(() => {}); }
addEventListener('error', (e) => report(`${e.message} ${e.error?.stack ?? ''}`));
addEventListener('unhandledrejection', (e) => report(e.reason?.stack ?? e.reason));
/** Aynı düğmeye art arda basılsa da işi bir kez yapar. */
async function act(name, arg, key = name) {
  if (ui.busy.has(key)) return undefined;
  ui.busy.add(key);
  render();
  let r;
  try { r = await window.nearlan.yap(name, arg); } catch (e) { r = { error: t`Bir şeyler ters gitti. Yeniden dene.` }; report(`${name}: ${e?.message}`); } // düğme "meşgul" kalmasın
  ui.busy.delete(key);
  if ('error' in r) { say(tr(r.error)); render(); return undefined; }
  render();
  return r.value ?? true;
}
const mcLook = () => document.documentElement.dataset.gorunum === 'minecraft';
/** Kişinin kendi yaptığı arayüz; menüsü ve odanın üstü kendinindir, sayfaların içi Nearlan'ınkidir. */
const ownLook = () => document.documentElement.dataset.gorunum === 'ozel';
const railLook = () => mcLook() || ownLook();
/** Minecraft temasında düğme yazısı iki tonludur; bunun için kendi kutusunda durur. */
const twoTone = (x) => (Array.isArray(x) ? x.map(twoTone) : typeof x === 'string' && x ? h('span.t', {}, x) : x);
const btn = (text, onclick, { cls = '', busy, disabled, ...p } = {}) =>
  h('button', { type: 'button', class: cls, onclick, disabled: disabled || (busy && ui.busy.has(busy)), ...p }, mcLook() ? twoTone(text) : text);
const writers = new Map(); // dil ve basamak -> yazıcı
const nf = (n, d = 0) => { const k = `${locale()} ${d}`; if (!writers.has(k)) writers.set(k, new Intl.NumberFormat(locale(), { maximumFractionDigits: d })); return writers.get(k).format(n); };
const initial = (s) => [...s][0]?.toLocaleUpperCase(locale()) ?? '';
/** "**…**" arasını kalın yapar; çeviride kalın kısım cümlenin başka yerine geçebilir. */
const bold = (text) => text.split('**').map((x, i) => (i % 2 ? h('b', {}, x) : x));
/** Uygulamayla gelen tariflerin yazıları çevrilir, sonradan eklenenlerinki olduğu gibi kalır. */
const own = (r, text) => (r?.builtin ? tr(text) : text);

const brand = () => h('span.marka', {}, h('img', { src: 'icon.ico', alt: '' }), 'Nearlan');
const langPicker = () => h('label.dil', { title: t`Dil` }, h('span', { 'aria-hidden': 'true' }, icon('dunya', 19)), select(LANGS, lang(), (v) => act('dil', v), false, 'dil'));

/** Yakınlık haritası: ölçümden sonra, diğerlerine gecikmesi düşük olan merkeze yaklaşır. */
const radius = (ms) => 7 + 33 * Math.sqrt(Math.min(ms, 150) / 150);
const ownLine = (R) => R.ranking && R.ranking.length === 2 ? R.ranking.map((r) => ({ id: r.id, ms: r.internet?.ms ?? null })) : R.ranking;
function map(members, { ranking = null, hostId = null, icon = null } = {}) {
  const rings = [10, 50, 150].map((ms) => h('div.halka', { style: { width: `${2 * radius(ms)}%`, height: `${2 * radius(ms)}%` } }, ranking && h('span', {}, ms === 150 ? '150+ ms' : `${ms} ms`)));
  const people = members.map((m, i) => {
    const r = ranking?.find((q) => q.id === m.id);
    const known = r && r.ms !== null;
    // Çok yakın olanlar üst üste binmesin diye en az bir aralık bırakılır; gerçek değer etikette yazar.
    const d = known ? Math.max(radius(r.ms), members.length > 1 ? 15 : 0) : 31;
    const angle = (2 * Math.PI * i) / members.length - Math.PI / 2 + (members.length === 2 ? Math.PI / 2 : 0);
    const cls = [m.ready ? 'hazir' : '', m.online ? '' : 'kopuk', m.id === hostId ? 'sunucu' : ''].join(' ');
    return h('div.kisi', { class: cls, style: { left: `${50 + d * Math.cos(angle)}%`, top: `${50 + d * Math.sin(angle)}%` } },
      h('div.daire', { class: [(m.face || m.photo || m.frame) && 'yuzlu', m.round && 'yuvarlak'].filter(Boolean).join(' ') }, m.face || m.photo || m.frame ? faces.head(m) : initial(m.name)), h('div.etiket', {}, m.name, known && h('br'), known && h('span.soluk', {}, `${nf(r.ms)} ms`)));
  });
  return h('div.harita', { 'aria-hidden': 'true' }, rings, !ranking && h('div.orta', { class: icon ? 'simgeli' : '' }, icon), people); // ölçümden sonra yakındakinin etiketi oraya gelir
}
const DEMO = [['Ada', 1], ['Kaan', 1], ['Ece', 0], ['Mert', 1], ['Lara', 0]].map(([name, ready], i) => ({ id: String(i), name, ready: Boolean(ready), online: true, face: FACES[i] }));
const DEMO_MS = [8, 60, 130, 45, 110].map((ms, i) => ({ id: String(i), ms }));

// ---- açılır pencere ----
let paneDraw = null;
const openPane = (draw) => { paneDraw = draw; render(); };
const closePane = () => { paneDraw = null; render(); };
pane.addEventListener('cancel', (e) => { if (V?.power || V?.mods.doubt) e.preventDefault(); else paneDraw = null; }); // Esc
pane.addEventListener('click', (e) => { if (e.target === pane && !V.mods.doubt) closePane(); });
function drawPane() {
  const saving = (V.power && mcServer.shuttingDown()) || guard.pane(); // dünya kaydediliyorsa her şeyin önünde o durur
  if (!paneDraw && !saving) { if (pane.open) pane.close(); return; } // içeriği durur, solarken boş görünmez
  const next = pane.cloneNode(false);
  next.append(h('div.ic', {}, saving || paneDraw()));
  morph(pane, next);
  if (!pane.open) pane.showModal();
}

// ---- Minecraft modları ----
const goBack = () => { ui.page = ['istatistik', 'rapor', 'depolama', 'arayuzler'].includes(ui.page) && ui.pageFrom === 'ayarlar' ? 'ayarlar' : ['ayarlar', 'modlar'].includes(ui.page) && ['harita', 'panel'].includes(ui.pageFrom) ? ui.pageFrom : null; ui.pageFrom = null; ui.confirm = null; render(); };
const openPage = (p) => { ui.pageFrom = ui.page; ui.page = p; render(); scrollTo(0, 0); };
/** Minecraft temasında sayfaların başlığı: solda büyük ad, sağda o sayfanın düğmeleri. */
const pageTitle = (text, ...actions) => h('header.ust', {}, h('b', {}, text), h('div.itici'), ...actions);
const shared = { pageTitle, ownLook, h, btn, act, say, nf, initial, select, brand, bold, langPicker, getV: () => V, render: () => render(), mcLook, goBack, openPage, openPane, closePane, confirmRow, ask, confirmed: (k) => ui.confirm === k };
const faces = shared.faces = createFaces(shared);
const design = shared.design = createDesign(shared);
shared.skins = createSkins(shared);
const maker = createMaker(shared);
const sounds = createSounds(shared);
const sizeOf = (b) => (b >= 1e9 ? `${nf(b / 1e9, 1)} GB` : b >= 1e6 ? `${nf(b / 1e6)} MB` : `${nf(Math.max(1, b / 1e3))} KB`);
const modTools = createModTools({ ...shared, openSlow: () => crash.openSlow() }), guard = shared.guard = createModGuard(shared);
const recap = createRecap(shared);
const worldMap = createMap({ ...shared, morph }), panel = createServerPanel({ ...shared, recapCard: recap.card, pickItem: modTools.openRecipes, map: worldMap, openMap: () => openMap(), sizeOf, twoSizes: (a, b) => twoSizes(a, b), openPanel });
const pictures = createPictures({ ...shared, dialog: document.getElementById('buyuk'), size: sizeOf }), storage = createStorage(shared);
const crash = createCrash({ ...shared, addMod: (m) => mods.addMod(m), searchMod: (q) => { openPage('modlar'); mods.search(q); }, byHand: (q) => { if (ui.page !== 'modlar') openPage('modlar'); act('elleBekle', q); } });
const mcServer = createMcServer({ ...shared, crash, bold, findMaps: () => { openPage('modlar'); mods.open('harita'); } });
const play = createPlay(shared);
const mods = createMods({ ...shared, offList: crash.offList, missing: crash.missing, tools: modTools, playButton: play.button, openOnServer: (folder) => { mcServer.pickMap(folder); ui.page = null; ui.pageFrom = null; render(); scrollTo(0, 0); } });
const joinLink = () => {
  if (!(form.name ?? V.settings.name).trim()) { say(t`Önce adını yaz.`); ui.page = null; render(); document.querySelector('[data-k=ad]')?.focus(); return; }
  act('linkKatil', { name: form.name ?? V.settings.name, mode: form.mode ?? V.settings.mode }, 'giris');
};
const together = createTogether({ ...shared, joinLink, openTime: () => openMods('dunya'), findMod: (q) => { openPage('modlar'); mods.search(q); }, isBusy: (k) => ui.busy.has(k), pictures: () => pictures, lookCard: maker.chatCard });
const settings = createSettings({ ...shared, editNow: maker.editNow, leave: () => { ui.page = null; ui.pageFrom = null; ask('ayril'); }, closes: () => closes(V.session), modViews: mods.viewCards, openStorage: storage.open, openGuide: () => { ui.page = null; ui.pageFrom = null; firstRun.start(); render(); } });
const mcUi = createMinecraft({ ...shared, together, isMc: () => isMc(), page: () => ui.page, openMods: () => openMods(), openMap: () => openMap(), openPanel: () => openPanel(),
  go: (p) => { ui.page = p; ui.pageFrom = null; ui.confirm = null; render(); },
  chat: () => { const here = [null, 'harita', 'panel'].includes(ui.page); if (!here) ui.page = null; together.openChat(!here || !together.chatOpen()); } });
const settingsButton = () => btn(icon('ayar', 20), () => openPage('ayarlar'), { cls: 'yazi tek', title: t`Ayarlar`, 'aria-label': t`Ayarlar`, 'data-k': 'ayarlar' });
/** Dar pencerede kısa yazı gösterilir. */
const twoSizes = (long, short) => [h('span.genis', {}, long), h('span.dar', {}, short)];
const guideButton = () => btn(icon('soru', 20), () => act('kilavuz'), { cls: 'yazi tek', title: t`Kullanım kılavuzu`, 'aria-label': t`Kullanım kılavuzu`, 'data-k': 'kilavuz' });
/** Mod ve dünya bölümleri yalnızca Minecraft oynanacaksa görünür. Eski sürümlü odada tür yoktur, orada modlar görünmeye devam eder. */
const isMc = () => (V.session?.room ? V.session.room.kind !== 'diger' : V.settings.kind !== 'diger');
function kindPicker(value, disabled) {
  const one = (k, text) => btn(text, () => act('odaTuru', k), { cls: value === k ? 'secili' : '', 'aria-pressed': value === k, disabled, 'data-k': 'tur-' + k });
  return h('div.tur', { role: 'group', 'aria-label': t`Ne oynayacaksınız?` }, one('minecraft', 'Minecraft'), one('diger', t`Başka bir oyun`));
}
function updateBar() {
  const u = V.update;
  if (!u) return null;
  const busy = u.progress !== null;
  return h('div.guncelle', { 'data-k': 'guncelle', role: 'status' }, h('span.doldur', {}, busy ? (u.progress >= 100 ? t`Kuruluyor, Nearlan birazdan yeniden açılacak…` : t`Nearlan ${u.version} indiriliyor… %${u.progress}`) : t`Nearlan ${u.version} çıktı.`, busy && h('progress', { max: 100, value: u.progress })),
    !busy && (V.session ? h('span.kucuk.soluk', {}, t`Odadan çıkınca güncelleyebilirsin.`) : [btn(t`Yenilikler`, () => act('guncelleElle'), { cls: 'yazi', 'data-k': 'yenilik' }), btn(t`Güncelle`, () => act('guncelle'), { cls: 'ana', disabled: V.joining, 'data-k': 'guncelleb' })]));
}
function openMods(tab) { openPage('modlar'); mods.open(typeof tab === 'string' ? tab : undefined); }

// ---- karşılama ----
function enter(what) {
  if (!form.name.trim()) { say(t`Önce adını yaz.`); document.querySelector('[data-k=ad]')?.focus(); return; }
  act(what, { name: form.name, mode: form.mode, code: form.code }, 'giris');
}
/** Sanal ağ dosyalarının ilk indirilişi ve hatası. */
const setupInfo = () => [V.engine.progress !== null && h('div.bolum', {}, h('p.kucuk.soluk', {}, t`Sanal ağ dosyaları ilk kez indiriliyor (40 MB)… %${V.engine.progress}`), h('progress', { max: 100, value: V.engine.progress })),
  V.engine.error && h('div.uyari.hata', { role: 'alert' }, tr(V.engine.error))];
const firstRun = createFirstRun({ ...shared, form, map, isMc, setupInfo, enter, joinLink, settingsButton });
function welcome() {
  const busy = V.joining || ui.busy.has('giris');
  return [railLook() ? pageTitle('Nearlan', guideButton(), langPicker()) : h('header.ust', {}, brand(), h('div.itici'), guideButton(), settingsButton(), langPicker()), h('div.giris', {}, V.update && h('div.tamsatir', {}, updateBar()), (V.crash?.last || V.modCheck?.length > 0) && h('div.tamsatir', {}, crash.card(), crash.missing()), V.recap && h('div.tamsatir', {}, recap.card()),
    h('section.tanit', {},
      map(DEMO, { ranking: DEMO_MS, hostId: '0' }),
      h('h1', {}, t`Uzaktayken de aynı ağda`),
      h('p.soluk', {}, t`Oda aç, kodu gönder. Nearlan sunucuyu kimin açmasının iyi olacağını ölçer ve hepinizi aynı yerel ağda buluşturur.`)),
    h('section.kutucuk', {},
      V.notice && h('div.uyari', { role: 'alert' }, tr(V.notice)),
      h('div.adsatir', {}, faces.button('yuzum'), h('label.alan.doldur', {}, h('span', {}, t`Adın`),
        h('input', { type: 'text', maxLength: 20, value: form.name, 'data-k': 'ad', placeholder: t`Arkadaşların bunu görecek`, oninput: (e) => { form.name = e.target.value; } }))),
      h('div.bolum', {}, h('div.alan', {}, h('span.kucuk.soluk', {}, t`Ne oynayacaksınız?`), kindPicker(V.settings.kind, busy)), btn(busy ? t`Hazırlanıyor…` : t`Oda aç`, () => enter('odaAc'), { cls: 'ana buyuk', disabled: busy, 'data-k': 'odaac' })),
      h('div.bolum', {},
        h('label.kucuk.soluk', { htmlFor: 'kodgir' }, t`Bir odan var mı? Kodu yaz`),
        h('div.satir.sar', {},
          h('input.kodgir', { id: 'kodgir', type: 'text', maxLength: 400, value: form.code, 'data-k': 'kod', placeholder: 'XXXX-XXXX-XXXX-XXXX', spellcheck: false, autocomplete: 'off',
            oninput: (e) => { form.code = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') enter('katil'); } }),
          btn(t`Giriş izni iste`, () => enter('katil'), { disabled: busy, 'data-k': 'katil' })), settings.doctor('giris', ui.busy.has('teshis'))),
      setupInfo(),
      !V.app.store && h('details', { open: ui.modeOpen, ontoggle: (e) => { ui.modeOpen = e.target.open; } },
        h('summary', {}, form.mode === 'tam' ? t`Bağlantı: tam yerel ağ` : t`Bağlantı: basit`),
        h('div.kipler', {},
          modeOption('tam', t`Tam yerel ağ (önerilen)`, t`Hamachi gibi geçici bir ağ kartı kurar. Windows bir kez yönetici izni sorar; oda kapanınca kart silinir.`),
          modeOption('basit', t`Basit`, t`Yönetici izni istemez. Sunucuya 127.0.0.1 adresiyle bağlanırsın; oyunun yerel ağ listesinde sunucu görünmez.`)))),
    together.friendList(null, 'tamsatir panel'),
    isMc() && play.card(),
    isMc() && !railLook() && h('button.modgiris', { type: 'button', onclick: openMods, 'data-k': 'modlar' },
      h('span.doldur', {}, h('b', {}, t`Modlar ve dünyalar`), h('span.kucuk.soluk', {}, t`Mod, shader ve doku paketi kur, dünyanı yedekle.`)), h('span', { 'aria-hidden': 'true' }, '→')))];
}
function modeOption(value, title, text) {
  return h('label.kutu', {}, h('input', { type: 'radio', name: 'kip', checked: form.mode === value, 'data-k': 'kip-' + value, onchange: () => { form.mode = value; render(); } }),
    h('span', {}, h('b', {}, title), h('br'), h('span.kucuk.soluk', {}, text)));
}

// ---- oda ----
function memberStatus(m) {
  if (!m.online) return t`Bağlantısı koptu, bekleniyor`;
  if (m.net === 'hata') return m.netError ? tr(m.netError) : t`Sanal ağ kurulamadı`;
  if (m.net === 'kuruluyor' && m.netStep === 'izin') return t`Windows iznini bekliyor`;
  if (m.net === 'kuruluyor') return t`Sanal ağa bağlanıyor…`;
  const parts = [m.ready ? t`Hazır` : t`Hazır değil`];
  if (m.net === 'hazir' && m.mode === 'basit') parts.push(t`basit bağlantı`);
  if (m.path?.kind === 'aktarici') parts.push(t`aktarıcı üzerinden`);
  if (V.session.room.mods && isMc()) parts.push(m.mods === false ? t`modları farklı` : m.fit?.ver === false ? t`mod yükleyicisi eksik` : m.fit?.ram ? t`oyunun belleği az` : t`modları tamam`);
  return parts.join(' · ');
}

/** Oda sahibi ayrılınca odayı sürdürecek kimse yoksa oda kapanır. */
const closes = (S) => S.owner && !S.room.heirs?.length;
function leaveRow(S, R) {
  const server = S.isHost && V.mc.active && (V.handover.can ? t`Sunucu kaydedilip sıradaki kişiye devredilecek.` : t`Sunucu kaydedilip kapanacak; şu an devralmaya hazır kimse yok.`);
  const text = closes(S) ? t`Oda herkes için kapanacak.` : S.owner ? t`Sen ayrılınca oda aynı kodla ${R.members.find((m) => m.id === R.heirs[0])?.name ?? ''} ile sürecek.` : t`Odadan ayrılacaksın.`;
  return confirmRow([text, server].filter(Boolean).join(' '), () => act('ayril'), S.owner && !closes(S) && btn(t`Herkes için kapat`, () => { ui.confirm = null; act('ayril', { close: true }); }, { 'data-k': 'onay-kapat' }));
}

/** Oda sahibinin yanıtı beklenirken. */
function askScreen() {
  const { who } = V.asking;
  return [h('header.ust', {}, brand(), h('div.itici'), langPicker()), h('div.kapanis', { 'data-k': 'izinbekle' }, h('span.nabiz.iri', { 'aria-hidden': 'true' }), h('h2', { role: 'status' }, t`Giriş izni istendi`),
    h('p.soluk', {}, who ? t`${who} kabul edince odaya gireceksin.` : t`Oda sahibi kabul edince odaya gireceksin.`), h('div', {}, btn(t`Vazgeç`, () => act('istekIptal'), { 'data-k': 'istekiptal' })))];
}
/** Oda sahibinin bir üye için yapabilecekleri. */
function memberMenu(S, m) {
  const may = (what, text) => h('label.kutu', {}, h('input', { type: 'checkbox', checked: m.may[what], 'data-k': `izin-${what}-${m.id}`, onchange: (e) => act('izinVer', { id: m.id, what, on: e.target.checked }, `izin-${what}-${m.id}`) }), h('span', {}, text));
  return h('div.kisimenu', { 'data-k': 'kisimenu-' + m.id }, m.may && S.room.askJoin && [may('accept', t`İzinleri kabul edebilsin`), may('invite', t`Başkalarını davet edebilsin`)],
    h('div', {}, btn(t`Odadan çıkar`, () => ask(`cikar-${m.id}`), { cls: 'kucuk', 'data-k': 'cikar-' + m.id })));
}

function topbar(S) {
  return h('header.ust', {}, brand(), S.room.icon && h('span.odasimge', { 'aria-hidden': 'true' }, S.room.icon),
    codeButton(S),
    h('span.kucuk.soluk.ipucu', {}, t`Kodu kopyalamak için tıkla`), h('div.itici'),
    together.chatButton(S),
    panel.button(() => openPanel()),
    isMc() && worldMap.button(openMap),
    isMc() && btn([icon('mod'), t`Modlar`], openMods, { cls: 'yazi', 'data-k': 'modlar' }),
    leaveButton(S), settingsButton(), !V.mc.sp && langPicker()); // panel sekmesi gelince yer daralır; dil Ayarlar'da da var
}
function openMap() { openPage('harita'); }
function openPanel(tab = 'genel') { if (ui.page !== 'panel') openPage('panel'); panel.go(tab); }
function panelScreen() {
  const S = V.session;
  if (mcLook()) return panel.screen(null, S, together.chatPanel(S));
  if (ownLook()) return panel.screen(pageTitle(t`Sunucu Paneli`), S, together.chatPanel(S));
  return panel.screen(h('header.ust', {}, brand(), worldMap.back(), h('div.itici'), together.chatButton(S), panel.button(goBack, true), worldMap.button(openMap), btn([icon('mod'), t`Modlar`], openMods, { cls: 'yazi', 'data-k': 'modlar' }), settingsButton()), S, together.chatPanel(S));
}
function mapScreen() {
  const S = V.session;
  if (mcLook()) return worldMap.screen(h('header.ust.ince'), together.chatPanel(S));
  if (ownLook()) return worldMap.screen(pageTitle(t`Harita`), together.chatPanel(S));
  return worldMap.screen(h('header.ust', {}, brand(), worldMap.back(), h('div.itici'), together.chatButton(S), panel.button(() => openPanel()), worldMap.button(goBack, true), btn([icon('mod'), t`Modlar`], openMods, { cls: 'yazi', 'data-k': 'modlar' }), settingsButton()), together.chatPanel(S));
}
/** Üyeler; Minecraft temasında yan yana, durumları kısa yazılır. */
function memberRows(S, R, cls) {
  const plain = (m) => { const x = memberStatus(m), fine = m.online && m.net === 'hazir' && m.ready && x === [t`Hazır`, ...(R.mods && isMc() && m.mods !== false && m.fit?.ver !== false && !m.fit?.ram ? [t`modları tamam`] : [])].join(' · '), live = together.liveChip(S, m); return !railLook() ? [x, live] : fine && R.server.status === 'calisiyor' && R.server.memberId === m.id ? t`sunucu onda` : fine && live ? live : [x, live]; };
  return h('ul', { class: cls }, R.members.map((m) => h('li', { 'data-k': 'kisi-' + m.id },
      m.id === S.self ? faces.button('yuzum') : faces.head(m),
      h('span.ad', { title: m.name }, m.name, m.id === S.self ? ` (${t`sen`})` : ''),
      S.owner && !m.owner ? btn('⋯', () => { ui.member = ui.member === m.id ? null : m.id; ui.confirm = null; render(); }, { cls: 'yazi', 'data-k': 'kisiac-' + m.id, 'aria-expanded': ui.member === m.id, title: t`${m.name} için seçenekler`, 'aria-label': t`${m.name} için seçenekler` }) : h('span.kucuk.soluk', {}, m.owner ? t`oda sahibi` : ''),
      ui.confirm === `cikar-${m.id}` ? confirmRow(t`${m.name} odadan çıksın mı?`, () => act('cikar', m.id)) : h('span.durum', {}, plain(m)),
      ui.confirm !== `cikar-${m.id}` && together.addFriend(S, m), S.owner && ui.member === m.id && ui.confirm !== `cikar-${m.id}` && memberMenu(S, m))),
    railLook() && together.mayInvite(S) && h('li.cagir', { 'data-k': 'kisi-yeni' }, copyLink(S, R, [icon('arti'), t`Davet et`])));
}
const copyLink = (S, R, text) => btn(text, () => { window.nearlan.yap('kopyala', S.link); say(R.askJoin ? t`Davet linki kopyalandı. Linki açan kişi giriş izni ister.` : t`Davet linki kopyalandı. Yalnızca arkadaşlarına ver; linki açan odaya girebilir.`); }, { title: t`Davet linkini kopyala`, 'data-k': 'linkkopya' });
const askFirst = (S, R) => S.owner && R.level >= 9 && h('label.kutu.kucuk.izinsor', {}, h('input', { type: 'checkbox', checked: R.askJoin, 'data-k': 'izinsor', onchange: (e) => act('izinSor', e.target.checked) }), h('span', {}, t`Girmek isteyen önce izin istesin`));
const codeButton = (S) => btn([ownLook() && design.active().hide ? t`Oda kodu` : S.code, icon('kopya', 16)], () => { window.nearlan.yap('kopyala', S.code); say(t`Kod kopyalandı. Yalnızca arkadaşlarına ver.`); }, { cls: 'kod', 'data-k': 'kopya', title: t`Oda kodunu kopyala` });
const leaveButton = (S) => btn([icon('cikis'), twoSizes(closes(S) ? t`Odayı kapat` : t`Odadan ayrıl`, closes(S) ? t`Kapat` : t`Ayrıl`)], () => ask('ayril'), { cls: 'yazi', 'data-k': 'ayril' });
function sidebar(S, R) {
  return h('aside.sahne', {},
    ui.confirm === 'ayril' && h('div.uyari', {}, leaveRow(S, R)),
    h('div.panel', {}, map(R.members, { ranking: ownLine(R), hostId: R.hostMemberId, icon: R.icon }), R.ranking && h('p.kucuk.soluk', {}, R.ranking.length === 2 ? t`Merkeze yakın olanın kendi interneti daha hızlı.` : t`Merkeze yakın olanın diğerlerine gecikmesi düşük.`)),
    together.mayInvite(S) && copyLink(S, R, [icon('link'), t`Davet linkini kopyala`]),
    askFirst(S, R),
    isMc() && !(R.server.status === 'calisiyor' && S.connect?.address) && play.button('mcbaslat'), // sunucu açılınca aynı düğme adresin yanında
    memberRows(S, R, 'panel kisiler'),
    together.livePanel(S, R), settings.doctor(S.code, ui.busy.has('teshis')), together.friendList(S, 'panel'));
}
function steps(R) {
  const running = !['kapali', 'hata'].includes(R.server.status);
  const now = running ? 4 : R.phase === 'olcum' ? 1 : R.hostMemberId ? 3 : R.ranking ? 2 : 0;
  return h('ol.adimlar', {}, [t`Toplan`, t`Ölç`, t`Kişiyi seç`, t`Sunucuyu aç`, t`Oyna`].map((t, i) => h('li', { class: i < now ? 'bitti' : i === now ? 'simdi' : '', 'aria-current': i === now ? 'step' : null }, t)));
}
function ask(key) { ui.confirm = key; render(); }
function confirmRow(text, yes, extra = null) {
  return h('div.onay', {}, h('p.kucuk', {}, text), h('div.satir.sar', {},
    btn(t`Evet`, () => { ui.confirm = null; yes(); }, { cls: 'ana', 'data-k': 'onay-evet' }), extra, btn(t`Vazgeç`, () => { ui.confirm = null; render(); }, { 'data-k': 'onay-hayir' })));
}

function readyStep(S, R, me) {
  const waiting = R.members.filter((m) => m.online && !m.ready).map((m) => m.name);
  const starting = S.net === 'kuruluyor' || ui.busy.has('hazir');
  const basic = (cls) => S.mode === 'tam' && h('div.satir', {}, btn(t`Basit bağlantıyla devam et`, () => act('basit'), { cls, busy: 'basit', 'data-k': 'basitgec' }));
  let text;
  if (R.members.length < 2) text = t`Kodu arkadaşlarına gönder. En az iki kişi olunca ölçüm yapılabilir.`;
  else if (!me?.ready) text = t`Hazır verdiğinde sanal ağa bağlanırsın. Herkes hazır olunca ölçüm kendiliğinden başlar.`;
  else if (waiting.length) text = t`Beklenen: ${waiting.join(', ')}`;
  else text = t`Herkes hazır.`;
  // Sıra başka işe geçtiyse yer kaplamasın.
  if (me?.ready && R.ranking && S.net === 'hazir' && !S.fallback) return h('section.hazirsatir', {}, h('span.nokta.iyi', { 'aria-hidden': 'true' }), h('p.doldur', {}, h('b', {}, t`Hazırsın`), ' ', h('span.soluk', {}, text)), btn(t`Hazır değilim`, () => act('hazir', false), { cls: 'yazi', 'data-k': 'hazir', disabled: R.phase === 'olcum' }));
  return h('section.adim', { class: me?.ready && R.ranking ? '' : 'one' },
    h('header', {}, h('h2', {}, me?.ready ? t`Hazırsın` : t`Hazır mısın?`),
      me?.ready ? btn(t`Hazır değilim`, () => act('hazir', false), { 'data-k': 'hazir', disabled: R.phase === 'olcum' })
        : btn(starting ? t`Bağlanıyor…` : t`Hazırım`, () => act('hazir', true), { cls: 'ana buyuk', disabled: starting, 'data-k': 'hazir' })),
    h('p.soluk', {}, text),
    S.netStep === 'izin' ? h('div.uyari', { role: 'status', 'data-k': 'izin' }, h('p', {}, bold(t`**Windows senden izin bekliyor.** Açılan pencerede “Evet” de. Pencereyi görmüyorsan görev çubuğunda yanıp sönen kalkan simgesine bas.`)),
      h('p.kucuk.soluk', {}, t`İzin vermek istemezsen basit bağlantıyla da oynayabilirsin.`), basic(''))
      : starting && S.mode === 'tam' && h('p.kucuk.soluk', {}, t`Windows yönetici izni sorarsa “Evet” de. İzin vermezsen basit bağlantıyla devam edilir.`),
    S.fallback && h('div.uyari', {}, S.fallback === 'izin' ? t`Yönetici izni verilmediği için basit bağlantı kullanılıyor. Sunucuya 127.0.0.1 adresiyle bağlanacaksın.` : t`Basit bağlantı kullanılıyor. Sunucuya 127.0.0.1 adresiyle bağlanacaksın.`),
    S.net === 'hata' && h('div.uyari.hata', { role: 'alert' }, tr(S.netError), ' ', t`Yeniden denemek için “Hazırım”a bas.`, basic('')));
}

function rankingStep(S, R) {
  if (R.phase === 'olcum') {
    return h('section.adim.one', {}, h('header', {}, h('h2', {}, t`Bağlantılar ölçülüyor`)),
      h('p.soluk', {}, tr(R.progress?.text) ?? ''), h('progress', { max: 100, value: R.progress?.pct ?? 0 }),
      h('p.kucuk.soluk', {}, t`Doğru sonuç için bu sırada indirme yapmayın.`));
  }
  if (!R.ranking) return null;
  const busy = !['kapali', 'hata'].includes(R.server.status);
  const two = R.ranking.length === 2 ? R.ranking[0] : null;
  return h('section.adim', {},
    h('header', {}, h('h2', {}, t`Sunucuyu kim açsın?`), S.owner && btn([icon('yenile', 16), t`Yeniden ölç`], () => act('olc'), { busy: 'olc', disabled: busy || R.members.length < 2, 'data-k': 'olc' })),
    h('p.soluk', {}, S.owner ? isMc() ? t`Liste bir öneri; kararı sen verirsin. Seçtiğin kişi sunucuyu tek tuşla başlatır.` : t`Liste bir öneri; kararı sen verirsin. Seçtiğin kişi sunucuyu oyunun içinden açar.` : R.hostMemberId ? t`Oda sahibinin seçimi: ${R.members.find((m) => m.id === R.hostMemberId)?.name ?? ''}.` : t`Kararı oda sahibi verecek.`),
    two && two.ms !== null && h('p.ortak', {}, bold(t`**Aranızdaki gecikme ${nf(two.ms)} ms** (±${nf(two.jitter, 1)} ms, kayıp %${nf(two.loss, 1)}). İki kişi arasında tek bir yol olduğu için bu değer ikinizde de aynıdır.`)),
    R.rankingStale && h('div.uyari', {}, t`Odadakiler değişti, bu sıralama eski olabilir.`),
    h('ol.sira', {}, R.ranking.map((r) => {
      const chosen = R.hostMemberId === r.id;
      return h('li', { class: chosen ? 'secili' : '' },
        h('span.yer', {}, r.place), h('h3.kisiad', {}, faces.of(R.members, r.id, r.name), h('span', {}, r.name)),
        S.owner ? btn(chosen ? t`Seçildi` : t`Bunu seç`, () => act('sunucuSec', chosen ? null : r.id), { cls: chosen ? 'ana' : '', disabled: busy, 'data-k': 'sec-' + r.id }) : chosen ? h('b', {}, t`Seçildi`) : h('span'),
        r.reason && h('p.neden', {}, trReason(r.reason)),
        h('div.degerler', {},
          two || r.ms === null ? h('span', {}, t`Kendi interneti`, ' ', h('b', {}, r.internet ? `${nf(r.internet.ms)} ms` : t`ölçülemedi`)) : h('span', {}, t`Diğerlerine ortalama`, ' ', h('b', {}, `${nf(r.ms)} ms`)),
          h('span', {}, t`Yükleme`, ' ', h('b', {}, r.upload === null ? t`ölçülemedi` : `${nf(r.upload)} Mbps`)),
          r.specNote?.level === 'zayif' && h('span', {}, t`Bilgisayar`, ' ', h('b.kotu', {}, trNumbers(r.specNote.label)))));
    })), numbers(R, two));
}
/** Bütün ölçümler; isteyen açıp bakar. */
function numbers(R, two) {
  const line = (x) => (x && x.ms !== null ? [h('b', {}, `${nf(x.ms)} ms`), h('br'), h('span.kucuk.soluk', {}, `±${nf(x.jitter, 1)} ms, `, t`kayıp %${nf(x.loss, 1)}`)] : t`ölçülemedi`), speed = (x) => (x ? `${nf(x)} Mbps` : t`ölçülemedi`);
  const cols = [[t`Kendi interneti`, (r) => line(r.internet), t`Yalnızca bu kişinin kendi internet hattı.`], !two && [t`Diğerlerine ortalama`, line], [t`Yükleme`, (r) => speed(r.upload)],
    !two && [t`İndirme en az`, (r) => speed(r.download), t`Arkadaşlarından alabildiği en yüksek hız; gerçek indirme hızı daha yüksek olabilir.`], [t`Bilgisayar`, (r) => (r.specNote ? trNumbers(r.specNote.label) : '–'), t`Yalnızca bilgi, sıralamayı etkilemez.`]].filter(Boolean);
  return h('details', { open: ui.numbersOpen, ontoggle: (e) => { ui.numbersOpen = e.target.open; } }, h('summary', { 'data-k': 'olcumler' }, t`Bütün ölçümler`),
    h('div.kaydir', {}, h('table.tablo.olcum', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t`Kişi`), cols.map(([name, , title]) => h('th', { scope: 'col', title }, name)))),
      h('tbody', {}, R.ranking.map((r) => h('tr', {}, h('th', { scope: 'row', title: r.name }, r.name), cols.map(([, get]) => h('td', {}, get(r)))))))));
}

function gameStep(S, R) {
  const busy = !['kapali', 'hata'].includes(R.server.status);
  if (!S.owner) return null;
  const cur = V.recipes.find((r) => r.id === ui.game);
  const choose = (r) => {
    ui.game = r.id;
    ui.version = r.versions[0].id;
    ui.options = Object.fromEntries(r.options.map((o) => [o.id, o.varsayilan]));
    if (r.approved) send(); else render();
  };
  const send = () => act('oyunSec', { id: ui.game, version: ui.version, options: ui.options });
  return h('details', { open: ui.recipesOpen, ontoggle: (e) => { ui.recipesOpen = e.target.open; } }, h('summary', { 'data-k': 'tarifler' }, t`Hazır sunucu tarifleri (isteğe bağlı)`),
    h('div.adim', {}, h('header', {}, h('p.soluk.doldur', {}, t`Oyunu buradan seçmen gerekmez. Bunlar, sunucuyu oyunun yerine Nearlan'ın kurduğu özel durumlar için.`), btn(t`Tarif klasörü`, () => act('klasorAc', { which: 'tarif' }), { cls: 'yazi', 'data-k': 'tarifk' }), btn(t`Yenile`, () => act('tarifYenile'), { cls: 'yazi', 'data-k': 'tarify', title: t`Tarif klasörünü yeniden oku` })),
    h('div.oyunlar', {}, V.recipes.map((r) => btn([h('b', {}, own(r, r.name)), h('span.kucuk.soluk', {}, own(r, r.description))], () => choose(r), { cls: 'oyun' + (R.game?.id === r.id ? ' secili' : ''), disabled: busy, 'data-k': 'oyun-' + r.id, 'aria-pressed': R.game?.id === r.id }))),
    V.recipeErrors.map((e) => h('p.kucuk.kotu', {}, `${e.file}: ${t`Bu tarif dosyası geçersiz.`} (${e.message})`)),
    cur && !cur.approved && approval(cur, send),
    cur && cur.approved && (cur.options.length > 0 || cur.versions.length > 1) && h('div.ayarlar', {},
      cur.versions.length > 1 && h('label.alan', {}, h('span', {}, t`Sürüm`), select(cur.versions.map((v) => [v.id, own(cur, v.name)]), ui.version, (v) => { ui.version = v; send(); }, busy, 'surum')),
      cur.options.map((o) => optionField({ ...o, ad: own(cur, o.ad) }, send, busy)))));
}
function approval(r, then) {
  return h('div.uyari', {}, h('p', {}, h('b', {}, t`“${r.name}” sonradan eklenmiş bir tarif.`), ' ', t`Onaylarsan ${r.hosts.join(', ')} adresinden dosya indirip ${r.program} programını çalıştırabilir. Yalnızca güvendiğin birinden aldıysan onayla.`),
    h('div.satir', {}, btn(t`Güveniyorum, onayla`, async () => { if (await act('tarifOnayla', r.sha)) then?.(); }, { busy: 'tarifOnayla', 'data-k': 'tonay' })));
}
function select(items, value, on, disabled, key) {
  return h('select', { disabled, 'data-k': key, onchange: (e) => on(e.target.value) }, items.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
}
function optionField(o, send, disabled) {
  const val = ui.options[o.id] ?? o.varsayilan, key = 'ayar-' + o.id;
  const set = (v) => { ui.options[o.id] = v; send(); };
  if (o.tur === 'ackapa') return h('label.kutu', {}, h('input', { type: 'checkbox', checked: val, disabled, 'data-k': key, onchange: (e) => set(e.target.checked) }), h('span', {}, o.ad));
  let field;
  if (o.tur === 'secim') field = select(o.secenekler.map((s) => [s.deger, s.ad]), val, set, disabled, key);
  else if (o.tur === 'sayi') field = h('input', { type: 'number', min: o.enaz, max: o.encok, step: 1, value: val, disabled, 'data-k': key, onchange: (e) => { const n = Math.max(o.enaz, Math.min(o.encok, Math.round(Number(e.target.value)) || o.enaz)); e.target.value = n; set(n); } });
  else field = h('input', { type: 'text', maxLength: 100, value: val, disabled, 'data-k': key, onchange: (e) => set(e.target.value.replace(/["\\{}]/g, '')) });
  return h('label.alan', {}, h('span', {}, o.ad), field);
}

const serverText = () => ({ hazirlaniyor: t`Hazırlanıyor`, basliyor: t`Açılıyor`, calisiyor: t`Sunucu açık`, duruyor: t`Kapanıyor`, koptu: t`Bağlantı koptu`, hata: t`Sunucu açılamadı` });
function serverStep(S, R) {
  const { server } = R;
  const host = R.members.find((m) => m.id === (server.memberId ?? R.hostMemberId));
  const running = !['kapali', 'hata'].includes(server.status);
  if (!R.hostMemberId && !running) {
    return server.message ? h('div.uyari', { role: 'alert' }, tr(server.message)) : null;
  }
  const recipe = V.recipes.find((r) => r.id === (server.game ?? R.game)?.id);
  const lan = server.game?.options?.program && S.mode === 'tam';
  const managed = (S.isHost && V.mc.active) || Boolean(R.mcs?.active); // Nearlan'ın çalıştırdığı Minecraft sunucusu
  let title = t`Sunucu`;
  const kids = [];
  if (R.mcs?.devir && !running) return mcServer.moving(S, R);
  if (server.status === 'calisiyor') {
    kids.push(h('div.satir.sar', {}, h('h3', { class: 'doldur' }, recipe?.own ? (server.game?.options?.program ? t`${tr(server.game.name)} odaya açık` : t`Sunucu odaya açık`) : t`${own(recipe, server.game?.name) ?? t`Oyun`} açık`, h('span.soluk', {}, ` · ${host?.name ?? ''}`)), S.isHost || S.owner ? stopButton(recipe?.own && !managed) : null));
    kids.push(panel.alertBox(), mcServer.strain(S, R, host));
    if (S.connect?.error) kids.push(h('p.kotu', {}, tr(S.connect.error)));
    else if (S.connect) {
      if (isMc() && !railLook() && !S.connect.address.startsWith('http')) kids.push(h('div.satir.sar', {}, play.button('mcbaslat2', 'ana buyuk'), V.mc.sp && btn([icon('liste'), t`Sunucu Paneli`], () => openPanel(), { cls: 'buyuk', 'data-k': 'spac2' })));
      kids.push(h('p', {}, S.connect.address.startsWith('http') ? t`Denemek için adresi tarayıcıda aç:` : S.isHost && recipe?.own && !managed ? t`Her şey hazır, oynamaya başlayabilirsin. Arkadaşların şu adrese bağlanır (kendi ekranlarında farklı görünebilir):` : recipe?.own && lan ? t`Aynı oyunu aç ve LAN (yerel ağ) listesine bak. Sunucu orada görünmezse şu adrese bağlan:` : recipe?.own ? isMc() ? t`Oyunda bu adrese bağlan (Minecraft'ta Çok Oyunculu, Doğrudan Bağlantı):` : t`Oyunda bu adrese bağlan:` : t`Oyunda sunucu adresi olarak bunu yaz:`),
        h('div.adres', {}, h('code', {}, S.connect.address),
          btn(t`Kopyala`, () => { window.nearlan.yap('kopyala', S.connect.address); say(t`Adres kopyalandı.`); }, { 'data-k': 'adresk' }),
          S.connect.address.startsWith('http') && btn(t`Aç`, () => act('adresAc'), { cls: 'ana', 'data-k': 'adresa' })),
        S.connect.udp ? h('p.kucuk.soluk', {}, t`Bu sunucu UDP kullanıyor; ulaşılıp ulaşılmadığı ancak oyunda anlaşılır.`) : S.connect.reachable === true ? h('p.kucuk.iyi', {}, t`Bu bilgisayardan sunucuya ulaşılıyor.`)
          : S.connect.reachable === false ? h('p.kucuk.kotu', {}, t`Sunucuya ulaşılamadı. Biraz bekleyip dene; olmazsa sunucu yeniden açılsın.`) : h('p.kucuk.soluk', {}, t`Bağlantı deneniyor…`));
      if (isMc() && R.mcs?.active && R.mcs.type === 'vanilla' && (R.mods || V.mods.key)) kids.push(h('p.uyari.kucuk', { 'data-k': 'modsuzgir' }, t`Bu sunucu modsuz. Oyunu Minecraft ${R.mcs.mc} sürümüyle, modsuz aç.`));
    } else kids.push(h('p.soluk', {}, S.net === 'hazir' ? t`Adres hazırlanıyor…` : t`Bağlanmak için önce “Hazırım”a bas.`));
    if (S.isHost && V.mc.active) kids.push(mcServer.closing());
  } else if (running) {
    kids.push(h('div.satir.sar', {}, h('h3', { class: 'doldur' }, serverText()[server.status]), S.isHost && ['hazirlaniyor', 'basliyor'].includes(server.status) ? btn(t`Vazgeç`, () => act('sunucuDur'), { busy: 'sunucuDur', 'data-k': 'vazgec' }) : null),
      ...(S.isHost && V.mc.opening ? [mcServer.opening(tr(server.message))] : [h('p.soluk', {}, tr(server.message) ?? ''), server.progress ? h('progress', { max: 100, value: server.progress }) : null]));
  } else {
    if (server.status === 'hata') kids.push(h('div.uyari.hata', { role: 'alert' }, tr(server.message) ?? serverText().hata));
    if (!S.isHost && R.game?.id === 'kendi-sunucum') {
      title = t`Sunucunun açılması bekleniyor`;
      kids.push(h('ol.yapilacak', {},
        h('li', {}, bold(isMc() ? t`**${host?.name}** dünyayı seçip sunucuyu başlatır.` : t`**${host?.name}** oyunu açar ve oyunun içinden LAN sunucusu kurar. Nearlan bunu kendiliğinden bulur.`)),
        h('li', {}, t`Sunucu açılınca adres burada çıkar. Sen de aynı oyunu açıp katılırsın.`)),
      host?.net === 'hazir' ? waitLine(t`${host.name} bekleniyor`) : h('p.uyari', {}, t`${host?.name} henüz ağa bağlı değil; “Hazırım” demeli.`));
    } else if (!S.isHost) kids.push(h('p', {}, t`${host?.name} sunucuyu açacak: ${own(recipe, R.game?.name) ?? ''}.`));
    else if (!R.game) kids.push(h('p', {}, S.owner ? t`Sunucuyu sen açacaksın. Önce bir oyun seç.` : t`Sunucuyu sen açacaksın. Oda sahibinin oyunu seçmesi bekleniyor.`));
    else if (!recipe || recipe.sha !== R.game.sha) kids.push(h('div.uyari.hata', {}, t`“${R.game.name}” tarifi sende yok ya da farklı. Oda sahibinden aynı tarif dosyasını isteyip tarif klasörüne koy, sonra Yenile'ye bas.`), h('div.satir', {}, btn(t`Tarif klasörü`, () => act('klasorAc', { which: 'tarif' })), btn(t`Yenile`, () => act('tarifYenile'))));
    else if (!recipe.approved) kids.push(approval(recipe));
    else if (recipe.own) { title = t`Sunucuyu sen açacaksın`; kids.push(isMc() && S.net === 'hazir' ? mcServer.opener(S, R, () => ownServer(S)) : ownServer(S)); }
    else {
      const free = R.ranking?.find((r) => r.id === S.self)?.specNote;
      kids.push(h('p', {}, h('b', {}, t`Sunucuyu sen açacaksın: ${own(recipe, recipe.name)}.`), ' ', t`Oyun boyunca bilgisayarın ve bu uygulama açık kalmalı.`),
        recipe.ramGb > 0 && free && h('p.kucuk.soluk', {}, t`Bu oyun yaklaşık ${recipe.ramGb} GB boş RAM ister. Sende: ${trNumbers(free.label)}.`),
        recipe.consent && h('label.kutu', {}, h('input', { type: 'checkbox', checked: ui.consent, 'data-k': 'kosul', onchange: (e) => { ui.consent = e.target.checked; render(); } }),
          h('span', {}, recipe.consent.metin, ' ', btn(t`Koşulları oku`, (e) => { e.preventDefault(); act('kosulAc', recipe.id); }, { cls: 'yazi' }))),
        h('div.satir', {}, btn(t`Sunucuyu aç`, () => act('sunucuAc', { consent: ui.consent }), { cls: 'ana buyuk', busy: 'sunucuAc', disabled: recipe.consent && !ui.consent, 'data-k': 'sac' })));
    }
  }
  return h('section.adim', {}, h('header', {}, h('h2', {}, title)), h('div.sunucu.one', { class: server.status === 'calisiyor' ? 'acik' : '' }, kids), S.isHost && recipe && !recipe.own ? tools(recipe) : null);
}
const waitLine = (text) => h('p.bekle', { role: 'status' }, h('span.nabiz', { 'aria-hidden': 'true' }), text);
function ownServer(S) {
  if (S.net !== 'hazir') return h('p', {}, t`Önce “Hazırım”a bas; sanal ağa bağlanman gerekiyor.`);
  const manual = () => act('sunucuAc', { own: { port: Number(ui.port), protokol: ui.proto } });
  return [isMc() && h('div.satir', {}, play.button('mcbaslat2')), h('ol.yapilacak', {},
    h('li', {}, isMc() ? t`Oyununu aç ve LAN sunucusu kur. Minecraft'ta dünyaya gir, Esc, Yerel Ağda Paylaş.` : t`Oyununu aç ve oyunun içinden LAN (yerel ağ) sunucusu kur.`),
    h('li', {}, t`Gerisi kendiliğinden: Nearlan sunucuyu bulup yalnızca odadakilere açar.`)),
  S.found.length ? h('div.bolum', {}, h('p.soluk', {}, t`Bilgisayarında açık bulunanlar. Oyunun buradaysa odaya aç:`),
    h('ul.bulunan', {}, S.found.map((g) => h('li', { 'data-k': 'bulunan-' + g.program }, h('span.doldur', {}, h('b', {}, tr(g.name)), ' ', h('span.kucuk.soluk', {}, t`${g.program}, port ${[...new Set([...g.tcp, ...g.udp])].slice(0, 4).join(', ')}`)),
      btn(t`Odaya aç`, () => act('sunucuAc', { program: g.program }), { cls: 'ana', busy: 'sunucuAc', 'data-k': 'ac-' + g.program })))))
    : waitLine(t`Oyun sunucusu aranıyor`),
  h('details', { open: ui.manualOpen, ontoggle: (e) => { ui.manualOpen = e.target.open; } }, h('summary', { 'data-k': 'elle' }, t`Bulunamadı mı? Portu elle yaz`),
    h('div.adim', {}, h('div.portsec', {},
      h('label.alan', {}, h('span', {}, t`Port`), h('input', { type: 'text', inputMode: 'numeric', maxLength: 5, value: ui.port, placeholder: '25565', 'data-k': 'port', oninput: (e) => { ui.port = e.target.value.replace(/\D/g, ''); render(); }, onkeydown: (e) => { if (e.key === 'Enter' && ui.port) manual(); } })),
      h('label.alan', {}, h('span', {}, t`Bağlantı türü`), select([['tcp', 'TCP (Minecraft Java)'], ['udp', t`UDP (Minecraft Bedrock, çoğu oyun)`], ['ikisi', t`İkisi de`]], ui.proto, (v) => { ui.proto = v; render(); }, false, 'proto'))),
    h('div.satir', {}, btn(t`Portu odaya aç`, manual, { busy: 'sunucuAc', disabled: !ui.port, 'data-k': 'sac' }))))];
}
function stopButton(own) {
  return ui.confirm === 'dur' ? confirmRow(own ? t`Oyun odaya kapanacak, bağlı olanlar düşer. Oyunun kendisi açık kalır.` : t`Sunucu kaydedilip kapanacak. Oyundakiler düşer.`, () => act('sunucuDur'))
    : btn(own ? t`Odaya kapat` : t`Sunucuyu durdur`, () => { ui.confirm = 'dur'; render(); }, { busy: 'sunucuDur', 'data-k': 'dur' });
}
const reasons = () => ({ elle: t`elle alındı`, acilis: t`açılışta`, kapanis: t`kapanışta`, 'surum-oncesi': t`sürüm değişmeden önce`, 'geri-yukleme-oncesi': t`geri yüklemeden önce` });
async function loadBackups(id) { const r = await window.nearlan.yap('yedekler', id); ui.backups = r.value ?? []; ui.backupsFor = id; render(); }
function tools(recipe) {
  const open = V.localServer.status === 'calisiyor';
  return h('div', {},
    h('details', { open: ui.logOpen, ontoggle: (e) => { ui.logOpen = e.target.open; } }, h('summary', { 'data-k': 'gunluk' }, t`Sunucu günlüğü`),
      h('div.gunluk', { tabindex: 0, 'data-scroll': 'gunluk' }, V.localServer.log.length ? V.localServer.log.map((l) => (l.startsWith('—') ? tr(l) : l)).join('\n') : t`Henüz bir şey yok.`)),
    h('details', { open: ui.backupsOpen, ontoggle: (e) => { ui.backupsOpen = e.target.open; if (e.target.open) loadBackups(recipe.id); } }, h('summary', { 'data-k': 'yedekler' }, t`Kayıtlar ve yedekler`),
      h('div.adim', {}, h('p.kucuk.soluk', {}, t`Sunucu her açılıp kapandığında yedek alınır; son 10 otomatik yedek saklanır.`),
        h('div.satir.sar', {}, btn(t`Şimdi yedekle`, async () => { if (await act('yedekAl', recipe.id)) { say(t`Yedek alındı.`); loadBackups(recipe.id); } }, { busy: 'yedekAl', 'data-k': 'yal' }),
          btn(t`Yedek klasörü`, () => act('klasorAc', { which: 'yedek', id: recipe.id })), btn(t`Sunucu klasörü`, () => act('klasorAc', { which: 'sunucu', id: recipe.id })),
          recipe.mods && btn(t`Mod klasörü`, () => act('klasorAc', { which: 'mod', id: recipe.id }))),
        ui.backupsFor === recipe.id && h('ul.yedekler', {}, (ui.backups ?? []).slice(0, 15).map((b) => h('li', {},
          h('span.doldur', {}, new Date(b.date).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }), h('span.soluk', {}, ` · ${reasons()[b.reason] ?? b.reason}`)),
          ui.confirm === b.name ? confirmRow(t`Bugünkü kayıt da yedeklenip bu yedeğe dönülecek.`, async () => { if (await act('yedekYukle', { id: recipe.id, name: b.name })) { say(t`Yedek geri yüklendi.`); loadBackups(recipe.id); } })
            : btn(t`Geri yükle`, () => { ui.confirm = b.name; render(); }, { disabled: open, title: open ? t`Önce sunucuyu durdur` : '' })))))));
}

function roomScreen(S) {
  const R = S.room;
  if (S.stage === 'kapaniyor') return [h('header.ust', {}, brand()), h('div.kapanis', {}, h('h2', {}, t`Kapatılıyor…`), h('p.soluk', {}, V.handover?.passing ? t`Dünya kaydedilip sıradaki kişiye gönderiliyor. Büyük dünyalarda birkaç dakika sürebilir.` : t`Açık sunucu varsa dünya kaydediliyor, sanal ağ temizleniyor.`))];
  if (!R) return [h('header.ust', {}, brand()), h('div.kapanis', {}, h('h2', {}, t`Bağlanıyor…`))];
  if (S.owner && ui.game === null && R.game) { ui.game = R.game.id; ui.version = R.game.version; ui.options = { ...R.game.options }; }
  const me = R.members.find((m) => m.id === S.self);
  // Dünyayla ilgili yapılacak bir şey varsa kart üstte, yoksa altta durur.
  const worldFirst = R.world && S.world && S.world.state !== 'guncel';
  const kind = S.owner && R.level >= 5 && h('div.satir.sar.turu', { 'data-k': 'turu' }, h('span.kucuk.soluk', {}, t`Ne oynuyorsunuz?`), kindPicker(R.kind), R.icon && h('label.odasec', {}, h('span.kucuk.soluk', {}, t`Oda simgesi`), select(ICONS.map((x) => [x, x]), R.icon, (v) => act('odaSimge', v), false, 'odasimge')));
  const settled = Boolean(R.hostMemberId) || !['kapali', 'hata'].includes(R.server.status);
  const recent = R.note && Date.now() - R.note.at < 20000;
  const running = R.server.status === 'calisiyor', mc = railLook(), body = [!(mc && running) && steps(R),
      S.stage === 'koptu' && h('div.uyari.hata', { role: 'alert' }, t`Oda sahibiyle bağlantı koptu, yeniden bağlanılıyor. Açık sunucu çalışmaya devam ediyor.`, R.heirs?.length > 0 && [' ', t`Dönmezse oda bir dakika içinde sizden birinde sürecek.`]),
      recent && h('p.soluk', { role: 'status' }, tr(R.note.text)),
      updateBar(),
      !settled && kind,
      crash.card(),
      recap.card(),
      isMc() && crash.missing(),
      isMc() && [modTools.note(), modTools.offer(), mods.notice(S, openMods)],
      worldFirst && together.worldCard(S, R),
      // Kişi seçilince en çok gereken şey sıradaki iş ya da adres; en üste alınır.
      S.net !== 'hazir' && readyStep(S, R, me),
      R.hostMemberId || !['kapali', 'hata'].includes(R.server.status) || R.server.message ? serverStep(S, R) : null,
      isMc() && mcServer.standby(S, R),
      S.net === 'hazir' && !(R.hostMemberId && me?.ready) && readyStep(S, R, me),
      rankingStep(S, R),
      S.net === 'hazir' && R.hostMemberId && me?.ready && readyStep(S, R, me),
      !worldFirst && together.worldCard(S, R),
      R.ranking ? gameStep(S, R) : null, settled && kind];
  const cls = { class: together.chatOpen() ? 'sohbetli' : '' };
  if (!mc) return [topbar(S), h('div.oda', cls, sidebar(S, R), h('div.akis', {}, h('div.ic', {}, body)), together.chatPanel(S))];
  const status = R.phase === 'olcum' ? t`Bağlantılar ölçülüyor` : R.server.status === 'kapali' ? t`Sunucu kapalı` : serverText()[R.server.status];
  if (ownLook()) {
    const rows = memberRows(S, R, 'kisiler uyeler'), list = design.active().people === 'liste';
    return [h('header.ust.ince'), h('div.oda.kendioda', cls, h('div.akis', {},
      design.hero(S, R, { rows, status, play: isMc() && play.button('mcbaslat', 'ana buyuk'), code: codeButton(S), leave: leaveButton(S), sure: ui.confirm === 'ayril' && leaveRow(S, R) }),
      h('div.ic', {}, !list && rows, body, askFirst(S, R), h('div.altlar', {}, together.livePanel(S, R), together.friendList(S, 'panel'), settings.doctor(S.code, ui.busy.has('teshis'))))), together.chatPanel(S))];
  }
  return [h('header.ust.ince'), h('div.oda.mcoda', cls, h('div.akis', {},
    mcUi.hero(S, R, { people: map(R.members, { ranking: ownLine(R), hostId: R.hostMemberId }), status, play: isMc() && play.button('mcbaslat', running ? 'cimen' : ''), code: codeButton(S), leave: leaveButton(S), sure: ui.confirm === 'ayril' && leaveRow(S, R) }),
    h('div.ic', {}, memberRows(S, R, 'kisiler uyeler'), body, askFirst(S, R), h('div.altlar', {}, together.livePanel(S, R), together.friendList(S, 'panel'), settings.doctor(S.code, ui.busy.has('teshis'))))), together.chatPanel(S))];
}

// ---- çizim ----
let wasMaking = false, lastStep = '', lastScene = null, lastPart = null;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** Yeni gelen ekran çok kısa sürede belirir. Yalnız saydamlık ve konum değişir, yerleşim oynamaz. */
function appear(el) {
  if (!el || calm.matches) return;
  const slide = !el.querySelector('.sohbet'); // sabit duran sohbet, kayan bir kutunun içinde yerinden oynardı
  el.animate([{ opacity: 0, transform: slide ? 'translateY(6px)' : 'none' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' });
}
/** Ekranın kendisi ya da içindeki mod sayfası değiştiyse gösterir. */
function transitions() {
  const S = V.session, scene = ui.page ? `${ui.page}|${ui.page === 'modlar' ? mods.scene() : ''}` : S ? (S.stage === 'kapaniyor' || !S.room ? 'bekle' : 'oda') : V.asking ? 'izin' : firstRun.on ? 'rehber' : 'giris', part = ui.page === 'modlar' ? mods.part() : scene === 'rehber' ? firstRun.step : null;
  if (lastScene !== null && scene !== lastScene) { for (const x of root.querySelectorAll('.zaman')) x.scrollTop = 0; appear([...root.children].find((x) => !x.matches('.ust, .ray'))); } else if (part !== lastPart) appear(root.querySelector(scene === 'rehber' ? '.rehber .icerik' : '.arama, .raflaric'));
  [lastScene, lastPart] = [scene, part];
}
function render() {
  if (!V) return;
  const { skin, theme, mcTheme, pixelText } = V.settings;
  // Arayüz yapılırken çevresi sade durur; yapılan yalnızca önizlemede görünür.
  const making = maker.on(ui.page), plain = !pixelText || ['ja', 'ko', 'zh'].includes(V.settings.lang); // bu dillerin harfleri piksel yazıda yok
  if (making !== wasMaking) { wasMaking = making; window.nearlan.yap('arayuzSayfa', making); }
  dress(making ? 'grafit' : skin === 'ozel' ? 'ozel' : skin === 'minecraft' ? `mc-${mcTheme}` : theme, plain || making);
  if (ownLook()) wear(design.forPage(ui.page));
  document.documentElement.dataset.sayfa = ui.page ?? (V.session ? 'oda' : 'giris');
  if (V.settings.lang !== lang()) { setLang(V.settings.lang); document.documentElement.lang = locale(); }
  form.name ??= V.settings.name;
  form.mode ??= V.settings.mode; // Store sürümünde hep basit
  // Günlük ve sohbet en alttaysa yeni satırla birlikte aşağıda kalır.
  const held = new Set([...document.querySelectorAll('[data-scroll]')].filter((x) => x.scrollHeight - x.scrollTop - x.clientHeight >= 30).map((x) => x.dataset.scroll));
  const next = root.cloneNode(false);
  if (ui.page === 'modlar' && !isMc()) ui.page = null;
  if (['harita', 'panel'].includes(ui.page) && !(V.session?.room && isMc())) ui.page = null;
  if (panel.on !== (ui.page === 'panel')) panel.on ? panel.close() : panel.open();
  const mapOn = ui.page === 'harita' || (ui.page === 'panel' && panel.tab === 'harita' && Boolean(V.mc.sp));
  if (worldMap.on !== mapOn) worldMap.on ? worldMap.close() : worldMap.open();
  const pages = { modlar: mods.screen, ayarlar: settings.screen, istatistik: settings.statsScreen, rapor: settings.reportScreen, harita: mapScreen, panel: panelScreen, depolama: storage.screen, arayuzler: maker.gallery, arayuzyap: maker.screen };
  const rail = railLook() && !firstRun.on && !V.asking && (V.session ? V.session.room && V.session.stage !== 'kapaniyor' : true);
  next.append(...[rail && mcUi.rail(), pages[ui.page] && V.session?.stage !== 'kapaniyor' ? pages[ui.page]() : V.session ? roomScreen(V.session) : V.asking ? askScreen() : firstRun.on ? firstRun.screen() : welcome(), together.banners(firstRun.on && !ui.page), !making && design.trialBar(act), pictures.toast()].flat().filter(Boolean));
  morph(root, next);
  if (mapOn) worldMap.after();
  pictures.after();
  design.after(ownLook());
  maker.after();
  transitions();
  drawPane();
  faces.after();
  panel.after(); // eşya resimleri açılır pencerede de olabilir
  for (const x of document.querySelectorAll('[data-scroll]')) if (!held.has(x.dataset.scroll)) x.scrollTop = x.scrollHeight;
  // Sıradaki iş en üstte çıkar; aşağı kaydırmış olan da görsün.
  const room = V.session?.room, step = room ? `${room.phase}|${room.hostMemberId}|${room.server.status === 'calisiyor'}` : '';
  if (step !== lastStep) { lastStep = step; scrollTo(0, 0); }
}

/** Uygulama ilk kez açıldıysa rehberle başlar. */
function receive(v) { if (!V && v.settings.first) firstRun.start(); V = v; }
window.nearlan.durumDinle((v) => {
  const was = V?.session, before = was?.room?.asks?.length ?? 0;
  receive(v);
  if (v.session) firstRun.stop();
  if ((v.session?.room?.asks?.length ?? 0) > before) sounds.play('haber');
  if (!was && v.session) ui.page = null; // odaya girildi: ayarlarda ya da modlardayken de oda görünsün
  if (was && !v.session) Object.assign(ui, { game: null, confirm: null, member: null, consent: false, backups: null, backupsFor: null });
  render();
  // Yalnız açıldığı an; sonradan girende ya da kopup dönende oynamaz.
  if (was?.room && was.code === v.session?.code && was.room.server.status !== 'calisiyor' && v.session.room?.server.status === 'calisiyor') celebrate(v.settings.party);
});
window.nearlan.yap('durum').then((r) => { receive(r.value); render(); });
