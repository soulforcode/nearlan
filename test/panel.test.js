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
import { RENEW, renew, sizeOfPlace } from '../src/core/world-renew.js';
import { cleanOwnRules, isIcon } from '../src/core/mc-server.js';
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

test('panel: yeni kurallar; birbirine vurma eski sürümde dünyayla saklanır ve yeniden açılınca geçerli olur', async (t) => {
  const { b, c } = await server(t), look = () => b.panel.see({ tab: 'ayarlar' });
  await until(() => b.con.rules.pvp === true, 'okundu');
  assert.deepEqual([b.con.rules.uyku, b.con.rules.ates, b.con.rules.hayalet, (await look()).pvpWait], [false, true, true, undefined]);
  await b.panel.press({ is: 'erisim', id: c.me().id, value: true });
  await until(() => c.panel.view(), 'erişim', 10000);
  for (const [is, value, line] of [['uyku', true, 'players_sleeping_percentage 1'], ['ates', false, 'fire_spread_radius_around_player 0'], ['hayalet', false, 'spawn_phantoms false'], ['pvp', false, 'pvp false']]) {
    await c.panel.press({ is, value });
    await until(() => b.con.rules[is] === value, is);
    assert.ok(b.servers.log.includes(`> gamerule ${line}`), line);
  }
  await b.panel.press({ is: 'ates', value: true });
  await until(() => b.servers.log.includes('> gamerule fire_spread_radius_around_player 128') && b.con.rules.ates, 'ateş açıldı');
  await assert.rejects(b.panel.press({ is: 'pvp', value: 'false' }));
  await b.session.agent.stopServer();
  await until(() => b.state.server.status === 'kapali', 'kapandı', 15000);

  await b.start({ kind: 'yeni', name: 'Eski', mc: '1.20.1' });
  await until(() => b.servers.status === 'calisiyor' && b.con.rules.uyku !== undefined, 'eski sürüm');
  const conf = () => fs.readFile(path.join(b.server.now.dir, 'server.properties'), 'utf8');
  assert.match(await conf(), /^pvp=true$/m);
  assert.deepEqual([(await look()).rules.pvp, (await look()).pvpWait], [true, false]);
  await b.panel.press({ is: 'pvp', value: false });
  assert.deepEqual([(await look()).rules.pvp, (await look()).pvpWait], [false, true]);
  assert.ok(!b.servers.log.some((l) => l.includes('gamerule pvp')), 'eski sürümde böyle bir kural yok');
  await assert.rejects(b.panel.press({ is: 'pvp', value: 'false' }));
  b.server.command('oyna');
  await b.session.agent.stopServer();
  await until(() => b.state.server.status === 'kapali' && b.state.world?.name === 'Eski', 'kapandı', 15000);
  const source = b.server.source.bind(b.server);
  b.server.source = async (...x) => ({ ...(await source(...x)), mc: '1.20.1' }); // sahte sunucunun dünyası hep 26.4.1 yazar
  await b.start({ kind: 'oda' });
  await until(() => b.servers.status === 'calisiyor', 'yeniden açıldı');
  assert.match(await conf(), /^pvp=false$/m);
  assert.deepEqual([(await look()).rules.pvp, (await look()).pvpWait], [false, false]);
});

/** 64x64 sayılan en küçük PNG başı; Minecraft'a verilmez, yalnız denetimi sınar. */
const icon = (w = 64, n = 1) => { const b = Buffer.alloc(60, n); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(64, 20); return b; };

