import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { McConsole } from '../src/core/mc-console.js';
import { McPanel, atLeast, cleanAnswer, speedQuery } from '../src/core/mc-panel.js';
import { offlineId } from '../src/core/mc-players.js';
import { get, parseSnbt, readNbt, toSnbt, writeNbt } from '../src/core/nbt.js';
import { PlayerTrash, knownPlayers, readPlayer, spawn } from '../src/core/player-data.js';
import { RoomMap } from '../src/core/room-map.js';
import { TimeMachine } from '../src/core/time-machine.js';
import { WorldMap } from '../src/core/world-map.js';
import { tmp, until } from './helpers.js';
import { crowd, gamer } from './mc-helpers.js';

const SWORD = '{Slot: 0b, id: "minecraft:diamond_sword", count: 1, components: {"minecraft:damage": 5}}', STONE = '{Slot: 9b, id: "minecraft:stone", count: 64}';

async function server(t, over = {}) {
  const { all } = await crowd(t, ['Ada', 'Bora', 'Can'], async (n, o) => {
    const p = await gamer(n, o);
    p.con = new McConsole({ mc: p.server, servers: p.servers });
    p.notes = [];
    const from = (what) => async (peer, req, { dest }) => { const f = await all.find((x) => x.peerId === peer)[what].serve(p.peerId, JSON.parse(JSON.stringify(req)), 0); await fs.copyFile(f.file, dest); f.done?.(); return { size: f.size }; };
    p.map = new RoomMap({ dataDir: p.dataDir, mc: p.server, con: p.con, worlds: p.worlds, getAgent: () => p.session.agent, me: () => ({ ad: null, gizli: false }), saveMs: 300, lookMs: 100, settleMs: 20, tellMs: 50, map: new WorldMap({ dataDir: p.dataDir, rest: 0 }), fetchFrom: from('map') });
    p.time = new TimeMachine({ dataDir: p.dataDir, worlds: p.worlds });
    p.panel = new McPanel({ dataDir: p.dataDir, mc: p.server, con: p.con, servers: p.servers, map: p.map, time: p.time, worlds: p.worlds, getAgent: () => p.session.agent, note: (l) => p.notes.push(l), fetchFrom: from('panel'), speedMs: 600, bagMs: 300, memory: async () => 6e9, ...over });
    p.panel.on('change', () => p.panel.view());
    return p;
  });
  t.after(() => { for (const p of all) { p.panel.stop(); p.map.stop(); p.con.stop(); p.time.stop(); } });
  const [a, b, c] = all;
  await Promise.all(all.map((p) => p.session.setReady(true)));
  await until(() => a.state.ranking, 'ölçüm', 20000);
  a.session.host.selectHost(b.me().id);
  await until(() => b.session.agent.isHost, 'seçim');
  assert.equal(b.panel.view(), null, 'sunucu kapalıyken panel yok');
  await b.start({ kind: 'kayit', folder: 'Ev' });
  await until(() => a.state.server.status === 'calisiyor' && c.state.server.status === 'calisiyor', 'açıldı');
  return { a, b, c };
}

