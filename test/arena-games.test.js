// Gökyüzündeki geçici alanda oynanan oyunlar: Bomba, Sumo, Tepenin Kralı ve Zombi Dalgası.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { disc, ring, rows } from '../src/core/game-arena.js';
import { until } from './helpers.js';
import { G, LONG, QUICK, play, server } from './game-helpers.js';

test('oyun alanı: yuvarlak ve halka komutları birbirini tutar', () => {
  const cells = (l) => new Set(l.flatMap((c) => { const [a, , b, d, , e] = c.split(' ').slice(1, 7).map(Number), o = []; for (let x = a; x <= d; x++) for (let z = b; z <= e; z++) o.push(`${x} ${z}`); return o; }));
  const big = cells(disc([10, 5, -3], 6, 5, 5, 'a')), small = cells(disc([10, 5, -3], 4, 5, 5, 'a')), edge = cells(ring([10, 5, -3], 6, 4, 5, 'a'));
  assert.equal(big.size, rows(6).reduce((n, x) => n + 2 * x[1] + 1, 0));
  assert.deepEqual([...big].filter((x) => !small.has(x)).sort(), [...edge].sort());
});
/** Oyunu beklemeden başlatır. */
/** Bittiğinde: gökyüzünde tek blok kalmaz, dosya silinir, herkes yerinde ve kurallar eski hâlinde. */
async function tidy(b, file, homes) {
  await until(() => !G(b), 'oyun toplandı', 15000);
  await until(() => fs.access(path.join(b.server.now.dir, 'world', 'nearlan-oyun.json')).then(() => false, () => true), 'dosya silindi');
  assert.equal(await file('bloklar.txt'), '0', 'alandan blok kalmadı');
  assert.equal(b.con.rules.esya, false);
  const said = await file('oyun.txt');
  for (const [n, p] of Object.entries(homes)) assert.equal(said.split(`run tp ${n} `).at(-1).split('\n')[0], `${p} 0 3.5`, n);
  assert.deepEqual(b.notes.filter((l) => /^oyun/.test(l)), []);
  assert.ok(!b.servers.log.some((l) => /filled|Teleported|bossbar|game mode|Test (passed|failed)|not loaded/.test(l)), 'yanıtlar günlükte görünmüyor');
}

test('bomba: gökyüzünde alan kurulur, bomba dokununca geçer, elinde patlayan elenir, sonra alan silinir', { timeout: 60000 }, async (t) => {
  const { b, cmd, file, enter, does, look } = await server(t, LONG);
  await enter('Kaan', 'Ece', 'Mert');
  cmd('esya Kaan inv [{Slot: 0b, id: "minecraft:dirt", count: 3}]');
  cmd('dag 100 286 7'); // ilk yükseklikte bir blok var: oraya kurulmaz, bloğa dokunulmaz
  await assert.rejects(does({ is: 'oyunAc', value: 'bomba', min: 5, size: null }), /Geçersiz/);
  await assert.rejects(does({ is: 'oyunAc', value: 'bomba', min: 20, size: 'orta' }), /Geçersiz/);
  await play(b, does, { value: 'bomba', min: 20 });
  assert.deepEqual(G(b).at, [100, 240, 7]);
  await until(() => G(b).s.holder, 'bomba birinde', 5000);
  const first = G(b).s.holder, other = b.panel.games.of('oyunda').find((n) => n !== first);
  assert.equal((await look()).games.now.men.find((m) => m.name === first).role, 'bomba');
  cmd(`git ${first} 105.5 241 7.5 0`); cmd(`git ${other} 106.5 241 7.5 0`);
  await until(() => G(b).s.holder === other, 'bomba geçti', 5000);
  await until(() => G(b)?.men.get(other).role === 'elendi' || G(b)?.men.get(first).role === 'elendi', 'patladı', 8000);
  await until(() => b.panel.games.last, 'son kalan', 15000);
  assert.equal(b.panel.games.last.win.length, 1);
  await until(() => !G(b), 'toplandı', 15000);
  assert.equal(await file('bloklar.txt'), '1', 'önceden duran blok yerinde');
  cmd('fill 100 286 7 100 286 7 minecraft:air');
  await until(async () => (await file('bloklar.txt')) === '0', 'silindi');
  await tidy(b, file, { Kaan: '100.5 64 7.5', Ece: '120.5 64 7.5', Mert: '140.5 64 7.5' });
  const said = await file('oyun.txt');
  assert.match(said, /fill 85 285 -8 115 291 22 minecraft:air replace minecraft:barrier\n/);
  assert.match(said, /fill 85 240 -8 115 246 22 minecraft:air\n/);
  assert.match(await file('baslik.txt'), /title Bomba sende!/);
});

