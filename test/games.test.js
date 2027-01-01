// Dünyada oynanan mini oyunlar (Av, Salgın, Saklambaç), erzak sandığı ve gecenin özeti.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { count, pickList, readLoot } from '../src/core/loot-book.js';
import { SAID, cleanHomes } from '../src/core/mc-games.js';
import { momentOf, sumUp } from '../src/core/night-recap.js';
import { offlineId } from '../src/core/mc-players.js';
import { makeZip, tmp, until } from './helpers.js';
import { G, QUICK, server } from './game-helpers.js';

const table = (...items) => JSON.stringify({ pools: [{ entries: [{ type: 'minecraft:alternatives', children: items.map((name) => ({ type: 'item', name })) }] }] });
const lootJar = () => makeZip([['data/zombiler/loot_tables/chests/depo.json', table('zombiler:bant', 'minecraft:bread')], ['data/zombiler/loot_tables/chests/sade.json', table('minecraft:bread')], ['data/zombiler/loot_tables/blocks/chest_blok.json', table('zombiler:tas')], ['data/zombiler/loot_tables/entities/kosan_zombie.json', '{}'], ['data/zombiler/loot_tables/entities/zombie_boss.json', '{}'], ['data/zombiler/loot_table/chests/a b.json', table('zombiler:x')]]);


test('sandık listeleri: mod dosyalarından, veri paketinden ve kubejs klasöründen okunur; bozuk ve mod eşyası olmayan alınmaz', async (t) => {
  const dir = await tmp(t), put = async (f, x) => { await fs.mkdir(path.dirname(path.join(dir, f)), { recursive: true }); await fs.writeFile(path.join(dir, f), x); };
  await put('mods/zombiler.jar', lootJar());
  await put('mods/yeni.jar', makeZip([['data/yeni/loot_table/chests/ic/sandik.json', table('yeni:kilic', 'diger:kalkan')], ['data/yeni/loot_table/chests/bozuk.json', '{'], ['data/yeni/loot_table/inject/chests/ek.json', table('yeni:kilic')]]));
  await put('mods/bozuk.jar', 'zip değil');
  await put('kubejs/data/kj/loot_tables/chests/kasa.json', table('kj:altin'));
  await put('world/datapacks/paket/data/pk/loot_table/supply/kutu.json', table('kj:altin'));
  const notes = [], r = await readLoot(dir, (l) => notes.push(l));
  assert.deepEqual([r.lists.map((x) => x.id).sort(), r.mobs, r.mods, notes.length], [['kj:chests/kasa', 'pk:supply/kutu', 'yeni:chests/ic/sandik', 'zombiler:chests/depo'], ['zombiler:kosan_zombie'], 4, 1]);
  assert.deepEqual(count(JSON.parse(table('a:b', 'minecraft:c', 'd'))), { all: 3, mod: 1 });
  const many = [...Array.from({ length: 900 }, (_, i) => ({ id: `buyuk:c${i}` })), { id: 'kucuk:c' }];
  let s = 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, small = Array.from({ length: 3000 }, () => pickList(many, rnd)).filter((x) => x === 'kucuk:c').length;
  assert.ok(small > 50 && small < 200, `az listeli mod da çıkıyor: ${small}`);
  assert.equal(pickList([]), null);
});

test('oyunlar: dosyadan gelen yerler denetlenir, komut yanıtları tanınır', () => {
  const ok = { dim: 'minecraft:overworld', pos: [1, 2, 3], rot: [0, 0] };
  assert.deepEqual(cleanHomes({ Ada: ok, 'a b': ok, Can: { ...ok, dim: 'x run op Can' }, Ece: { ...ok, pos: [1, 2, 'op'] }, Lara: { ...ok, rot: [1] } }), [['Ada', ok]]);
  for (const s of ['Created custom bossbar [x]', 'Set the center of the world border to 1.5, 2.5', 'Set the world border damage to 0.00 per block each second', 'Applied effect Blindness to Ada', "Nothing changed. That's already the value of this bossbar"]) assert.match(s, SAID);
  for (const s of ['Gamerule keepInventory is now set to: true', '<Ada> Teleported', 'Ada joined the game', 'Ada fell from a high place']) assert.doesNotMatch(s, SAID);
});