test('panel: sunucuyu açan ayrıntıları görür, soruların yanıtı günlüğe düşmez', async (t) => {
  const { a, b } = await server(t);
  b.servers.sendCommand(`gir Ada ${a.me().ip}`);
  await until(() => b.con.people.has('Ada'), 'girdi');
  b.servers.pid = 1;
  let g;
  await until(async () => { g = await b.panel.see({ tab: 'genel' }); return g.speed && g.people[0]?.xp === 31 && g.people[0].pos && g.all === 312 && g.size > 0 && g.mem; }, 'genel doldu', 15000).catch((e) => { throw new Error(`${e.message} ${JSON.stringify([g, b.notes, b.servers.status, b.servers.log.slice(-15)])}`); });
  assert.deepEqual([g.owner, g.speed.tps, g.speed.ms, g.items, g.day, g.clock, g.mem], [true, 20, 20, 0, 12, 6000, 6e9]);
  assert.deepEqual([g.people[0].u, g.people[0].hp, g.people[0].food, g.people[0].pos], [a.me().id, 17.5, 14, [0, 64, 0]]);
  assert.equal(g.events.find((e) => e.kind === 'girdi').name, 'Ada');
  assert.ok(!b.servers.log.some((l) => /entity data|scale factor|per tick|count: 312|The time is/.test(l)), 'günlük temiz');
  for (const tab of ['performans', 'ayarlar', 'yedekler', 'gunluk']) assert.equal((await b.panel.see({ tab })).world, 'Ev');
  // Sunucu yavaşlayınca uyarır, düzelince uyarı kalkar.
  b.panel.since -= 200000;
  b.servers.sendCommand('hiz 100');
  await until(() => b.panel.alert, 'uyarı', 10000);
  assert.ok(b.panel.alert.tps < 15);
  b.servers.sendCommand('hiz 10');
  await until(() => !b.panel.alert, 'uyarı kalktı', 10000);
});

test('panel: eşyalar görünür, silinir, ölünce geri verilir', async (t) => {
  const { a, b } = await server(t);
  b.servers.sendCommand(`gir Ada ${a.me().ip}`);
  b.servers.sendCommand('gir Bora 127.0.0.1');
  b.servers.sendCommand(`esya Ada inv [${SWORD}, ${STONE}]`);
  b.servers.sendCommand('esya Ada ender [{Slot: 3b, id: "minecraft:emerald", count: 2}]');
  await until(() => b.con.people.size === 2, 'girdiler');
  const one = async () => (await b.panel.see({ tab: 'oyuncular', name: 'Ada' })).one;
  const p = await one();
  assert.deepEqual([p.live, p.bags.ustunde.map((x) => [x.slot, x.id, x.n, x.dmg]), p.bags.ender[0].id, 'raw' in p.bags.ustunde[0]], [true, [[0, 'minecraft:diamond_sword', 1, 5], [9, 'minecraft:stone', 64, 0]], 'minecraft:emerald', false]);
  // Yeri değişmiş eşyaya dokunulmaz.
  await assert.rejects(b.panel.press({ is: 'sil', name: 'Ada', where: 'ustunde', slot: 0, item: { id: 'minecraft:stone', n: 1 } }), /ESYA_DEGISTI/);
  await until(() => b.panel.bags.get('Ada')?.items.length === 2, 'eşyalar hatırlandı');
  b.servers.sendCommand('ol Ada');
  let d;
  await until(async () => { d = (await one()).deaths[0]; return d; }, 'ölüm yazıldı');
  assert.deepEqual([d.items.length, d.given], [2, null]);
  assert.equal((await b.panel.see({ tab: 'genel' })).deaths[0].n, 2);
  const sent = [], send = b.servers.sendCommand.bind(b.servers);
  b.servers.sendCommand = (l) => { sent.push(l); return send(l); };
  await b.panel.press({ is: 'geriVer', name: 'Ada', at: d.at });
  assert.deepEqual(sent.filter((l) => l.startsWith('give')), ['give Ada minecraft:diamond_sword[minecraft:damage=5] 1', 'give Ada minecraft:stone 64']);
  await assert.rejects(b.panel.press({ is: 'geriVer', name: 'Ada', at: d.at }), /OLUM_VERILDI/);
  b.servers.sendCommand(`esya Ada inv [${SWORD}]`);
  await b.panel.press({ is: 'al', name: 'Ada', where: 'ustunde', slot: 0, item: { id: 'minecraft:diamond_sword', n: 1 } });
  assert.ok(sent.includes('give Bora minecraft:diamond_sword[minecraft:damage=5] 1') && sent.includes('item replace entity Ada hotbar.0 with minecraft:air'));
  await b.panel.press({ is: 'getir', name: 'Ada' });
  assert.ok(sent.includes('tp Ada Bora'));
  assert.deepEqual((await b.panel.see({ tab: 'erisim' })).log.map((x) => [x.who, x.is]).slice(0, 3), [['Bora', 'getir'], ['Bora', 'al'], ['Bora', 'geriVer']]);
});

