// CurseForge'dan elle indirilen modlar: dosyayı okuma, İndirilenler'i bekleme, ekleme ve sürüm değişince kapatma.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { HandMods } from '../src/core/hand-mods.js';
import { allows, cameFrom, isCurse, misfit, readModFile } from '../src/core/mod-file.js';
import { searchName } from '../src/core/mod-text.js';
import { ModManager } from '../src/core/mods.js';
import { makeZip, tmp } from './helpers.js';

const fabric = (id, mc, o = {}) => makeZip([['fabric.mod.json', JSON.stringify({ schemaVersion: 1, id, name: o.name ?? id.toUpperCase(), version: o.version ?? '1.0', depends: { fabricloader: '*', ...(mc ? { minecraft: mc } : {}), ...(o.needs ?? {}) } })]]);
const forge = (id, range, o = {}) => makeZip([[o.neo ? 'META-INF/neoforge.mods.toml' : 'META-INF/mods.toml', `modLoader="javafml"\n[[mods]]\n  modId = "${id}" # ad\n  version="\${file.jarVersion}"\n  displayName='${o.name ?? id}'\n  description='''\n[[mods]]\nmodId="tuzak"\n'''\n[[dependencies.${id}]]\n modId="minecraft"\n mandatory=true\n versionRange="${range}"\n${(o.needs ?? []).map((n) => `[[dependencies.${id}]]\nmodId="${n}"\n${o.neo ? 'type="required"' : 'mandatory=true'}\nversionRange="*"\n`).join('')}[[dependencies.${id}]]\nmodId="istege"\n${o.neo ? 'type="optional"' : 'mandatory=false'}\n`], ['META-INF/MANIFEST.MF', 'Manifest-Version: 1.0\r\nImplementation-Version: 7.5\r\n']]);

test('sürüm aralıkları: Fabric ve Forge yazımı', () => {
  const f = (any, mc) => allows({ kind: 'fabric', any: [any].flat() }, mc), m = (x, mc) => allows({ kind: 'maven', any: [x] }, mc);
  for (const [r, mc, want] of [['>=1.21 <1.21.2', '1.21.1', true], ['>=1.21 <1.21.2', '1.21.2', false], ['~1.21.1', '1.21.4', true], ['~1.21.1', '1.21', false], ['~1.21', '1.22', false], ['1.21.x', '1.21.11', true], ['1.21.x', '1.20.1', false], ['^1.20', '1.21', true], ['1.21', '1.21', true], ['1.21', '1.21.1', false], ['*', '26.4.1', true], ['>=1.21-', '1.21', true], ['>=26.1', '1.21.1', false], [['1.20.1', '1.21.1'], '1.21.1', true], [['1.20.1', '1.21.1'], '1.21', false], ['24w14a', '1.21', null]]) assert.equal(f(r, mc), want, `${r} ${mc}`);
  for (const [r, mc, want] of [['[1.21,1.22)', '1.21.1', true], ['[1.21,1.22)', '1.22', false], ['[1.21.1]', '1.21.1', true], ['[1.21.1]', '1.21', false], ['[1.20.1,)', '1.21', true], ['(,1.20]', '1.21', false], ['[1.20,1.20.1],[1.21.1]', '1.21.1', true], ['[1.20,1.20.1],[1.21.1]', '1.21', false], ['1.21', '1.21.4', true], ['${mc}', '1.21', null]]) assert.equal(m(r, mc), want, `${r} ${mc}`);
  assert.equal(allows(null, '1.21'), null);
});

