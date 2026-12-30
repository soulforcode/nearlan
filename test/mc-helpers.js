// Testlerde kendi Minecraft klasörü, sahte Mojang/Modrinth sunucusu ve sahte Minecraft sunucusu olan oyuncu.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ModManager } from '../src/core/mods.js';
import { WorldManager } from '../src/core/worlds.js';
import { McServer, freePort } from '../src/core/mc-server.js';
import { McHandover } from '../src/core/mc-handover.js';
import { hashFile } from '../src/core/download.js';
import assert from 'node:assert/strict';
import { fakeHub, fakePeers, level, makePlayer, makeZip, ROOT, until } from './helpers.js';

const h = (a, b) => createHash(a).update(b).digest('hex');
const V = ['26.5', '26.4.1', '26.3', '1.20.1'];

const twin = (id, cls) => makeZip([['fabric.mod.json', JSON.stringify({ id, name: id })], [cls, Buffer.concat([Buffer.from('cafebabe00000041000201', 'hex'), Buffer.from([0, 19]), Buffer.from('scheduledRandomTickson')])]]);
export function net() {
  const files = new Map(), put = (url, body) => { files.set(url, Buffer.from(body)); return url; };
  const versions = V.map((id) => {
    const url = `https://piston-meta.mojang.com/v1/${id}.json`;
    const jar = `sunucu ${id}`, body = JSON.stringify({ javaVersion: { majorVersion: id.startsWith('26') ? 25 : 17 }, downloads: { server: { sha1: h('sha1', jar), size: jar.length, url: put(`https://piston-data.mojang.com/${id}/server.jar`, jar) } } });
    put(url, body);
    return { id, type: 'release', url, sha1: h('sha1', body) };
  });
  const jars = { corgi: twin('corgilib', 'corgitaco/corgilib/mixin/chunk/MixinChunkAccess.class'), agac: twin('ohthetreesyoullgrow', 'dev/corgitaco/ohthetreesyoullgrow/mixin/chunk/MixinChunkAccess.class'), bloklu: makeZip([['fabric.mod.json', '{"id":"bloklu","name":"Bloklu"}'], ['assets/bloklu/blockstates/tas.json', '{}']]), ekranci: makeZip([['fabric.mod.json', '{"id":"ekranci","name":"Ekrancı"}']]), pencere: makeZip([['fabric.mod.json', '{"id":"pencere","name":"Pencere"}']]), isteyen: makeZip([['fabric.mod.json', '{"id":"isteyen","name":"İsteyen"}']]), cakisan: makeZip([['fabric.mod.json', '{"id":"cakisan","name":"Çakışan"}']]), takilan: makeZip([['fabric.mod.json', '{"id":"takilan","name":"Takılan"}'], ['com/takilan/Ana.class', 'x']]), cokert: makeZip([['fabric.mod.json', '{"id":"cokert","name":"Çökerten"}'], ['com/cokert/Ana.class', 'x']]), ekran: makeZip([['fabric.mod.json', '{"id":"ekran","environment":"client"}']]), iyi: makeZip([['fabric.mod.json', '{"id":"iyi","name":"İyi"}']]), harita: makeZip([['fabric.mod.json', '{"id":"harita"}']]) };
  const mods = Object.entries(jars).map(([p, body]) => ({ id: `v${p}`.padEnd(8, '0'), project_id: p.padEnd(8, '0'), name: p, version_number: '1', version_type: 'release', loaders: ['fabric'], game_versions: ['26.4.1'], dependencies: [], files: [{ primary: true, filename: `${p}.jar`, url: put(`https://cdn.modrinth.com/${p}`, body), size: body.length, hashes: { sha512: h('sha512', body) } }] }));
  const recycler = makeZip([['fabric.mod.json', '{"id":"featurerecycler","name":"Feature Recycler"}']]);
  const fix = { ...mods[0], id: 'recycle1', project_id: 'IAzu52kG', files: [{ primary: true, filename: 'recycler.jar', url: put('https://cdn.modrinth.com/recycler', recycler), size: recycler.length, hashes: { sha512: h('sha512', recycler) } }] };
  const lib = 'fabric yükleyici', libUrl = 'https://maven.fabricmc.net/net/fabricmc/fabric-loader/0.20.1/fabric-loader-0.20.1.jar';
  put(libUrl, lib);
  const fetcher = async (url) => {
    const u = new URL(url), p = u.pathname;
    if (p.endsWith('version_manifest_v2.json')) return { versions };
    if (p === '/v2/tag/game_version') return V.map((version) => ({ version, version_type: 'release', date: '2026-01-01' }));
    if (p === '/v2/projects') return JSON.parse(u.searchParams.get('ids')).map((id) => (jars[id] ? id.padEnd(8, '0') : id)).filter((id) => id.length === 8).map((id) => ({ id, title: id.replace(/0+$/, '').toUpperCase(), server_side: id.startsWith('harita') ? 'unsupported' : 'required' }));
    if (p === '/v2/project/IAzu52kG/version') return u.searchParams.get('game_versions') === '["26.4.1"]' && u.searchParams.get('loaders') === '["fabric"]' ? [fix] : [];
    if (/^\/v2\/project\/\w+\/version$/.test(p)) return mods.filter((x) => p.includes(`/${x.project_id}/`) && x.game_versions.some((v) => u.searchParams.get('game_versions').includes(`"${v}"`)));
    if (/dependencies$/.test(p)) return { projects: [] };
    if (p === '/v2/search') return { hits: [] };
    if (p === '/v2/versions') return mods.filter((x) => JSON.parse(u.searchParams.get('ids')).includes(x.id));
    if (p.endsWith('/server/json')) return { mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotServer', libraries: [{ name: 'net.fabricmc:fabric-loader:0.20.1', url: 'https://maven.fabricmc.net/' }] };
    throw new Error(`beklenmeyen ${url}`);
  };
  const download = async ({ url, dest, sha1, sha256, sha512 }) => {
    const b = files.get(url), [a, want] = sha1 ? ['sha1', sha1] : sha256 ? ['sha256', sha256] : ['sha512', sha512];
    if (!b || h(a, b) !== want) throw new Error('HASH_UYUSMADI');
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, b);
    return dest;
  };
  return { files, fetcher, download, text: async (u) => h('sha256', files.get(u.replace(/\.sha256$/, ''))), share: (...n) => ({ mc: '26.4.1', loader: '0.20.1', mods: n.map((x) => ({ project: x.padEnd(8, '0'), version: `v${x}`.padEnd(8, '0') })), other: [] }) };
}

