// Microsoft Store sürümü: sürücüsüz ağ dosyaları ve klasör denetimi.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { packageFamily, writesArePrivate } from '../src/core/store-check.js';
import { ENGINE, engineReady } from '../src/core/engine.js';
import { tmp } from './helpers.js';

const EXE = 'C:\\Program Files\\WindowsApps\\12345Ad.Nearlan_1.0.0.0_x64__abcdefghjkmnp\\app\\Nearlan.exe';

test('Store paketinin kimliği yoldan okunur', () => {
  assert.equal(packageFamily(EXE), '12345Ad.Nearlan_abcdefghjkmnp');
  assert.equal(packageFamily('C:\\Oyunlar\\Nearlan-win32-x64\\Nearlan.exe'), null);
});

test('AppData yazmasının uygulamaya özel yere gidip gitmediği anlaşılır', async (t) => {
  const base = await tmp('store'), roaming = path.join(base, 'Roaming'), local = path.join(base, 'Local'), mc = path.join(roaming, '.minecraft'), o = { exe: EXE, roaming, local };
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  await fs.mkdir(mc, { recursive: true });
  assert.equal(await writesArePrivate(mc, { ...o, exe: 'C:\\Nearlan.exe' }), null, 'paket dışında bakılmaz');
  assert.equal(await writesArePrivate(path.join(base, 'yok'), o), null);
  assert.equal(await writesArePrivate(base, o), false, 'AppData dışı etkilenmez');
  assert.equal(await writesArePrivate(mc, o), false, 'gerçek klasöre yazıldı');
  // Windows'un yönlendirmesi gibi: özel klasör aslında aynı yer.
  await fs.mkdir(path.join(local, 'Packages', packageFamily(EXE), 'LocalCache', 'Roaming'), { recursive: true });
  await fs.symlink(mc, path.join(local, 'Packages', packageFamily(EXE), 'LocalCache', 'Roaming', '.minecraft'), 'junction');
  assert.equal(await writesArePrivate(mc, o), true);
  assert.deepEqual(await fs.readdir(mc), [], 'deneme dosyası kalmaz');
});

test('Store sürümü sürücü dosyası istemez, tam ağ ister', async (t) => {
  const dir = await tmp('store'), old = ENGINE.files, { createHash } = await import('node:crypto'), sha = (s) => createHash('sha256').update(s).digest('hex');
  ENGINE.files = { 'easytier-core.exe': sha('a'), 'wintun.dll': sha('b') };
  t.after(() => { ENGINE.files = old; return fs.rm(dir, { recursive: true, force: true }); });
  await fs.writeFile(path.join(dir, 'easytier-core.exe'), 'a');
  assert.equal(await engineReady(dir), false);
  assert.equal(await engineReady(dir, { noDriver: true }), true);
});
