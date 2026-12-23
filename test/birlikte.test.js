// Güncelleme, arkadaşlar, sohbet, dosya, dünya devri ve canlı ölçüm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { Updater, isNewer, pickRelease, swapFiles } from '../src/core/updater.js';
import { readLevel, withoutPlayer } from '../src/core/level-dat.js';
import { unzip } from '../src/core/download.js';
import { writeZip } from '../src/core/zip-write.js';
import { WorldManager, folderName, isOpen } from '../src/core/worlds.js';
import { WorldSync } from '../src/core/world-sync.js';
import { cleanWorld, compareWorld } from '../src/core/world-info.js';
import { cleanSample, diagnose, fromPeers, grade } from '../src/core/live.js';
import { Friends } from '../src/core/friends.js';
import { FileShare, isRisky } from '../src/core/file-share.js';
import { cleanChat, cleanFileName } from '../src/core/room-host.js';
import { fakeHub, makePlayer, makeZip, sleep, tmp, until } from './yardimci.js';

// ---- güncelleme ----
const SHA = 'a'.repeat(64), DL = 'https://github.com/soulforcode/nearlan/releases/download/';
const rel = (tag, o = {}) => ({ tag_name: tag, assets: [{ name: `Nearlan-beta-${tag.replace('-beta', '')}-windows.zip`, size: 10, digest: `sha256:${SHA}`, browser_download_url: `${DL}${tag}/x.zip`, ...o }] });
test('güncelleme: yalnızca daha yeni, özetli ve doğru adresteki sürüm seçilir', () => {
  assert.ok(isNewer('v0.5-beta', '0.4.0') && isNewer('0.10.0', '0.9.3') && isNewer('v0.5.1-beta', '0.5.0') && !isNewer('v0.5-beta', '0.5.0') && !isNewer('zzz', '0.1.0'));
  assert.equal(pickRelease([rel('v0.5-beta'), rel('v0.7-beta'), rel('v0.6-beta')], '0.5.0').version, '0.7');
  assert.equal(pickRelease([rel('v0.4-beta')], '0.5.0'), null);
  assert.equal(pickRelease([rel('v0.6-beta', { digest: null })], '0.5.0'), null);
  assert.equal(pickRelease([rel('v0.6-beta', { browser_download_url: 'https://ornek.com/x.zip' })], '0.5.0'), null);
  assert.equal(pickRelease([{ ...rel('v0.6-beta'), draft: true }], '0.5.0'), null);
  assert.equal(pickRelease('bozuk', '0.5.0'), null);
});
test('güncelleme: indirir, doğrular, değiştirir; olmazsa eskisi durur', async (t) => {
  const base = await tmp('gunc'), app = path.join(base, 'app'), data = path.join(base, 'veri');
  const pack = (v) => [['Nearlan-win32-x64/Nearlan.exe', `exe ${v}`], ['Nearlan-win32-x64/resources/app/package.json', JSON.stringify({ name: 'nearlan', version: v })], ['Nearlan-win32-x64/resources/app/src/yeni.js', 'yeni']];
  await fs.mkdir(path.join(app, 'resources/app/src'), { recursive: true });
  await fs.writeFile(path.join(app, 'Nearlan.exe'), 'exe eski');
  await fs.writeFile(path.join(app, 'resources/app/src/silinen.js'), 'eski');
  await fs.writeFile(path.join(app, 'benim-notum.txt'), 'not');
  let zip = makeZip(pack('0.9.0')), digest = null;
  const srv = http.createServer((q, s) => { if (q.url === '/zip') return s.end(zip); s.end(JSON.stringify([rel('v0.9-beta', { size: zip.length, digest: `sha256:${digest ?? createHash('sha256').update(zip).digest('hex')}`, browser_download_url: `http://127.0.0.1:${srv.address().port}/zip` })])); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const make = () => new Updater({ current: '0.5.0', dataDir: data, appDir: app, feed: `http://127.0.0.1:${srv.address().port}/liste` });
  digest = 'b'.repeat(64);
  const bad = make(); await bad.check();
  await assert.rejects(bad.prepare(), /HASH_UYUSMADI/);
  digest = null; zip = makeZip(pack('0.4.0')); // etiketi yeni, içi eski
  const old = make(); await old.check();
  await assert.rejects(old.prepare(), /GUNCELLEME_BOZUK/);
  zip = makeZip([['baska/x.txt', '1']]);
  const alien = make(); await alien.check();
  await assert.rejects(alien.prepare(), /GUNCELLEME_BOZUK/);
  assert.equal(await fs.readFile(path.join(app, 'Nearlan.exe'), 'utf8'), 'exe eski');

  zip = makeZip(pack('0.9.0'));
  const u = make(); assert.equal((await u.check()).version, '0.9');
  const from = path.dirname(await u.prepare());
  await swapFiles(from, app);
  assert.equal(await fs.readFile(path.join(app, 'Nearlan.exe'), 'utf8'), 'exe 0.9.0');
  assert.equal(await fs.readFile(path.join(app, 'benim-notum.txt'), 'utf8'), 'not');
  assert.deepEqual(await fs.readdir(path.join(app, 'resources/app/src')), ['yeni.js']);
  await u.cleanup();
  assert.deepEqual((await fs.readdir(app)).sort(), ['Nearlan.exe', 'benim-notum.txt', 'resources']);
  // Yarıda kalırsa geri alınır.
  const broken = path.join(base, 'bozuk'); await fs.mkdir(path.join(broken, 'resources'), { recursive: true });
  await fs.writeFile(path.join(broken, 'Nearlan.exe'), 'exe X');
  const cp = fs.cp; fs.cp = async (a, b, o) => { if (a.endsWith('resources')) throw new Error('disk dolu'); return cp(a, b, o); };
  try { await assert.rejects(swapFiles(broken, app, { waitMs: 500 }), /disk dolu/); } finally { fs.cp = cp; }
  assert.equal(await fs.readFile(path.join(app, 'Nearlan.exe'), 'utf8'), 'exe 0.9.0');
  assert.deepEqual(await fs.readdir(path.join(app, 'resources/app/src')), ['yeni.js']);
});

// ---- level.dat ----
const str = (s) => { const b = Buffer.from(s), l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]); };
const tag = (type, name, body) => Buffer.concat([Buffer.from([type]), str(name), body]);
const comp = (...k) => Buffer.concat([...k, Buffer.from([0])]);
const int = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
function level(name, { player = 'yeni', extra = 0 } = {}) {
  const who = player === 'yeni' ? [tag(11, 'singleplayer_uuid', Buffer.concat([int(4), int(1), int(2), int(3), int(4)]))]
    : player === 'eski' ? [tag(10, 'Player', comp(tag(9, 'Inventory', Buffer.concat([Buffer.from([10]), int(2), comp(tag(8, 'id', str('minecraft:elmas'))), comp(tag(1, 'Count', Buffer.from([3])))])), tag(6, 'x', Buffer.alloc(8))))] : [];
  return gzipSync(tag(10, '', comp(tag(10, 'Data', comp(tag(3, 'DataVersion', int(4000 + extra)), ...who, tag(9, 'ServerBrands', Buffer.concat([Buffer.from([8]), int(1), str('vanilla')])), tag(10, 'Version', comp(tag(8, 'Name', str('26.4.1')))), tag(8, 'LevelName', str(name)))))));
}
test('level.dat: ad ve sürüm okunur, son oyuncunun kaydı çıkar, gerisi aynı kalır', () => {
  for (const player of ['yeni', 'eski']) {
    const f = level('Bizim Dünya', { player }), clean = withoutPlayer(f);
    assert.deepEqual(readLevel(f), { name: 'Bizim Dünya', mc: '26.4.1' });
    assert.deepEqual(gunzipSync(clean), gunzipSync(level('Bizim Dünya', { player: null })));
  }
  const none = level('A', { player: null });
  assert.equal(withoutPlayer(none), none);
  for (const bad of [Buffer.from('x'), gzipSync(Buffer.from([10, 0, 0, 10])), gzipSync(Buffer.alloc(0)), gzipSync(tag(10, '', comp(tag(10, 'Data', Buffer.from([12, 0, 1, 65, 0x7f, 0xff, 0xff, 0xff])))))]) assert.throws(() => readLevel(bad), /DUNYA_BOZUK/);
});

