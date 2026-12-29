// Yol tarifi, boss listesi ve "Arkadaşın hazır mı?".
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { arrow, guideLine, planRoute, twin, xaeroText } from '../src/core/route.js';
import { McGuide } from '../src/core/mc-guide.js';
import { McConsole } from '../src/core/mc-console.js';
import { cleanMap } from '../src/core/room-map.js';
import { BossBook, bossesOf, guesses } from '../src/core/boss-book.js';
import { allKills } from '../src/core/player-stats.js';
import { Ready, cleanFit, gameMemory, memoryIn, setGameMemory, wanted, withMemory } from '../src/core/ready.js';
import { makeZip } from './helpers.js';

const temp = async (t) => { const d = await fs.mkdtemp(path.join(os.tmpdir(), 'nearlan-')); t.after(() => fs.rm(d, { recursive: true, force: true })); return d; };

test('yol tarifi: Nether yolu yalnız uzakta ve bilinen boyutlarda önerilir', () => {
  const bed = { d: 0, x: 194, z: -3193 }, mansion = { d: 0, x: 1650, z: -3200 };
  assert.deepEqual(planRoute(bed, mansion), { kind: 'nether', walk: 1456, a: { d: 1, x: 24, z: -400 }, b: { d: 1, x: 206, z: -400 }, through: 182 });
  assert.deepEqual(planRoute(bed, { d: 0, x: 200, z: -3100 }), { kind: 'yuru', walk: 93 });
  assert.equal(planRoute({ d: 1, x: 0, z: 0 }, mansion).kind, 'cik');
  assert.deepEqual(planRoute({ d: 0, x: 80, z: 80 }, { d: 1, x: 10, z: 110 }), { kind: 'gir', a: { d: 1, x: 10, z: 10 }, through: 100 });
  assert.equal(planRoute(bed, { d: 2, x: 0, z: 0 }), null);
  assert.equal(planRoute({ d: 3, x: 0, z: 0 }, mansion), null);
  assert.deepEqual(twin({ d: 0, x: -1, z: -9 }), { d: 1, x: -1, z: -2 }); // eksi yönde de aşağı yuvarlanır
});
test('yol tarifi: ok, oyuncunun baktığı yöne göre döner', () => {
  const me = { x: 0, z: 0 };
  assert.equal(arrow(me, { x: 0, z: 100 }, 0), '↑'); // 0: güneye bakıyor
  assert.equal(arrow(me, { x: -100, z: 0 }, 0), '→'); // güneye bakanın sağı batıdır
  assert.equal(arrow(me, { x: 100, z: 0 }, -90), '↑');
  assert.equal(arrow(me, { x: 0, z: 100 }, 180), '↓');
  assert.equal(arrow(me, { x: 0, z: -100 }, 540), '↑');
  assert.equal(arrow(me, { x: 1, z: 1 }, undefined), '•');
  const to = { name: 'Ev', d: 0, x: 800, z: 0 };
  assert.deepEqual(guideLine({ d: 0, x: 0, z: 0, yaw: -90 }, to), { text: '↑ Ev · 800 m', there: false });
  assert.deepEqual(guideLine({ d: 1, x: 0, z: 0, yaw: -90 }, to), { text: '↑ Ev (Nether) · 100 m', there: false });
  assert.deepEqual(guideLine({ d: 1, x: 99, z: 0, yaw: 0 }, to), { text: '✔ Ev (Nether)', there: false });
  assert.deepEqual(guideLine({ d: 0, x: 798, z: 2, yaw: 0 }, to), { text: '✔ Ev', there: true });
  assert.equal(guideLine({ d: 2, x: 0, z: 0, yaw: 0 }, to), null);
  assert.equal(xaeroText({ name: 'Ev: 2', d: 1, x: 5, y: null, z: -7 }), 'xaero-waypoint:Ev^col^ 2:E:5:~:-7:6:false:0:Internal-the-nether-waypoints');
});
test('yol gösterme: yalnız isteyen oyuncuya yazılır, varınca biter, komuta yabancı şey girmez', async () => {
  const sent = [], servers = Object.assign(new EventEmitter(), { status: 'calisiyor', sendCommand: (l) => sent.push(l) }), mc = Object.assign(new EventEmitter(), { active: true, now: { m: {}, dir: os.tmpdir() } });
  const con = new McConsole({ mc, servers }), g = new McGuide({ con, everyMs: 1e6 }), say = (l) => con.hears(`[12:00:00] [Server thread/INFO]: ${l}`);
  con.live = true;
  con.join('Ada');
  assert.throws(() => g.start('Can', { name: 'Ev', d: 0, x: 0, z: 0 }), /OYUNDA_YOK/);
  g.start('Ada', { name: 'Çiğdem "ev"\\', d: 0, x: 0, y: 64, z: 500 }, { xaero: true });
  assert.ok(sent.some((l) => l.startsWith('tellraw Ada {"text":"xaero-waypoint:')));
  assert.equal(say('Ada has the following entity data: [0.5d, 64.0d, 0.5d]'), true);
  assert.equal(say('Ada has the following entity data: [-180.0f, 12.5f]'), true);
  assert.equal(con.people.get('Ada').yaw, -180);
  assert.equal(say('Showing new actionbar title for Ada'), true);
  sent.length = 0;
  g.tick();
  const line = sent.find((l) => l.startsWith('title Ada actionbar '));
  assert.ok(/^[\x20-\x7e]+$/.test(line));
  assert.equal(JSON.parse(line.slice(20)).text, '↓ Çiğdem "ev"\\ · 500 m');
  say('Ada has the following entity data: [0.5d, 64.0d, 498.5d]');
  g.tick();
  assert.equal(g.of('Ada'), null);
  assert.equal(g.timer, null);
  con.stop();
});
test('yol gösterme: karşıdan gelen durum temizlenir', () => {
  const base = { id: '205909d9-dccf-48b6-9c15-367de34dec52', kok: 'b'.repeat(12), no: 1, name: 'x', marks: [], people: [], tiles: [] };
  const m = cleanMap({ ...base, yol: { to: { name: '<b>Ev', d: 0, x: 1.5, z: 2 } } });
  assert.deepEqual(m.yol, { to: { name: 'b Ev', d: 0, x: 1, y: null, z: 2 } });
  const old = cleanMap(base);
  assert.equal(old.yol, null);
});

