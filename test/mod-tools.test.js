// Mod araçları: değişiklik günlüğü, güvenli güncelleme, kullanılmayan modlar, mod ayarları ve tarif kitabı.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { changeConfig, parseConfig } from '../src/core/config-file.js';
import { ItemIcons } from '../src/core/item-icons.js';
import { ModConfig, cleanEdits, safeRel } from '../src/core/mod-config.js';
import { ModLog, changes, listOf } from '../src/core/mod-log.js';
import { findUnused } from '../src/core/mod-usage.js';
import { RecipeBook, choices, readRecipe } from '../src/core/recipe-book.js';
import { SafeUpdate } from '../src/core/safe-update.js';
import { WorldScan } from '../src/core/world-scan.js';
import { comp, makeZip, tag, tmp } from './helpers.js';
import { list, region } from './region-files.js';

const str = (s) => { const b = Buffer.from(s), n = Buffer.alloc(2); n.writeUInt16BE(b.length); return Buffer.concat([n, b]); };
const root = (...x) => Buffer.concat([Buffer.from([10, 0, 0]), ...x, Buffer.from([0])]);
const mod = (p, version, o = {}) => ({ project: p, title: p.toUpperCase(), version: `${p}${version}`, number: String(version), needs: [], auto: false, sha512: `${p}${version}`, ...o });

test('günlük: eklenen, güncellenen, çıkarılan; art arda yapılanlar tek kayıt', async () => {
  const dir = await tmp('gunluk');
  let now = 1e12;
  const log = new ModLog({ dataDir: dir, now: () => now }), a = listOf({ mods: [mod('a', 1), mod('b', 1)] }), b = listOf({ mods: [mod('a', 2), mod('c', 1)] });
  assert.deepEqual(changes(a, b), [['ekle', 'C', null, '1'], ['guncelle', 'A', '1', '2'], ['cikar', 'B', '1', null]]);
  await log.record(a, a);
  assert.equal(log.view().length, 0, 'değişiklik yoksa yazılmaz');
  await log.record(new Map(), listOf({ mods: [mod('a', 1)] }));
  now += 5000;
  await log.record(listOf({ mods: [mod('a', 1)] }), a);
  assert.equal(log.view().length, 1);
  now += 120000;
  await log.record(a, b, { back: true });
  const again = new ModLog({ dataDir: dir });
  await again.load();
  assert.deepEqual(again.view().map((x) => [x.list.length, x.back === true]), [[3, true], [2, false]]);
});

test('güvenli güncelleme: açılmazsa eski modlara döner, açılırsa kalır, araya giren değişiklik ezilmez', async () => {
  const make = async () => {
    const dir = await tmp('guncelle'), mc = Object.assign(new EventEmitter(), { now: { count: 2 }, problem: { is: 'x' } }), did = [];
    const mods = { state: { mc: '26.4.1', type: 'fabric', loader: '1', mods: [mod('a', 1)] }, key() { return JSON.stringify(this.state.mods.map((m) => m.version)); }, async updateAll() { this.state = { ...this.state, mods: [mod('a', 2)] }; return 1; }, async restoreList(o) { did.push('geri'); this.state = { ...o }; } };
    const up = new SafeUpdate({ dataDir: dir, mods, mc, backup: async () => { did.push('yedek'); } });
    return { dir, mc, mods, up, did };
  };
  let s = await make();
  assert.equal(await s.up.start(), 1);
  assert.deepEqual(s.did, ['yedek'], 'önce yedek');
  const after = new SafeUpdate({ dataDir: s.dir, mods: s.mods, mc: s.mc, backup: async () => {} });
  await after.load();
  assert.equal(after.view().trial.n, 1, 'uygulama kapansa da unutulmaz');
  s.mc.removeAllListeners();
  await s.up.failed();
  assert.equal(s.mods.state.mods[0].number, '1');
  assert.deepEqual([s.up.view().result, s.up.trial, s.mc.problem], [{ is: 'dondu', n: 1, auto: true }, null, null]);

  s = await make();
  await s.up.start();
  await s.up.opened();
  assert.deepEqual([s.up.result, s.up.trial, s.mods.state.mods[0].number], [{ is: 'oldu', n: 1 }, null, '2']);

  s = await make();
  await s.up.start();
  s.mods.state = { ...s.mods.state, mods: [mod('a', 2), mod('z', 1)] };
  await s.up.failed();
  assert.equal(s.mods.state.mods.length, 2, 'kişinin sonradan yaptığı değişiklik kalır');

  s = await make();
  s.up.backup = async () => { throw new Error('YEDEK_ALINAMADI'); };
  await assert.rejects(s.up.start(), /YEDEK_ALINAMADI/);
  assert.equal(s.mods.state.mods[0].number, '1', 'yedek alınamazsa modlara dokunulmaz');
});

