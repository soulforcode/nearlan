// CurseForge'dan indirilen haritalar, mod paketleri, shader ve doku paketleri: tanıma, ekleme, kaldırma. İnternete çıkmaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { CursePacks } from '../src/core/curse-pack.js';
import { curseUrl, readCurse, readModlist, restLeft, sameMod } from '../src/core/curse-names.js';
import { readBundle } from '../src/core/found-zip.js';
import { HandMods } from '../src/core/hand-mods.js';
import { LookManager } from '../src/core/looks.js';
import { MapStore } from '../src/core/maps.js';
import { ModManager } from '../src/core/mods.js';
import { WorldManager } from '../src/core/worlds.js';
import { level, makeZip, tmp } from './helpers.js';

const names = async (d) => (await fs.readdir(d).catch(() => [])).sort();
const manifest = (o = {}) => JSON.stringify({ manifestType: 'minecraftModpack', manifestVersion: 1, name: 'Hafta Sonu', version: '1.4', minecraft: { version: '1.21.1', modLoaders: [{ id: 'fabric-0.16.0', primary: true }] }, files: [{ projectID: 1, fileID: 2 }, { projectID: 3, fileID: 4 }, { projectID: 5, fileID: 6 }], overrides: 'overrides', ...o });
const link = (kind, slug, title) => `<li><a href="https://www.curseforge.com/minecraft/${kind}/${slug}">${title} (by Biri)</a></li>`;

test('zip dosyasının ne olduğu içinden anlaşılır', async () => {
  const d = await tmp('harita'), look = async (n, e) => { await fs.writeFile(path.join(d, n), makeZip(e)); return readBundle(path.join(d, n)); };
  const a = await look('Kale (1).zip', [['Kale/level.dat', level('Kayıp Kale')], ['Kale/region/r.0.0.mca', 'x'], ['Kale/yedek/level.dat', level('Eski')], ['__MACOSX/level.dat', 'x']]);
  assert.deepEqual([a.what, a.title, a.mc, a.worlds.map((w) => [w.dir, w.name])], ['harita', 'Kayıp Kale', '26.4.1', [['Kale/', 'Kayıp Kale']]]);
  const b = await look('ikili.zip', [['A/level.dat', level('Bir')], ['B/level.dat', level('İki')]]);
  assert.deepEqual([b.title, b.worlds.map((w) => w.name)], ['ikili', ['Bir', 'İki']]);
  assert.deepEqual((await look('duz.zip', [['level.dat', level('Düz')]])).worlds[0].dir, '');
  assert.equal((await look('s.zip', [['shaders/a.fsh', 'x']])).what, 'shader');
  assert.equal((await look('Güzel doku (2).zip', [['pack.mcmeta', '{}'], ['assets/minecraft/a.png', 'x']])).title, 'Güzel doku');
  assert.equal(await look('baska.zip', [['not.txt', 'x']]), null);
  assert.equal(await look('bozukharita.zip', [['X/level.dat', 'çöp']]), null, 'okunamayan dünya harita sayılmaz');
  const p = await look('paket.zip', [['manifest.json', manifest()], ['modlist.html', `<ul>${link('mc-mods', 'jade', 'Jade 🔍')}\n${link('texture-packs', 'guzel', 'Güzel &amp; Hoş')}</ul>`]]);
  assert.deepEqual([p.what, p.title, p.number, p.mc, p.type, p.loader, p.count, p.list], ['paket', 'Hafta Sonu', '1.4', '1.21.1', 'fabric', '0.16.0', 3, [{ kind: 'mod', slug: 'jade', title: 'Jade 🔍' }, { kind: 'doku', slug: 'guzel', title: 'Güzel & Hoş' }]]);
  await fs.writeFile(path.join(d, 'y.zip'), 'yarım');
  await assert.rejects(readBundle(path.join(d, 'y.zip')), /ZIP_BOZUK/);
});