test('panel: yalnız işaretlenen kişi girebilir, silme ve komut onda çalışmaz', async (t) => {
  const { a, b, c } = await server(t);
  b.servers.sendCommand(`gir Can ${c.me().ip}`);
  await until(() => b.con.people.size === 1, 'girdi');
  await assert.rejects(c.panel.see({ tab: 'genel' }), /PANEL_YOK/);
  assert.equal(c.panel.view(), null);
  await b.panel.press({ is: 'erisim', id: c.me().id, value: true });
  await until(() => c.panel.view()?.world === 'Ev', 'üst çubukta görünür', 10000);
  assert.equal(a.panel.view(), null);
  await assert.rejects(a.panel.see({ tab: 'genel' }), /PANEL_YOK/);
  await assert.rejects(a.panel.press({ is: 'saat', value: 'day' }), /PANEL_YOK/);
  const g = await c.panel.see({ tab: 'genel' });
  assert.deepEqual([g.owner, g.me], [false, 'Can']);
  assert.equal(await c.panel.press({ is: 'saat', value: 'day' }), true);
  for (const o of [{ is: 'komut', value: 'op Can' }, { is: 'erisim', id: a.me().id, value: true }, { is: 'yetki', name: 'Can', value: true }, { is: 'sil', name: 'Can', where: 'ustunde', slot: 0 }, { is: 'veriSil', name: 'Can', parts: ['esya'] }, { is: 'ayar', value: 'akici' }]) await assert.rejects(c.panel.press(o), /PANEL_SAHIP/, o.is);
  assert.deepEqual((await b.panel.see({ tab: 'erisim' })).log[0].who, 'Can');
  assert.deepEqual((await c.panel.see({ tab: 'oyuncular' })).trash, []);
  // Tik kaldırılınca hemen kapanır.
  await b.panel.press({ is: 'erisim', id: c.me().id, value: false });
  await assert.rejects(c.panel.see({ tab: 'genel' }), /PANEL_YOK/);
  await until(() => c.panel.view() === null, 'sekme kalktı', 10000);
});

test('panel: veri silme önce yedekler, geri getirme aynen döndürür', async (t) => {
  const { b } = await server(t), dir = b.server.now.dir, id = offlineId('Ada'), world = path.join(dir, 'world');
  const root = parseSnbt(`{Inventory:[${SWORD}],EnderItems:[],XpLevel:31,XpP:0.5f,Pos:[100.0d,70.0d,5.0d],Dimension:"minecraft:the_nether",Mod:{x:1}}`);
  await fs.mkdir(path.join(world, 'players', 'data'), { recursive: true });
  await fs.mkdir(path.join(world, 'players', 'advancements'), { recursive: true });
  const file = path.join(world, 'players', 'data', `${id}.dat`), adv = path.join(world, 'players', 'advancements', `${id}.json`);
  await fs.writeFile(file, writeNbt({ root }));
  await fs.writeFile(adv, '{"x":{"done":true},"DataVersion":4000}');
  await fs.writeFile(path.join(dir, 'usercache.json'), JSON.stringify([{ name: 'Ada', uuid: id }]));
  const before = await b.panel.see({ tab: 'oyuncular', name: 'Ada' });
  assert.deepEqual([before.known.map((x) => x.name), before.one.live, before.one.xp, before.one.bags.ustunde.length, before.one.d], [['Ada'], false, 31, 1, 1]);
  await b.panel.press({ is: 'veriSil', name: 'Ada', parts: ['esya', 'seviye', 'basarim'] });
  const now = readNbt(await fs.readFile(file)).root;
  assert.deepEqual([get(now, 'Inventory').v.length, get(now, 'XpLevel').v, toSnbt(get(now, 'Pos')), get(now, 'Mod', 'x').v], [0, 0, '[100d,70d,5d]', 1]);
  assert.equal(await fs.readFile(adv, 'utf8'), '{"DataVersion":4000}');
  const [x] = (await b.panel.see({ tab: 'oyuncular' })).trash;
  assert.deepEqual([x.name, x.parts], ['Ada', ['esya', 'seviye', 'basarim']]);
  await b.panel.press({ is: 'veriGeri', at: x.at });
  assert.equal(toSnbt(readNbt(await fs.readFile(file)).root), toSnbt(root));
  assert.ok((await fs.readFile(adv, 'utf8')).includes('"done":true'));
});

