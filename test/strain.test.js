// Yavaşlık uyarısı: sunucuyu açan bilgisayar zorlanınca odaya haber verilir.
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { Strain, createReader } from '../src/core/strain.js';
import { fakeHub, makePlayer, sleep, until } from './helpers.js';

const GB = 1024 ** 3;
/** Değerleri elle verilen bilgisayar. */
function machine(total = 16 * GB) {
  const m = { cpu: 0.3, free: total / 2, total, at: 0 };
  const s = new Strain({ read: () => ({ cpu: m.cpu, free: m.free, total: m.total }), now: () => m.at });
  return { m, s, run: (n) => { let k = null; for (let i = 0; i < n; i++) { m.at += 4000; k = s.sample(); } return k; } };
}
const slow = "[12:00:00] [Server thread/WARN]: Can't keep up! Is the server overloaded? Running 2300ms or 46 ticks behind";

test('zorlanma: kısa yükselme uyarmaz, süren uyarır, rahatlayınca kalkar', () => {
  const { m, run } = machine();
  assert.equal(run(20), null);
  m.cpu = 1;
  assert.equal(run(6), null, 'kısa yükselme');
  m.cpu = 0.3;
  assert.equal(run(10), null);
  m.cpu = 1;
  assert.equal(run(8), null);
  assert.equal(run(2), 'islemci', 'yaklaşık 40 saniye sürünce');
  m.cpu = 0.88;
  assert.equal(run(20), 'islemci', 'sınırda gidip gelince uyarı yanıp sönmez');
  m.cpu = 1;
  run(5);
  m.cpu = 0.4;
  assert.equal(run(1), 'islemci', 'bir anlık düşüş yetmez');
  assert.equal(run(4), null, 'rahatlayınca kalkar');
});

test('zorlanma: boş bellek bitince uyarır, sınır bilgisayara göre', () => {
  const small = machine(8 * GB), big = machine(64 * GB);
  small.m.free = big.m.free = 0.7 * GB;
  assert.equal(small.run(12), null, '8 GB bilgisayarda 0,7 GB boş olağan');
  assert.equal(big.run(12), 'bellek');
  small.m.free = 0.3 * GB;
  assert.equal(small.run(12), 'bellek');
  small.m.free = 2 * GB;
  assert.equal(small.run(5), null);
});

test('zorlanma: sunucunun kendi uyarısı sayılır, oyuncu mesajı sayılmaz', () => {
  const { m, s, run } = machine();
  s.line(slow); s.line(slow);
  assert.equal(run(1), null, 'bir ikisi olağan');
  s.line("[12:00:00] [Server thread/INFO]: <Bora> Can't keep up!");
  s.line("[12:00:00] [Server thread/INFO]: [Server] Can't keep up!");
  assert.equal(run(1), null, 'sohbetle uyarı çıkarılamaz');
  s.line("[12:00:00] [Server thread/WARN] [minecraft/MinecraftServer]: Can't keep up! Is the server overloaded?");
  assert.equal(run(1), 'sunucu', 'Forge satırı da tanınır');
  m.at += 95000;
  assert.equal(run(1), null, 'geride kalma bitince kalkar');
  s.line(slow); s.line(slow); s.line(slow);
  s.reset();
  assert.equal(run(1), null);
});

test('zorlanma: bu bilgisayarın gerçek değerleri okunuyor', async () => {
  const read = createReader();
  assert.equal(read().cpu, null, 'ilk okumada karşılaştıracak bir şey yok');
  await sleep(300);
  const r = read();
  assert.ok(r.cpu >= 0 && r.cpu <= 1 && r.free > 0 && r.total > r.free, JSON.stringify(r));
});

test('zorlanma: yalnız sunucuyu açan bildirir, nedeni odaya gitmez, sunucu kapanınca biter', async (t) => {
  const bridge = fakeHub(), busy = () => ({ cpu: 1, free: 8 * GB, total: 16 * GB }), all = [];
  for (const n of ['Ada', 'Bora']) all.push(await makePlayer(n, { bridge, liveMs: 20, readLoad: busy, hostOptions: { liveMs: 30 } }));
  t.after(() => Promise.all(all.map((p) => p.session.finish('test', { silent: true }))));
  const [a, b] = all, told = [];
  b.session.on('strain', (k) => told.push(k));
  a.session.on('strain', () => told.push('Ada'));
  await a.session.create();
  await b.session.join(a.session.code);
  await until(() => all.every((p) => p.state?.members.length === 2), 'herkes odada');
  for (const p of all) await p.session.agent.setReady(true);
  await until(() => a.state.members.every((m) => m.net === 'hazir') && a.state.phase !== 'olcum', 'ağ hazır', 20000);
  a.session.host.selectHost(b.me().id);
  await until(() => b.session.agent.isHost, 'Bora seçildi');
  await sleep(400);
  assert.equal(b.session.agent.strain, null, 'sunucu kapalıyken bakılmaz');
  const srv = net.createServer((s) => s.on('error', () => {}));
  await new Promise((r) => srv.listen(0, b.nets[0].bindIp, r));
  t.after(() => srv.close());
  await b.session.agent.startServer({ own: { port: srv.address().port, protokol: 'tcp' } });
  const id = b.me().id;
  await until(() => a.session.agent.live?.[id]?.zor === true, 'Ada haberdar');
  assert.equal(b.session.agent.strain, 'islemci');
  assert.ok(!JSON.stringify(a.session.agent.live).includes('islemci'), 'neden odaya gitmez');
  assert.equal(a.session.agent.strain, null, 'oyuncunun bilgisayarına bakılmaz');
  assert.deepEqual(told, ['islemci'], 'bir kez ve yalnız açan kişiye haber verilir');
  // Sunucuyu açmayan biri kendini zorlanıyor gösteremez.
  a.session.agent.send({ t: 'canli', hatlar: {}, net: null, zor: true });
  await sleep(80);
  assert.equal(a.session.agent.live[a.me().id]?.zor, undefined);
  await b.session.agent.stopServer();
  await until(() => b.session.agent.strain === null && !a.session.agent.live?.[id]?.zor, 'uyarı bitti');
});
