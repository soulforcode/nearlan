// Oda oturumu: köprü + oda + üye tarafını birleştirir. Arayüz yalnızca bunu kullanır.
// Oda sahibi giderse oda sıradaki üyede sürer: oda kimliği koddan türediği için herkes aynı kodla onu bulur.
import { EventEmitter } from 'node:events';
import { deriveRoom, generateCode, joinProof, parseCode, verifyProof } from './code.js';
import { Agent } from './agent.js';
import { RoomHost } from './room-host.js';
import { bindUdp } from './bridge.js';
import { freeUdpPort } from './easytier.js';

/** Oda sahibinin kendi uygulaması içindeki sanal kanal çifti. */
export function localPair() {
  const make = () => Object.assign(new EventEmitter(), {
    closed: false,
    send(msg) {
      if (this.closed) return;
      const copy = JSON.parse(JSON.stringify(msg));
      queueMicrotask(() => { if (!this.other.closed) this.other.emit('message', copy); });
    },
    close(reason = '') {
      if (this.closed) return;
      this.closed = true;
      queueMicrotask(() => { this.emit('close', reason); this.other.close(reason); });
    },
  });
  const a = make(), b = make();
  a.other = b;
  b.other = a;
  return [a, b];
}

export const END_TEXT = {
  ODA_KAPANDI: 'Oda sahibi odayı kapattı.',
  ATILDIN: 'Oda sahibi seni odadan çıkardı.',
  ODA_DOLU: 'Oda dolu.',
  SURUM_FARKLI: 'Uygulama sürümün oda sahibininkinden farklı. İkiniz de aynı sürümü kullanmalısınız.',
  YER_KAYBI: 'Bağlantın uzun süre kopuk kaldı. Kodla yeniden katılabilirsin.',
  ODA_BULUNAMADI: 'Oda bulunamadı. Kod doğruysa oda sahibinin uygulaması kapalı olabilir.',
  AKTARICI_YOK: 'Buluşma sunucusuna ulaşılamadı. İnternet bağlantını kontrol et.',
  IZIN_VERILMEDI: 'Giriş isteğin kabul edilmedi.',
  IZIN_YOK: 'Giriş isteğine yanıt gelmedi. Yeniden isteyebilirsin.',
  ISTEK_YARIM: 'Yanıt gelmeden bağlantı koptu. Yeniden izin iste.',
  KOD_GECERSIZ: 'Bu kod geçerli değil. Bir harfi yanlış yazmış olabilirsin.',
  BAGLANTI_YOK: 'Oda sahibine yeniden ulaşılamadı. Her şey düzgünce kapatıldı.',
};

export class Session extends EventEmitter {
  /**
   * deps: { createNetwork(mode), createBridge?, servers, getRecipes, name, mode, relayUrls, retryMs?, hostOptions?, peerId?, tell?(kişi, mesaj) }
   * heirMs: oda sahibi bu süre dönmezse sıradaki üye odayı sürdürür; sonrakiler heirStepMs arayla dener.
   */
  constructor(deps) {
    super();
    this.deps = deps;
    this.stage = 'baglaniyor';
    this.retryMs = deps.retryMs ?? 90000;
    this.heirMs = deps.heirMs ?? 25000; // kopma zaten yaklaşık 30 saniyelik sessizlikten sonra anlaşılır
    this.heirStepMs = deps.heirStepMs ?? 20000;
    this.former = new Set(); // odada görülen kişilerin kimlikleri: oda başkasına geçtiyse onlar haber verir
  }
  makeAgent() {
    const { name, servers, getRecipes, createNetwork, mode, scanGames, internet, watchMs, modKey, modFit, getFace, getPhoto, getRound, getFrame, getMove, hasLooks, peerId, liveMs, readLoad } = this.deps;
    // Herkes hem dinler hem oda sahibine giden tüneli bilir; oda el değiştirince ağın yeniden kurulması gerekmez.
    const startNet = () => ({ room: this.room, listenPort: this.port, peerPort: this.tunnel.address().port });
    this.agent = new Agent({ name, servers, getRecipes, network: createNetwork(mode), startNet, scanGames, internet, watchMs, modKey, modFit, getFace, getPhoto, getRound, getFrame, getMove, hasLooks, peerId, liveMs, readLoad });
    this.agent.on('state', () => this.emit('state'));
    this.agent.on('log', (l) => this.emit('log', l));
    this.agent.on('chat', (l) => this.emit('chat', l));
    this.agent.on('strain', (k) => this.emit('strain', k));
    this.agent.on('ended', (why) => this.finish(why));
    this.agent.on('disconnected', () => { if (!this.host) this.reconnect(); });
  }
  async openPorts() { this.port = await freeUdpPort(); this.tunnel = await bindUdp(); }
  closePorts() { try { this.tunnel?.close(); } catch { /* zaten kapalı */ } }
  clientBridge() { return this.deps.createBridge('client', { room: this.room, relayUrls: this.deps.relayUrls, sock: this.tunnel }); }

