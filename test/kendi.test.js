import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { FakeNetwork, fakeHub, makePlayer, sleep, until } from './yardimci.js';
import { cleanOwn, ownRecipe } from '../src/core/own-server.js';
import { groupPrograms, isServer, parseNetstat } from '../src/core/game-scan.js';
import { buildAcl } from '../src/core/easytier.js';
import { rank } from '../src/core/ranking.js';

async function pair(t, opts = {}) {
  const bridge = fakeHub();
  const a = await makePlayer('Ayşe', { bridge, ...opts }), b = await makePlayer('Bora', { bridge, ...opts });
  t.after(() => Promise.all([a, b].map((p) => p.session.finish('test', { silent: true }))));
  await a.session.create();
  await b.session.join(a.session.code);
  await until(() => a.state?.members.length === 2, 'herkes odada');
  await Promise.all([a, b].map((p) => p.session.setReady(true)));
  await until(() => b.state.phase === 'sonuc', 'ölçüm', 15000);
  await until(() => b.nets[0].ports.tcp.length === 0, 'ölçüm portları kapandı');
  return [a, b];
}
const server = async (t) => {
  const s = http.createServer((q, r) => r.end('benim dunyam'));
  await new Promise((r) => s.listen(0, '0.0.0.0', r));
  t.after(() => { s.closeAllConnections(); s.close(); });
  return s;
};
const mc = (tcp, udp = [], window = true) => ({ program: 'javaw.exe', name: 'Minecraft', window, tcp, udp });

test('geçersiz ve sisteme ait portlar reddedilir', () => {
  assert.deepEqual(cleanOwn({ port: 25565, protokol: 'tcp', baska: 1 }), { ad: null, program: null, tcp: [25565], udp: [] });
  assert.deepEqual(cleanOwn({ ad: 'Oy<un>\n', program: 'Oyun.EXE', tcp: [7777, 7777], udp: [7777] }), { ad: 'Oyun', program: 'oyun.exe', tcp: [7777], udp: [7777] });
  assert.equal(cleanOwn({ program: '..\\x.exe', tcp: [7777], udp: [] }).program, null);
  for (const v of [null, {}, { tcp: [], udp: [] }, { port: '25565', protokol: 'tcp' }, { port: 445, protokol: 'tcp' }, { port: 25565, protokol: 'x' }, { tcp: [80], udp: [] }, { tcp: Array.from({ length: 13 }, (_, i) => 2000 + i), udp: [] }]) assert.throws(() => cleanOwn(v), /GECERSIZ_PORT/);
  assert.throws(() => cleanOwn({ port: 3389, protokol: 'tcp' }), /YASAK_PORT/);
  assert.deepEqual(ownRecipe({ tcp: [7777], udp: [7777, 7778] }).portlar.map((p) => [p.ad, p.port, p.protokol]), [['oyun', 7777, 'ikisi'], ['p1', 7778, 'udp']]);
});

test('açık portlar: yalnız dışa açık olanlar; sistem, uzaktan yönetim ve bilinen programlar elenir', () => {
  const s = parseNetstat(`
  Proto  Yerel Adres  Yabancı Adres  Durum  PID
  TCP    0.0.0.0:445     0.0.0.0:0   LISTENING   4
  TCP    0.0.0.0:3389    0.0.0.0:0   LISTENING   900
  TCP    0.0.0.0:51234   0.0.0.0:0   DİNLENİYOR  100
  TCP    [::]:51234      [::]:0      DİNLENİYOR  100
  TCP    127.0.0.1:6000  0.0.0.0:0   LISTENING   100
  TCP    10.7.0.1:7000   0.0.0.0:0   LISTENING   100
  TCP    192.168.1.2:51234 1.2.3.4:443 ESTABLISHED 100
  TCP    0.0.0.0:7070    0.0.0.0:0   LISTENING   200
  TCP    0.0.0.0:8080    0.0.0.0:0   LISTENING   300
  UDP    0.0.0.0:4445    *:*                     100
  UDP    0.0.0.0:49700   *:*                     400`, ['10.7.0.1']);
  const procs = new Map([[100, { path: 'C:\\Oyun\\Game.exe', name: 'Oyun', window: true }], [200, { path: 'C:\\x\\AnyDesk.exe', name: 'AnyDesk', window: true }],
    [300, { path: (process.env.SystemRoot ?? 'C:\\Windows') + '\\System32\\a.exe', name: 'a', window: true }], [400, { path: null }]]);
  const g = groupPrograms(s, procs);
  assert.deepEqual(g, [{ program: 'game.exe', name: 'Oyun', window: true, tcp: [7000, 51234], udp: [4445] }]);
  assert.equal(isServer({ tcp: [], udp: [4445, 60000] }), false, 'sunucu arayan oyun, sunucu sayılmaz');
  assert.equal(isServer({ tcp: [], udp: [34197] }), true);
});

test('LAN duyurusu yalnız açık UDP portları için geçer', () => {
  assert.doesNotMatch(buildAcl({ tcp: [25565] }, '10.7.0.1'), /duyuru/);
  assert.match(buildAcl({ udp: [4445] }, '10.7.0.1'), /chain_type = 3[^]*name = "duyuru"[^]*ports = \["4445"\]\ndestination_ips = \["224\.0\.0\.0\/4", "255\.255\.255\.255\/32", "10\.7\.255\.255\/32"\]/);
});

