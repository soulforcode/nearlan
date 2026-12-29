// Her oyuncunun kendi bilgisayarındaki tarafı (oda sahibi dahil).
import { EventEmitter } from 'node:events';
import net from 'node:net';
import os from 'node:os';
import { randomBytes } from 'node:crypto';
import { MeasureServices, blast, pingInternet, pingTarget } from './measure.js';
import { LEVEL, PROTOCOL, cleanName, cleanText } from './room-host.js';
import { cleanLookCard } from './look.js';
import { cleanPhoto } from './photo.js';
import { cleanCard } from './mod-list.js';
import { fillTemplate, recipePorts, resolveOptions } from './recipes.js';
import { OWN_ID, OWN_SHA, cleanOwn, isListening, ownRecipe } from './own-server.js';
import { createScanner, isServer, stableUdp } from './game-scan.js';
import { cleanSample, fromPeers } from './live.js';
import { Strain } from './strain.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function machineSpecs() {
  const gb = (b) => Math.round((b / 1024 ** 3) * 10) / 10;
  return { ramGb: Math.round(os.totalmem() / 1024 ** 3), freeGb: gb(os.freemem()), cores: os.cpus().length };
}

const NET_ERRORS = {
  YONETICI_REDDEDILDI: 'Yönetici izni verilmedi.',
  KART_KURULAMADI: 'Windows sanal ağ kartını başlatamadı. Bilgisayarı yeniden başlatmak çözebilir ya da odadan çıkıp bağlantı türünü “Basit” seç.',
  YARDIMCI_ZAMAN: 'Sanal ağ kartı zamanında kurulamadı. Yine olmazsa odadan çıkıp bağlantı türünü “Basit” seç.',
  AG_DOSYASI_YOK: 'Sanal ağ dosyaları eksik ya da değişmiş. Antivirüs silmiş olabilir.',
};

export class Agent extends EventEmitter {
  /**
   * network: SimpleNetwork ya da FullNetwork, startNet: ağ başlatma değerleri
   * getRecipes: () => [{ recipe, sha, approved }], servers: ServerManager
   */
  constructor({ name, network, startNet, getRecipes, servers, scanGames = createScanner(), internet = pingInternet, watchMs = 1500, modKey = () => null, modFit = () => null, getFace = () => null, getPhoto = () => null, getRound = () => false, getFrame = () => null, getMove = () => null, hasLooks = () => false, peerId = null, liveMs = 4000, readLoad }) {
    super();
    Object.assign(this, { name, network, startNet, getRecipes, servers, scanGames, internet, watchMs, modKey, modFit, getFace, getPhoto, getRound, getFrame, getMove, hasLooks, peerId });
    this.photos = new Map(); // anahtar → fotoğraf
    this.chat = [];
    this.live = null; // oda sahibinden gelen canlı tablo
    this.load = new Strain({ read: readLoad });
    this.strain = null; // sunucu bizdeyken bilgisayarımızın zorlanma nedeni
    this.onLine = (l) => this.load.line(l);
    servers.on('line', this.onLine);
    this.liveTimer = setInterval(() => { this.checkStrain(); this.reportLive().catch(() => {}); }, liveMs);
    this.self = null;
    this.room = null;
    this.netState = 'kapali';
    this.serverPorts = { tcp: [], udp: [] };
    this.discoveryPorts = { tcp: [], udp: [] };
    this.measurePorts = { tcp: [], udp: [] };
    this.gamePorts = { tcp: [], udp: [] };
    this.connect = null;
    this.lastServer = null;
    this.found = [];
    this.watching = null;
    this.watchGen = 0;
    this.listenNet(network);
    this.onStatus = (s) => this.serverStatus(s);
    servers.on('status', this.onStatus);
  }

  attach(channel) {
    this.channel = channel;
    channel.on('message', (m) => {
      if (this.channel !== channel) return;
      this.handle(m).catch((e) => this.emit('log', `${m.t}: ${e.message}`));
    });
    channel.on('close', (reason) => { if (this.channel === channel) { this.channel = null; this.emit('disconnected', reason); } });
    channel.send({ t: 'merhaba', surum: PROTOCOL, ad: this.name, ozellikler: machineSpecs(), seviye: LEVEL, jeton: this.self?.token, kimlik: this.peerId ?? undefined, yuz: this.getFace() ?? undefined, gecis: this.pass ?? undefined });
  }
  send(m) { this.channel?.send(m); }

