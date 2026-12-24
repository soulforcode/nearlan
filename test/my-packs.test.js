// Mod kategorileri, kendi mod paketlerimiz ve yönetici izni beklemesi.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { ModManager } from '../src/core/mods.js';
import { MyPacks } from '../src/core/my-packs.js';
import { CATEGORIES, categoriesOf, categoryFilter } from '../src/core/mod-categories.js';
import { ELEVATE, FullNetwork } from '../src/main/full-network.js';
import { tmp, until } from './helpers.js';

const sha = (s) => createHash('sha512').update(s).digest('hex'), id = (n) => n.padEnd(8, '0');
const MODS = { harita: { needs: ['api'] }, api: {}, isik: { only: '26.4.1' }, ses: {} };
async function setup() {
  const base = await tmp('paketim'), mc = path.join(base, '.minecraft'), urls = [];
  await fs.mkdir(path.join(mc, 'versions', '26.4.1'), { recursive: true });
  await fs.writeFile(path.join(mc, 'versions', '26.4.1', '26.4.1.json'), '{}');
  const version = (name, v) => { const body = `${name}-${v}`; return { id: id((name + v).replace(/\W/g, '')).slice(0, 8), project_id: id(name), name, version_number: v, version_type: 'release', loaders: ['fabric'], game_versions: [v],
    dependencies: (MODS[name].needs ?? []).map((n) => ({ dependency_type: 'required', project_id: id(n) })), files: [{ primary: true, filename: `${name}-${v}.jar`, url: `https://cdn.modrinth.com/${body}`, size: body.length, hashes: { sha512: sha(body) } }] }; };
  const fetcher = async (url) => {
    const u = new URL(url), p = u.pathname, q = (k) => JSON.parse(u.searchParams.get(k));
    urls.push(u);
    if (p === '/v2/tag/game_version') return ['26.4.1', '26.3'].map((v) => ({ version: v, version_type: 'release', date: '2026-01-01' }));
    if (p === '/v2/search') return { total_hits: 1, hits: [{ project_id: id('harita'), title: 'Harita', description: '', downloads: 5, icon_url: 'https://kotu.example/x.png', display_categories: ['adventure', 'fabric', 'utility'] }] };
    if (p === '/v2/projects') return q('ids').map((i) => ({ id: i, title: i.replace(/0+$/, '').toUpperCase(), icon_url: i === id('api') ? 'https://kotu.example/x.png' : `https://cdn.modrinth.com/${i}.png` }));
    if (p.endsWith('/version')) { const name = p.split('/')[3].replace(/0+$/, ''), v = q('game_versions')[0]; return MODS[name] && (!MODS[name].only || MODS[name].only === v) ? [version(name, v)] : []; }
    if (/loader\/[\d.]+$/.test(p)) return [{ loader: { version: '0.20.1', stable: true } }];
    throw new Error('beklenmeyen ' + url);
  };
  const download = async ({ url, dest }) => fs.writeFile(dest, url.split('/').at(-1));
  const dataDir = path.join(base, 'veri'), m = new ModManager({ dataDir, defaultDir: mc, fetcher, download });
  m.fabricProfile = async () => ({ id: 'fabric-loader-0.20.1-26.4.1' });
  await m.load();
  await m.open();
  const packs = new MyPacks({ dataDir, mods: m });
  await packs.load();
  return { m, packs, urls, dataDir, fetcher, download, jars: async () => (await fs.readdir(path.join(mc, 'mods')).catch(() => [])).sort(), of: (i) => packs.get(i).mods.map((x) => x.title).sort() };
}