test('sumo: panelden seçilenler kapışır, düşen kaybeder; turnuvada herkes sırayla çıkar', { timeout: 60000 }, async (t) => {
  const { b, cmd, file, enter, does, look } = await server(t, LONG);
  await enter('Kaan', 'Ece', 'Mert');
  b.con.rules.pvp = false;
  await assert.rejects(does({ is: 'oyunAc', value: 'sumo', min: 1 }), /OYUN_PVP/);
  b.con.rules.pvp = true;
  await assert.rejects(does({ is: 'oyunAc', value: 'sumo', min: 1, name: 'Ece', rival: 'Ece' }), /Geçersiz/);
  await play(b, does, { value: 'sumo', min: 2, name: 'Mert', rival: 'Ece' });
  assert.deepEqual([G(b).s.pair, G(b).men.get('Kaan').role], [['Mert', 'Ece'], 'izliyor']);
  const fall = async (n) => { await until(() => G(b)?.s.on, 'raunt', 5000); await new Promise((r) => setTimeout(r, 200)); cmd(`git ${n} 100.5 270 7.5 0`); await until(() => !G(b)?.s.on, 'düştü', 5000); };
  await fall('Ece');
  assert.deepEqual(G(b).s.wins, { Mert: 1, Ece: 0 });
  assert.equal((await look()).games.now.men.find((m) => m.name === 'Mert').n, 1);
  await fall('Ece');
  await until(() => b.panel.games.last, 'kazandı', 5000);
  assert.deepEqual([b.panel.games.last.win, b.panel.games.last.mode], [['Mert'], 'sumo']);
  await tidy(b, file, { Kaan: '100.5 64 7.5', Ece: '120.5 64 7.5', Mert: '140.5 64 7.5' });
  b.panel.games.last = null;
  await play(b, does, { value: 'sumo', min: 1, all: true });
  const seen = [];
  while (!b.panel.games.last) { const lost = G(b)?.s.pair[1]; if (lost && G(b).s.on) { seen.push(lost); await fall(lost); } await new Promise((r) => setTimeout(r, 30)); }
  assert.equal(seen.length, 2, 'üç kişide iki karşılaşma');
  assert.equal(b.panel.games.last.win.length, 1);
  assert.ok(!seen.includes(b.panel.games.last.win[0]));
  await until(() => !G(b), 'toplandı', 15000);
});

