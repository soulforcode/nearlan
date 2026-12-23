// Kişiden kişiye bağlantı denemesi: gerçek iroh ile iki kimlik, mesaj, dosya aktarımı ve yetkisiz erişim.
// Kullanım: node araclar/kisi-denemesi.mjs [MB]
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { PeerNode, newSecret } from '../src/core/peer.js';
import { describePath } from '../src/core/bridge.js';

const mb = Number(process.argv[2] ?? 60), dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nearlan-kisi-')), t0 = Date.now();
let failed = 0;
const check = (n, ok, extra = '') => { console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ok ? 'GECTI ' : 'KALDI ', n, extra); if (!ok) failed++; };
const src = path.join(dir, 'kaynak.bin'), data = randomBytes(mb * 1e6);
await fs.writeFile(src, data);
let served = 0;
const mk = (allow) => new PeerNode({ secret: newSecret(), allow, serve: async (_, q) => { served++; if (q.id !== 'x') throw new Error('DOSYA_YOK'); return { file: src, size: data.length }; } });
let known = '';
const a = mk((id) => id === known), b = mk(() => true), c = mk(() => true);
known = b.id;
try {
  await Promise.all([a.start(), b.start(), c.start()]);
  check('uçlar hazır', true);
  const got = new Promise((r) => a.on('message', (id, m) => r([id, m])));
  const l = await b.connect(a.id);
  b.send(a.id, { t: 'selam', ad: 'B' });
  const [id, m] = await got;
  check('mesaj ve doğrulanmış kimlik', id === b.id && m.ad === 'B');
  const back = new Promise((r) => b.on('message', (_, x) => r(x)));
  a.send(b.id, { t: 'geri' });
  check('ters yönde mesaj', (await back).t === 'geri');
  const t = Date.now(), dest = path.join(dir, 'gelen.bin');
  const r = await b.fetch(a.id, { t: 'dosya', id: 'x' }, { dest, maxSize: data.length });
  check('dosya aynı geldi', r.sha256 === createHash('sha256').update(data).digest('hex') && (await fs.stat(dest)).size === data.length, `${(mb / ((Date.now() - t) / 1000)).toFixed(0)} MB/s, ${describePath(l.conn).kind}`);
  const err = (p) => p.then(() => 'oldu', (e) => e.message);
  check('olmayan dosya', await err(b.fetch(a.id, { t: 'dosya', id: 'y' }, { dest, maxSize: 1 })) === 'DOSYA_YOK');
  check('beklenenden büyük dosya reddedildi', await err(b.fetch(a.id, { t: 'dosya', id: 'x' }, { dest, maxSize: 10 })) === 'BOYUT_UYUSMADI');
  const ac = new AbortController();
  check('iptal', await err(b.fetch(a.id, { t: 'dosya', id: 'x' }, { dest, maxSize: data.length, signal: ac.signal, onProgress: (p) => p > 0.1 && ac.abort() })) === 'IPTAL' && !(await fs.stat(dest).catch(() => null)));
  served = 0;
  const x = await err(c.fetch(a.id, { t: 'dosya', id: 'x' }, { dest, maxSize: data.length }));
  check('tanınmayan kişi dosya alamadı', x !== 'oldu' && served === 0, x);
  const gone = new Promise((r2) => b.on('offline', r2));
  await a.stop();
  check('kapanınca çevrim dışı', await Promise.race([gone, new Promise((r2) => setTimeout(() => r2(null), 40000))]) === a.id);
} catch (e) { check('beklenmeyen hata', false, e.stack); } finally {
  await Promise.all([a.stop(), b.stop(), c.stop()]);
  await fs.rm(dir, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
}