test('av: hazır olunca başlar, yakalayınca biter, herkes ve kurallar eski hâline döner', { timeout: 60000 }, async (t) => {
  const { b, cmd, file, enter, does, look } = await server(t);
  await assert.rejects(does({ is: 'oyunAc', value: 'av', min: 5, size: 'orta' }), /OYUN_AZ/);
  await enter('Kaan', 'Ece', 'Mert');
  await assert.rejects(does({ is: 'oyunAc', value: 'av', min: 7, size: 'orta' }), /Geçersiz/);
  await does({ is: 'oyunAc', value: 'av', name: 'Kaan', min: 10, size: 'orta' });
  await assert.rejects(does({ is: 'oyunAc', value: 'av', min: 5, size: 'orta' }), /OYUN_SURUYOR/);
  cmd('de Kaan HAZIRIM!'); cmd('de Ece hazırım'); cmd('de Mert neyse');
  await until(() => G(b).ready.size === 2, 'iki kişi hazır');
  let v = (await look()).games;
  assert.deepEqual([v.now.phase, v.now.ready, v.now.wait], ['bekle', ['Kaan', 'Ece'], ['Mert']]);
  assert.equal(await file('oyun.txt'), '', 'hazır olmadan hiçbir şey değişmez');
  cmd('de Mert ready');
  await until(() => G(b)?.phase === 'kac', 'başladı');
  const saved = JSON.parse(await fs.readFile(path.join(b.server.now.dir, 'world', 'nearlan-oyun.json'), 'utf8'));
  assert.deepEqual([saved.rule, saved.wall, saved.men.Ece.pos], ['keep_inventory', true, [120.5, 64, 7.5]]);
  assert.equal(b.con.rules.esya, true);
  await assert.rejects(does({ is: 'esya', value: false }), /OYUN_SURUYOR/);
  await until(async () => /worldborder center 100.5 7.5\nworldborder set 300\nworldborder damage amount 0/.test(await file('oyun.txt')), 'sınır');
  cmd('git Kaan 160.5 64 7.5 0');
  await until(() => G(b)?.phase === 'oyna', 'av başladı');
  cmd('git Mert 100.5 64 47.5 0'); cmd('bak Ece -90');
  await until(async () => /^Ece ↑ 60 blok$/m.test(await file('baslik.txt')), 'ipucu', 8000);
  assert.match(await file('baslik.txt'), /cubuk Kaan kaçıyor, 0:\d\d kaldı/);
  // Alandan çıkan ortaya döner.
  cmd('git Mert 900 64 7.5 0');
  await until(async () => /tp Mert 100.5 64 7.5/.test((await file('oyun.txt')).split('damage amount 0')[1].split('tp Mert')[1] ? `tp Mert${(await file('oyun.txt')).split('tp Mert').at(-1)}` : ''), 'alandan çıkan döndü');
  cmd('git Ece 161.5 64 7.5 0');
  await until(() => b.panel.games.last, 'yakalandı', 8000);
  assert.deepEqual([b.panel.games.last.side, b.panel.games.last.win], ['avci', ['Ece', 'Mert']]);
  await until(() => !G(b), 'bitti');
  await until(async () => /tp Ece 120.5 64 7.5 0 3.5\n/.test(await file('oyun.txt')) && /worldborder set 59999968\nworldborder center 0 0\nworldborder damage amount 0.2/.test(await file('oyun.txt')), 'eski yerler');
  await until(() => fs.access(path.join(b.server.now.dir, 'world', 'nearlan-oyun.json')).then(() => false, () => true), 'dosya silindi');
  assert.equal(b.con.rules.esya, false);
  const txt = await file('baslik.txt');
  for (const x of ['Kaan title Kaç!', 'Ece title Avcısın', 'Ece title Avcılar kazandı!']) assert.ok(txt.includes(x), x);
  v = await look();
  assert.deepEqual([v.games.now, v.games.last.mode, b.panel.events.filter((e) => e.kind.startsWith('oyun')).length], [null, 'av', 2]);
  assert.ok(!b.servers.log.some((l) => /world border|bossbar|Applied effect|Teleported|keep_inventory/.test(l)), 'yanıtlar günlükte görünmüyor');
  assert.deepEqual(b.notes.filter((l) => /^oyun/.test(l)), []);
});

