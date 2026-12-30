// Hash doğrulamalı indirme ve güvenli zip açma.
import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createInflateRaw, inflateRawSync } from 'node:zlib';
import { hashFile, moveFile, sumOf } from './disk.js';

export { hashFile };
export const sha256File = (file) => hashFile(file, 'sha256');

const TRIES = 3, STALL = 60000; // bir dakika hiç veri gelmezse bağlantı ölmüştür
const NET = /^(UND_ERR|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EPIPE|ERR_STREAM_PREMATURE)/;
/** Kısa süreli internet sorunu mu? Diskten gelen hatalar (yer yok, dosya meşgul) buraya girmez. */
const netError = (e) => !e.syscall?.match(/^(open|write|rename|mkdir|close)$/) && (NET.test(e.code ?? '') || NET.test(e.cause?.code ?? '') || e.message === 'terminated' || e.name === 'TimeoutError' || e.message === 'fetch failed');
const again = (e) => e.message === 'INDIRME_BAGLANTI' || /^INDIRME_YANIT_(5\d\d|408)$/.test(e.message);

/** Dosya zaten doğruysa yeniden indirmez. Hash uymazsa dosya silinir ve hata verilir. Kısa süreli kopmalarda yeniden dener. */
export async function downloadVerified(o) {
  const { sha256, sha512, sha1, dest, signal } = o;
  // sha1 yalnızca Mojang içindir: resmî sunucu dosyasının başka özeti yayımlanmıyor.
  const algorithm = sha256 ? 'sha256' : sha512 ? 'sha512' : 'sha1', want = sha256 ?? sha512 ?? sha1;
  if (!want) throw new Error('HASH_UYUSMADI');
  if ((await fs.stat(dest).catch(() => null))?.isFile() && (await sumOf(dest, algorithm).catch(() => null)) === want) return dest;
  for (let i = 1; ; i++) {
    try { return await fetchTo(o, algorithm, want); } catch (e) {
      if (signal?.aborted) throw new Error('IPTAL');
      if (!again(e) || i >= TRIES) throw e;
      await new Promise((r) => setTimeout(r, 400 * i));
    }
  }
}