test('kategori: Modrinth süzgecine çevrilir, tanınmayan yok sayılır', async () => {
  assert.deepEqual(categoryFilter('mod', 'macera'), { facets: [['categories:adventure'], ['categories!=library']], words: '' });
  assert.deepEqual(categoryFilter('mod', 'hardcore'), { facets: [], words: 'hardcore' });
  for (const bad of ['yok', 'constructor', '__proto__', null, undefined, {}, ['macera']]) assert.deepEqual(categoryFilter('mod', bad), { facets: [], words: '' });
  assert.deepEqual(categoryFilter('constructor', 'name'), { facets: [], words: '' });
  assert.deepEqual(categoriesOf('mod', ['utility', 'adventure', 'mobs']), ['macera', 'canli']);
  assert.deepEqual(categoriesOf('mod', ['library', 'utility']), []);
  const s = await setup(), last = () => s.urls.at(-1).searchParams;
  const r = await s.m.search('', 0, 'mod', 'macera');
  assert.deepEqual([r.hits[0].cats, r.hits[0].icon], [['macera', 'arac'], null]);
  assert.ok(JSON.parse(last().get('facets')).some((f) => f[0] === 'categories:adventure'));
  assert.equal(last().get('index'), 'downloads');
  await s.m.search('kalp', 0, 'mod', 'hardcore');
  assert.equal(last().get('query'), 'hardcore kalp');
  await s.m.search('', 0, 'mod', null, { mc: '26.3', type: 'forge' });
  assert.match(last().get('facets'), /forge.*26\.3/);
});
test('kategori: ekranda her birinin adı var', async () => {
  const ui = await fs.readFile(new URL('../src/ui/mods.js', import.meta.url), 'utf8'), names = ui.slice(ui.indexOf('catNames = '), ui.indexOf('function pickCat'));
  for (const k of new Set(Object.values(CATEGORIES).flatMap(Object.keys))) assert.match(names, new RegExp(`\\b${k}: t\``), k);
});

test('paketim: oluşturulur, düzenlenir, kullanılana kadar mod klasörü değişmez', async () => {
  const s = await setup();
  await s.m.add(id('isik'));
  const p = await s.packs.create({ name: '  Hafta <b> sonu ' });
  assert.equal(s.packs.get(p).name, 'Hafta b sonu');
  await assert.rejects(s.packs.create({ name: 'hafta b sonu' }), /zaten var/);
  await assert.rejects(s.packs.create({ name: ' ' }), /ad ver/);
  await assert.rejects(s.packs.use(p), /en az bir mod/);
  await s.packs.add(p, id('harita'));
  assert.deepEqual(s.of(p), ['API', 'HARITA']);
  assert.deepEqual(await s.jars(), ['isik-26.4.1.jar']);
  await assert.rejects(s.packs.drop(p, id('api')), /HARITA/);
  await s.packs.use(p);
  assert.deepEqual(await s.jars(), ['api-26.4.1.jar', 'harita-26.4.1.jar']);
  assert.equal(s.packs.view()[0].active, true);
  const again = new MyPacks({ dataDir: s.dataDir, mods: s.m });
  await again.load();
  assert.deepEqual(again.view(), s.packs.view(), 'yeniden açınca aynı');
});
test('paketim: kullanılan paket ile klasör birlikte değişir, bırakınca paket kalır', async () => {
  const s = await setup();
  await s.m.add(id('isik'));
  const p = await s.packs.create({ name: 'Işıklı', fill: true }), q = await s.packs.create({ name: 'Boş' });
  assert.deepEqual([s.of(p), s.of(q)], [['ISIK'], []]);
  await s.packs.use(p);
  await s.m.add(id('ses')); // Modlar sekmesinden
  await until(() => s.of(p).length === 2, 'pakete işlendi');
  await s.packs.drop(p, id('isik')); // paketin içinden
  assert.deepEqual(await s.jars(), ['ses-26.4.1.jar']);
  await s.packs.add(q, id('isik'));
  await s.packs.use(q);
  assert.deepEqual(await s.jars(), ['isik-26.4.1.jar']);
  assert.deepEqual(s.of(p), ['SES'], 'diğer paket bozulmaz');
  await s.packs.leave();
  assert.deepEqual([await s.jars(), s.of(q), s.m.state.own], [[], ['ISIK'], null]);
  await s.packs.use(q);
  await s.packs.remove(q);
  assert.deepEqual([await s.jars(), s.m.state.own, s.packs.list.length], [['isik-26.4.1.jar'], null, 1], 'silinen paketin modları klasörde kalır');
});
test('paketim: sürüm değişince olmayan modlar sorulur; odanın listesi paketi bozmaz', async () => {
  const s = await setup(), p = await s.packs.create({ name: 'Eski' });
  await s.packs.add(p, id('isik'));
  await s.packs.add(p, id('harita'));
  assert.deepEqual(await s.packs.setVersion(p, '26.3'), { mc: '26.3', missing: ['ISIK'] });
  assert.equal(s.packs.get(p).mc, '26.4.1');
  await s.packs.setVersion(p, '26.3', { force: true });
  assert.deepEqual([s.packs.get(p).mc, s.of(p), s.m.state.mc], ['26.3', ['API', 'HARITA'], '26.4.1']);
  await assert.rejects(s.packs.setVersion(p, '1.0'), /YUKLEYICI_YOK/);
  await s.packs.use(p);
  s.m.lookup = async () => ({ mc: '26.4.1', type: 'fabric', loader: '0.20.1', mods: [] });
  await s.m.sync({});
  assert.deepEqual([s.of(p), s.packs.view()[0].active], [['API', 'HARITA'], false]);
});
test('paketim: resimler yalnızca Modrinth adresinden; bozuk kayıt atılır', async () => {
  const s = await setup();
  await s.m.add(id('harita'));
  assert.deepEqual(s.m.view().mods.map((x) => x.icon), [`https://cdn.modrinth.com/${id('harita')}.png`, null]);
  const n = s.urls.length;
  await s.m.loadIcons([id('harita'), id('api')]);
  assert.equal(s.urls.length, n, 'bilinenler yeniden sorulmaz');
  await fs.writeFile(path.join(s.dataDir, 'paketlerim.json'), JSON.stringify([{ id: '../../x', name: 'a', mc: '26.3', type: 'fabric', mods: [] }, { id: '0123456789ab', name: 'b', mc: '26.3', type: 'fabric', loader: '..', mods: [{ project: 'x', version: 'y', url: 'z', sha512: 'q', size: 1, file: '..\\kotu.jar' }] }]));
  await s.packs.load();
  assert.deepEqual(s.packs.list, [{ id: '0123456789ab', name: 'b', mc: '26.3', type: 'fabric', loader: null, mods: [] }]);
});