/** Küçük bir .class: adı, üst sınıfı ve değindiği sınıflar. */
function cls(self, up, refs = [], flags = 0x21) {
  const pool = [], add = (b) => { pool.push(b); return pool.length; }, u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
  const name = (s) => { const i = add(Buffer.concat([Buffer.from([1]), u16(Buffer.byteLength(s)), Buffer.from(s)])); return add(Buffer.concat([Buffer.from([7]), u16(i)])); };
  const a = name(self), b = name(up);
  refs.forEach(name);
  return Buffer.concat([Buffer.from([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 61]), u16(pool.length + 1), ...pool, u16(flags), u16(a), u16(b), u16(0), u16(0), u16(0), u16(0)]);
}
const BAR = 'net/minecraft/server/level/ServerBossEvent';
test('boss listesi: etiketten ve can çubuğundan bulunur; oyunun kendi boss\'ları ve başka sınıflar sayılmaz', async (t) => {
  const dir = await temp(t), json = (o) => JSON.stringify(o), put = async (n, files) => { const f = path.join(dir, n); await fs.writeFile(f, makeZip(Object.entries(files))); return f; };
  const tagged = await put('a.jar', { 'assets/cat/lang/en_us.json': json({ 'entity.cat.ignis': 'Ignis', 'entity.cat.leviathan': 'Leviathan', 'item.cat.x': 'X' }), 'data/forge/tags/entity_types/bosses.json': json({ values: ['minecraft:wither', '#cat:big', { id: 'cat:ignis', required: false }, 'baska:yok'] }), 'data/cat/tags/entity_types/big.json': json({ values: ['cat:leviathan'] }) });
  assert.deepEqual((await bossesOf(tagged)).sort(), ['cat:ignis', 'cat:leviathan']);
  const lang = json({ 'entity.mob.void_worm': 'Void Worm', 'entity.mob.sheep': 'Sheep', 'entity.mob.dread_queen': 'Dread Queen' });
  const plain = await put('b.jar', { 'assets/mob/lang/en_us.json': lang, 'm/EntityVoidWorm.class': cls('m/EntityVoidWorm', 'm/Base', [BAR]), 'm/BossMob.class': cls('m/BossMob', 'm/Base', [BAR], 0x421), 'm/DreadQueenEntity.class': cls('m/DreadQueenEntity', 'm/BossMob'), 'm/SheepEntity.class': cls('m/SheepEntity', 'm/Base'), 'm/BossManager.class': cls('m/BossManager', 'java/lang/Object', [BAR]), 'm/client/SheepBoss.class': cls('m/client/Sheep', 'm/BossMob', [BAR]) });
  assert.deepEqual((await bossesOf(plain)).sort(), ['mob:dread_queen', 'mob:void_worm']);
  await put('c.jar', { 'assets/kus/lang/en_us.json': json({ 'entity.kus.kus': 'Kuş' }) });
  await fs.writeFile(path.join(dir, 'bozuk.jar'), 'bozuk');
  const data = path.join(dir, 'veri'), list = await new BossBook({ dataDir: data }).list(dir); // ayrı iş parçacığıyla
  assert.deepEqual(list.map((x) => x.file), ['a.jar', 'b.jar']);
  const again = await new BossBook({ dataDir: data, read: () => assert.fail('ikinci kez okunmamalı') }).list(dir);
  assert.deepEqual(again, list);
  assert.ok(guesses('x/y/EntityVoidWorm').includes('void_worm'));
});
test('boss listesi: öldürülenler dünyanın sayılarından okunur', async (t) => {
  const w = await temp(t), id = '00000000-0000-3000-8000-000000000001';
  await fs.mkdir(path.join(w, 'stats'));
  await fs.writeFile(path.join(w, 'stats', `${id}.json`), JSON.stringify({ stats: { 'minecraft:killed': { 'cat:ignis': 2 } } }));
  assert.deepEqual(await allKills(w), { [id]: { 'cat:ignis': 2 } });
});
test('hazır mı: bellek yalnız Nearlan profilinde değişir, kişinin öteki seçenekleri kalır', async (t) => {
  assert.equal(memoryIn('-Xmx4096M -Da=b'), 4);
  assert.equal(memoryIn('-Da=b'), null);
  assert.equal(withMemory('-Xms1G -Xmx2G -Da=b', 6), '-Xms1G -Xmx6G -Da=b');
  assert.equal(withMemory('-Da=b', 6), '-Xmx6G -Da=b');
  assert.deepEqual([wanted(16, 10), wanted(16, 110), wanted(8, 110), wanted(15.7, 200), wanted(4, 40)], [null, 6, 4, 8, 2]);
  const dir = await temp(t), f = path.join(dir, 'launcher_profiles.json'), other = { lastVersionId: 'x', javaArgs: '-Xmx3G' };
  await fs.writeFile(f, JSON.stringify({ profiles: { nearlan: { lastVersionId: '1.20.1', javaArgs: '-Xmx2G -Duser.language=en' }, baska: other }, settings: { a: 1 } }));
  assert.equal(await gameMemory(dir), 2);
  const mods = { dir, modsDir: path.join(dir, 'mods'), state: { mods: [{}] }, view: () => ({ versionId: 'v1' }) };
  await fs.mkdir(mods.modsDir);
  for (let i = 0; i < 100; i++) await fs.writeFile(path.join(mods.modsDir, `${i}.jar`), '');
  assert.equal((await new Ready({ mods, official: () => false, totalGb: 16 }).look()).ram, null); // başka launcher: bilinmez, bir şey denmez
  const r = new Ready({ mods, official: () => true, totalGb: 16 });
  assert.deepEqual(await r.look(), { ram: [2, 6], ver: false });
  assert.deepEqual(await r.fix(), { ram: null, ver: false });
  const j = JSON.parse(await fs.readFile(f, 'utf8'));
  assert.equal(j.profiles.nearlan.javaArgs, '-Xmx6G -Duser.language=en');
  assert.deepEqual([j.profiles.baska, j.settings], [other, { a: 1 }]);
  assert.equal(await setGameMemory(path.join(dir, 'yok'), 4), false);
  assert.deepEqual([cleanFit({ ram: [2, 6], ver: true }), cleanFit({ ram: ['a', 6], ver: 1 }), cleanFit('x')], [{ ram: [2, 6], ver: true }, { ram: null, ver: null }, null]);
});
