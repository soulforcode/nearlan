// Son çalışan düzen ve "oyunum takılıyor": geçici bir Minecraft klasörüyle.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { CrashDoctor } from '../src/core/crash.js';
import { lookSlow } from '../src/core/crash-help.js';
import { startOf } from '../src/core/last-good.js';
import { ModManager } from '../src/core/mods.js';
import { makeZip, tmp } from './helpers.js';

const sha = (b) => createHash('sha512').update(b).digest('hex'), MIN = 60000;
const jar = (id) => makeZip([['fabric.mod.json', JSON.stringify({ id, name: id })], [`com/${id}/Ana.class`, 'x']]);
const two = (n) => String(n).padStart(2, '0'), clock = (at) => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`; };

async function setup() {
  const dir = await tmp('calisan'), base = await tmp('calisanveri'), mods = path.join(dir, 'mods'), bodies = {};
  for (const d of ['crash-reports', 'logs', 'versions', 'mods']) await fs.mkdir(path.join(dir, d), { recursive: true });
  const ver = (p, n) => { const f = `${p}-${n}.jar`; bodies[f] ??= Buffer.concat([jar(p + n)]); return { id: `v${n}${p}`.padEnd(8, '0'), project_id: p.padEnd(8, '0'), name: p, version_number: String(n), version_type: 'release', loaders: ['fabric'], game_versions: ['26.4.1'], dependencies: [], files: [{ primary: true, filename: f, url: `https://cdn.modrinth.com/${f}`, size: bodies[f].length, hashes: { sha512: sha(bodies[f]) } }] }; };
  const list = { iyi: 1, yeni: 1, eski: 1 }, now = () => Object.entries(list).map(([p, n]) => ver(p, n));
  const fetcher = async (url) => {
    const u = new URL(url), p = u.pathname;
    if (p === '/v2/tag/game_version') return [{ version: '26.4.1', version_type: 'release', date: '2026-01-01' }];
    if (p.endsWith('/version')) return now().filter((x) => x.project_id === p.split('/')[3]);
    if (p === '/v2/projects') return JSON.parse(u.searchParams.get('ids')).map((id) => ({ id, title: id.replace(/0+$/, '').toUpperCase() }));
    if (p.endsWith('/profile/json')) return { id: 'fabric-loader-0.20.1-26.4.1', inheritsFrom: '26.4.1', mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient', libraries: [] };
    return [{ loader: { version: '0.20.1', stable: true } }];
  };
  const m = new ModManager({ dataDir: base, defaultDir: dir, fetcher, download: async ({ url, dest }) => fs.writeFile(dest, bodies[url.split('/').at(-1)]) });
  await m.load(); await m.open(); await m.add('iyi00000'); await m.add('eski0000');
  let saved = 0;
  const d = new CrashDoctor({ dataDir: base, mods: m, every: 1e6, quiet: 0, backup: async () => { saved++; return true; } });
  await d.load();
  /** Oyun from anında açıldı, to anında son kez yazdı. Mod günlüğü o andan önceye çekilir. */
  const play = async (from, to, old = true) => {
    if (old) for (const x of m.log.list) x.at = Math.min(x.at, from - MIN);
    const f = path.join(dir, 'logs', 'latest.log');
    await fs.writeFile(f, `[${clock(from)}] [main/INFO]: Loading Minecraft 26.4.1 with Fabric Loader 0.20.1\n`); await fs.utimes(f, new Date(to), new Date(to));
  };
  const crash = async (at, trace = 'java.lang.IllegalStateException: x\n\tat net.minecraft.class_1.a(class_1.java:1)') => { const f = path.join(dir, 'crash-reports', `crash-${Math.round(at)}.txt`); await fs.writeFile(f, `---- Minecraft Crash Report ----\nDescription: x\n\n${trace}\n`); await fs.utimes(f, new Date(at), new Date(at)); return d.check(); };
  return { dir, base, mods, m, d, list, play, crash, jars: async () => (await fs.readdir(mods)).sort(), saved: () => saved };
}

test('son çalışan: oyunun açılış saati günlükten okunur, gece yarısı şaşırtmaz', () => {
  const end = new Date(2026, 11, 31, 0, 20, 0).getTime();
  assert.equal(startOf('[23:50:10] [main/INFO]: x', end), new Date(2026, 11, 30, 23, 50, 10).getTime());
  assert.equal(startOf('[31Dec2026 00:05:00.123] [main/INFO]', end), new Date(2026, 11, 31, 0, 5, 0).getTime());
  assert.equal(startOf('bozuk', end), null);
});

test('son çalışan: kısa oyun, oyun açıkken değişen liste ve çöken oyun sayılmaz', async () => {
  const { d, m, play, crash } = await setup(), t = Date.now();
  await play(t - 50 * MIN, t - 30 * MIN, false); await d.check();
  assert.equal(d.good.top, null); // modlar oyun açıldıktan sonra değişti
  await play(t - 60 * MIN, t - 55 * MIN); await d.check();
  assert.equal(d.good.top, null); // 5 dakika yetmez
  await play(t - 50 * MIN, t - 29 * MIN); await d.check();
  assert.deepEqual(d.good.top.mods.map((x) => x.project).sort(), ['eski0000', 'iyi00000']);
  assert.equal(d.good.view(), null); // liste aynı, dönülecek bir şey yok
  // Yeni modla 15 dakika oynanıp çökülürse bir önceki düzen geçerli kalır.
  await m.add('yeni0000');
  await play(t - 20 * MIN, t - 5 * MIN); await d.check();
  assert.equal(d.good.top.mods.length, 3);
  const c = await crash(t - 4 * MIN);
  assert.equal(c.kind, 'bilinmiyor');
  assert.equal(d.good.top.mods.length, 2);
  assert.deepEqual(d.view().last.good.gone, ['YENI']);
  await play(t - 20 * MIN, t - 3 * MIN); await d.check();
  assert.equal(d.good.top.mods.length, 2); // çöken oyunun günlüğü sonradan sayılmaz
  d.stop();
});

