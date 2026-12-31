// Tek tık Minecraft sunucusu: sahte Mojang/Modrinth ve test/fake-mc.cjs ile. Gerçek sunucuyla deneme: tools/mc-server-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { cleanMcs } from '../src/core/mc-room.js';
import { chunksOf } from '../src/core/distance.js';
import { cleanPrefs, maxRam, memoryFor, properties } from '../src/core/mc-server.js';
import { guessOnline, offlineId } from '../src/core/mc-players.js';
import { readLevel, readRules } from '../src/core/level-dat.js';
import { mcPlayer } from './mc-helpers.js';
import { readMod } from '../src/core/crash.js';
import { hashFile } from '../src/core/download.js';
import { writeZip } from '../src/core/zip-write.js';
import { ModFinder } from '../src/core/mod-finder.js';
import { fakeHub, level, makeZip, ROOT, sleep, tmp, until } from './helpers.js';

const V4 = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
async function room() {
  const hub = fakeHub(), a = await mcPlayer('Ada', hub), b = await mcPlayer('Kaan', hub);
  await a.session.create();
  await b.session.join(a.session.code);
  await until(() => a.state?.members.length === 2 && b.me(), 'iki kişi');
  await a.session.setReady(true); await b.session.setReady(true);
  await until(() => a.state.ranking, 'ölçüm', 20000);
  a.session.host.selectHost(b.me().id);
  await until(() => b.session.agent.isHost, 'seçim');
  return { a, b, close: async () => { b.server.stopTimers(); await b.session.leave(); await a.session.leave(); } };
}

test('sunucu: seçilen kişi tek tıkla açar, dünya oynanıp yerine döner, kendi klasörü bozulmaz', async () => {
  const { a, b, close } = await room();
  await assert.rejects(b.start({ kind: 'kayit', folder: 'Ev', eula: false }), /ONAY_GEREKLI/);
  await assert.rejects(a.start({ kind: 'yeni' }), /SEN_SECILMEDIN/);
  await b.start({ kind: 'kayit', folder: 'Ev' });
  await until(() => a.state.server.status === 'calisiyor' && a.session.agent.connect?.reachable, 'arkadaş ulaşıyor');
  assert.deepEqual(b.nets.at(-1).ports, { tcp: a.state.server.game.options.tcp, udp: [] }); // yalnız oyunun portu
  assert.equal(a.state.server.game.options.tcp.length, 1);
  const base = a.state.world;
  assert.equal(base.name, 'Ev');
  const conf = await fs.readFile(path.join(b.server.dir(base.id), 'server.properties'), 'utf8');
  assert.ok(conf.includes('view-distance=10') && b.server.view().gb === 4, 'seçim yoksa otomatik');
  for (const l of ['server-ip=127.0.', 'enable-rcon=false', 'online-mode=true', 'difficulty=normal']) assert.ok(conf.includes(l), l);
  assert.ok(b.server.command('/oyna') && b.server.command('oyna'));
  assert.equal(b.server.command('  '), false);
  await until(() => b.servers.log.some((l) => l.includes('oynandi 2')), 'komut');
  assert.equal(await fs.stat(path.join(b.saves, 'Ev', 'oynandi.txt')).catch(() => null), null); // asıl dünyaya dokunulmadı
  a.session.host.requestStop(); // oda sahibi de durdurabilir
  await until(() => a.state.server.status === 'kapali', 'kapandı', 15000);
  assert.equal(await fs.readFile(path.join(b.saves, 'Ev', 'oynandi.txt'), 'utf8'), '2');
  await until(() => a.state.world.no === 2, 'yeni hâli odada');
  assert.ok(a.state.world.hist.includes(base.rev));
  assert.equal(await fs.stat(path.join(b.server.dir(base.id), 'world')).catch(() => null), null);
  assert.deepEqual(b.nets.at(-1).ports, { tcp: [], udp: [] });

  // İkinci açılış kaldığı yerden sürer; kişinin seçtiği RAM ve görüş mesafesi geçerlidir.
  Object.assign(b.prefs, { ram: 6, flow: 'ozel', own: { sim: 7, view: 11 } });
  let args = null;
  const run = b.servers.run;
  b.servers.run = (o) => run.call(b.servers, { ...o, prepare: async (x) => { const r = await o.prepare(x); args = r.args; return r; } });
  await b.start({ kind: 'oda' });
  assert.ok(args.includes('-Xmx6G'), String(args));
  assert.ok(args.includes('-Duser.language=en'), 'Türkçe Windows harfleri bozmasın');
  assert.equal(b.server.view().gb, 6);
  assert.match(await fs.readFile(path.join(b.server.dir(base.id), 'server.properties'), 'utf8'), /view-distance=11\n[^]*simulation-distance=7\n|simulation-distance=7\n[^]*view-distance=11\n/);
  assert.deepEqual(b.server.view().chunks, { sim: 7, view: 11 });
  b.server.command('oyna');
  await until(() => b.servers.log.some((l) => l.includes('oynandi 3')), 'devam');
  await b.servers.stop();
  assert.equal(await fs.readFile(path.join(b.saves, 'Ev', 'oynandi.txt'), 'utf8'), '3');
  await close();
});

