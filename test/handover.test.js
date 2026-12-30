// Odanın ve Minecraft sunucusunun başkasına geçmesi. Gerçek bağlantıyla deneme: tools/handover-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Snapshots, applyPatch, changedBlocks, safeName } from '../src/core/snapshots.js';
import { files } from '../src/core/worlds.js';
import { answers } from '../src/core/agent.js';
import { crowd, gamer } from './mc-helpers.js';
import { makePlayer, sleep, tmp, until } from './helpers.js';

/** Bilgisayarın interneti gitti: kimseye haber veremeden odadan kopar. */
const cut = (p, peers) => { peers.off.add(p.peerId); const b = p.session.bridge; b.offline = true; return b.close(); };

test('oda: sahibi ayrılınca oda sıradaki kişide aynı kodla sürer', async (t) => {
  const { all: [a, b, c], hub } = await crowd(t, ['Ada', 'Bora', 'Can']);
  a.session.agent.say('selam');
  c.session.agent.say('merhaba');
  await until(() => b.session.agent.chat.length === 2, 'sohbet');
  const { chat } = a.session.host;
  a.session.host.chat = Array.from({ length: 60 }, (_, i) => ({ ...chat[0], no: i, text: '漢'.repeat(500) }));
  a.session.host.mods = { x: 'y'.repeat(150 * 1024) };
  assert.ok(Buffer.byteLength(JSON.stringify(a.session.host.vault())) < 200 * 1024);
  a.session.host.mods = null;
  a.session.host.chat = chat;
  const heir = a.state.heirs[0], [next, other] = b.me().id === heir ? [b, c] : [c, b], ids = [b.me().id, c.me().id];
  await a.session.leave();
  await until(() => next.session.host && other.session.stage === 'odada' && other.state.members.filter((m) => m.online).length === 2, 'oda sürüyor');
  assert.deepEqual([b.me().id, c.me().id], ids); // herkes yerini ve adresini korur
  assert.equal(other.state.members.find((m) => m.owner).id, next.me().id);
  assert.equal(other.state.members.length, 2);
  assert.equal(next.session.host.chat.length, 2);
  const d = await makePlayer('Derya', { bridge: hub });
  await d.session.join(a.session.code);
  await until(() => other.state.members.length === 3, 'aynı kodla girildi');
  assert.equal(new Set(other.state.members.map((m) => m.ip)).size, 3);
  await d.session.leave();
  assert.equal(b.session.ended ?? c.session.ended, null);
});

test('oda: sahibinin interneti gidince devralınır, dönünce üye olur; ikinci oda kalmaz', async (t) => {
  const { all: [a, b, c], peers } = await crowd(t, ['Ada', 'Bora', 'Can']);
  await until(() => b.session.agent.vault && c.session.agent.vault, 'kasa');
  assert.ok(!JSON.stringify(b.session.agent.vault).includes(c.me().token)); // başkasının jetonu taşınmaz
  await cut(a, peers);
  await until(() => (b.session.host || c.session.host) && b.session.stage === 'odada' && c.session.stage === 'odada', 'devralındı');
  assert.ok(!(b.session.host && c.session.host));
  assert.ok(a.session.host); // o hâlâ kendini sahip sanıyor
  peers.off.delete(a.peerId);
  await until(() => !a.session.host && a.session.stage === 'odada' && a.state.members.filter((m) => m.online).length === 3, 'üye olarak döndü');
  assert.equal(a.session.owner, false);
  assert.equal([a, b, c].filter((p) => p.session.host).length, 1);
});

test('oda: üyeler hâlâ eski sahibindeyse devralan geri çekilir; yabancının sözüne bakılmaz', async (t) => {
  const { all: [a, b, c], peers } = await crowd(t, ['Ada', 'Bora', 'Can']);
  await until(() => a.session.former.size === 3, 'kimlikler');
  const x = peers.join({});
  await a.session.peerMessage(x, { t: 'odaBende', kanit: 'a'.repeat(64) });
  await a.session.peerMessage(b.peerId, { t: 'odaBende', kanit: 'a'.repeat(64) });
  assert.ok(a.session.host);
  // Yalnız sıradakinin sahibiyle arası kopmuş; diğeri hâlâ odada.
  await until(() => b.session.agent.vault, 'kasa');
  let took = false;
  b.session.once('inherited', () => { took = true; });
  b.session.takeOver(b.session.agent.vault);
  await until(() => took, 'devralmayı denedi');
  await until(() => !b.session.host, 'geri çekildi');
  assert.ok(a.session.host);
  assert.equal(c.session.stage, 'odada');
});