  async handle(m) {
    switch (m.t) {
      case 'hosgeldin': {
        const first = !this.self;
        if (!first && this.self.ip !== m.ip) return this.emit('ended', 'YER_KAYBI'); // oda bu arada bizi çıkardı
        this.self = { id: m.id, ip: m.ip, token: m.jeton };
        this.pass = null;
        this.emit('welcome', this.self, first);
        this.reportPhoto();
        this.reportMods();
        this.looksSent = null;
        if (!first) {
          this.reportNet();
          if (this.lastServer && this.lastServer.status !== 'kapali') this.serverStatus(this.lastServer);
        }
        return;
      }
      case 'bekle': return this.emit('asking', typeof m.sahip === 'string' ? cleanName(m.sahip) : null);
      case 'foto': {
        const photo = cleanPhoto(m.foto);
        if (!photo || typeof m.no !== 'string') return;
        this.photos.set(m.no, photo);
        if (this.photos.size > 30) this.photos.delete(this.photos.keys().next().value);
        return this.emit('state');
      }
      case 'red': return this.emit('ended', m.neden);
      case 'atildin': return this.emit('ended', 'ATILDIN');
      case 'kapandi': return this.emit('ended', 'ODA_KAPANDI');
      case 'durum':
        this.room = m.oda;
        this.emit('state');
        this.updateWatch();
        this.reportLooks();
        return this.followServer();
      case 'sohbet': {
        const last = this.chat.at(-1)?.no ?? 0;
        const fresh = (Array.isArray(m.liste) ? m.liste : []).filter((x) => x?.no > last && typeof x.name === 'string').map(({ mods, look, ...x }) => { const card = mods && cleanCard(mods), l = look && cleanLookCard(look); return { ...x, ...(card && { mods: card }), ...(l && { look: l }) }; });
        if (!fresh.length) return;
        this.chat = [...this.chat, ...fresh].slice(-300);
        this.emit('chat', fresh.filter((x) => x.by !== this.self?.id));
        return this.emit('state');
      }
      case 'canli':
        this.live = m.tablo && typeof m.tablo === 'object' ? m.tablo : null;
        return this.emit('state');
      case 'sunucu.dur': return this.stopServer();
      case 'olc.kapat': return this.closeMeasure();
      case 'kasa':
        if (Array.isArray(m.veri?.members) && Array.isArray(m.sira)) this.vault = { data: m.veri, order: m.sira };
        return;
      case 'sor': {
        try { this.send({ t: 'yanit', no: m.no, veri: (await this.answer(m)) ?? null }); } catch (e) { this.send({ t: 'yanit', no: m.no, hata: e.message }); }
        return;
      }
      default:
    }
  }

  /** Adın yanında görünen yüz değişti. */
  reportFace() { this.send({ t: 'yuz', yuz: this.getFace() }); }
  /** Eski sürümlü oda bu mesajı tanımaz, yok sayar; orada yüz ya da harf görünür. */
  reportPhoto() { this.send({ t: 'foto', foto: this.getPhoto(), daire: this.getRound() || undefined, cerceve: this.getFrame() ?? undefined, hareket: this.getMove() ?? undefined }); }

  // ---- giriş izni ----
  answerJoin(id, yes) { this.send({ t: 'izin', id, kabul: yes }); }
  /** Davet edilen arkadaş izin beklemesin diye odaya bırakılan tek kullanımlık geçiş. */
  makePass() { const pass = randomBytes(24).toString('base64url'); this.send({ t: 'gecis', gecis: pass }); return pass; }

  // ---- Minecraft modları ----
  reportMods() { this.send({ t: 'modDurum', anahtar: this.modKey(), hazir: this.modFit() }); }
  shareMods(list) { this.send({ t: 'modlar', paket: list }); }