test('sunucu: "sunucuda gerekmez" yazan kitaplığı başka bir mod istiyorsa o da konur', async () => {
  const { McServer } = await import('../src/core/mc-server.js'), base = await tmp('gerek'), modsDir = path.join(base, 'mods'), dir = path.join(base, 'sunucu');
  await fs.mkdir(modsDir, { recursive: true });
  const toml = (id, ...deps) => `modLoader="javafml"\n[[mods]]\nmodId="${id}"\n` + deps.map(([d, side, must = true]) => `[[dependencies.${id}]]\nmodId="${d}"\nmandatory=${must}\n${side ? `side="${side}"\n` : ''}`).join('');
  const jars = { balik: toml('balik', ['forge', 'BOTH'], ['ipucu'], ['minimap', 'CLIENT'], ['fare', 'BOTH', false]), ipucu: toml('ipucu', ['sekme', 'BOTH']), sekme: toml('sekme'), minimap: toml('minimap'), fare: toml('fare'), isik: `clientSideOnly=true\n${toml('isik')}`, kukla: toml('kukla', ['minecraft', 'CLIENT']) }, mods = [];
  for (const [k, body] of Object.entries(jars)) {
    const file = path.join(modsDir, `${k}.jar`);
    await fs.writeFile(file, makeZip([['META-INF/mods.toml', body]]));
    mods.push({ project: k, file: `${k}.jar`, sha512: await hashFile(file, 'sha512') });
  }
  const place = async (loader, skip = []) => {
    const self = { mods: { state: { installed: [], hand: [], extra: [], placed: [] }, handOn: new Set(), modsDir, key: () => null, lookup: async () => ({ mods }) }, skip: new Set(skip), readFixes: async () => new Set(), fetcher: async () => mods.map((x) => ({ id: x.project, server_side: ['balik', 'isik', 'kukla'].includes(x.project) ? 'required' : 'unsupported' })) };
    const n = await McServer.prototype.placeMods.call(self, dir, { mc: '1.20.1', loader: `${loader}-47.4.0`, mods: [], other: [] }, () => {}), got = (await fs.readdir(path.join(dir, 'mods'))).sort();
    assert.equal(n, got.length);
    return got;
  };
  assert.deepEqual(await place('forge'), ['balik.jar', 'ipucu.jar', 'kukla.jar', 'sekme.jar']); // zincirleme; oyuncuya özel ve isteğe bağlı olanlar konmaz, oyunu yanlışlıkla "CLIENT" isteyen konur
  assert.deepEqual(await place('neoforge'), ['balik.jar', 'ipucu.jar', 'kukla.jar', 'sekme.jar']);
  assert.deepEqual(await place('forge', ['ipucu']), ['kukla.jar']); // kişinin sunucuda kapattığı geri gelmez, onu isteyen de konmaz
  assert.deepEqual(await place('forge', ['balik']), ['kukla.jar']); // isteyen yoksa kitaplık da konmaz
});

test('sunucu: "sunucuda gerekmez" yazan Forge modu ağ kanalı açıyorsa sunucuya da konur, yoksa kimse giremez', async () => {
  const { McServer } = await import('../src/core/mc-server.js'), base = await tmp('kanal'), modsDir = path.join(base, 'mods'), dir = path.join(base, 'sunucu'), mods = [];
  await fs.mkdir(modsDir, { recursive: true });
  const toml = (id, top = '') => `${top}modLoader="javafml"\n[[mods]]\nmodId="${id}"\n`;
  const jars = { yagmur: [toml('yagmur'), 'x NetworkRegistry newSimpleChannel equals'], serbest: [toml('serbest'), 'newSimpleChannel acceptMissingOr'], golge: [toml('golge'), 'net/minecraft/client/Minecraft'], yalniz: [toml('yalniz', 'clientSideOnly=true\n'), 'newSimpleChannel'] };
  for (const [k, [body, code]] of Object.entries(jars)) {
    const file = path.join(modsDir, `${k}.jar`);
    await fs.writeFile(file, makeZip([['META-INF/mods.toml', body], ['a/Ag.class', code]]));
    mods.push({ project: k, file: `${k}.jar`, sha512: await hashFile(file, 'sha512') });
  }
  const place = async (loader, only = []) => {
    const self = { mods: { state: { installed: [], hand: [], extra: [], placed: [] }, handOn: new Set(), modsDir, key: () => null, lookup: async () => ({ mods }) }, skip: new Set(), only: new Set(only), readFixes: async () => new Set(), fetcher: async () => mods.map((x) => ({ id: x.project, server_side: 'unsupported' })) };
    const n = await McServer.prototype.placeMods.call(self, dir, { mc: '1.20.1', loader, mods: [], other: [] }, () => {}), got = await fs.readdir(path.join(dir, 'mods'));
    assert.equal(n, got.length);
    return got;
  };
  assert.deepEqual(await place('forge-47.4.0'), ['yagmur.jar']);
  assert.deepEqual(await place('forge-47.4.0', ['yagmur.jar']), [], 'sunucuyu durdurduğu görülmüşse konmaz');
  assert.deepEqual(await place('0.16.9'), [], 'Fabric böyle bir şey istemez');
});