  /** Odayı bu bilgisayarda açar. Başarısız olursa hiçbir şey değişmez. */
  async openHost(host) {
    const bridge = this.deps.createBridge('host', { room: this.room, easytierPort: this.port, relayUrls: this.deps.relayUrls });
    host.on('log', (l) => this.emit('log', l));
    host.on('changed', () => { for (const m of host.members.values()) if (m.peer) this.former.add(m.peer); });
    bridge.on('member', ({ channel, conn, path }) => host.addChannel(channel, { path: path ?? (() => this.deps.describePath?.(conn) ?? null) }));
    try { await bridge.start(); } catch (e) { host.close({ silent: true }); await bridge.close(); throw e; }
    this.bridge = bridge;
    this.host = host;
    this.owner = true;
  }
  /** Oda sahibinin kendisi de odaya uygulama içinden katılır. */
  async joinOwn() {
    const [mine, theirs] = localPair();
    const welcome = new Promise((r) => this.agent.once('welcome', r));
    this.host.addChannel(theirs, { owner: true });
    this.agent.attach(mine);
    await welcome;
    this.stage = 'odada';
    this.emit('state');
  }

  async create() {
    this.room = await deriveRoom(generateCode());
    this.code = this.room.code;
    await this.openPorts();
    try { await this.openHost(new RoomHost({ subnetByte: this.room.subnetByte, ...this.deps.hostOptions })); } catch (e) { this.closePorts(); throw e; }
    this.makeAgent();
    await this.joinOwn();
    // Diğerlerinin sanal ağa girebilmesi için oda sahibinin ağı hemen kurulur.
    this.startNetworkWithFallback().catch(() => {});
  }