  shareLooks(items) { this.send({ t: 'gorunum', paket: items }); }
  /** Odadaki shader ve doku listesinin hepsi bizde var mı? Yalnızca değişince bildirilir. */
  reportLooks() {
    const L = this.room?.looks, key = L && this.hasLooks(L.items) ? L.key : null;
    if (key === this.looksSent) return;
    this.looksSent = key;
    this.send({ t: 'gorunumDurum', anahtar: key });
  }

  // ---- sohbet, dünya, canlı ölçüm ----
  say(text) { this.send({ t: 'sohbet', metin: text }); }
  offerMods(card, text) { this.send({ t: 'modKart', kart: card, metin: text }); }
  offerLook(card) { this.send({ t: 'arayuz', kart: card }); }
  offerFile({ id, name, size }) { this.send({ t: 'dosya', id, ad: name, boyut: size }); }
  shareWorld(w) { this.send({ t: 'dunya', paket: w }); }
  reportWorld(rev) { this.send({ t: 'dunyaDurum', rev }); }
  /** Yalnızca sunucu bizde açıkken bakılır. Odaya nedeni değil, zorlandığı gider. */
  checkStrain() {
    const s = this.room?.server, hosting = Boolean(this.self && s?.status === 'calisiyor' && s.memberId === this.self.id && !this.closing);
    if (!hosting) this.load.reset();
    const now = hosting ? this.load.sample() : null;
    if (now === this.strain) return;
    const began = now && !this.strain;
    this.strain = now;
    this.emit('log', `zorlanma: ${now ?? 'bitti'}`);
    if (began) this.emit('strain', now);
    this.emit('state');
  }
  /** EasyTier'in kendi ölçümleri okunur; ek port açılmaz. Kendi internete yalnız oyun açıkken bakılır. */
  async reportLive() {
    const R = this.room;
    if (this.liveBusy || !this.self || !(R?.level >= 5) || this.netState !== 'hazir' || R.members.length < 2 || R.phase === 'olcum') return;
    this.liveBusy = true;
    try {
      const playing = R.server.status === 'calisiyor';
      if (!playing) this.netSamples = [];
      else if (Date.now() - (this.netAt ?? 0) > 9000) {
        this.netAt = Date.now();
        this.internet({ count: 8, interval: 120, wait: 500 }).then((r) => { this.netSamples = [...(this.netSamples ?? []), r].slice(-6); }, () => {});
      }
      const n = this.netSamples ?? [], ok = n.filter((x) => x.ms !== null);
      const net = n.length >= 2 ? cleanSample([ok.length ? ok.reduce((s, x) => s + x.ms, 0) / ok.length : null, n.reduce((s, x) => s + x.loss, 0) / n.length]) : null;
      this.send({ t: 'canli', hatlar: fromPeers(await this.network.peers(), R.members.filter((m) => m.id !== this.self.id)), net, zor: this.strain ? true : undefined });
    } finally { this.liveBusy = false; }
  }

  // ---- sanal ağ ----
  setNet(state, error = null) {
    this.netState = state;
    this.netError = error;
    this.netStep = null;
    this.reportNet();
    this.updateWatch();
    this.emit('state');
  }
  reportNet() {
    this.send({ t: 'ag', durum: this.netState, kip: this.network.tun ? 'tam' : 'basit', hata: this.netError ?? undefined, adim: this.netStep ?? undefined });
  }
  /** stage 'izin': Windows'un yönetici izni penceresi yanıt bekliyor. */
  listenNet(network) {
    network.on('down', () => this.setNet('hata', 'Sanal ağ beklenmedik şekilde kapandı.'));
    network.on('stage', (step) => { if (this.netState !== 'kuruluyor' || this.netStep === step) return; this.netStep = step; this.reportNet(); this.emit('state'); });
  }
  async startNetwork() {
    if (this.netState === 'hazir') return;
    if (this.netStarting) return this.netStarting;
    this.netStarting = (async () => {
      this.setNet('kuruluyor');
      try {
        await this.network.start({ ip: this.self.ip, ports: { tcp: [], udp: [] }, ...this.startNet() });
        this.setNet('hazir');
      } catch (e) {
        this.emit('log', `ag: ${e.message}`);
        this.setNet('hata', NET_ERRORS[String(e.message).split(' ')[0]] ?? 'Sanal ağ kurulamadı.');
        throw e;
      }
    })().finally(() => { this.netStarting = null; });
    return this.netStarting;
  }
  /** Ağ türü değişince (ör. yönetici izni verilmeyince) kullanılır. */
  replaceNetwork(network) {
    for (const e of ['down', 'stage']) this.network.removeAllListeners(e);
    this.network = network;
    this.listenNet(network);
  }
  async setReady(value) {
    if (value) await this.startNetwork();
    this.send({ t: 'hazir', deger: value });
  }
  applyPorts() {
    const all = [this.serverPorts, this.discoveryPorts, this.measurePorts, this.gamePorts];
    const u = (k) => [...new Set(all.flatMap((p) => p[k]))];
    return this.network.setPorts({ tcp: u('tcp'), udp: u('udp') });
  }

