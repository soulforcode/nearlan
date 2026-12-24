// Ölçüm: sanal ağ üzerinden gecikme, dalgalanma, kayıp (UDP yankı) ve hız (TCP).
import dgram from 'node:dgram';
import net from 'node:net';
import { lookup } from 'node:dns/promises';
import { randomBytes } from 'node:crypto';

const MAGIC = 'AE1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Ölçüm süresince açık kalan yankı ve hız alıcısı. */
export class MeasureServices {
  async open(bindIp) {
    this.results = new Map();
    this.sockets = new Set();
    this.udp = dgram.createSocket('udp4');
    this.udp.on('error', () => {});
    // Yalnızca kendi küçük paketlerimizi, aynı boyutta geri yollar.
    this.udp.on('message', (m, r) => {
      if (m.length <= 64 && m.subarray(0, 3).toString('latin1') === MAGIC) this.udp.send(m, r.port, r.address, () => {});
    });
    await new Promise((res, rej) => { this.udp.once('error', rej); this.udp.bind(0, bindIp, res); });
    this.tcp = net.createServer((s) => {
      this.sockets.add(s);
      let id = null, bytes = 0, first = 0;
      s.on('error', () => {});
      s.on('close', () => this.sockets.delete(s));
      s.on('data', (d) => {
        const now = performance.now();
        if (id === null) {
          id = d.subarray(0, 16).toString('latin1');
          if (!/^[0-9a-f]{16}$/.test(id) || this.results.size > 64) return s.destroy();
          first = now;
          bytes = d.length - 16;
        } else bytes += d.length;
        this.results.set(id, { bytes, ms: now - first });
      });
    });
    await new Promise((res, rej) => { this.tcp.once('error', rej); this.tcp.listen(0, bindIp, res); });
    return { udp: this.udp.address().port, tcp: this.tcp.address().port };
  }
  result(id) { return this.results.get(id) ?? { bytes: 0, ms: 0 }; }
  close() {
    for (const s of this.sockets ?? []) s.destroy();
    this.tcp?.close();
    try { this.udp?.close(); } catch { /* zaten kapalı */ }
  }
}

/** Bir adrese ardışık küçük paket yollayıp dönüşleri ölçer. */
export async function pingTarget({ host, port }, { count = 50, interval = 40, warmup = 5, wait = 900 } = {}) {
  const sock = dgram.createSocket('udp4');
  const sent = new Map();
  const rtt = new Array(count).fill(null);
  sock.on('error', () => {});
  sock.on('message', (m) => {
    const i = m.length >= 7 ? m.readInt32BE(3) : -1;
    if (i >= 0 && i < count && rtt[i] === null && sent.has(i)) rtt[i] = performance.now() - sent.get(i);
  });
  const packet = (i) => {
    const b = Buffer.alloc(48);
    b.write(MAGIC, 0, 'latin1');
    b.writeInt32BE(i, 3);
    return b;
  };
  try {
    // Isınma paketleri sayılmaz: yol ilk pakette kurulabilir.
    for (let i = 0; i < warmup; i++) { sock.send(packet(-1), port, host, () => {}); await sleep(100); }
    for (let i = 0; i < count; i++) {
      sent.set(i, performance.now());
      sock.send(packet(i), port, host, () => {});
      await sleep(interval);
    }
    await sleep(wait);
  } finally { sock.close(); }
  return summarize(rtt);
}

/** rtt dizisi: gelmeyen paketler null. */
export function summarize(rtt) {
  const ok = rtt.filter((x) => x !== null);
  const loss = rtt.length ? (100 * (rtt.length - ok.length)) / rtt.length : 100;
  if (!ok.length) return { ms: null, jitter: null, loss: 100 };
  const sorted = [...ok].sort((a, b) => a - b);
  let diff = 0, n = 0;
  for (let i = 1; i < rtt.length; i++) {
    if (rtt[i] !== null && rtt[i - 1] !== null) { diff += Math.abs(rtt[i] - rtt[i - 1]); n++; }
  }
  const round = (x) => Math.round(x * 10) / 10;
  return { ms: round(sorted[Math.floor(sorted.length / 2)]), jitter: round(n ? diff / n : 0), loss: round(loss) };
}

/** Bütün hedeflere aynı anda veri yollar: sunucu açan birinin yüküne benzer. */
export async function blast(targets, { ms = 3000, capMbps = 100, maxBytes = Infinity } = {}) {
  const chunk = randomBytes(16 * 1024); // sıkıştırılamayan veri
  const start = performance.now();
  const budget = () => Math.min(maxBytes, ((performance.now() - start) / 1000) * (capMbps * 125000) + chunk.length);
  let total = 0;
  await Promise.all(targets.map(({ host, port, id }) => new Promise((res) => {
    const s = net.connect({ host, port });
    let stopped = false;
    const stop = () => { if (!stopped) { stopped = true; clearTimeout(t); s.destroy(); res(); } };
    const t = setTimeout(stop, ms + 400);
    s.on('error', stop);
    s.on('close', stop);
    s.on('connect', async () => {
      s.write(Buffer.from(id, 'latin1'));
      while (!stopped && performance.now() - start < ms) {
        if (total >= budget()) {
          if (total >= maxBytes) break;
          await sleep(5);
          continue;
        }
        total += chunk.length;
        if (!s.write(chunk)) await new Promise((r) => { const go = () => { s.off('drain', go); s.off('close', go); r(); }; s.on('drain', go); s.on('close', go); });
        else await new Promise(setImmediate);
      }
      stop();
    });
  })));
}

export const newBlastId = () => randomBytes(8).toString('hex');
export const toMbps = ({ bytes, ms }) => (ms > 200 ? Math.round((bytes * 8) / ms / 100) / 10 : 0);

// Herkesin kendi internet hattı: Cloudflare'in en yakın STUN sunucusuna gidiş dönüş. Yalnızca IP adresini görür.
// Karşılaştırma adil olsun diye herkes aynı hizmete ölçer; başka sunucuya geçilmez.
const STUN = [['stun.cloudflare.com', 3478]];
async function pingStun([host, port], { count, interval, wait }) {
  const { address } = await lookup(host, { family: 4 });
  const sock = dgram.createSocket('udp4');
  const sent = new Map(), rtt = new Array(count).fill(null);
  sock.on('error', () => {});
  sock.on('message', (m) => {
    const s = m.length >= 20 && sent.get(m.toString('hex', 8, 20));
    if (s && rtt[s.i] === null) rtt[s.i] = performance.now() - s.at;
  });
  try {
    for (let i = 0; i < count; i++) {
      const b = Buffer.concat([Buffer.from([0, 1, 0, 0, 0x21, 0x12, 0xa4, 0x42]), randomBytes(12)]);
      sent.set(b.toString('hex', 8), { i, at: performance.now() });
      sock.send(b, port, address, () => {});
      await sleep(interval);
      if (i === 9 && rtt.every((x) => x === null)) { await sleep(400); if (rtt.every((x) => x === null)) return null; }
    }
    await sleep(wait);
  } finally { sock.close(); }
  return summarize(rtt);
}
export async function pingInternet({ servers = STUN, count = 80, interval = 40, wait = 600 } = {}) {
  for (const s of servers) {
    const r = await pingStun(s, { count, interval, wait }).catch(() => null);
    if (r && r.ms !== null) return r;
  }
  return { ms: null, jitter: null, loss: 100 };
}