test('yenileme: yalnız seçilen boyut silinir, içerideki oyuncu yatağına döner, ejderha savaşı baştan başlar', async () => {
  const world = await tmp('yenile'), there = async (f) => Boolean(await fs.stat(path.join(world, ...f.split('/'))).catch(() => null)), put = async (f, b = 'x') => { await fs.mkdir(path.dirname(path.join(world, ...f.split('/'))), { recursive: true }); await fs.writeFile(path.join(world, ...f.split('/')), b); };
  const ids = ['aaaaaaaa', 'bbbbbbbb', 'cccccccc'].map((x) => `${x}-bbbb-4ccc-8ddd-eeeeeeeeeeee`), nbt = (s) => writeNbt({ root: parseSnbt(s) }), who = async (i) => { const r = readNbt(await fs.readFile(path.join(world, 'playerdata', `${ids[i]}.dat`))).root; return [toSnbt(get(r, 'Pos')), toSnbt(get(r, 'Dimension')), get(r, 'XpLevel')?.v]; };
  await put('level.dat', nbt('{Data:{SpawnX:10,SpawnY:65,SpawnZ:-4,DragonFight:{DragonKilled:1b},Version:{Name:"1.20.1"}}}'));
  for (const f of ['region/r.0.0.mca', 'DIM-1/region/r.0.0.mca', 'DIM-1/entities/r.0.0.mca', 'DIM-1/data/raids.dat', 'DIM1/data/raids_end.dat', 'dimensions/undergarden/undergarden/region/r.0.0.mca']) await put(f);
  await put(`playerdata/${ids[0]}.dat`, nbt('{Pos:[1d,2d,3d],Dimension:"minecraft:the_nether",SpawnX:100,SpawnY:70,SpawnZ:200,XpLevel:7}'));
  await put(`playerdata/${ids[1]}.dat`, nbt('{Pos:[1d,2d,3d],Dimension:"minecraft:the_nether",XpLevel:3}'));
  await put(`playerdata/${ids[2]}.dat`, nbt('{Pos:[1d,2d,3d],Dimension:"minecraft:overworld",XpLevel:1}'));
  assert.deepEqual([await sizeOfPlace(world, 'nether') > 0, await sizeOfPlace(world, 'end')], [true, 0], 'gidilmemiş End yenilenmez');
  const before = await who(2);
  await renew(world, 'nether');
  assert.deepEqual([await there('DIM-1'), await there('DIM1'), await there('region/r.0.0.mca'), await there('dimensions/undergarden/undergarden/region/r.0.0.mca')], [false, true, true, true]);
  assert.deepEqual([(await who(0))[0], (await who(1))[0], (await who(0))[2]], ['[100.5d,70.6d,200.5d]', '[10.5d,65d,-3.5d]', 7]);
  assert.deepEqual([(await who(0))[1], await who(2)], ['"minecraft:overworld"', before]);
  const data = async () => get(readNbt(await fs.readFile(path.join(world, 'level.dat'))).root, 'Data');
  assert.ok((await data()).v.has('DragonFight'), 'Nether yenilenince End aynı kalır');
  await renew(world, 'end');
  assert.deepEqual([await there('DIM1'), (await data()).v.has('DragonFight'), get(await data(), 'Version', 'Name').v], [false, false, '1.20.1']);
  // 1.16'dan önceki ve 26.1'den sonraki yerler
  await put('level.dat', nbt('{Data:{SpawnX:1,SpawnY:2,SpawnZ:3,DimensionData:{"1":{DragonFight:{DragonKilled:1b}}}}}'));
  await put('dimensions/minecraft/the_end/data/minecraft/ender_dragon_fight.dat'); await put('dimensions/minecraft/the_end/region/r.0.0.mca'); await put('dimensions/minecraft/overworld/region/r.0.0.mca');
  assert.ok(await sizeOfPlace(world, 'end') > 0);
  await renew(world, 'end');
  assert.deepEqual([await there('dimensions/minecraft/the_end'), await there('dimensions/minecraft/overworld/region/r.0.0.mca'), get(await data(), 'DimensionData', '1').v.has('DragonFight')], [false, true, false]);
  assert.deepEqual(Object.keys(RENEW), ['nether', 'end']);
});