// ---- dünya ----
async function mc(name) {
  const base = await tmp(name), saves = path.join(base, 'mc', 'saves');
  await fs.mkdir(saves, { recursive: true });
  const w = new WorldManager({ dataDir: path.join(base, 'veri'), savesDir: () => saves });
  await w.load();
  return { w, saves, base };
}
async function world(saves, folder, text = '1') {
  const d = path.join(saves, folder);
  await fs.mkdir(path.join(d, 'dimensions/minecraft/overworld/region'), { recursive: true });
  await fs.writeFile(path.join(d, 'level.dat'), level('Bizim Dünya'));
  await fs.writeFile(path.join(d, 'session.lock'), '☃');
  await fs.writeFile(path.join(d, 'dimensions/minecraft/overworld/region/r.0.0.mca'), Buffer.concat([Buffer.alloc(9000, 7), Buffer.from(text)]));
  await fs.mkdir(path.join(d, 'players/data'), { recursive: true });
  await fs.writeFile(path.join(d, 'players/data/ada.dat'), 'ada');
  return d;
}
const region = (d) => fs.readFile(path.join(d, 'dimensions/minecraft/overworld/region/r.0.0.mca')).then((b) => b.subarray(9000).toString());
const copyFrom = (x) => (R) => async (dest) => { await fs.copyFile((await x.w.offer(R.id, R.rev)).file, dest); };

