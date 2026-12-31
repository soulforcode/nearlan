// Dünya haritası ve sunucu paneli: uydurma bölge dosyaları ve sahte Minecraft sunucusuyla. Gerçek sunucuyla deneme: tools/mc-server-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { EventEmitter } from 'node:events';
import { NONE, SIDE, drawRegion, loadArea, newArea, paintArea, png, saveArea, shrink } from '../src/core/region.js';
import { BOS, look, oldLook, tint } from '../src/core/block-colors.js';
import { WorldMap, idOf, regions, worldDay } from '../src/core/world-map.js';
import { RoomMap, cleanMap, cleanMarks, isTile } from '../src/core/room-map.js';
import { McConsole } from '../src/core/mc-console.js';
import { crowd, gamer } from './mc-helpers.js';
import { comp, sleep, tag, tmp, until } from './helpers.js';
import { chunk, ground, i32, list, region, section } from './region-files.js';

const at = (a, x, z) => { const i = z * SIDE + x; return [a.rgb[i * 3] << 16 | a.rgb[i * 3 + 1] << 8 | a.rgb[i * 3 + 2], a.y[i]]; };

test('harita: her dünya biçiminden aynı görünüm çıkar', () => {
  for (const kind of ['26', '118', '113']) {
    const a = newArea();
    assert.equal(drawRegion(region([[1, 2, chunk([section(4, ground, kind), section(5, () => 'air', kind)], kind)]]), a), 1, kind);
    const p = (x, z) => at(a, 16 + x, 32 + z), [grass, , water] = tint('minecraft:plains');
    assert.deepEqual(p(0, 0), [grass, 72], kind);
    assert.deepEqual(p(5, 0), [grass, 72], `${kind}: çiçek ve ot zemini örtmez`);
    assert.deepEqual(p(6, 1), [look('oak_planks')[1], 73], kind);
    assert.equal(p(3, 2)[1], 73);
    assert.ok(p(3, 2)[0] !== water && (p(3, 2)[0] & 255) > 100, 'derin su koyulaşır');
    assert.deepEqual(at(a, 0, 0), [0, NONE]);
  }
  const old = Buffer.alloc(4096), data = Buffer.alloc(2048);
  for (let i = 0; i < 256; i++) old[i] = i === 5 ? 35 : 2;
  data[2] = 14 << 4; // 5. blok kırmızı yün
  const a = newArea(), bytes = (b) => Buffer.concat([i32(b.length), b]);
  drawRegion(region([[0, 0, Buffer.concat([Buffer.from([10, 0, 0]), tag(10, 'Level', comp(tag(9, 'Sections', list(10, [comp(tag(1, 'Y', Buffer.from([4])), tag(7, 'Blocks', bytes(old)), tag(7, 'Data', bytes(data)))])))), Buffer.from([0])])]]), a);
  assert.deepEqual([at(a, 0, 0)[0], at(a, 5, 0)[0], at(a, 0, 0)[1]], [0x7dab4a, look('red_wool')[1], 64]);
  assert.equal(oldLook(0, 0)[0], BOS);
});