test('sunucu: paketin kendi modlarından sunucuda çalışmayanlar konmaz, bir mod isterse konur', async () => {
  const { McServer } = await import('../src/core/mc-server.js'), { shareKey } = await import('../src/core/mod-list.js'), base = await tmp('paketici'), modsDir = path.join(base, 'mods'), dir = path.join(base, 'sunucu');
  await fs.mkdir(modsDir, { recursive: true });
  const toml = (id, title, need) => `modLoader="javafml"\n[[mods]]\nmodId="${id}"\ndisplayName="${title}"\n${need ? `[[dependencies.${id}]]\nmodId="${need}"\nmandatory=true\nside="BOTH"\n` : ''}`;
  const jars = { silah: toml('silah', 'Silahlar'), arama: toml('arama', 'Arama Kutusu'), menu: toml('menu', 'Güzel Menü'), ayni: toml('ayni', 'Bambaşka Mod') };
  const write = async (k, body) => fs.writeFile(path.join(modsDir, `${k}.jar`), makeZip([['META-INF/mods.toml', body]]));
  for (const [k, body] of Object.entries(jars)) await write(k, body);
  await write('temel', toml('temel', 'Temel'));
  const listed = [{ project: 'temel000', version: 'temel001', file: 'temel.jar', url: 'x', size: 1, sha512: await hashFile(path.join(modsDir, 'temel.jar'), 'sha512') }], share = { mc: '1.20.1', loader: 'forge-47.4.0', mods: listed, other: [] }, asked = [];
  const page = (slug, title) => ({ id: slug.padEnd(8, '0'), slug, title, project_type: 'mod', server_side: 'unsupported' });
  const place = async (over = {}) => {
    const self = { mods: { state: { mods: listed, installed: [], hand: [], placed: [], extra: Object.keys(jars).map((k) => ({ file: `${k}.jar` })) }, handOn: new Set(), modsDir, key: () => shareKey(share) }, skip: new Set(), only: new Set(), readFixes: async () => new Set(), screenOnly: McServer.prototype.screenOnly, fetcher: async (u) => { asked.push(u); return [page('arama', 'Arama Kutusu'), page('menu', 'Güzel Menü'), page('ayni', 'Başka Şey')]; }, ...over };
    const n = await McServer.prototype.placeMods.call(self, dir, share, () => {}), got = (await fs.readdir(path.join(dir, 'mods'))).sort();
    assert.equal(n, got.length);
    return got;
  };
  assert.deepEqual(await place(), ['ayni.jar', 'silah.jar', 'temel.jar'], 'adı tutmayan sayfaya güvenilmez');
  assert.ok(asked.length > 0);
  await write('silah', toml('silah', 'Silahlar', 'arama'));
  assert.deepEqual(await place(), ['arama.jar', 'ayni.jar', 'silah.jar', 'temel.jar']);
  assert.deepEqual(await place({ fetcher: async (u) => { if (u.includes('temel000')) return []; throw new Error('MOD_BAGLANTI'); } }), ['arama.jar', 'ayni.jar', 'menu.jar', 'silah.jar', 'temel.jar'], 'bakılamazsa hepsi konur');
  assert.deepEqual(await place({ only: new Set(['arama.jar']) }), ['ayni.jar', 'temel.jar'], 'sunucuyu durduranı isteyen de konmaz');
  await fs.writeFile(path.join(modsDir, 'silah.jar'), makeZip([['META-INF/mods.toml', toml('silah', 'Silahlar', 'arama')], ['data/silah/loot_tables/blocks/masa.json', '{}']]));
  assert.deepEqual(await place({ only: new Set(['arama.jar']) }), ['arama.jar', 'ayni.jar', 'silah.jar', 'temel.jar'], 'isteyeni dünyaya blok ekliyorsa ikisi de konur');
});

test('sunucu: yalnız oyuncuda çalışan modlar sunucuyu durdurursa kendiliğinden çıkarılıp yeniden açılır ve hatırlanır', async () => {
  const { b, close } = await room(), S = b.server, seen = () => fs.readFile(path.join(S.root, 'cokmeler.txt'), 'utf8');
  b.session.agent.shareMods(b.N.share('iyi', 'ekranci', 'pencere'));
  await until(() => b.state.mods, 'liste');
  await b.start({ kind: 'yeni', name: 'Köy' });
  assert.deepEqual(await fs.readdir(path.join(S.now.dir, 'mods')), ['iyi.jar']);
  assert.equal(S.problem, null);
  assert.equal(await seen(), 'ekranci\npencere\n', 'arka arkaya ikisi de bulunur');
  assert.deepEqual(cleanMcs(S.info()).atla, ['ekranci.jar', 'pencere.jar'], 'devralan da koymaz');
  assert.ok(b.servers.log.some((l) => /sunucuya konmadı: .*EKRANCI/i.test(l)));
  await b.servers.stop();
  S.only = null; // Nearlan yeniden açılmış gibi
  await b.start({ kind: 'yeni', name: 'Kasaba' });
  assert.equal(await seen(), 'ekranci\npencere\n', 'ikinci seferde çökmeden açılır');
  await b.servers.stop();
  // Dünyaya blok ekleyen mod kendiliğinden çıkarılmaz: dünyadaki blokları silinirdi. Kişiye sorulur.
  b.session.agent.shareMods(b.N.share('iyi', 'bloklu'));
  await until(() => b.state.mods?.count === 2 || b.state.mods?.mods?.length === 2, 'bloklu liste');
  await assert.rejects(b.start({ kind: 'yeni', name: 'Tarla' }), /ERKEN_KAPANDI/);
  assert.deepEqual(S.problem.suspects.map((x) => [x.file, x.content]), [['bloklu.jar', true]]);
  assert.ok(!S.only.has('bloklu.jar'));
  await close();
});

