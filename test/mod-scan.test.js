// Mod taraması ve çakışma uyarısı. Zararlı örnekler yalnız yazılardan oluşur; çalışan bir kod içermez.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { HandMods } from '../src/core/hand-mods.js';
import { findClashes } from '../src/core/mod-clash.js';
import { readModFile } from '../src/core/mod-file.js';
import { KNOWN, ModGuard, blank, hiddenTexts, judgeClass, readClass, scanJar, verdict } from '../src/core/mod-scan.js';
import { ModManager } from '../src/core/mods.js';
import { makeZip, tmp, until } from './helpers.js';

const u2 = (n) => Buffer.from([n >> 8, n & 255]);
/** Sabitleri olan, kodu olmayan sınıf dosyası. */
function cls({ texts = [], calls = [], names = [], code = Buffer.alloc(0) } = {}) {
  const pool = [], put = (...b) => pool.push(Buffer.concat(b)), utf = (s) => { const b = Buffer.from(s); return put(Buffer.from([1]), u2(b.length), b); };
  for (const s of texts) { const i = utf(s); put(Buffer.from([8]), u2(i)); }
  for (const c of calls) { const [, own, name, desc] = /^(.+)\.([^.(]+)(\(.*)$/.exec(c), o = utf(own); const k = put(Buffer.from([7]), u2(o)), n = utf(name), d = utf(desc), nt = put(Buffer.from([12]), u2(n), u2(d)); put(Buffer.from([10]), u2(k), u2(nt)); }
  names.forEach(utf);
  return Buffer.concat([Buffer.from([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 52]), u2(pool.length + 1), ...pool, code, Buffer.alloc(8)]);
}
/** new byte[]{…} dizilişi */
const spelled = (s) => Buffer.concat([...Buffer.from(s)].map((c, i) => Buffer.from([0x59, ...(i < 6 ? [i + 3] : [0x10, i]), 0x10, c, 0x54])));
const judge = (...list) => { const f = blank(); for (const o of list) judgeClass(readClass(cls(o)), f); return verdict(f); };

test('tarama: sınıf dosyası okunur, gizli yazı çözülür', () => {
  const c = readClass(cls({ texts: ['merhaba'], calls: ['java/net/URL.openStream()Ljava/io/InputStream;'], names: ['ad'], code: spelled('http://ornek.invalid/x') }));
  assert.deepEqual([c.texts, [...c.calls], c.names.includes('ad')], [['merhaba'], ['java/net/URL.openStream()Ljava/io/InputStream;'], true]);
  assert.deepEqual(hiddenTexts(c.code), ['http://ornek.invalid/x']);
  assert.equal(readClass(Buffer.from('sınıf değil, düz yazı')), null);
  assert.equal(readClass(cls({ texts: ['uzun bir yazı'] }).subarray(0, 18)), null, 'yarım dosya');
});

test('tarama: zararlı, şüpheli ve temiz ayrılır', () => {
  const BYTES = 'java/lang/String.<init>([B)V', LOADER = 'java/net/URLClassLoader.<init>([Ljava/net/URL;)V', OPEN = 'java/net/URL.openStream()Ljava/io/InputStream;', EXEC = 'java/lang/Runtime.exec(Ljava/lang/String;)Ljava/lang/Process;', HOOK = 'https://discord.com/api/webhooks/123456789012345678/abc';
  assert.deepEqual(judge({ texts: ['neko.run'] }), { k: 'zararli', why: ['bilinen'] });
  assert.equal(judge({ calls: [BYTES, LOADER], code: spelled('http://10.11.12.13/dl') }).k, 'zararli', 'gizli adresten program indiriyor');
  assert.equal(judge({ texts: ['\\discord\\Local Storage\\leveldb', 'Login Data'] }, { calls: [OPEN] }).k, 'zararli', 'parolaları okuyup internete çıkıyor');
  assert.equal(judge({ texts: [HOOK], names: ['getAccessToken'] }).k, 'zararli', 'oturumu webhook ile yolluyor');
  assert.deepEqual(judge({ texts: [HOOK] }), { k: 'supheli', why: ['webhook'] });
  assert.deepEqual(judge({ texts: ['powershell -c x'], calls: [EXEC] }), { k: 'supheli', why: ['komut'] });
  assert.deepEqual(judge({ texts: [Buffer.from('https://ornek.invalid/a').toString('base64')] }), { k: 'supheli', why: ['gizli'] });
  assert.deepEqual(judge({ calls: [LOADER, OPEN] }), { k: 'supheli', why: ['uzaktan'] });
  // Olağan modların yaptıkları
  for (const o of [{ calls: [LOADER] }, { calls: [OPEN], texts: ['https://ornek.invalid/surum.json'] }, { calls: [EXEC], texts: ['rundll32 url.dll,FileProtocolHandler'] }, { texts: ['https://discord.com/api/webhooks/', 'minecraft:stone', 'net.minecraft.client.main.Main'] }, { names: ['getAccessToken'], calls: [OPEN] }, { calls: [BYTES], code: spelled('merhaba dünya') }]) assert.deepEqual(judge(o), { k: 'temiz', why: [] }, JSON.stringify(o.texts ?? o.calls));
});

test('tarama: içteki .jar da okunur, bozuk dosya "temiz" sayılmaz', async () => {
  const d = await tmp('tara'), at = (n) => path.join(d, n);
  await fs.writeFile(at('a.jar'), makeZip([['META-INF/jars/ic.jar', makeZip([['a/B.class', cls({ texts: ['connect.skyrage.de'] })]])]]));
  await fs.writeFile(at('b.jar'), makeZip([['a/B.class', cls({ texts: ['iyi'] })]]));
  await fs.writeFile(at('c.jar'), 'zip değil');
  await fs.writeFile(at('d.jar'), makeZip([['kur.vbs', 'x']]));
  assert.deepEqual([(await scanJar(at('a.jar'))).k, (await scanJar(at('b.jar'))).k, (await scanJar(at('c.jar'))).k, (await scanJar(at('d.jar'))).why], ['zararli', 'temiz', 'yok', ['dosya']]);
  const g = new ModGuard({ dataDir: d });
  assert.equal((await g.check(at('a.jar'), 'x')).k, 'zararli', 'ayrı iş parçacığında');
  await until(() => fs.stat(path.join(d, 'tarama.json')).catch(() => null), 'kaydedildi');
  const again = new ModGuard({ dataDir: d, scan: () => { throw new Error('yeniden okunmamalı'); } });
  await again.load();
  assert.equal((await again.check('yok', 'x')).k, 'zararli');
  await g.stop();
});

/** Küçük Modrinth: a temiz, b şüpheli, c zararlı, d çok bilinen ama şüpheli iz taşıyan. */
async function setup(judgeFn) {
  const base = await tmp('tarama'), mc = path.join(base, '.minecraft'), id = (n) => n.padEnd(8, '0'), HOOK = 'https://discord.com/api/webhooks/123456789012345678/abc';
  const jar = (n, o) => makeZip([['fabric.mod.json', JSON.stringify({ schemaVersion: 1, id: n, version: '1' })], ['a/B.class', cls(o)]]);
  const bodies = { a: jar('a', { texts: ['iyi'] }), b: jar('b', { texts: [HOOK] }), c: jar('c', { texts: ['neko.run'] }), d: jar('d', { texts: [HOOK] }), e: jar('e', { texts: ['iyi'] }) };
  const v = Object.entries(bodies).map(([n, body]) => ({ id: id(`v${n}`), project_id: id(n), name: n, version_number: '1', version_type: 'release', loaders: ['fabric'], game_versions: ['1.21'], dependencies: n === 'e' ? [{ dependency_type: 'incompatible', project_id: id('a') }] : [], files: [{ primary: true, filename: `${n}.jar`, url: `https://cdn.modrinth.com/${n}`, size: body.length, hashes: { sha512: createHash('sha512').update(body).digest('hex') } }] }));
  const fetcher = async (url) => {
    const u = new URL(url), p = u.pathname;
    if (p === '/v2/tag/game_version') return [{ version: '1.21', version_type: 'release', date: '2026-01-01' }];
    if (p.endsWith('/version')) return v.filter((x) => x.project_id === p.split('/')[3]);
    if (p === '/v2/projects') return JSON.parse(u.searchParams.get('ids')).map((i) => ({ id: i, title: i[0].toUpperCase(), downloads: i[0] === 'd' ? KNOWN : 1200 }));
    if (p === '/v2/version_files') return {};
    if (p.includes('/profile/')) return { id: 'fabric-loader-0.20.1-1.21', inheritsFrom: '1.21', mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient', libraries: [] };
    if (p.includes('/loader/')) return [{ loader: { version: '0.20.1', stable: true } }];
    throw new Error(url);
  };
  const seen = [];
  const download = async ({ url, dest }) => { seen.push(path.basename(dest)); await fs.writeFile(dest, bodies[url.at(-1)]); };
  await fs.mkdir(path.join(mc, 'saves'), { recursive: true });
  const guard = new ModGuard({ dataDir: path.join(base, 'veri'), scan: scanJar }), m = new ModManager({ dataDir: path.join(base, 'veri'), defaultDir: mc, fetcher, download, guard, judge: judgeFn });
  await m.load();
  await m.open();
  return { m, mc, id, seen, bodies, jars: async () => (await fs.readdir(path.join(mc, 'mods')).catch(() => [])).sort() };
}

test('kurulum: zararlı kurulmaz, şüpheli sorulur, çok bilinen taranmaz', async () => {
  const s = await setup(), { m, id } = s;
  await m.add(id('a'));
  assert.deepEqual([await s.jars(), s.seen, m.view().mods[0].safe.k], [['a.jar'], ['a.jar.nearlan-tara'], 'temiz'], 'tarama bitene kadar oyunun yükleyeceği adı almaz');
  await assert.rejects(m.add(id('c')), /MOD_ZARARLI/);
  assert.deepEqual([await s.jars(), m.view().doubt.bad, m.view().doubt.list[0].title, m.busy], [['a.jar'], true, 'C', null]);
  m.decide(false);
  assert.equal(m.view().doubt, null);
  const no = m.add(id('b')).catch((e) => e.message);
  await until(() => m.view().doubt, 'soruldu');
  assert.deepEqual([m.view().doubt.bad, m.view().doubt.list[0].why], [false, ['webhook']]);
  m.decide(false);
  assert.equal(await no, 'MOD_ISTENMEDI');
  assert.deepEqual([await s.jars(), m.state.installed.length], [['a.jar'], 1]);
  const yes = m.add(id('b'));
  await until(() => m.view().doubt, 'yine soruldu');
  m.decide(true);
  await yes;
  assert.deepEqual([await s.jars(), m.view().danger, m.view().mods.find((x) => x.title === 'B').safe], [['a.jar', 'b.jar'], [], { k: 'supheli', why: ['webhook'], trusted: true }]);
  await m.add(id('d'));
  assert.equal(m.view().mods.find((x) => x.title === 'D').safe.k, 'safe');
  assert.equal(m.guard.files.has(m.state.mods.find((x) => x.title === 'D').sha512), false, 'çok bilinen mod taranmadı');
});

test('klasördeki ve elle indirilen dosyalar da taranır', async (t) => {
  const s = await setup(async () => false), { m } = s;
  await fs.mkdir(path.join(s.mc, 'mods'), { recursive: true });
  await fs.writeFile(path.join(s.mc, 'mods', 'elden.jar'), s.bodies.c);
  await fs.writeFile(path.join(s.mc, 'mods', 'x.jar.nearlan-tara'), 'yarım');
  await m.load();
  assert.deepEqual(await s.jars(), ['elden.jar'], 'yarım kalan tarama temizlenir');
  await m.sweep();
  assert.deepEqual(m.view().danger.map((x) => [x.file, x.k]), [['elden.jar', 'zararli']]);
  const down = await tmp('inen'), hand = new HandMods({ mods: m, downloads: () => down });
  t.after(() => hand.stop());
  await fs.writeFile(path.join(down, 'b.jar'), s.bodies.b);
  await hand.pick(path.join(down, 'b.jar'));
  assert.equal(hand.view().found[0].safe.k, 'supheli');
  await assert.rejects(hand.add(hand.view().found[0].key), /MOD_ISTENMEDI/);
  assert.deepEqual(await s.jars(), ['elden.jar']);
});

test('çakışma: kurulmadan önce ve kuruluyken söylenir', async () => {
  const s = await setup();
  await s.m.add(s.id('a'));
  assert.deepEqual((await s.m.needs(s.id('e'))).clash.map((c) => [c.why, c.mods.map((x) => x.title)]), [['istemiyor', ['E', 'A']]]);
  assert.deepEqual((await s.m.needs(s.id('b'))).clash, []);
  const f = (...l) => findClashes(l.map((x) => ({ number: '1', ...x }))).map((c) => c.why);
  assert.deepEqual(f({ title: 'OptiFine' }, { title: 'Sodium' }), ['ayni']);
  assert.deepEqual(f({ title: 'Sodium Extra' }, { title: 'OptiFine' }), []);
  assert.deepEqual(f({ title: 'CorgiLib', number: 'Forge-1.20.1-4.0.3.6' }, { title: "Oh The Trees You'll Grow", number: '1.20.1-1.7.4' }), ['bellek']);
  assert.deepEqual(f({ title: 'CorgiLib', number: '4.0.3.7' }, { title: "Oh The Trees You'll Grow", number: '1.7.4' }), [], 'düzeltilmiş sürümde uyarılmaz');
  assert.deepEqual(f({ title: 'x', ids: new Set(['divinerpg']), number: '1.10.7.5' }), ['portal']);
  const d = await tmp('cakisma'), at = path.join(d, 'a.jar');
  await fs.writeFile(at, makeZip([['fabric.mod.json', JSON.stringify({ id: 'a', version: '1', breaks: { eski: '<2.0', hep: '*' } })]]));
  const a = await readModFile(at), me = { title: 'A', ids: new Set(['a']), breaks: a.breaks.fabric }, other = (id, number) => ({ title: id, number, ids: new Set([id]) });
  assert.deepEqual([f(me, other('eski', '1.5')), f(me, other('eski', '2.1')), f(me, other('hep', '9')), f(me, other('eski', 'garip'))], [['istemiyor'], [], ['istemiyor'], []]);
});