test('harita: Nether tavanın altından görünür, yalnız değişen parça yeniden çizilir, bozuk parça zarar vermez', () => {
  const nether = [section(7, (x, y) => (y > 10 ? 'bedrock' : y > 3 ? 'netherrack' : 'air')), section(6, () => 'air'), section(2, () => 'lava')];
  const n = newArea();
  drawRegion(region([[0, 0, chunk(nether)]]), n, { nether: true });
  assert.deepEqual(at(n, 4, 4), [look('lava')[1], 47]);
  const a = newArea(), flat = (b) => chunk([section(0, () => b)]), one = region([[0, 0, flat('stone'), 5], [1, 0, flat('dirt'), 5]]);
  assert.equal(drawRegion(one, a), 2);
  assert.equal(drawRegion(one, a), 0);
  assert.equal(drawRegion(region([[0, 0, flat('gold_block'), 6], [1, 0, flat('gold_block'), 5]]), a), 1);
  assert.equal(at(a, 0, 0)[0], look('gold_block')[1]);
  assert.equal(at(a, 16, 0)[0], look('dirt')[1]);
  const bad = region([[0, 0, flat('stone'), 9], [1, 0, flat('sand'), 9]]);
  bad.fill(7, 8200, 8230);
  assert.equal(drawRegion(bad, a), 1, 'yarım yazılmış parça atlanır');
  assert.equal(at(a, 0, 0)[0], look('gold_block')[1]);
  assert.equal(a.stamp[0], 6, 'sonra yeniden denenir');
  assert.equal(drawRegion(region([[0, 0, chunk([section(0, () => 'stone')], '118', 'minecraft:noise')]]), newArea()), 0, 'yarım oluşmuş arazi');
  assert.equal(drawRegion(Buffer.alloc(300), a), 0);
  for (let i = 0; i < 40; i++) { const x = Buffer.from(one); for (let k = 0; k < 30; k++) x[Math.floor(Math.random() * x.length)] = Math.floor(Math.random() * 256); drawRegion(x, newArea()); }
  const back = loadArea(saveArea(a));
  assert.deepEqual([back.stamp[0], at(back, 0, 0)], [6, at(a, 0, 0)]);
  const px = paintArea(a), img = png(px, SIDE), small = png(shrink(px), SIDE / 4);
  assert.ok(isTile(img, false) && isTile(small, true) && !isTile(img, true) && !isTile(Buffer.from('x'.repeat(100)), false));
  assert.equal(px[(600 * 4) + 3], 0, 'gezilmemiş yer saydam');
});

test('harita: moddan gelen bloklar adından tanınır', () => {
  const c = (n) => look(n)[1];
  assert.equal(c('biomesoplenty:redwood_planks'), 0x9b7448);
  assert.equal(c('x:blue_wool'), c('minecraft:blue_wool'));
  assert.notEqual(c('minecraft:light_blue_wool'), c('minecraft:blue_wool'));
  assert.equal(look('byg:maple_leaves')[0], 4);
  assert.equal(look('minecraft:poppy')[0], BOS);
  assert.equal(look('mod:??')[1], 0x8f8a80);
});

test('harita: dünya klasörü taranır, değişmeyene dokunulmaz, gün okunur', async (t) => {
  const dir = await tmp('harita'), world = path.join(dir, 'w'), map = new WorldMap({ dataDir: dir, rest: 0 });
  t.after(async () => { map.stop(); await sleep(100); await fs.rm(dir, { recursive: true, force: true }); });
  for (const d of ['region', 'DIM-1/region', 'dimensions/minecraft/the_end/region']) await fs.mkdir(path.join(world, d), { recursive: true });
  const f = path.join(world, 'region', 'r.0.-1.mca');
  await fs.writeFile(f, region([[0, 0, chunk([section(4, ground)])]]));
  await fs.writeFile(path.join(world, 'dimensions/minecraft/the_end/region/r.2.3.mca'), region([[0, 0, chunk([section(4, () => 'end_stone')])]]));
  await fs.writeFile(path.join(world, 'DIM-1/region/r.0.0.mca'), Buffer.alloc(8192));
  await fs.writeFile(path.join(world, 'region/r.x.0.mca'), 'x');
  const long = Buffer.alloc(8);
  long.writeBigInt64BE(24000n * 46n + 5n);
  await fs.writeFile(path.join(world, 'level.dat'), zlib.gzipSync(Buffer.concat([Buffer.from([10, 0, 0]), tag(10, 'Data', comp(tag(4, 'DayTime', long))), Buffer.from([0])])));
  assert.equal(await worldDay(world), 47);
  assert.equal((await regions(world)).length, 3);
  const id = idOf(world);
  assert.equal(await map.scan({ id, world }), 2);
  assert.deepEqual(map.list(id).map((x) => x.slice(0, 3)).sort(), [[0, 0, -1], [2, 2, 3]]);
  assert.equal(await map.scan({ id, world }), 0);
  assert.equal(await map.height(id, 0, 6, -511), 73);
  assert.equal(await map.height(id, 0, 300, -511), null);
  const again = new WorldMap({ dataDir: dir });
  await again.open(id);
  assert.equal(again.index.kok, map.index.kok);
  assert.equal(again.list(id).length, 2);
});