test('sunucu: açılışta eksik çıkan mod elimizdeyse eklenir ve sunucu kendiliğinden yeniden açılır', async () => {
  const { b, close } = await room();
  b.session.agent.shareMods(b.N.share('iyi', 'isteyen', 'harita'));
  await until(() => b.state.mods, 'liste');
  await b.start({ kind: 'yeni', name: 'Köy' });
  assert.deepEqual((await fs.readdir(path.join(b.server.now.dir, 'mods'))).sort(), ['harita.jar', 'isteyen.jar', 'iyi.jar']);
  assert.equal(b.server.problem, null);
  assert.equal((await b.server.readMark(b.server.now.dir)).acildi, true);
  await b.servers.stop();
  assert.deepEqual((await fs.readdir(b.server.root)).filter((x) => x.length === 36).length, 1, 'ilk deneme ikinci klasör bırakmaz');
  // Gerçekten elimizde olmayan mod: bir kez denenir, nedeni söylenir.
  b.session.agent.shareMods(b.N.share('iyi', 'isteyen'));
  await until(() => b.state.mods?.count === 2 || b.state.mods?.mods?.length === 2, 'yeni liste');
  await assert.rejects(b.start({ kind: 'yeni', name: 'Kasaba' }), /ERKEN_KAPANDI/);
  assert.deepEqual([b.server.problem.kind, b.server.problem.missing], ['eksik', ['harita']]);
  // Kimsede yok: Modrinth'te bulunur, tek tıkla sunucuya konur ve hatırlanır.
  const body = (m) => b.N.files.get(m.url);
  b.server.finder = new ModFinder({ mods: b.mods, open: (m) => ({ stat: async () => ({ size: m.size }), read: async (to, off, len, pos) => { body(m).copy(to, off, pos, pos + len); } }) });
  b.server.seek();
  await b.server.problem.lost.done;
  assert.deepEqual(b.server.problem.lost.map((x) => [x.id, x.state, x.project]), [['harita', 'var', 'harita00']]);
  assert.doesNotThrow(() => structuredClone(b.server.view()));
  await b.server.addLost(true);
  assert.equal(b.server.problem.lost[0].on, true);
  await b.start({ kind: 'yeni', name: 'Liman' });
  assert.deepEqual((await fs.readdir(path.join(b.server.now.dir, 'mods'))).sort(), ['harita.jar', 'isteyen.jar', 'iyi.jar']);
  assert.deepEqual(b.server.info().ek, ['m:harita00<isteyen0'], 'devralan da koyar');
  assert.equal(b.mods.state.mods.length, 0, 'liste kişinin kendi modları değilse onlara dokunulmaz');
  await b.servers.stop();
  // İsteyen mod yoksa konmaz; ayar yeniden açılışta da durur.
  b.server.fixes = null;
  b.session.agent.shareMods(b.N.share('iyi'));
  await until(() => b.state.mods?.count === 1 || b.state.mods?.mods?.length === 1, 'kısa liste');
  await b.start({ kind: 'yeni', name: 'Tepe' });
  assert.deepEqual(await fs.readdir(path.join(b.server.now.dir, 'mods')), ['iyi.jar']);
  assert.deepEqual([...b.server.fixes], ['m:harita00<isteyen0']);
  await b.servers.stop();
  await close();
});

test('sunucu: açılamayan denemeler yer kaplamaz, klasör sonraki dünyaya kullanılır, gerçek dünyalara dokunulmaz', async () => {
  const { b, close } = await room(), S = b.server, dirs = async () => (await fs.readdir(S.root)).filter((x) => x.length === 36), has = (...p) => fs.stat(path.join(S.root, ...p)).then(() => true, () => false);
  b.session.agent.shareMods(b.N.share('iyi', 'cokert'));
  await until(() => b.state.mods, 'liste');
  await assert.rejects(b.start({ kind: 'yeni', name: 'Köy' }), /ERKEN_KAPANDI/);
  const [first] = await dirs();
  assert.deepEqual([(await S.readMark(S.dir(first))).bos, await has(first, 'mods'), await has(first, 'world'), await has(first, 'server.jar')], [true, false, false, true]);
  await fs.writeFile(path.join(S.root, first, 'eski-ayar.txt'), 'x');
  await assert.rejects(b.start({ kind: 'yeni', name: 'Köy' }), /ERKEN_KAPANDI/);
  assert.deepEqual([await dirs(), await has(first, 'eski-ayar.txt')], [[first], false]);
  // Eski sürümlerden kalan artıklar ve korunması gerekenler
  const id = (n) => `${String(n).repeat(8)}-bbbb-4ccc-8ddd-eeeeeeeeeeee`, mark = { hist: [], no: 0, name: 'x', mc: '26.4.1', type: 'fabric', loader: '0.20.1', rev: null, fresh: true, dirty: false };
  const make = async (n, m, ...names) => { for (const f of names) { await fs.mkdir(path.dirname(path.join(S.root, id(n), f)), { recursive: true }); await fs.writeFile(path.join(S.root, id(n), f), 'dosya'); } if (m) await S.mark(S.dir(id(n)), { ...mark, id: id(n), ...m }); };
  await make(1, {}, 'mods/a.jar', 'world/level.dat'); // açılamamış, eski sürümün bıraktığı
  await make(2, null, 'mods/a.jar'); // yarım kalan hazırlık
  await make(3, { rev: id(9), fresh: true }, 'mods/a.jar', 'ops.json'); // oynanmış dünyanın klasörü
  await make(4, {}, 'mods/a.jar', 'ops.json'); // yetkili listesi olan
  await make(5, null, 'world/level.dat'); // tanınmayan ama dünyası var
  await make(7, { rev: id(9), fresh: false }, '.anlik/1.yama', '.anlik/kopya/world/level.dat', 'ops.json'); // kayıt sırasında bilgisayar kapanınca kalan ara yedekler
  await S.tidy(true);
  assert.deepEqual([await has(id(2), 'mods'), await has(id(7), '.anlik')], [true, true], 'yalnız bakınca silmez');
  await S.recover();
  assert.deepEqual((await dirs()).filter((x) => x !== first && x !== id(1)).sort(), [id(3), id(4), id(5), id(7)]);
  assert.deepEqual([await has(id(7), '.anlik'), await has(id(7), 'ops.json')], [false, true], 'kapanmış sunucunun ara yedekleri kalmaz');
  assert.equal((await dirs()).length, 5, 'boş klasörlerden yalnız biri kalır');
  assert.deepEqual([await has(id(3), 'mods'), await has(id(3), 'ops.json'), await has(id(4), 'ops.json'), await has(id(5), 'world', 'level.dat')], [false, true, true, true]);
  // Hiç açılamadan yarıda kalan sunucu, kişinin dünyaları arasına boş bir dünya koymaz.
  await make(6, { dirty: true, acildi: false }, 'world/level.dat');
  assert.equal(await S.recover(), 0);
  assert.deepEqual(await fs.readdir(b.saves), ['Ev']);
  // Dünyası henüz yerine konamamış sunucunun ara yedeklerine dokunulmaz.
  await make(8, { dirty: true, acildi: true, rev: id(9), fresh: false }, 'world/level.dat', '.anlik/1.yama');
  await S.recover();
  assert.deepEqual([(await S.readMark(S.dir(id(8)))).dirty, await has(id(8), '.anlik'), await has(id(8), 'world', 'level.dat')], [true, true, true]);
  await close();
});

