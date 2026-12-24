// Kişiden kişiye bağlantı (iroh): arkadaş listesi, davet, dosya ve dünya aktarımı buradan geçer.
// Her uygulamanın kalıcı bir kimliği vardır; bağlanan kişinin kimliğini iroh doğrular, taklit edilemez.
// Yalnızca arkadaşlar ve o an aynı odada olanlar bağlanabilir.
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { RoomChannel, bindEndpoint, describePath, withTimeout } from './bridge.js';

const { EndpointAddr, EndpointId, SecretKey } = createRequire(import.meta.url)('@number0/iroh');
const ALPN = new Uint8Array(Buffer.from('nearlan-peer/1'));
const CHUNK = 256 * 1024;
const NONE = new Uint8Array(0);
/** Doğrudan yol kurulamayınca ücretsiz aktarıcı büyük dosyayla yorulmaz. */
export const RELAY_LIMIT = 100 * 1024 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const line = (o) => new Uint8Array(Buffer.from(JSON.stringify(o) + '\n', 'utf8'));

export const isPeerId = (s) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
export const newSecret = () => Buffer.from(SecretKey.generate().toBytes()).toString('base64');
export const peerIdOf = (secret) => SecretKey.fromBytes(new Uint8Array(Buffer.from(secret, 'base64'))).public().toString();

async function readLine(recv, max = 8192) {
  let buf = Buffer.alloc(0);
  for (;;) {
    const i = buf.indexOf(10);
    if (i >= 0) return [JSON.parse(buf.subarray(0, i).toString('utf8')), buf.subarray(i + 1)];
    if (buf.length > max) throw new Error('mesaj cok uzun');
    const c = await withTimeout(recv.read(4096), 20000, 'zaman');
    if (!c?.length) throw new Error('bitti');
    buf = Buffer.concat([buf, Buffer.from(c)]);
  }
}

export class PeerNode extends EventEmitter {
  /** allow(id): bu kişi bağlanabilir mi; serve(id, istek): { file, size } ya da hata. Olaylar: message, online, offline */
  constructor({ secret, relayUrls, allow, serve }) {
    super();
    Object.assign(this, { secret, relayUrls, allow, serve, id: peerIdOf(secret) });
    this.links = new Map(); // kimlik -> Set<{ conn, channel }>
    this.dialing = new Map();
  }
  start() {
    this.starting ??= (async () => {
      const ep = await bindEndpoint(Buffer.from(this.secret, 'base64'), [ALPN], this.relayUrls);
      this.ep = ep;
      this.beat = setInterval(() => { for (const id of this.links.keys()) this.send(id, { t: 'nabiz' }); }, 10000);
      this.acceptLoop(ep);
      await withTimeout(ep.online(), 20000, 'AKTARICI_YOK').catch(() => {});
      return ep;
    })().catch((e) => { this.starting = null; throw e; });
    return this.starting;
  }
  get running() { return Boolean(this.starting); }
  async stop() {
    const s = this.starting;
    this.starting = null;
    if (!s) return;
    const ep = await s.catch(() => null);
    clearInterval(this.beat);
    for (const set of this.links.values()) for (const l of [...set]) l.channel.close('kapandi');
    if (this.ep === ep) this.ep = null;
    await sleep(200);
    if (ep) await withTimeout(ep.close(), 3000, 'x').catch(() => {});
  }
  async acceptLoop(ep) {
    while (this.ep === ep) {
      let inc;
      try { inc = await ep.acceptNext(); } catch { break; }
      if (!inc) break;
      this.incoming(inc).catch(() => {});
    }
  }
  async incoming(inc) {
    const conn = await withTimeout((await inc.accept()).connect(), 15000, 'el sikisma');
    const id = conn.remoteId().toString();
    if (!this.allow(id)) { conn.close(1n, NONE); return; }
    this.streams(id, conn);
  }
  /** Karşı tarafın açtığı akışlar: biri kalıcı mesaj kanalı, diğerleri dosya isteği. */
  async streams(id, conn) {
    let busy = 0;
    for (;;) {
      let bi;
      try { bi = await conn.acceptBi(); } catch { return; }
      if (busy >= 6) { bi.send.reset(1n).catch(() => {}); continue; }
      busy++;
      this.stream(id, conn, bi).catch(() => {}).finally(() => { busy--; });
    }
  }
  async stream(id, conn, bi) {
    const [first, rest] = await readLine(bi.recv);
    if (first?.t === 'kanal') { this.link(id, conn, new RoomChannel(bi, conn), rest); return; }
    let src;
    try {
      if (!this.allow(id)) throw new Error('YOK');
      src = await this.serve(id, first);
    } catch (e) { await bi.send.writeAll(line({ hata: /^[A-Z_]+$/.test(e.message) ? e.message : 'YOK' })); await bi.send.finish(); return; }
    try {
      await bi.send.writeAll(line({ boyut: src.size }));
      const began = Date.now(); // rate: saniyede en çok bu kadar bayt; oyun sürerken hat dolmasın
      let sent = 0;
      if (src.size) for await (const c of createReadStream(src.file, { highWaterMark: CHUNK, end: src.size - 1 })) { await bi.send.writeAll(new Uint8Array(c)); sent += c.length; src.onProgress?.(sent / src.size); if (src.rate) await sleep(Math.max(0, began + (1000 * sent) / src.rate - Date.now())); }
      await bi.send.finish();
      await withTimeout(bi.send.stopped(), 60000, 'zaman').catch(() => {}); // karşı taraf hepsini okuyana kadar bağlantı tutulur
    } catch (e) { bi.send.reset(1n).catch(() => {}); throw e; } finally { src.done?.(); }
  }
  link(id, conn, channel, rest) {
    const l = { conn, channel };
    const set = this.links.get(id) ?? new Set();
    const first = !set.size;
    set.add(l);
    this.links.set(id, set);
    channel.on('message', (m) => { if (m.t !== 'nabiz') this.emit('message', id, m); });
    channel.once('close', () => {
      set.delete(l);
      if (!set.size && this.links.get(id) === set) { this.links.delete(id); this.emit('offline', id); }
    });
    conn.closed().then(() => channel.close('koptu'), () => channel.close('koptu'));
    channel.pump(rest);
    if (first) this.emit('online', id);
    return l;
  }
  isLinked(id) { return this.links.has(id); }
  send(id, m) {
    const l = [...(this.links.get(id) ?? [])].at(-1);
    l?.channel.send(m);
    return Boolean(l);
  }
  /** Bağlantı varsa onu verir, yoksa kurar. */
  connect(id, timeoutMs = 15000) {
    const had = [...(this.links.get(id) ?? [])].at(-1);
    if (had) return Promise.resolve(had);
    if (!this.dialing.has(id)) {
      this.dialing.set(id, (async () => {
        const ep = await this.start();
        const conn = await withTimeout(ep.connect(new EndpointAddr(EndpointId.fromString(id)), ALPN), timeoutMs, 'KISI_YOK');
        const bi = await withTimeout(conn.openBi(), 10000, 'KISI_YOK');
        await bi.send.writeAll(line({ t: 'kanal' }));
        const l = this.link(id, conn, new RoomChannel(bi, conn), Buffer.alloc(0));
        this.streams(id, conn);
        return l;
      })().catch(() => { throw new Error('KISI_YOK'); }).finally(() => this.dialing.delete(id)));
    }
    return this.dialing.get(id);
  }

