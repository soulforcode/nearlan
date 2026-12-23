import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fakeHub, makePlayer, until } from './yardimci.js';
import { OWN_ID, OWN_SHA, cleanOwn } from '../src/core/own-server.js';

const game = { id: OWN_ID, sha: OWN_SHA, name: 'Kendi sunucum', version: '1', options: {} };

test('kendi sunucum: geçersiz ve sisteme ait portlar reddedilir', () => {
  assert.deepEqual(cleanOwn({ port: 25565, protokol: 'tcp', baska: 1 }), { port: 25565, protokol: 'tcp' });
  for (const v of [null, {}, { port: '25565', protokol: 'tcp' }, { port: 445, protokol: 'tcp' }, { port: 70000, protokol: 'tcp' }, { port: 25565, protokol: 'x' }]) assert.throws(() => cleanOwn(v), /GECERSIZ_PORT/);
  assert.throws(() => cleanOwn({ port: 3389, protokol: 'tcp' }), /YASAK_PORT/);
});

test('kendi sunucum: yalnız yazılan port açılır, herkes adresi görür, kapatınca kapanır', async (t) => {
  const bridge = fakeHub();
  const a = await makePlayer('Ayşe', { bridge }), b = await makePlayer('Bora', { bridge });
  t.after(() => Promise.all([a, b].map((p) => p.session.finish('test', { silent: true }))));
  await a.session.create();
  await b.session.join(a.session.code);
  await until(() => a.state?.members.length === 2, 'herkes odada');
  await Promise.all([a, b].map((p) => p.session.setReady(true)));
  await until(() => b.state.phase === 'sonuc', 'ölçüm', 15000);
  await until(() => b.nets[0].ports.tcp.length === 0, 'ölçüm portları kapandı');
  a.session.host.selectGame(game);
  a.session.host.selectHost(b.me().id);
  await until(() => b.session.agent.isHost, 'seçim');

  // Oyun bu bilgisayarda dinlemiyorsa port hiç açılmaz.
  await assert.rejects(b.session.agent.startServer({ own: { port: 28123, protokol: 'tcp' } }), /SUNUCU_BULUNAMADI/);
  assert.deepEqual(b.nets[0].ports, { tcp: [], udp: [] });
  await until(() => a.state.server.status === 'hata' && /28123/.test(a.state.server.message), 'neden görünür');
  await assert.rejects(b.session.agent.startServer(), /GECERSIZ_PORT/);

  const s = http.createServer((q, r) => r.end('benim dunyam'));
  await new Promise((r) => s.listen(0, '0.0.0.0', r));
  t.after(() => { s.closeAllConnections(); s.close(); });
  const { port } = s.address();
  await b.session.agent.startServer({ own: { port, protokol: 'tcp' } });
  assert.deepEqual(b.nets[0].ports, { tcp: [port], udp: [] });
  await until(() => a.session.agent.connect?.reachable, 'Ayşe ulaştı');
  assert.ok(a.session.agent.connect.address.endsWith(':' + port));
  assert.equal(await (await fetch('http://' + a.session.agent.connect.address)).text(), 'benim dunyam');
  assert.deepEqual(a.nets[0].ports, { tcp: [], udp: [] }, 'diğer oyuncularda port açılmaz');
  await assert.rejects(b.session.agent.startServer({ own: { port, protokol: 'tcp' } }), /SUNUCU_ACIK/);

  a.session.host.requestStop();
  await until(() => a.state.server.status === 'kapali' && !a.session.agent.connect, 'kapandı');
  assert.deepEqual(b.nets[0].ports, { tcp: [], udp: [] });
  assert.equal(s.listening, true, 'oyuncunun sunucusuna dokunulmaz');
});