test('sunucu: kayıt sırasında bilgisayar kapanırsa dünya kurtarılır, yarım paket ve ara yedek kalmaz', async () => {
  const { b, close } = await room(), S = b.server, W = S.worlds, id = 'cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee', dir = S.dir(id), store = path.join(W.store, id);
  for (const f of ['world/region/r.0.0.mca', '.anlik/1.yama']) { await fs.mkdir(path.dirname(path.join(dir, f)), { recursive: true }); await fs.writeFile(path.join(dir, f), 'son hâl'); }
  await fs.copyFile(path.join(b.saves, 'Ev', 'level.dat'), path.join(dir, 'world', 'level.dat'));
  await S.mark(dir, { id, hist: [], no: 0, name: 'Gece', mc: '26.4.1', type: 'vanilla', loader: null, rev: null, fresh: true, dirty: true, acildi: true });
  // Paket yazılırken başka adla durur; asıl adı ancak bitince konur.
  await fs.mkdir(store, { recursive: true });
  let during = null;
  await writeZip([{ name: 'a', size: 1, read: async () => { during = await fs.readdir(store); return Buffer.from('a'); } }], path.join(store, 'deneme.zip'));
  assert.deepEqual([during, await fs.readdir(store)], [['deneme.zip.yarim'], ['deneme.zip']]);
  await fs.rm(path.join(store, 'deneme.zip'));
  await fs.writeFile(path.join(store, `${V4}.zip.yarim`), 'yarım');
  await W.load();
  assert.deepEqual(await fs.readdir(store), [], 'yarım paket açılışta silinir');
  assert.equal(await S.recover(), 1);
  const w = W.entry(id);
  assert.equal(await fs.readFile(path.join(w.dir, 'region', 'r.0.0.mca'), 'utf8'), 'son hâl');
  assert.deepEqual(await fs.readdir(store), [`${w.rev}.zip`]);
  assert.deepEqual((await fs.readdir(dir)).filter((n) => ['.anlik', 'world', 'mods'].includes(n)), []);
  await close();
});

test('sunucu: açıkken çöküp kapanmayan sunucu kapatılır ve dünya kaydedilir; sohbetteki aynı yazı kapatmaz', async () => {
  const { a, b, close } = await room();
  b.servers.hungWait = 1000;
  await b.start({ kind: 'kayit', folder: 'Ev' });
  b.server.command('oyna');
  b.server.command('konus');
  await sleep(1800);
  assert.equal(b.servers.status, 'calisiyor');
  b.server.command('asil');
  await until(() => a.state.server.status === 'hata', 'kapatıldı', 15000);
  assert.equal(await fs.readFile(path.join(b.saves, 'Ev', 'oynandi.txt'), 'utf8'), '1');
  await close();
});

test('sunucu: Forge aynı sürüm için ikinci kez kurulmaz', async () => {
  const { McServer } = await import('../src/core/mc-server.js'), root = await tmp('odunc'), a = path.join(root, V4), b = path.join(root, V4.replace('aaaaaaaa', 'bbbbbbbb')), win = ['libraries', 'net', 'minecraftforge', 'forge', '1.20.1-47.4.0', 'win_args.txt'];
  await fs.mkdir(path.dirname(path.join(a, ...win)), { recursive: true });
  await fs.mkdir(b);
  await fs.writeFile(path.join(a, ...win), 'x');
  await fs.writeFile(path.join(a, 'run.bat'), 'x');
  await fs.writeFile(path.join(a, 'nearlan-yukleyici.txt'), 'forge-1.20.1-47.4.0');
  const args = await McServer.prototype.installLoader.call({ root, note() {} }, b, { type: 'forge', mc: '1.20.1', loader: '47.4.0' }, 'java', () => {}, null);
  assert.deepEqual(args, ['@libraries/net/minecraftforge/forge/1.20.1-47.4.0/win_args.txt']);
  await fs.rm(a, { recursive: true });
  assert.equal(await fs.readFile(path.join(b, ...win), 'utf8'), 'x', 'ilk dünya silinse de durur');
});

