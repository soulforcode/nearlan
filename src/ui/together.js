// Arkadaşlar, davetler, sohbet, canlı bağlantı ve Minecraft dünya devri ekran parçaları.
import { locale, t, tr } from './i18n.js';
import { diagnose, grade, linkOf } from '../core/live.js';
import { icon } from './icons.js';

const RISKY = /\.(exe|msi|msix|appx|bat|cmd|com|scr|pif|ps1|psm1|vbs|vbe|js|jse|wsf|hta|jar|lnk|url|reg|dll|cpl|iso|img|vhdx?)$/i;
const LOADERS = { fabric: 'Fabric', neoforge: 'NeoForge', forge: 'Forge' };
const st = { chat: false, text: '', seen: 0, room: null, world: '', opened: false, ask: null };

export function createTogether({ h, btn, act, say, nf, select, bold, getV, render, confirmRow, ask, confirmed, joinLink, openTime, findMod, isBusy, faces, pictures, lookCard }) {
  const size = (b) => (b >= 1e9 ? `${nf(b / 1e9, 1)} GB` : b >= 1e6 ? `${nf(b / 1e6, b < 1e7 ? 1 : 0)} MB` : `${nf(Math.max(1, b / 1e3))} KB`);
  const modern = (S) => S.room?.level >= 5;
  /** Oda giriş izni istiyorsa davet etmek de oda sahibinin verdiği bir izindir. */
  const mayInvite = (S) => S.owner || !S.room.askJoin || Boolean(S.room.members.find((m) => m.id === S.self)?.may?.invite);

  // ---- üstte çıkan davet ve istekler ----
  /** quiet: davet linkini rehberin son adımı kendisi gösterir. */
  function banners(quiet) {
    const V = getV(), F = V.friends, link = V.link && !quiet && !V.asking, asks = V.session?.room?.asks ?? [];
    if (!link && !asks.length && !F?.invites.length && !F?.requests.length) return null;
    return h('div.davetler', { role: 'alert', 'data-k': 'davetler' },
      asks.map((x) => h('div.davet', { 'data-k': 'giris-' + x.id }, faces.head(x), h('p.doldur', {}, bold(t`**${x.name}** odaya girmek istiyor.`)),
        btn(t`Kabul et`, () => act('izinYanit', { id: x.id, yes: true }), { cls: 'ana', 'data-k': 'giris-evet' }), btn(t`Reddet`, () => act('izinYanit', { id: x.id, yes: false }), { cls: 'yazi', 'data-k': 'giris-hayir' }))),
      link && h('div.davet', { 'data-k': 'link' }, h('p.doldur', {}, t`Bir davet linki açtın. Odaya katılmak ister misin?`, V.session && [' ', h('span.kucuk.soluk', {}, t`Katılmak için önce bu odadan ayrıl.`)]),
        !V.session && btn(V.joining ? t`Bağlanıyor…` : t`Giriş izni iste`, joinLink, { cls: 'ana', busy: 'giris', disabled: V.joining, 'data-k': 'link-katil' }), btn(t`Yok say`, () => act('linkSil'), { cls: 'yazi', 'data-k': 'link-sil' })),
      F?.requests.map((r) => h('div.davet', { 'data-k': 'istek-' + r.id }, h('p.doldur', {}, bold(t`**${r.name}** seni arkadaş eklemek istiyor.`)),
        btn(t`Kabul et`, () => act('arkadasYanit', { id: r.id, yes: true }), { cls: 'ana', 'data-k': 'istek-evet' }), btn(t`Yok say`, () => act('arkadasYanit', { id: r.id, yes: false }), { cls: 'yazi', 'data-k': 'istek-hayir' }))),
      F?.invites.map((i) => h('div.davet', { 'data-k': 'davet-' + i.id }, h('p.doldur', {}, bold(t`**${i.name}** seni odasına çağırıyor.`), V.session && [' ', h('span.kucuk.soluk', {}, t`Katılmak için önce bu odadan ayrıl.`)]),
        !V.session && btn(V.joining ? t`Bağlanıyor…` : t`Katıl`, () => act('davetKabul', i.id, 'giris'), { cls: 'ana', busy: 'giris', disabled: V.joining, 'data-k': 'davet-katil' }), btn(t`Yok say`, () => act('davetSil', i.id), { cls: 'yazi', 'data-k': 'davet-sil' }))));
  }

  // ---- arkadaş listesi ----
  function friendList(S, cls) {
    const F = getV().friends;
    if (!F?.list.length) return null;
    const here = new Set(S?.room?.members.map((m) => m.peer).filter(Boolean));
    return h('section', { class: cls, 'data-k': 'arkadaslar' }, h('h3', {}, t`Arkadaşların`),
      h('ul.arkadaslar', {}, F.list.map((f) => h('li', { 'data-k': 'ark-' + f.id },
        h('span.nokta', { class: f.online ? 'iyi' : '', 'aria-hidden': 'true' }),
        h('span.doldur', {}, h('b', {}, f.name), h('span.kucuk.soluk', {}, here.has(f.id) ? t`bu odada` : f.online ? (f.inRoom ? t`çevrim içi, bir odada` : t`çevrim içi`) : t`çevrim dışı`)),
        S && mayInvite(S) && f.online && !here.has(f.id) && btn(t`Davet et`, async () => { if (await act('davetEt', f.id, 'davet-' + f.id)) say(t`${f.name} davet edildi.`); }, { busy: 'davet-' + f.id, 'data-k': 'cagir-' + f.id }),
        !S && btn('✕', () => ask('arksil-' + f.id), { cls: 'yazi kucuk', title: t`${f.name} listenden çıksın`, 'aria-label': t`${f.name} listenden çıksın`, 'data-k': 'arksil-' + f.id }),
        confirmed('arksil-' + f.id) && confirmRow(t`${f.name} listenden çıksın mı? Sen de onun listesinden çıkarsın.`, () => act('arkadasSil', f.id))))));
  }
  /** Odadaki kişinin yanındaki "arkadaş ekle". */
  function addFriend(S, m) {
    const F = getV().friends;
    if (!F || !m.peer || m.id === S.self || !m.online || F.list.some((f) => f.id === m.peer) || F.requests.some((r) => r.id === m.peer)) return null;
    const asked = F.asked.includes(m.peer);
    return btn(asked ? t`İstek gitti` : t`Arkadaş ekle`, async () => { if (await act('arkadasEkle', m.peer, 'ark-' + m.peer)) say(t`${m.name} kabul edince arkadaş listene girecek.`); }, { cls: 'yazi kucuk', disabled: asked, busy: 'ark-' + m.peer, 'data-k': 'arkekle-' + m.id });
  }

  // ---- sohbet ----
  function unread(S) {
    if (st.room !== S.code) Object.assign(st, { room: S.code, seen: 0, text: '', chat: false, opened: false, ask: null });
    const last = S.chat.at(-1)?.no ?? 0;
    if (st.chat) st.seen = last;
    return S.chat.filter((c) => c.no > st.seen && c.by !== S.self).length;
  }
  function chatButton(S) {
    if (!modern(S)) return null;
    const n = unread(S);
    return btn([icon('sohbet'), t`Sohbet`, n > 0 && h('span.sayac', {}, n > 99 ? '99+' : String(n))], () => { st.chat = !st.chat; render(); if (st.chat) document.querySelector('[data-k=mesaj]')?.focus(); }, { cls: 'yazi', 'aria-pressed': st.chat, 'data-k': 'sohbet' });
  }
  /** Minecraft temasında sohbet düğmesi soldaki menüdedir. */
  const chatInfo = (S) => ({ can: modern(S), n: modern(S) ? unread(S) : 0, open: st.chat });
  function openChat(on) { st.chat = on; render(); if (on) document.querySelector('[data-k=mesaj]')?.focus(); }
  function send() { const x = st.text.trim(); if (!x) return; st.text = ''; const e = document.querySelector('[data-k=mesaj]'); if (e) e.value = ''; act('sohbet', x, 'sohbet-' + Date.now()); }
  function fileRow(S, c) {
    const f = c.file, j = S.files[f.id], mine = c.by === S.self, from = S.room.members.find((m) => m.id === c.by);
    const there = mine ? S.mine.includes(f.id) : Boolean(from?.online);
    return h('div.dosya', {}, h('b', {}, f.name), h('span.kucuk.soluk', {}, size(f.size)),
      !mine && RISKY.test(f.name) && h('span.kucuk.kotu', {}, t`Bu dosya program çalıştırabilir. Yalnızca gönderene güveniyorsan aç.`),
      j?.state === 'iniyor' ? h('div.satir', {}, h('progress', { max: 100, value: j.pct }), btn(t`Vazgeç`, () => act('dosyaIptal', f.id), { cls: 'yazi kucuk', 'data-k': 'iptal-' + f.id }))
        : j?.state === 'bitti' ? btn(t`Klasörde göster`, () => act('dosyaGoster', f.id), { cls: 'kucuk', 'data-k': 'goster-' + f.id })
          : mine ? h('span.kucuk.soluk', {}, there ? t`Sen odadayken indirilebilir.` : t`Artık paylaşılmıyor.`)
            : there ? btn(j?.state === 'hata' ? t`Yeniden dene` : t`İndir`, () => act('dosyaAl', f.id, 'al-' + f.id), { cls: 'ana kucuk', 'data-k': 'al-' + f.id }) : h('span.kucuk.soluk', {}, t`Gönderen odada değil.`));
  }
  // ---- sohbette CurseForge modları ----
  /** Gönderenin düğmesi: yalnızca CurseForge'dan eklenmiş açık mod varsa. */
  function sendMods(S) {
    const V = getV(), n = V.mods.hand.filter((x) => x.on).length;
    if (S.room.kind !== 'minecraft' || !n) return null;
    if (confirmed('cfgonder')) return h('div.cfsor', { 'data-k': 'cfsor' }, confirmRow(t`${n} mod odaya gönderilecek. Bazı mod yapımcıları dosyalarının başkasına verilmesine izin vermez; emin değilsen gönderme.`, () => act('cfGonder')));
    return btn([icon('mod', 16), isBusy('cfGonder') ? t`Hazırlanıyor…` : t`CurseForge modlarını gönder (${n})`], () => ask('cfgonder'), { cls: 'cfgonder', busy: 'cfGonder', 'data-k': 'cfgonder' });
  }
  function modCard(S, c) {
    const { list, mc, type } = c.mods, key = list[0].id, V = getV(), M = V.mods, j = S.modCards?.[key], mine = c.by === S.self, from = S.room.members.find((m) => m.id === c.by);
    const there = mine ? S.mine.includes(key) : Boolean(from?.online), want = `${LOADERS[type]} ${mc}`, have = `${LOADERS[M.type]} ${M.mc ?? ''}`.trim();
    const state = (m) => j?.rows[m.id]?.state, done = !mine && list.every((m) => ['var', 'eklendi', 'uymaz'].includes(state(m))), some = (s) => list.some((m) => state(m) === s);
    // Hiç modu olmayanın sürümü kendiliğinden ayarlanır, ona söylenmez.
    const other = !mine && !done && !j?.running && !some('uymaz') && want !== have && (M.mods.length > 0 || M.hand.length > 0 || M.pack);
    const right = (m) => { const r = j?.rows[m.id];
      return !r ? h('span.kucuk.soluk', {}, j?.running ? t`Sırada` : size(m.size))
        : r.state === 'iniyor' ? [h('span.kucuk.soluk', {}, t`%${nf(r.pct)}`), h('progress', { max: 100, value: r.pct, 'aria-label': m.title })]
          : r.state === 'ekleniyor' ? h('span.kucuk.soluk', {}, t`Ekleniyor…`) : r.state === 'eklendi' ? h('span.kucuk.iyi', {}, t`Eklendi`)
            : r.state === 'var' ? h('span.kucuk.soluk', {}, t`Sende var`) : r.state === 'uymaz' ? h('span.kucuk.kotu', {}, t`Uymuyor`) : h('span.kucuk.kotu', {}, t`Olmadı`); };
    return h('div.dosya.cfkart', {}, h('div', {}, h('b', {}, t`CurseForge modları (${list.length})`), h('p.kucuk.soluk', {}, `${want} · ${size(list.reduce((n, m) => n + m.size, 0))}`)),
      h('ul', {}, list.map((m) => h('li', { 'data-k': 'cf-' + m.id }, h('b', { title: m.file }, m.title), right(m)))),
      some('uymaz') && !j.running && h('p.kucuk', {}, t`Uymayanlar eklenmedi. Sende ${have} seçili.`),
      !j?.running && j?.needs.length > 0 && h('div.satir.sar', {}, h('span.kucuk', {}, t`Bunlar da gerekli, yoksa oyun açılmaz:`), j.needs.map((x) => btn([icon('ara', 14), x], () => findMod(x.replace(/[-_]+/g, ' ')), { cls: 'kucuk', 'data-k': `cfgerek-${x}` }))),
      j?.running ? btn(t`Vazgeç`, () => act('cfIptal', key), { 'data-k': 'cfiptal-' + c.no })
        : done ? (some('eklendi') && h('p.kucuk.soluk', {}, t`Minecraft açıksa kapatıp yeniden başlat.`))
          : mine ? h('span.kucuk.soluk', {}, there ? t`Sen odadayken indirilebilir.` : t`Artık paylaşılmıyor.`)
            : !there ? h('span.kucuk.soluk', {}, t`Gönderen odada değil.`)
              : [other && h('p.kucuk', {}, t`Bunlar ${want} için, sende ${have} seçili. Uymayanlar eklenmez.`), h('p.kucuk.soluk', {}, t`Modlar bilgisayarında program gibi çalışır. Yalnızca gönderene güveniyorsan ekle.`),
                btn(some('hata') ? t`Yeniden dene` : t`Hepsini indir ve ekle`, () => act('cfAl', c.no, 'cfal-' + c.no), { cls: 'ana', busy: 'cfal-' + c.no, 'data-k': 'cfal-' + c.no })]);
  }
  function chatPanel(S) {
    if (!modern(S) || !st.chat) return null;
    const time = (at) => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
    return h('aside.sohbet', { 'data-k': 'sohbetp', 'aria-label': t`Sohbet` },
      h('header', {}, h('h3.doldur', {}, t`Sohbet`), btn('✕', () => { st.chat = false; render(); }, { cls: 'yazi', 'aria-label': t`Sohbeti kapat`, 'data-k': 'sohbetkapat' })),
      h('div.mesajlar', { 'data-scroll': 'sohbet', tabindex: 0, role: 'log' }, S.chat.length ? S.chat.map((c, i) => {
        const same = S.chat[i - 1]?.by === c.by && c.at - S.chat[i - 1].at < 180000;
        return h('div.mesaj', { class: c.by === S.self ? 'benim' : '', 'data-k': 'm' + c.no }, !same && h('span.kucuk.soluk.kimden', {}, c.by !== S.self && faces.of(S.room.members, c.by, c.name), h('span', {}, c.by === S.self ? t`sen` : c.name, ' · ', time(c.at))), c.mods ? modCard(S, c) : c.look ? lookCard(S, c) : c.file ? pictures().row(S, c) ?? fileRow(S, c) : h('p', {}, c.text));
      }) : h('p.soluk.kucuk', {}, t`Henüz mesaj yok. Buradan yazışabilir, dünya, mod ya da ekran görüntüsü gönderebilirsiniz.`)),
      h('div.yaz', {}, pictures().drawer(S), sendMods(S), btn('＋', () => act('dosyaGonder'), { busy: 'dosyaGonder', title: t`Dosya gönder`, 'aria-label': t`Dosya gönder`, 'data-k': 'dosya' }), pictures().button(S),
        h('input', { type: 'text', maxLength: 500, value: st.text, placeholder: t`Mesaj yaz`, 'aria-label': t`Mesaj yaz`, autocomplete: 'off', 'data-k': 'mesaj', oninput: (e) => { st.text = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) send(); } }),
        btn(t`Gönder`, send, { cls: 'ana', 'data-k': 'gonder' })));
  }

  // ---- canlı bağlantı ----
  const sample = (s) => (s[0] === null ? t`ulaşılamıyor` : `${nf(s[0])} ms${s[1] >= 0.5 ? `, ${t`kayıp %${nf(s[1], 1)}`}` : ''}`);
  /** Üye satırında: bizim ona hattımız. */
  function liveChip(S, m) {
    const s = S.live && m.id !== S.self && m.online ? linkOf(S.live, S.self, m.id) : null;
    return s && h('span.canli', { title: t`Seninle arasındaki canlı gecikme` }, h('span.nokta', { class: grade(s), 'aria-hidden': 'true' }), sample(s));
  }
  function livePanel(S, R) {
    if (!S.live) return null;
    const ids = R.members.filter((m) => m.online).map((m) => m.id), d = diagnose(S.live, ids);
    if (!d) return null;
    const name = (id) => (id === S.self ? t`sen` : R.members.find((m) => m.id === id)?.name ?? '');
    const text = d.kind === 'iyi' ? t`Bağlantılar iyi.`
      : d.kind === 'internet' ? (d.id === S.self ? t`Senin internetinde sorun var. Takılma bundan olabilir.` : t`${name(d.id)} kişisinin internetinde sorun var. Takılma bundan olabilir.`)
        : d.kind === 'kisi' ? (d.id === S.self ? t`Senin herkesle bağlantın zayıf. Sorun büyük olasılıkla sende.` : t`${name(d.id)} kişisinin herkesle bağlantısı zayıf. Sorun büyük olasılıkla onda.`)
          : t`Zayıf olan bağlantı: ${name(d.a)} ↔ ${name(d.b)}.`;
    const pairs = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b, linkOf(S.live, a, b)])).filter((p) => p[2]);
    return h('section.panel.canlip', { 'data-k': 'canli' }, h('h3', {}, t`Canlı bağlantı`), h('p.kucuk', { class: d.kind === 'iyi' ? 'iyi' : 'kotu', role: 'status' }, text),
      ids.length > 2 && h('ul.hatlar.kucuk', {}, pairs.map(([a, b, s]) => h('li', {}, h('span.nokta', { class: grade(s), 'aria-hidden': 'true' }), h('span.doldur', {}, `${name(a)} ↔ ${name(b)}`), h('span.soluk', {}, sample(s))))));
  }

  // ---- dünya devri (yalnız Minecraft odası) ----
  const errors = () => ({ DUNYA_ACIK: t`Dünya şu an oyunda açık. Oyunda dünyadan çıkıp yeniden dene.`, DUNYA_KAYNAK_YOK: t`Dünyanın bu hâli şu an odadaki kimseden alınamıyor.`, AKTARICI_BUYUK: t`Aranızda doğrudan bağlantı kurulamadı. Aktarıcı üzerinden en fazla 100 MB gönderilebilir.` });
  function shareForm(S, W, label) {
    const known = new Set(W.known.map((k) => k.folder)), list = W.saves;
    if (!st.opened) { st.opened = true; act('dunyaListe'); }
    if (!list.length) return h('div.satir.sar', {}, h('p.kucuk.soluk.doldur', {}, t`Bilgisayarında Minecraft Java dünyası bulunamadı.`), btn(t`Yeniden bak`, () => act('dunyaListe'), { cls: 'yazi', busy: 'dunyaListe' }));
    if (!list.some((x) => x.folder === st.world)) st.world = (list.find((x) => known.has(x.folder)) ?? list[0]).folder;
    return h('div.satir.sar', {}, h('label.alan.doldur', {}, h('span', {}, t`Dünya`), select(list.map((x) => [x.folder, `${x.name}${x.mc ? ` (${x.mc})` : ''}${known.has(x.folder) ? ` · ${t`daha önce paylaşıldı`}` : ''}`]), st.world, (v) => { st.world = v; render(); }, Boolean(W.busy), 'dunyasec')),
      btn(label, async () => { if (await act('dunyaPaylas', { folder: st.world }, 'dunya')) { st.ask = null; say(t`Dünya odayla paylaşıldı.`); } }, { cls: 'ana', busy: 'dunya', disabled: Boolean(W.busy), 'data-k': 'dunyapaylas' }));
  }
  function worldCard(S, R) {
    if (R.kind !== 'minecraft' || !modern(S)) return null;
    const W = getV().worlds, w = R.world, s = S.world?.rev === w?.rev ? S.world : null;
    const busy = W.busy && h('div.bolum', { role: 'status' }, h('p.kucuk.soluk', {}, tr(W.busy.text)), h('progress', { max: 100, value: W.busy.pct ?? 0, class: W.busy.pct === null ? 'belirsiz' : '' }));
    if (!w) {
      return h('section.mododa', { 'data-k': 'dunya' }, h('h3', {}, t`Ortak Minecraft dünyası`),
        h('p.kucuk.soluk', {}, t`Dünyanı odayla paylaş. Herkeste güncel kopyası durur; sen yokken de bir başkası aynı dünyayı kaldığı yerden açar.`), shareForm(S, W, t`Odayla paylaş`), busy);
    }
    const holders = R.members.filter((m) => m.world).map((m) => (m.id === S.self ? t`sen` : m.name)), owner = S.owner || w.by === S.self || !R.members.find((m) => m.id === w.by)?.online;
    const known = W.known.find((k) => k.id === w.id), kids = [];
    const take = (text, cls = 'ana') => btn(text, async () => { if (await act('dunyaAl', undefined, 'dunya')) { st.ask = null; say(t`Dünya hazır. Minecraft'ta Tek Oyunculu listesinde görünür.`); } }, { cls, busy: 'dunya', disabled: Boolean(W.busy), 'data-k': 'dunyaal' });
    if (R.mcs?.active && R.mcs.id === w.id) kids.push(h('p.kucuk', {}, t`Bu dünya şu an sunucuda açık. Tek oyunculuda açma; sunucu kapanınca son hâli odaya gelir.`));
    else if (s?.state === 'yok') kids.push(h('p.kucuk', {}, t`Bu dünya sende yok.`), h('div.satir', {}, take(t`Dünyayı al (${size(w.size)})`)));
    else if (s?.open) kids.push(h('p.kucuk.iyi', {}, t`Dünya sende açık. Oyunda dünyadan çıkınca yeni hâli odaya kendiliğinden gider.`));
    else if (s?.state === 'guncel') kids.push(h('p.kucuk.iyi', { role: 'status' }, t`Sende güncel hâli var. Sunucuyu sen açacaksan bu dünyayı aç.`));
    else if (s?.state === 'eski') kids.push(h('p.kucuk', {}, t`Odada daha yeni bir hâli var. Oynamadan önce güncelle.`), h('div.satir', {}, take(t`Güncelle (${size(w.size)})`)));
    else if (s?.state === 'degisti' || s?.state === 'ileri') kids.push(h('p.kucuk', {}, s.other ? t`Sende değişmiş bir hâli var, ama şu an başkasının sunucusu açık. İki kişi aynı dünyayı ayrı ayrı oynamasın.` : t`Sende daha yeni bir hâli var, odaya gönderiliyor.`),
      known && !known.auto && !s.other && h('div.satir', {}, btn(t`Odaya gönder`, () => act('dunyaPaylas', { folder: known.folder }, 'dunya'), { cls: 'ana', busy: 'dunya', disabled: Boolean(W.busy), 'data-k': 'dunyagonder' })));
    else if (s?.state === 'catal') {
      kids.push(h('div.uyari', {}, h('p.kucuk', {}, t`Bu dünya iki bilgisayarda ayrı ayrı oynanmış; ikisi birleştirilemez. Hangisi kalsın?`),
        h('div.satir.sar', {}, take(t`Odadakini al`), owner ? btn(t`Benimki kalsın`, () => act('dunyaPaylas', { over: true }, 'dunya'), { busy: 'dunya', disabled: Boolean(W.busy), 'data-k': 'dunyabenim' }) : h('span.kucuk.soluk', {}, t`Seninkinin kalması için oda sahibi önce paylaşımı kaldırmalı.`)),
        h('p.kucuk.soluk', {}, t`Odadakini alırsan seninki silinmez, ${getV().app.dataDir.split('\\').pop()}\\dunyalar klasöründe yedeklenir.`)));
    }
    if (s?.error && !W.busy) kids.push(h('p.kucuk.kotu', { role: 'alert' }, errors()[s.error] ?? t`Dünya eşitlenemedi, birazdan yeniden denenecek.`));
    return h('section.mododa', { 'data-k': 'dunya' }, h('div.satir', {}, h('h3.doldur', {}, t`Ortak dünya: ${w.name}`), h('span.kucuk.soluk', {}, t`${w.no}. sürüm`)),
      h('p.kucuk.soluk', {}, [w.mc && `Minecraft ${w.mc}`, size(w.size), t`son paylaşan ${w.byName}`, holders.length > 0 && t`güncel hâli olanlar: ${holders.join(', ')}`].filter(Boolean).join(' · ')),
      kids, busy,
      known && h('label.kutu.kucuk', {}, h('input', { type: 'checkbox', checked: known.auto, 'data-k': 'dunyaoto', onchange: (e) => act('dunyaOto', { id: w.id, on: e.target.checked }) }), h('span', {}, t`Odadayken kendiliğinden güncel tut`)),
      st.ask === 'degistir' ? h('div.bolum', {}, h('p.kucuk.soluk', {}, t`Odadaki dünyanın yerine geçer. Kimsenin bilgisayarındaki kopya silinmez.`), shareForm(S, W, t`Bununla değiştir`), h('div.satir', {}, btn(t`Vazgeç`, () => { st.ask = null; render(); }, { cls: 'yazi' })))
        : owner && h('div.satir.sar', {}, btn(t`Başka dünya seç`, () => { st.ask = 'degistir'; st.opened = false; render(); }, { cls: 'yazi kucuk', 'data-k': 'dunyabaska' }), btn(t`Paylaşımı kaldır`, () => act('dunyaKaldir'), { cls: 'yazi kucuk', 'data-k': 'dunyakaldir' })),
      known && h('div.satir', {}, btn(t`Eski bir hâline dön`, openTime, { cls: 'yazi kucuk', 'data-k': 'zamanac' })),
      h('p.kucuk.soluk', {}, t`Aynı anda yalnızca bir kişi açsın. Herkes kendi eşyasıyla devam eder. Dünyada mod varsa modları da eşitleyin.`));
  }
  return { banners, mayInvite, friendList, addFriend, chatButton, chatInfo, openChat, chatPanel, liveChip, livePanel, worldCard, chatOpen: () => st.chat };
}