  // ---- ölçüm ----
  validPeer(ip) { return typeof ip === 'string' && ip !== this.self.ip && this.room?.members.some((x) => x.ip === ip); }
  cleanTargets(list) {
    if (!Array.isArray(list) || list.length > 16) throw new Error('GECERSIZ');
    return list.map((t) => {
      if (!this.validPeer(t.ip) || !Number.isInteger(t.port) || t.port < 1024 || t.port > 65535) throw new Error('GECERSIZ');
      return t;
    });
  }
  async answer(m) {
    if (m.is === 'olc.internet') return this.internet();
    if (m.is === 'yokla') return true;
    if (m.is === 'mcs.ulas') return this.connectTcp ? (await answers(this.connectTcp)) || answers(this.connectTcp) : false;
    if (m.is === 'oda.devral') {
      if (!Array.isArray(m.veri?.members)) return false;
      this.vault = { data: m.veri, order: [this.self.id], now: true };
      return true;
    }
    if (m.is !== 'olc.ac' && !this.measure) throw new Error('OLCUM_KAPALI');
    switch (m.is) {
      case 'olc.ac': {
        await this.closeMeasure();
        this.measure = new MeasureServices();
        this.measureUsed = [];
        const ports = await this.measure.open(this.network.bindIp);
        this.measurePorts = { tcp: [ports.tcp], udp: [ports.udp] };
        await this.applyPorts();
        return ports;
      }
      case 'olc.yol': return this.findRoutes(m.ips, Math.min(Number(m.bekle) || 0, 15000));
      case 'olc.gecikme': {
        const targets = this.cleanTargets(m.hedefler);
        const out = {};
        await Promise.all(targets.map(async (t) => {
          out[t.id] = await pingTarget(await this.measureEndpoint('udp', t), { count: Math.min(m.adet, 200), interval: Math.max(10, m.aralik) });
        }));
        return out;
      }
      case 'olc.hiz': {
        const targets = await Promise.all(this.cleanTargets(m.hedefler).map(async (t) => ({ id: String(t.kimlik), ...(await this.measureEndpoint('tcp', t)) })));
        await blast(targets, { ms: Math.min(m.sure, 6000), capMbps: Math.min(m.tavan, 200) });
        await sleep(300);
        return null;
      }
      case 'olc.hizSonuc': return this.measure.result(m.kimlik);
      default: throw new Error('BILINMEYEN');
    }
  }
  async measureEndpoint(proto, { ip, port }) {
    this.measureUsed.push([proto, ip, port]);
    return this.network.endpoint(proto, ip, port);
  }
  /** Diğer oyunculara doğrudan yol kurulana kadar kısa süre bekler. */
  async findRoutes(ips, wait) {
    const want = (Array.isArray(ips) ? ips : []).filter((ip) => this.validPeer(ip));
    const end = Date.now() + wait;
    let out = {};
    for (;;) {
      const peers = await this.network.peers().catch(() => []);
      out = {};
      for (const p of peers) if (want.includes(p.ipv4)) out[p.ipv4] = p.cost === 'p2p' ? 'dogrudan' : 'dolayli';
      if (want.every((ip) => out[ip] === 'dogrudan') || Date.now() > end) return out;
      await sleep(700);
    }
  }
  async closeMeasure() {
    if (!this.measure) return;
    this.measure.close();
    this.measure = null;
    this.measurePorts = { tcp: [], udp: [] };
    for (const a of this.measureUsed) await this.network.releaseEndpoint(...a);
    if (this.netState === 'hazir') await this.applyPorts().catch(() => {});
  }