test('harita: karşıdan gelen durum ve işaretler temizlenir', () => {
  assert.equal(cleanMap(null), null);
  assert.equal(cleanMap({ id: '../..', kok: 'a'.repeat(12) }), null);
  const m = cleanMap({ id: idOf('x'), kok: 'a'.repeat(12), no: 3, name: '<b>Ev', mc: '1.21', tiles: [[0, 1, 2, 3], [7, 0, 0, 1], ['a'], [0, 1e9, 0, 1]], people: [{ n: 'Ada', pos: { d: 0, x: 1.7, y: 64, z: -3 } }, { n: 'kötü ad' }, { n: 'Bora', pos: { d: 0, x: 'x' } }], marks: [{ id: 'abcdef01', name: 'Ev', icon: 'yok', d: 0, x: 1, y: null, z: 2, by: 'Ada', at: 5 }, { id: 'kisa', name: 'x', d: 0, x: 1, z: 1 }] });
  assert.deepEqual(m.tiles, [[0, 1, 2, 3]]);
  assert.deepEqual(m.people.map((p) => [p.n, p.pos]), [['Ada', { d: 0, x: 1, y: 64, z: -3 }], ['Bora', null]]);
  assert.deepEqual([m.marks.length, m.marks[0].icon, m.name], [1, 'bayrak', 'bEv']);
  assert.equal(cleanMarks(Array.from({ length: 500 }, (_, i) => ({ id: i.toString(16).padStart(8, '0'), name: 'a', d: 0, x: 0, z: 0 }))).length, 200);
});

async function server(t) {
  const dirs = [], { all } = await crowd(t, ['Ada', 'Bora', 'Can'], async (n, o) => {
    const p = await gamer(n, o);
    await fs.mkdir(path.join(p.saves, 'Ev', 'region'), { recursive: true });
    await fs.writeFile(path.join(p.saves, 'Ev', 'region', 'r.0.-1.mca'), region([[0, 0, chunk([section(4, ground)])]]));
    p.con = new McConsole({ mc: p.server, servers: p.servers });
    p.con.on('change', () => p.con.view()); // ekran her değişiklikte okur
    p.pref = { ad: null, gizli: false };
    p.map = new RoomMap({ dataDir: p.dataDir, mc: p.server, con: p.con, worlds: p.worlds, getAgent: () => p.session.agent, me: () => p.pref, saveMs: 300, lookMs: 100, settleMs: 20, tellMs: 50, note: (l) => (p.notes ??= []).push(l), map: new WorldMap({ dataDir: p.dataDir, rest: 0 }),
      fetchFrom: async (peer, req, { dest }) => { const f = await all.find((x) => x.peerId === peer).map.serve(p.peerId, JSON.parse(JSON.stringify(req)), 0); await fs.copyFile(f.file, dest); f.done?.(); return { size: f.size }; } });
    dirs.push(p);
    return p;
  });
  t.after(() => { for (const p of dirs) { p.map.stop(); p.con.stop(); } });
  const [a, b, c] = all;
  await Promise.all(all.map((p) => p.session.setReady(true)));
  await until(() => a.state.ranking, 'ölçüm', 20000);
  a.session.host.selectHost(b.me().id);
  await until(() => b.session.agent.isHost, 'seçim');
  assert.equal((await a.map.see()).state, 'yok');
  assert.equal(b.con.view(), null, 'sunucu kapalıyken panel yok');
  await b.start({ kind: 'kayit', folder: 'Ev' });
  await until(() => a.state.server.status === 'calisiyor' && c.state.server.status === 'calisiyor', 'açıldı');
  return { a, b, c };
}