test('dünya: bir kişiden diğerine geçer, oynanınca geri döner, eski hâli saklanır', async () => {
  const a = await mc('da'), b = await mc('db'), from = copyFrom(a), back = copyFrom(b);
  const dir = await world(a.saves, 'Yeni Dünya');
  assert.deepEqual((await a.w.scan()).map((s) => [s.folder, s.name, s.mc]), [['Yeni Dünya', 'Bizim Dünya', '26.4.1']]);
  const R1 = await a.w.share({ folder: 'Yeni Dünya' });
  assert.ok(cleanWorld(R1) && R1.no === 1);
  assert.equal((await a.w.status(R1)).state, 'guncel');
  assert.equal((await b.w.status(R1)).state, 'yok');
  const folder = await b.w.receive(R1, from(R1)), bd = path.join(b.saves, folder);
  assert.equal(folder, 'Bizim Dünya');
  assert.equal(await region(bd), '1');
  assert.equal(await fs.readFile(path.join(bd, 'players/data/ada.dat'), 'utf8'), 'ada', 'oyuncu kayıtları taşınır');
  assert.deepEqual(gunzipSync(await fs.readFile(path.join(bd, 'level.dat'))), gunzipSync(level('Bizim Dünya', { player: null })), 'öncekinin envanteri devralınmaz');
  assert.deepEqual(gunzipSync(await fs.readFile(path.join(dir, 'level.dat'))), gunzipSync(level('Bizim Dünya')), 'paylaşanın kendi dünyası değişmez');
  assert.equal((await b.w.status(R1)).state, 'guncel');
  // Değişmeden yeniden paylaşınca yeni sürüm oluşmaz.
  assert.equal((await a.w.share({ folder: 'Yeni Dünya' })).rev, R1.rev);

  await sleep(20);
  await world(b.saves, folder, '2');
  assert.equal((await b.w.status(R1)).state, 'degisti');
  const R2 = await b.w.share({ id: R1.id });
  assert.deepEqual([R2.no, R2.hist], [2, [R1.rev]]);
  assert.equal((await a.w.status(R2)).state, 'eski');
  assert.equal((await b.w.status(R1)).state, 'ileri');
  await a.w.receive(R2, back(R2));
  assert.equal(await region(dir), '2', 'aynı klasör güncellenir');
  assert.deepEqual(await fs.readdir(path.join(a.base, 'mc')), ['saves'], 'geçici klasör kalmaz');
  assert.deepEqual((await fs.readdir(path.join(a.base, 'veri/dunyalar', R1.id))).sort(), [`${R1.rev}.zip`, `${R2.rev}.zip`].sort());

  // İki tarafta ayrı oynandı: seçilen kalır, diğeri yedeklenir.
  await world(a.saves, 'Yeni Dünya', 'A3'); await world(b.saves, folder, 'B3');
  const R3 = await a.w.share({ id: R1.id });
  assert.equal((await b.w.status(R3)).state, 'catal');
  await b.w.receive(R3, from(R3));
  assert.equal(await region(bd), 'A3');
  const saved = (await fs.readdir(path.join(b.base, 'veri/dunyalar', R1.id))).find((n) => n.startsWith('yedek-'));
  await unzip(path.join(b.base, 'veri/dunyalar', R1.id, saved), path.join(b.base, 'ac'));
  assert.equal(await region(path.join(b.base, 'ac')), 'B3');
  // Kendi hâlini odadakinin yerine koymak: diğerleri bunu devam sayar.
  await world(b.saves, folder, 'B4'); await world(a.saves, 'Yeni Dünya', 'A4');
  const R4 = await a.w.share({ id: R1.id }), R5 = await b.w.share({ id: R1.id, over: R4 });
  assert.equal((await a.w.status(R5)).state, 'eski');
  assert.ok(R5.no > R4.no && cleanWorld(R5));
});
test('dünya: bozuk paket, açık dünya ve kötü yollar hiçbir şeyi değiştirmez', async () => {
  const a = await mc('dc'), b = await mc('dd');
  await world(a.saves, 'W');
  const R = await a.w.share({ folder: 'W' });
  await assert.rejects(b.w.receive(R, async (dest) => fs.writeFile(dest, 'sahte')), /HASH_UYUSMADI/);
  const evil = makeZip([['../../kotu.txt', 'x'], ['level.dat', 'x']]), E = { ...R, sha256: createHash('sha256').update(evil).digest('hex'), rev: randomUUID() };
  await assert.rejects(b.w.receive(E, async (dest) => fs.writeFile(dest, evil)), /ZIP_GUVENSIZ_YOL/);
  const empty = makeZip([['x.txt', 'x']]), M = { ...R, sha256: createHash('sha256').update(empty).digest('hex'), rev: randomUUID() };
  await assert.rejects(b.w.receive(M, async (dest) => fs.writeFile(dest, empty)), /DUNYA_BOZUK/);
  assert.deepEqual(await fs.readdir(b.saves), []);
  assert.deepEqual(await fs.readdir(path.join(b.base, 'mc')), ['saves']);
  for (const f of ['..', '../saves', 'yok', '', null]) await assert.rejects(a.w.share({ folder: f }), /DUNYA_YOK/);
  await assert.rejects(a.w.offer(R.id, '../../x'), /DUNYA_YOK/);
  assert.equal(await isOpen(path.join(a.saves, 'W')), false);
  assert.deepEqual(['CON', 'a/b:c', '..', 'iyi. '].map(folderName), ['Dunya CON', 'a_b_c', 'Minecraft', 'iyi'].map((x, i) => (i === 2 ? folderName('..') : x)));
  assert.ok(!/^\.|[\\/]/.test(folderName('..')));
  assert.equal(cleanWorld({ ...R, size: 1e12 }), null);
  assert.equal(cleanWorld({ ...R, hist: ['x'] }), null);
  assert.equal(compareWorld(null, R, false), 'yok');
  // Değiştirme sırasında kapanan bilgisayar: eski dünya geri gelir.
  await fs.rename(path.join(a.saves, 'W'), path.join(a.base, 'mc', '.eski'));
  await a.w.save({ dir: path.join(a.saves, 'W'), old: path.join(a.base, 'mc', '.eski') });
  await a.w.load();
  assert.equal(await region(path.join(a.saves, 'W')), '1');
});
test('zip: büyük küçük, boş ve Türkçe adlı dosyalar aynen geri açılır', async () => {
  const d = await tmp('zip'), z = path.join(d, 'a.zip'), big = Buffer.alloc(300000, 'ab');
  const items = { 'a.txt': Buffer.from('merhaba'), 'ş/ğ ü.bin': big, 'bos.dat': Buffer.alloc(0) };
  const r = await writeZip(Object.entries(items).map(([name, b]) => ({ name, size: b.length, read: async () => b })), z);
  assert.equal(r.sha256, createHash('sha256').update(await fs.readFile(z)).digest('hex'));
  await unzip(z, path.join(d, 'o'));
  for (const [n, b] of Object.entries(items)) assert.deepEqual(await fs.readFile(path.join(d, 'o', n)), b);
  await assert.rejects(writeZip([{ name: 'x', size: 1, read: async () => big }], z, { maxTotal: 10 }), /DUNYA_BUYUK/);
});