  // ---- sunucu ----
  findRecipe(game) {
    if (game?.id === OWN_ID && game.sha === OWN_SHA) {
      try { return { recipe: ownRecipe(game.options), approved: true }; } catch { return null; }
    }
    return this.getRecipes().find((r) => r.recipe.id === game?.id && r.sha === game.sha) ?? null;
  }
  get isHost() { return Boolean(this.self && this.room?.hostMemberId === this.self.id); }

  async startServer({ consent = false, own = null, program = null } = {}) {
    if (!this.isHost) throw new Error('SEN_SECILMEDIN');
    const game = this.room.game;
    if (game?.id === OWN_ID) return this.openOwn(cleanOwn(program ? { ad: this.found.find((g) => g.program === program)?.name, ...this.found.find((g) => g.program === program) } : own));
    const found = this.findRecipe(game);
    // Oda sahibi yalnızca bizde de aynen bulunan bir tarifi çalıştırtabilir.
    if (!found) throw new Error('TARIF_YOK');
    if (!found.approved) throw new Error('TARIF_ONAYSIZ');
    if (found.recipe.onay && !consent) throw new Error('ONAY_GEREKLI');
    await this.startNetwork();
    const { server } = recipePorts(found.recipe);
    this.serverPorts = server;
    await this.applyPorts();
    await this.network.allowProgram?.(found.recipe, this.servers);
    await this.servers.start({ recipe: found.recipe, version: game.version, options: game.options, bindIp: this.network.bindIp, address: this.self.ip });
  }
  /** Oyuncunun kendi açtığı sunucunun portlarını odaya açar; oyuna ya da başka bir programa dokunmaz. */
  async openOwn(own) {
    if (this.own || !['kapali', 'hata'].includes(this.servers.status)) throw new Error('SUNUCU_ACIK');
    await this.startNetwork();
    // Elle yanlış yazılan port boş yere açılmasın. UDP'de dinleyen olup olmadığı dışarıdan anlaşılamaz.
    if (!own.program && own.tcp.length && !(await isListening([this.network.bindIp, '127.0.0.1'], own.tcp[0]))) {
      this.serverStatus({ status: 'hata', message: `Bu bilgisayarda ${own.tcp[0]} portunda açık bir sunucu bulunamadı. Önce oyunda sunucuyu aç, sonra yazdığı portu buraya gir.` });
      throw new Error('SUNUCU_BULUNAMADI');
    }
    this.serverPorts = { tcp: own.tcp, udp: own.udp };
    await this.applyPorts();
    this.own = own;
    this.missing = 0;
    this.serverStatus({ status: 'calisiyor' });
  }
  /** Nearlan'ın çalıştırdığı Minecraft sunucusu: diğerleri için oyunun kendi sunucusu gibidir, yalnız tek port açılır. run({ bindIp, port }) sunucuyu açar. */
  async startManaged(pickPort, run) {
    if (!this.isHost) throw new Error('SEN_SECILMEDIN');
    if (this.own || !['kapali', 'hata'].includes(this.servers.status)) throw new Error('SUNUCU_ACIK');
    if (this.room.game?.id !== OWN_ID) throw new Error('OYUN_FARKLI');
    await this.startNetwork();
    const { bindIp } = this.network, port = await pickPort(bindIp);
    this.managed = cleanOwn({ ad: 'Minecraft', program: 'javaw.exe', tcp: [port], udp: [] });
    this.serverPorts = { tcp: [port], udp: [] };
    try {
      await this.applyPorts();
      await run({ bindIp, port, announce: this.network.tun, allow: (exe) => this.network.allowFile?.(exe) });
    } catch (e) { this.managed = null; this.serverPorts = { tcp: [], udp: [] }; this.applyPorts().catch(() => {}); throw e; }
  }
  stopServer() {
    if (!this.own) return this.servers.stop();
    this.own = null;
    this.watchGen++; // o an açık olan portlar yeniden kendiliğinden açılmasın
    this.watching = null;
    this.serverStatus({ status: 'kapali' });
    this.updateWatch();
    return Promise.resolve();
  }

