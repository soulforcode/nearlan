// Eksik modu bulan parça: sahte Modrinth, gerçek zip dosyaları ve geçici bir Minecraft klasörüyle.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ModManager } from '../src/core/mods.js';
import { CrashDoctor, explainCrash, indexMods } from '../src/core/crash.js';
import { ModCheck, ModFinder, RemoteFile, idsIn, installLost, lackingIn } from '../src/core/mod-finder.js';
import { cleanFixes } from '../src/core/mc-room.js';
import { makeZip, tmp, until } from './helpers.js';

const sha = (b) => createHash('sha512').update(b).digest('hex');
const forge = (id, needs = [], o = {}) => makeZip([['META-INF/mods.toml', `modLoader="${o.lang ?? 'javafml'}"\n[[mods]]\nmodId="${id}"\ndisplayName="${o.name ?? id.toUpperCase()}"\n${needs.map((n) => `[[dependencies.${id}]]\nmodId="${n[0]}"\nmandatory=${n[1] !== 'istege'}\nside="${n[1] === 'sunucu' ? 'SERVER' : 'BOTH'}"\n`).join('')}`], ...(o.inside ?? []).map(([n, b]) => [`META-INF/jarjar/${n}.jar`, b])]);
const inMemory = (b) => ({ stat: async () => ({ size: b.length }), read: async (to, off, len, pos) => { b.copy(to, off, pos, pos + len); } });

/** projects: { slug: { id, jar, title, mc, client } }; arama yalnız search'te yazanları bulur. */
async function setup(projects, search = {}) {
  const dir = await tmp('eksik'), mc = path.join(dir, '.minecraft'), asked = [];
  for (const d of ['mods', 'versions', 'crash-reports', 'logs']) await fs.mkdir(path.join(mc, d), { recursive: true });
  const all = Object.entries(projects).map(([slug, p]) => ({ slug, title: slug.toUpperCase(), client: 'required', mc: '1.20.1', ...p })), byId = (x) => all.find((p) => p.id === x || p.slug === x);
  const info = (p) => ({ id: p.id, project_id: p.id, slug: p.slug, title: p.title, client_side: p.client, server_side: 'required' });
  const ver = (p) => ({ id: `v${p.id}`.slice(0, 8), project_id: p.id, name: p.title, version_number: '1', version_type: 'release', loaders: ['forge'], game_versions: [p.mc], dependencies: [], files: [{ primary: true, filename: `${p.slug}.jar`, url: `https://cdn.modrinth.com/${p.slug}`, size: p.jar.length, hashes: { sha512: sha(p.jar) } }] });
  const net = { on: true };
  const fetcher = async (url) => {
    if (!net.on) throw new Error('MOD_BAGLANTI');
    const u = new URL(url), p = u.pathname.replace('/v2/', '');
    asked.push(p);
    if (p === 'projects') return JSON.parse(u.searchParams.get('ids')).map(byId).filter(Boolean).map(info);
    if (p === 'search') return { hits: (search[u.searchParams.get('query')] ?? []).map(byId).map(info) };
    const m = /^project\/([^/]+)\/(version|dependencies)$/.exec(p);
    if (m?.[2] === 'dependencies') return { projects: (byId(m[1])?.deps ?? []).map(byId).map(info) };
    if (m) return [byId(m[1])].filter((x) => x && u.searchParams.get('game_versions') === JSON.stringify([x.mc])).map(ver);
    throw new Error(`beklenmeyen ${url}`);
  };
  const jarOf = (url) => byId(url.split('/').at(-1)).jar;
  const download = async ({ url, dest }) => { await fs.mkdir(path.dirname(dest), { recursive: true }); await fs.writeFile(dest, jarOf(url)); return dest; };
  const mods = new ModManager({ dataDir: dir, defaultDir: mc, fetcher, download, locales: ['en'] });
  await mods.load();
  Object.assign(mods.state, { mc: '1.20.1', type: 'forge', loader: '47.4.20' });
  const finder = new ModFinder({ mods, open: (m) => inMemory(jarOf(m.url)) });
  return { dir, mc, mods, finder, asked, net, put: (n, b) => fs.writeFile(path.join(mc, 'mods', n), b) };
}
const O = { mc: '1.20.1', type: 'forge' };

