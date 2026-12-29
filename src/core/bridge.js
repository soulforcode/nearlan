// iroh köprüsü: oda sahibini koddan bulur, uçtan uca şifreli bağlantı kurar.
// Aynı bağlantıda iki şey taşınır: sıralı akışta oda mesajları, datagramlarda EasyTier'in UDP trafiği.
// Datagram kullanıldığı için kaybolan bir paket arkasındaki oyun paketlerini bekletmez.
import dgram from 'node:dgram';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { joinProof, verifyProof } from './code.js';

const iroh = createRequire(import.meta.url)('@number0/iroh');
const { Endpoint, EndpointAddr, SecretKey, RelayMode } = iroh;

const ALPN = new Uint8Array(Buffer.from('nearlan/1'));
const KIND_ROOM = 0x52;
const MAX_LINE = 256 * 1024;
const CHUNK = 64 * 1024;

const bytes = (b) => new Uint8Array(b);
const NONE = new Uint8Array(0);
export const withTimeout = (p, ms, msg) => {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(msg)), ms); })])
    .finally(() => clearTimeout(t));
};

export async function bindEndpoint(secretKey, alpns, relayUrls) {
  const mode = relayUrls?.length ? RelayMode.customFromUrls(relayUrls) : undefined;
  return Endpoint.bind({ secretKey: bytes(secretKey), alpns }, mode);
}

/** Odaların buluştuğu sunucuya ulaşılıyor mu? Geçici bir kimlikle denenir, hiçbir odaya bağlanmaz. */
export async function canMeet(relayUrls, ms = 12000) {
  let ep;
  try {
    ep = await bindEndpoint(SecretKey.generate().toBytes(), [], relayUrls);
    await withTimeout(ep.online(), ms, 'AKTARICI_YOK');
    return true;
  } catch { return false; } finally { if (ep) await withTimeout(ep.close(), 3000, 'x').catch(() => {}); }
}

/** Satır başına bir JSON mesajı taşıyan akış. */
export class RoomChannel extends EventEmitter {
  constructor(bi, conn) {
    super();
    this.send_ = bi.send;
    this.recv = bi.recv;
    this.conn = conn;
    this.closed = false;
    this.queue = Promise.resolve();
  }
  send(msg) {
    if (this.closed) return;
    const line = bytes(Buffer.from(JSON.stringify(msg) + '\n', 'utf8'));
    this.queue = this.queue.then(() => this.send_.writeAll(line)).catch(() => this.close('gonderim'));
  }
  async pump(buffered = Buffer.alloc(0)) {
    let buf = buffered;
    try {
      for (;;) {
        let i;
        while ((i = buf.indexOf(10)) >= 0) {
          const line = buf.subarray(0, i).toString('utf8');
          buf = buf.subarray(i + 1);
          let msg;
          try { msg = JSON.parse(line); } catch { throw new Error('bozuk mesaj'); }
          if (msg && typeof msg === 'object') this.emit('message', msg);
        }
        if (buf.length > MAX_LINE) throw new Error('mesaj cok uzun');
        const chunk = await this.recv.read(CHUNK);
        if (!chunk || chunk.length === 0) break;
        buf = Buffer.concat([buf, Buffer.from(chunk)]);
      }
      this.close('bitti');
    } catch (e) {
      this.close(String(e?.message ?? e));
    }
  }
  close(reason = '') {
    if (this.closed) return;
    this.closed = true;
    // Kuyruktaki son mesajların gitmesi için kısa bir pay bırak.
    withTimeout(this.queue, 500, 'x').catch(() => {}).then(() => {
      setTimeout(() => { try { this.conn.close(0n, NONE); } catch { /* zaten kapalı */ } }, 150);
    });
    this.emit('close', reason);
  }
}

async function readExact(recv, n) {
  return Buffer.from(await recv.readExact(n));
}

const FRAG_HEADER = 3;
const MAX_FRAGS = 4;

/** Datagramı bağlantının izin verdiği boyuta böler. Başlık: oturum, ileti no, parça<<4|adet. */
export function fragment(session, msgId, data, maxSize) {
  const room = maxSize - FRAG_HEADER;
  const count = Math.max(1, Math.ceil(data.length / room));
  if (room < 200 || count > MAX_FRAGS) return [];
  const out = [];
  for (let i = 0; i < count; i++) {
    const part = data.subarray(i * room, (i + 1) * room);
    const pkt = new Uint8Array(FRAG_HEADER + part.length);
    pkt[0] = session; pkt[1] = msgId; pkt[2] = (i << 4) | count;
    pkt.set(part, FRAG_HEADER);
    out.push(pkt);
  }
  return out;
}