test('tepe: tek başına duranın süresi işler; zombi dalgası: hepsi ölünce sıradaki dalga gelir, herkes ölürse zombiler kazanır', { timeout: 90000 }, async (t) => {
  const { b, cmd, file, enter, does, look } = await server(t, { games: { ...QUICK, minute: 2000 } });
  await enter('Kaan', 'Ece');
  await play(b, does, { value: 'tepe', min: 2 });
  await until(async () => (await file('oyun.txt')).includes('minecraft:gold_block'), 'tepe kuruldu');
  cmd('git Kaan 100.5 289 7.5 0'); cmd('git Ece 90.5 286 7.5 0');
  await until(() => G(b).s.king === 'Kaan', 'kral', 5000);
  await until(async () => /Kral: Kaan, \d+ puan/.test(await file('baslik.txt')), 'çubuk');
  cmd('git Ece 101.5 289 7.5 0');
  await until(() => G(b).s.king === null, 'iki kişiyken süre işlemez', 5000);
  await until(() => b.panel.games.last, 'süre doldu', 10000);
  assert.deepEqual(b.panel.games.last.win, ['Kaan']);
  await tidy(b, file, { Kaan: '100.5 64 7.5', Ece: '120.5 64 7.5' });
  b.panel.games.last = null;
  b.con.level = 'peaceful';
  await assert.rejects(does({ is: 'oyunAc', value: 'dalga', min: 5 }), /OYUN_BARIS/);
  b.con.level = 'normal';
  b.panel.crate.book = Promise.resolve({ lists: [], mobs: ['zombiler:bozuk', 'zombiler:kosan_zombie'], mods: 1 });
  await play(b, does, { value: 'dalga', min: 5 });
  for (let i = 1; i <= 2; i++) { await until(() => G(b).s.wave === i && !G(b).s.next, `${i}. dalga`, 8000); cmd('oldur 99'); }
  await until(() => G(b).s.wave === 3 && !G(b).s.next, '3. dalga', 8000);
  assert.deepEqual((await look()).games.now.wave[0], 3);
  cmd('ol Kaan'); cmd('ol Ece');
  await until(() => b.panel.games.last, 'herkes öldü', 5000);
  assert.deepEqual([b.panel.games.last.side, b.panel.games.last.win], ['zombi', []]);
  await tidy(b, file, { Kaan: '100.5 64 7.5', Ece: '120.5 64 7.5' });
  const said = await file('oyun.txt');
  assert.match(said, /summon minecraft:husk/);
  assert.match(said, /summon zombiler:kosan_zombie/);
  assert.equal(said.split('summon zombiler:bozuk').length, 2, `çıkmayan canlı bir daha denenmez\n${said.split('\n').filter((l) => /^summon/.test(l)).join('\n')}`);
  assert.match(said, /kill @e\[tag=nearlan_dalga\]/);
  assert.match(said, /effect clear Kaan minecraft:resistance\neffect clear/);
});

test('geçici alan: kurulurken durdurulunca ve sunucu çökünce de silinir', { timeout: 90000 }, async (t) => {
  const { b, cmd, file, enter, does } = await server(t, LONG);
  await enter('Kaan', 'Ece');
  await fs.writeFile(path.join(b.server.now.dir, 'yuklenmedi.txt'), '');
  await does({ is: 'oyunAc', value: 'sumo', min: 1 });
  await does({ is: 'oyunBasla' });
  await until(() => G(b)?.phase === 'kur', 'kuruluyor', 10000);
  await does({ is: 'oyunBitir' });
  await fs.rm(path.join(b.server.now.dir, 'yuklenmedi.txt'));
  await until(() => !G(b), 'durdu', 15000);
  assert.ok(['', '0'].includes(await file('bloklar.txt')));
  await play(b, does, { value: 'tepe', min: 5 });
  assert.ok(Number(await file('bloklar.txt')) > 1000);
  cmd('cok');
  await until(() => !b.server.active, 'çöktü', 20000);
  await b.start({ kind: 'oda' });
  await until(() => b.panel.running, 'yeniden açıldı', 20000);
  await until(() => b.panel.games.held === null, 'alan silindi', 15000);
  assert.match((await file('oyun.txt')).split('gold_block').at(-1), /fill 86 285 -7 114 294 21 minecraft:air\n/);
  assert.deepEqual([...b.panel.games.back].map(([, h]) => h.mode), [0, 0]);
  cmd('gir Kaan 10.0.0.2');
  await until(() => !b.panel.games.back.has('Kaan'), 'yerine döndü', 10000);
});
