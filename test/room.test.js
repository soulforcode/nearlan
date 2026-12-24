import test from 'node:test';
import { EventEmitter } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { PROTOCOL } from '../src/core/room-host.js';
import { FakeNetwork, fakeHub, makePlayer, sleep, until } from './helpers.js';

async function lobby(t, names = ['Ayşe', 'Bora'], opts = {}) {
  const bridge = fakeHub();
  const players = [];
  for (const n of names) players.push(await makePlayer(n, { bridge, ...opts, ...(opts[n] ?? {}) }));
  t.after(() => Promise.all(players.map((p) => p.session.finish('test', { silent: true }))));
  await players[0].session.create();
  for (const p of players.slice(1)) await p.session.join(players[0].session.code);
  await until(() => players.every((p) => p.state?.members.length === names.length), 'herkes odada');
  return players;
}
const select = (owner, player, game = 'test-sunucusu') => {
  const r = owner.recipes.find((x) => x.recipe.id === game);
  owner.session.host.selectGame({ id: r.recipe.id, sha: r.sha, name: r.recipe.ad, version: '1', options: {} });
  owner.session.host.selectHost(player.me().id);
};
const isUp = (p) => p.state.server.status === 'calisiyor';

test('baştan sona: katıl, hazır ver, sırala, seç, aç, bağlan, durdur', async (t) => {
  const [a, b, c] = await lobby(t, ['Ayşe', 'Bora', 'Can']);
  await a.session.setReady(true);
  await b.session.setReady(true);
  await sleep(100);
  assert.equal(a.state.phase, 'lobi', 'herkes hazır olmadan ölçüm başlamaz');
  await c.session.setReady(true);
  await until(() => c.state.phase === 'sonuc', 'sıralama', 15000);
  assert.equal(c.state.ranking.length, 3);
  assert.deepEqual(c.state.ranking.map((r) => r.place), [1, 2, 3]);
  for (const r of c.state.ranking) { assert.ok(r.reason); assert.ok(r.upload > 0); assert.equal(r.loss, 0); }
  // Ölçüm portları kapanmış olmalı.
  await until(() => [a, b, c].every((p) => p.nets[0].ports.tcp.length === 0 && p.nets[0].ports.udp.length === 0), 'ölçüm portları kapandı');

  select(a, b); // oda sahibi sıralamadan bağımsız istediğini seçer
  await until(() => b.session.agent.isHost, 'seçim ulaştı');
  await assert.rejects(c.session.agent.startServer(), /SEN_SECILMEDIN/);
  await b.session.agent.startServer();
  assert.deepEqual(b.nets[0].ports, { tcp: [27100], udp: [27100] });
  assert.deepEqual(c.nets[0].ports, { tcp: [], udp: [] });
  await until(() => c.session.agent.connect?.reachable, 'Can sunucuya ulaştı');
  assert.match(await (await fetch(c.session.agent.connect.address)).text(), /Bizim test sunucumuz/);
  assert.throws(() => a.session.host.selectHost(c.me().id), /SUNUCU_ACIK/);

  a.session.host.requestStop();
  await until(() => c.state.server.status === 'kapali' && !c.session.agent.connect, 'sunucu kapandı');
  assert.deepEqual(b.nets[0].ports, { tcp: [], udp: [] });
  const backups = await b.servers.listBackups('test-sunucusu');
  assert.equal(backups[0].reason, 'kapanis');
  assert.equal(JSON.parse(await fs.readFile(path.join(b.dataDir, 'yedekler/test-sunucusu', backups[0].name, 'dunya/kayit.json'))).ziyaret, 1);
});

test('yanlış kod ve olmayan oda anlaşılır hata verir', async () => {
  const p = await makePlayer('Ali', { bridge: fakeHub() });
  await assert.rejects(p.session.join('ABCD'), /KOD_GECERSIZ/);
  const { generateCode } = await import('../src/core/code.js');
  await assert.rejects(p.session.join(generateCode()), /ODA_BULUNAMADI/);
});