test('kullanılmayan modlar: dünyada izi olmayan içerik modu bulunur, kütüphane ayrı sayılır', async () => {
  const dir = await tmp('kullanim'), modsDir = path.join(dir, 'mods'), world = path.join(dir, 'world');
  await fs.mkdir(modsDir);
  await fs.mkdir(path.join(world, 'region'), { recursive: true });
  const jar = (ns) => makeZip([[`assets/${ns}/blockstates/tas.json`, '{}'], [`assets/${ns}/models/item/tas.json`, '{}']]);
  await fs.writeFile(path.join(modsDir, 'dolu.jar'), jar('dolu'));
  await fs.writeFile(path.join(modsDir, 'bos.jar'), jar('bos'));
  await fs.writeFile(path.join(modsDir, 'kitaplik.jar'), makeZip([['a.class', 'x']]));
  await fs.writeFile(path.join(modsDir, 'kisinin.jar'), jar('kisinin'));
  await fs.writeFile(path.join(world, 'region', 'r.0.0.mca'), region([[0, 0, root(tag(9, 'palette', list(10, [comp(tag(8, 'Name', str('dolu:tas')))])))]]));
  const l = [mod('dolu', 1), mod('bos', 1), mod('kitaplik', 1), mod('ek', 1, { needs: ['bos'] })];
  const mods = { modsDir, handOn: new Set(), state: { mods: l, hand: [], installed: ['dolu', 'bos', 'kitaplik'].map((n) => ({ file: `${n}.jar`, sha512: `${n}1` })) } };
  const r = await findUnused({ mods, world, scan: new WorldScan({ rest: 0 }) });
  assert.deepEqual([r.used, r.plain, r.unused.map((x) => [x.file, x.things, x.users])], [1, 1, [['bos.jar', 2, ['EK']]]]);
});

const TOML = `#Genel ayarlar
[genel]
\t#Kaç tane çıksın
\t#Range: 0 ~ 100
\tsayi = 5
\t#Hız
\t#Range: 0.0 ~ 2.0
\thiz = 1.5
\tacik = true # yan not
\t#Allowed Values: KOLAY, ZOR
\tzorluk = "KOLAY"
\t#Range: > 0
\tust = 3
\tliste = ["a", "b"]
[genel."alt bölüm"]
\tad = "x\\"y"
[[tekrar]]
\tsayi = 9
`;
test('ayar dosyası: toml okunur, sınırlar bulunur, yalnız değişen yer yazılır', () => {
  const l = parseConfig(TOML, 'a.toml'), by = Object.fromEntries(l.map((e) => [e.path.join('/'), e]));
  assert.deepEqual(Object.keys(by), ['genel/sayi', 'genel/hiz', 'genel/acik', 'genel/zorluk', 'genel/ust', 'genel/alt bölüm/ad']);
  assert.deepEqual([by['genel/sayi'].min, by['genel/sayi'].max, by['genel/sayi'].note, by['genel/sayi'].type], [0, 100, 'Kaç tane çıksın', 'int']);
  assert.deepEqual([by['genel/hiz'].type, by['genel/hiz'].max, by['genel/ust'].min, by['genel/zorluk'].options], ['num', 2, 0, ['KOLAY', 'ZOR']]);
  assert.equal(by['genel/alt bölüm/ad'].value, 'x"y');
  const r = changeConfig(TOML, 'a.toml', [{ path: ['genel', 'sayi'], value: 7 }, { path: ['genel', 'hiz'], value: 2 }, { path: ['genel', 'acik'], value: false }, { path: ['genel', 'zorluk'], value: 'ZOR' }, { path: ['yok'], value: 1 }]);
  assert.equal(r.done, 4);
  assert.equal(r.text, TOML.replace('sayi = 5', 'sayi = 7').replace('hiz = 1.5', 'hiz = 2.0').replace('acik = true', 'acik = false').replace('"KOLAY"', '"ZOR"'));
  for (const [p, value] of [['sayi', 101], ['sayi', 1.5], ['sayi', '7'], ['acik', 1], ['zorluk', 'BAŞKA'], ['sayi', NaN]]) assert.throws(() => changeConfig(TOML, 'a.toml', [{ path: ['genel', p], value }]), /AYAR_DEGER/, `${p} ${value}`);
  assert.throws(() => changeConfig(TOML, 'a.toml', [{ path: ['genel', 'alt bölüm', 'ad'], value: 'a\nb = 1' }]), /AYAR_DEGER/, 'yeni satır sokulamaz');
});