test('dosyadan yükleyici, ad, sürüm ve gereken modlar okunur', async () => {
  const d = await tmp('elle'), put = async (n, b) => { await fs.writeFile(path.join(d, n), b); return readModFile(path.join(d, n)); };
  const a = await put('a.jar', fabric('jade', '>=1.21', { needs: { geckolib: '*', java: '>=21' } }));
  assert.deepEqual([a.id, a.title, a.number, a.types, a.needs.fabric], ['jade', 'JADE', '1.0', ['fabric'], ['geckolib']]);
  const b = await put('b.jar', forge('ulak', '[1.21.1,1.22)', { name: 'Ulak <b>', needs: ['forge', 'curios'] }));
  assert.deepEqual([b.id, b.title, b.number, b.types, b.needs.forge], ['ulak', 'Ulak  b', '7.5', ['forge'], ['curios']]);
  const c = await put('c.jar', forge('yeni', '[1.21.1]', { neo: true, needs: ['neoforge'] }));
  assert.deepEqual([c.types, misfit(c, '1.21.1', 'neoforge'), misfit(c, '1.21.1', 'forge'), misfit(c, '1.21.4', 'neoforge')], [['neoforge'], null, 'loader', 'mc']);
  assert.deepEqual((await put('d.jar', forge('eski', '[1.20.4]', { needs: ['neoforge'] }))).types, ['neoforge'], 'NeoForge 1.20.4 eski dosya adını kullanır');
  assert.equal(misfit(await put('e.jar', forge('ortak', '[1.20.1]')), '1.20.1', 'neoforge'), null);
  assert.equal(await put('f.jar', makeZip([['icerik.txt', 'x']])), null, 'mod değil');
  await assert.rejects(put('g.jar', Buffer.from('yarım')), /ZIP_BOZUK/);
  const h = await put('h.jar', makeZip([['fabric.mod.json', JSON.stringify({ id: 'cok', version: '1', depends: { fabric: '*', 'fabric-networking-api-v1': '*', 'cloth-config': '*', 'fabric-language-kotlin': '*' } })], ['META-INF/jars/cloth-config-fabric-15.0.jar', 'x']]));
  assert.deepEqual(h.needs.fabric, ['fabric-api', 'fabric-language-kotlin'], 'içinde gelenler istenmez, Fabric API bir kez istenir');
  assert.deepEqual(['Jade-1.21.1-Forge-15.10.jar', 'create_1.21.1-6.0.jar', 'the-one-probe-forge-1.2.jar', 'Xaeros_Minimap_25.jar', 'OptiFine.jar'].map(searchName), ['Jade', 'create', 'the one probe', 'Xaeros Minimap', 'OptiFine']);
});