test('panel: Nether önce yedeklenir, sunucu yeniden açılırken silinir, bir kez uygulanır', async (t) => {
  const { a, b, c } = await server(t), world = () => path.join(b.server.now.dir, 'world'), at = () => path.join(world(), 'dimensions', 'minecraft', 'the_nether', 'region', 'r.0.0.mca'), here = () => fs.stat(at()).then(() => true, () => false);
  await fs.mkdir(path.dirname(at()), { recursive: true });
  await fs.writeFile(at(), Buffer.alloc(9000, 1));
  b.panel.places = null;
  const P = (await b.panel.see({ tab: 'ayarlar' })).places;
  assert.deepEqual([P.nether, P.end], [9000, 0]);
  await b.panel.press({ is: 'erisim', id: c.me().id, value: true });
  await until(() => c.panel.view(), 'erişim', 10000);
  for (const o of [{ is: 'yenile', value: 'nether' }, { is: 'vitrin', value: 'x' }, { is: 'simge', value: null }]) await assert.rejects(c.panel.press(o), /PANEL_SAHIP/, o.is);
  assert.equal((await c.panel.see({ tab: 'ayarlar' })).sign, undefined);
  await assert.rejects(b.panel.press({ is: 'yenile', value: 'overworld' }), /Geçersiz/);
  const dir = b.worlds.entry(a.state.world.id).dir, had = b.time.of(dir)?.snaps.length ?? 0;
  await b.panel.press({ is: 'yenile', value: 'nether' });
  assert.equal(b.time.of(dir).snaps.length, had + 1, 'önce yedek alındı');
  assert.ok(await here(), 'sunucu açıkken dokunulmaz');
  const again = async () => { await b.session.agent.stopServer(); await until(() => b.state.server.status === 'kapali', 'kapandı', 15000); await b.start({ kind: 'oda' }); await until(() => b.servers.status === 'calisiyor', 'açıldı'); };
  await again();
  assert.equal(await here(), false);
  await until(() => b.panel.events.some((e) => e.kind === 'yenilendi' && e.name === 'nether'), 'olay');
  // Silinenler, sunucuyu devralabilecek kişilere giden ilk yedekte de yazar.
  const p = await b.server.now.snap.take(), raw = await fs.readFile(b.server.now.snap.file(p.no)), n = raw.readUInt32LE(raw.length - 4), head = JSON.parse(raw.subarray(raw.length - 4 - n, raw.length - 4).toString('utf8'));
  assert.ok(head.del.includes('world/dimensions/minecraft/the_nether/region/r.0.0.mca'), 'devir yedeği de siler');
  await fs.mkdir(path.dirname(at()), { recursive: true });
  await fs.writeFile(at(), Buffer.alloc(9000, 2));
  await again();
  assert.ok(await here(), 'onay bir kez geçerlidir');
});

