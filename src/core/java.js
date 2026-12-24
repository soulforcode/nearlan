// Java bulma ve indirme. Önce Minecraft Launcher'ın kendi Java'sına bakılır, yoksa Eclipse Temurin'in resmî paketi iner ve özetiyle doğrulanır.
import fs from 'node:fs/promises';
import path from 'node:path';
import { unzip } from './download.js';

const MAX_JAVA = 200 * 1024 * 1024;
const exists = async (f) => Boolean(await fs.stat(f).catch(() => null));
/** Resmî paketi yayımlanan sürümler; aradakiler bir üsttekiyle çalışır. */
const RELEASED = [8, 11, 17, 21, 25];
export const releasedJava = (need) => RELEASED.find((v) => v >= need) ?? need;

/** Bilgisayardaki uygun Java. exact: yalnız o sürüm (eski Minecraft yeni Java ile açılmaz). */
export async function findJava(roots, need, exact = false) {
  let best = null;
  for (const root of roots) {
    for (const name of await fs.readdir(root).catch(() => [])) {
      for (const home of [path.join(root, name, 'windows-x64', name), path.join(root, name)]) {
        const major = Number((await fs.readFile(path.join(home, 'release'), 'utf8').catch(() => '')).match(/^JAVA_VERSION="(?:1\.(?=8))?(\d+)/m)?.[1] ?? 0);
        const fits = exact ? major === need || major === releasedJava(need) : major >= need;
        if (fits && major > (best?.major ?? 0) && await exists(path.join(home, 'bin', 'java.exe'))) best = { major, exe: path.join(home, 'bin', 'java.exe') };
      }
    }
  }
  return best?.exe ?? null;
}

/** roots: bakılacak yerler; own: indirilenin duracağı klasör; work: geçici klasör. */
export async function getJava({ roots, own, work, need, exact = false, fetcher, download, step, signal }) {
  const found = await findJava([...roots, own], need, exact);
  if (found) return found;
  const v = releasedJava(need);
  const pkg = (await fetcher(`https://api.adoptium.net/v3/assets/latest/${v}/hotspot?architecture=x64&image_type=jre&os=windows&vendor=eclipse`))?.[0]?.binary?.package;
  if (!pkg || !String(pkg.link).startsWith(`https://github.com/adoptium/temurin${v}-binaries/releases/download/`) || !/^[0-9a-f]{64}$/.test(pkg.checksum) || !(pkg.size > 0 && pkg.size < MAX_JAVA)) throw new Error('JAVA_YOK');
  const zip = path.join(work, 'java.zip'), out = path.join(work, 'java'), home = path.join(own, `temurin-${v}`);
  await download({ url: pkg.link, sha256: pkg.checksum, boyut: pkg.size, dest: zip, signal, onProgress: (p) => step('Kurulum için Java indiriliyor', p * 100) });
  await fs.rm(out, { recursive: true, force: true });
  await unzip(zip, out, { select: (n) => n.split('/').slice(1).join('/') || null, maxTotal: 1024 ** 3 });
  await fs.rm(zip, { force: true });
  await fs.mkdir(own, { recursive: true });
  await fs.rm(home, { recursive: true, force: true });
  // Antivirüs yeni açılan dosyaları kısa süre tutabilir.
  for (let i = 0; ; i++) {
    try { await fs.rename(out, home); break; } catch (e) { if (i === 9) throw new Error('JAVA_YOK', { cause: e }); await new Promise((r) => setTimeout(r, 500)); }
  }
  const exe = await findJava([own], need, exact);
  if (!exe) throw new Error('JAVA_YOK');
  return exe;
}