// ---- oda ----
async function lobby(t, names, opts = {}) {
  const bridge = fakeHub(), all = [];
  for (const n of names) all.push(await makePlayer(n, { bridge, ...opts }));
  t.after(() => Promise.all(all.map((p) => p.session.finish('test', { silent: true }))));
  await all[0].session.create();
  for (const p of all.slice(1)) await p.session.join(all[0].session.code);
  await until(() => all.every((p) => p.state?.members.length === names.length), 'herkes odada');
  return all;
}
test('sohbet: herkese ulaşır, sonradan giren geçmişi görür, taşkınlık sınırlanır', async (t) => {
  const [a, b] = await lobby(t, ['Ada', 'Bora']);
  b.session.agent.say('Selam <b>x</b>\u202e');
  await until(() => a.session.agent.chat.length === 1, 'ulaştı');
  assert.deepEqual([a.session.agent.chat[0].name, a.session.agent.chat[0].text], ['Bora', 'Selam <b>x</b>']);
  for (let i = 0; i < 40; i++) b.session.agent.say(`m${i}`);
  b.session.agent.offerFile({ id: 'c'.repeat(32), name: 'x', size: 5 });
  a.session.agent.say('son');
  await until(() => a.session.agent.chat.at(-1).text === 'son', 'son');
  assert.ok(a.session.agent.chat.length <= 14, String(a.session.agent.chat.length));
  assert.ok(!a.session.agent.chat.some((x) => x.file), 'kimliği olmayan kişi dosya duyuramaz');
  b.session.bridge.current.close('koptu');
  await until(() => a.state.members.find((m) => m.name === 'Bora')?.online, 'döndü');
  a.session.agent.say('yeniden');
  await until(() => b.session.agent.chat.at(-1).text === 'yeniden', 'sürüyor');
  assert.deepEqual(b.session.agent.chat.map((x) => x.no), a.session.agent.chat.map((x) => x.no), 'yinelenme yok');
  assert.equal(cleanChat({}), '');
  assert.deepEqual(['..\\..\\a.exe', 'CON.txt', 'ok.zip', '', 'a\u202egpj.exe'].map(cleanFileName), ['_.._a.exe', '_CON.txt', 'ok.zip', 'dosya', 'a_gpj.exe']);
});
test('oda türü ve dünya: yalnız Minecraft odasında, devamını herkes verebilir', async (t) => {
  const [a, b, c] = await lobby(t, ['Ada', 'Bora', 'Can']);
  assert.equal(b.state.kind, 'minecraft');
  const W = (o) => ({ id: randomUUID(), rev: randomUUID(), no: 1, hist: [], size: 5, sha256: SHA, name: 'D', mc: '26.4.1', ...o });
  a.session.host.setKind('diger');
  await until(() => b.state.kind === 'diger', 'tür');
  b.session.agent.shareWorld(W());
  await sleep(50);
  assert.equal(a.state.world, null, 'başka oyunda dünya yok');
  a.session.host.setKind('minecraft');
  const w1 = W(), w2 = W({ id: w1.id, no: 2, hist: [w1.rev] });
  b.session.agent.shareWorld(w1);
  await until(() => c.state.world?.rev === w1.rev, 'paylaşıldı');
  c.session.agent.shareWorld(W());
  await sleep(50);
  assert.equal(a.state.world.rev, w1.rev, 'başkasının dünyası başka bir dünyayla değiştirilemez');
  c.session.agent.shareWorld(w2);
  await until(() => a.state.world.rev === w2.rev, 'devamı');
  assert.equal(a.state.world.byName, 'Can');
  assert.deepEqual(a.state.members.map((m) => m.world), [false, false, true]);
  await c.session.leave();
  await until(() => a.state.world === null, 'kimsede kalmadı');
});
test('dünya eşitleme: oynayan bırakınca diğerleri kendiliğinden alır', async (t) => {
  const [a, b] = await lobby(t, ['Ada', 'Bora']);
  const A = await mc('sa'), B = await mc('sb'), mk = (p, x, o) => { const s = new WorldSync({ worlds: x.w, getAgent: () => p.session.agent, tickMs: 30, retryMs: 50, fetchFrom: (_, R, dest) => copyFrom(o)(R)(dest) }); t.after(() => s.stop()); return s; };
  for (const p of [a, b]) for (const m of p.session.host?.members.values() ?? []) m.peer = m.id.padEnd(64, '0').replace(/[^0-9a-f]/g, '0');
  const sa = mk(a, A, B), sb = mk(b, B, A);
  await world(A.saves, 'W');
  a.session.agent.shareWorld(await A.w.share({ folder: 'W' }));
  await until(() => sb.status?.state === 'yok', 'görünüyor');
  await sleep(150);
  assert.deepEqual(await fs.readdir(B.saves), [], 'ilk alış kendiliğinden olmaz');
  const folder = await sb.take(b.state.world);
  await until(() => a.state.members.every((m) => m.world), 'ikisinde de var');
  // Bora sunucu açıkken oynuyor: kapanana kadar Ada'nınki paylaşılmaz, sonra kendiliğinden geçer.
  await sleep(20);
  await world(B.saves, folder, 'bora');
  await until(async () => (await region(path.join(A.saves, 'W'))) === 'bora', 'Ada aldı');
  await until(() => sa.status?.state === 'guncel' && sb.status?.state === 'guncel', 'güncel');
  assert.equal(a.state.world.no, 2);
  // Kendiliğinden güncelleme kapatılabilir.
  await A.w.setAuto(a.state.world.id, false);
  await world(B.saves, folder, 'bora2');
  await until(() => sa.status?.state === 'eski', 'eski');
  await sleep(150);
  assert.equal(await region(path.join(A.saves, 'W')), 'bora');
});