test('sunucu: CorgiLib hatası sunucudaki kopyada ve dünyada düzelir, kişinin modu ve dünyanın aslı oynanana kadar değişmez; açıkken biten bellek söylenir', async () => {
  const { b, close } = await room(), S = b.server, notes = [], entry = Buffer.concat([...'XYZ'].map((c) => Buffer.concat([Buffer.from([3, 0, 1]), Buffer.from(c), Buffer.from([0, 0, 0, 7])])).concat(Buffer.from([0])));
  const chunk = (n) => { const c = Buffer.alloc(4); c.writeInt32BE(n); return Buffer.concat([Buffer.from([10, 0, 0, 10, 0, 8]), Buffer.from('corgilib'), Buffer.from([9, 0, 25]), Buffer.from('scheduled_random_ticks_v2'), Buffer.from([10]), c, ...Array(n).fill(entry), Buffer.from([0, 0])]); };
  const region = path.join(b.saves, 'Ev', 'region', 'r.5.5.mca'), z = zlib.deflateSync(chunk(5000)), buf = Buffer.alloc(3 * 4096);
  buf.writeUInt32BE(0x00000201, 0);
  buf.writeUInt32BE(z.length + 1, 8192);
  buf[8196] = 2;
  z.copy(buf, 8197);
  await fs.mkdir(path.dirname(region), { recursive: true });
  await fs.writeFile(region, buf);
  const read = async (f) => { const x = await fs.readFile(f); return zlib.inflateSync(x.subarray(8197, 8196 + x.readUInt32BE(8192))); };
  S.note = (l) => notes.push(l);
  await b.worlds.scan();
  b.session.agent.shareMods(b.N.share('iyi', 'corgi', 'agac'));
  await b.start({ kind: 'kayit', folder: 'Ev' });
  const dir = S.now.dir, jar = await readMod(path.join(dir, 'mods', 'corgi.jar'));
  assert.ok(jar.ids.has('corgilib'));
  assert.equal(notes.filter((l) => l.startsWith('corgilib')).length, 2);
  assert.ok((await read(path.join(dir, 'world', 'region', 'r.5.5.mca'))).equals(chunk(1)));
  assert.ok((await fs.readFile(region)).equals(buf));
  S.command('oyna');
  S.command('bellek');
  await until(() => !S.active, 'kapandı');
  assert.deepEqual([S.problem.kind, S.problem.late], ['bellek', true]);
  assert.ok((await read(region)).equals(chunk(1)));
  // Bu bilgisayarda temizlenmiş dünyaya yeniden bakılmaz.
  await b.start({ kind: 'oda' });
  assert.equal(S.problem, null);
  assert.equal(notes.filter((l) => /tekrar silindi/.test(l)).length, 1);
  assert.equal(notes.filter((l) => /kopyasi duzeltildi/.test(l)).length, 2);
  await b.servers.stop();
  await until(() => !S.active, 'kapandı 2');
  assert.equal(S.problem, null);
  await close();
});
test('sunucu: yeni dünya, yalnız oyuncuda çalışan mod atlanır, çöken mod bulunup sunucuda kapatılır', async () => {
  const { a, b, close } = await room();
  b.session.agent.shareMods(b.N.share('iyi', 'ekran', 'harita', 'cokert'));
  await until(() => b.state.mods, 'liste');
  await assert.rejects(b.start({ kind: 'yeni', name: 'Köy' }), /ERKEN_KAPANDI/);
  assert.deepEqual([b.server.problem.suspects[0].file, b.server.problem.kind], ['cokert.jar', 'mod']);
  assert.equal(b.server.active, false);
  b.server.skipMod('cokert.jar');
  await b.start({ kind: 'yeni', name: 'Köy', mode: 'creative', difficulty: 'hard', online: false });
  const { dir } = b.server.now;
  assert.deepEqual(await fs.readdir(path.join(dir, 'mods')), ['iyi.jar']);
  const conf = await fs.readFile(path.join(dir, 'server.properties'), 'utf8');
  assert.ok(conf.includes('gamemode=creative') && conf.includes('difficulty=hard') && conf.includes('online-mode=false'));
  assert.ok(b.servers.log.every((l) => !l.includes('cokert')));
  await b.servers.stop();
  await until(() => a.state.world?.name === 'Köy', 'yeni dünya odada');
  assert.deepEqual((await fs.readdir(b.saves)).sort(), ['Ev', 'Köy']);
  assert.deepEqual(readLevel(await fs.readFile(path.join(b.saves, 'Köy', 'level.dat'))), { name: 'Köy', mc: '26.4.1' });
  await close();
});

test('sunucu: açılamayıp kapanmayan sunucu beklenmez, kapatılıp nedeni söylenir', async () => {
  const { b, close } = await room();
  b.session.agent.shareMods(b.N.share('iyi', 'takilan'));
  await until(() => b.state.mods, 'liste');
  const from = Date.now();
  await assert.rejects(b.start({ kind: 'yeni', name: 'Köy' }), /ERKEN_KAPANDI/);
  assert.ok(Date.now() - from < 20000, 'on beş dakika beklenmez');
  assert.deepEqual([b.server.problem.suspects[0].file, b.server.active, b.servers.child, b.servers.status], ['takilan.jar', false, null, 'hata']);
  b.server.skipMod('takilan.jar');
  await b.start({ kind: 'yeni', name: 'Köy' });
  await b.servers.stop();
  await close();
});