  // ---- oyunu kendiliğinden bulma ----
  /** Seçilen kişide oyunun açtığı sunucu aranır; diğerlerinde yalnız o oyunun LAN duyurusunu duyması sağlanır. */
  watchRole() {
    if (this.closing || this.netState !== 'hazir' || !this.self || !this.room) return null;
    const { server, game } = this.room;
    if (this.isHost) return game?.id === OWN_ID && (this.own || ['kapali', 'hata'].includes(server.status)) ? 'acan' : null;
    return this.network.tun && server.status === 'calisiyor' && server.game?.id === OWN_ID && server.game.options?.program ? 'oyuncu' : null;
  }
  updateWatch() {
    const role = this.watchRole();
    if (role === this.watching) return;
    if (this.watching === 'oyuncu') this.setGamePorts([]).catch(() => {});
    this.watching = role;
    this.baseline = null;
    this.found = [];
    const gen = ++this.watchGen;
    if (role) this.watchLoop(role, gen);
  }
  async watchLoop(role, gen) {
    let warned = false;
    while (gen === this.watchGen) {
      try {
        const groups = await this.scanGames([this.self.ip]);
        if (gen !== this.watchGen) return;
        await (role === 'acan' ? this.hostScan(groups) : this.setGamePorts(this.playerUdp(groups)));
      } catch (e) { if (!warned) this.emit('log', `oyun arama: ${e.message}`); warned = true; }
      await sleep(this.watchMs);
    }
  }
  async hostScan(groups) {
    const key = (g, p) => `${g.program}/${p}`;
    const now = new Set(groups.flatMap((g) => g.tcp.map((p) => key(g, p))));
    this.baseline = this.baseline ? new Set([...this.baseline].filter((k) => now.has(k))) : now;
    const found = groups.filter(isServer).map(({ name, program, tcp, udp }) => ({ name, program, tcp, udp: udp.filter(stableUdp) }));
    if (JSON.stringify(found) !== JSON.stringify(this.found)) { this.found = found; this.emit('state'); }
    if (this.own) return this.own.program ? this.followOwn(groups) : undefined;
    // Seçildikten sonra penceresi olan bir program TCP sunucusu açtıysa oyunda "LAN'a aç" denmiştir.
    // Pencere yoksa, sunucu önceden açıksa ya da yalnız UDP varsa emin olunamaz; oyuncu listeden tek tıkla açar.
    for (const g of groups) {
      const fresh = g.window ? g.tcp.filter((p) => !this.baseline.has(key(g, p))) : [];
      if (!fresh.length) continue;
      for (const p of fresh) this.baseline.add(key(g, p));
      await this.openOwn(this.ownOf(g, fresh[0]));
      return;
    }
  }
  ownOf(g, first) {
    const tcp = g.tcp.includes(first) ? [first, ...g.tcp.filter((p) => p !== first)] : g.tcp;
    return cleanOwn({ ad: g.name, program: g.program, tcp, udp: g.udp.filter(stableUdp) });
  }
  /** Oyun kapanınca port da kapanır; oyun başka port kullanmaya başlarsa adres yenilenir. */
  async followOwn(groups) {
    const g = groups.find((x) => x.program === this.own.program);
    if (!g || !(this.own.tcp.length ? g.tcp.length : g.udp.some(stableUdp))) {
      if (++this.missing >= 2) { this.own = null; this.serverStatus({ status: 'kapali' }); }
      return;
    }
    this.missing = 0;
    const next = this.ownOf(g, this.own.tcp[0]);
    const ports = { tcp: next.tcp, udp: g.udp };
    if (JSON.stringify(ports) !== JSON.stringify(this.serverPorts)) { this.serverPorts = ports; await this.applyPorts(); }
    if (this.own && JSON.stringify([next.tcp, next.udp]) !== JSON.stringify([this.own.tcp, this.own.udp])) { this.own = next; this.serverStatus({ status: 'calisiyor' }); }
  }
  /** Aynı oyunun bu bilgisayarda dinlediği UDP portları: sunucu duyurusu ve yanıtları buraya gelir. */
  playerUdp(groups) {
    const want = this.room.server.game?.options?.program;
    return groups.find((g) => g.program === want && g.window)?.udp ?? [];
  }
  async setGamePorts(udp) {
    if (JSON.stringify(udp) === JSON.stringify(this.gamePorts.udp)) return;
    this.gamePorts = { tcp: [], udp };
    if (this.netState === 'hazir' && !this.closing) await this.applyPorts();
  }