test('panel: açık sunucunun yedeği dünyanın kendi yedeklerine eklenir', async (t) => {
  const { b } = await server(t);
  await b.panel.press({ is: 'yedek' });
  const s = await b.panel.see({ tab: 'yedekler' });
  assert.equal(s.backups.length, 1);
  await until(() => b.servers.log.some((l) => l.includes('Automatic saving is now enabled')) && !b.panel.backing, 'kayıt yeniden açıldı');
});

test('oyuncu kaydı: konum silinince dünyanın başına döner, 14 günü geçen silinir', async () => {
  const dir = await tmp('kayit'), world = path.join(dir, 'world'), id = offlineId('Ada'), W = offlineId('dunya');
  await fs.mkdir(path.join(world, 'playerdata'), { recursive: true });
  await fs.writeFile(path.join(world, 'level.dat'), writeNbt({ root: parseSnbt('{Data:{SpawnX:10,SpawnY:65,SpawnZ:-4}}') }));
  await fs.writeFile(path.join(world, 'playerdata', `${id}.dat`), writeNbt({ root: parseSnbt('{Pos:[1d,2d,3d],Dimension:1,SpawnX:5}') }));
  await fs.writeFile(path.join(dir, 'usercache.json'), JSON.stringify([{ name: 'Ada', uuid: id }, { name: 'a b', uuid: id }]));
  const [p] = await knownPlayers(dir);
  let now = Date.now();
  const trash = new PlayerTrash({ root: path.join(dir, 'silinen'), now: () => now });
  await trash.wipe(W, world, p, ['konum']);
  const { root } = await readPlayer(world, id);
  assert.deepEqual([toSnbt(get(root, 'Pos')), get(root, 'Dimension').v, get(root, 'SpawnX')], ['[10.5d,65d,-3.5d]', 0, undefined]);
  assert.equal((await trash.list(W)).length, 1);
  now += 15 * 86400000;
  assert.equal((await trash.list(W)).length, 0);
  await assert.rejects(trash.wipe(W, world, p, []));
});

test('panel: sürüm karşılaştırma, hız soruları ve gelen yanıtın temizlenmesi', () => {
  assert.deepEqual([atLeast('1.20.1', '1.20.3'), atLeast('26.1', '1.21.5'), atLeast('1.21.5', '1.21.5'), atLeast('1.9', '1.17')], [false, true, true, false]);
  const f = speedQuery('1.20.1', 'forge');
  assert.deepEqual(f.read('Overall: Mean tick time: 98.500 ms. Mean TPS: 10.152'), { ms: 98.5, tps: 1000 / 98.5 });
  assert.equal(f.read('Dim minecraft:overworld (overworld): Mean tick time: 1.2 ms. Mean TPS: 20.000'), null);
  assert.deepEqual(speedQuery('1.20.1', 'fabric').read('The time is 123'), { time: 123 });
  const deep = JSON.parse('{"a":[1,{"b":"x"}],"__proto__":{"c":1}}');
  assert.deepEqual(cleanAnswer({ ...deep, s: 'y'.repeat(5000), f: Infinity }), { a: [1, { b: 'x' }], s: 'y'.repeat(2000), f: null });
});