  /** Karşıdan dosya alır. Şifreleme ve bütünlük iroh'tadır; burada boyut denetlenir, özet çağırana verilir. */
  async fetch(id, request, { dest, maxSize, onProgress, signal }) {
    const { conn } = await this.connect(id);
    const bi = await withTimeout(conn.openBi(), 10000, 'KISI_YOK');
    let fh;
    const stop = () => { bi.recv.stop(1n).catch(() => {}); };
    try {
      await bi.send.writeAll(line(request));
      const [head, rest] = await readLine(bi.recv);
      if (head.hata) throw new Error(/^[A-Z_]+$/.test(head.hata) ? head.hata : 'YOK');
      const size = head.boyut;
      if (!Number.isInteger(size) || size < 0 || size > maxSize) throw new Error('BOYUT_UYUSMADI');
      if (size > RELAY_LIMIT) {
        for (let i = 0; i < 25 && describePath(conn).kind !== 'dogrudan'; i++) await sleep(300);
        if (describePath(conn).kind !== 'dogrudan') throw new Error('AKTARICI_BUYUK');
      }
      fh = await fs.open(dest, 'w');
      const h = createHash('sha256');
      let got = 0;
      const put = async (c) => {
        got += c.length;
        if (got > size) throw new Error('BOYUT_UYUSMADI');
        h.update(c);
        await fh.write(c);
        onProgress?.(size ? got / size : 1);
      };
      if (rest.length) await put(rest);
      while (got < size) {
        if (signal?.aborted) throw new Error('IPTAL');
        const c = await withTimeout(bi.recv.read(CHUNK), 30000, 'AKTARIM_KOPTU');
        if (!c?.length) throw new Error('AKTARIM_KOPTU');
        await put(Buffer.from(c));
      }
      return { size, sha256: h.digest('hex') };
    } catch (e) {
      stop();
      if (fh) { await fh.close(); fh = null; await fs.rm(dest, { force: true }); }
      throw signal?.aborted ? new Error('IPTAL') : /^[A-Z_]+$/.test(e.message) ? e : new Error('AKTARIM_KOPTU', { cause: e });
    } finally { await fh?.close(); bi.send.finish().catch(() => {}); }
  }
}
