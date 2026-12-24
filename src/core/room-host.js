// Odanın tek doğru kaynağı: yalnızca oda sahibinin uygulamasında çalışır.
import { EventEmitter } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { memberIp } from './code.js';
import { rank } from './ranking.js';
import { newBlastId, toMbps } from './measure.js';
import { OWN_GAME, OWN_ID, cleanOwn } from './own-server.js';
import { cleanShare, isKey, shareKey } from './mod-list.js';
import { cleanLooks, looksKey } from './looks.js';
import { ICONS } from '../ui/themes.js';
import { cleanSample } from './live.js';
import { cleanWorld, continues, isRev } from './world-info.js';

export const PROTOCOL = 2;
export const MAX_MEMBERS = 10;
/** Bu uygulamanın odada anladığı ek özellikler (5: sohbet, dosya, dünya, canlı ölçüm; 6: shader ve doku paketi, oda simgesi, mod paketi). Eski sürümlerde yoktur. */
export const LEVEL = 6;
export const KINDS = ['minecraft', 'diger'];
const CHAT_KEEP = 200, CHAT_LENGTH = 500, MAX_FILE = 4 * 1024 ** 3;

export function cleanName(s) {
  const n = String(s ?? '').normalize('NFC').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20);
  return n || 'Oyuncu';
}
const num = (x, lo, hi) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : null);
function cleanSpecs(s) {
  if (!s || typeof s !== 'object') return null;
  const ramGb = num(s.ramGb, 0, 4096), freeGb = num(s.freeGb, 0, 4096), cores = num(s.cores, 1, 1024);
  return ramGb === null || freeGb === null || cores === null ? null : { ramGb, freeGb, cores };
}
function cleanPing(p) {
  const ms = num(p?.ms, 0, 60000), jitter = num(p?.jitter, 0, 60000), loss = num(p?.loss, 0, 100);
  return ms === null || jitter === null ? { ms: null, jitter: null, loss: 100 } : { ms, jitter, loss: loss ?? 100 };
}
const SERVER_STATES = ['kapali', 'hazirlaniyor', 'basliyor', 'calisiyor', 'duruyor', 'hata'];
const NET_STATES = ['kapali', 'kuruluyor', 'hazir', 'hata'];

export class RoomHost extends EventEmitter {
  constructor({ subnetByte, graceMs = 90000, measure = {}, kind = 'minecraft', icon = null, liveMs = 4000 }) {
    super();
    this.subnetByte = subnetByte;
    this.graceMs = graceMs;
    this.opts = { pingCount: 50, pingInterval: 40, blastMs: 3000, capMbps: 100, warmupMs: 6000, ...measure };
    this.members = new Map();
    this.phase = 'lobi';
    this.progress = null;
    this.ranking = null;
    this.rankingStale = false;
    this.note = null;
    this.game = OWN_GAME; // başka bir şey seçilmedikçe sunucu oyunun içinden açılır
    this.hostMemberId = null;
    this.server = { status: 'kapali', memberId: null, message: null, progress: null, game: null };
    this.mods = null; // odada paylaşılan Minecraft mod listesi
    this.kind = KINDS.includes(kind) ? kind : 'minecraft';
    this.looks = null; // odada paylaşılan shader ve doku paketleri
    this.icon = ICONS.includes(icon) ? icon : ICONS[0];
    this.world = null; // odada paylaşılan Minecraft dünyasının tanımı
    this.chat = [];
    this.chatNo = 0;
    this.closed = false;
    this.liveTimer = setInterval(() => this.sendLive(), liveMs);
  }

  // ---- üyeler ----
  addChannel(channel, { path = () => null, owner = false } = {}) {
    let member = null;
    const timer = setTimeout(() => { if (!member) channel.close('merhaba gelmedi'); }, 10000);
    channel.on('message', (msg) => {
      try {
        if (!member) {
          if (msg.t !== 'merhaba') return channel.close('beklenmeyen mesaj');
          member = this.hello(channel, msg, { path, owner });
          clearTimeout(timer);
        } else if (member.channel === channel) this.handle(member, msg);
      } catch (e) { this.emit('log', `mesaj islenemedi: ${e.message}`); }
    });
    channel.on('close', () => {
      clearTimeout(timer);
      if (member && member.channel === channel) this.dropped(member);
    });
  }

