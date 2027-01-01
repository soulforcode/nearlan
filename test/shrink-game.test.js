// Daralan Alan: eşyaların saklanması, geri verilmesi ve alanın toplanması.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { until } from './helpers.js';
import { G, LONG, play, server } from './game-helpers.js';

const BAG = '[{Slot: 0b, id: "minecraft:diamond_sword", count: 1}, {Slot: 20b, id: "tacz:silah", count: 1, components: {"x:y": {a: 1}}}, {Slot: 103b, id: "minecraft:iron_helmet", count: 1}, {Slot: -106b, id: "minecraft:shield", count: 1}]';
const bag = async (b, n) => { const x = await b.panel.games.stash.worn(n); return x?.map((i) => `${i.slot} ${i.id}`).sort(); }, FULL = ['-106 minecraft:shield', '0 minecraft:diamond_sword', '103 minecraft:iron_helmet', '20 tacz:silah'];

test('daralan alan: herkes boş başlar, sonunda eşyalar aynen geri gelir; sandıklar ve fıçılar kaldırılır', { timeout: 90000 }, async (t) => {
  const { b, cmd, file, enter, does } = await server(t, LONG);
  await enter('Kaan', 'Ece');
  cmd(`esya Kaan inv ${BAG}`);
  await until(async () => (await bag(b, 'Kaan'))?.length === 4, 'eşyalar');
  await play(b, does, { value: 'daralan', min: 5, size: 'kucuk' });
  assert.deepEqual([await bag(b, 'Kaan'), G(b).crates.length], [[], 14]);
  const j = JSON.parse(await fs.readFile(path.join(b.server.now.dir, 'world', 'nearlan-oyun.json'), 'utf8'));
  assert.deepEqual([j.men.Kaan.n, j.men.Ece.n, j.men.Kaan.bag.length, j.chests.length], [4, 0, 3, 14]);
  const said = await file('oyun.txt');
  assert.ok(said.indexOf('\nclear Kaan') > said.indexOf('minecraft:barrel keep'), 'önce kopya, sonra boşaltma');
  assert.match(said, /worldborder set 150\nworldborder damage amount 0/);
  await until(async () => /Ece .*En yakın sandık: \d+ blok/.test(await file('baslik.txt')), 'sandık ipucu');
  cmd('esya Kaan inv [{Slot: 3b, id: "minecraft:bread", count: 9}]');
  await until(async () => (await file('oyun.txt')).split('worldborder set ').length > 4, 'alan daralıyor', 20000);
  cmd('ol Ece');
  await until(() => b.panel.games.last, 'son kalan', 5000);
  assert.deepEqual(b.panel.games.last.win, ['Kaan']);
  await until(() => !G(b), 'toplandı', 15000);
  assert.deepEqual(await bag(b, 'Kaan'), FULL);
  const end = await file('oyun.txt');
  assert.match(end.split('spreadplayers').at(-1), /worldborder set 59999968\nworldborder center 0 0/);
  for (const [x, y, z] of j.chests) assert.ok(end.includes(`fill ${x} ${y} ${z} ${x} ${y} ${z} minecraft:air replace minecraft:chest`));
  for (const n of ['Kaan', 'Ece']) { const [x, y, z] = j.men[n].bag; assert.ok(end.includes(`setblock ${x} ${y} ${z} minecraft:air`)); }
  await until(() => fs.access(path.join(b.server.now.dir, 'world', 'nearlan-oyun.json')).then(() => false, () => true), 'dosya silindi');
  assert.deepEqual(b.notes.filter((l) => /^oyun/.test(l)), []);
});