test('CurseForge adresleri yalnızca bilinen sayfalara gider', () => {
  assert.equal(curseUrl({ kind: 'harita', page: 'parkour' }), 'https://www.curseforge.com/minecraft/worlds/parkour');
  assert.equal(curseUrl({ kind: 'harita', page: '../../kotu', q: 'a b&c' }), 'https://www.curseforge.com/minecraft/search?class=worlds&search=a+b%26c');
  assert.equal(curseUrl({ kind: 'paket', slug: 'iyi-paket' }), 'https://www.curseforge.com/minecraft/modpacks/iyi-paket');
  assert.ok(curseUrl({ kind: 'paket', slug: 'a/../b' }).includes('/search?class=modpacks'));
  assert.equal(curseUrl({ kind: 'mod', q: 'jade' }, { mc: '1.21.1', type: 'neoforge' }), 'https://www.curseforge.com/minecraft/search?class=mc-mods&version=1.21.1&gameVersionTypeId=6&search=jade');
  assert.ok(curseUrl({ kind: '__proto__', q: 'x' }).startsWith('https://www.curseforge.com/minecraft/search?'));
});

test('paket listesi güvenilmez sayılır, aynı adlı başka mod eşleşmez', () => {
  assert.equal(readCurse({ manifestType: 'baska', files: [] }), null);
  assert.equal(readCurse(null), null);
  const q = readCurse({ manifestType: 'minecraftModpack', files: [], overrides: '..', minecraft: { version: '1.20.1', modLoaders: [{ id: 'quilt-0.2' }] } });
  assert.deepEqual([q.over, q.type], ['overrides', null]);
  assert.deepEqual(readModlist('<a href="https://kotu.example/minecraft/mc-mods/x">X</a><a href="javascript:1">Y</a>'), []);
  const m = (slug, title) => ({ slug, title });
  assert.ok(sameMod(m('jei', 'Just Enough Items (JEI)'), m('jei', 'Just Enough Items')));
  assert.ok(sameMod(m('jade', 'Jade 🔍'), m('jade', 'Jade')));
  assert.ok(!sameMod(m('waystones', 'Waystones'), m('waystones', 'Teleport Stones')), 'adres tutsa da ad farklı');
  assert.ok(!sameMod(m('a', 'Forge'), m('b', 'Fabric')), 'boş kalan adlar eşleşmez');
  assert.ok(sameMod(m('ferritecore', 'FerriteCore ((Neo)Forge)'), m('ferrite-core', 'FerriteCore')), 'iç içe ayraç');
  assert.ok(sameMod(m('tacz-durability', 'TACZ: Durability (Guns)'), m('tacz-durability', '[TACZ] Durability')), 'adres aynı, adın sonu tutuyor');
  assert.equal(readModlist('<li><a href="https://www.curseforge.com/minecraft/mc-mods/xaeros-minimap">Xaero&#x27;s Minimap (by xaero96)</a></li>')[0].title, "Xaero's Minimap");
  assert.deepEqual(restLeft([{ kind: 'mod', slug: 'farmers-delight', title: 'Farmer&#x27;s Delight' }], { mods: [{ title: "Farmer's Delight" }] }), [], 'eski kayıttaki ad da tanınır');
  const rest = [{ kind: 'mod', slug: 'jade', title: 'Jade' }, { kind: 'mod', slug: 'ulak', title: 'Ulak' }, { kind: 'mod', slug: '../x', title: 'K' }];
  assert.deepEqual(restLeft(rest, { hand: [{ id: 'jade', title: 'Jade' }] }).map((r) => r.slug), ['ulak']);
});