  hello(channel, msg, { path, owner }) {
    const refuse = (neden) => { channel.send({ t: 'red', neden }); channel.close('red'); return null; };
    if (msg.surum !== PROTOCOL) return refuse('SURUM_FARKLI');
    // Kısa süreli kopmadan dönen üye aynı yerini alır.
    let m = typeof msg.jeton === 'string' ? [...this.members.values()].find((x) => x.token === msg.jeton) : null;
    if (m) {
      clearTimeout(m.timer);
      if (m.channel && m.channel !== channel) { const old = m.channel; m.channel = null; old.close('yeniden baglandi'); }
    } else {
      if (this.members.size >= MAX_MEMBERS) return refuse('ODA_DOLU');
      const id = randomUUID().slice(0, 8);
      m = { id, token: randomBytes(24).toString('base64url'), ip: this.freeIp(), owner, ready: false, net: 'kapali', mode: null, netError: null, waiting: new Map() };
      this.members.set(id, m);
      if (this.ranking) this.rankingStale = true;
      this.say(`${this.uniqueName(msg.ad, m)} odaya girdi.`);
    }
    m.name = this.uniqueName(msg.ad, m);
    m.specs = cleanSpecs(msg.ozellikler);
    m.peer = typeof msg.kimlik === 'string' && /^[0-9a-f]{64}$/.test(msg.kimlik) ? msg.kimlik : null;
    m.live = null;
    m.channel = channel;
    m.path = path;
    m.online = true;
    channel.send({ t: 'hosgeldin', id: m.id, ip: m.ip, jeton: m.token });
    if (this.chat.length) channel.send({ t: 'sohbet', liste: this.chat.slice(-50) });
    if (this.server.memberId === m.id && this.server.status === 'koptu') this.server = { ...this.server, status: 'calisiyor', message: null };
    this.changed();
    return m;
  }

  freeIp() {
    const used = new Set([...this.members.values()].map((x) => x.ip));
    for (let i = 1; ; i++) { const ip = memberIp(this.subnetByte, i); if (!used.has(ip)) return ip; }
  }

  uniqueName(raw, self) {
    const base = cleanName(raw);
    const taken = new Set([...this.members.values()].filter((x) => x !== self).map((x) => x.name));
    let n = base;
    for (let i = 2; taken.has(n); i++) n = `${base} (${i})`;
    return n;
  }