// ---- canlı ölçüm ----
test('canlı ölçüm: takılmanın kimden kaynaklandığı bulunur', async (t) => {
  assert.deepEqual(fromPeers([{ ipv4: '10.70.0.2/16', lat_ms: '23.41', loss_rate: '1.0%' }, { ipv4: '10.70.0.1', lat_ms: '-', loss_rate: '-' }, { ipv4: '10.9.9.9', lat_ms: '1' }], [{ id: 'a', ip: '10.70.0.1' }, { id: 'b', ip: '10.70.0.2' }]), { b: [23.4, 1] });
  assert.deepEqual([grade([20, 0]), grade([120, 0]), grade([20, 9]), grade([null, 100]), grade(null)], ['iyi', 'orta', 'kotu', 'kotu', null]);
  assert.equal(cleanSample(['x', null]), null);
  const ok = [20, 0], bad = [30, 12], T = (o) => Object.fromEntries(Object.entries(o).map(([k, [links, net]]) => [k, { links, net }]));
  const ids = ['a', 'b', 'c'];
  assert.equal(diagnose({}, ids), null);
  assert.deepEqual(diagnose(T({ a: [{ b: ok }, null], b: [{ a: ok }, null] }), ['a', 'b']), { kind: 'iyi' });
  assert.deepEqual(diagnose(T({ a: [{ b: bad }, ok], b: [{ a: ok }, [400, 0]] }), ['a', 'b']), { kind: 'internet', id: 'b' });
  assert.deepEqual(diagnose(T({ a: [{ b: ok, c: bad }, ok], b: [{ c: bad }, ok] }), ids), { kind: 'kisi', id: 'c' });
  assert.deepEqual(diagnose(T({ a: [{ b: bad, c: ok }, ok], b: [{ c: ok }, ok] }), ids), { kind: 'hat', a: 'a', b: 'b' });

  const [a, b] = await lobby(t, ['Ada', 'Bora'], { hostOptions: { liveMs: 40 }, liveMs: 30 });
  for (const p of [a, b]) await p.session.agent.startNetwork();
  for (const p of [a, b]) p.nets[0].peers = async () => [1, 2].map((i) => ({ ipv4: p.nets[0].ip.replace(/\d+$/, i), lat_ms: '12.5', loss_rate: '0.0%', cost: 'p2p' }));
  await until(() => b.session.agent.live && Object.keys(b.session.agent.live).length === 2, 'tablo');
  assert.deepEqual(b.session.agent.live[a.me().id].links[b.me().id], [12.5, 0]);
});