test('kısa kopan oyuncu yerini korur; dönmeyen çıkarılır', async (t) => {
  const [a, b] = await lobby(t);
  const id = b.me().id;
  b.session.bridge.current.close('koptu');
  await until(() => a.state.members.find((m) => m.id === id)?.online === false, 'kopuk göründü');
  await until(() => a.state.members.find((m) => m.id === id)?.online, 'geri döndü');
  assert.equal(b.me().id, id);
  assert.equal(b.session.stage, 'odada');

  b.session.bridge.offline = true;
  b.session.bridge.current.close('koptu');
  await until(() => a.state.members.length === 1, 'çıkarıldı');
  assert.match(a.state.note.text, /geri dönmedi/);
  await until(() => b.session.ended === 'BAGLANTI_YOK', 'kopan taraf da temizlendi');
  assert.equal(b.nets[0].running, false);
});

test('ölçüm sırasında kopma ölçümü iptal eder, oda çalışmaya devam eder', async (t) => {
  const [a, b, c] = await lobby(t, ['A', 'B', 'C'], { hostOptions: { measure: { pingCount: 60, pingInterval: 20, blastMs: 300, warmupMs: 100 } } });
  await Promise.all([a, b, c].map((p) => p.session.setReady(true)));
  await until(() => a.state.phase === 'olcum' && a.state.progress?.pct >= 30, 'ölçüm başladı');
  await c.session.leave();
  await until(() => a.state.phase === 'lobi', 'ölçüm iptal');
  assert.equal(a.state.members.length, 2);
  await until(() => b.state.members.find((m) => m.id === b.me().id).ready === false, 'yeniden hazır istenir');
  await b.session.setReady(true);
  await until(() => a.state.phase === 'sonuc', 'ikinci ölçüm', 15000);
  assert.equal(a.state.ranking.length, 2);
});

test('sunucuyu açan kopunca durum görünür, dönerse sürer, dönmezse seçim sıfırlanır', async (t) => {
  const [a, b] = await lobby(t, ['A', 'B'], { B: { retryMs: 900 } });
  await b.session.setReady(true);
  await a.session.setReady(true);
  await until(() => a.state.phase === 'sonuc', 'sıralama', 15000);
  select(a, b);
  await until(() => b.session.agent.isHost, 'seçim');
  await b.session.agent.startServer();
  await until(() => isUp(a), 'açık');
  b.session.bridge.current.close('koptu');
  await until(() => a.state.server.status === 'koptu', 'koptu göründü');
  await until(() => isUp(a), 'geri döndü ve sunucu sürüyor');

  b.session.bridge.offline = true;
  b.session.bridge.current.close('koptu');
  await until(() => a.state.server.status === 'kapali' && a.state.hostMemberId === null, 'seçim sıfırlandı');
  assert.match(a.state.server.message, /Başka birini seçebilirsin/);
  await until(() => b.session.ended, 'B temizlendi');
  assert.equal(b.servers.status, 'kapali', 'kopan tarafta sunucu düzgün kapandı');
  assert.equal(b.servers.child, null);
});

test('oda sahibi odayı kapatınca herkeste sunucu ve ağ kapanır', async (t) => {
  const [a, b] = await lobby(t);
  select(a, b);
  await until(() => b.session.agent.isHost, 'seçim');
  await b.session.agent.startServer();
  await a.session.leave({ close: true });
  await until(() => b.session.ended === 'ODA_KAPANDI', 'haber gitti');
  assert.equal(b.servers.status, 'kapali');
  assert.equal(b.nets[0].running, false);
  assert.equal(a.nets[0].running, false);
  assert.equal((await b.servers.listBackups('test-sunucusu'))[0].reason, 'kapanis');
});