test('nereden indiği Windows işaretinden okunur', { skip: process.platform !== 'win32' }, async () => {
  const f = path.join(await tmp('elle'), 'a.jar');
  await fs.writeFile(f, 'x');
  assert.equal(await cameFrom(f), null);
  await fs.writeFile(`${f}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\nReferrerUrl=https://www.curseforge.com/\r\nHostUrl=https://mediafilez.forgecdn.net/files/1/2/a.jar\r\n');
  assert.equal(isCurse(await cameFrom(f)), true);
  await fs.writeFile(`${f}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=https://curseforge.com.kotu.example/a.jar\r\n');
  assert.deepEqual([await cameFrom(f), isCurse(await cameFrom(f))], ['curseforge.com.kotu.example', false]);
});

/** Sahte Modrinth: yalnızca Fabric yükleyicisini ve sürümleri bilir. */
async function setup({ known = {}, broken = null } = {}) {
  const base = await tmp('elle'), mc = path.join(base, '.minecraft'), down = path.join(base, 'inen'), net = { broken };
  for (const v of ['1.21.1', '1.21.4']) { await fs.mkdir(path.join(mc, 'versions', v), { recursive: true }); await fs.writeFile(path.join(mc, 'versions', v, `${v}.json`), '{}'); }
  await fs.mkdir(down);
  await fs.writeFile(path.join(mc, 'launcher_profiles.json'), JSON.stringify({ version: 3, profiles: {} }));
  const fetcher = async (url, o = {}) => {
    const p = new URL(url).pathname;
    if (p === '/v2/tag/game_version') return ['1.21.4', '1.21.1'].map((version) => ({ version, version_type: 'release', date: '2025-01-01' }));
    if (p === '/v2/version_files') return Object.fromEntries(o.body.hashes.filter((h) => known[h]).map((h) => [h, known[h]]));
    if (p === '/v2/projects') return JSON.parse(new URL(url).searchParams.get('ids')).map((id) => ({ id, title: 'Bilinen' }));
    const m = p.match(/loader\/([\d.]+)(?:\/([\d.]+)\/profile)?/);
    if (net.broken) throw new Error('MOD_BAGLANTI');
    if (m?.[2]) return { id: `fabric-loader-${m[2]}-${m[1]}`, inheritsFrom: m[1], mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient', libraries: [{ name: 'a:b:1', url: 'https://maven.fabricmc.net/' }] };
    if (m) return [{ loader: { version: '0.20.1', stable: true } }];
    throw new Error('beklenmeyen ' + url);
  };
  const mods = new ModManager({ dataDir: path.join(base, 'veri'), defaultDir: mc, fetcher, download: async () => {} });
  await mods.load();
  await mods.open();
  mods.state.mc = '1.21.1';
  const hand = new HandMods({ mods, downloads: () => down, every: 1e6, origin: async () => 'www.curseforge.com' });
  const names = async () => (await fs.readdir(path.join(mc, 'mods')).catch(() => [])).sort();
  return { mods, hand, down, names, mc, net, fetcher, base, drop: (n, b) => fs.writeFile(path.join(down, n), b), scan: async () => { await hand.poll(); await hand.poll(); } };
}

test('yalnızca tuşa basıldıktan sonra tamamen inen yeni mod bulunur', async (t) => {
  const { hand, down, names, drop, scan } = await setup();
  t.after(() => hand.stop());
  await drop('eski.jar', fabric('eski', '1.21.1'));
  await hand.start();
  await scan();
  assert.equal(hand.view().found.length, 0, 'eski dosyaya bakılmaz');
  const body = fabric('jade', '~1.21.1');
  await drop('jade.jar', body.subarray(0, 40));
  await scan();
  await drop('fire.jar', ''); await drop('fire.jar.part', 'x'); await drop('not.txt', 'x'); await drop('baska.jar', makeZip([['a.txt', 'x']]));
  await scan();
  assert.equal(hand.view().found.length, 0, 'yarım ve mod olmayan dosyalar gösterilmez');
  await drop('jade.jar', body);
  let told = 0;
  hand.on('found', () => told++);
  await hand.poll();
  assert.equal(told, 0, 'boyu değişirken beklenir');
  await scan();
  const [f] = hand.view().found;
  assert.deepEqual([f.title, f.why, f.curse, told], ['JADE', null, true, 1]);
  assert.deepEqual(await names(), [], 'sormadan kurulmaz');
  await hand.add(f.key);
  assert.deepEqual(await names(), ['jade.jar']);
  assert.equal(hand.view().found.length, 0);
  assert.ok((await fs.readdir(down)).includes('jade.jar'), 'indirilen dosya yerinde kalır');
  hand.until = 1;
  await hand.poll();
  assert.equal(hand.view().waiting, false, 'süresi dolunca bakmayı bırakır');
});

test('ekleme: yükleyici kurulur, sürüm değişince kapanır, geri dönünce açılır, kaldırılır', async () => {
  const { mods, hand, down, names, drop, mc, fetcher, base } = await setup();
  await drop('jade (1).jar', fabric('jade', '1.21.1', { needs: { geckolib: '*' } }));
  await hand.pick(path.join(down, 'jade (1).jar'));
  assert.deepEqual(hand.view().found[0].needs, ['geckolib']);
  await hand.add(hand.view().found[0].key);
  assert.deepEqual(await names(), ['jade.jar']);
  assert.equal(JSON.parse(await fs.readFile(path.join(mc, 'launcher_profiles.json'), 'utf8')).profiles.nearlan.lastVersionId, 'fabric-loader-0.20.1-1.21.1');
  assert.deepEqual(mods.view().hand, [{ safe: null, file: 'jade.jar', title: 'JADE', number: '1.0', on: true, paused: false }]);
  assert.deepEqual(mods.view().foreign, []);
  await mods.setVersion('1.21.4');
  assert.deepEqual([await names(), mods.view().hand[0].on], [['jade.jar.kapali'], false]);
  await mods.setVersion('1.21.1');
  assert.deepEqual(await names(), ['jade.jar']);
  await mods.disableFile('jade.jar');
  await mods.setVersion('1.21.1');
  assert.deepEqual([await names(), mods.view().hand[0].paused], [['jade.jar.kapali'], true], 'çöktüğü için kapatılan kendiliğinden açılmaz');
  await mods.enableFile('jade.jar');
  const again = new ModManager({ dataDir: path.join(base, 'veri'), defaultDir: mc, fetcher, download: async () => {} });
  await again.load();
  assert.equal(again.view().hand[0].on, true, 'yeniden açılınca hatırlanır');
  await mods.removeFile('jade.jar');
  assert.deepEqual([await names(), mods.view().hand], [[], []]);
  await assert.rejects(hand.pick(path.join(down, 'yok.jar')), /ELLE_MOD_DEGIL/);
});

test('uymayan, kurulu olan ve değişen dosya eklenmez; yeni sürüm eskisinin yerine geçer', async () => {
  const { mods, hand, down, names, drop, net } = await setup(), pick = async (n, b) => { await drop(n, b); await hand.pick(path.join(down, n)); return hand.view().found[0]; };
  const wrong = await pick('ulak.jar', forge('ulak', '[1.21.1]'));
  assert.equal(wrong.why, 'loader');
  await assert.rejects(hand.add(wrong.key, true), /ELLE_UYMAZ/);
  const other = await pick('uzak.jar', fabric('uzak', '1.21.4'));
  await assert.rejects(hand.add(other.key), /ELLE_UYMAZ/);
  await hand.add(other.key, true);
  assert.deepEqual([await names(), mods.view().hand[0].on], [['uzak.jar'], true], 'yine de ekle denirse açık kalır');
  const first = await pick('jade.jar', fabric('jade', '1.21.1'));
  await drop('jade.jar', fabric('kotu', '1.21.1'));
  await assert.rejects(hand.add(first.key), /HASH_UYUSMADI/);
  assert.deepEqual(await names(), ['uzak.jar'], 'sorulduktan sonra değişen dosya kurulmaz, artık kalmaz');
  await hand.add((await pick('jade.jar', fabric('jade', '1.21.1'))).key);
  assert.equal((await pick('jade.jar', fabric('jade', '1.21.1'))).why, 'twin');
  await assert.rejects(hand.add(hand.view().found[0].key), /ELLE_VAR/);
  // Ekleme yarım kalırsa eski sürüm geri gelir.
  const next = await pick('jade-2.jar', fabric('jade', '1.21.1', { version: '2.0' }));
  assert.equal(next.why, null);
  mods.state.loader = null; net.broken = true;
  await assert.rejects(hand.add(next.key), /MOD_BAGLANTI/);
  assert.deepEqual([await names(), mods.view().hand.map((h) => h.number)], [['jade.jar', 'uzak.jar'], ['1.0', '1.0']]);
  net.broken = null;
  await hand.add(next.key);
  assert.deepEqual([await names(), mods.view().hand.map((h) => h.number)], [['jade-2.jar', 'uzak.jar'], ['1.0', '2.0']]);
  // Klasöre elle konmuş aynı mod da iki kez yüklenmez.
  await fs.writeFile(path.join(mods.modsDir, 'baska-ad.jar'), fabric('harita', '1.21.1'));
  assert.equal((await pick('harita.jar', fabric('harita', '1.21.1', { version: '3' }))).why, 'twin');
});

test("Modrinth'te de olan dosya her zamanki listeye girer, olmayanın adı odaya yazılır", async () => {
  const { createHash } = await import('node:crypto'), body = fabric('bilinen', '1.21.1'), sha512 = createHash('sha512').update(body).digest('hex');
  const v = { id: 'vvvvvvvv', project_id: 'pppppppp', name: 'x', version_number: '5', loaders: ['fabric'], game_versions: ['1.21.1'], dependencies: [], files: [{ primary: true, filename: 'b.jar', url: 'https://cdn.modrinth.com/b.jar', size: body.length, hashes: { sha512 } }] };
  const { mods, hand, down, names, drop } = await setup({ known: { [sha512]: v } });
  await drop('bilinen.jar', body);
  await hand.pick(path.join(down, 'bilinen.jar'));
  await hand.add(hand.view().found[0].key);
  assert.deepEqual([mods.state.mods.map((m) => [m.project, m.title, m.auto]), mods.view().hand, await names()], [[['pppppppp', 'Bilinen', false]], [], ['bilinen.jar']]);
  await drop('ozel.jar', fabric('ozel', '1.21.1'));
  await hand.pick(path.join(down, 'ozel.jar'));
  await hand.add(hand.view().found[0].key);
  assert.deepEqual(mods.share().other, ['ozel.jar']);
  await mods.remove('pppppppp');
  assert.deepEqual([await names(), mods.view().hand.length], [['ozel.jar'], 1]);
});

test('sunucuyu açan kişinin elle eklediği mod sunucuya da konur, listede yazmayan konmaz', async () => {
  const { McServer } = await import('../src/core/mc-server.js'), { hand, mods, down, drop, base } = await setup();
  for (const n of ['esya', 'gizli']) { await drop(`${n}.jar`, fabric(n, '1.21.1')); await hand.pick(path.join(down, `${n}.jar`)); await hand.add(hand.view().found[0].key); }
  const dir = path.join(base, 'sunucu'), self = { readFixes: async () => new Set(), mods: { state: mods.state, handOn: mods.handOn, modsDir: mods.modsDir, key: () => null, lookup: async () => ({ mods: [] }) }, skip: new Set() };
  const n = await McServer.prototype.placeMods.call(self, dir, { mc: '1.21.1', loader: '0.20.1', mods: [], other: ['esya.jar', 'yok.jar'] }, () => {});
  assert.deepEqual([n, await fs.readdir(path.join(dir, 'mods')), self.left], [1, ['esya.jar'], ['yok.jar']]);
});