test('salgın: yakalanan ve ölen avcı olur, son kalan kazanır; saklambaçta süre dolunca saklananlar kazanır', { timeout: 60000 }, async (t) => {
  const { b, cmd, file, enter, does } = await server(t);
  await enter('Kaan', 'Ece', 'Mert', 'Lara');
  await does({ is: 'oyunAc', value: 'salgin', name: 'Ece', min: 20, size: 'kucuk' });
  await does({ is: 'oyunBasla' });
  await until(() => G(b)?.phase === 'kac', 'başladı', 10000);
  assert.deepEqual(b.panel.games.of('avci'), ['Ece']);
  cmd('git Kaan 130.5 64 7.5 0'); cmd('git Mert 100.5 64 50.5 0'); cmd('git Lara 60.5 64 7.5 0');
  await until(() => G(b)?.phase === 'oyna', 'kovalamaca', 10000);
  cmd('git Ece 130.5 64 8.5 0');
  await until(() => b.panel.games.of('avci').includes('Kaan'), 'yakalanan avcı oldu');
  cmd('ol Mert');
  await until(() => b.panel.games.last, 'son kalan', 5000);
  assert.deepEqual([b.panel.games.last.side, b.panel.games.last.win], ['kacan', ['Lara']]);
  await until(() => !G(b), 'bitti');
  await does({ is: 'oyunAc', value: 'saklambac', name: 'Kaan', min: 5, size: 'kucuk' });
  await does({ is: 'oyunBasla' });
  await until(() => G(b)?.phase === 'kac', 'saklambaç', 10000);
  for (const [n, x] of [['Ece', 60], ['Mert', 110], ['Lara', 140]]) cmd(`git ${n} ${x}.5 64 40.5 0`);
  await until(() => !G(b), 'süre doldu', 10000);
  assert.deepEqual([b.panel.games.last.side, b.panel.games.last.win], ['kacan', ['Ece', 'Mert', 'Lara']]);
  assert.match(await file('oyun.txt'), /effect give Mert minecraft:glowing/);
  assert.match(await file('baslik.txt'), /Kaan title Arayan sensin/);
});

test('oyun: çıkan dönünce, sunucu yarıda kapanınca ya da çökünce her şey eski hâline döner', { timeout: 90000 }, async (t) => {
  const { a, b, cmd, file, enter, does } = await server(t, { games: { ...QUICK, minute: 60000 } });
  await enter('Kaan', 'Ece', 'Mert');
  cmd('git Ece 5.5 40 5.5 1'); // Nether'da
  await does({ is: 'oyunAc', value: 'av', name: 'Kaan', min: 5, size: 'orta' });
  await does({ is: 'oyunBasla' });
  await until(() => G(b)?.phase === 'kac', 'başladı', 10000);
  cmd('git Kaan 160.5 64 7.5 0');
  await until(() => G(b)?.phase === 'oyna', 'av başladı', 10000);
  cmd('dus Mert');
  await until(() => G(b).men.get('Mert').role === 'cikti', 'çıktı');
  cmd('gir Mert 10.0.0.4');
  await until(async () => /tp Mert 140.5 64 7.5 0 3.5/.test(await file('oyun.txt')), 'dönünce eski yerine gitti');
  // Kapatılırken komutlar sunucu durmadan gider.
  const { dir } = b.server.now;
  await b.session.agent.stopServer();
  await until(() => a.state.server.status === 'kapali' && !b.server.active, 'kapandı', 20000);
  const said = await fs.readFile(path.join(dir, 'oyun.txt'), 'utf8');
  assert.match(said, /execute in minecraft:the_nether run tp Ece 5.5 40 5.5/);
  assert.equal(said.split('worldborder set 59999968').length, 2);
  // Çöken sunucu: dosya kalır, sonraki açılışta geri alınır.
  await b.start({ kind: 'oda' });
  await until(() => b.panel.running, 'yeniden açıldı', 20000);
  await enter('Kaan', 'Ece');
  await does({ is: 'oyunAc', value: 'av', name: 'Kaan', min: 5, size: 'orta' });
  await does({ is: 'oyunBasla' });
  await until(() => G(b)?.phase === 'kac', 'başladı', 10000);
  cmd('cok');
  await until(() => !b.server.active, 'çöktü', 20000);
  await b.start({ kind: 'oda' });
  await until(() => b.panel.running, 'yeniden açıldı', 20000);
  await until(async () => /worldborder set 59999968\n[^]*gamerule|worldborder set 59999968/.test((await file('oyun.txt')).split('worldborder set 300').at(-1)), 'sınır geri alındı');
  assert.deepEqual([...b.panel.games.back.keys()].sort(), ['Ece', 'Kaan']);
  cmd('gir Kaan 10.0.0.2');
  await until(async () => /tp Kaan 100.5 64 7.5 0 3.5/.test((await file('oyun.txt')).split('worldborder set 59999968').at(-1)), 'girince eski yerine döndü');
  await until(async () => !(await fs.readFile(path.join(b.server.now.dir, 'world', 'nearlan-oyun.json'), 'utf8')).includes('Kaan'), 'yalnız dönmeyen bekliyor');
});