test('harita: odadakiler resmi, konumları ve işaretleri sunucuyu açandan alır; gizlenen görünmez', async (t) => {
  const { a, b, c } = await server(t);
  b.servers.sendCommand(`gir Ada ${a.me().ip}`);
  b.servers.sendCommand('gir Baska 127.0.0.1');
  b.servers.sendCommand('gir Can_MC 127.0.0.1');
  b.servers.sendCommand('git Ada -12.5 70 33.2 1');
  // Tercihler ulaşmadan kimsenin yeri verilmez.
  b.map.prefs.clear();
  const early = b.map.match(b.map.room);
  assert.ok(['Ada', 'Can_MC', 'Baska'].every((n) => !early(n).shown));
  c.pref = { ad: 'Can_MC', gizli: true };
  a.map.told = c.map.told = null;
  await until(() => b.map.prefs.size === 2 && b.map.prefs.get(c.me().id).gizli, 'tercihler ulaştı');
  let v;
  await until(async () => { v = await a.map.see(); return v.state === 'canli' && v.map.tiles.length && v.map.people.find((p) => p.n === 'Ada')?.pos?.d === 1 && v.map.people.length === 3 && v.map.at; }, 'harita geldi').catch((e) => { throw new Error(`${e.message} ${JSON.stringify([v, a.notes, b.notes, b.con.running, b.con.blind, b.servers.log.slice(-6)])}`); });
  assert.deepEqual(v.map.tiles.map((x) => x.slice(0, 3)), [[0, 0, -1]]);
  const ada = v.map.people.find((p) => p.n === 'Ada'), can = v.map.people.find((p) => p.n === 'Can_MC');
  assert.deepEqual([ada.u, ada.pos], [a.me().id, { d: 1, x: -13, y: 70, z: 33 }]);
  assert.deepEqual([can.u, can.hidden, can.pos], [c.me().id, true, null]);
  assert.equal((await b.map.see()).map.people.find((p) => p.n === 'Can_MC').pos, null, 'sunucuyu açan da göremez');
  await until(async () => (await c.map.see()).map?.people.find((p) => p.n === 'Can_MC')?.pos, 'kendisi görür');
  assert.equal(v.map.people.find((p) => p.n === 'Baska').u, null);
  const [d, x, z] = v.map.tiles[0], img = await a.map.tile({ d, x, z });
  assert.ok(isTile(img, false));
  assert.ok(isTile(await a.map.tile({ d, x, z, k: true }), true));
  assert.deepEqual(await b.map.tile({ d, x, z }), img);
  await assert.rejects(a.map.tile({ d: 0, x: 9, z: 9 }), /HARITA_YOK/);
  assert.equal((await a.map.see({ id: v.map.id, kok: v.map.kok, no: v.map.no })).map.tiles, null, 'liste boşuna gitmez');
  // Başkası onun adını kendi adı gibi bildirse de gizli kalır; eşleşmeyen gizli biri varken bilinmeyen oyuncu da görünmez.
  a.pref = { ad: 'Can_MC', gizli: false };
  assert.equal((await a.map.see()).map.people.find((p) => p.n === 'Can_MC').pos, null);
  a.pref = { ad: null, gizli: false };
  c.pref = { ad: null, gizli: true };
  await c.map.see();
  assert.deepEqual((await a.map.see()).map.people.filter((p) => p.n !== 'Ada').map((p) => p.pos), [null, null]);
  c.pref = { ad: 'Can_MC', gizli: false };
  await c.map.see();
  assert.ok((await a.map.see()).map.people.find((p) => p.n === 'Can_MC').pos, 'gizlemeyi kapatınca görünür');
  // işaretler
  v = await a.map.mark({ is: 'ekle', name: ' <Ev> ', icon: 'ev', d: 0, x: 6, z: -511 });
  assert.deepEqual(v.map.marks.map((m) => [m.name, m.by, m.y]), [['Ev', 'Ada', 74]]);
  await assert.rejects(a.map.mark({ is: 'ekle', name: '', icon: 'ev', d: 0, x: 6, z: 0 }), /GECERSIZ/);
  await assert.rejects(c.map.mark({ is: 'sil', no: v.map.marks[0].id }), /ISARET_BASKASININ/);
  await c.map.mark({ is: 'ekle', name: 'Maden', icon: 'kazma', d: 0, x: 1, z: 1 });
  // Sadece ben göreyim: başkasının ve sunucunun haberi olmaz, sınıra sayılmaz.
  v = await a.map.mark({ is: 'ekle', name: 'Gizli', icon: 'sandik', d: 0, x: 5, z: 5, ozel: true });
  assert.deepEqual(v.map.marks.filter((m) => m.ozel).map((m) => m.name), ['Gizli']);
  assert.ok(!(await b.map.see()).map.marks.some((m) => m.name === 'Gizli') && !(await fs.readFile(path.join(b.server.now.dir, 'world', 'nearlan-harita.json'), 'utf8')).includes('Gizli'));
  // Kişi başı en çok 10 ortak işaret.
  const more = [];
  for (let i = 0; i < 9; i++) more.push(...(await a.map.mark({ is: 'ekle', name: `Yer ${i}`, icon: 'ev', d: 0, x: i, z: 0 })).map.marks.filter((m) => m.name === `Yer ${i}`));
  await assert.rejects(a.map.mark({ is: 'ekle', name: 'Fazla', icon: 'ev', d: 0, x: 1, z: 0 }), /ISARET_SINIR/);
  await c.map.mark({ is: 'ekle', name: 'Benim', icon: 'ev', d: 0, x: 2, z: 2 }).then((x) => c.map.mark({ is: 'sil', no: x.map.marks.find((m) => m.name === 'Benim').id }));
  for (const m of more) await a.map.mark({ is: 'sil', no: m.id });
  v = await a.map.see();
  await a.map.mark({ is: 'sil', no: v.map.marks.find((m) => m.ozel).id, ozel: true });
  // ölüm
  b.servers.sendCommand('ol Ada');
  await until(async () => (await b.map.see()).map.people.find((p) => p.n === 'Ada')?.death, 'ölüm yeri');
  assert.ok((await b.map.see()).map.people.find((p) => p.n === 'Ada').death.age < 5000, 'ölüm saati');
  assert.ok(!b.servers.log.some((l) => /entity data|LastDeath|Saved the game|HERE/.test(l)), 'Nearlan\'ın soruları günlükte yok');
  assert.ok((await fs.readdir(path.join(a.dataDir, 'harita'))).every((n) => !n.startsWith('.')), 'geçici dosya kalmadı');
  await a.map.see();
  await b.session.agent.stopServer();
  await until(() => a.state.server.status === 'kapali' && a.state.world, 'kapandı', 15000);
  for (const p of [a, b]) { v = await p.map.see(); assert.deepEqual([v.state, v.map.marks.length, v.map.tiles.length, v.map.people.length], ['son', 2, 1, 0]); assert.ok(isTile(await p.map.tile({ d, x, z }), false)); }
  assert.equal(cleanMarks(JSON.parse(await fs.readFile(path.join(b.saves, 'Ev', 'nearlan-harita.json'), 'utf8'))).length, 2, 'işaretler dünyayla taşınır');
  await assert.rejects(b.map.serve('f'.repeat(64), { t: 'harita' }), /^Error: YOK$/);
});

