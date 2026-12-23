import { createMods } from './modlar.js';

const root = document.getElementById('kok');
const toast = document.getElementById('bildirim');
let V = null;            // ana süreçten gelen son durum
const form = { name: null, mode: null, code: '' };
const ui = { game: null, version: null, options: {}, backups: null, backupsFor: null, logOpen: false, consent: false, port: '', proto: 'tcp', confirm: null, page: null, busy: new Set() };

// ---- küçük yardımcılar ----
function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) { (el._on ??= {})[k.slice(2)] = v; el.addEventListener(k.slice(2), dispatch); }
    else if (k === 'style') Object.assign(el.style, v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
/** Olay işleyicileri düğmenin üstünde durur; ekran yenilenince düğme aynı kalır, işleyici güncellenir. */
function dispatch(e) { return e.currentTarget.isConnected && e.currentTarget._on?.[e.type]?.(e); }

/** Eski ekranı yenisine dönüştürür: odak, kaydırma ve geçişler bozulmaz. */
function morph(old, now) {
  if (old.nodeType !== now.nodeType || old.nodeName !== now.nodeName || old.dataset?.k !== now.dataset?.k) { old.replaceWith(now); return; }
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
  toast.classList.add('acik');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('acik'), 6000);
}
/** Aynı düğmeye art arda basılsa da işi bir kez yapar. */
async function act(name, arg, key = name) {
  if (ui.busy.has(key)) return undefined;
  ui.busy.add(key);
  render();
  const r = await window.nearlan.yap(name, arg);
  ui.busy.delete(key);
  if ('error' in r) { say(r.error); render(); return undefined; }
  render();
  return r.value ?? true;
}
const btn = (text, onclick, { cls = '', busy, disabled, ...p } = {}) =>
  h('button', { type: 'button', class: cls, onclick, disabled: disabled || (busy && ui.busy.has(busy)), ...p }, text);
const nf = (n, d = 0) => n.toLocaleString('tr-TR', { maximumFractionDigits: d });
const initial = (s) => [...s][0]?.toLocaleUpperCase('tr-TR') ?? '';

const brand = () => h('span.marka', {}, h('img', { src: 'simge.ico', alt: '' }), 'Nearlan');

/** Yakınlık haritası: ölçümden sonra, diğerlerine gecikmesi düşük olan merkeze yaklaşır. */
const radius = (ms) => 7 + 33 * Math.sqrt(Math.min(ms, 150) / 150);
const ownLine = (R) => R.ranking && R.ranking.length === 2 ? R.ranking.map((r) => ({ id: r.id, ms: r.internet?.ms ?? null })) : R.ranking;
function map(members, { ranking = null, hostId = null } = {}) {
  const rings = [10, 50, 150].map((ms) => h('div.halka', { style: { width: `${2 * radius(ms)}%`, height: `${2 * radius(ms)}%` } }, ranking && h('span', {}, ms === 150 ? '150+ ms' : `${ms} ms`)));
  const people = members.map((m, i) => {
    const r = ranking?.find((q) => q.id === m.id);
    const known = r && r.ms !== null;
    // Çok yakın olanlar üst üste binmesin diye en az bir aralık bırakılır; gerçek değer etikette yazar.
    const d = known ? Math.max(radius(r.ms), members.length > 1 ? 15 : 0) : 31;
    const angle = (2 * Math.PI * i) / members.length - Math.PI / 2 + (members.length === 2 ? Math.PI / 2 : 0);
    const cls = [m.ready ? 'hazir' : '', m.online ? '' : 'kopuk', m.id === hostId ? 'sunucu' : ''].join(' ');
    return h('div.kisi', { class: cls, style: { left: `${50 + d * Math.cos(angle)}%`, top: `${50 + d * Math.sin(angle)}%` } },
      h('div.daire', {}, initial(m.name)), h('div.etiket', {}, m.name, known && h('br'), known && h('span.soluk', {}, `${nf(r.ms)} ms`)));
  });
  return h('div.harita', { 'aria-hidden': 'true' }, rings, h('div.orta'), people);
}
const DEMO = [['Ada', 1], ['Kaan', 1], ['Ece', 0], ['Mert', 1], ['Lara', 0]].map(([name, ready], i) => ({ id: String(i), name, ready: Boolean(ready), online: true }));
const DEMO_MS = [8, 60, 130, 45, 110].map((ms, i) => ({ id: String(i), ms }));