test('oyun: ölüm ekranındaki beklenir; beklemeden başlatılırsa o kişi oyuna alınmaz', { timeout: 60000 }, async (t) => {
  const { b, cmd, file, enter, does, look } = await server(t);
  await enter('Kaan', 'Ece', 'Mert');
  cmd('yat Mert');
  await does({ is: 'oyunAc', value: 'salgin', name: 'Ece', min: 5, size: 'kucuk' });
  await does({ is: 'oyunBasla' });
  await until(async () => /herkes > .*Ölüm ekranında: Mert\./.test(await file('baslik.txt')), 'beklendiği yazıldı');
  await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual([G(b).phase, (await look()).games.now.dead, (await file('baslik.txt')).split('Ölüm ekranında').length], ['bekle', ['Mert'], 2], 'salgın üç kişi ister, bir kez yazılır');
  assert.equal(await file('oyun.txt'), '', 'beklerken hiçbir şey değişmez');
  cmd('kalk Mert');
  await until(() => G(b)?.phase === 'kac', 'canlanınca başladı');
  assert.equal(G(b).men.size, 3);
  await does({ is: 'oyunBitir' });
  await until(() => !G(b), 'bitti');
  cmd('yat Mert');
  await does({ is: 'oyunAc', value: 'daralan', min: 5, size: 'kucuk' });
  await does({ is: 'oyunBasla' });
  await until(() => G(b)?.phase === 'oyna', 'onsuz başladı', 15000);
  assert.deepEqual([...G(b).men.keys()], ['Kaan', 'Ece']);
  cmd('ol Ece');
  await until(() => b.panel.games.last?.mode === 'daralan', 'bitti', 8000);
  assert.deepEqual(b.panel.games.last.win, ['Kaan']);
  await until(() => !G(b), 'toplandı', 10000);
});