  handle(m, msg) {
    switch (msg.t) {
      case 'ag':
        if (!NET_STATES.includes(msg.durum)) return;
        m.net = msg.durum;
        m.mode = msg.kip === 'tam' ? 'tam' : 'basit';
        m.netError = msg.durum === 'hata' ? cleanText(msg.hata) : null;
        if (m.net !== 'hazir') m.ready = false;
        this.changed();
        return;
      case 'hazir':
        m.ready = msg.deger === true && m.net === 'hazir';
        this.changed();
        this.maybeMeasure();
        return;
      case 'yanit': {
        const w = m.waiting.get(msg.no);
        if (!w) return;
        m.waiting.delete(msg.no);
        if (msg.hata) w.rej(new Error(cleanText(msg.hata))); else w.res(msg.veri);
        return;
      }
      case 'sunucu': {
        // Yalnızca oda sahibinin seçtiği kişi sunucu durumu bildirebilir.
        if (m.id !== this.hostMemberId || !SERVER_STATES.includes(msg.durum)) return;
        // Kendi sunucusunun portunu yalnızca sunucuyu açan kişi bildirir.
        const own = this.game?.id === OWN_ID && msg.durum === 'calisiyor' ? cleanOwn(msg.kendi) : null;
        const game = own ? { ...this.game, name: own.ad ?? this.game.name, options: own } : this.game;
        this.server = {
          status: msg.durum,
          memberId: msg.durum === 'kapali' ? null : m.id,
          message: msg.mesaj ? cleanText(msg.mesaj) : null,
          progress: num(msg.ilerleme, 0, 100),
          game: msg.durum === 'kapali' ? null : game,
        };
        this.changed();
        return;
      }
      case 'modlar': {
        // Listeyi herkes paylaşabilir; kimsede kendiliğinden kurulmaz, her kişi kendi ekranında onaylar.
        const list = msg.paket === null ? null : cleanShare(msg.paket);
        if (list) {
          this.mods = { ...list, key: shareKey(list), by: m.id, byName: m.name };
          this.say(`${m.name} mod listesini paylaştı.`);
        } else if (msg.paket === null && this.mods && (m.owner || this.mods.by === m.id)) this.mods = null;
        else return;
        this.changed();
        return;
      }
      case 'modDurum': {
        const key = isKey(msg.anahtar) ? msg.anahtar : null;
        if (m.modKey === key) return;
        m.modKey = key;
        if (this.mods) this.changed();
        return;
      }
      case 'gorunum': {
        const items = msg.paket === null ? null : cleanLooks(msg.paket);
        if (items) {
          this.looks = { items, key: looksKey(items), by: m.id, byName: m.name };
          this.say(`${m.name} shader ve doku paketlerini paylaştı.`);
        } else if (msg.paket === null && this.looks && (m.owner || this.looks.by === m.id)) this.looks = null;
        else return;
        this.changed();
        return;
      }
      case 'gorunumDurum': {
        const key = isKey(msg.anahtar) ? msg.anahtar : null;
        if (m.looksKey === key) return;
        m.looksKey = key;
        if (this.looks) this.changed();
        return;
      }
      case 'sohbet': {
        const text = cleanChat(msg.metin);
        if (text && this.mayTalk(m)) this.addChat({ by: m.id, name: m.name, text });
        return;
      }
      case 'dosya': {
        // Yalnızca duyuru: dosyanın kendisi oda sahibinden geçmez, isteyen doğrudan gönderenden alır.
        const { id, ad, boyut } = msg;
        if (typeof id === 'string' && /^[0-9a-f]{32}$/.test(id) && Number.isInteger(boyut) && boyut >= 0 && boyut <= MAX_FILE && m.peer && this.mayTalk(m)) this.addChat({ by: m.id, name: m.name, file: { id, name: cleanFileName(ad), size: boyut } });
        return;
      }
      case 'dunya': return this.setWorld(m, msg);
      case 'dunyaDurum': {
        const rev = isRev(msg.rev) ? msg.rev : null;
        if (m.worldRev === rev) return;
        m.worldRev = rev;
        if (this.world) this.changed();
        return;
      }
      case 'canli': {
        const links = {};
        for (const x of this.members.values()) if (x !== m) { const s = cleanSample(msg.hatlar?.[x.id]); if (s) links[x.id] = s; }
        m.live = { links, net: cleanSample(msg.net) };
        return;
      }
      case 'ayril':
        this.remove(m, `${m.name} odadan ayrıldı.`);
        return;
      default:
    }
  }

  // ---- sohbet, dünya, canlı ölçüm ----
  mayTalk(m) {
    const now = Date.now();
    m.talk = (m.talk ?? []).filter((x) => now - x < 10000);
    return m.talk.length < 12 && m.talk.push(now) > 0;
  }
  addChat(e) {
    const entry = { no: ++this.chatNo, at: Date.now(), ...e };
    this.chat = [...this.chat, entry].slice(-CHAT_KEEP);
    for (const m of this.members.values()) m.channel?.send({ t: 'sohbet', liste: [entry] });
  }
  setKind(kind) {
    if (!KINDS.includes(kind) || kind === this.kind) return;
    this.kind = kind;
    this.changed();
  }
  setIcon(icon) {
    if (!ICONS.includes(icon) || icon === this.icon) return;
    this.icon = icon;
    this.changed();
  }
  setWorld(m, msg) {
    if (this.kind !== 'minecraft') return;
    const cur = this.world, holder = cur && this.members.get(cur.by);
    // Dünyanın devamını herkes verebilir; başka bir dünyayla değiştirmek oda sahibine ya da paylaşan kişiye kalır.
    const may = !cur || m.owner || cur.by === m.id || !holder?.online;
    if (msg.paket === null) { if (cur && may) { this.world = null; this.changed(); } return; }
    const w = cleanWorld(msg.paket);
    if (!w || (cur && w.rev === cur.rev) || !(may || continues(w, cur))) return;
    this.world = { ...w, by: m.id, byName: m.name, at: Date.now() };
    m.worldRev = w.rev;
    this.say(cur?.id === w.id ? `${m.name} dünyanın son hâlini paylaştı.` : `${m.name} bir Minecraft dünyası paylaştı.`);
    this.changed();
  }
  sendLive() {
    const on = this.online().filter((m) => m.live);
    if (this.closed || !on.length || this.phase === 'olcum') return;
    const tablo = Object.fromEntries(on.map((m) => [m.id, m.live]));
    for (const m of this.members.values()) m.channel?.send({ t: 'canli', tablo });
  }