test('daralan alan: eşya saklanamazsa kimsenin üstüne dokunulmaz; çıkan ve kapanan sunucu eşya kaybettirmez', { timeout: 90000 }, async (t) => {
  const { a, b, cmd, file, enter, does } = await server(t, LONG);
  await enter('Kaan', 'Ece', 'Mert');
  for (const n of ['Kaan', 'Ece', 'Mert']) cmd(`esya ${n} inv ${BAG}`);
  const real = b.panel.games.stash.inside;
  b.panel.games.stash.inside = async function (at) { const l = await real.call(this, at); return l?.slice(1); }; // kopya eksik görünüyor
  await does({ is: 'oyunAc', value: 'daralan', min: 5, size: 'kucuk' });
  await does({ is: 'oyunBasla' });
  await until(() => G(b)?.phase === 'kur', 'kuruluyor', 10000);
  await until(() => !G(b), 'başlamadı', 20000);
  assert.deepEqual(await bag(b, 'Kaan'), FULL);
  assert.ok(!(await file('oyun.txt')).includes('\nclear Kaan'));
  assert.match(await file('baslik.txt'), /Kimsenin eşyasına dokunulmadı/);
  delete b.panel.games.stash.inside;
  await play(b, does, { value: 'daralan', min: 5, size: 'kucuk' });
  cmd('dus Mert');
  await until(() => G(b).men.get('Mert').role === 'cikti', 'çıktı');
  cmd('gir Mert 10.0.0.4');
  await until(() => !b.panel.games.back.has('Mert'), 'dönünce eşyasını aldı', 10000);
  assert.deepEqual(await bag(b, 'Mert'), FULL);
  // Sunucu kapatılırken eşyalar hemen geri konur, fıçılar bir sonraki girişe kadar durur.
  const { dir } = b.server.now;
  await b.session.agent.stopServer();
  await until(() => a.state.server.status === 'kapali' && !b.server.active, 'kapandı', 20000);
  assert.match((await fs.readFile(path.join(dir, 'oyun.txt'), 'utf8')).split('minecraft:barrel keep').at(-1), /worldborder set 59999968[^]*\nclear Kaan\n/);
  await b.start({ kind: 'oda' });
  await until(() => b.panel.running, 'yeniden açıldı', 20000);
  await until(() => b.panel.games.held === null, 'sandıklar toplandı', 20000);
  assert.deepEqual([...b.panel.games.back].map(([n, h]) => [n, h.n, h.bag.length, h.mode]).sort(), [['Ece', 4, 3, 0], ['Kaan', 4, 3, 0]]);
  // Sahte sunucu fıçıları unutur: okunamayan fıçı için oyuncunun üstü boşaltılmaz.
  cmd('gir Kaan 10.0.0.2'); cmd(`esya Kaan inv ${BAG}`);
  await until(async () => /Kaan, eşyaların güvende ama geri konamadı/.test(await file('baslik.txt')), 'söylendi', 20000);
  assert.deepEqual(await bag(b, 'Kaan'), FULL);
  assert.ok(b.panel.games.back.has('Kaan'));
  // Fıçılar yerindeyken: eşyaları zaten üstünde olanın fıçısı kalkar, o arada başka şey toplayana eksikler boş gözlere konur.
  const refill = (n) => { const [x, y, z] = b.panel.games.back.get(n).bag; cmd(`setblock ${x} ${y} ${z} minecraft:barrel`); cmd(`setblock ${x} ${y + 1} ${z} minecraft:barrel`); for (const [i, id] of ['diamond_sword', 'iron_helmet', 'shield'].entries()) cmd(`item replace block ${x} ${y} ${z} container.${i} with minecraft:${id}`); cmd(`item replace block ${x} ${y + 1} ${z} container.3 with tacz:silah`); };
  refill('Kaan');
  cmd('dus Kaan'); await until(() => !b.con.people.has('Kaan'), 'çıktı');
  cmd('gir Kaan 10.0.0.2'); cmd(`esya Kaan inv ${BAG}`);
  await until(() => !b.panel.games.back.has('Kaan'), 'zaten üstündeydi', 10000);
  assert.deepEqual(await bag(b, 'Kaan'), FULL);
  refill('Ece');
  cmd('gir Ece 10.0.0.3'); cmd('esya Ece inv [{Slot: 0b, id: "minecraft:dirt", count: 5}]');
  await until(() => !b.panel.games.back.has('Ece'), 'eksikler kondu', 10000);
  assert.deepEqual(await bag(b, 'Ece'), ['0 minecraft:dirt', '1 minecraft:diamond_sword', '2 minecraft:iron_helmet', '3 minecraft:shield', '4 tacz:silah']);
});