test('bakım: donan sunucu fark edilir, çözülünce uyarı kalkar', async (t) => {
  const { b } = await server(t, { hangMs: 1500, speedMs: 500 });
  await until(() => b.panel.speeds.length, 'ölçüldü', 10000);
  b.servers.sendCommand('don');
  await until(() => b.panel.view().hung, 'donma', 20000);
  assert.ok((await b.panel.see({ tab: 'genel' })).hung > 0);
  b.servers.sendCommand('cozul');
  await until(() => !b.panel.view().hung, 'çözüldü', 20000);
  assert.deepEqual(b.panel.events.filter((e) => ['dondu', 'cozuldu'].includes(e.kind)).map((e) => e.kind), ['dondu', 'cozuldu']);
});

test('bakım: hoş geldin paketi yalnız ilk girene, bir kez verilir', async (t) => {
  const { a, b } = await server(t, { giftMs: 50 });
  b.servers.sendCommand(`gir Ada ${a.me().ip}`);
  await until(() => b.con.people.has('Ada'), 'Ada girdi');
  await assert.rejects(b.panel.press({ is: 'paket', items: [{ id: 'kötü komut', n: 1 }] }), /Geçersiz/);
  await assert.rejects(b.panel.do({ is: 'paket', items: [] }, { id: 'x', name: 'X', owner: false }), /PANEL_SAHIP/);
  await b.panel.press({ is: 'paket', items: [{ id: 'minecraft:bread', n: 16 }] });
  const sent = [], send = b.servers.sendCommand.bind(b.servers);
  b.servers.sendCommand = (l) => { sent.push(l); return send(l); };
  b.servers.sendCommand('gir Yeni 127.0.0.1');
  await until(() => b.panel.kit.given.includes('Yeni'), 'paket verildi');
  b.servers.sendCommand('kick Yeni');
  await until(() => !b.con.people.has('Yeni'), 'çıktı');
  b.servers.sendCommand('gir Yeni 127.0.0.1');
  await until(() => b.con.people.has('Yeni'), 'yeniden girdi');
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(sent.filter((l) => l.startsWith('give')), ['give Yeni minecraft:bread 16'], 'eskiye verilmedi, yeniye bir kez verildi');
  assert.deepEqual((await b.panel.see({ tab: 'ayarlar' })).kit, [{ id: 'minecraft:bread', n: 16 }]);
  assert.deepEqual(JSON.parse(await fs.readFile(b.panel.kitFile(), 'utf8')).given, ['Ada', 'Yeni']);
});

test('bakım: harita boşken hazırlanır, biri girince durur, kalınan yerden sürer', async (t) => {
  const { a, b } = await server(t, { idleMs: 0, speedMs: 400 });
  b.mc = b.server;
  if (b.panel.sleeps) assert.equal(b.server.now.awake, false);
  await b.panel.press({ is: 'hazirla', value: 1000 });
  assert.equal(b.panel.pregen.view().state, 'yeniden', 'yeni sürüm bir sonraki açılışı bekler');
  b.server.now.awake = true;
  b.panel.pregen.restMs = 0;
  await until(() => b.panel.pregen.done > 100, 'hazırlanıyor', 20000);
  b.servers.sendCommand(`gir Ada ${a.me().ip}`);
  await until(() => b.panel.pregen.view().state === 'bekliyor', 'durdu', 20000);
  const at = b.panel.pregen.done;
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(b.panel.pregen.done, at);
  b.servers.sendCommand('kick Ada');
  await until(() => b.panel.pregen.done > at, 'sürdü', 20000);
  assert.ok(b.panel.pregen.total > 15000);
  await b.panel.press({ is: 'hazirla', value: null });
  assert.equal(b.panel.pregen.view().state, null);
  assert.ok(!b.servers.log.some((l) => /forceload|Marked/.test(l)), 'günlük temiz');
});