async function fetchTo({ url, boyut, dest, onProgress, signal, allowHttp = false, stall = STALL }, algorithm, want) {
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.${randomUUID().slice(0, 8)}.parca`, dead = new AbortController();
  const all = signal ? AbortSignal.any([signal, dead.signal]) : dead.signal;
  const timer = setTimeout(() => dead.abort(), stall);
  try {
    const res = await fetch(url, { signal: all, redirect: 'follow', headers: { 'User-Agent': 'Nearlan' } });
    // Yönlendirme sonunda da şifreli bağlantı şart.
    if (!allowHttp && !res.url.startsWith('https:')) throw new Error('INDIRME_GUVENSIZ');
    if (!res.ok || !res.body) { res.body?.cancel().catch(() => {}); throw new Error('INDIRME_YANIT_' + res.status); }
    const h = createHash(algorithm);
    let got = 0;
    await pipeline(
      Readable.fromWeb(res.body),
      new Transform({
        transform(c, _, cb) {
          timer.refresh();
          got += c.length;
          if (got > boyut) return cb(new Error('HASH_UYUSMADI'));
          h.update(c);
          onProgress?.(got / boyut);
          cb(null, c);
        },
      }),
      createWriteStream(tmp, { flags: 'wx' }),
      { signal: all },
    );
    if (h.digest('hex') !== want) throw new Error('HASH_UYUSMADI');
    await moveFile(tmp, dest);
    return dest;
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw signal?.aborted ? new Error('IPTAL') : dead.signal.aborted || netError(e) ? new Error('INDIRME_BAGLANTI', { cause: e }) : e;
  } finally { clearTimeout(timer); }
}

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

const listed = new WeakMap(); // açık dosya -> içindekiler; aynı dosya açıkken ikinci kez okunmaz
/** Zip içeriğini listeler (zip64 ve şifreli arşiv desteklenmez). */
export function readZipEntries(fh) {
  if (!listed.has(fh)) { const job = listEntries(fh); listed.set(fh, job); job.catch(() => listed.delete(fh)); }
  return listed.get(fh);
}
async function listEntries(fh) {
  const { size } = await fh.stat();
  const tailLen = Math.min(size, 65557);
  const tail = Buffer.alloc(tailLen);
  await fh.read(tail, 0, tailLen, size - tailLen);
  let e = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('ZIP_BOZUK');
  const count = tail.readUInt16LE(e + 10), cdSize = tail.readUInt32LE(e + 12), cdOff = tail.readUInt32LE(e + 16);
  if (count === 0xffff || cdOff === 0xffffffff || cdOff + cdSize > size || cdSize > 64 * 1024 * 1024) throw new Error('ZIP_BOZUK');
  const cd = Buffer.alloc(cdSize);
  await fh.read(cd, 0, cdSize, cdOff);
  const out = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > cdSize || cd.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP_BOZUK');
    const nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32);
    out.push({
      flags: cd.readUInt16LE(p + 8), method: cd.readUInt16LE(p + 10), csize: cd.readUInt32LE(p + 20), size: cd.readUInt32LE(p + 24),
      madeBy: cd[p + 5], attrs: cd.readUInt32LE(p + 38), offset: cd.readUInt32LE(p + 42),
      name: cd.subarray(p + 46, p + 46 + nl).toString('utf8').replace(/\\/g, '/'),
    });
    p += 46 + nl + xl + cl;
  }
  return out;
}

/** Zipteki küçük bir dosyayı belleğe okur. */
export async function readZipFile(fh, en, max = 1024 * 1024) {
  if (en.size > max || en.csize > max || en.flags & 1 || (en.method !== 0 && en.method !== 8)) throw new Error('ZIP_BOZUK');
  const local = Buffer.alloc(30);
  await fh.read(local, 0, 30, en.offset);
  if (local.readUInt32LE(0) !== 0x04034b50) throw new Error('ZIP_BOZUK');
  const raw = Buffer.alloc(en.csize);
  await fh.read(raw, 0, en.csize, en.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28));
  return en.method === 8 ? inflateRawSync(raw, { maxOutputLength: max }) : raw;
}

/** Dışarıdan gelen göreli yol klasörün dışına çıkamaz; dönüş parçaları. */
export function safeParts(rel) {
  const parts = rel.split('/');
  if (/^[/]|[:*?"<>|\x00-\x1f\\]/.test(rel) || parts.some((x) => !x || x === '.' || x === '..' || /[. ]$/.test(x) || RESERVED.test(x))) throw new Error('ZIP_GUVENSIZ_YOL');
  return parts;
}

/** select(ad) -> hedef göreli yol ya da null (atla). */
export async function unzip(file, destDir, { select = (n) => n, maxTotal = 20 * 1024 ** 3, maxFiles = 50000, onProgress = null } = {}) {
  const root = path.resolve(destDir);
  const fh = await fs.open(file, 'r');
  try {
    const entries = await readZipEntries(fh);
    if (entries.length > maxFiles) throw new Error('ZIP_COK_BUYUK');
    let total = 0;
    for (const en of entries) {
      if (en.name.endsWith('/')) continue;
      const rel = select(en.name);
      if (!rel) continue;
      const parts = safeParts(rel);
      if (en.flags & 1) throw new Error('ZIP_SIFRELI');
      if (en.madeBy === 3 && ((en.attrs >>> 16) & 0o170000) === 0o120000) throw new Error('ZIP_GUVENSIZ_YOL'); // sembolik bağlantı
      if (en.method !== 0 && en.method !== 8) throw new Error('ZIP_BOZUK');
      total += en.size;
      if (total > maxTotal) throw new Error('ZIP_COK_BUYUK');
      const dest = path.join(root, ...parts);
      if (!dest.startsWith(root + path.sep)) throw new Error('ZIP_GUVENSIZ_YOL');
      const local = Buffer.alloc(30);
      await fh.read(local, 0, 30, en.offset);
      if (local.readUInt32LE(0) !== 0x04034b50) throw new Error('ZIP_BOZUK');
      const start = en.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      if (en.size === 0) { await fs.writeFile(dest, ''); continue; }
      let written = 0;
      const guard = new Transform({
        transform(c, _, cb) { written += c.length; cb(written > en.size ? new Error('ZIP_BOZUK') : null, c); },
      });
      const src = createReadStream(file, { start, end: start + en.csize - 1 });
      await pipeline([src, ...(en.method === 8 ? [createInflateRaw()] : []), guard, createWriteStream(dest)]);
      if (written !== en.size) throw new Error('ZIP_BOZUK');
      onProgress?.(total);
    }
  } finally { await fh.close(); }
}
