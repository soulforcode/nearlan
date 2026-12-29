// Minecraft modları: sahte Modrinth/Fabric ve geçici bir Minecraft klasörüyle.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ModManager, prune, safeJar } from '../src/core/mods.js';
import { cleanShare, isLoaderVersion, joinLoader, shareKey, splitLoader } from '../src/core/mod-list.js';
import { LoaderInstaller, findJava, loaderVersions, neoMc, versionId } from '../src/core/mod-loaders.js';
import { fakeHub, makePlayer, tmp, until } from './helpers.js';

const sha = (s) => createHash('sha512').update(s).digest('hex');
const id = (n) => n.padEnd(8, '0');
/** Mod kataloğu: ad -> { sürümler: { mc: [sürüm, gereken] } } */
function catalog() {
  const versions = [];
  const add = (p, mc, no, needs = [], o = {}) => {
    const body = `${p}-${no}-${mc}`;
    versions.push({ body, id: id(`v${p}${no}${mc.replace(/\W/g, '')}`).slice(0, 8), project_id: id(p), name: p, version_number: String(no), version_type: 'release', loaders: o.loaders ?? ['fabric'], game_versions: [mc],
      dependencies: needs.map((n) => ({ dependency_type: 'required', project_id: id(n) })),
      files: [{ primary: true, filename: `${p}-${no}.jar`, url: `https://cdn.modrinth.com/${body}`, size: body.length, hashes: { sha512: sha(body) }, ...o }] });
    return versions.at(-1);
  };
  add('api', '26.4.1', 1); add('api', '26.3', 1);
  add('harita', '26.4.1', 2, ['api']); add('harita', '26.3', 1, ['api']);
  add('isik', '26.4.1', 3);
  add('ses', '26.4.1', 1, ['yokmod']);
  add('harita', '26.4.1', 9, ['api'], { loaders: ['forge', 'neoforge'] }); add('api', '26.4.1', 9, [], { loaders: ['forge', 'neoforge'] });
  const calls = [];
  const fetcher = async (url, o = {}) => {
    const u = new URL(url), p = u.pathname, q = (k) => JSON.parse(u.searchParams.get(k));
    calls.push(p);
    if (p === '/v2/tag/game_version') return ['26.4.1', '26.3', '26.5-snapshot-1'].map((version) => ({ version, version_type: version.includes('-') ? 'snapshot' : 'release', date: '2026-01-01' }));
    if (p.endsWith('/version')) { const pr = p.split('/')[3]; return versions.filter((v) => v.project_id === pr && v.loaders.includes(q('loaders')[0]) && v.game_versions.includes(q('game_versions')[0])); }
    if (p === '/v2/projects') return q('ids').map((i) => ({ id: i, title: i.replace(/0+$/, '').toUpperCase(), description: `${i} açıklaması`, icon_url: `https://cdn.modrinth.com/${i}.png` }));
    if (p === '/v2/versions') return versions.filter((v) => q('ids').includes(v.id));
    if (p === '/v2/version_files') return Object.fromEntries(versions.filter((v) => o.body.hashes.includes(v.files[0].hashes.sha512)).map((v) => [v.files[0].hashes.sha512, v]));
    if (p.endsWith('/promotions_slim.json')) return { promos: { '26.4.1-latest': '68.0.1', '26.4.1-recommended': '68.0.0', '1.12.2-latest': '14.23.5.2860', '26.3-latest': '../../x' } };
    if (u.host === 'maven.neoforged.net') return { versions: ['26.4.1.2', '26.4.1.10', '26.4.1.11-beta', '26.3.0.1-beta', '26.5.0.0-alpha.1+snapshot-1'] };
    const m = p.match(/loader\/([\d.]+)(?:\/([\d.]+)\/profile)?/);
    if (m?.[2]) return { id: `fabric-loader-${m[2]}-${m[1]}`, inheritsFrom: m[1], mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient', libraries: [{ name: 'a:b:1', url: 'https://maven.fabricmc.net/' }] };
    if (m) return [{ loader: { version: '0.21.0', stable: false } }, { loader: { version: '0.20.1', stable: true } }];
    throw new Error('beklenmeyen ' + url);
  };
  const download = async ({ url, sha512, dest, onProgress }) => {
    const body = versions.find((v) => v.files[0].url === url).body;
    if (sha(body) !== sha512) throw new Error('HASH_UYUSMADI');
    onProgress?.(1);
    await fs.writeFile(dest, body);
  };
  return { versions, add, fetcher, download, calls };
}
async function setup(cat = catalog(), { launcher = true } = {}) {
  const base = await tmp('mod'), mc = path.join(base, '.minecraft');
  await fs.mkdir(path.join(mc, 'versions', '26.4.1'), { recursive: true });
  await fs.writeFile(path.join(mc, 'versions', '26.4.1', '26.4.1.json'), '{}');
  if (launcher) await fs.writeFile(path.join(mc, 'launcher_profiles.json'), JSON.stringify({ version: 6, settings: { a: 1 }, profiles: { benim: { name: 'Benim', lastVersionId: 'latest-release' } } }));
  const m = new ModManager({ dataDir: path.join(base, 'veri'), defaultDir: mc, fetcher: cat.fetcher, download: cat.download });
  await m.load();
  await m.open();
  return { m, mc, cat, base, jars: async () => (await fs.readdir(path.join(mc, 'mods')).catch(() => [])).sort(), profiles: async () => JSON.parse(await fs.readFile(path.join(mc, 'launcher_profiles.json'), 'utf8')) };
}

test('mod: gerektirdiğiyle kurulur, Fabric profili eklenir, diğer profiller korunur', async () => {
  const s = await setup();
  assert.equal(s.m.state.mc, '26.4.1');
  await s.m.add(id('harita'));
  assert.deepEqual(await s.jars(), ['api-1.jar', 'harita-2.jar']);
  assert.deepEqual(s.m.view().mods.map((x) => [x.title, x.auto]), [['HARITA', false], ['API', true]]);
  const p = await s.profiles();
  assert.equal(p.profiles.benim.name, 'Benim');
  assert.deepEqual(p.settings, { a: 1 });
  assert.equal(p.profiles.nearlan.lastVersionId, 'fabric-loader-0.20.1-26.4.1');
  assert.equal(JSON.parse(await fs.readFile(path.join(s.mc, 'versions/fabric-loader-0.20.1-26.4.1/fabric-loader-0.20.1-26.4.1.json'), 'utf8')).inheritsFrom, '26.4.1');
  await assert.rejects(s.m.remove(id('api')), /HARITA/);
  await s.m.remove(id('harita'));
  assert.deepEqual(await s.jars(), [], 'gerektirdiği mod da gider');
});

test('mod: gereken modlar önce sorulur; sorulan ile kurulan aynıdır', async () => {
  const s = await setup();
  const r = await s.m.needs(id('harita'));
  assert.deepEqual([r.project, r.title], [id('harita'), 'HARITA']);
  assert.deepEqual(r.needs.map(({ project, title, icon, text }) => ({ project, title, icon, text })), [{ project: id('api'), title: 'API', icon: `https://cdn.modrinth.com/${id('api')}.png`, text: `${id('api')} açıklaması` }]);
  assert.equal(r.size, 'api-1-26.4.1'.length + 'harita-2-26.4.1'.length);
  assert.deepEqual([await s.jars(), s.m.view().mods, s.m.view().busy], [[], [], null], 'sormak hiçbir şey kurmaz');
  // Sorduktan sonra yeni sürüm çıksa da kişiye gösterilen kurulur.
  s.cat.versions.unshift(s.cat.add('harita', '26.4.1', 3, ['api', 'isik']));
  await s.m.add(id('harita'));
  assert.deepEqual(await s.jars(), ['api-1.jar', 'harita-2.jar']);
  // Başka bir şey gerekmiyorsa ya da gereken zaten kuruluysa sorulacak bir şey yok.
  assert.deepEqual((await s.m.needs(id('isik'))).needs, []);
  await s.m.remove(id('harita'));
  await s.m.add(id('api'));
  assert.deepEqual((await s.m.needs(id('harita'))).needs.map((x) => x.title), ['ISIK'], 'liste değişince yeniden bakılır');
  await assert.rejects(s.m.needs(id('ses')), /YOKMOD/);
  await assert.rejects(s.m.needs('../x'), /MOD_BOZUK/);
});

test('mod: kullanıcının kendi dosyalarına dokunmaz', async () => {
  const s = await setup();
  await fs.mkdir(path.join(s.mc, 'mods'));
  await fs.writeFile(path.join(s.mc, 'mods', 'isik-3.jar'), 'kullanıcının dosyası');
  await fs.writeFile(path.join(s.mc, 'mods', 'ozel.jar'), 'özel');
  await s.m.add(id('isik'));
  await s.m.add(id('harita'));
  assert.deepEqual(await s.jars(), ['api-1.jar', 'harita-2.jar', 'isik-3-nearlan.jar', 'isik-3.jar', 'ozel.jar']);
  assert.deepEqual(s.m.view().foreign.sort(), ['isik-3.jar', 'ozel.jar']);
  await fs.writeFile(path.join(s.mc, 'mods', 'harita-2.jar'), 'kullanıcı değiştirdi');
  await s.m.remove(id('harita'));
  await s.m.remove(id('isik'));
  assert.deepEqual(await s.jars(), ['harita-2.jar', 'isik-3.jar', 'ozel.jar']);
  assert.equal(await fs.readFile(path.join(s.mc, 'mods', 'isik-3.jar'), 'utf8'), 'kullanıcının dosyası');
});

test('mod: sürüm değişince uymayanlar sorulur, onaylanınca bırakılır', async () => {
  const s = await setup();
  await s.m.add(id('harita'));
  await s.m.add(id('isik'));
  assert.deepEqual(await s.m.setVersion('26.3'), { mc: '26.3', missing: ['ISIK'] });
  assert.deepEqual(await s.jars(), ['api-1.jar', 'harita-2.jar', 'isik-3.jar'], 'onaysız değişmez');
  await s.m.setVersion('26.3', { force: true });
  assert.deepEqual(await s.jars(), ['api-1.jar', 'harita-1.jar']);
  assert.equal(await fs.readFile(path.join(s.mc, 'mods', 'api-1.jar'), 'utf8'), 'api-1-26.3');
  assert.equal((await s.profiles()).profiles.nearlan.lastVersionId, 'fabric-loader-0.20.1-26.3', 'bilgisayarda olmayan sürüm de seçilebilir');
  await assert.rejects(s.m.add(id('isik')), /MOD_SURUM_YOK/);
  // Yeniden açılınca aynı liste gelir.
  const again = new ModManager({ dataDir: path.join(s.base, 'veri'), defaultDir: s.mc, fetcher: s.cat.fetcher, download: s.cat.download });
  await again.load();
  assert.equal(again.key(), s.m.key());
  assert.equal(again.view().foreign.length, 0);
});

test('mod: gerektirdiği mod yoksa kurulmaz, yarım kalan indirme klasörü bozmaz', async () => {
  const s = await setup();
  await assert.rejects(s.m.add(id('ses')), /YOKMOD/);
  s.m.download = async () => { throw new Error('INDIRME_BAGLANTI'); };
  await assert.rejects(s.m.add(id('isik')), /INDIRME_BAGLANTI/);
  assert.deepEqual([await s.jars(), s.m.view().mods, s.m.view().busy], [[], [], null]);
  s.m.download = s.cat.download;
  await s.m.add(id('isik'));
  assert.deepEqual(await s.jars(), ['isik-3.jar']);
});

test('mod: güvensiz dosya adı, adres ve profil reddedilir', async () => {
  for (const n of ['../a.jar', 'a\\b.jar', 'C:a.jar', 'a.exe', 'nul.jar', '.jar', 'a.jar\0', '', null]) assert.equal(safeJar(n), false, String(n));
  assert.equal(safeJar('fabric-api-0.170.1+26.4.1.jar'), true);
  const cat = catalog();
  cat.add('kotu', '26.4.1', 1, [], { filename: '../../kotu.jar' });
  cat.add('adres', '26.4.1', 1, [], { url: 'https://ornek.com/a.jar' });
  const s = await setup(cat);
  await assert.rejects(s.m.add(id('kotu')), /MOD_BOZUK/);
  await assert.rejects(s.m.add(id('adres')), /MOD_BOZUK/);
  const real = s.m.fetcher;
  for (const bad of [{ inheritsFrom: '1.0' }, { mainClass: 'kotu.Main' }, { libraries: [{ name: 'x', url: 'https://ornek.com/' }] }, { id: '../x' }]) {
    s.m.fetcher = async (u, o) => (u.endsWith('/profile/json') ? { ...(await real(u, o)), ...bad } : real(u, o));
    await assert.rejects(s.m.add(id('isik')), /FABRIC_YOK/);
  }
  assert.deepEqual(await s.jars(), []);
});

test('mod: Minecraft yoksa ya da başka launcher varsa', async () => {
  const s = await setup(catalog(), { launcher: false });
  await s.m.add(id('isik'));
  assert.ok(await fs.stat(path.join(s.mc, 'versions/fabric-loader-0.20.1-26.4.1')), 'sürüm başka launcherın listesine de girer');
  const bos = await tmp('bos');
  await assert.rejects(s.m.setDir(bos), /MC_YOK/);
  assert.equal(s.m.dir, s.mc);
  const m = new ModManager({ dataDir: path.join(bos, 'veri'), defaultDir: path.join(bos, 'yok'), fetcher: s.cat.fetcher, download: s.cat.download });
  await m.load(); await m.open();
  await assert.rejects(m.add(id('isik')), /MC_YOK/);
  assert.equal(await fs.stat(path.join(bos, 'yok')).catch(() => null), null, 'klasör uydurulmaz');
});

test('mod: klasördeki tanınan modlar listeye alınır, tanınmayanın yalnız adı paylaşılır', async () => {
  const s = await setup();
  await fs.mkdir(path.join(s.mc, 'mods'));
  await fs.writeFile(path.join(s.mc, 'mods', 'indirdigim.jar'), 'harita-2-26.4.1');
  await fs.writeFile(path.join(s.mc, 'mods', 'ozel.jar'), 'özel');
  assert.deepEqual(await s.m.adopt(), { added: 1, other: 1 });
  assert.deepEqual(await s.jars(), ['api-1.jar', 'indirdigim.jar', 'ozel.jar']);
  assert.deepEqual(s.m.share().other, ['ozel.jar']);
  assert.equal(JSON.stringify(s.m.share()).includes('http'), false);
});

test('mod listesi: bozuk paylaşım reddedilir, anahtar sıradan bağımsızdır', () => {
  const ok = { mc: '26.4.1', loader: '0.20.1', mods: [{ project: 'aaaaaaaa', version: 'bbbbbbbb' }, { project: 'cccccccc', version: 'dddddddd' }] };
  assert.equal(shareKey(ok), shareKey({ ...ok, mods: [...ok.mods].reverse() }));
  assert.deepEqual(cleanShare({ ...ok, ekstra: 1, mods: ok.mods.map((m) => ({ ...m, url: 'https://x' })) }), { ...ok, other: [] });
  for (const bad of [null, {}, { ...ok, mc: '../..' }, { ...ok, loader: 'x' }, { ...ok, mods: [] }, { ...ok, mods: [{ project: '../../..', version: 'bbbbbbbb' }] }, { ...ok, mods: [ok.mods[0], ok.mods[0]] }, { ...ok, mods: Array(201).fill(ok.mods[0]) }]) assert.equal(cleanShare(bad), null);
  const a = { project: 'a', auto: false, needs: ['b'] }, b = { project: 'b', auto: true, needs: ['c'] }, c = { project: 'c', auto: true, needs: [] }, d = { project: 'd', auto: true, needs: [] };
  assert.deepEqual(prune([a, b, c, d]).map((m) => m.project), ['a', 'b', 'c']);
});

test('odada mod eşitleme: paylaş, gör, onayla, aynı ol', async () => {
  const cat = catalog(), one = await setup(cat), two = await setup(cat);
  await one.m.add(id('harita'));
  await two.m.add(id('isik'));
  const bridge = fakeHub();
  const a = await makePlayer('Ada', { bridge }), b = await makePlayer('Can', { bridge });
  a.session.deps.modKey = () => one.m.key();
  b.session.deps.modKey = () => two.m.key();
  b.session.deps.modFit = () => ({ ram: [2, 6], ver: true, fazla: 'x' });
  try {
    await a.session.create();
    await b.session.join(a.session.code);
    assert.equal(a.state.mods, null);
    b.session.agent.shareMods({ mc: 'x', mods: [] });
    a.session.agent.shareMods(one.m.share());
    const list = await until(() => b.state.mods, 'liste gelmedi');
    assert.equal(list.byName, 'Ada');
    assert.deepEqual(b.state.members.map((m) => m.mods), [true, false]);
    assert.deepEqual(a.state.members.map((m) => m.fit), [null, { ram: [2, 6], ver: true }], 'bellek eksiği herkese görünür');
    const p = await two.m.preview(list);
    assert.deepEqual([p.add.sort(), p.drop, p.change], [['API', 'HARITA'], ['ISIK'], []]);
    assert.deepEqual(await two.jars(), ['isik-3.jar'], 'onaylanmadan kurulmaz');
    await two.m.sync(list);
    b.session.agent.reportMods();
    await until(() => a.state.members.every((m) => m.mods), 'eşitlenmedi');
    assert.deepEqual(await two.jars(), ['api-1.jar', 'harita-2.jar']);
    assert.equal(two.m.view().mods.find((m) => m.title === 'API').auto, true);
    b.session.agent.shareMods(null);
    await new Promise((r) => setTimeout(r, 50));
    assert.ok(a.state.mods, 'başkasının listesi kaldırılamaz');
    await assert.rejects(two.m.sync({ ...list, mods: [{ project: list.mods[0].project, version: 'zzzzzzzz' }] }), /MOD_LISTE_BOZUK/);
  } finally { await b.session.leave(); await a.session.leave(); }
});

/** Kurulum programının yerine geçer: gerçek programın bıraktığı dosyaları bırakır. */
function fakeInstaller(s, o = {}) {
  const calls = [];
  const i = new LoaderInstaller({
    dataDir: path.join(s.base, 'veri'), fetcher: s.cat.fetcher, text: async (u) => { calls.push(u); return 'a'.repeat(64) + '\n'; }, download: async ({ dest }) => fs.writeFile(dest, 'jar'),
    run: async (java, cwd) => {
      calls.push(java);
      if (o.fail) throw Object.assign(new Error('YUKLEYICI_KURULAMADI'), { tail: 'x' });
      const id = o.id ?? '26.4.1-forge-68.0.1', mc = path.join(cwd, 'mc');
      assert.ok(await fs.stat(path.join(mc, 'launcher_profiles.json')));
      for (const [f, t] of [[`versions/${id}/${id}.json`, JSON.stringify({ id, inheritsFrom: '26.4.1', mainClass: 'a.B' })], ['versions/26.4.1/26.4.1.jar', 'oyun'], ['libraries/net/minecraftforge/forge/26.4.1-68.0.1/a.jar', 'aa'], ['libraries/x/ortak.jar', 'yeni']]) {
        await fs.mkdir(path.dirname(path.join(mc, f)), { recursive: true });
        await fs.writeFile(path.join(mc, f), t);
      }
    },
  });
  i.java = async () => 'java';
  s.m.installer = i;
  return calls;
}

test('yükleyici: resmî listelerden doğru sürüm seçilir', async () => {
  const { fetcher } = catalog();
  assert.deepEqual([...await loaderVersions('forge', fetcher)], [['26.4.1', '68.0.1']], 'özeti olmayan eski ve bozuk sürümler alınmaz');
  assert.deepEqual([...await loaderVersions('neoforge', fetcher)], [['26.4.1', '26.4.1.10'], ['26.3', '26.3.0.1-beta']], 'kararlı sürüm betadan önce gelir');
  assert.deepEqual(['21.1.200', '21.0.5-beta', '20.4.248', '21.11.48', '26.4.0.3-beta', '26.4.1.5-beta'].map(neoMc), ['1.21.1', '1.21', '1.20.4', '1.21.11', '26.4', '26.4.1']);
  assert.deepEqual(splitLoader(joinLoader('neoforge', '26.4.1.5-beta')), { type: 'neoforge', loader: '26.4.1.5-beta' });
  assert.deepEqual(splitLoader('0.20.1'), { type: 'fabric', loader: '0.20.1' });
  for (const v of ['../1.0.0', '1.0', 'forge-1', '1.2.3 --x', '']) for (const t of ['fabric', 'forge', 'neoforge', '__proto__']) assert.equal(isLoaderVersion(v, t), false, v + t);
  assert.equal(versionId('neoforge', '26.4.1', '26.4.1.10'), 'neoforge-26.4.1.10');
});

test('yükleyici: Forge kurulur, diğer dosya ve profiller korunur, ikinci modda yeniden kurulmaz', async () => {
  const s = await setup(), calls = fakeInstaller(s);
  await fs.mkdir(path.join(s.mc, 'libraries', 'x'), { recursive: true });
  await fs.writeFile(path.join(s.mc, 'libraries', 'x', 'ortak.jar'), 'eski'); // aynı boyda: dokunulmaz
  assert.deepEqual(await s.m.setVersion('26.4.1', { type: 'forge' }), { mc: '26.4.1' });
  assert.deepEqual(s.m.view().versions, ['26.4.1']);
  assert.equal(calls.length, 0, 'mod eklenmeden bir şey kurulmaz');
  await s.m.add(id('harita'));
  assert.deepEqual(await s.jars(), ['api-9.jar', 'harita-9.jar'], 'Forge dosyaları seçilir');
  assert.deepEqual(calls, ['https://maven.minecraftforge.net/net/minecraftforge/forge/26.4.1-68.0.1/forge-26.4.1-68.0.1-installer.jar.sha256', 'java']);
  const p = (await s.profiles()).profiles;
  assert.deepEqual([Object.keys(p), p.nearlan.lastVersionId], [['benim', 'nearlan'], '26.4.1-forge-68.0.1']);
  assert.equal(await fs.readFile(path.join(s.mc, 'libraries/x/ortak.jar'), 'utf8'), 'eski');
  assert.equal(await fs.stat(path.join(s.mc, 'versions/26.4.1/26.4.1.jar')).catch(() => null), null, 'oyun dosyası kopyalanmaz');
  assert.equal(await fs.stat(path.join(s.base, 'veri/yukleyici')).catch(() => null), null, 'geçici klasör silinir');
  await s.m.remove(id('harita'));
  await s.m.add(id('harita'));
  assert.equal(calls.length, 2);
  const again = new ModManager({ dataDir: path.join(s.base, 'veri'), defaultDir: s.mc, fetcher: s.cat.fetcher, download: s.cat.download });
  await again.load();
  assert.deepEqual([again.state.type, again.key()], ['forge', s.m.key()]);
});

test('yükleyici: kurulamazsa ya da beklenmeyen sürüm çıkarsa Minecraft klasörü değişmez', async () => {
  for (const o of [{ fail: true }, { id: 'baska-surum' }]) {
    const s = await setup();
    await s.m.add(id('harita'));
    const before = [await s.jars(), JSON.stringify(await s.profiles()), await fs.readdir(path.join(s.mc, 'versions'))];
    fakeInstaller(s, o);
    await assert.rejects(s.m.setVersion('26.4.1', { type: 'forge' }), /YUKLEYICI_KURULAMADI/);
    assert.deepEqual([await s.jars(), JSON.stringify(await s.profiles()), await fs.readdir(path.join(s.mc, 'versions'))], before);
    assert.deepEqual([s.m.state.type, s.m.view().busy], ['fabric', null]);
  }
  const s = await setup();
  await assert.rejects(new LoaderInstaller({ dataDir: s.base, fetcher: s.cat.fetcher }).ensure({ dir: s.mc, type: 'neoforge', mc: '26.4.1', loader: '21.1.200', name: 'N', step() {} }), /YUKLEYICI_YOK/);
  await assert.rejects(s.m.setVersion('26.4.1', { type: 'quilt' }), /YUKLEYICI_YOK/);
});

test('yükleyici: desteklenmeyen Minecraft sürümünden uygun olana geçilir, liste odada eşitlenir', async () => {
  const cat = catalog(), one = await setup(cat), two = await setup(cat);
  fakeInstaller(one); fakeInstaller(two);
  await one.m.setVersion('26.3');
  assert.deepEqual(await one.m.setVersion('26.3', { type: 'forge' }), { mc: '26.4.1' });
  await one.m.add(id('harita'));
  await two.m.add(id('harita'));
  const share = one.m.share();
  assert.equal(share.loader, 'forge-68.0.1');
  assert.deepEqual(cleanShare(share), share);
  assert.notEqual(one.m.key(), two.m.key());
  assert.equal((await two.m.preview(share)).type, 'forge');
  await two.m.sync(share);
  assert.deepEqual([two.m.key(), two.m.state.type, await two.jars()], [one.m.key(), 'forge', await one.jars()]);
  await assert.rejects(two.m.sync({ ...share, loader: '0.20.1' }), /MOD_BOZUK/, 'mod başka yükleyiciyle kurulmaz');
});

test('yükleyici: yeterince yeni Java seçilir, yoksa resmîsi iner', async () => {
  const base = await tmp('java');
  const put = async (home, v) => { await fs.mkdir(path.join(base, home, 'bin'), { recursive: true }); await fs.writeFile(path.join(base, home, 'bin', 'java.exe'), ''); await fs.writeFile(path.join(base, home, 'release'), `IMPLEMENTOR="x"\nJAVA_VERSION="${v}"\n`); };
  await put('gamma/windows-x64/gamma', '17.0.8');
  await put('delta/windows-x64/delta', '21.0.7');
  assert.equal(await findJava([base, path.join(base, 'yok')], 21), path.join(base, 'delta/windows-x64/delta/bin/java.exe'));
  assert.equal(await findJava([base], 25), null);
  const sha = (b) => createHash('sha1').update(b).digest('hex'), files = { release: 'JAVA_VERSION="25.0.5"\n', 'bin/java.exe': 'java', 'lib/bos': '' }, web = new Map(), asked = [];
  let bad = null, drop = 0;
  const body = (o = files, host = 'https://piston-data.mojang.com/') => JSON.stringify({ files: { bin: { type: 'directory' }, ...Object.fromEntries(Object.entries(o).map(([n, b]) => { web.set(`${host}${n}`, b); return [n, { type: 'file', downloads: { raw: { url: `${host}${n}`, sha1: sha(b), size: b.length } } }]; })) } });
  const list = (b) => { web.set('https://piston-meta.mojang.com/m.json', b); return { 'windows-x64': { 'minecraft-java-exe': [{ version: { name: '25' }, manifest: {} }], 'java-runtime-epsilon': [{ version: { name: '25.0.5.1-1' }, manifest: { url: 'https://piston-meta.mojang.com/m.json', sha1: sha(b), size: b.length } }] } }; };
  const download = async ({ url, sha1, dest }) => {
    asked.push(url);
    if (url.endsWith('java.exe') && drop-- > 0) throw new Error('INDIRME_BAGLANTI');
    const b = url === bad ? 'bozuk' : web.get(url);
    if (sha(b) !== sha1) throw new Error('HASH_UYUSMADI');
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, b);
  };
  const i = new LoaderInstaller({ dataDir: base, download, fetcher: async () => { throw new Error('MOD_BAGLANTI'); } }), get = () => i.java('26.4.1', path.join(base, 'mc'), () => {});
  await assert.rejects(get(), /JAVA_YOK/, 'Java listesi alınamazsa mod sitesi suçlanmaz');
  for (const [why, b] of [['klasörün dışına yazılmaz', body({ ...files, '../kotu.exe': 'x' })], ['ters bölüyle de yazılmaz', body({ ...files, '..\\kotu.exe': 'x' })], ['yalnız Mojang adresinden', body(files, 'https://ornek.com/')], ['boş liste', '{}']]) { asked.length = 0; i.fetcher = async () => list(b); await assert.rejects(get(), /JAVA_YOK/, why); assert.equal(asked.length, 1, why); }
  i.fetcher = async () => list(body());
  bad = 'https://piston-data.mojang.com/bin/java.exe';
  await assert.rejects(get(), /HASH_UYUSMADI/, 'değiştirilmiş dosya kullanılmaz');
  assert.equal(await findJava([path.join(base, 'java')], 25), null, 'yarım kurulum kalmaz');
  bad = null;
  drop = 1; // bir kopma bütün indirmeyi bozmaz
  assert.equal(await get(), path.join(base, 'java', 'java-25', 'bin', 'java.exe'));
  asked.length = 0;
  await get();
  assert.equal(asked.length, 0, 'ikinci kez inmez');
});