// ---- arkadaşlar ----
/** Kimlikleri doğrulayan sahte ağ. */
function peerNet() {
  const nodes = new Map();
  return ({ secret, allow }) => {
    const n = new EventEmitter(), links = new Set();
    Object.assign(n, { id: createHash('sha256').update(secret).digest('hex'), links, running: false,
      start: async () => { n.running = true; nodes.set(n.id, n); }, stop: async () => { n.running = false; nodes.delete(n.id); for (const x of [...links]) n.cut(x); },
      isLinked: (id) => links.has(id), allow,
      cut: (id) => { links.delete(id); n.emit('offline', id); const o = nodes.get(id) ?? [...all].find((x) => x.id === id); if (o?.links.delete(n.id)) o.emit('offline', n.id); },
      connect: async (id) => { if (links.has(id)) return; const o = nodes.get(id); if (!o?.allow(n.id)) throw new Error('KISI_YOK'); links.add(id); o.links.add(n.id); n.emit('online', id); o.emit('online', n.id); },
      send: (id, m) => { if (!links.has(id)) return false; queueMicrotask(() => [...all].find((x) => x.id === id)?.emit('message', n.id, structuredClone(m))); return true; } });
    all.add(n);
    return n;
  };
}
const all = new Set();
test('arkadaşlık: yalnız odadakine istek, karşılıklı onay, davet, silme', async (t) => {
  const createNode = peerNet(), rooms = {}, mk = async (name) => { const f = new Friends({ dataDir: await tmp(name), createNode, myName: () => name, roomPeers: () => rooms[name] ?? [], tickMs: 20 }); await f.load(); t.after(() => f.stop()); return f; };
  const a = await mk('Ada'), b = await mk('Bora'), c = await mk('Can');
  await sleep(60);
  assert.equal(a.node.running, false, 'arkadaşı olmayan ağda görünmez');
  await assert.rejects(a.ask(b.id), /KISI_YOK/);
  Object.assign(rooms, { Ada: [b.id], Bora: [a.id] });
  a.setInRoom(true); b.setInRoom(true);
  await sleep(30);
  await a.ask(b.id);
  await until(() => b.view().requests.length === 1, 'istek');
  assert.deepEqual([b.view().requests[0].name, a.view().list.length], ['Ada', 0]);
  b.answer(a.id, true);
  await until(() => a.isFriend(b.id) && b.isFriend(a.id), 'arkadaş oldular');
  await until(() => a.view().list[0].online && a.view().list[0].inRoom, 'çevrim içi');
  // Odalar ayrılınca da bağ sürer; istenmeyen kişi hiçbir şey yollayamaz.
  rooms.Ada = rooms.Bora = [];
  b.setInRoom(false);
  await until(() => !a.view().list[0].inRoom, 'odadan çıktı');
  const code = (await import('../src/core/code.js')).generateCode();
  await a.invite(b.id, code);
  await until(() => b.view().invites[0]?.code === code, 'davet');
  b.handle(a.id, { t: 'davet', kod: 'bozuk' });
  b.handle(c.id, { t: 'davet', kod: code });
  b.handle(c.id, { t: 'istek', ad: 'Can' });
  b.handle(c.id, { t: 'kabul', ad: 'Can' });
  assert.deepEqual([b.view().invites.length, b.view().requests.length, b.view().list.length], [1, 0, 1]);
  // Kapatıp açınca liste durur. (Aynı kimlik iki kez açık olmasın diye b önce kapanır.)
  await b.stop();
  const again = new Friends({ dataDir: path.dirname(b.file), createNode, myName: () => 'Bora', roomPeers: () => [], tickMs: 1e6 });
  await again.load();
  assert.deepEqual([again.id, again.list.map((f) => f.name)], [b.id, ['Ada']]);
  await again.stop();
  Object.assign(rooms, { Ada: [c.id], Can: [a.id] });
  a.setInRoom(true); c.setInRoom(true);
  await sleep(30);
  await Promise.all([a.ask(c.id), c.ask(a.id)]);
  await until(() => a.isFriend(c.id) && c.isFriend(a.id), 'ikisi de isteyince onay gerekmez');
  await a.remove(c.id);
  await until(() => !c.isFriend(a.id), 'iki listeden de çıktı');
});
test('dosya: yalnız odaya verilen gönderilir, üstüne yazılmaz, internetten inmiş sayılır', async () => {
  const d = await tmp('dosya'), out = path.join(d, 'inen'), src = path.join(d, 'x.zip');
  await fs.writeFile(src, 'icerik');
  const s = new FileShare({ saveDir: () => d }), r = new FileShare({ saveDir: () => out, fetch: async (_, q, o) => { const f = await s.serve(q.id); await fs.copyFile(f.file, o.dest); return { size: f.size }; } });
  const o = await s.offer(src);
  const p1 = await r.download('p', { ...o, name: '..\\kotu.zip' }), p2 = await r.download('p', { ...o, name: '..\\kotu.zip' });
  assert.deepEqual((await fs.readdir(out)).sort(), ['_kotu (2).zip', '_kotu.zip']);
  assert.ok(p1 !== p2 && path.dirname(p1) === out);
  assert.match(await fs.readFile(`${p1}:Zone.Identifier`, 'utf8'), /ZoneId=3/);
  await assert.rejects(s.serve('0'.repeat(32)), /DOSYA_YOK/);
  await fs.writeFile(src, 'degisti!');
  await assert.rejects(r.download('p', o), /DOSYA_YOK/);
  assert.equal(r.view()[o.id].state, 'hata');
  assert.ok(isRisky('a.EXE') && isRisky('b.jar') && !isRisky('c.zip'));
});