test('sunucu açılamazsa neden herkese görünür, portlar kapanır, yeniden denenebilir', async (t) => {
  const [a, b] = await lobby(t);
  select(a, b);
  await until(() => b.session.agent.isHost, 'seçim');
  await b.session.agent.startNetwork();
  const block = net.createServer().listen(27100, b.nets[0].bindIp);
  await new Promise((r) => block.once('listening', r));
  await assert.rejects(b.session.agent.startServer(), /PORT_DOLU/);
  await until(() => a.state.server.status === 'hata', 'hata göründü');
  assert.match(a.state.server.message, /27100/);
  await until(() => b.nets[0].ports.tcp.length === 0, 'port kapandı');
  await new Promise((r) => block.close(r));
  await b.session.agent.startServer();
  await until(() => isUp(a), 'ikinci deneme');
});

test('sunucu çökerse fark edilir', async (t) => {
  const [a, b] = await lobby(t);
  select(a, b);
  await until(() => b.session.agent.isHost, 'seçim');
  await b.session.agent.startServer();
  b.servers.child.kill();
  await until(() => a.state.server.status === 'hata', 'çökme göründü');
  assert.match(a.state.server.message, /beklenmedik/);
});

test('oda sahibi bizde olmayan ya da farklı bir tarifi çalıştırtamaz', async (t) => {
  const [a, b] = await lobby(t);
  a.session.host.selectGame({ id: 'test-sunucusu', sha: 'f'.repeat(64), name: 'Sahte', version: '1', options: {} });
  a.session.host.selectHost(b.me().id);
  await until(() => b.session.agent.isHost, 'seçim');
  await assert.rejects(b.session.agent.startServer(), /TARIF_YOK/);
  assert.equal(b.servers.status, 'kapali');
});

test('yönetici izni verilmezse basit moda geçer', async (t) => {
  const net2 = (m) => new FakeNetwork(m === 'tam' ? { tun: true, failStart: 'YONETICI_REDDEDILDI' } : {});
  const [a, b] = await lobby(t, ['A', 'B'], { B: { mode: 'tam', network: net2 } });
  await b.session.setReady(true);
  assert.equal(b.session.fallback, 'izin');
  await until(() => a.state.members.find((m) => m.name === 'B').mode === 'basit' && a.state.members.find((m) => m.name === 'B').ready, 'basit modda hazır');
});

/** İzin penceresi yanıt bekleyen ağ. */
class WaitingNetwork extends FakeNetwork {
  constructor() { super({ tun: true }); }
  start() { return new Promise((res, rej) => { this.giveUp = (why) => { this.giveUp = null; this.emit('stage', null); rej(new Error(why)); }; this.emit('stage', 'izin'); }); }
  cancelWait(why) { if (!this.giveUp) return false; this.giveUp(why); return true; }
}
test('izin penceresi beklenirken herkes bunu görür, basit bağlantıyla devam edilebilir', async (t) => {
  const [a, b] = await lobby(t, ['A', 'B'], { B: { mode: 'tam', network: (m) => (m === 'tam' ? new WaitingNetwork() : new FakeNetwork()) } });
  const seen = () => a.state.members.find((m) => m.name === 'B');
  const ready = b.session.setReady(true);
  await until(() => seen().netStep === 'izin', 'izin bekleniyor');
  assert.equal(b.session.agent.netStep, 'izin');
  await b.session.useBasic();
  await ready;
  assert.equal(b.session.fallback, 'secim');
  await until(() => seen().ready && seen().mode === 'basit' && seen().netStep === null, 'basit modda hazır');
  await b.session.useBasic(); // ikinci kez basılırsa bir şey olmaz
  assert.equal(b.nets.length, 2);
});
test('izin penceresi yanıtsız kalırsa basit moda geçer; kart kurulamazsa kişi kendisi geçebilir', async (t) => {
  const net = (failStart) => ({ mode: 'tam', network: (m) => new FakeNetwork(m === 'tam' ? { tun: true, failStart } : {}) });
  const [, b, c] = await lobby(t, ['A', 'B', 'C'], { B: net('YARDIMCI_ACILMADI'), C: net('KART_KURULAMADI') });
  await b.session.setReady(true);
  assert.equal(b.session.fallback, 'izin');
  await assert.rejects(c.session.setReady(true), /KART_KURULAMADI/);
  assert.equal(c.session.agent.netState, 'hata');
  await c.session.useBasic();
  assert.equal(c.session.agent.netState, 'hazir');
  assert.equal(c.session.fallback, 'secim');
});
test('izin beklenirken odadan çıkılırsa ağ kurulmaz', async (t) => {
  const [, b] = await lobby(t, ['A', 'B'], { B: { mode: 'tam', network: () => new WaitingNetwork() } });
  const ready = b.session.setReady(true);
  await until(() => b.session.agent.netStep === 'izin', 'izin bekleniyor');
  b.nets[0].stop = async () => { b.nets[0].cancelWait('DURDU'); };
  await Promise.all([assert.rejects(ready, /DURDU/), b.session.leave()]);
  assert.equal(b.nets.length, 1);
});