/** Kendi Minecraft klasörü ve sahte Modrinth'i olan oyuncu. */
async function setup() {
  const base = await tmp('harita'), mc = path.join(base, '.minecraft'), saves = path.join(mc, 'saves'), down = path.join(base, 'inen'), dataDir = path.join(base, 'veri');
  await fs.mkdir(path.join(mc, 'versions', '1.21.1'), { recursive: true });
  await fs.writeFile(path.join(mc, 'versions', '1.21.1', '1.21.1.json'), '{}');
  await fs.writeFile(path.join(mc, 'launcher_profiles.json'), JSON.stringify({ version: 3, profiles: {} }));
  await fs.mkdir(down);
  await fs.mkdir(path.join(saves, 'Ev'), { recursive: true });
  await fs.writeFile(path.join(saves, 'Ev', 'level.dat'), level('Ev'));
  const h = (b) => createHash('sha512').update(b).digest('hex'), files = new Map(), net = { busy: 0, asked: [] };
  const project = (id, slug, title, needs = [], o = {}) => { const body = makeZip([['fabric.mod.json', JSON.stringify({ id: slug, name: title })]]), url = `https://cdn.modrinth.com/${id}`; files.set(url, body); return { id, slug, title, project_type: 'mod', loaders: ['fabric'], game_versions: ['1.21.1'], v: { id: `v${id}`.slice(0, 8), project_id: id, name: title, version_number: '2', version_type: 'release', loaders: ['fabric'], game_versions: ['1.21.1'], dependencies: needs.map((x) => ({ dependency_type: 'required', project_id: x })), files: [{ primary: true, filename: `${slug}.jar`, url, size: body.length, hashes: { sha512: h(body) } }] }, ...o }; };
  const all = [project('JADE0000', 'jade', 'Jade', ['LIBS0000']), project('LIBS0000', 'kitap', 'Kitaplık'), project('ULAK0000', 'ulak-yeni', 'Ulak'), project('FARK0000', 'farkli', 'Bambaşka Bir Şey')];
  const fetcher = async (url) => {
    const u = new URL(url), p = u.pathname;
    if (net.busy > 0) { net.busy--; throw new Error('MOD_YOGUN'); }
    if (p === '/v2/tag/game_version') return [{ version: '1.21.1', version_type: 'release', date: '2025-01-01' }];
    if (p === '/v2/projects') { const ids = JSON.parse(u.searchParams.get('ids')); return all.filter((x) => ids.includes(x.id) || ids.includes(x.slug)); }
    if (p === '/v2/search') { net.asked.push(u.searchParams.get('query')); return { hits: all.map(({ id, ...x }) => ({ ...x, project_id: id })) }; }
    const v = /^\/v2\/project\/(\w+)\/version$/.exec(p);
    if (v) return all.filter((x) => x.id === v[1]).map((x) => x.v);
    const m = p.match(/loader\/([\d.]+)(?:\/([\d.]+)\/profile)?/);
    if (m?.[2]) return { id: `fabric-loader-${m[2]}-${m[1]}`, inheritsFrom: m[1], mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient', libraries: [{ name: 'a:b:1', url: 'https://maven.fabricmc.net/' }] };
    if (m) return [{ loader: { version: '0.20.1', stable: true } }];
    if (p === '/v2/version_files') return {};
    throw new Error('beklenmeyen ' + url);
  };
  const mods = new ModManager({ dataDir, defaultDir: mc, fetcher, download: async ({ url, dest }) => { await fs.mkdir(path.dirname(dest), { recursive: true }); await fs.writeFile(dest, files.get(url)); return dest; } });
  await mods.load();
  await mods.open();
  mods.state.mc = '1.21.1';
  const worlds = new WorldManager({ dataDir, savesDir: () => saves });
  await worlds.load();
  await worlds.scan();
  const trashed = [], maps = new MapStore({ worlds, trash: async (d) => { trashed.push(path.basename(d)); await fs.rm(d, { recursive: true }); } }), looks = new LookManager({ dataDir, mods });
  await looks.load();
  const put = (it) => looks.addFile(it), hand = new HandMods({ mods, downloads: () => down, every: 1e6, origin: async () => 'mediafilez.forgecdn.net', has: (s) => looks.has(s), put: { harita: (it) => maps.add(it), shader: put, doku: put } });
  const drop = async (n, e) => { await fs.writeFile(path.join(down, n), makeZip(e)); await hand.poll(); await hand.poll(); return hand.view().found.find((x) => x.file === n.replace(/ \(\d+\)/, '')); };
  return { base, mc, saves, mods, worlds, maps, looks, hand, net, dataDir, trashed, drop, packs: new CursePacks({ mods, calm: 5 }) };
}

test('inen harita bulunur, eklenince saves klasörüne konur, var olan dünyaya dokunulmaz', async (t) => {
  const s = await setup();
  t.after(() => s.hand.stop());
  await s.hand.start('harita');
  const f = await s.drop('kale.zip', [['Kale/level.dat', level('Ev')], ['Kale/region/r.0.0.mca', 'blok'], ['Kale/datapacks/a/pack.mcmeta', '{}'], ['Kale/kur.bat', 'x'], ['Kale/session.lock', 'x'], ['Kale/nearlan-indirilen.json', '{"at":1}'], ['oku.txt', 'x']]);
  assert.deepEqual([f.what, f.title, f.curse, f.count, s.hand.view().want], ['harita', 'Ev', true, 1, 'harita']);
  assert.deepEqual(await names(s.saves), ['Ev'], 'sormadan eklenmez');
  const r = await s.hand.add(f.key);
  assert.deepEqual([r.what, r.made], ['harita', ['Ev (2)']]);
  assert.deepEqual(await names(path.join(s.saves, 'Ev (2)')), ['datapacks', 'level.dat', 'nearlan-indirilen.json', 'region'], 'çalıştırılabilir dosya ve kilit alınmaz');
  assert.deepEqual(await names(path.join(s.saves, 'Ev')), ['level.dat']);
  assert.deepEqual(s.worlds.saves.filter((x) => x.map).map((x) => x.folder), ['Ev (2)']);
  assert.ok(s.worlds.saves.find((x) => x.map).at > 1e12, 'işaret dosyadan değil bizden gelir');
  await assert.rejects(s.maps.remove('Ev'), /DUNYA_YOK/, 'kişinin kendi dünyası buradan silinemez');
  await assert.rejects(s.maps.remove('..'), /DUNYA_YOK/);
  await s.maps.remove('Ev (2)');
  assert.deepEqual([s.trashed, await names(s.saves)], [['Ev (2)'], ['Ev']]);
});

test('kötü ya da değiştirilmiş harita dosyası iz bırakmaz', async (t) => {
  const s = await setup();
  t.after(() => s.hand.stop());
  await s.hand.start('harita');
  const f = await s.drop('kotu.zip', [['K/level.dat', level('Kötü')], ['K/../../kacak.txt', 'x']]).catch(() => undefined);
  if (f) await assert.rejects(s.hand.add(f.key), /HARITA_BOZUK/);
  const g = await s.drop('degisen.zip', [['K/level.dat', level('Değişen')]]);
  await fs.appendFile(path.join(s.base, 'inen', 'degisen.zip'), 'fazla');
  await assert.rejects(s.hand.add(g.key), /ELLE_YOK/);
  assert.deepEqual(await names(s.saves), ['Ev']);
  assert.ok(!(await names(s.mc)).some((n) => n.startsWith('.nearlan')), 'yarım klasör kalmaz');
  await fs.mkdir(path.join(s.mc, '.nearlan-harita-yarim'));
  await s.maps.load();
  assert.ok(!(await names(s.mc)).includes('.nearlan-harita-yarim'), 'yarıda kalan açılışta temizlenir');
});

test('shader ve doku paketleri elle eklenir, iki kez eklenmez, kaldırılır', async (t) => {
  const s = await setup(), body = [['shaders/a.fsh', 'x']];
  t.after(() => s.hand.stop());
  await s.hand.start('shader');
  const f = await s.drop('Işık.zip', body);
  await s.hand.add(f.key);
  assert.deepEqual(await names(path.join(s.mc, 'shaderpacks')), ['Işık.zip']);
  assert.deepEqual(s.looks.view().hand, [{ kind: 'shader', title: 'Işık', file: 'Işık.zip' }]);
  const again = await s.drop('Işık (1).zip', body);
  assert.equal(again.why, 'twin');
  await assert.rejects(s.hand.add(again.key), /GORUNUM_VAR/);
  s.hand.skip(again.key);
  const d = await s.drop('taş.zip', [['pack.mcmeta', '{}'], ['assets/a.png', 'x']]);
  await s.hand.add(d.key);
  assert.deepEqual(await names(path.join(s.mc, 'resourcepacks')), ['taş.zip']);
  const later = new LookManager({ dataDir: s.dataDir, mods: s.mods });
  await later.load();
  assert.equal(later.view().hand.length, 2, 'yeniden açılınca da bilinir');
  await s.looks.removeFile('shader', 'Işık.zip');
  assert.deepEqual([await names(path.join(s.mc, 'shaderpacks')), s.looks.view().hand.length], [[], 1]);
});

test('CurseForge mod paketi: bulunanlar kurulur, eksikler listelenir, eklenince listeden düşer', async (t) => {
  const s = await setup();
  t.after(() => s.hand.stop());
  await s.hand.start('paket');
  const list = [link('mc-mods', 'jade', 'Jade 🔍'), link('mc-mods', 'ulak', 'Ulak [Fabric]'), link('mc-mods', 'farkli', 'Olmayan Mod'), link('shaders', 'isik', 'Işık')].join('\n');
  const f = await s.drop('paket.zip', [['manifest.json', manifest()], ['modlist.html', list], ['overrides/config/jade.json', '{"a":1}'], ['overrides/kur.exe', 'x'], ['overrides/../../kacak.txt', 'x']].slice(0, 4));
  assert.deepEqual([f.what, f.title, f.count], ['paket', 'Hafta Sonu', 3]);
  const it = s.hand.found.find((x) => x.key === f.key);
  s.net.busy = 2; // Modrinth "yavaşla" derse beklenip sürdürülür
  const p = await s.packs.look(it);
  assert.deepEqual([p.count, p.total, p.rest, p.files, p.mc, p.type, p.project], [2, 4, ['Olmayan Mod', 'Işık'], 1, '1.21.1', 'fabric', null]);
  assert.deepEqual(await names(path.join(s.mc, 'mods')), [], 'bakmak bir şey kurmaz');
  await s.packs.install(it);
  assert.deepEqual(await names(path.join(s.mc, 'mods')), ['jade.jar', 'kitap.jar', 'ulak-yeni.jar'], 'gereken kitaplık da gelir');
  assert.equal(await fs.readFile(path.join(s.mc, 'config', 'jade.json'), 'utf8'), '{"a":1}');
  assert.ok(!(await names(s.mc)).includes('kur.exe'));
  const M = s.mods.view();
  assert.deepEqual([M.pack.title, M.pack.project, M.pack.rest.map((r) => r.slug)], ['Hafta Sonu', null, ['farkli', 'isik']]);
  s.mods.state.hand.push({ file: 'o.jar', id: 'olmayan', title: 'Olmayan Mod', on: true });
  assert.deepEqual(s.mods.view().pack.rest.map((r) => r.slug), ['isik']);
  s.mods.state.hand.pop();
  await s.mods.dropRest();
  assert.deepEqual(s.mods.view().pack.rest, []);
  await s.mods.removePack();
  assert.deepEqual([await names(path.join(s.mc, 'mods')), s.mods.view().pack], [[], null]);
});

test('listesi olmayan ya da yükleyicisi desteklenmeyen paket açıkça reddedilir', async (t) => {
  const s = await setup();
  t.after(() => s.hand.stop());
  await s.hand.start('paket');
  const a = await s.drop('a.zip', [['manifest.json', manifest()]]), b = await s.drop('b.zip', [['manifest.json', manifest({ minecraft: { version: '1.21.1', modLoaders: [{ id: 'quilt-0.20' }] } })]]), get = (f) => s.hand.found.find((x) => x.key === f.key);
  await assert.rejects(s.packs.look(get(a)), /PAKET_LISTESIZ/);
  await assert.rejects(s.packs.look(get(b)), /PAKET_YUKLEYICI/);
  await assert.rejects(s.hand.add(a.key), /ELLE_YOK/, 'paket içine bakılmadan eklenemez');
});