test('yedek: yalnız değişen parçalar gider, bozuk ya da dışarı taşan yama uygulanmaz', async () => {
  const src = await tmp('kaynak'), dst = await tmp('hedef'), big = Buffer.alloc(4096 * 64, 1), w = (n, b) => fs.mkdir(path.dirname(path.join(src, 'world', n)), { recursive: true }).then(() => fs.writeFile(path.join(src, 'world', n), b));
  await w('region/r.mca', big); await w('level.dat', 'bir'); await w('sil.dat', 'x');
  const s = new Snapshots(src);
  await s.init();
  await fs.cp(path.join(src, 'world'), path.join(dst, 'world'), { recursive: true });
  big[4096 * 10 + 5] = 9; big[4096 * 40] = 7;
  await sleep(10); await w('region/r.mca', big); await w('level.dat', 'ikinci'); await fs.rm(path.join(src, 'world', 'sil.dat')); await w('yeni/a.dat', 'yeni');
  const p = await s.take();
  assert.ok(p.size < 4096 * 3, String(p.size));
  assert.equal(await applyPatch(dst, s.file(1), { from: 0 }), 1);
  for (const n of ['region/r.mca', 'level.dat', 'yeni/a.dat']) assert.deepEqual(await fs.readFile(path.join(dst, 'world', n)), await fs.readFile(path.join(src, 'world', n)), n);
  assert.equal(await fs.stat(path.join(dst, 'world', 'sil.dat')).catch(() => null), null);
  await assert.rejects(applyPatch(dst, s.file(1), { from: 5 }), /YEDEK_BOZUK/); // sırası atlanmış
  const full = await s.full(), fresh = await tmp('bos');
  assert.equal(await applyPatch(fresh, full.file, { from: null }), 1);
  assert.deepEqual(await fs.readFile(path.join(fresh, 'world', 'region/r.mca')), big);
  const raw = await fs.readFile(s.file(1)), bad = path.join(dst, 'bozuk');
  raw[3] ^= 1; await fs.writeFile(bad, raw);
  await assert.rejects(applyPatch(dst, bad, { from: 0 }), /YEDEK_BOZUK/);
  assert.deepEqual(['world/a', 'ops.json'].map(safeName), [true, true]);
  assert.deepEqual(['../x', 'world/../../x', 'world/a:b', 'world', 'mods/x.jar', 'world/con', 'world\\..\\x', '/world/x', 'server.properties', 'world/a.'].map(safeName), Array(10).fill(false));
  assert.deepEqual(changedBlocks(Buffer.alloc(9000), Buffer.alloc(4096)), [[1, 2]]);
});

// ---- Minecraft sunucusunun devri ----
async function playing(t, names = ['Ada', 'Bora', 'Can']) {
  const { all, peers } = await crowd(t, names, gamer), [a, b, c] = all;
  b.optIn = c.optIn = true;
  await Promise.all(all.map((p) => p.session.setReady(true)));
  await until(() => a.state.ranking, 'ölçüm', 20000);
  a.session.host.selectHost(a.me().id);
  await until(() => a.session.agent.isHost && a.state.members.filter((m) => m.standby).length === 2, 'gönüllüler');
  await a.start({ kind: 'kayit', folder: 'Ev' });
  await until(() => a.state.server.status === 'calisiyor' && [b, c].every((p) => p.session.agent.connect?.reachable), 'oynuyorlar');
  await until(() => a.state.members.filter((m) => m.snapNo !== null).length === 2, 'yedekler hazır');
  return { a, b, c, all, peers };
}
const file = (p, n) => fs.readFile(path.join(p.worlds.entry(p.state.world.id)?.dir ?? 'yok', n), 'utf8').catch(() => null);

