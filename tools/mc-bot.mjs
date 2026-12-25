// Gerçek Minecraft sunucusuna yalnız giriş yapan deneme oyuncusu: oyun penceresi açılmaz, hesap kullanılmaz (sunucu hesapsız girişe açık olmalı).
// Hareket etmez; sunucu konumunu komutlarla değiştirir. Oyundaki "orada mısın" sorusuna yanıt vermez.
import net from 'node:net';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';

const varint = (n) => { const o = []; n >>>= 0; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return Buffer.from(o); };
const readVar = (b, at = 0) => { let n = 0; for (let i = 0; i < 5; i++) { if (at + i >= b.length) return null; const x = b[at + i]; n |= (x & 127) << (7 * i); if (!(x & 128)) return [n >>> 0, at + i + 1]; } throw new Error('varint'); };
const str = (s) => { const b = Buffer.from(s); return Buffer.concat([varint(b.length), b]); };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const hello = (host, port, protocol, next) => Buffer.concat([varint(0), varint(protocol), str(host), u16(port), varint(next)]);

class Wire {
  constructor(host, port, onPacket) {
    Object.assign(this, { buf: Buffer.alloc(0), limit: -1, onPacket });
    this.s = net.connect(port, host);
    this.s.on('data', (d) => { this.buf = Buffer.concat([this.buf, d]); try { this.drain(); } catch (e) { this.s.destroy(e); } });
    this.open = new Promise((ok, no) => { this.s.once('connect', ok); this.s.once('error', no); });
    this.closed = new Promise((r) => this.s.once('close', r));
    this.s.on('error', (e) => { this.error = e.message; });
  }
  send(body) {
    const zip = body.length >= this.limit, b = this.limit < 0 ? body : Buffer.concat([varint(zip ? body.length : 0), zip ? zlib.deflateSync(body) : body]);
    if (!this.s.destroyed) this.s.write(Buffer.concat([varint(b.length), b]));
  }
  drain() {
    for (;;) {
      const l = readVar(this.buf);
      if (!l || this.buf.length < l[1] + l[0]) return;
      let p = this.buf.subarray(l[1], l[1] + l[0]);
      this.buf = this.buf.subarray(l[1] + l[0]);
      if (this.limit >= 0 && !(this.fresh && p[0] === 2)) { const [n, at] = readVar(p); p = n ? zlib.inflateSync(p.subarray(at)) : p.subarray(at); }
      else if (this.fresh) this.raw = true; // 26.4: sıkıştırma ancak giriş onaylanınca başlar
      const [id, at] = readVar(p);
      this.onPacket(id, p.subarray(at));
    }
  }
}

/** Sunucunun sürümü. */
export async function status(host, port) {
  let done;
  const got = new Promise((r) => { done = r; }), w = new Wire(host, port, (id, b) => { const [n, at] = readVar(b); done(JSON.parse(b.subarray(at, at + n).toString()).version); });
  await w.open;
  w.send(hello(host, port, 0, 1));
  w.send(varint(0));
  const v = await Promise.race([got, w.closed.then(() => { throw new Error('sunucu yanıt vermedi'); })]);
  w.s.destroy();
  return v;
}

/** Oyuna girer; dönüş: { wire, left() }. Sunucu yaklaşık 30 saniye yanıt almazsa kendisi çıkarır, o zaman yeniden girilir. */
export async function join(host, port, name) {
  const { protocol } = await status(host, port), config = protocol >= 764;
  let phase = 'giris', ok, no, reason = null;
  const ready = new Promise((a, b) => { ok = a; no = b; });
  const w = new Wire(host, port, (id, b) => {
    if (phase === 'giris') {
      if (id === 0) reason = b.toString('utf8').slice(0, 300);
      else if (id === 1) no(new Error('sunucu hesap istiyor'));
      else if (id === 3) { [w.limit] = readVar(b); w.fresh = true; }
      else if (id === 2) { const { limit } = w; if (w.raw) w.limit = -1; w.fresh = false; if (config) { w.send(varint(3)); w.limit = limit; phase = 'ayar'; } else { phase = 'oyun'; ok(); } }
    } else if (phase === 'ayar') {
      if (id === 2) reason = b.toString('utf8').slice(0, 300);
      else if (id === 3) { w.send(varint(3)); phase = 'oyun'; ok(); }
      else if (id === 4) w.send(Buffer.concat([varint(4), b]));
      else if (id === 5) w.send(Buffer.concat([varint(5), b]));
      else if ((id === 14 || id === 15) && b.length < 200 && b.includes('core')) w.send(Buffer.concat([varint(7), varint(0)])); // bilinen paket yok: sunucu hepsini yollar
    }
  });
  w.closed.then(() => no(new Error(`${phase}: bağlantı kapandı ${reason ?? w.error ?? ''}`)));
  ready.catch(() => {});
  await w.open;
  w.send(hello(host, port, protocol, 2));
  const id = createHash('md5').update(`OfflinePlayer:${name}`).digest();
  w.send(Buffer.concat([varint(0), str(name), ...(config ? [] : [Buffer.from([1])]), id]));
  await Promise.race([ready, new Promise((_, r) => setTimeout(() => r(new Error(`${phase}: 20 sn içinde girilemedi`)), 20000).unref())]);
  return { protocol, closed: w.closed, get open() { return !w.s.destroyed; }, leave: () => w.s.destroy() };
}
