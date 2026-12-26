// Tek tık Minecraft sunucusu: sahte Mojang/Modrinth ve test/fake-mc.cjs ile. Gerçek sunucuyla deneme: tools/mc-server-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { cleanPrefs, maxRam, memoryFor, properties } from '../src/core/mc-server.js';
import { guessOnline, offlineId } from '../src/core/mc-players.js';
import { readLevel, readRules } from '../src/core/level-dat.js';
import { mcPlayer } from './mc-helpers.js';
import { fakeHub, level, ROOT, sleep, tmp, until } from './helpers.js';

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
  Object.assign(b.prefs, { ram: 6, view: 16 });
  let args = null;
  const run = b.servers.run;
  b.servers.run = (o) => run.call(b.servers, { ...o, prepare: async (x) => { const r = await o.prepare(x); args = r.args; return r; } });
  await b.start({ kind: 'oda' });
  assert.ok(args.includes('-Xmx6G'), String(args));
  assert.ok(args.includes('-Duser.language=en'), 'Türkçe Windows harfleri bozmasın');
  assert.equal(b.server.view().gb, 6);
  assert.ok((await fs.readFile(path.join(b.server.dir(base.id), 'server.properties'), 'utf8')).includes('view-distance=16'));
  b.server.command('oyna');
  await until(() => b.servers.log.some((l) => l.includes('oynandi 3')), 'devam');
  await b.servers.stop();
  assert.equal(await fs.readFile(path.join(b.saves, 'Ev', 'oynandi.txt'), 'utf8'), '3');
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
  assert.deepEqual(await b.server.plan({ kind: 'kayit', folder: 'Ev', roomMods: { ...b.N.share('iyi'), mc: '26.5' } }), { mc: '26.5', from: '26.4.1', mods: 1, online: null, upgrade: true, older: false, ramGb: 4, totalGb: 16, freeGb: 10, maxGb: 13 });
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
  assert.deepEqual([cleanPrefs({ ram: 6, view: 12 }, 16), cleanPrefs({ ram: 64, view: 99 }, 16), cleanPrefs({ ram: '6; x', view: '10' }, 16), cleanPrefs({ ram: -1 }, 16), cleanPrefs(undefined, 16)], [{ ram: 6, view: 12 }, { ram: 13, view: 10 }, { ram: null, view: 10 }, { ram: null, view: 10 }, { ram: null, view: 10 }]);
  assert.deepEqual([memoryFor(8), memoryFor(16), memoryFor(32, 200), memoryFor(16, 0, 2.5)], [2, 4, 10, 2]);
  assert.equal(properties('a=1\n#yorum\nmotd=x\n', { motd: 'Köy: 1', b: false }), 'a=1\nmotd=K\\u00f6y\\: 1\nb=false\n');
  assert.deepEqual(readRules(level('x')), { difficulty: 'normal', gamemode: 'survival', hardcore: false });
});