test('devir: sunucuyu açan (oda sahibi) isteyerek ayrılır; dünya kayıpsız başkasında açılır, oda sürer', async (t) => {
  const { a, b, c } = await playing(t);
  assert.equal(await answers({ host: a.nets.at(-1).bindIp, port: a.server.now.port }), true);
  await a.play(1); await a.play(2);
  const to = await a.handover.pass();
  const n = to === 'Bora' ? b : c, o = n === b ? c : b;
  await a.session.leave();
  assert.equal(await fs.stat(path.join(a.server.dir(a.worlds.list[0].id), 'world')).catch(() => null), null);
  await until(() => o.state?.server.status === 'calisiyor' && o.session.agent.connect?.reachable && o.session.stage === 'odada', 'yeni sunucu', 15000);
  assert.ok(n.server.active && !o.server.active);
  await n.play(3); // kaldığı yerden
  await until(() => o.state.members.find((m) => m.id === o.me().id).snapNo > 0 && o.state.mcs.sira === 1, 'yeni yedekler', 15000);
  await n.session.agent.stopServer();
  await until(() => o.state.world?.no === 2, 'son hâli odada');
  assert.equal(await file(n, 'oynandi.txt'), '3');
});

test('devir: sunucuyu açanın bilgisayarı kapanır; son yedekten sürer, dönünce onunki çalışmaz', async (t) => {
  const { a, b, c, peers } = await playing(t);
  await a.play(1);
  await until(() => a.state.mcs.anlik.no >= 1 && a.state.members.filter((m) => m.snapNo === a.state.mcs.anlik.no).length === 2, 'yedek alındı', 15000);
  await until(async () => (await fs.readFile(path.join(b.handover.dir(a.state.mcs.oturum), 'kopya', 'world', 'oynandi.txt'), 'utf8').catch(() => '')) === '1', 'yedekte');
  await cut(a, peers);
  const real = a.servers.child; // ulaşılamıyor: ağ kesildi, sunucu süreci hâlâ açık
  for (const p of [b, c]) p.session.agent.connectTcp = null;
  await until(() => [b, c].some((p) => p.server.active && p.servers.status === 'calisiyor'), 'devralındı', 12000);
  const n = b.server.active ? b : c;
  assert.ok(!(b.server.active && c.server.active));
  await n.play(2);
  assert.ok(real && a.server.active); // eskisi henüz bilmiyor
  peers.off.delete(a.peerId);
  a.session.on('moved', (s) => a.handover.moved(s));
  await until(() => !a.server.active && a.session.stage === 'odada' && !a.session.host, 'eski sunucu kapandı', 15000);
  assert.equal([a, b, c].filter((p) => p.server.active).length, 1);
  assert.equal(await file(a, 'oynandi.txt'), null); // iki ayrı dünya oluşmadı
  const kept = await fs.readdir(path.join(a.worlds.store, a.worlds.list[0].id));
  assert.ok(kept.some((x) => x.startsWith('yedek-')), kept.join()); // ama kaybolmadı
});

test('devir: gönüllü yoksa dünya sahibinde kalır; seçilen açamazsa sıradaki dener', async (t) => {
  const { a, b, c } = await playing(t);
  await a.play(1);
  // İlk seçilen açamıyor.
  for (const p of [b, c]) { const s = p.server.start.bind(p.server); p.server.start = async (...x) => { if (!t.failed_) { t.failed_ = p; throw new Error('JAVA_YOK'); } return s(...x); }; }
  await a.handover.pass();
  await until(() => [b, c].some((p) => p.servers.status === 'calisiyor'), 'ikinci açtı', 15000);
  const n = b.server.active ? b : c;
  assert.notEqual(n, t.failed_);
  await n.play(2);
  b.optIn = c.optIn = a.optIn = false;
  await until(() => n.state.members.every((m) => !m.standby), 'gönüllü kalmadı');
  assert.equal(await n.handover.pass(), null);
  assert.equal(n.server.active, true); // kimse yoksa hiçbir şey yapılmaz
});