test('son çalışan: tek tıkla eski mod listesine dönülür, elle eklenen kapanır, hiçbir şey kaybolmaz', async () => {
  const { d, m, base, mods, list, play, crash, jars, saved } = await setup(), t = Date.now();
  await fs.writeFile(path.join(mods, 'benim.jar'), jar('benim'));
  await play(t - 60 * MIN, t - 30 * MIN); await d.check();
  await m.add('yeni0000'); await m.remove('eski0000'); list.iyi = 2; await m.updateAll();
  await fs.writeFile(path.join(mods, 'suclu.jar'), jar('suclu')); // elle atıldı, Nearlan'a söylenmedi
  await play(t - 10 * MIN, t - 9 * MIN); await crash(t - 8 * MIN);
  const { at, ...g } = d.view().last.good;
  assert.ok(Math.abs(at - (t - 30 * MIN)) < 2000);
  assert.deepEqual(g, { gone: ['YENI', 'suclu'], back: ['ESKI'], change: ['IYI'], lost: [] });
  await d.restore();
  assert.equal(saved(), 1);
  assert.deepEqual(await jars(), ['benim.jar', 'eski-1.jar', 'iyi-1.jar', 'suclu.jar.kapali']);
  assert.deepEqual([d.view().last.back, d.view().last.good], [true, null]);
  assert.deepEqual(d.view().off.map((o) => o.title).sort(), ['YENI', 'suclu']);
  await assert.rejects(d.restore(), /COKME_ESKI/);
  await d.turnOn('suclu.jar'); await d.turnOn('yeni0000');
  assert.deepEqual(await jars(), ['benim.jar', 'eski-1.jar', 'iyi-1.jar', 'suclu.jar', 'yeni-1.jar']);
  // Uygulama yeniden açılınca da hatırlanır; başka sürüme geçilince önerilmez.
  const e = new CrashDoctor({ dataDir: base, mods: m, every: 1e6 }); await e.load();
  assert.deepEqual(e.good.view().gone.sort(), ['YENI', 'suclu']);
  m.state.mc = '26.4';
  assert.equal(e.good.view(), null);
  d.stop(); e.stop();
});

test('son çalışan: ekran kartı ya da dolu diskte mod listesi suçlanmaz', async () => {
  const { d, m, play, crash } = await setup(), t = Date.now();
  await play(t - 60 * MIN, t - 30 * MIN); await d.check(); await m.add('yeni0000'); await play(t - 10 * MIN, t - 9 * MIN);
  await crash(t - 8 * MIN, 'java.io.IOException: There is not enough space on the disk');
  assert.deepEqual([d.view().last.kind, d.view().last.good], ['disk', null]);
  d.stop();
});

test('takılma: yalnız gerçekten yavaşlatabilecekler önerilir', async () => {
  const dir = await tmp('takilma'), modsDir = path.join(dir, 'mods'), none = async () => '', jars = (...ids) => async () => ids.map((id) => ({ file: `${id}.jar`, ids: new Set([id]) })), newest = async (p) => p === 'sk9rgfiA';
  await fs.mkdir(path.join(dir, 'config'), { recursive: true }); await fs.mkdir(modsDir);
  const calm = await lookSlow({ dir, modsDir, type: 'fabric', jars: jars('sodium'), newest, total: 16, free: 8, ask: none });
  assert.deepEqual(calm, { strain: null, full: false, memory: null, boost: null, switches: [], far: null, driver: null });
  await fs.writeFile(path.join(dir, 'options.txt'), 'version:1\nrenderDistance:12\nsimulationDistance:32\n');
  assert.equal((await lookSlow({ dir, modsDir, type: 'fabric', jars: jars('optifabric'), newest, total: 16, free: 8, ask: none })).far, null);
  await fs.writeFile(path.join(dir, 'config', 'iris.properties'), 'shaderPack=A.zip\nenableShaders=true\n');
  for (let i = 0; i < 70; i++) await fs.writeFile(path.join(modsDir, `m${i}.jar`), 'x');
  await fs.writeFile(path.join(dir, 'launcher_profiles.json'), JSON.stringify({ profiles: { nearlan: { javaArgs: '-Xmx2G' } } }));
  const slow = await lookSlow({ dir, modsDir, type: 'neoforge', official: () => true, strain: 'islemci', jars: jars('jade'), newest, total: 16, free: 0.7, ask: none });
  assert.deepEqual([slow.strain, slow.full, slow.memory, slow.boost.title, slow.switches.map((x) => x.id), slow.far], ['islemci', true, { gb: 6, own: true }, 'Embeddium', ['shader'], { now: 12, to: 10 }]);
  assert.equal((await lookSlow({ dir, modsDir, type: 'forge', jars: jars('jade'), newest: async () => { throw new Error('MOD_BAGLANTI'); }, total: 16, free: 8, ask: none })).boost, null); // internet yoksa yalnız o öneri düşer
});