  dropped(m) {
    m.online = false;
    m.live = null;
    m.ready = false;
    m.channel = null;
    m.net = 'kapali';
    this.failWaiting(m);
    if (this.closed) return;
    if (this.server.memberId === m.id && ['basliyor', 'calisiyor', 'hazirlaniyor', 'duruyor'].includes(this.server.status)) {
      this.server = { ...this.server, status: 'koptu', message: `Sunucuyu açan kişinin (${m.name}) bağlantısı koptu. Geri dönmesi bekleniyor.` };
    }
    this.say(`${m.name} koptu, geri dönmesi bekleniyor.`);
    m.timer = setTimeout(() => this.remove(m, `${m.name} geri dönmedi, odadan çıkarıldı.`), this.graceMs);
    this.changed();
  }

  remove(m, why) {
    if (!this.members.delete(m.id)) return;
    clearTimeout(m.timer);
    this.failWaiting(m);
    const ch = m.channel;
    m.channel = null;
    ch?.close('ayrildi');
    if (this.hostMemberId === m.id) this.hostMemberId = null;
    if (this.server.memberId === m.id) {
      this.server = { status: 'kapali', memberId: null, message: `Sunucuyu açan kişi (${m.name}) odadan çıktı. Başka birini seçebilirsin.`, progress: null, game: null };
    }
    // Dünyanın bu sürümü kimsede kalmadıysa odada durmasının anlamı yok.
    if (this.world && ![...this.members.values()].some((x) => x.worldRev === this.world.rev)) this.world = null;
    if (this.ranking) {
      this.ranking = this.ranking.filter((r) => r.id !== m.id).map((r, i) => ({ ...r, place: i + 1 }));
      this.rankingStale = true;
    }
    this.say(why);
    this.changed();
  }

  failWaiting(m) {
    for (const w of m.waiting.values()) w.rej(new Error('KOPTU'));
    m.waiting.clear();
  }

  online() { return [...this.members.values()].filter((m) => m.online); }

  // ---- oda sahibinin komutları ----
  selectGame(game) {
    if (this.serverBusy()) throw new Error('SUNUCU_ACIK');
    this.game = game ? { id: String(game.id), sha: String(game.sha), name: cleanText(game.name), options: { ...game.options }, version: game.version ?? null } : OWN_GAME;
    this.changed();
  }
  selectHost(id) {
    if (this.serverBusy()) throw new Error('SUNUCU_ACIK');
    if (id !== null && !this.members.has(id)) throw new Error('UYE_YOK');
    this.hostMemberId = id;
    this.server = { status: 'kapali', memberId: null, message: null, progress: null, game: null };
    this.changed();
  }
  kick(id) {
    const m = this.members.get(id);
    if (!m || m.owner) return;
    m.channel?.send({ t: 'atildin' });
    this.remove(m, `${m.name} odadan çıkarıldı.`);
  }
  requestStop() {
    this.members.get(this.server.memberId)?.channel?.send({ t: 'sunucu.dur' });
  }
  serverBusy() { return !['kapali', 'hata'].includes(this.server.status); }

  // ---- ölçüm ----
  maybeMeasure() {
    const on = this.online();
    const settled = this.phase === 'lobi' || (this.phase === 'sonuc' && this.rankingStale);
    if (settled && on.length >= 2 && on.every((m) => m.ready) && !this.serverBusy()) this.measure().catch(() => {});
  }