/** Aynı anda çalışan test süreçleri aynı boş portu seçmesin: her sürecin kendi aralığı var. */
const PORT = 10000 + ((process.pid >> 2) % 1500) * 20;
/** Kendi Minecraft klasörü ve sunucusu olan oyuncu. */
export async function mcPlayer(name, hub, N = net(), opts = {}) {
  const p = await makePlayer(name, { bridge: hub, ...opts });
  const mc = path.join(p.dataDir, '.minecraft'), saves = path.join(mc, 'saves');
  await fs.mkdir(path.join(saves, 'Ev'), { recursive: true });
  await fs.mkdir(path.join(mc, 'versions'), { recursive: true });
  await fs.writeFile(path.join(saves, 'Ev', 'level.dat'), level('Ev'));
  const mods = new ModManager({ dataDir: p.dataDir, defaultDir: mc, fetcher: N.fetcher, download: N.download });
  await mods.load();
  const worlds = new WorldManager({ dataDir: p.dataDir, savesDir: () => saves });
  await worlds.load();
  await worlds.scan();
  const sent = [];
  const prefs = {};
  const server = new McServer({ prefs: () => prefs, dataDir: p.dataDir, mods, worlds, servers: p.servers, guard: path.join(ROOT, 'test', 'fake-mc.cjs'), fetcher: N.fetcher, download: N.download, text: N.text, java: async ({ need }) => `java${need}.exe`, specs: () => ({ total: 16, free: 10 }), onWorld: (w) => { sent.push(w); p.session.agent?.shareWorld(w); } });
  // Ekran her değişiklikte, hazırlığın ortasında da okunur.
  server.on('change', () => server.view());
  await fs.mkdir(server.root, { recursive: true });
  await fs.writeFile(path.join(server.root, 'yeni-level.dat'), level('world')); // gerçek sunucu da yeni dünyaya bu adı verir
  const start = (o) => p.session.agent.startManaged((host) => freePort(host, PORT), (n) => server.start({ eula: true, ...o }, { ...n, announce: false, room: p.session.agent.room, take: async () => { throw new Error('DUNYA_KAYNAK_YOK'); } }));
  return { ...p, session: p.session, get state() { return p.state; }, mc, saves, mods, worlds, server, prefs, sent, start, N };
}
const FAST = { heirMs: 500, heirStepMs: 700, retryMs: 4000, claimMs: 300, hostOptions: { graceMs: 4000, vaultMs: 20, takeoverMs: 800 } };
/** Aynı odadaki oyuncular. */
export async function crowd(t, names, make = makePlayer) {
  const hub = fakeHub(), peers = fakePeers(), all = [];
  for (const n of names) all.push(await make(n, { bridge: hub, peers, ...FAST }));
  t.after(() => Promise.all(all.map((p) => p.stopAll?.())).then(() => Promise.all(all.map((p) => p.session.finish('test', { silent: true })))));
  await all[0].session.create();
  for (const p of all.slice(1)) await p.session.join(all[0].session.code);
  await until(() => all.every((p) => p.state?.members.length === names.length), 'herkes odada');
  return { all, hub, peers };
}

const shared = net();
/** Sunucusunu devredebilen oyuncu. opts.net: sahte ya da (boşsa) gerçek indirme; opts.real: gerçek sunucu. */
export async function gamer(name, opts) {
  const p = await mcPlayer(name, opts.bridge, opts.net ?? shared, opts), { peers } = opts;
  if (opts.real) Object.assign(p.server, opts.real);
  const box = peers.all.get(p.peerId);
  box.serve = async (req) => (req.t === 'dunya' ? p.worlds.offer(req.id, req.rev) : req.t === 'mcsTam' ? p.server.offer(req.oturum, null) : p.server.offer(req.oturum, req.no));
  p.optIn = false;
  p.handover = new McHandover({ dataDir: p.dataDir, mc: p.server, worlds: p.worlds, getAgent: () => p.session.agent, consent: () => p.optIn, tickMs: 60, everyMs: 700, waitMs: 5000, note: (l) => { (p.notes ??= []).push(l); },
    fetchFrom: async (peer, req, { dest, maxSize }) => {
      if (peers.off.has(peer) || peers.off.has(p.peerId)) throw new Error('KISI_YOK');
      const f = await peers.all.get(peer).serve(req);
      assert.ok(f.size <= maxSize);
      await fs.copyFile(f.file, dest);
      return { size: f.size, sha256: await hashFile(dest, 'sha256') };
    } });
  p.stopAll = async () => { p.handover.stop(); p.server.stopTimers(); };
  p.played = () => p.servers.log.filter((l) => l.includes('oynandi')).at(-1)?.split(' ').at(-1);
  p.play = async (n) => { p.server.command('oyna'); await until(() => p.played() === String(n), `oynandı ${n}`); };
  return p;
}