  serverStatus(s) {
    this.lastServer = s;
    this.send({ t: 'sunucu', durum: s.status, mesaj: s.message ?? undefined, ilerleme: s.progress ?? undefined, kendi: this.own ?? this.managed ?? undefined, devret: this.passing || undefined });
    if (['kapali', 'hata'].includes(s.status)) this.managed = null;
    if (['kapali', 'hata'].includes(s.status) && (this.serverPorts.tcp.length || this.serverPorts.udp.length)) {
      this.serverPorts = { tcp: [], udp: [] };
      if (this.netState === 'hazir') this.applyPorts().catch(() => {});
    }
    this.emit('state');
  }

  /** Sunucu açılınca bağlantı adresini hazırlar, kapanınca bırakır. */
  async followServer() {
    try { await this.connectServer(); } catch (e) {
      // Ağ bir an hazır olmayabilir; adres bir daha hiç denenmezse kişi oda yenilenene kadar bağlanamaz.
      this.emit('log', `ag adresi: ${e.message}`);
      this.connectKey = undefined;
      clearTimeout(this.followTimer);
      if (!this.closing) this.followTimer = setTimeout(() => { if (!this.closing && this.room) this.followServer(); }, 3000);
      this.followTimer?.unref?.();
    }
  }
  async connectServer() {
    const { server, game } = this.room;
    const key = server.status === 'calisiyor' ? `${server.memberId}/${server.game?.id}/${server.game?.sha}/${JSON.stringify([server.game?.options?.tcp, server.game?.options?.udp])}` : null;
    if (key === this.connectKey) return;
    if (key && (this.netState !== 'hazir' || !this.self)) return; // ağ hazır olunca yeni durum mesajıyla denenir
    this.connectKey = key;
    await this.releaseConnect();
    if (!key) { this.emit('state'); return; }
    const found = this.findRecipe(server.game ?? game);
    const host = this.room.members.find((x) => x.id === server.memberId);
    if (!found || !host) { this.connect = { error: 'Bu oyunun tarifi sende yok; adres gösterilemiyor.' }; this.emit('state'); return; }
    const mine = host.id === this.self.id;
    const recipe = structuredClone(found.recipe);
    let address = this.network.bindIp;
    if (!mine) {
      const used = [];
      for (const p of recipe.portlar) {
        const original = p.port;
        for (const proto of p.protokol === 'ikisi' ? ['tcp', 'udp'] : [p.protokol]) {
          const ep = await this.network.endpoint(proto, host.ip, original, original).catch(() => this.network.endpoint(proto, host.ip, original));
          used.push([proto, host.ip, original]);
          address = ep.host;
          if (proto === (p.protokol === 'udp' ? 'udp' : 'tcp')) p.port = ep.port;
        }
      }
      this.connectUsed = used;
      this.discoveryPorts = recipePorts(found.recipe).discovery;
      if (this.discoveryPorts.udp.length) await this.applyPorts();
    }
    if (this.connectKey !== key) return;
    const options = resolveOptions(found.recipe, server.game?.options);
    this.connect = { address: fillTemplate(recipe.baglanti, { recipe, options, bindIp: address, address, version: server.game?.version ?? '' }), reachable: null, udp: recipe.portlar.every((p) => p.protokol === 'udp') };
    this.emit('state');
    const tcp = recipe.portlar.find((p) => p.protokol !== 'udp');
    this.connectTcp = tcp ? { host: address, port: tcp.port } : null;
    if (tcp) {
      for (let i = 0; i < 40 && !this.closing; i++) { // geç açılan yol da fark edilsin
        const ok = await this.probe(address, tcp.port);
        if (this.connectKey !== key || !this.connect) return;
        if (this.connect.reachable !== ok) { this.connect.reachable = ok; this.emit('state'); }
        if (ok) return;
        await new Promise((r) => setTimeout(r, 9000).unref());
        if (this.connectKey !== key || !this.connect) return;
      }
    }
  }
  async releaseConnect() {
    this.connect = null;
    const used = this.connectUsed ?? [];
    this.connectUsed = [];
    for (const a of used) await this.network.releaseEndpoint(...a);
    if (this.discoveryPorts.udp.length) {
      this.discoveryPorts = { tcp: [], udp: [] };
      if (this.netState === 'hazir') await this.applyPorts().catch(() => {});
    }
  }
  /** Adrese TCP ile ulaşılıyor mu? Basit modda yerel yönlendirme hep açıktır, bu yüzden kısa süre açık kaldığına bakılır. */
  async probe(host, port, tries = 6) {
    for (let i = 0; i < tries; i++) {
      const ok = await new Promise((res) => {
        const s = net.connect({ host, port });
        const t = setTimeout(() => { s.destroy(); res(true); }, 1500);
        const no = () => { clearTimeout(t); s.destroy(); res(false); };
        s.on('error', no);
        s.on('close', no);
        s.on('connect', () => { if (this.network.tun) { clearTimeout(t); s.destroy(); res(true); } });
      });
      if (ok) return true;
      await sleep(1000);
    }
    return false;
  }