  ask(m, is, data = {}, timeout = 20000) {
    if (!m.channel) return Promise.reject(new Error('KOPTU'));
    const no = randomUUID();
    return new Promise((res, rej) => {
      const t = setTimeout(() => { m.waiting.delete(no); rej(new Error('ZAMAN_ASIMI')); }, timeout);
      m.waiting.set(no, { res: (v) => { clearTimeout(t); res(v); }, rej: (e) => { clearTimeout(t); rej(e); } });
      m.channel.send({ t: 'sor', no, is, ...data });
    });
  }

  async measure() {
    if (this.phase === 'olcum') return;
    if (this.serverBusy()) throw new Error('SUNUCU_ACIK');
    const list = this.online().filter((m) => m.net === 'hazir');
    if (list.length < 2) throw new Error('EN_AZ_IKI_KISI');
    const back = this.ranking ? 'sonuc' : 'lobi';
    this.phase = 'olcum';
    const o = this.opts;
    const step = (text, pct) => { this.progress = { text, pct }; this.changed(); };
    const alive = () => { for (const m of list) if (!m.online || this.members.get(m.id) !== m) throw new Error('KOPTU'); };
    try {
      step('Ölçüm hazırlanıyor', 5);
      const ports = new Map();
      await Promise.all(list.map(async (m) => {
        const r = await this.ask(m, 'olc.ac');
        ports.set(m.id, { udp: num(r?.udp, 1024, 65535), tcp: num(r?.tcp, 1024, 65535) });
      }));
      const targets = (m, kind) => list.filter((x) => x !== m).map((x) => ({ id: x.id, ip: x.ip, port: ports.get(x.id)[kind] }));

      step('Herkesin kendi interneti ölçülüyor', 8);
      const internet = {};
      await Promise.all(list.map(async (m) => { internet[m.id] = cleanPing(await this.ask(m, 'olc.internet').catch(() => null)); }));

      step('Oyuncular arasında en kısa yol aranıyor', 14);
      const routes = new Map();
      await Promise.all(list.map(async (m) => {
        const r = await this.ask(m, 'olc.yol', { ips: targets(m, 'udp').map((t) => t.ip), bekle: o.warmupMs }, o.warmupMs + 20000);
        routes.set(m.id, r && typeof r === 'object' ? r : {});
      }));

      step('Gecikme, dalgalanma ve paket kaybı ölçülüyor', 30);
      const pairs = {};
      const pingMs = o.pingCount * o.pingInterval + 6000;
      await Promise.all(list.map(async (m) => {
        const r = await this.ask(m, 'olc.gecikme', { hedefler: targets(m, 'udp'), adet: o.pingCount, aralik: o.pingInterval }, pingMs + 20000);
        for (const x of list) if (x !== m) pairs[`${m.id}>${x.id}`] = { ...cleanPing(r?.[x.id]), relayed: this.isRelayed(m, x, routes) };
      }));

      const upload = {}, download = {};
      for (const [i, m] of list.entries()) {
        alive();
        step(`Hız ölçülüyor: ${m.name}`, 50 + Math.round((45 * i) / list.length));
        const others = targets(m, 'tcp').filter((t) => pairs[`${m.id}>${t.id}`].ms !== null);
        const direct = others.filter((t) => !pairs[`${m.id}>${t.id}`].relayed);
        // Ücretsiz aktarıcıyı hız testiyle yormayız.
        if (!direct.length) { upload[m.id] = null; continue; }
        const jobs = direct.map((t) => ({ ...t, kimlik: newBlastId() }));
        await this.ask(m, 'olc.hiz', { hedefler: jobs, sure: o.blastMs, tavan: o.capMbps }, o.blastMs + 20000);
        let sum = 0;
        await Promise.all(jobs.map(async (j) => {
          const r = await this.ask(this.members.get(j.id) ?? {}, 'olc.hizSonuc', { kimlik: j.kimlik });
          const mbps = toMbps({ bytes: num(r?.bytes, 0, 1e12) ?? 0, ms: num(r?.ms, 0, 1e6) ?? 0 });
          sum += mbps;
          download[j.id] = Math.max(download[j.id] ?? 0, mbps);
        }));
        upload[m.id] = Math.round(sum * 10) / 10;
      }
      alive();
      this.ranking = rank({ members: list.map(({ id, name, specs }) => ({ id, name, specs })), pairs, upload, download, internet });
      this.rankingStale = this.online().length !== list.length;
      this.phase = 'sonuc';
      this.note = null;
      this.emit('measured', { pairs, upload, download });
    } catch (e) {
      this.phase = back;
      const gone = list.find((m) => !m.online);
      this.say(gone ? `Ölçüm yarıda kaldı: ${gone.name} koptu.` : 'Ölçüm tamamlanamadı. Yeniden deneyebilirsin.');
      this.emit('log', `olcum: ${e.message}`);
      for (const m of this.online()) m.ready = m.owner ? m.ready : false;
    } finally {
      this.progress = null;
      for (const m of this.online()) m.channel?.send({ t: 'olc.kapat' });
      this.changed();
    }
  }

