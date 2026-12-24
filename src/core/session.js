// Oda oturumu: köprü + oda + üye tarafını birleştirir. Arayüz yalnızca bunu kullanır.
import { EventEmitter } from 'node:events';
import { deriveRoom, generateCode, parseCode } from './code.js';
import { Agent } from './agent.js';
import { RoomHost } from './room-host.js';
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
  KOD_GECERSIZ: 'Bu kod geçerli değil. Bir harfi yanlış yazmış olabilirsin.',
  BAGLANTI_YOK: 'Oda sahibine yeniden ulaşılamadı. Her şey düzgünce kapatıldı.',
};

export class Session extends EventEmitter {
  /** deps: { createNetwork(mode), createBridge?, servers, getRecipes, name, mode, relayUrls, retryMs?, hostOptions? } */
  constructor(deps) {
    super();
    this.deps = deps;
    this.stage = 'baglaniyor';
    this.retryMs = deps.retryMs ?? 90000;
  }
  makeAgent(startNet) {
    const { name, servers, getRecipes, createNetwork, mode, scanGames, internet, watchMs, modKey, hasLooks, peerId, liveMs } = this.deps;
    this.agent = new Agent({ name, servers, getRecipes, network: createNetwork(mode), startNet, scanGames, internet, watchMs, modKey, hasLooks, peerId, liveMs });
    this.agent.on('state', () => this.emit('state'));
    this.agent.on('log', (l) => this.emit('log', l));
    this.agent.on('chat', (l) => this.emit('chat', l));
    this.agent.on('ended', (why) => this.finish(why));
  }

  async create() {
    this.owner = true;
    this.room = await deriveRoom(generateCode());
    this.code = this.room.code;
    const port = await freeUdpPort();
    this.host = new RoomHost({ subnetByte: this.room.subnetByte, ...this.deps.hostOptions });
    this.host.on('log', (l) => this.emit('log', l));
    this.bridge = this.deps.createBridge('host', { room: this.room, easytierPort: port, relayUrls: this.deps.relayUrls });
    this.bridge.on('member', ({ channel, conn, path }) => this.host.addChannel(channel, { path: path ?? (() => this.deps.describePath?.(conn) ?? null) }));
    try { await this.bridge.start(); } catch (e) { this.host.close(); await this.bridge.close(); throw e; }
    this.makeAgent(() => ({ room: this.room, listenPort: port }));
    const [mine, theirs] = localPair();
    const welcome = new Promise((r) => this.agent.once('welcome', r));
    this.host.addChannel(theirs, { owner: true });
    this.agent.attach(mine);
    await welcome;
    this.stage = 'odada';
    this.emit('state');
    // Diğerlerinin sanal ağa girebilmesi için oda sahibinin ağı hemen kurulur.
    this.startNetworkWithFallback().catch(() => {});
  }

  async join(input) {
    this.owner = false;
    const code = parseCode(input);
    if (!code) throw new Error('KOD_GECERSIZ');
    this.room = await deriveRoom(code);
    this.code = code;
    this.bridge = this.deps.createBridge('client', { room: this.room, relayUrls: this.deps.relayUrls });
    let channel;
    try { channel = await this.bridge.start({ timeoutMs: 25000 }); } catch (e) { await this.bridge.close(); throw e; }
    this.makeAgent(() => ({ room: this.room, peerPort: this.bridge.tunnelPort }));
    this.agent.on('disconnected', () => this.reconnect());
    const welcome = new Promise((res, rej) => {
      this.agent.once('welcome', res);
      this.once('ending', (why) => rej(new Error(why)));
      setTimeout(() => rej(new Error('ODA_BULUNAMADI')), 15000);
    });
    this.agent.attach(channel);
    this.bridge.run();
    try { await welcome; } catch (e) { await this.finish(e.message, { silent: true }); throw e; }
    this.stage = 'odada';
    this.emit('state');
  }

  async reconnect() {
    if (this.over || this.stage !== 'odada') return;
    this.stage = 'koptu';
    this.emit('state');
    const end = Date.now() + this.retryMs;
    while (!this.over && Date.now() < end) {
      try {
        const channel = await this.bridge.connect({ timeoutMs: Math.min(15000, end - Date.now()) });
        if (this.over) return;
        this.stage = 'odada';
        this.agent.attach(channel);
        this.bridge.run();
        this.emit('state');
        return;
      } catch { await new Promise((r) => setTimeout(r, 1000)); }
    }
    if (!this.over) await this.finish('BAGLANTI_YOK');
  }

  /** Yönetici izni verilmezse basit moda geçer; oyuncu dışarıda kalmaz. */
  async startNetworkWithFallback() {
    try { await this.agent.startNetwork(); } catch (e) {
      if (!this.agent.network.tun || e.message !== 'YONETICI_REDDEDILDI') throw e;
      this.agent.replaceNetwork(this.deps.createNetwork('basit'));
      this.fallback = true;
      await this.agent.startNetwork();
    }
  }
  async setReady(value) {
    if (value) await this.startNetworkWithFallback();
    await this.agent.setReady(value);
  }

  /** Kullanıcı kendi isteğiyle ayrılıyor. */
  leave() {
    this.agent?.send({ t: 'ayril' });
    return this.finish('AYRILDIN', { silent: true });
  }

  /** Bütün kapanışlar buradan geçer. */
  finish(why, { silent = false } = {}) {
    if (this.over) return this.over;
    this.stage = 'kapaniyor';
    this.over = (async () => {
      this.emit('state');
      this.host?.close();
      if (this.agent) await this.agent.shutdown();
      await this.bridge?.close();
      this.stage = 'bitti';
      if (!silent) this.emit('ended', why);
    })();
    // join() sırasındaki retler beklemeden bildirilir.
    if (!silent) this.emit('ending', why);
    return this.over;
  }
}