test('eksik mod: ada güvenilmez, dosyanın içinde istenen kimlik yazan mod bulunur', async () => {
  const s = await setup({
    kitap: { id: 'AAAAAAA1', jar: forge('baskabirsey') }, // adı aynı, içi başka
    'kitap-asil': { id: 'AAAAAAA2', jar: forge('kitap'), title: 'Kitap (asıl)' },
    'kotlin-for-forge': { id: 'AAAAAAA3', jar: makeZip([['META-INF/jarjar/kffmod.jar', forge('kotlinforforge')], ['META-INF/MANIFEST.MF', 'x']]) },
    eskisi: { id: 'AAAAAAA4', jar: forge('eskisi'), mc: '1.16.5' },
    isteyen: { id: 'AAAAAAA5', jar: forge('isteyen'), deps: ['gizli-kitaplik'] },
    'gizli-kitaplik': { id: 'AAAAAAA6', jar: forge('gizlikitaplik') },
  }, { kitap: ['kitap', 'kitap-asil'] });
  const f = (id, o) => s.finder.find(id, { ...O, ...o });
  assert.deepEqual(await f('kitap'), { project: 'AAAAAAA2', title: 'Kitap (asıl)', size: forge('kitap').length, client: true });
  assert.equal((await f('kotlinforforge')).project, 'AAAAAAA3', 'gömülü kitaplığın kimliği de sayılır');
  assert.equal(await f('eskisi'), null, 'başka sürümün modu önerilmez');
  assert.equal(await f('hicyok'), null);
  assert.equal(await f('gizlikitaplik'), null);
  assert.equal((await f('gizlikitaplik', { from: ['AAAAAAA5'] })).project, 'AAAAAAA6', 'isteyen modun sayfasındaki listeden bulunur');
  s.net.on = false;
  await assert.rejects(f('baskasi'), /MOD_BAGLANTI/, 'internet yokken "yok" denmez');
});

