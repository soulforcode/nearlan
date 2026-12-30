// CurseForge'un kendi uygulamasıyla kurulmuş paketi alma ve modları topluca kaldırma. Klasörler geçici, Modrinth sahtedir.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { CurseApp, readInstance } from '../src/core/curse-app.js';
import { ModManager } from '../src/core/mods.js';
import { overridePath } from '../src/core/modpack.js';
import { makeZip, tmp } from './helpers.js';

const sum = (b) => createHash('sha512').update(b).digest('hex'), names = async (d) => (await fs.readdir(d).catch(() => [])).toSorted();
const jar = (id) => makeZip([['fabric.mod.json', JSON.stringify({ id, name: id })]]);
const info = (o = {}) => ({ name: 'Ölü Şehir', gameVersion: '1.21.1', baseModLoader: { name: 'fabric-0.16.10-1.21.1', minecraftVersion: '1.21.1' }, manifest: { version: '5.1' }, installedAddons: ['jade.jar', 'kitap.jar', 'ozel.jar'].map((n) => ({ installedFile: { fileNameOnDisk: n } })), ...o });

async function setup() {
  const base = await tmp('uygulama'), mc = path.join(base, '.minecraft'), root = path.join(base, 'Instances'), pack = path.join(root, 'Olu Sehir'), net = { down: [] };
  await fs.mkdir(path.join(mc, 'versions', '1.21.1'), { recursive: true });
  await fs.writeFile(path.join(mc, 'versions', '1.21.1', '1.21.1.json'), '{}');
  await fs.writeFile(path.join(mc, 'launcher_profiles.json'), JSON.stringify({ version: 3, profiles: {} }));
  const put = async (rel, body) => { const f = path.join(pack, ...rel.split('/')); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, body); };
  await put('minecraftinstance.json', JSON.stringify(info()));
  const bodies = { 'jade.jar': jar('jade'), 'kitap.jar': jar('kitap'), 'ozel.jar': jar('ozel') };
  for (const [n, b] of Object.entries(bodies)) await put('mods/' + n, b);
  await put('config/jade.json', '{"a":1}');
  await put('tacz/silah/pack.json', '{}');
  await put('tacz/silah/kur.exe', 'x');
  await put('logs/latest.log', 'gizli');
  await put('saves/Ev/level.dat', 'x');
  await put('options.txt', 'x');
  const version = (id, n, needs = []) => ({ id: ('v' + id).slice(0, 8), project_id: id, name: n, version_number: '1', loaders: ['fabric'], game_versions: ['1.21.1'], dependencies: needs.map((x) => ({ dependency_type: 'required', project_id: x })), files: [{ filename: 'baska-ad.jar', url: 'https://cdn.modrinth.com/' + id, size: bodies[n].length, hashes: { sha512: sum(bodies[n]) } }] });
  const vs = [version('JADE0000', 'jade.jar', ['LIBS0000']), version('LIBS0000', 'kitap.jar')];
  const fetcher = async (url, o) => {
    const p = new URL(url).pathname, m = p.match(/loader\/([\d.]+)(?:\/([\d.]+)\/profile)?/);
    if (p === '/v2/tag/game_version') return [{ version: '1.21.1', version_type: 'release', date: '2025-01-01' }];
    if (p === '/v2/projects') return [{ id: 'JADE0000', title: 'Jade' }, { id: 'LIBS0000', title: 'Kitaplık' }];
    if (p === '/v2/version_files') return Object.fromEntries(vs.filter((v) => o.body.hashes.includes(v.files[0].hashes.sha512)).map((v) => [v.files[0].hashes.sha512, v]));
    if (m?.[2]) return { id: `fabric-loader-${m[2]}-${m[1]}`, inheritsFrom: m[1], mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient', libraries: [{ name: 'a:b:1', url: 'https://maven.fabricmc.net/' }] };
    if (m) return [{ loader: { version: '0.20.1', stable: true } }];
    throw new Error('beklenmeyen ' + url);
  };
  const mods = new ModManager({ dataDir: path.join(base, 'veri'), defaultDir: mc, fetcher, download: async ({ dest, sha512, url }) => { const b = await fs.readFile(dest).catch(() => null); if (!b || sum(b) !== sha512) { net.down.push(url); await fs.writeFile(dest, Object.values(bodies).find((x) => sum(x) === sha512)); } return dest; } });
  await mods.load();
  await mods.open();
  return { base, mc, root, pack, put, net, mods, app: new CurseApp({ mods, roots: [root] }), at: (...x) => path.join(mc, ...x) };
}

test('paket bilgisi güvenilmez sayılır', () => {
  assert.deepEqual([readInstance(null), readInstance({}), readInstance({ name: 'x' })], [null, null, null]);
  const of = (name, mc = '1.20.1') => { const r = readInstance({ name: 'a', gameVersion: mc, baseModLoader: { name } }); return [r.type, r.loader, r.mc]; };
  assert.deepEqual(of('forge-47.4.0'), ['forge', '47.4.0', '1.20.1']);
  assert.deepEqual(of('fabric-0.16.10-1.20.1'), ['fabric', '0.16.10', '1.20.1']);
  assert.deepEqual(of('quilt-0.2'), [null, null, '1.20.1']);
  assert.deepEqual(of('forge-../../x', '../1'), ['forge', null, null]);
  assert.deepEqual(readInstance(info({ installedAddons: [{ installedFile: { fileNameOnDisk: '../../kotu.jar' } }, null, { installedFile: { fileNameOnDisk: 'a.jar' } }] })).files, ['a.jar']);
  assert.equal(overridePath('overrides/tacz/silah/pack.json'), 'tacz/silah/pack.json');
  assert.equal(overridePath('overrides/tacz/silah/kur.exe'), null);
});