test('izin: bekleme bırakılınca ağ kurulumu hemen biter, geç gelen yardımcı içeri alınmaz', async () => {
  const n = new FullNetwork({ binDir: '.', launch: { exe: 'x', args: [] } }), stages = [];
  n.on('stage', (x) => stages.push(x));
  n.elevate = async () => {};
  const wait = n.start({ room: {}, ip: '10.0.0.1' });
  await until(() => n.giveUp, 'bekliyor');
  assert.equal(n.cancelWait('BASIT_SECILDI'), true);
  await assert.rejects(wait, /BASIT_SECILDI/);
  assert.deepEqual([stages, n.sock, n.cancelWait('x')], [['izin', null], undefined, false]);
  const again = n.start({ room: {}, ip: '10.0.0.1' });
  await until(() => n.giveUp, 'yeniden bekliyor');
  await Promise.all([assert.rejects(again, /DURDU/), n.stop()]);
});
test('izin: yönetici penceresini açan betik doğru çalışır', async () => {
  // İzin penceresi açılmasın diye aynı betik sıradan "open" ile denenir.
  const out = path.join(await tmp('izin'), 'a b.txt'), ps = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const run = (exe) => spawnSync(ps, ['-NoProfile', '-NonInteractive', '-Command', ELEVATE], { windowsHide: true, env: { ...process.env, AE_FIIL: 'open', AE_PENCERE: '0', AE_EXE: exe, AE_ARGS: `"-e" "require('fs').writeFileSync(process.argv[1],process.argv[2])" "${out}" "--x=\\\\.\\pipe\\y"` } }).status;
  assert.equal(run(process.execPath), 0);
  assert.equal(await until(() => fs.readFile(out, 'utf8').catch(() => null), 'program çalıştı'), '--x=\\\\.\\pipe\\y');
});
