// Sunucu Paneli: sunucuyu açan kişi ve onun izin verdikleri için ayrı sayfa. Bilgiler yalnız sayfa açıkken istenir.
import { locale, t, tr } from './i18n.js';
import { icon } from './icons.js';
import { oneDistance } from '../core/distance.js';
import { linkOf } from '../core/live.js';
import { createDistance, flowNames, flowText } from './distance.js';
import { createGames, gameName } from './games.js';
import { createServerLook } from './server-look.js';

const LOOK_MS = 3000, NS = 'http://www.w3.org/2000/svg';
const fresh = () => ({ tab: 'genel', data: null, for: null, error: null, name: null, bag: 'ustunde', sel: null, wiping: false, parts: { esya: true, seviye: true }, text: '', line: '', hover: null, death: 0, rank: 'hafta', kit: null, range: '1000', bossy: false, boss: null });
let quiet = 0; // "Biraz daha bekle" denen donma uyarısı o zamana kadar susar
const st = { on: false, seq: 0, room: null, ...fresh() };

export function createServerPanel({ h, btn, act, say, nf, select, getV, render, bold, confirmRow, ask, confirmed, faces, goBack, map, sizeOf, twoSizes, openPanel, pickItem, openPane, closePane, openMap, mcLook, pageTitle, recapCard }) {
  const press = async (o, key = o.is, done = null) => { const r = await act('spYap', o, 'sp-' + key); if (r) { if (done) say(done); look(); } return r; };
  const levels = () => [['peaceful', t`Barışçıl`], ['easy', t`Kolay`], ['normal', t`Normal`], ['hard', t`Zor`]];
  const modes = () => [['survival', t`Hayatta kalma`], ['creative', t`Yaratıcı`], ['adventure', t`Macera`], ['spectator', t`İzleyici`]];
  const flows = () => Object.entries(flowNames()), chunkBoxes = createDistance({ h });
  const placeOf = (k) => (k === 'end' ? 'End' : 'Nether');
  const dims = () => [t`Dünya`, 'Nether', 'End', t`Başka boyut`];
  const nameOf = (list, k) => list.find(([v]) => v === k)?.[1] ?? null;
  const card = (title, ...kids) => h('section.sp-kart', {}, title && h('h3', {}, title), ...kids);
  const small = (text) => h('span.kucuk.soluk', {}, text);
  /** "3 dk", "2 sa 5 dk" */
  function span(ms) { const m = Math.floor(ms / 60000); return m < 1 ? t`1 dakikadan az` : m < 60 ? t`${m} dk` : m < 1440 ? t`${Math.floor(m / 60)} sa ${m % 60} dk` : t`${Math.floor(m / 1440)} gün`; }
  const ago = (at) => (Date.now() - at < 60000 ? t`az önce` : t`${span(Date.now() - at)} önce`);
  const clock = (at) => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  const when = (at) => new Date(at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });

  // ---- bilgi alma ----
  const P = () => getV().mc.sp;
  async function look() {
    const seq = ++st.seq, want = `${st.tab}|${st.name ?? ''}`;
    clearTimeout(st.timer);
    if (!st.on || st.tab === 'harita') return;
    const r = await window.nearlan.yap('spBak', { tab: st.tab, name: st.tab === 'oyuncular' ? st.name : undefined });
    if (seq !== st.seq || !st.on) return;
    if ('error' in r) st.error = r.error; else { st.error = null; st.data = r.value; st.for = want; st.bossy = r.value.bosses === true; }
    st.timer = setTimeout(look, LOOK_MS);
    if (!document.hidden) render();
  }
  function open() { const { code } = getV().session; if (st.room !== code) Object.assign(st, fresh(), { room: code }); st.on = true; st.data = null; look(); }
  function close() { st.on = false; st.seq++; clearTimeout(st.timer); st.data = null; }
  const go = (tab, more = {}) => { if (tab === 'harita' && mcLook()) { openMap(); return; } Object.assign(st, { tab, data: st.tab === tab ? st.data : null, sel: null, wiping: false, hover: null }, more); render(); look(); };
  /** Listede olmayan ya da kapanan sunucu: sekme kalkar. */
  const button = (onclick, on) => P() && btn([icon('liste'), twoSizes(t`Sunucu Paneli`, t`Panel`)], onclick, { cls: on ? 'yazi simdi' : 'yazi', 'aria-pressed': on, 'data-k': 'spac' });

  // ---- genel ----
  const mood = (tps) => (tps >= 18 ? ['iyi', t`Akıcı`] : tps >= 14 ? ['orta', t`Biraz yavaş`] : ['kotu', t`Laglanıyor`]);
  const tile = (label, value, note, cls = '', bar = null) => h('div', {}, small(label), h('b', { class: cls }, value), small(note ?? ''), bar !== null && h('i.sp-dolu', {}, h('i', { style: { width: `${Math.min(100, Math.max(0, bar))}%` }, class: bar > 92 ? 'dolu' : '' })));
  const s = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
  /** Çizginin kapsadığı dakika: sunucu yeni açıldıysa kısa, en çok 30. */
  const minutes = (d) => Math.min(30, Math.max(5, Math.ceil((d.speeds[0]?.[0] ?? 0) / 300000) * 5));
  const speedCard = (d) => card(t`Sunucu hızı, son ${minutes(d)} dakika`, chart(d));
  /** Hızın yakın geçmişi; üstüne gelinen an okunur. */
  function chart(d) {
    const W = 900, H = 150, wide = minutes(d), span30 = wide * 60000, x = (ago_) => W - (W * Math.min(ago_, span30)) / span30, y = (v) => H - 6 - ((H - 12) * v) / 20, l = d.speeds;
    if (d.noSpeed) return h('p.soluk', {}, t`Bu Minecraft sürümünde sunucu hızı ölçülemiyor.`);
    if (l.length < 2) return h('p.soluk', { role: 'status' }, t`Ölçülüyor, çizgi birazdan başlar.`);
    const parts = [];
    for (const [i, p] of l.entries()) parts.push(`${i && l[i - 1][0] - p[0] < 60000 ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`);
    const now = st.hover === null ? null : l.reduce((a, b) => (Math.abs(b[0] - st.hover) < Math.abs(a[0] - st.hover) ? b : a));
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, ...[0, 10, 20].map((v) => s('line', { x1: 0, x2: W, y1: y(v), y2: y(v), class: 'izgara' })), s('path', { d: parts.join(' '), class: 'cizgi' }), ...(now ? [s('line', { x1: x(now[0]), x2: x(now[0]), y1: 0, y2: H, class: 'imlec' })] : []));
    const low = l.reduce((a, b) => (b[1] < a[1] ? b : a));
    return h('div.sp-grafik', { role: 'img', 'aria-label': t`Sunucu hızı şu an ${nf(l.at(-1)[1], 1)}, gösterilen sürenin en düşüğü ${nf(low[1], 1)}`, onpointermove: (e) => { const r = e.currentTarget.getBoundingClientRect(); st.hover = Math.max(0, (1 - (e.clientX - r.left) / r.width) * span30); render(); }, onpointerleave: () => { st.hover = null; render(); } },
      h('div.sp-olcek', { 'aria-hidden': 'true' }, h('span', {}, '20'), h('span', {}, '10'), h('span', {}, '0')), svg, now && h('div.sp-ipucu', { style: { left: `${Math.min(82, Math.max(8, (100 * x(now[0])) / W))}%` } }, h('b', {}, nf(now[1], 1)), ' ', now[2] !== null && small(`${nf(now[2], 1)} ms`), ' ', small(now[0] < 60000 ? t`şimdi` : t`${span(now[0])} önce`)),
      h('div.sp-zaman', { 'aria-hidden': 'true' }, h('span', {}, t`${wide} dk önce`), h('span', {}, t`${nf(wide / 2, 1)} dk önce`), h('span', {}, t`şimdi`)));
  }
  const head = (p, cls) => faces.of(getV().session.room.members, p.u, p.name, cls);
  const place = (p) => (p.hidden ? t`Yerini gizliyor` : p.pos ? `${dims()[p.d] ?? dims()[3]} · ${p.pos.join(', ')}` : t`Yeri bilinmiyor`);
  const meter = (label, v, max, cls) => h('span.sp-olcum', { title: label }, h('i.sp-dolu', { class: cls }, h('i', { style: { width: `${v === null ? 0 : (100 * Math.min(v, max)) / max}%` } })), h('span', {}, v === null ? '–' : nf(v, 0)));
  function lagAlert(d) {
    if (!d.alert) return null;
    const canFlow = d.owner && d.flow !== 'akici' && !(d.flow === 'ozel' && d.sim <= 5);
    return h('div.uyari', { role: 'alert', 'data-k': 'splag' }, h('p', {}, h('b', {}, t`Sunucu yavaşladı.`), ' ', t`Hızı 20 yerine ${nf(d.alert.tps, 1)}. Sorun internetinizde değil, sunucu işlerine yetişemiyor.`),
      confirmed('spakici') ? confirmRow(t`Sunucu kaydedilip yeniden açılacak. Oyundakiler kısa süre düşer.`, smooth) : h('div.satir.sar', {}, canFlow && btn(t`Akıcı ayara geç`, () => ask('spakici'), { cls: 'ana', 'data-k': 'spakici' }), !(st.on && st.tab === 'performans') && btn(t`Nedenine bak`, () => openPanel('performans'), { 'data-k': 'spneden' })));
  }
  /** Sunucu yanıt vermiyorsa: kapatıp açmaya kişi karar verir. */
  function hungAlert(own) {
    if (Date.now() < quiet) return null;
    return h('div.uyari.hata', { role: 'alert', 'data-k': 'spdondu' }, h('p', {}, h('b', {}, t`Sunucu donmuş olabilir.`), ' ', t`Bir süredir yanıt vermiyor. Bazen kendiliğinden düzelir.`),
      own && (confirmed('spdondu') ? confirmRow(t`Önce kaydedilmeye çalışılır, olmazsa sunucu kapatılıp açılır. Son birkaç dakikada yapılanlar kaybolabilir.`, () => act('mcYeniden')) : h('div.satir.sar', {}, btn(t`Yeniden başlat`, () => ask('spdondu'), { cls: 'ana', busy: 'mcYeniden', 'data-k': 'spdonduac' }), btn(t`Biraz daha bekle`, () => { quiet = Date.now() + 120000; render(); }, { 'data-k': 'spbekle' }))));
  }
  /** Girer girmez düşen oyuncu: sunucuyu açan kişi güvenli yere alır. */
  const rescue = (name) => press({ is: 'kurtar', name }, 'kurtar', t`${name} güvenli yere alındı. Şimdi yeniden girebilir.`);
  const rescueText = (name) => t`${name} yatağının yanına, olmazsa dünyanın doğma noktasına alınacak. Eşyalarına, seviyesine ve yatağına dokunulmaz.`;
  function stuckAlert(stuck, own) {
    return h('div.uyari', { role: 'alert', 'data-k': 'sptakildi' }, h('p', {}, h('b', {}, t`${stuck.name} oyuna giremiyor.`), ' ', t`Girer girmez üst üste düştü. Bir portalın içinde ya da bozuk bir yerde takılmış olabilir.`),
      own && h('p.kucuk', {}, rescueText(stuck.name)), own && h('div.satir.sar', {}, btn(t`Güvenli yere al`, () => rescue(stuck.name), { cls: 'ana', busy: 'sp-kurtar', 'data-k': 'spkurtar' }), btn(t`Yok say`, () => press({ is: 'takilanGizle' }, 'takilan'), { cls: 'yazi', 'data-k': 'sptakilang' })));
  }
  /** Ana ekrandaki donma, takılma ve lag uyarısı. */
  const alertBox = () => { const p = P(); return p?.hung ? hungAlert(p.own) : p?.stuck ? stuckAlert(p.stuck, p.own) : p?.alert ? lagAlert({ alert: p.alert, owner: p.own, flow: getV().mc.flow, sim: getV().mc.chunks?.sim }) : null; };
  const smooth = async () => { if (await act('spYap', { is: 'ayar', value: 'akici' }, 'sp-ayar')) await act('mcYeniden'); };
  const events = { girdi: (e) => t`**${e.name}** oyuna girdi`, cikti: (e) => t`**${e.name}** oyundan çıktı`, oldu: (e) => t`**${e.name}** öldü`, basarim: (e) => t`**${e.name}** başarım kazandı: ${e.text}`, yavas: () => t`Sunucu yavaşladı`, dondu: () => t`Sunucu yanıt vermemeye başladı`, cozuldu: () => t`Sunucu yeniden yanıt veriyor`, paket: (e) => t`**${e.name}** hoş geldin paketini aldı`, hazirlandi: () => t`Haritanın çevresi hazırlandı`, takildi: (e) => t`**${e.name}** girer girmez düşüyor`, kurtarildi: (e) => t`**${e.name}** güvenli yere alındı`, onlem: () => t`Hız düşünce yeni canlı doğması durduruldu`, onlemBitti: () => t`Hız düzeldi, canlılar yeniden doğuyor`, temizlendi: (e) => t`Yerdeki ${e.n} eşya silindi`, kucultuldu: (e) => t`Dünya küçültüldü, ${sizeOf(e.size)} boşaldı`, yenilendi: (e) => t`${placeOf(e.name)} yenilendi`,
    oyunBasladi: (e) => t`${gameName(e.mode)} oyunu başladı`, oyunBitti: (e) => (e.name ? t`${gameName(e.mode)} oyununu kazanan: **${e.name}**` : t`${gameName(e.mode)} oyunu bitti`), sandik: (e) => t`Erzak sandığı düştü: ${`${e.x}, ${e.y}, ${e.z}`}`, sandikAlindi: (e) => t`**${e.name}** erzak sandığına ilk varan oldu` };
  const deathsCard = (d) => d.deaths.length > 0 && card(t`Eşyaları geri ver`, h('ul.sp-liste', {}, d.deaths.map((x) => h('li', { 'data-k': `spol-${x.at}` }, head(x), h('span.doldur', {}, h('b', {}, x.name), h('br'), small(t`${ago(x.at)} öldü, üstünde ${x.n} çeşit eşya vardı`)), giveButton(d, x)))));
  function infoCard(d) {
    const row = (k, x) => x !== null && x !== undefined && x !== '' && h('div', {}, h('dt', {}, k), h('dd', {}, x));
    const day = d.day !== null && d.day !== undefined ? t`${d.day + 1}. gün` : null, hour = d.clock === null || d.clock === undefined ? null : `${String(Math.floor((d.clock / 1000 + 6) % 24)).padStart(2, '0')}:${String(Math.floor(((d.clock % 1000) * 60) / 1000)).padStart(2, '0')}`;
    return card(t`Sunucu bilgileri`, h('dl.sp-bilgi', {}, row('Minecraft', `${d.mc} · ${{ vanilla: t`modsuz`, fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge' }[d.type] ?? d.type}`), row(t`Sunucudaki mod`, d.mods || t`yok`), row(t`Ayar`, `${nameOf(flows(), d.flow)}${d.sim ? ` (${t`${d.sim} chunk çalışır, ${d.viewing} chunk görünür`})` : ''}`),
        row(t`Zorluk`, d.hardcore ? t`Zorlu (hardcore)` : nameOf(levels(), d.level)), row(t`Oyun türü`, nameOf(modes(), d.mode)), row(t`Oyundaki gün ve saat`, [day, hour].filter(Boolean).join(', ')), row(t`Yüklü canlı ve nesne`, d.all === null || d.all === undefined ? null : nf(d.all)), row(t`Yerdeki eşya`, d.items === null || d.items === undefined ? null : nf(d.items)),
        row(t`Hesaplar`, d.online ? t`yalnız orijinal` : t`hesapsızlar da girebilir`), row(t`Ölünce eşyalar`, d.rules.esya === undefined ? null : d.rules.esya ? t`kalıyor` : t`düşüyor`), row(t`Yetkililer`, d.people.filter((p) => p.op).map((p) => p.name).join(', ') || null), row(t`Sonraki kendiliğinden yedek`, d.next ? t`${span(Math.max(0, d.next - Date.now()))} sonra` : t`kapalı`)));
  }
  function overview(d, S) {
    if (mcLook()) return mcOverview(d);
    const v = d.speed, [cls, word] = v ? mood(v.tps) : ['soluk', d.noSpeed ? t`Ölçülemiyor` : t`Ölçülüyor`], n = d.people.length;
    return [d.hung ? hungAlert(d.owner) : [d.stuck && stuckAlert(d.stuck, d.owner), lagAlert(d)],
      h('div.sp-kart.sp-dort', {}, tile(t`Sunucu hızı`, word, v ? `${t`20 üzerinden ${nf(v.tps, 1)}`}${v.ms !== null ? ` · ${t`adım ${nf(v.ms, 1)} ms`}` : ''}` : '', cls),
        tile(t`Oyunda`, n ? t`${n} kişi` : t`Kimse yok`, t`${span(d.up)} açık`),
        tile(t`Bellek`, d.mem ? sizeOf(d.mem) : '…', [t`${d.gb} GB ayrıldı`, d.cpu !== null && d.cpu !== undefined && t`işlemci %${Math.round(d.cpu * 100)}`].filter(Boolean).join(' · '), '', d.mem ? (100 * d.mem) / ((d.gb + 1) * 1024 ** 3) : null),
        tile(t`Dünya`, d.size ? sizeOf(d.size) : '…', d.backup ? t`son yedek ${ago(d.backup)}` : t`henüz yedek yok`)),
      speedCard(d),
      deathsCard(d),
      card(t`Oyundakiler`, n ? h('div.sp-tablo', {}, h('div.sp-bas', { 'aria-hidden': 'true' }, h('span', {}, t`Oyuncu`), h('span', {}, t`Can`), h('span', {}, t`Açlık`), h('span', {}, t`Seviye`), h('span', {}, t`Yeri`), h('span', {}, t`Bağlantı`)),
        d.people.map((p) => { const link = S.live && p.u && p.u !== S.self ? linkOf(S.live, S.self, p.u) : null; return h('button', { type: 'button', onclick: () => go('oyuncular', { name: p.name, bag: 'ustunde', death: 0 }), 'data-k': 'spk-' + p.name }, h('span.sp-kim', {}, head(p), h('span', {}, h('b', {}, p.name), h('br'), small([nameOf(modes(), p.mode), p.op && t`yetkili`].filter(Boolean).join(' · ') || t`Oyunda`))), meter(t`Can`, p.hp, 20, 'can'), meter(t`Açlık`, p.food, 20, 'aclik'), h('span', {}, p.xp ?? '–'), h('span.kucuk', {}, place(p)), h('span.kucuk', {}, p.u === S.self ? t`sen` : link?.[0] ? `${nf(link[0])} ms` : '–')); })) : h('p.soluk', {}, t`Şu an oyunda kimse yok.`)),
      h('div.sp-iki', {}, quick(d), card(t`Son olaylar`, d.events.length ? h('ul.sp-olay', {}, d.events.slice(0, 12).map((e) => h('li', {}, h('span', { title: e.kind === 'oldu' ? e.text : null }, bold(events[e.kind]?.(e) ?? '')), h('span.sp-sag.kucuk.soluk', {}, clock(e.at))))) : h('p.soluk', {}, t`Sunucu açıldığından beri bir şey olmadı.`))),
      infoCard(d)];
  }
  /** Minecraft temasının genel bakışı: tek ince durum satırı, altında oyundakiler ile hız yan yana. */
  function mcOverview(d) {
    const v = d.speed, [cls, word] = v ? mood(v.tps) : ['soluk', d.noSpeed ? t`Ölçülemiyor` : t`Ölçülüyor`], n = d.people.length, { address } = getV().session.connect ?? {}, one = (k, x, title) => h('span', { title }, small(k), ' ', h('b', {}, x));
    const row = (p) => h('li', { 'data-k': 'spk-' + p.name }, head(p), h('span.doldur', {}, h('span.t', {}, p.name), h('br'), small([place(p), nameOf(modes(), p.mode) !== modes()[0][1] && nameOf(modes(), p.mode), p.op && t`yetkili`].filter(Boolean).join(' · '))), p.hp !== null && p.hp !== undefined && h('span.mccan', { title: `${t`Can`} ${nf(p.hp)}/20` }, icon('kalp', 16), h('span.t', {}, `${nf(Math.ceil(p.hp / 2))}/10`)), btn(t`Eşyaları`, () => go('oyuncular', { name: p.name, bag: 'ustunde', death: 0 }), { 'data-k': 'spe2-' + p.name }));
    const { events: list } = d;
    return [d.hung ? hungAlert(d.owner) : [d.stuck && stuckAlert(d.stuck, d.owner), lagAlert(d)],
      h('div.mcserit', {}, h('span', { title: v ? t`20 üzerinden ${nf(v.tps, 1)}` : null }, h('span.kare', { class: cls, 'aria-hidden': 'true' }), h('span.t', {}, word)), one(t`Oyunda`, n ? t`${n} kişi` : t`Kimse yok`, t`${span(d.up)} açık`), one(t`Bellek`, d.mem ? `${nf(d.mem / 1e9, 1)} / ${d.gb} GB` : '…', d.cpu !== null && d.cpu !== undefined ? t`işlemci %${Math.round(d.cpu * 100)}` : null), one(t`Son yedek`, d.backup ? ago(d.backup) : t`henüz yedek yok`), d.size && one(t`Dünya`, sizeOf(d.size)), address && !address.startsWith('http') && one(t`Adres`, address)),
      h('div.sp-iki', {}, card(t`Oyundakiler`, n ? h('ul.sp-liste', {}, d.people.map(row)) : h('p.soluk', {}, t`Şu an oyunda kimse yok.`)),
        h('div.mcyan', {}, speedCard(d), card(t`Son olaylar`, list.length ? h('ul.sp-olay', {}, list.slice(0, 4).map((e) => h('li', {}, h('span', { title: e.kind === 'oldu' ? e.text : null }, bold(events[e.kind]?.(e) ?? '')), h('span.sp-sag.kucuk.soluk', {}, clock(e.at))))) : h('p.soluk', {}, t`Sunucu açıldığından beri bir şey olmadı.`)))),
      deathsCard(d), quick(d), infoCard(d)];
  }
  const giveButton = (d, x) => btn(t`Eşyaları geri ver`, async () => { if (d.people.some((p) => p.name === x.name)) press({ is: 'geriVer', name: x.name, at: x.at }, `ver-${x.at}`, t`Eşyalar ${x.name} kişisine geri verildi.`); else say(t`${x.name} oyuna girince geri verebilirsin.`); }, { cls: 'ana', busy: `sp-ver-${x.at}`, 'data-k': `spver-${x.at}` });
  function quick(d) {
    const send = async () => { const x = st.text.trim(); if (!x) return; if (await press({ is: 'yaz', value: x }, 'yaz')) { st.text = ''; const e = document.querySelector('[data-k=pnyaz]'); if (e) e.value = ''; say(t`Mesaj oyundakilere gönderildi.`); } };
    const b = (text, o, done, sym) => btn([sym && icon(sym, 17), text], () => press(o, `${o.is}-${o.value ?? ''}`, done), { busy: `sp-${o.is}-${o.value ?? ''}`, 'data-k': `pn-${o.is}-${o.value ?? ''}` });
    return card(t`Hızlı işlemler`, h('div.sp-hizli', {}, b(t`Gündüz yap`, { is: 'saat', value: 'day' }, t`Gündüz oldu.`, 'gunes'), b(t`Gece yap`, { is: 'saat', value: 'night' }, t`Gece oldu.`, 'ay'), b(t`Güneşli`, { is: 'hava', value: 'clear' }, t`Hava açılıyor.`), b(t`Yağmurlu`, { is: 'hava', value: 'rain' }, t`Yağmur başlıyor.`),
      d.me && d.people.length > 1 && !confirmed('spherkes') && btn(t`Herkesi yanıma getir`, () => ask('spherkes'), { 'data-k': 'spherkes' }), !confirmed('spyer') && btn(t`Yerdeki eşyaları sil`, () => ask('spyer'), { 'data-k': 'spyer' })),
    confirmed('spherkes') && confirmRow(t`Oyundaki herkes senin yanına ışınlanacak.`, () => press({ is: 'herkes' }, 'herkes', t`Herkes yanına geldi.`)),
    confirmed('spyer') && confirmRow(t`Yere düşmüş bütün eşyalar silinecek, geri gelmez. Ölen birinin eşyaları da buna dâhil.`, () => press({ is: 'yerdekiler' }, 'yerdekiler', t`Yerdeki eşyalar silindi.`)),
    h('div.satir', {}, h('input.doldur', { type: 'text', maxLength: 200, value: st.text, placeholder: t`Oyundakilere mesaj yaz`, 'aria-label': t`Oyundakilere mesaj yaz`, autocomplete: 'off', 'data-k': 'pnyaz', oninput: (e) => { st.text = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) send(); } }), btn(t`Gönder`, send, { cls: 'ana', busy: 'sp-yaz', 'data-k': 'pnyazg' })));
  }

  // ---- oyuncular ----
  const names = new Map(), asked = new Set();
  /** Eşyanın oyundaki adı; kişinin Minecraft'ından okunur, gelene kadar kimliği görünür. */
  function itemName(it) {
    if (it.name) return it.name;
    if (!names.has(it.id) && !asked.has(it.id)) { asked.add(it.id); clearTimeout(st.naming); st.naming = setTimeout(async () => { const ids = [...asked].filter((x) => !names.has(x)), r = await window.nearlan.yap('esyaAd', ids); for (const id of ids) names.set(id, r.value?.[id] ?? null); render(); }, 60); }
    return names.get(it.id) ?? it.id.split(':')[1].split('/').at(-1).split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }
  const cell = (it, key, on, pick) => (it ? h('button.sp-goz', { type: 'button', class: on ? 'secili' : '', title: itemName(it), 'aria-label': t`${itemName(it)}, ${it.n} adet`, 'aria-pressed': on, onclick: pick, 'data-k': `spg-${key}` }, h('canvas', { width: 32, height: 32, 'data-sabit': '', 'data-esya': it.id, 'data-k': `spr-${key}-${it.id}` }), it.n > 1 && h('i', {}, it.n)) : h('span.sp-goz', { 'data-k': `spb-${key}` }));
  function bagGrid(list, where) {
    const at = (slot) => { const it = list.find((x) => x.slot === slot), key = `${where}-${slot}`; return cell(it, key, st.sel === key, () => { st.sel = st.sel === key ? null : key; st.confirmItem = null; render(); }); }, row = (a, n) => Array.from({ length: n }, (_, i) => at(a + i));
    if (where === 'ender') return h('div.sp-gozler', {}, row(0, 27));
    return h('div.sp-env', {}, h('div.sp-zirh', {}, [103, 102, 101, 100, -106].map(at)), h('div.sp-canta', {}, h('div.sp-gozler', {}, row(9, 27)), h('div.sp-gozler', {}, row(0, 9))));
  }
  function itemBar(d, one, list, where) {
    const it = list.find((x) => `${where}-${x.slot}` === st.sel);
    if (!it) return null;
    const item = { id: it.id, n: it.n, name: it.name }, base = { name: one.name, where, slot: it.slot, item }, key = `esya-${st.sel}`, can = d.owner && one.live;
    return h('div.sp-esya', { 'data-k': 'spesya' }, h('span.doldur', {}, h('b', {}, itemName(it)), ' ', small([t`${it.n} adet`, it.dmg ? t`${it.dmg} yıpranmış` : null, it.ench.length ? t`${it.ench.length} büyü` : null, it.id].filter(Boolean).join(' · ')), it.ench.length > 0 && [h('br'), small(it.ench.map(([k, l]) => `${k.split(':').at(-1).replaceAll('_', ' ')} ${l}`).join(', '))]),
      confirmed(key) ? confirmRow(t`Bu eşya ${one.name} kişisinden silinecek, geri gelmez.`, () => { st.sel = null; press({ is: 'sil', ...base }, 'sil', t`Eşya silindi.`); }) : can && [d.me && d.me !== one.name && btn(t`Bana ver`, () => { st.sel = null; press({ is: 'al', ...base }, 'al', t`Eşya sana geçti.`); }, { busy: 'sp-al', 'data-k': 'spal' }), btn(t`Sil`, () => ask(key), { cls: 'yazi sp-tehlike', 'data-k': 'spsil' })]);
  }
  function person(d) {
    const p = d.people.find((x) => x.name === st.name), one = d.one?.name === st.name ? d.one : null;
    if (!st.name) return ranking(d);
    if (!one) return h('p.soluk', { role: 'status' }, t`${st.name} kişisine bakılıyor…`);
    if (one.error) return h('p.soluk', {}, t`${st.name} için kayıt bulunamadı.`);
    const f = p ?? one, deaths = one.deaths ?? [], tab = (k, x) => btn(x, () => { st.bag = k; st.sel = null; render(); }, { cls: st.bag === k ? 'secili' : '', 'aria-pressed': st.bag === k, 'data-k': 'spb-' + k }), death = deaths[st.death] ?? deaths[0];
    const list = st.bag === 'olum' ? death?.items ?? [] : one.bags?.[st.bag] ?? [];
    const parts = [['esya', t`Eşyaları ve ender sandığı`], ['seviye', t`Seviyesi`], ['konum', t`Konumu ve yatağı`], ['basarim', t`Başarımları`]], picked = parts.filter(([k]) => st.parts[k]).map(([k]) => k);
    return h('div.sp-kisi', { 'data-k': 'spkisi-' + st.name },
      h('div.sp-kbas', {}, head({ name: st.name, u: f.u }, 'orta'), h('div.doldur', {}, h('h2', {}, st.name), h('div.sp-can', {}, f.hp !== null && h('span', {}, t`Can`, ' ', h('b', {}, `${nf(f.hp)}/20`)), f.food !== null && h('span', {}, t`Açlık`, ' ', h('b', {}, `${f.food}/20`)), f.xp !== null && h('span', {}, t`Seviye`, ' ', h('b', {}, f.xp)), h('span', {}, place(f)), !one.live && h('span', {}, t`Son oynadığı: ${when(one.at)}`))), f.pos && !f.hidden && f.d < 3 && btn([icon('harita'), t`Haritada göster`], () => { map.show(f.d, f.pos[0], f.pos[2]); go('harita'); }, { 'data-k': 'spharitada' })),
      card(null, h('div.tur.sp-uc', { role: 'group', 'aria-label': t`Eşyalar` }, tab('ustunde', t`Üstündekiler`), tab('ender', t`Ender sandığı`), tab('olum', t`Öldüğünde düşenler`)),
        st.bag === 'olum' ? (death ? [h('div.satir.sar', {}, deaths.length > 1 && select(deaths.map((x, i) => [String(i), when(x.at)]), String(deaths.indexOf(death)), (x) => { st.death = Number(x); st.sel = null; render(); }, false, 'spolum'), h('span.doldur.kucuk.soluk', {}, t`${when(death.at)}. Liste, ölümden en çok yarım dakika önceki hâli.`), death.given ? h('b.kucuk.iyi', {}, t`Geri verildi`) : giveButton(d, { name: st.name, at: death.at })), bagGrid(list, 'ustunde'), !death.given && small(t`Yerdeki eşyalarını toplayabildiyse geri verince iki tane olur.`)] : h('p.soluk', {}, t`Bu sunucuda henüz ölmedi ya da üstünde bir şey yoktu.`))
          : one.bags ? [bagGrid(list, st.bag), itemBar(d, one, list, st.bag), !list.length && small(t`Burada eşya yok.`)] : h('p.soluk', {}, t`Bu Minecraft sürümünde eşyalara bakılamıyor.`)),
      p && h('div.satir.sar', {}, d.me && d.me !== p.name && [btn(t`Yanına git`, () => press({ is: 'git', name: p.name }, 'git', t`${p.name} kişisinin yanına gittin.`), { 'data-k': 'spgit' }), btn(t`Yanıma getir`, () => press({ is: 'getir', name: p.name }, 'getir', t`${p.name} yanına geldi.`), { 'data-k': 'spgetir' })],
        h('label.satir', {}, h('span.kucuk.soluk', {}, t`Oyun türü`), select(modes(), p.mode ?? 'survival', (v) => press({ is: 'kisiTur', name: p.name, value: v }), !p.mode, 'pnt-' + p.name)),
        d.owner && h('label.kutu', {}, h('input', { type: 'checkbox', checked: p.op, 'data-k': 'pno-' + p.name, onchange: (e) => press({ is: 'yetki', name: p.name, value: e.target.checked }) }), h('span', { title: t`Oyunda komut kullanabilir. Yalnızca güvendiğin kişiye ver.` }, t`Yetkili (op)`)),
        !confirmed('at-' + p.name) && btn(t`Sunucudan at`, () => ask('at-' + p.name), { 'data-k': 'pna-' + p.name })),
      p && confirmed('at-' + p.name) && confirmRow(t`${p.name} sunucudan atılsın mı? İsterse yeniden girebilir.`, () => press({ is: 'at', name: p.name }, 'at', t`${p.name} sunucudan atıldı.`)),
      d.owner && (st.wiping ? h('div.uyari.hata', { 'data-k': 'spsilme' }, h('b', {}, t`${st.name} kişisinin nesi silinsin?`), h('div.satir.sar', {}, parts.map(([k, x]) => h('label.satir', {}, h('input', { type: 'checkbox', checked: Boolean(st.parts[k]), 'data-k': 'spp-' + k, onchange: (e) => { st.parts[k] = e.target.checked; render(); } }), x))),
        h('p.kucuk', {}, t`Önce yedeği alınır. 14 gün içinde “Geri getir” ile aynen döner.`, p && [' ', t`${st.name} kısa süre oyundan düşer.`]), h('div.satir', {}, btn(t`Seçilenleri sil`, async () => { if (await press({ is: 'veriSil', name: st.name, parts: picked }, 'veri', t`Veriler silindi. Yedeği 14 gün duruyor.`)) { st.wiping = false; render(); } }, { cls: 'sp-kirmizi', disabled: !picked.length, busy: 'sp-veri', 'data-k': 'spsilonay' }), btn(t`Vazgeç`, () => { st.wiping = false; render(); }, { 'data-k': 'spsilvaz' })))
        : confirmed('spkur') ? confirmRow([rescueText(st.name), p && [' ', t`${st.name} kısa süre oyundan düşer.`]], () => rescue(st.name)) : h('div.satir', {}, btn(t`Güvenli yere al`, () => ask('spkur'), { busy: 'sp-kurtar', title: t`Portalda ya da duvarın içinde takılan oyuncu için.`, 'data-k': 'spkur' }), btn(t`Verilerini sil…`, () => { st.wiping = true; render(); }, { cls: 'yazi sp-tehlike', 'data-k': 'spverisil' }))));
  }
  /** Kimse seçili değilken: kim ne kadar oynadı. */
  function ranking(d) {
    const R = d.ranks, week = st.rank === 'hafta', val = (p) => (week ? p.week : p.all), l = [...(R?.list ?? [])].sort((a, b) => val(b)[0] - val(a)[0] || b.all[0] - a.all[0]).slice(0, 20), tab = (k, x) => btn(x, () => { st.rank = k; render(); }, { cls: st.rank === k ? 'secili' : '', 'aria-pressed': st.rank === k, 'data-k': 'spsira-' + k });
    if (!l.length) return h('div.sp-bos', {}, h('p.soluk', {}, t`Eşyalarını ve yerini görmek için soldan birini seç.`));
    return h('div.sp-kart', { 'data-k': 'spsira' }, h('div.satir.sar', {}, h('h3.doldur', {}, t`Kim ne kadar oynadı?`), h('div.tur.sp-iki2', { role: 'group', 'aria-label': t`Süre` }, tab('hafta', t`Bu hafta`), tab('hepsi', t`Toplam`))),
      h('table.tablo', {}, h('thead', {}, h('tr', {}, [t`Oyuncu`, t`Oyun süresi`, t`Ölüm`, t`Kırılan blok`, t`Öldürülen canlı`].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, l.map((p) => { const [s_, deaths, mined, kills] = val(p); return h('tr', { 'data-k': 'spsr-' + p.name }, h('th', { scope: 'row' }, p.name), h('td', {}, s_ < 60 ? '–' : span(s_ * 1000)), h('td', {}, nf(deaths)), h('td', {}, nf(mined)), h('td', {}, nf(kills))); }))),
      small(week && Date.now() - R.since < 6.5 * 86400000 ? t`${when(R.since)} tarihinden beri sayılıyor.` : t`Eşyalarını ve yerini görmek için soldan birini seç.`));
  }
  function players(d) {
    const one = (p, note) => h('button', { type: 'button', class: st.name === p.name ? 'secili' : '', 'aria-pressed': st.name === p.name, onclick: () => { Object.assign(st, { name: st.name === p.name ? null : p.name, bag: 'ustunde', sel: null, death: 0, wiping: false }); render(); look(); }, 'data-k': 'spo-' + p.name }, head(p), h('span', {}, h('b', {}, p.name), h('br'), small(note)));
    return h('div.sp-oy', {}, h('div.sp-oylist', {}, h('h4', {}, t`Oyunda`), d.people.length ? d.people.map((p) => one(p, place(p))) : h('p.kucuk.soluk', {}, t`Şu an oyunda kimse yok.`), d.known.length > 0 && [h('h4', {}, t`Daha önce oynayanlar`), d.known.map((p) => one(p, ago(p.at)))],
      d.trash.length > 0 && [h('h4', {}, t`Silinen veriler`), d.trash.map((x) => h('div.sp-cop', { 'data-k': 'spcop-' + x.at }, h('span.doldur', {}, h('b', {}, x.name), h('br'), small(ago(x.at))), btn(t`Geri getir`, () => press({ is: 'veriGeri', at: x.at }, 'geri-' + x.at, t`${x.name} kişisinin verileri geri geldi.`), { cls: 'yazi', busy: 'sp-geri-' + x.at, 'data-k': 'spgeri-' + x.at })))]), person(d));
  }

  // ---- performans ----
  const kinds = () => ({ canli: t`canlılar`, komut: t`komutlar`, harita: t`harita yükleme`, makine: t`makineler ve sandıklar`, dogma: t`canlıların doğması`, diger: t`diğer işler` });
  function performance_(d) {
    const L = d.lag, R = L?.report, top = R ? R.kinds.slice(0, 3).filter(([, n]) => n >= 5).map(([k, n]) => `${kinds()[k]} (%${nf(n)})`).join(', ') : '', slow = R && R.tps !== null && R.tps < 18, max = R?.mods[0]?.pct ?? 1;
    return [lagAlert(d), speedCard(d), prevent(d),
      card(t`Neden laglanıyor?`, L?.busy !== null && L?.busy !== undefined ? h('div', { role: 'status' }, h('p.soluk', {}, t`Sunucunun ne yaptığına bakılıyor, yaklaşık 40 saniye sürer. Oyun durmaz.`), h('progress', { max: 100, value: L.busy }))
        : [L?.error && h('p.kotu', {}, L.error === 'ARAC_YOK' ? t`Bu bilgisayardaki Java ölçüm yapamıyor.` : t`Ölçülemedi. Birkaç kişi oynarken yeniden dene.`),
          R ? h('div', {}, h('p', {}, h('b', {}, slow ? t`Sorun internetinizde değil. Sunucu işlerine yetişemiyor.` : t`Sunucu şu an işlerine yetişiyor.`)), h('p.soluk', {}, t`Zamanının çoğu şunlara gidiyor: ${top}.`, R.ms !== null && [' ', t`Bir adım ${nf(R.ms, 1)} ms sürüyor; 50 ms'yi geçince oyun yavaşlar.`]))
            : h('p.soluk', {}, t`Düğmeye basınca sunucunun zamanının hangi işe ve hangi moda gittiği ölçülür.`),
          d.owner && h('div.satir', {}, btn(R ? t`Yeniden ölç` : t`Şimdi ölç`, () => press({ is: 'olc' }, 'olc'), { cls: 'ana', busy: 'sp-olc', 'data-k': 'spolc' }))]),
      R && card(t`Sunucunun zamanını en çok kullanan modlar`, R.mods.length ? h('div.sp-yuk', {}, R.mods.map((m) => h('div', { 'data-k': 'spm-' + m.file }, h('span', {}, m.title), h('div.sp-cubuk', {}, h('i', { style: { width: `${(100 * m.pct) / max}%` } })), h('b', {}, `%${nf(m.pct, 1)}`), d.owner && (m.off ? h('b.kucuk', {}, t`Yeniden açılınca kapalı`) : btn(t`Sunucuda kapat`, () => ask('spmod-' + m.file), { cls: 'yazi', 'data-k': 'spmk-' + m.file })),
        confirmed('spmod-' + m.file) && confirmRow(t`${m.title} sunucu yeniden açılınca yüklenmeyecek. Bu modun dünyadaki blokları, eşyaları ve canlıları kaybolabilir; önce yedek al. İstersen sonra yeniden açarsın.`, () => press({ is: 'modKapat', value: m.file }, 'modKapat', t`${m.title} sunucuda kapatıldı. Yeniden başlatınca geçerli olur.`))))) : h('p.soluk', {}, t`Öne çıkan bir mod yok; zaman oyunun kendi işlerine gidiyor.`)),
      crowds(R),
      L?.closed.length > 0 && card(t`Sunucuda kapattığın modlar`, h('ul.sp-liste', {}, L.closed.map((x) => h('li', { 'data-k': 'spka-' + x.key }, h('span.doldur', {}, x.title), d.owner && btn(t`Yeniden aç`, () => press({ is: 'modKapat', value: x.key }, 'modAc', t`${x.title} bir sonraki açılışta yeniden yüklenecek.`), { 'data-k': 'spma-' + x.key }))))),
      setting(d)];
  }
  /** Yavaşlamadan önce kendiliğinden yapılanlar. */
  function prevent(d) {
    const C = d.care;
    if (!C || !d.owner) return null;
    const one = (k, on, off, title, text, now) => h('label.kutu', {}, h('input', { type: 'checkbox', checked: on, disabled: off, 'data-k': 'spon-' + k, onchange: (e) => press({ is: 'onlem', value: k, on: e.target.checked }, 'onlem') }), h('span', {}, title, h('br'), small(text), now && [h('br'), h('b.kucuk.orta', { role: 'status' }, now)]));
    return card(t`Lag gelmeden önlem`,
      one('dogma', C.dogma, false, t`Hız düşünce yeni canlı doğmasın`, t`Sunucu yavaşlamaya başlayınca canlıların doğması kısa süre durur, düzelince yeniden açılır.`, d.calm !== null && t`Şu an durduruldu.`),
      one('esya', C.esya, !C.can, t`Yerde çok eşya birikince temizle`, C.can ? t`500 eşyayı geçince oyundakilere haber verilir, 1 dakika sonra silinir ve geri gelmez. Ölenlerin düşürdüklerine dokunulmaz.` : t`Bu Minecraft sürümünde yapılamıyor.`, d.sweep !== null && t`${Math.ceil(d.sweep / 1000)} saniye sonra silinecek.`));
  }
  const mobs = new Map();
  function mobName(id) {
    if (!mobs.has(id)) { mobs.set(id, null); window.nearlan.yap('canliAd', [id]).then((r) => { if (r.value?.[id]) { mobs.set(id, r.value[id]); render(); } }); }
    return mobs.get(id) ?? id.split(':')[1].split('_').join(' ');
  }
  /** Çok canlı toplanan yerler; ölçümle birlikte sayılır. */
  const crowds = (R) => R?.spots?.length > 0 && card(t`En kalabalık yerler`, h('ul.sp-liste', {}, R.spots.map((k, i) => h('li', { 'data-k': 'spkal-' + i }, h('span.doldur', {}, t`${k.n} canlı ve eşya`, ' ', small(k.top.map(([id, n]) => `${nf(n)} ${mobName(id)}`).join(', ')), h('br'), small(`${dims()[k.d]} · ${k.x}, ${k.z}`))))),
    h('div.satir', {}, h('span.doldur.kucuk.soluk', {}, t`Bir yerde yüzlerce canlı varsa sayısını azaltmak sunucuyu rahatlatır.`), btn([icon('harita'), t`Haritada göster`], () => { map.mark('hot', R.spots); go('harita'); }, { 'data-k': 'spkalh' })));
  /** Değişiklik yeniden başlatma istiyorsa altında çıkar; yeniden başlatmak yalnız sunucuyu açanın elindedir. */
  const reopen = (d, key, text) => (d.owner && confirmed(key) ? confirmRow(t`Sunucu kaydedilip yeniden açılacak. Oyundakiler kısa süre düşer.`, () => act('mcYeniden')) : h('div.satir', {}, h('span.doldur.kucuk', {}, text), d.owner && btn(t`Şimdi yeniden başlat`, () => ask(key), { busy: 'mcYeniden', 'data-k': key })));
  const signCard = createServerLook({ h, btn, card, press, reopen, say });
  /** Akıcılık ayarı; bu bilgisayarda açılan bütün dünyalarda geçerlidir. */
  function setting(d) {
    if (!d.owner) return null;
    const { flow, own } = getV().mc.prefs, want = flow ?? d.flow, mine = own ?? { sim: d.sim, view: d.viewing }, put = (o) => press({ is: 'ayar', value: 'ozel', own: o }, 'ayar');
    const other = want !== d.flow || (want === 'ozel' && (mine.sim !== d.sim || (!oneDistance(d.mc) && mine.view !== d.viewing)));
    return card(t`Sunucu ayarı`, h('div.tur.sp-dortlu', { role: 'group', 'aria-label': t`Sunucu ayarı` }, flows().map(([k, x]) => btn(x, () => (k === 'ozel' ? put(mine) : press({ is: 'ayar', value: k }, 'ayar')), { cls: want === k ? 'secili' : '', 'aria-pressed': want === k, busy: 'sp-ayar', 'data-k': 'spf-' + k }))),
      h('p.kucuk.soluk', {}, flowText(want), ' ', t`Yeni dünyalar da bu ayarla açılır.`),
      want === 'ozel' && chunkBoxes({ mc: d.mc, own: mine, mods: d.mods, save: put }),
      other && reopen(d, 'spyeni', t`Yeni ayar sunucu yeniden açılınca geçerli olur.`));
  }

  // ---- dünya ayarları, yedekler, erişim, komutlar ----
  const choice = (label, list, value, is) => h('div.pnsatir', {}, h('span', {}, label), h('div.tur', { role: 'group', 'aria-label': label, 'data-n': list.length }, list.map(([v, x]) => btn(x, () => press({ is, value: v }), { cls: value === v ? 'secili' : '', 'aria-pressed': value === v, disabled: value === undefined, busy: 'sp-' + is, 'data-k': `pn-${is}-${v}` }))));
  const once = (label, is, list) => h('div.pnsatir', {}, h('span', {}, label), h('div.satir.sar', {}, list.map(([v, x, done]) => btn(x, () => press({ is, value: v }, `${is}-${v}`, done), { busy: `sp-${is}-${v}`, 'data-k': `pn-${is}-${v}` }))));
  const rule = (d, is, title, text) => d.rules[is] !== undefined && h('label.kutu', {}, h('input', { type: 'checkbox', checked: d.rules[is], 'data-k': 'pn-' + is, onchange: (e) => press({ is, value: e.target.checked }) }), h('span', {}, title, h('br'), small(text)));
  const world = (d) => [card(t`Oyun ayarları`, d.hardcore ? h('p.kucuk.soluk', {}, t`Bu dünya Zorlu (hardcore) türünde; zorluk değiştirilemez.`) : choice(t`Zorluk`, levels(), d.level ?? undefined, 'zorluk'), choice(t`Herkesin oyun türü`, modes(), d.mode ?? undefined, 'tur'),
    once(t`Saat`, 'saat', [['day', t`Gündüz yap`, t`Gündüz oldu.`], ['night', t`Gece yap`, t`Gece oldu.`]]), once(t`Hava`, 'hava', [['clear', t`Güneşli`, t`Hava açılıyor.`], ['rain', t`Yağmurlu`, t`Yağmur başlıyor.`], ['thunder', t`Fırtınalı`, t`Fırtına başlıyor.`]]),
    choice(t`Tab listesi`, [['kapali', t`Kapalı`], ['olum', t`Ölüm sayısı`], ['can', t`Can`]], d.tab, 'tab'), h('p.kucuk.soluk', {}, d.tab === 'can' ? t`Oyunda Tab'a basınca adların yanında görünür. Oyundakilerin canı ilk değiştiğinde yazar.` : t`Oyunda Tab'a basınca adların yanında görünür.`)),
  card(t`Kurallar`, h('div.sp-kurallar', {}, rule(d, 'esya', t`Ölünce eşyalar kalsın`, t`Ölen kişi eşyalarını ve deneyimini kaybetmez.`), rule(d, 'uyku', t`Tek kişi uyuyunca sabah olsun`, t`Kapatırsan gecenin geçmesi için herkesin uyuması gerekir.`),
    rule(d, 'pvp', t`Oyuncular birbirine vurabilsin`, t`Kapatırsan kimse arkadaşına yanlışlıkla zarar veremez.`), rule(d, 'zarar', t`Yaratıklar dünyaya zarar verebilsin`, t`Kapatırsan Creeper patlaması blokları kırmaz; köylüler de ekin toplamaz.`),
    rule(d, 'ates', t`Ateş yayılabilsin`, t`Kapatırsan ateş çevresindeki blokları yakmaz.`), rule(d, 'hayalet', t`Uyumayana Phantom gelsin`, t`Kapatırsan günlerce uyumasan da Phantom saldırmaz.`), rule(d, 'gun', t`Gece ve gündüz ilerlesin`, t`Kapatırsan saat olduğu yerde kalır.`)),
    d.pvpWait && reopen(d, 'spvyeni', t`Birbirine vurma kuralı sunucu yeniden açılınca geçerli olur.`)), setting(d), signCard(d), care(d), kit(d)];
  // ---- bakım ve hoş geldin paketi ----
  const job = (key, title, text, ...kids) => h('div.sp-is', { 'data-k': key }, h('div', {}, h('b', {}, title), small(text)), ...kids);
  function care(d) {
    if (!d.owner) return null;
    const G = d.pre, K = d.shrink, plan = K?.plan, gb = { 1000: 110, 2000: 440, 3000: 990 };
    const why = { calisiyor: t`Hazırlanıyor.`, bekliyor: t`Oyunda kimse kalmayınca sürecek.`, yeniden: t`Bu Minecraft sürümünde sunucu yeniden açılınca başlar.`, disk: t`Diskte yer azaldığı için durdu.`, buyuk: t`Dünya arkadaşlarına gönderilebilecek en büyük boya yaklaştığı için durdu.`, olmuyor: t`Sunucu yanıt vermediği için durdu.` };
    return card(t`Bakım`,
      G && job('sphazir', t`Haritayı önceden hazırla`, t`Oyunda kimse yokken dünyanın çevresi oluşturulur, gezerken takılma azalır.`,
        G.on ? h('div.satir.sar', {}, h('span.doldur.kucuk', { role: 'status' }, why[G.state], G.total > 0 && [' ', t`%${Math.floor((100 * G.done) / G.total)} bitti`]), btn(t`Bırak`, () => press({ is: 'hazirla', value: null }, 'hazirla'), { busy: 'sp-hazirla', 'data-k': 'sphazirdur' }), G.total > 0 && h('progress', { max: G.total, value: G.done }))
          : h('div.satir.sar', {}, select([1000, 2000, 3000].map((r) => [String(r), t`${nf(r)} blok çevresi (en çok ${sizeOf(gb[r] * 1e6)})`]), st.range, (v) => { st.range = v; render(); }, false, 'sphazirne'), btn(t`Başlat`, () => press({ is: 'hazirla', value: Number(st.range) }, 'hazirla'), { busy: 'sp-hazirla', 'data-k': 'sphazirac' }), G.finished && h('span.kucuk.iyi', {}, t`${nf(G.r)} blok hazır`))),
      job('spkucult', t`Dünyayı küçült`, t`Neredeyse hiç durulmamış uzak yerler silinir. Evler, işaretli yerler ve kapıların çevresi kalır; silinen yerler gidilince yeniden oluşur.`,
        !d.snapOk ? h('p.kucuk.soluk', {}, t`Yeni dünyanın ilk yedeği, sunucu ilk kez kapanınca alınır.`) : K?.busy ? h('div.satir', { role: 'status' }, h('span.kucuk', {}, t`Dünyaya bakılıyor… %${K.pct}`), h('progress', { max: 100, value: K.pct }), btn(t`Bırak`, () => press({ is: 'kucultVazgec' }, 'kucult'), { cls: 'yazi', 'data-k': 'spkucultdur' }))
          : plan?.list.length ? (confirmed('spkucult') ? confirmRow(t`Önce dünya yedeklenir, sonra sunucu yeniden açılırken ${plan.list.length} bölge silinir. Oyundakiler kısa süre düşer.`, async () => { if (await act('spYap', { is: 'kucult' }, 'sp-kucult')) await act('mcYeniden'); })
            : h('div.satir.sar', {}, h('span.doldur', {}, t`${sizeOf(plan.size)} yer açılabilir (${plan.list.length} bölge).`), btn(t`Haritada gör`, () => { map.mark('cut', plan.list); go('harita'); }, { 'data-k': 'spkuculth' }), btn(t`Küçült`, () => ask('spkucult'), { cls: 'ana', busy: 'sp-kucult', 'data-k': 'spkucultt' }), btn(t`Vazgeç`, () => press({ is: 'kucultVazgec' }, 'kucult'), { cls: 'yazi', 'data-k': 'spkucultv' })))
            : h('div.satir.sar', {}, plan ? h('span.doldur.kucuk', {}, t`Silinecek boş yer bulunamadı.`) : K?.error && h('span.doldur.kucuk.kotu', {}, t`Dünyaya bakılamadı. Yeniden dene.`), btn(plan ? t`Yeniden bak` : t`Boş yerleri bul`, () => press({ is: 'kucultBak' }, 'kucult'), { busy: 'sp-kucult', 'data-k': 'spkucultb' }))),
      d.places && job('spyenile', t`Nether'ı ya da End'i yenile`, t`Madenler, sandıklar ve kaleler geri gelir; End'de Ender Dragon yeniden doğar. Arazinin şekli aynı kalır, normal dünyaya dokunulmaz.`, places(d)));
  }
  /** Yalnız gidilmiş boyut yenilenebilir. */
  function places(d) {
    const been = ['nether', 'end'].filter((k) => d.places[k] > 0), want = been.find((k) => confirmed('spyenile-' + k));
    if (!d.snapOk) return h('p.kucuk.soluk', {}, t`Yeni dünyanın ilk yedeği, sunucu ilk kez kapanınca alınır.`);
    if (!been.length) return h('p.kucuk.soluk', {}, t`Henüz ikisine de gidilmemiş.`);
    if (want) return confirmRow(t`${placeOf(want)} silinip yeniden oluşturulacak; oradaki evler, sandıklar ve eşyalar da gider. Önce dünya yedeklenir, sonra sunucu yeniden açılır. İçeride olanlar yatağının yanında ya da doğma noktasında uyanır.`, async () => { if (await act('spYap', { is: 'yenile', value: want }, 'sp-yenile')) await act('mcYeniden'); });
    return h('div.satir.sar', {}, been.map((k) => btn(t`${placeOf(k)} yenilensin`, () => ask('spyenile-' + k), { busy: 'sp-yenile', 'data-k': 'spyenile-' + k })));
  }
  /** Değişiklikler hemen kaydedilir. */
  function kit(d) {
    if (!d.owner || !d.kit) return null;
    const items = d.kit, put = (l) => { d.kit = l; press({ is: 'paket', items: l }, 'paket'); };
    const add = (x) => { closePane(); names.set(x.id, x.name); if (!items.some((i) => i.id === x.id)) put([...items, { id: x.id, n: 1 }]); };
    return card(t`Hoş geldin paketi`, h('p.kucuk.soluk', {}, t`Dünyaya ilk kez giren arkadaşına bu eşyalar kendiliğinden verilir. Daha önce oynamış olanlara verilmez.`),
      items.length > 0 && h('ul.sp-liste', {}, items.map((x) => h('li', { 'data-k': 'sppk-' + x.id }, h('canvas.sp-kucuk', { width: 32, height: 32, 'data-sabit': '', 'data-esya': x.id, 'data-k': 'sppr-' + x.id }), h('span.doldur', {}, itemName({ id: x.id })), h('input.sp-adet', { type: 'number', min: 1, max: 640, value: x.n, 'aria-label': t`Adet`, 'data-k': 'sppn-' + x.id, onchange: (e) => { const n = Math.min(640, Math.max(1, Math.round(Number(e.target.value)) || 1)); e.target.value = n; put(items.map((i) => (i.id === x.id ? { id: i.id, n } : i))); } }), btn(t`Çıkar`, () => put(items.filter((i) => i.id !== x.id)), { cls: 'yazi', 'data-k': 'sppc-' + x.id })))),
      items.length < 12 && h('div.satir', {}, btn([icon('arti', 16), t`Eşya ekle`], () => pickItem(add), { 'data-k': 'sppekle' })));
  }
  // ---- boss listesi ----
  const bossNames = new Map();
  function bossName(id) {
    if (!bossNames.has(id)) {
      const ids = st.data.bossMods.flatMap((m) => m.list.map((b) => b.id)).filter((x) => !bossNames.has(x));
      for (const x of ids) bossNames.set(x, null);
      window.nearlan.yap('canliAd', ids).then((r) => { for (const [k, v] of Object.entries(r.value ?? {})) bossNames.set(k, v); render(); });
    }
    return bossNames.get(id) ?? id.split(':')[1].split('_').map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join(' ');
  }
  function bosses(d) {
    const l = d.bossMods, all = l.flatMap((m) => m.list), beaten = all.filter((b) => b.by.length).length;
    if (!l.length) return h('p.soluk', {}, t`Sunucudaki modlarda boss bulunamadı.`);
    return [card(null, h('b', {}, t`${all.length} boss'tan ${beaten} tanesi yenildi`), h('progress', { max: all.length, value: beaten, 'aria-label': t`Yenilen boss'lar` }),
      h('p.kucuk.soluk', {}, t`Son vuruşu yapan oyuncu sayılır. Yeni yenilenler dünya kaydedilince görünür.`)),
    h('div.sp-bosslar', {}, l.map((m) => {
      const n = m.list.filter((b) => b.by.length).length, on = st.boss === m.file;
      return h('section.sp-kart', { 'data-k': 'spb-' + m.file }, h('button.sp-bossmod', { type: 'button', 'aria-expanded': on, 'data-k': 'spba-' + m.file, onclick: () => { st.boss = on ? null : m.file; render(); } }, h('b.doldur', {}, m.title), h('span.kucuk', { class: n === m.list.length ? 'iyi' : 'soluk' }, `${n} / ${m.list.length}`), icon('asagi', 16)),
        on && h('ul.sp-liste', {}, m.list.map((b) => h('li', { 'data-k': 'spbb-' + b.id }, h('span.doldur', {}, bossName(b.id)), b.by.length ? h('span.kucuk.iyi', {}, '✓ ', b.by.map(([who, k]) => (k > 1 ? `${who} (${nf(k)})` : who)).join(', ')) : h('span.kucuk.soluk', {}, t`Yenilmedi`)))));
    }))];
  }
  const whys = () => ({ cikis: t`oyundan çıkınca`, oyunda: t`oyun sırasında`, elle: t`elle alındı`, geri: t`geri dönmeden önce` });
  const backups = (d) => [card(null, h('div.satir.sar', {}, h('p.doldur.soluk', {}, d.early ? t`Yeni dünyanın ilk yedeği, sunucu ilk kez kapanınca alınır.` : d.on ? t`Oyun sürerken yarım saatte bir kendiliğinden yedek alınır.` : t`Bu dünya kendiliğinden yedeklenmiyor. Mod ve dünya bölümünden açabilirsin.`), !d.early && btn(d.backing ? t`Yedekleniyor…` : t`Şimdi yedekle`, () => press({ is: 'yedek' }, 'yedek', t`Yedek alındı.`), { cls: 'ana', busy: 'sp-yedek', disabled: d.backing, 'data-k': 'spyedek' }))),
    d.backups.length > 0 && card(t`Alınan yedekler`, h('ul.sp-liste', {}, d.backups.map((b) => h('li', { 'data-k': 'spy-' + b.at }, h('span.doldur', {}, when(b.at), ' ', small(whys()[b.why] ?? '')), b.ok === true && h('span.kucuk.iyi', { title: t`Yedeğin bütün dosyaları okunup denetlendi.` }, t`sağlam`), b.ok === false && h('span.kucuk.kotu', { title: t`Yedeğin bazı dosyaları okunamıyor.` }, t`bozuk`), h('span.kucuk.soluk', {}, sizeOf(b.size))))), h('p.kucuk.soluk', {}, t`Bir yedeğe dönmek için sunucuyu durdur, sonra Modlar bölümündeki “Dünya yedekleri”ni aç.`))];
  const did = (x) => ({ zorluk: () => t`Zorluğu değiştirdi: ${nameOf(levels(), x.value)}`, tur: () => t`Herkesin oyun türünü değiştirdi: ${nameOf(modes(), x.value)}`, kisiTur: () => t`${x.name} için oyun türünü değiştirdi: ${nameOf(modes(), x.value)}`, at: () => t`${x.name} kişisini sunucudan attı`, yetki: () => (x.value === 'true' ? t`${x.name} kişisine yetki verdi` : t`${x.name} kişisinin yetkisini aldı`),
    esya: () => (x.value === 'true' ? t`Ölünce eşyalar kalsın dedi` : t`Ölünce eşyalar düşsün dedi`), zarar: () => t`Yaratıkların zarar verme kuralını değiştirdi`, gun: () => t`Gece ve gündüz kuralını değiştirdi`, uyku: () => t`Uyku kuralını değiştirdi`, pvp: () => t`Birbirine vurma kuralını değiştirdi`, ates: () => t`Ateşin yayılma kuralını değiştirdi`, hayalet: () => t`Phantom kuralını değiştirdi`, saat: () => (x.value === 'day' ? t`Gündüz yaptı` : t`Gece yaptı`), hava: () => t`Havayı değiştirdi`, yaz: () => t`Oyundakilere yazdı: ${x.value}`, git: () => t`${x.name} kişisinin yanına gitti`, getir: () => t`${x.name} kişisini yanına getirdi`, herkes: () => t`Herkesi yanına getirdi`,
    yerdekiler: () => t`Yerdeki eşyaları sildi`, kurtar: () => t`${x.name} kişisini güvenli yere aldı`, onlem: () => t`Lag önlemlerini değiştirdi`, geriVer: () => t`${x.name} kişisine eşyalarını geri verdi`, sil: () => t`${x.name} kişisinin bir eşyasını sildi`, al: () => t`${x.name} kişisinden bir eşya aldı`, veriSil: () => t`${x.name} kişisinin verilerini sildi`, veriGeri: () => t`${x.name} kişisinin verilerini geri getirdi`, komut: () => t`Komut yazdı: ${x.value}`, erisim: () => (x.value === 'true' ? t`${x.name} kişisine panel erişimi verdi` : t`${x.name} kişisinin panel erişimini kaldırdı`), ayar: () => t`Sunucu ayarını değiştirdi: ${nameOf(flows(), x.value)}`, yedek: () => t`Yedek aldı`, paket: () => t`Hoş geldin paketini değiştirdi`, hazirla: () => t`Haritayı hazırlama ayarını değiştirdi`, kucult: () => t`Dünyayı küçültmeyi onayladı`, yenile: () => t`${placeOf(x.value)} yenilensin dedi`, tab: () => t`Tab listesini değiştirdi`, vitrin: () => t`Sunucunun listedeki yazısını değiştirdi`, simge: () => t`Sunucunun resmini değiştirdi`, oyunAc: () => t`Oyun açtı: ${gameName(x.value)}`, oyunBasla: () => t`Oyunu beklemeden başlattı`, oyunBitir: () => t`Oyunu durdurdu`, sandik: () => t`Erzak sandığı düşürdü`, sandikOto: () => t`Erzak sandığı ayarını değiştirdi`, modKapat: () => t`Sunucudaki bir modu kapattı ya da açtı: ${x.value}` })[x.is]?.() ?? '';
  const access = (d) => [card(t`Kimler girebilsin?`, h('p.kucuk.soluk', {}, d.owner ? t`İşaretlediğin kişide üstte “Sunucu Paneli” görünür. Gündelik işleri yapabilir; eşya ve veri silme, komut yazma, yetki ve erişim verme yalnız sende kalır.` : t`Bu listeyi yalnız sunucuyu açan kişi değiştirebilir.`),
    h('ul.sp-liste', {}, d.members.map((m) => h('li', { 'data-k': 'spe-' + m.id }, head({ name: m.name, u: m.id }), h('b.doldur', {}, m.name), m.on === null ? small(t`Sunucuyu açan kişi, her şeyi yapar`) : h('label.satir', {}, h('input', { type: 'checkbox', checked: m.on, disabled: !d.owner || !m.can, 'data-k': 'spi-' + m.id, onchange: (e) => press({ is: 'erisim', id: m.id, value: e.target.checked }, 'erisim-' + m.id) }), h('span', {}, t`Sunucu Paneline erişebilsin`)))))),
  card(t`Kim ne yaptı`, d.log.length ? h('ul.sp-olay', {}, d.log.map((x) => h('li', {}, h('span', {}, h('b', {}, x.who), ' ', did(x)), h('span.sp-sag.kucuk.soluk', {}, when(x.at))))) : h('p.soluk', {}, t`Henüz bir şey yapılmadı.`))];
  function console_(d) {
    const send = () => { const x = st.line.trim(); if (!x) return; st.line = ''; const e = document.querySelector('[data-k=mckomut]'); if (e) e.value = ''; press({ is: 'komut', value: x }, 'komut' + Date.now()); };
    return [card(null, h('div.gunluk.sp-gunluk', { tabindex: 0, 'data-scroll': 'mcgunluk', 'data-k': 'mcgunluk' }, d.lines.map((l) => (l.startsWith('—') ? tr(l) : l)).join('\n')),
      h('div.satir', {}, h('input.doldur', { type: 'text', maxLength: 300, value: st.line, placeholder: t`Örneğin op OyuncuAdı`, 'aria-label': t`Sunucu komutu`, autocomplete: 'off', spellcheck: false, 'data-k': 'mckomut', oninput: (e) => { st.line = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) send(); } }), btn(t`Gönder`, send, { cls: 'ana', 'data-k': 'mckomutg' })))];
  }

  // ---- sayfa ----
  const games = createGames({ h, btn, press, card, small, head, select, nf, say, render, confirmed, ask, confirmRow });
  const pages = { oyunlar: games, genel: overview, oyuncular: players, performans: performance_, bosslar: bosses, ayarlar: world, yedekler: backups, erisim: access, gunluk: console_ };
  function screen(top, S, chat) {
    const p = P();
    if (!p) return [top ?? pageTitle(t`Sunucu Paneli`), h('div.sp-yok', {}, h('h2', {}, t`Sunucu kapandı`), h('p.soluk', {}, t`Panel, sunucu açılınca yeniden gelir.`), btn(t`Odaya dön`, goBack, { cls: getV().recap ? '' : 'ana', 'data-k': 'spdon' }), recapCard())]; // panelden durduran da özeti görsün
    const menu = [['genel', 'ev', t`Genel`], ['oyuncular', 'kisi', t`Oyuncular`], ['harita', 'harita', t`Harita`], ['oyunlar', 'oyun', t`Oyunlar`], ['performans', 'yardim', t`Performans`], ...(st.bossy ? [['bosslar', 'bayrak', t`Bosslar`]] : []), ['ayarlar', 'dunya', t`Dünya ayarları`], ['yedekler', 'saat', t`Yedekler`], ['erisim', 'yildiz', t`Erişim`], ...(p.own ? [['gunluk', 'liste', t`Komutlar ve günlük`]] : [])];
    const d = st.data && st.for?.startsWith(`${st.tab}|`) ? st.data : null, title = menu.find(([k]) => k === st.tab)?.[2];
    if (mcLook()) {
      const sure = p.own && confirmed('spybas') ? confirmRow(t`Sunucu kaydedilip yeniden açılacak. Oyundakiler kısa süre düşer.`, () => act('mcYeniden')) : p.own && confirmed('spdur') && confirmRow(t`Sunucu kaydedilip kapanacak. Oyundakiler düşer.`, () => act('sunucuDur'));
      return [pageTitle(t`Sunucu Paneli`, btn(t`Kaydet`, () => press({ is: 'kaydet' }, 'kaydet', t`Dünya kaydediliyor.`), { busy: 'sp-kaydet', 'data-k': 'pn-kaydet' }), p.own && btn(t`Yeniden başlat`, () => ask('spybas'), { busy: 'mcYeniden', 'data-k': 'spybas' }), p.own && btn(t`Durdur`, () => ask('spdur'), { cls: 'sp-kirmizi', busy: 'sunucuDur', 'data-k': 'spdur' })),
        h('nav.sekmeler.mcsekme', { 'aria-label': t`Sunucu Paneli` }, menu.filter(([k]) => k !== 'harita').map(([k, , x]) => btn(x, () => go(k), { cls: st.tab === k ? 'secili' : '', 'aria-current': st.tab === k ? 'page' : null, 'data-k': 'spt-' + k }))),
        h('div.sp', { class: chat ? 'sohbetli' : '', 'data-k': 'panel' }, h('div.sp-ic', { 'data-k': 'spic-' + st.tab }, sure && h('div.uyari', {}, sure), d?.blind && small(t`Bu Minecraft sürümünde bazı bilgiler alınamıyor.`),
          st.error && h('p.uyari', { role: 'alert' }, tr(st.error)), d ? pages[st.tab](d, S) : !st.error && h('p.soluk', { role: 'status' }, t`Bilgiler alınıyor…`)), chat)];
    }
    return [top, h('div.sp', { class: chat ? 'sohbetli' : '', 'data-k': 'panel' },
      h('nav.sp-sol', { 'aria-label': t`Sunucu Paneli` }, h('div.sp-durum', {}, h('b', {}, p.world), small(p.own ? t`Sunucu sende açık` : t`Arkadaşının sunucusu`)),
        menu.map(([k, i, x]) => btn([icon(i, 18), x], () => go(k), { cls: st.tab === k ? 'secili' : '', 'aria-current': st.tab === k ? 'page' : null, 'data-k': 'spt-' + k })),
        h('div.sp-alt', {}, btn(t`Şimdi kaydet`, () => press({ is: 'kaydet' }, 'kaydet', t`Dünya kaydediliyor.`), { busy: 'sp-kaydet', 'data-k': 'pn-kaydet' }), p.own && (confirmed('spybas') ? confirmRow(t`Sunucu kaydedilip yeniden açılacak. Oyundakiler kısa süre düşer.`, () => act('mcYeniden')) : btn(t`Sunucuyu yeniden başlat`, () => ask('spybas'), { busy: 'mcYeniden', 'data-k': 'spybas' })), p.own && (confirmed('spdur') ? confirmRow(t`Sunucu kaydedilip kapanacak. Oyundakiler düşer.`, () => act('sunucuDur')) : btn(t`Sunucuyu durdur`, () => ask('spdur'), { busy: 'sunucuDur', 'data-k': 'spdur' })))),
      st.tab === 'harita' ? h('div.sp-harita', {}, map.screen(null, false).filter(Boolean)) : h('div.sp-ic', { 'data-k': 'spic-' + st.tab }, h('header', {}, h('h2', {}, title), d?.blind && small(t`Bu Minecraft sürümünde bazı bilgiler alınamıyor.`)),
        st.error && h('p.uyari', { role: 'alert' }, tr(st.error)), d ? pages[st.tab](d, S) : !st.error && h('p.soluk', { role: 'status' }, t`Bilgiler alınıyor…`)), chat)];
  }
  // ---- eşya resimleri ----
  const pics = new Map();
  function after() {
    for (const c of document.querySelectorAll('canvas[data-esya]')) {
      if (c._for === c.dataset.esya) continue;
      const id = c._for = c.dataset.esya;
      if (!pics.has(id)) pics.set(id, window.nearlan.yap('esyaResim', id).then((r) => (r.value ? createImageBitmap(new Blob([r.value])) : null)).catch(() => null));
      pics.get(id).then((b) => {
        if (c._for !== id) return;
        const g = c.getContext('2d');
        g.imageSmoothingEnabled = false;
        g.clearRect(0, 0, 32, 32);
        if (b) { const w = b.width; g.drawImage(b, 0, 0, w, Math.min(w, b.height), 0, 0, 32, 32); return; } // hareketli resmin yalnız ilk karesi
        // Resmi bulunamayan eşya: adının baş harfleri
        g.fillStyle = getComputedStyle(c).color;
        g.font = '600 13px "Segoe UI"';
        g.textAlign = 'center';
        g.fillText(id.split(':')[1].split(/[_/]/).map((x) => x[0]).join('').slice(0, 3).toUpperCase(), 16, 21);
      });
    }
  }
  return { screen, open, close, button, after, go, alertBox, get on() { return st.on; }, get tab() { return st.tab; } };
}