test('erzak sandığı: karaya düşer, ilk varan duyurulur; yalnız sunucuyu açan düşürebilir', { timeout: 60000 }, async (t) => {
  const { a, b, cmd, file, enter, does, look } = await server(t);
  await assert.rejects(does({ is: 'sandik' }), /SANDIK_KIMSE/);
  await fs.mkdir(path.join(b.server.now.dir, 'mods'), { recursive: true });
  await fs.writeFile(path.join(b.server.now.dir, 'mods', 'zombiler.jar'), lootJar());
  await enter('Kaan');
  b.con.look();
  await until(() => b.con.people.get('Kaan').pos?.[0] === 100, 'yer');
  await fs.writeFile(path.join(b.server.now.dir, 'deniz.txt'), '');
  await assert.rejects(does({ is: 'sandik' }), /SANDIK_YER/);
  assert.ok(!(await file('oyun.txt')).includes('setblock'));
  await fs.rm(path.join(b.server.now.dir, 'deniz.txt'));
  // Bölge yüklenmeden araziye bakılmaz: bakılsaydı sunucu orayı oyunu dondurarak üretirdi.
  await fs.writeFile(path.join(b.server.now.dir, 'yuklenmedi.txt'), '');
  const drop = does({ is: 'sandik' }), summoned = async () => (await file('oyun.txt')).split('summon').length, had = await summoned();
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await summoned(), had);
  await fs.rm(path.join(b.server.now.dir, 'yuklenmedi.txt'));
  await drop;
  const { crate } = await look();
  assert.deepEqual(crate.now, { x: 202, y: 71, z: 5 });
  // Mod eşyası olan listeden dolar; o liste boş çıkarsa Minecraft'ınki denenir.
  assert.match(await file('oyun.txt'), /setblock 202 71 5 minecraft:chest\nloot insert 202 71 5 loot zombiler:chests\/depo\nloot insert 202 71 5 loot zombiler:chests\/depo\n/);
  assert.equal(crate.mods, 1);
  await until(async () => /Erzak sandığı düştü! Yeri: 202, 71, 5/.test(await file('baslik.txt')), 'yeri duyuruldu');
  cmd('git Kaan 203.5 71 6.5 0');
  await until(() => !b.panel.crate.now, 'ilk varan', 10000);
  await until(async () => /Kaan erzak sandığına ilk varan oldu/.test(await file('baslik.txt')), 'ilk varan duyuruldu');
  await assert.rejects(b.panel.do({ is: 'sandikOto', value: true }, { id: a.me().id, name: 'Ada', owner: false }), /PANEL_SAHIP/);
  await does({ is: 'sandikOto', value: true });
  assert.equal((await look()).crate.on, true);
  b.panel.crate.next = 0;
  await until(() => b.panel.crate.now, 'kendiliğinden düştü', 10000);
  await until(() => !b.panel.crate.busy, 'iş bitti');
  // Orası başka bir iş için zaten açık tutuluyorsa bırakılmaz.
  const left = async () => (await file('acik.txt')).split('forceload remove').length;
  const was = await left();
  assert.ok(was > 1);
  await fs.writeFile(path.join(b.server.now.dir, 'zaten.txt'), '');
  b.panel.crate.now = null;
  await does({ is: 'sandik' });
  assert.equal(await left(), was);
});

