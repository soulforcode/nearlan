const root = document.getElementById('kok');
const toast = document.getElementById('bildirim');
let V = null;            // ana süreçten gelen son durum
const form = { name: null, mode: null, code: '' };
const ui = { game: null, version: null, options: {}, backups: null, backupsFor: null, logOpen: false, consent: false, confirm: null, busy: new Set() };

// ---- küçük yardımcılar ----
function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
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
  const r = await window.ayniev.yap(name, arg);
  ui.busy.delete(key);
  if ('error' in r) { say(r.error); render(); return undefined; }
  render();
  return r.value ?? true;
}
const btn = (text, onclick, { cls = '', busy, disabled, ...p } = {}) =>
  h('button', { type: 'button', class: cls, onclick, disabled: disabled || (busy && ui.busy.has(busy)), ...p }, text);
const nf = (n, d = 0) => n.toLocaleString('tr-TR', { maximumFractionDigits: d });
const initial = (s) => [...s][0]?.toLocaleUpperCase('tr-TR') ?? '';

function house(members, cls = '') {
  const cells = Array.from({ length: Math.max(8, members.length) }, (_, i) => {
    const m = members[i];
    return h('div.pencere', { class: m ? (m.ready ? 'yanik' : 'dolu') : '' }, m ? initial(m.name) : '');
  });
  return h('div.ev', { class: cls, 'aria-hidden': 'true' }, h('div.cati'), h('div.govde', {}, cells));
}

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
  return h('div.karsilama', {},
    h('section.anlat', {},
      house([{ name: 'A', ready: true }, { name: 'B' }, { name: 'C', ready: true }, {}, {}, { name: 'D', ready: true }].map((m) => (m.name ? { ...m, name: ' ' } : null)), 'genis'),
      h('h1', {}, 'Herkes aynı evdeymiş gibi'),
      h('p.soluk', {}, 'Bir oda aç, kodu arkadaşlarına ver. Uygulama kimin sunucu açmasının iyi olacağını ölçer, sonra hepinizi aynı yerel ağda buluşturur.')),
    h('section.kart', {},
      V.notice && h('div.uyari', { role: 'alert' }, V.notice),
      h('label.alan', {}, h('span', {}, 'Adın'),
        h('input', { type: 'text', maxLength: 20, value: form.name, 'data-k': 'ad', placeholder: 'Arkadaşların bunu görecek', oninput: (e) => { form.name = e.target.value; } })),
      btn(busy ? 'Hazırlanıyor…' : 'Oda aç', () => go('odaAc'), { cls: 'ana buyuk', disabled: busy, 'data-k': 'odaac' }),
      h('div.ayrac', {}, 'ya da'),
      h('label.alan', {}, h('span', {}, 'Oda kodu'),
        h('input.kod', { type: 'text', maxLength: 30, value: form.code, 'data-k': 'kod', placeholder: 'XXXX-XXXX-XXXX-XXXX', spellcheck: false, autocomplete: 'off',
          oninput: (e) => { form.code = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') go('katil'); } })),
      btn('Odaya katıl', () => go('katil'), { cls: 'buyuk', disabled: busy, 'data-k': 'katil' }),
      dl && h('div', {}, h('p.kucuk.soluk', {}, `Sanal ağ dosyaları ilk kez indiriliyor (40 MB)… %${V.engine.progress}`), h('div.cubuk', {}, h('progress', { max: 100, value: V.engine.progress }))),
      V.engine.error && h('div.uyari.hata', { role: 'alert' }, V.engine.error),
      h('details', { open: ui.modeOpen, ontoggle: (e) => { ui.modeOpen = e.target.open; } },
        h('summary', {}, form.mode === 'tam' ? 'Bağlantı: tam yerel ağ' : 'Bağlantı: basit'),
        h('div', { class: 'kipler' },
          modeOption('tam', 'Tam yerel ağ (önerilen)', 'Hamachi gibi geçici bir ağ kartı kurar. Windows bir kez yönetici izni sorar; oda kapanınca kart silinir.'),
          modeOption('basit', 'Basit', 'Yönetici izni istemez. Sunucuya 127.0.0.1 adresiyle bağlanırsın; oyunun yerel ağ listesinde sunucu görünmez.')))));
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

function sidebar(S, R) {
  return h('aside.yan', {},
    house(R.members),
    h('div.odakod', {}, h('span.kucuk.soluk', {}, 'Oda kodu (kopyalamak için tıkla)'),
      btn(S.code, () => { window.ayniev.yap('kopyala', S.code); say('Kod kopyalandı. Yalnızca arkadaşlarına ver.'); }, { 'data-k': 'kopya' })),
    h('ul.kisiler', {}, R.members.map((m) => h('li', { class: m.online ? '' : 'kopuk' },
      h('span.nokta', { class: m.ready ? 'yanik' : '' }),
      h('span.ad', { title: m.name }, m.name, m.id === S.self ? ' (sen)' : ''),
      S.owner && !m.owner ? btn('Çıkar', () => ask(`cikar-${m.id}`, () => act('cikar', m.id)), { cls: 'yazi kucuk', 'data-k': 'cikar-' + m.id, title: `${m.name} odadan çıksın` }) : h('span.kucuk.soluk', {}, m.owner ? 'oda sahibi' : ''),
      ui.confirm === `cikar-${m.id}` ? confirmRow(`${m.name} odadan çıksın mı?`, () => act('cikar', m.id)) : h('span.durum', {}, memberStatus(m))))),
    h('div.itici'),
    ui.confirm === 'ayril'
      ? confirmRow(S.owner ? 'Oda herkes için kapanacak.' : 'Odadan ayrılacaksın.', () => act('ayril'))
      : btn(S.owner ? 'Odayı kapat' : 'Odadan ayrıl', () => { ui.confirm = 'ayril'; render(); }, { 'data-k': 'ayril' }));
}
function ask(key) { ui.confirm = key; render(); }
function confirmRow(text, yes) {
  return h('div.durum', {}, h('p.kucuk', {}, text), h('div.satir', {},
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
  return h('section.adim', {},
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
    return h('section.adim', {}, h('header', {}, h('h2', {}, 'Bağlantılar ölçülüyor')),
      h('p.soluk', {}, R.progress?.text ?? ''), h('div.cubuk', {}, h('progress', { max: 100, value: R.progress?.pct ?? 0 })),
      h('p.kucuk.soluk', {}, 'Doğru sonuç için bu sırada indirme yapmayın.'));
  }
  if (!R.ranking) return null;
  const busy = !['kapali', 'hata'].includes(R.server.status);
  return h('section.adim', {},
    h('header', {}, h('h2', {}, 'Sunucuyu kim açsın?'), S.owner && btn('Yeniden ölç', () => act('olc'), { busy: 'olc', disabled: busy || R.members.length < 2, 'data-k': 'olc' })),
    h('p.soluk', {}, S.owner ? 'Liste bir öneri; kararı sen verirsin.' : 'Kararı oda sahibi verecek.'),
    R.rankingStale && h('div.uyari', {}, 'Odadakiler değişti, bu sıralama eski olabilir.'),
    h('ol.sira', {}, R.ranking.map((r) => {
      const chosen = R.hostMemberId === r.id;
      return h('li', { class: chosen ? 'secili' : '' },
        h('span.yer', {}, r.place), h('h3', {}, r.name),
        S.owner ? btn(chosen ? 'Seçildi' : 'Bunu seç', () => act('sunucuSec', chosen ? null : r.id), { cls: chosen ? 'ana' : '', disabled: busy, 'data-k': 'sec-' + r.id }) : chosen ? h('b', {}, 'Seçildi') : h('span'),
        h('p.neden', {}, r.reason),
        h('div.degerler', {},
          r.ms !== null && h('span', {}, 'Gecikme ', h('b', {}, `${nf(r.ms)} ms`)),
          r.jitter !== null && h('span', {}, 'Dalgalanma ', h('b', {}, `±${nf(r.jitter, 1)} ms`)),
          r.loss !== null && h('span', {}, 'Kayıp ', h('b', {}, `%${nf(r.loss, 1)}`)),
          h('span', {}, 'Yükleme ', h('b', {}, r.upload === null ? 'ölçülemedi' : `${nf(r.upload)} Mbps`)),
          r.download ? h('span', { title: 'Arkadaşlarından alabildiği en yüksek hız; gerçek indirme hızı daha yüksek olabilir.' }, 'İndirme en az ', h('b', {}, `${nf(r.download)} Mbps`)) : null,
          r.specNote && h('span', { title: 'Yalnızca bilgi, sıralamayı etkilemez.' }, 'Bilgisayar ', h('b', { class: r.specNote.level === 'zayif' ? 'kotu' : '' }, r.specNote.label))));
    })));
}

function gameStep(S, R) {
  const busy = !['kapali', 'hata'].includes(R.server.status);
  if (!S.owner) {
    return h('section.adim', {}, h('header', {}, h('h2', {}, 'Oyun')), h('p', { class: R.game ? '' : 'soluk' }, R.game ? R.game.name : 'Oda sahibi henüz oyun seçmedi.'));
  }
  const cur = V.recipes.find((r) => r.id === ui.game);
  const choose = (r) => {
    ui.game = r.id;
    ui.version = r.versions[0].id;
    ui.options = Object.fromEntries(r.options.map((o) => [o.id, o.varsayilan]));
    if (r.approved) send(); else render();
  };
  const send = () => act('oyunSec', { id: ui.game, version: ui.version, options: ui.options });
  return h('section.adim', {},
    h('header', {}, h('h2', {}, 'Ne oynuyoruz?'), btn('Tarif klasörü', () => act('klasorAc', { which: 'tarif' }), { cls: 'yazi', 'data-k': 'tarifk' }), btn('Yenile', () => act('tarifYenile'), { cls: 'yazi', 'data-k': 'tarify' })),
    h('div.oyunlar', {}, V.recipes.map((r) => btn([h('b', {}, r.name), h('span.kucuk.soluk', {}, r.description)], () => choose(r), { cls: 'oyun' + (R.game?.id === r.id ? ' secili' : ''), disabled: busy, 'data-k': 'oyun-' + r.id, 'aria-pressed': R.game?.id === r.id }))),
    V.recipeErrors.map((e) => h('p.kucuk.kotu', {}, `${e.file}: ${e.message}`)),
    cur && !cur.approved && approval(cur, send),
    cur && cur.approved && (cur.options.length > 0 || cur.versions.length > 1) && h('div.ayarlar', {},
      cur.versions.length > 1 && h('label.alan', {}, h('span', {}, 'Sürüm'), select(cur.versions.map((v) => [v.id, v.name]), ui.version, (v) => { ui.version = v; send(); }, busy, 'surum')),
      cur.options.map((o) => optionField(o, send, busy))));
}
function approval(r, then) {
  return h('div.uyari', {}, h('p', {}, h('b', {}, `“${r.name}” sonradan eklenmiş bir tarif. `), `Onaylarsan ${r.hosts.join(', ')} adresinden dosya indirip ${r.program} programını çalıştırabilir. Yalnızca güvendiğin birinden aldıysan onayla.`),
    h('div.satir', { class: 'bosluk' }, btn('Güveniyorum, onayla', async () => { if (await act('tarifOnayla', r.sha)) then?.(); }, { busy: 'tarifOnayla', 'data-k': 'tonay' })));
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
  const kids = [];
  if (server.status === 'calisiyor') {
    kids.push(h('div.satir.sar', {}, h('h3', { class: 'doldur' }, `${server.game?.name ?? 'Oyun'} açık`, h('span.soluk', {}, ` · ${host?.name ?? ''}`)), S.isHost || S.owner ? stopButton() : null));
    if (S.connect?.error) kids.push(h('p.kotu', {}, S.connect.error));
    else if (S.connect) {
      kids.push(h('p', {}, S.connect.address.startsWith('http') ? 'Denemek için adresi tarayıcıda aç:' : 'Oyunda sunucu adresi olarak bunu yaz:'),
        h('div.adres', {}, h('code', {}, S.connect.address),
          btn('Kopyala', () => { window.ayniev.yap('kopyala', S.connect.address); say('Adres kopyalandı.'); }, { 'data-k': 'adresk' }),
          S.connect.address.startsWith('http') && btn('Aç', () => act('adresAc'), { cls: 'ana', 'data-k': 'adresa' })),
        S.connect.reachable === true ? h('p.kucuk.iyi', {}, 'Bu bilgisayardan sunucuya ulaşılıyor.')
          : S.connect.reachable === false ? h('p.kucuk.kotu', {}, 'Sunucuya ulaşılamadı. Biraz bekleyip dene; olmazsa sunucu yeniden açılsın.') : h('p.kucuk.soluk', {}, 'Bağlantı deneniyor…'));
    } else kids.push(h('p.soluk', {}, S.net === 'hazir' ? 'Adres hazırlanıyor…' : 'Bağlanmak için önce “Hazırım”a bas.'));
  } else if (running) {
    kids.push(h('div.satir.sar', {}, h('h3', { class: 'doldur' }, SERVER_TEXT[server.status]), S.isHost && ['hazirlaniyor', 'basliyor'].includes(server.status) ? btn('Vazgeç', () => act('sunucuDur'), { busy: 'sunucuDur', 'data-k': 'vazgec' }) : null),
      h('p.soluk', {}, server.message ?? ''), server.progress ? h('div.cubuk', {}, h('progress', { max: 100, value: server.progress })) : null);
  } else {
    if (server.status === 'hata') kids.push(h('div.uyari.hata', { role: 'alert' }, server.message ?? SERVER_TEXT.hata));
    if (!S.isHost) kids.push(h('p', {}, R.game ? `${host?.name} sunucuyu açacak: ${R.game.name}.` : `${host?.name} seçildi. Şimdi bir oyun seç.`));
    else if (!R.game) kids.push(h('p', {}, S.owner ? 'Sunucuyu sen açacaksın. Önce bir oyun seç.' : 'Sunucuyu sen açacaksın. Oda sahibinin oyunu seçmesi bekleniyor.'));
    else if (!recipe || recipe.sha !== R.game.sha) kids.push(h('div.uyari.hata', {}, `“${R.game.name}” tarifi sende yok ya da farklı. Oda sahibinden aynı tarif dosyasını isteyip tarif klasörüne koy, sonra Yenile'ye bas.`), h('div.satir', {}, btn('Tarif klasörü', () => act('klasorAc', { which: 'tarif' })), btn('Yenile', () => act('tarifYenile'))));
    else if (!recipe.approved) kids.push(approval(recipe));
    else {
      const free = R.ranking?.find((r) => r.id === S.self)?.specNote;
      kids.push(h('p', {}, h('b', {}, `Sunucuyu sen açacaksın: ${recipe.name}.`), ' Oyun boyunca bilgisayarın ve bu uygulama açık kalmalı.'),
        recipe.ramGb > 0 && free && h('p.kucuk.soluk', {}, `Bu oyun yaklaşık ${recipe.ramGb} GB boş RAM ister. Sende: ${free.label}.`),
        recipe.consent && h('label.kutu', {}, h('input', { type: 'checkbox', checked: ui.consent, 'data-k': 'kosul', onchange: (e) => { ui.consent = e.target.checked; render(); } }),
          h('span', {}, recipe.consent.metin, ' ', btn('Koşulları oku', (e) => { e.preventDefault(); act('kosulAc', recipe.id); }, { cls: 'yazi' }))),
        h('div.satir', {}, btn('Sunucuyu aç', () => act('sunucuAc', { consent: ui.consent }), { cls: 'ana buyuk', busy: 'sunucuAc', disabled: recipe.consent && !ui.consent, 'data-k': 'sac' })));
    }
  }
  return h('section.adim', {}, h('header', {}, h('h2', {}, 'Sunucu')), h('div.sunucu', {}, kids), S.isHost && recipe ? tools(recipe) : null);
}
function stopButton() {
  return ui.confirm === 'dur' ? confirmRow('Sunucu kaydedilip kapanacak. Oyundakiler düşer.', () => act('sunucuDur'))
    : btn('Sunucuyu durdur', () => { ui.confirm = 'dur'; render(); }, { busy: 'sunucuDur', 'data-k': 'dur' });
}
const REASONS = { elle: 'elle alındı', acilis: 'açılışta', kapanis: 'kapanışta', 'surum-oncesi': 'sürüm değişmeden önce', 'geri-yukleme-oncesi': 'geri yüklemeden önce' };
async function loadBackups(id) { const r = await window.ayniev.yap('yedekler', id); ui.backups = r.value ?? []; ui.backupsFor = id; render(); }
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
  if (S.stage === 'kapaniyor') return h('div.karsilama', {}, h('section.anlat', {}, h('h1', {}, 'Kapatılıyor…'), h('p.soluk', {}, 'Açık sunucu varsa dünya kaydediliyor, sanal ağ temizleniyor.')));
  if (!R) return h('div.karsilama', {}, h('h1', {}, 'Bağlanıyor…'));
  if (S.owner && ui.game === null && R.game) { ui.game = R.game.id; ui.version = R.game.version; ui.options = { ...R.game.options }; }
  const me = R.members.find((m) => m.id === S.self);
  const recent = R.note && Date.now() - R.note.at < 20000;
  return h('div.oda', {}, sidebar(S, R),
    h('div.icerik', {},
      S.stage === 'koptu' && h('div.uyari.hata', { role: 'alert' }, 'Oda sahibiyle bağlantı koptu, yeniden bağlanılıyor. Açık sunucu çalışmaya devam ediyor.'),
      recent && h('p.soluk', { role: 'status' }, R.note.text),
      // Sunucu açılınca en çok gereken şey adres; en üste alınır.
      ['kapali', 'hata'].includes(R.server.status) || S.net !== 'hazir'
        ? [readyStep(S, R, me), rankingStep(S, R), R.ranking || R.game ? gameStep(S, R) : null, serverStep(S, R)]
        : [serverStep(S, R), rankingStep(S, R), gameStep(S, R), readyStep(S, R, me)]));
}

// ---- çizim ----
function render() {
  if (!V) return;
  // Yazarken odak ve imleç, günlükte kaydırma yeri korunur.
  const act_ = document.activeElement, key = act_?.dataset?.k, sel = act_?.selectionStart !== undefined ? safeSel(act_) : null, typed = act_?.matches?.('input[type=text],input[type=number]') ? act_.value : null;
  const page = scrollY, log = document.querySelector('[data-scroll]'), stick = !log || log.scrollHeight - log.scrollTop - log.clientHeight < 30, logTop = log?.scrollTop ?? 0;
  root.replaceChildren(V.session ? roomScreen(V.session) : welcome());
  const el = key && root.querySelector(`[data-k="${CSS.escape(key)}"]`);
  if (el) { if (typed !== null && el.value !== typed) el.value = typed; el.focus({ preventScroll: true }); if (sel) try { el.setSelectionRange(...sel); } catch { /* sayı alanı */ } }
  scrollTo(0, page);
  const l2 = document.querySelector('[data-scroll]');
  if (l2) l2.scrollTop = stick ? l2.scrollHeight : logTop;
}
function safeSel(e) { try { return e.selectionStart === null ? null : [e.selectionStart, e.selectionEnd]; } catch { return null; } }

window.ayniev.durumDinle((v) => {
  const was = V?.session;
  V = v;
  if (was && !v.session) Object.assign(ui, { game: null, confirm: null, consent: false, backups: null, backupsFor: null });
  render();
});
window.ayniev.yap('durum').then((r) => { V = r.value; render(); });