test('ayar dosyası: json5 ve eski biçimler', () => {
  const J = '{\n  // Açıklama\n  "a": { "b": true, c: 1.5, }, /* son */ "liste": [1, {"x": 2}], "s": "m", "n": null\n}\n', l = parseConfig(J, 'a.json5');
  assert.deepEqual(l.map((e) => [e.path.join('.'), e.value]), [['a.b', true], ['a.c', 1.5], ['s', 'm']]);
  assert.equal(changeConfig(J, 'a.json5', [{ path: ['s'], value: 'q"' }, { path: ['a', 'b'], value: false }]).text, J.replace('true', 'false').replace('"m"', '"q\\""'));
  assert.throws(() => parseConfig('{"a": ', 'a.json'), /AYAR_OKUNAMADI/);
  assert.throws(() => parseConfig('{"a":'.repeat(5000), 'a.json'), /AYAR_OKUNAMADI/);
  const C = 'general {\n    # Miktar [range: 0 ~ 10, default: 5]\n    I:miktar=5\n    B:"açık mı"=true\n}\n', c = parseConfig(C, 'a.cfg');
  assert.deepEqual(c.map((e) => [e.path.join('/'), e.value, e.max]), [['general/miktar', 5, 10], ['general/açık mı', true, null]]);
  assert.equal(changeConfig(C, 'a.cfg', [{ path: ['general', 'miktar'], value: 8 }]).text, C.replace('=5\n', '=8\n'));
});

test('mod ayarları: yalnız ayar klasörü, eski hâl saklanır, araya giren değişiklik ezilmez', async () => {
  for (const p of ['config/../a.toml', 'config/a.exe', '../config/a.toml', 'config/C:/a.toml', 'mods/a.toml', 'config', 'config//a.toml', 'config/a.toml.', 'config\\a.toml', null]) assert.equal(safeRel(p), null, String(p));
  assert.ok(safeRel('config/create-server.toml') && safeRel('serverconfig/x/y.toml'));
  const dir = await tmp('ayar'), srv = path.join(dir, 'sunucu'), game = path.join(dir, 'oyun'), id = '205909d9-dccf-48b6-9c15-367de34dec52';
  for (const d of [srv, game]) { await fs.mkdir(path.join(d, 'config'), { recursive: true }); await fs.writeFile(path.join(d, 'config', 'a.toml'), TOML); }
  await fs.writeFile(path.join(srv, 'config', 'b-client.toml'), 'x = 1\n');
  const c = new ModConfig({ dataDir: dir, mods: { dir: game }, target: async () => ({ id, name: 'Ev', dir: srv, world: null, live: true }), everyMs: 0 });
  await c.load();
  assert.deepEqual((await c.list()).files.map((f) => f.rel), ['config/a.toml', 'config/b-client.toml']);
  let v = await c.open('config/a.toml');
  const first = v.sum;
  v = await c.change({ rel: v.rel, sum: v.sum, edits: [{ path: ['genel', 'sayi'], value: 42 }] });
  assert.equal(v.back, true);
  assert.ok((await fs.readFile(path.join(game, 'config', 'a.toml'), 'utf8')).includes('sayi = 42'), 'kendi oyunumuzda da değişir');
  await assert.rejects(c.change({ rel: v.rel, sum: first, edits: [] }), /AYAR_DEGISTI/);
  await assert.rejects(c.change({ rel: 'config/../../x.toml', sum: '', edits: [] }), /AYAR_YOK/);
  const b = await c.open('config/b-client.toml');
  await c.change({ rel: b.rel, sum: b.sum, edits: [{ path: ['x'], value: 2 }] });
  assert.deepEqual(c.edits[id].map((e) => e.rel), ['config/a.toml'], 'kişiye özel ayar odaya önerilmez');

  // Arkadaş: soru gelir, onaylamadan uygulanmaz.
  const his = path.join(dir, 'arkadas');
  await fs.mkdir(path.join(his, 'config'), { recursive: true });
  await fs.writeFile(path.join(his, 'config', 'a.toml'), TOML);
  const s = await c.serve(id), edits = JSON.parse(await fs.readFile(s.file, 'utf8')).edits;
  await s.done();
  const evil = [{ rel: 'config/../kotu.toml', path: ['a'], value: 1 }, { rel: 'config/yeni.toml', path: ['a'], value: 1 }, { rel: 'config/a.toml', path: ['genel', 'zorluk'], value: 'X' }];
  assert.equal(cleanEdits(evil).length, 2);
  const f = new ModConfig({ dataDir: his, mods: { dir: his }, target: async () => null, host: () => ({ peer: 1, key: 'k', name: 'Ada' }), ask: async () => ({ edits: [...edits, ...evil.slice(0, 2)] }), everyMs: 0 });
  await f.look();
  assert.deepEqual([f.view().offer.n, f.view().offer.list[0].value, f.view().offer.list[0].was], [1, 42, 5]);
  assert.ok((await fs.readFile(path.join(his, 'config', 'a.toml'), 'utf8')).includes('sayi = 5'), 'sorulmadan değişmez');
  assert.equal(await f.answer({ key: f.offer.key, yes: true }), 1);
  assert.ok((await fs.readFile(path.join(his, 'config', 'a.toml'), 'utf8')).includes('sayi = 42'));
  await f.look();
  assert.equal(f.offer, null);
  assert.deepEqual(await fs.readdir(path.join(his, 'config')), ['a.toml'], 'yeni dosya oluşmaz');

  v = await c.restore('config/a.toml');
  assert.equal(v.text, TOML);
  assert.equal(c.edits[id][0].value, 5, 'geri alınca odadaki öneri de eskiye döner');
});

