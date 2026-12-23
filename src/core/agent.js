// Her oyuncunun kendi bilgisayarındaki tarafı (oda sahibi dahil).
import { EventEmitter } from 'node:events';
import net from 'node:net';
import os from 'node:os';
import { MeasureServices, blast, pingTarget } from './measure.js';
import { PROTOCOL, cleanText } from './room-host.js';
import { fillTemplate, recipePorts, resolveOptions } from './recipes.js';
import { OWN_ID, OWN_SHA, cleanOwn, isListening, ownRecipe } from './own-server.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function machineSpecs() {
  const gb = (b) => Math.round((b / 1024 ** 3) * 10) / 10;
  return { ramGb: Math.round(os.totalmem() / 1024 ** 3), freeGb: gb(os.freemem()), cores: os.cpus().length };
}

const NET_ERRORS = {
  YONETICI_REDDEDILDI: 'Yönetici izni verilmedi.',
  AG_DOSYASI_YOK: 'Sanal ağ dosyaları eksik ya da değişmiş. Antivirüs silmiş olabilir.',
};

export class Agent extends EventEmitter {
  /**
   * network: SimpleNetwork ya da FullNetwork, startNet: ağ başlatma değerleri
   * getRecipes: () => [{ recipe, sha, approved }], servers: ServerManager
   */
  constructor({ name, network, startNet, getRecipes, servers }) {
    super();
    Object.assign(this, { name, network, startNet, getRecipes, servers });
    this.self = null;
    this.room = null;
    this.netState = 'kapali';
    this.serverPorts = { tcp: [], udp: [] };
    this.discoveryPorts = { tcp: [], udp: [] };
    this.measurePorts = { tcp: [], udp: [] };
    this.connect = null;
    this.lastServer = null;
    network.on('down', () => this.setNet('hata', 'Sanal ağ beklenmedik şekilde kapandı.'));
    servers.on('status', (s) => this.serverStatus(s));
  }

  attach(channel) {
    this.channel = channel;
    channel.on('message', (m) => {
      if (this.channel !== channel) return;
      this.handle(m).catch((e) => this.emit('log', `${m.t}: ${e.message}`));
    });
    channel.on('close', (reason) => { if (this.channel === channel) { this.channel = null; this.emit('disconnected', reason); } });
    channel.send({ t: 'merhaba', surum: PROTOCOL, ad: this.name, ozellikler: machineSpecs(), jeton: this.self?.token });
  }
  send(m) { this.channel?.send(m); }

  async handle(m) {
    switch (m.t) {
      case 'hosgeldin': {
        const first = !this.self;
        if (!first && this.self.ip !== m.ip) return this.emit('ended', 'YER_KAYBI'); // oda bu arada bizi çıkardı
        this.self = { id: m.id, ip: m.ip, token: m.jeton };
        this.emit('welcome', this.self, first);
        if (!first) {
          this.reportNet();
          if (this.lastServer && this.lastServer.status !== 'kapali') this.serverStatus(this.lastServer);
        }
        return;
      }
      case 'red': return this.emit('ended', m.neden);
      case 'atildin': return this.emit('ended', 'ATILDIN');
      case 'kapandi': return this.emit('ended', 'ODA_KAPANDI');
      case 'durum':
        this.room = m.oda;
        this.emit('state');
        return this.followServer();
      case 'sunucu.dur': return this.stopServer();
      case 'olc.kapat': return this.closeMeasure();
      case 'sor': {
        try { this.send({ t: 'yanit', no: m.no, veri: (await this.answer(m)) ?? null }); } catch (e) { this.send({ t: 'yanit', no: m.no, hata: e.message }); }
        return;
      }
      default:
    }
  }

  // ---- sanal ağ ----
  setNet(state, error = null) {
    this.netState = state;
    this.netError = error;
    this.reportNet();
    this.emit('state');
  }
  reportNet() {
    this.send({ t: 'ag', durum: this.netState, kip: this.network.tun ? 'tam' : 'basit', hata: this.netError ?? undefined });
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
        this.setNet('hata', NET_ERRORS[e.message] ?? 'Sanal ağ kurulamadı.');
        throw e;
      }
    })().finally(() => { this.netStarting = null; });
    return this.netStarting;
  }
  /** Ağ türü değişince (ör. yönetici izni verilmeyince) kullanılır. */
  replaceNetwork(network) {
    this.network.removeAllListeners('down');
    this.network = network;
    network.on('down', () => this.setNet('hata', 'Sanal ağ beklenmedik şekilde kapandı.'));
  }
  async setReady(value) {
    if (value) await this.startNetwork();
    this.send({ t: 'hazir', deger: value });
  }
  applyPorts() {
    const all = [this.serverPorts, this.discoveryPorts, this.measurePorts];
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

  async startServer({ consent = false, own = null } = {}) {
    if (!this.isHost) throw new Error('SEN_SECILMEDIN');
    const game = this.room.game;
    if (game?.id === OWN_ID) return this.openOwn(cleanOwn(own));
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
  /** Oyuncunun kendi açtığı sunucunun portunu odaya açar; oyuna ya da başka bir programa dokunmaz. */
  async openOwn(own) {
    if (this.own || !['kapali', 'hata'].includes(this.servers.status)) throw new Error('SUNUCU_ACIK');
    await this.startNetwork();
    // Yanlış yazılan port boş yere açılmasın. UDP'de dinleyen olup olmadığı dışarıdan anlaşılamaz.
    if (own.protokol !== 'udp' && !(await isListening([this.network.bindIp, '127.0.0.1'], own.port))) {
      this.serverStatus({ status: 'hata', message: `Bu bilgisayarda ${own.port} portunda açık bir sunucu bulunamadı. Önce oyunda sunucuyu aç, sonra yazdığı portu buraya gir.` });
      throw new Error('SUNUCU_BULUNAMADI');
    }
    this.serverPorts = recipePorts(ownRecipe(own)).server;
    await this.applyPorts();
    this.own = own;
    this.serverStatus({ status: 'calisiyor' });
  }
  stopServer() {
    if (!this.own) return this.servers.stop();
    this.own = null;
    this.serverStatus({ status: 'kapali' });
    return Promise.resolve();
  }

  serverStatus(s) {
    this.lastServer = s;
    this.send({ t: 'sunucu', durum: s.status, mesaj: s.message ?? undefined, ilerleme: s.progress ?? undefined, kendi: this.own ?? undefined });
    if (['kapali', 'hata'].includes(s.status) && (this.serverPorts.tcp.length || this.serverPorts.udp.length)) {
      this.serverPorts = { tcp: [], udp: [] };
      if (this.netState === 'hazir') this.applyPorts().catch(() => {});
    }
    this.emit('state');
  }

  /** Sunucu açılınca bağlantı adresini hazırlar, kapanınca bırakır. */
  async followServer() {
    const { server, game } = this.room;
    const key = server.status === 'calisiyor' ? `${server.memberId}/${server.game?.id}/${server.game?.sha}/${server.game?.options?.port ?? ''}` : null;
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
    if (tcp) {
      const ok = await this.probe(address, tcp.port);
      if (this.connectKey === key && this.connect) { this.connect.reachable = ok; this.emit('state'); }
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

  /** Her şeyi düzgünce kapatır; sunucu açıksa önce dünyayı kaydeder. */
  async shutdown() {
    this.closing = true;
    await this.stopServer().catch(() => {});
    await this.closeMeasure().catch(() => {});
    await this.releaseConnect().catch(() => {});
    this.netState = 'kapali';
    await this.network.stop().catch(() => {});
  }
}

export { cleanText };