test('eksik mod: internetteki dosyanın yalnız gerekli parçası okunur, eksik gelen parça "yok" sayılmaz', async (t) => {
  const big = makeZip([['com/a/Dolgu.bin', Buffer.alloc(400000, 7).toString('latin1')], ['META-INF/mods.toml', 'modLoader="javafml"\n[[mods]]\nmodId="uzak"\n']]);
  let sent = 0, short = false;
  const web = http.createServer((q, r) => {
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(q.headers.range ?? '') ?? [];
    if (a === undefined) { r.writeHead(200).end(big); return; }
    const part = big.subarray(Number(a), Number(b) + (short ? 0 : 1));
    sent += part.length;
    r.writeHead(206).end(part);
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  t.after(() => web.close());
  const url = `http://127.0.0.1:${web.address().port}/`;
  assert.ok((await idsIn(new RemoteFile(url, big.length))).has('uzak'));
  assert.ok(sent < 250000 && sent > 0, `okunan ${sent}`);
  short = true;
  const fh = new RemoteFile(url, big.length);
  await idsIn(fh).catch(() => {});
  assert.equal(fh.error?.message, 'MOD_BAGLANTI');
  await assert.rejects(new RemoteFile(url, 1e12).read(Buffer.alloc(1), 0, 30e6, 0), /ZIP_BOZUK/, 'dev parça istenmez');
});

test('oyun açılmadan: eksikler bulunur; gömülü, isteğe bağlı ve yalnız sunucuda gereken sayılmaz', async () => {
  const s = await setup({});
  await s.put('a.jar', forge('a', [['kitap'], ['belki', 'istege'], ['yonetim', 'sunucu'], ['gomulu'], ['minecraft'], ['forge']], { inside: [['ic-1', forge('gomulu')]] }));
  await s.put('b.jar', forge('b', [['kitap'], ['a']]));
  await s.put('kotlinli.jar', forge('kotlinli', [], { lang: 'kotlinforforge' }));
  await s.put('fabric.jar', makeZip([['fabric.mod.json', '{"id":"yabanci","depends":{"olmayan":"*"}}']]));
  await s.put('bozuk.jar', 'zip değil');
  const got = await lackingIn(s.mods.modsDir, O);
  assert.deepEqual(got.toSorted((x, y) => (x.id < y.id ? -1 : 1)), [{ id: 'kitap', by: ['A', 'B'] }, { id: 'kotlinforforge', by: ['KOTLINLI'] }]);
  await s.put('kitap.jar', forge('kitap'));
  assert.deepEqual((await lackingIn(s.mods.modsDir, O)).map((x) => x.id), ['kotlinforforge']);
});

test('eksik mod: gerekenlerini kendi adından önce yazan mod da tanınır', async () => {
  const s = await setup({}), toml = (id, need) => makeZip([['META-INF/mods.toml', `modLoader = "javafml"\n\n[dependencies]\n\n[[dependencies.${id}]]\nmodId = "${need}"\nmandatory = true\nside = "BOTH"\n\n[[mods]]\nmodId = "${id}"\ndisplayName = "Ad ${id}"\n\n[[mixins]]\nconfig = "${id}.mixins.json"\n`]]);
  await s.put('gunluk.jar', toml('gunluk', 'temel'));
  await s.put('temel.jar', toml('temel', 'forge'));
  assert.deepEqual(await lackingIn(s.mods.modsDir, O), []);
  const jars = await indexMods(s.mods.modsDir);
  assert.deepEqual(jars.map((j) => [[...j.ids], j.name]), [[['gunluk'], 'Ad gunluk'], [['temel'], 'Ad temel']], 'gerekenin kimliği modun kendi kimliği sayılmaz');
  await fs.rm(path.join(s.mods.modsDir, 'temel.jar'));
  assert.deepEqual((await lackingIn(s.mods.modsDir, O)).map((x) => x.id), ['temel'], 'gerçekten eksikse yine söylenir');
});

test('oyun açılmadan: kart çıkar, tek tıkla tamamlanır, yok sayılan aynı eksik yeniden gösterilmez', async () => {
  const s = await setup({ kitap: { id: 'AAAAAAA1', jar: forge('kitap'), title: 'Kitap' } });
  s.mods.installer.ensure = async () => 'forge';
  await s.put('a.jar', forge('a', [['kitap'], ['hicyok']]));
  await s.mods.scan();
  const c = new ModCheck({ mods: s.mods, finder: s.finder, wait: 20 });
  await c.check();
  await c.lost.done;
  assert.deepEqual(c.view().map((x) => [x.id, x.state, x.title ?? null, x.by]), [['kitap', 'var', 'Kitap', ['A']], ['hicyok', 'yok', null, ['A']]]);
  assert.doesNotThrow(() => structuredClone(c.view()), 'ekrana gönderilebilir');
  c.hide();
  assert.equal(c.view().length, 0);
  await c.install();
  assert.ok((await fs.readdir(s.mods.modsDir)).includes('kitap.jar'));
  assert.equal(s.mods.state.mods.find((m) => m.project === 'AAAAAAA1').auto, false, 'başka iş yapılırken yeniden silinmez');
  await until(() => c.view().length === 1, 'yeniden bakıldı');
  assert.deepEqual(c.view().map((x) => x.id), ['hicyok']);
  await assert.rejects(installLost(s.mods, c.lost), /COKME_ESKI/);
  c.stop();
});

test('çökme notu: eksik mod okunur, isteyeni bilinir, bulunursa tek tıkla kurulur; başka sürümün notunda öneri yok', async () => {
  const s = await setup({ kitap: { id: 'AAAAAAA1', jar: forge('kitap'), title: 'Kitap' } });
  s.mods.installer.ensure = async () => 'forge';
  await s.put('a.jar', forge('a', [['kitap']], { name: 'Alfa' }));
  const log = (mc) => `ModLauncher running: args [--fml.mcVersion, ${mc}]\nMissing or unsupported mandatory dependencies:\n\tMod ID: 'kitap', Requested by: 'a', Expected range: '[1,)', Actual version: '[MISSING]'\n`;
  const jars = await indexMods(s.mods.modsDir);
  assert.deepEqual(explainCrash(log('1.20.1'), jars).askers, { kitap: ['a.jar'] });
  const lang = explainCrash("Mod File a.jar needs language provider kotlinforforge:4.10 or above to load\nWe have found -", jars);
  assert.deepEqual([lang.kind, lang.missing, lang.suspects.map((x) => x.file)], ['eksik', ['kotlinforforge'], ['a.jar']]);

  const doctor = new CrashDoctor({ dataDir: s.dir, mods: s.mods, finder: s.finder, quiet: 0 });
  doctor.state.seen = Date.now() - 5000;
  await fs.writeFile(path.join(s.mc, 'logs', 'latest.log'), log('1.20.1'));
  await new Promise((r) => setTimeout(r, 20));
  const c = await doctor.check();
  await c.lost.done;
  assert.deepEqual(c.lost.map((x) => [x.id, x.state, x.by]), [['kitap', 'var', ['Alfa']]]);
  await doctor.install();
  assert.equal(c.lost[0].on, true);
  assert.ok((await fs.readdir(s.mods.modsDir)).includes('kitap.jar'));

  doctor.last = await doctor.read(log('1.16.5'), s.mods.modsDir);
  doctor.seek(log('1.16.5'));
  assert.equal(doctor.last.lost, undefined);
});

test('sunucuya eklenen modların listesi: yalnız bilinen biçim, en çok 20 tane', () => {
  assert.deepEqual(cleanFixes(['m:AAAAAAA1', 'biyom', 'm:../x', 'm:AAAAAAA1', 5, null, 'baska']), ['biyom', 'm:AAAAAAA1']);
  assert.equal(cleanFixes(Array.from({ length: 50 }, (_, i) => `m:${String(i).padStart(8, '0')}`)).length, 20);
  assert.deepEqual(cleanFixes('m:AAAAAAA1'), []);
});