  isRelayed(a, b, routes) {
    const viaRelay = (m) => !m.owner && m.path?.()?.kind === 'aktarici';
    if (a.owner || b.owner) return viaRelay(a.owner ? b : a);
    if (routes.get(a.id)?.[b.ip] === 'dogrudan' || routes.get(b.id)?.[a.ip] === 'dogrudan') return false;
    return viaRelay(a) || viaRelay(b); // doğrudan yol yoksa oda sahibi üzerinden geçer
  }

  // ---- yayın ----
  say(text) { this.note = { text, at: Date.now() }; }
  snapshot() {
    return {
      members: [...this.members.values()].map((m) => ({
        id: m.id, name: m.name, ip: m.ip, owner: m.owner, online: m.online, ready: m.ready,
        net: m.net, mode: m.mode, netError: m.netError, path: m.owner ? null : m.path?.() ?? null,
        mods: this.mods ? m.modKey === this.mods.key : null,
        looks: this.looks ? m.looksKey === this.looks.key : null,
        peer: m.peer, world: this.world ? m.worldRev === this.world.rev : null,
      })),
      level: LEVEL, kind: this.kind, icon: this.icon, world: this.world, looks: this.looks,
      phase: this.phase, progress: this.progress, ranking: this.ranking, rankingStale: this.rankingStale,
      note: this.note, game: this.game, hostMemberId: this.hostMemberId, server: this.server, mods: this.mods, modLoaders: true, // Forge ve NeoForge listesi de paylaşılabilir
    };
  }
  changed() {
    if (this.closed || this.pendingChange) return;
    this.pendingChange = true;
    queueMicrotask(() => {
      this.pendingChange = false;
      if (this.closed) return;
      const oda = this.snapshot();
      for (const m of this.members.values()) m.channel?.send({ t: 'durum', oda });
    });
  }
  close() {
    if (this.closed) return;
    clearInterval(this.liveTimer);
    for (const m of this.members.values()) {
      clearTimeout(m.timer);
      m.channel?.send({ t: 'kapandi' });
      this.failWaiting(m);
    }
    this.closed = true;
  }
}

/** Satır sonları kalır, diğer denetim karakterleri ve yazı yönünü bozanlar atılır. */
export function cleanChat(s) {
  return typeof s === 'string' ? s.replace(/\r\n?/g, '\n').replace(/[^\P{C}\n\u200d]/gu, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, CHAT_LENGTH) : '';
}
/** Dosya adı dışarıdan gelir: klasör ayıracı, gizli karakter ve Windows'un ayrılmış adları kalmaz. */
export function cleanFileName(s) {
  const n = String(s ?? '').normalize('NFC').replace(/[\p{C}\\/:*?"<>|]/gu, '_').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '');
  const dot = n.lastIndexOf('.'), ext = dot > 0 && n.length - dot <= 16 ? n.slice(dot) : '';
  const base = n.slice(0, n.length - ext.length).slice(0, 120).trim() || 'dosya';
  return (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base.split('.')[0]) ? `_${base}` : base) + ext;
}
export function cleanText(s) {
  return String(s ?? '').replace(/\p{Cc}/gu, ' ').slice(0, 300);
}
