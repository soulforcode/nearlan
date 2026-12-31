// Dosya işleri: yarım kalmayan yazma, meşgul dosyada yeniden deneme, dosya özeti ve klasör ödünç alma.
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const BUSY = new Set(['EPERM', 'EBUSY', 'EACCES']); // virüs tarayıcısı ya da oyun dosyayı kısa süre tutabilir
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Taşır; dosya o an başka programın elindeyse kısa aralıklarla yeniden dener. */
export async function moveFile(from, to, tries = 6) {
  for (let i = 1; ; i++) {
    try { return await fs.rename(from, to); } catch (e) {
      if (!BUSY.has(e.code) || i >= tries) throw e;
      await wait(40 * i * i);
    }
  }
}

const writing = new Map(); // dosya -> süren yazma
/** Dosya ya eski ya yeni haliyle kalır, yarım kalmaz. Aynı dosyaya gelen yazmalar sırayla yapılır. */
export function writeAtomic(file, data, { mode } = {}) {
  const key = path.resolve(file).toLowerCase();
  const job = (writing.get(key) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const tmp = `${file}.nearlan`;
    await fs.mkdir(path.dirname(file), { recursive: true });
    try {
      await fs.writeFile(tmp, data, { flush: true, ...(mode === undefined ? {} : { mode }) });
      await moveFile(tmp, file);
    } catch (e) { await fs.rm(tmp, { force: true }).catch(() => {}); throw e; }
  });
  writing.set(key, job);
  const done = () => { if (writing.get(key) === job) writing.delete(key); };
  job.then(done, done);
  return job;
}

export async function hashFile(file, algorithm) {
  const h = createHash(algorithm);
  for await (const c of createReadStream(file, { highWaterMark: 1024 * 1024 })) h.update(c);
  return h.digest('hex');
}

const SMALL = 64 * 1024, MAX_SUMS = 4000, FRESH = 1000; // dosya saati art arda iki yazmayı ayıramayabilir; yeni yazılan dosyanın özeti saklanmaz
const sums = new Map();
const keyOf = (algorithm, s) => `${algorithm}|${s.dev}|${s.ino}|${s.size}|${s.mtimeNs}`;
/** Dosyanın özeti. Dosya değişmediyse yeniden okunmaz: yüzlerce modda her tıklama yüzlerce MB okumasın. */
export async function sumOf(file, algorithm = 'sha512') {
  const s = await fs.stat(file, { bigint: true });
  if (s.size < SMALL) return hashFile(file, algorithm);
  const key = keyOf(algorithm, s), known = sums.get(key);
  if (known) return known;
  const sum = await hashFile(file, algorithm), now = await fs.stat(file, { bigint: true }).catch(() => null);
  if (now && keyOf(algorithm, now) === key && Math.abs(Date.now() - Number(now.mtimeMs)) > FRESH) { // okurken değişmediyse
    if (sums.size >= MAX_SUMS) sums.delete(sums.keys().next().value);
    sums.set(key, sum);
  }
  return sum;
}

/** İşleri aynı anda en çok n tane yürütür; sonuçlar listenin sırasıyla gelir. */
export async function several(list, n, job) {
  const out = Array(list.length), left = [...list.entries()];
  await Promise.all(Array.from({ length: Math.min(n, left.length) }, async () => { for (let x; (x = left.shift());) out[x[0]] = await job(x[1]); }));
  return out;
}

/** Klasörü aynı diskte yer kaplamadan çoğaltır; olmuyorsa kopyalar. Yalnız hiç değiştirilmeyen dosyalar içindir. */
export async function linkTree(src, dst) {
  await fs.mkdir(dst, { recursive: true });
  for (const e of await fs.readdir(src, { withFileTypes: true })) {
    const a = path.join(src, e.name), b = path.join(dst, e.name);
    if (e.isDirectory()) await linkTree(a, b);
    else if (e.isFile()) await linkFile(a, b);
  }
}
export async function linkFile(src, dst) {
  await fs.rm(dst, { force: true });
  await fs.link(src, dst).catch(() => fs.copyFile(src, dst));
}
