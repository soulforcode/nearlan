// EasyTier'in resmî sürümünü ilk açılışta indirir. Pakete koymuyoruz: içindeki Packet.dll'in
// yeniden dağıtım izni belirsiz. WinDivert sürücüsü ise hiç çıkarılmaz.
import fs from 'node:fs/promises';
import path from 'node:path';
import { downloadVerified, sha256File, unzip } from './download.js';

export const ENGINE = {
  version: '2.7.2',
  url: 'https://github.com/EasyTier/EasyTier/releases/download/v2.7.2/easytier-windows-x86_64-v2.7.2.zip',
  sha256: 'db80fa6721df18cd2a11df9a9ee5061fc39d6ce2ffca005f213eb2b5d9c8bc95',
  boyut: 42236689,
  files: {
    'easytier-core.exe': 'e0b4c1fdb1041e179235451ad6433d691e4b2978e87e8c762db48cb7baa747a9',
    'easytier-cli.exe': '2fe5d84768fa6e9942715310306f6759fc108a8f7715a446ac9e75eb6d3ac611',
    'wintun.dll': 'e5da8447dc2c320edc0fc52fa01885c103de8c118481f683643cacc3220dafce',
    'Packet.dll': 'c7c03a87eac7243ccbe331554624b18803010b740e311fc8cfddb573096eacac',
  },
};

/** Basit bağlantı ağ kartı kurmaz; Store sürümü sürücü dosyasını hiç almaz. */
const wanted = (noDriver) => Object.entries(ENGINE.files).filter(([name]) => !noDriver || name !== 'wintun.dll');

export async function engineReady(dir, { noDriver = false } = {}) {
  for (const [name, sha] of wanted(noDriver)) {
    if ((await sha256File(path.join(dir, name)).catch(() => null)) !== sha) return false;
  }
  return true;
}

export async function ensureEngine({ dir, cacheDir, noDriver = false, onProgress, signal }) {
  if (await engineReady(dir, { noDriver })) return;
  const names = new Set(wanted(noDriver).map(([name]) => name));
  const zip = path.join(cacheDir, ENGINE.sha256);
  await downloadVerified({ ...ENGINE, dest: zip, onProgress, signal });
  await fs.rm(dir, { recursive: true, force: true });
  await unzip(zip, dir, { select: (n) => { const b = n.split('/').pop(); return names.has(b) ? b : null; } });
  // Antivirüs dosyayı sessizce silmiş olabilir; yeniden bak.
  if (!(await engineReady(dir, { noDriver }))) throw new Error('AG_DOSYASI_YOK');
  await fs.rm(zip, { force: true });
}
