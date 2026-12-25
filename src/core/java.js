// Java bulma ve indirme. Önce Minecraft Launcher'ın kendi Java'sına bakılır, yoksa Launcher'ın da kullandığı Java Mojang'dan iner ve her dosyası özetiyle doğrulanır.
import fs from 'node:fs/promises';
import path from 'node:path';
import { safeParts } from './download.js';

const LIST = 'https://piston-meta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json';
const META = 'https://piston-meta.mojang.com/', DATA = 'https://piston-data.mojang.com/';
const MAX_JAVA = 400 * 1024 * 1024, MAX_FILES = 5000, LINES = 8;
const exists = async (f) => Boolean(await fs.stat(f).catch(() => null));
/** Mojang'ın yayımladığı sürümler; aradakiler bir üsttekiyle çalışır. */
const RELEASED = [8, 17, 21, 25];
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

/** Mojang'ın listesinden: { url, sha1, size } ya da null. */
function pick(list, v) {
  for (const [name, all] of Object.entries(list?.['windows-x64'] ?? {})) {
    const e = Array.isArray(all) ? all[0] : null, m = e?.manifest;
    if (/^(jre-legacy|java-runtime-[a-z]+)$/.test(name) && parseInt(e?.version?.name, 10) === v && String(m?.url).startsWith(META) && /^[0-9a-f]{40}$/.test(m.sha1) && m.size > 0 && m.size < 5e6) return m;
  }
  return null;
}
/** Dosya listesi güvenilmez sayılır: yalnız Mojang'ın adresleri, klasörün içinde kalan yollar ve makul boyutlar. */
function wanted(manifest) {
  const out = [];
  let total = 0;
  for (const [name, f] of Object.entries(manifest?.files ?? {})) {
    if (f?.type === 'directory') continue;
    const r = f?.downloads?.raw;
    if (f?.type !== 'file' || !String(r?.url).startsWith(DATA) || !/^[0-9a-f]{40}$/.test(r.sha1) || !(r.size >= 0)) throw new Error('JAVA_YOK');
    out.push({ parts: safeParts(name), url: r.url, sha1: r.sha1, size: r.size });
    total += r.size;
  }
  if (!out.length || out.length > MAX_FILES || total > MAX_JAVA) throw new Error('JAVA_YOK');
  return { files: out, total };
}

/** roots: bakılacak yerler; own: indirilenin duracağı klasör; work: geçici klasör. */
export async function getJava({ roots, own, work, need, exact = false, fetcher, download, step, signal }) {
  const found = await findJava([...roots, own], need, exact);
  if (found) return found;
  const v = releasedJava(need), title = 'Kurulum için Java indiriliyor';
  const m = pick(await fetcher(LIST).catch((e) => { throw new Error('JAVA_YOK', { cause: e }); }), v);
  if (!m) throw new Error('JAVA_YOK');
  const out = path.join(work, 'java'), list = path.join(work, 'java.json'), home = path.join(own, `java-${v}`);
  await fs.rm(out, { recursive: true, force: true });
  step(title, 0);
  await download({ url: m.url, sha1: m.sha1, boyut: m.size, dest: list, signal });
  let plan;
  try { plan = wanted(JSON.parse(await fs.readFile(list, 'utf8'))); } catch (e) { throw new Error('JAVA_YOK', { cause: e }); }
  const left = [...plan.files];
  let got = 0, failed = null;
  const line = async () => {
    while (left.length && !failed) {
      const f = left.shift(), o = { url: f.url, sha1: f.sha1, boyut: f.size, dest: path.join(out, ...f.parts), signal };
      try { await download(o).catch((e) => { if (signal?.aborted) throw e; return download(o); }); } catch (e) { failed ??= e; return; } // yüzlerce küçük dosyada tek kopma bütün işi bozmasın
      got += f.size;
      step(title, (got / plan.total) * 100);
    }
  };
  await Promise.all(Array.from({ length: LINES }, line));
  await fs.rm(list, { force: true });
  if (failed) { await fs.rm(out, { recursive: true, force: true }).catch(() => {}); throw failed; }
  await fs.mkdir(own, { recursive: true });
  await fs.rm(home, { recursive: true, force: true });
  // Antivirüs yeni gelen dosyaları kısa süre tutabilir.
  for (let i = 0; ; i++) {
    try { await fs.rename(out, home); break; } catch (e) { if (i === 9) throw new Error('JAVA_YOK', { cause: e }); await new Promise((r) => setTimeout(r, 500)); }
  }
  const exe = await findJava([own], need, exact);
  if (!exe) throw new Error('JAVA_YOK');
  return exe;
}