  /** "Neden bağlanamıyorum?" için bu bilgisayardan görünenler. */
  async inspect() {
    const R = this.room, { server } = R, host = R.members.find((m) => m.id === (server.memberId ?? R.hostMemberId)), me = R.members.find((m) => m.id === this.self.id);
    const open = server.status === 'calisiyor', own = this.isHost ? this.own ?? this.managed : null, tcp = open && !this.isHost && this.netState === 'hazir' ? this.connectTcp : null;
    return {
      net: this.netState, netStep: this.netStep, netError: this.netError ?? null, isHost: this.isHost, hostName: host?.name ?? null, hostNet: host?.net ?? null, status: server.status,
      listening: own?.tcp.length ? await isListening([this.network.bindIp, '127.0.0.1'], own.tcp[0]) : null,
      program: this.network.tun ? own?.program ?? null : null, // basit bağlantıda Windows'un kuralları araya girmez
      waiting: R.members.filter((m) => m.online && m.net !== 'hazir').map((m) => m.name),
      reachable: tcp ? await this.probe(tcp.host, tcp.port, 2) : false, udp: open && Boolean(this.connect?.udp),
      relayed: !me?.owner && me?.path?.kind === 'aktarici', line: null,
    };
  }

  /** Her şeyi düzgünce kapatır; sunucu açıksa önce dünyayı kaydeder. */
  async shutdown() {
    this.closing = true;
    clearInterval(this.liveTimer);
    this.servers.off('line', this.onLine);
    this.updateWatch();
    await this.stopServer().catch(() => {});
    await this.closeMeasure().catch(() => {});
    await this.releaseConnect().catch(() => {});
    this.netState = 'kapali';
    await this.network.stop().catch(() => {});
    this.servers.off('status', this.onStatus); // eski odanın dinleyicisi yeni odaya karışmasın
  }
}

/** Minecraft sunucusu gerçekten yanıt veriyor mu? Sunucu listesindeki durum sorusu gönderilir; açık görünen yerel yönlendirme yetmez. */
export function answers({ host, port }, ms = 3500) {
  const name = Buffer.from(host), hello = Buffer.concat([Buffer.from([0, 0, name.length]), name, Buffer.from([port >> 8, port & 255, 1])]);
  return new Promise((res) => {
    const s = net.connect({ host, port }), done = (v) => { clearTimeout(t); s.destroy(); res(v); }, t = setTimeout(() => done(false), ms);
    s.on('error', () => done(false));
    s.on('close', () => done(false));
    s.on('data', () => done(true));
    s.on('connect', () => s.write(Buffer.concat([Buffer.from([hello.length]), hello, Buffer.from([1, 0])])));
  });
}

export { cleanText };