test('iki kişide sıralamayı kişinin kendi hattı ayırır', () => {
  const same = { ms: 61, jitter: 1.2, loss: 0, relayed: false };
  const r = rank({ members: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], pairs: { 'a>b': same, 'b>a': same }, upload: { a: 15, b: 15 }, download: {}, internet: { a: { ms: 70, jitter: 15, loss: 1 }, b: { ms: 9, jitter: 0.3, loss: 0 } } });
  assert.equal(r[0].name, 'B');
  assert.equal(r[0].internet.ms, 9);
  assert.match(r[0].reason, /kendi interneti hızlı/);
  assert.match(r[1].reason, /^Kendi interneti yavaş/);
});

test('lider kişiyi seçer, o oyunda sunucuyu açınca port kendiliğinden açılır; oyun kapanınca kapanır', async (t) => {
  const [a, b] = await pair(t, { network: () => new FakeNetwork({ tun: true }) });
  b.games.list = [mc([], [4445])];
  a.session.host.selectHost(b.me().id); // başka hiçbir seçim gerekmez
  await until(() => b.session.agent.watching === 'acan' && b.session.agent.baseline, 'oyun aranıyor');
  assert.equal(a.session.agent.watching, null);
  await sleep(150);
  assert.equal(a.state.server.status, 'kapali', 'yalnızca oyunun açık olması yetmez');

  const s = await server(t), { port } = s.address();
  b.games.list = [mc([port], [4445, 60001])];
  a.games.list = [mc([], [4445, 60002]), { program: 'baska.exe', name: 'x', window: true, tcp: [], udp: [5000] }];
  await until(() => a.session.agent.connect?.reachable, 'Ayşe ulaştı');
  assert.equal(a.state.server.game.name, 'Minecraft');
  assert.ok(a.session.agent.connect.address.endsWith(':' + port));
  assert.equal(await (await fetch('http://' + a.session.agent.connect.address)).text(), 'benim dunyam');
  await until(() => b.nets[0].ports.udp.length === 2, 'oyunun diğer portları');
  assert.deepEqual(b.nets[0].ports, { tcp: [port], udp: [4445, 60001] });
  await until(() => a.nets[0].ports.udp.length === 2, 'Ayşe duyuruları duyar');
  assert.deepEqual(a.nets[0].ports, { tcp: [], udp: [4445, 60002] }, 'yalnız aynı oyunun UDP portları');

  b.games.list = [mc([], [4445])];
  await until(() => a.state.server.status === 'kapali', 'oyun kapandı');
  await until(() => a.nets[0].ports.udp.length === 0 && b.nets[0].ports.tcp.length === 0, 'portlar kapandı');
  b.games.list = [mc([port], [4445])];
  await until(() => a.state.server.status === 'calisiyor', 'yeniden açılınca yine bulunur');

  // Durdurulunca, oyun açık kalsa da port kendiliğinden geri açılmaz.
  a.session.host.requestStop();
  await until(() => a.state.server.status === 'kapali', 'durduruldu');
  await sleep(400);
  assert.equal(a.state.server.status, 'kapali');
  assert.deepEqual(b.nets[0].ports, { tcp: [], udp: [] });
  assert.equal(b.session.agent.found.length, 1);
  await b.session.agent.startServer({ program: 'javaw.exe' });
  await until(() => a.state.server.status === 'calisiyor', 'listeden tek tıkla açıldı');
  assert.equal(s.listening, true, 'oyuncunun sunucusuna dokunulmaz');
});

test('penceresiz ya da önceden açık program kendiliğinden açılmaz, listede görünür', async (t) => {
  const [a, b] = await pair(t);
  b.games.list = [mc([5001])];
  a.session.host.selectHost(b.me().id);
  await until(() => b.session.agent.found.length === 1, 'bulundu');
  b.games.list = [mc([5001]), { program: 'sunucu.exe', name: 'Sunucu', window: false, tcp: [5002], udp: [] }];
  await until(() => b.session.agent.found.length === 2, 'ikisi de listede');
  await sleep(150);
  assert.equal(a.state.server.status, 'kapali');
  assert.deepEqual(b.nets[0].ports, { tcp: [], udp: [] });
  await assert.rejects(b.session.agent.startServer({ program: 'yok.exe' }), /GECERSIZ_PORT/);
});

test('elle yazılan port: yalnız o port açılır, sunucu yoksa hiç açılmaz', async (t) => {
  const [a, b] = await pair(t);
  a.session.host.selectHost(b.me().id);
  await until(() => b.session.agent.isHost, 'seçim');
  await assert.rejects(b.session.agent.startServer({ own: { port: 28123, protokol: 'tcp' } }), /SUNUCU_BULUNAMADI/);
  assert.deepEqual(b.nets[0].ports, { tcp: [], udp: [] });
  await until(() => a.state.server.status === 'hata' && /28123/.test(a.state.server.message), 'neden görünür');
  await assert.rejects(b.session.agent.startServer(), /GECERSIZ_PORT/);
  const s = await server(t), { port } = s.address();
  await b.session.agent.startServer({ own: { port, protokol: 'tcp' } });
  assert.deepEqual(b.nets[0].ports, { tcp: [port], udp: [] });
  await until(() => a.session.agent.connect?.reachable, 'Ayşe ulaştı');
  assert.deepEqual(a.nets[0].ports, { tcp: [], udp: [] }, 'diğer oyuncularda port açılmaz');
  await assert.rejects(b.session.agent.startServer({ own: { port, protokol: 'tcp' } }), /SUNUCU_ACIK/);
  a.session.host.requestStop();
  await until(() => a.state.server.status === 'kapali' && !a.session.agent.connect, 'kapandı');
  assert.deepEqual(b.nets[0].ports, { tcp: [], udp: [] });
});