test('sunucu: dünya üretimi çakışan modlar bulunur, düzelten mod tek tıkla yalnız sunucuya konur ve hatırlanır', async () => {
  const { b, close } = await room();
  b.session.agent.shareMods(b.N.share('iyi', 'cakisan'));
  await until(() => b.state.mods, 'liste');
  await assert.rejects(b.server.addFix(), /COKME_ESKI/);
  await assert.rejects(b.start({ kind: 'yeni', name: 'Köy' }), /ERKEN_KAPANDI/);
  const { problem } = b.server;
  assert.deepEqual([problem.kind, problem.suspects.map((x) => x.file), problem.fix], ['biyom', ['cakisan.jar', 'iyi.jar'], { title: 'Feature Recycler', on: false }]);
  await b.server.addFix();
  assert.equal(b.server.view().problem.fix.on, true);
  b.server.fixes = null; // Nearlan yeniden açılmış gibi
  await b.start({ kind: 'yeni', name: 'Köy' });
  assert.deepEqual((await fs.readdir(path.join(b.server.now.dir, 'mods'))).sort(), ['cakisan.jar', 'iyi.jar', 'recycler.jar']);
  assert.deepEqual(cleanMcs(b.server.info()).ek, ['biyom'], 'sunucuyu devralan da koyar');
  assert.deepEqual(cleanMcs({ ...b.server.info(), ek: ['baska', '../x'] }).ek, []);
  assert.deepEqual(await fs.readdir(path.join(b.mc, 'mods')).catch(() => []), [], 'kişinin kendi modlarına dokunulmaz');
  await b.servers.stop();
  assert.equal(await b.server.fixMod('biyom', '1.20.1', 'forge'), null, 'bu sürüme uyanı yoksa önerilmez');
  await close();
});

test('sunucu: birden kapanırsa dünya kurtarılır, oyunda açıksa beklenir, eski sürümde açılmaz', async () => {
  const { a, b, close } = await room();
  await b.start({ kind: 'kayit', folder: 'Ev' });
  b.server.command('oyna');
  await until(() => b.servers.log.some((l) => l.includes('oynandi 1')), 'komut');
  b.server.command('cok'); // sunucu süreci öldü
  await until(() => a.state.server.status === 'hata', 'öldü', 15000);
  assert.equal(await fs.readFile(path.join(b.saves, 'Ev', 'oynandi.txt'), 'utf8'), '1');
  // Nearlan ölürken yarım kalan sunucu: dosyalar kaldı, işaret "kirli".
  const [w] = b.worlds.list, dir = b.server.dir(w.id), m = await b.server.readMark(dir);
  await fs.cp(path.join(b.saves, 'Ev'), path.join(dir, 'world'), { recursive: true });
  await fs.writeFile(path.join(dir, 'world', 'oynandi.txt'), '7');
  await b.server.mark(dir, { ...m, dirty: true });
  assert.equal(await b.server.recover(), 1);
  assert.equal(await fs.readFile(path.join(b.saves, 'Ev', 'oynandi.txt'), 'utf8'), '7');
  assert.equal(await b.server.recover(), 0);
  // Odadaki mod listesi daha eski bir Minecraft istiyor: dünya bozulacağı için açılmaz.
  b.session.agent.shareMods({ ...b.N.share('iyi'), mc: '26.3' });
  await until(() => b.state.mods, 'liste');
  await assert.rejects(b.start({ kind: 'oda' }), /DUNYA_YENI/);
  assert.deepEqual(await b.server.plan({ kind: 'kayit', folder: 'Ev', roomMods: { ...b.N.share('iyi'), mc: '26.5' } }), { mc: '26.5', from: '26.4.1', mods: 1, online: null, upgrade: true, older: false, ramGb: 4, flow: 'dengeli', auto: true, totalGb: 16, freeGb: 10, maxGb: 13 });
  await close();
});

test('sunucu: oyuncu eşyası hesap denetimi kapalıyken de bulunur ve geri yazılır', async () => {
  const { b, close } = await room(), data = path.join(b.saves, 'Ev', 'players', 'data');
  await fs.mkdir(data, { recursive: true });
  await fs.writeFile(path.join(data, `${V4}.dat`), 'elmas');
  await fs.writeFile(path.join(b.mc, 'usercache.json'), JSON.stringify([{ name: 'Kaan', uuid: V4 }]));
  assert.equal(await guessOnline(path.join(b.saves, 'Ev')), true);
  await b.start({ kind: 'kayit', folder: 'Ev', online: false });
  const off = path.join(b.server.now.dir, 'world', 'players', 'data', `${offlineId('Kaan')}.dat`);
  assert.equal(await fs.readFile(off, 'utf8'), 'elmas');
  await sleep(20);
  await fs.writeFile(off, 'elmas ve altın');
  await b.servers.stop();
  assert.equal(await fs.readFile(path.join(data, `${V4}.dat`), 'utf8'), 'elmas ve altın');
  assert.equal(offlineId('Notch'), 'b50ad385-829d-3141-a216-7e7d7539ba7f'); // bilinen değer
  await close();
});