test('tarif kitabı: şekilli, etiketli ve makine tarifleri mod dosyalarından okunur', async () => {
  const dir = await tmp('tarif'), jar = path.join(dir, 'm.jar'), J = JSON.stringify;
  await fs.writeFile(jar, makeZip([
    ['assets/minecraft/lang/en_us.json', J({ 'item.minecraft.stick': 'Stick', 'block.minecraft.oak_planks': 'Oak Planks', 'item.minecraft.bucket.desc': 'x' })],
    ['assets/minecraft/lang/tr_tr.json', J({ 'item.minecraft.stick': 'Çubuk' })],
    ['assets/minecraft/items/stick.json', '{}'], ['assets/minecraft/items/oak_planks.json', '{}'],
    ['data/minecraft/tags/item/planks.json', J({ values: ['minecraft:oak_planks', '#mod:tahta', '#minecraft:planks'] })],
    ['data/mod/tags/items/tahta.json', J({ values: [{ id: 'mod:tahta', required: false }] })],
    ['data/minecraft/recipe/stick.json', J({ type: 'minecraft:crafting_shaped', pattern: ['#', '#'], key: { '#': '#minecraft:planks' }, result: { id: 'minecraft:stick', count: 4 } })],
    ['data/mod/recipes/ezme.json', J({ type: 'create:crushing', ingredients: [{ item: 'minecraft:stick' }], results: [{ item: 'mod:toz', count: 2 }, { item: 'mod:kum', chance: 0.5 }] })],
    ['data/mod/recipes/bozuk.json', '{'], ['data/mod/recipes/kotu.json', J({ type: 'x:y', ingredient: { item: 'a b;c' }, result: 'mod:kotu' })],
  ]));
  const book = new RecipeBook({ icons: new ItemIcons({ jars: async () => [jar] }) });
  const s = await book.search('çubuk', 'tr_tr');
  assert.deepEqual(s.hits, [{ id: 'minecraft:stick', name: 'Çubuk', made: true }]);
  assert.equal((await book.search('stick', 'tr_tr')).total, 1, 'İngilizce adıyla da bulunur');
  const r = await book.of('minecraft:stick', 'tr_tr');
  assert.deepEqual([r.list[0].w, r.list[0].cells, r.list[0].out], [1, Array(2).fill(['minecraft:oak_planks', 'mod:tahta']), { id: 'minecraft:stick', n: 4 }]);
  assert.equal(r.names['minecraft:stick'], 'Çubuk');
  assert.deepEqual((await book.of('mod:kum', 'tr_tr')).list.map((x) => [x.type, x.out.id]), [['create:crushing', 'mod:toz']]);
  assert.equal((await book.of('mod:kotu', 'tr_tr')).list.length, 0);
  await assert.rejects(book.of('kötü id', 'tr_tr'));
  assert.equal(readRecipe({ type: 'x' }, () => []), null);
  assert.deepEqual(choices({ base: { tag: 'c:x' }, count: 2 }, (t) => [t]), ['c:x']);
  clearTimeout(book.idle);
});