test('ara yedek: tam o sırada silinen dosya yedeği bozmaz, okunamayan dünya boş sayılmaz', async (t) => {
  const src = await tmp('kayan'), dst = await tmp('kayan-alan'), at = (d, n) => path.join(d, 'world', n), real = { stat: fs.stat, readdir: fs.readdir, readFile: fs.readFile };
  t.after(() => Object.assign(fs, real));
  await fs.mkdir(path.join(src, 'world'));
  for (const n of ['level.dat', 'gecici.dat', 'okunurken.dat']) await fs.writeFile(at(src, n), n);
  const s = new Snapshots(src);
  await s.init(0);
  await fs.cp(path.join(src, 'world'), path.join(dst, 'world'), { recursive: true });
  await fs.writeFile(at(src, 'level.dat'), 'yeni hâl');
  await fs.writeFile(at(src, 'okunurken.dat'), 'daha uzun içerik');
  fs.stat = async (f, ...a) => { if (String(f) === at(src, 'gecici.dat')) await fs.rm(f, { force: true }); return real.stat(f, ...a); };
  fs.readFile = async (f, ...a) => { if (String(f) === at(src, 'okunurken.dat')) await fs.rm(f, { force: true }); return real.readFile(f, ...a); };
  await s.take();
  await applyPatch(dst, s.file(1), { from: 0 });
  assert.deepEqual([await fs.readdir(path.join(dst, 'world')), await real.readFile(at(dst, 'level.dat'), 'utf8')], [['level.dat'], 'yeni hâl']);
  // Dünya klasörü o an okunamıyorsa yedek alınmaz; "her şey silindi" diyen bir yedek çıkmaz.
  fs.readdir = async (d, ...a) => { if (String(d) === path.join(src, 'world')) throw Object.assign(new Error('meşgul'), { code: 'EPERM' }); return real.readdir(d, ...a); };
  await assert.rejects(s.take(), /meşgul/);
  assert.equal(s.no, 1);
  // Klasör birden yok olursa da boş dünya gönderilmez; eldeki kopya durur ve klasör dönünce yedek sürer.
  fs.readdir = real.readdir;
  await fs.rename(path.join(src, 'world'), path.join(src, 'kayip'));
  for (let i = 0; i < 2; i++) await assert.rejects(s.take(), /YEDEK_BOZUK/);
  await assert.rejects(s.full(), /YOK/);
  assert.deepEqual([s.no, await real.readFile(path.join(s.copy, 'world', 'level.dat'), 'utf8')], [1, 'yeni hâl']);
  await fs.rename(path.join(src, 'kayip'), path.join(src, 'world'));
  assert.equal((await s.take()).no, 2);
  assert.equal(await applyPatch(dst, (await s.full()).file, { from: null }), 2);
  assert.equal(await real.readFile(at(dst, 'level.dat'), 'utf8'), 'yeni hâl');
  // Yeni açılan dünya başta boştur; bu bir sorun sayılmaz.
  const fresh = await tmp('yeni-dunya'), n = new Snapshots(fresh);
  await n.init(0);
  await fs.mkdir(path.join(fresh, 'world'));
  await fs.writeFile(at(fresh, 'level.dat'), 'ilk');
  assert.equal((await n.take()).no, 1);
});
test('dosya listesi: gezerken silinen alt klasör bütün dünyayı yok göstermez', async (t) => {
  const dir = await tmp('gezi'), { readdir } = fs;
  t.after(() => { fs.readdir = readdir; });
  await fs.writeFile(path.join(dir, 'level.dat'), 'x');
  const gone = () => { throw Object.assign(new Error('yok'), { code: 'ENOENT' }); };
  let n = 0;
  fs.readdir = async (...a) => (++n < 3 ? gone() : readdir(...a));
  assert.deepEqual((await files(dir)).map((f) => f.name), ['level.dat']);
  fs.readdir = async () => gone();
  await assert.rejects(files(dir), { code: 'EBUSY' }); // sürekli değişiyorsa "meşgul", "yok" değil
  await assert.rejects(files(path.join(dir, 'olmayan')), { code: 'ENOENT' });
});