// ---- Minecraft modları ----
const mods = createMods({ h, btn, act, say, nf, select, brand, getV: () => V, render: () => render(), goBack: () => { ui.page = null; render(); } });
function openMods() { ui.page = 'modlar'; render(); scrollTo(0, 0); mods.open(); }

// ---- karşılama ----
function welcome() {
  form.name ??= V.settings.name;
  form.mode ??= V.settings.mode;
  const go = (what) => {
    if (!form.name.trim()) { say('Önce adını yaz.'); document.querySelector('[data-k=ad]').focus(); return; }
    act(what, { name: form.name, mode: form.mode, code: form.code }, 'giris');
  };
  const busy = V.joining || ui.busy.has('giris');
  const dl = V.engine.progress !== null;
  return [h('header.ust', {}, brand()), h('div.giris', {},
    h('section.tanit', {},
      map(DEMO, { ranking: DEMO_MS, hostId: '0' }),
      h('h1', {}, 'Uzaktayken de aynı ağda'),
      h('p.soluk', {}, 'Oda aç, kodu gönder. Nearlan sunucuyu kimin açmasının iyi olacağını ölçer ve hepinizi aynı yerel ağda buluşturur.')),
    h('section.kutucuk', {},
      V.notice && h('div.uyari', { role: 'alert' }, V.notice),
      h('label.alan', {}, h('span', {}, 'Adın'),
        h('input', { type: 'text', maxLength: 20, value: form.name, 'data-k': 'ad', placeholder: 'Arkadaşların bunu görecek', oninput: (e) => { form.name = e.target.value; } })),
      h('div.bolum', {}, btn(busy ? 'Hazırlanıyor…' : 'Oda aç', () => go('odaAc'), { cls: 'ana buyuk', disabled: busy, 'data-k': 'odaac' })),
      h('div.bolum', {},
        h('label.alan', {}, h('span', {}, 'Bir odan var mı? Kodu yaz'),
          h('input.kodgir', { type: 'text', maxLength: 30, value: form.code, 'data-k': 'kod', placeholder: 'XXXX-XXXX-XXXX-XXXX', spellcheck: false, autocomplete: 'off',
            oninput: (e) => { form.code = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') go('katil'); } })),
        btn('Odaya katıl', () => go('katil'), { cls: 'buyuk', disabled: busy, 'data-k': 'katil' })),
      dl && h('div.bolum', {}, h('p.kucuk.soluk', {}, `Sanal ağ dosyaları ilk kez indiriliyor (40 MB)… %${V.engine.progress}`), h('progress', { max: 100, value: V.engine.progress })),
      V.engine.error && h('div.uyari.hata', { role: 'alert' }, V.engine.error),
      h('details', { open: ui.modeOpen, ontoggle: (e) => { ui.modeOpen = e.target.open; } },
        h('summary', {}, form.mode === 'tam' ? 'Bağlantı: tam yerel ağ' : 'Bağlantı: basit'),
        h('div.kipler', {},
          modeOption('tam', 'Tam yerel ağ (önerilen)', 'Hamachi gibi geçici bir ağ kartı kurar. Windows bir kez yönetici izni sorar; oda kapanınca kart silinir.'),
          modeOption('basit', 'Basit', 'Yönetici izni istemez. Sunucuya 127.0.0.1 adresiyle bağlanırsın; oyunun yerel ağ listesinde sunucu görünmez.')))),
    h('button.modgiris', { type: 'button', onclick: openMods, 'data-k': 'modlar' },
      h('span.doldur', {}, h('b', {}, 'Minecraft için Modlar'), h('span.soluk', {}, 'Mod ara, kur ve odadaki arkadaşlarınla eşitle. Diğer oyunlarda buna gerek yok.')), h('span', { 'aria-hidden': 'true' }, '→')))];
}
function modeOption(value, title, text) {
  return h('label.kutu', {}, h('input', { type: 'radio', name: 'kip', checked: form.mode === value, 'data-k': 'kip-' + value, onchange: () => { form.mode = value; render(); } }),
    h('span', {}, h('b', {}, title), h('br'), h('span.kucuk.soluk', {}, text)));
}

// ---- oda ----
function memberStatus(m) {
  if (!m.online) return 'Bağlantısı koptu, bekleniyor';
  if (m.net === 'hata') return m.netError ?? 'Sanal ağ kurulamadı';
  if (m.net === 'kuruluyor') return 'Sanal ağa bağlanıyor…';
  const parts = [m.ready ? 'Hazır' : 'Hazır değil'];
  if (m.net === 'hazir' && m.mode === 'basit') parts.push('basit bağlantı');
  if (m.path?.kind === 'aktarici') parts.push('aktarıcı üzerinden');
  return parts.join(' · ');
}

function topbar(S) {
  return h('header.ust', {}, brand(),
    btn(S.code, () => { window.nearlan.yap('kopyala', S.code); say('Kod kopyalandı. Yalnızca arkadaşlarına ver.'); }, { cls: 'kod', 'data-k': 'kopya', title: 'Oda kodunu kopyala' }),
    h('span.kucuk.soluk', {}, 'Kodu kopyalamak için tıkla'), h('div.itici'),
    btn('Minecraft modları', openMods, { cls: 'yazi', 'data-k': 'modlar' }),
    btn(S.owner ? 'Odayı kapat' : 'Odadan ayrıl', () => ask('ayril'), { cls: 'yazi', 'data-k': 'ayril' }));
}
function sidebar(S, R) {
  return h('aside.sahne', {},
    ui.confirm === 'ayril' && h('div.uyari', {}, confirmRow(S.owner ? 'Oda herkes için kapanacak.' : 'Odadan ayrılacaksın.', () => act('ayril'))),
    h('div.panel', {}, map(R.members, { ranking: ownLine(R), hostId: R.hostMemberId }), R.ranking && h('p.kucuk.soluk', {}, R.ranking.length === 2 ? 'Merkeze yakın olanın kendi interneti daha hızlı.' : 'Merkeze yakın olanın diğerlerine gecikmesi düşük.')),
    h('ul.panel.kisiler', {}, R.members.map((m) => h('li', { 'data-k': 'kisi-' + m.id },
      h('span.ad', { title: m.name }, m.name, m.id === S.self ? ' (sen)' : ''),
      S.owner && !m.owner ? btn('Çıkar', () => ask(`cikar-${m.id}`), { cls: 'yazi kucuk', 'data-k': 'cikar-' + m.id, title: `${m.name} odadan çıksın` }) : h('span.kucuk.soluk', {}, m.owner ? 'oda sahibi' : ''),
      ui.confirm === `cikar-${m.id}` ? confirmRow(`${m.name} odadan çıksın mı?`, () => act('cikar', m.id)) : h('span.durum', {}, memberStatus(m))))));
}
function steps(R) {
  const running = !['kapali', 'hata'].includes(R.server.status);
  const now = running ? 4 : R.phase === 'olcum' ? 1 : R.hostMemberId ? 3 : R.ranking ? 2 : 0;
  return h('ol.adimlar', {}, ['Toplan', 'Ölç', 'Kişiyi seç', 'Oyunda sunucuyu aç', 'Oyna'].map((t, i) => h('li', { class: i < now ? 'bitti' : i === now ? 'simdi' : '', 'aria-current': i === now ? 'step' : null }, t)));
}
function ask(key) { ui.confirm = key; render(); }
function confirmRow(text, yes) {
  return h('div.onay', {}, h('p.kucuk', {}, text), h('div.satir', {},
    btn('Evet', () => { ui.confirm = null; yes(); }, { cls: 'ana', 'data-k': 'onay-evet' }), btn('Vazgeç', () => { ui.confirm = null; render(); }, { 'data-k': 'onay-hayir' })));
}

function readyStep(S, R, me) {
  const waiting = R.members.filter((m) => m.online && !m.ready).map((m) => m.name);
  const starting = S.net === 'kuruluyor' || ui.busy.has('hazir');
  let text;
  if (R.members.length < 2) text = 'Kodu arkadaşlarına gönder. En az iki kişi olunca ölçüm yapılabilir.';
  else if (!me?.ready) text = 'Hazır verdiğinde sanal ağa bağlanırsın. Herkes hazır olunca ölçüm kendiliğinden başlar.';
  else if (waiting.length) text = `Beklenen: ${waiting.join(', ')}`;
  else text = 'Herkes hazır.';
  return h('section.adim', { class: me?.ready && R.ranking ? '' : 'one' },
    h('header', {}, h('h2', {}, me?.ready ? 'Hazırsın' : 'Hazır mısın?'),
      me?.ready ? btn('Hazır değilim', () => act('hazir', false), { 'data-k': 'hazir', disabled: R.phase === 'olcum' })
        : btn(starting ? 'Bağlanıyor…' : 'Hazırım', () => act('hazir', true), { cls: 'ana buyuk', disabled: starting, 'data-k': 'hazir' })),
    h('p.soluk', {}, text),
    starting && S.mode === 'tam' && h('p.kucuk.soluk', {}, 'Windows yönetici izni sorarsa “Evet” de. İzin vermezsen basit bağlantıyla devam edilir.'),
    S.fallback && h('div.uyari', {}, 'Yönetici izni verilmediği için basit bağlantı kullanılıyor. Sunucuya 127.0.0.1 adresiyle bağlanacaksın.'),
    S.net === 'hata' && h('div.uyari.hata', { role: 'alert' }, `${S.netError} Yeniden denemek için “Hazırım”a bas.`));
}

function rankingStep(S, R) {
  if (R.phase === 'olcum') {
    return h('section.adim.one', {}, h('header', {}, h('h2', {}, 'Bağlantılar ölçülüyor')),
      h('p.soluk', {}, R.progress?.text ?? ''), h('progress', { max: 100, value: R.progress?.pct ?? 0 }),
      h('p.kucuk.soluk', {}, 'Doğru sonuç için bu sırada indirme yapmayın.'));
  }
  if (!R.ranking) return null;
  const busy = !['kapali', 'hata'].includes(R.server.status);
  const two = R.ranking.length === 2 ? R.ranking[0] : null;
  return h('section.adim', {},
    h('header', {}, h('h2', {}, 'Sunucuyu kim açsın?'), S.owner && btn('Yeniden ölç', () => act('olc'), { busy: 'olc', disabled: busy || R.members.length < 2, 'data-k': 'olc' })),
    h('p.soluk', {}, S.owner ? 'Liste bir öneri; kararı sen verirsin. Seçtiğin kişi sunucuyu oyunun içinden açar.' : R.hostMemberId ? `Oda sahibinin seçimi: ${R.members.find((m) => m.id === R.hostMemberId)?.name ?? ''}.` : 'Kararı oda sahibi verecek.'),
    two && two.ms !== null && h('p.ortak', {}, h('b', {}, `Aranızdaki gecikme ${nf(two.ms)} ms`), ` (±${nf(two.jitter, 1)} ms, kayıp %${nf(two.loss, 1)}). İki kişi arasında tek bir yol olduğu için bu değer ikinizde de aynıdır.`),
    R.rankingStale && h('div.uyari', {}, 'Odadakiler değişti, bu sıralama eski olabilir.'),
    h('ol.sira', {}, R.ranking.map((r) => {
      const chosen = R.hostMemberId === r.id;
      return h('li', { class: chosen ? 'secili' : '' },
        h('span.yer', {}, r.place), h('h3', {}, r.name),
        S.owner ? btn(chosen ? 'Seçildi' : 'Bunu seç', () => act('sunucuSec', chosen ? null : r.id), { cls: chosen ? 'ana' : '', disabled: busy, 'data-k': 'sec-' + r.id }) : chosen ? h('b', {}, 'Seçildi') : h('span'),
        h('p.neden', {}, r.reason),
        h('div.degerler', {},
          h('span', { title: 'Yalnızca bu kişinin kendi internet hattı.' }, 'Kendi interneti ', h('b', {}, r.internet ? `${nf(r.internet.ms)} ms` : 'ölçülemedi'), r.internet && ` ±${nf(r.internet.jitter, 1)} ms, kayıp %${nf(r.internet.loss, 1)}`),
          !two && r.ms !== null && h('span', {}, 'Diğerlerine ortalama ', h('b', {}, `${nf(r.ms)} ms`), ` ±${nf(r.jitter, 1)} ms, kayıp %${nf(r.loss, 1)}`),
          h('span', {}, 'Yükleme ', h('b', {}, r.upload === null ? 'ölçülemedi' : `${nf(r.upload)} Mbps`)),
          !two && r.download ? h('span', { title: 'Arkadaşlarından alabildiği en yüksek hız; gerçek indirme hızı daha yüksek olabilir.' }, 'İndirme en az ', h('b', {}, `${nf(r.download)} Mbps`)) : null,
          r.specNote && h('span', { title: 'Yalnızca bilgi, sıralamayı etkilemez.' }, 'Bilgisayar ', h('b', { class: r.specNote.level === 'zayif' ? 'kotu' : '' }, r.specNote.label))));
    })));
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
  return h('details', { open: ui.recipesOpen, ontoggle: (e) => { ui.recipesOpen = e.target.open; } }, h('summary', { 'data-k': 'tarifler' }, 'Hazır sunucu tarifleri (isteğe bağlı)'),
    h('div.adim', {}, h('header', {}, h('p.soluk.doldur', {}, 'Oyunu buradan seçmen gerekmez. Bunlar, sunucuyu oyunun yerine Nearlan\'ın kurduğu özel durumlar için.'), btn('Tarif klasörü', () => act('klasorAc', { which: 'tarif' }), { cls: 'yazi', 'data-k': 'tarifk' }), btn('Yenile', () => act('tarifYenile'), { cls: 'yazi', 'data-k': 'tarify', title: 'Tarif klasörünü yeniden oku' })),
    h('div.oyunlar', {}, V.recipes.map((r) => btn([h('b', {}, r.name), h('span.kucuk.soluk', {}, r.description)], () => choose(r), { cls: 'oyun' + (R.game?.id === r.id ? ' secili' : ''), disabled: busy, 'data-k': 'oyun-' + r.id, 'aria-pressed': R.game?.id === r.id }))),
    V.recipeErrors.map((e) => h('p.kucuk.kotu', {}, `${e.file}: ${e.message}`)),
    cur && !cur.approved && approval(cur, send),
    cur && cur.approved && (cur.options.length > 0 || cur.versions.length > 1) && h('div.ayarlar', {},
      cur.versions.length > 1 && h('label.alan', {}, h('span', {}, 'Sürüm'), select(cur.versions.map((v) => [v.id, v.name]), ui.version, (v) => { ui.version = v; send(); }, busy, 'surum')),
      cur.options.map((o) => optionField(o, send, busy)))));
}
function approval(r, then) {
  return h('div.uyari', {}, h('p', {}, h('b', {}, `“${r.name}” sonradan eklenmiş bir tarif. `), `Onaylarsan ${r.hosts.join(', ')} adresinden dosya indirip ${r.program} programını çalıştırabilir. Yalnızca güvendiğin birinden aldıysan onayla.`),
    h('div.satir', {}, btn('Güveniyorum, onayla', async () => { if (await act('tarifOnayla', r.sha)) then?.(); }, { busy: 'tarifOnayla', 'data-k': 'tonay' })));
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

const SERVER_TEXT = { hazirlaniyor: 'Hazırlanıyor', basliyor: 'Açılıyor', calisiyor: 'Sunucu açık', duruyor: 'Kapanıyor', koptu: 'Bağlantı koptu', hata: 'Sunucu açılamadı' };
function serverStep(S, R) {
  const { server } = R;
  const host = R.members.find((m) => m.id === (server.memberId ?? R.hostMemberId));
  const running = !['kapali', 'hata'].includes(server.status);
  if (!R.hostMemberId && !running) {
    return server.message ? h('div.uyari', { role: 'alert' }, server.message) : null;
  }
  const recipe = V.recipes.find((r) => r.id === (server.game ?? R.game)?.id);
  const lan = server.game?.options?.program && S.mode === 'tam';
  let title = 'Sunucu';
  const kids = [];
  if (server.status === 'calisiyor') {
    kids.push(h('div.satir.sar', {}, h('h3', { class: 'doldur' }, recipe?.own ? (server.game?.options?.program ? `${server.game.name} odaya açık` : 'Sunucu odaya açık') : `${server.game?.name ?? 'Oyun'} açık`, h('span.soluk', {}, ` · ${host?.name ?? ''}`)), S.isHost || S.owner ? stopButton(recipe?.own) : null));
    if (S.connect?.error) kids.push(h('p.kotu', {}, S.connect.error));
    else if (S.connect) {
      kids.push(h('p', {}, S.connect.address.startsWith('http') ? 'Denemek için adresi tarayıcıda aç:' : S.isHost && recipe?.own ? 'Her şey hazır, oynamaya başlayabilirsin. Arkadaşların şu adrese bağlanır (kendi ekranlarında farklı görünebilir):' : recipe?.own && lan ? 'Aynı oyunu aç ve LAN (yerel ağ) listesine bak. Sunucu orada görünmezse şu adrese bağlan:' : recipe?.own ? 'Oyunda bu adrese bağlan (Minecraft\'ta Çok Oyunculu, Doğrudan Bağlan):' : 'Oyunda sunucu adresi olarak bunu yaz:'),
        h('div.adres', {}, h('code', {}, S.connect.address),
          btn('Kopyala', () => { window.nearlan.yap('kopyala', S.connect.address); say('Adres kopyalandı.'); }, { 'data-k': 'adresk' }),
          S.connect.address.startsWith('http') && btn('Aç', () => act('adresAc'), { cls: 'ana', 'data-k': 'adresa' })),
        S.connect.udp ? h('p.kucuk.soluk', {}, 'Bu sunucu UDP kullanıyor; ulaşılıp ulaşılmadığı ancak oyunda anlaşılır.') : S.connect.reachable === true ? h('p.kucuk.iyi', {}, 'Bu bilgisayardan sunucuya ulaşılıyor.')
          : S.connect.reachable === false ? h('p.kucuk.kotu', {}, 'Sunucuya ulaşılamadı. Biraz bekleyip dene; olmazsa sunucu yeniden açılsın.') : h('p.kucuk.soluk', {}, 'Bağlantı deneniyor…'));
    } else kids.push(h('p.soluk', {}, S.net === 'hazir' ? 'Adres hazırlanıyor…' : 'Bağlanmak için önce “Hazırım”a bas.'));
  } else if (running) {
    kids.push(h('div.satir.sar', {}, h('h3', { class: 'doldur' }, SERVER_TEXT[server.status]), S.isHost && ['hazirlaniyor', 'basliyor'].includes(server.status) ? btn('Vazgeç', () => act('sunucuDur'), { busy: 'sunucuDur', 'data-k': 'vazgec' }) : null),
      h('p.soluk', {}, server.message ?? ''), server.progress ? h('progress', { max: 100, value: server.progress }) : null);
  } else {
    if (server.status === 'hata') kids.push(h('div.uyari.hata', { role: 'alert' }, server.message ?? SERVER_TEXT.hata));
    if (!S.isHost && R.game?.id === 'kendi-sunucum') {
      title = 'Sunucunun açılması bekleniyor';
      kids.push(h('ol.yapilacak', {},
        h('li', {}, h('b', {}, host?.name), ' oyunu açar ve oyunun içinden LAN sunucusu kurar. Nearlan bunu kendiliğinden bulur.'),
        h('li', {}, 'Sunucu açılınca adres burada çıkar. Sen de aynı oyunu açıp katılırsın.')),
      host?.net === 'hazir' ? waitLine(`${host.name} bekleniyor`) : h('p.uyari', {}, `${host?.name} henüz ağa bağlı değil; “Hazırım” demeli.`));
    } else if (!S.isHost) kids.push(h('p', {}, `${host?.name} sunucuyu açacak: ${R.game?.name ?? ''}.`));
    else if (!R.game) kids.push(h('p', {}, S.owner ? 'Sunucuyu sen açacaksın. Önce bir oyun seç.' : 'Sunucuyu sen açacaksın. Oda sahibinin oyunu seçmesi bekleniyor.'));
    else if (!recipe || recipe.sha !== R.game.sha) kids.push(h('div.uyari.hata', {}, `“${R.game.name}” tarifi sende yok ya da farklı. Oda sahibinden aynı tarif dosyasını isteyip tarif klasörüne koy, sonra Yenile'ye bas.`), h('div.satir', {}, btn('Tarif klasörü', () => act('klasorAc', { which: 'tarif' })), btn('Yenile', () => act('tarifYenile'))));
    else if (!recipe.approved) kids.push(approval(recipe));
    else if (recipe.own) { title = 'Sunucuyu sen açacaksın'; kids.push(ownServer(S)); }
    else {
      const free = R.ranking?.find((r) => r.id === S.self)?.specNote;
      kids.push(h('p', {}, h('b', {}, `Sunucuyu sen açacaksın: ${recipe.name}.`), ' Oyun boyunca bilgisayarın ve bu uygulama açık kalmalı.'),
        recipe.ramGb > 0 && free && h('p.kucuk.soluk', {}, `Bu oyun yaklaşık ${recipe.ramGb} GB boş RAM ister. Sende: ${free.label}.`),
        recipe.consent && h('label.kutu', {}, h('input', { type: 'checkbox', checked: ui.consent, 'data-k': 'kosul', onchange: (e) => { ui.consent = e.target.checked; render(); } }),
          h('span', {}, recipe.consent.metin, ' ', btn('Koşulları oku', (e) => { e.preventDefault(); act('kosulAc', recipe.id); }, { cls: 'yazi' }))),
        h('div.satir', {}, btn('Sunucuyu aç', () => act('sunucuAc', { consent: ui.consent }), { cls: 'ana buyuk', busy: 'sunucuAc', disabled: recipe.consent && !ui.consent, 'data-k': 'sac' })));
    }
  }
  return h('section.adim', {}, h('header', {}, h('h2', {}, title)), h('div.sunucu.one', { class: server.status === 'calisiyor' ? 'acik' : '' }, kids), S.isHost && recipe && !recipe.own ? tools(recipe) : null);
}
const waitLine = (text) => h('p.bekle', { role: 'status' }, h('span.nabiz', { 'aria-hidden': 'true' }), text);
function ownServer(S) {
  if (S.net !== 'hazir') return h('p', {}, 'Önce “Hazırım”a bas; sanal ağa bağlanman gerekiyor.');
  const manual = () => act('sunucuAc', { own: { port: Number(ui.port), protokol: ui.proto } });
  return [h('ol.yapilacak', {},
    h('li', {}, 'Oyununu aç ve LAN sunucusu kur. Minecraft\'ta dünyaya gir, Esc, LAN\'a Aç.'),
    h('li', {}, 'Gerisi kendiliğinden: Nearlan sunucuyu bulup yalnızca odadakilere açar.')),
  S.found.length ? h('div.bolum', {}, h('p.soluk', {}, 'Bilgisayarında açık bulunanlar. Oyunun buradaysa odaya aç:'),
    h('ul.bulunan', {}, S.found.map((g) => h('li', { 'data-k': 'bulunan-' + g.program }, h('span.doldur', {}, h('b', {}, g.name), h('span.kucuk.soluk', {}, ` ${g.program}, port ${[...new Set([...g.tcp, ...g.udp])].slice(0, 4).join(', ')}`)),
      btn('Odaya aç', () => act('sunucuAc', { program: g.program }), { cls: 'ana', busy: 'sunucuAc', 'data-k': 'ac-' + g.program })))))
    : waitLine('Oyun sunucusu aranıyor'),
  h('details', { open: ui.manualOpen, ontoggle: (e) => { ui.manualOpen = e.target.open; } }, h('summary', { 'data-k': 'elle' }, 'Bulunamadı mı? Portu elle yaz'),
    h('div.adim', {}, h('div.portsec', {},
      h('label.alan', {}, h('span', {}, 'Port'), h('input', { type: 'text', inputMode: 'numeric', maxLength: 5, value: ui.port, placeholder: '25565', 'data-k': 'port', oninput: (e) => { ui.port = e.target.value.replace(/\D/g, ''); render(); }, onkeydown: (e) => { if (e.key === 'Enter' && ui.port) manual(); } })),
      h('label.alan', {}, h('span', {}, 'Bağlantı türü'), select([['tcp', 'TCP (Minecraft Java)'], ['udp', 'UDP (Minecraft Bedrock, çoğu oyun)'], ['ikisi', 'İkisi de']], ui.proto, (v) => { ui.proto = v; render(); }, false, 'proto'))),
    h('div.satir', {}, btn('Portu odaya aç', manual, { busy: 'sunucuAc', disabled: !ui.port, 'data-k': 'sac' }))))];
}
function stopButton(own) {
  return ui.confirm === 'dur' ? confirmRow(own ? 'Oyun odaya kapanacak, bağlı olanlar düşer. Oyunun kendisi açık kalır.' : 'Sunucu kaydedilip kapanacak. Oyundakiler düşer.', () => act('sunucuDur'))
    : btn(own ? 'Odaya kapat' : 'Sunucuyu durdur', () => { ui.confirm = 'dur'; render(); }, { busy: 'sunucuDur', 'data-k': 'dur' });
}
const REASONS = { elle: 'elle alındı', acilis: 'açılışta', kapanis: 'kapanışta', 'surum-oncesi': 'sürüm değişmeden önce', 'geri-yukleme-oncesi': 'geri yüklemeden önce' };
async function loadBackups(id) { const r = await window.nearlan.yap('yedekler', id); ui.backups = r.value ?? []; ui.backupsFor = id; render(); }
function tools(recipe) {
  const open = V.localServer.status === 'calisiyor';
  return h('div', {},
    h('details', { open: ui.logOpen, ontoggle: (e) => { ui.logOpen = e.target.open; } }, h('summary', { 'data-k': 'gunluk' }, 'Sunucu günlüğü'),
      h('div.gunluk', { tabindex: 0, 'data-scroll': 'gunluk' }, V.localServer.log.length ? V.localServer.log.join('\n') : 'Henüz bir şey yok.')),
    h('details', { open: ui.backupsOpen, ontoggle: (e) => { ui.backupsOpen = e.target.open; if (e.target.open) loadBackups(recipe.id); } }, h('summary', { 'data-k': 'yedekler' }, 'Kayıtlar ve yedekler'),
      h('div.adim', {}, h('p.kucuk.soluk', {}, 'Sunucu her açılıp kapandığında yedek alınır; son 10 otomatik yedek saklanır.'),
        h('div.satir.sar', {}, btn('Şimdi yedekle', async () => { if (await act('yedekAl', recipe.id)) { say('Yedek alındı.'); loadBackups(recipe.id); } }, { busy: 'yedekAl', 'data-k': 'yal' }),
          btn('Yedek klasörü', () => act('klasorAc', { which: 'yedek', id: recipe.id })), btn('Sunucu klasörü', () => act('klasorAc', { which: 'sunucu', id: recipe.id })),
          recipe.mods && btn('Mod klasörü', () => act('klasorAc', { which: 'mod', id: recipe.id }))),
        ui.backupsFor === recipe.id && h('ul.yedekler', {}, (ui.backups ?? []).slice(0, 15).map((b) => h('li', {},
          h('span.doldur', {}, new Date(b.date).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }), h('span.soluk', {}, ` · ${REASONS[b.reason] ?? b.reason}`)),
          ui.confirm === b.name ? confirmRow('Bugünkü kayıt da yedeklenip bu yedeğe dönülecek.', async () => { if (await act('yedekYukle', { id: recipe.id, name: b.name })) { say('Yedek geri yüklendi.'); loadBackups(recipe.id); } })
            : btn('Geri yükle', () => { ui.confirm = b.name; render(); }, { disabled: open, title: open ? 'Önce sunucuyu durdur' : '' })))))));
}

function roomScreen(S) {
  const R = S.room;
  if (S.stage === 'kapaniyor') return [h('header.ust', {}, brand()), h('div.kapanis', {}, h('h2', {}, 'Kapatılıyor…'), h('p.soluk', {}, 'Açık sunucu varsa dünya kaydediliyor, sanal ağ temizleniyor.'))];
  if (!R) return [h('header.ust', {}, brand()), h('div.kapanis', {}, h('h2', {}, 'Bağlanıyor…'))];
  if (S.owner && ui.game === null && R.game) { ui.game = R.game.id; ui.version = R.game.version; ui.options = { ...R.game.options }; }
  const me = R.members.find((m) => m.id === S.self);
  const recent = R.note && Date.now() - R.note.at < 20000;
  return [topbar(S), h('div.oda', {}, sidebar(S, R),
    h('div.akis', {}, h('div.ic', {}, steps(R),
      S.stage === 'koptu' && h('div.uyari.hata', { role: 'alert' }, 'Oda sahibiyle bağlantı koptu, yeniden bağlanılıyor. Açık sunucu çalışmaya devam ediyor.'),
      recent && h('p.soluk', { role: 'status' }, R.note.text),
      mods.notice(S, openMods),
      // Kişi seçilince en çok gereken şey sıradaki iş ya da adres; en üste alınır.
      S.net !== 'hazir' && readyStep(S, R, me),
      R.hostMemberId || !['kapali', 'hata'].includes(R.server.status) || R.server.message ? serverStep(S, R) : null,
      S.net === 'hazir' && !(R.hostMemberId && me?.ready) && readyStep(S, R, me),
      rankingStep(S, R),
      S.net === 'hazir' && R.hostMemberId && me?.ready && readyStep(S, R, me),
      R.ranking ? gameStep(S, R) : null)))];
}

// ---- çizim ----
let lastStep = '';
function render() {
  if (!V) return;
  const log = document.querySelector('[data-scroll]');
  const stick = !log || log.scrollHeight - log.scrollTop - log.clientHeight < 30;
  const next = root.cloneNode(false);
  next.append(...[ui.page === 'modlar' && V.session?.stage !== 'kapaniyor' ? mods.screen() : V.session ? roomScreen(V.session) : welcome()].flat());
  morph(root, next);
  const after = document.querySelector('[data-scroll]');
  if (after && stick) after.scrollTop = after.scrollHeight;
  // Sıradaki iş en üstte çıkar; aşağı kaydırmış olan da görsün.
  const room = V.session?.room, step = room ? `${room.phase}|${room.hostMemberId}|${room.server.status === 'calisiyor'}` : '';
  if (step !== lastStep) { lastStep = step; scrollTo(0, 0); }
}

window.nearlan.durumDinle((v) => {
  const was = V?.session;
  V = v;
  if (was && !v.session) Object.assign(ui, { game: null, confirm: null, consent: false, backups: null, backupsFor: null });
  render();
});
window.nearlan.yap('durum').then((r) => { V = r.value; render(); });
