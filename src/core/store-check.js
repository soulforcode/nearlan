// Windows, Store uygulamasının AppData'ya yazdığı yeni dosyaları yalnız o uygulamanın gördüğü bir klasöre koyabilir.
// O zaman Minecraft, Nearlan'ın kurduğu modları göremez. Burada küçük bir dosyayla gerçekte ne olduğuna bakılır.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

/** "…\\WindowsApps\\Ad_1.0.0.0_x64__ozet\\app\\Nearlan.exe" -> "Ad_ozet"; paket içinde değilse null. */
export function packageFamily(exe) {
  const m = /\\WindowsApps\\([^\\_]+)_[^\\]*_([a-z0-9]{13})\\/i.exec(exe);
  return m && `${m[1]}_${m[2]}`;
}

/** true: yazılanı başka program göremez, false: gerçek klasöre gidiyor, null: anlaşılamadı. */
export async function writesArePrivate(dir, { exe = process.execPath, family = packageFamily(exe), roaming = process.env.APPDATA, local = process.env.LOCALAPPDATA } = {}) {
  if (!family || !roaming || !local || !(await fs.stat(dir).catch(() => null))) return null;
  const inside = [[roaming, 'Roaming'], [local, 'Local']].map(([root, name]) => [path.relative(root, dir), name]).find(([rel]) => !rel.startsWith('..') && !path.isAbsolute(rel));
  if (!inside) return false;
  const name = `.nearlan-${randomUUID()}`, file = path.join(dir, name);
  try {
    await fs.writeFile(file, '');
    return Boolean(await fs.stat(path.join(local, 'Packages', family, 'LocalCache', inside[1], inside[0], name)).catch(() => null));
  } catch { return null; } finally { await fs.rm(file, { force: true }).catch(() => {}); }
}