/** Parçaları birleştirir; eksik kalan iletiler sessizce atılır (UDP gibi). */
export class Reassembler {
  constructor() { this.pending = new Map(); }
  push(pkt) {
    if (pkt.length < FRAG_HEADER) return null;
    const session = pkt[0], count = pkt[2] & 15, index = pkt[2] >> 4;
    if (count < 1 || count > MAX_FRAGS || index >= count) return null;
    const body = Buffer.from(pkt.subarray(FRAG_HEADER));
    if (count === 1) return { session, data: body };
    const key = (session << 8) | pkt[1];
    let e = this.pending.get(key);
    if (!e || e.count !== count || e.parts[index]) {
      e = { count, got: 0, parts: new Array(count) };
      this.pending.delete(key);
      this.pending.set(key, e);
      if (this.pending.size > 64) this.pending.delete(this.pending.keys().next().value);
    }
    e.parts[index] = body;
    if (++e.got < count) return null;
    this.pending.delete(key);
    return { session, data: Buffer.concat(e.parts) };
  }
}

function datagramSender(conn) {
  let msgId = 0;
  return (session, data) => {
    try {
      const max = conn.maxDatagramSize();
      if (!max) return;
      msgId = (msgId + 1) & 255;
      for (const p of fragment(session, msgId, data, max)) conn.sendDatagram(p);
    } catch { /* bağlantı kapanıyor ya da tampon dolu: UDP gibi kaybolur */ }
  };
}

async function datagramLoop(conn, onPacket) {
  const asm = new Reassembler();
  for (;;) {
    let pkt;
    try { pkt = await conn.readDatagram(); } catch { return; }
    const msg = asm.push(pkt);
    if (msg) onPacket(msg.session, msg.data);
  }
}

export const bindUdp = () => new Promise((res, rej) => {
  const s = dgram.createSocket('udp4');
  s.once('error', rej);
  s.bind(0, '127.0.0.1', () => { s.removeListener('error', rej); s.on('error', () => {}); res(s); });
});

/** Oda sahibi tarafı: üyenin paketlerini yalnızca yerel EasyTier portuna taşır. Odaya alınmamış kişininkiler atılır. */
function serveNet(conn, easytierPort, allowed) {
  const sockets = new Map();
  const send = datagramSender(conn);
  datagramLoop(conn, async (session, data) => {
    if (!allowed()) return;
    let s = sockets.get(session);
    if (!s) {
      if (sockets.size >= 16) return;
      s = bindUdp().then((sock) => { sock.on('message', (m) => send(session, m)); return sock; });
      sockets.set(session, s);
    }
    (await s).send(data, easytierPort, '127.0.0.1', () => {});
  }).finally(() => { for (const p of sockets.values()) p.then((s) => s.close()).catch(() => {}); });
}

export function describePath(conn) {
  try {
    const sel = conn.paths().find((p) => p.isSelected) ?? conn.paths()[0];
    if (!sel) return { kind: 'bilinmiyor', rtt: null };
    return { kind: sel.isRelay ? 'aktarici' : 'dogrudan', rtt: sel.rttMs };
  } catch { return { kind: 'bilinmiyor', rtt: null }; }
}

