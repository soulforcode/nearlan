// Taşınabilir paketi üretir: paket/Nearlan-win32-x64/ ve paket/Nearlan-<sürüm>-windows.zip
import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
const out = path.join(ROOT, 'paket');
const cache = path.join(ROOT, '.indirilen', 'electron-cache');
// Yerelde inmiş Electron varsa onu kullan; yoksa packager resmî sürümü indirip doğrular.
const zipFile = (await fs.readdir(cache, { recursive: true }).catch(() => [])).find((f) => /electron-v[\d.]+-win32-x64\.zip$/.test(f));

const [dir] = await packager({
  dir: ROOT, out, overwrite: true, platform: 'win32', arch: 'x64', asar: false, prune: true, quiet: true,
  name: 'Nearlan', executableName: 'Nearlan', icon: path.join(ROOT, 'src/ui/simge.ico'),
  electronVersion: pkg.devDependencies.electron.replace(/^\D+/, ''),
  ...(zipFile ? { electronZipDir: path.dirname(path.join(cache, zipFile)) } : {}),
  win32metadata: { ProductName: 'Nearlan', FileDescription: 'Nearlan', CompanyName: 'Nearlan' },
  // Yalnızca burada izin verilenler pakete girer. (packager yolları "/" ile başlatır; kök için boş gelir.)
  ignore: (f) => f !== '' && !(
    f === '/package.json' || /^\/(src|tarifler)($|\/)/.test(f) || f === '/node_modules' || f === '/node_modules/@number0'
    || (/^\/node_modules\/@number0\//.test(f) && !/^\/node_modules\/@number0\/iroh\/(src|test)($|\/)/.test(f))),
});
const appDir = path.join(dir, 'resources', 'app');
for (const n of await fs.readdir(path.join(appDir, 'node_modules'))) if (n !== '@number0') await fs.rm(path.join(appDir, 'node_modules', n), { recursive: true });
await fs.copyFile(path.join(ROOT, 'THIRD-PARTY.md'), path.join(dir, 'THIRD-PARTY.md'));
await fs.cp(path.join(ROOT, 'docs', 'guide'), path.join(dir, 'guide'), { recursive: true });

const all = await fs.readdir(dir, { recursive: true });
const leak = all.filter((f) => /easytier|wintun|packet\.dll|windivert/i.test(path.basename(f)) && !f.endsWith('.js'));
if (leak.length) throw new Error('pakette olmaması gereken dosya: ' + leak);

const extra = (await fs.readdir(appDir)).filter((f) => !['src', 'tarifler', 'node_modules', 'package.json'].includes(f));
if (extra.length) throw new Error('pakette beklenmeyen: ' + extra);

const zip = path.join(out, `Nearlan-beta-v${pkg.version.replace(/\.0$/, '')}-windows.zip`);
await fs.rm(zip, { force: true });
execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-c', '-f', zip, '-C', out, path.basename(dir)]);
const buf = await fs.readFile(zip);
console.log(dir, all.length, 'dosya');
console.log(zip, (buf.length / 1e6).toFixed(0), 'MB', createHash('sha256').update(buf).digest('hex'));