test('sunucu paneli: düğmeler doğru komutu gönderir, uydurma değer geçmez', async (t) => {
  const { b } = await server(t), P = () => b.con.view(), who = (n) => P().people.find((p) => p.name === n);
  await until(() => P()?.level === 'normal' && P().rules.gun === true && P().rules.esya === false && P().rules.zarar === true, 'kurallar okundu');
  b.servers.sendCommand('gir Ada 10.0.0.9');
  b.servers.sendCommand('gir Bora 10.0.0.8');
  await until(() => who('Ada')?.mode === 'survival', 'oyuncu');
  b.con.press({ is: 'zorluk', value: 'hard' });
  b.con.press({ is: 'esya', value: true });
  b.con.press({ is: 'kisiTur', name: 'Ada', value: 'creative' });
  b.con.press({ is: 'yetki', name: 'Ada', value: true });
  await until(() => P().level === 'hard' && P().rules.esya && who('Ada').mode === 'creative' && who('Ada').op && !who('Bora').op, 'uygulandı');
  b.con.press({ is: 'tur', value: 'spectator' });
  await until(() => who('Bora').mode === 'spectator' && P().mode === 'spectator', 'herkesin türü');
  b.con.press({ is: 'yaz', value: 'selam\nstop' });
  await until(() => b.servers.log.some((l) => l.endsWith('[Server] selam stop')), 'duyuru');
  for (const o of [{ is: 'zorluk', value: 'hard\nstop' }, { is: 'at', name: 'Ada\nstop' }, { is: 'at', name: 'Yok' }, { is: 'constructor' }, { is: 'esya', value: 'true' }, { is: 'saat', value: 'x' }]) assert.throws(() => b.con.press(o));
  b.con.press({ is: 'at', name: 'Ada' });
  await until(() => !who('Ada') && who('Bora'), 'atıldı');
  assert.ok(b.servers.log.includes('> kick Ada'));
  // Kişinin kendi yazdığı sorunun yanıtı günlükte kalır; yedek de haritanın kaydıyla karışmaz.
  b.server.command('difficulty');
  await until(() => b.servers.log.some((l) => l.includes('The difficulty is Hard')), 'yanıt görünür');
  await Promise.all([b.server.save(), b.server.backup()]);
  assert.equal(b.servers.status, 'calisiyor');
  await b.session.agent.stopServer();
  assert.equal(P(), null);
  assert.equal(b.con.press({ is: 'kaydet' }), false);
});