/** Oda sahibinin tarafı. */
export class HostBridge extends EventEmitter {
  constructor({ room, easytierPort, relayUrls }) {
    super();
    Object.assign(this, { room, easytierPort, relayUrls });
    this.members = new Map();
    this.closed = false;
  }
  async start() {
    this.ep = await bindEndpoint(this.room.irohSecret, [ALPN], this.relayUrls);
    this.hostId = this.ep.id().toString();
    await withTimeout(this.ep.online(), 20000, 'AKTARICI_YOK');
    this.acceptLoop();
  }
  async acceptLoop() {
    while (!this.closed) {
      let inc;
      try { inc = await this.ep.acceptNext(); } catch { break; }
      if (!inc) break;
      this.handle(inc).catch(() => {});
    }
  }
  async handle(inc) {
    const accepting = await inc.accept();
    const conn = await withTimeout(accepting.connect(), 15000, 'el sikisma');
    const peerId = conn.remoteId().toString();
    // İlk akış oda kanalı olmalı ve kanıt içermeli; kanıtsız bağlantı hiçbir şeye erişemez.
    let first;
    try {
      first = await withTimeout(conn.acceptBi(), 10000, 'zaman');
      const kind = (await withTimeout(readExact(first.recv, 1), 5000, 'zaman'))[0];
      const proof = (await withTimeout(readExact(first.recv, 64), 5000, 'zaman')).toString('latin1');
      if (kind !== KIND_ROOM || !verifyProof(this.room.authKey, peerId, this.hostId, proof)) throw new Error('yetkisiz');
    } catch {
      try { conn.close(1n, NONE); } catch { /* */ }
      this.emit('rejected', peerId);
      return;
    }
    const channel = new RoomChannel(first, conn);
    this.members.set(channel, conn);
    channel.once('close', () => this.members.delete(channel));
    this.emit('member', { peerId, channel, conn });
    channel.pump();
    serveNet(conn, this.easytierPort, () => channel.allowed === true); // hedef sabit: üye başka porta ulaşamaz
    conn.closed().then(() => channel.close('koptu'), () => channel.close('koptu'));
  }
  async close() {
    this.closed = true;
    for (const ch of [...this.members.keys()]) ch.close('oda kapandi');
    await new Promise((r) => setTimeout(r, 300));
    if (this.ep) await withTimeout(this.ep.close(), 3000, 'x').catch(() => {});
  }
}

/** Odaya katılanın tarafı. Kopunca connect() yeniden çağrılabilir; yerel tünel portu değişmez. */
export class ClientBridge extends EventEmitter {
  /** sock: hazır tünel soketi (oda el değiştirse de portu aynı kalır); verilmezse kendisi açar. */
  constructor({ room, relayUrls, sock }) {
    super();
    Object.assign(this, { room, relayUrls, sock, shared: Boolean(sock) });
    this.closed = false;
    this.sessions = new Map();
    this.ports = new Map();
    this.next = 0;
  }
  async start(opts) {
    if (this.ep) return this.connect(opts);
    this.ep = await bindEndpoint(SecretKey.generate().toBytes(), [], this.relayUrls);
    this.hostKey = SecretKey.fromBytes(bytes(this.room.irohSecret)).public();
    this.hostId = this.hostKey.toString();
    this.selfId = this.ep.id().toString();
    // EasyTier bu yerel porta bağlanır; paketler oda sahibinin EasyTier'ine taşınır.
    this.sock ??= await bindUdp();
    this.tunnelPort = this.sock.address().port;
    this.sock.on('message', this.onNet = (m, r) => {
      let id = this.sessions.get(r.port);
      if (id === undefined) {
        id = this.next = (this.next + 1) & 15;
        this.sessions.delete(this.ports.get(id));
        this.sessions.set(r.port, id);
        this.ports.set(id, r.port);
      }
      this.sendNet?.(id, m);
    });
    await withTimeout(this.ep.online(), 20000, 'AKTARICI_YOK');
    return this.connect(opts);
  }
  async connect({ timeoutMs = 30000 } = {}) {
    const deadline = Date.now() + timeoutMs;
    let conn, last;
    while (!conn && Date.now() < deadline && !this.closed) {
      try {
        conn = await withTimeout(this.ep.connect(new EndpointAddr(this.hostKey), ALPN), 12000, 'zaman');
      } catch (e) {
        last = e;
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
    if (!conn) throw Object.assign(new Error('ODA_BULUNAMADI'), { cause: last });
    const bi = await conn.openBi();
    await bi.send.writeAll(bytes(Buffer.concat([
      Buffer.from([KIND_ROOM]),
      Buffer.from(joinProof(this.room.authKey, this.selfId, this.hostId), 'latin1'),
    ])));
    const channel = new RoomChannel(bi, conn);
    this.conn = conn;
    this.channel = channel;
    this.sendNet = datagramSender(conn);
    datagramLoop(conn, (id, data) => {
      const port = this.ports.get(id);
      if (port && !this.closed) this.sock.send(data, port, '127.0.0.1', () => {});
    });
    conn.closed().then(() => channel.close('koptu'), () => channel.close('koptu'));
    return channel;
  }
  /** Dinleyiciler bağlandıktan sonra çağrılır; önce çağrılırsa ilk mesaj kaçabilir. */
  run() { this.channel.pump(); }
  async close() {
    if (this.closed) return;
    this.closed = true;
    this.channel?.close('ayrildi');
    await new Promise((r) => setTimeout(r, 300));
    if (this.onNet) this.sock.off('message', this.onNet);
    if (!this.shared) this.sock?.close();
    if (this.ep) await withTimeout(this.ep.close(), 3000, 'x').catch(() => {});
  }
}