test('CurseForge uygulamasındaki paket modları ve ayarlarıyla alınır, kaynağına dokunulmaz', async () => {
  const s = await setup(), [x] = await s.app.list();
  assert.deepEqual([x.title, x.number, x.mc, x.type, x.count, x.missing], ['Ölü Şehir', '5.1', '1.21.1', 'fabric', 3, 0]);
  const p = await s.app.look(x.key);
  assert.deepEqual([p.total, p.files, p.rest, p.cf, p.app], [3, 2, [], x.key, true]);
  assert.deepEqual(await names(s.at('mods')), [], 'bakmak bir şey kurmaz');
  await s.app.install(x.key);
  assert.deepEqual(await names(s.at('mods')), ['jade.jar', 'kitap.jar', 'ozel.jar']);
  assert.deepEqual(s.net.down, [], 'dosyası olan mod yeniden inmez');
  assert.deepEqual([await fs.readFile(s.at('config', 'jade.json'), 'utf8'), await names(s.at('tacz', 'silah'))], ['{"a":1}', ['pack.json']]);
  assert.deepEqual([(await names(s.mc)).includes('logs'), (await names(s.mc)).includes('saves'), (await names(s.mc)).includes('options.txt')], [false, false, false]);
  const M = s.mods.view();
  assert.deepEqual([M.pack.title, M.pack.version === p.version, M.pack.rest, M.loader, M.extra, M.mods.map((m) => [m.title, m.auto])], ['Ölü Şehir', true, [], '0.16.10', ['ozel.jar'], [['Jade', false], ['Kitaplık', true]]]);
  assert.ok(s.mods.state.mods.every((m) => !('src' in m)), 'kaynak yolu kaydedilmez');
  assert.deepEqual(s.mods.share().other, ['ozel.jar']);
  assert.deepEqual(await names(path.join(s.pack, 'mods')), ['jade.jar', 'kitap.jar', 'ozel.jar']);
  await s.mods.removePack();
  assert.deepEqual([await names(s.at('mods')), await names(s.at('config')), s.mods.view().pack], [[], [], null]);
});

test('yarım inmiş, boş ve bulunamayan paket açıkça söylenir', async () => {
  const s = await setup();
  await fs.rm(path.join(s.pack, 'mods', 'ozel.jar'));
  assert.deepEqual((await s.app.list()).map((x) => [x.count, x.missing]), [[2, 1]]);
  await fs.rm(path.join(s.pack, 'mods'), { recursive: true });
  const [x] = await s.app.list();
  await assert.rejects(s.app.look(x.key), /CF_BOS/);
  await assert.rejects(s.app.look('app-yok'), /CF_KLASOR_YOK/);
  await assert.rejects(s.app.pick(s.mc), /CF_KLASOR_YOK/);
  const other = new CurseApp({ mods: s.mods, roots: [path.join(s.base, 'yok')] });
  assert.deepEqual(await other.list(), []);
  await other.pick(s.base); // Instances'ın üstü gösterildi
  assert.equal((await other.list()).length, 1);
});

test('yarım kalan indirme açılışta silinir, başka dosyaya dokunulmaz', async () => {
  const { mods, at } = await setup();
  await fs.mkdir(at('mods'), { recursive: true });
  for (const n of ['a.jar.2afaebf5.parca', 'kendi.jar', 'not.parca', 'b.jar.yedek.parca']) await fs.writeFile(at('mods', n), 'x');
  await mods.load();
  assert.deepEqual(await names(at('mods')), ['b.jar.yedek.parca', 'kendi.jar', 'not.parca']);
});

test('hiçbiri Modrinth\'te olmayan paket de kurulur', async () => {
  const s = await setup();
  for (const n of ['jade.jar', 'kitap.jar']) await fs.rm(path.join(s.pack, 'mods', n));
  const [x] = await s.app.list();
  await s.app.install(x.key);
  assert.deepEqual([await names(s.at('mods')), s.mods.view().pack.title, s.mods.view().loader], [['ozel.jar'], 'Ölü Şehir', '0.16.10']);
});

test('seçilen modlar tek işte kalkar, başkasının istediği kalır', async () => {
  const s = await setup(), [x] = await s.app.list();
  await s.app.install(x.key);
  for (const m of s.mods.state.mods) m.auto = false;
  assert.deepEqual(await s.mods.removeMany({ projects: ['LIBS0000'] }), { gone: 0, kept: ['Kitaplık'] });
  assert.deepEqual(await names(s.at('mods')), ['jade.jar', 'kitap.jar', 'ozel.jar']);
  const body = jar('elle');
  await fs.writeFile(s.at('mods', 'elle.jar'), body);
  s.mods.state.hand = [{ file: 'elle.jar', sha512: sum(body), id: 'elle', title: 'Elle', number: '1', types: ['fabric'], ranges: {} }, { file: 'dursun.jar', sha512: 'a'.repeat(128), id: 'dursun', title: 'Dursun', number: '1', types: ['fabric'], ranges: {} }];
  await fs.writeFile(s.at('mods', 'yabanci.jar'), 'y');
  assert.deepEqual(await s.mods.removeMany({ projects: ['JADE0000', 'LIBS0000'], files: ['elle.jar', '../kotu.jar'] }), { gone: 3, kept: [] });
  assert.deepEqual([await names(s.at('mods')), await names(s.at('config')), s.mods.view().pack, s.mods.state.hand.map((h) => h.id)], [['yabanci.jar'], [], null, ['dursun']], 'paket bütünüyle kalkar, seçilmeyen ve yabancı dosya durur');
});