test('gecenin özeti: ünvanlar aradaki farktan çıkar, akılda kalan an bulunur', () => {
  const base = { who: { a: [1000, 5, 100, 50, 900] }, kills: { a: { 'minecraft:zombie': 40 } }, more: { a: { mined: { 'minecraft:stone': 90, 'minecraft:dirt': 5 }, by: { 'minecraft:zombie': 5 } } } };
  const end = { who: { a: [8000, 6, 700, 260, 5900], b: [7000, 9, 40, 30, 400], c: [30, 0, 0, 0, 0], d: [99999, 0, 1e6, 0, 0] }, kills: { a: { 'minecraft:zombie': 200, 'zombiler:kosan_zombie': 30, 'minecraft:cow': 20 }, b: { 'minecraft:spider': 30 } }, more: { a: { mined: { 'minecraft:stone': 390, 'minecraft:dirt': 305, 'x <b>': 9000 }, by: { 'minecraft:zombie': 6 } }, b: { mined: { 'minecraft:dirt': 40 }, by: { 'minecraft:creeper': 4, 'minecraft:zombie': 2 } }, d: { mined: { 'minecraft:sand': 1e6 }, by: {} } } };
  const log = [0, 3, 9].map((m) => ({ kind: 'oldu', name: 'Bora', at: m * 60000, text: 'was slain by Zombie using Sword' })), players = [['a', 'Ada'], ['b', 'Bora'], ['c', 'Can'], ['d', 'Derin']].map(([id, name]) => ({ id, name }));
  const r = sumUp({ base, end, players, log, ms: 7200000 });
  assert.deepEqual(r.titles, [{ k: 'zombi', name: 'Ada', n: 190 }, { k: 'maden', name: 'Ada', n: 600 }, { k: 'gezgin', name: 'Ada', n: 5000 }, { k: 'talihsiz', name: 'Bora', n: 9 }]);
  assert.deepEqual([r.rows, r.most], [[{ name: 'Ada', sec: 7000, kills: 210, mined: 600, walk: 5000, deaths: 1 }, { name: 'Bora', sec: 7000, kills: 30, mined: 40, walk: 400, deaths: 9 }], { kills: ['minecraft:zombie', 160], mined: ['minecraft:dirt', 340], by: ['minecraft:creeper', 4] }]);
  const feat = (name, n) => ({ kind: 'basarim', name, text: `B${n}`, at: n }), { feats } = sumUp({ base, end, players, log: [...[1, 2, 3, 4, 5, 6].map((n) => feat('Ada', n)), feat('Derin', 7)], ms: 7200000 });
  assert.deepEqual([feats.n, feats.list.map((x) => x.text)], [6, ['B2', 'B3', 'B4', 'B5', 'B6']]);
  assert.deepEqual([r.people, r.total, r.moment], [['Ada', 'Bora'], { kills: 240, mined: 640, walk: 5400, deaths: 10 }, { kind: 'olum', name: 'Bora', n: 3, min: 9, by: 'Zombie' }]);
  assert.equal(sumUp({ base: { who: {}, kills: {} }, end: { who: { a: [120, 0, 0, 0, 0] }, kills: {} }, players, ms: 7200000 }), null, 'kısa oyunda özet çıkmaz');
  assert.deepEqual(momentOf([{ kind: 'basarim', name: 'Ada', text: 'Elmaslar!', at: 1 }, { kind: 'oyunBitti', mode: 'av', side: 'avci', name: 'Ada, Can', at: 2 }], new Set(['Ada'])), { kind: 'oyun', name: 'Ada, Can', mode: 'av', side: 'avci' });
});

test('gecenin özeti: sunucu kapanınca çıkar, yeniden açılınca aynı gece sürer', { timeout: 60000 }, async (t) => {
  const { b, cmd, enter } = await server(t), id = offlineId('Kaan');
  const put = async (sec, mined) => { const w = path.join(b.server.now.dir, 'world'); await fs.mkdir(path.join(w, 'players', 'stats'), { recursive: true }); await fs.mkdir(path.join(w, 'players', 'data'), { recursive: true }); await fs.writeFile(path.join(w, 'players', 'data', `${id}.dat`), 'x'); await fs.writeFile(path.join(b.server.now.dir, 'usercache.json'), JSON.stringify([{ name: 'Kaan', uuid: id }])); await fs.writeFile(path.join(w, 'players', 'stats', `${id}.json`), JSON.stringify({ stats: { 'minecraft:custom': { 'minecraft:play_time': sec * 20, 'minecraft:walk_one_cm': 90000 }, 'minecraft:mined': { 'minecraft:stone': mined } } })); };
  await until(() => b.panel.night.base, 'başlangıç sayıları');
  await enter('Kaan');
  await put(200, 80);
  cmd('ol Kaan');
  await until(() => b.panel.night.base.log.length, 'ölüm not edildi');
  await b.session.agent.stopServer();
  await until(() => b.panel.night.result, 'özet', 20000);
  const r = b.panel.night.result;
  assert.deepEqual([r.world, r.titles, r.total.mined], ['Ev', [{ k: 'maden', name: 'Kaan', n: 80 }, { k: 'gezgin', name: 'Kaan', n: 900 }], 80]);
  await until(() => !b.server.active, 'kapandı', 20000);
  await b.start({ kind: 'oda' });
  await until(() => b.panel.night.base, 'yeniden açıldı', 20000);
  assert.equal(b.panel.night.result, null, 'sunucu açılınca özet kalkar');
  assert.equal(b.panel.night.base.log.length, 1);
  await put(290, 200);
  await b.session.agent.stopServer();
  await until(() => b.panel.night.result, 'ikinci özet', 20000);
  assert.equal(b.panel.night.result.total.mined, 200, 'aynı gecenin toplamı');
  assert.deepEqual(b.panel.night.result.most.mined, ['minecraft:stone', 200]);
});