const watch = (b) => { const sent = [], send = b.servers.sendCommand.bind(b.servers); b.servers.sendCommand = (l) => { sent.push(l); return send(l); }; return sent; };
test('panel: girer girmez düşen oyuncu fark edilir ve güvenli yere alınır', async (t) => {
  const told = [], { a, b } = await server(t, { notify: (...x) => told.push(x) }), dir = b.server.now.dir, id = offlineId('Ada'), world = path.join(dir, 'world'), file = path.join(world, 'players', 'data', `${id}.dat`);
  const put = async (nbt) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, writeNbt({ root: parseSnbt(nbt) })); }, now = async () => readNbt(await fs.readFile(file)).root, pos = async () => toSnbt(get(await now(), 'Pos'));
  await fs.writeFile(path.join(dir, 'usercache.json'), JSON.stringify([{ name: 'Ada', uuid: id }]));
  await put(`{Inventory:[${SWORD}],XpLevel:18,Pos:[0.06d,48.0d,1.53d],Motion:[0.0d,-1.0d,0.0d],Dimension:"minecraft:the_end",fall_distance:9.0d,respawn:{pos:[I;194,75,-3193],dimension:"minecraft:overworld"}}`);
  // Atılan oyuncu takılmış sayılmaz.
  for (let i = 0; i < 3; i++) { b.servers.sendCommand(`gir Bora 127.0.0.1`); await until(() => b.con.people.has('Bora'), 'girdi'); await b.panel.press({ is: 'at', name: 'Bora' }); await until(() => !b.con.people.has('Bora'), 'atıldı'); }
  assert.equal(b.panel.view().stuck, null);
  for (let i = 0; i < 3; i++) { assert.equal(b.panel.stuck, null); b.servers.sendCommand(`gir Ada ${a.me().ip}`); await until(() => b.con.people.has('Ada'), 'girdi'); b.servers.sendCommand('dus Ada'); await until(() => !b.con.people.has('Ada'), 'düştü'); }
  await until(() => b.panel.view().stuck?.name === 'Ada', 'fark edildi');
  assert.deepEqual(told, [['takildi', 'Ada']]);
  await b.panel.press({ is: 'kurtar', name: 'Ada' });
  const r = await now();
  assert.deepEqual([toSnbt(get(r, 'Pos')), get(r, 'Dimension').v, get(r, 'fall_distance').v, get(r, 'Inventory').v.length, get(r, 'XpLevel').v, get(r, 'respawn', 'pos').v.map(Number), b.panel.view().stuck], ['[194.5d,75.6d,-3192.5d]', 'minecraft:overworld', 0, 1, 18, [194, 75, -3193], null]);
  // Geri getirme yalnız yerini döndürür; sonradan kazandığı kalır.
  get(r, 'XpLevel').v = 25;
  await fs.writeFile(file, writeNbt({ root: r }));
  const { trash } = await b.panel.see({ tab: 'oyuncular' });
  assert.deepEqual(trash[0].parts, ['konum']);
  await b.panel.press({ is: 'veriGeri', at: trash[0].at });
  assert.deepEqual([await pos(), get(await now(), 'XpLevel').v], ['[0.06d,48d,1.53d]', 25]);
  // Yatağının dibinde takıldıysa ya da yatağı yoksa dünyanın doğma noktasına gider.
  await fs.writeFile(path.join(world, 'level.dat'), writeNbt({ root: parseSnbt('{Data:{SpawnX:10,SpawnY:65,SpawnZ:-4}}') }));
  const [x, y, z] = await spawn(world), home = `[${x + 0.5}d,${y}d,${z + 0.5}d]`;
  await put('{Pos:[195.0d,75.0d,-3190.0d],Dimension:"minecraft:overworld",respawn:{pos:[I;194,75,-3193],dimension:"minecraft:overworld"}}');
  await b.panel.press({ is: 'kurtar', name: 'Ada' });
  assert.equal(await pos(), home);
  await put('{Pos:[195.0d,75.0d,-3190.0d],Dimension:-1,SpawnX:5,SpawnY:60,SpawnZ:5,SpawnDimension:"minecraft:the_nether"}');
  await b.panel.press({ is: 'kurtar', name: 'Ada' });
  assert.deepEqual([await pos(), get(await now(), 'Dimension').v, get(await now(), 'SpawnX').v], [home, 0, 5]);
});