test('panel: Tab listesi isteğe bağlıdır; listedeki yazı ve resim yeniden açılınca geçerli olur, dünyayla taşınır', async (t) => {
  const { b, c } = await server(t), sent = watch(b), look = () => b.panel.see({ tab: 'ayarlar' });
  await fs.writeFile(path.join(b.server.now.dir, 'usercache.json'), JSON.stringify([{ name: 'Ada', uuid: offlineId('Ada') }]));
  const world = path.join(b.server.now.dir, 'world');
  for (const d of ['playerdata', 'stats']) await fs.mkdir(path.join(world, d), { recursive: true });
  await fs.writeFile(path.join(world, 'playerdata', `${offlineId('Ada')}.dat`), writeNbt({ root: parseSnbt('{XpLevel:1}') }));
  await fs.writeFile(path.join(world, 'stats', `${offlineId('Ada')}.json`), JSON.stringify({ stats: { 'minecraft:custom': { 'minecraft:deaths': 4 } } }));
  assert.equal((await look()).tab, 'kapali', 'kendiliğinden açılmaz');
  assert.ok(!sent.some((l) => l.startsWith('scoreboard')));
  const mine = () => sent.splice(0).filter((l) => l.startsWith('scoreboard'));
  await b.panel.press({ is: 'tab', value: 'olum' });
  assert.deepEqual(mine(), ['scoreboard objectives add nearlan_olum deathCount', 'scoreboard players set Ada nearlan_olum 4', 'scoreboard objectives setdisplay list nearlan_olum']);
  await b.panel.press({ is: 'tab', value: 'olum' });
  assert.deepEqual(mine(), [], 'aynısı seçilince bir şey olmaz');
  await b.panel.press({ is: 'tab', value: 'can' });
  assert.deepEqual(mine(), ['scoreboard objectives remove nearlan_olum', 'scoreboard objectives add nearlan_can health', 'scoreboard objectives modify nearlan_can rendertype hearts', 'scoreboard objectives setdisplay list nearlan_can']);
  await assert.rejects(b.panel.press({ is: 'tab', value: 'x\nstop' }), /Geçersiz/);
  assert.equal((await look()).tab, 'can');
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(!b.servers.log.some((l) => /objective \[|Set \[nearlan/.test(l)), 'yanıtlar günlüğe düşmez');

  await b.panel.press({ is: 'vitrin', value: '  §4Bizim \n Sunucu[/MOTD] ' });
  await b.panel.press({ is: 'vitrin', renk: 'a' });
  await b.panel.press({ is: 'simge', value: new Uint8Array(icon()) });
  await assert.rejects(b.panel.press({ is: 'simge', value: new Uint8Array(icon(128)) }), /Geçersiz/);
  const s = (await look()).sign;
  assert.deepEqual([s.ad, s.renk, s.asil, s.wait, s.resim], ['Bizim Sunucu', 'a', 'Nearlan: Ev', true, icon().toString('base64')]);
  assert.ok(!b.panel.log.some((x) => String(x.value ?? '').length > 60), 'resim günlüğe yazılmaz');
  const again = async () => { await b.session.agent.stopServer(); await until(() => b.state.server.status === 'kapali', 'kapandı', 15000); await b.start({ kind: 'oda' }); await until(() => b.servers.status === 'calisiyor', 'açıldı'); };
  await again();
  const conf = () => fs.readFile(path.join(b.server.now.dir, 'server.properties'), 'utf8'), sign = () => path.join(b.server.now.dir, 'server-icon.png');
  assert.match(await conf(), /^motd=\\u00a7aBizim Sunucu$/m);
  assert.ok((await fs.readFile(sign())).equals(icon()));
  assert.deepEqual([(await look()).sign.wait, (await look()).tab], [false, 'can']);
  await b.panel.press({ is: 'vitrin', value: '' });
  await b.panel.press({ is: 'simge', value: null });
  assert.equal((await look()).sign.wait, true);
  await b.panel.press({ is: 'tab', value: 'kapali' });
  assert.ok(mine().includes('scoreboard objectives remove nearlan_can'));
  await again();
  assert.match(await conf(), /^motd=Nearlan\\: Ev$/m);
  await assert.rejects(fs.stat(sign()));
  assert.equal(c.panel.view(), null);
  assert.deepEqual(cleanOwnRules(null), { pvp: true, tab: null, ad: '', renk: 'f' });
  assert.deepEqual([cleanOwnRules({ ad: 'a'.repeat(90), renk: 'k', tab: 'constructor' }).ad.length, cleanOwnRules({ renk: 'k' }).renk, isIcon(Buffer.alloc(70000)), isIcon(null)], [45, 'f', false, false]);
});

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
  for (const o of [{ is: 'komut', value: 'op Can' }, { is: 'erisim', id: a.me().id, value: true }, { is: 'yetki', name: 'Can', value: true }, { is: 'sil', name: 'Can', where: 'ustunde', slot: 0 }, { is: 'veriSil', name: 'Can', parts: ['esya'] }, { is: 'ayar', value: 'akici' }, { is: 'ayar', value: 'ozel', own: { sim: 3, view: 3 } }]) await assert.rejects(c.panel.press(o), /PANEL_SAHIP/, o.is);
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
