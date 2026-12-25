// GitHub ve Microsoft Store paketlerinin ortak kısmı: Electron ile uygulamanın yalnızca izin verilen dosyaları.
import { packager } from '@electron/packager';
import fs from 'node:fs/promises';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..');
export const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
const cache = path.join(ROOT, '.indirilen', 'electron-cache');

/** Dönüş: { dir, files }. version verilirse .exe'nin sürümü o olur. */
export async function buildApp(out, { version } = {}) {
  // Yerelde inmiş Electron varsa onu kullan; yoksa packager resmî sürümü indirip doğrular.
  const zipFile = (await fs.readdir(cache, { recursive: true }).catch(() => [])).find((f) => /electron-v[\d.]+-win32-x64\.zip$/.test(f));
  const [dir] = await packager({
    dir: ROOT, out, overwrite: true, platform: 'win32', arch: 'x64', asar: false, prune: true, quiet: true,
    ...(version ? { appVersion: version } : {}),
    name: 'Nearlan', executableName: 'Nearlan', icon: path.join(ROOT, 'src/ui/icon.ico'),
    electronVersion: pkg.devDependencies.electron.replace(/^\D+/, ''),
    ...(zipFile ? { electronZipDir: path.dirname(path.join(cache, zipFile)) } : {}),
    win32metadata: { ProductName: 'Nearlan', FileDescription: 'Nearlan', CompanyName: 'Nearlan' },
    // Yalnızca burada izin verilenler pakete girer. (packager yolları "/" ile başlatır; kök için boş gelir.)
    ignore: (f) => f !== '' && !(
      f === '/package.json' || /^\/(src|recipes)($|\/)/.test(f) || f === '/node_modules' || f === '/node_modules/@number0'
      || (/^\/node_modules\/@number0\//.test(f) && !/^\/node_modules\/@number0\/iroh\/(src|test)($|\/)/.test(f))),
  });
  const appDir = path.join(dir, 'resources', 'app');
  for (const n of await fs.readdir(path.join(appDir, 'node_modules'))) if (n !== '@number0') await fs.rm(path.join(appDir, 'node_modules', n), { recursive: true });
  await fs.copyFile(path.join(ROOT, 'THIRD-PARTY.md'), path.join(dir, 'THIRD-PARTY.md'));
  await fs.cp(path.join(ROOT, 'docs', 'guide'), path.join(dir, 'guide'), { recursive: true });

  const files = await fs.readdir(dir, { recursive: true });
  const leak = files.filter((f) => /easytier|wintun|packet\.dll|windivert/i.test(path.basename(f)) && !f.endsWith('.js'));
  if (leak.length) throw new Error('pakette olmaması gereken dosya: ' + leak);

  const extra = (await fs.readdir(appDir)).filter((f) => !['src', 'recipes', 'node_modules', 'package.json'].includes(f));
  if (extra.length) throw new Error('pakette beklenmeyen: ' + extra);
  return { dir, files };
}
