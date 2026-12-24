// Launcher bulma: sahte Başlat menüsü, masaüstü ve klasörlerle. Hiçbir launcher açılmaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { STORE, choose, findLaunchers, recognize, usable } from '../src/core/launchers.js';
import { tmp } from './helpers.js';

async function pc(files) {
  const base = await tmp('launcher');
  for (const f of files) { const p = path.join(base, f); await fs.mkdir(path.dirname(p), { recursive: true }); await fs.writeFile(p, ''); }
  return { base, env: { appData: path.join(base, 'roaming'), localAppData: path.join(base, 'local'), programFilesX86: path.join(base, 'x86'), menus: [path.join(base, 'menu'), path.join(base, 'yok')], desktops: [path.join(base, 'masa')] } };
}
const ids = (l) => l.map((x) => x.id);

test('launcher: adından tanınır, kurulum programı ve başka programlar sayılmaz', () => {
  for (const [f, id] of [['TLauncher.lnk', 'tlauncher'], ['TLauncher.exe', 'tlauncher'], ['Minecraft Launcher.lnk', 'resmi'], ['SKlauncher-3.2.jar', 'sklauncher'], ['Prism Launcher.lnk', 'prism'], ['Modrinth App.lnk', 'modrinth'], ['CurseForge.lnk', 'curseforge'], ['Lunar Client.lnk', 'lunar']]) assert.equal(recognize(f)?.[0], id, f);
  for (const f of ['TLauncher-Installer-1.6.exe', 'Uninstall TLauncher.lnk', 'MinecraftInstaller.exe', 'Prism Launcher Setup.exe', 'TLauncher.txt', 'Epic Games Launcher.lnk', 'Rockstar Games Launcher.lnk', 'Whiplash Launcher.lnk', 'Minecraft Server.lnk', '']) assert.equal(recognize(f), null, f);
});

test('launcher: bilinen yerler, menü ve masaüstü; aynısı iki kez çıkmaz', async () => {
  const { base, env } = await pc([`local/Packages/${STORE}/x`, 'roaming/.minecraft/TLauncher.exe', 'menu/TLauncher.lnk', 'menu/Prism/Prism Launcher.lnk', 'menu/Oyunlar/TLauncher Installer.lnk', 'masa/Lunar Client.lnk', 'masa/klasör/ATLauncher.lnk']);
  const l = await findLaunchers(env);
  assert.deepEqual(ids(l).sort(), ['lunar', 'prism', 'resmi', 'tlauncher'], 'masaüstündeki klasörlerin içine bakılmaz');
  assert.equal(l.find((x) => x.id === 'resmi').file, null, 'Store sürümü');
  assert.equal(l.find((x) => x.id === 'tlauncher').file, path.join(base, 'roaming/.minecraft/TLauncher.exe'));
  assert.deepEqual(l.filter((x) => x.own).map((x) => x.id).sort(), ['lunar', 'prism']);
  assert.deepEqual(await findLaunchers({}), [], 'hiçbir şey bilinmiyorsa boş döner');
});

test('launcher: kişinin gösterdiği dosya; silinince listeden düşer', async () => {
  const { base, env } = await pc(['oyun/Bizim Launcher.exe', 'oyun/not.txt']), custom = path.join(base, 'oyun/Bizim Launcher.exe');
  assert.deepEqual(await findLaunchers({ ...env, custom }), [{ id: 'kendi', name: 'Bizim Launcher', own: false, file: custom }]);
  for (const f of [path.join(base, 'oyun/not.txt'), path.join(base, 'oyun'), 'Bizim Launcher.exe', path.join(base, 'yok.exe'), null, 5]) assert.equal(await usable(f), false, String(f));
  await fs.rm(custom);
  assert.deepEqual(await findLaunchers({ ...env, custom }), []);
});

test('launcher: tek olan ya da seçilen açılır, belli değilse sorulur', () => {
  const a = { id: 'resmi' }, b = { id: 'tlauncher' };
  assert.equal(choose([a], null), a);
  assert.equal(choose([a, b], null), null);
  assert.equal(choose([a, b], 'tlauncher'), b);
  assert.equal(choose([a, b], 'kendi'), null, 'seçilen artık yoksa yeniden sorulur');
  assert.equal(choose([], 'resmi'), null);
});