test('panel: hız düşünce canlı doğması durur, düzelince açılır; kapanınca kural kapalı kalmaz', async (t) => {
  const { a, b } = await server(t), rule = () => b.con.rules.dogma, mark = path.join(b.server.now.dir, 'world', 'nearlan-onlem.json');
  b.servers.sendCommand(`gir Ada ${a.me().ip}`);
  await until(() => b.con.people.has('Ada') && rule() === true, 'kural okundu');
  b.panel.since -= 200000;
  b.servers.sendCommand('hiz 60'); // 16,7: uyarı sınırının üstünde ama yavaşlıyor
  await until(() => b.panel.calm && rule() === false, 'durdu', 10000);
  await until(() => fs.stat(mark).catch(() => null), 'işaret kondu');
  assert.equal(b.panel.alert, null);
  assert.equal(typeof (await b.panel.see({ tab: 'performans' })).calm, 'number');
  b.servers.sendCommand('hiz 10');
  b.panel.calm.at -= 200000;
  await until(() => !b.panel.calm && rule() === true, 'açıldı', 10000);
  await until(() => fs.stat(mark).then(() => false, () => true), 'işaret kalktı');
  // Önlem sürerken kapanan sunucunun dünyası yeniden açılınca kural geri gelir.
  await fs.writeFile(mark, '{"rule":"spawn_mobs"}');
  b.servers.sendCommand('gamerule spawn_mobs false');
  await until(() => rule() === false, 'kapandı');
  await b.panel.begin();
  await until(() => rule() === true, 'geri açıldı');
  // Kuralı kişi kapattıysa ya da önlem kapalıysa dokunulmaz.
  await b.panel.press({ is: 'onlem', value: 'dogma', on: false });
  b.panel.since -= 200000;
  b.servers.sendCommand('hiz 60');
  await until(() => b.panel.speeds.slice(-3).length === 3 && b.panel.speeds.slice(-3).every((s) => s.tps < 17), 'yavaş', 10000);
  assert.equal(b.panel.calm, null);
});

test('panel: yerdeki eşya temizliği açılınca haber verip siler, ölenin eşyası işaretlenir', async (t) => {
  const { a, b } = await server(t, { sweepMs: 1500, words: { temizlik: () => 'Eşyalar siliniyor ğ' } }), sent = watch(b), KILL = 'kill @e[type=item,tag=!nearlan_olum]';
  b.servers.sendCommand(`gir Ada ${a.me().ip}`);
  b.servers.sendCommand('yerde 700');
  await until(() => b.con.people.has('Ada'), 'girdi');
  await new Promise((r) => setTimeout(r, 2500));
  assert.ok(!sent.some((l) => l.startsWith('kill') || l.startsWith('tellraw')), 'kapalıyken dokunulmaz');
  await b.panel.press({ is: 'onlem', value: 'esya', on: true });
  b.servers.sendCommand('ol Ada');
  await until(() => sent.includes('execute at Ada run tag @e[type=item,distance=..16] add nearlan_olum'), 'işaretlendi');
  await until(() => sent.includes(KILL), 'silindi', 10000);
  const warn = sent.findIndex((l) => l.startsWith('tellraw'));
  assert.ok(warn >= 0 && warn < sent.indexOf(KILL));
  assert.equal(JSON.parse(sent[warn].slice('tellraw @a '.length)).text, '[Nearlan] Eşyalar siliniyor ğ');
  assert.ok(/^[\x20-\x7e]+$/.test(sent[warn]));
  await until(() => b.panel.events.some((e) => e.kind === 'temizlendi' && e.n === 700), 'olay');
  b.servers.sendCommand('yerde 90');
  await new Promise((r) => setTimeout(r, 4000));
  assert.equal(sent.filter((l) => l === KILL).length, 1, 'az eşya silinmez');
  await b.panel.begin();
  assert.equal(b.panel.care.esya, true, 'ayar hatırlanır');
});