test('sunucu: bekçi, Nearlan birden kapanınca sunucuya stop yazar', async () => {
  const dir = await tmp('bekci'), script = path.join(dir, 'sunucu.cjs');
  await fs.writeFile(script, "process.stdin.on('data', (d) => { if (String(d).includes('stop')) { require('fs').writeFileSync('kaydedildi', 'evet'); process.exit(0); } }); console.log('hazir');");
  const p = spawn(process.execPath, [path.join(ROOT, 'src/core/server-guard.cjs'), '5000', process.execPath, script], { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'] });
  await new Promise((r) => p.stdout.once('data', r));
  p.stdout.destroy(); p.stderr.destroy(); p.stdin.destroy(); // ölen programın hatları böyle kapanır
  await until(() => fs.readFile(path.join(dir, 'kaydedildi'), 'utf8').catch(() => null), 'kaydetti');
  await new Promise((r) => (p.exitCode !== null ? r() : p.once('exit', r)));
});

test('sunucu: bellek, ayar dosyası ve dünya kuralları', () => {
  assert.deepEqual([maxRam(4), maxRam(8), maxRam(31.9), maxRam(128)], [2, 5, 29, 32]);
  assert.deepEqual([cleanPrefs({ ram: 6, view: 12 }, 16), cleanPrefs({ ram: 64, flow: 'x' }, 16), cleanPrefs({ ram: '6; x', flow: 'akici' }, 16), cleanPrefs({ ram: -1 }, 16), cleanPrefs(undefined, 16)], [{ ram: 6, flow: 'uzak' }, { ram: 13, flow: null }, { ram: null, flow: 'akici' }, { ram: null, flow: null }, { ram: null, flow: null }]);
  // Kişinin yazdığı chunk sayıları: sınırlar, görülen çalışandan az olamaz, sayı yoksa "özel" sayılmaz.
  assert.deepEqual(cleanPrefs({ flow: 'ozel', own: { sim: 6, view: 9 } }, 16), { ram: null, flow: 'ozel', own: { sim: 6, view: 9 } });
  assert.deepEqual([cleanPrefs({ flow: 'ozel', own: { sim: 99, view: 1 } }, 16).own, cleanPrefs({ flow: 'ozel', own: { sim: '6', view: 9 } }, 16), cleanPrefs({ flow: 'ozel' }, 16).flow, cleanPrefs({ flow: 'akici', own: { sim: 7, view: 7 } }, 16)], [{ sim: 16, view: 16 }, { ram: null, flow: null }, null, { ram: null, flow: 'akici', own: { sim: 7, view: 7 } }]);
  assert.deepEqual([chunksOf('ozel', '1.20.1', { sim: 6, view: 9 }), chunksOf('ozel', '1.16.5', { sim: 6, view: 9 }), chunksOf('akici', '1.20.1'), chunksOf('akici', '1.12.2'), chunksOf('uzak', '26.4.1')], [{ sim: 6, view: 9 }, { sim: 6, view: 6 }, { sim: 5, view: 8 }, { sim: 6, view: 6 }, { sim: 10, view: 16 }]);
  assert.deepEqual([memoryFor(8), memoryFor(16), memoryFor(32, 200), memoryFor(16, 0, 2.5)], [2, 4, 10, 2]);
  assert.equal(properties('a=1\n#yorum\nmotd=x\n', { motd: 'Köy: 1', b: false }), 'a=1\nmotd=K\\u00f6y\\: 1\nb=false\n');
  assert.deepEqual(readRules(level('x')), { difficulty: 'normal', gamemode: 'survival', hardcore: false });
});

test('indirilen harita odada mod varken de modsuz açılır, komut blokları çalışır, devrederken de modsuz kalır', async () => {
  const { a, b, close } = await room(), dir = path.join(b.saves, 'Kale');
  await fs.mkdir(dir);
  await fs.writeFile(path.join(dir, 'level.dat'), level('Kale'));
  await fs.writeFile(path.join(dir, 'nearlan-indirilen.json'), '{"at":5,"size":1}');
  await b.worlds.scan();
  b.session.agent.shareMods({ ...b.N.share('iyi'), mc: '26.5' });
  await until(() => a.state.mods, 'liste odada');
  const ask = { kind: 'kayit', folder: 'Kale', roomMods: b.state.mods };
  assert.deepEqual(await b.server.plan(ask).then((p) => [p.mc, p.mods, p.upgrade]), ['26.5', 1, true]);
  assert.deepEqual(await b.server.plan({ ...ask, plain: true }).then((p) => [p.mc, p.mods, p.upgrade]), ['26.4.1', 0, false], 'haritanın kendi sürümü');
  await b.start({ kind: 'kayit', folder: 'Kale', plain: true });
  await until(() => a.state.server.status === 'calisiyor', 'açıldı');
  const sent = cleanMcs(b.server.info(b.server.now)); // devralacak kişiye giden bilgi
  assert.deepEqual([sent.type, sent.mc, sent.mods], ['vanilla', '26.4.1', null]);
  const at = b.server.dir(a.state.world.id), conf = await fs.readFile(path.join(at, 'server.properties'), 'utf8');
  assert.ok(conf.includes('enable-command-block=true'));
  assert.deepEqual(await fs.readdir(path.join(at, 'mods')).catch(() => []), []);
  assert.equal(b.server.now.plain, true);
  await b.servers.stop();
  assert.ok(b.worlds.saves.find((x) => x.folder === 'Kale').map, 'oynandıktan sonra da harita olduğu bilinir');
  await b.start({ kind: 'kayit', folder: 'Ev', plain: true });
  assert.ok(!(await fs.readFile(path.join(b.server.dir(a.state.world.id), 'server.properties'), 'utf8')).includes('enable-command-block=true'), 'kendi dünyasında ayar değişmez');
  await b.servers.stop();
  await close();
});