test('çıkarma, aynı ad ve oda doluluğu', async (t) => {
  const [a, b, c] = await lobby(t, ['Ali', 'Ali', 'Can']);
  assert.deepEqual(a.state.members.map((m) => m.name), ['Ali', 'Ali (2)', 'Can']);
  a.session.host.kick(b.me().id);
  await until(() => b.session.ended === 'ATILDIN', 'çıkarıldı');
  await until(() => a.state.members.length === 2, 'listeden düştü');
  assert.ok(c.state);
});

test('yedek: geri yükleme eskiyi döndürür ve öncekini de saklar', async (t) => {
  const [a, b] = await lobby(t);
  select(a, b);
  await until(() => b.session.agent.isHost, 'seçim');
  await b.session.agent.startServer();
  const url = `http://${b.nets[0].bindIp}:27100/`;
  await fetch(url);
  const recipe = b.recipes.find((r) => r.recipe.id === 'test-sunucusu').recipe;
  const name = await b.servers.backup(recipe);
  await fetch(url);
  await fetch(url);
  await assert.rejects(b.servers.restore(recipe, name), /SUNUCU_ACIK/);
  await b.session.agent.stopServer();
  const file = path.join(b.servers.dir(recipe.id), 'dunya/kayit.json');
  assert.equal(JSON.parse(await fs.readFile(file)).ziyaret, 3);
  await assert.rejects(b.servers.restore(recipe, '..\\..\\x'), /YEDEK_YOK/);
  await b.servers.restore(recipe, name);
  assert.equal(JSON.parse(await fs.readFile(file)).ziyaret, 1);
  assert.ok((await b.servers.listBackups(recipe.id)).some((x) => x.reason === 'geri-yukleme-oncesi'));
});

test('uygulaması çöküp yeniden giren kişi kendi adını alır, başkası alamaz', async (t) => {
  const [a] = await lobby(t, ['Ayşe']);
  const enter = (ad, kimlik) => {
    const c = Object.assign(new EventEmitter(), { sent: [], send(m) { this.sent.push(m); }, close() { this.emit('close'); } });
    a.session.host.addChannel(c);
    c.emit('message', { t: 'merhaba', surum: PROTOCOL, ad, kimlik });
    return { c, name: () => a.session.host.members.get(c.sent.find((x) => x.t === 'hosgeldin').id).name };
  };
  const first = enter('Bora', 'b'.repeat(64));
  assert.equal(enter('Bora', 'b'.repeat(64)).name(), 'Bora (2)', 'ilki hâlâ çevrim içiyken');
  first.c.close();
  assert.equal(enter('Bora', 'c'.repeat(64)).name(), 'Bora (3)', 'başka kişi');
  const other = enter('Can', 'd'.repeat(64));
  other.c.close();
  assert.equal(enter('Can', 'd'.repeat(64)).name(), 'Can', 'çöküp dönen');
});