  /** pass: arkadaş davetiyle gelen geçiş. Yoksa ve oda izin istiyorsa yanıt gelene kadar beklenir. */
  async join(input, { pass = null } = {}) {
    this.owner = false;
    const code = parseCode(input);
    if (!code) throw new Error('KOD_GECERSIZ');
    this.room = await deriveRoom(code);
    this.code = code;
    await this.openPorts();
    this.bridge = this.clientBridge();
    let channel;
    try { channel = await this.bridge.start({ timeoutMs: 25000 }); } catch (e) { await this.bridge.close(); this.closePorts(); throw e; }
    this.makeAgent();
    this.agent.pass = pass;
    const welcome = new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('ODA_BULUNAMADI')), 15000);
      this.agent.once('welcome', () => { clearTimeout(t); res(); });
      this.agent.once('asking', (who) => { clearTimeout(t); this.waiting = { who }; this.stage = 'izin'; this.emit('state'); });
      this.agent.once('disconnected', () => { if (this.stage !== 'kapaniyor') rej(new Error(this.waiting ? 'ISTEK_YARIM' : 'ODA_BULUNAMADI')); }); // kapanışın nedenini 'ending' söyler
      this.once('ending', (why) => rej(new Error(why)));
    });
    this.agent.attach(channel);
    this.bridge.run();
    try { await welcome; } catch (e) { await this.finish(e.message, { silent: true }); throw e; }
    this.waiting = null;
    this.stage = 'odada';
    this.emit('state');
  }

  /** İzin beklerken vazgeçti. */
  cancel() { if (this.stage === 'izin') this.finish('IPTAL'); }

  async reconnect() {
    if (this.over || this.stage !== 'odada') return;
    this.stage = 'koptu';
    this.emit('state');
    const began = Date.now(), v = this.agent.vault, turn = v ? v.order.indexOf(this.agent.self?.id) : -1;
    // Odayı sürdürebilecek biri varsa o devralana kadar beklemeye değer.
    const end = began + this.retryMs * (v || this.agent.room?.heirs?.length ? 5 / 3 : 1);
    const mine = turn < 0 ? Infinity : v.now ? began : began + this.heirMs + turn * this.heirStepMs;
    while (!this.over && Date.now() < end) {
      if (Date.now() >= mine && await this.takeOver(v)) return;
      if (this.over) return;
      try {
        const wait = Math.min(15000, end - Date.now(), Date.now() < mine ? Math.max(500, mine - Date.now()) : 8000);
        const channel = await (this.fresh ? this.bridge.start({ timeoutMs: wait }) : this.bridge.connect({ timeoutMs: wait }));
        this.fresh = false;
        if (this.over) return;
        this.stage = 'odada';
        this.agent.attach(channel);
        this.bridge.run();
        this.emit('state');
        return;
      } catch { await new Promise((r) => setTimeout(r, Math.min(1000, this.retryMs / 5))); }
    }
    if (!this.over) await this.finish('BAGLANTI_YOK');
  }

  // ---- odanın el değiştirmesi ----
  /** Sıra bizde: oda sahibinden kalan bilgilerle odayı burada sürdürür. */
  async takeOver(v) {
    const client = this.bridge, { data } = v;
    let host = null;
    try {
      host = new RoomHost({ subnetByte: this.room.subnetByte, ...this.deps.hostOptions, restore: data, self: this.agent.self.id });
      await this.openHost(host);
    } catch (e) { host?.close({ silent: true }); this.emit('log', `oda devralınamadı: ${e.message}`); return false; }
    if (this.over) { host.close({ silent: true }); await this.bridge.close(); return true; }
    this.agent.vault = null;
    await client.close();
    await this.joinOwn();
    this.emit('log', 'oda devralındı');
    this.emit('inherited');
    if (!v.now) this.claim(data.members.find((m) => m.id === data.owner)?.peer);
    return true;
  }
  /** Eski oda sahibinin interneti sonradan gelebilir: aynı kodla iki oda olmasın diye odanın artık burada olduğu ona söylenir. */
  claim(peer) {
    if (!peer || !this.deps.tell || !this.deps.peerId) return;
    const say = () => {
      const { mcs } = this.host ?? {};
      if (!this.host || [...this.host.members.values()].some((m) => m.peer === peer && m.online)) return;
      this.deps.tell(peer, { t: 'odaBende', kanit: joinProof(this.room.authKey, this.deps.peerId, 'devir'), sunucu: mcs ? { oturum: mcs.oturum, sira: mcs.sira + (mcs.devir ? 1 : 0) } : null }).catch(() => {});
    };
    this.claimTimer = setInterval(say, this.deps.claimMs ?? 12000);
    this.claimTimer.unref?.();
    say();
  }
  /** Odadaki birinden, oda bağlantısı dışından gelen haber. peer kimliğini iroh doğrulamıştır. */
  async peerMessage(peer, m) {
    if (!['odaBende', 'odaHala'].includes(m?.t) || !this.host || this.over || this.asking || !this.former.has(peer) || !verifyProof(this.room.authKey, peer, 'devir', m.kanit)) return;
    if (m.t === 'odaHala') return this.demote();
    this.asking = true;
    // Üyeler hâlâ bizdeyse oda bizdedir; devralan geri çekilir.
    const alive = await this.host.alive(peer).finally(() => { this.asking = false; });
    if (this.over || !this.host) return;
    if (alive) { await this.deps.tell?.(peer, { t: 'odaHala', kanit: joinProof(this.room.authKey, this.deps.peerId, 'devir') }).catch(() => {}); return; }
    this.emit('moved', m.sunucu ?? null);
    await this.demote();
  }
  /** Oda artık başkasında: buradaki kapanır, aynı odaya üye olarak dönülür. */
  async demote() {
    const { host, bridge } = this;
    this.host = null;
    this.owner = false;
    clearInterval(this.claimTimer);
    host.close({ silent: true });
    const { channel } = this.agent;
    this.agent.channel = null;
    channel?.close('oda taşındı');
    await bridge.close();
    if (this.over) return;
    this.bridge = this.clientBridge();
    this.fresh = true;
    await this.reconnect();
  }

  /** Yönetici izni verilmezse, izin penceresi yanıtsız kalırsa ya da kişi isterse basit moda geçer; oyuncu dışarıda kalmaz. */
  async startNetworkWithFallback() {
    const { network } = this.agent;
    try { await this.agent.startNetwork(); } catch (e) {
      const why = { YONETICI_REDDEDILDI: 'izin', YARDIMCI_ACILMADI: 'izin', BASIT_SECILDI: 'secim' }[e.message];
      if (this.over || !network.tun || !why) throw e;
      if (this.agent.network === network) this.toBasic(why); // aynı ağı bekleyen başka bir iş çoktan geçmiş olabilir
      await this.agent.startNetwork();
    }
  }
  /** fallback: 'izin' (yönetici izni alınamadı) ya da 'secim' (kişi basit bağlantıyı seçti) */
  toBasic(why) {
    this.agent.replaceNetwork(this.deps.createNetwork('basit'));
    this.fallback = why;
  }
  /** Sanal ağ kurulamıyorsa ya da izin penceresi bulunamıyorsa: odadan çıkmadan basit bağlantıyla hazır olur. */
  async useBasic() {
    const { agent } = this;
    if (this.over || !agent?.network.tun) return;
    if (agent.netState === 'kuruluyor') {
      if (!agent.network.cancelWait?.('BASIT_SECILDI')) return; // izin verilmiş, kart kuruluyor
    } else {
      if (agent.netState !== 'hata') return;
      const old = agent.network;
      this.toBasic('secim');
      await old.stop().catch(() => {});
      if (this.over) return;
    }
    await this.setReady(true);
  }
  async setReady(value) {
    if (value) await this.startNetworkWithFallback();
    await this.agent.setReady(value);
  }

  /** Kullanıcı kendi isteğiyle ayrılıyor. Oda sahibiyse oda sıradaki kişide sürer; close: oda herkes için kapanır. */
  async leave({ close = false } = {}) {
    if (this.host && !close && !this.over) this.handed = await this.host.handOff().catch(() => null);
    if (!this.host) this.agent?.send({ t: 'ayril' });
    return this.finish('AYRILDIN', { silent: true });
  }

  /** Bütün kapanışlar buradan geçer. */
  finish(why, { silent = false } = {}) {
    if (this.over) return this.over;
    this.stage = 'kapaniyor';
    clearInterval(this.claimTimer);
    this.over = (async () => {
      this.emit('state');
      this.host?.close({ silent: Boolean(this.handed) });
      if (this.handed) { await this.bridge?.close(); if (this.agent) await this.agent.shutdown(); } // devralan beklemesin
      else { if (this.agent) await this.agent.shutdown(); await this.bridge?.close(); }
      this.closePorts();
      this.stage = 'bitti';
      if (!silent) this.emit('ended', why);
    })();
    // join() sırasındaki retler beklemeden bildirilir.
    if (!silent) this.emit('ending', why);
    return this.over;
  }
}