test('konsol gerçek sunucunun eski ve yeni yanıtlarını okur, oyuncunun sohbeti yanıt sanılmaz', () => {
  const read = (...lines) => {
    const con = new McConsole({ mc: new EventEmitter(), servers: new EventEmitter() });
    con.live = true;
    con.until = Date.now() + 5000;
    const quiet = lines.map((l) => con.hears(`[22:55:44] [Server thread/INFO]: ${l}`));
    con.stop();
    return { con, quiet };
  };
  const Y = 'System chat: '; // 26.4.1
  for (const [pre, rule, key] of [[Y, (k, v) => `Game rule ${k} is currently set to ${v}`, 'keep_inventory'], ['', (k, v) => `Gamerule ${k} is currently set to: ${v}`, 'keep_inventory'], ['', (k, v) => `Gamerule ${k} is currently set to: ${v}`, 'keepInventory']]) {
    const { con, quiet } = read('Defne[/127.0.0.1:55191] logged in with entity id 17 at (1.5, 76.0, 5.5)', `${pre}Defne joined the game`, `${pre}The difficulty is Hard`, pre + rule(key, true), `${pre}There are 1 of a max of 8 players online: Defne`, `${pre}Defne has the following entity data: [1.5d, 76.0d, -5.5d]`, `${pre}Defne has the following entity data: {pos: [I; 1, 76, 5], dimension: "minecraft:the_nether"}`);
    assert.deepEqual([con.level, con.rules.esya, con.names.esya], ['hard', true, key]);
    const p = con.people.get('Defne');
    assert.deepEqual([p.pos, p.death.d, p.death.x], [[1, 76, -6], 1, 1]);
    assert.deepEqual(quiet, [false, false, true, true, true, true, true], 'yalnız sorularımızın yanıtı gizlenir');
  }
  const { con } = read(`${Y}Game rule mob_griefing is already set to false`, '<Ada> The difficulty is Hard', `[Not Secure] <Ada> ${Y}The difficulty is Hard`);
  assert.equal(con.rules.zarar, false);
  assert.equal(con.level, null);
  // Sayı tutan kurallar: eski ve yeni adlar, sınırsız yayılan ateş.
  const of = (...l) => { const { rules, names } = read(...l).con; return [rules.uyku, rules.ates, rules.hayalet, names.ates]; };
  assert.deepEqual(of('Gamerule playersSleepingPercentage is currently set to: 100', 'Gamerule doFireTick is currently set to: false', 'Gamerule doInsomnia is currently set to: true'), [false, false, true, 'doFireTick']);
  assert.deepEqual(of(`${Y}Game rule players_sleeping_percentage is now set to 1`, `${Y}Game rule fire_spread_radius_around_player is currently set to -1`, `${Y}Game rule spawn_phantoms is currently set to false`), [true, true, false, 'fire_spread_radius_around_player']);
  assert.equal(of(`${Y}Game rule fire_spread_radius_around_player is currently set to 0`)[1], false);
});
