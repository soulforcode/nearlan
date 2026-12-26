// Türkçe Windows'ta launcher profiline eklenen Java seçenekleri: kişinin yazdığı korunur, sürüm değişince yenilenir.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { dotlessI, launcherDefaults } from '../src/core/jvm-args.js';
import { ModManager } from '../src/core/mods.js';
import { tmp } from './helpers.js';

const EN = '-Duser.language=en -Duser.country=US';
const NEW = { arguments: { 'default-user-jvm': [
  { value: ['-XX:MaxRAMPercentage=25'] },
  { rules: [{ action: 'allow', os: { name: 'osx' } }, { action: 'allow', os: { name: 'windows', versionRange: { min: '10.0.17134' } } }], value: ['-XX:+UseZGC'] },
  { rules: [{ action: 'allow', os: { name: 'windows', versionRange: { max: '10.0.17134' } } }], value: ['-XX:+UseG1GC'] },
  { rules: [{ action: 'allow', os: { name: 'linux' } }], value: '-Dlinux' }, '-Kötü "x" & y',
] } };
async function setup({ profile, locales = ['en-US', 'tr-TR'] } = {}) {
  const base = await tmp('jvm'), mc = path.join(base, '.minecraft'), file = path.join(mc, 'launcher_profiles.json');
  for (const [id, j] of Object.entries({ '26.4.1': NEW, 'fabric-26': { inheritsFrom: '26.4.1' }, '1.20.1': {}, 'forge-1.20.1': { inheritsFrom: '1.20.1' }, 'fabric-27': { inheritsFrom: '27.1' } })) {
    await fs.mkdir(path.join(mc, 'versions', id), { recursive: true });
    await fs.writeFile(path.join(mc, 'versions', id, `${id}.json`), JSON.stringify(j));
  }
  const other = { name: 'Benim', lastVersionId: 'latest-release' };
  await fs.writeFile(file, JSON.stringify({ profiles: { benim: other, ...(profile ? { nearlan: profile } : {}) } }));
  const open = async () => { const m = new ModManager({ dataDir: path.join(base, 'veri'), defaultDir: mc, locales }); await m.load(); return m; };
  const read = async () => { const p = JSON.parse(await fs.readFile(file, 'utf8')).profiles; assert.deepEqual(p.benim, other, 'diğer profiller aynı kalır'); return p.nearlan; };
  return { mc, open, read, file };
}

test('java seçenekleri: launcher\'ın kendi seçimi sürüme göre bulunur', async () => {
  const { mc } = await setup();
  assert.deepEqual(await launcherDefaults(mc, 'fabric-26', '10.0.26300'), ['-XX:MaxRAMPercentage=25', '-XX:+UseZGC']);
  assert.deepEqual(await launcherDefaults(mc, '26.4.1', '10.0.10240'), ['-XX:MaxRAMPercentage=25', '-XX:+UseG1GC']);
  assert.equal((await launcherDefaults(mc, 'forge-1.20.1'))[0], '-Xmx2G');
  assert.deepEqual(await launcherDefaults(mc, 'fabric-27'), [], 'inmemiş yeni sürüm');
  assert.deepEqual([['tr-TR'], ['en-US', 'az-Latn-AZ'], ['en-US'], ['trv-TW'], []].map(dotlessI), [true, true, false, false, false]);
});

test('java seçenekleri: yeni profile eklenir, sürüm değişince yenilenir, ikinci kez yazılmaz', async () => {
  const s = await setup(), m = await s.open();
  assert.equal(await s.read(), undefined, 'profil yokken açılışta eklenmez');
  await m.selectProfile('fabric-26'); await m.save();
  assert.ok((await s.read()).javaArgs.includes('MaxRAMPercentage=25') && (await s.read()).javaArgs.endsWith(EN));
  const again = await s.open(); // seçim yeniden açılışta da hatırlanır
  await again.selectProfile('forge-1.20.1'); await again.save();
  const { javaArgs, lastVersionId } = await s.read();
  assert.equal(lastVersionId, 'forge-1.20.1');
  assert.ok(javaArgs.startsWith('-Xmx2G ') && !javaArgs.includes('MaxRAMPercentage'), javaArgs);
  assert.equal(javaArgs.split('user.language').length, 2);
  const before = (await fs.stat(s.file)).mtimeMs;
  await s.open();
  assert.equal((await fs.stat(s.file)).mtimeMs, before);
});

test('java seçenekleri: eski profil açılışta tamamlanır, kişinin yazdığı korunur', async () => {
  const s = await setup({ profile: { name: 'Nearlan', lastVersionId: 'forge-1.20.1', lastUsed: 'x', javaArgs: '-Xmx8G' } });
  const m = await s.open();
  assert.deepEqual(await s.read(), { name: 'Nearlan', lastVersionId: 'forge-1.20.1', lastUsed: 'x', javaArgs: `-Xmx8G ${EN}`, icon: 'Crafting_Table', type: 'custom', created: (await s.read()).created });
  await m.selectProfile('fabric-26');
  assert.equal((await s.read()).javaArgs, `-Xmx8G ${EN}`, 'elle yazılan sürüm değişince de kalır');
  const own = await setup({ profile: { lastVersionId: 'forge-1.20.1', javaArgs: '-Xmx4G -Duser.language=de' } });
  await own.open();
  assert.equal((await own.read()).javaArgs, '-Xmx4G -Duser.language=de');
  const plain = await setup({ profile: { lastVersionId: 'forge-1.20.1' } });
  await plain.open();
  assert.ok((await plain.read()).javaArgs.startsWith('-Xmx2G '));
});

test('java seçenekleri: başka dildeki Windows\'ta hiçbir şey değişmez', async () => {
  const s = await setup({ locales: ['en-US', 'de-DE'], profile: { lastVersionId: 'forge-1.20.1' } }), m = await s.open();
  await m.selectProfile('fabric-26');
  const p = await s.read();
  assert.deepEqual([p.lastVersionId, 'javaArgs' in p], ['fabric-26', false]);
});
